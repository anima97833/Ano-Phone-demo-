/**
 * Milvus/han_tanghulu_custom_engine.js
 * 「东汉工坊 · 锦绣糖坊（糖葫芦坊.html）」独立自定义食材与真实撒料引擎
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，所有图片持久化至独立 IndexedDB）：
 * 1. 独立 IndexedDB：HanTanghuluCustomAssetsDB（v1），Store：custom_ingredients
 * 2. 支持用户自定义食材：名称、色泽、造型（圆果/方切/花瓣/星糖/上传本地图片压缩至 220px PNG 存 IDB + 内存 Image 预加载）、六维本味权重（甜/酸/奶/果/坚果/清爽）与自由文本奇异风味
 * 3. 提供真实物理撒料目录（TOPPING_CATALOG）与 10 种糖衣真实风味加成表（COATING_FLAVOR_MAP），取代假手动风味滑块
 * 4. 提供 drawCustomIngredient（严格仅 custom_ing_ 走自定义分支，零污染内置 24 种食材）与 buildCustomFlavorContext 穿透 API
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanTanghuluCustomAssetsDB";
  var DB_VERSION = 1;
  var STORE_INGS = "custom_ingredients";

  // 11 款统一真实糖衣表面撒料（合并原幻化撒料与风味撒料，全部附带真实六维风味增量）
  var TOPPING_CATALOG = [
    { id: "white_sesame",    name: "熟白芝麻",   color: "#FFF7E2", stroke: "#B89A60", shape: "seed",  taste: { sweetness: 2,   acidity: 0,  milky: 6,  fruity: 0,  nutty: 34, freshness: 4 } },
    { id: "osmanthus_petal", name: "金桂花瓣",   color: "#F5BC2E", stroke: "#B87A1E", shape: "petal", taste: { sweetness: 10,  acidity: 2,  milky: 0,  fruity: 22, nutty: 4,  freshness: 28 } },
    { id: "walnut_crumb",    name: "琥珀核桃碎", color: "#B87E46", stroke: "#724822", shape: "crumb", taste: { sweetness: 6,   acidity: 0,  milky: 8,  fruity: 0,  nutty: 46, freshness: 0 } },
    { id: "pistachio_crumb", name: "开心果碎",   color: "#88C452", stroke: "#4F7E29", shape: "crumb", taste: { sweetness: 4,   acidity: 0,  milky: 6,  fruity: 0,  nutty: 42, freshness: 10 } },
    { id: "coconut_flake",   name: "雪花椰蓉",   color: "#FFFDF8", stroke: "#DCD2C0", shape: "flake", taste: { sweetness: 14,  acidity: 0,  milky: 26, fruity: 10, nutty: 16, freshness: 12 } },
    { id: "straw_freeze",    name: "冻干草莓碎", color: "#D94452", stroke: "#91232E", shape: "crumb", taste: { sweetness: 12,  acidity: 26, milky: 0,  fruity: 34, nutty: 0,  freshness: 18 } },
    { id: "oreo_crumb",      name: "奥利奥巧碎", color: "#362B28", stroke: "#1A1412", shape: "crumb", taste: { sweetness: 18,  acidity: -2, milky: 16, fruity: 0,  nutty: 12, freshness: -6 } },
    { id: "sea_salt",        name: "细晶海盐",   color: "#F0F6F8", stroke: "#9AB4BC", shape: "flake", taste: { sweetness: -10, acidity: 4,  milky: 4,  fruity: 4,  nutty: 0,  freshness: 26 } },
    { id: "matcha_dust",     name: "清香抹茶粉", color: "#6FA658", stroke: "#466E36", shape: "dust",  taste: { sweetness: -6,  acidity: 2,  milky: 6,  fruity: 0,  nutty: 10, freshness: 36 } },
    { id: "gold_foil",       name: "食用金箔",   color: "#F5C84C", stroke: "#9E6B12", shape: "foil",  taste: { sweetness: 2,   acidity: 0,  milky: 0,  fruity: 0,  nutty: 0,  freshness: 6 } },
    { id: "sugar_pearl",     name: "幻彩糖珠",   color: "#F49AC2", stroke: "#B85A84", shape: "pearl", taste: { sweetness: 18,  acidity: 0,  milky: 0,  fruity: 6,  nutty: 0,  freshness: 0 } }
  ];

  // 10 种糖衣材质的真实六维风味加成（乘以糖壳厚度因子）
  var COATING_FLAVOR_MAP = {
    classic:     { sweetness: 34, acidity: 0,  milky: 0,  fruity: 0,  nutty: 0,  freshness: 6 },
    amber:       { sweetness: 38, acidity: 0,  milky: 4,  fruity: 0,  nutty: 10, freshness: -2 },
    brown_sugar: { sweetness: 42, acidity: 0,  milky: 6,  fruity: 0,  nutty: 14, freshness: -6 },
    strawberry:  { sweetness: 36, acidity: 12, milky: 4,  fruity: 26, nutty: 0,  freshness: 8 },
    blueberry:   { sweetness: 32, acidity: 14, milky: 0,  fruity: 24, nutty: 0,  freshness: 12 },
    honey:       { sweetness: 40, acidity: 0,  milky: 6,  fruity: 14, nutty: 4,  freshness: 10 },
    milk:        { sweetness: 32, acidity: -4, milky: 38, fruity: 0,  nutty: 4,  freshness: -4 },
    chocolate:   { sweetness: 30, acidity: -4, milky: 18, fruity: 0,  nutty: 16, freshness: -10 },
    matcha:      { sweetness: 22, acidity: 0,  milky: 10, fruity: 0,  nutty: 8,  freshness: 24 },
    rainbow:     { sweetness: 36, acidity: 8,  milky: 8,  fruity: 18, nutty: 0,  freshness: 10 }
  };

  var QUICK_PRESETS = [
    { id: "fruit",   label: "酸甜鲜果", flavor: { sweetness: 68, acidity: 58, milky: 0,  fruity: 90, nutty: 0,  freshness: 82 } },
    { id: "dairy",   label: "醇厚奶皮", flavor: { sweetness: 48, acidity: 6,  milky: 94, fruity: 0,  nutty: 16, freshness: 28 } },
    { id: "nut",     label: "酥香坚果", flavor: { sweetness: 52, acidity: 4,  milky: 16, fruity: 12, nutty: 94, freshness: 20 } },
    { id: "chaotic", label: "猎奇怪味", flavor: { sweetness: 8,  acidity: 45, milky: 0,  fruity: 5,  nutty: 10, freshness: 5 } }
  ];

  var cache = {
    initialized: false,
    db: null,
    ingredients: [],
    imageCache: {} // id -> HTMLImageElement
  };

  var uiState = {
    styleInjected: false,
    modalEl: null
  };

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clampVal(v, fallback) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return fallback || 0;
    return Math.max(0, Math.min(100, n));
  }

  function normalizeFlavor(f) {
    var s = f || {};
    return {
      sweetness: clampVal(s.sweetness, 55),
      acidity: clampVal(s.acidity, 30),
      milky: clampVal(s.milky, 0),
      fruity: clampVal(s.fruity, 60),
      nutty: clampVal(s.nutty, 0),
      freshness: clampVal(s.freshness, 60)
    };
  }

  function hexShade(hex, pct) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return "#D96A5C";
    var num = parseInt(m[1], 16);
    var r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
    if (pct >= 0) {
      r = Math.round(r + (255 - r) * pct);
      g = Math.round(g + (255 - g) * pct);
      b = Math.round(b + (255 - b) * pct);
    } else {
      var k = 1 + pct;
      r = Math.round(r * k); g = Math.round(g * k); b = Math.round(b * k);
    }
    var toHex = function (v) { return Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"); };
    return "#" + toHex(r) + toHex(g) + toHex(b);
  }

  // ==================== 1. 独立 IndexedDB ====================

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (cache.db) { resolve(cache.db); return; }
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_INGS)) {
            db.createObjectStore(STORE_INGS, { keyPath: "id" });
          }
        };
        req.onsuccess = function (ev) { cache.db = ev.target.result; resolve(cache.db); };
        req.onerror = function (ev) { reject(ev.target.error || new Error("IDB open failed")); };
      } catch (_) { resolve(null); }
    });
  }

  function idbGetAll() {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_INGS, "readonly");
          var req = tx.objectStore(STORE_INGS).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function idbPut(rec) {
    return openDB().then(function (db) {
      if (!db) return rec;
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(STORE_INGS, "readwrite");
          tx.objectStore(STORE_INGS).put(rec);
          tx.oncomplete = function () { resolve(rec); };
          tx.onerror = function (ev) { reject(ev.target.error || new Error("IDB put failed")); };
        } catch (e) { reject(e); }
      });
    });
  }

  function idbDelete(id) {
    return openDB().then(function (db) {
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_INGS, "readwrite");
          tx.objectStore(STORE_INGS).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function preloadImage(rec) {
    if (!rec || !rec.id || !rec.imageDataUrl || typeof Image === "undefined") return Promise.resolve(null);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { cache.imageCache[rec.id] = img; resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = rec.imageDataUrl;
    });
  }

  function compressImageToPng(file, maxDim) {
    var limit = maxDim || 220;
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error("未选择图片")); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var sc = Math.min(1, limit / Math.max(img.width || 1, img.height || 1));
          var w = Math.max(24, Math.round((img.width || limit) * sc));
          var h = Math.max(24, Math.round((img.height || limit) * sc));
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          var cx = c.getContext("2d");
          cx.clearRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          try { resolve(c.toDataURL("image/png")); } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error("图片解码失败")); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error("文件读取失败")); };
      reader.readAsDataURL(file);
    });
  }

  async function init() {
    if (cache.initialized) return cache.ingredients.slice();
    var all = await idbGetAll();
    cache.ingredients = (all || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    await Promise.all(cache.ingredients.map(preloadImage));
    cache.initialized = true;
    return cache.ingredients.slice();
  }

  function getAllCustomIngredients() {
    return cache.ingredients.slice();
  }

  function getCustomIngredientById(id) {
    if (!id) return null;
    for (var i = 0; i < cache.ingredients.length; i++) {
      if (cache.ingredients[i].id === id) return cache.ingredients[i];
    }
    return null;
  }

  async function addCustomIngredient(input) {
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入食材名称");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#E05A50";
    var shape = (input && input.shape) || (input && input.imageDataUrl ? "image" : "round");
    var rec = {
      id: "custom_ing_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      category: "custom",
      name: name,
      color: color,
      shape: shape,
      w: 76,
      h: 72,
      tag: String((input && input.flavorDesc) || "自定奇果").trim().slice(0, 8),
      imageDataUrl: (input && input.imageDataUrl) ? String(input.imageDataUrl) : "",
      flavor: normalizeFlavor(input && input.flavor),
      flavorDesc: String((input && input.flavorDesc) || "").trim().slice(0, 90),
      createdAt: Date.now()
    };
    await idbPut(rec);
    cache.ingredients.unshift(rec);
    if (rec.imageDataUrl) await preloadImage(rec);
    return rec;
  }

  async function deleteCustomIngredient(id) {
    await idbDelete(id);
    cache.ingredients = cache.ingredients.filter(function (x) { return x.id !== id; });
    delete cache.imageCache[id];
  }

  // ==================== 2. 自定义食材 Canvas 渲染（严防串台内置 24 种食材） ====================

  function drawCustomIngredient(ctx, id, w, h, fallbackDef) {
    var def = getCustomIngredientById(id) || (fallbackDef && fallbackDef.isCustom ? fallbackDef : null);
    if (!def) return false;
    var rw = (Number(w) || 74) * 0.48;
    var rh = (Number(h) || 70) * 0.48;

    ctx.save();
    var img = cache.imageCache[def.id];
    if (def.shape === "image" && img && img.complete && img.naturalWidth > 0) {
      var ratio = img.naturalWidth / img.naturalHeight;
      var dw = rw * 2.05;
      var dh = dw / ratio;
      if (dh > rh * 2.05) { dh = rh * 2.05; dw = dh * ratio; }
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      return true;
    }

    var col = def.color || "#E05A50";
    var hi = hexShade(col, 0.36);
    var lo = hexShade(col, -0.26);

    if (def.shape === "cube") {
      var grad = ctx.createLinearGradient(-rw, -rh, rw, rh);
      grad.addColorStop(0, hi); grad.addColorStop(0.55, col); grad.addColorStop(1, lo);
      ctx.fillStyle = grad;
      ctx.strokeStyle = lo;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-rw * 0.86, -rh * 0.84, rw * 1.72, rh * 1.68, 12) : ctx.rect(-rw * 0.86, -rh * 0.84, rw * 1.72, rh * 1.68);
      ctx.fill();
      ctx.stroke();
    } else if (def.shape === "petal") {
      for (var p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -rh * 0.42, rw * 0.36, rh * 0.50, 0, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(rw, rh) * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = "#F7D97A";
      ctx.fill();
    } else if (def.shape === "star") {
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var ang = (i * Math.PI) / 5 - Math.PI / 2;
        var rad = i % 2 === 0 ? Math.min(rw, rh) * 0.98 : Math.min(rw, rh) * 0.46;
        if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = hi;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      // round fruit berry
      var rgrad = ctx.createRadialGradient(-rw * 0.28, -rh * 0.28, 3, 0, 0, Math.max(rw, rh));
      rgrad.addColorStop(0, hi); rgrad.addColorStop(0.62, col); rgrad.addColorStop(1, lo);
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 0.92, rh * 0.90, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgrad;
      ctx.fill();
      ctx.strokeStyle = lo;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-rw * 0.26, -rh * 0.30, rw * 0.22, rh * 0.12, -0.45, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.42)";
      ctx.fill();
    }

    ctx.restore();
    return true;
  }

  function buildCustomFlavorContext(ingredients) {
    if (!Array.isArray(ingredients) || ingredients.length === 0) return "";
    var map = {};
    var phantasmNotes = [];
    ingredients.forEach(function (it) {
      if (!it) return;
      var def = getCustomIngredientById(it.type || it.typeId || it.ingredientId || it.id);
      if (def) {
        if (!map[def.id]) map[def.id] = { def: def, count: 0 };
        map[def.id].count += 1;
        return;
      }
      if (it.assetId && (it.customFlavor || it.customFlavorDesc)) {
        var pf = normalizeFlavor(it.customFlavor);
        phantasmNotes.push(
          "幻化糖块「" + (it.name || "幻化图块") + "」（" +
          (it.customFlavorDesc ? it.customFlavorDesc + "，" : "") +
          "甜" + (pf.sweetness || 0) + "/酸" + (pf.acidity || 0) + "/奶" + (pf.milky || 0) + "/果" + (pf.fruity || 0) + "/坚果" + (pf.nutty || 0) + "/清爽" + (pf.freshness || 0) + "）"
        );
      }
    });
    var notes = [];
    Object.keys(map).forEach(function (k) {
      var entry = map[k];
      var d = entry.def;
      var f = d.flavor || {};
      notes.push(
        d.name + "×" + entry.count + "颗（" +
        (d.flavorDesc ? d.flavorDesc + "，" : "") +
        "甜" + (f.sweetness || 0) + "/酸" + (f.acidity || 0) + "/奶" + (f.milky || 0) + "/果" + (f.fruity || 0) + "/坚果" + (f.nutty || 0) + "/清爽" + (f.freshness || 0) + "）"
      );
    });
    return notes.concat(phantasmNotes).join("；");
  }

  // ==================== 3. 零 Emoji 新建自定义食材弹窗 ====================

  function injectStyles() {
    if (uiState.styleInjected || typeof document === "undefined") return;
    uiState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-tanghulu-custom-style";
    st.textContent =
      ".han-thc-overlay{position:fixed;inset:0;z-index:960;background:rgba(36,22,16,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .18s ease;}" +
      ".han-thc-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-thc-dialog{width:100%;max-width:366px;background:#FBF7EF;border:1.5px solid #D3A86A;border-radius:18px;box-shadow:0 16px 40px rgba(24,14,8,0.38);color:#38261C;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',sans-serif;}" +
      ".han-thc-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(196,154,96,0.3);background:#F5ECDD;font-size:13.5px;font-weight:800;}" +
      ".han-thc-close{width:26px;height:26px;border-radius:50%;border:1px solid rgba(140,104,72,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-thc-body{padding:11px 14px;display:flex;flex-direction:column;gap:9px;max-height:74vh;overflow-y:auto;}" +
      ".han-thc-field{display:flex;flex-direction:column;gap:4px;}" +
      ".han-thc-lbl{font-size:11px;font-weight:700;color:#6D5242;}" +
      ".han-thc-inp,.han-thc-ta{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:9px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#332218;font-size:12px;font-family:inherit;outline:none;}" +
      ".han-thc-ta{min-height:52px;resize:vertical;}" +
      ".han-thc-chips{display:flex;gap:5px;flex-wrap:wrap;}" +
      ".han-thc-chip{padding:4px 9px;border-radius:999px;border:1px solid rgba(182,144,96,0.5);background:#FFFDF9;color:#5D4436;font-size:10.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-thc-chip.active{background:#C8463C;border-color:#C8463C;color:#FFF;}" +
      ".han-thc-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px;background:rgba(255,252,246,0.85);border:1px solid rgba(196,154,96,0.28);border-radius:10px;padding:8px 9px;}" +
      ".han-thc-sl{display:flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;color:#5D4436;}" +
      ".han-thc-sl input[type=range]{flex:1;min-width:0;accent-color:#C8463C;}" +
      ".han-thc-sl .v{width:22px;text-align:right;font-size:10px;color:#8D6E59;}" +
      ".han-thc-preview{width:54px;height:54px;border-radius:10px;border:1px dashed #C89B4B;background:#FFFDF8;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto;}" +
      ".han-thc-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.28);background:#F5ECDD;}" +
      ".han-thc-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #C89B4B;background:#FFFDF9;color:#5D4436;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-thc-btn.primary{background:#C8463C;border-color:#C8463C;color:#FFF;}" +
      ".han-thc-del-badge{position:absolute;top:2px;right:2px;width:15px;height:15px;border-radius:50%;border:none;background:rgba(166,52,42,0.88);color:#FFF;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:5;padding:0;}";
    document.head.appendChild(st);
  }

  function closeModal() {
    if (uiState.modalEl) uiState.modalEl.classList.remove("open");
  }

  function openCreateIngredientModal(onCreated) {
    injectStyles();
    if (!uiState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-thc-overlay";
      ov.id = "hanTanghuluCustomModal";
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      document.body.appendChild(ov);
      uiState.modalEl = ov;
    }

    var el = uiState.modalEl;
    var selectedShape = "round";
    var uploadedDataUrl = "";
    var defs = [
      { k: "sweetness", l: "甜度", v: 62 },
      { k: "acidity",   l: "酸度", v: 42 },
      { k: "milky",     l: "奶香", v: 0 },
      { k: "fruity",    l: "果香", v: 78 },
      { k: "nutty",     l: "坚果", v: 0 },
      { k: "freshness", l: "清爽", v: 72 }
    ];

    el.innerHTML =
      '<div class="han-thc-dialog" role="dialog" aria-modal="true">' +
        '<div class="han-thc-head">' +
          '<span>新增自定糖葫芦食材</span>' +
          '<button type="button" class="han-thc-close" id="hanThcCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-thc-body">' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-lbl">食材名称（1~12字）</label>' +
            '<input class="han-thc-inp" id="hanThcName" maxlength="12" placeholder="例：冰糖红辣椒 / 烤榴莲 / 生蒜瓣 / 皮蛋" />' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-lbl">色泽与外观（支持上传本地图片存 IndexedDB）</label>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<input type="color" id="hanThcColor" value="#E05A50" style="width:40px;height:28px;border:none;background:transparent;cursor:pointer;padding:0;" />' +
              '<div class="han-thc-chips" id="hanThcShapes">' +
                '<button type="button" class="han-thc-chip active" data-shape="round">圆果</button>' +
                '<button type="button" class="han-thc-chip" data-shape="cube">方切</button>' +
                '<button type="button" class="han-thc-chip" data-shape="petal">花朵</button>' +
                '<button type="button" class="han-thc-chip" data-shape="star">星糖</button>' +
                '<button type="button" class="han-thc-chip" data-shape="image">上传图片</button>' +
              '</div>' +
            '</div>' +
            '<div id="hanThcImgRow" style="display:none;align-items:center;gap:8px;margin-top:5px;">' +
              '<div class="han-thc-preview" id="hanThcPreview"><span style="font-size:10px;color:#8D7462;">待选图</span></div>' +
              '<input type="file" id="hanThcFile" accept="image/*" style="font-size:11px;flex:1;min-width:0;" />' +
            '</div>' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-lbl">六维本味权重（一键预设或微调）</label>' +
            '<div class="han-thc-chips" id="hanThcPresets">' +
              QUICK_PRESETS.map(function (p) { return '<button type="button" class="han-thc-chip" data-pid="' + p.id + '">' + p.label + '</button>'; }).join("") +
            '</div>' +
            '<div class="han-thc-grid">' +
              defs.map(function (d) {
                return '<div class="han-thc-sl"><span>' + d.l + '</span><input type="range" min="0" max="100" data-fk="' + d.k + '" value="' + d.v + '" /><span class="v" data-fv="' + d.k + '">' + d.v + '</span></div>';
              }).join("") +
            '</div>' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-lbl">自由风味描述（可填任意雅果或奇异猎奇味道）</label>' +
            '<textarea class="han-thc-ta" id="hanThcDesc" maxlength="90" placeholder="例：爆辣朝天椒裹脆冰糖；或：刺鼻氨水冰块、生蒜呛鼻、臭豆腐裹糖…"></textarea>' +
          '</div>' +
          '<div id="hanThcErr" style="font-size:11px;color:#B83A2D;display:none;"></div>' +
        '</div>' +
        '<div class="han-thc-foot">' +
          '<button type="button" class="han-thc-btn" id="hanThcCancelBtn">取消</button>' +
          '<button type="button" class="han-thc-btn primary" id="hanThcSaveBtn">保存并串上</button>' +
        '</div>' +
      '</div>';

    el.querySelector("#hanThcCloseBtn").onclick = closeModal;
    el.querySelector("#hanThcCancelBtn").onclick = closeModal;

    var imgRow = el.querySelector("#hanThcImgRow");
    var previewBox = el.querySelector("#hanThcPreview");
    el.querySelectorAll("#hanThcShapes .han-thc-chip").forEach(function (b) {
      b.onclick = function () {
        el.querySelectorAll("#hanThcShapes .han-thc-chip").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        selectedShape = b.getAttribute("data-shape") || "round";
        imgRow.style.display = selectedShape === "image" ? "flex" : "none";
      };
    });
    el.querySelector("#hanThcFile").onchange = async function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        uploadedDataUrl = await compressImageToPng(f, 220);
        previewBox.innerHTML = '<img src="' + uploadedDataUrl + '" style="max-width:100%;max-height:100%;object-fit:contain;" />';
      } catch (err) {
        var errEl = el.querySelector("#hanThcErr");
        errEl.textContent = "图片处理失败：" + (err && err.message ? err.message : err);
        errEl.style.display = "block";
      }
    };
    el.querySelectorAll("input[data-fk]").forEach(function (r) {
      r.oninput = function () {
        var k = r.getAttribute("data-fk");
        var v = el.querySelector('span[data-fv="' + k + '"]');
        if (v) v.textContent = r.value;
      };
    });
    el.querySelectorAll("#hanThcPresets .han-thc-chip").forEach(function (btn) {
      btn.onclick = function () {
        var p = QUICK_PRESETS.find(function (x) { return x.id === btn.getAttribute("data-pid"); });
        if (!p) return;
        Object.keys(p.flavor).forEach(function (k) {
          var r = el.querySelector('input[data-fk="' + k + '"]');
          var v = el.querySelector('span[data-fv="' + k + '"]');
          if (r) r.value = p.flavor[k];
          if (v) v.textContent = String(p.flavor[k]);
        });
      };
    });

    el.querySelector("#hanThcSaveBtn").onclick = async function () {
      var nameVal = String(el.querySelector("#hanThcName").value || "").trim();
      var colorVal = String(el.querySelector("#hanThcColor").value || "#E05A50");
      var descVal = String(el.querySelector("#hanThcDesc").value || "").trim();
      var errEl = el.querySelector("#hanThcErr");
      errEl.style.display = "none";
      if (!nameVal) { errEl.textContent = "请先填写食材名称"; errEl.style.display = "block"; return; }
      if (selectedShape === "image" && !uploadedDataUrl) { errEl.textContent = "请先选择图片或改选矢量造型"; errEl.style.display = "block"; return; }
      var fl = {};
      el.querySelectorAll("input[data-fk]").forEach(function (r) { fl[r.getAttribute("data-fk")] = Number(r.value) || 0; });
      try {
        var created = await addCustomIngredient({
          name: nameVal,
          color: colorVal,
          shape: selectedShape,
          imageDataUrl: selectedShape === "image" ? uploadedDataUrl : "",
          flavor: fl,
          flavorDesc: descVal
        });
        closeModal();
        if (typeof onCreated === "function") onCreated(created);
      } catch (e) {
        errEl.textContent = "保存失败：" + (e && e.message ? e.message : e);
        errEl.style.display = "block";
      }
    };

    el.classList.add("open");
    setTimeout(function () { var inp = el.querySelector("#hanThcName"); if (inp) inp.focus(); }, 60);
  }

  function openPhantasmFlavorModal(item, onSaved) {
    if (!item) return;
    var el = ensureModal();
    var initF = normalizeFlavor(item.customFlavor || { sweetness: 60, acidity: 30, milky: 10, fruity: 50, nutty: 0, freshness: 55 });
    var initName = String(item.name || "幻化糖块").trim();
    var initDesc = String(item.customFlavorDesc || "").trim();

    var slidersHtml = [
      ["sweetness", "甜度", initF.sweetness], ["acidity", "果酸", initF.acidity], ["milky", "奶香", initF.milky],
      ["fruity", "果香", initF.fruity], ["nutty", "坚果", initF.nutty], ["freshness", "清爽", initF.freshness]
    ].map(function (it) {
      return '<div class="han-thc-sl"><span>' + it[1] + '</span>' +
        '<input type="range" min="0" max="100" value="' + it[2] + '" data-fk="' + it[0] + '" />' +
        '<span data-fv="' + it[0] + '">' + it[2] + '</span></div>';
    }).join("");

    var presetsHtml = QUICK_PRESETS.map(function (p) {
      return '<button type="button" class="han-thc-chip" data-pid="' + p.id + '">' + p.label + '</button>';
    }).join("");

    el.innerHTML =
      '<div class="han-thc-card">' +
        '<div class="han-thc-head">' +
          '<div class="han-thc-title">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"></circle><path d="M9 12h6M12 9v6"></path></svg>' +
            '<span>为幻化糖块定味</span>' +
          '</div>' +
          '<button type="button" class="han-thc-close" id="hanThcCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-thc-body">' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-label">幻化糖块名称（将穿透给 AI 评鉴官）</label>' +
            '<input type="text" class="han-thc-input" id="hanThcPhName" maxlength="14" value="' + escHtml(initName) + '" placeholder="如：冰糖招财猫 / 糖霜辣条 / 蜜桃麻薯" />' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-label">快捷风味预设（一键填入六维）</label>' +
            '<div class="han-thc-presets" id="hanThcPresets">' + presetsHtml + '</div>' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-label">六维本味权重（实时驱动风味公式与 AI 自尝）</label>' +
            '<div class="han-thc-sliders">' + slidersHtml + '</div>' +
          '</div>' +
          '<div class="han-thc-field">' +
            '<label class="han-thc-label">自由风味特征词（选填，支持猎奇/跨界风味）</label>' +
            '<input type="text" class="han-thc-input" id="hanThcPhDesc" maxlength="40" value="' + escHtml(initDesc) + '" placeholder="如：外脆内糯、焦糖咸蛋黄、芥末呛鼻、老干妈辣香..." />' +
          '</div>' +
        '</div>' +
        '<div class="han-thc-foot">' +
          '<button type="button" class="han-thc-btn" id="hanThcCancelBtn">取消</button>' +
          '<button type="button" class="han-thc-btn primary" id="hanThcSaveBtn">应用风味</button>' +
        '</div>' +
      '</div>';

    el.querySelector("#hanThcCloseBtn").onclick = closeModal;
    el.querySelector("#hanThcCancelBtn").onclick = closeModal;
    el.querySelectorAll("input[data-fk]").forEach(function (r) {
      r.oninput = function () {
        var k = r.getAttribute("data-fk");
        var v = el.querySelector('span[data-fv="' + k + '"]');
        if (v) v.textContent = r.value;
      };
    });
    el.querySelectorAll("#hanThcPresets .han-thc-chip").forEach(function (btn) {
      btn.onclick = function () {
        var p = QUICK_PRESETS.find(function (x) { return x.id === btn.getAttribute("data-pid"); });
        if (!p) return;
        Object.keys(p.flavor).forEach(function (k) {
          var r = el.querySelector('input[data-fk="' + k + '"]');
          var v = el.querySelector('span[data-fv="' + k + '"]');
          if (r) r.value = p.flavor[k];
          if (v) v.textContent = String(p.flavor[k]);
        });
      };
    });
    el.querySelector("#hanThcSaveBtn").onclick = function () {
      var nameVal = String(el.querySelector("#hanThcPhName").value || "").trim() || initName;
      var descVal = String(el.querySelector("#hanThcPhDesc").value || "").trim();
      var fl = {};
      el.querySelectorAll("input[data-fk]").forEach(function (r) { fl[r.getAttribute("data-fk")] = Number(r.value) || 0; });
      item.name = nameVal;
      item.customFlavor = normalizeFlavor(fl);
      item.customFlavorDesc = descVal;
      closeModal();
      if (typeof onSaved === "function") onSaved(item);
    };

    el.classList.add("open");
    setTimeout(function () { var inp = el.querySelector("#hanThcPhName"); if (inp) inp.focus(); }, 60);
  }

  function attachDeleteBadge(cardEl, onDelete) {
    injectStyles();
    cardEl.style.position = "relative";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "han-thc-del-badge";
    btn.title = "删除此自定义食材";
    btn.innerHTML = '<svg width="8.5" height="8.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
    btn.onclick = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onDelete === "function") onDelete();
    };
    cardEl.appendChild(btn);
    return cardEl;
  }

  global.HanTanghuluCustomEngine = {
    version: VERSION,
    DB_NAME: DB_NAME,
    TOPPING_CATALOG: TOPPING_CATALOG,
    COATING_FLAVOR_MAP: COATING_FLAVOR_MAP,
    init: init,
    getAllCustomIngredients: getAllCustomIngredients,
    getCustomIngredientById: getCustomIngredientById,
    addCustomIngredient: addCustomIngredient,
    deleteCustomIngredient: deleteCustomIngredient,
    drawCustomIngredient: drawCustomIngredient,
    buildCustomFlavorContext: buildCustomFlavorContext,
    openCreateIngredientModal: openCreateIngredientModal,
    openPhantasmFlavorModal: openPhantasmFlavorModal,
    closeModal: closeModal,
    attachDeleteBadge: attachDeleteBadge
  };
})(typeof window !== "undefined" ? window : globalThis);

