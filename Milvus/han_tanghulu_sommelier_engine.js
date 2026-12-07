/**
 * Milvus/han_tanghulu_sommelier_engine.js
 * 「东汉工坊 · 锦绣糖坊（糖葫芦坊.html）：『自尝』AI 首席糖艺评鉴官引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，手绘极简 SVG）：
 * 1. 全维度糖葫芦定量遥测（款式、总颗数、逐颗食材与分类结构、糖衣材质/糖壳厚度%/透明度%/拉丝、表面撒料种类与密度、四步感官公式六维数值、自定义奇异风味穿透）
 * 2. 锦绣糖坊 · 首席糖艺评鉴官反讨好（Anti-Sycophancy）Prompt + 3 级截断 JSON 抢救解析
 * 3. 工艺指纹缓存 + 调改前后分差对比（Delta 机制）+ 并发互斥锁 + 空签零 Token 拦截
 * 4. 宣纸朱印《锦绣糖坊 · 自尝品鉴笺》弹窗 UI + 离线定量规则兜底评分
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|臭豆腐|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水|老干妈|皮蛋|大葱|朝天椒|爆辣/i;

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
    return global.HanTanghuluCustomEngine || null;
  }

  // ==================== 1. 全维度糖葫芦定量遥测 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var ings = Array.isArray(state.items) ? state.items : (Array.isArray(state.ingredients) ? state.ingredients : []);
    var catalog = (ctx && Array.isArray(ctx.INGREDIENT_CATALOG)) ? ctx.INGREDIENT_CATALOG : [];
    var coatings = (ctx && Array.isArray(ctx.COATING_TYPES)) ? ctx.COATING_TYPES : [];
    var ce = getCustomEngine();

    var styleName = (state.style && state.style.name) || state.styleId || "经典长签";
    var customFlags = [];
    var ingMap = {};
    var catCounts = { fruit: 0, dairy: 0, glutinous: 0, dried_nut: 0, special: 0, custom: 0 };

    ings.forEach(function (it) {
      if (!it) return;
      var tid = it.type || it.typeId || it.ingredientId || it.id;
      var cDef = (ce && typeof ce.getCustomIngredientById === "function") ? ce.getCustomIngredientById(tid) : null;
      var bDef = !cDef ? catalog.find(function (x) { return x.id === tid; }) : null;
      var def = cDef || bDef || {};
      var isPhantasm = Boolean(it.assetId);
      var cat = (cDef || isPhantasm) ? "custom" : (def.category || "fruit");
      if (catCounts[cat] !== undefined) catCounts[cat] += 1;

      var name = (cDef && cDef.name) || it.name || def.name || "鲜果";
      var flavorDesc = (cDef && cDef.flavorDesc ? String(cDef.flavorDesc).trim() : "")
        || (it.customFlavorDesc ? String(it.customFlavorDesc).trim() : "");
      if (!ingMap[name]) {
        ingMap[name] = { name: name, count: 0, category: cat, isCustom: Boolean(cDef || isPhantasm), flavorDesc: flavorDesc };
      }
      ingMap[name].count += 1;
      if ((cDef || isPhantasm) && (flavorDesc || TOXIC_OR_CHAOTIC_RE.test(name))) {
        if (!customFlags.some(function (f) { return f.name === name; })) {
          customFlags.push({
            name: name,
            flavorDesc: flavorDesc || (isPhantasm ? "糖衣幻化图块" : "玩家自定食材"),
            chaotic: TOXIC_OR_CHAOTIC_RE.test(name + " " + flavorDesc)
          });
        }
      }
    });

    var coat = state.coating || {};
    var coatObj = coatings.find(function (c) { return c.id === coat.type; }) || { id: coat.type || "classic", name: "经典透明冰糖" };
    var thicknessPct = clampInt(coat.thickness, 0, 100, 0);
    var transparencyPct = clampInt(coat.transparency, 0, 100, 75);
    var hasSugarCoat = thicknessPct >= 8;
    var coatStageLabel = "未挂糖衣（光杆鲜果）";
    if (thicknessPct >= 82) coatStageLabel = "糖壳过厚（甜腻粘牙）";
    else if (thicknessPct >= 35) coatStageLabel = "玻璃脆壳（黄金厚度）";
    else if (thicknessPct >= 8) coatStageLabel = "薄糖轻挂（略显露皮）";

    // 表面撒料统计（兼容 toppingConfig 与 toppings 对象）
    var topState = (state.toppingConfig && typeof state.toppingConfig === "object")
      ? state.toppingConfig
      : (!Array.isArray(state.toppings) && state.toppings ? state.toppings : {});
    var activeTopIds = Array.isArray(topState.activeIds) ? topState.activeIds : [];
    var topDensity = clampInt(topState.density, 0, 100, Array.isArray(state.toppings) && state.toppings.length > 0 ? Math.min(100, state.toppings.length * 4) : 0);
    var topCatalog = (ce && Array.isArray(ce.TOPPING_CATALOG)) ? ce.TOPPING_CATALOG : [];
    var activeTopNames = activeTopIds.map(function (id) {
      var found = topCatalog.find(function (x) { return x.id === id; });
      return found ? found.name : id;
    });

    // 六维严谨感官滋味快照
    var flavor6D = { sweetness: 0, acidity: 0, milky: 0, fruity: 0, nutty: 0, freshness: 0 };
    if (ctx && typeof ctx.computeFlavorProfile === "function") {
      try {
        var fp = ctx.computeFlavorProfile();
        if (fp) flavor6D = Object.assign(flavor6D, fp);
      } catch (_) {}
    } else if (state.flavor) {
      flavor6D = Object.assign(flavor6D, state.flavor);
    }

    return {
      stepIndex: Number(state.step) || 0,
      styleName: styleName,
      totalCount: ings.length,
      ingredients: Object.keys(ingMap).map(function (k) { return ingMap[k]; }),
      catCounts: catCounts,
      coating: {
        id: coatObj.id,
        name: coatObj.name,
        thicknessPct: thicknessPct,
        transparencyPct: transparencyPct,
        hasSugarCoat: hasSugarCoat,
        stageLabel: coatStageLabel,
        hasWings: Boolean(coat.wings)
      },
      toppings: {
        names: activeTopNames,
        count: activeTopNames.length,
        densityPct: activeTopNames.length > 0 ? topDensity : 0
      },
      flavor6D: flavor6D,
      customFlags: customFlags,
      hasUnusualFlavors: customFlags.length > 0,
      hasChaoticIngredients: customFlags.some(function (x) { return x.chaotic; })
    };
  }

  function computeTanghuluFingerprint(t) {
    if (!t) return "";
    return [
      t.styleName,
      t.totalCount,
      t.ingredients.map(function (i) { return i.name + ":" + i.count; }).join(","),
      t.coating.id,
      Math.round(t.coating.thicknessPct / 5),
      Math.round(t.coating.transparencyPct / 10),
      t.toppings.names.join(","),
      Math.round(t.toppings.densityPct / 10)
    ].join("|");
  }

  function captureCanvasPreview(canvas) {
    if (!canvas || typeof canvas.toDataURL !== "function") return "";
    try {
      var targetW = 360;
      var scale = targetW / (canvas.width || 720);
      var targetH = Math.max(100, Math.round((canvas.height || 820) * scale));
      var off = document.createElement("canvas");
      off.width = targetW;
      off.height = targetH;
      var octx = off.getContext("2d");
      octx.fillStyle = "#FCF7EE";
      octx.fillRect(0, 0, targetW, targetH);
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 2. 首席糖艺评鉴官反讨好 Prompt ====================

  function buildSommelierPrompts(t, prevRecord) {
    var sysPrompt =
      "你是「锦绣糖坊 · 首席糖艺评鉴官」，兼具老北京/东汉糖艺匠师火候功力与资深甜品评审犀利眼光，受邀对眼前冰糖葫芦进行匿名、客观、硬核定量的【自尝专业品鉴与百分制打分】。\n" +
      "【评鉴铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！\n" +
      "   - 若自定义食材中出现刺鼻、不可食用、生化猎奇原料（如氨水冰块、洗洁精、臭豆腐、生蒜、朝天椒爆辣、皮蛋等），必须如实重扣分（总分压在 0~28 分，评级为「奇诡糖串」或「生化毒串」），详写咬破糖壳瞬间奇味爆发的真实冲击，绝不强行夸赞！\n" +
      "   - 若糖壳厚度 <8%（根本没淋糖，只是光杆串水果）或糖壳过厚 >=82%（厚如糖砖甜腻粘牙）、或仅穿 1~2 颗过于单薄、或纯甜无酸（甜度>=85% 且 酸度<=12% 齁喉发腻），必须直接点名具体数字并扣分。\n" +
      "   - 只有总颗数得宜（4~7颗）、酸甜解腻或奶果交融、糖壳厚度落于玻璃脆壳黄金区间（35~72%）、撒料点缀恰到好处时，才可给出 85~96 分。\n" +
      "2. 定量精准：在 craftAudit（挂糖与配比定量诊断）中必须直接引用具体数字（如「共串 5 颗」「经典透明冰糖厚度 56%、透明度 80%」「撒料：炒白芝麻、金桂花（密度 45%）」「甜74%/酸48%/奶香20%/清爽62%」）。\n" +
      "3. 严禁输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，格式如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "琉璃御串|锦绣招牌|酸甜可口|糖衣失衡|奇诡糖串|生化毒串 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"fruitMatch":0-100,"sugarCraft":0-100,"crispTexture":0-100,"tasteBalance":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "visual": "糖衣透亮度、果色层次与撒料点缀观感（40-80字）",\n' +
      '    "palate": "咬破脆壳瞬间的酥脆感、酸甜爆汁/奶香与余韵点评（50-95字）",\n' +
      '    "craftAudit": "硬核定量诊断：点名总颗数、逐类食材占比、糖衣厚度%与撒料密度%、六维酸甜平衡（70-130字）",\n' +
      '    "verdict": "具体可操作的调改建议：该调厚/薄糖衣几成、补什么解腻果或换哪种撒料（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次自尝基线，简述本次精修进步或退步原因（20-45字）；若无填空字符串"\n' +
      "}";

    var ingStr = t.ingredients.map(function (i) {
      return i.name + "×" + i.count + (i.isCustom ? "[自定]" : "") + (i.flavorDesc ? "（自定风味：" + i.flavorDesc + "）" : "");
    }).join("、");

    var customBlock = "";
    if (t.customFlags.length > 0) {
      customBlock =
        "\n【重点关注 · 玩家自定义特殊食材风味（务必按字面真实感官评判）】\n" +
        t.customFlags.map(function (cf) { return "- " + cf.name + "：" + cf.flavorDesc; }).join("\n") + "\n";
    }

    var prevBlock = "";
    if (prevRecord && prevRecord.result) {
      prevBlock =
        "\n【前次自尝对比基线】\n" +
        "- 上一次总分：" + prevRecord.result.totalScore + " 分（" + prevRecord.result.grade + "）\n" +
        "- 上一次总评：" + (prevRecord.result.headline || "") + "\n" +
        "- 上一次诊断：" + (prevRecord.result.tastingNotes && prevRecord.result.tastingNotes.craftAudit || "") + "\n" +
        "请对比本次改动，在 deltaNote 中简评精进或退步之处。\n";
    }

    var f = t.flavor6D;
    var userPrompt =
      "请对以下锦绣糖坊实时定量数据进行专业品鉴并严格按 JSON 输出：\n\n" +
      "【款式与选果定量】\n" +
      "- 款式：" + t.styleName + "；总颗数：" + t.totalCount + " 颗（鲜果" + t.catCounts.fruit + "/奶皮" + t.catCounts.dairy + "/糯米" + t.catCounts.glutinous + "/坚果" + t.catCounts.dried_nut + "/创意" + t.catCounts.special + "/自定" + t.catCounts.custom + "）\n" +
      "- 食材明细：" + ingStr + "\n\n" +
      "【挂糖工艺与表面撒料定量】\n" +
      "- 糖衣：" + t.coating.name + "（状态：" + t.coating.stageLabel + "；糖壳厚度 " + t.coating.thicknessPct + "%、透亮度 " + t.coating.transparencyPct + "%）\n" +
      "- 表面撒料：" + (t.toppings.count > 0 ? (t.toppings.names.join("、") + "（撒料密度 " + t.toppings.densityPct + "%）") : "未撒任何表面点缀") + "\n\n" +
      "【六维严谨感官公式推算值】\n" +
      "- 甜度 " + f.sweetness + "% | 酸度 " + f.acidity + "% | 奶香 " + f.milky + "% | 果香 " + f.fruity + "% | 坚果 " + f.nutty + "% | 清爽 " + f.freshness + "%\n" +
      customBlock +
      prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 3. 3 级容错 JSON 抢救解析 ====================

  function mapScoreToGrade(score) {
    if (score >= 90) return "琉璃御串";
    if (score >= 80) return "锦绣招牌";
    if (score >= 65) return "酸甜可口";
    if (score >= 45) return "糖衣失衡";
    if (score >= 20) return "奇诡糖串";
    return "生化毒串";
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
      var rAudit = extractFieldByRegex(cleaned, "craftAudit");
      var rPalate = extractFieldByRegex(cleaned, "palate");
      if (isFinite(rScore) || rHead || rAudit || rPalate) {
        var sc = isFinite(rScore) ? clampInt(rScore, 0, 100, 68) : 68;
        obj = {
          totalScore: sc,
          grade: extractFieldByRegex(cleaned, "grade") || mapScoreToGrade(sc),
          headline: rHead || "晶莹糖壳初成，酸甜与厚薄尚可精修",
          dimensions: {
            fruitMatch: clampInt(extractNumberByRegex(cleaned, "fruitMatch"), 0, 100, sc),
            sugarCraft: clampInt(extractNumberByRegex(cleaned, "sugarCraft"), 0, 100, sc),
            crispTexture: clampInt(extractNumberByRegex(cleaned, "crispTexture"), 0, 100, sc),
            tasteBalance: clampInt(extractNumberByRegex(cleaned, "tasteBalance"), 0, 100, sc),
            creativity: clampInt(extractNumberByRegex(cleaned, "creativity"), 0, 100, sc)
          },
          tags: ["现场试串"],
          tastingNotes: {
            visual: extractFieldByRegex(cleaned, "visual") || "糖衣晶莹透亮，果色鲜明。",
            palate: rPalate || "外脆里嫩，酸甜层次分明。",
            craftAudit: rAudit || ("共串 " + (t ? t.totalCount : 0) + " 颗，糖壳厚度 " + (t ? t.coating.thicknessPct : 0) + "%。"),
            verdict: extractFieldByRegex(cleaned, "verdict") || "可按糖衣厚薄与撒料微调后再试。"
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
      headline: stripEmoji(obj.headline) || "玻璃脆壳声声脆，酸甜入心",
      dimensions: {
        fruitMatch: clampInt(dims.fruitMatch, 0, 100, totalScore),
        sugarCraft: clampInt(dims.sugarCraft, 0, 100, totalScore),
        crispTexture: clampInt(dims.crispTexture, 0, 100, totalScore),
        tasteBalance: clampInt(dims.tasteBalance, 0, 100, totalScore),
        creativity: clampInt(dims.creativity, 0, 100, totalScore)
      },
      tags: tags,
      tastingNotes: {
        visual: stripEmoji(notes.visual) || "糖壳澄澈，果色欲滴。",
        palate: stripEmoji(notes.palate) || "咬破脆壳瞬间酸甜爆汁。",
        craftAudit: stripEmoji(notes.craftAudit) || "颗数与糖壳厚度稳妥。",
        verdict: stripEmoji(notes.verdict) || "可再撒少许炒白芝麻或金桂提香。"
      },
      deltaNote: stripEmoji(obj.deltaNote || "")
    };
  }

  // ==================== 4. 空签拦截 & 本地定量兜底 ====================

  function buildEmptyStickEvaluation(t) {
    return {
      source: "local_guard",
      totalScore: 4,
      grade: "空签舐甜",
      headline: "手执一根光秃秃的竹签，未见半颗鲜果与糖花",
      dimensions: { fruitMatch: 0, sugarCraft: 0, crispTexture: 0, tasteBalance: 0, creativity: 10 },
      tags: ["空签试味", "尚未穿果"],
      tastingNotes: {
        visual: "目前仅有一根素竹签（" + t.styleName + "），串果 0 颗。",
        palate: "舔了一口空气，既无脆壳咔嚓声，亦无酸甜果汁。",
        craftAudit: "总颗数 0 颗，糖壳厚度 " + t.coating.thicknessPct + "%。",
        verdict: "请先前往「02 食材」串上 4~6 颗心仪鲜果或奶皮子，淋糖撒料后再来点「自尝」。"
      },
      deltaNote: ""
    };
  }

  function buildLocalFallbackEvaluation(t, reason) {
    var score = 70;
    var tags = [];
    var issues = [];
    var strengths = [];
    var f = t.flavor6D;

    if (t.hasChaoticIngredients) {
      var bad = t.customFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      score -= 58;
      tags.push("生化毒串");
      issues.push("裹入极高冲击原料「" + bad + "」，咬破糖壳瞬间灾难性气味全面爆发");
    }

    if (t.totalCount <= 2) {
      score -= 10;
      tags.push("颗数单薄");
      issues.push("整串仅 " + t.totalCount + " 颗，略显单薄");
    } else if (t.totalCount >= 4 && t.totalCount <= 7) {
      score += 7;
      strengths.push("串果 " + t.totalCount + " 颗错落饱满");
    }

    if (!t.coating.hasSugarCoat) {
      score -= 18;
      tags.push("光杆无糖");
      issues.push("糖壳厚度仅 " + t.coating.thicknessPct + "%，尚未形成冰糖脆壳");
    } else if (t.coating.thicknessPct >= 82) {
      score -= 12;
      tags.push("糖壳过厚");
      issues.push("糖壳厚达 " + t.coating.thicknessPct + "%，咬感过硬且甜腻粘牙");
    } else if (t.coating.thicknessPct >= 35 && t.coating.thicknessPct <= 72) {
      score += 9;
      tags.push("玻璃脆壳");
      strengths.push(t.coating.name + "厚度 " + t.coating.thicknessPct + "% 轻薄咔嚓");
    }

    if (!t.hasChaoticIngredients) {
      if (f.sweetness >= 85 && f.acidity <= 12) {
        score -= 8;
        tags.push("偏甜齁喉");
        issues.push("甜度高达 " + f.sweetness + "% 而酸度仅 " + f.acidity + "%，尾调略腻");
      } else if (f.sweetness >= 45 && f.acidity >= 28) {
        score += 6;
        tags.push("酸甜解腻");
      }
    }

    if (t.toppings.count > 0 && t.toppings.densityPct >= 20) {
      score += 5;
      strengths.push("表面点缀" + t.toppings.names.join("、") + "（密度 " + t.toppings.densityPct + "%）增香提层次");
    }

    if (t.hasChaoticIngredients) score = Math.min(score, 18);
    score = clampInt(score, 4, 95, 68);
    var grade = mapScoreToGrade(score);
    if (tags.length === 0) tags.push(grade);

    return {
      source: "local_fallback",
      fallbackReason: reason || "未检测到宿主 AI 通道，已启用本地糖艺评鉴官初评",
      totalScore: score,
      grade: grade,
      headline: t.hasChaoticIngredients
        ? "糖壳虽亮，咬破瞬间却令人原地灵魂出窍"
        : (score >= 82 ? "冰糖脆壳咔嚓作响，酸甜奶果相得益彰" : "已具糖葫芦风韵，糖壳厚薄或酸甜尚可精修"),
      dimensions: {
        fruitMatch: clampInt(t.totalCount >= 4 ? 86 : 62, 5, 98, score),
        sugarCraft: clampInt(!t.coating.hasSugarCoat ? 24 : (t.coating.thicknessPct >= 82 ? 52 : 88), 5, 98, score),
        crispTexture: clampInt(t.coating.thicknessPct >= 35 && t.coating.thicknessPct <= 72 ? 90 : 58, 5, 98, score),
        tasteBalance: clampInt(t.hasChaoticIngredients ? 8 : score, 4, 98, score),
        creativity: clampInt(score + (t.hasUnusualFlavors ? 8 : 0), 10, 98, score)
      },
      tags: tags.slice(0, 4),
      tastingNotes: {
        visual: t.styleName + "串果 " + t.totalCount + " 颗，覆" + t.coating.name + "（厚度 " + t.coating.thicknessPct + "%、透亮 " + t.coating.transparencyPct + "%）" + (t.toppings.count > 0 ? "，缀" + t.toppings.names.join("、") : "") + "。",
        palate: t.hasChaoticIngredients
          ? "牙齿咬开糖衣的一刻，奇异自定原料直冲口腔，令人毕生难忘。"
          : ("六维公式呈甜" + f.sweetness + "%/酸" + f.acidity + "%/奶" + f.milky + "%/果" + f.fruity + "%/坚果" + f.nutty + "%/清爽" + f.freshness + "%。"),
        craftAudit: "定量统计：共串 " + t.totalCount + " 颗；" + t.coating.stageLabel + "（厚度 " + t.coating.thicknessPct + "%）；撒料密度 " + t.toppings.densityPct + "%。" + (issues.length > 0 ? "问题：" + issues.join("；") + "。" : "") + (strengths.length > 0 ? "亮点：" + strengths.join("；") + "。" : ""),
        verdict: t.hasChaoticIngredients
          ? "若非整蛊戏作，建议撤下刺鼻奇异食材，换用红山楂或草莓平衡甜度。"
          : (issues.length > 0 ? "建议优先精修：" + issues[0] + "，调妥后再点「自尝」。" : "火候与选果俱佳，可加少许海盐或金桂收尾封存！")
      },
      deltaNote: ""
    };
  }

  // ==================== 5. 零 Emoji 宣纸朱印《自尝品鉴笺》UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || typeof document === "undefined") return;
    sessionState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-tanghulu-somm-style";
    st.textContent =
      ".han-ths-overlay{position:fixed;inset:0;z-index:965;background:rgba(32,20,14,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
      ".han-ths-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-ths-card{width:100%;max-width:410px;max-height:88vh;background:linear-gradient(180deg,#FFFBF3 0%,#F5ECDE 100%);border:1.5px solid #CFA063;border-radius:18px;box-shadow:0 18px 46px rgba(24,12,6,0.44);color:#362419;display:flex;flex-direction:column;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',serif;}" +
      ".han-ths-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.32);background:rgba(248,239,224,0.92);}" +
      ".han-ths-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#362419;}" +
      ".han-ths-close{width:28px;height:28px;border-radius:50%;border:1px solid rgba(145,108,74,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-ths-body{flex:1;overflow-y:auto;padding:13px 14px 10px;display:flex;flex-direction:column;gap:11px;scrollbar-width:thin;}" +
      ".han-ths-hero{display:flex;gap:12px;align-items:center;background:rgba(255,253,248,0.86);border:1px solid rgba(204,162,102,0.38);border-radius:14px;padding:10px;}" +
      ".han-ths-thumb{width:64px;height:78px;border-radius:10px;object-fit:cover;border:1px solid rgba(204,162,102,0.45);background:#FCF7EE;flex:0 0 auto;}" +
      ".han-ths-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}" +
      ".han-ths-score-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;}" +
      ".han-ths-score-num{font-size:32px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-ths-score-max{font-size:12px;color:#866B58;font-weight:700;}" +
      ".han-ths-seal{padding:2px 8px;border-radius:6px;font-size:11px;font-weight:800;border:1.5px solid currentColor;}" +
      ".han-ths-delta{font-size:11px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-ths-delta.up{background:rgba(46,125,84,0.14);color:#266D49;}" +
      ".han-ths-delta.down{background:rgba(184,67,54,0.14);color:#A83328;}" +
      ".han-ths-headline{font-size:12.5px;font-weight:700;line-height:1.45;color:#3E2A1E;}" +
      ".han-ths-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-ths-tag{font-size:10.5px;padding:2px 7px;border-radius:999px;background:rgba(200,70,60,0.1);color:#A63B32;border:1px solid rgba(200,70,60,0.22);font-weight:700;}" +
      ".han-ths-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:rgba(255,253,248,0.72);border:1px solid rgba(204,162,102,0.28);border-radius:12px;padding:9px 11px;}" +
      ".han-ths-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-ths-dim-top{display:flex;justify-content:space-between;font-size:11px;color:#624839;font-weight:700;}" +
      ".han-ths-dim-bar{height:5px;border-radius:999px;background:rgba(145,108,74,0.16);overflow:hidden;}" +
      ".han-ths-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-ths-notes{display:flex;flex-direction:column;gap:8px;}" +
      ".han-ths-note{background:rgba(255,253,249,0.88);border:1px solid rgba(204,162,102,0.28);border-radius:11px;padding:8px 10px;}" +
      ".han-ths-note.audit{border-left:3.5px solid #C8463C;background:rgba(254,246,240,0.94);}" +
      ".han-ths-note.verdict{border-left:3.5px solid #CFA063;}" +
      ".han-ths-note-lbl{font-size:11px;font-weight:800;color:#9B3E31;margin-bottom:3px;}" +
      ".han-ths-note-txt{font-size:12px;line-height:1.58;color:#3B291E;}" +
      ".han-ths-meta-tip{font-size:10.5px;color:#826756;text-align:center;padding:2px 4px;}" +
      ".han-ths-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.3);background:rgba(248,239,224,0.95);}" +
      ".han-ths-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #CFA063;background:#FFFDF9;color:#5E4435;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-ths-btn.primary{background:#C8463C;border-color:#C8463C;color:#FFF;}" +
      ".han-ths-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-ths-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(207,160,99,0.3);border-top-color:#C8463C;animation:hanThsSpin .85s linear infinite;}" +
      "@keyframes hanThsSpin{to{transform:rotate(360deg);}}";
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
      ov.className = "han-ths-overlay";
      ov.id = "hanTanghuluSommelierModal";
      ov.innerHTML =
        '<div class="han-ths-card" role="dialog" aria-modal="true" aria-label="自尝品鉴笺">' +
          '<div class="han-ths-head">' +
            '<div class="han-ths-title">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C8463C" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
                '<line x1="12" y1="2" x2="12" y2="22"></line><circle cx="12" cy="7" r="3"></circle><circle cx="12" cy="13.5" r="3"></circle>' +
              '</svg>' +
              '<span>锦绣糖坊 · 自尝品鉴笺</span>' +
            '</div>' +
            '<button type="button" class="han-ths-close" id="hanThsCloseBtn" aria-label="关闭">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
            '</button>' +
          '</div>' +
          '<div class="han-ths-body" id="hanThsBody"></div>' +
          '<div class="han-ths-foot" id="hanThsFoot"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      ov.querySelector("#hanThsCloseBtn").addEventListener("click", closeModal);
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
    var body = modal.querySelector("#hanThsBody");
    var foot = modal.querySelector("#hanThsFoot");
    body.innerHTML =
      '<div class="han-ths-loading">' +
        '<div class="han-ths-spinner"></div>' +
        '<div style="font-size:13.5px;font-weight:800;color:#3E2A1E;">糖艺评鉴官正在观糖色、咬脆壳、细品酸甜…</div>' +
        '<div style="font-size:11.5px;color:#826756;line-height:1.6;">' +
          '已采集：串果 ' + t.totalCount + ' 颗 · ' + escHtml(t.coating.name) + '（厚 ' + t.coating.thicknessPct + '%）· 撒料密度 ' + t.toppings.densityPct + '%' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-ths-btn" id="hanThsCancelBtn">稍后再看</button>';
    foot.querySelector("#hanThsCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function renderResultState(res, t, previewUrl, ctx, prevDelta) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanThsBody");
    var foot = modal.querySelector("#hanThsFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      deltaBadge = '<span class="han-ths-delta ' + (prevDelta > 0 ? "up" : "down") + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "选果搭配", val: res.dimensions.fruitMatch },
      { lbl: "挂糖火候", val: res.dimensions.sugarCraft },
      { lbl: "脆壳口感", val: res.dimensions.crispTexture },
      { lbl: "酸甜平衡", val: res.dimensions.tasteBalance },
      { lbl: "造型巧思", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var c = getScoreColor(d.val);
      return (
        '<div class="han-ths-dim-item">' +
          '<div class="han-ths-dim-top"><span>' + d.lbl + '</span><span style="color:' + c + ';">' + d.val + '</span></div>' +
          '<div class="han-ths-dim-bar"><div class="han-ths-dim-fill" style="width:' + d.val + '%;background:' + c + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-ths-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = res.source === "local_fallback"
      ? '<div class="han-ths-meta-tip">' + escHtml(res.fallbackReason || "离线定量初评") + '</div>'
      : (res.source === "ai"
        ? '<div class="han-ths-meta-tip">' + (res.usedVision ? "视觉实拍 + 糖艺配比双轨品鉴" : "糖艺与选果全维度定量品鉴") + ' · ' + t.totalCount + ' 颗 · 糖厚 ' + t.coating.thicknessPct + '%</div>'
        : '');

    body.innerHTML =
      '<div class="han-ths-hero">' +
        (previewUrl ? '<img class="han-ths-thumb" src="' + previewUrl + '" alt="当前糖葫芦" />' : '') +
        '<div class="han-ths-score-col">' +
          '<div class="han-ths-score-row">' +
            '<span class="han-ths-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-ths-score-max">/ 100</span>' +
            '<span class="han-ths-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-ths-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-ths-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-ths-dims">' + dimHtml + '</div>' +
      '<div class="han-ths-notes">' +
        '<div class="han-ths-note"><div class="han-ths-note-lbl">糖色与观感</div><div class="han-ths-note-txt">' + escHtml(res.tastingNotes.visual) + '</div></div>' +
        '<div class="han-ths-note"><div class="han-ths-note-lbl">脆壳与酸甜层次</div><div class="han-ths-note-txt">' + escHtml(res.tastingNotes.palate) + '</div></div>' +
        '<div class="han-ths-note audit"><div class="han-ths-note-lbl">挂糖、选果与撒料定量诊断</div><div class="han-ths-note-txt">' + escHtml(res.tastingNotes.craftAudit) + '</div></div>' +
        '<div class="han-ths-note verdict"><div class="han-ths-note-lbl">评鉴官精修建议</div><div class="han-ths-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-ths-note"><div class="han-ths-note-lbl">较前次调改对比</div><div class="han-ths-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-ths-btn" id="hanThsCopyBtn">复制评语</button>' +
      '<button type="button" class="han-ths-btn" id="hanThsRetasteBtn">重尝一次</button>' +
      '<button type="button" class="han-ths-btn primary" id="hanThsDoneBtn">继续精修</button>';

    foot.querySelector("#hanThsDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanThsRetasteBtn").addEventListener("click", function () {
      openAndTaste(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanThsCopyBtn").addEventListener("click", function () {
      var txt = [
        "【锦绣糖坊 · 自尝品鉴笺】总分：" + res.totalScore + " / 100（" + res.grade + "）",
        "总评：" + res.headline,
        "定量诊断：" + res.tastingNotes.craftAudit,
        "精修建议：" + res.tastingNotes.verdict
      ].join("\n");
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制糖艺品鉴手记");
        }).catch(function () {});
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
      try { ctx.sfx.playPop(640); } catch (_) {}
    }

    if (telemetry.totalCount === 0) {
      var emptyRes = buildEmptyStickEvaluation(telemetry);
      renderResultState(emptyRes, telemetry, previewUrl, ctx, 0);
      return emptyRes;
    }

    var fp = computeTanghuluFingerprint(telemetry);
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
          "WORKSHOP_TANGHULU_SOMMELIER_REQUEST",
          "WORKSHOP_TANGHULU_SOMMELIER_RESPONSE",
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
          finalResult = buildLocalFallbackEvaluation(telemetry, "AI 返回格式异常，已切换本地糖艺评鉴官兜底");
        }
      } catch (err) {
        if (myReqId !== sessionState.inFlightId) return null;
        finalResult = buildLocalFallbackEvaluation(
          telemetry,
          "AI 品鉴暂不可用（" + String(err && err.message ? err.message : "连接超时") + "），已切换本地定量初评"
        );
      }
    } else {
      finalResult = buildLocalFallbackEvaluation(telemetry, "未检测到宿主 AI 通道，已启用本地糖艺评鉴官初评");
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

  global.HanTanghuluSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeTanghuluFingerprint: computeTanghuluFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildEmptyStickEvaluation: buildEmptyStickEvaluation,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

