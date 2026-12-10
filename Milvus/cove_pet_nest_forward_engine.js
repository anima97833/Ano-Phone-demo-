/**
 * Milvus/cove_pet_nest_forward_engine.js
 * 「灵宠屋 · 宠物留念卡传讯转发（含主线/支线）、气泡组件、只读详情弹窗与 LLM 上下文格式化」独立引擎
 *
 * 严格遵循：
 * - .agents/skills/han-chat-card-forward/SKILL.md
 * - .agents/skills/han-avatar-delivery/SKILL.md
 * - 全程 0 Emoji（手绘极简矢量 SVG）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.CovePetNestForwardEngine = api;
    root.CovePetCardBubble = api.CovePetCardBubble;
    root.formatCovePetCardForLLM = api.formatCovePetCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_MODAL_ID = "milvus-pet-nest-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-pet-nest-forward-detail-modal";
  var TOAST_ID = "milvus-pet-nest-forward-toast";

  var SVG_CLOSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SVG_PAW = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="9.5" r="1.7"/><circle cx="12" cy="7.2" r="1.7"/><circle cx="16.5" cy="9.5" r="1.7"/><path d="M8.5 16.5c0-2.1 1.6-3.8 3.5-3.8s3.5 1.7 3.5 3.8c0 1.4-1.2 2.2-3.5 2.2s-3.5-.8-3.5-2.2z"/></svg>';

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
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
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
        "z-index:100380;background:rgba(53,43,36,0.95);color:#FBF6EE;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(214,193,167,0.55);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.28s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2400);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2750);
    } catch (_) { }
  }

  // ==================== 1. han-avatar-delivery ====================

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
    try { if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {}); } catch (_) { }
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
        try { var val = await global.avatarStore.get(keys[i]); if (isUsableAvatarUrl(val)) return val; } catch (_) { }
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
    } catch (_) { }
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) rawList = global.__T8_LIVE_CHATS;
    if (rawList.length === 0 && global.localStorage) rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);

    var singles = rawList.filter(isValidSingleCharacter);
    var out = [];
    for (var i = 0; i < singles.length; i++) {
      var c = singles[i];
      var av = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || c.nickname || (c.profile && c.profile.name)).trim(),
        avatar: av,
        rawObj: c,
      });
    }
    return out;
  }

  // ==================== 2. 构造灵宠屋留念卡消息体 ====================

  function buildForwardCardMessage(houseState, pet, opts) {
    var now = Date.now();
    var timeStr = nowTimeStr(now);
    var ownerName = String((houseState && houseState.ownerName) || "灵宠屋").trim();
    var forwardNote = String((opts && opts.forwardNote) || "").trim().slice(0, 120);
    var p = pet || (houseState && houseState.pets && houseState.pets[0]) || null;
    var petName = p ? p.name : "灵宠小屋";
    var speciesLabel = p ? (p.identity || p.kind) : "全屋合影";
    var stage = p ? (p.stage || 0) : 0;
    var satiety = p ? Math.round(p.liveSatiety != null ? p.liveSatiety : (p.satiety || 0)) : 0;
    var growth = p ? Math.round((p.growth || 0) * 10) / 10 : 0;
    var marking = p ? (p.marking || "") : "";
    var features = p && Array.isArray(p.features) ? p.features.slice(0, 6) : [];
    var recentEvents = (houseState && Array.isArray(houseState.events))
      ? houseState.events.slice(0, 4).map(function (e) { return e.text; })
      : [];
    var recentNote = (houseState && Array.isArray(houseState.notes) && houseState.notes[0])
      ? houseState.notes[0].text
      : "";

    return {
      id: "fwd_pet_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "cove_pet_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[灵宠屋] " + ownerName + " · " + petName + "（" + speciesLabel + "）",
      content: {
        ownerName: ownerName,
        petName: petName,
        petKind: p ? p.kind : "room",
        speciesLabel: speciesLabel,
        stage: stage,
        satiety: satiety,
        growth: growth,
        marking: marking,
        features: features,
        petCount: houseState && Array.isArray(houseState.pets) ? houseState.pets.length : 0,
        grains: houseState ? (houseState.grains || 0) : 0,
        recentNote: recentNote,
        recentEvents: recentEvents,
        forwardNote: forwardNote,
      },
    };
  }

  // ==================== 3. 主线 / 支线双轨落库 ====================

  async function persistForwardToTarget(charItem, cardMsg, timelineOpt) {
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("当前传讯存储模块未就绪，请先打开一次传讯后再试");
    }

    var rawBaseId = charItem.rawId !== undefined ? charItem.rawId : charItem.id;
    var isBranch = !!(timelineOpt && timelineOpt.isBranch && timelineOpt.branchId && timelineOpt.branchId !== "main");
    var targetStorageId = isBranch ? String(timelineOpt.storageId) : rawBaseId;

    var now = cardMsg.timestamp || Date.now();
    var timeStr = cardMsg.time || nowTimeStr(now);
    var msgsToSave = [cardMsg];
    var note = String((cardMsg.content && cardMsg.content.forwardNote) || "").trim();
    if (note) {
      msgsToSave.push({
        id: "fwd_pet_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        timestamp: now + 1,
        time: timeStr,
        text: note,
      });
    }

    if (typeof chStore.saveMessage === "function") {
      for (var i = 0; i < msgsToSave.length; i++) await chStore.saveMessage(targetStorageId, msgsToSave[i]);
    } else {
      var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetStorageId, 1, 500) : null;
      var prevList = Array.isArray(prevRes) ? prevRes : ((prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : []);
      await chStore.saveMessages(targetStorageId, prevList.concat(msgsToSave));
    }

    var previewText = note || cardMsg.text || "[灵宠屋]";
    if (isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
      }
    } else {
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
      } catch (_) { }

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
      } catch (_) { }

      try {
        if (charItem.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          charItem.rawObj.lastMessage = previewText;
          charItem.rawObj.lastTime = timeStr;
          charItem.rawObj.time = timeStr;
          charItem.rawObj.updatedAt = now;
          await global.chatCharacterStore.save(charItem.rawObj);
        }
      } catch (_) { }
    }

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", {
          detail: { chatId: targetStorageId, baseChatId: rawBaseId, branchId: isBranch ? timelineOpt.branchId : "main" },
        }));
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated"));
      }
    } catch (_) { }

    return true;
  }

  // ==================== 4. 转发名士选择弹窗 ====================

  function closePickerModal() {
    var old = global.document && global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  async function openForwardPicker(houseState, pet) {
    if (!global.document || !global.document.body) return;
    closePickerModal();
    var chars = await loadTargetCharacters();

    var overlay = global.document.createElement("div");
    overlay.id = PICKER_MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100350;background:rgba(36,28,22,0.52);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Noto Serif SC','Songti SC',serif;";

    var card = global.document.createElement("div");
    card.style.cssText =
      "width:100%;max-width:390px;max-height:82vh;background:#FAF5EC;border:1px solid #DFD2BE;" +
      "border-radius:18px;box-shadow:0 20px 50px rgba(32,22,14,0.3);display:flex;flex-direction:column;overflow:hidden;color:#3E3228;";

    var titleText = pet ? ("转发「" + pet.name + "」留念卡") : "转发灵宠屋近况";
    var listHtml = chars.length
      ? chars.map(function (c, idx) {
        var avHtml = c.avatar
          ? '<img src="' + escHtml(c.avatar) + '" style="width:36px;height:36px;border-radius:50%;object-fit:cover;border:1px solid #D9CBB7;flex-shrink:0;" />'
          : '<div style="width:36px;height:36px;border-radius:50%;background:#E6DAC8;color:#5D4A3A;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">' + escHtml(c.name.slice(0, 1)) + "</div>";
        return (
          '<button type="button" data-idx="' + idx + '" style="width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #E5D9C7;border-radius:12px;background:#FFFDF9;cursor:pointer;text-align:left;color:#3E3228;font-family:inherit;">' +
          avHtml +
          '<div style="flex:1;min-width:0;"><div style="font-size:13.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(c.name) + '</div>' +
          '<div style="font-size:11px;color:#8A7765;margin-top:2px;">点击发送灵宠屋留念卡（支持选择主线/支线）</div></div>' +
          "</button>"
        );
      }).join("")
      : '<div style="padding:28px 16px;text-align:center;font-size:13px;color:#8A7765;">暂未检测到传讯名士，请先在传讯中创建对话。</div>';

    card.innerHTML =
      '<div style="padding:14px 16px;border-bottom:1px solid #EAE0D1;display:flex;align-items:center;justify-content:space-between;background:#F4ECE0;">' +
      '<div style="display:flex;align-items:center;gap:8px;font-size:14.5px;font-weight:700;color:#4B392B;">' + SVG_PAW + '<span>' + escHtml(titleText) + '</span></div>' +
      '<button type="button" id="cpn-fwd-close" style="width:30px;height:30px;border-radius:50%;border:1px solid #DDD0BC;background:#FAF5EC;color:#5D4A3A;display:flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG_CLOSE + '</button>' +
      "</div>" +
      '<div style="padding:12px 16px 8px;">' +
      '<input id="cpn-fwd-note" type="text" maxlength="120" placeholder="附带一句悄悄话（可选）..." style="width:100%;box-sizing:border-box;padding:9px 12px;border:1px solid #DDD0BC;border-radius:10px;background:#FFFDF9;color:#3E3228;font-size:12.5px;font-family:inherit;outline:none;" />' +
      "</div>" +
      '<div id="cpn-fwd-list" style="flex:1;overflow-y:auto;padding:6px 16px 16px;display:flex;flex-direction:column;gap:8px;">' + listHtml + "</div>";

    overlay.appendChild(card);
    global.document.body.appendChild(overlay);

    overlay.addEventListener("click", function (e) { if (e.target === overlay) closePickerModal(); });
    var closeBtn = card.querySelector("#cpn-fwd-close");
    if (closeBtn) closeBtn.addEventListener("click", closePickerModal);

    var btns = card.querySelectorAll("#cpn-fwd-list button[data-idx]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", async function () {
        var idx = Number(this.getAttribute("data-idx"));
        var target = chars[idx];
        if (!target) return;
        var noteInput = card.querySelector("#cpn-fwd-note");
        var forwardNote = noteInput ? noteInput.value.trim() : "";

        var timelineOpt = { isBranch: false, branchId: "main", storageId: target.rawId };
        if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
          try {
            var picked = await global.ChatBranchTimelineEngine.pickTimelineForChar(target.rawId, target.name);
            if (!picked) return;
            timelineOpt = picked;
          } catch (_) { }
        }

        try {
          var cardMsg = buildForwardCardMessage(houseState, pet, { forwardNote: forwardNote });
          await persistForwardToTarget(target, cardMsg, timelineOpt);
          closePickerModal();
          flashToast("已将灵宠屋留念卡发送给 " + target.name);
        } catch (err) {
          flashToast(err && err.message ? err.message : "转发失败");
        }
      });
    }
  }

  // ==================== 5. 只读详情弹窗 ====================

  function openCardDetailModal(content) {
    if (!global.document || !global.document.body || !content) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var overlay = global.document.createElement("div");
    overlay.id = DETAIL_MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100360;background:rgba(36,28,22,0.55);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Noto Serif SC','Songti SC',serif;";

    var featuresHtml = Array.isArray(content.features) && content.features.length
      ? '<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;">' +
      content.features.map(function (f) {
        return '<span style="font-size:11px;padding:3px 9px;border-radius:999px;background:#EFE4D3;color:#5D4634;border:1px solid #DECBB2;">' + escHtml(f) + "</span>";
      }).join("") + "</div>"
      : "";

    var eventsHtml = Array.isArray(content.recentEvents) && content.recentEvents.length
      ? '<div style="margin-top:12px;padding-top:10px;border-top:1px dashed #DFD2BE;">' +
      '<div style="font-size:11.5px;font-weight:700;color:#7C6652;margin-bottom:6px;">近期照顾手记</div>' +
      content.recentEvents.map(function (t) {
        return '<div style="font-size:12px;color:#4B3E33;line-height:1.6;">· ' + escHtml(t) + "</div>";
      }).join("") + "</div>"
      : "";

    var noteHtml = content.recentNote
      ? '<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#F3E9DA;border:1px solid #E2D2BC;font-size:12px;color:#523F30;line-height:1.6;">纸心小纸条：「' + escHtml(content.recentNote) + "」</div>"
      : "";

    var modal = global.document.createElement("div");
    modal.style.cssText =
      "width:100%;max-width:360px;background:#FAF5EC;border:1px solid #DFD2BE;border-radius:18px;" +
      "box-shadow:0 20px 50px rgba(28,18,10,0.32);overflow:hidden;color:#3E3228;";
    modal.innerHTML =
      '<div style="padding:14px 16px;background:#F3E9DA;border-bottom:1px solid #E5D7C3;display:flex;align-items:center;justify-content:space-between;">' +
      '<div style="display:flex;align-items:center;gap:7px;font-size:14.5px;font-weight:700;color:#4B392B;">' + SVG_PAW + '<span>' + escHtml(content.ownerName || "灵宠屋") + " · 留念卡</span></div>" +
      '<button type="button" id="cpn-detail-close" style="width:28px;height:28px;border-radius:50%;border:1px solid #D9CBB7;background:#FAF5EC;color:#5D4A3A;display:flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG_CLOSE + "</button>" +
      "</div>" +
      '<div style="padding:16px;">' +
      '<div style="font-size:17px;font-weight:700;color:#3D2E22;">' + escHtml(content.petName || "灵宠") +
      ' <span style="font-size:12px;font-weight:500;color:#876E59;">· ' + escHtml(content.speciesLabel || "") + " · 第 " + escHtml(content.stage || 0) + " 阶段</span></div>" +
      '<div style="margin-top:10px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;">' +
      '<div style="padding:8px 6px;border-radius:10px;background:#FFFDF9;border:1px solid #E8DEC9;"><div style="font-size:10.5px;color:#8B7866;">饱腹</div><div style="font-size:14px;font-weight:700;color:#4B392B;margin-top:2px;">' + escHtml(content.satiety) + "</div></div>" +
      '<div style="padding:8px 6px;border-radius:10px;background:#FFFDF9;border:1px solid #E8DEC9;"><div style="font-size:10.5px;color:#8B7866;">成长值</div><div style="font-size:14px;font-weight:700;color:#4B392B;margin-top:2px;">' + escHtml(content.growth) + "</div></div>" +
      '<div style="padding:8px 6px;border-radius:10px;background:#FFFDF9;border:1px solid #E8DEC9;"><div style="font-size:10.5px;color:#8B7866;">屋中粮仓</div><div style="font-size:14px;font-weight:700;color:#4B392B;margin-top:2px;">' + escHtml(content.grains) + "粒</div></div>" +
      "</div>" +
      featuresHtml +
      noteHtml +
      eventsHtml +
      "</div>";

    overlay.appendChild(modal);
    global.document.body.appendChild(overlay);
    overlay.addEventListener("click", function (e) { if (e.target === overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay); });
    var closeBtn = modal.querySelector("#cpn-detail-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); });
  }

  // ==================== 6. 传讯气泡 React 组件 ====================

  function CovePetCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && props.msg) || {};
    var c = (msg.content && typeof msg.content === "object") ? msg.content : {};
    var title = (c.petName || "灵宠") + " · " + (c.speciesLabel || "灵宠屋");
    var sub = (c.ownerName || "灵宠屋") + " · 饱腹 " + (c.satiety != null ? c.satiety : 0) + " · 成长 " + (c.growth != null ? c.growth : 0);

    return React.createElement(
      "div",
      {
        onClick: function () { openCardDetailModal(c); },
        style: {
          width: "238px",
          maxWidth: "74vw",
          borderRadius: "14px",
          overflow: "hidden",
          background: "#FAF5EC",
          border: "1px solid #DFD0BA",
          boxShadow: "0 4px 14px rgba(58,41,24,0.08)",
          cursor: "pointer",
          color: "#3E3228",
          fontFamily: "'Noto Serif SC','Songti SC',serif",
        },
      },
      React.createElement(
        "div",
        {
          style: {
            padding: "9px 12px 7px",
            background: "linear-gradient(135deg,#F2E6D5,#E8D7BE)",
            borderBottom: "1px solid #E1D1B9",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "11px",
            fontWeight: 700,
            color: "#6B5039",
          },
        },
        React.createElement("span", null, "灵宠屋 · 留念卡"),
        React.createElement("span", null, "第 " + (c.stage || 0) + " 阶段")
      ),
      React.createElement(
        "div",
        { style: { padding: "10px 12px" } },
        React.createElement("div", { style: { fontSize: "14px", fontWeight: 700, color: "#3C2D21", marginBottom: "4px" } }, title),
        React.createElement("div", { style: { fontSize: "11.5px", color: "#7D6855", lineHeight: 1.45 } }, sub),
        c.marking
          ? React.createElement("div", { style: { marginTop: "6px", fontSize: "11px", color: "#8C6345", background: "#F3E8D8", padding: "3px 8px", borderRadius: "8px", display: "inline-block" } }, "印记：" + c.marking)
          : null,
        React.createElement("div", { style: { marginTop: "8px", fontSize: "10.5px", color: "#9C8976", textAlign: "right" } }, "轻触查看小屋详情")
      )
    );
  }

  // ==================== 7. LLM 上下文格式化 ====================

  function formatCovePetCardForLLM(msg) {
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var parts = [
      "[用户转发了一张「灵宠屋」宠物留念卡]",
      "所属小屋：" + (c.ownerName || "灵宠屋"),
      "宠物：" + (c.petName || "灵宠") + "（" + (c.speciesLabel || c.petKind || "灵宠") + "，第" + (c.stage || 0) + "阶段）",
      "状态：饱腹 " + (c.satiety != null ? c.satiety : 0) + "/100，成长值 " + (c.growth != null ? c.growth : 0) + "，屋中粮仓 " + (c.grains || 0) + " 粒",
    ];
    if (c.marking) parts.push("成长印记：" + c.marking);
    if (c.recentNote) parts.push("宠物纸心小纸条：" + c.recentNote);
    if (Array.isArray(c.recentEvents) && c.recentEvents.length) {
      parts.push("近期照顾记录：" + c.recentEvents.join("；"));
    }
    return parts.join(" | ");
  }

  return {
    loadTargetCharacters: loadTargetCharacters,
    buildForwardCardMessage: buildForwardCardMessage,
    persistForwardToTarget: persistForwardToTarget,
    openForwardPicker: openForwardPicker,
    openCardDetailModal: openCardDetailModal,
    CovePetCardBubble: CovePetCardBubble,
    formatCovePetCardForLLM: formatCovePetCardForLLM,
  };
});

