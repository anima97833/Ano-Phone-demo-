/**
 * Milvus/cedar_scales_app_engine.js
 * 「心测书院 · 灵魂量表馆」独立模块化 UI 与交互引擎（6 套专业量表 + 名士批量作答 + 人机双人对照）
 *
 * 严格遵循：
 * - 独立模块化引擎 + 轻量埋点接入（零膨胀 app.min.js）
 * - 全程 0 Emoji（手绘极简矢量 SVG）
 * - 独立 IndexedDB（milvus_cedar_scales_idb）
 * - han-avatar-delivery & han-chat-card-forward 规范
 * - PolyForm Noncommercial 1.0.0 署名致谢（© 2026 南山君 / Zizuixixiang/cedartoy，0 触碰 vendor/）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CedarScalesAppEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_cedar_scales_idb";
  var DB_VERSION = 1;
  var STORE_NAME = "reports";
  var STYLE_ID = "milvus-cedar-scales-styles";
  var TOAST_ID = "milvus-cedar-scales-toast";

  var SCALE_ORDER = [
    "ecr", "love", "mbti", "big_five", "twelve_affection",
    "lbti", "fwti", "enneagram", "dnd", "sins_virtues", "humanity"
  ];

  var SVGS = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    archive: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 14h4"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><circle cx="12" cy="8" r="0.6" fill="currentColor"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20c1.4-3.6 4-5.2 7-5.2s5.6 1.6 7 5.2"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>',
    compare: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  function getData() {
    return global.CedarScalesData || (typeof require === "function" ? require("./cedar_scales_data.js") : null);
  }
  function getScoring() {
    return global.CedarScalesScoring || (typeof require === "function" ? require("./cedar_scales_scoring.js") : null);
  }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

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
        "z-index:100370;background:rgba(44,40,36,0.95);color:#F7F3EB;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.25);border:1px solid rgba(203,191,169,0.5);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.25s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2300);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
    } catch (_) {}
  }

  // ==================== 1. IndexedDB Archive ====================

  function openArchiveDB() {
    return new Promise(function (resolve) {
      if (!global.indexedDB) return resolve(null);
      try {
        var req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
  }

  function listReports() {
    return openArchiveDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            var arr = Array.isArray(req.result) ? req.result : [];
            arr.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
            resolve(arr);
          };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function saveReport(rec) {
    return openArchiveDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(rec);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function deleteReport(id) {
    return openArchiveDB().then(function (db) {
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

  // ==================== 2. han-avatar-delivery & Character Context ====================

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

  function getUserName() {
    try {
      if (global.localStorage) {
        var personas = safeJsonParse(global.localStorage.getItem("user_personas"), []);
        var activeId = global.localStorage.getItem("active_persona_id") || "";
        var chosen = Array.isArray(personas) ? (personas.find(function (x) { return String(x.id) === String(activeId); }) || personas[0]) : null;
        if (chosen && (chosen.name || chosen.nickname)) return String(chosen.name || chosen.nickname);
      }
    } catch (_) {}
    return "我";
  }

  function buildScaleAnswerPrompt(charObj, scaleDef, recentChatLines) {
    var p = (charObj && (charObj.profile || charObj)) || {};
    var charName = (charObj && (charObj.name || p.name)) || "名士";
    var profileLines = [
      "姓名：" + charName + "（ID:" + (charObj ? charObj.id : "0") + "）",
      p.mbti ? ("MBTI：" + p.mbti) : "",
      p.zodiac || p.constellation ? ("星座：" + (p.zodiac || p.constellation)) : "",
      p.speakingStyle || p.languageStyle || p.tone ? ("语言风格：" + (p.speakingStyle || p.languageStyle || p.tone)) : "",
      p.personality || p.traits ? ("性格特点：" + (p.personality || p.traits)) : "",
      p.background || p.bio || p.desc ? ("个人背景：" + String(p.background || p.bio || p.desc).slice(0, 320)) : "",
    ].filter(Boolean).join("\n");

    var extraCtx = [];
    try {
      if (global.localStorage) {
        var personas = safeJsonParse(global.localStorage.getItem("user_personas"), []);
        var activeId = global.localStorage.getItem("active_persona_id") || "";
        var chosen = Array.isArray(personas) ? (personas.find(function (x) { return String(x.id) === String(activeId); }) || personas[0]) : null;
        if (chosen) extraCtx.push("【用户身份】" + (chosen.name || "广陵王") + (chosen.description ? ("：" + String(chosen.description).slice(0, 180)) : ""));
        var wbs = safeJsonParse(global.localStorage.getItem("world_books"), []) || [];
        var wbLines = [];
        for (var i = 0; i < wbs.length && wbLines.length < 4; i++) {
          if (wbs[i] && wbs[i].enabled !== false && (wbs[i].content || wbs[i].text)) {
            wbLines.push("- " + (wbs[i].title || "条目") + "：" + String(wbs[i].content || wbs[i].text).slice(0, 120));
          }
        }
        if (wbLines.length) extraCtx.push("【开启的世界书】\n" + wbLines.join("\n"));
      }
    } catch (_) {}

    var rangeHint = scaleDef.kind === "likert7"
      ? "每题答 1~7 整数（1非常不同意 ~ 4不确定 ~ 7非常同意）"
      : scaleDef.kind === "likert5"
        ? "每题答 1~5 整数（1非常不同意 ~ 3不确定 ~ 5非常同意）"
        : "每题按选项序号答整数（1, 2, ...）";

    var qListText = scaleDef.items.map(function (it) {
      if (it.options) {
        return it.id + ". " + it.text + " [" + it.options.map(function (o) { return o.v + ":" + o.t; }).join(" | ") + "]";
      }
      return it.id + ". " + it.text;
    }).join("\n");

    var sys =
      "你现在完全扮演以下名士，正在「心测书院」中认真填写一份心理/人格量表。\n" +
      "【角色设定】\n" + profileLines + "\n" +
      (extraCtx.length ? (extraCtx.join("\n") + "\n") : "") +
      (recentChatLines ? ("【近期与用户的传讯记忆】\n" + recentChatLines + "\n") : "") +
      "\n【作答要求】\n" +
      "1. 请完全代入" + charName + "的真实性格、防备心、情感模式与价值观作答，不要刻意迎合满分或好人选项，保持真实反差感。\n" +
      "2. " + rangeHint + "。\n" +
      "3. 仅输出一个纯 JSON 对象，不要 Markdown 代码块：\n" +
      '{"answers":{"1":5,"2":2,...},"highlights":[{"q":3,"thought":"以角色口吻写一句答这题时的内心独白"},...],"comment":"做完这套题后以角色口吻写的一两句总评"}\n' +
      "   - answers 必须覆盖全部 1~" + scaleDef.items.length + " 题；\n" +
      "   - highlights 挑选 3~4 道最有感触的题写内心独白。";

    var usr = "【量表：" + scaleDef.title + "（共 " + scaleDef.items.length + " 题）】\n" + qListText;
    return { systemPrompt: sys, userPrompt: usr };
  }

  function callLLMForScale(promptObj) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        return reject(new Error("当前环境未检测到 sendToLLM 接口，请先在设置中配置模型 API"));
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
        reject(new Error((err && err.message) || String(err || "名士作答失败")));
      }
      try {
        var ret = global.sendToLLM(
          [
            { role: "system", content: promptObj.systemPrompt },
            { role: "user", content: promptObj.userPrompt },
          ],
          { temperature: 0.72, max_tokens: 4096 },
          ok,
          fail
        );
        if (ret && typeof ret.then === "function") {
          ret.then(function (v) { if (v) ok(v); }).catch(fail);
        }
      } catch (e) { fail(e); }
    });
  }

  async function fetchRecentChatSummary(charObj) {
    if (!charObj) return "";
    try {
      var list = [];
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var res = await global.chatHistoryStore.getMessages(charObj.id, 1, 20);
        list = Array.isArray(res) ? res : ((res && Array.isArray(res.messages)) ? res.messages : []);
      }
      if (!list.length && global.localStorage) {
        list = safeJsonParse(global.localStorage.getItem("t8_chat_history_" + charObj.id) || "[]", []);
      }
      var tail = list.slice(-14).filter(function (m) { return m && typeof m.text === "string" && m.text.trim(); });
      if (!tail.length) return "";
      return tail.map(function (m) {
        return (m.isMe ? "用户" : (charObj.name || "名士")) + "：" + m.text.trim().slice(0, 60);
      }).join("\n");
    } catch (_) {
      return "";
    }
  }

  // ==================== 3. Styles ====================

  function ensureStyles() {
    if (!global.document || global.document.getElementById(STYLE_ID)) return;
    var style = global.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".cs-root{position:fixed;inset:0;z-index:9993;background:#EFE9DC;color:#2C2824;display:flex;flex-direction:column;font-family:'Noto Serif SC','Songti SC',serif;overflow:hidden;user-select:none;-webkit-user-select:none;}",
      ".cs-hd{display:flex;align-items:center;justify-content:space-between;padding:max(10px,env(safe-area-inset-top)) 12px 10px;background:rgba(250,247,240,0.94);border-bottom:1px solid rgba(138,125,107,0.22);backdrop-filter:blur(10px);flex-shrink:0;}",
      ".cs-hbtn{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(138,125,107,0.28);background:#FFFDF9;color:#2C2824;border-radius:999px;padding:6px 11px;font-size:12px;cursor:pointer;font-family:inherit;}",
      ".cs-main{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 24px;display:flex;flex-direction:column;gap:11px;max-width:740px;width:100%;margin:0 auto;box-sizing:border-box;}",
      ".cs-card{background:#FAF7F0;border:1px solid rgba(138,125,107,0.28);border-radius:14px;padding:12px;box-shadow:0 6px 20px rgba(44,40,36,0.06);}",
      ".cs-char-strip{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;}",
      ".cs-char-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid rgba(138,125,107,0.3);background:#F3ECE0;color:#473E34;font-size:12px;cursor:pointer;flex-shrink:0;font-family:inherit;}",
      ".cs-char-pill.active{background:#2C2824;color:#FAF7F0;border-color:#2C2824;}",
      ".cs-av{width:22px;height:22px;border-radius:50%;overflow:hidden;background:#D7CBB6;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0;}",
      ".cs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;}",
      ".cs-scale-card{background:#FAF7F0;border:1px solid rgba(138,125,107,0.3);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 14px rgba(44,40,36,0.05);}",
      ".cs-badge{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;}",
      ".cs-badge.me{background:rgba(166,58,50,0.12);color:#A63A32;border:1px solid rgba(166,58,50,0.28);}",
      ".cs-badge.ta{background:rgba(78,106,92,0.12);color:#3B5347;border:1px solid rgba(78,106,92,0.3);}",
      ".cs-btn-row{display:flex;gap:7px;flex-wrap:wrap;}",
      ".cs-btn-pri{flex:1;min-width:96px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:none;background:#A63A32;color:#FAF7F0;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".cs-btn-sec{flex:1;min-width:96px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:1px solid rgba(44,40,36,0.28);background:#F3ECE0;color:#2C2824;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".cs-btn-grn{flex:1;min-width:96px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:none;background:#4E6A5C;color:#FAF7F0;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".cs-opt-btn{width:100%;text-align:left;padding:11px 13px;border-radius:11px;border:1px solid rgba(138,125,107,0.32);background:#FFFDF9;color:#2C2824;font-size:13px;line-height:1.5;cursor:pointer;font-family:inherit;transition:background 0.15s;}",
      ".cs-opt-btn.picked{background:#2C2824;color:#FAF7F0;border-color:#2C2824;}",
      ".cs-prog{height:5px;border-radius:3px;background:#E5DCCB;overflow:hidden;}",
      ".cs-prog-bar{height:100%;background:#A63A32;transition:width 0.2s ease;}",
      ".cs-busy{position:fixed;inset:0;z-index:100355;background:rgba(28,24,20,0.48);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:20px;}",
      ".cs-busy.active{display:flex;}",
      ".cs-busy-box{background:#FAF7F0;border-radius:16px;padding:20px 24px;display:flex;flex-direction:column;align-items:center;gap:10px;border:1px solid rgba(138,125,107,0.35);max-width:300px;text-align:center;}",
      ".cs-spin{width:28px;height:28px;border:2.5px solid rgba(166,58,50,0.22);border-top-color:#A63A32;border-radius:50%;animation:csSpin 0.9s linear infinite;}",
      "@keyframes csSpin{to{transform:rotate(360deg);}}",
      ".cs-modal-bg{position:fixed;inset:0;z-index:100320;background:rgba(28,24,20,0.56);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:14px;}",
      ".cs-modal{background:#FAF7F0;color:#2C2824;border:1px solid rgba(138,125,107,0.36);border-radius:16px;width:100%;max-width:440px;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.28);}",
    ].join("\n");
    global.document.head.appendChild(style);
  }

  // ==================== 4. Main Mount ====================

  function mount(container, options) {
    var data = getData();
    var scoring = getScoring();
    if (!data || !scoring || !container) return { unmount: function () {} };
    ensureStyles();

    var opts = options || {};
    var onClose = typeof opts.onClose === "function" ? opts.onClose : function () {};

    var state = {
      screen: "hall", // "hall" | "quiz" | "report"
      characters: [],
      avatars: {},
      selectedCharId: "",
      reports: [],
      // Quiz state
      quizScaleId: "ecr",
      quizIndex: 0,
      quizAnswers: {},
      // Report state
      activeReport: null,
      peerReport: null,
      busy: false,
      busyText: "",
    };

    var rootEl = global.document.createElement("div");
    rootEl.className = "cs-root";
    container.innerHTML = "";
    container.appendChild(rootEl);

    function getSelectedChar() {
      for (var i = 0; i < state.characters.length; i++) {
        if (String(state.characters[i].id) === String(state.selectedCharId)) return state.characters[i];
      }
      return state.characters[0] || null;
    }

    function findLatestReport(scaleId, subjectKey) {
      for (var i = 0; i < state.reports.length; i++) {
        var r = state.reports[i];
        if (r.scaleId === scaleId && String(r.subjectKey) === String(subjectKey)) return r;
      }
      return null;
    }

    function setBusy(flag, text) {
      state.busy = !!flag;
      state.busyText = text || "";
      var el = rootEl.querySelector("#cs-busy");
      var tx = rootEl.querySelector("#cs-busy-text");
      if (el) el.classList.toggle("active", state.busy);
      if (tx) tx.textContent = state.busyText;
    }

    function openReportView(rec, explicitPeer) {
      state.activeReport = rec;
      if (explicitPeer !== undefined) {
        state.peerReport = explicitPeer;
      } else {
        // Auto-pair with counterpart (if user -> selected char; if char -> user)
        if (rec.subjectKey === "user") {
          var ch = getSelectedChar();
          state.peerReport = ch ? findLatestReport(rec.scaleId, "char_" + ch.id) : null;
        } else {
          state.peerReport = findLatestReport(rec.scaleId, "user");
        }
      }
      state.screen = "report";
      renderUI();
    }

    function startSelfQuiz(scaleId) {
      state.quizScaleId = scaleId;
      state.quizIndex = 0;
      state.quizAnswers = {};
      state.screen = "quiz";
      renderUI();
    }

    function finishSelfQuiz() {
      var def = data[state.quizScaleId];
      var result = scoring.scoreScale(state.quizScaleId, state.quizAnswers);
      var rec = {
        id: "rep_" + Date.now(),
        scaleId: state.quizScaleId,
        scaleTitle: def.title,
        subjectKey: "user",
        subjectName: getUserName(),
        answers: state.quizAnswers,
        result: result,
        highlights: [],
        comment: "",
        createdAt: Date.now(),
      };
      saveReport(rec).then(function () {
        state.reports.unshift(rec);
        openReportView(rec);
        flashToast("测评完成，已存入心测档案");
      });
    }

    async function handleCharacterTakeScale(scaleId) {
      var ch = getSelectedChar();
      if (!ch) { flashToast("请先在传讯中创建至少一位名士"); return; }
      var def = data[scaleId];
      if (!def) return;
      setBusy(true, "正在邀请「" + ch.name + "」填写《" + def.title + "》（" + def.items.length + "题）…");
      try {
        var chatLines = await fetchRecentChatSummary(ch);
        var promptObj = buildScaleAnswerPrompt(ch, def, chatLines);
        var raw = await callLLMForScale(promptObj);
        var parsed = scoring.parseBatchAnswerLLMResponse(raw, def);
        if (!parsed.ok) throw new Error("名士答卷解析失败（" + parsed.error + "），请重试");
        var result = scoring.scoreScale(scaleId, parsed.answers);
        var rec = {
          id: "rep_" + Date.now(),
          scaleId: scaleId,
          scaleTitle: def.title,
          subjectKey: "char_" + ch.id,
          subjectName: ch.name,
          charId: String(ch.id),
          answers: parsed.answers,
          result: result,
          highlights: parsed.highlights,
          comment: parsed.comment,
          createdAt: Date.now(),
        };
        await saveReport(rec);
        state.reports.unshift(rec);
        setBusy(false, "");
        openReportView(rec);
        flashToast(ch.name + "已完成作答：" + result.primaryLabel);
      } catch (err) {
        setBusy(false, "");
        flashToast((err && err.message) || "名士作答失败");
      }
    }

    function formatAnswerOptionText(def, item, val) {
      if (val === undefined || val === null) return "未作答";
      var n = Number(val);
      if (item && Array.isArray(item.options)) {
        var found = item.options.find(function (o) { return Number(o.v) === n; }) || item.options[n - 1];
        return found ? found.t : String(val);
      }
      if (def && Array.isArray(def.scaleLabels) && n >= 1 && n <= def.scaleLabels.length) {
        return def.scaleLabels[n - 1];
      }
      return String(val);
    }

    function openAnswersDetailModal(rec, peer) {
      if (!rec || !global.document || !global.document.body) return;
      var def = data[rec.scaleId];
      if (!def || !Array.isArray(def.items)) return;

      var hlMap = {};
      if (Array.isArray(rec.highlights)) {
        for (var h = 0; h < rec.highlights.length; h++) {
          hlMap[Number(rec.highlights[h].q)] = rec.highlights[h].thought;
        }
      }
      var peerHlMap = {};
      if (peer && Array.isArray(peer.highlights)) {
        for (var ph = 0; ph < peer.highlights.length; ph++) {
          peerHlMap[Number(peer.highlights[ph].q)] = peer.highlights[ph].thought;
        }
      }

      var rowsHtml = def.items.map(function (item) {
        var v1 = rec.answers ? (rec.answers[item.id] !== undefined ? rec.answers[item.id] : rec.answers[String(item.id)]) : undefined;
        var t1 = formatAnswerOptionText(def, item, v1);
        var v2 = peer && peer.answers ? (peer.answers[item.id] !== undefined ? peer.answers[item.id] : peer.answers[String(item.id)]) : undefined;
        var t2 = peer ? formatAnswerOptionText(def, item, v2) : "";
        var same = peer && v1 !== undefined && v2 !== undefined && Number(v1) === Number(v2);

        return (
          '<div style="padding:9px 10px;border-radius:10px;border:1px solid rgba(138,125,107,0.24);background:#FFFDF9;display:flex;flex-direction:column;gap:5px;">' +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
              '<div style="font-size:12px;font-weight:700;color:#2C2824;line-height:1.45;">' + item.id + '. ' + escHtml(item.text) + '</div>' +
              (peer ? '<span style="font-size:10px;padding:1px 6px;border-radius:999px;flex-shrink:0;' +
                (same ? 'background:rgba(78,106,92,0.14);color:#3B5347;' : 'background:rgba(166,58,50,0.1);color:#A63A32;') + '">' +
                (same ? "同选" : "不同") + '</span>' : '') +
            '</div>' +
            '<div style="font-size:12px;color:#A63A32;line-height:1.45;">' +
              '<strong>' + escHtml(rec.subjectName || "受测者") + '：</strong>' + escHtml(t1) +
            '</div>' +
            (hlMap[item.id]
              ? '<div style="font-size:11px;color:#5D5346;background:#F4EFE4;padding:4px 8px;border-radius:7px;line-height:1.45;">独白：「' + escHtml(hlMap[item.id]) + '」</div>'
              : '') +
            (peer
              ? '<div style="font-size:12px;color:#3B5347;line-height:1.45;"><strong>' + escHtml(peer.subjectName || "对照方") + '：</strong>' + escHtml(t2) + '</div>' +
                (peerHlMap[item.id]
                  ? '<div style="font-size:11px;color:#3B5347;background:#EAF0EC;padding:4px 8px;border-radius:7px;line-height:1.45;">' + escHtml(peer.subjectName) + '独白：「' + escHtml(peerHlMap[item.id]) + '」</div>'
                  : '')
              : '') +
          '</div>'
        );
      }).join("");

      var bg = global.document.createElement("div");
      bg.className = "cs-modal-bg";
      bg.innerHTML =
        '<div class="cs-modal" style="max-width:480px;max-height:86vh;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
            '<span>' + escHtml(rec.subjectName) + (peer ? (" × " + escHtml(peer.subjectName)) : "") + ' · 完整答卷（' + def.items.length + '题）</span>' +
            '<button class="cs-hbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:11px 13px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function openArchiveModal() {
      var bg = global.document.createElement("div");
      bg.className = "cs-modal-bg";
      bg.innerHTML =
        '<div class="cs-modal">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
            '<span>心测档案库（共 ' + state.reports.length + ' 份）</span>' +
            '<button class="cs-hbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">' +
            (state.reports.length
              ? state.reports.map(function (r) {
                  return '<div data-open-rep="' + escHtml(r.id) + '" style="display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:11px;border:1px solid rgba(138,125,107,0.26);background:#FFFDF9;cursor:pointer;">' +
                    '<div style="flex:1;min-width:0;">' +
                      '<div style="font-size:13px;font-weight:700;">' + escHtml(r.scaleTitle) + ' · ' + escHtml(r.subjectName) + '</div>' +
                      '<div style="font-size:12px;color:#A63A32;margin-top:2px;font-weight:600;">' + escHtml(r.result ? r.result.primaryLabel : "") + '</div>' +
                    '</div>' +
                    '<button class="cs-hbtn" data-del-rep="' + escHtml(r.id) + '" style="padding:5px 8px;">' + SVGS.trash + '</button>' +
                  '</div>';
                }).join("")
              : '<div style="font-size:12px;color:#7C7060;text-align:center;padding:24px 0;">暂无历史测评记录</div>') +
          '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) { bg.remove(); return; }
        var del = ev.target.closest("[data-del-rep]");
        if (del) {
          ev.stopPropagation();
          var delId = del.getAttribute("data-del-rep");
          deleteReport(delId).then(function () {
            state.reports = state.reports.filter(function (x) { return x.id !== delId; });
            bg.remove();
            renderUI();
            openArchiveModal();
          });
          return;
        }
        var open = ev.target.closest("[data-open-rep]");
        if (open) {
          var oid = open.getAttribute("data-open-rep");
          var found = state.reports.find(function (x) { return x.id === oid; });
          if (found) { bg.remove(); openReportView(found); }
        }
      });
      global.document.body.appendChild(bg);
    }

    function openCreditsModal() {
      var bg = global.document.createElement("div");
      bg.className = "cs-modal-bg";
      bg.innerHTML =
        '<div class="cs-modal">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
            '<span>关于心测书院与协议声明</span>' +
            '<button class="cs-hbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:12px 14px;font-size:12px;line-height:1.65;color:#4E453B;display:flex;flex-direction:column;gap:8px;">' +
            '<div>心测书院内置 11 套纯前端心理、人格与恋爱量表，支持用户自测、请传讯名士代入完整人设批量作答（可查看每题作答明细）、人机双人同屏对照、宣纸报告 PNG 导出与传讯主线/支线转发。所有测评仅供娱乐与角色互动参考，不构成专业心理诊断。</div>' +
            '<div style="padding:10px;border-radius:10px;background:#F2EBD9;border:1px solid rgba(138,125,107,0.28);">' +
              '<strong>开源协议致谢（PolyForm Noncommercial 1.0.0）</strong><br/>' +
              '11 套量表题库与计分逻辑改编自开源项目 <code>Zizuixixiang/cedartoy</code>（© 2026 南山君，PolyForm Noncommercial License 1.0.0，仅限永久非商业用途；未包含原仓库 vendor/ 目录任何第三方游戏）。<br/>' +
              'IPIP 大五人格为国际公有领域学术量表；九型人格题库上游源自 <code>kcdjmaxx/enneagram-llm-evaluator</code>（MIT License）。' +
            '</div>' +
          '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function renderHallHtml() {
      var selCh = getSelectedChar();
      var charStrip =
        '<div class="cs-card">' +
          '<div style="font-size:12px;color:#6E6254;margin-bottom:7px;">选择共测传讯名士（用于「请TA作答」与双人契合对照）：</div>' +
          '<div class="cs-char-strip">' +
            (state.characters.length
              ? state.characters.map(function (c) {
                  var cid = String(c.id), av = state.avatars[cid] || "";
                  return '<button class="cs-char-pill' + (cid === String(state.selectedCharId) ? " active" : "") + '" data-pick-char="' + escHtml(cid) + '">' +
                    '<span class="cs-av">' + (av ? '<img src="' + escHtml(av) + '" style="width:100%;height:100%;object-fit:cover;">' : escHtml(String(c.name || "名").slice(0, 1))) + '</span>' +
                    '<span>' + escHtml(c.name) + '</span>' +
                  '</button>';
                }).join("")
              : '<div style="font-size:12px;color:#7C7060;">暂未检测到传讯名士，仍可先自测全部量表</div>') +
          '</div>' +
        '</div>';

      var cards = SCALE_ORDER.map(function (sid) {
        var def = data[sid];
        var myRec = findLatestReport(sid, "user");
        var taRec = selCh ? findLatestReport(sid, "char_" + selCh.id) : null;
        return (
          '<div class="cs-scale-card">' +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;">' +
              '<div>' +
                '<div style="font-size:14px;font-weight:700;">' + escHtml(def.title) + '</div>' +
                '<div style="font-size:11px;color:#7C7060;margin-top:2px;">' + escHtml(def.subtitle) + '</div>' +
              '</div>' +
              '<div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">' +
                (myRec ? '<span class="cs-badge me">我:' + escHtml(myRec.result.primaryLabel.slice(0, 6)) + '</span>' : '') +
                (taRec ? '<span class="cs-badge ta">' + escHtml(selCh.name.slice(0, 3)) + ':' + escHtml(taRec.result.primaryLabel.slice(0, 5)) + '</span>' : '') +
              '</div>' +
            '</div>' +
            '<div class="cs-btn-row">' +
              '<button class="cs-btn-sec" data-self-quiz="' + sid + '">' + SVGS.user + '<span>我自己测</span></button>' +
              '<button class="cs-btn-pri" data-char-quiz="' + sid + '">' + SVGS.spark + '<span>请' + escHtml(selCh ? selCh.name.slice(0, 4) : "名士") + '答</span></button>' +
              ((myRec && taRec) ? '<button class="cs-btn-grn" data-dual-view="' + sid + '">' + SVGS.compare + '<span>双人对照</span></button>' : '') +
            '</div>' +
          '</div>'
        );
      }).join("");

      return charStrip + '<div class="cs-grid">' + cards + '</div>';
    }

    function renderQuizHtml() {
      var def = data[state.quizScaleId];
      var item = def.items[state.quizIndex];
      var pct = Math.round(((state.quizIndex + 1) / def.items.length) * 100);
      var curAns = state.quizAnswers[item.id];

      var options = item.options
        ? item.options.map(function (o) { return { v: o.v, t: o.t }; })
        : (def.scaleLabels || []).map(function (lbl, idx) { return { v: idx + 1, t: lbl }; });

      return (
        '<div class="cs-card" style="display:flex;flex-direction:column;gap:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#6E6254;">' +
            '<span>' + escHtml(def.title) + '</span>' +
            '<span>第 ' + (state.quizIndex + 1) + ' / ' + def.items.length + ' 题</span>' +
          '</div>' +
          '<div class="cs-prog"><div class="cs-prog-bar" style="width:' + pct + '%;"></div></div>' +
          '<div style="font-size:16px;font-weight:700;line-height:1.6;padding:6px 0;">' + escHtml(item.text) + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            options.map(function (o) {
              return '<button class="cs-opt-btn' + (Number(curAns) === Number(o.v) ? " picked" : "") + '" data-ans="' + o.v + '">' + escHtml(o.t) + '</button>';
            }).join("") +
          '</div>' +
          '<div class="cs-btn-row" style="margin-top:4px;">' +
            '<button class="cs-btn-sec" data-act="quiz-prev"' + (state.quizIndex === 0 ? " disabled" : "") + '>上一题</button>' +
            '<button class="cs-btn-sec" data-act="go-hall">返回书院</button>' +
          '</div>' +
        '</div>'
      );
    }

    function renderReportHtml() {
      var rec = state.activeReport;
      if (!rec) return "";
      var peer = state.peerReport;
      var selCh = getSelectedChar();
      var sameScalePeers = state.reports.filter(function (x) { return x.scaleId === rec.scaleId && x.id !== rec.id; });
      var chartSvg = scoring.renderResultSvg(rec.scaleId, rec, peer);
      var dualNote = peer ? scoring.buildDualComparisonNote(rec.scaleId, rec, peer) : "";

      return (
        '<div class="cs-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            '<div style="font-size:12px;color:#7C7060;">' + escHtml(rec.scaleTitle) + ' · 受测者：<strong>' + escHtml(rec.subjectName) + '</strong></div>' +
            (peer ? '<span class="cs-badge ta">对照中：' + escHtml(peer.subjectName) + '</span>' : '') +
          '</div>' +
          '<div style="font-size:21px;font-weight:700;color:#A63A32;">' + escHtml(rec.result.primaryLabel) + '</div>' +
          '<div style="font-size:13px;color:#473E34;line-height:1.6;">' + escHtml(rec.result.summary) + '</div>' +
          chartSvg +
          (dualNote ? '<div style="padding:9px 11px;border-radius:10px;background:#EAF0EC;color:#354E41;font-size:12px;line-height:1.55;"><strong>双人对照解析：</strong>' + escHtml(dualNote) + '</div>' : '') +
          (Array.isArray(rec.highlights) && rec.highlights.length
            ? '<div style="padding:10px 12px;border-radius:10px;background:#F3ECE0;display:flex;flex-direction:column;gap:6px;">' +
                '<div style="font-size:12px;font-weight:700;color:#5D5346;">' + escHtml(rec.subjectName) + '的答题内心独白</div>' +
                rec.highlights.map(function (h) {
                  return '<div style="font-size:12px;color:#3D352D;line-height:1.55;"><strong>Q' + escHtml(h.q) + '：</strong>' + escHtml(h.thought) + '</div>';
                }).join("") +
              '</div>'
            : '') +
          (rec.comment ? '<div style="font-size:12px;color:#5D5346;font-style:italic;padding:6px 10px;border-left:3px solid #A63A32;">「' + escHtml(rec.comment) + '」</div>' : '') +
          (sameScalePeers.length
            ? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:#6E6254;">' +
                '<span>切换双人对照：</span>' +
                '<button class="cs-hbtn" data-set-peer="" style="padding:3px 9px;' + (!peer ? "background:#2C2824;color:#FAF7F0;" : "") + '">单人视图</button>' +
                sameScalePeers.slice(0, 6).map(function (p) {
                  var act = peer && peer.id === p.id;
                  return '<button class="cs-hbtn" data-set-peer="' + escHtml(p.id) + '" style="padding:3px 9px;' + (act ? "background:#4E6A5C;color:#FAF7F0;border-color:#4E6A5C;" : "") + '">' + escHtml(p.subjectName) + '</button>';
                }).join("") +
              '</div>'
            : '') +
          '<div class="cs-btn-row">' +
            '<button class="cs-btn-sec" data-act="view-answers">' + SVGS.archive + '<span>查看全部作答选项</span></button>' +
            (rec.subjectKey === "user" && selCh ? '<button class="cs-btn-grn" data-char-quiz="' + rec.scaleId + '">' + SVGS.spark + '<span>请' + escHtml(selCh.name.slice(0, 4)) + '同测对比</span></button>' : '') +
          '</div>' +
          '<div class="cs-btn-row">' +
            '<button class="cs-btn-sec" data-act="dl-png">' + SVGS.download + '<span>导出报告PNG</span></button>' +
            '<button class="cs-btn-pri" data-act="forward">' + SVGS.send + '<span>转发至传讯</span></button>' +
          '</div>' +
          '<button class="cs-btn-sec" data-act="go-hall">返回量表大厅</button>' +
        '</div>'
      );
    }

    function renderUI() {
      var bodyHtml = state.screen === "quiz" ? renderQuizHtml() : state.screen === "report" ? renderReportHtml() : renderHallHtml();
      rootEl.innerHTML =
        '<div class="cs-hd">' +
          '<button class="cs-hbtn" data-act="back">' + SVGS.back + '<span>' + (state.screen === "hall" ? "返回" : "大厅") + '</span></button>' +
          '<div style="text-align:center;"><div style="font-size:15px;font-weight:700;letter-spacing:1.2px;">心测书院</div><div style="font-size:10px;color:#7C7060;">灵魂量表 · 人机双人对测</div></div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button class="cs-hbtn" data-act="archive">' + SVGS.archive + '<span>档案</span></button>' +
            '<button class="cs-hbtn" data-act="credits" style="padding:6px 8px;">' + SVGS.info + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="cs-main">' + bodyHtml + '</div>' +
        '<div class="cs-busy' + (state.busy ? " active" : "") + '" id="cs-busy">' +
          '<div class="cs-busy-box"><div class="cs-spin"></div><div id="cs-busy-text" style="font-size:13px;color:#3D352D;line-height:1.5;">' + escHtml(state.busyText) + '</div></div>' +
        '</div>';
    }

    rootEl.addEventListener("click", function (ev) {
      var pickChar = ev.target.closest("[data-pick-char]");
      if (pickChar) { state.selectedCharId = pickChar.getAttribute("data-pick-char"); renderUI(); return; }
      var selfBtn = ev.target.closest("[data-self-quiz]");
      if (selfBtn) { startSelfQuiz(selfBtn.getAttribute("data-self-quiz")); return; }
      var charBtn = ev.target.closest("[data-char-quiz]");
      if (charBtn) { handleCharacterTakeScale(charBtn.getAttribute("data-char-quiz")); return; }
      var dualBtn = ev.target.closest("[data-dual-view]");
      if (dualBtn) {
        var sid = dualBtn.getAttribute("data-dual-view");
        var ch = getSelectedChar();
        var myR = findLatestReport(sid, "user");
        var taR = ch ? findLatestReport(sid, "char_" + ch.id) : null;
        if (myR) openReportView(myR, taR);
        return;
      }
      var ansBtn = ev.target.closest("[data-ans]");
      if (ansBtn) {
        var def = data[state.quizScaleId];
        var item = def.items[state.quizIndex];
        state.quizAnswers[item.id] = Number(ansBtn.getAttribute("data-ans"));
        if (state.quizIndex + 1 < def.items.length) {
          state.quizIndex++;
          renderUI();
        } else {
          finishSelfQuiz();
        }
        return;
      }
      var peerBtn = ev.target.closest("[data-set-peer]");
      if (peerBtn) {
        var pid = peerBtn.getAttribute("data-set-peer");
        state.peerReport = pid ? (state.reports.find(function (x) { return x.id === pid; }) || null) : null;
        renderUI();
        return;
      }

      var actBtn = ev.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");
      if (act === "back") {
        if (state.screen !== "hall") { state.screen = "hall"; renderUI(); }
        else { rootEl.remove(); onClose(); }
      } else if (act === "go-hall") {
        state.screen = "hall"; renderUI();
      } else if (act === "quiz-prev") {
        if (state.quizIndex > 0) { state.quizIndex--; renderUI(); }
      } else if (act === "view-answers") {
        openAnswersDetailModal(state.activeReport, state.peerReport);
      } else if (act === "archive") {
        openArchiveModal();
      } else if (act === "credits") {
        openCreditsModal();
      } else if (act === "dl-png") {
        var url = scoring.exportReportPng(state.activeReport, state.peerReport);
        if (!url) return;
        var a = global.document.createElement("a");
        a.href = url;
        a.download = (state.activeReport.scaleTitle || "心测报告") + "_" + (state.activeReport.subjectName || "") + ".png";
        global.document.body.appendChild(a);
        a.click();
        global.document.body.removeChild(a);
        flashToast("已导出宣纸测评报告 PNG");
      } else if (act === "forward") {
        if (global.CedarScalesForwardEngine && typeof global.CedarScalesForwardEngine.openForwardPicker === "function") {
          global.CedarScalesForwardEngine.openForwardPicker(state.activeReport, state.peerReport);
        } else {
          flashToast("传讯转发引擎未加载");
        }
      }
    });

    Promise.all([loadSingleCharactersAsync(), listReports()]).then(function (res) {
      var chars = res[0] || [];
      state.reports = res[1] || [];
      if (chars.length) {
        state.characters = chars;
        state.selectedCharId = String(chars[0].id);
      }
      return Promise.all(state.characters.map(function (c) {
        return resolveCharacterAvatar(c).then(function (url) { if (url) state.avatars[String(c.id)] = url; });
      }));
    }).then(function () {
      renderUI();
    });

    renderUI();
    return {
      unmount: function () { if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); },
    };
  }

  function CedarScalesApp(props) {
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
    CedarScalesApp: CedarScalesApp,
    buildScaleAnswerPrompt: buildScaleAnswerPrompt,
    listReports: listReports,
  };
});

