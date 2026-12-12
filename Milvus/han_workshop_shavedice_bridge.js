/**
 * Milvus/han_workshop_shavedice_bridge.js
 * 「东汉工坊 · 冰沙工坊（夏日冰菓室 · 冰沙实验室）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("shavedice", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./冰沙.html">，通过 postMessage 双向 RPC 兼容 file:// 与 http://
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道冰沙枚举（2 画风 / 4 场景 / 20 搅拌原材 / 6 质地参数 / 8 器皿 / 5 冰丘 / 5 淋酱方式 / 7 淋酱风味 / 13 顶部装饰）+ 手绘 SVG 落款清洗
 * 5. 独立历史库 milvus_han_workshop_shavedice_idb + 存入行囊 backpackStore.addItems + 传讯画框转发 chatHistoryStore.saveMessage
 * 6. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000442";
  var PAGE_SRC = encodeURI("./冰沙.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_shavedice_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var SHAVEDICE_ENUMS = {
    artStyle: ["watercolor", "crystal"],
    scene: ["watercolor_paper", "crystal_studio", "sakura_breeze", "summer_sea"],
    rawIngredient: [
      "strawberry", "mango", "blueberry", "lemon", "tangerine", "kiwi", "watermelon", "white_peach", "matcha_leaf", "blue_curacao",
      "cube_ice", "crushed_ice", "snowflake_ice", "kakigori_shaved",
      "pure_milk", "thick_yogurt", "coconut_milk", "choco_milk", "clear_soda", "orange_juice"
    ],
    cup: [
      "crystal_coupe", "ceramic_cone", "v_martini_glass", "citrus_wood_bowl",
      "fluted_matcha_bowl", "scallop_pedestal", "ribbed_foot_bowl", "pastel_taper_cup"
    ],
    mound: ["kakigori_peak", "round_dome", "double_wave", "swirl_soft", "flat_smooth"],
    drizzleMode: ["top_ombre", "half_split", "zigzag_ribbon", "cream_cap", "free_hand"],
    drizzleColor: [
      "strawberry_jam", "blue_sky_syrup", "matcha_syrup", "mango_puree",
      "blueberry_jam", "choco_fudge", "condensed_milk"
    ],
    topping: [
      "mango_scoop", "mint_sprout", "blueberry_pile", "wafer_rolls", "cloud_marshmallows",
      "star_jellies", "lemon_wheels", "tangerine_wedges", "red_bean_mound",
      "shiratama_mochi", "mango_dice_scatter", "choco_almond_nuts", "striped_straw"
    ]
  };

  var SHAVEDICE_ENUM_HINT_TEXT =
    "【夏日冰菓室 · 冰沙工坊 6 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 画风 artStyle：watercolor(水彩手绘描边) / crystal(晶透玻璃盏)\n" +
    "- 场景 sceneId：watercolor_paper(水彩棉纸) / crystal_studio(晶透白棚) / sakura_breeze(樱粉微风) / summer_sea(海盐薄荷)\n" +
    "- 搅拌原材 rawIngredientIds（数组 3~5 种，建议 鲜果/茶露 + 冰形 + 奶液基底 合理混搭）：\n" +
    "  * 鲜果茶露：strawberry(红颜草莓) / mango(台农金芒) / blueberry(蓝莓鲜果) / lemon(香水柠檬) / tangerine(蜜柑橘瓣) / kiwi(翠玉猕猴桃) / watermelon(沙瓤西瓜) / white_peach(阳山水蜜桃) / matcha_leaf(宇治抹茶萃) / blue_curacao(蓝柑云朵露)\n" +
    "  * 冰形：cube_ice(棱角大方冰) / crushed_ice(晶莹碎冰粒) / snowflake_ice(绵密雪花冰) / kakigori_shaved(日式手摇刨冰)\n" +
    "  * 奶液基底：pure_milk(北海道牛乳) / thick_yogurt(希腊浓酸奶) / coconut_milk(鲜榨椰乳) / choco_milk(醇黑可可乳) / clear_soda(冰镇气泡水) / orange_juice(鲜榨甜橙汁)\n" +
    "- 质地参数 slushState（每项 25~95 整数）：iceRatio(冰晶占比) / fruitRatio(果肉密度) / liquidRatio(柔滑液感) / particleSize(冰粒粗细) / smoothness(绵密细腻度) / thickness(雪顶堆叠高度)\n" +
    "- 器皿 cupId：crystal_coupe(宽口琉璃冰盏) / ceramic_cone(灰陶手作斜碗) / v_martini_glass(锥形琉璃高脚杯) / citrus_wood_bowl(雕花柠檬木钵) / fluted_matcha_bowl(绿釉菊瓣竖纹钵) / scallop_pedestal(花瓣棱线高脚盏) / ribbed_foot_bowl(扇棱底座琉璃碗) / pastel_taper_cup(浅彩敞口甜品碗)\n" +
    "- 冰丘堆型 moundId：kakigori_peak(高耸刨冰雪峰) / round_dome(圆润绵密雪丘) / double_wave(双层云朵叠峰) / swirl_soft(奶昔旋涡软顶) / flat_smooth(微隆平铺冰面)\n" +
    "- 三层渐变 hasThreeLayers：true 或 false\n" +
    "- 淋酱方式 drizzleMode：top_ombre(雪顶渐变浇淋) / half_split(左右双拼浇淋) / zigzag_ribbon(Z字丝带淋酱) / cream_cap(厚奶盖淋巧克力) / free_hand(手绘果酱纹路)\n" +
    "- 淋酱风味 drizzleColorId：strawberry_jam(草莓红果酱) / blue_sky_syrup(晴空蓝柑露) / matcha_syrup(宇治浓抹茶) / mango_puree(金煌芒果汁) / blueberry_jam(野蓝莓果酱) / choco_fudge(醇黑巧克力酱) / condensed_milk(香浓白炼乳)\n" +
    "- 顶部装饰 toppingIds（数组 2~4 种，层次饱满）：mango_scoop(大球芒果冰淇淋) / mint_sprout(鲜嫩双叶薄荷尖) / blueberry_pile(蓝莓鲜果簇) / wafer_rolls(双根巧克力脆卷) / cloud_marshmallows(立体云朵棉花糖) / star_jellies(金黄星星软糖) / lemon_wheels(鲜切柠檬圆片) / tangerine_wedges(饱满蜜橘果瓣) / red_bean_mound(蜜煮红豆沙堆) / shiratama_mochi(双颗白玉汤圆) / mango_dice_scatter(金芒鲜果丁簇) / choco_almond_nuts(可可球与扁桃仁) / striped_straw(复古条纹长吸管)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与冰菓手艺法则（非常重要）】\n" +
    "1. 请结合你的角色配置、世界书、记忆胶囊与近期传讯关系，判断你对收礼人的情感温度：\n" +
    "   - 若你是爱慕、偏爱、珍视或宠溺对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会为喜欢的人暗自下足功夫——挑雅致器皿、配三层渐变冰沙、淋匀果酱、叠齐 2~4 种呼应风味的顶饰，绝不敷衍！\n" +
    "   - 清冷雅致型：watercolor_paper/crystal_studio + fluted_matcha_bowl/scallop_pedestal + matcha_leaf/white_peach/snowflake_ice + top_ombre + shiratama_mochi/mint_sprout/red_bean_mound。\n" +
    "   - 热烈宠溺型：sakura_breeze/summer_sea + crystal_coupe/ribbed_foot_bowl + strawberry/mango/pure_milk + cream_cap/half_split + mango_scoop/wafer_rolls/cloud_marshmallows/mango_dice_scatter。\n" +
    "2. 仅当你们关系疏离或冷战赌气时，才可选偏克制极简的配比；常规务必色泽分明、层次丰盈。";

  var visionUnsupportedSession = false;

  // ==================== 1. 工具与清洗函数 ====================

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function normalizeRawIngredients(raw) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i] : (raw[i] && raw[i].id);
        if (id && SHAVEDICE_ENUMS.rawIngredient.indexOf(id) >= 0 && out.indexOf(id) < 0) {
          out.push(id);
          if (out.length >= 6) break;
        }
      }
    }
    if (out.length < 2) {
      return ["strawberry", "snowflake_ice", "pure_milk"];
    }
    return out;
  }

  function normalizeToppings(raw) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i] : (raw[i] && raw[i].id);
        if (id && SHAVEDICE_ENUMS.topping.indexOf(id) >= 0 && out.indexOf(id) < 0) {
          out.push(id);
          if (out.length >= 4) break;
        }
      }
    }
    return out.length > 0 ? out : ["mint_sprout", "shiratama_mochi"];
  }

  function normalizeSlushState(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    return {
      iceRatio: clampNum(r.iceRatio, 20, 95, 65),
      fruitRatio: clampNum(r.fruitRatio, 20, 95, 74),
      liquidRatio: clampNum(r.liquidRatio, 20, 95, 48),
      particleSize: clampNum(r.particleSize, 15, 90, 35),
      smoothness: clampNum(r.smoothness, 25, 98, 78),
      thickness: clampNum(r.thickness, 30, 95, 80)
    };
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
    var w = width || 340;
    var h = height || 66;
    if (!/xmlns\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (!/viewBox\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg viewBox="0 0 ' + w + " " + h + '"');
    s = s.replace(/(<svg[^>]*?)\s+width\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/(<svg[^>]*?)\s+height\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/<svg/i, '<svg width="' + w + '" height="' + h + '"');
    return s;
  }

  function parseJsonFromLLM(text) {
    var s = String(text || "").trim();
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    var first = s.indexOf("{");
    var last = s.lastIndexOf("}");
    if (first >= 0 && last > first) s = s.slice(first, last + 1);
    try {
      return JSON.parse(s);
    } catch (_) {
      var fixed = s.replace(/,\s*([}\]])/g, "$1");
      try { return JSON.parse(fixed); } catch (_2) { return null; }
    }
  }

  // ==================== 2. han-avatar-delivery 名士与头像 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || c.nickname || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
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

  async function resolveCharAvatar(rawObj) {
    if (!rawObj) return "";
    var name = String(rawObj.name || rawObj.nickname || "").trim();
    var xiuyiMap = {};
    try { if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {}); } catch (_) {}
    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (rawObj.id !== undefined && rawObj.id !== null) {
        keys.push(rawObj.id);
        var sid = String(rawObj.id);
        if (keys.indexOf(sid) === -1) keys.push(sid);
        if (/^\d+$/.test(sid)) { var nid = Number(sid); if (keys.indexOf(nid) === -1) keys.push(nid); }
      }
      if (rawObj.avatarId && keys.indexOf(rawObj.avatarId) === -1) keys.push(rawObj.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try { var val = await global.avatarStore.get(keys[i]); if (isUsableAvatarUrl(val)) return val; } catch (_) {}
      }
    }
    if (isUsableAvatarUrl(rawObj.avatar)) return rawObj.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  async function loadAllCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) rawList = global.__T8_LIVE_CHATS;
    if (rawList.length === 0 && global.localStorage) rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);

    var singles = rawList.filter(isValidSingleCharacter);
    var out = [];
    for (var i = 0; i < singles.length; i++) {
      var c = singles[i];
      var av = await resolveCharAvatar(c);
      out.push({
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || c.nickname || (c.profile && c.profile.name)).trim(),
        avatar: av,
        rawObj: c
      });
    }
    return out;
  }

  // ==================== 3. 七维上下文采集（严格读取记忆胶囊） ====================

  async function readCompanionMemoryText(charIdStr) {
    var parts = [];
    var budget = 1550;
    try {
      var eng = global.CompanionMemoryEngine;
      if (!eng) return "";
      var capsules = typeof eng.getCapsules === "function" ? await eng.getCapsules(String(charIdStr)) : [];
      if (Array.isArray(capsules) && capsules.length) {
        var pinned = capsules.filter(function (c) { return c && c.pinned === true; });
        var normal = capsules.filter(function (c) { return c && !c.pinned; }).slice(0, 6);
        var ordered = pinned.concat(normal);
        for (var i = 0; i < ordered.length; i++) {
          var cap = ordered[i];
          var line = (cap.pinned ? "[置顶记忆胶囊] " : "[记忆胶囊] ") + String(cap.title || cap.topic || "") + "：" + String(cap.summary || cap.content || cap.text || "").trim();
          if (line.length > 260) line = line.slice(0, 260) + "...";
          if (parts.join("\n").length + line.length <= budget) parts.push(line);
        }
      }
      if (parts.join("\n").length < budget - 180 && typeof eng.dbGetAllByChar === "function") {
        var sumStore = eng.STORE_SUMMARIES || "summaries";
        var sums = await eng.dbGetAllByChar(sumStore, String(charIdStr));
        if (Array.isArray(sums)) {
          var recentSums = sums.filter(function (s) { return s && !s.archived; }).slice(-3);
          for (var j = 0; j < recentSums.length; j++) {
            var sl = "[分段日总结] " + String(recentSums[j].summary || recentSums[j].content || "").trim().slice(0, 220);
            if (parts.join("\n").length + sl.length <= budget) parts.push(sl);
          }
        }
      }
    } catch (_) {}
    return parts.join("\n");
  }

  async function collectCharacterFullContext(charId) {
    var chars = await loadAllCharacters();
    var target = chars.find(function (c) { return String(c.id) === String(charId); }) || chars[0] || null;
    if (!target) {
      return {
        charObj: { id: "default", idStr: "default", name: "冰菓名士", avatar: "" },
        systemContext: "你是绣衣楼一位温润细心的名士，正与用户共制夏日冰沙。"
      };
    }

    var raw = target.rawObj || {};
    var p = raw.profile || {};
    var extraSettings = {};
    try {
      var allCfg = safeJsonParse(global.localStorage && global.localStorage.getItem("character_settings") || "{}", {});
      extraSettings = allCfg[target.idStr] || allCfg[target.name] || {};
    } catch (_) {}

    // 1. 角色 6 维配置
    var charLines = [
      "【角色身份与六维设定（最高优先级）】",
      "- 姓名与ID：" + target.name + "（ID：" + target.idStr + "）",
      (p.mbti || raw.mbti || extraSettings.mbti) ? ("- MBTI：" + (p.mbti || raw.mbti || extraSettings.mbti)) : "",
      (p.zodiac || p.constellation || raw.zodiac || extraSettings.zodiac) ? ("- 星座：" + (p.zodiac || p.constellation || raw.zodiac || extraSettings.zodiac)) : "",
      (p.speechStyle || raw.speechStyle || extraSettings.speechStyle) ? ("- 语言风格：" + (p.speechStyle || raw.speechStyle || extraSettings.speechStyle)) : "",
      (p.personality || raw.personality || raw.persona || extraSettings.personality) ? ("- 性格特点：" + String(p.personality || raw.personality || raw.persona || extraSettings.personality).slice(0, 320)) : "",
      (p.background || raw.background || raw.setting || extraSettings.background) ? ("- 个人背景：" + String(p.background || raw.background || raw.setting || extraSettings.background).slice(0, 360)) : ""
    ].filter(Boolean);

    // 2. 玩家身份配置库
    var userLines = [];
    try {
      var personas = safeJsonParse(global.localStorage && global.localStorage.getItem("user_personas") || "[]", []);
      var activePid = global.localStorage && (global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id") || "");
      var up = Array.isArray(personas) ? (personas.find(function (x) { return x && String(x.id) === String(activePid); }) || personas[0]) : null;
      if (up) {
        userLines.push("【玩家身份设定】");
        if (up.name) userLines.push("- 称呼：" + up.name);
        if (up.identity || up.role) userLines.push("- 身份：" + (up.identity || up.role));
        if (up.personality) userLines.push("- 性格：" + String(up.personality).slice(0, 160));
        if (up.background) userLines.push("- 背景：" + String(up.background).slice(0, 180));
      }
    } catch (_) {}

    // 3. 情侣空间亲密关系提示
    var coupleLine = "";
    try {
      var cpPartner = global.localStorage && (global.localStorage.getItem("couple_space_partner") || global.localStorage.getItem("couple_partner_id") || "");
      if (cpPartner && (String(cpPartner).indexOf(target.idStr) !== -1 || String(cpPartner).indexOf(target.name) !== -1)) {
        coupleLine = "【亲密关系】你与用户已在情侣空间结伴，彼此亲昵珍视。";
      }
    } catch (_) {}

    // 4. 开启的世界书
    var wbText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        wbText = String(global.getWorldBookContext() || "").slice(0, 1500);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        if (Array.isArray(wbData)) {
          wbText = wbData
            .filter(function (w) { return w && w.enable !== false && w.enabled !== false; })
            .map(function (w) { return (w.title || w.name || "") + "：" + String(w.content || w.text || ""); })
            .join("\n").slice(0, 1500);
        }
      }
    } catch (_) {}

    // 5. 严格记忆胶囊（CompanionMemoryEngine）
    var memText = await readCompanionMemoryText(target.idStr);

    // 6. 传讯近 15 条上下文
    var recentChatText = "";
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var histRes = await global.chatHistoryStore.getMessages(target.id, 1, 20);
        var histArr = Array.isArray(histRes) ? histRes : ((histRes && Array.isArray(histRes.messages)) ? histRes.messages : []);
        recentChatText = histArr
          .filter(function (m) { return m && m.text && String(m.text).indexOf("data:image") === -1; })
          .slice(-15)
          .map(function (m) { return (m.isMe ? "用户" : target.name) + "：" + String(m.text).slice(0, 120); })
          .join("\n");
      }
    } catch (_) {}

    var blocks = [charLines.join("\n")];
    if (userLines.length) blocks.push(userLines.join("\n"));
    if (coupleLine) blocks.push(coupleLine);
    if (wbText) blocks.push("【已开启世界书】\n" + wbText);
    if (memText) blocks.push("【记忆胶囊】\n" + memText);
    if (recentChatText) blocks.push("【近期传讯对话】\n" + recentChatText);

    return {
      charObj: target,
      systemContext: blocks.join("\n\n")
    };
  }

  // ==================== 4. 双轨视觉 LLM 调用 ====================

  function invokeLLM(systemPrompt, userText, imageDataUrl) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("当前未检测到 AI 接口 sendToLLM"));
        return;
      }

      function runRequest(withImage) {
        var userContent = (withImage && imageDataUrl && !visionUnsupportedSession)
          ? [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: imageDataUrl } }
            ]
          : userText;
        var messages = [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent }
        ];
        var settled = false;
        var timer = setTimeout(function () {
          if (!settled) { settled = true; reject(new Error("名士思索超时，请稍后再试")); }
        }, 55000);

        try {
          global.sendToLLM(
            messages,
            { disableMCP: true, temperature: 0.85, top_p: 0.92 },
            function (reply) {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(String(reply || ""));
            },
            function (err) {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (withImage && imageDataUrl && !visionUnsupportedSession) {
                visionUnsupportedSession = true;
                runRequest(false);
              } else {
                reject(new Error((err && err.message) || String(err || "AI 调用失败")));
              }
            }
          );
        } catch (e) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            if (withImage && imageDataUrl && !visionUnsupportedSession) {
              visionUnsupportedSession = true;
              runRequest(false);
            } else {
              reject(e);
            }
          }
        }
      }

      runRequest(!!imageDataUrl);
    });
  }

  // ==================== 5. 三大 AI 共创编排 ====================

  async function handleCharTaste(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      "你正在「东汉工坊 · 冰沙工坊（夏日冰菓室）」里品尝用户亲手为你调制的冰沙。\n" +
      "要求：严格贴合你的人设与语言风格，点评具体的原材风味、冰晶质地、淋酱层次与顶部装饰或纪念卡题字，严禁空洞套话，严禁使用 Emoji。\n" +
      '只输出一个 JSON 对象：{"moodTag":"4字情绪标签","review":"60~120字细致品尝点评","quote":"15~35字一句点睛结语"}';
    var usr =
      "用户为你做的冰沙配方快照：\n" + JSON.stringify(p.recipeSnapshot || {}, null, 2) +
      "\n卡片标题：" + (p.title || "") + "，寄语：" + (p.msg || "");
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      moodTag: String(parsed.moodTag || "清凉惬意").slice(0, 10),
      review: String(parsed.review || raw || "这一碗冰沙层次分明，果香与碎冰在舌尖化开，暑气顿时消了大半。").slice(0, 320),
      quote: String(parsed.quote || "能与你共分这一碗夏冰，甚好。").slice(0, 90)
    };
  }

  async function handleStepRelay(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var curStep = clampNum(p.currentStep, 0, 5, 0);
    var sys =
      ctx.systemContext + "\n\n" +
      SHAVEDICE_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "你正在与用户进行「你一步 · TA一步」冰沙接力共创，当前轮到你执行第 " + (curStep + 1) + " 步（索引 " + curStep + "）。严禁使用 Emoji。\n" +
      "请只输出一个合法 JSON 对象：\n" +
      '{"step":' + curStep + ',"line":"你做这一步时以第一人称说的话（20~55字）","reason":"选料或调校心意（12~30字）",' +
      '"artStyle":"watercolor或crystal","sceneId":"合法sceneId","rawIngredientIds":["3~5个合法原材ID"],' +
      '"slushState":{"iceRatio":65,"fruitRatio":75,"liquidRatio":50,"particleSize":35,"smoothness":78,"thickness":82},' +
      '"cupId":"合法cupId","moundId":"合法moundId","hasThreeLayers":true,' +
      '"drizzleMode":"合法drizzleMode","drizzleColorId":"合法drizzleColorId","toppingIds":["2~4个合法toppingId"],' +
      '"cardTitle":"若为最后一步则起雅致碗名","cardMsg":"若为最后一步则写一句手账赠言","sketchSvg":"若为最后一步可附340x66极简手绘落款SVG，否则留空"}';
    var usr =
      "当前画布配方快照：" + JSON.stringify(p.recipeSnapshot || {}) + "\n" +
      "此前接力记录：" + JSON.stringify((p.relayHistory || []).slice(-6));
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      step: curStep,
      line: String(parsed.line || "这一步交给我来调配，保准合你心意。").slice(0, 120),
      reason: String(parsed.reason || "依你口味细心斟酌。").slice(0, 80),
      artStyle: pickValid(parsed.artStyle, SHAVEDICE_ENUMS.artStyle, "watercolor"),
      sceneId: pickValid(parsed.sceneId, SHAVEDICE_ENUMS.scene, "watercolor_paper"),
      rawIngredientIds: normalizeRawIngredients(parsed.rawIngredientIds),
      slushState: normalizeSlushState(parsed.slushState),
      cupId: pickValid(parsed.cupId, SHAVEDICE_ENUMS.cup, "crystal_coupe"),
      moundId: pickValid(parsed.moundId, SHAVEDICE_ENUMS.mound, "kakigori_peak"),
      hasThreeLayers: parsed.hasThreeLayers !== false,
      drizzleMode: pickValid(parsed.drizzleMode, SHAVEDICE_ENUMS.drizzleMode, "top_ombre"),
      drizzleColorId: pickValid(parsed.drizzleColorId, SHAVEDICE_ENUMS.drizzleColor, "strawberry_jam"),
      toppingIds: normalizeToppings(parsed.toppingIds),
      cardTitle: String(parsed.cardTitle || "").slice(0, 24),
      cardMsg: String(parsed.cardMsg || "").slice(0, 120),
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 340, 66)
    };
  }

  async function handleCharFullMake(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      SHAVEDICE_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "现在进入「TA 做 · 我尝」模式：由你从头到尾亲手为用户调制一碗专属夏日冰沙。\n" +
      "要求：\n" +
      "1. 一次性输出 6 步完整合法配方 + 开场白 introNote + 6 条对应每一步（0选料投冰/1旋涡搅拌/2质地调校/3装杯堆雪/4淋酱分层/5装饰封存）的选料台词 stepLines[6] 与简短心意理由 stepReasons[6]。\n" +
      "2. 必须附带一幅极简手绘风格落款简笔画 sketchSvg（尺寸 viewBox=\"0 0 340 66\"，细线炭墨或暖果色，透明底，不含任何文字标签或白底矩形）。\n" +
      "3. 全程严禁使用 Emoji，只输出一个严格 JSON 对象：\n" +
      '{"introNote":"开场白（20~45字）","artStyle":"watercolor或crystal","sceneId":"合法sceneId",' +
      '"rawIngredientIds":["3~5个合法原材ID"],"slushState":{"iceRatio":65,"fruitRatio":75,"liquidRatio":50,"particleSize":35,"smoothness":78,"thickness":82},' +
      '"cupId":"合法cupId","moundId":"合法moundId","hasThreeLayers":true,"drizzleMode":"合法drizzleMode","drizzleColorId":"合法drizzleColorId",' +
      '"toppingIds":["2~4个合法toppingId"],"cardTitle":"雅致碗名（4~12字）","cardTo":"致：...","cardMsg":"手账赠言（25~65字）",' +
      '"stepLines":["第1步台词","第2步台词","第3步台词","第4步台词","第5步台词","第6步台词"],' +
      '"stepReasons":["第1步选料心意","第2步心意","第3步心意","第4步心意","第5步心意","第6步心意"],' +
      '"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 340 66\\">...</svg>"}';
    var usr = "请结合你对用户的了解与当下心境，为 TA 亲手调制一碗最合心意的夏日冰沙。";
    var raw = await invokeLLM(sys, usr, "");
    var parsed = parseJsonFromLLM(raw) || {};

    var stepLines = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 6
      ? parsed.stepLines.slice(0, 6).map(function (x) { return String(x || "").slice(0, 110); })
      : [
          "先挑几样新鲜合口的果材与冰块投进冰筒。",
          "细细搅打匀实，让果香完全裹进冰沙里。",
          "调好冰晶粗细与绵密度，入口才不至于太硬。",
          "挑一只称手雅致的冰盏，把雪丘堆得饱满些。",
          "沿雪顶缓缓淋下果酱，让色泽顺着冰纹晕开。",
          "最后添上顶饰落款，这一碗夏日冰菓便成了。"
        ];
    var stepReasons = Array.isArray(parsed.stepReasons) && parsed.stepReasons.length >= 6
      ? parsed.stepReasons.slice(0, 6).map(function (x) { return String(x || "").slice(0, 70); })
      : ["精选鲜果与冰底", "细打融合果香", "拿捏绵密口感", "择器堆叠雪峰", "淋酱点染层次", "点缀收尾落款"];

    return {
      charName: ctx.charObj.name,
      introNote: String(parsed.introNote || "暑热难消，我来替你亲手打一碗冰沙。").slice(0, 100),
      artStyle: pickValid(parsed.artStyle, SHAVEDICE_ENUMS.artStyle, "watercolor"),
      sceneId: pickValid(parsed.sceneId, SHAVEDICE_ENUMS.scene, "watercolor_paper"),
      rawIngredientIds: normalizeRawIngredients(parsed.rawIngredientIds),
      slushState: normalizeSlushState(parsed.slushState),
      cupId: pickValid(parsed.cupId, SHAVEDICE_ENUMS.cup, "fluted_matcha_bowl"),
      moundId: pickValid(parsed.moundId, SHAVEDICE_ENUMS.mound, "kakigori_peak"),
      hasThreeLayers: parsed.hasThreeLayers !== false,
      drizzleMode: pickValid(parsed.drizzleMode, SHAVEDICE_ENUMS.drizzleMode, "top_ombre"),
      drizzleColorId: pickValid(parsed.drizzleColorId, SHAVEDICE_ENUMS.drizzleColor, "matcha_syrup"),
      toppingIds: normalizeToppings(parsed.toppingIds),
      cardTitle: String(parsed.cardTitle || (ctx.charObj.name + "特调冰菓")).slice(0, 24),
      cardTo: String(parsed.cardTo || "致：共度盛夏之人").slice(0, 24),
      cardMsg: String(parsed.cardMsg || "愿这一碗碎冰清甜，替你拂去半分暑意。").slice(0, 120),
      stepLines: stepLines,
      stepReasons: stepReasons,
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 340, 66)
    };
  }

  async function handleUserFeedbackReply(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      "用户刚刚品尝了你亲手做的冰沙《" + (p.title || "夏日冰沙") + "》，并写下了试吃反馈。\n" +
      "请严格按你的人设与语言风格给出简短真挚的二次回应（30~85字），严禁使用 Emoji。";
    var usr = "用户的试吃反馈：「" + String(p.feedback || "很好吃，清凉解暑！").slice(0, 200) + "」";
    var reply = await invokeLLM(sys, usr, "");
    return {
      charName: ctx.charObj.name,
      reply: String(reply || "合你口味便好，下回想吃什么风味再告诉我。").trim().slice(0, 180)
    };
  }

  async function handleSommelierTaste(payload) {
    var p = payload || {};
    var sysPrompt = String(p.sysPrompt || "").trim();
    var userPrompt = String(p.userPrompt || "").trim();
    if (!sysPrompt || !userPrompt) {
      throw new Error("缺少品鉴提示词");
    }
    var rawText = await invokeLLM(sysPrompt, userPrompt, p.imageDataUrl || "");
    return {
      rawText: String(rawText || "")
    };
  }

  // ==================== 6. 独立历史 IndexedDB ====================

  var _histDbPromise = null;
  function openHistoryDB() {
    if (!global.indexedDB) return Promise.resolve(null);
    if (_histDbPromise) return _histDbPromise;
    _histDbPromise = new Promise(function (resolve) {
      try {
        var req = global.indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VER);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(HISTORY_STORE)) {
            db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
    return _histDbPromise;
  }

  async function saveShavedIceHistoryRecord(rec) {
    try {
      var db = await openHistoryDB();
      if (!db) return { ok: false, error: "IndexedDB 不可用" };
      var item = Object.assign({
        id: "shavedice_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        createdAt: Date.now()
      }, rec || {});
      return await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readwrite");
        tx.objectStore(HISTORY_STORE).put(item);
        tx.oncomplete = function () { resolve({ ok: true, id: item.id }); };
        tx.onerror = function () { resolve({ ok: false, error: "保存历史失败" }); };
      });
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function listShavedIceHistoryRecords() {
    try {
      var db = await openHistoryDB();
      if (!db) return { ok: true, records: [] };
      return await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readonly");
        var req = tx.objectStore(HISTORY_STORE).getAll();
        req.onsuccess = function () {
          var arr = Array.isArray(req.result) ? req.result : [];
          arr.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          resolve({ ok: true, records: arr.slice(0, 60) });
        };
        req.onerror = function () { resolve({ ok: true, records: [] }); };
      });
    } catch (_) {
      return { ok: true, records: [] };
    }
  }

  async function deleteShavedIceHistoryRecord(id) {
    try {
      var db = await openHistoryDB();
      if (!db || !id) return { ok: false };
      return await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readwrite");
        tx.objectStore(HISTORY_STORE).delete(id);
        tx.oncomplete = function () { resolve({ ok: true }); };
        tx.onerror = function () { resolve({ ok: false }); };
      });
    } catch (_) {
      return { ok: false };
    }
  }

  // ==================== 7. 存入行囊 & 转发传讯画框 ====================

  async function saveShavedIceToBackpack(payload) {
    try {
      var p = payload || {};
      if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
        return { ok: false, error: "未检测到背包存储 backpackStore" };
      }
      var item = {
        id: "bp_shavedice_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: String(p.name || p.title || "夏日冰菓").slice(0, 32),
        category: "东汉工坊",
        desc: String(p.desc || p.msg || "东汉工坊 · 冰沙工坊手作纪念").slice(0, 160),
        icon: "shavedice",
        image: p.image || p.thumbDataUrl || "",
        from: String(p.from || "冰沙工坊"),
        createdAt: Date.now()
      };
      await global.backpackStore.addItems([item]);
      return { ok: true, item: item };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function sendShavedIceToChat(payload) {
    try {
      var p = payload || {};
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
        return { ok: false, error: "未检测到传讯存储 chatHistoryStore" };
      }
      var chars = await loadAllCharacters();
      var target = chars.find(function (c) { return String(c.id) === String(p.charId); });
      if (!target) return { ok: false, error: "未找到指定的传讯名士" };

      var now = Date.now();
      var d = new Date(now);
      var timeStr = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();
      var itemName = String(p.title || p.name || "夏日冰菓").slice(0, 32);
      var note = String(p.note || "").trim().slice(0, 120);
      var thumbDataUrl = p.image || p.thumbDataUrl || "";
      if (!thumbDataUrl) return { ok: false, error: "纪念图尚未生成" };

      var msg = {
        id: now + Math.floor(Math.random() * 1000),
        text: "《" + itemName + "》" + (note ? " · " + note : "") + "（东汉工坊手作纪念图）",
        content: thumbDataUrl,
        type: "image",
        isEmoji: false,
        isMe: true,
        time: timeStr,
        timestamp: now
      };

      // 严格保留原始 target.id 类型（数字 ID 绝不强转字符串）
      await global.chatHistoryStore.saveMessage(target.id, msg);

      try {
        var listRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
        if (listRaw) {
          var list = safeJsonParse(listRaw, null);
          if (Array.isArray(list)) {
            var nextList = list.map(function (c) {
              return c && String(c.id) === String(target.id)
                ? Object.assign({}, c, { lastMessage: msg.text, lastTime: timeStr, time: timeStr, updatedAt: now })
                : c;
            });
            global.localStorage.setItem("t8_chat_list", JSON.stringify(nextList));
          }
        }
      } catch (_) {}

      try {
        if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
          global.dispatchEvent(new global.CustomEvent("milvus-chat-updated", { detail: { chatId: target.id } }));
          global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { chatId: target.id } }));
          global.dispatchEvent(new global.CustomEvent("reloadChats"));
        }
      } catch (_) {}

      return { ok: true, charName: target.name };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  // ==================== 8. 全屏 iframe 宿主组件 & 热插拔注册 ====================

  function ShavedIceWorkshopHostModal(props) {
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
          type: "WORKSHOP_CAKE_HOST_SYNC",
          payload: {
            edition: "shavedice",
            characters: chars.map(function (c) {
              return { id: c.id, name: c.name, avatar: c.avatar };
            })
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

        if (data.type === "WORKSHOP_CAKE_CLOSE") {
          if (typeof onClose === "function") onClose();
        } else if (data.type === "WORKSHOP_CAKE_REQUEST_SYNC") {
          pushLightSync();
        } else if (data.type === "WORKSHOP_CAKE_STEP_RELAY_REQUEST") {
          try {
            var res1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_CAKE_STEP_RELAY_RESPONSE", requestId: reqId, result: res1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_CAKE_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_FULL_MAKE_REQUEST") {
          try {
            var res2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_CAKE_FULL_MAKE_RESPONSE", requestId: reqId, result: res2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_CAKE_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_TASTE_REQUEST") {
          try {
            var res3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_CAKE_TASTE_RESPONSE", requestId: reqId, result: res3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_CAKE_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_FEEDBACK_REQUEST") {
          try {
            var res4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_CAKE_FEEDBACK_RESPONSE", requestId: reqId, result: res4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_CAKE_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_SHAVEDICE_SOMMELIER_REQUEST") {
          try {
            var resSomm = await handleSommelierTaste(p);
            win.postMessage({ type: "WORKSHOP_SHAVEDICE_SOMMELIER_RESPONSE", requestId: reqId, result: resSomm }, "*");
          } catch (eSomm) {
            win.postMessage({ type: "WORKSHOP_SHAVEDICE_SOMMELIER_RESPONSE", requestId: reqId, error: String(eSomm && eSomm.message || eSomm) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_SAVE_BACKPACK") {
          var bpRes = await saveShavedIceToBackpack(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SEND_CHAT") {
          var chRes = await sendShavedIceToChat(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SAVE_HISTORY") {
          var shRes = await saveShavedIceHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_LIST_HISTORY") {
          var lhRes = await listShavedIceHistoryRecords();
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_DELETE_HISTORY") {
          var dhRes = await deleteShavedIceHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-shavedice-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#F5F1E9",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 冰沙工坊（夏日冰菓室）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F5F1E9"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("shavedice", {
        title: "冰沙工坊",
        subtitle: "夏日冰菓室 · 共创",
        icon: "shavedice",
        status: "ready",
        component: ShavedIceWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopShavedIceBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    SHAVEDICE_ENUMS: SHAVEDICE_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveShavedIceHistoryRecord: saveShavedIceHistoryRecord,
    listShavedIceHistoryRecords: listShavedIceHistoryRecords,
    deleteShavedIceHistoryRecord: deleteShavedIceHistoryRecord,
    saveShavedIceToBackpack: saveShavedIceToBackpack,
    sendShavedIceToChat: sendShavedIceToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

