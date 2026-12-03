/**
 * Milvus/live2d_body_pipeline.js (v1.0)
 * 鸢小手机「Live2D 活人感分层参数管线」独立引擎（100% 纯前端，零 Emoji，零外部依赖）
 * 借鉴 zziying/ai-live2d-body-starter 与 airi 参数管线分层思想：
 *  1. ModelProfile 自动体检 + 非标模型角度范围自动缩放（防转头顶死或动作发蔫）
 *  2. 每帧有序参数管线（Setup -> Gaze/Spring -> Blink -> Idle/Sleep -> Emotion -> Exp3Overlay -> Choreo -> LipSync -> Dizzy -> Props）
 *  3. 二阶阻尼弹簧头部动力学 + 自然眨眼状态机（含偶发双眨眼，自动让位）
 *  4. 闲置东张西望 -> 3分钟犯困 -> 8分钟打瞌睡生命节律
 *  5. 7 种标准情绪平滑过渡 + 6 种关键帧动作编排器（nod/shake/surprise/thinking/shy/celebrate）
 *  6. .exp3.json 叠加模式 + 道具独立开关（眼镜/配饰不衰减）
 *  7. 触摸物理反馈：轻点瞟一眼(poke)、轻抚眯眼笑(stroke)、快晃晕眩转圈(dizzy)
 *  8. 预留实时口型槽 setLipSync(openY, form)，供 Phase 2 对接 IndexTTS-2 / VoiceStudioEngine
 * 导出：window.Live2DBodyPipeline
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_LIVE2D_BODY_PIPELINE_LOADED__) return;
  global.__MILVUS_LIVE2D_BODY_PIPELINE_LOADED__ = true;

  var STD_HALF_RANGE = {
    ParamAngleX: 30,
    ParamAngleY: 30,
    ParamAngleZ: 30,
    ParamBodyAngleX: 10,
    ParamEyeBallX: 1,
    ParamEyeBallY: 1
  };

  var STANDARD_PARAMS = [
    ["ParamAngleX", "头部左右转（视线追踪/摇头）"],
    ["ParamAngleY", "头部上下转（点头/打瞌睡）"],
    ["ParamAngleZ", "头部歪头"],
    ["ParamBodyAngleX", "身体跟随摆动"],
    ["ParamEyeBallX", "眼神左右追踪"],
    ["ParamEyeBallY", "眼神上下追踪"],
    ["ParamEyeLOpen", "左眼开合（眨眼/犯困）"],
    ["ParamEyeROpen", "右眼开合（眨眼/犯困）"],
    ["ParamEyeLSmile", "左眼眯眼笑"],
    ["ParamEyeRSmile", "右眼眯眼笑"],
    ["ParamMouthOpenY", "张嘴（口型同步）"],
    ["ParamMouthForm", "嘴型（微笑/撇嘴）"],
    ["ParamBrowLY", "左眉高低（情绪）"],
    ["ParamBrowRY", "右眉高低（情绪）"],
    ["ParamCheek", "脸红特效"],
    ["ParamBreath", "呼吸律动"]
  ];

  // 7 种标准情绪参数表
  var BUILTIN_EMOTIONS = {
    neutral: {},
    happy: {
      ParamEyeLSmile: 0.85,
      ParamEyeRSmile: 0.85,
      ParamMouthForm: 0.9,
      ParamBrowLY: 0.25,
      ParamBrowRY: 0.25,
      ParamCheek: 0.35
    },
    love: {
      ParamEyeLSmile: 1.0,
      ParamEyeRSmile: 1.0,
      ParamMouthForm: 0.95,
      ParamBrowLY: 0.3,
      ParamBrowRY: 0.3,
      ParamCheek: 0.85
    },
    shy: {
      ParamEyeLSmile: 0.55,
      ParamEyeRSmile: 0.55,
      ParamMouthForm: 0.35,
      ParamBrowLY: -0.25,
      ParamBrowRY: -0.25,
      ParamCheek: 1.0
    },
    sad: {
      ParamEyeLOpen: 0.72,
      ParamEyeROpen: 0.72,
      ParamMouthForm: -0.75,
      ParamBrowLY: -0.75,
      ParamBrowRY: -0.75
    },
    angry: {
      ParamEyeLOpen: 0.88,
      ParamEyeROpen: 0.88,
      ParamMouthForm: -0.65,
      ParamBrowLY: -0.9,
      ParamBrowRY: -0.9,
      ParamBrowLAngle: -0.8,
      ParamBrowRAngle: -0.8
    },
    gloomy: {
      ParamEyeLOpen: 0.62,
      ParamEyeROpen: 0.62,
      ParamMouthForm: -0.45,
      ParamBrowLY: -0.5,
      ParamBrowRY: -0.5
    }
  };

  // 6 种内置关键帧动作编排器预设
  var EASINGS = {
    linear: function (t) { return t; },
    easeIn: function (t) { return t * t; },
    easeOut: function (t) { return 1 - (1 - t) * (1 - t); },
    easeInOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  };

  var CHOREO_PRESETS = {
    nod: [
      { params: { ParamAngleY: -20, ParamBodyAngleX: 2 }, duration: 190, easing: "easeOut" },
      { params: { ParamAngleY: 7 }, duration: 190, easing: "easeInOut" },
      { params: { ParamAngleY: -12 }, duration: 150, easing: "easeInOut" },
      { params: { ParamAngleY: 0, ParamBodyAngleX: 0 }, duration: 220, easing: "easeOut" }
    ],
    shake: [
      { params: { ParamAngleX: -19, ParamBodyAngleX: -2, ParamEyeLOpen: 0.25, ParamEyeROpen: 0.25 }, duration: 150, easing: "easeOut" },
      { params: { ParamAngleX: 19, ParamBodyAngleX: 2, ParamEyeLOpen: 0.25, ParamEyeROpen: 0.25 }, duration: 240, easing: "easeInOut" },
      { params: { ParamAngleX: -11, ParamBodyAngleX: -1, ParamEyeLOpen: 0.6, ParamEyeROpen: 0.6 }, duration: 190, easing: "easeInOut" },
      { params: { ParamAngleX: 0, ParamBodyAngleX: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1 }, duration: 210, easing: "easeOut" }
    ],
    surprise: [
      { params: { ParamAngleY: 14, ParamAngleZ: -4, ParamBodyAngleX: -4, ParamEyeLOpen: 1.25, ParamEyeROpen: 1.25, ParamBrowLY: 0.95, ParamBrowRY: 0.95, ParamMouthOpenY: 0.45 }, duration: 110, easing: "easeOut" },
      { params: { ParamAngleY: 14, ParamAngleZ: -4, ParamBodyAngleX: -4, ParamEyeLOpen: 1.25, ParamEyeROpen: 1.25, ParamBrowLY: 0.95, ParamBrowRY: 0.95, ParamMouthOpenY: 0.45 }, duration: 900, easing: "linear" },
      { params: { ParamAngleY: 0, ParamAngleZ: 0, ParamBodyAngleX: 0, ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamBrowLY: 0, ParamBrowRY: 0, ParamMouthOpenY: 0 }, duration: 260, easing: "easeOut" }
    ],
    thinking: [
      { params: { ParamAngleX: 12, ParamAngleY: 8, ParamAngleZ: 12, ParamEyeBallX: 0.65, ParamEyeBallY: 0.55, ParamBrowLY: 0.3, ParamBrowRY: -0.35 }, duration: 320, easing: "easeOut" },
      { params: { ParamAngleX: 12, ParamAngleY: 8, ParamAngleZ: 12, ParamEyeBallX: 0.65, ParamEyeBallY: 0.55, ParamBrowLY: 0.3, ParamBrowRY: -0.35 }, duration: 1400, easing: "linear" },
      { params: { ParamAngleX: 0, ParamAngleY: 0, ParamAngleZ: 0, ParamEyeBallX: 0, ParamEyeBallY: 0, ParamBrowLY: 0, ParamBrowRY: 0 }, duration: 340, easing: "easeInOut" }
    ],
    shy: [
      { params: { ParamAngleX: -10, ParamAngleY: -12, ParamAngleZ: -11, ParamEyeBallX: 0.55, ParamEyeBallY: -0.25, ParamCheek: 1.0 }, duration: 260, easing: "easeOut" },
      { params: { ParamAngleX: -8, ParamAngleY: -10, ParamAngleZ: -10, ParamEyeBallX: 0.45, ParamEyeBallY: -0.2, ParamCheek: 1.0 }, duration: 1100, easing: "linear" },
      { params: { ParamAngleX: 0, ParamAngleY: 0, ParamAngleZ: 0, ParamEyeBallX: 0, ParamEyeBallY: 0, ParamCheek: 0.3 }, duration: 300, easing: "easeOut" }
    ],
    celebrate: [
      { params: { ParamAngleZ: 14, ParamAngleY: 10, ParamBodyAngleX: 6, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamMouthForm: 1 }, duration: 210, easing: "easeOut" },
      { params: { ParamAngleZ: -14, ParamAngleY: 8, ParamBodyAngleX: -6, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamMouthForm: 1 }, duration: 260, easing: "easeInOut" },
      { params: { ParamAngleZ: 10, ParamAngleY: 6, ParamBodyAngleX: 4, ParamEyeLSmile: 1, ParamEyeRSmile: 1, ParamMouthForm: 1 }, duration: 220, easing: "easeInOut" },
      { params: { ParamAngleZ: 0, ParamAngleY: 0, ParamBodyAngleX: 0, ParamEyeLSmile: 0.6, ParamEyeRSmile: 0.6, ParamMouthForm: 0.6 }, duration: 260, easing: "easeOut" }
    ]
  };

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail: detail }));
      }
    } catch (_) {}
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  // ==========================================
  // 1. 模型参数体检 & 非标角度比例自动换算
  // ==========================================
  function probeModelProfile(coreModel, cdiNames) {
    var ranges = {};
    var defaults = {};
    var angleScale = {};
    var paramIds = [];
    var namesMap = cdiNames || {};

    try {
      var count = typeof coreModel.getParameterCount === "function" ? coreModel.getParameterCount() : 0;
      for (var i = 0; i < count; i++) {
        var id = typeof coreModel.getParameterId === "function"
          ? coreModel.getParameterId(i)
          : (coreModel._parameterIds && coreModel._parameterIds[i]);
        if (!id) continue;
        var min = typeof coreModel.getParameterMinimumValue === "function" ? coreModel.getParameterMinimumValue(i) : -1;
        var max = typeof coreModel.getParameterMaximumValue === "function" ? coreModel.getParameterMaximumValue(i) : 1;
        var def = typeof coreModel.getParameterDefaultValue === "function" ? coreModel.getParameterDefaultValue(i) : 0;
        ranges[id] = { min: min, max: max, def: def };
        defaults[id] = def;
        paramIds.push(id);
      }
    } catch (_) {}

    Object.keys(STD_HALF_RANGE).forEach(function (id) {
      var r = ranges[id];
      if (!r) return;
      var half = Math.max(Math.abs(r.min), Math.abs(r.max));
      if (half > 0.01) {
        angleScale[id] = half / STD_HALF_RANGE[id];
      }
    });

    var missingStandard = [];
    var presentStandard = 0;
    for (var s = 0; s < STANDARD_PARAMS.length; s++) {
      var pid = STANDARD_PARAMS[s][0];
      if (ranges[pid]) presentStandard++;
      else missingStandard.push({ id: pid, desc: STANDARD_PARAMS[s][1] });
    }

    var customParams = [];
    for (var j = 0; j < paramIds.length; j++) {
      var cid = paramIds[j];
      if (namesMap[cid]) {
        customParams.push({ id: cid, name: namesMap[cid], min: ranges[cid].min, max: ranges[cid].max, def: ranges[cid].def });
      }
    }

    return {
      ranges: ranges,
      defaults: defaults,
      angleScale: angleScale,
      totalParams: paramIds.length,
      presentStandard: presentStandard,
      totalStandard: STANDARD_PARAMS.length,
      missingStandard: missingStandard,
      customParams: customParams
    };
  }

  // ==========================================
  // 2. .exp3.json 绝对值折算（支持叠加 & 道具开关）
  // ==========================================
  function parseExp3Overlays(rawExp3List, defaults) {
    var tables = {};
    var names = [];
    if (!Array.isArray(rawExp3List)) return { tables: tables, names: names };
    for (var i = 0; i < rawExp3List.length; i++) {
      var item = rawExp3List[i];
      if (!item || !item.name || !item.json || !Array.isArray(item.json.Parameters)) continue;
      var tbl = {};
      for (var j = 0; j < item.json.Parameters.length; j++) {
        var p = item.json.Parameters[j];
        if (!p || !p.Id) continue;
        var def = defaults && defaults[p.Id] !== undefined ? defaults[p.Id] : 0;
        var val = Number(p.Value) || 0;
        var blend = String(p.Blend || "Add");
        if (blend === "Overwrite") tbl[p.Id] = val;
        else if (blend === "Multiply") tbl[p.Id] = def * val;
        else tbl[p.Id] = def + val;
      }
      tables[item.name] = tbl;
      names.push(item.name);
    }
    return { tables: tables, names: names };
  }

  // ==========================================
  // 3. 二阶阻尼弹簧工具
  // ==========================================
  function createSpring(stiffness, damping) {
    var pos = 0;
    var vel = 0;
    var k = stiffness || 120;
    var d = damping || 15;
    return {
      step: function (target, dt) {
        var acc = (target - pos) * k - vel * d;
        vel += acc * dt;
        pos += vel * dt;
        return pos;
      },
      value: function () { return pos; },
      reset: function (v) { pos = v || 0; vel = 0; }
    };
  }

  // ==========================================
  // 4. 创建单个模型的活人管线控制器
  // ==========================================
  var _activeController = null;

  function attach(model, opts) {
    if (!model || !model.internalModel || !model.internalModel.coreModel) {
      return null;
    }
    var internal = model.internalModel;
    var cm = internal.coreModel;
    var options = opts || {};

    // 禁用 SDK 自带自动眨眼，避免和管线抢 ParamEyeLOpen/ROpen 导致抽搐
    try {
      if (internal.eyeBlink) internal.eyeBlink = null;
    } catch (_) {}

    var profile = probeModelProfile(cm, options.cdiNames || {});
    var exp3Set = parseExp3Overlays(options.rawExp3List || [], profile.defaults);

    // 容错参数读写（自动套用角度缩放）
    function setParam(id, val) {
      try {
        var sc = profile.angleScale[id];
        cm.setParameterValueById(id, sc ? val * sc : val);
      } catch (_) {}
    }

    function setRawParam(id, val) {
      try { cm.setParameterValueById(id, val); } catch (_) {}
    }

    // 状态变量
    var lastNow = Date.now();
    var lastInteractAt = lastNow;
    var pointerTargetX = 0;
    var pointerTargetY = 0;
    var pointerActiveUntil = 0;
    var idleGazeX = 0;
    var idleGazeY = 0;
    var nextIdleLookAt = lastNow + 3500;

    // 弹簧动力学
    var headSpringX = createSpring(115, 14.5);
    var headSpringY = createSpring(115, 14.5);
    var headSpringZ = createSpring(95, 13.5);
    var bodySpringX = createSpring(72, 12.5);
    var eyeX = 0;
    var eyeY = 0;

    // 眨眼状态机
    var blinkPhase = "open"; // open | closing | opening
    var blinkProgress = 0;
    var blinkEyeVal = 1;
    var nextBlinkAt = lastNow + 2200 + Math.random() * 2800;
    var doubleBlinkPending = false;

    // 情绪状态
    var targetEmotion = "neutral";
    var emotionHoldUntil = 0;
    var smoothEmoParams = {};

    // 道具叠加开关
    var activeProps = {};

    // 关键帧动作编排器状态
    var choreoSteps = null;
    var choreoStepIdx = 0;
    var choreoStepElapsed = 0;
    var choreoStartVals = {};

    // 晕眩与抚摸状态
    var dizzyUntil = 0;
    var shakeSignHistory = []; // { sign, at }
    var lastShakeSign = 0;
    var strokeScore = 0;
    var lastStrokeEmitAt = 0;

    // 口型同步槽（Phase 2 写入）
    var lipOpenY = 0;
    var lipForm = 0;
    var lipUpdatedAt = 0;

    // 外部指针视线监听（桌面鼠标 & 手机触点）
    var containerEl = options.containerEl || null;
    var onGlobalPointer = function (ev) {
      if (!containerEl || !ev) return;
      var rect = containerEl.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      var cx = rect.left + rect.width * 0.5;
      var cy = rect.top + rect.height * 0.38;
      var nx = clamp((ev.clientX - cx) / Math.max(180, rect.width * 2.2), -1, 1);
      var ny = clamp((cy - ev.clientY) / Math.max(180, rect.height * 2.2), -1, 1);
      pointerTargetX = nx;
      pointerTargetY = ny;
      pointerActiveUntil = Date.now() + 2600;
      lastInteractAt = Date.now();
    };

    if (typeof global.addEventListener === "function") {
      global.addEventListener("pointermove", onGlobalPointer, { passive: true });
      global.addEventListener("pointerdown", onGlobalPointer, { passive: true });
    }

    function setEmotion(emoName, durationMs) {
      var key = BUILTIN_EMOTIONS[emoName] ? emoName : "neutral";
      targetEmotion = key;
      emotionHoldUntil = durationMs > 0 ? (Date.now() + durationMs) : 0;
      lastInteractAt = Date.now();
    }

    function playAction(actionName) {
      var steps = CHOREO_PRESETS[actionName];
      if (!steps || !steps.length) return false;
      choreoSteps = steps;
      choreoStepIdx = 0;
      choreoStepElapsed = 0;
      choreoStartVals = {};
      lastInteractAt = Date.now();
      return true;
    }

    function toggleProp(propName, forceState) {
      if (!exp3Set.tables[propName]) return false;
      var next = forceState !== undefined ? Boolean(forceState) : !activeProps[propName];
      if (next) activeProps[propName] = true;
      else delete activeProps[propName];
      return next;
    }

    function setLipSync(openY, form) {
      lipOpenY = clamp(Number(openY) || 0, 0, 1.2);
      lipForm = clamp(Number(form) || 0, -1, 1);
      lipUpdatedAt = Date.now();
      if (lipOpenY > 0.04) lastInteractAt = lipUpdatedAt;
    }

    function onPoke() {
      lastInteractAt = Date.now();
      if (Math.random() < 0.28) {
        setEmotion("shy", 2600);
        playAction("shy");
      } else {
        setEmotion("happy", 2400);
        playAction("nod");
      }
      emit("milvus-live2d-touch", { kind: "poke", at: lastInteractAt });
    }

    function onDragVelocity(vx) {
      var now = Date.now();
      var v = Number(vx) || 0;
      if (Math.abs(v) < 0.5) {
        strokeScore = Math.max(0, strokeScore - 0.15);
        return;
      }
      lastInteractAt = now;

      // 检测快速左右晃动 -> 触发晃晕转圈
      if (Math.abs(v) >= 11) {
        var sign = v > 0 ? 1 : -1;
        if (sign !== lastShakeSign) {
          lastShakeSign = sign;
          shakeSignHistory.push(now);
          shakeSignHistory = shakeSignHistory.filter(function (t) { return now - t <= 1100; });
          if (shakeSignHistory.length >= 4 && now > dizzyUntil) {
            dizzyUntil = now + 2800;
            shakeSignHistory = [];
            setEmotion("gloomy", 2800);
            emit("milvus-live2d-touch", { kind: "dizzy", at: now });
          }
        }
      } else if (Math.abs(v) >= 1.5 && Math.abs(v) <= 8.5) {
        // 温柔轻抚 -> 闭眼开心
        strokeScore += 0.18;
        if (strokeScore >= 2.2 && now - lastStrokeEmitAt > 2600) {
          lastStrokeEmitAt = now;
          strokeScore = 0;
          setEmotion("love", 2600);
          emit("milvus-live2d-touch", { kind: "stroke", at: now });
        }
      }
    }

    // 每帧主驱动（由 pet_adapter_live2d.js 的 beforeModelUpdate 调用）
    function tick(nowArg) {
      var now = nowArg || Date.now();
      var dt = clamp((now - lastNow) / 1000, 0.001, 0.05);
      lastNow = now;

      // 1. 计算动作编排器占用参数集
      var choreoOut = null;
      var choreoActive = {};
      if (choreoSteps && choreoStepIdx < choreoSteps.length) {
        var st = choreoSteps[choreoStepIdx];
        if (choreoStepElapsed === 0) {
          choreoStartVals = {};
          Object.keys(st.params).forEach(function (k) {
            try { choreoStartVals[k] = cm.getParameterValueById(k) || 0; } catch (_) { choreoStartVals[k] = 0; }
          });
        }
        choreoStepElapsed += dt * 1000;
        var rawT = clamp(choreoStepElapsed / Math.max(1, st.duration), 0, 1);
        var easeFn = EASINGS[st.easing] || EASINGS.easeOut;
        var et = easeFn(rawT);
        choreoOut = {};
        Object.keys(st.params).forEach(function (k) {
          choreoActive[k] = true;
          var a = choreoStartVals[k] !== undefined ? choreoStartVals[k] : 0;
          choreoOut[k] = a + (st.params[k] - a) * et;
        });
        if (rawT >= 1) {
          choreoStepIdx++;
          choreoStepElapsed = 0;
          if (choreoStepIdx >= choreoSteps.length) {
            choreoSteps = null;
          }
        }
      }

      // 2. 闲置 / 犯困 / 打瞌睡状态机
      var idleSec = (now - lastInteractAt) / 1000;
      var sleepMode = idleSec >= 480 ? "sleep" : (idleSec >= 180 ? "drowsy" : (idleSec >= 15 ? "idle" : "active"));

      var gx = 0;
      var gy = 0;
      if (now < pointerActiveUntil) {
        gx = pointerTargetX;
        gy = pointerTargetY;
      } else if (sleepMode === "idle") {
        if (now >= nextIdleLookAt) {
          idleGazeX = (Math.random() - 0.5) * 1.1;
          idleGazeY = (Math.random() - 0.45) * 0.65;
          nextIdleLookAt = now + 2800 + Math.random() * 3400;
        }
        gx = idleGazeX;
        gy = idleGazeY;
      } else if (sleepMode === "drowsy") {
        gx = Math.sin(now * 0.0005) * 0.25;
        gy = -0.35;
      } else if (sleepMode === "sleep") {
        gx = 0;
        gy = -0.65 + Math.sin(now * 0.0011) * 0.14;
      }

      // 3. 视线平滑 + 头部二阶弹簧动力学
      var eyeAlpha = 1 - Math.exp(-dt * 12);
      eyeX += (gx - eyeX) * eyeAlpha;
      eyeY += (gy - eyeY) * eyeAlpha;

      var hx = headSpringX.step(gx * 24, dt);
      var hy = headSpringY.step(gy * 18, dt);
      var hz = headSpringZ.step(gx * -8 + Math.sin(now * 0.0012) * 2.2, dt);
      var bx = bodySpringX.step(gx * 7.5, dt);

      if (!choreoActive.ParamAngleX) setParam("ParamAngleX", hx);
      if (!choreoActive.ParamAngleY) setParam("ParamAngleY", hy);
      if (!choreoActive.ParamAngleZ) setParam("ParamAngleZ", hz);
      if (!choreoActive.ParamBodyAngleX) setParam("ParamBodyAngleX", bx);
      if (!choreoActive.ParamEyeBallX) setParam("ParamEyeBallX", eyeX);
      if (!choreoActive.ParamEyeBallY) setParam("ParamEyeBallY", eyeY);

      // 呼吸律动
      setRawParam("ParamBreath", 0.5 + 0.5 * Math.sin(now * (sleepMode === "sleep" ? 0.0018 : 0.0028)));

      // 4. 自然眨眼状态机
      if (sleepMode === "sleep") {
        blinkEyeVal += (0.06 - blinkEyeVal) * (1 - Math.exp(-dt * 5));
      } else {
        var openCeil = sleepMode === "drowsy" ? 0.58 : 1.0;
        if (blinkPhase === "open") {
          blinkEyeVal += (openCeil - blinkEyeVal) * (1 - Math.exp(-dt * 14));
          if (now >= nextBlinkAt) {
            blinkPhase = "closing";
            blinkProgress = 0;
          }
        } else if (blinkPhase === "closing") {
          blinkProgress += dt / 0.075;
          blinkEyeVal = openCeil * (1 - clamp(blinkProgress, 0, 1));
          if (blinkProgress >= 1) {
            blinkPhase = "opening";
            blinkProgress = 0;
          }
        } else if (blinkPhase === "opening") {
          blinkProgress += dt / 0.11;
          blinkEyeVal = openCeil * clamp(blinkProgress, 0, 1);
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
      if (!choreoActive.ParamEyeLOpen) setRawParam("ParamEyeLOpen", blinkEyeVal);
      if (!choreoActive.ParamEyeROpen) setRawParam("ParamEyeROpen", blinkEyeVal);

      // 5. 情绪平滑过渡 + 同名 exp3 叠加
      if (emotionHoldUntil > 0 && now >= emotionHoldUntil) {
        targetEmotion = "neutral";
        emotionHoldUntil = 0;
      }
      var desiredEmo = {};
      var baseEmo = BUILTIN_EMOTIONS[targetEmotion] || {};
      Object.keys(baseEmo).forEach(function (k) { desiredEmo[k] = baseEmo[k]; });
      if (exp3Set.tables[targetEmotion]) {
        Object.keys(exp3Set.tables[targetEmotion]).forEach(function (k) {
          desiredEmo[k] = exp3Set.tables[targetEmotion][k];
        });
      }

      var emoAlpha = 1 - Math.exp(-dt * 6.5);
      var allEmoKeys = Object.assign({}, smoothEmoParams, desiredEmo);
      Object.keys(allEmoKeys).forEach(function (k) {
        if (choreoActive[k]) return;
        var defVal = profile.defaults[k] !== undefined ? profile.defaults[k] : 0;
        var tgt = desiredEmo[k] !== undefined ? desiredEmo[k] : defVal;
        var cur = smoothEmoParams[k] !== undefined ? smoothEmoParams[k] : defVal;
        var next = cur + (tgt - cur) * emoAlpha;
        if (Math.abs(next - defVal) < 0.004 && desiredEmo[k] === undefined) {
          delete smoothEmoParams[k];
          if (k !== "ParamEyeLOpen" && k !== "ParamEyeROpen") setRawParam(k, defVal);
        } else {
          smoothEmoParams[k] = next;
          if (k === "ParamEyeLOpen" || k === "ParamEyeROpen") {
            setRawParam(k, Math.min(blinkEyeVal, next));
          } else {
            setRawParam(k, next);
          }
        }
      });

      // 6. 动作编排器写入（高优先级）
      if (choreoOut) {
        Object.keys(choreoOut).forEach(function (k) { setParam(k, choreoOut[k]); });
      }

      // 7. 实时口型同步槽（250ms 无更新自动闭嘴归零）
      if (now - lipUpdatedAt < 250 && lipOpenY > 0.01) {
        setRawParam("ParamMouthOpenY", lipOpenY);
        if (Math.abs(lipForm) > 0.02) setRawParam("ParamMouthForm", lipForm);
      }

      // 8. 晃晕转圈层（覆盖头部与眼神）
      if (now < dizzyUntil) {
        var rem = (dizzyUntil - now) / 2800;
        var w = Math.min(1, rem * 3);
        var ang = now * 0.016;
        setParam("ParamAngleX", Math.cos(ang) * 22 * w);
        setParam("ParamAngleY", Math.sin(ang) * 14 * w);
        setParam("ParamAngleZ", Math.sin(ang * 1.2) * 18 * w);
        setParam("ParamEyeBallX", Math.cos(ang * 1.8) * 0.9 * w);
        setParam("ParamEyeBallY", Math.sin(ang * 1.8) * 0.9 * w);
        setRawParam("ParamMouthOpenY", 0.35 * w);
      }

      // 9. 道具叠加开关层（永不衰减）
      Object.keys(activeProps).forEach(function (propName) {
        var tbl = exp3Set.tables[propName];
        if (!tbl) return;
        Object.keys(tbl).forEach(function (k) { setRawParam(k, tbl[k]); });
      });

      // 触发物理计算让头发/丝带随弹簧头部自然飘动
      try {
        if (internal.physics && typeof internal.physics.evaluate === "function") {
          internal.physics.evaluate(cm, dt);
        }
      } catch (_) {}
    }

    function detach() {
      if (typeof global.removeEventListener === "function") {
        global.removeEventListener("pointermove", onGlobalPointer);
        global.removeEventListener("pointerdown", onGlobalPointer);
      }
      if (_activeController === api) _activeController = null;
    }

    var api = {
      tick: tick,
      setEmotion: setEmotion,
      playAction: playAction,
      toggleProp: toggleProp,
      listProps: function () { return exp3Set.names.slice(); },
      getActiveProps: function () { return Object.keys(activeProps); },
      setLipSync: setLipSync,
      onPoke: onPoke,
      onDragVelocity: onDragVelocity,
      getReport: function () { return profile; },
      detach: detach
    };

    _activeController = api;
    emit("milvus-live2d-attached", { report: profile, props: exp3Set.names.slice() });
    return api;
  }

  global.Live2DBodyPipeline = {
    version: "1.0.0",
    EMOTIONS: Object.keys(BUILTIN_EMOTIONS),
    ACTIONS: Object.keys(CHOREO_PRESETS),
    probeModelProfile: probeModelProfile,
    parseExp3Overlays: parseExp3Overlays,
    attach: attach,
    getActive: function () { return _activeController; }
  };
})(typeof window !== "undefined" ? window : globalThis);

