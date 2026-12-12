/**
 * Milvus/han_shavedice_sommelier_engine.js
 * 「东汉工坊 · 冰沙工坊：『自尝』AI 专业冰菓品鉴师全维度定量品鉴与打分引擎」
 *
 * 1:1 对齐 Milvus/han_drink_sommelier_engine.js 的精细度与执行模式（零改动 app.min.js，全程 0 Emoji，手绘极简 SVG）：
 * 1. 全维度冰沙物理定量遥测采集（器皿容量/克重估算、搅拌融合度、6 维冰晶质地参数、三层渐变色彩对比度、逐种原材与自定义风味穿透、淋酱方式/倾倒浸染/自由手绘、顶饰列表、5 维口味）
 * 2. 反讨好（Anti-Sycophancy）专业冰菓品鉴师 Prompt + 3 级 JSON 容错/截断抢救解析
 * 3. 配方指纹缓存 + 调改前后分差对比（Delta 机制）+ 并发互斥锁 + 本地定量规则兜底评分
 * 4. 宣纸朱印《东汉冰政 · 自尝品鉴笺》独立浮层 UI
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";

  var CUP_CAPACITY_G = {
    crystal_coupe: 280,
    ceramic_cone: 260,
    v_martini_glass: 210,
    citrus_wood_bowl: 310,
    fluted_matcha_bowl: 320,
    scallop_pedestal: 240,
    ribbed_foot_bowl: 290,
    pastel_taper_cup: 270
  };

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

  function hexToRgbTriplet(hex) {
    var h = String(hex || "").replace("#", "").trim();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return [245, 240, 232];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return [245, 240, 232];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function colorDist(hexA, hexB) {
    var a = hexToRgbTriplet(hexA);
    var b = hexToRgbTriplet(hexB);
    var dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
    return Math.round(Math.sqrt(dr * dr + dg * dg + db * db));
  }

  // ==================== 1. 全维度冰沙物理定量遥测采集 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var scenes = (ctx && Array.isArray(ctx.SCENE_THEMES)) ? ctx.SCENE_THEMES : [];
    var cups = (ctx && Array.isArray(ctx.CUP_CONTAINERS)) ? ctx.CUP_CONTAINERS : [];
    var mounds = (ctx && Array.isArray(ctx.MOUND_SHAPES)) ? ctx.MOUND_SHAPES : [];
    var drizzles = (ctx && Array.isArray(ctx.SYRUP_DRIZZLES)) ? ctx.SYRUP_DRIZZLES : [];
    var syrups = (ctx && Array.isArray(ctx.SYRUP_COLORS)) ? ctx.SYRUP_COLORS : [];

    var sceneObj = scenes[state.sceneIdx || 0] || { name: "水彩棉纸" };
    var cup = state.cup || {};
    var cupObj = cups.find(function (c) { return c.id === cup.cupId; }) || { id: cup.cupId || "crystal_coupe", name: "宽口琉璃冰盏" };
    var moundObj = mounds.find(function (m) { return m.id === cup.moundId; }) || { id: cup.moundId || "kakigori_peak", name: "高耸刨冰雪峰" };
    var drizzleObj = drizzles.find(function (d) { return d.id === cup.drizzleMode; }) || { id: cup.drizzleMode || "top_ombre", name: "雪顶渐变浇淋" };
    var syrupObj = syrups.find(function (s) { return s.color === cup.drizzleColor; }) || { name: state.currentSauceName || "自调果酱" };

    var capacityG = CUP_CAPACITY_G[cupObj.id] || 280;
    var slush = state.slushState || {};
    var thickness = clampInt(slush.thickness, 0, 100, 75);
    var estimatedWeightG = Math.round(capacityG * (0.65 + (thickness / 100) * 0.45));

    // 原材统计（含自定义原料风味穿透）
    var items = Array.isArray(state.blenderItems) ? state.blenderItems : [];
    var countsByCat = { fruit: 0, ice: 0, liquid: 0, other: 0 };
    var byName = {};
    var toxicFlags = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it) continue;
      var cat = it.cat === "fruit" || it.cat === "ice" || it.cat === "liquid" ? it.cat : "other";
      countsByCat[cat]++;
      var nm = String(it.name || it.rawId || "原材").trim();
      byName[nm] = (byName[nm] || 0) + 1;
      if (TOXIC_OR_CHAOTIC_RE.test(nm)) toxicFlags.push(nm);
    }
    var ingredientList = Object.keys(byName).map(function (k) {
      return { name: k, count: byName[k] };
    });

    // 自定义风味名检测
    if (state.currentSauceName && TOXIC_OR_CHAOTIC_RE.test(state.currentSauceName)) {
      toxicFlags.push(state.currentSauceName);
    }
    if (state.currentJuiceName && TOXIC_OR_CHAOTIC_RE.test(state.currentJuiceName)) {
      toxicFlags.push(state.currentJuiceName);
    }

    // 色彩分层对比度
    var c1 = colorDist(cup.baseColor, cup.drizzleColor);
    var c2 = cup.hasThreeLayers ? colorDist(cup.baseColor, cup.bottomSyrupColor) : 0;
    var maxContrast = Math.max(c1, c2);
    var contrastLabel = maxContrast > 90 ? "撞色分层明晰" : (maxContrast >= 38 ? "柔光渐变晕染" : "同色系素雅均一");

    // 顶部装饰
    var decors = Array.isArray(state.decorations) ? state.decorations : [];
    var decorNames = decors.map(function (d) { return String(d.name || d.type || "饰件"); });
    for (var j = 0; j < decorNames.length; j++) {
      if (TOXIC_OR_CHAOTIC_RE.test(decorNames[j])) toxicFlags.push(decorNames[j]);
    }

    // 融合度与淋酱手工度
    var blendPct = clampInt((state.blender && state.blender.blendProgress != null ? state.blender.blendProgress : 1) * 100, 0, 100, 100);
    var pourBlobCount = Array.isArray(cup.pouredJuiceBlobs) ? cup.pouredJuiceBlobs.length : 0;
    var freeStrokeCount = Array.isArray(cup.freeDrizzleStrokes) ? cup.freeDrizzleStrokes.length : 0;

    var flavor = state.flavor || { fruity: 75, sweet: 68, acid: 45, milky: 55, chill: 88 };

    var fpPayload = [
      state.artStyle, sceneObj.name, cupObj.id, moundObj.id,
      cup.hasThreeLayers ? 1 : 0, cup.drizzleMode, cup.drizzleColor,
      blendPct, slush.iceRatio, slush.fruitRatio, slush.liquidRatio, slush.particleSize, slush.smoothness, slush.thickness,
      pourBlobCount, freeStrokeCount,
      ingredientList.map(function (x) { return x.name + "x" + x.count; }).sort().join(","),
      decorNames.slice().sort().join(",")
    ].join("|");

    return {
      fingerprint: fpPayload,
      artStyle: state.artStyle === "crystal" ? "晶透玻璃盏" : "水彩手绘",
      sceneName: sceneObj.name,
      cupName: cupObj.name,
      moundName: moundObj.name,
      estimatedWeightG: estimatedWeightG,
      hasThreeLayers: !!cup.hasThreeLayers,
      drizzleModeName: drizzleObj.name,
      drizzleFlavorName: syrupObj.name,
      pourBlobCount: pourBlobCount,
      freeStrokeCount: freeStrokeCount,
      blendPct: blendPct,
      slushState: {
        iceRatio: clampInt(slush.iceRatio, 0, 100, 65),
        fruitRatio: clampInt(slush.fruitRatio, 0, 100, 72),
        liquidRatio: clampInt(slush.liquidRatio, 0, 100, 45),
        particleSize: clampInt(slush.particleSize, 0, 100, 38),
        smoothness: clampInt(slush.smoothness, 0, 100, 75),
        thickness: thickness
      },
      countsByCat: countsByCat,
      ingredientTotal: items.length,
      ingredientList: ingredientList,
      decorNames: decorNames,
      contrast: maxContrast,
      contrastLabel: contrastLabel,
      flavor: flavor,
      toxicFlags: toxicFlags,
      title: (state.card && state.card.title) || "未命名夏日冰菓"
    };
  }

  function formatTelemetryForPrompt(t) {
    var ingStr = t.ingredientList.length
      ? t.ingredientList.map(function (x) { return x.name + "×" + x.count; }).join("、")
      : "未投入任何原材（空碗）";
    var decorStr = t.decorNames.length ? t.decorNames.join("、") : "无顶部装饰";
    return [
      "【冰沙物理定量遥测报告】",
      "- 作品名：" + t.title + "（画风：" + t.artStyle + " / 场景：" + t.sceneName + "）",
      "- 器皿与堆叠：" + t.cupName + " + " + t.moundName + "（估算净重约 " + t.estimatedWeightG + "g，" + (t.hasThreeLayers ? "三层渐变" : "单层实底") + "，色彩层次：" + t.contrastLabel + " Δ=" + t.contrast + "）",
      "- 搅拌融合度：" + t.blendPct + "%（投料共 " + t.ingredientTotal + " 份：鲜果茶露 " + t.countsByCat.fruit + " / 冰形 " + t.countsByCat.ice + " / 奶液基底 " + t.countsByCat.liquid + "）",
      "- 原材明细：" + ingStr,
      "- 物理质地：冰晶占比 " + t.slushState.iceRatio + "% / 果肉密度 " + t.slushState.fruitRatio + "% / 液感柔滑 " + t.slushState.liquidRatio + "% / 冰粒粗细 " + t.slushState.particleSize + " / 绵密度 " + t.slushState.smoothness + " / 堆叠浓稠 " + t.slushState.thickness,
      "- 淋酱工艺：" + t.drizzleModeName + "（" + t.drizzleFlavorName + "），流体局部倾倒点 " + t.pourBlobCount + " 处，自由手绘果酱轨迹 " + t.freeStrokeCount + " 笔",
      "- 顶部与侧壁装饰：" + decorStr,
      "- 5 维口味指标：果香 " + t.flavor.fruity + " / 甜润 " + t.flavor.sweet + " / 微酸 " + t.flavor.acid + " / 奶香 " + t.flavor.milky + " / 冰爽 " + t.flavor.chill,
      t.toxicFlags.length ? ("- 异常/暗黑原料警示：" + t.toxicFlags.join("、")) : "- 食品安全检测：正常可食用原料"
    ].join("\n");
  }

  // ==================== 2. 本地定量兜底评分 + 3 级 JSON 容错解析 ====================

  function buildLocalFallbackEvaluation(t) {
    var toxic = t.toxicFlags.length > 0;
    var empty = t.ingredientTotal === 0 && t.decorNames.length === 0;

    var textureScore = 76;
    if (empty) textureScore = 20;
    else {
      if (t.blendPct >= 80) textureScore += 8;
      else if (t.blendPct < 40) textureScore -= 18;
      if (t.slushState.smoothness >= 60 && t.slushState.iceRatio >= 45 && t.slushState.iceRatio <= 85) textureScore += 8;
      if (t.countsByCat.ice === 0) textureScore -= 14;
    }

    var flavorScore = 74;
    if (empty) flavorScore = 15;
    else {
      if (t.countsByCat.fruit >= 1 && t.countsByCat.liquid >= 1) flavorScore += 10;
      if (t.ingredientList.length >= 3) flavorScore += 6;
      if (t.flavor.sweet > 92 && t.flavor.acid < 18) flavorScore -= 10;
    }

    var visualScore = 72;
    if (empty) visualScore = 25;
    else {
      if (t.hasThreeLayers) visualScore += 7;
      if (t.contrast >= 38) visualScore += 6;
      if (t.decorNames.length >= 2 && t.decorNames.length <= 5) visualScore += 9;
      else if (t.decorNames.length === 0) visualScore -= 12;
      if (t.pourBlobCount > 0 || t.freeStrokeCount > 0) visualScore += 4;
    }

    var balanceScore = 75;
    if (empty) balanceScore = 18;
    else {
      if (t.flavor.chill >= 70 && t.flavor.fruity >= 60) balanceScore += 10;
      if (t.slushState.thickness >= 55 && t.slushState.thickness <= 90) balanceScore += 6;
    }

    if (toxic) {
      textureScore = Math.min(textureScore, 45);
      flavorScore = 8;
      balanceScore = 10;
    }

    textureScore = clampInt(textureScore, 5, 98, 75);
    flavorScore = clampInt(flavorScore, 5, 98, 75);
    visualScore = clampInt(visualScore, 5, 98, 75);
    balanceScore = clampInt(balanceScore, 5, 98, 75);
    var total = Math.round(textureScore * 0.28 + flavorScore * 0.30 + visualScore * 0.22 + balanceScore * 0.20);

    var grade = "清凉佳品";
    if (toxic) grade = "暗黑警示";
    else if (total >= 88) grade = "冰玉上品";
    else if (total >= 78) grade = "清凉佳品";
    else if (total >= 62) grade = "尚可消暑";
    else grade = "微瑕待调";

    var firstSpoon = toxic
      ? "刚入口便被异常配料「" + t.toxicFlags.join("、") + "」冲得直皱眉头，清凉感荡然无存。"
      : (empty
          ? "碗中几乎空空如也，只舀到一点孤零零的冷气，尚未成一碗完整冰沙。"
          : "第一勺切开「" + t.moundName + "」，" + (t.blendPct >= 80 ? "冰晶细密蓬松，入口即化" : "尚留粗糙大块碎冰，咬感偏硬") + "，带着" + t.drizzleFlavorName + "的清甜。");

    var midPalate = "以「" + t.cupName + "」盛装，" + (t.ingredientList.length ? ("底料由" + t.ingredientList.slice(0, 4).map(function (x) { return x.name; }).join("、") + "交织，") : "") +
      "果香度 " + t.flavor.fruity + "、冰爽度 " + t.flavor.chill + "，" + (t.decorNames.length ? ("搭配" + t.decorNames.slice(0, 3).join("与") + "增添咀嚼层次。") : "若能添一两样鲜果或白玉顶饰，口感会更立体。");

    var finishTip = toxic
      ? "建议立即倒掉重做，换用正常时令鲜果与奶液基底。"
      : (t.blendPct < 75
          ? "建议回第 2 步再搅打片刻提升细腻度，入口会更绵软。"
          : (t.decorNames.length < 2
              ? "构图略显素净，可在第 6 步点缀薄荷尖、白玉或鲜果丁提亮层次。"
              : "整体比例颇为均衡，若微调微酸与甜润落差，余韵会更显清冽。"));

    return {
      source: "local",
      total: total,
      grade: grade,
      scores: {
        texture: textureScore,
        flavor: flavorScore,
        visual: visualScore,
        balance: balanceScore
      },
      firstSpoon: firstSpoon,
      midPalate: midPalate,
      finishTip: finishTip,
      verdict: toxic
        ? "暗黑实验之作，慎入口中。"
        : (total >= 88 ? "冰晶如雪、果韵层叠，堪称夏日冰菓室上乘之作。" : "清甜解暑、层次清晰，稍作打磨更臻完美。")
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
    var texture = clampInt(sc.texture, 0, 100, fallbackEval.scores.texture);
    var flavor = clampInt(sc.flavor, 0, 100, fallbackEval.scores.flavor);
    var visual = clampInt(sc.visual, 0, 100, fallbackEval.scores.visual);
    var balance = clampInt(sc.balance, 0, 100, fallbackEval.scores.balance);
    var total = clampInt(parsed.total, 0, 100, Math.round(texture * 0.28 + flavor * 0.30 + visual * 0.22 + balance * 0.20));
    return {
      source: "ai",
      total: total,
      grade: String(parsed.grade || fallbackEval.grade).slice(0, 8),
      scores: { texture: texture, flavor: flavor, visual: visual, balance: balance },
      firstSpoon: String(parsed.firstSpoon || fallbackEval.firstSpoon).slice(0, 160),
      midPalate: String(parsed.midPalate || fallbackEval.midPalate).slice(0, 180),
      finishTip: String(parsed.finishTip || fallbackEval.finishTip).slice(0, 160),
      verdict: String(parsed.verdict || fallbackEval.verdict).slice(0, 80)
    };
  }

  // ==================== 3. 宣纸朱印《东汉冰政 · 自尝品鉴笺》UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || !global.document) return;
    sessionState.styleInjected = true;
    var st = global.document.createElement("style");
    st.id = "han-shavedice-sommelier-style";
    st.textContent = [
      ".hsom-mask{position:fixed;inset:0;z-index:9998;background:rgba(42,32,26,0.52);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:'Noto Serif SC','Songti SC',serif;}",
      ".hsom-paper{width:100%;max-width:410px;max-height:86dvh;background:#FAF5EB;border:1.5px solid #D9C8B0;border-radius:18px;box-shadow:0 22px 54px rgba(32,20,12,0.34);display:flex;flex-direction:column;overflow:hidden;color:#3E3128;}",
      ".hsom-hd{padding:12px 15px;background:linear-gradient(135deg,#F4EBDD,#EFE1CD);border-bottom:1px solid #DFCEB7;display:flex;align-items:center;justify-content:space-between;}",
      ".hsom-bd{padding:13px 15px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:10px;}",
      ".hsom-seal{display:inline-flex;align-items:center;justify-content:center;padding:3px 9px;border-radius:6px;border:1.5px solid #B83B3B;color:#B83B3B;font-size:11.5px;font-weight:800;letter-spacing:1px;background:rgba(184,59,59,0.06);}",
      ".hsom-delta{font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;}",
      ".hsom-delta.up{background:#E3F2E7;color:#2E6E43;}",
      ".hsom-delta.down{background:#FCE8E6;color:#A63636;}",
      ".hsom-bar-row{display:flex;align-items:center;gap:8px;font-size:11.5px;}",
      ".hsom-bar-track{flex:1;height:7px;border-radius:999px;background:#EAE0D0;overflow:hidden;}",
      ".hsom-bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#C97A63,#B84A4F);transition:width .35s ease;}",
      ".hsom-sec{padding:9px 11px;border-radius:12px;background:#FFFDF8;border:1px solid #E7DACA;font-size:12px;line-height:1.6;}",
      ".hsom-sec-t{font-size:11px;font-weight:800;color:#8E5A49;margin-bottom:3px;}",
      ".hsom-ft{padding:10px 15px;border-top:1px solid #E5D7C3;display:flex;gap:8px;background:#F6EFE3;}",
      ".hsom-btn{flex:1;padding:9px 12px;border-radius:11px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;}",
      ".hsom-btn.pri{border:none;background:#8F4349;color:#FFFDF9;}",
      ".hsom-btn.sec{border:1px solid #D6C3AA;background:#FFFDF8;color:#574234;}"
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
    mask.className = "hsom-mask";
    var loading = !!opts.loading;
    var r = opts.result;
    var t = opts.telemetry;
    var prevTotal = opts.prevTotal;
    var previewUrl = opts.previewUrl || "";

    var bodyHtml = "";
    if (loading) {
      bodyHtml =
        '<div style="padding:28px 12px;text-align:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:110px;height:125px;object-fit:cover;border-radius:14px;border:1px solid #DFCEB7;margin-bottom:10px;" />' : "") +
          '<div style="font-size:13.5px;font-weight:800;color:#4C382B;">正在舀起第一勺细品定分...</div>' +
          '<div style="font-size:11.5px;color:#8A7665;margin-top:5px;">采样冰晶融化速度、三层果酱晕染与 5 维口味平衡</div>' +
        "</div>";
    } else if (r) {
      var deltaHtml = "";
      if (typeof prevTotal === "number" && prevTotal !== r.total) {
        var diff = r.total - prevTotal;
        deltaHtml = '<span class="hsom-delta ' + (diff > 0 ? "up" : "down") + '">' + (diff > 0 ? ("较上次 +" + diff) : ("较上次 " + diff)) + "</span>";
      }
      var dims = [
        { k: "texture", label: "冰晶质地" },
        { k: "flavor", label: "风味层次" },
        { k: "visual", label: "视觉构图" },
        { k: "balance", label: "清凉平衡" }
      ];
      var barsHtml = dims.map(function (d) {
        var val = r.scores[d.k] || 0;
        return (
          '<div class="hsom-bar-row">' +
            '<span style="width:52px;color:#6E5A4B;font-weight:700;">' + d.label + "</span>" +
            '<div class="hsom-bar-track"><div class="hsom-bar-fill" style="width:' + val + '%;"></div></div>' +
            '<span style="width:26px;text-align:right;font-weight:800;color:#4A372B;">' + val + "</span>" +
          "</div>"
        );
      }).join("");

      bodyHtml =
        '<div style="display:flex;gap:12px;align-items:center;">' +
          (previewUrl ? '<img src="' + escHtml(previewUrl) + '" style="width:82px;height:94px;object-fit:cover;border-radius:12px;border:1px solid #DFCEB7;flex-shrink:0;" />' : "") +
          '<div style="flex:1;min-width:0;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              '<span style="font-size:28px;font-weight:900;color:#9B3A40;line-height:1;">' + r.total + '</span>' +
              '<span style="font-size:11px;color:#8A7665;">/ 100</span>' +
              '<span class="hsom-seal">' + escHtml(r.grade) + "</span>" +
              deltaHtml +
            "</div>" +
            '<div style="font-size:11.5px;color:#6D5A4B;margin-top:6px;line-height:1.45;">' + escHtml(t.cupName) + " · " + escHtml(t.moundName) + " · 约 " + t.estimatedWeightG + "g · 融合 " + t.blendPct + "%</div>" +
            '<div style="font-size:11px;color:#9A8574;margin-top:2px;">' + (r.source === "ai" ? "AI 专业冰菓品鉴师定分" : "离线定量规则品鉴") + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="hsom-sec" style="display:flex;flex-direction:column;gap:6px;">' + barsHtml + "</div>" +
        '<div class="hsom-sec"><div class="hsom-sec-t">第一勺初感</div><div>' + escHtml(r.firstSpoon) + "</div></div>" +
        '<div class="hsom-sec"><div class="hsom-sec-t">中段风味与质地</div><div>' + escHtml(r.midPalate) + "</div></div>" +
        '<div class="hsom-sec"><div class="hsom-sec-t">余韵与调改建议</div><div>' + escHtml(r.finishTip) + "</div></div>" +
        '<div style="padding:8px 11px;border-radius:10px;background:#F3E7D6;border:1px dashed #D6BE9F;font-size:12px;font-weight:700;color:#5D3E32;text-align:center;">「' + escHtml(r.verdict) + "」</div>";
    }

    mask.innerHTML =
      '<div class="hsom-paper">' +
        '<div class="hsom-hd">' +
          '<div style="display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#4A3528;">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9B3A40" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2.5 0 4.5 2 4.5 4.5S14.5 12 12 12s-4.5-2-4.5-4.5S9.5 3 12 3z"/><path d="M12 12v9"/><path d="M9 21h6"/></svg>' +
            '<span>东汉冰政 · 自尝品鉴笺</span>' +
          "</div>" +
          '<button type="button" id="hsom-close-x" style="width:28px;height:28px;border-radius:50%;border:1px solid #D9C7AF;background:#FAF5EB;color:#5B4638;cursor:pointer;font-size:15px;">×</button>' +
        "</div>" +
        '<div class="hsom-bd">' + bodyHtml + "</div>" +
        '<div class="hsom-ft">' +
          '<button type="button" class="hsom-btn sec" id="hsom-close-btn">继续调冰</button>' +
          '<button type="button" class="hsom-btn pri" id="hsom-retaste-btn" ' + (loading ? "disabled" : "") + ">重新品鉴</button>" +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    sessionState.modalEl = mask;

    mask.addEventListener("click", function (e) { if (e.target === mask) closeModal(); });
    var cx = mask.querySelector("#hsom-close-x");
    var cb = mask.querySelector("#hsom-close-btn");
    var rb = mask.querySelector("#hsom-retaste-btn");
    if (cx) cx.onclick = closeModal;
    if (cb) cb.onclick = closeModal;
    if (rb && opts.onRetaste) rb.onclick = opts.onRetaste;
  }

  // ==================== 4. 公开入口：openAndTaste / resetSession ====================

  async function openAndTaste(ctx, forceRefresh) {
    var telemetry = buildQuantitativeTelemetry(ctx);
    var previewUrl = "";
    try {
      if (ctx && typeof ctx.getCanvasThumb === "function") previewUrl = ctx.getCanvasThumb();
    } catch (_) {}

    // 配方指纹命中缓存（未改动配方且非强制刷新时，直接复用上次品鉴结果）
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
        "你是「东汉冰政 · 专业冰菓品鉴师」，负责对玩家亲手调制的夏日冰沙进行客观、细致、反讨好（Anti-Sycophancy）的定量品鉴与打分。\n" +
        "评分铁律：\n" +
        "1. 严格依据物理定量遥测数据与画面事实打分：空碗、未搅匀（融合度<40%）、缺冰、过甜无酸、暗黑/不可食用原料必须诚实扣分，绝不盲目吹捧！\n" +
        "2. 若有上次品鉴分值对比，须客观反映此次调改后的进步或退步。\n" +
        "3. 全程严禁使用 Emoji，语言雅致有画面感，只输出一个合法 JSON 对象：\n" +
        '{"total":86,"grade":"4字品级如冰玉上品/清凉佳品/尚可消暑/微瑕待调/暗黑警示","scores":{"texture":88,"flavor":85,"visual":86,"balance":84},' +
        '"firstSpoon":"第一勺入口的冰晶融感与初味（35~75字）","midPalate":"中段果香/奶香/淋酱与顶饰层次（40~85字）","finishTip":"余韵评价与1条具体可执行的调改建议（30~70字）","verdict":"12~26字凝练总评"}';
      var userPrompt = formatTelemetryForPrompt(telemetry) + (prevTotal != null ? ("\n上一次调改前总分：" + prevTotal + " 分。") : "");
      try {
        var rpcRes = await ctx.requestHost("WORKSHOP_SHAVEDICE_SOMMELIER_REQUEST", {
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

  global.HanShavedIceSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

