/**
 * Milvus/han_workshop_sauce_bridge.js
 * 「东汉工坊 · 百味酱坊（酱料 · Han Sauce Atelier）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("sauce", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./酱料.html">（外层 touchAction: "manipulation" 杜绝移动端卡死）
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 6 大类制酱枚举（酱类/主料/质地/颗粒/器皿/签贴）+ 手绘 380x74 罐签 SVG 清洗 + 自尝品鉴 RPC
 * 5. 独立历史库 milvus_han_workshop_sauce_idb + 存入行囊 backpackStore.addItems + 传讯画框转发 chatHistoryStore.saveMessage
 * 6. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000476";
  var PAGE_SRC = encodeURI("./酱料.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_sauce_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var SAUCE_ENUMS = {
    category: ["fishPaste", "crabPaste", "meatPaste", "beanPaste", "fruitPaste", "spicePaste", "creativePaste"],
    ingredient: ["fish", "crab", "meat", "bean", "plum", "herb", "grain", "pepper"],
    material: ["finePaste", "coarsePaste", "beanPaste", "fiberPaste", "glossyPaste", "fruitPaste"],
    particle: ["bean", "crumb", "fine", "fiber", "fruit", "chunk", "herb"],
    vessel: ["clayBowl", "clayJar", "urn", "liddedPot", "woodBowl", "lacquerDish", "douVessel"],
    labelStyle: ["bamboo", "woodTag", "carvedClay", "paper", "modern"]
  };

  var SAUCE_ENUM_HINT_TEXT =
    "【百味酱坊 · 5 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 酱类 categoryId：fishPaste(鱼醢) / crabPaste(蟹醢·蟹胥) / meatPaste(肉醢) / beanPaste(豆类酱) / fruitPaste(果蔬酱) / spicePaste(辛香酱) / creativePaste(创意复合酱)\n" +
    "- 主料主题 ingredientTheme：fish(江鱼) / crab(秋蟹) / meat(脯肉) / bean(大豆豆豉) / plum(青梅枣果) / herb(葱芥草木) / grain(麦曲谷物) / pepper(茱萸辛香)\n" +
    "- 酱体质地 materialType：finePaste(细腻酱泥) / coarsePaste(粗颗粒酱) / beanPaste(豆粒酱) / fiberPaste(纤维酱) / glossyPaste(油润酱) / fruitPaste(果泥酱)\n" +
    "- 颗粒类型 particleType：bean(豆粒) / crumb(小碎粒) / fine(细末) / fiber(纤维丝) / fruit(果肉块) / chunk(不规则块) / herb(植物碎叶)\n" +
    "- 盛酱古器 vesselId：clayBowl(素陶碗) / clayJar(古陶罐) / urn(小陶瓮) / liddedPot(带盖陶器) / woodBowl(胡桃木碗) / lacquerDish(朱漆小盘) / douVessel(盛酱豆器)\n" +
    "- 罐身签贴 labelStyle：bamboo(东汉简牍风) / woodTag(古朴木牌风) / carvedClay(陶器刻纹风) / paper(朴素纸签风) / modern(极简现代风)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与东汉制酱工艺法则（非常重要）】\n" +
    "1. 请结合角色设定、世界书、记忆胶囊与近期传讯关系判断情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱或珍视对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会亲选上等主料、细研质地、挑好古器并亲笔题写简牍罐签，绝不敷衍！\n" +
    "   - 清冷风雅型：crabPaste/fruitPaste + crab/plum + finePaste/glossyPaste + fine/fruit + douVessel/liddedPot + bamboo/paper。\n" +
    "   - 热烈醇厚型：meatPaste/spicePaste/beanPaste + meat/pepper/bean + coarsePaste/beanPaste + chunk/bean + urn/lacquerDish + woodTag/carvedClay。";

  var visionUnsupportedSession = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function pickHexColor(val, fallback) {
    var s = String(val || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
  }

  function sanitizeSketchSvg(rawSvg, width, height) {
    if (!rawSvg || typeof rawSvg !== "string") return "";
    var s = String(rawSvg).trim();
    var m = s.match(/<svg[\s\S]*?<\/svg>/i);
    if (!m) return "";
    s = m[0];
    s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
    s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
    s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    s = s.replace(/javascript\s*:/gi, "");
    s = s.replace(/<rect[^>]*fill\s*=\s*["'](#fff|#ffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))["'][^>]*\/?>/gi, "");
    s = s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;");
    var w = width || 380;
    var h = height || 74;
    s = s.replace(/<svg\b([^>]*)>/i, function (_, attrs) {
      var a = String(attrs || "")
        .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "")
        .replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
      if (!/\bxmlns\s*=/i.test(a)) a += ' xmlns="http://www.w3.org/2000/svg"';
      if (!/\bviewBox\s*=/i.test(a)) a += ' viewBox="0 0 ' + w + " " + h + '"';
      return '<svg width="' + w + '" height="' + h + '" ' + a.trim() + ">";
    });
    return s;
  }

  // ==================== 1. han-avatar-delivery 单人名士筛选与头像解析 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var n = String(c.name || c.nickname || (c.profile && c.profile.name) || "").trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup || c.type === "group" || c.type === "decor" || c.type === "moments" || c.type === "system" ||
      id.indexOf("group") === 0 || id.indexOf("style_") === 0 || id === "moments_data" ||
      Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members))
    ) return false;
    return true;
  }

  function isUsableAvatarUrl(v) {
    if (!v || typeof v !== "string") return false;
    var s = v.trim();
    if (!s || s === "idb" || s.indexOf("idb:") === 0) return false;
    return /^(data:image\/|https?:\/\/|blob:|\/|\.\/|assets\/|Milvus\/|image\/)/i.test(s);
  }

  async function resolveCharAvatar(c) {
    if (!c) return "";
    var name = String(c.name || c.nickname || "").trim();
    var xiuyiMap = {};
    try {
      if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
    } catch (_) {}
    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (c.id !== undefined && c.id !== null) {
        keys.push(c.id);
        var sid = String(c.id);
        if (keys.indexOf(sid) === -1) keys.push(sid);
        if (/^\d+$/.test(sid)) {
          var nid = Number(sid);
          if (keys.indexOf(nid) === -1) keys.push(nid);
        }
      }
      if (c.avatarId && keys.indexOf(c.avatarId) === -1) keys.push(c.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try {
          var val = await global.avatarStore.get(keys[i]);
          if (isUsableAvatarUrl(val)) return val;
        } catch (_) {}
      }
    }
    if (isUsableAvatarUrl(c.avatar)) return c.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  async function loadAllCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var dbList = await global.chatCharacterStore.getAll();
        if (Array.isArray(dbList) && dbList.length) rawList = dbList;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!isValidSingleCharacter(c)) continue;
      var sid = String(c.id);
      if (seen[sid]) continue;
      seen[sid] = true;
      var av = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: c.id,
        name: String(c.name || c.nickname || "").trim(),
        avatar: av,
        profile: c.profile || {},
        rawObj: c
      });
    }
    return out;
  }

  // ==================== 2. 七维上下文采集（严格使用 CompanionMemoryEngine 记忆胶囊） ====================

  async function collectCharacterFullContext(charId) {
    var chars = await loadAllCharacters();
    var charObj = chars.find(function (c) { return String(c.id) === String(charId); }) || chars[0];
    if (!charObj) return { charObj: null, contextText: "" };

    var p = Object.assign({}, charObj.profile || {});
    try {
      var extraSettings = safeJsonParse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}", {});
      var sItem = extraSettings[charObj.name] || extraSettings[String(charObj.id)];
      if (sItem && typeof sItem === "object") p = Object.assign({}, sItem, p);
    } catch (_) {}

    var parts = [];
    var charLines = [
      "姓名：" + charObj.name + "（ID:" + charObj.id + "）",
      p.mbti ? "MBTI：" + p.mbti : "",
      (p.constellation || p.zodiac) ? "星座：" + (p.constellation || p.zodiac) : "",
      (p.speakingStyle || p.style) ? "语言风格：" + (p.speakingStyle || p.style) : "",
      p.personality ? "性格特点：" + p.personality : "",
      (p.background || p.bio) ? "个人背景：" + String(p.background || p.bio).slice(0, 280) : ""
    ].filter(Boolean);
    parts.push("【角色 6 维设定】\n" + charLines.join("\n"));

    try {
      var personas = safeJsonParse((global.localStorage && global.localStorage.getItem("user_personas")) || "[]", []);
      var aid = global.localStorage && (global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id"));
      var me = (Array.isArray(personas) && aid && personas.find(function (x) { return String(x.id) === String(aid); })) || (Array.isArray(personas) ? personas[0] : null);
      if (me) {
        parts.push("【玩家身份配置】\n姓名：" + (me.name || "广陵王") + (me.personality ? "；性格：" + me.personality : "") + (me.desc || me.background ? "；背景：" + String(me.desc || me.background).slice(0, 140) : ""));
      }
    } catch (_) {}

    try {
      var partnerId = global.localStorage && (global.localStorage.getItem("couple_partner_id") || global.localStorage.getItem("couple_space_partner_id"));
      var partnerName = global.localStorage && (global.localStorage.getItem("couple_space_partner") || "");
      if ((partnerId && String(partnerId) === String(charObj.id)) || (partnerName && partnerName.indexOf(charObj.name) >= 0)) {
        parts.push("【亲密关系】你们已在情侣空间结伴，彼此深爱珍视。");
      }
    } catch (_) {}

    try {
      var wbText = "";
      if (typeof global.getWorldBookContext === "function") {
        wbText = (await global.getWorldBookContext()) || "";
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var books = (wbData && wbData.books) || [];
        wbText = books.filter(function (b) { return b && b.enable !== false; }).map(function (b) { return "【" + (b.title || b.name) + "】" + (b.content || ""); }).join("\n");
      }
      if (wbText && wbText.trim()) parts.push("【已开启的世界书】\n" + wbText.trim().slice(0, 1500));
    } catch (_) {}

    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (c) { return c && c.pinned === true; });
          var normal = caps.filter(function (c) { return c && !c.pinned; }).slice(0, 6);
          var capText = pinned.concat(normal).map(function (c) {
            return (c.pinned ? "[置顶] " : "") + String(c.content || c.summary || c.text || "").trim();
          }).filter(Boolean).join("\n");
          if (capText) parts.push("【记忆胶囊】\n" + capText.slice(0, 1100));
        }
        if (typeof global.CompanionMemoryEngine.dbGetAllByChar === "function" && global.CompanionMemoryEngine.STORE_SUMMARIES) {
          var sums = await global.CompanionMemoryEngine.dbGetAllByChar(global.CompanionMemoryEngine.STORE_SUMMARIES, String(charObj.id));
          if (Array.isArray(sums) && sums.length > 0) {
            var recentSums = sums.filter(function (s) { return s && !s.archived; }).slice(-3).map(function (s) {
              return (s.dateKey || "") + "：" + String(s.summary || s.content || "").trim();
            }).filter(Boolean).join("\n");
            if (recentSums) parts.push("【近期日总结】\n" + recentSums.slice(0, 420));
          }
        }
      }
    } catch (_) {}

    try {
      var msgs = [];
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var r = await global.chatHistoryStore.getMessages(charObj.id, 1, 20);
        msgs = (r && r.messages) || (Array.isArray(r) ? r : []);
      }
      var cleanMsgs = msgs
        .filter(function (m) { return m && typeof (m.text || m.content) === "string" && String(m.text || m.content).indexOf("data:image") === -1; })
        .slice(-15)
        .map(function (m) { return (m.isMe ? "用户" : charObj.name) + "：" + String(m.text || m.content).trim().slice(0, 65); });
      if (cleanMsgs.length > 0) parts.push("【传讯近 15 条对话】\n" + cleanMsgs.join("\n"));
    } catch (_) {}

    return { charObj: charObj, contextText: parts.join("\n\n") };
  }

  // ==================== 3. 双轨视觉 LLM 调用 ====================

  function callLLM(messages, imageDataUrl) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        return reject(new Error("未检测到 API 连接（sendToLLM）"));
      }
      var opts = { disableMCP: true, temperature: 0.85, top_p: 0.92 };
      var canVision = Boolean(imageDataUrl && !visionUnsupportedSession && String(imageDataUrl).indexOf("data:image/") === 0);

      if (canVision) {
        var visionMsgs = messages.map(function (m, idx) {
          if (idx === messages.length - 1 && m.role === "user") {
            return {
              role: "user",
              content: [
                { type: "text", text: m.content },
                { type: "image_url", image_url: { url: imageDataUrl } }
              ]
            };
          }
          return m;
        });
        global.sendToLLM(
          visionMsgs,
          opts,
          function (res) { resolve(String(res || "").trim()); },
          function () {
            visionUnsupportedSession = true;
            global.sendToLLM(
              messages,
              opts,
              function (res2) { resolve(String(res2 || "").trim()); },
              function (err2) { reject(new Error((err2 && err2.message) || "AI 调用失败")); }
            );
          }
        );
      } else {
        global.sendToLLM(
          messages,
          opts,
          function (res) { resolve(String(res || "").trim()); },
          function (err) { reject(new Error((err && err.message) || "AI 调用失败")); }
        );
      }
    });
  }

  function parseJsonReply(raw) {
    var cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
    if (typeof global.safeParseLLMJson === "function") {
      try { var d = global.safeParseLLMJson(cleaned); if (d) return d; } catch (_) {}
    }
    var m = cleaned.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : cleaned);
  }

  // ==================== 4. 三大共创 AI 处理器 ====================

  async function handleCharFullMake(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI 兼东汉百味酱坊制酱搭档。严禁使用 Emoji，必须严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      SAUCE_ENUM_HINT_TEXT,
      "【任务】请你为对方亲手研制一罐独一无二的东汉手工酱料（5 步：定酱类与主料 → 研酱体质地与色泽 → 撒颗粒调风味 → 选东汉古器盛装 → 贴简牍罐签题字）。严格输出纯 JSON：",
      '{"sauceName":"酱名(4~10字)","introNote":"开场白(20~45字)","categoryId":"crabPaste","ingredientTheme":"crab","materialType":"glossyPaste","sauceColor":"#C86438","particleType":"crumb","vesselId":"douVessel","labelStyle":"bamboo","labelNote":"罐签手写寄语(15~40字)","stepLines":["第1步选酱类与主料理由","第2步调质地与色泽理由","第3步撒颗粒调风味理由","第4步选器皿理由","第5步贴签落款理由"],"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 380 74\\">极简手绘罐签线条涂鸦</svg>"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }]);
    var d = parseJsonReply(raw);
    return {
      charId: ctx.charObj.id,
      charName: ctx.charObj.name,
      sauceName: String(d.sauceName || "广陵秘制蟹胥").trim().slice(0, 16),
      introNote: String(d.introNote || "今夜闲来无事，我替你细研一罐新酱。").trim().slice(0, 80),
      categoryId: pickValid(d.categoryId, SAUCE_ENUMS.category, "crabPaste"),
      ingredientTheme: pickValid(d.ingredientTheme, SAUCE_ENUMS.ingredient, "crab"),
      materialType: pickValid(d.materialType, SAUCE_ENUMS.material, "glossyPaste"),
      sauceColor: pickHexColor(d.sauceColor, "#C86438"),
      particleType: pickValid(d.particleType, SAUCE_ENUMS.particle, "crumb"),
      vesselId: pickValid(d.vesselId, SAUCE_ENUMS.vessel, "clayJar"),
      labelStyle: pickValid(d.labelStyle, SAUCE_ENUMS.labelStyle, "bamboo"),
      labelNote: String(d.labelNote || "佐粥下饭皆宜，莫忘了按时用膳。").trim().slice(0, 80),
      stepLines: Array.isArray(d.stepLines) && d.stepLines.length >= 5
        ? d.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim(); })
        : ["先定下主酱品类与上等主料。", "细研酱体，调出油润诱人的色泽。", "拌入颗粒提香，把六味揉匀。", "挑一只顺眼合拍的东汉古器盛装。", "贴上简牍罐签，落款封存赠你。"],
      sketchSvg: sanitizeSketchSvg(d.sketchSvg, 380, 74)
    };
  }

  async function handleStepRelay(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var stepIndex = Number(p.stepIndex || 0);
    var stepNames = ["定酱类与主料", "调酱体质地与色泽", "拌颗粒调风味", "选东汉古器", "贴签落款起名"];
    var sys = "你正在和用户玩「你一步·我一步」百味酱坊接力制酱。严禁 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      SAUCE_ENUM_HINT_TEXT,
      "【当前酱罐状态】" + JSON.stringify(p.snapshot || {}),
      "【此前接力对话】" + JSON.stringify(p.relayHistory || []),
      "【当前轮到你执行第 " + (stepIndex + 1) + " 步：" + (stepNames[stepIndex] || "自由润色") + "】",
      '严格输出纯 JSON：{"line":"边做边说的一句话(18~50字)","categoryId":"可选","ingredientTheme":"可选","materialType":"可选","sauceColor":"可选#RRGGBB","particleType":"可选","vesselId":"可选","labelStyle":"可选","sauceName":"第5步必填酱名","labelNote":"第5步必填寄语"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    return {
      stepIndex: stepIndex,
      charName: ctx.charObj.name,
      line: String(d.line || "这一步交给我来调匀。").trim().slice(0, 90),
      categoryId: d.categoryId ? pickValid(d.categoryId, SAUCE_ENUMS.category, "") : "",
      ingredientTheme: d.ingredientTheme ? pickValid(d.ingredientTheme, SAUCE_ENUMS.ingredient, "") : "",
      materialType: d.materialType ? pickValid(d.materialType, SAUCE_ENUMS.material, "") : "",
      sauceColor: d.sauceColor ? pickHexColor(d.sauceColor, "") : "",
      particleType: d.particleType ? pickValid(d.particleType, SAUCE_ENUMS.particle, "") : "",
      vesselId: d.vesselId ? pickValid(d.vesselId, SAUCE_ENUMS.vessel, "") : "",
      labelStyle: d.labelStyle ? pickValid(d.labelStyle, SAUCE_ENUMS.labelStyle, "") : "",
      sauceName: String(d.sauceName || "").trim().slice(0, 16),
      labelNote: String(d.labelNote || "").trim().slice(0, 80)
    };
  }

  async function handleCharTaste(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方刚在百味酱坊亲手调制了一罐东汉手工酱料送给你品尝。请结合具体酱类、主料、质地、颗粒、器皿、签贴与六维风味给出鲜活品鉴（55~110字），严禁套话与 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      "【酱罐详情快照】" + JSON.stringify(p.snapshot || {}),
      '严格输出纯 JSON：{"comment":"你的品鉴评语(55~110字)","score":93,"tag":"四字味觉评语"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    return {
      charName: ctx.charObj.name,
      comment: String(d.comment || "咸鲜醇厚、层次分明，配一碗热粥再合适不过。").trim(),
      score: Math.max(60, Math.min(100, Number(d.score) || 91)),
      tag: String(d.tag || "醇厚鲜香").trim().slice(0, 8)
    };
  }

  async function handleUserFeedbackReply(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方尝了你亲手研制的酱料后给出反馈，请按人设自然回应（35~85字），严禁 Emoji，纯文本输出。";
    var user = [
      ctx.contextText,
      "【你研制的酱料】" + String(p.sauceName || "手制古酱"),
      "【对方的品尝反馈】" + String(p.feedback || "真香！")
    ].join("\n\n");
    var reply = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }]);
    return { charName: ctx.charObj.name, reply: reply || "喜欢就好，这一罐够你佐膳些日子了。" };
  }

  async function handleSelfTaste(p) {
    var snap = (p && p.snapshot) || {};
    var name = snap.sauceName || "手制秘酱";
    var desc = snap.flavorDesc || "咸鲜醇厚，层次分明";
    return {
      title: name,
      tag: "百味调和",
      comment: "挑起一匙《" + name + "》轻尝，质地" + (snap.materialName || "细腻油润") + "，" + desc + "。盛在" + (snap.vesselName || "古陶罐") + "里越发有东汉烟火韵味。"
    };
  }

  // ==================== 5. 独立历史 IndexedDB + 存入行囊 + 260px 画框传讯转发 ====================

  function openHistoryDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VER);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function saveHistoryRecord(p) {
    try {
      var db = await openHistoryDB();
      var rec = Object.assign({}, p, {
        id: (p && p.id) || ("sauce_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        spriteDataUrl: String((p && p.spriteDataUrl) || ""),
        sauceRecipe: (p && p.sauceRecipe) || null,
        createdAt: Number((p && p.createdAt) || Date.now())
      });
      await new Promise(function (res, rej) {
        var tx = db.transaction([HISTORY_STORE], "readwrite");
        tx.objectStore(HISTORY_STORE).put(rec);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
      return { ok: true, record: rec };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async function listHistoryRecords() {
    try {
      var db = await openHistoryDB();
      var list = await new Promise(function (res, rej) {
        var tx = db.transaction([HISTORY_STORE], "readonly");
        var req = tx.objectStore(HISTORY_STORE).getAll();
        req.onsuccess = function () { res(req.result || []); };
        req.onerror = function () { rej(req.error); };
      });
      list.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
      return { ok: true, records: list };
    } catch (e) {
      return { ok: false, records: [], error: String((e && e.message) || e) };
    }
  }

  async function deleteHistoryRecord(id) {
    try {
      var db = await openHistoryDB();
      await new Promise(function (res, rej) {
        var tx = db.transaction([HISTORY_STORE], "readwrite");
        tx.objectStore(HISTORY_STORE).delete(id);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async function saveSauceToBackpack(p) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, error: "未检测到背包存储模块（backpackStore.addItems）" };
    }
    var itemName = String((p && p.name) || "百味酱坊秘酱").trim().slice(0, 32);
    var item = {
      id: "sauce_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      type: "food",
      price: Math.max(15, Number(p && p.price) || 32),
      merchant: "东汉工坊 · 百味酱坊",
      desc: String((p && p.desc) || "在百味酱坊亲手研制的东汉手作酱料。").slice(0, 180),
      icon: "sauce",
      image: String((p && p.image) || ""),
      from: String((p && p.from) || "东汉工坊 · 百味酱坊"),
      createdAt: Date.now()
    };
    try {
      await global.backpackStore.addItems([item]);
      try { global.dispatchEvent(new CustomEvent("milvus-backpack-updated")); } catch (_) {}
      return { ok: true, message: "已收入「设置 → 隐私与安全 → 我的背包」：" + itemName };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async function sendSauceToChat(p) {
    var rawCharId = p && p.charId;
    if (rawCharId === undefined || rawCharId === null || String(rawCharId).trim() === "") {
      return { ok: false, error: "请先选择一位要转发的传讯好友" };
    }
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      return { ok: false, error: "未检测到传讯存储模块（chatHistoryStore）" };
    }
    var chars = await loadAllCharacters();
    var targetChar = chars.find(function (c) { return String(c.id) === String(rawCharId); });
    var targetStorageId = targetChar ? targetChar.rawId : rawCharId;
    var itemName = String((p && p.name) || "百味酱坊秘酱").trim();
    var note = String((p && p.note) || "").trim();
    var now = Date.now();
    var d = new Date(now);
    var timeStr = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();

    var msg = {
      id: now + Math.floor(Math.random() * 1000),
      text: "《" + itemName + "》" + (note ? " · " + note : "") + "（东汉工坊 · 百味酱坊纪念图）",
      content: String((p && p.image) || ""),
      type: "image",
      isEmoji: false,
      isMe: true,
      time: timeStr,
      timestamp: now
    };
    try {
      await global.chatHistoryStore.saveMessage(targetStorageId, msg);
      try { global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { charId: targetStorageId } })); } catch (_) {}
      try { global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { charId: targetStorageId } })); } catch (_) {}
      return { ok: true, message: "已将《" + itemName + "》以精致画框转发给 " + (targetChar ? targetChar.name : "好友") };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  // ==================== 6. 全屏 iframe 宿主组件 & 热插拔注册 ====================

  function SauceWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var onClose = props && (props.onClose || props.onBack);
    var iframeRef = useRef(null);

    function pushLightSync() {
      loadAllCharacters().then(function (chars) {
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (!win) return;
        win.postMessage({
          type: "WORKSHOP_SAUCE_HOST_SYNC",
          payload: {
            edition: "sauce",
            characters: chars.map(function (c) { return { id: c.id, name: c.name, avatar: c.avatar }; })
          }
        }, "*");
      }).catch(function () {});
    }

    useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object") return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (!win || ev.source !== win) return;
        var reqId = data.requestId || "";
        var p = data.payload || {};

        if (data.type === "WORKSHOP_SAUCE_CLOSE") {
          if (typeof onClose === "function") onClose();
        } else if (data.type === "WORKSHOP_SAUCE_REQUEST_SYNC") {
          pushLightSync();
        } else if (data.type === "WORKSHOP_SAUCE_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_SAUCE_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_SAUCE_STEP_RELAY_RESPONSE", requestId: reqId, error: String((e1 && e1.message) || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_SAUCE_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_SAUCE_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_SAUCE_FULL_MAKE_RESPONSE", requestId: reqId, error: String((e2 && e2.message) || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_SAUCE_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_SAUCE_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_SAUCE_TASTE_RESPONSE", requestId: reqId, error: String((e3 && e3.message) || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_SAUCE_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_SAUCE_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_SAUCE_FEEDBACK_RESPONSE", requestId: reqId, error: String((e4 && e4.message) || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_SAUCE_SELF_TASTE_REQUEST") {
          var r5 = await handleSelfTaste(p);
          win.postMessage({ type: "WORKSHOP_SAUCE_SELF_TASTE_RESPONSE", requestId: reqId, result: r5 }, "*");
        } else if (data.type === "WORKSHOP_SAUCE_SAVE_BACKPACK") {
          var bpRes = await saveSauceToBackpack(p);
          win.postMessage({ type: "WORKSHOP_SAUCE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_SAUCE_SEND_CHAT") {
          var chRes = await sendSauceToChat(p);
          win.postMessage({ type: "WORKSHOP_SAUCE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_SAUCE_SAVE_HISTORY") {
          var shRes = await saveHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_SAUCE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_SAUCE_LIST_HISTORY") {
          var lhRes = await listHistoryRecords();
          win.postMessage({ type: "WORKSHOP_SAUCE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_SAUCE_DELETE_HISTORY") {
          var dhRes = await deleteHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_SAUCE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-sauce-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#FBF5EC",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 百味酱坊",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FBF5EC"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("sauce", {
        title: "百味酱坊",
        subtitle: "东汉研酱 · 共创",
        icon: "sauce",
        status: "ready",
        component: SauceWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopSauceBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    SAUCE_ENUMS: SAUCE_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    handleSelfTaste: handleSelfTaste,
    saveHistoryRecord: saveHistoryRecord,
    listHistoryRecords: listHistoryRecords,
    deleteHistoryRecord: deleteHistoryRecord,
    saveSauceToBackpack: saveSauceToBackpack,
    sendSauceToChat: sendSauceToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

