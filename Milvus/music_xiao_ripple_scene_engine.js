/**
 * Milvus/music_xiao_ripple_scene_engine.js
 * 修武扬文 · 音律训练 第二场景「水榭玉箫 · 单波慢扩 · 手绘 SVG 静符」独立引擎
 *
 * 核心体验（1:1 贴合 音律1.jpg & 音律1-示例.jpg）：
 * 1. 单波慢扩、一完再起：全场始终只有 1 道缓慢舒展的水波纹扫描线，从玉箫吹口圆心缓缓扩至外环并彻底消散（含短暂留白呼吸）后，才会生出下一道波纹。
 * 2. 音符静止且从无到有：短/长音符固定在圆盘指定坐标，水波抵达前经历「从无到有」的柔和绽放浮现过程（opacity 0->1、scale 0.28->1 缓动成形），波纹扫过时按下即可得分。
 * 3. 全手绘矢量 SVG 音符：短音符（手绘青果 + 叶柄）与长音符头（手绘珊瑚朱桃 + 碧叶）均由手绘风 SVG 矢量预渲染，长音符附带暖橘双射线扇形水彩光带。
 * 4. 顶部水榭月洞门居中绘制人物立绘，右上角原位绘制最高连击与当前得分，全程零 Emoji。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MusicXiaoRippleSceneEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./音律1.jpg";
  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 音律1.jpg (1200x2664) 顶对齐等比裁切至 1200x2133 -> 360x640，圆盘 100% 正圆
  var CENTER_X = 180;
  var CENTER_Y = 480;
  var R_SPAWN = 14;
  var R_MAX = 144;
  var R_SPAN = R_MAX - R_SPAWN; // 130px

  // 单波慢扩节律：单道水波耗时 3.2s 缓缓扩完，彻底消散后留白 0.35s 再起下一道波纹
  var SWEEP_SEC = 3.2;
  var REST_SEC = 0.35;
  var CYCLE_SEC = SWEEP_SEC + REST_SEC; // 3.55s 完整一轮
  var WAVE_SPEED = R_SPAN / SWEEP_SEC;  // ~40.6 px/s 舒缓水波速
  var PREVIEW_SEC = 1.35;               // 提前 1.35s 开始从无到有绽放浮现
  var BLOOM_SEC = 0.72;                 // 从无到有成形耗时 0.72s
  var FREEPLAY_HIT_X = 325;
  var FREEPLAY_SPEED = 250;

  // 7 条扇区角度（度，避开底部 72°~108° 玉箫箫身）
  var LANE_ANGLES_DEG = [130, 176, 222, 270, 318, 4, 50];
  var LANE_ANGLES_RAD = LANE_ANGLES_DEG.map(function (d) { return (d * Math.PI) / 180; });
  var SECTOR_HALF_RAD = (16 * Math.PI) / 180;

  // ===================== 简约透明 · 线条为主的手绘古风 SVG 音符 =====================
  // 短音符：通透青黛细线双环 + 极简八分音符线描
  var SVG_TAP_LINE =
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">' +
      '<circle cx="48" cy="48" r="34" fill="rgba(255,253,248,0.22)" stroke="#5C7A6E" stroke-width="2.2"/>' +
      '<path d="M22 36 A30 30 0 0 1 68 24 M74 58 A30 30 0 0 1 28 71" fill="none" stroke="rgba(92,122,110,0.52)" stroke-width="1.3" stroke-linecap="round"/>' +
      '<path d="M46 60 V33 L62 29 V36 L46 40" fill="none" stroke="#456156" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<ellipse cx="41.5" cy="60.5" rx="6" ry="4.5" transform="rotate(-16 41.5 60.5)" fill="rgba(92,122,110,0.16)" stroke="#456156" stroke-width="2.3"/>' +
    '</svg>';

  // 长音符头：通透暖朱金细线菱环 + 极简双音符/律动线描
  var SVG_HOLD_LINE =
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">' +
      '<circle cx="48" cy="48" r="35" fill="rgba(255,248,240,0.24)" stroke="#C26A48" stroke-width="2.2"/>' +
      '<polygon points="48,17 79,48 48,79 17,48" fill="none" stroke="rgba(194,106,72,0.45)" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<circle cx="48" cy="48" r="24" fill="none" stroke="rgba(194,106,72,0.58)" stroke-width="1.3" stroke-dasharray="6 5"/>' +
      '<path d="M41 58 V37 L57 34 V54" fill="none" stroke="#A84F32" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="37.5" cy="58.5" r="4.2" fill="rgba(194,106,72,0.16)" stroke="#A84F32" stroke-width="2.1"/>' +
      '<circle cx="53.5" cy="54.5" r="4.2" fill="rgba(194,106,72,0.16)" stroke="#A84F32" stroke-width="2.1"/>' +
    '</svg>';

  var bgImg = null;
  var bgLoaded = false;
  var tapSvgImg = null;
  var holdSvgImg = null;

  var runtime = {
    clockSec: 0,
    activePointers: {},
    hitRipples: [],
    holdTickAccum: 0
  };

  function ensureAssetsLoaded() {
    if (typeof global.Image !== "function") return;
    if (!bgImg) {
      bgImg = new global.Image();
      bgImg.onload = function () { bgLoaded = true; };
      bgImg.onerror = function () { bgLoaded = false; };
      bgImg.src = BG_SRC;
    }
    if (!tapSvgImg) {
      tapSvgImg = new global.Image();
      tapSvgImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(SVG_TAP_LINE);
    }
    if (!holdSvgImg) {
      holdSvgImg = new global.Image();
      holdSvgImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(SVG_HOLD_LINE);
    }
  }

  function resetTransientState() {
    runtime.clockSec = 0;
    runtime.activePointers = {};
    runtime.hitRipples = [];
    runtime.holdTickAccum = 0;
  }

  function getLaneAngle(lane) {
    var idx = Math.max(0, Math.min(LANE_ANGLES_RAD.length - 1, Number(lane) || 0));
    return LANE_ANGLES_RAD[idx];
  }

  // 单波慢扩状态：返回 { active, r, norm, cycleIndex, localT }；在 REST_SEC 留白期间 active=false（彻底消散后再起新波）
  function getSingleWaveState(tSec) {
    var safeT = Math.max(0, Number(tSec) || 0);
    var cycleIndex = Math.floor(safeT / CYCLE_SEC);
    var localT = safeT - cycleIndex * CYCLE_SEC;
    if (localT >= SWEEP_SEC) {
      return { active: false, r: R_MAX, norm: 1, cycleIndex: cycleIndex, localT: localT };
    }
    var norm = localT / SWEEP_SEC;
    return {
      active: true,
      r: R_SPAWN + norm * R_SPAN,
      norm: norm,
      cycleIndex: cycleIndex,
      localT: localT
    };
  }

  function getCurrentTimeSec(state, audioCtx) {
    if (state && state.customMode && audioCtx) {
      var offsetSec = (global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs().offsetMs || 0 : 0) / 1000;
      return Math.max(0, audioCtx.currentTime - (state.startTime || 0) + offsetSec);
    }
    return runtime.clockSec;
  }

  // 一次性锁定音符的静止极坐标，确保与单道慢速波纹线在 hitTime 时刻精准重合
  function ensureStationaryLayout(note, state, curTimeSec) {
    if (note._xiaoInit) return;

    var hitTime = 0;
    if (state.customMode && typeof note.time === "number" && isFinite(note.time)) {
      hitTime = note.time;
    } else {
      var remainSec = Math.max(0.85, (FREEPLAY_HIT_X - (note.x || 0)) / FREEPLAY_SPEED);
      hitTime = curTimeSec + remainSec;
    }

    // 计算该时刻单道水波纹所处的半径；若落在留白期或太贴近圆心，则平滑落到最近波纹有效区间
    var ws = getSingleWaveState(hitTime);
    var minLocalT = note.type === "hold" ? 0.55 : 0.65; // r >= ~36..40px
    var maxLocalT = note.type === "hold" ? (SWEEP_SEC - 0.85) : (SWEEP_SEC - 0.22);

    var targetR;
    if (ws.active && ws.localT >= minLocalT && ws.localT <= maxLocalT) {
      targetR = ws.r;
    } else if (!state.customMode) {
      // 自由模式：微调命中时刻到单波舒适中环，让波纹与音符 100% 重合
      var nextCycle = ws.localT > maxLocalT ? (ws.cycleIndex + 1) : ws.cycleIndex;
      var clampedLocal = Math.max(minLocalT, Math.min(maxLocalT, ws.active ? ws.localT : minLocalT));
      hitTime = nextCycle * CYCLE_SEC + clampedLocal;
      targetR = R_SPAWN + (clampedLocal / SWEEP_SEC) * R_SPAN;
    } else {
      // 导入音频/简谱模式：保持精确节拍时间，仅将视觉半径夹在舒适可视环上
      var clampedNorm = Math.max(0.24, Math.min(0.92, ws.active ? ws.norm : 0.92));
      targetR = R_SPAWN + clampedNorm * R_SPAN;
    }

    var durSec = 0;
    var endR = targetR;
    if (note.type === "hold") {
      durSec = Number(note.durationSec) || ((Number(note.length) || 170) / FREEPLAY_SPEED);
      durSec = Math.max(0.45, Math.min(1.4, durSec));
      var maxPossibleR = R_MAX - 4;
      endR = Math.min(maxPossibleR, targetR + durSec * WAVE_SPEED);
      durSec = Math.max(0.32, (endR - targetR) / WAVE_SPEED);
    }

    var angle = getLaneAngle(note.lane);
    note._xiaoInit = true;
    note._xiaoHitTime = hitTime;
    note._xiaoEndTime = hitTime + durSec;
    note._xiaoR = targetR;
    note._xiaoEndR = endR;
    note._xiaoAngle = angle;
    note._xiaoX = CENTER_X + Math.cos(angle) * targetR;
    note._xiaoY = CENTER_Y + Math.sin(angle) * targetR;
  }

  function spawnLocalHitSplash(x, y, color) {
    runtime.hitRipples.push({
      x: x,
      y: y,
      r: 12,
      maxR: 48,
      alpha: 0.95,
      color: color || "#FFD54F"
    });
  }

  // 「大珠小珠落玉盘」：判定文字沿径向向外蹦跳（带抛物线重力与初弹缩放）+ 伴随大小玉珠弹跳
  function spawnPearlJudgment(state, text, x, y, angle, color, opts) {
    var o = opts || {};
    var jitter = (Math.random() - 0.5) * 0.55;
    var launchAng = (typeof angle === "number" ? angle : -Math.PI / 2) + jitter;
    var speed = o.mini ? (44 + Math.random() * 24) : (68 + Math.random() * 32);
    state.floatingTexts.push({
      text: text,
      x: x,
      y: y,
      vx: Math.cos(launchAng) * speed,
      vy: Math.sin(launchAng) * speed - (o.mini ? 48 : 76),
      gravity: o.mini ? 185 : 235,
      age: 0,
      life: o.mini ? 0.68 : 0.96,
      maxLife: o.mini ? 0.68 : 0.96,
      color: color || "#FFCA28",
      baseScale: o.mini ? 0.76 : 1.0,
      isPearl: true
    });

    // 伴随「大珠小珠」微粒向外抛射弹落
    var beadCount = o.mini ? 5 : 12;
    for (var b = 0; b < beadCount; b++) {
      var bAng = launchAng + (Math.random() - 0.5) * 1.4;
      var bSpd = 55 + Math.random() * (o.mini ? 75 : 130);
      state.particles.push({
        x: x,
        y: y,
        vx: Math.cos(bAng) * bSpd,
        vy: Math.sin(bAng) * bSpd - (35 + Math.random() * 55),
        gravity: 240,
        radius: b % 3 === 0 ? 4.2 : 2.3, // 大珠 + 小珠错落
        life: 0.75 + Math.random() * 0.35,
        color: b % 2 === 0 ? (color || "#FFCA28") : "#FFF7DF"
      });
    }
  }

  function easeOutBack(t) {
    var c1 = 1.35;
    var c3 = c1 + 1;
    var p = Math.max(0, Math.min(1, t)) - 1;
    return 1 + c3 * p * p * p + c1 * p * p;
  }

  // ===================== 1. 场景与手绘 SVG 静符绘制 =====================
  function drawBackground(ctx) {
    ensureAssetsLoaded();
    if (bgImg && bgLoaded && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
      var sw = bgImg.naturalWidth;
      var idealSh = Math.round(sw * (CANVAS_H / CANVAS_W));
      var sh = Math.min(bgImg.naturalHeight, idealSh);
      ctx.drawImage(bgImg, 0, 0, sw, sh, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      var grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      grad.addColorStop(0, "#B8C4D8");
      grad.addColorStop(0.45, "#DCE0EE");
      grad.addColorStop(1, "#F6EFE2");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.save();
      ctx.strokeStyle = "rgba(180, 170, 152, 0.35)";
      ctx.lineWidth = 1.2;
      [44, 78, 112, R_MAX].forEach(function (rad) {
        ctx.beginPath();
        ctx.arc(CENTER_X, CENTER_Y, rad, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  function drawPavilionCharacter(ctx, imgs, state) {
    if (!imgs) return;
    var isPlayingPose = state.charActiveTimer > 0;
    var currImg = isPlayingPose ? (imgs.charActive || imgs.charIdle) : imgs.charIdle;
    if (!currImg || !(currImg.complete || currImg.naturalWidth)) return;

    var nw = currImg.naturalWidth || 120;
    var nh = currImg.naturalHeight || 150;
    var aspect = nw / nh;
    var targetH = 148;
    var targetW = Math.min(185, targetH * aspect);
    var actualH = targetW / aspect;

    var bounceY = isPlayingPose ? -Math.sin(Math.min(1, state.charActiveTimer / 300) * Math.PI) * 5 : 0;
    var drawX = CENTER_X - targetW / 2;
    var drawY = 204 - actualH + bounceY;

    ctx.save();
    if (isPlayingPose) {
      ctx.shadowColor = "rgba(255, 224, 130, 0.55)";
      ctx.shadowBlur = 14;
    }
    ctx.drawImage(currImg, drawX, drawY, targetW, actualH);
    ctx.restore();
  }

  function drawEmbeddedScoreboard(ctx, state) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = 'bold 17px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 250, 240, 0.88)";
    ctx.fillStyle = "#8C3B2B";
    var comboStr = String(state.maxCombo || 0);
    ctx.strokeText(comboStr, 319, 114);
    ctx.fillText(comboStr, 319, 114);

    ctx.font = 'bold 16px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.fillStyle = "#5C3D2E";
    var scoreStr = String(state.score || 0);
    ctx.strokeText(scoreStr, 319, 152);
    ctx.fillText(scoreStr, 319, 152);
    ctx.restore();
  }

  // 全场唯一一道缓慢扩散的同心水波纹线（彻底扩完并淡出后，才会起下一道）
  function drawSingleSlowScanWave(ctx, curTimeSec) {
    var ws = getSingleWaveState(curTimeSec);
    if (!ws.active) return;

    var edgeFade = Math.min(1, ws.norm * 6.0) * Math.min(1, (1 - ws.norm) * 5.0);
    var alpha = Math.max(0, Math.min(0.92, 0.88 * edgeFade));
    if (alpha <= 0.02) return;

    ctx.save();
    // 外柔光晕
    ctx.strokeStyle = "rgba(255, 232, 174, " + (alpha * 0.44).toFixed(3) + ")";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, ws.r, 0, Math.PI * 2);
    ctx.stroke();

    // 清晰主水波扫描线
    ctx.strokeStyle = "rgba(255, 251, 236, " + alpha.toFixed(3) + ")";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, ws.r, 0, Math.PI * 2);
    ctx.stroke();

    // 内侧淡青细微伴波
    if (ws.r > R_SPAWN + 10) {
      ctx.strokeStyle = "rgba(182, 222, 210, " + (alpha * 0.34).toFixed(3) + ")";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, ws.r - 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 静止手绘 SVG 短音符：波纹未到时显示空心小点，波纹到达后再绽放音符主体
  var ARRIVE_LEAD_SEC = 0.26;

  function drawStationaryTapNote(ctx, note, timeToHit) {
    var elapsedAppear = PREVIEW_SEC - timeToHit;
    if (elapsedAppear <= 0) return;

    var appearAlpha = Math.max(0, Math.min(1, elapsedAppear / 0.35));
    var hasArrived = timeToHit <= ARRIVE_LEAD_SEC;

    ctx.save();
    ctx.translate(note._xiaoX, note._xiaoY);

    if (!hasArrived) {
      // 阶段 1：波纹还未到达目的地 → 仅显示一个简约空心小点（随波纹临近轻微呼吸）
      var proximity = Math.max(0, Math.min(1, 1 - (timeToHit - ARRIVE_LEAD_SEC) / (PREVIEW_SEC - ARRIVE_LEAD_SEC)));
      var dotR = 4.8 + proximity * 1.8;
      ctx.globalAlpha = appearAlpha * (0.58 + proximity * 0.38);
      ctx.strokeStyle = "#5C7A6E";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(0, 0, dotR, 0, Math.PI * 2);
      ctx.stroke();

      // 极淡外圈预告细环
      ctx.strokeStyle = "rgba(92, 122, 110, 0.28)";
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(0, 0, dotR + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 阶段 2：波纹已到达目的地 → 由空心小点轻盈绽放显现完整手绘 SVG 音符主体
    var bloomT = Math.max(0, Math.min(1, (ARRIVE_LEAD_SEC - timeToHit) / 0.16));
    var scale = 0.42 + 0.58 * easeOutBack(bloomT);
    var drawSize = 44 * scale;

    ctx.globalAlpha = Math.max(0.35, Math.min(1, 0.45 + bloomT * 0.55));
    ctx.strokeStyle = "rgba(255, 213, 79, 0.88)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, drawSize * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    if (tapSvgImg && tapSvgImg.complete && tapSvgImg.naturalWidth > 0) {
      ctx.drawImage(tapSvgImg, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      ctx.strokeStyle = "#5C7A6E";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawSize * 0.36, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 静止手绘 SVG 长音符：弧线从零向两边缓动展开；判定波纹到达且用户按下时，淡淡勾勒该弧所在半扇高亮
  function easeOutCubic(t) {
    var p = 1 - Math.max(0, Math.min(1, t));
    return 1 - p * p * p;
  }

  function drawStationaryHoldNote(ctx, note, timeToHit, curTimeSec) {
    var elapsedAppear = PREVIEW_SEC - timeToHit;
    if (elapsedAppear <= 0 && !note.isBeingHeld) return;

    var appearAlpha = note.isBeingHeld ? 1 : Math.max(0, Math.min(1, elapsedAppear / 0.28));
    var hasArrived = note.isBeingHeld || timeToHit <= ARRIVE_LEAD_SEC;
    var angle = note._xiaoAngle;
    var rStart = note._xiaoR;
    var rEnd = note._xiaoEndR;

    // 弧线从 0 向左右两边柔和展开（耗时 0.58s）
    var unfoldT = note.isBeingHeld ? 1 : easeOutCubic(elapsedAppear / 0.58);
    var curHalfSpan = Math.max(0.015, SECTOR_HALF_RAD * unfoldT);
    var curStartA = angle - curHalfSpan;
    var curEndA = angle + curHalfSpan;
    var fullStartA = angle - SECTOR_HALF_RAD;
    var fullEndA = angle + SECTOR_HALF_RAD;

    ctx.save();
    ctx.globalAlpha = appearAlpha;

    // 1. 判定波纹到达且用户按下去时，暖杏金羽化扇形光束从有到无、由两端向中线收束回来
    if (note.isBeingHeld) {
      var sweepDur = Math.max(0.01, note._xiaoEndTime - note._xiaoHitTime);
      var holdProg = Math.max(0, Math.min(1, (curTimeSec - note._xiaoHitTime) / sweepDur));
      var curArcR = rStart + holdProg * (rEnd - rStart);
      var outerFadeR = R_MAX + 14;

      // 从满扇角（holdProg=0）随长按进度由左右两端平滑收束归零（holdProg=1）
      var remainRatio = Math.max(0, 1 - holdProg * holdProg * (3 - 2 * holdProg));
      var fanHalfSpan = SECTOR_HALF_RAD * remainRatio;
      var fanStartA = angle - fanHalfSpan;
      var fanEndA = angle + fanHalfSpan;
      var fadeAlpha = Math.max(0.08, Math.min(1, remainRatio * 1.15));

      if (fanHalfSpan > 0.004) {
        var fanGrad = ctx.createRadialGradient(CENTER_X, CENTER_Y, 4, CENTER_X, CENTER_Y, outerFadeR);
        fanGrad.addColorStop(0.0, "rgba(255, 166, 62, " + (0.68 * fadeAlpha).toFixed(3) + ")");
        fanGrad.addColorStop(0.55, "rgba(255, 178, 78, " + (0.52 * fadeAlpha).toFixed(3) + ")");
        fanGrad.addColorStop(0.84, "rgba(255, 198, 118, " + (0.28 * fadeAlpha).toFixed(3) + ")");
        fanGrad.addColorStop(1.0, "rgba(255, 218, 160, 0.0)");

        ctx.save();
        ctx.fillStyle = fanGrad;
        ctx.beginPath();
        ctx.moveTo(CENTER_X, CENTER_Y);
        ctx.arc(CENTER_X, CENTER_Y, outerFadeR, fanStartA, fanEndA);
        ctx.closePath();
        ctx.fill();

        // 扇面两侧亮金勾边同步向中间收拢
        var edgeGrad = ctx.createRadialGradient(CENTER_X, CENTER_Y, 8, CENTER_X, CENTER_Y, R_MAX);
        edgeGrad.addColorStop(0.0, "rgba(255, 180, 82, " + (0.68 * fadeAlpha).toFixed(3) + ")");
        edgeGrad.addColorStop(0.8, "rgba(255, 206, 126, " + (0.44 * fadeAlpha).toFixed(3) + ")");
        edgeGrad.addColorStop(1.0, "rgba(255, 224, 168, 0.0)");
        ctx.strokeStyle = edgeGrad;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(CENTER_X, CENTER_Y);
        ctx.lineTo(CENTER_X + Math.cos(fanStartA) * R_MAX, CENTER_Y + Math.sin(fanStartA) * R_MAX);
        ctx.moveTo(CENTER_X, CENTER_Y);
        ctx.lineTo(CENTER_X + Math.cos(fanEndA) * R_MAX, CENTER_Y + Math.sin(fanEndA) * R_MAX);
        ctx.stroke();

        // 随波纹向外推进且同步两端收束的金白进度弧
        ctx.strokeStyle = "rgba(255, 242, 206, " + (0.92 * fadeAlpha).toFixed(3) + ")";
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(CENTER_X, CENTER_Y, curArcR, fanStartA, fanEndA);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. 长音符自身所在位置的圆弧（从中心 0 向两边缓动展开）
    var arcColor = note.isBeingHeld
      ? "rgba(236, 142, 84, 0.96)"
      : (hasArrived ? "rgba(198, 108, 72, 0.90)" : "rgba(194, 106, 72, 0.70)");
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = note.isBeingHeld ? 3.0 : (hasArrived ? 2.5 : 2.1);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, rStart, curStartA, curEndA);
    ctx.stroke();

    // 随弧线向两侧滑开的极简空心端点
    var p1x = CENTER_X + Math.cos(curStartA) * rStart;
    var p1y = CENTER_Y + Math.sin(curStartA) * rStart;
    var p2x = CENTER_X + Math.cos(curEndA) * rStart;
    var p2y = CENTER_Y + Math.sin(curEndA) * rStart;
    ctx.fillStyle = "#FAF6EE";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(p1x, p1y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (unfoldT > 0.12) {
      ctx.beginPath();
      ctx.arc(p2x, p2y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (!hasArrived) {
      // 阶段 1：波纹还未到达 → 仅呈现向两边展开的圆弧 + 极淡伴弧，不提前显示音符主体
      ctx.strokeStyle = "rgba(194, 106, 72, 0.26)";
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, rStart + 5, curStartA, curEndA);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 阶段 2：波纹到达后 → 显示简约手绘 SVG 长音符主体
    var bloomT = note.isBeingHeld ? 1 : Math.max(0, Math.min(1, (ARRIVE_LEAD_SEC - timeToHit) / 0.16));
    var scale = note.isBeingHeld ? 1.05 : (0.44 + 0.56 * easeOutBack(bloomT));
    var drawSize = 46 * scale;

    ctx.translate(note._xiaoX, note._xiaoY);
    ctx.strokeStyle = "rgba(255, 213, 79, 0.9)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, drawSize * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    if (holdSvgImg && holdSvgImg.complete && holdSvgImg.naturalWidth > 0) {
      ctx.drawImage(holdSvgImg, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      ctx.strokeStyle = "#C26A48";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawSize * 0.36, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ===================== 2. 主渲染帧 =====================
  function renderFrame(ctx, dt, deps) {
    var state = deps.state;
    var imgs = deps.imgs;
    var audioCtx = deps.audioCtx;
    var setScore = deps.setScore;
    var setCombo = deps.setCombo;
    var setMaxCombo = deps.setMaxCombo;

    if (!state.paused) {
      runtime.clockSec += dt;
    }
    var curTimeSec = getCurrentTimeSec(state, audioCtx);

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawBackground(ctx);

    if (state.charActiveTimer > 0) {
      state.charActiveTimer = Math.max(0, state.charActiveTimer - dt * 1000);
    }
    drawPavilionCharacter(ctx, imgs, state);
    drawEmbeddedScoreboard(ctx, state);

    // 1. 自由模式刷音符 / 导入音频与简谱同步伴奏
    if (!state.customMode && !state.paused) {
      state.spawnTimer -= dt * 1000;
      if (state.spawnTimer <= 0) {
        var lane = Math.floor(Math.random() * 7);
        var isHold = Math.random() > 0.76;
        state.notes.push({
          id: Math.random(),
          lane: lane,
          x: -50,
          type: isHold ? "hold" : "tap",
          length: isHold ? 175 : 0,
          hit: false,
          headHit: false,
          missed: false,
          isBeingHeld: false
        });
        state.spawnTimer = 680 + Math.random() * 580;
      }
    } else if (state.customMode && audioCtx && !state.paused) {
      for (var k = 0; k < state.notes.length; k++) {
        var n0 = state.notes[k];
        n0.x = FREEPLAY_HIT_X - ((n0.time || 0) - curTimeSec) * FREEPLAY_SPEED;
        if (state.accompanyMode && !n0._guidePlayed && curTimeSec >= (n0.time || 0)) {
          n0._guidePlayed = true;
          if (global.BeatForgeSynth && audioCtx) {
            var pPref = global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs() : {};
            global.BeatForgeSynth.playNote(audioCtx, n0.freq || 440, {
              instrument: pPref.instrument || "guzheng",
              duration: n0.durationSec || 0.45,
              velocity: 0.36,
              laneIndex: n0.lane,
              reverb: pPref.reverb !== false
            });
          }
        }
      }
    }

    // 2. 绘制静止手绘音符（从无到有绽放）
    runtime.holdTickAccum += dt;
    var doHoldTick = runtime.holdTickAccum >= 0.14;
    if (doHoldTick) runtime.holdTickAccum = 0;

    for (var i = state.notes.length - 1; i >= 0; i--) {
      var note = state.notes[i];
      if (!state.customMode && !state.paused) {
        note.x += FREEPLAY_SPEED * dt;
      }
      if (note.hit || note.missed) {
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }

      ensureStationaryLayout(note, state, curTimeSec);
      var timeToHit = note._xiaoHitTime - curTimeSec;

      if (timeToHit > PREVIEW_SEC && !note.isBeingHeld) continue;

      if (note.type === "hold" && note.isBeingHeld) {
        if (doHoldTick && !state.paused) {
          state.score += 35;
          setScore(state.score);
          state.charActiveTimer = Math.max(state.charActiveTimer, 180);
          note._holdPulseStep = (note._holdPulseStep || 0) + 1;
          if (note._holdPulseStep % 2 === 1) {
            spawnPearlJudgment(state, "完美", note._xiaoX, note._xiaoY, note._xiaoAngle, "#FFB74D", { mini: true });
          }
        }
        if (curTimeSec >= note._xiaoEndTime - 0.06) {
          note.hit = true;
          note.isBeingHeld = false;
          state.score += 500;
          state.combo += 1;
          state.perfectCount += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          setScore(state.score);
          setCombo(state.combo);
          setMaxCombo(state.maxCombo);
          spawnLocalHitSplash(note._xiaoX, note._xiaoY, "#FFCA28");
          spawnPearlJudgment(state, "长音完美", note._xiaoX, note._xiaoY, note._xiaoAngle, "#FF9800");
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }
      }

      if (timeToHit < -0.38 && !note.isBeingHeld) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        state.floatingTexts.push({ text: "漏击", x: note._xiaoX, y: note._xiaoY - 12, life: 0.9, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }

      if (note.type === "hold") {
        drawStationaryHoldNote(ctx, note, timeToHit, curTimeSec);
      } else {
        drawStationaryTapNote(ctx, note, timeToHit);
      }
    }

    // 3. 绘制唯一一道缓慢扩散的同心水波纹扫描线
    drawSingleSlowScanWave(ctx, curTimeSec);

    // 4. 击打原地水花涟漪
    for (var rIdx = runtime.hitRipples.length - 1; rIdx >= 0; rIdx--) {
      var rp = runtime.hitRipples[rIdx];
      rp.r += 90 * dt;
      rp.alpha -= 2.2 * dt;
      if (rp.alpha <= 0) {
        runtime.hitRipples.splice(rIdx, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. 大珠小珠粒子与往外蹦跳的判定字
    renderPearlEffects(ctx, dt, state);
  }

  function renderPearlEffects(ctx, dt, state) {
    for (var pi = state.particles.length - 1; pi >= 0; pi--) {
      var pt = state.particles[pi];
      if (pt.gravity) pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt * 1.9;
      if (pt.life <= 0) {
        state.particles.splice(pi, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius || 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (var fi = state.floatingTexts.length - 1; fi >= 0; fi--) {
      var ft = state.floatingTexts[fi];
      if (ft.isPearl) {
        ft.age = (ft.age || 0) + dt;
        ft.vy += (ft.gravity || 230) * dt;
        ft.x += (ft.vx || 0) * dt;
        ft.y += (ft.vy || 0) * dt;
        ft.life -= dt;
      } else {
        ft.y -= 24 * dt;
        ft.life -= dt * 1.15;
      }
      if (ft.life <= 0) {
        state.floatingTexts.splice(fi, 1);
        continue;
      }
      var maxL = ft.maxLife || 1;
      var normRemain = Math.max(0, Math.min(1, ft.life / maxL));
      var popScale = ft.isPearl
        ? (ft.age < 0.14 ? (0.45 + easeOutBack(ft.age / 0.14) * 0.72) : (1.0 + normRemain * 0.12)) * (ft.baseScale || 1)
        : (1 + Math.sin(normRemain * Math.PI) * 0.16);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, normRemain * 1.35));
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 21px "GuanKiapTsingKhai", serif';
      ctx.textAlign = "center";
      ctx.translate(ft.x, ft.y);
      ctx.scale(popScale, popScale);
      ctx.strokeStyle = "rgba(255,255,255,0.94)";
      ctx.lineWidth = 2.6;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }

  // ===================== 3. 触控判定 =====================
  function extractCanvasPoints(e, canvas) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return [];
    var sx = canvas.width / rect.width;
    var sy = canvas.height / rect.height;
    var pts = [];
    if (e.changedTouches && e.changedTouches.length > 0) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        pts.push({
          id: "t_" + t.identifier,
          x: (t.clientX - rect.left) * sx,
          y: (t.clientY - rect.top) * sy
        });
      }
    } else if (e.clientX !== undefined && e.clientY !== undefined) {
      pts.push({
        id: "p_" + (e.pointerId != null ? e.pointerId : 0),
        x: (e.clientX - rect.left) * sx,
        y: (e.clientY - rect.top) * sy
      });
    }
    return pts;
  }

  function handlePointerDown(e, deps) {
    var canvas = deps.canvas;
    var state = deps.state;
    var audioCtx = deps.audioCtx;
    var playTone = deps.playTone;
    var setScore = deps.setScore;
    var setCombo = deps.setCombo;
    var setMaxCombo = deps.setMaxCombo;
    if (!canvas || !state || state.paused) return;

    var curTimeSec = getCurrentTimeSec(state, audioCtx);
    var pts = extractCanvasPoints(e, canvas);

    for (var pIdx = 0; pIdx < pts.length; pIdx++) {
      var pt = pts[pIdx];
      var best = null;
      var bestMetric = 99999;

      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.hit || note.missed || note.isBeingHeld) continue;
        if (note.type === "hold" && note.headHit) continue;
        ensureStationaryLayout(note, state, curTimeSec);

        // 1. 必须处于波纹线抵达该静止音符所在区域的判定时间窗内（±0.36s）
        var timeErr = Math.abs(note._xiaoHitTime - curTimeSec);
        if (timeErr > 0.36) continue;

        // 2. 必须按在该静止音符所在区域内（宽容半径 48px）
        var dx = pt.x - note._xiaoX;
        var dy = pt.y - note._xiaoY;
        var touchDist = Math.sqrt(dx * dx + dy * dy);
        if (touchDist > 48) continue;

        var metric = touchDist + timeErr * 55;
        if (metric < bestMetric) {
          bestMetric = metric;
          best = { note: note, timeErr: timeErr };
        }
      }

      if (best) {
        var target = best.note;
        var isPerfect = best.timeErr <= 0.16;
        var hitX = target._xiaoX;
        var hitY = target._xiaoY;

        if (target.type === "tap") {
          target.hit = true;
          var ptsAdd = isPerfect ? 1000 : 600;
          var jText = isPerfect ? "完美" : "优秀";
          var jColor = isPerfect ? "#FFCA28" : "#66BB6A";
          if (isPerfect) state.perfectCount += 1;
          else state.greatCount += 1;

          var mult = 1 + Math.floor(state.combo / 10) * 0.1;
          state.score += Math.floor(ptsAdd * mult);
          state.combo += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          setScore(state.score);
          setCombo(state.combo);
          setMaxCombo(state.maxCombo);
          state.charActiveTimer = 300;
          if (playTone) playTone(target.lane, target.freq, target.durationSec);
          spawnLocalHitSplash(hitX, hitY, jColor);
          spawnPearlJudgment(state, jText, hitX, hitY, target._xiaoAngle, jColor);
        } else if (target.type === "hold") {
          target.headHit = true;
          target.isBeingHeld = true;
          runtime.activePointers[pt.id] = { noteId: target.id, lane: target.lane };
          var holdPts = isPerfect ? 400 : 200;
          var hMult = 1 + Math.floor(state.combo / 10) * 0.1;
          state.score += Math.floor(holdPts * hMult);
          setScore(state.score);
          state.charActiveTimer = 320;
          if (playTone) playTone(target.lane, target.freq, target.durationSec || 0.9);
          spawnLocalHitSplash(hitX, hitY, "#FF8A65");
          spawnPearlJudgment(state, isPerfect ? "完美" : "优秀", hitX, hitY, target._xiaoAngle, isPerfect ? "#FFCA28" : "#66BB6A");
        }
      } else {
        var dxC = pt.x - CENTER_X;
        var dyC = pt.y - CENTER_Y;
        var ang = Math.atan2(dyC, dxC);
        if (ang < 0) ang += Math.PI * 2;
        var nearestLane = 0;
        var minAng = 99;
        for (var li = 0; li < LANE_ANGLES_RAD.length; li++) {
          var diff = Math.abs(ang - LANE_ANGLES_RAD[li]) % (Math.PI * 2);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff < minAng) { minAng = diff; nearestLane = li; }
        }
        if (playTone) playTone(nearestLane);
        state.charActiveTimer = 160;
      }
    }
  }

  function handlePointerUp(e, deps) {
    var canvas = deps.canvas;
    var state = deps.state;
    var audioCtx = deps.audioCtx;
    var setCombo = deps.setCombo;
    if (!canvas || !state) return;

    var curTimeSec = getCurrentTimeSec(state, audioCtx);
    var pts = extractCanvasPoints(e, canvas);
    var releaseIds = pts.length > 0 ? pts.map(function (p) { return p.id; }) : Object.keys(runtime.activePointers);

    for (var idx = 0; idx < releaseIds.length; idx++) {
      var pid = releaseIds[idx];
      var binding = runtime.activePointers[pid];
      if (!binding) continue;
      delete runtime.activePointers[pid];

      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.type === "hold" && note.isBeingHeld && note.id === binding.noteId) {
          note.isBeingHeld = false;
          if (curTimeSec < note._xiaoEndTime - 0.24) {
            note.hit = true;
            note.missed = true;
            state.combo = 0;
            state.missCount += 1;
            setCombo(0);
            state.floatingTexts.push({ text: "断触", x: note._xiaoX, y: note._xiaoY - 18, life: 1, color: "#9E9E9E" });
          } else {
            note.hit = true;
            state.combo += 1;
            state.perfectCount += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            if (deps.setCombo) deps.setCombo(state.combo);
            if (deps.setMaxCombo) deps.setMaxCombo(state.maxCombo);
            spawnLocalHitSplash(note._xiaoX, note._xiaoY, "#FFCA28");
            spawnPearlJudgment(state, "长音完美", note._xiaoX, note._xiaoY, note._xiaoAngle, "#FF9800");
          }
          break;
        }
      }
    }
  }

  return {
    SCENE_ID: "xiao_ripple",
    BG_SRC: BG_SRC,
    CENTER_X: CENTER_X,
    CENTER_Y: CENTER_Y,
    R_SPAWN: R_SPAWN,
    R_MAX: R_MAX,
    SWEEP_SEC: SWEEP_SEC,
    REST_SEC: REST_SEC,
    CYCLE_SEC: CYCLE_SEC,
    LANE_ANGLES_DEG: LANE_ANGLES_DEG,
    resetTransientState: resetTransientState,
    getSingleWaveState: getSingleWaveState,
    ensureStationaryLayout: ensureStationaryLayout,
    renderFrame: renderFrame,
    renderPearlEffects: renderPearlEffects,
    spawnPearlJudgment: spawnPearlJudgment,
    handlePointerDown: handlePointerDown,
    handlePointerUp: handlePointerUp
  };
});
