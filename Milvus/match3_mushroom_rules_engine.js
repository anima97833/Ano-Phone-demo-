/**
 * Milvus/match3_mushroom_rules_engine.js
 * 「广陵消消 · 躬耕菌林」纯规则、12 关章节数值、双特效组合技与障碍物引擎
 *
 * 架构特性：
 * - 0 DOM / 0 React 依赖，可直接在 Node.js 运行全套关卡、资产与连消单元测试
 * - 0 Emoji，全纯数据与结构化结果返回
 * - 严选「躬耕南阳-蘑菇不加底」24 款高对比色相高清无底 PNG + 幼菌.png（虹光王）
 * - 支持 4 章节 12 关（步数策略 + 限时冲刺）、青苔/藤网/木箱 3 类障碍、4 种特效 + 全套双特效组合技、死局自动检测与 3 大农耕道具
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Match3MushroomRulesEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var GRID_SIZE = 8;
  var ASSET_DIR = "./躬耕南阳-蘑菇不加底";
  var RAINBOW_FILE = "幼菌.png";

  function buildSrc(file) {
    return encodeURI(ASSET_DIR + "/" + file);
  }

  var SPECIAL = {
    NONE: 0,
    LINE_H: 1,
    LINE_V: 2,
    BOMB: 3,
    RAINBOW: 4
  };

  // 6 大高辨识度色相槽位底托（防眼花铁律）
  var SLOT_PALETTE = [
    { bg: "#FBE5DF", border: "#E39B8C", accent: "#C6523E", label: "朱砂菌" },
    { bg: "#E0EFE7", border: "#8ABFA5", accent: "#3B8261", label: "黛青菌" },
    { bg: "#FBF1D9", border: "#E2BE74", accent: "#B87F1E", label: "暖金菌" },
    { bg: "#EDE4F6", border: "#B69AD6", accent: "#6F4C9B", label: "绛紫菌" },
    { bg: "#E1EEF8", border: "#8BB9DF", accent: "#3B72A3", label: "晴蓝菌" },
    { bg: "#FBE6EE", border: "#E09EB8", accent: "#B84C78", label: "粉樱菌" }
  ];

  // 4 大章节主题菌群（每章 6 款高对比无底 PNG）
  var CHAPTER_THEMES = [
    {
      chapter: 1,
      name: "南阳初垦",
      subtitle: "猫爪幽灵菌林",
      mushrooms: [
        { name: "红温猫爪菌", file: "巨大红温猫爪菌.png" },
        { name: "傲娇猫爪菌", file: "巨大傲娇猫爪菌.png" },
        { name: "一口见阿祖", file: "大号一口见阿祖幽灵菌.png" },
        { name: "幻象幽灵菌", file: "大号幻象幽灵菌.png" },
        { name: "蓝天白云菌", file: "大号蓝天白云幽灵菌.png" },
        { name: "萌萌猫爪菌", file: "巨大萌萌猫爪菌.png" }
      ]
    },
    {
      chapter: 2,
      name: "菌林秘径",
      subtitle: "鹿角珊瑚菌林",
      mushrooms: [
        { name: "董奉珊瑚菌", file: "膨胀董奉珊瑚菌.png" },
        { name: "碧玉鹿角菌", file: "巨体碧玉鹿角菌.png" },
        { name: "陈登珊瑚菌", file: "膨胀陈登珊瑚菌.png" },
        { name: "公孙珊珊瑚", file: "膨胀公孙珊珊瑚菌.png" },
        { name: "深渊鹿角菌", file: "巨体深渊鹿角菌.png" },
        { name: "二刺螈鹿角", file: "巨型二刺螈鹿角菌.png" }
      ]
    },
    {
      chapter: 3,
      name: "珍菌丰收",
      subtitle: "刺头草帽菌林",
      mushrooms: [
        { name: "善良刺头菌", file: "巨巨善良刺头菌.png" },
        { name: "洁癖草帽菌", file: "大洁癖草帽菌.png" },
        { name: "太白金星刺", file: "巨巨太白金星刺头菌.png" },
        { name: "魔法少女刺", file: "巨巨魔法少女刺头菌.png" },
        { name: "寒冰刺头菌", file: "巨巨寒冰刺头菌.png" },
        { name: "斑比草帽菌", file: "大斑比草帽菌.png" }
      ]
    },
    {
      chapter: 4,
      name: "躬耕宗师",
      subtitle: "菜菜喇叭珍菌林",
      mushrooms: [
        { name: "超火爆喇叭", file: "特大超火爆喇叭菌.png" },
        { name: "幽州菜菜菌", file: "大型幽州菜菜菌.png" },
        { name: "黄金喇叭菌", file: "特大黄金喇叭菌.png" },
        { name: "封心锁爱菌", file: "特大封心锁爱喇叭菌.png" },
        { name: "椰椰菜菜菌", file: "大型椰椰菜菜菌.png" },
        { name: "青春痘喇叭", file: "特大青春痘喇叭菌.png" }
      ]
    }
  ];

  // 为每款蘑菇补充完整 src 与色槽配色
  CHAPTER_THEMES.forEach(function (ch) {
    ch.mushrooms = ch.mushrooms.map(function (m, idx) {
      return Object.assign({}, m, {
        color: idx,
        src: buildSrc(m.file),
        bg: SLOT_PALETTE[idx].bg,
        border: SLOT_PALETTE[idx].border,
        accent: SLOT_PALETTE[idx].accent
      });
    });
  });

  // =========================================================================
  // 12 关完整数值与障碍布阵配置
  // =========================================================================
  var LEVELS = [
    {
      level: 1, chapter: 1, name: "萌菌初绽", mode: "moves", moves: 22, timeSec: 0, colorCount: 5,
      reward: 8, baseStarScore: 1800,
      goals: [{ type: "collect", color: 0, count: 14 }, { type: "collect", color: 1, count: 14 }],
      obstacles: {}
    },
    {
      level: 2, chapter: 1, name: "青苔田埂", mode: "moves", moves: 24, timeSec: 0, colorCount: 5,
      reward: 10, baseStarScore: 2200,
      goals: [{ type: "moss", count: 12 }],
      obstacles: {
        moss1: [[2,2],[2,3],[2,4],[2,5],[3,2],[3,3],[3,4],[3,5],[4,2],[4,3],[4,4],[4,5]]
      }
    },
    {
      level: 3, chapter: 1, name: "竹篮采菌", mode: "timed", moves: 0, timeSec: 60, colorCount: 5,
      reward: 12, baseStarScore: 2600,
      goals: [{ type: "total", count: 48 }],
      obstacles: {}
    },
    {
      level: 4, chapter: 2, name: "田埂木箱", mode: "moves", moves: 24, timeSec: 0, colorCount: 5,
      reward: 14, baseStarScore: 2600,
      goals: [{ type: "crate", count: 8 }, { type: "collect", color: 2, count: 16 }],
      obstacles: {
        crate1: [[3,1],[3,2],[3,5],[3,6],[4,1],[4,2],[4,5],[4,6]]
      }
    },
    {
      level: 5, chapter: 2, name: "藤蔓缠菌", mode: "moves", moves: 25, timeSec: 0, colorCount: 5,
      reward: 16, baseStarScore: 2800,
      goals: [{ type: "vine", count: 10 }],
      obstacles: {
        vine: [[1,1],[1,6],[2,3],[2,4],[3,2],[3,5],[4,2],[4,5],[6,1],[6,6]]
      }
    },
    {
      level: 6, chapter: 2, name: "双层冻苔", mode: "moves", moves: 26, timeSec: 0, colorCount: 6,
      reward: 18, baseStarScore: 3200,
      goals: [{ type: "moss", count: 16 }],
      obstacles: {
        moss1: [[1,3],[1,4],[2,2],[2,5],[5,2],[5,5],[6,3],[6,4]],
        moss2: [[2,3],[2,4],[3,2],[3,3],[3,4],[3,5],[4,3],[4,4]]
      }
    },
    {
      level: 7, chapter: 3, name: "珊瑚迷阵", mode: "moves", moves: 26, timeSec: 0, colorCount: 6,
      reward: 20, baseStarScore: 3500,
      goals: [{ type: "crate", count: 10 }, { type: "moss", count: 10 }],
      obstacles: {
        crate1: [[2,3],[2,4],[3,2],[3,3],[3,4],[3,5],[4,2],[4,5],[5,3],[5,4]],
        moss1: [[1,1],[1,2],[1,5],[1,6],[4,3],[4,4],[6,1],[6,2],[6,5],[6,6]]
      }
    },
    {
      level: 8, chapter: 3, name: "疾风采菌", mode: "timed", moves: 0, timeSec: 55, colorCount: 6,
      reward: 22, baseStarScore: 4000,
      goals: [{ type: "total", count: 85 }],
      obstacles: {
        vine: [[2,2],[2,5],[3,3],[4,4],[5,2],[5,5]]
      }
    },
    {
      level: 9, chapter: 3, name: "灵芝宝匣", mode: "moves", moves: 28, timeSec: 0, colorCount: 6,
      reward: 25, baseStarScore: 4200,
      goals: [
        { type: "collect", color: 0, count: 18 },
        { type: "collect", color: 2, count: 18 },
        { type: "crate", count: 8 }
      ],
      obstacles: {
        crate2: [[3,3],[3,4],[4,3],[4,4]],
        crate1: [[2,2],[2,5],[5,2],[5,5]]
      }
    },
    {
      level: 10, chapter: 4, name: "幽林奇阵", mode: "moves", moves: 28, timeSec: 0, colorCount: 6,
      reward: 28, baseStarScore: 4500,
      goals: [{ type: "moss", count: 18 }, { type: "vine", count: 8 }],
      obstacles: {
        moss2: [[2,2],[2,3],[2,4],[2,5],[3,2],[3,5],[4,2],[4,5],[5,3],[5,4]],
        moss1: [[1,3],[1,4],[3,3],[3,4],[4,3],[4,4],[6,3],[6,4]],
        vine: [[2,2],[2,5],[3,3],[3,4],[4,3],[4,4],[5,2],[5,5]]
      }
    },
    {
      level: 11, chapter: 4, name: "百菌争鸣", mode: "moves", moves: 30, timeSec: 0, colorCount: 6,
      reward: 32, baseStarScore: 5000,
      goals: [
        { type: "collect", color: 0, count: 16 },
        { type: "collect", color: 1, count: 16 },
        { type: "collect", color: 3, count: 16 },
        { type: "crate", count: 10 }
      ],
      obstacles: {
        crate1: [[1,2],[1,3],[1,4],[1,5],[6,2],[6,3],[6,4],[6,5]],
        crate2: [[3,3],[4,4]]
      }
    },
    {
      level: 12, chapter: 4, name: "南阳菌王", mode: "moves", moves: 32, timeSec: 0, colorCount: 6,
      reward: 35, baseStarScore: 5600,
      goals: [
        { type: "moss", count: 16 },
        { type: "crate", count: 10 },
        { type: "collect", color: 2, count: 24 }
      ],
      obstacles: {
        moss2: [[2,2],[2,3],[2,4],[2,5],[5,2],[5,3],[5,4],[5,5]],
        moss1: [[1,2],[1,5],[3,1],[4,1],[3,6],[4,6],[6,2],[6,5]],
        crate2: [[3,3],[3,4],[4,3],[4,4]],
        crate1: [[2,1],[2,6],[5,1],[5,6],[0,3],[7,4]]
      }
    }
  ];

  function getLevelConfig(levelNum) {
    var idx = Math.max(0, Math.min(LEVELS.length - 1, (levelNum || 1) - 1));
    return LEVELS[idx];
  }

  function getThemeForLevel(levelNum) {
    var cfg = getLevelConfig(levelNum);
    return CHAPTER_THEMES[(cfg.chapter - 1) % CHAPTER_THEMES.length];
  }

  var uidCounter = 1;
  function nextId() {
    return uidCounter++;
  }

  function cloneBoard(board) {
    var out = new Array(GRID_SIZE);
    for (var r = 0; r < GRID_SIZE; r++) {
      var row = new Array(GRID_SIZE);
      for (var c = 0; c < GRID_SIZE; c++) {
        row[c] = Object.assign({}, board[r][c]);
      }
      out[r] = row;
    }
    return out;
  }

  function cloneState(state) {
    return {
      level: state.level,
      mode: state.mode,
      colorCount: state.colorCount,
      board: cloneBoard(state.board),
      movesLeft: state.movesLeft,
      timeLeft: state.timeLeft,
      score: state.score,
      combo: state.combo,
      totalCleared: state.totalCleared,
      collected: state.collected.slice(),
      mossCleared: state.mossCleared,
      crateCleared: state.crateCleared,
      vineCleared: state.vineCleared,
      tools: Object.assign({}, state.tools),
      status: state.status, // playing | won | lost
      stars: state.stars,
      lastEvent: state.lastEvent || ""
    };
  }

  function makeCell(color, special, moss, vine, crate) {
    return {
      id: nextId(),
      color: color, // 0..5, or -1 if crate or empty
      special: special || SPECIAL.NONE,
      moss: moss || 0,   // 0..2
      vine: vine || 0,   // 0..1
      crate: crate || 0  // 0..2
    };
  }

  // 查找所有横/竖 3+ 连消除组
  function findMatchRuns(board) {
    var runs = [];
    // 横向
    for (var r = 0; r < GRID_SIZE; r++) {
      var c = 0;
      while (c < GRID_SIZE) {
        var cell = board[r][c];
        if (cell.crate > 0 || cell.color < 0 || cell.special === SPECIAL.RAINBOW) {
          c++;
          continue;
        }
        var col = cell.color;
        var len = 1;
        while (
          c + len < GRID_SIZE &&
          board[r][c + len].crate === 0 &&
          board[r][c + len].special !== SPECIAL.RAINBOW &&
          board[r][c + len].color === col
        ) {
          len++;
        }
        if (len >= 3) {
          var cells = [];
          for (var k = 0; k < len; k++) cells.push({ r: r, c: c + k });
          runs.push({ dir: "H", color: col, cells: cells });
        }
        c += len;
      }
    }
    // 纵向
    for (var c2 = 0; c2 < GRID_SIZE; c2++) {
      var r2 = 0;
      while (r2 < GRID_SIZE) {
        var cell2 = board[r2][c2];
        if (cell2.crate > 0 || cell2.color < 0 || cell2.special === SPECIAL.RAINBOW) {
          r2++;
          continue;
        }
        var col2 = cell2.color;
        var len2 = 1;
        while (
          r2 + len2 < GRID_SIZE &&
          board[r2 + len2][c2].crate === 0 &&
          board[r2 + len2][c2].special !== SPECIAL.RAINBOW &&
          board[r2 + len2][c2].color === col2
        ) {
          len2++;
        }
        if (len2 >= 3) {
          var cells2 = [];
          for (var k2 = 0; k2 < len2; k2++) cells2.push({ r: r2 + k2, c: c2 });
          runs.push({ dir: "V", color: col2, cells: cells2 });
        }
        r2 += len2;
      }
    }
    return runs;
  }

  function isCellSwappable(cell) {
    return cell && cell.crate === 0 && cell.vine === 0 && cell.color >= 0;
  }

  function isValidSwapOnBoard(board, r1, c1, r2, c2) {
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return false;
    var a = board[r1][c1];
    var b = board[r2][c2];
    if (!isCellSwappable(a) || !isCellSwappable(b)) return false;
    // 任意一方为虹光王，或双方皆为特效菌 -> 直接允许组合引爆
    if (a.special === SPECIAL.RAINBOW || b.special === SPECIAL.RAINBOW) return true;
    if (a.special !== SPECIAL.NONE && b.special !== SPECIAL.NONE) return true;

    // 模拟交换看是否成三连
    var tmpColor = a.color;
    var tmpSpec = a.special;
    a.color = b.color;
    a.special = b.special;
    b.color = tmpColor;
    b.special = tmpSpec;
    var hasMatch = findMatchRuns(board).length > 0;
    b.color = a.color;
    b.special = a.special;
    a.color = tmpColor;
    a.special = tmpSpec;
    return hasMatch;
  }

  function findValidMoves(board) {
    var moves = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        if (c + 1 < GRID_SIZE && isValidSwapOnBoard(board, r, c, r, c + 1)) {
          moves.push({ r1: r, c1: c, r2: r, c2: c + 1 });
        }
        if (r + 1 < GRID_SIZE && isValidSwapOnBoard(board, r, c, r + 1, c)) {
          moves.push({ r1: r, c1: c, r2: r + 1, c2: c });
        }
      }
    }
    return moves;
  }

  function shuffleMovablePieces(board, colorCount) {
    var coords = [];
    var items = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      for (var c = 0; c < GRID_SIZE; c++) {
        if (isCellSwappable(board[r][c])) {
          coords.push({ r: r, c: c });
          items.push({ color: board[r][c].color, special: board[r][c].special });
        }
      }
    }
    for (var attempt = 0; attempt < 25; attempt++) {
      for (var i = items.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = items[i];
        items[i] = items[j];
        items[j] = tmp;
      }
      for (var k = 0; k < coords.length; k++) {
        board[coords[k].r][coords[k].c].color = items[k].color;
        board[coords[k].r][coords[k].c].special = items[k].special;
      }
      if (findMatchRuns(board).length === 0 && findValidMoves(board).length > 0) {
        return true;
      }
    }
    // 兜底：若极小概率未出解，构造一对必可消邻居
    if (coords.length >= 3) {
      var targetColor = Math.floor(Math.random() * colorCount);
      for (var rr = 0; rr < GRID_SIZE; rr++) {
        for (var cc = 0; cc < GRID_SIZE - 2; cc++) {
          if (isCellSwappable(board[rr][cc]) && isCellSwappable(board[rr][cc + 1]) && isCellSwappable(board[rr][cc + 2])) {
            board[rr][cc].color = targetColor;
            board[rr][cc + 1].color = targetColor;
            if (rr + 1 < GRID_SIZE && isCellSwappable(board[rr + 1][cc + 2])) {
              board[rr + 1][cc + 2].color = targetColor;
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  function createMatchState(levelNum) {
    var cfg = getLevelConfig(levelNum);
    var board = [];
    for (var r = 0; r < GRID_SIZE; r++) {
      var row = [];
      for (var c = 0; c < GRID_SIZE; c++) {
        row.push(makeCell(0, SPECIAL.NONE, 0, 0, 0));
      }
      board.push(row);
    }

    var obs = cfg.obstacles || {};
    (obs.moss1 || []).forEach(function (p) { board[p[0]][p[1]].moss = 1; });
    (obs.moss2 || []).forEach(function (p) { board[p[0]][p[1]].moss = 2; });
    (obs.vine || []).forEach(function (p) { board[p[0]][p[1]].vine = 1; });
    (obs.crate1 || []).forEach(function (p) { board[p[0]][p[1]].crate = 1; board[p[0]][p[1]].color = -1; });
    (obs.crate2 || []).forEach(function (p) { board[p[0]][p[1]].crate = 2; board[p[0]][p[1]].color = -1; });

    // 无初始三连填充
    for (var r2 = 0; r2 < GRID_SIZE; r2++) {
      for (var c2 = 0; c2 < GRID_SIZE; c2++) {
        if (board[r2][c2].crate > 0) continue;
        var forbidden = {};
        if (c2 >= 2 && board[r2][c2 - 1].crate === 0 && board[r2][c2 - 2].crate === 0 && board[r2][c2 - 1].color === board[r2][c2 - 2].color) {
          forbidden[board[r2][c2 - 1].color] = true;
        }
        if (r2 >= 2 && board[r2 - 1][c2].crate === 0 && board[r2 - 2][c2].crate === 0 && board[r2 - 1][c2].color === board[r2 - 2][c2].color) {
          forbidden[board[r2 - 1][c2].color] = true;
        }
        var pool = [];
        for (var col = 0; col < cfg.colorCount; col++) {
          if (!forbidden[col]) pool.push(col);
        }
        board[r2][c2].color = pool[Math.floor(Math.random() * pool.length)];
      }
    }

    if (findValidMoves(board).length === 0) {
      shuffleMovablePieces(board, cfg.colorCount);
    }

    return {
      level: cfg.level,
      mode: cfg.mode,
      colorCount: cfg.colorCount,
      board: board,
      movesLeft: cfg.moves,
      timeLeft: cfg.timeSec,
      score: 0,
      combo: 0,
      totalCleared: 0,
      collected: [0, 0, 0, 0, 0, 0],
      mossCleared: 0,
      crateCleared: 0,
      vineCleared: 0,
      tools: { hoe: 2, shuffle: 1, boost: 1 },
      status: "playing",
      stars: 0,
      lastEvent: ""
    };
  }

  function checkGoalsMet(state) {
    var cfg = getLevelConfig(state.level);
    return cfg.goals.every(function (g) {
      if (g.type === "collect") return (state.collected[g.color] || 0) >= g.count;
      if (g.type === "moss") return state.mossCleared >= g.count;
      if (g.type === "crate") return state.crateCleared >= g.count;
      if (g.type === "vine") return state.vineCleared >= g.count;
      if (g.type === "total") return state.totalCleared >= g.count;
      return true;
    });
  }

  function computeStars(state) {
    var cfg = getLevelConfig(state.level);
    if (!checkGoalsMet(state)) return 0;
    var bonus = state.mode === "moves" ? state.movesLeft * 150 : Math.floor(state.timeLeft * 30);
    var finalScore = state.score + bonus;
    if (finalScore >= Math.round(cfg.baseStarScore * 1.8)) return 3;
    if (finalScore >= Math.round(cfg.baseStarScore * 1.35)) return 2;
    return 1;
  }

  // 触发一组待消除坐标集合（自动链式引爆被波及的特效菌、削减青苔/藤网与相邻木箱）
  function executeElimination(state, seedCoords, spawns, isSpecialBlast) {
    var board = state.board;
    var toClearMap = {};
    var queue = [];
    var addCoord = function (r, c) {
      if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return;
      var k = r + "," + c;
      if (!toClearMap[k]) {
        toClearMap[k] = { r: r, c: c };
        queue.push({ r: r, c: c });
      }
    };
    seedCoords.forEach(function (pt) {
      addCoord(pt.r, pt.c);
    });

    // 链式引爆被波及的特效菌
    var triggeredSpecials = {};
    var qi = 0;
    while (qi < queue.length) {
      var cur = queue[qi++];
      var cell = board[cur.r][cur.c];
      var ck = cur.r + "," + cur.c;
      if (cell.crate === 0 && cell.special !== SPECIAL.NONE && !triggeredSpecials[ck]) {
        triggeredSpecials[ck] = true;
        if (cell.special === SPECIAL.LINE_H) {
          for (var cc = 0; cc < GRID_SIZE; cc++) addCoord(cur.r, cc);
        } else if (cell.special === SPECIAL.LINE_V) {
          for (var rr = 0; rr < GRID_SIZE; rr++) addCoord(rr, cur.c);
        } else if (cell.special === SPECIAL.BOMB) {
          for (var dr = -1; dr <= 1; dr++) {
            for (var dc = -1; dc <= 1; dc++) addCoord(cur.r + dr, cur.c + dc);
          }
        } else if (cell.special === SPECIAL.RAINBOW) {
          // 被炸到的虹光王自动清除场上最多颜色
          var freq = [0, 0, 0, 0, 0, 0];
          for (var r0 = 0; r0 < GRID_SIZE; r0++) {
            for (var c0 = 0; c0 < GRID_SIZE; c0++) {
              if (board[r0][c0].crate === 0 && board[r0][c0].color >= 0) freq[board[r0][c0].color]++;
            }
          }
          var maxCol = 0;
          for (var ci = 1; ci < 6; ci++) if (freq[ci] > freq[maxCol]) maxCol = ci;
          for (var r1 = 0; r1 < GRID_SIZE; r1++) {
            for (var c1 = 0; c1 < GRID_SIZE; c1++) {
              if (board[r1][c1].crate === 0 && board[r1][c1].color === maxCol) addCoord(r1, c1);
            }
          }
        }
      }
    }

    var spawnMap = {};
    (spawns || []).forEach(function (sp) {
      spawnMap[sp.r + "," + sp.c] = sp;
    });

    // 相邻木箱受损集合（每个木箱每波最多扣 1 层）
    var crateHitMap = {};
    var clearedList = Object.keys(toClearMap).map(function (k) {
      return toClearMap[k];
    });
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var mushroomCount = 0;
    var obstacleHits = 0;

    clearedList.forEach(function (pt) {
      var cell = board[pt.r][pt.c];
      if (cell.crate > 0) {
        crateHitMap[pt.r + "," + pt.c] = pt;
        return;
      }

      // 削减同格青苔
      if (cell.moss > 0) {
        cell.moss -= 1;
        obstacleHits++;
        if (cell.moss === 0) state.mossCleared += 1;
      }
      // 削减同格藤网
      if (cell.vine > 0) {
        cell.vine = 0;
        state.vineCleared += 1;
        obstacleHits++;
      }

      // 通知四邻木箱受损
      for (var d = 0; d < 4; d++) {
        var nr = pt.r + dirs[d][0];
        var nc = pt.c + dirs[d][1];
        if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && board[nr][nc].crate > 0) {
          crateHitMap[nr + "," + nc] = { r: nr, c: nc };
        }
      }

      // 统计消除蘑菇
      if (cell.color >= 0) {
        mushroomCount++;
        state.totalCleared += 1;
        if (cell.color < 6) state.collected[cell.color] = (state.collected[cell.color] || 0) + 1;
      }

      var sp = spawnMap[pt.r + "," + pt.c];
      if (sp) {
        cell.color = sp.special === SPECIAL.RAINBOW ? 0 : sp.color;
        cell.special = sp.special;
        cell.id = nextId();
      } else {
        cell.color = -1;
        cell.special = SPECIAL.NONE;
      }
    });

    // 统一扣减木箱层数
    Object.keys(crateHitMap).forEach(function (k) {
      var pt = crateHitMap[k];
      var cCell = board[pt.r][pt.c];
      if (cCell.crate > 0) {
        cCell.crate -= 1;
        obstacleHits++;
        if (cCell.crate === 0) {
          state.crateCleared += 1;
          cCell.color = -1;
          cCell.special = SPECIAL.NONE;
        }
      }
    });

    state.combo += 1;
    var mult = 1 + 0.35 * (state.combo - 1);
    var gained = Math.round((mushroomCount * 30 + (isSpecialBlast ? mushroomCount * 20 : 0) + obstacleHits * 50) * mult);
    state.score += gained;

    return { clearedCount: mushroomCount, obstacleHits: obstacleHits, gained: gained };
  }

  // 从匹配连线中提取新生成的特效菌（5连->虹光王，T/L交点->炸弹，4连->直线）
  function extractSpecialSpawns(runs, pivot1, pivot2) {
    var cellCounts = {};
    runs.forEach(function (run) {
      run.cells.forEach(function (pt) {
        var k = pt.r + "," + pt.c;
        cellCounts[k] = (cellCounts[k] || 0) + 1;
      });
    });

    var spawns = [];
    var usedKeys = {};
    runs.forEach(function (run) {
      var len = run.cells.length;
      // 检查是否含 T/L 交点
      var inter = run.cells.find(function (pt) {
        return cellCounts[pt.r + "," + pt.c] >= 2;
      });
      var chooseAnchor = function () {
        if (pivot1 && run.cells.some(function (p) { return p.r === pivot1.r && p.c === pivot1.c; })) return pivot1;
        if (pivot2 && run.cells.some(function (p) { return p.r === pivot2.r && p.c === pivot2.c; })) return pivot2;
        return run.cells[Math.floor(len / 2)];
      };
      if (len >= 5) {
        var a5 = chooseAnchor();
        var k5 = a5.r + "," + a5.c;
        if (!usedKeys[k5]) {
          usedKeys[k5] = true;
          spawns.push({ r: a5.r, c: a5.c, color: run.color, special: SPECIAL.RAINBOW });
        }
      } else if (inter) {
        var ki = inter.r + "," + inter.c;
        if (!usedKeys[ki]) {
          usedKeys[ki] = true;
          spawns.push({ r: inter.r, c: inter.c, color: run.color, special: SPECIAL.BOMB });
        }
      } else if (len === 4) {
        var a4 = chooseAnchor();
        var k4 = a4.r + "," + a4.c;
        if (!usedKeys[k4]) {
          usedKeys[k4] = true;
          spawns.push({
            r: a4.r,
            c: a4.c,
            color: run.color,
            special: run.dir === "H" ? SPECIAL.LINE_V : SPECIAL.LINE_H
          });
        }
      }
    });
    return spawns;
  }

  // 主交换入口（处理双特效组合技 + 虹光王 + 常规三连）
  function performSwap(state, r1, c1, r2, c2) {
    if (!state || state.status !== "playing") return { valid: false, state: state };
    if (!isValidSwapOnBoard(state.board, r1, c1, r2, c2)) {
      return { valid: false, state: state };
    }

    var next = cloneState(state);
    next.combo = 0;
    next.lastEvent = "";
    if (next.mode === "moves") next.movesLeft = Math.max(0, next.movesLeft - 1);

    var board = next.board;
    var a = board[r1][c1];
    var b = board[r2][c2];
    // 交换内容（保留格底青苔）
    var tmpColor = a.color;
    var tmpSpec = a.special;
    var tmpId = a.id;
    a.color = b.color;
    a.special = b.special;
    a.id = b.id;
    b.color = tmpColor;
    b.special = tmpSpec;
    b.id = tmpId;

    var sA = a.special;
    var sB = b.special;
    var seeds = [];
    var isComboBlast = false;

    // 1. 双特效组合技
    if (sA === SPECIAL.RAINBOW && sB === SPECIAL.RAINBOW) {
      isComboBlast = true;
      next.lastEvent = "双虹光全盘大清扫！";
      for (var r = 0; r < GRID_SIZE; r++) {
        for (var c = 0; c < GRID_SIZE; c++) seeds.push({ r: r, c: c });
      }
      a.special = SPECIAL.NONE;
      b.special = SPECIAL.NONE;
      executeElimination(next, seeds, [], true);
    } else if (sA === SPECIAL.RAINBOW || sB === SPECIAL.RAINBOW) {
      isComboBlast = true;
      var rainbowCell = sA === SPECIAL.RAINBOW ? a : b;
      var otherCell = sA === SPECIAL.RAINBOW ? b : a;
      var targetColor = otherCell.color;
      var transformSpec = otherCell.special;
      rainbowCell.special = SPECIAL.NONE;
      seeds.push({ r: r1, c: c1 }, { r: r2, c: c2 });
      for (var rr = 0; rr < GRID_SIZE; rr++) {
        for (var cc = 0; cc < GRID_SIZE; cc++) {
          if (board[rr][cc].crate === 0 && board[rr][cc].color === targetColor) {
            if (transformSpec === SPECIAL.LINE_H || transformSpec === SPECIAL.LINE_V) {
              board[rr][cc].special = Math.random() < 0.5 ? SPECIAL.LINE_H : SPECIAL.LINE_V;
            } else if (transformSpec === SPECIAL.BOMB) {
              board[rr][cc].special = SPECIAL.BOMB;
            }
            seeds.push({ r: rr, c: cc });
          }
        }
      }
      next.lastEvent = transformSpec !== SPECIAL.NONE ? "虹光连环特效爆破！" : "幼菌虹光清屏！";
      executeElimination(next, seeds, [], true);
    } else if (sA !== SPECIAL.NONE && sB !== SPECIAL.NONE) {
      isComboBlast = true;
      a.special = SPECIAL.NONE;
      b.special = SPECIAL.NONE;
      var isLineA = sA === SPECIAL.LINE_H || sA === SPECIAL.LINE_V;
      var isLineB = sB === SPECIAL.LINE_H || sB === SPECIAL.LINE_V;
      if (isLineA && isLineB) {
        next.lastEvent = "十字全屏扫菌！";
        for (var i = 0; i < GRID_SIZE; i++) {
          seeds.push({ r: r2, c: i }, { r: i, c: c2 });
        }
      } else if (sA === SPECIAL.BOMB && sB === SPECIAL.BOMB) {
        next.lastEvent = "5×5 超级菌孢震爆！";
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) seeds.push({ r: r2 + dr, c: c2 + dc });
        }
      } else {
        next.lastEvent = "三行三列巨型十字爆破！";
        for (var k = -1; k <= 1; k++) {
          for (var j = 0; j < GRID_SIZE; j++) {
            seeds.push({ r: r2 + k, c: j }, { r: j, c: c2 + k });
          }
        }
      }
      executeElimination(next, seeds, [], true);
    } else {
      // 2. 常规三连/四连/五连消除
      var runs = findMatchRuns(board);
      if (!runs.length) return { valid: false, state: state };
      runs.forEach(function (run) {
        run.cells.forEach(function (pt) {
          seeds.push(pt);
        });
      });
      var spawns = extractSpecialSpawns(runs, { r: r1, c: c1 }, { r: r2, c: c2 });
      if (spawns.length > 0) {
        var sp = spawns[0].special;
        next.lastEvent = sp === SPECIAL.RAINBOW ? "凝聚幼菌虹光王！" : sp === SPECIAL.BOMB ? "凝聚菌孢炸弹！" : "凝聚直线扫菌！";
      }
      executeElimination(next, seeds, spawns, false);
    }

    return { valid: true, state: next, isComboBlast: isComboBlast };
  }

  // 重力下落 + 绕木箱补位 + 顶部新菌生成
  function applyGravityAndRefill(state) {
    var next = cloneState(state);
    var board = next.board;

    // 1. 先按列自由下落（木箱与藤网原地不动）
    for (var c = 0; c < GRID_SIZE; c++) {
      for (var r = GRID_SIZE - 1; r >= 0; r--) {
        if (board[r][c].crate > 0 || board[r][c].color >= 0) continue;
        // 向上找最近的可下落蘑菇（遇木箱停止直落）
        for (var up = r - 1; up >= 0; up--) {
          if (board[up][c].crate > 0) break;
          if (board[up][c].vine > 0) continue;
          if (board[up][c].color >= 0) {
            board[r][c].color = board[up][c].color;
            board[r][c].special = board[up][c].special;
            board[r][c].id = board[up][c].id;
            board[up][c].color = -1;
            board[up][c].special = SPECIAL.NONE;
            break;
          }
        }
      }
    }

    // 2. 所有残留空位（含顶行及木箱正下方空洞）自动补入新蘑菇，确保绝无空洞
    for (var r2 = 0; r2 < GRID_SIZE; r2++) {
      for (var c2 = 0; c2 < GRID_SIZE; c2++) {
        if (board[r2][c2].crate === 0 && board[r2][c2].color < 0) {
          board[r2][c2].color = Math.floor(Math.random() * next.colorCount);
          board[r2][c2].special = SPECIAL.NONE;
          board[r2][c2].id = nextId();
        }
      }
    }

    var hasMoreMatches = findMatchRuns(board).length > 0;
    return { state: next, hasMoreMatches: hasMoreMatches };
  }

  // 执行单波连消（供 UI 逐帧分步动画播放）
  function resolveCascadeStep(state) {
    var next = cloneState(state);
    var runs = findMatchRuns(next.board);
    if (!runs.length) return { cleared: false, state: next };
    var seeds = [];
    runs.forEach(function (run) {
      run.cells.forEach(function (pt) {
        seeds.push(pt);
      });
    });
    var spawns = extractSpecialSpawns(runs, null, null);
    executeElimination(next, seeds, spawns, false);
    if (next.combo >= 3) {
      next.lastEvent = next.combo + " 连消爆发！";
    }
    return { cleared: true, state: next };
  }

  // 回合完全静止后结算胜负与死局洗牌
  function finalizeTurn(state) {
    var next = cloneState(state);
    if (next.status !== "playing") return { state: next, shuffled: false };

    if (checkGoalsMet(next)) {
      next.status = "won";
      var bonus = next.mode === "moves" ? next.movesLeft * 150 : Math.floor(next.timeLeft * 30);
      next.score += bonus;
      next.stars = computeStars(next);
      next.lastEvent = "通关大捷（" + next.stars + "星）！";
      return { state: next, shuffled: false };
    }

    if (next.mode === "moves" && next.movesLeft <= 0) {
      next.status = "lost";
      next.lastEvent = "步数耗尽，差之毫厘";
      return { state: next, shuffled: false };
    }
    if (next.mode === "timed" && next.timeLeft <= 0) {
      next.status = "lost";
      next.lastEvent = "时辰已到，再接再厉";
      return { state: next, shuffled: false };
    }

    var shuffled = false;
    if (findValidMoves(next.board).length === 0) {
      shuffleMovablePieces(next.board, next.colorCount);
      shuffled = true;
      next.lastEvent = "无可消对子，清风自动洗牌！";
    }
    return { state: next, shuffled: shuffled };
  }

  // 三大农耕道具：1. 小药锄单格敲除  2. 清风洗牌  3. 续步茶/续时香
  function useToolHoe(state, r, c) {
    if (!state || state.status !== "playing" || state.tools.hoe <= 0) return { valid: false, state: state };
    if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) return { valid: false, state: state };
    var next = cloneState(state);
    next.tools.hoe -= 1;
    next.combo = 0;
    next.lastEvent = "小药锄精准破除！";
    executeElimination(next, [{ r: r, c: c }], [], false);
    return { valid: true, state: next };
  }

  function useToolShuffle(state) {
    if (!state || state.status !== "playing" || state.tools.shuffle <= 0) return { valid: false, state: state };
    var next = cloneState(state);
    next.tools.shuffle -= 1;
    shuffleMovablePieces(next.board, next.colorCount);
    next.lastEvent = "清风拂面，菌林焕新！";
    return { valid: true, state: next };
  }

  function useToolBoost(state) {
    if (!state || state.status !== "playing" || state.tools.boost <= 0) return { valid: false, state: state };
    var next = cloneState(state);
    next.tools.boost -= 1;
    if (next.mode === "moves") {
      next.movesLeft += 5;
      next.lastEvent = "续步茶生效，步数 +5！";
    } else {
      next.timeLeft += 15;
      next.lastEvent = "续时香生效，时长 +15秒！";
    }
    return { valid: true, state: next };
  }

  return {
    VERSION: "1.0.0",
    GRID_SIZE: GRID_SIZE,
    SPECIAL: SPECIAL,
    SLOT_PALETTE: SLOT_PALETTE,
    CHAPTER_THEMES: CHAPTER_THEMES,
    RAINBOW_SRC: buildSrc(RAINBOW_FILE),
    LEVELS: LEVELS,
    getLevelConfig: getLevelConfig,
    getThemeForLevel: getThemeForLevel,
    createMatchState: createMatchState,
    findMatchRuns: findMatchRuns,
    findValidMoves: findValidMoves,
    isValidSwapOnBoard: isValidSwapOnBoard,
    performSwap: performSwap,
    applyGravityAndRefill: applyGravityAndRefill,
    resolveCascadeStep: resolveCascadeStep,
    finalizeTurn: finalizeTurn,
    checkGoalsMet: checkGoalsMet,
    computeStars: computeStars,
    useToolHoe: useToolHoe,
    useToolShuffle: useToolShuffle,
    useToolBoost: useToolBoost
  };
});

