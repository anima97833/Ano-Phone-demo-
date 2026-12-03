/**
 * Milvus/phone_sense_engine.js (v1.0)
 * 鸢小手机「现实体感感知引擎」独立净室自研模块（100% 纯前端，零 Emoji，零后端依赖）
 * - 三路隐私优先本地感知：
 *   1. 摇一摇 (shake)：去重力加速度峰值检测 + 4s 冷却
 *   2. 倾斜转动 (tilt)：重力向量屏幕旋转修正 + 初始姿态圆均值自动校准 + 3s 冷却
 *   3. 对屏吹气 (blow)：本机 WebAudio 底噪自适应 + 持续气流检测 + 5s 冷却（音频永不离机）
 * - 与桌宠活人身体（Live2D / Spine / 单图绑骨）实时联动，0 Token 消耗
 * - 90 秒短时语义队列：发下一条传讯时低优先级顺带告知名士，不额外发起请求、消费即清
 * - 自动与 VoiceStudioEngine 语音输入 (STT) 麦克风互斥，避免录音冲突
 * - 导出：window.PhoneSenseEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_PHONE_SENSE_ENGINE_LOADED__) return;
  global.__MILVUS_PHONE_SENSE_ENGINE_LOADED__ = true;

  var PREF_KEY = "milvus_phone_sense_pref_v1";
  var QUEUE_TTL_MS = 90000;
  var MAX_QUEUE_LEN = 2;

  var DEFAULT_PREF = {
    syncToChat: true,
    drivePetBody: true,
    gravityPhysics: true
  };

  function loadPref() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(PREF_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === "object") return Object.assign({}, DEFAULT_PREF, p);
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_PREF);
  }

  function savePref(patch) {
    var next = Object.assign(loadPref(), patch || {});
    try {
      if (global.localStorage) global.localStorage.setItem(PREF_KEY, JSON.stringify(next));
    } catch (_) {}
    emit("milvus-phone-sense-state", getDiagnostics());
    return next;
  }

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail: detail }));
      }
    } catch (_) {}
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function wrapDeg180(deg) {
    var a = Number(deg) || 0;
    while (a > 180) a -= 360;
    while (a < -180) a += 360;
    return a;
  }

  function circularMeanDeg(arr) {
    if (!arr || !arr.length) return 0;
    var s = 0;
    var c = 0;
    for (var i = 0; i < arr.length; i++) {
      var r = arr[i] * Math.PI / 180;
      s += Math.sin(r);
      c += Math.cos(r);
    }
    return Math.atan2(s, c) * 180 / Math.PI;
  }

  function getScreenAngle() {
    try {
      if (global.screen && global.screen.orientation && typeof global.screen.orientation.angle === "number") {
        return ((global.screen.orientation.angle % 360) + 360) % 360;
      }
      if (typeof global.orientation === "number") {
        return ((global.orientation % 360) + 360) % 360;
      }
    } catch (_) {}
    return 0;
  }

  // ==========================================
  // 1. 设备能力检测与状态诊断
  // ==========================================
  function detectCapabilities() {
    var secure = Boolean(global.isSecureContext);
    var hasMotion = Boolean(secure && typeof global.DeviceMotionEvent !== "undefined");
    var hasOrient = Boolean(secure && typeof global.DeviceOrientationEvent !== "undefined");
    var hasMic = Boolean(secure && global.navigator && global.navigator.mediaDevices && typeof global.navigator.mediaDevices.getUserMedia === "function");
    var needsMotionPerm = Boolean(hasMotion && typeof global.DeviceMotionEvent.requestPermission === "function");
    return {
      secureContext: secure,
      motion: hasMotion,
      orientation: hasOrient,
      microphone: hasMic,
      needsIosPermission: needsMotionPerm
    };
  }

  var _activeCleanups = {}; // key -> fn
  var _lastEvent = null;
  var _eventQueue = []; // { event, direction, strength, at, summary }

  function getDiagnostics() {
    return {
      capabilities: detectCapabilities(),
      active: {
        shake: Boolean(_activeCleanups.shake),
        tilt: Boolean(_activeCleanups.tilt),
        blow: Boolean(_activeCleanups.blow)
      },
      pref: loadPref(),
      lastEvent: _lastEvent,
      queuedCount: pruneQueue().length
    };
  }

  function pruneQueue() {
    var now = Date.now();
    _eventQueue = _eventQueue.filter(function (item) { return now - item.at <= QUEUE_TTL_MS; });
    if (_eventQueue.length > MAX_QUEUE_LEN) {
      _eventQueue = _eventQueue.slice(-MAX_QUEUE_LEN);
    }
    return _eventQueue;
  }

  // ==========================================
  // 2. 统一事件分发（联动桌宠身体 + 入传讯队列）
  // ==========================================
  function getActivePetBody() {
    if (global.Live2DBodyPipeline && typeof global.Live2DBodyPipeline.getActive === "function") {
      var l2d = global.Live2DBodyPipeline.getActive();
      if (l2d) return l2d;
    }
    if (global.UniversalPetBodyDriver && typeof global.UniversalPetBodyDriver.getActive === "function") {
      return global.UniversalPetBodyDriver.getActive();
    }
    return null;
  }

  function showPetBubble(text) {
    if (global.Live2DBodyBridge && typeof global.Live2DBodyBridge.showTouchBubble === "function") {
      global.Live2DBodyBridge.showTouchBubble(text);
    }
  }

  // ==========================================
  // 2.5 桌宠 2D 重力模拟物理（东倒西歪 + 滑坡 + 撞边软弹）
  // ==========================================
  var _gravState = {
    gx: 0,
    gy: 0,
    simGx: 0,
    simGy: 0,
    simUntil: 0,
    blowLift: 0,
    simBlowLift: 0,
    simBlowUntil: 0,
    floatingActive: false,
    vx: 0,
    vy: 0,
    tiltDeg: 0,
    squishX: 1,
    squishY: 1,
    rafId: 0,
    lastTs: 0,
    lastBounceBubbleAt: 0
  };

  function getPetPhysicsHandle() {
    if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.getPhysicsHandle === "function") {
      return global.HomeDollPetEngine.getPhysicsHandle();
    }
    return null;
  }

  function resetPetGravityTransform() {
    var h = getPetPhysicsHandle();
    if (h && h.stageEl) {
      h.stageEl.style.transform = "";
    }
    _gravState.vx = 0;
    _gravState.vy = 0;
    _gravState.tiltDeg = 0;
    _gravState.squishX = 1;
    _gravState.squishY = 1;
  }

  function stepGravityPhysics(nowArg) {
    _gravState.rafId = 0;
    var now = nowArg || Date.now();
    var dt = _gravState.lastTs ? clamp((now - _gravState.lastTs) / 1000, 0.004, 0.05) : 0.016;
    _gravState.lastTs = now;

    var pref = loadPref();
    var h = getPetPhysicsHandle();
    if (!pref.gravityPhysics || !h || !h.rootEl || !h.stageEl || h.isBusy() || (typeof document !== "undefined" && document.hidden)) {
      _gravState.vx *= 0.8;
      _gravState.vy *= 0.8;
      if (_activeCleanups.tilt || now < _gravState.simUntil) {
        if (typeof requestAnimationFrame === "function") {
          _gravState.rafId = requestAnimationFrame(function () { stepGravityPhysics(); });
        }
      }
      return;
    }

    var gx = now < _gravState.simUntil ? _gravState.simGx : _gravState.gx;
    var gy = now < _gravState.simUntil ? _gravState.simGy : _gravState.gy;
    var activeBlow = Math.max(_gravState.blowLift, now < _gravState.simBlowUntil ? _gravState.simBlowLift : 0);

    var rect = h.rootEl.getBoundingClientRect();
    var vp = h.getViewport ? h.getViewport() : { w: global.innerWidth || 390, h: global.innerHeight || 844 };
    var box = h.getBox ? h.getBox() : { w: rect.width || 156, h: rect.height || 198 };

    var minX = -box.w * 0.12;
    var maxX = Math.max(minX, vp.w - box.w * 0.88);
    var minY = 44;
    var maxY = Math.max(minY, vp.h - box.h * 0.92);

    var curX = Number.isFinite(parseFloat(h.rootEl.style.left)) ? parseFloat(h.rootEl.style.left) : rect.left;
    var curY = Number.isFinite(parseFloat(h.rootEl.style.top)) ? parseFloat(h.rootEl.style.top) : rect.top;

    // 1) 吹气气球升力：吹气力度越大，目标飘浮高度越高；停吹后像气球/羽毛一样悠悠飘落
    var ax = 0;
    var ay = 0;
    var targetTilt = clamp(gx * 26 + (_gravState.vx * 0.018), -28, 28);

    if (activeBlow > 0.05) {
      _gravState.floatingActive = true;
      var liftSpan = Math.max(40, maxY - minY);
      // 吹气力度 0.15~1.0 映射到目标悬停高度（轻吹离地 25~45%，猛吹直达顶部）
      var targetY = maxY - liftSpan * clamp(activeBlow * 0.96, 0.15, 0.98);
      var dyToTarget = targetY - curY;
      ay = dyToTarget * 7.2;
      // 气球在气流里轻微左右摇曳
      ax = Math.sin(now * 0.0065) * 140 * activeBlow;
      targetTilt = Math.sin(now * 0.0055) * (10 + activeBlow * 12);
      _gravState.squishX += ((1 - activeBlow * 0.06) - _gravState.squishX) * (1 - Math.exp(-dt * 10));
      _gravState.squishY += ((1 + activeBlow * 0.07) - _gravState.squishY) * (1 - Math.exp(-dt * 10));
      _gravState.vx = (_gravState.vx + ax * dt) * Math.pow(0.18, dt);
      _gravState.vy = (_gravState.vy + ay * dt) * Math.pow(0.16, dt);
    } else if (_gravState.floatingActive && curY < maxY - 1.5 && Math.abs(gy) <= 0.28) {
      // 停吹后像气球缓缓飘落（低重力 + 左右落叶微摆）
      ay = 340;
      ax = Math.sin(now * 0.0042) * 75;
      targetTilt = Math.sin(now * 0.0042) * 11;
      _gravState.vx = (_gravState.vx + ax * dt) * Math.pow(0.22, dt);
      _gravState.vy = clamp((_gravState.vy + ay * dt) * Math.pow(0.32, dt), -420, 210);
    } else {
      if (_gravState.floatingActive && curY >= maxY - 2) {
        _gravState.floatingActive = false;
        _gravState.squishX = 1.09;
        _gravState.squishY = 0.91;
      }
      // 2) 超过摩擦死区（0.28）开始重力滑坡
      var dead = 0.28;
      ax = Math.abs(gx) > dead ? (gx > 0 ? gx - dead : gx + dead) * 1450 : 0;
      ay = Math.abs(gy) > dead ? (gy > 0 ? gy - dead : gy + dead) * 1350 : 0;
      _gravState.vx = (_gravState.vx + ax * dt) * Math.pow(0.14, dt);
      _gravState.vy = (_gravState.vy + ay * dt) * Math.pow(0.14, dt);
    }

    _gravState.tiltDeg += (targetTilt - _gravState.tiltDeg) * (1 - Math.exp(-dt * 11));

    var nx = curX + _gravState.vx * dt;
    var ny = curY + _gravState.vy * dt;

    var bounced = false;
    var bounceAxis = "";
    if (nx < minX) {
      nx = minX;
      if (_gravState.vx < -160) { bounced = true; bounceAxis = "x"; }
      _gravState.vx = -_gravState.vx * 0.42;
    } else if (nx > maxX) {
      nx = maxX;
      if (_gravState.vx > 160) { bounced = true; bounceAxis = "x"; }
      _gravState.vx = -_gravState.vx * 0.42;
    }
    if (ny < minY) {
      ny = minY;
      if (_gravState.vy < -160) { bounced = true; bounceAxis = "y"; }
      _gravState.vy = -_gravState.vy * 0.42;
    } else if (ny > maxY) {
      ny = maxY;
      if (_gravState.vy > 160) { bounced = true; bounceAxis = "y"; }
      _gravState.vy = -_gravState.vy * 0.42;
    }

    if (Math.abs(nx - curX) > 0.05 || Math.abs(ny - curY) > 0.05) {
      h.rootEl.style.left = nx.toFixed(1) + "px";
      h.rootEl.style.top = ny.toFixed(1) + "px";
    }

    // 3) 撞边果冻软弹挤压与表情冒泡
    if (bounced) {
      if (bounceAxis === "x") {
        _gravState.squishX = 0.85;
        _gravState.squishY = 1.15;
      } else {
        _gravState.squishX = 1.15;
        _gravState.squishY = 0.85;
      }
      var body = getActivePetBody();
      if (body && typeof body.playAction === "function") body.playAction("surprise");
      if (now - _gravState.lastBounceBubbleAt > 3200) {
        _gravState.lastBounceBubbleAt = now;
        showPetBubble(bounceAxis === "x" ? "砰！撞到屏边啦，快扶我一把！" : "哎呀滑下去啦！");
      }
    }

    _gravState.squishX += (1 - _gravState.squishX) * (1 - Math.exp(-dt * 14));
    _gravState.squishY += (1 - _gravState.squishY) * (1 - Math.exp(-dt * 14));

    h.stageEl.style.transformOrigin = "50% 82%";
    h.stageEl.style.transition = "none";
    h.stageEl.style.transform =
      "rotate(" + _gravState.tiltDeg.toFixed(2) + "deg) scale(" +
      _gravState.squishX.toFixed(3) + "," + _gravState.squishY.toFixed(3) + ")";

    var settled = !_activeCleanups.tilt && !_gravState.floatingActive &&
      now >= _gravState.simUntil && now >= _gravState.simBlowUntil && _gravState.blowLift <= 0.02 &&
      Math.abs(_gravState.vx) < 4 && Math.abs(_gravState.vy) < 4 &&
      Math.abs(_gravState.tiltDeg) < 0.35 &&
      Math.abs(_gravState.squishX - 1) < 0.005 && Math.abs(_gravState.squishY - 1) < 0.005;

    if (!settled && typeof requestAnimationFrame === "function") {
      _gravState.rafId = requestAnimationFrame(function () { stepGravityPhysics(); });
    } else if (settled) {
      h.stageEl.style.transform = "";
    }
  }

  function ensureGravityLoop() {
    if (!_gravState.rafId && typeof requestAnimationFrame === "function") {
      _gravState.lastTs = Date.now();
      _gravState.rafId = requestAnimationFrame(function () { stepGravityPhysics(); });
    }
  }

  function setContinuousGravity(gx, gy) {
    _gravState.gx = clamp(Number(gx) || 0, -1, 1);
    _gravState.gy = clamp(Number(gy) || 0, -1, 1);
    ensureGravityLoop();
  }

  function pulseSimulatedGravity(gx, gy, durationMs) {
    _gravState.simGx = clamp(Number(gx) || 0, -1, 1);
    _gravState.simGy = clamp(Number(gy) || 0, -1, 1);
    _gravState.simUntil = Date.now() + (durationMs || 950);
    ensureGravityLoop();
  }

  function pulseSimulatedBlow(strength, durationMs) {
    _gravState.simBlowLift = clamp(Number(strength) || 0.5, 0.15, 1);
    _gravState.simBlowUntil = Date.now() + (durationMs || 1200);
    ensureGravityLoop();
  }

  function dispatchSenseEvent(payload) {
    var now = Date.now();
    var ev = {
      type: "sensor_event",
      event: payload.event,
      direction: payload.direction || "",
      strength: Math.round(clamp(payload.strength || 0.6, 0.1, 1) * 100) / 100,
      at: now,
      simulated: Boolean(payload.simulated)
    };
    _lastEvent = ev;

    var pref = loadPref();

    // 1) 实时驱动桌宠物理身体（0 Token 消耗）
    if (pref.drivePetBody) {
      var body = getActivePetBody();
      if (ev.event === "device_shaken") {
        if (body && typeof body.onDragVelocity === "function") {
          body.onDragVelocity(18);
          body.onDragVelocity(-18);
          body.onDragVelocity(18);
          body.onDragVelocity(-18);
        }
        showPetBubble("停、停下……别晃小手机啦，头好晕！");
      } else if (ev.event === "blow") {
        if (body) {
          if (typeof body.setEmotion === "function") body.setEmotion("shy", 2800);
          if (typeof body.playAction === "function") body.playAction("shy");
        }
        showPetBubble("呀……别突然对着屏幕吹气呀。");
      } else if (ev.event === "device_rotated") {
        if (body) {
          if (typeof body.setEmotion === "function") body.setEmotion("happy", 2200);
          if (typeof body.playAction === "function") body.playAction(ev.direction === "forward" ? "nod" : "surprise");
        }
        var dirCn = ev.direction === "left" ? "左边" : (ev.direction === "right" ? "右边" : (ev.direction === "forward" ? "前边" : "后边"));
        showPetBubble("咦，怎么把小手机往" + dirCn + "歪啦？");
      }
    }

    // 2) 写入 90 秒短时传讯体感队列
    if (pref.syncToChat) {
      pruneQueue();
      var summary = "";
      if (ev.event === "device_shaken") summary = "轻轻摇晃了手机（强度 " + ev.strength + "）";
      else if (ev.event === "blow") summary = "对着手机屏幕吹了一口气（强度 " + ev.strength + "）";
      else if (ev.event === "device_rotated") {
        var dMap = { left: "向左倾斜", right: "向右倾斜", forward: "向前倾倒", back: "向后仰起" };
        summary = "把手机" + (dMap[ev.direction] || "转动") + "了一下";
      }
      if (summary) {
        _eventQueue.push({ event: ev.event, summary: summary, at: now });
        pruneQueue();
      }
    }

    emit("milvus-phone-sense-event", ev);
    emit("milvus-phone-sense-state", getDiagnostics());
    return ev;
  }

  // ==========================================
  // 3. iOS 传感器权限申请 + 三路净室感知实现
  // ==========================================
  async function requestMotionPermissionIfNeeded() {
    if (typeof global.DeviceMotionEvent !== "undefined" && typeof global.DeviceMotionEvent.requestPermission === "function") {
      var res = await global.DeviceMotionEvent.requestPermission();
      if (res !== "granted") throw new Error("未授予手机动作传感器权限");
    }
  }

  async function enableShake() {
    if (_activeCleanups.shake) return true;
    var caps = detectCapabilities();
    if (!caps.motion) throw new Error("当前设备或非 HTTPS 环境不支持加速度传感器");
    await requestMotionPermissionIfNeeded();

    var lastFiredAt = 0;
    var lastPeakAt = 0;
    var peakCount = 0;

    var onMotion = function (e) {
      if (typeof document !== "undefined" && document.hidden) return;
      var acc = e.acceleration;
      var mag = 0;
      if (acc && (acc.x !== null || acc.y !== null || acc.z !== null)) {
        mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      } else if (e.accelerationIncludingGravity) {
        var g = e.accelerationIncludingGravity;
        mag = Math.abs(Math.hypot(g.x || 0, g.y || 0, g.z || 0) - 9.81);
      }
      if (mag < 13.5) return;
      var now = Date.now();
      if (now - lastPeakAt < 650) peakCount++;
      else peakCount = 1;
      lastPeakAt = now;

      if (peakCount >= 2 && now - lastFiredAt >= 4000) {
        lastFiredAt = now;
        peakCount = 0;
        dispatchSenseEvent({
          event: "device_shaken",
          strength: clamp((mag - 12) / 18, 0.25, 1)
        });
      }
    };

    global.addEventListener("devicemotion", onMotion);
    _activeCleanups.shake = function () {
      global.removeEventListener("devicemotion", onMotion);
    };
    emit("milvus-phone-sense-state", getDiagnostics());
    return true;
  }

  async function enableTilt() {
    if (_activeCleanups.tilt) return true;
    var caps = detectCapabilities();
    if (!caps.motion) throw new Error("当前设备或非 HTTPS 环境不支持重力传感器");
    await requestMotionPermissionIfNeeded();

    var rollSamples = [];
    var pitchSamples = [];
    var baseRoll = null;
    var basePitch = null;
    var lastFiredAt = 0;

    var resetCalibration = function () {
      rollSamples = [];
      pitchSamples = [];
      baseRoll = null;
      basePitch = null;
    };

    var onMotion = function (e) {
      if (typeof document !== "undefined" && document.hidden) return;
      var g = e.accelerationIncludingGravity;
      if (!g || (g.x === null && g.y === null && g.z === null)) return;

      var angle = getScreenAngle();
      var gx = Number(g.x) || 0;
      var gy = Number(g.y) || 0;
      var gz = Number(g.z) || 0;
      var sx = gx;
      var sy = gy;
      if (angle === 90) { sx = -gy; sy = gx; }
      else if (angle === 180) { sx = -gx; sy = -gy; }
      else if (angle === 270) { sx = gy; sy = -gx; }

      var roll = Math.atan2(sx, -sy) * 180 / Math.PI;
      var pitch = Math.atan2(gz, Math.hypot(sx, sy) || 1) * 180 / Math.PI;

      if (baseRoll === null) {
        rollSamples.push(roll);
        pitchSamples.push(pitch);
        if (rollSamples.length >= 18) {
          baseRoll = circularMeanDeg(rollSamples);
          basePitch = circularMeanDeg(pitchSamples);
        }
        return;
      }

      var now = Date.now();
      var dRoll = wrapDeg180(roll - baseRoll);
      var dPitch = wrapDeg180(pitch - basePitch);

      // 连续重力向量喂给桌宠 2D 物理（东倒西歪 + 滑坡弹边）
      setContinuousGravity(clamp(dRoll / 42, -1, 1), clamp(dPitch / 42, -1, 1));

      if (now - lastFiredAt < 3000) return;

      if (Math.abs(dRoll) >= 32) {
        lastFiredAt = now;
        dispatchSenseEvent({
          event: "device_rotated",
          direction: dRoll > 0 ? "right" : "left",
          strength: clamp(Math.abs(dRoll) / 70, 0.25, 1)
        });
      } else if (Math.abs(dPitch) >= 38) {
        lastFiredAt = now;
        dispatchSenseEvent({
          event: "device_rotated",
          direction: dPitch > 0 ? "forward" : "back",
          strength: clamp(Math.abs(dPitch) / 75, 0.25, 1)
        });
      }
    };

    var onVis = function () { if (!document.hidden) resetCalibration(); };
    global.addEventListener("devicemotion", onMotion);
    global.addEventListener("orientationchange", resetCalibration);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);

    _activeCleanups.tilt = function () {
      global.removeEventListener("devicemotion", onMotion);
      global.removeEventListener("orientationchange", resetCalibration);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
      _gravState.gx = 0;
      _gravState.gy = 0;
      resetPetGravityTransform();
    };
    emit("milvus-phone-sense-state", getDiagnostics());
    return true;
  }

  async function enableBlow() {
    if (_activeCleanups.blow) return true;
    var caps = detectCapabilities();
    if (!caps.microphone) throw new Error("吹气检测需要 HTTPS 环境与麦克风权限");

    var stream = await global.navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false
    });
    var Ctor = global.AudioContext || global.webkitAudioContext;
    if (!Ctor) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      throw new Error("当前浏览器不支持 WebAudio");
    }
    var ctx = new Ctor();
    var src = ctx.createMediaStreamSource(stream);
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.35;
    src.connect(analyser);

    var buf = new Float32Array(analyser.fftSize);
    var baselineVals = [];
    var noiseFloor = 0.04;
    var calibrated = false;
    var loudSince = 0;
    var lastFiredAt = 0;
    var stopped = false;
    var rafId = 0;

    function tick() {
      if (stopped) return;
      if (typeof document === "undefined" || !document.hidden) {
        analyser.getFloatTimeDomainData(buf);
        var sumSq = 0;
        for (var i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
        var rms = Math.sqrt(sumSq / buf.length);

        if (!calibrated) {
          baselineVals.push(rms);
          if (baselineVals.length >= 45) {
            var avg = baselineVals.reduce(function (a, b) { return a + b; }, 0) / baselineVals.length;
            noiseFloor = Math.max(0.025, Math.min(0.18, avg));
            calibrated = true;
          }
        } else {
          var threshold = Math.max(0.09, noiseFloor * 3.1);
          var now = Date.now();
          if (rms >= threshold) {
            var liveLift = clamp((rms - threshold) / 0.22 + 0.2, 0.18, 1);
            _gravState.blowLift += (liveLift - _gravState.blowLift) * 0.35;
            ensureGravityLoop();
            if (!loudSince) loudSince = now;
            if (now - loudSince >= 170 && now - lastFiredAt >= 5000) {
              lastFiredAt = now;
              loudSince = 0;
              dispatchSenseEvent({
                event: "blow",
                strength: liveLift
              });
            }
          } else {
            _gravState.blowLift *= 0.82;
            if (_gravState.blowLift < 0.02) _gravState.blowLift = 0;
            loudSince = 0;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    _activeCleanups.blow = function () {
      stopped = true;
      _gravState.blowLift = 0;
      if (rafId) try { cancelAnimationFrame(rafId); } catch (_) {}
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (_) {}
      try { ctx.close(); } catch (_) {}
    };
    emit("milvus-phone-sense-state", getDiagnostics());
    return true;
  }

  function disable(name) {
    if (_activeCleanups[name]) {
      try { _activeCleanups[name](); } catch (_) {}
      delete _activeCleanups[name];
      emit("milvus-phone-sense-state", getDiagnostics());
    }
  }

  function disableAll() {
    Object.keys(_activeCleanups).forEach(function (k) { disable(k); });
  }

  function pauseBlowForStt() {
    if (_activeCleanups.blow) {
      disable("blow");
      return true;
    }
    return false;
  }

  function simulateEvent(kind) {
    if (kind === "shake") return dispatchSenseEvent({ event: "device_shaken", strength: 0.78, simulated: true });
    if (kind === "blow" || kind === "blow_soft") {
      pulseSimulatedBlow(0.38, 1200);
      return dispatchSenseEvent({ event: "blow", strength: 0.38, simulated: true });
    }
    if (kind === "blow_strong") {
      pulseSimulatedBlow(0.95, 1600);
      return dispatchSenseEvent({ event: "blow", strength: 0.95, simulated: true });
    }
    if (kind === "tilt_left") {
      pulseSimulatedGravity(-0.92, 0, 950);
      return dispatchSenseEvent({ event: "device_rotated", direction: "left", strength: 0.78, simulated: true });
    }
    if (kind === "tilt_right") {
      pulseSimulatedGravity(0.92, 0, 950);
      return dispatchSenseEvent({ event: "device_rotated", direction: "right", strength: 0.78, simulated: true });
    }
    if (kind === "tilt_up") {
      pulseSimulatedGravity(0, -0.9, 900);
      return dispatchSenseEvent({ event: "device_rotated", direction: "back", strength: 0.75, simulated: true });
    }
    if (kind === "tilt_down") {
      pulseSimulatedGravity(0, 0.9, 900);
      return dispatchSenseEvent({ event: "device_rotated", direction: "forward", strength: 0.75, simulated: true });
    }
    return null;
  }

  // ==========================================
  // 4. 传讯低优先级体感微提示（同步返回，消费即清）
  // ==========================================
  function buildPromptBlock() {
    var pref = loadPref();
    if (!pref.syncToChat) return "";
    var list = pruneQueue();
    if (!list.length) return "";
    var now = Date.now();
    var lines = list.map(function (it) {
      var sec = Math.max(1, Math.round((now - it.at) / 1000));
      return "- 约 " + sec + " 秒前，对方" + it.summary + "。";
    });
    _eventQueue = [];
    return "\n【现实体感微提示（低优先级，自然顺带回应即可，切勿生硬播报技术词）】\n" + lines.join("\n");
  }

  // ==========================================
  // 5. 桌宠设置页「手机体感感知」卡片（零 Emoji）
  // ==========================================
  function PhoneSenseSettingsCard() {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var _s1 = React.useState(getDiagnostics);
    var diag = _s1[0], setDiag = _s1[1];
    var _s2 = React.useState("");
    var tip = _s2[0], setTip = _s2[1];

    React.useEffect(function () {
      var onState = function () { setDiag(getDiagnostics()); };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("milvus-phone-sense-state", onState);
        return function () { global.removeEventListener("milvus-phone-sense-state", onState); };
      }
    }, []);

    var pill = function (active) {
      return {
        padding: "6px 10px",
        borderRadius: "10px",
        border: active ? "1px solid #1E5F50" : "1px solid #E5E7EB",
        background: active ? "#1E5F50" : "#F9FAFB",
        color: active ? "#FFFFFF" : "#374151",
        fontSize: "11.5px",
        fontWeight: active ? 600 : 500,
        cursor: "pointer"
      };
    };

    var toggleSensor = async function (name) {
      setTip("");
      try {
        if (diag.active[name]) {
          disable(name);
          setTip("已关闭该项感知");
        } else {
          if (name === "shake") await enableShake();
          else if (name === "tilt") await enableTilt();
          else if (name === "blow") await enableBlow();
          setTip("已开启，现在可以摇一摇、倾斜或对着麦克风吹气试试");
        }
      } catch (err) {
        setTip((err && err.message) || "开启失败，请确认使用 HTTPS 并授予权限");
      }
    };

    var caps = diag.capabilities || {};
    var capSummary = (caps.secureContext ? "HTTPS 正常" : "需 HTTPS 才能开传感器") +
      " · 动作传感：" + (caps.motion ? "支持" : "无") +
      " · 麦克风：" + (caps.microphone ? "支持" : "无");

    return h(
      "div",
      {
        style: {
          background: "#FFFFFF",
          borderRadius: "16px",
          padding: "14px 16px",
          boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      h(
        "div",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
        h("div", { style: { fontSize: "14px", fontWeight: 700, color: "#1F2937" } }, "手机现实体感感知（摇晃 / 倾斜 / 吹气）"),
        (diag.active.shake || diag.active.tilt || diag.active.blow) && h(
          "button",
          { type: "button", style: pill(false), onClick: disableAll },
          "全部关闭"
        )
      ),
      h(
        "div",
        { style: { fontSize: "11.5px", color: "#4B5563", background: "#F4FAF8", padding: "7px 10px", borderRadius: "10px", lineHeight: 1.5 } },
        capSummary + "（纯本机分析，绝不上传录音）"
      ),
      h(
        "div",
        { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
        h("button", { type: "button", style: pill(diag.active.shake), onClick: function () { toggleSensor("shake"); } }, diag.active.shake ? "摇一摇：已开" : "开启摇一摇"),
        h("button", { type: "button", style: pill(diag.active.tilt), onClick: function () { toggleSensor("tilt"); } }, diag.active.tilt ? "倾斜转动：已开" : "开启倾斜转动"),
        h("button", { type: "button", style: pill(diag.active.blow), onClick: function () { toggleSensor("blow"); } }, diag.active.blow ? "吹气检测：已开" : "开启吹气检测")
      ),
      h(
        "div",
        { style: { display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "12px", color: "#374151" } },
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          h("input", {
            type: "checkbox",
            checked: Boolean(diag.pref && diag.pref.drivePetBody),
            onChange: function (e) { savePref({ drivePetBody: e.target.checked }); }
          }),
          "实时联动桌宠反应"
        ),
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          h("input", {
            type: "checkbox",
            checked: Boolean(diag.pref && diag.pref.gravityPhysics !== false),
            onChange: function (e) {
              savePref({ gravityPhysics: e.target.checked });
              if (!e.target.checked) resetPetGravityTransform();
            }
          }),
          "重力东倒西歪滑坡"
        ),
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          h("input", {
            type: "checkbox",
            checked: Boolean(diag.pref && diag.pref.syncToChat),
            onChange: function (e) { savePref({ syncToChat: e.target.checked }); }
          }),
          "同步体感给传讯名士"
        )
      ),
      h(
        "div",
        null,
        h("div", { style: { fontSize: "11px", color: "#6B7280", marginBottom: "5px" } }, "桌面 / 快捷模拟测试"),
        h(
          "div",
          { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("shake"); } }, "模拟摇一摇"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("blow_soft"); } }, "轻吹飘起"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("blow_strong"); } }, "猛吹上天"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("tilt_left"); } }, "左倾滑倒"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("tilt_right"); } }, "右倾滑倒"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("tilt_up"); } }, "上倾上滑"),
          h("button", { type: "button", style: pill(false), onClick: function () { simulateEvent("tilt_down"); } }, "下倾下滑")
        )
      ),
      tip && h("div", { style: { fontSize: "11.5px", color: "#7B4A38", lineHeight: 1.45 } }, tip)
    );
  }

  global.PhoneSenseEngine = {
    version: "1.0.0",
    detectCapabilities: detectCapabilities,
    getDiagnostics: getDiagnostics,
    loadPref: loadPref,
    savePref: savePref,
    enableShake: enableShake,
    enableTilt: enableTilt,
    enableBlow: enableBlow,
    disable: disable,
    disableAll: disableAll,
    pauseBlowForStt: pauseBlowForStt,
    simulateEvent: simulateEvent,
    buildPromptBlock: buildPromptBlock,
    PhoneSenseSettingsCard: PhoneSenseSettingsCard
  };
})(typeof window !== "undefined" ? window : globalThis);
