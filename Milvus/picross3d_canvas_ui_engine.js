/**
 * Milvus/picross3d_canvas_ui_engine.js
 * 「修武扬文 · 立体巧雕」（3DS《立体绘图方块 2》双色机制）纯 Canvas 2D 轻 3D 渲染与交互引擎
 * 依赖：window.Picross3DPuzzlesEngine (Milvus/picross3d_puzzles_engine.js)
 * - 零外部 3D 库依赖：高 DPI Canvas 2D 透视投影 + 画家算法 + 背面剔除 + 凸四边形精准拾取
 * - 单指拖拽 360° 自由旋转（>8px 位移锁旋转防误敲）+ X/Y/Z 三轴切面剥离滑块
 * - 铁凿 / 青笔 / 朱笔三工具 + 5心护骨容错 + 智能提示高亮 + 通关自动焕彩旋转 + 珍玩陈列柜
 * - 严格遵循 han-minigame-mobile-hud / han-avatar-delivery / 规范金库结算 / 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Picross3DCanvasUIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var CHAR_STORAGE_KEY = "milvus_picross3d_char_id";
  var PURE_STORAGE_KEY = "milvus_picross3d_pure_v1";

  // =========================================================================
  // 1. han-avatar-delivery：单人名士过滤 + 双类型键头像 + 绣衣楼兜底
  // =========================================================================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    if (c.isGroup || c.type === "group" || Array.isArray(c.members)) return false;
    if (c.id === "user" || c.id === "me") return false;
    return String(c.name || "").trim().length > 0;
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
    var size = props.size || 22;
    var name = (props.charObj && props.charObj.name) || "匠";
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
          background: "#5C4738",
          color: "#FAF6EC",
          fontSize: Math.max(10, Math.round(size * 0.46)),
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
  // 2. WebAudio 敲木 / 上漆 / 误凿 / 雕品落成音效
  // =========================================================================
  var _audioCtx = null;
  function playCarveSfx(type, muted) {
    if (muted) return;
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      if (!_audioCtx) _audioCtx = new AC();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      var ctx = _audioCtx;
      var now = ctx.currentTime;

      var tone = function (freq, endFreq, off, dur, wave, vol) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = wave || "triangle";
        o.frequency.setValueAtTime(freq, now + off);
        if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, now + off + dur);
        g.gain.setValueAtTime(vol || 0.1, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + off);
        o.stop(now + off + dur + 0.01);
      };

      if (type === "chisel") {
        tone(340, 110, 0, 0.09, "triangle", 0.12);
      } else if (type === "paint") {
        tone(560, 740, 0, 0.08, "sine", 0.09);
      } else if (type === "error") {
        tone(210, 120, 0, 0.16, "sawtooth", 0.09);
      } else if (type === "win") {
        tone(523, null, 0, 0.11, "sine", 0.1);
        tone(659, null, 0.09, 0.11, "sine", 0.1);
        tone(784, null, 0.18, 0.12, "sine", 0.1);
        tone(1046, null, 0.27, 0.26, "sine", 0.11);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 3. 极简手绘矢量 SVG 图标集（0 Emoji）
  // =========================================================================
  function P3Icon(props) {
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
      case "heart":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", {
            d: "M12 20.5s-7-4.5-9-8.8C1.5 8.5 3.8 5 7.2 5c2 0 3.6 1 4.8 2.6C13.2 6 14.8 5 16.8 5 20.2 5 22.5 8.5 21 11.7c-2 4.3-9 8.8-9 8.8z",
            fill: props.filled ? color : "none"
          })
        );
      case "chisel":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M14 4l6 6-9 9-6-6 9-9z" }),
          React.createElement("path", { d: "M5 19l-2 2 2-2z" }),
          React.createElement("line", { x1: "11", y1: "7", x2: "17", y2: "13" })
        );
      case "brush":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M18.5 3.5a2.1 2.1 0 0 1 2 2L11 15l-3 1 1-3 9.5-9.5z" }),
          React.createElement("path", { d: "M8 16c-2 0-3.5 1.2-4 3 1.8.5 4.2.5 5.5-1.2" })
        );
      case "bulb":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M9 18h6M10 22h4" }),
          React.createElement("path", { d: "M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" })
        );
      case "reset":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M3 12a9 9 0 1 0 3-6.7L3 8" }),
          React.createElement("polyline", { points: "3 3 3 8 8 8" })
        );
      case "star":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", {
            points: "12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2",
            fill: props.filled ? color : "none"
          })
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
      case "cube":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "12 2 21 7 21 17 12 22 3 17 3 7 12 2" }),
          React.createElement("polyline", { points: "3 7 12 12 21 7" }),
          React.createElement("line", { x1: "12", y1: "12", x2: "12", y2: "22" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // =========================================================================
  // 4. 规范金库结算（对齐 500 默认底金 + 3 参数 addTransactionRecord）
  // =========================================================================
  function settlePicrossCoins(coins, puzzleName, isFirst, stars) {
    if (!coins || coins <= 0) return;
    try {
      var rawCoins = localStorage.getItem("farm_coins");
      var curCoins = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
      localStorage.setItem("farm_coins", String(curCoins + coins));
      var sourceLabel = "立体巧雕 · 「" + puzzleName + "」" + (isFirst ? "首雕落成" : "重雕精进") + "（" + stars + "星）";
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
  // 5. 纯 Canvas 2D 轻 3D 渲染数学工具（投影 + 背面剔除 + 凸四边形拾取 + 双色徽章）
  // =========================================================================
  var FACE_DEFS = [
    // 6 个立方体面：法向量、4 个局部顶点、以及该面所展示的线索轴向
    { name: "+x", nx: 1, ny: 0, nz: 0, axis: "x", shade: 0.9, verts: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
    { name: "-x", nx: -1, ny: 0, nz: 0, axis: "x", shade: 0.78, verts: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { name: "+y", nx: 0, ny: 1, nz: 0, axis: "y", shade: 1.04, verts: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
    { name: "-y", nx: 0, ny: -1, nz: 0, axis: "y", shade: 0.68, verts: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]] },
    { name: "+z", nx: 0, ny: 0, nz: 1, axis: "z", shade: 0.96, verts: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { name: "-z", nx: 0, ny: 0, nz: -1, axis: "z", shade: 0.82, verts: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] }
  ];

  function rotatePoint(px, py, pz, yaw, pitch) {
    var cy = Math.cos(yaw);
    var sy = Math.sin(yaw);
    var cp = Math.cos(pitch);
    var sp = Math.sin(pitch);
    // 绕 Y 轴旋转（水平）
    var x1 = px * cy - pz * sy;
    var z1 = px * sy + pz * cy;
    // 绕 X 轴旋转（俯仰）
    var y2 = py * cp - z1 * sp;
    var z2 = py * sp + z1 * cp;
    return { x: x1, y: y2, z: z2 };
  }

  function shadeHex(hex, factor) {
    var h = hex.replace("#", "");
    var r = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(0, 2), 16) * factor)));
    var g = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(2, 4), 16) * factor)));
    var b = Math.min(255, Math.max(0, Math.round(parseInt(h.slice(4, 6), 16) * factor)));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  function pointInConvexQuad(px, py, pts) {
    var pos = 0;
    var neg = 0;
    for (var i = 0; i < 4; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % 4];
      var cross = (b.sx - a.sx) * (py - a.sy) - (b.sy - a.sy) * (px - a.sx);
      if (cross > 0) pos++;
      else if (cross < 0) neg++;
    }
    return pos === 0 || neg === 0;
  }

  function drawSingleBadge(ctx, cx, cy, size, num, style, colorHex, resolved) {
    ctx.save();
    ctx.globalAlpha = resolved ? 0.34 : 0.96;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 " + Math.max(9, Math.round(size * 0.72)) + "px -apple-system, sans-serif";

    if (style === "circle") {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,253,247,0.9)";
      ctx.fill();
      ctx.lineWidth = Math.max(1.3, size * 0.11);
      ctx.strokeStyle = colorHex;
      ctx.stroke();
    } else if (style === "square") {
      var half = size * 0.54;
      ctx.fillStyle = "rgba(255,253,247,0.9)";
      ctx.fillRect(cx - half, cy - half, half * 2, half * 2);
      ctx.lineWidth = Math.max(1.3, size * 0.11);
      ctx.strokeStyle = colorHex;
      ctx.strokeRect(cx - half, cy - half, half * 2, half * 2);
    }

    ctx.fillStyle = colorHex;
    ctx.fillText(String(num), cx, cy + 0.5);
    ctx.restore();
  }

  function drawFaceClue(ctx, cx, cy, faceSize, clue, resolved) {
    if (!clue || faceSize < 15) return;
    if (clue.isZero) {
      drawSingleBadge(ctx, cx, cy, faceSize * 0.5, 0, "plain", "#7D7366", resolved);
      return;
    }
    var hasB = clue.blue && clue.blue.count > 0;
    var hasO = clue.orange && clue.orange.count > 0;

    if (hasB && hasO) {
      // 双色并排错位徽章：左上黛蓝 + 右下朱橙
      var off = faceSize * 0.21;
      var sz = faceSize * 0.42;
      drawSingleBadge(ctx, cx - off, cy - off * 0.75, sz, clue.blue.count, clue.blue.style, "#1E5C9E", resolved);
      drawSingleBadge(ctx, cx + off, cy + off * 0.75, sz, clue.orange.count, clue.orange.style, "#D45C24", resolved);
    } else if (hasB) {
      drawSingleBadge(ctx, cx, cy, faceSize * 0.54, clue.blue.count, clue.blue.style, "#1E5C9E", resolved);
    } else if (hasO) {
      drawSingleBadge(ctx, cx, cy, faceSize * 0.54, clue.orange.count, clue.orange.style, "#D45C24", resolved);
    }
  }

  // =========================================================================
  // 6. 主组件：Picross3DPage
  // =========================================================================
  function Picross3DPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var Engine = root.Picross3DPuzzlesEngine;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var _view = useState("lobby"); // lobby | play | gallery
    var view = _view[0];
    var setView = _view[1];

    var _archive = useState(function () {
      return Engine ? Engine.loadArchive() : { maxUnlocked: 1, cleared: {} };
    });
    var archive = _archive[0];
    var setArchive = _archive[1];

    var _puzzle = useState(function () {
      return Engine ? Engine.getPuzzleByLevel(1) : null;
    });
    var puzzle = _puzzle[0];
    var setPuzzle = _puzzle[1];

    var _pState = useState(null);
    var pState = _pState[0];
    var setPState = _pState[1];

    var _tool = useState("chisel"); // chisel | blue | orange
    var tool = _tool[0];
    var setTool = _tool[1];

    var _sliceAxis = useState("none"); // none | x | y | z
    var sliceAxis = _sliceAxis[0];
    var setSliceAxis = _sliceAxis[1];

    var _sliceMax = useState(5);
    var sliceMax = _sliceMax[0];
    var setSliceMax = _sliceMax[1];

    var _hintObj = useState(null);
    var hintObj = _hintObj[0];
    var setHintObj = _hintObj[1];

    var _statusMsg = useState("");
    var statusMsg = _statusMsg[0];
    var setStatusMsg = _statusMsg[1];

    var _earnedCoins = useState(0);
    var earnedCoins = _earnedCoins[0];
    var setEarnedCoins = _earnedCoins[1];

    var _winStars = useState(0);
    var winStars = _winStars[0];
    var setWinStars = _winStars[1];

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

    var _chars = useState([]);
    var chars = _chars[0];
    var setChars = _chars[1];

    var _selectedChar = useState(null);
    var selectedChar = _selectedChar[0];
    var setSelectedChar = _selectedChar[1];

    var _bubble = useState("");
    var bubble = _bubble[0];
    var setBubble = _bubble[1];

    var xiuyiMap = useMemo(loadXiuyiMap, []);
    var canvasRef = useRef(null);
    var camRef = useRef({ yaw: -0.68, pitch: 0.46, zoom: 1.0 });
    var dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });
    var hitFacesRef = useRef([]); // 按从远到近存储的可见面片，点击时逆序拾取
    var particlesRef = useRef([]);
    var settledWinRef = useRef(false);

    // 加载单人传讯名士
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

    var openPuzzle = useCallback(
      function (targetPuzzle, isGalleryPreview) {
        if (!Engine || !targetPuzzle) return;
        settledWinRef.current = false;
        setPuzzle(targetPuzzle);
        var st = Engine.createPuzzleState(targetPuzzle);
        if (isGalleryPreview) {
          // 珍玩陈列柜预览模式：直接置为完成态
          for (var x = 0; x < targetPuzzle.sx; x++) {
            for (var y = 0; y < targetPuzzle.sy; y++) {
              for (var z = 0; z < targetPuzzle.sz; z++) {
                var v = targetPuzzle.solution[x][y][z];
                st.grid[x][y][z] = v === 1 ? Engine.CELL_STATE.BLUE : v === 2 ? Engine.CELL_STATE.ORANGE : Engine.CELL_STATE.BROKEN;
              }
            }
          }
          st.status = "won";
          st.paintedSolid = targetPuzzle.solidCount;
          settledWinRef.current = true;
        }
        setPState(st);
        setTool("chisel");
        setSliceAxis("none");
        setSliceMax(Math.max(targetPuzzle.sx, targetPuzzle.sy, targetPuzzle.sz));
        setHintObj(null);
        setStatusMsg(isGalleryPreview ? "珍玩陈列赏玩中，单指拖动 360° 旋转" : targetPuzzle.desc);
        setEarnedCoins(0);
        setWinStars(0);
        camRef.current = { yaw: -0.68, pitch: 0.46, zoom: 1.0 };
        particlesRef.current = [];
        setView(isGalleryPreview ? "gallery" : "play");
        if (!pureMode && !isGalleryPreview) {
          setBubble("先找标着「0」的整空排落凿，再顺着双色数字推演。");
        }
      },
      [Engine, pureMode]
    );

    // 监听胜利落成并结算金库与陈列柜
    useEffect(
      function () {
        if (!Engine || !puzzle || !pState || view !== "play") return;
        if (pState.status === "won" && !settledWinRef.current) {
          settledWinRef.current = true;
          playCarveSfx("win", muted);
          var elapsed = Math.max(1, Math.round(((pState.finishedAt || Date.now()) - pState.startedAt) / 1000));
          var res = Engine.saveClearResult(archive, puzzle, pState.mistakes, elapsed);
          setArchive(res.archive);
          setWinStars(res.stars);
          setEarnedCoins(res.coins);
          settlePicrossCoins(res.coins, puzzle.name, res.isFirstClear, res.stars);
          setSliceAxis("none");
          setHintObj(null);
          if (!pureMode) {
            setBubble("巧夺天工！「" + puzzle.name + "」已收入珍玩陈列柜。");
          }
        }
      },
      [Engine, puzzle, pState, view, archive, muted, pureMode]
    );

    // =========================================================================
    // 60 FPS Canvas 2D 轻 3D 渲染循环
    // =========================================================================
    useEffect(
      function () {
        if ((view !== "play" && view !== "gallery") || !puzzle || !pState || !Engine) return;
        var rafId = null;

        var renderFrame = function (now) {
          var canvas = canvasRef.current;
          if (!canvas) {
            rafId = requestAnimationFrame(renderFrame);
            return;
          }
          var rect = canvas.getBoundingClientRect();
          var dpr = Math.min(2, root.devicePixelRatio || 1);
          var W = Math.max(200, Math.round(rect.width));
          var H = Math.max(200, Math.round(rect.height));
          if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
            canvas.width = W * dpr;
            canvas.height = H * dpr;
          }
          var ctx = canvas.getContext("2d");
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // 背景宣纸径向微光
          var bgGrad = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.72);
          bgGrad.addColorStop(0, "#FFFDF8");
          bgGrad.addColorStop(1, "#EDE3D0");
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, W, H);

          // 通关或陈列模式自动缓缓 360° 展示旋转
          if ((pState.status === "won" || view === "gallery") && !dragRef.current.active) {
            camRef.current.yaw += 0.008;
          }

          var yaw = camRef.current.yaw;
          var pitch = camRef.current.pitch;
          var maxDim = Math.max(puzzle.sx, puzzle.sy, puzzle.sz);
          var baseScale = (Math.min(W, H) * 0.62) / (maxDim + 1.15);
          var scale = baseScale * camRef.current.zoom;
          var camDist = maxDim * 2.9 + 5;

          var cxOff = (puzzle.sx - 1) / 2;
          var cyOff = (puzzle.sy - 1) / 2;
          var czOff = (puzzle.sz - 1) / 2;
          var isWonView = pState.status === "won" || view === "gallery";

          var facesToDraw = [];
          var grid = pState.grid;
          var CS = Engine.CELL_STATE;

          var isVisibleBySlice = function (x, y, z) {
            if (isWonView || sliceAxis === "none") return true;
            if (sliceAxis === "x") return x < sliceMax;
            if (sliceAxis === "y") return y < sliceMax;
            if (sliceAxis === "z") return z < sliceMax;
            return true;
          };

          var isOccupiedVisible = function (x, y, z) {
            if (x < 0 || x >= puzzle.sx || y < 0 || y >= puzzle.sy || z < 0 || z >= puzzle.sz) return false;
            if (!isVisibleBySlice(x, y, z)) return false;
            return grid[x][y][z] !== CS.BROKEN;
          };

          for (var x = 0; x < puzzle.sx; x++) {
            for (var y = 0; y < puzzle.sy; y++) {
              for (var z = 0; z < puzzle.sz; z++) {
                var cell = grid[x][y][z];
                if (cell === CS.BROKEN) continue;
                if (!isVisibleBySlice(x, y, z)) continue;

                var wx = x - cxOff;
                var wy = y - cyOff;
                var wz = z - czOff;
                var isHintCube = hintObj && hintObj.x === x && hintObj.y === y && hintObj.z === z;

                // 朱橙块通关后略微内缩形成精致圆润雕刻感
                var shrink = isWonView && cell === CS.ORANGE ? 0.92 : 0.985;

                for (var fi = 0; fi < FACE_DEFS.length; fi++) {
                  var f = FACE_DEFS[fi];
                  // 若邻接块也可见且未敲碎，隐藏内部共享面提升性能
                  if (isOccupiedVisible(x + f.nx, y + f.ny, z + f.nz)) continue;

                  // 背面剔除
                  var rotN = rotatePoint(f.nx, f.ny, f.nz, yaw, pitch);
                  if (rotN.z <= 0.02) continue;

                  var projVerts = [];
                  var depthSum = 0;
                  for (var vi = 0; vi < 4; vi++) {
                    var lv = f.verts[vi];
                    var rp = rotatePoint(wx + lv[0] * shrink, wy + lv[1] * shrink, wz + lv[2] * shrink, yaw, pitch);
                    var persp = camDist / (camDist - rp.z);
                    projVerts.push({
                      sx: W / 2 + rp.x * scale * persp,
                      sy: H / 2 - rp.y * scale * persp
                    });
                    depthSum += rp.z;
                  }

                  var centerX = (projVerts[0].sx + projVerts[1].sx + projVerts[2].sx + projVerts[3].sx) / 4;
                  var centerY = (projVerts[0].sy + projVerts[1].sy + projVerts[2].sy + projVerts[3].sy) / 4;
                  var edgeLen = Math.hypot(projVerts[1].sx - projVerts[0].sx, projVerts[1].sy - projVerts[0].sy);

                  var clue = null;
                  var resolved = false;
                  if (!isWonView) {
                    if (f.axis === "x") {
                      clue = pState.clues.x[y][z];
                      resolved = Engine.isLineResolved(puzzle, grid, "x", y, z);
                    } else if (f.axis === "y") {
                      clue = pState.clues.y[x][z];
                      resolved = Engine.isLineResolved(puzzle, grid, "y", x, z);
                    } else {
                      clue = pState.clues.z[x][y];
                      resolved = Engine.isLineResolved(puzzle, grid, "z", x, y);
                    }
                  }

                  facesToDraw.push({
                    x: x,
                    y: y,
                    z: z,
                    cell: cell,
                    depth: depthSum / 4,
                    pts: projVerts,
                    cx: centerX,
                    cy: centerY,
                    edgeLen: edgeLen,
                    shade: f.shade,
                    clue: clue,
                    resolved: resolved,
                    isHintCube: isHintCube
                  });
                }
              }
            }
          }

          // 画家算法：由远到近绘制
          facesToDraw.sort(function (a, b) {
            return a.depth - b.depth;
          });
          hitFacesRef.current = facesToDraw;

          var hintPulse = 0.5 + 0.5 * Math.sin(now * 0.008);
          for (var di = 0; di < facesToDraw.length; di++) {
            var df = facesToDraw[di];
            var baseHex = "#E9DFC9"; // 默认檀木雕坯色
            if (df.cell === CS.BLUE) {
              baseHex = isWonView && puzzle.finishPalette ? puzzle.finishPalette.blue : "#73A6D6";
            } else if (df.cell === CS.ORANGE) {
              baseHex = isWonView && puzzle.finishPalette ? puzzle.finishPalette.orange : "#EC9B67";
            }

            ctx.beginPath();
            ctx.moveTo(df.pts[0].sx, df.pts[0].sy);
            ctx.lineTo(df.pts[1].sx, df.pts[1].sy);
            ctx.lineTo(df.pts[2].sx, df.pts[2].sy);
            ctx.lineTo(df.pts[3].sx, df.pts[3].sy);
            ctx.closePath();

            ctx.fillStyle = shadeHex(baseHex, df.shade);
            ctx.fill();

            if (df.isHintCube) {
              ctx.fillStyle = "rgba(255, 214, 70, " + (0.25 + 0.3 * hintPulse) + ")";
              ctx.fill();
              ctx.lineWidth = 2.2;
              ctx.strokeStyle = "#D48216";
              ctx.stroke();
            } else {
              ctx.lineWidth = isWonView ? 0.6 : 1.1;
              ctx.strokeStyle = isWonView ? "rgba(40,30,20,0.18)" : "rgba(92,71,56,0.38)";
              ctx.stroke();
            }

            if (!isWonView && df.clue) {
              drawFaceClue(ctx, df.cx, df.cy, df.edgeLen, df.clue, df.resolved);
            }
          }

          // 绘制敲木木屑粒子
          for (var pi = particlesRef.current.length - 1; pi >= 0; pi--) {
            var pt = particlesRef.current[pi];
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.vy += 0.16;
            pt.life -= 0.035;
            if (pt.life <= 0) {
              particlesRef.current.splice(pi, 1);
              continue;
            }
            ctx.save();
            ctx.globalAlpha = pt.life;
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.sz / 2, pt.y - pt.sz / 2, pt.sz, pt.sz);
            ctx.restore();
          }

          rafId = requestAnimationFrame(renderFrame);
        };

        rafId = requestAnimationFrame(renderFrame);
        return function () {
          if (rafId) cancelAnimationFrame(rafId);
        };
      },
      [view, puzzle, pState, Engine, sliceAxis, sliceMax, hintObj]
    );

    // =========================================================================
    // 画布触控交互：单指拖拽旋转 vs 点击面片精准雕刻
    // =========================================================================
    var spawnChips = function (sx, sy, color) {
      for (var i = 0; i < 10; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = 1.2 + Math.random() * 2.8;
        particlesRef.current.push({
          x: sx,
          y: sy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 1.5,
          sz: 3 + Math.random() * 3.5,
          life: 1,
          color: color || "#C6AE8A"
        });
      }
    };

    var handleCanvasDown = function (e) {
      var rect = canvasRef.current && canvasRef.current.getBoundingClientRect();
      if (!rect) return;
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;
      dragRef.current = { active: true, moved: false, startX: x, startY: y, lastX: x, lastY: y };
      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    };

    var handleCanvasMove = function (e) {
      if (!dragRef.current.active) return;
      var rect = canvasRef.current && canvasRef.current.getBoundingClientRect();
      if (!rect) return;
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;
      var totalDist = Math.hypot(x - dragRef.current.startX, y - dragRef.current.startY);
      if (totalDist > 8) dragRef.current.moved = true;

      var dx = x - dragRef.current.lastX;
      var dy = y - dragRef.current.lastY;
      dragRef.current.lastX = x;
      dragRef.current.lastY = y;

      camRef.current.yaw += dx * 0.011;
      camRef.current.pitch = Math.max(-1.25, Math.min(1.25, camRef.current.pitch + dy * 0.011));
    };

    var handleCanvasUp = function (e) {
      var wasMoved = dragRef.current.moved;
      dragRef.current.active = false;
      if (wasMoved || view !== "play" || !pState || pState.status !== "playing" || !Engine) return;

      var rect = canvasRef.current && canvasRef.current.getBoundingClientRect();
      if (!rect) return;
      var px = e.clientX - rect.left;
      var py = e.clientY - rect.top;

      // 逆序（由近到远）检测命中的最前方面片
      var faces = hitFacesRef.current;
      for (var i = faces.length - 1; i >= 0; i--) {
        var f = faces[i];
        if (pointInConvexQuad(px, py, f.pts)) {
          var nextSt = Engine.applyToolAction(puzzle, pState, f.x, f.y, f.z, tool, false);
          if (nextSt !== pState && nextSt.lastAction) {
            setPState(nextSt);
            setStatusMsg(nextSt.lastAction.message);
            if (hintObj && hintObj.x === f.x && hintObj.y === f.y && hintObj.z === f.z) {
              setHintObj(null);
            }
            if (nextSt.lastAction.ok) {
              playCarveSfx(tool === "chisel" ? "chisel" : "paint", muted);
              spawnChips(px, py, tool === "chisel" ? "#CBB28D" : tool === "blue" ? "#4F8CC9" : "#E58145");
            } else {
              playCarveSfx("error", muted);
              spawnChips(px, py, "#D64538");
              if (!pureMode) setBubble("手下留情！看准三轴交汇的数字再落凿。");
            }
          }
          break;
        }
      }
    };

    var handleSmartHint = function () {
      if (!Engine || !puzzle || !pState || pState.status !== "playing") return;
      var h = Engine.getSmartHint(puzzle, pState);
      if (!h) return;
      setHintObj(h);
      setTool(h.recommendedTool);
      setStatusMsg(h.reason);
      if (sliceAxis !== "none") setSliceAxis("none");
    };

    if (!Engine) {
      return React.createElement("div", { style: { padding: 24, color: "#5C4738" } }, "立体巧雕谜题引擎未就绪");
    }

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 9px",
      borderRadius: 999,
      background: "#FFFDF7",
      border: "1px solid #DDD0B8",
      color: "#4B3A2C",
      fontSize: "0.73rem",
      fontWeight: 700,
      cursor: "pointer"
    };

    var darkPillStyle = Object.assign({}, pillStyle, {
      background: "#2A4A68",
      borderColor: "#2A4A68",
      color: "#FAF6EC"
    });

    var clearedCount = Object.keys(archive.cleared || {}).length;
    var sliceLimit =
      puzzle && sliceAxis === "x"
        ? puzzle.sx
        : puzzle && sliceAxis === "y"
          ? puzzle.sy
          : puzzle && sliceAxis === "z"
            ? puzzle.sz
            : 1;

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
          touchAction: "none",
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
                  if (view !== "lobby") setView("lobby");
                  else onBack && onBack();
                },
                style: Object.assign({}, pillStyle, { padding: "5px 8px" })
              },
              React.createElement(P3Icon, { name: "back", size: 15, color: "#4B3A2C" }),
              React.createElement("span", null, view !== "lobby" ? "选关" : "返回")
            ),
            React.createElement(
              "span",
              { style: { fontSize: "0.94rem", fontWeight: 800, color: "#233C54" } },
              view === "lobby" ? "立体巧雕" : view === "gallery" ? "珍玩赏玩 · " + puzzle.name : "第" + puzzle.level + "关 · " + (pState && pState.status === "won" ? puzzle.name : "未明雕坯")
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            view === "play" &&
              pState &&
              React.createElement(
                "div",
                { style: { display: "inline-flex", alignItems: "center", gap: 2, padding: "3px 7px", borderRadius: 999, background: "#FFFDF7", border: "1px solid #E2D5BE" } },
                [1, 2, 3, 4, 5].map(function (h) {
                  return React.createElement(P3Icon, {
                    key: h,
                    name: "heart",
                    size: 12,
                    color: h <= pState.hearts ? "#D1493B" : "#D6CBB8",
                    filled: h <= pState.hearts
                  });
                })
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
              React.createElement(P3Icon, { name: muted ? "soundOff" : "soundOn", size: 13, color: "#4B3A2C" })
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowRules(true);
                },
                style: Object.assign({}, pillStyle, { padding: "4px 8px", color: "#9E6A1C" })
              },
              "规则"
            )
          )
        ),

        // Row 2
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharModal(true);
                },
                style: Object.assign({}, pillStyle, { padding: "2px 8px 2px 3px", maxWidth: 130, overflow: "hidden" })
              },
              React.createElement(CharAvatar, { charObj: selectedChar, xiuyiMap: xiuyiMap, size: 19 }),
              React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, selectedChar ? selectedChar.name : "选名士")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setPureMode(function (prev) {
                    var n = !prev;
                    try {
                      localStorage.setItem(PURE_STORAGE_KEY, n ? "1" : "0");
                    } catch (_) {}
                    if (n) setBubble("");
                    return n;
                  });
                },
                style: Object.assign({}, pureMode ? darkPillStyle : pillStyle, { fontSize: "0.7rem", padding: "3px 8px" })
              },
              pureMode ? "纯净·开" : "纯净"
            )
          ),
          view === "play" && pState
            ? React.createElement(
                "span",
                { style: { fontSize: "0.73rem", fontWeight: 700, color: "#6A5640" } },
                "真骨 " + pState.paintedSolid + "/" + puzzle.solidCount + " · 尺寸 " + puzzle.sx + "×" + puzzle.sy + "×" + puzzle.sz
              )
            : React.createElement(
                "span",
                { style: { fontSize: "0.73rem", fontWeight: 700, color: "#6A5640" } },
                "珍玩陈列 " + clearedCount + " 尊（含无尽雕坊）"
              )
        )
      ),

      // ==================== 2A. 关卡与珍玩陈列大厅 ====================
      view === "lobby" &&
        React.createElement(
          "div",
          { style: { flex: 1, overflowY: "auto", touchAction: "pan-y", padding: "12px 12px 26px", display: "flex", flexDirection: "column", gap: 14 } },
          Engine.CHAPTERS.map(function (ch) {
            var chPuzzles = Engine.PUZZLES.filter(function (pz) {
              return pz.chapter === ch.id;
            });
            return React.createElement(
              "div",
              { key: ch.id, style: { display: "flex", flexDirection: "column", gap: 8 } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 2px" } },
                React.createElement("strong", { style: { fontSize: "0.88rem", color: "#233C54" } }, ch.name),
                React.createElement("span", { style: { fontSize: "0.7rem", color: "#8C7A62" } }, ch.desc)
              ),
              React.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 9 } },
                chPuzzles.map(function (pz) {
                  var unlocked = pz.level <= (archive.maxUnlocked || 1);
                  var cleared = archive.cleared && archive.cleared[pz.id];
                  return React.createElement(
                    "div",
                    {
                      key: pz.id,
                      style: {
                        background: unlocked ? "#FFFDF7" : "#F1ECE2",
                        borderRadius: 13,
                        border: "1.5px solid " + (cleared ? "#9DC5B4" : unlocked ? "#DFCFAF" : "#DDD5C6"),
                        padding: "10px 11px",
                        opacity: unlocked ? 1 : 0.65,
                        display: "flex",
                        flexDirection: "column",
                        gap: 5
                      }
                    },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                      React.createElement("span", { style: { fontSize: "0.7rem", fontWeight: 800, color: "#2466A8" } }, "第 " + pz.level + " 尊"),
                      React.createElement(
                        "span",
                        { style: { fontSize: "0.68rem", color: "#8C7A62" } },
                        pz.sx + "×" + pz.sy + "×" + pz.sz
                      )
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.9rem", fontWeight: 800, color: "#2C241B" } },
                      cleared ? pz.name : unlocked ? "神秘雕坯 #" + pz.level : "待解锁"
                    ),
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 2 } },
                      [1, 2, 3].map(function (st) {
                        var lit = cleared && cleared.stars >= st;
                        return React.createElement(P3Icon, { key: st, name: "star", size: 12, color: lit ? "#D98A2B" : "#D4C9B6", filled: lit });
                      }),
                      React.createElement("span", { style: { fontSize: "0.68rem", color: "#9E6A1C", marginLeft: "auto", fontWeight: 700 } }, "+" + pz.reward + "铢")
                    ),
                    React.createElement(
                      "div",
                      { style: { display: "flex", gap: 5, marginTop: 3 } },
                      React.createElement(
                        "button",
                        {
                          disabled: !unlocked,
                          onClick: function () {
                            openPuzzle(pz, false);
                          },
                          style: {
                            flex: 1,
                            padding: "5px 6px",
                            borderRadius: 8,
                            border: "none",
                            background: unlocked ? "#2466A8" : "#C5BBA8",
                            color: "#FFF",
                            fontSize: "0.73rem",
                            fontWeight: 700,
                            cursor: unlocked ? "pointer" : "default"
                          }
                        },
                        cleared ? "重雕" : unlocked ? "开雕" : "未解锁"
                      ),
                      cleared &&
                        React.createElement(
                          "button",
                          {
                            onClick: function () {
                              openPuzzle(pz, true);
                            },
                            style: {
                              padding: "5px 8px",
                              borderRadius: 8,
                              border: "1px solid #D97438",
                              background: "#FDF3EC",
                              color: "#B85224",
                              fontSize: "0.73rem",
                              fontWeight: 700,
                              cursor: "pointer"
                            }
                          },
                          "赏玩"
                        )
                    )
                  );
                })
              )
            );
          }),

          // 第四章 · 无尽雕坊（第 13 关起无限续雕）
          (function () {
            var highestEndless = Math.max(13, archive.maxUnlocked || 1);
            var endlessList = [];
            for (var elv = 13; elv <= Math.min(highestEndless, 13 + 29); elv++) {
              endlessList.push(Engine.getPuzzleByLevel(elv));
            }
            if (highestEndless > 42) {
              endlessList.push(Engine.getPuzzleByLevel(highestEndless));
            }
            return React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8 } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 2px" } },
                React.createElement("strong", { style: { fontSize: "0.88rem", color: "#9E4E22" } }, "无尽雕坊 · 无限续雕"),
                React.createElement("span", { style: { fontSize: "0.7rem", color: "#8C7A62" } }, "第 13 关起永不封顶，每关独立对称孤品")
              ),
              React.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 9 } },
                endlessList.map(function (epz) {
                  var cleared = archive.cleared && archive.cleared[epz.id];
                  return React.createElement(
                    "div",
                    {
                      key: epz.id,
                      style: {
                        background: "#FFFBF3",
                        borderRadius: 13,
                        border: "1.5px solid " + (cleared ? "#9DC5B4" : "#E5C59A"),
                        padding: "10px 11px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 5
                      }
                    },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                      React.createElement("span", { style: { fontSize: "0.7rem", fontWeight: 800, color: "#B85224" } }, "无尽 #" + epz.level),
                      React.createElement("span", { style: { fontSize: "0.68rem", color: "#8C7A62" } }, epz.sx + "×" + epz.sy + "×" + epz.sz)
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.9rem", fontWeight: 800, color: "#2C241B" } },
                      cleared ? epz.name : "无尽孤品 #" + epz.level
                    ),
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 2 } },
                      [1, 2, 3].map(function (st) {
                        var lit = cleared && cleared.stars >= st;
                        return React.createElement(P3Icon, { key: st, name: "star", size: 12, color: lit ? "#D98A2B" : "#D4C9B6", filled: lit });
                      }),
                      React.createElement("span", { style: { fontSize: "0.68rem", color: "#9E6A1C", marginLeft: "auto", fontWeight: 700 } }, "+" + epz.reward + "铢")
                    ),
                    React.createElement(
                      "div",
                      { style: { display: "flex", gap: 5, marginTop: 3 } },
                      React.createElement(
                        "button",
                        {
                          onClick: function () {
                            openPuzzle(epz, false);
                          },
                          style: {
                            flex: 1,
                            padding: "5px 6px",
                            borderRadius: 8,
                            border: "none",
                            background: "#B85224",
                            color: "#FFF",
                            fontSize: "0.73rem",
                            fontWeight: 700,
                            cursor: "pointer"
                          }
                        },
                        cleared ? "重雕" : "开雕"
                      ),
                      cleared &&
                        React.createElement(
                          "button",
                          {
                            onClick: function () {
                              openPuzzle(epz, true);
                            },
                            style: {
                              padding: "5px 8px",
                              borderRadius: 8,
                              border: "1px solid #D97438",
                              background: "#FDF3EC",
                              color: "#B85224",
                              fontSize: "0.73rem",
                              fontWeight: 700,
                              cursor: "pointer"
                            }
                          },
                          "赏玩"
                        )
                    )
                  );
                })
              )
            );
          })()
        ),

      // ==================== 2B. 3D 雕刻舞台与珍玩赏玩 ====================
      (view === "play" || view === "gallery") &&
        puzzle &&
        pState &&
        React.createElement(
          "div",
          { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" } },

          // 顶部状态/名士提示条
          React.createElement(
            "div",
            { style: { padding: "6px 12px 2px", flexShrink: 0 } },
            React.createElement(
              "div",
              {
                style: {
                  background: "#FFFDF7",
                  border: "1px solid #E2D5BE",
                  borderRadius: 10,
                  padding: "5px 10px",
                  fontSize: "0.74rem",
                  color: "#523E2E",
                  textAlign: "center"
                }
              },
              !pureMode && bubble ? ((selectedChar && selectedChar.name) || "名士") + "：" + bubble : statusMsg
            )
          ),

          // 中央 3D Canvas 舞台
          React.createElement(
            "div",
            { style: { flex: 1, minHeight: 200, position: "relative", overflow: "hidden" } },
            React.createElement("canvas", {
              ref: canvasRef,
              onPointerDown: handleCanvasDown,
              onPointerMove: handleCanvasMove,
              onPointerUp: handleCanvasUp,
              onPointerCancel: function () {
                dragRef.current.active = false;
              },
              style: { width: "100%", height: "100%", display: "block", touchAction: "none" }
            }),
            // 右上角视角缩放/归位轻控件
            React.createElement(
              "div",
              { style: { position: "absolute", top: 8, right: 10, display: "flex", flexDirection: "column", gap: 5 } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    camRef.current.zoom = Math.min(1.55, camRef.current.zoom + 0.14);
                  },
                  style: Object.assign({}, pillStyle, { width: 28, height: 28, padding: 0, justifyContent: "center", fontSize: "0.95rem" })
                },
                "+"
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    camRef.current.zoom = Math.max(0.68, camRef.current.zoom - 0.14);
                  },
                  style: Object.assign({}, pillStyle, { width: 28, height: 28, padding: 0, justifyContent: "center", fontSize: "0.95rem" })
                },
                "-"
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    camRef.current = { yaw: -0.68, pitch: 0.46, zoom: 1.0 };
                  },
                  title: "重置视角",
                  style: Object.assign({}, pillStyle, { width: 28, height: 28, padding: 0, justifyContent: "center" })
                },
                React.createElement(P3Icon, { name: "reset", size: 13, color: "#4B3A2C" })
              )
            ),

            // 通关落成 / 失手浮层横幅（不遮挡 3D 成品旋转赏玩）
            view === "play" &&
              (pState.status === "won" || pState.status === "lost") &&
              React.createElement(
                "div",
                {
                  style: {
                    position: "absolute",
                    left: 12,
                    right: 12,
                    bottom: 10,
                    background: "rgba(255, 253, 247, 0.96)",
                    border: "1.5px solid " + (pState.status === "won" ? "#7EB397" : "#D68274"),
                    borderRadius: 14,
                    padding: "11px 13px",
                    boxShadow: "0 8px 24px rgba(42,30,18,0.18)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 7
                  }
                },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                  React.createElement(
                    "div",
                    null,
                    React.createElement(
                      "strong",
                      { style: { fontSize: "0.96rem", color: pState.status === "won" ? "#1E6B4B" : "#B83B2E" } },
                      pState.status === "won" ? "雕品落成 · 「" + puzzle.name + "」" : "雕坯受损 · 功亏一篑"
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.73rem", color: "#7B6852", marginTop: 2 } },
                      pState.status === "won" ? puzzle.subtitle + " · 拖动上方可 360° 赏玩" : "五心耗尽，不妨善用「提示」与「切面」重试"
                    )
                  ),
                  pState.status === "won" &&
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 2 } },
                      [1, 2, 3].map(function (s) {
                        return React.createElement(P3Icon, { key: s, name: "star", size: 15, color: s <= winStars ? "#D98A2B" : "#D4C9B6", filled: s <= winStars });
                      })
                    )
                ),
                pState.status === "won" &&
                  earnedCoins > 0 &&
                  React.createElement(
                    "div",
                    { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.75rem", fontWeight: 700, color: "#9E6A1C" } },
                    React.createElement(P3Icon, { name: "coin", size: 13, color: "#9E6A1C" }),
                    "巧雕赏金 +" + earnedCoins + " 铢已入账金库与收支明细"
                  ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: 8 } },
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        openPuzzle(puzzle, false);
                      },
                      style: { flex: 1, padding: "8px", borderRadius: 999, background: "#FFF", border: "1px solid #D8C7AB", color: "#4B3A2C", fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }
                    },
                    "重雕本尊"
                  ),
                  pState.status === "won" &&
                    React.createElement(
                      "button",
                      {
                        onClick: function () {
                          openPuzzle(Engine.getPuzzleByLevel(puzzle.level + 1), false);
                        },
                        style: { flex: 1.3, padding: "8px", borderRadius: 999, background: "#2466A8", border: "none", color: "#FFF", fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }
                      },
                      puzzle.level >= 12 ? "下一尊 · 无尽 #" + (puzzle.level + 1) : "下一尊（第" + (puzzle.level + 1) + "关）"
                    )
                )
              )
          ),

          // 底部操控台：三轴切面滑块 + 铁凿/青笔/朱笔三工具（仅雕刻进行中展示）
          view === "play" &&
            pState.status === "playing" &&
            React.createElement(
              "div",
              {
                style: {
                  background: "#F4EDE0",
                  borderTop: "1px solid #E2D5BE",
                  padding: "8px 12px max(10px, env(safe-area-inset-bottom))",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  flexShrink: 0
                }
              },
              // 三轴切面条
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 6 } },
                React.createElement("span", { style: { fontSize: "0.72rem", fontWeight: 800, color: "#5C4738", whiteSpace: "nowrap" } }, "切面"),
                [
                  { id: "none", label: "全显" },
                  { id: "x", label: "切X" },
                  { id: "y", label: "切Y" },
                  { id: "z", label: "切Z" }
                ].map(function (ax) {
                  var on = sliceAxis === ax.id;
                  return React.createElement(
                    "button",
                    {
                      key: ax.id,
                      onClick: function () {
                        setSliceAxis(ax.id);
                        if (ax.id === "x") setSliceMax(puzzle.sx);
                        else if (ax.id === "y") setSliceMax(puzzle.sy);
                        else if (ax.id === "z") setSliceMax(puzzle.sz);
                      },
                      style: {
                        padding: "3px 8px",
                        borderRadius: 999,
                        border: "1px solid " + (on ? "#233C54" : "#D8C8AE"),
                        background: on ? "#233C54" : "#FFFDF7",
                        color: on ? "#FAF6EC" : "#5C4738",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    ax.label
                  );
                }),
                sliceAxis !== "none" &&
                  React.createElement("input", {
                    type: "range",
                    min: 1,
                    max: sliceLimit,
                    value: Math.min(sliceMax, sliceLimit),
                    onChange: function (e) {
                      setSliceMax(Number(e.target.value));
                    },
                    style: { flex: 1, accentColor: "#2466A8" }
                  }),
                sliceAxis !== "none" &&
                  React.createElement("span", { style: { fontSize: "0.72rem", fontWeight: 800, color: "#2466A8", minWidth: 26, textAlign: "right" } }, Math.min(sliceMax, sliceLimit) + "/" + sliceLimit)
              ),

              // 三大核心工具（铁凿 / 青笔 / 朱笔）+ 提示
              React.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 7 } },
                [
                  { id: "chisel", label: "铁凿 · 敲除", icon: "chisel", color: "#5C4738", bg: "#EFE5D4", activeBg: "#5C4738" },
                  { id: "blue", label: "青笔 · 涂蓝", icon: "brush", color: "#1E5C9E", bg: "#E7F1FA", activeBg: "#1E5C9E" },
                  { id: "orange", label: "朱笔 · 涂橙", icon: "brush", color: "#C95824", bg: "#FBECE4", activeBg: "#C95824" }
                ].map(function (t) {
                  var on = tool === t.id;
                  return React.createElement(
                    "button",
                    {
                      key: t.id,
                      onClick: function () {
                        setTool(t.id);
                      },
                      style: {
                        padding: "9px 4px",
                        borderRadius: 12,
                        border: "1.5px solid " + (on ? t.activeBg : "#DACAB0"),
                        background: on ? t.activeBg : t.bg,
                        color: on ? "#FFF" : t.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                        fontSize: "0.76rem",
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: on ? "0 3px 10px rgba(0,0,0,0.16)" : "none"
                      }
                    },
                    React.createElement(P3Icon, { name: t.icon, size: 14, color: on ? "#FFF" : t.color }),
                    React.createElement("span", null, t.label)
                  );
                }),
                React.createElement(
                  "button",
                  {
                    onClick: handleSmartHint,
                    title: "智能提示一格",
                    style: {
                      padding: "9px 11px",
                      borderRadius: 12,
                      border: "1.5px solid #DFC484",
                      background: "#FFF8E3",
                      color: "#9C6B16",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      fontSize: "0.75rem",
                      fontWeight: 800,
                      cursor: "pointer"
                    }
                  },
                  React.createElement(P3Icon, { name: "bulb", size: 14, color: "#9C6B16" }),
                  "提示"
                )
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
              background: "rgba(30,24,18,0.5)",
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
                maxWidth: 365,
                maxHeight: "82%",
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
              React.createElement("strong", { style: { color: "#233C54", fontSize: "0.92rem" } }, "立体巧雕 · 3DS 双色规则典籍"),
              React.createElement(
                "button",
                { onClick: function () { setShowRules(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) },
                React.createElement(P3Icon, { name: "close", size: 14, color: "#4B3A2C" })
              )
            ),
            React.createElement(
              "div",
              { style: { padding: "12px 14px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 9, fontSize: "0.78rem", color: "#4B3A2C", lineHeight: 1.55 } },
              React.createElement("div", null, "1. 双色方块含义：雕品由「青蓝方体块（用青笔涂蓝）」与「朱橙圆润块（用朱笔涂橙）」组成，其余废料须用「铁凿」敲除。"),
              React.createElement("div", null, "2. 表面数字提示（纯数 / 圆圈 / 方框 / 0）："),
              React.createElement("div", { style: { paddingLeft: 8 } }, "• 灰色 0：整排全是废料，直接用铁凿全敲掉！"),
              React.createElement("div", { style: { paddingLeft: 8 } }, "• 纯数字（如 3）：该色 3 块连成一整段。"),
              React.createElement("div", { style: { paddingLeft: 8 } }, "• 圆圈数字（如 圈3）：该色 3 块被拆成恰好 2 段（中间有断开）。"),
              React.createElement("div", { style: { paddingLeft: 8 } }, "• 方框数字（如 框3）：该色 3 块被拆成 3 段及以上。"),
              React.createElement("div", null, "3. 旋转与切面：单指拖动 360° 自由旋转雕坯（拖动超过 8px 绝不误敲）；点击底部「切X / 切Y / 切Z」拖动滑块，可像切糕一样剥开外层雕刻内部方块。"),
              React.createElement("div", null, "4. 所有青蓝与朱橙真骨涂色完成后，残余废料会自动震碎并显露成品雕塑，入藏「珍玩陈列柜」且赏金自动入账金库。")
            )
          )
        ),

      // ==================== 4. 陪雕名士选择抽屉 ====================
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
              background: "rgba(30,24,18,0.5)",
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
              React.createElement("strong", { style: { color: "#233C54", fontSize: "0.9rem" } }, "选择陪雕名士"),
              React.createElement(
                "button",
                { onClick: function () { setShowCharModal(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) },
                React.createElement(P3Icon, { name: "close", size: 14, color: "#4B3A2C" })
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
                      background: active ? "#E7F1FA" : "#FFFDF7",
                      border: "1.5px solid " + (active ? "#2466A8" : "#E4D7C0"),
                      cursor: "pointer",
                      textAlign: "left"
                    }
                  },
                  React.createElement(CharAvatar, { charObj: c, xiuyiMap: xiuyiMap, size: 28 }),
                  React.createElement("span", { style: { fontSize: "0.82rem", fontWeight: 700, color: "#2C241B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.name)
                );
              })
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    Picross3DPage: Picross3DPage
  };
});
