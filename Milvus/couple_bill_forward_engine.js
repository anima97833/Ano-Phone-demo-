/**
 * Milvus/couple_bill_forward_engine.js
 * 「情侣空间 · 共同记账：日期双向排序 & 多选账单精美手账卡片转发至传讯（支持主线/支线自由选择）」独立引擎
 *
 * 架构红线：
 * 1. 日期排序算法、多选转发工作台、主线/支线分流派发、手账卡片气泡与 LLM 格式化 100% 独立封装
 * 2. 全程零 Emoji（手绘简约 SVG）、零数据库升级、零新增 LLM 调用
 * 3. 主线写入严格保留名士原始 rawId 类型（Number vs String），防 IndexedDB IDBKeyRange.only 吞消息
 * 4. LLM 格式化严格返回标准 { role, content } Message 对象
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.CoupleBillForwardEngine = api;
    root.formatCoupleBillForwardCardForLLM = api.formatCoupleBillForwardCardForLLM;
    if (api.CoupleBillForwardCardBubble) {
      root.CoupleBillForwardCardBubble = api.CoupleBillForwardCardBubble;
    }
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var SORT_PREF_KEY = "milvus_t9_bill_sort_v1";
  var MODAL_ID = "milvus-couple-bill-forward-modal";
  var DETAIL_MODAL_ID = "milvus-couple-bill-detail-modal";
  var TOAST_ID = "milvus-couple-bill-forward-toast";
  var MAX_SELECT = 10;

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

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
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
        "z-index:100220;background:rgba(44,35,28,0.95);color:#FBF5E8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.3);border:1px solid rgba(214,162,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2500);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2850);
    } catch (_) {}
  }

  // ==================== 1. 日期双向稳定排序 ====================

  function getSortOrder() {
    try {
      var v = global.localStorage && global.localStorage.getItem(SORT_PREF_KEY);
      return v === "asc" ? "asc" : "desc";
    } catch (_) {
      return "desc";
    }
  }

  function setSortOrder(order) {
    var next = order === "asc" ? "asc" : "desc";
    try {
      if (global.localStorage) global.localStorage.setItem(SORT_PREF_KEY, next);
    } catch (_) {}
    return next;
  }

  function parseBillDateTs(bill) {
    if (!bill || typeof bill !== "object") return 0;
    var raw = String(bill.date || "").trim();
    if (raw) {
      // 1. YYYY-MM-DD 或 YYYY/M/D
      var mFull = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (mFull) {
        return new Date(Number(mFull[1]), Number(mFull[2]) - 1, Number(mFull[3])).getTime();
      }
      // 2. MM-DD 或 M/D（按当前年份补齐）
      var mShort = raw.match(/^(\d{1,2})[-/.](\d{1,2})$/);
      if (mShort) {
        return new Date(new Date().getFullYear(), Number(mShort[1]) - 1, Number(mShort[2])).getTime();
      }
      var parsed = Date.parse(raw);
      if (isFinite(parsed)) return parsed;
    }
    // 兜底提取 id 中的毫秒时间戳
    var idMatch = String(bill.id || "").match(/(\d{13})/);
    if (idMatch) return Number(idMatch[1]);
    var numId = Number(bill.id);
    if (isFinite(numId) && numId > 1000000000000) return numId;
    return 0;
  }

  function extractBillSeqTs(bill) {
    if (!bill) return 0;
    var idMatch = String(bill.id || "").match(/(\d{13})/);
    if (idMatch) return Number(idMatch[1]);
    var numId = Number(bill.id);
    return isFinite(numId) ? numId : 0;
  }

  function sortBillsByDate(bills, order) {
    if (!Array.isArray(bills) || bills.length <= 1) return Array.isArray(bills) ? bills.slice() : [];
    var dir = order === "asc" ? 1 : -1;
    return bills
      .map(function (b, idx) {
        return { b: b, idx: idx, dateTs: parseBillDateTs(b), seqTs: extractBillSeqTs(b) };
      })
      .sort(function (a, b) {
        if (a.dateTs !== b.dateTs) return (a.dateTs - b.dateTs) * dir;
        if (a.seqTs !== b.seqTs) return (a.seqTs - b.seqTs) * dir;
        return a.idx - b.idx;
      })
      .map(function (x) { return x.b; });
  }

  // ==================== 2. 构建手账对账卡片 & 派发至主线/支线 ====================

  function buildBillForwardCardMessage(opts) {
    var o = opts || {};
    var ownerName = String(o.ownerName || "TA").trim();
    var selected = Array.isArray(o.bills) ? o.bills.slice(0, MAX_SELECT) : [];
    var forwardNote = String(o.forwardNote || "").trim().slice(0, 140);
    var now = Number(o.timestamp) || Date.now();
    var timeStr = nowTimeStr(now);

    var totalExpense = 0;
    var totalIncome = 0;
    var dates = [];
    var items = selected.map(function (b) {
      var amt = Math.round((Number(b.amount) || 0) * 100) / 100;
      var tp = b.type === "income" ? "income" : "expense";
      if (tp === "income") totalIncome += amt;
      else totalExpense += amt;
      if (b.date) dates.push(String(b.date));
      return {
        id: b.id,
        type: tp,
        category: String(b.category || "日常账目").trim().slice(0, 48),
        amount: amt,
        date: String(b.date || "").trim(),
        note: String(b.note || "").trim().slice(0, 100)
      };
    });

    totalExpense = Math.round(totalExpense * 100) / 100;
    totalIncome = Math.round(totalIncome * 100) / 100;
    var sortedDates = dates.slice().sort();
    var dateRange = sortedDates.length === 0
      ? ""
      : (sortedDates[0] === sortedDates[sortedDates.length - 1]
        ? sortedDates[0]
        : (sortedDates[0] + " ~ " + sortedDates[sortedDates.length - 1]));

    var title = ownerName + "的账单摘录（" + items.length + "笔）";

    return {
      id: "cb_fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "couple_bill_forward_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[情侣账单] " + title,
      content: {
        ownerName: ownerName,
        title: title,
        count: items.length,
        totalExpense: totalExpense,
        totalIncome: totalIncome,
        dateRange: dateRange,
        items: items,
        forwardNote: forwardNote
      }
    };
  }

  async function sendBillForwardCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或账单卡片");
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("未检测到传讯消息存储模块");
    }

    var rawBaseId = charItem.rawId !== undefined && charItem.rawId !== null
      ? charItem.rawId
      : (charItem.id !== undefined && charItem.id !== null ? charItem.id : charItem.idStr);
    // 主线严格保留原始类型（Number/String），支线使用字符串 storageId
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
        id: "cb_fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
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
      var prevList = (prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : [];
      await chStore.saveMessages(targetStorageId, prevList.concat(msgsToSave));
    }

    var previewText = note || cardMsg.text || "[情侣账单]";
    if (isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
      }
    } else {
      // 同步兼容旧版 localStorage 聊天记录缓存与会话列表预览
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

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", {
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

  // ==================== 3. LLM 上下文标准 Message 对象格式化 ====================

  function formatCoupleBillForwardCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var items = Array.isArray(c.items) ? c.items : [];
    var lines = items.map(function (it, idx) {
      var sign = it.type === "income" ? "+¥" : "-¥";
      return (idx + 1) + ". [" + (it.date || "近日") + "] " + it.category + "（" + sign + it.amount + "）" + (it.note ? " — 备注：" + it.note : "");
    });
    var summary = "[用户从情侣空间「共同记账」转发了" + (c.ownerName || "你") + "的 " + items.length + " 笔账单摘录" +
      (c.dateRange ? "（" + c.dateRange + "）" : "") +
      " | 合计支出 ¥" + (c.totalExpense || 0) + "，合计收入 ¥" + (c.totalIncome || 0) + "]\n" +
      (lines.length > 0 ? lines.join("\n") : "（无明细）") +
      (c.forwardNote ? "\n[用户附言]：" + c.forwardNote : "");
    return { role: role, content: summary };
  }

  // ==================== 4. 多选转发工作台弹窗（支持主线/支线自由选择） ====================

  async function loadTargetCharacters(defaultChar) {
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
    var valid = rawList.filter(function (c) {
      return c && typeof c === "object" && (c.name || c.nickname) &&
        !String(c.id || "").startsWith("group") && c.type !== "group" && c.type !== "decor" && c.type !== "moments";
    }).map(function (c) {
      return {
        rawId: c.id,
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || c.nickname).trim(),
        rawObj: c
      };
    });
    if (defaultChar && defaultChar.id !== undefined && !valid.some(function (x) { return String(x.rawId) === String(defaultChar.id); })) {
      valid.unshift({
        rawId: defaultChar.id,
        id: defaultChar.id,
        idStr: String(defaultChar.id),
        name: String(defaultChar.name || "TA").trim(),
        rawObj: defaultChar
      });
    }
    return valid;
  }

  async function openBillForwardModal(opts) {
    if (!global.document || !global.document.body) return;
    var o = opts || {};
    var taChar = o.taCharacter || null;
    var ownerName = (taChar && taChar.name) || o.ownerName || "TA";
    var sortOrder = o.sortOrder || getSortOrder();
    var bills = sortBillsByDate(Array.isArray(o.taBills) ? o.taBills : [], sortOrder);
    if (bills.length === 0) {
      flashToast("暂无可转发的账单记录");
      return;
    }

    var old = global.document.getElementById(MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var chars = await loadTargetCharacters(taChar);
    var selectedIds = {};
    var targetCharIdStr = taChar && taChar.id !== undefined ? String(taChar.id) : (chars[0] ? chars[0].idStr : "");
    var forwardNote = "";

    var mask = global.document.createElement("div");
    mask.id = MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100160;background:rgba(28,22,18,0.56);backdrop-filter:blur(4px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;";

    function render() {
      var picked = bills.filter(function (b) { return Boolean(selectedIds[String(b.id)]); });
      var expSum = 0;
      var incSum = 0;
      picked.forEach(function (b) {
        if (b.type === "income") incSum += Number(b.amount) || 0;
        else expSum += Number(b.amount) || 0;
      });
      expSum = Math.round(expSum * 100) / 100;
      incSum = Math.round(incSum * 100) / 100;

      var charOptions = chars.map(function (c) {
        var sel = c.idStr === targetCharIdStr ? " selected" : "";
        return '<option value="' + escHtml(c.idStr) + '"' + sel + '>' + escHtml(c.name) + (taChar && c.idStr === String(taChar.id) ? "（账本主人）" : "") + "</option>";
      }).join("");

      var rowsHtml = bills.map(function (b) {
        var checked = Boolean(selectedIds[String(b.id)]);
        var isInc = b.type === "income";
        return (
          '<label data-bill-id="' + escHtml(String(b.id)) + '" style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;cursor:pointer;' +
          'background:' + (checked ? "#FFF8F0" : "#FFFFFF") + ';border:1px solid ' + (checked ? "#D6724B" : "#EFE8E0") + ';transition:all 0.15s;">' +
            '<input type="checkbox" ' + (checked ? "checked" : "") + ' style="margin-top:3px;accent-color:#D6724B;width:15px;height:15px;flex-shrink:0;"/>' +
            '<div style="flex:1;min-width:0;">' +
              '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
                '<span style="font-size:13px;font-weight:600;color:#463B32;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(b.category || "日常账目") + "</span>" +
                '<span style="font-size:13px;font-weight:700;flex-shrink:0;color:' + (isInc ? "#3D7A5A" : "#C85A32") + ';">' + (isInc ? "+¥" : "-¥") + escHtml(b.amount) + "</span>" +
              "</div>" +
              '<div style="font-size:11px;color:#9A8B7C;margin-top:2px;">' + escHtml(b.date || "近日") + (b.note ? " · " + escHtml(b.note) : "") + "</div>" +
            "</div>" +
          "</label>"
        );
      }).join("");

      mask.innerHTML =
        '<div style="width:100%;max-width:420px;max-height:84vh;background:#FCF8F2;border-radius:22px;border:1px solid #E5D7C6;box-shadow:0 20px 50px rgba(0,0,0,0.28);display:flex;flex-direction:column;overflow:hidden;">' +
          '<div style="padding:14px 16px;background:#F6EDE2;border-bottom:1px solid #E8DBC9;display:flex;justify-content:space-between;align-items:center;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8C5338" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/></svg>' +
              '<span style="font-size:14px;font-weight:700;color:#463B32;">选账转发至传讯（' + escHtml(ownerName) + '）</span>' +
            "</div>" +
            '<button type="button" id="cbf-close" style="border:none;background:none;font-size:18px;color:#8E7D6D;cursor:pointer;padding:2px 6px;">×</button>' +
          "</div>" +
          '<div style="padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed #E8DBC9;font-size:11.5px;color:#7B6A5A;">' +
            '<span>已选 <strong style="color:#C85A32;">' + picked.length + "</strong> / " + Math.min(bills.length, MAX_SELECT) + " 笔（支 ¥" + expSum + " · 收 ¥" + incSum + "）</span>" +
            '<button type="button" id="cbf-toggle-all" style="border:1px solid #DECBB6;background:#FFF;color:#6E5743;border-radius:8px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;">' + (picked.length > 0 ? "清空已选" : "选前5笔") + "</button>" +
          "</div>" +
          '<div id="cbf-list" style="flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-height:140px;">' + rowsHtml + "</div>" +
          '<div style="padding:12px 14px 15px;background:#F7EFE4;border-top:1px solid #E8DBC9;display:flex;flex-direction:column;gap:9px;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span style="font-size:12px;color:#6E5743;font-weight:600;flex-shrink:0;">转发给</span>' +
              '<select id="cbf-target-char" style="flex:1;min-width:0;padding:7px 10px;border-radius:10px;border:1px solid #DECBB6;background:#FFF;color:#463B32;font-size:12.5px;font-weight:600;">' + charOptions + "</select>" +
            "</div>" +
            '<input id="cbf-note" type="text" maxlength="140" value="' + escHtml(forwardNote) + '" placeholder="附言（可选，如：这笔花销是怎么回事？）" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #DECBB6;background:#FFF;color:#463B32;font-size:12.5px;"/>' +
            '<button type="button" id="cbf-send" ' + (picked.length === 0 ? "disabled" : "") + ' style="width:100%;border:none;border-radius:12px;padding:11px;background:' + (picked.length > 0 ? "#C85A32" : "#D4C6B8") + ';color:#FFF;font-size:13px;font-weight:700;cursor:' + (picked.length > 0 ? "pointer" : "not-allowed") + ';">' +
              (picked.length > 0 ? ("生成手账卡片并转发（" + picked.length + " 笔）") : "请先勾选至少 1 笔账单") +
            "</button>" +
          "</div>" +
        "</div>";

      mask.querySelector("#cbf-close").onclick = function () { mask.remove(); };
      mask.querySelector("#cbf-toggle-all").onclick = function () {
        if (picked.length > 0) {
          selectedIds = {};
        } else {
          bills.slice(0, Math.min(5, MAX_SELECT)).forEach(function (b) { selectedIds[String(b.id)] = true; });
        }
        render();
      };
      var selEl = mask.querySelector("#cbf-target-char");
      if (selEl) selEl.onchange = function (e) { targetCharIdStr = e.target.value; };
      var noteEl = mask.querySelector("#cbf-note");
      if (noteEl) noteEl.oninput = function (e) { forwardNote = e.target.value; };

      mask.querySelectorAll("[data-bill-id]").forEach(function (lbl) {
        lbl.onclick = function (ev) {
          ev.preventDefault();
          var bid = lbl.getAttribute("data-bill-id");
          if (selectedIds[bid]) {
            delete selectedIds[bid];
          } else {
            if (Object.keys(selectedIds).length >= MAX_SELECT) {
              flashToast("单张对账卡片最多选择 " + MAX_SELECT + " 笔账单");
              return;
            }
            selectedIds[bid] = true;
          }
          render();
        };
      });

      var sendBtn = mask.querySelector("#cbf-send");
      if (sendBtn && picked.length > 0) {
        sendBtn.onclick = async function () {
          var targetChar = chars.find(function (c) { return c.idStr === targetCharIdStr; });
          if (!targetChar) {
            flashToast("未找到可转发的传讯名士");
            return;
          }
          // 若该名士同时有主线与平行支线，弹出极简时间线选择器供自由选择
          var timelineOpt = { storageId: targetChar.rawId, branchId: "main", isBranch: false, timelineLabel: "主线" };
          if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
            var pickedTl = await global.ChatBranchTimelineEngine.pickTimelineForChar({
              rawId: targetChar.rawId,
              id: targetChar.rawId,
              name: targetChar.name
            });
            if (!pickedTl) return; // 用户取消时间线选择
            timelineOpt = pickedTl;
          }

          sendBtn.disabled = true;
          sendBtn.textContent = "正在派发手账卡片...";
          try {
            var cardMsg = buildBillForwardCardMessage({
              ownerName: ownerName,
              bills: picked,
              forwardNote: forwardNote
            });
            var res = await sendBillForwardCardToCharacter(targetChar, cardMsg, timelineOpt);
            mask.remove();
            flashToast("已转发至「" + targetChar.name + "」的" + (res.timelineLabel || "主线"));
            if (typeof o.onSent === "function") o.onSent(res);
          } catch (err) {
            sendBtn.disabled = false;
            sendBtn.textContent = "生成手账卡片并转发（" + picked.length + " 笔）";
            flashToast("转发失败：" + ((err && err.message) || err));
          }
        };
      }
    }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    global.document.body.appendChild(mask);
    render();
  }

  // ==================== 5. 传讯手账对账卡片气泡 + 完整明细弹窗 ====================

  function openBillDetailModal(content) {
    if (!global.document || !global.document.body || !content) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var items = Array.isArray(content.items) ? content.items : [];
    var rows = items.map(function (it) {
      var isInc = it.type === "income";
      return (
        '<div style="padding:9px 10px;border-bottom:1px dashed #E8DBC9;">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
            '<span style="font-size:13px;font-weight:600;color:#463B32;">' + escHtml(it.category) + "</span>" +
            '<span style="font-size:13px;font-weight:700;color:' + (isInc ? "#3D7A5A" : "#C85A32") + ';">' + (isInc ? "+¥" : "-¥") + escHtml(it.amount) + "</span>" +
          "</div>" +
          '<div style="font-size:11px;color:#8F7E6E;margin-top:2px;">' + escHtml(it.date || "近日") + (it.note ? " · " + escHtml(it.note) : "") + "</div>" +
        "</div>"
      );
    }).join("");

    var mask = global.document.createElement("div");
    mask.id = DETAIL_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100180;background:rgba(28,22,18,0.58);backdrop-filter:blur(4px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";
    mask.innerHTML =
      '<div style="width:100%;max-width:380px;max-height:78vh;background:#FCF8F2;border-radius:18px;border:1px solid #E5D7C6;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 18px 46px rgba(0,0,0,0.3);">' +
        '<div style="padding:12px 15px;background:#F4E9DC;border-bottom:1px solid #E5D7C6;display:flex;justify-content:space-between;align-items:center;">' +
          '<span style="font-size:13.5px;font-weight:700;color:#463B32;">' + escHtml(content.title || "情侣账单明细") + "</span>" +
          '<button type="button" id="cbd-close" style="border:none;background:none;font-size:18px;color:#8E7D6D;cursor:pointer;">×</button>' +
        "</div>" +
        '<div style="flex:1;overflow-y:auto;padding:8px 14px;">' + rows + "</div>" +
        '<div style="padding:10px 15px;background:#F7EFE4;border-top:1px solid #E5D7C6;display:flex;justify-content:space-between;font-size:12px;font-weight:700;">' +
          '<span style="color:#C85A32;">合计支出 ¥' + escHtml(content.totalExpense || 0) + "</span>" +
          '<span style="color:#3D7A5A;">合计收入 ¥' + escHtml(content.totalIncome || 0) + "</span>" +
        "</div>" +
      "</div>";
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    mask.querySelector("#cbd-close").onclick = function () { mask.remove(); };
    global.document.body.appendChild(mask);
  }

  var CoupleBillForwardCardBubble = function (props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var msg = props && props.msg;
    var c = (msg && msg.content) || {};
    var items = Array.isArray(c.items) ? c.items : [];
    var previewItems = items.slice(0, 4);

    return h("div", {
      onClick: function () { openBillDetailModal(c); },
      style: {
        width: "248px",
        maxWidth: "74vw",
        background: "#FCF8F2",
        borderRadius: "14px",
        border: "1px solid #E4D4C0",
        boxShadow: "0 4px 16px rgba(70,59,50,0.08)",
        overflow: "hidden",
        color: "#463B32",
        cursor: "pointer"
      }
    },
      h("div", {
        style: {
          padding: "9px 12px",
          background: "#F4E9DC",
          borderBottom: "1px dashed #DFCBB4",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px"
        }
      },
        h("div", { style: { display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } },
          h("svg", {
            width: 15, height: 15, viewBox: "0 0 24 24", fill: "none",
            stroke: "#9A5B3E", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round",
            style: { flexShrink: 0 }
          },
            h("path", { d: "M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z" }),
            h("path", { d: "M9 8.5h6M9 12h6M9 15.5h3.5" })
          ),
          h("span", { style: { fontSize: "12px", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.title || "情侣账单摘录")
        ),
        h("span", { style: { fontSize: "10px", color: "#9A826E", whiteSpace: "nowrap", flexShrink: 0 } }, "共同记账")
      ),
      h("div", { style: { padding: "9px 12px", display: "flex", flexDirection: "column", gap: "6px" } },
        c.dateRange ? h("div", { style: { fontSize: "10.5px", color: "#9A826E" } }, "日期：" + c.dateRange) : null,
        previewItems.map(function (it, idx) {
          var isInc = it.type === "income";
          return h("div", {
            key: idx,
            style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px", fontSize: "11.5px", borderBottom: idx < previewItems.length - 1 ? "1px solid rgba(224,210,192,0.5)" : "none", paddingBottom: idx < previewItems.length - 1 ? "5px" : "0" }
          },
            h("div", { style: { minWidth: 0 } },
              h("div", { style: { fontWeight: 600, color: "#463B32", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, it.category),
              it.note ? h("div", { style: { fontSize: "10px", color: "#9A826E", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, it.note) : null
            ),
            h("span", { style: { fontWeight: 700, flexShrink: 0, color: isInc ? "#3D7A5A" : "#C85A32" } }, (isInc ? "+¥" : "-¥") + it.amount)
          );
        }),
        items.length > 4 ? h("div", { style: { fontSize: "10.5px", color: "#9A5B3E", textAlign: "center", paddingTop: "2px" } }, "点击查看全部 " + items.length + " 笔明细") : null,
        h("div", {
          style: {
            marginTop: "3px",
            paddingTop: "7px",
            borderTop: "1px dashed #DFCBB4",
            display: "flex",
            justifyContent: "space-between",
            fontSize: "11px",
            fontWeight: 700
          }
        },
          h("span", { style: { color: "#C85A32" } }, "支出 ¥" + (c.totalExpense || 0)),
          h("span", { style: { color: "#3D7A5A" } }, "收入 ¥" + (c.totalIncome || 0))
        )
      )
    );
  };

  return {
    version: "1.0.0",
    getSortOrder: getSortOrder,
    setSortOrder: setSortOrder,
    sortBillsByDate: sortBillsByDate,
    buildBillForwardCardMessage: buildBillForwardCardMessage,
    sendBillForwardCardToCharacter: sendBillForwardCardToCharacter,
    openBillForwardModal: openBillForwardModal,
    formatCoupleBillForwardCardForLLM: formatCoupleBillForwardCardForLLM,
    CoupleBillForwardCardBubble: CoupleBillForwardCardBubble
  };
});

