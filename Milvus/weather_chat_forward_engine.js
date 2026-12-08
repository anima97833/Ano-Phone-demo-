/**
 * Milvus/weather_chat_forward_engine.js
 * 「天气 APP · 晴雨叮嘱 & 协纪黄历」传讯私聊卡片转发独立模块化引擎
 *
 * 架构红线（严格遵循 han-chat-card-forward & han-avatar-delivery）：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄路由分发，绝不膨胀主包）；全程 0 Emoji（手绘古风矢量 SVG）
 * 2. 传讯名士筛选严格剔除群聊/系统元数据，头像解析严格保留 Number + String 双键查 avatarStore + 绣衣楼兜底 + onerror 首字印章
 * 3. 转发目标选择支持主线 / 平行支线（ChatBranchTimelineEngine.pickTimelineForChar），主线严格保留 rawId 原始类型
 * 4. 传讯内展示克制精简古风气泡（window.WeatherForwardCardBubble），点击弹出只读详情弹窗（无删除按钮）
 * 5. 提供标准 LLM 格式化器（window.formatWeatherForwardCardForLLM），让 AI 名士准确读懂并自然回复天气提醒或黄历卡片
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.WeatherChatForwardEngine = api;
    root.WeatherForwardCardBubble = api.WeatherForwardCardBubble;
    root.formatWeatherForwardCardForLLM = api.formatWeatherForwardCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var _styleInjected = false;
  var _activeModalEl = null;

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function getHHMM(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function getTodayYMD(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  // ==================== 1. 手绘极简 SVG 图标（0 Emoji） ====================

  var SVG = {
    send: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    cloudSun: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v2M5.6 5.6l1.4 1.4M18.4 5.6 17 7"/><path d="M8.5 11.5a3.5 3.5 0 0 1 6.4-1.8"/><path d="M7 19h10.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 11a4 4 0 0 0-1.2 8Z"/></svg>',
    almanac: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2.2"/><path d="M8 3v4M16 3v4M4 10h16"/><circle cx="12" cy="15" r="2.2"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
  };

  // ==================== 2. han-avatar-delivery 标准单人名士过滤与 5 级头像解析 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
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

  function isDirectImageUrl(s) {
    if (typeof s !== "string") return false;
    var v = s.trim();
    if (!v) return false;
    return (
      v.indexOf("data:image") === 0 ||
      v.indexOf("http://") === 0 ||
      v.indexOf("https://") === 0 ||
      v.indexOf("blob:") === 0 ||
      v.indexOf("/") === 0 ||
      v.indexOf("./") === 0 ||
      /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(v)
    );
  }

  async function resolveCharAvatar(raw, settingsFallback, xiuyiAvatarMap) {
    var candidates = [];
    var pushCand = function (v) {
      if (v === undefined || v === null || v === "") return;
      if (typeof v === "string") {
        var trimmed = v.trim();
        if (!trimmed) return;
        if (candidates.indexOf(trimmed) < 0) candidates.push(trimmed);
        if (/^\d+$/.test(trimmed)) {
          var asNum = Number(trimmed);
          if (candidates.indexOf(asNum) < 0) candidates.push(asNum);
        }
      } else if (typeof v === "number" && isFinite(v)) {
        if (candidates.indexOf(v) < 0) candidates.push(v);
        var asStr = String(v);
        if (candidates.indexOf(asStr) < 0) candidates.push(asStr);
      }
    };

    var charName = "";
    if (raw && typeof raw === "object") {
      charName = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
      pushCand(raw.avatar);
      if (raw.profile) pushCand(raw.profile.avatar);
      pushCand(raw.avatarId);
      pushCand(raw.id);
    }
    if (charName && xiuyiAvatarMap && xiuyiAvatarMap[charName]) {
      pushCand(xiuyiAvatarMap[charName]);
    }
    if (settingsFallback && typeof settingsFallback === "object") {
      pushCand(settingsFallback.avatar);
      if (settingsFallback.profile) pushCand(settingsFallback.profile.avatar);
    }

    var store = global.avatarStore || null;
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (typeof cand === "string" && isDirectImageUrl(cand)) {
        if (cand.indexOf("dicebear.com") >= 0) continue;
        return cand;
      }
      try {
        if (store && typeof store.get === "function") {
          var rec = await store.get(cand);
          var data = rec && (rec.avatarData || rec.data || rec.url);
          if (typeof data === "string" && isDirectImageUrl(data) && data.indexOf("dicebear.com") < 0) {
            return data;
          }
        }
      } catch (_) { }
      try {
        if (typeof global.resolveAvatarUrl === "function") {
          var resolved = await global.resolveAvatarUrl(cand, "");
          if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
            return resolved;
          }
        }
      } catch (_) { }
    }
    return "";
  }

  async function loadSingleCharactersWithAvatars() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) rawList = all;
      }
    } catch (_) { }
    if (!rawList.length) {
      try {
        var ls = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(ls)) rawList = ls;
      } catch (_) { }
    }

    var xiuyiMap = {};
    try {
      xiuyiMap = JSON.parse((global.localStorage && global.localStorage.getItem("绣衣楼头像")) || "{}") || {};
    } catch (_) { }

    var seen = new Set();
    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!isValidSingleCharacter(c)) continue;
      var key = String(c.id);
      if (seen.has(key)) continue;
      seen.add(key);
      var name = String(c.name || (c.profile && c.profile.name) || "").trim();
      var avatarUrl = await resolveCharAvatar(c, null, xiuyiMap);
      valid.push({
        id: c.id,
        rawId: c.id,
        name: name,
        avatar: avatarUrl,
        rawObj: c
      });
    }
    return valid;
  }

  // ==================== 3. 两类标准转发消息体构造 ====================

  function buildWeatherAdviceMessage(payload, opts) {
    var p = payload || {};
    var now = Date.now();
    var city = String(p.city || "当前所在地").trim();
    var weather = String(p.weather || "").trim();
    var temp = String(p.temp != null ? p.temp : "").trim();
    var titleParts = [city];
    if (weather) titleParts.push(weather);
    if (temp) titleParts.push(temp);
    var title = String(p.title || titleParts.join(" · ")).trim() || "晴雨叮嘱";
    var items = Array.isArray(p.items)
      ? p.items.map(function (x) { return String(x || "").trim(); }).filter(Boolean)
      : (p.text ? [String(p.text).trim()] : []);
    var sourceCharName = String(p.sourceCharName || p.charName || "天气播报").trim();
    var note = String((opts && opts.forwardNote) || "").trim().slice(0, 120);

    return {
      id: "fwd_wa_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "weather_advice_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: getHHMM(now),
      text: "[晴雨叮嘱] " + title,
      content: {
        kind: "weather_advice",
        title: title,
        city: city,
        weather: weather,
        temp: temp,
        dateText: String(p.dateText || getTodayYMD(now)),
        sourceCharName: sourceCharName,
        items: items,
        userNote: String(p.userNote || "").trim(),
        charReply: String(p.charReply || "").trim(),
        forwardNote: note
      }
    };
  }

  function buildAlmanacMessage(almanacData, opts) {
    var a = almanacData || {};
    var now = Date.now();
    var solarDate = String(a.solarDate || (a.year && a.month && a.day ? (a.year + "年" + pad2(a.month) + "月" + pad2(a.day) + "日") : getTodayYMD(now)));
    var weekZh = String(a.weekZh || "");
    var lunarDate = String(a.lunarDate || ((a.lunarMonth || "") + (a.lunarDay || ""))).trim();
    var ganZhi = String(a.ganZhi || [a.yearGanZhi, a.monthGanZhi, a.dayGanZhi].filter(Boolean).join(" · ")).trim();
    var title = solarDate + (weekZh ? (" · " + weekZh) : "");
    var yi = Array.isArray(a.yi) ? a.yi.filter(Boolean) : [];
    var ji = Array.isArray(a.ji) ? a.ji.filter(Boolean) : [];
    var note = String((opts && opts.forwardNote) || "").trim().slice(0, 120);

    return {
      id: "fwd_alm_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "weather_almanac_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: getHHMM(now),
      text: "[协纪黄历] " + solarDate + (lunarDate ? (" · " + lunarDate) : ""),
      content: {
        kind: "weather_almanac",
        title: title,
        solarDate: solarDate,
        weekZh: weekZh,
        lunarDate: lunarDate,
        ganZhi: ganZhi,
        jieQi: String(a.jieQi || "").trim(),
        jianChu: String(a.jianChu || "").trim(),
        yi: yi,
        ji: ji,
        xiu: String(a.xiu || "").trim(),
        xiuSong: String(a.xiuSong || "").trim(),
        chongSha: String(a.chongSha || "").trim(),
        pengZu: String(a.pengZu || "").trim(),
        taiShen: String(a.taiShen || "").trim(),
        curShichen: String(a.curShichen || "").trim(),
        forwardNote: note
      }
    };
  }

  // ==================== 4. 双轨落库（主线保留 rawId 原始类型 / 支线走 branchId） ====================

  async function deliverCardToCharacter(targetChar, cardMsg, forwardNote) {
    if (!targetChar || !cardMsg) return { ok: false, cancelled: false };
    var rawBaseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
    var timelineOpt = { storageId: rawBaseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

    if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
      var pickedTl = await global.ChatBranchTimelineEngine.pickTimelineForChar({
        rawId: rawBaseId,
        id: rawBaseId,
        name: targetChar.name
      });
      if (!pickedTl) return { ok: false, cancelled: true };
      timelineOpt = pickedTl;
    }

    var isBranch = !!timelineOpt.isBranch;
    // 主线严格保留 rawBaseId 原始类型（Number 不强转 String）
    var targetStorageId = isBranch ? String(timelineOpt.storageId) : rawBaseId;
    var note = String(forwardNote || "").trim().slice(0, 120);
    var msgsToSave = [cardMsg];
    var now = cardMsg.timestamp || Date.now();
    if (note) {
      msgsToSave.push({
        id: "fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        timestamp: now + 1,
        time: cardMsg.time || getHHMM(now + 1),
        text: note
      });
    }

    // 1. 写入 chatHistoryStore（IndexedDB）
    try {
      if (global.chatHistoryStore) {
        if (typeof global.chatHistoryStore.saveMessage === "function") {
          for (var i = 0; i < msgsToSave.length; i++) {
            await global.chatHistoryStore.saveMessage(targetStorageId, msgsToSave[i]);
          }
        } else if (typeof global.chatHistoryStore.getMessages === "function" && typeof global.chatHistoryStore.saveMessages === "function") {
          var existingRes = await global.chatHistoryStore.getMessages(targetStorageId);
          var existing = (existingRes && Array.isArray(existingRes.messages)) ? existingRes.messages : (Array.isArray(existingRes) ? existingRes : []);
          await global.chatHistoryStore.saveMessages(targetStorageId, existing.concat(msgsToSave));
        }
      }
    } catch (e) {
      console.warn("[WeatherChatForwardEngine] chatHistoryStore 落库异常:", e);
    }

    var previewText = note ? (cardMsg.text + "：" + note) : cardMsg.text;

    if (isBranch) {
      try {
        if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
          await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
        }
      } catch (_) { }
    } else {
      // 主线同步 t8_chat_history_*、t8_chat_list 与 chatCharacterStore
      try {
        if (global.localStorage) {
          var histKey = "t8_chat_history_" + String(rawBaseId);
          var lsHist = [];
          try { lsHist = JSON.parse(global.localStorage.getItem(histKey) || "[]"); } catch (_) { }
          if (Array.isArray(lsHist)) {
            global.localStorage.setItem(histKey, JSON.stringify(lsHist.concat(msgsToSave)));
          }
          var list = JSON.parse(global.localStorage.getItem("t8_chat_list") || "[]");
          if (Array.isArray(list)) {
            var updated = list.map(function (c) {
              return String(c.id) === String(rawBaseId)
                ? Object.assign({}, c, { lastMessage: previewText, time: cardMsg.time })
                : c;
            });
            global.localStorage.setItem("t8_chat_list", JSON.stringify(updated));
          }
        }
      } catch (_) { }
      try {
        if (targetChar.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          var nextObj = Object.assign({}, targetChar.rawObj, { lastMessage: previewText, time: cardMsg.time });
          await global.chatCharacterStore.save(nextObj);
        }
      } catch (_) { }
    }

    // 派发三重实时刷新事件
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
        global.dispatchEvent(new CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
        global.dispatchEvent(new CustomEvent("reloadChats"));
        global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
      }
    } catch (_) { }

    return {
      ok: true,
      storageId: targetStorageId,
      isBranch: isBranch,
      timelineLabel: timelineOpt.timelineLabel || (isBranch ? "支线" : "主线")
    };
  }

  // ==================== 5. LLM 上下文格式化器 ====================

  function formatWeatherForwardCardForLLM(msg, chatData) {
    if (!msg || typeof msg !== "object") return null;
    var role = msg.isMe === false ? "assistant" : "user";
    var c = msg.content || {};

    if (msg.type === "weather_advice_card" || c.kind === "weather_advice") {
      var parts = [
        "[用户从天气APP转发了一条晴雨叮嘱卡片]",
        "天气概况：" + (c.title || [c.city, c.weather, c.temp].filter(Boolean).join(" · ") || "未知"),
        "日期：" + (c.dateText || "今日"),
        "原叮嘱来源：" + (c.sourceCharName || "天气播报")
      ];
      if (Array.isArray(c.items) && c.items.length) {
        parts.push("叮嘱内容：" + c.items.join("；"));
      }
      if (c.userNote) parts.push("用户当时的回应：" + c.userNote);
      if (c.charReply) parts.push("对方当时的回复：" + c.charReply);
      if (c.forwardNote) parts.push("转发附言：" + c.forwardNote);
      return { role: role, content: parts.join("\n") };
    }

    if (msg.type === "weather_almanac_card" || c.kind === "weather_almanac") {
      var aParts = [
        "[用户从天气APP转发了一页中国传统民俗黄历]",
        "公历：" + (c.title || c.solarDate || ""),
        c.lunarDate ? ("农历：" + c.lunarDate) : "",
        c.ganZhi ? ("干支：" + c.ganZhi) : "",
        c.jieQi ? ("节气：" + c.jieQi) : "",
        c.jianChu ? ("建除值神：" + c.jianChu) : "",
        Array.isArray(c.yi) && c.yi.length ? ("宜：" + c.yi.join("、")) : "",
        Array.isArray(c.ji) && c.ji.length ? ("忌：" + c.ji.join("、")) : "",
        c.chongSha ? ("冲煞：" + c.chongSha) : "",
        c.xiu ? ("二十八宿：" + c.xiu + (c.xiuSong ? ("（" + c.xiuSong + "）") : "")) : "",
        c.pengZu ? ("彭祖百忌：" + c.pengZu) : "",
        c.curShichen ? ("时辰参考：" + c.curShichen) : "",
        c.forwardNote ? ("转发附言：" + c.forwardNote) : ""
      ].filter(Boolean);
      return { role: role, content: aParts.join("\n") };
    }

    return null;
  }

  // ==================== 6. 样式注入 ====================

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".wcf-mask{position:fixed;inset:0;z-index:100300;background:rgba(28,25,21,0.52);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:'Noto Sans SC',sans-serif;}",
      ".wcf-sheet{width:100%;max-width:348px;max-height:84vh;display:flex;flex-direction:column;background:#FCF9F2;border:1px solid rgba(186,162,126,0.45);border-radius:18px;box-shadow:0 16px 40px rgba(32,26,18,0.28);overflow:hidden;color:#3A332A;}",
      ".wcf-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(186,162,126,0.22);background:rgba(255,253,248,0.85);}",
      ".wcf-head-title{display:inline-flex;align-items:center;gap:6px;font-size:14.5px;font-weight:700;color:#3A332A;font-family:'Noto Serif SC',serif;}",
      ".wcf-close-btn{width:30px;height:30px;border:none;border-radius:50%;background:rgba(120,104,82,0.1);color:#5A4F42;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;}",
      ".wcf-body{flex:1;overflow-y:auto;padding:12px 14px 16px;display:flex;flex-direction:column;gap:10px;}",
      ".wcf-preview{background:#FFFDF8;border:1px solid rgba(186,162,126,0.32);border-radius:12px;padding:10px 12px;font-size:12px;line-height:1.55;color:#4E453B;}",
      ".wcf-preview-tag{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;color:#8D5A36;margin-bottom:4px;}",
      ".wcf-note-input,.wcf-search-input{width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid rgba(168,148,120,0.32);background:#FFF;color:#3A332A;font-size:12.5px;outline:none;}",
      ".wcf-note-input:focus,.wcf-search-input:focus{border-color:#9C7A52;}",
      ".wcf-char-list{display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;}",
      ".wcf-char-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border-radius:12px;border:1px solid rgba(186,162,126,0.22);background:#FFFDF9;cursor:pointer;transition:background 0.15s ease;}",
      ".wcf-char-row:active{background:#F4ECE0;}",
      ".wcf-avatar{width:34px;height:34px;border-radius:50%;overflow:hidden;flex-shrink:0;background:#E5D9C5;color:#5D4A36;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1px solid rgba(168,148,120,0.35);}",
      ".wcf-char-name{flex:1;min-width:0;font-size:13px;font-weight:600;color:#3A332A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".wcf-send-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:#5F7366;color:#FFFDF8;font-size:11px;font-weight:600;flex-shrink:0;}",
      ".wcf-kv{background:#FFFDF8;border:1px solid rgba(186,162,126,0.24);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.62;color:#453C33;}",
      ".wcf-badge-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;}",
      ".wcf-yi-tag{padding:2px 7px;border-radius:999px;background:rgba(166,58,48,0.1);color:#9B362C;font-size:11px;font-weight:600;}",
      ".wcf-ji-tag{padding:2px 7px;border-radius:999px;background:rgba(68,88,78,0.1);color:#42574C;font-size:11px;font-weight:600;}",
      ".wcf-toast{position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:100350;background:rgba(48,42,36,0.92);color:#FAF4E8;padding:7px 14px;border-radius:999px;font-size:12px;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,0.22);pointer-events:none;white-space:nowrap;}"
    ].join("\n");
    var s = document.createElement("style");
    s.id = "weather-chat-forward-style";
    s.textContent = css;
    document.head.appendChild(s);
  }

  function showToast(text) {
    if (typeof document === "undefined") return;
    injectStyles();
    var el = document.createElement("div");
    el.className = "wcf-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2400);
  }

  function closeActiveModal() {
    if (_activeModalEl && _activeModalEl.parentNode) {
      _activeModalEl.parentNode.removeChild(_activeModalEl);
    }
    _activeModalEl = null;
  }

  // ==================== 7. 只读详情弹窗（传讯气泡点击展开，严禁删除键） ====================

  function openDetailModal(content, kind) {
    if (typeof document === "undefined" || !content) return;
    injectStyles();
    closeActiveModal();

    var isAlmanac = kind === "weather_almanac" || content.kind === "weather_almanac";
    var bodyHtml = "";

    if (isAlmanac) {
      var yiHtml = (Array.isArray(content.yi) && content.yi.length)
        ? content.yi.map(function (x) { return '<span class="wcf-yi-tag">' + escHtml(x) + '</span>'; }).join("")
        : '<span style="color:#8C7F70;">诸事不宜</span>';
      var jiHtml = (Array.isArray(content.ji) && content.ji.length)
        ? content.ji.map(function (x) { return '<span class="wcf-ji-tag">' + escHtml(x) + '</span>'; }).join("")
        : '<span style="color:#8C7F70;">百无禁忌</span>';
      bodyHtml = [
        '<div class="wcf-kv">',
        '  <div style="font-size:15px;font-weight:700;color:#3A332A;font-family:\'Noto Serif SC\',serif;">' + escHtml(content.title || content.solarDate || "") + '</div>',
        content.lunarDate ? ('  <div style="font-size:12px;color:#8D5A36;margin-top:2px;">' + escHtml(content.lunarDate) + (content.jieQi ? (" · " + escHtml(content.jieQi)) : "") + '</div>') : "",
        content.ganZhi ? ('  <div style="font-size:11.5px;color:#7A6E61;margin-top:2px;">' + escHtml(content.ganZhi) + (content.jianChu ? (" · " + escHtml(content.jianChu)) : "") + '</div>') : "",
        '</div>',
        '<div class="wcf-kv"><strong>宜</strong><div class="wcf-badge-row">' + yiHtml + '</div></div>',
        '<div class="wcf-kv"><strong>忌</strong><div class="wcf-badge-row">' + jiHtml + '</div></div>',
        (content.xiu || content.chongSha || content.pengZu || content.taiShen || content.curShichen) ? (
          '<div class="wcf-kv">' +
          (content.xiu ? ('<div><strong>二十八宿：</strong>' + escHtml(content.xiu) + (content.xiuSong ? ('<div style="font-size:11.5px;color:#7A6E61;margin-top:2px;">' + escHtml(content.xiuSong) + '</div>') : "") + '</div>') : "") +
          (content.chongSha ? ('<div style="margin-top:4px;"><strong>冲煞：</strong>' + escHtml(content.chongSha) + '</div>') : "") +
          (content.pengZu ? ('<div style="margin-top:4px;"><strong>彭祖百忌：</strong>' + escHtml(content.pengZu) + '</div>') : "") +
          (content.taiShen ? ('<div style="margin-top:4px;"><strong>胎神：</strong>' + escHtml(content.taiShen) + '</div>') : "") +
          (content.curShichen ? ('<div style="margin-top:4px;"><strong>时辰参考：</strong>' + escHtml(content.curShichen) + '</div>') : "") +
          '</div>'
        ) : "",
        content.forwardNote ? ('<div class="wcf-kv"><strong>附言：</strong>' + escHtml(content.forwardNote) + '</div>') : ""
      ].join("");
    } else {
      var listHtml = (Array.isArray(content.items) && content.items.length)
        ? content.items.map(function (line) { return '<div style="margin-top:4px;">· ' + escHtml(line) + '</div>'; }).join("")
        : '<div style="color:#8C7F70;">暂无详细提醒内容</div>';
      bodyHtml = [
        '<div class="wcf-kv">',
        '  <div style="font-size:14.5px;font-weight:700;color:#3A332A;font-family:\'Noto Serif SC\',serif;">' + escHtml(content.title || "晴雨叮嘱") + '</div>',
        '  <div style="font-size:11.5px;color:#7A6E61;margin-top:3px;">' + escHtml(content.dateText || "") + ' · 来源：' + escHtml(content.sourceCharName || "天气播报") + '</div>',
        '</div>',
        '<div class="wcf-kv"><strong>温馨提醒</strong>' + listHtml + '</div>',
        (content.userNote || content.charReply) ? (
          '<div class="wcf-kv">' +
          (content.userNote ? ('<div><strong>当时回应：</strong>' + escHtml(content.userNote) + '</div>') : "") +
          (content.charReply ? ('<div style="margin-top:4px;"><strong>名士回复：</strong>' + escHtml(content.charReply) + '</div>') : "") +
          '</div>'
        ) : "",
        content.forwardNote ? ('<div class="wcf-kv"><strong>附言：</strong>' + escHtml(content.forwardNote) + '</div>') : ""
      ].join("");
    }

    var mask = document.createElement("div");
    mask.className = "wcf-mask wt-modal-mask";
    mask.innerHTML = [
      '<div class="wcf-sheet">',
      '  <div class="wcf-head">',
      '    <div class="wcf-head-title">' + (isAlmanac ? SVG.almanac : SVG.cloudSun) + '<span>' + (isAlmanac ? "协纪黄历 · 详情" : "晴雨叮嘱 · 详情") + '</span></div>',
      '    <button type="button" class="wcf-close-btn" data-wcf-close="1">' + SVG.close + '</button>',
      '  </div>',
      '  <div class="wcf-body">' + bodyHtml + '</div>',
      '</div>'
    ].join("");
    mask.addEventListener("click", function (e) {
      if (e.target === mask || (e.target.closest && e.target.closest("[data-wcf-close]"))) {
        closeActiveModal();
      }
    });
    document.body.appendChild(mask);
    _activeModalEl = mask;
  }

  // ==================== 8. 传讯转发名士选择抽屉 ====================

  async function openForwardDrawer(kind, rawPayload) {
    if (typeof document === "undefined") return;
    injectStyles();
    closeActiveModal();

    var isAlmanac = kind === "weather_almanac";
    var previewMsg = isAlmanac ? buildAlmanacMessage(rawPayload) : buildWeatherAdviceMessage(rawPayload);
    var c = previewMsg.content;

    var previewDetail = isAlmanac
      ? (escHtml(c.lunarDate || c.ganZhi || "") + (c.yi && c.yi.length ? ("<br/>宜：" + escHtml(c.yi.slice(0, 4).join("、"))) : "") + (c.ji && c.ji.length ? (" · 忌：" + escHtml(c.ji.slice(0, 3).join("、"))) : ""))
      : ("来源：" + escHtml(c.sourceCharName || "天气播报") + "<br/>" + escHtml((c.items && c.items[0]) || ""));

    var mask = document.createElement("div");
    mask.className = "wcf-mask wt-modal-mask";
    mask.innerHTML = [
      '<div class="wcf-sheet">',
      '  <div class="wcf-head">',
      '    <div class="wcf-head-title">' + SVG.send + '<span>' + (isAlmanac ? "转发黄历至传讯" : "转发晴雨叮嘱至传讯") + '</span></div>',
      '    <button type="button" class="wcf-close-btn" data-wcf-close="1">' + SVG.close + '</button>',
      '  </div>',
      '  <div class="wcf-body">',
      '    <div class="wcf-preview">',
      '      <div class="wcf-preview-tag">' + (isAlmanac ? SVG.almanac : SVG.cloudSun) + '<span>' + escHtml(c.title) + '</span></div>',
      '      <div>' + previewDetail + '</div>',
      '    </div>',
      '    <input type="text" class="wcf-note-input" data-wcf-note="1" maxlength="120" placeholder="顺手捎句话（选填，将附在卡片后发出）" />',
      '    <input type="text" class="wcf-search-input" data-wcf-search="1" placeholder="搜索传讯名士..." />',
      '    <div class="wcf-char-list" data-wcf-list="1"><div style="text-align:center;padding:18px;font-size:12px;color:#8C7F70;">正在读取传讯名士...</div></div>',
      '  </div>',
      '</div>'
    ].join("");

    mask.addEventListener("click", function (e) {
      if (e.target === mask || (e.target.closest && e.target.closest("[data-wcf-close]"))) {
        closeActiveModal();
      }
    });
    document.body.appendChild(mask);
    _activeModalEl = mask;

    var chars = await loadSingleCharactersWithAvatars();
    var listEl = mask.querySelector("[data-wcf-list]");
    var searchEl = mask.querySelector("[data-wcf-search]");
    var noteEl = mask.querySelector("[data-wcf-note]");

    function renderChars(kw) {
      if (!listEl) return;
      var q = String(kw || "").trim().toLowerCase();
      var filtered = q ? chars.filter(function (ch) { return ch.name.toLowerCase().indexOf(q) >= 0; }) : chars;
      if (!filtered.length) {
        listEl.innerHTML = '<div style="text-align:center;padding:18px;font-size:12px;color:#8C7F70;">未找到可转发的传讯名士</div>';
        return;
      }
      listEl.innerHTML = filtered.map(function (ch, idx) {
        var initial = escHtml((ch.name || "?").slice(0, 1));
        var avatarHtml = (ch.avatar && isDirectImageUrl(ch.avatar))
          ? '<img src="' + escHtml(ch.avatar) + '" style="width:100%;height:100%;object-fit:cover;" alt="" onerror="this.parentNode.textContent=\'' + initial + '\'" />'
          : initial;
        return [
          '<div class="wcf-char-row" data-char-idx="' + idx + '">',
          '  <div class="wcf-avatar">' + avatarHtml + '</div>',
          '  <div class="wcf-char-name">' + escHtml(ch.name) + '</div>',
          '  <span class="wcf-send-pill">' + SVG.send + '<span>发送</span></span>',
          '</div>'
        ].join("");
      }).join("");

      var rows = listEl.querySelectorAll("[data-char-idx]");
      for (var i = 0; i < rows.length; i++) {
        (function (rowEl) {
          rowEl.addEventListener("click", async function () {
            var target = filtered[parseInt(rowEl.getAttribute("data-char-idx"), 10)];
            if (!target) return;
            var note = noteEl ? noteEl.value.trim() : "";
            var finalMsg = isAlmanac
              ? buildAlmanacMessage(rawPayload, { forwardNote: note })
              : buildWeatherAdviceMessage(rawPayload, { forwardNote: note });
            closeActiveModal();
            var res = await deliverCardToCharacter(target, finalMsg, note);
            if (res && res.ok) {
              showToast("已转发给 " + target.name + "（" + res.timelineLabel + "）");
            }
          });
        })(rows[i]);
      }
    }

    renderChars("");
    if (searchEl) {
      searchEl.addEventListener("input", function (e) {
        renderChars(e.target.value);
      });
    }
  }

  // ==================== 9. 传讯精简古风卡片气泡（React 组件） ====================

  function WeatherForwardCardBubble(props) {
    var ReactLib = global.React;
    if (!ReactLib) return null;
    var h = ReactLib.createElement;
    var msg = (props && props.msg) || {};
    var c = msg.content || {};
    var isAlmanac = msg.type === "weather_almanac_card" || c.kind === "weather_almanac";

    var accent = isAlmanac ? "#9B3A30" : "#4E7063";
    var bgGrad = isAlmanac
      ? "linear-gradient(155deg, #FCF8F0 0%, #F5ECDC 100%)"
      : "linear-gradient(155deg, #F8FBF9 0%, #EEF4F0 100%)";
    var borderCol = isAlmanac ? "rgba(155, 58, 48, 0.28)" : "rgba(78, 112, 99, 0.28)";

    var headerSvg = isAlmanac
      ? h("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
        h("rect", { x: 4, y: 5, width: 16, height: 15, rx: 2.2 }),
        h("path", { d: "M8 3v4M16 3v4M4 10h16" }),
        h("circle", { cx: 12, cy: 15, r: 2 })
      )
      : h("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
        h("path", { d: "M12 3v2M5.6 5.6l1.4 1.4M18.4 5.6 17 7" }),
        h("path", { d: "M7 19h10.5a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 8.2 11a4 4 0 0 0-1.2 8Z" })
      );

    var summaryNode = null;
    if (isAlmanac) {
      var yiShort = Array.isArray(c.yi) ? c.yi.slice(0, 3).join("、") : "";
      var jiShort = Array.isArray(c.ji) ? c.ji.slice(0, 2).join("、") : "";
      summaryNode = h("div", { style: { fontSize: "11.5px", color: "#5E5448", lineHeight: "1.5", marginTop: "4px" } },
        c.lunarDate ? h("div", { style: { color: "#8D5A36", fontWeight: 600, marginBottom: "2px" } }, c.lunarDate + (c.jieQi ? (" · " + c.jieQi) : "")) : null,
        yiShort ? h("div", { style: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, "宜：" + yiShort) : null,
        jiShort ? h("div", { style: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#786D61" } }, "忌：" + jiShort) : null
      );
    } else {
      var snippet = (Array.isArray(c.items) && c.items[0]) ? c.items[0] : (c.charReply || "点击查看天气提醒详情");
      summaryNode = h("div", {
        style: {
          fontSize: "11.5px",
          color: "#525C55",
          lineHeight: "1.5",
          marginTop: "4px",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden"
        }
      }, snippet);
    }

    return h("div", {
      onClick: function (e) {
        e.stopPropagation();
        openDetailModal(c, isAlmanac ? "weather_almanac" : "weather_advice");
      },
      style: {
        width: "218px",
        maxWidth: "100%",
        background: bgGrad,
        border: "1px solid " + borderCol,
        borderRadius: "14px",
        padding: "10px 12px",
        boxSizing: "border-box",
        cursor: "pointer",
        boxShadow: "0 3px 10px rgba(45, 38, 30, 0.08)",
        fontFamily: "'Noto Sans SC', sans-serif",
        textAlign: "left"
      }
    },
      h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "4px" } },
        h("span", { style: { display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10.5px", fontWeight: 700, color: accent } },
          headerSvg,
          isAlmanac ? "协纪黄历" : "晴雨叮嘱"
        ),
        h("span", { style: { fontSize: "10px", color: "#8C8073" } }, isAlmanac ? (c.jianChu ? c.jianChu.slice(0, 4) : "历笺") : (c.sourceCharName || ""))
      ),
      h("div", {
        style: {
          fontSize: "13px",
          fontWeight: 700,
          color: "#342E27",
          fontFamily: "'Noto Serif SC', serif",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis"
        }
      }, c.title || (isAlmanac ? "传统民俗黄历" : "今日天气叮嘱")),
      summaryNode,
      h("div", {
        style: {
          marginTop: "7px",
          paddingTop: "5px",
          borderTop: "1px dashed " + borderCol,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: "10.5px",
          color: "#8A7E70"
        }
      },
        h("span", null, c.dateText || c.solarDate || "今日"),
        h("span", { style: { color: accent, fontWeight: 600 } }, "详情 ›")
      )
    );
  }

  return {
    VERSION: VERSION,
    isValidSingleCharacter: isValidSingleCharacter,
    isDirectImageUrl: isDirectImageUrl,
    resolveCharAvatar: resolveCharAvatar,
    loadSingleCharactersWithAvatars: loadSingleCharactersWithAvatars,
    buildWeatherAdviceMessage: buildWeatherAdviceMessage,
    buildAlmanacMessage: buildAlmanacMessage,
    deliverCardToCharacter: deliverCardToCharacter,
    formatWeatherForwardCardForLLM: formatWeatherForwardCardForLLM,
    WeatherForwardCardBubble: WeatherForwardCardBubble,
    openDetailModal: openDetailModal,
    openForwardWeatherAdvice: function (payload) { return openForwardDrawer("weather_advice", payload); },
    openForwardAlmanac: function (almanacData) { return openForwardDrawer("weather_almanac", almanacData); }
  };
});

