/**
 * Milvus/music_erhu_slide_scene_engine.js
 * 修武扬文 · 音律训练 第四场景「秋枫二胡 · 滑轨接音」独立引擎
 *
 * 1:1 对照 音律3.jpg、音律3-示例.jpg 与 接音符道具.png：
 * 1. 顶部下移 58px 暖木檐栏避让顶栏 HUD，完整呈现秋枫轩台立绘、右上宣纸计分牌、半透竖轨与底部二胡提示语
 * 2. 接音道具（./接音符道具.png）紧贴底部判定横线左右丝滑移动：
 *    - 电脑端：鼠标在画布内直接左右移动即可实时带动接音道具，无需按住左键
 *    - 手机端：在底部提示区或画布任意处手指左右滑动即可无遮挡遥控接音
 * 3. 手绘简约线条 SVG 音符沿 7 条竖轨自上而下飘落：
 *    - 短音符：通透细线手绘古风圆符，落至底部横线被接音条接住即燃起暖金焰光得分
 *    - 长音符（二胡折线滑音带）：玫瑰粉发光折线丝带连接起止手绘音符（支持中段平滑折弯换轨），跟随丝带滑动即持续燃焰加分
 * 4. 复用「大珠小珠落玉盘」蹦跳判定特效，100% 兼容自由模式、导入音频与简谱演奏，全程零 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MusicErhuSlideSceneEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./音律3.jpg";
  var CATCHER_SRC = "./接音符道具.png";
  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 顶部 58px 暖木檐栏承接顶栏 HUD，下方 582px 完整渲染 音律3.jpg（含底部二胡提示语）
  var SCENE_OFFSET_Y = 58;
  var SCENE_H = CANVAS_H - SCENE_OFFSET_Y; // 582px
  var BG_CROP_RATIO = 0.96;

  // 7 条竖轨 X 坐标与起止 Y 坐标（精准对齐 音律3.jpg 半透竖轨区与底线）
  var LANE_X = [56, 97, 139, 180, 221, 263, 304];
  var TRACK_TOP_Y = 304;
  var CATCH_LINE_Y = 524;
  var FALL_SPAN_Y = CATCH_LINE_Y - TRACK_TOP_Y; // 220px
  var TRAVEL_SEC = 1.55;
  var FREEPLAY_HIT_X = 340;
  var FREEPLAY_START_X = -50;
  var FREEPLAY_SPEED = 250;

  // 接音横条宽度与宽容判定半径
  var CATCHER_MIN_X = 44;
  var CATCHER_MAX_X = 316;
  var TAP_CATCH_HALF_W = 38;
  var HOLD_CATCH_HALF_W = 40;
  var HOLD_GRACE_SEC = 0.24;

  // ===================== 简约透明手绘古风 SVG 音符（呼应 音律3-示例.jpg） =====================
  var SVG_ERHU_NOTE =
    '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84">' +
      '<circle cx="42" cy="42" r="30" fill="rgba(255,248,244,0.88)" stroke="#B86B62" stroke-width="2.6"/>' +
      '<circle cx="42" cy="42" r="24" fill="none" stroke="rgba(184,107,98,0.34)" stroke-width="1.2"/>' +
      '<path d="M40 52 V29 L54 25.5 V32.5 L40 36" fill="none" stroke="#9C4E46" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<ellipse cx="35.5" cy="52.5" rx="5.6" ry="4.1" transform="rotate(-16 35.5 52.5)" fill="rgba(184,107,98,0.22)" stroke="#9C4E46" stroke-width="2.3"/>' +
    '</svg>';

  var SVG_ERHU_HOLD_NODE =
    '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 84 84">' +
      '<circle cx="42" cy="42" r="30" fill="rgba(255,244,242,0.92)" stroke="#C96F76" stroke-width="2.6"/>' +
      '<path d="M22 32 A24 24 0 0 1 60 28 M62 52 A24 24 0 0 1 24 56" fill="none" stroke="rgba(201,111,118,0.45)" stroke-width="1.4" stroke-linecap="round"/>' +
      '<path d="M36 51 V32 L50 29 V48" fill="none" stroke="#B0535D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="32.8" cy="51.5" r="3.8" fill="rgba(201,111,118,0.22)" stroke="#B0535D" stroke-width="2.1"/>' +
      '<circle cx="46.8" cy="48.5" r="3.8" fill="rgba(201,111,118,0.22)" stroke="#B0535D" stroke-width="2.1"/>' +
    '</svg>';

  var bgImg = null;
  var bgLoaded = false;
  var catcherImg = null;
  var catcherLoaded = false;
  var tapSvgImg = null;
  var holdSvgImg = null;

  var runtime = {
    catcherX: 180,
    targetCatcherX: 180,
    isTouching: false,
    flameAlpha: 0,
    flameBoost: 0,
    holdTickAccum: 0,
    comboPopAge: 99
  };

  function ensureAssetsLoaded() {
    if (typeof global.Image !== "function") return;
    if (!bgImg) {
      bgImg = new global.Image();
      bgImg.onload = function () { bgLoaded = true; };
      bgImg.onerror = function () { bgLoaded = false; };
      bgImg.src = BG_SRC;
    }
    if (!catcherImg) {
      catcherImg = new global.Image();
      catcherImg.onload = function () { catcherLoaded = true; };
      catcherImg.onerror = function () { catcherLoaded = false; };
      catcherImg.src = CATCHER_SRC;
    }
    if (!tapSvgImg) {
      tapSvgImg = new global.Image();
      tapSvgImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(SVG_ERHU_NOTE);
    }
    if (!holdSvgImg) {
      holdSvgImg = new global.Image();
      holdSvgImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(SVG_ERHU_HOLD_NODE);
    }
  }

  function resetTransientState() {
    runtime.catcherX = 180;
    runtime.targetCatcherX = 180;
    runtime.isTouching = false;
    runtime.flameAlpha = 0;
    runtime.flameBoost = 0;
    runtime.holdTickAccum = 0;
    runtime.comboPopAge = 99;
  }

  function clampCatcherX(x) {
    return Math.max(CATCHER_MIN_X, Math.min(CATCHER_MAX_X, Number(x) || 180));
  }

  function getLaneX(lane) {
    var idx = Math.max(0, Math.min(LANE_X.length - 1, Number(lane) || 0));
    return LANE_X[idx];
  }

  // 为每条长音符一次性规划二胡折线滑音拐点（可直落或中段折弯至相邻 ±1 轨）
  function ensureSlidePlan(note) {
    if (note._erhuInit) return;
    note._erhuInit = true;
    var startLane = Math.max(0, Math.min(6, Number(note.lane) || 0));
    note._erhuStartX = getLaneX(startLane);
    note._erhuEndX = note._erhuStartX;
    note._erhuHasBend = false;
    note._erhuBendStart = 0.28;
    note._erhuBendEnd = 0.62;
    note._erhuOffSec = 0;

    if (note.type === "hold") {
      // 约 65% 长音符带有柔和折线滑音拐弯，贴合二胡揉弦滑音与示例图特征
      var seed = Math.abs(Math.sin((note.id || 1) * 19.3 + startLane * 3.7 + (note.time || 0) * 2.1));
      if (seed > 0.35) {
        var dir = seed > 0.68 ? 1 : -1;
        var endLane = startLane + dir;
        if (endLane < 0 || endLane > 6) endLane = startLane - dir;
        note._erhuEndX = getLaneX(endLane);
        note._erhuHasBend = endLane !== startLane;
      }
    }
  }

  // 计算音符头部与尾部在当前帧的 Y 坐标
  function computeNoteY(note, state, curAudioTime) {
    var headProg = 0;
    var tailProg = 0;
    if (state.customMode && curAudioTime !== null) {
      var timeDiff = (note.time || 0) - curAudioTime;
      headProg = 1 - timeDiff / TRAVEL_SEC;
      if (note.type === "hold") {
        var durSec = Number(note.durationSec) || ((Number(note.length) || 170) / FREEPLAY_SPEED);
        durSec = Math.max(0.35, durSec);
        var tailDiff = (note.time || 0) + durSec - curAudioTime;
        tailProg = 1 - tailDiff / TRAVEL_SEC;
      } else {
        tailProg = headProg;
      }
    } else {
      var span = FREEPLAY_HIT_X - FREEPLAY_START_X;
      headProg = ((note.x || 0) - FREEPLAY_START_X) / span;
      if (note.type === "hold") {
        var len = Number(note.length) || 170;
        tailProg = (((note.x || 0) - len) - FREEPLAY_START_X) / span;
      } else {
        tailProg = headProg;
      }
    }
    return {
      headProg: headProg,
      tailProg: tailProg,
      yHead: TRACK_TOP_Y + headProg * FALL_SPAN_Y,
      yTail: TRACK_TOP_Y + tailProg * FALL_SPAN_Y
    };
  }

  // 根据长音符内部归一化进度 u ∈ [0, 1]（0=头部，1=尾部）返回折线滑音带的精确 X 坐标
  function sampleRibbonX(note, u) {
    var clampedU = Math.max(0, Math.min(1, u));
    if (!note._erhuHasBend) return note._erhuStartX;
    if (clampedU <= note._erhuBendStart) return note._erhuStartX;
    if (clampedU >= note._erhuBendEnd) return note._erhuEndX;
    var t = (clampedU - note._erhuBendStart) / Math.max(0.01, note._erhuBendEnd - note._erhuBendStart);
    return note._erhuStartX + (note._erhuEndX - note._erhuStartX) * t;
  }

  function emitPearl(state, text, x, y, color, opts) {
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.spawnPearlJudgment === "function") {
      global.MusicXiaoRippleSceneEngine.spawnPearlJudgment(state, text, x, y, -Math.PI * 0.5, color, opts);
    } else {
      state.floatingTexts.push({ text: text, x: x, y: y - 16, life: 1, color: color || "#FFCA28" });
    }
  }

  // ===================== 1. 场景、立绘、计分与接音道具绘制 =====================
  function drawBackground(ctx) {
    ensureAssetsLoaded();
    // 顶部 58px 暖木檐栏底色，自然承接顶栏 HUD 按钮
    var topGrad = ctx.createLinearGradient(0, 0, 0, SCENE_OFFSET_Y + 8);
    topGrad.addColorStop(0, "#3D2D22");
    topGrad.addColorStop(0.7, "#5C4332");
    topGrad.addColorStop(1, "#7A5B44");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, CANVAS_W, SCENE_OFFSET_Y + 4);

    if (bgImg && bgLoaded && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
      var sw = bgImg.naturalWidth;
      var sh = Math.round(bgImg.naturalHeight * BG_CROP_RATIO);
      ctx.drawImage(bgImg, 0, 0, sw, sh, 0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);
    } else {
      var grad = ctx.createLinearGradient(0, SCENE_OFFSET_Y, 0, CANVAS_H);
      grad.addColorStop(0, "#EDE3CE");
      grad.addColorStop(0.65, "#EDF0DF");
      grad.addColorStop(1, "#C8DCCB");
      ctx.fillStyle = grad;
      ctx.fillRect(0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);

      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 1.2;
      for (var i = 0; i < LANE_X.length; i++) {
        ctx.beginPath();
        ctx.moveTo(LANE_X[i], TRACK_TOP_Y);
        ctx.lineTo(LANE_X[i], CATCH_LINE_Y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(32, CATCH_LINE_Y);
      ctx.lineTo(328, CATCH_LINE_Y);
      ctx.stroke();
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
    var targetH = 130;
    var targetW = Math.min(165, targetH * aspect);
    var actualH = targetW / aspect;

    var bounceY = isPlayingPose ? -Math.sin(Math.min(1, state.charActiveTimer / 300) * Math.PI) * 5 : 0;
    var drawX = 180 - targetW / 2;
    var drawY = 212 - actualH + bounceY;

    ctx.save();
    if (isPlayingPose) {
      ctx.shadowColor = "rgba(255, 206, 118, 0.58)";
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
    ctx.strokeText(comboStr, 319, 146);
    ctx.fillText(comboStr, 319, 146);

    ctx.font = 'bold 16px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.fillStyle = "#5C3D2E";
    var scoreStr = String(state.score || 0);
    ctx.strokeText(scoreStr, 319, 177);
    ctx.fillText(scoreStr, 319, 177);
    ctx.restore();
  }

  // 轨道左上方暖金「连击 ×N」（对照 音律3-示例.jpg）
  function drawTrackCombo(ctx, state, dt) {
    runtime.comboPopAge += dt;
    if (!state.combo || state.combo < 2) return;
    var pop = runtime.comboPopAge < 0.16 ? (1 + (1 - runtime.comboPopAge / 0.16) * 0.2) : 1;

    ctx.save();
    ctx.translate(68, 334);
    ctx.scale(pop, pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = 'bold 12px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = "rgba(255, 252, 242, 0.92)";
    ctx.fillStyle = "#9C6732";
    ctx.strokeText("连击", 0, -14);
    ctx.fillText("连击", 0, -14);

    ctx.font = 'bold 24px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(255, 252, 242, 0.95)";
    ctx.fillStyle = "#C87A2B";
    ctx.strokeText("×" + state.combo, 0, 8);
    ctx.fillText("×" + state.combo, 0, 8);
    ctx.restore();
  }

  // 接音符道具 ./接音符道具.png + 接音瞬间暖金升腾焰光
  function drawCatcherProp(ctx) {
    var cx = runtime.catcherX;
    var cy = CATCH_LINE_Y;

    // 1. 接音或滑音跟随期间，在接音横条正上方升腾暖金白焰光（1:1 呼应示例图）
    if (runtime.flameAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, runtime.flameAlpha);
      var flameH = 38 + runtime.flameBoost * 18;
      var fGrad = ctx.createLinearGradient(cx, cy, cx, cy - flameH);
      fGrad.addColorStop(0, "rgba(255, 248, 212, 0.96)");
      fGrad.addColorStop(0.45, "rgba(255, 206, 92, 0.72)");
      fGrad.addColorStop(1, "rgba(255, 180, 62, 0.0)");

      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy);
      ctx.quadraticCurveTo(cx - 7, cy - flameH * 0.58, cx, cy - flameH);
      ctx.quadraticCurveTo(cx + 7, cy - flameH * 0.58, cx + 14, cy);
      ctx.closePath();
      ctx.fill();

      // 中心亮白焰芯
      ctx.fillStyle = "rgba(255, 255, 244, 0.9)";
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy);
      ctx.quadraticCurveTo(cx, cy - flameH * 0.68, cx + 6, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. 接音道具本体（顶部桃金横条精准压在 CATCH_LINE_Y 上，小手自然落在下方操作区）
    ctx.save();
    if (catcherImg && catcherLoaded && catcherImg.naturalWidth > 0) {
      var drawW = 58;
      var drawH = 58;
      ctx.drawImage(catcherImg, cx - drawW / 2, cy - 7, drawW, drawH);
    } else {
      ctx.fillStyle = "rgba(235, 174, 140, 0.94)";
      ctx.strokeStyle = "#FFF7EE";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - 22, cy - 5, 44, 10, 5) : ctx.rect(cx - 22, cy - 5, 44, 10);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSvgCircleNote(ctx, img, x, y, size, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    } else {
      ctx.fillStyle = "rgba(255,248,244,0.88)";
      ctx.strokeStyle = "#B86B62";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 绘制二胡折线滑音长带（玫瑰粉通透丝带 + 拐点折线 + 头部/尾部手绘 SVG 音符）
  function drawErhuHoldRibbon(ctx, note, yHead, yTail) {
    var topClipY = TRACK_TOP_Y - 16;
    var clampedHeadY = Math.min(CATCH_LINE_Y, yHead);
    var clampedTailY = Math.max(topClipY, yTail);
    if (clampedHeadY <= topClipY || clampedTailY >= CATCH_LINE_Y + 8) return;

    var fullLenY = Math.max(1, yHead - yTail);
    var samples = 16;
    var pts = [];
    for (var s = 0; s <= samples; s++) {
      var py = clampedHeadY - (s / samples) * Math.max(0, clampedHeadY - clampedTailY);
      var u = (yHead - py) / fullLenY;
      pts.push({ x: sampleRibbonX(note, u), y: py });
    }

    if (pts.length >= 2) {
      ctx.save();
      // 外柔光晕
      ctx.strokeStyle = note.isBeingHeld ? "rgba(255, 206, 128, 0.52)" : "rgba(232, 146, 152, 0.36)";
      ctx.lineWidth = note.isBeingHeld ? 12 : 9;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // 玫瑰粉丝带主干
      ctx.strokeStyle = note.isBeingHeld ? "rgba(244, 156, 142, 0.92)" : "rgba(222, 134, 140, 0.82)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
      ctx.stroke();

      // 中央极细高光线
      ctx.strokeStyle = "rgba(255, 248, 244, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // 尾部手绘 SVG 音符
    if (yTail >= topClipY && yTail <= CATCH_LINE_Y + 4) {
      var tailFade = Math.max(0.25, Math.min(1, (yTail - topClipY) / 36));
      drawSvgCircleNote(ctx, holdSvgImg, note._erhuEndX, yTail, 28, tailFade);
    }

    // 头部手绘 SVG 音符（已被接住时由接音条焰光取代）
    if (!note.headHit && yHead >= topClipY && yHead <= CATCH_LINE_Y + 18) {
      var headFade = Math.max(0.25, Math.min(1, (yHead - topClipY) / 36));
      drawSvgCircleNote(ctx, holdSvgImg, note._erhuStartX, yHead, 32, headFade);
    }
  }

  // ===================== 2. 主渲染帧 =====================
  function renderFrame(ctx, dt, deps) {
    var state = deps.state;
    var imgs = deps.imgs;
    var audioCtx = deps.audioCtx;
    var playTone = deps.playTone;
    var setScore = deps.setScore;
    var setCombo = deps.setCombo;
    var setMaxCombo = deps.setMaxCombo;

    // 丝滑插值更新接音道具 X 坐标
    var lerpFactor = Math.min(1, dt * 28);
    runtime.catcherX += (runtime.targetCatcherX - runtime.catcherX) * lerpFactor;
    runtime.flameAlpha = Math.max(0, runtime.flameAlpha - dt * 3.2);
    runtime.flameBoost = Math.max(0, runtime.flameBoost - dt * 4.5);

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawBackground(ctx);

    if (state.charActiveTimer > 0) {
      state.charActiveTimer = Math.max(0, state.charActiveTimer - dt * 1000);
    }
    drawPavilionCharacter(ctx, imgs, state);
    drawEmbeddedScoreboard(ctx, state);
    drawTrackCombo(ctx, state, dt);

    // 1. 自由模式刷音符 / 音频与简谱模式同步时钟
    var curAudioTime = null;
    if (!state.customMode && !state.paused) {
      state.spawnTimer -= dt * 1000;
      if (state.spawnTimer <= 0) {
        var lane = Math.floor(Math.random() * 7);
        var isHold = Math.random() > 0.7;
        state.notes.push({
          id: Math.random(),
          lane: lane,
          x: FREEPLAY_START_X,
          type: isHold ? "hold" : "tap",
          length: isHold ? 185 : 0,
          hit: false,
          headHit: false,
          missed: false,
          isBeingHeld: false
        });
        state.spawnTimer = 460 + Math.random() * 520;
      }
    } else if (state.customMode && audioCtx && !state.paused) {
      var offsetSec = (global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs().offsetMs || 0 : 0) / 1000;
      curAudioTime = audioCtx.currentTime - state.startTime + offsetSec;
      for (var k = 0; k < state.notes.length; k++) {
        var n0 = state.notes[k];
        n0.x = FREEPLAY_HIT_X - ((n0.time || 0) - curAudioTime) * FREEPLAY_SPEED;
        if (state.accompanyMode && !n0._guidePlayed && curAudioTime >= (n0.time || 0)) {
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

    // 2. 更新并绘制所有下落短音符与折线滑音长带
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

      ensureSlidePlan(note);
      var geom = computeNoteY(note, state, curAudioTime);
      var yHead = geom.yHead;
      var yTail = geom.yTail;

      if (yHead < TRACK_TOP_Y - 24 && !note.isBeingHeld) continue;

      if (note.type === "tap") {
        // 到达底部判定横线附近时自动检测接音道具是否接住
        if (Math.abs(yHead - CATCH_LINE_Y) <= 22 && !state.paused) {
          var dxTap = Math.abs(runtime.catcherX - note._erhuStartX);
          if (dxTap <= TAP_CATCH_HALF_W) {
            note.hit = true;
            var isPerfect = dxTap <= 20;
            var pts = isPerfect ? 1000 : 600;
            var jText = isPerfect ? "完美" : "优秀";
            var jColor = isPerfect ? "#FFCA28" : "#66BB6A";
            if (isPerfect) state.perfectCount += 1;
            else state.greatCount += 1;

            var mult = 1 + Math.floor(state.combo / 10) * 0.1;
            state.score += Math.floor(pts * mult);
            state.combo += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            setScore(state.score);
            setCombo(state.combo);
            setMaxCombo(state.maxCombo);
            state.charActiveTimer = 300;
            runtime.flameAlpha = 1;
            runtime.flameBoost = 1;
            runtime.comboPopAge = 0;
            if (playTone) playTone(note.lane, note.freq, note.durationSec);
            emitPearl(state, jText, note._erhuStartX, CATCH_LINE_Y - 12, jColor);
            if (!state.customMode) state.notes.splice(i, 1);
            continue;
          }
        }

        if (yHead > CATCH_LINE_Y + 30) {
          note.missed = true;
          state.combo = 0;
          state.missCount += 1;
          setCombo(0);
          state.floatingTexts.push({ text: "漏击", x: note._erhuStartX, y: CATCH_LINE_Y - 10, life: 0.85, color: "#9E9E9E" });
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }

        var tapFade = Math.max(0.25, Math.min(1, (yHead - (TRACK_TOP_Y - 24)) / 42));
        drawSvgCircleNote(ctx, tapSvgImg, note._erhuStartX, yHead, 32, tapFade);
      } else {
        // 长音符（二胡折线滑音带）
        if (!note.headHit && Math.abs(yHead - CATCH_LINE_Y) <= 24 && !state.paused) {
          var dxHead = Math.abs(runtime.catcherX - note._erhuStartX);
          if (dxHead <= HOLD_CATCH_HALF_W) {
            note.headHit = true;
            note.isBeingHeld = true;
            note._erhuOffSec = 0;
            var hPts = dxHead <= 20 ? 400 : 200;
            var hMult = 1 + Math.floor(state.combo / 10) * 0.1;
            state.score += Math.floor(hPts * hMult);
            setScore(state.score);
            state.charActiveTimer = 300;
            runtime.flameAlpha = 1;
            runtime.flameBoost = 0.85;
            if (playTone) playTone(note.lane, note.freq, note.durationSec || 0.9);
            emitPearl(state, dxHead <= 20 ? "完美" : "优秀", note._erhuStartX, CATCH_LINE_Y - 12, dxHead <= 20 ? "#FFCA28" : "#66BB6A");
          }
        }

        if (!note.headHit && yHead > CATCH_LINE_Y + 30) {
          note.missed = true;
          state.combo = 0;
          state.missCount += 1;
          setCombo(0);
          state.floatingTexts.push({ text: "漏击", x: note._erhuStartX, y: CATCH_LINE_Y - 10, life: 0.85, color: "#9E9E9E" });
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }

        if (note.isBeingHeld && !state.paused) {
          var fullLenY = Math.max(1, yHead - yTail);
          var uAtLine = (yHead - CATCH_LINE_Y) / fullLenY;
          var ribbonX = sampleRibbonX(note, uAtLine);
          var onRibbon = Math.abs(runtime.catcherX - ribbonX) <= HOLD_CATCH_HALF_W;

          if (onRibbon) {
            note._erhuOffSec = 0;
            runtime.flameAlpha = 1;
            runtime.flameBoost = Math.max(runtime.flameBoost, 0.72);
            state.charActiveTimer = Math.max(state.charActiveTimer, 180);
            if (doHoldTick) {
              state.score += 35;
              setScore(state.score);
              note._holdPulseStep = (note._holdPulseStep || 0) + 1;
              if (note._holdPulseStep % 2 === 1) {
                emitPearl(state, "完美", ribbonX, CATCH_LINE_Y - 16, "#FFB74D", { mini: true });
              }
            }
          } else {
            note._erhuOffSec = (note._erhuOffSec || 0) + dt;
            if (note._erhuOffSec > HOLD_GRACE_SEC) {
              note.isBeingHeld = false;
              note.hit = true;
              note.missed = true;
              state.combo = 0;
              state.missCount += 1;
              setCombo(0);
              state.floatingTexts.push({ text: "断弦", x: ribbonX, y: CATCH_LINE_Y - 14, life: 0.9, color: "#9E9E9E" });
              if (!state.customMode) state.notes.splice(i, 1);
              continue;
            }
          }

          if (yTail >= CATCH_LINE_Y - 10) {
            note.isBeingHeld = false;
            note.hit = true;
            state.score += 500;
            state.combo += 1;
            state.perfectCount += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            setScore(state.score);
            setCombo(state.combo);
            setMaxCombo(state.maxCombo);
            runtime.flameAlpha = 1;
            runtime.flameBoost = 1;
            runtime.comboPopAge = 0;
            emitPearl(state, "滑音完美", note._erhuEndX, CATCH_LINE_Y - 14, "#FF9800");
            if (!state.customMode) state.notes.splice(i, 1);
            continue;
          }
        }

        drawErhuHoldRibbon(ctx, note, yHead, yTail);
      }
    }

    // 3. 绘制底部接音符道具与暖金焰光
    drawCatcherProp(ctx);

    // 4. 复用大珠小珠落玉盘蹦跳特效
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.renderPearlEffects === "function") {
      global.MusicXiaoRippleSceneEngine.renderPearlEffects(ctx, dt, state);
    }
  }

  // ===================== 3. 鼠标直接移动 + 手机端拖动控制 =====================
  function extractClientX(e, canvas) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return null;
    var clientX = null;
    if (e.touches && e.touches.length > 0) clientX = e.touches[0].clientX;
    else if (e.changedTouches && e.changedTouches.length > 0) clientX = e.changedTouches[0].clientX;
    else if (e.clientX !== undefined) clientX = e.clientX;
    if (clientX === null) return null;
    return ((clientX - rect.left) / rect.width) * CANVAS_W;
  }

  function handlePointerDown(e, deps) {
    if (!deps || !deps.canvas) return;
    var x = extractClientX(e, deps.canvas);
    if (x === null) return;
    runtime.isTouching = true;
    runtime.targetCatcherX = clampCatcherX(x);
  }

  function handlePointerMove(e, deps) {
    if (!deps || !deps.canvas) return;
    // 电脑端鼠标：无需按住左键，在画布内直接左右移动即可带着接音道具滑
    // 手机端触控：按住滑动时跟随
    var isMouse = e.pointerType === "mouse" || (!e.touches && e.pointerType !== "touch");
    if (!isMouse && !runtime.isTouching) return;
    var x = extractClientX(e, deps.canvas);
    if (x === null) return;
    runtime.targetCatcherX = clampCatcherX(x);
  }

  function handlePointerUp() {
    runtime.isTouching = false;
  }

  return {
    SCENE_ID: "erhu_slide",
    BG_SRC: BG_SRC,
    CATCHER_SRC: CATCHER_SRC,
    LANE_X: LANE_X,
    CATCH_LINE_Y: CATCH_LINE_Y,
    resetTransientState: resetTransientState,
    ensureSlidePlan: ensureSlidePlan,
    sampleRibbonX: sampleRibbonX,
    renderFrame: renderFrame,
    handlePointerDown: handlePointerDown,
    handlePointerMove: handlePointerMove,
    handlePointerUp: handlePointerUp
  };
});

