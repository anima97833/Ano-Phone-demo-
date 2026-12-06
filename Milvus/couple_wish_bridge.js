/**
 * Milvus/couple_wish_bridge.js
 * 情侣空间「愿望清单」独立数据读取 + 日期排序 + 单/多选心愿信笺传讯双向联动引擎（支持主线/支线自由选择）
 * - loadLatestWishForWidget: 纯只读扫描既有 t9_wishlist_<charId>，精准返回最新 1 条心愿（优先未实现）
 * - getWishlistContextForChat: 传讯单聊自动注入近期愿望记忆（至多 5 条未实现 + 2 条已实现，严格隔离群聊）
 * - getWishSortOrder / setWishSortOrder / sortWishesByDate: 愿望清单日期双向稳定排序
 * - sendWishCardToChat: 支持单条与多选合集心愿静默写入主线或平行支线（保留原始数字/字符串 rawId 防吞消息）
 * - openWishForwardModal: 独立多选转发工作台弹窗（支持选 1~10 条、附言、切换名士与主线/支线自由分流）
 * - window.CoupleWishChatCard: 传讯内古风心愿信笺卡片（单条/合集双形态，点击 Portal 展卷）
 * - window.formatCoupleWishCardForLLM: 严格返回标准 { role, content } Message 对象
 * - 全程零 Emoji（手绘细线矢量 SVG），零数据库升级
 */
