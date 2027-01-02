/**
 * Milvus/agent_iso_room_wallpaper_engine.js
 * 密探私室 2.5D 等距墙纸引擎（纯 IndexedDB 持久化：MilvusIsoRoomDB，不占用 localStorage）
 * 支持：
 * 1) 单条重复（spanCols = 1）：每列重复同一条 1×6 竖条
 * 2) 整图循环（spanCols > 1）：按列号自动切分并无缝拼接整张图，横跨整面 15×6 墙循环平铺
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

  var BUILTIN_CATALOG = [
    {
      id: "tongyong_ui_center_1x6",
      name: "通用UI · 单条重复 (1×6)",
      shortName: "单条重复 (1×6)",
      src: "Milvus/assets/iso_room/wallpaper_strip_tongyong_1x6.png",
      spanCols: 1
    },
    {
      id: "tongyong_ui_full_4x6",
      name: "通用UI · 整图循环 (4×6)",
      shortName: "整图循环 (4×6)",
      src: "Milvus/assets/iso_room/wallpaper_full_tongyong_4x6.png",
      spanCols: 4
    }
  ];

  // 内存高速缓存（保障 60fps Canvas 渲染零阻塞，后台异步同步到 IndexedDB）
  var customCatalogCache = [];
  var roomLayoutsCache = {};
  var imageCache = {};
  var dbPromise = null;
  var listeners = [];

  function notifyChange() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](); } catch (_) {}
    }
  }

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
      req.onsuccess = function (ev) {
        resolve(ev.target.result);
      };
      req.onerror = function (ev) {
        reject(ev.target.error || new Error("Failed to open MilvusIsoRoomDB"));
      };
    });
    return dbPromise;
  }

  function idbGetAll(storeName) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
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

  function hydrateFromDB() {
    return Promise.all([
      idbGetAll(STORE_WALLPAPERS).catch(function () { return []; }),
      idbGetAll(STORE_LAYOUTS).catch(function () { return []; })
    ]).then(function (res) {
      var wps = res[0] || [];
      wps.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      customCatalogCache = wps;

      var layouts = res[1] || [];
      var map = {};
      for (var i = 0; i < layouts.length; i++) {
        var rec = layouts[i];
        if (rec && rec.roomKey) {
          map[rec.roomKey] = {
            wallL: rec.wallL && typeof rec.wallL === "object" ? rec.wallL : {},
            wallR: rec.wallR && typeof rec.wallR === "object" ? rec.wallR : {}
          };
        }
      }
      roomLayoutsCache = map;

      for (var j = 0; j < customCatalogCache.length; j++) {
        getWallpaperImage(customCatalogCache[j].id);
      }
      notifyChange();
    });
  }

  function getCatalog() {
    return BUILTIN_CATALOG.concat(customCatalogCache);
  }

  function getCatalogItem(id) {
    var all = getCatalog();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return all[0];
  }

  function getWallpaperImage(id) {
    var item = getCatalogItem(id);
    if (!item) return null;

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

  function addCustomWallpaper(item) {
    if (!item || !item.src) return null;
    var entry = {
      id: item.id || ("custom_wp_" + Date.now()),
      name: item.name || "自定义墙纸",
      shortName: item.shortName || item.name || "自定义墙纸",
      src: item.src,
      spanCols: Math.max(1, Math.min(15, parseInt(item.spanCols, 10) || 1)),
      isCustom: true,
      createdAt: item.createdAt || Date.now()
    };

    // 同步更新内存缓存，确保界面瞬间可见
    var replaced = false;
    for (var i = 0; i < customCatalogCache.length; i++) {
      if (customCatalogCache[i].id === entry.id) {
        customCatalogCache[i] = entry;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      customCatalogCache.push(entry);
    }

    delete imageCache[entry.id];
    getWallpaperImage(entry.id);
    notifyChange();

    // 异步持久化写入 IndexedDB
    idbPut(STORE_WALLPAPERS, entry).catch(function (err) {
      console.warn("[AgentIsoRoomWallpaper] IDB put wallpaper failed:", err);
    });

    return entry;
  }

  function removeCustomWallpaper(id) {
    customCatalogCache = customCatalogCache.filter(function (x) { return x.id !== id; });
    delete imageCache[id];
    notifyChange();
    idbDelete(STORE_WALLPAPERS, id).catch(function (err) {
      console.warn("[AgentIsoRoomWallpaper] IDB delete wallpaper failed:", err);
    });
    return getCatalog();
  }

  function getRoomKey(char) {
    if (!char) return "default_agent";
    return String(char.id || char.charId || char.name || char.nickname || "default_agent");
  }

  function getRoomWallpapers(char) {
    var key = getRoomKey(char);
    var rec = roomLayoutsCache[key];
    if (!rec) return { wallL: {}, wallR: {} };
    return {
      wallL: Object.assign({}, rec.wallL),
      wallR: Object.assign({}, rec.wallR)
    };
  }

  function idbMergePutWallLayout(roomKey, wallL, wallR) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_LAYOUTS, "readwrite");
        var store = tx.objectStore(STORE_LAYOUTS);
        var getReq = store.get(roomKey);
        getReq.onsuccess = function () {
          var existing = getReq.result && typeof getReq.result === "object"
            ? Object.assign({}, getReq.result)
            : { roomKey: roomKey };
          existing.roomKey = roomKey;
          existing.wallL = Object.assign({}, wallL);
          existing.wallR = Object.assign({}, wallR);
          existing.updatedAt = Date.now();
          var putReq = store.put(existing);
          putReq.onsuccess = function () { resolve(true); };
          putReq.onerror = function () { reject(putReq.error); };
        };
        getReq.onerror = function () { reject(getReq.error); };
      });
    });
  }

  function persistRoomLayout(key, rec) {
    roomLayoutsCache[key] = {
      wallL: Object.assign({}, rec.wallL),
      wallR: Object.assign({}, rec.wallR)
    };
    idbMergePutWallLayout(key, roomLayoutsCache[key].wallL, roomLayoutsCache[key].wallR).catch(function (err) {
      console.warn("[AgentIsoRoomWallpaper] IDB merge layout failed:", err);
    });
    return {
      wallL: Object.assign({}, roomLayoutsCache[key].wallL),
      wallR: Object.assign({}, roomLayoutsCache[key].wallR)
    };
  }

  function toggleColumn(char, plane, colIndex, wallpaperId) {
    if (plane !== "wallL" && plane !== "wallR") return getRoomWallpapers(char);
    var key = getRoomKey(char);
    var rec = getRoomWallpapers(char);
    var colKey = String(colIndex);
    var targetId = wallpaperId || BUILTIN_CATALOG[0].id;

    if (rec[plane][colKey] === targetId) {
      delete rec[plane][colKey];
    } else {
      rec[plane][colKey] = targetId;
    }
    return persistRoomLayout(key, rec);
  }

  function fillAllWalls(char, wallpaperId) {
    var key = getRoomKey(char);
    var targetId = wallpaperId || BUILTIN_CATALOG[0].id;
    var wallL = {};
    var wallR = {};
    var L = global.AgentIsoRoomMath ? global.AgentIsoRoomMath.SPEC.WALL_LEN : 15;
    for (var i = 0; i < L; i++) {
      wallL[String(i)] = targetId;
      wallR[String(i)] = targetId;
    }
    return persistRoomLayout(key, { wallL: wallL, wallR: wallR });
  }

  function clearRoom(char) {
    var key = getRoomKey(char);
    return persistRoomLayout(key, { wallL: {}, wallR: {} });
  }

  /**
   * 将墙纸（单条或整图第 sliceIdx 份切片）以标准 2:1 等距仿射矩阵精确贴合到左墙或右墙单列
   */
  function drawStripOnColumn(ctx, M, plane, colIndex, img, spanCols) {
    var H = M.SPEC.WALL_HEIGHT;
    var L = M.SPEC.WALL_LEN;
    var tw = M.SPEC.TILE_HALF_W;
    var th = M.SPEC.TILE_HALF_H;
    var totalH = H * M.SPEC.CELL_Z_H;
    var span = Math.max(1, spanCols || 1);

    var visualCol = plane === "wallL" ? (L - 1 - colIndex) : colIndex;
    var sliceIdx = ((visualCol % span) + span) % span;
    var imgW = img.naturalWidth || img.width || 128;
    var imgH = img.naturalHeight || img.height || 768;
    var sx = (sliceIdx / span) * imgW;
    var sw = imgW / span;

    ctx.save();
    if (plane === "wallL") {
      var pTL = M.project(0, colIndex + 1, H);
      ctx.beginPath();
      ctx.moveTo(pTL.x, pTL.y);
      ctx.lineTo(pTL.x + tw, pTL.y - th);
      ctx.lineTo(pTL.x + tw, pTL.y - th + totalH);
      ctx.lineTo(pTL.x, pTL.y + totalH);
      ctx.closePath();
      ctx.clip();

      ctx.transform(tw, -th, 0, totalH, pTL.x, pTL.y);
      ctx.drawImage(img, sx, 0, sw, imgH, -0.012, 0, 1.024, 1);

      ctx.fillStyle = "rgba(255, 250, 240, 0.04)";
      ctx.fillRect(0, 0, 1, 1);
    } else if (plane === "wallR") {
      var rTL = M.project(colIndex, 0, H);
      ctx.beginPath();
      ctx.moveTo(rTL.x, rTL.y);
      ctx.lineTo(rTL.x + tw, rTL.y + th);
      ctx.lineTo(rTL.x + tw, rTL.y + th + totalH);
      ctx.lineTo(rTL.x, rTL.y + totalH);
      ctx.closePath();
      ctx.clip();

      ctx.transform(tw, th, 0, totalH, rTL.x, rTL.y);
      ctx.drawImage(img, sx, 0, sw, imgH, -0.012, 0, 1.024, 1);

      ctx.fillStyle = "rgba(56, 44, 30, 0.08)";
      ctx.fillRect(0, 0, 1, 1);
    }
    ctx.restore();
  }

  function renderWallpapers(ctx, M, roomWallpapers) {
    if (!ctx || !M || !roomWallpapers) return;
    var L = M.SPEC.WALL_LEN;

    var leftMap = roomWallpapers.wallL || {};
    for (var v = 0; v < L; v++) {
      var lid = leftMap[String(v)];
      if (!lid) continue;
      var lItem = getCatalogItem(lid);
      var lImg = getWallpaperImage(lid);
      if (lImg && lItem) {
        drawStripOnColumn(ctx, M, "wallL", v, lImg, lItem.spanCols);
      }
    }

    var rightMap = roomWallpapers.wallR || {};
    for (var u = 0; u < L; u++) {
      var rid = rightMap[String(u)];
      if (!rid) continue;
      var rItem = getCatalogItem(rid);
      var rImg = getWallpaperImage(rid);
      if (rImg && rItem) {
        drawStripOnColumn(ctx, M, "wallR", u, rImg, rItem.spanCols);
      }
    }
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

  // 启动预加载内置图 + 从 IndexedDB 恢复自定义墙纸与装修布局
  if (typeof Image !== "undefined") {
    for (var c = 0; c < BUILTIN_CATALOG.length; c++) {
      getWallpaperImage(BUILTIN_CATALOG[c].id);
    }
  }
  hydrateFromDB();

  global.AgentIsoRoomWallpaperEngine = {
    CATALOG: BUILTIN_CATALOG,
    getCatalog: getCatalog,
    getCatalogItem: getCatalogItem,
    getDefaultWallpaper: function () { return getCatalog()[0]; },
    addCustomWallpaper: addCustomWallpaper,
    removeCustomWallpaper: removeCustomWallpaper,
    getRoomWallpapers: getRoomWallpapers,
    toggleColumn: toggleColumn,
    fillAllWalls: fillAllWalls,
    clearRoom: clearRoom,
    renderWallpapers: renderWallpapers,
    subscribeImageReady: subscribeChange,
    subscribeChange: subscribeChange,
    reloadFromDB: hydrateFromDB
  };
})(typeof window !== "undefined" ? window : globalThis);
