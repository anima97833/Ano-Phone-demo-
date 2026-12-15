/**
 * Milvus/match3_mushroom_ui_engine.js
 * 「广陵消消 · 躬耕菌林」移动端三消 UI、滑屏交换、章节地图、名士陪玩与金库结算引擎
 * 依赖：window.Match3MushroomRulesEngine (Milvus/match3_mushroom_rules_engine.js)
 * 规范：
 *   - 0 Emoji（全手绘极简矢量 SVG + 躬耕南阳高清无底蘑菇 PNG）
 *   - 单列防遮挡移动端 HUD（han-minigame-mobile-hud）
 *   - 标准单人名士过滤与头像组件复用（han-avatar-delivery）
 *   - 100% 兼容原有 milvus_match3_chat_db 对话存档与金库幂等结算
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Match3MushroomUIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var PROGRESS_STORAGE_KEY = "milvus_match3_progress_v2";
  var PURE_MODE_STORAGE_KEY = "milvus_match3_pure_mode";
  var CHAR_STORAGE_KEY = "milvus_match3_char_id";

  // =========================================================================
  // 1. 兼容原有 milvus_match3_chat_db (IndexedDB)
  // =========================================================================
  var Match3ChatDB = {
    dbName: "milvus_match3_chat_db",
    dbVersion: 1,
    db: null,
    getDB: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (self.db) return resolve(self.db);
        if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
        var req = indexedDB.open(self.dbName, self.dbVersion);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains("chats")) {
            db.createObjectStore("chats", { keyPath: "charId" });
          }
        };
        req.onsuccess = function (e) {
          self.db = e.target.result;
          resolve(self.db);
        };
        req.onerror = function (e) {
          reject(e);
        };
      });
    },
    getMessages: async function (charId) {
      if (!charId) return [];
      try {
        var db = await this.getDB();
        return new Promise(function (resolve) {
          var tx = db.transaction("chats", "readonly");
          var req = tx.objectStore("chats").get(String(charId));
          req.onsuccess = function () {
            resolve((req.result && req.result.messages) || []);
          };
          req.onerror = function () {
            resolve([]);
          };
        });
      } catch (_) {
        return [];
      }
    },
    saveMessage: async function (charId, message) {
      if (!charId) return false;
      try {
        var db = await this.getDB();
        var msgs = await this.getMessages(charId);
        msgs.push(message);
        if (msgs.length > 60) msgs = msgs.slice(-60);
        return new Promise(function (resolve) {
          var tx = db.transaction("chats", "readwrite");
          tx.objectStore("chats").put({ charId: String(charId), messages: msgs });
          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            resolve(false);
          };
        });
      } catch (_) {
        return false;
      }
    }
  };

  // =========================================================================
  // 2. han-avatar-delivery 标准过滤与存档读取
  // =========================================================================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function loadProgress() {
    try {
      var parsed = JSON.parse(localStorage.getItem(PROGRESS_STORAGE_KEY) || "{}");
      return {
        maxUnlocked: Math.max(1, parseInt(parsed.maxUnlocked || 1, 10) || 1),
        stars: parsed.stars || {}
      };
    } catch (_) {
      return { maxUnlocked: 1, stars: {} };
    }
  }

  function saveProgress(prog) {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(prog));
    } catch (_) {}
  }

  function loadXiuyiMap() {
    try {
      return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}");
    } catch (_) {
      return {};
    }
  }

  // =========================================================================
  // 3. WebAudio 清脆消消音效
  // =========================================================================
  function playMatch3Sfx(type, combo, muted) {
    if (muted) return;
    try {
      var AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return;
      if (!root._match3MushroomAudioCtx) root._match3MushroomAudioCtx = new AudioCtx();
      var ctx = root._match3MushroomAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      var pitch = 1 + Math.min(8, Math.max(0, (combo || 1) - 1)) * 0.1;

      if (type === "pop") {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(480 * pitch, now);
        o.frequency.exponentialRampToValueAtTime(760 * pitch, now + 0.09);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now);
        o.stop(now + 0.1);
      } else if (type === "blast") {
        [360, 540, 720].forEach(function (f, i) {
          var o2 = ctx.createOscillator();
          var g2 = ctx.createGain();
          o2.type = "sine";
          o2.frequency.setValueAtTime(f, now + i * 0.04);
          o2.frequency.exponentialRampToValueAtTime(f * 1.45, now + i * 0.04 + 0.14);
          g2.gain.setValueAtTime(0.16, now + i * 0.04);
          g2.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.14);
          o2.connect(g2);
          g2.connect(ctx.destination);
          o2.start(now + i * 0.04);
          o2.stop(now + i * 0.04 + 0.15);
        });
      } else if (type === "win") {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
          var o3 = ctx.createOscillator();
          var g3 = ctx.createGain();
          o3.type = "triangle";
          o3.frequency.setValueAtTime(f, now + i * 0.08);
          g3.gain.setValueAtTime(0.18, now + i * 0.08);
          g3.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.22);
          o3.connect(g3);
          g3.connect(ctx.destination);
          o3.start(now + i * 0.08);
          o3.stop(now + i * 0.08 + 0.23);
        });
      } else if (type === "swap") {
        var o4 = ctx.createOscillator();
        var g4 = ctx.createGain();
        o4.type = "sine";
        o4.frequency.setValueAtTime(340, now);
        o4.frequency.exponentialRampToValueAtTime(460, now + 0.055);
        g4.gain.setValueAtTime(0.1, now);
        g4.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        o4.connect(g4);
        g4.connect(ctx.destination);
        o4.start(now);
        o4.stop(now + 0.06);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 4. 手绘矢量 SVG 图标集（0 Emoji）
  // =========================================================================
  function M3Icon(props) {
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
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "map":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" }),
          React.createElement("line", { x1: "9", y1: "3", x2: "9", y2: "18" }),
          React.createElement("line", { x1: "15", y1: "6", x2: "15", y2: "21" })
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
      case "hoe":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 20L15 9" }),
          React.createElement("path", { d: "M12 6l6 6-3 3" }),
          React.createElement("path", { d: "M14 4l6 6" })
        );
      case "shuffle":
        return React.createElement(
          "svg",
          base,
          React.createElement("polyline", { points: "16 3 21 3 21 8" }),
          React.createElement("line", { x1: "4", y1: "20", x2: "21", y2: "3" }),
          React.createElement("polyline", { points: "21 16 21 21 16 21" }),
          React.createElement("line", { x1: "15", y1: "15", x2: "21", y2: "21" }),
          React.createElement("line", { x1: "4", y1: "4", x2: "9", y2: "9" })
        );
      case "boost":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("line", { x1: "12", y1: "8", x2: "12", y2: "16" }),
          React.createElement("line", { x1: "8", y1: "12", x2: "16", y2: "12" })
        );
      case "chat":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" })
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
      case "refresh":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
          React.createElement("polyline", { points: "21 3 21 9 15 9" })
        );
      case "close":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
          React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
        );
      case "check":
        return React.createElement("svg", base, React.createElement("polyline", { points: "20 6 9 17 4 12" }));
      case "coin":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("rect", { x: "9", y: "9", width: "6", height: "6", rx: "0.8" })
        );
      case "crate":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "4", width: "16", height: "16", rx: "2" }),
          React.createElement("line", { x1: "4", y1: "12", x2: "20", y2: "12" }),
          React.createElement("line", { x1: "12", y1: "4", x2: "12", y2: "20" })
        );
      case "moss":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "4", width: "16", height: "16", rx: "3", fill: "rgba(96, 152, 118, 0.28)" }),
          React.createElement("path", { d: "M8 14c1-2 2.5-3 4-3s3 1 4 3" })
        );
      case "vine":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 20L20 4" }),
          React.createElement("path", { d: "M4 4l16 16" })
        );
      case "send":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "22", y1: "2", x2: "11", y2: "13" }),
          React.createElement("polygon", { points: "22 2 15 22 11 13 2 9 22 2" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // =========================================================================
  // 5. 主页面 React 组件：Match3MushroomPage
  // =========================================================================
  function Match3MushroomPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var Rules = root.Match3MushroomRulesEngine;
    var SPECIAL = Rules ? Rules.SPECIAL : { NONE: 0, LINE_H: 1, LINE_V: 2, BOMB: 3, RAINBOW: 4 };

    var _progress = useState(loadProgress);
    var progress = _progress[0];
    var setProgress = _progress[1];

    var _levelNum = useState(function () {
      return Math.min(12, loadProgress().maxUnlocked || 1);
    });
    var levelNum = _levelNum[0];
    var setLevelNum = _levelNum[1];

    var _state = useState(function () {
      return Rules ? Rules.createMatchState(Math.min(12, loadProgress().maxUnlocked || 1)) : null;
    });
    var state = _state[0];
    var setState = _state[1];

    var _selectedCell = useState(null); // { r, c }
    var selectedCell = _selectedCell[0];
    var setSelectedCell = _selectedCell[1];

    var _hoeActive = useState(false);
    var hoeActive = _hoeActive[0];
    var setHoeActive = _hoeActive[1];

    var _hintPair = useState(null); // { r1, c1, r2, c2 }
    var hintPair = _hintPair[0];
    var setHintPair = _hintPair[1];

    var _isResolving = useState(false);
    var isResolving = _isResolving[0];
    var setIsResolving = _isResolving[1];

    var _muted = useState(false);
    var muted = _muted[0];
    var setMuted = _muted[1];

    var _pureMode = useState(function () {
      try {
        return localStorage.getItem(PURE_MODE_STORAGE_KEY) === "1";
      } catch (_) {
        return false;
      }
    });
    var pureMode = _pureMode[0];
    var setPureMode = _pureMode[1];
    var pureModeRef = useRef(pureMode);
    pureModeRef.current = pureMode;

    var _earnedCoins = useState(0);
    var earnedCoins = _earnedCoins[0];
    var setEarnedCoins = _earnedCoins[1];

    // 名士陪玩状态
    var _availableChars = useState([]);
    var availableChars = _availableChars[0];
    var setAvailableChars = _availableChars[1];

    var _selectedChar = useState(null);
    var selectedChar = _selectedChar[0];
    var setSelectedChar = _selectedChar[1];

    var _bubble = useState(null);
    var bubble = _bubble[0];
    var setBubble = _bubble[1];

    var _chatHistory = useState([]);
    var chatHistory = _chatHistory[0];
    var setChatHistory = _chatHistory[1];

    var _chatInput = useState("");
    var chatInput = _chatInput[0];
    var setChatInput = _chatInput[1];

    var _isChatting = useState(false);
    var isChatting = _isChatting[0];
    var setIsChatting = _isChatting[1];

    // 抽屉弹窗
    var _showMapModal = useState(false);
    var showMapModal = _showMapModal[0];
    var setShowMapModal = _showMapModal[1];

    var _showCharModal = useState(false);
    var showCharModal = _showCharModal[0];
    var setShowCharModal = _showCharModal[1];

    var _showChatModal = useState(false);
    var showChatModal = _showChatModal[0];
    var setShowChatModal = _showChatModal[1];

    var _showRulesModal = useState(false);
    var showRulesModal = _showRulesModal[0];
    var setShowRulesModal = _showRulesModal[1];

    var epochRef = useRef(1);
    var awardedEpochRef = useRef(0);
    var swipeRef = useRef(null);
    var idleTimerRef = useRef(null);
    var cascadeTimerRef = useRef(null);
    var xiuyiMap = useMemo(loadXiuyiMap, []);

    var levelCfg = useMemo(function () {
      return Rules ? Rules.getLevelConfig(levelNum) : null;
    }, [Rules, levelNum]);

    var theme = useMemo(function () {
      return Rules ? Rules.getThemeForLevel(levelNum) : null;
    }, [Rules, levelNum]);

    // 1. 预加载本关蘑菇 PNG + 幼菌.png 防闪烁
    useEffect(function () {
      if (!theme || typeof Image === "undefined") return;
      theme.mushrooms.forEach(function (m) {
        var img = new Image();
        img.src = m.src;
      });
      if (Rules && Rules.RAINBOW_SRC) {
        var rb = new Image();
        rb.src = Rules.RAINBOW_SRC;
      }
    }, [theme, Rules]);

    // 2. 加载单人传讯名士（han-avatar-delivery）
    useEffect(function () {
      var alive = true;
      (async function () {
        try {
          var raw = [];
          if (root.chatCharacterStore && typeof root.chatCharacterStore.getAll === "function") {
            raw = await root.chatCharacterStore.getAll();
          } else {
            raw = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          }
          var valid = (raw || []).filter(isValidSingleCharacter);
          if (!alive) return;
          setAvailableChars(valid);
          var savedId = localStorage.getItem(CHAR_STORAGE_KEY);
          var picked = valid.find(function (c) {
            return String(c.id) === String(savedId);
          }) || valid[0];
          if (picked) setSelectedChar(picked);
        } catch (e) {
          console.error("加载广陵消消名士列表失败:", e);
        }
      })();
      return function () {
        alive = false;
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
        if (cascadeTimerRef.current) clearTimeout(cascadeTimerRef.current);
      };
    }, []);

    useEffect(function () {
      if (selectedChar && selectedChar.id) {
        Match3ChatDB.getMessages(selectedChar.id).then(function (msgs) {
          setChatHistory(msgs || []);
        });
      }
    }, [selectedChar]);

    // 3. 限时关卡倒计时
    useEffect(function () {
      if (!state || state.status !== "playing" || state.mode !== "timed") return;
      var timer = setInterval(function () {
        setState(function (prev) {
          if (!prev || prev.status !== "playing" || prev.mode !== "timed") return prev;
          var nextT = Math.max(0, prev.timeLeft - 1);
          if (nextT === 0 && !Rules.checkGoalsMet(prev)) {
            return Object.assign({}, prev, { timeLeft: 0, status: "lost", lastEvent: "时辰已到，再接再厉" });
          }
          return Object.assign({}, prev, { timeLeft: nextT });
        });
      }, 1000);
      return function () {
        clearInterval(timer);
      };
    }, [state && state.status, state && state.mode, levelNum, Rules]);

    // 4. 4 秒无操作智能提示一对可消蘑菇
    useEffect(function () {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      setHintPair(null);
      if (!state || state.status !== "playing" || isResolving || !Rules) return;
      idleTimerRef.current = setTimeout(function () {
        var moves = Rules.findValidMoves(state.board);
        if (moves && moves.length > 0) {
          setHintPair(moves[0]);
        }
      }, 4200);
      return function () {
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      };
    }, [state, isResolving, Rules]);

    // 5. 非阻塞名士欢呼/陪玩气泡（纯净模式完全静默）
    var triggerCheer = useCallback(
      function (eventDesc, epochAtCall) {
        if (pureModeRef.current || !selectedChar) return;
        var fallbacks = [
          "好一记连消！这片南阳菌林都要被楼主采空了。",
          "这朵幼菌虹光王用得妙极，满盘生辉！",
          "步数尚宽，不如留个炸弹一举震碎那排木箱。"
        ];
        if (typeof root.sendToLLM !== "function") {
          setBubble(fallbacks[Math.floor(Math.random() * fallbacks.length)]);
          return;
        }
        var profile = selectedChar.profile || {};
        var sys =
          "你正在扮演【" +
          selectedChar.name +
          "】陪伴楼主玩「广陵消消 · 躬耕南阳采菌三消」。性格：" +
          (profile.personality || "机敏") +
          "，口吻：" +
          (profile.style || "古风自然") +
          "。当前事件：" +
          eventDesc +
          "。请说一句20~42字生动自然的夸赞或打趣台词。";
        root.sendToLLM(
          [{ role: "system", content: sys }, { role: "user", content: "请说一句陪玩台词：" }],
          null,
          function (reply) {
            if (epochAtCall !== epochRef.current || pureModeRef.current) return;
            var clean = (reply || "").trim();
            if (clean) setBubble(clean);
          },
          function () {
            if (epochAtCall !== epochRef.current || pureModeRef.current) return;
            setBubble(fallbacks[Math.floor(Math.random() * fallbacks.length)]);
          }
        );
      },
      [selectedChar]
    );

    // 6. 终局幂等结算（更新关卡解锁、星级与金库赏金）
    useEffect(function () {
      if (!state || state.status === "playing" || !levelCfg) return;
      if (awardedEpochRef.current === epochRef.current) return;
      awardedEpochRef.current = epochRef.current;

      if (state.status === "won") {
        playMatch3Sfx("win", 1, muted);
        var prevProg = loadProgress();
        var oldStars = prevProg.stars[levelCfg.level] || 0;
        var isFirstClear = oldStars === 0;
        var newStars = Math.max(oldStars, state.stars || 1);
        var nextUnlocked = Math.min(12, Math.max(prevProg.maxUnlocked, levelCfg.level + 1));
        var nextProg = {
          maxUnlocked: nextUnlocked,
          stars: Object.assign({}, prevProg.stars)
        };
        nextProg.stars[levelCfg.level] = newStars;
        saveProgress(nextProg);
        setProgress(nextProg);

        var coins = isFirstClear ? levelCfg.reward : 3 + (newStars > oldStars ? 4 : 0);
        setEarnedCoins(coins);

        try {
          var rawCoins = localStorage.getItem("farm_coins");
          var cur = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
          localStorage.setItem("farm_coins", String(cur + coins));
          if (typeof root.addTransactionRecord === "function") {
            root.addTransactionRecord(
              "income",
              coins,
              "广陵消消 · 第" + levelCfg.level + "关" + (isFirstClear ? "首通" : "切磋") + "「" + levelCfg.name + "」（" + (state.stars || 1) + "星）"
            );
          } else {
            root.dispatchEvent && root.dispatchEvent(new Event("walletTransactionsUpdated"));
          }
          root.dispatchEvent && root.dispatchEvent(new Event("storage"));
        } catch (_) {}

        triggerCheer("第" + levelCfg.level + "关「" + levelCfg.name + "」以" + (state.stars || 1) + "星大捷通关！", epochRef.current);
      } else {
        setEarnedCoins(0);
      }
    }, [state, levelCfg, muted, triggerCheer]);

    // 7. 重开或切换关卡
    var startLevel = useCallback(
      function (targetLv) {
        if (!Rules) return;
        if (cascadeTimerRef.current) clearTimeout(cascadeTimerRef.current);
        epochRef.current += 1;
        setLevelNum(targetLv);
        setState(Rules.createMatchState(targetLv));
        setSelectedCell(null);
        setHoeActive(false);
        setHintPair(null);
        setIsResolving(false);
        setEarnedCoins(0);
        setShowMapModal(false);
      },
      [Rules]
    );

    // 8. 链式下落与连消动画驱动
    var runCascadeLoop = useCallback(
      function (stateAfterClear, epochNow) {
        setIsResolving(true);
        cascadeTimerRef.current = setTimeout(function () {
          if (epochNow !== epochRef.current) return;
          var grav = Rules.applyGravityAndRefill(stateAfterClear);
          setState(grav.state);
          if (grav.hasMoreMatches) {
            cascadeTimerRef.current = setTimeout(function () {
              if (epochNow !== epochRef.current) return;
              var cas = Rules.resolveCascadeStep(grav.state);
              if (cas.cleared) {
                playMatch3Sfx("pop", cas.state.combo, muted);
                setState(cas.state);
                if (cas.state.combo >= 4) {
                  triggerCheer("触发 " + cas.state.combo + " 连消采菌爆发！", epochNow);
                }
                runCascadeLoop(cas.state, epochNow);
              } else {
                var fin = Rules.finalizeTurn(grav.state);
                setState(fin.state);
                setIsResolving(false);
              }
            }, 190);
          } else {
            var fin2 = Rules.finalizeTurn(grav.state);
            setState(fin2.state);
            setIsResolving(false);
          }
        }, 170);
      },
      [Rules, muted, triggerCheer]
    );

    // 9. 执行交换
    var trySwap = useCallback(
      function (r1, c1, r2, c2) {
        if (!Rules || !state || state.status !== "playing" || isResolving) return;
        var res = Rules.performSwap(state, r1, c1, r2, c2);
        if (!res.valid) {
          playMatch3Sfx("swap", 1, muted);
          setSelectedCell(null);
          return;
        }
        setSelectedCell(null);
        setHintPair(null);
        setState(res.state);
        playMatch3Sfx(res.isComboBlast ? "blast" : "pop", 1, muted);
        if (res.isComboBlast) {
          triggerCheer(res.state.lastEvent || "双特效超级爆破！", epochRef.current);
        }
        runCascadeLoop(res.state, epochRef.current);
      },
      [Rules, state, isResolving, muted, runCascadeLoop, triggerCheer]
    );

    // 10. 单元格点击与滑动事件
    var handleCellPointerDown = function (r, c, e) {
      if (!state || state.status !== "playing" || isResolving) return;
      if (hoeActive) {
        var hRes = Rules.useToolHoe(state, r, c);
        setHoeActive(false);
        if (hRes.valid) {
          setState(hRes.state);
          playMatch3Sfx("blast", 1, muted);
          runCascadeLoop(hRes.state, epochRef.current);
        }
        return;
      }
      swipeRef.current = { r: r, c: c, x: e.clientX, y: e.clientY, swiped: false };
    };

    var handleCellPointerMove = function (e) {
      if (!swipeRef.current || swipeRef.current.swiped || isResolving) return;
      var dx = e.clientX - swipeRef.current.x;
      var dy = e.clientY - swipeRef.current.y;
      if (Math.hypot(dx, dy) < 18) return;
      swipeRef.current.swiped = true;
      var r = swipeRef.current.r;
      var c = swipeRef.current.c;
      var nr = r;
      var nc = c;
      if (Math.abs(dx) > Math.abs(dy)) nc += dx > 0 ? 1 : -1;
      else nr += dy > 0 ? 1 : -1;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        trySwap(r, c, nr, nc);
      }
    };

    var handleCellPointerUp = function (r, c) {
      var sw = swipeRef.current;
      swipeRef.current = null;
      if (hoeActive || (sw && sw.swiped) || !state || state.status !== "playing" || isResolving) return;
      if (!selectedCell) {
        if (state.board[r][c].crate === 0 && state.board[r][c].vine === 0) {
          setSelectedCell({ r: r, c: c });
          playMatch3Sfx("swap", 1, muted);
        }
        return;
      }
      if (selectedCell.r === r && selectedCell.c === c) {
        setSelectedCell(null);
        return;
      }
      if (Math.abs(selectedCell.r - r) + Math.abs(selectedCell.c - c) === 1) {
        trySwap(selectedCell.r, selectedCell.c, r, c);
      } else if (state.board[r][c].crate === 0 && state.board[r][c].vine === 0) {
        setSelectedCell({ r: r, c: c });
        playMatch3Sfx("swap", 1, muted);
      } else {
        setSelectedCell(null);
      }
    };

    // 11. 局内名士对话发送
    var handleSendChat = async function () {
      var txt = chatInput.trim();
      if (!txt || !selectedChar || isChatting || !state || !levelCfg) return;
      setChatInput("");
      var uMsg = { id: Date.now() + Math.random(), role: "user", content: txt, timestamp: Date.now() };
      var nextMsgs = chatHistory.concat([uMsg]);
      setChatHistory(nextMsgs);
      await Match3ChatDB.saveMessage(selectedChar.id, uMsg);
      setIsChatting(true);
      try {
        var profile = selectedChar.profile || {};
        var sys =
          "你正在扮演【" +
          selectedChar.name +
          "】陪楼主玩「广陵消消 · 第" +
          levelCfg.level +
          "关(" +
          levelCfg.name +
          ")」，当前得分" +
          state.score +
          "。性格：" +
          (profile.personality || "机敏") +
          "，口吻：" +
          (profile.style || "古风自然") +
          "。25~55字自然回复。";
        if (typeof root.sendToLLM === "function") {
          root.sendToLLM(
            [{ role: "system", content: sys }].concat(
              nextMsgs.slice(-6).map(function (m) {
                return { role: m.role, content: m.content };
              })
            ),
            null,
            async function (reply) {
              var clean = (reply || "").trim();
              if (clean) {
                var aMsg = { id: Date.now() + Math.random(), role: "assistant", content: clean, timestamp: Date.now() };
                setChatHistory(function (prev) {
                  return prev.concat([aMsg]);
                });
                await Match3ChatDB.saveMessage(selectedChar.id, aMsg);
                if (!pureModeRef.current) setBubble(clean);
              }
              setIsChatting(false);
            },
            function () {
              setIsChatting(false);
            }
          );
        } else {
          setIsChatting(false);
        }
      } catch (_) {
        setIsChatting(false);
      }
    };

    var togglePure = function () {
      setPureMode(function (prev) {
        var n = !prev;
        pureModeRef.current = n;
        try {
          localStorage.setItem(PURE_MODE_STORAGE_KEY, n ? "1" : "0");
        } catch (_) {}
        if (n) setBubble(null);
        return n;
      });
    };

    if (!Rules || !state || !levelCfg || !theme) {
      return React.createElement("div", { style: { padding: 24, color: "#5C4738" } }, "广陵消消引擎未就绪");
    }

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 9px",
      borderRadius: 999,
      background: "rgba(255, 252, 246, 0.94)",
      border: "1px solid #D8C2A4",
      color: "#5C4738",
      fontSize: "0.73rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    var darkPillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 10px",
      borderRadius: 999,
      background: "#4F5D50",
      border: "1px solid rgba(255,255,255,0.2)",
      color: "#FAF6EE",
      fontSize: "0.73rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    var renderAvatar = function (c, sz) {
      var av = (c && c.avatar) || (c && xiuyiMap[c.name]) || "";
      if (c && typeof root.WaterMirrorAvatar === "function") {
        return React.createElement(root.WaterMirrorAvatar, { avatar: av, avatarId: c.avatarId || c.id, name: c.name, size: sz || 22 });
      }
      return React.createElement(
        "div",
        {
          style: {
            width: sz || 22,
            height: sz || 22,
            borderRadius: "50%",
            background: "#D8C6B0",
            color: "#5C4738",
            fontSize: "0.68rem",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }
        },
        ((c && c.name) || "菌").slice(0, 1)
      );
    };

    var liveStar1 = Rules.checkGoalsMet(state);
    var liveStar2 = state.score >= Math.round(levelCfg.baseStarScore * 1.35);
    var liveStar3 = state.score >= Math.round(levelCfg.baseStarScore * 1.8);

    return React.createElement(
      "div",
      {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 260,
          background: "linear-gradient(180deg, #FBF8F1 0%, #F1E7D7 100%)",
          display: "flex",
          flexDirection: "column",
          fontFamily: '"GuanKiapTsingKhai", "Plus Jakarta Sans", sans-serif',
          userSelect: "none",
          overflow: "hidden"
        }
      },

      // ==================== 1. 顶部单列流式防遮挡 HUD ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 10px",
            paddingTop: "max(12px, env(safe-area-inset-top))",
            background: "rgba(255, 252, 246, 0.92)",
            borderBottom: "1px solid rgba(186, 162, 134, 0.28)",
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
            { style: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 } },
            React.createElement(
              "button",
              { onClick: onBack, style: Object.assign({}, darkPillStyle, { background: "#4A433C" }) },
              React.createElement(M3Icon, { name: "back", size: 13, color: "#FFF" }),
              React.createElement("span", null, "返回")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowMapModal(true);
                },
                style: Object.assign({}, pillStyle, {
                  background: "linear-gradient(135deg, #F6E9D7 0%, #ECD8BE 100%)",
                  borderColor: "#CFAF88",
                  color: "#6B4323"
                })
              },
              React.createElement(M3Icon, { name: "map", size: 13, color: "#8A5328" }),
              React.createElement("span", null, "第" + levelCfg.level + "关 · " + levelCfg.name)
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5, flexShrink: 0 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharModal(true);
                },
                style: Object.assign({}, pillStyle, { padding: "2px 7px 2px 3px" })
              },
              renderAvatar(selectedChar, 20),
              React.createElement(
                "span",
                { style: { maxWidth: 54, overflow: "hidden", textOverflow: "ellipsis" } },
                (selectedChar && selectedChar.name) || "名士"
              )
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowChatModal(true);
                },
                style: Object.assign({}, pillStyle, { padding: "4px 7px" })
              },
              React.createElement(M3Icon, { name: "chat", size: 13, color: "#6E4B32" })
            )
          )
        ),
        // Row 2
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            React.createElement(
              "span",
              {
                style: {
                  padding: "2px 9px",
                  borderRadius: 999,
                  background:
                    (state.mode === "moves" && state.movesLeft <= 5) || (state.mode === "timed" && state.timeLeft <= 10)
                      ? "#C44A34"
                      : "#4F5D50",
                  color: "#FFF",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  whiteSpace: "nowrap"
                }
              },
              state.mode === "moves" ? "余 " + state.movesLeft + " 步" : "余 " + state.timeLeft + " 秒"
            ),
            React.createElement(
              "span",
              { style: { fontSize: "0.75rem", fontWeight: 700, color: "#6E4B32", whiteSpace: "nowrap" } },
              state.score + " 分"
            ),
            React.createElement(
              "div",
              { style: { display: "inline-flex", alignItems: "center", gap: 2 } },
              React.createElement(M3Icon, { name: "star", size: 12, color: liveStar1 ? "#D68A27" : "#C9BCA9", filled: liveStar1 }),
              React.createElement(M3Icon, { name: "star", size: 12, color: liveStar2 ? "#D68A27" : "#C9BCA9", filled: liveStar2 }),
              React.createElement(M3Icon, { name: "star", size: 12, color: liveStar3 ? "#D68A27" : "#C9BCA9", filled: liveStar3 })
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowRulesModal(true);
                },
                style: Object.assign({}, pillStyle, { fontSize: "0.7rem", padding: "3px 8px", color: "#8A5328", borderColor: "#D8BC98" })
              },
              "规则"
            ),
            React.createElement(
              "button",
              {
                onClick: togglePure,
                style: Object.assign({}, pureMode ? darkPillStyle : pillStyle, { fontSize: "0.7rem", padding: "3px 8px" })
              },
              pureMode ? "纯净·开" : "纯净"
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setMuted(function (m) {
                    return !m;
                  });
                },
                style: Object.assign({}, pillStyle, { padding: "4px 6px" })
              },
              React.createElement(M3Icon, { name: muted ? "soundOff" : "soundOn", size: 13, color: "#6E4B32" })
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  startLevel(levelNum);
                },
                style: Object.assign({}, pillStyle, { padding: "4px 6px" })
              },
              React.createElement(M3Icon, { name: "refresh", size: 13, color: "#6E4B32" })
            )
          )
        )
      ),

      // ==================== 2. 通关目标进度条 & 连消/名士气泡 ====================
      React.createElement(
        "div",
        { style: { padding: "6px 10px 2px", display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 } },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: 8, flexWrap: "wrap" } },
          levelCfg.goals.map(function (g, idx) {
            var curVal =
              g.type === "collect"
                ? state.collected[g.color] || 0
                : g.type === "moss"
                  ? state.mossCleared
                  : g.type === "crate"
                    ? state.crateCleared
                    : g.type === "vine"
                      ? state.vineCleared
                      : state.totalCleared;
            var done = curVal >= g.count;
            var rem = Math.max(0, g.count - curVal);
            var mush = g.type === "collect" ? theme.mushrooms[g.color] : null;
            return React.createElement(
              "div",
              {
                key: idx,
                style: {
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "3px 9px",
                  borderRadius: 999,
                  background: done ? "#E2F0E7" : "rgba(255,255,255,0.88)",
                  border: done ? "1px solid #6BA884" : "1px solid #DECBB4",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  color: done ? "#2F6E4A" : "#564232"
                }
              },
              mush
                ? React.createElement("img", { src: mush.src, alt: mush.name, style: { width: 24, height: 24, objectFit: "contain", transform: "scale(1.12)" } })
                : React.createElement(M3Icon, {
                    name: g.type === "moss" ? "moss" : g.type === "crate" ? "crate" : g.type === "vine" ? "vine" : "star",
                    size: 14,
                    color: done ? "#2F6E4A" : "#8A5328"
                  }),
              React.createElement(
                "span",
                null,
                g.type === "collect"
                  ? mush.name.slice(0, 4)
                  : g.type === "moss"
                    ? "青苔"
                    : g.type === "crate"
                      ? "木箱"
                      : g.type === "vine"
                        ? "藤网"
                        : "采菌"
              ),
              done
                ? React.createElement(M3Icon, { name: "check", size: 13, color: "#2F6E4A" })
                : React.createElement("span", { style: { color: "#B84C2C" } }, "余" + rem)
            );
          })
        ),
        (hoeActive || state.lastEvent || (!pureMode && bubble)) &&
          React.createElement(
            "div",
            {
              style: {
                textAlign: "center",
                fontSize: "0.74rem",
                color: hoeActive ? "#A84A24" : "#6E5238",
                background: hoeActive ? "#FFF0D6" : "rgba(255,253,248,0.82)",
                border: "1px solid " + (hoeActive ? "#D98A36" : "#E5D6C2"),
                borderRadius: 10,
                padding: "4px 10px"
              }
            },
            hoeActive
              ? "小药锄就绪：请点击棋盘任意 1 格破除蘑菇或障碍"
              : !pureMode && bubble
                ? ((selectedChar && selectedChar.name) || "名士") + "：" + bubble
                : state.lastEvent
          )
      ),

      // ==================== 3. 8x8 躬耕菌林棋盘舞台 ====================
      React.createElement(
        "div",
        {
          style: {
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 8px",
            position: "relative"
          }
        },
        React.createElement(
          "div",
          {
            onPointerMove: handleCellPointerMove,
            style: {
              position: "relative",
              width: "min(97vw, 436px)",
              maxHeight: "100%",
              aspectRatio: "1 / 1",
              background: "#EFE4D2",
              borderRadius: 14,
              padding: 3,
              boxShadow: "0 10px 26px rgba(84, 64, 44, 0.14), inset 0 0 0 1.5px rgba(176, 148, 118, 0.5)",
              display: "grid",
              gridTemplateColumns: "repeat(8, 1fr)",
              gridTemplateRows: "repeat(8, 1fr)",
              gap: 2,
              touchAction: "none"
            }
          },
          state.board.map(function (row, r) {
            return row.map(function (cell, c) {
              var isSel = selectedCell && selectedCell.r === r && selectedCell.c === c;
              var isHint =
                hintPair &&
                ((hintPair.r1 === r && hintPair.c1 === c) || (hintPair.r2 === r && hintPair.c2 === c));
              var mush = cell.color >= 0 && cell.crate === 0 ? theme.mushrooms[cell.color] : null;
              var isRainbow = cell.special === SPECIAL.RAINBOW;

              var tileBg =
                cell.moss === 2
                  ? "#A8CEB4"
                  : cell.moss === 1
                    ? "#CFE5D5"
                    : mush
                      ? mush.bg
                      : "#F7F0E4";

              return React.createElement(
                "div",
                {
                  key: r + "_" + c,
                  onPointerDown: function (e) {
                    handleCellPointerDown(r, c, e);
                  },
                  onPointerUp: function () {
                    handleCellPointerUp(r, c);
                  },
                  style: {
                    position: "relative",
                    borderRadius: 8,
                    background: tileBg,
                    border: isSel
                      ? "2px solid #D65C32"
                      : isHint
                        ? "2px dashed #D68A27"
                        : isRainbow
                          ? "2px solid #C678DD"
                          : "1px solid " + (cell.moss > 0 ? "#7AA88A" : mush ? mush.border : "#DECBB4"),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    cursor: "pointer",
                    transform: isSel ? "scale(0.93)" : "scale(1)",
                    transition: "transform 0.1s ease"
                  }
                },
                // 菌木箱障碍
                cell.crate > 0
                  ? React.createElement(
                      "div",
                      {
                        style: {
                          width: "86%",
                          height: "86%",
                          borderRadius: 6,
                          background: cell.crate === 2 ? "#8D633E" : "#B88A5E",
                          border: "1.5px solid #5E3F24",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#FFF7EA",
                          fontSize: "0.72rem",
                          fontWeight: 700
                        }
                      },
                      cell.crate === 2 ? "厚箱" : "木箱"
                    )
                  : mush &&
                      React.createElement("img", {
                        src: isRainbow ? Rules.RAINBOW_SRC : mush.src,
                        alt: isRainbow ? "幼菌虹光王" : mush.name,
                        draggable: false,
                        style: {
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          transform: "scale(1.18)",
                          pointerEvents: "none",
                          filter: isRainbow ? "drop-shadow(0 0 4px rgba(198,120,221,0.8))" : "none"
                        }
                      }),

                // 特效徽标叠加（横/竖直线 & 菌孢炸弹）
                cell.crate === 0 &&
                  (cell.special === SPECIAL.LINE_H || cell.special === SPECIAL.LINE_V) &&
                  React.createElement("div", {
                    style: {
                      position: "absolute",
                      inset: cell.special === SPECIAL.LINE_H ? "43% 6%" : "6% 43%",
                      background: "rgba(255, 224, 128, 0.88)",
                      borderRadius: 999,
                      boxShadow: "0 0 6px rgba(216, 134, 42, 0.9)",
                      pointerEvents: "none"
                    }
                  }),
                cell.crate === 0 &&
                  cell.special === SPECIAL.BOMB &&
                  React.createElement("div", {
                    style: {
                      position: "absolute",
                      inset: 3,
                      borderRadius: "50%",
                      border: "2.2px solid #D9642E",
                      boxShadow: "inset 0 0 8px rgba(217, 100, 46, 0.55)",
                      pointerEvents: "none"
                    }
                  }),

                // 藤网锁叠加
                cell.vine > 0 &&
                  React.createElement(
                    "div",
                    {
                      style: {
                        position: "absolute",
                        inset: 0,
                        background: "rgba(62, 108, 78, 0.24)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        pointerEvents: "none"
                      }
                    },
                    React.createElement(M3Icon, { name: "vine", size: 22, color: "#346444" })
                  ),

                // 双层青苔角标
                cell.moss === 2 &&
                  React.createElement(
                    "span",
                    {
                      style: {
                        position: "absolute",
                        top: 1,
                        right: 2,
                        fontSize: "0.55rem",
                        fontWeight: 700,
                        color: "#295C3C",
                        pointerEvents: "none"
                      }
                    },
                    "2"
                  )
              );
            });
          }),

          // 终局结算卡
          state.status !== "playing" &&
            React.createElement(
              "div",
              {
                style: {
                  position: "absolute",
                  inset: 0,
                  background: "rgba(32, 24, 18, 0.52)",
                  backdropFilter: "blur(3px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 16
                }
              },
              React.createElement(
                "div",
                {
                  style: {
                    width: "86%",
                    maxWidth: 290,
                    background: "#FFFBF4",
                    borderRadius: 16,
                    padding: "16px 14px",
                    border: "1.5px solid #D6BC9C",
                    textAlign: "center"
                  }
                },
                React.createElement(
                  "div",
                  { style: { fontSize: "1.08rem", fontWeight: 700, color: "#4E3626", marginBottom: 6 } },
                  state.status === "won" ? "第" + levelCfg.level + "关 · 菌林大丰收" : "采菌暂歇 · 差之毫厘"
                ),
                state.status === "won" &&
                  React.createElement(
                    "div",
                    { style: { display: "flex", justifyContent: "center", gap: 6, marginBottom: 8 } },
                    [1, 2, 3].map(function (st) {
                      return React.createElement(M3Icon, {
                        key: st,
                        name: "star",
                        size: 22,
                        color: (state.stars || 1) >= st ? "#D68A27" : "#D8CCBC",
                        filled: (state.stars || 1) >= st
                      });
                    })
                  ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.78rem", color: "#7B6654", marginBottom: 10 } },
                  "本关总分：" + state.score
                ),
                earnedCoins > 0 &&
                  React.createElement(
                    "div",
                    {
                      style: {
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 12px",
                        borderRadius: 999,
                        background: "rgba(196, 99, 62, 0.14)",
                        color: "#A84A24",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        marginBottom: 12
                      }
                    },
                    React.createElement(M3Icon, { name: "coin", size: 13, color: "#A84A24" }),
                    React.createElement("span", null, "金库入账 +" + earnedCoins + " 铢")
                  ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: 8, justifyContent: "center" } },
                  state.status === "won" &&
                    levelCfg.level < 12 &&
                    React.createElement(
                      "button",
                      {
                        onClick: function () {
                          startLevel(levelCfg.level + 1);
                        },
                        style: Object.assign({}, darkPillStyle, { padding: "6px 16px" })
                      },
                      "下一关"
                    ),
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        startLevel(levelCfg.level);
                      },
                      style: Object.assign({}, pillStyle, { padding: "6px 14px" })
                    },
                    "再玩本关"
                  )
                )
              )
            )
        )
      ),

      // ==================== 4. 底部三大农耕助战道具栏 ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 10px",
            paddingBottom: "max(12px, env(safe-area-inset-bottom))",
            background: "rgba(255, 252, 246, 0.92)",
            borderTop: "1px solid rgba(186, 162, 134, 0.25)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-around",
            gap: 8,
            flexShrink: 0
          }
        },
        React.createElement(
          "button",
          {
            onClick: function () {
              if (state.tools.hoe > 0 && state.status === "playing" && !isResolving) {
                setHoeActive(function (v) {
                  return !v;
                });
              }
            },
            disabled: state.tools.hoe <= 0 || state.status !== "playing" || isResolving,
            style: Object.assign({}, hoeActive ? darkPillStyle : pillStyle, {
              background: hoeActive ? "#C45334" : "rgba(255,252,246,0.95)",
              opacity: state.tools.hoe <= 0 ? 0.45 : 1
            })
          },
          React.createElement(M3Icon, { name: "hoe", size: 14, color: hoeActive ? "#FFF" : "#6E4B32" }),
          React.createElement("span", null, "小药锄(" + state.tools.hoe + ")")
        ),
        React.createElement(
          "button",
          {
            onClick: function () {
              var sRes = Rules.useToolShuffle(state);
              if (sRes.valid) {
                setState(sRes.state);
                playMatch3Sfx("swap", 1, muted);
              }
            },
            disabled: state.tools.shuffle <= 0 || state.status !== "playing" || isResolving,
            style: Object.assign({}, pillStyle, { opacity: state.tools.shuffle <= 0 ? 0.45 : 1 })
          },
          React.createElement(M3Icon, { name: "shuffle", size: 14, color: "#4F6E5D" }),
          React.createElement("span", null, "清风拂(" + state.tools.shuffle + ")")
        ),
        React.createElement(
          "button",
          {
            onClick: function () {
              var bRes = Rules.useToolBoost(state);
              if (bRes.valid) {
                setState(bRes.state);
                playMatch3Sfx("win", 1, muted);
              }
            },
            disabled: state.tools.boost <= 0 || state.status !== "playing" || isResolving,
            style: Object.assign({}, pillStyle, { opacity: state.tools.boost <= 0 ? 0.45 : 1 })
          },
          React.createElement(M3Icon, { name: "boost", size: 14, color: "#A86228" }),
          React.createElement("span", null, (state.mode === "moves" ? "续步茶" : "续时香") + "(" + state.tools.boost + ")")
        )
      ),

      // ==================== 5. 4章节 12关地图抽屉 ====================
      showMapModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowMapModal(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 310,
              background: "rgba(32, 24, 18, 0.52)",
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
                maxWidth: 480,
                maxHeight: "78vh",
                overflowY: "auto",
                background: "#FCF8F1",
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                padding: "16px 14px 20px",
                display: "flex",
                flexDirection: "column",
                gap: 12
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4A3628", fontSize: "0.98rem" } }, "躬耕菌林 · 四章十二关"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowMapModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(M3Icon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            Rules.CHAPTER_THEMES.map(function (ch) {
              var chLevels = Rules.LEVELS.filter(function (lv) {
                return lv.chapter === ch.chapter;
              });
              return React.createElement(
                "div",
                { key: ch.chapter },
                React.createElement(
                  "div",
                  { style: { fontSize: "0.78rem", fontWeight: 700, color: "#7B5B3E", marginBottom: 6 } },
                  "第" + ch.chapter + "章 · " + ch.name + "（" + ch.subtitle + "）"
                ),
                React.createElement(
                  "div",
                  { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
                  chLevels.map(function (lv) {
                    var unlocked = lv.level <= progress.maxUnlocked;
                    var earnedSt = progress.stars[lv.level] || 0;
                    var isCur = lv.level === levelNum;
                    return React.createElement(
                      "button",
                      {
                        key: lv.level,
                        disabled: !unlocked,
                        onClick: function () {
                          startLevel(lv.level);
                        },
                        style: {
                          padding: "8px 6px",
                          borderRadius: 12,
                          background: isCur ? "#F6E7D0" : unlocked ? "#FFF" : "#EFE8DD",
                          border: isCur ? "1.6px solid #C68B50" : "1px solid #DFD0BC",
                          opacity: unlocked ? 1 : 0.55,
                          cursor: unlocked ? "pointer" : "default",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 4
                        }
                      },
                      React.createElement("span", { style: { fontSize: "0.8rem", fontWeight: 700, color: "#4A3628" } }, lv.level + ". " + lv.name),
                      React.createElement(
                        "div",
                        { style: { display: "flex", gap: 2 } },
                        [1, 2, 3].map(function (si) {
                          return React.createElement(M3Icon, {
                            key: si,
                            name: "star",
                            size: 11,
                            color: earnedSt >= si ? "#D68A27" : "#D4C6B4",
                            filled: earnedSt >= si
                          });
                        })
                      )
                    );
                  })
                )
              );
            })
          )
        ),

      // ==================== 6. 名士切换弹窗 ====================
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
              zIndex: 310,
              background: "rgba(32, 24, 18, 0.5)",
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
                maxHeight: "72vh",
                background: "#FCF8F1",
                borderRadius: 16,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4A3628" } }, "邀约采菌陪玩名士"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowCharModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(M3Icon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement(
              "div",
              { style: { overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
              availableChars.map(function (c) {
                var isSel = selectedChar && String(selectedChar.id) === String(c.id);
                return React.createElement(
                  "div",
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
                      padding: "8px 6px",
                      borderRadius: 12,
                      background: isSel ? "#F3E4D0" : "#FFF",
                      border: isSel ? "1.5px solid #C6925C" : "1px solid #E5D9C8",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                      cursor: "pointer"
                    }
                  },
                  renderAvatar(c, 40),
                  React.createElement(
                    "span",
                    { style: { fontSize: "0.73rem", color: "#4A3628", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                    c.name
                  )
                );
              })
            )
          )
        ),

      // ==================== 7. 名士陪玩对话抽屉 ====================
      showChatModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowChatModal(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 310,
              background: "rgba(32, 24, 18, 0.5)",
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
                maxWidth: 480,
                height: "65vh",
                background: "#FCF8F1",
                borderTopLeftRadius: 18,
                borderTopRightRadius: 18,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }
            },
            React.createElement(
              "div",
              { style: { padding: "10px 14px", borderBottom: "1px solid #E5D9C8", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4A3628", fontSize: "0.9rem" } }, "菌林闲话 · " + ((selectedChar && selectedChar.name) || "名士")),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowChatModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(M3Icon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement(
              "div",
              { style: { flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 8 } },
              chatHistory.map(function (m) {
                var isU = m.role === "user";
                return React.createElement(
                  "div",
                  {
                    key: m.id || m.timestamp,
                    style: {
                      alignSelf: isU ? "flex-end" : "flex-start",
                      maxWidth: "82%",
                      padding: "8px 11px",
                      borderRadius: 12,
                      background: isU ? "#5B4A3D" : "#FFF",
                      color: isU ? "#FFF" : "#4A3628",
                      border: isU ? "none" : "1px solid #E5D9C8",
                      fontSize: "0.8rem",
                      lineHeight: 1.48
                    }
                  },
                  m.content
                );
              })
            ),
            React.createElement(
              "div",
              { style: { padding: "8px 10px", paddingBottom: "max(10px, env(safe-area-inset-bottom))", borderTop: "1px solid #E5D9C8", display: "flex", gap: 8 } },
              React.createElement("input", {
                value: chatInput,
                onChange: function (e) {
                  setChatInput(e.target.value);
                },
                onKeyDown: function (e) {
                  if (e.key === "Enter") handleSendChat();
                },
                placeholder: "和名士聊聊这盘蘑菇...",
                style: { flex: 1, padding: "7px 12px", borderRadius: 999, border: "1px solid #D8C2A4", fontSize: "0.8rem", outline: "none" }
              }),
              React.createElement(
                "button",
                {
                  onClick: handleSendChat,
                  disabled: isChatting || !chatInput.trim(),
                  style: Object.assign({}, darkPillStyle, { background: "#8A5328", padding: "7px 14px" })
                },
                React.createElement(M3Icon, { name: "send", size: 13, color: "#FFF" }),
                React.createElement("span", null, "发送")
              )
            )
          )
        ),

      // ==================== 规则典籍弹窗 ====================
      showRulesModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowRulesModal(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 60,
              background: "rgba(38, 28, 20, 0.5)",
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
                maxWidth: 370,
                maxHeight: "82%",
                background: "#FCF9F2",
                borderRadius: 16,
                border: "1.5px solid #DCCBB6",
                boxShadow: "0 14px 36px rgba(42, 30, 18, 0.25)",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden"
              }
            },
            React.createElement(
              "div",
              { style: { padding: "11px 14px", borderBottom: "1px solid #E5D9C8", display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4A3628", fontSize: "0.94rem" } }, "广陵消消 · 菌林规则典籍"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowRulesModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(M3Icon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement(
              "div",
              { style: { padding: "12px 14px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, fontSize: "0.78rem", color: "#523E2E", lineHeight: 1.55 } },
              React.createElement(
                "div",
                { style: { background: "#FFF", border: "1px solid #E8DBC8", borderRadius: 10, padding: "9px 11px" } },
                React.createElement("div", { style: { fontWeight: 800, color: "#8A5328", marginBottom: 4 } }, "一、基础采收与通关"),
                React.createElement("div", null, "1. 点击或滑动交换相邻两枚蘑菇，横/竖凑齐 3 枚及以上同色即可采收。"),
                React.createElement("div", null, "2. 在剩余步数（或限时关卡倒计时）归零前，集齐顶部全部目标即可通关并解锁下一关。")
              ),
              React.createElement(
                "div",
                { style: { background: "#FFF", border: "1px solid #E8DBC8", borderRadius: 10, padding: "9px 11px" } },
                React.createElement("div", { style: { fontWeight: 800, color: "#8A5328", marginBottom: 4 } }, "二、特效菌合成与双效连携"),
                React.createElement("div", null, "• 4 连直线：合成「清行/清列菌」（带金纹），消除时扫清整行或整列。"),
                React.createElement("div", null, "• L / T 型 5 连：合成「菌孢炸弹」（带红环），引爆周围 3×3 九宫格。"),
                React.createElement("div", null, "• 直线 5 连：合成「幼菌虹光王」（带紫环），与任意蘑菇交换可全屏清空该色。"),
                React.createElement("div", null, "• 任意两枚特效菌直接互换，可触发十字大清屏、巨型爆破或全屏双倍清场。")
              ),
              React.createElement(
                "div",
                { style: { background: "#FFF", border: "1px solid #E8DBC8", borderRadius: 10, padding: "9px 11px" } },
                React.createElement("div", { style: { fontWeight: 800, color: "#8A5328", marginBottom: 4 } }, "三、三大林间障碍破除法"),
                React.createElement("div", null, "• 青苔（浅绿/深绿底板）：在青苔格内完成消除即可刮除 1 层，深绿需消除 2 次。"),
                React.createElement("div", null, "• 木箱 / 厚箱：在木箱上下左右紧邻格完成消除即可震碎（厚箱需震碎 2 次）。"),
                React.createElement("div", null, "• 藤网（绿斜线束缚）：被困蘑菇不可移动，但将其与外侧同色凑成三消即可原地解缚。")
              ),
              React.createElement(
                "div",
                { style: { background: "#FFF", border: "1px solid #E8DBC8", borderRadius: 10, padding: "9px 11px" } },
                React.createElement("div", { style: { fontWeight: 800, color: "#8A5328", marginBottom: 4 } }, "四、道具与金库赏金"),
                React.createElement("div", null, "• 底部可使用「小药锄（单点破除任意格或障碍）」「洗牌（重排棋盘）」「加步」辅助破局。"),
                React.createElement("div", null, "• 通关赏金将自动同步存入「隐私与安全 - 我的金库」并记入收支明细。")
              )
            ),
            React.createElement(
              "div",
              { style: { padding: "8px 14px 12px", borderTop: "1px solid #EFE4D2", textAlign: "center" } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowRulesModal(false);
                  },
                  style: Object.assign({}, darkPillStyle, { background: "#8A5328", padding: "7px 26px", fontSize: "0.82rem" })
                },
                "明白，开始采菌"
              )
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    Match3MushroomPage: Match3MushroomPage,
    Match3ChatDB: Match3ChatDB
  };
});

