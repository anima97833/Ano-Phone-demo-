/**
 * Milvus/cedareco_app_engine.js
 * 「瓶中生态 · 人机共养活水池塘」独立模块化 UI、名士巡塘决策与 6 大救灾触控小游戏引擎
 *
 * Required Notice: Copyright (c) 2026 南山君 (https://github.com/Zizuixixiang/cedareco)
 * Licensed under PolyForm Noncommercial License 1.0.0 (noncommercial use only).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CedarEcoAppEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_cedareco_idb";
  var DB_VERSION = 1;
  var STORE_NAME = "ponds";
  var STYLE_ID = "milvus-cedareco-styles";
  var TOAST_ID = "milvus-cedareco-toast";

  var SVGS = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><circle cx="12" cy="8" r="0.6" fill="currentColor"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20C5 11 11 5 20 4c-1 9-7 15-15 16z"/><path d="M5 20l7-7"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M8 7h8M8 11h6"/></svg>',
    scroll: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  function getData() { return global.CedarEcoData || (typeof require === "function" ? require("./cedareco_data.js") : null); }
  function getSim() { return global.CedarEcoSimEngine || (typeof require === "function" ? require("./cedareco_sim_engine.js") : null); }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function safeJsonParse(raw, fallback) { try { return JSON.parse(raw); } catch (_) { return fallback; } }

  function flashToast(msg) {
    try {
      if (!global.document || !global.document.body || !msg) return;
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = msg;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100385;background:rgba(44,40,36,0.95);color:#F7F3EB;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.25);border:1px solid rgba(203,191,169,0.5);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.25s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2300);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
    } catch (_) {}
  }

  // ==================== 1. IndexedDB Pond Persistence ====================

  function openPondDB() {
    return new Promise(function (resolve) {
      if (!global.indexedDB) return resolve(null);
      try {
        var req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
  }

  function loadPondById(id) {
    return openPondDB().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    });
  }

  function savePondState(pond) {
    return openPondDB().then(function (db) {
      if (!db || !pond) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(pond);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  // ==================== 2. han-avatar-delivery & AI Patrol Prompt ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var n = String(c.name || c.nickname || (c.profile && c.profile.name) || "").trim();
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

  function loadSingleCharactersAsync() {
    var pStore = (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function")
      ? Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; })
      : Promise.resolve([]);
    return pStore.then(function (stored) {
      var list = [], seen = {};
      function push(arr) {
        if (!Array.isArray(arr)) return;
        for (var i = 0; i < arr.length; i++) {
          var c = arr[i];
          if (!isValidSingleCharacter(c)) continue;
          var key = String(c.id);
          if (seen[key]) continue;
          seen[key] = true;
          list.push(c);
        }
      }
      push(stored);
      if (Array.isArray(global.__T8_LIVE_CHATS)) push(global.__T8_LIVE_CHATS);
      if (global.localStorage) push(safeJsonParse(global.localStorage.getItem("t8_chat_list"), []));
      return list;
    });
  }

  function resolveCharacterAvatar(charObj) {
    return new Promise(function (resolve) {
      if (!charObj) return resolve("");
      var name = String(charObj.name || charObj.nickname || "").trim();
      var xiuyiMap = {};
      try { if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {}); } catch (_) {}
      var direct = charObj.avatar || (charObj.profile && charObj.profile.avatar) || "";
      var store = global.avatarStore;
      if (store && typeof store.get === "function") {
        var keys = [];
        if (charObj.id !== undefined && charObj.id !== null) {
          keys.push(charObj.id);
          var sid = String(charObj.id);
          if (keys.indexOf(sid) === -1) keys.push(sid);
          if (/^\d+$/.test(sid)) { var nid = Number(sid); if (keys.indexOf(nid) === -1) keys.push(nid); }
        }
        if (charObj.avatarId && keys.indexOf(charObj.avatarId) === -1) keys.push(charObj.avatarId);
        (function next(i) {
          if (i >= keys.length) {
            if (isUsableAvatarUrl(direct)) return resolve(direct);
            if (name && isUsableAvatarUrl(xiuyiMap[name])) return resolve(xiuyiMap[name]);
            return resolve("");
          }
          Promise.resolve(store.get(keys[i])).catch(function () { return null; }).then(function (val) {
            if (isUsableAvatarUrl(val)) return resolve(val);
            next(i + 1);
          });
        })(0);
        return;
      }
      if (isUsableAvatarUrl(direct)) return resolve(direct);
      if (name && isUsableAvatarUrl(xiuyiMap[name])) return resolve(xiuyiMap[name]);
      resolve("");
    });
  }

  function buildKeeperPatrolPrompt(charObj, pondState) {
    var data = getData(), sim = getSim();
    var p = (charObj && (charObj.profile || charObj)) || {};
    var charName = (charObj && (charObj.name || p.name)) || "名士";
    var profileText = [
      "姓名：" + charName + "（ID:" + (charObj ? charObj.id : "0") + "）",
      p.mbti ? ("MBTI：" + p.mbti) : "",
      p.zodiac || p.constellation ? ("星座：" + (p.zodiac || p.constellation)) : "",
      p.speakingStyle || p.languageStyle || p.tone ? ("语言风格：" + (p.speakingStyle || p.languageStyle || p.tone)) : "",
      p.personality || p.traits ? ("性格特点：" + (p.personality || p.traits)) : "",
      p.background || p.bio || p.desc ? ("个人背景：" + String(p.background || p.bio || p.desc).slice(0, 260)) : "",
    ].filter(Boolean).join("\n");

    var summonNames = data.SPECIES.filter(function (s) { return s.summonable; }).map(function (s) { return s.id; }).join("、");
    var summary = sim.buildPondSummaryForLLM(pondState);

    var sys =
      "你是「瓶中生态」这口活水池塘的主理人，完全代入以下名士人设巡视池塘并做出生态决策。\n" +
      "【名士设定】\n" + profileText + "\n" +
      "\n【决策协议】\n" +
      "1. 请根据当前水质、季节、物种食物链以及【人类帮手最新通知】（如果有，务必在手记里回应人类刚才帮你的事！），决定今日行动。\n" +
      "2. 仅输出一个纯 JSON 对象，不要 Markdown 代码块：\n" +
      '{"action":"summon"|"wait"|"gaze","species":"物种名(仅summon时需要)","amount":6,"days":2,"diary":"以名士口吻写一段 2~4 句有温度的巡塘手记"}\n' +
      "3. 可投放物种仅限：" + summonNames + "。";

    var usr = "【今日池塘实况】\n" + summary + "\n请你决定今日巡塘行动并写下巡塘手记。";
    return { systemPrompt: sys, userPrompt: usr };
  }

  function callLLMForPatrol(promptObj) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        return reject(new Error("当前环境未检测到 sendToLLM 接口，请先在设置中配置 API"));
      }
      var settled = false;
      function ok(res) {
        if (settled) return;
        var text = typeof res === "string" ? res : (res && (res.content || res.text)) || "";
        if (!text) return;
        settled = true;
        resolve(text);
      }
      function fail(err) {
        if (settled) return;
        settled = true;
        reject(new Error((err && err.message) || String(err || "名士巡塘失败")));
      }
      try {
        var ret = global.sendToLLM(
          [{ role: "system", content: promptObj.systemPrompt }, { role: "user", content: promptObj.userPrompt }],
          { temperature: 0.78, max_tokens: 1024 },
          ok,
          fail
        );
        if (ret && typeof ret.then === "function") ret.then(function (v) { if (v) ok(v); }).catch(fail);
      } catch (e) { fail(e); }
    });
  }

  function parsePatrolJson(raw) {
    var s = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
    var fb = s.indexOf("{"), lb = s.lastIndexOf("}");
    if (fb !== -1 && lb > fb) {
      try { return JSON.parse(s.slice(fb, lb + 1)); } catch (_) {}
    }
    return { action: "gaze", days: 1, diary: s.slice(0, 140) || "在池边静静看了一会儿水光。" };
  }

  // ==================== 3. Styles ====================

  function ensureStyles() {
    if (!global.document || global.document.getElementById(STYLE_ID)) return;
    var style = global.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".ce-root{position:fixed;inset:0;z-index:9994;background:#2F544C;color:#243029;font-family:'Noto Serif SC','Songti SC',serif;overflow:hidden;user-select:none;-webkit-user-select:none;}",
      ".ce-pond-full{position:absolute;inset:0;overflow:hidden;background:linear-gradient(180deg,#C9DDD6 0%,#7DB1A7 38%,#3D6D66 72%,#264A45 100%);}",
      ".ce-scene-img{position:absolute;left:0;width:100%;object-fit:cover;pointer-events:none;}",
      ".ce-sprite{position:absolute;object-fit:contain;pointer-events:none;filter:drop-shadow(0 4px 7px rgba(0,0,0,0.28));animation:ceFloat 4.4s ease-in-out infinite;}",
      "@keyframes ceFloat{0%,100%{transform:translateY(0px);}50%{transform:translateY(-5px);}}",
      ".ce-glass{background:rgba(248,250,246,0.68);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,0.52);box-shadow:0 6px 20px rgba(18,36,30,0.16);}",
      ".ce-top-bar{position:absolute;top:max(10px,env(safe-area-inset-top));left:10px;right:10px;z-index:12;display:flex;align-items:center;justify-content:space-between;gap:6px;pointer-events:none;}",
      ".ce-top-bar>*{pointer-events:auto;}",
      ".ce-icon-pill{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:6px 11px;font-size:12px;font-weight:700;color:#22312A;cursor:pointer;font-family:inherit;}",
      ".ce-stat-pill{border-radius:999px;padding:5px 11px;font-size:11px;font-weight:600;color:#22312A;text-align:right;line-height:1.35;}",
      ".ce-diary-toast{position:absolute;left:12px;right:12px;bottom:84px;z-index:11;border-radius:14px;padding:9px 12px;font-size:12px;line-height:1.5;color:#1F2D26;cursor:pointer;max-width:440px;margin:0 auto;}",
      ".ce-disaster-pill{position:absolute;left:12px;right:12px;bottom:84px;z-index:13;background:rgba(166,58,50,0.88);backdrop-filter:blur(10px);color:#FAF7F0;border:1px solid rgba(255,235,230,0.38);border-radius:999px;padding:9px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;max-width:420px;margin:0 auto;box-shadow:0 8px 24px rgba(166,58,50,0.36);}",
      ".ce-dock{position:absolute;left:12px;right:12px;bottom:max(16px,env(safe-area-inset-bottom));z-index:14;display:flex;justify-content:center;gap:12px;pointer-events:none;}",
      ".ce-dock-btn{pointer-events:auto;flex:1;max-width:176px;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px 16px;border-radius:999px;font-size:13px;font-weight:700;color:#1F2E27;cursor:pointer;font-family:inherit;transition:transform 0.14s ease,background 0.16s ease;}",
      ".ce-dock-btn:active{transform:scale(0.96);}",
      ".ce-dock-btn.active{background:rgba(38,66,54,0.86);color:#F7FAF6;border-color:rgba(255,255,255,0.35);}",
      ".ce-drawer-mask{position:absolute;inset:0;z-index:13;background:rgba(15,28,24,0.18);}",
      ".ce-drawer{position:absolute;left:10px;right:10px;bottom:calc(max(16px,env(safe-area-inset-bottom)) + 56px);z-index:15;max-width:520px;margin:0 auto;max-height:60vh;overflow-y:auto;-webkit-overflow-scrolling:touch;border-radius:18px;padding:12px;background:rgba(249,250,246,0.84);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,0.62);box-shadow:0 16px 40px rgba(14,32,26,0.24);display:flex;flex-direction:column;gap:10px;}",
      ".ce-subtabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:rgba(210,222,214,0.55);padding:3px;border-radius:10px;}",
      ".ce-subtab{border:none;background:transparent;color:#475D51;font-size:11px;font-weight:700;padding:6px 4px;border-radius:8px;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:4px;}",
      ".ce-subtab.active{background:rgba(255,255,255,0.88);color:#1F2E27;}",
      ".ce-char-strip{display:flex;gap:7px;overflow-x:auto;padding-bottom:3px;-webkit-overflow-scrolling:touch;}",
      ".ce-char-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid rgba(90,118,100,0.3);background:rgba(255,255,255,0.7);color:#354E41;font-size:12px;cursor:pointer;flex-shrink:0;font-family:inherit;}",
      ".ce-char-pill.active{background:#2F4A3C;color:#FAF8F2;border-color:#2F4A3C;}",
      ".ce-av{width:22px;height:22px;border-radius:50%;overflow:hidden;background:#C8D6CC;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0;}",
      ".ce-btn-row{display:flex;gap:7px;flex-wrap:wrap;}",
      ".ce-btn-pri{flex:1;min-width:110px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:none;background:rgba(47,78,63,0.92);color:#FAF8F2;border-radius:11px;padding:9px 11px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".ce-btn-sec{flex:1;min-width:92px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:1px solid rgba(59,94,77,0.28);background:rgba(255,255,255,0.68);color:#26322B;border-radius:11px;padding:9px 11px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".ce-sp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:7px;}",
      ".ce-sp-card{background:rgba(255,255,255,0.72);border:1px solid rgba(90,118,100,0.24);border-radius:11px;padding:7px 5px;display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;cursor:pointer;}",
      ".ce-modal-bg{position:fixed;inset:0;z-index:100330;background:rgba(24,34,28,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;}",
      ".ce-modal{background:#FAF8F2;color:#26322B;border:1px solid rgba(90,118,100,0.36);border-radius:16px;width:100%;max-width:440px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.3);}",
      ".ce-mini-arena{position:relative;width:100%;height:260px;border-radius:12px;overflow:hidden;background:linear-gradient(180deg,#CBE0D9 0%,#6FA39A 100%);border:1px solid rgba(90,118,100,0.3);touch-action:manipulation;}",
      ".ce-mini-target{position:absolute;width:54px;height:54px;object-fit:contain;cursor:pointer;transition:transform 0.12s ease;}",
      ".ce-mini-target:active{transform:scale(0.84);}",
    ].join("\n");
    global.document.head.appendChild(style);
  }

  // ==================== 4. Main Mount ====================

  function mount(container, options) {
    var data = getData(), sim = getSim();
    if (!data || !sim || !container) return { unmount: function () {} };
    ensureStyles();

    var opts = options || {};
    var onClose = typeof opts.onClose === "function" ? opts.onClose : function () {};

    var state = {
      pond: sim.createNewPond(Date.now(), "绣衣楼"),
      openDrawer: null, // null | "patrol" | "catalog"
      catalogTab: "summon", // "summon" | "codex" | "chronicle"
      diaryDismissedId: "",
      characters: [],
      avatars: {},
      selectedCharId: "",
      busy: false,
    };

    var rootEl = global.document.createElement("div");
    rootEl.className = "ce-root";
    container.innerHTML = "";
    container.appendChild(rootEl);

    function getSelectedChar() {
      for (var i = 0; i < state.characters.length; i++) {
        if (String(state.characters[i].id) === String(state.selectedCharId)) return state.characters[i];
      }
      return state.characters[0] || null;
    }

    function pondKeyForCurrent() {
      var ch = getSelectedChar();
      return ch ? ("pond_char_" + ch.id) : "pond_default";
    }

    function persistCurrentPond() {
      state.pond.id = pondKeyForCurrent();
      var ch = getSelectedChar();
      if (ch) state.pond.keeperName = ch.name;
      savePondState(state.pond);
    }

    function loadPondForSelectedChar() {
      var key = pondKeyForCurrent();
      var ch = getSelectedChar();
      return loadPondById(key).then(function (saved) {
        if (saved && saved.populations) {
          state.pond = saved;
        } else {
          state.pond = sim.createNewPond(Date.now(), ch ? ch.name : "绣衣楼");
          state.pond.id = key;
          savePondState(state.pond);
        }
        renderUI();
      });
    }

    function openDisasterMiniGame(disasterId) {
      var d = data.DISASTERS[disasterId];
      if (!d || !global.document || !global.document.body) return;
      var goal = d.targetCount || 10;
      var cleared = 0;

      var bg = global.document.createElement("div");
      bg.className = "ce-modal-bg";
      bg.innerHTML =
        '<div class="ce-modal">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(90,118,100,0.22);font-weight:700;font-size:14px;">' +
            '<span style="display:inline-flex;align-items:center;gap:6px;"><img src="' + d.toolImg + '" style="width:22px;height:22px;object-fit:contain;" /><span>' + escHtml(d.toolName) + '</span></span>' +
            '<button class="ce-hbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">' +
            '<div style="font-size:12px;color:#475B50;line-height:1.5;">' + escHtml(d.desc) + '</div>' +
            '<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#3B5E4D;">' +
              '<span>灾害：' + escHtml(d.title) + '</span>' +
              '<span id="ce-mini-prog">进度 0 / ' + goal + '</span>' +
            '</div>' +
            '<div class="ce-mini-arena" id="ce-mini-arena">' +
              (disasterId === "winter_freeze"
                ? '<img src="' + data.SCENES.iceFull + '" id="ce-ice-layer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;cursor:pointer;" />'
                : '') +
            '</div>' +
          '</div>' +
        '</div>';

      var arena = bg.querySelector("#ce-mini-arena");
      var progEl = bg.querySelector("#ce-mini-prog");

      function finishRescue() {
        bg.remove();
        var res = sim.applyHumanRescue(state.pond, disasterId, "你");
        persistCurrentPond();
        renderUI();
        flashToast(res.notice || "救场成功！池塘已恢复平稳");
      }

      if (disasterId === "winter_freeze") {
        var iceImg = bg.querySelector("#ce-ice-layer");
        arena.addEventListener("click", function (ev) {
          cleared++;
          progEl.textContent = "凿冰进度 " + cleared + " / " + goal;
          if (cleared >= Math.floor(goal / 2) && iceImg) iceImg.src = data.SCENES.iceCrack;
          var rect = arena.getBoundingClientRect();
          var fx = global.document.createElement("img");
          fx.src = cleared >= goal - 2 ? data.PROPS.bubbles : data.PROPS.iceThinCrack;
          fx.style.cssText = "position:absolute;width:44px;height:44px;left:" + (ev.clientX - rect.left - 22) + "px;top:" + (ev.clientY - rect.top - 22) + "px;pointer-events:none;";
          arena.appendChild(fx);
          if (cleared >= goal) setTimeout(finishRescue, 220);
        });
      } else {
        function spawnTarget() {
          if (cleared >= goal) return;
          var img = global.document.createElement("img");
          img.className = "ce-mini-target";
          img.src = (d.altTargetImg && Math.random() < 0.35) ? d.altTargetImg : d.targetImg;
          img.style.left = (8 + Math.random() * 76) + "%";
          img.style.top = (12 + Math.random() * 68) + "%";
          img.addEventListener("click", function () {
            img.remove();
            cleared++;
            progEl.textContent = "清理进度 " + cleared + " / " + goal;
            if (cleared >= goal) {
              finishRescue();
            } else if (arena.querySelectorAll(".ce-mini-target").length < 4) {
              spawnTarget();
            }
          });
          arena.appendChild(img);
        }
        for (var k = 0; k < 5; k++) spawnTarget();
      }

      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function openCreditsModal() {
      var bg = global.document.createElement("div");
      bg.className = "ce-modal-bg";
      bg.innerHTML =
        '<div class="ce-modal">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(90,118,100,0.22);font-weight:700;font-size:14px;">' +
            '<span>关于瓶中生态与协议声明</span>' +
            '<button class="ce-hbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:12px 14px;font-size:12px;line-height:1.65;color:#3E4F45;display:flex;flex-direction:column;gap:8px;">' +
            '<div>一池活水，四季流转。底层运行 Lotka-Volterra 食物链与 Logistic 生态方程，支持传讯名士自主巡塘决策、人类触控救灾协作、万物志图鉴、池塘年鉴与传讯明信片转发。</div>' +
            '<div style="padding:10px;border-radius:10px;background:#EEF3EE;border:1px solid rgba(90,118,100,0.28);">' +
              '<strong>PolyForm Noncommercial License 1.0.0</strong><br/>' +
              'Required Notice: Copyright (c) 2026 南山君 (https://github.com/Zizuixixiang/cedareco)<br/>' +
              '协议全文：https://polyformproject.org/licenses/noncommercial/1.0.0（仅限永久非商业用途）。' +
            '</div>' +
          '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function handleKeeperPatrol() {
      if (state.busy) return;
      var ch = getSelectedChar();
      var name = ch ? ch.name : "名士";
      state.busy = true;
      renderUI();
      var promptObj = buildKeeperPatrolPrompt(ch, state.pond);
      callLLMForPatrol(promptObj).then(function (raw) {
        var res = parsePatrolJson(raw);
        if (res.action === "summon" && res.species && data.SPECIES_BY_ID[res.species]) {
          sim.summonSpecies(state.pond, res.species, res.amount || 8, name);
        }
        var days = Math.max(1, Math.min(5, Number(res.days) || 1));
        sim.stepDays(state.pond, days);
        state.pond.pendingHumanNotices = [];
        if (res.diary) {
          sim.appendLog(state.pond, name + "巡塘手记：「" + String(res.diary).trim() + "」", "diary");
        }
        persistCurrentPond();
        state.busy = false;
        renderUI();
        flashToast(name + "已完成今日巡塘并记入年鉴");
      }).catch(function (err) {
        state.busy = false;
        renderUI();
        flashToast((err && err.message) || "名士巡塘失败");
      });
    }

    function buildPondSpritesHtml() {
      var sprites = [];
      var pond = state.pond;
      var activeIds = Object.keys(pond.populations || {}).filter(function (k) { return pond.populations[k] > 0; });
      var allIds = activeIds.concat(pond.visitors || []);

      for (var i = 0; i < allIds.length && sprites.length < 18; i++) {
        var id = allIds[i];
        var sp = data.SPECIES_BY_ID[id];
        if (!sp || !sp.img) continue;
        var hash = 0;
        for (var c = 0; c < id.length; c++) hash = (hash * 31 + id.charCodeAt(c)) & 0xffff;
        var left = 8 + (hash % 76);
        var top = sp.layer === "air" ? (12 + (hash % 14))
          : sp.layer === "shore" ? (26 + (hash % 12))
          : sp.layer === "surface" ? (38 + (hash % 12))
          : (54 + (hash % 26));
        var sz = sp.layer === "underwater" ? 56 : 62;
        var delay = ((hash % 25) / 10).toFixed(1);
        sprites.push(
          '<img class="ce-sprite" src="' + sp.img + '" title="' + escHtml(id) + '" style="left:' + left + '%;top:' + top + '%;width:' + sz + 'px;height:' + sz + 'px;animation-delay:' + delay + 's;" />'
        );
      }
      return sprites.join("");
    }

    function renderUI() {
      var pond = state.pond;
      var sInfo = sim.getSeasonInfo(pond.day);
      var selCh = getSelectedChar();
      var dis = pond.activeDisaster ? data.DISASTERS[pond.activeDisaster] : null;
      var codexKeys = Object.keys(pond.codex || {});
      var latestDiary = (pond.chronicle || []).find(function (l) { return l.kind === "diary"; });
      var showDiaryBubble = !state.openDrawer && !dis && latestDiary && state.diaryDismissedId !== latestDiary.id;

      var drawerHtml = "";
      if (state.openDrawer === "patrol") {
        drawerHtml =
          '<div class="ce-drawer-mask" data-act="close-drawer"></div>' +
          '<div class="ce-drawer">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span style="font-size:13px;font-weight:700;">共养巡塘 · ' + escHtml(selCh ? selCh.name : "名士") + '的池塘</span>' +
              '<button class="ce-hbtn" data-act="close-drawer" style="padding:4px 8px;">' + SVGS.close + '</button>' +
            '</div>' +
            '<div class="ce-char-strip">' +
              (state.characters.length
                ? state.characters.map(function (c) {
                    var cid = String(c.id), av = state.avatars[cid] || "";
                    return '<button class="ce-char-pill' + (cid === String(state.selectedCharId) ? " active" : "") + '" data-pick-char="' + escHtml(cid) + '">' +
                      '<span class="ce-av">' + (av ? '<img src="' + escHtml(av) + '" style="width:100%;height:100%;object-fit:cover;">' : escHtml(String(c.name || "名").slice(0, 1))) + '</span>' +
                      '<span>' + escHtml(c.name) + '</span>' +
                    '</button>';
                  }).join("")
                : '<div style="font-size:12px;color:#5D7064;">暂未检测到传讯名士，仍可自行养池</div>') +
            '</div>' +
            (latestDiary
              ? '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.68);font-size:12px;line-height:1.5;color:#263B30;"><strong>' + escHtml(latestDiary.stamp) + '</strong> · ' + escHtml(latestDiary.text) + '</div>'
              : '') +
            '<div class="ce-btn-row">' +
              '<button class="ce-btn-pri" data-act="patrol"' + (state.busy ? " disabled" : "") + '>' + SVGS.spark + '<span>' + (state.busy ? "名士巡塘中…" : ("请" + escHtml(selCh ? selCh.name.slice(0, 4) : "名士") + "巡塘决策")) + '</span></button>' +
            '</div>' +
            '<div class="ce-btn-row">' +
              '<button class="ce-btn-sec" data-act="step1">' + SVGS.sun + '<span>推进 1 天</span></button>' +
              '<button class="ce-btn-sec" data-act="step5">' + SVGS.sun + '<span>推进 5 天</span></button>' +
            '</div>' +
            '<div class="ce-btn-row">' +
              '<button class="ce-btn-sec" data-act="forward">' + SVGS.send + '<span>转发池塘明信片</span></button>' +
              '<button class="ce-btn-sec" data-act="reset">' + SVGS.refresh + '<span>重开一池</span></button>' +
            '</div>' +
          '</div>';
      } else if (state.openDrawer === "catalog") {
        var subHtml = "";
        if (state.catalogTab === "summon") {
          var summonList = data.SPECIES.filter(function (s) { return s.summonable; });
          subHtml =
            '<div class="ce-sp-grid">' +
              summonList.map(function (sp) {
                var cnt = pond.populations[sp.id] || 0;
                return '<div class="ce-sp-card" data-summon="' + escHtml(sp.id) + '">' +
                  '<img src="' + sp.img + '" style="width:42px;height:42px;object-fit:contain;" />' +
                  '<div style="font-size:11px;font-weight:700;">' + escHtml(sp.id) + '</div>' +
                  '<div style="font-size:10px;color:#5D7064;">现有 ' + cnt + '</div>' +
                '</div>';
              }).join("") +
            '</div>';
        } else if (state.catalogTab === "codex") {
          subHtml =
            '<div style="font-size:11px;color:#4E6357;font-weight:700;">万物志已收录 ' + codexKeys.length + ' / ' + data.SPECIES.length + ' 种</div>' +
            '<div class="ce-sp-grid">' +
              data.SPECIES.map(function (sp) {
                var unlocked = !!pond.codex[sp.id];
                return '<div class="ce-sp-card" style="' + (unlocked ? "" : "opacity:0.46;") + '">' +
                  '<img src="' + sp.img + '" style="width:40px;height:40px;object-fit:contain;' + (unlocked ? "" : "filter:brightness(0.18);") + '" />' +
                  '<div style="font-size:11px;font-weight:700;">' + escHtml(unlocked ? sp.id : "未收录") + '</div>' +
                  '<div style="font-size:9px;color:#5D7064;line-height:1.3;">' + escHtml(unlocked ? sp.desc.slice(0, 18) : sp.tier) + '</div>' +
                '</div>';
              }).join("") +
            '</div>';
        } else {
          subHtml =
            '<div style="display:flex;flex-direction:column;gap:6px;">' +
              (pond.chronicle || []).slice(0, 35).map(function (l) {
                var col = l.kind === "disaster" ? "#A63A32" : l.kind === "rescue" ? "#2E6A4E" : l.kind === "diary" ? "#3A5468" : "#4E5E54";
                return '<div style="font-size:11px;line-height:1.5;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,0.72);border-left:3px solid ' + col + ';">' +
                  '<span style="font-size:10px;color:#6E7F74;margin-right:5px;">' + escHtml(l.stamp) + '</span>' +
                  '<span>' + escHtml(l.text) + '</span>' +
                '</div>';
              }).join("") +
            '</div>';
        }
        drawerHtml =
          '<div class="ce-drawer-mask" data-act="close-drawer"></div>' +
          '<div class="ce-drawer">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<div class="ce-subtabs" style="flex:1;">' +
                '<button class="ce-subtab' + (state.catalogTab === "summon" ? " active" : "") + '" data-cat-tab="summon">' + SVGS.leaf + '<span>投放</span></button>' +
                '<button class="ce-subtab' + (state.catalogTab === "codex" ? " active" : "") + '" data-cat-tab="codex">' + SVGS.book + '<span>万物志</span></button>' +
                '<button class="ce-subtab' + (state.catalogTab === "chronicle" ? " active" : "") + '" data-cat-tab="chronicle">' + SVGS.scroll + '<span>年鉴</span></button>' +
              '</div>' +
              '<button class="ce-hbtn" data-act="close-drawer" style="padding:5px 8px;">' + SVGS.close + '</button>' +
            '</div>' +
            subHtml +
          '</div>';
      }

      rootEl.innerHTML =
        '<div class="ce-pond-full">' +
          '<img class="ce-scene-img" src="' + data.SCENES.shore + '" style="top:0;height:40%;" />' +
          '<img class="ce-scene-img" src="' + data.SCENES.surface + '" style="top:31%;height:24%;opacity:0.9;" />' +
          '<img class="ce-scene-img" src="' + data.SCENES.underwater + '" style="bottom:0;height:52%;opacity:0.95;" />' +
          (pond.frozen ? '<img class="ce-scene-img" src="' + data.SCENES.iceFull + '" style="top:28%;height:30%;opacity:0.86;z-index:4;" />' : '') +
          buildPondSpritesHtml() +
        '</div>' +
        '<div class="ce-top-bar">' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<button class="ce-icon-pill ce-glass" data-act="back">' + SVGS.back + '<span>返回</span></button>' +
            '<button class="ce-icon-pill ce-glass" data-act="credits" style="padding:6px 8px;">' + SVGS.info + '</button>' +
          '</div>' +
          '<div class="ce-stat-pill ce-glass">' +
            '<div>第' + sInfo.year + '年 ' + sInfo.season + sInfo.dayOfSeason + '日 · ' + escHtml(pond.weather) + ' ' + pond.temp + '℃</div>' +
            '<div style="font-size:10px;color:#475D51;">清澈 ' + pond.clarity + ' · 溶氧 ' + pond.oxygen + ' · 营养 ' + pond.nutrients + '</div>' +
          '</div>' +
        '</div>' +
        (showDiaryBubble
          ? '<div class="ce-diary-toast ce-glass" data-dismiss-diary="' + escHtml(latestDiary.id) + '">' +
              '<div style="font-size:10px;color:#475D51;margin-bottom:2px;">' + escHtml(latestDiary.stamp) + ' · 轻触收起</div>' +
              '<div>' + escHtml(latestDiary.text) + '</div>' +
            '</div>'
          : '') +
        (dis && !state.openDrawer
          ? '<div class="ce-disaster-pill" data-rescue="' + escHtml(dis.id) + '">' +
              '<span style="font-size:12px;font-weight:700;">灾害：' + escHtml(dis.title) + '</span>' +
              '<span style="font-size:11px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,0.22);">' + escHtml(dis.toolName) + ' ›</span>' +
            '</div>'
          : '') +
        drawerHtml +
        '<div class="ce-dock">' +
          '<button class="ce-dock-btn ce-glass' + (state.openDrawer === "patrol" ? " active" : "") + '" data-toggle-drawer="patrol">' + SVGS.spark + '<span>巡塘 · 推进</span></button>' +
          '<button class="ce-dock-btn ce-glass' + (state.openDrawer === "catalog" ? " active" : "") + '" data-toggle-drawer="catalog">' + SVGS.leaf + '<span>物种 · 志录</span></button>' +
        '</div>';
    }

    rootEl.addEventListener("click", function (ev) {
      var drawerToggle = ev.target.closest("[data-toggle-drawer]");
      if (drawerToggle) {
        var target = drawerToggle.getAttribute("data-toggle-drawer");
        state.openDrawer = state.openDrawer === target ? null : target;
        renderUI();
        return;
      }
      var catTab = ev.target.closest("[data-cat-tab]");
      if (catTab) { state.catalogTab = catTab.getAttribute("data-cat-tab"); renderUI(); return; }
      var dismissDiary = ev.target.closest("[data-dismiss-diary]");
      if (dismissDiary) { state.diaryDismissedId = dismissDiary.getAttribute("data-dismiss-diary"); renderUI(); return; }
      var pickChar = ev.target.closest("[data-pick-char]");
      if (pickChar) {
        state.selectedCharId = pickChar.getAttribute("data-pick-char");
        loadPondForSelectedChar();
        return;
      }
      var summonCard = ev.target.closest("[data-summon]");
      if (summonCard) {
        var spId = summonCard.getAttribute("data-summon");
        var res = sim.summonSpecies(state.pond, spId, null, "你");
        if (res.ok) {
          persistCurrentPond();
          renderUI();
          flashToast("已向池中投放「" + spId + "」（现有 " + res.count + "）");
        }
        return;
      }
      var rescueBar = ev.target.closest("[data-rescue]");
      if (rescueBar) { openDisasterMiniGame(rescueBar.getAttribute("data-rescue")); return; }

      var actBtn = ev.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");
      if (act === "back") { rootEl.remove(); onClose(); }
      else if (act === "close-drawer") { state.openDrawer = null; renderUI(); }
      else if (act === "credits") { openCreditsModal(); }
      else if (act === "patrol") { handleKeeperPatrol(); }
      else if (act === "step1") { sim.stepDays(state.pond, 1); persistCurrentPond(); renderUI(); }
      else if (act === "step5") { sim.stepDays(state.pond, 5); persistCurrentPond(); renderUI(); }
      else if (act === "reset") {
        var ch = getSelectedChar();
        state.pond = sim.createNewPond(Date.now(), ch ? ch.name : "绣衣楼");
        persistCurrentPond();
        renderUI();
        flashToast("已重开一池清水");
      } else if (act === "forward") {
        if (global.CedarEcoForwardEngine && typeof global.CedarEcoForwardEngine.openForwardPicker === "function") {
          global.CedarEcoForwardEngine.openForwardPicker(state.pond);
        } else {
          flashToast("传讯转发引擎未加载");
        }
      }
    });

    loadSingleCharactersAsync().then(function (chars) {
      if (chars.length) {
        state.characters = chars;
        state.selectedCharId = String(chars[0].id);
      }
      return Promise.all(state.characters.map(function (c) {
        return resolveCharacterAvatar(c).then(function (url) { if (url) state.avatars[String(c.id)] = url; });
      }));
    }).then(function () {
      return loadPondForSelectedChar();
    });

    renderUI();
    return { unmount: function () { if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); } };
  }

  function CedarEcoApp(props) {
    var R = global.React;
    if (!R || typeof R.createElement !== "function") return null;
    var ref = R.useRef(null);
    var onClose = props && typeof props.onClose === "function" ? props.onClose : function () {};
    R.useEffect(function () {
      if (!ref.current) return undefined;
      var handle = mount(ref.current, { onClose: onClose });
      return function () { if (handle && typeof handle.unmount === "function") handle.unmount(); };
    }, []);
    return R.createElement("div", { ref: ref });
  }

  return {
    mount: mount,
    CedarEcoApp: CedarEcoApp,
    buildKeeperPatrolPrompt: buildKeeperPatrolPrompt,
  };
});

