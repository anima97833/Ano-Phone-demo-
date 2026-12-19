/**
 * Milvus/han_soap_sommelier_engine.js
 * 「东汉工坊 · 皂角工坊（香氛皂研习所）：『自闻』AI 首席制皂司香评鉴官引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，极简线条 SVG）：
 * 1. 六维香氛皂定量遥测采集（皂体材质与物理四参、模具与手绘轮廓、三色纹理与夹层、前/中/后调逐味占比与 7 维风味权重、自定义猎奇气味穿透、植物内嵌/表面贴花可见度硬伤、礼盒包装与档案完整度）
 * 2. 芳皂司香令 · 反讨好（Anti-Sycophancy）Prompt + 3 级截断 JSON 抢救解析
 * 3. 工艺与香方指纹缓存 + 精修前后分差对比（Delta 机制）+ 并发互斥锁 + 离线定量规则兜底评分
 * 4. 浪漫蓝×多幸珊瑚《芳皂司香令 · 自闻品鉴笺》弹窗 UI（支持复制香评 / 重闻一次 / 一键净手留香 4h）
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水|老干妈|皮蛋|大葱|鱼腥|螺蛳粉|香菜辣油|榴莲皮/i;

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

  function lookupById(list, id, fallbackName) {
    if (Array.isArray(list)) {
      var found = list.find(function (x) { return x && x.id === id; });
      if (found && found.name) return found.name;
    }
    return fallbackName || String(id || "");
  }

  // ==================== 1. 六维香氛皂定量遥测 ====================

  function buildQuantitativeTelemetry(ctx) {
    var soap = (ctx && typeof ctx.getSoap === "function") ? ctx.getSoap() : (ctx && ctx.soap) || {};
    var scent = (ctx && typeof ctx.getScent === "function") ? ctx.getScent(soap) : (ctx && ctx.scent) || {};
    var project = (ctx && ctx.project) || {};
    var customNotes = Array.isArray(ctx && ctx.customNotes) ? ctx.customNotes : [];

    var typeName = lookupById(ctx && ctx.SOAP_TYPES, soap.type, "透明皂");
    var shapeId = (soap.shape && soap.shape.type) || "roundedRect";
    var shapeName = shapeId === "freehand"
      ? ("手绘自由模具(" + (Array.isArray(soap.shape && soap.shape.freehandPoints) ? soap.shape.freehandPoints.length : 0) + "点)")
      : lookupById(ctx && ctx.SHAPES, shapeId, "经典方砖");
    var mat = soap.material || {};
    var opacityPct = clampInt((mat.opacity == null ? 0.85 : mat.opacity) * 100, 0, 100, 85);
    var glossPct = clampInt((mat.glossiness == null ? 0.5 : mat.glossiness) * 100, 0, 100, 50);
    var roughPct = clampInt((mat.roughness == null ? 0.2 : mat.roughness) * 100, 0, 100, 20);
    var thickPct = clampInt((mat.thickness == null ? 0.7 : mat.thickness) * 100, 0, 100, 70);

    var emboss = soap.emboss || {};
    var embossName = lookupById(ctx && ctx.EMBOSS_TYPES, emboss.type, "无压纹");
    var embossText = String(emboss.text || "").trim();

    var colors = Array.isArray(soap.colors) ? soap.colors.map(function (c) { return c && c.color; }).filter(Boolean) : [];
    var tex = soap.texture || {};
    var texName = lookupById(ctx && ctx.TEXTURE_LIBRARY, tex.type, "细腻素面");
    var layerCount = soap.type === "layered" && Array.isArray(soap.layers) ? soap.layers.length : 0;

    var customFlags = [];
    function mapTier(arr, tierLabel) {
      return (Array.isArray(arr) ? arr : []).map(function (item) {
        var name = String((item && item.name) || "").trim();
        var pct = clampInt((Number(item && item.ratio) || 0) * 100, 0, 100, 0);
        var customRec = customNotes.find(function (c) { return c && c.name === name; });
        var desc = String((item && item.desc) || (customRec && customRec.desc) || "").trim();
        var isCustom = Boolean(customRec || (item && item.desc));
        var chaotic = TOXIC_OR_CHAOTIC_RE.test(name + " " + desc);
        if (isCustom || chaotic) {
          customFlags.push({
            name: name || "自定原料",
            tierLabel: tierLabel,
            pct: pct,
            desc: desc || "玩家自定义味道",
            chaotic: chaotic
          });
        }
        return { name: name, pct: pct, isCustom: isCustom, desc: desc, chaotic: chaotic };
      }).filter(function (x) { return x.name; });
    }

    var topNotes = mapTier(scent.topNotes, "前调");
    var middleNotes = mapTier(scent.middleNotes, "中调");
    var baseNotes = mapTier(scent.baseNotes, "后调");
    var totalNoteCount = topNotes.length + middleNotes.length + baseNotes.length;
    var intensity = clampInt(scent.intensity, 1, 5, 3);
    var intensityLabel = (Array.isArray(ctx && ctx.INTENSITY_LABELS) && ctx.INTENSITY_LABELS[intensity]) || "柔和";

    var dimScores = {};
    if (ctx && typeof ctx.recalculateSoapScent === "function") {
      try {
        var calc = ctx.recalculateSoapScent(soap);
        if (calc && typeof calc === "object") {
          var rawDims = calc.dims || calc.weights || calc;
          if (rawDims && typeof rawDims === "object") dimScores = rawDims;
        }
      } catch (_) {}
    }

    var rawDecs = Array.isArray(soap.decorations) ? soap.decorations : [];
    var internalCount = 0;
    var surfaceCount = 0;
    var decMap = {};
    rawDecs.forEach(function (d) {
      if (!d) return;
      if (d.layer === "internal") internalCount += 1;
      else surfaceCount += 1;
      var dn = lookupById(ctx && ctx.BOTANICAL_DECORS, d.type, d.type || "植物贴花");
      decMap[dn] = (decMap[dn] || 0) + 1;
    });
    var decList = Object.keys(decMap).map(function (k) { return { name: k, count: decMap[k] }; });
    var hiddenInternalRisk = soap.type !== "transparent" && internalCount > 0;
    var overcrowdedRisk = rawDecs.length >= 9;

    var pkg = soap.packaging || {};
    var pkgTypeName = lookupById(ctx && ctx.PACKAGING_TYPES, pkg.type, "无包装展示");
    var pkgStyleName = lookupById(ctx && ctx.PACKAGE_STYLES, pkg.styleId, "清新海洋");

    return {
      stepIndex: clampInt(ctx && ctx.stepIndex, 0, 5, 0),
      soapId: soap.id || "soap",
      soapName: String(soap.name || typeName).trim(),
      seriesName: String(project.seriesName || "四季花园系列").trim(),
      note: String(project.note || "").trim(),
      soapType: soap.type || "transparent",
      soapTypeName: typeName,
      shapeId: shapeId,
      shapeName: shapeName,
      material: {
        opacityPct: opacityPct,
        glossPct: glossPct,
        roughPct: roughPct,
        thickPct: thickPct,
        edgeStyle: (soap.shape && soap.shape.edgeStyle) || "bevel"
      },
      emboss: {
        type: emboss.type || "none",
        name: embossName,
        text: embossText
      },
      visual: {
        colorMode: soap.colorMode || "linear",
        colors: colors,
        textureType: tex.type || "none",
        textureName: texName,
        textureDensityPct: clampInt((tex.density == null ? 0.55 : tex.density) * 100, 0, 100, 55),
        layerCount: layerCount
      },
      scent: {
        name: String(scent.name || "未命名香调").trim(),
        intensity: intensity,
        intensityLabel: intensityLabel,
        topNotes: topNotes,
        middleNotes: middleNotes,
        baseNotes: baseNotes,
        totalNoteCount: totalNoteCount,
        tags: Array.isArray(scent.tags) ? scent.tags.slice(0, 5) : [],
        dimScores: dimScores
      },
      decorations: {
        total: rawDecs.length,
        internalCount: internalCount,
        surfaceCount: surfaceCount,
        list: decList,
        hiddenInternalRisk: hiddenInternalRisk,
        overcrowdedRisk: overcrowdedRisk
      },
      packaging: {
        type: pkg.type || "none",
        typeName: pkgTypeName,
        styleId: pkg.styleId || "ocean",
        styleName: pkgStyleName,
        brandName: String(pkg.brandName || project.brandName || "SOAP ATELIER").trim()
      },
      customFlags: customFlags,
      hasChaoticScents: customFlags.some(function (x) { return x.chaotic; })
    };
  }

  function computeSoapFingerprint(t) {
    if (!t) return "";
    var fmt = function (arr) { return arr.map(function (x) { return x.name + ":" + x.pct; }).join(","); };
    return [
      t.soapType,
      t.shapeId,
      Math.round(t.material.opacityPct / 5),
      Math.round(t.material.roughPct / 5),
      t.emboss.type,
      t.emboss.text,
      t.visual.colorMode,
      t.visual.colors.join(","),
      t.visual.textureType,
      t.scent.name,
      t.scent.intensity,
      fmt(t.scent.topNotes),
      fmt(t.scent.middleNotes),
      fmt(t.scent.baseNotes),
      t.decorations.total,
      t.decorations.internalCount,
      t.decorations.list.map(function (d) { return d.name + d.count; }).join(","),
      t.packaging.type,
      t.packaging.styleId
    ].join("|");
  }

  function captureCanvasPreview(canvas) {
    if (!canvas || typeof canvas.toDataURL !== "function") return "";
    try {
      var targetW = 384;
      var scale = targetW / (canvas.width || 760);
      var targetH = Math.max(120, Math.round((canvas.height || 640) * scale));
      var off = document.createElement("canvas");
      off.width = targetW;
      off.height = targetH;
      var octx = off.getContext("2d");
      octx.fillStyle = "#F8FBFF";
      octx.fillRect(0, 0, targetW, targetH);
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 2. 芳皂司香令 · 反讨好评鉴 Prompt ====================

  function buildSommelierPrompts(t, prevRecord) {
    var sysPrompt =
      "你是「芳皂司香令 · 首席制皂与调香评鉴官」，兼具手工冷制/透明皂工艺考据与专业日化调香评判权威，受邀对眼前香氛皂进行匿名、客观、硬核定量的【自闻专业品鉴与百分制打分】。\n" +
      "【评鉴铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！\n" +
      "   - 若香材中出现刺鼻、不可洗浴、生化猎奇类自定义味道（如氨水、洁厕灵、臭豆腐、鲱鱼、生蒜、芥末、大葱、机油、腐烂、泥巴、老干妈等），必须如实重扣分（总分压在 0~28 分，评级为「奇诡怪皂」或「生化毒皂」），详写凑近干闻与温水起泡后的真实灾难体感，严禁强行美化！\n" +
      "   - 若存在工艺或香方硬伤，必须直接点名具体数字并扣分：\n" +
      "     * 零香材（前/中/后调均空）：无香素皂，香气分重扣；\n" +
      "     * 缺失后调定香：洗后片刻即散，不持久；\n" +
      "     * 非透明皂（奶白/磨砂/大理石/夹层/艺术皂）却设置了 internal 内嵌植物：内嵌物被不透明皂体完全遮盖，工艺分必须指出并扣分；\n" +
      "     * 植物装饰堆砌 >= 9 枚：画面杂乱且揉搓刮手，扣工艺与美学分；\n" +
      "     * 磨砂度 >= 85% 却配娇嫩花香或无润泽平衡：提醒洗感偏粗糙；透明皂不透明度 >= 95% 失去晶透感。\n" +
      "   - 若当前玩家处于步骤 0~2（尚未到植物装饰或包装步骤），请以皂体与香方为主评，温和提醒后续可补装饰与包装，勿因未包装重扣分。\n" +
      "   - 只有前/中/后三调均衡有层次、强度得宜、皂体物理参数与纹理和谐、装饰疏密有致、整体意境统一，才可给 85~96 分。\n" +
      "2. 定量精准：在 scentAudit 与 craftAudit 中必须直接引用具体数字（如「强度 3/5 柔和，前调海盐 55%+柑橘 45%、中调白茶 70%、后调雪松 60%」「透明皂透度 78%、内嵌 2 枚+表面 1 枚」）。\n" +
      "3. 严禁输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，格式如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "尚方御皂|雅阁上品|尚可沐手|疏漏试作|奇诡怪皂|生化毒皂 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"scentPyramid":0-100,"formulaBalance":0-100,"soapCraft":0-100,"visualHarmony":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "dryAndLather": "凑近干闻的前调初嗅 + 温水揉开起泡的中调释放与洗后贴肤尾韵（50-95字）",\n' +
      '    "scentAudit": "香方金字塔定量诊断：点名强度、前/中/后调具体香材占比与层次平衡（60-115字）",\n' +
      '    "craftAudit": "皂体工艺定量诊断：点名材质、透度/粗糙度、纹理压纹与内嵌/贴花数量及可见度问题（60-115字）",\n' +
      '    "visualAndPkg": "模具造型、三色晕染与礼盒包装的整体审美契合度（40-80字）",\n' +
      '    "verdict": "具体可操作的精修建议：该增减哪味香材、调节强度或调整内嵌贴花与包装（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次自闻基线，简述本次精修进步或退步之处（20-45字）；若无填空字符串"\n' +
      "}";

    var fmtTier = function (arr) {
      if (!arr || !arr.length) return "（空缺）";
      return arr.map(function (x) {
        return x.name + " " + x.pct + "%" + (x.isCustom ? "[自定" + (x.desc ? ":" + x.desc : "") + "]" : "");
      }).join("、");
    };

    var decStr = t.decorations.list.length
      ? t.decorations.list.map(function (d) { return d.name + "×" + d.count; }).join("、")
      : "素面无植物装饰";

    var customBlock = "";
    if (t.customFlags.length > 0) {
      customBlock =
        "\n【重点关注 · 玩家自定义特殊原料气味（务必按字面真实感官评判）】\n" +
        t.customFlags.map(function (cf) {
          return "- " + cf.name + "（" + cf.tierLabel + "，占" + cf.pct + "%）：" + cf.desc;
        }).join("\n") + "\n";
    }

    var prevBlock = "";
    if (prevRecord && prevRecord.result) {
      prevBlock =
        "\n【前次自闻对比基线】\n" +
        "- 上一次总分：" + prevRecord.result.totalScore + " 分（" + prevRecord.result.grade + "）\n" +
        "- 上一次总评：" + (prevRecord.result.headline || "") + "\n" +
        "- 上一次诊断：" + ((prevRecord.result.tastingNotes && prevRecord.result.tastingNotes.scentAudit) || "") + "\n" +
        "请对比本次改动，在 deltaNote 中简评精进或退步之处。\n";
    }

    var userPrompt =
      "请对以下手工香氛皂进行「自闻」专业品鉴（当前进度：第 " + (t.stepIndex + 1) + "/6 步）：\n" +
      "1. 作品名称：《" + t.soapName + "》（所属系列：" + t.seriesName + "）\n" +
      "2. 皂体与模具：" + t.soapTypeName + " · " + t.shapeName + "（不透明度 " + t.material.opacityPct + "%，光泽度 " + t.material.glossPct + "%，磨砂粗糙度 " + t.material.roughPct + "%，厚度 " + t.material.thickPct + "%）；压纹：" + t.emboss.name + (t.emboss.type === "text" ? "「" + t.emboss.text + "」" : "") + "\n" +
      "3. 色彩与纹理：配色模式 " + t.visual.colorMode + "，主色 " + (t.visual.colors.join(" / ") || "素白") + "；纹理 " + t.visual.textureName + "（密度 " + t.visual.textureDensityPct + "%）" + (t.visual.layerCount ? "；夹层数 " + t.visual.layerCount + " 层" : "") + "\n" +
      "4. 三调香气金字塔（主题：" + t.scent.name + "，强度：" + t.scent.intensity + "/5 " + t.scent.intensityLabel + "，标签：" + (t.scent.tags.join("/") || "无") + "）：\n" +
      "   - 前调：" + fmtTier(t.scent.topNotes) + "\n" +
      "   - 中调：" + fmtTier(t.scent.middleNotes) + "\n" +
      "   - 后调：" + fmtTier(t.scent.baseNotes) + "\n" +
      "5. 植物内嵌与贴花：共 " + t.decorations.total + " 枚（内嵌 " + t.decorations.internalCount + " 枚 / 表面 " + t.decorations.surfaceCount + " 枚）→ " + decStr +
      (t.decorations.hiddenInternalRisk ? " [预警：非透明皂含内嵌物会被不透明皂体遮挡！]" : "") +
      (t.decorations.overcrowdedRisk ? " [预警：装饰过多可能杂乱刮手！]" : "") + "\n" +
      "6. 包装与手记：" + t.packaging.typeName + " · " + t.packaging.styleName + "（品牌：" + t.packaging.brandName + "）" + (t.note ? "；手记：「" + t.note + "」" : "；未填手记") +
      customBlock + prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 3. 3 级截断 JSON 抢救解析 ====================

  function mapGrade(score, hasChaotic) {
    if (hasChaotic && score < 20) return "生化毒皂";
    if (hasChaotic && score < 45) return "奇诡怪皂";
    if (score >= 90) return "尚方御皂";
    if (score >= 80) return "雅阁上品";
    if (score >= 65) return "尚可沐手";
    if (score >= 45) return "疏漏试作";
    return score < 20 ? "生化毒皂" : "奇诡怪皂";
  }

  function extractJsonStringField(src, key) {
    var re = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
    var m = src.match(re);
    if (!m) return "";
    try { return JSON.parse('"' + m[1] + '"'); } catch (_) { return m[1].replace(/\\n/g, " "); }
  }

  function extractJsonNumField(src, key, fallback) {
    var re = new RegExp('"' + key + '"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)');
    var m = src.match(re);
    return m ? clampInt(m[1], 0, 100, fallback) : fallback;
  }

  function normalizeParsedResult(d, telemetry, source) {
    var fallback = buildLocalFallbackEvaluation(telemetry, "");
    var rawScore = clampInt(d.totalScore, 0, 100, fallback.totalScore);
    if (telemetry.hasChaoticScents && rawScore > 32) rawScore = Math.min(rawScore, 26);

    var validGrades = ["尚方御皂", "雅阁上品", "尚可沐手", "疏漏试作", "奇诡怪皂", "生化毒皂"];
    var grade = validGrades.indexOf(d.grade) >= 0 ? d.grade : mapGrade(rawScore, telemetry.hasChaoticScents);
    var dims = d.dimensions && typeof d.dimensions === "object" ? d.dimensions : {};
    var tn = d.tastingNotes && typeof d.tastingNotes === "object" ? d.tastingNotes : {};

    var tags = Array.isArray(d.tags)
      ? d.tags.map(function (x) { return String(x || "").trim().slice(0, 6); }).filter(Boolean).slice(0, 4)
      : fallback.tags;

    return {
      source: source || "ai",
      totalScore: rawScore,
      grade: grade,
      headline: String(d.headline || fallback.headline).trim().slice(0, 48),
      dimensions: {
        scentPyramid: clampInt(dims.scentPyramid, 0, 100, fallback.dimensions.scentPyramid),
        formulaBalance: clampInt(dims.formulaBalance, 0, 100, fallback.dimensions.formulaBalance),
        soapCraft: clampInt(dims.soapCraft, 0, 100, fallback.dimensions.soapCraft),
        visualHarmony: clampInt(dims.visualHarmony, 0, 100, fallback.dimensions.visualHarmony),
        creativity: clampInt(dims.creativity, 0, 100, fallback.dimensions.creativity)
      },
      tags: tags.length ? tags : fallback.tags,
      tastingNotes: {
        dryAndLather: String(tn.dryAndLather || fallback.tastingNotes.dryAndLather).trim(),
        scentAudit: String(tn.scentAudit || fallback.tastingNotes.scentAudit).trim(),
        craftAudit: String(tn.craftAudit || fallback.tastingNotes.craftAudit).trim(),
        visualAndPkg: String(tn.visualAndPkg || fallback.tastingNotes.visualAndPkg).trim(),
        verdict: String(tn.verdict || fallback.tastingNotes.verdict).trim()
      },
      deltaNote: String(d.deltaNote || "").trim().slice(0, 90),
      usedVision: false
    };
  }

  function parseSommelierResponse(rawText, telemetry) {
    var cleaned = String(rawText || "").replace(/```json|```/gi, "").trim();
    if (!cleaned) return null;

    // Level 1: direct JSON.parse
    try {
      var direct = JSON.parse(cleaned);
      if (direct && typeof direct === "object") return normalizeParsedResult(direct, telemetry, "ai");
    } catch (_) {}

    // Level 2: extract outermost {...}
    var firstBrace = cleaned.indexOf("{");
    var lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        var sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        if (sliced && typeof sliced === "object") return normalizeParsedResult(sliced, telemetry, "ai");
      } catch (_) {}
    }

    // Level 3: field-level rescue for truncated JSON
    var score = extractJsonNumField(cleaned, "totalScore", -1);
    var headline = extractJsonStringField(cleaned, "headline");
    var dryAndLather = extractJsonStringField(cleaned, "dryAndLather");
    var scentAudit = extractJsonStringField(cleaned, "scentAudit");
    if (score >= 0 || headline || dryAndLather || scentAudit) {
      var rescued = {
        totalScore: score >= 0 ? score : undefined,
        grade: extractJsonStringField(cleaned, "grade"),
        headline: headline,
        dimensions: {
          scentPyramid: extractJsonNumField(cleaned, "scentPyramid", undefined),
          formulaBalance: extractJsonNumField(cleaned, "formulaBalance", undefined),
          soapCraft: extractJsonNumField(cleaned, "soapCraft", undefined),
          visualHarmony: extractJsonNumField(cleaned, "visualHarmony", undefined),
          creativity: extractJsonNumField(cleaned, "creativity", undefined)
        },
        tastingNotes: {
          dryAndLather: dryAndLather,
          scentAudit: scentAudit,
          craftAudit: extractJsonStringField(cleaned, "craftAudit"),
          visualAndPkg: extractJsonStringField(cleaned, "visualAndPkg"),
          verdict: extractJsonStringField(cleaned, "verdict")
        },
        deltaNote: extractJsonStringField(cleaned, "deltaNote")
      };
      return normalizeParsedResult(rescued, telemetry, "ai");
    }

    return null;
  }

  // ==================== 4. 离线定量规则兜底评分 ====================

  function buildLocalFallbackEvaluation(t, reason) {
    var topCnt = t.scent.topNotes.length;
    var midCnt = t.scent.middleNotes.length;
    var baseCnt = t.scent.baseNotes.length;

    if (t.hasChaoticScents) {
      var badNames = t.customFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      return {
        source: "local_fallback",
        fallbackReason: reason || "离线司香令定量初评",
        totalScore: 14,
        grade: "生化毒皂",
        headline: "奇诡气味破格呛鼻，洗浴慎用之作",
        dimensions: { scentPyramid: 12, formulaBalance: 10, soapCraft: 58, visualHarmony: 55, creativity: 72 },
        tags: ["奇诡怪香", "呛鼻预警", "慎用试作"],
        tastingNotes: {
          dryAndLather: "凑近干闻即被「" + badNames + "」的强烈异味直冲鼻腔，若遇温水起泡更易在浴室内弥散不散，实难作为日常净手沐浴之选。",
          scentAudit: "香气强度 " + t.scent.intensity + "/5（" + t.scent.intensityLabel + "），因混入「" + badNames + "」类不可洗浴气味，彻底压垮三调平衡。",
          craftAudit: t.soapTypeName + "（透度 " + t.material.opacityPct + "%）搭配 " + t.shapeName + " 造型尚算工整，装饰共 " + t.decorations.total + " 枚。",
          visualAndPkg: "外观采用 " + t.visual.textureName + " 与 " + t.packaging.typeName + "，与内在猎奇气味形成强烈反差。",
          verdict: "若想回归雅致可沐之皂，建议移除「" + badNames + "」，改以白茶、柑橘、雪松或桂花等草木香材重建前中后调。"
        },
        deltaNote: "",
        usedVision: false
      };
    }

    var scentPyramid = 50 + (topCnt ? 14 : 0) + (midCnt ? 16 : 0) + (baseCnt ? 16 : -14);
    if (t.scent.totalNoteCount === 0) scentPyramid = 22;
    var formulaBalance = 74 + (t.scent.intensity >= 2 && t.scent.intensity <= 4 ? 12 : -6) + (t.scent.totalNoteCount >= 3 ? 6 : -8);
    var soapCraft = 78;
    if (t.decorations.hiddenInternalRisk) soapCraft -= 16;
    if (t.decorations.overcrowdedRisk) soapCraft -= 14;
    if (t.decorations.total >= 1 && t.decorations.total <= 5) soapCraft += 8;
    if (t.soapType === "transparent" && t.material.opacityPct >= 95) soapCraft -= 8;
    if (t.material.roughPct >= 88) soapCraft -= 6;

    var visualHarmony = 76 + (t.visual.colors.length >= 2 ? 7 : 0) + (t.visual.textureType !== "none" ? 5 : 0) + (t.packaging.type !== "none" ? 5 : 0);
    var creativity = 74 + (t.customFlags.length ? 8 : 0) + (t.emboss.type !== "none" ? 6 : 0) + (t.shapeId === "freehand" ? 8 : 0);

    scentPyramid = clampInt(scentPyramid, 15, 96, 75);
    formulaBalance = clampInt(formulaBalance, 15, 96, 76);
    soapCraft = clampInt(soapCraft, 25, 96, 78);
    visualHarmony = clampInt(visualHarmony, 35, 96, 80);
    creativity = clampInt(creativity, 35, 96, 78);

    var totalScore = clampInt(
      scentPyramid * 0.28 + formulaBalance * 0.22 + soapCraft * 0.22 + visualHarmony * 0.16 + creativity * 0.12,
      0, 100, 78
    );
    var grade = mapGrade(totalScore, false);

    var topStr = t.scent.topNotes.map(function (x) { return x.name + x.pct + "%"; }).join("、") || "空缺";
    var midStr = t.scent.middleNotes.map(function (x) { return x.name + x.pct + "%"; }).join("、") || "空缺";
    var baseStr = t.scent.baseNotes.map(function (x) { return x.name + x.pct + "%"; }).join("、") || "空缺";

    var craftNotes = [
      t.soapTypeName + "配" + t.shapeName + "，不透明度 " + t.material.opacityPct + "%、磨砂度 " + t.material.roughPct + "%，纹理为" + t.visual.textureName + "，含装饰 " + t.decorations.total + " 枚。"
    ];
    if (t.decorations.hiddenInternalRisk) craftNotes.push("注意：当前为不透明皂体却放入 " + t.decorations.internalCount + " 枚内嵌植物，会被皂体遮挡。");
    if (t.decorations.overcrowdedRisk) craftNotes.push("表面装饰偏多，日常揉搓起泡时可能略显刮手。");

    var advice = [];
    if (!baseCnt) advice.push("补充雪松、檀木或香草等后调定香，延长沐浴后贴肤留香");
    if (t.decorations.hiddenInternalRisk) advice.push("将内嵌干花切换为「表面贴花」或改用透明皂基");
    if (t.decorations.total === 0) advice.push("点缀 2~3 枚桂花、玫瑰花瓣或微光金箔提升皂面层次");
    if (t.packaging.type === "none") advice.push("搭配半透明硫酸纸或透明展示盒更显礼赠仪式感");
    if (!advice.length) advice.push("整体香调与工艺已相当成熟，可微调三色晕染或题写手记落款封存");

    return {
      source: "local_fallback",
      fallbackReason: reason || "离线司香令定量初评",
      totalScore: totalScore,
      grade: grade,
      headline: totalScore >= 85 ? "三调清润有度，色纹雅致的佳品香皂" : (totalScore >= 70 ? "香韵温润耐闻，略加精修即可成上品" : "初具雏形，香方与皂体细节尚待打磨"),
      dimensions: {
        scentPyramid: scentPyramid,
        formulaBalance: formulaBalance,
        soapCraft: soapCraft,
        visualHarmony: visualHarmony,
        creativity: creativity
      },
      tags: (t.scent.tags && t.scent.tags.length ? t.scent.tags.slice(0, 3) : [t.soapTypeName, t.scent.intensityLabel, grade]),
      tastingNotes: {
        dryAndLather: "凑近干闻《" + t.soapName + "》，初绽" + topStr + "之息；温水揉开起泡后，" + midStr + "渐次铺展，洗净后肤间余留" + (baseCnt ? baseStr + "的温润尾韵" : "极淡清气，留香偏短") + "。",
        scentAudit: "香气主题「" + t.scent.name + "」，强度 " + t.scent.intensity + "/5（" + t.scent.intensityLabel + "）。前调：" + topStr + "；中调：" + midStr + "；后调：" + baseStr + "。",
        craftAudit: craftNotes.join(""),
        visualAndPkg: "三色晕染搭配" + t.visual.textureName + "纹理，外配" + t.packaging.typeName + "（" + t.packaging.styleName + "），视觉清爽耐看。",
        verdict: advice.join("；") + "。"
      },
      deltaNote: "",
      usedVision: false
    };
  }

  // ==================== 5. 浪漫蓝×珊瑚《芳皂司香令 · 自闻品鉴笺》UI（零 Emoji） ====================

  function injectStyles() {
    if (sessionState.styleInjected) return;
    sessionState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-soap-sommelier-style";
    st.textContent =
      ".han-sp-overlay{position:fixed;inset:0;z-index:99995;background:rgba(42,58,84,0.48);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:14px;}" +
      ".han-sp-overlay.open{display:flex;}" +
      ".han-sp-card{width:100%;max-width:440px;max-height:88dvh;background:linear-gradient(180deg,#FFFFFF 0%,#F6FAFF 100%);border:1.5px solid #D5E4F7;border-radius:20px;box-shadow:0 18px 46px rgba(56,80,118,0.28);display:flex;flex-direction:column;overflow:hidden;color:#43526B;font-family:inherit;}" +
      ".han-sp-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;background:linear-gradient(135deg,#F0F7FF 0%,#FFF4F1 100%);border-bottom:1px solid #E3EAF3;}" +
      ".han-sp-title{display:flex;align-items:center;gap:7px;font-size:13.5px;font-weight:800;color:#43526B;}" +
      ".han-sp-close{width:28px;height:28px;border-radius:50%;border:1px solid #D5E4F7;background:#FFFFFF;color:#6E7E98;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-sp-body{flex:1;overflow-y:auto;padding:12px 14px 10px;display:flex;flex-direction:column;gap:10px;scrollbar-width:thin;}" +
      ".han-sp-hero{display:flex;gap:11px;align-items:center;background:#FFFFFF;border:1px solid #E3EAF3;border-radius:14px;padding:10px;box-shadow:0 3px 10px rgba(82,108,148,0.06);}" +
      ".han-sp-thumb{width:70px;height:66px;border-radius:10px;object-fit:cover;border:1px solid #D5E4F7;background:#F8FBFF;flex:0 0 auto;}" +
      ".han-sp-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;}" +
      ".han-sp-score-row{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;}" +
      ".han-sp-score-num{font-size:31px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-sp-score-max{font-size:11.5px;color:#8D9CB5;font-weight:700;}" +
      ".han-sp-seal{padding:2px 8px;border-radius:7px;font-size:10.5px;font-weight:800;border:1.5px solid currentColor;}" +
      ".han-sp-delta{font-size:10.5px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-sp-delta.up{background:#E4F5F1;color:#2A7A68;}" +
      ".han-sp-delta.down{background:#FFEBE8;color:#C44E43;}" +
      ".han-sp-headline{font-size:12px;font-weight:700;line-height:1.45;color:#43526B;}" +
      ".han-sp-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-sp-tag{font-size:10px;padding:2px 7px;border-radius:999px;background:#E8F3FC;color:#4A7EC7;border:1px solid #CFE2F8;font-weight:700;}" +
      ".han-sp-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:#FFFFFF;border:1px solid #E3EAF3;border-radius:12px;padding:9px 11px;}" +
      ".han-sp-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-sp-dim-top{display:flex;justify-content:space-between;font-size:10.5px;color:#6E7E98;font-weight:700;}" +
      ".han-sp-dim-bar{height:5px;border-radius:999px;background:#EDF3FA;overflow:hidden;}" +
      ".han-sp-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-sp-notes{display:flex;flex-direction:column;gap:7px;}" +
      ".han-sp-note{background:#FFFFFF;border:1px solid #E3EAF3;border-radius:11px;padding:8px 10px;}" +
      ".han-sp-note.audit{border-left:3.5px solid #5D92DB;background:#F7FBFF;}" +
      ".han-sp-note.verdict{border-left:3.5px solid #F59E93;background:#FFF9F7;}" +
      ".han-sp-note-lbl{font-size:10.5px;font-weight:800;color:#4A7EC7;margin-bottom:3px;}" +
      ".han-sp-note.verdict .han-sp-note-lbl{color:#D97970;}" +
      ".han-sp-note-txt{font-size:11.5px;line-height:1.58;color:#43526B;user-select:text;-webkit-user-select:text;}" +
      ".han-sp-meta-tip{font-size:10px;color:#8D9CB5;text-align:center;padding:2px 4px;}" +
      ".han-sp-foot{display:grid;grid-template-columns:repeat(2,1fr);gap:7px;padding:10px 14px;border-top:1px solid #E3EAF3;background:#F8FBFF;}" +
      ".han-sp-btn{padding:8px 8px;border-radius:10px;border:1.2px solid #D5E4F7;background:#FFFFFF;color:#526580;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-sp-btn.primary{background:linear-gradient(135deg,#6EA4EA 0%,#558AD4 100%);border-color:#558AD4;color:#FFF;}" +
      ".han-sp-btn.coral{background:linear-gradient(135deg,#FAACA2 0%,#EE8D82 100%);border-color:#EE8D82;color:#FFF;}" +
      ".han-sp-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-sp-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid #DCE8F8;border-top-color:#5D92DB;animation:hanSpSpin .85s linear infinite;}" +
      "@keyframes hanSpSpin{to{transform:rotate(360deg);}}";
    document.head.appendChild(st);
  }

  function getScoreColor(score) {
    if (score >= 90) return "#4A7EC7";
    if (score >= 80) return "#3B8C7A";
    if (score >= 65) return "#5D92DB";
    if (score >= 45) return "#C98552";
    return "#C44E43";
  }

  function ensureModal() {
    injectStyles();
    if (!sessionState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-sp-overlay";
      ov.id = "hanSoapSommelierModal";
      ov.innerHTML =
        '<div class="han-sp-card" role="dialog" aria-modal="true" aria-label="芳皂自闻品鉴笺">' +
          '<div class="han-sp-head">' +
            '<div class="han-sp-title">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5D92DB" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
                '<rect x="3.5" y="8.5" width="17" height="10.5" rx="4.5"></rect>' +
                '<path d="M8 13.8c1.5-1.5 4.5-1.5 6 0"></path>' +
                '<circle cx="17.5" cy="5.2" r="1.5"></circle>' +
              '</svg>' +
              '<span>芳皂司香令 · 自闻品鉴笺</span>' +
            '</div>' +
            '<button type="button" class="han-sp-close" id="hanSpCloseBtn" aria-label="关闭">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
            '</button>' +
          '</div>' +
          '<div class="han-sp-body" id="hanSpBody"></div>' +
          '<div class="han-sp-foot" id="hanSpFoot"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      ov.querySelector("#hanSpCloseBtn").addEventListener("click", closeModal);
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
    var body = modal.querySelector("#hanSpBody");
    var foot = modal.querySelector("#hanSpFoot");
    body.innerHTML =
      '<div class="han-sp-loading">' +
        '<div class="han-sp-spinner"></div>' +
        '<div style="font-size:13px;font-weight:800;color:#43526B;">司香评鉴官正在凑近干闻、测验起泡与三调留香…</div>' +
        '<div style="font-size:11px;color:#7D8FA8;line-height:1.6;">' +
          '已采集：' + escHtml(t.soapTypeName) + ' · ' + escHtml(t.shapeName) + ' · 香材 ' + t.scent.totalNoteCount + ' 味 · 装饰 ' + t.decorations.total + ' 枚' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-sp-btn" id="hanSpCancelBtn" style="grid-column:1/-1;">稍后再看</button>';
    foot.querySelector("#hanSpCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function renderResultState(res, t, previewUrl, ctx, prevDelta) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSpBody");
    var foot = modal.querySelector("#hanSpFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      deltaBadge = '<span class="han-sp-delta ' + (prevDelta > 0 ? "up" : "down") + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "三调留香", val: res.dimensions.scentPyramid },
      { lbl: "香材配比", val: res.dimensions.formulaBalance },
      { lbl: "皂体工艺", val: res.dimensions.soapCraft },
      { lbl: "色纹美学", val: res.dimensions.visualHarmony },
      { lbl: "立意巧思", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var c = getScoreColor(d.val);
      return (
        '<div class="han-sp-dim-item">' +
          '<div class="han-sp-dim-top"><span>' + d.lbl + '</span><span style="color:' + c + ';">' + d.val + '</span></div>' +
          '<div class="han-sp-dim-bar"><div class="han-sp-dim-fill" style="width:' + d.val + '%;background:' + c + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-sp-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = res.source === "local_fallback"
      ? '<div class="han-sp-meta-tip">' + escHtml(res.fallbackReason || "离线司香令定量初评") + '</div>'
      : '<div class="han-sp-meta-tip">' + (res.usedVision ? "视觉实拍 + 香方皂体双轨定量品鉴" : "香方与皂体六维定量品鉴") + ' · 强度 ' + t.scent.intensity + '/5 · 装饰 ' + t.decorations.total + ' 枚</div>';

    body.innerHTML =
      '<div class="han-sp-hero">' +
        (previewUrl ? '<img class="han-sp-thumb" src="' + previewUrl + '" alt="当前香氛皂" />' : '') +
        '<div class="han-sp-score-col">' +
          '<div class="han-sp-score-row">' +
            '<span class="han-sp-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-sp-score-max">/ 100</span>' +
            '<span class="han-sp-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-sp-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-sp-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-sp-dims">' + dimHtml + '</div>' +
      '<div class="han-sp-notes">' +
        '<div class="han-sp-note"><div class="han-sp-note-lbl">干闻与起泡手记</div><div class="han-sp-note-txt">' + escHtml(res.tastingNotes.dryAndLather) + '</div></div>' +
        '<div class="han-sp-note audit"><div class="han-sp-note-lbl">香方金字塔定量诊断</div><div class="han-sp-note-txt">' + escHtml(res.tastingNotes.scentAudit) + '</div></div>' +
        '<div class="han-sp-note audit"><div class="han-sp-note-lbl">皂体工艺与内嵌诊断</div><div class="han-sp-note-txt">' + escHtml(res.tastingNotes.craftAudit) + '</div></div>' +
        '<div class="han-sp-note"><div class="han-sp-note-lbl">色纹造型与包装观感</div><div class="han-sp-note-txt">' + escHtml(res.tastingNotes.visualAndPkg) + '</div></div>' +
        '<div class="han-sp-note verdict"><div class="han-sp-note-lbl">司香官精修建议</div><div class="han-sp-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-sp-note"><div class="han-sp-note-lbl">较前次精修对比</div><div class="han-sp-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-sp-btn" id="hanSpCopyBtn">复制香评</button>' +
      '<button type="button" class="han-sp-btn" id="hanSpRetasteBtn">重闻一次</button>' +
      '<button type="button" class="han-sp-btn coral" id="hanSpAuraBtn">净手留香 (4h)</button>' +
      '<button type="button" class="han-sp-btn primary" id="hanSpDoneBtn">继续精修</button>';

    foot.querySelector("#hanSpDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanSpRetasteBtn").addEventListener("click", function () {
      openAndSmell(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanSpAuraBtn").addEventListener("click", function () {
      if (ctx && typeof ctx.onApplyAura === "function") {
        ctx.onApplyAura();
      } else if (ctx && typeof ctx.showToast === "function") {
        ctx.showToast("请在小手机「东汉工坊」内开启 4 小时随身沐浴皂香");
      }
    });
    foot.querySelector("#hanSpCopyBtn").addEventListener("click", function () {
      var txt = [
        "【芳皂司香令 · 自闻品鉴笺】《" + t.soapName + "》",
        "总分：" + res.totalScore + " / 100（" + res.grade + "）",
        "总评：" + res.headline,
        "干闻起泡：" + res.tastingNotes.dryAndLather,
        "香方诊断：" + res.tastingNotes.scentAudit,
        "工艺诊断：" + res.tastingNotes.craftAudit,
        "精修建议：" + res.tastingNotes.verdict
      ].join("\n");
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制芳皂自闻品鉴手记");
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

    if (ctx && ctx.sfx && typeof ctx.sfx.tone === "function") {
      try { ctx.sfx.tone(640); } catch (_) {}
    }

    var fp = computeSoapFingerprint(telemetry);
    if (!options.forceRefresh && sessionState.lastResult && sessionState.lastFingerprint === fp) {
      renderResultState(sessionState.lastResult, telemetry, previewUrl || sessionState.lastPreviewUrl, ctx, 0);
      return sessionState.lastResult;
    }

    var myReqId = ++sessionState.inFlightId;
    renderLoadingState(telemetry);

    var prevRecord = sessionState.lastResult
      ? { result: sessionState.lastResult, telemetry: sessionState.lastTelemetry }
      : null;

    var prompts = buildSommelierPrompts(telemetry, prevRecord);
    var finalResult = null;
    var hostConnected = Boolean(ctx && typeof ctx.isHostConnected === "function" ? ctx.isHostConnected() : (ctx && ctx.sendHostRpc));

    if (hostConnected && ctx && typeof ctx.sendHostRpc === "function") {
      try {
        var rpcRes = await ctx.sendHostRpc(
          "WORKSHOP_SOAP_SOMMELIER_REQUEST",
          "WORKSHOP_SOAP_SOMMELIER_RESPONSE",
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

  global.HanSoapSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeSoapFingerprint: computeSoapFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndSmell: openAndSmell,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

