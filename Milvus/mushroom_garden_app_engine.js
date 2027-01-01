/**
 * Milvus/mushroom_garden_app_engine.js
 * 「菌林培育（躬耕南阳 · 菌林培育录）」独立桌面应用宿主引擎
 *
 * 架构红线：
 * 1. 全屏 iframe 生命周期管理（退出先落盘存档再彻底卸载 iframe，零后台 rAF/定时器耗电）
 * 2. 严格遵循 han-avatar-delivery（过滤群聊/元数据 + Number/String 双键 5 级头像解析）
 * 3. 严格遵循 han-chat-card-forward（单人名士 + 主线/支线 + rawId 类型安全落库 + 宣纸气泡 + LLM 格式化）
 * 4. 名士采菇委托完成时，向小手机金库（farm_coins）发放小额赏金（默认 +15 钱币）并记入 wallet_transactions
 * 5. 全程零 Emoji（纯极简矢量 SVG），支持 file:// 与 http(s):// 双协议
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.MushroomGardenAppEngine = api;
    root.MushroomGardenCardBubble = api.MushroomGardenCardBubble;
    root.formatMushroomGardenCardForLLM = api.formatMushroomGardenCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var ROOT_ID = "milvus-mushroom-garden-root";
  var MODAL_ID = "milvus-mushroom-garden-forward-modal";
  var TOAST_ID = "milvus-mushroom-garden-toast";
  var IFRAME_SRC = "./躬耕南阳-菌林培育.html";
  var IFRAME_VERSION = "20261231v21";
  var REWARD_DEDUP_KEY = "milvus_mushroom_order_reward_ids_v1";
  var DEFAULT_ORDER_REWARD_COINS = 15;

  var runtime = {
    isOpen: false,
    closing: false,
    rootEl: null,
    iframeEl: null,
    messageHandler: null,
    toastTimer: null,
    closeFallbackTimer: null,
    characters: []
  };

  // ===================== 0. 通用工具 =====================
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
    var pad = function (n) { return n < 10 ? "0" + n : String(n); };
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function normalizeMushroomImgPath(rawPath, fileName) {
    var p = String(rawPath || "").trim();
    if (p) {
      if (
        p.indexOf("data:image") === 0 ||
        p.indexOf("http://") === 0 ||
        p.indexOf("https://") === 0 ||
        p.indexOf("blob:") === 0 ||
        p.indexOf("./") === 0 ||
        p.indexOf("/") === 0 ||
        p.indexOf("躬耕南阳-蘑菇不加底/") === 0
      ) {
        return p;
      }
      return "躬耕南阳-蘑菇不加底/" + p;
    }
    var f = String(fileName || "").trim();
    if (f) {
      return f.indexOf("躬耕南阳-蘑菇不加底/") === 0 ? f : ("躬耕南阳-蘑菇不加底/" + f);
    }
    return "";
  }

  function flashToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      if (runtime.toastTimer) {
        clearTimeout(runtime.toastTimer);
        runtime.toastTimer = null;
      }
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100260;background:rgba(34,42,32,0.94);color:#F7F2E6;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.32);border:1px solid rgba(164,192,146,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.28s ease;";
      global.document.body.appendChild(el);
      runtime.toastTimer = setTimeout(function () {
        el.style.opacity = "0";
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 300);
      }, 2400);
    } catch (_) {}
  }

  function postToIframe(msg) {
    try {
      if (runtime.iframeEl && runtime.iframeEl.contentWindow) {
        runtime.iframeEl.contentWindow.postMessage(msg, "*");
      }
    } catch (_) {}
  }

  // ===================== 1. 传讯名士过滤与 5 级头像解析 (han-avatar-delivery) =====================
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

  function getXiuyiAvatarMap() {
    try {
      return safeJsonParse(global.localStorage && global.localStorage.getItem("绣衣楼头像"), {}) || {};
    } catch (_) {
      return {};
    }
  }

  async function resolveCharAvatar(raw, xiuyiAvatarMap) {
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
      } catch (_) {}
      try {
        if (typeof global.resolveAvatarUrl === "function") {
          var resolved = await global.resolveAvatarUrl(cand, "");
          if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
            return resolved;
          }
        }
      } catch (_) {}
    }
    return "";
  }

  async function loadSingleCharacters() {
    var list = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) {
          list = all.filter(isValidSingleCharacter);
        }
      }
    } catch (_) {}

    var xiuyiMap = getXiuyiAvatarMap();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var raw = list[i];
      var name = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
      var avatarUrl = await resolveCharAvatar(raw, xiuyiMap);
      var title = String(raw.title || (raw.profile && raw.profile.title) || "").trim();
      out.push({
        rawId: raw.id,
        id: raw.id,
        idStr: String(raw.id),
        name: name,
        title: title,
        avatar: avatarUrl,
        rawObj: raw
      });
    }
    runtime.characters = out;
    return out;
  }

  async function syncHostDataToIframe() {
    var chars = await loadSingleCharacters();
    var clientsPayload = chars.map(function (c) {
      return {
        id: c.idStr,
        name: c.name,
        title: c.title || "",
        avatar: c.avatar || ""
      };
    });
    var walletBalance = 500;
    try {
      walletBalance = parseInt((global.localStorage && global.localStorage.getItem("farm_coins")) || "500", 10);
      if (!isFinite(walletBalance)) walletBalance = 500;
    } catch (_) {}

    postToIframe({
      type: "MUSHROOM_GARDEN_HOST_SYNC",
      clients: clientsPayload,
      walletBalance: walletBalance
    });
  }

  // ===================== 2. 名士委托完成 → 金库小额赏金 + 账单 =====================
  function loadRewardedOrderIds() {
    try {
      var arr = safeJsonParse(global.localStorage && global.localStorage.getItem(REWARD_DEDUP_KEY), []);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveRewardedOrderId(orderId) {
    if (!orderId) return;
    try {
      var arr = loadRewardedOrderIds();
      if (arr.indexOf(orderId) < 0) {
        arr.push(orderId);
        if (arr.length > 200) arr = arr.slice(-200);
        if (global.localStorage) {
          global.localStorage.setItem(REWARD_DEDUP_KEY, JSON.stringify(arr));
        }
      }
    } catch (_) {}
  }

  function grantOrderWalletReward(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var orderId = String(p.orderId || "").trim();
    if (orderId) {
      var rewarded = loadRewardedOrderIds();
      if (rewarded.indexOf(orderId) >= 0) {
        var curBal = 500;
        try { curBal = parseInt((global.localStorage && global.localStorage.getItem("farm_coins")) || "500", 10) || 500; } catch (_) {}
        return { ok: true, deduplicated: true, coins: 0, balance: curBal };
      }
    }

    var rawCoins = Number(p.rewardCoins);
    var coins = isFinite(rawCoins) && rawCoins > 0 ? Math.round(rawCoins) : DEFAULT_ORDER_REWARD_COINS;
    coins = Math.max(5, Math.min(50, coins));

    var clientName = String(p.clientName || "名士").trim().slice(0, 24) || "名士";
    var itemSummary = String(p.itemSummary || "").trim().slice(0, 40);
    var sourceLabel = "菌林培育·" + clientName + "采菇委托赏金" + (itemSummary ? "（" + itemSummary + "）" : "");

    var currentBalance = 500;
    try {
      currentBalance = parseInt((global.localStorage && global.localStorage.getItem("farm_coins")) || "500", 10);
      if (!isFinite(currentBalance)) currentBalance = 500;
    } catch (_) {
      currentBalance = 500;
    }

    var nextBalance = currentBalance + coins;
    try {
      if (global.localStorage) {
        global.localStorage.setItem("farm_coins", String(nextBalance));
      }
    } catch (_) {}

    try {
      if (typeof global.addTransactionRecord === "function") {
        global.addTransactionRecord("income", coins, sourceLabel);
      } else if (global.localStorage) {
        var records = safeJsonParse(global.localStorage.getItem("wallet_transactions"), []);
        if (!Array.isArray(records)) records = [];
        records.unshift({
          id: Date.now(),
          type: "income",
          amount: coins,
          source: sourceLabel,
          timestamp: new Date().toLocaleString()
        });
        global.localStorage.setItem("wallet_transactions", JSON.stringify(records));
      }
    } catch (_) {}

    if (orderId) saveRewardedOrderId(orderId);

    try {
      if (typeof global.dispatchEvent === "function") {
        global.dispatchEvent(new Event("walletTransactionsUpdated"));
        if (typeof global.CustomEvent === "function") {
          global.dispatchEvent(new global.CustomEvent("farmCoinsUpdated", { detail: { balance: nextBalance, delta: coins } }));
        }
      }
    } catch (_) {}

    flashToast(clientName + "委托结案：金库 +" + coins + " 钱币（已记入账单）");
    return { ok: true, deduplicated: false, coins: coins, balance: nextBalance };
  }

  // ===================== 3. 存入行囊 (backpackStore.addItems) =====================
  async function saveMushroomToBackpack(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var name = String(p.name || "南阳灵菌").trim().slice(0, 48);
    var rarity = String(p.rarity || "山野凡品").trim();
    var tier = Number(p.tier) || 1;
    var genus = String(p.genus || "菌林奇珍").trim();
    var habitat = String(p.habitat || "南阳林涧").trim();
    var value = Number(p.value) || 0;
    var note = String(p.desc || p.note || "").trim().slice(0, 140);
    var imagePath = normalizeMushroomImgPath(p.imagePath, p.file);

    var descParts = [rarity + " · " + tier + "阶", "菌属：" + genus, "生境：" + habitat];
    if (value > 0) descParts.push("估价：" + value + " 孢子币");
    if (note) descParts.push(note);

    var item = {
      id: "mushroom_" + (p.speciesId || "sp") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: name,
      category: "躬耕南阳",
      source: "菌林培育",
      rarity: rarity,
      price: value,
      image: imagePath,
      icon: imagePath,
      description: descParts.join("｜"),
      obtainedAt: Date.now(),
      meta: {
        speciesId: p.speciesId || "",
        file: p.file || "",
        genus: genus,
        tier: tier,
        habitat: habitat,
        rarity: rarity,
        dexProgress: p.dexProgress || ""
      }
    };

    var store = global.backpackStore;
    if (store && typeof store.addItems === "function") {
      await store.addItems([item]);
    } else if (store && typeof store.add === "function") {
      await store.add(item);
    } else {
      throw new Error("行囊存储模块未就绪");
    }

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("backpackUpdated", { detail: { item: item } }));
      }
    } catch (_) {}

    flashToast("已将「" + name + "」收入行囊（躬耕南阳）");
    return { ok: true, item: item };
  }

  // ===================== 4. 传讯转发卡片 + 主线/支线 + 气泡 + LLM 格式化 =====================
  function buildForwardCardMessage(payload, opts) {
    var p = payload && typeof payload === "object" ? payload : {};
    var o = opts && typeof opts === "object" ? opts : {};
    var now = Date.now();
    var timeStr = nowTimeStr(now);
    var name = String(p.name || "南阳灵菌").trim().slice(0, 48);
    var rarity = String(p.rarity || "山野凡品").trim();
    var tier = Number(p.tier) || 1;
    var genus = String(p.genus || "菌林奇珍").trim();
    var habitat = String(p.habitat || "南阳林涧").trim();
    var value = Number(p.value) || 0;
    var dexProgress = String(p.dexProgress || "").trim();
    var desc = String(p.desc || "").trim().slice(0, 160);
    var imagePath = normalizeMushroomImgPath(p.imagePath, p.file);
    var forwardNote = String(o.forwardNote || p.forwardNote || "").trim().slice(0, 120);

    return {
      id: "mg_fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "mushroom_garden_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[菌林培育] " + name + "（" + rarity + "·" + tier + "阶）",
      content: {
        title: name,
        speciesId: p.speciesId || "",
        file: p.file || "",
        imagePath: imagePath,
        rarity: rarity,
        tier: tier,
        genus: genus,
        habitat: habitat,
        value: value,
        dexProgress: dexProgress,
        desc: desc,
        forwardNote: forwardNote,
        createdAt: now
      }
    };
  }

  async function sendCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或菌录卡片");
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("传讯消息仓库未就绪");
    }

    var rawBaseId = charItem.rawId !== undefined && charItem.rawId !== null
      ? charItem.rawId
      : (charItem.id !== undefined && charItem.id !== null ? charItem.id : charItem.idStr);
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
        id: "mg_fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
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

    var previewText = note || cardMsg.text || "[菌林培育]";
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
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated", {
          detail: { chatId: targetStorageId, isBranch: isBranch }
        }));
      }
    } catch (_) {}

    return {
      ok: true,
      charName: charItem.name || "",
      storageId: targetStorageId,
      isBranch: isBranch,
      timelineLabel: (timelineOpt && timelineOpt.timelineLabel) || "主线"
    };
  }

  function formatMushroomGardenCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var parts = [
      "[用户从「菌林培育（躬耕南阳）」转发了一张宣纸菌录鉴定卡]",
      "菌名：" + (c.title || "南阳灵菌"),
      "品阶与稀有度：" + (c.rarity || "山野凡品") + " / " + (c.tier || 1) + "阶"
    ];
    if (c.genus) parts.push("菌属：" + c.genus);
    if (c.habitat) parts.push("采集生境：" + c.habitat);
    if (c.value) parts.push("林间估价：" + c.value + " 孢子币");
    if (c.dexProgress) parts.push("图鉴进度：" + c.dexProgress);
    if (c.desc) parts.push("风物记述：" + c.desc);
    if (c.forwardNote) parts.push("用户附言：" + c.forwardNote);
    return {
      role: role,
      content: parts.join("｜")
    };
  }

  function closeForwardModal() {
    try {
      var old = global.document && global.document.getElementById(MODAL_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
    } catch (_) {}
  }

  async function openForwardModal(payload, reqId) {
    closeForwardModal();
    if (!global.document || !global.document.body) return;

    var chars = await loadSingleCharacters();
    var p = payload && typeof payload === "object" ? payload : {};
    var name = String(p.name || "南阳灵菌").trim();
    var rarity = String(p.rarity || "山野凡品").trim();
    var tier = Number(p.tier) || 1;
    var habitat = String(p.habitat || "南阳林涧").trim();
    var imgPath = normalizeMushroomImgPath(p.imagePath, p.file);

    var overlay = global.document.createElement("div");
    overlay.id = MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100180;background:rgba(20,26,19,0.58);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;" +
      "backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);touch-action:manipulation;";

    var cardHtml =
      '<div style="width:100%;max-width:372px;max-height:84dvh;display:flex;flex-direction:column;' +
      'background:#F7F3E9;border:1px solid #C8BDA6;border-radius:18px;overflow:hidden;' +
      'box-shadow:0 20px 50px rgba(0,0,0,0.34);color:#2B3328;font-family:\'Noto Serif SC\',serif,sans-serif;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:13px 16px;border-bottom:1px solid rgba(139,122,94,0.22);background:#EFE9DA;">' +
          '<div style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:#2E422C;">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4D6E48" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M22 2L11 13"></path><path d="M22 2l-7 20-4-9-9-4 20-7z"></path>' +
            '</svg>' +
            '<span>转发菌录给传讯好友</span>' +
          '</div>' +
          '<button type="button" data-mg-close="1" style="width:28px;height:28px;border-radius:999px;border:1px solid rgba(90,125,86,0.3);background:#F7F3E9;color:#4A5847;cursor:pointer;display:flex;align-items:center;justify-content:center;">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
          '</button>' +
        '</div>' +
        '<div style="padding:12px 16px 8px;display:flex;gap:11px;align-items:center;background:#FBF8F1;border-bottom:1px dashed rgba(139,122,94,0.24);">' +
          (imgPath
            ? '<div style="width:54px;height:54px;border-radius:12px;background:#EFE8D8;border:1px solid rgba(139,122,94,0.28);display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">' +
                '<img src="' + escHtml(imgPath) + '" alt="" style="width:46px;height:46px;object-fit:contain;" />' +
              '</div>'
            : '') +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-size:14px;font-weight:700;color:#263424;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(name) + '</div>' +
            '<div style="font-size:11px;color:#6E6250;margin-top:3px;">' + escHtml(rarity) + ' · ' + escHtml(tier) + '阶 · ' + escHtml(habitat) + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="padding:10px 16px 6px;">' +
          '<input id="mg-forward-note-input" type="text" maxlength="120" placeholder="可附一句寄语（选填，将随菌录一并送出）" ' +
            'style="width:100%;box-sizing:border-box;height:36px;padding:0 12px;border-radius:10px;border:1px solid #CFC4AD;background:#FFFDF8;color:#2B3328;font-size:12px;outline:none;" />' +
        '</div>' +
        '<div style="padding:4px 16px 6px;font-size:11px;color:#7B715F;">选择单聊名士（点击后可选择主线或支线）：</div>' +
        '<div id="mg-forward-char-list" style="flex:1;overflow-y:auto;padding:4px 14px 14px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">';

    if (!chars.length) {
      cardHtml +=
        '<div style="grid-column:1/-1;padding:24px 12px;text-align:center;font-size:12px;color:#7D7260;">' +
          '暂未检测到可转发的传讯名士，请先在传讯中添加名士。' +
        '</div>';
    } else {
      for (var i = 0; i < chars.length; i++) {
        var ch = chars[i];
        var initial = escHtml((ch.name || "?").slice(0, 1));
        var avHtml = (ch.avatar && isDirectImageUrl(ch.avatar))
          ? '<img src="' + escHtml(ch.avatar) + '" style="width:100%;height:100%;object-fit:cover;" alt="" onerror="this.parentNode.textContent=\'' + initial + '\'" />'
          : initial;
        cardHtml +=
          '<button type="button" data-mg-char-idx="' + i + '" ' +
            'style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:9px 6px;border-radius:12px;' +
            'border:1px solid rgba(139,122,94,0.26);background:#FFFDF8;cursor:pointer;color:#2B3328;">' +
            '<div style="width:42px;height:42px;border-radius:999px;overflow:hidden;background:#DCE5D6;color:#355233;' +
              'display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;border:1px solid rgba(90,125,86,0.28);">' +
              avHtml +
            '</div>' +
            '<span style="font-size:12px;font-weight:600;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(ch.name) + '</span>' +
          '</button>';
      }
    }

    cardHtml += '</div></div>';
    overlay.innerHTML = cardHtml;

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay || (e.target && e.target.closest && e.target.closest("[data-mg-close]"))) {
        closeForwardModal();
        postToIframe({ type: "MUSHROOM_GARDEN_FORWARD_CHAT_ACK", reqId: reqId, ok: false, cancelled: true });
      }
    });

    var listEl = overlay.querySelector("#mg-forward-char-list");
    if (listEl) {
      listEl.addEventListener("click", async function (e) {
        var btn = e.target && e.target.closest ? e.target.closest("[data-mg-char-idx]") : null;
        if (!btn) return;
        var idx = parseInt(btn.getAttribute("data-mg-char-idx"), 10);
        var targetChar = chars[idx];
        if (!targetChar) return;

        var noteInput = overlay.querySelector("#mg-forward-note-input");
        var forwardNote = noteInput ? String(noteInput.value || "").trim() : "";

        var baseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
        var timelineOpt = { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

        try {
          if (
            global.ChatBranchTimelineEngine &&
            typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function"
          ) {
            var picked = await global.ChatBranchTimelineEngine.pickTimelineForChar({
              rawId: baseId,
              id: baseId,
              name: targetChar.name
            });
            if (!picked || picked.cancelled) return;
            timelineOpt = picked;
          }

          var cardMsg = buildForwardCardMessage(p, { forwardNote: forwardNote });
          var res = await sendCardToCharacter(targetChar, cardMsg, timelineOpt);
          closeForwardModal();
          flashToast("已转发给「" + targetChar.name + "」（" + (res.timelineLabel || "主线") + "）");
          postToIframe({
            type: "MUSHROOM_GARDEN_FORWARD_CHAT_ACK",
            reqId: reqId,
            ok: true,
            charName: targetChar.name,
            timelineLabel: res.timelineLabel || "主线"
          });
        } catch (err) {
          flashToast("转发失败：" + (err && err.message ? err.message : "请稍后再试"));
          postToIframe({
            type: "MUSHROOM_GARDEN_FORWARD_CHAT_ACK",
            reqId: reqId,
            ok: false,
            error: err && err.message ? err.message : "forward_failed"
          });
        }
      });
    }

    global.document.body.appendChild(overlay);
  }

  // ===================== 5. 传讯宣纸互动气泡 + 只读详情弹窗 (React) =====================
  function MushroomGardenCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && (props.msg || props.message)) || {};
    var c = (msg.content && typeof msg.content === "object") ? msg.content : {};
    var statePair = React.useState(false);
    var showDetail = statePair[0];
    var setShowDetail = statePair[1];

    var title = c.title || "南阳灵菌";
    var rarity = c.rarity || "山野凡品";
    var tier = c.tier || 1;
    var habitat = c.habitat || "南阳林涧";
    var genus = c.genus || "菌林奇珍";
    var imgPath = normalizeMushroomImgPath(c.imagePath, c.file);

    var bubbleEl = React.createElement(
      "div",
      {
        onClick: function () { setShowDetail(true); },
        style: {
          width: "226px",
          borderRadius: "14px",
          overflow: "hidden",
          cursor: "pointer",
          background: "#F7F3E8",
          border: "1px solid #C9BEA7",
          boxShadow: "0 3px 10px rgba(45, 58, 41, 0.11)",
          color: "#2C3529"
        }
      },
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 10px",
            background: "#ECE5D4",
            borderBottom: "1px solid rgba(139,122,94,0.2)",
            fontSize: "10px",
            color: "#52694D",
            fontWeight: 700,
            letterSpacing: "0.5px"
          }
        },
        React.createElement("span", null, "躬耕南阳 · 菌林录"),
        React.createElement("span", {
          style: {
            padding: "1px 6px",
            borderRadius: "999px",
            background: "rgba(168, 66, 52, 0.12)",
            color: "#9A3B2E",
            border: "1px solid rgba(168, 66, 52, 0.25)",
            fontSize: "10px"
          }
        }, rarity)
      ),
      React.createElement(
        "div",
        { style: { display: "flex", gap: "10px", padding: "10px", alignItems: "center" } },
        imgPath
          ? React.createElement(
              "div",
              {
                style: {
                  width: "54px",
                  height: "54px",
                  borderRadius: "10px",
                  background: "#EFE9DA",
                  border: "1px solid rgba(139,122,94,0.22)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  overflow: "hidden"
                }
              },
              React.createElement("img", {
                src: imgPath,
                alt: title,
                style: { width: "46px", height: "46px", objectFit: "contain", display: "block" }
              })
            )
          : null,
        React.createElement(
          "div",
          { style: { minWidth: 0, flex: 1 } },
          React.createElement("div", {
            style: { fontSize: "14px", fontWeight: 700, color: "#243122", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
          }, title),
          React.createElement("div", {
            style: { fontSize: "11px", color: "#685E4E", marginTop: "3px" }
          }, tier + "阶 · " + habitat),
          React.createElement("div", {
            style: { fontSize: "10px", color: "#5C7557", marginTop: "5px", display: "flex", justifyContent: "space-between" }
          },
            React.createElement("span", null, genus),
            React.createElement("span", null, "详情 ›")
          )
        )
      )
    );

    if (!showDetail) return bubbleEl;

    var modalEl = React.createElement(
      "div",
      {
        onClick: function () { setShowDetail(false); },
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9970,
          background: "rgba(20, 26, 19, 0.56)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px"
        }
      },
      React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "348px",
            borderRadius: "16px",
            overflow: "hidden",
            background: "#F7F3E8",
            border: "1px solid #C6BAA2",
            color: "#293326",
            boxShadow: "0 18px 42px rgba(0,0,0,0.28)"
          }
        },
        React.createElement(
          "div",
          {
            style: {
              padding: "12px 15px",
              background: "#ECE5D4",
              borderBottom: "1px solid rgba(139,122,94,0.2)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }
          },
          React.createElement("span", { style: { fontSize: "14px", fontWeight: 700, color: "#2E422C" } }, "南阳菌林 · 宣纸鉴定录"),
          React.createElement("span", {
            style: {
              fontSize: "11px",
              padding: "2px 8px",
              borderRadius: "999px",
              background: "rgba(168, 66, 52, 0.12)",
              color: "#9A3B2E",
              border: "1px solid rgba(168, 66, 52, 0.28)",
              fontWeight: 600
            }
          }, rarity)
        ),
        imgPath
          ? React.createElement(
              "div",
              {
                style: {
                  padding: "16px",
                  background: "radial-gradient(circle at center, #FFFDF7 0%, #EFE8D8 100%)",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center"
                }
              },
              React.createElement("img", {
                src: imgPath,
                alt: title,
                style: { width: "136px", height: "136px", objectFit: "contain", display: "block" }
              })
            )
          : null,
        React.createElement(
          "div",
          { style: { padding: "12px 15px 15px" } },
          React.createElement("div", { style: { fontSize: "16px", fontWeight: 700, color: "#233021", marginBottom: "6px" } }, title),
          React.createElement("div", { style: { fontSize: "12px", color: "#5F5648", lineHeight: 1.65 } },
            "品阶：" + tier + "阶 ｜ 菌属：" + genus + "\n生境：" + habitat +
            (c.value ? (" ｜ 估价：" + c.value + " 孢子币") : "") +
            (c.dexProgress ? (" ｜ 图鉴：" + c.dexProgress) : "")
          ),
          c.desc
            ? React.createElement("div", {
                style: {
                  marginTop: "8px",
                  padding: "8px 10px",
                  borderRadius: "10px",
                  background: "#EFE9DA",
                  fontSize: "12px",
                  lineHeight: 1.55,
                  color: "#394435"
                }
              }, c.desc)
            : null,
          c.forwardNote
            ? React.createElement("div", {
                style: {
                  marginTop: "8px",
                  padding: "7px 10px",
                  borderRadius: "10px",
                  background: "#E7EFE4",
                  fontSize: "12px",
                  color: "#2E4A2C"
                }
              }, "附言：" + c.forwardNote)
            : null,
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "flex-end", marginTop: "12px" } },
            React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { setShowDetail(false); },
                style: {
                  height: "32px",
                  padding: "0 16px",
                  borderRadius: "999px",
                  border: "1px solid #496A45",
                  background: "#5A7D56",
                  color: "#FFFFFF",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer"
                }
              },
              "合卷"
            )
          )
        )
      )
    );

    return React.createElement(React.Fragment, null, bubbleEl, modalEl);
  }

  // ===================== 6. 全屏 iframe 宿主生命周期 =====================
  function finishCloseCleanup() {
    if (runtime.closeFallbackTimer) {
      clearTimeout(runtime.closeFallbackTimer);
      runtime.closeFallbackTimer = null;
    }
    runtime.isOpen = false;
    runtime.closing = false;
    closeForwardModal();

    if (runtime.messageHandler) {
      global.removeEventListener("message", runtime.messageHandler);
      runtime.messageHandler = null;
    }
    if (runtime.iframeEl) {
      try { runtime.iframeEl.src = "about:blank"; } catch (_) {}
      runtime.iframeEl = null;
    }
    if (runtime.rootEl && runtime.rootEl.parentNode) {
      runtime.rootEl.parentNode.removeChild(runtime.rootEl);
    }
    runtime.rootEl = null;

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusFullscreenAppChanged", {
          detail: { appId: "mushroomGarden", open: false }
        }));
      }
    } catch (_) {}
  }

  function close() {
    if (!runtime.isOpen && !runtime.rootEl) return;
    if (runtime.closing) {
      finishCloseCleanup();
      return;
    }
    runtime.closing = true;
    // 先通知子 iframe 落盘保存，收到确认或超时 120ms 后彻底卸载 iframe 防后台耗电
    postToIframe({ type: "MUSHROOM_GARDEN_FLUSH_SAVE" });
    runtime.closeFallbackTimer = setTimeout(function () {
      finishCloseCleanup();
    }, 120);
  }

  function isOpen() {
    return Boolean(runtime.isOpen);
  }

  async function open() {
    if (runtime.isOpen && runtime.rootEl) return;
    if (!global.document || !global.document.body) return;

    var old = global.document.getElementById(ROOT_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    runtime.isOpen = true;
    runtime.closing = false;

    var root = global.document.createElement("div");
    root.id = ROOT_ID;
    root.style.cssText =
      "position:fixed;inset:0;width:100%;height:100dvh;max-height:100%;z-index:99990;" +
      "background:#1E241C;overflow:hidden;touch-action:manipulation;";

    var iframe = global.document.createElement("iframe");
    iframe.src = IFRAME_SRC + "?v=" + IFRAME_VERSION;
    iframe.setAttribute("title", "菌林培育");
    iframe.setAttribute("allow", "autoplay");
    iframe.style.cssText = "width:100%;height:100%;border:0;display:block;background:#1E241C;";

    iframe.addEventListener("load", function () {
      syncHostDataToIframe();
    });

    root.appendChild(iframe);
    runtime.rootEl = root;
    runtime.iframeEl = iframe;

    runtime.messageHandler = function (ev) {
      if (!runtime.iframeEl || ev.source !== runtime.iframeEl.contentWindow) return;
      var data = ev.data;
      if (!data || typeof data !== "object" || !data.type) return;

      if (data.type === "MUSHROOM_GARDEN_CLOSE") {
        close();
        return;
      }
      if (data.type === "MUSHROOM_GARDEN_SAVE_FLUSHED") {
        if (runtime.closing) finishCloseCleanup();
        return;
      }
      if (data.type === "MUSHROOM_GARDEN_REQUEST_SYNC" || data.type === "MUSHROOM_GARDEN_READY") {
        syncHostDataToIframe();
        return;
      }
      if (data.type === "MUSHROOM_GARDEN_ORDER_REWARD") {
        var rewardRes = grantOrderWalletReward(data.payload || {});
        postToIframe({
          type: "MUSHROOM_GARDEN_ORDER_REWARD_ACK",
          reqId: data.reqId || "",
          ok: Boolean(rewardRes && rewardRes.ok),
          coins: rewardRes ? rewardRes.coins : 0,
          balance: rewardRes ? rewardRes.balance : 0,
          deduplicated: Boolean(rewardRes && rewardRes.deduplicated)
        });
        return;
      }
      if (data.type === "MUSHROOM_GARDEN_SAVE_BACKPACK") {
        (async function () {
          try {
            var res = await saveMushroomToBackpack(data.payload || {});
            postToIframe({
              type: "MUSHROOM_GARDEN_SAVE_BACKPACK_ACK",
              reqId: data.reqId || "",
              ok: Boolean(res && res.ok)
            });
          } catch (err) {
            flashToast("存入行囊失败：" + (err && err.message ? err.message : "未知错误"));
            postToIframe({
              type: "MUSHROOM_GARDEN_SAVE_BACKPACK_ACK",
              reqId: data.reqId || "",
              ok: false,
              error: err && err.message ? err.message : "save_failed"
            });
          }
        })();
        return;
      }
      if (data.type === "MUSHROOM_GARDEN_FORWARD_CHAT") {
        openForwardModal(data.payload || {}, data.reqId || "");
        return;
      }
    };

    global.addEventListener("message", runtime.messageHandler);
    global.document.body.appendChild(root);

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusFullscreenAppChanged", {
          detail: { appId: "mushroomGarden", open: true }
        }));
      }
    } catch (_) {}
  }

  return {
    open: open,
    close: close,
    isOpen: isOpen,
    isValidSingleCharacter: isValidSingleCharacter,
    resolveCharAvatar: resolveCharAvatar,
    loadSingleCharacters: loadSingleCharacters,
    grantOrderWalletReward: grantOrderWalletReward,
    saveMushroomToBackpack: saveMushroomToBackpack,
    buildForwardCardMessage: buildForwardCardMessage,
    sendCardToCharacter: sendCardToCharacter,
    openForwardModal: openForwardModal,
    formatMushroomGardenCardForLLM: formatMushroomGardenCardForLLM,
    MushroomGardenCardBubble: MushroomGardenCardBubble
  };
});

