/**
 * Milvus/dream_echo_bridge_engine.js
 * 「星屿梦树 <-> 传讯昨夜梦痕」双向潜意识闭环独立引擎
 *
 * 架构红线：
 * 1. 核心逻辑 100% 独立封装，零膨胀 Milvus/app.min.js
 * 2. 零新增 LLM API 调用、零数据库版本升级、全程零 Emoji
 * 3. 正向链路：聊完天去梦树采梦时，近 48 小时有实质私聊的名士按 50% 概率触发「三层意象折射」
 *    （器物置换 + 时空错位 + 情绪放大，严禁直白复读），并带消息指纹去重冷却
 * 4. 反向链路：星屿自由织梦 / 三幕入梦 / 轻干预结束时写入轻量待醒实况队列；
 *    传讯主线进入次日且开启「昨夜梦痕」时，按认知度（recognized/deja_vu/stranger）与
 *    潜意识植入度分级注入自然梦痕，单次消费不复读，支线不消耗，72 小时自然蒸发
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.DreamEchoBridgeEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var REFRACT_SEEN_KEY = "milvus_dream_refract_seen_v1";
  var TRACE_QUEUE_KEY = "milvus_dream_echo_queue_v1";
  var DEFAULT_REFRACT_PROB = 0.50;
  var DEFAULT_FRESH_HOURS = 48;
  var WAKE_CROSS_DAY_MIN_HOURS = 2.0;
  var WAKE_SAME_DAY_MIN_HOURS = 6.0;
  var TRACE_TTL_HOURS = 72.0;
  var MAX_PENDING_PER_CHAR = 3;

  var SOURCE_PRIORITY = {
    free_weaver: 3,
    dive_theater: 2,
    light_intervention: 1
  };

  function safeJsonParse(raw, fallback) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function getLocalStorage() {
    try {
      return global.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function readStorageJson(key, fallback) {
    var ls = getLocalStorage();
    if (!ls) return fallback;
    try {
      var raw = ls.getItem(key);
      if (!raw) return fallback;
      var parsed = safeJsonParse(raw, fallback);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStorageJson(key, val) {
    var ls = getLocalStorage();
    if (!ls) return false;
    try {
      ls.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function formatDateKey(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function normalizeCharId(charId) {
    if (charId === undefined || charId === null) return "";
    return String(charId).replace(/^char_/, "").trim();
  }

  function cleanMsgText(m) {
    if (!m || typeof m !== "object") return "";
    if (m.type === "system" || m.type === "divider") return "";
    var raw = typeof m.text === "string"
      ? m.text
      : (typeof m.content === "string" ? m.content : "");
    var t = String(raw || "").trim();
    if (!t) return "";
    if (t.indexOf("data:image") === 0 || t.indexOf("blob:") === 0) return "";
    // 剔除心声与系统控制标签，保留纯对话语意
    t = t
      .replace(/\(\(\([\s\S]*?\)\)\)/g, "")
      .replace(/\[(?:发朋友圈|语音|转账|定位|表情包|心声)[^\]]*\]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return t;
  }

  function extractMsgTimestamp(m) {
    if (!m || typeof m !== "object") return 0;
    var candidates = [m.timestamp, m.createdAt, m.ts, m.timeMs];
    for (var i = 0; i < candidates.length; i++) {
      var n = Number(candidates[i]);
      if (isFinite(n) && n > 1000000000000) return n;
      if (isFinite(n) && n > 1000000000 && n < 10000000000) return n * 1000;
    }
    return 0;
  }

  async function loadMainlineMessagesForChar(charId) {
    var cid = normalizeCharId(charId);
    if (!cid) return [];

    // 1. CompanionMemoryEngine（如可用）
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.loadRawHistoryForChar === "function") {
        var r1 = await global.CompanionMemoryEngine.loadRawHistoryForChar(cid);
        if (Array.isArray(r1) && r1.length > 0) return r1;
      }
    } catch (_) {}

    // 2. chatHistoryStore.getMessages（主线分页读取）
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var r2 = await global.chatHistoryStore.getMessages(cid, 1, 50);
        var arr2 = Array.isArray(r2) ? r2 : (r2 && Array.isArray(r2.messages) ? r2.messages : []);
        if (arr2.length > 0) return arr2;
      }
    } catch (_) {}

    // 3. chatHistoryStore.getAllMessages 兜底
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getAllMessages === "function") {
        var r3 = await global.chatHistoryStore.getAllMessages(cid);
        var arr3 = Array.isArray(r3) ? r3 : (r3 && Array.isArray(r3.messages) ? r3.messages : []);
        if (arr3.length > 0) return arr3;
      }
    } catch (_) {}

    return [];
  }

  // ==================== 链路 A：聊完天 -> 星屿梦树 50% 聊天意象折射 ====================

  async function buildChatRefractionPromptBlock(opts) {
    var o = opts || {};
    var cid = normalizeCharId(o.charId);
    var charName = String(o.charName || "名士").trim();
    var userName = String(o.userName || "你").trim();
    var nowTs = Number(o.nowTs) || Date.now();
    var prob = typeof o.probability === "number" ? o.probability : DEFAULT_REFRACT_PROB;
    var maxAgeHours = typeof o.maxAgeHours === "number" ? o.maxAgeHours : DEFAULT_FRESH_HOURS;
    var forceRoll = o.forceRoll; // true / false / null
    var skipCooldown = Boolean(o.skipCooldown);

    if (!cid) {
      return { hit: false, reason: "missing_char_id", promptBlock: "", msgFingerprint: "" };
    }

    var rawList = Array.isArray(o.messagesOverride)
      ? o.messagesOverride
      : await loadMainlineMessagesForChar(cid);

    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var m = rawList[i];
      var text = cleanMsgText(m);
      if (!text || text.length < 2) continue;
      var isMe = typeof m.isMe === "boolean"
        ? m.isMe
        : (m.sender === "user" || m.role === "user");
      valid.push({
        id: m.id !== undefined && m.id !== null ? String(m.id) : "",
        isMe: isMe,
        text: text.slice(0, 80),
        ts: extractMsgTimestamp(m)
      });
    }

    if (valid.length < 2) {
      return { hit: false, reason: "insufficient_chat", promptBlock: "", msgFingerprint: "" };
    }

    var recent = valid.slice(-12);
    var newest = recent[recent.length - 1];
    var latestTs = 0;
    for (var j = recent.length - 1; j >= 0; j--) {
      if (recent[j].ts > 0) {
        latestTs = recent[j].ts;
        break;
      }
    }

    if (latestTs > 0) {
      var ageHours = (nowTs - latestTs) / 3600000;
      if (ageHours > maxAgeHours) {
        return { hit: false, reason: "stale_chat", ageHours: ageHours, promptBlock: "", msgFingerprint: "" };
      }
    }

    var msgFingerprint = (newest.id || "noid") + "|" + String(newest.ts || 0) + "|" + newest.text.slice(0, 24);
    var seenMap = readStorageJson(REFRACT_SEEN_KEY, {});
    if (!skipCooldown && seenMap[cid] && seenMap[cid].lastMsgKey === msgFingerprint) {
      return { hit: false, reason: "already_refracted", promptBlock: "", msgFingerprint: msgFingerprint };
    }

    var rolled = forceRoll === true
      ? true
      : (forceRoll === false ? false : (Math.random() < prob));

    if (!rolled) {
      return { hit: false, reason: "prob_miss", promptBlock: "", msgFingerprint: msgFingerprint };
    }

    // 记录本次折射指纹，防止短时间连采反复映射同一段旧聊天
    seenMap[cid] = {
      lastMsgKey: msgFingerprint,
      lastHitAt: nowTs
    };
    writeStorageJson(REFRACT_SEEN_KEY, seenMap);

    var lines = [];
    var totalChars = 0;
    for (var k = 0; k < recent.length; k++) {
      var item = recent[k];
      var speaker = item.isMe ? userName : charName;
      var line = speaker + "：" + item.text;
      if (totalChars + line.length > 480) break;
      lines.push(line);
      totalChars += line.length;
    }

    var promptBlock = [
      "【日有所思 · 近期传讯潜意识折射（本次 50% 概率命中，务必执行意象化变形）】",
      "以下是 " + charName + " 与 " + userName + " 近期在传讯中的对话切片：",
      lines.join("\n"),
      "【三层梦境折射法则（严禁直接照搬原句！）】：",
      "1. 器物与场景置换：将聊天里提到的具体事物、烦恼、食物、天气或约定，折射为带有 15% 梦境荒诞/错位感的具象细节（例如聊到熬夜核账 -> 梦里案头怎么也盖不完印的宣纸叠成高塔；聊到下雨 -> 檐下飘着桂花香的倒流雨帘）。",
      "2. 情绪底色放大：捕捉对话中潜藏的试探、嘴硬、牵挂、无奈或隐约醋意，通过 " + charName + " 在梦里的微表情与动作自然流露。",
      "3. 禁止元叙述：严禁原封不动抄录聊天原话，严禁出现「白天在手机/传讯聊过」等出戏说法，让读者看完会心一笑、察觉到这是刚才那场对话在潜意识里的变体投影。"
    ].join("\n");

    return {
      hit: true,
      reason: "hit",
      promptBlock: promptBlock,
      msgFingerprint: msgFingerprint,
      sampleCount: lines.length
    };
  }

  // ==================== 链路 B：星屿入梦实况 -> 传讯次日「昨夜梦痕」 ====================

  function buildActsDigest(actsLog, fallbackText) {
    if (Array.isArray(actsLog) && actsLog.length > 0) {
      var parts = [];
      for (var i = 0; i < actsLog.length; i++) {
        var a = actsLog[i];
        if (!a || a.rewound) continue;
        var piece = String(a.summary || a.narration || "").replace(/\s+/g, " ").trim();
        if (piece) parts.push("第" + (a.act || (i + 1)) + "幕：" + piece.slice(0, 52));
      }
      if (parts.length > 0) {
        return parts.slice(-3).join("；").slice(0, 180);
      }
    }
    return String(fallbackText || "").replace(/\s+/g, " ").trim().slice(0, 180);
  }

  function recordDreamSessionForTrace(payload) {
    var p = payload || {};
    var cid = normalizeCharId(p.charId);
    var charName = String(p.charName || "").trim();
    if (!cid && !charName) return null;

    var bucketKey = cid || ("name_" + charName);
    var nowTs = Number(p.createdAt) || Date.now();
    var sourceType = SOURCE_PRIORITY[p.sourceType] ? p.sourceType : "dive_theater";
    var recognitionRaw = String(p.recognition || "").trim();
    var recognition = (recognitionRaw === "recognized" || recognitionRaw === "deja_vu" || recognitionRaw === "stranger")
      ? recognitionRaw
      : (sourceType === "light_intervention" ? "stranger" : "deja_vu");

    var rec = {
      id: "decho_" + nowTs + "_" + Math.random().toString(36).slice(2, 6),
      charId: cid,
      charName: charName,
      sourceType: sourceType,
      priority: SOURCE_PRIORITY[sourceType] || 1,
      dreamTitle: String(p.dreamTitle || "未名之梦").trim().slice(0, 24),
      filmTitle: String(p.filmTitle || "").trim().slice(0, 24),
      recognition: recognition,
      endingType: String(p.endingType || (sourceType === "light_intervention" ? "轻干预转折" : "圆满落幕")).trim().slice(0, 18),
      inceptionSeed: String(p.inceptionSeed || "").trim().slice(0, 80),
      inceptionOutcome: String(p.inceptionOutcome || "none").trim().slice(0, 20),
      actsDigest: buildActsDigest(p.actsLog, p.actsDigest || p.dreamTwist || ""),
      wakeRipple: String(p.wakeRipple || "").replace(/\s+/g, " ").trim().slice(0, 130),
      lootName: String(p.lootName || "").trim().slice(0, 20),
      createdAt: nowTs,
      createdDateKey: formatDateKey(nowTs),
      status: "pending_wake",
      consumedAt: 0
    };

    var queueMap = readStorageJson(TRACE_QUEUE_KEY, {});
    var list = Array.isArray(queueMap[bucketKey]) ? queueMap[bucketKey] : [];

    // 清理过期记录（>72h）与已消费旧记录，仅保留待醒记录
    list = list.filter(function (item) {
      if (!item || item.status !== "pending_wake") return false;
      var ageH = (nowTs - (Number(item.createdAt) || 0)) / 3600000;
      return ageH <= TRACE_TTL_HOURS;
    });

    list.push(rec);
    if (list.length > MAX_PENDING_PER_CHAR) {
      list = list.slice(-MAX_PENDING_PER_CHAR);
    }

    queueMap[bucketKey] = list;
    writeStorageJson(TRACE_QUEUE_KEY, queueMap);
    return rec;
  }

  function findMatchingBucketKeys(queueMap, charId, charName) {
    var cid = normalizeCharId(charId);
    var cname = String(charName || "").trim();
    var matched = [];
    var keys = Object.keys(queueMap || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var arr = queueMap[k];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      if (cid && k === cid) {
        matched.push(k);
        continue;
      }
      if (cname && k === "name_" + cname) {
        matched.push(k);
        continue;
      }
      var hasMatch = arr.some(function (item) {
        if (!item) return false;
        if (cid && normalizeCharId(item.charId) === cid) return true;
        if (cname && item.charName && item.charName === cname) return true;
        return false;
      });
      if (hasMatch) matched.push(k);
    }
    return matched;
  }

  function isWakeWindowReady(rec, nowTs, forceWake) {
    if (!rec || rec.status !== "pending_wake") return false;
    var elapsedHours = (nowTs - (Number(rec.createdAt) || 0)) / 3600000;
    if (elapsedHours > TRACE_TTL_HOURS) return false;
    if (forceWake) return true;
    if (elapsedHours < 0) return false;
    var todayKey = formatDateKey(nowTs);
    if (todayKey !== rec.createdDateKey && elapsedHours >= WAKE_CROSS_DAY_MIN_HOURS) {
      return true;
    }
    if (elapsedHours >= WAKE_SAME_DAY_MIN_HOURS) {
      return true;
    }
    return false;
  }

  function peekPendingTracesForChar(charId, charName, nowTs) {
    var now = Number(nowTs) || Date.now();
    var queueMap = readStorageJson(TRACE_QUEUE_KEY, {});
    var bucketKeys = findMatchingBucketKeys(queueMap, charId, charName);
    var out = [];
    for (var i = 0; i < bucketKeys.length; i++) {
      var list = queueMap[bucketKeys[i]] || [];
      for (var j = 0; j < list.length; j++) {
        var item = list[j];
        if (!item || item.status !== "pending_wake") continue;
        var ageH = (now - (Number(item.createdAt) || 0)) / 3600000;
        if (ageH <= TRACE_TTL_HOURS) out.push(item);
      }
    }
    return out;
  }

  function buildRealTracePromptBlock(primary, secondary, charName, userName) {
    var lines = [];
    lines.push("");
    lines.push("【昨夜入梦实况回响（晨间初醒微澜·最高机密）】");
    lines.push("你昨夜做了一场真实而清晰的梦：《" + (primary.dreamTitle || "未名之梦") + "》（结局氛围：" + (primary.endingType || "圆满落幕") + "）。");
    if (primary.actsDigest) {
      lines.push("- 梦中残留片段：" + primary.actsDigest);
    }
    if (primary.wakeRipple) {
      lines.push("- 清晨醒后余韵：" + primary.wakeRipple);
    }
    if (primary.lootName) {
      lines.push("- 印象最深的梦中器物：" + primary.lootName);
    }
    if (secondary && secondary.dreamTitle) {
      lines.push("- 另有一段零碎副梦残影：《" + secondary.dreamTitle + "》" + (secondary.wakeRipple ? "（" + secondary.wakeRipple.slice(0, 48) + "）" : ""));
    }

    // 潜意识植入念头分级处理
    if (primary.inceptionSeed) {
      if (primary.inceptionOutcome === "implanted" || primary.inceptionOutcome === "echoed") {
        lines.push("- 醒后挥之不去的潜意识念头：你今早莫名其妙自己生出一个念头——「" + primary.inceptionSeed + "」（你以为是自己突发奇想或日有所思，绝不知道是被谁植入的）。");
      } else if (primary.inceptionOutcome === "seen_through" || primary.inceptionOutcome === "collapsed") {
        lines.push("- 醒后警觉：昨夜梦里隐约有人试图往你心里塞进「" + primary.inceptionSeed + "」这个念头，你醒来后只觉那场梦古怪异常，心头略带几分警惕或失笑。");
      }
    }

    // 认知度分级指令（严防穿帮）
    if (primary.recognition === "recognized") {
      lines.push("【认知度：梦中相认】");
      lines.push("你清晰记得昨夜梦里确实有「" + userName + "」同行。请在本次回复的前半段自然带出 1~2 句带着初醒余温的提及（如轻问、打趣或感慨梦里的某个具体片段/器物），随后自然回归清醒，回复对方当前发来的话题。切记：梦终究是梦，不可当成现实已发生过的事实纠缠不休。");
    } else if (primary.recognition === "deja_vu") {
      lines.push("【认知度：似曾相识（未看清真容）】");
      lines.push("你记得昨夜梦里出现过一道背影与声音都极像「" + userName + "」的模糊人影，但醒来后始终看不真切脸庞。请在本次回复开头略带一丝恍惚或轻描淡写地试探一句（严禁直接笃定「昨晚是你进了我梦里」），随后迅速回到清醒状态回复当前话题。");
    } else {
      lines.push("【认知度：未认出闯入者（严禁穿帮！）】");
      lines.push("你完全不知道昨夜梦里那位怪客或那场突发异象与「" + userName + "」有关！严禁说出「你昨晚来过我梦里」之类穿帮台词。你只能以分享奇梦或自言自语的口吻，在回复开头自然带过半句昨夜那场古怪梦境或今早莫名冒出的念头，随后正常回复当前话题。");
    }

    lines.push("（约束：本条回复带过梦痕后，这场梦便随之淡去，不要在后续对话中反复纠缠复读。）");
    return "\n" + lines.join("\n") + "\n";
  }

  function readFavourInfo(charId, charName) {
    var ls = getLocalStorage();
    var res = { attitude: "初识，恪守主从之礼", favour: 0, relationship: "密探与楼主" };
    if (!ls) return res;
    try {
      var rawFav = (charName && ls.getItem("xiuyi_favour_" + charName)) ||
        (charId ? ls.getItem("xiuyi_favour_" + charId) : null);
      if (rawFav) {
        var favObj = safeJsonParse(rawFav, null);
        if (favObj && typeof favObj === "object") {
          res.attitude = favObj.attitude || res.attitude;
          res.favour = Number(favObj.favour || 0);
          res.relationship = favObj.relationship || res.relationship;
        }
      }
    } catch (_) {}
    return res;
  }

  function loadLegacyDreamRecord(charId, charName) {
    var ls = getLocalStorage();
    var fallback = { lastChatTime: 0, lastDreamDate: "", consumedToday: false, forceDreamNext: false };
    if (!ls) return fallback;
    try {
      var raw = (charId ? ls.getItem("xiuyi_dream_" + charId) : null) ||
        (charName ? ls.getItem("xiuyi_dream_" + charName) : null);
      if (raw) {
        var parsed = safeJsonParse(raw, null);
        if (parsed && typeof parsed === "object") {
          return Object.assign({}, fallback, parsed);
        }
      }
    } catch (_) {}
    return fallback;
  }

  function saveLegacyDreamRecord(charId, charName, rec) {
    var ls = getLocalStorage();
    if (!ls) return;
    try {
      var str = JSON.stringify(rec);
      if (charId) ls.setItem("xiuyi_dream_" + charId, str);
      if (charName) ls.setItem("xiuyi_dream_" + charName, str);
    } catch (_) {}
  }

  function consumeDreamTraceForChat(opts) {
    var o = opts || {};
    var isGroupChat = Boolean(o.isGroupChat);
    var activeBranchId = String(o.activeBranchId || "main");
    var settings = o.settings || {};
    var dreamEnabled = settings.dreamEnabled === true || settings.dreamEnabled === "true";

    // 严格门控：仅单聊主线且开启「昨夜梦痕」时生效，支线/群聊/关闭开关绝不消耗队列
    if (isGroupChat || activeBranchId !== "main" || !dreamEnabled) {
      return { injected: false, mode: "skipped", promptBlock: "" };
    }

    var charName = String(o.charName || "名士").trim();
    var charId = normalizeCharId(o.charId || charName);
    var userName = String(o.userName || "楼主").trim();
    var nowTs = Number(o.nowTs) || Date.now();
    var todayStr = new Date(nowTs).toLocaleDateString();

    var dreamRecord = loadLegacyDreamRecord(charId, charName);
    var forceWake = Boolean(dreamRecord.forceDreamNext || o.forceWake);

    // 1. 优先检查星屿待醒入梦实况队列
    var queueMap = readStorageJson(TRACE_QUEUE_KEY, {});
    var bucketKeys = findMatchingBucketKeys(queueMap, charId, charName);
    var readyTraces = [];
    var hasUnreadyPending = false;
    var queueDirty = false;

    for (var i = 0; i < bucketKeys.length; i++) {
      var bk = bucketKeys[i];
      var list = queueMap[bk] || [];
      var kept = [];
      for (var j = 0; j < list.length; j++) {
        var item = list[j];
        if (!item) continue;
        if (item.status !== "pending_wake") {
          queueDirty = true;
          continue;
        }
        var ageH = (nowTs - (Number(item.createdAt) || 0)) / 3600000;
        if (ageH > TRACE_TTL_HOURS) {
          queueDirty = true;
          continue;
        }
        if (isWakeWindowReady(item, nowTs, forceWake)) {
          readyTraces.push({ bucketKey: bk, item: item });
        } else {
          hasUnreadyPending = true;
          kept.push(item);
        }
      }
      if (kept.length !== list.length) {
        queueMap[bk] = kept;
        queueDirty = true;
      }
    }

    if (readyTraces.length > 0) {
      // 按优先级降序、创建时间降序选主实况
      readyTraces.sort(function (a, b) {
        var pa = Number(a.item.priority || 1);
        var pb = Number(b.item.priority || 1);
        if (pb !== pa) return pb - pa;
        return Number(b.item.createdAt || 0) - Number(a.item.createdAt || 0);
      });

      var primary = readyTraces[0].item;
      var secondary = readyTraces.length > 1 ? readyTraces[1].item : null;

      // 已选出的 readyTraces 全部视作本次消费，不留回 queueMap
      writeStorageJson(TRACE_QUEUE_KEY, queueMap);

      // 同步更新 legacy 记录并清零 forceDreamNext
      dreamRecord.lastChatTime = nowTs;
      dreamRecord.lastDreamDate = todayStr;
      dreamRecord.consumedToday = true;
      dreamRecord.forceDreamNext = false;
      saveLegacyDreamRecord(charId, charName, dreamRecord);

      var realPrompt = buildRealTracePromptBlock(primary, secondary, charName, userName);
      return {
        injected: true,
        mode: "star_isle_trace",
        trace: primary,
        secondaryTrace: secondary,
        promptBlock: realPrompt
      };
    }

    if (queueDirty) {
      writeStorageJson(TRACE_QUEUE_KEY, queueMap);
    }

    // 如果存在尚未跨夜的待醒实况，不注入泛泛通用梦痕以免冲突，静待次日触发
    if (hasUnreadyPending) {
      dreamRecord.lastChatTime = nowTs;
      dreamRecord.forceDreamNext = false;
      saveLegacyDreamRecord(charId, charName, dreamRecord);
      return { injected: false, mode: "waiting_next_day", promptBlock: "" };
    }

    // 2. 无星屿实况时，平滑降级为原有「浮生残梦」通用机制（并修复 forceDreamNext 清零）
    var hoursSinceLastChat = dreamRecord.lastChatTime ? (nowTs - dreamRecord.lastChatTime) / 3600000 : 999;
    var isNewDayOrLongGap = hoursSinceLastChat >= 4.0 || dreamRecord.lastDreamDate !== todayStr;
    var canTriggerDream = forceWake || (isNewDayOrLongGap && (!dreamRecord.consumedToday || dreamRecord.lastDreamDate !== todayStr));

    var shouldInjectGeneric = false;
    var fav = readFavourInfo(charId, charName);
    if (forceWake) {
      shouldInjectGeneric = true;
    } else if (canTriggerDream) {
      var baseProb = fav.favour >= 40 ? 0.65 : 0.50;
      if (Math.random() < baseProb) {
        shouldInjectGeneric = true;
      }
    }

    dreamRecord.lastChatTime = nowTs;
    dreamRecord.lastDreamDate = todayStr;
    dreamRecord.consumedToday = true;
    dreamRecord.forceDreamNext = false;
    saveLegacyDreamRecord(charId, charName, dreamRecord);

    if (!shouldInjectGeneric) {
      return { injected: false, mode: "generic_miss", promptBlock: "" };
    }

    var genericPrompt = [
      "",
      "【昨夜浮生残梦（晨间初醒微澜·最高机密）】",
      "你昨夜由于心绪牵挂与近日经历，恍惚做了一场光怪陆离、虚实莫辨的梦：",
      "- 梦中心境与对" + userName + "的印象：" + fav.attitude + "（羁绊：" + fav.relationship + "，好感度：" + fav.favour + "）",
      "- 梦境特征：光影斑驳、荒诞难明，隐约浮现着与" + userName + "有关的零碎幻境或心结余绪。",
      "",
      "【回复指令（仅限本条回复首句自然带过）】：",
      "刚从昨夜梦中初醒，梦的具体细节已如朝露蒸发，但心头仍挂着半句梦痕与浅浅余温。",
      "请在本次回复的第一句话开头，自然带出这半句晨间梦痕（20字以内，如呢喃提及昨夜那场似真似幻的长街、未尽的茶盏或心中微澜），随后立刻自然回归清醒，回复对方当前发来的话题。",
      "（注意：聊完首句后梦境便彻底消散，绝不可当成现实发生过的事实纠缠不休）。",
      ""
    ].join("\n");

    return {
      injected: true,
      mode: "generic_fallback",
      promptBlock: genericPrompt
    };
  }

  return {
    version: "1.0.0",
    REFRACT_SEEN_KEY: REFRACT_SEEN_KEY,
    TRACE_QUEUE_KEY: TRACE_QUEUE_KEY,
    buildChatRefractionPromptBlock: buildChatRefractionPromptBlock,
    recordDreamSessionForTrace: recordDreamSessionForTrace,
    peekPendingTracesForChar: peekPendingTracesForChar,
    consumeDreamTraceForChat: consumeDreamTraceForChat,
    isWakeWindowReady: isWakeWindowReady
  };
});

