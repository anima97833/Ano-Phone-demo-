/**
 * Milvus/han_sachet_sommelier_engine.js
 * 「东汉工坊 · 幽兰佩（香囊制作）：『自闻』AI 首席司香与织造评鉴官引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，手绘极简 SVG）：
 * 1. 全维度香囊定量遥测采集（丝帛形制、裁剪锚点 X/36 与完成度%、香方充盈度 X/100 份、逐味香料前/中/尾三调与四维权重、自定义奇异香气穿透、囊口缝合针脚 X/24 与漏香预警、刺绣纹样与手绘笔触、系绳结饰流苏佩珠颗数）
 * 2. 汉宫司香令 · 织造评鉴官反讨好（Anti-Sycophancy）Prompt + 3 级截断 JSON 抢救解析
 * 3. 工艺与香方指纹缓存 + 精修前后分差对比（Delta 机制）+ 并发互斥锁 + 素绢未剪零 API 拦截
 * 4. 宣纸朱印《汉宫司香令 · 自闻品鉴笺》弹窗 UI + 离线定量规则兜底评分
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水|老干妈|皮蛋|大葱|鱼腥/i;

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
    return global.HanSachetCustomEngine || null;
  }

  function lookupById(list, id, fallbackName) {
    if (Array.isArray(list)) {
      var found = list.find(function (x) { return x && x.id === id; });
      if (found && found.name) return found.name;
    }
    return fallbackName || String(id || "");
  }

  // ==================== 1. 全维度香囊手艺与香方定量遥测 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var fabric = state.fabric || {};
    var cutting = state.cutting || {};
    var filling = state.filling || {};
    var sewing = state.sewing || {};
    var embroidery = state.embroidery || {};
    var accessories = state.accessories || {};
    var gift = state.gift || {};

    var ce = getCustomEngine();

    // 1) 择囊选绢
    var shapeName = (ctx && typeof ctx.getShapeName === "function")
      ? ctx.getShapeName(fabric.shape)
      : lookupById(ctx && ctx.SACHET_SHAPES, fabric.shape, "经典荷包");
    var materialName = lookupById(ctx && ctx.FABRIC_MATERIALS, fabric.material, "绫罗");
    var colorName = (ctx && typeof ctx.resolveColorName === "function")
      ? ctx.resolveColorName(fabric.color)
      : (fabric.color || "素色");
    var patternName = lookupById(ctx && ctx.FABRIC_PATTERNS, fabric.pattern, "云纹");
    var openingName = lookupById(ctx && ctx.OPENINGS, fabric.opening, "抽绳束口");

    // 2) 裁绢定形定量
    var cutPts = Array.isArray(cutting.checkpoints) ? cutting.checkpoints : [];
    var cutDoneCount = cutPts.filter(Boolean).length;
    var cutTotalPts = cutPts.length || 36;
    var cutPct = cutting.completed ? 100 : clampInt(cutting.progress || (cutTotalPts ? (cutDoneCount / cutTotalPts) * 100 : 0), 0, 100, 0);
    var cutToolName = lookupById(ctx && ctx.CUT_TOOLS, cutting.tool, "裁缝剪");

    // 3) 调香填囊定量 + 三调 + 自定义奇异香气穿透
    var rawIngs = Array.isArray(filling.ingredients) ? filling.ingredients : [];
    var totalAmount = clampInt(filling.totalAmount || rawIngs.reduce(function (s, i) { return s + (Number(i.amount) || 0); }, 0), 0, 200, 0);
    var capacity = Number(filling.capacity) || 100;
    var customFlags = [];

    var ingredients = rawIngs.map(function (ing) {
      var amt = Number(ing.amount) || 0;
      var pct = totalAmount > 0 ? Math.round((amt / totalAmount) * 100) : 0;
      var def = (ctx && typeof ctx.findHerbById === "function") ? ctx.findHerbById(ing.id) : null;
      var customDef = (ce && typeof ce.getCustomHerbById === "function") ? ce.getCustomHerbById(ing.id) : null;
      var noteKey = (def && def.note) || (customDef && customDef.note) || "mid";
      var noteLabel = noteKey === "top" ? "前调" : (noteKey === "base" ? "尾调" : "中调");
      var scentDesc = customDef && customDef.scentDesc ? String(customDef.scentDesc).trim() : "";
      if (scentDesc || (customDef && TOXIC_OR_CHAOTIC_RE.test(ing.name || ""))) {
        customFlags.push({
          name: ing.name || "自定香料",
          noteLabel: noteLabel,
          amount: amt,
          pct: pct,
          scentDesc: scentDesc || "玩家自定香料",
          chaotic: TOXIC_OR_CHAOTIC_RE.test((ing.name || "") + " " + scentDesc)
        });
      }
      return {
        id: ing.id,
        name: ing.name || "香料",
        amount: amt,
        pct: pct,
        noteKey: noteKey,
        noteLabel: noteLabel,
        isCustom: Boolean(customDef),
        scentDesc: scentDesc
      };
    }).sort(function (a, b) { return b.amount - a.amount; });

    var scentProfile = {
      floral: 0, herbal: 0, woody: 0, lasting: 0,
      topPct: 0, midPct: 0, basePct: 0,
      topNames: [], midNames: [], baseNames: [],
      balanceTag: "尚待添香"
    };
    if (ctx && typeof ctx.computeScentProfile === "function") {
      try {
        var sp = ctx.computeScentProfile();
        if (sp) scentProfile = Object.assign(scentProfile, sp);
      } catch (_) {}
    }

    // 4) 缝合囊口手艺定量
    var sewPts = Array.isArray(sewing.checkpoints) ? sewing.checkpoints : [];
    var sewDoneCount = sewPts.filter(Boolean).length;
    var sewTotalPts = sewPts.length || 24;
    var sewPct = sewing.completed ? 100 : clampInt(sewing.progress || (sewTotalPts ? (sewDoneCount / sewTotalPts) * 100 : 0), 0, 100, 0);
    var needleName = lookupById(ctx && ctx.NEEDLES, sewing.needle, "细针");
    var stitchName = lookupById(ctx && ctx.STITCH_TYPES, sewing.stitchType, "平针");
    var hasLeakRisk = totalAmount > 0 && sewPct < 95;

    // 5) 刺绣绘纹定量
    var motifsRaw = Array.isArray(embroidery.motifs) ? embroidery.motifs : [];
    var motifMap = {};
    motifsRaw.forEach(function (m) {
      if (!m || !m.type) return;
      var mName = lookupById(ctx && ctx.EMBROIDERY_MOTIFS, m.type, m.type);
      motifMap[mName] = (motifMap[mName] || 0) + 1;
    });
    var motifList = Object.keys(motifMap).map(function (k) { return { name: k, count: motifMap[k] }; });
    var freehandCount = Array.isArray(embroidery.freehandStrokes) ? embroidery.freehandStrokes.length : 0;
    var stitchStyleName = lookupById(ctx && ctx.EMBROIDERY_TOOLS, embroidery.stitchStyle, embroidery.stitchStyle || "缎面绣");

    // 6) 系绳缀饰与封礼
    var cordName = (accessories.cord && accessories.cord.name) || "丝绳";
    var tasselName = (accessories.tassel && accessories.tassel.name) || "未配流苏";
    var knotName = (accessories.knot && accessories.knot.name) || "未配结饰";
    var beadCount = Array.isArray(accessories.beads) ? accessories.beads.length : 0;

    var hasWorkDone = cutPct > 0 || totalAmount > 0 || sewPct > 0 || motifsRaw.length > 0 || freehandCount > 0 || beadCount > 0;

    return {
      stepIndex: Number(state.step) || 0,
      hasWorkDone: hasWorkDone,
      fabric: {
        shape: shapeName,
        material: materialName,
        color: colorName,
        pattern: patternName,
        opening: openingName
      },
      cutting: {
        tool: cutToolName,
        doneCount: cutDoneCount,
        totalPts: cutTotalPts,
        pct: cutPct,
        completed: Boolean(cutting.completed)
      },
      filling: {
        totalAmount: totalAmount,
        capacity: capacity,
        ingredients: ingredients,
        scentProfile: scentProfile
      },
      sewing: {
        needle: needleName,
        stitchType: stitchName,
        doneCount: sewDoneCount,
        totalPts: sewTotalPts,
        pct: sewPct,
        completed: Boolean(sewing.completed),
        hasLeakRisk: hasLeakRisk
      },
      embroidery: {
        stitchStyle: stitchStyleName,
        motifTotal: motifsRaw.length,
        motifs: motifList,
        freehandCount: freehandCount,
        sketchTitle: state.sachetSketchTitle ? String(state.sachetSketchTitle).trim() : ""
      },
      accessories: {
        cord: cordName,
        tassel: tasselName,
        knot: knotName,
        beadCount: beadCount
      },
      gift: {
        name: String(gift.name || "幽兰长乐囊").trim(),
        sealText: String(gift.sealText || "长乐未央").trim()
      },
      customFlags: customFlags,
      hasUnusualScents: customFlags.length > 0,
      hasChaoticScents: customFlags.some(function (x) { return x.chaotic; })
    };
  }

  function computeSachetFingerprint(t) {
    if (!t) return "";
    return [
      t.fabric.shape,
      t.fabric.material,
      t.fabric.color,
      t.fabric.pattern,
      Math.round(t.cutting.pct / 5),
      t.filling.totalAmount,
      t.filling.ingredients.map(function (i) { return i.id + ":" + i.amount; }).join(","),
      Math.round(t.sewing.pct / 5),
      t.sewing.stitchType,
      t.embroidery.motifTotal,
      t.embroidery.freehandCount,
      t.accessories.tassel,
      t.accessories.knot,
      t.accessories.beadCount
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
      octx.fillStyle = "#FCF8F1";
      octx.fillRect(0, 0, targetW, targetH);
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 2. 汉宫司香令 · 反讨好评鉴 Prompt ====================

  function buildSommelierPrompts(t, prevRecord) {
    var sysPrompt =
      "你是「汉宫司香令 · 织造评鉴官」，兼具东汉古法合香考据与尚方织绣手艺评判权威，受邀对眼前香囊进行匿名、客观、硬核定量的【自闻专业品鉴与百分制打分】。\n" +
      "【评鉴铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！\n" +
      "   - 若香料中出现刺鼻、不可佩戴、生化猎奇类自定义气味（如氨水、洗洁精、臭豆腐、生蒜、芥末、鲱鱼、泥土等），必须如实重扣分（总分压在 0~28 分，评级为「奇诡熏囊」或「生化毒囊」），详写凑近轻嗅时呛鼻眩晕的真实感官，严禁强行美化！\n" +
      "   - 若存在手艺或配比硬伤：如已填香但囊口缝合未满 100%（例如仅缝 X/24 针导致漏香撒料）、裁剪未完成（<100% 留毛边）、填香过少（<30 份干瘪如纸）或纯单一香调缺尾调定香（半日即散）、绣纹胡乱堆砌（>=10 件显得杂乱），必须直接点名具体数字并扣分。\n" +
      "   - 若当前玩家尚处于调香阶段（stepIndex === 2）未到缝合步骤，请以香方配比为主评，并温和提醒后续需缝合锁香；若已到缝合之后步骤仍未缝严，则严厉扣工艺分。\n" +
      "   - 只有前/中/尾三调协调、充盈度得宜（50~90 份）、裁剪缝合齐整（100%）、纹绣疏密有致、形制配色雅致，才可给 85~96 分。\n" +
      "2. 定量精准：在 ratioAudit（香方诊断）与 craftAudit（针线手艺诊断）中，必须直接引用具体数字（如「总填香 70/100 份，前调薄荷 20%、中调桂花 50%、尾调沉香 30%」「裁剪 36/36 点齐整」「囊口仅缝 10/24 针（42%）易漏香」「绣纹 3 枚、佩珠 4 颗」）。\n" +
      "3. 严禁输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，格式如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "尚方御佩|雅阁上品|尚可佩身|疏漏试作|奇诡熏囊|生化毒囊 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"scentBalance":0-100,"formulaRatio":0-100,"sewingCraft":0-100,"embroideryArt":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "scentLayer": "前调初闻、中调主韵与尾调定香留韵的真实闻香手记（50-95字）",\n' +
      '    "ratioAudit": "香方硬核定量诊断：点名总份数、具体香料份数与占比、三调与四维是否失衡（60-115字）",\n' +
      '    "craftAudit": "手工针线定量诊断：点名裁剪点数/完成度、囊口缝合针脚 X/24 与针法、漏香风险与绣工疏密（60-115字）",\n' +
      '    "visual": "囊形、丝帛透气度、配色纹样与结饰流苏佩珠的整体观感（40-80字）",\n' +
      '    "verdict": "具体可操作的精修建议：该增减哪味香料、补全几针缝合或调整绣纹缀饰（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次自闻基线，简述本次精修进步或退步原因（20-45字）；若无填空字符串"\n' +
      "}";

    var ingLines = t.filling.ingredients.length > 0
      ? t.filling.ingredients.map(function (i, idx) {
          return (idx + 1) + ". " + i.name + " [" + i.noteLabel + "]：" + i.amount + "份（占 " + i.pct + "%）" +
            (i.isCustom ? " [玩家自定]" : "") +
            (i.scentDesc ? " → 真实气味设定：「" + i.scentDesc + "」" : "");
        }).join("\n")
      : "（尚未填入任何香料，当前为空囊）";

    var motifStr = t.embroidery.motifs.length > 0
      ? t.embroidery.motifs.map(function (m) { return m.name + "×" + m.count; }).join("、")
      : "素面无贴花绣纹";

    var customBlock = "";
    if (t.customFlags.length > 0) {
      customBlock =
        "\n【重点关注 · 玩家自定义特殊香料气味（务必按字面真实感官评判）】\n" +
        t.customFlags.map(function (cf) {
          return "- " + cf.name + "（" + cf.noteLabel + "，" + cf.amount + "份/占" + cf.pct + "%）：" + cf.scentDesc;
        }).join("\n") + "\n";
    }

    var prevBlock = "";
    if (prevRecord && prevRecord.result) {
      prevBlock =
        "\n【前次自闻对比基线】\n" +
        "- 上一次总分：" + prevRecord.result.totalScore + " 分（" + prevRecord.result.grade + "）\n" +
        "- 上一次总评：" + (prevRecord.result.headline || "") + "\n" +
        "- 上一次诊断：" + (prevRecord.result.tastingNotes && prevRecord.result.tastingNotes.ratioAudit || "") + "\n" +
        "请对比本次改动，在 deltaNote 中简评精进或退步之处。\n";
    }

    var sp = t.filling.scentProfile;
    var userPrompt =
      "请对以下东汉香囊实时工艺与香方数据进行专业品鉴并严格按 JSON 输出：\n\n" +
      "【当前阶段与形制丝帛】\n" +
      "- 当前所处步骤索引：" + t.stepIndex + "（0择囊 1裁绢 2调香 3缝合 4刺绣 5缀饰 6封礼）；雅名：《" + t.gift.name + "》\n" +
      "- 囊形与材质：" + t.fabric.color + t.fabric.material + t.fabric.shape + "（底纹：" + t.fabric.pattern + "，囊口：" + t.fabric.opening + "）\n\n" +
      "【裁剪与缝合手艺定量】\n" +
      "- 裁绢定形：工具「" + t.cutting.tool + "」，完成度 " + t.cutting.pct + "%（已裁 " + t.cutting.doneCount + "/" + t.cutting.totalPts + " 点）\n" +
      "- 缝合囊口：针具「" + t.sewing.needle + "」+ 针法「" + t.sewing.stitchType + "」，完成度 " + t.sewing.pct + "%（已缝 " + t.sewing.doneCount + "/" + t.sewing.totalPts + " 针）" +
      (t.sewing.hasLeakRisk ? " [警告：已填香但囊口尚未完全缝严，存在漏香风险]" : "") + "\n\n" +
      "【调香填囊定量（总充盈 " + t.filling.totalAmount + "/" + t.filling.capacity + " 份）】\n" +
      "- 三调结构：前调 " + sp.topPct + "% / 中调 " + sp.midPct + "% / 尾调 " + sp.basePct + "%（状态：" + sp.balanceTag + "）\n" +
      "- 四维香调：花韵 " + sp.floral + "% | 草木 " + sp.herbal + "% | 木辛 " + sp.woody + "% | 留香 " + sp.lasting + "%\n" +
      ingLines + "\n\n" +
      "【刺绣绘纹与系绳缀饰定量】\n" +
      "- 刺绣：绣法「" + t.embroidery.stitchStyle + "」，贴花纹样共 " + t.embroidery.motifTotal + " 枚（" + motifStr + "），自由手绘绣笔触 " + t.embroidery.freehandCount + " 笔" +
      (t.embroidery.sketchTitle ? "，亲绣画题「" + t.embroidery.sketchTitle + "」" : "") + "\n" +
      "- 缀饰：系绳「" + t.accessories.cord + "」、结饰「" + t.accessories.knot + "」、流苏「" + t.accessories.tassel + "」、玉珠佩饰 " + t.accessories.beadCount + " 颗\n" +
      customBlock +
      prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 3. 3 级容错 JSON 抢救解析 ====================

  function mapScoreToGrade(score) {
    if (score >= 90) return "尚方御佩";
    if (score >= 80) return "雅阁上品";
    if (score >= 65) return "尚可佩身";
    if (score >= 45) return "疏漏试作";
    if (score >= 20) return "奇诡熏囊";
    return "生化毒囊";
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

  function parseSommelierResponse(rawText, t) {
    if (!rawText || !String(rawText).trim()) return null;
    var cleaned = String(rawText).replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
    var obj = null;

    try { obj = JSON.parse(cleaned); } catch (_) {}
    if (!obj) {
      var s = cleaned.indexOf("{");
      var e = cleaned.lastIndexOf("}");
      if (s >= 0 && e > s) {
        var slice = cleaned.slice(s, e + 1).replace(/,\s*([}\]])/g, "$1").replace(/[\u0000-\u0019]+/g, " ");
        try { obj = JSON.parse(slice); } catch (_) {}
      }
    }
    if (!obj) {
      var rScore = extractNumberByRegex(cleaned, "totalScore");
      var rHead = extractFieldByRegex(cleaned, "headline");
      var rRatio = extractFieldByRegex(cleaned, "ratioAudit");
      var rCraft = extractFieldByRegex(cleaned, "craftAudit");
      if (isFinite(rScore) || rHead || rRatio || rCraft) {
        var sc = isFinite(rScore) ? clampInt(rScore, 0, 100, 68) : 68;
        obj = {
          totalScore: sc,
          grade: extractFieldByRegex(cleaned, "grade") || mapScoreToGrade(sc),
          headline: rHead || "香囊形制初具，香方与针脚尚可再斟酌",
          dimensions: {
            scentBalance: clampInt(extractNumberByRegex(cleaned, "scentBalance"), 0, 100, sc),
            formulaRatio: clampInt(extractNumberByRegex(cleaned, "formulaRatio"), 0, 100, sc),
            sewingCraft: clampInt(extractNumberByRegex(cleaned, "sewingCraft"), 0, 100, sc),
            embroideryArt: clampInt(extractNumberByRegex(cleaned, "embroideryArt"), 0, 100, sc),
            creativity: clampInt(extractNumberByRegex(cleaned, "creativity"), 0, 100, sc)
          },
          tags: ["现场自闻"],
          tastingNotes: {
            scentLayer: extractFieldByRegex(cleaned, "scentLayer") || "凑近细闻，初调与中调正徐徐散开。",
            ratioAudit: rRatio || ("当前共填香 " + (t ? t.filling.totalAmount : 0) + "/100 份，可结合三调比例再作微调。"),
            craftAudit: rCraft || ("裁剪完成度 " + (t ? t.cutting.pct : 0) + "%，囊口缝合 " + (t ? t.sewing.pct : 0) + "%。"),
            visual: extractFieldByRegex(cleaned, "visual") || "丝帛形制与底纹搭配妥帖。",
            verdict: extractFieldByRegex(cleaned, "verdict") || "可按三调平衡与缝合收口继续精修。"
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
      headline: stripEmoji(obj.headline) || "形制清雅，香韵自有章法",
      dimensions: {
        scentBalance: clampInt(dims.scentBalance, 0, 100, totalScore),
        formulaRatio: clampInt(dims.formulaRatio, 0, 100, totalScore),
        sewingCraft: clampInt(dims.sewingCraft, 0, 100, totalScore),
        embroideryArt: clampInt(dims.embroideryArt, 0, 100, totalScore),
        creativity: clampInt(dims.creativity, 0, 100, totalScore)
      },
      tags: tags,
      tastingNotes: {
        scentLayer: stripEmoji(notes.scentLayer) || "前中尾三调层次分明。",
        ratioAudit: stripEmoji(notes.ratioAudit) || "香方君臣配比稳妥。",
        craftAudit: stripEmoji(notes.craftAudit) || "裁剪与缝合针脚齐整。",
        visual: stripEmoji(notes.visual) || "丝帛形制与缀饰呼应得宜。",
        verdict: stripEmoji(notes.verdict) || "可按个人雅好细修余韵。"
      },
      deltaNote: stripEmoji(obj.deltaNote || "")
    };
  }

  // ==================== 4. 素绢未剪拦截 & 离线定量兜底 ====================

  function buildEmptySachetEvaluation(t) {
    return {
      source: "local_guard",
      totalScore: 6,
      grade: "素绢未剪",
      headline: "案上唯见一匹素绢，尚无丝缕幽香可闻",
      dimensions: { scentBalance: 0, formulaRatio: 0, sewingCraft: 0, embroideryArt: 10, creativity: 15 },
      tags: ["尚未动工", "空囊试闻"],
      tastingNotes: {
        scentLayer: "凑近细闻，唯有一股新织" + t.fabric.material + "的淡淡浆布气，尚无草木花香。",
        ratioAudit: "当前填香 0/100 份，前/中/尾三调皆为零。",
        craftAudit: "裁绢 0/36 点（0%），缝合 0/24 针（0%），刺绣 0 枚。评鉴官无从评判针线手艺。",
        visual: "已选定「" + t.fabric.color + t.fabric.material + t.fabric.shape + "」，底色与" + t.fabric.pattern + "颇具雏形。",
        verdict: "请先完成裁绢与调香填囊，再随时点击「自闻」检验香方与针工。"
      },
      deltaNote: ""
    };
  }

  function buildLocalFallbackEvaluation(t, reason) {
    var score = 70;
    var tags = [];
    var issues = [];
    var strengths = [];
    var sp = t.filling.scentProfile;

    if (t.hasChaoticScents) {
      var bad = t.customFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      score -= 58;
      tags.push("生化毒囊");
      issues.push("囊内混入极高冲击气味「" + bad + "」，凑近即呛鼻难耐");
    }

    if (t.filling.totalAmount === 0) {
      score -= 22;
      tags.push("空囊无香");
      issues.push("填香为 0/100 份，尚未配入香料");
    } else if (t.filling.totalAmount < 30) {
      score -= 10;
      tags.push("囊体偏瘪");
      issues.push("仅填香 " + t.filling.totalAmount + "/100 份，手感干瘪散香偏弱");
    } else if (t.filling.totalAmount >= 50 && t.filling.totalAmount <= 90) {
      score += 6;
      strengths.push("填香 " + t.filling.totalAmount + "/100 份充盈饱满");
    }

    if (sp.balanceTag === "三调均衡") {
      score += 8;
      tags.push("三调均衡");
      strengths.push("前" + sp.topPct + "%/中" + sp.midPct + "%/尾" + sp.basePct + "% 层次协调");
    } else if (t.filling.totalAmount > 0 && sp.basePct === 0) {
      score -= 7;
      tags.push("缺尾定香");
      issues.push("尾调占比 0%，缺少沉香/白芷等定香留韵，半日易散");
    }

    if (t.cutting.pct < 100) {
      score -= 8;
      issues.push("裁绢仅完成 " + t.cutting.pct + "%（" + t.cutting.doneCount + "/" + t.cutting.totalPts + " 点），边缘留毛边");
    } else {
      score += 4;
    }

    if (t.sewing.hasLeakRisk) {
      var sewPenalty = t.stepIndex >= 3 ? 14 : 6;
      score -= sewPenalty;
      tags.push("囊口未严");
      issues.push("囊口仅缝合 " + t.sewing.doneCount + "/" + t.sewing.totalPts + " 针（" + t.sewing.pct + "%），存在漏香撒料风险");
    } else if (t.sewing.pct >= 100) {
      score += 6;
      strengths.push(t.sewing.stitchType + " 24/24 针封口严密");
    }

    if (t.embroidery.motifTotal >= 1 && t.embroidery.motifTotal <= 6) {
      score += 5;
      tags.push("绣纹清雅");
    } else if (t.embroidery.motifTotal >= 10) {
      score -= 6;
      issues.push("囊面贴花多达 " + t.embroidery.motifTotal + " 枚，略显繁杂堆砌");
    }

    if (t.hasChaoticScents) score = Math.min(score, 18);
    score = clampInt(score, 4, 95, 68);
    var grade = mapScoreToGrade(score);
    if (tags.length === 0) tags.push(grade);

    return {
      source: "local_fallback",
      fallbackReason: reason || "未检测到宿主 AI 通道，已启用本地司香令定量初评",
      totalScore: score,
      grade: grade,
      headline: t.hasChaoticScents
        ? "此囊气息骇人，凑近半寸便叫人连退三步"
        : (score >= 82 ? "三调芳韵圆融，针脚齐整不负尚方手艺" : "香囊初具风骨，尚可在三调配比与封口针脚上精修"),
      dimensions: {
        scentBalance: clampInt(t.hasChaoticScents ? 8 : (sp.balanceTag === "三调均衡" ? 88 : 66), 4, 98, score),
        formulaRatio: clampInt(t.hasChaoticScents ? 10 : score, 4, 98, score),
        sewingCraft: clampInt(Math.round((t.cutting.pct + t.sewing.pct) / 2), 5, 98, score),
        embroideryArt: clampInt(score + (t.embroidery.motifTotal > 0 ? 5 : -5), 8, 98, score),
        creativity: clampInt(score + (t.hasUnusualScents ? 8 : 0), 10, 98, score)
      },
      tags: tags.slice(0, 4),
      tastingNotes: {
        scentLayer: t.hasChaoticScents
          ? "初闻即遭奇异自定香料正面冲击，花草余韵荡然无存。"
          : ("三调呈前" + sp.topPct + "%/中" + sp.midPct + "%/尾" + sp.basePct + "%（" + sp.balanceTag + "），四维花韵" + sp.floral + "%、草木" + sp.herbal + "%、木辛" + sp.woody + "%、留香" + sp.lasting + "%。"),
        ratioAudit: "总填香 " + t.filling.totalAmount + "/100 份，共 " + t.filling.ingredients.length + " 味香料。" + (issues.length > 0 ? "诊断：" + issues.join("；") + "。" : "") + (strengths.length > 0 ? "亮点：" + strengths.join("；") + "。" : ""),
        craftAudit: "裁绢 " + t.cutting.doneCount + "/" + t.cutting.totalPts + " 点（" + t.cutting.pct + "%）；以「" + t.sewing.needle + "」施「" + t.sewing.stitchType + "」缝合 " + t.sewing.doneCount + "/" + t.sewing.totalPts + " 针（" + t.sewing.pct + "%）；刺绣 " + t.embroidery.motifTotal + " 枚纹样、" + t.embroidery.freehandCount + " 笔手绘。",
        visual: t.fabric.color + t.fabric.material + t.fabric.shape + "配" + t.fabric.pattern + "，缀" + t.accessories.cord + "、" + t.accessories.knot + "与 " + t.accessories.beadCount + " 颗玉珠。",
        verdict: t.hasChaoticScents
          ? "若非整蛊戏作，建议剔除刺鼻自定香料，改以花草配沉香白芷定香。"
          : (issues.length > 0 ? "建议优先精修：" + issues[0] + "，完成后再点「自闻」查验提分。" : "手艺与香方均已相当稳妥，可题名封礼赠予知音。")
      },
      deltaNote: ""
    };
  }

  // ==================== 5. 零 Emoji 宣纸朱印《自闻品鉴笺》UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || typeof document === "undefined") return;
    sessionState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-sachet-somm-style";
    st.textContent =
      ".han-ss-overlay{position:fixed;inset:0;z-index:965;background:rgba(32,21,15,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
      ".han-ss-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-ss-card{width:100%;max-width:410px;max-height:88vh;background:linear-gradient(180deg,#FCF8F0 0%,#F4EBDC 100%);border:1.5px solid #CFA063;border-radius:18px;box-shadow:0 18px 46px rgba(24,12,6,0.44);color:#362419;display:flex;flex-direction:column;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',serif;}" +
      ".han-ss-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.32);background:rgba(248,239,224,0.92);}" +
      ".han-ss-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#362419;}" +
      ".han-ss-close{width:28px;height:28px;border-radius:50%;border:1px solid rgba(145,108,74,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-ss-body{flex:1;overflow-y:auto;padding:13px 14px 10px;display:flex;flex-direction:column;gap:11px;scrollbar-width:thin;}" +
      ".han-ss-hero{display:flex;gap:12px;align-items:center;background:rgba(255,253,248,0.86);border:1px solid rgba(204,162,102,0.38);border-radius:14px;padding:10px;}" +
      ".han-ss-thumb{width:66px;height:76px;border-radius:10px;object-fit:cover;border:1px solid rgba(204,162,102,0.45);background:#FCF8F1;flex:0 0 auto;}" +
      ".han-ss-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}" +
      ".han-ss-score-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;}" +
      ".han-ss-score-num{font-size:32px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-ss-score-max{font-size:12px;color:#866B58;font-weight:700;}" +
      ".han-ss-seal{padding:2px 8px;border-radius:6px;font-size:11px;font-weight:800;border:1.5px solid currentColor;}" +
      ".han-ss-delta{font-size:11px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-ss-delta.up{background:rgba(46,125,84,0.14);color:#266D49;}" +
      ".han-ss-delta.down{background:rgba(184,67,54,0.14);color:#A83328;}" +
      ".han-ss-headline{font-size:12.5px;font-weight:700;line-height:1.45;color:#3E2A1E;}" +
      ".han-ss-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-ss-tag{font-size:10.5px;padding:2px 7px;border-radius:999px;background:rgba(200,90,75,0.1);color:#A64134;border:1px solid rgba(200,90,75,0.22);font-weight:700;}" +
      ".han-ss-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:rgba(255,253,248,0.72);border:1px solid rgba(204,162,102,0.28);border-radius:12px;padding:9px 11px;}" +
      ".han-ss-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-ss-dim-top{display:flex;justify-content:space-between;font-size:11px;color:#624839;font-weight:700;}" +
      ".han-ss-dim-bar{height:5px;border-radius:999px;background:rgba(145,108,74,0.16);overflow:hidden;}" +
      ".han-ss-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-ss-notes{display:flex;flex-direction:column;gap:8px;}" +
      ".han-ss-note{background:rgba(255,253,249,0.88);border:1px solid rgba(204,162,102,0.28);border-radius:11px;padding:8px 10px;}" +
      ".han-ss-note.audit{border-left:3.5px solid #C85A4B;background:rgba(254,246,240,0.94);}" +
      ".han-ss-note.verdict{border-left:3.5px solid #CFA063;}" +
      ".han-ss-note-lbl{font-size:11px;font-weight:800;color:#9B3E31;margin-bottom:3px;}" +
      ".han-ss-note-txt{font-size:12px;line-height:1.58;color:#3B291E;}" +
      ".han-ss-meta-tip{font-size:10.5px;color:#826756;text-align:center;padding:2px 4px;}" +
      ".han-ss-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.3);background:rgba(248,239,224,0.95);}" +
      ".han-ss-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #CFA063;background:#FFFDF9;color:#5E4435;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-ss-btn.primary{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-ss-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-ss-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(207,160,99,0.3);border-top-color:#C85A4B;animation:hanSsSpin .85s linear infinite;}" +
      "@keyframes hanSsSpin{to{transform:rotate(360deg);}}";
    document.head.appendChild(st);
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
    if (!sessionState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-ss-overlay";
      ov.id = "hanSachetSommelierModal";
      ov.innerHTML =
        '<div class="han-ss-card" role="dialog" aria-modal="true" aria-label="自闻品鉴笺">' +
          '<div class="han-ss-head">' +
            '<div class="han-ss-title">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C85A4B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M12 3V6M9 6H15L17 10C18 14 16 19 12 19C8 19 6 14 7 10L9 6Z"></path><path d="M12 19V22M10 22H14"></path>' +
              '</svg>' +
              '<span>汉宫司香令 · 自闻品鉴笺</span>' +
            '</div>' +
            '<button type="button" class="han-ss-close" id="hanSsCloseBtn" aria-label="关闭">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
            '</button>' +
          '</div>' +
          '<div class="han-ss-body" id="hanSsBody"></div>' +
          '<div class="han-ss-foot" id="hanSsFoot"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      ov.querySelector("#hanSsCloseBtn").addEventListener("click", closeModal);
      sessionState.modalEl = ov;
    }
    return sessionState.modalEl;
  }

  function closeModal() {
    if (sessionState.modalEl) sessionState.modalEl.classList.remove("open");
    sessionState.inFlightId += 1;
  }

  function renderLoadingState(t) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSsBody");
    var foot = modal.querySelector("#hanSsFoot");
    body.innerHTML =
      '<div class="han-ss-loading">' +
        '<div class="han-ss-spinner"></div>' +
        '<div style="font-size:13.5px;font-weight:800;color:#3E2A1E;">司香评鉴官正在轻嗅三调、查验针脚与绣工…</div>' +
        '<div style="font-size:11.5px;color:#826756;line-height:1.6;">' +
          '已采集：填香 ' + t.filling.totalAmount + '/100 份 · 裁绢 ' + t.cutting.pct + '% · 缝合 ' + t.sewing.doneCount + '/' + t.sewing.totalPts + ' 针 · 绣纹 ' + t.embroidery.motifTotal + ' 枚' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-ss-btn" id="hanSsCancelBtn">稍后再看</button>';
    foot.querySelector("#hanSsCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function renderResultState(res, t, previewUrl, ctx, prevDelta) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSsBody");
    var foot = modal.querySelector("#hanSsFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      deltaBadge = '<span class="han-ss-delta ' + (prevDelta > 0 ? "up" : "down") + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "三调香韵", val: res.dimensions.scentBalance },
      { lbl: "君臣配比", val: res.dimensions.formulaRatio },
      { lbl: "裁剪缝工", val: res.dimensions.sewingCraft },
      { lbl: "纹绣雅度", val: res.dimensions.embroideryArt },
      { lbl: "立意巧思", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var c = getScoreColor(d.val);
      return (
        '<div class="han-ss-dim-item">' +
          '<div class="han-ss-dim-top"><span>' + d.lbl + '</span><span style="color:' + c + ';">' + d.val + '</span></div>' +
          '<div class="han-ss-dim-bar"><div class="han-ss-dim-fill" style="width:' + d.val + '%;background:' + c + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-ss-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = res.source === "local_fallback"
      ? '<div class="han-ss-meta-tip">' + escHtml(res.fallbackReason || "离线定量初评") + '</div>'
      : (res.source === "ai"
        ? '<div class="han-ss-meta-tip">' + (res.usedVision ? "视觉实拍 + 香方针工全维度双轨品鉴" : "香方与针工全维度定量品鉴") + ' · 填香 ' + t.filling.totalAmount + '/100 · 缝合 ' + t.sewing.pct + '%</div>'
        : '');

    body.innerHTML =
      '<div class="han-ss-hero">' +
        (previewUrl ? '<img class="han-ss-thumb" src="' + previewUrl + '" alt="当前香囊" />' : '') +
        '<div class="han-ss-score-col">' +
          '<div class="han-ss-score-row">' +
            '<span class="han-ss-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-ss-score-max">/ 100</span>' +
            '<span class="han-ss-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-ss-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-ss-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-ss-dims">' + dimHtml + '</div>' +
      '<div class="han-ss-notes">' +
        '<div class="han-ss-note"><div class="han-ss-note-lbl">三调闻香手记</div><div class="han-ss-note-txt">' + escHtml(res.tastingNotes.scentLayer) + '</div></div>' +
        '<div class="han-ss-note audit"><div class="han-ss-note-lbl">香方配比定量诊断</div><div class="han-ss-note-txt">' + escHtml(res.tastingNotes.ratioAudit) + '</div></div>' +
        '<div class="han-ss-note audit"><div class="han-ss-note-lbl">裁剪缝合与绣工诊断</div><div class="han-ss-note-txt">' + escHtml(res.tastingNotes.craftAudit) + '</div></div>' +
        '<div class="han-ss-note"><div class="han-ss-note-lbl">形制丝帛与缀饰观感</div><div class="han-ss-note-txt">' + escHtml(res.tastingNotes.visual) + '</div></div>' +
        '<div class="han-ss-note verdict"><div class="han-ss-note-lbl">司香官精修建议</div><div class="han-ss-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-ss-note"><div class="han-ss-note-lbl">较前次精修对比</div><div class="han-ss-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-ss-btn" id="hanSsCopyBtn">复制香评</button>' +
      '<button type="button" class="han-ss-btn" id="hanSsRetasteBtn">重闻一次</button>' +
      '<button type="button" class="han-ss-btn primary" id="hanSsDoneBtn">继续精修</button>';

    foot.querySelector("#hanSsDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanSsRetasteBtn").addEventListener("click", function () {
      openAndSmell(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanSsCopyBtn").addEventListener("click", function () {
      var txt = [
        "【汉宫司香令 · 自闻品鉴笺】《" + t.gift.name + "》",
        "总分：" + res.totalScore + " / 100（" + res.grade + "）",
        "总评：" + res.headline,
        "三调闻香：" + res.tastingNotes.scentLayer,
        "香方诊断：" + res.tastingNotes.ratioAudit,
        "手艺诊断：" + res.tastingNotes.craftAudit,
        "精修建议：" + res.tastingNotes.verdict
      ].join("\n");
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制司香品鉴手记");
        }).catch(function () {});
      }
    });

    modal.classList.add("open");
  }

  // ==================== 6. 主入口 ====================

  async function openAndSmell(ctx, opts) {
    var options = opts || {};
    var telemetry = buildQuantitativeTelemetry(ctx);
    var previewUrl = captureCanvasPreview(ctx && ctx.canvas);

    if (ctx && ctx.sfx && typeof ctx.sfx.playPop === "function") {
      try { ctx.sfx.playPop(620); } catch (_) {}
    }

    if (!telemetry.hasWorkDone) {
      var emptyRes = buildEmptySachetEvaluation(telemetry);
      renderResultState(emptyRes, telemetry, previewUrl, ctx, 0);
      return emptyRes;
    }

    var fp = computeSachetFingerprint(telemetry);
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
          "WORKSHOP_SACHET_SOMMELIER_REQUEST",
          "WORKSHOP_SACHET_SOMMELIER_RESPONSE",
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
          finalResult = buildLocalFallbackEvaluation(telemetry, "AI 返回格式异常，已切换本地司香令定量兜底");
        }
      } catch (err) {
        if (myReqId !== sessionState.inFlightId) return null;
        finalResult = buildLocalFallbackEvaluation(
          telemetry,
          "AI 品鉴暂不可用（" + String(err && err.message ? err.message : "连接超时") + "），已切换本地定量初评"
        );
      }
    } else {
      finalResult = buildLocalFallbackEvaluation(telemetry, "未检测到宿主 AI 通道，已启用本地司香令定量初评");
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

  global.HanSachetSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeSachetFingerprint: computeSachetFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildEmptySachetEvaluation: buildEmptySachetEvaluation,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndSmell: openAndSmell,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

