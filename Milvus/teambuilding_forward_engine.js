/**
 * Milvus/teambuilding_forward_engine.js
 * 「团建活动 · 真心话/闲聊 传讯卡片转发（含主线/支线）、极简莫兰迪气泡、只读详情弹窗与 LLM 上下文格式化」独立引擎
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
    root.TeamBuildingForwardEngine = api;
    root.formatTeamBuildingDialogueCardForLLM = api.formatTeamBuildingDialogueCardForLLM;
    root.TeamBuildingDialogueCardBubble = api.TeamBuildingDialogueCardBubble;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_MODAL_ID = "milvus-tb-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-tb-forward-detail-modal";
  var TOAST_ID = "milvus-tb-forward-toast";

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

  function formatDateTime(ts) {
    var d = new Date(ts || Date.now());
    return (
      d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) +
      " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes())
    );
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
        "z-index:100360;background:rgba(46,38,32,0.95);color:#FBF5EA;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(214,186,144,0.58);" +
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

  function normalizeRecord(rec) {
    var r = rec && typeof rec === "object" ? rec : {};
    var kind = r.kind === "truth" || r.title === "真心话" ? "truth" : "chat";
    var kindLabel = kind === "truth" ? "真心话" : "闲聊";
    var speakerName = String(r.speakerName || r.charName || "密探").trim();
    var question = String(r.question || "").trim();
    var answer = String(r.answer || r.text || "").trim();
    var title = r.cardTitle || (speakerName + "的" + kindLabel);
    return {
      kind: kind,
      kindLabel: kindLabel,
      speakerId: String(r.speakerId || r.charId || ""),
      speakerName: speakerName,
      question: question,
      answer: answer,
      title: title,
      location: String(r.location || "团建活动"),
      createdAt: Number(r.createdAt || Date.now())
    };
  }

  function buildForwardCardMessage(record, opts) {
    var norm = normalizeRecord(record);
    var now = Date.now();
    var note = String((opts && opts.forwardNote) || "").trim().slice(0, 120);
    var preview = "[团建·" + norm.kindLabel + "] " + norm.speakerName + "：" + norm.answer.slice(0, 26);
    return {
      id: "fwd_tb_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "teambuilding_dialogue_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: nowTimeStr(now),
      text: preview,
      content: {
        kind: norm.kind,
        kindLabel: norm.kindLabel,
        title: norm.title,
        speakerId: norm.speakerId,
        speakerName: norm.speakerName,
        question: norm.question,
        answer: norm.answer,
        location: norm.location,
        createdAt: norm.createdAt,
        forwardNote: note
      }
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
          id: "fwd_tb_note_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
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

    // 同步主线 localStorage / 角色列表预览 或 支线预览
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

  // ==================== 3. 单人名士转发选择抽屉（0 Emoji，手绘 SVG） ====================

  function closeForwardPicker() {
    if (!global.document) return;
    var old = global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  async function openForwardPicker(record) {
    if (!global.document || !global.document.body) return;
    closeForwardPicker();

    var norm = normalizeRecord(record);
    var chars = await loadTargetCharacters();

    var mask = global.document.createElement("div");
    mask.id = PICKER_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100320;background:rgba(28,22,18,0.58);" +
      "backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px 10px 0;";

    var listHtml = chars.length === 0
      ? '<div style="text-align:center;padding:24px 10px;font-size:12.5px;color:#857060;">暂未检测到可转发的传讯名士</div>'
      : chars.map(function (c, idx) {
          var av = c.avatar
            ? '<img src="' + escHtml(c.avatar) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block;">'
            : '<span style="font-size:14px;font-weight:700;color:#6E5340;">' + escHtml(c.name.slice(0, 1)) + "</span>";
          return (
            '<button type="button" data-tb-fwd-idx="' + idx + '" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border-radius:12px;border:1px solid #E8DAC6;background:#FFFDF9;cursor:pointer;text-align:left;transition:background 0.15s;">' +
              '<div style="width:36px;height:36px;border-radius:50%;overflow:hidden;border:1.5px solid #D9C3A3;background:#F3E8D8;display:flex;align-items:center;justify-content:center;flex-shrink:0;">' + av + "</div>" +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:#463526;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
                '<div style="font-size:10.5px;color:#8A7462;margin-top:1px;">点击选择主线/支线并发送卡片</div>' +
              "</div>" +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9E7E5B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
            "</button>"
          );
        }).join("");

    mask.innerHTML =
      '<div style="width:100%;max-width:440px;max-height:78dvh;background:#FCF8F1;border-radius:20px 20px 0 0;border:1.5px solid #DECBB2;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -10px 32px rgba(28,20,14,0.34);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:13px 16px 10px;border-bottom:1px solid #EDE1CE;display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#FDF8EE,#F6EBDA);">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#8C5D34" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>' +
            '<div>' +
              '<div style="font-size:14px;font-weight:700;color:#463526;">转发至传讯 · 团建' + escHtml(norm.kindLabel) + "</div>" +
              '<div style="font-size:10.5px;color:#8A7462;">' + escHtml(norm.speakerName) + "：" + escHtml(norm.answer.slice(0, 22)) + (norm.answer.length > 22 ? "…" : "") + "</div>" +
            "</div>" +
          "</div>" +
          '<button type="button" id="tb-fwd-close" style="border:1px solid #DECBB2;background:#FFFDF9;color:#6E5540;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">取消</button>' +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 14px 4px;">' +
          '<input id="tb-fwd-note" type="text" maxlength="120" placeholder="顺手带一句附言（选填，将紧随卡片发送）" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #DFCEB8;background:#FFFFFF;color:#463526;font-size:12px;outline:none;"/>' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:120px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 14px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:8px;">' +
          listHtml +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);

    mask.onclick = function (ev) { if (ev.target === mask) closeForwardPicker(); };
    var closeBtn = mask.querySelector("#tb-fwd-close");
    if (closeBtn) closeBtn.onclick = closeForwardPicker;

    var btns = mask.querySelectorAll("[data-tb-fwd-idx]");
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        btn.onclick = async function () {
          var idx = Number(btn.getAttribute("data-tb-fwd-idx"));
          var targetChar = chars[idx];
          if (!targetChar) return;
          var noteInput = mask.querySelector("#tb-fwd-note");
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

  // ==================== 4. 只读详情弹窗（隐藏删除，支持重听语音） ====================

  function closeDetailModal() {
    if (!global.document) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function openDetailModal(content) {
    if (!global.document || !global.document.body || !content) return;
    closeDetailModal();

    var kindLabel = content.kindLabel || (content.kind === "truth" ? "真心话" : "闲聊");
    var speakerName = String(content.speakerName || "密探");
    var speakerId = String(content.speakerId || "");
    var question = String(content.question || "").trim();
    var answer = String(content.answer || "").trim();
    var forwardNote = String(content.forwardNote || "").trim();
    var timeStr = formatDateTime(content.createdAt);

    var mask = global.document.createElement("div");
    mask.id = DETAIL_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100330;background:rgba(24,18,14,0.62);" +
      "backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:18px;";

    var voiceBtnHtml = speakerId && answer && global.VoiceStudioEngine
      ? '<button type="button" id="tb-detail-voice-btn" style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;border:1px solid #D7C2A4;background:#FFFDF8;color:#6B4D32;font-size:11.5px;font-weight:700;cursor:pointer;">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>' +
          "<span>语音重听</span>" +
        "</button>"
      : "";

    mask.innerHTML =
      '<div style="width:100%;max-width:390px;max-height:80dvh;background:#FDF9F1;border-radius:18px;border:1.5px solid #DECBB2;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(20,14,10,0.36);font-family:\'Noto Serif SC\',\'Songti SC\',serif;">' +
        '<div style="flex-shrink:0;padding:14px 16px 11px;border-bottom:1px solid #EDE1CE;background:linear-gradient(135deg,#FDF7EB,#F4E8D5);display:flex;align-items:center;justify-content:space-between;">' +
          '<div>' +
            '<div style="font-size:10.5px;color:#8E6B46;font-weight:700;letter-spacing:1px;">团建留声笺 · ' + escHtml(kindLabel) + "</div>" +
            '<div style="font-size:15px;font-weight:800;color:#423022;margin-top:2px;">' + escHtml(speakerName) + "的" + escHtml(kindLabel) + "</div>" +
          "</div>" +
          '<button type="button" id="tb-detail-close" style="border:1px solid #DECBB2;background:#FFFDF9;color:#6E5540;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;">关闭</button>' +
        "</div>" +
        '<div style="flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 16px;display:flex;flex-direction:column;gap:10px;">' +
          (question
            ? '<div style="padding:10px 12px;border-radius:12px;background:#F7EFE2;border:1px solid #E6D5BC;">' +
                '<div style="font-size:10px;color:#8D6D4C;font-weight:700;margin-bottom:3px;">叩问</div>' +
                '<div style="font-size:12.5px;color:#4B3829;line-height:1.6;">' + escHtml(question) + "</div>" +
              "</div>"
            : "") +
          '<div style="padding:12px 13px;border-radius:12px;background:#FFFFFF;border:1px solid #EADDC9;">' +
            '<div style="font-size:10px;color:#8D6D4C;font-weight:700;margin-bottom:4px;">' + escHtml(speakerName) + "作答</div>" +
            '<div style="font-size:13px;color:#3A2B1F;line-height:1.78;white-space:pre-wrap;">' + escHtml(answer) + "</div>" +
          "</div>" +
          (forwardNote
            ? '<div style="padding:8px 11px;border-radius:10px;background:#F8F4EC;border:1px dashed #D8C5A8;font-size:11.5px;color:#6D5642;">附言：' + escHtml(forwardNote) + "</div>"
            : "") +
          '<div style="font-size:10px;color:#9E8975;text-align:right;">' + escHtml(content.location || "团建活动") + " · " + escHtml(timeStr) + "</div>" +
        "</div>" +
        '<div style="flex-shrink:0;padding:10px 16px 13px;border-top:1px solid #EDE1CE;background:#FCF7EE;display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
          voiceBtnHtml +
          '<button type="button" id="tb-detail-ok" style="margin-left:auto;padding:6px 18px;border-radius:999px;border:none;background:#8C623D;color:#FFFDF8;font-size:12px;font-weight:700;cursor:pointer;">收起</button>' +
        "</div>" +
      "</div>";

    global.document.body.appendChild(mask);
    mask.onclick = function (ev) { if (ev.target === mask) closeDetailModal(); };
    var c1 = mask.querySelector("#tb-detail-close");
    var c2 = mask.querySelector("#tb-detail-ok");
    if (c1) c1.onclick = closeDetailModal;
    if (c2) c2.onclick = closeDetailModal;

    var vBtn = mask.querySelector("#tb-detail-voice-btn");
    if (vBtn && global.VoiceStudioEngine) {
      vBtn.onclick = function () {
        try {
          if (typeof global.VoiceStudioEngine.primeVoiceAudio === "function") {
            global.VoiceStudioEngine.primeVoiceAudio();
          }
          if (typeof global.VoiceStudioEngine.playTextForCharacter === "function") {
            global.VoiceStudioEngine.playTextForCharacter(answer, speakerId, {
              msgKey: "tb_detail_" + speakerId + "_" + (content.createdAt || 0)
            }).catch(function (err) {
              flashToast((err && err.message) || "请先在语音设置中开启并配置该名士音色");
            });
          }
        } catch (err) {
          flashToast((err && err.message) || "语音播报失败");
        }
      };
    }
  }

  // ==================== 5. 传讯精简卡片气泡 React 组件 ====================

  function TeamBuildingDialogueCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && props.msg) || {};
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var kindLabel = content.kindLabel || (content.kind === "truth" ? "真心话" : "闲聊");
    var speakerName = String(content.speakerName || "密探");
    var title = String(content.title || (speakerName + "的" + kindLabel));
    var snippet = String(content.question || content.answer || "").trim();
    if (snippet.length > 26) snippet = snippet.slice(0, 26) + "…";

    return React.createElement(
      "div",
      {
        onClick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          openDetailModal(content);
        },
        style: {
          width: "216px",
          maxWidth: "100%",
          background: "linear-gradient(155deg, #FDF9F0 0%, #F5EBDC 100%)",
          border: "1px solid #DEC9AA",
          borderRadius: "13px",
          padding: "10px 12px",
          boxShadow: "0 3px 10px rgba(70, 50, 32, 0.1)",
          cursor: "pointer",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif",
          color: "#433122",
          userSelect: "none"
        }
      },
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
            marginBottom: "5px"
          }
        },
        React.createElement(
          "span",
          {
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "10px",
              fontWeight: "700",
              color: "#8B5E36",
              background: "rgba(182, 138, 86, 0.14)",
              padding: "1.5px 7px",
              borderRadius: "999px"
            }
          },
          "团建 · " + kindLabel
        ),
        React.createElement(
          "span",
          { style: { fontSize: "10px", color: "#9C846C", fontWeight: "600" } },
          "详情 ›"
        )
      ),
      React.createElement(
        "div",
        {
          style: {
            fontSize: "13px",
            fontWeight: "800",
            color: "#3F2D1E",
            lineHeight: "1.35",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }
        },
        title
      ),
      snippet
        ? React.createElement(
            "div",
            {
              style: {
                marginTop: "4px",
                fontSize: "11px",
                color: "#7A634E",
                lineHeight: "1.45",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }
            },
            snippet
          )
        : null
    );
  }

  // ==================== 6. LLM 上下文格式化器 ====================

  function formatTeamBuildingDialogueCardForLLM(msg) {
    var content = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var kindLabel = content.kindLabel || (content.kind === "truth" ? "真心话" : "闲聊");
    var speakerName = String(content.speakerName || "密探");
    var parts = [
      "[用户从「团建活动」转发了一条" + speakerName + "的" + kindLabel + "记录]"
    ];
    if (content.question) parts.push("问题：" + String(content.question));
    if (content.answer) parts.push(speakerName + "的回答：" + String(content.answer));
    if (content.forwardNote) parts.push("转发附言：" + String(content.forwardNote));
    return {
      role: msg && msg.isMe === false ? "assistant" : "user",
      content: parts.join("\n")
    };
  }

  return {
    buildForwardCardMessage: buildForwardCardMessage,
    forwardToCharacter: forwardToCharacter,
    openForwardPicker: openForwardPicker,
    closeForwardPicker: closeForwardPicker,
    openDetailModal: openDetailModal,
    closeDetailModal: closeDetailModal,
    TeamBuildingDialogueCardBubble: TeamBuildingDialogueCardBubble,
    formatTeamBuildingDialogueCardForLLM: formatTeamBuildingDialogueCardForLLM
  };
});

