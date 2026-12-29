/**
 * Milvus/music_ruan_arc_scene_engine.js
 * 修武扬文 · 音律训练 第六场景「雪庭阮咸 · 弧键扩散」独立引擎
 *
 * 1:1 对照 音律5.jpg 与 音律5-示例.jpg：
 * 1. 顶部 58px 霜雪青蓝檐栏避让顶栏 HUD，完整保留雪庭栏杆、人物立绘、右上宣纸计分牌与整架圆形阮咸琴箱
 * 2. 阮咸外缘 8 枚弧形琴键精确对齐（左右各 4 键，避开顶部 270° 琴颈），7 轨谱面均衡映射并防同键重叠
 * 3. 1:1 复刻示例图音符造型：
 *    - 短音符：与边缘弧键同款的圆润暖珊瑚弧形音符块，由中央音孔沿扇区匀速向外放大扩散至外缘弧键
 *    - 长音符：首尾两枚弧形音符块 + 中间沿径向连通的发光竖线/柔光带，按住直至尾弧汇入即得「长音完美」
 * 4. 多指 pointerId 扇区触控判定 + 弧键霜金按压高光 + 中央音孔连击 + 「大珠小珠落玉盘」蹦跳判定，全程零 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MusicRuanArcSceneEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./音律5.jpg";
  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 顶部 58px 霜蓝檐栏承接顶栏 HUD，下方 582px 完整渲染 音律5.jpg 前 91% 高度（完整保留整架阮咸与底托）
  var SCENE_OFFSET_Y = 58;
  var SCENE_H = CANVAS_H - SCENE_OFFSET_Y; // 582px
  var BG_CROP_RATIO = 0.91;

  // 阮咸琴箱圆心与纵横比例（精准贴合 音律5.jpg 8 枚弧键外环）
  var CENTER_X = 180;
  var CENTER_Y = 476;
  var Y_SCALE = 0.815; // 补偿竖屏原图映射到 360x582 后的纵横比，保证弧键 100% 重合
  var R_SPAWN = 28;    // 中央白色音孔边缘起点
  var R_PAD = 132;     // 外缘 8 枚弧形琴键中心半径
  var R_MISS = 158;
  var PAD_THICKNESS = 15;
  var PAD_HALF_RAD = (13.5 * Math.PI) / 180;
  var TRAVEL_SEC = 1.48;
  var FREEPLAY_HIT_X = 340;
  var FREEPLAY_START_X = -50;
  var FREEPLAY_SPEED = 250;

  // 8 枚弧键中心角度（度，0°正右，90°正下，180°正左，270°琴颈）
  var PAD_ANGLES_DEG = [212, 176, 140, 107, 73, 40, 4, 328];
  var PAD_ANGLES_RAD = PAD_ANGLES_DEG.map(function (d) { return (d * Math.PI) / 180; });

  var bgImg = null;
  var bgLoaded = false;

  var runtime = {
    activePointers: {}, // pointerId -> { padIdx, noteId }
    padGlow: [0, 0, 0, 0, 0, 0, 0, 0],
    padPressed: [false, false, false, false, false, false, false, false],
    altMidToggle: 0,
    holdTickAccum: 0,
    comboPopAge: 99
  };

  function ensureAssetsLoaded() {
    if (bgImg || typeof global.Image !== "function") return;
    bgImg = new global.Image();
    bgImg.onload = function () { bgLoaded = true; };
    bgImg.onerror = function () { bgLoaded = false; };
    bgImg.src = BG_SRC;
  }

  function resetTransientState() {
    runtime.activePointers = {};
    runtime.padGlow = [0, 0, 0, 0, 0, 0, 0, 0];
    runtime.padPressed = [false, false, false, false, false, false, false, false];
    runtime.holdTickAccum = 0;
    runtime.comboPopAge = 99;
  }

  function angularDiff(a, b) {
    var d = Math.abs(a - b) % (Math.PI * 2);
    return d > Math.PI ? Math.PI * 2 - d : d;
  }

  function polarToScreen(r, angle) {
    return {
      x: CENTER_X + Math.cos(angle) * r,
      y: CENTER_Y + Math.sin(angle) * r * Y_SCALE
    };
  }

  function mapLaneToPad(lane) {
    var l = Math.max(0, Math.min(6, Number(lane) || 0));
    if (l === 0) return 0;
    if (l === 1) return 1;
    if (l === 2) return 2;
    if (l === 3) {
      runtime.altMidToggle = 1 - runtime.altMidToggle;
      return runtime.altMidToggle ? 3 : 4;
    }
    if (l === 4) return 5;
    if (l === 5) return 6;
    return 7;
  }

  function ensureRuanLayout(note, state) {
    if (note._rnInit) return;
    var padIdx = mapLaneToPad(note.lane);
    if (state && Array.isArray(state.notes)) {
      var conflict = false;
      for (var i = 0; i < state.notes.length; i++) {
        var other = state.notes[i];
        if (!other || other === note || !other._rnInit || other.hit || other.missed) continue;
        if (other._rnPad !== padIdx) continue;
        if (state.customMode && typeof note.time === "number" && typeof other.time === "number") {
          if (Math.abs(note.time - other.time) < 0.2) { conflict = true; break; }
        } else if (!state.customMode && Math.abs((note.x || 0) - (other.x || 0)) < 48) {
          conflict = true; break;
        }
      }
      if (conflict) padIdx = (padIdx + 1) % 8;
    }
    note._rnInit = true;
    note._rnPad = padIdx;
    note._rnAngle = PAD_ANGLES_RAD[padIdx];
  }

  function computeNoteRadii(note, state, curAudioTime) {
    var headProg = 0;
    var tailProg = 0;
    if (state.customMode && curAudioTime !== null) {
      var timeDiff = (note.time || 0) - curAudioTime;
      headProg = 1 - timeDiff / TRAVEL_SEC;
      if (note.type === "hold") {
        var durSec = Number(note.durationSec) || ((Number(note.length) || 170) / FREEPLAY_SPEED);
        durSec = Math.max(0.32, durSec);
        var tailDiff = (note.time || 0) + durSec - curAudioTime;
        tailProg = 1 - tailDiff / TRAVEL_SEC;
      } else {
        tailProg = headProg;
      }
    } else {
      var span = FREEPLAY_HIT_X - FREEPLAY_START_X;
      headProg = ((note.x || 0) - FREEPLAY_START_X) / span;
      if (note.type === "hold") {
        var len = Number(note.length) || 175;
        tailProg = (((note.x || 0) - len) - FREEPLAY_START_X) / span;
      } else {
        tailProg = headProg;
      }
    }
    return {
      headProg: headProg,
      tailProg: tailProg,
      rHead: R_SPAWN + headProg * (R_PAD - R_SPAWN),
      rTail: R_SPAWN + tailProg * (R_PAD - R_SPAWN)
    };
  }

  function emitPearl(state, text, padAngle, color, opts) {
    var pos = polarToScreen(R_PAD, padAngle);
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.spawnPearlJudgment === "function") {
      global.MusicXiaoRippleSceneEngine.spawnPearlJudgment(state, text, pos.x, pos.y, padAngle, color, opts);
    } else {
      state.floatingTexts.push({ text: text, x: pos.x, y: pos.y - 14, life: 1, color: color || "#FFCA28" });
    }
  }

  // ===================== 1. 场景、立绘、计分与弧形音符绘制 =====================
  function drawBackground(ctx) {
    ensureAssetsLoaded();
    // 顶部 58px 霜雪黛蓝檐栏承接顶栏 HUD，自然融入 音律5.jpg 雪庭氛围
    var topGrad = ctx.createLinearGradient(0, 0, 0, SCENE_OFFSET_Y + 8);
    topGrad.addColorStop(0, "#31445A");
    topGrad.addColorStop(0.7, "#4D6682");
    topGrad.addColorStop(1, "#6C87A3");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, CANVAS_W, SCENE_OFFSET_Y + 4);

    if (bgImg && bgLoaded && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
      var sw = bgImg.naturalWidth;
      var sh = Math.round(bgImg.naturalHeight * BG_CROP_RATIO);
      ctx.drawImage(bgImg, 0, 0, sw, sh, 0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);
    } else {
      var grad = ctx.createLinearGradient(0, SCENE_OFFSET_Y, 0, CANVAS_H);
      grad.addColorStop(0, "#BFD4E8");
      grad.addColorStop(0.65, "#E4EEF5");
      grad.addColorStop(1, "#F6F2E8");
      ctx.fillStyle = grad;
      ctx.fillRect(0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);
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
    var drawY = 208 - actualH + bounceY;

    ctx.save();
    if (isPlayingPose) {
      ctx.shadowColor = "rgba(182, 224, 255, 0.72)";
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
    ctx.strokeStyle = "rgba(255, 252, 248, 0.92)";
    ctx.fillStyle = "#415B78";
    var comboStr = String(state.maxCombo || 0);
    ctx.strokeText(comboStr, 319, 145);
    ctx.fillText(comboStr, 319, 145);

    ctx.font = 'bold 16px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.fillStyle = "#3A4E66";
    var scoreStr = String(state.score || 0);
    ctx.strokeText(scoreStr, 319, 176);
    ctx.fillText(scoreStr, 319, 176);
    ctx.restore();
  }

  // 在阮咸中央白色音孔内绘制连击数
  function drawSoundholeCombo(ctx, state, dt) {
    runtime.comboPopAge += dt;
    if (!state.combo || state.combo < 2) return;
    var pop = runtime.comboPopAge < 0.16 ? (1 + (1 - runtime.comboPopAge / 0.16) * 0.2) : 1;

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(pop, pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = 'bold 11px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.fillStyle = "#6C7E96";
    ctx.fillText("连击", 0, -10);

    ctx.font = 'bold 20px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillStyle = "#D46E4B";
    ctx.strokeText("×" + state.combo, 0, 8);
    ctx.fillText("×" + state.combo, 0, 8);
    ctx.restore();
  }

  // 绘制单个弧形块（在已做 translate + scale(1, Y_SCALE) 的极坐标画布内调用）
  function fillArcBlock(ctx, r, angle, halfRad, thickness, fillStyle, strokeStyle) {
    var rIn = Math.max(8, r - thickness * 0.5);
    var rOut = r + thickness * 0.5;
    var a1 = angle - halfRad;
    var a2 = angle + halfRad;
    ctx.beginPath();
    ctx.arc(0, 0, rOut, a1, a2);
    ctx.arc(0, 0, rIn, a2, a1, true);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  // 绘制 8 枚弧键的按压霜金高光
  function drawPadHighlights(ctx, dt) {
    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(1, Y_SCALE);

    for (var p = 0; p < 8; p++) {
      if (runtime.padPressed[p]) {
        runtime.padGlow[p] = Math.min(1, runtime.padGlow[p] + dt * 11);
      } else {
        runtime.padGlow[p] = Math.max(0, runtime.padGlow[p] - dt * 4.5);
      }
      var g = runtime.padGlow[p];
      if (g <= 0.02) continue;

      ctx.save();
      ctx.shadowColor = "rgba(255, 186, 112, " + (0.85 * g).toFixed(3) + ")";
      ctx.shadowBlur = 12;
      fillArcBlock(
        ctx,
        R_PAD,
        PAD_ANGLES_RAD[p],
        PAD_HALF_RAD,
        PAD_THICKNESS + 2,
        "rgba(248, 166, 112, " + (0.58 * g).toFixed(3) + ")",
        "rgba(255, 244, 224, " + (0.9 * g).toFixed(3) + ")"
      );
      ctx.restore();
    }
    ctx.restore();
  }

  // 绘制短音符弧块与「双弧 + 径向连线」长音符（1:1 呼应 音律5-示例.jpg）
  function drawRuanNote(ctx, note, rHead, rTail) {
    var angle = note._rnAngle;
    var drawHeadR = note.isBeingHeld ? R_PAD : Math.min(R_MISS, rHead);
    var drawTailR = Math.max(R_SPAWN, Math.min(drawHeadR, rTail));

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.scale(1, Y_SCALE);

    if (note.type === "tap") {
      var prog = Math.max(0, Math.min(1.1, (drawHeadR - R_SPAWN) / (R_PAD - R_SPAWN)));
      var alpha = Math.max(0.25, Math.min(1, prog * 2.8));
      var thick = 7 + prog * (PAD_THICKNESS - 7);
      var halfRad = PAD_HALF_RAD * (0.62 + prog * 0.38);

      ctx.globalAlpha = alpha;
      ctx.shadowColor = "rgba(232, 126, 86, 0.45)";
      ctx.shadowBlur = 8;
      fillArcBlock(ctx, drawHeadR, angle, halfRad, thick, "rgba(236, 134, 92, 0.9)", "rgba(255, 246, 236, 0.92)");
    } else {
      // 长音符：首尾两个弧形音符块 + 中间沿径向连通的竖线/柔光带
      var headProg = Math.max(0, Math.min(1.1, (drawHeadR - R_SPAWN) / (R_PAD - R_SPAWN)));
      var tailProg = Math.max(0, Math.min(1.1, (drawTailR - R_SPAWN) / (R_PAD - R_SPAWN)));
      var alphaH = note.isBeingHeld ? 1 : Math.max(0.3, Math.min(1, headProg * 2.8));

      ctx.globalAlpha = alphaH;

      // 1. 连接首尾两弧中心的径向竖线（外衬淡珊瑚柔光带）
      var x1 = Math.cos(angle) * drawTailR;
      var y1 = Math.sin(angle) * drawTailR;
      var x2 = Math.cos(angle) * drawHeadR;
      var y2 = Math.sin(angle) * drawHeadR;

      ctx.strokeStyle = note.isBeingHeld ? "rgba(255, 206, 128, 0.55)" : "rgba(236, 134, 92, 0.38)";
      ctx.lineWidth = note.isBeingHeld ? 12 : 9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = note.isBeingHeld ? "rgba(255, 238, 204, 0.95)" : "rgba(232, 118, 76, 0.92)";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // 2. 尾部弧形音符块
      if (rTail >= R_SPAWN - 2) {
        var tailThick = 7 + tailProg * (PAD_THICKNESS - 7);
        var tailHalf = PAD_HALF_RAD * (0.62 + tailProg * 0.38);
        fillArcBlock(ctx, drawTailR, angle, tailHalf, tailThick, "rgba(236, 134, 92, 0.88)", "rgba(255, 246, 236, 0.9)");
      }

      // 3. 头部弧形音符块（按住时锁在外圈弧键处发出暖金高光）
      var headThick = 7 + headProg * (PAD_THICKNESS - 7);
      var headHalf = PAD_HALF_RAD * (0.62 + headProg * 0.38);
      ctx.shadowColor = note.isBeingHeld ? "rgba(255, 206, 118, 0.88)" : "rgba(232, 126, 86, 0.5)";
      ctx.shadowBlur = note.isBeingHeld ? 14 : 8;
      fillArcBlock(
        ctx,
        drawHeadR,
        angle,
        headHalf,
        headThick,
        note.isBeingHeld ? "rgba(255, 178, 96, 0.96)" : "rgba(236, 134, 92, 0.92)",
        "rgba(255, 248, 236, 0.95)"
      );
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

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    drawBackground(ctx);

    if (state.charActiveTimer > 0) {
      state.charActiveTimer = Math.max(0, state.charActiveTimer - dt * 1000);
    }
    drawPavilionCharacter(ctx, imgs, state);
    drawEmbeddedScoreboard(ctx, state);
    drawPadHighlights(ctx, dt);
    drawSoundholeCombo(ctx, state, dt);

    // 1. 自由模式刷音符 / 音频与简谱模式同步时钟
    var curAudioTime = null;
    if (!state.customMode && !state.paused) {
      state.spawnTimer -= dt * 1000;
      if (state.spawnTimer <= 0) {
        var lane = Math.floor(Math.random() * 7);
        var isHold = Math.random() > 0.76;
        state.notes.push({
          id: Math.random(),
          lane: lane,
          x: FREEPLAY_START_X,
          type: isHold ? "hold" : "tap",
          length: isHold ? 175 : 0,
          hit: false,
          headHit: false,
          missed: false,
          isBeingHeld: false
        });
        state.spawnTimer = 440 + Math.random() * 520;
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

    // 2. 更新并绘制弧形音符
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

      ensureRuanLayout(note, state);
      var geom = computeNoteRadii(note, state, curAudioTime);
      var rHead = geom.rHead;
      var rTail = geom.rTail;

      if (rHead < R_SPAWN - 2 && !note.isBeingHeld) continue;

      if (note.type === "hold" && note.isBeingHeld) {
        runtime.padGlow[note._rnPad] = 1;
        if (doHoldTick && !state.paused) {
          state.score += 35;
          setScore(state.score);
          state.charActiveTimer = Math.max(state.charActiveTimer, 180);
          note._holdPulseStep = (note._holdPulseStep || 0) + 1;
          if (note._holdPulseStep % 2 === 1) {
            emitPearl(state, "完美", note._rnAngle, "#FFB74D", { mini: true });
          }
        }
        if (rTail >= R_PAD - 8) {
          note.hit = true;
          note.isBeingHeld = false;
          state.score += 500;
          state.combo += 1;
          state.perfectCount += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          setScore(state.score);
          setCombo(state.combo);
          setMaxCombo(state.maxCombo);
          runtime.comboPopAge = 0;
          emitPearl(state, "长音完美", note._rnAngle, "#FF9800");
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }
      }

      if (note.type === "tap" && rHead > R_MISS) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        var mp = polarToScreen(R_PAD, note._rnAngle);
        state.floatingTexts.push({ text: "漏击", x: mp.x, y: mp.y - 10, life: 0.85, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }
      if (note.type === "hold" && !note.headHit && rHead > R_MISS) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        var hmp = polarToScreen(R_PAD, note._rnAngle);
        state.floatingTexts.push({ text: "漏击", x: hmp.x, y: hmp.y - 10, life: 0.85, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }

      drawRuanNote(ctx, note, rHead, rTail);
    }

    // 3. 复用大珠小珠落玉盘蹦跳判定特效
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.renderPearlEffects === "function") {
      global.MusicXiaoRippleSceneEngine.renderPearlEffects(ctx, dt, state);
    }
  }

  // ===================== 3. 多指 8 弧键扇区触控判定 =====================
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

  function findPadForPoint(x, y) {
    var dx = x - CENTER_X;
    var dy = (y - CENTER_Y) / Y_SCALE;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 32) return -1;
    var ang = Math.atan2(dy, dx);
    if (ang < 0) ang += Math.PI * 2;
    var bestIdx = -1;
    var bestDiff = (24 * Math.PI) / 180;
    for (var i = 0; i < PAD_ANGLES_RAD.length; i++) {
      var d = angularDiff(ang, PAD_ANGLES_RAD[i]);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    return bestIdx;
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

    var curAudioTime = null;
    if (state.customMode && audioCtx) {
      var offsetSec = (global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs().offsetMs || 0 : 0) / 1000;
      curAudioTime = audioCtx.currentTime - state.startTime + offsetSec;
    }

    var pts = extractCanvasPoints(e, canvas);
    for (var pIdx = 0; pIdx < pts.length; pIdx++) {
      var pt = pts[pIdx];
      var padIdx = findPadForPoint(pt.x, pt.y);
      if (padIdx < 0) continue;

      runtime.padPressed[padIdx] = true;
      runtime.padGlow[padIdx] = 1;

      var best = null;
      var bestErr = 99999;
      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.hit || note.missed || note.isBeingHeld) continue;
        if (note.type === "hold" && note.headHit) continue;
        ensureRuanLayout(note, state);
        if (note._rnPad !== padIdx) continue;

        var geom = computeNoteRadii(note, state, curAudioTime);
        var err = Math.abs(geom.rHead - R_PAD);
        if (err <= 42 && err < bestErr) {
          bestErr = err;
          best = { note: note, err: err };
        }
      }

      if (best) {
        var target = best.note;
        var isPerfect = best.err <= 20;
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
          runtime.comboPopAge = 0;
          if (playTone) playTone(target.lane, target.freq, target.durationSec);
          emitPearl(state, jText, target._rnAngle, jColor);
          runtime.activePointers[pt.id] = { padIdx: padIdx, noteId: null };
        } else if (target.type === "hold") {
          target.headHit = true;
          target.isBeingHeld = true;
          runtime.activePointers[pt.id] = { padIdx: padIdx, noteId: target.id };
          var holdPts = isPerfect ? 400 : 200;
          var hMult = 1 + Math.floor(state.combo / 10) * 0.1;
          state.score += Math.floor(holdPts * hMult);
          setScore(state.score);
          state.charActiveTimer = 320;
          if (playTone) playTone(target.lane, target.freq, target.durationSec || 0.9);
          emitPearl(state, isPerfect ? "完美" : "优秀", target._rnAngle, isPerfect ? "#FFCA28" : "#66BB6A");
        }
      } else {
        runtime.activePointers[pt.id] = { padIdx: padIdx, noteId: null };
        if (playTone) playTone(Math.min(6, padIdx));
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

    var curAudioTime = null;
    if (state.customMode && audioCtx) {
      var offsetSec = (global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs().offsetMs || 0 : 0) / 1000;
      curAudioTime = audioCtx.currentTime - state.startTime + offsetSec;
    }

    var pts = extractCanvasPoints(e, canvas);
    var releaseIds = pts.length > 0 ? pts.map(function (p) { return p.id; }) : Object.keys(runtime.activePointers);

    for (var idx = 0; idx < releaseIds.length; idx++) {
      var pid = releaseIds[idx];
      var binding = runtime.activePointers[pid];
      if (!binding) continue;
      delete runtime.activePointers[pid];

      var stillHeld = false;
      var keys = Object.keys(runtime.activePointers);
      for (var k = 0; k < keys.length; k++) {
        if (runtime.activePointers[keys[k]].padIdx === binding.padIdx) {
          stillHeld = true;
          break;
        }
      }
      if (!stillHeld) runtime.padPressed[binding.padIdx] = false;

      if (binding.noteId === null) continue;
      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.type === "hold" && note.isBeingHeld && note.id === binding.noteId) {
          note.isBeingHeld = false;
          var geom = computeNoteRadii(note, state, curAudioTime);
          if (geom.rTail < R_PAD - 26) {
            note.hit = true;
            note.missed = true;
            state.combo = 0;
            state.missCount += 1;
            setCombo(0);
            var dp = polarToScreen(R_PAD, note._rnAngle);
            state.floatingTexts.push({ text: "断触", x: dp.x, y: dp.y - 12, life: 0.9, color: "#9E9E9E" });
          } else {
            note.hit = true;
            state.combo += 1;
            state.perfectCount += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            if (deps.setCombo) deps.setCombo(state.combo);
            if (deps.setMaxCombo) deps.setMaxCombo(state.maxCombo);
            runtime.comboPopAge = 0;
            emitPearl(state, "长音完美", note._rnAngle, "#FF9800");
          }
          break;
        }
      }
    }
  }

  return {
    SCENE_ID: "ruan_arc",
    BG_SRC: BG_SRC,
    CENTER_X: CENTER_X,
    CENTER_Y: CENTER_Y,
    Y_SCALE: Y_SCALE,
    R_PAD: R_PAD,
    PAD_ANGLES_DEG: PAD_ANGLES_DEG,
    resetTransientState: resetTransientState,
    polarToScreen: polarToScreen,
    findPadForPoint: findPadForPoint,
    ensureRuanLayout: ensureRuanLayout,
    renderFrame: renderFrame,
    handlePointerDown: handlePointerDown,
    handlePointerUp: handlePointerUp
  };
});

