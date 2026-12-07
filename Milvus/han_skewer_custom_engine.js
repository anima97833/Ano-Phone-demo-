/**
 * Milvus/han_skewer_custom_engine.js
 * 「东汉工坊 · 烤串工坊（烤串.html）」独立创意食材定味与自定义酱汁引擎
 *
 * 独立模块化引擎（零改动 app.min.js，100% 零 Emoji，独立 IndexedDB 持久化）：
 * 1. 独立 IndexedDB：HanSkewerCustomAssetsDB（v1），含 2 个 ObjectStore：
 *    - custom_sauces        （自定义酱汁：名称、RGB色泽、光泽度、六维酸甜苦辣咸鲜权重、自由文本奇异风味）
 *    - custom_asset_flavors （创意上传食材风味绑定：按 assetId 绑定名称、六维本味权重与自由文本奇异风味）
 * 2. 提供内置 5 款招牌酱汁的六维基准风味映射（BUILTIN_SAUCE_TASTES）
 * 3. 零 Emoji 紧凑弹窗 UI（4 枚快捷风味预设 + 2×3 六维滑块 + 自由风味文本框）
 * 4. 为 computeCombinedTasteProfile() 与 buildSkewerSummary() 提供全链路风味穿透 API
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanSkewerCustomAssetsDB";
  var DB_VERSION = 1;
  var STORE_SAUCES = "custom_sauces";
  var STORE_ASSET_FLAVORS = "custom_asset_flavors";

  var BUILTIN_SAUCE_TASTES = {
    secret_bbq:    { sour: 10, sweet: 36, bitter: 6,  spicy: 32, salty: 58, umami: 72 },
    honey_glaze:   { sour: 8,  sweet: 88, bitter: 2,  spicy: 4,  salty: 26, umami: 44 },
    garlic_butter: { sour: 6,  sweet: 24, bitter: 4,  spicy: 22, salty: 52, umami: 82 },
    spicy_red:     { sour: 12, sweet: 12, bitter: 10, spicy: 92, salty: 62, umami: 66 },
    sesame_paste:  { sour: 4,  sweet: 32, bitter: 8,  spicy: 8,  salty: 54, umami: 78 }
  };

  var QUICK_PRESETS = [
    { id: "meat",    label: "鲜香肉感", taste: { sour: 5,  sweet: 16, bitter: 6,  spicy: 10, salty: 48, umami: 84 } },
    { id: "fruity",  label: "酸甜果蔬", taste: { sour: 66, sweet: 72, bitter: 6,  spicy: 0,  salty: 8,  umami: 20 } },
    { id: "spicy",   label: "重口麻辣", taste: { sour: 12, sweet: 10, bitter: 14, spicy: 88, salty: 68, umami: 62 } },
    { id: "chaotic", label: "猎奇怪味", taste: { sour: 35, sweet: 6,  bitter: 72, spicy: 45, salty: 76, umami: 18 } }
  ];

  var cache = {
    initialized: false,
    db: null,
    sauces: [],
    assetFlavors: {} // assetId -> record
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

  function clampTasteVal(v, fallback) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return fallback || 0;
    return Math.max(0, Math.min(100, n));
  }

  function normalizeTaste(t) {
    var src = t || {};
    return {
      sour: clampTasteVal(src.sour, 5),
      sweet: clampTasteVal(src.sweet, 15),
      bitter: clampTasteVal(src.bitter, 6),
      spicy: clampTasteVal(src.spicy, 10),
      salty: clampTasteVal(src.salty, 30),
      umami: clampTasteVal(src.umami, 50)
    };
  }

  function hexToRgbArray(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return [184, 72, 42];
    var num = parseInt(m[1], 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  // ==================== 1. 独立 IndexedDB 持久化 ====================

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (cache.db) { resolve(cache.db); return; }
      if (typeof indexedDB === "undefined") { resolve(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_SAUCES)) {
            db.createObjectStore(STORE_SAUCES, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORE_ASSET_FLAVORS)) {
            db.createObjectStore(STORE_ASSET_FLAVORS, { keyPath: "assetId" });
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

  function idbPut(storeName, rec) {
    return openDB().then(function (db) {
      if (!db) return rec;
      return new Promise(function (resolve, reject) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).put(rec);
          tx.oncomplete = function () { resolve(rec); };
          tx.onerror = function (ev) { reject(ev.target.error || new Error("IDB put failed")); };
        } catch (e) { reject(e); }
      });
    });
  }

  function idbDelete(storeName, key) {
    return openDB().then(function (db) {
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).delete(key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  async function init() {
    if (cache.initialized) return getSnapshot();
    var res = await Promise.all([idbGetAll(STORE_SAUCES), idbGetAll(STORE_ASSET_FLAVORS)]);
    cache.sauces = (res[0] || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    cache.assetFlavors = {};
    (res[1] || []).forEach(function (af) {
      if (af && af.assetId) cache.assetFlavors[af.assetId] = af;
    });
    cache.initialized = true;
    return getSnapshot();
  }

  function getSnapshot() {
    return {
      sauces: cache.sauces.slice(),
      assetFlavors: Object.assign({}, cache.assetFlavors)
    };
  }

  // ==================== 2. 自定义酱汁 & 创意食材风味 CRUD ====================

  function getAllCustomSauces() {
    return cache.sauces.slice();
  }

  function getCustomSauceById(id) {
    if (!id) return null;
    for (var i = 0; i < cache.sauces.length; i++) {
      if (cache.sauces[i].id === id) return cache.sauces[i];
    }
    return null;
  }

  function getSauceTasteById(id) {
    var custom = getCustomSauceById(id);
    if (custom && custom.taste) return normalizeTaste(custom.taste);
    if (BUILTIN_SAUCE_TASTES[id]) return BUILTIN_SAUCE_TASTES[id];
    return BUILTIN_SAUCE_TASTES.secret_bbq;
  }

  async function addCustomSauce(input) {
    var name = String((input && input.name) || "").trim().slice(0, 12);
    if (!name) throw new Error("请输入酱汁名称");
    var hex = /^#[0-9a-f]{6}$/i.test(String(input.hex || "")) ? input.hex : "#B8482A";
    var gloss = Math.max(0.2, Math.min(0.98, Number(input && input.gloss) || 0.78));
    var rec = {
      id: "custom_sauce_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      isCustom: true,
      name: name,
      hex: hex,
      color: hexToRgbArray(hex),
      gloss: gloss,
      taste: normalizeTaste(input && input.taste),
      flavorDesc: String((input && input.flavorDesc) || "").trim().slice(0, 90),
      createdAt: Date.now()
    };
    await idbPut(STORE_SAUCES, rec);
    cache.sauces.unshift(rec);
    return rec;
  }

  async function deleteCustomSauce(id) {
    await idbDelete(STORE_SAUCES, id);
    cache.sauces = cache.sauces.filter(function (s) { return s.id !== id; });
  }

  function getAssetFlavor(assetId) {
    if (!assetId) return null;
    return cache.assetFlavors[assetId] || null;
  }

  async function saveAssetFlavor(input) {
    var assetId = String((input && input.assetId) || "").trim();
    if (!assetId) throw new Error("缺少素材 ID");
    var rec = {
      assetId: assetId,
      name: String((input && input.name) || "创意食材").trim().slice(0, 14),
      taste: normalizeTaste(input && input.taste),
      flavorDesc: String((input && input.flavorDesc) || "").trim().slice(0, 90),
      updatedAt: Date.now()
    };
    await idbPut(STORE_ASSET_FLAVORS, rec);
    cache.assetFlavors[assetId] = rec;
    return rec;
  }

  async function deleteAssetFlavor(assetId) {
    if (!assetId) return;
    await idbDelete(STORE_ASSET_FLAVORS, assetId);
    delete cache.assetFlavors[assetId];
  }

  // ==================== 3. AI 品鉴自由风味全链路穿透 ====================

  function buildCustomFlavorContext(skewer, activeSauceId) {
    var notes = [];
    var ings = (skewer && Array.isArray(skewer.ingredients)) ? skewer.ingredients : [];

    // 1) 汇总创意上传食材风味
    var assetCounts = {};
    ings.forEach(function (it) {
      if (!it || !it.assetId) return;
      if (!assetCounts[it.assetId]) {
        assetCounts[it.assetId] = { count: 0, fallbackName: it.name || "创意食材" };
      }
      assetCounts[it.assetId].count += 1;
    });
    var assetNotes = [];
    Object.keys(assetCounts).forEach(function (aid) {
      var entry = assetCounts[aid];
      var af = getAssetFlavor(aid);
      if (af) {
        var t = af.taste || {};
        var tStr = "酸" + (t.sour || 0) + "/甜" + (t.sweet || 0) + "/苦" + (t.bitter || 0) + "/辣" + (t.spicy || 0) + "/咸" + (t.salty || 0) + "/鲜" + (t.umami || 0);
        assetNotes.push(
          af.name + "×" + entry.count + "块（" +
          (af.flavorDesc ? af.flavorDesc + "，" : "") + tStr + "）"
        );
      }
    });
    if (assetNotes.length > 0) {
      notes.push("自定义创意食材风味：" + assetNotes.join("、"));
    }

    // 2) 汇总自定义刷酱风味（扫描整串所有食材实际涂刷的酱汁 + 当前 activeSauceId）
    var seenSauces = {};
    var sauceNotes = [];
    var checkSauce = function (sid) {
      if (!sid || seenSauces[sid]) return;
      seenSauces[sid] = true;
      var cs = getCustomSauceById(sid);
      if (cs) {
        var t = cs.taste || {};
        var tStr = "酸" + (t.sour || 0) + "/甜" + (t.sweet || 0) + "/苦" + (t.bitter || 0) + "/辣" + (t.spicy || 0) + "/咸" + (t.salty || 0) + "/鲜" + (t.umami || 0);
        sauceNotes.push(
          cs.name + "（" + (cs.flavorDesc ? cs.flavorDesc + "，" : "") + tStr + "）"
        );
      }
    };
    ings.forEach(function (it) {
      if (it && it.appearance && (it.appearance.sauceLevel || 0) > 0.05 && it.appearance.sauceId) {
        checkSauce(it.appearance.sauceId);
      }
    });
    if (sauceNotes.length === 0 && activeSauceId) checkSauce(activeSauceId);
    if (sauceNotes.length > 0) {
      notes.push("自定义刷酱风味：" + sauceNotes.join("、"));
    }

    return notes.join("；");
  }

  // ==================== 4. 零 Emoji 弹窗 UI（自定酱汁 / 创意食材定味） ====================

  function injectStyles() {
    if (uiState.styleInjected || typeof document === "undefined") return;
    uiState.styleInjected = true;
    var st = document.createElement("style");
    st.id = "han-skewer-custom-style";
    st.textContent =
      ".han-skc-overlay{position:fixed;inset:0;z-index:960;background:rgba(36,24,16,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;opacity:0;pointer-events:none;transition:opacity .18s ease;}" +
      ".han-skc-overlay.open{opacity:1;pointer-events:auto;}" +
      ".han-skc-dialog{width:100%;max-width:366px;background:#FBF7EF;border:1.5px solid #D3A86A;border-radius:18px;box-shadow:0 16px 40px rgba(24,14,8,0.38);color:#38261C;overflow:hidden;font-family:'PingFang SC','Noto Serif SC',sans-serif;}" +
      ".han-skc-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(196,154,96,0.3);background:#F5ECDD;font-size:13.5px;font-weight:800;}" +
      ".han-skc-close{width:26px;height:26px;border-radius:50%;border:1px solid rgba(140,104,72,0.35);background:transparent;color:#624839;cursor:pointer;display:flex;align-items:center;justify-content:center;}" +
      ".han-skc-body{padding:11px 14px;display:flex;flex-direction:column;gap:9px;max-height:74vh;overflow-y:auto;}" +
      ".han-skc-field{display:flex;flex-direction:column;gap:4px;}" +
      ".han-skc-lbl{font-size:11px;font-weight:700;color:#6D5242;}" +
      ".han-skc-inp,.han-skc-ta{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:9px;border:1px solid rgba(182,144,96,0.48);background:#FFFDF9;color:#332218;font-size:12px;font-family:inherit;outline:none;}" +
      ".han-skc-ta{min-height:52px;resize:vertical;}" +
      ".han-skc-presets{display:flex;gap:5px;flex-wrap:wrap;}" +
      ".han-skc-preset{padding:3px 8px;border-radius:999px;border:1px solid rgba(182,144,96,0.5);background:#FFFDF9;color:#5D4436;font-size:10.5px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-skc-preset:active{background:#F4E5CE;}" +
      ".han-skc-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px;background:rgba(255,252,246,0.85);border:1px solid rgba(196,154,96,0.28);border-radius:10px;padding:8px 9px;}" +
      ".han-skc-sl{display:flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;color:#5D4436;}" +
      ".han-skc-sl input[type=range]{flex:1;min-width:0;accent-color:#B84336;}" +
      ".han-skc-sl .v{width:22px;text-align:right;font-size:10px;color:#8D6E59;}" +
      ".han-skc-foot{display:flex;gap:8px;padding:10px 14px;border-top:1px solid rgba(196,154,96,0.28);background:#F5ECDD;}" +
      ".han-skc-btn{flex:1;padding:8px 10px;border-radius:10px;border:1px solid #C89B4B;background:#FFFDF9;color:#5D4436;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}" +
      ".han-skc-btn.primary{background:#B84336;border-color:#B84336;color:#FFF;}" +
      ".han-skc-del-badge{position:absolute;top:2px;right:2px;width:15px;height:15px;border-radius:50%;border:none;background:rgba(166,52,42,0.88);color:#FFF;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:5;padding:0;}" +
      ".han-skc-flavor-badge{position:absolute;bottom:2px;right:2px;padding:1px 4px;border-radius:5px;border:1px solid rgba(196,154,96,0.7);background:rgba(255,251,242,0.95);color:#8F3B2B;font-size:9px;font-weight:800;cursor:pointer;z-index:5;line-height:1.2;}";
    document.head.appendChild(st);
  }

  function closeModal() {
    if (uiState.modalEl) uiState.modalEl.classList.remove("open");
  }

  function buildSlidersHtml(taste) {
    var t = normalizeTaste(taste);
    var defs = [
      { k: "sour",   l: "酸" },
      { k: "sweet",  l: "甜" },
      { k: "bitter", l: "苦" },
      { k: "spicy",  l: "辣" },
      { k: "salty",  l: "咸" },
      { k: "umami",  l: "鲜" }
    ];
    return defs.map(function (d) {
      return (
        '<div class="han-skc-sl">' +
          '<span>' + d.l + '</span>' +
          '<input type="range" min="0" max="100" data-tk="' + d.k + '" value="' + t[d.k] + '" />' +
          '<span class="v" data-tv="' + d.k + '">' + t[d.k] + '</span>' +
        '</div>'
      );
    }).join("");
  }

  function wireSlidersAndPresets(el) {
    var setTaste = function (t) {
      Object.keys(t).forEach(function (k) {
        var r = el.querySelector('input[data-tk="' + k + '"]');
        var v = el.querySelector('span[data-tv="' + k + '"]');
        if (r) r.value = t[k];
        if (v) v.textContent = String(t[k]);
      });
    };
    el.querySelectorAll("input[data-tk]").forEach(function (r) {
      r.oninput = function () {
        var k = r.getAttribute("data-tk");
        var v = el.querySelector('span[data-tv="' + k + '"]');
        if (v) v.textContent = r.value;
      };
    });
    el.querySelectorAll(".han-skc-preset").forEach(function (btn) {
      btn.onclick = function () {
        var pid = btn.getAttribute("data-pid");
        var p = QUICK_PRESETS.find(function (x) { return x.id === pid; });
        if (p) setTaste(p.taste);
      };
    });
    return function readTaste() {
      var out = {};
      el.querySelectorAll("input[data-tk]").forEach(function (r) {
        out[r.getAttribute("data-tk")] = Number(r.value) || 0;
      });
      return normalizeTaste(out);
    };
  }

  function ensureModal() {
    injectStyles();
    if (!uiState.modalEl) {
      var ov = document.createElement("div");
      ov.className = "han-skc-overlay";
      ov.id = "hanSkewerCustomModal";
      ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });
      document.body.appendChild(ov);
      uiState.modalEl = ov;
    }
    return uiState.modalEl;
  }

  function openCreateSauceModal(onCreated) {
    var el = ensureModal();
    var presetBtns = QUICK_PRESETS.map(function (p) {
      return '<button type="button" class="han-skc-preset" data-pid="' + p.id + '">' + p.label + '</button>';
    }).join("");

    el.innerHTML =
      '<div class="han-skc-dialog" role="dialog" aria-modal="true">' +
        '<div class="han-skc-head">' +
          '<span>新增自定酱汁</span>' +
          '<button type="button" class="han-skc-close" id="hanSkcCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-skc-body">' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">酱汁名称（1~12字）</label>' +
            '<input class="han-skc-inp" id="hanSkcName" maxlength="12" placeholder="例：芥末蜂蜜酱 / 百香果酸辣汁 / 氨水怪酱" />' +
          '</div>' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">酱汁色泽与油润光泽</label>' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              '<input type="color" id="hanSkcColor" value="#B8482A" style="width:42px;height:30px;border:none;background:transparent;cursor:pointer;padding:0;" />' +
              '<span style="font-size:11px;color:#6D5242;">光泽</span>' +
              '<input type="range" id="hanSkcGloss" min="20" max="98" value="78" style="flex:1;accent-color:#B84336;" />' +
            '</div>' +
          '</div>' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">六维风味权重（一键预设或手动微调）</label>' +
            '<div class="han-skc-presets">' + presetBtns + '</div>' +
            '<div class="han-skc-grid">' + buildSlidersHtml({ sour: 10, sweet: 30, bitter: 6, spicy: 35, salty: 50, umami: 65 }) + '</div>' +
          '</div>' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">自由风味描述（穿透至 AI 品鉴，支持任意奇异味道）</label>' +
            '<textarea class="han-skc-ta" id="hanSkcDesc" maxlength="90" placeholder="例：先甜后呛鼻的芥末蜂蜜味；或：刺鼻氨水味、臭豆腐腐乳酱…"></textarea>' +
          '</div>' +
          '<div id="hanSkcErr" style="font-size:11px;color:#B83A2D;display:none;"></div>' +
        '</div>' +
        '<div class="han-skc-foot">' +
          '<button type="button" class="han-skc-btn" id="hanSkcCancelBtn">取消</button>' +
          '<button type="button" class="han-skc-btn primary" id="hanSkcSaveBtn">保存并刷酱</button>' +
        '</div>' +
      '</div>';

    el.querySelector("#hanSkcCloseBtn").onclick = closeModal;
    el.querySelector("#hanSkcCancelBtn").onclick = closeModal;
    var readTaste = wireSlidersAndPresets(el);

    el.querySelector("#hanSkcSaveBtn").onclick = async function () {
      var nameVal = String(el.querySelector("#hanSkcName").value || "").trim();
      var hexVal = String(el.querySelector("#hanSkcColor").value || "#B8482A");
      var glossVal = (Number(el.querySelector("#hanSkcGloss").value) || 78) / 100;
      var descVal = String(el.querySelector("#hanSkcDesc").value || "").trim();
      var errEl = el.querySelector("#hanSkcErr");
      errEl.style.display = "none";
      if (!nameVal) {
        errEl.textContent = "请先填写酱汁名称";
        errEl.style.display = "block";
        return;
      }
      try {
        var created = await addCustomSauce({
          name: nameVal,
          hex: hexVal,
          gloss: glossVal,
          taste: readTaste(),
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
    setTimeout(function () { var inp = el.querySelector("#hanSkcName"); if (inp) inp.focus(); }, 60);
  }

  function openAssetFlavorModal(opts) {
    var assetId = opts && opts.assetId;
    if (!assetId) return;
    var existing = getAssetFlavor(assetId);
    var initName = (existing && existing.name) || (opts && opts.defaultName) || "创意食材";
    var initTaste = (existing && existing.taste) || { sour: 8, sweet: 20, bitter: 6, spicy: 10, salty: 35, umami: 60 };
    var initDesc = (existing && existing.flavorDesc) || "";
    var onSaved = opts && opts.onSaved;

    var el = ensureModal();
    var presetBtns = QUICK_PRESETS.map(function (p) {
      return '<button type="button" class="han-skc-preset" data-pid="' + p.id + '">' + p.label + '</button>';
    }).join("");

    el.innerHTML =
      '<div class="han-skc-dialog" role="dialog" aria-modal="true">' +
        '<div class="han-skc-head">' +
          '<span>为创意食材定味</span>' +
          '<button type="button" class="han-skc-close" id="hanSkcCloseBtn" aria-label="关闭">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>' +
          '</button>' +
        '</div>' +
        '<div class="han-skc-body">' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">食材名称（1~14字）</label>' +
            '<input class="han-skc-inp" id="hanSkcName" maxlength="14" value="' + escHtml(initName) + '" placeholder="例：炭烤皮蛋 / 烤榴莲 / 生蒜头" />' +
          '</div>' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">六维本味权重（影响状态栏与综合滋味）</label>' +
            '<div class="han-skc-presets">' + presetBtns + '</div>' +
            '<div class="han-skc-grid">' + buildSlidersHtml(initTaste) + '</div>' +
          '</div>' +
          '<div class="han-skc-field">' +
            '<label class="han-skc-lbl">自由风味描述（穿透至 AI 品鉴，支持任意奇异口感）</label>' +
            '<textarea class="han-skc-ta" id="hanSkcDesc" maxlength="90" placeholder="例：外焦里糯带松花蛋碱香；或：浓郁烤榴莲甜香、刺鼻氨水味…">' + escHtml(initDesc) + '</textarea>' +
          '</div>' +
        '</div>' +
        '<div class="han-skc-foot">' +
          '<button type="button" class="han-skc-btn" id="hanSkcCancelBtn">暂不定味</button>' +
          '<button type="button" class="han-skc-btn primary" id="hanSkcSaveBtn">保存风味</button>' +
        '</div>' +
      '</div>';

    el.querySelector("#hanSkcCloseBtn").onclick = closeModal;
    el.querySelector("#hanSkcCancelBtn").onclick = closeModal;
    var readTaste = wireSlidersAndPresets(el);

    el.querySelector("#hanSkcSaveBtn").onclick = async function () {
      var nameVal = String(el.querySelector("#hanSkcName").value || initName).trim() || "创意食材";
      var descVal = String(el.querySelector("#hanSkcDesc").value || "").trim();
      var saved = await saveAssetFlavor({
        assetId: assetId,
        name: nameVal,
        taste: readTaste(),
        flavorDesc: descVal
      });
      closeModal();
      if (typeof onSaved === "function") onSaved(saved);
    };

    el.classList.add("open");
  }

  function attachDeleteBadge(cardEl, onDelete) {
    injectStyles();
    cardEl.style.position = "relative";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "han-skc-del-badge";
    btn.title = "删除此自定义酱汁";
    btn.innerHTML = '<svg width="8.5" height="8.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
    btn.onclick = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onDelete === "function") onDelete();
    };
    cardEl.appendChild(btn);
    return cardEl;
  }

  function attachFlavorEditBadge(cardEl, hasFlavor, onEdit) {
    injectStyles();
    cardEl.style.position = "relative";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "han-skc-flavor-badge";
    btn.title = "设置此创意食材的自定义风味";
    btn.textContent = hasFlavor ? "已定味" : "定味";
    btn.onclick = function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onEdit === "function") onEdit();
    };
    cardEl.appendChild(btn);
    return cardEl;
  }

  global.HanSkewerCustomEngine = {
    version: VERSION,
    DB_NAME: DB_NAME,
    BUILTIN_SAUCE_TASTES: BUILTIN_SAUCE_TASTES,
    init: init,
    getSnapshot: getSnapshot,
    getAllCustomSauces: getAllCustomSauces,
    getCustomSauceById: getCustomSauceById,
    getSauceTasteById: getSauceTasteById,
    addCustomSauce: addCustomSauce,
    deleteCustomSauce: deleteCustomSauce,
    getAssetFlavor: getAssetFlavor,
    saveAssetFlavor: saveAssetFlavor,
    deleteAssetFlavor: deleteAssetFlavor,
    buildCustomFlavorContext: buildCustomFlavorContext,
    openCreateSauceModal: openCreateSauceModal,
    openAssetFlavorModal: openAssetFlavorModal,
    closeModal: closeModal,
    attachDeleteBadge: attachDeleteBadge,
    attachFlavorEditBadge: attachFlavorEditBadge
  };
})(typeof window !== "undefined" ? window : globalThis);

