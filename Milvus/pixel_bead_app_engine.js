/**
 * Milvus/pixel_bead_app_engine.js
 * 「像素拼豆工坊 · MARD 221 拼豆图纸 + AI像素画 + 照片/头像转图纸」独立模块化 UI 引擎
 *
 * 严格遵循：
 * - 独立模块化引擎 + 轻量埋点接入（零膨胀 app.min.js）
 * - 全程 0 Emoji（手绘极简矢量 SVG）
 * - 独立 IndexedDB（milvus_pixel_bead_idb）
 * - han-avatar-delivery & han-chat-card-forward 规范
 * - MIT License 致谢（adapted from HHpetra/PixelDraw）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.PixelBeadAppEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_pixel_bead_idb";
  var DB_VERSION = 1;
  var STORE_NAME = "patterns";
  var STYLE_ID = "milvus-pixel-bead-styles";
  var TOAST_ID = "milvus-pixel-bead-toast";

  var BOARD_SIZES = [
    { size: 16, label: "16×16" },
    { size: 24, label: "24×24" },
    { size: 29, label: "29×29 小板" },
    { size: 36, label: "36×36" },
    { size: 52, label: "52×52 大板" },
  ];

  var COLOR_LIMITS = [
    { val: 12, label: "12色(好拼)" },
    { val: 16, label: "16色" },
    { val: 24, label: "24色" },
    { val: 0, label: "不限色数" },
  ];

  var PROMPT_CHIPS = [
    "广陵小橘子",
    "草莓奶油大福",
    "Q版招财猫",
    "绣衣楼红梅令牌",
    "青瓷茶杯与点心",
    "月下小兔子",
  ];

  var SVGS = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    gallery: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><circle cx="12" cy="8" r="0.6" fill="currentColor"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>',
    photo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4L8 20H4v-4z"/></svg>',
    eraser: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7l-4-4a2 2 0 0 1 0-2.8l9.2-9.2a2 2 0 0 1 2.8 0l6 6a2 2 0 0 1 0 2.8L14 20"/></svg>',
    fill: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 11l-8-8-8.5 8.5a2.1 2.1 0 0 0 0 3l5 5a2.1 2.1 0 0 0 3 0L19 11z"/><path d="M20 15s2 2.2 2 3.5a2 2 0 1 1-4 0c0-1.3 2-3.5 2-3.5z"/></svg>',
    picker: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 5l-3-3-4 4 3 3z"/><path d="M14 7L5 16v3h3l9-9"/></svg>',
    mirror: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3v18"/><path d="M8 7l-4 5 4 5"/><path d="M16 7l4 5-4 5"/></svg>',
    outline: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3 2"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>',
    redo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14l5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>',
    save: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/></svg>',
    bag: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1.2 12H4.8L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  function getPalette() {
    return global.PixelBeadPalette || (typeof require === "function" ? require("./pixel_bead_palette.js") : null);
  }

  function getRenderer() {
    return global.PixelBeadRenderer || (typeof require === "function" ? require("./pixel_bead_renderer.js") : null);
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
        "z-index:100365;background:rgba(44,40,36,0.95);color:#F7F3EB;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.25);border:1px solid rgba(203,191,169,0.5);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.25s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2300);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
    } catch (_) {}
  }

  // ==================== 1. IndexedDB Pattern Library ====================

  function openPatternDB() {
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

  function listSavedPatterns() {
    return openPatternDB().then(function (db) {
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

  function savePatternRecord(rec) {
    return openPatternDB().then(function (db) {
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

  function deletePatternRecord(id) {
    return openPatternDB().then(function (db) {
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

  // ==================== 2. han-avatar-delivery & 6-Dim Context ====================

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
      if (Array.isArray(global.__T8_LIVE_CHATS)) pushArr(global.__T8_LIVE_CHATS);
      if (global.localStorage) pushArr(safeJsonParse(global.localStorage.getItem("t8_chat_list"), []));
      return list;
    });
  }

  function resolveCharacterAvatar(charObj) {
    return new Promise(function (resolve) {
      if (!charObj) return resolve("");
      var name = String(charObj.name || charObj.nickname || "").trim();
      var xiuyiMap = {};
      try {
        if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
      } catch (_) {}
      var direct = charObj.avatar || (charObj.profile && charObj.profile.avatar) || "";
      var store = global.avatarStore;
      if (store && typeof store.get === "function") {
        var keys = [];
        if (charObj.id !== undefined && charObj.id !== null) {
          keys.push(charObj.id);
          var sid = String(charObj.id);
          if (keys.indexOf(sid) === -1) keys.push(sid);
          if (/^\d+$/.test(sid)) {
            var nid = Number(sid);
            if (keys.indexOf(nid) === -1) keys.push(nid);
          }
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

  function buildCharProfileSummary(c) {
    if (!c) return "【设计师】像素拼豆工坊手作师。";
    var p = c.profile || c;
    return "【本次受邀设计名士】\n" + [
      "姓名：" + (c.name || p.name || "名士") + "（ID:" + c.id + "）",
      p.mbti ? ("MBTI：" + p.mbti) : "",
      p.zodiac || p.constellation ? ("星座：" + (p.zodiac || p.constellation)) : "",
      p.speakingStyle || p.languageStyle || p.tone ? ("语言风格：" + (p.speakingStyle || p.languageStyle || p.tone)) : "",
      p.personality || p.traits ? ("性格特点：" + (p.personality || p.traits)) : "",
      p.background || p.bio || p.desc ? ("个人背景：" + String(p.background || p.bio || p.desc).slice(0, 260)) : "",
    ].filter(Boolean).join("\n");
  }

  function getUserPersonaAndWorldbook() {
    var out = [];
    try {
      if (global.localStorage) {
        var personas = safeJsonParse(global.localStorage.getItem("user_personas"), []);
        var activeId = global.localStorage.getItem("active_persona_id") || "";
        var chosen = Array.isArray(personas) ? (personas.find(function (x) { return String(x.id) === String(activeId); }) || personas[0]) : null;
        if (chosen) out.push("【用户身份】" + (chosen.name || "广陵王") + (chosen.description ? ("：" + String(chosen.description).slice(0, 180)) : ""));
        var wbs = safeJsonParse(global.localStorage.getItem("world_books"), []) || [];
        var wbLines = [];
        for (var i = 0; i < wbs.length && wbLines.length < 4; i++) {
          if (wbs[i] && wbs[i].enabled !== false && (wbs[i].content || wbs[i].text)) {
            wbLines.push("- " + (wbs[i].title || "条目") + "：" + String(wbs[i].content || wbs[i].text).slice(0, 120));
          }
        }
        if (wbLines.length) out.push("【开启的世界书】\n" + wbLines.join("\n"));
      }
    } catch (_) {}
    return out.join("\n");
  }

  function buildPixelPrompt(opts) {
    var size = opts.size || 29;
    var topic = String(opts.topic || "").trim() || "精致可爱的拼豆小挂件";
    var isContinue = !!opts.isContinue;
    var isVisionRefine = !!opts.isVisionRefine;
    var charSummary = buildCharProfileSummary(opts.character);
    var extraCtx = getUserPersonaAndWorldbook();

    var useGridRule = size <= 36
      ? ("- **强烈优先使用 `grid` 逐格字符点阵矩阵**（类似写 ASCII 像素画）：在一个 `{\"type\":\"grid\",\"x\":0,\"y\":0,\"legend\":{...},\"rows\":[...]}` 里直接逐行排布完整画面，`.` 代表透明空格，单个大写字母代表一个 MARD 色号。每行严格等于 " + size + " 个字符，共 " + size + " 行！这样你在写每一行时就能肉眼对齐上下左右轮廓、锯齿与明暗，彻底告别粗糙几何拼贴！")
      : ("- 画布较大（" + size + "×" + size + "），建议先用 `rounded_rect` / `ellipse` / `polygon` / `symmetry` 铺大色块，再用局部 `grid` 字符点阵精雕五官、花纹与高光，最后可配 `outline`。");

    var sys =
      "你正在「像素拼豆工坊」中担任专业像素画师，为委托人设计媲美专业拼豆展品级的 MARD 221 像素画与图纸。\n" +
      charSummary + "\n" +
      (extraCtx ? (extraCtx + "\n") : "") +
      "\n【专业像素画高级技法（决定成画精致度，必须遵守）】\n" +
      "1. **拒绝死黑描边（Hue-Shifted Outline）**：暖色系食物/萌宠/古风物件请用**深巧克力红棕（如 G14/G15/F8）**描边；冷色系/蓝白/科幻请用**深藏青蓝（如 C15/C16/H6）**描边，视觉柔和高级十倍。\n" +
      "2. **三阶立体明暗**：每个主体色块都必须有「亮部高光 → 主色 → 暗部阴影」至少 2~3 阶过渡（例如红色用 F4→F5→F8，奶油白用 H2→A1→G1，绿色用 B13→B7→B8，木棕用 G5→G8→G13），并点缀 1~3 颗纯白 `H2` 高光豆。\n" +
      "3. **克制色数与干净轮廓**：总色数控制在 8~15 色（全为 MARD 221 色号），主体居中占画布 75%~85%，外轮廓圆润饱满无杂色单豆。\n" +
      "\n【输出协议（严格遵守）】\n" +
      "1. 画布尺寸：" + size + "×" + size + "（x,y ∈ [0," + (size - 1) + "]，左上角 0,0）。\n" +
      "2. 仅输出一个纯 JSON 对象，不要 Markdown 代码块，不要多余解释：\n" +
      '{"title":"作品名(2~6字)","note":"名士以自身人设口吻写的一两句设计点评","width":' + size + ',"height":' + size + ',"ops":[...]}\n' +
      "3. 绘制方式：\n" +
      useGridRule + "\n" +
      "   - 也支持 `pixels`（\"x y CODE ...\"）、`rect`、`rounded_rect`、`circle`、`ellipse`、`polygon`、`line`、`symmetry`、`replace_color`、`outline`、`erase`。";

    var usr;
    if (isVisionRefine) {
      usr = "【睁眼自检精修】附上的图片就是你刚才画出的 " + size + "×" + size + " 像素画实际成品。请你仔细盯着图片挑毛病：检查外轮廓是否缺角或不对称、明暗过渡是否生硬、高光和五官是否够灵动、描边颜色是否够柔和。请输出精准的局部修正 ops（优先用 `pixels`、局部 `grid` 或 `replace_color`）把这幅画修到展品级精致，并更新一句名士点评 note。" + (opts.topic ? (" 委托人额外要求：" + opts.topic) : "");
    } else if (isContinue) {
      usr = "【微调续改】当前画布为 " + size + "×" + size + "，委托人修改要求：" + topic + "。请仅输出需要叠加修改的精准 ops 与更新后的名士点评 note。";
    } else {
      usr = "【设计命题】请按专业像素画规范（彩色柔和描边 + 三阶明暗 + " + (size <= 36 ? "逐格 grid 字符矩阵" : "几何+局部grid") + "），设计一幅 " + size + "×" + size + " 的「" + topic + "」拼豆像素画，并附上名士口吻的 note。";
    }

    return { systemPrompt: sys, userPrompt: usr };
  }

  function callLLMForPixel(promptObj, visionImageDataUrl) {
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
        reject(new Error((err && err.message) || String(err || "AI 设计失败")));
      }
      var userMsg = visionImageDataUrl
        ? {
            role: "user",
            content: [
              { type: "text", text: promptObj.userPrompt },
              { type: "image_url", image_url: { url: visionImageDataUrl } },
            ],
          }
        : { role: "user", content: promptObj.userPrompt };

      try {
        var ret = global.sendToLLM(
          [
            { role: "system", content: promptObj.systemPrompt },
            userMsg,
          ],
          { temperature: 0.62, max_tokens: 6144 },
          ok,
          fail
        );
        if (ret && typeof ret.then === "function") {
          ret.then(function (v) { if (v) ok(v); }).catch(fail);
        }
      } catch (e) { fail(e); }
    });
  }

  // ==================== 3. Photo / Avatar -> MARD 221 Converter ====================

  function convertImageUrlToMardGrid(imgUrl, size, maxColors) {
    var pal = getPalette();
    return new Promise(function (resolve, reject) {
      if (!global.document || !imgUrl) return reject(new Error("无效的图片来源"));
      var img = new global.Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          var c = global.document.createElement("canvas");
          c.width = size;
          c.height = size;
          var ctx = c.getContext("2d");
          // Center square crop
          var side = Math.min(img.width, img.height);
          var sx = Math.floor((img.width - side) / 2);
          var sy = Math.floor((img.height - side) / 2);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          var imgData = ctx.getImageData(0, 0, size, size);
          var cells = pal.quantizeRgbaToMardGrid(imgData.data, size, size, { maxColors: maxColors });
          resolve({ width: size, height: size, cells: cells });
        } catch (err) {
          reject(new Error("图片读取受跨域限制，建议上传本地相册图片或使用内置头像"));
        }
      };
      img.onerror = function () { reject(new Error("图片加载失败")); };
      img.src = imgUrl;
    });
  }

  // ==================== 4. Styles ====================

  function ensureStyles() {
    if (!global.document || global.document.getElementById(STYLE_ID)) return;
    var style = global.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".pb-root{position:fixed;inset:0;z-index:9992;background:#EFEAE0;color:#2C2824;display:flex;flex-direction:column;font-family:'Noto Serif SC','Songti SC',sans-serif;overflow:hidden;user-select:none;-webkit-user-select:none;}",
      ".pb-hd{display:flex;align-items:center;justify-content:space-between;padding:max(10px,env(safe-area-inset-top)) 12px 10px;background:rgba(250,247,240,0.94);border-bottom:1px solid rgba(138,125,107,0.22);backdrop-filter:blur(10px);flex-shrink:0;}",
      ".pb-hbtn{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(138,125,107,0.28);background:#FFFDF9;color:#2C2824;border-radius:999px;padding:6px 11px;font-size:12px;cursor:pointer;font-family:inherit;}",
      ".pb-main{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:10px 12px 18px;display:flex;flex-direction:column;gap:10px;max-width:760px;width:100%;margin:0 auto;box-sizing:border-box;}",
      ".pb-card{background:#FAF7F0;border:1px solid rgba(138,125,107,0.28);border-radius:14px;padding:10px;box-shadow:0 6px 20px rgba(44,40,36,0.07);}",
      ".pb-view-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap;}",
      ".pb-seg{display:inline-flex;background:#EAE3D4;padding:3px;border-radius:9px;gap:3px;}",
      ".pb-seg-btn{border:none;background:transparent;color:#6E6254;font-size:11px;font-weight:600;padding:5px 10px;border-radius:7px;cursor:pointer;font-family:inherit;}",
      ".pb-seg-btn.active{background:#2C2824;color:#FAF7F0;}",
      ".pb-stage-wrap{position:relative;width:100%;max-height:54vh;overflow:auto;display:flex;justify-content:center;align-items:flex-start;border-radius:10px;border:1px solid rgba(138,125,107,0.24);background:#F4EFE4;}",
      ".pb-canvas{display:block;image-rendering:pixelated;touch-action:none;cursor:crosshair;max-width:100%;height:auto;}",
      ".pb-pattern-canvas{display:block;max-width:100%;height:auto;}",
      ".pb-busy{position:absolute;inset:0;background:rgba(250,247,240,0.82);backdrop-filter:blur(4px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;z-index:5;}",
      ".pb-busy.active{display:flex;}",
      ".pb-spin{width:26px;height:26px;border:2.5px solid rgba(78,106,92,0.24);border-top-color:#4E6A5C;border-radius:50%;animation:pbSpin 0.9s linear infinite;}",
      "@keyframes pbSpin{to{transform:rotate(360deg);}}",
      ".pb-stats-strip{display:flex;gap:5px;overflow-x:auto;padding:6px 0 2px;-webkit-overflow-scrolling:touch;}",
      ".pb-bead-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:7px;background:#F3ECE0;border:1px solid rgba(138,125,107,0.26);font-size:11px;flex-shrink:0;}",
      ".pb-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;background:#E5DEC9;padding:4px;border-radius:12px;}",
      ".pb-tab{border:none;background:transparent;color:#6E6254;font-size:11px;font-weight:600;padding:7px 4px;border-radius:9px;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:4px;}",
      ".pb-tab.active{background:#FAF7F0;color:#2C2824;box-shadow:0 2px 6px rgba(44,40,36,0.08);}",
      ".pb-char-strip{display:flex;gap:7px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;}",
      ".pb-char-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid rgba(138,125,107,0.3);background:#F3ECE0;color:#473E34;font-size:12px;cursor:pointer;flex-shrink:0;font-family:inherit;}",
      ".pb-char-pill.active{background:#2C2824;color:#FAF7F0;border-color:#2C2824;}",
      ".pb-av{width:22px;height:22px;border-radius:50%;overflow:hidden;background:#D7CBB6;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0;}",
      ".pb-input{width:100%;box-sizing:border-box;border:1px solid rgba(138,125,107,0.35);background:#FFFDF9;color:#2C2824;border-radius:10px;padding:9px 11px;font-size:13px;font-family:inherit;outline:none;}",
      ".pb-chips{display:flex;flex-wrap:wrap;gap:6px;}",
      ".pb-chip{border:1px solid rgba(138,125,107,0.28);background:#F2EBD9;color:#5A4F42;border-radius:999px;padding:4px 9px;font-size:11px;cursor:pointer;font-family:inherit;}",
      ".pb-chip.active{background:#2C2824;color:#FAF7F0;border-color:#2C2824;font-weight:700;}",
      ".pb-btn-row{display:flex;gap:8px;flex-wrap:wrap;}",
      ".pb-btn-pri{flex:1;min-width:128px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;background:#4E6A5C;color:#FAF7F0;border-radius:11px;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".pb-btn-sec{flex:1;min-width:128px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid rgba(44,40,36,0.28);background:#F3ECE0;color:#2C2824;border-radius:11px;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;}",
      ".pb-tool-row{display:flex;gap:5px;flex-wrap:wrap;}",
      ".pb-tbtn{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:6px 9px;border-radius:9px;border:1px solid rgba(138,125,107,0.3);background:#F3ECE0;color:#3D362E;font-size:11px;cursor:pointer;font-family:inherit;}",
      ".pb-tbtn.active{background:#2C2824;color:#FAF7F0;border-color:#2C2824;}",
      ".pb-swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:5px;max-height:142px;overflow-y:auto;padding:2px;}",
      ".pb-swatch{height:28px;border-radius:7px;border:2px solid transparent;cursor:pointer;font-size:9px;font-weight:700;font-family:ui-monospace,monospace;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,0.14);}",
      ".pb-swatch.active{border-color:#A63A32;transform:scale(1.06);}",
      ".pb-modal-bg{position:fixed;inset:0;z-index:100310;background:rgba(28,24,20,0.56);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:14px;}",
      ".pb-modal{background:#FAF7F0;color:#2C2824;border:1px solid rgba(138,125,107,0.36);border-radius:16px;width:100%;max-width:440px;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.28);}",
    ].join("\n");
    global.document.head.appendChild(style);
  }

  // ==================== 5. Main Mount ====================

  function mount(container, options) {
    var pal = getPalette();
    var renderer = getRenderer();
    if (!pal || !renderer || !container) return { unmount: function () {} };
    ensureStyles();

    var opts = options || {};
    var onClose = typeof opts.onClose === "function" ? opts.onClose : function () {};
    var builtins = renderer.getBuiltinArtworks();
    var first = builtins[0];

    var state = {
      doc: {
        id: first.id,
        title: first.title,
        author: first.author,
        note: first.note,
        grid: renderer.cloneGrid(first.grid),
      },
      undoStack: [],
      redoStack: [],
      viewMode: "pixel", // "pixel" | "pattern"
      showGridLines: true,
      activeTab: "ai", // "ai" | "photo" | "edit" | "export"
      // Manual editor
      tool: "pen", // "pen" | "eraser" | "fill" | "picker"
      symmetry: false,
      selectedCode: "F5",
      selectedSeries: "F",
      // AI & Photo settings
      targetSize: 29,
      maxColors: 16,
      topicInput: "",
      characters: [],
      avatars: {},
      selectedCharId: "",
      busy: false,
      busyText: "",
      isPointerDown: false,
    };

    var rootEl = global.document.createElement("div");
    rootEl.className = "pb-root";
    container.innerHTML = "";
    container.appendChild(rootEl);

    function getSelectedCharacter() {
      for (var i = 0; i < state.characters.length; i++) {
        if (String(state.characters[i].id) === String(state.selectedCharId)) return state.characters[i];
      }
      return state.characters[0] || null;
    }

    function pushUndoSnapshot() {
      state.undoStack.push(renderer.cloneGrid(state.doc.grid));
      if (state.undoStack.length > 35) state.undoStack.shift();
      state.redoStack.length = 0;
    }

    function renderCanvasOnly() {
      var canvasEl = rootEl.querySelector("#pb-canvas");
      if (!canvasEl) return;
      if (state.viewMode === "pattern") {
        canvasEl.className = "pb-pattern-canvas";
        renderer.renderPatternSheetToCanvas(canvasEl, state.doc.grid, {
          title: state.doc.title,
          author: state.doc.author,
        });
      } else {
        canvasEl.className = "pb-canvas";
        renderer.renderPixelArtToCanvas(canvasEl, state.doc.grid, {
          showGridLines: state.showGridLines,
          showChecker: true,
        });
      }
    }

    function capturePixelArtPng(withBg) {
      var c = global.document.createElement("canvas");
      var scale = Math.max(12, Math.floor(720 / Math.max(state.doc.grid.width, state.doc.grid.height)));
      renderer.renderPixelArtToCanvas(c, state.doc.grid, {
        cellPx: scale,
        showGridLines: false,
        showChecker: false,
        bgFill: withBg ? "#FAF7F0" : null,
      });
      return c.toDataURL("image/png");
    }

    function capturePatternPng() {
      var c = global.document.createElement("canvas");
      renderer.renderPatternSheetToCanvas(c, state.doc.grid, {
        title: state.doc.title,
        author: state.doc.author,
      });
      return c.toDataURL("image/png");
    }

    function applyCellToolAtEvent(ev, canvasEl, isFirstClick) {
      if (state.viewMode !== "pixel" || state.busy) return;
      var rect = canvasEl.getBoundingClientRect();
      var gx = Math.floor(((ev.clientX - rect.left) / Math.max(1, rect.width)) * state.doc.grid.width);
      var gy = Math.floor(((ev.clientY - rect.top) / Math.max(1, rect.height)) * state.doc.grid.height);
      if (gx < 0 || gx >= state.doc.grid.width || gy < 0 || gy >= state.doc.grid.height) return;

      if (state.tool === "picker") {
        var picked = renderer.getCell(state.doc.grid, gx, gy);
        if (picked) {
          state.selectedCode = picked;
          state.selectedSeries = picked.charAt(0);
          state.tool = "pen";
          var info = pal.BY_CODE[picked];
          flashToast("已吸取 " + picked + (info ? (" " + info.name) : ""));
          renderUI();
        }
        return;
      }

      if (isFirstClick) pushUndoSnapshot();

      if (state.tool === "fill") {
        renderer.floodFill(state.doc.grid, gx, gy, state.selectedCode);
        renderUI();
        return;
      }

      var code = state.tool === "eraser" ? null : state.selectedCode;
      renderer.setCell(state.doc.grid, gx, gy, code, state.symmetry ? "x" : null);
      renderCanvasOnly();
    }

    function bindCanvasEvents() {
      var canvasEl = rootEl.querySelector("#pb-canvas");
      if (!canvasEl) return;
      canvasEl.addEventListener("pointerdown", function (ev) {
        if (state.viewMode !== "pixel") return;
        state.isPointerDown = true;
        try { canvasEl.setPointerCapture(ev.pointerId); } catch (_) {}
        applyCellToolAtEvent(ev, canvasEl, true);
      });
      canvasEl.addEventListener("pointermove", function (ev) {
        if (!state.isPointerDown || state.tool === "fill" || state.tool === "picker") return;
        applyCellToolAtEvent(ev, canvasEl, false);
      });
      function up(ev) {
        if (!state.isPointerDown) return;
        state.isPointerDown = false;
        try { canvasEl.releasePointerCapture(ev.pointerId); } catch (_) {}
        renderUI();
      }
      canvasEl.addEventListener("pointerup", up);
      canvasEl.addEventListener("pointercancel", up);
    }

    function setBusy(flag, text) {
      state.busy = !!flag;
      state.busyText = text || "";
      var el = rootEl.querySelector("#pb-busy");
      var txt = rootEl.querySelector("#pb-busy-text");
      if (el) el.classList.toggle("active", state.busy);
      if (txt) txt.textContent = state.busyText;
    }

    function handleAIDesign(mode) {
      if (state.busy) return;
      var isContinue = mode === "edit";
      var isVision = mode === "vision";
      var ch = getSelectedCharacter();
      var name = ch ? (ch.name || "名士") : "工坊手作师";
      var size = (isContinue || isVision) ? state.doc.grid.width : state.targetSize;
      setBusy(
        true,
        isVision
          ? (name + "正在看着成品图睁眼自检精修…")
          : isContinue
            ? (name + "正在为你微调拼豆像素…")
            : (name + "正在用逐格字符矩阵精绘 MARD 221 像素画…")
      );

      var promptObj = buildPixelPrompt({
        character: ch,
        size: size,
        topic: state.topicInput,
        isContinue: isContinue,
        isVisionRefine: isVision,
      });

      var visionUrl = isVision ? capturePixelArtPng(true) : null;

      callLLMForPixel(promptObj, visionUrl).then(function (raw) {
        var parsed = renderer.parsePixelLLMResponse(raw, size);
        if (!parsed.ok) throw new Error("像素指令解析失败（" + parsed.error + "），请重试");
        pushUndoSnapshot();
        if (isContinue || isVision) {
          renderer.applyOps(state.doc.grid, parsed.ops);
          if (parsed.note) state.doc.note = parsed.note;
          state.doc.author = name;
        } else {
          var nextGrid = renderer.createGrid(parsed.width, parsed.height, null);
          renderer.applyOps(nextGrid, parsed.ops);
          state.doc = {
            id: "pb_" + Date.now(),
            title: parsed.title,
            author: name,
            note: parsed.note,
            grid: nextGrid,
          };
        }
        setBusy(false, "");
        renderUI();
        var st = renderer.computeStats(state.doc.grid);
        flashToast(name + (isVision ? "睁眼精修完成" : "设计完成") + "（" + st.colorCount + " 色 / " + st.totalBeads + " 颗豆）");
      }).catch(function (err) {
        setBusy(false, "");
        flashToast(isVision ? "当前模型可能不支持识图，请改用「微调续改」或切换多模态模型" : ((err && err.message) || "AI 设计失败"));
      });
    }

    function handleConvertImage(imgUrl, titleText, authorText) {
      setBusy(true, "正在用 Oklab 算法量化为 MARD 221 拼豆图纸…");
      convertImageUrlToMardGrid(imgUrl, state.targetSize, state.maxColors).then(function (grid) {
        pushUndoSnapshot();
        state.doc = {
          id: "pb_" + Date.now(),
          title: titleText || "照片拼豆图纸",
          author: authorText || "转图工坊",
          note: "由 Oklab 感知色差自动量化为 MARD 221 拼豆色卡（" + (state.maxColors ? ("限 " + state.maxColors + " 色") : "全色域") + "）。",
          grid: grid,
        };
        setBusy(false, "");
        state.viewMode = "pattern";
        renderUI();
        var st = renderer.computeStats(grid);
        flashToast("转换成功：" + st.colorCount + " 色 / " + st.totalBeads + " 颗豆");
      }).catch(function (err) {
        setBusy(false, "");
        flashToast((err && err.message) || "图片转换失败");
      });
    }

    function handleDepositToBackpack() {
      var st = renderer.computeStats(state.doc.grid);
      if (!st.totalBeads) { flashToast("画布还是空的，先拼几颗豆吧"); return; }
      if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
        flashToast("未检测到背包存储模块 backpackStore");
        return;
      }
      var imgUrl = capturePixelArtPng(true);
      var topText = st.counts.slice(0, 6).map(function (x) { return x.code + "×" + x.count; }).join(" ");
      var payload = {
        name: "《" + (state.doc.title || "像素拼豆") + "》拼豆作品",
        price: Math.max(15, Math.round(st.totalBeads * 0.15)),
        merchant: "像素拼豆工坊 · MARD 221",
        type: "pixel_bead_art",
        image: imgUrl,
        icon: imgUrl,
        description: state.doc.grid.width + "×" + state.doc.grid.height + " · " + st.colorCount + " 色 · 共 " + st.totalBeads + " 颗豆（" + topText + "）。" + (state.doc.note || ""),
      };
      Promise.resolve(global.backpackStore.addItems([payload])).then(function () {
        flashToast("已将《" + (state.doc.title || "像素拼豆") + "》（含像素图）收入「我的背包」");
      }).catch(function (e) {
        flashToast("收入背包失败：" + ((e && e.message) || ""));
      });
    }

    function openGalleryModal() {
      listSavedPatterns().then(function (saved) {
        var all = saved.concat(builtins);
        var bg = global.document.createElement("div");
        bg.className = "pb-modal-bg";
        bg.innerHTML =
          '<div class="pb-modal">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
              '<span>拼豆图纸库</span>' +
              '<button class="pb-tbtn" data-act="close">' + SVGS.close + '</button>' +
            '</div>' +
            '<div style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">' +
              all.map(function (item) {
                var st = renderer.computeStats(item.grid);
                return '<div data-pid="' + escHtml(item.id) + '" style="display:flex;gap:10px;align-items:center;padding:8px;border-radius:11px;border:1px solid rgba(138,125,107,0.25);background:#FFFDF9;cursor:pointer;">' +
                  (item.thumbUrl
                    ? '<img src="' + escHtml(item.thumbUrl) + '" style="width:56px;height:56px;object-fit:contain;image-rendering:pixelated;border-radius:7px;background:#F3ECE0;border:1px solid rgba(138,125,107,0.2);" />'
                    : '<div style="width:56px;height:56px;border-radius:7px;background:#F3ECE0;display:flex;align-items:center;justify-content:center;font-size:11px;color:#6E6254;">' + item.grid.width + '×' + item.grid.height + '</div>') +
                  '<div style="flex:1;min-width:0;">' +
                    '<div style="font-size:13px;font-weight:700;">《' + escHtml(item.title) + '》</div>' +
                    '<div style="font-size:11px;color:#6E6254;margin-top:2px;">' + escHtml(item.author || "工坊") + ' · ' + st.colorCount + '色 / ' + st.totalBeads + '颗豆</div>' +
                  '</div>' +
                  (!item.isBuiltin ? '<button class="pb-tbtn" data-del="' + escHtml(item.id) + '">' + SVGS.trash + '</button>' : '') +
                '</div>';
              }).join("") +
            '</div>' +
          '</div>';
        bg.addEventListener("click", function (ev) {
          if (ev.target === bg || ev.target.closest('[data-act="close"]')) { bg.remove(); return; }
          var del = ev.target.closest("[data-del]");
          if (del) {
            ev.stopPropagation();
            deletePatternRecord(del.getAttribute("data-del")).then(function () {
              bg.remove();
              flashToast("已移除图纸");
              openGalleryModal();
            });
            return;
          }
          var card = ev.target.closest("[data-pid]");
          if (card) {
            var pid = card.getAttribute("data-pid");
            var picked = all.find(function (x) { return String(x.id) === String(pid); });
            if (picked) {
              pushUndoSnapshot();
              state.doc = {
                id: picked.id,
                title: picked.title,
                author: picked.author,
                note: picked.note || "",
                grid: renderer.cloneGrid(picked.grid),
              };
              bg.remove();
              renderUI();
            }
          }
        });
        global.document.body.appendChild(bg);
      });
    }

    function openCreditsModal() {
      var bg = global.document.createElement("div");
      bg.className = "pb-modal-bg";
      bg.innerHTML =
        '<div class="pb-modal">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
            '<span>关于像素拼豆工坊与开源致谢</span>' +
            '<button class="pb-tbtn" data-act="close">' + SVGS.close + '</button>' +
          '</div>' +
          '<div style="padding:12px 14px;font-size:12px;line-height:1.65;color:#4E453B;display:flex;flex-direction:column;gap:8px;">' +
            '<div>纯前端 MARD 221 像素画与拼豆图纸工坊，支持名士 AI 设计、照片/名士头像一键 Oklab 控色转图纸、手指逐格精修、打印级拼豆图纸导出、收入背包与传讯主线/支线转发。</div>' +
            '<div style="padding:10px;border-radius:10px;background:#F2EBD9;border:1px solid rgba(138,125,107,0.28);">' +
              '<strong>开源协议致谢（MIT License）</strong><br/>' +
              'MARD 221 官方色卡数据、Oklab 感知色差匹配与像素/拼豆图纸算法改编自开源项目 <code>HHpetra/PixelDraw</code>（Copyright (c) 2026 HHpetra，MIT License）。' +
            '</div>' +
          '</div>' +
        '</div>';
      bg.addEventListener("click", function (ev) {
        if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
      });
      global.document.body.appendChild(bg);
    }

    function renderUI() {
      var stats = renderer.computeStats(state.doc.grid);
      var curColor = pal.BY_CODE[state.selectedCode] || pal.COLORS[0];
      var tabHtml = "";

      if (state.activeTab === "ai") {
        tabHtml =
          '<div class="pb-char-strip">' +
            (state.characters.length
              ? state.characters.map(function (c) {
                  var cid = String(c.id), av = state.avatars[cid] || "";
                  return '<button class="pb-char-pill' + (cid === String(state.selectedCharId) ? " active" : "") + '" data-pick-char="' + escHtml(cid) + '">' +
                    '<span class="pb-av">' + (av ? '<img src="' + escHtml(av) + '" style="width:100%;height:100%;object-fit:cover;">' : escHtml(String(c.name || "名").slice(0, 1))) + '</span>' +
                    '<span>' + escHtml(c.name) + '</span>' +
                  '</button>';
                }).join("")
              : '<div style="font-size:12px;color:#7C7060;">暂未检测到传讯名士，将由工坊手作师设计</div>') +
          '</div>' +
          '<div class="pb-chips">' +
            BOARD_SIZES.map(function (b) {
              return '<button class="pb-chip' + (state.targetSize === b.size ? " active" : "") + '" data-size="' + b.size + '">' + b.label + '</button>';
            }).join("") +
          '</div>' +
          '<input class="pb-input" id="pb-topic-input" type="text" placeholder="输入想画的像素画/拼豆主题或修改要求…" value="' + escHtml(state.topicInput) + '" />' +
          '<div class="pb-chips">' +
            PROMPT_CHIPS.map(function (chip) {
              return '<button class="pb-chip" data-chip="' + escHtml(chip) + '">' + escHtml(chip) + '</button>';
            }).join("") +
          '</div>' +
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-pri" data-act="ai-new">' + SVGS.spark + '<span>请名士精绘新图</span></button>' +
            '<button class="pb-btn-sec" data-act="ai-vision">' + SVGS.photo + '<span>睁眼自检精修</span></button>' +
            '<button class="pb-btn-sec" data-act="ai-edit">' + SVGS.pen + '<span>文字微调</span></button>' +
          '</div>';
      } else if (state.activeTab === "photo") {
        var selCh = getSelectedCharacter();
        tabHtml =
          '<div style="font-size:12px;color:#5D5346;">选择拼豆板尺寸与最大色数（控色后更容易在现实中对照拼制）：</div>' +
          '<div class="pb-chips">' +
            BOARD_SIZES.map(function (b) {
              return '<button class="pb-chip' + (state.targetSize === b.size ? " active" : "") + '" data-size="' + b.size + '">' + b.label + '</button>';
            }).join("") +
          '</div>' +
          '<div class="pb-chips">' +
            COLOR_LIMITS.map(function (cl) {
              return '<button class="pb-chip' + (state.maxColors === cl.val ? " active" : "") + '" data-maxc="' + cl.val + '">' + cl.label + '</button>';
            }).join("") +
          '</div>' +
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-pri" data-act="convert-avatar">' + SVGS.photo + '<span>转「' + escHtml((selCh && selCh.name) || "名士") + '」头像为拼豆</span></button>' +
            '<label class="pb-btn-sec" style="cursor:pointer;">' + SVGS.photo + '<span>上传照片转拼豆</span><input type="file" accept="image/*" id="pb-file-input" style="display:none;" /></label>' +
          '</div>';
      } else if (state.activeTab === "edit") {
        var seriesKeys = Object.keys(pal.BY_SERIES);
        var seriesColors = pal.BY_SERIES[state.selectedSeries] || pal.COLORS;
        tabHtml =
          '<div class="pb-tool-row">' +
            '<button class="pb-tbtn' + (state.tool === "pen" ? " active" : "") + '" data-tool="pen">' + SVGS.pen + '<span>点绘</span></button>' +
            '<button class="pb-tbtn' + (state.tool === "eraser" ? " active" : "") + '" data-tool="eraser">' + SVGS.eraser + '<span>橡皮</span></button>' +
            '<button class="pb-tbtn' + (state.tool === "fill" ? " active" : "") + '" data-tool="fill">' + SVGS.fill + '<span>填充</span></button>' +
            '<button class="pb-tbtn' + (state.tool === "picker" ? " active" : "") + '" data-tool="picker">' + SVGS.picker + '<span>吸管</span></button>' +
            '<button class="pb-tbtn' + (state.symmetry ? " active" : "") + '" data-act="toggle-sym">' + SVGS.mirror + '<span>对称</span></button>' +
            '<button class="pb-tbtn" data-act="auto-outline">' + SVGS.outline + '<span>描边</span></button>' +
            '<button class="pb-tbtn" data-act="undo">' + SVGS.undo + '</button>' +
            '<button class="pb-tbtn" data-act="redo">' + SVGS.redo + '</button>' +
            '<button class="pb-tbtn" data-act="clear">' + SVGS.trash + '</button>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">' +
            '<span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:18px;height:18px;border-radius:4px;background:' + curColor.hex + ';border:1px solid rgba(0,0,0,0.2);display:inline-block;"></span><strong>' + curColor.code + '</strong> ' + escHtml(curColor.name) + '</span>' +
            '<span style="font-size:11px;color:#7C7060;">MARD 221 官方色卡</span>' +
          '</div>' +
          '<div class="pb-chips">' +
            seriesKeys.map(function (sk) {
              return '<button class="pb-chip' + (state.selectedSeries === sk ? " active" : "") + '" data-series="' + sk + '">' + sk + ' ' + escHtml(pal.SERIES_LABELS[sk] || "") + '</button>';
            }).join("") +
          '</div>' +
          '<div class="pb-swatches">' +
            seriesColors.map(function (c) {
              return '<button class="pb-swatch' + (c.code === state.selectedCode ? " active" : "") + '" data-mard="' + c.code + '" title="' + escHtml(c.code + " " + c.name) + '" style="background:' + c.hex + ';color:' + c.textColor + ';">' + c.code + '</button>';
            }).join("") +
          '</div>';
      } else {
        tabHtml =
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-sec" data-act="save">' + SVGS.save + '<span>存入图纸库</span></button>' +
            '<button class="pb-btn-sec" data-act="backpack">' + SVGS.bag + '<span>收入背包</span></button>' +
          '</div>' +
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-sec" data-act="dl-pixel">' + SVGS.download + '<span>导出像素PNG</span></button>' +
            '<button class="pb-btn-sec" data-act="dl-pattern">' + SVGS.download + '<span>导出拼豆图纸PNG</span></button>' +
          '</div>' +
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-pri" data-act="deliver-world" style="background:#4E7668;">' + SVGS.spark + '<span>送入像素世界 / 像素小屋</span></button>' +
          '</div>' +
          '<div class="pb-btn-row">' +
            '<button class="pb-btn-pri" data-act="forward">' + SVGS.send + '<span>转发拼豆卡片至传讯</span></button>' +
          '</div>';
      }

      rootEl.innerHTML =
        '<div class="pb-hd">' +
          '<button class="pb-hbtn" data-act="back">' + SVGS.back + '<span>返回</span></button>' +
          '<div style="text-align:center;"><div style="font-size:15px;font-weight:700;letter-spacing:1px;">像素拼豆工坊</div><div style="font-size:10px;color:#7C7060;">MARD 221 拼豆图纸 · Oklab 量化</div></div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button class="pb-hbtn" data-act="gallery">' + SVGS.gallery + '<span>图纸库</span></button>' +
            '<button class="pb-tbtn" data-act="credits">' + SVGS.info + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="pb-main">' +
          '<div class="pb-card">' +
            '<div class="pb-view-bar">' +
              '<div class="pb-seg">' +
                '<button class="pb-seg-btn' + (state.viewMode === "pixel" ? " active" : "") + '" data-view="pixel">像素画板</button>' +
                '<button class="pb-seg-btn' + (state.viewMode === "pattern" ? " active" : "") + '" data-view="pattern">MARD 拼豆图纸</button>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:6px;font-size:11px;color:#6E6254;">' +
                '<span>' + state.doc.grid.width + '×' + state.doc.grid.height + ' · ' + stats.colorCount + '色 · ' + stats.totalBeads + '豆</span>' +
                (state.viewMode === "pixel" ? '<button class="pb-tbtn' + (state.showGridLines ? " active" : "") + '" data-act="toggle-grid">网格</button>' : '') +
              '</div>' +
            '</div>' +
            '<div class="pb-stage-wrap">' +
              '<canvas id="pb-canvas" class="' + (state.viewMode === "pattern" ? "pb-pattern-canvas" : "pb-canvas") + '"></canvas>' +
              '<div class="pb-busy' + (state.busy ? " active" : "") + '" id="pb-busy"><div class="pb-spin"></div><div id="pb-busy-text" style="font-size:12px;font-weight:600;color:#473E34;">' + escHtml(state.busyText) + '</div></div>' +
            '</div>' +
            '<div style="margin-top:8px;">' +
              '<div style="font-size:13px;font-weight:700;">《' + escHtml(state.doc.title || "像素拼豆") + '》 · ' + escHtml(state.doc.author || "工坊") + '</div>' +
              (state.doc.note ? '<div style="font-size:12px;color:#5D5346;margin-top:2px;line-height:1.45;">' + escHtml(state.doc.note) + '</div>' : '') +
              '<div class="pb-stats-strip">' +
                stats.counts.slice(0, 14).map(function (c) {
                  return '<span class="pb-bead-chip" data-mard="' + c.code + '" style="cursor:pointer;">' +
                    '<span style="width:12px;height:12px;border-radius:3px;background:' + c.hex + ';border:1px solid rgba(0,0,0,0.18);display:inline-block;"></span>' +
                    '<strong>' + c.code + '</strong><span>×' + c.count + '</span>' +
                  '</span>';
                }).join("") +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="pb-tabs">' +
            '<button class="pb-tab' + (state.activeTab === "ai" ? " active" : "") + '" data-tab="ai">' + SVGS.spark + '<span>名士设计</span></button>' +
            '<button class="pb-tab' + (state.activeTab === "photo" ? " active" : "") + '" data-tab="photo">' + SVGS.photo + '<span>转图纸</span></button>' +
            '<button class="pb-tab' + (state.activeTab === "edit" ? " active" : "") + '" data-tab="edit">' + SVGS.pen + '<span>手绘精修</span></button>' +
            '<button class="pb-tab' + (state.activeTab === "export" ? " active" : "") + '" data-tab="export">' + SVGS.send + '<span>保存传讯</span></button>' +
          '</div>' +
          '<div class="pb-card" style="display:flex;flex-direction:column;gap:9px;">' + tabHtml + '</div>' +
        '</div>';

      renderCanvasOnly();
      bindCanvasEvents();

      var topicEl = rootEl.querySelector("#pb-topic-input");
      if (topicEl) topicEl.addEventListener("input", function () { state.topicInput = topicEl.value; });

      var fileEl = rootEl.querySelector("#pb-file-input");
      if (fileEl) {
        fileEl.addEventListener("change", function () {
          var f = fileEl.files && fileEl.files[0];
          if (!f) return;
          var reader = new global.FileReader();
          reader.onload = function () {
            handleConvertImage(reader.result, f.name.replace(/\.[^.]+$/, "").slice(0, 12) || "照片拼豆", "照片转图纸");
          };
          reader.readAsDataURL(f);
        });
      }
    }

    rootEl.addEventListener("click", function (ev) {
      var viewBtn = ev.target.closest("[data-view]");
      if (viewBtn) { state.viewMode = viewBtn.getAttribute("data-view"); renderUI(); return; }
      var tabBtn = ev.target.closest("[data-tab]");
      if (tabBtn) { state.activeTab = tabBtn.getAttribute("data-tab"); renderUI(); return; }
      var charBtn = ev.target.closest("[data-pick-char]");
      if (charBtn) { state.selectedCharId = charBtn.getAttribute("data-pick-char"); renderUI(); return; }
      var sizeBtn = ev.target.closest("[data-size]");
      if (sizeBtn) { state.targetSize = Number(sizeBtn.getAttribute("data-size")); renderUI(); return; }
      var maxcBtn = ev.target.closest("[data-maxc]");
      if (maxcBtn) { state.maxColors = Number(maxcBtn.getAttribute("data-maxc")); renderUI(); return; }
      var chipBtn = ev.target.closest("[data-chip]");
      if (chipBtn) {
        state.topicInput = chipBtn.getAttribute("data-chip");
        var inp = rootEl.querySelector("#pb-topic-input");
        if (inp) inp.value = state.topicInput;
        return;
      }
      var toolBtn = ev.target.closest("[data-tool]");
      if (toolBtn) { state.tool = toolBtn.getAttribute("data-tool"); state.viewMode = "pixel"; renderUI(); return; }
      var serBtn = ev.target.closest("[data-series]");
      if (serBtn) { state.selectedSeries = serBtn.getAttribute("data-series"); renderUI(); return; }
      var mardBtn = ev.target.closest("[data-mard]");
      if (mardBtn) {
        state.selectedCode = mardBtn.getAttribute("data-mard");
        state.selectedSeries = state.selectedCode.charAt(0);
        if (state.tool === "eraser") state.tool = "pen";
        renderUI();
        return;
      }

      var actBtn = ev.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");

      if (act === "back") { rootEl.remove(); onClose(); }
      else if (act === "gallery") { openGalleryModal(); }
      else if (act === "credits") { openCreditsModal(); }
      else if (act === "toggle-grid") { state.showGridLines = !state.showGridLines; renderUI(); }
      else if (act === "toggle-sym") { state.symmetry = !state.symmetry; renderUI(); }
      else if (act === "auto-outline") {
        pushUndoSnapshot();
        renderer.applyOutline(state.doc.grid, state.selectedCode || "H7", 4);
        renderUI();
        flashToast("已用 " + (state.selectedCode || "H7") + " 自动外描边");
      }
      else if (act === "undo") {
        if (state.undoStack.length) {
          state.redoStack.push(renderer.cloneGrid(state.doc.grid));
          state.doc.grid = state.undoStack.pop();
          renderUI();
        }
      }
      else if (act === "redo") {
        if (state.redoStack.length) {
          state.undoStack.push(renderer.cloneGrid(state.doc.grid));
          state.doc.grid = state.redoStack.pop();
          renderUI();
        }
      }
      else if (act === "clear") {
        pushUndoSnapshot();
        state.doc = {
          id: "pb_" + Date.now(),
          title: "空白拼豆板",
          author: "自绘",
          note: "",
          grid: renderer.createGrid(state.targetSize, state.targetSize, null),
        };
        renderUI();
      }
      else if (act === "ai-new") { handleAIDesign("new"); }
      else if (act === "ai-vision") { handleAIDesign("vision"); }
      else if (act === "ai-edit") { handleAIDesign("edit"); }
      else if (act === "convert-avatar") {
        var ch = getSelectedCharacter();
        var avUrl = ch ? state.avatars[String(ch.id)] : "";
        if (!avUrl) { flashToast("该名士暂无可用头像，可点右侧「上传照片转拼豆」"); return; }
        handleConvertImage(avUrl, ch.name + "拼豆头像", ch.name + "头像转图");
      }
      else if (act === "save") {
        var recId = (!state.doc.id || String(state.doc.id).indexOf("builtin_") === 0) ? ("pb_" + Date.now()) : state.doc.id;
        state.doc.id = recId;
        savePatternRecord({
          id: recId,
          title: state.doc.title || "像素拼豆",
          author: state.doc.author || "工坊",
          note: state.doc.note || "",
          grid: renderer.cloneGrid(state.doc.grid),
          thumbUrl: capturePixelArtPng(true),
          updatedAt: Date.now(),
        }).then(function (ok) { flashToast(ok ? "已存入拼豆图纸库" : "保存失败"); });
      }
      else if (act === "backpack") { handleDepositToBackpack(); }
      else if (act === "dl-pixel") {
        var a1 = global.document.createElement("a");
        a1.href = capturePixelArtPng(false);
        a1.download = (state.doc.title || "像素画") + "_pixel.png";
        global.document.body.appendChild(a1);
        a1.click();
        global.document.body.removeChild(a1);
        flashToast("已导出无损像素 PNG");
      }
      else if (act === "dl-pattern") {
        var a2 = global.document.createElement("a");
        a2.href = capturePatternPng();
        a2.download = (state.doc.title || "拼豆图纸") + "_MARD221_pattern.png";
        global.document.body.appendChild(a2);
        a2.click();
        global.document.body.removeChild(a2);
        flashToast("已导出 MARD 221 专业拼豆图纸 PNG");
      }
      else if (act === "deliver-world") {
        var stD = renderer.computeStats(state.doc.grid);
        if (!stD.totalBeads) { flashToast("画布还是空的，先拼几颗豆吧"); return; }
        if (global.PixelBeadWorldBridge && typeof global.PixelBeadWorldBridge.openDeliverModal === "function") {
          global.PixelBeadWorldBridge.openDeliverModal(state.doc, {
            colorCount: stD.colorCount,
            totalBeads: stD.totalBeads,
            onDone: function (res) {
              if (res && res.ok) {
                flashToast("已送入" + (res.target === "house" ? "「青瓷像素小屋」摆设库" : "「青瓷像素世界」营造图鉴") + "！");
              } else {
                flashToast((res && res.error) || "送入失败");
              }
            }
          });
        } else {
          flashToast("像素世界桥接模块未加载");
        }
      }
      else if (act === "forward") {
        var st = renderer.computeStats(state.doc.grid);
        if (!st.totalBeads) { flashToast("画布还是空的"); return; }
        if (global.PixelBeadForwardEngine && typeof global.PixelBeadForwardEngine.openForwardPicker === "function") {
          global.PixelBeadForwardEngine.openForwardPicker(state.doc, st, capturePixelArtPng(true));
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
        return resolveCharacterAvatar(c).then(function (url) {
          if (url) state.avatars[String(c.id)] = url;
        });
      }));
    }).then(function () {
      renderUI();
    });

    renderUI();
    return {
      unmount: function () { if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl); },
    };
  }

  function PixelBeadApp(props) {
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
    PixelBeadApp: PixelBeadApp,
    buildPixelPrompt: buildPixelPrompt,
    listSavedPatterns: listSavedPatterns,
  };
});

