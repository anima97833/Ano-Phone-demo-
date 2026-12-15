/**
 * Milvus/picross3d_puzzles_engine.js
 * 「修武扬文 · 立体巧雕」（对标任天堂 3DS《立体绘图方块 2》双色机制）纯逻辑、体素谜题库与线索求解底座
 * - 零 DOM / React 依赖，可直接在 Node 环境下执行全量单元测试
 * - 体素真值：0 = 废料空位 | 1 = 青蓝方体块 (B) | 2 = 朱橙圆润块 (O)
 * - 双色三轴线索：纯数字 (1段) / 圆圈数字 (2段) / 方框数字 (3段及以上) / 0 (全空)
 * - 12 尊精选东汉古风双色体素雕品（3 大章节：3x3x3 ~ 5x6x5）
 * - 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Picross3DPuzzlesEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var ARCHIVE_KEY = "milvus_picross3d_archive_v1";

  var CELL_STATE = {
    UNKNOWN: 0, // 未处理木坯
    BROKEN: 1, // 已用铁凿敲除
    BLUE: 2, // 已用青笔涂青蓝锁定
    ORANGE: 3 // 已用朱笔涂朱橙锁定
  };

  var CHAPTERS = [
    { id: 1, name: "第一章 · 初试雕工", desc: "3×3×3 至 4×4×4 入门雅物，熟悉双色与圆圈线索" },
    { id: 2, name: "第二章 · 雅器名物", desc: "5×5×5 东汉器物，善用三轴切面雕琢内里" },
    { id: 3, name: "第三章 · 匠心珍玩", desc: "镂空与多段方框线索，雕就传世珍玩" }
  ];

  // 从自底向上 (y = 0 .. sy-1) 的 ASCII 层切片构建三维数组 solution[x][y][z]
  // layers[y] 为长度为 sz 的字符串数组，每个字符串长度为 sx（'.'=0, 'B'=1, 'O'=2）
  function buildVoxelsFromLayers(sx, sy, sz, layers) {
    var grid = [];
    for (var x = 0; x < sx; x++) {
      grid[x] = [];
      for (var y = 0; y < sy; y++) {
        grid[x][y] = [];
        for (var z = 0; z < sz; z++) {
          var rowStr = (layers[y] && layers[y][z]) || "";
          var ch = rowStr[x] || ".";
          grid[x][y][z] = ch === "B" ? 1 : ch === "O" ? 2 : 0;
        }
      }
    }
    return grid;
  }

  // =========================================================================
  // 1. 12 尊精选东汉古风双色体素关卡
  // =========================================================================
  var RAW_PUZZLES = [
    // --- 第一章 · 初试雕工 ---
    {
      id: "p1_stool",
      level: 1,
      chapter: 1,
      name: "双色小墩",
      subtitle: "庭院青石小坐墩",
      desc: "入门首雕：大量 0 排与满数排，1 分钟掌握铁凿、青笔与朱笔。",
      sx: 3,
      sy: 3,
      sz: 3,
      reward: 12,
      finishPalette: { blue: "#3C6E8F", orange: "#D97438" },
      layers: [
        ["BBB", "BBB", "BBB"], // y=0 底座
        [".O.", "OOO", ".O."], // y=1 束腰朱漆
        ["OOO", "OOO", "OOO"] // y=2 圆润坐面
      ]
    },
    {
      id: "p2_teacup",
      level: 2,
      chapter: 1,
      name: "青瓷茶盏",
      subtitle: "太学清茗青瓷盏",
      desc: "黛蓝盏身托住一盏暖橙新茶，留心顶部空心与外侧盏耳。",
      sx: 3,
      sy: 3,
      sz: 3,
      reward: 14,
      finishPalette: { blue: "#2F7A73", orange: "#E08B3B" },
      layers: [
        [".B.", "BBB", ".B."], // y=0 盏底
        ["BBB", "BOB", "BBB"], // y=1 盏腹含茶
        ["BBB", "B.B", "BBB"] // y=2 盏口
      ]
    },
    {
      id: "p3_lantern",
      level: 3,
      chapter: 1,
      name: "朱漆宫灯",
      subtitle: "广陵夜巷暖宫灯",
      desc: "四方黛蓝顶托夹住圆润朱红灯腹，首次体验圆圈两段线索。",
      sx: 4,
      sy: 4,
      sz: 4,
      reward: 18,
      finishPalette: { blue: "#2C4B6E", orange: "#DC5836" },
      layers: [
        ["....", ".BB.", ".BB.", "...."], // y=0 灯底托
        [".OO.", "OOOO", "OOOO", ".OO."], // y=1 灯腹下
        [".OO.", "OOOO", "OOOO", ".OO."], // y=2 灯腹上
        ["....", ".BB.", ".BB.", "...."] // y=3 灯顶盖
      ]
    },
    {
      id: "p4_mushroom",
      level: 4,
      chapter: 1,
      name: "躬耕小菌",
      subtitle: "南阳林间红伞小菇",
      desc: "黛蓝小菌柄立于林地，顶着饱满圆润的朱橙大菌伞。",
      sx: 4,
      sy: 4,
      sz: 4,
      reward: 20,
      finishPalette: { blue: "#4E7A62", orange: "#DE643B" },
      layers: [
        ["....", ".BB.", ".BB.", "...."], // y=0 菌柄下
        ["....", ".BB.", ".BB.", "...."], // y=1 菌柄上
        ["OOOO", "OOOO", "OOOO", "OOOO"], // y=2 菌伞缘
        ["....", ".OO.", ".OO.", "...."] // y=3 菌伞顶
      ]
    },

    // --- 第二章 · 雅器名物 ---
    {
      id: "p5_seal",
      level: 5,
      chapter: 2,
      name: "汉室玉玺",
      subtitle: "方正印台盘龙钮",
      desc: "厚重黛蓝方形印台之上，卧着一枚朱橙雕龙印钮。",
      sx: 5,
      sy: 4,
      sz: 5,
      reward: 24,
      finishPalette: { blue: "#28658A", orange: "#D98A2B" },
      layers: [
        ["BBBBB", "BBBBB", "BBBBB", "BBBBB", "BBBBB"], // y=0 印台下
        ["BBBBB", "BBBBB", "BBBBB", "BBBBB", "BBBBB"], // y=1 印台上
        [".....", "..O..", ".O.O.", "..O..", "....."], // y=2 龙钮足
        [".....", ".....", "..O..", ".....", "....."] // y=3 龙钮顶
      ]
    },
    {
      id: "p6_ding",
      level: 6,
      chapter: 2,
      name: "青铜三足鼎",
      subtitle: "礼乐重器三足鼎",
      desc: "四足立稳、双耳高耸、鼎腹中空，善用 Y 轴切面雕琢内膛！",
      sx: 5,
      sy: 5,
      sz: 5,
      reward: 28,
      finishPalette: { blue: "#2B6A68", orange: "#C87D32" },
      layers: [
        ["B...B", ".....", ".....", ".....", "B...B"], // y=0 鼎足
        [".OOO.", "OOOOO", "OOOOO", "OOOOO", ".OOO."], // y=1 鼎腹底
        [".OOO.", "O...O", "O...O", "O...O", ".OOO."], // y=2 鼎腹中空
        [".BBB.", "B...B", "B...B", "B...B", ".BBB."], // y=3 鼎口沿
        [".....", ".....", "B...B", ".....", "....."] // y=4 鼎双耳
      ]
    },
    {
      id: "p7_sword",
      level: 7,
      chapter: 2,
      name: "广陵佩剑",
      subtitle: "青锋长剑朱砂格",
      desc: "直立供奉的古风佩剑：黛蓝剑刃笔直凌厉，朱橙剑格护手分明。",
      sx: 5,
      sy: 5,
      sz: 3,
      reward: 28,
      finishPalette: { blue: "#326496", orange: "#D95E32" },
      layers: [
        [".....", "..O..", "....."], // y=0 剑首
        [".....", "OOOOO", "....."], // y=1 剑格
        [".....", "..B..", "....."], // y=2 剑身下
        [".....", "..B..", "....."], // y=3 剑身中
        [".....", "..B..", "....."] // y=4 剑尖
      ]
    },
    {
      id: "p8_teapot",
      level: 8,
      chapter: 2,
      name: "紫砂茗壶",
      subtitle: "江南冬夜暖茶壶",
      desc: "圆润朱橙壶身居中，左右各出黛蓝壶嘴与壶把，顶戴壶盖钮。",
      sx: 5,
      sy: 4,
      sz: 5,
      reward: 30,
      finishPalette: { blue: "#365B7A", orange: "#C96334" },
      layers: [
        [".....", ".OOO.", ".OOO.", ".OOO.", "....."], // y=0 壶底
        [".....", ".OOO.", "BOOOB", ".OOO.", "....."], // y=1 壶腹+嘴把
        [".....", ".OOO.", "BOOOB", ".OOO.", "....."], // y=2 壶肩+嘴把
        [".....", ".....", "..B..", ".....", "....."] // y=3 壶盖钮
      ]
    },

    // --- 第三章 · 匠心珍玩 ---
    {
      id: "p9_kite",
      level: 9,
      chapter: 3,
      name: "纸鸢飞燕",
      subtitle: "广陵春风双翼鸢",
      desc: "展翅双翼配朱橙燕首与双尾，多处分段需要结合圆圈线索推演。",
      sx: 5,
      sy: 5,
      sz: 4,
      reward: 34,
      finishPalette: { blue: "#2A728F", orange: "#E06A3A" },
      layers: [
        [".....", "O...O", ".....", "....."], // y=0 双尾流苏
        [".....", ".B.B.", ".....", "....."], // y=1 燕尾叉
        [".....", "..B..", ".BBB.", "....."], // y=2 燕身
        [".....", "BBBBB", "BBOBB", "....."], // y=3 展翼+燕首
        [".....", ".....", "..O..", "....."] // y=4 额冠
      ]
    },
    {
      id: "p10_rabbit",
      level: 10,
      chapter: 3,
      name: "月下玉兔",
      subtitle: "广寒桂影小玉兔",
      desc: "黛蓝兔身端坐，身后一团朱橙圆尾，头顶两只挺立长耳。",
      sx: 5,
      sy: 5,
      sz: 5,
      reward: 36,
      finishPalette: { blue: "#3E6B8C", orange: "#E27646" },
      layers: [
        [".....", ".BBB.", ".BBB.", ".BBB.", "....."], // y=0 兔足底座
        [".....", ".BBB.", ".BBB.", ".BBO.", "....."], // y=1 兔身+圆尾
        [".....", "..B..", ".BBB.", ".....", "....."], // y=2 兔头
        [".....", ".B.B.", ".....", ".....", "....."], // y=3 兔耳下
        [".....", ".O.O.", ".....", ".....", "....."] // y=4 兔耳尖
      ]
    },
    {
      id: "p11_token",
      level: 11,
      chapter: 3,
      name: "绣衣玄牌",
      subtitle: "绣衣楼密探腰牌",
      desc: "黛蓝玄铁外框内嵌朱橙镂空篆纹，经典方框多段线索试炼！",
      sx: 5,
      sy: 5,
      sz: 3,
      reward: 40,
      finishPalette: { blue: "#25496B", orange: "#D65A34" },
      layers: [
        [".....", ".BBB.", "....."], // y=0 牌底
        [".....", "B.O.B", "....."], // y=1 镂空下（方框3段）
        [".....", "BO.OB", "....."], // y=2 镂空中
        [".....", "B.O.B", "....."], // y=3 镂空上（方框3段）
        [".....", ".BBB.", "....."] // y=4 牌首穿绳孔
      ]
    },
    {
      id: "p12_pagoda",
      level: 12,
      chapter: 3,
      name: "凌云宝塔",
      subtitle: "东汉重檐六层塔",
      desc: "宗师压轴之作：重檐翘角交错朱橙宫灯，高耸宝刹直指云霄。",
      sx: 5,
      sy: 6,
      sz: 5,
      reward: 48,
      finishPalette: { blue: "#2B5B7A", orange: "#DC6E32" },
      layers: [
        ["BBBBB", "BBBBB", "BBBBB", "BBBBB", "BBBBB"], // y=0 一层基座
        [".....", ".BOB.", ".O.O.", ".BOB.", "....."], // y=1 一层塔室
        ["BBBBB", "B...B", "B...B", "B...B", "BBBBB"], // y=2 二层飞檐
        [".....", ".BBB.", ".BOB.", ".BBB.", "....."], // y=3 二层塔室
        [".....", ".OOO.", ".OOO.", ".OOO.", "....."], // y=4 顶层重檐
        [".....", ".....", "..O..", ".....", "....."] // y=5 宝刹塔尖
      ]
    }
  ];

  // 编译体素真值与元信息
  var PUZZLES = RAW_PUZZLES.map(function (raw) {
    var solution = buildVoxelsFromLayers(raw.sx, raw.sy, raw.sz, raw.layers);
    var blueCount = 0;
    var orangeCount = 0;
    for (var x = 0; x < raw.sx; x++) {
      for (var y = 0; y < raw.sy; y++) {
        for (var z = 0; z < raw.sz; z++) {
          if (solution[x][y][z] === 1) blueCount++;
          else if (solution[x][y][z] === 2) orangeCount++;
        }
      }
    }
    return {
      id: raw.id,
      level: raw.level,
      chapter: raw.chapter,
      name: raw.name,
      subtitle: raw.subtitle,
      desc: raw.desc,
      sx: raw.sx,
      sy: raw.sy,
      sz: raw.sz,
      reward: raw.reward,
      finishPalette: raw.finishPalette,
      solution: solution,
      blueCount: blueCount,
      orangeCount: orangeCount,
      solidCount: blueCount + orangeCount,
      totalVoxels: raw.sx * raw.sy * raw.sz
    };
  });

  // =========================================================================
  // 1B. 无尽雕坊：第 13 关起确定性对称体素雕品程序生成（无限关卡）
  // =========================================================================
  var ENDLESS_PREFIXES = ["云纹", "飞檐", "朱漆", "玄铁", "青玉", "鎏金", "广陵", "洛阳", "太学", "绣衣", "兰亭", "赤壁"];
  var ENDLESS_NOUNS = ["宝鼎", "玉塔", "牌坊", "熏炉", "琼阁", "印台", "玉璧", "雕屏", "瑞兽", "花樽", "灯楼", "玉匣"];
  var ENDLESS_PALETTES = [
    { blue: "#2A5E8A", orange: "#DB6D35" },
    { blue: "#266E68", orange: "#DF8438" },
    { blue: "#36547E", orange: "#D65A3E" },
    { blue: "#3E6B62", orange: "#C97A2E" }
  ];
  var _endlessCache = {};

  function makeSeededRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateEndlessPuzzle(levelNum) {
    var lv = Math.max(13, Math.floor(Number(levelNum) || 13));
    if (_endlessCache[lv]) return _endlessCache[lv];

    var rng = makeSeededRng(lv * 2654435761);
    var tierIdx = lv - 13;
    // 尺寸在 5x5x4 -> 5x5x5 -> 6x5x5 -> 6x6x5 之间平滑轮换，兼顾手机屏清晰度与深度
    var dimTable = [
      [5, 5, 4],
      [5, 5, 5],
      [5, 6, 5],
      [6, 5, 5],
      [6, 6, 5]
    ];
    var dims = dimTable[Math.min(dimTable.length - 1, Math.floor(tierIdx / 3) % dimTable.length)];
    var sx = dims[0];
    var sy = dims[1];
    var sz = dims[2];

    var sol = [];
    for (var x = 0; x < sx; x++) {
      sol[x] = [];
      for (var y = 0; y < sy; y++) {
        sol[x][y] = [];
        for (var z = 0; z < sz; z++) sol[x][y][z] = 0;
      }
    }

    // 4 种对称雕品建筑/器物原型，保证雕出成品美观有对称秩序感
    var archetype = tierIdx % 4; // 0=重檐塔阁, 1=中空鼎炉, 2=拱门牌坊, 3=对称瑞器
    var symZ = archetype === 0 || archetype === 1;
    var halfX = Math.ceil(sx / 2);
    var halfZ = symZ ? Math.ceil(sz / 2) : sz;

    for (var yy = 0; yy < sy; yy++) {
      var isBase = yy === 0;
      var isTop = yy === sy - 1;
      for (var xx = 0; xx < halfX; xx++) {
        for (var zz = 0; zz < halfZ; zz++) {
          var val = 0;
          var distCenter = Math.abs(xx - (sx - 1) / 2) + Math.abs(zz - (sz - 1) / 2);
          var r = rng();

          if (archetype === 0) {
            // 塔阁：底层宽、中层收束带镂空、顶层居中宝刹
            var radiusLimit = isBase ? sx : isTop ? 1.1 : yy % 2 === 0 ? sx * 0.72 : sx * 0.48;
            if (distCenter <= radiusLimit && r < (isBase ? 0.85 : isTop ? 0.9 : 0.68)) {
              val = yy % 2 === 1 || isTop ? (r < 0.65 ? 2 : 1) : (r < 0.72 ? 1 : 2);
            }
          } else if (archetype === 1) {
            // 鼎炉：四足底座 + 饱满中空腹壁 + 顶沿双耳
            var isEdge = xx === 0 || zz === 0;
            if (isBase) {
              if (xx === 0 && zz === 0) val = 1;
              else if (r < 0.25) val = 1;
            } else if (isTop) {
              if (isEdge && r < 0.55) val = 1;
            } else {
              if (isEdge && r < 0.82) val = r < 0.55 ? 2 : 1;
              else if (yy === 1 && r < 0.75) val = 2;
            }
          } else if (archetype === 2) {
            // 拱门牌坊：左右立柱 + 顶部横梁飞檐 + 中央镂空门洞
            var isPillar = xx === 0 || (sx >= 6 && xx === 1 && yy < 2);
            var isBeam = yy >= sy - 2;
            if (isBase && (isPillar || r < 0.3)) val = 1;
            else if (isPillar && zz >= 1 && zz <= sz - 2 && r < 0.85) val = 1;
            else if (isBeam && r < 0.72) val = yy === sy - 1 ? 2 : (r < 0.5 ? 1 : 2);
          } else {
            // 对称瑞器：X 轴镜像的雕塑造型
            var prob = isBase ? 0.62 : isTop ? 0.38 : 0.55;
            if (distCenter <= (sx + sz) * 0.36 && r < prob) {
              val = rng() < 0.52 ? 1 : 2;
            }
          }

          var mx = sx - 1 - xx;
          var mz = symZ ? sz - 1 - zz : zz;
          sol[xx][yy][zz] = val;
          sol[mx][yy][zz] = val;
          if (symZ) {
            sol[xx][yy][mz] = val;
            sol[mx][yy][mz] = val;
          }
        }
      }
    }

    // 兜底校验：确保同时拥有足够的青蓝块、朱橙块与废料空位
    var blueCount = 0;
    var orangeCount = 0;
    for (var cx = 0; cx < sx; cx++) {
      for (var cy = 0; cy < sy; cy++) {
        for (var cz = 0; cz < sz; cz++) {
          if (sol[cx][cy][cz] === 1) blueCount++;
          else if (sol[cx][cy][cz] === 2) orangeCount++;
        }
      }
    }
    var midX = Math.floor(sx / 2);
    var midZ = Math.floor(sz / 2);
    if (blueCount < 4) {
      sol[0][0][midZ] = 1;
      sol[sx - 1][0][midZ] = 1;
      sol[midX][0][0] = 1;
      sol[midX][0][sz - 1] = 1;
    }
    if (orangeCount < 4) {
      sol[midX][sy - 1][midZ] = 2;
      sol[midX][Math.max(1, sy - 2)][midZ] = 2;
      sol[0][Math.max(1, sy - 2)][midZ] = 2;
      sol[sx - 1][Math.max(1, sy - 2)][midZ] = 2;
    }
    // 确保至少留有废料空位可雕
    sol[0][sy - 1][0] = 0;
    sol[sx - 1][sy - 1][0] = 0;

    blueCount = 0;
    orangeCount = 0;
    for (var fx = 0; fx < sx; fx++) {
      for (var fy = 0; fy < sy; fy++) {
        for (var fz = 0; fz < sz; fz++) {
          if (sol[fx][fy][fz] === 1) blueCount++;
          else if (sol[fx][fy][fz] === 2) orangeCount++;
        }
      }
    }

    var name =
      ENDLESS_PREFIXES[(lv * 5 + 3) % ENDLESS_PREFIXES.length] +
      ENDLESS_NOUNS[(lv * 7 + 1) % ENDLESS_NOUNS.length];
    var palette = ENDLESS_PALETTES[lv % ENDLESS_PALETTES.length];
    var reward = Math.min(80, 48 + Math.floor((lv - 12) * 2));

    var built = {
      id: "endless_" + lv,
      level: lv,
      chapter: 4,
      isEndless: true,
      name: name,
      subtitle: "无尽雕坊 · 第 " + lv + " 尊孤品",
      desc: "无尽雕坊随机演化的对称双色孤品，通关后永久收入珍玩陈列柜。",
      sx: sx,
      sy: sy,
      sz: sz,
      reward: reward,
      finishPalette: palette,
      solution: sol,
      blueCount: blueCount,
      orangeCount: orangeCount,
      solidCount: blueCount + orangeCount,
      totalVoxels: sx * sy * sz
    };
    _endlessCache[lv] = built;
    return built;
  }

  function getPuzzleByLevel(levelNum) {
    var lv = Math.max(1, Math.floor(Number(levelNum) || 1));
    if (lv <= PUZZLES.length) {
      return PUZZLES[lv - 1];
    }
    return generateEndlessPuzzle(lv);
  }

  // =========================================================================
  // 2. 3DS 二代双色三轴线索算法（纯数字 / 圆圈 / 方框 / 0）
  // =========================================================================
  function countColorClue(cells, colorVal) {
    var count = 0;
    var groups = 0;
    var inGroup = false;
    for (var i = 0; i < cells.length; i++) {
      if (cells[i] === colorVal) {
        count++;
        if (!inGroup) {
          groups++;
          inGroup = true;
        }
      } else {
        inGroup = false;
      }
    }
    var style = groups === 0 ? "none" : groups === 1 ? "plain" : groups === 2 ? "circle" : "square";
    return { count: count, groups: groups, style: style };
  }

  function computeLineClue(cells) {
    var blue = countColorClue(cells, 1);
    var orange = countColorClue(cells, 2);
    return {
      blue: blue,
      orange: orange,
      isZero: blue.count === 0 && orange.count === 0
    };
  }

  // 计算整关的三轴线索表：
  // clues.x[y][z] = 沿 X 轴 (x=0..sx-1) 的线索（印在 ±X 面上）
  // clues.y[x][z] = 沿 Y 轴 (y=0..sy-1) 的线索（印在 ±Y 面上）
  // clues.z[x][y] = 沿 Z 轴 (z=0..sz-1) 的线索（印在 ±Z 面上）
  function computeAllClues(puzzle) {
    var sx = puzzle.sx;
    var sy = puzzle.sy;
    var sz = puzzle.sz;
    var sol = puzzle.solution;

    var xClues = [];
    for (var y = 0; y < sy; y++) {
      xClues[y] = [];
      for (var z = 0; z < sz; z++) {
        var lineX = [];
        for (var x = 0; x < sx; x++) lineX.push(sol[x][y][z]);
        xClues[y][z] = computeLineClue(lineX);
      }
    }

    var yClues = [];
    for (var x2 = 0; x2 < sx; x2++) {
      yClues[x2] = [];
      for (var z2 = 0; z2 < sz; z2++) {
        var lineY = [];
        for (var y2 = 0; y2 < sy; y2++) lineY.push(sol[x2][y2][z2]);
        yClues[x2][z2] = computeLineClue(lineY);
      }
    }

    var zClues = [];
    for (var x3 = 0; x3 < sx; x3++) {
      zClues[x3] = [];
      for (var y3 = 0; y3 < sy; y3++) {
        var lineZ = [];
        for (var z3 = 0; z3 < sz; z3++) lineZ.push(sol[x3][y3][z3]);
        zClues[x3][y3] = computeLineClue(lineZ);
      }
    }

    return { x: xClues, y: yClues, z: zClues };
  }

  // 检查某条线上的所有块是否已被完全解决（无 UNKNOWN 残留）
  function isLineResolved(puzzle, grid, axis, i1, i2) {
    if (axis === "x") {
      for (var x = 0; x < puzzle.sx; x++) {
        if (grid[x][i1][i2] === CELL_STATE.UNKNOWN) return false;
      }
      return true;
    }
    if (axis === "y") {
      for (var y = 0; y < puzzle.sy; y++) {
        if (grid[i1][y][i2] === CELL_STATE.UNKNOWN) return false;
      }
      return true;
    }
    for (var z = 0; z < puzzle.sz; z++) {
      if (grid[i1][i2][z] === CELL_STATE.UNKNOWN) return false;
    }
    return true;
  }

  // =========================================================================
  // 3. 雕刻状态机（铁凿 / 青笔 / 朱笔 + 5 颗心保护 + 残料自动清扫通关）
  // =========================================================================
  function createPuzzleState(puzzle) {
    var grid = [];
    for (var x = 0; x < puzzle.sx; x++) {
      grid[x] = [];
      for (var y = 0; y < puzzle.sy; y++) {
        grid[x][y] = [];
        for (var z = 0; z < puzzle.sz; z++) {
          grid[x][y][z] = CELL_STATE.UNKNOWN;
        }
      }
    }
    return {
      puzzleId: puzzle.id,
      level: puzzle.level,
      grid: grid,
      clues: computeAllClues(puzzle),
      hearts: 5,
      maxHearts: 5,
      mistakes: 0,
      paintedSolid: 0,
      brokenEmpty: 0,
      status: "playing", // playing | won | lost
      startedAt: Date.now(),
      finishedAt: 0,
      lastAction: null // { x, y, z, ok, tool, message }
    };
  }

  function cloneGrid(grid, sx, sy, sz) {
    var out = [];
    for (var x = 0; x < sx; x++) {
      out[x] = [];
      for (var y = 0; y < sy; y++) {
        out[x][y] = grid[x][y].slice();
      }
    }
    return out;
  }

  // tool: "chisel" | "blue" | "orange"
  function applyToolAction(puzzle, state, x, y, z, tool, infiniteHearts) {
    if (!puzzle || !state || state.status !== "playing") return state;
    if (x < 0 || x >= puzzle.sx || y < 0 || y >= puzzle.sy || z < 0 || z >= puzzle.sz) return state;

    var curCell = state.grid[x][y][z];
    if (curCell !== CELL_STATE.UNKNOWN) {
      return state; // 已敲除或已锁定涂色块不可重复操作
    }

    var truth = puzzle.solution[x][y][z]; // 0 | 1 | 2
    var nextGrid = cloneGrid(state.grid, puzzle.sx, puzzle.sy, puzzle.sz);
    var nextHearts = state.hearts;
    var nextMistakes = state.mistakes;
    var nextPainted = state.paintedSolid;
    var nextBroken = state.brokenEmpty;
    var ok = false;
    var msg = "";

    if (tool === "chisel") {
      if (truth === 0) {
        nextGrid[x][y][z] = CELL_STATE.BROKEN;
        nextBroken++;
        ok = true;
        msg = "凿去废料";
      } else {
        // 误敲有效块：扣心 + 自动护住并上正确色
        if (!infiniteHearts) nextHearts = Math.max(0, nextHearts - 1);
        nextMistakes++;
        nextGrid[x][y][z] = truth === 1 ? CELL_STATE.BLUE : CELL_STATE.ORANGE;
        nextPainted++;
        ok = false;
        msg = "误凿真骨！已自动以" + (truth === 1 ? "青蓝" : "朱橙") + "护住";
      }
    } else if (tool === "blue") {
      if (truth === 1) {
        nextGrid[x][y][z] = CELL_STATE.BLUE;
        nextPainted++;
        ok = true;
        msg = "青笔落定";
      } else {
        if (!infiniteHearts) nextHearts = Math.max(0, nextHearts - 1);
        nextMistakes++;
        if (truth === 0) {
          nextGrid[x][y][z] = CELL_STATE.BROKEN;
          nextBroken++;
          msg = "此格本为废料，已自动凿除";
        } else {
          nextGrid[x][y][z] = CELL_STATE.ORANGE;
          nextPainted++;
          msg = "色泽有误！此格应为朱橙，已自动修正";
        }
        ok = false;
      }
    } else if (tool === "orange") {
      if (truth === 2) {
        nextGrid[x][y][z] = CELL_STATE.ORANGE;
        nextPainted++;
        ok = true;
        msg = "朱笔落定";
      } else {
        if (!infiniteHearts) nextHearts = Math.max(0, nextHearts - 1);
        nextMistakes++;
        if (truth === 0) {
          nextGrid[x][y][z] = CELL_STATE.BROKEN;
          nextBroken++;
          msg = "此格本为废料，已自动凿除";
        } else {
          nextGrid[x][y][z] = CELL_STATE.BLUE;
          nextPainted++;
          msg = "色泽有误！此格应为青蓝，已自动修正";
        }
        ok = false;
      }
    }

    var nextStatus = "playing";
    var finishedAt = 0;

    if (!infiniteHearts && nextHearts <= 0) {
      nextStatus = "lost";
      finishedAt = Date.now();
    } else if (nextPainted >= puzzle.solidCount) {
      // 所有有效块均已涂色锁定：自动清扫剩余废料空位并宣告雕品落成！
      for (var ix = 0; ix < puzzle.sx; ix++) {
        for (var iy = 0; iy < puzzle.sy; iy++) {
          for (var iz = 0; iz < puzzle.sz; iz++) {
            if (nextGrid[ix][iy][iz] === CELL_STATE.UNKNOWN && puzzle.solution[ix][iy][iz] === 0) {
              nextGrid[ix][iy][iz] = CELL_STATE.BROKEN;
              nextBroken++;
            }
          }
        }
      }
      nextStatus = "won";
      finishedAt = Date.now();
      msg = "雕品落成！";
    }

    return Object.assign({}, state, {
      grid: nextGrid,
      hearts: nextHearts,
      mistakes: nextMistakes,
      paintedSolid: nextPainted,
      brokenEmpty: nextBroken,
      status: nextStatus,
      finishedAt: finishedAt,
      lastAction: { x: x, y: y, z: z, ok: ok, tool: tool, message: msg }
    });
  }

  // =========================================================================
  // 4. 智能单步提示器（优先找 0 排废料或满数排必涂格）
  // =========================================================================
  function getSmartHint(puzzle, state) {
    if (!puzzle || !state || state.status !== "playing") return null;
    var clues = state.clues;
    var grid = state.grid;

    // 1. 优先找线索为 0 的整空排中的未敲块
    for (var x = 0; x < puzzle.sx; x++) {
      for (var y = 0; y < puzzle.sy; y++) {
        for (var z = 0; z < puzzle.sz; z++) {
          if (grid[x][y][z] !== CELL_STATE.UNKNOWN) continue;
          if (clues.x[y][z].isZero || clues.y[x][z].isZero || clues.z[x][y].isZero) {
            return {
              x: x,
              y: y,
              z: z,
              recommendedTool: "chisel",
              reason: "此格所在行列线索为 0，整排皆废料，请用【铁凿】敲除！"
            };
          }
        }
      }
    }

    // 2. 次优找满数单色排的未涂块
    for (var x2 = 0; x2 < puzzle.sx; x2++) {
      for (var y2 = 0; y2 < puzzle.sy; y2++) {
        for (var z2 = 0; z2 < puzzle.sz; z2++) {
          if (grid[x2][y2][z2] !== CELL_STATE.UNKNOWN) continue;
          var cx = clues.x[y2][z2];
          var cy = clues.y[x2][z2];
          var cz = clues.z[x2][y2];
          var isFullBlue =
            (cx.blue.count === puzzle.sx) || (cy.blue.count === puzzle.sy) || (cz.blue.count === puzzle.sz);
          var isFullOrange =
            (cx.orange.count === puzzle.sx) || (cy.orange.count === puzzle.sy) || (cz.orange.count === puzzle.sz);
          if (isFullBlue) {
            return { x: x2, y: y2, z: z2, recommendedTool: "blue", reason: "此格所在排为满数青蓝，请用【青笔】锁定！" };
          }
          if (isFullOrange) {
            return { x: x2, y: y2, z: z2, recommendedTool: "orange", reason: "此格所在排为满数朱橙，请用【朱笔】锁定！" };
          }
        }
      }
    }

    // 3. 兜底返回第一个尚未处理的有效块（优先有效块推进轮廓）
    for (var x3 = 0; x3 < puzzle.sx; x3++) {
      for (var y3 = 0; y3 < puzzle.sy; y3++) {
        for (var z3 = 0; z3 < puzzle.sz; z3++) {
          if (grid[x3][y3][z3] !== CELL_STATE.UNKNOWN) continue;
          var t = puzzle.solution[x3][y3][z3];
          if (t === 1 || t === 2) {
            return {
              x: x3,
              y: y3,
              z: z3,
              recommendedTool: t === 1 ? "blue" : "orange",
              reason: "此处为雕品真骨，请用【" + (t === 1 ? "青笔" : "朱笔") + "】上色锁定！"
            };
          }
        }
      }
    }
    return null;
  }

  // =========================================================================
  // 5. 星级评定、金库赏金与珍玩陈列柜存档
  // =========================================================================
  function computeStars(mistakes) {
    if (mistakes === 0) return 3;
    if (mistakes <= 2) return 2;
    return 1;
  }

  function loadArchive() {
    var def = { maxUnlocked: 1, cleared: {} }; // cleared[puzzleId] = { stars, bestSec, clearedAt }
    try {
      if (typeof localStorage === "undefined") return def;
      var raw = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || "null");
      if (!raw || typeof raw !== "object") return def;
      return {
        maxUnlocked: Math.max(1, Number(raw.maxUnlocked) || 1),
        cleared: raw.cleared && typeof raw.cleared === "object" ? raw.cleared : {}
      };
    } catch (_) {
      return def;
    }
  }

  function saveClearResult(prevArchive, puzzle, mistakes, elapsedSec) {
    var base = prevArchive ? JSON.parse(JSON.stringify(prevArchive)) : { maxUnlocked: 1, cleared: {} };
    var oldRec = base.cleared[puzzle.id];
    var isFirstClear = !oldRec;
    var stars = computeStars(mistakes);
    var sec = Math.max(1, Math.round(elapsedSec || 1));

    base.cleared[puzzle.id] = {
      stars: Math.max(stars, (oldRec && oldRec.stars) || 0),
      bestSec: oldRec && oldRec.bestSec ? Math.min(oldRec.bestSec, sec) : sec,
      clearedAt: Date.now()
    };
    base.maxUnlocked = Math.max(base.maxUnlocked || 1, puzzle.level + 1);

    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(base));
      }
    } catch (_) {}

    var coins = isFirstClear ? puzzle.reward : Math.max(4, Math.floor(puzzle.reward * 0.25)) + (oldRec && stars > oldRec.stars ? 5 : 0);
    return {
      archive: base,
      stars: stars,
      isFirstClear: isFirstClear,
      coins: coins
    };
  }

  return {
    VERSION: "1.0.0",
    CELL_STATE: CELL_STATE,
    CHAPTERS: CHAPTERS,
    PUZZLES: PUZZLES,
    getPuzzleByLevel: getPuzzleByLevel,
    generateEndlessPuzzle: generateEndlessPuzzle,
    computeLineClue: computeLineClue,
    computeAllClues: computeAllClues,
    isLineResolved: isLineResolved,
    createPuzzleState: createPuzzleState,
    applyToolAction: applyToolAction,
    getSmartHint: getSmartHint,
    computeStars: computeStars,
    loadArchive: loadArchive,
    saveClearResult: saveClearResult
  };
});

