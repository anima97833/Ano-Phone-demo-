/**
 * Milvus/han_workshop_pastry_bridge.js
 * 「东汉工坊 · 糕点工坊（古法点心局 · Han Pastry Atelier）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("pastry", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./糕点工坊.html">（外层 touchAction: "manipulation" 杜绝移动端卡死）
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 10 大类古法点心枚举 + 手绘 380x74 SVG 落款清洗 + 自尝品鉴 RPC
 * 5. 独立历史库 milvus_han_workshop_pastry_idb + 存入行囊 backpackStore.addItems + 传讯画框转发 chatHistoryStore.saveMessage
 * 6. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000448";
  var PAGE_SRC = encodeURI("./糕点工坊.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_pastry_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var PASTRY_ENUMS = {
    pastry: [
      "mung_bean", "osmanthus_cake", "peach_blossom", "lotus_pastry", "glutinous_ball",
      "longevity_peach", "dingsheng_cake", "fa_gao", "water_chestnut", "thousand_layer",
      "crystal_cake", "kidney_bean", "cloud_slice", "chongyang_cake", "chrysanthemum_pastry",
      "butterfly_pastry", "tangyuan", "sesame_ball", "lv_da_gun", "bean_bun"
    ],
    doughColor: [
      "rice_white", "bean_red", "osmanthus_yellow", "rose_pink", "matcha_green",
      "lotus_cream", "purple_rice", "jujube_brown", "baked_gold"
    ],
    material: ["flourCake", "glutinous", "beanPaste", "flaky", "steamed", "sugarGlaze", "fried", "bunDough"],
    filling: [
      "bean_paste", "lotus_paste", "jujube", "sesame", "walnut",
      "peanut", "hawthorn", "osmanthus", "lotus_seed", "mixed_nut"
    ],
    shape: [
      "squareChamfer", "layeredSquare", "peachBlossom", "lotusPastry", "chrysanthemum",
      "butterfly", "peach", "roundSoft", "waistedOval", "scallopedMoon",
      "flutedBlossom", "rolledSpiral", "thinSlices", "pleatedBun", "bloomingDome",
      "glazedCube", "braidedTwist", "cloudShape", "heartShape"
    ],
    pattern: [
      "none", "cloud", "ruyi", "lotus", "peach_motif", "begonia", "meander",
      "tuanhua", "double_fish", "fu", "shou", "bird_flower", "landscape"
    ],
    decoration: [
      "osmanthus", "rose_petal", "gold_leaf", "white_sesame", "black_sesame",
      "jujube_slice", "pine_nut", "goji", "red_dot", "powder_dust"
    ],
    vessel: ["celadon", "white_porcelain", "fencai", "wood_tray", "bamboo", "lotus_leaf", "food_box", "lacquer"],
    arrangement: ["single", "pair", "triangle", "ring", "blossom", "stack"],
    background: ["wood_table", "xuan_paper", "silk_cloth", "tea_mat", "food_box_bg", "pure_ink"]
  };

  var PASTRY_ENUM_HINT_TEXT =
    "【古法点心局 · 糕点工坊 5 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 点心品类 pastryId：mung_bean(绿豆糕) / osmanthus_cake(桂花糕) / peach_blossom(桃花酥) / lotus_pastry(荷花酥) / glutinous_ball(糯米团) / longevity_peach(寿桃) / dingsheng_cake(定胜糕) / fa_gao(发糕) / water_chestnut(马蹄糕) / thousand_layer(千层糕) / crystal_cake(水晶糕) / kidney_bean(芸豆糕) / cloud_slice(云片糕) / chongyang_cake(重阳糕) / chrysanthemum_pastry(菊花酥) / butterfly_pastry(蝴蝶酥) / tangyuan(芝麻汤圆) / sesame_ball(麻团) / lv_da_gun(驴打滚) / bean_bun(豆沙包)\n" +
    "- 糕皮色泽 doughColorId：rice_white(原米白) / bean_red(豆沙红) / osmanthus_yellow(桂花黄) / rose_pink(玫瑰粉) / matcha_green(抹茶绿) / lotus_cream(莲子浅黄) / purple_rice(紫米紫) / jujube_brown(枣泥棕) / baked_gold(烘焙琥珀)\n" +
    "- 材质工艺 materialId：flourCake(细腻糕粉) / glutinous(软糯米皮) / beanPaste(绵密豆沙) / flaky(千层酥皮) / steamed(温润蒸糕) / sugarGlaze(晶亮糖衣) / fried(金黄炸壳) / bunDough(柔润花馍)\n" +
    "- 传统馅料 fillingIds（数组 1~2 种）：bean_paste(豆沙) / lotus_paste(莲蓉) / jujube(枣泥) / sesame(黑芝麻) / walnut(核桃) / peanut(花生) / hawthorn(山楂) / osmanthus(桂花) / lotus_seed(白莲子) / mixed_nut(五仁)\n" +
    "- 模印造型 shapeId：squareChamfer / layeredSquare / peachBlossom / lotusPastry / chrysanthemum / butterfly / peach / roundSoft / waistedOval / scallopedMoon / flutedBlossom / rolledSpiral / thinSlices / pleatedBun / bloomingDome / glazedCube / braidedTwist / cloudShape / heartShape\n" +
    "- 印模纹样 patternId：none / cloud(祥云) / ruyi(如意) / lotus(莲花) / peach_motif(桃花) / begonia(海棠) / meander(回纹) / tuanhua(团花) / double_fish(双鱼戏莲) / fu(篆书福) / shou(篆书寿) / bird_flower(喜鹊登梅) / landscape(千里山水)\n" +
    "- 点绛饰件 decorationIds（数组 2~3 种）：osmanthus(金桂) / rose_petal(玫瑰瓣) / gold_leaf(食金薄箔) / white_sesame / black_sesame / jujube_slice / pine_nut / goji / red_dot(朱砂点绛) / powder_dust\n" +
    "- 盛放器皿 vesselId：celadon(龙泉青瓷) / white_porcelain(甜白暗花) / fencai(粉彩描金) / wood_tray(胡桃木盘) / bamboo(竹编盘) / lotus_leaf(碧荷承露) / food_box(雕花食盒) / lacquer(黑漆描金)\n" +
    "- 摆盘阵式 arrangementId：single / pair / triangle / ring / blossom / stack\n" +
    "- 茶席背景 backgroundId：wood_table / xuan_paper / silk_cloth / tea_mat / food_box_bg / pure_ink";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与古法点心手艺法则（非常重要）】\n" +
    "1. 请结合角色设定、世界书、记忆胶囊与近期传讯关系判断情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱或珍视对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会亲挑好模、细压雅纹、配齐金桂/金箔/朱砂点绛并盛于青瓷或描金食盒，绝不敷衍！\n" +
    "   - 清冷风雅型：mung_bean/osmanthus_cake/lotus_pastry + rice_white/matcha_green + lotus/landscape/cloud 印纹 + osmanthus/gold_leaf + celadon/white_porcelain + xuan_paper/tea_mat。\n" +
    "   - 温润宠溺型：peach_blossom/dingsheng_cake/crystal_cake + rose_pink/osmanthus_yellow + peach_motif/double_fish/ruyi + rose_petal/red_dot/pine_nut + fencai/food_box + silk_cloth/wood_table。";

  var visionUnsupportedSession = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function clampInt(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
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
    try { return JSON.parse(s); } catch (_) {
      try { return JSON.parse(s.replace(/,\s*([}\]])/g, "$1")); } catch (_2) { return null; }
    }
  }

  // ==================== han-avatar-delivery ====================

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

  // ==================== 七维上下文（严格记忆胶囊） ====================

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
        charObj: { id: "default", idStr: "default", name: "点心名士", avatar: "" },
        systemContext: "你是绣衣楼一位温润细心的名士，正与用户共制古法点心。"
      };
    }

    var raw = target.rawObj || {};
    var p = raw.profile || {};
    var extra = {};
    try {
      var allCfg = safeJsonParse(global.localStorage && global.localStorage.getItem("character_settings") || "{}", {});
      extra = allCfg[target.idStr] || allCfg[target.name] || {};
    } catch (_) {}

    var charLines = [
      "【角色身份与六维设定（最高优先级）】",
      "- 姓名与ID：" + target.name + "（ID：" + target.idStr + "）",
      (p.mbti || raw.mbti || extra.mbti) ? ("- MBTI：" + (p.mbti || raw.mbti || extra.mbti)) : "",
      (p.zodiac || p.constellation || raw.zodiac || extra.zodiac) ? ("- 星座：" + (p.zodiac || p.constellation || raw.zodiac || extra.zodiac)) : "",
      (p.speechStyle || raw.speechStyle || extra.speechStyle) ? ("- 语言风格：" + (p.speechStyle || raw.speechStyle || extra.speechStyle)) : "",
      (p.personality || raw.personality || raw.persona || extra.personality) ? ("- 性格特点：" + String(p.personality || raw.personality || raw.persona || extra.personality).slice(0, 320)) : "",
      (p.background || raw.background || raw.setting || extra.background) ? ("- 个人背景：" + String(p.background || raw.background || raw.setting || extra.background).slice(0, 360)) : ""
    ].filter(Boolean);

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

    var coupleLine = "";
    try {
      var cp = global.localStorage && (global.localStorage.getItem("couple_space_partner") || global.localStorage.getItem("couple_partner_id") || "");
      if (cp && (String(cp).indexOf(target.idStr) !== -1 || String(cp).indexOf(target.name) !== -1)) {
        coupleLine = "【亲密关系】你与用户已在情侣空间结伴，彼此亲昵珍视。";
      }
    } catch (_) {}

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

    var memText = await readCompanionMemoryText(target.idStr);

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

    return { charObj: target, systemContext: blocks.join("\n\n") };
  }

  // ==================== 双轨视觉 LLM 调用 ====================

  function invokeLLM(systemPrompt, userText, imageDataUrl) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("当前未检测到 AI 接口 sendToLLM"));
        return;
      }
      function runReq(withImg) {
        var content = (withImg && imageDataUrl && !visionUnsupportedSession)
          ? [{ type: "text", text: userText }, { type: "image_url", image_url: { url: imageDataUrl } }]
          : userText;
        var settled = false;
        var timer = setTimeout(function () {
          if (!settled) { settled = true; reject(new Error("名士思索超时，请稍后再试")); }
        }, 55000);
        try {
          global.sendToLLM(
            [{ role: "system", content: systemPrompt }, { role: "user", content: content }],
            { disableMCP: true, temperature: 0.85, top_p: 0.92 },
            function (reply) {
              if (settled) return;
              settled = true; clearTimeout(timer);
              resolve(String(reply || ""));
            },
            function (err) {
              if (settled) return;
              settled = true; clearTimeout(timer);
              if (withImg && imageDataUrl && !visionUnsupportedSession) {
                visionUnsupportedSession = true;
                runReq(false);
              } else {
                reject(new Error((err && err.message) || String(err || "AI 调用失败")));
              }
            }
          );
        } catch (e) {
          if (!settled) {
            settled = true; clearTimeout(timer);
            if (withImg && imageDataUrl && !visionUnsupportedSession) {
              visionUnsupportedSession = true;
              runReq(false);
            } else reject(e);
          }
        }
      }
      runReq(!!imageDataUrl);
    });
  }

  // ==================== 三大共创与自尝编排 ====================

  async function handleCharTaste(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      "你正在「东汉工坊 · 糕点工坊（古法点心局）」品尝用户亲手为你制作的古法糕点。\n" +
      "要求：严格贴合你的人设与语言风格，点评具体的点心品类、皮馅火候、印模纹样、点绛饰件或盛盘器皿，严禁套话与 Emoji。\n" +
      '只输出一个 JSON 对象：{"moodTag":"4字情绪标签","review":"60~120字细致品尝点评","quote":"15~35字点睛结语"}';
    var usr = "用户为你做的古法点心快照：\n" + JSON.stringify(p.recipeSnapshot || {}, null, 2) + "\n点心题名：" + (p.title || "") + "，寄语：" + (p.msg || "");
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      moodTag: String(parsed.moodTag || "茶点清雅").slice(0, 10),
      review: String(parsed.review || raw || "糕皮细腻化口、内馅清润回甘，印纹也压得端正清晰，佐茶再好不过。").slice(0, 320),
      quote: String(parsed.quote || "能尝到你亲手压的这一碟茶点，今日甚惬意。").slice(0, 90)
    };
  }

  async function handleStepRelay(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var curStep = clampInt(p.currentStep, 0, 4, 0);
    var sys =
      ctx.systemContext + "\n\n" +
      PASTRY_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "你正在与用户进行「你一步 · TA一步」古法点心接力共创，当前轮到你执行第 " + (curStep + 1) + " 步（索引 " + curStep + "）。严禁使用 Emoji。\n" +
      "只输出一个合法 JSON 对象：\n" +
      '{"step":' + curStep + ',"line":"第一人称台词（20~55字）","reason":"选料心意（12~30字）",' +
      '"pastryId":"合法pastryId","doughColorId":"合法doughColorId","materialId":"合法materialId",' +
      '"fillingIds":["1~2个合法fillingId"],"shapeId":"合法shapeId","patternId":"合法patternId",' +
      '"decorationIds":["2~3个合法decorationId"],"vesselId":"合法vesselId","arrangementId":"合法arrangementId","backgroundId":"合法backgroundId",' +
      '"cardTitle":"若最后一步则起雅致点心名","cardMsg":"若最后一步则写茶笺赠言","sketchSvg":"若最后一步可附380x74极简落款SVG"}';
    var usr = "当前点心快照：" + JSON.stringify(p.recipeSnapshot || {}) + "\n此前接力记录：" + JSON.stringify((p.relayHistory || []).slice(-5));
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      step: curStep,
      line: String(parsed.line || "这一步交给我来掌模，保准端正清雅。").slice(0, 120),
      reason: String(parsed.reason || "依你口味细细斟酌皮馅与纹样。").slice(0, 80),
      pastryId: pickValid(parsed.pastryId, PASTRY_ENUMS.pastry, "osmanthus_cake"),
      doughColorId: pickValid(parsed.doughColorId, PASTRY_ENUMS.doughColor, "osmanthus_yellow"),
      materialId: pickValid(parsed.materialId, PASTRY_ENUMS.material, "flourCake"),
      fillingIds: normalizeList(parsed.fillingIds, PASTRY_ENUMS.filling, 1, 2, ["osmanthus"]),
      shapeId: pickValid(parsed.shapeId, PASTRY_ENUMS.shape, "squareChamfer"),
      patternId: pickValid(parsed.patternId, PASTRY_ENUMS.pattern, "lotus"),
      decorationIds: normalizeList(parsed.decorationIds, PASTRY_ENUMS.decoration, 2, 3, ["osmanthus", "gold_leaf"]),
      vesselId: pickValid(parsed.vesselId, PASTRY_ENUMS.vessel, "celadon"),
      arrangementId: pickValid(parsed.arrangementId, PASTRY_ENUMS.arrangement, "triangle"),
      backgroundId: pickValid(parsed.backgroundId, PASTRY_ENUMS.background, "tea_mat"),
      cardTitle: String(parsed.cardTitle || "").slice(0, 24),
      cardMsg: String(parsed.cardMsg || "").slice(0, 120),
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 380, 74)
    };
  }

  async function handleCharFullMake(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      PASTRY_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "现在进入「TA 做 · 我尝」模式：由你从头到尾亲手为用户制作一碟古法点心。\n" +
      "要求：\n" +
      "1. 一次性输出 5 步完整合法配方 + 开场白 introNote + 5 条对应每一步（0择品和面/1包馅成型/2压模雕纹/3点绛蒸烤/4择器装盘）的台词 stepLines[5] 与选配心意 stepReasons[5]。\n" +
      "2. 必须附带一幅极简手绘风格落款简笔画 sketchSvg（viewBox=\"0 0 380 74\"，透明底，不含文字与白底矩形）。\n" +
      "3. 严禁 Emoji，只输出一个严格 JSON 对象：\n" +
      '{"introNote":"开场白（20~45字）","pastryId":"合法pastryId","doughColorId":"合法doughColorId","materialId":"合法materialId",' +
      '"fillingIds":["1~2个合法fillingId"],"shapeId":"合法shapeId","patternId":"合法patternId",' +
      '"decorationIds":["2~3个合法decorationId"],"vesselId":"合法vesselId","arrangementId":"合法arrangementId","backgroundId":"合法backgroundId",' +
      '"cardTitle":"雅致点心名（4~12字）","cardMsg":"茶笺赠言（25~65字）",' +
      '"stepLines":["第1步台词","第2步台词","第3步台词","第4步台词","第5步台词"],' +
      '"stepReasons":["第1步心意","第2步心意","第3步心意","第4步心意","第5步心意"],' +
      '"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 380 74\\">...</svg>"}';
    var usr = "请结合你对用户的了解与当下心境，为 TA 亲手制作一碟最合心意的古法点心。";
    var raw = await invokeLLM(sys, usr, "");
    var parsed = parseJsonFromLLM(raw) || {};

    var stepLines = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 5
      ? parsed.stepLines.slice(0, 5).map(function (x) { return String(x || "").slice(0, 110); })
      : [
          "先筛细粉和好糕皮，色泽调得温润些才衬你。",
          "挑合口的古法内馅包实收口，甜度拿捏得刚刚好。",
          "选一枚清雅花模轻轻压实，纹样清晰利落。",
          "点上金桂与薄箔，文火慢蒸留住原香。",
          "择青瓷盘摆成雅阵、落款封笺，趁热佐茶尝尝。"
        ];
    var stepReasons = Array.isArray(parsed.stepReasons) && parsed.stepReasons.length >= 5
      ? parsed.stepReasons.slice(0, 5).map(function (x) { return String(x || "").slice(0, 70); })
      : ["择品和面调色", "细包古法清馅", "精选印模雕纹", "点绛提香定火", "择器摆盘落款"];

    return {
      charName: ctx.charObj.name,
      introNote: String(parsed.introNote || "今日茶香正好，我来替你亲手压一碟古法点心。").slice(0, 100),
      pastryId: pickValid(parsed.pastryId, PASTRY_ENUMS.pastry, "osmanthus_cake"),
      doughColorId: pickValid(parsed.doughColorId, PASTRY_ENUMS.doughColor, "osmanthus_yellow"),
      materialId: pickValid(parsed.materialId, PASTRY_ENUMS.material, "flourCake"),
      fillingIds: normalizeList(parsed.fillingIds, PASTRY_ENUMS.filling, 1, 2, ["osmanthus"]),
      shapeId: pickValid(parsed.shapeId, PASTRY_ENUMS.shape, "squareChamfer"),
      patternId: pickValid(parsed.patternId, PASTRY_ENUMS.pattern, "lotus"),
      decorationIds: normalizeList(parsed.decorationIds, PASTRY_ENUMS.decoration, 2, 3, ["osmanthus", "gold_leaf"]),
      vesselId: pickValid(parsed.vesselId, PASTRY_ENUMS.vessel, "celadon"),
      arrangementId: pickValid(parsed.arrangementId, PASTRY_ENUMS.arrangement, "triangle"),
      backgroundId: pickValid(parsed.backgroundId, PASTRY_ENUMS.background, "tea_mat"),
      cardTitle: String(parsed.cardTitle || (ctx.charObj.name + "手制茶点")).slice(0, 24),
      cardMsg: String(parsed.cardMsg || "愿这一碟古法茶点，伴你偷得浮生半日闲。").slice(0, 120),
      stepLines: stepLines,
      stepReasons: stepReasons,
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 380, 74)
    };
  }

  async function handleUserFeedbackReply(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      "用户刚品尝了你亲手制作的古法点心《" + (p.title || "古法点心") + "》，并写下了试吃感想。\n" +
      "请严格按你的人设与语言风格给出简短真挚的二次回应（30~85字），严禁使用 Emoji。";
    var usr = "用户的试吃感想：「" + String(p.feedback || "清甜不腻，配茶刚刚好！").slice(0, 200) + "」";
    var reply = await invokeLLM(sys, usr, "");
    return {
      charName: ctx.charObj.name,
      reply: String(reply || "合你胃口便好，下回再换别样时令馅料压给你尝。").trim().slice(0, 180)
    };
  }

  async function handleSommelierTaste(payload) {
    var p = payload || {};
    var sysPrompt = String(p.sysPrompt || "").trim();
    var userPrompt = String(p.userPrompt || "").trim();
    if (!sysPrompt || !userPrompt) throw new Error("缺少品鉴提示词");
    var rawText = await invokeLLM(sysPrompt, userPrompt, p.imageDataUrl || "");
    return { rawText: String(rawText || "") };
  }

  // ==================== 独立历史 IndexedDB ====================

  var _histDbPromise = null;
  function openHistoryDB() {
    if (!global.indexedDB) return Promise.resolve(null);
    if (_histDbPromise) return _histDbPromise;
    _histDbPromise = new Promise(function (resolve) {
      try {
        var req = global.indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VER);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(HISTORY_STORE)) db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
    return _histDbPromise;
  }

  async function savePastryHistoryRecord(rec) {
    try {
      var db = await openHistoryDB();
      if (!db) return { ok: false, error: "IndexedDB 不可用" };
      var item = Object.assign({
        id: "pastry_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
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

  async function listPastryHistoryRecords() {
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
    } catch (_) { return { ok: true, records: [] }; }
  }

  async function deletePastryHistoryRecord(id) {
    try {
      var db = await openHistoryDB();
      if (!db || !id) return { ok: false };
      return await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readwrite");
        tx.objectStore(HISTORY_STORE).delete(id);
        tx.oncomplete = function () { resolve({ ok: true }); };
        tx.onerror = function () { resolve({ ok: false }); };
      });
    } catch (_) { return { ok: false }; }
  }

  // ==================== 存入行囊 & 传讯画框转发 ====================

  async function savePastryToBackpack(payload) {
    try {
      var p = payload || {};
      if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
        return { ok: false, error: "未检测到背包存储 backpackStore" };
      }
      var item = {
        id: "bp_pastry_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: String(p.name || p.title || "古法点心").slice(0, 32),
        category: "东汉工坊",
        desc: String(p.desc || p.msg || "东汉工坊 · 糕点工坊手作茶点").slice(0, 160),
        icon: "pastry",
        image: p.image || p.thumbDataUrl || "",
        from: String(p.from || "糕点工坊"),
        createdAt: Date.now()
      };
      await global.backpackStore.addItems([item]);
      return { ok: true, item: item };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function sendPastryToChat(payload) {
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
      var itemName = String(p.title || p.name || "古法点心").slice(0, 32);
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

  // ==================== 全屏 iframe 宿主组件 & 热插拔注册 ====================

  function PastryWorkshopHostModal(props) {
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
            edition: "pastry",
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
        } else if (data.type === "WORKSHOP_PASTRY_SOMMELIER_REQUEST") {
          try {
            var resS = await handleSommelierTaste(p);
            win.postMessage({ type: "WORKSHOP_PASTRY_SOMMELIER_RESPONSE", requestId: reqId, result: resS }, "*");
          } catch (eS) {
            win.postMessage({ type: "WORKSHOP_PASTRY_SOMMELIER_RESPONSE", requestId: reqId, error: String(eS && eS.message || eS) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_SAVE_BACKPACK") {
          var bpRes = await savePastryToBackpack(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SEND_CHAT") {
          var chRes = await sendPastryToChat(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SAVE_HISTORY") {
          var shRes = await savePastryHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_LIST_HISTORY") {
          var lhRes = await listPastryHistoryRecords();
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_DELETE_HISTORY") {
          var dhRes = await deletePastryHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-pastry-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#F5EFE6",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 糕点工坊（古法点心局）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F5EFE6"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("pastry", {
        title: "糕点工坊",
        subtitle: "古法点心局 · 共创",
        icon: "pastry",
        status: "ready",
        component: PastryWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopPastryBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    PASTRY_ENUMS: PASTRY_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    handleSommelierTaste: handleSommelierTaste,
    savePastryHistoryRecord: savePastryHistoryRecord,
    listPastryHistoryRecords: listPastryHistoryRecords,
    deletePastryHistoryRecord: deletePastryHistoryRecord,
    savePastryToBackpack: savePastryToBackpack,
    sendPastryToChat: sendPastryToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

