/**
 * Milvus/weather_history_engine.js
 * 「天气 APP · 天气往事录（历史角色温馨提醒 + 用户提醒与角色回应）」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄埋点，绝不膨胀主包）；100% 零 Emoji（手绘极简矢量 SVG）
 * 2. 独立 IndexedDB（HanWeatherHistoryDB v1，Store：weather_logs），零污染 localStorage 与 homepage_weather_advice
 * 3. 记录两类历史互动：
 *    - char_advice：历史天气下角色给用户的温馨提醒（含日期、城市、温度、名士与建议清单）
 *    - user_remind_reply：用户提醒角色天气时，用户原话与角色的完整回应
 * 4. 首次打开若库为空且存在 localStorage["homepage_weather_advice"]，静默导入为首条历史；支持三栏切换、按名士筛选、单条删除与清空
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.WeatherHistoryEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanWeatherHistoryDB";
  var DB_VERSION = 1;
  var STORE_NAME = "weather_logs";

  var _dbPromise = null;
  var _styleInjected = false;
  var _overlayEl = null;

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function formatNowParts(ts) {
    var d = new Date(ts || Date.now());
    return {
      dateStr: d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()),
      timeStr: pad2(d.getHours()) + ":" + pad2(d.getMinutes())
    };
  }

  function genId(prefix) {
    return (prefix || "wl") + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  }

  // ==================== 1. 独立 IndexedDB ====================

  function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            var st = db.createObjectStore(STORE_NAME, { keyPath: "id" });
            st.createIndex("by_type", "type", { unique: false });
            st.createIndex("by_createdAt", "createdAt", { unique: false });
          }
        };
        req.onsuccess = function (ev) { resolve(ev.target.result); };
        req.onerror = function () { _dbPromise = null; resolve(null); };
      } catch (_) {
        _dbPromise = null;
        resolve(null);
      }
    });
    return _dbPromise;
  }

  function putRecord(rec) {
    return openDB().then(function (db) {
      if (!db) return rec;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(rec);
          tx.oncomplete = function () { resolve(rec); };
          tx.onerror = function () { resolve(rec); };
        } catch (_) { resolve(rec); }
      });
    });
  }

  function getAll() {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            var arr = Array.isArray(req.result) ? req.result.slice() : [];
            arr.sort(function (a, b) { return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0); });
            resolve(arr);
          };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function deleteById(id) {
    return openDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function clearByFilter(typeFilter) {
    return getAll().then(function (list) {
      var targets = (!typeFilter || typeFilter === "all")
        ? list
        : list.filter(function (x) { return x && x.type === typeFilter; });
      if (!targets.length) return true;
      return openDB().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(STORE_NAME, "readwrite");
            var st = tx.objectStore(STORE_NAME);
            targets.forEach(function (it) { st.delete(it.id); });
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
          } catch (_) { resolve(false); }
        });
      });
    });
  }

  // ==================== 2. 写入 API（角色温馨提醒 / 用户提醒与回应） ====================

  async function recordCharAdvice(payload) {
    var p = payload || {};
    var suggestions = Array.isArray(p.suggestions)
      ? p.suggestions.map(function (x) { return String(x || "").trim(); }).filter(Boolean)
      : [];
    if (!suggestions.length) return null;
    var now = p.timestamp || Date.now();
    var parts = formatNowParts(now);
    var rec = {
      id: genId("wadv"),
      type: "char_advice",
      charName: String(p.charName || "天气助手").trim(),
      city: String(p.city || "").trim(),
      temp: p.temp !== undefined && p.temp !== null ? String(p.temp) : "--",
      dateStr: p.dateStr || parts.dateStr,
      timeStr: p.timeStr || parts.timeStr,
      suggestions: suggestions,
      isAI: Boolean(p.isAI !== false),
      createdAt: now
    };
    return await putRecord(rec);
  }

  async function recordUserRemindReply(payload) {
    var p = payload || {};
    var userMsg = String(p.userMessage || "").trim();
    var charReply = String(p.charReply || "").trim();
    if (!userMsg && !charReply) return null;
    var now = p.timestamp || Date.now();
    var parts = formatNowParts(now);
    var rec = {
      id: genId("wrep"),
      type: "user_remind_reply",
      charName: String(p.charName || "对方").trim(),
      city: String(p.city || "").trim(),
      temp: p.temp !== undefined && p.temp !== null ? String(p.temp) : "--",
      dateStr: p.dateStr || parts.dateStr,
      timeStr: p.timeStr || parts.timeStr,
      userMessage: userMsg,
      charReply: charReply,
      createdAt: now
    };
    return await putRecord(rec);
  }

  async function hydrateLegacyAdviceIfEmpty() {
    var existing = await getAll();
    if (existing.length > 0) return existing;
    try {
      var raw = global.localStorage && global.localStorage.getItem("homepage_weather_advice");
      if (!raw) return existing;
      var obj = JSON.parse(raw);
      if (obj && Array.isArray(obj.suggestions) && obj.suggestions.length > 0) {
        await recordCharAdvice({
          charName: obj.characterName || "天气助手",
          city: "",
          temp: obj.temp,
          suggestions: obj.suggestions,
          timestamp: obj.timestamp || Date.now(),
          isAI: true
        });
        return await getAll();
      }
    } catch (_) {}
    return existing;
  }

  // ==================== 3. 零 Emoji 手绘 SVG《天气往事录》抽屉 ====================

  var SVG = {
    history:
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M5 4.5h11a2 2 0 0 1 2 2V19a1.5 1.5 0 0 1-1.5 1.5H6.5A2.5 2.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1-1.5z"/>' +
        '<path d="M8 9h6M8 13h6M8 17h4"/>' +
      '</svg>',
    close:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    trash:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20L5 6"/></svg>',
    cloud:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 18H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 8.8 3.5 3.5 0 0 1 17.5 18z"/></svg>'
  };

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".han-wh-overlay{position:fixed;inset:0;z-index:100180;background:rgba(34,36,30,0.48);backdrop-filter:blur(4px);display:none;flex-direction:column;justify-content:flex-end;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#484C42;}",
      ".han-wh-overlay.open{display:flex;}",
      ".han-wh-sheet{width:100%;max-height:78vh;min-height:46vh;background:#F7F7F2;border-top-left-radius:22px;border-top-right-radius:22px;display:flex;flex-direction:column;overflow:hidden;border-top:1px solid #E3E1D6;box-shadow:0 -12px 32px rgba(0,0,0,0.18);}",
      ".han-wh-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#FCFBF8;border-bottom:1px solid #EAE7DC;}",
      ".han-wh-tabs{display:flex;gap:6px;padding:10px 16px 6px;}",
      ".han-wh-tab{flex:1;padding:6px 6px;border-radius:10px;border:1px solid #E0DDD1;background:#FFF;color:#787C70;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}",
      ".han-wh-tab.active{background:#7D8271;border-color:#7D8271;color:#FFF;}",
      ".han-wh-chips{display:flex;gap:6px;overflow-x:auto;padding:4px 16px 6px;}",
      ".han-wh-chip{padding:3px 10px;border-radius:999px;border:1px solid #DFDCD0;background:#FFF;color:#6E7366;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;}",
      ".han-wh-chip.active{background:#5C6353;border-color:#5C6353;color:#FFF;}",
      ".han-wh-body{flex:1;overflow-y:auto;padding:8px 16px 26px;display:flex;flex-direction:column;gap:10px;}",
      ".han-wh-card{background:#FFF;border:1px solid #E7E4D8;border-radius:14px;padding:12px 13px;box-shadow:0 2px 6px rgba(40,44,36,0.03);}",
      ".han-wh-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}",
      ".han-wh-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:#7D8271;}",
      ".han-wh-tag{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:8px;}",
      ".han-wh-tag.adv{background:#EEF3EC;color:#4B6A47;}",
      ".han-wh-tag.rep{background:#F5ECE6;color:#9A5D42;}",
      ".han-wh-list{margin:0;padding-left:16px;font-size:12.5px;color:#484C42;line-height:1.65;}",
      ".han-wh-quote{font-size:12px;color:#6B6F63;background:#F6F5EE;border-radius:10px;padding:7px 10px;margin-bottom:7px;line-height:1.55;}",
      ".han-wh-reply{font-size:12.5px;color:#44483E;background:#FAF6F0;border-left:2.5px solid #C8A58B;border-radius:8px;padding:8px 10px;line-height:1.6;}",
      ".han-wh-del{background:none;border:none;color:#B0AEA4;cursor:pointer;padding:4px;border-radius:6px;display:inline-flex;}",
      ".han-wh-del:hover{color:#C53030;background:#FEF2F2;}",
      ".han-wh-fwd{background:none;border:none;color:#7D8271;cursor:pointer;padding:4px;border-radius:6px;display:inline-flex;}",
      ".han-wh-fwd:hover{color:#4B6A47;background:#EEF3EC;}",
      ".han-wh-empty{text-align:center;color:#93978A;font-size:12.5px;padding:34px 14px;line-height:1.7;}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "han-weather-history-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  function closeHistoryDrawer() {
    if (_overlayEl) {
      _overlayEl.classList.remove("open");
      _overlayEl.innerHTML = "";
    }
  }

  async function openHistoryDrawer(opts) {
    if (typeof document === "undefined" || !document.body) return;
    injectStyles();
    if (!_overlayEl || !document.body.contains(_overlayEl)) {
      _overlayEl = document.createElement("div");
      _overlayEl.className = "han-wh-overlay";
      _overlayEl.onclick = function (e) { if (e.target === _overlayEl) closeHistoryDrawer(); };
      document.body.appendChild(_overlayEl);
    }

    var activeTab = (opts && opts.tab) || "all";
    var activeChar = "ALL";

    async function render() {
      var all = await hydrateLegacyAdviceIfEmpty();
      var byTab = activeTab === "all" ? all : all.filter(function (x) { return x.type === activeTab; });

      var charSet = [];
      byTab.forEach(function (x) {
        if (x.charName && charSet.indexOf(x.charName) < 0) charSet.push(x.charName);
      });
      if (activeChar !== "ALL" && charSet.indexOf(activeChar) < 0) activeChar = "ALL";

      var list = activeChar === "ALL" ? byTab : byTab.filter(function (x) { return x.charName === activeChar; });
      var advCount = all.filter(function (x) { return x.type === "char_advice"; }).length;
      var repCount = all.filter(function (x) { return x.type === "user_remind_reply"; }).length;

      var chipsHtml = charSet.length > 1
        ? '<div class="han-wh-chips">' +
            '<button type="button" class="han-wh-chip ' + (activeChar === "ALL" ? "active" : "") + '" data-ch="ALL">全部名士</button>' +
            charSet.map(function (name) {
              return '<button type="button" class="han-wh-chip ' + (activeChar === name ? "active" : "") + '" data-ch="' + escHtml(name) + '">' + escHtml(name) + "</button>";
            }).join("") +
          "</div>"
        : "";

      var cardsHtml = list.length
        ? list.map(function (it) {
            var isAdv = it.type === "char_advice";
            var locStr = [it.city, (it.temp !== "--" && it.temp !== "" ? (it.temp + "°C") : "")].filter(Boolean).join(" · ");
            var bodyHtml = isAdv
              ? '<ul class="han-wh-list">' + (it.suggestions || []).map(function (s) { return "<li>" + escHtml(s) + "</li>"; }).join("") + "</ul>"
              : (
                  (it.userMessage ? '<div class="han-wh-quote"><strong>我的提醒：</strong>' + escHtml(it.userMessage) + "</div>" : "") +
                  '<div class="han-wh-reply"><strong>' + escHtml(it.charName) + ' 回应：</strong>' + escHtml(it.charReply || "") + "</div>"
                );
            return (
              '<div class="han-wh-card">' +
                '<div class="han-wh-card-top">' +
                  '<div class="han-wh-meta">' +
                    '<span class="han-wh-tag ' + (isAdv ? "adv" : "rep") + '">' + (isAdv ? "温馨提醒" : "提醒与回应") + "</span>" +
                    '<strong style="color:#484C42;">' + escHtml(it.charName) + "</strong>" +
                    (locStr ? '<span>' + escHtml(locStr) + "</span>" : "") +
                    '<span>' + escHtml((it.dateStr || "") + " " + (it.timeStr || "")) + "</span>" +
                  "</div>" +
                  '<div style="display:inline-flex;align-items:center;gap:2px;flex-shrink:0;">' +
                    '<button type="button" class="han-wh-fwd" data-fwd="' + escHtml(it.id) + '" title="转发至传讯">' +
                      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/></svg>' +
                    '</button>' +
                    '<button type="button" class="han-wh-del" data-del="' + escHtml(it.id) + '" title="删除此条">' + SVG.trash + "</button>" +
                  '</div>' +
                "</div>" +
                bodyHtml +
              "</div>"
            );
          }).join("")
        : '<div class="han-wh-empty">暂无历史天气记录。<br/>点击温度圆盘获取 TA 的温馨提醒，或给 TA 发送天气关怀后，将自动留存于此。</div>';

      _overlayEl.innerHTML =
        '<div class="han-wh-sheet">' +
          '<div class="han-wh-head">' +
            '<div style="display:flex;align-items:center;gap:7px;">' +
              '<span style="color:#7D8271;display:inline-flex;">' + SVG.cloud + "</span>" +
              '<div><div style="font-size:15px;font-weight:700;color:#484C42;">天气往事录</div><div style="font-size:11px;color:#8A8E80;">历史天气下的温馨叮嘱与互动回应</div></div>' +
            "</div>" +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              (byTab.length > 0 ? '<button type="button" id="whClearBtn" style="padding:4px 10px;border-radius:10px;border:1px solid #FECACA;background:#FEF2F2;color:#C53030;font-size:11px;font-weight:700;cursor:pointer;">清空</button>' : "") +
              '<button type="button" id="whCloseBtn" style="width:28px;height:28px;border-radius:50%;border:1px solid #E0DDD1;background:#FFF;color:#6E7366;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG.close + "</button>" +
            "</div>" +
          "</div>" +
          '<div class="han-wh-tabs">' +
            '<button type="button" class="han-wh-tab ' + (activeTab === "all" ? "active" : "") + '" data-tab="all">全部 (' + all.length + ")</button>" +
            '<button type="button" class="han-wh-tab ' + (activeTab === "char_advice" ? "active" : "") + '" data-tab="char_advice">温馨提醒 (' + advCount + ")</button>" +
            '<button type="button" class="han-wh-tab ' + (activeTab === "user_remind_reply" ? "active" : "") + '" data-tab="user_remind_reply">提醒回应 (' + repCount + ")</button>" +
          "</div>" +
          chipsHtml +
          '<div class="han-wh-body">' + cardsHtml + "</div>" +
        "</div>";

      _overlayEl.querySelector("#whCloseBtn").onclick = closeHistoryDrawer;
      var clearBtn = _overlayEl.querySelector("#whClearBtn");
      if (clearBtn) {
        clearBtn.onclick = async function () {
          if (typeof global.confirm === "function" && !global.confirm("确定清空当前分类的历史天气记录吗？")) return;
          await clearByFilter(activeTab);
          render();
        };
      }
      _overlayEl.querySelectorAll(".han-wh-tab").forEach(function (b) {
        b.onclick = function () { activeTab = b.getAttribute("data-tab") || "all"; render(); };
      });
      _overlayEl.querySelectorAll(".han-wh-chip").forEach(function (b) {
        b.onclick = function () { activeChar = b.getAttribute("data-ch") || "ALL"; render(); };
      });
      _overlayEl.querySelectorAll(".han-wh-fwd").forEach(function (b) {
        b.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          var targetId = b.getAttribute("data-fwd");
          var rec = list.find(function (x) { return String(x.id) === String(targetId); });
          if (!rec || !global.WeatherChatForwardEngine || typeof global.WeatherChatForwardEngine.openForwardWeatherAdvice !== "function") return;
          global.WeatherChatForwardEngine.openForwardWeatherAdvice({
            city: rec.city || "当前所在地",
            weather: rec.weather || "",
            temp: (rec.temp !== "--" && rec.temp !== "" && rec.temp != null) ? (rec.temp + "°C") : "",
            dateText: rec.dateStr || "",
            sourceCharName: rec.charName || "天气播报",
            items: rec.type === "char_advice" ? (rec.suggestions || []) : (rec.charReply ? [rec.charReply] : []),
            userNote: rec.userMessage || "",
            charReply: rec.type === "user_remind_reply" ? (rec.charReply || "") : ""
          });
        };
      });
      _overlayEl.querySelectorAll(".han-wh-del").forEach(function (b) {
        b.onclick = async function () { await deleteById(b.getAttribute("data-del")); render(); };
      });
    }

    await render();
    _overlayEl.classList.add("open");
  }

  return {
    version: VERSION,
    DB_NAME: DB_NAME,
    SVG: SVG,
    getAll: getAll,
    deleteById: deleteById,
    clearByFilter: clearByFilter,
    recordCharAdvice: recordCharAdvice,
    recordUserRemindReply: recordUserRemindReply,
    openHistoryDrawer: openHistoryDrawer,
    closeHistoryDrawer: closeHistoryDrawer
  };
});
