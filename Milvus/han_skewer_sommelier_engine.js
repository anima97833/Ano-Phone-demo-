/**
 * Milvus/han_skewer_sommelier_engine.js
 * 「东汉工坊 · 烤串工坊（烤串.html）：『自尝』AI 首席炙烤评鉴官引擎」
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，手绘极简 SVG）：
 * 1. 全维度烤串定量遥测采集（签具、总块数与荤素分类、逐块刷酱覆盖率与均匀度、六维调料配比、炭火生熟/焦痕/油润度、六维综合滋味快照、创意食材与自定酱汁奇异风味穿透）
 * 2. 烟火炙坊 · 首席炙烤评鉴官反讨好（Anti-Sycophancy）Prompt + 3 级截断 JSON 抢救解析
 * 3. 工艺指纹缓存 + 调改前后分差对比（Delta 机制）+ 并发互斥锁 + 空签零 Token 拦截
 * 4. 宣纸朱印《烟火炙坊 · 自尝品鉴笺》弹窗 UI + 离线定量规则兜底评分
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var TOXIC_OR_CHAOTIC_RE = /氨水|洗洁精|洁厕|漂白|消毒|农药|汽油|机油|酒精棉|臭袜|鲱鱼|屎|尿|泥巴|土腥|铁锈|墨水|肥皂|牙膏|醋精|生蒜|芥末|腐烂|发霉|馊|恶臭|刺鼻|烧喉|有毒|剧毒|化学|辣椒精|风油精|花露水/i;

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
    return global.HanSkewerCustomEngine || null;
  }

  // ==================== 1. 全维度烤串定量遥测采集 ====================

  function buildQuantitativeTelemetry(ctx) {
    var state = (ctx && ctx.state) || {};
    var sk = (ctx && typeof ctx.getActiveSkewer === "function") ? ctx.getActiveSkewer() : ((state.skewers && state.skewers[0]) || {});
    var ings = Array.isArray(sk.ingredients) ? sk.ingredients : [];
    var catalog = (ctx && Array.isArray(ctx.INGREDIENT_CATALOG)) ? ctx.INGREDIENT_CATALOG : [];
    var ce = getCustomEngine();

    var stickName = (sk.stick && sk.stick.name) || "传统竹签";
    var customFlags = [];

    // 1) 食材统计与荤素结构
    var ingMap = {};
    var catCounts = { meat: 0, seafood: 0, veg: 0, tofu_staple: 0, creative: 0, custom: 0 };
    var hasRawRiskCategory = false;

    // 2) 逐块刷酱覆盖率与均匀度
    var saucedCount = 0;
    var sauceLevelSum = 0;
    var minSauceLv = 1;
    var maxSauceLv = 0;
    var sauceSet = {};

    // 3) 逐块熟度/焦痕/油润度均值
    var roastSum = 0, charSum = 0, oilSum = 0;

    ings.forEach(function (it) {
      if (!it) return;
      var tpl = catalog.find(function (x) { return x.id === (it.ingredientId || it.typeId); });
      var af = (it.assetId && ce && typeof ce.getAssetFlavor === "function") ? ce.getAssetFlavor(it.assetId) : null;
      var cat = it.assetId ? "custom" : ((tpl && tpl.category) || it.category || "meat");
      if (catCounts[cat] !== undefined) catCounts[cat] += 1;
      if (cat === "meat" || cat === "seafood") hasRawRiskCategory = true;

      var name = (af && af.name) || it.name || (tpl && tpl.name) || "食材";
      var flavorDesc = af && af.flavorDesc ? String(af.flavorDesc).trim() : "";
      if (!ingMap[name]) {
        ingMap[name] = { name: name, count: 0, category: cat, isCustom: Boolean(it.assetId), flavorDesc: flavorDesc };
      }
      ingMap[name].count += 1;
      if (flavorDesc) {
        if (!customFlags.some(function (f) { return f.kind === "创意食材" && f.name === name; })) {
          customFlags.push({
            kind: "创意食材",
            name: name,
            flavorDesc: flavorDesc,
            chaotic: TOXIC_OR_CHAOTIC_RE.test(name + " " + flavorDesc)
          });
        }
      }

      var app = it.appearance || {};
      var sl = Math.max(0, Math.min(1, Number(app.sauceLevel) || 0));
      if (sl > 0.08) {
        saucedCount += 1;
        var sid = app.sauceId || state.activeSauceId || "secret_bbq";
        var sObj = (ctx && typeof ctx.findSauceById === "function") ? ctx.findSauceById(sid) : null;
        var sName = (sObj && sObj.name) || sid;
        sauceSet[sid] = { id: sid, name: sName, isCustom: Boolean(sObj && sObj.isCustom), flavorDesc: (sObj && sObj.flavorDesc) || "" };
      }
      sauceLevelSum += sl;
      if (sl < minSauceLv) minSauceLv = sl;
      if (sl > maxSauceLv) maxSauceLv = sl;

      roastSum += Math.max(0, Math.min(1, Number(app.roastLevel) || 0));
      charSum += Math.max(0, Math.min(1, Number(app.charLevel) || 0));
      oilSum += Math.max(0, Math.min(1, Number(app.oilLevel) || 0));
    });

    var totalCount = ings.length;
    var rc = state.roastCtrl || {};
    var avgRoastPct = totalCount > 0
      ? clampInt(Math.max(Number(rc.roastLevel) || 0, (roastSum / totalCount) * 100), 0, 100, 0)
      : clampInt(rc.roastLevel, 0, 100, 0);
    var avgCharPct = totalCount > 0
      ? clampInt(Math.max(Number(rc.charLevel) || 0, (charSum / totalCount) * 100), 0, 100, 0)
      : clampInt(rc.charLevel, 0, 100, 0);
    var avgOilPct = totalCount > 0
      ? clampInt(Math.max(Number(rc.oilLevel) || 0, (oilSum / totalCount) * 100), 0, 100, 0)
      : clampInt(rc.oilLevel, 0, 100, 0);

    var sauceCoveragePct = totalCount > 0 ? Math.round((saucedCount / totalCount) * 100) : 0;
    var avgSaucePct = totalCount > 0 ? Math.round((sauceLevelSum / totalCount) * 100) : 0;
    var sauceSpreadDiff = totalCount > 1 ? Math.round((maxSauceLv - minSauceLv) * 100) : 0;

    var usedSauces = Object.keys(sauceSet).map(function (k) {
      var s = sauceSet[k];
      if (s.isCustom && (s.flavorDesc || TOXIC_OR_CHAOTIC_RE.test(s.name))) {
        customFlags.push({
          kind: "自定酱汁",
          name: s.name,
          flavorDesc: s.flavorDesc || "自定酱汁",
          chaotic: TOXIC_OR_CHAOTIC_RE.test(s.name + " " + s.flavorDesc)
        });
      }
      return s;
    });

    var r = state.recipe || {};
    var spices = {
      cumin: clampInt(r.cumin, 0, 100, 0),
      chili: clampInt(r.chili, 0, 100, 0),
      garlic: clampInt(r.garlic, 0, 100, 0),
      sesame: clampInt(r.sesame, 0, 100, 0),
      sweet: clampInt(r.sweet, 0, 100, 0),
      scallion: clampInt(r.scallion, 0, 100, 0)
    };

    var taste6D = { sour: 0, sweet: 0, bitter: 0, spicy: 0, salty: 0, umami: 0 };
    if (ctx && typeof ctx.computeCombinedTasteProfile === "function") {
      try {
        var tp = ctx.computeCombinedTasteProfile();
        if (tp) taste6D = Object.assign(taste6D, tp);
      } catch (_) {}
    }

    var isRawRisk = hasRawRiskCategory && avgRoastPct < 22;
    var isBurntRisk = avgRoastPct >= 88 || avgCharPct >= 88;
    var fireStageLabel = "生鲜未烤";
    if (avgRoastPct >= 88) fireStageLabel = "炭化焦黑（烤糊发苦）";
    else if (avgRoastPct >= 75) fireStageLabel = "重焦脆壳";
    else if (avgRoastPct >= 45) fireStageLabel = "外焦里嫩（黄金火候）";
    else if (avgRoastPct >= 22) fireStageLabel = "半熟初炙（火候偏嫩）";

    return {
      stepIndex: Number(state.step) || 0,
      stickName: stickName,
      totalCount: totalCount,
      ingredients: Object.keys(ingMap).map(function (k) { return ingMap[k]; }),
      catCounts: catCounts,
      sauce: {
        saucedCount: saucedCount,
        coveragePct: sauceCoveragePct,
        avgLevelPct: avgSaucePct,
        spreadDiffPct: sauceSpreadDiff,
        uneven: sauceSpreadDiff >= 50,
        usedSauces: usedSauces
      },
      spices: spices,
      fire: {
        roastPct: avgRoastPct,
        charPct: avgCharPct,
        oilPct: avgOilPct,
        stageLabel: fireStageLabel,
        isRawRisk: isRawRisk,
        isBurntRisk: isBurntRisk
      },
      taste6D: taste6D,
      customFlags: customFlags,
      hasUnusualFlavors: customFlags.length > 0,
      hasChaoticIngredients: customFlags.some(function (x) { return x.chaotic; })
    };
  }

  function computeSkewerFingerprint(t) {
    if (!t) return "";
    return [
      t.stickName,
      t.totalCount,
      t.ingredients.map(function (i) { return i.name + ":" + i.count; }).join(","),
      Math.round(t.sauce.coveragePct / 5),
      Math.round(t.sauce.avgLevelPct / 5),
      t.sauce.usedSauces.map(function (s) { return s.id; }).join(","),
      Math.round(t.spices.cumin / 5),
      Math.round(t.spices.chili / 5),
      Math.round(t.spices.garlic / 5),
      Math.round(t.spices.sesame / 5),
      Math.round(t.spices.sweet / 5),
      Math.round(t.fire.roastPct / 5),
      Math.round(t.fire.charPct / 5),
      Math.round(t.fire.oilPct / 5)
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
      octx.fillStyle = "#F6EFE4";
      octx.fillRect(0, 0, targetW, targetH);
      octx.drawImage(canvas, 0, 0, targetW, targetH);
      return off.toDataURL("image/jpeg", 0.78);
    } catch (_) {
      return "";
    }
  }

  // ==================== 2. 首席炙烤评鉴官反讨好 Prompt ====================

  function buildSommelierPrompts(t, prevRecord) {
    var sysPrompt =
      "你是「烟火炙坊 · 首席炙烤评鉴官」，兼具资深炭火烧烤主理人火候眼光与美食评论家毒舌犀利，受邀对眼前烤串进行匿名、客观、硬核定量的【自尝专业品鉴与百分制打分】。\n" +
      "【评鉴铁律（必须严格遵守）】\n" +
      "1. 严禁无脑吹捧与讨好！\n" +
      "   - 若创意食材或自定酱汁中出现刺鼻、不可食用、生化猎奇风味（如氨水、洗洁精、臭袜子、生蒜芥末堆叠、泥土等），必须实事求是重扣分（总分压在 0~28 分，评级为「暗黑奇串」或「生化炭块」），详写咬下瞬间的惊悚冲击，绝不强行夸赞！\n" +
      "   - 若含肉类/海鲜且熟度 <22%：必须严厉扣火候分并直言「肉芯尚生带腥，当心吃坏肚子」；若熟度 >=88%：必须扣分点名「烤成黑炭焦苦发涩」。\n" +
      "   - 若全串仅 1~2 块过于寒酸、或刷酱覆盖率 <40% / 厚薄不均、或调料全为 0 宛如白水煮肉、或所有调料拉满成咸辣盐罐，必须直接点名具体数字并扣分。\n" +
      "   - 只有块数饱满（4~7块）、荤素解腻得当、刷酱均匀、孜然辣蒜比例协调、熟度落于黄金区间（45~78%）油润焦香时，才可给出 85~96 分。\n" +
      "2. 定量精准：在 craftAudit（配比与火候定量诊断）中必须直接引用具体数字（如「共串 5 块（肉3/蔬2）」「刷酱覆盖率 80%、均值 82%」「孜然 60%、辣椒 45%、蒜蓉 30%」「熟度 62%、焦痕 48%、油润 70%」「六维酸甜苦辣咸鲜数值」）。\n" +
      "3. 严禁输出任何 Emoji 表情符号。\n" +
      "4. 必须且仅返回一个合法 JSON 对象，格式如下：\n" +
      "{\n" +
      '  "totalScore": 0到100整数,\n' +
      '  "grade": "炭火绝品|夜市招牌|尚可撸串|火候欠佳|暗黑奇串|生化炭块 六选一",\n' +
      '  "headline": "12-26字精炼总评金句",\n' +
      '  "dimensions": {"ingredients":0-100,"seasoning":0-100,"fireCraft":0-100,"tasteBalance":0-100,"creativity":0-100},\n' +
      '  "tags": ["2-4字标签1","标签2","标签3"],\n' +
      '  "tastingNotes": {\n' +
      '    "aroma": "炭火烟香、孜然蒜蓉与酱汁扑鼻香气点评（40-80字）",\n' +
      '    "palate": "咬下口感（外焦里嫩/生腥/焦苦/油润度）与酸甜苦辣咸鲜层次（50-95字）",\n' +
      '    "craftAudit": "硬核定量诊断：点名总块数与荤素、刷酱覆盖率与浓度%、调料%、熟度焦痕油润度%（70-130字）",\n' +
      '    "verdict": "具体可操作的调改建议：该增减什么食材、补刷多少酱或调整几成火候（45-90字）"\n' +
      "  },\n" +
      '  "deltaNote": "若有前次自尝基线，简述本次调改进步或退步原因（20-45字）；若无填空字符串"\n' +
      "}";

    var ingStr = t.ingredients.map(function (i) {
      return i.name + "×" + i.count + (i.isCustom ? "[创意上传]" : "") + (i.flavorDesc ? "（自定风味：" + i.flavorDesc + "）" : "");
    }).join("、");

    var sauceStr = t.sauce.usedSauces.length > 0
      ? t.sauce.usedSauces.map(function (s) { return s.name + (s.flavorDesc ? "（自定风味：" + s.flavorDesc + "）" : ""); }).join("、")
      : "未刷任何酱汁";

    var customBlock = "";
    if (t.customFlags.length > 0) {
      customBlock =
        "\n【重点关注 · 玩家自定义特殊食材/酱汁风味（务必按字面真实感官评判）】\n" +
        t.customFlags.map(function (cf) { return "- [" + cf.kind + "] " + cf.name + "：" + cf.flavorDesc; }).join("\n") + "\n";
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

    var sp = t.spices;
    var tp = t.taste6D;
    var userPrompt =
      "请对以下烤串工坊实时定量数据进行专业品鉴并严格按 JSON 输出：\n\n" +
      "【签具与串配定量】\n" +
      "- 签具：" + t.stickName + "；总块数：" + t.totalCount + " 块（肉" + t.catCounts.meat + "/海鲜" + t.catCounts.seafood + "/蔬菌" + t.catCounts.veg + "/豆面" + t.catCounts.tofu_staple + "/果甜" + t.catCounts.creative + "/创意" + t.catCounts.custom + "）\n" +
      "- 食材明细：" + ingStr + "\n\n" +
      "【刷酱与调料配比定量】\n" +
      "- 刷酱：覆盖率 " + t.sauce.coveragePct + "%（" + t.sauce.saucedCount + "/" + t.totalCount + "块有酱），平均刷酱浓度 " + t.sauce.avgLevelPct + "%" + (t.sauce.uneven ? " [注意：单块间刷酱厚薄差异达 " + t.sauce.spreadDiffPct + "%]" : "") + "\n" +
      "- 所用酱汁：" + sauceStr + "\n" +
      "- 烧烤调料：孜然 " + sp.cumin + "% | 辣椒面 " + sp.chili + "% | 金蒜蓉 " + sp.garlic + "% | 白芝麻 " + sp.sesame + "% | 蜜汁甜 " + sp.sweet + "% | 香葱花 " + sp.scallion + "%\n\n" +
      "【炭火火候与六维综合滋味】\n" +
      "- 火候：" + t.fire.stageLabel + "（熟度 " + t.fire.roastPct + "%、焦痕 " + t.fire.charPct + "%、油润度 " + t.fire.oilPct + "%）" +
      (t.fire.isRawRisk ? " [严重警告：含生肉/海鲜且熟度不足 22%，尚未烤熟！]" : "") +
      (t.fire.isBurntRisk ? " [警告：烤制过度碳化发苦！]" : "") + "\n" +
      "- 六维综合滋味：酸 " + tp.sour + "% | 甜 " + tp.sweet + "% | 苦 " + tp.bitter + "% | 辣 " + tp.spicy + "% | 咸 " + tp.salty + "% | 鲜 " + tp.umami + "%\n" +
      customBlock +
      prevBlock;

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  // ==================== 3. 3 级容错 JSON 抢救解析 ====================

  function mapScoreToGrade(score) {
    if (score >= 90) return "炭火绝品";
    if (score >= 80) return "夜市招牌";
    if (score >= 65) return "尚可撸串";
    if (score >= 45) return "火候欠佳";
    if (score >= 20) return "暗黑奇串";
    return "生化炭块";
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
          headline: rHead || "烟火气初成，火候与调味尚可再修",
          dimensions: {
            ingredients: clampInt(extractNumberByRegex(cleaned, "ingredients"), 0, 100, sc),
            seasoning: clampInt(extractNumberByRegex(cleaned, "seasoning"), 0, 100, sc),
            fireCraft: clampInt(extractNumberByRegex(cleaned, "fireCraft"), 0, 100, sc),
            tasteBalance: clampInt(extractNumberByRegex(cleaned, "tasteBalance"), 0, 100, sc),
            creativity: clampInt(extractNumberByRegex(cleaned, "creativity"), 0, 100, sc)
          },
          tags: ["现场试串"],
          tastingNotes: {
            aroma: extractFieldByRegex(cleaned, "aroma") || "炭火焦香与香料气息交织。",
            palate: rPalate || "入口口感与熟度、油润度直接相关。",
            craftAudit: rAudit || ("共串 " + (t ? t.totalCount : 0) + " 块，熟度 " + (t ? t.fire.roastPct : 0) + "%，刷酱覆盖 " + (t ? t.sauce.coveragePct : 0) + "%。"),
            verdict: extractFieldByRegex(cleaned, "verdict") || "可按火候与刷酱比例继续微调。"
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
      headline: stripEmoji(obj.headline) || "烟火焦香自有章法",
      dimensions: {
        ingredients: clampInt(dims.ingredients, 0, 100, totalScore),
        seasoning: clampInt(dims.seasoning, 0, 100, totalScore),
        fireCraft: clampInt(dims.fireCraft, 0, 100, totalScore),
        tasteBalance: clampInt(dims.tasteBalance, 0, 100, totalScore),
        creativity: clampInt(dims.creativity, 0, 100, totalScore)
      },
      tags: tags,
      tastingNotes: {
        aroma: stripEmoji(notes.aroma) || "炭火焦香自然。",
        palate: stripEmoji(notes.palate) || "入口油润饱满。",
        craftAudit: stripEmoji(notes.craftAudit) || "配比与火候稳妥。",
        verdict: stripEmoji(notes.verdict) || "可按个人口味再添少许孜然或白芝麻。"
      },
      deltaNote: stripEmoji(obj.deltaNote || "")
    };
  }

  // ==================== 4. 空签拦截 & 本地定量规则兜底 ====================

  function buildEmptySkewerEvaluation(t) {
    return {
      source: "local_guard",
      totalScore: 4,
      grade: "空签嚼竹",
      headline: "举起一根光秃秃的" + t.stickName + "，嚼出了淡淡木屑味",
      dimensions: { ingredients: 0, seasoning: 0, fireCraft: 0, tasteBalance: 0, creativity: 10 },
      tags: ["空签试味", "尚未穿串"],
      tastingNotes: {
        aroma: "唯有烤热后的淡淡竹木气，未闻半点肉香与孜然。",
        palate: "咬了一口空气，口感极脆（差点咬断竹签）。",
        craftAudit: "当前穿串 0 块，刷酱 0%，火候 " + t.fire.roastPct + "%。评鉴官无从下口。",
        verdict: "请先前往「02 挑食材」串上 4~6 块心仪食材，刷酱烤制后再来点「自尝」。"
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
      var bad = t.customFlags.filter(function (x) { return x.chaotic; }).map(function (x) { return x.name; }).join("、");
      score -= 58;
      tags.push("生化炭块");
      issues.push("检出极高冲击原料「" + bad + "」，刺鼻怪味彻底击穿味蕾");
    }

    if (t.totalCount <= 2) {
      score -= 10;
      tags.push("串量偏薄");
      issues.push("整串仅 " + t.totalCount + " 块食材，分量过于寒酸");
    } else if (t.totalCount >= 4 && t.totalCount <= 7) {
      score += 6;
      strengths.push("共串 " + t.totalCount + " 块分量饱满");
    }

    if (t.catCounts.meat + t.catCounts.seafood > 0 && t.catCounts.veg + t.catCounts.creative > 0) {
      score += 5;
      tags.push("荤素解腻");
      strengths.push("荤素搭配层次丰富");
    }

    if (t.fire.isRawRisk) {
      score -= 24;
      tags.push("生肉预警");
      issues.push("熟度仅 " + t.fire.roastPct + "%，肉类/海鲜尚未烤熟切勿入口");
    } else if (t.fire.isBurntRisk) {
      score -= 18;
      tags.push("烤焦发苦");
      issues.push("熟度达 " + t.fire.roastPct + "%、焦痕 " + t.fire.charPct + "%，碳化发苦严重");
    } else if (t.fire.roastPct >= 45 && t.fire.roastPct <= 78) {
      score += 9;
      tags.push("黄金火候");
      strengths.push("熟度 " + t.fire.roastPct + "% 外焦里嫩");
    }

    if (t.sauce.coveragePct === 0) {
      score -= 8;
      issues.push("尚未刷酱（覆盖率 0%），表面偏干缺乏挂汁");
    } else if (t.sauce.uneven) {
      score -= 5;
      issues.push("单块刷酱厚薄差达 " + t.sauce.spreadDiffPct + "%，入味不均");
    } else if (t.sauce.coveragePct >= 75) {
      score += 5;
      strengths.push("刷酱覆盖 " + t.sauce.coveragePct + "% 均匀油润");
    }

    var totalSpice = t.spices.cumin + t.spices.chili + t.spices.garlic + t.spices.sesame + t.spices.sweet;
    if (totalSpice === 0) {
      score -= 6;
      issues.push("未撒任何烧烤调料，风味略显单薄");
    } else if (totalSpice >= 80 && totalSpice <= 340) {
      score += 5;
    } else if (totalSpice > 420) {
      score -= 8;
      tags.push("重口盐罐");
      issues.push("多项调料拉满过度，压盖食材本鲜");
    }

    if (t.hasChaoticIngredients) score = Math.min(score, 18);
    score = clampInt(score, 4, 95, 68);
    var grade = mapScoreToGrade(score);
    if (tags.length === 0) tags.push(grade);

    var tp = t.taste6D;
    return {
      source: "local_fallback",
      fallbackReason: reason || "未检测到宿主 AI 通道，已启用本地炙烤评鉴官初评",
      totalScore: score,
      grade: grade,
      headline: t.hasChaoticIngredients
        ? "此串气味骇人，刚离炭炉便令食客退避三舍"
        : (t.fire.isRawRisk ? "肉芯尚生切莫急着下口，请回炉多炙片刻" : (score >= 82 ? "炭火焦香油润入味，夜市招牌水准" : "已有烧烤雏形，火候或刷酱尚可精修")),
      dimensions: {
        ingredients: clampInt(t.totalCount >= 4 ? 86 : 62, 5, 98, score),
        seasoning: clampInt(t.sauce.coveragePct >= 70 && totalSpice > 40 ? 85 : 58, 4, 98, score),
        fireCraft: clampInt(t.fire.isRawRisk ? 20 : (t.fire.isBurntRisk ? 35 : (t.fire.roastPct >= 45 ? 88 : 60)), 5, 98, score),
        tasteBalance: clampInt(t.hasChaoticIngredients ? 8 : score, 4, 98, score),
        creativity: clampInt(score + (t.hasUnusualFlavors ? 8 : 0), 10, 98, score)
      },
      tags: tags.slice(0, 4),
      tastingNotes: {
        aroma: t.hasChaoticIngredients ? "炭火一逼，奇异刺鼻气息直冲天灵。" : ("孜然 " + t.spices.cumin + "%、蒜蓉 " + t.spices.garlic + "% 混着" + t.fire.stageLabel + "的炭烟香气扑鼻而来。"),
        palate: t.hasChaoticIngredients
          ? "入口瞬间怪味全面引爆，喉间久久难以散去。"
          : ("六维综合呈酸" + tp.sour + "%/甜" + tp.sweet + "%/苦" + tp.bitter + "%/辣" + tp.spicy + "%/咸" + tp.salty + "%/鲜" + tp.umami + "%，油润度 " + t.fire.oilPct + "%。"),
        craftAudit: "定量统计：共串 " + t.totalCount + " 块；刷酱覆盖 " + t.sauce.coveragePct + "%（均浓 " + t.sauce.avgLevelPct + "%）；熟度 " + t.fire.roastPct + "%、焦痕 " + t.fire.charPct + "%。" + (issues.length > 0 ? "问题：" + issues.join("；") + "。" : "") + (strengths.length > 0 ? "亮点：" + strengths.join("；") + "。" : ""),
        verdict: t.hasChaoticIngredients
          ? "若非整蛊戏作，建议剔除刺鼻奇异原料重新穿制。"
          : (issues.length > 0 ? "优先改进：" + issues[0] + "，调好后再点「自尝」查验提分。" : "火候与调味已相当到位，可直接封存出炉！")
      },
      deltaNote: ""
    };
  }

  // ==================== 5. 零 Emoji 宣纸朱印《自尝品鉴笺》UI ====================

  function injectStyles() {
    if (sessionState.styleInjected || typeof document === "undefined") return;
    sessionState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-skewer-somm-style";
    st.textContent =
      ".han-sks-overlay{position:fixed;inset:0;z-index:965;background:rgba(32,20,14,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .2s ease;}" +
      ".han-sks-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-sks-card{width:100%;max-width:410px;max-height:88vh;background:linear-gradient(180deg,#FFFBF3 0%,#F5ECDE 100%);border:1.5px solid #CFA063;border-radius:18px;box-shadow:0 18px 46px rgba(24,12,6,0.44);color:#362419;display:flex;flex-direction:column;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',serif;}" +
      ".han-sks-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.32);background:rgba(248,239,224,0.92);}" +
      ".han-sks-title{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800;color:#362419;}" +
      ".han-sks-close{width:28px;height:28px;border-radius:50%;border:1px solid rgba(145,108,74,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-sks-body{flex:1;overflow-y:auto;padding:13px 14px 10px;display:flex;flex-direction:column;gap:11px;scrollbar-width:thin;}" +
      ".han-sks-hero{display:flex;gap:12px;align-items:center;background:rgba(255,253,248,0.86);border:1px solid rgba(204,162,102,0.38);border-radius:14px;padding:10px;}" +
      ".han-sks-thumb{width:64px;height:78px;border-radius:10px;object-fit:cover;border:1px solid rgba(204,162,102,0.45);background:#F6EFE4;flex:0 0 auto;}" +
      ".han-sks-score-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}" +
      ".han-sks-score-row{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;}" +
      ".han-sks-score-num{font-size:32px;line-height:1;font-weight:900;letter-spacing:-1px;}" +
      ".han-sks-score-max{font-size:12px;color:#866B58;font-weight:700;}" +
      ".han-sks-seal{padding:2px 8px;border-radius:6px;font-size:11px;font-weight:800;border:1.5px solid currentColor;}" +
      ".han-sks-delta{font-size:11px;font-weight:800;padding:1px 6px;border-radius:999px;}" +
      ".han-sks-delta.up{background:rgba(46,125,84,0.14);color:#266D49;}" +
      ".han-sks-delta.down{background:rgba(184,67,54,0.14);color:#A83328;}" +
      ".han-sks-headline{font-size:12.5px;font-weight:700;line-height:1.45;color:#3E2A1E;}" +
      ".han-sks-tags{display:flex;flex-wrap:wrap;gap:5px;}" +
      ".han-sks-tag{font-size:10.5px;padding:2px 7px;border-radius:999px;background:rgba(200,90,75,0.1);color:#A64134;border:1px solid rgba(200,90,75,0.22);font-weight:700;}" +
      ".han-sks-dims{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;background:rgba(255,253,248,0.72);border:1px solid rgba(204,162,102,0.28);border-radius:12px;padding:9px 11px;}" +
      ".han-sks-dim-item{display:flex;flex-direction:column;gap:3px;}" +
      ".han-sks-dim-top{display:flex;justify-content:space-between;font-size:11px;color:#624839;font-weight:700;}" +
      ".han-sks-dim-bar{height:5px;border-radius:999px;background:rgba(145,108,74,0.16);overflow:hidden;}" +
      ".han-sks-dim-fill{height:100%;border-radius:999px;transition:width .45s ease;}" +
      ".han-sks-notes{display:flex;flex-direction:column;gap:8px;}" +
      ".han-sks-note{background:rgba(255,253,249,0.88);border:1px solid rgba(204,162,102,0.28);border-radius:11px;padding:8px 10px;}" +
      ".han-sks-note.audit{border-left:3.5px solid #C85A4B;background:rgba(254,246,240,0.94);}" +
      ".han-sks-note.verdict{border-left:3.5px solid #CFA063;}" +
      ".han-sks-note-lbl{font-size:11px;font-weight:800;color:#9B3E31;margin-bottom:3px;}" +
      ".han-sks-note-txt{font-size:12px;line-height:1.58;color:#3B291E;}" +
      ".han-sks-meta-tip{font-size:10.5px;color:#826756;text-align:center;padding:2px 4px;}" +
      ".han-sks-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.3);background:rgba(248,239,224,0.95);}" +
      ".han-sks-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #CFA063;background:#FFFDF9;color:#5E4435;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-sks-btn.primary{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-sks-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 16px;gap:12px;text-align:center;}" +
      ".han-sks-spinner{width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(207,160,99,0.3);border-top-color:#C85A4B;animation:hanSksSpin .85s linear infinite;}" +
      "@keyframes hanSksSpin{to{transform:rotate(360deg);}}";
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
      ov.className = "han-sks-overlay";
      ov.id = "hanSkewerSommelierModal";
      ov.innerHTML =
        '<div class="han-sks-card" role="dialog" aria-modal="true" aria-label="自尝品鉴笺">' +
          '<div class="han-sks-head">' +
            '<div class="han-sks-title">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C85A4B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
                '<line x1="12" y1="2" x2="12" y2="22"></line><rect x="7" y="5" width="10" height="4" rx="1.5"></rect><rect x="7.5" y="12" width="9" height="4" rx="1.5"></rect>' +
              '</svg>' +
              '<span>烟火炙坊 · 自尝品鉴笺</span>' +
            '</div>' +
            '<button type="button" class="han-sks-close" id="hanSksCloseBtn" aria-label="关闭">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
            '</button>' +
          '</div>' +
          '<div class="han-sks-body" id="hanSksBody"></div>' +
          '<div class="han-sks-foot" id="hanSksFoot"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      ov.querySelector("#hanSksCloseBtn").addEventListener("click", closeModal);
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
    var body = modal.querySelector("#hanSksBody");
    var foot = modal.querySelector("#hanSksFoot");
    body.innerHTML =
      '<div class="han-sks-loading">' +
        '<div class="han-sks-spinner"></div>' +
        '<div style="font-size:13.5px;font-weight:800;color:#3E2A1E;">炙烤评鉴官正在闻烟、查焦痕、趁热试串…</div>' +
        '<div style="font-size:11.5px;color:#826756;line-height:1.6;">' +
          '已采集：共 ' + t.totalCount + ' 块食材 · 刷酱覆盖 ' + t.sauce.coveragePct + '% · 熟度 ' + t.fire.roastPct + '% · 焦痕 ' + t.fire.charPct + '%' +
        '</div>' +
      '</div>';
    foot.innerHTML = '<button type="button" class="han-sks-btn" id="hanSksCancelBtn">稍后再看</button>';
    foot.querySelector("#hanSksCancelBtn").addEventListener("click", closeModal);
    modal.classList.add("open");
  }

  function renderResultState(res, t, previewUrl, ctx, prevDelta) {
    var modal = ensureModal();
    var body = modal.querySelector("#hanSksBody");
    var foot = modal.querySelector("#hanSksFoot");
    var color = getScoreColor(res.totalScore);

    var deltaBadge = "";
    if (typeof prevDelta === "number" && prevDelta !== 0) {
      deltaBadge = '<span class="han-sks-delta ' + (prevDelta > 0 ? "up" : "down") + '">较前次 ' + (prevDelta > 0 ? "+" + prevDelta : prevDelta) + '</span>';
    }

    var dimItems = [
      { lbl: "串配荤素", val: res.dimensions.ingredients },
      { lbl: "刷酱调料", val: res.dimensions.seasoning },
      { lbl: "炭火火候", val: res.dimensions.fireCraft },
      { lbl: "六味平衡", val: res.dimensions.tasteBalance },
      { lbl: "立意烟火", val: res.dimensions.creativity }
    ];

    var dimHtml = dimItems.map(function (d) {
      var c = getScoreColor(d.val);
      return (
        '<div class="han-sks-dim-item">' +
          '<div class="han-sks-dim-top"><span>' + d.lbl + '</span><span style="color:' + c + ';">' + d.val + '</span></div>' +
          '<div class="han-sks-dim-bar"><div class="han-sks-dim-fill" style="width:' + d.val + '%;background:' + c + ';"></div></div>' +
        '</div>'
      );
    }).join("");

    var tagsHtml = (res.tags || []).map(function (tg) {
      return '<span class="han-sks-tag">' + escHtml(tg) + '</span>';
    }).join("");

    var metaTip = res.source === "local_fallback"
      ? '<div class="han-sks-meta-tip">' + escHtml(res.fallbackReason || "离线定量初评") + '</div>'
      : (res.source === "ai"
        ? '<div class="han-sks-meta-tip">' + (res.usedVision ? "视觉实拍 + 火候配比全维度双轨品鉴" : "火候与配比全维度定量品鉴") + ' · ' + t.totalCount + ' 块 · 熟度 ' + t.fire.roastPct + '%</div>'
        : '');

    body.innerHTML =
      '<div class="han-sks-hero">' +
        (previewUrl ? '<img class="han-sks-thumb" src="' + previewUrl + '" alt="当前烤串" />' : '') +
        '<div class="han-sks-score-col">' +
          '<div class="han-sks-score-row">' +
            '<span class="han-sks-score-num" style="color:' + color + ';">' + res.totalScore + '</span>' +
            '<span class="han-sks-score-max">/ 100</span>' +
            '<span class="han-sks-seal" style="color:' + color + ';">' + escHtml(res.grade) + '</span>' +
            deltaBadge +
          '</div>' +
          '<div class="han-sks-headline">' + escHtml(res.headline) + '</div>' +
          '<div class="han-sks-tags">' + tagsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="han-sks-dims">' + dimHtml + '</div>' +
      '<div class="han-sks-notes">' +
        '<div class="han-sks-note"><div class="han-sks-note-lbl">炭香与闻香</div><div class="han-sks-note-txt">' + escHtml(res.tastingNotes.aroma) + '</div></div>' +
        '<div class="han-sks-note"><div class="han-sks-note-lbl">咬感与六味层次</div><div class="han-sks-note-txt">' + escHtml(res.tastingNotes.palate) + '</div></div>' +
        '<div class="han-sks-note audit"><div class="han-sks-note-lbl">配比、刷酱与火候定量诊断</div><div class="han-sks-note-txt">' + escHtml(res.tastingNotes.craftAudit) + '</div></div>' +
        '<div class="han-sks-note verdict"><div class="han-sks-note-lbl">评鉴官调改建议</div><div class="han-sks-note-txt">' + escHtml(res.tastingNotes.verdict) + '</div></div>' +
        (res.deltaNote ? '<div class="han-sks-note"><div class="han-sks-note-lbl">较前次调改对比</div><div class="han-sks-note-txt">' + escHtml(res.deltaNote) + '</div></div>' : '') +
      '</div>' +
      metaTip;

    foot.innerHTML =
      '<button type="button" class="han-sks-btn" id="hanSksCopyBtn">复制串评</button>' +
      '<button type="button" class="han-sks-btn" id="hanSksRetasteBtn">重尝一次</button>' +
      '<button type="button" class="han-sks-btn primary" id="hanSksDoneBtn">继续炙烤</button>';

    foot.querySelector("#hanSksDoneBtn").addEventListener("click", closeModal);
    foot.querySelector("#hanSksRetasteBtn").addEventListener("click", function () {
      openAndTaste(ctx, { forceRefresh: true });
    });
    foot.querySelector("#hanSksCopyBtn").addEventListener("click", function () {
      var txt = [
        "【烟火炙坊 · 自尝品鉴笺】总分：" + res.totalScore + " / 100（" + res.grade + "）",
        "总评：" + res.headline,
        "定量诊断：" + res.tastingNotes.craftAudit,
        "调改建议：" + res.tastingNotes.verdict
      ].join("\n");
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(function () {
          if (ctx && typeof ctx.showToast === "function") ctx.showToast("已复制炙烤品鉴手记");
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

    if (ctx && ctx.sfx && typeof ctx.sfx.playSizzle === "function") {
      try { ctx.sfx.playSizzle(0.15); } catch (_) {}
    }

    if (telemetry.totalCount === 0) {
      var emptyRes = buildEmptySkewerEvaluation(telemetry);
      renderResultState(emptyRes, telemetry, previewUrl, ctx, 0);
      return emptyRes;
    }

    var fp = computeSkewerFingerprint(telemetry);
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
          "WORKSHOP_SKEWER_SOMMELIER_REQUEST",
          "WORKSHOP_SKEWER_SOMMELIER_RESPONSE",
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
          finalResult = buildLocalFallbackEvaluation(telemetry, "AI 返回格式异常，已切换本地炙烤评鉴官兜底");
        }
      } catch (err) {
        if (myReqId !== sessionState.inFlightId) return null;
        finalResult = buildLocalFallbackEvaluation(
          telemetry,
          "AI 品鉴暂不可用（" + String(err && err.message ? err.message : "连接超时") + "），已切换本地定量初评"
        );
      }
    } else {
      finalResult = buildLocalFallbackEvaluation(telemetry, "未检测到宿主 AI 通道，已启用本地炙烤评鉴官初评");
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

  global.HanSkewerSommelierEngine = {
    version: VERSION,
    buildQuantitativeTelemetry: buildQuantitativeTelemetry,
    computeSkewerFingerprint: computeSkewerFingerprint,
    buildSommelierPrompts: buildSommelierPrompts,
    parseSommelierResponse: parseSommelierResponse,
    buildEmptySkewerEvaluation: buildEmptySkewerEvaluation,
    buildLocalFallbackEvaluation: buildLocalFallbackEvaluation,
    openAndTaste: openAndTaste,
    closeModal: closeModal,
    resetSession: resetSession
  };
})(typeof window !== "undefined" ? window : globalThis);

