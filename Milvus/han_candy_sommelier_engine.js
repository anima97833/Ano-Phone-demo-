/**
 * Milvus/han_candy_sommelier_engine.js
 * 「东汉工坊 · 糖果工坊：『自尝』AI 专业糖艺品鉴师全维度定量品鉴与打分引擎」
 *
 * 对标 Milvus/han_drink_sommelier_engine.js 与 han_shavedice_sommelier_engine.js（零改动 app.min.js，全程 0 Emoji）：
 * 1. 全维度糖艺物理定量遥测（糖种/造型/多颗颗数与克重估算/色彩纹路对比/表面质感/夹心层数与占比/顶部装饰/包装与礼盒完整度/口味平衡/暗黑原料穿透检测）
 * 2. 反讨好（Anti-Sycophancy）专业糖艺品鉴 Prompt + 3 级 JSON 容错解析
 * 3. 配方指纹缓存 + 调改前后 Delta 分差 + 并发互斥锁 + 离线定量规则兜底
 * 4. 宣纸朱印《东汉糖政 · 自尝品鉴笺》独立浮层 UI
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";

  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|有毒|剧毒|化学|辣椒精|风油精|花露水|苦瓜汁|鱼腥草/i;

  var CANDY_WEIGHT_G = {
    hardCandy: 8,
    gummy: 7,
    kohakutou: 11,
    marshmallow: 6,
    chocolate: 12,
    lollipop: 18
  };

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
    var project = (ctx && ctx.project) || {};
    var candies = Array.isArray(project.candies) ? project.candies : [];
    var active = (ctx && typeof ctx.getActiveCandy === "function" ? ctx.getActiveCandy() : null) || candies[0] || {};
    var catalogs = (ctx && ctx.catalogs) || {};

    var findName = function (arr, id, fb) {
      if (!Array.isArray(arr)) return fb || id || "";
      var found = arr.find(function (x) { return x && x.id === id; });
      return (found && found.name) || fb || id || "";
    };

    var candyTypeId = active.type || "hardCandy";
    var candyTypeName = findName(catalogs.CANDY_TYPES, candyTypeId, candyTypeId);
    var shapeName = findName(catalogs.SHAPE_LIBRARY, active.shape, active.shape || "正圆");
    var colorModeName = findName(catalogs.COLOR_MODES, active.colorMode, active.colorMode || "柔和渐变");
    var textureName = findName(catalogs.SURFACE_TEXTURES, active.texture, active.texture || "光滑镜面");
    var packType = (project.packaging && project.packaging.type) || "none";
    var boxShape = (project.packaging && project.packaging.boxShape) || "square";
    var packName = findName(catalogs.PACKAGING_TYPES, packType, "裸糖展示");
    var boxName = findName(catalogs.BOX_SHAPES, boxShape, "方形礼盒");

    var rawIngs = Array.isArray(active.ingredients) ? active.ingredients : [];
    var ingNames = rawIngs.map(function (it) {
      if (typeof it === "string") return findName(catalogs.INGREDIENTS, it, it);
      return (it && (it.name || findName(catalogs.INGREDIENTS, it.id, it.id))) || "糖基";
    });

    var fillingLayers = Array.isArray(active.fillingLayers) ? active.fillingLayers : [];
    var fillingNames = [];
    if (fillingLayers.length) {
      fillingNames = fillingLayers.map(function (fl) {
        return (fl && (fl.name || findName(catalogs.FILLING_TYPES, fl.id || fl.type, fl.id || fl.type))) || "夹心";
      });
    } else if (active.filling && active.filling !== "none") {
      fillingNames.push(findName(catalogs.FILLING_TYPES, active.filling, active.filling));
    }

    var decors = Array.isArray(active.decorations) ? active.decorations : [];
    var decorNames = decors.map(function (d) {
      if (typeof d === "string") return findName(catalogs.DECORATION_CATALOG, d, d);
      return (d && (d.name || findName(catalogs.DECORATION_CATALOG, d.type || d.id, d.type || d.id))) || "糖饰";
    });

    var toxicFlags = [];
    ingNames.concat(fillingNames, decorNames).forEach(function (nm) {
      if (TOXIC_OR_CHAOTIC_RE.test(nm) && toxicFlags.indexOf(nm) === -1) toxicFlags.push(nm);
    });

    var candyCount = Math.max(1, candies.length);
    var unitG = CANDY_WEIGHT_G[candyTypeId] || 10;
    var estimatedWeightG = candyCount * unitG;

    var flavorBreakdown = null;
    try {
      if (ctx && typeof ctx.computeCandyFlavorBreakdown === "function") {
        flavorBreakdown = ctx.computeCandyFlavorBreakdown(active);
      }
    } catch (_) {}

    var fp = [
      candyCount, candyTypeId, active.shape, active.colorMode, active.texture,
      active.color1, active.color2, packType, boxShape,
      ingNames.slice().sort().join(","),
      fillingNames.slice().sort().join(","),
      decorNames.slice().sort().join(",")
    ].join("|");

    return {
      fingerprint: fp,
      title: (project.card && project.card.title) || project.name || "梦幻手作糖果",
      candyCount: candyCount,
      estimatedWeightG: estimatedWeightG,
      candyTypeId: candyTypeId,
      candyTypeName: candyTypeName,
      shapeName: shapeName,
      colorModeName: colorModeName,
      textureName: textureName,
      ingNames: ingNames,
      fillingNames: fillingNames,
      fillingRatio: clampInt(active.fillingRatio != null ? active.fillingRatio * 100 : (fillingNames.length ? 35 : 0), 0, 100, 0),
      decorNames: decorNames,
      packType: packType,
      packName: packName,
      boxName: boxName,
      flavorBreakdown: flavorBreakdown,
      toxicFlags: toxicFlags
    };
  }

  function formatTelemetryForPrompt(t) {
    return [
      "【糖果物理定量遥测报告】",
      "- 作品名：" + t.title + "（共 " + t.candyCount + " 颗，估算总重约 " + t.estimatedWeightG + "g）",
      "- 主糖工艺：" + t.candyTypeName + " · 造型「" + t.shapeName + "」· 色彩纹路「" + t.colorModeName + "」· 表面质感「" + t.textureName + "」",
      "- 原料清单（" + t.ingNames.length + " 种）：" + (t.ingNames.length ? t.ingNames.join("、") : "未选原料（基础糖坯）"),
      "- 夹心层（" + t.fillingNames.length + " 层，夹心占比约 " + t.fillingRatio + "%）：" + (t.fillingNames.length ? t.fillingNames.join("、") : "无夹心"),
      "- 表面装饰（" + t.decorNames.length + " 件）：" + (t.decorNames.length ? t.decorNames.join("、") : "素面无饰"),
      "- 包装陈列：" + t.packName + (t.packType === "giftBox" ? ("（" + t.boxName + "）") : ""),
      t.toxicFlags.length ? ("- 异常/暗黑风味警示：" + t.toxicFlags.join("、")) : "- 食品安全检测：正常可食用原料"
    ].join("\n");
  }

  function buildLocalFallbackEvaluation(t) {
    var toxic = t.toxicFlags.length > 0;
    var bare = t.ingNames.length === 0 && t.fillingNames.length === 0 && t.decorNames.length === 0;

    var craftScore = 76;
    if (bare) craftScore = 28;
    else {
      if (t.textureName && t.textureName !== "光滑镜面") craftScore += 6;
      if (t.colorModeName && t.colorModeName !== "纯净单色") craftScore += 7;
      if (t.candyCount >= 3) craftScore += 5;
    }

    var flavorScore = 74;
    if (bare) flavorScore = 24;
    else {
      if (t.ingNames.length >= 2) flavorScore += 8;
      if (t.fillingNames.length >= 1) flavorScore += 10;
      if (t.fillingNames.length >= 3) flavorScore -= 4;
    }

    var aestheticScore = 75;
    if (bare) aestheticScore = 30;
    else {
      if (t.decorNames.length >= 2 && t.decorNames.length <= 5) aestheticScore += 11;
      else if (t.decorNames.length === 0) aestheticScore -= 8;
      if (t.shapeName !== "正圆") aestheticScore += 5;
    }

    var packScore = t.packType === "none" ? 66 : (t.packType === "giftBox" || t.packType === "glassJar" ? 90 : 82);

    if (toxic) {
      craftScore = Math.min(craftScore, 45);
      flavorScore = 8;
      aestheticScore = Math.min(aestheticScore, 55);
    }

    craftScore = clampInt(craftScore, 5, 98, 75);
    flavorScore = clampInt(flavorScore, 5, 98, 75);
    aestheticScore = clampInt(aestheticScore, 5, 98, 75);
    packScore = clampInt(packScore, 5, 98, 75);
    var total = Math.round(craftScore * 0.28 + flavorScore * 0.30 + aestheticScore * 0.24 + packScore * 0.18);

    var grade = "甘饴佳品";
    if (toxic) grade = "暗黑警示";
    else if (total >= 88) grade = "琼糖上品";
    else if (total >= 78) grade = "甘饴佳品";
    else if (total >= 62) grade = "尚可佐茶";
    else grade = "微瑕待调";

    return {
      source: "local",
      total: total,
      grade: grade,
      scores: { craft: craftScore, flavor: flavorScore, aesthetic: aestheticScore, packaging: packScore },
      firstBite: toxic
        ? "刚咬开便被暗黑配料「" + t.toxicFlags.join("、") + "」冲得直吸冷气，甜香全无。"
        : "入口先触及「" + t.candyTypeName + "」特有的" + t.textureName + "表层，随即化出清润甜韵。",
      midPalate: (t.fillingNames.length ? ("咬至糖心，内里" + t.fillingNames.join("与") + "流心涌出，") : "糖体通透纯粹，") +
        (t.decorNames.length ? ("辅以" + t.decorNames.slice(0, 3).join("、") + "点缀，嚼感与香气层次分明。") : "若再点缀少许金箔、樱花或果碎，视觉与口韵会更出彩。"),
      finishTip: toxic
        ? "建议立即舍弃暗黑原料，换用鲜果蜜露或生巧焦糖重熬。"
        : (t.packType === "none"
            ? "糖体本身已颇具诚意，若在第 5 步配上一只玻璃糖罐或精品礼盒，赠礼仪式感会再上一个台阶。"
            : "整体比例和谐精致，适合佐清茶慢品。"),
      verdict: toxic
        ? "暗黑糖艺实验，切莫轻易入口。"
        : (total >= 88 ? "糖色晶莹、夹心盈润，宛若坊间御制琼糖。" : "清甜不腻、工艺端方，稍加润色更臻上乘。")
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
    var craft = clampInt(sc.craft, 0, 100, fallbackEval.scores.craft);
    var flavor = clampInt(sc.flavor, 0, 100, fallbackEval.scores.flavor);
    var aesthetic = clampInt(sc.aesthetic, 0, 100, fallbackEval.scores.aesthetic);
    var packaging = clampInt(sc.packaging, 0, 100, fallbackEval.scores.packaging);
    var total = clampInt(parsed.total, 0, 100, Math.round(craft * 0.28 + flavor * 0.30 + aesthetic * 0.24 + packaging * 0.18));
    return {
      source: "ai",
      total: total,
      grade: String(parsed.grade || fallbackEval.grade).slice(0, 8),
      scores: { craft: craft, flavor: flavor, aesthetic: aesthetic, packaging: packaging },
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
    st.id = "han-candy-sommelier-style";
    st.textContent = [
      ".hcsom-mask{position:fixed;inset:0;z-index:9998;background:rgba(42,32,26,0.52);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:'Noto Serif SC','Songti SC',serif;}",
      ".hcsom-paper{width:100%;max-width:410px;max-height:86dvh;background:#FAF5EB;border:1.5px solid #D9C8B0;border-radius:18px;box-shadow:0 22px 54px rgba(32,20,12,0.34);display:flex;flex-direction:column;overflow:hidden;color:#3E3128;}",
      ".hcsom-hd{padding:12px 15px;background:linear-gradient(135deg,#F4EBDD,#EFE1CD);border-bottom:1px solid #DFCEB7;display:flex;align-items:center;justify-content:space-between;}",
      ".hcsom-bd{padding:13px 15px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:10px;}",
      ".hcsom-seal{display:inline-flex;align-items:center;justify-content:center;padding:3px 9px;border-radius:6px;border:1.5px solid #B83B3B;color:#B83B3B;font-size:11.5px;font-weight:800;letter-spacing:1px;background:rgba(184,59,59,0.06);}",
      ".hcsom-delta{font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;}",
      ".hcsom-delta.up{background:#E3F2E7;color:#2E6E43;}",
      ".hcsom-delta.down{background:#FCE8E6;color:#A63636;}",
      ".hcsom-bar-row{display:flex;align-items:center;gap:8px;font-size:11.5px;}",
      ".hcsom-bar-track{flex:1;height:7px;border-radius:999px;background:#EAE0D0;overflow:hidden;}",
      ".hcsom-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#D48A73,#A84452);transition:width .35s ease;}",
      ".hcsom-sec{padding:9px 11px;border-radius:12px;background:#FFFDF8;border:1px solid #E7DACA;font-size:12px;line-height:1.6;}",
      ".hcsom-sec-t{font-size:11px;font-weight:800;color:#8E5A49;margin-bottom:3px;}",
      ".hcsom-ft{padding:10px 15px;border-top:1px solid #E5D7C3;display:flex;gap:8px;background:#F6EFE3;}",
      ".hcsom-btn{flex:1;padding:9px 12px;border-radius:11px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;touch-action:manipulation;}",
      ".hcsom-btn.pri{border:none;background:#8F4349;color:#FFFDF9;}",
      ".hcsom-btn.sec{border:1px solid #D6C3AA;background:#FFFDF8;color:#574234;}"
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
    mask.className = "hcsom-mask";
    var loading = !!opts.loading;
    var r = opts.result;
    var t = opts.telemetry;
    var prevTotal = opts.prevTotal;
    var previewUrl = opts.previewUrl || "";

    var bodyHtml = "";
    if (loading) {
      bodyHtml =
        '<div style="padding:28px 12px;text-align:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:110px;height:110px;object-fit:cover;border-radius:14px;border:1px solid #DFCEB7;margin-bottom:10px;" />' : "") +
          '<div style="font-size:13.5px;font-weight:800;color:#4C382B;">正在轻咬试糖、细评糖韵...</div>' +
          '<div style="font-size:11.5px;color:#8A7665;margin-top:5px;">采样糖体质感、夹心流心比例与礼盒呈色</div>' +
        "</div>";
    } else if (r) {
      var deltaHtml = "";
      if (typeof prevTotal === "number" && prevTotal !== r.total) {
        var diff = r.total - prevTotal;
        deltaHtml = '<span class="hcsom-delta ' + (diff > 0 ? "up" : "down") + '">' + (diff > 0 ? ("较上次 +" + diff) : ("较上次 " + diff)) + "</span>";
      }
      var dims = [
        { k: "craft", label: "糖体工艺" },
        { k: "flavor", label: "风味层次" },
        { k: "aesthetic", label: "造型美学" },
        { k: "packaging", label: "礼盒完整" }
      ];
      var barsHtml = dims.map(function (d) {
        var val = r.scores[d.k] || 0;
        return (
          '<div class="hcsom-bar-row">' +
            '<span style="width:52px;color:#6E5A4B;font-weight:700;">' + d.label + "</span>" +
            '<div class="hcsom-bar-track"><div class="hcsom-bar-fill" style="width:' + val + '%;"></div></div>' +
            '<span style="width:26px;text-align:right;font-weight:800;color:#4A372B;">' + val + "</span>" +
          "</div>"
        );
      }).join("");

      bodyHtml =
        '<div style="display:flex;gap:12px;align-items:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:84px;height:84px;object-fit:cover;border-radius:12px;border:1px solid #DFCEB7;flex-shrink:0;" />' : "") +
          '<div style="flex:1;min-width:0;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              '<span style="font-size:28px;font-weight:900;color:#9B3A40;line-height:1;">' + r.total + '</span>' +
              '<span style="font-size:11px;color:#8A7665;">/ 100</span>' +
              '<span class="hcsom-seal">' + escHtml(r.grade) + "</span>" +
              deltaHtml +
            "</div>" +
            '<div style="font-size:11.5px;color:#6D5A4B;margin-top:6px;line-height:1.45;">' + escHtml(t.candyTypeName) + " · " + escHtml(t.shapeName) + " · " + t.candyCount + "颗（约" + t.estimatedWeightG + "g）</div>" +
            '<div style="font-size:11px;color:#9A8574;margin-top:2px;">' + (r.source === "ai" ? "AI 专业糖艺品鉴师定分" : "离线定量规则品鉴") + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="hcsom-sec" style="display:flex;flex-direction:column;gap:6px;">' + barsHtml + "</div>" +
        '<div class="hcsom-sec"><div class="hcsom-sec-t">初尝口感</div><div>' + escHtml(r.firstBite) + "</div></div>" +
        '<div class="hcsom-sec"><div class="hcsom-sec-t">中段夹心与香气</div><div>' + escHtml(r.midPalate) + "</div></div>" +
        '<div class="hcsom-sec"><div class="hcsom-sec-t">余韵与调改建议</div><div>' + escHtml(r.finishTip) + "</div></div>" +
        '<div style="padding:8px 11px;border-radius:10px;background:#F3E7D6;border:1px dashed #D6BE9F;font-size:12px;font-weight:700;color:#5D3E32;text-align:center;">「' + escHtml(r.verdict) + "」</div>";
    }

    mask.innerHTML =
      '<div class="hcsom-paper">' +
        '<div class="hcsom-hd">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#4A3528;">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9B3A40" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7.5" y="7.5" width="9" height="9" rx="4.2" transform="rotate(-35 12 12)"/><path d="M6.5 15.8L3.5 17.5l1.2 3 3-1.7M17.5 8.2l3-1.7-1.2-3-3 1.7"/></svg>' +
            '<span>东汉糖政 · 自尝品鉴笺</span>' +
          "</div>" +
          '<button type="button" id="hcsom-close-x" style="width:28px;height:28px;border-radius:50%;border:1px solid #D9C7AF;background:#FAF5EB;color:#5B4638;cursor:pointer;font-size:15px;">×</button>' +
        "</div>" +
        '<div class="hcsom-bd">' + bodyHtml + "</div>" +
        '<div class="hcsom-ft">' +
          '<button type="button" class="hcsom-btn sec" id="hcsom-close-btn">继续制糖</button>' +
          '<button type="button" class="hcsom-btn pri" id="hcsom-retaste-btn" ' + (loading ? "disabled" : "") + ">重新品鉴</button>" +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    sessionState.modalEl = mask;

    mask.addEventListener("click", function (e) { if (e.target === mask) closeModal(); });
    var cx = mask.querySelector("#hcsom-close-x");
    var cb = mask.querySelector("#hcsom-close-btn");
    var rb = mask.querySelector("#hcsom-retaste-btn");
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
        loading: false,
        result: sessionState.lastResult,
        telemetry: telemetry,
        prevTotal: prevInStack,
        previewUrl: previewUrl || sessionState.lastPreviewUrl,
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
        "你是「东汉糖政 · 专业糖艺品鉴师」，负责对玩家亲手制作的糖果进行客观、细致、反讨好（Anti-Sycophancy）的定量品鉴与打分。\n" +
        "评分铁律：\n" +
        "1. 严格依据物理定量遥测与画面事实打分：空糖坯、缺乏夹心与装饰层次、暗黑/不可食用原料必须诚实扣分，绝不盲目吹捧！\n" +
        "2. 若有上次调改前分值，须如实反映调改后的进步或退步。\n" +
        "3. 全程严禁使用 Emoji，语言雅致有画面感，只输出一个合法 JSON 对象：\n" +
        '{"total":86,"grade":"4字品级如琼糖上品/甘饴佳品/尚可佐茶/微瑕待调/暗黑警示","scores":{"craft":88,"flavor":85,"aesthetic":86,"packaging":84},' +
        '"firstBite":"初咬糖体与表面质感体验（35~75字）","midPalate":"中段夹心、原料风味与饰件层次（40~85字）","finishTip":"余韵评价与1条具体可执行的调改建议（30~70字）","verdict":"12~26字凝练总评"}';
      var userPrompt = formatTelemetryForPrompt(telemetry) + (prevTotal != null ? ("\n上一次调改前总分：" + prevTotal + " 分。") : "");
      try {
        var rpcRes = await ctx.requestHost("WORKSHOP_CANDY_SOMMELIER_REQUEST", {
          sysPrompt: sysPrompt,
          userPrompt: userPrompt,
          imageDataUrl: previewUrl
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
      loading: false,
      result: finalEval,
      telemetry: telemetry,
      prevTotal: prevTotal,
      previewUrl: previewUrl,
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

  global.HanCandySommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

