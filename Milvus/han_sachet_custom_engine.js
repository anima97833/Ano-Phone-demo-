/**
 * Milvus/han_sachet_custom_engine.js
 * 「东汉工坊 · 幽兰佩（香囊制作）」独立自定义香料引擎
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，持久化至独立 IndexedDB）：
 * 1. 独立 IndexedDB：HanSachetCustomAssetsDB（v1），Store：custom_herbs
 * 2. 支持用户自定义：名称、色泽（自动推导副色）、颗粒形态、前/中/尾三调归属、自由文本香气描述（支持任意非四维奇异气味）
 * 3. 提供 getAllCustomHerbs / getCustomHerbById / buildCustomScentContext / openCreateModal / attachDeleteBadge
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanSachetCustomAssetsDB";
  var DB_VERSION = 1;
  var STORE_HERBS = "custom_herbs";

  var cache = {
    initialized: false,
    db: null,
    herbs: []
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
    if (!m) return "#B89348";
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

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (cache.db) { resolve(cache.db); return; }
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_HERBS)) {
            db.createObjectStore(STORE_HERBS, { keyPath: "id" });
          }
        };
        req.onsuccess = function (ev) {
          cache.db = ev.target.result;
          resolve(cache.db);
        };
        req.onerror = function (ev) {
          reject(ev.target.error || new Error("IDB open failed"));
        };
      } catch (_) {
        resolve(null);
      }
    });
  }

  function idbGetAll() {
    return openDB().then(function (db) {
      if (!db) return [];
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_HERBS, "readonly");
          var req = tx.objectStore(STORE_HERBS).getAll();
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
          var tx = db.transaction(STORE_HERBS, "readwrite");
          tx.objectStore(STORE_HERBS).put(rec);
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
          var tx = db.transaction(STORE_HERBS, "readwrite");
          tx.objectStore(STORE_HERBS).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function inferWeightsByNoteAndDesc(note, desc) {
    var d = String(desc || "");
    var fl = note === "mid" ? 0.65 : 0.25;
    var hb = note === "top" ? 0.72 : 0.28;
    var wd = note === "base" ? 0.78 : 0.22;
    var ls = note === "base" ? 0.85 : (note === "mid" ? 0.55 : 0.35);
    if (/花|兰|桂|梅|茉莉|玫瑰|甜香|果香/.test(d)) fl = Math.min(0.96, fl + 0.28);
    if (/草|叶|茶|竹|薄荷|青苔|松|凉|清冽/.test(d)) hb = Math.min(0.96, hb + 0.26);
    if (/木|沉香|檀|辛|药|烟|墨|辣|蒜|椒|桂皮/.test(d)) wd = Math.min(0.96, wd + 0.26);
    if (/浓郁|持久|留香|刺鼻|醇厚|重口|氨水|臭/.test(d)) ls = Math.min(0.96, ls + 0.22);
    return { floral: fl, herbal: hb, woody: wd, lasting: ls };
  }

  async function init() {
    if (cache.initialized) return cache.herbs.slice();
    var all = await idbGetAll();
    cache.herbs = (all || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    cache.initialized = true;
    return cache.herbs.slice();
  }

  function getAllCustomHerbs() {
    return cache.herbs.slice();
  }

  function getCustomHerbById(id) {
    if (!id) return null;
    for (var i = 0; i < cache.herbs.length; i++) {
      if (cache.herbs[i].id === id) return cache.herbs[i];
    }
    return null;
  }

  async function addCustomHerb(input) {
    var name = String((input && input.name) || "").trim().slice(0, 10);
    if (!name) throw new Error("请输入香料名称");
    var color = /^#[0-9a-f]{6}$/i.test(String(input.color || "")) ? input.color : "#C88A56";
    var shape = (input && input.shape) || "petal5";
    var note = (input && (input.note === "top" || input.note === "base" || input.note === "mid")) ? input.note : "mid";
    var scentDesc = String((input && input.scentDesc) || "").trim().slice(0, 80);
    var w = inferWeightsByNoteAndDesc(note, name + " " + scentDesc);

    var rec = {
      id: "custom_herb_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      category: "custom",
      name: name,
      color: color,
      sub: hexShade(color, -0.28),
      shape: shape,
      note: note,
      floral: w.floral,
      herbal: w.herbal,
      woody: w.woody,
      lasting: w.lasting,
      scentDesc: scentDesc,
      createdAt: Date.now()
    };
    await idbPut(rec);
    cache.herbs.unshift(rec);
    return rec;
  }

  async function deleteCustomHerb(id) {
    await idbDelete(id);
    cache.herbs = cache.herbs.filter(function (h) { return h.id !== id; });
  }

  function buildCustomScentContext(ingredients) {
    if (!Array.isArray(ingredients) || ingredients.length === 0) return "";
    var out = [];
    ingredients.forEach(function (ing) {
      if (!ing) return;
      var def = getCustomHerbById(ing.id);
      if (def && def.scentDesc) {
        var noteLbl = def.note === "top" ? "前调" : (def.note === "base" ? "尾调" : "中调");
        out.push(def.name + "[" + noteLbl + "·" + (ing.amount || 0) + "份](" + def.scentDesc + ")");
      }
    });
    return out.join("；");
  }

  // ==================== 零 Emoji 新建自定义香料弹窗 ====================

  function injectStyles() {
    if (uiState.styleInjected || typeof document === "undefined") return;
    uiState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-sachet-custom-style";
    st.textContent =
      ".han-sc-overlay{position:fixed;inset:0;z-index:950;background:rgba(36,24,16,0.56);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;opacity:0;pointer-events:none;transition:opacity .18s ease;}" +
      ".han-sc-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-sc-dialog{width:100%;max-width:356px;background:#FBF7EF;border:1.5px solid #D3A86A;border-radius:18px;box-shadow:0 16px 40px rgba(24,14,8,0.36);color:#3E2215;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',sans-serif;}" +
      ".han-sc-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(196,154,96,0.3);background:#F5ECDD;font-size:14px;font-weight:800;}" +
      ".han-sc-close{width:26px;height:26px;border-radius:50%;border:1px solid rgba(140,104,72,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-sc-body{padding:12px 14px;display:flex;flex-direction:column;gap:10px;max-height:72vh;overflow-y:auto;}" +
      ".han-sc-field{display:flex;flex-direction:column;gap:4px;}" +
      ".han-sc-label{font-size:11.5px;font-weight:700;color:#6D5242;}" +
      ".han-sc-input,.han-sc-textarea{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#332218;font-size:12.5px;font-family:inherit;outline:none;}" +
      ".han-sc-textarea{min-height:56px;resize:vertical;}" +
      ".han-sc-chips{display:flex;gap:6px;flex-wrap:wrap;}" +
      ".han-sc-chip{padding:5px 10px;border-radius:999px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#5D4436;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-sc-chip.active{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-sc-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.28);background:#F5ECDD;}" +
      ".han-sc-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #C89B4B;background:#FFFDF9;color:#5D4436;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-sc-btn.primary{background:#C85A4B;border-color:#C85A4B;color:#FFF;}" +
      ".han-sc-del-badge{position:absolute;top:2px;right:2px;width:15px;height:15px;border-radius:50%;border:none;background:rgba(166,52,42,0.88);color:#FFF;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:4;padding:0;}" +
      ".han-sc-add-card{border-style:dashed !important;border-color:#C89B4B !important;background:rgba(255,250,240,0.88) !important;}";
    document.head.appendChild(st);
  }

  function closeModal() {
    if (uiState.modalEl) uiState.modalEl.classList.remove("open");
  }

  function openCreateModal(onCreated) {
    injectStyles();
    if (!uiState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-sc-overlay";
      ov.id = "hanSachetCustomModal";
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      document.body.appendChild(ov);
      uiState.modalEl = ov;
    }

    var selectedNote = "mid";
    var selectedShape = "petal5";

    uiState.modalEl.innerHTML =
      '<div class="han-sc-dialog" role="dialog" aria-modal="true">' +
        '<div class="han-sc-head">' +
          '<span>新增自定香料</span>' +
          '<button type="button" class="han-sc-close" id="hanScCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-sc-body">' +
          '<div class="han-sc-field">' +
            '<label class="han-sc-label">香料名称（1~10字）</label>' +
            '<input class="han-sc-input" id="hanScName" maxlength="10" placeholder="例：龙涎香 / 松烟墨 / 生蒜片 / 氨水棉球" />' +
          '</div>' +
          '<div class="han-sc-field">' +
            '<label class="han-sc-label">色泽与颗粒形态</label>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<input type="color" id="hanScColor" value="#C88A56" style="width:42px;height:30px;border:none;background:transparent;cursor:pointer;padding:0;" />' +
              '<div class="han-sc-chips" id="hanScShapes">' +
                '<button type="button" class="han-sc-chip active" data-shape="petal5">花瓣</button>' +
                '<button type="button" class="han-sc-chip" data-shape="leaf">叶片</button>' +
                '<button type="button" class="han-sc-chip" data-shape="slice">木片</button>' +
                '<button type="button" class="han-sc-chip" data-shape="powder">香粉</button>' +
                '<button type="button" class="han-sc-chip" data-shape="cloud">云絮</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="han-sc-field">' +
            '<label class="han-sc-label">香调层次归属（三调）</label>' +
            '<div class="han-sc-chips" id="hanScNotes">' +
              '<button type="button" class="han-sc-chip" data-note="top">前调 · 初闻清扬</button>' +
              '<button type="button" class="han-sc-chip active" data-note="mid">中调 · 主体芳韵</button>' +
              '<button type="button" class="han-sc-chip" data-note="base">尾调 · 定香留韵</button>' +
            '</div>' +
          '</div>' +
          '<div class="han-sc-field">' +
            '<label class="han-sc-label">自由香气描述（可填任意雅香或奇异气味）</label>' +
            '<textarea class="han-sc-textarea" id="hanScDesc" maxlength="80" placeholder="例：雨后松林冷冽木香；或：刺鼻氨水味、辛辣生蒜呛鼻、臭豆腐干…名士品评都会真实闻出来"></textarea>' +
          '</div>' +
          '<div id="hanScErr" style="font-size:11.5px;color:#B83A2D;display:none;"></div>' +
        '</div>' +
        '<div class="han-sc-foot">' +
          '<button type="button" class="han-sc-btn" id="hanScCancelBtn">取消</button>' +
          '<button type="button" class="han-sc-btn primary" id="hanScSaveBtn">保存并填入</button>' +
        '</div>' +
      '</div>';

    var el = uiState.modalEl;
    el.querySelector("#hanScCloseBtn").onclick = closeModal;
    el.querySelector("#hanScCancelBtn").onclick = closeModal;

    el.querySelectorAll("#hanScShapes .han-sc-chip").forEach(function (b) {
      b.onclick = function () {
        el.querySelectorAll("#hanScShapes .han-sc-chip").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        selectedShape = b.getAttribute("data-shape") || "petal5";
      };
    });
    el.querySelectorAll("#hanScNotes .han-sc-chip").forEach(function (b) {
      b.onclick = function () {
        el.querySelectorAll("#hanScNotes .han-sc-chip").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        selectedNote = b.getAttribute("data-note") || "mid";
      };
    });

    el.querySelector("#hanScSaveBtn").onclick = async function () {
      var nameVal = String(el.querySelector("#hanScName").value || "").trim();
      var colorVal = String(el.querySelector("#hanScColor").value || "#C88A56");
      var descVal = String(el.querySelector("#hanScDesc").value || "").trim();
      var errEl = el.querySelector("#hanScErr");
      errEl.style.display = "none";
      if (!nameVal) {
        errEl.textContent = "请先填写香料名称";
        errEl.style.display = "block";
        return;
      }
      try {
        var created = await addCustomHerb({ name: nameVal, color: colorVal, shape: selectedShape, note: selectedNote, scentDesc: descVal });
        closeModal();
        if (typeof onCreated === "function") onCreated(created);
      } catch (e) {
        errEl.textContent = "保存失败：" + (e && e.message ? e.message : e);
        errEl.style.display = "block";
      }
    };

    el.classList.add("open");
    setTimeout(function () {
      var inp = el.querySelector("#hanScName");
      if (inp) inp.focus();
    }, 60);
  }

  function createAddCardElement(labelText, onClick) {
    injectStyles();
    var card = document.createElement("div");
    card.className = "option-card han-sc-add-card";
    var icon = document.createElement("div");
    icon.className = "swatch-circle";
    icon.style.cssText = "display:flex;align-items:center;justify-content:center;background:#FFF8EC;border:1.5px dashed #C89B4B;color:#A8513E;";
    icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>';
    var lbl = document.createElement("span");
    lbl.className = "option-name";
    lbl.textContent = labelText || "新增香料";
    card.append(icon, lbl);
    card.onclick = onClick;
    return card;
  }

  function attachDeleteBadge(cardEl, onDelete) {
    injectStyles();
    cardEl.style.position = "relative";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "han-sc-del-badge";
    btn.title = "删除此自定义香料";
    btn.innerHTML = '<svg width="8.5" height="8.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
    btn.onclick = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onDelete === "function") onDelete();
    };
    cardEl.appendChild(btn);
    return cardEl;
  }

  global.HanSachetCustomEngine = {
    version: VERSION,
    DB_NAME: DB_NAME,
    init: init,
    getAllCustomHerbs: getAllCustomHerbs,
    getCustomHerbById: getCustomHerbById,
    addCustomHerb: addCustomHerb,
    deleteCustomHerb: deleteCustomHerb,
    buildCustomScentContext: buildCustomScentContext,
    openCreateModal: openCreateModal,
    closeModal: closeModal,
    createAddCardElement: createAddCardElement,
    attachDeleteBadge: attachDeleteBadge
  };
})(typeof window !== "undefined" ? window : globalThis);

