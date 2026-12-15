/**
 * Milvus/mushroom_cabinet_ui_engine.js
 * 「修武扬文 · 百菌藏宝柜」（3D 纵深货架收纳三消）果冻莫兰迪 UI 与交互引擎
 * 依赖：window.MushroomCabinetRulesEngine (Milvus/mushroom_cabinet_rules_engine.js)
 * - 配色致敬「二零四八」果冻莫兰迪暖白柔和色系（奶油米白 + 毛玻璃顶栏 + 柔彩内发光果冻卡）
 * - 支持 Pointer 丝滑跟手拖拽 + 点击选中再点目标格双操作，原子消除零吞蘑菇
 * - 严格遵循 han-minigame-mobile-hud / han-avatar-delivery / 规范金库结算 / 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MushroomCabinetUIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var CHAR_STORAGE_KEY = "milvus_mushroom_cabinet_char_id";
  var PURE_STORAGE_KEY = "milvus_mushroom_cabinet_pure_v1";

  // 致敬「二零四八」果冻莫兰迪连击色阶
  var JELLY_COMBO_STYLES = [
    { bg: "linear-gradient(135deg, #EEF6F0 0%, #DAF0E0 100%)", color: "#3B6047", border: "#C4E2CE" },
    { bg: "linear-gradient(135deg, #EBF4FC 0%, #D4E9FA 100%)", color: "#345A7E", border: "#BBD9F2" },
    { bg: "linear-gradient(135deg, #FFF7E8 0%, #FEE8C6 100%)", color: "#965A26", border: "#F0D5A8" },
    { bg: "linear-gradient(135deg, #FEEAF2 0%, #FCCEE0 100%)", color: "#A2345F", border: "#F0B8CE" },
    { bg: "linear-gradient(135deg, #F4ECFE 0%, #E4D2FA 100%)", color: "#68409A", border: "#D5BDEF" }
  ];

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
    var size = props.size || 20;
    var name = (props.charObj && props.charObj.name) || "友";
    if (src) {
      return React.createElement("img", {
        src: src,
        alt: name,
        style: { width: size, height: size, borderRadius: "50%", objectFit: "cover", border: "1.5px solid #E5D6C5", flexShrink: 0, display: "block" }
      });
    }
    return React.createElement(
      "div",
      {
        style: {
          width: size, height: size, borderRadius: "50%", background: "#8C6F56", color: "#FFFDF9",
          fontSize: Math.max(10, Math.round(size * 0.46)), fontWeight: 700,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
        }
      },
      name.slice(0, 1)
    );
  }

  // =========================================================================
  // 2. WebAudio 轻快果冻落格与连击音阶
  // =========================================================================
  var _audioCtx = null;
  function playCabSfx(type, muted, combo) {
    if (muted) return;
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      if (!_audioCtx) _audioCtx = new AC();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      var ctx = _audioCtx;
      var now = ctx.currentTime;

      var tone = function (freq, off, dur, wave, vol) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = wave || "sine";
        o.frequency.setValueAtTime(freq, now + off);
        g.gain.setValueAtTime(vol || 0.09, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + off);
        o.stop(now + off + dur + 0.01);
      };

      if (type === "pick") {
        tone(520, 0, 0.055, "sine", 0.07);
      } else if (type === "drop") {
        tone(420, 0, 0.06, "triangle", 0.08);
      } else if (type === "match") {
        var step = Math.min(6, Math.max(0, (combo || 1) - 1));
        var base = 523 * Math.pow(1.06, step);
        tone(base, 0, 0.09, "sine", 0.1);
        tone(base * 1.25, 0.06, 0.1, "sine", 0.1);
        tone(base * 1.5, 0.12, 0.14, "triangle", 0.09);
      } else if (type === "win") {
        tone(523, 0, 0.1, "sine", 0.1);
        tone(659, 0.09, 0.1, "sine", 0.1);
        tone(784, 0.18, 0.12, "sine", 0.1);
        tone(1046, 0.27, 0.24, "sine", 0.11);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 3. 极简手绘矢量 SVG 图标集（0 Emoji）
  // =========================================================================
  function CIcon(props) {
    var React = root.React;
    var size = props.size || 15;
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
      case "book":
        return React.createElement("svg", base, React.createElement("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }), React.createElement("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" }));
      case "lock":
        return React.createElement("svg", base, React.createElement("rect", { x: "5", y: "11", width: "14", height: "9", rx: "2" }), React.createElement("path", { d: "M8 11V7a4 4 0 0 1 8 0v4" }));
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "close":
        return React.createElement("svg", base, React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }), React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" }));
      case "undo":
        return React.createElement("svg", base, React.createElement("path", { d: "M3 10h11a5 5 0 0 1 0 10H9" }), React.createElement("polyline", { points: "7 6 3 10 7 14" }));
      case "shuffle":
        return React.createElement("svg", base, React.createElement("polyline", { points: "16 3 21 3 21 8" }), React.createElement("line", { x1: "4", y1: "20", x2: "21", y2: "3" }), React.createElement("polyline", { points: "21 16 21 21 16 21" }), React.createElement("line", { x1: "15", y1: "15", x2: "21", y2: "21" }), React.createElement("line", { x1: "4", y1: "4", x2: "9", y2: "9" }));
      case "spark":
        return React.createElement("svg", base, React.createElement("path", { d: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z", fill: props.filled ? color : "none" }));
      case "clock":
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "9" }), React.createElement("polyline", { points: "12 7 12 12 15.5 14" }));
      case "star":
        return React.createElement("svg", base, React.createElement("polygon", { points: "12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2", fill: props.filled ? color : "none" }));
      case "coin":
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "9" }), React.createElement("rect", { x: "9", y: "9", width: "6", height: "6", rx: "0.8" }));
      case "refresh":
        return React.createElement("svg", base, React.createElement("path", { d: "M3 12a9 9 0 1 0 3-6.7L3 8" }), React.createElement("polyline", { points: "3 3 3 8 8 8" }));
      case "soundOn":
        return React.createElement("svg", base, React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }), React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }));
      case "soundOff":
        return React.createElement("svg", base, React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }), React.createElement("line", { x1: "22", y1: "9", x2: "16", y2: "15" }), React.createElement("line", { x1: "16", y1: "9", x2: "22", y2: "15" }));
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // =========================================================================
  // 4. 规范金库结算（对齐 500 默认底金 + 3 参数 addTransactionRecord）
  // =========================================================================
  function settleCabinetCoins(coins, levelNum, isFirst, stars) {
    if (!coins || coins <= 0) return;
    try {
      var rawCoins = localStorage.getItem("farm_coins");
      var curCoins = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
      localStorage.setItem("farm_coins", String(curCoins + coins));
      if (typeof root.addTransactionRecord === "function") {
        root.addTransactionRecord(
          "income",
          coins,
          "百菌藏宝柜 · 第" + levelNum + "关" + (isFirst ? "首通" : "精进") + "（" + stars + "星）"
        );
      } else {
        root.dispatchEvent && root.dispatchEvent(new Event("walletTransactionsUpdated"));
      }
      root.dispatchEvent && root.dispatchEvent(new Event("storage"));
    } catch (_) {}
  }

  // =========================================================================
  // 5. 主组件：MushroomCabinetPage
  // =========================================================================
  function MushroomCabinetPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var Rules = root.MushroomCabinetRulesEngine;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var _archive = useState(function () {
      return Rules ? Rules.loadArchive() : { maxUnlocked: 1, highScore: 0, clearedCount: 0, bestStars: {} };
    });
    var archive = _archive[0];
    var setArchive = _archive[1];

    var _game = useState(function () {
      return Rules ? Rules.createGameState((Rules.loadArchive().maxUnlocked || 1)) : null;
    });
    var game = _game[0];
    var setGame = _game[1];

    // 点选选中态：{ r, c, idx, itemId }
    var _selected = useState(null);
    var selected = _selected[0];
    var setSelected = _selected[1];

    // Pointer 拖拽态：{ sr, sc, sIdx, itemId, x, y, startX, startY, moved }
    var _drag = useState(null);
    var drag = _drag[0];
    var setDrag = _drag[1];

    var _hoverCell = useState(null); // { r, c }
    var hoverCell = _hoverCell[0];
    var setHoverCell = _hoverCell[1];

    // 独立纯视觉爆星与消除闪光层（永不阻断操作、零吞蘑菇）
    var _bursts = useState([]); // [{ id, r, c, color }]
    var bursts = _bursts[0];
    var setBursts = _bursts[1];

    var _winInfo = useState(null); // { stars, coins, isFirst }
    var winInfo = _winInfo[0];
    var setWinInfo = _winInfo[1];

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

    var _showDex = useState(false);
    var showDex = _showDex[0];
    var setShowDex = _showDex[1];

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

    var _toast = useState("");
    var toast = _toast[0];
    var setToast = _toast[1];

    var xiuyiMap = useMemo(loadXiuyiMap, []);
    var cellRefs = useRef({});
    var settledWinRef = useRef(false);

    var showToast = useCallback(function (msg) {
      setToast(msg);
      setTimeout(function () {
        setToast(function (cur) {
          return cur === msg ? "" : cur;
        });
      }, 2000);
    }, []);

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

    var startLevel = useCallback(
      function (lv) {
        if (!Rules) return;
        settledWinRef.current = false;
        setGame(Rules.createGameState(lv));
        setSelected(null);
        setDrag(null);
        setHoverCell(null);
        setBursts([]);
        setWinInfo(null);
        if (!pureMode) setBubble("把三枚同款蘑菇归置到同一格前排，后排珍菌便会推出来。");
      },
      [Rules, pureMode]
    );

    // 倒计时（接入 tickTimer 支持清风时刻暂停主倒计时）
    useEffect(
      function () {
        if (!game || game.status !== "playing" || !Rules) return;
        var timer = setInterval(function () {
          setGame(function (prev) {
            return prev ? Rules.tickTimer(prev) : prev;
          });
        }, 1000);
        return function () {
          clearInterval(timer);
        };
      },
      [game && game.status, game && game.level, Rules]
    );

    // 胜利金库结算
    useEffect(
      function () {
        if (!Rules || !game || game.status !== "won" || settledWinRef.current) return;
        settledWinRef.current = true;
        playCabSfx("win", muted);
        var res = Rules.saveClearArchive(archive, game);
        setArchive(res.archive);
        setWinInfo({ stars: res.stars, coins: res.coins, isFirst: res.isFirst });
        settleCabinetCoins(res.coins, game.level, res.isFirst, res.stars);
        if (!pureMode) setBubble("满柜珍菌归置得一清二楚，真是赏心悦目！");
      },
      [Rules, game, archive, muted, pureMode]
    );

    var triggerBurst = useCallback(function (r, c, color) {
      var id = Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      setBursts(function (prev) {
        return prev.concat([{ id: id, r: r, c: c, color: color || "#5FA078" }]);
      });
      setTimeout(function () {
        setBursts(function (prev) {
          return prev.filter(function (b) {
            return b.id !== id;
          });
        });
      }, 480);
    }, []);

    var executeMove = useCallback(
      function (sr, sc, sIdx, tr, tc) {
        if (!Rules) return;
        setGame(function (prev) {
          var res = Rules.moveItem(prev, sr, sc, sIdx, tr, tc);
          if (!res.moved) return prev;
          if (res.matched) {
            var mObj = Rules.MUSHROOM_MAP[res.matchedItemId];
            playCabSfx("match", muted, res.state.combo);
            triggerBurst(tr, tc, (mObj && mObj.accent) || "#5FA078");
            if (res.matchedItemId && typeof Rules.recordDiscovered === "function") {
              setArchive(function (prevArch) {
                return Rules.recordDiscovered(prevArch, res.matchedItemId);
              });
            }
            if (res.unsealedCells && res.unsealedCells.length > 0) {
              res.unsealedCells.forEach(function (uc) {
                triggerBurst(uc.r, uc.c, "#D9A441");
              });
              showToast("封条解开！新藏宝格已释放");
            } else if (res.feverTriggered) {
              showToast("连消触发「清风时刻」：倒计时暂停 8 秒 + 得分翻倍！");
            }
            if (!pureMode && res.state.combo >= 2) {
              setBubble(res.feverTriggered ? "清风拂面！连消势不可挡，趁此时机大展身手！" : "连消 ×" + res.state.combo + "！手法好生利落。");
            }
          } else {
            playCabSfx("drop", muted);
          }
          if (res.blockedBySeal) {
            showToast("该格贴有封条，请先在其他格消除解封");
          } else if (res.deadlocked) {
            showToast("前排已满，可使用下方「洗牌」或「撤回」破局！");
          }
          return res.state;
        });
      },
      [Rules, muted, pureMode, triggerBurst, showToast]
    );

    // 命中检测：根据屏幕坐标找到对应 3×3 藏宝格
    var hitTestCell = function (clientX, clientY) {
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 3; c++) {
          var el = cellRefs.current[r + "_" + c];
          if (!el) continue;
          var rect = el.getBoundingClientRect();
          if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
            return { r: r, c: c };
          }
        }
      }
      return null;
    };

    var handleItemPointerDown = function (e, r, c, idx, itemId) {
      if (!game || game.status !== "playing") return;
      if (game.seals && game.seals[r] && game.seals[r][c] > 0) {
        showToast("该格贴有封条，再消 " + game.seals[r][c] + " 组即可解封");
        return;
      }
      e.stopPropagation();
      playCabSfx("pick", muted);
      setDrag({
        sr: r,
        sc: c,
        sIdx: idx,
        itemId: itemId,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false
      });
    };

    var handleGlobalPointerMove = function (e) {
      if (!drag) return;
      var dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      var moved = drag.moved || dist > 8;
      setDrag(function (prev) {
        return prev ? Object.assign({}, prev, { x: e.clientX, y: e.clientY, moved: moved }) : null;
      });
      if (moved) {
        var hit = hitTestCell(e.clientX, e.clientY);
        setHoverCell(hit);
      }
    };

    var handleGlobalPointerUp = function (e) {
      if (!drag) return;
      var curDrag = drag;
      setDrag(null);
      setHoverCell(null);

      if (curDrag.moved) {
        var hit = hitTestCell(e.clientX, e.clientY);
        if (hit && (hit.r !== curDrag.sr || hit.c !== curDrag.sc)) {
          setSelected(null);
          executeMove(curDrag.sr, curDrag.sc, curDrag.sIdx, hit.r, hit.c);
        }
        return;
      }

      // 轻点（非拖拽）：实现「单击选中 -> 再点目标格移动」
      if (selected && selected.r === curDrag.sr && selected.c === curDrag.sc && selected.idx === curDrag.sIdx) {
        setSelected(null);
      } else if (selected && (selected.r !== curDrag.sr || selected.c !== curDrag.sc)) {
        var targetFront = (game.shelves[curDrag.sr][curDrag.sc][0]) || [];
        if (targetFront.length < 3) {
          var prevSel = selected;
          setSelected(null);
          executeMove(prevSel.r, prevSel.c, prevSel.idx, curDrag.sr, curDrag.sc);
        } else {
          setSelected({ r: curDrag.sr, c: curDrag.sc, idx: curDrag.sIdx, itemId: curDrag.itemId });
        }
      } else {
        setSelected({ r: curDrag.sr, c: curDrag.sc, idx: curDrag.sIdx, itemId: curDrag.itemId });
      }
    };

    var handleCellClick = function (r, c) {
      if (!selected || !game || game.status !== "playing") return;
      if (selected.r === r && selected.c === c) {
        setSelected(null);
        return;
      }
      var prevSel = selected;
      setSelected(null);
      executeMove(prevSel.r, prevSel.c, prevSel.idx, r, c);
    };

    if (!Rules || !game) {
      return React.createElement("div", { style: { padding: 24, color: "#4E453D" } }, "百菌藏宝柜引擎未就绪");
    }

    var formatClock = function (sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return (m < 10 ? "0" + m : m) + ":" + (s < 10 ? "0" + s : s);
    };

    var deadlocked = game.status === "playing" && Rules.isBoardDeadlocked(game.shelves, game.seals);
    var discoveredCount = Object.keys((archive && archive.discovered) || {}).length;
    var inFever = (game.feverLeft || 0) > 0;
    var comboStyle = JELLY_COMBO_STYLES[Math.min(JELLY_COMBO_STYLES.length - 1, Math.max(0, (game.combo || 1) - 1))];

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 9px",
      borderRadius: 999,
      background: "rgba(255, 255, 255, 0.9)",
      border: "1px solid rgba(214, 195, 174, 0.65)",
      color: "#5C4E42",
      fontSize: "0.73rem",
      fontWeight: 700,
      cursor: "pointer",
      boxShadow: "0 2px 6px rgba(120, 95, 75, 0.06)"
    };

    var draggingMush = drag && drag.moved ? Rules.MUSHROOM_MAP[drag.itemId] : null;

    return React.createElement(
      "div",
      {
        onPointerMove: handleGlobalPointerMove,
        onPointerUp: handleGlobalPointerUp,
        onPointerCancel: function () {
          setDrag(null);
          setHoverCell(null);
        },
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 280,
          background: "linear-gradient(160deg, #FDFBF7 0%, #F4EDE4 100%)",
          color: "#4E453D",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          userSelect: "none",
          touchAction: "none",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
        }
      },

      // ==================== 1. 毛玻璃果冻顶栏（致敬二零四八） ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "max(10px, env(safe-area-inset-top)) 12px 8px",
            background: "rgba(255, 255, 255, 0.86)",
            backdropFilter: "blur(12px)",
            borderBottom: "1px solid rgba(220, 200, 180, 0.45)",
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
              { onClick: onBack, style: Object.assign({}, pillStyle, { padding: "5px 8px" }) },
              React.createElement(CIcon, { name: "back", size: 15, color: "#5C4E42" }),
              "返回"
            ),
            React.createElement("span", { style: { fontSize: "0.96rem", fontWeight: 800, color: "#4E453D" } }, "百菌藏宝柜"),
            React.createElement(
              "span",
              { style: { fontSize: "0.7rem", padding: "2px 7px", borderRadius: 999, background: "#EEF6F0", color: "#3B6047", fontWeight: 800 } },
              "第 " + game.level + " 关"
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "span",
              {
                style: Object.assign({}, pillStyle, {
                  cursor: "default",
                  background: inFever ? "#E3F6EC" : game.timeLeft <= 25 ? "#FDEBE8" : "#FFF7E8",
                  borderColor: inFever ? "#7EC29E" : game.timeLeft <= 25 ? "#E8A69B" : "#ECD4A6",
                  color: inFever ? "#1F6B48" : game.timeLeft <= 25 ? "#B83B2E" : "#965A26"
                })
              },
              React.createElement(CIcon, { name: "clock", size: 12, color: inFever ? "#1F6B48" : game.timeLeft <= 25 ? "#B83B2E" : "#965A26" }),
              inFever ? "清风 " + game.feverLeft + "s" : formatClock(game.timeLeft)
            ),
            React.createElement(
              "button",
              { onClick: function () { setShowDex(true); }, style: Object.assign({}, pillStyle, { color: "#3B6047", background: "#EEF6F0", borderColor: "#C4E2CE" }) },
              React.createElement(CIcon, { name: "book", size: 12, color: "#3B6047" }),
              discoveredCount + "/" + Rules.MUSHROOM_CATALOG.length
            ),
            React.createElement(
              "button",
              { onClick: function () { setMuted(function (m) { return !m; }); }, style: Object.assign({}, pillStyle, { padding: "5px 7px" }) },
              React.createElement(CIcon, { name: muted ? "soundOff" : "soundOn", size: 13, color: "#5C4E42" })
            ),
            React.createElement(
              "button",
              { onClick: function () { setShowRules(true); }, style: Object.assign({}, pillStyle, { color: "#965A26" }) },
              "规则"
            )
          )
        ),

        // Row 2：名士 + 纯净 + 得分/连击果冻胶囊
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "button",
              {
                onClick: function () { setShowCharModal(true); },
                style: Object.assign({}, pillStyle, { padding: "2px 8px 2px 3px", maxWidth: 124, overflow: "hidden" })
              },
              React.createElement(CharAvatar, { charObj: selectedChar, xiuyiMap: xiuyiMap, size: 19 }),
              React.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, selectedChar ? selectedChar.name : "选名士")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setPureMode(function (p) {
                    var n = !p;
                    try { localStorage.setItem(PURE_STORAGE_KEY, n ? "1" : "0"); } catch (_) {}
                    if (n) setBubble("");
                    return n;
                  });
                },
                style: Object.assign({}, pillStyle, {
                  background: pureMode ? "#4E453D" : "rgba(255,255,255,0.9)",
                  color: pureMode ? "#FFFDF9" : "#5C4E42",
                  borderColor: pureMode ? "#4E453D" : "rgba(214, 195, 174, 0.65)",
                  fontSize: "0.7rem",
                  padding: "3px 8px"
                })
              },
              pureMode ? "纯净·开" : "纯净"
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            game.combo >= 2 &&
              React.createElement(
                "span",
                {
                  style: {
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: comboStyle.bg,
                    border: "1px solid " + comboStyle.border,
                    color: comboStyle.color,
                    fontSize: "0.72rem",
                    fontWeight: 800
                  }
                },
                "连消 ×" + game.combo
              ),
            React.createElement(
              "span",
              { style: { fontSize: "0.74rem", fontWeight: 800, color: "#6A5A4A" } },
              "进度 " + game.clearedTrios + "/" + game.totalTrios + " · " + game.score + "分"
            )
          )
        )
      ),

      // ==================== 2. 气泡/轻提示条 ====================
      React.createElement(
        "div",
        { style: { padding: "6px 12px 2px", flexShrink: 0 } },
        React.createElement(
          "div",
          {
            style: {
              background: deadlocked ? "#FDEBE8" : "rgba(255, 255, 255, 0.85)",
              border: "1px solid " + (deadlocked ? "#E5A095" : "rgba(220, 200, 180, 0.5)"),
              borderRadius: 12,
              padding: "5px 10px",
              fontSize: "0.74rem",
              color: deadlocked ? "#A83B2E" : "#6A5A4A",
              textAlign: "center",
              fontWeight: deadlocked ? 700 : 500
            }
          },
          toast || (deadlocked ? "前排全部占满！请点击下方「洗牌」或「撤回」破局" : !pureMode && bubble ? ((selectedChar && selectedChar.name) || "名士") + "：" + bubble : "拖动或点选蘑菇放进空位，同格前排凑齐 3 枚即消")
        )
      ),

      // ==================== 3. 3×3 果冻莫兰迪景深藏宝柜 ====================
      React.createElement(
        "div",
        { style: { flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "6px 10px", position: "relative" } },
        React.createElement(
          "div",
          {
            style: {
              width: "100%",
              maxWidth: 436,
              background: inFever ? "linear-gradient(180deg, #E2F4EA 0%, #D5ECE0 100%)" : "linear-gradient(180deg, #EFE5D9 0%, #E7DACE 100%)",
              borderRadius: 18,
              padding: 6,
              boxShadow: inFever
                ? "0 0 22px rgba(78, 154, 110, 0.34), inset 0 2px 5px rgba(255, 255, 255, 0.88)"
                : "0 10px 28px rgba(120, 95, 75, 0.13), inset 0 2px 5px rgba(255, 255, 255, 0.8)",
              border: "1.5px solid " + (inFever ? "#88C9A4" : "rgba(255, 255, 255, 0.85)"),
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 5
            }
          },
          game.shelves.map(function (row, r) {
            return row.map(function (cell, c) {
              var front = (cell && cell[0]) || [];
              var back = (cell && cell[1]) || [];
              var backFog = (game.fogShelves && game.fogShelves[r] && game.fogShelves[r][c] && game.fogShelves[r][c][1]) || [];
              var sealNeed = (game.seals && game.seals[r] && game.seals[r][c]) || 0;
              var isSealed = sealNeed > 0;
              var depthCount = cell ? cell.length : 0;
              var canDrop = !isSealed && front.length < 3;
              var isHover = hoverCell && hoverCell.r === r && hoverCell.c === c && canDrop;
              var isTargetReady = selected && (selected.r !== r || selected.c !== c) && canDrop;
              var cellBursts = bursts.filter(function (b) {
                return b.r === r && b.c === c;
              });

              return React.createElement(
                "div",
                {
                  key: r + "_" + c,
                  ref: function (el) {
                    cellRefs.current[r + "_" + c] = el;
                  },
                  onClick: function () {
                    handleCellClick(r, c);
                  },
                  style: {
                    position: "relative",
                    height: 122,
                    borderRadius: 14,
                    background: isHover
                      ? "linear-gradient(180deg, #E6F4EC 0%, #FFFFFF 100%)"
                      : "linear-gradient(180deg, #F6EFE7 0%, #FFFFFF 100%)",
                    border: isHover
                      ? "2px dashed #4E9A6E"
                      : isTargetReady
                        ? "1.5px dashed rgba(95, 160, 120, 0.55)"
                        : "1.5px solid rgba(255, 255, 255, 0.92)",
                    boxShadow: "inset 0 3px 8px rgba(135, 110, 88, 0.08), 0 2px 6px rgba(120, 95, 75, 0.06)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "flex-end",
                    padding: "2px 2px 6px",
                    overflow: "hidden",
                    cursor: isTargetReady ? "pointer" : "default",
                    transition: "background 0.14s ease, border-color 0.14s ease"
                  }
                },
                // 左上角剩余纵深层数指示点
                depthCount > 1 &&
                  React.createElement(
                    "div",
                    { style: { position: "absolute", top: 5, left: 6, display: "flex", gap: 2.5, zIndex: 1 } },
                    Array.from({ length: Math.min(5, depthCount - 1) }).map(function (_, di) {
                      return React.createElement("span", {
                        key: di,
                        style: { width: 5, height: 5, borderRadius: "50%", background: "#C9B6A2" }
                      });
                    })
                  ),

                // 后排景深预览（暗影微缩，放大补偿透明留白）
                back.length > 0 &&
                  React.createElement(
                    "div",
                    {
                      style: {
                        position: "absolute",
                        left: 2,
                        right: 2,
                        bottom: 34,
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "space-around",
                        opacity: 0.42,
                        filter: "saturate(0.6) brightness(0.92)",
                        pointerEvents: "none",
                        zIndex: 1
                      }
                    },
                    back.map(function (bid, bi) {
                      var isFogged = !!backFog[bi];
                      if (isFogged) {
                        return React.createElement(
                          "div",
                          {
                            key: bi,
                            style: {
                              width: 30,
                              height: 30,
                              borderRadius: "50%",
                              background: "rgba(215, 206, 196, 0.75)",
                              border: "1px dashed #B5A798",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "0.74rem",
                              fontWeight: 800,
                              color: "#7E7164"
                            }
                          },
                          "?"
                        );
                      }
                      var bm = Rules.MUSHROOM_MAP[bid];
                      return bm
                        ? React.createElement("img", {
                            key: bi,
                            src: bm.src,
                            alt: bm.name,
                            draggable: false,
                            style: { width: 42, height: 48, objectFit: "contain", transform: "scale(1.48)", transformOrigin: "center bottom" }
                          })
                        : null;
                    })
                  ),

                // 前排可交互蘑菇（最多 3 个，饱满放大）
                React.createElement(
                  "div",
                  {
                    style: {
                      position: "relative",
                      zIndex: 3,
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      alignItems: "end",
                      justifyItems: "center",
                      gap: 0,
                      width: "100%"
                    }
                  },
                  [0, 1, 2].map(function (slotIdx) {
                    var itemId = front[slotIdx];
                    if (!itemId) {
                      return React.createElement("div", {
                        key: slotIdx,
                        style: { width: "100%", height: 74 }
                      });
                    }
                    var mush = Rules.MUSHROOM_MAP[itemId];
                    var isSel = selected && selected.r === r && selected.c === c && selected.idx === slotIdx;
                    var isBeingDragged = drag && drag.moved && drag.sr === r && drag.sc === c && drag.sIdx === slotIdx;
                    return React.createElement(
                      "div",
                      {
                        key: slotIdx + "_" + itemId,
                        onPointerDown: function (e) {
                          handleItemPointerDown(e, r, c, slotIdx, itemId);
                        },
                        style: {
                          width: "100%",
                          height: 74,
                          display: "flex",
                          alignItems: "flex-end",
                          justifyContent: "center",
                          cursor: "grab",
                          overflow: "visible",
                          opacity: isBeingDragged ? 0.22 : 1,
                          transform: isSel ? "translateY(-8px) scale(1.12)" : "scale(1)",
                          filter: isSel ? "drop-shadow(0 6px 8px rgba(59, 96, 71, 0.35))" : "drop-shadow(0 2px 3px rgba(80, 60, 40, 0.16))",
                          transition: "transform 0.14s ease"
                        }
                      },
                      mush &&
                        React.createElement("img", {
                          src: mush.src,
                          alt: mush.name,
                          draggable: false,
                          style: {
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            transform: "scale(1.85)",
                            transformOrigin: "center 82%",
                            pointerEvents: "none"
                          }
                        })
                    );
                  })
                ),

                // 底部莫兰迪柔和木搁板
                React.createElement("div", {
                  style: {
                    position: "absolute",
                    left: 4,
                    right: 4,
                    bottom: 3,
                    height: 6,
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #E5D7C8 0%, #D9C8B6 50%, #E5D7C8 100%)",
                    zIndex: 2
                  }
                }),

                // 封条藏宝格遮罩（第 6 关起）
                isSealed &&
                  React.createElement(
                    "div",
                    {
                      onClick: function (e) {
                        e.stopPropagation();
                        showToast("封条藏宝格：在其他格再消 " + sealNeed + " 组即可解封");
                      },
                      style: {
                        position: "absolute",
                        inset: 0,
                        zIndex: 5,
                        background: "rgba(248, 240, 226, 0.78)",
                        backdropFilter: "blur(2px)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4
                      }
                    },
                    React.createElement(
                      "div",
                      {
                        style: {
                          width: "100%",
                          padding: "4px 6px",
                          background: "linear-gradient(90deg, #F5E2B8 0%, #EBD094 50%, #F5E2B8 100%)",
                          borderTop: "1px solid #D9B770",
                          borderBottom: "1px solid #D9B770",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 4,
                          color: "#7B5114",
                          fontSize: "0.7rem",
                          fontWeight: 800
                        }
                      },
                      React.createElement(CIcon, { name: "lock", size: 12, color: "#7B5114" }),
                      React.createElement("span", null, "消" + sealNeed + "组解封")
                    )
                  ),

                // 消除爆星纯矢量光晕层
                cellBursts.length > 0 &&
                  React.createElement(
                    "div",
                    {
                      style: {
                        position: "absolute",
                        inset: 0,
                        zIndex: 6,
                        pointerEvents: "none",
                        background: "radial-gradient(circle, rgba(255,244,210,0.85) 0%, rgba(255,255,255,0) 70%)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6
                      }
                    },
                    React.createElement(CIcon, { name: "spark", size: 22, color: cellBursts[0].color, filled: true }),
                    React.createElement(CIcon, { name: "spark", size: 16, color: "#D9A441", filled: true })
                  )
              );
            });
          })
        ),

        // 胜利 / 失败结算浮层
        (game.status === "won" || game.status === "lost") &&
          React.createElement(
            "div",
            {
              style: {
                position: "absolute",
                inset: 0,
                zIndex: 40,
                background: "rgba(78, 69, 61, 0.42)",
                backdropFilter: "blur(4px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 18
              }
            },
            React.createElement(
              "div",
              {
                style: {
                  width: "100%",
                  maxWidth: 320,
                  background: "#FFFDF9",
                  borderRadius: 20,
                  border: "1.5px solid #EADFD3",
                  padding: "20px 18px",
                  textAlign: "center",
                  boxShadow: "0 14px 36px rgba(78, 69, 61, 0.22)"
                }
              },
              React.createElement(
                "div",
                { style: { fontSize: "1.18rem", fontWeight: 800, color: game.status === "won" ? "#3B6047" : "#A5462D" } },
                game.status === "won" ? "第 " + game.level + " 关 · 满柜归置大捷" : "时辰已到 · 柜尚未清"
              ),
              game.status === "won" &&
                winInfo &&
                React.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "center", gap: 4, marginTop: 8 } },
                  [1, 2, 3].map(function (st) {
                    return React.createElement(CIcon, { key: st, name: "star", size: 20, color: st <= winInfo.stars ? "#D99B26" : "#DDD3C7", filled: st <= winInfo.stars });
                  })
                ),
              React.createElement(
                "div",
                { style: { fontSize: "0.8rem", color: "#7B6B5C", marginTop: 8 } },
                "得分 " + game.score + " · 最高连消 ×" + Math.max(1, game.bestCombo) + " · 剩余 " + formatClock(game.timeLeft)
              ),
              game.status === "won" &&
                winInfo &&
                winInfo.coins > 0 &&
                React.createElement(
                  "div",
                  {
                    style: {
                      marginTop: 10,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 12px",
                      borderRadius: 999,
                      background: "#FFF7E8",
                      border: "1px solid #F0D5A8",
                      color: "#965A26",
                      fontSize: "0.78rem",
                      fontWeight: 800
                    }
                  },
                  React.createElement(CIcon, { name: "coin", size: 13, color: "#965A26" }),
                  "赏金 +" + winInfo.coins + " 铢已入账金库与收支明细"
                ),
              React.createElement(
                "div",
                { style: { display: "flex", gap: 8, marginTop: 16 } },
                React.createElement(
                  "button",
                  {
                    onClick: function () { startLevel(game.level); },
                    style: { flex: 1, padding: "9px", borderRadius: 999, background: "#FAF6F0", border: "1px solid #DFD2C4", color: "#5C4E42", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }
                  },
                  "重玩本关"
                ),
                game.status === "won" &&
                  React.createElement(
                    "button",
                    {
                      onClick: function () { startLevel(game.level + 1); },
                      style: { flex: 1.3, padding: "9px", borderRadius: 999, background: "linear-gradient(135deg, #4E8B63 0%, #3B6E4D 100%)", border: "none", color: "#FFF", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }
                    },
                    "下一关（第 " + (game.level + 1) + " 关）"
                  )
              )
            )
          )
      ),

      // ==================== 4. 底部 4 件破局道具栏 ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 12px max(12px, env(safe-area-inset-bottom))",
            background: "rgba(255, 255, 255, 0.88)",
            borderTop: "1px solid rgba(220, 200, 180, 0.45)",
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 7,
            flexShrink: 0
          }
        },
        [
          {
            id: "undo",
            label: "撤回",
            count: game.tools.undo,
            icon: "undo",
            bg: "#EBF4FC",
            color: "#345A7E",
            border: "#C4DEF3",
            onClick: function () {
              var r = Rules.applyToolUndo(game);
              if (r.ok) {
                setSelected(null);
                setGame(r.state);
                playCabSfx("pick", muted);
              } else {
                showToast(r.reason);
              }
            }
          },
          {
            id: "shuffle",
            label: "洗牌",
            count: game.tools.shuffle,
            icon: "shuffle",
            bg: deadlocked ? "#FDEBE8" : "#F4ECFE",
            color: deadlocked ? "#A83B2E" : "#68409A",
            border: deadlocked ? "#E5A095" : "#DBC7F4",
            onClick: function () {
              var r = Rules.applyToolShuffle(game);
              if (r.ok) {
                setSelected(null);
                setGame(r.state);
                playCabSfx("drop", muted);
                showToast("已重新洗牌归置！");
              } else {
                showToast(r.reason);
              }
            }
          },
          {
            id: "auto",
            label: "速消",
            count: game.tools.autoMatch,
            icon: "spark",
            bg: "#EEF6F0",
            color: "#3B6047",
            border: "#C4E2CE",
            onClick: function () {
              var r = Rules.applyToolAutoMatch(game);
              if (r.ok) {
                setSelected(null);
                setGame(r.state);
                if (r.matchedItemId && typeof Rules.recordDiscovered === "function") {
                  setArchive(function (prevArch) {
                    return Rules.recordDiscovered(prevArch, r.matchedItemId);
                  });
                }
                playCabSfx("match", muted, 2);
                showToast(r.unsealedCells && r.unsealedCells.length ? "速消破封！新藏宝格已释放" : "已打包速消 1 组同款蘑菇！");
              } else {
                showToast(r.reason);
              }
            }
          },
          {
            id: "time",
            label: "+30秒",
            count: game.tools.addTime,
            icon: "clock",
            bg: "#FFF7E8",
            color: "#965A26",
            border: "#F0D5A8",
            onClick: function () {
              var r = Rules.applyToolAddTime(game);
              if (r.ok) {
                setGame(r.state);
                playCabSfx("pick", muted);
                showToast("倒计时已延长 30 秒！");
              } else {
                showToast(r.reason);
              }
            }
          }
        ].map(function (tb) {
          var disabled = tb.count <= 0 || game.status !== "playing";
          return React.createElement(
            "button",
            {
              key: tb.id,
              disabled: disabled,
              onClick: tb.onClick,
              style: {
                padding: "8px 4px",
                borderRadius: 12,
                background: disabled ? "#F2EDE7" : tb.bg,
                border: "1.5px solid " + (disabled ? "#E2D9CF" : tb.border),
                color: disabled ? "#B2A699" : tb.color,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                fontSize: "0.73rem",
                fontWeight: 800,
                cursor: disabled ? "default" : "pointer"
              }
            },
            React.createElement(
              "div",
              { style: { display: "inline-flex", alignItems: "center", gap: 3 } },
              React.createElement(CIcon, { name: tb.icon, size: 13, color: disabled ? "#B2A699" : tb.color }),
              React.createElement("span", null, tb.label)
            ),
            React.createElement("span", { style: { fontSize: "0.66rem", opacity: 0.85 } }, "余 " + tb.count)
          );
        })
      ),

      // 悬浮跟手拖拽镜像
      draggingMush &&
        React.createElement(
          "div",
          {
            style: {
              position: "fixed",
              left: drag.x,
              top: drag.y,
              transform: "translate(-50%, -60%) scale(1.22)",
              pointerEvents: "none",
              zIndex: 999,
              filter: "drop-shadow(0 10px 14px rgba(78, 69, 61, 0.28))"
            }
          },
          React.createElement("img", { src: draggingMush.src, alt: draggingMush.name, style: { width: 78, height: 78, objectFit: "contain", transform: "scale(1.65)" } })
        ),

      // ==================== 5. 规则弹窗 ====================
      showRules &&
        React.createElement(
          "div",
          {
            onClick: function () { setShowRules(false); },
            style: { position: "absolute", inset: 0, zIndex: 60, background: "rgba(78, 69, 61, 0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: { width: "100%", maxWidth: 350, background: "#FFFDF9", borderRadius: 18, border: "1.5px solid #EADFD3", overflow: "hidden" }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #EFE5D9", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4E453D", fontSize: "0.92rem" } }, "百菌藏宝柜 · 玩法说明"),
              React.createElement("button", { onClick: function () { setShowRules(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) }, React.createElement(CIcon, { name: "close", size: 14, color: "#5C4E42" }))
            ),
            React.createElement(
              "div",
              { style: { padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8, fontSize: "0.78rem", color: "#5C4E42", lineHeight: 1.58 } },
              React.createElement("div", null, "1. 拖拽或点选任意藏宝格前排的蘑菇，移入另一个未满 3 枚的格子前排。"),
              React.createElement("div", null, "2. 同一格前排凑齐 3 枚完全相同的蘑菇即触发闪光消除与连消加分，后排暗影中的珍菌会自动前推补位。"),
              React.createElement("div", null, "3. 若某格前排被手动全部搬空，后排也会立刻向前推出，可借此腾挪布局。"),
              React.createElement("div", null, "4. 高阶递进机制：第 6 关起出现「封条藏宝格」（他格消满指定组数即解封）；第 8 关起后排出现「雾霭盲菌」（推至前排自动雾散显形）；第 10 关起连消 ≥ ×3 触发 8 秒「清风时刻」（倒计时暂停 + 得分翻倍）。"),
              React.createElement("div", null, "5. 每次三消都会永久点亮「百菌图鉴」（共 100 种零撞脸全菌族蘑菇），通关赏金自动入账「隐私与安全 - 我的金库」。")
            )
          )
        ),

      // ==================== 5B. 百菌图鉴收集弹窗（100 种按需懒加载） ====================
      showDex &&
        React.createElement(
          "div",
          {
            onClick: function () { setShowDex(false); },
            style: { position: "absolute", inset: 0, zIndex: 62, background: "rgba(78, 69, 61, 0.48)", display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: {
                width: "100%",
                maxWidth: 380,
                maxHeight: "82%",
                background: "#FFFDF9",
                borderRadius: 18,
                border: "1.5px solid #EADFD3",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #EFE5D9", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement(
                "div",
                null,
                React.createElement("strong", { style: { color: "#3B6047", fontSize: "0.94rem" } }, "百菌总图鉴"),
                React.createElement("span", { style: { fontSize: "0.74rem", color: "#8C7A68", marginLeft: 8 } }, "已收录 " + discoveredCount + " / " + Rules.MUSHROOM_CATALOG.length + " 种")
              ),
              React.createElement("button", { onClick: function () { setShowDex(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) }, React.createElement(CIcon, { name: "close", size: 14, color: "#5C4E42" }))
            ),
            React.createElement(
              "div",
              { style: { padding: 10, overflowY: "auto", touchAction: "pan-y", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7 } },
              Rules.MUSHROOM_CATALOG.map(function (m) {
                var got = !!(archive && archive.discovered && archive.discovered[m.id]);
                return React.createElement(
                  "div",
                  {
                    key: m.id,
                    style: {
                      background: got ? "#FAF6F0" : "#F3EFEA",
                      border: "1px solid " + (got ? "#DFD2C2" : "#E7E0D7"),
                      borderRadius: 11,
                      padding: "6px 4px",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 3
                    }
                  },
                  React.createElement("img", {
                    src: m.src,
                    alt: got ? m.name : "未收录",
                    loading: "lazy",
                    draggable: false,
                    style: {
                      width: 44,
                      height: 44,
                      objectFit: "contain",
                      transform: "scale(1.4)",
                      filter: got ? "none" : "brightness(0.15) opacity(0.18)"
                    }
                  }),
                  React.createElement(
                    "div",
                    { style: { fontSize: "0.62rem", fontWeight: 700, color: got ? "#5C4E42" : "#A69B8F", textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", width: "100%" } },
                    got ? m.name : "???"
                  )
                );
              })
            )
          )
        ),

      // ==================== 6. 名士选择抽屉 ====================
      showCharModal &&
        React.createElement(
          "div",
          {
            onClick: function () { setShowCharModal(false); },
            style: { position: "absolute", inset: 0, zIndex: 60, background: "rgba(78, 69, 61, 0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) { e.stopPropagation(); },
              style: { width: "100%", maxHeight: "62%", background: "#FFFDF9", borderRadius: "18px 18px 0 0", borderTop: "1.5px solid #EADFD3", display: "flex", flexDirection: "column" }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #EFE5D9", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4E453D", fontSize: "0.9rem" } }, "选择陪玩名士"),
              React.createElement("button", { onClick: function () { setShowCharModal(false); }, style: Object.assign({}, pillStyle, { padding: "3px 6px" }) }, React.createElement(CIcon, { name: "close", size: 14, color: "#5C4E42" }))
            ),
            React.createElement(
              "div",
              { style: { padding: 12, overflowY: "auto", touchAction: "pan-y", display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 } },
              chars.map(function (c) {
                var active = selectedChar && String(selectedChar.id) === String(c.id);
                return React.createElement(
                  "button",
                  {
                    key: c.id,
                    onClick: function () {
                      setSelectedChar(c);
                      try { localStorage.setItem(CHAR_STORAGE_KEY, String(c.id)); } catch (_) {}
                      setShowCharModal(false);
                    },
                    style: {
                      display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 12,
                      background: active ? "#EEF6F0" : "#FAF6F0", border: "1.5px solid " + (active ? "#5FA078" : "#EADFD3"),
                      cursor: "pointer", textAlign: "left"
                    }
                  },
                  React.createElement(CharAvatar, { charObj: c, xiuyiMap: xiuyiMap, size: 28 }),
                  React.createElement("span", { style: { fontSize: "0.82rem", fontWeight: 700, color: "#4E453D", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.name)
                );
              })
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    MushroomCabinetPage: MushroomCabinetPage
  };
});
