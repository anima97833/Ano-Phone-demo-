/**
 * Milvus/han_cake_custom_engine.js
 * 「东汉工坊 · 蛋糕工坊（现代抹面版 & 东汉酥山版双版通用）」独立自定义原料与饰品引擎
 *
 * 核心能力（零改动 app.min.js，100% 零 Emoji，所有图片持久化至独立 IndexedDB）：
 * 1. 独立 IndexedDB：HanCakeCustomAssetsDB（v1），含 4 个 ObjectStore：
 *    - custom_sponges   （自定义蛋糕胚 / 东汉冰底，支持自由文本口感）
 *    - custom_fillings  （自定义夹心酱 kind='cream' & 夹心果粒 kind='fruit'，支持奇异自由文本口感）
 *    - custom_frostings （自定义外层抹面奶油 / 东汉淋浆，可同步用于裱花色，支持奇异自由文本口感）
 *    - custom_decors    （自定义顶面饰品：支持本地图片上传压缩入 IDB 或极简矢量造型 + 可选口感描述）
 * 2. 内存 Image 预加载缓存（imageCache），60fps Canvas 同步渲染零卡顿、导出海报无跨域缺失
 * 3. 统一新建/删除浮层表单 UI（支持任意非四维奇异口感，如氨水、臭豆腐、生蒜、芥末、老干妈等）
 * 4. 为 buildVisualCakeSnapshot 与 HanCakeSommelierEngine 提供统一自由风味穿透汇总 API
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanCakeCustomAssetsDB";
  var DB_VERSION = 1;
  var STORES = {
    sponges: "custom_sponges",
    fillings: "custom_fillings",
    frostings: "custom_frostings",
    decors: "custom_decors"
  };

  var cache = {
    initialized: false,
    db: null,
    sponges: [],
    fillings: [],
    frostings: [],
    decors: [],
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

  function hexShade(hex, pct) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return "#F2DFC6";
    var num = parseInt(m[1], 16);
    var r = (num >> 16) & 255;
    var g = (num >> 8) & 255;
    var b = num & 255;
    if (pct >= 0) {
      r = Math.round(r + (255 - r) * pct);
      g = Math.round(g + (255 - g) * pct);
      b = Math.round(b + (255 - b) * pct);
    } else {
      var k = 1 + pct;
      r = Math.round(r * k);
      g = Math.round(g * k);
      b = Math.round(b * k);
    }
    var toHex = function (v) { return Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"); };
    return "#" + toHex(r) + toHex(g) + toHex(b);
  }

  function genId(prefix) {
    return prefix + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  }

  // ==================== 1. IndexedDB 持久化层 ====================

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (cache.db) { resolve(cache.db); return; }
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          Object.keys(STORES).forEach(function (k) {
            var stName = STORES[k];
            if (!db.objectStoreNames.contains(stName)) {
              db.createObjectStore(stName, { keyPath: "id" });
            }
          });
        };
        req.onsuccess = function (ev) {
          cache.db = ev.target.result;
          resolve(cache.db);
        };
        req.onerror = function (ev) {
          reject(ev.target.error || new Error("IDB open failed"));
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function idbGetAll(storeName) {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
    });
  }

  function idbPut(storeName, record) {
    return openDB().then(function (db) {
      if (!db) return record;
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).put(record);
          tx.oncomplete = function () { resolve(record); };
          tx.onerror = function (ev) { reject(ev.target.error || new Error("IDB put failed")); };
        } catch (e) { reject(e); }
      });
    });
  }

  function idbDelete(storeName, id) {
    return openDB().then(function (db) {
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function preloadDecorImage(record) {
    if (!record || !record.id || !record.imageDataUrl || typeof Image === "undefined") return Promise.resolve(null);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        cache.imageCache[record.id] = img;
        resolve(img);
      };
      img.onerror = function () { resolve(null); };
      img.src = record.imageDataUrl;
    });
  }

  async function init() {
    if (cache.initialized) return getSnapshot();
    var results = await Promise.all([
      idbGetAll(STORES.sponges),
      idbGetAll(STORES.fillings),
      idbGetAll(STORES.frostings),
      idbGetAll(STORES.decors)
    ]);
    cache.sponges = (results[0] || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    cache.fillings = (results[1] || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    cache.frostings = (results[2] || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    cache.decors = (results[3] || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    await Promise.all(cache.decors.map(preloadDecorImage));
    cache.initialized = true;
    return getSnapshot();
  }

  function getSnapshot() {
    return {
      sponges: cache.sponges.slice(),
      fillingCreams: cache.fillings.filter(function (x) { return x && x.kind === "cream"; }),
      fillingFruits: cache.fillings.filter(function (x) { return x && x.kind === "fruit"; }),
      frostings: cache.frostings.slice(),
      decors: cache.decors.slice()
    };
  }

  // ==================== 2. 增删查 API ====================

  async function addCustomSponge(input) {
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入名称");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#F5DFB8";
    var record = {
      id: genId("custom_sponge"),
      isCustom: true,
      name: name,
      color: color,
      top: hexShade(color, 0.22),
      sideTop: color,
      sideBot: hexShade(color, -0.16),
      crust: hexShade(color, -0.34),
      tasteDesc: String((input && input.tasteDesc) || "").trim().slice(0, 80),
      createdAt: Date.now()
    };
    await idbPut(STORES.sponges, record);
    cache.sponges.unshift(record);
    return record;
  }

  async function deleteCustomSponge(id) {
    await idbDelete(STORES.sponges, id);
    cache.sponges = cache.sponges.filter(function (x) { return x.id !== id; });
  }

  async function addCustomFilling(input) {
    var kind = input && input.kind === "fruit" ? "fruit" : "cream";
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入名称");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#D86A5C";
    var record = {
      id: genId(kind === "fruit" ? "custom_fruit" : "custom_cream"),
      isCustom: true,
      kind: kind,
      name: name,
      color: color,
      cream: hexShade(color, 0.78),
      jam: color,
      tasteDesc: String((input && input.tasteDesc) || "").trim().slice(0, 80),
      createdAt: Date.now()
    };
    await idbPut(STORES.fillings, record);
    cache.fillings.unshift(record);
    return record;
  }

  async function deleteCustomFilling(id) {
    await idbDelete(STORES.fillings, id);
    cache.fillings = cache.fillings.filter(function (x) { return x.id !== id; });
  }

  async function addCustomFrosting(input) {
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入名称");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#F5D0C5";
    var record = {
      id: genId("custom_frost"),
      isCustom: true,
      name: name,
      color: color,
      light: hexShade(color, 0.36),
      mid: color,
      dark: hexShade(color, -0.22),
      shade: hexShade(color, -0.15),
      tasteDesc: String((input && input.tasteDesc) || "").trim().slice(0, 80),
      createdAt: Date.now()
    };
    await idbPut(STORES.frostings, record);
    cache.frostings.unshift(record);
    return record;
  }

  async function deleteCustomFrosting(id) {
    await idbDelete(STORES.frostings, id);
    cache.frostings = cache.frostings.filter(function (x) { return x.id !== id; });
  }

  function compressImageFileToPng(file, maxDim) {
    var limit = maxDim || 240;
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error("未选择图片")); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var scale = Math.min(1, limit / Math.max(img.width || 1, img.height || 1));
          var w = Math.max(24, Math.round((img.width || limit) * scale));
          var h = Math.max(24, Math.round((img.height || limit) * scale));
          var c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          var cx = c.getContext("2d");
          cx.clearRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          try {
            resolve(c.toDataURL("image/png"));
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = function () { reject(new Error("图片解码失败")); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error("文件读取失败")); };
      reader.readAsDataURL(file);
    });
  }

  async function addCustomDecor(input) {
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入饰品名称");
    var shape = (input && input.shape) || (input && input.imageDataUrl ? "image" : "badge");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#C85A4B";
    var record = {
      id: genId("custom_decor"),
      isCustom: true,
      category: "custom",
      name: name,
      shape: shape,
      color: color,
      imageDataUrl: (input && input.imageDataUrl) ? String(input.imageDataUrl) : "",
      tasteDesc: String((input && input.tasteDesc) || "").trim().slice(0, 80),
      createdAt: Date.now()
    };
    await idbPut(STORES.decors, record);
    cache.decors.unshift(record);
    if (record.imageDataUrl) {
      await preloadDecorImage(record);
    }
    return record;
  }

  async function deleteCustomDecor(id) {
    await idbDelete(STORES.decors, id);
    cache.decors = cache.decors.filter(function (x) { return x.id !== id; });
    delete cache.imageCache[id];
  }

  function getCustomDecorById(id) {
    if (!id) return null;
    for (var i = 0; i < cache.decors.length; i++) {
      if (cache.decors[i].id === id) return cache.decors[i];
    }
    return null;
  }

  function getCustomItemById(id) {
    if (!id) return null;
    var lists = [cache.sponges, cache.fillings, cache.frostings, cache.decors];
    for (var l = 0; l < lists.length; l++) {
      var arr = lists[l];
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].id === id) return arr[i];
      }
    }
    return null;
  }

  // ==================== 3. 自定义装饰 Canvas 渲染（严防串台内置饰品） ====================

  function drawCustomDecor(ctx, typeId, x, y, scale, rot, fallbackDef) {
    var def = getCustomDecorById(typeId) || (fallbackDef && fallbackDef.isCustom ? fallbackDef : null);
    if (!def) return false;
    var sc = Number(scale) || 1;
    var r = 22 * sc;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);

    var img = cache.imageCache[def.id];
    if (def.shape === "image" && img && img.complete && img.naturalWidth > 0) {
      var ratio = img.naturalWidth / img.naturalHeight;
      var dw = r * 2.25;
      var dh = dw / ratio;
      if (dh > r * 2.25) { dh = r * 2.25; dw = dh * ratio; }
      ctx.shadowColor = "rgba(45,28,18,0.22)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      return true;
    }

    var col = def.color || "#C85A4B";
    var hi = hexShade(col, 0.38);
    var lo = hexShade(col, -0.26);
    ctx.shadowColor = "rgba(45,28,18,0.2)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2.5;

    if (def.shape === "star") {
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var ang = (i * Math.PI) / 5 - Math.PI / 2;
        var rad = i % 2 === 0 ? r * 0.96 : r * 0.44;
        if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = hi;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (def.shape === "petal") {
      for (var p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.46, r * 0.34, r * 0.48, 0, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = "#F6D377";
      ctx.fill();
    } else if (def.shape === "cube") {
      ctx.fillStyle = col;
      ctx.strokeStyle = lo;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44, r * 0.24) : ctx.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hi;
      ctx.fillRect(-r * 0.48, -r * 0.48, r * 0.4, r * 0.22);
    } else {
      // badge / medallion
      var grad = ctx.createRadialGradient(-r * 0.25, -r * 0.28, r * 0.1, 0, 0, r * 0.92);
      grad.addColorStop(0, hi);
      grad.addColorStop(0.7, col);
      grad.addColorStop(1, lo);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,250,240,0.75)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "#FFFBF4";
      ctx.font = "bold " + Math.max(9, Math.round(r * 0.54)) + "px 'PingFang SC',serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(def.name || "饰").slice(0, 2), 0, 1);
    }

    ctx.restore();
    return true;
  }

  function createCustomDecorThumbCanvas(def) {
    var c = document.createElement("canvas");
    c.width = 76;
    c.height = 76;
    c.style.width = "38px";
    c.style.height = "38px";
    var cx = c.getContext("2d");
    drawCustomDecor(cx, def.id, 38, 38, 1.32, 0, def);
    return c;
  }

  // ==================== 4. 自由文本风味穿透汇总 API ====================

  function buildCustomTasteContextForCake(state) {
    if (!state) return "";
    var notes = [];
    var seen = {};
    var pushNote = function (label, item) {
      if (!item) return;
      var desc = String(item.tasteDesc || "").trim();
      if (!desc && item.id) {
        var found = getCustomItemById(item.id);
        if (found && found.tasteDesc) desc = String(found.tasteDesc).trim();
      }
      if (!desc) return;
      var key = label + ":" + (item.name || "") + ":" + desc;
      if (seen[key]) return;
      seen[key] = true;
      notes.push(label + "「" + (item.name || "自定") + "」(" + desc + ")");
    };

    pushNote("自定义底胚", state.spongeFlavor);
    if (Array.isArray(state.fillings)) {
      state.fillings.forEach(function (fl, idx) {
        if (!fl) return;
        pushNote("第" + (idx + 1) + "层夹心酱", fl.cream);
        if (Array.isArray(fl.chunks) && fl.chunks.length > 0) {
          pushNote("第" + (idx + 1) + "层夹心粒×" + fl.chunks.length, fl.fruit);
        }
      });
    }
    pushNote("自定义外层奶油", state.frostingColor);
    pushNote("自定义裱花奶油", state.pipingColor);

    if (Array.isArray(state.decorations)) {
      var decMap = {};
      state.decorations.forEach(function (d) {
        if (!d) return;
        var def = getCustomDecorById(d.type);
        if (def && def.tasteDesc) {
          decMap[def.id] = { def: def, count: (decMap[def.id] ? decMap[def.id].count : 0) + 1 };
        }
      });
      Object.keys(decMap).forEach(function (k) {
        var entry = decMap[k];
        pushNote("自定义顶面饰品×" + entry.count, entry.def);
      });
    }
    return notes.join("；");
  }

  // ==================== 5. 零 Emoji 新建自定义弹窗 UI ====================

  function injectStyles() {
    if (uiState.styleInjected || typeof document === "undefined") return;
    uiState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-cake-custom-style";
    st.textContent =
      ".han-cc-overlay{position:fixed;inset:0;z-index:950;background:rgba(32,22,16,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;opacity:0;pointer-events:none;transition:opacity .18s ease;}" +
      ".han-cc-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-cc-dialog{width:100%;max-width:360px;background:#FBF7EF;border:1.5px solid #D3A86A;border-radius:18px;box-shadow:0 16px 40px rgba(24,14,8,0.38);color:#38261C;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',sans-serif;}" +
      ".han-cc-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.3);background:#F5ECDD;font-size:14px;font-weight:800;}" +
      ".han-cc-close{width:26px;height:26px;border-radius:50%;border:1px solid rgba(140,104,72,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-cc-body{padding:13px 14px;display:flex;flex-direction:column;gap:10px;max-height:72vh;overflow-y:auto;}" +
      ".han-cc-field{display:flex;flex-direction:column;gap:4px;}" +
      ".han-cc-label{font-size:11.5px;font-weight:700;color:#6D5242;}" +
      ".han-cc-input,.han-cc-textarea{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#332218;font-size:12.5px;font-family:inherit;outline:none;}" +
      ".han-cc-textarea{min-height:58px;resize:vertical;}" +
      ".han-cc-row{display:flex;align-items:center;gap:10px;}" +
      ".han-cc-color{width:46px;height:34px;border:none;border-radius:8px;cursor:pointer;background:transparent;padding:0;}" +
      ".han-cc-shapes{display:flex;gap:6px;flex-wrap:wrap;}" +
      ".han-cc-shape-btn{padding:5px 10px;border-radius:999px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#5D4436;font-size:11.5px;font-weight:700;cursor:pointer;}" +
      ".han-cc-shape-btn.active{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-cc-preview{width:64px;height:64px;border-radius:12px;border:1px dashed #C89B4B;background:#FFFDF8;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto;}" +
      ".han-cc-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.28);background:#F5ECDD;}" +
      ".han-cc-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #C89B4B;background:#FFFDF9;color:#5D4436;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-cc-btn.primary{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-cc-del-badge{position:absolute;top:2px;right:2px;width:16px;height:16px;border-radius:50%;border:none;background:rgba(166,52,42,0.88);color:#FFF;font-size:10px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:4;padding:0;}" +
      ".han-cc-add-card{border-style:dashed !important;border-color:#C89B4B !important;background:rgba(255,250,240,0.85) !important;}";
    document.head.appendChild(st);
  }

  function closeModal() {
    if (uiState.modalEl) uiState.modalEl.classList.remove("open");
  }

  function openCreateModal(opts) {
    injectStyles();
    var kind = (opts && opts.kind) || "frosting"; // sponge | filling_cream | filling_fruit | frosting | decor
    var edition = (opts && opts.edition) || "modern";
    var onCreated = opts && opts.onCreated;

    var titleMap = {
      sponge: edition === "han" ? "新增自定冰底 / 糕胚" : "新增自定蛋糕胚",
      filling_cream: edition === "han" ? "新增自定夹心蜜沙 / 凝酪" : "新增自定夹心果酱",
      filling_fruit: edition === "han" ? "新增自定夹心仙果 / 奇料" : "新增自定夹心果粒 / 奇料",
      frosting: edition === "han" ? "新增自定酥酪 / 淋浆" : "新增自定抹面奶油",
      decor: "新增自定顶面饰品"
    };

    var namePlaceholderMap = {
      sponge: "例：抹茶黑巧胚 / 椒盐大蒜胚",
      filling_cream: "例：海盐焦糖酱 / 芥末臭豆腐酱",
      filling_fruit: "例：爆浆芒果丁 / 生蒜瓣 / 皮蛋丁",
      frosting: "例：开心果生乳 / 高浓氨水味奶油",
      decor: "例：金箔桂花 / 整颗生蒜 / 专属贴图"
    };

    if (!uiState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-cc-overlay";
      ov.id = "hanCakeCustomModal";
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      document.body.appendChild(ov);
      uiState.modalEl = ov;
    }

    var isDecor = kind === "decor";
    var selectedShape = "badge";
    var uploadedImageDataUrl = "";

    uiState.modalEl.innerHTML =
      '<div class="han-cc-dialog" role="dialog" aria-modal="true">' +
        '<div class="han-cc-head">' +
          '<span>' + escHtml(titleMap[kind] || "新增自定原料") + '</span>' +
          '<button type="button" class="han-cc-close" id="hanCcCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-cc-body">' +
          '<div class="han-cc-field">' +
            '<label class="han-cc-label">名称（1~12字）</label>' +
            '<input class="han-cc-input" id="hanCcName" maxlength="12" placeholder="' + escHtml(namePlaceholderMap[kind] || "") + '" />' +
          '</div>' +
          '<div class="han-cc-field">' +
            '<label class="han-cc-label">主色泽</label>' +
            '<div class="han-cc-row">' +
              '<input type="color" class="han-cc-color" id="hanCcColor" value="#D97A64" />' +
              '<span style="font-size:11.5px;color:#7D6252;">将自动生成高光与阴影渐变</span>' +
            '</div>' +
          '</div>' +
          (isDecor ? (
            '<div class="han-cc-field">' +
              '<label class="han-cc-label">外观形式（支持上传本地图片存 IndexedDB）</label>' +
              '<div class="han-cc-shapes" id="hanCcShapes">' +
                '<button type="button" class="han-cc-shape-btn active" data-shape="badge">圆章</button>' +
                '<button type="button" class="han-cc-shape-btn" data-shape="petal">花瓣</button>' +
                '<button type="button" class="han-cc-shape-btn" data-shape="star">星芒</button>' +
                '<button type="button" class="han-cc-shape-btn" data-shape="cube">方糖</button>' +
                '<button type="button" class="han-cc-shape-btn" data-shape="image">上传图片</button>' +
              '</div>' +
              '<div class="han-cc-row" id="hanCcImgRow" style="display:none;margin-top:6px;">' +
                '<div class="han-cc-preview" id="hanCcPreview"><span style="font-size:10.5px;color:#8D7462;">待选图</span></div>' +
                '<div style="flex:1;display:flex;flex-direction:column;gap:5px;">' +
                  '<input type="file" id="hanCcFile" accept="image/*" style="font-size:11.5px;max-width:100%;" />' +
                  '<span style="font-size:10.5px;color:#8D7462;">自动压缩至 240px 透明 PNG 存入 IndexedDB</span>' +
                '</div>' +
              '</div>' +
            '</div>'
          ) : '') +
          '<div class="han-cc-field">' +
            '<label class="han-cc-label">风味 / 口感自由描述（可填任意酸甜苦辣臭或猎奇设定）</label>' +
            '<textarea class="han-cc-textarea" id="hanCcTaste" maxlength="80" placeholder="例：丝滑焦糖微咸回甘；或：刺鼻氨水味入口烧喉、爆辣生蒜呛鼻…评酒/甜点评鉴官与名士都会真实尝出来"></textarea>' +
          '</div>' +
          '<div id="hanCcErr" style="font-size:11.5px;color:#B83A2D;display:none;"></div>' +
        '</div>' +
        '<div class="han-cc-foot">' +
          '<button type="button" class="han-cc-btn" id="hanCcCancelBtn">取消</button>' +
          '<button type="button" class="han-cc-btn primary" id="hanCcSaveBtn">保存并使用</button>' +
        '</div>' +
      '</div>';

    var el = uiState.modalEl;
    el.querySelector("#hanCcCloseBtn").onclick = closeModal;
    el.querySelector("#hanCcCancelBtn").onclick = closeModal;

    if (isDecor) {
      var imgRow = el.querySelector("#hanCcImgRow");
      var previewBox = el.querySelector("#hanCcPreview");
      el.querySelectorAll(".han-cc-shape-btn").forEach(function (btn) {
        btn.onclick = function () {
          el.querySelectorAll(".han-cc-shape-btn").forEach(function (b) { b.classList.remove("active"); });
          btn.classList.add("active");
          selectedShape = btn.getAttribute("data-shape") || "badge";
          imgRow.style.display = selectedShape === "image" ? "flex" : "none";
        };
      });
      var fileInput = el.querySelector("#hanCcFile");
      fileInput.onchange = async function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) return;
        try {
          uploadedImageDataUrl = await compressImageFileToPng(f, 240);
          previewBox.innerHTML = '<img src="' + uploadedImageDataUrl + '" style="max-width:100%;max-height:100%;object-fit:contain;" />';
        } catch (err) {
          var errEl = el.querySelector("#hanCcErr");
          errEl.textContent = "图片处理失败：" + (err && err.message ? err.message : err);
          errEl.style.display = "block";
        }
      };
    }

    el.querySelector("#hanCcSaveBtn").onclick = async function () {
      var nameVal = String(el.querySelector("#hanCcName").value || "").trim();
      var colorVal = String(el.querySelector("#hanCcColor").value || "#D97A64");
      var tasteVal = String(el.querySelector("#hanCcTaste").value || "").trim();
      var errEl = el.querySelector("#hanCcErr");
      errEl.style.display = "none";

      if (!nameVal) {
        errEl.textContent = "请先填写名称";
        errEl.style.display = "block";
        return;
      }
      if (isDecor && selectedShape === "image" && !uploadedImageDataUrl) {
        errEl.textContent = "请先选择一张图片，或改选矢量造型";
        errEl.style.display = "block";
        return;
      }

      try {
        var created = null;
        if (kind === "sponge") {
          created = await addCustomSponge({ name: nameVal, color: colorVal, tasteDesc: tasteVal });
        } else if (kind === "filling_cream") {
          created = await addCustomFilling({ kind: "cream", name: nameVal, color: colorVal, tasteDesc: tasteVal });
        } else if (kind === "filling_fruit") {
          created = await addCustomFilling({ kind: "fruit", name: nameVal, color: colorVal, tasteDesc: tasteVal });
        } else if (kind === "frosting") {
          created = await addCustomFrosting({ name: nameVal, color: colorVal, tasteDesc: tasteVal });
        } else {
          created = await addCustomDecor({
            name: nameVal,
            shape: selectedShape,
            color: colorVal,
            imageDataUrl: selectedShape === "image" ? uploadedImageDataUrl : "",
            tasteDesc: tasteVal
          });
        }
        closeModal();
        if (typeof onCreated === "function") onCreated(created);
      } catch (e) {
        errEl.textContent = "保存失败：" + (e && e.message ? e.message : e);
        errEl.style.display = "block";
      }
    };

    el.classList.add("open");
    setTimeout(function () {
      var nameInput = el.querySelector("#hanCcName");
      if (nameInput) nameInput.focus();
    }, 60);
  }

  function createAddCardElement(labelText, onClick) {
    injectStyles();
    var card = document.createElement("div");
    card.className = "option-card han-cc-add-card";
    var icon = document.createElement("div");
    icon.className = "swatch-circle";
    icon.style.cssText = "display:flex;align-items:center;justify-content:center;background:#FFF8EC;border:1.5px dashed #C89B4B;color:#A8513E;";
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>';
    var lbl = document.createElement("span");
    lbl.className = "option-name";
    lbl.textContent = labelText || "新增自定";
    card.append(icon, lbl);
    card.onclick = onClick;
    return card;
  }

  function attachDeleteBadge(cardEl, onDelete) {
    injectStyles();
    cardEl.style.position = "relative";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "han-cc-del-badge";
    btn.title = "删除此自定义项";
    btn.innerHTML = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
    btn.onclick = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onDelete === "function") onDelete();
    };
    cardEl.appendChild(btn);
    return cardEl;
  }

  global.HanCakeCustomEngine = {
    version: VERSION,
    DB_NAME: DB_NAME,
    init: init,
    getSnapshot: getSnapshot,
    addCustomSponge: addCustomSponge,
    deleteCustomSponge: deleteCustomSponge,
    addCustomFilling: addCustomFilling,
    deleteCustomFilling: deleteCustomFilling,
    addCustomFrosting: addCustomFrosting,
    deleteCustomFrosting: deleteCustomFrosting,
    addCustomDecor: addCustomDecor,
    deleteCustomDecor: deleteCustomDecor,
    getCustomDecorById: getCustomDecorById,
    getCustomItemById: getCustomItemById,
    drawCustomDecor: drawCustomDecor,
    createCustomDecorThumbCanvas: createCustomDecorThumbCanvas,
    buildCustomTasteContextForCake: buildCustomTasteContextForCake,
    openCreateModal: openCreateModal,
    closeModal: closeModal,
    createAddCardElement: createAddCardElement,
    attachDeleteBadge: attachDeleteBadge
  };
})(typeof window !== "undefined" ? window : globalThis);

