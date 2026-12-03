/**
 * Milvus/live2d_body_bridge.js (v1.0)
 * Live2D 活人身体桥接与体检面板（独立模块化，零 Emoji）
 * 职责：
 *  1. 真声实时口型同步：通过 WebAudio AnalyserNode 将 VoiceStudioEngine / IndexTTS-2 / ChatSingingEngine 的真实音频
 *     转为音量 RMS + 频谱嘴型，实时喂入 Live2DBodyPipeline.getActive().setLipSync(openY, form)
 *  2. 情绪与动作自动联动：播放语音时自动解析台词里的情绪词（轻笑/生气/害羞/叹气/惊讶等）驱动 Live2D 表情与动作
 *  3. 触摸反馈日夜毛玻璃气泡：响应 poke / stroke / dizzy 事件，19:00-7:00 自动暗玻璃，白天亮玻璃
 *  4. 桌宠设置页「Live2D 身体体检 & 情绪动作试玩 & 道具开关」独立卡片组件 Live2DBodyInspectorCard
 * 导出：window.Live2DBodyBridge
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_LIVE2D_BODY_BRIDGE_LOADED__) return;
  global.__MILVUS_LIVE2D_BODY_BRIDGE_LOADED__ = true;

  var PREF_KEY = "milvus_live2d_bridge_pref_v1";
  var DEFAULT_PREF = {
    lipSyncEnabled: true,
    touchBubbleEnabled: true,
    lipSyncGain: 14,
    lipSyncGate: 0.008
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
    return next;
  }

  function getActivePipeline() {
    if (global.Live2DBodyPipeline && typeof global.Live2DBodyPipeline.getActive === "function") {
      var l2d = global.Live2DBodyPipeline.getActive();
      if (l2d) return l2d;
    }
    if (global.UniversalPetBodyDriver && typeof global.UniversalPetBodyDriver.getActive === "function") {
      return global.UniversalPetBodyDriver.getActive();
    }
    return null;
  }

  // ==========================================
  // 1. 台词情绪解析 -> 自动驱动 Live2D 表情与动作
  // ==========================================
  var TEXT_EMOTION_RULES = [
    { emotion: "love", action: "shy", re: /想你|喜欢你|爱你|心悦|贴贴|抱抱|亲亲|害羞|脸红/i },
    { emotion: "happy", action: "nod", re: /轻笑|低笑|大笑|笑|开心|高兴|得意|太好了|哈哈|不错|laugh|chuckl|happy/i },
    { emotion: "angry", action: "shake", re: /生气|愤怒|冷笑|咬牙|喝斥|烦躁|滚|住口|angry|mad/i },
    { emotion: "sad", action: "", re: /委屈|难过|伤心|哭|哽咽|落泪|sad|cry|sobb/i },
    { emotion: "gloomy", action: "", re: /叹气|无奈|失落|低落|惆怅|苦笑|罢了|sigh/i },
    { emotion: "shy", action: "shy", re: /咳|别闹|胡说|没、没有|讨厌|shy/i },
    { emotion: "neutral", action: "surprise", re: /惊讶|震惊|什么？！|竟有此事|居然|surprise|gasp/i }
  ];

  function inferEmotionAndAction(text) {
    var s = String(text || "").trim();
    if (!s) return null;
    for (var i = 0; i < TEXT_EMOTION_RULES.length; i++) {
      if (TEXT_EMOTION_RULES[i].re.test(s)) {
        return { emotion: TEXT_EMOTION_RULES[i].emotion, action: TEXT_EMOTION_RULES[i].action };
      }
    }
    return null;
  }

  function applyTextReaction(text, holdMs) {
    var ctrl = getActivePipeline();
    if (!ctrl) return;
    var hit = inferEmotionAndAction(text);
    if (!hit) return;
    if (hit.emotion && hit.emotion !== "neutral") {
      ctrl.setEmotion(hit.emotion, holdMs || 4200);
    }
    if (hit.action) {
      ctrl.playAction(hit.action);
    }
  }

  // ==========================================
  // 2. WebAudio 实时口型同步（支持单 Audio 元素 WeakMap 复用 + 降级包络）
  // ==========================================
  var _audioCtx = null;
  var _sourceNodeMap = typeof WeakMap === "function" ? new WeakMap() : null;
  var _lipRafId = 0;
  var _boundAudio = null;
  var _smoothOpen = 0;
  var _smoothForm = 0;

  function ensureAudioCtx() {
    if (_audioCtx) return _audioCtx;
    var Ctor = global.AudioContext || global.webkitAudioContext;
    if (!Ctor) return null;
    try {
      _audioCtx = new Ctor();
    } catch (_) {
      _audioCtx = null;
    }
    return _audioCtx;
  }

  function stopLipSyncLoop() {
    if (_lipRafId) {
      try { cancelAnimationFrame(_lipRafId); } catch (_) {}
      _lipRafId = 0;
    }
    _boundAudio = null;
    _smoothOpen = 0;
    _smoothForm = 0;
    var ctrl = getActivePipeline();
    if (ctrl) ctrl.setLipSync(0, 0);
  }

  function attachAudioElement(audioEl, spokenText) {
    var pref = loadPref();
    if (spokenText) applyTextReaction(spokenText, 4800);
    if (!pref.lipSyncEnabled || !audioEl) return;

    stopLipSyncLoop();
    _boundAudio = audioEl;

    var analyser = null;
    var ctx = ensureAudioCtx();
    if (ctx && _sourceNodeMap) {
      try {
        if (ctx.state === "suspended") ctx.resume().catch(function () {});
        var entry = _sourceNodeMap.get(audioEl);
        if (!entry) {
          var src = ctx.createMediaElementSource(audioEl);
          var an = ctx.createAnalyser();
          an.fftSize = 256;
          an.smoothingTimeConstant = 0.55;
          src.connect(an);
          an.connect(ctx.destination);
          entry = { src: src, analyser: an };
          _sourceNodeMap.set(audioEl, entry);
        }
        analyser = entry.analyser;
      } catch (_) {
        analyser = null;
      }
    }

    var timeBuf = analyser ? new Float32Array(analyser.fftSize) : null;
    var freqBuf = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    var startAt = Date.now();

    function step() {
      if (!_boundAudio || _boundAudio !== audioEl || audioEl.paused || audioEl.ended) {
        stopLipSyncLoop();
        return;
      }
      var ctrl = getActivePipeline();
      if (ctrl) {
        var targetOpen = 0;
        var targetForm = 0;

        if (analyser && timeBuf && freqBuf) {
          analyser.getFloatTimeDomainData(timeBuf);
          var sumSq = 0;
          for (var i = 0; i < timeBuf.length; i++) sumSq += timeBuf[i] * timeBuf[i];
          var rms = Math.sqrt(sumSq / timeBuf.length);
          var gate = Number(pref.lipSyncGate) || 0.008;
          var gain = Number(pref.lipSyncGain) || 14;
          targetOpen = rms > gate ? Math.min(1, (rms - gate) * gain) : 0;

          if (targetOpen > 0.06) {
            analyser.getByteFrequencyData(freqBuf);
            var low = 0;
            var high = 0;
            for (var lo = 2; lo < 18 && lo < freqBuf.length; lo++) low += freqBuf[lo];
            for (var hi = 20; hi < 64 && hi < freqBuf.length; hi++) high += freqBuf[hi];
            var ratio = (high + 1) / (low + high + 2);
            targetForm = (ratio - 0.38) * 1.4;
          }
        } else {
          // 浏览器不支持 WebAudio 捕获时的拟真音节包络降级
          var t = (Date.now() - startAt) * 0.011;
          targetOpen = Math.max(0, 0.42 + 0.35 * Math.sin(t) + 0.18 * Math.sin(t * 2.3));
          targetForm = 0.2 * Math.sin(t * 0.7);
        }

        _smoothOpen += (targetOpen - _smoothOpen) * 0.42;
        _smoothForm += (targetForm - _smoothForm) * 0.25;
        ctrl.setLipSync(_smoothOpen, _smoothForm);
      }
      _lipRafId = requestAnimationFrame(step);
    }

    _lipRafId = requestAnimationFrame(step);
  }

  // ==========================================
  // 3. 触摸反馈日夜毛玻璃气泡（零 Emoji，不拦截点击）
  // ==========================================
  var TOUCH_LINES = {
    poke: ["嗯？唤我作甚。", "别总戳我呀。", "我在听着呢。", "怎么啦？"],
    stroke: ["……再摸一会儿也无妨。", "嗯，挺舒服的。", "手感如何？"],
    dizzy: ["停、停下……天旋地转了！", "别晃啦，眼睛要转圈了……", "呜……头好晕。"]
  };

  var _bubbleEl = null;
  var _bubbleTimer = null;

  function isNightTime() {
    var h = new Date().getHours();
    return h >= 19 || h < 7;
  }

  function showTouchBubble(text) {
    if (typeof document === "undefined" || !document.body || !text) return;
    if (!loadPref().touchBubbleEnabled) return;

    if (!_bubbleEl) {
      _bubbleEl = document.createElement("div");
      _bubbleEl.id = "milvus-live2d-touch-bubble";
      document.body.appendChild(_bubbleEl);
    }

    var night = isNightTime();
    var left = "50%";
    var top = "auto";
    var bottom = "220px";
    var transform = "translateX(-50%)";

    // 尝试锚定在桌宠根节点正上方
    var petRoot = document.getElementById("milvus-home-doll-pet-root") || document.querySelector(".home-doll-pet-root");
    if (petRoot && typeof petRoot.getBoundingClientRect === "function") {
      var r = petRoot.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        left = Math.max(84, Math.min((global.innerWidth || 390) - 84, r.left + r.width * 0.5)) + "px";
        top = Math.max(52, r.top - 42) + "px";
        bottom = "auto";
      }
    }

    _bubbleEl.style.cssText = [
      "position:fixed",
      "z-index:99980",
      "pointer-events:none",
      "left:" + left,
      "top:" + top,
      "bottom:" + bottom,
      "transform:" + transform,
      "max-width:220px",
      "padding:7px 12px",
      "border-radius:14px",
      "font-size:12px",
      "line-height:1.45",
      "font-family:'Noto Sans SC',sans-serif",
      "backdrop-filter:blur(10px)",
      "-webkit-backdrop-filter:blur(10px)",
      "transition:opacity 0.25s ease",
      "opacity:1",
      night
        ? "background:rgba(28,24,24,0.78);color:#F7F1E8;border:1px solid rgba(255,240,220,0.18);box-shadow:0 8px 22px rgba(0,0,0,0.34);"
        : "background:rgba(255,252,247,0.86);color:#362C27;border:1px solid rgba(139,98,72,0.24);box-shadow:0 8px 22px rgba(48,34,26,0.14);"
    ].join(";");

    _bubbleEl.textContent = text;
    if (_bubbleTimer) clearTimeout(_bubbleTimer);
    _bubbleTimer = setTimeout(function () {
      if (_bubbleEl) _bubbleEl.style.opacity = "0";
    }, 2400);
  }

  if (typeof global.addEventListener === "function") {
    global.addEventListener("milvus-live2d-touch", function (ev) {
      var kind = ev && ev.detail && ev.detail.kind;
      var pool = TOUCH_LINES[kind];
      if (!pool || !pool.length) return;
      showTouchBubble(pool[Math.floor(Math.random() * pool.length)]);
    });
  }

  // ==========================================
  // 4. 桌宠设置页「Live2D 身体体检 & 表情试玩 & 道具开关」卡片
  // ==========================================
  var EMOTION_LABELS = [
    ["neutral", "自然"],
    ["happy", "开心"],
    ["love", "喜欢"],
    ["shy", "害羞"],
    ["sad", "难过"],
    ["angry", "生气"],
    ["gloomy", "低落"]
  ];

  var ACTION_LABELS = [
    ["nod", "点头"],
    ["shake", "摇头"],
    ["surprise", "惊讶"],
    ["thinking", "思考"],
    ["shy", "害羞"],
    ["celebrate", "庆祝"]
  ];

  function Live2DBodyInspectorCard() {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var ctrl0 = getActivePipeline();
    var _s1 = React.useState(function () { return ctrl0 ? ctrl0.getReport() : null; });
    var report = _s1[0], setReport = _s1[1];
    var _s2 = React.useState(function () { return ctrl0 ? ctrl0.listProps() : []; });
    var propsList = _s2[0], setPropsList = _s2[1];
    var _s3 = React.useState(function () { return ctrl0 ? ctrl0.getActiveProps() : []; });
    var activeProps = _s3[0], setActiveProps = _s3[1];
    var _s4 = React.useState(loadPref);
    var pref = _s4[0], setPref = _s4[1];
    var _s5 = React.useState(false);
    var showDetail = _s5[0], setShowDetail = _s5[1];

    React.useEffect(function () {
      var sync = function () {
        var c = getActivePipeline();
        setReport(c ? c.getReport() : null);
        setPropsList(c ? c.listProps() : []);
        setActiveProps(c ? c.getActiveProps() : []);
      };
      sync();
      if (typeof global.addEventListener === "function") {
        global.addEventListener("milvus-live2d-attached", sync);
        return function () { global.removeEventListener("milvus-live2d-attached", sync); };
      }
    }, []);

    if (!report) return null;

    var pill = function (active) {
      return {
        padding: "5px 9px",
        borderRadius: "10px",
        border: active ? "1px solid #1E5F50" : "1px solid #E5E7EB",
        background: active ? "#1E5F50" : "#F9FAFB",
        color: active ? "#FFFFFF" : "#374151",
        fontSize: "11px",
        fontWeight: active ? 600 : 500,
        cursor: "pointer"
      };
    };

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
        h("div", { style: { fontSize: "14px", fontWeight: 700, color: "#1F2937" } }, (report.bodyLabel || "Live2D") + " · 活人身体控制" + (report.isUniversal ? "" : "与体检")),
        !report.isUniversal && h(
          "button",
          { type: "button", style: pill(showDetail), onClick: function () { setShowDetail(!showDetail); } },
          showDetail ? "收起体检" : "体检详情"
        )
      ),
      h(
        "div",
        { style: { fontSize: "12px", color: "#4B5563", background: "#F4FAF8", padding: "8px 10px", borderRadius: "10px", lineHeight: 1.5 } },
        report.isUniversal
          ? "已启用通用活人身体管线（视线追踪 + 弹簧头部 + 自然眨眼 + 犯困打瞌睡 + 摸摸/晃晕 + 真声口型同步）。"
          : "标准参数齐备度：" + report.presentStandard + " / " + report.totalStandard + "（总参数 " + report.totalParams + " 个，已自动适配非标角度范围）"
      ),
      showDetail && h(
        "div",
        { style: { fontSize: "11px", color: "#6B7280", background: "#F9FAFB", padding: "8px 10px", borderRadius: "10px", lineHeight: 1.55 } },
        report.missingStandard.length === 0
          ? "所有标准面部与头部参数均齐备，体验完整。"
          : "缺失的标准参数：" + report.missingStandard.map(function (m) { return m.id + "(" + m.desc + ")"; }).join("、")
      ),
      h(
        "div",
        { style: { display: "flex", gap: "12px", flexWrap: "wrap", fontSize: "12px", color: "#374151" } },
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          h("input", {
            type: "checkbox",
            checked: Boolean(pref.lipSyncEnabled),
            onChange: function (e) { setPref(savePref({ lipSyncEnabled: e.target.checked })); }
          }),
          "语音/唱歌真声口型同步"
        ),
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          h("input", {
            type: "checkbox",
            checked: Boolean(pref.touchBubbleEnabled),
            onChange: function (e) { setPref(savePref({ touchBubbleEnabled: e.target.checked })); }
          }),
          "摸摸/晃晕反应气泡"
        )
      ),
      h(
        "div",
        null,
        h("div", { style: { fontSize: "11.5px", color: "#6B7280", marginBottom: "5px" } }, "7 种情绪试玩"),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
          EMOTION_LABELS.map(function (pair) {
            return h("button", {
              key: pair[0],
              type: "button",
              style: pill(false),
              onClick: function () {
                var c = getActivePipeline();
                if (c) c.setEmotion(pair[0], pair[0] === "neutral" ? 0 : 4000);
              }
            }, pair[1]);
          })
        )
      ),
      h(
        "div",
        null,
        h("div", { style: { fontSize: "11.5px", color: "#6B7280", marginBottom: "5px" } }, "6 种关键帧动作试玩"),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
          ACTION_LABELS.map(function (pair) {
            return h("button", {
              key: pair[0],
              type: "button",
              style: pill(false),
              onClick: function () {
                var c = getActivePipeline();
                if (c) c.playAction(pair[0]);
              }
            }, pair[1]);
          })
        )
      ),
      propsList.length > 0 && h(
        "div",
        null,
        h("div", { style: { fontSize: "11.5px", color: "#6B7280", marginBottom: "5px" } }, "模型自带表情/道具开关（可叠加，不衰减）"),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
          propsList.map(function (name) {
            var on = activeProps.indexOf(name) >= 0;
            return h("button", {
              key: name,
              type: "button",
              style: pill(on),
              onClick: function () {
                var c = getActivePipeline();
                if (!c) return;
                c.toggleProp(name);
                setActiveProps(c.getActiveProps());
              }
            }, name);
          })
        )
      )
    );
  }

  global.Live2DBodyBridge = {
    version: "1.0.0",
    loadPref: loadPref,
    savePref: savePref,
    inferEmotionAndAction: inferEmotionAndAction,
    applyTextReaction: applyTextReaction,
    attachAudioElement: attachAudioElement,
    stopLipSyncLoop: stopLipSyncLoop,
    showTouchBubble: showTouchBubble,
    Live2DBodyInspectorCard: Live2DBodyInspectorCard
  };
})(typeof window !== "undefined" ? window : globalThis);

