/**
 * Milvus/music_konghou_scene_engine.js
 * 修武扬文 · 音律训练 第三场景「秋枫箜篌 · 竖弦点按」独立引擎
 *
 * 1:1 对照 音律2.jpg、音律2-示例.jpg 与 音符.png：
 * 1. 音符不掉落：在箜篌 7 根竖直白弦的指定位置，从零到有柔和绽放浮现（音符.png + 外圈向内收缩的暖金缩圈提示环），玩家直接点按/长按即可得分。
 * 2. 真实拨弦震颤物理：每次点按或长按某根竖弦，该根琴弦触发弹性正弦波微颤发光。
 * 3. 左上角「连击×N / 判定字样」精准排布于箜篌左曲臂上方；右上角原位绘制最高连击与当前得分；秋枫轩台居中站立人物立绘。
 * 4. 复用「大珠小珠落玉盘」蹦跳判定特效，100% 兼容自由模式、导入歌曲与简谱演奏，全程零 Emoji。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MusicKonghouSceneEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BG_SRC = "./音律2.jpg";
  var NOTE_SRC = "./音符.png";
  var CANVAS_W = 360;
  var CANVAS_H = 640;

  // 音律2.jpg (1200x2664) 下移 58px 避让顶部 HUD 按钮，完整保留秋枫轩台、8 弦与底梁流苏
  var SCENE_OFFSET_Y = 58;
  var SCENE_H = CANVAS_H - SCENE_OFFSET_Y; // 582px
  var BG_CROP_RATIO = 0.90;

  // 7 条音轨精准对齐下移后 音律2.jpg 中 7 根主竖白弦的 X 坐标与起止 Y 坐标
  var STRING_X = [74, 110, 146, 181, 216, 252, 287];
  var STRING_TOP_Y = [298, 281, 272, 268, 266, 265, 264];
  var STRING_BOT_Y = 542;

  // 音符出现在琴弦上的舒适点按 Y 区间
  var NOTE_MIN_Y = 326;
  var NOTE_MAX_Y = 502;

  // 从零到有显现节奏
  var APPEAR_LEAD_SEC = 1.2;  // 提前 1.2s 开始从零到有绽放并伴随缩圈
  var BLOOM_SEC = 0.42;       // 音符主体从 0 缩放至 1 的耗时
  var FREEPLAY_HIT_X = 340;
  var FREEPLAY_SPEED = 250;

  var bgImg = null;
  var bgLoaded = false;
  var noteImg = null;
  var noteLoaded = false;

  var runtime = {
    clockSec: 0,
    activePointers: {}, // pointerId -> { noteId, lane }
    stringVib: [0, 0, 0, 0, 0, 0, 0], // 每根弦的拨弦振幅（衰减至 0）
    hitRipples: [],     // 原地拨弦金枫涟漪 { x, y, r, alpha, color }
    holdTickAccum: 0,
    lastJudgeText: "",
    lastJudgeColor: "#D97A36",
    lastJudgeAge: 99
  };

  function ensureAssetsLoaded() {
    if (typeof global.Image !== "function") return;
    if (!bgImg) {
      bgImg = new global.Image();
      bgImg.onload = function () { bgLoaded = true; };
      bgImg.onerror = function () { bgLoaded = false; };
      bgImg.src = BG_SRC;
    }
    if (!noteImg) {
      noteImg = new global.Image();
      noteImg.onload = function () { noteLoaded = true; };
      noteImg.onerror = function () { noteLoaded = false; };
      noteImg.src = NOTE_SRC;
    }
  }

  function resetTransientState() {
    runtime.clockSec = 0;
    runtime.activePointers = {};
    runtime.stringVib = [0, 0, 0, 0, 0, 0, 0];
    runtime.hitRipples = [];
    runtime.holdTickAccum = 0;
    runtime.lastJudgeText = "";
    runtime.lastJudgeAge = 99;
  }

  function easeOutBack(t) {
    var c1 = 1.35;
    var c3 = c1 + 1;
    var p = Math.max(0, Math.min(1, t)) - 1;
    return 1 + c3 * p * p * p + c1 * p * p;
  }

  function getCurrentTimeSec(state, audioCtx) {
    if (state && state.customMode && audioCtx) {
      var offsetSec = (global.MusicRhythmEngine ? global.MusicRhythmEngine.getPrefs().offsetMs || 0 : 0) / 1000;
      return Math.max(0, audioCtx.currentTime - (state.startTime || 0) + offsetSec);
    }
    return runtime.clockSec;
  }

  function triggerStringPluck(lane, amp) {
    var idx = Math.max(0, Math.min(6, Number(lane) || 0));
    runtime.stringVib[idx] = Math.min(10, Math.max(runtime.stringVib[idx], amp || 6.5));
  }

  function setCornerJudge(text, color) {
    runtime.lastJudgeText = text || "";
    runtime.lastJudgeColor = color || "#D97A36";
    runtime.lastJudgeAge = 0;
  }

  function emitPearl(state, text, x, y, color, opts) {
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.spawnPearlJudgment === "function") {
      global.MusicXiaoRippleSceneEngine.spawnPearlJudgment(state, text, x, y, -Math.PI * 0.5, color, opts);
    } else {
      state.floatingTexts.push({ text: text, x: x, y: y - 16, life: 1, color: color || "#FFCA28" });
    }
  }

  function spawnPluckRipple(x, y, color) {
    runtime.hitRipples.push({
      x: x,
      y: y,
      r: 14,
      alpha: 0.92,
      color: color || "#FFB74D"
    });
  }

  // 为每颗音符一次性锁定它所在的琴弦与静止点按高度（不掉落！）
  function ensureKonghouLayout(note, state, curTimeSec) {
    if (note._khInit) return;

    var lane = Math.max(0, Math.min(6, Number(note.lane) || 0));
    var hitTime = 0;
    if (state.customMode && typeof note.time === "number" && isFinite(note.time)) {
      hitTime = note.time;
    } else {
      var remainSec = Math.max(0.75, (FREEPLAY_HIT_X - (note.x || 0)) / FREEPLAY_SPEED);
      hitTime = curTimeSec + remainSec;
    }

    var durSec = 0;
    if (note.type === "hold") {
      durSec = Number(note.durationSec) || ((Number(note.length) || 170) / FREEPLAY_SPEED);
      durSec = Math.max(0.45, Math.min(1.6, durSec));
    }

    // 结合音符 ID/时间在琴弦上生成优雅错落的点按高度，并避开同弦相邻音符重叠
    var seed = Math.abs(Math.sin((hitTime * 3.7 + lane * 1.9 + (note.id || 0) * 11.3)));
    var y = NOTE_MIN_Y + seed * (NOTE_MAX_Y - NOTE_MIN_Y);
    if (state && Array.isArray(state.notes)) {
      for (var i = 0; i < state.notes.length; i++) {
        var other = state.notes[i];
        if (!other || other === note || !other._khInit || other.hit || other.missed) continue;
        if (other._khLane === lane && Math.abs(other._khY - y) < 52 && Math.abs(other._khHitTime - hitTime) < 1.5) {
          y = y > (NOTE_MIN_Y + NOTE_MAX_Y) * 0.5 ? (NOTE_MIN_Y + 26 + seed * 60) : (NOTE_MAX_Y - 26 - seed * 60);
          break;
        }
      }
    }

    note._khInit = true;
    note._khLane = lane;
    note._khX = STRING_X[lane];
    note._khY = Math.round(y);
    note._khHitTime = hitTime;
    note._khEndTime = hitTime + durSec;
  }

  // ===================== 1. 场景、立绘、计分与琴弦震颤绘制 =====================
  function drawBackground(ctx) {
    ensureAssetsLoaded();
    // 顶部 58px 暖木檐栏底色（自然承接顶栏 HUD，避免遮挡轩台立绘与计分牌）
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
      grad.addColorStop(0, "#E8DEC8");
      grad.addColorStop(0.55, "#F6F0DF");
      grad.addColorStop(1, "#D6E3CE");
      ctx.fillStyle = grad;
      ctx.fillRect(0, SCENE_OFFSET_Y, CANVAS_W, SCENE_H);

      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
      ctx.lineWidth = 1.6;
      for (var i = 0; i < STRING_X.length; i++) {
        ctx.beginPath();
        ctx.moveTo(STRING_X[i], STRING_TOP_Y[i]);
        ctx.lineTo(STRING_X[i], STRING_BOT_Y);
        ctx.stroke();
      }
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
    var targetH = 132;
    var targetW = Math.min(168, targetH * aspect);
    var actualH = targetW / aspect;

    var bounceY = isPlayingPose ? -Math.sin(Math.min(1, state.charActiveTimer / 300) * Math.PI) * 5 : 0;
    var drawX = 180 - targetW / 2;
    var drawY = 216 - actualH + bounceY;

    ctx.save();
    if (isPlayingPose) {
      ctx.shadowColor = "rgba(255, 198, 112, 0.55)";
      ctx.shadowBlur = 14;
    }
    ctx.drawImage(currImg, drawX, drawY, targetW, actualH);
    ctx.restore();
  }

  function drawEmbeddedScoreboard(ctx, state) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // 右上「最高连击」数字（随背景整体下移，完整避开「待机/弹奏」按钮）
    ctx.font = 'bold 17px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 250, 240, 0.88)";
    ctx.fillStyle = "#8C3B2B";
    var comboStr = String(state.maxCombo || 0);
    ctx.strokeText(comboStr, 319, 146);
    ctx.fillText(comboStr, 319, 146);

    // 右上「当前得分」数字
    ctx.font = 'bold 16px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
    ctx.fillStyle = "#5C3D2E";
    var scoreStr = String(state.score || 0);
    ctx.strokeText(scoreStr, 319, 179);
    ctx.fillText(scoreStr, 319, 179);
    ctx.restore();
  }

  // 左上角「(连击×N) / 判定字样」（随背景下移，位于「邀名士同席」下方留白处）
  function drawCornerComboAndJudge(ctx, state, dt) {
    runtime.lastJudgeAge += dt;
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    if (state.combo > 0) {
      var comboPop = runtime.lastJudgeAge < 0.16 ? (1 + (1 - runtime.lastJudgeAge / 0.16) * 0.18) : 1;
      ctx.save();
      ctx.translate(16, 228);
      ctx.scale(comboPop, comboPop);
      ctx.font = 'bold 18px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255, 250, 240, 0.92)";
      ctx.fillStyle = "#B84A2C";
      var label = "连击 ×" + state.combo;
      ctx.strokeText(label, 0, 0);
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }

    if (runtime.lastJudgeText && runtime.lastJudgeAge < 0.95) {
      var jAlpha = Math.max(0, Math.min(1, 1 - Math.max(0, runtime.lastJudgeAge - 0.5) / 0.45));
      var jScale = runtime.lastJudgeAge < 0.14 ? (0.72 + easeOutBack(runtime.lastJudgeAge / 0.14) * 0.34) : 1;
      ctx.save();
      ctx.globalAlpha = jAlpha;
      ctx.translate(18, 254);
      ctx.scale(jScale, jScale);
      ctx.font = 'bold 20px "GuanKiapTsingKhai", "Microsoft YaHei", serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255, 252, 244, 0.94)";
      ctx.fillStyle = runtime.lastJudgeColor;
      ctx.strokeText(runtime.lastJudgeText, 0, 0);
      ctx.fillText(runtime.lastJudgeText, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // 绘制拨弦发光弹性震颤（仅在被拨动或长按的竖弦上显现）
  function drawVibratingStrings(ctx, dt) {
    ctx.save();
    for (var i = 0; i < STRING_X.length; i++) {
      var amp = runtime.stringVib[i];
      if (amp <= 0.15) {
        runtime.stringVib[i] = 0;
        continue;
      }
      runtime.stringVib[i] = Math.max(0, amp - dt * 15);
      var x = STRING_X[i];
      var topY = STRING_TOP_Y[i];
      var midY = (topY + STRING_BOT_Y) * 0.5;
      var offset = Math.sin(runtime.clockSec * 52 + i * 1.7) * amp;
      var glowAlpha = Math.min(0.85, amp / 7);

      ctx.strokeStyle = "rgba(255, 212, 128, " + glowAlpha.toFixed(3) + ")";
      ctx.lineWidth = 2.6;
      ctx.shadowColor = "rgba(255, 178, 86, 0.7)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.quadraticCurveTo(x + offset, midY, x, STRING_BOT_Y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 绘制原地从零到有浮现的 音符.png（含缩圈提示环 + 长按环形进度）
  function drawStationaryStringNote(ctx, note, timeToHit, curTimeSec) {
    var elapsedAppear = APPEAR_LEAD_SEC - timeToHit;
    if (elapsedAppear <= 0 && !note.isBeingHeld) return;

    var bloomT = note.isBeingHeld ? 1 : Math.max(0, Math.min(1, elapsedAppear / BLOOM_SEC));
    var alpha = note.isBeingHeld ? 1 : Math.min(1, bloomT * 1.15);
    var scale = note.isBeingHeld ? 1.08 : (0.16 + 0.84 * easeOutBack(bloomT));
    var isNear = !note.isBeingHeld && Math.abs(timeToHit) <= 0.24;
    var drawSize = 40 * scale * (isNear ? 1.06 : 1);
    var x = note._khX;
    var y = note._khY;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    // 1. 外圈暖金缩圈（从外向音符边缘收缩，hitTime 瞬间与音符重合，指示最佳按压时机）
    if (!note.isBeingHeld && timeToHit > -0.18) {
      var ringProg = Math.max(0, Math.min(1, 1 - timeToHit / APPEAR_LEAD_SEC));
      var ringR = 46 - ringProg * 25; // 46px -> 21px
      var ringAlpha = Math.min(0.9, 0.28 + ringProg * 0.65);
      ctx.strokeStyle = note.type === "hold"
        ? "rgba(236, 134, 68, " + ringAlpha.toFixed(3) + ")"
        : "rgba(218, 162, 86, " + ringAlpha.toFixed(3) + ")";
      ctx.lineWidth = isNear ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(19, ringR), 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. 长音符专属外环 / 长按期间环形蓄力进度
    if (note.type === "hold") {
      if (note.isBeingHeld) {
        var sweepDur = Math.max(0.01, note._khEndTime - note._khHitTime);
        var holdProg = Math.max(0, Math.min(1, (curTimeSec - note._khHitTime) / sweepDur));
        // 暖杏金发光底晕
        ctx.fillStyle = "rgba(255, 190, 96, 0.28)";
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();

        // 环形长按进度弧（0° -> 360°）
        ctx.strokeStyle = "rgba(255, 158, 56, 0.95)";
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + holdProg * Math.PI * 2);
        ctx.stroke();
      } else {
        // 长音符轻虚线外圈提示需长按
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "rgba(216, 114, 58, 0.72)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, drawSize * 0.56, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. 音符主体（使用 ./音符.png）
    if (isNear || note.isBeingHeld) {
      ctx.shadowColor = "rgba(255, 200, 102, 0.78)";
      ctx.shadowBlur = 12;
    }
    if (noteImg && noteLoaded && noteImg.naturalWidth > 0) {
      ctx.drawImage(noteImg, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    } else {
      ctx.fillStyle = "rgba(186, 134, 88, 0.88)";
      ctx.strokeStyle = "#8C5428";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, drawSize * 0.44, 0, Math.PI * 2);
      ctx.fill();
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
    drawCornerComboAndJudge(ctx, state, dt);
    drawVibratingStrings(ctx, dt);

    // 1. 自由模式刷音符 / 导入音频与简谱同步伴奏
    if (!state.customMode && !state.paused) {
      state.spawnTimer -= dt * 1000;
      if (state.spawnTimer <= 0) {
        var lane = Math.floor(Math.random() * 7);
        var isHold = Math.random() > 0.78;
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
        state.spawnTimer = 500 + Math.random() * 520;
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

    // 2. 绘制所有静止点按音符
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

      ensureKonghouLayout(note, state, curTimeSec);
      var timeToHit = note._khHitTime - curTimeSec;

      if (timeToHit > APPEAR_LEAD_SEC && !note.isBeingHeld) continue;

      if (note.type === "hold" && note.isBeingHeld) {
        triggerStringPluck(note._khLane, 5.0);
        if (doHoldTick && !state.paused) {
          state.score += 35;
          setScore(state.score);
          state.charActiveTimer = Math.max(state.charActiveTimer, 180);
          note._holdPulseStep = (note._holdPulseStep || 0) + 1;
          if (note._holdPulseStep % 2 === 1) {
            emitPearl(state, "完美", note._khX, note._khY, "#FFB74D", { mini: true });
          }
        }
        if (curTimeSec >= note._khEndTime - 0.06) {
          note.hit = true;
          note.isBeingHeld = false;
          state.score += 500;
          state.combo += 1;
          state.perfectCount += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          setScore(state.score);
          setCombo(state.combo);
          setMaxCombo(state.maxCombo);
          triggerStringPluck(note._khLane, 8.5);
          spawnPluckRipple(note._khX, note._khY, "#FFCA28");
          setCornerJudge("长音完美", "#D97A2B");
          emitPearl(state, "长音完美", note._khX, note._khY, "#FF9800");
          if (!state.customMode) state.notes.splice(i, 1);
          continue;
        }
      }

      if (timeToHit < -0.36 && !note.isBeingHeld) {
        note.missed = true;
        state.combo = 0;
        state.missCount += 1;
        setCombo(0);
        setCornerJudge("漏击", "#9E9E9E");
        state.floatingTexts.push({ text: "漏击", x: note._khX, y: note._khY - 14, life: 0.85, color: "#9E9E9E" });
        if (!state.customMode) state.notes.splice(i, 1);
        continue;
      }

      drawStationaryStringNote(ctx, note, timeToHit, curTimeSec);
    }

    // 3. 击打涟漪
    for (var rIdx = runtime.hitRipples.length - 1; rIdx >= 0; rIdx--) {
      var rp = runtime.hitRipples[rIdx];
      rp.r += 95 * dt;
      rp.alpha -= 2.3 * dt;
      if (rp.alpha <= 0) {
        runtime.hitRipples.splice(rIdx, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. 复用大珠小珠蹦跳判定渲染
    if (global.MusicXiaoRippleSceneEngine && typeof global.MusicXiaoRippleSceneEngine.renderPearlEffects === "function") {
      global.MusicXiaoRippleSceneEngine.renderPearlEffects(ctx, dt, state);
    }
  }

  // ===================== 3. 多指点按判定 =====================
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
        ensureKonghouLayout(note, state, curTimeSec);

        // 只要音符已经浮现出来即可按，离最佳缩圈点越近判定越高（±0.48s 宽容窗，兼顾直观手感和节拍感）
        var timeErr = Math.abs(note._khHitTime - curTimeSec);
        if (note._khHitTime - curTimeSec > APPEAR_LEAD_SEC * 0.72 || timeErr > 0.48) continue;

        var dx = pt.x - note._khX;
        var dy = pt.y - note._khY;
        var touchDist = Math.sqrt(dx * dx + dy * dy);
        if (touchDist > 52) continue;

        var metric = touchDist + timeErr * 45;
        if (metric < bestMetric) {
          bestMetric = metric;
          best = { note: note, timeErr: timeErr };
        }
      }

      if (best) {
        var target = best.note;
        var isPerfect = best.timeErr <= 0.22;
        var hitX = target._khX;
        var hitY = target._khY;

        triggerStringPluck(target._khLane, 8.0);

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
          spawnPluckRipple(hitX, hitY, jColor);
          setCornerJudge(jText, isPerfect ? "#D97A2B" : "#4E8E5A");
          emitPearl(state, jText, hitX, hitY, jColor);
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
          spawnPluckRipple(hitX, hitY, "#FF8A65");
          setCornerJudge(isPerfect ? "完美" : "优秀", "#D97A2B");
          emitPearl(state, isPerfect ? "完美" : "优秀", hitX, hitY, isPerfect ? "#FFCA28" : "#66BB6A");
        }
      } else {
        // 空拨最近的一根竖弦：发出清脆弦音与微颤，不计分
        var nearestLane = 0;
        var minDx = 999;
        for (var li = 0; li < STRING_X.length; li++) {
          var d = Math.abs(pt.x - STRING_X[li]);
          if (d < minDx) { minDx = d; nearestLane = li; }
        }
        triggerStringPluck(nearestLane, 4.5);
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
          if (curTimeSec < note._khEndTime - 0.24) {
            note.hit = true;
            note.missed = true;
            state.combo = 0;
            state.missCount += 1;
            setCombo(0);
            setCornerJudge("断触", "#9E9E9E");
            state.floatingTexts.push({ text: "断触", x: note._khX, y: note._khY - 14, life: 0.9, color: "#9E9E9E" });
          } else {
            note.hit = true;
            state.combo += 1;
            state.perfectCount += 1;
            if (state.combo > state.maxCombo) state.maxCombo = state.combo;
            if (deps.setCombo) deps.setCombo(state.combo);
            if (deps.setMaxCombo) deps.setMaxCombo(state.maxCombo);
            spawnPluckRipple(note._khX, note._khY, "#FFCA28");
            setCornerJudge("长音完美", "#D97A2B");
            emitPearl(state, "长音完美", note._khX, note._khY, "#FF9800");
          }
          break;
        }
      }
    }
  }

  return {
    SCENE_ID: "konghou_maple",
    BG_SRC: BG_SRC,
    NOTE_SRC: NOTE_SRC,
    STRING_X: STRING_X,
    resetTransientState: resetTransientState,
    ensureKonghouLayout: ensureKonghouLayout,
    renderFrame: renderFrame,
    handlePointerDown: handlePointerDown,
    handlePointerUp: handlePointerUp
  };
});

