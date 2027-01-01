/**
 * Milvus/wallet_tx_guard_engine.js
 * 独立轻量补丁：修复修武扬文小游戏（射箭/木桩/蹴鞠等）60fps 闭包连发与 wallet_transactions 无上限导致的 QuotaExceededError
 * 零侵入 Milvus/app.min.js
 */
(function (global) {
  "use strict";

  var TX_KEY = "wallet_transactions";
  var MAX_RECORDS = 200;
  var DEDUP_WINDOW_MS = 3000;
  var recentSignatureMap = Object.create(null);

  function safeParseArray(raw) {
    try {
      var parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function compactRecords(records) {
    if (!Array.isArray(records)) return [];
    var out = [];
    var lastSig = "";
    var lastTs = 0;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (!r || typeof r !== "object") continue;
      var sig = (r.type || "") + "|" + (r.amount || 0) + "|" + (r.source || "");
      var ts = Number(r.id) || 0;
      // 清理同一秒内因 60fps 闭包重复写入的刷屏账单
      if (sig === lastSig && ts > 0 && lastTs > 0 && Math.abs(lastTs - ts) < DEDUP_WINDOW_MS) {
        continue;
      }
      lastSig = sig;
      lastTs = ts;
      out.push(r);
      if (out.length >= MAX_RECORDS) break;
    }
    return out;
  }

  function safeSaveRecords(records) {
    var limits = [MAX_RECORDS, 100, 50, 20, 8];
    for (var i = 0; i < limits.length; i++) {
      var sliced = records.slice(0, limits[i]);
      try {
        global.localStorage.setItem(TX_KEY, JSON.stringify(sliced));
        return true;
      } catch (e) {
        if (!e || (e.name !== "QuotaExceededError" && e.code !== 22 && e.code !== 1014)) {
          return false;
        }
      }
    }
    return false;
  }

  // 1. 启动时立刻清理历史上已撑爆的刷屏交易记录，释放 localStorage 空间
  try {
    var existingRaw = global.localStorage.getItem(TX_KEY);
    if (existingRaw && existingRaw.length > 16000) {
      var cleaned = compactRecords(safeParseArray(existingRaw));
      safeSaveRecords(cleaned);
    }
  } catch (_) {}

  // 2. 接管并加固 window.addTransactionRecord（去重防连发 + 上限裁切 + 配额兜底）
  function guardedAddTransactionRecord(type, amount, source) {
    try {
      if (type && typeof type === "object") {
        var obj = type;
        type = obj.type === "expense" ? "expense" : "income";
        amount = Number(obj.amount) || 0;
        var head = obj.source || obj.title || "金库流水";
        var sub = obj.description || obj.desc || "";
        source = sub && head.indexOf(sub) === -1 ? (head + "（" + sub + "）") : head;
      } else {
        type = type === "expense" ? "expense" : "income";
        amount = Number(amount) || 0;
        source = String(source || "金库流水");
      }

      var now = Date.now();
      var sig = type + "|" + amount + "|" + source;
      if (recentSignatureMap[sig] && (now - recentSignatureMap[sig]) < DEDUP_WINDOW_MS) {
        return;
      }
      recentSignatureMap[sig] = now;

      var records = compactRecords(safeParseArray(global.localStorage.getItem(TX_KEY)));
      records.unshift({
        id: now,
        type: type,
        amount: amount,
        source: source,
        timestamp: new Date(now).toLocaleString()
      });

      if (safeSaveRecords(records)) {
        global.dispatchEvent(new Event("walletTransactionsUpdated"));
      }
    } catch (e) {
      // 兜底静默，避免在渲染循环中刷屏报错
    }
  }

  global.addTransactionRecord = guardedAddTransactionRecord;
})(typeof window !== "undefined" ? window : globalThis);

