/**
 * Milvus/agent_iso_room_furniture_engine.js
 * 密探私室 2.5D 等距地上家具引擎（纯 IndexedDB 持久化：MilvusIsoRoomDB v4，不占用 localStorage）
 *
 * 核心能力：
 * 1) 支持 1×1 ~ 6×6（36种组合）任意整数占地格数的透明抠图家具
 * 2) 2.5D 竖立精灵（Isometric Billboard）：底边精确锚定地面 spanU×spanV 菱形，带椭圆落地接触阴影与体量/接地微调
 * 3) 90° 朝向旋转：自动对调 spanU ↔ spanV 并水平镜像精灵
 * 4) Kahn 等距拓扑深度排序：彻底解决 1×5 屏风与 2×1 茶几等异形多格家具的遮挡穿帮问题
 * 5) room_layouts.furnitures 原子读改写合并持久化，绝不覆写 wallL / wallR / floor / wallDecors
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
  var roomFurnituresCache = {}; // { [roomKey]: Array<FurnitureInstance> }
  var imageCache = {};          // { [id]: { img, loaded, error } }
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

  function clampNum(val, min, max, fallback) {
    var n = Number(val);
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }

  function getFloorSpec() {
    var spec = global.AgentIsoRoomMath && global.AgentIsoRoomMath.SPEC;
    return {
      U: (spec && spec.FLOOR_U) || 15,
      V: (spec && spec.FLOOR_V) || 15
    };
  }

  function normalizeFurnitureItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    var spanU = clampInt(raw.spanU, 1, 6, 2);
    var spanV = clampInt(raw.spanV, 1, 6, 2);
    var shadow = raw.shadow === "none" || raw.shadow === "deep" ? raw.shadow : "soft";
    return {
      id: String(raw.id || ("custom_fn_" + Date.now())),
      name: String(raw.name || ("家具 (" + spanU + "×" + spanV + ")")),
      shortName: String(raw.shortName || raw.name || "自制家具"),
      src: String(raw.src || ""),
      spanU: spanU,
      spanV: spanV,
      scale: clampNum(raw.scale, 0.75, 1.35, 1.04),
      yOffset: clampNum(raw.yOffset, -0.2, 0.2, 0),
      flipX: Boolean(raw.flipX),
      shadow: shadow,
      isCustom: raw.isCustom !== false,
      createdAt: raw.createdAt || Date.now()
    };
  }

  // ===================== 1. 内置程序化古风家具预设（零外部图依赖） =====================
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

    // 1) 红木矮几 (2×1)
    var tableSrc = buildProceduralDataUrl(240, 160, function (ctx) {
      // 四条桌腿
      ctx.fillStyle = "#5B3B24";
      ctx.fillRect(36, 94, 14, 46);
      ctx.fillRect(190, 94, 14, 46);
      ctx.fillRect(68, 108, 12, 38);
      ctx.fillRect(160, 108, 12, 38);

      // 横档
      ctx.fillStyle = "#6F492D";
      ctx.fillRect(42, 118, 156, 8);

      // 等距桌面（暖红木）
      ctx.beginPath();
      ctx.moveTo(120, 48);
      ctx.lineTo(222, 84);
      ctx.lineTo(120, 120);
      ctx.lineTo(18, 84);
      ctx.closePath();
      ctx.fillStyle = "#8C5B38";
      ctx.fill();
      ctx.strokeStyle = "#4A2E1B";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // 桌面厚度侧边
      ctx.beginPath();
      ctx.moveTo(18, 84);
      ctx.lineTo(120, 120);
      ctx.lineTo(120, 134);
      ctx.lineTo(18, 98);
      ctx.closePath();
      ctx.fillStyle = "#6B4327";
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(222, 84);
      ctx.lineTo(120, 120);
      ctx.lineTo(120, 134);
      ctx.lineTo(222, 98);
      ctx.closePath();
      ctx.fillStyle = "#593720";
      ctx.fill();
      ctx.stroke();

      // 案面青瓷茶壶与茶杯
      ctx.fillStyle = "#95B3A6";
      ctx.strokeStyle = "#4D685C";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(116, 76, 16, 11, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(116, 67, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(148, 84, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    });

    // 2) 青瓷梅瓶花架 (1×1)
    var vaseSrc = buildProceduralDataUrl(150, 210, function (ctx) {
      // 小木方几
      ctx.fillStyle = "#5E3F28";
      ctx.fillRect(42, 136, 10, 56);
      ctx.fillRect(98, 136, 10, 56);
      ctx.fillRect(46, 168, 58, 7);

      ctx.beginPath();
      ctx.moveTo(75, 114);
      ctx.lineTo(116, 132);
      ctx.lineTo(75, 150);
      ctx.lineTo(34, 132);
      ctx.closePath();
      ctx.fillStyle = "#855837";
      ctx.fill();
      ctx.strokeStyle = "#472C1A";
      ctx.lineWidth = 2;
      ctx.stroke();

      // 青瓷梅瓶
      ctx.beginPath();
      ctx.moveTo(64, 128);
      ctx.quadraticCurveTo(50, 96, 63, 72);
      ctx.lineTo(68, 60);
      ctx.lineTo(82, 60);
      ctx.lineTo(87, 72);
      ctx.quadraticCurveTo(100, 96, 86, 128);
      ctx.closePath();
      var g = ctx.createLinearGradient(54, 60, 96, 128);
      g.addColorStop(0, "#BCD3C8");
      g.addColorStop(1, "#799D8E");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "#486357";
      ctx.lineWidth = 2;
      ctx.stroke();

      // 梅枝与小红梅
      ctx.strokeStyle = "#5A4230";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(75, 62);
      ctx.quadraticCurveTo(68, 36, 46, 22);
      ctx.moveTo(74, 48);
      ctx.quadraticCurveTo(88, 34, 104, 26);
      ctx.stroke();

      ctx.fillStyle = "#D46A6A";
      var buds = [[48, 22], [62, 30], [88, 34], [102, 26], [76, 20]];
      for (var i = 0; i < buds.length; i++) {
        ctx.beginPath();
        ctx.arc(buds[i][0], buds[i][1], 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    builtinCatalogCache = [
      {
        id: "builtin_fn_table_2x1",
        name: "红木矮几 (2×1)",
        shortName: "红木矮几",
        src: tableSrc,
        spanU: 2,
        spanV: 1,
        scale: 1.04,
        yOffset: 0,
        flipX: false,
        shadow: "soft",
        isCustom: false,
        createdAt: 1
      },
      {
        id: "builtin_fn_vase_1x1",
        name: "青瓷花架 (1×1)",
        shortName: "青瓷花架",
        src: vaseSrc,
        spanU: 1,
        spanV: 1,
        scale: 1.04,
        yOffset: 0,
        flipX: false,
        shadow: "soft",
        isCustom: false,
        createdAt: 2
      }
    ];
    return builtinCatalogCache;
  }

  // ===================== 2. IndexedDB (MilvusIsoRoomDB v4) =====================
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

  function idbMergePutFurnitures(roomKey, furnArr) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_LAYOUTS, "readwrite");
        var store = tx.objectStore(STORE_LAYOUTS);
        var getReq = store.get(roomKey);
        getReq.onsuccess = function () {
          var existing = getReq.result && typeof getReq.result === "object"
            ? Object.assign({}, getReq.result)
            : { roomKey: roomKey, wallL: {}, wallR: {}, floor: {}, wallDecors: [] };
          existing.roomKey = roomKey;
          existing.furnitures = furnArr.slice();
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
      idbGetAll(STORE_FURNITURES).catch(function () { return []; }),
      idbGetAll(STORE_LAYOUTS).catch(function () { return []; })
    ]).then(function (res) {
      var list = (res[0] || []).map(normalizeFurnitureItem).filter(Boolean);
      list.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      customCatalogCache = list;

      var layouts = res[1] || [];
      var map = {};
      for (var i = 0; i < layouts.length; i++) {
        var rec = layouts[i];
        if (rec && rec.roomKey) {
          map[rec.roomKey] = Array.isArray(rec.furnitures)
            ? sortFurnituresByDepth(rec.furnitures)
            : [];
        }
      }
      roomFurnituresCache = map;

      for (var j = 0; j < customCatalogCache.length; j++) {
        getFurnitureImage(customCatalogCache[j].id);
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

  function getDefaultFurniture() {
    var all = getCatalog();
    return all[0] || null;
  }

  function getFurnitureImage(id) {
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

  function addCustomFurniture(rawItem) {
    var entry = normalizeFurnitureItem(rawItem);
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
    getFurnitureImage(entry.id);
    notifyChange();

    idbPut(STORE_FURNITURES, entry).catch(function (err) {
      console.warn("[AgentIsoRoomFurniture] IDB put furniture failed:", err);
    });
    return entry;
  }

  function removeCustomFurniture(id) {
    customCatalogCache = customCatalogCache.filter(function (x) { return x.id !== id; });
    delete imageCache[id];
    notifyChange();
    idbDelete(STORE_FURNITURES, id).catch(function (err) {
      console.warn("[AgentIsoRoomFurniture] IDB delete furniture failed:", err);
    });
    return getCatalog();
  }

  // ===================== 4. Kahn 等距拓扑深度排序 + Smart Clamp + 碰撞 =====================
  /**
   * 等距拓扑深度排序：若 A.u2 <= B.u1 或 A.v2 <= B.v1，则 A 严格在 B 后方（先画 A）
   * 彻底解决 1×5 屏风与 2×1 茶几等异形多格家具之间的遮挡穿帮
   */
  function sortFurnituresByDepth(list) {
    if (!Array.isArray(list) || list.length <= 1) {
      return Array.isArray(list) ? list.slice() : [];
    }
    var n = list.length;
    var adj = new Array(n);
    var indeg = new Array(n);
    for (var i = 0; i < n; i++) {
      adj[i] = [];
      indeg[i] = 0;
    }

    for (var a = 0; a < n; a++) {
      var fa = list[a];
      var au2 = fa.u + fa.spanU;
      var av2 = fa.v + fa.spanV;
      for (var b = 0; b < n; b++) {
        if (a === b) continue;
        var fb = list[b];
        if (au2 <= fb.u || av2 <= fb.v) {
          adj[a].push(b);
          indeg[b]++;
        }
      }
    }

    function depthKey(idx) {
      var f = list[idx];
      return (f.u + f.spanU) + (f.v + f.spanV);
    }

    var ready = [];
    for (var k = 0; k < n; k++) {
      if (indeg[k] === 0) ready.push(k);
    }

    var result = [];
    var visited = new Array(n);
    while (ready.length > 0) {
      ready.sort(function (x, y) { return depthKey(x) - depthKey(y); });
      var cur = ready.shift();
      visited[cur] = true;
      result.push(list[cur]);
      var outs = adj[cur];
      for (var m = 0; m < outs.length; m++) {
        var nxt = outs[m];
        indeg[nxt]--;
        if (indeg[nxt] === 0) ready.push(nxt);
      }
    }

    // 兜底：若存在异常数据环，按 depthKey 升序补齐，绝不丢件
    if (result.length < n) {
      var rest = [];
      for (var r = 0; r < n; r++) {
        if (!visited[r]) rest.push(r);
      }
      rest.sort(function (x, y) { return depthKey(x) - depthKey(y); });
      for (var q = 0; q < rest.length; q++) {
        result.push(list[rest[q]]);
      }
    }
    return result;
  }

  function getRoomKey(char) {
    if (!char) return "default_agent";
    return String(char.id || char.charId || char.name || char.nickname || "default_agent");
  }

  function getRoomFurnitures(char) {
    var key = getRoomKey(char);
    var arr = roomFurnituresCache[key];
    return Array.isArray(arr) ? arr.slice() : [];
  }

  function persistRoomFurnitures(key, arr) {
    var sorted = sortFurnituresByDepth(arr);
    roomFurnituresCache[key] = sorted;
    idbMergePutFurnitures(key, sorted).catch(function (err) {
      console.warn("[AgentIsoRoomFurniture] IDB merge furnitures failed:", err);
    });
    return sorted.slice();
  }

  function rectsOverlap(a, b) {
    return !(
      a.u + a.spanU <= b.u ||
      b.u + b.spanU <= a.u ||
      a.v + a.spanV <= b.v ||
      b.v + b.spanV <= a.v
    );
  }

  function findFurnitureAt(list, hitU, hitV) {
    if (!Array.isArray(list)) return null;
    for (var i = list.length - 1; i >= 0; i--) {
      var f = list[i];
      if (
        f &&
        hitU >= f.u &&
        hitU < f.u + f.spanU &&
        hitV >= f.v &&
        hitV < f.v + f.spanV
      ) {
        return f;
      }
    }
    return null;
  }

  function computePlacement(hitU, hitV, spanU, spanV, existingList) {
    var spec = getFloorSpec();
    var su = clampInt(spanU, 1, Math.min(6, spec.U), 1);
    var sv = clampInt(spanV, 1, Math.min(6, spec.V), 1);

    var hitExisting = findFurnitureAt(existingList || [], hitU, hitV);

    var u = clampInt(hitU - Math.floor(su / 2), 0, Math.max(0, spec.U - su), 0);
    var v = clampInt(hitV - Math.floor(sv / 2), 0, Math.max(0, spec.V - sv), 0);
    var candidate = { u: u, v: v, spanU: su, spanV: sv };

    var collision = false;
    var list = existingList || [];
    for (var i = 0; i < list.length; i++) {
      if (rectsOverlap(candidate, list[i])) {
        collision = true;
        break;
      }
    }

    return {
      u: u,
      v: v,
      spanU: su,
      spanV: sv,
      valid: !collision,
      hitExisting: hitExisting
    };
  }

  function placeOrToggleFurniture(char, hitU, hitV, furnitureId, rotated) {
    var key = getRoomKey(char);
    var list = getRoomFurnitures(char);

    // 1) 点击已有家具任意占格 -> 一键收起
    var hitExisting = findFurnitureAt(list, hitU, hitV);
    if (hitExisting) {
      var nextAfterRemove = list.filter(function (x) { return x.uid !== hitExisting.uid; });
      return {
        action: "removed",
        removed: hitExisting,
        furnitures: persistRoomFurnitures(key, nextAfterRemove)
      };
    }

    // 2) 放置新家具（支持 90° 旋转对调 spanU ↔ spanV + 朝向镜像）
    var item = getCatalogItem(furnitureId) || getDefaultFurniture();
    if (!item) return { action: "noop", furnitures: list };

    var isRot = Boolean(rotated);
    var effU = isRot ? item.spanV : item.spanU;
    var effV = isRot ? item.spanU : item.spanV;
    var check = computePlacement(hitU, hitV, effU, effV, list);
    if (!check || !check.valid) {
      return { action: "blocked", furnitures: list };
    }

    var inst = {
      uid: "fn_inst_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      furnitureId: item.id,
      u: check.u,
      v: check.v,
      spanU: check.spanU,
      spanV: check.spanV,
      rotated: isRot,
      flipX: isRot ? !item.flipX : Boolean(item.flipX)
    };
    list.push(inst);
    return {
      action: "placed",
      placed: inst,
      furnitures: persistRoomFurnitures(key, list)
    };
  }

  function clearRoomFurnitures(char) {
    var key = getRoomKey(char);
    return persistRoomFurnitures(key, []);
  }

  // ===================== 5. 2.5D 竖立精灵与椭圆落地接触阴影渲染 =====================
  function drawFurnitureSprite(ctx, M, u, v, spanU, spanV, img, opts) {
    if (!ctx || !M || !img) return;
    var imgW = img.naturalWidth || img.width || 128;
    var imgH = img.naturalHeight || img.height || 128;
    if (imgW <= 0 || imgH <= 0) return;

    var tw = M.SPEC.TILE_HALF_W;
    var th = M.SPEC.TILE_HALF_H;
    var o = opts || {};
    var scale = clampNum(o.scale, 0.75, 1.35, 1.04);
    var yOffset = clampNum(o.yOffset, -0.2, 0.2, 0);
    var flipX = Boolean(o.flipX);
    var shadow = o.shadow || "soft";

    var pTop = M.project(u, v, 0);
    var pRight = M.project(u + spanU, v, 0);
    var pBot = M.project(u + spanU, v + spanV, 0);
    var pLeft = M.project(u, v + spanV, 0);

    var footW = Math.max(16, pRight.x - pLeft.x);
    var footH = Math.max(8, pBot.y - pTop.y);
    var centerX = (pLeft.x + pRight.x) * 0.5;
    var centerY = (pTop.y + pBot.y) * 0.5;

    // 1) 柔和椭圆落地接触阴影
    if (shadow !== "none") {
      ctx.save();
      ctx.translate(centerX, centerY + footH * 0.04);
      ctx.scale(1, Math.max(0.32, footH / Math.max(1, footW)));
      var r = footW * 0.48;
      var sg = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      var alpha = shadow === "deep" ? 0.34 : 0.22;
      sg.addColorStop(0, "rgba(38, 26, 14, " + alpha + ")");
      sg.addColorStop(0.7, "rgba(38, 26, 14, " + (alpha * 0.45) + ")");
      sg.addColorStop(1, "rgba(38, 26, 14, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2) 2.5D 竖立精灵（等比无拉伸，底边精准落位在占地菱形底角附近）
    var drawW = footW * scale;
    var drawH = drawW * (imgH / imgW);
    var baseLift = Math.min(spanU, spanV) * th * 0.22;
    var anchorY = pBot.y - baseLift + yOffset * drawH;

    ctx.save();
    ctx.translate(centerX, anchorY);
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();
  }

  function renderFurnitures(ctx, M, roomFurnitures) {
    if (!ctx || !M || !Array.isArray(roomFurnitures) || !roomFurnitures.length) return;
    for (var i = 0; i < roomFurnitures.length; i++) {
      var inst = roomFurnitures[i];
      if (!inst || !inst.furnitureId) continue;
      var item = getCatalogItem(inst.furnitureId);
      var img = getFurnitureImage(inst.furnitureId);
      if (item && img) {
        drawFurnitureSprite(
          ctx, M,
          inst.u, inst.v,
          inst.spanU || item.spanU,
          inst.spanV || item.spanV,
          img,
          {
            scale: item.scale,
            yOffset: item.yOffset,
            flipX: typeof inst.flipX === "boolean" ? inst.flipX : item.flipX,
            shadow: item.shadow || "soft"
          }
        );
      }
    }
  }

  function renderPreviewFurniture(ctx, M, u, v, spanU, spanV, imgSource, opts) {
    drawFurnitureSprite(ctx, M, u, v, spanU, spanV, imgSource, opts);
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
      getFurnitureImage(builtins[c].id);
    }
  }
  hydrateFromDB();

  global.AgentIsoRoomFurnitureEngine = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    getCatalog: getCatalog,
    getCatalogItem: getCatalogItem,
    getDefaultFurniture: getDefaultFurniture,
    addCustomFurniture: addCustomFurniture,
    removeCustomFurniture: removeCustomFurniture,
    getRoomFurnitures: getRoomFurnitures,
    findFurnitureAt: findFurnitureAt,
    computePlacement: computePlacement,
    placeOrToggleFurniture: placeOrToggleFurniture,
    clearRoomFurnitures: clearRoomFurnitures,
    sortFurnituresByDepth: sortFurnituresByDepth,
    renderFurnitures: renderFurnitures,
    renderPreviewFurniture: renderPreviewFurniture,
    subscribeImageReady: subscribeChange,
    subscribeChange: subscribeChange,
    reloadFromDB: hydrateFromDB
  };
})(typeof window !== "undefined" ? window : globalThis);

