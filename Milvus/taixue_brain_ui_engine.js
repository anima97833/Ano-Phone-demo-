/**
 * Milvus/taixue_brain_ui_engine.js
 * 「修武扬文 · 太学策训」独立 UI、动效、WebAudio 节拍音效、名士魔鬼督学与金库结算引擎
 * 依赖：window.TaixueBrainRulesEngine (Milvus/taixue_brain_rules_engine.js)
 * - 严格遵循 han-minigame-mobile-hud（单列流式防遮挡 HUD）与 han-avatar-delivery（单人名士过滤 + 双类型键头像 + 绣衣楼兜底）
 * - 4 大核心项目：魔鬼算筹 (calc) / 魔鬼符印 (shape) / 魔鬼覆杯 (cups) / 魔鬼方阵 (blocks)
 * - 30秒试炼 / 3分钟速训 / 5分钟魔鬼标准 + 14 日 SVG 段位成长折线图 + 纯净特训开关 + 规范金库入账
 * - 全程 0 Emoji（极简手绘矢量 SVG）
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TaixueBrainUIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var CHAR_STORAGE_KEY = "milvus_taixue_brain_char_id";
  var PURE_STORAGE_KEY = "milvus_taixue_brain_pure_v1";

  // =========================================================================
  // 1. han-avatar-delivery：单人名士过滤 + 双类型键头像 + 绣衣楼兜底
  // =========================================================================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    if (c.isGroup || c.type === "group" || Array.isArray(c.members)) return false;
    if (c.id === "user" || c.id === "me") return false;
    var name = String(c.name || "").trim();
    if (!name) return false;
    return true;
  }

  function loadXiuyiMap() {
    var map = {};
    try {
      var list = JSON.parse(localStorage.getItem("xiuyi_characters") || "[]");
      if (Array.isArray(list)) {
        list.forEach(function (item) {
          if (item && item.name && item.avatar) map[String(item.name).trim()] = item.avatar;
        });
      }
    } catch (_) {}
    return map;
  }

  function useResolvedAvatar(charObj, xiuyiMap) {
    var React = root.React;
    var _src = React.useState("");
    var src = _src[0];
    var setSrc = _src[1];

    React.useEffect(
      function () {
        var cancelled = false;
        if (!charObj) {
          setSrc("");
          return;
        }
        var fallback = (xiuyiMap && charObj.name && xiuyiMap[String(charObj.name).trim()]) || "";
        var direct = charObj.avatar || charObj.avatarUrl || "";
        if (direct && typeof direct === "string" && direct.indexOf("idb:") !== 0) {
          setSrc(direct);
          return;
        }
        (async function () {
          try {
            if (root.avatarStore && typeof root.avatarStore.get === "function") {
              var found = await root.avatarStore.get(charObj.id);
              if (!found && typeof charObj.id === "string" && /^\d+$/.test(charObj.id)) {
                found = await root.avatarStore.get(Number(charObj.id));
              } else if (!found && typeof charObj.id === "number") {
                found = await root.avatarStore.get(String(charObj.id));
              }
              if (!cancelled && found && typeof found === "string") {
                setSrc(found);
                return;
              }
            }
          } catch (_) {}
          if (!cancelled) setSrc(fallback || "");
        })();
        return function () {
          cancelled = true;
        };
      },
      [charObj && charObj.id, charObj && charObj.avatar, xiuyiMap]
    );
    return src;
  }

  function CharAvatar(props) {
    var React = root.React;
    var src = useResolvedAvatar(props.charObj, props.xiuyiMap);
    var size = props.size || 24;
    var name = (props.charObj && props.charObj.name) || "师";
    if (src) {
      return React.createElement("img", {
        src: src,
        alt: name,
        style: {
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          border: "1.5px solid #D8C2A4",
          flexShrink: 0,
          display: "block"
        }
      });
    }
    return React.createElement(
      "div",
      {
        style: {
          width: size,
          height: size,
          borderRadius: "50%",
          background: "#5B4A3D",
          color: "#FAF6EC",
          fontSize: Math.max(10, Math.round(size * 0.45)),
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0
        }
      },
      name.slice(0, 1)
    );
  }

  // =========================================================================
  // 2. WebAudio 节拍与正误/破境反馈音效（零外部音频依赖）
  // =========================================================================
  var _audioCtx = null;
  function playBrainSfx(type, muted) {
    if (muted) return;
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      if (!_audioCtx) _audioCtx = new AC();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      var ctx = _audioCtx;
      var now = ctx.currentTime;

      var tone = function (freq, startOff, dur, wave, vol) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = wave || "sine";
        o.frequency.setValueAtTime(freq, now + startOff);
        g.gain.setValueAtTime(vol || 0.09, now + startOff);
        g.gain.exponentialRampToValueAtTime(0.001, now + startOff + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + startOff);
        o.stop(now + startOff + dur + 0.01);
      };

      if (type === "tick") {
        tone(520, 0, 0.055, "triangle", 0.06);
      } else if (type === "ok") {
        tone(660, 0, 0.08, "sine", 0.09);
        tone(880, 0.055, 0.11, "sine", 0.08);
      } else if (type === "wrong") {
        tone(220, 0, 0.14, "sawtooth", 0.07);
        tone(165, 0.09, 0.16, "sawtooth", 0.06);
      } else if (type === "up") {
        tone(523, 0, 0.1, "triangle", 0.1);
        tone(659, 0.08, 0.1, "triangle", 0.1);
        tone(784, 0.16, 0.12, "triangle", 0.1);
        tone(1046, 0.25, 0.22, "sine", 0.11);
      } else if (type === "down") {
        tone(392, 0, 0.12, "triangle", 0.08);
        tone(311, 0.11, 0.18, "triangle", 0.08);
      } else if (type === "finish") {
        tone(587, 0, 0.11, "sine", 0.1);
        tone(740, 0.1, 0.11, "sine", 0.1);
        tone(880, 0.2, 0.25, "sine", 0.11);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 3. 极简手绘矢量 SVG 图标与四象符印（0 Emoji）
  // =========================================================================
  function BIcon(props) {
    var React = root.React;
    var size = props.size || 16;
    var color = props.color || "currentColor";
    var base = {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth: 1.9,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { flexShrink: 0, display: "block" }
    };
    switch (props.name) {
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "close":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
          React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
        );
      case "clock":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("polyline", { points: "12 7 12 12 15.5 14" })
        );
      case "coin":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("rect", { x: "9", y: "9", width: "6", height: "6", rx: "0.8" })
        );
      case "soundOn":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" })
        );
      case "soundOff":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("line", { x1: "22", y1: "9", x2: "16", y2: "15" }),
          React.createElement("line", { x1: "16", y1: "9", x2: "22", y2: "15" })
        );
      case "spark":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" })
        );
      case "trophy":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M6 9H4a2 2 0 0 1-2-2V5h4" }),
          React.createElement("path", { d: "M18 9h2a2 2 0 0 0 2-2V5h-4" }),
          React.createElement("path", { d: "M6 4h12v6a6 6 0 0 1-12 0V4z" }),
          React.createElement("path", { d: "M12 16v4M8 20h8" })
        );
      case "book":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }),
          React.createElement("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" })
        );
      case "calc":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "3", width: "16", height: "18", rx: "2.5" }),
          React.createElement("line", { x1: "8", y1: "8", x2: "16", y2: "8" }),
          React.createElement("path", { d: "M8 13h2M14 13h2M8 17h2M14 17h2" })
        );
      case "shape":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "12 3 21 12 12 21 3 12 12 3" }),
          React.createElement("circle", { cx: "12", cy: "12", r: "3" })
        );
      case "cups":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M5 17L7.5 7h9L19 17z" }),
          React.createElement("line", { x1: "3", y1: "17", x2: "21", y2: "17" })
        );
      case "blocks":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "3", y: "3", width: "7", height: "7", rx: "1.5" }),
          React.createElement("rect", { x: "14", y: "3", width: "7", height: "7", rx: "1.5" }),
          React.createElement("rect", { x: "3", y: "14", width: "7", height: "7", rx: "1.5" }),
          React.createElement("rect", { x: "14", y: "14", width: "7", height: "7", rx: "1.5", fill: color, fillOpacity: "0.28" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  function ShapeEmblem(props) {
    var React = root.React;
    var id = props.shapeId;
    var size = props.size || 40;
    var color = props.color || "#1F7A68";
    var base = {
      width: size,
      height: size,
      viewBox: "0 0 36 36",
      fill: "none",
      stroke: color,
      strokeWidth: 2.3,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "block", flexShrink: 0 }
    };
    if (id === 0) {
      // 青龙印：云纹盘龙菱印
      return React.createElement(
        "svg",
        base,
        React.createElement("polygon", { points: "18,3 33,18 18,33 3,18", fill: color, fillOpacity: "0.12" }),
        React.createElement("path", { d: "M12 22c0-4 3-5 6-5s6-1 6-5-3-4-6-4-5 2-5 4" }),
        React.createElement("circle", { cx: "22", cy: "22", r: "2", fill: color })
      );
    }
    if (id === 1) {
      // 朱雀印：展翼火羽三角印
      return React.createElement(
        "svg",
        base,
        React.createElement("polygon", { points: "18,4 32,29 4,29", fill: color, fillOpacity: "0.12" }),
        React.createElement("path", { d: "M11 23c3-6 7-10 7-13 0 3 4 7 7 13" }),
        React.createElement("path", { d: "M15 24l3-4 3 4" })
      );
    }
    if (id === 2) {
      // 白虎印：双爪王纹方印
      return React.createElement(
        "svg",
        base,
        React.createElement("rect", { x: "5", y: "5", width: "26", height: "26", rx: "5", fill: color, fillOpacity: "0.12" }),
        React.createElement("path", { d: "M11 12h14M11 18h14M11 24h14M18 12v12" })
      );
    }
    // 玄武印：龟甲水波圆印
    return React.createElement(
      "svg",
      base,
      React.createElement("circle", { cx: "18", cy: "18", r: "13.5", fill: color, fillOpacity: "0.12" }),
      React.createElement("polygon", { points: "18,9 25,13.5 25,22.5 18,27 11,22.5 11,13.5" }),
      React.createElement("circle", { cx: "18", cy: "18", r: "2.4", fill: color })
    );
  }

  // =========================================================================
  // 4. 规范金库结算（对齐 500 默认底金 + 3 参数 addTransactionRecord）
  // =========================================================================
  function settleTaixueCoins(coins, modeName, peakLabel, accPct) {
    if (!coins || coins <= 0) return;
    try {
      var rawCoins = localStorage.getItem("farm_coins");
      var curCoins = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
      localStorage.setItem("farm_coins", String(curCoins + coins));
      var sourceLabel = "太学策训 · " + modeName + "（最高" + peakLabel + " / 正确率" + accPct + "%）";
      if (typeof root.addTransactionRecord === "function") {
        root.addTransactionRecord("income", coins, sourceLabel);
      } else {
        var recs = JSON.parse(localStorage.getItem("wallet_transactions") || "[]");
        if (!Array.isArray(recs)) recs = [];
        recs.unshift({ id: Date.now(), type: "income", amount: coins, source: sourceLabel, timestamp: new Date().toLocaleString() });
        localStorage.setItem("wallet_transactions", JSON.stringify(recs));
        root.dispatchEvent && root.dispatchEvent(new Event("walletTransactionsUpdated"));
      }
      root.dispatchEvent && root.dispatchEvent(new Event("farmCoinsUpdated"));
      root.dispatchEvent && root.dispatchEvent(new Event("storage"));
    } catch (_) {}
  }

  // =========================================================================
  // 5. 14 日脑力成长折线图（纯手绘矢量 SVG）
  // =========================================================================
  function GrowthChartSVG(props) {
    var React = root.React;
    var series = props.series || [];
    var W = 310;
    var H = 86;
    var padX = 14;
    var padY = 12;
    var usableW = W - padX * 2;
    var usableH = H - padY * 2 - 14;

    var pts = series.map(function (d, i) {
      var x = padX + (series.length > 1 ? (i / (series.length - 1)) * usableW : usableW / 2);
      var ratio = Math.min(1, (d.maxLevel || 0) / 9);
      var y = padY + usableH - ratio * usableH;
      return { x: x, y: y, d: d };
    });

    var polyStr = pts
      .map(function (p) {
        return p.x.toFixed(1) + "," + p.y.toFixed(1);
      })
      .join(" ");

    return React.createElement(
      "svg",
      { width: "100%", viewBox: "0 0 " + W + " " + H, style: { display: "block" } },
      React.createElement("line", { x1: padX, y1: padY + usableH, x2: W - padX, y2: padY + usableH, stroke: "#E5D8BE", strokeWidth: 1 }),
      React.createElement("line", { x1: padX, y1: padY + usableH / 2, x2: W - padX, y2: padY + usableH / 2, stroke: "#EFE6D2", strokeWidth: 1, strokeDasharray: "3 3" }),
      React.createElement("polyline", { fill: "none", stroke: "#1F7A68", strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round", points: polyStr }),
      pts.map(function (p, idx) {
        var active = p.d.count > 0;
        return React.createElement(
          "g",
          { key: p.d.date },
          React.createElement("circle", {
            cx: p.x,
            cy: p.y,
            r: active ? 3.5 : 2,
            fill: active ? "#B84C2C" : "#D6C8B0",
            stroke: "#FAF6EC",
            strokeWidth: 1
          }),
          (idx === 0 || idx === 6 || idx === 13) &&
            React.createElement(
              "text",
              { x: p.x, y: H - 2, textAnchor: "middle", fontSize: "9", fill: "#8C7A62" },
              p.d.shortDate
            )
        );
      })
    );
  }

  // =========================================================================
  // 6. 主应用组件：TaixueBrainPage
  // =========================================================================
  function TaixueBrainPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var Rules = root.TaixueBrainRulesEngine;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var _view = useState("lobby"); // lobby | playing | result
    var view = _view[0];
    var setView = _view[1];

    var _modeId = useState("calc");
    var modeId = _modeId[0];
    var setModeId = _modeId[1];

    var _durationSec = useState(180); // 30 | 180 | 300
    var durationSec = _durationSec[0];
    var setDurationSec = _durationSec[1];

    var _timeLeft = useState(180);
    var timeLeft = _timeLeft[0];
    var setTimeLeft = _timeLeft[1];

    var _archive = useState(function () {
      return Rules ? Rules.loadArchive() : null;
    });
    var archive = _archive[0];
    var setArchive = _archive[1];

    var _muted = useState(false);
    var muted = _muted[0];
    var setMuted = _muted[1];

    var _pureMode = useState(function () {
      try {
        return localStorage.getItem(PURE_STORAGE_KEY) === "1";
      } catch (_) {
        return false;
      }
    });
    var pureMode = _pureMode[0];
    var setPureMode = _pureMode[1];

    var _showRules = useState(false);
    var showRules = _showRules[0];
    var setShowRules = _showRules[1];

    var _showCharModal = useState(false);
    var showCharModal = _showCharModal[0];
    var setShowCharModal = _showCharModal[1];

    // 传讯名士（han-avatar-delivery）
    var _chars = useState([]);
    var chars = _chars[0];
    var setChars = _chars[1];

    var _selectedChar = useState(null);
    var selectedChar = _selectedChar[0];
    var setSelectedChar = _selectedChar[1];

    var _bubble = useState("");
    var bubble = _bubble[0];
    var setBubble = _bubble[1];

    var _aiReview = useState("");
    var aiReview = _aiReview[0];
    var setAiReview = _aiReview[1];

    var _aiBusy = useState(false);
    var aiBusy = _aiBusy[0];
    var setAiBusy = _aiBusy[1];

    // N-Back 运行态
    var _nback = useState(null);
    var nback = _nback[0];
    var setNback = _nback[1];

    var _stepProgress = useState(1); // 1 -> 0 单题倒计时进度条
    var stepProgress = _stepProgress[0];
    var setStepProgress = _stepProgress[1];

    var _shiftBanner = useState(null); // { dir, label }
    var shiftBanner = _shiftBanner[0];
    var setShiftBanner = _shiftBanner[1];

    // 覆杯运行态
    var _cupsState = useState(null); // { level, peakLevel, round, phase, slotPos, pickedIds, totalAnswered, totalCorrect, streak, bestStreak, consecutiveWins, lastOk }
    var cupsState = _cupsState[0];
    var setCupsState = _cupsState[1];

    // 结算态
    var _summary = useState(null);
    var summary = _summary[0];
    var setSummary = _summary[1];

    var xiuyiMap = useMemo(loadXiuyiMap, []);
    var stepStartRef = useRef(0);
    var stepTimerRef = useRef(null);
    var cupsAnimRef = useRef(null);
    var settledRef = useRef(false);
    var stateMirrorRef = useRef({ nback: null, cupsState: null, modeId: "calc", durationSec: 180, pureMode: false, muted: false });
    stateMirrorRef.current = { nback: nback, cupsState: cupsState, modeId: modeId, durationSec: durationSec, pureMode: pureMode, muted: muted };

    // 加载传讯单人名士列表
    useEffect(function () {
      (async function () {
        try {
          var raw = [];
          if (root.chatCharacterStore && typeof root.chatCharacterStore.getAll === "function") {
            raw = await root.chatCharacterStore.getAll();
          } else {
            raw = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          }
          var valid = (raw || []).filter(isValidSingleCharacter);
          setChars(valid);
          var savedId = localStorage.getItem(CHAR_STORAGE_KEY);
          var picked =
            valid.find(function (c) {
              return String(c.id) === String(savedId);
            }) || valid[0];
          if (picked) setSelectedChar(picked);
        } catch (_) {}
      })();
    }, []);

    var flashBubble = useCallback(function (text) {
      if (stateMirrorRef.current.pureMode) return;
      setBubble(text);
    }, []);

    var togglePureMode = function () {
      setPureMode(function (prev) {
        var next = !prev;
        try {
          localStorage.setItem(PURE_STORAGE_KEY, next ? "1" : "0");
        } catch (_) {}
        if (next) setBubble("");
        return next;
      });
    };

    // 清理覆杯动画与步进计时器
    var clearAllTimers = useCallback(function () {
      if (stepTimerRef.current) {
        cancelAnimationFrame(stepTimerRef.current);
        stepTimerRef.current = null;
      }
      if (cupsAnimRef.current) {
        cancelAnimationFrame(cupsAnimRef.current);
        cupsAnimRef.current = null;
      }
    }, []);

    useEffect(
      function () {
        return clearAllTimers;
      },
      [clearAllTimers]
    );

    // =========================================================================
    // 结算与名士批阅考卷
    // =========================================================================
    var requestAiReview = useCallback(
      async function (resObj) {
        if (!resObj || stateMirrorRef.current.pureMode || !selectedChar || typeof root.sendToLLM !== "function") return;
        setAiBusy(true);
        try {
          var modeMeta = Rules.MODES.find(function (m) {
            return m.id === resObj.modeId;
          });
          var worldCtx = typeof root.getWorldBookContext === "function" ? root.getWorldBookContext() : "";
          var sysPrompt =
            "你现在扮演【" +
            selectedChar.name +
            "】，正在「修武扬文 · 太学策训」担任魔鬼脑力督学。\n" +
            (selectedChar.personality ? "性格特点：" + selectedChar.personality + "\n" : "") +
            (selectedChar.speakingStyle ? "语言风格：" + selectedChar.speakingStyle + "\n" : "") +
            (worldCtx ? "已开启世界书：" + String(worldCtx).slice(0, 300) + "\n" : "") +
            "请结合刚才的特训成绩，以你本人鲜明口吻给出 1~2 句（35~70字）既带魔鬼教官督促感又贴合人设的考评，不要加括号动作戏。";
          var userMsg =
            "我刚完成「" +
            ((modeMeta && modeMeta.name) || resObj.modeId) +
            "」（" +
            resObj.durationSec +
            "秒），最高达到【" +
            resObj.peakLabel +
            "】（段位：" +
            resObj.rankTitle +
            "），共答 " +
            resObj.totalAnswered +
            " 题，正确率 " +
            resObj.accuracyPct +
            "%，最高连击 " +
            resObj.bestStreak +
            "。请批阅。";
          root.sendToLLM(
            [
              { role: "system", content: sysPrompt },
              { role: "user", content: userMsg }
            ],
            null,
            function (reply) {
              setAiReview(String(reply || "").trim());
              setAiBusy(false);
            },
            function () {
              setAiBusy(false);
            }
          );
        } catch (_) {
          setAiBusy(false);
        }
      },
      [Rules, selectedChar]
    );

    var finishTraining = useCallback(
      function () {
        if (settledRef.current || !Rules) return;
        settledRef.current = true;
        clearAllTimers();

        var cur = stateMirrorRef.current;
        var mId = cur.modeId;
        var modeMeta = Rules.MODES.find(function (m) {
          return m.id === mId;
        }) || { name: "太学策训" };

        var totalAnswered = 0;
        var totalCorrect = 0;
        var peakLevel = 1;
        var bestStreak = 0;

        if (mId === "cups" && cur.cupsState) {
          totalAnswered = cur.cupsState.totalAnswered;
          totalCorrect = cur.cupsState.totalCorrect;
          peakLevel = cur.cupsState.peakLevel;
          bestStreak = cur.cupsState.bestStreak;
        } else if (cur.nback) {
          totalAnswered = cur.nback.totalAnswered;
          totalCorrect = cur.nback.totalCorrect;
          peakLevel = cur.nback.peakLevel;
          bestStreak = cur.nback.bestStreak;
        }

        var accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
        var peakTier = Rules.getTierConfig(mId, peakLevel);
        var rankTitle = Rules.getRankTitle(peakLevel, mId);
        var coins = Rules.calculateRewardCoins(peakLevel, accuracyPct, cur.durationSec, totalAnswered);

        var nextArchive = Rules.recordSessionToArchive(archive, {
          modeId: mId,
          peakLevel: peakLevel,
          accuracyPct: accuracyPct,
          bestStreak: bestStreak
        });
        setArchive(nextArchive);

        if (coins > 0) {
          settleTaixueCoins(coins, modeMeta.name, peakTier.label, accuracyPct);
        }

        playBrainSfx("finish", cur.muted);
        var resObj = {
          modeId: mId,
          modeName: modeMeta.name,
          durationSec: cur.durationSec,
          totalAnswered: totalAnswered,
          totalCorrect: totalCorrect,
          accuracyPct: accuracyPct,
          peakLevel: peakLevel,
          peakLabel: peakTier.label,
          rankTitle: rankTitle,
          bestStreak: bestStreak,
          coins: coins
        };
        setSummary(resObj);
        setAiReview("");
        setView("result");
      },
      [Rules, archive, clearAllTimers]
    );

    // =========================================================================
    // 覆杯平滑弧线洗牌动画引擎
    // =========================================================================
    var runCupsRoundAnim = useCallback(
      function (roundObj) {
        clearAllTimers();
        var cupCount = roundObj.tier.cupCount;
        var curSlotByCup = roundObj.cups.map(function (c) {
          return c.startSlot;
        });

        var makeStaticPos = function (slotArr, liftAmt) {
          return slotArr.map(function (slotIdx) {
            return { x: slotIdx, y: liftAmt || 0 };
          });
        };

        // 阶段 1：掀杯展示藏珠 1.5s
        setCupsState(function (prev) {
          if (!prev) return prev;
          return Object.assign({}, prev, {
            round: roundObj,
            phase: "REVEAL",
            pickedIds: [],
            lastOk: null,
            slotPos: makeStaticPos(curSlotByCup, -34)
          });
        });

        var revealEndAt = performance.now() + 1450;
        var swapIdx = 0;
        var swapStartAt = 0;
        var activeSwap = null;
        var cupA = -1;
        var cupB = -1;
        var swapMs = roundObj.tier.swapMs;

        var tick = function (now) {
          if (now < revealEndAt) {
            cupsAnimRef.current = requestAnimationFrame(tick);
            return;
          }

          if (!activeSwap) {
            if (swapIdx >= roundObj.swapPlan.length) {
              // 洗牌结束，进入选杯阶段
              setCupsState(function (prev) {
                if (!prev) return prev;
                return Object.assign({}, prev, {
                  phase: "PICK",
                  slotPos: makeStaticPos(curSlotByCup, 0)
                });
              });
              return;
            }
            activeSwap = roundObj.swapPlan[swapIdx];
            swapStartAt = now;
            cupA = curSlotByCup.indexOf(activeSwap.slotA);
            cupB = curSlotByCup.indexOf(activeSwap.slotB);
            playBrainSfx("tick", stateMirrorRef.current.muted);
          }

          var t = Math.min(1, (now - swapStartAt) / swapMs);
          // 平滑缓动
          var ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          var pos = curSlotByCup.map(function (s) {
            return { x: s, y: 0 };
          });

          if (cupA >= 0 && cupB >= 0) {
            var arcH = 26 * Math.sin(Math.PI * t) * activeSwap.dir;
            pos[cupA] = {
              x: activeSwap.slotA + (activeSwap.slotB - activeSwap.slotA) * ease,
              y: -arcH
            };
            pos[cupB] = {
              x: activeSwap.slotB + (activeSwap.slotA - activeSwap.slotB) * ease,
              y: arcH
            };
          }

          setCupsState(function (prev) {
            if (!prev) return prev;
            return Object.assign({}, prev, { phase: "SHUFFLE", slotPos: pos });
          });

          if (t >= 1) {
            if (cupA >= 0 && cupB >= 0) {
              curSlotByCup[cupA] = activeSwap.slotB;
              curSlotByCup[cupB] = activeSwap.slotA;
            }
            swapIdx++;
            activeSwap = null;
          }
          cupsAnimRef.current = requestAnimationFrame(tick);
        };

        cupsAnimRef.current = requestAnimationFrame(tick);
      },
      [clearAllTimers]
    );

    // 启动特训
    var startTraining = useCallback(
      function (targetModeId, targetDurSec) {
        if (!Rules) return;
        clearAllTimers();
        settledRef.current = false;
        var mId = targetModeId || modeId;
        var dSec = targetDurSec || durationSec;
        setModeId(mId);
        setDurationSec(dSec);
        setTimeLeft(dSec);
        setShiftBanner(null);
        setSummary(null);
        setAiReview("");
        setView("playing");

        if (mId === "cups") {
          var firstRound = Rules.createCupsRound(1);
          var initCups = {
            level: 1,
            peakLevel: 1,
            round: firstRound,
            phase: "REVEAL",
            slotPos: firstRound.cups.map(function (c) {
              return { x: c.startSlot, y: -34 };
            }),
            pickedIds: [],
            totalAnswered: 0,
            totalCorrect: 0,
            streak: 0,
            bestStreak: 0,
            consecutiveWins: 0,
            lastOk: null
          };
          setCupsState(initCups);
          setNback(null);
          flashBubble("盯紧茶盏下的玉珠，切莫眨眼。");
          setTimeout(function () {
            runCupsRoundAnim(firstRound);
          }, 40);
        } else {
          var s = Rules.createNBackSession(mId, 1);
          setNback(s);
          setCupsState(null);
          stepStartRef.current = performance.now();
          setStepProgress(1);
          flashBubble("凝神静气，先默记眼前之题。");
        }
      },
      [Rules, modeId, durationSec, clearAllTimers, flashBubble, runCupsRoundAnim]
    );

    // 总倒计时（playing 状态）
    useEffect(
      function () {
        if (view !== "playing") return;
        var id = setInterval(function () {
          setTimeLeft(function (prev) {
            if (prev <= 1) {
              clearInterval(id);
              setTimeout(finishTraining, 30);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
        return function () {
          clearInterval(id);
        };
      },
      [view, finishTraining]
    );

    // N-Back 作答提交
    var handleNBackInput = useCallback(
      function (val, isTimeout) {
        if (!Rules || shiftBanner) return;
        setNback(function (prev) {
          if (!prev || prev.isWarmup) return prev;
          var next = Rules.submitNBackAnswer(prev, val, isTimeout);
          if (next.lastFeedback) {
            if (next.lastFeedback.ok) {
              playBrainSfx("ok", stateMirrorRef.current.muted);
              if (next.streak > 0 && next.streak % 6 === 0) {
                flashBubble("连中 " + next.streak + " 题，心神愈发澄明！");
              }
            } else {
              playBrainSfx("wrong", stateMirrorRef.current.muted);
              if (isTimeout) flashBubble("切莫迟疑，节奏跟紧！");
            }
          }
          if (next.levelShift) {
            var isUp = next.levelShift.dir === "up";
            playBrainSfx(isUp ? "up" : "down", stateMirrorRef.current.muted);
            setShiftBanner(next.levelShift);
            flashBubble(isUp ? "破境升阶至「" + next.levelShift.label + "」！莫要松懈。" : "暂退至「" + next.levelShift.label + "」，稳住心神再战。");
            setTimeout(function () {
              setShiftBanner(null);
              stepStartRef.current = performance.now();
            }, 950);
          } else {
            stepStartRef.current = performance.now();
          }
          return next;
        });
      },
      [Rules, shiftBanner, flashBubble]
    );

    // N-Back 单题节拍与热身自动推进 loop
    useEffect(
      function () {
        if (view !== "playing" || modeId === "cups" || !nback || shiftBanner) {
          if (stepTimerRef.current) {
            cancelAnimationFrame(stepTimerRef.current);
            stepTimerRef.current = null;
          }
          return;
        }
        stepStartRef.current = performance.now();
        var limitMs = nback.isWarmup ? nback.tier.warmupMs : nback.tier.itemMs;

        var loop = function (now) {
          var elapsed = now - stepStartRef.current;
          var ratio = Math.max(0, 1 - elapsed / limitMs);
          setStepProgress(ratio);
          if (elapsed >= limitMs) {
            if (nback.isWarmup) {
              playBrainSfx("tick", stateMirrorRef.current.muted);
              setNback(function (prev) {
                return prev ? Rules.advanceWarmupStep(prev) : prev;
              });
            } else {
              handleNBackInput(null, true);
            }
            return;
          }
          stepTimerRef.current = requestAnimationFrame(loop);
        };
        stepTimerRef.current = requestAnimationFrame(loop);
        return function () {
          if (stepTimerRef.current) {
            cancelAnimationFrame(stepTimerRef.current);
            stepTimerRef.current = null;
          }
        };
      },
      [view, modeId, nback && nback.history && nback.history.length, nback && nback.level, nback && nback.isWarmup, shiftBanner, Rules, handleNBackInput]
    );

    // PC 物理键盘快捷键（算筹 0-9 / 符印 1-4）
    useEffect(
      function () {
        if (view !== "playing" || modeId === "cups" || !nback || nback.isWarmup || shiftBanner) return;
        var onKey = function (e) {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (modeId === "calc" && /^[0-9]$/.test(e.key)) {
            e.preventDefault();
            handleNBackInput(Number(e.key), false);
          } else if (modeId === "shape" && /^[1-4]$/.test(e.key)) {
            e.preventDefault();
            handleNBackInput(Number(e.key) - 1, false);
          }
        };
        root.addEventListener("keydown", onKey);
        return function () {
          root.removeEventListener("keydown", onKey);
        };
      },
      [view, modeId, nback, shiftBanner, handleNBackInput]
    );

    // 覆杯点选茶盏
    var handlePickCup = function (cupId) {
      if (!Rules || !cupsState || cupsState.phase !== "PICK") return;
      if (cupsState.pickedIds.indexOf(cupId) >= 0) return;

      var nextPicked = cupsState.pickedIds.concat([cupId]);
      var evalRes = Rules.evaluateCupsPick(cupsState.round, nextPicked);

      if (!evalRes.done) {
        playBrainSfx("ok", muted);
        setCupsState(function (prev) {
          return prev ? Object.assign({}, prev, { pickedIds: nextPicked }) : prev;
        });
        return;
      }

      var ok = evalRes.ok;
      var maxLv = Rules.getMaxLevel("cups");
      var nextConsec = ok ? cupsState.consecutiveWins + 1 : 0;
      var nextLv = cupsState.level;
      if (ok && nextConsec >= 2 && cupsState.level < maxLv) {
        nextLv = cupsState.level + 1;
        nextConsec = 0;
        playBrainSfx("up", muted);
        flashBubble("眼力惊人！升阶至「" + Rules.getTierConfig("cups", nextLv).label + "」");
      } else if (!ok && cupsState.level > 1) {
        nextLv = cupsState.level - 1;
        playBrainSfx("down", muted);
        flashBubble("被手法惑了眼，暂退一阶重整目力。");
      } else {
        playBrainSfx(ok ? "ok" : "wrong", muted);
      }

      var nextPeak = Math.max(cupsState.peakLevel, nextLv);
      var nextStreak = ok ? cupsState.streak + 1 : 0;

      // 掀杯展示结果
      setCupsState(function (prev) {
        if (!prev) return prev;
        return Object.assign({}, prev, {
          phase: "RESULT",
          pickedIds: nextPicked,
          lastOk: ok,
          level: nextLv,
          peakLevel: nextPeak,
          consecutiveWins: nextConsec,
          totalAnswered: prev.totalAnswered + 1,
          totalCorrect: prev.totalCorrect + (ok ? 1 : 0),
          streak: nextStreak,
          bestStreak: Math.max(prev.bestStreak, nextStreak),
          slotPos: prev.slotPos.map(function (p) {
            return { x: p.x, y: -34 };
          })
        });
      });

      setTimeout(function () {
        if (settledRef.current) return;
        var nextRound = Rules.createCupsRound(nextLv);
        runCupsRoundAnim(nextRound);
      }, 1150);
    };

    if (!Rules) {
      return React.createElement("div", { style: { padding: 24, color: "#5C4738" } }, "太学策训规则引擎未就绪");
    }

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 10px",
      borderRadius: 999,
      background: "#FFFDF7",
      border: "1px solid #DDD0B8",
      color: "#4B3A2C",
      fontSize: "0.74rem",
      fontWeight: 700,
      cursor: "pointer"
    };

    var darkPillStyle = Object.assign({}, pillStyle, {
      background: "#1E3A36",
      borderColor: "#1E3A36",
      color: "#FAF6EC"
    });

    var formatClock = function (sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return m + ":" + (s < 10 ? "0" + s : s);
    };

    var activeModeMeta = Rules.MODES.find(function (m) {
      return m.id === modeId;
    }) || Rules.MODES[0];

    var liveAcc = 0;
    var liveLevelLabel = "1步前";
    if (modeId === "cups" && cupsState) {
      liveAcc = cupsState.totalAnswered > 0 ? Math.round((cupsState.totalCorrect / cupsState.totalAnswered) * 100) : 100;
      liveLevelLabel = Rules.getTierConfig("cups", cupsState.level).label;
    } else if (nback) {
      liveAcc = nback.totalAnswered > 0 ? Math.round((nback.totalCorrect / nback.totalAnswered) * 100) : 100;
      liveLevelLabel = nback.tier.label;
    }

    var series14 = useMemo(
      function () {
        return Rules.getLast14DaysSeries(archive);
      },
      [Rules, archive]
    );

    return React.createElement(
      "div",
      {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 280,
          background: "#FAF6EC",
          color: "#2C241B",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          userSelect: "none",
          touchAction: "manipulation",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
        }
      },

      // ==================== 1. 顶部单列防遮挡 HUD ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "max(10px, env(safe-area-inset-top)) 12px 8px",
            background: "#F4EDE0",
            borderBottom: "1px solid #E2D5BE",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flexShrink: 0
          }
        },
        // Row 1
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  if (view === "playing") {
                    clearAllTimers();
                    setView("lobby");
                  } else {
                    clearAllTimers();
                    onBack && onBack();
                  }
                },
                style: Object.assign({}, pillStyle, { padding: "5px 8px" })
              },
              React.createElement(BIcon, { name: "back", size: 15, color: "#4B3A2C" }),
              React.createElement("span", null, view === "playing" ? "退出" : "返回")
            ),
            React.createElement(
              "span",
              { style: { fontSize: "0.96rem", fontWeight: 800, color: "#1E3A36" } },
              view === "playing" ? activeModeMeta.name : "太学策训"
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            view === "playing" &&
              React.createElement(
                "span",
                {
                  style: Object.assign({}, darkPillStyle, {
                    cursor: "default",
                    background: "#B84C2C",
                    borderColor: "#B84C2C",
                    padding: "4px 9px"
                  })
                },
                liveLevelLabel
              ),
            view === "playing" &&
              React.createElement(
                "span",
                {
                  style: Object.assign({}, darkPillStyle, {
                    cursor: "default",
                    background: timeLeft <= 15 ? "#C64B38" : "#1E3A36",
                    borderColor: timeLeft <= 15 ? "#C64B38" : "#1E3A36",
                    padding: "4px 9px"
                  })
                },
                React.createElement(BIcon, { name: "clock", size: 12, color: "#FAF6EC" }),
                formatClock(timeLeft)
              ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setMuted(function (m) {
                    return !m;
                  });
                },
                style: Object.assign({}, pillStyle, { padding: "5px 7px" })
              },
              React.createElement(BIcon, { name: muted ? "soundOff" : "soundOn", size: 14, color: "#4B3A2C" })
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowRules(true);
                },
                style: Object.assign({}, pillStyle, { padding: "4px 9px", color: "#9E6A1C" })
              },
              "规则"
            )
          )
        ),

        // Row 2：督学名士 + 纯净开关 + 实时正确率
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharModal(true);
                },
                style: Object.assign({}, pillStyle, { padding: "3px 9px 3px 4px", maxWidth: 138, overflow: "hidden" })
              },
              React.createElement(CharAvatar, { charObj: selectedChar, xiuyiMap: xiuyiMap, size: 20 }),
              React.createElement(
                "span",
                { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                selectedChar ? selectedChar.name + " · 督学" : "选督学名士"
              )
            ),
            React.createElement(
              "button",
              {
                onClick: togglePureMode,
                style: Object.assign({}, pureMode ? darkPillStyle : pillStyle, { fontSize: "0.7rem", padding: "3px 8px" })
              },
              pureMode ? "纯净·开" : "纯净"
            )
          ),
          view === "playing"
            ? React.createElement(
                "div",
                { style: { fontSize: "0.74rem", fontWeight: 700, color: "#6E5A42" } },
                "正确率 " + liveAcc + "%"
              )
            : React.createElement(
                "div",
                { style: { fontSize: "0.74rem", fontWeight: 700, color: "#6E5A42" } },
                "累计特训 " + ((archive && archive.totalSessions) || 0) + " 次"
              )
        )
      ),

      // ==================== 2. 主舞台内容区 ====================
      // --- 2A. 大厅视图 ---
      view === "lobby" &&
        React.createElement(
          "div",
          { style: { flex: 1, overflowY: "auto", padding: "12px 12px 24px", display: "flex", flexDirection: "column", gap: 12 } },

          // 时长档位选择卡
          React.createElement(
            "div",
            { style: { background: "#FFFDF7", borderRadius: 14, border: "1px solid #E4D7C0", padding: "11px 12px" } },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 } },
              React.createElement("span", { style: { fontSize: "0.82rem", fontWeight: 800, color: "#1E3A36" } }, "选择特训时长"),
              React.createElement("span", { style: { fontSize: "0.7rem", color: "#8C7A62" } }, "3DS 魔鬼动态升降级")
            ),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7 } },
              Rules.DURATIONS.map(function (d) {
                var on = durationSec === d.seconds;
                return React.createElement(
                  "button",
                  {
                    key: d.id,
                    onClick: function () {
                      setDurationSec(d.seconds);
                    },
                    style: {
                      padding: "8px 4px",
                      borderRadius: 10,
                      border: "1.5px solid " + (on ? "#1E3A36" : "#E0D3BC"),
                      background: on ? "#1E3A36" : "#FAF6EC",
                      color: on ? "#FAF6EC" : "#4B3A2C",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  d.label
                );
              })
            )
          ),

          // 4 大核心项目卡片
          React.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: 9 } },
            Rules.MODES.map(function (m) {
              var bestLv = (archive && archive.bestByMode && archive.bestByMode[m.id]) || 1;
              var bestLabel = Rules.getTierConfig(m.id, bestLv).label;
              var cnt = (archive && archive.sessionsByMode && archive.sessionsByMode[m.id]) || 0;
              return React.createElement(
                "div",
                {
                  key: m.id,
                  onClick: function () {
                    startTraining(m.id, durationSec);
                  },
                  style: {
                    background: "#FFFDF7",
                    borderRadius: 14,
                    border: "1.5px solid " + m.border,
                    padding: "12px 13px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    cursor: "pointer",
                    boxShadow: "0 3px 10px rgba(72, 54, 34, 0.05)"
                  }
                },
                React.createElement(
                  "div",
                  {
                    style: {
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: m.bg,
                      border: "1px solid " + m.border,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0
                    }
                  },
                  React.createElement(BIcon, { name: m.id, size: 22, color: m.accent })
                ),
                React.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: 6, marginBottom: 3 } },
                    React.createElement("span", { style: { fontSize: "0.94rem", fontWeight: 800, color: "#2C241B" } }, m.name),
                    React.createElement(
                      "span",
                      { style: { fontSize: "0.68rem", padding: "1px 6px", borderRadius: 999, background: m.bg, color: m.accent, fontWeight: 700 } },
                      m.sub
                    )
                  ),
                  React.createElement("div", { style: { fontSize: "0.73rem", color: "#72614D", lineHeight: 1.4 } }, m.desc),
                  React.createElement(
                    "div",
                    { style: { fontSize: "0.69rem", color: "#9A866B", marginTop: 4 } },
                    "历史最高：" + bestLabel + " · 已练 " + cnt + " 次"
                  )
                ),
                React.createElement(
                  "div",
                  {
                    style: {
                      padding: "6px 11px",
                      borderRadius: 999,
                      background: m.accent,
                      color: "#FFF",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      flexShrink: 0
                    }
                  },
                  "开练"
                )
              );
            })
          ),

          // 14 日脑力成长曲线
          React.createElement(
            "div",
            { style: { background: "#FFFDF7", borderRadius: 14, border: "1px solid #E4D7C0", padding: "11px 12px" } },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 } },
              React.createElement("span", { style: { fontSize: "0.82rem", fontWeight: 800, color: "#1E3A36" } }, "近 14 日太学脑力曲线"),
              React.createElement(
                "span",
                { style: { fontSize: "0.7rem", color: "#8C7A62" } },
                "最高连击 " + ((archive && archive.bestStreak) || 0)
              )
            ),
            React.createElement(GrowthChartSVG, { series: series14 })
          )
        ),

      // --- 2B. 训练进行中视图 ---
      view === "playing" &&
        React.createElement(
          "div",
          { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "8px 12px 12px", position: "relative" } },

          // 名士非阻塞短评气泡
          !pureMode &&
            bubble &&
            React.createElement(
              "div",
              {
                style: {
                  background: "#FFFDF7",
                  border: "1px solid #DFCCA6",
                  borderRadius: 10,
                  padding: "6px 10px",
                  fontSize: "0.75rem",
                  color: "#5A452C",
                  marginBottom: 8,
                  textAlign: "center",
                  flexShrink: 0
                }
              },
              ((selectedChar && selectedChar.name) || "督学") + "：" + bubble
            ),

          // 升降级过渡横幅
          shiftBanner &&
            React.createElement(
              "div",
              {
                style: {
                  position: "absolute",
                  inset: 0,
                  zIndex: 25,
                  background: "rgba(30, 58, 54, 0.86)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#FAF6EC",
                  gap: 8
                }
              },
              React.createElement(
                "div",
                { style: { fontSize: "0.86rem", color: shiftBanner.dir === "up" ? "#FFD670" : "#F5B7A9", fontWeight: 700 } },
                shiftBanner.dir === "up" ? "破境升阶" : "降阶巩固"
              ),
              React.createElement("div", { style: { fontSize: "1.65rem", fontWeight: 900 } }, shiftBanner.label),
              React.createElement("div", { style: { fontSize: "0.76rem", opacity: 0.85 } }, "队列已重置，请重新默记新步数")
            ),

          // ====== N-Back 类舞台（算筹 / 符印 / 方阵）======
          modeId !== "cups" &&
            nback &&
            React.createElement(
              "div",
              { style: { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10, minHeight: 0 } },

              // 单题倒计时条 + 热身/作答提示
              React.createElement(
                "div",
                null,
                React.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", fontSize: "0.74rem", fontWeight: 700, marginBottom: 4 } },
                  React.createElement(
                    "span",
                    { style: { color: nback.isWarmup ? "#9E6A1C" : "#1F7A68" } },
                    nback.isWarmup
                      ? "默记热身（第 " + nback.warmupIndex + "/" + nback.tier.n + " 题）"
                      : "请作答【" + nback.tier.n + " 步前】的答案"
                  ),
                  React.createElement(
                    "span",
                    { style: { color: "#8C7A62" } },
                    "小考 " + nback.blockAnswered + "/" + Rules.BLOCK_EVAL_SIZE + " · 连击 " + nback.streak
                  )
                ),
                React.createElement(
                  "div",
                  { style: { height: 6, borderRadius: 999, background: "#E7DCC6", overflow: "hidden" } },
                  React.createElement("div", {
                    style: {
                      width: Math.round(stepProgress * 100) + "%",
                      height: "100%",
                      background: nback.isWarmup ? "#C88A26" : stepProgress < 0.3 ? "#C64B38" : "#1F7A68",
                      transition: "width 0.05s linear"
                    }
                  })
                )
              ),

              // 中央题面展示区
              React.createElement(
                "div",
                {
                  style: {
                    flex: 1,
                    background: "#FFFDF7",
                    borderRadius: 16,
                    border:
                      "2px solid " +
                      (nback.lastFeedback
                        ? nback.lastFeedback.ok
                          ? "#2F8A5B"
                          : "#C64B38"
                        : "#E2D5BE"),
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 14,
                    position: "relative",
                    minHeight: 140
                  }
                },
                nback.lastFeedback &&
                  React.createElement(
                    "div",
                    {
                      style: {
                        position: "absolute",
                        top: 8,
                        right: 10,
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        color: nback.lastFeedback.ok ? "#2F8A5B" : "#C64B38"
                      }
                    },
                    nback.lastFeedback.ok
                      ? "上题正确"
                      : nback.lastFeedback.timeout
                        ? "上题超时"
                        : "上题误答"
                  ),

                // 算筹题面
                modeId === "calc" &&
                  React.createElement(
                    React.Fragment,
                    null,
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.76rem", color: "#8C7A62", marginBottom: 6, fontWeight: 700 } },
                      nback.isWarmup ? "记住此题答案" : "同时记住新题："
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "2.65rem", fontWeight: 900, color: "#1E3A36", letterSpacing: "0.04em" } },
                      nback.currentItem.expr + " = ?"
                    )
                  ),

                // 符印题面
                modeId === "shape" &&
                  (function () {
                    var sh = Rules.SHAPES[nback.currentItem.shapeId] || Rules.SHAPES[0];
                    return React.createElement(
                      React.Fragment,
                      null,
                      React.createElement(
                        "div",
                        {
                          style: {
                            width: 96,
                            height: 96,
                            borderRadius: 20,
                            background: sh.bg,
                            border: "2px solid " + sh.border,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center"
                          }
                        },
                        React.createElement(ShapeEmblem, { shapeId: sh.id, size: 64, color: sh.color })
                      ),
                      React.createElement(
                        "div",
                        { style: { fontSize: "0.94rem", fontWeight: 800, color: sh.color, marginTop: 8 } },
                        sh.name + "印"
                      )
                    );
                  })(),

                // 方阵题面（展示兼作答：上方亮格 + 底部同步点击，或者一体阵盘）
                modeId === "blocks" &&
                  (function () {
                    var gs = nback.currentItem.gridSize || 3;
                    var totalCells = gs * gs;
                    var litIdx = nback.currentItem.cellIdx;
                    var arr = [];
                    for (var ci = 0; ci < totalCells; ci++) arr.push(ci);
                    return React.createElement(
                      "div",
                      { style: { width: "100%", maxWidth: 260 } },
                      React.createElement(
                        "div",
                        { style: { textAlign: "center", fontSize: "0.74rem", color: "#6E5A42", marginBottom: 8, fontWeight: 700 } },
                        nback.isWarmup
                          ? "记住亮起方格的方位"
                          : "亮格为新方位，请直接点选【" + nback.tier.n + " 步前】的方格"
                      ),
                      React.createElement(
                        "div",
                        {
                          style: {
                            display: "grid",
                            gridTemplateColumns: "repeat(" + gs + ", 1fr)",
                            gap: 8,
                            aspectRatio: "1 / 1"
                          }
                        },
                        arr.map(function (idx) {
                          var isLit = idx === litIdx;
                          return React.createElement(
                            "button",
                            {
                              key: idx,
                              disabled: nback.isWarmup,
                              onPointerDown: function (e) {
                                e.preventDefault();
                                if (!nback.isWarmup) handleNBackInput(idx, false);
                              },
                              style: {
                                borderRadius: 12,
                                border: "2px solid " + (isLit ? "#2B5B84" : "#DDD0B8"),
                                background: isLit ? "#2B5B84" : "#FAF6EC",
                                boxShadow: isLit ? "0 0 14px rgba(43, 91, 132, 0.42)" : "none",
                                cursor: nback.isWarmup ? "default" : "pointer",
                                transition: "all 0.12s ease"
                              }
                            }
                          );
                        })
                      )
                    );
                  })()
              ),

              // 底部操作键区（算筹 0-9 九宫格 / 符印 4 键）
              modeId === "calc" &&
                React.createElement(
                  "div",
                  {
                    style: {
                      display: "grid",
                      gridTemplateColumns: "repeat(5, 1fr)",
                      gap: 7,
                      opacity: nback.isWarmup ? 0.45 : 1
                    }
                  },
                  [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(function (num) {
                    return React.createElement(
                      "button",
                      {
                        key: num,
                        disabled: nback.isWarmup,
                        onPointerDown: function (e) {
                          e.preventDefault();
                          if (!nback.isWarmup) handleNBackInput(num, false);
                        },
                        style: {
                          height: 50,
                          borderRadius: 12,
                          background: "#FFFDF7",
                          border: "1.5px solid #D9C9AE",
                          boxShadow: "0 2px 5px rgba(72, 54, 34, 0.08)",
                          fontSize: "1.28rem",
                          fontWeight: 800,
                          color: "#1E3A36",
                          cursor: nback.isWarmup ? "default" : "pointer"
                        }
                      },
                      String(num)
                    );
                  })
                ),

              modeId === "shape" &&
                React.createElement(
                  "div",
                  {
                    style: {
                      display: "grid",
                      gridTemplateColumns: "repeat(4, 1fr)",
                      gap: 8,
                      opacity: nback.isWarmup ? 0.45 : 1
                    }
                  },
                  Rules.SHAPES.map(function (sh) {
                    return React.createElement(
                      "button",
                      {
                        key: sh.id,
                        disabled: nback.isWarmup,
                        onPointerDown: function (e) {
                          e.preventDefault();
                          if (!nback.isWarmup) handleNBackInput(sh.id, false);
                        },
                        style: {
                          padding: "10px 4px",
                          borderRadius: 13,
                          background: sh.bg,
                          border: "1.5px solid " + sh.border,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 4,
                          cursor: nback.isWarmup ? "default" : "pointer"
                        }
                      },
                      React.createElement(ShapeEmblem, { shapeId: sh.id, size: 34, color: sh.color }),
                      React.createElement("span", { style: { fontSize: "0.74rem", fontWeight: 800, color: sh.color } }, sh.name)
                    );
                  })
                )
            ),

          // ====== 覆杯专属舞台 ======
          modeId === "cups" &&
            cupsState &&
            (function () {
              var round = cupsState.round;
              var cupCount = round.tier.cupCount;
              var showBalls = cupsState.phase === "REVEAL" || cupsState.phase === "RESULT";
              var statusTip =
                cupsState.phase === "REVEAL"
                  ? "记住藏珠茶盏的方位" + (round.tier.ordered ? "（需按珠号 1→" + round.tier.ballCount + " 顺序指认）" : "")
                  : cupsState.phase === "SHUFFLE"
                    ? "茶盏高速换位中，紧盯勿失..."
                    : cupsState.phase === "PICK"
                      ? round.tier.ordered
                        ? "请点击藏有【" + (cupsState.pickedIds.length + 1) + " 号珠】的茶盏"
                        : "请点出藏珠茶盏（已选 " + cupsState.pickedIds.length + "/" + round.tier.ballCount + "）"
                      : cupsState.lastOk
                        ? "火眼金睛，指认无误！"
                        : "失之毫厘，下轮再辨！";

              return React.createElement(
                "div",
                {
                  style: {
                    flex: 1,
                    background: "#FFFDF7",
                    borderRadius: 16,
                    border: "1.5px solid #E2D5BE",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "18px 10px 24px"
                  }
                },
                React.createElement(
                  "div",
                  {
                    style: {
                      fontSize: "0.86rem",
                      fontWeight: 800,
                      color:
                        cupsState.phase === "RESULT"
                          ? cupsState.lastOk
                            ? "#2F8A5B"
                            : "#C64B38"
                          : "#1E3A36",
                      textAlign: "center"
                    }
                  },
                  statusTip
                ),
                // 茶盏换位桌面
                React.createElement(
                  "div",
                  {
                    style: {
                      position: "relative",
                      width: "100%",
                      maxWidth: 340,
                      height: 170,
                      borderBottom: "3px solid #D8C5A6"
                    }
                  },
                  round.cups.map(function (cup, idx) {
                    var pos = (cupsState.slotPos && cupsState.slotPos[idx]) || { x: cup.startSlot, y: 0 };
                    var leftPct = ((pos.x + 0.5) / cupCount) * 100;
                    var isPicked = cupsState.pickedIds.indexOf(cup.cupId) >= 0;
                    var liftY = isPicked && cupsState.phase === "PICK" ? -28 : pos.y;

                    return React.createElement(
                      "div",
                      {
                        key: cup.cupId,
                        onPointerDown: function (e) {
                          e.preventDefault();
                          handlePickCup(cup.cupId);
                        },
                        style: {
                          position: "absolute",
                          left: leftPct + "%",
                          bottom: 12,
                          width: Math.min(62, Math.floor(280 / cupCount)),
                          transform: "translateX(-50%)",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          cursor: cupsState.phase === "PICK" ? "pointer" : "default"
                        }
                      },
                      // 珠子（位于桌面底部，掀杯时露出）
                      (showBalls || isPicked) &&
                        cup.ballNum > 0 &&
                        React.createElement(
                          "div",
                          {
                            style: {
                              position: "absolute",
                              bottom: 2,
                              width: 24,
                              height: 24,
                              borderRadius: "50%",
                              background: cup.ballNum === 1 ? "#C64B38" : cup.ballNum === 2 ? "#1F7A68" : "#B88324",
                              color: "#FFF",
                              fontSize: "0.74rem",
                              fontWeight: 900,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              boxShadow: "0 2px 6px rgba(0,0,0,0.22)"
                            }
                          },
                          round.tier.ordered ? String(cup.ballNum) : ""
                        ),
                      // 青瓷茶盏 SVG
                      React.createElement(
                        "svg",
                        {
                          width: 54,
                          height: 52,
                          viewBox: "0 0 54 52",
                          style: {
                            transform: "translateY(" + liftY + "px)",
                            transition: cupsState.phase === "SHUFFLE" ? "none" : "transform 0.25s ease",
                            filter: isPicked ? "drop-shadow(0 0 6px rgba(31,122,104,0.6))" : "drop-shadow(0 4px 5px rgba(60,42,24,0.18))"
                          }
                        },
                        React.createElement("path", {
                          d: "M12 10 L42 10 L49 46 L5 46 Z",
                          fill: isPicked ? "#2B7A68" : "#5B7872",
                          stroke: "#2C3E3A",
                          strokeWidth: 2
                        }),
                        React.createElement("line", { x1: "14", y1: "18", x2: "40", y2: "18", stroke: "#CBE0DA", strokeWidth: 2, strokeLinecap: "round" }),
                        React.createElement("rect", { x: "18", y: "5", width: "18", height: "5", rx: "2", fill: "#3F5954" })
                      )
                    );
                  })
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.74rem", color: "#8C7A62" } },
                  "已答 " + cupsState.totalAnswered + " 轮 · 连胜 " + cupsState.streak + "（连胜 2 轮自动升阶）"
                )
              );
            })()
        ),

      // --- 2C. 结算考评视图 ---
      view === "result" &&
        summary &&
        React.createElement(
          "div",
          { style: { flex: 1, overflowY: "auto", padding: "16px 14px 28px", display: "flex", flexDirection: "column", gap: 12 } },
          React.createElement(
            "div",
            {
              style: {
                background: "#FFFDF7",
                borderRadius: 16,
                border: "1.5px solid #DECBB0",
                padding: "18px 16px",
                textAlign: "center"
              }
            },
            React.createElement("div", { style: { fontSize: "0.76rem", color: "#8C7A62", marginBottom: 4 } }, summary.modeName + " · 策训结业"),
            React.createElement("div", { style: { fontSize: "1.6rem", fontWeight: 900, color: "#1E3A36" } }, summary.rankTitle),
            React.createElement("div", { style: { fontSize: "0.86rem", fontWeight: 700, color: "#B84C2C", marginTop: 4 } }, "最高段位：" + summary.peakLabel),

            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 14 } },
              [
                { label: "完成题数", val: summary.totalAnswered },
                { label: "正确率", val: summary.accuracyPct + "%" },
                { label: "最高连击", val: summary.bestStreak }
              ].map(function (st, idx) {
                return React.createElement(
                  "div",
                  { key: idx, style: { background: "#FAF6EC", borderRadius: 10, padding: "8px 4px", border: "1px solid #EAE0CE" } },
                  React.createElement("div", { style: { fontSize: "1.12rem", fontWeight: 800, color: "#1E3A36" } }, st.val),
                  React.createElement("div", { style: { fontSize: "0.68rem", color: "#8C7A62", marginTop: 2 } }, st.label)
                );
              })
            ),

            summary.coins > 0 &&
              React.createElement(
                "div",
                {
                  style: {
                    marginTop: 12,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "5px 12px",
                    borderRadius: 999,
                    background: "#FDF3E2",
                    border: "1px solid #E5C88B",
                    color: "#9E6A1C",
                    fontSize: "0.78rem",
                    fontWeight: 700
                  }
                },
                React.createElement(BIcon, { name: "coin", size: 14, color: "#9E6A1C" }),
                "太学赏金 +" + summary.coins + " 铢已入金库与收支明细"
              )
          ),

          // 名士考评区（非纯净模式）
          !pureMode &&
            React.createElement(
              "div",
              { style: { background: "#FFFDF7", borderRadius: 14, border: "1px solid #E4D7C0", padding: "12px 14px" } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 } },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: 7 } },
                  React.createElement(CharAvatar, { charObj: selectedChar, xiuyiMap: xiuyiMap, size: 24 }),
                  React.createElement("strong", { style: { fontSize: "0.84rem", color: "#4B3A2C" } }, ((selectedChar && selectedChar.name) || "督学名士") + " · 策训考评")
                ),
                React.createElement(
                  "button",
                  {
                    disabled: aiBusy,
                    onClick: function () {
                      requestAiReview(summary);
                    },
                    style: Object.assign({}, pillStyle, { background: "#FDF6E3", borderColor: "#E3C784", color: "#8F6115" })
                  },
                  React.createElement(BIcon, { name: "spark", size: 12, color: "#8F6115" }),
                  aiBusy ? "批阅中..." : aiReview ? "重新批阅" : "请名士批阅"
                )
              ),
              React.createElement(
                "div",
                { style: { fontSize: "0.82rem", color: "#52412E", lineHeight: 1.6 } },
                aiReview || "点击右上角「请名士批阅」，听听" + ((selectedChar && selectedChar.name) || "督学") + "对你本次脑力表现的评价。"
              )
            ),

          React.createElement(
            "div",
            { style: { display: "flex", gap: 10 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setView("lobby");
                },
                style: {
                  flex: 1,
                  padding: "11px",
                  borderRadius: 999,
                  background: "#FFFDF7",
                  border: "1.5px solid #D8C7AB",
                  color: "#4B3A2C",
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  cursor: "pointer"
                }
              },
              "返回太学大厅"
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  startTraining(summary.modeId, summary.durationSec);
                },
                style: {
                  flex: 1.3,
                  padding: "11px",
                  borderRadius: 999,
                  background: "#1E3A36",
                  border: "none",
                  color: "#FAF6EC",
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  cursor: "pointer"
                }
              },
              "再来一轮"
            )
          )
        ),

      // ==================== 3. 规则典籍弹窗 ====================
      showRules &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowRules(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 60,
              background: "rgba(30, 24, 18, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16
            }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: {
                width: "100%",
                maxWidth: 360,
                maxHeight: "80%",
                background: "#FAF6EC",
                borderRadius: 16,
                border: "1.5px solid #DCCBB0",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #E4D7C0", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#1E3A36", fontSize: "0.92rem" } }, "太学策训 · 魔鬼锻炼法"),
              React.createElement(
                "button",
                { onClick: function () { setShowRules(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) },
                React.createElement(BIcon, { name: "close", size: 14, color: "#4B3A2C" })
              )
            ),
            React.createElement(
              "div",
              { style: { padding: "12px 14px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 9, fontSize: "0.78rem", color: "#4B3A2C", lineHeight: 1.55 } },
              React.createElement("div", null, "1. 核心原理（N-Back 工作记忆）：一边看眼前的新题并记住它，一边回答「N 步之前」那道题的答案。例如「2步前」时，第 1、2 题只记不答，从第 3 题开始答第 1 题，第 4 题答第 2 题。"),
              React.createElement("div", null, "2. 动态魔鬼升降级：每 8 题小考一次，正确率 ≥ 85% 自动升阶（1步前 → 2步前 → 3步前 → 极速 → 5步前鬼谷）；正确率 ≤ 50% 自动降阶巩固，升降级时队列会清零重新热身。"),
              React.createElement("div", null, "3. 魔鬼覆杯：记住掀杯时彩珠位置，高速换位后点出全部藏珠杯；Lv.4 起需按珠号 1 → 2 → 3 顺序指认。"),
              React.createElement("div", null, "4. 每日坚持 3~5 分钟即可显著锻炼专注力与瞬时记忆，结业赏金自动入账「隐私与安全 - 我的金库」。")
            )
          )
        ),

      // ==================== 4. 督学名士选择抽屉 ====================
      showCharModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowCharModal(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 60,
              background: "rgba(30, 24, 18, 0.5)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center"
            }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: {
                width: "100%",
                maxHeight: "65%",
                background: "#FAF6EC",
                borderRadius: "16px 16px 0 0",
                borderTop: "1.5px solid #DCCBB0",
                display: "flex",
                flexDirection: "column"
              }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #E4D7C0", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#1E3A36", fontSize: "0.9rem" } }, "选择太学督学名士"),
              React.createElement(
                "button",
                { onClick: function () { setShowCharModal(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) },
                React.createElement(BIcon, { name: "close", size: 14, color: "#4B3A2C" })
              )
            ),
            React.createElement(
              "div",
              { style: { padding: 12, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 } },
              chars.map(function (c) {
                var active = selectedChar && String(selectedChar.id) === String(c.id);
                return React.createElement(
                  "button",
                  {
                    key: c.id,
                    onClick: function () {
                      setSelectedChar(c);
                      try {
                        localStorage.setItem(CHAR_STORAGE_KEY, String(c.id));
                      } catch (_) {}
                      setShowCharModal(false);
                    },
                    style: {
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 12,
                      background: active ? "#EAF3F0" : "#FFFDF7",
                      border: "1.5px solid " + (active ? "#1F7A68" : "#E4D7C0"),
                      cursor: "pointer",
                      textAlign: "left"
                    }
                  },
                  React.createElement(CharAvatar, { charObj: c, xiuyiMap: xiuyiMap, size: 28 }),
                  React.createElement(
                    "span",
                    { style: { fontSize: "0.82rem", fontWeight: 700, color: "#2C241B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                    c.name
                  )
                );
              })
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    TaixueBrainPage: TaixueBrainPage
  };
});
