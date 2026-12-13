/**
 * Milvus/moment_habit_forward_engine.js
 * 「沧海一刻 · 习惯记录 传讯卡片转发（含主线/支线）、多幸感珊瑚粉彩气泡、只读详情弹窗与 LLM 上下文格式化」独立引擎
 *
 * 严格遵循：
 * - .agents/skills/han-chat-card-forward/SKILL.md（5步标准转发流）
 * - .agents/skills/han-avatar-delivery/SKILL.md（单人名士过滤 + Number/String 双键头像解析）
 * - 全程零 Emoji（手绘极简矢量 SVG）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.MomentHabitForwardEngine = api;
    root.formatMomentHabitCardForLLM = api.formatMomentHabitCardForLLM;
    root.MomentHabitCardBubble = api.MomentHabitCardBubble;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_MODAL_ID = "milvus-habit-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-habit-forward-detail-modal";
  var TOAST_ID = "milvus-habit-forward-toast";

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
        "z-index:100360;background:rgba(56,42,40,0.95);color:#FFF8F6;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.24);border:1px solid rgba(249,166,152,0.58);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2400);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2750);
    } catch (_) {}
  }

  // ==================== 1. han-avatar-delivery 单人名士筛选与头像解析 ====================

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
      if (rawObj.avatarId && keys.indexOf(rawObj.avatarId) === -1) {
        keys.push(rawObj.avatarId);
      }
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

  async function loadTargetCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }

    var singles = rawList.filter(isValidSingleCharacter);
    var out = [];
    for (var i = 0; i < singles.length; i++) {
      var c = singles[i];
      var avatarUrl = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: String(c.id),
        name: String(c.name || c.nickname || "").trim(),
        avatar: avatarUrl,
        rawObj: c
      });
    }
    return out;
  }

  // ==================== 2. 卡片构造与主线/支线双轨落库 ====================

  function getDayStatusLabel(st) {
    if (st === "period") return "经期记录";
    if (st === "slacked") return "偷懒摸鱼";
    if (st === "chaos") return "意外翻车";
    return "顺利完成";
  }

  function getDayStatusStyle(st) {
    if (st === "period") {
      return { bg: "#FCE4EC", color: "#B84760", dot: "#D9778A" };
    }
    if (st === "slacked") {
      return { bg: "#E0F2F1", color: "#436E75", dot: "#BBE4EA" };
    }
    if (st === "chaos") {
      return { bg: "#FFEDE1", color: "#B55638", dot: "#FF8E71" };
    }
    return { bg: "#FFE5E0", color: "#9E4B40", dot: "#F9A698" };
  }

  function normalizeHabitPayload(rec) {
    var r = rec && typeof rec === "object" ? rec : {};
    var isDay = r.mode === "day" || Boolean(r.date && !r.stats);
    var stats = r.stats && typeof r.stats === "object" ? r.stats : { done: 0, slacked: 0, chaos: 0, total: 0 };
    var recent = Array.isArray(r.recentLogs) ? r.recentLogs.slice(0, 6).map(function (lg) {
      return {
        date: String(lg.date || ""),
        status: String(lg.status || "done"),
        statusLabel: String(lg.statusLabel || (lg.status === "slacked" ? "摸鱼" : lg.status === "chaos" ? "翻车" : "完成")),
        note: String(lg.note || "").trim().slice(0, 80)
      };
    }) : [];
    var dayStatus = r.dayStatus === "period" || r.isPeriod
      ? "period"
      : (r.dayStatus === "slacked" || r.dayStatus === "chaos" ? r.dayStatus : "done");
    var periodSymptoms = Array.isArray(r.periodSymptoms)
      ? r.periodSymptoms.map(function (s) { return String(s || "").trim(); }).filter(Boolean).slice(0, 8)
      : [];
    return {
      mode: isDay ? "day" : "month",
      date: String(r.date || "").trim(),
      dayStatus: dayStatus,
      dayStatusLabel: String(r.dayStatusLabel || getDayStatusLabel(dayStatus)).trim(),
      dayNote: String(r.dayNote || "").trim().slice(0, 260),
      periodFlow: String(r.periodFlow || "").trim(),
      periodSymptoms: periodSymptoms,
      charComfort: String(r.charComfort || "").trim().slice(0, 240),
      habitId: String(r.habitId || r.id || ""),
      habitName: String(r.habitName || r.name || "日常习惯").trim(),
      ownerRole: (r.ownerRole === "char" || r.owner === "char") ? "char" : "user",
      ownerName: String(r.ownerName || ((r.ownerRole === "char" || r.owner === "char") ? "TA" : "我")).trim(),
      status: r.status === "abandoned" ? "abandoned" : "active",
      color: String(r.color || "#F9A698"),
      personaReason: String(r.personaReason || "").trim().slice(0, 80),
      abandonReason: String(r.abandonReason || "").trim().slice(0, 80),
      monthLabel: String(r.monthLabel || "本月"),
      stats: {
        done: Number(stats.done || 0),
        slacked: Number(stats.slacked || 0),
        chaos: Number(stats.chaos || 0),
        total: Number(stats.total || (Number(stats.done || 0) + Number(stats.slacked || 0) + Number(stats.chaos || 0)))
      },
      recentLogs: recent,
      createdAt: Number(r.createdAt || Date.now())
    };
  }

  function buildForwardCardMessage(record, opts) {
    var norm = normalizeHabitPayload(record);
    var now = Date.now();
    var note = String((opts && opts.forwardNote) || "").trim().slice(0, 120);
    var preview = norm.mode === "day"
      ? ("[沧海一刻·当日习惯] " + (norm.date || "当日") + " · " + norm.ownerName + "的「" + norm.habitName + "」· " + norm.dayStatusLabel)
      : ("[沧海一刻·习惯] " + norm.ownerName + "的「" + norm.habitName + "」(" + norm.monthLabel + "打卡" + norm.stats.total + "天)");
    return {
      id: "fwd_hb_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "moment_habit_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: nowTimeStr(now),
      text: preview,
      content: Object.assign({}, norm, {
        title: norm.habitName,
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
          id: "fwd_hb_note_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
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
          await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(
            baseId,
            timelineOpt.branchId,
            previewText,
            cardMsg.timestamp
          );
        }
      } catch (_) {}
    } else {
      try {
        if (global.localStorage) {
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
              if (String(chatList[i].id) === String(baseId)) {
                chatList[i].lastMessage = previewText;
                chatList[i].lastMessageTime = cardMsg.timestamp;
                chatList[i].time = cardMsg.time;
                break;
              }
            }
            global.localStorage.setItem("t8_chat_list", JSON.stringify(chatList));
          }
        }
        if (targetChar.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          var cloned = Object.assign({}, targetChar.rawObj, {
            lastMessage: previewText,
            lastMessageTime: cardMsg.timestamp,
            time: cardMsg.time
          });
          await global.chatCharacterStore.save(cloned);
        }
      } catch (_) {}
    }

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
      }
    } catch (_) {}

    return {
      ok: true,
      charName: targetChar.name,
      timelineLabel: timelineOpt.timelineLabel || (isBranch ? "支线" : "主线"),
      cardMsg: cardMsg
    };
  }

  // ==================== 3. 单人名士转发抽屉（0 Emoji，手绘 SVG） ====================

  function closeForwardPicker() {
    if (!global.document) return;
    var old = global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  async function openForwardPicker(record) {
    if (!global.document || !global.document.body) return;
    closeForwardPicker();

    var norm = normalizeHabitPayload(record);
    var chars = await loadTargetCharacters();

    var mask = global.document.createElement("div");
    mask.id = PICKER_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100320;background:rgba(34,24,24,0.56);" +
      "backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px 10px 0;";

    var listHtml = chars.length === 0
      ? '<div style="text-align:center;padding:24px 10px;font-size:12.5px;color:#8A706C;">暂未检测到可转发的传讯名士</div>'
      : chars.map(function (c, idx) {
          var av = c.avatar
            ? '<img src="' + escHtml(c.avatar) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block;">'
            : '<span style="font-size:14px;font-weight:700;color:#8A5650;">' + escHtml(c.name.slice(0, 1)) + "</span>";
          return (
            '<button type="button" data-hb-fwd-idx="' + idx + '" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border-radius:12px;border:1px solid #F2D7D3;background:#FFFDFC;cursor:pointer;text-align:left;">' +
              '<div style="width:36px;height:36px;border-radius:50%;overflow:hidden;border:1.5px solid #F3BEB6;background:#FFEBE8;display:flex;align-items:center;justify-content:center;flex-shrink:0;">' + av + "</div>" +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:#4A3532;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
                '<div style="font-size:10.5px;color:#967A76;margin-top:1px;">点击选择主线/支线并发送习惯笺</div>' +
              "</div>" +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C97F74" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
            "</button>"
          );
        }).join("");

    mask.innerHTML =
      '<div style="width:100%;max-width:440px;max-height:78dvh;background:#FFF9F7;border-radius:20px 20px 0 0;border:1.5px solid #F2CCC6;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -10px 32px rgba(42,24,22,0.3);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:13px 16px 10px;border-bottom:1px solid #F5DDD9;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#FFF3F0,#FCE4EC);">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#B85F54" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>' +
            '<div>' +
              '<div style="font-size:14px;font-weight:700;color:#4A3532;">' + (norm.mode === "day" ? "转发当日习惯 · " : "转发习惯至传讯 · ") + escHtml(norm.habitName) + "</div>" +
              '<div style="font-size:10.5px;color:#8E6D68;">' +
                (norm.mode === "day"
                  ? (escHtml(norm.date || "当日") + " · " + escHtml(norm.ownerName) + " · " + escHtml(norm.dayStatusLabel))
                  : (escHtml(norm.ownerName) + " · " + escHtml(norm.monthLabel) + "完成 " + norm.stats.done + " / 摸鱼 " + norm.stats.slacked + " / 翻车 " + norm.stats.chaos)) +
              "</div>" +
            "</div>" +
          "</div>" +
          '<button type="button" id="hb-fwd-close" style="border:1px solid #EBC4BE;background:#FFFDFC;color:#7D5550;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">取消</button>' +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 14px 4px;">' +
          '<input id="hb-fwd-note" type="text" maxlength="120" placeholder="顺手带一句附言（选填，将紧随习惯卡发送）" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #EED0CB;background:#FFFFFF;color:#4A3532;font-size:12px;outline:none;"/>' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:120px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 14px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:8px;">' +
          listHtml +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    mask.onclick = function (ev) { if (ev.target === mask) closeForwardPicker(); };
    var closeBtn = mask.querySelector("#hb-fwd-close");
    if (closeBtn) closeBtn.onclick = closeForwardPicker;

    var btns = mask.querySelectorAll("[data-hb-fwd-idx]");
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.onclick = async function () {
          var idx = Number(btn.getAttribute("data-hb-fwd-idx"));
          var targetChar = chars[idx];
          if (!targetChar) return;
          var noteInput = mask.querySelector("#hb-fwd-note");
          var noteVal = noteInput ? noteInput.value : "";
          btn.disabled = true;
          btn.style.opacity = "0.6";
          var res = await forwardToCharacter(norm, targetChar, noteVal);
          if (res && res.cancelled) {
            btn.disabled = false;
            btn.style.opacity = "1";
            return;
          }
          closeForwardPicker();
          if (res && res.ok) {
            flashToast("已转发至「" + res.charName + "」" + (res.timelineLabel ? "（" + res.timelineLabel + "）" : ""));
          } else {
            flashToast((res && res.error) || "转发失败");
          }
        };
      })(btns[i]);
    }
  }

  // ==================== 4. 只读详情弹窗（隐藏删除） ====================

  function closeDetailModal() {
    if (!global.document) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function openDetailModal(content) {
    if (!global.document || !global.document.body || !content) return;
    closeDetailModal();

    var norm = normalizeHabitPayload(content);
    var st = norm.stats;
    var bodyHtml = "";
    var headerSub = "";

    if (norm.mode === "day") {
      var ds = getDayStatusStyle(norm.dayStatus);
      headerSub = "沧海一刻 · 当日习惯（" + escHtml(norm.date || "当日") + "）";
      var periodMetaHtml = "";
      if (norm.dayStatus === "period") {
        var metaBits = [];
        if (norm.periodFlow) metaBits.push("流量：" + norm.periodFlow);
        if (norm.periodSymptoms.length > 0) metaBits.push("体感：" + norm.periodSymptoms.join("、"));
        if (metaBits.length > 0) {
          periodMetaHtml = '<div style="padding:8px 11px;border-radius:10px;background:#FFF5F8;border:1px solid #F6D5DF;font-size:11.5px;color:#9D3B53;line-height:1.6;">' + escHtml(metaBits.join(" ｜ ")) + "</div>";
        }
      }
      bodyHtml =
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-radius:12px;background:#FFFFFF;border:1px solid #F3DFDC;">' +
          '<span style="font-size:12px;font-weight:700;color:#5D4845;">打卡日期：' + escHtml(norm.date || "当日") + "</span>" +
          '<span style="display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;background:' + ds.bg + ";color:" + ds.color + ';font-size:11px;font-weight:700;">' +
            '<span style="width:7px;height:7px;border-radius:50%;background:' + ds.dot + ';display:inline-block;"></span>' +
            escHtml(norm.dayStatusLabel) +
          "</span>" +
        "</div>" +
        periodMetaHtml +
        '<div style="padding:12px 13px;border-radius:12px;background:#FFFFFF;border:1px solid #F3DFDC;font-size:12.5px;color:#4E3835;line-height:1.75;white-space:pre-wrap;">' +
          escHtml(norm.dayNote || "当日未留下文字小记。") +
        "</div>" +
        (norm.charComfort
          ? '<div style="padding:10px 12px;border-radius:12px;background:#FFF5F7;border:1px solid #F6D5DF;font-size:12px;color:#7D3B4D;line-height:1.65;"><div style="font-size:11px;font-weight:700;margin-bottom:4px;">当日贴心叮嘱：</div>' + escHtml(norm.charComfort) + "</div>"
          : "");
    } else {
      headerSub = "沧海一刻 · 习惯笺（" + escHtml(norm.monthLabel) + "）";
      var logsHtml = norm.recentLogs.length === 0
        ? '<div style="text-align:center;padding:12px;font-size:11.5px;color:#9A7F7B;">暂未附带单日打卡短记</div>'
        : norm.recentLogs.map(function (lg) {
            var dotCol = lg.status === "slacked" ? "#BBE4EA" : lg.status === "chaos" ? "#FF8E71" : "#F9A698";
            return (
              '<div style="padding:8px 10px;border-radius:10px;background:#FFFFFF;border:1px solid #F3DFDC;">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;">' +
                  '<span style="display:inline-flex;align-items:center;gap:5px;font-weight:700;color:#4E3835;">' +
                    '<span style="width:8px;height:8px;border-radius:50%;background:' + dotCol + ';display:inline-block;"></span>' +
                    escHtml(lg.date) +
                  "</span>" +
                  '<span style="font-size:10px;color:#8D6B66;font-weight:600;">' + escHtml(lg.statusLabel) + "</span>" +
                "</div>" +
                (lg.note ? '<div style="margin-top:4px;font-size:12px;color:#5D4845;line-height:1.55;">' + escHtml(lg.note) + "</div>" : "") +
              "</div>"
            );
          }).join("");
      bodyHtml =
        (norm.status === "abandoned"
          ? '<div style="padding:8px 11px;border-radius:10px;background:#F4F0EE;border:1px dashed #CFC5C0;font-size:11.5px;color:#786C68;">已放弃：' + escHtml(norm.abandonReason || "暂难坚持") + "</div>"
          : (norm.personaReason
              ? '<div style="padding:9px 12px;border-radius:11px;background:#FFF3F0;border:1px solid #F5D5CF;font-size:12px;color:#6E4B46;line-height:1.6;">自白：' + escHtml(norm.personaReason) + "</div>"
              : "")) +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;">' +
          '<div style="padding:8px 4px;border-radius:10px;background:#FFE5E0;color:#9E4B40;"><div style="font-size:15px;font-weight:800;">' + st.done + '</div><div style="font-size:10px;">顺利完成</div></div>' +
          '<div style="padding:8px 4px;border-radius:10px;background:#E0F2F1;color:#436E75;"><div style="font-size:15px;font-weight:800;">' + st.slacked + '</div><div style="font-size:10px;">偷懒摸鱼</div></div>' +
          '<div style="padding:8px 4px;border-radius:10px;background:#FFEDE1;color:#B55638;"><div style="font-size:15px;font-weight:800;">' + st.chaos + '</div><div style="font-size:10px;">意外翻车</div></div>' +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:6px;">' + logsHtml + "</div>";
    }

    var mask = global.document.createElement("div");
    mask.id = DETAIL_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100330;background:rgba(30,20,20,0.6);" +
      "backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:18px;";

    mask.innerHTML =
      '<div style="width:100%;max-width:390px;max-height:80dvh;background:#FFF9F7;border-radius:18px;border:1.5px solid #F2CCC6;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(32,18,16,0.34);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:14px 16px 11px;border-bottom:1px solid #F5DDD9;background:linear-gradient(135deg,#FFF3F0,#FCE4EC);display:flex;align-items:center;justify-content:space-between;">' +
          '<div>' +
            '<div style="font-size:10.5px;color:#B35A4E;font-weight:700;letter-spacing:1px;">' + headerSub + "</div>" +
            '<div style="font-size:15px;font-weight:800;color:#47312E;margin-top:2px;">' + escHtml(norm.ownerName) + " · " + escHtml(norm.habitName) + "</div>" +
          "</div>" +
          '<button type="button" id="hb-detail-close" style="border:1px solid #EBC4BE;background:#FFFDFC;color:#7D5550;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">关闭</button>' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px;">' +
          bodyHtml +
          (content.forwardNote
            ? '<div style="padding:8px 11px;border-radius:10px;background:#FFF4F2;border:1px dashed #E8BEB8;font-size:11.5px;color:#7A5652;">附言：' + escHtml(content.forwardNote) + "</div>"
            : "") +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 16px 13px;border-top:1px solid #F5DDD9;background:#FFF8F6;display:flex;justify-content:flex-end;">' +
          '<button type="button" id="hb-detail-ok" style="padding:6px 18px;border-radius:999px;border:none;background:#D97B6E;color:#FFFDFC;font-size:12px;font-weight:700;cursor:pointer;">收起</button>' +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    mask.onclick = function (ev) { if (ev.target === mask) closeDetailModal(); };
    var c1 = mask.querySelector("#hb-detail-close");
    var c2 = mask.querySelector("#hb-detail-ok");
    if (c1) c1.onclick = closeDetailModal;
    if (c2) c2.onclick = closeDetailModal;
  }

  // ==================== 5. 传讯精简珊瑚粉彩卡片气泡 ====================

  function MomentHabitCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && props.msg) || {};
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var norm = normalizeHabitPayload(content);
    var st = norm.stats;
    var isDay = norm.mode === "day";
    var ds = getDayStatusStyle(norm.dayStatus);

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
          background: "linear-gradient(155deg, #FFF7F5 0%, #FCE9E6 100%)",
          border: "1px solid #F1C9C2",
          borderRadius: "13px",
          padding: "10px 12px",
          boxShadow: "0 3px 10px rgba(138, 72, 62, 0.1)",
          cursor: "pointer",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif",
          color: "#4A3532",
          userSelect: "none"
        }
      },
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "5px" } },
        React.createElement(
          "span",
          {
            style: {
              fontSize: "10px",
              fontWeight: "700",
              color: "#B35A4E",
              background: "rgba(249, 166, 152, 0.24)",
              padding: "1.5px 7px",
              borderRadius: "999px"
            }
          },
          isDay ? ("沧海一刻 · " + (norm.date || "当日")) : "沧海一刻 · 习惯笺"
        ),
        isDay
          ? React.createElement(
              "span",
              {
                style: {
                  fontSize: "10px",
                  fontWeight: "700",
                  color: ds.color,
                  background: ds.bg,
                  padding: "1.5px 6px",
                  borderRadius: "999px"
                }
              },
              norm.dayStatusLabel
            )
          : React.createElement("span", { style: { fontSize: "10px", color: "#A27C76", fontWeight: "600" } }, "详情 ›")
      ),
      React.createElement(
        "div",
        {
          style: {
            fontSize: "13px",
            fontWeight: "800",
            color: "#432D2A",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }
        },
        norm.ownerName + " · " + norm.habitName
      ),
      isDay
        ? React.createElement(
            "div",
            {
              style: {
                marginTop: "5px",
                fontSize: "11px",
                color: "#765752",
                lineHeight: "1.45",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden"
              }
            },
            norm.dayNote || (norm.dayStatus === "period" ? ("流量：" + (norm.periodFlow || "已记录") + (norm.periodSymptoms.length ? " · " + norm.periodSymptoms.join("、") : "")) : "点击查看当日打卡详情")
          )
        : React.createElement(
            "div",
            { style: { marginTop: "5px", display: "flex", alignItems: "center", gap: "6px", fontSize: "10.5px", color: "#7E5D58" } },
            React.createElement("span", null, norm.monthLabel),
            React.createElement("span", null, "完成" + st.done + " · 摸鱼" + st.slacked + " · 翻车" + st.chaos)
          )
    );
  }

  // ==================== 6. LLM 上下文格式化器 ====================

  function formatMomentHabitCardForLLM(msg) {
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var norm = normalizeHabitPayload(content);
    var st = norm.stats;
    var lines = [];
    if (norm.mode === "day") {
      lines.push("[用户从情侣空间「沧海一刻」转发了具体某一天的习惯打卡情况]");
      lines.push("日期：" + (norm.date || "当日") + "｜归属人：" + norm.ownerName + "｜习惯名称：" + norm.habitName);
      lines.push("当日状态：" + norm.dayStatusLabel);
      if (norm.dayStatus === "period") {
        if (norm.periodFlow) lines.push("经期流量：" + norm.periodFlow);
        if (norm.periodSymptoms.length > 0) lines.push("体感症状：" + norm.periodSymptoms.join("、"));
      }
      if (norm.dayNote) lines.push("当日记录：" + norm.dayNote);
      if (norm.charComfort) lines.push("当日叮嘱：" + norm.charComfort);
    } else {
      lines.push("[用户从情侣空间「沧海一刻」转发了一份习惯打卡记录]");
      lines.push("归属人：" + norm.ownerName + "｜习惯名称：" + norm.habitName + (norm.status === "abandoned" ? "（已放弃）" : "（坚持中）"));
      lines.push(norm.monthLabel + "统计：共打卡 " + st.total + " 天（顺利完成 " + st.done + " 天、偷懒摸鱼 " + st.slacked + " 天、意外翻车 " + st.chaos + " 天）");
      if (norm.personaReason) lines.push("习惯自白：" + norm.personaReason);
      if (norm.abandonReason) lines.push("放弃原因：" + norm.abandonReason);
      if (norm.recentLogs.length > 0) {
        lines.push("近期打卡足迹：" + norm.recentLogs.map(function (lg) {
          return lg.date + "(" + lg.statusLabel + (lg.note ? "：" + lg.note : "") + ")";
        }).join("；"));
      }
    }
    if (content.forwardNote) lines.push("转发附言：" + String(content.forwardNote));
    return {
      role: msg && msg.isMe === false ? "assistant" : "user",
      content: lines.join("\n")
    };
  }

  return {
    buildForwardCardMessage: buildForwardCardMessage,
    forwardToCharacter: forwardToCharacter,
    openForwardPicker: openForwardPicker,
    closeForwardPicker: closeForwardPicker,
    openDetailModal: openDetailModal,
    closeDetailModal: closeDetailModal,
    MomentHabitCardBubble: MomentHabitCardBubble,
    formatMomentHabitCardForLLM: formatMomentHabitCardForLLM
  };
});

