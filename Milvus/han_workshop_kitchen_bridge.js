/**
 * Milvus/han_workshop_kitchen_bridge.js
 * 「东汉工坊 · 中华小厨房（厨房炒菜 · Han Kitchen Atelier）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("kitchen", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./厨房炒菜.html">（外层 touchAction: "manipulation" 杜绝移动端卡死）
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 6 大类炒菜枚举（锅具/食材/汤底/调料/餐盘/点缀）+ 手绘 380x74 餐签 SVG 清洗 + 自尝品鉴 RPC
 * 5. 独立历史库 milvus_han_workshop_kitchen_idb + 存入行囊 backpackStore.addItems + 传讯画框转发 chatHistoryStore.saveMessage
 * 6. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000475";
  var PAGE_SRC = encodeURI("./厨房炒菜.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_kitchen_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var KITCHEN_ENUMS = {
    cookware: ["wok", "skillet", "stockpot", "claypot"],
    broth: ["water", "bone", "chicken", "tomato_broth", "mushroom_broth", "mala_broth"],
    tableware: ["coral_plate", "blue_porcelain", "wood_tray", "celadon_bowl", "bento_box"],
    ingredient: [
      "pork_belly", "beef_cube", "chicken_wing", "egg_raw", "ham_slice",
      "tomato", "potato", "bok_choy", "carrot", "green_pepper",
      "lotus_root", "eggplant", "corn", "shiitake", "enoki", "wood_ear",
      "shrimp", "fish_ball", "clam", "soft_tofu", "tofu_puff",
      "noodles", "dumpling", "rice_cake", "scallion", "ginger_garlic", "chili_pod"
    ],
    seasoning: [
      "oil", "salt", "sugar", "light_soy", "dark_soy", "vinegar",
      "oyster_sauce", "doubanjiang", "ketchup", "chili_powder", "pepper_powder", "sesame_sprinkle"
    ],
    garnish: [
      "chopped_scallion", "cilantro_leaf", "chili_ring", "sesame_top",
      "lemon_slice", "cherry_tomato", "edible_flower", "star_anise"
    ]
  };

  var KITCHEN_ENUM_HINT_TEXT =
    "【中华小厨房 · 5 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 锅具 cookwareId：wok(铁艺双耳炒锅) / skillet(木柄平底煎锅) / stockpot(珐琅珊瑚汤锅) / claypot(古法紫砂煲)\n" +
    "- 主辅食材 ingredientIds（数组 3~6 种）：pork_belly(五花肉) / beef_cube(雪花牛肉) / chicken_wing(鲜嫩鸡翅) / egg_raw(农家土鸡蛋) / ham_slice(金华火腿) / tomato(红熟番茄) / potato(黄心土豆) / bok_choy(上海青) / carrot(脆甜胡萝卜) / green_pepper(翠绿青椒) / lotus_root(洪湖莲藕) / eggplant(紫长茄) / corn(水果甜玉米) / shiitake(鲜香菇) / enoki(金针菇) / wood_ear(秋木耳) / shrimp(Q弹虾仁) / fish_ball(潮汕鱼丸) / clam(花蛤蜊) / soft_tofu(嫩滑豆腐) / tofu_puff(金黄油豆腐) / noodles(手擀拉面) / dumpling(元宝水饺) / rice_cake(软糯年糕) / scallion(脆嫩香葱) / ginger_garlic(姜蒜拍瓣) / chili_pod(红小米辣)\n" +
    "- 汤底 brothId：water(清泉水) / bone(浓白骨汤) / chicken(金黄鸡汤) / tomato_broth(浓郁番茄汤) / mushroom_broth(山珍菌菇汤) / mala_broth(川味麻辣汤)\n" +
    "- 调料 seasoningIds（数组 2~4 种）：oil(花生香油) / salt(精制海盐) / sugar(绵白冰糖) / light_soy(特级生抽) / dark_soy(陈年老抽) / vinegar(镇江香醋) / oyster_sauce(鲜味蚝油) / doubanjiang(郫县豆瓣酱) / ketchup(浓郁番茄酱) / chili_powder(香辣辣椒面) / pepper_powder(现磨白胡椒) / sesame_sprinkle(熟白芝麻)\n" +
    "- 餐盘器皿 tablewareId：coral_plate(珊瑚粉花边盘) / blue_porcelain(青花瓷圆盘) / wood_tray(日系原木餐盘) / celadon_bowl(龙泉青瓷汤碗) / bento_box(和风木格便当盒)\n" +
    "- 摆盘点缀 garnishIds（数组 2~4 种）：chopped_scallion(翠绿葱花) / cilantro_leaf(鲜香菜叶) / chili_ring(红椒圈) / sesame_top(醇香白芝麻) / lemon_slice(清香柠檬片) / cherry_tomato(圣女小番茄) / edible_flower(三色食用花) / star_anise(八角香料)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与掌勺厨艺法则（非常重要）】\n" +
    "1. 请结合角色设定、世界书、记忆胶囊与近期传讯关系判断情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱或珍视对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会细选 4~6 样荤素好料、火候调味精准、盛于青瓷或珊瑚花边盘并点缀葱花/食用花/芝麻，绝不敷衍！\n" +
    "   - 清冷雅致型：claypot/stockpot + shrimp/soft_tofu/shiitake/bok_choy + chicken/mushroom_broth + salt/light_soy/ginger_garlic + celadon_bowl/blue_porcelain + chopped_scallion/edible_flower。\n" +
    "   - 热烈烟火型：wok/skillet + pork_belly/beef_cube/lotus_root/chili_pod + mala_broth/tomato_broth + oil/doubanjiang/oyster_sauce/chili_powder + wood_tray/coral_plate + chili_ring/sesame_top/cilantro_leaf。";

  var visionUnsupportedSession = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function normalizeList(raw, validList, minLen, maxLen, defaults) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i] : (raw[i] && raw[i].id);
        if (id && validList.indexOf(id) >= 0 && out.indexOf(id) < 0) {
          out.push(id);
          if (out.length >= maxLen) break;
        }
      }
    }
    return out.length >= minLen ? out : defaults.slice();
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

  // ==================== 1. han-avatar-delivery 单人名士列表与头像解析 ====================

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
    // 1. 角色 6 维配置
    var charLines = [
      "姓名：" + charObj.name + "（ID:" + charObj.id + "）",
      p.mbti ? "MBTI：" + p.mbti : "",
      (p.constellation || p.zodiac) ? "星座：" + (p.constellation || p.zodiac) : "",
      (p.speakingStyle || p.style) ? "语言风格：" + (p.speakingStyle || p.style) : "",
      p.personality ? "性格特点：" + p.personality : "",
      (p.background || p.bio) ? "个人背景：" + String(p.background || p.bio).slice(0, 280) : ""
    ].filter(Boolean);
    parts.push("【角色 6 维设定】\n" + charLines.join("\n"));

    // 2. 玩家身份配置库
    try {
      var personas = safeJsonParse((global.localStorage && global.localStorage.getItem("user_personas")) || "[]", []);
      var aid = global.localStorage && (global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id"));
      var me = (Array.isArray(personas) && aid && personas.find(function (x) { return String(x.id) === String(aid); })) || (Array.isArray(personas) ? personas[0] : null);
      if (me) {
        parts.push("【玩家身份配置】\n姓名：" + (me.name || "广陵王") + (me.personality ? "；性格：" + me.personality : "") + (me.desc || me.background ? "；背景：" + String(me.desc || me.background).slice(0, 140) : ""));
      }
    } catch (_) {}

    // 3. 情侣空间亲密关系提示
    try {
      var partnerId = global.localStorage && (global.localStorage.getItem("couple_partner_id") || global.localStorage.getItem("couple_space_partner_id"));
      var partnerName = global.localStorage && (global.localStorage.getItem("couple_space_partner") || "");
      if ((partnerId && String(partnerId) === String(charObj.id)) || (partnerName && partnerName.indexOf(charObj.name) >= 0)) {
        parts.push("【亲密关系】你们已在情侣空间结伴，彼此深爱珍视。");
      }
    } catch (_) {}

    // 4. 开启的世界书（<= 1500 字）
    try {
      var wbText = "";
      if (typeof global.getWorldBookContext === "function") {
        wbText = (await global.getWorldBookContext()) || "";
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var books = (wbData && wbData.books) || [];
        wbText = books.filter(function (b) { return b && b.enable !== false; }).map(function (b) { return "【" + (b.title || b.name) + "】" + (b.content || ""); }).join("\n");
      }
      if (wbText && wbText.trim()) {
        parts.push("【已开启的世界书】\n" + wbText.trim().slice(0, 1500));
      }
    } catch (_) {}

    // 5. 记忆胶囊（严格调用 CompanionMemoryEngine，禁止读旧版长期记忆）
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (c) { return c && c.pinned === true; });
          var normal = caps.filter(function (c) { return c && !c.pinned; }).slice(0, 6);
          var pickedCaps = pinned.concat(normal);
          var capText = pickedCaps.map(function (c) {
            return (c.pinned ? "[置顶] " : "") + String(c.content || c.summary || c.text || "").trim();
          }).filter(Boolean).join("\n");
          if (capText) {
            parts.push("【记忆胶囊】\n" + capText.slice(0, 1100));
          }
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

    // 6. 传讯近 15 条上下文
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
      if (cleanMsgs.length > 0) {
        parts.push("【传讯近 15 条对话】\n" + cleanMsgs.join("\n"));
      }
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
    var sys = "你是沉浸式角色扮演 AI 兼中华料理掌勺搭档。严禁使用 Emoji，必须严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      KITCHEN_ENUM_HINT_TEXT,
      p.userWish ? "【用户的点菜心愿】" + String(p.userWish).slice(0, 120) : "【任务】请你为对方亲手做一道倾注心意的中式家常佳肴。",
      "请一次性规划完整 5 步下厨方案（选锅 → 备菜入锅 → 汤底调味翻炒 → 选盘装盘 → 撒点缀落款），严格输出纯 JSON：",
      '{"dishName":"菜名(4~10字)","introNote":"开场白(20~45字)","cookwareId":"wok","ingredientIds":["pork_belly","tomato","egg_raw","bok_choy"],"brothId":"tomato_broth","seasoningIds":["oil","salt","light_soy"],"tablewareId":"coral_plate","garnishIds":["chopped_scallion","sesame_top"],"menuNote":"餐签手写寄语(15~40字)","stepLines":["第1步选锅理由","第2步备菜入锅理由","第3步汤底调味理由","第4步选盘理由","第5步摆盘点缀理由"],"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 380 74\\">极简手绘餐签线条涂鸦</svg>"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }]);
    var d = parseJsonReply(raw);
    return {
      charId: ctx.charObj.id,
      charName: ctx.charObj.name,
      dishName: String(d.dishName || "家常暖心小炒").trim().slice(0, 16),
      introNote: String(d.introNote || "锅烧热了，今晚我来掌勺。").trim().slice(0, 80),
      cookwareId: pickValid(d.cookwareId, KITCHEN_ENUMS.cookware, "wok"),
      ingredientIds: normalizeList(d.ingredientIds, KITCHEN_ENUMS.ingredient, 3, 6, ["pork_belly", "tomato", "egg_raw", "bok_choy"]),
      brothId: pickValid(d.brothId, KITCHEN_ENUMS.broth, "chicken"),
      seasoningIds: normalizeList(d.seasoningIds, KITCHEN_ENUMS.seasoning, 2, 4, ["oil", "salt", "light_soy"]),
      tablewareId: pickValid(d.tablewareId, KITCHEN_ENUMS.tableware, "coral_plate"),
      garnishIds: normalizeList(d.garnishIds, KITCHEN_ENUMS.garnish, 2, 4, ["chopped_scallion", "sesame_top"]),
      menuNote: String(d.menuNote || "趁热吃，莫凉了。").trim().slice(0, 80),
      stepLines: Array.isArray(d.stepLines) && d.stepLines.length >= 5
        ? d.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim(); })
        : ["先挑一口顺手的好锅。", "把荤素食材切配下锅。", "浇汤撒料，大火翻炒出锅气。", "挑一只配得上这道菜的盘子。", "撒上点缀，落款端给你。"],
      sketchSvg: sanitizeSketchSvg(d.sketchSvg, 380, 74)
    };
  }

  async function handleStepRelay(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var stepIndex = Number(p.stepIndex || 0);
    var stepNames = ["选锅具", "选主辅食材入锅", "选汤底与调料翻炒", "选餐盘装盘", "选摆盘点缀与餐签寄语"];
    var sys = "你正在和用户玩「你一步·我一步」中华小厨房接力做菜。严禁 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      KITCHEN_ENUM_HINT_TEXT,
      "【当前画布已有状态】" + JSON.stringify(p.snapshot || {}),
      "【此前接力对话】" + JSON.stringify(p.relayHistory || []),
      "【当前轮到你执行第 " + (stepIndex + 1) + " 步：" + (stepNames[stepIndex] || "自由补充") + "】",
      '请严格输出纯 JSON：{"line":"你边做边说的一句话(18~50字)","cookwareId":"可选","ingredientIds":["可选2~3种"],"brothId":"可选","seasoningIds":["可选2~3种"],"tablewareId":"可选","garnishIds":["可选2~3种"],"dishName":"第5步必填菜名","menuNote":"第5步必填寄语"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    return {
      stepIndex: stepIndex,
      charName: ctx.charObj.name,
      line: String(d.line || "这一步交给我来接手。").trim().slice(0, 90),
      cookwareId: d.cookwareId ? pickValid(d.cookwareId, KITCHEN_ENUMS.cookware, "wok") : "",
      ingredientIds: d.ingredientIds ? normalizeList(d.ingredientIds, KITCHEN_ENUMS.ingredient, 1, 4, ["shrimp", "bok_choy"]) : [],
      brothId: d.brothId ? pickValid(d.brothId, KITCHEN_ENUMS.broth, "chicken") : "",
      seasoningIds: d.seasoningIds ? normalizeList(d.seasoningIds, KITCHEN_ENUMS.seasoning, 1, 4, ["oil", "light_soy"]) : [],
      tablewareId: d.tablewareId ? pickValid(d.tablewareId, KITCHEN_ENUMS.tableware, "coral_plate") : "",
      garnishIds: d.garnishIds ? normalizeList(d.garnishIds, KITCHEN_ENUMS.garnish, 1, 4, ["chopped_scallion", "sesame_top"]) : [],
      dishName: String(d.dishName || "").trim().slice(0, 16),
      menuNote: String(d.menuNote || "").trim().slice(0, 80)
    };
  }

  async function handleCharTaste(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方刚在中华小厨房亲手做了一道菜端给你品尝。请结合具体食材、火候、调味、餐盘与摆盘给出鲜活的品鉴评语（55~110字），严禁“真好吃谢谢你”套话，严禁 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      "【菜品详情快照】" + JSON.stringify(p.snapshot || {}),
      '严格输出纯 JSON：{"comment":"你的品尝评语(55~110字)","score":92,"tag":"四字味觉评语"}'
    ].join("\n\n");

    var raw = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    return {
      charName: ctx.charObj.name,
      comment: String(d.comment || "火候拿捏得颇为妥帖，我记下这个味道了。").trim(),
      score: Math.max(60, Math.min(100, Number(d.score) || 90)),
      tag: String(d.tag || "色香俱全").trim().slice(0, 8)
    };
  }

  async function handleUserFeedbackReply(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方尝了你亲手做的菜后给出了反馈，请以你的人设自然回应（35~85字），严禁 Emoji，纯文本输出。";
    var user = [
      ctx.contextText,
      "【你做的菜】" + String(p.dishName || "家常小炒"),
      "【对方的试吃反馈】" + String(p.feedback || "很好吃！")
    ].join("\n\n");
    var reply = await callLLM([{ role: "system", content: sys }, { role: "user", content: user }]);
    return { charName: ctx.charObj.name, reply: reply || "合你胃口就好，下次还做给你吃。" };
  }

  async function handleSelfTaste(p) {
    var snap = (p && p.snapshot) || {};
    var ings = Array.isArray(snap.ingredients) ? snap.ingredients : [];
    var seas = Array.isArray(snap.seasonings) ? snap.seasonings : [];
    var name = snap.dishName || "自制家常菜";
    var flavor = seas.some(function (s) { return /辣|豆瓣/.test(s); })
      ? "热辣鲜香、锅气十足"
      : seas.some(function (s) { return /糖|番茄/.test(s); })
      ? "酸甜回甘、温润适口"
      : "咸鲜柔和、本味清甜";
    return {
      title: name,
      tag: flavor.slice(0, 4),
      comment: "趁热夹起一筷《" + name + "》入口，" + flavor + "。" + (ings.length > 0 ? ("锅里的" + ings.slice(0, 3).join("、") + "吸足了汤汁，") : "") + "自己掌勺的烟火气最抚人心。"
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
        id: (p && p.id) || ("kitchen_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        spriteDataUrl: String((p && p.spriteDataUrl) || ""),
        kitchenRecipe: (p && p.kitchenRecipe) || null,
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

  async function saveKitchenToBackpack(p) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, error: "未检测到背包存储模块（backpackStore.addItems）" };
    }
    var itemName = String((p && p.name) || "中华小厨房佳肴").trim().slice(0, 32);
    var item = {
      id: "kitchen_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      type: "food",
      price: Math.max(15, Number(p && p.price) || 38),
      merchant: "东汉工坊 · 中华小厨房",
      desc: String((p && p.desc) || "在中华小厨房亲手烹制的手作料理。").slice(0, 180),
      icon: "kitchen",
      image: String((p && p.image) || ""),
      from: String((p && p.from) || "东汉工坊 · 中华小厨房"),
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

  async function sendKitchenToChat(p) {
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
    var itemName = String((p && p.name) || "中华小厨房佳肴").trim();
    var note = String((p && p.note) || "").trim();
    var now = Date.now();
    var d = new Date(now);
    var timeStr = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();

    var msg = {
      id: now + Math.floor(Math.random() * 1000),
      text: "《" + itemName + "》" + (note ? " · " + note : "") + "（东汉工坊 · 中华小厨房纪念图）",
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

  function KitchenWorkshopHostModal(props) {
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
          type: "WORKSHOP_KITCHEN_HOST_SYNC",
          payload: {
            edition: "kitchen",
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

        if (data.type === "WORKSHOP_KITCHEN_CLOSE") {
          if (typeof onClose === "function") onClose();
        } else if (data.type === "WORKSHOP_KITCHEN_REQUEST_SYNC") {
          pushLightSync();
        } else if (data.type === "WORKSHOP_KITCHEN_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_KITCHEN_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_KITCHEN_STEP_RELAY_RESPONSE", requestId: reqId, error: String((e1 && e1.message) || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITCHEN_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_KITCHEN_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_KITCHEN_FULL_MAKE_RESPONSE", requestId: reqId, error: String((e2 && e2.message) || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITCHEN_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_KITCHEN_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_KITCHEN_TASTE_RESPONSE", requestId: reqId, error: String((e3 && e3.message) || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITCHEN_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_KITCHEN_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_KITCHEN_FEEDBACK_RESPONSE", requestId: reqId, error: String((e4 && e4.message) || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITCHEN_SELF_TASTE_REQUEST") {
          var r5 = await handleSelfTaste(p);
          win.postMessage({ type: "WORKSHOP_KITCHEN_SELF_TASTE_RESPONSE", requestId: reqId, result: r5 }, "*");
        } else if (data.type === "WORKSHOP_KITCHEN_SAVE_BACKPACK") {
          var bpRes = await saveKitchenToBackpack(p);
          win.postMessage({ type: "WORKSHOP_KITCHEN_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_KITCHEN_SEND_CHAT") {
          var chRes = await sendKitchenToChat(p);
          win.postMessage({ type: "WORKSHOP_KITCHEN_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_KITCHEN_SAVE_HISTORY") {
          var shRes = await saveHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_KITCHEN_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_KITCHEN_LIST_HISTORY") {
          var lhRes = await listHistoryRecords();
          win.postMessage({ type: "WORKSHOP_KITCHEN_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_KITCHEN_DELETE_HISTORY") {
          var dhRes = await deleteHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_KITCHEN_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-kitchen-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#FFF9F2",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 中华小厨房",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FFF9F2"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("kitchen", {
        title: "中华小厨房",
        subtitle: "备菜掌勺 · 共创",
        icon: "kitchen",
        status: "ready",
        component: KitchenWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopKitchenBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    KITCHEN_ENUMS: KITCHEN_ENUMS,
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
    saveKitchenToBackpack: saveKitchenToBackpack,
    sendKitchenToChat: sendKitchenToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

