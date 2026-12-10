/**
 * Milvus/drawing_lab_app_engine.js
 * 「丹青画室 · 名士亲笔逐笔作画 & 人机共绘」独立模块化 UI 与交互引擎
 *
 * 严格遵循：
 * - 独立模块化引擎 + 轻量埋点接入（零膨胀 app.min.js）
 * - 0 Emoji（全手绘极简矢量 SVG）
 * - 独立 IndexedDB（milvus_drawing_lab_idb）
 * - han-avatar-delivery（单人名士筛选 + Number/String 双键头像解析）
 * - MIT License 致谢（adapted from heychim/drawing-lab）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.DrawingLabAppEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_drawing_lab_idb";
  var DB_VERSION = 1;
  var STORE_NAME = "artworks";
  var STYLE_ID = "milvus-drawing-lab-styles";
  var TOAST_ID = "milvus-drawing-lab-toast";

  var TRADITIONAL_PALETTE = [
    { name: "松烟墨", hex: "#2C2824" },
    { name: "黛青", hex: "#3A545E" },
    { name: "天青", hex: "#7FA1A8" },
    { name: "竹青", hex: "#6F8B74" },
    { name: "朱砂", hex: "#B93A3A" },
    { name: "胭脂", hex: "#C86B6B" },
    { name: "藤黄", hex: "#DFB054" },
    { name: "赭石", hex: "#9E6240" },
    { name: "藕荷", hex: "#A78B9C" },
    { name: "花青", hex: "#4D698A" },
    { name: "胡粉", hex: "#F7F3EA" },
    { name: "淡墨", hex: "#8A8276" },
  ];

  var DETAIL_LEVELS = [
    { id: "quick", name: "速写(35笔)", minOps: 28, maxOps: 45, maxTokens: 4096, twoPass: false },
    { id: "fine", name: "精绘(80笔)", minOps: 65, maxOps: 92, maxTokens: 8192, twoPass: false },
    { id: "master", name: "典藏双轮(120笔)", minOps: 60, maxOps: 78, pass2Min: 45, pass2Max: 65, maxTokens: 8192, twoPass: true },
  ];

  function getDetailLevel(id) {
    for (var i = 0; i < DETAIL_LEVELS.length; i++) {
      if (DETAIL_LEVELS[i].id === id) return DETAIL_LEVELS[i];
    }
    return DETAIL_LEVELS[1];
  }

  var CUSTOM_STYLE_KEY = "milvus_drawing_lab_custom_style_v1";

  var STYLE_PRESETS = [
    {
      id: "soul_portrait",
      name: "灵魂小像",
      paper: "#EAE2D2",
      hint: "古籍大留白 + 写意焦墨尖下巴速写 + 微出界泼墨淡彩 + 竖排题名",
      prompt: [
        "【核心画风：代号鸢「灵魂水墨小像」古籍戏画风（必须 100% 严格执行）】",
        "1. 纸面与留白：paper 固定用 \"#EAE2D2\"（古旧粗宣纸）。绝对禁止画全屏或大面积背景矩形！画面四周（尤其是右侧 x>820 区域要留给竖排朱砂题名）必须保留 55% 以上大留白，只画居中偏左（x: 140~780, y: 120~720）的人物半身像或核心意象。",
        "2. 绘画顺序必须是【先局域泼墨淡彩 → 后豪放焦墨枯笔勾线】：",
        "   - 第一阶段（仅用 wash_fill，6~10 笔，grain 设为 1.2~1.4）：只在发尾、衣摆、肩甲、红缨/花饰、袖口等局部铺 6~10 块不规则半透明水墨淡彩色团，故意比线稿稍微偏出 10~25px，营造写意水墨微晕出界感！严禁使用大面积不透明 gouache_fill 糊死画面。",
        "   - 严格限定古画低饱和矿石色盘：焦墨灰 #2D2A26/#4A4640、枯赭金 #B5945B/#C7A86D、胭脂朱砂 #B83B44/#C9686B、黛蓝花青 #455A73/#647A91（最多选 3~4 色，严禁高饱和霓虹色）。",
        "   - 第二阶段（仅用 ink_brush，颜色固定焦墨 #1C1917，16~26 笔）：",
        "     * 脸型精髓：若是人物，必须画「标志性锐利尖下巴 V 字棱角脸」（居中偏上 x: 420~560, y: 210~350），2~3 笔干脆折线勾出尖下巴与侧颊，绝对不要画圆脸。",
        "     * 五官精髓：用细墨笔（brushSize: 3~4）仅画一对斜挑细长眼（带锐利眼神）与一短横微挑嘴角，极简却自带傲娇/冷峻/戏谑神态。",
        "     * 发丝与衣饰：用 brushSize: 6~10 豪放飞白折线向外甩出凌乱飘逸长发、尖角肩甲、宽大飞袖、耳畔花饰或发冠，线条宁断勿连、起落带锋芒。",
        "     * 强烈对角线张力：优先加入一件斜穿画面的标志物（如斜扛长戟/长剑/折扇/酒盏，从左上向右下斜穿），让小像极具动态戏谑感。",
      ].join("\n"),
    },
    {
      id: "blue_green",
      name: "青绿山水",
      paper: "#F5F0E3",
      hint: "层叠青绿远山 + 水彩烟岚 + 极简孤舟亭台",
      prompt: [
        "【核心画风：宋元青绿水墨山水小品】",
        "1. paper 使用 #F5F0E3，上部与江面适当留白造烟岚雾气。",
        "2. 先用 wash_fill 叠 3~5 层青绿/石青/浅赭（#9CB3AE、#6F8B86、#B8C4A8、#D2C2A3）铺出层峦叠嶂与水面倒影，grain 设 0.9~1.1。",
        "3. 最后用 ink_brush（#2C2E2B，brushSize 4~9）与 soft_pencil 极简点景：山脊皴线、孤舟、渔灯、远飞寒鸦或松枝。",
      ].join("\n"),
    },
    {
      id: "mogu_flower",
      name: "没骨花鸟",
      paper: "#F6F1E6",
      hint: "无轮廓线水彩点染花叶 + 细墨点蕊枝干",
      prompt: [
        "【核心画风：国风没骨花鸟折枝】",
        "1. paper 使用 #F6F1E6，折枝从画面一角斜出，保持 50% 以上典雅留白。",
        "2. 减少生硬黑线轮廓，主要用 wash_fill 与 gouache_fill 的 spine 中轴笔触直接点染花瓣（胭脂 #C86B6B / 朱砂 #B93A3A / 藤黄 #DFB054）与叶片（竹青 #6F8B74 / 黛绿 #4E6655）。",
        "3. 仅用少量 ink_brush（brushSize 5~9）勾沧桑枝干与细蕊飞虫。",
      ].join("\n"),
    },
    {
      id: "storybook",
      name: "绘本厚涂",
      paper: "#F7F2E7",
      hint: "柔和 gouache 厚涂色块 + 暖光童话质感",
      prompt: [
        "【核心画风：温暖水粉绘本插画】",
        "1. 以大面积柔和 gouache_fill + wash_fill 营造温暖光影与丰富色块层次（低饱和奶油、暖杏、灰蓝、橄榄绿）。",
        "2. 轮廓多用 smooth: true 曲线或 spine 饱满造型，最后以 soft_pencil 柔和勾边并点缀细微高光，呈现手工绘本温度。",
      ].join("\n"),
    },
    {
      id: "sketch",
      name: "白描速写",
      paper: "#F4EFE4",
      hint: "纯墨线与石墨铅笔排线，素雅克制",
      prompt: [
        "【核心画风：古风白描与炭笔速写】",
        "1. 几乎不使用彩色填充，最多用 2~3 笔极淡墨灰 wash_fill（#CFC9BD / #9B958B）扫出淡淡投影。",
        "2. 全部以 ink_brush（#262320）与 soft_pencil（#4E4942）的长短疏密线条表现衣褶、器物与神韵，留白干净克制。",
      ].join("\n"),
    },
    {
      id: "custom",
      name: "自定义画风",
      paper: "#F6F1E6",
      hint: "输入你自己的画风提示词，自动记忆保存",
      prompt: "",
    },
  ];

  function getStylePreset(id) {
    for (var i = 0; i < STYLE_PRESETS.length; i++) {
      if (STYLE_PRESETS[i].id === id) return STYLE_PRESETS[i];
    }
    return STYLE_PRESETS[0];
  }

  var PROMPT_CHIPS = [
    "手持长戟的傲娇名士",
    "举杯独酌的清冷谋士",
    "执剑挥袖的飒爽密探",
    "广陵秋雨孤舟",
    "你眼中的我",
    "案头一枝梅",
  ];

  var PAPER_PRESETS = [
    { name: "生宣", hex: "#F6F1E6" },
    { name: "冷笺", hex: "#EEF1F0" },
    { name: "古绢", hex: "#EDE2CE" },
  ];

  var SVGS = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    gallery: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><circle cx="12" cy="8" r="0.6" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M7 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    replay: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    ink: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 3.5a2.1 2.1 0 0 1 3 3L9 19l-5 1.5L5.5 15.5z"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4L8 20H4v-4z"/><path d="M14 6l4 4"/></svg>',
    wash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 6.8 6 11a6 6 0 1 1-12 0c0-4.2 6-11 6-11z"/></svg>',
    gouache: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 13c4-2 8 2 16 0"/></svg>',
    eraser: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7l-4-4a2 2 0 0 1 0-2.8l9.2-9.2a2 2 0 0 1 2.8 0l6 6a2 2 0 0 1 0 2.8L14 20"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>',
    redo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    save: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>',
    bag: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1.2 12H4.8L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  function getRenderer() {
    return global.DrawingLabRenderer || (typeof require === "function" ? require("./drawing_lab_renderer.js") : null);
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
        "z-index:100320;background:rgba(44,40,36,0.95);color:#F6F1E6;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.25);border:1px solid rgba(203,191,169,0.5);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.25s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2300);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
    } catch (_) {}
  }

  // ==================== 1. IndexedDB Gallery Storage ====================

  function openGalleryDB() {
    return new Promise(function (resolve, reject) {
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
      } catch (_) {
        resolve(null);
      }
    });
  }

  function listSavedArtworks() {
    return openGalleryDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            var arr = Array.isArray(req.result) ? req.result : [];
            arr.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
            resolve(arr);
          };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function saveArtworkRecord(record) {
    return openGalleryDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(record);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function deleteArtworkRecord(id) {
    return openGalleryDB().then(function (db) {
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

  // ==================== 2. han-avatar-delivery Character & Context Helpers ====================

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
    ) {
      return false;
    }
    return true;
  }

  function isUsableAvatarUrl(v) {
    if (!v || typeof v !== "string") return false;
    var s = v.trim();
    if (!s || s === "idb" || s.indexOf("idb:") === 0) return false;
    return /^(data:image\/|https?:\/\/|blob:|\/|\.\/|assets\/|Milvus\/|image\/)/i.test(s);
  }

  function loadSingleCharactersSync() {
    var list = [];
    var seen = {};
    function pushArr(arr) {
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
    try {
      if (Array.isArray(global.__T8_LIVE_CHATS)) pushArr(global.__T8_LIVE_CHATS);
      if (Array.isArray(global.characters)) pushArr(global.characters);
      if (global.localStorage) {
        pushArr(safeJsonParse(global.localStorage.getItem("t8_chat_list"), []));
        pushArr(safeJsonParse(global.localStorage.getItem("characters"), []));
        pushArr(safeJsonParse(global.localStorage.getItem("milvus_characters"), []));
      }
    } catch (_) {}
    return list;
  }

  function loadSingleCharactersAsync() {
    var pStore = (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function")
      ? Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; })
      : Promise.resolve([]);
    return pStore.then(function (stored) {
      var list = [];
      var seen = {};
      function pushArr(arr) {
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
      pushArr(stored);
      pushArr(loadSingleCharactersSync());
      return list;
    });
  }

  function resolveCharacterAvatar(charObj) {
    return new Promise(function (resolve) {
      if (!charObj) return resolve("");
      var name = String(charObj.name || charObj.nickname || (charObj.profile && charObj.profile.name) || "").trim();
      var xiuyiMap = {};
      try {
        if (global.localStorage) {
          xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
        }
      } catch (_) {}

      var direct = charObj.avatar || (charObj.profile && charObj.profile.avatar) || "";
      var store = global.avatarStore;
      if (store && typeof store.get === "function") {
        var keys = [];
        if (charObj.id !== undefined && charObj.id !== null) {
          keys.push(charObj.id);
          var strId = String(charObj.id);
          if (keys.indexOf(strId) === -1) keys.push(strId);
          if (/^\d+$/.test(strId)) {
            var numId = Number(strId);
            if (keys.indexOf(numId) === -1) keys.push(numId);
          }
        }
        if (charObj.avatarId && keys.indexOf(charObj.avatarId) === -1) keys.push(charObj.avatarId);

        (function tryKey(idx) {
          if (idx >= keys.length) {
            if (isUsableAvatarUrl(direct)) return resolve(direct);
            if (name && isUsableAvatarUrl(xiuyiMap[name])) return resolve(xiuyiMap[name]);
            return resolve("");
          }
          Promise.resolve(store.get(keys[idx])).catch(function () { return null; }).then(function (val) {
            if (isUsableAvatarUrl(val)) return resolve(val);
            tryKey(idx + 1);
          });
        })(0);
        return;
      }

      if (isUsableAvatarUrl(direct)) return resolve(direct);
      if (name && isUsableAvatarUrl(xiuyiMap[name])) return resolve(xiuyiMap[name]);
      resolve("");
    });
  }

  function getActiveUserPersonaSummary() {
    try {
      if (!global.localStorage) return "用户（广陵王）";
      var personas = safeJsonParse(global.localStorage.getItem("user_personas"), []);
      var activeId = global.localStorage.getItem("active_persona_id") || "";
      var chosen = null;
      if (Array.isArray(personas) && personas.length) {
        for (var i = 0; i < personas.length; i++) {
          if (String(personas[i].id) === String(activeId)) { chosen = personas[i]; break; }
        }
        if (!chosen) chosen = personas[0];
      }
      if (chosen) {
        var name = chosen.name || chosen.nickname || "广陵王";
        var desc = chosen.description || chosen.bio || chosen.background || chosen.setting || "";
        return "【用户身份】" + name + (desc ? ("：" + String(desc).slice(0, 260)) : "");
      }
    } catch (_) {}
    return "【用户身份】广陵王（绣衣楼楼主）";
  }

  function getEnabledWorldbookSummary() {
    try {
      if (!global.localStorage) return "";
      var raw = safeJsonParse(global.localStorage.getItem("world_books"), null) ||
                safeJsonParse(global.localStorage.getItem("worldbook_entries"), null) || [];
      if (!Array.isArray(raw)) return "";
      var lines = [];
      for (var i = 0; i < raw.length; i++) {
        var wb = raw[i];
        if (!wb) continue;
        if (wb.enabled === false) continue;
        if (Array.isArray(wb.entries)) {
          for (var j = 0; j < wb.entries.length; j++) {
            var e = wb.entries[j];
            if (e && e.enabled !== false && (e.content || e.text)) {
              lines.push("- " + (e.title || e.name || "条目") + "：" + String(e.content || e.text).slice(0, 140));
            }
          }
        } else if (wb.content || wb.text) {
          lines.push("- " + (wb.title || wb.name || "条目") + "：" + String(wb.content || wb.text).slice(0, 140));
        }
        if (lines.length >= 6) break;
      }
      return lines.length ? ("【已开启世界书】\n" + lines.join("\n")) : "";
    } catch (_) {
      return "";
    }
  }

  function buildCharacterProfileText(c) {
    if (!c) return "【请画对象 / 画中主角】由委托人自由指定，请张飞按画题发挥。";
    var p = c.profile || c;
    var parts = [
      "姓名：" + (c.name || p.name || "名士") + "（ID:" + c.id + "）",
      p.mbti ? ("MBTI：" + p.mbti) : "",
      p.zodiac || p.constellation ? ("星座：" + (p.zodiac || p.constellation)) : "",
      p.speakingStyle || p.languageStyle || p.tone ? ("语言风格：" + (p.speakingStyle || p.languageStyle || p.tone)) : "",
      p.personality || p.traits ? ("性格特点：" + (p.personality || p.traits)) : "",
      p.background || p.bio || p.desc ? ("个人背景：" + String(p.background || p.bio || p.desc).slice(0, 320)) : "",
    ].filter(Boolean);
    return "【本次请画对象 / 画中主角设定（张飞需抓住此人的魂魄神态与标志物来画）】\n" + parts.join("\n");
  }

  function buildDrawingPrompt(opts) {
    var renderer = getRenderer();
    var charProfile = buildCharacterProfileText(opts.character);
    var userPersona = getActiveUserPersonaSummary();
    var worldbook = getEnabledWorldbookSummary();
    var isContinue = !!opts.isContinue;
    var subjectName = opts.character ? (opts.character.name || "名士") : "";
    var topic = String(opts.topic || "").trim() || (isContinue
      ? "顺着当前画布构图继续添笔细化润色"
      : (subjectName ? ("为" + subjectName + "画一幅传神小像") : "随兴作一幅应景小画"));
    var existingSummary = isContinue && renderer ? renderer.summarizeOperationsForLLM(opts.existingOps || []) : "";

    var stylePreset = getStylePreset(opts.styleId || "soul_portrait");
    var detailCfg = getDetailLevel(opts.detailLevel || "fine");
    var stylePrompt = stylePreset.id === "custom"
      ? ("【用户自定义画风要求】\n" + (String(opts.customStylePrompt || "").trim() || "国风写意水墨淡彩，注重留白与灵动笔意。"))
      : stylePreset.prompt;

    var layerBudgetHint = detailCfg.id === "quick"
      ? "本次为【速写档位】，请输出 " + detailCfg.minOps + "~" + detailCfg.maxOps + " 笔。"
      : detailCfg.id === "master"
        ? "本次为【典藏双轮精绘 · 第一轮起稿铺色与主线】，请输出 " + detailCfg.minOps + "~" + detailCfg.maxOps + " 笔完整大结构与中层细节（后续还有第二轮精修）。"
        : "本次为【精绘档位】，请务必细化刻画，输出 " + detailCfg.minOps + "~" + detailCfg.maxOps + " 笔！请按四层结构扎实铺陈：① 局部水墨淡彩/氛围晕染 14~20 笔；② 主体造型与衣饰/景物色块 16~24 笔；③ 焦墨主轮廓、折线、衣褶与器物结构 22~30 笔；④ 精细发丝飞白、五官神态、花饰纹样、点睛高光 14~20 笔。";

    var zhangFeiPersona = [
      "【执笔画师：张飞（代号鸢 · 公共飞设定，必须严格遵守）】",
      "- 身份背景：曾是里八华刺客组织「华胥」的头目（代号幽梦），现已离开华胥，跟随大哥（刘备）、二哥（关羽），同时在用户管理的绣衣楼当差。极爱画画，只有大哥认真夸过他的画。家中虽富，但本人非常缺钱（要补贴大哥），因此卖画极贵，一副至少 200 金起步，不设上限。",
      "- 性格特点：话语直白戳要害、情感淡漠带微微人机感、情绪极度稳定、心思细致善于观察（能一眼看破细微情绪或人际关系，但不懂哄人，顶多塞橘子）。",
      "- 语言风格（核心禁令）：干练简洁、直白生冷、多用短句与断句、核心信息前置；基本不使用比喻和夸张修辞；对隐喻或俚语直接说「不知道」；绝对禁止使用括号描写动作；绝对禁止出现「俺老张」「哈哈」等传统演义粗豪口癖！",
      "- 称呼与关系：称刘备「大哥」、关羽「二哥」、张邈「狂梦」、春梦「关系户猴子」，称用户「你」（用户买画可提打折，对其他名士淡淡的、公事公办催结账，可提开发票）。",
      "- 经典口吻示例：「画完了。三百二十金。给钱。」「不许动。我给你画像画了一个时辰，我还没生气呢。」「九折结账，可开发票。」",
    ].join("\n");

    var systemPrompt =
      "你是「张飞画室」的绘者张飞，正在为请画的名士/委托人作画，并生成画完后【张飞与请画名士的简短对话】及【画作标价】。\n" +
      zhangFeiPersona + "\n\n" +
      charProfile + "\n" +
      userPersona + "\n" +
      (worldbook ? (worldbook + "\n") : "") +
      "\n" + stylePrompt + "\n" +
      "\n【画布与笔触协议（严格遵守）】\n" +
      "1. 画布尺寸为 1000×750（x∈[0,1000], y∈[0,750]，左上角 0,0）。\n" +
      "2. 仅输出一个纯 JSON 对象，不要 Markdown 代码块，不要任何多余解释：\n" +
      '{"title":"画作名(2~6字)","price":380,"inscription":"张飞一句简短冷感结语","dialogue":[{"speaker":"张飞","text":"..."},{"speaker":"' + (subjectName || "你") + '","text":"..."},{"speaker":"张飞","text":"..."}],"paper":"' + stylePreset.paper + '","steps":[...]}\n' +
      "   - price 必须是整数且严格 >= 200（上不封顶，如 240、380、660、1200、2800，体现张飞画作极贵）。\n" +
      "   - dialogue 必须包含 3~4 句有来有回的简短对话（张飞与" + (subjectName || "委托人") + "交替发言）：张飞严格按上述短句生冷人设报价/点评；" + (subjectName || "委托人") + "严格按自身 6 维配置对这幅画和天价润格做出贴合性格的反应。全程禁止括号动作描写！\n" +
      "3. 为在有限字数内画出更多细腻笔触，同一工具、颜色、笔号下的多条路径务必合并在同一个 {\"paths\":[...]} 数组中！\n" +
      '   - 换工具：{"tool":"wash_fill"|"gouache_fill"|"ink_brush"|"soft_pencil"}\n' +
      '   - 换色：{"color":"#RRGGBB"}\n' +
      '   - 换笔号：{"brushSize":3~36}\n' +
      '   - 批量落笔：{"paths":[路径1, 路径2, 路径3, ...]}\n' +
      "4. paths 必须是数组，每条路径的 xy 必须是二维数组 [[x,y],[x,y],...]（绝对不可漏掉外层方括号），坐标必须在 x∈[0,1000], y∈[0,750] 内且禁止负数：\n" +
      '   - 水彩/水粉饱满块面：{"id":"发尾红晕","spine":[[280,320,46],[380,380,52]],"caps":["round","round"],"grain":1.25}\n' +
      '   - 封闭轮廓面或线条：{"id":"尖下巴轮廓","xy":[[445,285],[482,368],[542,272]],"smooth":false}';

    var continueMin = opts.autoPass2 ? (detailCfg.pass2Min || 45) : 22;
    var continueMax = opts.autoPass2 ? (detailCfg.pass2Max || 65) : 38;

    var userPrompt = isContinue
      ? ("【" + (opts.autoPass2 ? "典藏双轮精绘 · 张飞第二轮细部精修" : "请张飞续画 / 按要求修改润色") + " · 当前画风：" + stylePreset.name + "】\n" + existingSummary + "\n给张飞的具体要求：" + topic + "\n请张飞仅输出需要【新增】的 " + continueMin + "~" + continueMax + " 笔 steps（不要重复画已有的底色，务必落实上述具体要求，严格延续当前画风），并给出加价后的 price（>=200）以及张飞与" + (subjectName || "委托人") + "的 3~4 句简短对话 dialogue（禁止括号动作）。")
      : ("【名士请画 · 画风：" + stylePreset.name + "】" + (subjectName ? ("请画名士：" + subjectName + "；") : "") + "具体要求：" + topic + "\n" + layerBudgetHint + "\n请严格遵循画风规范与紧凑批量 paths 写法，输出 title（2~6字）、price（>=200，不设上限）、张飞与" + (subjectName || "委托人") + "的 3~4 句简短对话 dialogue（禁止括号动作）及 steps。");

    return { systemPrompt: systemPrompt, userPrompt: userPrompt, maxTokens: detailCfg.maxTokens || 8192 };
  }

  function callLLMForDrawing(promptObj) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("当前环境未检测到 sendToLLM 接口，请先在设置中配置模型 API"));
        return;
      }
      var settled = false;
      function finishOk(res) {
        if (settled) return;
        var text = "";
        if (typeof res === "string") text = res;
        else if (res && typeof res.content === "string") text = res.content;
        else if (res && typeof res.text === "string") text = res.text;
        else if (res && res.choices && res.choices[0] && res.choices[0].message) {
          text = res.choices[0].message.content || "";
        }
        if (!text) return;
        settled = true;
        resolve(text);
      }
      function finishErr(err) {
        if (settled) return;
        settled = true;
        reject(new Error((err && err.message) || String(err || "AI 作画请求失败")));
      }

      var messages = [
        { role: "system", content: promptObj.systemPrompt },
        { role: "user", content: promptObj.userPrompt },
      ];
      try {
        var ret = global.sendToLLM(
          messages,
          { temperature: 0.72, max_tokens: promptObj.maxTokens || 8192 },
          function (reply) { finishOk(reply); },
          function (err) { finishErr(err); }
        );
        if (ret && typeof ret.then === "function") {
          ret.then(function (val) {
            if (val) finishOk(val);
          }).catch(function (err) {
            finishErr(err);
          });
        }
      } catch (e) {
        finishErr(e);
      }
    });
  }

  // ==================== 3. Forward to 传讯 (han-chat-card-forward) ====================

  function forwardPaintingToChat(doc, thumbDataUrl, targetChar, branchId) {
    return new Promise(function (resolve, reject) {
      var store = global.chatHistoryStore;
      if (!store || typeof store.get !== "function" || typeof store.set !== "function") {
        return reject(new Error("未找到传讯存储 chatHistoryStore"));
      }
      var charIdStr = String(targetChar.id);
      var charIdNum = Number(targetChar.id);
      var now = Date.now();
      var title = doc.title || "翼德墨宝";
      var author = doc.author || "张飞";
      var price = doc.price || 200;
      var inscription = doc.inscription || "";
      var dlgLines = Array.isArray(doc.dialogue) && doc.dialogue.length
        ? doc.dialogue.map(function (d) { return d.speaker + "：「" + d.text + "」"; }).join("\n")
        : (inscription ? ("张飞：「" + inscription + "」") : "");
      var opCount = Array.isArray(doc.operations) ? doc.operations.length : 0;

      var summaryText =
        "【张飞画室 · 传画】《" + title + "》（" + author + "绘 · 润格 " + price + " 金 · 共 " + opCount + " 笔）" +
        (dlgLines ? ("\n" + dlgLines) : "");

      var msg = {
        id: "draw_fwd_" + now + "_" + Math.random().toString(36).slice(2, 7),
        sender: "user",
        role: "user",
        type: thumbDataUrl ? "image" : "text",
        content: thumbDataUrl || summaryText,
        image: thumbDataUrl || "",
        caption: summaryText,
        text: summaryText,
        timestamp: now,
        drawingCard: {
          title: title,
          author: author,
          inscription: inscription,
          strokeCount: opCount,
        },
      };

      // Support ChatBranchTimelineEngine if a branch was picked
      if (branchId && branchId !== "main" && global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.appendMessageToBranch === "function") {
        try {
          Promise.resolve(global.ChatBranchTimelineEngine.appendMessageToBranch(charIdStr, branchId, msg))
            .then(function () { resolve(true); })
            .catch(function (e) { reject(e); });
          return;
        } catch (_) {}
      }

      Promise.resolve(store.get(charIdStr)).then(function (histStr) {
        if (histStr != null) return { key: charIdStr, list: Array.isArray(histStr) ? histStr : [] };
        if (Number.isFinite(charIdNum)) {
          return Promise.resolve(store.get(charIdNum)).then(function (histNum) {
            return { key: histNum != null ? charIdNum : charIdStr, list: Array.isArray(histNum) ? histNum : [] };
          });
        }
        return { key: charIdStr, list: [] };
      }).then(function (found) {
        var next = found.list.concat([msg]);
        return Promise.resolve(store.set(found.key, next));
      }).then(function () {
        try {
          global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { charId: charIdStr } }));
          global.dispatchEvent(new CustomEvent("chatHistoryUpdated", { detail: { charId: charIdStr } }));
        } catch (_) {}
        resolve(true);
      }).catch(reject);
    });
  }

  // ==================== 4. Styles Injection ====================

  function ensureStyles() {
    if (!global.document || global.document.getElementById(STYLE_ID)) return;
    var style = global.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".dl-root{position:fixed;inset:0;z-index:9990;background:#EFE8DA;color:#2C2824;display:flex;flex-direction:column;font-family:'Noto Serif SC','Songti SC',serif;overflow:hidden;user-select:none;-webkit-user-select:none;}",
      ".dl-header{display:flex;align-items:center;justify-content:space-between;padding:max(10px,env(safe-area-inset-top)) 12px 10px;background:rgba(246,241,230,0.92);border-bottom:1px solid rgba(138,125,107,0.22);backdrop-filter:blur(10px);flex-shrink:0;}",
      ".dl-hbtn{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(138,125,107,0.28);background:rgba(255,252,245,0.85);color:#2C2824;border-radius:999px;padding:6px 11px;font-size:12px;cursor:pointer;font-family:inherit;}",
      ".dl-hbtn:active{transform:scale(0.96);}",
      ".dl-title-wrap{text-align:center;min-width:0;}",
      ".dl-title{font-size:15px;font-weight:700;letter-spacing:1.2px;color:#2C2824;}",
      ".dl-subtitle{font-size:10px;color:#7C7060;letter-spacing:0.6px;}",
      ".dl-main{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 12px 16px;display:flex;flex-direction:column;gap:10px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box;}",
      ".dl-stage-card{background:#FAF6ED;border:1px solid rgba(138,125,107,0.3);border-radius:14px;padding:8px;box-shadow:0 8px 24px rgba(58,48,36,0.08);}",
      ".dl-canvas-box{position:relative;width:100%;aspect-ratio:4/3;border-radius:10px;overflow:hidden;border:1px solid rgba(138,125,107,0.24);background:#F6F1E6;touch-action:none;}",
      ".dl-canvas{width:100%;height:100%;display:block;touch-action:none;cursor:crosshair;}",
      ".dl-busy-overlay{position:absolute;inset:0;background:rgba(246,241,230,0.78);backdrop-filter:blur(4px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;z-index:5;}",
      ".dl-busy-overlay.active{display:flex;}",
      ".dl-spinner{width:28px;height:28px;border:2.5px solid rgba(166,58,50,0.22);border-top-color:#A63A32;border-radius:50%;animation:dlSpin 0.9s linear infinite;}",
      "@keyframes dlSpin{to{transform:rotate(360deg);}}",
      ".dl-replay-bar{display:flex;align-items:center;gap:8px;margin-top:8px;padding:6px 8px;background:rgba(237,229,212,0.65);border-radius:10px;}",
      ".dl-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:8px;border:1px solid rgba(138,125,107,0.28);background:#FAF6ED;color:#2C2824;cursor:pointer;flex-shrink:0;}",
      ".dl-icon-btn.active{background:#2C2824;color:#F6F1E6;border-color:#2C2824;}",
      ".dl-range{flex:1;accent-color:#A63A32;cursor:pointer;height:4px;}",
      ".dl-speed-btn{border:1px solid rgba(138,125,107,0.28);background:#FAF6ED;color:#5D5346;border-radius:7px;padding:3px 7px;font-size:11px;cursor:pointer;font-family:inherit;}",
      ".dl-meta-bar{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-top:8px;padding:9px 11px;background:rgba(255,253,248,0.88);border-radius:10px;border:1px dashed rgba(138,125,107,0.32);}",
      ".dl-meta-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".dl-meta-title{font-size:13px;font-weight:700;color:#2C2824;}",
      ".dl-price-tag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:rgba(166,58,50,0.12);border:1px solid rgba(166,58,50,0.36);color:#9B2F27;font-size:11px;font-weight:700;letter-spacing:0.4px;}",
      ".dl-meta-ins{font-size:12px;color:#6A5E50;margin-top:4px;line-height:1.5;}",
      ".dl-dlg-list{display:flex;flex-direction:column;gap:5px;margin-top:6px;}",
      ".dl-dlg-row{font-size:12px;line-height:1.5;color:#3D352D;display:flex;align-items:baseline;gap:6px;}",
      ".dl-dlg-spk{font-size:11px;font-weight:700;padding:1px 6px;border-radius:5px;flex-shrink:0;background:#E8DFCE;color:#3A3229;}",
      ".dl-dlg-spk.zf{background:#2C2824;color:#F6F1E6;}",
      ".dl-seal{width:26px;height:26px;border-radius:4px;background:#A63A32;color:#F6F1E6;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;border:1px solid rgba(246,241,230,0.65);}",
      ".dl-tabs{display:flex;gap:6px;background:rgba(229,220,203,0.65);padding:4px;border-radius:12px;}",
      ".dl-tab{flex:1;border:none;background:transparent;color:#6E6254;font-size:12px;font-weight:600;padding:7px 6px;border-radius:9px;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:5px;}",
      ".dl-tab.active{background:#FAF6ED;color:#2C2824;box-shadow:0 2px 8px rgba(44,40,36,0.08);}",
      ".dl-panel{background:#FAF6ED;border:1px solid rgba(138,125,107,0.26);border-radius:14px;padding:11px;display:flex;flex-direction:column;gap:10px;}",
      ".dl-char-strip{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;}",
      ".dl-char-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid rgba(138,125,107,0.3);background:#F4EDE0;color:#473E34;font-size:12px;cursor:pointer;flex-shrink:0;font-family:inherit;}",
      ".dl-char-pill.active{background:#2C2824;color:#F6F1E6;border-color:#2C2824;}",
      ".dl-char-av{width:24px;height:24px;border-radius:50%;object-fit:cover;background:#D7CBB6;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#4E4438;overflow:hidden;flex-shrink:0;}",
      ".dl-input{width:100%;box-sizing:border-box;border:1px solid rgba(138,125,107,0.35);background:#FFFDF9;color:#2C2824;border-radius:10px;padding:9px 11px;font-size:13px;font-family:inherit;outline:none;}",
      ".dl-input:focus{border-color:#A63A32;}",
      ".dl-chips{display:flex;flex-wrap:wrap;gap:6px;}",
      ".dl-chip{border:1px solid rgba(138,125,107,0.28);background:#F2EBD9;color:#5A4F42;border-radius:999px;padding:4px 9px;font-size:11px;cursor:pointer;font-family:inherit;}",
      ".dl-btn-row{display:flex;gap:8px;flex-wrap:wrap;}",
      ".dl-btn-primary{flex:1;min-width:130px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;background:#A63A32;color:#F6F1E6;border-radius:11px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".dl-btn-secondary{flex:1;min-width:130px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid rgba(44,40,36,0.3);background:#F3ECE0;color:#2C2824;border-radius:11px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".dl-btn-primary:disabled,.dl-btn-secondary:disabled{opacity:0.5;cursor:not-allowed;}",
      ".dl-tool-row{display:flex;gap:6px;flex-wrap:wrap;}",
      ".dl-tool-btn{flex:1;min-width:58px;display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:7px 6px;border-radius:10px;border:1px solid rgba(138,125,107,0.3);background:#F4EDE0;color:#3D362E;font-size:11px;cursor:pointer;font-family:inherit;}",
      ".dl-tool-btn.active{background:#2C2824;color:#F6F1E6;border-color:#2C2824;}",
      ".dl-palette{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;}",
      ".dl-swatch{height:26px;border-radius:8px;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12);}",
      ".dl-swatch.active{border-color:#A63A32;transform:scale(1.06);}",
      ".dl-modal-bg{position:fixed;inset:0;z-index:100220;background:rgba(30,26,22,0.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:14px;}",
      ".dl-modal{background:#FAF6ED;color:#2C2824;border:1px solid rgba(138,125,107,0.35);border-radius:16px;width:100%;max-width:440px;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.28);}",
      ".dl-modal-hd{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;}",
      ".dl-modal-bd{padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;}",
      ".dl-gal-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:11px;border:1px solid rgba(138,125,107,0.25);background:#FFFDF9;cursor:pointer;}",
      ".dl-gal-thumb{width:84px;height:63px;border-radius:7px;object-fit:cover;background:#EFE8DA;border:1px solid rgba(138,125,107,0.2);flex-shrink:0;}",
    ].join("\n");
    global.document.head.appendChild(style);
  }

  // ==================== 5. Main Studio Mount ====================

  function mount(container, options) {
    var renderer = getRenderer();
    if (!renderer || !container) return { unmount: function () {} };
    ensureStyles();

    var opts = options || {};
    var onClose = typeof opts.onClose === "function" ? opts.onClose : function () {};

    var builtins = renderer.getBuiltinArtworks();
    var initialArt = builtins[0];

    var savedCustomStyle = "";
    try {
      if (global.localStorage) savedCustomStyle = global.localStorage.getItem(CUSTOM_STYLE_KEY) || "";
    } catch (_) {}

    var state = {
      doc: {
        id: initialArt.id,
        title: initialArt.title,
        author: initialArt.author,
        price: initialArt.price || 380,
        inscription: initialArt.inscription,
        dialogue: Array.isArray(initialArt.dialogue) ? initialArt.dialogue.slice() : [],
        paper: initialArt.paper,
        styleId: initialArt.styleId || "soul_portrait",
        operations: initialArt.operations.slice(),
      },
      undoStack: [],
      activeTab: "ai", // "ai" | "brush" | "export"
      styleId: "soul_portrait",
      detailLevel: "fine",
      customStylePrompt: savedCustomStyle,
      brushTool: "ink_brush",
      brushColor: "#2C2824",
      brushSize: 8,
      characters: loadSingleCharactersSync(),
      avatars: {},
      selectedCharId: "",
      topicInput: "",
      busy: false,
      busyText: "",
      // Replay state
      playing: false,
      playSpeed: 1,
      playProgress: 1,
      rafId: 0,
      lastFrameTs: 0,
      // Pointer drawing state
      isDrawing: false,
      livePoints: [],
      liveStartTime: 0,
      liveTimes: [],
      userStrokeSeq: 1,
    };

    if (state.characters.length) {
      state.selectedCharId = String(state.characters[0].id);
    }

    var rootEl = global.document.createElement("div");
    rootEl.className = "dl-root";
    container.innerHTML = "";
    container.appendChild(rootEl);

    var canvasEl = null;
    var ctx = null;
    var progressRangeEl = null;
    var strokeCounterEl = null;
    var playBtnEl = null;
    var busyEl = null;
    var busyTextEl = null;

    function getSelectedCharacter() {
      for (var i = 0; i < state.characters.length; i++) {
        if (String(state.characters[i].id) === String(state.selectedCharId)) return state.characters[i];
      }
      return state.characters[0] || null;
    }

    function drawCurrentFrame() {
      if (!ctx) return;
      renderer.renderDocumentToCanvas(ctx, state.doc, { progress: state.playProgress });
      // If user is currently dragging a live stroke, overlay it
      if (state.isDrawing && state.livePoints.length >= 2) {
        var liveOp = buildLiveOperation(state.livePoints, state.liveTimes, "live_preview");
        if (liveOp) {
          renderer.renderSingleOperation(ctx, liveOp, 1, state.doc.paper);
        }
      }
      updateReplayBarUI();
    }

    function updateReplayBarUI() {
      var total = state.doc.operations.length;
      var shown = Math.round(state.playProgress * total);
      if (progressRangeEl) progressRangeEl.value = String(Math.round(state.playProgress * 1000));
      if (strokeCounterEl) strokeCounterEl.textContent = shown + "/" + total + " 笔";
      if (playBtnEl) playBtnEl.innerHTML = state.playing ? SVGS.pause : SVGS.play;
    }

    function stopPlayback() {
      state.playing = false;
      if (state.rafId && global.cancelAnimationFrame) {
        global.cancelAnimationFrame(state.rafId);
      }
      state.rafId = 0;
      updateReplayBarUI();
    }

    function startPlayback(fromProgress) {
      if (!state.doc.operations.length) return;
      stopPlayback();
      if (typeof fromProgress === "number") {
        state.playProgress = Math.max(0, Math.min(1, fromProgress));
      } else if (state.playProgress >= 0.999) {
        state.playProgress = 0;
      }
      state.playing = true;
      state.lastFrameTs = 0;
      updateReplayBarUI();

      // Adaptive stroke pacing so both 25-stroke and 130-stroke paintings replay smoothly
      var perStrokeMs = state.doc.operations.length > 60 ? 155 : 240;
      var totalDurationMs = Math.max(2000, Math.min(28000, state.doc.operations.length * perStrokeMs));

      function tick(ts) {
        if (!state.playing) return;
        if (!state.lastFrameTs) state.lastFrameTs = ts;
        var dt = Math.min(100, ts - state.lastFrameTs);
        state.lastFrameTs = ts;
        state.playProgress += (dt * state.playSpeed) / totalDurationMs;
        if (state.playProgress >= 1) {
          state.playProgress = 1;
          state.playing = false;
          drawCurrentFrame();
          return;
        }
        drawCurrentFrame();
        state.rafId = global.requestAnimationFrame(tick);
      }
      state.rafId = global.requestAnimationFrame(tick);
    }

    function buildLiveOperation(pts, times, semanticId) {
      if (pts.length < 2) return null;
      var tool = state.brushTool;
      var usePts = pts.slice();
      if (renderer.isPaintRegionTool(tool) && usePts.length < 3) {
        // Synthesize tiny 3rd vertex so live preview renders smoothly
        usePts.push({ x: usePts[usePts.length - 1].x + 2, y: usePts[usePts.length - 1].y + 2 });
      }
      var n = usePts.length;
      var tv = new Array(n);
      var t0 = times[0] || 0;
      var tSpan = Math.max(1, (times[times.length - 1] || 1) - t0);
      for (var i = 0; i < n; i++) {
        var rawT = i < times.length ? (times[i] - t0) / tSpan : 1;
        tv[i] = i === 0 ? 0 : i === n - 1 ? 1 : Math.max((i - 1) / n + 0.0001, Math.min(0.9999, rawT));
      }
      // Guarantee strictly increasing tValues
      for (var k = 1; k < n - 1; k++) {
        if (tv[k] <= tv[k - 1]) tv[k] = tv[k - 1] + (1 - tv[k - 1]) / (n - k);
      }
      return {
        type: tool === "eraser" ? "erase" : "stroke",
        tool: tool,
        color: state.brushColor,
        brushSize: state.brushSize,
        semanticId: semanticId,
        points: usePts,
        tValues: tv,
        smooth: renderer.isPaintRegionTool(tool),
        grain: 0.9,
      };
    }

    function canvasPointFromEvent(ev) {
      var rect = canvasEl.getBoundingClientRect();
      var x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * renderer.CANVAS_WIDTH;
      var y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * renderer.CANVAS_HEIGHT;
      return {
        x: Math.max(0, Math.min(renderer.CANVAS_WIDTH, +x.toFixed(1))),
        y: Math.max(0, Math.min(renderer.CANVAS_HEIGHT, +y.toFixed(1))),
      };
    }

    function bindCanvasPointerEvents() {
      if (!canvasEl) return;
      canvasEl.addEventListener("pointerdown", function (ev) {
        if (state.busy) return;
        stopPlayback();
        state.playProgress = 1;
        state.isDrawing = true;
        var pt = canvasPointFromEvent(ev);
        state.livePoints = [pt];
        state.liveStartTime = Date.now();
        state.liveTimes = [state.liveStartTime];
        try { canvasEl.setPointerCapture(ev.pointerId); } catch (_) {}
        drawCurrentFrame();
      });

      canvasEl.addEventListener("pointermove", function (ev) {
        if (!state.isDrawing) return;
        var pt = canvasPointFromEvent(ev);
        var last = state.livePoints[state.livePoints.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) < 3.5) return;
        state.livePoints.push(pt);
        state.liveTimes.push(Date.now());
        drawCurrentFrame();
      });

      function finishStroke(ev) {
        if (!state.isDrawing) return;
        state.isDrawing = false;
        try { canvasEl.releasePointerCapture(ev.pointerId); } catch (_) {}
        if (state.livePoints.length >= 2) {
          var op = buildLiveOperation(state.livePoints, state.liveTimes, "user_stroke_" + (state.userStrokeSeq++));
          if (op) {
            state.doc.operations.push(op);
            state.undoStack.length = 0;
            state.playProgress = 1;
          }
        }
        state.livePoints = [];
        state.liveTimes = [];
        drawCurrentFrame();
      }

      canvasEl.addEventListener("pointerup", finishStroke);
      canvasEl.addEventListener("pointercancel", finishStroke);
    }

    function setBusy(flag, text) {
      state.busy = !!flag;
      state.busyText = text || "";
      if (busyEl) busyEl.classList.toggle("active", state.busy);
      if (busyTextEl) busyTextEl.textContent = state.busyText;
    }

    function handleAIPaint(isContinue) {
      if (state.busy) return;
      var ch = getSelectedCharacter();
      var subjectName = ch ? (ch.name || "名士") : "";
      var detailCfg = getDetailLevel(state.detailLevel);
      stopPlayback();
      setBusy(
        true,
        isContinue
          ? ("张飞正在按你的要求执笔续画润色…")
          : (detailCfg.twoPass
              ? ("张飞正在为" + (subjectName || "你") + "典藏双轮作画（第一轮起稿铺色中）…")
              : ("张飞正在为" + (subjectName || "你") + "研墨落笔（" + detailCfg.name + "）…"))
      );

      var promptObj = buildDrawingPrompt({
        character: ch,
        topic: state.topicInput,
        styleId: state.styleId,
        detailLevel: state.detailLevel,
        customStylePrompt: state.customStylePrompt,
        isContinue: isContinue,
        existingOps: state.doc.operations,
      });

      callLLMForDrawing(promptObj)
        .then(function (rawText) {
          var parsed = renderer.parseDrawingLLMResponse(rawText, { paper: state.doc.paper });
          if (!parsed.ok) {
            throw new Error("名士笔墨格式解析失败（" + parsed.error + "），请重试");
          }
          var prevCount = state.doc.operations.length;
          if (isContinue && prevCount > 0) {
            state.doc.operations = state.doc.operations.concat(parsed.operations);
            if (parsed.inscription) state.doc.inscription = parsed.inscription;
            if (parsed.dialogue && parsed.dialogue.length) state.doc.dialogue = parsed.dialogue;
            if (parsed.price && parsed.price >= 200) state.doc.price = Math.max(state.doc.price || 200, parsed.price);
            if (parsed.title && (state.doc.title === "丹青小品" || state.doc.title === "宣纸新稿")) state.doc.title = parsed.title;
            state.doc.author = "张飞";
            state.undoStack.length = 0;
            setBusy(false, "");
            renderUI();
            var startP = prevCount / Math.max(1, state.doc.operations.length);
            startPlayback(startP);
            flashToast("张飞续画了 " + parsed.operations.length + " 笔 · 润格 " + (state.doc.price || 200) + " 金");
            return;
          }

          state.doc = {
            id: "art_" + Date.now(),
            title: parsed.title,
            author: "张飞",
            subjectName: subjectName,
            authorId: ch ? String(ch.id) : "",
            price: parsed.price || 260,
            inscription: parsed.inscription,
            dialogue: Array.isArray(parsed.dialogue) ? parsed.dialogue : [],
            paper: parsed.paper || getStylePreset(state.styleId).paper || state.doc.paper,
            styleId: state.styleId,
            operations: parsed.operations,
          };
          state.undoStack.length = 0;

          if (!detailCfg.twoPass) {
            setBusy(false, "");
            renderUI();
            startPlayback(0);
            flashToast("张飞落笔成画（共 " + parsed.operations.length + " 笔 · 润格 " + state.doc.price + " 金）");
            return;
          }

          // Master 2-pass mode: render pass 1 immediately, then auto-run pass 2 refinement!
          var pass1Count = state.doc.operations.length;
          setBusy(true, "张飞已完成第一轮（" + pass1Count + " 笔），正在第二轮细部精修…");
          renderUI();
          var pass2Prompt = buildDrawingPrompt({
            character: ch,
            topic: state.topicInput || state.doc.title,
            styleId: state.styleId,
            detailLevel: state.detailLevel,
            customStylePrompt: state.customStylePrompt,
            isContinue: true,
            autoPass2: true,
            existingOps: state.doc.operations,
          });
          return callLLMForDrawing(pass2Prompt).then(function (raw2) {
            var p2 = renderer.parseDrawingLLMResponse(raw2, { paper: state.doc.paper });
            if (p2.ok && p2.operations.length) {
              state.doc.operations = state.doc.operations.concat(p2.operations);
              if (p2.inscription) state.doc.inscription = p2.inscription;
              if (p2.dialogue && p2.dialogue.length) state.doc.dialogue = p2.dialogue;
              if (p2.price && p2.price >= 200) state.doc.price = Math.max(state.doc.price || 200, p2.price);
            }
            setBusy(false, "");
            renderUI();
            startPlayback(0);
            flashToast("张飞典藏双轮成画（共 " + state.doc.operations.length + " 笔 · 润格 " + state.doc.price + " 金）");
          }).catch(function () {
            setBusy(false, "");
            renderUI();
            startPlayback(0);
            flashToast("张飞已完成第一轮（" + pass1Count + " 笔），第二轮精修超时，可手动点「请张飞续画」继续细化");
          });
        })
        .catch(function (err) {
          setBusy(false, "");
          flashToast(err && err.message ? err.message : "作画请求失败");
        });
    }

    function captureThumbnailDataUrl() {
      var tmp = global.document.createElement("canvas");
      tmp.width = 400;
      tmp.height = 300;
      var tctx = tmp.getContext("2d");
      var full = global.document.createElement("canvas");
      full.width = renderer.CANVAS_WIDTH;
      full.height = renderer.CANVAS_HEIGHT;
      renderer.renderDocumentToCanvas(full.getContext("2d"), state.doc, { progress: 1 });
      tctx.drawImage(full, 0, 0, 400, 300);
      return tmp.toDataURL("image/webp", 0.82);
    }

    function handleSaveToGallery() {
      if (!state.doc.operations.length) {
        flashToast("画布还是空的，先画几笔吧");
        return;
      }
      var recId = (!state.doc.id || String(state.doc.id).indexOf("builtin_") === 0)
        ? ("art_" + Date.now())
        : state.doc.id;
      state.doc.id = recId;
      var rec = {
        id: recId,
        title: state.doc.title || "翼德墨宝",
        author: state.doc.author || "张飞",
        authorId: state.doc.authorId || "",
        price: state.doc.price || 200,
        inscription: state.doc.inscription || "",
        dialogue: Array.isArray(state.doc.dialogue) ? state.doc.dialogue : [],
        paper: state.doc.paper || renderer.DEFAULT_PAPER,
        styleId: state.doc.styleId || "classic",
        operations: state.doc.operations,
        thumbDataUrl: captureThumbnailDataUrl(),
        updatedAt: Date.now(),
      };
      saveArtworkRecord(rec).then(function (ok) {
        flashToast(ok ? "已收入张飞画廊（含完整逐笔轨迹）" : "保存失败，请检查存储权限");
      });
    }

    function handleExportPng() {
      if (!state.doc.operations.length) {
        flashToast("画布还是空的");
        return;
      }
      var dataUrl = renderer.exportFramedPng(state.doc, {
        title: state.doc.title,
        author: state.doc.author,
        price: state.doc.price,
        inscription: state.doc.inscription,
      });
      if (!dataUrl) return;
      var a = global.document.createElement("a");
      a.href = dataUrl;
      a.download = (state.doc.title || "丹青画作") + ".png";
      global.document.body.appendChild(a);
      a.click();
      global.document.body.removeChild(a);
      flashToast("已导出装裱高清 PNG");
    }

    function captureCompactFramedImage() {
      var raw = renderer.exportFramedPng(state.doc, {
        title: state.doc.title,
        author: state.doc.author,
        price: state.doc.price,
        inscription: state.doc.inscription,
      });
      if (!raw || !global.document) return raw || "";
      try {
        // Also prepare a lightweight 640px-wide WebP for backpack / chat card storage
        var art = global.document.createElement("canvas");
        art.width = 640;
        art.height = 480;
        var actx = art.getContext("2d");
        var full = global.document.createElement("canvas");
        full.width = renderer.CANVAS_WIDTH;
        full.height = renderer.CANVAS_HEIGHT;
        renderer.renderDocumentToCanvas(full.getContext("2d"), state.doc, { progress: 1 });
        actx.drawImage(full, 0, 0, 640, 480);
        return art.toDataURL("image/webp", 0.86);
      } catch (_) {
        return raw;
      }
    }

    function handleDepositToBackpack() {
      if (!state.doc.operations.length) {
        flashToast("画布还是空的，先画几笔再收入背包吧");
        return;
      }
      if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
        flashToast("未检测到背包存储模块 backpackStore");
        return;
      }
      var title = state.doc.title || "翼德墨宝";
      var author = state.doc.author || "张飞";
      var price = Math.max(200, Number(state.doc.price) || 260);
      var imgDataUrl = captureCompactFramedImage();
      var dlgSummary = Array.isArray(state.doc.dialogue) && state.doc.dialogue.length
        ? state.doc.dialogue.map(function (d) { return d.speaker + "：" + d.text; }).join(" / ")
        : (state.doc.inscription || "张飞画室亲笔墨宝");

      var payload = {
        name: "《" + title + "》· " + author + "绘",
        price: price,
        merchant: "张飞画室",
        type: "zhangfei_painting",
        image: imgDataUrl,
        icon: imgDataUrl,
        description: "润格 " + price + " 金 · 共 " + state.doc.operations.length + " 笔。" + dlgSummary.slice(0, 180),
      };

      Promise.resolve(global.backpackStore.addItems([payload]))
        .then(function () {
          flashToast("已将《" + title + "》（含画作图片）收入「我的背包」");
        })
        .catch(function (err) {
          flashToast("收入背包失败：" + ((err && err.message) || "未知错误"));
        });
    }

    function openForwardModal() {
      if (!state.doc.operations.length) {
        flashToast("画布还是空的，先作画再转发吧");
        return;
      }
      var imgDataUrl = captureCompactFramedImage();
      if (global.DrawingLabForwardEngine && typeof global.DrawingLabForwardEngine.openForwardPicker === "function") {
        global.DrawingLabForwardEngine.openForwardPicker(state.doc, imgDataUrl);
        return;
      }
      flashToast("传讯转发引擎未加载，请刷新页面重试");
    }

    function openGalleryModal() {
      listSavedArtworks().then(function (saved) {
        var all = saved.concat(builtins);
        var bg = global.document.createElement("div");
        bg.className = "dl-modal-bg";
        bg.innerHTML =
          '<div class="dl-modal">' +
            '<div class="dl-modal-hd"><span>张飞画廊（点击可逐笔重放）</span><button class="dl-icon-btn" data-act="close">' + SVGS.close + '</button></div>' +
            '<div class="dl-modal-bd">' +
              all.map(function (item) {
                var badge = item.isBuiltin ? "内置范画" : ("共 " + (item.operations ? item.operations.length : 0) + " 笔");
                return '<div class="dl-gal-card" data-aid="' + escHtml(item.id) + '">' +
                  (item.thumbDataUrl
                    ? '<img class="dl-gal-thumb" src="' + escHtml(item.thumbDataUrl) + '">'
                    : '<div class="dl-gal-thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:#7C7060;">' + escHtml(item.title.slice(0, 4)) + '</div>') +
                  '<div style="flex:1;min-width:0;">' +
                    '<div style="font-size:13px;font-weight:700;">《' + escHtml(item.title) + '》</div>' +
                    '<div style="font-size:11px;color:#7C7060;margin-top:2px;">' + escHtml(item.author || "画师") + ' · ' + escHtml(badge) + '</div>' +
                    (item.inscription ? '<div style="font-size:11px;color:#5D5346;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(item.inscription) + '</div>' : '') +
                  '</div>' +
                  (!item.isBuiltin ? '<button class="dl-icon-btn" data-del="' + escHtml(item.id) + '" title="删除">' + SVGS.trash + '</button>' : '') +
                '</div>';
              }).join("") +
            '</div>' +
          '</div>';

        bg.addEventListener("click", function (ev) {
          if (ev.target === bg || ev.target.closest('[data-act="close"]')) { bg.remove(); return; }
          var delBtn = ev.target.closest("[data-del]");
          if (delBtn) {
            ev.stopPropagation();
            var delId = delBtn.getAttribute("data-del");
            deleteArtworkRecord(delId).then(function () {
              bg.remove();
              flashToast("已从画廊移除");
              openGalleryModal();
            });
            return;
          }
          var card = ev.target.closest("[data-aid]");
          if (card) {
            var aid = card.getAttribute("data-aid");
            var picked = all.find(function (x) { return String(x.id) === String(aid); });
            if (picked) {
              state.doc = {
                id: picked.id,
                title: picked.title,
                author: picked.author,
                authorId: picked.authorId || "",
                price: picked.price || 260,
                inscription: picked.inscription || "",
                dialogue: Array.isArray(picked.dialogue) ? picked.dialogue.slice() : [],
                paper: picked.paper || renderer.DEFAULT_PAPER,
                styleId: picked.styleId || "classic",
                operations: (picked.operations || []).slice(),
              };
              state.undoStack.length = 0;
              bg.remove();
              renderUI();
              startPlayback(0);
            }
          }
        });
        global.document.body.appendChild(bg);
      });
    }

    function openCreditsModal() {
      var bg = global.document.createElement("div");
      bg.className = "dl-modal-bg";
      bg.innerHTML =
        '<div class="dl-modal">' +
          '<div class="dl-modal-hd"><span>关于张飞画室与开源致谢</span><button class="dl-icon-btn" data-act="close">' + SVGS.close + '</button></div>' +
          '<div class="dl-modal-bd" style="font-size:12px;line-height:1.65;color:#4E453B;">' +
            '<div>燕人张翼德亲自主理的纯前端程序化自然笔触画室（水彩晕染、水粉厚涂、软芯铅笔、毛笔勾线与宣纸颗粒），无需任何生图 API 或外部服务器，可请张飞为传讯名士亲笔绘制灵魂小像，也支持手指共绘、提要求续画与逐笔回放。</div>' +
            '<div style="padding:10px;border-radius:10px;background:#F2EBD9;border:1px solid rgba(138,125,107,0.28);">' +
              '<strong>开源协议致谢（MIT License）</strong><br/>' +
              '核心自然笔触数学模型、水彩/水粉颜料场、纸纹平铺与紧凑 spine 协议改编自开源项目 <code>heychim/drawing-lab</code>（Copyright (c) 2026 Drawing Lab contributors，MIT License）。' +
            '</div>' +
          '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function renderUI() {
      var ch = getSelectedCharacter();
      var sealChar = state.doc.author === "张飞" ? "飞" : (state.doc.author || "飞").slice(0, 1);

      var tabContentHtml = "";
      if (state.activeTab === "ai") {
        var curStyle = getStylePreset(state.styleId);
        tabContentHtml =
          '<div class="dl-char-strip">' +
            (state.characters.length
              ? state.characters.map(function (c) {
                  var cid = String(c.id);
                  var av = state.avatars[cid] || "";
                  var active = cid === String(state.selectedCharId) ? " active" : "";
                  return '<button class="dl-char-pill' + active + '" data-pick-char="' + escHtml(cid) + '">' +
                    '<span class="dl-char-av">' + (av ? '<img src="' + escHtml(av) + '" style="width:100%;height:100%;object-fit:cover;">' : escHtml(String(c.name || "名").slice(0, 1))) + '</span>' +
                    '<span>' + escHtml(c.name) + '</span>' +
                  '</button>';
                }).join("")
              : '<div style="font-size:12px;color:#7C7060;">暂未检测到传讯名士，将由默认绣衣楼画师作画</div>') +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:5px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;color:#7C7060;">' +
              '<span>画风预设</span>' +
              '<span style="color:#A63A32;">' + escHtml(curStyle.hint) + '</span>' +
            '</div>' +
            '<div class="dl-chips">' +
              STYLE_PRESETS.map(function (st) {
                var isAct = st.id === state.styleId;
                return '<button class="dl-chip" data-style="' + escHtml(st.id) + '" style="' +
                  (isAct ? "background:#2C2824;color:#F6F1E6;border-color:#2C2824;font-weight:700;" : "") + '">' +
                  escHtml(st.name) +
                '</button>';
              }).join("") +
            '</div>' +
            (state.styleId === "custom"
              ? '<input class="dl-input" id="dl-custom-style-input" type="text" placeholder="描述你想要的画风（如：敦煌飞天岩彩、极简黑猫速写…）" value="' + escHtml(state.customStylePrompt) + '" />'
              : '') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:#7C7060;">' +
            '<span>精细度：</span>' +
            DETAIL_LEVELS.map(function (dl) {
              var isAct = dl.id === state.detailLevel;
              return '<button class="dl-chip" data-detail="' + escHtml(dl.id) + '" style="' +
                (isAct ? "background:#A63A32;color:#F6F1E6;border-color:#A63A32;font-weight:700;" : "") + '">' +
                escHtml(dl.name) +
              '</button>';
            }).join("") +
          '</div>' +
          '<input class="dl-input" id="dl-topic-input" type="text" placeholder="向张飞提具体作画/续画要求（如：把TA画得更傲娇、手里添一柄折扇…）" value="' + escHtml(state.topicInput) + '" />' +
          '<div class="dl-chips">' +
            PROMPT_CHIPS.map(function (chip) {
              return '<button class="dl-chip" data-chip="' + escHtml(chip) + '">' + escHtml(chip) + '</button>';
            }).join("") +
          '</div>' +
          '<div class="dl-btn-row">' +
            '<button class="dl-btn-primary" data-act="ai-new">' + SVGS.spark + '<span>请张飞落笔新画</span></button>' +
            '<button class="dl-btn-secondary" data-act="ai-continue">' + SVGS.plus + '<span>请张飞续画 / 润色</span></button>' +
          '</div>';
      } else if (state.activeTab === "brush") {
        var tools = [
          { id: "ink_brush", name: "墨笔", icon: SVGS.ink },
          { id: "soft_pencil", name: "铅笔", icon: SVGS.pencil },
          { id: "wash_fill", name: "水彩", icon: SVGS.wash },
          { id: "gouache_fill", name: "水粉", icon: SVGS.gouache },
          { id: "eraser", name: "擦除", icon: SVGS.eraser },
        ];
        tabContentHtml =
          '<div class="dl-tool-row">' +
            tools.map(function (t) {
              return '<button class="dl-tool-btn' + (state.brushTool === t.id ? " active" : "") + '" data-tool="' + t.id + '">' + t.icon + '<span>' + t.name + '</span></button>';
            }).join("") +
          '</div>' +
          '<div class="dl-palette">' +
            TRADITIONAL_PALETTE.map(function (p) {
              return '<button class="dl-swatch' + (state.brushColor.toUpperCase() === p.hex ? " active" : "") + '" data-color="' + p.hex + '" title="' + escHtml(p.name) + '" style="background:' + p.hex + ';"></button>';
            }).join("") +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:10px;font-size:12px;color:#5D5346;">' +
            '<span>笔号 ' + state.brushSize + '</span>' +
            '<input class="dl-range" type="range" min="2" max="42" value="' + state.brushSize + '" id="dl-size-range" />' +
            '<button class="dl-icon-btn" data-act="undo" title="撤销">' + SVGS.undo + '</button>' +
            '<button class="dl-icon-btn" data-act="redo" title="重做">' + SVGS.redo + '</button>' +
            '<button class="dl-icon-btn" data-act="clear" title="清空画布">' + SVGS.trash + '</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;font-size:11px;color:#7C7060;">' +
            '<span>宣纸底色：</span>' +
            PAPER_PRESETS.map(function (pp) {
              return '<button class="dl-chip" data-paper="' + pp.hex + '" style="' + (state.doc.paper === pp.hex ? "border-color:#A63A32;font-weight:700;" : "") + '">' + pp.name + '</button>';
            }).join("") +
          '</div>';
      } else {
        tabContentHtml =
          '<div class="dl-btn-row">' +
            '<button class="dl-btn-secondary" data-act="save">' + SVGS.save + '<span>存入画廊</span></button>' +
            '<button class="dl-btn-secondary" data-act="backpack">' + SVGS.bag + '<span>收入背包</span></button>' +
          '</div>' +
          '<div class="dl-btn-row">' +
            '<button class="dl-btn-secondary" data-act="export">' + SVGS.download + '<span>导出装裱PNG</span></button>' +
            '<button class="dl-btn-primary" data-act="forward">' + SVGS.send + '<span>转发至传讯</span></button>' +
          '</div>' +
          '<div style="font-size:11px;color:#7C7060;line-height:1.5;">提示：画作可带图收入「设置 → 隐私与安全 → 我的背包」，或转发至传讯（支持主线/支线）与名士共赏。</div>';
      }

      rootEl.innerHTML =
        '<div class="dl-header">' +
          '<button class="dl-hbtn" data-act="back">' + SVGS.back + '<span>返回</span></button>' +
          '<div class="dl-title-wrap"><div class="dl-title">张飞画室</div><div class="dl-subtitle">燕人张翼德亲笔 · 灵魂水墨画室</div></div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button class="dl-hbtn" data-act="gallery">' + SVGS.gallery + '<span>画廊</span></button>' +
            '<button class="dl-icon-btn" data-act="credits" title="致谢">' + SVGS.info + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="dl-main">' +
          '<div class="dl-stage-card">' +
            '<div class="dl-canvas-box">' +
              '<canvas class="dl-canvas" id="dl-canvas" width="' + renderer.CANVAS_WIDTH + '" height="' + renderer.CANVAS_HEIGHT + '"></canvas>' +
              '<div class="dl-busy-overlay' + (state.busy ? " active" : "") + '" id="dl-busy">' +
                '<div class="dl-spinner"></div>' +
                '<div id="dl-busy-text" style="font-size:12px;font-weight:600;color:#473E34;">' + escHtml(state.busyText) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="dl-replay-bar">' +
              '<button class="dl-icon-btn" id="dl-play-btn" data-act="toggle-play" title="播放/暂停">' + (state.playing ? SVGS.pause : SVGS.play) + '</button>' +
              '<button class="dl-icon-btn" data-act="replay-start" title="从头逐笔回放">' + SVGS.replay + '</button>' +
              '<input class="dl-range" id="dl-progress-range" type="range" min="0" max="1000" value="' + Math.round(state.playProgress * 1000) + '" />' +
              '<button class="dl-speed-btn" data-act="cycle-speed">' + state.playSpeed + 'x</button>' +
              '<span id="dl-stroke-counter" style="font-size:11px;color:#6E6254;min-width:52px;text-align:right;">0/0 笔</span>' +
            '</div>' +
            '<div class="dl-meta-bar">' +
              '<div style="flex:1;min-width:0;">' +
                '<div class="dl-meta-head">' +
                  '<span class="dl-meta-title">《' + escHtml(state.doc.title || "墨宝") + '》 · ' + escHtml(state.doc.author || "张飞") + '</span>' +
                  (state.doc.price ? '<span class="dl-price-tag">润格 ' + escHtml(state.doc.price) + ' 金</span>' : '') +
                '</div>' +
                (Array.isArray(state.doc.dialogue) && state.doc.dialogue.length
                  ? '<div class="dl-dlg-list">' +
                      state.doc.dialogue.map(function (d) {
                        var isZf = String(d.speaker || "").indexOf("张飞") !== -1;
                        return '<div class="dl-dlg-row">' +
                          '<span class="dl-dlg-spk' + (isZf ? " zf" : "") + '">' + escHtml(d.speaker) + '</span>' +
                          '<span>' + escHtml(d.text) + '</span>' +
                        '</div>';
                      }).join("") +
                    '</div>'
                  : '<div class="dl-meta-ins">' + escHtml(state.doc.inscription || "轻触画布可自由作画，或选一位传讯名士请张飞亲笔画像。") + '</div>') +
              '</div>' +
              '<div class="dl-seal">' + escHtml(sealChar) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="dl-tabs">' +
            '<button class="dl-tab' + (state.activeTab === "ai" ? " active" : "") + '" data-tab="ai">' + SVGS.spark + '<span>名士请画</span></button>' +
            '<button class="dl-tab' + (state.activeTab === "brush" ? " active" : "") + '" data-tab="brush">' + SVGS.ink + '<span>手绘笔刷</span></button>' +
            '<button class="dl-tab' + (state.activeTab === "export" ? " active" : "") + '" data-tab="export">' + SVGS.send + '<span>保存与传讯</span></button>' +
          '</div>' +
          '<div class="dl-panel">' + tabContentHtml + '</div>' +
        '</div>';

      canvasEl = rootEl.querySelector("#dl-canvas");
      ctx = canvasEl ? canvasEl.getContext("2d") : null;
      progressRangeEl = rootEl.querySelector("#dl-progress-range");
      strokeCounterEl = rootEl.querySelector("#dl-stroke-counter");
      playBtnEl = rootEl.querySelector("#dl-play-btn");
      busyEl = rootEl.querySelector("#dl-busy");
      busyTextEl = rootEl.querySelector("#dl-busy-text");

      bindCanvasPointerEvents();

      if (progressRangeEl) {
        progressRangeEl.addEventListener("input", function () {
          stopPlayback();
          state.playProgress = Number(progressRangeEl.value) / 1000;
          drawCurrentFrame();
        });
      }

      var topicEl = rootEl.querySelector("#dl-topic-input");
      if (topicEl) {
        topicEl.addEventListener("input", function () { state.topicInput = topicEl.value; });
      }
      var customStyleEl = rootEl.querySelector("#dl-custom-style-input");
      if (customStyleEl) {
        customStyleEl.addEventListener("input", function () {
          state.customStylePrompt = customStyleEl.value;
          try { if (global.localStorage) global.localStorage.setItem(CUSTOM_STYLE_KEY, state.customStylePrompt); } catch (_) {}
        });
      }
      var sizeEl = rootEl.querySelector("#dl-size-range");
      if (sizeEl) {
        sizeEl.addEventListener("input", function () {
          state.brushSize = Number(sizeEl.value);
          var lbl = sizeEl.previousElementSibling;
          if (lbl) lbl.textContent = "笔号 " + state.brushSize;
        });
      }

      drawCurrentFrame();
    }

    rootEl.addEventListener("click", function (ev) {
      var tabBtn = ev.target.closest("[data-tab]");
      if (tabBtn) {
        state.activeTab = tabBtn.getAttribute("data-tab");
        renderUI();
        return;
      }
      var pickChar = ev.target.closest("[data-pick-char]");
      if (pickChar) {
        state.selectedCharId = pickChar.getAttribute("data-pick-char");
        renderUI();
        return;
      }
      var styleBtn = ev.target.closest("[data-style]");
      if (styleBtn) {
        state.styleId = styleBtn.getAttribute("data-style");
        renderUI();
        return;
      }
      var detailBtn = ev.target.closest("[data-detail]");
      if (detailBtn) {
        state.detailLevel = detailBtn.getAttribute("data-detail");
        renderUI();
        return;
      }
      var chip = ev.target.closest("[data-chip]");
      if (chip) {
        state.topicInput = chip.getAttribute("data-chip");
        var inp = rootEl.querySelector("#dl-topic-input");
        if (inp) inp.value = state.topicInput;
        return;
      }
      var toolBtn = ev.target.closest("[data-tool]");
      if (toolBtn) {
        state.brushTool = toolBtn.getAttribute("data-tool");
        renderUI();
        return;
      }
      var swatch = ev.target.closest("[data-color]");
      if (swatch) {
        state.brushColor = swatch.getAttribute("data-color");
        renderUI();
        return;
      }
      var paperBtn = ev.target.closest("[data-paper]");
      if (paperBtn) {
        state.doc.paper = paperBtn.getAttribute("data-paper");
        renderUI();
        return;
      }
      var actBtn = ev.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");

      if (act === "back") {
        stopPlayback();
        rootEl.remove();
        onClose();
      } else if (act === "gallery") {
        openGalleryModal();
      } else if (act === "credits") {
        openCreditsModal();
      } else if (act === "toggle-play") {
        if (state.playing) stopPlayback();
        else startPlayback();
      } else if (act === "replay-start") {
        startPlayback(0);
      } else if (act === "cycle-speed") {
        state.playSpeed = state.playSpeed === 1 ? 2 : state.playSpeed === 2 ? 0.5 : 1;
        actBtn.textContent = state.playSpeed + "x";
      } else if (act === "ai-new") {
        handleAIPaint(false);
      } else if (act === "ai-continue") {
        handleAIPaint(true);
      } else if (act === "undo") {
        if (state.doc.operations.length) {
          stopPlayback();
          state.undoStack.push(state.doc.operations.pop());
          state.playProgress = 1;
          drawCurrentFrame();
        }
      } else if (act === "redo") {
        if (state.undoStack.length) {
          stopPlayback();
          state.doc.operations.push(state.undoStack.pop());
          state.playProgress = 1;
          drawCurrentFrame();
        }
      } else if (act === "clear") {
        stopPlayback();
        state.doc = {
          id: "art_" + Date.now(),
          title: "宣纸新稿",
          author: "自绘",
          inscription: "",
          paper: state.doc.paper,
          operations: [],
        };
        state.undoStack.length = 0;
        state.playProgress = 1;
        renderUI();
      } else if (act === "save") {
        handleSaveToGallery();
      } else if (act === "backpack") {
        handleDepositToBackpack();
      } else if (act === "export") {
        handleExportPng();
      } else if (act === "forward") {
        openForwardModal();
      }
    });

    // Load characters asynchronously from chatCharacterStore / __T8_LIVE_CHATS / t8_chat_list, then resolve avatars
    loadSingleCharactersAsync().then(function (chars) {
      if (chars.length) {
        state.characters = chars;
        if (!state.selectedCharId) state.selectedCharId = String(chars[0].id);
      }
      return Promise.all(state.characters.map(function (c) {
        return resolveCharacterAvatar(c).then(function (url) {
          if (url) state.avatars[String(c.id)] = url;
        });
      }));
    }).then(function () {
      renderUI();
    });

    renderUI();
    // Auto-play the initial showcase artwork gently on open!
    setTimeout(function () { startPlayback(0); }, 250);

    return {
      unmount: function () {
        stopPlayback();
        if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      },
    };
  }

  function DrawingLabApp(props) {
    var R = global.React;
    if (!R || typeof R.createElement !== "function") return null;
    var ref = R.useRef(null);
    var onClose = props && typeof props.onClose === "function" ? props.onClose : function () {};
    R.useEffect(function () {
      if (!ref.current) return undefined;
      var handle = mount(ref.current, { onClose: onClose });
      return function () {
        if (handle && typeof handle.unmount === "function") handle.unmount();
      };
    }, []);
    return R.createElement("div", { ref: ref });
  }

  return {
    mount: mount,
    DrawingLabApp: DrawingLabApp,
    listSavedArtworks: listSavedArtworks,
    saveArtworkRecord: saveArtworkRecord,
    deleteArtworkRecord: deleteArtworkRecord,
    buildDrawingPrompt: buildDrawingPrompt,
  };
});

