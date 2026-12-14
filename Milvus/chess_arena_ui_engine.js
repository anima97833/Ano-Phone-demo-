/**
 * Milvus/chess_arena_ui_engine.js
 * 「棋逢对手 · 东汉弈林」独立棋馆 UI、高 DPI Canvas 渲染、非阻塞名士心理战与金库结算引擎
 * 依赖：window.ChessRulesAIEngine (Milvus/chess_rules_ai_engine.js)
 * 规范：
 *   - 0 Emoji（全手绘极简矢量 SVG）
 *   - 单列防遮挡移动端 HUD（han-minigame-mobile-hud）
 *   - 标准单人名士过滤与头像组件复用（han-avatar-delivery）
 *   - 100% 兼容原有 MilvusGomokuChatDB 对话存档与金库幂等结算
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ChessArenaUIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var STATS_STORAGE_KEY = "milvus_chess_arena_stats_v1";
  var GAME_STORAGE_KEY = "milvus_chess_arena_game_id";
  var DIFF_STORAGE_KEY = "milvus_chess_arena_diff";
  var PURE_MODE_STORAGE_KEY = "milvus_chess_arena_pure_mode";
  var CHAR_STORAGE_KEY = "milvus_gomoku_char_id";

  // =========================================================================
  // 1. 兼容原有 MilvusGomokuChatDB (IndexedDB)
  // =========================================================================
  var ChessChatDB = {
    dbName: "MilvusGomokuChatDB",
    version: 1,
    db: null,
    getDB: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (self.db) return resolve(self.db);
        if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
        var req = indexedDB.open(self.dbName, self.version);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains("char_chats")) {
            db.createObjectStore("char_chats", { keyPath: "charId" });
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
          var tx = db.transaction("char_chats", "readonly");
          var store = tx.objectStore("char_chats");
          var req = store.get(String(charId));
          req.onsuccess = function () {
            resolve(req.result ? req.result.messages || [] : []);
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
        var messages = await this.getMessages(charId);
        messages.push(message);
        if (messages.length > 160) {
          messages = messages.slice(-160);
        }
        return new Promise(function (resolve) {
          var tx = db.transaction("char_chats", "readwrite");
          var store = tx.objectStore("char_chats");
          store.put({ charId: String(charId), lastUpdated: Date.now(), messages: messages });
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
    },
    clearMessages: async function (charId) {
      if (!charId) return false;
      try {
        var db = await this.getDB();
        return new Promise(function (resolve) {
          var tx = db.transaction("char_chats", "readwrite");
          var store = tx.objectStore("char_chats");
          store.delete(String(charId));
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
  // 2. han-avatar-delivery 标准单人名士过滤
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

  function loadXiuyiAvatarMap() {
    try {
      return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}");
    } catch (_) {
      return {};
    }
  }

  function loadStats() {
    try {
      return JSON.parse(localStorage.getItem(STATS_STORAGE_KEY) || "{}");
    } catch (_) {
      return {};
    }
  }

  function saveStats(stats) {
    try {
      localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
    } catch (_) {}
  }

  // =========================================================================
  // 3. WebAudio 差异化古风落子音效
  // =========================================================================
  function playChessSfx(type, muted) {
    if (muted) return;
    try {
      var AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return;
      if (!root._chessArenaAudioCtx) {
        root._chessArenaAudioCtx = new AudioCtx();
      }
      var ctx = root._chessArenaAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;

      if (type === "piece") {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(560, now);
        osc.frequency.exponentialRampToValueAtTime(290, now + 0.075);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (type === "capture") {
        var osc2 = ctx.createOscillator();
        var gain2 = ctx.createGain();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(420, now);
        osc2.frequency.exponentialRampToValueAtTime(160, now + 0.11);
        gain2.gain.setValueAtTime(0.22, now);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc2.connect(gain2);
        gain2.connect(ctx.destination);
        osc2.start(now);
        osc2.stop(now + 0.12);
      } else if (type === "check") {
        [330, 440].forEach(function (freq, idx) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "sawtooth";
          o.frequency.setValueAtTime(freq, now + idx * 0.07);
          g.gain.setValueAtTime(0.12, now + idx * 0.07);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.14);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.07);
          o.stop(now + idx * 0.07 + 0.15);
        });
      } else if (type === "win") {
        [523.25, 659.25, 783.99, 1046.5].forEach(function (freq, idx) {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = "triangle";
          o.frequency.setValueAtTime(freq, now + idx * 0.085);
          g.gain.setValueAtTime(0.18, now + idx * 0.085);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.22);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(now + idx * 0.085);
          o.stop(now + idx * 0.085 + 0.23);
        });
      } else if (type === "lose") {
        var o3 = ctx.createOscillator();
        var g3 = ctx.createGain();
        o3.type = "sine";
        o3.frequency.setValueAtTime(240, now);
        o3.frequency.exponentialRampToValueAtTime(120, now + 0.32);
        g3.gain.setValueAtTime(0.15, now);
        g3.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        o3.connect(g3);
        g3.connect(ctx.destination);
        o3.start(now);
        o3.stop(now + 0.34);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 4. 手绘极简矢量 SVG 图标集（0 Emoji）
  // =========================================================================
  function SvgIcon(props) {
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
      style: Object.assign({ flexShrink: 0, display: "block" }, props.style || {})
    };

    switch (props.name) {
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "chat":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" })
        );
      case "undo":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M9 14L4 9l5-5" }),
          React.createElement("path", { d: "M4 9h10.5a5.5 5.5 0 0 1 0 11H11" })
        );
      case "refresh":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
          React.createElement("polyline", { points: "21 3 21 9 15 9" })
        );
      case "soundOn":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }),
          React.createElement("path", { d: "M18.5 5.5a9 9 0 0 1 0 13" })
        );
      case "soundOff":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("line", { x1: "22", y1: "9", x2: "16", y2: "15" }),
          React.createElement("line", { x1: "16", y1: "9", x2: "22", y2: "15" })
        );
      case "grid":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "3", y: "3", width: "7", height: "7", rx: "1.2" }),
          React.createElement("rect", { x: "14", y: "3", width: "7", height: "7", rx: "1.2" }),
          React.createElement("rect", { x: "3", y: "14", width: "7", height: "7", rx: "1.2" }),
          React.createElement("rect", { x: "14", y: "14", width: "7", height: "7", rx: "1.2" })
        );
      case "book":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }),
          React.createElement("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" })
        );
      case "pass":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("path", { d: "M8 12h8" })
        );
      case "coin":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("rect", { x: "9", y: "9", width: "6", height: "6", rx: "0.8" })
        );
      case "chevronDown":
        return React.createElement("svg", base, React.createElement("polyline", { points: "6 9 12 15 18 9" }));
      case "close":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
          React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
        );
      case "send":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "22", y1: "2", x2: "11", y2: "13" }),
          React.createElement("polygon", { points: "22 2 15 22 11 13 2 9 22 2" })
        );
      case "gomoku":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "4", y1: "12", x2: "20", y2: "12" }),
          React.createElement("line", { x1: "12", y1: "4", x2: "12", y2: "20" }),
          React.createElement("circle", { cx: "9", cy: "9", r: "2.4", fill: color }),
          React.createElement("circle", { cx: "15", cy: "15", r: "2.4" })
        );
      case "reversi":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("path", { d: "M12 3a9 9 0 0 1 0 18z", fill: color })
        );
      case "xiangqi":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("circle", { cx: "12", cy: "12", r: "6.5", strokeWidth: 1.2 }),
          React.createElement("path", { d: "M9 9h6M12 7v10M9 14h6", strokeWidth: 1.5 })
        );
      case "go9":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "4", width: "16", height: "16", rx: "1" }),
          React.createElement("line", { x1: "4", y1: "12", x2: "20", y2: "12" }),
          React.createElement("line", { x1: "12", y1: "4", x2: "12", y2: "20" }),
          React.createElement("circle", { cx: "12", cy: "12", r: "2.6", fill: color })
        );
      case "jungle":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "12 3 19 7 19 17 12 21 5 17 5 7" }),
          React.createElement("path", { d: "M9 11l3-2 3 2M9 15h6" })
        );
      case "tictactoe":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "9", y1: "4", x2: "9", y2: "20" }),
          React.createElement("line", { x1: "15", y1: "4", x2: "15", y2: "20" }),
          React.createElement("line", { x1: "4", y1: "9", x2: "20", y2: "9" }),
          React.createElement("line", { x1: "4", y1: "15", x2: "20", y2: "15" })
        );
      case "liubo":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }),
          React.createElement("rect", { x: "9", y: "9", width: "6", height: "6" }),
          React.createElement("path", { d: "M12 3v3M12 18v3M3 12h3M18 12h3" })
        );
      case "dice":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "5", y1: "6", x2: "19", y2: "6" }),
          React.createElement("line", { x1: "4", y1: "10", x2: "20", y2: "10" }),
          React.createElement("line", { x1: "5", y1: "14", x2: "19", y2: "14" }),
          React.createElement("line", { x1: "6", y1: "18", x2: "18", y2: "18" })
        );
      case "gewu":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "4", width: "16", height: "16", rx: "1" }),
          React.createElement("line", { x1: "12", y1: "4", x2: "12", y2: "20" }),
          React.createElement("line", { x1: "4", y1: "12", x2: "20", y2: "12" }),
          React.createElement("circle", { cx: "8", cy: "12", r: "1.8", fill: color }),
          React.createElement("circle", { cx: "16", cy: "12", r: "1.8", fill: color }),
          React.createElement("circle", { cx: "12", cy: "12", r: "2.1" })
        );
      case "tanqi":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9", strokeDasharray: "3 2" }),
          React.createElement("circle", { cx: "9", cy: "15", r: "2.6", fill: color }),
          React.createElement("path", { d: "M11.5 12.5L17 7M13 7h4v4" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // =========================================================================
  // 5. 离线心理战台词库（按棋种定制，无 API 时优雅降级）
  // =========================================================================
  var FALLBACK_BANTER = {
    gomoku: [
      "（指尖拂过棋笥）楼主这手【{p}】看似沉稳，可旁侧空档似乎更值得留意。",
      "（轻笑落子【{a}】）莫急着在此处追堵，天元一线的暗劲才刚开始。",
      "（垂眸抿茶）这步【{a}】只是试探，楼主若真信了，可就要中我的缓兵之计了。"
    ],
    reversi: [
      "（翻开白子）眼下子多未必是赢，楼主真舍得把那处星位让出来么？",
      "（指节轻敲棋盘）落于【{a}】看似让了边路，实则是在等楼主自己踏进四角陷阱。",
      "（挑眉浅笑）阴阳翻覆只在须臾之间，这一手【{a}】之后，局势可就不一样了。"
    ],
    xiangqi: [
      "（轻推黑子落定【{a}】）楼主这步【{p}】杀气甚重，不过河界那头似乎漏了风声。",
      "（微眯双眼）弃子争先乃兵家常事，我这招【{a}】看着像破绽，楼主敢吃么？",
      "（折扇轻点沙盘）车马未动，炮火先行，楼主九宫之内可要护稳了。"
    ],
    go9: [
      "（捻起白玉子）方寸九路，一气之差便是生死，楼主这手【{p}】意欲何为？",
      "（落子【{a}】清脆有声）手谈之道贵在舍得，这处劫材我便先埋下了。",
      "（含笑看盘）边角虽暖，中腹亦广，楼主可莫被我这手虚招牵着走。"
    ],
    jungle: [
      "（指尖轻点兽印）大象虽威，可别忘了暗处那只随时准备过河的小鼠。",
      "（落定【{a}】）狮虎跃河之势已成，楼主这步【{p}】可挡得住奇兵突袭？",
      "（忍俊不禁）陷阱就在门前，楼主莫非真想让爱将一头撞进来？"
    ],
    tictactoe: [
      "（轻点九宫格）区区九格方寸，楼主这手【{p}】可是冲着斜线三连来的？",
      "（朱笔落叉【{a}】）这局三十息便见分晓，莫被我堵得进退两难才好。",
      "（含笑抬眸）看似平手之局，实则暗藏一招双听，楼主可瞧明白了？"
    ],
    liubo: [
      "（挥袖掷箸大笑）六箸落盘声脆！这手【{a}】直取水池游鱼，楼主可敢来截？",
      "（指尖轻抚博局）散棋已近规矩角位，下一箸若得佳采，便要翻身立枭了。",
      "（挑眉喝采）牵鱼虽妙，当心半路被人翻鱼夺筹，竹篮打水一场空呢！"
    ],
    gewu: [
      "（轻推墨子）格五不凭掷箸、唯论纯谋，楼主这步【{p}】可留了退路？",
      "（含笑布阵）以己常有余裕，致敌人于险——我这步【{a}】已封住你的侧翼了。",
      "（折扇轻点）莫贪眼前一子之利，当心一步踏进我设好的双格夹击圈。"
    ],
    tanqi: [
      "（轻拂袖角如葛巾拂棋）这盘丰腹高隆，借中央坡势绕弯击落敌子方是妙手！",
      "（眯眼瞄准）滑石粉已匀，且看我这一弹如何将楼主边角那枚玉子送下盘去。",
      "（忍俊不禁）力道太猛反倒容易借坡滑出盘外，楼主手腕可要收稳些。"
    ]
  };

  function pickFallbackBanter(gameId, pLabel, aLabel) {
    var list = FALLBACK_BANTER[gameId] || FALLBACK_BANTER.gomoku;
    var tpl = list[Math.floor(Math.random() * list.length)];
    return tpl.replace(/\{p\}/g, pLabel || "此着").replace(/\{a\}/g, aLabel || "此手");
  }

  // =========================================================================
  // 6. 高 DPI 宣纸 Canvas 五大棋盘渲染器
  // =========================================================================
  function drawJellyStone(ctx, x, y, radius, side) {
    ctx.save();
    ctx.shadowColor = side === 1 ? "rgba(35, 28, 24, 0.36)" : "rgba(140, 122, 106, 0.32)";
    ctx.shadowBlur = Math.max(3, radius * 0.35);
    ctx.shadowOffsetY = Math.max(1.5, radius * 0.14);

    var grad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.1,
      x,
      y,
      radius
    );
    if (side === 1) {
      grad.addColorStop(0, "#625852");
      grad.addColorStop(0.5, "#36302D");
      grad.addColorStop(1, "#1D1917");
    } else {
      grad.addColorStop(0, "#FFFFFF");
      grad.addColorStop(0.62, "#F8F3EB");
      grad.addColorStop(1, "#DFD2C0");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = side === 1 ? "rgba(255,255,255,0.26)" : "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.arc(x - radius * 0.3, y - radius * 0.3, radius * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = side === 1 ? "rgba(255,255,255,0.12)" : "rgba(195,180,162,0.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  function computeBoardLayout(gameId, cssW, cssH, cols, rows) {
    if (gameId === "gomoku" || gameId === "go9" || gameId === "gewu") {
      var pad = Math.max(16, Math.round(cssW * (gameId === "gewu" ? 0.11 : 0.055)));
      var span = Math.min(cssW, cssH) - pad * 2;
      var step = span / (cols - 1);
      var ox = (cssW - step * (cols - 1)) / 2;
      var oy = (cssH - step * (rows - 1)) / 2;
      return { mode: "intersection", ox: ox, oy: oy, step: step, cols: cols, rows: rows };
    }
    if (gameId === "xiangqi") {
      var padX = Math.max(18, Math.round(cssW * 0.065));
      var padY = Math.max(18, Math.round(cssH * 0.055));
      var stepX = (cssW - padX * 2) / (cols - 1);
      var stepY = (cssH - padY * 2) / (rows - 1);
      var stepQ = Math.min(stepX, stepY);
      var oxQ = (cssW - stepQ * (cols - 1)) / 2;
      var oyQ = (cssH - stepQ * (rows - 1)) / 2;
      return { mode: "intersection", ox: oxQ, oy: oyQ, step: stepQ, cols: cols, rows: rows };
    }
    // reversi & jungle -> cell grid
    var padC = Math.max(10, Math.round(cssW * 0.032));
    var cellW = (cssW - padC * 2) / cols;
    var cellH = (cssH - padC * 2) / rows;
    var cell = Math.min(cellW, cellH);
    var oxC = (cssW - cell * cols) / 2;
    var oyC = (cssH - cell * rows) / 2;
    return { mode: "cell", ox: oxC, oy: oyC, step: cell, cols: cols, rows: rows };
  }

  function renderChessCanvas(canvas, adapter, state, selectedPos, legalMovesForTurn, aimPreview) {
    if (!canvas || !adapter || !state) return;
    var dpr = Math.min(root.devicePixelRatio || 1, 2.5);
    var cssW = canvas.clientWidth || 340;
    var cssH = canvas.clientHeight || 340;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    var ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    // 统一宣纸底纹渐变
    var bgGrad = ctx.createLinearGradient(0, 0, cssW, cssH);
    bgGrad.addColorStop(0, "#FBF7F0");
    bgGrad.addColorStop(1, "#F1E8DA");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    var layout = computeBoardLayout(adapter.id, cssW, cssH, adapter.cols, adapter.rows);
    var ox = layout.ox;
    var oy = layout.oy;
    var step = layout.step;

    // -----------------------------------------------------------------------
    // A. 五子棋 & 九路围棋
    // -----------------------------------------------------------------------
    if (adapter.id === "gomoku" || adapter.id === "go9") {
      var n = adapter.cols;
      var boardSpan = step * (n - 1);

      // 外框细线
      ctx.strokeStyle = "rgba(138, 118, 100, 0.58)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ox, oy, boardSpan, boardSpan);

      // 内部网格
      ctx.strokeStyle = "rgba(156, 138, 120, 0.45)";
      ctx.lineWidth = 1;
      for (var i = 0; i < n; i++) {
        var posX = ox + i * step;
        var posY = oy + i * step;
        ctx.beginPath();
        ctx.moveTo(ox, posY);
        ctx.lineTo(ox + boardSpan, posY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(posX, oy);
        ctx.lineTo(posX, oy + boardSpan);
        ctx.stroke();
      }

      // 星位
      var stars =
        adapter.id === "gomoku"
          ? [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]
          : [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]];
      ctx.fillStyle = "#8C7460";
      stars.forEach(function (pt) {
        ctx.beginPath();
        ctx.arc(ox + pt[0] * step, oy + pt[1] * step, adapter.id === "go9" ? 3.2 : 2.6, 0, Math.PI * 2);
        ctx.fill();
      });

      // 围棋终局领地半透明高亮
      if (adapter.id === "go9" && state.meta && state.meta.territory && state.meta.territory.territoryMap) {
        var tMap = state.meta.territory.territoryMap;
        for (var tr = 0; tr < n; tr++) {
          for (var tc = 0; tc < n; tc++) {
            var owner = tMap[tr][tc];
            if (!owner) continue;
            var tx = ox + tc * step;
            var ty = oy + tr * step;
            ctx.fillStyle = owner === 1 ? "rgba(44, 40, 36, 0.34)" : "rgba(255, 255, 255, 0.72)";
            ctx.strokeStyle = owner === 1 ? "rgba(44, 40, 36, 0.55)" : "rgba(165, 145, 125, 0.7)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.rect(tx - step * 0.22, ty - step * 0.22, step * 0.44, step * 0.44);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // 围棋打劫禁手点标记
      if (adapter.id === "go9" && state.meta && state.meta.koKey) {
        var parts = state.meta.koKey.split(",");
        var kr = parseInt(parts[0], 10);
        var kc = parseInt(parts[1], 10);
        if (!isNaN(kr) && !isNaN(kc)) {
          var kx = ox + kc * step;
          var ky = oy + kr * step;
          ctx.strokeStyle = "#C45A3C";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(kx - step * 0.2, ky - step * 0.2, step * 0.4, step * 0.4);
        }
      }

      // 棋子
      var radius = step * 0.43;
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          if (state.board[r][c] !== 0) {
            drawJellyStone(ctx, ox + c * step, oy + r * step, radius, state.board[r][c]);
          }
        }
      }

      // 最后落子光环
      if (state.lastMove && typeof state.lastMove.r === "number") {
        var lx = ox + state.lastMove.c * step;
        var ly = oy + state.lastMove.r * step;
        ctx.strokeStyle = state.lastMove.side === 1 ? "#E3A265" : "#5F9682";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(lx, ly, radius * 0.42, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 五子连珠胜线
      if (state.winningLine && state.winningLine.length >= 5) {
        var first = state.winningLine[0];
        var last = state.winningLine[state.winningLine.length - 1];
        ctx.strokeStyle = "#C95B3C";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ox + first.c * step, oy + first.r * step);
        ctx.lineTo(ox + last.c * step, oy + last.r * step);
        ctx.stroke();
      }
    }

    // -----------------------------------------------------------------------
    // B. 黑白翻转棋 · 阴阳翻覆 (8x8)
    // -----------------------------------------------------------------------
    else if (adapter.id === "reversi") {
      var rSize = 8;
      // 柔和青玉宣纸盘底
      ctx.fillStyle = "#E8EFEA";
      ctx.fillRect(ox, oy, step * rSize, step * rSize);

      for (var rr = 0; rr < rSize; rr++) {
        for (var cc = 0; cc < rSize; cc++) {
          var isCorner = (rr === 0 || rr === 7) && (cc === 0 || cc === 7);
          ctx.fillStyle = isCorner ? "rgba(180, 146, 102, 0.16)" : (rr + cc) % 2 === 0 ? "rgba(255,255,255,0.34)" : "rgba(116,142,126,0.08)";
          ctx.fillRect(ox + cc * step, oy + rr * step, step, step);
          ctx.strokeStyle = "rgba(114, 134, 122, 0.34)";
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + cc * step, oy + rr * step, step, step);
        }
      }

      // 合法落点柔和提示环（仅玩家回合）
      if (state.status === "playing" && state.turn === 1 && Array.isArray(legalMovesForTurn)) {
        legalMovesForTurn.forEach(function (m) {
          var hx = ox + (m.c + 0.5) * step;
          var hy = oy + (m.r + 0.5) * step;
          ctx.fillStyle = "rgba(196, 99, 62, 0.16)";
          ctx.strokeStyle = "rgba(196, 99, 62, 0.55)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(hx, hy, step * 0.19, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      }

      // 棋子
      var rRad = step * 0.4;
      for (var r2 = 0; r2 < rSize; r2++) {
        for (var c2 = 0; c2 < rSize; c2++) {
          if (state.board[r2][c2] !== 0) {
            drawJellyStone(ctx, ox + (c2 + 0.5) * step, oy + (r2 + 0.5) * step, rRad, state.board[r2][c2]);
          }
        }
      }

      // 最后落子与翻转标记
      if (state.lastMove && typeof state.lastMove.r === "number") {
        var rlx = ox + (state.lastMove.c + 0.5) * step;
        var rly = oy + (state.lastMove.r + 0.5) * step;
        ctx.strokeStyle = "#D67B48";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rlx, rly, rRad * 0.44, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // -----------------------------------------------------------------------
    // C. 中国象棋 · 楚汉沙盘 (9x10)
    // -----------------------------------------------------------------------
    else if (adapter.id === "xiangqi") {
      var xCols = 9;
      var xRows = 10;
      var bW = step * (xCols - 1);
      var bH = step * (xRows - 1);

      // 双层古风边框
      ctx.strokeStyle = "#8C6F56";
      ctx.lineWidth = 2;
      ctx.strokeRect(ox - 4, oy - 4, bW + 8, bH + 8);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(ox, oy, bW, bH);

      ctx.strokeStyle = "rgba(138, 112, 88, 0.65)";
      ctx.lineWidth = 1;

      // 横线
      for (var xr = 0; xr < xRows; xr++) {
        var y = oy + xr * step;
        ctx.beginPath();
        ctx.moveTo(ox, y);
        ctx.lineTo(ox + bW, y);
        ctx.stroke();
      }
      // 竖线（楚河汉界断开）
      for (var xc = 0; xc < xCols; xc++) {
        var x = ox + xc * step;
        if (xc === 0 || xc === xCols - 1) {
          ctx.beginPath();
          ctx.moveTo(x, oy);
          ctx.lineTo(x, oy + bH);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, oy);
          ctx.lineTo(x, oy + 4 * step);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(x, oy + 5 * step);
          ctx.lineTo(x, oy + bH);
          ctx.stroke();
        }
      }

      // 九宫斜线
      var drawPalaceX = function (topRow) {
        ctx.beginPath();
        ctx.moveTo(ox + 3 * step, oy + topRow * step);
        ctx.lineTo(ox + 5 * step, oy + (topRow + 2) * step);
        ctx.moveTo(ox + 5 * step, oy + topRow * step);
        ctx.lineTo(ox + 3 * step, oy + (topRow + 2) * step);
        ctx.stroke();
      };
      drawPalaceX(0);
      drawPalaceX(7);

      // 楚河汉界底带与文字
      ctx.fillStyle = "rgba(216, 198, 174, 0.22)";
      ctx.fillRect(ox + 1, oy + 4 * step + 1, bW - 2, step - 2);
      ctx.fillStyle = "#8C7056";
      ctx.font = "600 " + Math.max(12, Math.round(step * 0.44)) + 'px "GuanKiapTsingKhai", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("楚 河", ox + 2 * step, oy + 4.5 * step);
      ctx.fillText("汉 界", ox + 6 * step, oy + 4.5 * step);

      // 上一步起止虚线框
      if (state.lastMove && typeof state.lastMove.fromR === "number") {
        var lm = state.lastMove;
        ctx.strokeStyle = "rgba(196, 128, 62, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(ox + lm.fromC * step - step * 0.36, oy + lm.fromR * step - step * 0.36, step * 0.72, step * 0.72);
        ctx.setLineDash([]);
      }

      // 绘制棋子
      var pRad = step * 0.44;
      for (var qr = 0; qr < xRows; qr++) {
        for (var qc = 0; qc < xCols; qc++) {
          var piece = state.board[qr][qc];
          if (!piece) continue;
          var px = ox + qc * step;
          var py = oy + qr * step;
          var isSelected = selectedPos && selectedPos.r === qr && selectedPos.c === qc;

          ctx.save();
          ctx.shadowColor = isSelected ? "rgba(214, 114, 75, 0.55)" : "rgba(72, 54, 40, 0.28)";
          ctx.shadowBlur = isSelected ? 10 : 4;
          ctx.shadowOffsetY = isSelected ? 0 : 2;

          var pGrad = ctx.createRadialGradient(px - pRad * 0.25, py - pRad * 0.25, pRad * 0.1, px, py, pRad);
          pGrad.addColorStop(0, "#FFFBF2");
          pGrad.addColorStop(0.75, "#F3E4CE");
          pGrad.addColorStop(1, "#DEC4A2");
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.arc(px, py, pRad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 外圈与内双环
          var ink = piece.side === 1 ? "#A62E22" : "#26282A";
          ctx.strokeStyle = isSelected ? "#D96A3A" : ink;
          ctx.lineWidth = isSelected ? 2.4 : 1.4;
          ctx.beginPath();
          ctx.arc(px, py, pRad, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = piece.side === 1 ? "rgba(166, 46, 34, 0.45)" : "rgba(38, 40, 42, 0.4)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(px, py, pRad * 0.8, 0, Math.PI * 2);
          ctx.stroke();

          // 棋字
          ctx.fillStyle = ink;
          ctx.font = "bold " + Math.max(12, Math.round(pRad * 1.08)) + 'px "GuanKiapTsingKhai", serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(piece.label, px, py + 1);
        }
      }

      // 高亮选中棋子的全部合法目标
      if (selectedPos && Array.isArray(legalMovesForTurn)) {
        legalMovesForTurn.forEach(function (m) {
          if (m.fromR !== selectedPos.r || m.fromC !== selectedPos.c) return;
          var tx = ox + m.toC * step;
          var ty = oy + m.toR * step;
          var hasTarget = !!state.board[m.toR][m.toC];
          if (hasTarget) {
            ctx.strokeStyle = "#C94632";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(tx, ty, pRad * 1.06, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = "rgba(79, 134, 108, 0.85)";
            ctx.beginPath();
            ctx.arc(tx, ty, step * 0.14, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
    }

    // -----------------------------------------------------------------------
    // D. 东汉斗兽棋 · 奇兽演武 (7x9)
    // -----------------------------------------------------------------------
    else if (adapter.id === "jungle") {
      var jCols = 7;
      var jRows = 9;
      for (var jr = 0; jr < jRows; jr++) {
        for (var jc = 0; jc < jCols; jc++) {
          var t = adapter.getTerrain(jr, jc);
          var cx = ox + jc * step;
          var cy = oy + jr * step;

          if (t === "RIVER") {
            ctx.fillStyle = "#D4E6E5";
          } else if (t === "DEN_1") {
            ctx.fillStyle = "#F5DFD6";
          } else if (t === "DEN_2") {
            ctx.fillStyle = "#DCE7E2";
          } else if (t === "TRAP_1" || t === "TRAP_2") {
            ctx.fillStyle = "#F2E6D2";
          } else {
            ctx.fillStyle = (jr + jc) % 2 === 0 ? "#FAF5EC" : "#F3EBDD";
          }
          ctx.fillRect(cx, cy, step, step);
          ctx.strokeStyle = "rgba(154, 134, 114, 0.36)";
          ctx.lineWidth = 1;
          ctx.strokeRect(cx, cy, step, step);

          // 地形标识文字/水纹
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          if (t === "RIVER") {
            ctx.strokeStyle = "rgba(96, 146, 150, 0.42)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cx + step * 0.2, cy + step * 0.42);
            ctx.quadraticCurveTo(cx + step * 0.5, cy + step * 0.32, cx + step * 0.8, cy + step * 0.42);
            ctx.moveTo(cx + step * 0.2, cy + step * 0.65);
            ctx.quadraticCurveTo(cx + step * 0.5, cy + step * 0.55, cx + step * 0.8, cy + step * 0.65);
            ctx.stroke();
          } else if (t === "DEN_1" || t === "DEN_2") {
            ctx.fillStyle = t === "DEN_1" ? "#B25236" : "#446D61";
            ctx.font = "bold " + Math.max(11, Math.round(step * 0.34)) + 'px "GuanKiapTsingKhai", serif';
            ctx.fillText(t === "DEN_1" ? "己穴" : "敌穴", cx + step * 0.5, cy + step * 0.5);
          } else if (t === "TRAP_1" || t === "TRAP_2") {
            ctx.fillStyle = "#A07A4A";
            ctx.font = "600 " + Math.max(10, Math.round(step * 0.32)) + 'px "GuanKiapTsingKhai", serif';
            ctx.fillText("阱", cx + step * 0.5, cy + step * 0.5);
          }
        }
      }

      // 奇兽印章棋子
      var jRad = step * 0.4;
      for (var jr2 = 0; jr2 < jRows; jr2++) {
        for (var jc2 = 0; jc2 < jCols; jc2++) {
          var beast = state.board[jr2][jc2];
          if (!beast) continue;
          var bx = ox + (jc2 + 0.5) * step;
          var by = oy + (jr2 + 0.5) * step;
          var isSelJ = selectedPos && selectedPos.r === jr2 && selectedPos.c === jc2;

          ctx.save();
          ctx.shadowColor = isSelJ ? "rgba(214, 114, 75, 0.55)" : "rgba(60, 48, 38, 0.24)";
          ctx.shadowBlur = isSelJ ? 10 : 4;
          ctx.shadowOffsetY = 2;

          ctx.fillStyle = beast.side === 1 ? "#FBF1E8" : "#EDF3F0";
          ctx.beginPath();
          ctx.arc(bx, by, jRad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          var jInk = beast.side === 1 ? "#A83B28" : "#2D4D46";
          ctx.strokeStyle = isSelJ ? "#E2773C" : jInk;
          ctx.lineWidth = isSelJ ? 2.5 : 1.7;
          ctx.beginPath();
          ctx.arc(bx, by, jRad, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = jInk;
          ctx.font = "bold " + Math.max(12, Math.round(jRad * 0.96)) + 'px "GuanKiapTsingKhai", serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(beast.label, bx, by - 1);

          // 右下角战力数字徽章
          ctx.fillStyle = jInk;
          ctx.beginPath();
          ctx.arc(bx + jRad * 0.64, by + jRad * 0.62, jRad * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FFF";
          ctx.font = "bold " + Math.max(8, Math.round(jRad * 0.48)) + "px sans-serif";
          ctx.fillText(String(beast.rank), bx + jRad * 0.64, by + jRad * 0.64);
        }
      }

      // 高亮选中兽的合法落点
      if (selectedPos && Array.isArray(legalMovesForTurn)) {
        legalMovesForTurn.forEach(function (m) {
          if (m.fromR !== selectedPos.r || m.fromC !== selectedPos.c) return;
          var tx = ox + (m.toC + 0.5) * step;
          var ty = oy + (m.toR + 0.5) * step;
          var hasTarget = !!state.board[m.toR][m.toC];
          if (hasTarget) {
            ctx.strokeStyle = "#C94632";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(tx, ty, jRad * 1.08, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = m.jumped ? "rgba(216, 134, 58, 0.88)" : "rgba(79, 134, 108, 0.86)";
            ctx.beginPath();
            ctx.arc(tx, ty, step * 0.14, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
    }

    // -----------------------------------------------------------------------
    // E. 经典 3x3 井字棋 · 九宫连珠
    // -----------------------------------------------------------------------
    else if (adapter.id === "tictactoe") {
      var tSpan = step * 3;
      // 柔和宣纸格底
      for (var tr0 = 0; tr0 < 3; tr0++) {
        for (var tc0 = 0; tc0 < 3; tc0++) {
          ctx.fillStyle = (tr0 + tc0) % 2 === 0 ? "rgba(255,255,255,0.42)" : "rgba(216,196,170,0.16)";
          ctx.fillRect(ox + tc0 * step, oy + tr0 * step, step, step);
        }
      }
      // 粗水墨九宫格线
      ctx.strokeStyle = "#8A715A";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (var ti = 1; ti <= 2; ti++) {
        ctx.beginPath();
        ctx.moveTo(ox + ti * step, oy + 6);
        ctx.lineTo(ox + ti * step, oy + tSpan - 6);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ox + 6, oy + ti * step);
        ctx.lineTo(ox + tSpan - 6, oy + ti * step);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(138, 113, 90, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ox, oy, tSpan, tSpan);

      // 绘制墨玉圆印 (1) 与朱砂叉印 (2)
      for (var tr1 = 0; tr1 < 3; tr1++) {
        for (var tc1 = 0; tc1 < 3; tc1++) {
          var v = state.board[tr1][tc1];
          if (!v) continue;
          var tcx = ox + (tc1 + 0.5) * step;
          var tcy = oy + (tr1 + 0.5) * step;
          var markR = step * 0.28;
          ctx.save();
          ctx.lineCap = "round";
          if (v === 1) {
            ctx.strokeStyle = "#36463D";
            ctx.lineWidth = Math.max(5, step * 0.085);
            ctx.beginPath();
            ctx.arc(tcx, tcy, markR, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.strokeStyle = "#B6452E";
            ctx.lineWidth = Math.max(5, step * 0.085);
            ctx.beginPath();
            ctx.moveTo(tcx - markR, tcy - markR);
            ctx.lineTo(tcx + markR, tcy + markR);
            ctx.moveTo(tcx + markR, tcy - markR);
            ctx.lineTo(tcx - markR, tcy + markR);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 三连胜线
      if (state.winningLine && state.winningLine.length === 3) {
        var wf = state.winningLine[0];
        var wl = state.winningLine[2];
        ctx.strokeStyle = "#C95232";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ox + (wf.c + 0.5) * step, oy + (wf.r + 0.5) * step);
        ctx.lineTo(ox + (wl.c + 0.5) * step, oy + (wl.r + 0.5) * step);
        ctx.stroke();
      }
    }

    // -----------------------------------------------------------------------
    // F. 汉代六博棋 · 规矩纹博局 (7x7 闭环24格 + 中央水池双鱼)
    // -----------------------------------------------------------------------
    else if (adapter.id === "liubo") {
      var lSize = 7;
      var lSpan = step * lSize;

      // 汉代漆木宣纸边框与底纹
      ctx.fillStyle = "#F4E9D7";
      ctx.fillRect(ox, oy, lSpan, lSpan);
      ctx.strokeStyle = "#7D5B3E";
      ctx.lineWidth = 2.2;
      ctx.strokeRect(ox, oy, lSpan, lSpan);

      // 规矩纹装饰内框 (TLV 几何线)
      ctx.strokeStyle = "rgba(138, 98, 62, 0.36)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(ox + step * 1.15, oy + step * 1.15, step * 4.7, step * 4.7);
      // 四边 T 门连接线
      ctx.beginPath();
      ctx.moveTo(ox + 3.5 * step, oy + step);
      ctx.lineTo(ox + 3.5 * step, oy + 2.2 * step);
      ctx.moveTo(ox + 3.5 * step, oy + 6 * step);
      ctx.lineTo(ox + 3.5 * step, oy + 4.8 * step);
      ctx.moveTo(ox + step, oy + 3.5 * step);
      ctx.lineTo(ox + 2.2 * step, oy + 3.5 * step);
      ctx.moveTo(ox + 6 * step, oy + 3.5 * step);
      ctx.lineTo(ox + 4.8 * step, oy + 3.5 * step);
      ctx.stroke();

      // 绘制外圈 24 格曲道
      var track = adapter.TRACK || [];
      for (var li = 0; li < track.length; li++) {
        var pt = track[li];
        var lx = ox + pt.c * step;
        var ly = oy + pt.r * step;
        var isCorner = li === 0 || li === 6 || li === 12 || li === 18;
        var isGate = li === 3 || li === 9 || li === 15 || li === 21;

        ctx.fillStyle = isCorner ? "#EFE0C5" : isGate ? "#DCEAE5" : "#FAF5EC";
        ctx.fillRect(lx + 1, ly + 1, step - 2, step - 2);
        ctx.strokeStyle = "rgba(146, 118, 88, 0.42)";
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 1, ly + 1, step - 2, step - 2);

        if (isCorner || isGate) {
          ctx.fillStyle = isCorner ? "rgba(154, 102, 48, 0.55)" : "rgba(62, 118, 102, 0.65)";
          ctx.font = "600 " + Math.max(9, Math.round(step * 0.28)) + 'px "GuanKiapTsingKhai", serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(isCorner ? "升" : "津", lx + step * 0.5, ly + step * 0.5);
        }
      }

      // 中央「水池」(覆盖 2.2..4.8 视觉框，中心在 3,3)
      var pondX = ox + 2.2 * step;
      var pondY = oy + 2.2 * step;
      var pondW = step * 2.6;
      var pGrad2 = ctx.createRadialGradient(
        ox + 3.5 * step,
        oy + 3.5 * step,
        step * 0.2,
        ox + 3.5 * step,
        oy + 3.5 * step,
        pondW * 0.7
      );
      pGrad2.addColorStop(0, "#D8ECEB");
      pGrad2.addColorStop(1, "#B8D6D4");
      ctx.fillStyle = pGrad2;
      ctx.fillRect(pondX, pondY, pondW, pondW);
      ctx.strokeStyle = "#5B8E8A";
      ctx.lineWidth = 2;
      ctx.strokeRect(pondX, pondY, pondW, pondW);

      // 水池水波与剩余游鱼矢量纹
      var fishCount = (state.meta && state.meta.pondFish) || 0;
      ctx.fillStyle = "#396965";
      ctx.font = "600 " + Math.max(10, Math.round(step * 0.3)) + 'px "GuanKiapTsingKhai", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("水池 · 鱼" + fishCount, ox + 3.5 * step, pondY + step * 0.42);

      // 画游鱼剪影
      for (var fi = 0; fi < fishCount; fi++) {
        var fx = ox + (3.1 + fi * 0.8) * step;
        var fy = pondY + pondW - step * 0.45;
        ctx.fillStyle = "rgba(56, 112, 108, 0.55)";
        ctx.beginPath();
        ctx.ellipse(fx, fy, step * 0.22, step * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(fx + step * 0.18, fy);
        ctx.lineTo(fx + step * 0.33, fy - step * 0.1);
        ctx.lineTo(fx + step * 0.33, fy + step * 0.1);
        ctx.closePath();
        ctx.fill();
      }

      // 绘制六博棋子（枭 / 散）
      var pieces = (state.meta && state.meta.pieces) || [];
      var bRad = step * 0.38;
      pieces.forEach(function (p) {
        if (p.zone !== "track" && p.zone !== "pond") return;
        var pr = p.zone === "pond" ? 3 : track[p.idx].r;
        var pc = p.zone === "pond" ? 3 : track[p.idx].c;
        var px = ox + (pc + 0.5) * step;
        var py = oy + (pr + 0.5) * step;
        var isSelL = selectedPos && selectedPos.r === pr && selectedPos.c === pc;

        ctx.save();
        ctx.shadowColor = isSelL ? "rgba(214, 114, 75, 0.65)" : "rgba(50, 38, 28, 0.28)";
        ctx.shadowBlur = isSelL ? 10 : 4;
        ctx.shadowOffsetY = 2;

        ctx.fillStyle = p.side === 1 ? (p.role === "owl" ? "#FFF2E2" : "#FBF4EA") : (p.role === "owl" ? "#E4EFEA" : "#EFF5F2");
        ctx.beginPath();
        ctx.arc(px, py, p.role === "owl" ? bRad * 1.08 : bRad * 0.94, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        var inkL = p.side === 1 ? "#A83B28" : "#2D4D46";
        ctx.strokeStyle = isSelL ? "#E57A35" : inkL;
        ctx.lineWidth = isSelL ? 2.6 : p.role === "owl" ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(px, py, p.role === "owl" ? bRad * 1.08 : bRad * 0.94, 0, Math.PI * 2);
        ctx.stroke();

        if (p.role === "owl") {
          ctx.strokeStyle = "rgba(196, 146, 62, 0.72)";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(px, py, bRad * 0.82, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = inkL;
        ctx.font = "bold " + Math.max(11, Math.round(bRad * 0.98)) + 'px "GuanKiapTsingKhai", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.role === "owl" ? "枭" : "散", px, py + 0.5);

        // 衔鱼金徽
        if (p.hasFish) {
          ctx.fillStyle = "#C88A2B";
          ctx.beginPath();
          ctx.arc(px + bRad * 0.72, py - bRad * 0.65, bRad * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FFF";
          ctx.font = "bold " + Math.max(8, Math.round(bRad * 0.44)) + "px serif";
          ctx.fillText("鱼", px + bRad * 0.72, py - bRad * 0.63);
        }
      });

      // 若已掷箸且尚未选子，给可动的己方棋子描一圈柔和提示环
      if (state.status === "playing" && state.turn === 1 && state.meta && state.meta.dice && !selectedPos && Array.isArray(legalMovesForTurn)) {
        var movableKeys = {};
        legalMovesForTurn.forEach(function (m) {
          if (!m.deploy && m.fromR >= 0) {
            var k = m.fromR + "," + m.fromC;
            if (!movableKeys[k]) {
              movableKeys[k] = true;
              ctx.strokeStyle = "rgba(216, 128, 56, 0.75)";
              ctx.lineWidth = 2;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.arc(ox + (m.fromC + 0.5) * step, oy + (m.fromR + 0.5) * step, bRad * 1.24, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        });
      }

      // 高亮选中六博棋子的全部合法目标（含入水池与杀敌红环）
      if (selectedPos && Array.isArray(legalMovesForTurn)) {
        legalMovesForTurn.forEach(function (m) {
          if (m.deploy || m.fromR !== selectedPos.r || m.fromC !== selectedPos.c) return;
          var tx = ox + (m.toC + 0.5) * step;
          var ty = oy + (m.toR + 0.5) * step;
          var hasEnemy = !!state.board[m.toR][m.toC];
          if (hasEnemy) {
            ctx.strokeStyle = "#C94632";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(tx, ty, bRad * 1.15, 0, Math.PI * 2);
            ctx.stroke();
          } else if (m.toZone === "pond") {
            ctx.strokeStyle = "#C88A2B";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(tx, ty, step * 0.44, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = "rgba(79, 134, 108, 0.88)";
            ctx.beginPath();
            ctx.arc(tx, ty, step * 0.16, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
    }

    // -----------------------------------------------------------------------
    // G. 汉代格五 · 塞戏围杀 (5x5 四道交正)
    // -----------------------------------------------------------------------
    else if (adapter.id === "gewu") {
      var gSpan = step * 4;
      ctx.strokeStyle = "#8C7056";
      ctx.lineWidth = 2.2;
      ctx.strokeRect(ox, oy, gSpan, gSpan);

      // 内网线
      ctx.strokeStyle = "rgba(138, 112, 88, 0.58)";
      ctx.lineWidth = 1.4;
      for (var gi = 1; gi < 4; gi++) {
        ctx.beginPath();
        ctx.moveTo(ox, oy + gi * step);
        ctx.lineTo(ox + gSpan, oy + gi * step);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ox + gi * step, oy);
        ctx.lineTo(ox + gi * step, oy + gSpan);
        ctx.stroke();
      }
      // 天元中心菱形装饰
      ctx.strokeStyle = "rgba(176, 128, 78, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ox + 2 * step, oy + 1.65 * step);
      ctx.lineTo(ox + 2.35 * step, oy + 2 * step);
      ctx.lineTo(ox + 2 * step, oy + 2.35 * step);
      ctx.lineTo(ox + 1.65 * step, oy + 2 * step);
      ctx.closePath();
      ctx.stroke();

      // 绘制棋子
      var gRad = step * 0.34;
      for (var gr = 0; gr < 5; gr++) {
        for (var gc = 0; gc < 5; gc++) {
          var gv = state.board[gr][gc];
          if (!gv) continue;
          var gx = ox + gc * step;
          var gy = oy + gr * step;
          var isSelG = selectedPos && selectedPos.r === gr && selectedPos.c === gc;
          drawJellyStone(ctx, gx, gy, gRad, gv);
          if (isSelG) {
            ctx.strokeStyle = "#D96A3A";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(gx, gy, gRad * 1.15, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // 高亮选中子的平步(绿)与跃格(金)合法落点
      if (selectedPos && Array.isArray(legalMovesForTurn)) {
        legalMovesForTurn.forEach(function (m) {
          if (m.fromR !== selectedPos.r || m.fromC !== selectedPos.c) return;
          var tx = ox + m.toC * step;
          var ty = oy + m.toR * step;
          ctx.fillStyle = m.jumped ? "rgba(216, 134, 58, 0.88)" : "rgba(79, 134, 108, 0.88)";
          ctx.beginPath();
          ctx.arc(tx, ty, step * 0.14, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    // -----------------------------------------------------------------------
    // H. 汉魏弹棋 · 丰腹高隆 (360x360 物理玉盘 + 中央圆丘等高线 + 拖拽蓄力瞄准)
    // -----------------------------------------------------------------------
    else if (adapter.id === "tanqi") {
      var world = adapter.WORLD || 360;
      var scale = Math.min(cssW, cssH) / world;
      var tox = (cssW - world * scale) / 2;
      var toy = (cssH - world * scale) / 2;
      var cxW = tox + (adapter.CENTER || 180) * scale;
      var cyW = toy + (adapter.CENTER || 180) * scale;
      var hillR = (adapter.HILL_R || 96) * scale;

      // 外围微暗落盘边界感
      ctx.fillStyle = "#E8DEC9";
      ctx.fillRect(tox, toy, world * scale, world * scale);
      ctx.strokeStyle = "rgba(168, 78, 52, 0.42)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(tox + 2, toy + 2, world * scale - 4, world * scale - 4);
      ctx.setLineDash([]);

      // 中央「丰腹高隆」圆丘渐变与等高线
      var hillGrad = ctx.createRadialGradient(cxW - hillR * 0.18, cyW - hillR * 0.18, hillR * 0.08, cxW, cyW, hillR);
      hillGrad.addColorStop(0, "#FFFDF7");
      hillGrad.addColorStop(0.55, "#F6ECDC");
      hillGrad.addColorStop(1, "rgba(222, 206, 182, 0.15)");
      ctx.fillStyle = hillGrad;
      ctx.beginPath();
      ctx.arc(cxW, cyW, hillR, 0, Math.PI * 2);
      ctx.fill();

      [0.35, 0.68, 1.0].forEach(function (ratio) {
        ctx.strokeStyle = "rgba(154, 128, 98, " + (0.42 - ratio * 0.18) + ")";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(cxW, cyW, hillR * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      ctx.fillStyle = "rgba(146, 122, 96, 0.5)";
      ctx.font = "600 " + Math.max(10, Math.round(12 * scale)) + 'px "GuanKiapTsingKhai", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("丰腹高隆", cxW, cyW);

      // 绘制所有存活弹子
      var stones = (state.meta && state.meta.stones) || [];
      var sRad = (adapter.PIECE_R || 16) * scale;
      stones.forEach(function (st) {
        if (!st.alive) return;
        var sx = tox + st.x * scale;
        var sy = toy + st.y * scale;
        drawJellyStone(ctx, sx, sy, sRad, st.side);
        if (aimPreview && aimPreview.stoneId === st.id) {
          ctx.strokeStyle = aimPreview.isAi ? "#5C8E7D" : "#D66538";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(sx, sy, sRad * 1.18, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // 绘制蓄力拉绳与正向瞄准虚线
      if (aimPreview && (Math.abs(aimPreview.vx) > 0.3 || Math.abs(aimPreview.vy) > 0.3)) {
        var ax = tox + aimPreview.x * scale;
        var ay = toy + aimPreview.y * scale;
        var spd = Math.hypot(aimPreview.vx, aimPreview.vy);
        var ux = aimPreview.vx / spd;
        var uy = aimPreview.vy / spd;
        var rayLen = Math.min(130, 32 + spd * 7.5) * scale;

        // 正向预测虚线
        ctx.save();
        ctx.strokeStyle = aimPreview.isAi ? "rgba(68, 124, 108, 0.85)" : "rgba(208, 92, 48, 0.88)";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + ux * rayLen, ay + uy * rayLen);
        ctx.stroke();
        ctx.setLineDash([]);

        // 反向拉绳（仅玩家拖拽时显示）
        if (!aimPreview.isAi) {
          var pullLen = Math.min(82, spd * 5.2) * scale;
          ctx.strokeStyle = "rgba(138, 86, 48, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - ux * pullLen, ay - uy * pullLen);
          ctx.stroke();
          ctx.fillStyle = "#C95232";
          ctx.beginPath();
          ctx.arc(ax - ux * pullLen, ay - uy * pullLen, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // 7. 主页面 React 组件：ChessArenaPage
  // =========================================================================
  function ChessArenaPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var RulesEngine = root.ChessRulesAIEngine;
    var gamesList = RulesEngine ? RulesEngine.GAMES : [];

    var _gameId = useState(function () {
      try {
        var saved = localStorage.getItem(GAME_STORAGE_KEY);
        if (saved && RulesEngine && RulesEngine.GAME_MAP[saved]) return saved;
      } catch (_) {}
      return "gomoku";
    });
    var gameId = _gameId[0];
    var setGameId = _gameId[1];

    var _difficulty = useState(function () {
      try {
        var d = localStorage.getItem(DIFF_STORAGE_KEY);
        if (d === "easy" || d === "normal" || d === "hard") return d;
      } catch (_) {}
      return "normal";
    });
    var difficulty = _difficulty[0];
    var setDifficulty = _difficulty[1];

    var adapter = useMemo(function () {
      return RulesEngine ? RulesEngine.getGame(gameId) : null;
    }, [gameId]);

    var _gameState = useState(function () {
      return adapter ? adapter.createInitialState() : null;
    });
    var gameState = _gameState[0];
    var setGameState = _gameState[1];

    var _historyStack = useState([]); // 用于悔棋的历史状态快照
    var historyStack = _historyStack[0];
    var setHistoryStack = _historyStack[1];

    var _selectedPos = useState(null); // 象棋/斗兽棋选中的己方棋子
    var selectedPos = _selectedPos[0];
    var setSelectedPos = _selectedPos[1];

    var _isAiThinking = useState(false);
    var isAiThinking = _isAiThinking[0];
    var setIsAiThinking = _isAiThinking[1];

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

    var togglePureMode = function () {
      setPureMode(function (prev) {
        var next = !prev;
        pureModeRef.current = next;
        try {
          localStorage.setItem(PURE_MODE_STORAGE_KEY, next ? "1" : "0");
        } catch (_) {}
        if (next) {
          setTopBubble(null);
          if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
        }
        return next;
      });
    };

    var _stats = useState(loadStats);
    var stats = _stats[0];
    var setStats = _stats[1];

    var _earnedCoins = useState(0);
    var earnedCoins = _earnedCoins[0];
    var setEarnedCoins = _earnedCoins[1];

    // 名士与心理战对话状态
    var _availableChars = useState([]);
    var availableChars = _availableChars[0];
    var setAvailableChars = _availableChars[1];

    var _selectedChar = useState(null);
    var selectedChar = _selectedChar[0];
    var setSelectedChar = _selectedChar[1];

    var _topBubble = useState(null);
    var topBubble = _topBubble[0];
    var setTopBubble = _topBubble[1];

    var _chatHistory = useState([]);
    var chatHistory = _chatHistory[0];
    var setChatHistory = _chatHistory[1];

    var _chatInput = useState("");
    var chatInput = _chatInput[0];
    var setChatInput = _chatInput[1];

    var _isAiReplyingChat = useState(false);
    var isAiReplyingChat = _isAiReplyingChat[0];
    var setIsAiReplyingChat = _isAiReplyingChat[1];

    // 抽屉弹窗开关
    var _showGameModal = useState(false);
    var showGameModal = _showGameModal[0];
    var setShowGameModal = _showGameModal[1];

    var _showCharModal = useState(false);
    var showCharModal = _showCharModal[0];
    var setShowCharModal = _showCharModal[1];

    var _showChatModal = useState(false);
    var showChatModal = _showChatModal[0];
    var setShowChatModal = _showChatModal[1];

    var _showRulesModal = useState(false);
    var showRulesModal = _showRulesModal[0];
    var setShowRulesModal = _showRulesModal[1];

    var _showFeilong = useState(false);
    var showFeilong = _showFeilong[0];
    var setShowFeilong = _showFeilong[1];

    var canvasRef = useRef(null);
    var matchEpochRef = useRef(1);
    var awardedMatchEpochRef = useRef(0);
    var aiTimerRef = useRef(null);
    var bubbleTimerRef = useRef(null);
    var tanqiRafRef = useRef(null);
    var tanqiDragRef = useRef(null);
    var tanqiLastSfxRef = useRef(0);
    var _aimPreview = useState(null);
    var aimPreview = _aimPreview[0];
    var setAimPreview = _aimPreview[1];
    var xiuyiAvatarMap = useMemo(loadXiuyiAvatarMap, []);

    // 1. 加载有效单人传讯名士（han-avatar-delivery）
    useEffect(function () {
      var alive = true;
      (async function () {
        try {
          var rawChars = [];
          if (root.chatCharacterStore && typeof root.chatCharacterStore.getAll === "function") {
            rawChars = await root.chatCharacterStore.getAll();
          } else {
            rawChars = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          }
          var valid = (rawChars || []).filter(isValidSingleCharacter);
          if (!alive) return;
          setAvailableChars(valid);

          var savedId = localStorage.getItem(CHAR_STORAGE_KEY);
          var picked = null;
          if (savedId) {
            picked = valid.find(function (c) {
              return String(c.id) === String(savedId);
            });
          }
          if (!picked && valid.length > 0) picked = valid[0];
          if (picked) setSelectedChar(picked);
        } catch (err) {
          console.error("加载弈林名士列表失败:", err);
        }
      })();
      return function () {
        alive = false;
      };
    }, []);

    // 2. 加载所选名士历史对话
    useEffect(function () {
      if (selectedChar && selectedChar.id) {
        ChessChatDB.getMessages(selectedChar.id).then(function (msgs) {
          setChatHistory(msgs || []);
        });
      }
    }, [selectedChar]);

    // 3. 清理定时器与物理帧循环
    useEffect(function () {
      return function () {
        if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
        if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
        if (tanqiRafRef.current) cancelAnimationFrame(tanqiRafRef.current);
      };
    }, []);

    var showBubble = useCallback(function (text) {
      if (!text) return;
      setTopBubble(text);
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = setTimeout(function () {
        setTopBubble(null);
      }, 9000);
    }, []);

    // 4. 当前回合合法着法
    var legalMovesForTurn = useMemo(function () {
      if (!adapter || !gameState || gameState.status !== "playing") return [];
      return adapter.getLegalMoves(gameState, gameState.turn);
    }, [adapter, gameState]);

    // 5. 重绘高 DPI Canvas
    useEffect(function () {
      renderChessCanvas(canvasRef.current, adapter, gameState, selectedPos, legalMovesForTurn, aimPreview);
    }, [adapter, gameState, selectedPos, legalMovesForTurn, aimPreview]);

    // 6. 窗口 resize 时重新绘制
    useEffect(function () {
      var onResize = function () {
        renderChessCanvas(canvasRef.current, adapter, gameState, selectedPos, legalMovesForTurn, aimPreview);
      };
      root.addEventListener && root.addEventListener("resize", onResize);
      return function () {
        root.removeEventListener && root.removeEventListener("resize", onResize);
      };
    }, [adapter, gameState, selectedPos, legalMovesForTurn, aimPreview]);

    // 7. 终局幂等金库结算 + 战绩记录
    useEffect(function () {
      if (!gameState || !adapter || gameState.status === "playing") return;
      if (awardedMatchEpochRef.current === matchEpochRef.current) return;
      awardedMatchEpochRef.current = matchEpochRef.current;

      var diffBonus = difficulty === "hard" ? 10 : difficulty === "normal" ? 4 : 0;
      var coins = 3;
      if (gameState.status === "player_win") {
        coins = Math.min(35, (adapter.rewardBase || 15) + diffBonus);
        playChessSfx("win", muted);
      } else if (gameState.status === "draw") {
        coins = 8;
        playChessSfx("piece", muted);
      } else {
        coins = 3;
        playChessSfx("lose", muted);
      }
      setEarnedCoins(coins);

      // 更新战绩
      setStats(function (prev) {
        var next = Object.assign({}, prev);
        var cur = Object.assign({ win: 0, lose: 0, draw: 0, streak: 0, bestStreak: 0 }, next[adapter.id] || {});
        if (gameState.status === "player_win") {
          cur.win += 1;
          cur.streak += 1;
          if (cur.streak > cur.bestStreak) cur.bestStreak = cur.streak;
        } else if (gameState.status === "ai_win") {
          cur.lose += 1;
          cur.streak = 0;
        } else {
          cur.draw += 1;
        }
        next[adapter.id] = cur;
        saveStats(next);
        return next;
      });

      // 金库结算
      try {
        var curCoins = parseInt(localStorage.getItem("farm_coins") || "0", 10) || 0;
        localStorage.setItem("farm_coins", String(curCoins + coins));
        root.dispatchEvent && root.dispatchEvent(new Event("storage"));
        if (typeof root.addTransactionRecord === "function") {
          var outcomeText =
            gameState.status === "player_win" ? "大获全胜" : gameState.status === "draw" ? "握手言和" : "切磋暂歇";
          root.addTransactionRecord({
            type: "income",
            amount: coins,
            title: "棋逢对手 · " + adapter.name,
            description:
              "与【" +
              ((selectedChar && selectedChar.name) || "密探") +
              "】切磋" +
              adapter.shortName +
              "（" +
              gameState.moveCount +
              "手），战果【" +
              outcomeText +
              "】",
            time: new Date().toLocaleString()
          });
        }
      } catch (_) {}
    }, [gameState, adapter, difficulty, muted, selectedChar]);

    // 8. 非阻塞名士心理战台词触发（完全不卡棋盘操作；纯净对弈模式下完全静默且不调 LLM）
    var triggerNonBlockingBanter = useCallback(
      function (nextState, lastPlayerMove, lastAiMove, epochAtCall) {
        if (pureModeRef.current) return;
        if (!selectedChar || !adapter) return;
        var hasEvent = !!(nextState.meta && nextState.meta.importantEvent);
        var isEnd = nextState.status !== "playing";
        // 节流：开局前2手、终局、关键吃子/将军/翻盘必触发；平稳中盘每2手触发一次
        var shouldCallLLM = isEnd || hasEvent || nextState.moveCount <= 2 || nextState.moveCount % 4 === 0;
        var pLabel = adapter.formatMoveLabel(lastPlayerMove, nextState);
        var aLabel = adapter.formatMoveLabel(lastAiMove, nextState);

        if (!shouldCallLLM || typeof root.sendToLLM !== "function") {
          if (hasEvent || isEnd || nextState.moveCount === 2) {
            showBubble(pickFallbackBanter(adapter.id, pLabel, aLabel));
          }
          return;
        }

        (async function () {
          try {
            var worldContext = root.getWorldBookContext ? await root.getWorldBookContext() : "";
            var profile = selectedChar.profile || {};
            var charContext =
              "【名士设定】姓名:" +
              selectedChar.name +
              "；性格:" +
              (profile.personality || profile.description || "机敏睿智") +
              "；口吻:" +
              (profile.style || profile.tone || "古风自然") +
              "；背景:" +
              (profile.background || "绣衣楼名士");
            var summary = adapter.summarizeBoardForLLM(nextState, lastPlayerMove, lastAiMove);
            var sysPrompt =
              "你正在扮演【" +
              selectedChar.name +
              "】与楼主对坐下棋。\n" +
              (worldContext ? worldContext + "\n" : "") +
              charContext +
              "\n【当前对弈实况】\n" +
              summary +
              "\n【心理战台词要求】紧扣当前棋种规则与具体落子，半真半假诱导、调侃或点评楼主，20~48字，直接输出角色口吻台词，禁止出戏或提及AI。";

            root.sendToLLM(
              [
                { role: "system", content: sysPrompt },
                { role: "user", content: "请针对刚才这手棋说一句契合你性格的心理战台词：" }
              ],
              null,
              async function (reply) {
                if (epochAtCall !== matchEpochRef.current || pureModeRef.current) return; // 已切局/切棋种/开启纯净模式则丢弃过期回调
                var clean = (reply || "").trim();
                if (!clean) return;
                showBubble(clean);
                var msg = {
                  id: Date.now() + Math.random(),
                  role: "assistant",
                  gameId: adapter.shortName,
                  content: clean,
                  timestamp: Date.now()
                };
                setChatHistory(function (prev) {
                  return prev.concat([msg]);
                });
                await ChessChatDB.saveMessage(selectedChar.id, msg);
              },
              function () {
                if (epochAtCall !== matchEpochRef.current) return;
                showBubble(pickFallbackBanter(adapter.id, pLabel, aLabel));
              }
            );
          } catch (_) {
            if (epochAtCall === matchEpochRef.current) {
              showBubble(pickFallbackBanter(adapter.id, pLabel, aLabel));
            }
          }
        })();
      },
      [selectedChar, adapter, showBubble]
    );

    // 9A. 弹棋专属 60fps 物理模拟循环
    var runTanqiPhysicsLoop = useCallback(
      function (launchedState, lastPlayerMove, epochAtCall, onSettledCallback) {
        if (!adapter || !adapter.isPhysics) return;
        if (tanqiRafRef.current) cancelAnimationFrame(tanqiRafRef.current);
        setIsAiThinking(true);
        var cur = launchedState;

        var tick = function () {
          if (epochAtCall !== matchEpochRef.current) return;
          var res = adapter.stepPhysics(cur);
          cur = res.state;
          setGameState(cur);

          var now = Date.now();
          if (res.knockedOut) {
            playChessSfx("capture", muted);
            tanqiLastSfxRef.current = now;
          } else if (res.collided && now - tanqiLastSfxRef.current > 70) {
            playChessSfx("piece", muted);
            tanqiLastSfxRef.current = now;
          }

          if (!res.settled) {
            tanqiRafRef.current = requestAnimationFrame(tick);
          } else {
            tanqiRafRef.current = null;
            if (typeof onSettledCallback === "function") {
              onSettledCallback(cur);
            }
          }
        };
        tanqiRafRef.current = requestAnimationFrame(tick);
      },
      [adapter, muted]
    );

    // 9. 调度本地 AI 落子（毫秒级算力 + 260ms 自然落子节奏）
    var scheduleAiTurn = useCallback(
      function (stateAfterPlayer, lastPlayerMove, epochAtCall) {
        if (!adapter || !stateAfterPlayer || stateAfterPlayer.status !== "playing" || stateAfterPlayer.turn !== 2) {
          setIsAiThinking(false);
          return;
        }
        setIsAiThinking(true);
        if (aiTimerRef.current) clearTimeout(aiTimerRef.current);

        // 弹棋物理 AI：先短暂展示瞄准线，再启动 60fps 物理弹射
        if (adapter.isPhysics) {
          aiTimerRef.current = setTimeout(function () {
            if (epochAtCall !== matchEpochRef.current) return;
            var shot = adapter.computeAiShot(stateAfterPlayer, difficulty);
            if (!shot) {
              setIsAiThinking(false);
              return;
            }
            var shooterStone = (stateAfterPlayer.meta.stones || []).find(function (s) {
              return s.id === shot.stoneId;
            });
            if (shooterStone) {
              setAimPreview({
                stoneId: shot.stoneId,
                x: shooterStone.x,
                y: shooterStone.y,
                vx: shot.vx,
                vy: shot.vy,
                isAi: true
              });
            }
            aiTimerRef.current = setTimeout(function () {
              if (epochAtCall !== matchEpochRef.current) return;
              setAimPreview(null);
              var launched = adapter.launchShot(stateAfterPlayer, shot);
              playChessSfx("piece", muted);
              runTanqiPhysicsLoop(launched, lastPlayerMove, epochAtCall, function (finalState) {
                setIsAiThinking(false);
                triggerNonBlockingBanter(finalState, lastPlayerMove, finalState.lastMove, epochAtCall);
              });
            }, 380);
          }, 260);
          return;
        }

        aiTimerRef.current = setTimeout(function () {
          if (epochAtCall !== matchEpochRef.current) return;

          // 六博棋：若名士尚未掷箸，先自动掷箸并短暂停顿展示竹箸结果
          if (adapter.requiresDice && !(stateAfterPlayer.meta && stateAfterPlayer.meta.dice)) {
            var rolledState = adapter.rollSticks(stateAfterPlayer);
            setGameState(rolledState);
            playChessSfx("piece", muted);
            var rolledLegal = adapter.getLegalMoves(rolledState, 2);
            if (!rolledLegal.length && typeof adapter.skipTurnAfterDeadRoll === "function") {
              aiTimerRef.current = setTimeout(function () {
                if (epochAtCall !== matchEpochRef.current) return;
                var skipped = adapter.skipTurnAfterDeadRoll(rolledState);
                setGameState(skipped);
                setIsAiThinking(false);
                showBubble("名士掷得【" + rolledState.meta.dice.name + "】却无路可通，换手由楼主掷箸。");
              }, 380);
              return;
            }
            aiTimerRef.current = setTimeout(function () {
              if (epochAtCall !== matchEpochRef.current) return;
              scheduleAiTurn(rolledState, lastPlayerMove, epochAtCall);
            }, 420);
            return;
          }

          var aiMove = adapter.computeAiMove(stateAfterPlayer, difficulty);
          if (!aiMove) {
            setIsAiThinking(false);
            return;
          }
          var nextState = adapter.applyMove(stateAfterPlayer, aiMove);
          setGameState(nextState);

          if (nextState.meta && nextState.meta.inCheck) {
            playChessSfx("check", muted);
          } else if (
            (nextState.lastMove && (nextState.lastMove.capturedLabel || nextState.lastMove.capturedCount > 0)) ||
            (nextState.meta && nextState.meta.importantEvent)
          ) {
            playChessSfx("capture", muted);
          } else {
            playChessSfx("piece", muted);
          }

          // 若黑白棋连下或六博卢采再掷，AI 继续行动
          if (nextState.status === "playing" && nextState.turn === 2) {
            if (nextState.meta && nextState.meta.skippedNotice) {
              showBubble(nextState.meta.skippedNotice);
            } else if (nextState.meta && nextState.meta.importantEvent) {
              showBubble("名士触发【" + nextState.meta.importantEvent + "】，连动再弈！");
            }
            scheduleAiTurn(nextState, lastPlayerMove, epochAtCall);
            return;
          }

          // 立即交还操作权，绝不等待 LLM！
          setIsAiThinking(false);
          if (nextState.meta && nextState.meta.skippedNotice) {
            showBubble(nextState.meta.skippedNotice);
          } else {
            triggerNonBlockingBanter(nextState, lastPlayerMove, nextState.lastMove, epochAtCall);
          }
        }, 260);
      },
      [adapter, difficulty, muted, showBubble, triggerNonBlockingBanter]
    );

    // 10. 切换棋种 / 重开一局
    var resetMatch = useCallback(
      function (targetGameId) {
        var gid = targetGameId || gameId;
        var nextAdapter = RulesEngine ? RulesEngine.getGame(gid) : null;
        if (!nextAdapter) return;
        if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
        if (tanqiRafRef.current) cancelAnimationFrame(tanqiRafRef.current);
        tanqiDragRef.current = null;
        setAimPreview(null);
        matchEpochRef.current += 1;
        setGameId(gid);
        try {
          localStorage.setItem(GAME_STORAGE_KEY, gid);
        } catch (_) {}
        setGameState(nextAdapter.createInitialState());
        setHistoryStack([]);
        setSelectedPos(null);
        setIsAiThinking(false);
        setEarnedCoins(0);
        setShowGameModal(false);
        showBubble("已摆好【" + nextAdapter.name + "】棋局，请楼主先行。");
      },
      [gameId, RulesEngine, showBubble]
    );

    // 11. 玩家点击画布交互（兼容交点落子与选子移动两类棋盘）
    var handleCanvasPointer = function (e) {
      if (!adapter || !gameState || gameState.status !== "playing" || gameState.turn !== 1 || isAiThinking) return;
      var canvas = canvasRef.current;
      if (!canvas) return;
      var rect = canvas.getBoundingClientRect();
      var clientX = e.clientX != null ? e.clientX : e.touches && e.touches[0] && e.touches[0].clientX;
      var clientY = e.clientY != null ? e.clientY : e.touches && e.touches[0] && e.touches[0].clientY;
      if (clientX == null || clientY == null) return;

      var x = clientX - rect.left;
      var y = clientY - rect.top;
      var layout = computeBoardLayout(adapter.id, rect.width, rect.height, adapter.cols, adapter.rows);

      var col, row;
      if (layout.mode === "intersection") {
        col = Math.round((x - layout.ox) / layout.step);
        row = Math.round((y - layout.oy) / layout.step);
      } else {
        col = Math.floor((x - layout.ox) / layout.step);
        row = Math.floor((y - layout.oy) / layout.step);
      }
      if (row < 0 || row >= adapter.rows || col < 0 || col >= adapter.cols) return;

      // 六博棋专属：先掷箸，再选子移动或入水牵鱼
      if (adapter.id === "liubo") {
        if (!(gameState.meta && gameState.meta.dice)) {
          handleRollSticks();
          return;
        }
        var clickedLiubo = gameState.board[row][col];
        if (selectedPos) {
          var matchedLiubo = legalMovesForTurn.find(function (m) {
            return !m.deploy && m.fromR === selectedPos.r && m.fromC === selectedPos.c && m.toR === row && m.toC === col;
          });
          if (matchedLiubo) {
            var prevL = gameState;
            var nextL = adapter.applyMove(gameState, matchedLiubo);
            if (nextL !== gameState) {
              setHistoryStack(function (prev) {
                return prev.concat([prevL]).slice(-40);
              });
              setSelectedPos(null);
              setGameState(nextL);
              playChessSfx(nextL.meta && nextL.meta.importantEvent ? "capture" : "piece", muted);
              if (nextL.status === "playing" && nextL.turn === 2) {
                scheduleAiTurn(nextL, nextL.lastMove, matchEpochRef.current);
              } else if (nextL.status === "playing" && nextL.turn === 1) {
                showBubble("卢采大喝采！请楼主再掷一箸！");
              }
            }
            return;
          }
          if (clickedLiubo && clickedLiubo.side === 1) {
            setSelectedPos({ r: row, c: col });
            playChessSfx("piece", muted);
            return;
          }
          setSelectedPos(null);
          return;
        }
        if (clickedLiubo && clickedLiubo.side === 1) {
          setSelectedPos({ r: row, c: col });
          playChessSfx("piece", muted);
        }
        return;
      }

      // 选子移动类棋盘：中国象棋、东汉斗兽棋、汉代格五
      if (adapter.id === "xiangqi" || adapter.id === "jungle" || adapter.id === "gewu") {
        var clickedPiece = gameState.board[row][col];
        var isOwnClicked =
          adapter.id === "gewu" ? clickedPiece === 1 : !!(clickedPiece && clickedPiece.side === 1);
        if (selectedPos) {
          // 若点击了合法落点，执行走子
          var matchedMove = legalMovesForTurn.find(function (m) {
            return m.fromR === selectedPos.r && m.fromC === selectedPos.c && m.toR === row && m.toC === col;
          });
          if (matchedMove) {
            var prevSnap = gameState;
            var nextState = adapter.applyMove(gameState, matchedMove);
            if (nextState !== gameState) {
              setHistoryStack(function (prev) {
                return prev.concat([prevSnap]).slice(-40);
              });
              setSelectedPos(null);
              setGameState(nextState);
              if (nextState.meta && nextState.meta.inCheck) playChessSfx("check", muted);
              else if (nextState.lastMove && (nextState.lastMove.capturedLabel || nextState.lastMove.capturedCount > 0))
                playChessSfx("capture", muted);
              else playChessSfx("piece", muted);

              if (nextState.status === "playing" && nextState.turn === 2) {
                scheduleAiTurn(nextState, nextState.lastMove, matchEpochRef.current);
              }
            }
            return;
          }
          // 若点到了自己另一颗棋子，切换选中
          if (isOwnClicked) {
            setSelectedPos({ r: row, c: col });
            playChessSfx("piece", muted);
            return;
          }
          setSelectedPos(null);
          return;
        }
        if (isOwnClicked) {
          setSelectedPos({ r: row, c: col });
          playChessSfx("piece", muted);
        }
        return;
      }

      // 直接落子类棋盘：五子棋、黑白翻转棋、九路围棋、井字棋
      if (adapter.isPhysics) return;
      var directMove = { r: row, c: col };
      var nextDirect = adapter.applyMove(gameState, directMove);
      if (nextDirect === gameState) return; // 非法落点（如围棋自杀/打劫、黑白棋无翻转）

      setHistoryStack(function (prev) {
        return prev.concat([gameState]).slice(-40);
      });
      setGameState(nextDirect);
      playChessSfx(nextDirect.meta && nextDirect.meta.importantEvent ? "capture" : "piece", muted);

      if (nextDirect.status === "playing" && nextDirect.turn === 2) {
        scheduleAiTurn(nextDirect, nextDirect.lastMove, matchEpochRef.current);
      } else if (nextDirect.status === "playing" && nextDirect.turn === 1 && nextDirect.meta && nextDirect.meta.skippedNotice) {
        showBubble(nextDirect.meta.skippedNotice);
      }
    };

    // 11B. 弹棋专属 Pointer Events 拖拽蓄力瞄准
    var toTanqiWorld = function (e) {
      var canvas = canvasRef.current;
      if (!canvas || !adapter) return null;
      var rect = canvas.getBoundingClientRect();
      var world = adapter.WORLD || 360;
      var scale = Math.min(rect.width, rect.height) / world;
      var tox = (rect.width - world * scale) / 2;
      var toy = (rect.height - world * scale) / 2;
      return {
        x: (e.clientX - rect.left - tox) / scale,
        y: (e.clientY - rect.top - toy) / scale
      };
    };

    var handleTanqiPointerDown = function (e) {
      if (!adapter || !adapter.isPhysics || !gameState || gameState.status !== "playing" || gameState.turn !== 1 || isAiThinking) {
        return;
      }
      var pt = toTanqiWorld(e);
      if (!pt) return;
      var stones = (gameState.meta && gameState.meta.stones) || [];
      var hit = null;
      var hitR = (adapter.PIECE_R || 16) * 1.65;
      for (var i = 0; i < stones.length; i++) {
        var s = stones[i];
        if (!s.alive || s.side !== 1) continue;
        if (Math.hypot(pt.x - s.x, pt.y - s.y) <= hitR) {
          hit = s;
          break;
        }
      }
      if (!hit) return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
      } catch (_) {}
      tanqiDragRef.current = { pointerId: e.pointerId, stone: hit };
      setAimPreview({ stoneId: hit.id, x: hit.x, y: hit.y, vx: 0, vy: 0, isAi: false });
    };

    var handleTanqiPointerMove = function (e) {
      if (!tanqiDragRef.current || !adapter || !adapter.isPhysics) return;
      e.preventDefault();
      var pt = toTanqiWorld(e);
      if (!pt) return;
      var st = tanqiDragRef.current.stone;
      var dx = st.x - pt.x;
      var dy = st.y - pt.y;
      var rawSpd = Math.hypot(dx, dy) * 0.16;
      var maxS = adapter.MAX_SPEED || 14.5;
      var scale = rawSpd > maxS ? maxS / rawSpd : 1;
      setAimPreview({
        stoneId: st.id,
        x: st.x,
        y: st.y,
        vx: dx * 0.16 * scale,
        vy: dy * 0.16 * scale,
        isAi: false
      });
    };

    var handleTanqiPointerUp = function (e) {
      if (!tanqiDragRef.current || !adapter || !adapter.isPhysics) return;
      var drag = tanqiDragRef.current;
      tanqiDragRef.current = null;
      var pt = toTanqiWorld(e);
      setAimPreview(null);
      if (!pt || !gameState || gameState.status !== "playing" || gameState.turn !== 1) return;

      var dx = drag.stone.x - pt.x;
      var dy = drag.stone.y - pt.y;
      if (Math.hypot(dx, dy) < 10) return; // 拖拽距离过短视为取消防误触

      var vx = dx * 0.16;
      var vy = dy * 0.16;
      var prevSnap = gameState;
      var launched = adapter.launchShot(gameState, { stoneId: drag.stone.id, vx: vx, vy: vy });
      if (launched === gameState) return;

      setHistoryStack(function (prev) {
        return prev.concat([prevSnap]).slice(-24);
      });
      playChessSfx("piece", muted);
      var epochNow = matchEpochRef.current;
      runTanqiPhysicsLoop(launched, null, epochNow, function (afterPlayerState) {
        if (afterPlayerState.status === "playing" && afterPlayerState.turn === 2) {
          scheduleAiTurn(afterPlayerState, afterPlayerState.lastMove, epochNow);
        } else {
          setIsAiThinking(false);
        }
      });
    };

    // 12. 围棋虚着（Pass）
    var handlePass = function () {
      if (!adapter || !adapter.supportsPass || !gameState || gameState.status !== "playing" || gameState.turn !== 1 || isAiThinking) {
        return;
      }
      var nextState = adapter.applyMove(gameState, { pass: true });
      setHistoryStack(function (prev) {
        return prev.concat([gameState]).slice(-40);
      });
      setGameState(nextState);
      playChessSfx("piece", muted);
      if (nextState.status === "playing" && nextState.turn === 2) {
        showBubble("楼主选择虚着（Pass），待名士决断是否终局点目。");
        scheduleAiTurn(nextState, nextState.lastMove, matchEpochRef.current);
      }
    };

    // 12B. 六博棋：掷箸 & 派散入局
    var handleRollSticks = function () {
      if (!adapter || !adapter.requiresDice || !gameState || gameState.status !== "playing" || gameState.turn !== 1 || isAiThinking) {
        return;
      }
      if (gameState.meta && gameState.meta.dice) return;
      var rolled = adapter.rollSticks(gameState);
      setGameState(rolled);
      setSelectedPos(null);
      playChessSfx("piece", muted);

      var legalAfterRoll = adapter.getLegalMoves(rolled, 1);
      if (!legalAfterRoll.length && typeof adapter.skipTurnAfterDeadRoll === "function") {
        var skipped = adapter.skipTurnAfterDeadRoll(rolled);
        setGameState(skipped);
        showBubble("掷得【" + rolled.meta.dice.name + "】但无路可通，换手由名士掷箸。");
        scheduleAiTurn(skipped, null, matchEpochRef.current);
      }
    };

    var handleDeployLiuboPawn = function () {
      if (!adapter || adapter.id !== "liubo" || !gameState || gameState.status !== "playing" || gameState.turn !== 1 || isAiThinking) {
        return;
      }
      var deployMove = legalMovesForTurn.find(function (m) {
        return !!m.deploy;
      });
      if (!deployMove) return;
      var prevSnap = gameState;
      var nextState = adapter.applyMove(gameState, deployMove);
      if (nextState !== gameState) {
        setHistoryStack(function (prev) {
          return prev.concat([prevSnap]).slice(-40);
        });
        setSelectedPos(null);
        setGameState(nextState);
        playChessSfx("piece", muted);
        if (nextState.status === "playing" && nextState.turn === 2) {
          scheduleAiTurn(nextState, nextState.lastMove, matchEpochRef.current);
        } else if (nextState.status === "playing" && nextState.turn === 1) {
          showBubble("卢采大喝采！请楼主再掷一箸！");
        }
      }
    };

    // 13. 悔棋
    var handleUndo = function () {
      if (!historyStack.length || isAiThinking || !gameState || gameState.status !== "playing") return;
      var prevState = historyStack[historyStack.length - 1];
      setHistoryStack(function (prev) {
        return prev.slice(0, -1);
      });
      setGameState(prevState);
      setSelectedPos(null);
      showBubble("（轻按折扇）落子无悔……既为楼主所求，便让你退回一手又何妨？");
    };

    // 14. 局内心理战对话抽屉发送消息
    var handleSendChat = async function () {
      var text = chatInput.trim();
      if (!text || !selectedChar || isAiReplyingChat || !adapter || !gameState) return;
      setChatInput("");
      var userMsg = {
        id: Date.now() + Math.random(),
        role: "user",
        gameId: adapter.shortName,
        content: text,
        timestamp: Date.now()
      };
      var nextMsgs = chatHistory.concat([userMsg]);
      setChatHistory(nextMsgs);
      await ChessChatDB.saveMessage(selectedChar.id, userMsg);
      setIsAiReplyingChat(true);

      try {
        var worldContext = root.getWorldBookContext ? await root.getWorldBookContext() : "";
        var profile = selectedChar.profile || {};
        var summary = adapter.summarizeBoardForLLM(gameState, gameState.lastMove, gameState.lastMove);
        var sysPrompt =
          "你正在扮演【" +
          selectedChar.name +
          "】与楼主对坐切磋" +
          adapter.shortName +
          "。\n" +
          (worldContext ? worldContext + "\n" : "") +
          "性格：" +
          (profile.personality || "机敏") +
          "，口吻：" +
          (profile.style || "古风自然") +
          "。\n" +
          summary +
          "\n请紧扣当前棋局回复楼主，25~65字。";

        if (typeof root.sendToLLM === "function") {
          root.sendToLLM(
            [{ role: "system", content: sysPrompt }].concat(
              nextMsgs.slice(-6).map(function (m) {
                return { role: m.role, content: m.content };
              })
            ),
            null,
            async function (reply) {
              var clean = (reply || "").trim();
              if (clean) {
                var aiMsg = {
                  id: Date.now() + Math.random(),
                  role: "assistant",
                  gameId: adapter.shortName,
                  content: clean,
                  timestamp: Date.now()
                };
                setChatHistory(function (prev) {
                  return prev.concat([aiMsg]);
                });
                await ChessChatDB.saveMessage(selectedChar.id, aiMsg);
                showBubble(clean);
              }
              setIsAiReplyingChat(false);
            },
            function () {
              setIsAiReplyingChat(false);
            }
          );
        } else {
          setIsAiReplyingChat(false);
        }
      } catch (_) {
        setIsAiReplyingChat(false);
      }
    };

    var cycleDifficulty = function () {
      var next = difficulty === "easy" ? "normal" : difficulty === "normal" ? "hard" : "easy";
      setDifficulty(next);
      try {
        localStorage.setItem(DIFF_STORAGE_KEY, next);
      } catch (_) {}
    };

    var diffLabel = difficulty === "easy" ? "初窥" : difficulty === "hard" ? "国手" : "棋逢";

    // 计算画布纵横比（象棋 9:10，斗兽棋 7:9，其余 1:1）
    var boardAspect =
      adapter && adapter.id === "xiangqi" ? "9 / 10" : adapter && adapter.id === "jungle" ? "7 / 9" : "1 / 1";

    // 状态条文案
    var scoreBarText = useMemo(function () {
      if (!adapter || !gameState) return "";
      if (adapter.id === "reversi") {
        return "黑 " + gameState.scores.p1 + " : " + gameState.scores.p2 + " 白";
      }
      if (adapter.id === "go9") {
        if (gameState.status !== "playing") {
          return "黑 " + gameState.scores.p1 + " : " + gameState.scores.p2 + " 白";
        }
        return "提子 黑" + gameState.scores.p1 + " : 白" + gameState.scores.p2;
      }
      if (adapter.id === "xiangqi") {
        return "残子 红" + gameState.scores.p1 + " : 黑" + gameState.scores.p2;
      }
      if (adapter.id === "jungle") {
        return "奇兽 己" + gameState.scores.p1 + " : 敌" + gameState.scores.p2;
      }
      if (adapter.id === "liubo") {
        return "博筹 己" + gameState.scores.p1 + " : 敌" + gameState.scores.p2 + " · 鱼" + ((gameState.meta && gameState.meta.pondFish) || 0);
      }
      if (adapter.id === "gewu") {
        return "残子 己" + gameState.scores.p1 + " : 敌" + gameState.scores.p2;
      }
      if (adapter.id === "tanqi") {
        return "在盘 己" + gameState.scores.p1 + " : 敌" + gameState.scores.p2;
      }
      return "第 " + gameState.moveCount + " 手";
    }, [adapter, gameState]);

    var renderCharAvatar = function (c, size) {
      var sz = size || 24;
      var avatarVal = (c && c.avatar) || (c && xiuyiAvatarMap[c.name]) || "";
      if (typeof root.WaterMirrorAvatar === "function") {
        return React.createElement(root.WaterMirrorAvatar, {
          avatar: avatarVal,
          avatarId: c && (c.avatarId || c.id),
          name: (c && c.name) || "名士",
          size: sz
        });
      }
      if (typeof root.UniversalAvatarLoader === "function") {
        return React.createElement(root.UniversalAvatarLoader, {
          avatar: avatarVal,
          avatarId: c && (c.avatarId || c.id),
          name: (c && c.name) || "名士",
          fallbackColor: c && c.avatarColor,
          style: { width: sz, height: sz, borderRadius: "50%", objectFit: "cover" }
        });
      }
      return React.createElement(
        "div",
        {
          style: {
            width: sz,
            height: sz,
            borderRadius: "50%",
            background: "#D8C6B0",
            color: "#5C4738",
            fontSize: Math.round(sz * 0.48),
            fontWeight: "bold",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }
        },
        ((c && c.name) || "弈").slice(0, 1)
      );
    };

    if (!adapter || !gameState) {
      return React.createElement("div", { style: { padding: 24, color: "#5C4738" } }, "弈林棋馆引擎未就绪");
    }

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "5px 10px",
      borderRadius: 999,
      background: "rgba(255, 252, 246, 0.94)",
      border: "1px solid #D8C2A4",
      color: "#5C4738",
      fontSize: "0.76rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    var darkPillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "5px 10px",
      borderRadius: 999,
      background: "rgba(46, 51, 45, 0.82)",
      border: "1px solid rgba(255,255,255,0.18)",
      color: "#FAF6EE",
      fontSize: "0.76rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 260,
          background: "linear-gradient(180deg, #FBF8F2 0%, #F2EAE0 100%)",
          display: "flex",
          flexDirection: "column",
          fontFamily: '"GuanKiapTsingKhai", "Plus Jakarta Sans", sans-serif',
          userSelect: "none",
          overflow: "hidden"
        }
      },

      // ==================== 1. 单列流式防遮挡顶栏 HUD ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 12px",
            paddingTop: "max(14px, env(safe-area-inset-top))",
            background: "rgba(255, 252, 246, 0.9)",
            backdropFilter: "blur(10px)",
            borderBottom: "1px solid rgba(186, 162, 134, 0.25)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flexShrink: 0,
            zIndex: 20
          }
        },
        // Row 1: 返回 + 棋种切换 | 名士名牌 + 心理战小窗
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 } },
            React.createElement(
              "button",
              {
                onClick: onBack,
                style: Object.assign({}, darkPillStyle, { padding: "5px 9px" })
              },
              React.createElement(SvgIcon, { name: "back", size: 14, color: "#FAF6EE" }),
              React.createElement("span", null, "返回")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowGameModal(true);
                },
                style: Object.assign({}, pillStyle, {
                  background: "linear-gradient(135deg, #F6E9D7 0%, #ECD8BE 100%)",
                  borderColor: "#CFAF88",
                  color: "#6B4323"
                })
              },
              React.createElement(SvgIcon, { name: adapter.id, size: 14, color: "#8A5328" }),
              React.createElement("span", null, adapter.name),
              React.createElement(SvgIcon, { name: "chevronDown", size: 12, color: "#8A5328" })
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6, flexShrink: 0 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharModal(true);
                },
                style: Object.assign({}, pillStyle, { padding: "3px 8px 3px 4px" })
              },
              renderCharAvatar(selectedChar, 22),
              React.createElement(
                "span",
                { style: { maxWidth: 64, overflow: "hidden", textOverflow: "ellipsis" } },
                (selectedChar && selectedChar.name) || "名士"
              )
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowChatModal(true);
                },
                title: "对弈心理战小窗",
                style: Object.assign({}, pillStyle, { padding: "5px 8px" })
              },
              React.createElement(SvgIcon, { name: "chat", size: 14, color: "#6E4B32" }),
              React.createElement("span", null, "小窗")
            )
          )
        ),

        // Row 2: 回合与局势 | 难度与音效
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 } },
            React.createElement(
              "span",
              {
                style: {
                  fontSize: "0.73rem",
                  fontWeight: 700,
                  padding: "3px 9px",
                  borderRadius: 999,
                  whiteSpace: "nowrap",
                  background:
                    gameState.meta && gameState.meta.inCheck
                      ? "rgba(196, 70, 50, 0.92)"
                      : gameState.turn === 1
                        ? "#4F5D50"
                        : "rgba(196, 99, 62, 0.9)",
                  color: "#FFF"
                }
              },
              gameState.status !== "playing"
                ? gameState.status === "player_win"
                  ? "楼主胜"
                  : gameState.status === "ai_win"
                    ? "名士胜"
                    : "和局"
                : gameState.meta && gameState.meta.inCheck
                  ? "将军警告"
                  : isAiThinking
                    ? "名士落子中"
                    : "楼主回合"
            ),
            React.createElement(
              "span",
              { style: { fontSize: "0.75rem", color: "#6E5A49", fontWeight: 600, whiteSpace: "nowrap" } },
              scoreBarText
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6, flexShrink: 0 } },
            React.createElement(
              "button",
              {
                onClick: togglePureMode,
                title: pureMode ? "当前：纯净对弈（无名士说话），点击恢复心理战" : "开启纯净对弈（关闭AI说话与大模型请求）",
                style: Object.assign({}, pureMode ? darkPillStyle : pillStyle, {
                  padding: "3px 9px",
                  fontSize: "0.72rem",
                  background: pureMode ? "#4F5D50" : "rgba(255, 252, 246, 0.94)"
                })
              },
              React.createElement("span", null, pureMode ? "纯净·开" : "纯净")
            ),
            React.createElement(
              "button",
              {
                onClick: cycleDifficulty,
                style: Object.assign({}, pillStyle, { padding: "3px 9px", fontSize: "0.72rem" })
              },
              React.createElement("span", null, "难度 · " + diffLabel)
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setMuted(function (m) {
                    return !m;
                  });
                },
                style: Object.assign({}, pillStyle, { padding: "4px 7px" })
              },
              React.createElement(SvgIcon, { name: muted ? "soundOff" : "soundOn", size: 14, color: "#6E4B32" })
            )
          )
        )
      ),

      // ==================== 2. 顶部非阻塞名士心理战气泡 ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "6px 12px 2px",
            minHeight: 46,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }
        },
        !pureMode && topBubble
          ? React.createElement(
              "div",
              {
                onClick: function () {
                  setTopBubble(null);
                },
                style: {
                  width: "100%",
                  maxWidth: 440,
                  background: "rgba(255, 253, 248, 0.95)",
                  border: "1px solid rgba(196, 152, 110, 0.45)",
                  borderRadius: 12,
                  padding: "7px 12px",
                  boxShadow: "0 3px 10px rgba(100, 78, 56, 0.08)",
                  fontSize: "0.79rem",
                  lineHeight: 1.42,
                  color: "#4B3A2C",
                  cursor: "pointer"
                }
              },
              React.createElement(
                "span",
                { style: { fontWeight: 700, color: "#9C522E", marginRight: 6 } },
                ((selectedChar && selectedChar.name) || "名士") + "："
              ),
              React.createElement("span", null, topBubble)
            )
          : React.createElement(
              "div",
              { style: { fontSize: "0.73rem", color: "#9B8978", letterSpacing: 0.4 } },
              pureMode ? "纯净对弈中 · 静心手谈" : adapter.subtitle
            )
      ),

      // ==================== 2B. 六博专属：六根竹箸掷采展示条 ====================
      adapter.id === "liubo" &&
        React.createElement(
          "div",
          {
            style: {
              padding: "3px 12px 2px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              flexShrink: 0
            }
          },
          (function () {
            var activeDice = (gameState.meta && (gameState.meta.dice || gameState.meta.lastDice)) || null;
            var sticks = activeDice ? activeDice.sticks : [1, 0, 1, 0, 1, 0];
            var reserveCount = ((gameState.meta && gameState.meta.pieces) || []).filter(function (p) {
              return p.side === 1 && p.zone === "reserve";
            }).length;
            return React.createElement(
              "div",
              {
                style: {
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "4px 12px",
                  borderRadius: 999,
                  background: "rgba(255, 250, 240, 0.92)",
                  border: "1px solid #D8BE9B",
                  fontSize: "0.73rem",
                  color: "#5C432D"
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 3 } },
                sticks.map(function (st, idx) {
                  return React.createElement("span", {
                    key: idx,
                    style: {
                      width: 6,
                      height: 16,
                      borderRadius: 3,
                      background: st ? "#FAF3E4" : "#4E3E32",
                      border: "1px solid #8A6E52",
                      display: "inline-block"
                    }
                  });
                })
              ),
              React.createElement(
                "span",
                { style: { fontWeight: 700, color: "#9C4B26" } },
                gameState.meta && gameState.meta.dice
                  ? gameState.meta.dice.name + " · 行" + gameState.meta.dice.steps + "步"
                  : gameState.turn === 1
                    ? "请点击「掷箸」开行"
                    : "名士掷箸中"
              ),
              React.createElement("span", { style: { color: "#8C7762" } }, "营散:" + reserveCount)
            );
          })()
        ),

      // ==================== 3. 中央高 DPI 棋盘舞台 ====================
      React.createElement(
        "div",
        {
          style: {
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 10px",
            position: "relative"
          }
        },
        React.createElement(
          "div",
          {
            style: {
              position: "relative",
              width: "min(94vw, 420px)",
              maxHeight: "100%",
              aspectRatio: boardAspect,
              borderRadius: 14,
              overflow: "hidden",
              boxShadow: "0 10px 28px rgba(84, 64, 44, 0.14), inset 0 0 0 1px rgba(176, 150, 122, 0.45)",
              background: "#F7EFE3"
            }
          },
          React.createElement("canvas", {
            ref: canvasRef,
            onClick: adapter.isPhysics ? undefined : handleCanvasPointer,
            onPointerDown: adapter.isPhysics ? handleTanqiPointerDown : undefined,
            onPointerMove: adapter.isPhysics ? handleTanqiPointerMove : undefined,
            onPointerUp: adapter.isPhysics ? handleTanqiPointerUp : undefined,
            onPointerCancel: adapter.isPhysics
              ? function () {
                  tanqiDragRef.current = null;
                  setAimPreview(null);
                }
              : undefined,
            style: {
              width: "100%",
              height: "100%",
              display: "block",
              touchAction: adapter.isPhysics ? "none" : "manipulation",
              cursor: gameState.status === "playing" && gameState.turn === 1 ? "pointer" : "default"
            }
          }),

          // 终局浮层结算卡
          gameState.status !== "playing" &&
            React.createElement(
              "div",
              {
                style: {
                  position: "absolute",
                  inset: 0,
                  background: "rgba(38, 30, 24, 0.48)",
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
                    maxWidth: 300,
                    background: "#FFFBF4",
                    borderRadius: 16,
                    padding: "18px 16px",
                    border: "1.5px solid #D6BC9C",
                    boxShadow: "0 14px 32px rgba(0,0,0,0.22)",
                    textAlign: "center"
                  }
                },
                React.createElement(
                  "div",
                  { style: { fontSize: "1.12rem", fontWeight: 700, color: "#4E3626", marginBottom: 6 } },
                  gameState.status === "player_win"
                    ? "执子大捷 · 技压群雄"
                    : gameState.status === "ai_win"
                      ? "名士运筹 · 棋差一着"
                      : "局势和融 · 棋逢对手"
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.78rem", color: "#7B6654", marginBottom: 10 } },
                  adapter.name + " · 共 " + gameState.moveCount + " 手 · " + scoreBarText
                ),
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
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      marginBottom: 14
                    }
                  },
                  React.createElement(SvgIcon, { name: "coin", size: 14, color: "#A84A24" }),
                  React.createElement("span", null, "金库入账 +" + earnedCoins + " 铢")
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: 8, justifyContent: "center" } },
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        resetMatch(gameId);
                      },
                      style: Object.assign({}, darkPillStyle, {
                        background: "#4F5D50",
                        padding: "7px 16px",
                        fontSize: "0.82rem"
                      })
                    },
                    "再来一局"
                  ),
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        setShowGameModal(true);
                      },
                      style: Object.assign({}, pillStyle, { padding: "7px 14px", fontSize: "0.82rem" })
                    },
                    "换种棋玩"
                  )
                )
              )
            )
        )
      ),

      // ==================== 4. 底部紧凑工具栏 ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 12px",
            paddingBottom: "max(12px, env(safe-area-inset-bottom))",
            background: "rgba(255, 252, 246, 0.9)",
            borderTop: "1px solid rgba(186, 162, 134, 0.25)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexShrink: 0
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          React.createElement(
            "button",
            {
              onClick: handleUndo,
              disabled: !historyStack.length || isAiThinking || gameState.status !== "playing",
              style: Object.assign({}, pillStyle, {
                opacity: !historyStack.length || isAiThinking || gameState.status !== "playing" ? 0.45 : 1
              })
            },
            React.createElement(SvgIcon, { name: "undo", size: 14, color: "#5C4738" }),
            React.createElement("span", null, "悔棋")
          ),
          adapter.supportsPass &&
            React.createElement(
              "button",
              {
                onClick: handlePass,
                disabled: isAiThinking || gameState.status !== "playing",
                style: Object.assign({}, pillStyle, {
                  borderColor: "#89A599",
                  color: "#385B4E",
                  opacity: isAiThinking || gameState.status !== "playing" ? 0.45 : 1
                })
              },
              React.createElement(SvgIcon, { name: "pass", size: 14, color: "#385B4E" }),
              React.createElement("span", null, "虚着")
            ),
          adapter.requiresDice &&
            !(gameState.meta && gameState.meta.dice) &&
            React.createElement(
              "button",
              {
                onClick: handleRollSticks,
                disabled: isAiThinking || gameState.status !== "playing" || gameState.turn !== 1,
                style: Object.assign({}, darkPillStyle, {
                  background: "rgba(196, 99, 62, 0.94)",
                  opacity: isAiThinking || gameState.status !== "playing" || gameState.turn !== 1 ? 0.45 : 1
                })
              },
              React.createElement(SvgIcon, { name: "dice", size: 14, color: "#FFF" }),
              React.createElement("span", null, "掷箸")
            ),
          adapter.requiresDice &&
            gameState.meta &&
            gameState.meta.dice &&
            legalMovesForTurn.some(function (m) {
              return !!m.deploy;
            }) &&
            React.createElement(
              "button",
              {
                onClick: handleDeployLiuboPawn,
                disabled: isAiThinking || gameState.status !== "playing" || gameState.turn !== 1,
                style: Object.assign({}, pillStyle, {
                  borderColor: "#C6884E",
                  color: "#8E4A20",
                  background: "#FDF2E4"
                })
              },
              React.createElement("span", null, "派散入局")
            ),
          React.createElement(
            "button",
            {
              onClick: function () {
                setShowRulesModal(true);
              },
              style: pillStyle
            },
            React.createElement(SvgIcon, { name: "book", size: 14, color: "#5C4738" }),
            React.createElement("span", null, "规则")
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          React.createElement(
            "button",
            {
              onClick: function () {
                setShowGameModal(true);
              },
              style: pillStyle
            },
            React.createElement(SvgIcon, { name: "grid", size: 14, color: "#6B4323" }),
            React.createElement("span", null, "弈林")
          ),
          React.createElement(
            "button",
            {
              onClick: function () {
                resetMatch(gameId);
              },
              style: Object.assign({}, darkPillStyle, { background: "#5B4A3D" })
            },
            React.createElement(SvgIcon, { name: "refresh", size: 14, color: "#FAF6EE" }),
            React.createElement("span", null, "重开")
          )
        )
      ),

      // ==================== 5. 弈林棋馆切换弹窗 ====================
      showGameModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowGameModal(false);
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
                maxHeight: "80vh",
                background: "#FCF8F1",
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                padding: "16px 14px 20px",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                overflowY: "auto"
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
              React.createElement(
                "div",
                { style: { fontSize: "1rem", fontWeight: 700, color: "#4A3628" } },
                "东汉弈林 · 十大棋道"
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowGameModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "4px 6px" })
                },
                React.createElement(SvgIcon, { name: "close", size: 15, color: "#5C4738" })
              )
            ),
            gamesList.map(function (g) {
              var active = g.id === gameId;
              var st = stats[g.id] || { win: 0, lose: 0, draw: 0 };
              return React.createElement(
                "div",
                {
                  key: g.id,
                  onClick: function () {
                    resetMatch(g.id);
                  },
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "11px 12px",
                    borderRadius: 14,
                    background: active ? "linear-gradient(135deg, #F6E9D7 0%, #EFE0CB 100%)" : "#FFF",
                    border: active ? "1.5px solid #C69B6D" : "1px solid #E5D9C8",
                    cursor: "pointer"
                  }
                },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 } },
                  React.createElement(
                    "div",
                    {
                      style: {
                        width: 40,
                        height: 40,
                        borderRadius: 11,
                        background: active ? "#8A5328" : "#F3E8D8",
                        color: active ? "#FFF" : "#7A4B2A",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }
                    },
                    React.createElement(SvgIcon, { name: g.id, size: 20, color: active ? "#FFF" : "#7A4B2A" })
                  ),
                  React.createElement(
                    "div",
                    { style: { minWidth: 0 } },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 6 } },
                      React.createElement("span", { style: { fontWeight: 700, fontSize: "0.92rem", color: "#433124" } }, g.name),
                      React.createElement(
                        "span",
                        {
                          style: {
                            fontSize: "0.66rem",
                            padding: "1px 6px",
                            borderRadius: 999,
                            background: "rgba(138, 83, 40, 0.12)",
                            color: "#8A5328"
                          }
                        },
                        g.shortName
                      )
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.73rem", color: "#806D5D", marginTop: 2 } },
                      g.subtitle
                    )
                  )
                ),
                React.createElement(
                  "div",
                  { style: { textAlign: "right", flexShrink: 0 } },
                  React.createElement(
                    "div",
                    { style: { fontSize: "0.7rem", color: "#8A7664" } },
                    st.win + "胜 " + st.lose + "负"
                  ),
                  active &&
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.68rem", color: "#B0572A", fontWeight: 700, marginTop: 2 } },
                      "当前对弈"
                    )
                )
              );
            }),
            root.FeilongChessEngine &&
              typeof root.FeilongChessEngine.FeilongChessPage === "function" &&
              React.createElement(
                "div",
                {
                  onClick: function () {
                    setShowGameModal(false);
                    setShowFeilong(true);
                  },
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "11px 12px",
                    borderRadius: 14,
                    background: "linear-gradient(135deg, #FDF4E3 0%, #F4E4C8 100%)",
                    border: "1.5px solid #CFA15C",
                    cursor: "pointer"
                  }
                },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 } },
                  React.createElement(
                    "div",
                    {
                      style: {
                        width: 40,
                        height: 40,
                        borderRadius: 11,
                        background: "#A85426",
                        color: "#FFF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }
                    },
                    React.createElement(SvgIcon, { name: "dice", size: 20, color: "#FFF" })
                  ),
                  React.createElement(
                    "div",
                    { style: { minWidth: 0 } },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 6 } },
                      React.createElement("span", { style: { fontWeight: 700, fontSize: "0.92rem", color: "#433124" } }, "飞龙棋"),
                      React.createElement(
                        "span",
                        {
                          style: {
                            fontSize: "0.66rem",
                            padding: "1px 6px",
                            borderRadius: 999,
                            background: "rgba(168, 84, 38, 0.14)",
                            color: "#9A471E"
                          }
                        },
                        "3人秘境"
                      )
                    ),
                    React.createElement(
                      "div",
                      { style: { fontSize: "0.73rem", color: "#806D5D", marginTop: 2 } },
                      "30格螺旋秘境 · 陷阱生死与萨满秘宝"
                    )
                  )
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.7rem", color: "#9A471E", fontWeight: 700, flexShrink: 0 } },
                  "进入秘境"
                )
              )
          )
        ),

      // ==================== 5B. 《飞龙棋》独立全屏挂载 ====================
      showFeilong &&
        root.FeilongChessEngine &&
        typeof root.FeilongChessEngine.FeilongChessPage === "function" &&
        React.createElement(root.FeilongChessEngine.FeilongChessPage, {
          onBack: function () {
            setShowFeilong(false);
          }
        }),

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
                borderRadius: 18,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
              React.createElement("span", { style: { fontWeight: 700, color: "#4A3628" } }, "邀约对弈名士"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowCharModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "4px 6px" })
                },
                React.createElement(SvgIcon, { name: "close", size: 14, color: "#5C4738" })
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
                      showBubble("已邀【" + c.name + "】入席对弈" + adapter.shortName + "。");
                    },
                    style: {
                      padding: "8px 6px",
                      borderRadius: 12,
                      background: isSel ? "#F3E4D0" : "#FFF",
                      border: isSel ? "1.5px solid #C6925C" : "1px solid #E5D9C8",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 5,
                      cursor: "pointer"
                    }
                  },
                  renderCharAvatar(c, 42),
                  React.createElement(
                    "span",
                    {
                      style: {
                        fontSize: "0.74rem",
                        color: "#4A3628",
                        fontWeight: isSel ? 700 : 500,
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }
                    },
                    c.name
                  )
                );
              })
            )
          )
        ),

      // ==================== 7. 规则速查弹窗 ====================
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
                maxWidth: 340,
                background: "#FCF8F1",
                borderRadius: 16,
                padding: 16,
                border: "1px solid #D9C3A8"
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
              React.createElement("span", { style: { fontWeight: 700, color: "#4A3628" } }, adapter.name + " · 规则速览"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowRulesModal(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "4px 6px" })
                },
                React.createElement(SvgIcon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8, fontSize: "0.8rem", color: "#5A4738", lineHeight: 1.55 } },
              (adapter.rulesSummary || []).map(function (line, idx) {
                return React.createElement("div", { key: idx }, (idx + 1) + ". " + line);
              })
            )
          )
        ),

      // ==================== 8. 对弈心理战对话抽屉 ====================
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
                height: "68vh",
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
              {
                style: {
                  padding: "12px 14px",
                  borderBottom: "1px solid #E5D9C8",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between"
                }
              },
              React.createElement(
                "span",
                { style: { fontWeight: 700, color: "#4A3628", fontSize: "0.9rem" } },
                "案前手谈 · " + ((selectedChar && selectedChar.name) || "名士")
              ),
              React.createElement(
                "div",
                { style: { display: "flex", gap: 6 } },
                React.createElement(
                  "button",
                  {
                    onClick: async function () {
                      if (selectedChar && selectedChar.id) {
                        await ChessChatDB.clearMessages(selectedChar.id);
                        setChatHistory([]);
                      }
                    },
                    style: Object.assign({}, pillStyle, { fontSize: "0.7rem", padding: "3px 8px" })
                  },
                  "清空"
                ),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      setShowChatModal(false);
                    },
                    style: Object.assign({}, pillStyle, { padding: "4px 6px" })
                  },
                  React.createElement(SvgIcon, { name: "close", size: 14, color: "#5C4738" })
                )
              )
            ),
            React.createElement(
              "div",
              {
                style: {
                  flex: 1,
                  overflowY: "auto",
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8
                }
              },
              chatHistory.length === 0
                ? React.createElement(
                    "div",
                    { style: { textAlign: "center", color: "#9C8B7A", fontSize: "0.78rem", marginTop: 32 } },
                    "暂无手谈记录，落子或发话即可与名士展开心理交锋。"
                  )
                : chatHistory.map(function (m) {
                    var isUser = m.role === "user";
                    return React.createElement(
                      "div",
                      {
                        key: m.id || m.timestamp,
                        style: {
                          alignSelf: isUser ? "flex-end" : "flex-start",
                          maxWidth: "82%",
                          padding: "8px 11px",
                          borderRadius: 12,
                          background: isUser ? "#5B4A3D" : "#FFF",
                          color: isUser ? "#FFF" : "#4A3628",
                          border: isUser ? "none" : "1px solid #E5D9C8",
                          fontSize: "0.8rem",
                          lineHeight: 1.48
                        }
                      },
                      m.gameId &&
                        React.createElement(
                          "div",
                          { style: { fontSize: "0.66rem", opacity: 0.72, marginBottom: 2 } },
                          "[" + m.gameId + "]"
                        ),
                      m.content
                    );
                  })
            ),
            React.createElement(
              "div",
              {
                style: {
                  padding: "8px 10px",
                  paddingBottom: "max(10px, env(safe-area-inset-bottom))",
                  borderTop: "1px solid #E5D9C8",
                  display: "flex",
                  gap: 8,
                  background: "#FFFBF4"
                }
              },
              React.createElement("input", {
                value: chatInput,
                onChange: function (e) {
                  setChatInput(e.target.value);
                },
                onKeyDown: function (e) {
                  if (e.key === "Enter") handleSendChat();
                },
                placeholder: "说一句心理战挑衅或试探...",
                style: {
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: 999,
                  border: "1px solid #D8C2A4",
                  background: "#FFF",
                  fontSize: "0.82rem",
                  outline: "none",
                  color: "#4A3628"
                }
              }),
              React.createElement(
                "button",
                {
                  onClick: handleSendChat,
                  disabled: isAiReplyingChat || !chatInput.trim(),
                  style: Object.assign({}, darkPillStyle, {
                    background: "#8A5328",
                    padding: "7px 14px",
                    opacity: isAiReplyingChat || !chatInput.trim() ? 0.5 : 1
                  })
                },
                React.createElement(SvgIcon, { name: "send", size: 14, color: "#FFF" }),
                React.createElement("span", null, isAiReplyingChat ? "..." : "发送")
              )
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    ChessArenaPage: ChessArenaPage,
    ChessChatDB: ChessChatDB
  };
});

