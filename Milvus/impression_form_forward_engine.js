/**
 * Milvus/impression_form_forward_engine.js
 * 「印象填表 · 传讯卡片转发（含主线/支线）、极简莫兰迪气泡、只读详情弹窗与 LLM 上下文格式化」独立引擎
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
    root.ImpressionFormForwardEngine = api;
    root.formatImpressionFormCardForLLM = api.formatImpressionFormCardForLLM;
    root.ImpressionFormCardBubble = api.ImpressionFormCardBubble;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_MODAL_ID = "milvus-impression-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-impression-forward-detail-modal";
  var TOAST_ID = "milvus-impression-forward-toast";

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
        "z-index:100260;background:rgba(42,39,34,0.95);color:#F7F3EB;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(203,191,169,0.55);" +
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
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || c.nickname || (c.profile && c.profile.name)).trim(),
        avatar: avatarUrl,
        rawObj: c
      });
    }
    return out;
  }

  // ==================== 2. Step 1：构造标准转发卡片消息体 ====================

  function cloneColSnapshot(col) {
    if (!col || typeof col !== "object") return null;
    var answers = Array.isArray(col.answers)
      ? col.answers.map(function (item) {
          return {
            q: String((item && item.q) || "").trim(),
            a: String((item && item.a) || "").trim()
          };
        })
      : [];
    return {
      header: String(col.header || "").trim(),
      fillerName: String(col.fillerName || "").trim(),
      targetName: String(col.targetName || "").trim(),
      answers: answers
    };
  }

  function buildForwardCardMessage(record, opts) {
    var r = record || {};
    var o = opts || {};
    var now = Number(o.timestamp) || Date.now();
    var timeStr = nowTimeStr(now);
    var title = String(r.templateTitle || r.title || "印象填表").trim().slice(0, 36);
    var leftCol = cloneColSnapshot(r.leftCol) || { header: "印象记录", fillerName: "", targetName: "", answers: [] };
    var rightCol = (r.rightCol && Array.isArray(r.rightCol.answers) && r.rightCol.answers.length > 0)
      ? cloneColSnapshot(r.rightCol)
      : null;
    var forwardNote = String(o.forwardNote || "").trim().slice(0, 120);

    return {
      id: "fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "impression_form_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[印象填表] " + title,
      content: {
        recordId: r.id || "",
        title: title,
        mode: r.mode || (rightCol ? "mutual" : "single"),
        leftCol: leftCol,
        rightCol: rightCol,
        questionCount: leftCol.answers.length,
        createdAt: r.createdAt || now,
        forwardNote: forwardNote
      }
    };
  }

  // ==================== 3. Step 3：类型安全双轨落库与传讯刷新 ====================

  async function sendForwardCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或印象表卡片");
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("未检测到传讯消息存储模块");
    }

    var rawBaseId = charItem.rawId !== undefined && charItem.rawId !== null
      ? charItem.rawId
      : (charItem.id !== undefined && charItem.id !== null ? charItem.id : charItem.idStr);

    // 主线严格保留原始键类型（Number 不强转 String）；支线使用字符串 storageId
    var isBranch = Boolean(timelineOpt && timelineOpt.isBranch && timelineOpt.branchId);
    var targetStorageId = isBranch
      ? String(timelineOpt.storageId || (String(rawBaseId) + "__branch_" + timelineOpt.branchId))
      : rawBaseId;

    var now = cardMsg.timestamp || Date.now();
    var timeStr = cardMsg.time || nowTimeStr(now);
    var msgsToSave = [cardMsg];
    var note = String((cardMsg.content && cardMsg.content.forwardNote) || "").trim();
    if (note) {
      msgsToSave.push({
        id: "fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        timestamp: now + 1,
        time: timeStr,
        text: note
      });
    }

    if (typeof chStore.saveMessage === "function") {
      for (var i = 0; i < msgsToSave.length; i++) {
        await chStore.saveMessage(targetStorageId, msgsToSave[i]);
      }
    } else {
      var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetStorageId, 1, 500) : null;
      var prevList = Array.isArray(prevRes)
        ? prevRes
        : ((prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : []);
      await chStore.saveMessages(targetStorageId, prevList.concat(msgsToSave));
    }

    var previewText = note || cardMsg.text || "[印象填表]";
    if (isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
      }
    } else {
      // 主线同步 localStorage 历史缓存、会话列表与 chatCharacterStore
      try {
        var lsHistKey = "t8_chat_history_" + targetStorageId;
        var rawHist = global.localStorage && global.localStorage.getItem(lsHistKey);
        if (rawHist) {
          var histArr = safeJsonParse(rawHist, null);
          if (Array.isArray(histArr)) {
            for (var j = 0; j < msgsToSave.length; j++) histArr.push(msgsToSave[j]);
            global.localStorage.setItem(lsHistKey, JSON.stringify(histArr));
          }
        }
      } catch (_) {}

      try {
        var listRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
        if (listRaw) {
          var list = safeJsonParse(listRaw, null);
          if (Array.isArray(list)) {
            var nextList = list.map(function (c) {
              return c && String(c.id) === String(rawBaseId)
                ? Object.assign({}, c, { lastMessage: previewText, lastTime: timeStr, time: timeStr, updatedAt: now })
                : c;
            });
            global.localStorage.setItem("t8_chat_list", JSON.stringify(nextList));
          }
        }
      } catch (_) {}

      try {
        if (charItem.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          charItem.rawObj.lastMessage = previewText;
          charItem.rawObj.lastTime = timeStr;
          charItem.rawObj.time = timeStr;
          charItem.rawObj.updatedAt = now;
          await global.chatCharacterStore.save(charItem.rawObj);
        }
      } catch (_) {}
    }

    // 派发全部 3 个标准刷新事件
    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", {
          detail: { chatId: targetStorageId, isBranch: isBranch }
        }));
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated", {
          detail: { chatId: targetStorageId, isBranch: isBranch }
        }));
      }
    } catch (_) {}

    return {
      ok: true,
      storageId: targetStorageId,
      isBranch: isBranch,
      timelineLabel: (timelineOpt && timelineOpt.timelineLabel) || "主线"
    };
  }

  // ==================== 4. Step 4B：LLM 上下文格式化器 ====================

  function formatImpressionFormCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var title = c.title || "印象填表";
    var leftCol = c.leftCol || { header: "印象记录", answers: [] };
    var rightCol = (c.rightCol && Array.isArray(c.rightCol.answers) && c.rightCol.answers.length > 0)
      ? c.rightCol
      : null;
    var leftAnswers = Array.isArray(leftCol.answers) ? leftCol.answers : [];
    var rightAnswers = rightCol ? rightCol.answers : [];

    var lines = [];
    for (var i = 0; i < leftAnswers.length; i++) {
      var q = leftAnswers[i].q || ("第" + (i + 1) + "题");
      var a1 = leftAnswers[i].a || "（未填）";
      if (rightCol) {
        var a2 = (rightAnswers[i] && rightAnswers[i].a) ? rightAnswers[i].a : "（未填）";
        lines.push((i + 1) + ". " + q + " | " + (leftCol.header || "左列") + "：" + a1 + "；" + (rightCol.header || "右列") + "：" + a2);
      } else {
        lines.push((i + 1) + ". " + q + "：" + a1);
      }
    }

    var headerSummary = rightCol
      ? ((leftCol.header || "左列") + " vs " + (rightCol.header || "右列"))
      : (leftCol.header || "印象记录");

    var content = "[用户从「印象填表」转发了一份《" + title + "》（" + headerSummary + "，共 " + leftAnswers.length + " 题）]\n" +
      (lines.length > 0 ? lines.join("\n") : "（表内暂无填写内容）") +
      (c.forwardNote ? "\n[用户附言]：" + c.forwardNote : "");

    return { role: role, content: content };
  }

  // ==================== 5. Step 4C：只读莫兰迪详情弹窗（隐藏编辑与删除按钮） ====================

  function openReadOnlyDetailModal(cardContent) {
    if (!global.document || !global.document.body || !cardContent) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var c = cardContent;
    var leftCol = c.leftCol || { header: "印象记录", answers: [] };
    var rightCol = (c.rightCol && Array.isArray(c.rightCol.answers) && c.rightCol.answers.length > 0)
      ? c.rightCol
      : null;
    var rows = Array.isArray(leftCol.answers) ? leftCol.answers : [];
    var rightRows = rightCol ? rightCol.answers : [];
    var gridCols = rightCol ? "minmax(84px,0.92fr) 1.2fr 1.2fr" : "minmax(96px,0.9fr) 1.6fr";

    var overlay = global.document.createElement("div");
    overlay.id = DETAIL_MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100210;background:rgba(20,19,17,0.58);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;" +
      "font-family:'Noto Serif SC','Source Han Serif SC','Songti SC',serif;";

    var rowsHtml = rows.map(function (r, idx) {
      var rAns = rightCol && rightRows[idx] ? (rightRows[idx].a || "（未填）") : "";
      return (
        '<div style="display:grid;grid-template-columns:' + gridCols + ';align-items:stretch;border-top:1px dashed rgba(138,128,114,0.32);">' +
          '<div style="padding:12px 8px;font-size:12px;font-weight:bold;color:#58524A;line-height:1.5;display:flex;align-items:center;">' + escHtml(r.q || "") + '</div>' +
          '<div style="padding:11px 9px;font-size:12px;color:#6B645A;line-height:1.6;background:' + (rightCol ? "transparent" : "#E6DFCE") + ';display:flex;align-items:center;justify-content:center;text-align:center;">' + escHtml(r.a || "（未填）") + '</div>' +
          (rightCol
            ? '<div style="padding:11px 9px;font-size:12px;color:#574B37;line-height:1.6;background:#E6DFCE;display:flex;align-items:center;justify-content:center;text-align:center;">' + escHtml(rAns) + '</div>'
            : "") +
        '</div>'
      );
    }).join("");

    var card = global.document.createElement("div");
    card.style.cssText =
      "width:100%;max-width:560px;max-height:84vh;background:#F4F1EC;border-radius:18px;" +
      "border:1px solid #D9D1C3;box-shadow:0 18px 46px rgba(24,21,17,0.32);" +
      "display:flex;flex-direction:column;overflow:hidden;color:#2C2A26;";

    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid rgba(140,132,118,0.2);background:#F8F5F0;">' +
        '<div style="min-width:0;">' +
          '<div style="font-size:15px;font-weight:bold;color:#3A352E;">' + escHtml(c.title || "印象填表") + '</div>' +
          '<div style="font-size:11px;color:#8D8578;margin-top:2px;">只读快照 · 共 ' + rows.length + ' 题</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
          '<button type="button" data-action="export" style="padding:5px 10px;border-radius:999px;border:1px solid #CBBFA9;background:#EAE3D3;color:#695A42;font-size:11px;font-weight:bold;cursor:pointer;">导出长图</button>' +
          '<button type="button" data-action="close" style="width:28px;height:28px;border-radius:50%;border:1px solid #DDD6C8;background:#FFFFFF;color:#7D766B;font-size:16px;line-height:1;cursor:pointer;">×</button>' +
        '</div>' +
      '</div>' +
      '<div class="no-scrollbar" style="flex:1;overflow-y:auto;padding:12px;">' +
        '<div style="border-radius:14px;overflow:hidden;background:#F4F1EC;border:1px solid rgba(140,132,118,0.16);">' +
          '<div style="display:grid;grid-template-columns:' + gridCols + ';align-items:stretch;">' +
            '<div style="padding:12px 8px;"></div>' +
            '<div style="padding:12px 9px;text-align:center;font-size:12.5px;font-weight:bold;color:#8B7D65;background:' + (rightCol ? "transparent" : "#E6DFCE") + ';">' + escHtml(leftCol.header || "印象记录") + '</div>' +
            (rightCol
              ? '<div style="padding:12px 9px;text-align:center;font-size:12.5px;font-weight:bold;color:#7A6748;background:#E6DFCE;">' + escHtml(rightCol.header || "互填对照") + '</div>'
              : "") +
          '</div>' +
          rowsHtml +
        '</div>' +
      '</div>';

    var closeModal = function () {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal();
    });
    card.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button[data-action]") : null;
      if (!btn) return;
      var act = btn.getAttribute("data-action");
      if (act === "close") {
        closeModal();
      } else if (act === "export") {
        if (global.ImpressionFormEngine && typeof global.ImpressionFormEngine.exportRecordToPng === "function") {
          global.ImpressionFormEngine.exportRecordToPng({
            templateTitle: c.title || "印象填表",
            leftCol: leftCol,
            rightCol: rightCol,
            createdAt: c.createdAt || Date.now()
          });
        }
      }
    });

    overlay.appendChild(card);
    global.document.body.appendChild(overlay);
  }

  // ==================== 6. Step 2：单人名士转发选择弹窗（含主线/支线） ====================

  async function openForwardPicker(record) {
    if (!record || !global.document || !global.document.body) return;
    var old = global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var targets = await loadTargetCharacters();
    var title = String(record.templateTitle || record.title || "印象填表").trim();
    var leftHeader = (record.leftCol && record.leftCol.header) || "印象记录";
    var rightHeader = (record.rightCol && record.rightCol.answers && record.rightCol.answers.length > 0)
      ? (" vs " + (record.rightCol.header || "互填对照"))
      : "";
    var qCount = (record.leftCol && Array.isArray(record.leftCol.answers)) ? record.leftCol.answers.length : 0;

    var overlay = global.document.createElement("div");
    overlay.id = PICKER_MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100180;background:rgba(20,19,17,0.56);" +
      "display:flex;flex-direction:column;justify-content:flex-end;" +
      "font-family:'Noto Serif SC','Source Han Serif SC','Songti SC',serif;";

    var sheet = global.document.createElement("div");
    sheet.style.cssText =
      "width:100%;max-height:80vh;background:#FAF8F4;border-top-left-radius:22px;border-top-right-radius:22px;" +
      "padding:18px 18px 24px;display:flex;flex-direction:column;gap:12px;color:#2C2A26;overflow:hidden;";

    var listHtml = targets.length === 0
      ? '<div style="text-align:center;padding:28px 12px;color:#9A9388;font-size:12.5px;">暂无可转发的传讯名士</div>'
      : targets.map(function (ch, idx) {
          var avatarHtml = ch.avatar
            ? '<img src="' + escHtml(ch.avatar) + '" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;border:1px solid #DFD8CA;" />'
            : '<div style="width:36px;height:36px;border-radius:50%;background:#E6DFCE;color:#5C5243;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:bold;flex-shrink:0;">' + escHtml(ch.name.slice(0, 1)) + '</div>';
          return (
            '<button type="button" data-char-idx="' + idx + '" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid #E5DFD3;background:#FFFFFF;display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;text-align:left;font-family:inherit;">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                avatarHtml +
                '<div style="font-size:13.5px;font-weight:bold;color:#34302B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(ch.name) + '</div>' +
              '</div>' +
              '<span style="font-size:11.5px;font-weight:bold;color:#6E5F47;padding:4px 10px;border-radius:999px;background:#EFE9DC;flex-shrink:0;">发送</span>' +
            '</button>'
          );
        }).join("");

    sheet.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;">' +
        '<div>' +
          '<div style="font-size:15.5px;font-weight:bold;color:#2C2925;">转发印象表给传讯名士</div>' +
          '<div style="font-size:11px;color:#8B8377;margin-top:2px;">选择名士后可自由指定主线或支线</div>' +
        '</div>' +
        '<button type="button" data-close="1" style="background:none;border:none;font-size:22px;color:#999;cursor:pointer;">×</button>' +
      '</div>' +
      '<div style="padding:10px 12px;border-radius:12px;background:#F2EFE8;border:1px solid #E4DDD0;">' +
        '<div style="font-size:13px;font-weight:bold;color:#3D372F;">《' + escHtml(title) + '》 · ' + qCount + ' 题</div>' +
        '<div style="font-size:11px;color:#7F776B;margin-top:3px;">' + escHtml(leftHeader + rightHeader) + '</div>' +
      '</div>' +
      '<input type="text" data-note="1" maxlength="120" placeholder="顺便附上一句话（可选，会随卡片一起发出）" ' +
        'style="width:100%;padding:9px 12px;border-radius:10px;border:1px solid #DDD6C8;background:#FFFFFF;color:#38342E;font-size:12px;outline:none;font-family:inherit;" />' +
      '<div class="no-scrollbar" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-bottom:6px;">' +
        listHtml +
      '</div>';

    var closePicker = function () {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closePicker();
    });

    sheet.addEventListener("click", async function (e) {
      var closeBtn = e.target && e.target.closest ? e.target.closest("[data-close]") : null;
      if (closeBtn) {
        closePicker();
        return;
      }
      var charBtn = e.target && e.target.closest ? e.target.closest("button[data-char-idx]") : null;
      if (!charBtn) return;

      var idx = Number(charBtn.getAttribute("data-char-idx"));
      var targetChar = targets[idx];
      if (!targetChar) return;

      var noteInput = sheet.querySelector("input[data-note]");
      var forwardNote = noteInput ? noteInput.value.trim() : "";

      var baseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
      var timelineOpt = { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

      // 探测并拉起主线/支线时间线选择器
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
        var pickedTl = await global.ChatBranchTimelineEngine.pickTimelineForChar({
          rawId: baseId,
          id: baseId,
          name: targetChar.name
        });
        if (!pickedTl) return; // 用户取消时间线选择
        timelineOpt = pickedTl;
      }

      try {
        var cardMsg = buildForwardCardMessage(record, { forwardNote: forwardNote });
        var res = await sendForwardCardToCharacter(targetChar, cardMsg, timelineOpt);
        closePicker();
        flashToast("已转发《" + title + "》给 " + targetChar.name + "（" + res.timelineLabel + "）");
      } catch (err) {
        flashToast((err && err.message) || "转发失败，请重试");
      }
    });

    overlay.appendChild(sheet);
    global.document.body.appendChild(overlay);
  }

  // ==================== 7. Step 4A：传讯极简莫兰迪气泡组件 ====================

  function ImpressionFormCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && props.msg) || {};
    var c = (msg.content && typeof msg.content === "object") ? msg.content : {};
    var title = c.title || "印象填表";
    var leftHeader = (c.leftCol && c.leftCol.header) || "印象记录";
    var hasRight = Boolean(c.rightCol && Array.isArray(c.rightCol.answers) && c.rightCol.answers.length > 0);
    var summary = hasRight ? (leftHeader + " vs " + (c.rightCol.header || "互填对照")) : leftHeader;
    var qCount = Number(c.questionCount) || ((c.leftCol && Array.isArray(c.leftCol.answers)) ? c.leftCol.answers.length : 0);

    return React.createElement(
      "div",
      {
        onClick: function () { openReadOnlyDetailModal(c); },
        style: {
          width: "236px",
          maxWidth: "74vw",
          borderRadius: "14px",
          background: "#F4F1EC",
          border: "1px solid #D8CFC0",
          boxShadow: "0 4px 14px rgba(48,40,30,0.08)",
          overflow: "hidden",
          cursor: "pointer",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif",
          color: "#3A352E",
          textAlign: "left"
        }
      },
      // 顶部燕麦色头标条
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 12px",
            background: "#EAE3D3",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px"
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "5px", fontSize: "11px", fontWeight: "bold", color: "#6B5D45", letterSpacing: "1px" } },
          React.createElement(
            "svg",
            { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "#6B5D45", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("rect", { x: "3", y: "4", width: "18", height: "16", rx: "2" }),
            React.createElement("path", { d: "M3 10H21" }),
            React.createElement("path", { d: "M9 10V20" })
          ),
          "印象填表"
        ),
        React.createElement(
          "span",
          { style: { fontSize: "10px", color: "#8B7D65", fontWeight: "bold" } },
          qCount + " 题"
        )
      ),
      // 正文精简标题与归属摘要
      React.createElement(
        "div",
        { style: { padding: "11px 12px 10px" } },
        React.createElement(
          "div",
          { style: { fontSize: "14px", fontWeight: "bold", color: "#2D2924", lineHeight: "1.35" } },
          title
        ),
        React.createElement(
          "div",
          {
            style: {
              fontSize: "11.5px",
              color: "#7C7468",
              marginTop: "5px",
              lineHeight: "1.45",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden"
            }
          },
          summary
        )
      ),
      // 底部虚线与详情提示
      React.createElement(
        "div",
        {
          style: {
            padding: "7px 12px",
            borderTop: "1px dashed rgba(138,128,114,0.32)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "10.5px",
            color: "#8E8577"
          }
        },
        React.createElement("span", null, hasRight ? "双列互填对照" : "单列印象记录"),
        React.createElement("span", { style: { fontWeight: "bold", color: "#6E5F47" } }, "详情 ›")
      )
    );
  }

  return {
    isValidSingleCharacter: isValidSingleCharacter,
    loadTargetCharacters: loadTargetCharacters,
    buildForwardCardMessage: buildForwardCardMessage,
    sendForwardCardToCharacter: sendForwardCardToCharacter,
    formatImpressionFormCardForLLM: formatImpressionFormCardForLLM,
    openReadOnlyDetailModal: openReadOnlyDetailModal,
    openForwardPicker: openForwardPicker,
    ImpressionFormCardBubble: ImpressionFormCardBubble
  };
});

