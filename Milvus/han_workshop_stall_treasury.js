/**
 * Milvus/han_workshop_stall_treasury.js (v1.0)
 * 「东汉夜市摊 · 单场收摊结算入库引擎」（独立模块，零 Emoji，零改动 app.min.js）
 *
 * 规则：
 *  1. 进入东汉夜市摊开启单场会话 beginSession()，营业中每成交一单仅累加至本场账本，绝不刷屏写碎账。
 *  2. 退出东汉夜市摊时 settleSession() 一次性将本场总营收加进 localStorage["farm_coins"]，
 *     并严格调用 window.addTransactionRecord("income", totalEarned, source) 写入「我的金库 -> 收支明细」。
 *  3. 双重幂等锁（内存 settled + 立即清除 pending_session 草稿），杜绝重复入账。
 *  4. 崩溃/强刷防丢账：每单持久化轻草稿，绑定 pagehide 自动结算；若强杀未及结算，下次启动自动补结入库。
 * 导出：window.HanWorkshopStallTreasury
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_STALL_TREASURY_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_STALL_TREASURY_LOADED__ = true;

  var PENDING_KEY = "milvus_stall_pending_session_v1";
  var COINS_KEY = "farm_coins";
  var TX_KEY = "wallet_transactions";

  var activeSession = null;

  function readPending() {
    try {
      if (!global.localStorage) return null;
      var raw = global.localStorage.getItem(PENDING_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && typeof obj === "object") ? obj : null;
    } catch (_) {
      return null;
    }
  }

  function writePending(sess) {
    try {
      if (!global.localStorage) return;
      if (!sess) {
        global.localStorage.removeItem(PENDING_KEY);
      } else {
        global.localStorage.setItem(PENDING_KEY, JSON.stringify(sess));
      }
    } catch (_) {}
  }

  function parseCleanAmount(saleRec) {
    if (!saleRec || typeof saleRec !== "object") return 0;
    var raw = saleRec.totalPaid !== undefined ? saleRec.totalPaid
      : (saleRec.paid !== undefined ? saleRec.paid
      : (saleRec.revenue !== undefined ? saleRec.revenue
      : (saleRec.amount !== undefined ? saleRec.amount : undefined)));
    if (raw === undefined && saleRec.basePrice !== undefined) {
      var base = Math.max(0, Number(saleRec.basePrice) || 0);
      var tipRaw = saleRec.tipAmount !== undefined ? saleRec.tipAmount : saleRec.systemTip;
      var tip = Math.max(0, Number(tipRaw) || 0);
      raw = base + tip;
    }
    if (raw === undefined && saleRec.price !== undefined) {
      raw = saleRec.price;
    }
    var num = Math.round(Number(raw) || 0);
    if (!isFinite(num) || num <= 0) return 0;
    return Math.min(num, 999999);
  }

  function extractItemName(saleRec) {
    if (!saleRec || typeof saleRec !== "object") return "";
    return String(
      saleRec.itemName || saleRec.dishName || saleRec.drinkName ||
      saleRec.skewerName || saleRec.name || saleRec.title || ""
    ).trim().slice(0, 16);
  }

  function buildTopItemsText(itemCounts) {
    if (!itemCounts || typeof itemCounts !== "object") return "";
    var entries = Object.keys(itemCounts)
      .map(function (k) { return [k, Number(itemCounts[k]) || 0]; })
      .filter(function (pair) { return pair[0] && pair[1] > 0; })
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 2);
    if (!entries.length) return "";
    return "，招牌：" + entries.map(function (p) { return p[0]; }).join("、");
  }

  function showSettleToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      var prev = global.document.getElementById("milvus-stall-treasury-toast");
      if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
      var el = global.document.createElement("div");
      el.id = "milvus-stall-treasury-toast";
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100050;background:rgba(46,35,28,0.92);color:#FAF4E8;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.22);border:1px solid rgba(214,162,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.35s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2600);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3050);
    } catch (_) {}
  }

  function creditTreasury(amount, sourceText) {
    var cleanAmt = Math.max(0, Math.round(Number(amount) || 0));
    if (cleanAmt <= 0) return { ok: false, amount: 0, nextBalance: null };
    var cur = 500;
    try {
      if (global.localStorage) {
        var parsed = parseInt(global.localStorage.getItem(COINS_KEY) || "500", 10);
        cur = isFinite(parsed) ? parsed : 500;
      }
    } catch (_) {
      cur = 500;
    }
    var nextBalance = cur + cleanAmt;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(COINS_KEY, String(nextBalance));
      }
    } catch (_) {}

    if (typeof global.addTransactionRecord === "function") {
      try {
        global.addTransactionRecord("income", cleanAmt, sourceText);
      } catch (_) {}
    } else {
      try {
        if (global.localStorage) {
          var records = JSON.parse(global.localStorage.getItem(TX_KEY) || "[]");
          if (!Array.isArray(records)) records = [];
          records.unshift({
            id: Date.now(),
            type: "income",
            amount: cleanAmt,
            source: sourceText,
            timestamp: new Date().toLocaleString()
          });
          global.localStorage.setItem(TX_KEY, JSON.stringify(records));
        }
      } catch (_) {}
      try {
        if (typeof global.dispatchEvent === "function") {
          global.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
      } catch (_) {}
    }
    return { ok: true, amount: cleanAmt, prevBalance: cur, nextBalance: nextBalance };
  }

  function commitSessionObj(sess, opts) {
    if (!sess || sess.settled) return { settled: false, reason: "already_settled" };
    sess.settled = true;
    writePending(null);

    var total = Math.max(0, Math.round(Number(sess.totalEarned) || 0));
    var count = Math.max(0, Math.round(Number(sess.orderCount) || 0));
    if (total <= 0) {
      return { settled: false, reason: "zero_amount", amount: 0, orderCount: count };
    }

    var isRecovery = Boolean(opts && opts.isRecovery);
    var isShiftClose = Boolean(opts && opts.reason === "shift_close");
    var topText = buildTopItemsText(sess.itemCounts);
    var source = isRecovery
      ? ("东汉夜市摊 · 补结营收（共 " + Math.max(1, count) + " 单" + topText + "）")
      : (isShiftClose
        ? ("东汉夜市摊 · 打烊日结营收（共 " + Math.max(1, count) + " 单" + topText + "）")
        : ("东汉夜市摊 · 收摊营收（共 " + Math.max(1, count) + " 单" + topText + "）"));

    var res = creditTreasury(total, source);
    if (res.ok && !(opts && opts.silent)) {
      showSettleToast(
        (isRecovery ? "夜市补结入库 +" : "夜市收摊入库 +") +
        res.amount + " 铢（共 " + Math.max(1, count) + " 单，金库余额 " + res.nextBalance + " 铢）"
      );
    }
    return {
      settled: Boolean(res.ok),
      amount: res.amount,
      orderCount: count,
      nextBalance: res.nextBalance,
      source: source
    };
  }

  function recoverPendingIfAny(opts) {
    var pending = readPending();
    if (!pending || pending.settled) return { settled: false, reason: "no_pending" };
    if (activeSession && activeSession.sessionId === pending.sessionId) {
      return { settled: false, reason: "currently_active" };
    }
    return commitSessionObj(pending, { isRecovery: true, silent: Boolean(opts && opts.silent) });
  }

  function beginSession() {
    // 若上一场异常强退有未结账本，先安全补结
    recoverPendingIfAny({ silent: true });
    if (activeSession && !activeSession.settled) {
      return activeSession;
    }
    activeSession = {
      sessionId: "stall_sess_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      startedAt: Date.now(),
      totalEarned: 0,
      orderCount: 0,
      itemCounts: {},
      settled: false
    };
    writePending(activeSession);
    return activeSession;
  }

  function recordSale(saleRec) {
    var amt = parseCleanAmount(saleRec);
    if (amt <= 0) return { recorded: false, amount: 0 };
    if (!activeSession || activeSession.settled) {
      beginSession();
    }
    activeSession.totalEarned += amt;
    activeSession.orderCount += 1;
    var itemName = extractItemName(saleRec);
    if (itemName) {
      activeSession.itemCounts[itemName] = (Number(activeSession.itemCounts[itemName]) || 0) + 1;
    }
    writePending(activeSession);
    return {
      recorded: true,
      amount: amt,
      sessionTotal: activeSession.totalEarned,
      orderCount: activeSession.orderCount
    };
  }

  function recordTipDelta(deltaAmount) {
    var delta = Math.round(Number(deltaAmount) || 0);
    if (!isFinite(delta) || delta <= 0) return { recorded: false, amount: 0 };
    if (!activeSession || activeSession.settled) {
      beginSession();
    }
    activeSession.totalEarned += Math.min(delta, 9999);
    writePending(activeSession);
    return {
      recorded: true,
      amount: delta,
      sessionTotal: activeSession.totalEarned,
      orderCount: activeSession.orderCount
    };
  }

  function settleSession(reason, opts) {
    var mergedOpts = Object.assign({ reason: reason || "" }, opts || {});
    if (!activeSession) {
      return recoverPendingIfAny(mergedOpts);
    }
    var sess = activeSession;
    activeSession = null;
    var res = commitSessionObj(sess, mergedOpts);
    // 打烊日结后立即准备下一场空会话，防止后续「再开一夜」漏记，同时不重复入账
    if (reason === "shift_close") {
      beginSession();
    }
    return res;
  }

  function getActiveSessionSummary() {
    if (!activeSession || activeSession.settled) return null;
    return {
      sessionId: activeSession.sessionId,
      totalEarned: activeSession.totalEarned,
      orderCount: activeSession.orderCount,
      itemCounts: Object.assign({}, activeSession.itemCounts)
    };
  }

  // 页面关闭/刷新时自动结算当前场次；启动时自动补结上次强退遗留场次
  if (typeof global.addEventListener === "function") {
    global.addEventListener("pagehide", function () {
      settleSession("pagehide", { silent: true });
    });
  }
  recoverPendingIfAny({ silent: true });

  global.HanWorkshopStallTreasury = {
    version: "1.1.0",
    beginSession: beginSession,
    recordSale: recordSale,
    recordTipDelta: recordTipDelta,
    settleSession: settleSession,
    recoverPendingIfAny: recoverPendingIfAny,
    getActiveSessionSummary: getActiveSessionSummary
  };
})(typeof window !== "undefined" ? window : globalThis);

