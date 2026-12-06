/**
 * Milvus/oc_order_chat_bridge_engine.js
 * 「OC点单 <-> 传讯私聊」名士自主履约与面交/外送双轨联动独立引擎
 *
 * 架构红线：
 * 1. 账本真源、状态机、传讯卡片组件、名士履约 Prompt 与标签解析 100% 独立封装，零膨胀 app.min.js
 * 2. 全程零 Emoji（手绘简约 SVG）、零数据库版本升级、零新增 LLM API 调用
 * 3. 严格幂等锁：deliveredAt 防重复入背包，refundedAt 防重复退款
 * 4. 面交(pickup) 与 外送(delivery) 双轨区分，名士可自主决定发货/备妥/交付/质询/拒单退款/免单/加赠
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.OCOrderChatBridgeEngine = api;
    root.formatOCOrderCardForLLM = api.formatOCOrderCardForLLM;
    if (api.OCOrderChatCardBubble) {
      root.OCOrderChatCardBubble = api.OCOrderChatCardBubble;
    }
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var LEDGER_KEY = "milvus_oc_order_ledger_v1";
  var MAX_LEDGER_SIZE = 60;
  var ACTIVE_WINDOW_HOURS = 48;
  var ACTIVE_STATUSES = {
    pending: true,
    questioning: true,
    shipped: true,
    ready_pickup: true
  };

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function getLS() {
    try { return global.localStorage || null; } catch (_) { return null; }
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function normalizeCharId(id) {
    if (id === undefined || id === null) return "";
    return String(id).replace(/^char_/, "").trim();
  }

  function normalizeOrderNo(no) {
    return String(no || "").replace(/^#/, "").trim().toUpperCase();
  }

  function emitEvent(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function") {
        if (typeof global.CustomEvent === "function") {
          global.dispatchEvent(new global.CustomEvent(name, { detail: detail || {} }));
        } else if (typeof global.Event === "function") {
          global.dispatchEvent(new global.Event(name));
        }
      }
    } catch (_) {}
  }

  // ==================== 1. 跨应用账本真源读写 ====================

  function getLedger() {
    var ls = getLS();
    if (!ls) return {};
    var raw = ls.getItem(LEDGER_KEY);
    if (!raw) return {};
    var parsed = safeJsonParse(raw, {});
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  }

  function saveLedger(map) {
    var ls = getLS();
    if (!ls) return false;
    var keys = Object.keys(map || {});
    if (keys.length > MAX_LEDGER_SIZE) {
      keys.sort(function (a, b) {
        return Number((map[b] && map[b].updatedAt) || 0) - Number((map[a] && map[a].updatedAt) || 0);
      });
      var trimmed = {};
      for (var i = 0; i < MAX_LEDGER_SIZE; i++) {
        trimmed[keys[i]] = map[keys[i]];
      }
      map = trimmed;
    }
    try {
      ls.setItem(LEDGER_KEY, JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getOrderById(orderId) {
    if (!orderId) return null;
    var map = getLedger();
    return map[String(orderId)] || null;
  }

  function findOrderByNo(orderNo, charId, charName) {
    var targetNo = normalizeOrderNo(orderNo);
    if (!targetNo) return null;
    var cid = normalizeCharId(charId);
    var cname = String(charName || "").trim();
    var map = getLedger();
    var list = Object.keys(map).map(function (k) { return map[k]; }).filter(Boolean);
    list.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });

    // 优先精确匹配单号 + 名士
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (normalizeOrderNo(r.orderNo) === targetNo) {
        if ((cid && normalizeCharId(r.charId) === cid) || (cname && r.charName === cname)) {
          return r;
        }
      }
    }
    // 兜底仅按单号匹配
    for (var j = 0; j < list.length; j++) {
      if (normalizeOrderNo(list[j].orderNo) === targetNo) return list[j];
    }
    return null;
  }

  function getActiveOrdersForChar(charId, charName, nowTs) {
    var cid = normalizeCharId(charId);
    var cname = String(charName || "").trim();
    var now = Number(nowTs) || Date.now();
    var map = getLedger();
    var out = [];
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var r = map[keys[i]];
      if (!r || !ACTIVE_STATUSES[r.status]) continue;
      var ageH = (now - Number(r.createdAt || 0)) / 3600000;
      if (ageH > ACTIVE_WINDOW_HOURS) continue;
      var matchId = cid && normalizeCharId(r.charId) === cid;
      var matchName = cname && r.charName && r.charName === cname;
      if (matchId || matchName) out.push(r);
    }
    out.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
    return out.slice(0, 2);
  }

  // ==================== 2. 幂等金库退款 & 背包入库 ====================

  function refundToVaultOnce(rec, reasonLabel) {
    if (!rec || rec.refundedAt > 0) return { refunded: false, amount: 0 };
    var amount = Math.max(0, Math.round(Number(rec.paidPrice) || 0));
    if (amount <= 0) {
      rec.refundedAt = Date.now();
      return { refunded: false, amount: 0 };
    }
    var ls = getLS();
    var cur = 500;
    try {
      var raw = ls && ls.getItem("farm_coins");
      if (raw !== null && raw !== undefined && raw !== "") {
        var p = parseInt(raw, 10);
        if (isFinite(p) && p >= 0) cur = p;
      }
      var nextBal = cur + amount;
      if (ls) ls.setItem("farm_coins", String(nextBal));
    } catch (_) {}

    var desc = "OC点单退款 · " + (rec.shopName || "OC门店") + " (#" + (rec.orderNo || "") + ") · " + (reasonLabel || "原路退回");
    if (typeof global.addTransactionRecord === "function") {
      try { global.addTransactionRecord("income", amount, desc); } catch (_) {}
    } else if (ls) {
      try {
        var arr = safeJsonParse(ls.getItem("wallet_transactions") || "[]", []);
        arr.unshift({
          id: Date.now(),
          type: "income",
          amount: amount,
          source: desc,
          timestamp: new Date().toLocaleString()
        });
        ls.setItem("wallet_transactions", JSON.stringify(arr));
        emitEvent("walletTransactionsUpdated", { amount: amount });
      } catch (_) {}
    }
    rec.refundedAt = Date.now();
    try {
      if (global.CoupleBillSyncEngine && typeof global.CoupleBillSyncEngine.syncOCOrderRefund === "function") {
        global.CoupleBillSyncEngine.syncOCOrderRefund(rec, reasonLabel);
      }
    } catch (_) {}
    return { refunded: true, amount: amount };
  }

  async function deliverToBackpackOnce(rec) {
    if (!rec || rec.deliveredAt > 0) return { delivered: false, count: 0 };
    var items = Array.isArray(rec.items) ? rec.items : [];
    var bonuses = Array.isArray(rec.bonusItems) ? rec.bonusItems : [];
    var toInsert = [];
    var now = Date.now();
    var shopName = rec.shopName || "OC门店";

    items.forEach(function (it, idx) {
      if (!it || !it.name) return;
      var qty = Math.max(1, Math.min(20, parseInt(it.qty || it.quantity || 1, 10) || 1));
      var specStr = String(it.specSummary || it.spec || "").trim().slice(0, 60);
      var desc = specStr
        ? ("规格：" + specStr + "（购自 OC点单「" + shopName + "」）")
        : ("购自 OC点单「" + shopName + "」");
      for (var q = 0; q < qty; q++) {
        toInsert.push({
          id: "oc_deliv_" + now + "_" + idx + "_" + q + "_" + Math.random().toString(36).slice(2, 6),
          name: String(it.name).trim().slice(0, 40),
          price: Math.max(0, Math.round(Number(it.unitPrice || it.price) || 0)),
          merchant: "OC点单 · " + shopName,
          type: String(it.type || "food"),
          spec: specStr,
          description: desc,
          image: typeof it.img === "string" && (it.img.indexOf("http") === 0 || it.img.indexOf("data:image") === 0) ? it.img : "",
          source: "oc_order",
          orderNo: rec.orderNo || "",
          acquiredAt: now + idx
        });
      }
    });

    bonuses.forEach(function (bName, bIdx) {
      var name = String(bName || "").trim().slice(0, 40);
      if (!name) return;
      toInsert.push({
        id: "oc_bonus_" + now + "_" + bIdx + "_" + Math.random().toString(36).slice(2, 6),
        name: name,
        price: 0,
        merchant: "OC点单 · " + shopName + "（店主加赠）",
        type: "gift",
        description: (rec.charName || "店主") + "在订单 #" + (rec.orderNo || "") + " 中额外附赠的私藏心意",
        source: "oc_order_bonus",
        orderNo: rec.orderNo || "",
        acquiredAt: now + 50 + bIdx
      });
    });

    if (toInsert.length > 0 && global.backpackStore && typeof global.backpackStore.addItems === "function") {
      try {
        await global.backpackStore.addItems(toInsert);
        emitEvent("backpackUpdated", { count: toInsert.length, orderId: rec.orderId });
      } catch (e) {
        return { delivered: false, count: 0, error: String((e && e.message) || e) };
      }
    }

    rec.deliveredAt = Date.now();
    return { delivered: true, count: toInsert.length };
  }

  // ==================== 3. 名士解析 & 派发订单回执卡片到传讯 ====================

  function resolveShopOwnerChar(ownerHint, hostChars) {
    var hint = ownerHint || {};
    var hintId = normalizeCharId(hint.ownerCharId || hint.charId || "");
    var hintName = String(hint.ownerCharName || hint.charName || "").trim();
    var hintShop = String(hint.shopName || "").trim();
    var hintProfile = String(hint.profileName || "").trim();
    var list = Array.isArray(hostChars) && hostChars.length > 0 ? hostChars : [];
    if (list.length === 0 && Array.isArray(global.__T8_LIVE_CHATS) && global.__T8_LIVE_CHATS.length > 0) {
      list = global.__T8_LIVE_CHATS;
    }
    if (list.length === 0) {
      var ls = getLS();
      list = safeJsonParse((ls && ls.getItem("t8_chat_list")) || "[]", []);
    }
    var valid = list.filter(function (c) {
      return c && typeof c === "object" && (c.name || c.nickname) && !String(c.id || "").startsWith("group") && c.type !== "group" && c.type !== "decor" && c.type !== "moments";
    });
    function pack(c) {
      return {
        rawId: c.id,
        charId: String(c.id),
        charName: String(c.name || c.nickname),
        rawObj: c
      };
    }
    if (hintId) {
      var byId = valid.find(function (c) { return normalizeCharId(c.id) === hintId; });
      if (byId) return pack(byId);
    }
    if (hintName) {
      var byName = valid.find(function (c) {
        return String(c.name || "").trim() === hintName || String(c.nickname || "").trim() === hintName;
      });
      if (byName) return pack(byName);
    }
    // 兜底模糊匹配：处理「宛城狼营·统帅张绣」或未存 ownerCharId 的旧店铺
    var haystacks = [hintName, hintProfile, hintShop].filter(Boolean);
    for (var hIdx = 0; hIdx < haystacks.length; hIdx++) {
      var hay = haystacks[hIdx];
      var bySub = valid.find(function (c) {
        var n1 = String(c.name || "").trim();
        var n2 = String(c.nickname || "").trim();
        return (n1.length >= 2 && hay.indexOf(n1) !== -1) || (n2.length >= 2 && hay.indexOf(n2) !== -1);
      });
      if (bySub) return pack(bySub);
    }
    return null;
  }

  async function dispatchOrderCardToChat(orderInput) {
    var inp = orderInput || {};
    var charId = normalizeCharId(inp.charId !== undefined && inp.charId !== null ? inp.charId : inp.rawCharId);
    var charName = String(inp.charName || "名士").trim();
    if (!charId) return { ok: false, reason: "missing_char_id" };
    // 严格保留原始主键类型（Number vs String），防止 IndexedDB IDBKeyRange.only 类型不匹配吞消息
    var storageCharId =
      inp.rawCharId !== undefined && inp.rawCharId !== null && inp.rawCharId !== ""
        ? inp.rawCharId
        : (/^\d+$/.test(charId) ? Number(charId) : charId);

    var now = Number(inp.createdAt) || Date.now();
    var orderMode = inp.orderMode === "pickup" ? "pickup" : "delivery";
    var orderId = String(inp.orderId || ("ord_" + now));
    var orderNo = String(inp.orderNo || ("A" + Math.floor(100 + Math.random() * 900)));
    var shopName = String(inp.shopName || "OC门店").trim().slice(0, 32);
    var modeName = String(inp.modeName || (orderMode === "pickup" ? "到店自取" : "外送配送")).trim().slice(0, 20);
    var paidPrice = Math.max(0, Math.round(Number(inp.paidPrice) || 0));
    var currency = String(inp.currency || "五铢 ").slice(0, 12);
    var items = Array.isArray(inp.items) ? inp.items : [];

    var rec = {
      orderId: orderId,
      orderNo: orderNo,
      charId: charId,
      charName: charName,
      shopName: shopName,
      orderMode: orderMode,
      modeName: modeName,
      paidPrice: paidPrice,
      currency: currency,
      items: items,
      remarks: String(inp.remarks || "").trim().slice(0, 100),
      status: "pending",
      statusText: orderMode === "pickup" ? "待店主备货" : "待店主接单",
      ownerNote: "",
      bonusItems: [],
      refundedAt: 0,
      deliveredAt: 0,
      createdAt: now,
      updatedAt: now
    };

    var map = getLedger();
    map[orderId] = rec;
    saveLedger(map);

    var summaryItems = items.map(function (it) { return it.name + "×" + (it.qty || 1); }).join("、").slice(0, 48);
    var cardMsg = {
      id: "oc_ord_card_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "oc_order_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: nowTimeStr(now),
      text: "[OC点单回执] " + shopName + " #" + orderNo + "（" + modeName + "）" + (summaryItems ? "：" + summaryItems : ""),
      content: {
        orderId: orderId,
        orderNo: orderNo,
        shopName: shopName,
        orderMode: orderMode,
        modeName: modeName,
        paidPrice: paidPrice,
        currency: currency,
        items: items,
        remarks: rec.remarks
      }
    };

    // 写入名士主线消息记录（使用严格原始类型的 storageCharId）
    var chStore = global.chatHistoryStore;
    if (chStore) {
      try {
        if (typeof chStore.saveMessage === "function") {
          await chStore.saveMessage(storageCharId, cardMsg);
        } else if (typeof chStore.getMessages === "function" && typeof chStore.saveMessages === "function") {
          var existing = await chStore.getMessages(storageCharId, 1, 99999);
          var arr = Array.isArray(existing) ? existing : (existing && Array.isArray(existing.messages) ? existing.messages : []);
          arr.push(cardMsg);
          await chStore.saveMessages(storageCharId, arr);
        }
      } catch (e) {
        console.warn("[OCOrderBridge] 写入传讯订单卡片失败:", e);
      }
    }

    // 同步兼容旧版 localStorage 聊天记录缓存与会话列表预览
    var ls = getLS();
    var preview = "[OC点单] " + shopName + " #" + orderNo;
    if (ls) {
      try {
        var lsHistKey = "t8_chat_history_" + storageCharId;
        var rawHist = ls.getItem(lsHistKey);
        if (rawHist) {
          var histArr = safeJsonParse(rawHist, null);
          if (Array.isArray(histArr)) {
            histArr.push(cardMsg);
            ls.setItem(lsHistKey, JSON.stringify(histArr));
          }
        }
      } catch (_) {}
      try {
        var rawList = ls.getItem("t8_chat_list");
        if (rawList) {
          var list = safeJsonParse(rawList, null);
          if (Array.isArray(list)) {
            var next = list.map(function (c) {
              return c && normalizeCharId(c.id) === charId
                ? Object.assign({}, c, { lastMessage: preview, lastTime: cardMsg.time, time: cardMsg.time, updatedAt: now })
                : c;
            });
            ls.setItem("t8_chat_list", JSON.stringify(next));
          }
        }
      } catch (_) {}
    }

    // 同步 IndexedDB chatCharacterStore 会话预览
    try {
      if (inp.rawCharObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
        inp.rawCharObj.lastMessage = preview;
        inp.rawCharObj.lastTime = cardMsg.time;
        inp.rawCharObj.time = cardMsg.time;
        inp.rawCharObj.updatedAt = now;
        await global.chatCharacterStore.save(inp.rawCharObj);
      }
    } catch (_) {}

    emitEvent("ocOrderStatusUpdated", { orderId: orderId, record: rec });
    emitEvent("milvusChatMessagesUpdated", { chatId: storageCharId, message: cardMsg });
    try {
      if (global.CoupleBillSyncEngine && typeof global.CoupleBillSyncEngine.syncOCOrderPayment === "function") {
        global.CoupleBillSyncEngine.syncOCOrderPayment(rec);
      }
    } catch (_) {}
    return { ok: true, record: rec, message: cardMsg };
  }

  // ==================== 4. LLM 上下文格式化 & 自主履约 Prompt 注入 ====================

  function formatOCOrderCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    if (!msg || !msg.content) {
      return { role: role, content: "[OC点单回执卡片]" };
    }
    var c = msg.content;
    var live = getOrderById(c.orderId) || {};
    var statusText = live.statusText || (c.orderMode === "pickup" ? "待店主备货" : "待店主接单");
    var itemsText = (Array.isArray(c.items) ? c.items : []).map(function (it) {
      return it.name + (it.specSummary ? "(" + it.specSummary + ")" : "") + "×" + (it.qty || 1);
    }).join("、");
    var modeDesc = c.orderMode === "pickup" ? "到店自取/当面交付" : "外送配送";
    return {
      role: role,
      content: "[用户向你的门店下单 · 单号 #" + (c.orderNo || "") +
        " | 门店：" + (c.shopName || "") +
        " | 交付方式：" + modeDesc + "（" + (c.modeName || "") + "）" +
        " | 商品：" + (itemsText || "若干商品") +
        " | 实付：" + (c.currency || "") + (c.paidPrice || 0) +
        " | 当前状态：" + statusText +
        (c.remarks ? " | 备注：" + c.remarks : "") + "]"
    };
  }

  function buildOrderDecisionPromptBlock(charId, charName, nowTs) {
    var active = getActiveOrdersForChar(charId, charName, nowTs);
    if (!active.length) return "";

    var orderLines = active.map(function (r) {
      var modeText = r.orderMode === "pickup" ? "到店自取/当面交付" : "外送配送";
      var itemsStr = (r.items || []).map(function (it) {
        return it.name + (it.specSummary ? "(" + it.specSummary + ")" : "") + "×" + (it.qty || 1);
      }).join("、");
      return "- 单号 #" + r.orderNo + "（门店：" + r.shopName + " | 方式：" + modeText +
        " | 商品：" + itemsStr + " | 实付：" + r.currency + r.paidPrice +
        " | 当前状态：" + r.statusText + "）";
    });

    var sampleNo = active[0].orderNo;
    var sampleAccept = active[0].orderMode === "pickup"
      ? ("[OC订单:备妥:" + sampleNo + ":东西备好了，过来拿]")
      : ("[OC订单:发货:" + sampleNo + ":已安排人送去]");

    return [
      "",
      "【OC门店名士自主履约指令（隐藏系统协议 · 高优先级）】",
      "用户当前在你的门店有未结案订单：",
      orderLines.join("\n"),
      "你可以完全按照自己的人设、当下心情与对话内容，自主决定如何处理这笔订单（绝不强迫必须答应！可以先质问为什么买这个、调侃、拒单退款，也可以爽快发货、约对方当面来取，甚至偏心免单或加赠）。",
      "【强制输出规则】：只要你本轮回复中对这笔订单作出了任何表态（无论是同意发货/备货、扣单质问、拒绝退单、亲手交付、免单还是加赠），你【必须】在整段回复的最末尾单独另起一行附带对应隐形控制标签（系统会自动剥离，用户看不到方括号本身，但只有带上标签才会真正联动修改订单状态与金库/背包）：",
      "- 外送发货：[OC订单:发货:单号:12字以内简短批注]",
      "- 面交备妥（约对方当面来取）：[OC订单:备妥:单号:12字以内简短批注]",
      "- 直接交付/已亲手交到对方手上（立即入对方背包）：[OC订单:交付:单号:12字以内简短批注]",
      "- 扣单质问（暂不发货，等对方解释）：[OC订单:质询:单号:12字以内理由]",
      "- 拒单并全额退款：[OC订单:拒单:单号:12字以内理由]",
      "- 偏心免单（退回实付款并自动放行发货/备妥）：[OC订单:免单:单号:12字以内批注]",
      "- 额外加赠一份小礼（可与上述动作同时使用）：[OC订单:加赠:单号:赠品名称]",
      "示例（仅示意格式，按你自己的口吻决定动作）：" + sampleAccept,
      ""
    ].join("\n");
  }

  // ==================== 5. AI 回复标签解析与真实副作用执行 ====================

  var TAG_REGEX = /\[OC订单[:：](发货|备妥|交付|质询|拒单|免单|加赠)[:：]([^:\]：]+)(?:[:：]([^\]]*))?\]/g;

  async function parseAndApplyOrderDecision(replyText, charId, charName) {
    var raw = String(replyText || "");
    if (!raw || raw.indexOf("OC订单") === -1) {
      return { cleanedText: raw, appliedActions: [], systemNotices: [] };
    }

    var matches = [];
    var m;
    TAG_REGEX.lastIndex = 0;
    while ((m = TAG_REGEX.exec(raw)) !== null) {
      matches.push({
        action: m[1],
        orderNo: normalizeOrderNo(m[2]),
        note: String(m[3] || "").trim().slice(0, 60)
      });
    }

    var cleanedText = raw.replace(TAG_REGEX, "").replace(/\n{3,}/g, "\n\n").trim();
    if (matches.length === 0) {
      return { cleanedText: cleanedText, appliedActions: [], systemNotices: [] };
    }

    var map = getLedger();
    var appliedActions = [];
    var systemNotices = [];
    var actor = String(charName || "店主").trim();

    for (var i = 0; i < matches.length; i++) {
      var item = matches[i];
      var found = findOrderByNo(item.orderNo, charId, charName);
      if (!found) continue;
      var rec = map[found.orderId] || found;
      var now = Date.now();
      var act = item.action;
      var note = item.note;

      if (act === "加赠") {
        if (note) {
          if (!Array.isArray(rec.bonusItems)) rec.bonusItems = [];
          if (rec.bonusItems.indexOf(note) === -1) {
            rec.bonusItems.push(note);
            rec.updatedAt = now;
            // 若订单已经交付，则立即单独把加赠品送入背包
            if (rec.deliveredAt > 0 && global.backpackStore && typeof global.backpackStore.addItems === "function") {
              try {
                await global.backpackStore.addItems([{
                  id: "oc_bonus_late_" + now,
                  name: note,
                  price: 0,
                  merchant: "OC点单 · " + (rec.shopName || "OC门店") + "（店主加赠）",
                  type: "gift",
                  description: actor + "在订单 #" + rec.orderNo + " 中额外附赠",
                  source: "oc_order_bonus",
                  orderNo: rec.orderNo,
                  acquiredAt: now
                }]);
                emitEvent("backpackUpdated", { count: 1, orderId: rec.orderId });
              } catch (_) {}
            }
            systemNotices.push(actor + "为订单 #" + rec.orderNo + " 额外加赠了「" + note + "」");
            try {
              if (global.CoupleBillSyncEngine && typeof global.CoupleBillSyncEngine.syncOCOrderBonusNote === "function") {
                global.CoupleBillSyncEngine.syncOCOrderBonusNote(rec, note);
              }
            } catch (_) {}
            appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, note: note });
          }
        }
      } else if (act === "质询") {
        if (rec.status !== "completed" && rec.status !== "rejected") {
          rec.status = "questioning";
          rec.statusText = "店主质询中";
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          systemNotices.push(actor + "暂扣了订单 #" + rec.orderNo + (note ? "（" + note + "）" : ""));
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, note: note });
        }
      } else if (act === "发货") {
        if (rec.status !== "completed" && rec.status !== "rejected") {
          rec.status = "shipped";
          rec.statusText = "已发货 · 配送中";
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          systemNotices.push(actor + "已为订单 #" + rec.orderNo + " 安排发货" + (note ? "（" + note + "）" : ""));
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, note: note });
        }
      } else if (act === "备妥") {
        if (rec.status !== "completed" && rec.status !== "rejected") {
          rec.status = "ready_pickup";
          rec.statusText = "已备妥 · 待面交";
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          systemNotices.push(actor + "已备妥订单 #" + rec.orderNo + "，待当面交付" + (note ? "（" + note + "）" : ""));
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, note: note });
        }
      } else if (act === "交付") {
        if (rec.status !== "rejected") {
          rec.status = "completed";
          rec.statusText = rec.orderMode === "pickup" ? "已当面交付 · 入囊" : "已签收 · 入囊";
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          var delivRes = await deliverToBackpackOnce(rec);
          systemNotices.push(
            "订单 #" + rec.orderNo + " 已交付完成" + (delivRes.delivered ? "，商品已存入小手机背包" : "")
          );
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, deliveredCount: delivRes.count });
        }
      } else if (act === "拒单") {
        if (rec.status !== "completed" && rec.status !== "rejected") {
          rec.status = "rejected";
          rec.statusText = "已拒单 · 已退款";
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          var refRes = refundToVaultOnce(rec, "店主拒单" + (note ? "：" + note : ""));
          systemNotices.push(
            actor + "拒绝了订单 #" + rec.orderNo +
            (refRes.refunded ? "，已自动全额退款 " + rec.currency + refRes.amount + " 至我的金库" : "")
          );
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, refunded: refRes.refunded, amount: refRes.amount });
        }
      } else if (act === "免单") {
        if (rec.status !== "rejected") {
          var freeRes = refundToVaultOnce(rec, "店主偏心免单");
          if (rec.status === "pending" || rec.status === "questioning") {
            if (rec.orderMode === "pickup") {
              rec.status = "ready_pickup";
              rec.statusText = "已免单 · 待面交";
            } else {
              rec.status = "shipped";
              rec.statusText = "已免单 · 配送中";
            }
          }
          if (note) rec.ownerNote = note;
          rec.updatedAt = now;
          systemNotices.push(
            actor + "为订单 #" + rec.orderNo + " 免单" +
            (freeRes.refunded ? "（已退回 " + rec.currency + freeRes.amount + " 至我的金库）" : "")
          );
          appliedActions.push({ action: act, orderId: rec.orderId, orderNo: rec.orderNo, refunded: freeRes.refunded, amount: freeRes.amount });
        }
      }

      map[rec.orderId] = rec;
      saveLedger(map);
      emitEvent("ocOrderStatusUpdated", { orderId: rec.orderId, record: rec });
    }

    var systemMessages = [];
    if (systemNotices.length > 0) {
      var baseTs = Date.now() + 80;
      var resolvedKey =
        charId !== undefined && charId !== null && charId !== ""
          ? (typeof charId === "number" ? charId : (/^\d+$/.test(String(charId)) ? Number(charId) : String(charId)))
          : "";
      for (var sIdx = 0; sIdx < systemNotices.length; sIdx++) {
        var sysMsg = {
          id: "oc_ord_sys_" + baseTs + "_" + sIdx + "_" + Math.random().toString(36).slice(2, 5),
          type: "narration",
          tap: true,
          isMe: false,
          timestamp: baseTs + sIdx,
          time: nowTimeStr(baseTs + sIdx),
          text: systemNotices[sIdx]
        };
        systemMessages.push(sysMsg);
        if (resolvedKey !== "" && global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
          try {
            await global.chatHistoryStore.saveMessage(resolvedKey, sysMsg);
          } catch (_) {}
        }
      }
    }

    return {
      cleanedText: cleanedText,
      appliedActions: appliedActions,
      systemNotices: systemNotices,
      systemMessages: systemMessages
    };
  }

  // ==================== 6. 用户侧安全动作（确认收货入囊 / 撤单退款） ====================

  async function confirmOrderDeliveryByUser(orderId) {
    var map = getLedger();
    var rec = map[String(orderId)];
    if (!rec) return { ok: false, message: "未找到该订单记录" };
    if (rec.status === "rejected") return { ok: false, message: "该订单已拒单退款，无法收货" };
    if (rec.status === "completed" && rec.deliveredAt > 0) {
      return { ok: true, alreadyCompleted: true, record: rec };
    }
    rec.status = "completed";
    rec.statusText = rec.orderMode === "pickup" ? "已当面取货 · 入囊" : "已确认收货 · 入囊";
    rec.updatedAt = Date.now();
    var delivRes = await deliverToBackpackOnce(rec);
    map[rec.orderId] = rec;
    saveLedger(map);
    emitEvent("ocOrderStatusUpdated", { orderId: rec.orderId, record: rec });
    return { ok: true, record: rec, deliveredCount: delivRes.count };
  }

  function cancelAndRefundOrderByUser(orderId) {
    var map = getLedger();
    var rec = map[String(orderId)];
    if (!rec) return { ok: false, message: "未找到该订单记录" };
    if (rec.status === "completed" || rec.deliveredAt > 0) {
      return { ok: false, message: "订单已交付入囊，无法撤销退款" };
    }
    if (rec.status === "rejected") {
      return { ok: true, alreadyRefunded: true, record: rec };
    }
    rec.status = "rejected";
    rec.statusText = "已撤单 · 已退款";
    rec.ownerNote = rec.ownerNote || "用户主动撤销订单";
    rec.updatedAt = Date.now();
    var refRes = refundToVaultOnce(rec, "用户主动撤单");
    map[rec.orderId] = rec;
    saveLedger(map);
    emitEvent("ocOrderStatusUpdated", { orderId: rec.orderId, record: rec });
    return { ok: true, record: rec, refunded: refRes.refunded, amount: refRes.amount };
  }

  // ==================== 7. 传讯私聊手绘简约 SVG 订单回执卡片气泡 ====================

  function createReceiptSvg(h) {
    return h("svg", {
      width: 15, height: 15, viewBox: "0 0 24 24", fill: "none",
      stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round",
      style: { flexShrink: 0 }
    },
      h("path", { d: "M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z" }),
      h("path", { d: "M9 8.5h6M9 12h6M9 15.5h3.5" })
    );
  }

  var OCOrderChatCardBubble = function (props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var msg = props && props.msg;
    var content = (msg && msg.content) || {};
    var orderId = content.orderId || "";

    var statePair = React.useState(function () {
      return getOrderById(orderId) || null;
    });
    var liveRec = statePair[0];
    var setLiveRec = statePair[1];

    var busyPair = React.useState(false);
    var busy = busyPair[0];
    var setBusy = busyPair[1];

    React.useEffect(function () {
      if (!orderId) return;
      var sync = function () {
        var latest = getOrderById(orderId);
        if (latest) setLiveRec(Object.assign({}, latest));
      };
      sync();
      if (typeof global.addEventListener === "function") {
        global.addEventListener("ocOrderStatusUpdated", sync);
        return function () { global.removeEventListener("ocOrderStatusUpdated", sync); };
      }
    }, [orderId]);

    var rec = liveRec || content;
    var status = rec.status || "pending";
    var statusText = rec.statusText || (rec.orderMode === "pickup" ? "待店主备货" : "待店主接单");
    var isPickup = rec.orderMode === "pickup";
    var items = Array.isArray(rec.items) ? rec.items : [];
    var bonuses = Array.isArray(rec.bonusItems) ? rec.bonusItems : [];

    var badgeStyleMap = {
      pending: { bg: "#FEF3C7", color: "#92400E", border: "#FDE68A" },
      questioning: { bg: "#FFEDD5", color: "#9A3412", border: "#FED7AA" },
      shipped: { bg: "#E0F2FE", color: "#075985", border: "#BAE6FD" },
      ready_pickup: { bg: "#ECFDF5", color: "#065F46", border: "#A7F3D0" },
      completed: { bg: "#F1F5F9", color: "#475569", border: "#E2E8F0" },
      rejected: { bg: "#FFE4E6", color: "#9F1239", border: "#FECDD3" }
    };
    var bs = badgeStyleMap[status] || badgeStyleMap.pending;

    var handleConfirm = async function () {
      if (busy || !orderId) return;
      setBusy(true);
      try {
        await confirmOrderDeliveryByUser(orderId);
      } finally {
        setBusy(false);
      }
    };

    var handleCancel = function () {
      if (busy || !orderId) return;
      if (typeof global.confirm === "function") {
        if (!global.confirm("确定撤销订单 #" + (rec.orderNo || "") + " 并全额退款至我的金库吗？")) return;
      }
      cancelAndRefundOrderByUser(orderId);
    };

    return h("div", {
      style: {
        width: "248px",
        maxWidth: "74vw",
        background: "#FFFFFF",
        borderRadius: "14px",
        border: "1px solid rgba(15,23,42,0.10)",
        boxShadow: "0 4px 16px rgba(15,23,42,0.06)",
        overflow: "hidden",
        color: "#0F172A",
        fontSize: "12px",
        lineHeight: "1.45"
      }
    },
      // 顶栏
      h("div", {
        style: {
          padding: "10px 12px 8px",
          background: "#0F172A",
          color: "#F8FAFC",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px"
        }
      },
        h("div", { style: { display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } },
          createReceiptSvg(h),
          h("span", { style: { fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, rec.shopName || "OC门店")
        ),
        h("span", {
          style: {
            fontSize: "10px",
            padding: "2px 6px",
            borderRadius: "999px",
            background: "rgba(255,255,255,0.14)",
            color: "#E2E8F0",
            whiteSpace: "nowrap",
            flexShrink: 0
          }
        }, isPickup ? "到店面交" : "外送配送")
      ),
      // 正文
      h("div", { style: { padding: "10px 12px", display: "flex", flexDirection: "column", gap: "8px" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" } },
          h("span", { style: { fontSize: "10.5px", color: "#64748B", fontFamily: "monospace" } }, "#" + (rec.orderNo || "")),
          h("span", {
            style: {
              fontSize: "10.5px",
              fontWeight: 700,
              padding: "2px 7px",
              borderRadius: "999px",
              background: bs.bg,
              color: bs.color,
              border: "1px solid " + bs.border,
              whiteSpace: "nowrap"
            }
          }, statusText)
        ),
        h("div", { style: { display: "flex", flexDirection: "column", gap: "4px", borderTop: "1px dashed #E2E8F0", paddingTop: "7px" } },
          items.slice(0, 4).map(function (it, idx) {
            return h("div", { key: idx, style: { display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "11.5px" } },
              h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#1E293B", fontWeight: 600 } }, it.name),
              h("span", { style: { color: "#64748B", flexShrink: 0 } }, "×" + (it.qty || 1))
            );
          }),
          bonuses.length > 0 ? h("div", {
            style: { fontSize: "11px", color: "#B45309", background: "#FFFBEB", padding: "3px 6px", borderRadius: "6px", marginTop: "2px" }
          }, "店主加赠：" + bonuses.join("、")) : null
        ),
        rec.ownerNote ? h("div", {
          style: { fontSize: "11px", color: "#475569", background: "#F8FAFC", borderLeft: "2px solid #0F172A", padding: "4px 7px", borderRadius: "0 6px 6px 0" }
        }, "批注：" + rec.ownerNote) : null,
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #F1F5F9", paddingTop: "7px" } },
          h("span", { style: { fontSize: "11px", color: "#64748B" } }, rec.refundedAt > 0 ? "已退回金库" : "实付金库"),
          h("span", { style: { fontSize: "13px", fontWeight: 800, color: "#0F172A" } }, (rec.currency || "") + (rec.paidPrice || 0))
        ),
        // 动态操作栏
        (status === "shipped" || status === "ready_pickup") ? h("button", {
          type: "button",
          disabled: busy,
          onClick: handleConfirm,
          style: {
            width: "100%",
            border: "none",
            borderRadius: "8px",
            padding: "7px 10px",
            background: "#0F172A",
            color: "#FFFFFF",
            fontSize: "11.5px",
            fontWeight: 700,
            cursor: "pointer"
          }
        }, isPickup ? "确认当面取货并入背包" : "确认收货并入背包") : null,
        (status === "pending" || status === "questioning") ? h("button", {
          type: "button",
          onClick: handleCancel,
          style: {
            width: "100%",
            border: "1px solid #FECDD3",
            borderRadius: "8px",
            padding: "6px 10px",
            background: "#FFF1F2",
            color: "#BE123C",
            fontSize: "11px",
            fontWeight: 600,
            cursor: "pointer"
          }
        }, "撤单并原路退款") : null
      )
    );
  };

  return {
    version: "1.0.0",
    LEDGER_KEY: LEDGER_KEY,
    getLedger: getLedger,
    getOrderById: getOrderById,
    findOrderByNo: findOrderByNo,
    getActiveOrdersForChar: getActiveOrdersForChar,
    resolveShopOwnerChar: resolveShopOwnerChar,
    dispatchOrderCardToChat: dispatchOrderCardToChat,
    formatOCOrderCardForLLM: formatOCOrderCardForLLM,
    buildOrderDecisionPromptBlock: buildOrderDecisionPromptBlock,
    parseAndApplyOrderDecision: parseAndApplyOrderDecision,
    confirmOrderDeliveryByUser: confirmOrderDeliveryByUser,
    cancelAndRefundOrderByUser: cancelAndRefundOrderByUser,
    OCOrderChatCardBubble: OCOrderChatCardBubble
  };
});

