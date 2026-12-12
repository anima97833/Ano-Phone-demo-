/**
 * Milvus/han_pastry_sommelier_engine.js
 * 「东汉工坊 · 糕点工坊：『自尝』AI 专业古法点心品鉴师全维度定量品鉴与打分引擎」
 *
 * 对标 Milvus/han_drink_sommelier_engine.js / han_shavedice_sommelier_engine.js / han_candy_sommelier_engine.js：
 * - 零改动 app.min.js，全程 0 Emoji，手绘极简 SVG
 * - 全维度点心物理定量遥测 + 反讨好定量打分 + Delta 分差对比 + 配方指纹缓存 + 并发互斥锁 + 本地规则兜底
 * - 宣纸朱印《东汉点心政 · 自尝品鉴笺》独立浮层 UI
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";

  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|有毒|剧毒|化学|辣椒精|风油精|花露水/i;

  var sessionState = {
    inFlightId: 0,
    lastFingerprint: "",
    lastResult: null,
    lastTelemetry: null,
    lastPreviewUrl: "",
    historyStack: [],
    modalEl: null,
    styleInjected: false
  };

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clampInt(val, min, max, fallback) {
    var n = Math.round(Number(val));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function buildQuantitativeTelemetry(ctx) {
    var st = (ctx && ctx.state) || {};
    var proj = st.project || st || {};
    var catalogs = (ctx && ctx.catalogs) || {};

    var findName = function (arr, id, fb) {
      if (!Array.isArray(arr)) return fb || id || "";
      var found = arr.find(function (x) { return x && x.id === id; });
      return (found && found.name) || fb || id || "";
    };

    var pastryName = findName(catalogs.PASTRY_CATALOG, proj.pastryId, proj.name || "古法点心");
    var doughName = findName(catalogs.DOUGH_COLORS, proj.doughColorId, proj.doughColorId || "原米白");
    var matName = findName(catalogs.MATERIALS, proj.materialId, proj.materialId || "细腻糕粉");
    var shapeName = findName(catalogs.SHAPES, proj.shapeId, proj.shapeId || "倒角方糕");
    var patternName = findName(catalogs.PATTERNS, proj.patternId, "素面无纹");
    var vesselName = findName(catalogs.VESSELS, proj.vesselId, "龙泉青瓷盘");
    var arrName = findName(catalogs.ARRANGEMENTS, proj.arrangementId, "独品雅赏");
    var bgName = findName(catalogs.BACKGROUNDS, proj.backgroundId, "古代木桌");

    var fillingLayers = Array.isArray(proj.fillingLayers) ? proj.fillingLayers : [];
    var fillingNames = [];
    if (fillingLayers.length) {
      fillingNames = fillingLayers.map(function (fl) {
        return (fl && (fl.name || findName(catalogs.FILLINGS, fl.id || fl.fillingId, fl.id || fl.fillingId))) || "内馅";
      });
    } else if (proj.fillingId && proj.fillingId !== "none") {
      fillingNames.push(findName(catalogs.FILLINGS, proj.fillingId, proj.fillingId));
    }

    var decors = Array.isArray(proj.decorations) ? proj.decorations : [];
    var decorNames = decors.map(function (d) {
      if (typeof d === "string") return findName(catalogs.DECORATIONS, d, d);
      return (d && (d.name || findName(catalogs.DECORATIONS, d.id || d.type, d.id || d.type))) || "点绛";
    });

    var toxicFlags = [];
    fillingNames.concat(decorNames, [pastryName, proj.title || ""]).forEach(function (nm) {
      if (TOXIC_OR_CHAOTIC_RE.test(nm) && toxicFlags.indexOf(nm) === -1) toxicFlags.push(nm);
    });

    var bakeLevel = clampInt(proj.bakeLevel != null ? proj.bakeLevel : 55, 0, 100, 55);
    var fillingRatio = clampInt(proj.fillingRatio != null ? proj.fillingRatio : (fillingNames.length ? 42 : 0), 0, 100, 40);
    var flavor = null;
    try {
      if (ctx && typeof ctx.computeCompositeFlavor === "function") flavor = ctx.computeCompositeFlavor();
    } catch (_) {}

    var fp = [
      proj.pastryId, proj.doughColorId, proj.materialId, proj.shapeId, proj.patternId,
      proj.vesselId, proj.arrangementId, proj.backgroundId, bakeLevel, fillingRatio,
      fillingNames.slice().sort().join(","), decorNames.slice().sort().join(",")
    ].join("|");

    return {
      fingerprint: fp,
      title: proj.title || pastryName || "古法点心",
      pastryName: pastryName,
      doughName: doughName,
      matName: matName,
      shapeName: shapeName,
      patternName: patternName,
      vesselName: vesselName,
      arrName: arrName,
      bgName: bgName,
      bakeLevel: bakeLevel,
      fillingRatio: fillingRatio,
      fillingNames: fillingNames,
      decorNames: decorNames,
      flavor: flavor,
      toxicFlags: toxicFlags
    };
  }

  function formatTelemetryForPrompt(t) {
    return [
      "【古法点心物理定量遥测报告】",
      "- 作品名：" + t.title + "（品类：" + t.pastryName + "）",
      "- 糕皮工艺：色泽「" + t.doughName + "」· 材质「" + t.matName + "」· 烘蒸火候 " + t.bakeLevel + "/100",
      "- 模印与纹样：造型「" + t.shapeName + "」· 印模纹样「" + t.patternName + "」",
      "- 馅料层次（占比约 " + t.fillingRatio + "%）：" + (t.fillingNames.length ? t.fillingNames.join("、") : "素心无馅"),
      "- 表面点绛饰件（" + t.decorNames.length + " 处）：" + (t.decorNames.length ? t.decorNames.join("、") : "素净无饰"),
      "- 盛放与仪制：器皿「" + t.vesselName + "」· 摆盘「" + t.arrName + "」· 茶席「" + t.bgName + "」",
      t.toxicFlags.length ? ("- 异常/暗黑风味警示：" + t.toxicFlags.join("、")) : "- 食品安全检测：正常传统可食食材"
    ].join("\n");
  }

  function buildLocalFallbackEvaluation(t) {
    var toxic = t.toxicFlags.length > 0;
    var crustScore = 76;
    if (t.bakeLevel >= 35 && t.bakeLevel <= 82) crustScore += 9;
    else crustScore -= 10;
    if (t.fillingRatio >= 25 && t.fillingRatio <= 65 && t.fillingNames.length) crustScore += 7;

    var flavorScore = 74;
    if (t.fillingNames.length >= 1) flavorScore += 10;
    if (t.fillingNames.length >= 2) flavorScore += 5;
    if (t.decorNames.length >= 1) flavorScore += 4;

    var moldScore = 74;
    if (t.patternName && t.patternName !== "素面无纹") moldScore += 10;
    if (t.decorNames.length >= 2 && t.decorNames.length <= 5) moldScore += 9;
    else if (t.decorNames.length === 0) moldScore -= 6;

    var plateScore = 78;
    if (t.arrName && t.arrName !== "独品雅赏") plateScore += 7;
    if (t.vesselName && t.bgName) plateScore += 5;

    if (toxic) {
      crustScore = Math.min(crustScore, 45);
      flavorScore = 8;
      moldScore = Math.min(moldScore, 55);
    }

    crustScore = clampInt(crustScore, 5, 98, 76);
    flavorScore = clampInt(flavorScore, 5, 98, 76);
    moldScore = clampInt(moldScore, 5, 98, 76);
    plateScore = clampInt(plateScore, 5, 98, 78);
    var total = Math.round(crustScore * 0.28 + flavorScore * 0.30 + moldScore * 0.22 + plateScore * 0.20);

    var grade = "雅席佳品";
    if (toxic) grade = "暗黑警示";
    else if (total >= 88) grade = "御膳上品";
    else if (total >= 78) grade = "雅席佳品";
    else if (total >= 62) grade = "尚可佐茶";
    else grade = "微瑕待调";

    return {
      source: "local",
      total: total,
      grade: grade,
      scores: { crust: crustScore, flavor: flavorScore, mold: moldScore, plating: plateScore },
      firstBite: toxic
        ? "刚咬开便觉异常风味「" + t.toxicFlags.join("、") + "」冲鼻，古法清雅之气顿失。"
        : "轻咬「" + t.pastryName + "」，" + t.matName + "皮层化口细腻，火候拿捏得颇为稳当。",
      midPalate: (t.fillingNames.length ? ("内里" + t.fillingNames.join("与") + "绵密回甘，") : "素心本味清雅纯粹，") +
        "配以「" + t.patternName + "」印纹" + (t.decorNames.length ? ("及" + t.decorNames.slice(0, 3).join("、") + "点绛，色香俱佳。") : "，气度素雅端方。"),
      finishTip: toxic
        ? "建议即刻弃用暗黑配料，回归豆沙、莲蓉或桂花等古法正味。"
        : (t.decorNames.length < 2
            ? "盛于「" + t.vesselName + "」已具古韵，若再添少许金桂碎花或食金薄箔点睛，雅席气象更胜一筹。"
            : "皮馅得宜、器皿相衬，宜佐一盏清茗慢品。"),
      verdict: toxic
        ? "奇诡试味之作，慎奉茶席。"
        : (total >= 88 ? "模印清峻、皮馅俱佳，足堪宫廷茶席上品。" : "清润不腻、古法端方，微调细节更显匠心。")
    };
  }

  function parseSommelierJson(rawText, fallbackEval) {
    if (!rawText || typeof rawText !== "string") return null;
    var s = rawText.trim();
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    var first = s.indexOf("{");
    var last = s.lastIndexOf("}");
    if (first >= 0 && last > first) s = s.slice(first, last + 1);
    var parsed = null;
    try { parsed = JSON.parse(s); } catch (_) {
      try { parsed = JSON.parse(s.replace(/,\s*([}\]])/g, "$1")); } catch (_2) { parsed = null; }
    }
    if (!parsed || typeof parsed !== "object") return null;
    var sc = parsed.scores || parsed;
    var crust = clampInt(sc.crust, 0, 100, fallbackEval.scores.crust);
    var flavor = clampInt(sc.flavor, 0, 100, fallbackEval.scores.flavor);
    var mold = clampInt(sc.mold, 0, 100, fallbackEval.scores.mold);
    var plating = clampInt(sc.plating, 0, 100, fallbackEval.scores.plating);
    var total = clampInt(parsed.total, 0, 100, Math.round(crust * 0.28 + flavor * 0.30 + mold * 0.22 + plating * 0.20));
    return {
      source: "ai",
      total: total,
      grade: String(parsed.grade || fallbackEval.grade).slice(0, 8),
      scores: { crust: crust, flavor: flavor, mold: mold, plating: plating },
      firstBite: String(parsed.firstBite || fallbackEval.firstBite).slice(0, 160),
      midPalate: String(parsed.midPalate || fallbackEval.midPalate).slice(0, 180),
      finishTip: String(parsed.finishTip || fallbackEval.finishTip).slice(0, 160),
      verdict: String(parsed.verdict || fallbackEval.verdict).slice(0, 80)
    };
  }

  function injectStyles() {
    if (sessionState.styleInjected || !global.document) return;
    sessionState.styleInjected = true;
    var st = global.document.createElement("style");
    st.id = "han-pastry-sommelier-style";
    st.textContent = [
      ".hpsom-mask{position:fixed;inset:0;z-index:9998;background:rgba(42,32,26,0.52);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:'Noto Serif SC','Songti SC',serif;}",
      ".hpsom-paper{width:100%;max-width:410px;max-height:86dvh;background:#FAF5EB;border:1.5px solid #D9C8B0;border-radius:18px;box-shadow:0 22px 54px rgba(32,20,12,0.34);display:flex;flex-direction:column;overflow:hidden;color:#3E3128;}",
      ".hpsom-hd{padding:12px 15px;background:linear-gradient(135deg,#F4EBDD,#EFE1CD);border-bottom:1px solid #DFCEB7;display:flex;align-items:center;justify-content:space-between;}",
      ".hpsom-bd{padding:13px 15px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:10px;}",
      ".hpsom-seal{display:inline-flex;align-items:center;justify-content:center;padding:3px 9px;border-radius:6px;border:1.5px solid #B83B3B;color:#B83B3B;font-size:11.5px;font-weight:800;letter-spacing:1px;background:rgba(184,59,59,0.06);}",
      ".hpsom-delta{font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;}",
      ".hpsom-delta.up{background:#E3F2E7;color:#2E6E43;}",
      ".hpsom-delta.down{background:#FCE8E6;color:#A63636;}",
      ".hpsom-bar-row{display:flex;align-items:center;gap:8px;font-size:11.5px;}",
      ".hpsom-bar-track{flex:1;height:7px;border-radius:999px;background:#EAE0D0;overflow:hidden;}",
      ".hpsom-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#B88A5A,#8F433E);transition:width .35s ease;}",
      ".hpsom-sec{padding:9px 11px;border-radius:12px;background:#FFFDF8;border:1px solid #E7DACA;font-size:12px;line-height:1.6;}",
      ".hpsom-sec-t{font-size:11px;font-weight:800;color:#8E5A49;margin-bottom:3px;}",
      ".hpsom-ft{padding:10px 15px;border-top:1px solid #E5D7C3;display:flex;gap:8px;background:#F6EFE3;}",
      ".hpsom-btn{flex:1;padding:9px 12px;border-radius:11px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;touch-action:manipulation;}",
      ".hpsom-btn.pri{border:none;background:#8F433E;color:#FFFDF9;}",
      ".hpsom-btn.sec{border:1px solid #D6C3AA;background:#FFFDF8;color:#574234;}"
    ].join("\n");
    global.document.head.appendChild(st);
  }

  function closeModal() {
    if (sessionState.modalEl && sessionState.modalEl.parentNode) {
      sessionState.modalEl.parentNode.removeChild(sessionState.modalEl);
    }
    sessionState.modalEl = null;
  }

  function renderModal(opts) {
    injectStyles();
    closeModal();
    var mask = global.document.createElement("div");
    mask.className = "hpsom-mask";
    var loading = !!opts.loading;
    var r = opts.result;
    var t = opts.telemetry;
    var prevTotal = opts.prevTotal;
    var previewUrl = opts.previewUrl || "";

    var bodyHtml = "";
    if (loading) {
      bodyHtml =
        '<div style="padding:28px 12px;text-align:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:120px;height:96px;object-fit:cover;border-radius:12px;border:1px solid #DFCEB7;margin-bottom:10px;" />' : "") +
          '<div style="font-size:13.5px;font-weight:800;color:#4C382B;">正在举箸试糕、细辨皮馅火候...</div>' +
          '<div style="font-size:11.5px;color:#8A7665;margin-top:5px;">采样印模纹样、皮馅比例与茶席摆盘仪制</div>' +
        "</div>";
    } else if (r) {
      var deltaHtml = "";
      if (typeof prevTotal === "number" && prevTotal !== r.total) {
        var diff = r.total - prevTotal;
        deltaHtml = '<span class="hpsom-delta ' + (diff > 0 ? "up" : "down") + '">' + (diff > 0 ? ("较上次 +" + diff) : ("较上次 " + diff)) + "</span>";
      }
      var dims = [
        { k: "crust", label: "皮馅火候" },
        { k: "flavor", label: "风味雅韵" },
        { k: "mold", label: "印模美感" },
        { k: "plating", label: "摆盘仪制" }
      ];
      var barsHtml = dims.map(function (d) {
        var val = r.scores[d.k] || 0;
        return (
          '<div class="hpsom-bar-row">' +
            '<span style="width:52px;color:#6E5A4B;font-weight:700;">' + d.label + "</span>" +
            '<div class="hpsom-bar-track"><div class="hpsom-bar-fill" style="width:' + val + '%;"></div></div>' +
            '<span style="width:26px;text-align:right;font-weight:800;color:#4A372B;">' + val + "</span>" +
          "</div>"
        );
      }).join("");

      bodyHtml =
        '<div style="display:flex;gap:12px;align-items:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:94px;height:76px;object-fit:cover;border-radius:12px;border:1px solid #DFCEB7;flex-shrink:0;" />' : "") +
          '<div style="flex:1;min-width:0;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              '<span style="font-size:28px;font-weight:900;color:#9B3A40;line-height:1;">' + r.total + '</span>' +
              '<span style="font-size:11px;color:#8A7665;">/ 100</span>' +
              '<span class="hpsom-seal">' + escHtml(r.grade) + "</span>" +
              deltaHtml +
            "</div>" +
            '<div style="font-size:11.5px;color:#6D5A4B;margin-top:6px;line-height:1.45;">' + escHtml(t.pastryName) + " · " + escHtml(t.matName) + " · " + escHtml(t.vesselName) + "</div>" +
            '<div style="font-size:11px;color:#9A8574;margin-top:2px;">' + (r.source === "ai" ? "AI 专业古法点心品鉴师定分" : "离线定量规则品鉴") + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="hpsom-sec" style="display:flex;flex-direction:column;gap:6px;">' + barsHtml + "</div>" +
        '<div class="hpsom-sec"><div class="hpsom-sec-t">初尝皮馅</div><div>' + escHtml(r.firstBite) + "</div></div>" +
        '<div class="hpsom-sec"><div class="hpsom-sec-t">中段茶韵与印纹</div><div>' + escHtml(r.midPalate) + "</div></div>" +
        '<div class="hpsom-sec"><div class="hpsom-sec-t">余韵与调改建议</div><div>' + escHtml(r.finishTip) + "</div></div>" +
        '<div style="padding:8px 11px;border-radius:10px;background:#F3E7D6;border:1px dashed #D6BE9F;font-size:12px;font-weight:700;color:#5D3E32;text-align:center;">「' + escHtml(r.verdict) + "」</div>";
    }

    mask.innerHTML =
      '<div class="hpsom-paper">' +
        '<div class="hpsom-hd">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#4A3528;">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9B3A40" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5c2 0 3.2 1.2 3.5 2.5 1.3.3 2.5 1.5 2.5 3.5s-1.2 3.2-2.5 3.5c-.3 1.3-1.5 2.5-3.5 2.5s-3.2-1.2-3.5-2.5C7.2 13.7 6 12.5 6 10.5S7.2 7.3 8.5 7C8.8 5.7 10 4.5 12 4.5z"/><circle cx="12" cy="10.5" r="2.1"/></svg>' +
            '<span>东汉点心政 · 自尝品鉴笺</span>' +
          "</div>" +
          '<button type="button" id="hpsom-close-x" style="width:28px;height:28px;border-radius:50%;border:1px solid #D9C7AF;background:#FAF5EB;color:#5B4638;cursor:pointer;font-size:15px;">×</button>' +
        "</div>" +
        '<div class="hpsom-bd">' + bodyHtml + "</div>" +
        '<div class="hpsom-ft">' +
          '<button type="button" class="hpsom-btn sec" id="hpsom-close-btn">继续制糕</button>' +
          '<button type="button" class="hpsom-btn pri" id="hpsom-retaste-btn" ' + (loading ? "disabled" : "") + ">重新品鉴</button>" +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    sessionState.modalEl = mask;

    mask.addEventListener("click", function (e) { if (e.target === mask) closeModal(); });
    var cx = mask.querySelector("#hpsom-close-x");
    var cb = mask.querySelector("#hpsom-close-btn");
    var rb = mask.querySelector("#hpsom-retaste-btn");
    if (cx) cx.onclick = closeModal;
    if (cb) cb.onclick = closeModal;
    if (rb && opts.onRetaste) rb.onclick = opts.onRetaste;
  }

  async function openAndTaste(ctx, forceRefresh) {
    var telemetry = buildQuantitativeTelemetry(ctx);
    var previewUrl = "";
    try {
      if (ctx && typeof ctx.getCanvasThumb === "function") previewUrl = ctx.getCanvasThumb();
    } catch (_) {}

    if (!forceRefresh && sessionState.lastResult && sessionState.lastFingerprint === telemetry.fingerprint) {
      var prevInStack = sessionState.historyStack.length >= 2 ? sessionState.historyStack[sessionState.historyStack.length - 2].total : null;
      renderModal({
        loading: false, result: sessionState.lastResult, telemetry: telemetry,
        prevTotal: prevInStack, previewUrl: previewUrl || sessionState.lastPreviewUrl,
        onRetaste: function () { openAndTaste(ctx, true); }
      });
      return sessionState.lastResult;
    }

    var myFlightId = ++sessionState.inFlightId;
    var prevTotal = sessionState.lastResult ? sessionState.lastResult.total : null;
    renderModal({ loading: true, telemetry: telemetry, previewUrl: previewUrl });

    var fallbackEval = buildLocalFallbackEvaluation(telemetry);
    var finalEval = fallbackEval;

    var hostConnected = ctx && typeof ctx.isHostConnected === "function" && ctx.isHostConnected();
    if (hostConnected && typeof ctx.requestHost === "function") {
      var sysPrompt =
        "你是「东汉点心政 · 古法点心品鉴师」，负责对玩家亲手制作的古法糕点进行客观、细致、反讨好（Anti-Sycophancy）的定量品鉴与打分。\n" +
        "评分铁律：\n" +
        "1. 严格依据物理定量遥测与画面事实打分：火候过焦或欠生、皮馅失衡、暗黑原料必须诚实扣分，绝不盲目吹捧！\n" +
        "2. 若有上次调改前分值，须如实反映调改后的进步或退步。\n" +
        "3. 全程严禁使用 Emoji，语言古雅有画面感，只输出一个合法 JSON 对象：\n" +
        '{"total":88,"grade":"4字品级如御膳上品/雅席佳品/尚可佐茶/微瑕待调/暗黑警示","scores":{"crust":89,"flavor":87,"mold":88,"plating":86},' +
        '"firstBite":"初尝糕皮材质与火候体验（35~75字）","midPalate":"中段馅料风味、印模纹样与点绛层次（40~85字）","finishTip":"余韵评价与1条具体可执行的调改建议（30~70字）","verdict":"12~26字凝练总评"}';
      var userPrompt = formatTelemetryForPrompt(telemetry) + (prevTotal != null ? ("\n上一次调改前总分：" + prevTotal + " 分。") : "");
      try {
        var rpcRes = await ctx.requestHost("WORKSHOP_PASTRY_SOMMELIER_REQUEST", {
          sysPrompt: sysPrompt, userPrompt: userPrompt, imageDataUrl: previewUrl
        });
        if (myFlightId !== sessionState.inFlightId) return null;
        var parsed = parseSommelierJson(rpcRes && rpcRes.rawText, fallbackEval);
        if (parsed) finalEval = parsed;
      } catch (_) {
        if (myFlightId !== sessionState.inFlightId) return null;
        finalEval = fallbackEval;
      }
    }

    if (myFlightId !== sessionState.inFlightId) return null;
    sessionState.lastFingerprint = telemetry.fingerprint;
    sessionState.lastResult = finalEval;
    sessionState.lastTelemetry = telemetry;
    sessionState.lastPreviewUrl = previewUrl;
    sessionState.historyStack.push({ fingerprint: telemetry.fingerprint, total: finalEval.total });
    if (sessionState.historyStack.length > 20) sessionState.historyStack.shift();

    renderModal({
      loading: false, result: finalEval, telemetry: telemetry,
      prevTotal: prevTotal, previewUrl: previewUrl,
      onRetaste: function () { openAndTaste(ctx, true); }
    });
    return finalEval;
  }

  function resetSession() {
    sessionState.inFlightId++;
    sessionState.lastFingerprint = "";
    sessionState.lastResult = null;
    sessionState.lastTelemetry = null;
    sessionState.lastPreviewUrl = "";
    sessionState.historyStack = [];
    closeModal();
  }

  global.HanPastrySommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

