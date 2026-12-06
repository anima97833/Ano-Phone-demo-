/**
 * Milvus/han_drink_sommelier_engine.js
 * 「东汉工坊 · 饮品工坊：『自尝』AI 专业评酒师全维度定量品鉴与打分引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，手绘极简 SVG）：
 * 1. 全维度物理定量遥测采集（满杯度/ml换算、逐种酒液ml与占比、RGB分层对比度、捣料份数与捣碎度、挂杯/冰杯/点睛/香雾、自定义自由风味穿透）
 * 2. 反讨好（Anti-Sycophancy）专业评酒师 Prompt + 3 级 JSON 容错/截断抢救解析
 * 3. 配方指纹缓存 + 调改前后分差对比（Delta 机制）+ 并发互斥锁
 * 4. 宣纸朱印《东汉酒政 · 自尝品鉴笺》独立浮层 UI + 本地定量规则兜底评分
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";

  var GLASS_CAPACITY_ML = {
    goblet: 220,
    yushang: 160,
    coupe: 180,
    rocks: 240,
    celadon: 190
  };

  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水/i;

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

  function getCustomEngine() {
    return global.HanDrinkCustomEngine || null;
  }

  function lookupCustomWine(name) {
    var ce = getCustomEngine();
    if (ce && typeof ce.getCustomWineByName === "function") {
      try { return ce.getCustomWineByName(name) || null; } catch (_) { }
    }
    return null;
  }

  function lookupCustomMuddle(item) {
    if (!item) return "";
    if (item.tasteDesc && String(item.tasteDesc).trim()) return String(item.tasteDesc).trim();
    var ce = getCustomEngine();
    if (ce && typeof ce.getCustomMuddleById === "function" && item.id) {
      try {
        var found = ce.getCustomMuddleById(item.id);
        if (found && found.tasteDesc) return String(found.tasteDesc).trim();
      } catch (_) { }
    }
    return "";
  }

  function lookupCustomGarnish(item) {
    if (!item) return "";
    if (item.tasteDesc && String(item.tasteDesc).trim()) return String(item.tasteDesc).trim();
    var ce = getCustomEngine();
    if (ce && typeof ce.getCustomGarnishById === "function" && item.id) {
      try {
        var found = ce.getCustomGarnishById(item.id);
        if (found && found.tasteDesc) return String(found.tasteDesc).trim();
      } catch (_) { }
    }
    return "";
  }

  // ==================== 1. 物理分层清晰度采样 ====================

  function sampleLayerContrast(liquid) {
    if (!liquid || !liquid.nx || !liquid.ny || !liquid.r || !liquid.g || !liquid.b || !liquid.a) {
      return { contrast: 0, label: "无液层" };
    }
    var fill = Number(liquid.fillLevel) || 0;
    var topRow = Math.floor(fill * liquid.ny) - 1;
    if (topRow < 3) return { contrast: 0, label: "液层过浅" };

    var nx = liquid.nx;
    var sampleRowRgb = function (row) {
      var r = 0, g = 0, b = 0, cnt = 0;
      var xStart = Math.max(0, Math.floor(nx * 0.25));
      var xEnd = Math.min(nx - 1, Math.ceil(nx * 0.75));
      for (var x = xStart; x <= xEnd; x++) {
        var i = row * nx + x;
        if (liquid.a[i] > 0.1) {
          r += liquid.r[i];
          g += liquid.g[i];
          b += liquid.b[i];
          cnt++;
        }
      }
      if (cnt === 0) return null;
      return [r / cnt, g / cnt, b / cnt];
    };

    var botRgb = sampleRowRgb(Math.max(0, Math.floor(topRow * 0.14)));
    var midRgb = sampleRowRgb(Math.floor(topRow * 0.5));
    var topRgb = sampleRowRgb(Math.max(0, Math.floor(topRow * 0.86)));
    if (!botRgb || !topRgb) return { contrast: 0, label: "均匀单色" };

    var dist = function (c1, c2) {
      if (!c1 || !c2) return 0;
      var dr = c1[0] - c2[0], dg = c1[1] - c2[1], db = c1[2] - c2[2];
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    var maxDiff = Math.round(Math.max(dist(botRgb, topRgb), dist(botRgb, midRgb), dist(midRgb, topRgb)));
    var label = "通体均一融合";
    if (maxDiff > 55) label = "分层流霞分明";
    else if (maxDiff >= 25) label = "柔光过渡晕染";
    return { contrast: maxDiff, label: label };
  }

  function describeFillStage(fillPct) {
    if (fillPct <= 3) return "空盏";
    if (fillPct < 18) return "杯底浅浅一层";
    if (fillPct < 38) return "约三成满（偏少）";
    if (fillPct < 58) return "约半杯（中等偏浅）";
    if (fillPct < 78) return "六至七分满（标准品鉴量）";
    if (fillPct < 93) return "八至九分满（丰盈饱满）";
    return "濒临杯口满溢";
  }

  function describeFoamStage(foamLevel) {
    var fl = Number(foamLevel) || 0;
    if (fl < 0.015) return "无明显酒沫（液面清透）";
    if (fl < 0.055) return "薄层微沫";
    return "绵密厚实酒沫";
  }

  // ==================== 2. 全维度物理定量遥测采集 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var liquid = (ctx && ctx.liquid) || {};
    var scenes = (ctx && Array.isArray(ctx.SCENE_THEMES)) ? ctx.SCENE_THEMES : [];
    var sceneObj = scenes[state.sceneIdx || 0] || { name: "烛影夜轩" };

    var glass = state.glass || { id: "goblet", name: "夜光高脚杯", sub: "" };
    var capacityMl = GLASS_CAPACITY_ML[glass.id] || 200;

    var rawFill = Math.max(0, Math.min(0.92, Number(liquid.fillLevel) || 0));
    var fillPct = Math.min(100, Math.round((rawFill / 0.90) * 100));
    var totalMl = Math.round(capacityMl * (fillPct / 100));

    // 1) 逐种酒液定量
    var pourLog = state.pourLog || {};
    var pourKeys = Object.keys(pourLog).filter(function (k) { return Number(pourLog[k]) > 0; });
    var pourRawSum = pourKeys.reduce(function (s, k) { return s + (Number(pourLog[k]) || 0); }, 0);
    var wines = [];
    var customFlavorFlags = [];

    for (var i = 0; i < pourKeys.length; i++) {
      var wName = pourKeys[i];
      var wAmt = Number(pourLog[wName]) || 0;
      var ratioPct = pourRawSum > 0 ? Math.round((wAmt / pourRawSum) * 100) : 0;
      var wMl = totalMl > 0 ? Math.max(1, Math.round((totalMl * wAmt) / pourRawSum)) : 0;
      var cw = lookupCustomWine(wName);
      var tasteDesc = cw && cw.tasteDesc ? String(cw.tasteDesc).trim() : "";
      if (tasteDesc) {
        customFlavorFlags.push({
          category: "自酿酒液",
          name: wName,
          amountDesc: wMl + "ml（占酒液" + ratioPct + "%）",
          tasteDesc: tasteDesc,
          chaotic: TOXIC_OR_CHAOTIC_RE.test(wName + " " + tasteDesc)
        });
      }
      wines.push({
        name: wName,
        rawAmount: Math.round(wAmt * 1000) / 1000,
        ratioPct: ratioPct,
        ml: wMl,
        isCustom: Boolean(cw),
        tasteDesc: tasteDesc
      });
    }
    wines.sort(function (a, b) { return b.ratioPct - a.ratioPct; });

    // 2) 杯底捣料聚合（精确份数与平均捣碎度）
    var muddleList = Array.isArray(state.muddleItems) ? state.muddleItems : [];
    var muddleMap = {};
    for (var m = 0; m < muddleList.length; m++) {
      var mi = muddleList[m];
      if (!mi || !mi.name) continue;
      var mKey = mi.name;
      if (!muddleMap[mKey]) {
        muddleMap[mKey] = {
          name: mi.name,
          count: 0,
          crushSum: 0,
          isCustom: Boolean(mi.isCustom),
          tasteDesc: lookupCustomMuddle(mi)
        };
      }
      muddleMap[mKey].count += 1;
      muddleMap[mKey].crushSum += Math.max(0, Math.min(1, Number(mi.crush) || 0));
      if (!muddleMap[mKey].tasteDesc) muddleMap[mKey].tasteDesc = lookupCustomMuddle(mi);
    }
    var muddles = Object.keys(muddleMap).map(function (k) {
      var it = muddleMap[k];
      var avgCrushPct = it.count > 0 ? Math.round((it.crushSum / it.count) * 100) : 0;
      if (it.tasteDesc) {
        customFlavorFlags.push({
          category: "杯底捣料",
          name: it.name,
          amountDesc: it.count + "份（捣碎度" + avgCrushPct + "%）",
          tasteDesc: it.tasteDesc,
          chaotic: TOXIC_OR_CHAOTIC_RE.test(it.name + " " + it.tasteDesc)
        });
      }
      return {
        name: it.name,
        count: it.count,
        avgCrushPct: avgCrushPct,
        isCustom: it.isCustom,
        tasteDesc: it.tasteDesc
      };
    });

    // 3) 点睛饰品聚合（杯中 + 杯口）
    var aggregateGarnishes = function (arr, placeLabel) {
      var gMap = {};
      (Array.isArray(arr) ? arr : []).forEach(function (g) {
        if (!g || !g.name) return;
        if (!gMap[g.name]) {
          gMap[g.name] = {
            name: g.name,
            count: 0,
            isCustom: Boolean(g.isCustom),
            tasteDesc: lookupCustomGarnish(g)
          };
        }
        gMap[g.name].count += 1;
        if (!gMap[g.name].tasteDesc) gMap[g.name].tasteDesc = lookupCustomGarnish(g);
      });
      return Object.keys(gMap).map(function (k) {
        var it = gMap[k];
        if (it.tasteDesc) {
          customFlavorFlags.push({
            category: placeLabel,
            name: it.name,
            amountDesc: it.count + "件",
            tasteDesc: it.tasteDesc,
            chaotic: TOXIC_OR_CHAOTIC_RE.test(it.name + " " + it.tasteDesc)
          });
        }
        return it;
      });
    };

    var inWineGarnishes = aggregateGarnishes(state.inWineItems, "杯中浮饰");
    var rimGarnishes = aggregateGarnishes(state.rimItems, "杯口挂饰");

    // 4) 四维参考风味
    var flavor = { sweet: 0, sour: 0, floral: 0, abv: 0 };
    if (ctx && typeof ctx.computeFlavorProfile === "function") {
      try {
        var f = ctx.computeFlavorProfile();
        if (f) {
          flavor.sweet = Math.round((Number(f.sweet) || 0) * 100);
          flavor.sour = Math.round((Number(f.sour) || 0) * 100);
          flavor.floral = Math.round((Number(f.floral) || 0) * 100);
          flavor.abv = Math.round((Number(f.abv) || 0) * 100);
        }
      } catch (_) { }
    }

    var layerInfo = sampleLayerContrast(liquid);
    var iceObj = state.iceType || { id: "none", name: "去冰" };
    var rimObj = state.rimCrust || { id: "none", name: "素净杯口", tasteNote: "" };
    var stirrerObj = state.stirrer || { id: "none", name: "无饮具" };
    var aromaObj = state.aroma || { id: "none", name: "无喷香" };

    var totalMuddleCount = muddleList.length;
    var hasChaotic = customFlavorFlags.some(function (x) { return x.chaotic; });

    return {
      sceneName: sceneObj.name || "烛影夜轩",
      drinkTitle: (state.card && state.card.title) ? String(state.card.title).trim() : "未命名试作",
      stepIndex: Number(state.step) || 0,
      glass: {
        id: glass.id || "goblet",
        name: glass.name || "夜光高脚杯",
        capacityMl: capacityMl,
        chilled: Boolean(state.chilled),
        rimCrustName: rimObj.name || "素净杯口",
        rimCrustId: rimObj.id || "none",
        rimCrustTasteNote: rimObj.tasteNote || ""
      },
      liquid: {
        fillLevel: Math.round(rawFill * 1000) / 1000,
        fillPct: fillPct,
        fillStageLabel: describeFillStage(fillPct),
        totalMl: totalMl,
        foamLevel: Math.round((Number(liquid.foamLevel) || 0) * 1000) / 1000,
        foamLabel: describeFoamStage(liquid.foamLevel),
        layerContrast: layerInfo.contrast,
        layerLabel: layerInfo.label,
        pourMode: state.pourMode === "float" ? "缓流浮层" : "直接倾倒",
        stirCount: Number(state.stirCount) || 0,
        mixTool: state.mixTool === "shaker" ? "摇壶摇和" : "吧勺轻搅",
        wines: wines
      },
      ice: {
        id: iceObj.id || "none",
        name: iceObj.name || "去冰",
        pieceCount: Array.isArray(state.icePieces) ? state.icePieces.length : 0
      },
      muddles: {
        totalCount: totalMuddleCount,
        items: muddles
      },
      garnish: {
        inWine: inWineGarnishes,
        rim: rimGarnishes,
        stirrerName: stirrerObj.id !== "none" ? stirrerObj.name : "无",
        aromaName: aromaObj.id !== "none" ? aromaObj.name : "无"
      },
      flavor4D: flavor,
      customFlavorFlags: customFlavorFlags,
      hasUnusualFlavors: customFlavorFlags.length > 0,
      hasChaoticIngredients: hasChaotic
    };
  }

  function computeRecipeFingerprint(t) {
    if (!t) return "";
    var parts = [
      t.glass.id,
      t.glass.rimCrustId,
      t.glass.chilled ? "1" : "0",
      t.ice.id,
      Math.round(t.liquid.fillPct / 2),
      Math.round(t.liquid.foamLevel * 50),
      t.liquid.stirCount,
      t.liquid.wines.map(function (w) { return w.name + ":" + Math.round(w.rawAmount * 50); }).join(","),
      t.muddles.items.map(function (m) { return m.name + ":" + m.count + ":" + Math.round(m.avgCrushPct / 5); }).join(","),
      t.garnish.inWine.map(function (g) { return g.name + ":" + g.count; }).join(","),
      t.garnish.rim.map(function (g) { return g.name + ":" + g.count; }).join(","),
      t.garnish.stirrerName,
      t.garnish.aromaName
    ];
    return parts.join("|");
  }

  // ==================== 3. 画布预览截图压缩 ====================

  function captureCanvasPreview(canvas) {
    if (!canvas || typeof canvas.toDataURL !== "function") return "";
    try {
      var targetW = 400;
      var scale = targetW / (canvas.width || 720);
      var targetH = Math.max(100, Math.round((canvas.height || 760) * scale));
      var off = document.createElement("canvas");
      off.width = targetW;
      off.height = targetH;
      var octx = off.getContext("2d");
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 4. 专业评酒师 Prompt 构建 ====================

  function buildSommelierPrompts(t, prevRecord) {
    var sysPrompt =
      "你是「东汉酒政 · 首席品鉴官」，兼具国际侍酒师感官分析专业素养与雅致古风笔法，受邀为眼前的手作饮品进行匿名、客观、严谨的【自尝专业品鉴与百分制打分】。\n" +
      "【铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！你不是讨好用户的侍从，而是权威评酒官：\n" +
      "   - 若原料中出现刺鼻、不可食用、生化猎奇类自定义风味（如氨水、洗洁精、臭豆腐卤、超量生蒜、芥末、鲱鱼、泥土等），必须按真实感官冲击实事求是重扣分（总分压在 0~28 分，评级为「奇诡实验」或「生化危饮」），详写闻香呛鼻、入口灼喉或反胃反应，绝不允许强行夸赞！\n" +
      "   - 若出现工艺明显失衡：如液量过少（<30%仅浅底）、濒临溢出（>=95%）、纯高甜糖浆无酸度解腻、纯高酒度烈酒无冰无稀释、杯底料堆过多（>=10份如粥）、或放了薄荷/鲜果却完全未捣（捣碎度0%）导致香气未释，必须精准点名并扣分。\n" +
      "   - 只有器皿、冰度、液量（六至九分满为佳）、酸甜苦酒韵配比、捣碎火候、分层/摇和工艺与点睛香气高度协调，才给 85~96 分；97 分以上极难获得。\n" +
      "2. 定量精准：在 ratioAudit（配比诊断）中，必须直接引用提供给你的具体毫升数（ml）、占比（%）、份数、捣碎度（%）或搅拌次数进行硬核剖析，做到「具体到每一滴酒和每一份料」。\n" +
      "3. 禁止输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，不要包含任何 Markdown 代码块以外的多余前后缀说明，结构如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "传世佳酿|雅阁上品|尚可入口|失衡试作|奇诡实验|生化危饮 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"appearance":0-100,"aroma":0-100,"balance":0-100,"craft":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "visual": "观色、酒器、挂杯与分层/酒沫表现（40-80字）",\n' +
      '    "nose": "闻香前调、雾气与饰品/奇异原料气味（40-80字）",\n' +
      '    "palate": "入口前/中/尾调质感与风味冲击（50-100字）",\n' +
      '    "ratioAudit": "硬核定量诊断：点名具体酒液ml与占比、具体捣料份数与捣碎度%、冰量/搅拌火候是否得当（70-130字）",\n' +
      '    "verdict": "具体可操作的调改建议：下一步该增减什么酒、调多少料或如何收尾（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次品鉴记录，简述本次调改进步或退步原因（20-45字）；若无则填空字符串"\n' +
      "}";

    var wineLines = t.liquid.wines.length > 0
      ? t.liquid.wines.map(function (w, idx) {
          return (idx + 1) + ". " + w.name + "：约 " + w.ml + "ml（占酒液 " + w.ratioPct + "%）" +
            (w.isCustom ? " [玩家自酿]" : "") +
            (w.tasteDesc ? " → 真实风味设定：「" + w.tasteDesc + "」" : "");
        }).join("\n")
      : "（尚未注入任何酒液，仅有杯底原汁或空杯）";

    var muddleLines = t.muddles.items.length > 0
      ? t.muddles.items.map(function (m) {
          return "- " + m.name + " ×" + m.count + "份，平均捣碎度 " + m.avgCrushPct + "%" +
            (m.tasteDesc ? " → 真实风味设定：「" + m.tasteDesc + "」" : "");
        }).join("\n")
      : "无杯底捣料";

    var inGarnishStr = t.garnish.inWine.length > 0
      ? t.garnish.inWine.map(function (g) { return g.name + "×" + g.count + (g.tasteDesc ? "(" + g.tasteDesc + ")" : ""); }).join("、")
      : "无";
    var rimGarnishStr = t.garnish.rim.length > 0
      ? t.garnish.rim.map(function (g) { return g.name + "×" + g.count + (g.tasteDesc ? "(" + g.tasteDesc + ")" : ""); }).join("、")
      : "无";

    var customAlertBlock = "";
    if (t.customFlavorFlags.length > 0) {
      customAlertBlock =
        "\n【重点关注 · 玩家自定义特殊原料风味（务必按字面真实感官评判）】\n" +
        t.customFlavorFlags.map(function (cf) {
          return "- [" + cf.category + "] " + cf.name + "（" + cf.amountDesc + "）：" + cf.tasteDesc;
        }).join("\n") + "\n";
    }

    var prevBlock = "";
    if (prevRecord && prevRecord.result) {
      prevBlock =
        "\n【前次自尝对比基线】\n" +
        "- 上一次总分：" + prevRecord.result.totalScore + " 分（" + prevRecord.result.grade + "）\n" +
        "- 上一次总评：" + (prevRecord.result.headline || "") + "\n" +
        "- 上一次配比诊断：" + (prevRecord.result.tastingNotes && prevRecord.result.tastingNotes.ratioAudit || "") + "\n" +
        "请对比本次配方与上一次的变化，在 deltaNote 中点评此次调改是精进了还是画蛇添足。\n";
    }

    var userPrompt =
      "请对以下东汉工坊实时酒杯进行专业品鉴并严格按 JSON 输出：\n\n" +
      "【器皿与环境】\n" +
      "- 景致：" + t.sceneName + "；当前题名：《" + t.drinkTitle + "》\n" +
      "- 酒器：" + t.glass.name + "（满容积约 " + t.glass.capacityMl + "ml）\n" +
      "- 冰杯状态：" + (t.glass.chilled ? "已冰杯（外壁凝露）" : "常温素杯") + "\n" +
      "- 挂杯口：" + t.glass.rimCrustName + (t.glass.rimCrustTasteNote ? "（口感影响：" + t.glass.rimCrustTasteNote + "）" : "") + "\n\n" +
      "【液量与工艺火候】\n" +
      "- 满杯度：" + t.liquid.fillPct + "%（" + t.liquid.fillStageLabel + "），当前总液量约 " + t.liquid.totalMl + "ml\n" +
      "- 视觉分层状态：" + t.liquid.layerLabel + "（顶底RGB色差值 " + t.liquid.layerContrast + "）\n" +
      "- 注酒与搅和：" + t.liquid.pourMode + "；" + t.liquid.mixTool + "，已搅和 " + t.liquid.stirCount + " 次；酒沫状态：" + t.liquid.foamLabel + "\n\n" +
      "【逐种酒液精确定量配方】\n" + wineLines + "\n\n" +
      "【冰块与杯底捣料定量（总投入 " + t.muddles.totalCount + " 份）】\n" +
      "- 冰型：" + t.ice.name + "（实体冰块 " + t.ice.pieceCount + " 枚）\n" +
      muddleLines + "\n\n" +
      "【点睛饰品、饮具与香雾】\n" +
      "- 杯中浮饰：" + inGarnishStr + "\n" +
      "- 杯口挂饰：" + rimGarnishStr + "\n" +
      "- 饮具：" + t.garnish.stirrerName + "；喷香雾气：" + t.garnish.aromaName + "\n\n" +
      "【四维基础风味参考值】\n" +
      "- 甘甜 " + t.flavor4D.sweet + "% | 清酸 " + t.flavor4D.sour + "% | 花果 " + t.flavor4D.floral + "% | 酒韵 " + t.flavor4D.abv + "%\n" +
      customAlertBlock +
      prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 5. 3 级容错 JSON 抢救解析 ====================

  function mapScoreToGrade(score) {
    if (score >= 90) return "传世佳酿";
    if (score >= 80) return "雅阁上品";
    if (score >= 65) return "尚可入口";
    if (score >= 45) return "失衡试作";
    if (score >= 20) return "奇诡实验";
    return "生化危饮";
  }

  function stripEmoji(text) {
    return String(text || "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").trim();
  }

  function extractFieldByRegex(raw, key) {
    var re = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
    var m = raw.match(re);
    if (!m) return "";
    return m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"').trim();
  }

  function extractNumberByRegex(raw, key) {
    var re = new RegExp('"' + key + '"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)');
    var m = raw.match(re);
    return m ? Number(m[1]) : NaN;
  }

  function parseSommelierResponse(rawText, telemetry) {
    if (!rawText || !String(rawText).trim()) return null;
    var cleaned = String(rawText)
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();

    var obj = null;
    // Level 1: Direct JSON.parse
    try { obj = JSON.parse(cleaned); } catch (_) { }

    // Level 2: Extract outer braces + clean trailing commas & control newlines
    if (!obj) {
      var s = cleaned.indexOf("{");
      var e = cleaned.lastIndexOf("}");
      if (s >= 0 && e > s) {
        var slice = cleaned.slice(s, e + 1)
          .replace(/,\s*([}\]])/g, "$1")
          .replace(/[\u0000-\u0019]+/g, " ");
        try { obj = JSON.parse(slice); } catch (_) { }
      }
    }

    // Level 3: Field-level regex rescue for truncated JSON
    if (!obj) {
      var rescuedScore = extractNumberByRegex(cleaned, "totalScore");
      var rescuedHeadline = extractFieldByRegex(cleaned, "headline");
      var rescuedAudit = extractFieldByRegex(cleaned, "ratioAudit");
      var rescuedPalate = extractFieldByRegex(cleaned, "palate");
      if (isFinite(rescuedScore) || rescuedHeadline || rescuedAudit || rescuedPalate) {
        var sc = isFinite(rescuedScore) ? clampInt(rescuedScore, 0, 100, 68) : 68;
        obj = {
          totalScore: sc,
          grade: extractFieldByRegex(cleaned, "grade") || mapScoreToGrade(sc),
          headline: rescuedHeadline || "酒液层次已具雏形，细处尚可再斟酌",
          dimensions: {
            appearance: clampInt(extractNumberByRegex(cleaned, "appearance"), 0, 100, sc),
            aroma: clampInt(extractNumberByRegex(cleaned, "aroma"), 0, 100, sc),
            balance: clampInt(extractNumberByRegex(cleaned, "balance"), 0, 100, sc),
            craft: clampInt(extractNumberByRegex(cleaned, "craft"), 0, 100, sc),
            creativity: clampInt(extractNumberByRegex(cleaned, "creativity"), 0, 100, sc)
          },
          tags: ["现场试味"],
          tastingNotes: {
            visual: extractFieldByRegex(cleaned, "visual") || "器皿与液色初成，可进一步留意分层清晰度。",
            nose: extractFieldByRegex(cleaned, "nose") || "杯口香气随温度缓释。",
            palate: rescuedPalate || "入口风味层次与配比直接相关。",
            ratioAudit: rescuedAudit || "当前液量约 " + (telemetry ? telemetry.liquid.totalMl : 0) + "ml，可结合酒单配比继续微调。",
            verdict: extractFieldByRegex(cleaned, "verdict") || "可酌情调整主副酒液比例后再试一次。"
          },
          deltaNote: extractFieldByRegex(cleaned, "deltaNote") || ""
        };
      }
    }

    if (!obj || typeof obj !== "object") return null;

    var totalScore = clampInt(obj.totalScore, 0, 100, 72);
    var dims = obj.dimensions || {};
    var notes = obj.tastingNotes || {};
    var tags = Array.isArray(obj.tags)
      ? obj.tags.map(function (x) { return stripEmoji(x).slice(0, 8); }).filter(Boolean).slice(0, 4)
      : [];
    if (tags.length === 0) tags = [mapScoreToGrade(totalScore)];

    return {
      source: "ai",
      totalScore: totalScore,
      grade: stripEmoji(obj.grade) || mapScoreToGrade(totalScore),
      headline: stripEmoji(obj.headline) || "风味自有章法，细品可见火候",
      dimensions: {
        appearance: clampInt(dims.appearance, 0, 100, totalScore),
        aroma: clampInt(dims.aroma, 0, 100, totalScore),
        balance: clampInt(dims.balance, 0, 100, totalScore),
        craft: clampInt(dims.craft, 0, 100, totalScore),
        creativity: clampInt(dims.creativity, 0, 100, totalScore)
      },
      tags: tags,
      tastingNotes: {
        visual: stripEmoji(notes.visual) || "杯型与液色呼应得宜。",
        nose: stripEmoji(notes.nose) || "闻香清透自然。",
        palate: stripEmoji(notes.palate) || "入口层次分明。",
        ratioAudit: stripEmoji(notes.ratioAudit) || "配比整体稳妥。",
        verdict: stripEmoji(notes.verdict) || "可按个人偏好微调余韵。"
      },
      deltaNote: stripEmoji(obj.deltaNote || "")
    };
  }

  // ==================== 6. 空杯拦截 & 本地规则定量兜底引擎 ====================

  function buildEmptyCupEvaluation(t) {
    var hasStuff = t.muddles.totalCount > 0 || t.glass.rimCrustId !== "none" || t.ice.id !== "none";
    if (!hasStuff) {
      return {
        source: "local_guard",
        totalScore: 0,
        grade: "空盏品风",
        headline: "举起一只" + t.glass.name + "，品了半晌东汉清风",
        dimensions: { appearance: 18, aroma: 5, balance: 0, craft: 0, creativity: 10 },
        tags: ["空杯试味", "尚未注酒"],
        tastingNotes: {
          visual: "眼前仅有一只" + (t.glass.chilled ? "凝着冰雾的" : "素净的") + t.glass.name + "，液面尚为 0ml。",
          nose: "除杯壁微凉气息外，暂未闻及任何酒香或果韵。",
          palate: "抿了一口空气，前调清冷，中调虚无，尾调略显尴尬。",
          ratioAudit: "当前满杯度 0%（0ml），杯底捣料 0 份。评酒官巧妇难为无米之炊，请至少先倾壶注酒后再试味。",
          verdict: "建议先落冰捣料，再切至「注酒」倾入 2~3 种心仪酒液至六至八分满，届时再来召唤品鉴。"
        },
        deltaNote: ""
      };
    }
    return {
      source: "local_guard",
      totalScore: 12,
      grade: "有器无酒",
      headline: "冰料挂杯已备齐，唯缺玉液入盏",
      dimensions: { appearance: 45, aroma: 25, balance: 0, craft: 18, creativity: 20 },
      tags: ["尚未注酒", "干料待冲"],
      tastingNotes: {
        visual: t.glass.name + "中已备妥" + t.ice.name + (t.muddles.totalCount > 0 ? "与" + t.muddles.totalCount + "份杯底料" : "") + "，但酒液仅 " + t.liquid.totalMl + "ml。",
        nose: t.glass.rimCrustId !== "none" ? "杯口「" + t.glass.rimCrustName + "」已有淡淡气息，但尚缺酒体托举。" : "干料香气尚未被酒液唤醒。",
        palate: "此刻入口只能嚼到冰块与杯底鲜料，尚不成饮品。",
        ratioAudit: "当前总液量仅约 " + t.liquid.totalMl + "ml（满杯度 " + t.liquid.fillPct + "%），已投料 " + t.muddles.totalCount + " 份，尚未进入注酒阶段。",
        verdict: "请前往「注酒」注入至少 80ml 以上酒液（约五至八分满），再来让评酒官正式打分。"
      },
      deltaNote: ""
    };
  }

  function buildLocalFallbackEvaluation(t, reason) {
    var score = 74;
    var tags = [];
    var issues = [];
    var strengths = [];

    // 1) 猎奇/生化扣分
    if (t.hasChaoticIngredients) {
      var badNames = t.customFlavorFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      score -= 58;
      tags.push("生化预警");
      issues.push("检出极高冲击原料「" + badNames + "」，刺激性气味与口感彻底压垮酒体");
    }

    // 2) 液量评估
    if (t.liquid.fillPct < 25) {
      score -= 16;
      tags.push("液量过浅");
      issues.push("满杯度仅 " + t.liquid.fillPct + "%（约 " + t.liquid.totalMl + "ml），浅底难展层次");
    } else if (t.liquid.fillPct >= 60 && t.liquid.fillPct <= 90) {
      score += 6;
      strengths.push("液量约 " + t.liquid.totalMl + "ml（" + t.liquid.fillStageLabel + "）分量标准");
    } else if (t.liquid.fillPct >= 95) {
      score -= 6;
      issues.push("满杯度达 " + t.liquid.fillPct + "% 濒临溢出，闻香留白不足");
    }

    // 3) 捣料数量与捣碎度
    if (t.muddles.totalCount >= 12) {
      score -= 14;
      tags.push("投料过载");
      issues.push("杯底共投入 " + t.muddles.totalCount + " 份捣料，固液比严重失衡");
    } else if (t.muddles.totalCount > 0) {
      var uncrushed = t.muddles.items.filter(function (m) { return m.avgCrushPct < 15; });
      if (uncrushed.length > 0) {
        score -= 5;
        issues.push(uncrushed.map(function (u) { return u.name; }).join("、") + "几乎未捣压（捣碎度<15%），风味释放不足");
      } else {
        score += 4;
        strengths.push("杯底 " + t.muddles.totalCount + " 份捣料出汁充分");
      }
    }

    // 4) 四维平衡与挂杯/点睛加分
    var f = t.flavor4D;
    if (!t.hasChaoticIngredients) {
      if (f.sweet >= 75 && f.sour <= 15) {
        score -= 10;
        tags.push("偏甜锁喉");
        issues.push("甘甜高达 " + f.sweet + "% 而清酸仅 " + f.sour + "%，收口易腻");
      } else if (f.abv >= 80 && t.ice.id === "none") {
        score -= 8;
        tags.push("烈酒直冲");
        issues.push("酒韵达 " + f.abv + "% 且未加冰稀释，酒精灼烧感过强");
      } else if (f.sweet >= 25 && f.sour >= 20) {
        score += 5;
        tags.push("酸甜协调");
      }
    }

    if (t.liquid.layerContrast > 55) {
      score += 5;
      tags.push("流霞分层");
      strengths.push("视觉分层清晰（色差 " + t.liquid.layerContrast + "）");
    }
    if (t.glass.rimCrustId !== "none") score += 3;
    if (t.garnish.inWine.length + t.garnish.rim.length > 0) score += 3;
    if (t.garnish.aromaName !== "无") score += 2;

    score = clampInt(score, 3, 95, 65);
    var grade = mapScoreToGrade(score);
    if (tags.length === 0) tags.push(grade);

    var topWine = t.liquid.wines[0];
    var wineAudit = topWine
      ? ("主酒液为「" + topWine.name + "」约 " + topWine.ml + "ml（占 " + topWine.ratioPct + "%），总液量约 " + t.liquid.totalMl + "ml。")
      : ("当前总液量约 " + t.liquid.totalMl + "ml。");

    return {
      source: "local_fallback",
      fallbackReason: reason || "当前未连接宿主 AI，已启用本地定量评酒官初评",
      totalScore: score,
      grade: grade,
      headline: t.hasChaoticIngredients
        ? "此杯气息骇人，建议立即封存作化学标本"
        : (score >= 80 ? "配比章法井然，色香与火候俱见功力" : "初具风味轮廓，仍可在比例与火候上再作雕琢"),
      dimensions: {
        appearance: clampInt(score + (t.liquid.layerContrast > 55 ? 8 : 0), 5, 98, score),
        aroma: clampInt(score + (t.garnish.aromaName !== "无" ? 6 : -3) - (t.hasChaoticIngredients ? 15 : 0), 2, 98, score),
        balance: clampInt(score - (issues.length * 4), 2, 98, score),
        craft: clampInt(score + (t.glass.chilled ? 4 : -2), 5, 98, score),
        creativity: clampInt(score + (t.hasUnusualFlavors ? 8 : 0), 10, 98, score)
      },
      tags: tags.slice(0, 4),
      tastingNotes: {
        visual: "以" + t.glass.name + "（" + t.glass.rimCrustName + "）盛装至" + t.liquid.fillPct + "%，" + t.liquid.layerLabel + "，" + t.liquid.foamLabel + "。",
        nose: (t.garnish.aromaName !== "无" ? "熏有" + t.garnish.aromaName + "，" : "") + (t.hasChaoticIngredients ? "杯口溢出的异样刺鼻气味瞬间盖过所有花果前调。" : "杯口散发" + (t.glass.rimCrustId !== "none" ? t.glass.rimCrustName + "与" : "") + "酒体本香。"),
        palate: t.hasChaoticIngredients
          ? "入口瞬间即遭奇异自定义原料正面冲击，喉间久久难以平复。"
          : ("四维参考呈甘甜" + f.sweet + "%、清酸" + f.sour + "%、花果" + f.floral + "%、酒韵" + f.abv + "%，口感" + (score >= 78 ? "圆润顺滑" : "尚有锐角") + "。"),
        ratioAudit: wineAudit + (issues.length > 0 ? "诊断问题：" + issues.join("；") + "。" : "") + (strengths.length > 0 ? "亮点：" + strengths.join("；") + "。" : ""),
        verdict: t.hasChaoticIngredients
          ? "若非刻意整蛊，建议清空酒杯重来，避开刺鼻非食用原料。"
          : (issues.length > 0 ? "建议针对性修正：" + issues[0] + "，再以吧勺轻搅 2~3 圈平衡风味。" : "整体已颇为可口，可按喜好微调柑橘喷雾或杯口挂饰提升收尾。")
      },
      deltaNote: ""
    };
  }

  // ==================== 7. 零 Emoji 宣纸朱印浮层 UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || typeof document === "undefined") return;
    sessionState.styleInjected = true;
    var style = document.createElement("style");
    style.id = "han-sommelier-style";
    style.textContent =
      ".han-somm-overlay{position:fixed;inset:0;z-index:960;background:rgba(28,21,17,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
      ".han-somm-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-somm-card{width:100%;max-width:410px;max-height:88vh;background:linear-gradient(180deg,#FBF7EE 0%,#F4ECDC 100%);border:1.5px solid #C89B4B;border-radius:18px;box-shadow:0 18px 46px rgba(18,12,8,0.48);color:#2B211C;display:flex;flex-direction:column;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',serif;}" +
      ".han-somm-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(184,142,82,0.32);background:rgba(246,238,222,0.9);}" +
      ".han-somm-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#2B211C;letter-spacing:0.6px;}" +
      ".han-somm-close{width:28px;height:28px;border-radius:50%;border:1px solid rgba(139,108,76,0.35);background:transparent;color:#5D483C;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-somm-body{flex:1;overflow-y:auto;padding:13px 14px 10px;display:flex;flex-direction:column;gap:11px;scrollbar-width:thin;}" +
      ".han-somm-hero{display:flex;gap:12px;align-items:center;background:rgba(255,252,246,0.82);border:1px solid rgba(196,158,92,0.38);border-radius:14px;padding:10px;}" +
      ".han-somm-thumb{width:66px;height:78px;border-radius:10px;object-fit:cover;border:1px solid rgba(196,158,92,0.45);background:#1E1916;flex:0 0 auto;}" +
      ".han-somm-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}" +
      ".han-somm-score-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;}" +
      ".han-somm-score-num{font-size:32px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-somm-score-max{font-size:12px;color:#846E5D;font-weight:700;}" +
      ".han-somm-seal{padding:2px 8px;border-radius:6px;font-size:11px;font-weight:800;border:1.5px solid currentColor;letter-spacing:0.5px;}" +
      ".han-somm-delta{font-size:11px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-somm-delta.up{background:rgba(46,125,84,0.14);color:#266D49;}" +
      ".han-somm-delta.down{background:rgba(184,67,54,0.14);color:#A83328;}" +
      ".han-somm-headline{font-size:12.5px;font-weight:700;line-height:1.45;color:#3B2B22;}" +
      ".han-somm-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-somm-tag{font-size:10.5px;padding:2px 7px;border-radius:999px;background:rgba(184,67,54,0.1);color:#9E352B;border:1px solid rgba(184,67,54,0.22);font-weight:700;}" +
      ".han-somm-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:rgba(255,252,246,0.68);border:1px solid rgba(196,158,92,0.28);border-radius:12px;padding:9px 11px;}" +
      ".han-somm-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-somm-dim-top{display:flex;justify-content:space-between;font-size:11px;color:#5D483C;font-weight:700;}" +
      ".han-somm-dim-bar{height:5px;border-radius:999px;background:rgba(139,108,76,0.16);overflow:hidden;}" +
      ".han-somm-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-somm-notes{display:flex;flex-direction:column;gap:8px;}" +
      ".han-somm-note{background:rgba(255,253,248,0.84);border:1px solid rgba(196,158,92,0.28);border-radius:11px;padding:8px 10px;}" +
      ".han-somm-note.audit{border-left:3.5px solid #B84336;background:rgba(253,245,238,0.92);}" +
      ".han-somm-note.verdict{border-left:3.5px solid #C89B4B;}" +
      ".han-somm-note-lbl{font-size:11px;font-weight:800;color:#8E3B30;margin-bottom:3px;letter-spacing:0.4px;}" +
      ".han-somm-note-txt{font-size:12px;line-height:1.58;color:#352820;}" +
      ".han-somm-meta-tip{font-size:10.5px;color:#7D6756;text-align:center;padding:2px 4px;}" +
      ".han-somm-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(184,142,82,0.3);background:rgba(246,238,222,0.94);}" +
      ".han-somm-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #C89B4B;background:#FFFDF8;color:#5A4335;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-somm-btn.primary{background:#B84336;border-color:#B84336;color:#FFF;}" +
      ".han-somm-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-somm-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(200,155,75,0.28);border-top-color:#B84336;animation:hanSommSpin .85s linear infinite;}" +
      "@keyframes hanSommSpin{to{transform:rotate(360deg);}}";
    document.head.appendChild(style);
  }

  function getScoreColor(score) {
    if (score >= 90) return "#B84336";
    if (score >= 80) return "#9E4B2F";
    if (score >= 65) return "#3B7A57";
    if (score >= 45) return "#7A5E3E";
    return "#8F2222";
  }

  function ensureModal() {
    injectStyles();
    if (sessionState.modalEl) return sessionState.modalEl;
    var overlay = document.createElement("div");
    overlay.className = "han-somm-overlay";
    overlay.id = "hanSommelierModal";
    overlay.innerHTML =
      '<div class="han-somm-card" role="dialog" aria-modal="true" aria-label="自尝品鉴笺">' +
        '<div class="han-somm-head">' +
          '<div class="han-somm-title">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B84336" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M8 22h8"></path><path d="M12 15v7"></path><path d="M6 3h12l-1 6a5 5 0 0 1-10 0L6 3z"></path><path d="M7.5 8h9"></path>' +
            '</svg>' +
            '<span>东汉酒政 · 自尝品鉴笺</span>' +
          '</div>' +
          '<button type="button" class="han-somm-close" id="hanSommCloseBtn" aria-label="关闭">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-somm-body" id="hanSommBody"></div>' +
        '<div class="han-somm-foot" id="hanSommFoot"></div>' +
      '</div>';
    document.body.appendChild(overlay);
    overlay.addEventListener("click", function (ev) {
      if (ev.target === overlay) closeModal();
    });
    overlay.querySelector("#hanSommCloseBtn").addEventListener("click", closeModal);
    sessionState.modalEl = overlay;
    return overlay;
  }

  function closeModal() {
    if (sessionState.modalEl) sessionState.modalEl.classList.remove("open");
    sessionState.inFlightId += 1;
  }

  function renderLoadingState(telemetry) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSommBody");
    var foot = modal.querySelector("#hanSommFoot");
    body.innerHTML =
      '<div class="han-somm-loading">' +
        '<div class="han-somm-spinner"></div>' +
        '<div style="font-size:13.5px;font-weight:800;color:#3B2B22;">首席评酒官正在观色、闻香、细啜试味…</div>' +
        '<div style="font-size:11.5px;color:#7D6756;line-height:1.6;">' +
          '已采集：' + escHtml(telemetry.glass.name) + ' · 满杯度 ' + telemetry.liquid.fillPct + '%（约 ' + telemetry.liquid.totalMl + 'ml）· ' +
          telemetry.liquid.wines.length + ' 种酒液 · ' + telemetry.muddles.totalCount + ' 份捣料' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-somm-btn" id="hanSommCancelBtn">稍后再看</button>';
    foot.querySelector("#hanSommCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function formatPlainTextReport(res, t) {
    var lines = [
      "【东汉酒政 · 自尝品鉴笺】《" + (t ? t.drinkTitle : "手作饮品") + "》",
      "总分：" + res.totalScore + " / 100（" + res.grade + "）",
      "总评：" + res.headline,
      "五维：观色 " + res.dimensions.appearance + " | 闻香 " + res.dimensions.aroma + " | 平衡 " + res.dimensions.balance + " | 火候 " + res.dimensions.craft + " | 巧思 " + res.dimensions.creativity,
      "观色与器皿：" + res.tastingNotes.visual,
      "闻香与前调：" + res.tastingNotes.nose,
      "入口与余韵：" + res.tastingNotes.palate,
      "配比定量诊断：" + res.tastingNotes.ratioAudit,
      "调改建议：" + res.tastingNotes.verdict
    ];
    if (res.deltaNote) lines.push("调改对比：" + res.deltaNote);
    return lines.join("\n");
  }

  function renderResultState(res, telemetry, previewUrl, ctx, prevDelta) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSommBody");
    var foot = modal.querySelector("#hanSommFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      var cls = prevDelta > 0 ? "up" : "down";
      deltaBadge = '<span class="han-somm-delta ' + cls + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "观色层次", val: res.dimensions.appearance },
      { lbl: "闻香前调", val: res.dimensions.aroma },
      { lbl: "口感平衡", val: res.dimensions.balance },
      { lbl: "配比火候", val: res.dimensions.craft },
      { lbl: "立意巧思", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var barColor = getScoreColor(d.val);
      return (
        '<div class="han-somm-dim-item">' +
          '<div class="han-somm-dim-top"><span>' + d.lbl + '</span><span style="color:' + barColor + ';">' + d.val + '</span></div>' +
          '<div class="han-somm-dim-bar"><div class="han-somm-dim-fill" style="width:' + d.val + '%;background:' + barColor + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-somm-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = "";
    if (res.source === "local_fallback") {
      metaTip = '<div class="han-somm-meta-tip">' + escHtml(res.fallbackReason || "离线定量初评（配置 AI 接口后解锁深度评酒）") + '</div>';
    } else if (res.source === "ai") {
      metaTip = '<div class="han-somm-meta-tip">首席评酒官 · ' + (res.usedVision ? "视觉实拍 + 定量数据双轨品鉴" : "全维度定量数据品鉴") + ' · 液量约 ' + telemetry.liquid.totalMl + 'ml（' + telemetry.liquid.fillPct + '%）</div>';
    }

    body.innerHTML =
      '<div class="han-somm-hero">' +
        (previewUrl ? '<img class="han-somm-thumb" src="' + previewUrl + '" alt="当前酒杯" />' : '') +
        '<div class="han-somm-score-col">' +
          '<div class="han-somm-score-row">' +
            '<span class="han-somm-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-somm-score-max">/ 100</span>' +
            '<span class="han-somm-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-somm-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-somm-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-somm-dims">' + dimHtml + '</div>' +
      '<div class="han-somm-notes">' +
        '<div class="han-somm-note"><div class="han-somm-note-lbl">观色与器皿</div><div class="han-somm-note-txt">' + escHtml(res.tastingNotes.visual) + '</div></div>' +
        '<div class="han-somm-note"><div class="han-somm-note-lbl">闻香与前调</div><div class="han-somm-note-txt">' + escHtml(res.tastingNotes.nose) + '</div></div>' +
        '<div class="han-somm-note"><div class="han-somm-note-lbl">入口与余韵</div><div class="han-somm-note-txt">' + escHtml(res.tastingNotes.palate) + '</div></div>' +
        '<div class="han-somm-note audit"><div class="han-somm-note-lbl">配比定量诊断</div><div class="han-somm-note-txt">' + escHtml(res.tastingNotes.ratioAudit) + '</div></div>' +
        '<div class="han-somm-note verdict"><div class="han-somm-note-lbl">评酒官调改建议</div><div class="han-somm-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-somm-note"><div class="han-somm-note-lbl">较前次调改对比</div><div class="han-somm-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-somm-btn" id="hanSommCopyBtn">复制酒评</button>' +
      '<button type="button" class="han-somm-btn" id="hanSommRetasteBtn">重品一次</button>' +
      '<button type="button" class="han-somm-btn primary" id="hanSommDoneBtn">继续调改</button>';

    foot.querySelector("#hanSommDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanSommRetasteBtn").addEventListener("click", function () {
      openAndTaste(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanSommCopyBtn").addEventListener("click", function () {
      var txt = formatPlainTextReport(res, telemetry);
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制专业品鉴手记");
        }).catch(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("复制失败，请手动选中复制");
        });
      } else if (ctx && typeof ctx.showToast === "function") {
        ctx.showToast("当前环境不支持一键复制");
      }
    });

    modal.classList.add("open");
  }

  // ==================== 8. 主流程：点击「自尝」入口 ====================

  async function openAndTaste(ctx, opts) {
    var options = opts || {};
    var telemetry = buildQuantitativeTelemetry(ctx);
    var previewUrl = captureCanvasPreview(ctx && ctx.canvas);

    if (ctx && ctx.sfx && typeof ctx.sfx.playPop === "function") {
      try { ctx.sfx.playPop(620); } catch (_) { }
    }

    // 空杯或极少液直接本地拦截，不浪费 Token
    if (telemetry.liquid.fillLevel < 0.03) {
      var emptyRes = buildEmptyCupEvaluation(telemetry);
      renderResultState(emptyRes, telemetry, previewUrl, ctx, 0);
      return emptyRes;
    }

    var fp = computeRecipeFingerprint(telemetry);
    if (!options.forceRefresh && sessionState.lastResult && sessionState.lastFingerprint === fp) {
      renderResultState(sessionState.lastResult, telemetry, previewUrl || sessionState.lastPreviewUrl, ctx, 0);
      return sessionState.lastResult;
    }

    var myReqId = ++sessionState.inFlightId;
    renderLoadingState(telemetry);

    var prevRecord = (sessionState.lastResult && sessionState.lastResult.source !== "local_guard")
      ? { result: sessionState.lastResult, telemetry: sessionState.lastTelemetry }
      : null;

    var prompts = buildSommelierPrompts(telemetry, prevRecord);
    var finalResult = null;

    var hostConnected = Boolean(ctx && typeof ctx.isHostConnected === "function" ? ctx.isHostConnected() : (ctx && ctx.sendHostRpc));
    if (hostConnected && ctx && typeof ctx.sendHostRpc === "function") {
      try {
        var rpcRes = await ctx.sendHostRpc(
          "WORKSHOP_DRINK_SOMMELIER_REQUEST",
          "WORKSHOP_DRINK_SOMMELIER_RESPONSE",
          {
            sysPrompt: prompts.sysPrompt,
            userPrompt: prompts.userPrompt,
            imageDataUrl: previewUrl
          }
        );
        if (myReqId !== sessionState.inFlightId) return null;
        var rawReply = rpcRes && (rpcRes.rawText || rpcRes.text || "");
        var parsed = parseSommelierResponse(rawReply, telemetry);
        if (parsed) {
          parsed.usedVision = Boolean(rpcRes && rpcRes.usedVision);
          finalResult = parsed;
        } else {
          finalResult = buildLocalFallbackEvaluation(telemetry, "AI 返回格式异常，已切换本地定量评酒官兜底");
        }
      } catch (err) {
        if (myReqId !== sessionState.inFlightId) return null;
        finalResult = buildLocalFallbackEvaluation(
          telemetry,
          "AI 品鉴暂不可用（" + String(err && err.message ? err.message : "连接超时") + "），已切换本地定量初评"
        );
      }
    } else {
      finalResult = buildLocalFallbackEvaluation(telemetry, "未检测到宿主 AI 通道，已启用本地定量评酒官初评");
    }

    if (myReqId !== sessionState.inFlightId) return null;

    var deltaScore = (prevRecord && prevRecord.result && typeof prevRecord.result.totalScore === "number")
      ? (finalResult.totalScore - prevRecord.result.totalScore)
      : 0;

    sessionState.lastFingerprint = fp;
    sessionState.lastResult = finalResult;
    sessionState.lastTelemetry = telemetry;
    sessionState.lastPreviewUrl = previewUrl;
    sessionState.historyStack.push({ ts: Date.now(), fp: fp, score: finalResult.totalScore, grade: finalResult.grade });
    if (sessionState.historyStack.length > 20) sessionState.historyStack.shift();

    renderResultState(finalResult, telemetry, previewUrl, ctx, deltaScore);
    return finalResult;
  }

  function resetSession() {
    sessionState.inFlightId += 1;
    sessionState.lastFingerprint = "";
    sessionState.lastResult = null;
    sessionState.lastTelemetry = null;
    sessionState.lastPreviewUrl = "";
    sessionState.historyStack = [];
    if (sessionState.modalEl) sessionState.modalEl.classList.remove("open");
  }

  global.HanDrinkSommelierEngine = {
    version: VERSION,
    GLASS_CAPACITY_ML: GLASS_CAPACITY_ML,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeRecipeFingerprint: computeRecipeFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildEmptyCupEvaluation: buildEmptyCupEvaluation,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

