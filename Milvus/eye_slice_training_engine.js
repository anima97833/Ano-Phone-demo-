/**
 * Milvus/eye_slice_training_engine.js
 * 「修武扬文 · 眼力训练（御刃守箱 · 切水果机制）」独立模块化引擎
 *
 * 1:1 对照 眼力训练.jpg、眼力训练-示例.jpg、敌人.png 与 飞刃.png：
 * 1. 多关递进闯关制：第 1 关斩落 18 敌填满顶部「成功」进度条即通关，逐关提升目标与敌速，通关发放金库赏金
 * 2. 切水果御刃物理：精确线段-圆切割判定 + 锋利白色渐细刀光拖尾 + 跟随划动方向实时旋转的 ./飞刃.png
 * 3. 一刀两断特效：沿挥刀角将 ./敌人.png 实时裁切斜劈成两半抛飞，支持 180ms 窗内多连斩额外加分
 * 4. 3 宝箱守护机制：敌人越过安全线即撞毁对应浮岛宝箱并柔边云霭覆盖使其消失，3 宝箱全毁判负
 * 5. 中央祥云站立自定义人物立绘，顶栏严格遵循 han-minigame-mobile-hud（左置避让进度条，全程零 Emoji）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.EyeSliceTrainingEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./眼力训练.jpg";
  var ENEMY_SRC = "./敌人.png";
  var BLADE_SRC = "./飞刃.png";
  var CHAR_IMG_STORAGE_KEY = "milvus_eye_slice_char_img_v1";
  var VAULT_KEY = "farm_coins";

  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 眼力训练.jpg 精准坐标锚点（映射到 360x640）
  var PROG_BAR = { x: 128, y: 54, w: 169, h: 7 };
  var CLOUD_FEET_X = 180;
  var CLOUD_FEET_Y = 442;
  var SAFE_LINE_Y = 468;
  var CHEST_SLOTS = [
    { x: 76, y: 504 },
    { x: 180, y: 504 },
    { x: 284, y: 504 }
  ];
  // 飞刃.png 原始刃尖朝向左下方约 145°（2.53 rad）
  var BLADE_BASE_ANGLE = (145 * Math.PI) / 180;

  var settledSessions = {};

  // ===================== 1. 精确几何：线段与圆相交（高速划屏绝不漏切） =====================
  function segmentIntersectsCircle(x1, y1, x2, y2, cx, cy, r) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) {
      var px = x1 - cx;
      var py = y1 - cy;
      return px * px + py * py <= r * r;
    }
    var t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    var nearX = x1 + t * dx;
    var nearY = y1 + t * dy;
    var distSq = (nearX - cx) * (nearX - cx) + (nearY - cy) * (nearY - cy);
    return distSq <= r * r;
  }

  function getStageConfig(stage) {
    var lv = Math.max(1, Number(stage) || 1);
    return {
      stage: lv,
      targetKills: 18 + (lv - 1) * 6,
      spawnIntervalMs: Math.max(460, 1080 - (lv - 1) * 95),
      minSpeed: 74 + (lv - 1) * 14,
      maxSpeed: 122 + (lv - 1) * 20,
      twinChance: Math.min(0.45, 0.12 + (lv - 1) * 0.07),
      swayChance: Math.min(0.55, 0.22 + (lv - 1) * 0.08),
      baseReward: 8 + (lv - 1) * 4
    };
  }

  // ===================== 2. 轻量 WebAudio 刀光与斩击音效 =====================
  var SoundFX = {
    ctx: null,
    lastWhooshAt: 0,
    ensure: function () {
      if (!this.ctx) {
        var AC = global.AudioContext || global.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    },
    whoosh: function () {
      var nowMs = Date.now();
      if (nowMs - this.lastWhooshAt < 130) return;
      this.lastWhooshAt = nowMs;
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.09);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.095);
      } catch (_) {}
    },
    slice: function (combo) {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var now = ctx.currentTime;
        var baseFreq = 520 + Math.min(8, combo || 1) * 65;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.11);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      } catch (_) {}
    },
    chestBreak: function () {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(58, now + 0.28);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.31);
      } catch (_) {}
    },
    victory: function () {
      var ctx = this.ensure();
      if (!ctx) return;
      try {
        var notes = [523.25, 659.25, 783.99, 1046.5];
        var now = ctx.currentTime;
        for (var i = 0; i < notes.length; i++) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(notes[i], now + i * 0.08);
          gain.gain.setValueAtTime(0.11, now + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.28);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.08);
          osc.stop(now + i * 0.08 + 0.3);
        }
      } catch (_) {}
    }
  };

  // ===================== 3. 金库赏金发放（防重复结算） =====================
  function grantStageReward(sessionId, stage, intactChests) {
    if (settledSessions[sessionId]) return { credited: 0, alreadySettled: true };
    settledSessions[sessionId] = true;

    var cfg = getStageConfig(stage);
    var perfectBonus = intactChests >= 3 ? 6 : 0;
    var totalCoins = cfg.baseReward + perfectBonus;

    var cur = 500;
    try {
      cur = parseInt((global.localStorage && global.localStorage.getItem(VAULT_KEY)) || "500", 10);
      if (!isFinite(cur)) cur = 500;
    } catch (_) {
      cur = 500;
    }
    var next = cur + totalCoins;
    try {
      if (global.localStorage) global.localStorage.setItem(VAULT_KEY, String(next));
    } catch (_) {}

    var source = "修武扬文·眼力训练（第" + cfg.stage + "关" + (perfectBonus ? "·完胜" : "") + "）";
    try {
      if (typeof global.addTransactionRecord === "function") {
        global.addTransactionRecord("income", totalCoins, source);
      } else if (global.localStorage) {
        var list = JSON.parse(global.localStorage.getItem("wallet_transactions") || "[]");
        if (!Array.isArray(list)) list = [];
        list.unshift({ id: Date.now(), type: "income", amount: totalCoins, source: source, timestamp: new Date().toLocaleString() });
        global.localStorage.setItem("wallet_transactions", JSON.stringify(list));
      }
      if (typeof global.dispatchEvent === "function") {
        global.dispatchEvent(new Event("walletTransactionsUpdated"));
      }
    } catch (_) {}

    return { credited: totalCoins, balance: next, perfectBonus: perfectBonus, alreadySettled: false };
  }

  // ===================== 4. React 全屏游戏组件 EyeSlicePage =====================
  function EyeSlicePage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var onBack = props && props.onBack;

    var stagePair = useState(1);
    var stage = stagePair[0];
    var setStage = stagePair[1];

    var phasePair = useState("playing"); // "playing" | "win" | "lose"
    var phase = phasePair[0];
    var setPhase = phasePair[1];

    var statsPair = useState({ score: 0, killed: 0, target: 18, maxCombo: 0, chestsLeft: 3, rewardCoins: 0 });
    var stats = statsPair[0];
    var setStats = statsPair[1];

    var canvasRef = useRef(null);
    var fileInputRef = useRef(null);
    var imgsRef = useRef({ bg: null, enemy: null, blade: null, charImg: null });
    var stateRef = useRef(null);

    function createInitialState(lv) {
      var cfg = getStageConfig(lv);
      return {
        stage: cfg.stage,
        sessionId: "eye_" + cfg.stage + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        cfg: cfg,
        phase: "playing",
        score: 0,
        killed: 0,
        maxCombo: 0,
        chests: [
          { x: CHEST_SLOTS[0].x, y: CHEST_SLOTS[0].y, intact: true, breakAnim: 0 },
          { x: CHEST_SLOTS[1].x, y: CHEST_SLOTS[1].y, intact: true, breakAnim: 0 },
          { x: CHEST_SLOTS[2].x, y: CHEST_SLOTS[2].y, intact: true, breakAnim: 0 }
        ],
        enemies: [],
        halves: [],
        particles: [],
        floatingTexts: [],
        trail: [],
        isSwiping: false,
        activePointerId: null,
        bladeAngle: 0,
        bladeVisibleAlpha: 0,
        bladeX: 180,
        bladeY: 320,
        spawnTimerMs: 380,
        slashBurstCount: 0,
        slashBurstTimerMs: 0,
        charPulseMs: 0,
        shakeMs: 0,
        lastFrameTime: 0
      };
    }

    function startStage(lv) {
      var nextState = createInitialState(lv);
      stateRef.current = nextState;
      setStage(nextState.stage);
      setPhase("playing");
      setStats({
        score: 0,
        killed: 0,
        target: nextState.cfg.targetKills,
        maxCombo: 0,
        chestsLeft: 3,
        rewardCoins: 0
      });
    }

    // 预加载静态资源与自定义人物立绘
    useEffect(function () {
      var bg = new Image();
      bg.src = BG_SRC;
      var en = new Image();
      en.src = ENEMY_SRC;
      var bl = new Image();
      bl.src = BLADE_SRC;
      imgsRef.current.bg = bg;
      imgsRef.current.enemy = en;
      imgsRef.current.blade = bl;

      // 优先读取眼力训练专属立绘，否则兜底读取 settingsStore 的音律立绘
      var savedChar = "";
      try { savedChar = (global.localStorage && global.localStorage.getItem(CHAR_IMG_STORAGE_KEY)) || ""; } catch (_) {}
      if (savedChar) {
        var ci = new Image();
        ci.src = savedChar;
        imgsRef.current.charImg = ci;
      } else if (global.settingsStore && typeof global.settingsStore.getMusicGameCharIdleImage === "function") {
        global.settingsStore.getMusicGameCharIdleImage().then(function (url) {
          if (url) {
            var ci2 = new Image();
            ci2.src = url;
            imgsRef.current.charImg = ci2;
          }
        }).catch(function () {});
      }

      startStage(1);
    }, []);

    // 上传自定义人物立绘（等比压缩至 360px 以内防超出 localStorage 配额）
    function handleCharUpload(ev) {
      var file = ev.target && ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e2) {
        var img = new Image();
        img.onload = function () {
          var maxSide = 360;
          var scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          var w = Math.max(1, Math.round(img.width * scale));
          var h2 = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement("canvas");
          c.width = w;
          c.height = h2;
          c.getContext("2d").drawImage(img, 0, 0, w, h2);
          var outUrl = "";
          try { outUrl = c.toDataURL("image/png"); } catch (_) { outUrl = e2.target.result; }
          var finalImg = new Image();
          finalImg.src = outUrl;
          imgsRef.current.charImg = finalImg;
          try {
            if (global.localStorage) global.localStorage.setItem(CHAR_IMG_STORAGE_KEY, outUrl);
          } catch (_) {}
        };
        img.src = e2.target.result;
      };
      reader.readAsDataURL(file);
    }

      function spawnSliceHalves(st, enemy, sliceAngle) {
        var perpX = -Math.sin(sliceAngle);
        var perpY = Math.cos(sliceAngle);
        for (var side = -1; side <= 1; side += 2) {
          st.halves.push({
            x: enemy.x + perpX * side * 6,
            y: enemy.y + perpY * side * 6,
            vx: perpX * side * (68 + Math.random() * 36) + (Math.random() - 0.5) * 24,
            vy: perpY * side * 38 - 65,
            gravity: 340,
            angle: sliceAngle,
            rot: 0,
            rotSpd: side * (2.6 + Math.random() * 1.6),
            side: side,
            size: enemy.size,
            life: 0.72
          });
        }
        // 青白符光粒子
        for (var p = 0; p < 12; p++) {
          var a = Math.random() * Math.PI * 2;
          var sp = 55 + Math.random() * 140;
          st.particles.push({
            x: enemy.x,
            y: enemy.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 30,
            gravity: 210,
            r: p % 3 === 0 ? 4 : 2.3,
            life: 0.65 + Math.random() * 0.25,
            color: p % 2 === 0 ? "#8CF2F0" : "#FFFFFF"
          });
        }
      }

      // 主游戏循环
    useEffect(function () {
      var canvas = canvasRef.current;
      if (!canvas) return;
      var ctx = canvas.getContext("2d");
      var rafId = 0;

      function spawnEnemy(st) {
        var cfg = st.cfg;
        var intactChests = st.chests.filter(function (c) { return c.intact; });
        var targetChest = intactChests.length > 0
          ? intactChests[Math.floor(Math.random() * intactChests.length)]
          : st.chests[1];
        var startX = 44 + Math.random() * (CANVAS_W - 88);
        var vy = cfg.minSpeed + Math.random() * (cfg.maxSpeed - cfg.minSpeed);
        var hasSway = Math.random() < cfg.swayChance;
        st.enemies.push({
          id: Math.random(),
          x: startX,
          y: -36,
          targetX: targetChest.x + (Math.random() - 0.5) * 34,
          vy: vy,
          swayAmp: hasSway ? (18 + Math.random() * 24) : 0,
          swayFreq: 2.2 + Math.random() * 2.0,
          swayPhase: Math.random() * Math.PI * 2,
          radius: 32,
          size: 62,
          rot: (Math.random() - 0.5) * 0.25,
          rotSpd: (Math.random() - 0.5) * 0.6,
          age: 0,
          sliced: false
        });
      }

      function shatterChest(st, chest) {
        chest.intact = false;
        chest.breakAnim = 1.0;
        st.shakeMs = 280;
        SoundFX.chestBreak();
        for (var p = 0; p < 22; p++) {
          var a = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
          var sp = 60 + Math.random() * 150;
          st.particles.push({
            x: chest.x + (Math.random() - 0.5) * 32,
            y: chest.y + (Math.random() - 0.5) * 16,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 40,
            gravity: 280,
            r: 3 + Math.random() * 2.5,
            life: 0.85,
            color: p % 2 === 0 ? "#7AD696" : "#E6D08A"
          });
        }
        st.floatingTexts.push({
          text: "宝箱失守",
          x: chest.x,
          y: chest.y - 24,
          vy: -36,
          life: 1.0,
          color: "#E05A47"
        });

        var remain = st.chests.filter(function (c) { return c.intact; }).length;
        setStats(function (prev) { return Object.assign({}, prev, { chestsLeft: remain }); });
        if (remain <= 0 && st.phase === "playing") {
          st.phase = "lose";
          setPhase("lose");
        }
      }

      function drawSharpWhiteTrail(st, nowMs) {
        var pts = st.trail;
        if (pts.length < 2) return;
        var leftSide = [];
        var rightSide = [];
        for (var i = 0; i < pts.length; i++) {
          var p = pts[i];
          var ageRatio = 1 - Math.max(0, Math.min(1, (nowMs - p.t) / 175));
          var posRatio = i / (pts.length - 1);
          // 尾部极细 -> 近刃尖最宽 -> 尖端锐利收尖
          var width = Math.sin(posRatio * Math.PI * 0.88) * 7.8 * ageRatio;
          if (i === pts.length - 1) width = 1.2;

          var prev = pts[Math.max(0, i - 1)];
          var next = pts[Math.min(pts.length - 1, i + 1)];
          var dx = next.x - prev.x;
          var dy = next.y - prev.y;
          var len = Math.sqrt(dx * dx + dy * dy) || 1;
          var nx = -dy / len;
          var ny = dx / len;
          leftSide.push({ x: p.x + nx * width, y: p.y + ny * width });
          rightSide.push({ x: p.x - nx * width, y: p.y - ny * width });
        }

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(leftSide[0].x, leftSide[0].y);
        for (var j = 1; j < leftSide.length; j++) ctx.lineTo(leftSide[j].x, leftSide[j].y);
        for (var k = rightSide.length - 1; k >= 0; k--) ctx.lineTo(rightSide[k].x, rightSide[k].y);
        ctx.closePath();

        // 寒光外晕 + 锋利纯白芯
        ctx.shadowColor = "rgba(155, 224, 255, 0.9)";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
        ctx.fill();
        ctx.restore();
      }

      function loop(nowMs) {
        rafId = requestAnimationFrame(loop);
        var st = stateRef.current;
        if (!st) return;
        if (!st.lastFrameTime) st.lastFrameTime = nowMs;
        var dt = Math.min(0.08, (nowMs - st.lastFrameTime) / 1000);
        st.lastFrameTime = nowMs;

        var imgs = imgsRef.current;

        // 逻辑更新
        if (st.phase === "playing") {
          st.spawnTimerMs -= dt * 1000;
          if (st.spawnTimerMs <= 0 && st.enemies.length < 7) {
            spawnEnemy(st);
            if (Math.random() < st.cfg.twinChance && st.enemies.length < 7) {
              spawnEnemy(st);
            }
            st.spawnTimerMs = st.cfg.spawnIntervalMs * (0.82 + Math.random() * 0.36);
          }

          if (st.slashBurstTimerMs > 0) {
            st.slashBurstTimerMs -= dt * 1000;
            if (st.slashBurstTimerMs <= 0) st.slashBurstCount = 0;
          }

          for (var ei = st.enemies.length - 1; ei >= 0; ei--) {
            var en = st.enemies[ei];
            en.age += dt;
            en.y += en.vy * dt;
            // 柔和向目标宝箱靠拢 + 可选左右飘忽
            en.x += (en.targetX - en.x) * Math.min(1, dt * 0.55);
            if (en.swayAmp > 0) {
              en.x += Math.cos(en.age * en.swayFreq + en.swayPhase) * en.swayAmp * dt * 1.4;
            }
            en.x = Math.max(30, Math.min(CANVAS_W - 30, en.x));
            en.rot += en.rotSpd * dt;

            if (en.y >= SAFE_LINE_Y) {
              st.enemies.splice(ei, 1);
              // 寻找最近的一座尚存宝箱撞毁
              var nearest = null;
              var bestDist = 99999;
              for (var ci = 0; ci < st.chests.length; ci++) {
                if (!st.chests[ci].intact) continue;
                var d = Math.abs(st.chests[ci].x - en.x);
                if (d < bestDist) { bestDist = d; nearest = st.chests[ci]; }
              }
              if (nearest) shatterChest(st, nearest);
            }
          }
        }

        if (st.charPulseMs > 0) st.charPulseMs = Math.max(0, st.charPulseMs - dt * 1000);
        if (st.shakeMs > 0) st.shakeMs = Math.max(0, st.shakeMs - dt * 1000);
        if (!st.isSwiping && st.bladeVisibleAlpha > 0) {
          st.bladeVisibleAlpha = Math.max(0, st.bladeVisibleAlpha - dt * 5.2);
        }

        // 清理过期拖尾点
        while (st.trail.length > 0 && nowMs - st.trail[0].t > 175) {
          st.trail.shift();
        }

        // 开始绘制
        ctx.save();
        ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        if (st.shakeMs > 0) {
          var mag = (st.shakeMs / 280) * 5.5;
          ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
        }

        // 1. 背景 眼力训练.jpg
        if (imgs.bg && imgs.bg.complete && imgs.bg.naturalWidth > 0) {
          ctx.drawImage(imgs.bg, 0, 0, CANVAS_W, CANVAS_H);
        } else {
          var bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
          bgGrad.addColorStop(0, "#75A8D6");
          bgGrad.addColorStop(0.7, "#C8E1ED");
          bgGrad.addColorStop(1, "#EDF5EC");
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        }

        // 2. 顶部「成功」进度条填充
        var progRatio = Math.max(0, Math.min(1, st.killed / Math.max(1, st.cfg.targetKills)));
        if (progRatio > 0) {
          ctx.save();
          var fillW = Math.max(6, PROG_BAR.w * progRatio);
          var pGrad = ctx.createLinearGradient(PROG_BAR.x, 0, PROG_BAR.x + PROG_BAR.w, 0);
          pGrad.addColorStop(0, "#7EE8D8");
          pGrad.addColorStop(0.65, "#C7F4B4");
          pGrad.addColorStop(1, "#FFE48A");
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(PROG_BAR.x, PROG_BAR.y, fillW, PROG_BAR.h, 4) : ctx.rect(PROG_BAR.x, PROG_BAR.y, fillW, PROG_BAR.h);
          ctx.fill();
          ctx.restore();
        }

        // 3. 已毁宝箱的柔边云雾遮罩（让原背景绿宝箱干干净净消失）
        for (var chIdx = 0; chIdx < st.chests.length; chIdx++) {
          var ch = st.chests[chIdx];
          if (!ch.intact) {
            if (ch.breakAnim > 0) ch.breakAnim = Math.max(0, ch.breakAnim - dt * 2.5);
            ctx.save();
            var mistGrad = ctx.createRadialGradient(ch.x, ch.y, 8, ch.x, ch.y, 40);
            mistGrad.addColorStop(0, "rgba(232, 245, 240, 0.98)");
            mistGrad.addColorStop(0.65, "rgba(222, 238, 236, 0.94)");
            mistGrad.addColorStop(1, "rgba(218, 236, 238, 0.0)");
            ctx.fillStyle = mistGrad;
            ctx.beginPath();
            ctx.ellipse(ch.x, ch.y - 2, 38, 25, 0, 0, Math.PI * 2);
            ctx.fill();

            // 残留淡淡石台平顶线，保留浮岛空台感
            ctx.strokeStyle = "rgba(130, 156, 168, 0.45)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(ch.x, ch.y + 13, 24, 4.5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 4. 中央祥云人物立绘
        var cImg = imgs.charImg;
        if (cImg && cImg.complete && cImg.naturalWidth > 0) {
          var aspect = cImg.naturalWidth / cImg.naturalHeight;
          var targetH = 114;
          var targetW = Math.min(138, targetH * aspect);
          var actualH = targetW / aspect;
          var hop = st.charPulseMs > 0 ? -Math.sin((st.charPulseMs / 240) * Math.PI) * 6 : 0;
          ctx.save();
          if (st.charPulseMs > 0) {
            ctx.shadowColor = "rgba(180, 240, 255, 0.72)";
            ctx.shadowBlur = 12;
          }
          ctx.drawImage(cImg, CLOUD_FEET_X - targetW / 2, CLOUD_FEET_Y - actualH + hop, targetW, actualH);
          ctx.restore();
        }

        // 5. 敌人 ./敌人.png
        for (var eIdx = 0; eIdx < st.enemies.length; eIdx++) {
          var enemy = st.enemies[eIdx];
          ctx.save();
          ctx.translate(enemy.x, enemy.y);
          ctx.rotate(enemy.rot);
          if (imgs.enemy && imgs.enemy.complete && imgs.enemy.naturalWidth > 0) {
            ctx.drawImage(imgs.enemy, -enemy.size / 2, -enemy.size / 2, enemy.size, enemy.size);
          } else {
            ctx.fillStyle = "#564A76";
            ctx.beginPath();
            ctx.arc(0, 0, 24, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // 6. 被一刀两断斜劈飞散的敌人半身
        for (var hi = st.halves.length - 1; hi >= 0; hi--) {
          var hf = st.halves[hi];
          hf.vy += hf.gravity * dt;
          hf.x += hf.vx * dt;
          hf.y += hf.vy * dt;
          hf.rot += hf.rotSpd * dt;
          hf.life -= dt;
          if (hf.life <= 0) {
            st.halves.splice(hi, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, hf.life * 1.4));
          ctx.translate(hf.x, hf.y);
          ctx.rotate(hf.angle + hf.rot);
          ctx.beginPath();
          if (hf.side < 0) ctx.rect(-hf.size, -hf.size, hf.size * 2, hf.size);
          else ctx.rect(-hf.size, 0, hf.size * 2, hf.size);
          ctx.clip();
          if (imgs.enemy && imgs.enemy.complete && imgs.enemy.naturalWidth > 0) {
            ctx.drawImage(imgs.enemy, -hf.size / 2, -hf.size / 2, hf.size, hf.size);
          }
          ctx.restore();
        }

        // 7. 切水果锋利白色拖尾 + 前端旋转 ./飞刃.png
        drawSharpWhiteTrail(st, nowMs);
        if (st.bladeVisibleAlpha > 0.02 && imgs.blade && imgs.blade.complete && imgs.blade.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha = st.bladeVisibleAlpha;
          ctx.translate(st.bladeX, st.bladeY);
          ctx.rotate(st.bladeAngle - BLADE_BASE_ANGLE);
          ctx.shadowColor = "rgba(180, 232, 255, 0.85)";
          ctx.shadowBlur = 10;
          ctx.drawImage(imgs.blade, -26, -21, 52, 42);
          ctx.restore();
        }

        // 8. 粒子与连斩漂浮字
        for (var pi = st.particles.length - 1; pi >= 0; pi--) {
          var pt = st.particles[pi];
          pt.vy += (pt.gravity || 200) * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt * 1.4;
          if (pt.life <= 0) {
            st.particles.splice(pi, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r || 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        for (var fi = st.floatingTexts.length - 1; fi >= 0; fi--) {
          var ft = st.floatingTexts[fi];
          ft.y += (ft.vy || -38) * dt;
          ft.life -= dt * 1.15;
          if (ft.life <= 0) {
            st.floatingTexts.splice(fi, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.3));
          ctx.font = 'bold 19px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(255,255,255,0.92)";
          ctx.fillStyle = ft.color;
          ctx.strokeText(ft.text, ft.x, ft.y);
          ctx.fillText(ft.text, ft.x, ft.y);
          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
      return function () { cancelAnimationFrame(rafId); };
    }, []);

    function toCanvasPoint(ev) {
      var canvas = canvasRef.current;
      if (!canvas) return null;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return {
        x: ((ev.clientX - rect.left) / rect.width) * CANVAS_W,
        y: ((ev.clientY - rect.top) / rect.height) * CANVAS_H
      };
    }

    function processSlashSegment(x1, y1, x2, y2) {
      var st = stateRef.current;
      if (!st || st.phase !== "playing") return;

      var dx = x2 - x1;
      var dy = y2 - y1;
      var moveDist = Math.sqrt(dx * dx + dy * dy);
      if (moveDist > 5) {
        st.bladeAngle = Math.atan2(dy, dx);
        if (moveDist > 16) SoundFX.whoosh();
      }

      for (var i = st.enemies.length - 1; i >= 0; i--) {
        var en = st.enemies[i];
        if (en.sliced) continue;
        if (segmentIntersectsCircle(x1, y1, x2, y2, en.x, en.y, en.radius + 6)) {
          en.sliced = true;
          st.enemies.splice(i, 1);
          st.killed += 1;
          st.slashBurstCount += 1;
          st.slashBurstTimerMs = 200;
          if (st.slashBurstCount > st.maxCombo) st.maxCombo = st.slashBurstCount;

          var bonus = st.slashBurstCount >= 2 ? st.slashBurstCount * 120 : 0;
          st.score += 100 + bonus;
          st.charPulseMs = 240;

          var sliceAng = moveDist > 2 ? Math.atan2(dy, dx) : -0.45;
          spawnSliceHalves(st, en, sliceAng);
          SoundFX.slice(st.slashBurstCount);

          if (st.slashBurstCount >= 2) {
            var label = st.slashBurstCount >= 4 ? "绝影连斩" : (st.slashBurstCount === 3 ? "三连斩" : "双连斩");
            st.floatingTexts.push({ text: label + " +" + (100 + bonus), x: en.x, y: en.y - 16, vy: -46, life: 0.95, color: "#FF9800" });
          } else {
            st.floatingTexts.push({ text: "斩 +100", x: en.x, y: en.y - 14, vy: -36, life: 0.72, color: "#2D6F7D" });
          }

          var intactCount = st.chests.filter(function (c) { return c.intact; }).length;
          if (st.killed >= st.cfg.targetKills && st.phase === "playing") {
            st.phase = "win";
            SoundFX.victory();
            var rewardRes = grantStageReward(st.sessionId, st.stage, intactCount);
            setStats({
              score: st.score,
              killed: st.killed,
              target: st.cfg.targetKills,
              maxCombo: st.maxCombo,
              chestsLeft: intactCount,
              rewardCoins: rewardRes.credited || 0
            });
            setPhase("win");
          } else {
            setStats({
              score: st.score,
              killed: st.killed,
              target: st.cfg.targetKills,
              maxCombo: st.maxCombo,
              chestsLeft: intactCount,
              rewardCoins: 0
            });
          }
        }
      }
    }

    function handlePointerDown(ev) {
      var st = stateRef.current;
      if (!st || st.phase !== "playing") return;
      var pt = toCanvasPoint(ev);
      if (!pt) return;
      SoundFX.ensure();
      st.isSwiping = true;
      st.activePointerId = ev.pointerId;
      st.bladeX = pt.x;
      st.bladeY = pt.y;
      st.bladeVisibleAlpha = 1;
      st.trail.push({ x: pt.x, y: pt.y, t: performance.now() });
      processSlashSegment(pt.x, pt.y, pt.x + 0.1, pt.y + 0.1);
    }

    function handlePointerMove(ev) {
      var st = stateRef.current;
      if (!st || !st.isSwiping || st.phase !== "playing") return;
      if (st.activePointerId !== null && ev.pointerId !== st.activePointerId) return;
      var pt = toCanvasPoint(ev);
      if (!pt) return;
      var prevX = st.bladeX;
      var prevY = st.bladeY;
      st.bladeX = pt.x;
      st.bladeY = pt.y;
      st.bladeVisibleAlpha = 1;
      st.trail.push({ x: pt.x, y: pt.y, t: performance.now() });
      if (st.trail.length > 18) st.trail.shift();
      processSlashSegment(prevX, prevY, pt.x, pt.y);
    }

    function handlePointerUp(ev) {
      var st = stateRef.current;
      if (!st) return;
      if (st.activePointerId === null || ev.pointerId === st.activePointerId) {
        st.isSwiping = false;
        st.activePointerId = null;
      }
    }

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      height: "28px",
      padding: "0 9px",
      borderRadius: "999px",
      background: "rgba(38, 52, 64, 0.72)",
      backdropFilter: "blur(6px)",
      WebkitBackdropFilter: "blur(6px)",
      color: "#F7F4EC",
      border: "1px solid rgba(255,255,255,0.28)",
      fontSize: "11px",
      fontWeight: 700,
      whiteSpace: "nowrap",
      cursor: "pointer"
    };

    return h(
      "div",
      {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 320,
          background: "#6EA2D1",
          overflow: "hidden",
          overscrollBehavior: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          touchAction: "none"
        }
      },
      h("canvas", {
        ref: canvasRef,
        width: CANVAS_W,
        height: CANVAS_H,
        style: { width: "100%", height: "100%", display: "block", touchAction: "none" },
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerUp: handlePointerUp,
        onPointerCancel: handlePointerUp,
        onPointerLeave: handlePointerUp
      }),
      h("input", {
        ref: fileInputRef,
        type: "file",
        accept: "image/*",
        style: { display: "none" },
        onChange: handleCharUpload
      }),

      // 顶部流式左置 HUD（完全避让背景顶部右侧的「成功」进度条，零 Emoji）
      h(
        "div",
        {
          style: {
            position: "absolute",
            top: "max(10px, env(safe-area-inset-top))",
            left: "10px",
            display: "flex",
            flexDirection: "column",
            gap: "5px",
            zIndex: 30,
            pointerEvents: "none"
          }
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "5px", pointerEvents: "auto" } },
          h(
            "button",
            {
              type: "button",
              onPointerDown: function (e) { e.stopPropagation(); },
              onClick: function (e) { e.stopPropagation(); if (onBack) onBack(); },
              style: Object.assign({}, pillStyle, { width: "28px", padding: 0, justifyContent: "center" }),
              title: "返回修武扬文"
            },
            h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" },
              h("path", { d: "M15 18l-6-6 6-6" })
            )
          ),
          h(
            "button",
            {
              type: "button",
              onPointerDown: function (e) { e.stopPropagation(); },
              onClick: function (e) { e.stopPropagation(); if (fileInputRef.current) fileInputRef.current.click(); },
              style: pillStyle,
              title: "更换祥云立绘"
            },
            h("svg", { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
              h("circle", { cx: 12, cy: 8, r: 4 }),
              h("path", { d: "M5 20a7 7 0 0 1 14 0" })
            ),
            "立绘"
          ),
          h(
            "button",
            {
              type: "button",
              onPointerDown: function (e) { e.stopPropagation(); },
              onClick: function (e) { e.stopPropagation(); startStage(stage); },
              style: Object.assign({}, pillStyle, { width: "28px", padding: 0, justifyContent: "center" }),
              title: "重新开始本关"
            },
            h("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
              h("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
              h("polyline", { points: "21 3 21 9 15 9" })
            )
          )
        ),
        h(
          "div",
          {
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "3px 9px",
              borderRadius: "999px",
              background: "rgba(250, 246, 238, 0.86)",
              border: "1px solid rgba(154, 184, 200, 0.65)",
              color: "#2C4554",
              fontSize: "11px",
              fontWeight: 700,
              alignSelf: "flex-start"
            }
          },
          "第" + stage + "关 · " + stats.killed + "/" + stats.target + " · 得分 " + stats.score
        )
      ),

      // 胜负结算弹窗
      (phase === "win" || phase === "lose") && h(
        "div",
        {
          onPointerDown: function (e) { e.stopPropagation(); },
          style: {
            position: "absolute",
            inset: 0,
            zIndex: 60,
            background: "rgba(20, 32, 44, 0.62)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px"
          }
        },
        h(
          "div",
          {
            style: {
              width: "100%",
              maxWidth: "316px",
              borderRadius: "18px",
              background: "#FAF6EE",
              border: "1.5px solid #C8B598",
              boxShadow: "0 18px 40px rgba(0,0,0,0.32)",
              padding: "20px 18px",
              textAlign: "center",
              color: "#3A3128"
            }
          },
          h("div", { style: { fontSize: "18px", fontWeight: 800, color: phase === "win" ? "#2E6A62" : "#A64438", marginBottom: "6px" } },
            phase === "win" ? ("第 " + stage + " 关 · 眼力大成") : ("第 " + stage + " 关 · 宝箱失守")
          ),
          h("div", { style: { fontSize: "12px", color: "#766756", marginBottom: "14px" } },
            phase === "win"
              ? ("斩落 " + stats.killed + " 敌 ｜ 留存宝箱 " + stats.chestsLeft + "/3 ｜ 最高连斩 " + stats.maxCombo)
              : ("已斩落 " + stats.killed + "/" + stats.target + " 敌，再接再厉护住浮岛宝箱")
          ),
          h("div", { style: { fontSize: "26px", fontWeight: 800, color: "#4D695E", marginBottom: "10px" } }, stats.score + " 分"),
          phase === "win" && stats.rewardCoins > 0 && h(
            "div",
            {
              style: {
                display: "inline-block",
                padding: "4px 12px",
                borderRadius: "999px",
                background: "#EFE6D2",
                color: "#8A5628",
                fontSize: "12px",
                fontWeight: 700,
                marginBottom: "14px"
              }
            },
            "金库赏金 +" + stats.rewardCoins + " 钱币（已记入账单）"
          ),
          h(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "8px" } },
            phase === "win"
              ? h(
                  "button",
                  {
                    type: "button",
                    onClick: function () { startStage(stage + 1); },
                    style: {
                      height: "38px",
                      borderRadius: "999px",
                      border: "none",
                      background: "linear-gradient(135deg, #4B7C78 0%, #376168 100%)",
                      color: "#FFFDF7",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "进入第 " + (stage + 1) + " 关"
                )
              : h(
                  "button",
                  {
                    type: "button",
                    onClick: function () { startStage(stage); },
                    style: {
                      height: "38px",
                      borderRadius: "999px",
                      border: "none",
                      background: "linear-gradient(135deg, #B85242 0%, #993D30 100%)",
                      color: "#FFFDF7",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "重新挑战本关"
                ),
            h(
              "button",
              {
                type: "button",
                onClick: function () { if (onBack) onBack(); },
                style: {
                  height: "34px",
                  borderRadius: "999px",
                  border: "1px solid #D4C5AE",
                  background: "#F4EFE4",
                  color: "#6A5C4D",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer"
                }
              },
              "返回修武扬文"
            )
          )
        )
      )
    );
  }

  return {
    EyeSlicePage: EyeSlicePage,
    segmentIntersectsCircle: segmentIntersectsCircle,
    getStageConfig: getStageConfig,
    grantStageReward: grantStageReward
  };
});

