/**
 * Milvus/char_bag_peek_engine.js
 * 「传讯 · 私聊翻包」独立模块化引擎
 *
 * 架构红线：
 * 1. 0 行改动 Milvus/app.min.js；独立 IndexedDB（milvus_char_bag_peek_idb）；全程零 Emoji
 * 2. 五维上下文精准采集：角色 6 维设定 / 身份配置库 / 开启世界书 / 仅当天记忆胶囊（CompanionMemoryEngine）/ 仅当天私聊上下文
 * 3. 当日赠礼双保险：硬抽取当日背包转赠（type:"gift_card"）与太疾驰赠礼；无赠礼严禁编造，有赠礼 100% 强制必现且支持同日新赠礼自动补录
 * 4. 三层容错 JSON 解析 + 古风宣纸锦缎束口包袱 UI + 历史包裹按日回看
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CharBagPeekEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_char_bag_peek_idb";
  var DB_VER = 2;
  var STORE_BAGS = "bags";
  var STORE_GIFTS = "gifts";
  var _dbPromise = null;
  var _pendingGiftWatchers = {};

  // ==================== 1. 本地自然日时间工具（规避 UTC 凌晨跨日错位） ====================

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function getLocalDateKey(input) {
    var d = input instanceof Date ? input : (input ? new Date(input) : new Date());
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseTimestampMs(raw) {
    if (raw === undefined || raw === null || raw === "") return 0;
    if (typeof raw === "number") {
      if (raw > 1e12) return raw;
      if (raw > 1e9 && raw < 1e11) return raw * 1000;
      return 0;
    }
    var s = String(raw).trim();
    if (!s) return 0;
    if (/^\d{13}$/.test(s)) return Number(s);
    if (/^\d{10}$/.test(s)) return Number(s) * 1000;
    var m13 = s.match(/(1\d{12})/);
    if (m13) return Number(m13[1]);
    var parsed = Date.parse(s);
    return isNaN(parsed) ? 0 : parsed;
  }

  function extractMessageDateKey(msg) {
    if (!msg || typeof msg !== "object") return "";
    var ts = parseTimestampMs(msg.timestamp) || parseTimestampMs(msg.createdAt) || parseTimestampMs(msg.id);
    if (ts > 0) return getLocalDateKey(ts);
    if (typeof msg.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(msg.date)) {
      return msg.date.slice(0, 10);
    }
    return "";
  }

  function filterTodayMessages(allMessages, todayKey) {
    if (!Array.isArray(allMessages) || !allMessages.length) return [];
    var out = [];
    // 找到最后一条明确早于今天的带日期消息索引，避免无时间戳旧消息混入
    var lastPastIdx = -1;
    for (var i = 0; i < allMessages.length; i++) {
      var dk = extractMessageDateKey(allMessages[i]);
      if (dk && dk < todayKey) lastPastIdx = i;
    }
    for (var j = lastPastIdx + 1; j < allMessages.length; j++) {
      var m = allMessages[j];
      if (!m || typeof m !== "object") continue;
      var mdk = extractMessageDateKey(m);
      if (mdk === todayKey || (!mdk && lastPastIdx >= 0)) {
        out.push(m);
      }
    }
    return out;
  }

  function filterTodayCapsules(capsules, todayKey) {
    if (!Array.isArray(capsules) || !capsules.length) return [];
    return capsules.filter(function (c) {
      if (!c || typeof c !== "object") return false;
      var ts = parseTimestampMs(c.createdAt) || parseTimestampMs(c.timestamp) || parseTimestampMs(c.updatedAt) || parseTimestampMs(c.date);
      if (ts > 0) return getLocalDateKey(ts) === todayKey;
      if (typeof c.dateKey === "string") return c.dateKey.slice(0, 10) === todayKey;
      if (typeof c.date === "string") return c.date.slice(0, 10) === todayKey;
      return false;
    });
  }

  // ==================== 2. 当日背包赠礼硬抽取器与强制校验 ====================

  function normalizeItemNameForMatch(s) {
    return String(s || "")
      .replace(/[《》【】「」『』""''（）()\s·•\-_]/g, "")
      .toLowerCase();
  }

  function extractTodayUserGifts(todayMessages) {
    if (!Array.isArray(todayMessages) || !todayMessages.length) return [];
    var gifts = [];
    var seen = {};
    var addGift = function (name, merchant, blessing, itemId, source) {
      var cleanName = String(name || "").trim();
      if (!cleanName) return;
      var norm = normalizeItemNameForMatch(cleanName);
      if (!norm || seen[norm]) return;
      seen[norm] = true;
      gifts.push({
        itemId: itemId ? String(itemId) : "",
        name: cleanName.slice(0, 28),
        merchant: String(merchant || "").trim().slice(0, 24),
        blessing: String(blessing || "").trim().slice(0, 60),
        source: source || "backpack_gift"
      });
    };

    for (var i = 0; i < todayMessages.length; i++) {
      var m = todayMessages[i];
      if (!m || !m.isMe) continue;
      // 1. 优先识别私聊「我的背包」标准转赠卡片（type: "gift_card"）
      if (m.type === "gift_card" && m.content && typeof m.content === "object") {
        addGift(m.content.itemName || m.content.name, m.content.merchant, m.content.blessing, m.content.itemId, "backpack_gift");
        continue;
      }
      var txt = String(m.text || (typeof m.content === "string" ? m.content : "") || "").trim();
      if (!txt) continue;
      // 2. 兼容文本格式背包赠礼
      var m1 = txt.match(/【心意佳礼】赠送了【([^】]+)】/);
      if (m1 && m1[1]) {
        addGift(m1[1], "用户背包赠礼", "", "", "backpack_gift");
        continue;
      }
      // 3. 兼容太疾驰订单赠礼
      var m2 = txt.match(/【太疾驰赠礼】[^「]*「[^」]+」买了「([^」]+)」/);
      if (m2 && m2[1]) {
        var parts = m2[1].split(/[、,，]+/);
        for (var pIdx = 0; pIdx < parts.length; pIdx++) {
          addGift(parts[pIdx], "太疾驰赠礼", "", "", "order_gift");
        }
      }
    }
    return gifts;
  }

  function enforceTodayGifts(parsedObj, todayGifts, charName) {
    var obj = parsedObj && typeof parsedObj === "object" ? parsedObj : {};
    var validCats = ["daily", "food", "paper", "care", "secret", "gift"];
    var rawItems = Array.isArray(obj.items) ? obj.items : [];
    var items = [];
    for (var i = 0; i < rawItems.length; i++) {
      var it = rawItems[i];
      if (!it || typeof it !== "object") continue;
      var nm = String(it.name || "").trim().slice(0, 26);
      if (!nm) continue;
      var cat = validCats.indexOf(String(it.category || "").trim()) >= 0 ? String(it.category).trim() : "daily";
      items.push({
        name: nm,
        category: cat,
        location: String(it.location || "主袋夹层").trim().slice(0, 20),
        condition: String(it.condition || "带着些许日常使用痕迹").trim().slice(0, 48),
        innerNote: String(it.innerNote || it.note || "平日顺手带在身边的物件。").trim().slice(0, 120),
        fromUserGift: Boolean(it.fromUserGift)
      });
    }

    var gifts = Array.isArray(todayGifts) ? todayGifts : [];
    if (gifts.length === 0) {
      // 今日未赠礼：强制剥离任何误标赠礼角标
      for (var k = 0; k < items.length; k++) {
        items[k].fromUserGift = false;
        if (items[k].category === "gift") items[k].category = "daily";
      }
    } else {
      // 今日有赠礼：逐件核验，漏写则 100% 强制补录至首位
      var missing = [];
      for (var gIdx = 0; gIdx < gifts.length; gIdx++) {
        var g = gifts[gIdx];
        var gNorm = normalizeItemNameForMatch(g.name);
        var matchedItem = null;
        for (var mIdx = 0; mIdx < items.length; mIdx++) {
          var iNorm = normalizeItemNameForMatch(items[mIdx].name);
          if (iNorm && (iNorm === gNorm || iNorm.indexOf(gNorm) >= 0 || gNorm.indexOf(iNorm) >= 0)) {
            matchedItem = items[mIdx];
            break;
          }
        }
        if (matchedItem) {
          matchedItem.fromUserGift = true;
          matchedItem.category = "gift";
        } else {
          missing.push({
            name: g.name,
            category: "gift",
            location: "贴身内侧暗袋",
            condition: "刚收下不久，用帕子仔仔细细包着，半点折痕也无",
            innerNote: g.blessing
              ? ("今日刚收下的心意，还记着附言「" + g.blessing.slice(0, 28) + "」，先妥帖收在手边。")
              : ("今日刚收到便立刻收进了最稳妥的夹层里，免得路上磕碰。"),
            fromUserGift: true
          });
        }
      }
      if (missing.length > 0) {
        items = missing.concat(items);
      }
    }

    if (items.length === 0) {
      items.push({
        name: "折了角的随身帕子",
        category: "daily",
        location: "外侧口袋",
        condition: "带着淡淡皂角气，边角有些洗软了",
        innerNote: "出门顺手塞进包里的，抹手拭汗都方便。",
        fromUserGift: false
      });
    }

    return {
      bagStyle: String(obj.bagStyle || "一只素面布纹行囊，边角带着常年随身的温润旧痕。").trim().slice(0, 72),
      caughtReaction: String(obj.caughtReaction || ("翻我包袱作甚？里头都是些零碎日用之物，别弄乱了。")).trim().slice(0, 120),
      items: items.slice(0, 10)
    };
  }

  function syncNewGiftsIntoRecord(record, todayGifts) {
    if (!record || !Array.isArray(todayGifts) || !todayGifts.length) {
      return { record: record, addedNames: [] };
    }
    var items = Array.isArray(record.items) ? record.items.slice() : [];
    var added = [];
    for (var i = 0; i < todayGifts.length; i++) {
      var g = todayGifts[i];
      var gNorm = normalizeItemNameForMatch(g.name);
      var exists = items.some(function (it) {
        var iNorm = normalizeItemNameForMatch(it && it.name);
        return iNorm && (iNorm === gNorm || iNorm.indexOf(gNorm) >= 0 || gNorm.indexOf(iNorm) >= 0);
      });
      if (!exists) {
        items.unshift({
          name: g.name,
          category: "gift",
          location: "贴身内侧暗袋",
          condition: "刚收到便仔细包好放进最里层，崭新妥帖",
          innerNote: g.blessing
            ? ("今日新收下的礼，附言「" + g.blessing.slice(0, 28) + "」，特意放在最妥当的地方。")
            : "今日刚收下的心意，特地腾出内袋位置收好。",
          fromUserGift: true
        });
        added.push(g.name);
      }
    }
    if (added.length > 0) {
      record.items = items;
      record.giftNames = todayGifts.map(function (x) { return x.name; });
      record.updatedAt = Date.now();
    }
    return { record: record, addedNames: added };
  }

  // ==================== 3. 五维上下文采集器（严格新版记忆胶囊） ====================

  async function collectBagPeekContext(rawCharId, opts) {
    var o = opts || {};
    var todayKey = o.todayKey || getLocalDateKey(new Date());
    var charObj = {
      id: rawCharId,
      name: String(o.charName || (o.chatData && o.chatData.name) || "名士"),
      mbti: "",
      zodiac: "",
      languageStyle: "",
      personality: "",
      background: ""
    };

    var mergeProfile = function (src) {
      if (!src || typeof src !== "object") return;
      var p = src.profile || src;
      if (src.name && (!charObj.name || charObj.name === "名士")) charObj.name = String(src.name);
      if (p.name && (!charObj.name || charObj.name === "名士")) charObj.name = String(p.name);
      if (!charObj.mbti && p.mbti) charObj.mbti = String(p.mbti);
      if (!charObj.zodiac && (p.zodiac || p.constellation)) charObj.zodiac = String(p.zodiac || p.constellation);
      if (!charObj.languageStyle && (p.languageStyle || p.speechStyle || p.speakingStyle)) {
        charObj.languageStyle = String(p.languageStyle || p.speechStyle || p.speakingStyle);
      }
      if (!charObj.personality && p.personality) charObj.personality = String(p.personality);
      if (!charObj.background && (p.background || p.bio || p.description)) {
        charObj.background = String(p.background || p.bio || p.description);
      }
    };

    mergeProfile(o.chatData);
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var allC = await global.chatCharacterStore.getAll();
        if (Array.isArray(allC)) {
          var foundC = allC.find(function (c) { return c && String(c.id) === String(rawCharId); });
          if (foundC) {
            if (foundC.id !== undefined) charObj.id = foundC.id;
            mergeProfile(foundC);
          }
        }
      }
    } catch (_) {}
    try {
      var lsChars = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
      if (Array.isArray(lsChars)) {
        var fc2 = lsChars.find(function (c) { return c && String(c.id) === String(rawCharId); });
        if (fc2) mergeProfile(fc2);
      }
      var settingsMap = JSON.parse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}");
      if (settingsMap && typeof settingsMap === "object") {
        mergeProfile(settingsMap[String(charObj.id)] || settingsMap[charObj.name]);
      }
    } catch (_) {}

    // 2. 用户身份配置库
    var userPersona = { name: String(o.userName || "知音"), identity: "", personality: "" };
    try {
      var activeId = global.localStorage && (
        global.localStorage.getItem("active_persona_id") ||
        global.localStorage.getItem("active_user_persona_id") ||
        global.localStorage.getItem("t8_active_user_persona_id")
      );
      var rawUP = global.localStorage && (global.localStorage.getItem("user_personas") || global.localStorage.getItem("t8_user_personas"));
      var upList = rawUP ? JSON.parse(rawUP) : [];
      if (Array.isArray(upList) && upList.length) {
        var activeUP = activeId ? upList.find(function (x) { return String(x.id) === String(activeId); }) : upList[0];
        if (activeUP) {
          userPersona = {
            name: String(activeUP.name || userPersona.name),
            identity: String(activeUP.identity || activeUP.bio || activeUP.description || ""),
            personality: String(activeUP.personality || "")
          };
        }
      }
    } catch (_) {}

    // 3. 开启的世界书条目
    var worldBookText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldBookText = String(global.getWorldBookContext(charObj.id) || "").slice(0, 1000);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wb = await global.worldBookStore.getData();
        var entries = Array.isArray(wb) ? wb : (wb && Array.isArray(wb.entries) ? wb.entries : []);
        worldBookText = entries
          .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
          .map(function (e) { return String(e.title || e.name || "") + "：" + String(e.content || e.text || "").slice(0, 160); })
          .filter(Boolean).slice(0, 6).join("\n").slice(0, 1000);
      }
    } catch (_) {}

    // 4. 仅当天的记忆胶囊（严格使用 CompanionMemoryEngine）
    var todayCapsules = [];
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var allCaps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        todayCapsules = filterTodayCapsules(allCaps, todayKey);
      }
    } catch (_) {}
    var todayCapsuleText = todayCapsules.map(function (c) {
      return String(c.content || c.summary || c.text || "").trim();
    }).filter(Boolean).slice(0, 8).join("；").slice(0, 800);

    // 5. 仅当天的传讯私聊记录（合并实时 recentMessages + getRecentMessages 最近 80 条 + 独立当日赠礼账本）
    var rawMsgs = [];
    var seenMsgKeys = {};
    var appendMsg = function (m) {
      if (!m || typeof m !== "object") return;
      var k = String(m.id !== undefined ? m.id : "") + "|" + String(m.type || "") + "|" + String(m.text || "").slice(0, 32);
      if (seenMsgKeys[k]) return;
      seenMsgKeys[k] = true;
      rawMsgs.push(m);
    };
    try {
      if (global.chatHistoryStore) {
        var keysToTry = [];
        if (charObj.id !== undefined && charObj.id !== null && charObj.id !== "") {
          keysToTry.push(charObj.id);
          if (typeof charObj.id === "string" && /^\d+$/.test(charObj.id)) keysToTry.push(Number(charObj.id));
          else if (typeof charObj.id === "number") keysToTry.push(String(charObj.id));
        }
        if (charObj.name && keysToTry.indexOf(charObj.name) < 0) keysToTry.push(charObj.name);
        for (var kIdx = 0; kIdx < keysToTry.length; kIdx++) {
          var list = [];
          if (typeof global.chatHistoryStore.getRecentMessages === "function") {
            var rRec = await global.chatHistoryStore.getRecentMessages(keysToTry[kIdx], 80);
            list = Array.isArray(rRec) ? rRec : (rRec && Array.isArray(rRec.messages) ? rRec.messages : []);
          } else if (typeof global.chatHistoryStore.getMessages === "function") {
            var rAll = await global.chatHistoryStore.getMessages(keysToTry[kIdx]);
            list = Array.isArray(rAll) ? rAll : (rAll && Array.isArray(rAll.messages) ? rAll.messages : []);
          }
          if (list.length > 0) {
            list.forEach(appendMsg);
            break;
          }
        }
      }
    } catch (_) {}
    if (Array.isArray(o.recentMessages)) {
      o.recentMessages.forEach(appendMsg);
    }

    var todayMessages = filterTodayMessages(rawMsgs, todayKey);
    var todayGifts = extractTodayUserGifts(todayMessages);
    // 合并独立当日赠礼账本（确保通过 handleSendGift 送出的礼物 100% 不会遗漏）
    try {
      var ledgerGifts = await listTodayGiftLedger(charObj.id, todayKey);
      if (Array.isArray(ledgerGifts) && ledgerGifts.length) {
        var seenGiftNorm = {};
        todayGifts.forEach(function (g) { seenGiftNorm[normalizeItemNameForMatch(g.name)] = true; });
        ledgerGifts.forEach(function (lg) {
          var n = normalizeItemNameForMatch(lg.name);
          if (n && !seenGiftNorm[n]) {
            seenGiftNorm[n] = true;
            todayGifts.push(lg);
          }
        });
      }
    } catch (_) {}
    var todayChatText = todayMessages.slice(-26).map(function (m) {
      var txt = String((m && (m.text || (typeof m.content === "string" ? m.content : ""))) || "")
        .replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]")
        .trim();
      if (!txt) return "";
      return (m.isMe ? userPersona.name : charObj.name) + "：" + txt.slice(0, 90);
    }).filter(Boolean).join("\n").slice(0, 1100);

    return {
      todayKey: todayKey,
      charObj: charObj,
      userPersona: userPersona,
      worldBookText: worldBookText,
      todayCapsules: todayCapsules,
      todayCapsuleText: todayCapsuleText,
      todayMessages: todayMessages,
      todayChatText: todayChatText,
      todayGifts: todayGifts
    };
  }

  // ==================== 4. 三层容错 JSON 解析器 & AI 翻包生成 ====================

  function repairJsonText(str) {
    var out = "";
    var inStr = false;
    var esc = false;
    var stack = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inStr) {
        if (esc) { out += ch; esc = false; }
        else if (ch === "\\") { out += ch; esc = true; }
        else if (ch === "\"") { out += ch; inStr = false; }
        else if (ch === "\n") { out += "\\n"; }
        else if (ch === "\r") { out += "\\r"; }
        else if (ch === "\t") { out += "\\t"; }
        else { out += ch; }
      } else {
        if (ch === "\"") { out += ch; inStr = true; }
        else {
          if (ch === "{" || ch === "[") stack.push(ch);
          else if ((ch === "}" && stack[stack.length - 1] === "{") || (ch === "]" && stack[stack.length - 1] === "[")) {
            stack.pop();
          }
          out += ch;
        }
      }
    }
    if (inStr) out += "\"";
    out = out.replace(/,\s*([}\]])/g, "$1");
    while (stack.length > 0) {
      var top = stack.pop();
      out += (top === "[" ? "]" : "}");
    }
    return out;
  }

  function parseLooseJsonObject(rawText) {
    if (!rawText) return null;
    var cleaned = String(rawText)
      .replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/g, "")
      .replace(/```(?:json)?\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    if (!cleaned) return null;
    try {
      var d = JSON.parse(cleaned);
      if (d && typeof d === "object" && !Array.isArray(d)) return d;
    } catch (_) {}
    var firstBrace = cleaned.indexOf("{");
    var lastBrace = cleaned.lastIndexOf("}");
    var slice = firstBrace >= 0 ? (lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned.slice(firstBrace)) : cleaned;
    try {
      var p = JSON.parse(slice);
      if (p && typeof p === "object" && !Array.isArray(p)) return p;
    } catch (_) {}
    try {
      var r = JSON.parse(repairJsonText(slice));
      if (r && typeof r === "object" && !Array.isArray(r)) return r;
    } catch (_) {}
    return null;
  }

  function buildBagPeekPrompts(ctx) {
    var c = ctx.charObj;
    var u = ctx.userPersona;
    var sixLines = ["- 角色姓名与 ID：" + c.name + "（ID：" + c.id + "）"];
    if (c.mbti) sixLines.push("- MBTI 性格类型：" + c.mbti);
    if (c.zodiac) sixLines.push("- 星座：" + c.zodiac);
    if (c.languageStyle) sixLines.push("- 语言风格（严格遵守）：" + c.languageStyle.slice(0, 260));
    if (c.personality) sixLines.push("- 性格特点：" + c.personality.slice(0, 240));
    if (c.background) sixLines.push("- 个人背景：" + c.background.slice(0, 260));

    var giftRule = ctx.todayGifts.length > 0
      ? ("【当日赠礼强制必含清单（极其重要）】\n" +
         "用户「" + u.name + "」今天（" + ctx.todayKey + "）亲手从背包赠予了你以下物品：\n" +
         ctx.todayGifts.map(function (g, idx) {
           return (idx + 1) + ". 《" + g.name + "》" + (g.merchant ? "（来源：" + g.merchant + "）" : "") + (g.blessing ? "，赠言：「" + g.blessing + "」" : "");
         }).join("\n") + "\n" +
         "你当天的随身行囊中【必须全部包含以上物品】（将 fromUserGift 设为 true、category 设为 \"gift\"），并结合你的性格写出你把它藏在包里哪一层、如何收好、被翻到时的真实反应。")
      : ("【无赠礼铁律（极其重要）】\n" +
         "今天（" + ctx.todayKey + "）用户「" + u.name + "」没有送你任何物品！\n" +
         "你包里的全部物品必须都是你自己日常随身带的东西，【严禁】出现任何“用户送的/主公赠的/你给的”物品，【严禁】凭空编造赠礼，所有物品的 fromUserGift 必须为 false！");

    var systemPrompt = [
      "你现在就是「" + c.name + "」。此刻「" + u.name + "」正好奇地打开你今天（" + ctx.todayKey + "）随身携带的行囊/包袱翻找。",
      "【你的 6 维设定（最高优先级，严禁 OOC）】\n" + sixLines.join("\n"),
      "【用户身份配置】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : "") + (u.personality ? "；性格：" + u.personality : ""),
      ctx.worldBookText ? "【开启的世界书】\n" + ctx.worldBookText : "",
      ctx.todayCapsuleText ? "【今日记忆胶囊（仅当天）】\n" + ctx.todayCapsuleText : "【今日记忆胶囊】今日暂无新增记忆胶囊。",
      ctx.todayChatText ? "【今日传讯私聊上下文（仅当天）】\n" + ctx.todayChatText : "【今日传讯私聊上下文】今日尚未有长段聊天，请完全立足你的日常起居、MBTI、星座与个人背景生成活人感随身物件。",
      giftRule,
      "【活人感生成铁律】\n" +
      "1. 生成 5~8 件真实鲜活的随身物件（含今日赠礼在内）。拒绝千篇一律的“剑、扇子、玉佩”敷衍三件套，多写具体生活细节与琐碎小癖好（如：吃剩半块的零嘴、边角磨毛的小本子/账册、揉皱的手帕、随手揣的铜钱/药膏/票据/小玩意等）。\n" +
      "2. 每件物品需写出存放夹层（location）、真实磨损/温度/气味细节（condition），以及你本人视角的私密备注或被翻到时的口吻反应（innerNote，28~75字）。\n" +
      "3. 全程禁止任何 Emoji；严格只输出合法纯 JSON 对象，不要附加任何解释或 Markdown 围栏。"
    ].filter(Boolean).join("\n\n");

    var userPrompt =
      "请生成今天（" + ctx.todayKey + "）「" + c.name + "」随身包袱的翻包结果，严格按以下 JSON 结构输出：\n" +
      '{"bagStyle":"12~40字描述包袱外貌与重量手感","caughtReaction":"20~70字被翻包时你的第一反应台词","items":[{"name":"物品名","category":"daily|food|paper|care|secret|gift","location":"存放夹层","condition":"磨损/气味/状态细节","innerNote":"28~75字贴合人设的活人感备注","fromUserGift":false}]}';

    return { systemPrompt: systemPrompt, userPrompt: userPrompt };
  }

  async function generateTodayBag(charId, opts) {
    var ctx = await collectBagPeekContext(charId, opts);
    if (typeof global.sendToLLM !== "function") {
      throw new Error("未检测到 AI 接口，请先在设置中配置模型");
    }
    var prompts = buildBagPeekPrompts(ctx);
    var raw = await new Promise(function (resolve, reject) {
      global.sendToLLM(
        [
          { role: "system", content: prompts.systemPrompt },
          { role: "user", content: prompts.userPrompt }
        ],
        { disableMCP: true, temperature: 0.88, top_p: 0.92, max_tokens: 2000 },
        function (res) { resolve(String(res || "")); },
        function (err) { reject(new Error(String(err || "LLM_ERR"))); }
      );
    });
    var parsed = parseLooseJsonObject(raw) || {};
    var enforced = enforceTodayGifts(parsed, ctx.todayGifts, ctx.charObj.name);
    var record = {
      key: String(ctx.charObj.id) + "__" + ctx.todayKey,
      charId: String(ctx.charObj.id),
      charName: ctx.charObj.name,
      dateKey: ctx.todayKey,
      bagStyle: enforced.bagStyle,
      caughtReaction: enforced.caughtReaction,
      items: enforced.items,
      giftNames: ctx.todayGifts.map(function (g) { return g.name; }),
      todayChatCount: ctx.todayMessages.length,
      todayCapsuleCount: ctx.todayCapsules.length,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await saveBagRecord(record);
    return { record: record, ctx: ctx };
  }

  // ==================== 5. 独立 IndexedDB 持久化层 ====================

  function openBagDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error("当前环境不支持 IndexedDB")); return; }
      var req = global.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_BAGS)) {
          var st = db.createObjectStore(STORE_BAGS, { keyPath: "key" });
          st.createIndex("by_char", "charId", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_GIFTS)) {
          var gs = db.createObjectStore(STORE_GIFTS, { keyPath: "id" });
          gs.createIndex("by_char_date", "charDateKey", { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error("打开翻包历史库失败")); };
    });
    return _dbPromise;
  }

  async function saveBagRecord(rec) {
    try {
      var db = await openBagDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_BAGS, "readwrite");
        tx.objectStore(STORE_BAGS).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function getBagRecord(charId, dateKey) {
    try {
      var db = await openBagDB();
      var key = String(charId) + "__" + String(dateKey);
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_BAGS, "readonly");
        var req = tx.objectStore(STORE_BAGS).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    } catch (_) {
      return null;
    }
  }

  async function listCharBagHistory(charId) {
    try {
      var db = await openBagDB();
      var list = await new Promise(function (resolve) {
        var tx = db.transaction(STORE_BAGS, "readonly");
        var idx = tx.objectStore(STORE_BAGS).index("by_char");
        var req = idx.getAll(String(charId));
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      list.sort(function (a, b) {
        return String(b.dateKey || "").localeCompare(String(a.dateKey || ""));
      });
      return list;
    } catch (_) {
      return [];
    }
  }

  async function deleteBagRecord(key) {
    try {
      var db = await openBagDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_BAGS, "readwrite");
        tx.objectStore(STORE_BAGS).delete(String(key));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function saveGiftLedgerEntry(charId, dateKey, giftObj) {
    try {
      var db = await openBagDB();
      var rec = {
        id: String(charId) + "__" + String(dateKey) + "__" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        charDateKey: String(charId) + "__" + String(dateKey),
        charId: String(charId),
        dateKey: String(dateKey),
        itemId: String(giftObj.itemId || ""),
        name: String(giftObj.name || "").trim().slice(0, 28),
        merchant: String(giftObj.merchant || "").trim().slice(0, 24),
        blessing: String(giftObj.blessing || "").trim().slice(0, 60),
        source: "backpack_gift",
        createdAt: Date.now()
      };
      if (!rec.name) return false;
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_GIFTS, "readwrite");
        tx.objectStore(STORE_GIFTS).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function listTodayGiftLedger(charId, dateKey) {
    try {
      var db = await openBagDB();
      var idxKey = String(charId) + "__" + String(dateKey);
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_GIFTS, "readonly");
        var idx = tx.objectStore(STORE_GIFTS).index("by_char_date");
        var req = idx.getAll(idxKey);
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
    } catch (_) {
      return [];
    }
  }

  // 供外部模块（如太疾驰名士专送）静默将物品计入角色今日行囊（不重复挂接 AI 回复灰字监听）
  async function recordTodayGift(charId, giftObj) {
    if (charId === undefined || charId === null || !giftObj || !giftObj.name) return false;
    var todayKey = getLocalDateKey(new Date());
    await saveGiftLedgerEntry(charId, todayKey, giftObj);
    try {
      var existing = await getBagRecord(charId, todayKey);
      if (existing) {
        var synced = syncNewGiftsIntoRecord(existing, [giftObj]);
        if (synced.addedNames.length > 0) await saveBagRecord(synced.record);
      }
    } catch (_) {}
    return true;
  }

  // 用户在私聊送出背包礼物后：立即入今日赠礼账本，并在角色回复收下时于聊天页居中显示灰字「xxx 收下了 xxxx」
  function onUserSentGift(chatData, giftMsg) {
    if (!chatData || !giftMsg) return;
    var charId = chatData.id;
    var charName = String(chatData.name || (chatData.profile && chatData.profile.name) || "对方").trim();
    var content = giftMsg.content && typeof giftMsg.content === "object" ? giftMsg.content : {};
    var itemName = String(content.itemName || content.name || "").trim();
    if (!itemName) {
      var m = String(giftMsg.text || "").match(/【心意佳礼】赠送了【([^】]+)】/);
      if (m && m[1]) itemName = m[1].trim();
    }
    if (!itemName) return;

    var todayKey = getLocalDateKey(new Date());
    var sentAt = Number(giftMsg.id) || Date.now();
    var giftObj = {
      itemId: content.itemId || "",
      name: itemName,
      merchant: content.merchant || "",
      blessing: content.blessing || ""
    };

    // 1. 立即写入当日赠礼账本，并若今日已翻过包则立刻补入今日行囊
    saveGiftLedgerEntry(charId, todayKey, giftObj).then(async function () {
      try {
        var existing = await getBagRecord(charId, todayKey);
        if (existing) {
          var synced = syncNewGiftsIntoRecord(existing, [giftObj]);
          if (synced.addedNames.length > 0) await saveBagRecord(synced.record);
        }
      } catch (_) {}
    });

    // 2. 监听角色回复：检测到对方新回复后，自动显示居中灰字「xxx 收下了 xxxx」
    var watchKey = String(charId) + "_" + sentAt;
    if (_pendingGiftWatchers[watchKey]) return;
    var attempts = 0;
    var maxAttempts = 40; // 最长等待约 60 秒等 AI 回复
    var timer = setInterval(async function () {
      attempts++;
      var replied = false;
      var rejected = false;
      try {
        if (global.chatHistoryStore && typeof global.chatHistoryStore.getRecentMessages === "function") {
          var recent = await global.chatHistoryStore.getRecentMessages(charId, 8);
          var arr = Array.isArray(recent) ? recent : (recent && Array.isArray(recent.messages) ? recent.messages : []);
          for (var i = arr.length - 1; i >= 0; i--) {
            var m = arr[i];
            if (!m || m.isMe || m.type === "narration") continue;
            var mts = parseTimestampMs(m.timestamp) || parseTimestampMs(m.id);
            if (mts > sentAt) {
              replied = true;
              var replyTxt = String(m.text || "");
              if (/退回|拒收|拿回去|收回去|不要你的/.test(replyTxt)) rejected = true;
              break;
            }
          }
        }
      } catch (_) {}

      if (replied || attempts >= maxAttempts) {
        clearInterval(timer);
        delete _pendingGiftWatchers[watchKey];
        if (replied && !rejected && typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
          try {
            global.dispatchEvent(new global.CustomEvent("insertCenterMessage", {
              detail: {
                chatId: charId,
                text: charName + " 收下了 " + itemName
              }
            }));
          } catch (_) {}
        }
      }
    }, 1500);
    _pendingGiftWatchers[watchKey] = timer;
  }

  // ==================== 6. 古风锦缎束口包袱独立浮层 UI（零 Emoji） ====================

  var CATEGORY_META = {
    daily:  { label: "日常", color: "#7a5b3e", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="13" rx="3"/><path d="M9 6V4.5A2.5 2.5 0 0 1 11.5 2h1A2.5 2.5 0 0 1 15 4.5V6"/></svg>' },
    food:   { label: "吃食", color: "#b56236", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12a7 7 0 0 0 14 0H5z"/><path d="M8 12c0-2.5 1.8-4 4-4s4 1.5 4 4"/><path d="M4 19h16"/></svg>' },
    paper:  { label: "纸墨", color: "#4d6175", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h4"/></svg>' },
    care:   { label: "小物", color: "#5c7a62", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="13" rx="3"/><path d="M9.5 7V4h5v3"/><path d="M10 13h4M12 11v4"/></svg>' },
    secret: { label: "私物", color: "#6c4e7d", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg>' },
    gift:   { label: "今日赠礼", color: "#b83b32", svg: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="18" height="11" rx="2"/><path d="M12 9v11M3 13h18"/><path d="M12 9c-2.5 0-4-1.3-4-2.8C8 4.8 9.2 4 10.5 4c1.3 0 1.5 1.5 1.5 5zM12 9c2.5 0 4-1.3 4-2.8C16 4.8 14.8 4 13.5 4c-1.3 0-1.5 1.5-1.5 5z"/></svg>' }
  };

  var BUNDLE_SVG =
    '<svg viewBox="0 0 180 164" width="144" height="132" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<defs>' +
    '<linearGradient id="cbpBagFill" x1="30" y1="32" x2="150" y2="152" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0%" stop-color="#e5c89f"/><stop offset="55%" stop-color="#c99c68"/><stop offset="100%" stop-color="#9e7144"/>' +
    '</linearGradient>' +
    '<linearGradient id="cbpTie" x1="50" y1="44" x2="130" y2="62" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0%" stop-color="#b5443a"/><stop offset="100%" stop-color="#8b2b24"/>' +
    '</linearGradient>' +
    '</defs>' +
    '<ellipse cx="90" cy="150" rx="56" ry="9" fill="rgba(72,46,24,0.16)"/>' +
    '<path d="M62 24 C74 12 84 22 90 36 C96 22 106 12 118 24 C124 32 114 48 90 48 C66 48 56 32 62 24 Z" fill="#d9b789" stroke="#6f4a28" stroke-width="2.2"/>' +
    '<path d="M58 50 C34 68 24 104 34 128 C44 146 66 150 90 150 C114 150 136 146 146 128 C156 104 146 68 122 50 Z" fill="url(#cbpBagFill)" stroke="#6f4a28" stroke-width="2.4"/>' +
    '<path d="M52 78 Q90 96 128 78" stroke="rgba(111,74,40,0.28)" stroke-width="2" stroke-dasharray="4 4"/>' +
    '<path d="M66 56 Q72 96 62 132 M114 56 Q108 96 118 132" stroke="rgba(111,74,40,0.2)" stroke-width="1.6"/>' +
    '<rect x="57" y="45" width="66" height="12" rx="6" fill="url(#cbpTie)" stroke="#68201b" stroke-width="1.8"/>' +
    '<path d="M84 57 C74 68 68 82 62 94 M96 57 C106 68 112 82 118 94" stroke="#a3372e" stroke-width="4" stroke-linecap="round"/>' +
    '<circle cx="90" cy="51" r="6" fill="#d9a84e" stroke="#68201b" stroke-width="1.6"/>' +
    '</svg>';

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("char-bag-peek-styles")) return;
    var st = document.createElement("style");
    st.id = "char-bag-peek-styles";
    st.textContent = [
      ".cbp-mask{position:fixed;inset:0;z-index:99985;background:rgba(24,18,14,0.62);backdrop-filter:blur(7px);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;font-family:'Noto Serif SC','Songti SC',Georgia,serif;}",
      ".cbp-card{width:min(94vw,440px);max-height:88dvh;display:flex;flex-direction:column;background:linear-gradient(168deg,#fcf7ee 0%,#f5ead8 100%);border:1.5px solid rgba(143,96,56,0.34);border-radius:20px;box-shadow:0 20px 54px rgba(24,14,8,0.42);color:#3c281b;overflow:hidden;}",
      ".cbp-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 10px;border-bottom:1px solid rgba(143,96,56,0.16);background:rgba(255,252,245,0.75);}",
      ".cbp-title{font-size:16px;font-weight:700;letter-spacing:1px;color:#3d2415;}",
      ".cbp-sub{font-size:11px;color:#8a6b52;margin-top:2px;}",
      ".cbp-close{border:1px solid rgba(143,96,56,0.3);background:#fffaf2;color:#5c3d28;border-radius:999px;padding:4px 12px;font-size:12px;cursor:pointer;font-family:inherit;}",
      ".cbp-tabs{display:flex;gap:8px;padding:10px 16px 0;}",
      ".cbp-tab{flex:1;padding:7px 10px;border-radius:10px;border:1px solid rgba(143,96,56,0.22);background:rgba(255,250,242,0.7);color:#7b5c44;font-size:12.5px;cursor:pointer;font-family:inherit;}",
      ".cbp-tab.active{background:#6f4528;border-color:#6f4528;color:#fff8ee;font-weight:700;}",
      ".cbp-body{flex:1;overflow-y:auto;padding:14px 16px 18px;}",
      ".cbp-bundle-wrap{display:flex;flex-direction:column;align-items:center;text-align:center;padding:18px 8px 10px;}",
      ".cbp-bundle-btn{background:transparent;border:none;cursor:pointer;padding:6px;transition:transform 0.2s ease;animation:cbpFloat 2.8s ease-in-out infinite;}",
      ".cbp-bundle-btn:active{transform:scale(0.95);}",
      "@keyframes cbpFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}",
      ".cbp-meta-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:10px 0 14px;}",
      ".cbp-chip{font-size:11px;padding:3px 9px;border-radius:999px;background:rgba(143,96,56,0.11);color:#6c4c34;border:1px solid rgba(143,96,56,0.2);}",
      ".cbp-chip.gift{background:rgba(184,59,50,0.12);color:#9f2c24;border-color:rgba(184,59,50,0.34);font-weight:700;}",
      ".cbp-primary{border:none;border-radius:999px;padding:10px 22px;background:linear-gradient(135deg,#8d5632,#693c1f);color:#fff8ee;font-size:13.5px;font-weight:700;letter-spacing:1px;cursor:pointer;font-family:inherit;box-shadow:0 6px 16px rgba(105,60,31,0.26);}",
      ".cbp-primary:disabled{opacity:0.55;cursor:not-allowed;}",
      ".cbp-quote{background:#fffdf8;border:1px solid rgba(143,96,56,0.24);border-left:3.5px solid #9f4434;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;line-height:1.6;color:#4a2f1e;}",
      ".cbp-bag-desc{font-size:11.5px;color:#85664e;margin-bottom:10px;line-height:1.5;}",
      ".cbp-notice{font-size:11.5px;color:#9f2c24;background:rgba(184,59,50,0.09);border:1px solid rgba(184,59,50,0.25);border-radius:10px;padding:7px 10px;margin-bottom:10px;line-height:1.5;}",
      ".cbp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;}",
      ".cbp-item{background:#fffdf9;border:1px solid rgba(143,96,56,0.22);border-radius:12px;padding:10px;cursor:pointer;text-align:left;transition:transform 0.14s ease,border-color 0.14s ease;position:relative;font-family:inherit;}",
      ".cbp-item:hover{border-color:#a56b43;transform:translateY(-1px);}",
      ".cbp-item.gift{border-color:rgba(184,59,50,0.45);background:linear-gradient(160deg,#fffaf8 0%,#fdf0ec 100%);}",
      ".cbp-item-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;}",
      ".cbp-item-name{font-size:13px;font-weight:700;color:#3d2415;line-height:1.35;}",
      ".cbp-item-loc{font-size:11px;color:#8c6e56;margin-top:4px;}",
      ".cbp-stamp{font-size:10px;padding:1px 6px;border-radius:6px;background:#b83b32;color:#fff7f0;letter-spacing:0.5px;flex-shrink:0;}",
      ".cbp-detail{margin-top:12px;background:#fffbf3;border:1.5px solid rgba(143,96,56,0.34);border-radius:14px;padding:12px 13px;animation:cbpFade 0.18s ease;}",
      "@keyframes cbpFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}",
      ".cbp-detail-title{font-size:14px;font-weight:700;color:#3d2415;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:8px;}",
      ".cbp-detail-line{font-size:12px;color:#6f523c;line-height:1.55;margin-bottom:5px;}",
      ".cbp-detail-note{font-size:12.5px;color:#3f2618;line-height:1.65;background:rgba(143,96,56,0.08);border-radius:10px;padding:8px 10px;margin-top:6px;}",
      ".cbp-foot{display:flex;gap:8px;margin-top:14px;justify-content:flex-end;}",
      ".cbp-hist-row{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fffdf9;border:1px solid rgba(143,96,56,0.22);border-radius:12px;padding:10px 12px;margin-bottom:8px;cursor:pointer;}",
      ".cbp-hist-row:hover{border-color:#9b623b;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openModal(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var existing = document.getElementById("char-bag-peek-overlay");
    if (existing) existing.remove();

    var o = opts || {};
    var charId = o.charId !== undefined ? o.charId : (o.chatData && o.chatData.id);
    var charName = String(o.charName || (o.chatData && o.chatData.name) || "名士");
    var todayKey = getLocalDateKey(new Date());

    var activeTab = "today"; // "today" | "history"
    var currentRecord = null;
    var viewingHistoryRecord = null;
    var selectedItemIdx = -1;
    var noticeText = "";
    var isGenerating = false;
    var preCtx = null;
    var historyRecords = [];

    var mask = document.createElement("div");
    mask.id = "char-bag-peek-overlay";
    mask.className = "cbp-mask";
    mask.innerHTML =
      '<div class="cbp-card" role="dialog" aria-modal="true">' +
        '<div class="cbp-head">' +
          '<div><div class="cbp-title" id="cbp-head-title">' + escapeHtml(charName) + ' 的随身行囊</div>' +
          '<div class="cbp-sub" id="cbp-head-sub">今日 · ' + escapeHtml(todayKey) + '</div></div>' +
          '<button type="button" class="cbp-close" id="cbp-close-btn">收好关闭</button>' +
        '</div>' +
        '<div class="cbp-tabs">' +
          '<button type="button" class="cbp-tab active" id="cbp-tab-today">今日行囊</button>' +
          '<button type="button" class="cbp-tab" id="cbp-tab-history">历史包裹</button>' +
        '</div>' +
        '<div class="cbp-body" id="cbp-body"></div>' +
      '</div>';

    document.body.appendChild(mask);

    var closeModal = function () { mask.remove(); };
    mask.addEventListener("click", function (ev) { if (ev.target === mask) closeModal(); });
    mask.querySelector("#cbp-close-btn").addEventListener("click", closeModal);

    var tabTodayBtn = mask.querySelector("#cbp-tab-today");
    var tabHistBtn = mask.querySelector("#cbp-tab-history");
    var bodyEl = mask.querySelector("#cbp-body");

    function renderRecordView(rec, isHistoryView) {
      var items = Array.isArray(rec.items) ? rec.items : [];
      var html = "";
      if (isHistoryView) {
        html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">' +
          '<span style="font-size:12.5px;font-weight:700;color:#6f4528;">历史包裹 · ' + escapeHtml(rec.dateKey) + '</span>' +
          '<button type="button" class="cbp-close" id="cbp-back-hist">返回列表</button></div>';
      }
      if (!isHistoryView && noticeText) {
        html += '<div class="cbp-notice">' + escapeHtml(noticeText) + '</div>';
      }
      html += '<div class="cbp-bag-desc">包袱模样：' + escapeHtml(rec.bagStyle) + '</div>';
      html += '<div class="cbp-quote">「' + escapeHtml(rec.caughtReaction) + '」</div>';
      html += '<div class="cbp-grid">';
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var meta = CATEGORY_META[it.category] || CATEGORY_META.daily;
        html += '<button type="button" class="cbp-item' + (it.fromUserGift ? " gift" : "") + '" data-item-idx="' + i + '">' +
          '<div class="cbp-item-top">' +
            '<span style="color:' + meta.color + ';display:inline-flex;align-items:center;">' + meta.svg + '</span>' +
            (it.fromUserGift ? '<span class="cbp-stamp">今日赠礼</span>' : '<span style="font-size:10.5px;color:#8e7058;">' + meta.label + '</span>') +
          '</div>' +
          '<div class="cbp-item-name">' + escapeHtml(it.name) + '</div>' +
          '<div class="cbp-item-loc">' + escapeHtml(it.location) + '</div>' +
        '</button>';
      }
      html += '</div>';

      if (selectedItemIdx >= 0 && items[selectedItemIdx]) {
        var sel = items[selectedItemIdx];
        var sMeta = CATEGORY_META[sel.category] || CATEGORY_META.daily;
        html += '<div class="cbp-detail">' +
          '<div class="cbp-detail-title"><span>' + escapeHtml(sel.name) + '</span>' +
          (sel.fromUserGift ? '<span class="cbp-stamp">今日赠礼</span>' : '<span style="font-size:11px;color:#8a6b52;">' + sMeta.label + '</span>') + '</div>' +
          '<div class="cbp-detail-line">存放处：' + escapeHtml(sel.location) + '</div>' +
          '<div class="cbp-detail-line">物态细节：' + escapeHtml(sel.condition) + '</div>' +
          '<div class="cbp-detail-note">' + escapeHtml(sel.innerNote) + '</div>' +
        '</div>';
      }

      if (!isHistoryView) {
        html += '<div class="cbp-foot">' +
          '<button type="button" class="cbp-close" id="cbp-reroll-btn"' + (isGenerating ? " disabled" : "") + '>' + (isGenerating ? "翻找中..." : "再翻一次") + '</button>' +
          '<button type="button" class="cbp-primary" style="padding:7px 16px;font-size:12.5px;" id="cbp-done-btn">收好包袱</button>' +
        '</div>';
      }
      bodyEl.innerHTML = html;

      var backBtn = bodyEl.querySelector("#cbp-back-hist");
      if (backBtn) backBtn.addEventListener("click", function () { viewingHistoryRecord = null; selectedItemIdx = -1; render(); });
      var doneBtn = bodyEl.querySelector("#cbp-done-btn");
      if (doneBtn) doneBtn.addEventListener("click", closeModal);
      var rerollBtn = bodyEl.querySelector("#cbp-reroll-btn");
      if (rerollBtn) rerollBtn.addEventListener("click", function () { runPeekAI(true); });

      bodyEl.querySelectorAll(".cbp-item").forEach(function (btn) {
        btn.addEventListener("click", function () {
          selectedItemIdx = Number(btn.getAttribute("data-item-idx"));
          render();
        });
      });
    }

    function render() {
      tabTodayBtn.classList.toggle("active", activeTab === "today");
      tabHistBtn.classList.toggle("active", activeTab === "history");

      if (activeTab === "history") {
        if (viewingHistoryRecord) {
          renderRecordView(viewingHistoryRecord, true);
          return;
        }
        if (!historyRecords.length) {
          bodyEl.innerHTML = '<div style="text-align:center;padding:34px 12px;font-size:12.5px;color:#8a6b52;">暂未留存「' + escapeHtml(charName) + '」的历史翻包记录。</div>';
          return;
        }
        var hHtml = "";
        for (var i = 0; i < historyRecords.length; i++) {
          var r = historyRecords[i];
          var gCnt = Array.isArray(r.giftNames) ? r.giftNames.length : 0;
          hHtml += '<div class="cbp-hist-row" data-hist-idx="' + i + '">' +
            '<div style="flex:1;min-width:0;">' +
              '<div style="font-size:13.5px;font-weight:700;color:#3d2415;">' + escapeHtml(r.dateKey) + (r.dateKey === todayKey ? "（今日）" : "") + '</div>' +
              '<div style="font-size:11.5px;color:#85664e;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">共 ' + (r.items ? r.items.length : 0) + ' 件物件' + (gCnt ? (" · 含今日赠礼 " + gCnt + " 件") : "") + '</div>' +
            '</div>' +
            '<button type="button" class="cbp-close" data-del-key="' + escapeHtml(r.key) + '" style="font-size:11px;padding:3px 9px;">删除</button>' +
          '</div>';
        }
        bodyEl.innerHTML = hHtml;
        bodyEl.querySelectorAll(".cbp-hist-row").forEach(function (row) {
          row.addEventListener("click", function (ev) {
            if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-del-key")) return;
            var idx = Number(row.getAttribute("data-hist-idx"));
            viewingHistoryRecord = historyRecords[idx] || null;
            selectedItemIdx = 0;
            render();
          });
        });
        bodyEl.querySelectorAll("[data-del-key]").forEach(function (delBtn) {
          delBtn.addEventListener("click", async function (ev) {
            ev.stopPropagation();
            var k = delBtn.getAttribute("data-del-key");
            await deleteBagRecord(k);
            if (currentRecord && currentRecord.key === k) currentRecord = null;
            historyRecords = await listCharBagHistory(charId);
            render();
          });
        });
        return;
      }

      // 今日行囊 Tab
      if (currentRecord) {
        renderRecordView(currentRecord, false);
        return;
      }

      var chatCnt = preCtx ? preCtx.todayMessages.length : 0;
      var capCnt = preCtx ? preCtx.todayCapsules.length : 0;
      var giftCnt = preCtx ? preCtx.todayGifts.length : 0;

      bodyEl.innerHTML =
        '<div class="cbp-bundle-wrap">' +
          '<button type="button" class="cbp-bundle-btn" id="cbp-unbundle-icon" title="点击解开包袱">' + BUNDLE_SVG + '</button>' +
          '<div style="font-size:14px;font-weight:700;color:#4a2c1a;margin-top:6px;">' + escapeHtml(charName) + ' 今日的随身包袱</div>' +
          '<div style="font-size:12px;color:#85664e;margin-top:4px;line-height:1.5;">系带还好好束着，轻点解开看看里头都揣了些什么日常物件</div>' +
          '<div class="cbp-meta-chips">' +
            '<span class="cbp-chip">今日传讯 ' + chatCnt + ' 条</span>' +
            '<span class="cbp-chip">今日胶囊 ' + capCnt + ' 条</span>' +
            (giftCnt > 0 ? '<span class="cbp-chip gift">今日赠礼 ' + giftCnt + ' 件（必含）</span>' : '<span class="cbp-chip">今日无赠礼</span>') +
          '</div>' +
          '<button type="button" class="cbp-primary" id="cbp-unbundle-btn"' + (isGenerating ? " disabled" : "") + '>' + (isGenerating ? "正在悄悄翻找行囊..." : "解开包袱翻一翻") + '</button>' +
          (noticeText ? '<div class="cbp-notice" style="margin-top:12px;width:100%;box-sizing:border-box;">' + escapeHtml(noticeText) + '</div>' : "") +
        '</div>';

      var startFn = function () { runPeekAI(false); };
      bodyEl.querySelector("#cbp-unbundle-btn")?.addEventListener("click", startFn);
      bodyEl.querySelector("#cbp-unbundle-icon")?.addEventListener("click", startFn);
    }

    async function runPeekAI(isReroll) {
      if (isGenerating) return;
      isGenerating = true;
      noticeText = "";
      render();
      try {
        var res = await generateTodayBag(charId, {
          charName: charName,
          chatData: o.chatData,
          recentMessages: o.recentMessages,
          userName: o.userName,
          todayKey: todayKey
        });
        currentRecord = res.record;
        preCtx = res.ctx;
        selectedItemIdx = 0;
        historyRecords = await listCharBagHistory(charId);
      } catch (err) {
        noticeText = "翻包失败：" + String(err && err.message || err);
      } finally {
        isGenerating = false;
        render();
      }
    }

    tabTodayBtn.addEventListener("click", function () { activeTab = "today"; viewingHistoryRecord = null; render(); });
    tabHistBtn.addEventListener("click", async function () {
      activeTab = "history";
      viewingHistoryRecord = null;
      historyRecords = await listCharBagHistory(charId);
      render();
    });

    // 异步首屏加载：读取今日缓存 + 采集今日上下文 + 自动检测同日新增赠礼
    (async function bootstrap() {
      render();
      try {
        var pair = await Promise.all([
          getBagRecord(charId, todayKey),
          collectBagPeekContext(charId, { charName: charName, chatData: o.chatData, recentMessages: o.recentMessages, userName: o.userName, todayKey: todayKey }),
          listCharBagHistory(charId)
        ]);
        currentRecord = pair[0];
        preCtx = pair[1];
        historyRecords = pair[2] || [];
        if (currentRecord && preCtx && preCtx.todayGifts.length > 0) {
          var synced = syncNewGiftsIntoRecord(currentRecord, preCtx.todayGifts);
          if (synced.addedNames.length > 0) {
            currentRecord = synced.record;
            await saveBagRecord(currentRecord);
            noticeText = "检测到今日新赠礼《" + synced.addedNames.join("》《") + "》，已自动收入今日行囊（点击「再翻一次」可让 TA 重新融汇反应）。";
          }
        }
        if (currentRecord) selectedItemIdx = 0;
      } catch (_) {}
      render();
    })();
  }

  return {
    version: "1.0.0",
    DB_NAME: DB_NAME,
    getLocalDateKey: getLocalDateKey,
    filterTodayMessages: filterTodayMessages,
    filterTodayCapsules: filterTodayCapsules,
    extractTodayUserGifts: extractTodayUserGifts,
    enforceTodayGifts: enforceTodayGifts,
    syncNewGiftsIntoRecord: syncNewGiftsIntoRecord,
    collectBagPeekContext: collectBagPeekContext,
    generateTodayBag: generateTodayBag,
    getBagRecord: getBagRecord,
    saveBagRecord: saveBagRecord,
    listCharBagHistory: listCharBagHistory,
    deleteBagRecord: deleteBagRecord,
    recordTodayGift: recordTodayGift,
    onUserSentGift: onUserSentGift,
    openModal: openModal
  };
});

