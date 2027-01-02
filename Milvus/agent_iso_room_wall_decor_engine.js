/**
 * Milvus/agent_iso_room_wall_decor_engine.js
 * 密探私室 2.5D 等距墙上挂件引擎（纯 IndexedDB 持久化：MilvusIsoRoomDB v3，不占用 localStorage）
 *
 * 核心能力：
 * 1) 资产库管理：支持 1×1 ~ 5×5 任意整数格组合（如 3×3、2×1、1×5）的透明抠图挂件
 * 2) 房间布局原子合并：读写 room_layouts.wallDecors，绝不覆盖 wallL / wallR / floor
 * 3) Smart Clamp 智能贴边夹紧 + AABB 碰撞防重叠 + 点击任意占格精准摘除
 * 4) 左右双墙正向 2:1 等距仿射变换 + 物理视觉比 Contain 等比防拉伸 + 柔和立体投影
 */
(function (global) {
  "use strict";

  var DB_NAME = "MilvusIsoRoomDB";
  var DB_VERSION = 4;
  var STORE_WALLPAPERS = "custom_wallpapers";
  var STORE_FLOORS = "custom_floors";
  var STORE_WALL_DECORS = "custom_wall_decors";
  var STORE_FURNITURES = "custom_furnitures";
  var STORE_LAYOUTS = "room_layouts";

  var builtinCatalogCache = null;
  var customCatalogCache = [];
  var roomDecorsCache = {}; // { [roomKey]: Array<DecorInstance> }
  var imageCache = {};      // { [id]: { img, loaded, error } }
  var dbPromise = null;
  var listeners = [];

  function notifyChange() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (_) {}
    }
  }

  function clampInt(val, min, max, fallback) {
    var n = parseInt(val, 10);
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }

  function getWallSpec() {
    var spec = global.AgentIsoRoomMath && global.AgentIsoRoomMath.SPEC;
    return {
      L: (spec && spec.WALL_LEN) || 15,
      H: (spec && spec.WALL_HEIGHT) || 6
    };
  }

  function normalizeDecorItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    var spanW = clampInt(raw.spanW, 1, 5, 2);
    var spanH = clampInt(raw.spanH, 1, 5, 2);
    var shadow = raw.shadow === "none" || raw.shadow === "deep" ? raw.shadow : "soft";
    return {
      id: String(raw.id || ("custom_wd_" + Date.now())),
      name: String(raw.name || ("挂件 (" + spanW + "×" + spanH + ")")),
      shortName: String(raw.shortName || raw.name || "自制挂件"),
      src: String(raw.src || ""),
      spanW: spanW,
      spanH: spanH,
      flipX: Boolean(raw.flipX),
      shadow: shadow,
      isCustom: raw.isCustom !== false,
      createdAt: raw.createdAt || Date.now()
    };
  }

  // ===================== 1. 内置程序化古风挂件预设（零外部图依赖） =====================
  function buildProceduralDataUrl(w, h, drawFn) {
    if (typeof document === "undefined") return "";
    try {
      var c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      var ctx = c.getContext("2d");
      drawFn(ctx, w, h);
      return c.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  function ensureBuiltinCatalog() {
    if (builtinCatalogCache) return builtinCatalogCache;

    // 1) 青竹中堂挂轴 (1×3)
    var scrollSrc = buildProceduralDataUrl(120, 320, function (ctx, w, h) {
      // 挂绳
      ctx.strokeStyle = "#8C6F4C";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 8);
      ctx.lineTo(w * 0.24, 30);
      ctx.moveTo(w * 0.5, 8);
      ctx.lineTo(w * 0.76, 30);
      ctx.stroke();

      // 绫裱外框
      ctx.fillStyle = "#D8CEB8";
      ctx.fillRect(14, 30, w - 28, h - 54);
      ctx.strokeStyle = "#9C8B6E";
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 30, w - 28, h - 54);

      // 画心宣纸
      ctx.fillStyle = "#F7F1E1";
      ctx.fillRect(24, 52, w - 48, h - 102);
      ctx.strokeStyle = "#CBBBA0";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(24, 52, w - 48, h - 102);

      // 写意墨竹
      ctx.strokeStyle = "#4A5A46";
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h - 62);
      ctx.quadraticCurveTo(w * 0.48, h * 0.55, w * 0.54, 84);
      ctx.stroke();

      ctx.fillStyle = "#5B6F54";
      var leaves = [
        [w * 0.52, 118, -0.5], [w * 0.56, 132, 0.45],
        [w * 0.47, 168, -0.6], [w * 0.53, 184, 0.35],
        [w * 0.45, 212, -0.4]
      ];
      for (var i = 0; i < leaves.length; i++) {
        ctx.save();
        ctx.translate(leaves[i][0], leaves[i][1]);
        ctx.rotate(leaves[i][2]);
        ctx.beginPath();
        ctx.ellipse(12, 0, 14, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 朱红小印
      ctx.fillStyle = "#B84A39";
      ctx.fillRect(w - 42, 72, 10, 10);

      // 上下实木画轴
      ctx.fillStyle = "#6C4C32";
      ctx.fillRect(8, 26, w - 16, 8);
      ctx.fillRect(6, h - 28, w - 12, 10);
      ctx.fillStyle = "#BFA072";
      ctx.fillRect(4, h - 27, 4, 8);
      ctx.fillRect(w - 8, h - 27, 4, 8);
    });

    // 2) 雅韵横匾 (3×1)
    var plaqueSrc = buildProceduralDataUrl(320, 112, function (ctx, w, h) {
      // 深胡桃木底板
      ctx.fillStyle = "#4A3626";
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(10, 12, w - 20, h - 24, 8) : ctx.rect(10, 12, w - 20, h - 24);
      ctx.fill();

      // 描金双框
      ctx.strokeStyle = "#D4AF72";
      ctx.lineWidth = 3.5;
      ctx.strokeRect(18, 20, w - 36, h - 40);
      ctx.strokeStyle = "rgba(212, 175, 114, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(24, 26, w - 48, h - 52);

      // 题字
      ctx.fillStyle = "#EBD19E";
      ctx.font = "700 32px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("清 静 雅 居", w * 0.5, h * 0.52);

      // 左侧朱印
      ctx.fillStyle = "#B84A39";
      ctx.fillRect(36, h * 0.5 - 8, 12, 16);
    });

    builtinCatalogCache = [
      {
        id: "builtin_wd_scroll_1x3",
        name: "青竹中堂 (1×3)",
        shortName: "青竹中堂",
        src: scrollSrc,
        spanW: 1,
        spanH: 3,
        flipX: false,
        shadow: "soft",
        isCustom: false,
        createdAt: 1
      },
      {
        id: "builtin_wd_plaque_3x1",
        name: "雅韵横匾 (3×1)",
        shortName: "雅韵横匾",
        src: plaqueSrc,
        spanW: 3,
        spanH: 1,
        flipX: false,
        shadow: "soft",
        isCustom: false,
        createdAt: 2
      }
    ];
    return builtinCatalogCache;
  }

  // ===================== 2. IndexedDB (MilvusIsoRoomDB v3) =====================
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_WALLPAPERS)) {
          db.createObjectStore(STORE_WALLPAPERS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_FLOORS)) {
          db.createObjectStore(STORE_FLOORS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_WALL_DECORS)) {
          db.createObjectStore(STORE_WALL_DECORS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_FURNITURES)) {
          db.createObjectStore(STORE_FURNITURES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_LAYOUTS)) {
          db.createObjectStore(STORE_LAYOUTS, { keyPath: "roomKey" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error("Failed to open MilvusIsoRoomDB")); };
    });
    return dbPromise;
  }

  function idbGetAll(storeName) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        if (!db.objectStoreNames.contains(storeName)) {
          resolve([]);
          return;
        }
        var tx = db.transaction(storeName, "readonly");
        var req = tx.objectStore(storeName).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbPut(storeName, record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, "readwrite");
        var req = tx.objectStore(storeName).put(record);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbDelete(storeName, key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, "readwrite");
        var req = tx.objectStore(storeName).delete(key);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbMergePutWallDecors(roomKey, decorsArr) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_LAYOUTS, "readwrite");
        var store = tx.objectStore(STORE_LAYOUTS);
        var getReq = store.get(roomKey);
        getReq.onsuccess = function () {
          var existing = getReq.result && typeof getReq.result === "object"
            ? Object.assign({}, getReq.result)
            : { roomKey: roomKey, wallL: {}, wallR: {}, floor: {} };
          existing.roomKey = roomKey;
          existing.wallDecors = decorsArr.slice();
          existing.updatedAt = Date.now();
          var putReq = store.put(existing);
          putReq.onsuccess = function () { resolve(true); };
          putReq.onerror = function () { reject(putReq.error); };
        };
        getReq.onerror = function () { reject(getReq.error); };
      });
    });
  }

  function hydrateFromDB() {
    ensureBuiltinCatalog();
    return Promise.all([
      idbGetAll(STORE_WALL_DECORS).catch(function () { return []; }),
      idbGetAll(STORE_LAYOUTS).catch(function () { return []; })
    ]).then(function (res) {
      var list = (res[0] || []).map(normalizeDecorItem).filter(Boolean);
      list.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      customCatalogCache = list;

      var layouts = res[1] || [];
      var map = {};
      for (var i = 0; i < layouts.length; i++) {
        var rec = layouts[i];
        if (rec && rec.roomKey) {
          map[rec.roomKey] = Array.isArray(rec.wallDecors) ? rec.wallDecors.slice() : [];
        }
      }
      roomDecorsCache = map;

      for (var j = 0; j < customCatalogCache.length; j++) {
        getDecorImage(customCatalogCache[j].id);
      }
      notifyChange();
    });
  }

  // ===================== 3. 资产库与图片缓存 =====================
  function getCatalog() {
    return ensureBuiltinCatalog().concat(customCatalogCache);
  }

  function getCatalogItem(id) {
    var all = getCatalog();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return null;
  }

  function getDefaultDecor() {
    var all = getCatalog();
    return all[0] || null;
  }

  function getDecorImage(id) {
    if (typeof Image === "undefined") return null;
    var item = getCatalogItem(id);
    if (!item || !item.src) return null;

    var entry = imageCache[item.id];
    if (!entry) {
      var img = new Image();
      entry = { img: img, loaded: false, error: false };
      imageCache[item.id] = entry;
      img.onload = function () {
        entry.loaded = true;
        notifyChange();
      };
      img.onerror = function () {
        entry.error = true;
      };
      img.src = item.src;
    }
    return entry.loaded ? entry.img : null;
  }

  function addCustomDecor(rawItem) {
    var entry = normalizeDecorItem(rawItem);
    if (!entry || !entry.src) return null;
    entry.isCustom = true;

    var replaced = false;
    for (var i = 0; i < customCatalogCache.length; i++) {
      if (customCatalogCache[i].id === entry.id) {
        customCatalogCache[i] = entry;
        replaced = true;
        break;
      }
    }
    if (!replaced) customCatalogCache.push(entry);

    delete imageCache[entry.id];
    getDecorImage(entry.id);
    notifyChange();

    idbPut(STORE_WALL_DECORS, entry).catch(function (err) {
      console.warn("[AgentIsoRoomWallDecor] IDB put decor failed:", err);
    });
    return entry;
  }

  function removeCustomDecor(id) {
    customCatalogCache = customCatalogCache.filter(function (x) { return x.id !== id; });
    delete imageCache[id];
    notifyChange();
    idbDelete(STORE_WALL_DECORS, id).catch(function (err) {
      console.warn("[AgentIsoRoomWallDecor] IDB delete decor failed:", err);
    });
    return getCatalog();
  }

  // ===================== 4. 碰撞检测、Smart Clamp 与布局管理 =====================
  function getRoomKey(char) {
    if (!char) return "default_agent";
    return String(char.id || char.charId || char.name || char.nickname || "default_agent");
  }

  function getRoomDecors(char) {
    var key = getRoomKey(char);
    var arr = roomDecorsCache[key];
    return Array.isArray(arr) ? arr.slice() : [];
  }

  function persistRoomDecors(key, arr) {
    var copy = arr.slice();
    roomDecorsCache[key] = copy;
    idbMergePutWallDecors(key, copy).catch(function (err) {
      console.warn("[AgentIsoRoomWallDecor] IDB merge wallDecors failed:", err);
    });
    return copy.slice();
  }

  function rectsOverlap(a, b) {
    if (a.plane !== b.plane) return false;
    return !(
      a.col + a.spanW <= b.col ||
      b.col + b.spanW <= a.col ||
      a.z + a.spanH <= b.z ||
      b.z + b.spanH <= a.z
    );
  }

  function findDecorAt(decorsList, plane, hitCol, hitZ) {
    if (!Array.isArray(decorsList)) return null;
    for (var i = decorsList.length - 1; i >= 0; i--) {
      var d = decorsList[i];
      if (
        d &&
        d.plane === plane &&
        hitCol >= d.col &&
        hitCol < d.col + d.spanW &&
        hitZ >= d.z &&
        hitZ < d.z + d.spanH
      ) {
        return d;
      }
    }
    return null;
  }

  /**
   * Smart Clamp 智能夹紧 + 碰撞校验
   */
  function computePlacement(plane, hitCol, hitZ, spanW, spanH, existingDecors) {
    if (plane !== "wallL" && plane !== "wallR") return null;
    var spec = getWallSpec();
    var w = clampInt(spanW, 1, Math.min(5, spec.L), 1);
    var h = clampInt(spanH, 1, Math.min(5, spec.H), 1);

    var hitExisting = findDecorAt(existingDecors || [], plane, hitCol, hitZ);

    var col = clampInt(hitCol - Math.floor(w / 2), 0, Math.max(0, spec.L - w), 0);
    var z = clampInt(hitZ - Math.floor(h / 2), 0, Math.max(0, spec.H - h), 0);
    var candidate = { plane: plane, col: col, z: z, spanW: w, spanH: h };

    var collision = false;
    var list = existingDecors || [];
    for (var i = 0; i < list.length; i++) {
      if (rectsOverlap(candidate, list[i])) {
        collision = true;
        break;
      }
    }

    return {
      plane: plane,
      col: col,
      z: z,
      spanW: w,
      spanH: h,
      valid: !collision,
      hitExisting: hitExisting
    };
  }

  function placeOrToggleDecor(char, plane, hitCol, hitZ, decorId, flipOverride) {
    var key = getRoomKey(char);
    var list = getRoomDecors(char);
    if (plane !== "wallL" && plane !== "wallR") {
      return { action: "noop", decors: list };
    }

    // 1) 点击位置已有挂件 -> 一键摘除
    var hitExisting = findDecorAt(list, plane, hitCol, hitZ);
    if (hitExisting) {
      var nextAfterRemove = list.filter(function (x) { return x.uid !== hitExisting.uid; });
      return {
        action: "removed",
        removed: hitExisting,
        decors: persistRoomDecors(key, nextAfterRemove)
      };
    }

    // 2) 放置新挂件
    var item = getCatalogItem(decorId) || getDefaultDecor();
    if (!item) return { action: "noop", decors: list };

    var check = computePlacement(plane, hitCol, hitZ, item.spanW, item.spanH, list);
    if (!check || !check.valid) {
      return { action: "blocked", decors: list };
    }

    var inst = {
      uid: "wd_inst_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      decorId: item.id,
      plane: check.plane,
      col: check.col,
      z: check.z,
      spanW: check.spanW,
      spanH: check.spanH,
      flipX: typeof flipOverride === "boolean" ? flipOverride : Boolean(item.flipX)
    };
    list.push(inst);
    return {
      action: "placed",
      placed: inst,
      decors: persistRoomDecors(key, list)
    };
  }

  function clearRoomDecors(char) {
    var key = getRoomKey(char);
    return persistRoomDecors(key, []);
  }

  // ===================== 5. 双墙 2:1 等距等比渲染 + 立体墙面投影 =====================
  function drawDecorOnWall(ctx, M, plane, col, z, spanW, spanH, img, opts) {
    if (!ctx || !M || !img) return;
    var tw = M.SPEC.TILE_HALF_W;
    var th = M.SPEC.TILE_HALF_H;
    var zh = M.SPEC.CELL_Z_H;

    var imgW = img.naturalWidth || img.width || 128;
    var imgH = img.naturalHeight || img.height || 128;
    if (imgW <= 0 || imgH <= 0) return;

    var o = opts || {};
    var flipX = Boolean(o.flipX);
    var shadow = o.shadow || "soft";

    // 计算墙面区域在屏幕上的真实视觉宽高比，确保挂件等比 Contain 不拉伸
    var visW = spanW * Math.sqrt(tw * tw + th * th);
    var visH = spanH * zh;
    var visRatio = visW / Math.max(1, visH);
    var imgRatio = imgW / Math.max(1, imgH);

    var pad = 0.04; // 4% 安全呼吸留白
    var maxNorm = 1 - pad * 2;
    var dw, dh;
    if (imgRatio > visRatio) {
      dw = maxNorm;
      dh = maxNorm * (visRatio / imgRatio);
    } else {
      dh = maxNorm;
      dw = maxNorm * (imgRatio / visRatio);
    }
    var dx = (1 - dw) * 0.5;
    var dy = (1 - dh) * 0.5;

    ctx.save();
    if (plane === "wallL") {
      var pTL = M.project(0, col + spanW, z + spanH);
      ctx.transform(spanW * tw, -spanW * th, 0, spanH * zh, pTL.x, pTL.y);
    } else if (plane === "wallR") {
      var rTL = M.project(col, 0, z + spanH);
      ctx.transform(spanW * tw, spanW * th, 0, spanH * zh, rTL.x, rTL.y);
    } else {
      ctx.restore();
      return;
    }

    // 立体墙面柔和投影（基于透明轮廓，零像素回读，兼容 file://）
    if (shadow !== "none") {
      ctx.shadowColor = shadow === "deep" ? "rgba(26, 18, 12, 0.42)" : "rgba(32, 24, 16, 0.26)";
      ctx.shadowBlur = shadow === "deep" ? 9 : 5;
      ctx.shadowOffsetX = plane === "wallL" ? 3 : -3;
      ctx.shadowOffsetY = shadow === "deep" ? 5 : 3;
    }

    if (flipX) {
      ctx.translate(1, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function renderWallDecors(ctx, M, roomDecors) {
    if (!ctx || !M || !Array.isArray(roomDecors) || !roomDecors.length) return;
    for (var i = 0; i < roomDecors.length; i++) {
      var inst = roomDecors[i];
      if (!inst || !inst.decorId) continue;
      var item = getCatalogItem(inst.decorId);
      var img = getDecorImage(inst.decorId);
      if (item && img) {
        drawDecorOnWall(ctx, M, inst.plane, inst.col, inst.z, inst.spanW || item.spanW, inst.spanH || item.spanH, img, {
          flipX: typeof inst.flipX === "boolean" ? inst.flipX : item.flipX,
          shadow: item.shadow || "soft"
        });
      }
    }
  }

  function renderPreviewDecor(ctx, M, plane, col, z, spanW, spanH, imgSource, opts) {
    drawDecorOnWall(ctx, M, plane, col, z, spanW, spanH, imgSource, opts);
  }

  function subscribeChange(fn) {
    if (typeof fn === "function" && listeners.indexOf(fn) === -1) {
      listeners.push(fn);
    }
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx !== -1) listeners.splice(idx, 1);
    };
  }

  if (typeof Image !== "undefined") {
    var builtins = ensureBuiltinCatalog();
    for (var c = 0; c < builtins.length; c++) {
      getDecorImage(builtins[c].id);
    }
  }
  hydrateFromDB();

  global.AgentIsoRoomWallDecorEngine = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    getCatalog: getCatalog,
    getCatalogItem: getCatalogItem,
    getDefaultDecor: getDefaultDecor,
    addCustomDecor: addCustomDecor,
    removeCustomDecor: removeCustomDecor,
    getRoomDecors: getRoomDecors,
    findDecorAt: findDecorAt,
    computePlacement: computePlacement,
    placeOrToggleDecor: placeOrToggleDecor,
    clearRoomDecors: clearRoomDecors,
    renderWallDecors: renderWallDecors,
    renderPreviewDecor: renderPreviewDecor,
    subscribeImageReady: subscribeChange,
    subscribeChange: subscribeChange,
    reloadFromDB: hydrateFromDB
  };
})(typeof window !== "undefined" ? window : globalThis);

