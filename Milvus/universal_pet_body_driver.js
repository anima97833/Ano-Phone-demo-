/**
 * Milvus/universal_pet_body_driver.js (v1.0)
 * 通用活人身体驱动器（面向 Spine 绑骨 & 单图钢笔精修绑骨，100% 纯前端，零 Emoji）
 * - 每帧驱动视线追踪、二阶阻尼弹簧头部、自然双眨眼、闲置/3分钟犯困/8分钟打瞌睡、
 *   7 种情绪、6 种关键帧动作、摸摸/轻抚/晃晕转圈与真声口型同步
 * - 直接输出 SpineRigDriver / SpineRegionWarp / SpineMeshWarp 原生兼容的 CallFrame
 * - 视频通话接入外部真实面捕帧时自动让位，挂断后无缝恢复
 * - 导出：window.UniversalPetBodyDriver
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_UNIVERSAL_PET_BODY_DRIVER_LOADED__) return;
  global.__MILVUS_UNIVERSAL_PET_BODY_DRIVER_LOADED__ = true;

  var EASINGS = {
    linear: function (t) { return t; },
    easeIn: function (t) { return t * t; },
    easeOut: function (t) { return 1 - (1 - t) * (1 - t); },
    easeInOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  };

  // 归一化幅度 (-1..1) 的 6 种预设动作（遵循 Spine/MeshWarp 极性：正 pitch/eyeY=低头向下，负 pitch/eyeY=抬头向上）
  var CHOREO_PRESETS = {
    nod: [
      { vals: { pitch: 0.62, roll: 0.06 }, duration: 185, easing: "easeOut" },
      { vals: { pitch: -0.24, roll: 0 }, duration: 185, easing: "easeInOut" },
      { vals: { pitch: 0.38, roll: 0.04 }, duration: 150, easing: "easeInOut" },
      { vals: { pitch: 0, roll: 0 }, duration: 210, easing: "easeOut" }
    ],
    shake: [
      { vals: { yaw: -0.62, blink: 0.55 }, duration: 145, easing: "easeOut" },
      { vals: { yaw: 0.62, blink: 0.55 }, duration: 230, easing: "easeInOut" },
      { vals: { yaw: -0.35, blink: 0.25 }, duration: 180, easing: "easeInOut" },
      { vals: { yaw: 0, blink: 0 }, duration: 200, easing: "easeOut" }
    ],
    surprise: [
      { vals: { pitch: -0.45, roll: -0.18, mouth: 0.48 }, duration: 110, easing: "easeOut" },
      { vals: { pitch: -0.42, roll: -0.16, mouth: 0.42 }, duration: 850, easing: "linear" },
      { vals: { pitch: 0, roll: 0, mouth: 0 }, duration: 250, easing: "easeOut" }
    ],
    thinking: [
      { vals: { yaw: 0.36, pitch: -0.24, roll: 0.42, eyeX: 0.65, eyeY: -0.55 }, duration: 300, easing: "easeOut" },
      { vals: { yaw: 0.36, pitch: -0.24, roll: 0.42, eyeX: 0.65, eyeY: -0.55 }, duration: 1350, easing: "linear" },
      { vals: { yaw: 0, pitch: 0, roll: 0, eyeX: 0, eyeY: 0 }, duration: 320, easing: "easeInOut" }
    ],
    shy: [
      { vals: { yaw: -0.32, pitch: 0.36, roll: -0.38, eyeX: 0.5, eyeY: 0.25 }, duration: 250, easing: "easeOut" },
      { vals: { yaw: -0.26, pitch: 0.3, roll: -0.32, eyeX: 0.42, eyeY: 0.2 }, duration: 1050, easing: "linear" },
      { vals: { yaw: 0, pitch: 0, roll: 0, eyeX: 0, eyeY: 0 }, duration: 280, easing: "easeOut" }
    ],
    celebrate: [
      { vals: { roll: 0.48, pitch: -0.32, blink: 0.35 }, duration: 200, easing: "easeOut" },
      { vals: { roll: -0.48, pitch: -0.26, blink: 0.35 }, duration: 250, easing: "easeInOut" },
      { vals: { roll: 0.34, pitch: -0.2, blink: 0.2 }, duration: 210, easing: "easeInOut" },
      { vals: { roll: 0, pitch: 0, blink: 0 }, duration: 250, easing: "easeOut" }
    ]
  };

  // 7 种情绪映射到 SpineMeshWarp / SpineRigDriver 识别的情绪词
  var EMOTION_MAP = {
    neutral: "relaxed",
    happy: "happy",
    love: "happy",
    shy: "shy",
    sad: "sad",
    angry: "angry",
    gloomy: "sad"
  };

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail: detail }));
      }
    } catch (_) {}
  }

  function createSpring(stiffness, damping) {
    var pos = 0;
    var vel = 0;
    var k = stiffness || 110;
    var d = damping || 14;
    return {
      step: function (target, dt) {
        var acc = (target - pos) * k - vel * d;
        vel += acc * dt;
        pos += vel * dt;
        return pos;
      }
    };
  }

  var _activeController = null;

  function attach(opts) {
    var options = opts || {};
    var onFrame = typeof options.onFrame === "function" ? options.onFrame : null;
    if (!onFrame) return null;

    var kind = options.kind === "frames" ? "frames" : (options.kind === "cotton" ? "cotton" : "spine");
    var ampScale = kind === "frames" ? 0.58 : (kind === "cotton" ? 0.78 : 0.85);
    var containerEl = options.containerEl || null;
    var label = options.label || (kind === "frames" ? "单图钢笔绑骨" : (kind === "cotton" ? "2.5D 棉花娃娃" : "Spine 绑骨"));

    var rafId = 0;
    var paused = false;
    var externalCallActive = false;
    var detached = false;

    var lastNow = Date.now();
    var lastInteractAt = lastNow;
    var pointerTargetX = 0;
    var pointerTargetY = 0;
    var pointerActiveUntil = 0;
    var idleGazeX = 0;
    var idleGazeY = 0;
    var nextIdleLookAt = lastNow + 3200;

    var yawSpring = createSpring(110, 14);
    var pitchSpring = createSpring(110, 14);
    var rollSpring = createSpring(95, 13.5);
    var eyeX = 0;
    var eyeY = 0;

    // 眨眼状态机（输出 blinkClosed: 0=睁眼, 1=闭眼）
    var blinkPhase = "open";
    var blinkProgress = 0;
    var blinkClosed = 0;
    var nextBlinkAt = lastNow + 2200 + Math.random() * 2800;
    var doubleBlinkPending = false;

    // 情绪状态
    var targetEmotion = "neutral";
    var emotionHoldUntil = 0;

    // 动作编排器
    var choreoSteps = null;
    var choreoIdx = 0;
    var choreoElapsed = 0;
    var choreoStart = {};

    // 触摸手势与晕眩
    var dizzyUntil = 0;
    var shakeHistory = [];
    var lastShakeSign = 0;
    var strokeScore = 0;
    var lastStrokeAt = 0;

    // 口型槽
    var lipOpenY = 0;
    var lipUpdatedAt = 0;

    var onGlobalPointer = function (ev) {
      if (!containerEl || !ev) return;
      var rect = containerEl.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      var cx = rect.left + rect.width * 0.5;
      var cy = rect.top + rect.height * 0.38;
      pointerTargetX = clamp((ev.clientX - cx) / Math.max(180, rect.width * 2.2), -1, 1);
      // Spine/MeshWarp 坐标系：负 pitch/eyeY = 抬头向上，正 pitch/eyeY = 低头向下
      pointerTargetY = clamp((ev.clientY - cy) / Math.max(180, rect.height * 2.2), -1, 1);
      pointerActiveUntil = Date.now() + 2600;
      lastInteractAt = Date.now();
    };

    if (typeof global.addEventListener === "function") {
      global.addEventListener("pointermove", onGlobalPointer, { passive: true });
      global.addEventListener("pointerdown", onGlobalPointer, { passive: true });
    }

    function setEmotion(emoName, durationMs) {
      targetEmotion = EMOTION_MAP[emoName] ? emoName : "neutral";
      emotionHoldUntil = durationMs > 0 ? (Date.now() + durationMs) : 0;
      lastInteractAt = Date.now();
    }

    function playAction(actionName) {
      var steps = CHOREO_PRESETS[actionName];
      if (!steps || !steps.length) return false;
      choreoSteps = steps;
      choreoIdx = 0;
      choreoElapsed = 0;
      choreoStart = {};
      lastInteractAt = Date.now();
      return true;
    }

    function setLipSync(openY) {
      lipOpenY = clamp(Number(openY) || 0, 0, 1);
      lipUpdatedAt = Date.now();
      if (lipOpenY > 0.04) lastInteractAt = lipUpdatedAt;
    }

    function onPoke() {
      lastInteractAt = Date.now();
      if (Math.random() < 0.3) {
        setEmotion("shy", 2600);
        playAction("shy");
      } else {
        setEmotion("happy", 2400);
        playAction("nod");
      }
      emit("milvus-live2d-touch", { kind: "poke", bodyKind: kind, at: lastInteractAt });
    }

    function onDragVelocity(vx) {
      var now = Date.now();
      var v = Number(vx) || 0;
      if (Math.abs(v) < 0.5) {
        strokeScore = Math.max(0, strokeScore - 0.15);
        return;
      }
      lastInteractAt = now;
      if (Math.abs(v) >= 11) {
        var sign = v > 0 ? 1 : -1;
        if (sign !== lastShakeSign) {
          lastShakeSign = sign;
          shakeHistory.push(now);
          shakeHistory = shakeHistory.filter(function (t) { return now - t <= 1100; });
          if (shakeHistory.length >= 4 && now > dizzyUntil) {
            dizzyUntil = now + 2800;
            shakeHistory = [];
            setEmotion("gloomy", 2800);
            emit("milvus-live2d-touch", { kind: "dizzy", bodyKind: kind, at: now });
          }
        }
      } else if (Math.abs(v) >= 1.5 && Math.abs(v) <= 8.5) {
        strokeScore += 0.18;
        if (strokeScore >= 2.2 && now - lastStrokeAt > 2600) {
          lastStrokeAt = now;
          strokeScore = 0;
          setEmotion("love", 2600);
          emit("milvus-live2d-touch", { kind: "stroke", bodyKind: kind, at: now });
        }
      }
    }

    function stepFrame(nowArg) {
      var now = nowArg || Date.now();
      var dt = clamp((now - lastNow) / 1000, 0.001, 0.05);
      lastNow = now;

      if (paused || externalCallActive || (typeof document !== "undefined" && document.hidden)) {
        return null;
      }

      if (emotionHoldUntil > 0 && now >= emotionHoldUntil) {
        targetEmotion = "neutral";
        emotionHoldUntil = 0;
      }

      // 1. 动作编排器采样
      var choreoVals = null;
      if (choreoSteps && choreoIdx < choreoSteps.length) {
        var st = choreoSteps[choreoIdx];
        if (choreoElapsed === 0) {
          choreoStart = { yaw: 0, pitch: 0, roll: 0, eyeX: eyeX, eyeY: eyeY, blink: blinkClosed, mouth: 0 };
        }
        choreoElapsed += dt * 1000;
        var rawT = clamp(choreoElapsed / Math.max(1, st.duration), 0, 1);
        var et = (EASINGS[st.easing] || EASINGS.easeOut)(rawT);
        choreoVals = {};
        Object.keys(st.vals).forEach(function (k) {
          var a = choreoStart[k] !== undefined ? choreoStart[k] : 0;
          choreoVals[k] = a + (st.vals[k] - a) * et;
        });
        if (rawT >= 1) {
          choreoIdx++;
          choreoElapsed = 0;
          if (choreoIdx >= choreoSteps.length) choreoSteps = null;
        }
      }

      // 2. 闲置 / 犯困 / 打瞌睡
      var idleSec = (now - lastInteractAt) / 1000;
      var sleepMode = idleSec >= 480 ? "sleep" : (idleSec >= 180 ? "drowsy" : (idleSec >= 15 ? "idle" : "active"));

      var gx = 0;
      var gy = 0;
      if (now < pointerActiveUntil) {
        gx = pointerTargetX;
        gy = pointerTargetY;
      } else if (sleepMode === "idle") {
        if (now >= nextIdleLookAt) {
          idleGazeX = (Math.random() - 0.5) * 1.0;
          idleGazeY = (Math.random() - 0.45) * 0.6;
          nextIdleLookAt = now + 2800 + Math.random() * 3200;
        }
        gx = idleGazeX;
        gy = idleGazeY;
      } else if (sleepMode === "drowsy") {
        gx = Math.sin(now * 0.0005) * 0.22;
        gy = 0.32;
      } else if (sleepMode === "sleep") {
        gx = 0;
        gy = 0.58 + Math.sin(now * 0.0011) * 0.14;
      }

      // 3. 视线平滑 + 三轴弹簧头部
      var eyeAlpha = 1 - Math.exp(-dt * 12);
      eyeX += (gx - eyeX) * eyeAlpha;
      eyeY += (gy - eyeY) * eyeAlpha;

      var yaw = yawSpring.step(gx * 0.85, dt);
      var pitch = pitchSpring.step(gy * 0.72, dt);
      var roll = rollSpring.step(gx * -0.3 + Math.sin(now * 0.0012) * 0.08, dt);

      // 4. 自然眨眼状态机（0=睁, 1=闭）
      if (sleepMode === "sleep") {
        blinkClosed += (0.94 - blinkClosed) * (1 - Math.exp(-dt * 5));
      } else {
        var baseClosed = sleepMode === "drowsy" ? 0.42 : (targetEmotion === "love" ? 0.35 : 0);
        if (blinkPhase === "open") {
          blinkClosed += (baseClosed - blinkClosed) * (1 - Math.exp(-dt * 14));
          if (now >= nextBlinkAt) {
            blinkPhase = "closing";
            blinkProgress = 0;
          }
        } else if (blinkPhase === "closing") {
          blinkProgress += dt / 0.075;
          blinkClosed = baseClosed + (1 - baseClosed) * clamp(blinkProgress, 0, 1);
          if (blinkProgress >= 1) {
            blinkPhase = "opening";
            blinkProgress = 0;
          }
        } else if (blinkPhase === "opening") {
          blinkProgress += dt / 0.11;
          blinkClosed = baseClosed + (1 - baseClosed) * (1 - clamp(blinkProgress, 0, 1));
          if (blinkProgress >= 1) {
            blinkPhase = "open";
            if (doubleBlinkPending) {
              doubleBlinkPending = false;
              nextBlinkAt = now + 130;
            } else {
              doubleBlinkPending = Math.random() < 0.16;
              nextBlinkAt = now + (sleepMode === "drowsy" ? 1800 : 2500) + Math.random() * 3200;
            }
          }
        }
      }

      // 5. 叠加动作编排器
      var finalYaw = choreoVals && choreoVals.yaw !== undefined ? choreoVals.yaw : yaw;
      var finalPitch = choreoVals && choreoVals.pitch !== undefined ? choreoVals.pitch : pitch;
      var finalRoll = choreoVals && choreoVals.roll !== undefined ? choreoVals.roll : roll;
      var finalEyeX = choreoVals && choreoVals.eyeX !== undefined ? choreoVals.eyeX : eyeX;
      var finalEyeY = choreoVals && choreoVals.eyeY !== undefined ? choreoVals.eyeY : eyeY;
      var finalBlink = choreoVals && choreoVals.blink !== undefined ? Math.max(blinkClosed, choreoVals.blink) : blinkClosed;
      var finalMouth = (now - lipUpdatedAt < 250 && lipOpenY > 0.02)
        ? lipOpenY
        : (choreoVals && choreoVals.mouth !== undefined ? choreoVals.mouth : 0);

      // 6. 晃晕转圈层
      if (now < dizzyUntil) {
        var rem = (dizzyUntil - now) / 2800;
        var w = Math.min(1, rem * 3);
        var ang = now * 0.016;
        finalYaw = Math.cos(ang) * 0.78 * w;
        finalPitch = Math.sin(ang) * 0.52 * w;
        finalRoll = Math.sin(ang * 1.2) * 0.68 * w;
        finalEyeX = Math.cos(ang * 1.8) * 0.9 * w;
        finalEyeY = Math.sin(ang * 1.8) * 0.9 * w;
        finalMouth = Math.max(finalMouth, 0.35 * w);
      }

      var scaledYaw = clamp(finalYaw * ampScale, -1, 1);
      var scaledPitch = clamp(finalPitch * ampScale, -1, 1);
      var scaledRoll = clamp(finalRoll * ampScale, -1, 1);
      var outEyeY = kind === "cotton" ? clamp(-finalEyeY, -1, 1) : clamp(finalEyeY, -1, 1);

      var frame = {
        source: "universal_body_driver",
        headYaw: scaledYaw,
        headPitch: scaledPitch,
        headRoll: scaledRoll,
        headY: scaledYaw * 0.55,
        headX: scaledPitch * 0.45,
        headZ: scaledRoll * 0.42,
        bodyZ: scaledRoll * 0.30,
        eyeX: clamp(finalEyeX, -1, 1),
        eyeY: outEyeY,
        blink: clamp(finalBlink, 0, 1),
        blinkLeft: clamp(finalBlink, 0, 1),
        blinkRight: clamp(finalBlink, 0, 1),
        speaking: finalMouth > 0.03,
        lip: { active: finalMouth > 0.03, level: clamp(finalMouth, 0, 1), aa: clamp(finalMouth, 0, 1), ou: clamp(finalMouth * 0.22, 0, 0.45) },
        emotion: EMOTION_MAP[targetEmotion] || "relaxed",
        gesture: choreoSteps ? "nod" : "idle"
      };

      try { onFrame(frame); } catch (_) {}
      return frame;
    }

    function loop() {
      if (detached) return;
      stepFrame();
      if (typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(loop);
      }
    }

    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(loop);
    }

    function detach() {
      detached = true;
      if (rafId) {
        try { cancelAnimationFrame(rafId); } catch (_) {}
        rafId = 0;
      }
      if (typeof global.removeEventListener === "function") {
        global.removeEventListener("pointermove", onGlobalPointer);
        global.removeEventListener("pointerdown", onGlobalPointer);
      }
      try { onFrame(null); } catch (_) {}
      if (_activeController === api) _activeController = null;
    }

    var report = {
      isUniversal: true,
      bodyKind: kind,
      bodyLabel: label,
      presentStandard: 16,
      totalStandard: 16,
      totalParams: 12,
      missingStandard: []
    };

    var api = {
      stepFrame: stepFrame,
      setEmotion: setEmotion,
      playAction: playAction,
      toggleProp: function () { return false; },
      listProps: function () { return []; },
      getActiveProps: function () { return []; },
      setLipSync: setLipSync,
      onPoke: onPoke,
      onDragVelocity: onDragVelocity,
      setPaused: function (p) { paused = Boolean(p); },
      setExternalCallFrameActive: function (active) { externalCallActive = Boolean(active); },
      getReport: function () { return report; },
      detach: detach
    };

    _activeController = api;
    emit("milvus-live2d-attached", { report: report, props: [] });
    return api;
  }

  global.UniversalPetBodyDriver = {
    version: "1.0.0",
    attach: attach,
    getActive: function () { return _activeController; }
  };
})(typeof window !== "undefined" ? window : globalThis);

