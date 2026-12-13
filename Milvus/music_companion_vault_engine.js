/**
 * Milvus/music_companion_vault_engine.js
 * 修武扬文 ·「音律训练」严谨赏金公式（直通我的金库与收支明细）× 传讯名士同台合奏与战报转发独立引擎
 *
 * 严格遵循：
 * - .agents/skills/han-avatar-delivery/SKILL.md（单人名士过滤 + Number/String 双键头像解析）
 * - .agents/skills/han-minigame-mobile-hud/SKILL.md（移动端防重叠紧凑顶栏 + 0 Emoji 手绘矢量 SVG）
 * - .agents/skills/han-chat-card-forward/SKILL.md（主线/支线分流转发 + 精简气泡 + 只读详情 + LLM 读卡）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.MusicCompanionVaultEngine = api;
    root.MusicTrainingCardBubble = api.MusicTrainingCardBubble;
    root.formatMusicTrainingCardForLLM = api.formatMusicTrainingCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VAULT_KEY = "farm_coins";
  var DEFAULT_VAULT_BALANCE = 500;
  var DAILY_SOFT_CAP = 500;
  var SESSION_HARD_CAP = 180;
  var DAILY_DECAY_RATIO = 0.3;
  var COMPANION_PREF_KEY = "milvus_music_companion_selection";
  var PICKER_MODAL_ID = "milvus-music-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-music-forward-detail-modal";
  var TOAST_ID = "milvus-music-vault-toast";

  var settledSessions = new Set();

  // ==================== 1. 基础工具 ====================

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function getTodayKey(dt) {
    var d = dt instanceof Date ? dt : new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function flashToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100380;background:rgba(46,35,28,0.95);color:#FFF8EE;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.4px;" +
        "box-shadow:0 10px 26px rgba(0,0,0,0.28);border:1px solid rgba(255,179,0,0.55);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2400);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2750);
    } catch (_) {}
  }

  // ==================== 2. 严谨赏金公式与金库幂等入账 ====================

  function readVaultBalance() {
    try {
      if (!global.localStorage) return DEFAULT_VAULT_BALANCE;
      var raw = global.localStorage.getItem(VAULT_KEY);
      if (raw == null || raw === "") return DEFAULT_VAULT_BALANCE;
      var n = Number(raw);
      return isFinite(n) ? Math.round(n) : DEFAULT_VAULT_BALANCE;
    } catch (_) {
      return DEFAULT_VAULT_BALANCE;
    }
  }

  function readDailyEarned(dateKey) {
    var key = "milvus_music_daily_gold_" + (dateKey || getTodayKey());
    try {
      if (!global.localStorage) return 0;
      var n = Number(global.localStorage.getItem(key) || "0");
      return isFinite(n) && n > 0 ? Math.round(n) : 0;
    } catch (_) {
      return 0;
    }
  }

  function writeDailyEarned(dateKey, total) {
    var key = "milvus_music_daily_gold_" + (dateKey || getTodayKey());
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, String(Math.max(0, Math.round(total))));
      }
    } catch (_) {}
  }

  function evaluateRank(accuracy, isFullCombo) {
    if (isFullCombo && accuracy >= 0.96) return { rank: "SSS", mult: 1.60, tag: "绕梁三日 · 绝响" };
    if (accuracy >= 0.92) return { rank: "SS", mult: 1.35, tag: "珠落玉盘 · 妙手" };
    if (accuracy >= 0.85) return { rank: "S", mult: 1.15, tag: "丝竹清越 · 上品" };
    if (accuracy >= 0.72) return { rank: "A", mult: 1.00, tag: "韵律调和 · 佳作" };
    if (accuracy >= 0.55) return { rank: "B", mult: 0.80, tag: "偶有失拍 · 尚可" };
    return { rank: "C", mult: 0.55, tag: "弦音散乱 · 待练" };
  }

  function calculateMusicReward(metrics) {
    var m = metrics && typeof metrics === "object" ? metrics : {};
    var P = Math.max(0, Math.floor(Number(m.perfectCount) || 0));
    var G = Math.max(0, Math.floor(Number(m.greatCount) || 0));
    var M = Math.max(0, Math.floor(Number(m.missCount) || 0));
    var maxCombo = Math.max(0, Math.floor(Number(m.maxCombo) || 0));
    var durationSec = Math.max(1, Number(m.durationSec) || 90);
    var hasCompanion = Boolean(m.hasCompanion);
    var companionMode = m.companionMode === "duet" ? "duet" : "listen";
    var dailySoFar = Math.max(0, Number(m.dailyEarnedSoFar) || 0);

    var hits = P + G;
    var totalNotes = hits + M;
    var accuracy = totalNotes > 0 ? (P + 0.65 * G) / totalNotes : 0;
    var isFullCombo = M === 0 && hits >= 20;
    var rankInfo = evaluateRank(accuracy, isFullCombo);

    if (hits < 8 || totalNotes === 0) {
      return {
        eligible: false,
        reason: "有效命中不足 8 音，视作试音未成（0 金）",
        perfectCount: P,
        greatCount: G,
        missCount: M,
        totalNotes: totalNotes,
        maxCombo: maxCombo,
        accuracy: accuracy,
        accuracyPct: Math.round(accuracy * 1000) / 10,
        isFullCombo: false,
        rank: rankInfo.rank,
        rankTag: rankInfo.tag,
        rankMult: rankInfo.mult,
        baseGold: 0,
        comboBonus: 0,
        fcBonus: 0,
        trackMult: 1,
        charMult: 1,
        rawGold: 0,
        finalGold: 0,
        decayed: false,
        dailyEarnedBefore: dailySoFar,
        dailySoftCap: DAILY_SOFT_CAP
      };
    }

    var baseGold = Math.min(60, Math.round((0.75 * P + 0.45 * G) * 10) / 10);
    var comboBonus = Math.min(25, Math.floor(maxCombo * 0.35));
    var fcBonus = isFullCombo ? 15 : 0;
    var trackMult = Math.round(Math.max(0.60, Math.min(1.35, durationSec / 90)) * 100) / 100;
    var charMult = hasCompanion ? (companionMode === "duet" ? 1.10 : 1.05) : 1.00;

    var rawGold = Math.min(
      SESSION_HARD_CAP,
      Math.max(1, Math.round((baseGold + comboBonus + fcBonus) * rankInfo.mult * trackMult * charMult))
    );

    // 每日软上限 500 金：超出部分按 30% 衰减发放
    var finalGold = rawGold;
    var decayed = false;
    if (dailySoFar >= DAILY_SOFT_CAP) {
      finalGold = Math.max(1, Math.round(rawGold * DAILY_DECAY_RATIO));
      decayed = true;
    } else if (dailySoFar + rawGold > DAILY_SOFT_CAP) {
      var fullPart = DAILY_SOFT_CAP - dailySoFar;
      var overPart = rawGold - fullPart;
      finalGold = fullPart + Math.max(1, Math.round(overPart * DAILY_DECAY_RATIO));
      decayed = true;
    }

    return {
      eligible: true,
      reason: "",
      perfectCount: P,
      greatCount: G,
      missCount: M,
      totalNotes: totalNotes,
      maxCombo: maxCombo,
      accuracy: accuracy,
      accuracyPct: Math.round(accuracy * 1000) / 10,
      isFullCombo: isFullCombo,
      rank: rankInfo.rank,
      rankTag: rankInfo.tag,
      rankMult: rankInfo.mult,
      baseGold: baseGold,
      comboBonus: comboBonus,
      fcBonus: fcBonus,
      trackMult: trackMult,
      charMult: charMult,
      rawGold: rawGold,
      finalGold: finalGold,
      decayed: decayed,
      dailyEarnedBefore: dailySoFar,
      dailySoftCap: DAILY_SOFT_CAP
    };
  }

  function settleMusicSessionReward(opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    var sessionId = String(o.sessionId || "music_sess_" + Date.now());
    var todayKey = o.dateKey || getTodayKey();
    var dailyBefore = readDailyEarned(todayKey);

    var calc = calculateMusicReward({
      perfectCount: o.perfectCount,
      greatCount: o.greatCount,
      missCount: o.missCount,
      maxCombo: o.maxCombo,
      durationSec: o.durationSec,
      hasCompanion: Boolean(o.companion && o.companion.name),
      companionMode: o.companionMode,
      dailyEarnedSoFar: dailyBefore
    });

    if (settledSessions.has(sessionId)) {
      return Object.assign({}, calc, {
        sessionId: sessionId,
        alreadySettled: true,
        credited: 0,
        vaultBalance: readVaultBalance()
      });
    }
    settledSessions.add(sessionId);

    var currentBalance = readVaultBalance();
    if (!calc.eligible || calc.finalGold <= 0) {
      return Object.assign({}, calc, {
        sessionId: sessionId,
        alreadySettled: false,
        credited: 0,
        vaultBalance: currentBalance
      });
    }

    var nextBalance = currentBalance + calc.finalGold;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(VAULT_KEY, String(nextBalance));
      }
    } catch (_) {}
    writeDailyEarned(todayKey, dailyBefore + calc.finalGold);

    var companionDesc = o.companion && o.companion.name
      ? "·" + o.companion.name + (o.companionMode === "duet" ? "合奏" : "听曲")
      : "·独奏";
    var trackDesc = o.trackName ? "《" + String(o.trackName).slice(0, 16) + "》" : "";
    var sourceDesc = "修武扬文·音律训练" + trackDesc + "（" + calc.rank + "级" + companionDesc + "）";

    if (typeof global.addTransactionRecord === "function") {
      try {
        global.addTransactionRecord("income", calc.finalGold, sourceDesc);
      } catch (_) {}
    } else {
      try {
        if (global.localStorage) {
          var records = safeJsonParse(global.localStorage.getItem("wallet_transactions") || "[]", []);
          if (!Array.isArray(records)) records = [];
          records.unshift({
            id: Date.now() + Math.floor(Math.random() * 100),
            type: "income",
            amount: calc.finalGold,
            source: sourceDesc,
            date: new Date().toLocaleString()
          });
          global.localStorage.setItem("wallet_transactions", JSON.stringify(records.slice(0, 300)));
        }
        if (typeof global.dispatchEvent === "function" && typeof global.Event === "function") {
          global.dispatchEvent(new global.Event("walletTransactionsUpdated"));
        }
      } catch (_) {}
    }

    return Object.assign({}, calc, {
      sessionId: sessionId,
      alreadySettled: false,
      credited: calc.finalGold,
      vaultBalance: nextBalance,
      sourceDesc: sourceDesc
    });
  }

  // ==================== 3. han-avatar-delivery 单人名士筛选与头像解析 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || c.nickname || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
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
    try {
      if (global.localStorage) {
        xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
      }
    } catch (_) {}

    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (rawObj.id !== undefined && rawObj.id !== null) {
        keys.push(rawObj.id);
        var strId = String(rawObj.id);
        if (keys.indexOf(strId) === -1) keys.push(strId);
        if (/^\d+$/.test(strId)) {
          var numId = Number(strId);
          if (keys.indexOf(numId) === -1) keys.push(numId);
        }
      }
      if (rawObj.avatarId && keys.indexOf(rawObj.avatarId) === -1) keys.push(rawObj.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try {
          var val = await global.avatarStore.get(keys[i]);
          if (isUsableAvatarUrl(val)) return val;
        } catch (_) {}
      }
    }
    if (isUsableAvatarUrl(rawObj.avatar)) return rawObj.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  async function loadSingleCharacters() {
    var rawList = [];
    try {
      if (global.localStorage) {
        var parsed = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
        if (Array.isArray(parsed)) rawList = parsed;
      }
    } catch (_) {}

    var out = [];
    var seen = {};
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!isValidSingleCharacter(c)) continue;
      var sid = String(c.id);
      if (seen[sid]) continue;
      seen[sid] = true;
      var av = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: sid,
        name: String(c.name || c.nickname || "").trim(),
        avatar: av,
        profile: c.profile || {},
        rawObj: c
      });
    }
    return out;
  }

  function loadSavedCompanionPref() {
    if (!global.localStorage) return { charId: "", mode: "duet" };
    var p = safeJsonParse(global.localStorage.getItem(COMPANION_PREF_KEY) || "null", null);
    return {
      charId: p && p.charId ? String(p.charId) : "",
      mode: p && p.mode === "listen" ? "listen" : "duet"
    };
  }

  function saveCompanionPref(charId, mode) {
    if (!global.localStorage) return;
    try {
      global.localStorage.setItem(COMPANION_PREF_KEY, JSON.stringify({
        charId: String(charId || ""),
        mode: mode === "listen" ? "listen" : "duet"
      }));
    } catch (_) {}
  }

  // ==================== 4. 名士曲中零卡顿语录 & 曲终 AI 乐评 ====================

  var COMBO_LINES = {
    duet: [
      "拍子咬得很准，我来替你和这一段。",
      "弦音越来越顺了，继续保持这个势头。",
      "这一串连音漂亮，我刚好接上你的尾韵。",
      "好手速，满座风雅都压不住你的锋芒。",
      "默契渐佳，下一段我再帮你提半拍。"
    ],
    listen: [
      "听着倒颇为入耳，别分神。",
      "这几拍落得干脆，不错。",
      "渐入佳境了，我且再听一段。",
      "手腕稳得很，这一段值得浮一大白。"
    ]
  };

  var MISS_LINES = [
    "莫慌，漏了一拍罢了，盯紧下一道音符。",
    "呼吸放稳，我替你压着拍子，接着来。",
    "无妨，曲中偶有错音也无伤大雅，稳住。"
  ];

  function pickOfflineReview(companionName, settlement, mode) {
    var who = companionName || "乐师";
    var act = mode === "duet" ? "与你合奏这一曲" : "在席间听完你这一曲";
    if (settlement.rank === "SSS" || settlement.rank === "SS") {
      return who + "：" + act + "，指法清越、丝毫不乱，真乃绕梁之音。这点薄赏你且收好，改日再续一曲。";
    }
    if (settlement.rank === "S" || settlement.rank === "A") {
      return who + "：" + act + "，节奏稳妥、韵味颇足，虽偶有微瑕却无损整体气韵，赏金已入你金库。";
    }
    return who + "：" + act + "，虽有几处抢拍漏音，倒也听出你的用心。歇口茶，下回再练必定更顺手。";
  }

  async function generateCompanionMusicReview(opts) {
    var companion = opts && opts.companion;
    var settlement = opts && opts.settlement;
    if (!companion || !settlement) return "";
    var fallback = pickOfflineReview(companion.name, settlement, opts.companionMode);
    if (typeof global.sendToLLM !== "function") return fallback;

    try {
      var worldContext = typeof global.getWorldBookContext === "function" ? ((await global.getWorldBookContext()) || "") : "";
      var p = companion.profile || {};
      var charDesc = [
        "姓名：" + companion.name + "（ID:" + companion.id + "）",
        p.mbti ? "MBTI：" + p.mbti : "",
        (p.constellation || p.zodiac) ? "星座：" + (p.constellation || p.zodiac) : "",
        p.style ? "语言风格：" + p.style : "",
        p.personality ? "性格特点：" + p.personality : "",
        (p.background || p.bio) ? "个人背景：" + String(p.background || p.bio).slice(0, 220) : ""
      ].filter(Boolean).join("；");

      var sysPrompt = "你是沉浸式角色扮演 AI。刚刚在修武扬文「音律训练」中陪伴或与用户合奏完一首曲子。请严格按照你的人设与语言风格，写 2~3 句简短乐评（40~90字），禁止使用 Emoji 与括号动作描述。";
      var userPrompt = [
        worldContext ? "【世界书】\n" + String(worldContext).slice(0, 600) : "",
        "【你的角色配置】\n" + charDesc,
        "【本局演奏战绩】曲目：" + (opts.trackName || "雅乐练习曲") +
          "；陪伴方式：" + (opts.companionMode === "duet" ? "琴瑟合奏" : "听曲品茗") +
          "；评级：" + settlement.rank + "（" + settlement.rankTag + "）" +
          "；准度：" + settlement.accuracyPct + "%" +
          "；最高连击：" + settlement.maxCombo +
          "；完美 " + settlement.perfectCount + " / 优秀 " + settlement.greatCount + " / 漏击 " + settlement.missCount +
          "；获得音律赏金：" + settlement.finalGold + " 金。",
        "请直接输出你对用户这场演奏的评价与反应（纯文本，无引号前缀）。"
      ].filter(Boolean).join("\n\n");

      return await new Promise(function (resolve) {
        global.sendToLLM(
          [{ role: "system", content: sysPrompt }, { role: "user", content: userPrompt }],
          null,
          function (reply) {
            var txt = String(reply || "").trim();
            resolve(txt || fallback);
          },
          function () { resolve(fallback); }
        );
      });
    } catch (_) {
      return fallback;
    }
  }

  // ==================== 5. han-chat-card-forward 战报转发闭环 ====================

  function normalizeCardPayload(rec) {
    var r = rec && typeof rec === "object" ? rec : {};
    return {
      trackName: String(r.trackName || "雅乐练习曲").trim(),
      rank: String(r.rank || "A").trim(),
      rankTag: String(r.rankTag || "韵律调和 · 佳作").trim(),
      score: Number(r.score || 0),
      accuracyPct: Number(r.accuracyPct || 0),
      maxCombo: Number(r.maxCombo || 0),
      perfectCount: Number(r.perfectCount || 0),
      greatCount: Number(r.greatCount || 0),
      missCount: Number(r.missCount || 0),
      finalGold: Number(r.finalGold || 0),
      companionName: String(r.companionName || "").trim(),
      companionMode: r.companionMode === "duet" ? "duet" : "listen",
      review: String(r.review || "").trim().slice(0, 220),
      createdAt: Number(r.createdAt || Date.now())
    };
  }

  function buildForwardCardMessage(record, opts) {
    var norm = normalizeCardPayload(record);
    var now = Date.now();
    var note = String((opts && opts.forwardNote) || "").trim().slice(0, 120);
    var preview = "[音律雅集战报] 《" + norm.trackName + "》" + norm.rank + "级 · 准度" + norm.accuracyPct + "% · 赏" + norm.finalGold + "金";
    return {
      id: "fwd_music_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "music_training_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: nowTimeStr(now),
      text: preview,
      content: Object.assign({}, norm, {
        title: norm.trackName,
        forwardNote: note
      })
    };
  }

  async function forwardToCharacter(record, targetChar, forwardNote) {
    if (!targetChar) return { ok: false, error: "未选择名士" };
    var baseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
    var timelineOpt = { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

    if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
      var picked = await global.ChatBranchTimelineEngine.pickTimelineForChar({
        rawId: baseId,
        id: baseId,
        name: targetChar.name
      });
      if (!picked) return { ok: false, cancelled: true };
      timelineOpt = picked;
    }

    var isBranch = Boolean(timelineOpt.isBranch);
    var targetStorageId = isBranch ? String(timelineOpt.storageId) : baseId;
    var cardMsg = buildForwardCardMessage(record, { forwardNote: forwardNote });
    var noteText = String(forwardNote || "").trim().slice(0, 120);
    var noteMsg = noteText
      ? {
          id: "fwd_music_note_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
          type: "text",
          isMe: true,
          sender: "user",
          timestamp: cardMsg.timestamp + 1,
          time: nowTimeStr(cardMsg.timestamp + 1),
          text: noteText
        }
      : null;

    var previewText = noteMsg ? noteMsg.text : cardMsg.text;

    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
        await global.chatHistoryStore.saveMessage(targetStorageId, cardMsg);
        if (noteMsg) await global.chatHistoryStore.saveMessage(targetStorageId, noteMsg);
      }
    } catch (e) {
      return { ok: false, error: (e && e.message) || "写入传讯记录失败" };
    }

    if (isBranch) {
      try {
        if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
          await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(baseId, timelineOpt.branchId, previewText, cardMsg.timestamp);
        }
      } catch (_) {}
    } else if (global.localStorage) {
      try {
        var histKey = "t8_chat_history_" + String(baseId);
        var hist = safeJsonParse(global.localStorage.getItem(histKey) || "[]", []);
        if (!Array.isArray(hist)) hist = [];
        hist.push(cardMsg);
        if (noteMsg) hist.push(noteMsg);
        if (hist.length > 300) hist = hist.slice(-300);
        global.localStorage.setItem(histKey, JSON.stringify(hist));

        var chatList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
        if (Array.isArray(chatList)) {
          for (var i = 0; i < chatList.length; i++) {
            if (String(chatList[i] && chatList[i].id) === String(baseId)) {
              chatList[i].lastMessage = previewText;
              chatList[i].time = cardMsg.time;
              chatList[i].timestamp = cardMsg.timestamp;
              break;
            }
          }
          global.localStorage.setItem("t8_chat_list", JSON.stringify(chatList));
        }
      } catch (_) {}
    }

    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { charId: String(baseId), storageId: targetStorageId, isBranch: isBranch } }));
      }
    } catch (_) {}

    return { ok: true, charName: targetChar.name, timelineLabel: timelineOpt.timelineLabel || "主线", cardMsg: cardMsg };
  }

  function closeForwardPicker() {
    if (!global.document) return;
    var old = global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  async function openForwardPicker(record) {
    if (!global.document || !global.document.body) return;
    closeForwardPicker();
    var norm = normalizeCardPayload(record);
    var chars = await loadSingleCharacters();

    var mask = global.document.createElement("div");
    mask.id = PICKER_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100340;background:rgba(30,22,16,0.58);" +
      "backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px 10px 0;";

    var listHtml = chars.length === 0
      ? '<div style="text-align:center;padding:24px 10px;font-size:12.5px;color:#8D755C;">暂未检测到可转发的传讯名士</div>'
      : chars.map(function (c, idx) {
          var av = c.avatar
            ? '<img src="' + escHtml(c.avatar) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block;">'
            : '<span style="font-size:14px;font-weight:700;color:#8C5828;">' + escHtml(c.name.slice(0, 1)) + "</span>";
          return (
            '<button type="button" data-ms-fwd-idx="' + idx + '" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border-radius:12px;border:1px solid #EBD7B8;background:#FFFDF9;cursor:pointer;text-align:left;">' +
              '<div style="width:36px;height:36px;border-radius:50%;overflow:hidden;border:1.5px solid #E5B97A;background:#FFF3DF;display:flex;align-items:center;justify-content:center;flex-shrink:0;">' + av + "</div>" +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:#4E3524;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
                '<div style="font-size:10.5px;color:#8F7459;margin-top:1px;">点击选择主线/支线发送音律雅集战报</div>' +
              "</div>" +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C27D38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
            "</button>"
          );
        }).join("");

    mask.innerHTML =
      '<div style="width:100%;max-width:440px;max-height:78dvh;background:#FFFBF3;border-radius:20px 20px 0 0;border:1.5px solid #E5C28E;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -10px 32px rgba(34,20,10,0.34);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:13px 16px 10px;border-bottom:1px solid #F0DFC3;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#FFF5E3,#FDECD0);">' +
          '<div>' +
            '<div style="font-size:14px;font-weight:800;color:#4E3524;">转发音律雅集战报</div>' +
            '<div style="font-size:10.5px;color:#8E6740;">《' + escHtml(norm.trackName) + "》· " + escHtml(norm.rank) + "级 · 准度 " + norm.accuracyPct + "% · 赏 " + norm.finalGold + " 金</div>" +
          "</div>" +
          '<button type="button" id="ms-fwd-close" style="border:1px solid #DFBA84;background:#FFFDF9;color:#7D5630;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">取消</button>' +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 14px 4px;">' +
          '<input id="ms-fwd-note" type="text" maxlength="120" placeholder="附上一句话一起发给 TA（可选）…" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #E8CFA8;background:#FFFFFF;font-size:12px;color:#4E3524;outline:none;">' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:0;overflow-y:auto;padding:8px 14px 18px;display:flex;flex-direction:column;gap:8px;">' + listHtml + "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    mask.onclick = function (ev) { if (ev.target === mask) closeForwardPicker(); };
    var closeBtn = mask.querySelector("#ms-fwd-close");
    if (closeBtn) closeBtn.onclick = closeForwardPicker;

    var btns = mask.querySelectorAll("[data-ms-fwd-idx]");
    for (var j = 0; j < btns.length; j++) {
      btns[j].onclick = async function () {
        var idx = Number(this.getAttribute("data-ms-fwd-idx"));
        var ch = chars[idx];
        var noteEl = mask.querySelector("#ms-fwd-note");
        var note = noteEl ? noteEl.value : "";
        closeForwardPicker();
        var res = await forwardToCharacter(norm, ch, note);
        if (res && res.ok) {
          flashToast("已发送音律战报给 " + res.charName + "（" + res.timelineLabel + "）");
        } else if (!res || !res.cancelled) {
          flashToast((res && res.error) || "转发失败");
        }
      };
    }
  }

  function closeDetailModal() {
    if (!global.document) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function openDetailModal(content) {
    if (!global.document || !global.document.body || !content) return;
    closeDetailModal();
    var norm = normalizeCardPayload(content);
    var mask = global.document.createElement("div");
    mask.id = DETAIL_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100350;background:rgba(28,20,14,0.62);" +
      "backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:18px;";

    mask.innerHTML =
      '<div style="width:100%;max-width:380px;max-height:80dvh;background:#FFFBF3;border-radius:18px;border:1.5px solid #E5C28E;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(24,14,8,0.36);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:14px 16px 11px;border-bottom:1px solid #F0DFC3;background:linear-gradient(135deg,#FFF5E3,#FDECD0);display:flex;align-items:center;justify-content:space-between;">' +
          '<div>' +
            '<div style="font-size:10.5px;color:#A86A28;font-weight:700;letter-spacing:1px;">修武扬文 · 音律雅集战报</div>' +
            '<div style="font-size:15px;font-weight:800;color:#4E3524;margin-top:2px;">《' + escHtml(norm.trackName) + "》</div>" +
          "</div>" +
          '<button type="button" id="ms-det-close" style="border:1px solid #DFBA84;background:#FFFDF9;color:#7D5630;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">关闭</button>' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:12px;background:#FFFFFF;border:1px solid #EEDBBF;">' +
            '<div><div style="font-size:22px;font-weight:900;color:#C86A24;">' + escHtml(norm.rank) + ' 级</div><div style="font-size:11px;color:#8D6B4A;">' + escHtml(norm.rankTag) + "</div></div>" +
            '<div style="text-align:right;"><div style="font-size:14px;font-weight:800;color:#4E3524;">赏金 +' + norm.finalGold + ' 金</div><div style="font-size:11px;color:#8D6B4A;">准度 ' + norm.accuracyPct + "% · 连击 " + norm.maxCombo + "</div></div>" +
          "</div>" +
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;font-size:11px;">' +
            '<div style="padding:7px 4px;border-radius:9px;background:#FFF3DF;color:#9A5B1F;">完美 <b>' + norm.perfectCount + "</b></div>" +
            '<div style="padding:7px 4px;border-radius:9px;background:#EEF6F0;color:#427154;">优秀 <b>' + norm.greatCount + "</b></div>" +
            '<div style="padding:7px 4px;border-radius:9px;background:#F7ECEA;color:#A14E40;">漏击 <b>' + norm.missCount + "</b></div>" +
          "</div>" +
          (norm.review
            ? '<div style="padding:10px 12px;border-radius:11px;background:#FFFFFF;border:1px solid #EEDBBF;font-size:12.5px;color:#4E3524;line-height:1.65;">' +
                '<div style="font-size:10.5px;font-weight:700;color:#A86A28;margin-bottom:4px;">' + escHtml(norm.companionName ? norm.companionName + " 的乐评" : "雅集评语") + "</div>" +
                escHtml(norm.review) +
              "</div>"
            : "") +
          (content.forwardNote
            ? '<div style="padding:8px 11px;border-radius:10px;background:#FFF7EB;border:1px dashed #DFBA84;font-size:11.5px;color:#7D5630;">附言：' + escHtml(content.forwardNote) + "</div>"
            : "") +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 16px 13px;border-top:1px solid #F0DFC3;background:#FFF9EE;display:flex;justify-content:flex-end;">' +
          '<button type="button" id="ms-det-ok" style="padding:6px 18px;border-radius:999px;border:none;background:#C87D32;color:#FFFDF9;font-size:12px;font-weight:700;cursor:pointer;">收起</button>' +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    mask.onclick = function (ev) { if (ev.target === mask) closeDetailModal(); };
    var c1 = mask.querySelector("#ms-det-close");
    var c2 = mask.querySelector("#ms-det-ok");
    if (c1) c1.onclick = closeDetailModal;
    if (c2) c2.onclick = closeDetailModal;
  }

  function MusicTrainingCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && props.msg) || {};
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var norm = normalizeCardPayload(content);

    return React.createElement(
      "div",
      {
        onClick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          openDetailModal(content);
        },
        style: {
          width: "224px",
          maxWidth: "100%",
          background: "linear-gradient(155deg, #FFFBF2 0%, #FDECD2 100%)",
          border: "1px solid #E5C18A",
          borderRadius: "13px",
          padding: "10px 12px",
          boxShadow: "0 3px 10px rgba(138, 88, 36, 0.14)",
          cursor: "pointer",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif",
          color: "#4E3524",
          userSelect: "none"
        }
      },
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "5px" } },
        React.createElement(
          "span",
          { style: { fontSize: "10px", fontWeight: "700", color: "#A86A28", background: "rgba(232,175,90,0.22)", padding: "1.5px 7px", borderRadius: "999px" } },
          "修武扬文 · 音律战报"
        ),
        React.createElement("span", { style: { fontSize: "11px", fontWeight: "900", color: "#C86A24" } }, norm.rank + "级")
      ),
      React.createElement(
        "div",
        { style: { fontSize: "13px", fontWeight: "800", color: "#442C1B", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } },
        "《" + norm.trackName + "》"
      ),
      React.createElement(
        "div",
        { style: { marginTop: "5px", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "10.5px", color: "#7E5D3E" } },
        React.createElement("span", null, "准度 " + norm.accuracyPct + "% · 连击 " + norm.maxCombo),
        React.createElement("span", { style: { fontWeight: "700", color: "#B8661E" } }, "+" + norm.finalGold + " 金")
      )
    );
  }

  function formatMusicTrainingCardForLLM(msg) {
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var norm = normalizeCardPayload(content);
    var lines = [
      "[用户从修武扬文「音律训练」转发了一份演奏战报]",
      "曲目：《" + norm.trackName + "》｜评级：" + norm.rank + "级（" + norm.rankTag + "）",
      "战绩：准度 " + norm.accuracyPct + "%，最高连击 " + norm.maxCombo + "（完美 " + norm.perfectCount + " / 优秀 " + norm.greatCount + " / 漏击 " + norm.missCount + "），获得音律赏金 " + norm.finalGold + " 金。"
    ];
    if (norm.companionName) {
      lines.push("同席名士：" + norm.companionName + "（" + (norm.companionMode === "duet" ? "琴瑟合奏" : "听曲品茗") + "）");
    }
    if (norm.review) lines.push("乐评：" + norm.review);
    if (content.forwardNote) lines.push("转发附言：" + String(content.forwardNote));
    return {
      role: msg && msg.isMe === false ? "assistant" : "user",
      content: lines.join("\n")
    };
  }

  // ==================== 6. React 组件：赛前选人胶囊 & 曲中零卡顿气泡 ====================

  function MusicCompanionHud(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var gameState = props.gameState;
    var combo = Number(props.combo || 0);
    var missCount = Number(props.missCount || 0);
    var companion = props.companion;
    var companionMode = props.companionMode || "duet";
    var onSelectCompanion = props.onSelectCompanion || function () {};
    var onChangeMode = props.onChangeMode || function () {};

    var _openPicker = useState(false);
    var openPicker = _openPicker[0];
    var setOpenPicker = _openPicker[1];

    var _chars = useState([]);
    var chars = _chars[0];
    var setChars = _chars[1];

    var _bubble = useState("");
    var bubble = _bubble[0];
    var setBubble = _bubble[1];

    var lastBubbleAtRef = useRef(0);
    var lastMilestoneRef = useRef(0);
    var lastMissRef = useRef(0);

    // 首次加载保存的默认名士
    useEffect(function () {
      var cancelled = false;
      loadSingleCharacters().then(function (list) {
        if (cancelled) return;
        setChars(list);
        if (!companion) {
          var saved = loadSavedCompanionPref();
          if (saved.charId) {
            var hit = list.find(function (c) { return c.id === saved.charId; });
            if (hit) {
              onSelectCompanion(hit);
              onChangeMode(saved.mode);
            }
          }
        }
      });
      return function () { cancelled = true; };
    }, []);

    // 重置局内里程碑
    useEffect(function () {
      if (gameState !== "playing") {
        lastMilestoneRef.current = 0;
        lastMissRef.current = 0;
        setBubble("");
      }
    }, [gameState]);

    // 曲中连击喝彩 / 连续漏击安抚（4.5s 节流，0 阻塞）
    useEffect(function () {
      if (gameState !== "playing" || !companion) return;
      var now = Date.now();
      if (now - lastBubbleAtRef.current < 4500) return;

      var milestones = [15, 30, 50, 80, 100];
      for (var i = milestones.length - 1; i >= 0; i--) {
        if (combo >= milestones[i] && lastMilestoneRef.current < milestones[i]) {
          lastMilestoneRef.current = milestones[i];
          lastBubbleAtRef.current = now;
          var pool = COMBO_LINES[companionMode] || COMBO_LINES.duet;
          var line = pool[i % pool.length];
          setBubble(line);
          setTimeout(function () { setBubble(function (p) { return p === line ? "" : p; }); }, 2300);
          return;
        }
      }
      if (missCount - lastMissRef.current >= 3) {
        lastMissRef.current = missCount;
        lastBubbleAtRef.current = now;
        var mLine = MISS_LINES[missCount % MISS_LINES.length];
        setBubble(mLine);
        setTimeout(function () { setBubble(function (p) { return p === mLine ? "" : p; }); }, 2300);
      }
    }, [combo, missCount, gameState, companion, companionMode]);

    return h(
      React.Fragment,
      null,
      // 左侧舞台空白区磨砂胶囊（与右侧计分板对称，完全避开顶栏与下半屏音律五线谱）
      h(
        "button",
        {
          type: "button",
          onClick: function (e) {
            e.stopPropagation();
            loadSingleCharacters().then(setChars);
            setOpenPicker(true);
          },
          style: {
            position: "absolute",
            top: "max(108px, env(safe-area-inset-top) + 92px)",
            left: "10px",
            zIndex: 60,
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            maxWidth: "126px",
            padding: "5px 10px",
            borderRadius: "999px",
            border: "1px solid rgba(255,220,160,0.58)",
            background: "rgba(38,28,22,0.72)",
            backdropFilter: "blur(6px)",
            WebkitBackdropFilter: "blur(6px)",
            color: "#FFF7E6",
            fontSize: "11px",
            fontWeight: 700,
            cursor: "pointer",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            boxShadow: "0 4px 12px rgba(0,0,0,0.24)"
          }
        },
        companion && companion.avatar
          ? h("img", { src: companion.avatar, alt: "", style: { width: "16px", height: "16px", borderRadius: "50%", objectFit: "cover", flexShrink: 0 } })
          : h(
              "svg",
              { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "#FFD180", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
              h("path", { d: "M9 18V5l12-2v13" }),
              h("circle", { cx: "6", cy: "18", r: "3" }),
              h("circle", { cx: "18", cy: "16", r: "3" })
            ),
        h(
          "span",
          { style: { overflow: "hidden", textOverflow: "ellipsis" } },
          companion ? (companion.name + " · " + (companionMode === "duet" ? "合奏" : "听曲")) : "邀名士同席"
        )
      ),

      // 曲中零阻塞喝彩/稳拍磨砂气泡（位于左侧舞台胶囊正下方，完全在音律五线谱上方）
      gameState === "playing" &&
        companion &&
        bubble &&
        h(
          "div",
          {
            style: {
              position: "absolute",
              top: "max(144px, env(safe-area-inset-top) + 128px)",
              left: "10px",
              zIndex: 55,
              pointerEvents: "none",
              maxWidth: "56vw",
              display: "flex",
              alignItems: "center",
              gap: "7px",
              padding: "6px 12px",
              borderRadius: "999px",
              background: "rgba(36,26,20,0.78)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              border: "1px solid rgba(255,204,128,0.65)",
              color: "#FFF8EA",
              fontSize: "11.5px",
              fontWeight: 600,
              boxShadow: "0 6px 18px rgba(0,0,0,0.28)"
            }
          },
          companion.avatar &&
            h("img", { src: companion.avatar, alt: "", style: { width: "20px", height: "20px", borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: "1px solid #FFD180" } }),
          h("span", null, companion.name + "：" + bubble)
        ),

      // 名士选人抽屉
      openPicker &&
        h(
          "div",
          {
            onClick: function (e) { if (e.target === e.currentTarget) setOpenPicker(false); },
            style: {
              position: "fixed",
              inset: 0,
              zIndex: 100320,
              background: "rgba(24,18,14,0.6)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center"
            }
          },
          h(
            "div",
            {
              style: {
                width: "100%",
                maxWidth: "430px",
                maxHeight: "76dvh",
                background: "#FFFBF3",
                borderTopLeftRadius: "20px",
                borderTopRightRadius: "20px",
                borderTop: "1.5px solid #E5C28E",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                fontFamily: "'Noto Serif SC','Songti SC',serif",
                color: "#4E3524"
              }
            },
            h(
              "div",
              { style: { padding: "13px 16px 10px", borderBottom: "1px solid #F0DFC3", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#FFF4E0" } },
              h("div", { style: { fontSize: "14px", fontWeight: 800 } }, "邀传讯名士同席音律"),
              h("button", { type: "button", onClick: function () { setOpenPicker(false); }, style: { border: "1px solid #DFBA84", background: "#FFFDF9", color: "#7D5630", borderRadius: "999px", padding: "3px 10px", fontSize: "11px", fontWeight: 700, cursor: "pointer" } }, "关闭")
            ),
            h(
              "div",
              { style: { padding: "10px 14px 4px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
              [
                { key: "duet", label: "琴瑟合奏（赏金 ×1.10）" },
                { key: "listen", label: "听曲品茗（赏金 ×1.05）" }
              ].map(function (m) {
                var act = companionMode === m.key;
                return h(
                  "button",
                  {
                    key: m.key,
                    type: "button",
                    onClick: function () {
                      onChangeMode(m.key);
                      if (companion) saveCompanionPref(companion.id, m.key);
                    },
                    style: {
                      padding: "6px 8px",
                      borderRadius: "999px",
                      border: act ? "1.4px solid #C87D32" : "1px solid #E5D4B8",
                      background: act ? "#C87D32" : "#FFFFFF",
                      color: act ? "#FFFFFF" : "#7D5630",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  m.label
                );
              })
            ),
            h(
              "div",
              { style: { flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: "8px 14px 18px", display: "flex", flexDirection: "column", gap: "7px" } },
              h(
                "button",
                {
                  type: "button",
                  onClick: function () {
                    onSelectCompanion(null);
                    saveCompanionPref("", companionMode);
                    setOpenPicker(false);
                  },
                  style: {
                    padding: "8px 11px",
                    borderRadius: "11px",
                    border: !companion ? "1.4px solid #C87D32" : "1px solid #EAD7BA",
                    background: !companion ? "#FFF4E0" : "#FFFFFF",
                    color: "#6E4D2D",
                    fontSize: "12px",
                    fontWeight: 700,
                    textAlign: "left",
                    cursor: "pointer"
                  }
                },
                "单人独奏（不邀名士）"
              ),
              chars.map(function (c) {
                var selected = companion && companion.id === c.id;
                return h(
                  "button",
                  {
                    key: c.id,
                    type: "button",
                    onClick: function () {
                      onSelectCompanion(c);
                      saveCompanionPref(c.id, companionMode);
                      setOpenPicker(false);
                    },
                    style: {
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "8px 11px",
                      borderRadius: "11px",
                      border: selected ? "1.5px solid #C87D32" : "1px solid #EAD7BA",
                      background: selected ? "#FFF4E0" : "#FFFFFF",
                      cursor: "pointer",
                      textAlign: "left"
                    }
                  },
                  h(
                    "div",
                    { style: { width: "32px", height: "32px", borderRadius: "50%", overflow: "hidden", border: "1.2px solid #E5B97A", background: "#FFF3DF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } },
                    c.avatar
                      ? h("img", { src: c.avatar, alt: "", style: { width: "100%", height: "100%", objectFit: "cover" } })
                      : h("span", { style: { fontSize: "13px", fontWeight: 700, color: "#8C5828" } }, c.name.slice(0, 1))
                  ),
                  h("span", { style: { fontSize: "13px", fontWeight: 700, color: "#4E3524" } }, c.name)
                );
              })
            )
          )
        )
    );
  }

  // ==================== 7. React 组件：曲终赏金公式与名士乐评面板 ====================

  function MusicResultEnhancePanel(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    var sessionId = props.sessionId;
    var companion = props.companion;
    var companionMode = props.companionMode || "duet";
    var trackName = props.trackName || "雅乐练习曲";

    var _settlement = useState(null);
    var settlement = _settlement[0];
    var setSettlement = _settlement[1];

    var _review = useState("");
    var review = _review[0];
    var setReview = _review[1];

    var _loadingReview = useState(false);
    var loadingReview = _loadingReview[0];
    var setLoadingReview = _loadingReview[1];

    useEffect(function () {
      var res = settleMusicSessionReward({
        sessionId: sessionId,
        perfectCount: props.perfectCount,
        greatCount: props.greatCount,
        missCount: props.missCount,
        maxCombo: props.maxCombo,
        durationSec: props.durationSec,
        companion: companion,
        companionMode: companionMode,
        trackName: trackName
      });
      setSettlement(res);

      if (companion && res.eligible) {
        setLoadingReview(true);
        generateCompanionMusicReview({
          companion: companion,
          companionMode: companionMode,
          settlement: res,
          trackName: trackName
        }).then(function (txt) {
          setReview(txt);
          setLoadingReview(false);
        });
      }
    }, [sessionId]);

    if (!settlement) return null;

    return h(
      "div",
      {
        style: {
          margin: "0 0 16px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          textAlign: "left"
        }
      },
      // 评级 + 赏金公式拆解卡
      h(
        "div",
        {
          style: {
            background: "#FFFBF2",
            border: "1.2px solid #EBC68E",
            borderRadius: "14px",
            padding: "11px 12px"
          }
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "baseline", gap: "6px" } },
            h("span", { style: { fontSize: "20px", fontWeight: 900, color: "#D46B1E" } }, settlement.rank + " 级"),
            h("span", { style: { fontSize: "11px", color: "#8C643C", fontWeight: 700 } }, settlement.rankTag + " · 准度 " + settlement.accuracyPct + "%")
          ),
          h(
            "div",
            { style: { fontSize: "13.5px", fontWeight: 900, color: settlement.finalGold > 0 ? "#B85D19" : "#9E8D7B" } },
            settlement.finalGold > 0 ? ("入库 +" + settlement.finalGold + " 金") : "未入库 (0 金)"
          )
        ),
        settlement.eligible
          ? h(
              "div",
              { style: { fontSize: "10.5px", color: "#7B6147", lineHeight: 1.55, borderTop: "1px dashed #EAD4B3", paddingTop: "6px" } },
              "公式：(基础 " + settlement.baseGold + " + 连击 " + settlement.comboBonus + (settlement.fcBonus ? " + 全连 15" : "") + ") × 评级 " + settlement.rankMult + " × 时长 " + settlement.trackMult + (settlement.charMult > 1 ? " × 同席 " + settlement.charMult : "") +
              (settlement.decayed ? "（今日音律赏金已超500金，超出部分按30%衰减）" : "") +
              " ｜ 当前金库：" + settlement.vaultBalance + " 金"
            )
          : h("div", { style: { fontSize: "11px", color: "#9C846E" } }, settlement.reason)
      ),

      // 名士乐评卡
      companion &&
        settlement.eligible &&
        h(
          "div",
          {
            style: {
              background: "#FFFFFF",
              border: "1px solid #ECD8BC",
              borderRadius: "13px",
              padding: "10px 12px"
            }
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "7px", marginBottom: "5px" } },
            companion.avatar &&
              h("img", { src: companion.avatar, alt: "", style: { width: "22px", height: "22px", borderRadius: "50%", objectFit: "cover", border: "1px solid #E5B97A" } }),
            h("span", { style: { fontSize: "11.5px", fontWeight: 800, color: "#9A5B1F" } }, companion.name + " 的听曲乐评")
          ),
          h(
            "div",
            { style: { fontSize: "12px", color: "#4E3524", lineHeight: 1.65 } },
            loadingReview ? (companion.name + " 正在斟酌乐评…") : (review || pickOfflineReview(companion.name, settlement, companionMode))
          )
        ),

      // 一键转发战报至传讯
      h(
        "button",
        {
          type: "button",
          onClick: function () {
            openForwardPicker({
              trackName: trackName,
              rank: settlement.rank,
              rankTag: settlement.rankTag,
              score: props.score,
              accuracyPct: settlement.accuracyPct,
              maxCombo: settlement.maxCombo,
              perfectCount: settlement.perfectCount,
              greatCount: settlement.greatCount,
              missCount: settlement.missCount,
              finalGold: settlement.finalGold,
              companionName: companion ? companion.name : "",
              companionMode: companionMode,
              review: review || (companion ? pickOfflineReview(companion.name, settlement, companionMode) : "")
            });
          },
          style: {
            width: "100%",
            padding: "9px 14px",
            borderRadius: "20px",
            border: "1.3px solid #D98A36",
            background: "#FFF6E6",
            color: "#A85E19",
            fontSize: "12.5px",
            fontWeight: 800,
            cursor: "pointer"
          }
        },
        "转发音律战报至传讯"
      )
    );
  }

  return {
    calculateMusicReward: calculateMusicReward,
    settleMusicSessionReward: settleMusicSessionReward,
    loadSingleCharacters: loadSingleCharacters,
    generateCompanionMusicReview: generateCompanionMusicReview,
    buildForwardCardMessage: buildForwardCardMessage,
    forwardToCharacter: forwardToCharacter,
    openForwardPicker: openForwardPicker,
    openDetailModal: openDetailModal,
    MusicCompanionHud: MusicCompanionHud,
    MusicResultEnhancePanel: MusicResultEnhancePanel,
    MusicTrainingCardBubble: MusicTrainingCardBubble,
    formatMusicTrainingCardForLLM: formatMusicTrainingCardForLLM
  };
});