(function (global) {
  "use strict";

  var SORT_PREF_KEY = "milvus_t9_wish_sort_v1";
  var FORWARD_MODAL_ID = "milvus-couple-wish-forward-modal";
  var TOAST_ID = "milvus-couple-wish-forward-toast";
  var MAX_BATCH_SELECT = 10;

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

  function formatLocalDateYmd(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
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
        "z-index:100230;background:rgba(44,35,28,0.95);color:#FBF5E8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.3);border:1px solid rgba(214,162,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2500);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2850);
    } catch (_) {}
  }

  function WishSvg(h, name, { size = 16, color = "currentColor", strokeWidth = 1.75 } = {}) {
    const common = {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "block", flexShrink: 0 }
    };
    if (name === "close") {
      return h("svg", common, h("path", { d: "M6 6l12 12M18 6L6 18" }));
    }
    if (name === "check") {
      return h("svg", common, h("path", { d: "M5 12.5l4.5 4.5L19 7.5" }));
    }
    if (name === "chevron") {
      return h("svg", common, h("path", { d: "M9 6l6 6-6 6" }));
    }
    // 默认：古风星愿星芒
    return h("svg", common,
      h("path", { d: "M12 3.2l2.4 5.1 5.6.8-4.1 3.9 1 5.6L12 15.9 7.1 18.6l1-5.6-4.1-3.9 5.6-.8z" })
    );
  }

  // ==========================================
  // 0. 愿望清单日期双向稳定排序
  // ==========================================
  function getWishSortOrder() {
    try {
      var v = global.localStorage && global.localStorage.getItem(SORT_PREF_KEY);
      return v === "asc" ? "asc" : "desc";
    } catch (_) {
      return "desc";
    }
  }

  function setWishSortOrder(order) {
    var next = order === "asc" ? "asc" : "desc";
    try {
      if (global.localStorage) global.localStorage.setItem(SORT_PREF_KEY, next);
    } catch (_) {}
    return next;
  }

  function parseWishDateTs(w) {
    if (!w || typeof w !== "object") return 0;
    var raw = String(w.date || w.createdAt || "").trim();
    if (raw) {
      if (/^\d{13}$/.test(raw)) return Number(raw);
      var mFull = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (mFull) return new Date(Number(mFull[1]), Number(mFull[2]) - 1, Number(mFull[3])).getTime();
      var mShort = raw.match(/^(\d{1,2})[-/.](\d{1,2})$/);
      if (mShort) return new Date(new Date().getFullYear(), Number(mShort[1]) - 1, Number(mShort[2])).getTime();
      var parsed = Date.parse(raw);
      if (isFinite(parsed)) return parsed;
    }
    var idMatch = String(w.id || "").match(/(\d{13})/);
    if (idMatch) return Number(idMatch[1]);
    var numId = Number(w.id);
    if (isFinite(numId) && numId > 1000000000000) return numId;
    return 0;
  }

  function extractWishSeqTs(w) {
    if (!w) return 0;
    var idMatch = String(w.id || "").match(/(\d{13})/);
    if (idMatch) return Number(idMatch[1]);
    var numId = Number(w.id);
    return isFinite(numId) ? numId : 0;
  }

  function sortWishesByDate(wishes, order) {
    if (!Array.isArray(wishes) || wishes.length <= 1) return Array.isArray(wishes) ? wishes.slice() : [];
    var dir = order === "asc" ? 1 : -1;
    return wishes
      .map(function (w, idx) {
        return { w: w, idx: idx, dateTs: parseWishDateTs(w), seqTs: extractWishSeqTs(w) };
      })
      .sort(function (a, b) {
        if (a.dateTs !== b.dateTs) return (a.dateTs - b.dateTs) * dir;
        if (a.seqTs !== b.seqTs) return (a.seqTs - b.seqTs) * dir;
        return a.idx - b.idx;
      })
      .map(function (x) { return x.w; });
  }

  function resolveActiveWishCharId() {
    try {
      if (typeof global.localStorage !== "undefined") {
        const direct = global.localStorage.getItem("t9_current_ta_id") || global.localStorage.getItem("couple_active_char_id");
        if (direct) return String(direct);
        for (let i = 0; i < global.localStorage.length; i++) {
          const k = global.localStorage.key(i);
          if (k && k.startsWith("t9_wishlist_")) {
            const raw = global.localStorage.getItem(k);
            if (raw && raw.length > 10) return k.slice("t9_wishlist_".length);
          }
        }
      }
    } catch (e) {}
    return "";
  }

  function readRawWishlist(charId) {
    const cid = String(charId || "");
    if (!cid || typeof global.localStorage === "undefined") return [];
    try {
      const raw = global.localStorage.getItem(`t9_wishlist_${cid}`);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((w) => w && w.title) : [];
    } catch (e) {
      return [];
    }
  }

  // ==========================================
  // 1. 小组件只读：获取最新 1 条心愿（优先未实现）
  // ==========================================
  function loadLatestWishForWidget({ charId = "", creatorFilter = "all" } = {}) {
    const cid = String(charId || "") || resolveActiveWishCharId();
    const list = readRawWishlist(cid);
    const filtered = list.filter((w) => {
      if (creatorFilter === "user") return w.creator === "user";
      if (creatorFilter === "ta") return w.creator === "ta";
      return true;
    });
    const pending = filtered.filter((w) => !w.done);
    const latest = pending[0] || filtered[0] || null;
    return {
      charId: cid,
      wish: latest,
      totalCount: filtered.length,
      pendingCount: pending.length
    };
  }

  // ==========================================
  // 2. 传讯隐式记忆联动：生成紧凑的愿望清单上下文（严格隔离群聊）
  // ==========================================
  function getWishlistContextForChat(chatData) {
    if (!chatData || !chatData.id) return "";
    const cid = String(chatData.id);
    if (cid.startsWith("group_chat") || chatData.type === "group" || chatData.isGroup) return "";

    const list = readRawWishlist(cid);
    if (!list.length) return "";

    const pending = list.filter((w) => !w.done).slice(0, 5);
    const done = list.filter((w) => w.done).slice(0, 2);
    if (!pending.length && !done.length) return "";

    const lines = [];
    if (pending.length) {
      lines.push("未实现心愿：" + pending.map((w) => `[${w.creator === "user" ? "对方许愿" : "你许愿"}]${String(w.title).slice(0, 28)}`).join("；"));
    }
    if (done.length) {
      lines.push("已实现心愿：" + done.map((w) => String(w.title).slice(0, 24)).join("；"));
    }
    const body = lines.join("\n").slice(0, 240);
    return `\n【情侣空间·愿望清单记忆（可在闲聊或应景时自然提及，切勿生硬背诵）】\n${body}\n`;
  }

  // ==========================================
  // 3. 传讯显式卡片联动：单条/多条心愿静默发送（支持主线/支线自由选择）
  // ==========================================
  async function sendWishCardToChat({ targetChar, wish, wishes, note = "", timelineOpt = null, skipTimelinePicker = false, ownerName = "" } = {}) {
    const wishList = Array.isArray(wishes) && wishes.length > 0
      ? wishes.filter((w) => w && w.title).slice(0, MAX_BATCH_SELECT)
      : (wish && wish.title ? [wish] : []);

    if (!targetChar || (targetChar.id === undefined && targetChar.rawId === undefined) || wishList.length === 0) {
      return { ok: false, error: "MISSING_ARGS" };
    }

    const rawBaseId = targetChar.rawId !== undefined && targetChar.rawId !== null
      ? targetChar.rawId
      : targetChar.id;

    // 若未传入 timelineOpt 且未跳过选择器，自动检测是否拥有平行支线供用户自由选择
    let resolvedTl = timelineOpt;
    if (!resolvedTl && !skipTimelinePicker && global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
      const picked = await global.ChatBranchTimelineEngine.pickTimelineForChar({
        rawId: rawBaseId,
        id: rawBaseId,
        name: targetChar.name || "名士"
      });
      if (!picked) {
        return { ok: false, cancelled: true };
      }
      resolvedTl = picked;
    }

    const isBranch = Boolean(resolvedTl && resolvedTl.isBranch && resolvedTl.branchId);
    const targetStorageId = isBranch
      ? String(resolvedTl.storageId || (String(rawBaseId) + "__branch_" + resolvedTl.branchId))
      : rawBaseId;

    const now = Date.now();
    const timeStr = nowTimeStr(now);
    const cleanNote = String(note || "").trim().slice(0, 140);
    const ownerLabel = String(ownerName || targetChar.name || "TA").trim();
    const isBatch = wishList.length > 1;

    let msg;
    let previewText;
    if (isBatch) {
      const normalizedWishes = wishList.map((w) => ({
        wishId: String(w.id || now),
        title: String(w.title || "").trim().slice(0, 60),
        category: String(w.category || "心之所向").trim().slice(0, 20),
        creator: w.creator === "ta" ? "ta" : "user",
        creatorLabel: w.creator === "ta" ? `${ownerLabel}许愿` : "我许愿",
        done: Boolean(w.done),
        date: String(w.date || formatLocalDateYmd(now))
      }));
      const pendingCount = normalizedWishes.filter((x) => !x.done).length;
      const doneCount = normalizedWishes.length - pendingCount;
      const batchTitle = `心愿信笺合集（${normalizedWishes.length}条）`;
      previewText = `[心愿信笺] ${batchTitle}`;
      msg = {
        id: "cw_batch_" + now + "_" + Math.random().toString(36).slice(2, 5),
        type: "couple_wish_card",
        isMe: true,
        sender: "user",
        timestamp: now,
        time: timeStr,
        text: previewText,
        content: {
          isBatch: true,
          ownerName: ownerLabel,
          title: batchTitle,
          count: normalizedWishes.length,
          pendingCount: pendingCount,
          doneCount: doneCount,
          wishes: normalizedWishes,
          note: cleanNote
        }
      };
    } else {
      const single = wishList[0];
      const title = String(single.title || "").trim();
      previewText = `[心愿信笺] ${title}`;
      msg = {
        id: "cw_single_" + now + "_" + Math.random().toString(36).slice(2, 5),
        type: "couple_wish_card",
        isMe: true,
        sender: "user",
        timestamp: now,
        time: timeStr,
        text: previewText,
        content: {
          isBatch: false,
          wishId: String(single.id || now),
          title,
          category: String(single.category || "心之所向").trim(),
          creator: single.creator === "ta" ? "ta" : "user",
          creatorLabel: single.creator === "ta" ? `${ownerLabel}许下的心愿` : "我许下的心愿",
          done: Boolean(single.done),
          date: String(single.date || formatLocalDateYmd(now)),
          note: cleanNote
        }
      };
    }

    const msgsToSave = [msg];
    if (cleanNote) {
      msgsToSave.push({
        id: "cw_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        timestamp: now + 1,
        time: timeStr,
        text: cleanNote
      });
    }

    let saved = false;
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
        for (let i = 0; i < msgsToSave.length; i++) {
          await global.chatHistoryStore.saveMessage(targetStorageId, msgsToSave[i]);
        }
        saved = true;
      } else if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessages === "function") {
        const prevRes = typeof global.chatHistoryStore.getMessages === "function"
          ? await global.chatHistoryStore.getMessages(targetStorageId, 1, 500)
          : null;
        const prevArr = (prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : [];
        await global.chatHistoryStore.saveMessages(targetStorageId, prevArr.concat(msgsToSave));
        saved = true;
      }
    } catch (e) {}

    const finalPreview = cleanNote || previewText;
    if (isBranch) {
      try {
        if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
          await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, resolvedTl.branchId, finalPreview, now);
        }
      } catch (_) {}
    } else {
      if (typeof global.localStorage !== "undefined") {
        try {
          const key = "t8_chat_history_" + targetStorageId;
          const rawHist = global.localStorage.getItem(key);
          if (rawHist || !saved) {
            const arr = safeJsonParse(rawHist || "[]", []);
            if (Array.isArray(arr)) {
              for (let j = 0; j < msgsToSave.length; j++) arr.push(msgsToSave[j]);
              global.localStorage.setItem(key, JSON.stringify(arr));
              saved = true;
            }
          }
        } catch (e) {}
        try {
          const listRaw = global.localStorage.getItem("t8_chat_list");
          if (listRaw) {
            const list = safeJsonParse(listRaw, null);
            if (Array.isArray(list)) {
              const nextList = list.map((c) =>
                c && String(c.id) === String(rawBaseId)
                  ? Object.assign({}, c, { lastMessage: finalPreview, lastTime: timeStr, time: timeStr, updatedAt: now })
                  : c
              );
              global.localStorage.setItem("t8_chat_list", JSON.stringify(nextList));
            }
          }
        } catch (_) {}
      }

      try {
        if (global.chatCharacterStore && typeof global.chatCharacterStore.get === "function" && typeof global.chatCharacterStore.save === "function") {
          const cur = await global.chatCharacterStore.get(rawBaseId);
          if (cur) {
            await global.chatCharacterStore.save({ ...cur, lastMessage: finalPreview, lastTime: timeStr, time: timeStr, updatedAt: now });
          }
        } else if (targetChar.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          targetChar.rawObj.lastMessage = finalPreview;
          targetChar.rawObj.lastTime = timeStr;
          targetChar.rawObj.time = timeStr;
          targetChar.rawObj.updatedAt = now;
          await global.chatCharacterStore.save(targetChar.rawObj);
        }
      } catch (e) {}
    }

    try {
      if (typeof global.dispatchEvent === "function") {
        global.dispatchEvent(new CustomEvent("t8_chat_history_updated", { detail: { charId: String(targetStorageId), msg } }));
        global.dispatchEvent(new CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch } }));
      }
    } catch (e) {}

    return {
      ok: saved,
      msg,
      isBranch,
      storageId: targetStorageId,
      timelineLabel: (resolvedTl && resolvedTl.timelineLabel) || "主线",
      targetName: targetChar.name || "名士"
    };
  }

  // ==========================================
  // 4. 独立多选心愿转发工作台弹窗（支持主线/支线自由选择）
  // ==========================================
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

  async function openWishForwardModal(opts) {
    if (!global.document || !global.document.body) return;
    var o = opts || {};
    var taChar = o.taCharacter || null;
    var ownerName = (taChar && taChar.name) || o.ownerName || "TA";
    var sortOrder = o.sortOrder || getWishSortOrder();
    var wishes = sortWishesByDate(Array.isArray(o.wishes) ? o.wishes : [], sortOrder);
    if (wishes.length === 0) {
      flashToast("暂无可转发的心愿记录");
      return;
    }

    var old = global.document.getElementById(FORWARD_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var chars = await loadTargetCharacters(taChar);
    var selectedIds = {};
    var targetCharIdStr = taChar && taChar.id !== undefined ? String(taChar.id) : (chars[0] ? chars[0].idStr : "");
    var forwardNote = "";

    var mask = global.document.createElement("div");
    mask.id = FORWARD_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100170;background:rgba(34,26,20,0.56);backdrop-filter:blur(4px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;";

    function render() {
      var picked = wishes.filter(function (w) { return Boolean(selectedIds[String(w.id)]); });
      var charOptions = chars.map(function (c) {
        var sel = c.idStr === targetCharIdStr ? " selected" : "";
        return '<option value="' + escHtml(c.idStr) + '"' + sel + '>' + escHtml(c.name) + (taChar && c.idStr === String(taChar.id) ? "（当前伴侣）" : "") + "</option>";
      }).join("");

      var rowsHtml = wishes.map(function (w) {
        var checked = Boolean(selectedIds[String(w.id)]);
        var isTa = w.creator === "ta";
        return (
          '<label data-wish-id="' + escHtml(String(w.id)) + '" style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;cursor:pointer;' +
          'background:' + (checked ? "#FFF8F0" : "#FFFFFF") + ';border:1px solid ' + (checked ? "#C96A42" : "#EFE6DB") + ';transition:all 0.15s;">' +
            '<input type="checkbox" ' + (checked ? "checked" : "") + ' style="margin-top:3px;accent-color:#C96A42;width:15px;height:15px;flex-shrink:0;"/>' +
            '<div style="flex:1;min-width:0;">' +
              '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
                '<span style="font-size:13px;font-weight:700;color:#3E342B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(w.title) + "</span>" +
                '<span style="font-size:10.5px;font-weight:700;flex-shrink:0;color:' + (w.done ? "#4E7D5B" : "#C96A42") + ';">' + (w.done ? "已兑现" : "待兑现") + "</span>" +
              "</div>" +
              '<div style="font-size:11px;color:#8E7D6D;margin-top:2px;">' +
                (isTa ? escHtml(ownerName) + "许愿" : "我许愿") + " · " + escHtml(w.category || "心之所向") +
                (w.date ? " · " + escHtml(w.date) : "") +
              "</div>" +
            "</div>" +
          "</label>"
        );
      }).join("");

      mask.innerHTML =
        '<div style="width:100%;max-width:420px;max-height:84vh;background:#FAF6EE;border-radius:22px;border:1px solid #E5D4BE;box-shadow:0 20px 50px rgba(0,0,0,0.28);display:flex;flex-direction:column;overflow:hidden;">' +
          '<div style="padding:14px 16px;background:#F4E9DC;border-bottom:1px solid #E6D6C3;display:flex;justify-content:space-between;align-items:center;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B85D3B" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2l2.4 5.1 5.6.8-4.1 3.9 1 5.6L12 15.9 7.1 18.6l1-5.6-4.1-3.9 5.6-.8z"/></svg>' +
              '<span style="font-size:14px;font-weight:700;color:#3E342B;">选愿转发至传讯（' + escHtml(ownerName) + '）</span>' +
            "</div>" +
            '<button type="button" id="cwf-close" style="border:none;background:none;font-size:18px;color:#8E7D6D;cursor:pointer;padding:2px 6px;">×</button>' +
          "</div>" +
          '<div style="padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed #E6D6C3;font-size:11.5px;color:#7B6A5A;">' +
            '<span>已选 <strong style="color:#C96A42;">' + picked.length + "</strong> / " + Math.min(wishes.length, MAX_BATCH_SELECT) + " 条心愿</span>" +
            '<button type="button" id="cwf-toggle-all" style="border:1px solid #DECBB6;background:#FFF;color:#6E5743;border-radius:8px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;">' + (picked.length > 0 ? "清空已选" : "选前5条") + "</button>" +
          "</div>" +
          '<div style="flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-height:140px;">' + rowsHtml + "</div>" +
          '<div style="padding:12px 14px 15px;background:#F4E9DC;border-top:1px solid #E6D6C3;display:flex;flex-direction:column;gap:9px;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span style="font-size:12px;color:#6E5743;font-weight:600;flex-shrink:0;">转发给</span>' +
              '<select id="cwf-target-char" style="flex:1;min-width:0;padding:7px 10px;border-radius:10px;border:1px solid #DECBB6;background:#FFF;color:#3E342B;font-size:12.5px;font-weight:600;">' + charOptions + "</select>" +
            "</div>" +
            '<input id="cwf-note" type="text" maxlength="140" value="' + escHtml(forwardNote) + '" placeholder="附言（可选，如：这几条我们什么时候一起兑现？）" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #DECBB6;background:#FFF;color:#3E342B;font-size:12.5px;"/>' +
            '<button type="button" id="cwf-send" ' + (picked.length === 0 ? "disabled" : "") + ' style="width:100%;border:none;border-radius:12px;padding:11px;background:' + (picked.length > 0 ? "#C96A42" : "#D4C6B8") + ';color:#FFF;font-size:13px;font-weight:700;cursor:' + (picked.length > 0 ? "pointer" : "not-allowed") + ';">' +
              (picked.length > 0 ? ("生成心愿信笺并转发（" + picked.length + " 条）") : "请先勾选至少 1 条心愿") +
            "</button>" +
          "</div>" +
        "</div>";

      mask.querySelector("#cwf-close").onclick = function () { mask.remove(); };
      mask.querySelector("#cwf-toggle-all").onclick = function () {
        if (picked.length > 0) {
          selectedIds = {};
        } else {
          wishes.slice(0, Math.min(5, MAX_BATCH_SELECT)).forEach(function (w) { selectedIds[String(w.id)] = true; });
        }
        render();
      };
      var selEl = mask.querySelector("#cwf-target-char");
      if (selEl) selEl.onchange = function (e) { targetCharIdStr = e.target.value; };
      var noteEl = mask.querySelector("#cwf-note");
      if (noteEl) noteEl.oninput = function (e) { forwardNote = e.target.value; };

      mask.querySelectorAll("[data-wish-id]").forEach(function (lbl) {
        lbl.onclick = function (ev) {
          ev.preventDefault();
          var wid = lbl.getAttribute("data-wish-id");
          if (selectedIds[wid]) {
            delete selectedIds[wid];
          } else {
            if (Object.keys(selectedIds).length >= MAX_BATCH_SELECT) {
              flashToast("单张心愿信笺最多选择 " + MAX_BATCH_SELECT + " 条心愿");
              return;
            }
            selectedIds[wid] = true;
          }
          render();
        };
      });

      var sendBtn = mask.querySelector("#cwf-send");
      if (sendBtn && picked.length > 0) {
        sendBtn.onclick = async function () {
          var targetChar = chars.find(function (c) { return c.idStr === targetCharIdStr; });
          if (!targetChar) {
            flashToast("未找到可转发的传讯名士");
            return;
          }
          sendBtn.disabled = true;
          sendBtn.textContent = "正在派发心愿信笺...";
          try {
            var res = await sendWishCardToChat({
              targetChar: targetChar,
              wishes: picked,
              note: forwardNote,
              ownerName: ownerName
            });
            if (res && res.cancelled) {
              sendBtn.disabled = false;
              sendBtn.textContent = "生成心愿信笺并转发（" + picked.length + " 条）";
              return;
            }
            if (!res || !res.ok) {
              throw new Error((res && res.error) || "保存失败");
            }
            mask.remove();
            flashToast("已转发至「" + targetChar.name + "」的" + (res.timelineLabel || "主线"));
            if (typeof o.onSent === "function") o.onSent(res);
          } catch (err) {
            sendBtn.disabled = false;
            sendBtn.textContent = "生成心愿信笺并转发（" + picked.length + " 条）";
            flashToast("转发失败：" + ((err && err.message) || err));
          }
        };
      }
    }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    global.document.body.appendChild(mask);
    render();
  }

  // ==========================================
  // 5. 触发 AI 回复时的卡片语义序列化（严格返回标准 { role, content }）
  // ==========================================
  function formatCoupleWishCardForLLM(m, chatData) {
    const c = (m && m.content) || {};
    const isGroup = String(chatData?.id || "").startsWith("group_chat") || chatData?.type === "group";
    const prefix = isGroup ? "[我]：" : "";

    if (c.isBatch && Array.isArray(c.wishes) && c.wishes.length > 0) {
      const wishLines = c.wishes.map((w, idx) =>
        `${idx + 1}. [${w.creatorLabel || (w.creator === "ta" ? "你许愿" : "我许愿")} · ${w.category || "心之所向"} · ${w.done ? "已兑现" : "待兑现"}${w.date ? " · " + w.date : ""}] ${w.title}`
      );
      const lines = [
        `${prefix}【情侣空间 · 心愿信笺合集卡片（共 ${c.wishes.length} 条）】`,
        wishLines.join("\n"),
        c.note ? `我附带的一句话：「${c.note}」` : "",
        "请结合你自身角色设定、我的身份配置、已开启的世界书、这些心愿条目以及我们近期传讯上下文，以第一人称自然回应（可商量先兑现哪条、温柔应约或打趣）。"
      ];
      return {
        role: m && m.isMe === false ? "assistant" : "user",
        content: lines.filter(Boolean).join("\n")
      };
    }

    const lines = [
      `${prefix}【情侣空间 · 心愿信笺卡片】`,
      `心愿内容：${c.title || m?.text || "一条心愿"}`,
      `许愿归属：${c.creatorLabel || (c.creator === "ta" ? "你许下的心愿" : "我许下的心愿")}`,
      `心愿分类：${c.category || "心之所向"}`,
      `当前状态：${c.done ? "已兑现" : "待兑现"}`,
      c.date ? `许愿日期：${c.date}` : "",
      c.note ? `我附带的一句话：「${c.note}」` : "",
      "请结合你自身角色设定、我的身份配置、已开启的世界书、这条心愿信笺以及我们近期传讯上下文，以第一人称自然回应（可温柔应约、商量如何实现或逗趣回应）。"
    ];
    return {
      role: m && m.isMe === false ? "assistant" : "user",
      content: lines.filter(Boolean).join("\n")
    };
  }

  // ==========================================
  // 6. 传讯聊天页精致心愿信笺卡片（单条 / 合集双形态，点击 Portal 展卷）
  // ==========================================
  function CoupleWishChatCard({ msg }) {
    const React = global.React;
    if (!React) return null;
    const h = React.createElement;
    const { useState } = React;

    const c = (msg && msg.content) || {};
    const [open, setOpen] = useState(false);
    const isBatch = Boolean(c.isBatch && Array.isArray(c.wishes) && c.wishes.length > 0);
    const title = String(c.title || msg?.text || "心愿信笺").replace(/^\[心愿信笺\]\s*/, "");

    const modalNode = open
      ? h(
          "div",
          {
            onClick: (e) => { if (e.target === e.currentTarget) setOpen(false); },
            style: {
              position: "fixed",
              inset: 0,
              zIndex: 99995,
              background: "rgba(38, 30, 22, 0.46)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "18px",
              fontFamily: "'Noto Serif SC', 'Songti SC', serif"
            }
          },
          h(
            "div",
            {
              onClick: (e) => e.stopPropagation(),
              style: {
                width: "100%",
                maxWidth: "350px",
                maxHeight: "78vh",
                background: "#FAF6EE",
                border: "1.5px solid #D8B48A",
                borderRadius: "18px",
                padding: "16px",
                boxShadow: "0 16px 40px rgba(38, 30, 22, 0.28)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                color: "#3E342B",
                overflow: "hidden"
              }
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 } },
              h("div", { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", fontWeight: 900, color: "#B85D3B" } },
                WishSvg(h, "star", { size: 16, color: "#B85D3B" }),
                isBatch ? title : "心愿信笺"
              ),
              h("button", { type: "button", onClick: () => setOpen(false), style: { border: "none", background: "transparent", padding: "4px", cursor: "pointer" } }, WishSvg(h, "close", { size: 17, color: "#6B5A49" }))
            ),
            isBatch
              ? h(
                  "div",
                  { style: { flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px", paddingRight: "2px" } },
                  c.wishes.map((w, idx) =>
                    h(
                      "div",
                      { key: idx, style: { background: "#FFFDF8", borderRadius: "11px", border: "1px solid #EAE0CE", padding: "9px 11px" } },
                      h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" } },
                        h("span", { style: { fontSize: "13px", fontWeight: 700, color: "#3E342B" } }, w.title),
                        h("span", { style: { fontSize: "10.5px", fontWeight: 700, color: w.done ? "#4E7D5B" : "#B85D3B", flexShrink: 0 } }, w.done ? "已兑现" : "待兑现")
                      ),
                      h("div", { style: { fontSize: "11px", color: "#8C7A68", marginTop: "3px" } },
                        `${w.creatorLabel || "心愿"} · ${w.category || "心之所向"}${w.date ? " · " + w.date : ""}`
                      )
                    )
                  )
                )
              : h(
                  React.Fragment,
                  null,
                  h("div", { style: { background: "#FFFDF8", borderRadius: "12px", border: "1px solid #EAE0CE", padding: "14px 12px", textAlign: "center", fontSize: "14px", fontWeight: 700, lineHeight: 1.7, color: "#3E342B", wordBreak: "break-word" } }, title),
                  h("div", { style: { display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "#8C7A68" } },
                    h("span", null, `${c.creatorLabel || "心愿"} · ${c.category || "心之所向"}`),
                    h("span", { style: { color: c.done ? "#4E7D5B" : "#B85D3B", fontWeight: 700 } }, c.done ? "已兑现" : "待兑现")
                  ),
                  c.date && h("div", { style: { fontSize: "11px", color: "#A2927E" } }, `许愿日期：${c.date}`)
                ),
            c.note && h("div", { style: { fontSize: "12px", color: "#6E553E", background: "#F3EAE0", borderRadius: "9px", padding: "7px 10px", flexShrink: 0 } }, `附言：「${c.note}」`)
          )
        )
      : null;

    if (isBatch) {
      const previewList = c.wishes.slice(0, 4);
      return h(
        React.Fragment,
        null,
        h(
          "div",
          {
            onClick: () => setOpen(true),
            style: {
              width: "248px",
              maxWidth: "74vw",
              background: "linear-gradient(180deg, #FFFDF9 0%, #F7EFE4 100%)",
              border: "1px solid rgba(206, 152, 108, 0.5)",
              borderRadius: "14px",
              overflow: "hidden",
              boxShadow: "0 5px 16px rgba(62, 52, 43, 0.09)",
              cursor: "pointer",
              fontFamily: "'Noto Serif SC', 'Songti SC', serif",
              color: "#3E342B"
            }
          },
          h("div", { style: { padding: "9px 12px", background: "#F4E9DC", borderBottom: "1px dashed #DFCBB4", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" } },
            h("div", { style: { display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } },
              WishSvg(h, "star", { size: 15, color: "#B85D3B" }),
              h("span", { style: { fontSize: "12px", fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, title)
            ),
            h("span", { style: { fontSize: "10px", color: "#9B7B58", whiteSpace: "nowrap", flexShrink: 0 } }, "愿望清单")
          ),
          h("div", { style: { padding: "9px 12px", display: "flex", flexDirection: "column", gap: "6px" } },
            previewList.map((w, idx) =>
              h("div", { key: idx, style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px", fontSize: "11.5px", borderBottom: idx < previewList.length - 1 ? "1px solid rgba(224,210,192,0.5)" : "none", paddingBottom: idx < previewList.length - 1 ? "5px" : "0" } },
                h("span", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, w.title),
                h("span", { style: { fontSize: "10px", fontWeight: 700, color: w.done ? "#4E7D5B" : "#B85D3B", flexShrink: 0 } }, w.done ? "已兑现" : "待兑现")
              )
            ),
            c.wishes.length > 4 ? h("div", { style: { fontSize: "10.5px", color: "#B85D3B", textAlign: "center", paddingTop: "2px" } }, `点击展卷查看全部 ${c.wishes.length} 条心愿`) : null,
            h("div", { style: { marginTop: "2px", paddingTop: "6px", borderTop: "1px dashed #DFCBB4", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "10.5px", color: "#8C7A68" } },
              h("span", null, `待兑现 ${c.pendingCount || 0} 条 · 已兑现 ${c.doneCount || 0} 条`),
              WishSvg(h, "chevron", { size: 12, color: "#B85D3B" })
            )
          )
        ),
        modalNode && (global.ReactDOM && typeof global.ReactDOM.createPortal === "function" && global.document && global.document.body
          ? global.ReactDOM.createPortal(modalNode, global.document.body)
          : modalNode)
      );
    }

    return h(
      React.Fragment,
      null,
      h(
        "div",
        {
          onClick: () => setOpen(true),
          style: {
            background: "linear-gradient(135deg, #FFFDF9 0%, #F7EFE4 100%)",
            border: "1px solid rgba(206, 152, 108, 0.45)",
            borderLeft: `3.5px solid ${c.done ? "#5A8F6D" : "#C96A42"}`,
            borderRadius: "14px",
            padding: "10px 13px",
            minWidth: "196px",
            maxWidth: "268px",
            boxShadow: "0 5px 15px rgba(62, 52, 43, 0.09)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            fontFamily: "'Noto Serif SC', 'Songti SC', serif"
          }
        },
        h(
          "div",
          {
            style: {
              width: "32px",
              height: "32px",
              borderRadius: "10px",
              background: c.done ? "linear-gradient(135deg, #6EA482 0%, #4E7D5B 100%)" : "linear-gradient(135deg, #D97B54 0%, #B85230 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }
          },
          WishSvg(h, c.done ? "check" : "star", { size: 17, color: "#FFFDF7" })
        ),
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          h("div", { style: { fontSize: "13px", fontWeight: 800, color: "#3E342B", lineHeight: 1.4, wordBreak: "break-word" } }, title),
          h(
            "div",
            { style: { marginTop: "3px", fontSize: "10px", color: "#9B7B58", display: "flex", alignItems: "center", justifyContent: "space-between" } },
            h("span", null, `心愿信笺 · ${c.done ? "已兑现" : "待兑现"}`),
            WishSvg(h, "chevron", { size: 12, color: "#B85D3B" })
          )
        )
      ),
      modalNode && (global.ReactDOM && typeof global.ReactDOM.createPortal === "function" && global.document && global.document.body
        ? global.ReactDOM.createPortal(modalNode, global.document.body)
        : modalNode)
    );
  }

  global.CoupleWishChatCard = CoupleWishChatCard;
  global.formatCoupleWishCardForLLM = formatCoupleWishCardForLLM;
  global.CoupleWishBridge = {
    version: "2.0.0",
    getWishSortOrder,
    setWishSortOrder,
    sortWishesByDate,
    resolveActiveWishCharId,
    readRawWishlist,
    loadLatestWishForWidget,
    getWishlistContextForChat,
    sendWishCardToChat,
    openWishForwardModal,
    formatCoupleWishCardForLLM,
    CoupleWishChatCard
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = global.CoupleWishBridge;
  }
})(typeof window !== "undefined" ? window : globalThis);
