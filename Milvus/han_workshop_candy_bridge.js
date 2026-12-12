/**
 * Milvus/han_workshop_candy_bridge.js
 * 「东汉工坊 · 糖果工坊（CANDY ATELIER · 梦幻手作糖果工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("candy", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./糖果工坊.html">（外层 touchAction: "manipulation" 杜绝移动端手势锁死）
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 10 大类糖艺枚举 + 手绘 420x70 SVG 落款清洗 + 自尝专业品鉴 RPC
 * 5. 独立历史库 milvus_han_workshop_candy_idb + 存入行囊 backpackStore.addItems + 传讯画框转发 chatHistoryStore.saveMessage
 * 6. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000450";
  var PAGE_SRC = encodeURI("./糖果工坊.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_candy_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var CANDY_ENUMS = {
    scene: ["lace_cream", "mist_gray", "coral_tea", "mint_glass"],
    candyType: ["hardCandy", "gummy", "kohakutou", "marshmallow", "chocolate", "lollipop"],
    ingredient: [
      "maltose", "gelatin", "agar_crystal", "meringue", "cocoa",
      "strawberry", "peach", "butterfly_pea", "mint_lime", "lavender", "lemon", "matcha"
    ],
    shape: [
      "circle", "oval", "roundSquare", "rect", "drop", "triangle", "hexagon", "crystal",
      "heart", "star", "moon", "cloud", "flower", "butterfly", "bear", "rabbit",
      "cat", "bow", "tree", "snowflake", "egg", "bell"
    ],
    colorMode: ["linear", "radial", "solid", "duotone", "spiral", "marble", "stripes", "rainbow", "dots"],
    texture: ["none", "sugarSand", "crystalCrack", "starchPowder", "fruitPulp", "petalVein", "cocoaDust"],
    filling: [
      "strawberryJam", "blueberryJam", "mangoJam", "lemonCurd", "ganache", "hazelnut",
      "caramel", "cream", "peanut", "jelly", "nuts", "coconut"
    ],
    decoration: [
      "sprinkles", "pearls", "goldLeaf", "berryBits", "pistachio", "sakura",
      "creamSwirl", "drizzle", "sugarStar", "ribbonBow", "partEar", "partWing"
    ],
    packaging: ["none", "twistWrap", "squareWrap", "pouch", "glassJar", "giftBox"],
    boxShape: ["square", "rect", "round", "heart", "showcase"]
  };

  var CANDY_ENUM_HINT_TEXT =
    "【梦幻手作糖果工坊 5 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 场景 sceneId：lace_cream(云朵蕾丝) / mist_gray(柔灰格纸) / coral_tea(珊瑚茶席) / mint_glass(薄荷晴窗)\n" +
    "- 原料 ingredientIds（数组 3~5 种）：maltose(水晶麦芽糖) / gelatin(透明果胶) / agar_crystal(寒天晶粉) / meringue(云朵蛋白霜) / cocoa(醇香可可脂) / strawberry(草莓果泥) / peach(白桃蜜露) / butterfly_pea(蝶豆蓝露) / mint_lime(青柠薄荷) / lavender(薰衣草蜜) / lemon(蜂蜜柠檬) / matcha(宇治抹茶)\n" +
    "- 糖种 candyType：hardCandy(透明硬糖) / gummy(Q弹软糖) / kohakutou(琥珀晶糖) / marshmallow(云朵棉花糖) / chocolate(手作巧克力) / lollipop(梦幻棒棒糖)\n" +
    "- 色彩纹路 colorMode：linear(柔和渐变) / radial(中心晕染) / solid(纯净单色) / duotone(双色拼层) / spiral(梦幻螺旋) / marble(大理石纹) / stripes(糖果条纹) / rainbow(彩虹幻彩) / dots(星点斑纹)\n" +
    "- 表面质感 texture：none(光滑镜面) / sugarSand(细砂糖霜) / crystalCrack(水晶裂纹) / starchPowder(棉花糖粉) / fruitPulp(果肉纤维) / petalVein(花瓣脉络) / cocoaDust(松露可可粉)\n" +
    "- 糖体造型 shapeId：circle / oval / roundSquare / rect / drop / triangle / hexagon / crystal / heart / star / moon / cloud / flower / butterfly / bear / rabbit / cat / bow / tree / snowflake / egg / bell\n" +
    "- 夹心 fillingIds（数组 1~2 种）：strawberryJam / blueberryJam / mangoJam / lemonCurd / ganache / hazelnut / caramel / cream / peanut / jelly / nuts / coconut\n" +
    "- 装饰 decorationIds（数组 2~4 种）：sprinkles / pearls / goldLeaf / berryBits / pistachio / sakura / creamSwirl / drizzle / sugarStar / ribbonBow / partEar / partWing\n" +
    "- 包装 packagingType：none(裸糖展示) / twistWrap(扭结糖纸) / squareWrap(方形折纸) / pouch(透明糖袋) / glassJar(玻璃糖罐) / giftBox(精品礼盒)\n" +
    "- 礼盒形状 boxShape：square(方形礼盒) / rect(长方礼盒) / round(圆形铁盒) / heart(心形礼盒) / showcase(透明展示盒)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与糖艺手艺法则（非常重要）】\n" +
    "1. 请根据你的角色设定、世界书、记忆胶囊与近期传讯关系，判断你对收礼人的情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱或格外珍视对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会细心选色选模、挑雅致纹理、配齐夹心与 2~4 种精细糖饰并妥善入盒，绝不敷衍！\n" +
    "   - 清冷雅致型：kohakutou(琥珀晶糖) 或 hardCandy + crystal/moon/flower 造型 + crystalCrack/petalVein 质感 + goldLeaf/sakura/pearls + glassJar/giftBox。\n" +
    "   - 热烈宠溺型：chocolate/lollipop/marshmallow + heart/cat/rabbit/butterfly + marble/spiral + ganache/strawberryJam/caramel + ribbonBow/berryBits/sprinkles + heart/round 礼盒。\n" +
    "2. 请给出协调的十六进制色值 color1 与 color2（如 #F2A7B5 与 #FFF3E2）。";

  var visionUnsupportedSession = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function pickHex(val, fallback) {
    return (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) ? val.trim() : fallback;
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
    var w = width || 420;
    var h = height || 70;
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
        charObj: { id: "default", idStr: "default", name: "糖艺名士", avatar: "" },
        systemContext: "你是绣衣楼一位温润细心的名士，正与用户共制手作糖果。"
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
      "你正在「东汉工坊 · 糖果工坊」品尝用户亲手为你制作的手作糖果。\n" +
      "要求：严格贴合你的人设与语言风格，点评具体的糖种、造型、夹心层次、表面装饰或礼盒题字，严禁敷衍套话与 Emoji。\n" +
      '只输出一个 JSON 对象：{"moodTag":"4字情绪标签","review":"60~120字细致品尝点评","quote":"15~35字点睛结语"}';
    var usr = "用户为你做的糖果配方快照：\n" + JSON.stringify(p.recipeSnapshot || {}, null, 2) + "\n礼卡标题：" + (p.title || "") + "，寄语：" + (p.msg || "");
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      moodTag: String(parsed.moodTag || "甜意沁心").slice(0, 10),
      review: String(parsed.review || raw || "糖衣晶莹、夹心盈润，入口甜而不腻，看得出你颇费了一番心思。").slice(0, 320),
      quote: String(parsed.quote || "这颗糖，我舍不得一口吃完。").slice(0, 90)
    };
  }

  async function handleStepRelay(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var curStep = clampInt(p.currentStep, 0, 4, 0);
    var sys =
      ctx.systemContext + "\n\n" +
      CANDY_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "你正在与用户进行「你一步 · TA一步」糖果接力共创，当前轮到你执行第 " + (curStep + 1) + " 步（索引 " + curStep + "）。严禁使用 Emoji。\n" +
      "只输出一个合法 JSON 对象：\n" +
      '{"step":' + curStep + ',"line":"第一人称台词（20~55字）","reason":"选料心意（12~30字）",' +
      '"sceneId":"合法sceneId","ingredientIds":["3~5个合法ingredientId"],"candyType":"合法candyType",' +
      '"colorMode":"合法colorMode","color1":"#F2A7B5","color2":"#FFF2E2","texture":"合法texture",' +
      '"shapeId":"合法shapeId","fillingIds":["1~2个合法fillingId"],"decorationIds":["2~4个合法decorationId"],' +
      '"packagingType":"合法packagingType","boxShape":"合法boxShape","cardTitle":"若最后一步则起雅致礼盒名","cardMsg":"若最后一步则写赠言","sketchSvg":"若最后一步可附420x70极简落款SVG"}';
    var usr = "当前糖果快照：" + JSON.stringify(p.recipeSnapshot || {}) + "\n此前接力记录：" + JSON.stringify((p.relayHistory || []).slice(-5));
    var raw = await invokeLLM(sys, usr, p.imageDataUrl || "");
    var parsed = parseJsonFromLLM(raw) || {};
    return {
      charName: ctx.charObj.name,
      step: curStep,
      line: String(parsed.line || "这一步交给我来雕琢，保准合你心意。").slice(0, 120),
      reason: String(parsed.reason || "依你偏爱的色泽与口韵细心调配。").slice(0, 80),
      sceneId: pickValid(parsed.sceneId, CANDY_ENUMS.scene, "lace_cream"),
      ingredientIds: normalizeList(parsed.ingredientIds, CANDY_ENUMS.ingredient, 2, 5, ["maltose", "peach", "strawberry"]),
      candyType: pickValid(parsed.candyType, CANDY_ENUMS.candyType, "kohakutou"),
      colorMode: pickValid(parsed.colorMode, CANDY_ENUMS.colorMode, "linear"),
      color1: pickHex(parsed.color1, "#F2A7B5"),
      color2: pickHex(parsed.color2, "#FFF2E2"),
      texture: pickValid(parsed.texture, CANDY_ENUMS.texture, "sugarSand"),
      shapeId: pickValid(parsed.shapeId, CANDY_ENUMS.shape, "heart"),
      fillingIds: normalizeList(parsed.fillingIds, CANDY_ENUMS.filling, 1, 2, ["strawberryJam"]),
      decorationIds: normalizeList(parsed.decorationIds, CANDY_ENUMS.decoration, 2, 4, ["goldLeaf", "sakura"]),
      packagingType: pickValid(parsed.packagingType, CANDY_ENUMS.packaging, "giftBox"),
      boxShape: pickValid(parsed.boxShape, CANDY_ENUMS.boxShape, "heart"),
      cardTitle: String(parsed.cardTitle || "").slice(0, 24),
      cardMsg: String(parsed.cardMsg || "").slice(0, 120),
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 420, 70)
    };
  }

  async function handleCharFullMake(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      CANDY_ENUM_HINT_TEXT + "\n\n" +
      AFFECTION_CRAFT_GUIDELINE + "\n\n" +
      "现在进入「TA 做 · 我尝」模式：由你从头到尾亲手为用户制作一份专属手作糖果礼盒。\n" +
      "要求：\n" +
      "1. 一次性输出 5 步完整合法配方 + 开场白 introNote + 5 条对应每一步（0原料选择/1糖体材质/2造型加工/3夹心装饰/4包装礼盒）的台词 stepLines[5] 与选配心意 stepReasons[5]。\n" +
      "2. 必须附带一幅极简手绘风格落款简笔画 sketchSvg（viewBox=\"0 0 420 70\"，透明底，不含文字与白底矩形）。\n" +
      "3. 严禁 Emoji，只输出一个严格 JSON 对象：\n" +
      '{"introNote":"开场白（20~45字）","sceneId":"合法sceneId","ingredientIds":["3~5个合法ID"],"candyType":"合法candyType",' +
      '"colorMode":"合法colorMode","color1":"#F2A7B5","color2":"#FFF2E2","texture":"合法texture","shapeId":"合法shapeId",' +
      '"fillingIds":["1~2个合法ID"],"decorationIds":["2~4个合法ID"],"packagingType":"合法packagingType","boxShape":"合法boxShape",' +
      '"cardTitle":"雅致糖盒名（4~12字）","cardTo":"致：...","cardMsg":"礼卡赠言（25~65字）",' +
      '"stepLines":["第1步台词","第2步台词","第3步台词","第4步台词","第5步台词"],' +
      '"stepReasons":["第1步心意","第2步心意","第3步心意","第4步心意","第5步心意"],' +
      '"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 420 70\\">...</svg>"}';
    var usr = "请结合你对用户的了解与当下心境，为 TA 亲手制作一盒最合心意的手作糖果。";
    var raw = await invokeLLM(sys, usr, "");
    var parsed = parseJsonFromLLM(raw) || {};

    var stepLines = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 5
      ? parsed.stepLines.slice(0, 5).map(function (x) { return String(x || "").slice(0, 110); })
      : [
          "先挑几味清甜合口的糖基与花果蜜露熬煮化浆。",
          "调匀糖色与表层质感，让光线落在上面更显通透。",
          "挑一只最衬你的糖模，把糖体雕出圆润边角。",
          "细心注入夹心，再点缀金箔与花瓣收亮层次。",
          "装进礼盒系好丝带、落款封缄，这一盒糖便归你了。"
        ];
    var stepReasons = Array.isArray(parsed.stepReasons) && parsed.stepReasons.length >= 5
      ? parsed.stepReasons.slice(0, 5).map(function (x) { return String(x || "").slice(0, 70); })
      : ["精选花果糖基", "调和色泽质感", "择模精雕糖形", "注心点缀收彩", "入盒落款封缄"];

    return {
      charName: ctx.charObj.name,
      introNote: String(parsed.introNote || "得闲无事，我来替你亲手熬一盒糖。").slice(0, 100),
      sceneId: pickValid(parsed.sceneId, CANDY_ENUMS.scene, "lace_cream"),
      ingredientIds: normalizeList(parsed.ingredientIds, CANDY_ENUMS.ingredient, 2, 5, ["maltose", "peach", "strawberry"]),
      candyType: pickValid(parsed.candyType, CANDY_ENUMS.candyType, "kohakutou"),
      colorMode: pickValid(parsed.colorMode, CANDY_ENUMS.colorMode, "linear"),
      color1: pickHex(parsed.color1, "#F2A7B5"),
      color2: pickHex(parsed.color2, "#FFF2E2"),
      texture: pickValid(parsed.texture, CANDY_ENUMS.texture, "crystalCrack"),
      shapeId: pickValid(parsed.shapeId, CANDY_ENUMS.shape, "heart"),
      fillingIds: normalizeList(parsed.fillingIds, CANDY_ENUMS.filling, 1, 2, ["strawberryJam"]),
      decorationIds: normalizeList(parsed.decorationIds, CANDY_ENUMS.decoration, 2, 4, ["goldLeaf", "sakura"]),
      packagingType: pickValid(parsed.packagingType, CANDY_ENUMS.packaging, "giftBox"),
      boxShape: pickValid(parsed.boxShape, CANDY_ENUMS.boxShape, "heart"),
      cardTitle: String(parsed.cardTitle || (ctx.charObj.name + "特制糖匣")).slice(0, 24),
      cardTo: String(parsed.cardTo || "致：心上知音").slice(0, 24),
      cardMsg: String(parsed.cardMsg || "愿这几颗手作琼糖，替你留住今日片刻清甜。").slice(0, 120),
      stepLines: stepLines,
      stepReasons: stepReasons,
      sketchSvg: sanitizeSketchSvg(parsed.sketchSvg, 420, 70)
    };
  }

  async function handleUserFeedbackReply(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys =
      ctx.systemContext + "\n\n" +
      "用户刚品尝了你亲手做的糖果《" + (p.title || "手作糖果") + "》，并写下了试吃感想。\n" +
      "请严格按你的人设与语言风格给出简短真挚的二次回应（30~85字），严禁使用 Emoji。";
    var usr = "用户的试吃感想：「" + String(p.feedback || "甜而不腻，真好看！").slice(0, 200) + "」";
    var reply = await invokeLLM(sys, usr, "");
    return {
      charName: ctx.charObj.name,
      reply: String(reply || "你喜欢便好，下回再换别的花果风味给你做。").trim().slice(0, 180)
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

  async function saveCandyHistoryRecord(rec) {
    try {
      var db = await openHistoryDB();
      if (!db) return { ok: false, error: "IndexedDB 不可用" };
      var item = Object.assign({
        id: "candy_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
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

  async function listCandyHistoryRecords() {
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

  async function deleteCandyHistoryRecord(id) {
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

  async function saveCandyToBackpack(payload) {
    try {
      var p = payload || {};
      if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
        return { ok: false, error: "未检测到背包存储 backpackStore" };
      }
      var item = {
        id: "bp_candy_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: String(p.name || p.title || "梦幻手作糖果").slice(0, 32),
        category: "东汉工坊",
        desc: String(p.desc || p.msg || "东汉工坊 · 糖果工坊手作纪念").slice(0, 160),
        icon: "candy",
        image: p.image || p.thumbDataUrl || "",
        from: String(p.from || "糖果工坊"),
        createdAt: Date.now()
      };
      await global.backpackStore.addItems([item]);
      return { ok: true, item: item };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function sendCandyToChat(payload) {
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
      var itemName = String(p.title || p.name || "梦幻手作糖果").slice(0, 32);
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

  function CandyWorkshopHostModal(props) {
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
            edition: "candy",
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
        } else if (data.type === "WORKSHOP_CANDY_SOMMELIER_REQUEST") {
          try {
            var resS = await handleSommelierTaste(p);
            win.postMessage({ type: "WORKSHOP_CANDY_SOMMELIER_RESPONSE", requestId: reqId, result: resS }, "*");
          } catch (eS) {
            win.postMessage({ type: "WORKSHOP_CANDY_SOMMELIER_RESPONSE", requestId: reqId, error: String(eS && eS.message || eS) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_SAVE_BACKPACK") {
          var bpRes = await saveCandyToBackpack(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SEND_CHAT") {
          var chRes = await sendCandyToChat(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SAVE_HISTORY") {
          var shRes = await saveCandyHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_LIST_HISTORY") {
          var lhRes = await listCandyHistoryRecords();
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_DELETE_HISTORY") {
          var dhRes = await deleteCandyHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-candy-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#FAF4EE",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 糖果工坊（梦幻手作糖果工坊）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAF4EE"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("candy", {
        title: "糖果工坊",
        subtitle: "梦幻糖艺 · 共创",
        icon: "candy",
        status: "ready",
        component: CandyWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopCandyBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    CANDY_ENUMS: CANDY_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    handleSommelierTaste: handleSommelierTaste,
    saveCandyHistoryRecord: saveCandyHistoryRecord,
    listCandyHistoryRecords: listCandyHistoryRecords,
    deleteCandyHistoryRecord: deleteCandyHistoryRecord,
    saveCandyToBackpack: saveCandyToBackpack,
    sendCandyToChat: sendCandyToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

