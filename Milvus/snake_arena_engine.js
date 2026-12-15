/**
 * Milvus/snake_arena_engine.js
 * 「修武扬文 · 东汉尼拔（贪吃蛇大作战版）」独立 60fps 竞技场引擎
 *
 * 架构特性：
 * - 独立模块化，零膨胀 Milvus/app.min.js（仅需 1 处路由埋点）
 * - 2400x2400 无缝圆形宣纸青玉竞技场、360° 自由转向、疾行加速、己身无伤、敌身截杀爆大灵珠
 * - 空间哈希网格 O(1) 碰撞检测 + 8~9 条传讯名士头像 AI 蛇同台混战
 * - 严格遵循 han-minigame-mobile-hud（单列流式防遮挡 HUD）与 han-avatar-delivery（双类型键头像）
 * - 完整保留 MilvusSnakeAvatarDB 自定义蛇头、MilvusSnakeChatDB 局内小窗、金库防刷结算
 * - 全程 0 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.SnakeArenaEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var WORLD_SIZE = 2400;
  var WORLD_CENTER = WORLD_SIZE / 2;
  var WORLD_RADIUS = 1140;
  var CELL_SIZE = 140;
  var AI_TARGET_COUNT = 8;
  var BASE_ORB_COUNT = 220;
  var SKIN_STORAGE_KEY = "milvus_snake_arena_skin";

  var SKINS = [
    { id: "cinnabar", name: "朱砂珊瑚", colors: ["#D86E56", "#E89276", "#F4BA9D"], glow: "rgba(216,110,86,0.45)", accent: "#C4563E" },
    { id: "celadon", name: "龙泉青玉", colors: ["#5E9A84", "#82B8A2", "#B2D8C6"], glow: "rgba(94,154,132,0.45)", accent: "#467D68" },
    { id: "amber", name: "琥珀鎏金", colors: ["#D49442", "#E6B466", "#F5D49A"], glow: "rgba(212,148,66,0.45)", accent: "#B57828" },
    { id: "indigo", name: "螺黛苍蓝", colors: ["#587FA6", "#7CA2C8", "#ADC9E4"], glow: "rgba(88,127,166,0.45)", accent: "#3F648A" },
    { id: "peony", name: "海棠粉釉", colors: ["#C9768C", "#E099AC", "#F2C2CE"], glow: "rgba(201,118,140,0.45)", accent: "#A8566D" }
  ];

  var FALLBACK_OPPONENTS = [
    { id: "npc_1", name: "广陵暗桩", color: "#6E8B74" },
    { id: "npc_2", name: "洛阳游侠", color: "#B87A56" },
    { id: "npc_3", name: "江东水师", color: "#5C85A6" },
    { id: "npc_4", name: "西凉铁骑", color: "#A65E5E" },
    { id: "npc_5", name: "南阳药童", color: "#8C9E64" },
    { id: "npc_6", name: "绣衣斥候", color: "#88729E" },
    { id: "npc_7", name: "建业琴师", color: "#C29258" },
    { id: "npc_8", name: "长安墨客", color: "#6E7F8C" },
    { id: "npc_9", name: "徐州盐商", color: "#B8848E" }
  ];

  var ORB_PALETTE = ["#E89276", "#82B8A2", "#E6B466", "#7CA2C8", "#E099AC", "#B69CD4", "#98C478"];

  // ==================== 1. 兼容既有 IndexedDB（头像库 & 局内小窗库） ====================
  var AvatarDB = {
    db: null,
    open: function () {
      var self = this;
      if (self.db) return Promise.resolve(self.db);
      return new Promise(function (resolve) {
        if (typeof indexedDB === "undefined") { resolve(null); return; }
        try {
          var req = indexedDB.open("MilvusSnakeAvatarDB", 1);
          req.onupgradeneeded = function (e) {
            var d = e.target.result;
            if (!d.objectStoreNames.contains("avatars")) d.createObjectStore("avatars", { keyPath: "key" });
          };
          req.onsuccess = function (e) { self.db = e.target.result; resolve(self.db); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    },
    getHead: async function () {
      try {
        var db = await this.open();
        if (!db) return "";
        return await new Promise(function (resolve) {
          var tx = db.transaction("avatars", "readonly");
          var req = tx.objectStore("avatars").get("head");
          req.onsuccess = function () { resolve(req.result ? (req.result.dataUrl || "") : ""); };
          req.onerror = function () { resolve(""); };
        });
      } catch (_) { return ""; }
    },
    setHead: async function (dataUrl) {
      try {
        var db = await this.open();
        if (!db) return false;
        return await new Promise(function (resolve) {
          var tx = db.transaction("avatars", "readwrite");
          tx.objectStore("avatars").put({ key: "head", dataUrl: dataUrl || "", updatedAt: Date.now() });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      } catch (_) { return false; }
    }
  };

  var ChatDB = {
    db: null,
    open: function () {
      var self = this;
      if (self.db) return Promise.resolve(self.db);
      return new Promise(function (resolve) {
        if (typeof indexedDB === "undefined") { resolve(null); return; }
        try {
          var req = indexedDB.open("MilvusSnakeChatDB", 1);
          req.onupgradeneeded = function (e) {
            var d = e.target.result;
            if (!d.objectStoreNames.contains("char_chats")) d.createObjectStore("char_chats", { keyPath: "charId" });
          };
          req.onsuccess = function (e) { self.db = e.target.result; resolve(self.db); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    },
    getMessages: async function (charId) {
      if (!charId) return [];
      try {
        var db = await this.open();
        if (!db) return [];
        return await new Promise(function (resolve) {
          var tx = db.transaction("char_chats", "readonly");
          var req = tx.objectStore("char_chats").get(String(charId));
          req.onsuccess = function () { resolve(req.result ? (req.result.messages || []) : []); };
          req.onerror = function () { resolve([]); };
        });
      } catch (_) { return []; }
    },
    saveMessage: async function (charId, msg) {
      if (!charId) return;
      try {
        var db = await this.open();
        if (!db) return;
        var list = await this.getMessages(charId);
        list.push(msg);
        if (list.length > 60) list = list.slice(-60);
        await new Promise(function (resolve) {
          var tx = db.transaction("char_chats", "readwrite");
          tx.objectStore("char_chats").put({ charId: String(charId), lastUpdated: Date.now(), messages: list });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      } catch (_) { }
    },
    clearMessages: async function (charId) {
      if (!charId) return;
      try {
        var db = await this.open();
        if (!db) return;
        await new Promise(function (resolve) {
          var tx = db.transaction("char_chats", "readwrite");
          tx.objectStore("char_chats").delete(String(charId));
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        });
      } catch (_) { }
    }
  };

  // ==================== 2. han-avatar-delivery 单人名士筛选与圆形头像缓存 ====================
  function isValidSingleChar(c) {
    if (!c || typeof c !== "object") return false;
    var n = String(c.name || c.nickname || (c.profile && c.profile.name) || "").trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup || c.type === "group" || c.type === "decor" || c.type === "moments" || c.type === "system" ||
      id.indexOf("group") === 0 || id.indexOf("style_") === 0 || id === "moments_data" ||
      Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members))
    ) return false;
    return true;
  }

  async function resolveCharAvatar(c) {
    var direct = c.avatar || (c.profile && c.profile.avatar) || "";
    if (direct && typeof direct === "string" && direct.indexOf("idb:") !== 0 && !/^\s*$/.test(direct)) {
      return direct;
    }
    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var rawId = c.id;
      var keys = [rawId, String(rawId)];
      if (/^\d+$/.test(String(rawId))) keys.push(Number(rawId));
      for (var i = 0; i < keys.length; i++) {
        try {
          var hit = await global.avatarStore.get(keys[i]);
          if (hit) return typeof hit === "string" ? hit : (hit.dataUrl || hit.url || "");
        } catch (_) { }
      }
    }
    return "";
  }

  async function loadSingleCharacters() {
    var raw = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        raw = (await global.chatCharacterStore.getAll()) || [];
      } else if (global.localStorage) {
        raw = JSON.parse(global.localStorage.getItem("t8_chat_list") || "[]");
      }
    } catch (_) { raw = []; }
    var valid = (Array.isArray(raw) ? raw : []).filter(isValidSingleChar);
    var out = [];
    for (var i = 0; i < valid.length; i++) {
      var c = valid[i];
      var av = await resolveCharAvatar(c);
      out.push({
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || (c.profile && c.profile.name) || "名士").trim(),
        avatar: av,
        avatarColor: c.avatarColor || SKINS[i % SKINS.length].accent,
        profile: c.profile || {}
      });
    }
    return out;
  }

  var _avatarCanvasCache = {};
  function getCircularAvatarCanvas(key, src, fallbackName, fallbackColor) {
    var cacheKey = key + "::" + (src ? src.slice(0, 48) : fallbackName);
    if (_avatarCanvasCache[cacheKey]) return _avatarCanvasCache[cacheKey];

    var size = 64;
    var cvs = document.createElement("canvas");
    cvs.width = size; cvs.height = size;
    var ctx = cvs.getContext("2d");

    function drawFallback() {
      ctx.clearRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = fallbackColor || "#7C6450";
      ctx.fill();
      ctx.fillStyle = "#FFF9F0";
      ctx.font = "bold 28px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(fallbackName || "灵").slice(0, 1), size / 2, size / 2 + 2);
    }
    drawFallback();
    _avatarCanvasCache[cacheKey] = cvs;

    if (src) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          ctx.clearRect(0, 0, size, size);
          ctx.save();
          ctx.beginPath();
          ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          var iw = img.naturalWidth || img.width || size;
          var ih = img.naturalHeight || img.height || size;
          var side = Math.min(iw, ih);
          var sx = (iw - side) / 2;
          var sy = (ih - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          ctx.restore();
        } catch (_) { drawFallback(); }
      };
      img.src = src;
    }
    return cvs;
  }

  // ==================== 3. 零外链 WebAudio 合成音效 ====================
  var _audioCtx = null;
  function playSfx(type) {
    try {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!_audioCtx) _audioCtx = new AudioCtx();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      var now = _audioCtx.currentTime;
      var osc = _audioCtx.createOscillator();
      var gain = _audioCtx.createGain();
      if (type === "eat") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
        osc.frequency.exponentialRampToValueAtTime(860, now + 0.06);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        osc.connect(gain); gain.connect(_audioCtx.destination);
        osc.start(now); osc.stop(now + 0.075);
      } else if (type === "kill") {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
          var o = _audioCtx.createOscillator();
          var g = _audioCtx.createGain();
          o.type = "triangle";
          o.frequency.setValueAtTime(f, now + i * 0.055);
          g.gain.setValueAtTime(0.09, now + i * 0.055);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.16);
          o.connect(g); g.connect(_audioCtx.destination);
          o.start(now + i * 0.055); o.stop(now + i * 0.055 + 0.17);
        });
      } else if (type === "powerup") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain); gain.connect(_audioCtx.destination);
        osc.start(now); osc.stop(now + 0.19);
      } else if (type === "die") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(78, now + 0.28);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
        osc.connect(gain); gain.connect(_audioCtx.destination);
        osc.start(now); osc.stop(now + 0.31);
      }
    } catch (_) { }
  }

  // ==================== 4. 手绘极简矢量 SVG（0 Emoji） ====================
  function svgIcon(R, name, size, color) {
    var s = size || 16;
    var c = color || "currentColor";
    var props = {
      width: s, height: s, viewBox: "0 0 24 24", fill: "none",
      stroke: c, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round",
      style: { display: "inline-block", verticalAlign: "middle", flexShrink: 0 }
    };
    if (name === "back") return R.createElement("svg", props, R.createElement("path", { d: "M15 18l-6-6 6-6" }));
    if (name === "coin") return R.createElement("svg", props, R.createElement("circle", { cx: 12, cy: 12, r: 9 }), R.createElement("rect", { x: 9, y: 9, width: 6, height: 6, rx: 0.8 }));
    if (name === "skin") return R.createElement("svg", props, R.createElement("path", { d: "M12 3l3 4 4 1-2 4 1 5-6 3-6-3 1-5-2-4 4-1 3-4z" }));
    if (name === "chat") return R.createElement("svg", props, R.createElement("path", { d: "M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" }));
    if (name === "refresh") return R.createElement("svg", props, R.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }), R.createElement("polyline", { points: "21 3 21 9 15 9" }));
    if (name === "bolt") return R.createElement("svg", props, R.createElement("polygon", { points: "13 2 4 14 12 14 11 22 20 10 12 10 13 2", fill: c, stroke: "none" }));
    if (name === "user") return R.createElement("svg", props, R.createElement("circle", { cx: 12, cy: 8, r: 4 }), R.createElement("path", { d: "M5 20a7 7 0 0 1 14 0" }));
    if (name === "crown") return R.createElement("svg", props, R.createElement("path", { d: "M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" }));
    if (name === "camera") return R.createElement("svg", props, R.createElement("rect", { x: 3, y: 6, width: 18, height: 13, rx: 3 }), R.createElement("circle", { cx: 12, cy: 12.5, r: 3 }));
    if (name === "close") return R.createElement("svg", props, R.createElement("path", { d: "M6 6l12 12M18 6L6 18" }));
    return R.createElement("svg", props, R.createElement("circle", { cx: 12, cy: 12, r: 8 }));
  }

  // ==================== 5. 大作战核心物理 & AI 蛇群引擎 ====================
  function angleDiff(a, b) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function createSnakeEntity(opts) {
    var angle = opts.angle != null ? opts.angle : (Math.random() * Math.PI * 2);
    var startMass = opts.mass || 36;
    var path = [];
    for (var i = 0; i < 40; i++) {
      path.push({
        x: opts.x - Math.cos(angle) * i * 4,
        y: opts.y - Math.sin(angle) * i * 4
      });
    }
    return {
      id: opts.id,
      name: opts.name || "灵蛇",
      isPlayer: Boolean(opts.isPlayer),
      avatarSrc: opts.avatarSrc || "",
      avatarColor: opts.avatarColor || "#7C6450",
      skin: opts.skin || SKINS[0],
      x: opts.x,
      y: opts.y,
      angle: angle,
      targetAngle: angle,
      mass: startMass,
      kills: 0,
      boosting: false,
      magnetUntil: 0,
      freeBoostUntil: 0,
      alive: true,
      respawnAt: 0,
      path: path,
      segments: [],
      dropAccum: 0,
      aiTimer: 0,
      aiGoalAngle: angle
    };
  }

  function computeSnakeRadius(mass) {
    return Math.min(24, 11.5 + Math.pow(Math.max(0, mass - 30), 0.36) * 1.15);
  }

  function computeSegmentCount(mass) {
    return Math.max(8, Math.min(115, Math.floor(8 + mass * 0.24)));
  }

  function rebuildSegments(snake) {
    var radius = computeSnakeRadius(snake.mass);
    var segCount = computeSegmentCount(snake.mass);
    var spacing = radius * 1.08;
    var segs = [{ x: snake.x, y: snake.y }];
    var distAccum = 0;
    var p = snake.path;
    for (var i = 1; i < p.length && segs.length < segCount; i++) {
      var dx = p[i].x - p[i - 1].x;
      var dy = p[i].y - p[i - 1].y;
      var step = Math.hypot(dx, dy);
      if (step < 0.001) continue;
      distAccum += step;
      while (distAccum >= spacing && segs.length < segCount) {
        distAccum -= spacing;
        var ratio = distAccum / step;
        segs.push({
          x: p[i].x - dx * ratio,
          y: p[i].y - dy * ratio
        });
      }
    }
    var maxPathLen = Math.ceil((segCount * spacing) / 3.5) + 18;
    if (p.length > maxPathLen) p.length = maxPathLen;
    snake.radius = radius;
    snake.segments = segs;
  }

  function randomSafeSpawn(snakes) {
    for (var tries = 0; tries < 24; tries++) {
      var a = Math.random() * Math.PI * 2;
      var r = Math.sqrt(Math.random()) * (WORLD_RADIUS - 220);
      var x = WORLD_CENTER + Math.cos(a) * r;
      var y = WORLD_CENTER + Math.sin(a) * r;
      var safe = true;
      for (var i = 0; i < snakes.length; i++) {
        var s = snakes[i];
        if (!s || !s.alive) continue;
        if (Math.hypot(s.x - x, s.y - y) < 220) { safe = false; break; }
      }
      if (safe) return { x: x, y: y };
    }
    return { x: WORLD_CENTER + (Math.random() - 0.5) * 400, y: WORLD_CENTER + (Math.random() - 0.5) * 400 };
  }

  function spawnNaturalOrb(orbs) {
    var a = Math.random() * Math.PI * 2;
    var r = Math.sqrt(Math.random()) * (WORLD_RADIUS - 45);
    var big = Math.random() < 0.12;
    orbs.push({
      id: Math.random().toString(36).slice(2, 8),
      x: WORLD_CENTER + Math.cos(a) * r,
      y: WORLD_CENTER + Math.sin(a) * r,
      val: big ? 3.2 : 1.2,
      r: big ? 7.2 : 4.6,
      color: ORB_PALETTE[Math.floor(Math.random() * ORB_PALETTE.length)],
      fromKill: false,
      pulse: Math.random() * Math.PI * 2
    });
  }

  function spawnPowerup(powerups) {
    var a = Math.random() * Math.PI * 2;
    var r = Math.sqrt(Math.random()) * (WORLD_RADIUS - 160);
    var kind = Math.random() < 0.55 ? "magnet" : "swift";
    powerups.push({
      id: "pw_" + Math.random().toString(36).slice(2, 7),
      kind: kind,
      label: kind === "magnet" ? "磁吸令" : "疾风符",
      x: WORLD_CENTER + Math.cos(a) * r,
      y: WORLD_CENTER + Math.sin(a) * r,
      r: 15,
      pulse: Math.random() * Math.PI * 2
    });
  }

  function createArenaWorld(playerCfg, charPool) {
    var snakes = [];
    var player = createSnakeEntity({
      id: "player",
      name: playerCfg.name || "我",
      isPlayer: true,
      avatarSrc: playerCfg.avatarSrc || "",
      avatarColor: playerCfg.avatarColor || "#C4563E",
      skin: playerCfg.skin || SKINS[0],
      x: WORLD_CENTER,
      y: WORLD_CENTER,
      angle: -Math.PI / 4,
      mass: 36
    });
    rebuildSegments(player);
    snakes.push(player);

    var roster = [];
    (charPool || []).forEach(function (c, idx) {
      if (roster.length < AI_TARGET_COUNT) {
        roster.push({
          id: "ai_" + c.idStr,
          name: c.name,
          avatarSrc: c.avatar || "",
          avatarColor: c.avatarColor || SKINS[(idx + 1) % SKINS.length].accent,
          skin: SKINS[(idx + 1) % SKINS.length]
        });
      }
    });
    for (var f = 0; roster.length < AI_TARGET_COUNT && f < FALLBACK_OPPONENTS.length; f++) {
      var fb = FALLBACK_OPPONENTS[f];
      roster.push({
        id: fb.id,
        name: fb.name,
        avatarSrc: "",
        avatarColor: fb.color,
        skin: SKINS[(f + 2) % SKINS.length]
      });
    }

    for (var i = 0; i < roster.length; i++) {
      var pos = randomSafeSpawn(snakes);
      var ai = createSnakeEntity({
        id: roster[i].id,
        name: roster[i].name,
        isPlayer: false,
        avatarSrc: roster[i].avatarSrc,
        avatarColor: roster[i].avatarColor,
        skin: roster[i].skin,
        x: pos.x,
        y: pos.y,
        mass: 32 + Math.floor(Math.random() * 58)
      });
      rebuildSegments(ai);
      snakes.push(ai);
    }

    var orbs = [];
    for (var o = 0; o < BASE_ORB_COUNT; o++) spawnNaturalOrb(orbs);

    var powerups = [];
    for (var p = 0; p < 4; p++) spawnPowerup(powerups);

    return {
      roundId: "rnd_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      snakes: snakes,
      player: player,
      orbs: orbs,
      powerups: powerups,
      particles: [],
      camera: { x: WORLD_CENTER, y: WORLD_CENTER, zoom: 1 },
      bestRank: snakes.length,
      peakLength: 36,
      killerName: "",
      gameOver: false,
      startedAt: Date.now()
    };
  }

  function decideAiSteering(snake, world, dt, now) {
    snake.aiTimer -= dt;
    // 1. 边界规避优先
    var dxC = snake.x - WORLD_CENTER;
    var dyC = snake.y - WORLD_CENTER;
    var distC = Math.hypot(dxC, dyC);
    if (distC > WORLD_RADIUS - 190) {
      snake.targetAngle = Math.atan2(WORLD_CENTER - snake.y, WORLD_CENTER - snake.x);
      snake.boosting = false;
      return;
    }

    // 2. 前方危险蛇身探测
    var dangerX = 0, dangerY = 0, dangerHits = 0;
    var lookAhead = (snake.radius || 14) * 5.8 + 45;
    var fx = snake.x + Math.cos(snake.angle) * lookAhead * 0.65;
    var fy = snake.y + Math.sin(snake.angle) * lookAhead * 0.65;

    for (var i = 0; i < world.snakes.length; i++) {
      var other = world.snakes[i];
      if (!other.alive || other.id === snake.id) continue;
      var segs = other.segments;
      var step = segs.length > 36 ? 2 : 1;
      for (var j = 0; j < segs.length; j += step) {
        var sd = Math.hypot(segs[j].x - fx, segs[j].y - fy);
        if (sd < (other.radius || 14) + (snake.radius || 14) + 64) {
          dangerX += (snake.x - segs[j].x) / (sd + 1);
          dangerY += (snake.y - segs[j].y) / (sd + 1);
          dangerHits++;
        }
      }
    }

    if (dangerHits > 0) {
      snake.targetAngle = Math.atan2(dangerY, dangerX);
      snake.boosting = snake.mass > 48 && dangerHits >= 2;
      return;
    }

    // 3. 寻找最近的高价值灵珠或道具
    if (snake.aiTimer <= 0) {
      snake.aiTimer = 0.22 + Math.random() * 0.25;
      var bestScore = -1;
      var bestTarget = null;
      for (var p = 0; p < world.powerups.length; p++) {
        var pw = world.powerups[p];
        var pd = Math.hypot(pw.x - snake.x, pw.y - snake.y);
        if (pd < 280) {
          var ps = 140 / (pd + 20);
          if (ps > bestScore) { bestScore = ps; bestTarget = pw; }
        }
      }
      var orbStep = world.orbs.length > 180 ? 2 : 1;
      for (var o = 0; o < world.orbs.length; o += orbStep) {
        var orb = world.orbs[o];
        var od = Math.hypot(orb.x - snake.x, orb.y - snake.y);
        if (od > 320) continue;
        var sc = (orb.fromKill ? orb.val * 3.8 : orb.val) / (od + 24);
        if (sc > bestScore) { bestScore = sc; bestTarget = orb; }
      }
      if (bestTarget) {
        snake.aiGoalAngle = Math.atan2(bestTarget.y - snake.y, bestTarget.x - snake.x);
        snake.boosting = Boolean(bestTarget.fromKill && snake.mass > 52 && Math.hypot(bestTarget.x - snake.x, bestTarget.y - snake.y) < 220);
      } else {
        snake.aiGoalAngle = snake.angle + (Math.random() - 0.5) * 0.9;
        snake.boosting = false;
      }
    }
    snake.targetAngle = snake.aiGoalAngle;
  }

  function killSnake(victim, killer, world, onKillFeed) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.boosting = false;
    victim.respawnAt = Date.now() + 3000;

    // 蛇身爆裂为满地高能发光大灵珠
    var segs = victim.segments;
    var step = segs.length > 50 ? 2 : 1;
    var dropVal = Math.max(3.5, Math.min(7.5, (victim.mass * 0.68) / Math.max(6, segs.length / step)));
    for (var i = 0; i < segs.length; i += step) {
      if (world.orbs.length < 480) {
        world.orbs.push({
          id: "k_" + Math.random().toString(36).slice(2, 8),
          x: segs[i].x + (Math.random() - 0.5) * 14,
          y: segs[i].y + (Math.random() - 0.5) * 14,
          val: dropVal,
          r: 8.4,
          color: victim.skin.colors[i % victim.skin.colors.length],
          fromKill: true,
          pulse: Math.random() * Math.PI * 2
        });
      }
    }
    for (var pt = 0; pt < 18; pt++) {
      var pa = Math.random() * Math.PI * 2;
      var sp = 40 + Math.random() * 140;
      world.particles.push({
        x: victim.x, y: victim.y,
        vx: Math.cos(pa) * sp, vy: Math.sin(pa) * sp,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        r: 3 + Math.random() * 4,
        color: victim.skin.colors[pt % victim.skin.colors.length]
      });
    }

    if (killer && killer.id !== victim.id) {
      killer.kills = (killer.kills || 0) + 1;
      if (killer.isPlayer) {
        playSfx("kill");
        if (onKillFeed) onKillFeed("你截杀了「" + victim.name + "」，掉落满地高能灵珠！");
      } else if (victim.isPlayer) {
        playSfx("die");
        world.killerName = killer.name;
        world.gameOver = true;
      } else if (onKillFeed && Math.random() < 0.35) {
        onKillFeed("「" + killer.name + "」截杀了「" + victim.name + "」");
      }
    } else if (victim.isPlayer) {
      playSfx("die");
      world.killerName = "竞技场结界";
      world.gameOver = true;
    }
  }

  function stepArenaWorld(world, dt, inputState, onKillFeed) {
    var now = Date.now();
    var p = world.player;

    // 1. 更新控制与 AI 决策
    for (var i = 0; i < world.snakes.length; i++) {
      var s = world.snakes[i];
      if (!s.alive) {
        if (!s.isPlayer && now >= s.respawnAt) {
          var pos = randomSafeSpawn(world.snakes);
          s.x = pos.x; s.y = pos.y;
          s.angle = Math.random() * Math.PI * 2;
          s.targetAngle = s.angle;
          s.mass = 34 + Math.floor(Math.random() * 42);
          s.alive = true;
          s.path = [];
          for (var k = 0; k < 32; k++) {
            s.path.push({ x: s.x - Math.cos(s.angle) * k * 4, y: s.y - Math.sin(s.angle) * k * 4 });
          }
          rebuildSegments(s);
        }
        continue;
      }

      if (s.isPlayer) {
        if (inputState.autoMode) {
          decideAiSteering(s, world, dt, now);
        } else {
          if (inputState.hasAngle) s.targetAngle = inputState.targetAngle;
          s.boosting = Boolean(inputState.boosting);
        }
      } else {
        decideAiSteering(s, world, dt, now);
      }

      // 加速与掉珠
      var freeBoost = now < s.freeBoostUntil;
      var canBoost = s.boosting && (freeBoost || s.mass > 30);
      var speed = canBoost ? 302 : 176;
      var turnRate = canBoost ? 4.8 : 5.6;

      var diff = angleDiff(s.angle, s.targetAngle);
      var maxStep = turnRate * dt;
      if (Math.abs(diff) <= maxStep) s.angle = s.targetAngle;
      else s.angle += (diff > 0 ? 1 : -1) * maxStep;

      s.x += Math.cos(s.angle) * speed * dt;
      s.y += Math.sin(s.angle) * speed * dt;
      s.path.unshift({ x: s.x, y: s.y });

      if (canBoost && !freeBoost) {
        var loss = 7.5 * dt;
        s.mass = Math.max(28, s.mass - loss);
        s.dropAccum += loss;
        if (s.dropAccum >= 2.2) {
          s.dropAccum -= 2.2;
          var tail = s.segments[s.segments.length - 1] || { x: s.x, y: s.y };
          if (world.orbs.length < 480) {
            world.orbs.push({
              id: "b_" + Math.random().toString(36).slice(2, 7),
              x: tail.x + (Math.random() - 0.5) * 6,
              y: tail.y + (Math.random() - 0.5) * 6,
              val: 1.4,
              r: 4.8,
              color: s.skin.colors[1],
              fromKill: false,
              pulse: 0
            });
          }
        }
      }

      rebuildSegments(s);
    }

    // 2. 构建空间哈希网格（加速蛇身碰撞检测）
    var grid = {};
    function cellKey(cx, cy) { return cx + "," + cy; }
    for (var si = 0; si < world.snakes.length; si++) {
      var sn = world.snakes[si];
      if (!sn.alive) continue;
      for (var sj = 1; sj < sn.segments.length; sj++) {
        var seg = sn.segments[sj];
        var gx = Math.floor(seg.x / CELL_SIZE);
        var gy = Math.floor(seg.y / CELL_SIZE);
        var ck = cellKey(gx, gy);
        if (!grid[ck]) grid[ck] = [];
        grid[ck].push({ snake: sn, x: seg.x, y: seg.y, r: sn.radius * 0.88 });
      }
    }

    // 3. 边界与蛇身碰撞检测（己身无伤，撞敌身即死）
    for (var ci = 0; ci < world.snakes.length; ci++) {
      var cur = world.snakes[ci];
      if (!cur.alive) continue;
      if (Math.hypot(cur.x - WORLD_CENTER, cur.y - WORLD_CENTER) + cur.radius >= WORLD_RADIUS) {
        killSnake(cur, null, world, onKillFeed);
        continue;
      }
      var hx = Math.floor(cur.x / CELL_SIZE);
      var hy = Math.floor(cur.y / CELL_SIZE);
      var hitKiller = null;
      for (var ox = -1; ox <= 1 && !hitKiller; ox++) {
        for (var oy = -1; oy <= 1 && !hitKiller; oy++) {
          var bucket = grid[cellKey(hx + ox, hy + oy)];
          if (!bucket) continue;
          for (var bi = 0; bi < bucket.length; bi++) {
            var item = bucket[bi];
            if (item.snake.id === cur.id || !item.snake.alive) continue;
            var hitDist = cur.radius * 0.78 + item.r;
            var ddx = cur.x - item.x;
            var ddy = cur.y - item.y;
            if (ddx * ddx + ddy * ddy < hitDist * hitDist) {
              hitKiller = item.snake;
              break;
            }
          }
        }
      }
      if (hitKiller) {
        killSnake(cur, hitKiller, world, onKillFeed);
      }
    }

    // 4. 吃灵珠与磁吸效果
    for (var oi = world.orbs.length - 1; oi >= 0; oi--) {
      var orb = world.orbs[oi];
      orb.pulse += dt * 4.2;
      var eaten = false;
      for (var sk = 0; sk < world.snakes.length; sk++) {
        var snake = world.snakes[sk];
        if (!snake.alive) continue;
        var magnetRange = (now < snake.magnetUntil ? 125 : 46) + snake.radius;
        var dx = snake.x - orb.x;
        var dy = snake.y - orb.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < magnetRange * magnetRange) {
          var dist = Math.sqrt(d2) || 1;
          if (dist < snake.radius + orb.r + 6) {
            snake.mass += orb.val;
            if (snake.isPlayer) playSfx("eat");
            eaten = true;
            break;
          } else {
            var pull = (now < snake.magnetUntil ? 380 : 210) * dt;
            orb.x += (dx / dist) * pull;
            orb.y += (dy / dist) * pull;
          }
        }
      }
      if (eaten) world.orbs.splice(oi, 1);
    }
    while (world.orbs.length < BASE_ORB_COUNT) spawnNaturalOrb(world.orbs);

    // 5. 特色道具（磁吸令 / 疾风符）
    for (var pi = world.powerups.length - 1; pi >= 0; pi--) {
      var pw = world.powerups[pi];
      pw.pulse += dt * 3.2;
      var taken = false;
      for (var spk = 0; spk < world.snakes.length; spk++) {
        var snk = world.snakes[spk];
        if (!snk.alive) continue;
        if (Math.hypot(snk.x - pw.x, snk.y - pw.y) < snk.radius + pw.r + 6) {
          if (pw.kind === "magnet") snk.magnetUntil = now + 7500;
          else snk.freeBoostUntil = now + 5500;
          if (snk.isPlayer) {
            playSfx("powerup");
            if (onKillFeed) onKillFeed("拾得「" + pw.label + "」" + (pw.kind === "magnet" ? "（7秒广域吸珠）" : "（5秒免费疾行）"));
          }
          taken = true;
          break;
        }
      }
      if (taken) world.powerups.splice(pi, 1);
    }
    if (world.powerups.length < 4 && Math.random() < dt * 0.25) spawnPowerup(world.powerups);

    // 6. 粒子更新
    for (var ti = world.particles.length - 1; ti >= 0; ti--) {
      var ptc = world.particles[ti];
      ptc.x += ptc.vx * dt;
      ptc.y += ptc.vy * dt;
      ptc.vx *= 0.94; ptc.vy *= 0.94;
      ptc.life -= dt;
      if (ptc.life <= 0) world.particles.splice(ti, 1);
    }

    // 7. 相机平滑追踪 & 玩家排名统计
    if (p.alive) {
      var targetZoom = Math.max(0.72, Math.min(1.04, 1.05 - (p.radius - 12) * 0.022));
      world.camera.x += (p.x - world.camera.x) * Math.min(1, dt * 8.5);
      world.camera.y += (p.y - world.camera.y) * Math.min(1, dt * 8.5);
      world.camera.zoom += (targetZoom - world.camera.zoom) * Math.min(1, dt * 3);
      if (Math.floor(p.mass) > world.peakLength) world.peakLength = Math.floor(p.mass);
    }
  }

  // ==================== 6. 60fps Canvas 渲染器（含雷达小地图） ====================
  function renderArenaCanvas(ctx, w, h, world, joystickState) {
    var now = Date.now();
    var cam = world.camera;

    // 宣纸微暖底色
    ctx.fillStyle = "#F4EEE3";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // 竞技场内圆温润铺底
    ctx.beginPath();
    ctx.arc(WORLD_CENTER, WORLD_CENTER, WORLD_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = "#FAF6EE";
    ctx.fill();

    // 宣纸经纬微格（只绘制视口内）
    var halfW = (w / 2) / cam.zoom + 90;
    var halfH = (h / 2) / cam.zoom + 90;
    var minX = Math.max(WORLD_CENTER - WORLD_RADIUS, Math.floor((cam.x - halfW) / 72) * 72);
    var maxX = Math.min(WORLD_CENTER + WORLD_RADIUS, Math.ceil((cam.x + halfW) / 72) * 72);
    var minY = Math.max(WORLD_CENTER - WORLD_RADIUS, Math.floor((cam.y - halfH) / 72) * 72);
    var maxY = Math.min(WORLD_CENTER + WORLD_RADIUS, Math.ceil((cam.y + halfH) / 72) * 72);

    ctx.save();
    ctx.beginPath();
    ctx.arc(WORLD_CENTER, WORLD_CENTER, WORLD_RADIUS, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(182, 166, 146, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = minX; gx <= maxX; gx += 72) {
      ctx.moveTo(gx, minY); ctx.lineTo(gx, maxY);
    }
    for (var gy = minY; gy <= maxY; gy += 72) {
      ctx.moveTo(minX, gy); ctx.lineTo(maxX, gy);
    }
    ctx.stroke();
    ctx.restore();

    // 青玉结界外环
    ctx.beginPath();
    ctx.arc(WORLD_CENTER, WORLD_CENTER, WORLD_RADIUS, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(186, 94, 72, 0.58)";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(WORLD_CENTER, WORLD_CENTER, WORLD_RADIUS - 12, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(94, 154, 132, 0.36)";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 灵珠渲染（视口裁剪）
    for (var oi = 0; oi < world.orbs.length; oi++) {
      var orb = world.orbs[oi];
      if (Math.abs(orb.x - cam.x) > halfW || Math.abs(orb.y - cam.y) > halfH) continue;
      var rr = orb.r + Math.sin(orb.pulse) * (orb.fromKill ? 1.4 : 0.6);
      if (orb.fromKill) {
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, rr * 1.9, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(244, 198, 128, 0.26)";
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, rr, 0, Math.PI * 2);
      ctx.fillStyle = orb.color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(orb.x - rr * 0.28, orb.y - rr * 0.28, rr * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fill();
    }

    // 道具渲染（磁吸令 / 疾风符）
    for (var pi = 0; pi < world.powerups.length; pi++) {
      var pw = world.powerups[pi];
      if (Math.abs(pw.x - cam.x) > halfW || Math.abs(pw.y - cam.y) > halfH) continue;
      var pr = pw.r + Math.sin(pw.pulse) * 2;
      ctx.beginPath();
      ctx.arc(pw.x, pw.y, pr + 6, 0, Math.PI * 2);
      ctx.fillStyle = pw.kind === "magnet" ? "rgba(196, 108, 86, 0.18)" : "rgba(94, 154, 132, 0.2)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pw.x, pw.y, pr, 0, Math.PI * 2);
      ctx.fillStyle = pw.kind === "magnet" ? "#C4563E" : "#4E8A74";
      ctx.fill();
      ctx.strokeStyle = "#FFF8EE";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#FFF9F0";
      ctx.font = "bold 11px 'Noto Serif SC', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pw.kind === "magnet" ? "吸" : "风", pw.x, pw.y + 0.5);
    }

    // 粒子渲染
    for (var ti = 0; ti < world.particles.length; ti++) {
      var pt = world.particles[ti];
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fillStyle = pt.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 蛇群渲染（玩家最后渲染在最上层）
    var renderOrder = world.snakes.slice().sort(function (a, b) {
      return (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0);
    });

    for (var si = 0; si < renderOrder.length; si++) {
      var s = renderOrder[si];
      if (!s.alive || !s.segments.length) continue;
      var rad = s.radius || 13;
      var cols = s.skin.colors;
      var isBoost = s.boosting && (now < s.freeBoostUntil || s.mass > 30);

      // 磁吸光圈提示
      if (now < s.magnetUntil) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad + 36 + Math.sin(now / 120) * 4, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(196, 86, 62, 0.28)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 从尾到头绘制果冻珠蛇身
      for (var j = s.segments.length - 1; j >= 1; j--) {
        var seg = s.segments[j];
        if (Math.abs(seg.x - cam.x) > halfW || Math.abs(seg.y - cam.y) > halfH) continue;
        var taper = j > s.segments.length - 5 ? (0.68 + 0.08 * (s.segments.length - j)) : 1;
        var sr = rad * taper;
        if (isBoost && j % 2 === 0) {
          ctx.beginPath();
          ctx.arc(seg.x, seg.y, sr + 3.5, 0, Math.PI * 2);
          ctx.fillStyle = s.skin.glow;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(seg.x, seg.y, sr, 0, Math.PI * 2);
        ctx.fillStyle = cols[j % cols.length];
        ctx.fill();
        ctx.strokeStyle = "rgba(255,252,246,0.55)";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // 果冻高光点
        ctx.beginPath();
        ctx.arc(seg.x - sr * 0.28, seg.y - sr * 0.28, sr * 0.26, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.48)";
        ctx.fill();
      }

      // 蛇头（圆形名士/自定义头像 + 鎏金框）
      var hr = rad * 1.18;
      if (isBoost) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, hr + 5, 0, Math.PI * 2);
        ctx.fillStyle = s.skin.glow;
        ctx.fill();
      }
      var avCvs = getCircularAvatarCanvas(s.id, s.avatarSrc, s.name, s.avatarColor);
      ctx.drawImage(avCvs, s.x - hr, s.y - hr, hr * 2, hr * 2);
      ctx.beginPath();
      ctx.arc(s.x, s.y, hr, 0, Math.PI * 2);
      ctx.strokeStyle = s.isPlayer ? "#FFF8EB" : "rgba(255,250,240,0.88)";
      ctx.lineWidth = s.isPlayer ? 3 : 2;
      ctx.stroke();

      // 名称标签
      ctx.fillStyle = s.isPlayer ? "#5A3624" : "rgba(74, 58, 46, 0.85)";
      ctx.font = (s.isPlayer ? "bold 12px" : "600 11px") + " 'Noto Serif SC', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(s.name + " · " + Math.floor(s.mass), s.x, s.y - hr - 5);
    }

    ctx.restore();

    // 左下角雷达小地图（82x82 磨砂圆盘）
    var mapR = 40;
    var mapCx = 16 + mapR;
    var mapCy = h - 22 - mapR;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mapCx, mapCy, mapR, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(44, 48, 42, 0.56)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 250, 240, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (var mi = 0; mi < world.snakes.length; mi++) {
      var ms = world.snakes[mi];
      if (!ms.alive) continue;
      var mx = mapCx + ((ms.x - WORLD_CENTER) / WORLD_RADIUS) * (mapR - 5);
      var my = mapCy + ((ms.y - WORLD_CENTER) / WORLD_RADIUS) * (mapR - 5);
      ctx.beginPath();
      ctx.arc(mx, my, ms.isPlayer ? 3.6 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = ms.isPlayer ? "#FFE082" : "rgba(255,255,255,0.72)";
      ctx.fill();
    }
    ctx.restore();

    // 浮动虚拟摇杆绘制
    if (joystickState && joystickState.active) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(joystickState.ox, joystickState.oy, 44, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(92, 71, 56, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "rgba(92, 71, 56, 0.36)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(joystickState.kx, joystickState.ky, 19, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(196, 86, 62, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 250, 242, 0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // ==================== 7. React 主组件 SnakeArenaPage（han-minigame-mobile-hud 规范） ====================
  function SnakeArenaPage(props) {
    var R = global.React;
    var onBack = props && props.onBack;
    var useState = R.useState;
    var useEffect = R.useEffect;
    var useRef = R.useRef;
    var useCallback = R.useCallback;

    var skinState = useState(function () {
      try {
        var saved = global.localStorage && global.localStorage.getItem(SKIN_STORAGE_KEY);
        if (saved && SKINS.some(function (s) { return s.id === saved; })) return saved;
      } catch (_) { }
      return SKINS[0].id;
    });
    var skinId = skinState[0], setSkinId = skinState[1];

    var headAvatarState = useState("");
    var headAvatar = headAvatarState[0], setHeadAvatar = headAvatarState[1];

    var charsState = useState([]);
    var availableChars = charsState[0], setAvailableChars = charsState[1];

    var selCharState = useState(null);
    var selectedChar = selCharState[0], setSelectedChar = selCharState[1];

    var modeState = useState("manual"); // "manual" | "auto"
    var playMode = modeState[0], setPlayMode = modeState[1];

    var hudState = useState({ length: 36, kills: 0, rank: 1, total: 9, board: [], magnetSec: 0, swiftSec: 0 });
    var hud = hudState[0], setHud = hudState[1];

    var feedState = useState("");
    var killFeed = feedState[0], setKillFeed = feedState[1];

    var overState = useState(null); // null | { length, peakLength, kills, bestRank, killerName, coins }
    var gameOverInfo = overState[0], setGameOverInfo = overState[1];

    var modalState = useState(null); // null | "skin" | "char" | "chat"
    var activeModal = modalState[0], setActiveModal = modalState[1];

    var chatMsgsState = useState([]);
    var chatMsgs = chatMsgsState[0], setChatMsgs = chatMsgsState[1];

    var chatInputState = useState("");
    var chatInput = chatInputState[0], setChatInput = chatInputState[1];

    var aiReplyingState = useState(false);
    var aiReplying = aiReplyingState[0], setAiReplying = aiReplyingState[1];

    var canvasRef = useRef(null);
    var worldRef = useRef(null);
    var inputRef = useRef({
      hasAngle: false,
      targetAngle: -Math.PI / 4,
      boosting: false,
      autoMode: false,
      stickPointerId: null,
      boostPointerId: null,
      joystick: { active: false, ox: 0, oy: 0, kx: 0, ky: 0 }
    });
    var settledRoundRef = useRef("");
    var feedTimerRef = useRef(null);
    var fileInputRef = useRef(null);
    var chatScrollRef = useRef(null);

    var pushKillFeed = useCallback(function (msg) {
      setKillFeed(msg);
      if (feedTimerRef.current) clearTimeout(feedTimerRef.current);
      feedTimerRef.current = setTimeout(function () { setKillFeed(""); }, 2400);
    }, []);

    var settleCoinsOnce = useCallback(function (world) {
      if (!world || settledRoundRef.current === world.roundId) return 0;
      settledRoundRef.current = world.roundId;
      var finalLen = Math.max(Math.floor(world.player.mass), world.peakLength);
      var kills = world.player.kills || 0;
      var bestRank = world.bestRank || 9;
      if (finalLen < 45 && kills === 0) return 0;
      var coins = Math.min(80, Math.max(1, Math.floor((finalLen - 30) / 18) + kills * 4 + (bestRank === 1 ? 8 : bestRank <= 3 ? 4 : 0)));
      try {
        var rawCoins = global.localStorage.getItem("farm_coins");
        var cur = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
        global.localStorage.setItem("farm_coins", String(cur + coins));
        if (typeof global.addTransactionRecord === "function") {
          global.addTransactionRecord(
            "income",
            coins,
            "东汉尼拔 · 饕餮赏金（身长" + finalLen + " / 截杀" + kills + "名 / 第" + bestRank + "名）"
          );
        } else {
          global.dispatchEvent && global.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
        global.dispatchEvent && global.dispatchEvent(new Event("storage"));
      } catch (_) { }
      return coins;
    }, []);

    var startNewRound = useCallback(function (charsList, customHead, curSkinId, curMode, curChar) {
      var skinObj = SKINS.find(function (s) { return s.id === curSkinId; }) || SKINS[0];
      var isAuto = curMode === "auto" && curChar;
      var pName = isAuto ? curChar.name : "我";
      var pAvatar = isAuto ? (curChar.avatar || customHead) : customHead;
      var w = createArenaWorld({
        name: pName,
        avatarSrc: pAvatar,
        avatarColor: isAuto ? curChar.avatarColor : skinObj.accent,
        skin: skinObj
      }, charsList || []);
      worldRef.current = w;
      settledRoundRef.current = "";
      inputRef.current.boosting = false;
      inputRef.current.stickPointerId = null;
      inputRef.current.boostPointerId = null;
      inputRef.current.joystick.active = false;
      setGameOverInfo(null);
      setHud({ length: 36, kills: 0, rank: 1, total: w.snakes.length, board: [], magnetSec: 0, swiftSec: 0 });
    }, []);

    // 初始化加载名士列表 & 自定义头像
    useEffect(function () {
      var alive = true;
      Promise.all([loadSingleCharacters(), AvatarDB.getHead()]).then(function (arr) {
        if (!alive) return;
        var chars = arr[0] || [];
        var hAv = arr[1] || "";
        setAvailableChars(chars);
        setHeadAvatar(hAv);
        var first = chars[0] || null;
        setSelectedChar(first);
        startNewRound(chars, hAv, skinId, "manual", first);
      });
      return function () { alive = false; };
    }, []);

    // 同步 autoMode、皮肤、蛇头头像到当前世界
    useEffect(function () {
      inputRef.current.autoMode = playMode === "auto";
      var w = worldRef.current;
      if (w && w.player) {
        var skinObj = SKINS.find(function (s) { return s.id === skinId; }) || SKINS[0];
        w.player.skin = skinObj;
        if (playMode === "auto" && selectedChar) {
          w.player.name = selectedChar.name;
          w.player.avatarSrc = selectedChar.avatar || headAvatar;
          w.player.avatarColor = selectedChar.avatarColor || skinObj.accent;
        } else {
          w.player.name = "我";
          w.player.avatarSrc = headAvatar;
          w.player.avatarColor = skinObj.accent;
        }
      }
    }, [playMode, skinId, headAvatar, selectedChar]);

    // 加载当前名士的局内小窗记录
    useEffect(function () {
      if (!selectedChar) { setChatMsgs([]); return; }
      ChatDB.getMessages(selectedChar.idStr).then(function (list) {
        setChatMsgs(list || []);
      });
    }, [selectedChar]);

    // 键盘空格加速 + 方向键支持
    useEffect(function () {
      var onKeyDown = function (e) {
        if (activeModal) return;
        if (e.code === "Space") { inputRef.current.boosting = true; e.preventDefault(); }
      };
      var onKeyUp = function (e) {
        if (e.code === "Space") inputRef.current.boosting = false;
      };
      var onBlur = function () {
        inputRef.current.boosting = false;
        inputRef.current.stickPointerId = null;
        inputRef.current.boostPointerId = null;
        inputRef.current.joystick.active = false;
      };
      global.addEventListener("keydown", onKeyDown);
      global.addEventListener("keyup", onKeyUp);
      global.addEventListener("blur", onBlur);
      return function () {
        global.removeEventListener("keydown", onKeyDown);
        global.removeEventListener("keyup", onKeyUp);
        global.removeEventListener("blur", onBlur);
      };
    }, [activeModal]);

    // 60fps 主循环
    useEffect(function () {
      var rafId = 0;
      var lastTs = performance.now();
      var hudAccum = 0;

      function loop(nowTs) {
        var dt = Math.min(0.05, Math.max(0.004, (nowTs - lastTs) / 1000));
        lastTs = nowTs;
        var cvs = canvasRef.current;
        var wObj = worldRef.current;

        if (cvs && wObj) {
          var rect = cvs.getBoundingClientRect();
          var dpr = Math.min(global.devicePixelRatio || 1, 2);
          var cw = Math.max(300, Math.round(rect.width));
          var ch = Math.max(300, Math.round(rect.height));
          if (cvs.width !== Math.round(cw * dpr) || cvs.height !== Math.round(ch * dpr)) {
            cvs.width = Math.round(cw * dpr);
            cvs.height = Math.round(ch * dpr);
          }

          if (!wObj.gameOver && !activeModal) {
            stepArenaWorld(wObj, dt, inputRef.current, pushKillFeed);
            if (wObj.gameOver) {
              var coins = settleCoinsOnce(wObj);
              setGameOverInfo({
                length: Math.floor(wObj.player.mass),
                peakLength: wObj.peakLength,
                kills: wObj.player.kills || 0,
                bestRank: wObj.bestRank,
                killerName: wObj.killerName || "对手",
                coins: coins
              });
            }
          }

          var ctx = cvs.getContext("2d");
          ctx.save();
          ctx.scale(dpr, dpr);
          renderArenaCanvas(ctx, cw, ch, wObj, inputRef.current.joystick);
          ctx.restore();

          hudAccum += dt;
          if (hudAccum >= 0.16) {
            hudAccum = 0;
            var sorted = wObj.snakes.filter(function (s) { return s.alive; }).sort(function (a, b) { return b.mass - a.mass; });
            var myRank = sorted.findIndex(function (s) { return s.isPlayer; }) + 1;
            if (myRank > 0 && myRank < wObj.bestRank) wObj.bestRank = myRank;
            var tNow = Date.now();
            setHud({
              length: Math.floor(wObj.player.mass),
              kills: wObj.player.kills || 0,
              rank: myRank || sorted.length + 1,
              total: wObj.snakes.length,
              board: sorted.slice(0, 5).map(function (s, idx) {
                return { rank: idx + 1, name: s.name, mass: Math.floor(s.mass), isPlayer: s.isPlayer };
              }),
              magnetSec: Math.max(0, Math.ceil((wObj.player.magnetUntil - tNow) / 1000)),
              swiftSec: Math.max(0, Math.ceil((wObj.player.freeBoostUntil - tNow) / 1000))
            });
          }
        }
        rafId = requestAnimationFrame(loop);
      }

      rafId = requestAnimationFrame(loop);
      return function () { cancelAnimationFrame(rafId); };
    }, [activeModal, pushKillFeed, settleCoinsOnce]);

    // 画布摇杆与鼠标转向
    var handleCanvasPointerDown = function (e) {
      if (activeModal || gameOverInfo) return;
      var cvs = canvasRef.current;
      if (!cvs) return;
      var rect = cvs.getBoundingClientRect();
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;
      if (e.pointerType === "mouse") {
        inputRef.current.boosting = true;
        inputRef.current.hasAngle = true;
        inputRef.current.targetAngle = Math.atan2(y - rect.height / 2, x - rect.width / 2);
        return;
      }
      if (inputRef.current.stickPointerId === null) {
        inputRef.current.stickPointerId = e.pointerId;
        inputRef.current.joystick = { active: true, ox: x, oy: y, kx: x, ky: y };
        try { cvs.setPointerCapture(e.pointerId); } catch (_) { }
      }
    };

    var handleCanvasPointerMove = function (e) {
      if (activeModal || gameOverInfo) return;
      var cvs = canvasRef.current;
      if (!cvs) return;
      var rect = cvs.getBoundingClientRect();
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;

      if (e.pointerType === "mouse") {
        inputRef.current.hasAngle = true;
        inputRef.current.targetAngle = Math.atan2(y - rect.height / 2, x - rect.width / 2);
        return;
      }
      if (inputRef.current.stickPointerId === e.pointerId && inputRef.current.joystick.active) {
        var j = inputRef.current.joystick;
        var dx = x - j.ox;
        var dy = y - j.oy;
        var dist = Math.hypot(dx, dy);
        if (dist > 6) {
          inputRef.current.hasAngle = true;
          inputRef.current.targetAngle = Math.atan2(dy, dx);
        }
        var maxR = 42;
        var cl = Math.min(dist, maxR);
        j.kx = j.ox + (dist > 0 ? (dx / dist) * cl : 0);
        j.ky = j.oy + (dist > 0 ? (dy / dist) * cl : 0);
      }
    };

    var handleCanvasPointerUp = function (e) {
      if (e.pointerType === "mouse") {
        inputRef.current.boosting = false;
        return;
      }
      if (inputRef.current.stickPointerId === e.pointerId) {
        inputRef.current.stickPointerId = null;
        inputRef.current.joystick.active = false;
      }
    };

    // 头像上传处理
    var handleAvatarFile = function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = async function () {
          var cvs = document.createElement("canvas");
          cvs.width = 160; cvs.height = 160;
          var ctx = cvs.getContext("2d");
          var side = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 160, 160);
          var url = cvs.toDataURL("image/png");
          await AvatarDB.setHead(url);
          setHeadAvatar(url);
          pushKillFeed("蛇头专属头像已更新");
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    };

    // 局内小窗发送对话
    var handleSendChat = async function (textOverride) {
      var txt = String(textOverride != null ? textOverride : chatInput).trim();
      if (!txt || aiReplying || !selectedChar) return;
      setChatInput("");
      var userMsg = { id: "u_" + Date.now(), role: "user", content: txt, time: Date.now() };
      await ChatDB.saveMessage(selectedChar.idStr, userMsg);
      var updated = chatMsgs.concat([userMsg]);
      setChatMsgs(updated);
      setAiReplying(true);

      var w = worldRef.current;
      var pLen = w ? Math.floor(w.player.mass) : 36;
      var pKills = w ? (w.player.kills || 0) : 0;
      var pBest = w ? w.bestRank : 1;
      var killerNote = (w && w.gameOver && w.killerName) ? ("本局刚被【" + w.killerName + "】截杀。") : "目前仍在竞技场激战中。";
      var p = selectedChar.profile || {};
      var sysPrompt =
        "你现在完全扮演角色【" + selectedChar.name + "】，正在与用户一起玩「东汉尼拔 · 贪吃蛇大作战」。\n" +
        (p.personality ? ("性格特点：" + p.personality + "\n") : "") +
        (p.style ? ("语言风格：" + p.style + "\n") : "") +
        "【实时战况】模式：" + (playMode === "auto" ? ("你亲自上阵代打操控灵蛇，用户在场边观战") : "用户亲自操控灵蛇，你在场边助威复盘") +
        "；当前身长 " + pLen + "，截杀对手 " + pKills + " 名，最高排名第 " + pBest + " 名。" + killerNote + "\n" +
        "请用 1~3 句自然活人感口语回复用户，绝不跳出角色。";

      var historyMsgs = [{ role: "system", content: sysPrompt }].concat(
        updated.slice(-8).map(function (m) { return { role: m.role === "user" ? "user" : "assistant", content: m.content }; })
      );

      if (typeof global.sendToLLM !== "function") {
        setAiReplying(false);
        return;
      }
      global.sendToLLM(
        historyMsgs,
        null,
        async function (reply) {
          var aiMsg = { id: "a_" + Date.now(), role: "assistant", content: String(reply || "这一波走位甚妙！").trim(), time: Date.now() };
          await ChatDB.saveMessage(selectedChar.idStr, aiMsg);
          setChatMsgs(function (prev) { return prev.concat([aiMsg]); });
          setAiReplying(false);
        },
        function () {
          setAiReplying(false);
        }
      );
    };

    var darkPill = {
      background: "rgba(44, 48, 42, 0.74)",
      backdropFilter: "blur(6px)",
      WebkitBackdropFilter: "blur(6px)",
      color: "#FAF6EE",
      border: "1px solid rgba(255,255,255,0.2)",
      borderRadius: 999,
      padding: "5px 10px",
      fontSize: "12px",
      fontWeight: 600,
      display: "inline-flex",
      alignItems: "center",
      gap: "5px",
      cursor: "pointer",
      whiteSpace: "nowrap",
      flexShrink: 0
    };

    var lightPill = {
      background: "rgba(255, 252, 246, 0.92)",
      backdropFilter: "blur(6px)",
      WebkitBackdropFilter: "blur(6px)",
      color: "#5C4738",
      border: "1px solid #D4B88A",
      borderRadius: 999,
      padding: "5px 10px",
      fontSize: "12px",
      fontWeight: 600,
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      cursor: "pointer",
      whiteSpace: "nowrap",
      flexShrink: 0
    };

    return R.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99950,
          background: "#F4EEE3",
          overflow: "hidden",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif",
          touchAction: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          overscrollBehavior: "none"
        }
      },
      R.createElement("input", {
        ref: fileInputRef,
        type: "file",
        accept: "image/*",
        onChange: handleAvatarFile,
        style: { display: "none" }
      }),

      // 60fps 全屏大作战画布
      R.createElement("canvas", {
        ref: canvasRef,
        onPointerDown: handleCanvasPointerDown,
        onPointerMove: handleCanvasPointerMove,
        onPointerUp: handleCanvasPointerUp,
        onPointerCancel: handleCanvasPointerUp,
        style: { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", touchAction: "none" }
      }),

      // 唯一顶部纵向流式 HUD（严格遵循 han-minigame-mobile-hud，永不重叠）
      R.createElement(
        "div",
        {
          style: {
            position: "absolute",
            top: "max(10px, env(safe-area-inset-top))",
            left: 10,
            right: 10,
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            pointerEvents: "none",
            zIndex: 100
          }
        },
        // Row 1：左 [退出 + 自玩|TA玩] | 右 [长度 · 击杀]
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px" } },
            R.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); if (typeof onBack === "function") onBack(); },
              style: darkPill
            }, svgIcon(R, "back", 14, "#FAF6EE"), "退出"),
            R.createElement("button", {
              type: "button",
              onClick: function (e) {
                e.stopPropagation();
                var next = playMode === "manual" ? "auto" : "manual";
                setPlayMode(next);
                pushKillFeed(next === "auto" ? ("已由「" + (selectedChar ? selectedChar.name : "名士") + "」接管大作战") : "已切换为自己操控");
              },
              style: Object.assign({}, lightPill, {
                background: playMode === "auto" ? "rgba(196, 99, 62, 0.92)" : "#4F5D50",
                color: "#FFF9F0",
                border: "none"
              })
            }, playMode === "auto" ? "TA玩" : "自玩")
          ),
          R.createElement(
            "div",
            { style: Object.assign({}, darkPill, { background: "rgba(196, 99, 62, 0.9)", border: "1px solid rgba(255,229,143,0.45)", cursor: "default" }) },
            svgIcon(R, "crown", 13, "#FFE58F"),
            "长 " + hud.length + " · 斩 " + hud.kills
          )
        ),

        // Row 2：左 [名士名牌] | 右 [外观 · 小窗 · 重开]
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          R.createElement("button", {
            type: "button",
            onClick: function (e) { e.stopPropagation(); setActiveModal("char"); },
            style: lightPill
          }, svgIcon(R, "user", 13, "#5C4738"), selectedChar ? selectedChar.name : "选名士"),
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            R.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setActiveModal("skin"); },
              style: lightPill
            }, svgIcon(R, "skin", 13, "#5C4738"), "外观"),
            R.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setActiveModal("chat"); },
              style: lightPill
            }, svgIcon(R, "chat", 13, "#5C4738"), "小窗" + (chatMsgs.length ? ("(" + chatMsgs.length + ")") : "")),
            R.createElement("button", {
              type: "button",
              onClick: function (e) {
                e.stopPropagation();
                startNewRound(availableChars, headAvatar, skinId, playMode, selectedChar);
              },
              style: darkPill,
              title: "重新开局"
            }, svgIcon(R, "refresh", 13, "#FAF6EE"))
          )
        ),

        // Row 3（纯状态行，不拦截触控）：左 [道具计时] | 右 [实时前 5 榜]
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px", pointerEvents: "none" } },
          R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "4px" } },
            hud.magnetSec > 0 ? R.createElement("div", { style: Object.assign({}, darkPill, { fontSize: "11px", padding: "3px 8px", background: "rgba(196,86,62,0.85)" }) }, "磁吸令 " + hud.magnetSec + "s") : null,
            hud.swiftSec > 0 ? R.createElement("div", { style: Object.assign({}, darkPill, { fontSize: "11px", padding: "3px 8px", background: "rgba(78,138,116,0.85)" }) }, "疾风符 " + hud.swiftSec + "s") : null
          ),
          hud.board.length > 0
            ? R.createElement(
              "div",
              {
                style: {
                  background: "rgba(44, 48, 42, 0.56)",
                  backdropFilter: "blur(6px)",
                  borderRadius: "12px",
                  padding: "6px 9px",
                  minWidth: "112px",
                  color: "#FAF6EE",
                  fontSize: "11px",
                  lineHeight: 1.55,
                  border: "1px solid rgba(255,255,255,0.16)"
                }
              },
              hud.board.map(function (b) {
                return R.createElement(
                  "div",
                  { key: b.rank + b.name, style: { display: "flex", justifyContent: "space-between", gap: "8px", fontWeight: b.isPlayer ? 700 : 400, color: b.isPlayer ? "#FFE58F" : "#FAF6EE" } },
                  R.createElement("span", { style: { maxWidth: "74px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, b.rank + ". " + b.name),
                  R.createElement("span", null, b.mass)
                );
              })
            )
            : null
        )
      ),

      // 击杀/道具轻播报
      killFeed
        ? R.createElement(
          "div",
          {
            style: {
              position: "absolute",
              left: "50%",
              top: "max(118px, calc(env(safe-area-inset-top) + 108px))",
              transform: "translateX(-50%)",
              zIndex: 110,
              background: "rgba(44, 48, 42, 0.84)",
              color: "#FFE58F",
              padding: "6px 14px",
              borderRadius: 999,
              fontSize: "12px",
              fontWeight: 600,
              whiteSpace: "nowrap",
              pointerEvents: "none",
              boxShadow: "0 4px 16px rgba(0,0,0,0.2)"
            }
          },
          killFeed
        )
        : null,

      // 右下角独立多点触控「疾行加速」键
      !gameOverInfo && !activeModal
        ? R.createElement(
          "button",
          {
            type: "button",
            onPointerDown: function (e) {
              e.stopPropagation();
              inputRef.current.boostPointerId = e.pointerId;
              inputRef.current.boosting = true;
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { }
            },
            onPointerUp: function (e) {
              e.stopPropagation();
              if (inputRef.current.boostPointerId === e.pointerId) {
                inputRef.current.boostPointerId = null;
                inputRef.current.boosting = false;
              }
            },
            onPointerCancel: function (e) {
              e.stopPropagation();
              inputRef.current.boostPointerId = null;
              inputRef.current.boosting = false;
            },
            style: {
              position: "absolute",
              right: 18,
              bottom: "max(24px, env(safe-area-inset-bottom))",
              width: 68,
              height: 68,
              borderRadius: "50%",
              background: "linear-gradient(135deg, rgba(216,110,86,0.92), rgba(180,76,54,0.94))",
              border: "2.5px solid rgba(255,244,225,0.88)",
              boxShadow: "0 6px 18px rgba(180,76,54,0.38)",
              color: "#FFF9F0",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "2px",
              fontSize: "11px",
              fontWeight: 700,
              zIndex: 95,
              cursor: "pointer",
              touchAction: "none"
            }
          },
          svgIcon(R, "bolt", 20, "#FFE58F"),
          "疾行"
        )
        : null,

      // 结算弹窗
      gameOverInfo
        ? R.createElement(
          "div",
          {
            style: {
              position: "absolute", inset: 0, zIndex: 140,
              background: "rgba(32, 26, 20, 0.56)", backdropFilter: "blur(6px)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 18
            }
          },
          R.createElement(
            "div",
            {
              style: {
                width: "100%", maxWidth: 320, borderRadius: 20,
                background: "linear-gradient(180deg, #FCF8F0 0%, #F4EBDC 100%)",
                border: "1.5px solid #D8C2A2", padding: "20px 18px", textAlign: "center",
                boxShadow: "0 16px 40px rgba(32,20,10,0.32)", color: "#4A382A"
              }
            },
            R.createElement("div", { style: { fontSize: "17px", fontWeight: 700, marginBottom: 4 } }, "本局落幕"),
            R.createElement("div", { style: { fontSize: "12px", color: "#87705D", marginBottom: 14 } }, "败于「" + gameOverInfo.killerName + "」"),
            R.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 } },
              R.createElement("div", { style: { background: "#FFFDF9", borderRadius: 12, padding: "8px 4px", border: "1px solid #E6D8C4" } },
                R.createElement("div", { style: { fontSize: "16px", fontWeight: 700, color: "#C4563E" } }, gameOverInfo.peakLength),
                R.createElement("div", { style: { fontSize: "10.5px", color: "#8B7562" } }, "巅峰身长")
              ),
              R.createElement("div", { style: { background: "#FFFDF9", borderRadius: 12, padding: "8px 4px", border: "1px solid #E6D8C4" } },
                R.createElement("div", { style: { fontSize: "16px", fontWeight: 700, color: "#4F7D6A" } }, gameOverInfo.kills),
                R.createElement("div", { style: { fontSize: "10.5px", color: "#8B7562" } }, "截杀名士")
              ),
              R.createElement("div", { style: { background: "#FFFDF9", borderRadius: 12, padding: "8px 4px", border: "1px solid #E6D8C4" } },
                R.createElement("div", { style: { fontSize: "16px", fontWeight: 700, color: "#B87C2E" } }, "第" + gameOverInfo.bestRank),
                R.createElement("div", { style: { fontSize: "10.5px", color: "#8B7562" } }, "最高排名")
              )
            ),
            gameOverInfo.coins > 0
              ? R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 700, color: "#A85E2B", marginBottom: 14, display: "inline-flex", alignItems: "center", gap: 5 } }, svgIcon(R, "coin", 15, "#C48A34"), "饕餮赏金 +" + gameOverInfo.coins + " 铢已入金库")
              : R.createElement("div", { style: { fontSize: "11.5px", color: "#8C7866", marginBottom: 14 } }, "身长满 45 或完成截杀即可领金库赏金"),
            R.createElement(
              "div",
              { style: { display: "flex", gap: 8 } },
              R.createElement("button", {
                type: "button",
                onClick: function () { setActiveModal("chat"); },
                style: Object.assign({}, lightPill, { flex: 1, justifyContent: "center", padding: "9px 10px" })
              }, "小窗复盘"),
              R.createElement("button", {
                type: "button",
                onClick: function () { startNewRound(availableChars, headAvatar, skinId, playMode, selectedChar); },
                style: Object.assign({}, darkPill, { flex: 1.3, justifyContent: "center", padding: "9px 10px", background: "#C4563E" })
              }, "再来一局")
            )
          )
        )
        : null,

      // 外观 & 头像抽屉
      activeModal === "skin"
        ? R.createElement(
          "div",
          {
            onClick: function () { setActiveModal(null); },
            style: { position: "absolute", inset: 0, zIndex: 150, background: "rgba(32,24,18,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 12 }
          },
          R.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: { width: "100%", maxWidth: 400, borderRadius: 20, background: "#FCF8F0", padding: "16px", border: "1px solid #D8C2A2" }
            },
            R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 } },
              R.createElement("strong", { style: { fontSize: "14px", color: "#4A382A" } }, "灵蛇珠串外观与蛇头"),
              R.createElement("button", { type: "button", onClick: function () { setActiveModal(null); }, style: { background: "none", border: "none", cursor: "pointer", color: "#6E5A49" } }, svgIcon(R, "close", 16))
            ),
            R.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, marginBottom: 14 } },
              SKINS.map(function (sk) {
                var act = sk.id === skinId;
                return R.createElement("button", {
                  key: sk.id, type: "button",
                  onClick: function () {
                    setSkinId(sk.id);
                    try { global.localStorage.setItem(SKIN_STORAGE_KEY, sk.id); } catch (_) { }
                  },
                  style: {
                    padding: "8px 4px", borderRadius: 12, cursor: "pointer",
                    border: act ? "2px solid " + sk.accent : "1px solid #E2D5C3",
                    background: act ? "#FFF9F0" : "#FFF",
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 4
                  }
                },
                  R.createElement("span", { style: { width: 24, height: 24, borderRadius: "50%", background: "linear-gradient(135deg," + sk.colors[0] + "," + sk.colors[2] + ")" } }),
                  R.createElement("span", { style: { fontSize: "10px", color: "#5C4738" } }, sk.name.slice(0, 2))
                );
              })
            ),
            R.createElement("div", { style: { display: "flex", gap: 8 } },
              R.createElement("button", {
                type: "button",
                onClick: function () { if (fileInputRef.current) fileInputRef.current.click(); },
                style: Object.assign({}, lightPill, { flex: 1, justifyContent: "center", padding: "8px 10px" })
              }, svgIcon(R, "camera", 14, "#5C4738"), "上传自定义蛇头"),
              headAvatar
                ? R.createElement("button", {
                  type: "button",
                  onClick: async function () { await AvatarDB.setHead(""); setHeadAvatar(""); },
                  style: Object.assign({}, lightPill, { padding: "8px 12px", color: "#A64B3E" })
                }, "清除头像")
                : null
            )
          )
        )
        : null,

      // 选择代打/观战名士抽屉
      activeModal === "char"
        ? R.createElement(
          "div",
          {
            onClick: function () { setActiveModal(null); },
            style: { position: "absolute", inset: 0, zIndex: 150, background: "rgba(32,24,18,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 12 }
          },
          R.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: { width: "100%", maxWidth: 400, maxHeight: "68vh", overflowY: "auto", borderRadius: 20, background: "#FCF8F0", padding: "16px", border: "1px solid #D8C2A2" }
            },
            R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 } },
              R.createElement("strong", { style: { fontSize: "14px", color: "#4A382A" } }, "选择代打与复盘名士"),
              R.createElement("button", { type: "button", onClick: function () { setActiveModal(null); }, style: { background: "none", border: "none", cursor: "pointer", color: "#6E5A49" } }, svgIcon(R, "close", 16))
            ),
            availableChars.length === 0
              ? R.createElement("div", { style: { textAlign: "center", padding: "20px 0", fontSize: "12.5px", color: "#8C7866" } }, "暂未在传讯中配置单人名士")
              : R.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
                availableChars.map(function (c) {
                  var isSel = selectedChar && selectedChar.idStr === c.idStr;
                  return R.createElement("button", {
                    key: c.idStr, type: "button",
                    onClick: function () { setSelectedChar(c); setActiveModal(null); },
                    style: {
                      padding: "10px 6px", borderRadius: 14, cursor: "pointer",
                      border: isSel ? "2px solid #C4563E" : "1px solid #E2D5C3",
                      background: isSel ? "#FFF6EE" : "#FFF",
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 5
                    }
                  },
                    c.avatar
                      ? R.createElement("img", { src: c.avatar, alt: c.name, style: { width: 40, height: 40, borderRadius: "50%", objectFit: "cover" } })
                      : R.createElement("div", { style: { width: 40, height: 40, borderRadius: "50%", background: c.avatarColor, color: "#FFF", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 } }, c.name.slice(0, 1)),
                    R.createElement("span", { style: { fontSize: "12px", fontWeight: 600, color: "#4A382A" } }, c.name)
                  );
                })
              )
          )
        )
        : null,

      // 局内复盘小窗抽屉
      activeModal === "chat"
        ? R.createElement(
          "div",
          {
            onClick: function () { setActiveModal(null); },
            style: { position: "absolute", inset: 0, zIndex: 150, background: "rgba(32,24,18,0.48)", display: "flex", alignItems: "flex-end", justifyContent: "center", padding: 10 }
          },
          R.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: { width: "100%", maxWidth: 420, height: "72vh", maxHeight: 540, borderRadius: 20, background: "#FCF8F0", padding: "14px", border: "1px solid #D8C2A2", display: "flex", flexDirection: "column" }
            },
            R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 8, borderBottom: "1px solid #E5D7C3" } },
              R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#4A382A" } }, (selectedChar ? selectedChar.name : "名士") + " · 大作战局内小窗"),
              R.createElement("div", { style: { display: "flex", gap: 8, alignItems: "center" } },
                R.createElement("button", {
                  type: "button",
                  onClick: async function () { if (selectedChar) { await ChatDB.clearMessages(selectedChar.idStr); setChatMsgs([]); } },
                  style: { fontSize: "11px", color: "#8C7866", background: "rgba(0,0,0,0.05)", border: "none", borderRadius: 8, padding: "3px 8px", cursor: "pointer" }
                }, "清空"),
                R.createElement("button", { type: "button", onClick: function () { setActiveModal(null); }, style: { background: "none", border: "none", cursor: "pointer", color: "#6E5A49" } }, svgIcon(R, "close", 16))
              )
            ),
            R.createElement("div", { ref: chatScrollRef, style: { flex: 1, overflowY: "auto", padding: "10px 2px", display: "flex", flexDirection: "column", gap: 8 } },
              chatMsgs.length === 0
                ? R.createElement("div", { style: { textAlign: "center", padding: "28px 10px", fontSize: "12px", color: "#8C7866" } }, "和「" + (selectedChar ? selectedChar.name : "名士") + "」聊聊刚才的截杀走位吧")
                : chatMsgs.map(function (m) {
                  var isU = m.role === "user";
                  return R.createElement("div", { key: m.id, style: { display: "flex", justifyContent: isU ? "flex-end" : "flex-start" } },
                    R.createElement("div", {
                      style: {
                        maxWidth: "78%", padding: "8px 12px", borderRadius: 14, fontSize: "12.5px", lineHeight: 1.5,
                        background: isU ? "#C4563E" : "#FFF", color: isU ? "#FFF" : "#4A382A",
                        border: isU ? "none" : "1px solid #E5D7C3"
                      }
                    }, m.content)
                  );
                }),
              aiReplying ? R.createElement("div", { style: { fontSize: "11.5px", color: "#8C7866" } }, "正在思考回复...") : null
            ),
            R.createElement("div", { style: { display: "flex", gap: 6, marginBottom: 8, overflowX: "auto" } },
              ["刚才那波围杀太帅了！", "满地大灵珠抢到手软", "帮我看看怎么绕圈截杀"].map(function (q) {
                return R.createElement("button", {
                  key: q, type: "button",
                  onClick: function () { handleSendChat(q); },
                  style: Object.assign({}, lightPill, { fontSize: "11px", padding: "4px 9px" })
                }, q);
              })
            ),
            R.createElement("div", { style: { display: "flex", gap: 6 } },
              R.createElement("input", {
                value: chatInput,
                onChange: function (e) { setChatInput(e.target.value); },
                onKeyDown: function (e) { if (e.key === "Enter") handleSendChat(); },
                placeholder: "输入想和 TA 说的话...",
                style: { flex: 1, padding: "8px 12px", borderRadius: 999, border: "1px solid #D8C2A2", background: "#FFFDF9", fontSize: "12.5px", outline: "none" }
              }),
              R.createElement("button", {
                type: "button",
                onClick: function () { handleSendChat(); },
                disabled: aiReplying,
                style: Object.assign({}, darkPill, { background: "#C4563E", padding: "8px 14px" })
              }, "发送")
            )
          )
        )
        : null
    );
  }

  return {
    SnakeArenaPage: SnakeArenaPage,
    SKINS: SKINS,
    WORLD_SIZE: WORLD_SIZE,
    WORLD_RADIUS: WORLD_RADIUS
  };
});

