/**
 * Milvus/han_drink_custom_engine.js
 * 「东汉工坊 · 饮品工坊：自定义酒液（自由口感）& 自定义点睛饰品（IndexedDB 独立存储）」独立引擎
 *
 * 架构红线：
 * 1. 独立 IndexedDB（HanDrinkCustomAssetsDB）存储自定义酒液与高清透明 PNG 饰品，零占用 localStorage 图片配额
 * 2. 内存镜像缓存 + imageCache 预热，保证 60fps 流体动画纯同步绘制、零卡顿
 * 3. 酒液支持完全自由文本口感（雅致风味或氨水/臭卤水/暗黑炼金等任意奇葩口感均可），直通名士 AI 品鉴
 * 4. 全程零 Emoji（手绘简约 SVG）、0 行改动 Milvus/app.min.js
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.HanDrinkCustomEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "HanDrinkCustomAssetsDB";
  var DB_VERSION = 2;
  var STORE_WINES = "custom_wines";
  var STORE_GARNISHES = "custom_garnishes";
  var STORE_MUDDLES = "custom_muddles";
  var MAX_CUSTOM_WINES = 24;
  var MAX_CUSTOM_GARNISHES = 24;
  var MAX_CUSTOM_MUDDLES = 24;
  var MAX_IMG_EDGE = 320;
  var WINE_MODAL_ID = "han-drink-custom-wine-modal";
  var GARNISH_MODAL_ID = "han-drink-custom-garnish-modal";
  var MUDDLE_MODAL_ID = "han-drink-custom-muddle-modal";

  var _winesCache = [];
  var _garnishesCache = [];
  var _muddlesCache = [];
  var _imageCache = new Map();
  var _readyCallbacks = [];
  var _initialized = false;

  var MUDDLE_TASTE_PRESETS = [
    { label: "清甜果肉", desc: "新鲜果肉捣出清甜汁水，果香浓郁" },
    { label: "冰爽薄荷", desc: "捣碎后释放强烈冰凉薄荷气息，清脑提神" },
    { label: "生拍蒜瓣", desc: "生拍大蒜捣汁，辛辣刺鼻满口蒜香直冲天灵盖" },
    { label: "臭豆腐块", desc: "发酵臭豆腐捣烂成泥，一捣满室奇臭令人窒息" },
    { label: "朝天椒碎", desc: "捣碎的红朝天椒，入口爆辣烧喉眼泪直流" },
    { label: "麻香花椒", desc: "鲜花椒粒捣出浓郁椒麻油，喝一口嘴唇发麻" },
    { label: "苦涩草根", desc: "生药草根捣出的深色苦汁，苦得舌根发紧" },
    { label: "老陈醋冻", desc: "陈年老醋凝冻捣化，酸得牙根发软" }
  ];

  var COLOR_SWATCHES = [
    { hex: "#C84B31", name: "朱砂" },
    { hex: "#E5A22E", name: "琥珀" },
    { hex: "#6B9E78", name: "青岚" },
    { hex: "#E8A0A8", name: "桃夭" },
    { hex: "#5A6EA8", name: "靛青" },
    { hex: "#8B4A8B", name: "琉璃紫" },
    { hex: "#93C572", name: "荧绿" },
    { hex: "#4D5B47", name: "苦艾墨绿" },
    { hex: "#D9E4E8", name: "冷霜白" },
    { hex: "#3B322C", name: "松烟墨" }
  ];

  var TASTE_PRESETS = [
    { label: "清甜回甘", desc: "入口清甜温润，尾调带浅浅花蜜回甘" },
    { label: "酸冽生津", desc: "酸爽清冽，入喉冰凉解腻" },
    { label: "花果馥郁", desc: "香气扑鼻，果韵绵长微醺" },
    { label: "醇厚烈酒", desc: "酒劲猛烈，入喉灼热后劲十足" },
    { label: "苦涩药汤", desc: "浓重苦涩草药味，像连喝三碗黑药汤" },
    { label: "刺鼻氨水", desc: "刺鼻氨水味扑面而来，入口呛辣发涩令人窒息" },
    { label: "诡异发臭", desc: "发酵臭卤水般的奇异酸臭，闻之令人退避三舍" },
    { label: "辛辣呛喉", desc: "胡椒芥末般直冲天灵盖的呛鼻辛辣" },
    { label: "暗黑炼金", desc: "带微弱铁锈与硫磺气的神秘炼金药剂口感" }
  ];

  var DENSITY_PRESETS = [
    { id: "heavy", density: 1.30, label: "重·沉底" },
    { id: "mid", density: 1.06, label: "中·悬融" },
    { id: "light", density: 0.92, label: "轻·浮层" },
    { id: "top", density: 0.85, label: "最轻·飘浮" }
  ];

  var VECTOR_SHAPES = [
    { id: "blossom", name: "花瓣花枝" },
    { id: "citrus", name: "鲜果切片" },
    { id: "berries", name: "浆果串珠" },
    { id: "jade_pendant", name: "玉佩吊坠" },
    { id: "paper_tag", name: "题字纸签" },
    { id: "gold_foil", name: "金箔星屑" },
    { id: "ribbon", name: "丝带蝴蝶结" },
    { id: "fan", name: "小巧折扇" },
    { id: "crescent", name: "弯月云纹" },
    { id: "leaf", name: "翠叶嫩芽" }
  ];

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hexToRgb(hex) {
    var clean = String(hex || "#C84B31").replace("#", "").trim();
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    if (!/^[0-9a-f]{6}$/i.test(clean)) clean = "C84B31";
    var num = parseInt(clean, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    var clamp = function (v) { return Math.max(0, Math.min(255, Math.round(v))); };
    return "#" + [clamp(r), clamp(g), clamp(b)].map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }

  function deriveBottleColor(hex) {
    var c = hexToRgb(hex);
    return rgbToHex(c.r * 0.45, c.g * 0.45, c.b * 0.45);
  }

  function deriveLabelColor(hex) {
    var c = hexToRgb(hex);
    return rgbToHex(c.r * 0.16 + 215, c.g * 0.16 + 210, c.b * 0.16 + 200);
  }

  function estimateRadarFlavor(tasteDesc, density) {
    var t = String(tasteDesc || "");
    var sweet = /甜|蜜|糖|桃|荔枝|桂花/.test(t) ? 0.72 : (/苦|氨|臭|涩|辣/.test(t) ? 0.05 : 0.25);
    var sour = /酸|梅|柠|橘|卤|发酵|醋/.test(t) ? 0.70 : 0.18;
    var floral = /花|茶|香|草|兰|荷/.test(t) ? 0.68 : (/臭|氨|硫磺|铁锈/.test(t) ? 0.08 : 0.28);
    var abv = /烈|呛|氨|酒劲|辣|毒|炼金/.test(t) ? 0.78 : (density <= 0.88 ? 0.72 : 0.22);
    return { sweet: sweet, sour: sour, floral: floral, abv: abv };
  }

  // ==================== 1. 独立 IndexedDB 存储 ====================

  function openAssetsDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error("IndexedDB 不可用"));
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_WINES)) {
          db.createObjectStore(STORE_WINES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_GARNISHES)) {
          db.createObjectStore(STORE_GARNISHES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_MUDDLES)) {
          db.createObjectStore(STORE_MUDDLES, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开自定义素材库失败")); };
    });
  }

  async function idbGetAll(storeName) {
    try {
      var db = await openAssetsDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(storeName, "readonly");
        var req = tx.objectStore(storeName).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
    } catch (_) {
      return [];
    }
  }

  async function idbPut(storeName, record) {
    try {
      var db = await openAssetsDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(record);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function idbDelete(storeName, id) {
    try {
      var db = await openAssetsDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function warmGarnishImage(g) {
    if (!g || g.kind !== "image" || !g.imageDataUrl || typeof global.Image !== "function") return;
    if (_imageCache.has(g.id)) return;
    var img = new global.Image();
    img.onload = function () {
      _imageCache.set(g.id, img);
      _readyCallbacks.forEach(function (fn) { try { fn(); } catch (_) {} });
    };
    img.src = g.imageDataUrl;
  }

  async function init(onReady) {
    if (typeof onReady === "function") _readyCallbacks.push(onReady);
    if (_initialized) {
      if (typeof onReady === "function") try { onReady(); } catch (_) {}
      return { wines: _winesCache, garnishes: _garnishesCache };
    }
    _initialized = true;
    var wines = await idbGetAll(STORE_WINES);
    var garnishes = await idbGetAll(STORE_GARNISHES);
    var muddles = await idbGetAll(STORE_MUDDLES);
    _winesCache = wines.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
    _garnishesCache = garnishes.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
    _muddlesCache = muddles.sort(function (a, b) { return Number(b.createdAt || 0) - Number(a.createdAt || 0); });
    _garnishesCache.forEach(warmGarnishImage);
    _readyCallbacks.forEach(function (fn) { try { fn(); } catch (_) {} });
    return { wines: _winesCache, garnishes: _garnishesCache, muddles: _muddlesCache };
  }

  // ==================== 2. 自定义酒液 CRUD ====================

  function getCustomWines() {
    return _winesCache.slice();
  }

  function getCustomWineByName(name) {
    var target = String(name || "").trim();
    if (!target) return null;
    return _winesCache.find(function (w) { return w && w.name === target; }) || null;
  }

  async function saveCustomWine(input) {
    if (_winesCache.length >= MAX_CUSTOM_WINES) {
      throw new Error("最多可保存 " + MAX_CUSTOM_WINES + " 款自定义酒液，请先删除旧酒液");
    }
    var o = input || {};
    var name = String(o.name || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入酒液名称");
    var color = /^#[0-9a-f]{3,6}$/i.test(String(o.color || "")) ? String(o.color) : "#C84B31";
    var alpha = Math.max(0.45, Math.min(0.96, Number(o.alpha) || 0.82));
    var density = Math.max(0.80, Math.min(1.40, Number(o.density) || 1.06));
    var tasteDesc = String(o.tasteDesc || "").trim().slice(0, 60) || "独门秘酿风味";
    var shortTag = String(o.tag || "").trim().slice(0, 10);
    if (!shortTag) {
      var densPrefix = density >= 1.2 ? "重" : (density <= 0.88 ? "最轻" : (density <= 0.96 ? "轻" : "中"));
      shortTag = densPrefix + "·" + tasteDesc.slice(0, 3);
    }
    var radar = estimateRadarFlavor(tasteDesc, density);
    var rec = {
      id: "cw_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      name: name,
      color: color,
      alpha: alpha,
      density: density,
      bottle: deriveBottleColor(color),
      label: deriveLabelColor(color),
      tag: shortTag,
      tasteDesc: tasteDesc,
      sweet: radar.sweet,
      sour: radar.sour,
      floral: radar.floral,
      abv: radar.abv,
      createdAt: Date.now()
    };
    _winesCache.unshift(rec);
    await idbPut(STORE_WINES, rec);
    return rec;
  }

  async function deleteCustomWine(id) {
    var sid = String(id || "");
    var before = _winesCache.length;
    _winesCache = _winesCache.filter(function (w) { return String(w.id) !== sid; });
    await idbDelete(STORE_WINES, sid);
    return _winesCache.length < before;
  }

  function buildCustomTasteContextForPourLog(pourLog) {
    if (!pourLog || typeof pourLog !== "object") return "";
    var notes = [];
    Object.keys(pourLog).forEach(function (wName) {
      var found = getCustomWineByName(wName);
      if (found && found.tasteDesc) {
        notes.push(found.name + "（真实口感与气味：" + found.tasteDesc + "）");
      }
    });
    return notes.join("；");
  }

  // ==================== 2.5 自定义捣料（冰料）CRUD ====================

  function deriveJuiceColor(hex) {
    var c = hexToRgb(hex);
    return rgbToHex(Math.min(255, c.r + 24), Math.min(255, c.g + 24), Math.min(255, c.b + 24));
  }

  function getCustomMuddles() {
    return _muddlesCache.slice();
  }

  async function saveCustomMuddle(input) {
    if (_muddlesCache.length >= MAX_CUSTOM_MUDDLES) {
      throw new Error("最多可保存 " + MAX_CUSTOM_MUDDLES + " 款自定义捣料，请先删除旧捣料");
    }
    var o = input || {};
    var name = String(o.name || "").trim().slice(0, 10);
    if (!name) throw new Error("请输入捣料名称");
    var color = /^#[0-9a-f]{3,6}$/i.test(String(o.color || "")) ? String(o.color) : "#86B856";
    var tasteDesc = String(o.tasteDesc || "").trim().slice(0, 60) || "独门特制捣料";
    var radar = estimateRadarFlavor(tasteDesc, 1.0);
    var rec = {
      id: "cm_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      name: name,
      color: color,
      juice: deriveJuiceColor(color),
      tasteDesc: tasteDesc,
      sub: tasteDesc.slice(0, 4),
      sweet: radar.sweet * 0.45,
      sour: radar.sour * 0.45,
      floral: radar.floral * 0.45,
      createdAt: Date.now()
    };
    _muddlesCache.unshift(rec);
    await idbPut(STORE_MUDDLES, rec);
    return rec;
  }

  async function deleteCustomMuddle(id) {
    var sid = String(id || "");
    var before = _muddlesCache.length;
    _muddlesCache = _muddlesCache.filter(function (m) { return String(m.id) !== sid; });
    await idbDelete(STORE_MUDDLES, sid);
    return _muddlesCache.length < before;
  }

  function buildCustomMuddleContext(muddleItems) {
    if (!Array.isArray(muddleItems) || muddleItems.length === 0) return "";
    var seen = {};
    var notes = [];
    muddleItems.forEach(function (m) {
      if (!m || !m.name) return;
      var desc = m.tasteDesc;
      if (!desc) {
        var found = _muddlesCache.find(function (x) { return x && (x.id === m.id || x.name === m.name); });
        if (found) desc = found.tasteDesc;
      }
      if (desc && !seen[m.name]) {
        seen[m.name] = true;
        notes.push(m.name + "（杯底捣碎口感：" + desc + "）");
      }
    });
    return notes.join("；");
  }

  function openCreateMuddleModal(opts) {
    if (!global.document || !global.document.body) return;
    var o = opts || {};
    var old = global.document.getElementById(MUDDLE_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var state = {
      name: "",
      color: "#86B856",
      tasteDesc: ""
    };

    var mask = global.document.createElement("div");
    mask.id = MUDDLE_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100200;background:rgba(28,22,18,0.58);backdrop-filter:blur(4px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;";

    function render() {
      var swatchHtml = COLOR_SWATCHES.map(function (sw) {
        var active = sw.hex.toLowerCase() === state.color.toLowerCase();
        return '<button type="button" data-msw="' + sw.hex + '" title="' + sw.name + '" style="width:24px;height:24px;border-radius:999px;background:' + sw.hex + ';border:' + (active ? "2.5px solid #2C241D" : "1.5px solid rgba(0,0,0,0.14)") + ';cursor:pointer;padding:0;"></button>';
      }).join("");

      var presetHtml = MUDDLE_TASTE_PRESETS.map(function (tp, idx) {
        return '<button type="button" data-mtp="' + idx + '" style="padding:4px 8px;border-radius:999px;border:1px solid #DFD3C3;background:#FFF;color:#5D4F42;font-size:11px;cursor:pointer;">' + escHtml(tp.label) + "</button>";
      }).join("");

      mask.innerHTML =
        '<div style="width:100%;max-width:410px;max-height:86vh;background:#FAF6EE;border-radius:20px;border:1px solid #DFD3C3;box-shadow:0 20px 50px rgba(0,0,0,0.3);display:flex;flex-direction:column;overflow:hidden;color:#3E342B;">' +
          '<div style="padding:13px 16px;background:#F2E9DC;border-bottom:1px solid #E2D5C3;display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:14px;font-weight:800;">自制杯底捣料（支持奇异口感）</span>' +
            '<button type="button" id="hdm-close" style="border:none;background:none;font-size:18px;color:#7B6C5D;cursor:pointer;">×</button>' +
          "</div>" +
          '<div style="padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">' +
            '<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">捣料名称（如：生拍蒜瓣、臭豆腐块、朝天椒碎）</div>' +
            '<input id="hdm-name" type="text" maxlength="10" value="' + escHtml(state.name) + '" placeholder="输入 2~10 字捣料名" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #D9CBB8;background:#FFF;font-size:13px;"/></div>' +
            '<div><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><span style="font-size:11.5px;font-weight:700;color:#6E5F50;">料块色泽（自动推导捣碎汁色）</span><input id="hdm-color" type="color" value="' + state.color + '" style="width:32px;height:22px;border:none;background:none;cursor:pointer;"/></div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:7px;">' + swatchHtml + "</div></div>" +
            '<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">自由口感与气味描述（直通名士 AI 品鉴）</div>' +
            '<textarea id="hdm-taste" rows="2" maxlength="60" placeholder="例如：生拍大蒜捣汁辛辣刺鼻、臭豆腐泥满室奇臭、或清甜果肉" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #D9CBB8;background:#FFF;font-size:12.5px;resize:none;">' + escHtml(state.tasteDesc) + "</textarea>" +
            '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">' + presetHtml + "</div></div>" +
            '<button type="button" id="hdm-save" style="width:100%;border:none;border-radius:12px;padding:11px;background:#5E6756;color:#FAF6EE;font-size:13px;font-weight:700;cursor:pointer;">保存并加入冰料栏</button>' +
          "</div>" +
        "</div>";

      mask.querySelector("#hdm-close").onclick = function () { mask.remove(); };
      mask.querySelector("#hdm-name").oninput = function (e) { state.name = e.target.value; };
      mask.querySelector("#hdm-color").oninput = function (e) { state.color = e.target.value; render(); };
      mask.querySelector("#hdm-taste").oninput = function (e) { state.tasteDesc = e.target.value; };
      mask.querySelectorAll("[data-msw]").forEach(function (b) {
        b.onclick = function () { state.color = b.getAttribute("data-msw"); render(); };
      });
      mask.querySelectorAll("[data-mtp]").forEach(function (b) {
        b.onclick = function () {
          var tp = MUDDLE_TASTE_PRESETS[Number(b.getAttribute("data-mtp"))];
          if (tp) {
            if (!state.name) state.name = tp.label;
            state.tasteDesc = tp.desc;
            render();
          }
        };
      });
      mask.querySelector("#hdm-save").onclick = async function () {
        try {
          var created = await saveCustomMuddle(state);
          mask.remove();
          if (typeof o.onCreated === "function") o.onCreated(created);
        } catch (err) {
          alert((err && err.message) || "保存失败");
        }
      };
    }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    global.document.body.appendChild(mask);
    render();
  }

  // ==================== 3. 自定义点睛饰品 CRUD & Canvas 绘制 ====================

  function getCustomGarnishes(modeFilter) {
    if (!modeFilter) return _garnishesCache.slice();
    return _garnishesCache.filter(function (g) {
      return g && (g.mode === "both" || g.mode === modeFilter);
    });
  }

  function findCustomGarnish(id) {
    var sid = String(id || "");
    return _garnishesCache.find(function (g) { return g && String(g.id) === sid; }) || null;
  }

  async function saveCustomGarnish(input) {
    if (_garnishesCache.length >= MAX_CUSTOM_GARNISHES) {
      throw new Error("最多可保存 " + MAX_CUSTOM_GARNISHES + " 款自定义饰品，请先删除旧饰品");
    }
    var o = input || {};
    var name = String(o.name || "").trim().slice(0, 10);
    if (!name) throw new Error("请输入饰品名称");
    var mode = (o.mode === "in" || o.mode === "rim" || o.mode === "both") ? o.mode : "both";
    var kind = o.kind === "image" && o.imageDataUrl ? "image" : "vector";
    var tasteDesc = String(o.tasteDesc || "").trim().slice(0, 50);
    var radar = tasteDesc ? estimateRadarFlavor(tasteDesc, 1.0) : { sweet: 0.04, sour: 0.04, floral: 0.08, abv: 0.0 };

    var rec = {
      id: "cg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      name: name,
      mode: mode,
      r: Number(o.r) || 26,
      kind: kind,
      shape: String(o.shape || "blossom"),
      primaryColor: /^#[0-9a-f]{3,6}$/i.test(String(o.primaryColor || "")) ? String(o.primaryColor) : "#C84B31",
      accentColor: /^#[0-9a-f]{3,6}$/i.test(String(o.accentColor || "")) ? String(o.accentColor) : "#F2C96B",
      stampText: String(o.stampText || "").trim().slice(0, 2),
      tasteDesc: tasteDesc,
      sweet: radar.sweet * 0.22,
      sour: radar.sour * 0.22,
      floral: radar.floral * 0.22,
      abv: radar.abv * 0.12,
      imageDataUrl: kind === "image" ? String(o.imageDataUrl) : "",
      cropCircle: Boolean(o.cropCircle),
      createdAt: Date.now()
    };
    _garnishesCache.unshift(rec);
    if (rec.kind === "image") warmGarnishImage(rec);
    await idbPut(STORE_GARNISHES, rec);
    return rec;
  }

  async function deleteCustomGarnish(id) {
    var sid = String(id || "");
    var before = _garnishesCache.length;
    _garnishesCache = _garnishesCache.filter(function (g) { return String(g.id) !== sid; });
    _imageCache.delete(sid);
    await idbDelete(STORE_GARNISHES, sid);
    return _garnishesCache.length < before;
  }

  function drawVectorShape(c, def) {
    var p = def.primaryColor || "#C84B31";
    var a = def.accentColor || "#F2C96B";
    var shape = def.shape || "blossom";
    c.lineCap = "round";
    c.lineJoin = "round";

    if (shape === "blossom") {
      for (var i = 0; i < 5; i++) {
        c.save();
        c.rotate((i * Math.PI * 2) / 5);
        c.fillStyle = p;
        c.beginPath();
        c.ellipse(0, -11, 6.5, 9.5, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      c.fillStyle = a;
      c.beginPath(); c.arc(0, 0, 5.2, 0, Math.PI * 2); c.fill();
    } else if (shape === "citrus") {
      c.fillStyle = p;
      c.beginPath(); c.arc(0, 0, 20, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#FFFDF6";
      c.beginPath(); c.arc(0, 0, 17, 0, Math.PI * 2); c.fill();
      c.fillStyle = a;
      for (var s = 0; s < 6; s++) {
        var a1 = (s * Math.PI) / 3 + 0.08;
        var a2 = ((s + 1) * Math.PI) / 3 - 0.08;
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 14.5, a1, a2); c.closePath(); c.fill();
      }
    } else if (shape === "berries") {
      var pts = [[-7, 4], [7, 4], [0, -7]];
      pts.forEach(function (pt) {
        c.fillStyle = p;
        c.beginPath(); c.arc(pt[0], pt[1], 8.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = a;
        c.beginPath(); c.arc(pt[0] - 2.5, pt[1] - 2.5, 2.2, 0, Math.PI * 2); c.fill();
      });
    } else if (shape === "jade_pendant") {
      c.strokeStyle = a; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -22); c.lineTo(0, -13); c.stroke();
      c.fillStyle = p;
      c.beginPath(); c.arc(0, 2, 15, 0, Math.PI * 2); c.fill();
      c.strokeStyle = a; c.lineWidth = 2.2;
      c.beginPath(); c.arc(0, 2, 11.5, 0, Math.PI * 2); c.stroke();
      if (def.stampText) {
        c.fillStyle = "#FFFDF6";
        c.font = "bold 12px serif";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(def.stampText, 0, 2.5);
      } else {
        c.fillStyle = "#FFFDF6";
        c.beginPath(); c.arc(0, 2, 3.8, 0, Math.PI * 2); c.fill();
      }
    } else if (shape === "paper_tag") {
      c.strokeStyle = a; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -24); c.lineTo(0, 24); c.stroke();
      c.fillStyle = p;
      c.fillRect(-10, -14, 20, 28);
      c.strokeStyle = a; c.lineWidth = 1.6;
      c.strokeRect(-8, -12, 16, 24);
      if (def.stampText) {
        c.fillStyle = "#FFFDF6";
        c.font = "bold 11px serif";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(def.stampText, 0, 0);
      }
    } else if (shape === "gold_foil") {
      var stars = [[-9, -6, 6], [8, -9, 4.5], [2, 8, 7], [-10, 9, 4]];
      stars.forEach(function (st, idx) {
        c.fillStyle = idx % 2 === 0 ? p : a;
        c.beginPath();
        c.moveTo(st[0], st[1] - st[2]);
        c.lineTo(st[0] + st[2] * 0.4, st[1] - st[2] * 0.4);
        c.lineTo(st[0] + st[2], st[1]);
        c.lineTo(st[0] + st[2] * 0.4, st[1] + st[2] * 0.4);
        c.lineTo(st[0], st[1] + st[2]);
        c.lineTo(st[0] - st[2] * 0.4, st[1] + st[2] * 0.4);
        c.lineTo(st[0] - st[2], st[1]);
        c.lineTo(st[0] - st[2] * 0.4, st[1] - st[2] * 0.4);
        c.closePath(); c.fill();
      });
    } else if (shape === "ribbon") {
      c.fillStyle = p;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-16, -9); c.lineTo(-14, 7); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0, 0); c.lineTo(16, -9); c.lineTo(14, 7); c.closePath(); c.fill();
      c.strokeStyle = p; c.lineWidth = 3;
      c.beginPath(); c.moveTo(-2, 2); c.lineTo(-9, 17); c.moveTo(2, 2); c.lineTo(9, 17); c.stroke();
      c.fillStyle = a;
      c.beginPath(); c.arc(0, 0, 4.2, 0, Math.PI * 2); c.fill();
    } else if (shape === "fan") {
      c.fillStyle = p;
      c.beginPath(); c.moveTo(0, 12); c.arc(0, 12, 22, -Math.PI * 0.82, -Math.PI * 0.18); c.closePath(); c.fill();
      c.strokeStyle = a; c.lineWidth = 1.6;
      c.beginPath(); c.arc(0, 12, 16, -Math.PI * 0.80, -Math.PI * 0.20); c.stroke();
    } else if (shape === "crescent") {
      c.fillStyle = p;
      c.beginPath(); c.arc(0, 0, 15, 0.35, Math.PI * 1.65); c.arc(6, -2, 12, Math.PI * 1.55, 0.45, true); c.closePath(); c.fill();
      c.fillStyle = a;
      c.beginPath(); c.arc(9, -7, 3, 0, Math.PI * 2); c.fill();
    } else {
      // leaf
      c.fillStyle = p;
      c.beginPath(); c.ellipse(-5, 0, 7, 15, -0.35, 0, Math.PI * 2); c.fill();
      c.fillStyle = a;
      c.beginPath(); c.ellipse(7, 2, 5.5, 11, 0.4, 0, Math.PI * 2); c.fill();
    }
  }

  function buildCustomGarnishContext(items) {
    if (!Array.isArray(items) || items.length === 0) return "";
    var seen = {};
    var notes = [];
    items.forEach(function (g) {
      if (!g || !g.name) return;
      var desc = g.tasteDesc;
      if (!desc) {
        var found = findCustomGarnish(g.id);
        if (found) desc = found.tasteDesc;
      }
      if (desc && !seen[g.name]) {
        seen[g.name] = true;
        notes.push(g.name + "（点睛口感：" + desc + "）");
      }
    });
    return notes.join("；");
  }

  function drawCustomGarnish(ctx, id, x, y, scale, rot, fallbackDef) {
    var def = findCustomGarnish(id) || (fallbackDef && fallbackDef.isCustom ? fallbackDef : null);
    if (!def) return false;
    var sc = typeof scale === "number" ? scale : 1;
    var rt = typeof rot === "number" ? rot : 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rt);
    ctx.scale(sc, sc);

    if (def.kind === "image") {
      var img = _imageCache.get(def.id);
      if (!img && def.imageDataUrl) {
        warmGarnishImage(def);
      }
      if (img && img.complete && img.naturalWidth > 0) {
        var box = 46;
        if (def.cropCircle) {
          ctx.beginPath();
          ctx.arc(0, 0, box / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
        }
        var ratio = Math.min(box / img.naturalWidth, box / img.naturalHeight);
        var dw = img.naturalWidth * ratio;
        var dh = img.naturalHeight * ratio;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      } else {
        ctx.fillStyle = "rgba(200, 160, 120, 0.35)";
        ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      drawVectorShape(ctx, def);
    }

    ctx.restore();
    return true;
  }

  // 离屏 Canvas 压缩上传图片至 <= 320px 透明 PNG
  function compressImageFileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error("未选择图片"));
      var reader = new FileReader();
      reader.onload = function () {
        var img = new global.Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width || 160;
          var h = img.naturalHeight || img.height || 160;
          var scale = Math.min(1, MAX_IMG_EDGE / Math.max(w, h));
          var tw = Math.max(1, Math.round(w * scale));
          var th = Math.max(1, Math.round(h * scale));
          var cv = global.document.createElement("canvas");
          cv.width = tw; cv.height = th;
          var ctx = cv.getContext("2d");
          ctx.clearRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);
          resolve(cv.toDataURL("image/png"));
        };
        img.onerror = function () { reject(new Error("图片解析失败")); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error("读取图片失败")); };
      reader.readAsDataURL(file);
    });
  }

  // ==================== 4. 自定义酒液创作弹窗 ====================

  function openCreateWineModal(opts) {
    if (!global.document || !global.document.body) return;
    var o = opts || {};
    var old = global.document.getElementById(WINE_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var state = {
      name: "",
      color: "#C84B31",
      alpha: 0.82,
      density: 1.06,
      tasteDesc: ""
    };

    var mask = global.document.createElement("div");
    mask.id = WINE_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100200;background:rgba(28,22,18,0.58);backdrop-filter:blur(4px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;";

    function render() {
      var swatchHtml = COLOR_SWATCHES.map(function (sw) {
        var active = sw.hex.toLowerCase() === state.color.toLowerCase();
        return '<button type="button" data-sw="' + sw.hex + '" title="' + sw.name + '" style="width:24px;height:24px;border-radius:999px;background:' + sw.hex + ';border:' + (active ? "2.5px solid #2C241D" : "1.5px solid rgba(0,0,0,0.14)") + ';cursor:pointer;padding:0;"></button>';
      }).join("");

      var densHtml = DENSITY_PRESETS.map(function (dp) {
        var active = Math.abs(dp.density - state.density) < 0.02;
        return '<button type="button" data-dens="' + dp.density + '" style="flex:1;padding:6px 4px;border-radius:9px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (active ? "#5E6756" : "#DFD3C3") + ';background:' + (active ? "#5E6756" : "#FFF") + ';color:' + (active ? "#FAF6EE" : "#5D4F42") + ';">' + dp.label + "</button>";
      }).join("");

      var presetHtml = TASTE_PRESETS.map(function (tp, idx) {
        return '<button type="button" data-tp="' + idx + '" style="padding:4px 8px;border-radius:999px;border:1px solid #DFD3C3;background:#FFF;color:#5D4F42;font-size:11px;cursor:pointer;">' + escHtml(tp.label) + "</button>";
      }).join("");

      mask.innerHTML =
        '<div style="width:100%;max-width:410px;max-height:86vh;background:#FAF6EE;border-radius:20px;border:1px solid #DFD3C3;box-shadow:0 20px 50px rgba(0,0,0,0.3);display:flex;flex-direction:column;overflow:hidden;color:#3E342B;">' +
          '<div style="padding:13px 16px;background:#F2E9DC;border-bottom:1px solid #E2D5C3;display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:14px;font-weight:800;">新增自酿酒液</span>' +
            '<button type="button" id="hdw-close" style="border:none;background:none;font-size:18px;color:#7B6C5D;cursor:pointer;">×</button>' +
          "</div>" +
          '<div style="padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;">' +
            '<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">酒液名称（如：琥珀桃酿、稀释氨水、臭卤水）</div>' +
            '<input id="hdw-name" type="text" maxlength="12" value="' + escHtml(state.name) + '" placeholder="输入 2~10 字酒液名" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #D9CBB8;background:#FFF;font-size:13px;"/></div>' +
            '<div><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><span style="font-size:11.5px;font-weight:700;color:#6E5F50;">酒液色彩</span><input id="hdw-color" type="color" value="' + state.color + '" style="width:32px;height:22px;border:none;background:none;cursor:pointer;"/></div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:7px;">' + swatchHtml + "</div></div>" +
            '<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">物理分层密度（控制沉底或漂浮）</div>' +
            '<div style="display:flex;gap:6px;">' + densHtml + "</div></div>" +
            '<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">自由口感与气味描述（不限甜酸，奇葩/暗黑亦可）</div>' +
            '<textarea id="hdw-taste" rows="2" maxlength="60" placeholder="例如：刺鼻氨水味入口呛辣、臭豆腐卤水酸臭、或清甜桂花微醺回甘" style="width:100%;box-sizing:border-box;padding:8px 11px;border-radius:10px;border:1px solid #D9CBB8;background:#FFF;font-size:12.5px;resize:none;">' + escHtml(state.tasteDesc) + "</textarea>" +
            '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">' + presetHtml + "</div></div>" +
            '<button type="button" id="hdw-save" style="width:100%;border:none;border-radius:12px;padding:11px;background:#5E6756;color:#FAF6EE;font-size:13px;font-weight:700;cursor:pointer;">保存到自酿私藏</button>' +
          "</div>" +
        "</div>";

      mask.querySelector("#hdw-close").onclick = function () { mask.remove(); };
      mask.querySelector("#hdw-name").oninput = function (e) { state.name = e.target.value; };
      mask.querySelector("#hdw-color").oninput = function (e) { state.color = e.target.value; render(); };
      mask.querySelector("#hdw-taste").oninput = function (e) { state.tasteDesc = e.target.value; };
      mask.querySelectorAll("[data-sw]").forEach(function (b) {
        b.onclick = function () { state.color = b.getAttribute("data-sw"); render(); };
      });
      mask.querySelectorAll("[data-dens]").forEach(function (b) {
        b.onclick = function () { state.density = Number(b.getAttribute("data-dens")); render(); };
      });
      mask.querySelectorAll("[data-tp]").forEach(function (b) {
        b.onclick = function () {
          var tp = TASTE_PRESETS[Number(b.getAttribute("data-tp"))];
          if (tp) { state.tasteDesc = tp.desc; render(); }
        };
      });
      mask.querySelector("#hdw-save").onclick = async function () {
        try {
          var created = await saveCustomWine(state);
          mask.remove();
          if (typeof o.onCreated === "function") o.onCreated(created);
        } catch (err) {
          alert((err && err.message) || "保存失败");
        }
      };
    }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    global.document.body.appendChild(mask);
    render();
  }

  // ==================== 5. 自定义点睛饰品创作弹窗 ====================

  function openCreateGarnishModal(opts) {
    if (!global.document || !global.document.body) return;
    var o = opts || {};
    var old = global.document.getElementById(GARNISH_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var state = {
      name: "",
      mode: o.defaultMode === "in" || o.defaultMode === "rim" ? o.defaultMode : "both",
      kind: "vector",
      shape: "blossom",
      primaryColor: "#C84B31",
      accentColor: "#F2C96B",
      stampText: "",
      tasteDesc: "",
      imageDataUrl: "",
      cropCircle: false
    };

    var mask = global.document.createElement("div");
    mask.id = GARNISH_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100200;background:rgba(28,22,18,0.58);backdrop-filter:blur(4px);" +
      "display:flex;align-items:flex-end;justify-content:center;padding:12px;box-sizing:border-box;";

    function drawPreview() {
      var cv = mask.querySelector("#hdg-preview");
      if (!cv) return;
      var ctx = cv.getContext("2d");
      ctx.clearRect(0, 0, cv.width, cv.height);
      var previewDef = Object.assign({ id: "__preview__" }, state);
      if (state.kind === "image" && state.imageDataUrl) {
        var img = new global.Image();
        img.onload = function () {
          ctx.clearRect(0, 0, cv.width, cv.height);
          ctx.save();
          ctx.translate(36, 36);
          if (state.cropCircle) {
            ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
          }
          var ratio = Math.min(52 / img.naturalWidth, 52 / img.naturalHeight);
          var dw = img.naturalWidth * ratio;
          var dh = img.naturalHeight * ratio;
          ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
          ctx.restore();
        };
        img.src = state.imageDataUrl;
      } else {
        ctx.save();
        ctx.translate(36, 36);
        ctx.scale(1.15, 1.15);
        drawVectorShape(ctx, previewDef);
        ctx.restore();
      }
    }

    function render() {
      var shapeBtns = VECTOR_SHAPES.map(function (sh) {
        var active = state.shape === sh.id;
        return '<button type="button" data-shape="' + sh.id + '" style="padding:5px 8px;border-radius:8px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid ' + (active ? "#5E6756" : "#DFD3C3") + ';background:' + (active ? "#5E6756" : "#FFF") + ';color:' + (active ? "#FAF6EE" : "#5D4F42") + ';">' + sh.name + "</button>";
      }).join("");

      var modeBtns = [
        { id: "both", label: "浮杯中 & 挂杯口" },
        { id: "in", label: "仅浮杯中" },
        { id: "rim", label: "仅挂杯口" }
      ].map(function (m) {
        var active = state.mode === m.id;
        return '<button type="button" data-gmode="' + m.id + '" style="flex:1;padding:6px 4px;border-radius:9px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (active ? "#5E6756" : "#DFD3C3") + ';background:' + (active ? "#5E6756" : "#FFF") + ';color:' + (active ? "#FAF6EE" : "#5D4F42") + ';">' + m.label + "</button>";
      }).join("");

      mask.innerHTML =
        '<div style="width:100%;max-width:410px;max-height:86vh;background:#FAF6EE;border-radius:20px;border:1px solid #DFD3C3;box-shadow:0 20px 50px rgba(0,0,0,0.3);display:flex;flex-direction:column;overflow:hidden;color:#3E342B;">' +
          '<div style="padding:13px 16px;background:#F2E9DC;border-bottom:1px solid #E2D5C3;display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:14px;font-weight:800;">自制点睛饰品</span>' +
            '<button type="button" id="hdg-close" style="border:none;background:none;font-size:18px;color:#7B6C5D;cursor:pointer;">×</button>' +
          "</div>" +
          '<div style="padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:11px;">' +
            '<div style="display:flex;align-items:center;gap:12px;">' +
              '<canvas id="hdg-preview" width="72" height="72" style="width:72px;height:72px;border-radius:14px;background:#FFF;border:1px solid #DFD3C3;flex-shrink:0;"></canvas>' +
              '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">' +
                '<input id="hdg-name" type="text" maxlength="10" value="' + escHtml(state.name) + '" placeholder="饰品名称（如：朱砂梅枝、小银铃）" style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:9px;border:1px solid #D9CBB8;background:#FFF;font-size:12.5px;"/>' +
                '<div style="display:flex;gap:6px;">' +
                  '<button type="button" id="hdg-kind-vec" style="flex:1;padding:5px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (state.kind === "vector" ? "#C84B31" : "#DFD3C3") + ';background:' + (state.kind === "vector" ? "#FFF2EE" : "#FFF") + ';color:' + (state.kind === "vector" ? "#C84B31" : "#5D4F42") + ';">手绘矢量造型</button>' +
                  '<button type="button" id="hdg-kind-img" style="flex:1;padding:5px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (state.kind === "image" ? "#C84B31" : "#DFD3C3") + ';background:' + (state.kind === "image" ? "#FFF2EE" : "#FFF") + ';color:' + (state.kind === "image" ? "#C84B31" : "#5D4F42") + ';">上传图片（存IDB）</button>' +
                "</div>" +
              "</div>" +
            "</div>" +
            '<div style="display:flex;gap:6px;">' + modeBtns + "</div>" +
            '<input id="hdg-taste" type="text" maxlength="50" value="' + escHtml(state.tasteDesc) + '" placeholder="可选：饰品口感/气味（如：挂杯干辣椒呛香、咸话梅）" style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:9px;border:1px solid #D9CBB8;background:#FFF;font-size:12px;"/>' +
            (state.kind === "vector"
              ? ('<div><div style="font-size:11.5px;font-weight:700;color:#6E5F50;margin-bottom:5px;">选择手绘轮廓</div><div style="display:flex;flex-wrap:wrap;gap:6px;">' + shapeBtns + "</div></div>" +
                 '<div style="display:flex;gap:10px;align-items:center;">' +
                   '<label style="font-size:11.5px;color:#6E5F50;display:flex;align-items:center;gap:5px;">主色 <input id="hdg-c1" type="color" value="' + state.primaryColor + '"/></label>' +
                   '<label style="font-size:11.5px;color:#6E5F50;display:flex;align-items:center;gap:5px;">点缀 <input id="hdg-c2" type="color" value="' + state.accentColor + '"/></label>' +
                   ((state.shape === "paper_tag" || state.shape === "jade_pendant")
                     ? '<input id="hdg-stamp" type="text" maxlength="2" value="' + escHtml(state.stampText) + '" placeholder="题字(1-2字)" style="flex:1;min-width:0;padding:5px 8px;border-radius:8px;border:1px solid #D9CBB8;background:#FFF;font-size:11.5px;"/>'
                     : "") +
                 "</div>")
              : ('<div style="padding:10px;border-radius:12px;background:#FFF;border:1px dashed #D5C5B0;display:flex;flex-direction:column;gap:8px;">' +
                   '<input id="hdg-file" type="file" accept="image/*" style="font-size:11.5px;"/>' +
                   '<label style="font-size:11.5px;color:#6E5F50;display:flex;align-items:center;gap:6px;cursor:pointer;"><input id="hdg-circle" type="checkbox" ' + (state.cropCircle ? "checked" : "") + '/> 裁切为圆形徽章（非透明底图推荐勾选）</label>' +
                   '<div style="font-size:10.5px;color:#9A8B7C;">图片自动压缩至 320px 内并保存至独立 IndexedDB，不占用 localStorage</div>' +
                 "</div>")) +
            '<button type="button" id="hdg-save" style="width:100%;border:none;border-radius:12px;padding:11px;background:#5E6756;color:#FAF6EE;font-size:13px;font-weight:700;cursor:pointer;">保存饰品并加入点睛栏</button>' +
          "</div>" +
        "</div>";

      mask.querySelector("#hdg-close").onclick = function () { mask.remove(); };
      mask.querySelector("#hdg-name").oninput = function (e) { state.name = e.target.value; };
      var tasteInput = mask.querySelector("#hdg-taste");
      if (tasteInput) tasteInput.oninput = function (e) { state.tasteDesc = e.target.value; };
      mask.querySelector("#hdg-kind-vec").onclick = function () { state.kind = "vector"; render(); };
      mask.querySelector("#hdg-kind-img").onclick = function () { state.kind = "image"; render(); };
      mask.querySelectorAll("[data-gmode]").forEach(function (b) {
        b.onclick = function () { state.mode = b.getAttribute("data-gmode"); render(); };
      });
      mask.querySelectorAll("[data-shape]").forEach(function (b) {
        b.onclick = function () { state.shape = b.getAttribute("data-shape"); render(); };
      });
      var c1 = mask.querySelector("#hdg-c1");
      if (c1) c1.oninput = function (e) { state.primaryColor = e.target.value; drawPreview(); };
      var c2 = mask.querySelector("#hdg-c2");
      if (c2) c2.oninput = function (e) { state.accentColor = e.target.value; drawPreview(); };
      var stEl = mask.querySelector("#hdg-stamp");
      if (stEl) stEl.oninput = function (e) { state.stampText = e.target.value; drawPreview(); };
      var fileEl = mask.querySelector("#hdg-file");
      if (fileEl) {
        fileEl.onchange = async function (e) {
          var f = e.target.files && e.target.files[0];
          if (!f) return;
          try {
            state.imageDataUrl = await compressImageFileToDataUrl(f);
            if (!state.name) state.name = String(f.name || "自制饰品").replace(/\.[^.]+$/, "").slice(0, 10);
            render();
          } catch (err) {
            alert((err && err.message) || "图片处理失败");
          }
        };
      }
      var circEl = mask.querySelector("#hdg-circle");
      if (circEl) circEl.onchange = function (e) { state.cropCircle = e.target.checked; drawPreview(); };
      mask.querySelector("#hdg-save").onclick = async function () {
        if (state.kind === "image" && !state.imageDataUrl) {
          alert("请先上传一张图片，或切换为「手绘矢量造型」");
          return;
        }
        try {
          var created = await saveCustomGarnish(state);
          mask.remove();
          if (typeof o.onCreated === "function") o.onCreated(created);
        } catch (err) {
          alert((err && err.message) || "保存失败");
        }
      };

      drawPreview();
    }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    global.document.body.appendChild(mask);
    render();
  }

  return {
    version: "1.1.1",
    DB_NAME: DB_NAME,
    init: init,
    getCustomWines: getCustomWines,
    getCustomWineByName: getCustomWineByName,
    saveCustomWine: saveCustomWine,
    deleteCustomWine: deleteCustomWine,
    buildCustomTasteContextForPourLog: buildCustomTasteContextForPourLog,
    getCustomMuddles: getCustomMuddles,
    saveCustomMuddle: saveCustomMuddle,
    deleteCustomMuddle: deleteCustomMuddle,
    buildCustomMuddleContext: buildCustomMuddleContext,
    openCreateMuddleModal: openCreateMuddleModal,
    getCustomGarnishes: getCustomGarnishes,
    findCustomGarnish: findCustomGarnish,
    saveCustomGarnish: saveCustomGarnish,
    deleteCustomGarnish: deleteCustomGarnish,
    buildCustomGarnishContext: buildCustomGarnishContext,
    drawCustomGarnish: drawCustomGarnish,
    openCreateWineModal: openCreateWineModal,
    openCreateGarnishModal: openCreateGarnishModal
  };
});

