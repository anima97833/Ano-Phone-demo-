/**
 * Milvus/music_suona_drop_scene_engine.js
 * 修武扬文 · 音律训练 第五场景「秋枫唢呐 · 落键直击」独立引擎
 *
 * 1:1 对照 音律4.jpg、音律4-示例.jpg、短音符1.png 与 长音符1.png：
 * 1. 顶部 58px 暖木檐栏避让顶栏 HUD，完整呈现秋枫轩台人物立绘、右上宣纸计分牌与底部淡青横管判定线
 * 2. 4 轨舒适落键映射（自动防同列近时重叠），适配移动端双手拇指敲击与多指双押
 * 3. 短音符1.png 精准裁切留白与长音符帽等宽对齐；长音符1.png 纵向 3-Slice 无变形拉伸（顶帽+拉伸丝带+底帽）
 * 4. 到达底部判定线时点击或长按即可得分，触发按键青金光柱与「大珠小珠落玉盘」蹦跳判定特效，全程零 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MusicSuonaDropSceneEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./音律4.jpg";
  var TAP_SRC = "./短音符1.png";
  var HOLD_SRC = "./长音符1.png";
  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 顶部 58px 暖木檐栏避让顶栏 HUD，下方 582px 渲染 音律4.jpg 前 94% 高度
  var SCENE_OFFSET_Y = 58;
  var SCENE_H = CANVAS_H - SCENE_OFFSET_Y; // 582px
  var BG_CROP_RATIO = 0.94;

  // 4 轨舒适落键坐标（每列宽 76px，键宽 58px，精准对齐 音律4.jpg 中部半透轨道与底部横管判定线）
  var COL_X = [66, 142, 218, 294];
  var COL_W = 76;
  var NOTE_W = 58;
  var CAP_H = 24;
  var TRACK_LEFT = 28;
  var TRACK_RIGHT = 332;
  var TRACK_TOP_Y = 294;
  var HIT_LINE_Y = 554;
  var FALL_SPAN_Y = HIT_LINE_Y - TRACK_TOP_Y; // 260px
  var TRAVEL_SEC = 1.45;
  var FREEPLAY_HIT_X = 340;
  var FREEPLAY_START_X = -50;
  var FREEPLAY_SPEED = 250;

  // 短音符1.png (234x181) 有效主体裁切框（去除透明留白，与长音符帽等宽等高）
  var TAP_CROP = { sx: 22, sy: 56, sw: 168, sh: 76 };

  // 长音符1.png (161x732) 纵向 3-Slice 切片参数
  var HOLD_SLICE = {
    sw: 161,
    topH: 68,
    midY: 70,
    midH: 592,
    botY: 664,
    botH: 68
  };

  var bgImg = null;
  var bgLoaded = false;
  var tapImg = null;
  var tapLoaded = false;
  var holdImg = null;
  var holdLoaded = false;

  var runtime = {
    activePointers: {}, // pointerId -> { col, noteId }
    colGlow: [0, 0, 0, 0],
    colPressed: [false, false, false, false],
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
    if (!tapImg) {
      tapImg = new global.Image();
      tapImg.onload = function () { tapLoaded = true; };
      tapImg.onerror = function () { tapLoaded = false; };
      tapImg.src = TAP_SRC;
    }
    if (!holdImg) {
      holdImg = new global.Image();
      holdImg.onload = function () { holdLoaded = true; };
      holdImg.onerror = function () { holdLoaded = false; };
      holdImg.src = HOLD_SRC;
    }
  }

  function resetTransientState() {
    runtime.activePointers = {};
    runtime.colGlow = [0, 0, 0, 0];
    runtime.colPressed = [false, false, false, false];
    runtime.holdTickAccum = 0;
    runtime.comboPopAge = 99;
  }

  function mapLaneToCol(lane) {
    var l = Math.max(0, Math.min(6, Number(lane) || 0));
    return Math.min(3, Math.floor((l * 4) / 7));
  }

  // 为每颗音符一次性锁定落键列位，并防 180ms 内同列重叠
  function ensureSuonaLayout(note, state) {
    if (note._snInit) return;
    var col = mapLaneToCol(note.lane);
    if (state && Array.isArray(state.notes)) {
      var conflict = false;
      for (var i = 0; i < state.notes.length; i++) {
        var other = state.notes[i];
        if (!other || other === note || !other._snInit || other.hit || other.missed) continue;
        if (other._snCol !== col) continue;
        if (state.customMode && typeof note.time === "number" && typeof other.time === "number") {
          if (Math.abs(note.time - other.time) < 0.18) { conflict = true; break; }
        } else if (!state.customMode && Math.abs((note.x || 0) - (other.x || 0)) < 48) {
          conflict = true; break;
        }
      }
      if (conflict) {
        col = (col + 1) % 4;
      }
    }
    note._snInit = true;
    note._snCol = col;
    note._snX = COL_X[col];
  }

  function computeNoteY(note, state, curAudioTime) {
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
      yHead: TRACK_TOP_Y + headProg * FALL_SPAN_Y,
      yTail: TRACK_TOP_Y + tailProg * FALL_SPAN_Y
    };
  }

  function emitPearl(state, text, x, y, color, opts) {
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.spawnPearlJudgment === "function") {
      global.MusicXiaoRippleSceneEngine.spawnPearlJudgment(state, text, x, y, -Math.PI * 0.5, color, opts);
    } else {
      state.floatingTexts.push({ text: text, x: x, y: y - 16, life: 1, color: color || "#FFCA28" });
    }
  }

  // ===================== 1. 背景、立绘、计分与轨道光柱绘制 =====================
  function drawBackground(ctx) {
    ensureAssetsLoaded();
    // 顶部 58px 暖木檐栏避让顶栏 HUD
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
      grad.addColorStop(1, "#C5DBC9");
      ctx.fillStyle = grad;
      ctx.fillRect(0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);
    }

    // 极淡 4 轨竖向引导细线（清雅不抢戏）
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1;
    for (var i = 1; i < 4; i++) {
      var gx = TRACK_LEFT + i * COL_W;
      ctx.beginPath();
      ctx.moveTo(gx, TRACK_TOP_Y + 12);
      ctx.lineTo(gx, HIT_LINE_Y - 12);
      ctx.stroke();
    }
    ctx.restore();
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

  function drawColumnGlows(ctx, dt) {
    for (var c = 0; c < 4; c++) {
      if (runtime.colPressed[c]) {
        runtime.colGlow[c] = Math.min(1, runtime.colGlow[c] + dt * 10);
      } else {
        runtime.colGlow[c] = Math.max(0, runtime.colGlow[c] - dt * 4.2);
      }
      var g = runtime.colGlow[c];
      if (g <= 0.02) continue;

      var x0 = TRACK_LEFT + c * COL_W + 4;
      var w = COL_W - 8;
      var grad = ctx.createLinearGradient(0, HIT_LINE_Y, 0, TRACK_TOP_Y + 30);
      grad.addColorStop(0, "rgba(255, 224, 152, " + (0.42 * g).toFixed(3) + ")");
      grad.addColorStop(0.55, "rgba(246, 206, 134, " + (0.16 * g).toFixed(3) + ")");
      grad.addColorStop(1, "rgba(255, 242, 206, 0.0)");

      ctx.save();
      ctx.fillStyle = grad;
      ctx.fillRect(x0, TRACK_TOP_Y + 30, w, HIT_LINE_Y - (TRACK_TOP_Y + 30));

      // 判定线对应列高光横条
      ctx.fillStyle = "rgba(255, 246, 214, " + (0.85 * g).toFixed(3) + ")";
      ctx.fillRect(x0 + 6, HIT_LINE_Y - 3, w - 12, 6);
      ctx.restore();
    }
  }

  function drawTrackCombo(ctx, state, dt) {
    runtime.comboPopAge += dt;
    if (!state.combo || state.combo < 2) return;
    var pop = runtime.comboPopAge < 0.16 ? (1 + (1 - runtime.comboPopAge / 0.16) * 0.2) : 1;

    ctx.save();
    ctx.translate(180, 266);
    ctx.scale(pop, pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'bold 20px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 252, 242, 0.94)";
    ctx.fillStyle = "#C46D2D";
    var text = "连击 ×" + state.combo;
    ctx.strokeText(text, 0, 0);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // 绘制短音符 ./短音符1.png（裁去透明留白）
  function drawTapTile(ctx, x, y, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    if (tapImg && tapLoaded && tapImg.naturalWidth > 0) {
      ctx.drawImage(
        tapImg,
        TAP_CROP.sx, TAP_CROP.sy, TAP_CROP.sw, TAP_CROP.sh,
        x - NOTE_W / 2, y - CAP_H / 2, NOTE_W, CAP_H
      );
    } else {
      ctx.fillStyle = "#FAF2E4";
      ctx.strokeStyle = "#D4A383";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x - NOTE_W / 2, y - CAP_H / 2, NOTE_W, CAP_H, 5) : ctx.rect(x - NOTE_W / 2, y - CAP_H / 2, NOTE_W, CAP_H);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 绘制长音符 ./长音符1.png（纵向 3-Slice 无变形拉伸：顶帽 + 拉伸丝带 + 底帽）
  function drawHoldTile3Slice(ctx, x, yHead, yTail, isBeingHeld) {
    var topClipY = TRACK_TOP_Y - 12;
    var drawHeadY = isBeingHeld ? HIT_LINE_Y : Math.min(HIT_LINE_Y + 32, yHead);
    var drawTailY = Math.max(topClipY, yTail);
    if (drawHeadY <= topClipY || drawTailY >= HIT_LINE_Y + 32) return;

    var alpha = Math.max(0.28, Math.min(1, (drawHeadY - topClipY) / 36));
    var leftX = x - NOTE_W / 2;
    var midTop = drawTailY + CAP_H * 0.42;
    var midBot = drawHeadY - CAP_H * 0.42;
    var midDrawH = Math.max(0, midBot - midTop);

    ctx.save();
    ctx.globalAlpha = alpha;
    if (isBeingHeld) {
      ctx.shadowColor = "rgba(255, 206, 118, 0.72)";
      ctx.shadowBlur = 12;
    }

    if (holdImg && holdLoaded && holdImg.naturalWidth > 0) {
      // 1. 中段丝带拉伸
      if (midDrawH > 0) {
        ctx.drawImage(
          holdImg,
          0, HOLD_SLICE.midY, HOLD_SLICE.sw, HOLD_SLICE.midH,
          leftX, midTop, NOTE_W, midDrawH
        );
      }
      // 2. 顶帽（位于尾部）
      if (yTail >= topClipY) {
        ctx.drawImage(
          holdImg,
          0, 0, HOLD_SLICE.sw, HOLD_SLICE.topH,
          leftX, drawTailY - CAP_H / 2, NOTE_W, CAP_H
        );
      }
      // 3. 底帽（位于头部，按住时锁在判定线）
      ctx.drawImage(
        holdImg,
        0, HOLD_SLICE.botY, HOLD_SLICE.sw, HOLD_SLICE.botH,
        leftX, drawHeadY - CAP_H / 2, NOTE_W, CAP_H
      );
    } else {
      ctx.fillStyle = "rgba(226, 174, 146, 0.88)";
      ctx.fillRect(x - NOTE_W * 0.36, drawTailY, NOTE_W * 0.72, Math.max(8, drawHeadY - drawTailY));
      drawTapTile(ctx, x, drawHeadY, alpha);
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
    drawColumnGlows(ctx, dt);
    drawTrackCombo(ctx, state, dt);

    // 1. 自由模式刷音符 / 音频与简谱同步时钟
    var curAudioTime = null;
    if (!state.customMode && !state.paused) {
      state.spawnTimer -= dt * 1000;
      if (state.spawnTimer <= 0) {
        var lane = Math.floor(Math.random() * 7);
        var isHold = Math.random() > 0.75;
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
        state.spawnTimer = 420 + Math.random() * 520;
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

    // 2. 更新并绘制所有落键音符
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

      ensureSuonaLayout(note, state);
      var geom = computeNoteY(note, state, curAudioTime);
      var yHead = geom.yHead;
      var yTail = geom.yTail;

      if (yHead < TRACK_TOP_Y - 24 && !note.isBeingHeld) continue;

      if (note.type === "hold" && note.isBeingHeld) {
        runtime.colGlow[note._snCol] = 1;
        if (doHoldTick && !state.paused) {
          state.score += 35;
          setScore(state.score);
          state.charActiveTimer = Math.max(state.charActiveTimer, 180);
          note._holdPulseStep = (note._holdPulseStep || 0) + 1;
          if (note._holdPulseStep % 2 === 1) {
            emitPearl(state, "完美", note._snX, HIT_LINE_Y - 14, "#FFB74D", { mini: true });
          }
        }
        if (yTail >= HIT_LINE_Y - 12) {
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
          emitPearl(state, "长音完美", note._snX, HIT_LINE_Y - 16, "#FF9800");
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }
      }

      if (note.type === "tap" && yHead > HIT_LINE_Y + 38) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        state.floatingTexts.push({ text: "漏击", x: note._snX, y: HIT_LINE_Y - 12, life: 0.85, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }
      if (note.type === "hold" && !note.headHit && yHead > HIT_LINE_Y + 38) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        state.floatingTexts.push({ text: "漏击", x: note._snX, y: HIT_LINE_Y - 12, life: 0.85, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }

      if (note.type === "hold") {
        drawHoldTile3Slice(ctx, note._snX, yHead, yTail, note.isBeingHeld);
      } else {
        var fadeIn = Math.max(0.25, Math.min(1, (yHead - (TRACK_TOP_Y - 24)) / 40));
        drawTapTile(ctx, note._snX, yHead, fadeIn);
      }
    }

    // 3. 复用大珠小珠落玉盘蹦跳判定特效
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.renderPearlEffects === "function") {
      global.MusicXiaoRippleSceneEngine.renderPearlEffects(ctx, dt, state);
    }
  }

  // ===================== 3. 多指 4 轨落键点按与长按判定 =====================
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

  function xToCol(x) {
    var col = Math.floor((x - TRACK_LEFT) / COL_W);
    return Math.max(0, Math.min(3, col));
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
      if (pt.y < 240) continue; // 避开顶部轩台区
      var col = xToCol(pt.x);
      runtime.colPressed[col] = true;
      runtime.colGlow[col] = 1;

      var best = null;
      var bestErr = 99999;
      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.hit || note.missed || note.isBeingHeld) continue;
        if (note.type === "hold" && note.headHit) continue;
        ensureSuonaLayout(note, state);
        if (note._snCol !== col) continue;

        var geom = computeNoteY(note, state, curAudioTime);
        var err = Math.abs(geom.yHead - HIT_LINE_Y);
        if (err <= 54 && err < bestErr) {
          bestErr = err;
          best = { note: note, err: err };
        }
      }

      if (best) {
        var target = best.note;
        var isPerfect = best.err <= 24;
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
          emitPearl(state, jText, target._snX, HIT_LINE_Y - 14, jColor);
          runtime.activePointers[pt.id] = { col: col, noteId: null };
        } else if (target.type === "hold") {
          target.headHit = true;
          target.isBeingHeld = true;
          runtime.activePointers[pt.id] = { col: col, noteId: target.id };
          var holdPts = isPerfect ? 400 : 200;
          var hMult = 1 + Math.floor(state.combo / 10) * 0.1;
          state.score += Math.floor(holdPts * hMult);
          setScore(state.score);
          state.charActiveTimer = 320;
          if (playTone) playTone(target.lane, target.freq, target.durationSec || 0.9);
          emitPearl(state, isPerfect ? "完美" : "优秀", target._snX, HIT_LINE_Y - 14, isPerfect ? "#FFCA28" : "#66BB6A");
        }
      } else {
        runtime.activePointers[pt.id] = { col: col, noteId: null };
        if (playTone) playTone(Math.min(6, col * 2));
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

      // 仅当该列没有其他手指按住时取消列高亮
      var colStillHeld = false;
      var remKeys = Object.keys(runtime.activePointers);
      for (var rk = 0; rk < remKeys.length; rk++) {
        if (runtime.activePointers[remKeys[rk]].col === binding.col) {
          colStillHeld = true;
          break;
        }
      }
      if (!colStillHeld) runtime.colPressed[binding.col] = false;

      if (binding.noteId === null) continue;
      for (var i = 0; i < state.notes.length; i++) {
        var note = state.notes[i];
        if (note.type === "hold" && note.isBeingHeld && note.id === binding.noteId) {
          note.isBeingHeld = false;
          var geom = computeNoteY(note, state, curAudioTime);
          if (geom.yTail < HIT_LINE_Y - 32) {
            note.hit = true;
            note.missed = true;
            state.combo = 0;
            state.missCount += 1;
            setCombo(0);
            state.floatingTexts.push({ text: "断触", x: note._snX, y: HIT_LINE_Y - 14, life: 0.9, color: "#9E9E9E" });
          } else {
            note.hit = true;
            state.combo += 1;
            state.perfectCount += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            if (deps.setCombo) deps.setCombo(state.combo);
            if (deps.setMaxCombo) deps.setMaxCombo(state.maxCombo);
            runtime.comboPopAge = 0;
            emitPearl(state, "长音完美", note._snX, HIT_LINE_Y - 16, "#FF9800");
          }
          break;
        }
      }
    }
  }

  return {
    SCENE_ID: "suona_drop",
    BG_SRC: BG_SRC,
    TAP_SRC: TAP_SRC,
    HOLD_SRC: HOLD_SRC,
    COL_X: COL_X,
    HIT_LINE_Y: HIT_LINE_Y,
    resetTransientState: resetTransientState,
    ensureSuonaLayout: ensureSuonaLayout,
    renderFrame: renderFrame,
    handlePointerDown: handlePointerDown,
    handlePointerUp: handlePointerUp
  };
});

