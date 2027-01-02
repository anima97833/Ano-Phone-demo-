/**
 * Milvus/agent_iso_room_surface_studio.js
 * 密探私室 · 装潢工坊（墙面壁纸 15×6 + 地面地板 15×15 统一裁切与拼接引擎）
 *
 * 架构职责：
 * 1) 独立状态机：分别维护 wall / floor 双草稿，切换 Tab 不丢图不丢参数，支持一键复用另一侧原图
 * 2) 智能图片处理：透明边自动裁切（降采样加速）、WebP 优先限幅压缩（回退 PNG）、支持拖拽/粘贴上传
 * 3) 墙纸模式：单条重复 (1×6) / 整图循环 (2..15×6)、水平偏移、缩放
 * 4) 地板模式：单砖平铺 (1×1) / 拼花矩阵 (2..6 × 2..6) / 整图铺满 (15×15)、镜像无缝、工字错缝、旋转朝向、双向偏移、缩放
 * 5) 2.5D 等距实时预览 + IndexedDB v2 (MilvusIsoRoomDB) 独立持久化 + postMessage 宿主桥接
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

  var isEmbedded = Boolean(global.parent && global.parent !== global);
  var webpSupportCache = null;

  function supportsWebP() {
    if (webpSupportCache !== null) return webpSupportCache;
    try {
      var c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      webpSupportCache = c.toDataURL("image/webp", 0.85).indexOf("data:image/webp") === 0;
    } catch (_) {
      webpSupportCache = false;
    }
    return webpSupportCache;
  }

  function encodeCanvasOptimal(canvas, preferLossless) {
    if (!canvas) return "";
    if (!preferLossless && supportsWebP()) {
      try {
        var webpUrl = canvas.toDataURL("image/webp", 0.88);
        if (webpUrl && webpUrl.indexOf("data:image/webp") === 0) return webpUrl;
      } catch (_) {}
    }
    return canvas.toDataURL("image/png");
  }

  function saveRecordToIDB(storeName, record) {
    return new Promise(function (resolve, reject) {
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
        var db = ev.target.result;
        var tx = db.transaction(storeName, "readwrite");
        var putReq = tx.objectStore(storeName).put(record);
        putReq.onsuccess = function () { resolve(true); };
        putReq.onerror = function () { reject(putReq.error); };
      };
      req.onerror = function (ev) {
        reject(ev.target.error || new Error("IDB open error"));
      };
    });
  }

  function computeOpaqueBox(img) {
    var c = document.createElement("canvas");
    var maxSide = 512;
    var scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    var w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    var h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);

    var data;
    try {
      data = ctx.getImageData(0, 0, w, h).data;
    } catch (_) {
      return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
    }

    var cx = Math.floor(w / 2);
    var cy = Math.floor(h / 2);
    var x1 = 0, x2 = w - 1, y1 = 0, y2 = h - 1;

    for (var x = 0; x < w; x++) {
      if (data[(cy * w + x) * 4 + 3] > 220) { x1 = x; break; }
    }
    for (var xr = w - 1; xr >= 0; xr--) {
      if (data[(cy * w + xr) * 4 + 3] > 220) { x2 = xr; break; }
    }
    for (var y = 0; y < h; y++) {
      if (data[(y * w + cx) * 4 + 3] > 220) { y1 = y; break; }
    }
    for (var yr = h - 1; yr >= 0; yr--) {
      if (data[(yr * w + cx) * 4 + 3] > 220) { y2 = yr; break; }
    }

    if (x2 - x1 < 8 || y2 - y1 < 8) {
      return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
    }
    var padX = Math.round((x2 - x1) * 0.01);
    var padY = Math.round((y2 - y1) * 0.01);
    var rx1 = Math.min(w - 1, x1 + padX) / scale;
    var rx2 = Math.max(rx1 + 4, (x2 - padX) / scale);
    var ry1 = Math.min(h - 1, y1 + padY) / scale;
    var ry2 = Math.max(ry1 + 4, (y2 - padY) / scale);
    return {
      x: Math.round(rx1),
      y: Math.round(ry1),
      w: Math.round(rx2 - rx1),
      h: Math.round(ry2 - ry1)
    };
  }

  function createWallDraft() {
    return {
      img: null,
      rawName: "",
      name: "",
      opaqueBox: null,
      mode: "strip",     // "strip" | "tile"
      spanCols: 4,       // 2..15
      offsetX: 0.5,      // 0..1
      cropScale: 1.0,    // 0.35..1.0
      trimAlpha: true,
      cropRect: null
    };
  }

  function createFloorDraft() {
    return {
      img: null,
      rawName: "",
      name: "",
      opaqueBox: null,
      mode: "tile_1x1",  // "tile_1x1" | "matrix_nxm" | "full_15x15"
      spanU: 2,          // 2..6
      spanV: 2,          // 2..6
      mirror: false,
      stagger: false,
      rotation: 0,       // 0 | 90 | 180 | 270
      offsetX: 0.5,      // 0..1
      offsetY: 0.5,      // 0..1
      cropScale: 1.0,    // 0.35..1.0
      trimAlpha: true,
      cropRect: null
    };
  }

  /**
   * 256px 降采样全像素 Alpha 轮廓提取 + 形态分析（适用于透明抠图挂件）
   */
  function analyzeSpriteMorphology(img) {
    var natW = img.naturalWidth || img.width || 1;
    var natH = img.naturalHeight || img.height || 1;
    var fallback = {
      box: { x: 0, y: 0, w: natW, h: natH },
      ratio: natW / Math.max(1, natH),
      fillRatio: 1,
      morphType: "square",
      morphLabel: "方正形态"
    };
    if (typeof document === "undefined") return fallback;

    var maxSide = 256;
    var scale = Math.min(1, maxSide / Math.max(natW, natH));
    var w = Math.max(1, Math.round(natW * scale));
    var h = Math.max(1, Math.round(natH * scale));
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);

    var data;
    try {
      data = ctx.getImageData(0, 0, w, h).data;
    } catch (_) {
      return fallback;
    }

    var minX = w, minY = h, maxX = -1, maxY = -1;
    var opaqueCount = 0;
    for (var y = 0; y < h; y++) {
      var rowOff = y * w * 4;
      for (var x = 0; x < w; x++) {
        if (data[rowOff + x * 4 + 3] > 20) {
          opaqueCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    var box;
    var fillRatio = 1;
    if (maxX - minX < 3 || maxY - minY < 3) {
      box = { x: 0, y: 0, w: natW, h: natH };
    } else {
      var bw = maxX - minX + 1;
      var bh = maxY - minY + 1;
      fillRatio = Math.min(1, opaqueCount / Math.max(1, bw * bh));
      var padX = Math.max(1, Math.round(bw * 0.02));
      var padY = Math.max(1, Math.round(bh * 0.02));
      var x1 = Math.max(0, Math.floor((minX - padX) / scale));
      var y1 = Math.max(0, Math.floor((minY - padY) / scale));
      var x2 = Math.min(natW, Math.ceil((maxX + 1 + padX) / scale));
      var y2 = Math.min(natH, Math.ceil((maxY + 1 + padY) / scale));
      box = { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
    }

    var ratio = box.w / Math.max(1, box.h);
    var morphType = "square";
    var morphLabel = "方正饱满";
    if (ratio >= 1.35) {
      morphType = "wide";
      morphLabel = ratio >= 2.2 ? "修长横幅" : "横向宽幅";
    } else if (ratio <= 0.74) {
      morphType = "tall";
      morphLabel = ratio <= 0.45 ? "纤长立轴" : "纵向修长";
    }

    return {
      box: box,
      ratio: ratio,
      fillRatio: fillRatio,
      morphType: morphType,
      morphLabel: morphLabel
    };
  }

  /**
   * 依据形态宽高比，在 1×1 ~ 5×5（25种组合）中按贴合度排序并生成推荐/随机款式
   */
  function generateDecorSizeCandidates(ratio, randomize) {
    var safeRatio = Math.max(0.18, Math.min(5.5, Number(ratio) || 1));
    var all = [];
    for (var w = 1; w <= 5; w++) {
      for (var h = 1; h <= 5; h++) {
        // 2.5D 墙面单格视觉纵横比约 1.12:1
        var gridRatio = (w * 1.12) / h;
        var err = Math.abs(Math.log(gridRatio / safeRatio));
        all.push({ w: w, h: h, area: w * h, err: err });
      }
    }
    all.sort(function (a, b) {
      if (Math.abs(a.err - b.err) > 0.04) return a.err - b.err;
      return Math.abs(a.area - 4) - Math.abs(b.area - 4);
    });

    // 取形态贴合度最高的候选池（前 10 个且误差 <= 0.58，保底至少 6 个）
    var pool = all.filter(function (x, idx) { return idx < 6 || (idx < 12 && x.err <= 0.58); });

    if (randomize) {
      var shuffled = pool.slice();
      for (var i = shuffled.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      return shuffled.slice(0, 4).sort(function (a, b) { return a.area - b.area; });
    }

    // 默认推荐：兼顾最贴合形态与小/中/大三种体量分布
    var picked = [];
    var usedKey = {};
    function pushItem(it) {
      if (!it) return;
      var k = it.w + "x" + it.h;
      if (usedKey[k]) return;
      usedKey[k] = true;
      picked.push(it);
    }
    pushItem(pool[0]);
    // 尝试挑不同面积梯度的贴合款式
    var tiers = [[1, 3], [4, 8], [9, 15], [16, 25]];
    for (var t = 0; t < tiers.length && picked.length < 4; t++) {
      for (var p = 0; p < pool.length; p++) {
        var cand = pool[p];
        if (cand.area >= tiers[t][0] && cand.area <= tiers[t][1]) {
          pushItem(cand);
          break;
        }
      }
    }
    for (var r = 0; r < pool.length && picked.length < 4; r++) {
      pushItem(pool[r]);
    }
    return picked.sort(function (a, b) { return a.area - b.area; });
  }

  function createDecorDraft() {
    return {
      img: null,
      rawName: "",
      name: "",
      morph: null,
      spanW: 2,
      spanH: 2,
      candidates: [
        { w: 1, h: 1 }, { w: 2, h: 2 }, { w: 3, h: 3 }, { w: 2, h: 1 }
      ],
      flipX: false,
      shadow: "soft",    // "none" | "soft" | "deep"
      trimAlpha: true,
      cropRect: null
    };
  }

  /**
   * 地上家具全像素 Alpha + 底部 20% 接触宽占比形态分析
   */
  function analyzeFurnitureMorphology(img) {
    var base = analyzeSpriteMorphology(img);
    var natW = img.naturalWidth || img.width || 1;
    var natH = img.naturalHeight || img.height || 1;
    var baseWidthRatio = 0.72;

    if (typeof document !== "undefined") {
      try {
        var maxSide = 256;
        var scale = Math.min(1, maxSide / Math.max(natW, natH));
        var w = Math.max(1, Math.round(natW * scale));
        var h = Math.max(1, Math.round(natH * scale));
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        var ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        var data = ctx.getImageData(0, 0, w, h).data;

        var bx1 = Math.max(0, Math.floor(base.box.x * scale));
        var bx2 = Math.min(w - 1, Math.ceil((base.box.x + base.box.w) * scale));
        var by1 = Math.max(0, Math.floor((base.box.y + base.box.h * 0.8) * scale));
        var by2 = Math.min(h - 1, Math.ceil((base.box.y + base.box.h) * scale));
        var minBX = w, maxBX = -1;
        for (var y = by1; y <= by2; y++) {
          var ro = y * w * 4;
          for (var x = bx1; x <= bx2; x++) {
            if (data[ro + x * 4 + 3] > 20) {
              if (x < minBX) minBX = x;
              if (x > maxBX) maxBX = x;
            }
          }
        }
        if (maxBX >= minBX) {
          baseWidthRatio = Math.min(1, (maxBX - minBX + 1) / Math.max(1, bx2 - bx1 + 1));
        }
      } catch (_) {}
    }

    var ratio = base.ratio;
    var morphType = "balanced";
    var morphLabel = "方正大件";
    if (ratio <= 0.68 || baseWidthRatio < 0.45) {
      morphType = "slim";
      morphLabel = "纤细立件";
    } else if (ratio >= 1.38) {
      morphType = "long";
      morphLabel = ratio >= 2.0 ? "修长宽案" : "长条宽件";
    }

    return {
      box: base.box,
      ratio: ratio,
      baseWidthRatio: baseWidthRatio,
      morphType: morphType,
      morphLabel: morphLabel
    };
  }

  /**
   * 依据地上家具形态，在 1×1 ~ 6×6（36种组合）中按贴合度排序并生成推荐/随机款式
   */
  function generateFurnitureSizeCandidates(ratio, baseWidthRatio, randomize) {
    var safeRatio = Math.max(0.22, Math.min(4.8, Number(ratio) || 1));
    var bwr = typeof baseWidthRatio === "number" ? baseWidthRatio : 0.72;
    var isSlim = safeRatio <= 0.68 || bwr < 0.45;
    var isLong = !isSlim && safeRatio >= 1.38;

    var all = [];
    for (var u = 1; u <= 6; u++) {
      for (var v = 1; v <= 6; v++) {
        var area = u * v;
        var longSide = Math.max(u, v);
        var shortSide = Math.min(u, v);
        var aspect = longSide / shortSide;
        var score;
        if (isSlim) {
          score = Math.abs(u - v) * 0.45 + Math.abs((u + v) - 2.6) * 0.55;
        } else if (isLong) {
          var targetAspect = Math.min(5.0, Math.max(1.5, safeRatio * 1.15));
          score = Math.abs(Math.log(aspect / targetAspect)) + (shortSide > 3 ? 0.55 : 0);
        } else {
          score = Math.abs(u - v) * 0.55 + Math.abs(Math.log(aspect / Math.max(1, safeRatio))) * 0.4;
        }
        all.push({ u: u, v: v, area: area, score: score });
      }
    }

    all.sort(function (a, b) {
      if (Math.abs(a.score - b.score) > 0.05) return a.score - b.score;
      return Math.abs(a.area - 4) - Math.abs(b.area - 4);
    });

    var pool = all.slice(0, isSlim ? 8 : 14);

    if (randomize) {
      var shuffled = pool.slice();
      for (var i = shuffled.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      return shuffled.slice(0, 4).sort(function (a, b) { return a.area - b.area; });
    }

    var picked = [];
    var used = {};
    function pushItem(it) {
      if (!it) return;
      var k = it.u + "x" + it.v;
      if (used[k]) return;
      used[k] = true;
      picked.push(it);
    }
    pushItem(pool[0]);
    var tiers = isSlim ? [[1, 1], [2, 2], [3, 4], [5, 9]] : [[1, 3], [4, 6], [8, 12], [14, 36]];
    for (var t = 0; t < tiers.length && picked.length < 4; t++) {
      for (var p = 0; p < pool.length; p++) {
        var cand = pool[p];
        if (cand.area >= tiers[t][0] && cand.area <= tiers[t][1]) {
          pushItem(cand);
          break;
        }
      }
    }
    for (var r = 0; r < pool.length && picked.length < 4; r++) {
      pushItem(pool[r]);
    }
    return picked.sort(function (a, b) { return a.area - b.area; });
  }

  function createFurnitureDraft() {
    return {
      img: null,
      rawName: "",
      name: "",
      morph: null,
      spanU: 2,
      spanV: 1,
      candidates: [
        { u: 1, v: 1 }, { u: 2, v: 1 }, { u: 2, v: 2 }, { u: 3, v: 2 }
      ],
      scale: 1.04,
      yOffset: 0,
      flipX: false,
      shadow: "soft",
      trimAlpha: true,
      cropRect: null
    };
  }

  function getInitialTab() {
    try {
      var params = new URLSearchParams(global.location.search || "");
      var t = params.get("tab");
      if (t === "floor" || t === "wall" || t === "decor" || t === "furniture") return t;
    } catch (_) {}
    return "wall";
  }

  function initSurfaceStudio() {
    var $ = function (id) { return document.getElementById(id); };

    var els = {
      btnBack: $("btnCloseStudio"),
      btnPickFile: $("btnPickFile"),
      btnReuseOther: $("btnReuseOther"),
      fileInput: $("fileInput"),
      tabWall: $("tabWall"),
      tabFloor: $("tabFloor"),
      tabDecor: $("tabDecor"),
      tabFurniture: $("tabFurniture"),

      // 预览与取景
      previewCanvas: $("previewCanvas"),
      previewTitle: $("previewTitle"),
      previewMeta: $("previewMeta"),
      btnTogglePreviewScope: $("btnTogglePreviewScope"),
      dropzone: $("dropzone"),
      dropPlaceholder: $("dropPlaceholder"),
      editorCanvas: $("editorCanvas"),
      cropMeta: $("cropMeta"),

      // 墙纸专属面板
      wallModeSection: $("wallModeSection"),
      wallModeStrip: $("wallModeStrip"),
      wallModeTile: $("wallModeTile"),
      wallSpanRow: $("wallSpanRow"),
      rangeWallSpan: $("rangeWallSpan"),
      valWallSpan: $("valWallSpan"),

      // 地板专属面板
      floorModeSection: $("floorModeSection"),
      floorMode1x1: $("floorMode1x1"),
      floorModeMatrix: $("floorModeMatrix"),
      floorModeFull: $("floorModeFull"),
      floorMirrorRow: $("floorMirrorRow"),
      chkFloorMirror: $("chkFloorMirror"),
      floorStaggerRow: $("floorStaggerRow"),
      chkFloorStagger: $("chkFloorStagger"),
      floorRotGroup: $("floorRotGroup"),
      floorSpanURow: $("floorSpanURow"),
      rangeFloorSpanU: $("rangeFloorSpanU"),
      valFloorSpanU: $("valFloorSpanU"),
      floorSpanVRow: $("floorSpanVRow"),
      rangeFloorSpanV: $("rangeFloorSpanV"),
      valFloorSpanV: $("valFloorSpanV"),

      // 墙上挂件专属面板
      decorModeSection: $("decorModeSection"),
      decorMorphBadge: $("decorMorphBadge"),
      btnShuffleDecorSizes: $("btnShuffleDecorSizes"),
      decorPresetGroup: $("decorPresetGroup"),
      rangeDecorW: $("rangeDecorW"),
      valDecorW: $("valDecorW"),
      rangeDecorH: $("rangeDecorH"),
      valDecorH: $("valDecorH"),
      chkDecorFlipX: $("chkDecorFlipX"),
      decorShadowGroup: $("decorShadowGroup"),

      // 地上家具专属面板
      furnitureModeSection: $("furnitureModeSection"),
      furnMorphBadge: $("furnMorphBadge"),
      btnShuffleFurnSizes: $("btnShuffleFurnSizes"),
      furnPresetGroup: $("furnPresetGroup"),
      rangeFurnU: $("rangeFurnU"),
      valFurnU: $("valFurnU"),
      rangeFurnV: $("rangeFurnV"),
      valFurnV: $("valFurnV"),
      rangeFurnScale: $("rangeFurnScale"),
      valFurnScale: $("valFurnScale"),
      rangeFurnYOffset: $("rangeFurnYOffset"),
      valFurnYOffset: $("valFurnYOffset"),
      chkFurnFlipX: $("chkFurnFlipX"),
      furnShadowGroup: $("furnShadowGroup"),

      // 通用裁切微调
      chkTrimAlpha: $("chkTrimAlpha"),
      cropScaleRow: $("cropScaleRow"),
      rangeCropScale: $("rangeCropScale"),
      valCropScale: $("valCropScale"),
      offsetXRow: $("offsetXRow"),
      rangeOffsetX: $("rangeOffsetX"),
      valOffsetX: $("valOffsetX"),
      offsetYRow: $("offsetYRow"),
      rangeOffsetY: $("rangeOffsetY"),
      valOffsetY: $("valOffsetY"),

      // 保存与操作
      inputSurfaceName: $("inputSurfaceName"),
      exportSpecHint: $("exportSpecHint"),
      btnDownload: $("btnDownload"),
      btnImportRoom: $("btnImportRoom"),
      toast: $("toast")
    };

    if (!els.editorCanvas || !els.previewCanvas) return;

    var studio = {
      activeTab: getInitialTab(), // "wall" | "floor" | "decor" | "furniture"
      floorPreviewFull: false,    // false: 8×8 清晰近景, true: 15×15 全室
      decorPreviewPlane: "wallL", // "wallL" | "wallR"
      furnPreviewRotated: false,  // 预览是否旋转 90°
      drafts: {
        wall: createWallDraft(),
        floor: createFloorDraft(),
        decor: createDecorDraft(),
        furniture: createFurnitureDraft()
      }
    };

    var toastTimer = 0;
    function showToast(msg) {
      if (!els.toast) return;
      els.toast.textContent = msg;
      els.toast.classList.add("is-show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        els.toast.classList.remove("is-show");
      }, 2200);
    }

    function curDraft() {
      return studio.drafts[studio.activeTab];
    }

    function findOtherWithImg() {
      var order = ["wall", "floor", "decor", "furniture"];
      for (var i = 0; i < order.length; i++) {
        if (order[i] !== studio.activeTab && studio.drafts[order[i]].img) {
          return { key: order[i], draft: studio.drafts[order[i]] };
        }
      }
      return null;
    }

    // ===================== 1. 裁切矩形计算 =====================
    function computeWallCropRect(d) {
      if (!d.img) return null;
      var base = d.trimAlpha && d.opaqueBox
        ? d.opaqueBox
        : { x: 0, y: 0, w: d.img.naturalWidth, h: d.img.naturalHeight };
      var cols = d.mode === "strip" ? 1 : d.spanCols;
      var targetAspect = cols / 6.0;
      var maxH = base.h * d.cropScale;
      var maxW = base.w * d.cropScale;
      var cw, ch;
      if (maxW / maxH > targetAspect) {
        ch = maxH;
        cw = ch * targetAspect;
      } else {
        cw = maxW;
        ch = cw / targetAspect;
      }
      var availX = Math.max(0, base.w - cw);
      var availY = Math.max(0, base.h - ch);
      return {
        x: Math.round(base.x + availX * d.offsetX),
        y: Math.round(base.y + availY * 0.5),
        w: Math.max(1, Math.round(cw)),
        h: Math.max(1, Math.round(ch))
      };
    }

    function computeFloorCropRect(d) {
      if (!d.img) return null;
      var base = d.trimAlpha && d.opaqueBox
        ? d.opaqueBox
        : { x: 0, y: 0, w: d.img.naturalWidth, h: d.img.naturalHeight };
      var su = d.mode === "matrix_nxm" ? d.spanU : 1;
      var sv = d.mode === "matrix_nxm" ? d.spanV : 1;
      var targetAspect = su / sv; // tile_1x1 和 full_15x15 均为 1:1 方形
      var maxW = base.w * d.cropScale;
      var maxH = base.h * d.cropScale;
      var cw, ch;
      if (maxW / maxH > targetAspect) {
        ch = maxH;
        cw = ch * targetAspect;
      } else {
        cw = maxW;
        ch = cw / targetAspect;
      }
      var availX = Math.max(0, base.w - cw);
      var availY = Math.max(0, base.h - ch);
      return {
        x: Math.round(base.x + availX * d.offsetX),
        y: Math.round(base.y + availY * d.offsetY),
        w: Math.max(1, Math.round(cw)),
        h: Math.max(1, Math.round(ch))
      };
    }

    function buildWallCroppedCanvas(d, maxHeight) {
      if (!d.img || !d.cropRect) return null;
      var cols = d.mode === "strip" ? 1 : d.spanCols;
      var outH = maxHeight || 768;
      var outW = Math.max(16, Math.round((outH / 6) * cols));
      var c = document.createElement("canvas");
      c.width = outW;
      c.height = outH;
      var ctx = c.getContext("2d");
      var r = d.cropRect;
      ctx.drawImage(d.img, r.x, r.y, r.w, r.h, 0, 0, outW, outH);
      return c;
    }

    function buildFloorCroppedCanvas(d, maxSideOverride) {
      if (!d.img || !d.cropRect) return null;
      var maxSide = maxSideOverride;
      if (!maxSide) {
        if (d.mode === "tile_1x1") maxSide = 256;
        else if (d.mode === "matrix_nxm") maxSide = 512;
        else maxSide = 1024;
      }
      var su = d.mode === "matrix_nxm" ? d.spanU : 1;
      var sv = d.mode === "matrix_nxm" ? d.spanV : 1;
      var outW, outH;
      if (su >= sv) {
        outW = maxSide;
        outH = Math.max(32, Math.round((maxSide * sv) / su));
      } else {
        outH = maxSide;
        outW = Math.max(32, Math.round((maxSide * su) / sv));
      }
      var c = document.createElement("canvas");
      c.width = outW;
      c.height = outH;
      var ctx = c.getContext("2d");
      var r = d.cropRect;
      ctx.drawImage(d.img, r.x, r.y, r.w, r.h, 0, 0, outW, outH);
      return c;
    }

    function buildDecorCroppedCanvas(d, maxSideOverride) {
      if (!d.img) return null;
      var box = (d.trimAlpha && d.morph && d.morph.box)
        ? d.morph.box
        : { x: 0, y: 0, w: d.img.naturalWidth, h: d.img.naturalHeight };
      d.cropRect = box;
      var maxSide = maxSideOverride || Math.min(768, Math.max(256, Math.max(d.spanW, d.spanH) * 160));
      var scale = Math.min(1, maxSide / Math.max(box.w, box.h));
      var outW = Math.max(16, Math.round(box.w * scale));
      var outH = Math.max(16, Math.round(box.h * scale));
      var c = document.createElement("canvas");
      c.width = outW;
      c.height = outH;
      var ctx = c.getContext("2d");
      ctx.clearRect(0, 0, outW, outH);
      ctx.drawImage(d.img, box.x, box.y, box.w, box.h, 0, 0, outW, outH);
      return c;
    }

    function buildFurnitureCroppedCanvas(d, maxSideOverride) {
      if (!d.img) return null;
      var box = (d.trimAlpha && d.morph && d.morph.box)
        ? d.morph.box
        : { x: 0, y: 0, w: d.img.naturalWidth, h: d.img.naturalHeight };
      d.cropRect = box;
      var maxSide = maxSideOverride || Math.min(768, Math.max(256, Math.max(d.spanU, d.spanV) * 140));
      var scale = Math.min(1, maxSide / Math.max(box.w, box.h));
      var outW = Math.max(16, Math.round(box.w * scale));
      var outH = Math.max(16, Math.round(box.h * scale));
      var c = document.createElement("canvas");
      c.width = outW;
      c.height = outH;
      var ctx = c.getContext("2d");
      ctx.clearRect(0, 0, outW, outH);
      ctx.drawImage(d.img, box.x, box.y, box.w, box.h, 0, 0, outW, outH);
      return c;
    }

    // ===================== 2. 取景框渲染 =====================
    function renderEditor() {
      var d = curDraft();
      var tab = studio.activeTab;
      var isFloor = tab === "floor";
      var isDecor = tab === "decor";
      var isFurniture = tab === "furniture";

      if (!d.img) {
        els.editorCanvas.style.display = "none";
        els.dropPlaceholder.style.display = "flex";
        els.dropzone.classList.remove("has-img");
        els.cropMeta.textContent = "尚未上传";
        return;
      }

      if (isDecor || isFurniture) {
        var box = (d.trimAlpha && d.morph && d.morph.box)
          ? d.morph.box
          : { x: 0, y: 0, w: d.img.naturalWidth, h: d.img.naturalHeight };
        d.cropRect = box;
        var imgD = d.img;
        var maxWD = 480;
        var maxHD = 280;
        var scD = Math.min(maxWD / imgD.naturalWidth, maxHD / imgD.naturalHeight, 1);
        var dwD = Math.max(1, Math.round(imgD.naturalWidth * scD));
        var dhD = Math.max(1, Math.round(imgD.naturalHeight * scD));

        els.editorCanvas.width = dwD;
        els.editorCanvas.height = dhD;
        els.editorCanvas.style.display = "block";
        els.dropPlaceholder.style.display = "none";
        els.dropzone.classList.add("has-img");

        var ctxD = els.editorCanvas.getContext("2d");
        var cell = 12;
        for (var cy = 0; cy < dhD; cy += cell) {
          for (var cx = 0; cx < dwD; cx += cell) {
            ctxD.fillStyle = (((cx / cell) + (cy / cell)) % 2 === 0) ? "#F3F2EC" : "#E6E4DC";
            ctxD.fillRect(cx, cy, cell, cell);
          }
        }
        ctxD.drawImage(imgD, 0, 0, dwD, dhD);

        var rxD = box.x * scD;
        var ryD = box.y * scD;
        var rwD = box.w * scD;
        var rhD = box.h * scD;

        if (isDecor) {
          ctxD.strokeStyle = "rgba(109, 115, 91, 0.52)";
          ctxD.lineWidth = 1;
          ctxD.setLineDash([4, 3]);
          for (var dc = 1; dc < d.spanW; dc++) {
            var dgx = rxD + (rwD * dc) / d.spanW;
            ctxD.beginPath(); ctxD.moveTo(dgx, ryD); ctxD.lineTo(dgx, ryD + rhD); ctxD.stroke();
          }
          for (var dr = 1; dr < d.spanH; dr++) {
            var dgy = ryD + (rhD * dr) / d.spanH;
            ctxD.beginPath(); ctxD.moveTo(rxD, dgy); ctxD.lineTo(rxD + rwD, dgy); ctxD.stroke();
          }
          ctxD.setLineDash([]);
        } else {
          ctxD.strokeStyle = "rgba(180, 120, 60, 0.85)";
          ctxD.lineWidth = 1.5;
          ctxD.setLineDash([5, 3]);
          var baseLineY = ryD + rhD + d.yOffset * rhD;
          ctxD.beginPath(); ctxD.moveTo(Math.max(0, rxD - 8), baseLineY); ctxD.lineTo(Math.min(dwD, rxD + rwD + 8), baseLineY); ctxD.stroke();
          ctxD.setLineDash([]);
        }
        ctxD.strokeStyle = "#6D735B";
        ctxD.lineWidth = 2;
        ctxD.strokeRect(rxD + 1, ryD + 1, Math.max(1, rwD - 2), Math.max(1, rhD - 2));

        els.cropMeta.textContent = isDecor
          ? (d.spanW + "×" + d.spanH + " 墙格 · 有效 " + box.w + "×" + box.h + " px")
          : (d.spanU + "×" + d.spanV + " 地格 · 有效 " + box.w + "×" + box.h + " px");
        return;
      }

      var rect = isFloor ? computeFloorCropRect(d) : computeWallCropRect(d);
      d.cropRect = rect;

      var img = d.img;
      var maxW = 480;
      var maxH = 300;
      var scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
      var dw = Math.max(1, Math.round(img.naturalWidth * scale));
      var dh = Math.max(1, Math.round(img.naturalHeight * scale));

      els.editorCanvas.width = dw;
      els.editorCanvas.height = dh;
      els.editorCanvas.style.display = "block";
      els.dropPlaceholder.style.display = "none";
      els.dropzone.classList.add("has-img");

      var ctx = els.editorCanvas.getContext("2d");
      ctx.clearRect(0, 0, dw, dh);
      ctx.drawImage(img, 0, 0, dw, dh);

      var rx = rect.x * scale;
      var ry = rect.y * scale;
      var rw = rect.w * scale;
      var rh = rect.h * scale;

      // 选区外柔和暗幕
      ctx.fillStyle = "rgba(32, 36, 28, 0.48)";
      ctx.fillRect(0, 0, dw, ry);
      ctx.fillRect(0, ry + rh, dw, dh - (ry + rh));
      ctx.fillRect(0, ry, rx, rh);
      ctx.fillRect(rx + rw, ry, dw - (rx + rw), rh);

      // 内部拼接辅助网格线
      var gridCols = isFloor ? (d.mode === "matrix_nxm" ? d.spanU : (d.mode === "full_15x15" ? 5 : 1)) : (d.mode === "strip" ? 1 : d.spanCols);
      var gridRows = isFloor ? (d.mode === "matrix_nxm" ? d.spanV : (d.mode === "full_15x15" ? 5 : 1)) : 6;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 1;
      for (var c = 1; c < gridCols; c++) {
        var gx = rx + (rw * c) / gridCols;
        ctx.beginPath(); ctx.moveTo(gx, ry); ctx.lineTo(gx, ry + rh); ctx.stroke();
      }
      for (var r = 1; r < gridRows; r++) {
        var gy = ry + (rh * r) / gridRows;
        ctx.beginPath(); ctx.moveTo(rx, gy); ctx.lineTo(rx + rw, gy); ctx.stroke();
      }

      // 选区高亮外框 + 四角 L 型锚点
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.strokeRect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2));

      if (isFloor) {
        var tag = d.mode === "tile_1x1" ? "1×1 单砖" : (d.mode === "matrix_nxm" ? (d.spanU + "×" + d.spanV + " 拼花") : "15×15 整图");
        els.cropMeta.textContent = tag + " · " + rect.w + "×" + rect.h + " px";
      } else {
        var wCols = d.mode === "strip" ? 1 : d.spanCols;
        els.cropMeta.textContent = wCols + "×6 墙格 · " + rect.w + "×" + rect.h + " px";
      }
    }

    // ===================== 3. 2.5D 实时等距预览 =====================
    function renderIsoPreview() {
      var dpr = Math.min(global.devicePixelRatio || 1, 2);
      var w = els.previewCanvas.clientWidth || 360;
      var h = els.previewCanvas.clientHeight || 220;
      els.previewCanvas.width = Math.round(w * dpr);
      els.previewCanvas.height = Math.round(h * dpr);
      var ctx = els.previewCanvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 宣纸风柔和预览背景
      var bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#ECEBE4");
      bg.addColorStop(1, "#DFDDD2");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      var isFloor = studio.activeTab === "floor";
      var isDecor = studio.activeTab === "decor";
      var isFurniture = studio.activeTab === "furniture";
      var wallDraft = studio.drafts.wall;
      var floorDraft = studio.drafts.floor;
      var decorDraft = studio.drafts.decor;
      var furnDraft = studio.drafts.furniture;

      var gridN = (isFloor && studio.floorPreviewFull) ? 15 : 8;
      var wallH = 6;
      var tw = (isFloor || isFurniture)
        ? Math.min(20, (w * 0.44) / gridN, (h * 0.36) / gridN)
        : Math.min(18, (w * 0.44) / gridN);
      var th = tw * 0.5;
      var totalH = tw * wallH;
      var ox = w * 0.5;
      var oy = (isFloor || isFurniture)
        ? ((isFloor && studio.floorPreviewFull) ? (h * 0.44 - gridN * th * 0.12) : (h * 0.48))
        : (h * 0.5 + totalH * 0.16);

      function proj(u, v, z) {
        return {
          x: ox + (u - v) * tw,
          y: oy + (u + v) * th - (z || 0) * tw
        };
      }

      // 1) 地面基底（默认暖木色）
      var f0 = proj(0, 0, 0), f1 = proj(gridN, 0, 0), f2 = proj(gridN, gridN, 0), f3 = proj(0, gridN, 0);
      ctx.fillStyle = "#B68C5D";
      ctx.beginPath();
      ctx.moveTo(f0.x, f0.y); ctx.lineTo(f1.x, f1.y); ctx.lineTo(f2.x, f2.y); ctx.lineTo(f3.x, f3.y);
      ctx.closePath();
      ctx.fill();

      // 2) 若地板草稿有图，则使用离屏正交烘焙 + 单次等距贴图预览
      var floorCropped = floorDraft.img ? buildFloorCroppedCanvas(floorDraft, 256) : null;
      if (floorCropped && global.AgentIsoRoomFloorEngine && typeof global.AgentIsoRoomFloorEngine.renderPreviewFloor === "function") {
        var miniMath = {
          SPEC: { FLOOR_U: gridN, FLOOR_V: gridN, TILE_HALF_W: tw, TILE_HALF_H: th },
          project: proj
        };
        global.AgentIsoRoomFloorEngine.renderPreviewFloor(ctx, miniMath, {
          mode: floorDraft.mode,
          spanU: floorDraft.spanU,
          spanV: floorDraft.spanV,
          mirror: floorDraft.mirror,
          stagger: floorDraft.stagger,
          rotation: floorDraft.rotation
        }, floorCropped);
      } else {
        // 未上传地板时画柔和木板线
        ctx.strokeStyle = "rgba(88, 56, 28, 0.22)";
        ctx.lineWidth = 1;
        for (var fv = 1; fv < gridN; fv++) {
          var fp1 = proj(0, fv, 0), fp2 = proj(gridN, fv, 0);
          ctx.beginPath(); ctx.moveTo(fp1.x, fp1.y); ctx.lineTo(fp2.x, fp2.y); ctx.stroke();
        }
      }

      // 地面墙根柔和 AO 阴影 + 外边框
      ctx.fillStyle = "rgba(56, 42, 26, 0.13)";
      var aoL = [proj(0, 0, 0), proj(0.5, 0, 0), proj(0.5, gridN, 0), proj(0, gridN, 0)];
      ctx.beginPath(); ctx.moveTo(aoL[0].x, aoL[0].y); ctx.lineTo(aoL[1].x, aoL[1].y); ctx.lineTo(aoL[2].x, aoL[2].y); ctx.lineTo(aoL[3].x, aoL[3].y); ctx.closePath(); ctx.fill();
      var aoR = [proj(0, 0, 0), proj(gridN, 0, 0), proj(gridN, 0.5, 0), proj(0, 0.5, 0)];
      ctx.beginPath(); ctx.moveTo(aoR[0].x, aoR[0].y); ctx.lineTo(aoR[1].x, aoR[1].y); ctx.lineTo(aoR[2].x, aoR[2].y); ctx.lineTo(aoR[3].x, aoR[3].y); ctx.closePath(); ctx.fill();

      ctx.strokeStyle = "rgba(92, 74, 54, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(f0.x, f0.y); ctx.lineTo(f1.x, f1.y); ctx.lineTo(f2.x, f2.y); ctx.lineTo(f3.x, f3.y);
      ctx.closePath();
      ctx.stroke();

      // 3) 墙体基底（地板/家具模式下采用低矮柔和参考墙廓，突出地面主体）
      var showWallH = (isFloor || isFurniture) ? 2.6 : wallH;
      var showTotalH = tw * showWallH;
      var lTop = proj(0, 0, showWallH), lEndTop = proj(0, gridN, showWallH), lEndBot = proj(0, gridN, 0);
      var rEndTop = proj(gridN, 0, showWallH), rEndBot = proj(gridN, 0, 0);

      ctx.fillStyle = "#F5F2E9";
      ctx.beginPath();
      ctx.moveTo(lTop.x, lTop.y); ctx.lineTo(lEndTop.x, lEndTop.y); ctx.lineTo(lEndBot.x, lEndBot.y); ctx.lineTo(f0.x, f0.y);
      ctx.closePath(); ctx.fill();

      ctx.fillStyle = "#EAE5D6";
      ctx.beginPath();
      ctx.moveTo(lTop.x, lTop.y); ctx.lineTo(rEndTop.x, rEndTop.y); ctx.lineTo(rEndBot.x, rEndBot.y); ctx.lineTo(f0.x, f0.y);
      ctx.closePath(); ctx.fill();

      // 4) 若墙纸草稿有图，贴上墙面预览
      var wallCropped = wallDraft.img ? buildWallCroppedCanvas(wallDraft, 384) : null;
      if (wallCropped && !isFloor) {
        var span = wallDraft.mode === "strip" ? 1 : wallDraft.spanCols;
        for (var i = 0; i < gridN; i++) {
          var vCol = gridN - 1 - i;
          var sliceIdx = i % span;
          var sx = (sliceIdx / span) * wallCropped.width;
          var sw = wallCropped.width / span;

          // 左墙
          var pTL = proj(0, vCol + 1, showWallH);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(pTL.x, pTL.y);
          ctx.lineTo(pTL.x + tw, pTL.y - th);
          ctx.lineTo(pTL.x + tw, pTL.y - th + showTotalH);
          ctx.lineTo(pTL.x, pTL.y + showTotalH);
          ctx.closePath(); ctx.clip();
          ctx.transform(tw, -th, 0, showTotalH, pTL.x, pTL.y);
          ctx.drawImage(wallCropped, sx, 0, sw, wallCropped.height, -0.015, 0, 1.03, 1);
          ctx.restore();

          // 右墙
          var rTL = proj(i, 0, showWallH);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(rTL.x, rTL.y);
          ctx.lineTo(rTL.x + tw, rTL.y + th);
          ctx.lineTo(rTL.x + tw, rTL.y + th + showTotalH);
          ctx.lineTo(rTL.x, rTL.y + showTotalH);
          ctx.closePath(); ctx.clip();
          ctx.transform(tw, th, 0, showTotalH, rTL.x, rTL.y);
          ctx.drawImage(wallCropped, sx, 0, sw, wallCropped.height, -0.015, 0, 1.03, 1);
          ctx.fillStyle = "rgba(56, 44, 30, 0.07)";
          ctx.fillRect(0, 0, 1, 1);
          ctx.restore();
        }
      }

      // 4.5) 挂件模式：绘制参考墙面网格 + 实时等距挂件预览
      if (isDecor) {
        ctx.strokeStyle = "rgba(109, 115, 91, 0.16)";
        ctx.lineWidth = 0.8;
        for (var g = 1; g < gridN; g++) {
          var gl1 = proj(0, g, 0), gl2 = proj(0, g, showWallH);
          ctx.beginPath(); ctx.moveTo(gl1.x, gl1.y); ctx.lineTo(gl2.x, gl2.y); ctx.stroke();
          var gr1 = proj(g, 0, 0), gr2 = proj(g, 0, showWallH);
          ctx.beginPath(); ctx.moveTo(gr1.x, gr1.y); ctx.lineTo(gr2.x, gr2.y); ctx.stroke();
        }
        for (var gz = 1; gz < showWallH; gz++) {
          var z0 = proj(0, 0, gz), zl = proj(0, gridN, gz), zr = proj(gridN, 0, gz);
          ctx.beginPath(); ctx.moveTo(zl.x, zl.y); ctx.lineTo(z0.x, z0.y); ctx.lineTo(zr.x, zr.y); ctx.stroke();
        }

        var dSpanW = decorDraft.spanW;
        var dSpanH = decorDraft.spanH;
        var startCol = Math.max(0, Math.floor((gridN - dSpanW) * 0.5));
        var startZ = Math.max(0, Math.floor((showWallH - dSpanH) * 0.5) + (dSpanH <= 3 ? 1 : 0));
        if (startZ + dSpanH > showWallH) startZ = Math.max(0, showWallH - dSpanH);
        var dPlane = studio.decorPreviewPlane;

        // 占格虚线框
        var bPts = dPlane === "wallL"
          ? [proj(0, startCol + dSpanW, startZ + dSpanH), proj(0, startCol, startZ + dSpanH), proj(0, startCol, startZ), proj(0, startCol + dSpanW, startZ)]
          : [proj(startCol, 0, startZ + dSpanH), proj(startCol + dSpanW, 0, startZ + dSpanH), proj(startCol + dSpanW, 0, startZ), proj(startCol, 0, startZ)];
        ctx.save();
        ctx.fillStyle = "rgba(109, 115, 91, 0.12)";
        ctx.strokeStyle = "rgba(109, 115, 91, 0.65)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(bPts[0].x, bPts[0].y); ctx.lineTo(bPts[1].x, bPts[1].y);
        ctx.lineTo(bPts[2].x, bPts[2].y); ctx.lineTo(bPts[3].x, bPts[3].y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();

        var decorCropped = decorDraft.img ? buildDecorCroppedCanvas(decorDraft, 384) : null;
        if (decorCropped && global.AgentIsoRoomWallDecorEngine && typeof global.AgentIsoRoomWallDecorEngine.renderPreviewDecor === "function") {
          var miniDecorMath = {
            SPEC: { TILE_HALF_W: tw, TILE_HALF_H: th, CELL_Z_H: tw },
            project: proj
          };
          global.AgentIsoRoomWallDecorEngine.renderPreviewDecor(
            ctx, miniDecorMath, dPlane, startCol, startZ, dSpanW, dSpanH, decorCropped,
            { flipX: decorDraft.flipX, shadow: decorDraft.shadow }
          );
        }
      }

      // 墙体极简线框
      ctx.strokeStyle = "rgba(92, 82, 66, 0.36)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lEndTop.x, lEndTop.y); ctx.lineTo(lTop.x, lTop.y); ctx.lineTo(rEndTop.x, rEndTop.y);
      ctx.moveTo(lTop.x, lTop.y); ctx.lineTo(f0.x, f0.y);
      ctx.stroke();

      // 5) 家具模式：绘制地面参考格 + 占地菱形框 + 2.5D 竖立家具预览
      if (isFurniture) {
        ctx.strokeStyle = "rgba(255, 250, 238, 0.24)";
        ctx.lineWidth = 0.8;
        for (var fg = 1; fg < gridN; fg++) {
          var fl1 = proj(0, fg, 0), fl2 = proj(gridN, fg, 0);
          ctx.beginPath(); ctx.moveTo(fl1.x, fl1.y); ctx.lineTo(fl2.x, fl2.y); ctx.stroke();
          var fr1 = proj(fg, 0, 0), fr2 = proj(fg, gridN, 0);
          ctx.beginPath(); ctx.moveTo(fr1.x, fr1.y); ctx.lineTo(fr2.x, fr2.y); ctx.stroke();
        }

        var effU = studio.furnPreviewRotated ? furnDraft.spanV : furnDraft.spanU;
        var effV = studio.furnPreviewRotated ? furnDraft.spanU : furnDraft.spanV;
        var effFlip = studio.furnPreviewRotated ? !furnDraft.flipX : furnDraft.flipX;
        var fu0 = Math.max(0, Math.floor((gridN - effU) * 0.5));
        var fv0 = Math.max(0, Math.floor((gridN - effV) * 0.5));

        var fp = [
          proj(fu0, fv0, 0),
          proj(fu0 + effU, fv0, 0),
          proj(fu0 + effU, fv0 + effV, 0),
          proj(fu0, fv0 + effV, 0)
        ];
        ctx.save();
        ctx.fillStyle = "rgba(109, 115, 91, 0.22)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(fp[0].x, fp[0].y); ctx.lineTo(fp[1].x, fp[1].y);
        ctx.lineTo(fp[2].x, fp[2].y); ctx.lineTo(fp[3].x, fp[3].y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();

        var furnCropped = furnDraft.img ? buildFurnitureCroppedCanvas(furnDraft, 384) : null;
        if (furnCropped && global.AgentIsoRoomFurnitureEngine && typeof global.AgentIsoRoomFurnitureEngine.renderPreviewFurniture === "function") {
          var miniFurnMath = {
            SPEC: { TILE_HALF_W: tw, TILE_HALF_H: th },
            project: proj
          };
          global.AgentIsoRoomFurnitureEngine.renderPreviewFurniture(
            ctx, miniFurnMath, fu0, fv0, effU, effV, furnCropped,
            { scale: furnDraft.scale, yOffset: furnDraft.yOffset, flipX: effFlip, shadow: furnDraft.shadow }
          );
        }
      }
    }

    // ===================== 4. 同步表单 UI 与状态 =====================
    function renderDecorPresetButtons(d) {
      if (!els.decorPresetGroup) return;
      els.decorPresetGroup.innerHTML = "";
      var list = d.candidates || [];
      for (var i = 0; i < list.length; i++) {
        (function (cand) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "chip-btn" + (cand.w === d.spanW && cand.h === d.spanH ? " is-active" : "");
          btn.textContent = cand.w + "×" + cand.h + " 格";
          btn.addEventListener("click", function () {
            d.spanW = cand.w;
            d.spanH = cand.h;
            refreshAll();
          });
          els.decorPresetGroup.appendChild(btn);
        })(list[i]);
      }
    }

    function renderFurnPresetButtons(d) {
      if (!els.furnPresetGroup) return;
      els.furnPresetGroup.innerHTML = "";
      var list = d.candidates || [];
      for (var i = 0; i < list.length; i++) {
        (function (cand) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "chip-btn" + (cand.u === d.spanU && cand.v === d.spanV ? " is-active" : "");
          btn.textContent = cand.u + "×" + cand.v + " 格";
          btn.addEventListener("click", function () {
            d.spanU = cand.u;
            d.spanV = cand.v;
            refreshAll();
          });
          els.furnPresetGroup.appendChild(btn);
        })(list[i]);
      }
    }

    function syncControlsUI() {
      var tab = studio.activeTab;
      var isFloor = tab === "floor";
      var isDecor = tab === "decor";
      var isFurniture = tab === "furniture";
      var isWall = tab === "wall";
      var d = curDraft();
      var other = findOtherWithImg();

      els.tabWall.classList.toggle("is-active", isWall);
      els.tabFloor.classList.toggle("is-active", isFloor);
      if (els.tabDecor) els.tabDecor.classList.toggle("is-active", isDecor);
      if (els.tabFurniture) els.tabFurniture.classList.toggle("is-active", isFurniture);

      els.wallModeSection.style.display = isWall ? "block" : "none";
      els.floorModeSection.style.display = isFloor ? "block" : "none";
      if (els.decorModeSection) els.decorModeSection.style.display = isDecor ? "block" : "none";
      if (els.furnitureModeSection) els.furnitureModeSection.style.display = isFurniture ? "block" : "none";

      var isSprite = isDecor || isFurniture;
      if (els.cropScaleRow) els.cropScaleRow.style.display = isSprite ? "none" : "flex";
      if (els.offsetXRow) els.offsetXRow.style.display = isSprite ? "none" : "flex";
      els.offsetYRow.style.display = isFloor ? "flex" : "none";
      els.btnTogglePreviewScope.style.display = (isFloor || isDecor || isFurniture) ? "inline-flex" : "none";

      if (els.btnReuseOther) {
        var canReuse = Boolean(!d.img && other);
        els.btnReuseOther.style.display = canReuse ? "inline-flex" : "none";
        if (other) {
          var nameMap = { wall: "墙纸", floor: "地板", decor: "挂件", furniture: "家具" };
          els.btnReuseOther.textContent = "复用" + (nameMap[other.key] || "") + "原图";
        }
      }

      if (isFurniture) {
        var dispU = studio.furnPreviewRotated ? d.spanV : d.spanU;
        var dispV = studio.furnPreviewRotated ? d.spanU : d.spanV;
        els.previewTitle.textContent = "2.5D 地上家具预览";
        els.previewMeta.textContent = "占地 " + dispU + "×" + dispV + " 格";
        els.btnTogglePreviewScope.textContent = studio.furnPreviewRotated ? "还原朝向" : "旋转朝向预览";

        if (els.furnMorphBadge) {
          els.furnMorphBadge.textContent = d.morph
            ? (d.morph.morphLabel + " · 比 " + d.morph.ratio.toFixed(2))
            : "待上传分析";
        }
        renderFurnPresetButtons(d);
        els.rangeFurnU.value = String(d.spanU);
        els.valFurnU.textContent = d.spanU + " 格";
        els.rangeFurnV.value = String(d.spanV);
        els.valFurnV.textContent = d.spanV + " 格";
        els.rangeFurnScale.value = String(Math.round(d.scale * 100));
        els.valFurnScale.textContent = Math.round(d.scale * 100) + "%";
        els.rangeFurnYOffset.value = String(Math.round(d.yOffset * 100));
        els.valFurnYOffset.textContent = Math.round(d.yOffset * 100) + "%";
        els.chkFurnFlipX.checked = Boolean(d.flipX);

        var fsBtns = els.furnShadowGroup.querySelectorAll("[data-shadow]");
        for (var fs = 0; fs < fsBtns.length; fs++) {
          fsBtns[fs].classList.toggle("is-active", fsBtns[fs].getAttribute("data-shadow") === d.shadow);
        }

        els.inputSurfaceName.placeholder = "例如：红木矮几 / 罗汉床 / 屏风 / 蒲团";
        els.btnImportRoom.textContent = "导入私室并摆放";
        var maxSideF = Math.min(768, Math.max(256, Math.max(d.spanU, d.spanV) * 140));
        els.exportSpecHint.textContent = "导出规格：透明保留 Alpha · 上限 " + maxSideF + "px · 占地 " + d.spanU + "×" + d.spanV + " 格（2.5D 竖立）";
      } else if (isDecor) {
        els.previewTitle.textContent = "2.5D 墙上挂件预览";
        els.previewMeta.textContent = "占墙 " + d.spanW + "×" + d.spanH + " 格";
        els.btnTogglePreviewScope.textContent = studio.decorPreviewPlane === "wallL" ? "切到右墙预览" : "切到左墙预览";

        if (els.decorMorphBadge) {
          els.decorMorphBadge.textContent = d.morph
            ? (d.morph.morphLabel + " · 比 " + d.morph.ratio.toFixed(2))
            : "待上传分析";
        }
        renderDecorPresetButtons(d);
        els.rangeDecorW.value = String(d.spanW);
        els.valDecorW.textContent = d.spanW + " 格";
        els.rangeDecorH.value = String(d.spanH);
        els.valDecorH.textContent = d.spanH + " 格";
        els.chkDecorFlipX.checked = Boolean(d.flipX);

        var shBtns = els.decorShadowGroup.querySelectorAll("[data-shadow]");
        for (var s = 0; s < shBtns.length; s++) {
          shBtns[s].classList.toggle("is-active", shBtns[s].getAttribute("data-shadow") === d.shadow);
        }

        els.inputSurfaceName.placeholder = "例如：墨竹挂轴 / 团扇 / 花窗 / 佩剑";
        els.btnImportRoom.textContent = "导入私室并悬挂";
        var maxSideD = Math.min(768, Math.max(256, Math.max(d.spanW, d.spanH) * 160));
        els.exportSpecHint.textContent = "导出规格：透明保留 Alpha · 上限 " + maxSideD + "px · 占墙 " + d.spanW + "×" + d.spanH + " 格（等比无拉伸）";
      } else if (isFloor) {
        els.previewTitle.textContent = "2.5D 地面铺装预览";
        var fModeLabel = d.mode === "tile_1x1" ? "单砖平铺 (1×1)"
          : (d.mode === "matrix_nxm" ? ("拼花循环 (" + d.spanU + "×" + d.spanV + ")") : "整图铺满 (15×15)");
        els.previewMeta.textContent = fModeLabel;
        els.btnTogglePreviewScope.textContent = studio.floorPreviewFull ? "切回 8×8 近景" : "查看 15×15 全室";

        els.floorMode1x1.classList.toggle("is-active", d.mode === "tile_1x1");
        els.floorModeMatrix.classList.toggle("is-active", d.mode === "matrix_nxm");
        els.floorModeFull.classList.toggle("is-active", d.mode === "full_15x15");

        var isMatrix = d.mode === "matrix_nxm";
        var isFull = d.mode === "full_15x15";
        els.floorSpanURow.style.display = isMatrix ? "flex" : "none";
        els.floorSpanVRow.style.display = isMatrix ? "flex" : "none";
        els.floorMirrorRow.style.display = isFull ? "none" : "flex";
        els.floorStaggerRow.style.display = isFull ? "none" : "flex";

        els.chkFloorMirror.checked = d.mirror;
        els.chkFloorStagger.checked = d.stagger;
        els.rangeFloorSpanU.value = String(d.spanU);
        els.valFloorSpanU.textContent = d.spanU + " 格";
        els.rangeFloorSpanV.value = String(d.spanV);
        els.valFloorSpanV.textContent = d.spanV + " 格";

        var rotBtns = els.floorRotGroup.querySelectorAll("[data-rot]");
        for (var i = 0; i < rotBtns.length; i++) {
          var rv = parseInt(rotBtns[i].getAttribute("data-rot"), 10) || 0;
          rotBtns[i].classList.toggle("is-active", rv === d.rotation);
        }

        els.inputSurfaceName.placeholder = "例如：青石方砖 / 暖柚木地板 / 织锦地毯";
        els.btnImportRoom.textContent = "导入私室并铺装";
        var maxSide = d.mode === "tile_1x1" ? 256 : (d.mode === "matrix_nxm" ? 512 : 1024);
        var flags = [];
        if (!isFull && d.mirror) flags.push("镜像无缝");
        if (!isFull && d.stagger) flags.push("工字错缝");
        if (d.rotation) flags.push(d.rotation + "°");
        els.exportSpecHint.textContent = "导出规格：上限 " + maxSide + "px · " + fModeLabel + (flags.length ? (" · " + flags.join(" / ")) : "");
      } else {
        var cols = d.mode === "strip" ? 1 : d.spanCols;
        els.previewTitle.textContent = "2.5D 墙面铺装预览";
        els.previewMeta.textContent = d.mode === "strip" ? "单条重复 (1×6)" : ("整图循环 (" + cols + "×6)");

        els.wallModeStrip.classList.toggle("is-active", d.mode === "strip");
        els.wallModeTile.classList.toggle("is-active", d.mode === "tile");
        els.wallSpanRow.style.display = d.mode === "tile" ? "flex" : "none";
        els.rangeWallSpan.value = String(d.spanCols);
        els.valWallSpan.textContent = d.spanCols + " 列";

        els.inputSurfaceName.placeholder = "例如：竹影宣纸 / 暗纹绸缎墙纸";
        els.btnImportRoom.textContent = "导入私室使用";
        els.exportSpecHint.textContent = "导出规格：标准 " + cols + "×6 墙格 · 高清 768px 切片";
      }

      els.chkTrimAlpha.checked = d.trimAlpha;
      if (!isSprite) {
        els.rangeCropScale.value = String(Math.round(d.cropScale * 100));
        els.valCropScale.textContent = Math.round(d.cropScale * 100) + "%";
        els.rangeOffsetX.value = String(Math.round(d.offsetX * 100));
        els.valOffsetX.textContent = Math.round(d.offsetX * 100) + "%";
      }
      if (isFloor) {
        els.rangeOffsetY.value = String(Math.round(d.offsetY * 100));
        els.valOffsetY.textContent = Math.round(d.offsetY * 100) + "%";
      }

      els.inputSurfaceName.value = d.name || "";
      els.btnDownload.disabled = !d.img;
      els.btnImportRoom.disabled = !d.img;
    }

    function refreshAll() {
      syncControlsUI();
      renderEditor();
      renderIsoPreview();
    }

    function applyImageToDraft(d, img, rawName) {
      d.img = img;
      d.rawName = rawName || "自定义材质";
      if (!d.name) d.name = d.rawName;
      if (studio.activeTab === "furniture") {
        var fMorph = analyzeFurnitureMorphology(img);
        d.morph = fMorph;
        var fCands = generateFurnitureSizeCandidates(fMorph.ratio, fMorph.baseWidthRatio, false);
        d.candidates = fCands;
        var fBest = fCands.length > 1 ? fCands[1] : (fCands[0] || { u: 2, v: 1 });
        d.spanU = fBest.u;
        d.spanV = fBest.v;
        studio.furnPreviewRotated = false;
      } else if (studio.activeTab === "decor") {
        var morph = analyzeSpriteMorphology(img);
        d.morph = morph;
        var cands = generateDecorSizeCandidates(morph.ratio, false);
        d.candidates = cands;
        // 优先挑选面积适中且最贴合的推荐款式
        var best = cands.length > 1 ? cands[1] : (cands[0] || { w: 2, h: 2 });
        d.spanW = best.w;
        d.spanH = best.h;
      } else {
        d.opaqueBox = computeOpaqueBox(img);
        d.offsetX = 0.5;
        if ("offsetY" in d) d.offsetY = 0.5;
      }
      refreshAll();
    }

    function loadFile(file) {
      if (!file || !file.type || file.type.indexOf("image/") !== 0) {
        showToast("请选择 PNG / JPG / WebP 图片");
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var rawName = (file.name || "自定义材质").replace(/\.[^.]+$/, "").slice(0, 14);
          applyImageToDraft(curDraft(), img, rawName);
          if (studio.activeTab === "furniture") {
            var fd = studio.drafts.furniture;
            showToast("已识别为「" + (fd.morph ? fd.morph.morphLabel : "家具") + "」，推荐 " + fd.spanU + "×" + fd.spanV + " 格");
          } else if (studio.activeTab === "decor") {
            var dd = studio.drafts.decor;
            showToast("已识别为「" + (dd.morph ? dd.morph.morphLabel : "挂件") + "」，推荐 " + dd.spanW + "×" + dd.spanH + " 格");
          } else {
            showToast("图片已载入，可拖动选区微调");
          }
        };
        img.onerror = function () {
          showToast("图片解析失败，请换一张重试");
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }

    // ===================== 5. 事件绑定 =====================
    if (isEmbedded && els.btnBack) {
      els.btnBack.style.display = "inline-flex";
    }
    if (els.btnBack) {
      els.btnBack.addEventListener("click", function () {
        if (isEmbedded) {
          global.parent.postMessage({ type: "ISO_ROOM_CLOSE_STUDIO" }, "*");
        }
      });
    }

    els.tabWall.addEventListener("click", function () {
      if (studio.activeTab === "wall") return;
      studio.activeTab = "wall";
      refreshAll();
    });
    els.tabFloor.addEventListener("click", function () {
      if (studio.activeTab === "floor") return;
      studio.activeTab = "floor";
      refreshAll();
    });
    if (els.tabDecor) {
      els.tabDecor.addEventListener("click", function () {
        if (studio.activeTab === "decor") return;
        studio.activeTab = "decor";
        refreshAll();
      });
    }
    if (els.tabFurniture) {
      els.tabFurniture.addEventListener("click", function () {
        if (studio.activeTab === "furniture") return;
        studio.activeTab = "furniture";
        refreshAll();
      });
    }

    if (els.btnReuseOther) {
      els.btnReuseOther.addEventListener("click", function () {
        var other = findOtherWithImg();
        if (!other || !other.draft.img) return;
        applyImageToDraft(curDraft(), other.draft.img, other.draft.name || other.draft.rawName);
        showToast("已复用原图");
      });
    }

    els.btnPickFile.addEventListener("click", function () {
      els.fileInput.value = "";
      els.fileInput.click();
    });
    els.fileInput.addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) loadFile(f);
    });

    els.dropzone.addEventListener("click", function () {
      if (!curDraft().img) {
        els.fileInput.value = "";
        els.fileInput.click();
      }
    });
    els.dropzone.addEventListener("dragover", function (e) {
      e.preventDefault();
      els.dropzone.classList.add("is-dragover");
    });
    els.dropzone.addEventListener("dragleave", function () {
      els.dropzone.classList.remove("is-dragover");
    });
    els.dropzone.addEventListener("drop", function (e) {
      e.preventDefault();
      els.dropzone.classList.remove("is-dragover");
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadFile(f);
    });

    // 支持直接 Ctrl+V 粘贴图片
    global.addEventListener("paste", function (e) {
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf("image/") === 0) {
          var f = items[i].getAsFile();
          if (f) { loadFile(f); break; }
        }
      }
    });

    // 画布拖拽微调偏移（墙纸水平、地板双向）
    var dragState = { active: false, startX: 0, startY: 0, offX: 0.5, offY: 0.5 };
    els.editorCanvas.addEventListener("pointerdown", function (e) {
      var d = curDraft();
      if (!d.img) return;
      dragState.active = true;
      dragState.startX = e.clientX;
      dragState.startY = e.clientY;
      dragState.offX = d.offsetX;
      dragState.offY = "offsetY" in d ? d.offsetY : 0.5;
      if (els.editorCanvas.setPointerCapture) {
        try { els.editorCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    els.editorCanvas.addEventListener("pointermove", function (e) {
      if (!dragState.active) return;
      var d = curDraft();
      if (!d.img) return;
      var dx = e.clientX - dragState.startX;
      var dy = e.clientY - dragState.startY;
      d.offsetX = Math.max(0, Math.min(1, dragState.offX + dx / Math.max(80, els.editorCanvas.clientWidth)));
      if (studio.activeTab === "floor") {
        d.offsetY = Math.max(0, Math.min(1, dragState.offY + dy / Math.max(80, els.editorCanvas.clientHeight)));
      }
      refreshAll();
    });
    els.editorCanvas.addEventListener("pointerup", function () { dragState.active = false; });
    els.editorCanvas.addEventListener("pointercancel", function () { dragState.active = false; });

    // 墙纸控件
    els.wallModeStrip.addEventListener("click", function () {
      studio.drafts.wall.mode = "strip";
      refreshAll();
    });
    els.wallModeTile.addEventListener("click", function () {
      studio.drafts.wall.mode = "tile";
      refreshAll();
    });
    els.rangeWallSpan.addEventListener("input", function () {
      studio.drafts.wall.spanCols = parseInt(els.rangeWallSpan.value, 10) || 4;
      refreshAll();
    });

    // 地板控件
    els.floorMode1x1.addEventListener("click", function () {
      studio.drafts.floor.mode = "tile_1x1";
      refreshAll();
    });
    els.floorModeMatrix.addEventListener("click", function () {
      studio.drafts.floor.mode = "matrix_nxm";
      refreshAll();
    });
    els.floorModeFull.addEventListener("click", function () {
      studio.drafts.floor.mode = "full_15x15";
      refreshAll();
    });
    els.chkFloorMirror.addEventListener("change", function () {
      studio.drafts.floor.mirror = els.chkFloorMirror.checked;
      refreshAll();
    });
    els.chkFloorStagger.addEventListener("change", function () {
      studio.drafts.floor.stagger = els.chkFloorStagger.checked;
      refreshAll();
    });
    els.rangeFloorSpanU.addEventListener("input", function () {
      studio.drafts.floor.spanU = parseInt(els.rangeFloorSpanU.value, 10) || 2;
      refreshAll();
    });
    els.rangeFloorSpanV.addEventListener("input", function () {
      studio.drafts.floor.spanV = parseInt(els.rangeFloorSpanV.value, 10) || 2;
      refreshAll();
    });
    els.floorRotGroup.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-rot]") : null;
      if (!btn) return;
      studio.drafts.floor.rotation = parseInt(btn.getAttribute("data-rot"), 10) || 0;
      refreshAll();
    });

    els.btnTogglePreviewScope.addEventListener("click", function () {
      if (studio.activeTab === "furniture") {
        studio.furnPreviewRotated = !studio.furnPreviewRotated;
      } else if (studio.activeTab === "decor") {
        studio.decorPreviewPlane = studio.decorPreviewPlane === "wallL" ? "wallR" : "wallL";
      } else {
        studio.floorPreviewFull = !studio.floorPreviewFull;
      }
      refreshAll();
    });

    // 地上家具控件
    if (els.btnShuffleFurnSizes) {
      els.btnShuffleFurnSizes.addEventListener("click", function () {
        var d = studio.drafts.furniture;
        var ratio = d.morph ? d.morph.ratio : 1;
        var bwr = d.morph ? d.morph.baseWidthRatio : 0.72;
        var next = generateFurnitureSizeCandidates(ratio, bwr, true);
        d.candidates = next;
        if (next.length) {
          var pick = next[Math.floor(Math.random() * next.length)];
          d.spanU = pick.u;
          d.spanV = pick.v;
        }
        refreshAll();
        showToast("已按形态随机生成一组 1~6 格款式");
      });
    }
    if (els.rangeFurnU) {
      els.rangeFurnU.addEventListener("input", function () {
        studio.drafts.furniture.spanU = parseInt(els.rangeFurnU.value, 10) || 2;
        refreshAll();
      });
    }
    if (els.rangeFurnV) {
      els.rangeFurnV.addEventListener("input", function () {
        studio.drafts.furniture.spanV = parseInt(els.rangeFurnV.value, 10) || 1;
        refreshAll();
      });
    }
    if (els.rangeFurnScale) {
      els.rangeFurnScale.addEventListener("input", function () {
        studio.drafts.furniture.scale = (parseInt(els.rangeFurnScale.value, 10) || 104) / 100;
        refreshAll();
      });
    }
    if (els.rangeFurnYOffset) {
      els.rangeFurnYOffset.addEventListener("input", function () {
        studio.drafts.furniture.yOffset = (parseInt(els.rangeFurnYOffset.value, 10) || 0) / 100;
        refreshAll();
      });
    }
    if (els.chkFurnFlipX) {
      els.chkFurnFlipX.addEventListener("change", function () {
        studio.drafts.furniture.flipX = els.chkFurnFlipX.checked;
        refreshAll();
      });
    }
    if (els.furnShadowGroup) {
      els.furnShadowGroup.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest("[data-shadow]") : null;
        if (!btn) return;
        studio.drafts.furniture.shadow = btn.getAttribute("data-shadow") || "soft";
        refreshAll();
      });
    }

    // 墙上挂件控件
    if (els.btnShuffleDecorSizes) {
      els.btnShuffleDecorSizes.addEventListener("click", function () {
        var d = studio.drafts.decor;
        var ratio = d.morph ? d.morph.ratio : 1;
        var next = generateDecorSizeCandidates(ratio, true);
        d.candidates = next;
        if (next.length) {
          var pick = next[Math.floor(Math.random() * next.length)];
          d.spanW = pick.w;
          d.spanH = pick.h;
        }
        refreshAll();
        showToast("已按形态随机生成一组 1~5 格款式");
      });
    }
    if (els.rangeDecorW) {
      els.rangeDecorW.addEventListener("input", function () {
        studio.drafts.decor.spanW = parseInt(els.rangeDecorW.value, 10) || 2;
        refreshAll();
      });
    }
    if (els.rangeDecorH) {
      els.rangeDecorH.addEventListener("input", function () {
        studio.drafts.decor.spanH = parseInt(els.rangeDecorH.value, 10) || 2;
        refreshAll();
      });
    }
    if (els.chkDecorFlipX) {
      els.chkDecorFlipX.addEventListener("change", function () {
        studio.drafts.decor.flipX = els.chkDecorFlipX.checked;
        refreshAll();
      });
    }
    if (els.decorShadowGroup) {
      els.decorShadowGroup.addEventListener("click", function (e) {
        var btn = e.target && e.target.closest ? e.target.closest("[data-shadow]") : null;
        if (!btn) return;
        studio.drafts.decor.shadow = btn.getAttribute("data-shadow") || "soft";
        refreshAll();
      });
    }

    // 通用微调控件
    els.chkTrimAlpha.addEventListener("change", function () {
      curDraft().trimAlpha = els.chkTrimAlpha.checked;
      refreshAll();
    });
    els.rangeCropScale.addEventListener("input", function () {
      curDraft().cropScale = (parseInt(els.rangeCropScale.value, 10) || 100) / 100;
      refreshAll();
    });
    els.rangeOffsetX.addEventListener("input", function () {
      curDraft().offsetX = (parseInt(els.rangeOffsetX.value, 10) || 0) / 100;
      refreshAll();
    });
    els.rangeOffsetY.addEventListener("input", function () {
      if (studio.activeTab === "floor") {
        studio.drafts.floor.offsetY = (parseInt(els.rangeOffsetY.value, 10) || 0) / 100;
        refreshAll();
      }
    });
    els.inputSurfaceName.addEventListener("input", function () {
      curDraft().name = els.inputSurfaceName.value;
    });

    // 下载切片 PNG
    els.btnDownload.addEventListener("click", function () {
      var tab = studio.activeTab;
      var d = curDraft();
      var canvas = tab === "furniture"
        ? buildFurnitureCroppedCanvas(d)
        : (tab === "decor"
          ? buildDecorCroppedCanvas(d)
          : (tab === "floor" ? buildFloorCroppedCanvas(d) : buildWallCroppedCanvas(d, 768)));
      if (!canvas) return;
      var suffix = tab === "furniture"
        ? ("furniture_" + d.spanU + "x" + d.spanV)
        : (tab === "decor"
          ? ("decor_" + d.spanW + "x" + d.spanH)
          : (tab === "floor"
            ? (d.mode === "tile_1x1" ? "floor_1x1" : (d.mode === "matrix_nxm" ? ("floor_" + d.spanU + "x" + d.spanV) : "floor_15x15"))
            : ("wall_" + (d.mode === "strip" ? 1 : d.spanCols) + "x6")));
      var baseName = (d.name || d.rawName || "surface").trim().slice(0, 16) || "surface";
      var a = document.createElement("a");
      a.href = encodeCanvasOptimal(canvas, true);
      a.download = baseName + "_" + suffix + ".png";
      a.click();
      showToast("已开始下载透明 PNG");
    });

    // 导入私室
    els.btnImportRoom.addEventListener("click", function () {
      var tab = studio.activeTab;
      var d = curDraft();
      if (!d.img) return;

      if (tab === "furniture") {
        var fCanvas = buildFurnitureCroppedCanvas(d);
        if (!fCanvas) return;
        var fLabel = (d.name || d.rawName || "自制家具").trim().slice(0, 12) || "自制家具";
        var fnPayload = {
          id: "custom_fn_" + Date.now(),
          name: fLabel + " (" + d.spanU + "×" + d.spanV + ")",
          shortName: fLabel,
          src: encodeCanvasOptimal(fCanvas, false),
          spanU: d.spanU,
          spanV: d.spanV,
          scale: d.scale,
          yOffset: d.yOffset,
          flipX: Boolean(d.flipX),
          shadow: d.shadow || "soft",
          isCustom: true,
          createdAt: Date.now()
        };
        if (isEmbedded) {
          global.parent.postMessage({ type: "ISO_ROOM_ADD_FURNITURE", payload: fnPayload }, "*");
          showToast("家具已导入私室");
        } else {
          saveRecordToIDB(STORE_FURNITURES, fnPayload).then(function () {
            showToast("家具已存入库，回到私室即可摆放");
          }).catch(function () {
            showToast("写入 IndexedDB 失败，请重试");
          });
        }
        return;
      }

      if (tab === "decor") {
        var dc = buildDecorCroppedCanvas(d);
        if (!dc) return;
        var dLabel = (d.name || d.rawName || "自制挂件").trim().slice(0, 12) || "自制挂件";
        var wdPayload = {
          id: "custom_wd_" + Date.now(),
          name: dLabel + " (" + d.spanW + "×" + d.spanH + ")",
          shortName: dLabel,
          src: encodeCanvasOptimal(dc, false),
          spanW: d.spanW,
          spanH: d.spanH,
          flipX: Boolean(d.flipX),
          shadow: d.shadow || "soft",
          isCustom: true,
          createdAt: Date.now()
        };
        if (isEmbedded) {
          global.parent.postMessage({ type: "ISO_ROOM_ADD_WALL_DECOR", payload: wdPayload }, "*");
          showToast("挂件已导入私室");
        } else {
          saveRecordToIDB(STORE_WALL_DECORS, wdPayload).then(function () {
            showToast("挂件已存入库，回到私室即可悬挂");
          }).catch(function () {
            showToast("写入 IndexedDB 失败，请重试");
          });
        }
        return;
      }

      if (tab === "wall") {
        var cols = d.mode === "strip" ? 1 : d.spanCols;
        var wc = buildWallCroppedCanvas(d, 768);
        if (!wc) return;
        var label = (d.name || d.rawName || "自定义墙纸").trim().slice(0, 12) || "自定义墙纸";
        var wpPayload = {
          id: "custom_wp_" + Date.now(),
          name: label + " (" + cols + "×6)",
          shortName: label + " (" + cols + "×6)",
          src: encodeCanvasOptimal(wc, false),
          spanCols: cols,
          isCustom: true,
          createdAt: Date.now()
        };
        if (isEmbedded) {
          global.parent.postMessage({ type: "ISO_ROOM_ADD_WALLPAPER", payload: wpPayload }, "*");
          showToast("墙纸已导入私室");
        } else {
          saveRecordToIDB(STORE_WALLPAPERS, wpPayload).then(function () {
            showToast("墙纸已存入库，回到私室即可使用");
          }).catch(function () {
            showToast("写入 IndexedDB 失败，请重试");
          });
        }
      } else {
        var fc = buildFloorCroppedCanvas(d);
        if (!fc) return;
        var flLabel = (d.name || d.rawName || "自定义地板").trim().slice(0, 12) || "自定义地板";
        var tag = d.mode === "tile_1x1" ? "1×1"
          : (d.mode === "matrix_nxm" ? (d.spanU + "×" + d.spanV) : "15×15");
        var flPayload = {
          id: "custom_fl_" + Date.now(),
          name: flLabel + " (" + tag + ")",
          shortName: flLabel,
          src: encodeCanvasOptimal(fc, false),
          mode: d.mode,
          spanU: d.mode === "matrix_nxm" ? d.spanU : (d.mode === "full_15x15" ? 15 : 1),
          spanV: d.mode === "matrix_nxm" ? d.spanV : (d.mode === "full_15x15" ? 15 : 1),
          mirror: d.mode !== "full_15x15" && Boolean(d.mirror),
          stagger: d.mode !== "full_15x15" && Boolean(d.stagger),
          rotation: d.rotation || 0,
          isCustom: true,
          createdAt: Date.now()
        };
        if (isEmbedded) {
          global.parent.postMessage({ type: "ISO_ROOM_ADD_FLOOR", payload: flPayload }, "*");
          showToast("地板已导入私室");
        } else {
          saveRecordToIDB(STORE_FLOORS, flPayload).then(function () {
            showToast("地板已存入库，回到私室即可使用");
          }).catch(function () {
            showToast("写入 IndexedDB 失败，请重试");
          });
        }
      }
    });

    global.addEventListener("resize", renderIsoPreview);
    refreshAll();
  }

  global.AgentIsoRoomSurfaceStudio = {
    init: initSurfaceStudio,
    computeOpaqueBox: computeOpaqueBox,
    analyzeSpriteMorphology: analyzeSpriteMorphology,
    generateDecorSizeCandidates: generateDecorSizeCandidates,
    analyzeFurnitureMorphology: analyzeFurnitureMorphology,
    generateFurnitureSizeCandidates: generateFurnitureSizeCandidates
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initSurfaceStudio);
    } else {
      initSurfaceStudio();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);

