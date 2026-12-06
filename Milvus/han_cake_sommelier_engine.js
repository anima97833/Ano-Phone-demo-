/**
 * Milvus/han_cake_sommelier_engine.js
 * 「东汉工坊 · 蛋糕工坊（现代抹面版 & 东汉酥山版双版通用）：『自尝』AI 专业糕点评鉴官与打分引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，手绘极简 SVG）：
 * 1. 全维度蛋糕工艺定量遥测采集（蛋糕胚/冰底、双层夹心抹匀度%与果粒精确颗数、外层抹面覆盖率%与顺滑度%、淋面/流心笔触、裱花精确笔数、顶面饰品件数与撒料粒数、自定义自由文本奇异口感穿透）
 * 2. 现代西点评鉴官 / 东汉尚食局首席司膳双语境反讨好（Anti-Sycophancy）Prompt + 3 级 JSON 抢救解析
 * 3. 配方指纹缓存 + 调改前后分差对比（Delta 机制）+ 并发互斥锁 + 空胚零 Token 拦截
 * 4. 宣纸暖脂朱印《自尝品鉴笺》弹窗 UI + 离线定量规则兜底评分
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水|老干妈|皮蛋|大葱|香菜汁/i;

  var sessionState = {
    inFlightId: 0,
    lastFingerprint: "",
    lastResult: null,
    lastTelemetry: null,
    lastPreviewUrl: "",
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
    return global.HanCakeCustomEngine || null;
  }

  function resolveTasteDesc(item) {
    if (!item) return "";
    if (item.tasteDesc && String(item.tasteDesc).trim()) return String(item.tasteDesc).trim();
    var ce = getCustomEngine();
    if (ce && typeof ce.getCustomItemById === "function" && item.id) {
      var found = ce.getCustomItemById(item.id);
      if (found && found.tasteDesc) return String(found.tasteDesc).trim();
    }
    return "";
  }

  // ==================== 1. 全维度蛋糕工艺定量遥测采集 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var edition = (ctx && ctx.edition) === "han" ? "han" : "modern";
    var decorCatalog = (ctx && Array.isArray(ctx.DECOR_ITEMS)) ? ctx.DECOR_ITEMS : [];
    var ce = getCustomEngine();

    var customFlags = [];
    var trackCustom = function (category, item, amountDesc) {
      if (!item) return "";
      var td = resolveTasteDesc(item);
      if (td) {
        customFlags.push({
          category: category,
          name: item.name || "自定原料",
          amountDesc: amountDesc || "",
          tasteDesc: td,
          chaotic: TOXIC_OR_CHAOTIC_RE.test((item.name || "") + " " + td)
        });
      }
      return td;
    };

    // 1) 蛋糕胚 / 冰底
    var sponge = state.spongeFlavor || { id: "vanilla", name: edition === "han" ? "凌阴乳冰底" : "原味戚风胚" };
    var spongeTaste = trackCustom(edition === "han" ? "自定冰底" : "自定蛋糕胚", sponge, "三层主体");

    // 2) 双层夹心定量
    var fillingsRaw = Array.isArray(state.fillings) ? state.fillings : [];
    var fillings = [0, 1].map(function (idx) {
      var fl = fillingsRaw[idx] || {};
      var spreadPct = clampInt((Number(fl.spreadProgress) || 0) * 100, 0, 100, 0);
      var strokeCount = Array.isArray(fl.strokes) ? fl.strokes.length : 0;
      var chunkCount = Array.isArray(fl.chunks) ? fl.chunks.length : 0;
      var creamObj = fl.cream || { name: "未选夹心酱" };
      var fruitObj = fl.fruit || { name: "未选果粒" };
      var creamTaste = (spreadPct > 0 || strokeCount > 0)
        ? trackCustom("第" + (idx + 1) + "层夹心酱", creamObj, "抹匀度" + spreadPct + "%")
        : "";
      var fruitTaste = chunkCount > 0
        ? trackCustom("第" + (idx + 1) + "层夹心果粒", fruitObj, chunkCount + "颗")
        : "";
      return {
        layer: idx + 1,
        creamName: creamObj.name || "夹心酱",
        creamTaste: creamTaste,
        spreadPct: spreadPct,
        strokeCount: strokeCount,
        fruitName: fruitObj.name || "果粒",
        fruitTaste: fruitTaste,
        chunkCount: chunkCount
      };
    });
    var totalChunks = fillings.reduce(function (s, f) { return s + f.chunkCount; }, 0);
    var avgSpreadPct = Math.round((fillings[0].spreadPct + fillings[1].spreadPct) / 2);

    // 3) 外层抹面 / 酥酪淋浆
    var frostObj = state.frostingColor || { name: edition === "han" ? "羊乳酥酪" : "动物鲜奶油" };
    var coveragePct = clampInt((Number(state.roughCoverage) || 0) * 100, 0, 100, 0);
    var smoothPct = clampInt((Number(state.smoothProgress) || 0) * 100, 0, 100, 0);
    var frostTaste = coveragePct > 0
      ? trackCustom(edition === "han" ? "自定外层酥酪" : "自定抹面奶油", frostObj, "覆盖率" + coveragePct + "%")
      : "";
    var dripObj = state.dripGlaze || { id: "none", name: "无淋面" };
    var hasDrip = Boolean(dripObj && dripObj.id && dripObj.id !== "none");
    var sauceStrokeCount = Array.isArray(state.frostStrokes) ? state.frostStrokes.length : 0;

    // 4) 裱花定量
    var pipingsArr = Array.isArray(state.pipings) ? state.pipings : [];
    var pipingColorObj = state.pipingColor || { name: "原色奶油" };
    var pipingNozzleObj = state.pipingNozzle || { name: "花边嘴" };
    var pipingTaste = pipingsArr.length > 0
      ? trackCustom("自定裱花奶油", pipingColorObj, pipingsArr.length + "处")
      : "";

    // 5) 顶面饰品 & 撒料定量
    var decMap = {};
    var decList = Array.isArray(state.decorations) ? state.decorations : [];
    for (var i = 0; i < decList.length; i++) {
      var d = decList[i];
      if (!d || !d.type) continue;
      var cDef = (ce && typeof ce.getCustomDecorById === "function") ? ce.getCustomDecorById(d.type) : null;
      var builtinDef = !cDef ? decorCatalog.find(function (x) { return x && x.id === d.type; }) : null;
      var name = (cDef && cDef.name) || (builtinDef && builtinDef.name) || d.type;
      if (!decMap[d.type]) {
        decMap[d.type] = {
          id: d.type,
          name: name,
          count: 0,
          isCustom: Boolean(cDef),
          tasteDesc: cDef ? String(cDef.tasteDesc || "").trim() : ""
        };
      }
      decMap[d.type].count += 1;
    }
    var decorations = Object.keys(decMap).map(function (k) {
      var it = decMap[k];
      if (it.tasteDesc) {
        trackCustom("自定义顶面饰品", it, it.count + "件");
      }
      return it;
    });

    var spMap = {};
    var spList = Array.isArray(state.sprinkles) ? state.sprinkles : [];
    for (var s = 0; s < spList.length; s++) {
      var sp = spList[s];
      if (!sp || !sp.type) continue;
      var spDef = decorCatalog.find(function (x) { return x && x.id === sp.type; });
      var spName = (spDef && spDef.name) || sp.type;
      spMap[spName] = (spMap[spName] || 0) + 1;
    }

    var card = state.card || {};
    var hasWorkDone =
      avgSpreadPct >= 5 ||
      totalChunks > 0 ||
      coveragePct >= 5 ||
      pipingsArr.length > 0 ||
      decList.length > 0 ||
      spList.length > 0 ||
      sauceStrokeCount > 0;

    return {
      edition: edition,
      hasWorkDone: hasWorkDone,
      stepIndex: Number(state.step) || 0,
      sponge: {
        id: sponge.id || "vanilla",
        name: sponge.name || "蛋糕胚",
        tasteDesc: spongeTaste
      },
      fillings: fillings,
      totalChunks: totalChunks,
      avgSpreadPct: avgSpreadPct,
      frosting: {
        name: frostObj.name || "鲜奶油",
        tasteDesc: frostTaste,
        coveragePct: coveragePct,
        smoothPct: smoothPct,
        dripName: hasDrip ? dripObj.name : "无",
        sauceStrokeCount: sauceStrokeCount,
        topSketchTitle: state.topSketchTitle ? String(state.topSketchTitle).trim() : ""
      },
      piping: {
        count: pipingsArr.length,
        colorName: pipingColorObj.name || "原色",
        nozzleName: pipingNozzleObj.name || "花嘴",
        tasteDesc: pipingTaste
      },
      decorations: {
        totalCount: decList.length,
        items: decorations,
        sprinkleTotal: spList.length,
        sprinkleMap: spMap
      },
      card: {
        hasPlaque: Boolean(card.hasPlaque),
        plaqueText: String(card.plaqueText || "").trim(),
        candlesLit: Boolean(state.candlesLit),
        wishBlown: Boolean(state.wishBlown)
      },
      customFlags: customFlags,
      hasUnusualFlavors: customFlags.length > 0,
      hasChaoticIngredients: customFlags.some(function (x) { return x.chaotic; })
    };
  }

  function computeRecipeFingerprint(t) {
    if (!t) return "";
    return [
      t.edition,
      t.sponge.id,
      t.fillings.map(function (f) { return f.creamName + ":" + Math.round(f.spreadPct / 5) + ":" + f.fruitName + ":" + f.chunkCount; }).join(","),
      t.frosting.name,
      Math.round(t.frosting.coveragePct / 5),
      Math.round(t.frosting.smoothPct / 5),
      t.frosting.dripName,
      t.frosting.sauceStrokeCount,
      t.piping.count,
      t.decorations.items.map(function (d) { return d.id + ":" + d.count; }).join(","),
      Math.round(t.decorations.sprinkleTotal / 3),
      t.card.hasPlaque ? t.card.plaqueText : "",
      t.card.candlesLit ? "1" : "0"
    ].join("|");
  }

  function captureCanvasPreview(canvas) {
    if (!canvas || typeof canvas.toDataURL !== "function") return "";
    try {
      var targetW = 384;
      var scale = targetW / (canvas.width || 720);
      var targetH = Math.max(100, Math.round((canvas.height || 760) * scale));
      var off = document.createElement("canvas");
      off.width = targetW;
      off.height = targetH;
      var octx = off.getContext("2d");
      octx.fillStyle = "#FFF8EE";
      octx.fillRect(0, 0, targetW, targetH);
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 2. 双语境反讨好评鉴师 Prompt ====================

  function buildSommelierPrompts(t, prevRecord) {
    var isHan = t.edition === "han";
    var roleTitle = isHan ? "东汉尚食局 · 首席司膳评鉴官" : "国际甜点公会 · 首席西点评鉴官";
    var craftNoun = isHan ? "酥山冰酪糕" : "手作奶油蛋糕";

    var sysPrompt =
      "你是「" + roleTitle + "」，受邀对眼前的" + craftNoun + "进行匿名、客观、硬核定量的【自尝专业品鉴与百分制打分】。\n" +
      "【评鉴铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！\n" +
      "   - 若原料中出现刺鼻、不可食用、生化猎奇类自定义风味（如氨水、洗洁精、臭豆腐、生蒜、芥末、皮蛋、老干妈、泥土等），必须按真实感官冲击如实重扣分（总分压在 0~28 分，评级为「奇诡实验」或「生化危糕」），详写闻香与入口的震撼反应，绝不强行夸赞！\n" +
      "   - 若出现工艺硬伤：如某层夹心抹匀度<25%几乎干胚、每层果粒堆满>=18颗导致结构失衡/塌陷风险、外层抹面覆盖率<50%大面积露胚、顺滑度<40%坑洼粗糙、或顶面胡乱堆砌>=20件饰品遮蔽主体，必须直接点名具体数字并扣分。\n" +
      "   - 只有胚体湿润/冰底绵密、双层夹心抹匀与果粒比例恰当、抹面覆盖与顺滑度俱佳、裱花点缀疏密有致、风味平衡时，才可给出 85~96 分。\n" +
      "2. 定量精准：在 craftAudit（工艺与配比诊断）中，必须直接引用提供给你的具体数字（例如「第1层夹心抹匀度仅30%」「双层共放了28颗果粒」「抹面覆盖率88%、顺滑度62%」「裱花14处、顶面饰品6件」）。\n" +
      "3. 严禁输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，格式如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "传世御点|雅阁上品|尚可入口|失衡试作|奇诡实验|生化危糕 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"appearance":0-100,"aroma":0-100,"balance":0-100,"craft":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "visual": "外观造型、抹面/淋浆质地与配色层次点评（40-80字）",\n' +
      '    "nose": "闻香前调、乳脂/果香或奇异气味冲击（40-80字）",\n' +
      '    "palate": "切开入口后胚体、夹心与外层融合的口感层次（50-100字）",\n' +
      '    "craftAudit": "硬核定量诊断：点名双层夹心抹匀度%、果粒精确颗数、抹面覆盖/顺滑度%、裱花与饰品数量是否得当（70-130字）",\n' +
      '    "verdict": "具体可操作的调改建议：下一步该补抹哪层、增减什么料或调整装饰（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次品鉴基线，简述本次调改进步或退步原因（20-45字）；若无填空字符串"\n' +
      "}";

    var fillLines = t.fillings.map(function (f) {
      return "- 第" + f.layer + "层夹心：" + f.creamName +
        (f.creamTaste ? "（自定口感：" + f.creamTaste + "）" : "") +
        "，抹匀度 " + f.spreadPct + "%（抹酱 " + f.strokeCount + " 笔）；夹心粒：" +
        f.fruitName + " ×" + f.chunkCount + " 颗" +
        (f.fruitTaste ? "（自定口感：" + f.fruitTaste + "）" : "");
    }).join("\n");

    var decorLines = t.decorations.items.length > 0
      ? t.decorations.items.map(function (d) {
          return d.name + "×" + d.count + (d.tasteDesc ? "（自定口感：" + d.tasteDesc + "）" : "");
        }).join("、")
      : "无顶面装饰";

    var customBlock = "";
    if (t.customFlags.length > 0) {
      customBlock =
        "\n【重点关注 · 玩家自定义特殊原料风味（务必按字面真实感官评判）】\n" +
        t.customFlags.map(function (cf) {
          return "- [" + cf.category + "] " + cf.name + (cf.amountDesc ? "（" + cf.amountDesc + "）" : "") + "：" + cf.tasteDesc;
        }).join("\n") + "\n";
    }

    var prevBlock = "";
    if (prevRecord && prevRecord.result) {
      prevBlock =
        "\n【前次自尝对比基线】\n" +
        "- 上一次总分：" + prevRecord.result.totalScore + " 分（" + prevRecord.result.grade + "）\n" +
        "- 上一次总评：" + (prevRecord.result.headline || "") + "\n" +
        "- 上一次工艺诊断：" + (prevRecord.result.tastingNotes && prevRecord.result.tastingNotes.craftAudit || "") + "\n" +
        "请对比本次调改后的数值变化，在 deltaNote 中点评是精进了还是画蛇添足。\n";
    }

    var userPrompt =
      "请对以下" + craftNoun + "实时工艺数据进行专业品鉴并严格按 JSON 输出：\n\n" +
      "【底胚与双层夹心定量】\n" +
      "- 底胚：" + t.sponge.name + (t.sponge.tasteDesc ? "（自定口感：" + t.sponge.tasteDesc + "）" : "") + "\n" +
      fillLines + "\n" +
      "- 双层平均抹匀度：" + t.avgSpreadPct + "%，双层总果粒数：" + t.totalChunks + " 颗\n\n" +
      "【外层抹面 / 淋浆定量】\n" +
      "- 外层主料：" + t.frosting.name + (t.frosting.tasteDesc ? "（自定口感：" + t.frosting.tasteDesc + "）" : "") + "\n" +
      "- 抹面覆盖率：" + t.frosting.coveragePct + "%，刮刀顺滑度：" + t.frosting.smoothPct + "%\n" +
      "- 边缘淋面：" + t.frosting.dripName + "；流心酱笔拉丝：" + t.frosting.sauceStrokeCount + " 笔" +
      (t.frosting.topSketchTitle ? "；顶面奶油手绘：「" + t.frosting.topSketchTitle + "」" : "") + "\n\n" +
      "【裱花、装饰与仪式感】\n" +
      "- 裱花：" + t.piping.count + " 处（" + t.piping.colorName + " / " + t.piping.nozzleName + (t.piping.tasteDesc ? "，自定口感：" + t.piping.tasteDesc : "") + "）\n" +
      "- 顶面装饰（共 " + t.decorations.totalCount + " 件）：" + decorLines + "\n" +
      "- 撒料糖珠/金箔：共 " + t.decorations.sprinkleTotal + " 粒\n" +
      "- 刻字牌：" + (t.card.hasPlaque ? ("「" + (t.card.plaqueText || "已插牌") + "」") : "未插牌") +
      "；蜡烛：" + (t.card.candlesLit ? "已点亮" : (t.card.wishBlown ? "已吹灭许愿" : "未点亮")) + "\n" +
      customBlock +
      prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 3. 3 级容错 JSON 抢救解析 ====================

  function mapScoreToGrade(score) {
    if (score >= 90) return "传世御点";
    if (score >= 80) return "雅阁上品";
    if (score >= 65) return "尚可入口";
    if (score >= 45) return "失衡试作";
    if (score >= 20) return "奇诡实验";
    return "生化危糕";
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
    var cleaned = String(rawText).replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
    var obj = null;

    try { obj = JSON.parse(cleaned); } catch (_) { }
    if (!obj) {
      var s = cleaned.indexOf("{");
      var e = cleaned.lastIndexOf("}");
      if (s >= 0 && e > s) {
        var slice = cleaned.slice(s, e + 1).replace(/,\s*([}\]])/g, "$1").replace(/[\u0000-\u0019]+/g, " ");
        try { obj = JSON.parse(slice); } catch (_) { }
      }
    }
    if (!obj) {
      var rScore = extractNumberByRegex(cleaned, "totalScore");
      var rHead = extractFieldByRegex(cleaned, "headline");
      var rAudit = extractFieldByRegex(cleaned, "craftAudit");
      var rPalate = extractFieldByRegex(cleaned, "palate");
      if (isFinite(rScore) || rHead || rAudit || rPalate) {
        var sc = isFinite(rScore) ? clampInt(rScore, 0, 100, 68) : 68;
        obj = {
          totalScore: sc,
          grade: extractFieldByRegex(cleaned, "grade") || mapScoreToGrade(sc),
          headline: rHead || "糕体轮廓已成，细部火候尚可再修",
          dimensions: {
            appearance: clampInt(extractNumberByRegex(cleaned, "appearance"), 0, 100, sc),
            aroma: clampInt(extractNumberByRegex(cleaned, "aroma"), 0, 100, sc),
            balance: clampInt(extractNumberByRegex(cleaned, "balance"), 0, 100, sc),
            craft: clampInt(extractNumberByRegex(cleaned, "craft"), 0, 100, sc),
            creativity: clampInt(extractNumberByRegex(cleaned, "creativity"), 0, 100, sc)
          },
          tags: ["现场试味"],
          tastingNotes: {
            visual: extractFieldByRegex(cleaned, "visual") || "外层质地与饰品布局已具雏形。",
            nose: extractFieldByRegex(cleaned, "nose") || "乳香与底胚气息交织。",
            palate: rPalate || "切块入口层次与夹心配比直接相关。",
            craftAudit: rAudit || ("双层平均抹匀度 " + (telemetry ? telemetry.avgSpreadPct : 0) + "%，抹面覆盖率 " + (telemetry ? telemetry.frosting.coveragePct : 0) + "%。"),
            verdict: extractFieldByRegex(cleaned, "verdict") || "可针对薄弱环节微调后再试味。"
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
      headline: stripEmoji(obj.headline) || "火候层次自有章法",
      dimensions: {
        appearance: clampInt(dims.appearance, 0, 100, totalScore),
        aroma: clampInt(dims.aroma, 0, 100, totalScore),
        balance: clampInt(dims.balance, 0, 100, totalScore),
        craft: clampInt(dims.craft, 0, 100, totalScore),
        creativity: clampInt(dims.creativity, 0, 100, totalScore)
      },
      tags: tags,
      tastingNotes: {
        visual: stripEmoji(notes.visual) || "外观层次分明。",
        nose: stripEmoji(notes.nose) || "香气柔和自然。",
        palate: stripEmoji(notes.palate) || "口感层次协调。",
        craftAudit: stripEmoji(notes.craftAudit) || "工艺与用料配比稳妥。",
        verdict: stripEmoji(notes.verdict) || "可按喜好再作细修。"
      },
      deltaNote: stripEmoji(obj.deltaNote || "")
    };
  }

  // ==================== 4. 空胚拦截 & 本地定量兜底 ====================

  function buildEmptyCakeEvaluation(t) {
    var isHan = t.edition === "han";
    return {
      source: "local_guard",
      totalScore: 8,
      grade: "裸胚干嚼",
      headline: isHan ? "仅见素净冰底，尚无酥酪果沙入馔" : "面前是一只光秃秃的干蛋糕胚，连口奶油都没抹",
      dimensions: { appearance: 15, aroma: 12, balance: 8, craft: 0, creativity: 10 },
      tags: ["尚未开工", "干胚试味"],
      tastingNotes: {
        visual: "当前仅见「" + t.sponge.name + "」裸胚，双层夹心抹匀度 0%，外层抹面覆盖率 0%。",
        nose: "只有一点淡淡的底胚原味，尚未闻到奶油或果酱香气。",
        palate: "直接切了一口干胚入口，略显噎喉，急需夹心与奶油润泽。",
        craftAudit: "夹心果粒 0 颗、外层抹面 0%、裱花 0 处、顶面装饰 0 件。评鉴官暂无法就工艺打分。",
        verdict: "建议先完成第 1 步夹心抹酱与放果粒，再进入抹面与点睛环节，随时再来点「自尝」。"
      },
      deltaNote: ""
    };
  }

  function buildLocalFallbackEvaluation(t, reason) {
    var score = 70;
    var tags = [];
    var issues = [];
    var strengths = [];

    if (t.hasChaoticIngredients) {
      var badNames = t.customFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      score -= 56;
      tags.push("生化危糕");
      issues.push("检出高冲击奇异原料「" + badNames + "」，刺鼻或怪异风味彻底盖过糕体");
    }

    if (t.avgSpreadPct < 30) {
      score -= 10;
      issues.push("双层夹心平均抹匀度仅 " + t.avgSpreadPct + "%，切面偏干");
    } else if (t.avgSpreadPct >= 75) {
      score += 6;
      strengths.push("双层夹心抹匀度达 " + t.avgSpreadPct + "%，湿润扎实");
    }

    if (t.totalChunks >= 32) {
      score -= 10;
      tags.push("爆浆过载");
      issues.push("双层共塞入 " + t.totalChunks + " 颗果粒，存在塌陷漏馅风险");
    } else if (t.totalChunks >= 6) {
      score += 5;
      strengths.push("夹心共置入 " + t.totalChunks + " 颗果粒，咬感饱满");
    }

    if (t.frosting.coveragePct < 50) {
      score -= 12;
      tags.push("露胚明显");
      issues.push("外层抹面覆盖率仅 " + t.frosting.coveragePct + "%，多处露胚");
    } else if (t.frosting.coveragePct >= 80 && t.frosting.smoothPct >= 70) {
      score += 8;
      tags.push("抹面丝滑");
      strengths.push("外层覆盖 " + t.frosting.coveragePct + "% 且顺滑度 " + t.frosting.smoothPct + "%");
    }

    if (t.piping.count > 0 && t.piping.count <= 40) score += 4;
    else if (t.piping.count > 75) {
      score -= 6;
      issues.push("裱花多达 " + t.piping.count + " 处，视觉略显繁杂");
    }

    if (t.decorations.totalCount >= 2 && t.decorations.totalCount <= 16) score += 5;
    else if (t.decorations.totalCount >= 22) {
      score -= 7;
      tags.push("饰品堆砌");
      issues.push("顶面饰品多达 " + t.decorations.totalCount + " 件，喧宾夺主");
    }

    if (t.hasChaoticIngredients) score = Math.min(score, 18);
    score = clampInt(score, 4, 95, 68);
    var grade = mapScoreToGrade(score);
    if (tags.length === 0) tags.push(grade);

    return {
      source: "local_fallback",
      fallbackReason: reason || "未连接宿主 AI，已启用本地定量评鉴官初评",
      totalScore: score,
      grade: grade,
      headline: t.hasChaoticIngredients
        ? "此糕气息骇人，切开瞬间令人退避三舍"
        : (score >= 82 ? "夹心扎实抹面细腻，造型与风味兼得" : "轮廓已成，但在抹面匀度或配比上尚有精进空间"),
      dimensions: {
        appearance: clampInt(score + (t.frosting.smoothPct >= 70 ? 6 : -4), 5, 98, score),
        aroma: clampInt(score - (t.hasChaoticIngredients ? 16 : 0), 2, 98, score),
        balance: clampInt(score - issues.length * 4, 2, 98, score),
        craft: clampInt(Math.round((t.avgSpreadPct + t.frosting.coveragePct) / 2), 8, 98, score),
        creativity: clampInt(score + (t.hasUnusualFlavors ? 8 : 0), 10, 98, score)
      },
      tags: tags.slice(0, 4),
      tastingNotes: {
        visual: "外层选用「" + t.frosting.name + "」（覆盖 " + t.frosting.coveragePct + "%、顺滑 " + t.frosting.smoothPct + "%），配 " + t.piping.count + " 处裱花与 " + t.decorations.totalCount + " 件顶饰。",
        nose: t.hasChaoticIngredients ? "切刀尚未落下，异样刺鼻气味已直冲天灵。" : "「" + t.sponge.name + "」与外层乳香自然交融。",
        palate: t.hasChaoticIngredients
          ? "入口瞬间奇异自定原料全面爆发，令人久久无法回神。"
          : ("双层夹心平均抹匀度 " + t.avgSpreadPct + "%，伴随 " + t.totalChunks + " 颗果粒咬感，整体" + (score >= 78 ? "绵密顺口" : "尚有改进余地") + "。"),
        craftAudit: "定量统计：第1层抹匀 " + t.fillings[0].spreadPct + "%（" + t.fillings[0].chunkCount + "颗粒）、第2层抹匀 " + t.fillings[1].spreadPct + "%（" + t.fillings[1].chunkCount + "颗粒）；外层覆盖 " + t.frosting.coveragePct + "%、顺滑 " + t.frosting.smoothPct + "%；裱花 " + t.piping.count + " 处、饰品 " + t.decorations.totalCount + " 件。" + (issues.length > 0 ? "问题：" + issues.join("；") + "。" : "") + (strengths.length > 0 ? "亮点：" + strengths.join("；") + "。" : ""),
        verdict: t.hasChaoticIngredients
          ? "若非刻意整蛊，建议清空重做并换用正常可食用夹心与奶油。"
          : (issues.length > 0 ? "优先修正：" + issues[0] + "，完成后再点「自尝」查看提分。" : "工艺已相当均衡，可点缀少量金箔或刻字牌收尾。")
      },
      deltaNote: ""
    };
  }

  // ==================== 5. 零 Emoji 宣纸暖脂品鉴笺 UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || typeof document === "undefined") return;
    sessionState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-cake-somm-style";
    st.textContent =
      ".han-cs-overlay{position:fixed;inset:0;z-index:965;background:rgba(32,20,14,0.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
      ".han-cs-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-cs-card{width:100%;max-width:410px;max-height:88vh;background:linear-gradient(180deg,#FFFBF3 0%,#F6EDE0 100%);border:1.5px solid #CFA063;border-radius:18px;box-shadow:0 18px 46px rgba(24,12,6,0.44);color:#362419;display:flex;flex-direction:column;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',serif;}" +
      ".han-cs-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.32);background:rgba(248,239,224,0.92);}" +
      ".han-cs-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#362419;}" +
      ".han-cs-close{width:28px;height:28px;border-radius:50%;border:1px solid rgba(145,108,74,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-cs-body{flex:1;overflow-y:auto;padding:13px 14px 10px;display:flex;flex-direction:column;gap:11px;scrollbar-width:thin;}" +
      ".han-cs-hero{display:flex;gap:12px;align-items:center;background:rgba(255,253,248,0.86);border:1px solid rgba(204,162,102,0.38);border-radius:14px;padding:10px;}" +
      ".han-cs-thumb{width:68px;height:74px;border-radius:10px;object-fit:cover;border:1px solid rgba(204,162,102,0.45);background:#FFF8EE;flex:0 0 auto;}" +
      ".han-cs-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}" +
      ".han-cs-score-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;}" +
      ".han-cs-score-num{font-size:32px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-cs-score-max{font-size:12px;color:#866B58;font-weight:700;}" +
      ".han-cs-seal{padding:2px 8px;border-radius:6px;font-size:11px;font-weight:800;border:1.5px solid currentColor;}" +
      ".han-cs-delta{font-size:11px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-cs-delta.up{background:rgba(46,125,84,0.14);color:#266D49;}" +
      ".han-cs-delta.down{background:rgba(184,67,54,0.14);color:#A83328;}" +
      ".han-cs-headline{font-size:12.5px;font-weight:700;line-height:1.45;color:#3E2A1E;}" +
      ".han-cs-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-cs-tag{font-size:10.5px;padding:2px 7px;border-radius:999px;background:rgba(200,90,75,0.1);color:#A64134;border:1px solid rgba(200,90,75,0.22);font-weight:700;}" +
      ".han-cs-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:rgba(255,253,248,0.72);border:1px solid rgba(204,162,102,0.28);border-radius:12px;padding:9px 11px;}" +
      ".han-cs-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-cs-dim-top{display:flex;justify-content:space-between;font-size:11px;color:#624839;font-weight:700;}" +
      ".han-cs-dim-bar{height:5px;border-radius:999px;background:rgba(145,108,74,0.16);overflow:hidden;}" +
      ".han-cs-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-cs-notes{display:flex;flex-direction:column;gap:8px;}" +
      ".han-cs-note{background:rgba(255,253,249,0.88);border:1px solid rgba(204,162,102,0.28);border-radius:11px;padding:8px 10px;}" +
      ".han-cs-note.audit{border-left:3.5px solid #C85A4B;background:rgba(254,246,240,0.94);}" +
      ".han-cs-note.verdict{border-left:3.5px solid #CFA063;}" +
      ".han-cs-note-lbl{font-size:11px;font-weight:800;color:#9B3E31;margin-bottom:3px;}" +
      ".han-cs-note-txt{font-size:12px;line-height:1.58;color:#3B291E;}" +
      ".han-cs-meta-tip{font-size:10.5px;color:#826756;text-align:center;padding:2px 4px;}" +
      ".han-cs-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.3);background:rgba(248,239,224,0.95);}" +
      ".han-cs-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #CFA063;background:#FFFDF9;color:#5E4435;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-cs-btn.primary{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-cs-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-cs-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(207,160,99,0.3);border-top-color:#C85A4B;animation:hanCsSpin .85s linear infinite;}" +
      "@keyframes hanCsSpin{to{transform:rotate(360deg);}}";
    document.head.appendChild(st);
  }

  function getScoreColor(score) {
    if (score >= 90) return "#B84336";
    if (score >= 80) return "#9E4B2F";
    if (score >= 65) return "#3B7A57";
    if (score >= 45) return "#7A5E3E";
    return "#8F2222";
  }

  function ensureModal(edition) {
    injectStyles();
    if (!sessionState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-cs-overlay";
      ov.id = "hanCakeSommelierModal";
      ov.innerHTML =
        '<div class="han-cs-card" role="dialog" aria-modal="true" aria-label="自尝品鉴笺">' +
          '<div class="han-cs-head">' +
            '<div class="han-cs-title">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C85A4B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M4 15h16v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5z"></path><path d="M6 15v-3a6 6 0 0 1 12 0v3"></path><path d="M12 3v3"></path>' +
              '</svg>' +
              '<span id="hanCsTitleText">自尝品鉴笺</span>' +
            '</div>' +
            '<button type="button" class="han-cs-close" id="hanCsCloseBtn" aria-label="关闭">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
            '</button>' +
          '</div>' +
          '<div class="han-cs-body" id="hanCsBody"></div>' +
          '<div class="han-cs-foot" id="hanCsFoot"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      ov.querySelector("#hanCsCloseBtn").addEventListener("click", closeModal);
      sessionState.modalEl = ov;
    }
    var titleEl = sessionState.modalEl.querySelector("#hanCsTitleText");
    if (titleEl) {
      titleEl.textContent = edition === "han" ? "尚食局司膳 · 自尝品鉴笺" : "首席甜点评鉴官 · 自尝手记";
    }
    return sessionState.modalEl;
  }

  function closeModal() {
    if (sessionState.modalEl) sessionState.modalEl.classList.remove("open");
    sessionState.inFlightId += 1;
  }

  function renderLoadingState(t) {
    var modal = ensureModal(t.edition);
    var body = modal.querySelector("#hanCsBody");
    var foot = modal.querySelector("#hanCsFoot");
    body.innerHTML =
      '<div class="han-cs-loading">' +
        '<div class="han-cs-spinner"></div>' +
        '<div style="font-size:13.5px;font-weight:800;color:#3E2A1E;">评鉴官正在切块、观切面、细品试味…</div>' +
        '<div style="font-size:11.5px;color:#826756;line-height:1.6;">' +
          '已采集：夹心均抹 ' + t.avgSpreadPct + '%（' + t.totalChunks + '颗果粒）· 外层覆盖 ' + t.frosting.coveragePct + '% · 裱花 ' + t.piping.count + ' 处 · 饰品 ' + t.decorations.totalCount + ' 件' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-cs-btn" id="hanCsCancelBtn">稍后再看</button>';
    foot.querySelector("#hanCsCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function renderResultState(res, t, previewUrl, ctx, prevDelta) {
    var modal = ensureModal(t.edition);
    var body = modal.querySelector("#hanCsBody");
    var foot = modal.querySelector("#hanCsFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      deltaBadge = '<span class="han-cs-delta ' + (prevDelta > 0 ? "up" : "down") + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "造型抹面", val: res.dimensions.appearance },
      { lbl: "香气前调", val: res.dimensions.aroma },
      { lbl: "风味平衡", val: res.dimensions.balance },
      { lbl: "工艺火候", val: res.dimensions.craft },
      { lbl: "立意巧思", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var c = getScoreColor(d.val);
      return (
        '<div class="han-cs-dim-item">' +
          '<div class="han-cs-dim-top"><span>' + d.lbl + '</span><span style="color:' + c + ';">' + d.val + '</span></div>' +
          '<div class="han-cs-dim-bar"><div class="han-cs-dim-fill" style="width:' + d.val + '%;background:' + c + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-cs-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = res.source === "local_fallback"
      ? '<div class="han-cs-meta-tip">' + escHtml(res.fallbackReason || "离线定量初评") + '</div>'
      : (res.source === "ai"
        ? '<div class="han-cs-meta-tip">' + (res.usedVision ? "视觉实拍 + 全维度工艺定量双轨品鉴" : "全维度工艺定量品鉴") + ' · 抹面 ' + t.frosting.coveragePct + '% / 顺滑 ' + t.frosting.smoothPct + '%</div>'
        : '');

    body.innerHTML =
      '<div class="han-cs-hero">' +
        (previewUrl ? '<img class="han-cs-thumb" src="' + previewUrl + '" alt="当前蛋糕" />' : '') +
        '<div class="han-cs-score-col">' +
          '<div class="han-cs-score-row">' +
            '<span class="han-cs-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-cs-score-max">/ 100</span>' +
            '<span class="han-cs-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-cs-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-cs-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-cs-dims">' + dimHtml + '</div>' +
      '<div class="han-cs-notes">' +
        '<div class="han-cs-note"><div class="han-cs-note-lbl">造型与质地</div><div class="han-cs-note-txt">' + escHtml(res.tastingNotes.visual) + '</div></div>' +
        '<div class="han-cs-note"><div class="han-cs-note-lbl">闻香与前调</div><div class="han-cs-note-txt">' + escHtml(res.tastingNotes.nose) + '</div></div>' +
        '<div class="han-cs-note"><div class="han-cs-note-lbl">切面与口感</div><div class="han-cs-note-txt">' + escHtml(res.tastingNotes.palate) + '</div></div>' +
        '<div class="han-cs-note audit"><div class="han-cs-note-lbl">工艺与配比定量诊断</div><div class="han-cs-note-txt">' + escHtml(res.tastingNotes.craftAudit) + '</div></div>' +
        '<div class="han-cs-note verdict"><div class="han-cs-note-lbl">评鉴官调改建议</div><div class="han-cs-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-cs-note"><div class="han-cs-note-lbl">较前次调改对比</div><div class="han-cs-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-cs-btn" id="hanCsCopyBtn">复制评语</button>' +
      '<button type="button" class="han-cs-btn" id="hanCsRetasteBtn">重品一次</button>' +
      '<button type="button" class="han-cs-btn primary" id="hanCsDoneBtn">继续精修</button>';

    foot.querySelector("#hanCsDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanCsRetasteBtn").addEventListener("click", function () {
      openAndTaste(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanCsCopyBtn").addEventListener("click", function () {
      var txt = [
        "【自尝品鉴笺】总分：" + res.totalScore + " / 100（" + res.grade + "）",
        "总评：" + res.headline,
        "工艺诊断：" + res.tastingNotes.craftAudit,
        "调改建议：" + res.tastingNotes.verdict
      ].join("\n");
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制专业品鉴手记");
        }).catch(function () { });
      }
    });

    modal.classList.add("open");
  }

  // ==================== 6. 主入口 ====================

  async function openAndTaste(ctx, opts) {
    var options = opts || {};
    var telemetry = buildQuantitativeTelemetry(ctx);
    var previewUrl = captureCanvasPreview(ctx && ctx.canvas);

    if (ctx && ctx.sfx && typeof ctx.sfx.playPop === "function") {
      try { ctx.sfx.playPop(600); } catch (_) { }
    }

    if (!telemetry.hasWorkDone) {
      var emptyRes = buildEmptyCakeEvaluation(telemetry);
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
          "WORKSHOP_CAKE_SOMMELIER_REQUEST",
          "WORKSHOP_CAKE_SOMMELIER_RESPONSE",
          {
            sysPrompt: prompts.sysPrompt,
            userPrompt: prompts.userPrompt,
            imageDataUrl: previewUrl
          }
        );
        if (myReqId !== sessionState.inFlightId) return null;
        var parsed = parseSommelierResponse(rpcRes && (rpcRes.rawText || rpcRes.text || ""), telemetry);
        if (parsed) {
          parsed.usedVision = Boolean(rpcRes && rpcRes.usedVision);
          finalResult = parsed;
        } else {
          finalResult = buildLocalFallbackEvaluation(telemetry, "AI 返回格式异常，已切换本地定量评鉴官兜底");
        }
      } catch (err) {
        if (myReqId !== sessionState.inFlightId) return null;
        finalResult = buildLocalFallbackEvaluation(
          telemetry,
          "AI 品鉴暂不可用（" + String(err && err.message ? err.message : "连接超时") + "），已切换本地定量初评"
        );
      }
    } else {
      finalResult = buildLocalFallbackEvaluation(telemetry, "未检测到宿主 AI 通道，已启用本地定量评鉴官初评");
    }

    if (myReqId !== sessionState.inFlightId) return null;

    var deltaScore = (prevRecord && prevRecord.result && typeof prevRecord.result.totalScore === "number")
      ? (finalResult.totalScore - prevRecord.result.totalScore)
      : 0;

    sessionState.lastFingerprint = fp;
    sessionState.lastResult = finalResult;
    sessionState.lastTelemetry = telemetry;
    sessionState.lastPreviewUrl = previewUrl;

    renderResultState(finalResult, telemetry, previewUrl, ctx, deltaScore);
    return finalResult;
  }

  function resetSession() {
    sessionState.inFlightId += 1;
    sessionState.lastFingerprint = "";
    sessionState.lastResult = null;
    sessionState.lastTelemetry = null;
    sessionState.lastPreviewUrl = "";
    if (sessionState.modalEl) sessionState.modalEl.classList.remove("open");
  }

  global.HanCakeSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeRecipeFingerprint: computeRecipeFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildEmptyCakeEvaluation: buildEmptyCakeEvaluation,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);
