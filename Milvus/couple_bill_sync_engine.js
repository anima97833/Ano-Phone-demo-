/**
 * Milvus/couple_bill_sync_engine.js
 * 「OC点单 / 跨应用资金流 <-> 情侣空间 · 共同记账（双方账本）」独立实时联动引擎
 *
 * 架构红线：
 * 1. 核心双边复式记账、幂等去重、本地日期格式化与外部刷新广播 100% 独立封装
 * 2. 全程零 Emoji、零数据库版本升级、零新增 LLM API 调用
 * 3. 与情侣空间 t9_bills_${charId} ({ userBills, taBills }) 100% 原生结构兼容
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CoupleBillSyncEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var MAX_BILLS_PER_SIDE = 120;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function getLS() {
    try { return global.localStorage || null; } catch (_) { return null; }
  }

  function normalizeCharId(charId) {
    if (charId === undefined || charId === null) return "";
    return String(charId).replace(/^char_/, "").trim();
  }

  function formatLocalDateYmd(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function getActiveUserName() {
    var ls = getLS();
    if (!ls) return "广陵王";
    try {
      var list = safeJsonParse(ls.getItem("user_personas") || "[]", []);
      var activeId = ls.getItem("active_persona_id") || ls.getItem("active_user_persona_id") || "";
      if (Array.isArray(list) && list.length > 0) {
        var hit = activeId ? list.find(function (p) { return p && String(p.id) === String(activeId); }) : null;
        var chosen = hit || list[0];
        if (chosen && chosen.name && String(chosen.name).trim()) {
          return String(chosen.name).trim();
        }
      }
    } catch (_) {}
    return "广陵王";
  }

  function emitSyncEvents(charIdStr, detail) {
    try {
      if (typeof global.dispatchEvent !== "function") return;
      var payload = Object.assign({ charId: charIdStr }, detail || {});
      if (typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("couple_bills_external_sync", { detail: payload }));
        global.dispatchEvent(new global.CustomEvent("couple_bills_updated", { detail: payload }));
      } else if (typeof global.Event === "function") {
        global.dispatchEvent(new global.Event("couple_bills_external_sync"));
        global.dispatchEvent(new global.Event("couple_bills_updated"));
      }
    } catch (_) {}
  }

  function readBillsForChar(charId) {
    var cid = normalizeCharId(charId);
    if (!cid) return { userBills: [], taBills: [] };
    var ls = getLS();
    if (!ls) return { userBills: [], taBills: [] };
    var raw = ls.getItem("t9_bills_" + cid);
    if (!raw) return { userBills: [], taBills: [] };
    var parsed = safeJsonParse(raw, null);
    if (!parsed || typeof parsed !== "object") return { userBills: [], taBills: [] };
    return {
      userBills: Array.isArray(parsed.userBills) ? parsed.userBills : [],
      taBills: Array.isArray(parsed.taBills) ? parsed.taBills : []
    };
  }

  function writeBillsForChar(charId, userBills, taBills, detail) {
    var cid = normalizeCharId(charId);
    var ls = getLS();
    if (!cid || !ls) return false;
    var nextUser = Array.isArray(userBills) ? userBills.slice(0, MAX_BILLS_PER_SIDE) : [];
    var nextTa = Array.isArray(taBills) ? taBills.slice(0, MAX_BILLS_PER_SIDE) : [];
    try {
      ls.setItem("t9_bills_" + cid, JSON.stringify({
        userBills: nextUser,
        taBills: nextTa
      }));
      emitSyncEvents(cid, detail);
      return true;
    } catch (_) {
      return false;
    }
  }

  function hasSyncKey(list, syncKey) {
    if (!syncKey || !Array.isArray(list)) return false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].syncKey === syncKey) return true;
    }
    return false;
  }

  /**
   * 通用双边复式记账原语
   */
  function recordBilateralFlow(opts) {
    var o = opts || {};
    var cid = normalizeCharId(o.charId);
    if (!cid) return { ok: false, reason: "missing_char_id" };

    var taAmount = Number(o.taAmount || 0);
    var userAmount = Number(o.userAmount || 0);
    if (taAmount <= 0 && userAmount <= 0) {
      return { ok: false, reason: "zero_amount" };
    }

    var syncKey = String(o.syncKey || "").trim();
    var dateStr = String(o.date || formatLocalDateYmd(o.timestamp || Date.now()));
    var now = Number(o.timestamp) || Date.now();
    var data = readBillsForChar(cid);
    var taAdded = false;
    var userAdded = false;

    if (taAmount > 0 && (!syncKey || !hasSyncKey(data.taBills, syncKey))) {
      data.taBills.unshift({
        id: "cb_ta_" + now + "_" + Math.random().toString(36).slice(2, 6),
        type: o.taType === "expense" ? "expense" : "income",
        category: String(o.taCategory || "门店入账").trim().slice(0, 48),
        amount: Math.round(taAmount * 100) / 100,
        date: dateStr,
        note: String(o.taNote || "").trim().slice(0, 120),
        source: String(o.source || "oc_order_sync"),
        syncKey: syncKey,
        orderId: String(o.orderId || "")
      });
      taAdded = true;
    }

    if (userAmount > 0 && (!syncKey || !hasSyncKey(data.userBills, syncKey))) {
      data.userBills.unshift({
        id: "cb_me_" + now + "_" + Math.random().toString(36).slice(2, 6),
        type: o.userType === "income" ? "income" : "expense",
        category: String(o.userCategory || "门店消费").trim().slice(0, 48),
        amount: Math.round(userAmount * 100) / 100,
        date: dateStr,
        note: String(o.userNote || "").trim().slice(0, 120),
        source: String(o.source || "oc_order_sync"),
        syncKey: syncKey,
        orderId: String(o.orderId || "")
      });
      userAdded = true;
    }

    if (!taAdded && !userAdded) {
      return { ok: true, skippedDuplicate: true };
    }

    writeBillsForChar(cid, data.userBills, data.taBills, { syncKey: syncKey });
    return { ok: true, taAdded: taAdded, userAdded: userAdded, date: dateStr };
  }

  function buildItemsBrief(items) {
    if (!Array.isArray(items) || items.length === 0) return "店内点单";
    var names = items.slice(0, 2).map(function (it) {
      return String((it && it.name) || "").trim() + ((it && Number(it.qty) > 1) ? ("×" + it.qty) : "");
    }).filter(Boolean);
    var text = names.join("、");
    if (items.length > 2) text += "等";
    return text || "店内点单";
  }

  /**
   * 1. OC 门店下单支付 -> 对方账本入账 income + 己方账本消费 expense
   */
  function syncOCOrderPayment(orderRec) {
    if (!orderRec || !orderRec.charId) return { ok: false, reason: "no_char" };
    var amount = Math.max(0, Math.round(Number(orderRec.paidPrice) || 0));
    if (amount <= 0) return { ok: false, reason: "zero_amount" };

    var shopName = String(orderRec.shopName || "OC门店").trim();
    var charName = String(orderRec.charName || "TA").trim();
    var userName = getActiveUserName();
    var modeLabel = orderRec.modeName || (orderRec.orderMode === "pickup" ? "到店面交" : "外送配送");
    var brief = buildItemsBrief(orderRec.items);
    var orderNo = String(orderRec.orderNo || "").trim();

    return recordBilateralFlow({
      charId: orderRec.charId,
      charName: charName,
      userName: userName,
      taType: "income",
      taAmount: amount,
      taCategory: "「" + shopName + "」入账 · " + brief,
      taNote: "单号 #" + orderNo + " · 顾客：" + userName + "（" + modeLabel + "）",
      userType: "expense",
      userAmount: amount,
      userCategory: "「" + shopName + "」消费 · " + brief,
      userNote: "单号 #" + orderNo + " · 支付给 " + charName + "（" + modeLabel + "）",
      source: "oc_order_payment",
      syncKey: "oc_pay_" + String(orderRec.orderId || orderNo),
      orderId: orderRec.orderId,
      timestamp: orderRec.createdAt || Date.now()
    });
  }

  /**
   * 2. OC 门店拒单退款 / 免单 / 撤单 -> 对方账本返款 expense + 己方账本退款 income
   */
  function syncOCOrderRefund(orderRec, reasonLabel) {
    if (!orderRec || !orderRec.charId) return { ok: false, reason: "no_char" };
    var amount = Math.max(0, Math.round(Number(orderRec.paidPrice) || 0));
    if (amount <= 0) return { ok: false, reason: "zero_amount" };

    var shopName = String(orderRec.shopName || "OC门店").trim();
    var charName = String(orderRec.charName || "TA").trim();
    var userName = getActiveUserName();
    var orderNo = String(orderRec.orderNo || "").trim();
    var reason = String(reasonLabel || "退单返款").trim();

    return recordBilateralFlow({
      charId: orderRec.charId,
      charName: charName,
      userName: userName,
      taType: "expense",
      taAmount: amount,
      taCategory: "「" + shopName + "」返款 · #" + orderNo,
      taNote: reason + "（退回 " + userName + "）",
      userType: "income",
      userAmount: amount,
      userCategory: "「" + shopName + "」退款 · #" + orderNo,
      userNote: reason + "（来自 " + charName + "）",
      source: "oc_order_refund",
      syncKey: "oc_refund_" + String(orderRec.orderId || orderNo),
      orderId: orderRec.orderId,
      timestamp: Date.now()
    });
  }

  /**
   * 3. 店主加赠 -> 在原订单账单 note 追加赠品记录，不虚增金额
   */
  function syncOCOrderBonusNote(orderRec, bonusName) {
    if (!orderRec || !orderRec.charId || !bonusName) return { ok: false };
    var cid = normalizeCharId(orderRec.charId);
    var payKey = "oc_pay_" + String(orderRec.orderId || orderRec.orderNo || "");
    var data = readBillsForChar(cid);
    var changed = false;
    var cleanBonus = String(bonusName).trim().slice(0, 32);

    data.taBills.forEach(function (b) {
      if (b && b.syncKey === payKey && String(b.note || "").indexOf(cleanBonus) === -1) {
        b.note = (b.note ? b.note + " · " : "") + "另赠：" + cleanBonus;
        changed = true;
      }
    });
    data.userBills.forEach(function (b) {
      if (b && b.syncKey === payKey && String(b.note || "").indexOf(cleanBonus) === -1) {
        b.note = (b.note ? b.note + " · " : "") + "获赠：" + cleanBonus;
        changed = true;
      }
    });

    if (changed) {
      writeBillsForChar(cid, data.userBills, data.taBills, { syncKey: payKey, bonus: cleanBonus });
    }
    return { ok: changed };
  }

  /**
   * 4. OC 门店券包购买 / 会员礼遇兑换 -> 同步双方当日账本
   */
  function syncOCShopPerkPayment(opts) {
    var o = opts || {};
    if (!o.charId) return { ok: false, reason: "no_char" };
    var amount = Math.max(0, Math.round(Number(o.amount) || 0));
    if (amount <= 0) return { ok: false, reason: "zero_amount" };

    var shopName = String(o.shopName || "OC门店").trim();
    var charName = String(o.charName || "TA").trim();
    var userName = getActiveUserName();
    var summary = String(o.summary || "会员礼遇兑换").trim();
    var txId = String(o.txId || ("perk_" + Date.now()));

    return recordBilateralFlow({
      charId: o.charId,
      charName: charName,
      userName: userName,
      taType: "income",
      taAmount: amount,
      taCategory: "「" + shopName + "」礼遇入账",
      taNote: summary + "（来自 " + userName + "）",
      userType: "expense",
      userAmount: amount,
      userCategory: "「" + shopName + "」礼遇消费",
      userNote: summary + "（支付给 " + charName + "）",
      source: "oc_shop_perk",
      syncKey: "oc_perk_" + txId,
      timestamp: Date.now()
    });
  }

  /**
   * 5. 打开情侣空间共同记账时，自动将 milvus_oc_order_ledger_v1 中该名士的历史/今日 OC 订单幂等补录到双方账本
   */
  function reconcileLedgerToCoupleBills(charId, charName) {
    var cid = normalizeCharId(charId);
    var cname = String(charName || "").trim();
    if (!cid) return { ok: false, syncedCount: 0 };
    var ls = getLS();
    if (!ls) return { ok: false, syncedCount: 0 };
    var ledger = safeJsonParse(ls.getItem("milvus_oc_order_ledger_v1") || "{}", {});
    if (!ledger || typeof ledger !== "object") return { ok: true, syncedCount: 0 };

    var keys = Object.keys(ledger);
    var syncedCount = 0;
    for (var i = 0; i < keys.length; i++) {
      var rec = ledger[keys[i]];
      if (!rec) continue;
      var recCid = normalizeCharId(rec.charId);
      var matchId = recCid && recCid === cid;
      var matchName = cname && rec.charName && String(rec.charName).trim() === cname;
      if (!matchId && !matchName) continue;

      var normalizedRec = Object.assign({}, rec, { charId: cid });
      var payRes = syncOCOrderPayment(normalizedRec);
      if (payRes && payRes.ok && !payRes.skippedDuplicate) syncedCount++;
      if (Array.isArray(rec.bonusItems)) {
        for (var bIdx = 0; bIdx < rec.bonusItems.length; bIdx++) {
          syncOCOrderBonusNote(normalizedRec, rec.bonusItems[bIdx]);
        }
      }
      if (Number(rec.refundedAt || 0) > 0) {
        var refRes = syncOCOrderRefund(normalizedRec, rec.ownerNote || (rec.status === "rejected" ? "退单返款" : "店主免单"));
        if (refRes && refRes.ok && !refRes.skippedDuplicate) syncedCount++;
      }
    }
    return { ok: true, syncedCount: syncedCount };
  }

  return {
    version: "1.0.1",
    formatLocalDateYmd: formatLocalDateYmd,
    readBillsForChar: readBillsForChar,
    recordBilateralFlow: recordBilateralFlow,
    syncOCOrderPayment: syncOCOrderPayment,
    syncOCOrderRefund: syncOCOrderRefund,
    syncOCOrderBonusNote: syncOCOrderBonusNote,
    syncOCShopPerkPayment: syncOCShopPerkPayment,
    reconcileLedgerToCoupleBills: reconcileLedgerToCoupleBills
  };
});

