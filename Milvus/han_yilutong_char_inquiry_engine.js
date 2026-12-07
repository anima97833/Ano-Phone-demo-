/**
 * Milvus/han_yilutong_char_inquiry_engine.js
 * 「游戏 · 东汉驿路通：传讯名士行程问询」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄埋点，绝不膨胀主包）；100% 零 Emoji（全手绘极简古风 SVG）
 * 2. 独立 IndexedDB（HanYilutongCharInquiryDB v1，Store：char_inquiries），不污染 localStorage 与原 yilutong_route_history
 * 3. 全维度真实上下文采集：
 *    - 角色 6 维配置（姓名与ID / MBTI / 星座 / 语言风格 / 性格特点 / 个人背景）
 *    - 用户「设置-身份配置库」当前激活设定
 *    - 用户「设置-世界书设置」中已开启的世界书条目
 *    - 角色自身可能经历的活人感日常事件 + 可选记忆胶囊佐证
 *    - 传讯中该名士与用户的最近 30 条真实聊天上下文
 * 4. 单次生成 3~5 条跨日期行程问询，3 级断尾 JSON 抢救 + 东汉十三州郡县校准 + 单角色并发锁
 * 5. 提供手绘 SVG 触发器、传讯名士选择名单抽屉、名士行程问询视图、完整驿路详情卡、历史双栏「名士行程」视图与顶栏返回智能拦截
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.HanYilutongInquiryEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanYilutongCharInquiryDB";
  var DB_VERSION = 1;
  var STORE_NAME = "char_inquiries";
  var CHANGE_EVENT = "han-yilutong-inquiry-changed";

  var VALID_TRANSPORTS = ["步行", "乘马", "马车", "漕运", "栈道"];
  var VALID_SHICHEN = ["子时", "丑时", "寅时", "卯时", "辰时", "巳时", "午时", "未时", "申时", "酉时", "戌时", "亥时"];

  // 东汉十三州标准郡县表（与 T13MapPage 保持完全一致）
  var HAN_REGIONS = [
    { id: "凉州", counties: ["陇西郡", "汉阳郡", "武都郡", "金城郡", "安定郡", "北地郡", "武威郡", "张掖郡", "酒泉郡", "敦煌郡"] },
    { id: "幽州", counties: ["涿郡", "广阳郡", "代郡", "上谷郡", "渔阳郡", "右北平郡", "辽西郡", "辽东郡", "玄菟郡", "乐浪郡"] },
    { id: "并州", counties: ["太原郡", "上党郡", "西河郡", "云中郡", "定襄郡", "雁门郡", "五原郡", "朔方郡"] },
    { id: "冀州", counties: ["魏郡", "巨鹿郡", "常山郡", "中山国", "安平国", "河间国", "清河国", "赵国", "渤海郡"] },
    { id: "青州", counties: ["平原郡", "济南国", "乐安国", "北海国", "东莱郡", "齐国"] },
    { id: "司隶", counties: ["河南尹", "河内郡", "河东郡", "弘农郡", "京兆尹", "左冯翊", "右扶风"] },
    { id: "兖州", counties: ["陈留郡", "东郡", "东平国", "任城国", "泰山郡", "济北国", "山阳郡", "济阴郡"] },
    { id: "徐州", counties: ["东海郡", "琅邪国", "彭城国", "广陵郡", "下邳国"] },
    { id: "豫州", counties: ["颍川郡", "汝南郡", "梁国", "沛国", "陈国", "鲁国"] },
    { id: "益州", counties: ["汉中郡", "巴郡", "广汉郡", "蜀郡", "犍为郡", "牂牁郡", "越巂郡", "益州郡", "永昌郡"] },
    { id: "荆州", counties: ["南阳郡", "南郡", "江夏郡", "零陵郡", "桂阳郡", "武陵郡", "长沙郡"] },
    { id: "扬州", counties: ["九江郡", "庐江郡", "丹阳郡", "吴郡", "豫章郡", "会稽郡"] },
    { id: "交州", counties: ["南海郡", "苍梧郡", "郁林郡", "合浦郡", "交趾郡", "九真郡", "日南郡"] }
  ];

  var _dbPromise = null;
  var _inFlightMap = {};
  var _styleInjected = false;
  var _overlayEl = null;
  var _detailOverlayEl = null;

  // ==================== 基础工具 ====================

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDateYMD(d) {
    var dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt.getTime())) dt = new Date();
    return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate());
  }

  function shiftDateYMD(baseDate, deltaDays) {
    var dt = new Date(baseDate.getTime());
    dt.setDate(dt.getDate() + deltaDays);
    return formatDateYMD(dt);
  }

  function isValidYMD(s) {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
  }

  function genId() {
    return "ylt_inq_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
  }

  function emitChanged(detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: detail || {} }));
      }
    } catch (_) { }
  }

  // ==================== 1. 独立 IndexedDB ====================

  function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            var store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
            store.createIndex("by_charId", "charId", { unique: false });
            store.createIndex("by_createdAt", "createdAt", { unique: false });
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

  function sortRecordsDesc(list) {
    return (Array.isArray(list) ? list.slice() : []).sort(function (a, b) {
      var da = String((a && a.queryDate) || "");
      var db = String((b && b.queryDate) || "");
      if (da !== db) return db.localeCompare(da);
      return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
    });
  }

  function getAll() {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () { resolve(sortRecordsDesc(req.result || [])); };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function getByChar(charId) {
    var cid = String(charId == null ? "" : charId);
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var idx = tx.objectStore(STORE_NAME).index("by_charId");
          var req = idx.getAll(cid);
          req.onsuccess = function () { resolve(sortRecordsDesc(req.result || [])); };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function addBatch(records) {
    var arr = Array.isArray(records) ? records.filter(Boolean) : [];
    if (!arr.length) return Promise.resolve([]);
    return openDB().then(function (db) {
      if (!db) return arr;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          var store = tx.objectStore(STORE_NAME);
          arr.forEach(function (rec) { store.put(rec); });
          tx.oncomplete = function () {
            emitChanged({ action: "add", count: arr.length });
            resolve(arr);
          };
          tx.onerror = function () { resolve(arr); };
        } catch (_) { resolve(arr); }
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
          tx.oncomplete = function () {
            emitChanged({ action: "delete", id: id });
            resolve(true);
          };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function clearByChar(charId) {
    var cid = String(charId == null ? "" : charId);
    return getByChar(cid).then(function (items) {
      if (!items.length) return true;
      return openDB().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(STORE_NAME, "readwrite");
            var store = tx.objectStore(STORE_NAME);
            items.forEach(function (it) { store.delete(it.id); });
            tx.oncomplete = function () {
              emitChanged({ action: "clearChar", charId: cid });
              resolve(true);
            };
            tx.onerror = function () { resolve(false); };
          } catch (_) { resolve(false); }
        });
      });
    });
  }

  function clearAll() {
    return openDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = function () {
            emitChanged({ action: "clearAll" });
            resolve(true);
          };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  // ==================== 2. 传讯名士列表与全维度上下文采集 ====================

  function extractCharacterSixDims(raw, settingsFallback) {
    var src = raw && typeof raw === "object" ? raw : {};
    var p = (src.profile && typeof src.profile === "object") ? src.profile : {};
    var sf = (settingsFallback && typeof settingsFallback === "object") ? settingsFallback : {};
    var sfp = (sf.profile && typeof sf.profile === "object") ? sf.profile : sf;

    var pick = function () {
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
      }
      return "";
    };

    return {
      id: String(src.id !== undefined ? src.id : (sf.id !== undefined ? sf.id : "")),
      rawId: src.id !== undefined ? src.id : sf.id,
      name: pick(src.name, p.name, sf.name, "传讯名士"),
      avatar: pick(src.avatar, p.avatar, sf.avatar, ""),
      mbti: pick(p.mbti, src.mbti, sfp.mbti, ""),
      constellation: pick(p.constellation, p.zodiac, src.constellation, src.zodiac, sfp.constellation, sfp.zodiac, ""),
      languageStyle: pick(p.languageStyle, p.speechStyle, p.speakingStyle, src.languageStyle, src.speechStyle, sfp.languageStyle, sfp.speechStyle, ""),
      personality: pick(p.personality, src.personality, sfp.personality, ""),
      background: pick(p.background, p.bio, p.description, p.systemPrompt, src.background, src.bio, src.description, sfp.background, sfp.bio, "")
    };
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

  async function resolveCharAvatar(raw, fallback, xiuyiAvatarMap) {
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
        // 保留原始数字键（IndexedDB avatarStore.get 严格区分 Number 与 String）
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
    if (fallback && typeof fallback === "object") {
      pushCand(fallback.avatar);
      if (fallback.profile) pushCand(fallback.profile.avatar);
    }

    var store = global.avatarStore || (typeof avatarStore !== "undefined" ? avatarStore : null);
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
      } catch (_) { }
      try {
        if (typeof global.resolveAvatarUrl === "function") {
          var resolved = await global.resolveAvatarUrl(cand, "");
          if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
            return resolved;
          }
        }
      } catch (_) { }
    }
    return "";
  }

  async function listCharacters() {
    var rawEntries = [];
    var settingsMap = {};
    var xiuyiAvatarMap = {};
    try {
      var rawSm = global.localStorage && global.localStorage.getItem("character_settings");
      if (rawSm) settingsMap = JSON.parse(rawSm) || {};
    } catch (_) { }
    try {
      var rawXm = global.localStorage && global.localStorage.getItem("绣衣楼头像");
      if (rawXm) xiuyiAvatarMap = JSON.parse(rawXm) || {};
    } catch (_) { }

    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) {
          all.forEach(function (c) {
            if (!isValidSingleCharacter(c)) return;
            var fallback = settingsMap[String(c.id)] || settingsMap[c.name] || null;
            rawEntries.push({ raw: c, fallback: fallback });
          });
        }
      }
    } catch (_) { }

    // 兜底：若 chatCharacterStore 未返回数据，从 character_settings 恢复（同样严格过滤）
    if (!rawEntries.length && settingsMap && typeof settingsMap === "object") {
      Object.keys(settingsMap).forEach(function (k) {
        var v = settingsMap[k];
        if (!v || typeof v !== "object") return;
        var merged = Object.assign({ id: k }, v);
        if (!isValidSingleCharacter(merged)) return;
        rawEntries.push({ raw: merged, fallback: null });
      });
    }

    var list = await Promise.all(rawEntries.map(async function (entry) {
      var info = extractCharacterSixDims(entry.raw, entry.fallback);
      info.avatar = await resolveCharAvatar(entry.raw, entry.fallback, xiuyiAvatarMap);
      info.rawObj = entry.raw;
      return info;
    }));

    return list.filter(function (c) { return c && c.id && c.name && c.name !== "传讯名士"; });
  }

  async function collectInquiryContext(charOrId) {
    var now = new Date();
    var todayStr = formatDateYMD(now);
    var charId = (charOrId && typeof charOrId === "object") ? String(charOrId.id) : String(charOrId || "");

    // 1. 自身角色 6 维配置
    var allChars = await listCharacters();
    var matched = allChars.find(function (c) { return String(c.id) === charId; });
    var charProfile = matched || extractCharacterSixDims(typeof charOrId === "object" ? charOrId : { id: charId }, null);

    // 2. 用户「设置-身份配置库」当前激活设定
    var userPersona = { name: "主公", identity: "", personality: "", bio: "" };
    try {
      var ls = global.localStorage;
      if (ls) {
        var activeId = ls.getItem("active_persona_id") || ls.getItem("active_user_persona_id") || ls.getItem("t8_active_user_persona_id") || "";
        var upRaw = ls.getItem("user_personas") || ls.getItem("t8_user_personas") || "[]";
        var upList = JSON.parse(upRaw);
        if (Array.isArray(upList) && upList.length) {
          var activeUP = activeId
            ? upList.find(function (x) { return x && String(x.id) === String(activeId); })
            : upList[0];
          if (!activeUP) activeUP = upList[0];
          if (activeUP) {
            userPersona = {
              name: String(activeUP.name || "主公").trim(),
              identity: String(activeUP.identity || activeUP.title || "").trim().slice(0, 80),
              personality: String(activeUP.personality || "").trim().slice(0, 100),
              bio: String(activeUP.bio || activeUP.description || activeUP.background || "").trim().slice(0, 160)
            };
          }
        }
      }
    } catch (_) { }

    // 3. 用户「设置-世界书设置」中开启的世界书条目
    var worldBookText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wbRes = await global.getWorldBookContext(charProfile.rawId !== undefined ? charProfile.rawId : charProfile.id);
        worldBookText = String(wbRes || "").trim().slice(0, 900);
      }
      if (!worldBookText && global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wb = await global.worldBookStore.getData();
        var entries = Array.isArray(wb) ? wb : (wb && Array.isArray(wb.entries) ? wb.entries : []);
        worldBookText = entries
          .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
          .map(function (e) {
            var t = String(e.title || e.name || "").trim();
            var c = String(e.content || e.text || "").trim().slice(0, 180);
            return t ? (t + "：" + c) : c;
          })
          .filter(Boolean)
          .slice(0, 6)
          .join("\n")
          .slice(0, 900);
      }
    } catch (_) { }

    // 4. 传讯中该角色与用户的最近 30 条聊天上下文
    var rawMsgs = [];
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getRecentMessages === "function") {
        var candidateKeys = [charProfile.id];
        if (charProfile.rawId !== undefined && candidateKeys.indexOf(charProfile.rawId) < 0) {
          candidateKeys.unshift(charProfile.rawId);
        }
        if (/^\d+$/.test(charProfile.id)) {
          var numKey = Number(charProfile.id);
          if (candidateKeys.indexOf(numKey) < 0) candidateKeys.push(numKey);
        }
        for (var k = 0; k < candidateKeys.length; k++) {
          var res = await global.chatHistoryStore.getRecentMessages(candidateKeys[k], 30);
          var arr = Array.isArray(res) ? res : (res && Array.isArray(res.messages) ? res.messages : []);
          if (arr.length > 0) {
            rawMsgs = arr.slice(-30);
            break;
          }
        }
      }
    } catch (_) { }

    var chatLines = rawMsgs.map(function (m) {
      if (!m || typeof m !== "object") return "";
      var txt = String(m.text || (typeof m.content === "string" ? m.content : "") || "")
        .replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]")
        .replace(/\s+/g, " ")
        .trim();
      if (!txt) return "";
      var speaker = (m.isMe || m.role === "user") ? userPersona.name : charProfile.name;
      return speaker + "：" + txt.slice(0, 110);
    }).filter(Boolean).slice(-30);

    var recentChatText = chatLines.join("\n").slice(0, 2200);

    // 5. 可选记忆胶囊佐证（增强活人感连续性）
    var capsuleText = "";
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(charProfile.id);
        if (Array.isArray(caps) && caps.length) {
          capsuleText = caps.slice(0, 5)
            .map(function (c) { return String((c && (c.summary || c.content || c.text)) || "").trim(); })
            .filter(Boolean)
            .join("；")
            .slice(0, 400);
        }
      }
    } catch (_) { }

    return {
      todayStr: todayStr,
      charProfile: charProfile,
      userPersona: userPersona,
      worldBookText: worldBookText,
      recentChatText: recentChatText,
      recentChatCount: chatLines.length,
      capsuleText: capsuleText
    };
  }

  // ==================== 3. Prompt 构造 + 3 级 JSON 抢救 + 十三州校验 ====================

  function buildPromptMessages(ctx) {
    var c = ctx.charProfile;
    var u = ctx.userPersona;
    var regionListText = HAN_REGIONS.map(function (r) {
      return r.id + "（" + r.counties.slice(0, 5).join("、") + "等）";
    }).join("；");

    var profileLines = [
      "- 角色姓名：" + c.name + "（ID：" + c.id + "）",
      c.mbti ? "- MBTI 性格类型：" + c.mbti : "",
      c.constellation ? "- 星座：" + c.constellation : "",
      c.languageStyle ? "- 语言风格：" + c.languageStyle.slice(0, 160) : "",
      c.personality ? "- 性格特点：" + c.personality.slice(0, 200) : "",
      c.background ? "- 个人背景：" + c.background.slice(0, 260) : ""
    ].filter(Boolean).join("\n");

    var userLines = [
      "- 称呼/姓名：" + u.name,
      u.identity ? "- 身份设定：" + u.identity : "",
      u.personality ? "- 性格特征：" + u.personality : "",
      u.bio ? "- 背景简介：" + u.bio : ""
    ].filter(Boolean).join("\n");

    var sysPrompt =
      "你是「东汉驿路通」的名士行程档案重构引擎。你需要完全代入角色【" + c.name + "】的真实生活视角，还原TA近期偷偷或随手在「东汉驿路通」里查阅过的 3~5 条行程问询记录。\n" +
      "要求：\n" +
      "1. 极具「活人感」：不要全是干巴巴的公文或只围着用户打转；必须自然混合角色自身独立生活会遇到的事（公务巡查、军情/商路探查、寻访旧友、采买名物、微恙求医、烦闷散心等）以及与用户近期传讯对话呼应的私心念想（如想赴约、捎带特产、确认归程）。\n" +
      "2. 严格贴合角色 MBTI、星座、语言风格、性格特点与个人背景，在 queryIntent（查问缘由）与 innerNote（内心眉批/随手私语）中体现鲜明人设。\n" +
      "3. 生成 3~5 条记录，且必须分布在【" + ctx.todayStr + "】往前 14 天内的不同日期（queryDate 为 YYYY-MM-DD，尽量错开不同日期，不要全在同一天）。\n" +
      "4. 起点与终点必须严格选自东汉十三州真实郡县，且起终点不能相同；出行方式仅限：步行、乘马、马车、漕运、栈道。\n" +
      "5. 严格只输出纯 JSON 对象，不要包含 markdown 代码块或任何多余解释，全程禁止使用任何 Emoji 表情。";

    var userPrompt =
      "【一、角色完整配置】\n" + profileLines + "\n\n" +
      "【二、用户身份配置库设定】\n" + userLines + "\n\n" +
      "【三、当前开启的世界书条目】\n" + (ctx.worldBookText || "（东汉末年乱世背景，诸侯割据，暂无额外开启条目）") + "\n\n" +
      (ctx.capsuleText ? ("【四、近期记忆脉络】\n" + ctx.capsuleText + "\n\n") : "") +
      "【五、传讯中与用户的最近聊天上下文（共" + ctx.recentChatCount + "条）】\n" +
      (ctx.recentChatText || "（近期暂无传讯记录，请充分结合角色自身背景与活人感日常独立构思）") + "\n\n" +
      "【东汉十三州郡县参考】\n" + regionListText + "\n\n" +
      "【请输出 3~5 条跨日期行程问询，严格按以下 JSON 结构返回】\n" +
      '{\n' +
      '  "inquiries": [\n' +
      '    {\n' +
      '      "queryDate": "YYYY-MM-DD（近14天内不同日期，不超过' + ctx.todayStr + '）",\n' +
      '      "shichen": "子/丑/寅/卯/辰/巳/午/未/申/酉/戌/亥时",\n' +
      '      "startPoint": { "region": "徐州", "county": "广陵郡" },\n' +
      '      "endPoint": { "region": "司隶", "county": "河南尹" },\n' +
      '      "transport": "乘马",\n' +
      '      "moodTag": "4字以内状态短签，如风尘仆仆/暗自思量/公务在身",\n' +
      '      "queryIntent": "查问缘由（40~80字，写清为什么查这条路线，融入近期经历或聊天细节）",\n' +
      '      "innerNote": "名士查完后留下的眉批或心里话（30~70字，贴合MBTI/星座/语言风格）",\n' +
      '      "routeData": {\n' +
      '        "feasible": "可行 / 需谨慎 / 极其危险",\n' +
      '        "days": "预计耗时，如约八日",\n' +
      '        "supplies": "所需物资简述",\n' +
      '        "greeting": "东汉驿路通导航播报开场白（25~50字）",\n' +
      '        "reason": "结合诸侯形势与地形的可行性分析（35~70字）",\n' +
      '        "situations": "沿途路况/关隘/兵马提示（30~65字）",\n' +
      '        "customs": "沿途风土人情或可顺手捎带的特产（25~60字）"\n' +
      '      }\n' +
      '    }\n' +
      '  ]\n' +
      '}';

    return [
      { role: "system", content: sysPrompt },
      { role: "user", content: userPrompt }
    ];
  }

  function repairJsonText(str) {
    var out = "", inStr = false, esc = false, stack = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inStr) {
        if (esc) { out += ch; esc = false; }
        else if (ch === "\\") { out += ch; esc = true; }
        else if (ch === "\"") { out += ch; inStr = false; }
        else if (ch === "\n") out += "\\n";
        else if (ch === "\r") out += "\\r";
        else if (ch === "\t") out += "\\t";
        else out += ch;
      } else {
        if (ch === "\"") { out += ch; inStr = true; }
        else {
          if (ch === "{" || ch === "[") stack.push(ch);
          else if ((ch === "}" && stack[stack.length - 1] === "{") || (ch === "]" && stack[stack.length - 1] === "[")) {
            stack.pop();
          }
          out += ch;
        }
      }
    }
    if (inStr) out += "\"";
    out = out.replace(/,\s*([}\]])/g, "$1");
    // 若末尾残留不完整键值对（例如 `"key":` 或 `"key"`）
    out = out.replace(/,\s*"[^"]*"\s*:?\s*$/, "");
    while (stack.length > 0) {
      out += (stack.pop() === "[" ? "]" : "}");
    }
    return out;
  }

  function parseLooseInquiryJson(rawText) {
    if (!rawText) return null;
    var cleaned = String(rawText)
      .replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/g, "")
      .replace(/```(?:json)?\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    if (!cleaned) return null;

    var unwrap = function (parsed) {
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.inquiries)) return parsed.inquiries;
        if (Array.isArray(parsed.routes)) return parsed.routes;
        if (Array.isArray(parsed.list)) return parsed.list;
      }
      return null;
    };

    // Tier 1: 直接解析
    try {
      var p1 = unwrap(JSON.parse(cleaned));
      if (p1 && p1.length) return p1;
    } catch (_) { }

    // Tier 2: 截取最外层 {...} 或 [...]
    var fb = cleaned.indexOf("{");
    var fa = cleaned.indexOf("[");
    var startIdx = (fb >= 0 && (fa < 0 || fb < fa)) ? fb : fa;
    var slice = startIdx >= 0 ? cleaned.slice(startIdx) : cleaned;
    var endChar = slice[0] === "[" ? "]" : "}";
    var lastEnd = slice.lastIndexOf(endChar);
    if (lastEnd > 0) {
      try {
        var p2 = unwrap(JSON.parse(slice.slice(0, lastEnd + 1)));
        if (p2 && p2.length) return p2;
      } catch (_) { }
    }

    // Tier 3: 断尾括号自动修复（挽救截断的前 3~4 条）
    try {
      var p3 = unwrap(JSON.parse(repairJsonText(slice)));
      if (p3 && p3.length) return p3;
    } catch (_) { }

    // Tier 3b: 逐对象正则提取兜底
    var rescued = [];
    var objRe = /\{[^{}]*"startPoint"\s*:\s*\{[^{}]*\}[^{}]*"endPoint"\s*:\s*\{[^{}]*\}[\s\S]*?"routeData"\s*:\s*\{[^{}]*\}[^{}]*\}/g;
    var m;
    while ((m = objRe.exec(slice)) !== null) {
      try {
        rescued.push(JSON.parse(repairJsonText(m[0])));
      } catch (_) { }
    }
    return rescued.length ? rescued : null;
  }

  function normalizeGeoPoint(pt, fallbackIdx) {
    var region = pt && typeof pt.region === "string" ? pt.region.trim() : "";
    var county = pt && typeof pt.county === "string" ? pt.county.trim() : "";
    var foundR = HAN_REGIONS.find(function (r) { return r.id === region || region.indexOf(r.id) >= 0; });
    if (!foundR && county) {
      foundR = HAN_REGIONS.find(function (r) {
        return r.counties.some(function (ct) { return ct === county || ct.indexOf(county) >= 0 || county.indexOf(ct.slice(0, 2)) >= 0; });
      });
    }
    if (!foundR) {
      foundR = HAN_REGIONS[(fallbackIdx || 0) % HAN_REGIONS.length];
    }
    var foundC = foundR.counties.find(function (ct) { return ct === county; });
    if (!foundC && county) {
      foundC = foundR.counties.find(function (ct) { return ct.indexOf(county) >= 0 || county.indexOf(ct.slice(0, 2)) >= 0; });
    }
    return {
      region: foundR.id,
      county: foundC || foundR.counties[0]
    };
  }

  function normalizeInquiryBatch(rawList, charProfile) {
    var now = new Date();
    var todayStr = formatDateYMD(now);
    var usedDates = {};
    var arr = Array.isArray(rawList) ? rawList.slice(0, 5) : [];
    var results = [];

    arr.forEach(function (item, idx) {
      if (!item || typeof item !== "object") return;
      var sp = normalizeGeoPoint(item.startPoint, idx * 2 + 1);
      var ep = normalizeGeoPoint(item.endPoint, idx * 2 + 5);
      if (sp.region === ep.region && sp.county === ep.county) {
        ep = normalizeGeoPoint(null, idx * 2 + 7);
      }

      var qDate = isValidYMD(item.queryDate) ? item.queryDate.trim() : "";
      if (!qDate || qDate > todayStr || usedDates[qDate]) {
        // 确保不同日期错开（近 0~13 天）
        var offset = idx * 2 + (idx === 0 ? 0 : 1);
        var candidate = shiftDateYMD(now, -offset);
        var guard = 0;
        while (usedDates[candidate] && guard < 15) {
          offset += 1;
          candidate = shiftDateYMD(now, -offset);
          guard++;
        }
        qDate = candidate;
      }
      usedDates[qDate] = true;

      var transport = VALID_TRANSPORTS.indexOf(item.transport) >= 0 ? item.transport : VALID_TRANSPORTS[idx % VALID_TRANSPORTS.length];
      var shichen = VALID_SHICHEN.indexOf(item.shichen) >= 0 ? item.shichen : VALID_SHICHEN[(idx * 3 + 4) % VALID_SHICHEN.length];
      var rd = (item.routeData && typeof item.routeData === "object") ? item.routeData : {};

      results.push({
        id: genId(),
        charId: String(charProfile.id),
        charName: charProfile.name,
        charAvatar: charProfile.avatar || "",
        queryDate: qDate,
        shichen: shichen,
        startPoint: sp,
        endPoint: ep,
        transport: transport,
        moodTag: String(item.moodTag || "驿路问途").trim().slice(0, 8),
        queryIntent: String(item.queryIntent || ("因事需自" + sp.county + "赴" + ep.county + "，特查沿途驿路与关隘。")).trim().slice(0, 140),
        innerNote: String(item.innerNote || "记下脚程，改日再议。").trim().slice(0, 120),
        routeData: {
          feasible: String(rd.feasible || "可行").trim().slice(0, 16),
          days: String(rd.days || "约十日").trim().slice(0, 24),
          supplies: String(rd.supplies || "干粮、水囊、通关文牒").trim().slice(0, 90),
          greeting: String(rd.greeting || ("东汉驿路通为您规划自" + sp.region + sp.county + "至" + ep.region + ep.county + "之行程。")).trim().slice(0, 120),
          reason: String(rd.reason || "干道尚通，须避开战事频发处。").trim().slice(0, 160),
          situations: String(rd.situations || "沿途官道关卡盘查较严，宜备好文牒。").trim().slice(0, 160),
          customs: String(rd.customs || "沿途市集颇有乡土风物，可歇脚打尖。").trim().slice(0, 140)
        },
        createdAt: Date.now() - idx
      });
    });

    return sortRecordsDesc(results);
  }

  async function generateInquiriesForChar(charOrId) {
    var ctx = await collectInquiryContext(charOrId);
    var cid = String(ctx.charProfile.id);
    if (_inFlightMap[cid]) {
      return Promise.reject(new Error("正在调阅该名士的行程问询，请稍候"));
    }
    if (typeof global.sendToLLM !== "function") {
      return Promise.reject(new Error("未检测到宿主 AI 接口（sendToLLM），请检查 API 设置"));
    }

    _inFlightMap[cid] = true;
    var messages = buildPromptMessages(ctx);

    return new Promise(function (resolve, reject) {
      try {
        global.sendToLLM(
          messages,
          { routeScope: "yilutong", disableMCP: true },
          async function (reply) {
            delete _inFlightMap[cid];
            try {
              var parsed = parseLooseInquiryJson(reply);
              if (!parsed || !parsed.length) {
                reject(new Error("驿路卷宗解析失败，请稍后重试"));
                return;
              }
              var normalized = normalizeInquiryBatch(parsed, ctx.charProfile);
              if (!normalized.length) {
                reject(new Error("未能生成有效的行程问询记录"));
                return;
              }
              await addBatch(normalized);
              resolve(normalized);
            } catch (e) {
              reject(e);
            }
          },
          function (err) {
            delete _inFlightMap[cid];
            reject(err instanceof Error ? err : new Error(String(err || "驿路通信号中断，请检查 API 设置")));
          }
        );
      } catch (e) {
        delete _inFlightMap[cid];
        reject(e);
      }
    });
  }

  // ==================== 4. 零 Emoji 手绘极简 SVG 图标集 ====================

  var SVG_ICONS = {
    // 原下层返回键位置的手绘 SVG：卷轴驿路行迹图标
    scrollRoute:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 4.5h10.5a2 2 0 0 1 2 2V19a1.5 1.5 0 0 1-1.5 1.5H6.5A2.5 2.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1-1.5z"/>' +
      '<path d="M17.5 7.5H19a1.5 1.5 0 0 1 1.5 1.5v8.5A2 2 0 0 1 18.5 19.5H16"/>' +
      '<circle cx="8.5" cy="9.5" r="1.3"/>' +
      '<circle cx="13.5" cy="15.5" r="1.3"/>' +
      '<path d="M9.6 10.4c1.2 1.1 1.6 2.8 2.8 4.1" stroke-dasharray="1.8 2"/>' +
      '</svg>',
    close:
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">' +
      '<path d="M18 6L6 18M6 6l12 12"/>' +
      '</svg>',
    back:
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15 18l-6-6 6-6"/>' +
      '</svg>',
    refresh:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
      '<polyline points="21 3 21 9 15 9"/>' +
      '</svg>',
    trash:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="3 6 5 6 21 6"/>' +
      '<path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/>' +
      '<path d="M19 6l-1 14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20L5 6"/>' +
      '</svg>',
    search:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
      '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>' +
      '</svg>',
    compass:
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="9"/>' +
      '<polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/>' +
      '</svg>',
    arrowRight:
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 12h14M13 6l6 6-6 6"/>' +
      '</svg>',
    forward:
      '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 4L10 15"/>' +
      '<path d="M21 4l-6.5 17-3.5-7-7-3.5L21 4z"/>' +
      '</svg>'
  };

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".han-ylt-nav-btn{cursor:pointer;color:#4A453D;background:rgba(255,255,255,0.82);border:1px solid #D6C7B2;border-radius:999px;height:32px;padding:0 10px;display:inline-flex;align-items:center;justify-content:center;gap:5px;box-shadow:0 2px 6px rgba(0,0,0,0.06);font-size:12px;font-weight:700;transition:transform .15s,background .15s;}",
      ".han-ylt-nav-btn:active{transform:scale(0.95);background:#F5EFE4;}",
      ".han-ylt-overlay{position:fixed;inset:0;background:rgba(36,28,22,0.52);backdrop-filter:blur(4px);z-index:2250;display:none;flex-direction:column;justify-content:flex-end;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;}",
      ".han-ylt-overlay.open{display:flex;}",
      ".han-ylt-sheet{width:100%;max-height:78vh;min-height:46vh;background:#FAF7F2;border-top-left-radius:24px;border-top-right-radius:24px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 -10px 32px rgba(0,0,0,0.22);border-top:1px solid #E6DAC8;}",
      ".han-ylt-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #EAE4D8;background:#FDFCF8;gap:8px;}",
      ".han-ylt-head-l{display:flex;align-items:center;gap:8px;min-width:0;}",
      ".han-ylt-title{margin:0;font-size:15.5px;font-weight:700;color:#4A453D;letter-spacing:0.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".han-ylt-sub{font-size:11px;color:#8C8375;white-space:nowrap;}",
      ".han-ylt-icon-btn{width:30px;height:30px;border-radius:50%;border:1px solid #E2D8C8;background:#FFF;color:#5D5448;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}",
      ".han-ylt-body{flex:1;overflow-y:auto;padding:14px 16px 26px;display:flex;flex-direction:column;gap:10px;}",
      ".han-ylt-search{display:flex;align-items:center;gap:6px;background:#FFF;border:1px solid #E4DACA;border-radius:12px;padding:7px 10px;color:#8C8375;}",
      ".han-ylt-search input{border:none;outline:none;background:transparent;flex:1;font-size:13px;color:#4A453D;}",
      ".han-ylt-char-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}",
      ".han-ylt-char-card{display:flex;align-items:center;gap:10px;padding:10px 11px;border-radius:14px;background:#FFF;border:1px solid #EAE4D8;cursor:pointer;text-align:left;transition:border-color .15s,transform .12s;}",
      ".han-ylt-char-card:active{transform:scale(0.98);border-color:#B59772;}",
      ".han-ylt-avatar{width:40px;height:40px;border-radius:50%;object-fit:cover;background:#EFE7D9;color:#6E5840;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;flex-shrink:0;border:1px solid #E2D5C2;overflow:hidden;}",
      ".han-ylt-char-meta{min-width:0;flex:1;}",
      ".han-ylt-char-name{font-size:13.5px;font-weight:700;color:#4A453D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".han-ylt-char-tags{font-size:10.5px;color:#8C8375;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".han-ylt-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:700;background:#F3ECE0;color:#7B5E3F;margin-top:4px;}",
      ".han-ylt-action-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".han-ylt-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:7px 12px;border-radius:12px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #D6C7B2;background:#FFF;color:#4A453D;}",
      ".han-ylt-btn.primary{background:#5C4D3C;border-color:#5C4D3C;color:#FAF6EF;}",
      ".han-ylt-btn.danger{background:#FEF2F2;border-color:#FECACA;color:#C53030;}",
      ".han-ylt-btn:disabled{opacity:0.55;cursor:not-allowed;}",
      ".han-ylt-card{padding:12px 14px;border-radius:15px;background:#FFF;border:1px solid #EAE4D8;box-shadow:0 2px 6px rgba(0,0,0,0.03);cursor:pointer;}",
      ".han-ylt-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}",
      ".han-ylt-date{font-size:11px;font-weight:700;color:#8A6B49;background:#F6EFE4;padding:2px 8px;border-radius:8px;display:inline-flex;align-items:center;gap:4px;}",
      ".han-ylt-route{font-size:14px;font-weight:700;color:#4A453D;display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;}",
      ".han-ylt-pills{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:7px;}",
      ".han-ylt-pill{font-size:10.5px;padding:2px 7px;border-radius:8px;font-weight:600;background:#EDF2F4;color:#547A8A;}",
      ".han-ylt-pill.ok{background:#DCEBD8;color:#3E6342;}",
      ".han-ylt-pill.warn{background:#F5E2C8;color:#8A5620;}",
      ".han-ylt-pill.danger{background:#F4D4D4;color:#9B2C2C;}",
      ".han-ylt-pill.mood{background:#F3ECE4;color:#6D5742;}",
      ".han-ylt-intent{font-size:12.5px;color:#554E45;line-height:1.55;margin-bottom:6px;}",
      ".han-ylt-note{font-size:12px;color:#7A6855;background:#FAF6EE;border-left:2.5px solid #C8B08E;padding:6px 9px;border-radius:6px;line-height:1.5;}",
      ".han-ylt-card-actions{display:inline-flex;align-items:center;gap:2px;flex-shrink:0;}",
      ".han-ylt-fwd{background:none;border:none;color:#8A7762;cursor:pointer;padding:4px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;transition:background .15s,color .15s;}",
      ".han-ylt-fwd:hover{color:#5C4D3C;background:#F3ECE0;}",
      ".han-ylt-del{background:none;border:none;color:#B0A89B;cursor:pointer;padding:4px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;}",
      ".han-ylt-del:hover{color:#C53030;background:#FEF2F2;}",
      ".han-ylt-toast{position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:100220;background:rgba(58,47,38,0.92);color:#FAF6EF;padding:8px 16px;border-radius:999px;font-size:12.5px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,0.22);pointer-events:none;white-space:nowrap;max-width:86vw;overflow:hidden;text-overflow:ellipsis;}",
      ".han-ylt-empty{text-align:center;color:#958C7F;font-size:13px;padding:34px 16px;line-height:1.7;}",
      ".han-ylt-filter-row{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;}",
      ".han-ylt-filter-chip{padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:600;border:1px solid #DFD4C2;background:#FFF;color:#6A6155;cursor:pointer;white-space:nowrap;}",
      ".han-ylt-filter-chip.active{background:#5C4D3C;border-color:#5C4D3C;color:#FAF6EF;}",
      ".han-ylt-detail-box{width:calc(100% - 28px);max-width:420px;max-height:80vh;margin:auto;background:#FCF9F3;border-radius:20px;border:1px solid #E2D6C2;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,0.28);}",
      ".han-ylt-detail-sec{background:#FFF;border:1px solid #ECE5D8;border-radius:12px;padding:10px 12px;font-size:12.5px;color:#4E473F;line-height:1.6;}",
      ".han-ylt-detail-sec b{display:block;font-size:11.5px;color:#8A6B49;margin-bottom:3px;}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "han-yilutong-inquiry-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  function getFeasibleClass(text) {
    var s = String(text || "");
    if (/不可行|极其危险|险峻|封路/.test(s)) return "danger";
    if (/谨慎|危险|盘查/.test(s)) return "warn";
    return "ok";
  }

  function ensureOverlay() {
    injectStyles();
    if (_overlayEl && document.body.contains(_overlayEl)) return _overlayEl;
    _overlayEl = document.createElement("div");
    _overlayEl.className = "han-ylt-overlay";
    _overlayEl.onclick = function (e) {
      if (e.target === _overlayEl) closeOverlay();
    };
    document.body.appendChild(_overlayEl);
    return _overlayEl;
  }

  function closeOverlay() {
    if (_overlayEl) {
      _overlayEl.classList.remove("open");
      _overlayEl.innerHTML = "";
    }
  }

  function openDetailModal(rec, onDeleted, opts) {
    injectStyles();
    var readOnly = Boolean(opts && opts.readOnly);
    if (!_detailOverlayEl || !document.body.contains(_detailOverlayEl)) {
      _detailOverlayEl = document.createElement("div");
      _detailOverlayEl.className = "han-ylt-overlay";
      _detailOverlayEl.style.zIndex = "100190";
      _detailOverlayEl.style.justifyContent = "center";
      _detailOverlayEl.onclick = function (e) {
        if (e.target === _detailOverlayEl) closeDetailModal();
      };
      document.body.appendChild(_detailOverlayEl);
    }
    var rd = (rec && rec.routeData) || {};
    var sp = (rec && rec.startPoint) || {};
    var ep = (rec && rec.endPoint) || {};
    var inquirer = (rec && (rec.inquirerName || rec.charName)) || "问询人";
    var timeLabel = [rec.queryDate || rec.time || "", rec.shichen || ""].filter(Boolean).join(" ");
    _detailOverlayEl.innerHTML =
      '<div class="han-ylt-detail-box">' +
      '<div class="han-ylt-head">' +
      '<div class="han-ylt-head-l">' +
      '<span style="color:#7B5E3F;display:inline-flex;">' + SVG_ICONS.compass + '</span>' +
      '<div>' +
      '<h4 class="han-ylt-title">' + escHtml(inquirer) + ' · 行程问询卷</h4>' +
      (timeLabel ? '<div class="han-ylt-sub">' + escHtml(timeLabel) + '</div>' : '') +
      '</div>' +
      '</div>' +
      '<button type="button" class="han-ylt-icon-btn" id="hanYltDetClose" aria-label="关闭">' + SVG_ICONS.close + '</button>' +
      '</div>' +
      '<div class="han-ylt-body">' +
      '<div class="han-ylt-route">' +
      '<span>' + escHtml((sp.region || "") + "·" + (sp.county || "")) + '</span>' +
      '<span style="color:#9B8C78;display:inline-flex;">' + SVG_ICONS.arrowRight + '</span>' +
      '<span>' + escHtml((ep.region || "") + "·" + (ep.county || "")) + '</span>' +
      '</div>' +
      '<div class="han-ylt-pills">' +
      (rec.transport ? '<span class="han-ylt-pill">' + escHtml(rec.transport) + '</span>' : '') +
      (rd.feasible ? '<span class="han-ylt-pill ' + getFeasibleClass(rd.feasible) + '">' + escHtml(rd.feasible) + '</span>' : '') +
      (rd.days ? '<span class="han-ylt-pill">' + escHtml(rd.days) + '</span>' : '') +
      (rec.moodTag ? '<span class="han-ylt-pill mood">' + escHtml(rec.moodTag) + '</span>' : '') +
      '</div>' +
      (rec.queryIntent ? '<div class="han-ylt-detail-sec"><b>查问缘由</b>' + escHtml(rec.queryIntent) + '</div>' : '') +
      (rec.innerNote ? '<div class="han-ylt-note"><b>' + escHtml(inquirer) + ' 眉批：</b>' + escHtml(rec.innerNote) + '</div>' : '') +
      (rd.greeting ? '<div class="han-ylt-detail-sec"><b>驿路播报</b>' + escHtml(rd.greeting) + '</div>' : '') +
      (rd.reason ? '<div class="han-ylt-detail-sec"><b>形势研判</b>' + escHtml(rd.reason) + '</div>' : '') +
      (rd.supplies ? '<div class="han-ylt-detail-sec"><b>行囊筹备</b>' + escHtml(rd.supplies) + '</div>' : '') +
      (rd.situations ? '<div class="han-ylt-detail-sec"><b>沿途路况</b>' + escHtml(rd.situations) + '</div>' : '') +
      (rd.customs ? '<div class="han-ylt-detail-sec"><b>风物特产</b>' + escHtml(rd.customs) + '</div>' : '') +
      (!readOnly ? (
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">' +
        '<button type="button" class="han-ylt-btn" id="hanYltDetFwd">' + SVG_ICONS.forward + '<span>转发给名士</span></button>' +
        '<button type="button" class="han-ylt-btn danger" id="hanYltDetDel">' + SVG_ICONS.trash + '<span>删除此条问询</span></button>' +
        '</div>'
      ) : '') +
      '</div>' +
      '</div>';

    _detailOverlayEl.querySelector("#hanYltDetClose").onclick = closeDetailModal;
    var fwdEl = _detailOverlayEl.querySelector("#hanYltDetFwd");
    if (fwdEl) {
      fwdEl.onclick = function () {
        openForwardPicker(rec, { sourceType: "char" });
      };
    }
    var delEl = _detailOverlayEl.querySelector("#hanYltDetDel");
    if (delEl) {
      delEl.onclick = async function () {
        await deleteById(rec.id);
        closeDetailModal();
        if (typeof onDeleted === "function") onDeleted(rec.id);
      };
    }
    _detailOverlayEl.classList.add("open");
  }

  function closeDetailModal() {
    if (_detailOverlayEl) {
      _detailOverlayEl.classList.remove("open");
      _detailOverlayEl.innerHTML = "";
    }
  }

  function renderInquiryCardHtml(rec, showCharName) {
    var rd = rec.routeData || {};
    var sp = rec.startPoint || {};
    var ep = rec.endPoint || {};
    return (
      '<div class="han-ylt-card" data-inq-id="' + escHtml(rec.id) + '">' +
      '<div class="han-ylt-card-top">' +
      '<span class="han-ylt-date">' +
      (showCharName ? ('<strong>' + escHtml(rec.charName || "名士") + '</strong> · ') : '') +
      escHtml(rec.queryDate || "") + ' ' + escHtml(rec.shichen || "") +
      '</span>' +
      '<span class="han-ylt-card-actions">' +
      '<button type="button" class="han-ylt-fwd" data-fwd-id="' + escHtml(rec.id) + '" title="转发给传讯名士">' + SVG_ICONS.forward + '</button>' +
      '<button type="button" class="han-ylt-del" data-del-id="' + escHtml(rec.id) + '" title="删除该条问询">' + SVG_ICONS.trash + '</button>' +
      '</span>' +
      '</div>' +
      '<div class="han-ylt-route">' +
      '<span>' + escHtml((sp.region || "") + "·" + (sp.county || "")) + '</span>' +
      '<span style="color:#9B8C78;display:inline-flex;">' + SVG_ICONS.arrowRight + '</span>' +
      '<span>' + escHtml((ep.region || "") + "·" + (ep.county || "")) + '</span>' +
      '</div>' +
      '<div class="han-ylt-pills">' +
      '<span class="han-ylt-pill">' + escHtml(rec.transport || "乘马") + '</span>' +
      '<span class="han-ylt-pill ' + getFeasibleClass(rd.feasible) + '">' + escHtml(rd.feasible || "可行") + '</span>' +
      '<span class="han-ylt-pill">' + escHtml(rd.days || "") + '</span>' +
      (rec.moodTag ? '<span class="han-ylt-pill mood">' + escHtml(rec.moodTag) + '</span>' : '') +
      '</div>' +
      '<div class="han-ylt-intent">' + escHtml(rec.queryIntent || "") + '</div>' +
      '<div class="han-ylt-note">' + escHtml(rec.innerNote || "") + '</div>' +
      '</div>'
    );
  }

  async function openCharInquiryView(charObj, opts) {
    var el = ensureOverlay();
    var records = await getByChar(charObj.id);
    var isBusy = Boolean(_inFlightMap[String(charObj.id)]);
    var errMsg = (opts && opts.error) || "";

    var subMeta = [charObj.mbti, charObj.constellation].filter(Boolean).join(" · ");
    var listHtml = records.length
      ? records.map(function (r) { return renderInquiryCardHtml(r, false); }).join("")
      : '<div class="han-ylt-empty">尚未调阅「' + escHtml(charObj.name) + '」的驿路问询。<br/>点击上方按钮，将结合其六维设定、您的身份配置、开启的世界书与最近 30 条传讯，还原 3~5 条跨日期行程问询。</div>';

    el.innerHTML =
      '<div class="han-ylt-sheet">' +
      '<div class="han-ylt-head">' +
      '<div class="han-ylt-head-l">' +
      '<button type="button" class="han-ylt-icon-btn" id="hanYltBackPicker" aria-label="返回名士名单">' + SVG_ICONS.back + '</button>' +
      '<div style="min-width:0;">' +
      '<h3 class="han-ylt-title">' + escHtml(charObj.name) + ' · 行程问询</h3>' +
      '<div class="han-ylt-sub">' + escHtml(subMeta || ("共 " + records.length + " 条记录")) + '</div>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="han-ylt-icon-btn" id="hanYltCloseSheet" aria-label="关闭">' + SVG_ICONS.close + '</button>' +
      '</div>' +
      '<div class="han-ylt-body">' +
      '<div class="han-ylt-action-bar">' +
      '<button type="button" class="han-ylt-btn primary" id="hanYltGenBtn" ' + (isBusy ? 'disabled' : '') + '>' +
      SVG_ICONS.refresh +
      '<span>' + (isBusy ? '正在推演行程问询...' : (records.length ? '查阅新行程（+3~5条）' : '调阅TA的行程问询（3~5条）')) + '</span>' +
      '</button>' +
      (records.length ? '<button type="button" class="han-ylt-btn danger" id="hanYltClearCharBtn">' + SVG_ICONS.trash + '<span>清空</span></button>' : '') +
      '</div>' +
      (errMsg ? '<div style="font-size:12px;color:#C53030;background:#FEF2F2;border:1px solid #FECACA;padding:8px 10px;border-radius:10px;">' + escHtml(errMsg) + '</div>' : '') +
      listHtml +
      '</div>' +
      '</div>';

    el.querySelector("#hanYltCloseSheet").onclick = closeOverlay;
    el.querySelector("#hanYltBackPicker").onclick = function () { openCharacterPicker(); };

    var genBtn = el.querySelector("#hanYltGenBtn");
    if (genBtn) {
      genBtn.onclick = async function () {
        if (_inFlightMap[String(charObj.id)]) return;
        genBtn.disabled = true;
        genBtn.innerHTML = SVG_ICONS.refresh + '<span>正在结合30条传讯推演...</span>';
        try {
          await generateInquiriesForChar(charObj);
          openCharInquiryView(charObj);
        } catch (err) {
          openCharInquiryView(charObj, { error: (err && err.message) || "生成失败，请重试" });
        }
      };
    }

    var clearBtn = el.querySelector("#hanYltClearCharBtn");
    if (clearBtn) {
      clearBtn.onclick = async function () {
        if (typeof global.confirm === "function" && !global.confirm("确定清空「" + charObj.name + "」的全部行程问询记录吗？")) return;
        await clearByChar(charObj.id);
        openCharInquiryView(charObj);
      };
    }

    el.querySelectorAll(".han-ylt-fwd[data-fwd-id]").forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        var fid = btn.getAttribute("data-fwd-id");
        var found = records.find(function (x) { return x.id === fid; });
        if (found) openForwardPicker(found, { sourceType: "char" });
      };
    });

    el.querySelectorAll(".han-ylt-del[data-del-id]").forEach(function (btn) {
      btn.onclick = async function (ev) {
        ev.stopPropagation();
        await deleteById(btn.getAttribute("data-del-id"));
        openCharInquiryView(charObj);
      };
    });

    el.querySelectorAll(".han-ylt-card[data-inq-id]").forEach(function (card) {
      card.onclick = function () {
        var rid = card.getAttribute("data-inq-id");
        var found = records.find(function (x) { return x.id === rid; });
        if (found) openDetailModal(found, function () { openCharInquiryView(charObj); });
      };
    });

    el.classList.add("open");
  }

  async function openCharacterPicker() {
    var el = ensureOverlay();
    var chars = await listCharacters();
    var allRecords = await getAll();
    var countMap = {};
    allRecords.forEach(function (r) {
      var cid = String(r.charId || "");
      countMap[cid] = (countMap[cid] || 0) + 1;
    });

    var renderList = function (kw) {
      var q = String(kw || "").trim().toLowerCase();
      var filtered = q ? chars.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0; }) : chars;
      var box = el.querySelector("#hanYltCharGrid");
      if (!box) return;
      if (!filtered.length) {
        box.innerHTML = '<div class="han-ylt-empty" style="grid-column:1/-1;">' +
          (chars.length ? '未找到匹配的传讯名士' : '暂无传讯名士档案，请先在「传讯」中添加角色。') + '</div>';
        return;
      }
      box.innerHTML = filtered.map(function (c) {
        var cnt = countMap[String(c.id)] || 0;
        var avatarHtml = (c.avatar && isDirectImageUrl(c.avatar))
          ? '<img src="' + escHtml(c.avatar) + '" style="width:100%;height:100%;object-fit:cover;" alt="" onerror="this.parentNode.textContent=\'' + escHtml(c.name.slice(0, 1)) + '\'" />'
          : escHtml(c.name.slice(0, 1));
        var metaText = [c.mbti, c.constellation].filter(Boolean).join(" · ") || "传讯名士";
        return (
          '<button type="button" class="han-ylt-char-card" data-cid="' + escHtml(c.id) + '">' +
          '<div class="han-ylt-avatar">' + avatarHtml + '</div>' +
          '<div class="han-ylt-char-meta">' +
          '<div class="han-ylt-char-name">' + escHtml(c.name) + '</div>' +
          '<div class="han-ylt-char-tags">' + escHtml(metaText) + '</div>' +
          '<div class="han-ylt-badge">' + (cnt > 0 ? ('已存 ' + cnt + ' 条行程') : '点击调阅行程') + '</div>' +
          '</div>' +
          '</button>'
        );
      }).join("");

      box.querySelectorAll(".han-ylt-char-card").forEach(function (btn) {
        btn.onclick = function () {
          var cid = btn.getAttribute("data-cid");
          var target = chars.find(function (x) { return String(x.id) === String(cid); });
          if (target) openCharInquiryView(target);
        };
      });
    };

    el.innerHTML =
      '<div class="han-ylt-sheet">' +
      '<div class="han-ylt-head">' +
      '<div class="han-ylt-head-l">' +
      '<span style="color:#6E5840;display:inline-flex;">' + SVG_ICONS.scrollRoute + '</span>' +
      '<div>' +
      '<h3 class="han-ylt-title">名士驿路问询</h3>' +
      '<div class="han-ylt-sub">选择一位传讯名士，查看TA查阅过的行程</div>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="han-ylt-icon-btn" id="hanYltClosePicker" aria-label="关闭">' + SVG_ICONS.close + '</button>' +
      '</div>' +
      '<div class="han-ylt-body">' +
      '<div class="han-ylt-search">' +
      SVG_ICONS.search +
      '<input type="text" id="hanYltSearchInput" placeholder="搜索传讯名士姓名..." />' +
      '</div>' +
      '<div class="han-ylt-char-grid" id="hanYltCharGrid"></div>' +
      '</div>' +
      '</div>';

    el.querySelector("#hanYltClosePicker").onclick = closeOverlay;
    el.querySelector("#hanYltSearchInput").oninput = function (ev) { renderList(ev.target.value); };
    renderList("");
    el.classList.add("open");
  }

  // ==================== 5. 历史弹窗「名士行程」双栏渲染器 ====================

  async function renderHistoryTabContent(container, opts) {
    if (!container) return;
    injectStyles();
    var activeFilter = (opts && opts.filterCharId) || "ALL";
    var allRecords = await getAll();

    var charNamesMap = {};
    allRecords.forEach(function (r) {
      if (r.charId && !charNamesMap[r.charId]) charNamesMap[r.charId] = r.charName || "名士";
    });
    var charIds = Object.keys(charNamesMap);
    if (activeFilter !== "ALL" && !charNamesMap[activeFilter]) activeFilter = "ALL";

    var filtered = activeFilter === "ALL"
      ? allRecords
      : allRecords.filter(function (r) { return String(r.charId) === String(activeFilter); });

    var chipsHtml =
      '<button type="button" class="han-ylt-filter-chip ' + (activeFilter === "ALL" ? "active" : "") + '" data-fid="ALL">全部 (' + allRecords.length + ')</button>' +
      charIds.map(function (cid) {
        var cnt = allRecords.filter(function (r) { return String(r.charId) === cid; }).length;
        return '<button type="button" class="han-ylt-filter-chip ' + (activeFilter === cid ? "active" : "") + '" data-fid="' + escHtml(cid) + '">' + escHtml(charNamesMap[cid]) + ' (' + cnt + ')</button>';
      }).join("");

    var cardsHtml = filtered.length
      ? filtered.map(function (r) { return renderInquiryCardHtml(r, true); }).join("")
      : '<div class="han-ylt-empty">暂无名士行程问询记录。<br/>点击左上角驿简图标选择一位传讯名士即可调阅并自动保存至此。</div>';

    container.innerHTML =
      (charIds.length ? '<div class="han-ylt-filter-row" id="hanYltHistFilters">' + chipsHtml + '</div>' : '') +
      '<div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;">' + cardsHtml + '</div>';

    container.querySelectorAll(".han-ylt-filter-chip").forEach(function (btn) {
      btn.onclick = function () {
        renderHistoryTabContent(container, { filterCharId: btn.getAttribute("data-fid") });
      };
    });

    container.querySelectorAll(".han-ylt-fwd[data-fwd-id]").forEach(function (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        var fid = btn.getAttribute("data-fwd-id");
        var found = filtered.find(function (x) { return x.id === fid; });
        if (found) openForwardPicker(found, { sourceType: "char" });
      };
    });

    container.querySelectorAll(".han-ylt-del[data-del-id]").forEach(function (btn) {
      btn.onclick = async function (ev) {
        ev.stopPropagation();
        await deleteById(btn.getAttribute("data-del-id"));
        renderHistoryTabContent(container, { filterCharId: activeFilter });
      };
    });

    container.querySelectorAll(".han-ylt-card[data-inq-id]").forEach(function (card) {
      card.onclick = function () {
        var rid = card.getAttribute("data-inq-id");
        var found = filtered.find(function (x) { return x.id === rid; });
        if (found) {
          openDetailModal(found, function () {
            renderHistoryTabContent(container, { filterCharId: activeFilter });
          });
        }
      };
    });
  }

  // ==================== 6. 顶栏返回智能拦截（删掉下层 < 后，点上层 < 先退回休闲一刻） ====================

  function attachTopBackIntercept(onBack) {
    if (typeof document === "undefined" || typeof onBack !== "function") {
      return function () { };
    }
    var handler = function (ev) {
      var mapEl = document.querySelector(".han-map-overlay.open");
      if (!mapEl) return;
      // 如果点击发生在驿路通内部或本引擎弹层内部，不拦截
      if (mapEl.contains(ev.target)) return;
      if (_overlayEl && _overlayEl.contains(ev.target)) return;
      if (_detailOverlayEl && _detailOverlayEl.contains(ev.target)) return;
      var backBtn = ev.target && ev.target.closest
        ? ev.target.closest(".back-btn, [data-back], button[aria-label*='返回'], button[title*='返回'], header button")
        : null;
      if (!backBtn) return;
      // 仅拦截位于页面顶部栏（y < 88px）且靠左（x < 96px）的返回按钮
      var rect = backBtn.getBoundingClientRect ? backBtn.getBoundingClientRect() : null;
      if (rect && rect.top <= 88 && rect.left <= 96) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation();
        onBack();
      }
    };
    document.addEventListener("click", handler, true);
    return function detach() {
      document.removeEventListener("click", handler, true);
    };
  }

  // ==================== 7. 行程问询卡片转发系统（支持主线/支线 + 传讯气泡 + LLM上下文） ====================

  var _forwardOverlayEl = null;

  function showToast(msg) {
    if (typeof document === "undefined" || !document.body) return;
    injectStyles();
    var old = document.getElementById("hanYltToast");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var div = document.createElement("div");
    div.id = "hanYltToast";
    div.className = "han-ylt-toast";
    div.textContent = String(msg || "");
    document.body.appendChild(div);
    setTimeout(function () {
      if (div && div.parentNode) div.parentNode.removeChild(div);
    }, 2400);
  }

  function getActiveUserName() {
    try {
      var ls = global.localStorage;
      if (!ls) return "主公";
      var activeId = ls.getItem("active_persona_id") || ls.getItem("active_user_persona_id") || ls.getItem("t8_active_user_persona_id") || "";
      var upList = JSON.parse(ls.getItem("user_personas") || ls.getItem("t8_user_personas") || "[]");
      if (Array.isArray(upList) && upList.length) {
        var found = activeId ? upList.find(function (x) { return x && String(x.id) === String(activeId); }) : upList[0];
        if (!found) found = upList[0];
        if (found && found.name) return String(found.name).trim();
      }
    } catch (_) { }
    return "主公";
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function buildInquiryForwardCardMessage(rec, opts) {
    var o = opts || {};
    var now = Date.now();
    var timeStr = nowTimeStr(now);
    var sp = (rec && rec.startPoint) || {};
    var ep = (rec && rec.endPoint) || {};
    var startText = [sp.region, sp.county].filter(Boolean).join("·") || "未知起点";
    var endText = [ep.region, ep.county].filter(Boolean).join("·") || "未知终点";
    var title = startText + " → " + endText;
    var isMine = o.sourceType === "mine" || (!rec.charName && !rec.inquirerName);
    var inquirerName = isMine
      ? (o.inquirerName || getActiveUserName())
      : String(rec.inquirerName || rec.charName || "名士").trim();
    var forwardNote = String(o.forwardNote || "").trim().slice(0, 120);

    return {
      id: "ylt_fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "yilutong_inquiry_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[东汉驿路通] " + title + "（咨询人：" + inquirerName + "）",
      content: {
        title: title,
        inquirerName: inquirerName,
        sourceType: isMine ? "mine" : "char",
        queryDate: String(rec.queryDate || rec.time || formatDateYMD(now)),
        shichen: String(rec.shichen || ""),
        startPoint: { region: sp.region || "", county: sp.county || "" },
        endPoint: { region: ep.region || "", county: ep.county || "" },
        transport: String(rec.transport || ""),
        moodTag: String(rec.moodTag || ""),
        queryIntent: String(rec.queryIntent || ""),
        innerNote: String(rec.innerNote || ""),
        routeData: rec.routeData ? Object.assign({}, rec.routeData) : {},
        forwardNote: forwardNote
      }
    };
  }

  async function sendInquiryCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或行程卡片");
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("未检测到传讯消息存储模块");
    }

    var rawBaseId = charItem.rawId !== undefined && charItem.rawId !== null
      ? charItem.rawId
      : (charItem.id !== undefined && charItem.id !== null ? charItem.id : "");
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
        id: "ylt_fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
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

    var previewText = note || cardMsg.text || "[东汉驿路通]";
    if (isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
      }
    } else {
      try {
        var lsHistKey = "t8_chat_history_" + targetStorageId;
        var rawHist = global.localStorage && global.localStorage.getItem(lsHistKey);
        if (rawHist) {
          var histArr = JSON.parse(rawHist);
          if (Array.isArray(histArr)) {
            for (var j = 0; j < msgsToSave.length; j++) histArr.push(msgsToSave[j]);
            global.localStorage.setItem(lsHistKey, JSON.stringify(histArr));
          }
        }
      } catch (_) { }
      try {
        var listRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
        if (listRaw) {
          var list = JSON.parse(listRaw);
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
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
      }
    } catch (_) { }

    return {
      ok: true,
      charId: String(rawBaseId),
      charName: charItem.name,
      storageId: targetStorageId,
      isBranch: isBranch,
      timelineLabel: (timelineOpt && timelineOpt.timelineLabel) || "主线"
    };
  }

  function closeForwardPicker() {
    if (_forwardOverlayEl) {
      _forwardOverlayEl.classList.remove("open");
      _forwardOverlayEl.innerHTML = "";
    }
  }

  async function openForwardPicker(rec, opts) {
    if (!rec || typeof document === "undefined" || !document.body) return;
    injectStyles();
    if (!_forwardOverlayEl || !document.body.contains(_forwardOverlayEl)) {
      _forwardOverlayEl = document.createElement("div");
      _forwardOverlayEl.className = "han-ylt-overlay";
      _forwardOverlayEl.style.zIndex = "100195";
      _forwardOverlayEl.onclick = function (e) {
        if (e.target === _forwardOverlayEl) closeForwardPicker();
      };
      document.body.appendChild(_forwardOverlayEl);
    }

    var o = opts || {};
    var chars = await listCharacters();
    var sp = rec.startPoint || {};
    var ep = rec.endPoint || {};
    var routeTitle = ([sp.region, sp.county].filter(Boolean).join("·") || "起点") + " → " + ([ep.region, ep.county].filter(Boolean).join("·") || "终点");
    var isMine = o.sourceType === "mine" || (!rec.charName && !rec.inquirerName);
    var inquirerName = isMine ? getActiveUserName() : String(rec.inquirerName || rec.charName || "名士");
    var noteVal = "";

    var renderTargets = function (kw) {
      var q = String(kw || "").trim().toLowerCase();
      var filtered = q ? chars.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0; }) : chars;
      var box = _forwardOverlayEl.querySelector("#hanYltFwdGrid");
      if (!box) return;
      if (!filtered.length) {
        box.innerHTML = '<div class="han-ylt-empty" style="grid-column:1/-1;">' +
          (chars.length ? "未找到匹配的传讯名士" : "暂无可转发的传讯名士") + "</div>";
        return;
      }
      box.innerHTML = filtered.map(function (c) {
        var initial = escHtml((c.name || "?").slice(0, 1));
        var avatarHtml = (c.avatar && isDirectImageUrl(c.avatar))
          ? '<img src="' + escHtml(c.avatar) + '" style="width:100%;height:100%;object-fit:cover;" alt="" onerror="this.parentNode.textContent=\'' + initial + '\'" />'
          : initial;
        var metaText = [c.mbti, c.constellation].filter(Boolean).join(" · ") || "点击转发";
        return (
          '<button type="button" class="han-ylt-char-card" data-fcid="' + escHtml(c.id) + '">' +
          '<div class="han-ylt-avatar">' + avatarHtml + '</div>' +
          '<div class="han-ylt-char-meta">' +
          '<div class="han-ylt-char-name">' + escHtml(c.name) + '</div>' +
          '<div class="han-ylt-char-tags">' + escHtml(metaText) + '</div>' +
          '</div>' +
          '</button>'
        );
      }).join("");

      box.querySelectorAll(".han-ylt-char-card").forEach(function (btn) {
        btn.onclick = async function () {
          var cid = btn.getAttribute("data-fcid");
          var targetChar = chars.find(function (x) { return String(x.id) === String(cid); });
          if (!targetChar) return;
          var timelineOpt = { storageId: targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id, branchId: "main", isBranch: false, timelineLabel: "主线" };
          if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
            var pickedTl = await global.ChatBranchTimelineEngine.pickTimelineForChar({
              rawId: targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id,
              id: targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id,
              name: targetChar.name
            });
            if (!pickedTl) return; // 用户取消主线/支线选择
            timelineOpt = pickedTl;
          }
          try {
            var cardMsg = buildInquiryForwardCardMessage(rec, {
              sourceType: isMine ? "mine" : "char",
              inquirerName: inquirerName,
              forwardNote: noteVal
            });
            var res = await sendInquiryCardToCharacter(targetChar, cardMsg, timelineOpt);
            closeForwardPicker();
            showToast("已转发至「" + res.charName + "」的" + (res.timelineLabel || "主线"));
          } catch (err) {
            showToast("转发失败：" + ((err && err.message) || err));
          }
        };
      });
    };

    _forwardOverlayEl.innerHTML =
      '<div class="han-ylt-sheet">' +
      '<div class="han-ylt-head">' +
      '<div class="han-ylt-head-l">' +
      '<span style="color:#6E5840;display:inline-flex;">' + SVG_ICONS.forward + '</span>' +
      '<div style="min-width:0;">' +
      '<h3 class="han-ylt-title">转发行程问询至传讯</h3>' +
      '<div class="han-ylt-sub">' + escHtml(routeTitle) + ' · 咨询人：' + escHtml(inquirerName) + '</div>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="han-ylt-icon-btn" id="hanYltFwdClose" aria-label="关闭">' + SVG_ICONS.close + '</button>' +
      '</div>' +
      '<div class="han-ylt-body">' +
      '<div class="han-ylt-search">' +
      SVG_ICONS.search +
      '<input type="text" id="hanYltFwdSearch" placeholder="搜索要转发的传讯名士..." />' +
      '</div>' +
      '<div class="han-ylt-search">' +
      '<input type="text" id="hanYltFwdNote" maxlength="100" placeholder="可选：附言一句一起发给TA..." />' +
      '</div>' +
      '<div class="han-ylt-char-grid" id="hanYltFwdGrid"></div>' +
      '</div>' +
      '</div>';

    _forwardOverlayEl.querySelector("#hanYltFwdClose").onclick = closeForwardPicker;
    _forwardOverlayEl.querySelector("#hanYltFwdSearch").oninput = function (ev) { renderTargets(ev.target.value); };
    _forwardOverlayEl.querySelector("#hanYltFwdNote").oninput = function (ev) { noteVal = ev.target.value; };
    renderTargets("");
    _forwardOverlayEl.classList.add("open");
  }

  // 传讯聊天页「东汉驿路通」精致问询卡片（仅展示标题 + 咨询人，点击展开完整详情）
  var YilutongInquiryForwardCardBubble = function (props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var msg = props && props.msg;
    var c = (msg && msg.content) || {};
    var title = c.title || "东汉驿路问询";
    var inquirer = c.inquirerName || c.charName || "问询人";

    return h("div", {
      onClick: function () { openDetailModal(c, null, { readOnly: true }); },
      style: {
        width: "242px",
        maxWidth: "74vw",
        background: "linear-gradient(180deg, #FDFBF6 0%, #F7F1E5 100%)",
        borderRadius: "14px",
        border: "1px solid #DFCBB2",
        boxShadow: "0 4px 14px rgba(74,69,61,0.09)",
        overflow: "hidden",
        color: "#4A453D",
        cursor: "pointer"
      }
    },
      h("div", {
        style: {
          padding: "8px 12px",
          background: "#F2E8D8",
          borderBottom: "1px dashed #DAC6AA",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px"
        }
      },
        h("div", { style: { display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } },
          h("svg", {
            width: 15, height: 15, viewBox: "0 0 24 24", fill: "none",
            stroke: "#7B5E3F", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round",
            style: { flexShrink: 0 }
          },
            h("path", { d: "M5 4.5h10.5a2 2 0 0 1 2 2V19a1.5 1.5 0 0 1-1.5 1.5H6.5A2.5 2.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1-1.5z" }),
            h("circle", { cx: "8.5", cy: "9.5", r: "1.3" }),
            h("circle", { cx: "13.5", cy: "15.5", r: "1.3" }),
            h("path", { d: "M9.6 10.4c1.2 1.1 1.6 2.8 2.8 4.1", strokeDasharray: "1.8 2" })
          ),
          h("span", { style: { fontSize: "11px", fontWeight: 700, color: "#7B5E3F", letterSpacing: "0.5px" } }, "东汉驿路通 · 行程问询")
        )
      ),
      h("div", { style: { padding: "11px 12px 10px" } },
        h("div", {
          style: {
            fontSize: "14px",
            fontWeight: 700,
            color: "#3F382F",
            lineHeight: 1.4,
            wordBreak: "break-word"
          }
        }, title),
        h("div", {
          style: {
            marginTop: "6px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "11.5px",
            color: "#857664"
          }
        },
          h("span", null, "咨询人：" + inquirer),
          h("span", { style: { fontSize: "10.5px", color: "#9C8468", fontWeight: 600 } }, "详情 ›")
        )
      )
    );
  };

  // LLM 上下文格式化（传讯触发 AI 回复时让名士读懂转发的行程问询）
  function formatYilutongInquiryCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var rd = (c.routeData && typeof c.routeData === "object") ? c.routeData : {};
    var lines = [
      "[用户从「东汉驿路通」转发了一张行程问询卡片]",
      "- 路线标题：" + (c.title || "未知路线"),
      "- 咨询人：" + (c.inquirerName || "未知"),
      c.queryDate ? "- 查阅时间：" + c.queryDate + (c.shichen ? " " + c.shichen : "") : "",
      c.transport ? "- 出行方式：" + c.transport : "",
      rd.feasible ? "- 可行性：" + rd.feasible + (rd.days ? "（预计耗时：" + rd.days + "）" : "") : "",
      c.queryIntent ? "- 查问缘由：" + c.queryIntent : "",
      c.innerNote ? "- 咨询人眉批：" + c.innerNote : "",
      rd.reason ? "- 形势研判：" + rd.reason : "",
      rd.situations ? "- 沿途路况：" + rd.situations : "",
      rd.customs ? "- 风物特产：" + rd.customs : "",
      c.forwardNote ? "- 用户附言：" + c.forwardNote : ""
    ].filter(Boolean);
    return { role: role, content: lines.join("\n") };
  }

  // 挂载全局传讯气泡组件与 LLM 格式化器
  global.YilutongInquiryForwardCardBubble = YilutongInquiryForwardCardBubble;
  global.formatYilutongInquiryCardForLLM = formatYilutongInquiryCardForLLM;

  // ==================== 暴露公共 API ====================

  return {
    version: VERSION,
    DB_NAME: DB_NAME,
    CHANGE_EVENT: CHANGE_EVENT,
    HAN_REGIONS: HAN_REGIONS,
    SVG_ICONS: SVG_ICONS,
    injectStyles: injectStyles,
    // IDB CRUD
    getAll: getAll,
    getByChar: getByChar,
    addBatch: addBatch,
    deleteById: deleteById,
    clearByChar: clearByChar,
    clearAll: clearAll,
    // Context & AI Generation
    listCharacters: listCharacters,
    collectInquiryContext: collectInquiryContext,
    buildPromptMessages: buildPromptMessages,
    parseLooseInquiryJson: parseLooseInquiryJson,
    normalizeInquiryBatch: normalizeInquiryBatch,
    generateInquiriesForChar: generateInquiriesForChar,
    // Forward & Chat Card
    buildInquiryForwardCardMessage: buildInquiryForwardCardMessage,
    sendInquiryCardToCharacter: sendInquiryCardToCharacter,
    openForwardPicker: openForwardPicker,
    YilutongInquiryForwardCardBubble: YilutongInquiryForwardCardBubble,
    formatYilutongInquiryCardForLLM: formatYilutongInquiryCardForLLM,
    // UI & Hooks
    openCharacterPicker: openCharacterPicker,
    openCharInquiryView: openCharInquiryView,
    openDetailModal: openDetailModal,
    closeOverlay: closeOverlay,
    renderHistoryTabContent: renderHistoryTabContent,
    attachTopBackIntercept: attachTopBackIntercept
  };
});

