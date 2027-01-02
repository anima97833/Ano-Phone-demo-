/**
 * Milvus/agent_iso_room_floor_engine.js
 * 密探私室 2.5D 等距地板引擎（纯 IndexedDB 持久化：MilvusIsoRoomDB v2，不占用 localStorage）
 *
 * 核心特性：
 * 1) 支持三种铺装模式：
 *    - tile_1x1   : 单砖平铺（1×1 格）
 *    - matrix_nxm : 拼花矩阵循环（2×2 ~ 6×6 格）
 *    - full_15x15 : 整图铺满（15×15 格）
 * 2) 支持三种拼接增强：
 *    - mirror   : 奇偶镜像无缝拼接（消除普通非无缝图的接缝）
 *    - stagger  : 奇数行半格工字错缝（适合木板/石砖）
 *    - rotation : 0° / 90° / 180° / 270° 旋转朝向
 * 3) 离屏正交烘焙 + 单次 2:1 等距仿射贴图：
 *    将 15×15（225 格）地板烘焙到离屏正交画布，主画布每帧仅需 1 次 drawImage，
 *    彻底消除 225 格之间的亚像素白缝，60fps 零卡顿，且未铺格子透明露底（支持局部地毯）。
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

  var BAKE_CELL_PX = 64;

  // 内存高速缓存（保障 60fps Canvas 渲染零阻塞，后台异步同步到 IndexedDB）
  var builtinCatalogCache = null;
  var customCatalogCache = [];
  var roomFloorCache = {}; // { [roomKey]: { "u,v": floorId } }
  var imageCache = {};     // { [id]: { img, loaded, error, ver } }
  var dbPromise = null;
  var listeners = [];
  var imageVersionSeq = 1;

  // 离屏正交烘焙复用缓存（全引擎仅维护 1 张离屏画布，避免重复分配显存）
  var bakeState = {
    canvas: null,
    ctx: null,
    key: "",
    uCount: 0,
    vCount: 0
  };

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

  function normalizeRotation(rot) {
    var r = parseInt(rot, 10) || 0;
    r = ((r % 360) + 360) % 360;
    if (r === 90 || r === 180 || r === 270) return r;
    return 0;
  }

  function normalizeFloorItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    var mode = raw.mode;
    if (mode !== "tile_1x1" && mode !== "matrix_nxm" && mode !== "full_15x15") {
      mode = "tile_1x1";
    }
    var spanU = 1;
    var spanV = 1;
    if (mode === "matrix_nxm") {
      spanU = clampInt(raw.spanU, 2, 6, 2);
      spanV = clampInt(raw.spanV, 2, 6, 2);
    } else if (mode === "full_15x15") {
      spanU = 15;
      spanV = 15;
    }
    return {
      id: String(raw.id || ("custom_fl_" + Date.now())),
      name: String(raw.name || "自定义地板"),
      shortName: String(raw.shortName || raw.name || "自定义地板"),
      src: String(raw.src || ""),
      mode: mode,
      spanU: spanU,
      spanV: spanV,
      mirror: Boolean(raw.mirror),
      stagger: Boolean(raw.stagger),
      rotation: normalizeRotation(raw.rotation),
      isCustom: raw.isCustom !== false,
      createdAt: raw.createdAt || Date.now()
    };
  }

  // ===================== 1. 内置程序化古风地板预设（零外部图依赖） =====================
  function buildProceduralDataUrl(size, drawFn) {
    if (typeof document === "undefined") return "";
    try {
      var c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      var ctx = c.getContext("2d");
      drawFn(ctx, size);
      return c.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  function ensureBuiltinCatalog() {
    if (builtinCatalogCache) return builtinCatalogCache;

    var bluestoneSrc = buildProceduralDataUrl(128, function (ctx, s) {
      ctx.fillStyle = "#8D9691";
      ctx.fillRect(0, 0, s, s);
      var grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, "rgba(235, 240, 236, 0.22)");
      grad.addColorStop(0.5, "rgba(130, 140, 134, 0.05)");
      grad.addColorStop(1, "rgba(56, 64, 60, 0.18)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      // 细腻石斑纹理
      for (var i = 0; i < 42; i++) {
        var rx = ((i * 37) % 116) + 6;
        var ry = ((i * 53) % 116) + 6;
        var rr = (i % 3) + 1.2;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.09)" : "rgba(42,50,46,0.11)";
        ctx.beginPath();
        ctx.arc(rx, ry, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      // 四周细石缝
      ctx.strokeStyle = "rgba(54, 62, 58, 0.42)";
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, s - 3, s - 3);
      ctx.strokeStyle = "rgba(245, 248, 245, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(4, 4, s - 8, s - 8);
    });

    var tatamiSrc = buildProceduralDataUrl(192, function (ctx, s) {
      ctx.fillStyle = "#D8CCA8";
      ctx.fillRect(0, 0, s, s);
      // 细密竹席编织纹理
      for (var y = 0; y < s; y += 4) {
        ctx.fillStyle = (y % 8 === 0) ? "rgba(176, 158, 114, 0.32)" : "rgba(250, 244, 224, 0.28)";
        ctx.fillRect(0, y, s, 2);
      }
      for (var x = 0; x < s; x += 12) {
        ctx.fillStyle = "rgba(148, 132, 92, 0.14)";
        ctx.fillRect(x, 0, 1, s);
      }
      // 苔藓绿包边
      ctx.strokeStyle = "#5B6A52";
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, s - 10, s - 10);
      ctx.strokeStyle = "rgba(232, 220, 184, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(11, 11, s - 22, s - 22);
    });

    builtinCatalogCache = [
      {
        id: "builtin_floor_bluestone_1x1",
        name: "青石方砖 (1×1)",
        shortName: "青石方砖",
        src: bluestoneSrc,
        mode: "tile_1x1",
        spanU: 1,
        spanV: 1,
        mirror: false,
        stagger: true,
        rotation: 0,
        isCustom: false,
        createdAt: 1
      },
      {
        id: "builtin_floor_tatami_2x2",
        name: "素雅席纹 (2×2)",
        shortName: "素雅席纹",
        src: tatamiSrc,
        mode: "matrix_nxm",
        spanU: 2,
        spanV: 2,
        mirror: false,
        stagger: false,
        rotation: 0,
        isCustom: false,
        createdAt: 2
      }
    ];
    return builtinCatalogCache;
  }

  // ===================== 2. IndexedDB (MilvusIsoRoomDB v2) =====================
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

  /**
   * 原子合并写回 room_layouts，保留 wallL / wallR 及其他字段，绝不覆盖墙纸数据
   */
  function idbMergePutFloorLayout(roomKey, floorMap) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_LAYOUTS, "readwrite");
        var store = tx.objectStore(STORE_LAYOUTS);
        var getReq = store.get(roomKey);
        getReq.onsuccess = function () {
          var existing = getReq.result && typeof getReq.result === "object"
            ? Object.assign({}, getReq.result)
            : { roomKey: roomKey, wallL: {}, wallR: {} };
          existing.roomKey = roomKey;
          existing.floor = Object.assign({}, floorMap);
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
      idbGetAll(STORE_FLOORS).catch(function () { return []; }),
      idbGetAll(STORE_LAYOUTS).catch(function () { return []; })
    ]).then(function (res) {
      var list = (res[0] || []).map(normalizeFloorItem).filter(Boolean);
      list.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      customCatalogCache = list;

      var layouts = res[1] || [];
      var map = {};
      for (var i = 0; i < layouts.length; i++) {
        var rec = layouts[i];
        if (rec && rec.roomKey) {
          map[rec.roomKey] = rec.floor && typeof rec.floor === "object"
            ? Object.assign({}, rec.floor)
            : {};
        }
      }
      roomFloorCache = map;

      for (var j = 0; j < customCatalogCache.length; j++) {
        getFloorImage(customCatalogCache[j].id);
      }
      invalidateBake();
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
    return all[0] || null;
  }

  function getFloorImage(id) {
    if (typeof Image === "undefined") return null;
    var item = getCatalogItem(id);
    if (!item || !item.src) return null;

    var entry = imageCache[item.id];
    if (!entry) {
      var img = new Image();
      entry = { img: img, loaded: false, error: false, ver: imageVersionSeq++ };
      imageCache[item.id] = entry;
      img.onload = function () {
        entry.loaded = true;
        entry.ver = imageVersionSeq++;
        invalidateBake();
        notifyChange();
      };
      img.onerror = function () {
        entry.error = true;
      };
      img.src = item.src;
    }
    return entry.loaded ? entry.img : null;
  }

  function addCustomFloor(rawItem) {
    var entry = normalizeFloorItem(rawItem);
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
    if (!replaced) {
      customCatalogCache.push(entry);
    }

    delete imageCache[entry.id];
    getFloorImage(entry.id);
    invalidateBake();
    notifyChange();

    idbPut(STORE_FLOORS, entry).catch(function (err) {
      console.warn("[AgentIsoRoomFloor] IDB put floor failed:", err);
    });

    return entry;
  }

  function removeCustomFloor(id) {
    customCatalogCache = customCatalogCache.filter(function (x) { return x.id !== id; });
    delete imageCache[id];
    invalidateBake();
    notifyChange();
    idbDelete(STORE_FLOORS, id).catch(function (err) {
      console.warn("[AgentIsoRoomFloor] IDB delete floor failed:", err);
    });
    return getCatalog();
  }

  // ===================== 4. 房间地板布局读写 =====================
  function getRoomKey(char) {
    if (!char) return "default_agent";
    return String(char.id || char.charId || char.name || char.nickname || "default_agent");
  }

  function cellKey(u, v) {
    return String(u) + "," + String(v);
  }

  function getRoomFloor(char) {
    var key = getRoomKey(char);
    var rec = roomFloorCache[key];
    return rec ? Object.assign({}, rec) : {};
  }

  function persistFloorMap(key, floorMap) {
    var copy = Object.assign({}, floorMap);
    roomFloorCache[key] = copy;
    invalidateBake();
    idbMergePutFloorLayout(key, copy).catch(function (err) {
      console.warn("[AgentIsoRoomFloor] IDB merge floor layout failed:", err);
    });
    return Object.assign({}, copy);
  }

  function getGridSpec() {
    var spec = global.AgentIsoRoomMath && global.AgentIsoRoomMath.SPEC;
    return {
      U: (spec && spec.FLOOR_U) || 15,
      V: (spec && spec.FLOOR_V) || 15
    };
  }

  function toggleTile(char, u, v, floorId) {
    var dims = getGridSpec();
    var iu = Math.floor(Number(u));
    var iv = Math.floor(Number(v));
    if (!isFinite(iu) || !isFinite(iv) || iu < 0 || iu >= dims.U || iv < 0 || iv >= dims.V) {
      return getRoomFloor(char);
    }
    var key = getRoomKey(char);
    var rec = getRoomFloor(char);
    var ck = cellKey(iu, iv);
    var def = getCatalog()[0];
    var targetId = floorId || (def && def.id);
    if (!targetId) return rec;

    if (rec[ck] === targetId) {
      delete rec[ck];
    } else {
      rec[ck] = targetId;
    }
    return persistFloorMap(key, rec);
  }

  function setTile(char, u, v, floorId) {
    var dims = getGridSpec();
    var iu = Math.floor(Number(u));
    var iv = Math.floor(Number(v));
    if (!isFinite(iu) || !isFinite(iv) || iu < 0 || iu >= dims.U || iv < 0 || iv >= dims.V) {
      return getRoomFloor(char);
    }
    var key = getRoomKey(char);
    var rec = getRoomFloor(char);
    var ck = cellKey(iu, iv);
    if (!floorId) {
      delete rec[ck];
    } else {
      rec[ck] = floorId;
    }
    return persistFloorMap(key, rec);
  }

  function fillRect(char, u1, v1, u2, v2, floorId) {
    var dims = getGridSpec();
    var minU = Math.max(0, Math.min(dims.U - 1, Math.floor(Math.min(u1, u2))));
    var maxU = Math.max(0, Math.min(dims.U - 1, Math.floor(Math.max(u1, u2))));
    var minV = Math.max(0, Math.min(dims.V - 1, Math.floor(Math.min(v1, v2))));
    var maxV = Math.max(0, Math.min(dims.V - 1, Math.floor(Math.max(v1, v2))));
    var key = getRoomKey(char);
    var rec = getRoomFloor(char);
    var def = getCatalog()[0];
    var targetId = floorId || (def && def.id);
    if (!targetId) return rec;

    for (var u = minU; u <= maxU; u++) {
      for (var v = minV; v <= maxV; v++) {
        rec[cellKey(u, v)] = targetId;
      }
    }
    return persistFloorMap(key, rec);
  }

  function fillAllFloor(char, floorId) {
    var dims = getGridSpec();
    var key = getRoomKey(char);
    var def = getCatalog()[0];
    var targetId = floorId || (def && def.id);
    if (!targetId) return {};
    var next = {};
    for (var u = 0; u < dims.U; u++) {
      for (var v = 0; v < dims.V; v++) {
        next[cellKey(u, v)] = targetId;
      }
    }
    return persistFloorMap(key, next);
  }

  function clearFloor(char) {
    var key = getRoomKey(char);
    return persistFloorMap(key, {});
  }

  // ===================== 5. 离屏正交烘焙 + 单次等距贴图 =====================
  function invalidateBake() {
    bakeState.key = "";
  }

  function ensureBakeCanvas(uCount, vCount) {
    if (typeof document === "undefined") return null;
    var w = uCount * BAKE_CELL_PX;
    var h = vCount * BAKE_CELL_PX;
    if (!bakeState.canvas) {
      bakeState.canvas = document.createElement("canvas");
      bakeState.ctx = bakeState.canvas.getContext("2d");
    }
    if (bakeState.canvas.width !== w || bakeState.canvas.height !== h) {
      bakeState.canvas.width = w;
      bakeState.canvas.height = h;
      bakeState.uCount = uCount;
      bakeState.vCount = vCount;
      bakeState.key = "";
    }
    return bakeState.canvas;
  }

  /**
   * 在正交烘焙画布的指定格子 (u, v) 绘制对应切片（支持单砖/矩阵/整图/镜像/错缝/旋转）
   */
  function drawOrthoCell(ctx, img, item, u, v, cellPx, totalU, totalV) {
    var imgW = img.naturalWidth || img.width || 128;
    var imgH = img.naturalHeight || img.height || 128;
    if (imgW <= 0 || imgH <= 0) return;

    var spanU = 1;
    var spanV = 1;
    if (item.mode === "full_15x15") {
      spanU = totalU;
      spanV = totalV;
    } else if (item.mode === "matrix_nxm") {
      spanU = clampInt(item.spanU, 2, 6, 2);
      spanV = clampInt(item.spanV, 2, 6, 2);
    }

    var dx = u * cellPx;
    var dy = v * cellPx;
    var rot = normalizeRotation(item.rotation);
    var useStagger = Boolean(item.stagger) && (v % 2 === 1) && item.mode !== "full_15x15";

    function drawSingleSlice(dstX, dstY, dstW, dstH, sampleU, sampleV, flipX, flipY) {
      var su = ((sampleU % spanU) + spanU) % spanU;
      var sv = ((sampleV % spanV) + spanV) % spanV;
      var sx = (su / spanU) * imgW;
      var sy = (sv / spanV) * imgH;
      var sw = imgW / spanU;
      var sh = imgH / spanV;

      ctx.save();
      ctx.beginPath();
      ctx.rect(dstX, dstY, dstW, dstH);
      ctx.clip();

      ctx.translate(dstX + dstW * 0.5, dstY + dstH * 0.5);
      if (rot) ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      ctx.drawImage(img, sx, sy, sw, sh, -dstW * 0.5, -dstH * 0.5, dstW, dstH);
      ctx.restore();
    }

    var blockV = Math.floor(v / spanV);
    var flipY = Boolean(item.mirror) && (blockV % 2 === 1);
    var localV = v % spanV;
    var sampleV = flipY ? (spanV - 1 - localV) : localV;

    if (!useStagger) {
      var blockU = Math.floor(u / spanU);
      var flipX = Boolean(item.mirror) && (blockU % 2 === 1);
      var localU = u % spanU;
      var sampleU = flipX ? (spanU - 1 - localU) : localU;
      drawSingleSlice(dx, dy, cellPx, cellPx, sampleU, sampleV, flipX, flipY);
    } else {
      // 奇数行工字错缝：将单格横向拆为左右两个半格并沿 u 方向偏移 0.5 格，完美无接缝
      var half = cellPx * 0.5;
      var leftU = u;
      var rightU = u + 1;
      var bUL = Math.floor(leftU / spanU);
      var bUR = Math.floor(rightU / spanU);
      var fxL = Boolean(item.mirror) && (bUL % 2 === 1);
      var fxR = Boolean(item.mirror) && (bUR % 2 === 1);
      var sUL = fxL ? (spanU - 1 - (leftU % spanU)) : (leftU % spanU);
      var sUR = fxR ? (spanU - 1 - (rightU % spanU)) : (rightU % spanU);

      // 左半格绘制上一格右半，右半格绘制当前格左半
      ctx.save();
      ctx.beginPath();
      ctx.rect(dx, dy, cellPx, cellPx);
      ctx.clip();
      drawSingleSlice(dx - half, dy, cellPx, cellPx, sUL, sampleV, fxL, flipY);
      drawSingleSlice(dx + half, dy, cellPx, cellPx, sUR, sampleV, fxR, flipY);
      ctx.restore();
    }
  }

  function computeBakeSignature(roomFloor, uCount, vCount) {
    var keys = Object.keys(roomFloor);
    if (!keys.length) return "";
    keys.sort();
    var parts = [uCount + "x" + vCount];
    var seenIds = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var id = roomFloor[k];
      if (!id) continue;
      parts.push(k + "=" + id);
      if (!seenIds[id]) {
        seenIds[id] = true;
        var entry = imageCache[id];
        var item = getCatalogItem(id);
        parts.push(
          "#" + id + ":" +
          (entry && entry.loaded ? entry.ver : 0) + ":" +
          (item ? (item.mode + "," + item.spanU + "," + item.spanV + "," + (item.mirror ? 1 : 0) + "," + (item.stagger ? 1 : 0) + "," + item.rotation) : "")
        );
      }
    }
    return parts.join("|");
  }

  function ensureBakedFloor(roomFloor, uCount, vCount) {
    var sig = computeBakeSignature(roomFloor, uCount, vCount);
    if (!sig) return null;
    var canvas = ensureBakeCanvas(uCount, vCount);
    if (!canvas) return null;
    if (bakeState.key === sig) return canvas;

    var bctx = bakeState.ctx;
    bctx.clearRect(0, 0, canvas.width, canvas.height);

    for (var u = 0; u < uCount; u++) {
      for (var v = 0; v < vCount; v++) {
        var fid = roomFloor[cellKey(u, v)];
        if (!fid) continue;
        var item = getCatalogItem(fid);
        var img = getFloorImage(fid);
        if (item && img) {
          drawOrthoCell(bctx, img, item, u, v, BAKE_CELL_PX, uCount, vCount);
        }
      }
    }
    bakeState.key = sig;
    return canvas;
  }

  /**
   * 主场景调用：单次 2:1 等距仿射变换将烘焙好的整面地板贴到 15×15 地面
   */
  function renderFloor(ctx, M, roomFloor) {
    if (!ctx || !M || !roomFloor || typeof roomFloor !== "object") return;
    var U = M.SPEC.FLOOR_U;
    var V = M.SPEC.FLOOR_V;
    var baked = ensureBakedFloor(roomFloor, U, V);
    if (!baked) return;

    var tw = M.SPEC.TILE_HALF_W;
    var th = M.SPEC.TILE_HALF_H;
    var p0 = M.project(0, 0, 0);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p0.x + U * tw, p0.y + U * th);
    ctx.lineTo(p0.x + (U - V) * tw, p0.y + (U + V) * th);
    ctx.lineTo(p0.x - V * tw, p0.y + V * th);
    ctx.closePath();
    ctx.clip();

    ctx.transform(U * tw, U * th, -V * tw, V * th, p0.x, p0.y);
    ctx.drawImage(baked, 0, 0, 1, 1);
    ctx.restore();
  }

  /**
   * 工坊实时预览共享函数：用完全一致的烘焙+等距算法预览任意临时地板材质
   */
  function renderPreviewFloor(ctx, M, previewConfig, imgSource) {
    if (!ctx || !M || !previewConfig || !imgSource) return;
    if (typeof document === "undefined") return;
    var U = M.SPEC.FLOOR_U;
    var V = M.SPEC.FLOOR_V;
    var cellPx = 40;
    var off = document.createElement("canvas");
    off.width = U * cellPx;
    off.height = V * cellPx;
    var octx = off.getContext("2d");
    var norm = normalizeFloorItem(Object.assign({ src: "preview" }, previewConfig));
    for (var u = 0; u < U; u++) {
      for (var v = 0; v < V; v++) {
        drawOrthoCell(octx, imgSource, norm, u, v, cellPx, U, V);
      }
    }

    var tw = M.SPEC.TILE_HALF_W;
    var th = M.SPEC.TILE_HALF_H;
    var p0 = M.project(0, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p0.x + U * tw, p0.y + U * th);
    ctx.lineTo(p0.x + (U - V) * tw, p0.y + (U + V) * th);
    ctx.lineTo(p0.x - V * tw, p0.y + V * th);
    ctx.closePath();
    ctx.clip();

    ctx.transform(U * tw, U * th, -V * tw, V * th, p0.x, p0.y);
    ctx.drawImage(off, 0, 0, 1, 1);
    ctx.restore();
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

  // 启动预加载内置图 + 从 IndexedDB 恢复自定义地板与铺装布局
  if (typeof Image !== "undefined") {
    var builtins = ensureBuiltinCatalog();
    for (var c = 0; c < builtins.length; c++) {
      getFloorImage(builtins[c].id);
    }
  }
  hydrateFromDB();

  global.AgentIsoRoomFloorEngine = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    getCatalog: getCatalog,
    getCatalogItem: getCatalogItem,
    getDefaultFloor: function () { return getCatalog()[0] || null; },
    addCustomFloor: addCustomFloor,
    removeCustomFloor: removeCustomFloor,
    getRoomFloor: getRoomFloor,
    toggleTile: toggleTile,
    setTile: setTile,
    fillRect: fillRect,
    fillAllFloor: fillAllFloor,
    clearFloor: clearFloor,
    renderFloor: renderFloor,
    renderPreviewFloor: renderPreviewFloor,
    subscribeImageReady: subscribeChange,
    subscribeChange: subscribeChange,
    reloadFromDB: hydrateFromDB
  };
})(typeof window !== "undefined" ? window : globalThis);
