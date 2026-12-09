(function (global) {
  "use strict";

  var STYLE_TAG_ID = "sq-vn-stage-ui-styles";

  function ensureStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_TAG_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_TAG_ID;
    style.textContent = [
      "@keyframes sqVnDiamondPulse { 0%, 100% { opacity: 0.35; transform: translateY(0) rotate(45deg); } 50% { opacity: 1; transform: translateY(2px) rotate(45deg); } }",
      "@keyframes sqVnFadeUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }",
      ".sq-vn-stage-root { position: absolute; inset: 0; pointer-events: none; z-index: 25; display: flex; flex-direction: column; justify-content: flex-end; font-family: 'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', serif; }",

      /* ==================== 1. 旁白：11阶正弦羽化黑雾带 ==================== */
      ".sq-vn-narration-wrap { position: relative; width: 100%; margin-bottom: 72px; pointer-events: auto; animation: sqVnFadeUp 0.24s ease-out; }",
      ".sq-vn-narration-band { width: 100%; min-height: 158px; padding: 38px 28px 42px; display: flex; align-items: center; justify-content: center; background: linear-gradient(180deg, rgba(28,32,38,0.00) 0%, rgba(28,32,38,0.08) 10%, rgba(26,30,36,0.28) 20%, rgba(24,28,33,0.52) 30%, rgba(22,25,30,0.68) 42%, rgba(22,25,30,0.72) 52%, rgba(24,27,32,0.64) 62%, rgba(26,30,35,0.45) 74%, rgba(28,32,38,0.20) 86%, rgba(28,32,38,0.04) 95%, rgba(28,32,38,0.00) 100%); }",
      ".sq-vn-narration-text { width: 100%; max-width: 760px; max-height: 30vh; overflow-y: auto; color: #c7ccd1; font-size: clamp(15.5px, 4.1vw, 22px); font-weight: 600; line-height: 1.74; letter-spacing: 1.3px; text-shadow: 0px 1px 3px rgba(10,12,15,0.75), 0px 0px 12px rgba(15,18,22,0.45); word-break: break-word; }",
      ".sq-vn-continue-diamond { display: inline-block; width: 7px; height: 7px; margin-left: 8px; vertical-align: middle; background: linear-gradient(135deg, #f3dfae 0%, #c89f55 100%); box-shadow: 0 0 6px rgba(235,205,145,0.75); animation: sqVnDiamondPulse 1.15s ease-in-out infinite; }",

      /* ==================== 2. 角色名牌：紧凑贴合对话框上沿 ==================== */
      ".sq-vn-dialog-stage { position: relative; width: 92%; max-width: 820px; margin: 0 auto 60px; padding: 0 4px; pointer-events: auto; animation: sqVnFadeUp 0.24s ease-out; }",
      ".sq-vn-speaker-section { position: relative; display: flex; justify-content: flex-end; padding-right: clamp(16px, 5vw, 38px); margin-bottom: -4px; z-index: 8; pointer-events: none; }",
      ".sq-vn-speaker-section.is-left { justify-content: flex-start; padding-left: clamp(16px, 5vw, 38px); padding-right: 0; }",
      ".sq-vn-speaker-box { position: relative; display: inline-flex; align-items: center; justify-content: center; padding: 0 8px 2px; }",
      ".sq-vn-speaker-aura { position: absolute; inset: -4px -12px -6px -12px; background: radial-gradient(ellipse 60% 55% at 50% 54%, rgba(30,22,12,0.20) 0%, rgba(30,22,12,0.06) 52%, transparent 80%); filter: blur(7px); pointer-events: none; }",
      ".sq-vn-speaker-content { position: relative; z-index: 2; display: flex; align-items: center; justify-content: center; }",
      ".sq-vn-speaker-name { font-size: clamp(16px, 4.2vw, 24px); font-weight: 700; letter-spacing: 3px; margin: 0 6px; background: linear-gradient(180deg, #fff1c9 0%, #ecc374 55%, #d4a14a 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; filter: drop-shadow(0px 1.5px 2.5px rgba(24,14,4,0.85)) drop-shadow(0px 0px 6px rgba(230,185,95,0.4)); white-space: nowrap; }",
      ".sq-vn-name-ornament { width: clamp(38px, 11vw, 82px); height: 20px; overflow: visible; filter: drop-shadow(0px 1px 2px rgba(20,12,4,0.65)); flex-shrink: 0; }",

      /* ==================== 3. 角色对话：小巧精致镂空双金边花窗 ==================== */
      ".sq-vn-dialog-container { position: relative; width: 100%; min-height: 98px; z-index: 10; }",
      ".sq-vn-dialog-backdrop { position: absolute; inset: 0; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); background: linear-gradient(180deg, rgba(248,245,240,0.64) 0%, rgba(238,235,230,0.54) 48%, rgba(228,225,220,0.62) 100%); pointer-events: none; }",
      ".sq-vn-dialog-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }",
      ".sq-vn-dialog-text { position: relative; z-index: 5; padding: clamp(14px, 3.4vw, 22px) clamp(28px, 7.6vw, 62px) clamp(15px, 3.6vw, 22px); max-height: 24vh; overflow-y: auto; color: #482b18; font-size: clamp(13px, 3.3vw, 17px); font-weight: 600; line-height: 1.62; letter-spacing: 0.75px; text-shadow: 0 1px 1px rgba(255,255,255,0.65); word-break: break-word; }",

      /* ==================== 3.5 顶部实时立绘镜头远近调节条 ==================== */
      ".sq-vn-cam-trigger { position: absolute; top: 14px; right: 14px; z-index: 35; pointer-events: auto; display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px; border-radius: 999px; background: rgba(24, 26, 30, 0.56); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid rgba(226, 196, 138, 0.55); color: #F7E8C6; font-size: 11px; font-weight: 600; letter-spacing: 0.8px; cursor: pointer; box-shadow: 0 2px 10px rgba(0,0,0,0.28); }",
      ".sq-vn-cam-panel { position: absolute; top: 52px; right: 14px; width: min(260px, calc(100vw - 28px)); z-index: 36; pointer-events: auto; padding: 12px 13px; border-radius: 14px; background: rgba(24, 24, 28, 0.78); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(226, 196, 138, 0.45); color: #F5ECD8; box-shadow: 0 8px 26px rgba(0,0,0,0.45); display: flex; flex-direction: column; gap: 10px; animation: sqVnFadeUp 0.18s ease-out; }",

      /* ==================== 4. 悬浮行动条（轮到你了） ==================== */
      ".sq-vn-action-panel { width: calc(100% - 24px); max-width: 680px; margin: 0 auto 10px; padding: 12px 14px; border-radius: 16px; background: linear-gradient(180deg, rgba(246,241,232,0.92) 0%, rgba(234,227,214,0.92) 100%); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1.2px solid rgba(206,174,114,0.75); box-shadow: 0 8px 26px rgba(18,14,10,0.42), inset 0 1px 0 rgba(255,250,240,0.85); pointer-events: auto; z-index: 20; animation: sqVnFadeUp 0.22s ease-out; }",

      /* ==================== 5. 满月托珠古风圆形控制栏 ==================== */
      ".sq-vn-controls-bar { position: absolute; bottom: 10px; right: 12px; left: 12px; display: flex; justify-content: flex-end; align-items: center; gap: clamp(8px, 2.6vw, 18px); z-index: 30; pointer-events: none; }",
      ".sq-vn-ancient-btn { position: relative; width: clamp(42px, 11vw, 52px); height: clamp(44px, 11.5vw, 54px); pointer-events: auto; cursor: pointer; background: none; border: none; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; transition: transform 0.15s ease, filter 0.15s ease; filter: drop-shadow(0 3px 8px rgba(18,24,32,0.38)); }",
      ".sq-vn-ancient-btn:active { transform: scale(0.94); }",
      ".sq-vn-ancient-btn.is-active { filter: drop-shadow(0 0 10px rgba(232,196,125,0.85)); }",
      ".sq-vn-ancient-btn svg { width: 100%; height: 100%; overflow: visible; }",
      ".sq-vn-btn-label { position: absolute; bottom: -1px; font-size: 9px; font-weight: 600; color: rgba(242,232,210,0.88); text-shadow: 0 1px 3px rgba(0,0,0,0.92); letter-spacing: 0.5px; pointer-events: none; white-space: nowrap; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  // ==================== 动态如意花窗几何路径生成器 ====================
  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function buildScallopedPath(w, h, padX, padY, earW, shoulderSpan, neckOffset) {
    var left = padX;
    var right = w - padX;
    var top = padY;
    var bottom = h - padY;
    var midY = h / 2;
    var sxL = left + earW + shoulderSpan;
    var sxR = right - earW - shoulderSpan;
    var nxL = left + earW;
    var nxR = right - earW;
    var nyT = top + neckOffset;
    var nyB = bottom - neckOffset;
    var halfSpan = Math.max(midY - nyT, 8);

    return [
      "M", round2(sxL), round2(top),
      "L", round2(sxR), round2(top),
      "C", round2(sxR + shoulderSpan * 0.64), round2(top),
      round2(nxR - shoulderSpan * 0.14), round2(top + neckOffset * 0.54),
      round2(nxR), round2(nyT),
      "C", round2(nxR + earW * 0.58), round2(nyT + halfSpan * 0.14),
      round2(right), round2(midY - halfSpan * 0.50),
      round2(right), round2(midY),
      "C", round2(right), round2(midY + halfSpan * 0.50),
      round2(nxR + earW * 0.58), round2(nyB - halfSpan * 0.14),
      round2(nxR), round2(nyB),
      "C", round2(nxR - shoulderSpan * 0.14), round2(bottom - neckOffset * 0.54),
      round2(sxR + shoulderSpan * 0.64), round2(bottom),
      round2(sxR), round2(bottom),
      "L", round2(sxL), round2(bottom),
      "C", round2(sxL - shoulderSpan * 0.64), round2(bottom),
      round2(nxL + shoulderSpan * 0.14), round2(bottom - neckOffset * 0.54),
      round2(nxL), round2(nyB),
      "C", round2(nxL - earW * 0.58), round2(nyB - halfSpan * 0.14),
      round2(left), round2(midY + halfSpan * 0.50),
      round2(left), round2(midY),
      "C", round2(left), round2(midY - halfSpan * 0.50),
      round2(nxL - earW * 0.58), round2(nyT + halfSpan * 0.14),
      round2(nxL), round2(nyT),
      "C", round2(nxL + shoulderSpan * 0.14), round2(top + neckOffset * 0.54),
      round2(sxL - shoulderSpan * 0.64), round2(top),
      round2(sxL), round2(top),
      "Z"
    ].join(" ");
  }

  function computeFlowerFrameGeometry(width, height) {
    var w = Math.max(Number(width) || 340, 220);
    var h = Math.max(Number(height) || 136, 96);

    var pad = w >= 600 ? 6 : 4.5;
    var gap = w >= 600 ? 5 : 4;
    // 弧耳宽度与肩部跨度同时关联高度 h 与宽度 w，确保圆润饱满如原版花窗，不随高度变直
    var earW = Math.min(Math.max(h * 0.185, 19), Math.min(w * 0.095, 50));
    var shoulderSpan = Math.min(Math.max(h * 0.135, 14), Math.min(w * 0.070, 36));
    var neckOffset = Math.min(Math.max(h * 0.135, 16), 31);

    var outerPath = buildScallopedPath(w, h, pad, pad, earW, shoulderSpan, neckOffset);
    var innerPath = buildScallopedPath(
      w,
      h,
      pad + gap,
      pad + gap,
      Math.max(earW - 1.2, 12),
      Math.max(shoulderSpan - 0.8, 9),
      Math.max(neckOffset - 0.8, 12)
    );

    var knotScale = w >= 600 ? 0.92 : 0.72;

    return {
      width: round2(w),
      height: round2(h),
      outerPath: outerPath,
      innerPath: innerPath,
      evenOddTroughPath: outerPath + " " + innerPath,
      leftKnotX: round2(pad + 2),
      rightKnotX: round2(w - pad - 2),
      knotY: round2(h / 2),
      knotScale: knotScale
    };
  }

  // ==================== 交织双菱形盘长结名牌饰条 ====================
  function renderNameOrnament(React, mirror) {
    var gradId = mirror ? "sq-vn-name-line-r" : "sq-vn-name-line-l";
    return React.createElement(
      "svg",
      {
        className: "sq-vn-name-ornament",
        viewBox: "0 0 105 26",
        style: mirror ? { transform: "scaleX(-1)" } : undefined
      },
      React.createElement(
        "defs",
        null,
        React.createElement(
          "linearGradient",
          { id: gradId, x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
          React.createElement("stop", { offset: "0%", stopColor: "#b58942", stopOpacity: "0" }),
          React.createElement("stop", { offset: "35%", stopColor: "#c99c52", stopOpacity: "0.45" }),
          React.createElement("stop", { offset: "100%", stopColor: "#eac47e", stopOpacity: "0.95" })
        )
      ),
      React.createElement("line", { x1: "0", y1: "13", x2: "68", y2: "13", stroke: "url(#" + gradId + ")", strokeWidth: "1.1" }),
      React.createElement("circle", { cx: "55", cy: "13", r: "1.1", fill: "#d6ad65", opacity: "0.7" }),
      React.createElement("circle", { cx: "61", cy: "13", r: "1.4", fill: "#e5be77", opacity: "0.9" }),
      React.createElement("polygon", { points: "68,10.5 70.5,13 68,15.5 65.5,13", fill: "#ecc782" }),
      React.createElement(
        "g",
        { stroke: "#e8c177", strokeWidth: "1.35", fill: "none", strokeLinejoin: "round" },
        React.createElement("polygon", { points: "83,5.5 90.5,13 83,20.5 75.5,13" }),
        React.createElement("polygon", { points: "90,5.5 97.5,13 90,20.5 82.5,13" })
      )
    );
  }

  // ==================== 旁白：1:1 黑雾羽化带组件 ====================
  function NarrationBand(props) {
    var React = global.React;
    if (!React) return null;
    return React.createElement(
      "div",
      { className: "sq-vn-narration-wrap" },
      React.createElement(
        "div",
        { className: "sq-vn-narration-band" },
        React.createElement(
          "div",
          { className: "sq-vn-narration-text no-scrollbar" },
          props.displayedText,
          props.showContinueCue && React.createElement("span", { className: "sq-vn-continue-diamond" })
        )
      )
    );
  }

  // ==================== 角色：1:1 暖金名牌 + 5层动态花窗对话框 ====================
  function CharacterDialogBox(props) {
    var React = global.React;
    if (!React) return null;

    var containerRef = React.useRef(null);
    var sizeState = React.useState({ w: 356, h: 138 });
    var size = sizeState[0];
    var setSize = sizeState[1];

    React.useEffect(function () {
      var el = containerRef.current;
      if (!el) return;
      var measure = function () {
        var rect = el.getBoundingClientRect();
        if (rect && rect.width > 40 && rect.height > 40) {
          var nw = Math.round(rect.width);
          var nh = Math.round(rect.height);
          setSize(function (prev) {
            return (Math.abs(prev.w - nw) > 1 || Math.abs(prev.h - nh) > 1) ? { w: nw, h: nh } : prev;
          });
        }
      };
      measure();
      if (typeof global.ResizeObserver === "function") {
        var ro = new global.ResizeObserver(measure);
        ro.observe(el);
        return function () { ro.disconnect(); };
      }
      global.addEventListener("resize", measure);
      return function () { global.removeEventListener("resize", measure); };
    }, [props.displayedText]);

    var geo = computeFlowerFrameGeometry(size.w, size.h);
    var w = geo.width;
    var h = geo.height;

    return React.createElement(
      "div",
      { className: "sq-vn-dialog-stage" },
      // 名牌（默认右上角，用户发言时在左上角）
      React.createElement(
        "div",
        { className: "sq-vn-speaker-section" + (props.speakerAlign === "left" ? " is-left" : "") },
        React.createElement(
          "div",
          { className: "sq-vn-speaker-box" },
          React.createElement("div", { className: "sq-vn-speaker-aura" }),
          React.createElement(
            "div",
            { className: "sq-vn-speaker-content" },
            renderNameOrnament(React, false),
            React.createElement("div", { className: "sq-vn-speaker-name" }, props.displayName),
            props.canPlayVoice && React.createElement(
              "button",
              {
                type: "button",
                title: props.isVoicePlaying ? "停止朗读" : "重听本句",
                onClick: function (e) {
                  e.stopPropagation();
                  if (props.onReplayVoice) props.onReplayVoice();
                },
                style: {
                  pointerEvents: "auto",
                  marginLeft: "2px",
                  marginRight: "2px",
                  width: "22px",
                  height: "22px",
                  borderRadius: "999px",
                  border: "1px solid rgba(235, 200, 128, 0.55)",
                  background: props.isVoicePlaying ? "rgba(218, 174, 96, 0.34)" : "rgba(28, 22, 14, 0.32)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  flexShrink: 0
                }
              },
              React.createElement(
                "svg",
                {
                  width: 12,
                  height: 12,
                  viewBox: "0 0 24 24",
                  fill: "none",
                  stroke: "#F8E3B2",
                  strokeWidth: "2",
                  strokeLinecap: "round",
                  strokeLinejoin: "round"
                },
                React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
                React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }),
                props.isVoicePlaying && React.createElement("path", { d: "M19 5.5a9.5 9.5 0 0 1 0 13" })
              )
            ),
            renderNameOrnament(React, true)
          )
        )
      ),
      // 5层花窗毛玻璃框体
      React.createElement(
        "div",
        { ref: containerRef, className: "sq-vn-dialog-container" },
        React.createElement("div", {
          className: "sq-vn-dialog-backdrop",
          style: {
            clipPath: "path('" + geo.innerPath + "')",
            WebkitClipPath: "path('" + geo.innerPath + "')"
          }
        }),
        React.createElement(
          "svg",
          {
            className: "sq-vn-dialog-svg",
            viewBox: "0 0 " + w + " " + h,
            preserveAspectRatio: "none"
          },
          React.createElement(
            "defs",
            null,
            React.createElement(
              "linearGradient",
              { id: "sq-vn-outer-gold", x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
              React.createElement("stop", { offset: "0%", stopColor: "#c4a05e" }),
              React.createElement("stop", { offset: "20%", stopColor: "#dfc184" }),
              React.createElement("stop", { offset: "50%", stopColor: "#b89656" }),
              React.createElement("stop", { offset: "80%", stopColor: "#e2c58a" }),
              React.createElement("stop", { offset: "100%", stopColor: "#be9a58" })
            ),
            React.createElement(
              "linearGradient",
              { id: "sq-vn-inner-rim", x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
              React.createElement("stop", { offset: "0%", stopColor: "#fff8e8", stopOpacity: "0.95" }),
              React.createElement("stop", { offset: "30%", stopColor: "#ebd5a7", stopOpacity: "0.85" }),
              React.createElement("stop", { offset: "70%", stopColor: "#dfc998", stopOpacity: "0.75" }),
              React.createElement("stop", { offset: "100%", stopColor: "#f7ebd2", stopOpacity: "0.9" })
            ),
            React.createElement(
              "filter",
              { id: "sq-vn-gold-glow", x: "-5%", y: "-12%", width: "110%", height: "124%" },
              React.createElement("feDropShadow", { dx: "0", dy: "0", stdDeviation: "2.2", floodColor: "#e2be78", floodOpacity: "0.32" }),
              React.createElement("feDropShadow", { dx: "0", dy: "2", stdDeviation: "3.5", floodColor: "#000000", floodOpacity: "0.16" })
            ),
            React.createElement(
              "filter",
              { id: "sq-vn-sparkle-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" },
              React.createElement("feGaussianBlur", { stdDeviation: "1.6", result: "blur" }),
              React.createElement(
                "feMerge",
                null,
                React.createElement("feMergeNode", { in: "blur" }),
                React.createElement("feMergeNode", { in: "SourceGraphic" })
              )
            ),
            React.createElement(
              "clipPath",
              { id: "sq-vn-inner-clip" },
              React.createElement("path", { d: geo.innerPath })
            ),
            React.createElement(
              "linearGradient",
              { id: "sq-vn-silk-wash", x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
              React.createElement("stop", { offset: "0%", stopColor: "#ffffff", stopOpacity: "0.80" }),
              React.createElement("stop", { offset: "45%", stopColor: "#fcfaf5", stopOpacity: "0.42" }),
              React.createElement("stop", { offset: "100%", stopColor: "#ffffff", stopOpacity: "0" })
            ),
            React.createElement(
              "g",
              { id: "sq-vn-side-knot" },
              React.createElement("line", { x1: "0", y1: "-24", x2: "0", y2: "24", stroke: "#e5c88d", strokeWidth: "1.2", opacity: "0.75" }),
              React.createElement("polygon", { points: "0,-9.5 9.5,0 0,9.5 -9.5,0", fill: "#2c2216", stroke: "#ebcf98", strokeWidth: "1.5" }),
              React.createElement("polygon", { points: "0,-4.8 4.8,0 0,4.8 -4.8,0", fill: "#ebcf98" }),
              React.createElement("polygon", { points: "0,-15.5 2.8,-12.5 0,-9.5 -2.8,-12.5", fill: "#ebcf98" }),
              React.createElement("polygon", { points: "0,15.5 2.8,12.5 0,9.5 -2.8,12.5", fill: "#ebcf98" }),
              React.createElement("circle", { cx: "-12.5", cy: "0", r: "1.4", fill: "#ebcf98" }),
              React.createElement("circle", { cx: "12.5", cy: "0", r: "1.4", fill: "#ebcf98" })
            )
          ),
          // 第一层：外金边与内框之间保持镂空透底（完全透出底部背景色，仅保留极轻薄的通透光感）
          React.createElement("path", {
            fillRule: "evenodd",
            d: geo.evenOddTroughPath,
            fill: "rgba(255, 255, 255, 0.04)"
          }),
          // 第二层：内部水墨丝绸流光 + 发光星尘
          React.createElement(
            "g",
            { clipPath: "url(#sq-vn-inner-clip)" },
            React.createElement("path", {
              d: "M 0," + round2(h * 0.34) + " C " + round2(w * 0.06) + "," + round2(h * 0.08) + " " + round2(w * 0.16) + ",8 " + round2(w * 0.42) + ",8 L 0,8 Z",
              fill: "url(#sq-vn-silk-wash)"
            }),
            React.createElement("path", {
              d: "M 0," + round2(h * 0.62) + " C " + round2(w * 0.04) + "," + round2(h * 0.22) + " " + round2(w * 0.18) + "," + round2(h * 0.08) + " " + round2(w * 0.44) + ",10 C " + round2(w * 0.24) + "," + round2(h * 0.14) + " " + round2(w * 0.08) + "," + round2(h * 0.24) + " 6," + round2(h * 0.70) + " Z",
              fill: "url(#sq-vn-silk-wash)",
              opacity: "0.75"
            }),
            React.createElement(
              "g",
              { filter: "url(#sq-vn-sparkle-glow)", fill: "#ffffff" },
              React.createElement("circle", { cx: round2(w * 0.10), cy: round2(h * 0.23), r: "2.1", opacity: "0.92" }),
              React.createElement("circle", { cx: round2(w * 0.15), cy: round2(h * 0.21), r: "1.5", opacity: "0.78" }),
              React.createElement("circle", { cx: round2(w * 0.18), cy: round2(h * 0.16), r: "1.2", opacity: "0.62" }),
              React.createElement("circle", { cx: round2(w * 0.075), cy: round2(h * 0.31), r: "1.3", opacity: "0.68" })
            ),
            React.createElement("path", {
              d: "M " + round2(w * 0.56) + "," + h + " C " + round2(w * 0.74) + "," + round2(h * 0.92) + " " + round2(w * 0.90) + "," + round2(h * 0.76) + " " + w + "," + round2(h * 0.48) + " L " + w + "," + h + " Z",
              fill: "url(#sq-vn-silk-wash)",
              opacity: "0.42"
            }),
            React.createElement("path", {
              d: "M " + round2(w * 0.62) + "," + round2(h - 6) + " C " + round2(w * 0.78) + "," + round2(h * 0.88) + " " + round2(w * 0.91) + "," + round2(h * 0.73) + " " + round2(w - 8) + "," + round2(h * 0.58),
              stroke: "#ffffff",
              strokeWidth: "1.35",
              fill: "none",
              opacity: "0.55"
            }),
            React.createElement(
              "g",
              { filter: "url(#sq-vn-sparkle-glow)", fill: "#ffffff" },
              React.createElement("circle", { cx: round2(w * 0.91), cy: round2(h * 0.60), r: "1.8", opacity: "0.82" }),
              React.createElement("circle", { cx: round2(w * 0.94), cy: round2(h * 0.52), r: "1.2", opacity: "0.60" }),
              React.createElement("circle", { cx: round2(w * 0.86), cy: round2(h * 0.76), r: "1.4", opacity: "0.52" })
            )
          ),
          // 第三层：外圈主金边
          React.createElement("path", {
            d: geo.outerPath,
            fill: "none",
            stroke: "url(#sq-vn-outer-gold)",
            strokeWidth: "2",
            filter: "url(#sq-vn-gold-glow)"
          }),
          // 第四层：内圈高亮香槟金包边
          React.createElement("path", {
            d: geo.innerPath,
            fill: "none",
            stroke: "url(#sq-vn-inner-rim)",
            strokeWidth: "1.4"
          }),
          // 第五层：左右居中盘扣绳结
          React.createElement("use", {
            href: "#sq-vn-side-knot",
            transform: "translate(" + geo.leftKnotX + "," + geo.knotY + ") scale(" + geo.knotScale + ")"
          }),
          React.createElement("use", {
            href: "#sq-vn-side-knot",
            transform: "translate(" + geo.rightKnotX + "," + geo.knotY + ") scale(" + geo.knotScale + ")"
          })
        ),
        React.createElement(
          "div",
          { className: "sq-vn-dialog-text no-scrollbar" },
          props.displayedText,
          props.showContinueCue && React.createElement("span", { className: "sq-vn-continue-diamond" })
        )
      )
    );
  }

  // ==================== 满月托珠古风圆形控制徽章 ====================
  function renderAncientBadgeButton(React, opts) {
    var uid = opts.uid;
    var active = Boolean(opts.active);
    return React.createElement(
      "button",
      {
        type: "button",
        title: opts.label,
        className: "sq-vn-ancient-btn" + (active ? " is-active" : ""),
        onClick: function (e) {
          e.stopPropagation();
          if (opts.onClick) opts.onClick(e);
        }
      },
      React.createElement(
        "svg",
        { viewBox: "0 0 84 88" },
        React.createElement(
          "defs",
          null,
          React.createElement(
            "linearGradient",
            { id: "sq-vn-bg-" + uid, x1: "0%", y1: "0%", x2: "0%", y2: "100%" },
            React.createElement("stop", { offset: "0%", stopColor: active ? "#5e4a2b" : "#3c424c", stopOpacity: "0.88" }),
            React.createElement("stop", { offset: "65%", stopColor: active ? "#725a34" : "#4e535c", stopOpacity: "0.90" }),
            React.createElement("stop", { offset: "100%", stopColor: active ? "#8f7344" : "#6e737b", stopOpacity: "0.94" })
          ),
          React.createElement(
            "linearGradient",
            { id: "sq-vn-rim-" + uid, x1: "0%", y1: "0%", x2: "0%", y2: "100%" },
            React.createElement("stop", { offset: "0%", stopColor: active ? "#f4dc9e" : "#b8a47e" }),
            React.createElement("stop", { offset: "50%", stopColor: active ? "#dbb873" : "#9e8b66" }),
            React.createElement("stop", { offset: "100%", stopColor: active ? "#b68e4c" : "#877553" })
          ),
          React.createElement(
            "linearGradient",
            { id: "sq-vn-moon-" + uid, x1: "0%", y1: "0%", x2: "0%", y2: "100%" },
            React.createElement("stop", { offset: "0%", stopColor: "#ffffff", stopOpacity: "0" }),
            React.createElement("stop", { offset: "70%", stopColor: "#ffffff", stopOpacity: "0.14" }),
            React.createElement("stop", { offset: "100%", stopColor: "#ffffff", stopOpacity: "0.52" })
          ),
          React.createElement(
            "linearGradient",
            { id: "sq-vn-ico-" + uid, x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
            React.createElement("stop", { offset: "0%", stopColor: "#e6cfa0" }),
            React.createElement("stop", { offset: "50%", stopColor: "#caa874" }),
            React.createElement("stop", { offset: "100%", stopColor: "#a68654" })
          )
        ),
        // 1. 外层满月花托衬底
        React.createElement("path", {
          d: "M 42,4 A 37,37 0 0,1 79,41 A 37,37 0 0,1 48,77.5 L 42,83.5 L 36,77.5 A 37,37 0 0,1 5,41 A 37,37 0 0,1 42,4 Z",
          fill: "rgba(225, 228, 232, 0.26)",
          stroke: "url(#sq-vn-rim-" + uid + ")",
          strokeWidth: "1.6",
          strokeLinejoin: "round"
        }),
        // 2. 顶部 12 点金珠
        React.createElement("circle", { cx: "42", cy: "4", r: "1.9", fill: "#d2bb8d" }),
        // 3. 内部磨砂主盘
        React.createElement("circle", { cx: "42", cy: "41", r: "32.5", fill: "url(#sq-vn-bg-" + uid + ")", stroke: "#756850", strokeWidth: "1" }),
        // 4. 底部月牙内反光
        React.createElement("path", { d: "M 13,52 A 31.5,31.5 0 0,0 71,52 A 31.5,33 0 0,1 13,52 Z", fill: "url(#sq-vn-moon-" + uid + ")" }),
        // 5. 正底部白金菱形宝石
        React.createElement("polygon", { points: "42,72.5 46.5,78 42,83.5 37.5,78", fill: "#f7f4eb", stroke: "#9c8760", strokeWidth: "1.3", strokeLinejoin: "round" }),
        React.createElement("polygon", { points: "42,74.5 44.5,78 42,81.5 39.5,78", fill: "#ffffff" }),
        // 6. 中心香槟金图标
        opts.renderIcon("url(#sq-vn-ico-" + uid + ")")
      ),
      React.createElement("span", { className: "sq-vn-btn-label" }, opts.label)
    );
  }

  function AncientBadgeControls(props) {
    var React = global.React;
    if (!React) return null;

    return React.createElement(
      "div",
      { className: "sq-vn-controls-bar" },
      renderAncientBadgeButton(React, {
        uid: "prev",
        label: "回退",
        onClick: props.onPrevLine,
        renderIcon: function (strokeRef) {
          return React.createElement(
            "g",
            { fill: "none", stroke: strokeRef, strokeWidth: "2.8", strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("polyline", { points: "44,29 31,41 44,53" }),
            React.createElement("line", { x1: "32", y1: "41", x2: "55", y2: "41" })
          );
        }
      }),
      renderAncientBadgeButton(React, {
        uid: "next",
        label: "快进",
        onClick: props.onNextLine,
        renderIcon: function (strokeRef) {
          return React.createElement(
            "g",
            { fill: strokeRef, stroke: strokeRef, strokeWidth: "1.6", strokeLinejoin: "round" },
            React.createElement("polygon", { points: "28,30 42,41 28,52" }),
            React.createElement("polygon", { points: "44,30 58,41 44,52" })
          );
        }
      }),
      renderAncientBadgeButton(React, {
        uid: "log",
        label: "回顾",
        onClick: props.onOpenLog,
        renderIcon: function (strokeRef) {
          return React.createElement(
            "g",
            { fill: "none", stroke: strokeRef, strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("path", { d: "M 27.5,31.5 A 17.5,17.5 0 1,1 25,45.5" }),
            React.createElement("polyline", { points: "22.5,27 27.2,32.5 32.8,27.8" }),
            React.createElement("polyline", { points: "42,29.5 42,41.5 50.5,41.5" })
          );
        }
      }),
      renderAncientBadgeButton(React, {
        uid: "auto",
        label: props.isAutoPlay ? "暂停" : "自动",
        active: props.isAutoPlay,
        onClick: props.onToggleAutoPlay,
        renderIcon: function (strokeRef) {
          if (props.isAutoPlay) {
            return React.createElement(
              "g",
              { fill: strokeRef },
              React.createElement("rect", { x: "32", y: "29", width: "6.5", height: "24", rx: "2" }),
              React.createElement("rect", { x: "45.5", y: "29", width: "6.5", height: "24", rx: "2" })
            );
          }
          return React.createElement("polygon", {
            points: "34,27.5 56.5,41 34,54.5",
            fill: strokeRef,
            stroke: strokeRef,
            strokeWidth: "1.8",
            strokeLinejoin: "round"
          });
        }
      }),
      renderAncientBadgeButton(React, {
        uid: "menu",
        label: "菜单",
        onClick: props.onOpenMenu,
        renderIcon: function (strokeRef) {
          return React.createElement(
            "g",
            { fill: "none", stroke: strokeRef, strokeWidth: "2.8", strokeLinecap: "round" },
            React.createElement("line", { x1: "28", y1: "32", x2: "56", y2: "32" }),
            React.createElement("line", { x1: "28", y1: "41", x2: "56", y2: "41" }),
            React.createElement("line", { x1: "28", y1: "50", x2: "56", y2: "50" })
          );
        }
      })
    );
  }

  // ==================== 悬浮行动条（轮到你了） ====================
  function ActionTurnPanel(props) {
    var React = global.React;
    if (!React) return null;

    var isGenerating = Boolean(props.isGeneratingScript);
    var text = props.userActionText || "";

    return React.createElement(
      "div",
      {
        className: "sq-vn-action-panel",
        onClick: function (e) { e.stopPropagation(); }
      },
      React.createElement(
        "div",
        {
          style: {
            fontSize: "11px",
            textAlign: "center",
            color: "#7E694C",
            marginBottom: "8px",
            letterSpacing: "1.5px",
            fontWeight: "bold"
          }
        },
        "— 轮到你了，接下来的举动 —"
      ),
      React.createElement("textarea", {
        value: text,
        onChange: function (e) { props.onUserActionTextChange && props.onUserActionTextChange(e.target.value); },
        placeholder: "输入你的发言或动作，或点击「替我决定」继续推进剧情...",
        disabled: isGenerating,
        style: {
          width: "100%",
          height: "62px",
          padding: "9px 11px",
          borderRadius: "10px",
          border: "1px solid rgba(196, 166, 114, 0.55)",
          color: "#482b18",
          fontSize: "13px",
          lineHeight: "1.5",
          outline: "none",
          resize: "none",
          backgroundColor: "rgba(255, 253, 248, 0.92)",
          fontFamily: "inherit"
        }
      }),
      React.createElement(
        "div",
        { style: { display: "flex", gap: "10px", marginTop: "9px" } },
        React.createElement(
          "button",
          {
            type: "button",
            disabled: isGenerating,
            onClick: function () { props.onAutoDecide && props.onAutoDecide(); },
            style: {
              flex: 1,
              padding: "9px 10px",
              borderRadius: "10px",
              border: "1px solid #89A89A",
              background: "rgba(242, 247, 244, 0.95)",
              color: "#4A755B",
              fontSize: "13px",
              fontWeight: "bold",
              cursor: isGenerating ? "wait" : "pointer",
              opacity: isGenerating ? 0.55 : 1
            }
          },
          isGenerating ? "剧情推演中..." : "替我决定"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            disabled: isGenerating || !text.trim(),
            onClick: function () { props.onSubmitAction && props.onSubmitAction(); },
            style: {
              flex: 1,
              padding: "9px 10px",
              borderRadius: "10px",
              border: "1px solid #C69854",
              background: "linear-gradient(135deg, #D5AA66 0%, #B88640 100%)",
              color: "#FFFDF8",
              fontSize: "13px",
              fontWeight: "bold",
              cursor: isGenerating || !text.trim() ? "not-allowed" : "pointer",
              opacity: isGenerating || !text.trim() ? 0.5 : 1
            }
          },
          "自行输入"
        )
      )
    );
  }

  // ==================== 立绘镜头远近持久化工具 ====================
  var DEFAULT_CAMERA = { scale: 1.0, offsetY: 0 };

  function loadSpriteCamera(chatId) {
    try {
      var raw = global.localStorage && global.localStorage.getItem("sanqian_sprite_cam_" + (chatId || "default"));
      if (raw) {
        var parsed = JSON.parse(raw);
        var sc = Number(parsed.scale);
        var oy = Number(parsed.offsetY);
        return {
          scale: (!isNaN(sc) && sc >= 0.5 && sc <= 2.0) ? sc : 1.0,
          offsetY: (!isNaN(oy) && oy >= -30 && oy <= 35) ? oy : 0
        };
      }
    } catch (e) { }
    return { scale: DEFAULT_CAMERA.scale, offsetY: DEFAULT_CAMERA.offsetY };
  }

  function saveSpriteCamera(chatId, cam) {
    try {
      if (global.localStorage && cam) {
        global.localStorage.setItem("sanqian_sprite_cam_" + (chatId || "default"), JSON.stringify({
          scale: cam.scale,
          offsetY: cam.offsetY
        }));
      }
    } catch (e) { }
  }

  function SpriteCameraControl(props) {
    var React = global.React;
    if (!React) return null;

    var openState = React.useState(false);
    var isOpen = openState[0];
    var setIsOpen = openState[1];

    var cam = props.camera || DEFAULT_CAMERA;
    var onChange = props.onChange;

    var updateCam = function (patch) {
      var next = Object.assign({}, cam, patch);
      if (onChange) onChange(next);
    };

    var presets = [
      { label: "远景", scale: 0.78, offsetY: 0 },
      { label: "标准", scale: 1.0, offsetY: 0 },
      { label: "近景", scale: 1.32, offsetY: 6 }
    ];

    return React.createElement(
      React.Fragment,
      null,
      React.createElement(
        "button",
        {
          type: "button",
          className: "sq-vn-cam-trigger",
          onClick: function (e) {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }
        },
        React.createElement(
          "svg",
          { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "#E6C78A", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" },
          React.createElement("circle", { cx: "11", cy: "11", r: "7" }),
          React.createElement("line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" }),
          React.createElement("line", { x1: "8", y1: "11", x2: "14", y2: "11" }),
          React.createElement("line", { x1: "11", y1: "8", x2: "11", y2: "14" })
        ),
        React.createElement("span", null, "镜头 " + Math.round((cam.scale || 1) * 100) + "%")
      ),
      isOpen && React.createElement(
        "div",
        {
          className: "sq-vn-cam-panel",
          onClick: function (e) { e.stopPropagation(); }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#F2DCA8" } }, "立绘镜头远近"),
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { updateCam({ scale: 1.0, offsetY: 0 }); },
              style: { background: "none", border: "none", color: "#C8B998", fontSize: "11px", cursor: "pointer" }
            },
            "重置"
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "6px" } },
          presets.map(function (p) {
            var active = Math.abs((cam.scale || 1) - p.scale) < 0.04;
            return React.createElement(
              "button",
              {
                key: p.label,
                type: "button",
                onClick: function () { updateCam({ scale: p.scale, offsetY: p.offsetY }); },
                style: {
                  flex: 1,
                  padding: "4px 6px",
                  borderRadius: "8px",
                  border: active ? "1px solid #E5C17B" : "1px solid rgba(255,255,255,0.18)",
                  background: active ? "rgba(218, 174, 96, 0.28)" : "rgba(255,255,255,0.08)",
                  color: active ? "#FFF2CE" : "#DDD4C2",
                  fontSize: "11px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              },
              p.label
            );
          })
        ),
        React.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "4px" } },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#D8CEBC" } },
            React.createElement("span", null, "远近拉近"),
            React.createElement("span", null, Math.round((cam.scale || 1) * 100) + "%")
          ),
          React.createElement("input", {
            type: "range",
            min: "0.55",
            max: "1.85",
            step: "0.02",
            value: cam.scale || 1,
            onChange: function (e) { updateCam({ scale: parseFloat(e.target.value) }); },
            style: { width: "100%", accentColor: "#DFB872" }
          })
        ),
        React.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "4px" } },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#D8CEBC" } },
            React.createElement("span", null, "上下机位"),
            React.createElement("span", null, (cam.offsetY > 0 ? "+" : "") + Math.round(cam.offsetY || 0) + "%")
          ),
          React.createElement("input", {
            type: "range",
            min: "-25",
            max: "30",
            step: "1",
            value: cam.offsetY || 0,
            onChange: function (e) { updateCam({ offsetY: parseFloat(e.target.value) }); },
            style: { width: "100%", accentColor: "#DFB872" }
          })
        )
      )
    );
  }

  // ==================== 统一演剧前景舞台组件（VnStageOverlay） ====================
  function VnStageOverlay(props) {
    var React = global.React;
    if (!React) return null;

    React.useEffect(function () {
      ensureStyles();
    }, []);

    var hasSpeaker = Boolean(props.displayName && String(props.displayName).trim());
    var showContinueCue = Boolean(!props.isTyping && props.hasNextLine && !props.isGeneratingScript);

    return React.createElement(
      "div",
      { className: "sq-vn-stage-root" },
      props.onSpriteCameraChange && React.createElement(SpriteCameraControl, {
        camera: props.spriteCamera,
        onChange: props.onSpriteCameraChange
      }),
      props.showActionPanel && React.createElement(ActionTurnPanel, {
        userActionText: props.userActionText,
        onUserActionTextChange: props.onUserActionTextChange,
        isGeneratingScript: props.isGeneratingScript,
        onAutoDecide: props.onAutoDecide,
        onSubmitAction: props.onSubmitAction
      }),
      hasSpeaker
        ? React.createElement(CharacterDialogBox, {
          displayName: props.displayName,
          displayedText: props.displayedText,
          showContinueCue: showContinueCue,
          speakerAlign: props.speakerAlign,
          canPlayVoice: props.canPlayVoice,
          isVoicePlaying: props.isVoicePlaying,
          onReplayVoice: props.onReplayVoice
        })
        : React.createElement(NarrationBand, {
          displayedText: props.displayedText,
          showContinueCue: showContinueCue
        }),
      React.createElement(AncientBadgeControls, {
        isAutoPlay: props.isAutoPlay,
        onPrevLine: props.onPrevLine,
        onNextLine: props.onNextLine,
        onToggleAutoPlay: props.onToggleAutoPlay,
        onOpenLog: props.onOpenLog,
        onOpenMenu: props.onOpenMenu
      })
    );
  }

  global.SanqianVnStageUIEngine = {
    ensureStyles: ensureStyles,
    loadSpriteCamera: loadSpriteCamera,
    saveSpriteCamera: saveSpriteCamera,
    computeFlowerFrameGeometry: computeFlowerFrameGeometry,
    NarrationBand: NarrationBand,
    CharacterDialogBox: CharacterDialogBox,
    AncientBadgeControls: AncientBadgeControls,
    ActionTurnPanel: ActionTurnPanel,
    SpriteCameraControl: SpriteCameraControl,
    VnStageOverlay: VnStageOverlay
  };
})(typeof window !== "undefined" ? window : globalThis);

