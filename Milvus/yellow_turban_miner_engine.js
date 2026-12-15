/**
 * Milvus/yellow_turban_miner_engine.js
 * 「修武扬文 · 黄巾矿工」独立模块化引擎
 *
 * 严格遵循：
 * - .agents/skills/han-minigame-mobile-hud/SKILL.md（单一纵向流式防遮挡 HUD + 全手绘极简矢量 SVG，0 Emoji）
 * - .agents/skills/han-avatar-delivery/SKILL.md（单人名士筛选 + Number/String 双键头像解析）
 * - goldscratch/ 水彩精灵图离屏自动裁剪 + 杂点剔除管线
 * - 双爪铰链机械钩 + 钟摆重力摆动 + 绳索张力 + 粒子震屏 + 传讯名士自玩/TA智能代打/局内AI小窗
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.YellowTurbanMinerEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var WORLD_W = 360;
  var WORLD_H = 540;
  var PIVOT_X = 180;
  var PIVOT_Y = 104;

  var SPRITE_URLS = {
    gold: "goldscratch/金子.png",
    diamond: "goldscratch/钻石.png",
    rock: "goldscratch/石头.png",
    bag: "goldscratch/未知.png",
    tnt: "goldscratch/TNT.png"
  };

  // 实测 goldscratch/ 1536x1024 透明底图的主体紧致裁剪框（已剔除四周留白与 TNT 左下角杂点，避免 file:// 下 getImageData 触发 SecurityError）
  var SPRITE_CROP_RECTS = {
    gold: { sx: 1210, sy: 70, sw: 290, sh: 230 },
    diamond: { sx: 650, sy: 74, sw: 240, sh: 206 },
    rock: { sx: 314, sy: 62, sw: 322, sh: 282 },
    bag: { sx: 918, sy: 26, sw: 266, sh: 282 },
    tnt: { sx: 58, sy: 34, sw: 268, sh: 280 }
  };

  var SAVED_CHAR_KEY = "yellow_turban_miner_char_id";
  var SAVED_AVATAR_KEY = "yellow_turban_miner_avatar";

  // ==================== 1. WebAudio 拟真音效 ====================
  function playMinerSound(type, pitch) {
    try {
      var p = pitch || 1;
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!global._ytMinerAudioCtx) global._ytMinerAudioCtx = new AudioCtx();
      var ctx = global._ytMinerAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;

      if (type === "shoot") {
        var o1 = ctx.createOscillator();
        var g1 = ctx.createGain();
        o1.type = "triangle";
        o1.frequency.setValueAtTime(520 * p, now);
        o1.frequency.exponentialRampToValueAtTime(190 * p, now + 0.09);
        g1.gain.setValueAtTime(0.18, now);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        o1.connect(g1);
        g1.connect(ctx.destination);
        o1.start(now);
        o1.stop(now + 0.1);
      } else if (type === "gold" || type === "diamond") {
        var freqs = type === "diamond" ? [1046, 1318, 1760] : [660, 880];
        freqs.forEach(function (f, idx) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(f * p, now + idx * 0.05);
          g.gain.setValueAtTime(0.16, now + idx * 0.05);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.18);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.05);
          o.stop(now + idx * 0.05 + 0.19);
        });
      } else if (type === "rock") {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = "sine";
        o2.frequency.setValueAtTime(210 * p, now);
        o2.frequency.exponentialRampToValueAtTime(75, now + 0.09);
        g2.gain.setValueAtTime(0.28, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        o2.connect(g2);
        g2.connect(ctx.destination);
        o2.start(now);
        o2.stop(now + 0.1);
      } else if (type === "bomb") {
        var o3 = ctx.createOscillator();
        var g3 = ctx.createGain();
        o3.type = "sawtooth";
        o3.frequency.setValueAtTime(190, now);
        o3.frequency.exponentialRampToValueAtTime(34, now + 0.24);
        g3.gain.setValueAtTime(0.28, now);
        g3.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        o3.connect(g3);
        g3.connect(ctx.destination);
        o3.start(now);
        o3.stop(now + 0.26);
      } else if (type === "win") {
        [523, 659, 784, 1046].forEach(function (f, idx) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "triangle";
          o.frequency.setValueAtTime(f, now + idx * 0.08);
          g.gain.setValueAtTime(0.16, now + idx * 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.08);
          o.stop(now + idx * 0.08 + 0.23);
        });
      }
    } catch (_) {}
  }

  // ==================== 2. goldscratch 水彩精灵离屏自动裁剪 + 噪点剔除 ====================
  function trimSpriteToCanvas(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight || typeof document === "undefined") return null;
    try {
      var w = img.naturalWidth;
      var h = img.naturalHeight;
      var tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      var ctx = tmp.getContext("2d");
      ctx.drawImage(img, 0, 0);
      var data = ctx.getImageData(0, 0, w, h).data;

      // 检测四角是否为不透明纯白底（兼容透明 PNG 与白底 PNG）
      var c0 = data[3];
      var isWhiteBg = c0 > 240 && data[0] > 242 && data[1] > 242 && data[2] > 242;

      var rowCounts = new Int32Array(h);
      var colCounts = new Int32Array(w);
      for (var y = 0; y < h; y++) {
        var rowOff = y * w * 4;
        for (var x = 0; x < w; x++) {
          var off = rowOff + x * 4;
          var a = data[off + 3];
          if (a <= 24) continue;
          if (isWhiteBg && data[off] > 244 && data[off + 1] > 244 && data[off + 2] > 244) continue;
          rowCounts[y]++;
          colCounts[x]++;
        }
      }

      // 过滤 < 4px 的孤立杂点（如 TNT.png 左下角残余像素点）
      var minY = h, maxY = -1, minX = w, maxX = -1;
      for (var ry = 0; ry < h; ry++) {
        if (rowCounts[ry] >= 4) {
          if (ry < minY) minY = ry;
          if (ry > maxY) maxY = ry;
        }
      }
      for (var cx = 0; cx < w; cx++) {
        if (colCounts[cx] >= 4) {
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
        }
      }

      if (maxX <= minX || maxY <= minY) return null;

      var pad = 2;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(w - 1, maxX + pad);
      maxY = Math.min(h - 1, maxY + pad);

      var cw = maxX - minX + 1;
      var ch = maxY - minY + 1;
      var out = document.createElement("canvas");
      out.width = cw;
      out.height = ch;
      var octx = out.getContext("2d");
      octx.drawImage(tmp, minX, minY, cw, ch, 0, 0, cw, ch);
      return { canvas: out, width: cw, height: ch, aspect: cw / ch };
    } catch (e) {
      return null;
    }
  }

  // ==================== 3. han-avatar-delivery 单人名士筛选与头像解析 ====================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function isUsableAvatarUrl(v) {
    if (!v || typeof v !== "string") return false;
    var s = v.trim();
    if (!s || s === "idb" || s.indexOf("idb:") === 0) return false;
    return /^(data:image\/|https?:\/\/|blob:|\/|\.\/|assets\/|Milvus\/|image\/)/i.test(s);
  }

  async function resolveCharAvatarUrl(charObj) {
    if (!charObj) return "";
    var name = String(charObj.name || "").trim();
    var xiuyiMap = {};
    try { xiuyiMap = JSON.parse(global.localStorage.getItem("绣衣楼头像") || "{}"); } catch (_) {}

    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (charObj.id !== undefined && charObj.id !== null) {
        keys.push(charObj.id);
        var s = String(charObj.id);
        if (keys.indexOf(s) === -1) keys.push(s);
        if (/^\d+$/.test(s)) {
          var n = Number(s);
          if (keys.indexOf(n) === -1) keys.push(n);
        }
      }
      if (charObj.avatarId && keys.indexOf(charObj.avatarId) === -1) keys.push(charObj.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try {
          var val = await global.avatarStore.get(keys[i]);
          if (isUsableAvatarUrl(val)) return val;
        } catch (_) {}
      }
    }
    if (isUsableAvatarUrl(charObj.avatar)) return charObj.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  // ==================== 4. 关卡配置、防重叠布阵与 TA 智能射线瞄准 AI ====================
  function getLevelConfig(lvl, baseMoney) {
    var n = Math.max(1, Number(lvl) || 1);
    var levelQuota = 900 + (n - 1) * 320;
    var base = Math.max(0, Number(baseMoney) || 0);
    var timeLimit = Math.max(25, 36 - Math.floor((n - 1) * 1.5));
    return { level: n, levelQuota: levelQuota, targetMoney: base + levelQuota, timeLimit: timeLimit };
  }

  function generateItemsForLevel(lvl, hasBook) {
    var items = [];
    var minY = 195;
    var maxY = WORLD_H - 46;

    var tryPlace = function (type, radius, weight, val, spriteKey) {
      for (var attempt = 0; attempt < 36; attempt++) {
        var x = radius + 16 + Math.random() * (WORLD_W - (radius + 16) * 2);
        var y = minY + Math.random() * (maxY - minY - radius);
        var clash = false;
        for (var k = 0; k < items.length; k++) {
          var o = items[k];
          var d = Math.hypot(x - o.x, y - o.y);
          if (d < radius + o.radius + 12) {
            clash = true;
            break;
          }
        }
        if (!clash || attempt === 35) {
          items.push({
            id: "it_" + Math.random().toString(36).slice(2, 8),
            type: type,
            spriteKey: spriteKey,
            x: x,
            y: y,
            radius: radius,
            weight: weight,
            val: val,
            dx: type === "critter" ? (Math.random() > 0.5 ? 1.15 : -1.15) : 0,
            shimmerPhase: Math.random() * Math.PI * 2
          });
          return;
        }
      }
    };

    var goldCount = 5 + Math.min(3, Math.floor((lvl - 1) / 2));
    var scaleBonus = Math.max(0, lvl - 1) * 25;
    for (var g = 0; g < goldCount; g++) {
      if (g === 0) {
        tryPlace("gold_l", 29, 5.2, 400 + scaleBonus * 2, "gold");
      } else {
        var r = Math.random();
        if (r < 0.35) tryPlace("gold_s", 14, 1.3, 100 + Math.floor(scaleBonus * 0.5), "gold");
        else if (r < 0.74) tryPlace("gold_m", 21, 2.8, 220 + scaleBonus, "gold");
        else tryPlace("gold_l", 29, 5.2, 400 + scaleBonus * 2, "gold");
      }
    }

    var diamondCount = 1 + (lvl >= 2 || Math.random() > 0.4 ? 1 : 0);
    var diamondBase = 420 + Math.max(0, lvl - 1) * 40;
    for (var d = 0; d < diamondCount; d++) {
      tryPlace("diamond", 13, 0.55, hasBook ? diamondBase * 2 : diamondBase, "diamond");
    }

    var rockCount = 2 + Math.min(5, Math.floor(lvl * 0.75));
    for (var rk = 0; rk < rockCount; rk++) {
      if (Math.random() > 0.48) tryPlace("rock_l", 25, 6.2, 30, "rock");
      else tryPlace("rock_s", 17, 3.6, 15, "rock");
    }

    var bagCount = 1 + (Math.random() > 0.45 ? 1 : 0);
    for (var b = 0; b < bagCount; b++) {
      tryPlace("bag", 18, 1.5, 0, "bag");
    }

    if (lvl >= 1 && Math.random() > 0.3) {
      tryPlace("tnt", 19, 1.0, 0, "tnt");
    }

    if (lvl >= 2 && Math.random() > 0.35) {
      tryPlace("critter", 15, 0.85, 460 + scaleBonus, "critter");
    }

    return items;
  }

  // TA玩：智能射线碰撞预测算法（锁定最高性价比且无障碍遮挡的目标角度）
  function computeBestTargetAngle(pivotX, pivotY, items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    var bestScore = -1;
    var bestAngle = null;

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || it.type === "tnt" || it.type === "rock_l" || it.type === "rock_s") continue;
      var dx = it.x - pivotX;
      var dy = it.y - pivotY;
      if (dy <= 20) continue;
      var dist = Math.hypot(dx, dy);
      // 钩子坐标系：angle=0 垂直向下，sin(angle)=dx/dist, cos(angle)=dy/dist
      var ang = Math.atan2(dx, dy);
      if (Math.abs(ang) > Math.PI * 0.42) continue;

      // 射线障碍检测：检查沿途是否会提前撞上石头或 TNT
      var blocked = false;
      for (var j = 0; j < items.length; j++) {
        if (i === j) continue;
        var ob = items[j];
        var odx = ob.x - pivotX;
        var ody = ob.y - pivotY;
        var proj = odx * Math.sin(ang) + ody * Math.cos(ang);
        if (proj <= 10 || proj >= dist - it.radius * 0.4) continue;
        var perp = Math.abs(odx * Math.cos(ang) - ody * Math.sin(ang));
        if (perp < ob.radius + 7) {
          if (ob.type === "tnt" || ob.type === "rock_l" || ob.type === "rock_s") {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;

      var effVal = it.type === "bag" ? 360 : (it.val || 100);
      var score = effVal / (it.weight * 0.8 + dist * 0.012);
      if (score > bestScore) {
        bestScore = score;
        bestAngle = ang;
      }
    }
    return bestAngle;
  }

  // ==================== 5. 手绘极简矢量 SVG 图标（0 Emoji，遵循 han-minigame-mobile-hud） ====================
  function svgEl(React, size, color, paths) {
    return React.createElement.apply(
      React,
      [
        "svg",
        {
          width: size || 15,
          height: size || 15,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: color || "currentColor",
          strokeWidth: "1.9",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          style: { display: "block", flexShrink: 0 }
        }
      ].concat(paths)
    );
  }

  function iconBack(React, sz, col) {
    return svgEl(React, sz, col, [React.createElement("path", { key: "1", d: "M15 18l-6-6 6-6" })]);
  }
  function iconCoin(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "12", cy: "12", r: "9" }),
      React.createElement("rect", { key: "2", x: "9", y: "9", width: "6", height: "6", rx: "0.8" })
    ]);
  }
  function iconHourglass(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M6 3h12M6 21h12M8 3v3.5l4 4.5 4-4.5V3M8 21v-3.5l4-4.5 4 4.5V21" })
    ]);
  }
  function iconFlag(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M5 21V4" }),
      React.createElement("path", { key: "2", d: "M5 5h12l-2.5 4L17 13H5" })
    ]);
  }
  function iconBomb(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "11", cy: "14", r: "6.5" }),
      React.createElement("path", { key: "2", d: "M14.5 8.5l2.5-2.5M18 4l1.5 1.5M19 8.5h2" })
    ]);
  }
  function iconChat(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" })
    ]);
  }
  function iconRefresh(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M21 12a9 9 0 1 1-2.64-6.36" }),
      React.createElement("polyline", { key: "2", points: "21 3 21 9 15 9" })
    ]);
  }
  function iconUser(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "12", cy: "8", r: "4" }),
      React.createElement("path", { key: "2", d: "M5 20a7 7 0 0 1 14 0" })
    ]);
  }
  function iconDrink(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M9 3h6v4l3 4.5a5 5 0 0 1-4.2 7.5h-3.6A5 5 0 0 1 6 11.5L9 7V3z" }),
      React.createElement("path", { key: "2", d: "M8 13h8" })
    ]);
  }
  function iconBook(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z" }),
      React.createElement("path", { key: "2", d: "M8 8h8M8 12h6" })
    ]);
  }
  function iconClover(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "9", cy: "9", r: "3.2" }),
      React.createElement("circle", { key: "2", cx: "15", cy: "9", r: "3.2" }),
      React.createElement("circle", { key: "3", cx: "9", cy: "15", r: "3.2" }),
      React.createElement("circle", { key: "4", cx: "15", cy: "15", r: "3.2" }),
      React.createElement("path", { key: "5", d: "M12 16v5" })
    ]);
  }
  function iconPickaxe(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M5 19L15 9" }),
      React.createElement("path", { key: "2", d: "M11 4c3.5 0 7 2 9 6-2.5-.5-4.5-1-6-2.5S11.5 6.5 11 4z" })
    ]);
  }

  function renderCharAvatar(React, charObj, size) {
    if (!charObj) return iconUser(React, size || 22, "#6E4B32");
    if (global.WaterMirrorAvatar) {
      var xiuyiMap = {};
      try { xiuyiMap = JSON.parse(global.localStorage.getItem("绣衣楼头像") || "{}"); } catch (_) {}
      return React.createElement(global.WaterMirrorAvatar, {
        avatar: charObj.avatar || xiuyiMap[charObj.name] || "",
        avatarId: charObj.avatarId || charObj.id,
        name: charObj.name,
        size: size || 24
      });
    }
    return React.createElement(
      "div",
      {
        style: {
          width: (size || 24) + "px",
          height: (size || 24) + "px",
          borderRadius: "50%",
          background: "#DFD3BE",
          color: "#5C4738",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "11px",
          fontWeight: "bold",
          flexShrink: 0
        }
      },
      String(charObj.name || "?").slice(0, 1)
    );
  }

  // ==================== 6. 主应用组件（YellowTurbanMinerApp） ====================
  function YellowTurbanMinerApp(props) {
    var React = global.React;
    if (!React) return null;
    var onBack = props.onBack;

    var levelState = React.useState(1);
    var level = levelState[0];
    var setLevel = levelState[1];

    var moneyState = React.useState(0);
    var money = moneyState[0];
    var setMoney = moneyState[1];

    var targetState = React.useState(900);
    var targetMoney = targetState[0];
    var setTargetMoney = targetState[1];

    var timeState = React.useState(36);
    var timeLeft = timeState[0];
    var setTimeLeft = timeState[1];

    var bombsState = React.useState(2);
    var bombs = bombsState[0];
    var setBombs = bombsState[1];

    var drinkState = React.useState(false);
    var hasDrink = drinkState[0];
    var setHasDrink = drinkState[1];

    var bookState = React.useState(false);
    var hasBook = bookState[0];
    var setHasBook = bookState[1];

    var cloverState = React.useState(false);
    var hasClover = cloverState[0];
    var setHasClover = cloverState[1];

    var gameStatePair = React.useState("PLAYING"); // "PLAYING" | "SHOP" | "GAMEOVER"
    var gameState = gameStatePair[0];
    var setGameState = gameStatePair[1];

    var settledMoneyRef = React.useRef(0);
    var lastSettledPair = React.useState(0);
    var lastSettledGain = lastSettledPair[0];
    var setLastSettledGain = lastSettledPair[1];

    var settleMinerTreasury = React.useCallback(function (reasonTag) {
      var cur = stateSyncRef.current;
      var curMoney = Math.max(0, Number(cur && cur.money) || 0);
      var delta = curMoney - (settledMoneyRef.current || 0);
      if (delta <= 0) {
        setLastSettledGain(0);
        return 0;
      }
      settledMoneyRef.current = curMoney;
      setLastSettledGain(delta);
      try {
        var rawCoins = localStorage.getItem("farm_coins");
        var curCoins = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
        localStorage.setItem("farm_coins", String(curCoins + delta));
        var sourceLabel = "黄巾矿工 · 第" + (cur.level || 1) + "关" + (reasonTag || "采金入库");
        if (typeof global.addTransactionRecord === "function") {
          global.addTransactionRecord("income", delta, sourceLabel);
        } else {
          var recs = JSON.parse(localStorage.getItem("wallet_transactions") || "[]");
          if (!Array.isArray(recs)) recs = [];
          recs.unshift({ id: Date.now(), type: "income", amount: delta, source: sourceLabel, timestamp: new Date().toLocaleString() });
          localStorage.setItem("wallet_transactions", JSON.stringify(recs));
          global.dispatchEvent && global.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
        global.dispatchEvent && global.dispatchEvent(new Event("farmCoinsUpdated"));
        global.dispatchEvent && global.dispatchEvent(new Event("storage"));
      } catch (_) {}
      return delta;
    }, []);

    // 传讯名士联动（对照木桩训练 JumpGamePage）
    var playModeState = React.useState("manual"); // "manual" | "auto"
    var playMode = playModeState[0];
    var setPlayMode = playModeState[1];

    var charsState = React.useState([]);
    var availableChars = charsState[0];
    var setAvailableChars = charsState[1];

    var selCharState = React.useState(null);
    var selectedChar = selCharState[0];
    var setSelectedChar = selCharState[1];

    var showCharModalState = React.useState(false);
    var showCharModal = showCharModalState[0];
    var setShowCharModal = showCharModalState[1];

    var showChatState = React.useState(false);
    var showInGameChat = showChatState[0];
    var setShowInGameChat = showChatState[1];

    var chatMsgsState = React.useState([]);
    var inGameChatMsgs = chatMsgsState[0];
    var setInGameChatMsgs = chatMsgsState[1];

    var chatInputState = React.useState("");
    var chatInput = chatInputState[0];
    var setChatInput = chatInputState[1];

    var aiBusyState = React.useState(false);
    var isAiReplying = aiBusyState[0];
    var setIsAiReplying = aiBusyState[1];

    var bubbleState = React.useState("");
    var charBubbleText = bubbleState[0];
    var setCharBubbleText = bubbleState[1];
    var bubbleTimerRef = React.useRef(null);

    var customAvatarState = React.useState(function () {
      try { return global.localStorage.getItem(SAVED_AVATAR_KEY) || ""; } catch (_) { return ""; }
    });
    var customAvatar = customAvatarState[0];
    var setCustomAvatar = customAvatarState[1];
    var fileInputRef = React.useRef(null);

    var canvasRef = React.useRef(null);
    var spritesRef = React.useRef({});
    var avatarImgRef = React.useRef(null);
    var itemsRef = React.useRef([]);
    var particlesRef = React.useRef([]);
    var floatTextsRef = React.useRef([]);
    var shockwavesRef = React.useRef([]);
    var shakeRef = React.useRef(0);
    var lastCatchDescRef = React.useRef("刚下矿井，摩拳擦掌");

    var stateSyncRef = React.useRef({
      level: 1, money: 0, targetMoney: 650, bombs: 2,
      hasDrink: false, hasBook: false, hasClover: false,
      gameState: "PLAYING", playMode: "manual", selectedChar: null
    });
    stateSyncRef.current = {
      level: level, money: money, targetMoney: targetMoney, bombs: bombs,
      hasDrink: hasDrink, hasBook: hasBook, hasClover: hasClover,
      gameState: gameState, playMode: playMode, selectedChar: selectedChar
    };

    var hookRef = React.useRef({
      angle: 0,
      dir: 1,
      length: 36,
      baseLength: 36,
      state: "SWINGING", // "SWINGING" | "SHOOTING" | "PULLING"
      clawSpread: 0.52,
      winchRot: 0,
      stallFrames: 0,
      pullTicks: 0,
      grabbedItem: null,
      autoCooldown: 30
    });

    var flashBubble = React.useCallback(function (text) {
      if (!text) return;
      setCharBubbleText(text);
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = setTimeout(function () { setCharBubbleText(""); }, 2800);
    }, []);

    // 预加载 goldscratch/ 5 张水彩精灵（直接使用精确裁剪框，零 getImageData 调用，100% 兼容 file:// 与线上部署）
    React.useEffect(function () {
      Object.keys(SPRITE_URLS).forEach(function (key) {
        var img = new global.Image();
        var rect = SPRITE_CROP_RECTS[key];
        img.onload = function () {
          if (rect && img.naturalWidth >= rect.sx + rect.sw && img.naturalHeight >= rect.sy + rect.sh) {
            spritesRef.current[key] = {
              img: img,
              sx: rect.sx,
              sy: rect.sy,
              sw: rect.sw,
              sh: rect.sh,
              aspect: rect.sw / rect.sh
            };
          } else {
            var trimmed = trimSpriteToCanvas(img);
            if (trimmed) {
              spritesRef.current[key] = {
                img: trimmed.canvas,
                sx: 0,
                sy: 0,
                sw: trimmed.width,
                sh: trimmed.height,
                aspect: trimmed.aspect
              };
            } else {
              spritesRef.current[key] = {
                img: img,
                sx: 0,
                sy: 0,
                sw: img.naturalWidth || 100,
                sh: img.naturalHeight || 100,
                aspect: (img.naturalWidth || 100) / (img.naturalHeight || 100)
              };
            }
          }
        };
        img.src = encodeURI(SPRITE_URLS[key]);
      });
    }, []);

    // 加载传讯单人名士名单
    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var raw = [];
        try {
          if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
            raw = (await global.chatCharacterStore.getAll()) || [];
          } else if (global.localStorage) {
            raw = JSON.parse(global.localStorage.getItem("t8_chat_list") || "[]");
          }
        } catch (_) {}
        var singles = raw.filter(isValidSingleCharacter);
        if (cancelled) return;
        setAvailableChars(singles);
        var savedId = "";
        try { savedId = global.localStorage.getItem(SAVED_CHAR_KEY) || ""; } catch (_) {}
        var picked = singles.find(function (c) { return String(c.id) === String(savedId); }) || singles[0] || null;
        if (picked) setSelectedChar(picked);
      })();
      return function () { cancelled = true; };
    }, []);

    // 解析当前名士头像（或自定义上传头像）并绘入 Canvas 操作位
    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var url = customAvatar || "";
        if (!url && selectedChar) {
          url = await resolveCharAvatarUrl(selectedChar);
        }
        if (cancelled) return;
        if (!url) {
          avatarImgRef.current = null;
          return;
        }
        var im = new global.Image();
        im.crossOrigin = "anonymous";
        im.onload = function () { if (!cancelled) avatarImgRef.current = im; };
        im.onerror = function () { if (!cancelled) avatarImgRef.current = null; };
        im.src = url;
      })();
      return function () { cancelled = true; };
    }, [selectedChar, customAvatar]);

    var spawnParticles = function (x, y, color, count, speed) {
      for (var i = 0; i < (count || 12); i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = (0.8 + Math.random() * 2.4) * (speed || 1);
        particlesRef.current.push({
          x: x, y: y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 0.6,
          r: 2 + Math.random() * 2.8,
          life: 1,
          decay: 0.025 + Math.random() * 0.025,
          color: color
        });
      }
    };

    var spawnFloatText = function (x, y, text, color) {
      floatTextsRef.current.push({ x: x, y: y, text: text, color: color || "#FFE58F", life: 1 });
    };

    var startLevel = React.useCallback(function (lvlIdx, keepBuffs) {
      var baseMoney = keepBuffs ? (stateSyncRef.current.money || 0) : 0;
      var cfg = getLevelConfig(lvlIdx, baseMoney);
      setLevel(cfg.level);
      setTargetMoney(cfg.targetMoney);
      setTimeLeft(cfg.timeLimit);
      setGameState("PLAYING");
      var curBook = keepBuffs ? stateSyncRef.current.hasBook : false;
      if (!keepBuffs) {
        setHasDrink(false);
        setHasBook(false);
        setHasClover(false);
      }
      itemsRef.current = generateItemsForLevel(cfg.level, curBook);
      particlesRef.current = [];
      floatTextsRef.current = [];
      shockwavesRef.current = [];
      hookRef.current = {
        angle: 0,
        dir: 1,
        length: 36,
        baseLength: 36,
        state: "SWINGING",
        clawSpread: 0.52,
        winchRot: 0,
        stallFrames: 0,
        pullTicks: 0,
        grabbedItem: null,
        autoCooldown: 28
      };
    }, []);

    React.useEffect(function () {
      startLevel(1, false);
    }, [startLevel]);

    React.useEffect(function () {
      if (gameState === "SHOP") {
        settleMinerTreasury("过关采金入库");
      } else if (gameState === "GAMEOVER") {
        settleMinerTreasury("采金结算入库");
      }
    }, [gameState, settleMinerTreasury]);

    // 倒计时与过关判定
    React.useEffect(function () {
      if (gameState !== "PLAYING") return;
      var timer = setInterval(function () {
        setTimeLeft(function (prev) {
          if (prev <= 1) {
            clearInterval(timer);
            var cur = stateSyncRef.current;
            if (cur.money >= cur.targetMoney) {
              playMinerSound("win");
              setGameState("SHOP");
            } else {
              setGameState("GAMEOVER");
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return function () { clearInterval(timer); };
    }, [gameState]);

    var triggerShoot = React.useCallback(function () {
      var hk = hookRef.current;
      if (stateSyncRef.current.gameState !== "PLAYING" || hk.state !== "SWINGING") return;
      hk.state = "SHOOTING";
      playMinerSound("shoot", 1);
    }, []);

    var triggerUseBomb = React.useCallback(function () {
      var hk = hookRef.current;
      var cur = stateSyncRef.current;
      if (cur.gameState !== "PLAYING" || cur.bombs <= 0 || hk.state !== "PULLING" || !hk.grabbedItem) return;
      var tipX = PIVOT_X + Math.sin(hk.angle) * hk.length;
      var tipY = PIVOT_Y + Math.cos(hk.angle) * hk.length;
      setBombs(function (b) { return Math.max(0, b - 1); });
      hk.grabbedItem = null;
      hk.stallFrames = 0;
      shakeRef.current = 12;
      shockwavesRef.current.push({ x: tipX, y: tipY, r: 10, maxR: 68, life: 1, color: "#E86F38" });
      spawnParticles(tipX, tipY, "#F29D38", 22, 1.5);
      spawnParticles(tipX, tipY, "#7A6F63", 12, 1.1);
      spawnFloatText(tipX, tipY - 10, "雷火破石！", "#FF9A62");
      playMinerSound("bomb", 1);
      lastCatchDescRef.current = "果断抛出一枚雷火弹炸碎了碍事的重石";
      if (cur.selectedChar) flashBubble("碍事的石头，炸了省事。");
    }, [flashBubble]);

    // ==================== 主 Canvas 物理与渲染循环 ====================
    React.useEffect(function () {
      var canvas = canvasRef.current;
      if (!canvas) return;
      var ctx = canvas.getContext("2d");
      var dpr = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = WORLD_W * dpr;
      canvas.height = WORLD_H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var rafId = 0;
      var frameCount = 0;

      var drawCritterVector = function (c, x, y, r, facingRight) {
        c.save();
        c.translate(x, y);
        if (!facingRight) c.scale(-1, 1);
        c.fillStyle = "#8C6D53";
        c.beginPath();
        c.ellipse(0, 2, r * 1.05, r * 0.78, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = "#5B4330";
        c.lineWidth = 1.5;
        c.stroke();
        // 小耳
        c.fillStyle = "#A9876A";
        c.beginPath();
        c.arc(-r * 0.45, -r * 0.55, r * 0.3, 0, Math.PI * 2);
        c.fill();
        // 眼与鼻
        c.fillStyle = "#2A2018";
        c.beginPath();
        c.arc(r * 0.42, -r * 0.1, 2.2, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#D47A6A";
        c.beginPath();
        c.arc(r * 0.92, 1, 2.5, 0, Math.PI * 2);
        c.fill();
        // 头顶小金块
        c.fillStyle = "#F0C35B";
        c.beginPath();
        c.arc(0, -r * 0.72, r * 0.34, 0, Math.PI * 2);
        c.fill();
        c.restore();
      };

      var loop = function () {
        frameCount++;
        var cur = stateSyncRef.current;
        var hk = hookRef.current;

        // 1. 物理更新
        if (cur.gameState === "PLAYING") {
          // 游走地鼠
          for (var ci = 0; ci < itemsRef.current.length; ci++) {
            var it = itemsRef.current[ci];
            if (it.type === "critter") {
              it.x += it.dx;
              if (it.x < 24 || it.x > WORLD_W - 24) it.dx = -it.dx;
            }
          }

          if (hk.state === "SWINGING") {
            // 钟摆重力角速度曲线
            var gravityFactor = 0.55 + 0.65 * Math.cos(hk.angle);
            hk.angle += 0.029 * gravityFactor * hk.dir;
            if (hk.angle >= Math.PI * 0.43) {
              hk.angle = Math.PI * 0.43;
              hk.dir = -1;
            } else if (hk.angle <= -Math.PI * 0.43) {
              hk.angle = -Math.PI * 0.43;
              hk.dir = 1;
            }
            hk.clawSpread += (0.52 - hk.clawSpread) * 0.18;

            // TA玩：自动瞄准放钩
            if (cur.playMode === "auto") {
              if (hk.autoCooldown > 0) {
                hk.autoCooldown--;
              } else {
                var targetAng = computeBestTargetAngle(PIVOT_X, PIVOT_Y, itemsRef.current);
                if (targetAng !== null && Math.abs(hk.angle - targetAng) < 0.048) {
                  hk.state = "SHOOTING";
                  hk.autoCooldown = 22;
                  playMinerSound("shoot", 1.05);
                } else if (targetAng === null && Math.abs(hk.angle) < 0.06 && itemsRef.current.length > 0) {
                  hk.state = "SHOOTING";
                  hk.autoCooldown = 30;
                  playMinerSound("shoot", 1);
                }
              }
            }
          } else if (hk.state === "SHOOTING") {
            hk.length += 9.2;
            hk.winchRot += 0.34;
            hk.clawSpread += (0.56 - hk.clawSpread) * 0.2;
            var tipX = PIVOT_X + Math.sin(hk.angle) * hk.length;
            var tipY = PIVOT_Y + Math.cos(hk.angle) * hk.length;

            // 碰撞检测
            var hitIdx = -1;
            for (var hi = 0; hi < itemsRef.current.length; hi++) {
              var obj = itemsRef.current[hi];
              var dist = Math.hypot(tipX - obj.x, tipY - obj.y);
              if (dist <= obj.radius + 7) {
                hitIdx = hi;
                break;
              }
            }

            if (hitIdx !== -1) {
              var caught = itemsRef.current.splice(hitIdx, 1)[0];
              if (caught.type === "tnt") {
                // TNT 连锁爆炸
                shakeRef.current = 16;
                shockwavesRef.current.push({ x: caught.x, y: caught.y, r: 12, maxR: 92, life: 1, color: "#E05236" });
                spawnParticles(caught.x, caught.y, "#FF8A3D", 28, 1.8);
                spawnParticles(caught.x, caught.y, "#4A433D", 16, 1.2);
                spawnFloatText(caught.x, caught.y - 12, "轰隆！雷火引爆", "#FF7852");
                playMinerSound("bomb", 0.9);
                itemsRef.current = itemsRef.current.filter(function (o) {
                  return Math.hypot(o.x - caught.x, o.y - caught.y) > 84;
                });
                hk.grabbedItem = null;
                hk.state = "PULLING";
                lastCatchDescRef.current = "一钩子戳中了地下雷火桶，震得矿洞直晃";
                if (cur.selectedChar) flashBubble("小心！把雷火桶给钩炸了！");
              } else {
                hk.grabbedItem = caught;
                hk.state = "PULLING";
                hk.pullTicks = 0;
                hk.stallFrames = caught.weight >= 4.5 ? (cur.hasDrink ? 3 : 9) : 0;
                if (caught.type === "diamond") {
                  spawnParticles(caught.x, caught.y, "#9BE2F8", 16, 1.2);
                  playMinerSound("diamond", 1.1);
                } else if (caught.type.indexOf("gold") === 0) {
                  spawnParticles(caught.x, caught.y, "#F6C95E", 12, 1.0);
                  playMinerSound("gold", 1);
                } else if (caught.type.indexOf("rock") === 0) {
                  spawnParticles(caught.x, caught.y, "#B5ABA0", 10, 0.8);
                  playMinerSound("rock", 1);
                } else {
                  spawnParticles(caught.x, caught.y, "#F0B67F", 12, 1.0);
                  playMinerSound("gold", 1.15);
                }
              }
            } else if (tipX < 10 || tipX > WORLD_W - 10 || tipY > WORLD_H - 12 || hk.length > 475) {
              hk.state = "PULLING";
              hk.grabbedItem = null;
            }
          } else if (hk.state === "PULLING") {
            hk.pullTicks++;
            if (hk.grabbedItem) {
              hk.clawSpread += (0.18 - hk.clawSpread) * 0.28;
              // TA玩遇到低价值巨石自动丢雷火弹
              if (cur.playMode === "auto" && cur.bombs > 0 && (hk.grabbedItem.type === "rock_l" || hk.grabbedItem.type === "rock_s") && hk.pullTicks === 24) {
                triggerUseBomb();
              }
            } else {
              hk.clawSpread += (0.48 - hk.clawSpread) * 0.2;
            }

            if (hk.stallFrames > 0) {
              hk.stallFrames--;
            } else {
              var pullSpd = 9.5;
              if (hk.grabbedItem) {
                var w = Math.max(0.5, hk.grabbedItem.weight || 1);
                pullSpd = cur.hasDrink ? Math.max(3.6, 10.5 / (w * 0.55 + 0.5)) : Math.max(1.45, 7.6 / (w * 0.78 + 0.45));
              }
              hk.length -= pullSpd;
              hk.winchRot -= pullSpd * 0.042;
            }

            if (hk.length <= hk.baseLength) {
              hk.length = hk.baseLength;
              hk.state = "SWINGING";
              if (hk.grabbedItem) {
                var got = hk.grabbedItem;
                hk.grabbedItem = null;
                var addVal = got.val || 0;
                var msg = "";
                if (got.type === "bag") {
                  var roll = Math.random();
                  if (roll < 0.52) {
                    addVal = cur.hasClover ? (380 + Math.floor(Math.random() * 420)) : (180 + Math.floor(Math.random() * 320));
                    msg = "锦囊得银 +" + addVal;
                  } else if (roll < 0.78) {
                    setBombs(function (b) { return b + 1; });
                    msg = "锦囊得雷火弹 +1";
                  } else {
                    setHasDrink(true);
                    msg = "锦囊得大力酒！";
                  }
                  if (cur.selectedChar) flashBubble("这只锦囊手气倒是不错。");
                } else {
                  msg = "+" + addVal + " 铢";
                  if (got.type === "diamond" && cur.selectedChar) flashBubble("蓝晶宝钻！这一钩绝妙。");
                  else if (got.type === "gold_l" && cur.selectedChar) flashBubble("好沉一块大金，稳稳入库！");
                  else if (got.type === "rock_l" && cur.selectedChar) flashBubble("沉甸甸拉半天，竟是块顽石……");
                }
                if (addVal > 0) {
                  setMoney(function (m) { return m + addVal; });
                  playMinerSound("gold", got.type === "diamond" ? 1.3 : 1.0);
                }
                spawnFloatText(PIVOT_X, PIVOT_Y + 26, msg, got.type === "diamond" ? "#9BE2F8" : "#FFE58F");
                lastCatchDescRef.current = "刚刚钓起了一个「" + msg + "」";
                var nextMoney = (cur.money || 0) + (addVal || 0);
                // 若场上已无高价值宝矿（仅剩石头或炸药）且已达标，立即提前凯旋
                var hasValuableLeft = itemsRef.current.some(function (it) {
                  return it.type !== "rock_s" && it.type !== "rock_l" && it.type !== "tnt";
                });
                if (!hasValuableLeft && nextMoney >= cur.targetMoney) {
                  playMinerSound("win");
                  setGameState("SHOP");
                }
              }
            }
          }
        }

        // 更新粒子、冲击波、飘字
        for (var pi = particlesRef.current.length - 1; pi >= 0; pi--) {
          var pt = particlesRef.current[pi];
          pt.x += pt.vx;
          pt.y += pt.vy;
          pt.vy += 0.08;
          pt.life -= pt.decay;
          if (pt.life <= 0) particlesRef.current.splice(pi, 1);
        }
        for (var si = shockwavesRef.current.length - 1; si >= 0; si--) {
          var sw = shockwavesRef.current[si];
          sw.r += (sw.maxR - sw.r) * 0.22;
          sw.life -= 0.06;
          if (sw.life <= 0) shockwavesRef.current.splice(si, 1);
        }
        for (var fi = floatTextsRef.current.length - 1; fi >= 0; fi--) {
          var ft = floatTextsRef.current[fi];
          ft.y -= 0.9;
          ft.life -= 0.022;
          if (ft.life <= 0) floatTextsRef.current.splice(fi, 1);
        }

        // ==================== 2. 绘制古风矿洞场景 ====================
        ctx.save();
        if (shakeRef.current > 0) {
          var mag = shakeRef.current * 0.65;
          ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
          shakeRef.current--;
        }

        // 上方古风天际/地表层
        var skyGrad = ctx.createLinearGradient(0, 0, 0, 126);
        skyGrad.addColorStop(0, "#EFE5D1");
        skyGrad.addColorStop(1, "#DFCCA9");
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, WORLD_W, 126);

        // 地下层次感岩土层
        var soilGrad = ctx.createLinearGradient(0, 126, 0, WORLD_H);
        soilGrad.addColorStop(0, "#7C5E44");
        soilGrad.addColorStop(0.22, "#5E4532");
        soilGrad.addColorStop(0.65, "#423023");
        soilGrad.addColorStop(1, "#2A1F17");
        ctx.fillStyle = soilGrad;
        ctx.fillRect(0, 126, WORLD_W, WORLD_H - 126);

        // 柔和土层纹路与木梁分割线
        ctx.fillStyle = "#5B432F";
        ctx.fillRect(0, 122, WORLD_W, 7);
        ctx.fillStyle = "#3E2D20";
        ctx.fillRect(0, 128, WORLD_W, 2);

        // 顶部木质矿架与黄铜绞盘
        ctx.strokeStyle = "#5C4028";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(PIVOT_X - 38, 122);
        ctx.lineTo(PIVOT_X - 24, 88);
        ctx.lineTo(PIVOT_X + 24, 88);
        ctx.lineTo(PIVOT_X + 38, 122);
        ctx.stroke();

        // 矿工/名士操作位（随拉重物微仰）
        var strainTilt = (hk.state === "PULLING" && hk.grabbedItem && hk.grabbedItem.weight >= 3.5)
          ? Math.sin(frameCount * 0.45) * 0.08 - 0.06
          : 0;
        ctx.save();
        ctx.translate(PIVOT_X + 46, 98);
        ctx.rotate(strainTilt);
        ctx.fillStyle = "#FAF4E8";
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();
        if (avatarImgRef.current) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, 18.5, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(avatarImgRef.current, -18.5, -18.5, 37, 37);
          ctx.restore();
        } else {
          ctx.fillStyle = "#8B6F52";
          ctx.font = "bold 13px 'Noto Serif SC', serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(cur.selectedChar ? cur.selectedChar.name.slice(0, 1) : "矿", 0, 1);
        }
        ctx.strokeStyle = "#C99E57";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // 绘制地下全部矿藏道具（优先使用自动裁剪的 goldscratch 水彩精灵）
        var drawItemEntity = function (item, x, y) {
          ctx.save();
          ctx.translate(x, y);
          // 柔和投影
          ctx.fillStyle = "rgba(18, 12, 8, 0.26)";
          ctx.beginPath();
          ctx.ellipse(0, item.radius * 0.72, item.radius * 0.85, item.radius * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();

          if (item.type === "critter") {
            drawCritterVector(ctx, 0, 0, item.radius, item.dx >= 0);
          } else {
            var sp = spritesRef.current[item.spriteKey];
            if (sp && sp.img) {
              var targetBox = item.radius * 2.38;
              var dw = sp.aspect >= 1 ? targetBox : targetBox * sp.aspect;
              var dh = sp.aspect >= 1 ? targetBox / sp.aspect : targetBox;
              ctx.drawImage(sp.img, sp.sx, sp.sy, sp.sw, sp.sh, -dw / 2, -dh / 2, dw, dh);
            } else {
              ctx.fillStyle = item.spriteKey === "diamond" ? "#7EC8E3" : item.spriteKey === "gold" ? "#E2B149" : item.spriteKey === "tnt" ? "#D45940" : "#8F8478";
              ctx.beginPath();
              ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
              ctx.fill();
            }
            // 金矿与钻石微弱流光星芒
            if (item.spriteKey === "diamond" || item.spriteKey === "gold") {
              var pulse = 0.45 + 0.55 * Math.sin(frameCount * 0.08 + (item.shimmerPhase || 0));
              if (pulse > 0.78) {
                var sx = -item.radius * 0.35;
                var sy = -item.radius * 0.38;
                var sr = item.spriteKey === "diamond" ? 5 : 4;
                ctx.strokeStyle = item.spriteKey === "diamond" ? "rgba(255,255,255,0.9)" : "rgba(255,244,194,0.85)";
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(sx - sr, sy); ctx.lineTo(sx + sr, sy);
                ctx.moveTo(sx, sy - sr); ctx.lineTo(sx, sy + sr);
                ctx.stroke();
              }
            }
          }
          ctx.restore();
        };

        for (var di = 0; di < itemsRef.current.length; di++) {
          var ent = itemsRef.current[di];
          drawItemEntity(ent, ent.x, ent.y);
        }

        // 绘制绳索（带重物微颤波纹）
        var tipX = PIVOT_X + Math.sin(hk.angle) * hk.length;
        var tipY = PIVOT_Y + Math.cos(hk.angle) * hk.length;
        var isHeavyPull = hk.state === "PULLING" && hk.grabbedItem && hk.grabbedItem.weight >= 3.5;

        ctx.save();
        ctx.strokeStyle = cur.hasDrink ? "#F4C96B" : "#D6C4A3";
        ctx.lineWidth = cur.hasDrink ? 3.2 : 2.6;
        ctx.beginPath();
        ctx.moveTo(PIVOT_X, PIVOT_Y);
        if (isHeavyPull) {
          var midX = (PIVOT_X + tipX) / 2 + Math.sin(frameCount * 0.9) * 1.8;
          var midY = (PIVOT_Y + tipY) / 2;
          ctx.quadraticCurveTo(midX, midY, tipX, tipY);
        } else {
          ctx.lineTo(tipX, tipY);
        }
        ctx.stroke();
        // 麻绳编织纹理虚线
        ctx.strokeStyle = "rgba(86, 63, 40, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(PIVOT_X, PIVOT_Y);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 若已抓取物品，先绘物品在抓爪中心下方再绘双爪包夹
        if (hk.grabbedItem) {
          var gx = tipX + Math.sin(hk.angle) * (hk.grabbedItem.radius * 0.72);
          var gy = tipY + Math.cos(hk.angle) * (hk.grabbedItem.radius * 0.72);
          drawItemEntity(hk.grabbedItem, gx, gy);
        }

        // 精细化双爪铰链锻铁抓爪
        ctx.save();
        ctx.translate(tipX, tipY);
        ctx.rotate(-hk.angle);
        // 铁质转轴套环
        ctx.fillStyle = "#5A554E";
        ctx.strokeStyle = "#2E2A25";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(-6, -4, 12, 9, 3) : ctx.rect(-6, -4, 12, 9);
        ctx.fill();
        ctx.stroke();

        // 左爪
        ctx.save();
        ctx.translate(-3, 3);
        ctx.rotate(hk.clawSpread);
        ctx.strokeStyle = "#3B3732";
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-9, 9, -2, 18);
        ctx.stroke();
        ctx.strokeStyle = "#C5B9A5";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-1, 2);
        ctx.quadraticCurveTo(-7, 9, -2, 16);
        ctx.stroke();
        ctx.restore();

        // 右爪
        ctx.save();
        ctx.translate(3, 3);
        ctx.rotate(-hk.clawSpread);
        ctx.strokeStyle = "#3B3732";
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(9, 9, 2, 18);
        ctx.stroke();
        ctx.strokeStyle = "#C5B9A5";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(1, 2);
        ctx.quadraticCurveTo(7, 9, 2, 16);
        ctx.stroke();
        ctx.restore();

        // 中心黄铜铆钉
        ctx.fillStyle = "#D4A857";
        ctx.beginPath();
        ctx.arc(0, 1, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 顶部旋转黄铜绞盘齿轮
        ctx.save();
        ctx.translate(PIVOT_X, PIVOT_Y);
        ctx.rotate(hk.winchRot);
        ctx.fillStyle = "#C99A4E";
        ctx.strokeStyle = "#6B4E23";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (var spk = 0; spk < 6; spk++) {
          var sa = (spk * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * 12, Math.sin(sa) * 12);
          ctx.stroke();
        }
        ctx.fillStyle = "#4A361A";
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 绘制冲击波、粒子与飘字
        for (var swi = 0; swi < shockwavesRef.current.length; swi++) {
          var sw2 = shockwavesRef.current[swi];
          ctx.save();
          ctx.globalAlpha = Math.max(0, sw2.life);
          ctx.strokeStyle = sw2.color;
          ctx.lineWidth = 4 * sw2.life;
          ctx.beginPath();
          ctx.arc(sw2.x, sw2.y, sw2.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        for (var pti = 0; pti < particlesRef.current.length; pti++) {
          var p2 = particlesRef.current[pti];
          ctx.save();
          ctx.globalAlpha = Math.max(0, p2.life);
          ctx.fillStyle = p2.color;
          ctx.beginPath();
          ctx.arc(p2.x, p2.y, p2.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        for (var fti = 0; fti < floatTextsRef.current.length; fti++) {
          var f2 = floatTextsRef.current[fti];
          ctx.save();
          ctx.globalAlpha = Math.max(0, f2.life);
          ctx.font = "bold 15px 'Noto Serif SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#2A1F17";
          ctx.fillText(f2.text, f2.x + 1, f2.y + 1);
          ctx.fillStyle = f2.color;
          ctx.fillText(f2.text, f2.x, f2.y);
          ctx.restore();
        }

        ctx.restore();
        rafId = global.requestAnimationFrame(loop);
      };

      rafId = global.requestAnimationFrame(loop);
      return function () { global.cancelAnimationFrame(rafId); };
    }, [triggerUseBomb, flashBubble]);

    // 局内互动小窗发送消息（对照木桩训练）
    var handleSendInGameChat = function () {
      var text = chatInput.trim();
      if (!text || isAiReplying || !selectedChar) return;
      setChatInput("");
      var nextList = inGameChatMsgs.concat([{ id: Date.now(), isMe: true, text: text }]);
      setInGameChatMsgs(nextList);

      if (typeof global.sendToLLM !== "function") {
        setInGameChatMsgs(nextList.concat([{ id: Date.now() + 1, isMe: false, text: "（尚未配置 API，暂无法即时回复）" }]));
        return;
      }

      setIsAiReplying(true);
      var p = selectedChar.profile || {};
      var sysPrompt = "你现在完全化身角色【" + selectedChar.name + "】" +
        (p.style ? "，语言风格：" + p.style : "") +
        (p.personality ? "，性格：" + p.personality : "") +
        "。你正和对方在「修武扬文 · 黄巾矿工」矿洞里一起探宝（当前模式：" + (playMode === "auto" ? "由你亲自操钩代打" : "对方操钩你在旁观战") +
        "，第 " + level + " 关，当前现银 " + money + "/" + targetMoney + " 铢，剩余 " + timeLeft + " 秒，最新战况：" + lastCatchDescRef.current +
        "）。请用简短自然、有活人感的 1~2 句话回复对方，不要带任何括号动作戏。";

      var apiMsgs = [{ role: "system", content: sysPrompt }].concat(
        nextList.slice(-8).map(function (m) { return { role: m.isMe ? "user" : "assistant", content: m.text }; })
      );

      global.sendToLLM(
        apiMsgs,
        null,
        function (reply) {
          setIsAiReplying(false);
          var clean = String(reply || "").trim().slice(0, 120) || "这矿洞里倒是藏了不少好东西。";
          setInGameChatMsgs(function (prev) { return prev.concat([{ id: Date.now() + 2, isMe: false, text: clean }]); });
          flashBubble(clean.slice(0, 28));
        },
        function () {
          setIsAiReplying(false);
          setInGameChatMsgs(function (prev) { return prev.concat([{ id: Date.now() + 2, isMe: false, text: "信号有些微弱，专心盯着钩子吧。" }]); });
        }
      );
    };

    var handleUploadAvatar = function (e) {
      var f = e.target && e.target.files && e.target.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = String(reader.result || "");
        setCustomAvatar(res);
        try { global.localStorage.setItem(SAVED_AVATAR_KEY, res); } catch (_) {}
      };
      reader.readAsDataURL(f);
    };

    // 宣纸补给铺商品
    var shopItems = [
      { id: "drink", name: "大力酒", desc: "下关拉拽速度大幅提升", price: 180, bought: hasDrink, icon: iconDrink(React, 20, "#6E4B32"), onBuy: function () { setHasDrink(true); } },
      { id: "book", name: "鉴宝录", desc: "下关蓝晶钻石价值翻倍", price: 240, bought: hasBook, icon: iconBook(React, 20, "#6E4B32"), onBuy: function () { setHasBook(true); } },
      { id: "clover", name: "幸运草", desc: "神秘锦囊更易开出高额现银", price: 150, bought: hasClover, icon: iconClover(React, 20, "#6E4B32"), onBuy: function () { setHasClover(true); } },
      { id: "bomb", name: "雷火弹", desc: "拉到巨石时可一键爆破脱身", price: 120, bought: false, icon: iconBomb(React, 20, "#9E4738"), onBuy: function () { setBombs(function (b) { return b + 1; }); } }
    ];

    var darkPillStyle = {
      display: "inline-flex", alignItems: "center", gap: "4px",
      padding: "5px 9px", borderRadius: "999px",
      background: "rgba(44, 48, 42, 0.76)", backdropFilter: "blur(6px)",
      color: "#FAF6EE", border: "1px solid rgba(255,255,255,0.2)",
      fontSize: "11.5px", fontWeight: "bold", whiteSpace: "nowrap", flexShrink: 0, cursor: "pointer"
    };
    var paperPillStyle = {
      display: "inline-flex", alignItems: "center", gap: "4px",
      padding: "4px 9px", borderRadius: "999px",
      background: "rgba(255, 252, 246, 0.92)", backdropFilter: "blur(6px)",
      color: "#5C4738", border: "1px solid #D4B88A",
      fontSize: "11px", fontWeight: "bold", whiteSpace: "nowrap", flexShrink: 0, cursor: "pointer"
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 250,
          background: "#2A1F17",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif",
          userSelect: "none"
        }
      },
      // 主画布（点击/触屏放钩）
      React.createElement("canvas", {
        ref: canvasRef,
        onPointerDown: function () {
          if (playMode === "manual") triggerShoot();
        },
        style: {
          width: "100%",
          height: "100%",
          maxWidth: "460px",
          objectFit: "contain",
          touchAction: "none",
          cursor: playMode === "manual" ? "pointer" : "default"
        }
      }),

      // ==================== 单一纵向流式防遮挡 HUD（严格遵循 han-minigame-mobile-hud） ====================
      React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            top: "max(10px, env(safe-area-inset-top))",
            left: "10px",
            right: "10px",
            maxWidth: "440px",
            margin: "0 auto",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            pointerEvents: "none",
            zIndex: 100
          }
        },
        // Row 1：左 [退出 + 自玩|TA玩] | 右 [现银/目标 + 倒计时]
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); settleMinerTreasury("中途离矿结算"); if (onBack) onBack(); },
              style: darkPillStyle
            }, iconBack(React, 13, "#FAF6EE"), "退出"),
            React.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: { display: "inline-flex", padding: "2px", borderRadius: "999px", background: "rgba(255,252,246,0.92)", border: "1px solid #D4B88A", flexShrink: 0 }
              },
              React.createElement("button", {
                type: "button",
                onClick: function (e) { e.stopPropagation(); setPlayMode("manual"); },
                style: { padding: "3px 8px", borderRadius: "999px", border: "none", background: playMode === "manual" ? "#4F5D50" : "transparent", color: playMode === "manual" ? "#FFFFFF" : "#5C4738", fontSize: "11px", fontWeight: "bold", whiteSpace: "nowrap", cursor: "pointer" }
              }, "自玩"),
              React.createElement("button", {
                type: "button",
                onClick: function (e) { e.stopPropagation(); setPlayMode("auto"); if (selectedChar) flashBubble("看好了，这一钩交给我。"); },
                style: { padding: "3px 8px", borderRadius: "999px", border: "none", background: playMode === "auto" ? "rgba(196,99,62,0.92)" : "transparent", color: playMode === "auto" ? "#FFF9F0" : "#5C4738", fontSize: "11px", fontWeight: "bold", whiteSpace: "nowrap", cursor: "pointer" }
              }, "TA玩")
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement(
              "div",
              { style: Object.assign({}, darkPillStyle, { background: "rgba(196,99,62,0.92)", color: "#FFF9F0", cursor: "default" }) },
              iconCoin(React, 13, "#FFE58F"),
              React.createElement("span", { style: { color: "#FFE58F" } }, money),
              React.createElement("span", { style: { opacity: 0.8, fontSize: "10px" } }, "/" + targetMoney)
            ),
            React.createElement(
              "div",
              { style: Object.assign({}, darkPillStyle, { cursor: "default", color: timeLeft <= 10 ? "#FFB4A2" : "#FAF6EE" }) },
              iconHourglass(React, 12, timeLeft <= 10 ? "#FFB4A2" : "#FAF6EE"),
              timeLeft + "s"
            ),
            gameState === "PLAYING" && money >= targetMoney && React.createElement(
              "button",
              {
                type: "button",
                onClick: function (e) {
                  e.stopPropagation();
                  playMinerSound("win");
                  setGameState("SHOP");
                },
                style: Object.assign({}, darkPillStyle, {
                  background: "#2F7D4E",
                  color: "#FFFDF7",
                  border: "1px solid #9CD8B0",
                  padding: "4px 9px",
                  fontSize: "11px"
                })
              },
              "提前收工"
            )
          )
        ),

        // Row 2：左 [关卡 + 密探名牌] | 右 [雷火弹 + 小窗 + 重开]
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px", minWidth: 0 } },
            React.createElement(
              "div",
              { style: Object.assign({}, darkPillStyle, { cursor: "default", padding: "4px 8px", fontSize: "11px" }) },
              iconFlag(React, 12, "#E8D5B5"),
              "第" + level + "关"
            ),
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setShowCharModal(true); },
              style: Object.assign({}, paperPillStyle, { maxWidth: "118px", overflow: "hidden" })
            }, renderCharAvatar(React, selectedChar, 18), React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis" } }, selectedChar ? selectedChar.name : "选名士"))
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); triggerUseBomb(); },
              style: Object.assign({}, paperPillStyle, { color: bombs > 0 ? "#9E4738" : "#A69B8D" })
            }, iconBomb(React, 13, bombs > 0 ? "#9E4738" : "#A69B8D"), "×" + bombs),
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setShowInGameChat(!showInGameChat); },
              style: paperPillStyle
            }, iconChat(React, 12, "#5C4738"), "小窗"),
            React.createElement("button", {
              type: "button",
              onClick: function (e) {
                e.stopPropagation();
                setMoney(0);
                setBombs(2);
                startLevel(1, false);
              },
              style: Object.assign({}, paperPillStyle, { padding: "4px 7px" })
            }, iconRefresh(React, 12, "#5C4738"))
          )
        ),

        // Row 3：名士局内短气泡（无遮挡，不吞触控）
        charBubbleText && React.createElement(
          "div",
          {
            style: {
              alignSelf: "flex-end",
              maxWidth: "240px",
              padding: "6px 11px",
              borderRadius: "12px",
              background: "rgba(255,252,246,0.95)",
              border: "1px solid #D4B88A",
              color: "#4B3A2C",
              fontSize: "11.5px",
              lineHeight: "1.45",
              boxShadow: "0 4px 12px rgba(0,0,0,0.18)"
            }
          },
          (selectedChar ? selectedChar.name + "：" : "") + charBubbleText
        )
      ),

      // 底部轻提示
      gameState === "PLAYING" && React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            bottom: "max(14px, env(safe-area-inset-bottom))",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "5px 14px",
            borderRadius: "999px",
            background: "rgba(44,48,42,0.72)",
            color: "#EFE6D8",
            fontSize: "11px",
            whiteSpace: "nowrap",
            pointerEvents: "none"
          }
        },
        playMode === "auto"
          ? ((selectedChar ? selectedChar.name : "名士") + " 正在亲自操钩探宝...")
          : "轻触屏幕放下铁爪 · 钓到重石可点右上雷火弹爆破"
      ),

      // ==================== 选名士 / 自定义头像弹窗 ====================
      showCharModal && React.createElement(
        "div",
        {
          onClick: function () { setShowCharModal(false); },
          style: { position: "fixed", inset: 0, background: "rgba(20,16,12,0.58)", zIndex: 310, display: "flex", flexDirection: "column", justifyContent: "flex-end" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: { width: "100%", maxHeight: "74vh", overflowY: "auto", background: "#FAF6EE", borderTopLeftRadius: "22px", borderTopRightRadius: "22px", padding: "18px", display: "flex", flexDirection: "column", gap: "12px" }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement("div", { style: { fontSize: "15px", fontWeight: "bold", color: "#3A2E24" } }, "选择同行探宝的传讯名士"),
            React.createElement("button", { type: "button", onClick: function () { setShowCharModal(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(94px, 1fr))", gap: "8px" } },
            availableChars.map(function (c) {
              var act = selectedChar && String(selectedChar.id) === String(c.id);
              return React.createElement(
                "button",
                {
                  key: c.id,
                  type: "button",
                  onClick: function () {
                    setSelectedChar(c);
                    setCustomAvatar("");
                    try {
                      global.localStorage.setItem(SAVED_CHAR_KEY, String(c.id));
                      global.localStorage.removeItem(SAVED_AVATAR_KEY);
                    } catch (_) {}
                    setShowCharModal(false);
                    flashBubble("走吧，看看这矿洞里埋了什么好东西。");
                  },
                  style: {
                    padding: "9px 6px",
                    borderRadius: "12px",
                    border: act ? "1.5px solid #9E4738" : "1px solid #E2D6C3",
                    background: act ? "#F6EAE4" : "#FFFFFF",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "5px",
                    cursor: "pointer"
                  }
                },
                renderCharAvatar(React, c, 34),
                React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#3D3025" } }, c.name)
              );
            })
          ),
          React.createElement("input", { ref: fileInputRef, type: "file", accept: "image/*", onChange: handleUploadAvatar, style: { display: "none" } }),
          React.createElement("button", {
            type: "button",
            onClick: function () { fileInputRef.current && fileInputRef.current.click(); },
            style: { padding: "9px", borderRadius: "10px", border: "1px dashed #C7B293", background: "#F3EBDC", color: "#6E4B32", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
          }, "自定义上传矿工头像图片")
        )
      ),

      // ==================== 局内互动小窗（对照木桩训练） ====================
      showInGameChat && React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            position: "fixed",
            right: "12px",
            bottom: "max(54px, env(safe-area-inset-bottom))",
            width: "min(300px, calc(100vw - 24px))",
            height: "280px",
            background: "rgba(252,249,242,0.96)",
            border: "1px solid #D4B88A",
            borderRadius: "16px",
            boxShadow: "0 12px 32px rgba(20,14,8,0.3)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 300
          }
        },
        React.createElement(
          "div",
          { style: { padding: "9px 12px", background: "#EFE5D1", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "12.5px", fontWeight: "bold", color: "#4B3A2C" } },
          React.createElement("span", null, (selectedChar ? selectedChar.name : "同行名士") + " · 矿洞小窗"),
          React.createElement("button", { type: "button", onClick: function () { setShowInGameChat(false); }, style: { background: "none", border: "none", fontSize: "18px", color: "#7B6B58", cursor: "pointer" } }, "×")
        ),
        React.createElement(
          "div",
          { className: "no-scrollbar", style: { flex: 1, overflowY: "auto", padding: "10px", display: "flex", flexDirection: "column", gap: "8px" } },
          inGameChatMsgs.length === 0 && React.createElement("div", { style: { textAlign: "center", color: "#9C8F7E", fontSize: "11.5px", marginTop: "36px" } }, "边探宝边和 TA 说句话吧"),
          inGameChatMsgs.map(function (m) {
            return React.createElement(
              "div",
              {
                key: m.id,
                style: {
                  alignSelf: m.isMe ? "flex-end" : "flex-start",
                  maxWidth: "82%",
                  padding: "7px 10px",
                  borderRadius: "12px",
                  background: m.isMe ? "#4F5D50" : "#FFFFFF",
                  color: m.isMe ? "#FFFFFF" : "#3A2E24",
                  border: m.isMe ? "none" : "1px solid #E2D6C3",
                  fontSize: "12px",
                  lineHeight: "1.45"
                }
              },
              m.text
            );
          }),
          isAiReplying && React.createElement("div", { style: { fontSize: "11px", color: "#9A8C7A" } }, "对方正在回话...")
        ),
        React.createElement(
          "div",
          { style: { padding: "8px", borderTop: "1px solid #E5DAC7", display: "flex", gap: "6px" } },
          React.createElement("input", {
            type: "text",
            value: chatInput,
            onChange: function (e) { setChatInput(e.target.value); },
            onKeyDown: function (e) { if (e.key === "Enter") handleSendInGameChat(); },
            placeholder: "催 TA 一句或夸两句...",
            style: { flex: 1, padding: "6px 9px", borderRadius: "8px", border: "1px solid #D7C9B2", background: "#FFFFFF", fontSize: "12px", outline: "none", fontFamily: "inherit" }
          }),
          React.createElement("button", {
            type: "button",
            disabled: isAiReplying || !chatInput.trim(),
            onClick: handleSendInGameChat,
            style: { padding: "6px 11px", borderRadius: "8px", border: "none", background: "#5C4738", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
          }, "发")
        )
      ),

      // ==================== 过关宣纸补给铺 ====================
      gameState === "SHOP" && React.createElement(
        "div",
        { style: { position: "fixed", inset: 0, background: "rgba(24,18,12,0.72)", zIndex: 320, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
        React.createElement(
          "div",
          { style: { width: "100%", maxWidth: "370px", background: "#FAF6EE", borderRadius: "20px", border: "1.5px solid #D4B88A", padding: "20px", display: "flex", flexDirection: "column", gap: "12px", color: "#3A2E24" } },
          React.createElement("div", { style: { textAlign: "center" } },
            React.createElement("div", { style: { fontSize: "17px", fontWeight: "bold" } }, "第 " + level + " 关满载而归"),
            React.createElement("div", { style: { fontSize: "12px", color: "#7E6C57", marginTop: "4px" } }, "当前现银：" + money + " 铢 · 可购补给备战下关"),
            lastSettledGain > 0 && React.createElement("div", { style: { fontSize: "11px", color: "#3D6B55", fontWeight: "bold", marginTop: "4px" } }, "本关采金 +" + lastSettledGain + " 铢已同步至我的金库与收支明细")
          ),
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
            shopItems.map(function (it) {
              var canBuy = !it.bought && money >= it.price;
              return React.createElement(
                "button",
                {
                  key: it.id,
                  type: "button",
                  disabled: !canBuy,
                  onClick: function () {
                    if (!canBuy) return;
                    setMoney(function (m) { return m - it.price; });
                    settledMoneyRef.current = Math.max(0, (settledMoneyRef.current || 0) - it.price);
                    it.onBuy();
                    playMinerSound("gold", 1.2);
                  },
                  style: {
                    padding: "10px",
                    borderRadius: "12px",
                    border: "1px solid #DFD2BC",
                    background: it.bought ? "#EFE9DC" : "#FFFFFF",
                    opacity: canBuy || it.bought ? 1 : 0.55,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "5px",
                    cursor: canBuy ? "pointer" : "default",
                    textAlign: "center"
                  }
                },
                it.icon,
                React.createElement("div", { style: { fontSize: "12.5px", fontWeight: "bold", color: "#3A2E24" } }, it.name),
                React.createElement("div", { style: { fontSize: "10.5px", color: "#857664", lineHeight: "1.35" } }, it.desc),
                React.createElement("div", { style: { fontSize: "11px", fontWeight: "bold", color: it.bought ? "#5A7D6C" : "#B0653B" } }, it.bought ? "已备妥" : (it.price + " 铢"))
              );
            })
          ),
          React.createElement("button", {
            type: "button",
            onClick: function () { startLevel(level + 1, true); },
            style: { padding: "11px", borderRadius: "12px", border: "none", background: "#4F5D50", color: "#FFFFFF", fontSize: "13px", fontWeight: "bold", cursor: "pointer" }
          }, "深入第 " + (level + 1) + " 关矿脉")
        )
      ),

      // ==================== 结算重来面板 ====================
      gameState === "GAMEOVER" && React.createElement(
        "div",
        { style: { position: "fixed", inset: 0, background: "rgba(24,18,12,0.74)", zIndex: 320, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
        React.createElement(
          "div",
          { style: { width: "100%", maxWidth: "330px", background: "#FAF6EE", borderRadius: "20px", border: "1.5px solid #D4B88A", padding: "22px", textAlign: "center", display: "flex", flexDirection: "column", gap: "12px", color: "#3A2E24" } },
          React.createElement("div", { style: { display: "flex", justifyContent: "center" } }, iconPickaxe(React, 34, "#6E4B32")),
          React.createElement("div", { style: { fontSize: "17px", fontWeight: "bold" } }, "时辰已到 · 差之毫厘"),
          React.createElement("div", { style: { fontSize: "12.5px", color: "#7B6B58" } }, "止步第 " + level + " 关，共获现银 " + money + " / " + targetMoney + " 铢"),
          lastSettledGain > 0 && React.createElement("div", { style: { fontSize: "11px", color: "#3D6B55", fontWeight: "bold" } }, "本局采金 +" + lastSettledGain + " 铢已同步至我的金库与收支明细"),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", marginTop: "4px" } },
            React.createElement("button", {
              type: "button",
              onClick: function () { if (onBack) onBack(); },
              style: { flex: 1, padding: "10px", borderRadius: "10px", border: "1px solid #D4B88A", background: "#FFFFFF", color: "#5C4738", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
            }, "返回修武"),
            React.createElement("button", {
              type: "button",
              onClick: function () {
                settledMoneyRef.current = 0;
                setLastSettledGain(0);
                setMoney(0);
                setBombs(2);
                startLevel(1, false);
              },
              style: { flex: 1, padding: "10px", borderRadius: "10px", border: "none", background: "#4F5D50", color: "#FFFFFF", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
            }, "重整再战")
          )
        )
      )
    );
  }

  return {
    SPRITE_URLS: SPRITE_URLS,
    getLevelConfig: getLevelConfig,
    generateItemsForLevel: generateItemsForLevel,
    computeBestTargetAngle: computeBestTargetAngle,
    isValidSingleCharacter: isValidSingleCharacter,
    trimSpriteToCanvas: trimSpriteToCanvas,
    YellowTurbanMinerApp: YellowTurbanMinerApp
  };
});

