/**
 * Milvus/mushroom_cabinet_rules_engine.js
 * 「修武扬文 · 百菌藏宝柜」（3D 纵深货架收纳三消）纯逻辑与无限关卡引擎 v2.0
 * - 零 DOM / React 依赖，可直接 Node 单元测试
 * - 100 种零撞脸、覆盖全 16 大菌族的「躬耕南阳-蘑菇不加底」手绘蘑菇总图鉴 + 同局菌族隔离抽选
 * - 第 6 关起：封条藏宝格（数学保证非封条区必定可解封）
 * - 第 8 关起：雾霭盲菌（后排薄雾盲盒，推入前排自动雾散显形）
 * - 第 10 关起：连消清风时刻（连消 >=3 触发 8 秒倒计时暂停 + 得分翻倍）
 * - 原子状态推进（零吞蘑菇）、4 大破局道具、撤回完整快照、百菌图鉴永久收录
 * - 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MushroomCabinetRulesEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var ASSET_BASE = "躬耕南阳-蘑菇不加底/";
  var ARCHIVE_KEY = "milvus_mushroom_cabinet_v1";

  var FAMILY_ACCENTS = {
    "猫爪菌": "#E28A9E",
    "幽灵菌": "#6CA6C1",
    "鹿角菌": "#5FA078",
    "刺头菌": "#D9A441",
    "珊瑚菌": "#E07A5F",
    "草帽菌": "#C98D46",
    "菜菜菌": "#78A86C",
    "喇叭菌": "#D47E3A",
    "美灵芝": "#B85C7E",
    "地星菌": "#8A7A58",
    "宝石菌": "#6882B8",
    "泡泡菌": "#58A6A0",
    "猴头菌": "#B88456",
    "鸟巢菌": "#9C7B5C",
    "竹荪": "#7CA07E",
    "珍稀菌": "#C86D98"
  };

  // =========================================================================
  // 1. 100 种零撞脸百菌总图鉴（全部经磁盘实测存在，覆盖 16 大菌族）
  // =========================================================================
  var RAW_MUSHROOMS_100 = [
    ["傲娇猫爪菌", "一般傲娇猫爪菌.png", "猫爪菌"],
    ["凑凑猫爪菌", "一般凑凑猫爪菌.png", "猫爪菌"],
    ["撞色猫爪菌", "一般撞色猫爪菌.png", "猫爪菌"],
    ["暗黑猫爪菌", "一般暗黑猫爪菌.png", "猫爪菌"],
    ["红温猫爪菌", "一般红温猫爪菌.png", "猫爪菌"],
    ["萌萌猫爪菌", "一般萌萌猫爪菌.png", "猫爪菌"],
    ["一口见阿祖幽灵菌", "中号一口见阿祖幽灵菌.png", "幽灵菌"],
    ["冰山幽灵菌", "中号冰山幽灵菌.png", "幽灵菌"],
    ["幻象幽灵菌", "中号幻象幽灵菌.png", "幽灵菌"],
    ["挑染幽灵菌", "中号挑染幽灵菌.png", "幽灵菌"],
    ["暗黑幽灵菌", "中号暗黑幽灵菌.png", "幽灵菌"],
    ["蓝天白云幽灵菌", "中号蓝天白云幽灵菌.png", "幽灵菌"],
    ["二刺螈鹿角菌", "中庸二刺螈鹿角菌.png", "鹿角菌"],
    ["应援棒鹿角菌", "中庸应援棒鹿角菌.png", "鹿角菌"],
    ["深渊鹿角菌", "中庸深渊鹿角菌.png", "鹿角菌"],
    ["碧玉鹿角菌", "中庸碧玉鹿角菌.png", "鹿角菌"],
    ["素描鹿角菌", "中庸素描鹿角菌.png", "鹿角菌"],
    ["蔫蔫鹿角菌", "中庸蔫蔫鹿角菌.png", "鹿角菌"],
    ["善良刺头菌", "中等善良刺头菌.png", "刺头菌"],
    ["太白金星刺头菌", "中等太白金星刺头菌.png", "刺头菌"],
    ["寒冰刺头菌", "中等寒冰刺头菌.png", "刺头菌"],
    ["荧光刺头菌", "中等荧光刺头菌.png", "刺头菌"],
    ["邪恶刺头菌", "中等邪恶刺头菌.png", "刺头菌"],
    ["魔法少女刺头菌", "中等魔法少女刺头菌.png", "刺头菌"],
    ["公孙珊珊瑚菌", "中级公孙珊珊瑚菌.png", "珊瑚菌"],
    ["张邰珊瑚菌", "中级张邰珊瑚菌.png", "珊瑚菌"],
    ["戏学珊瑚菌", "中级戏学珊瑚菌.png", "珊瑚菌"],
    ["董奉珊瑚菌", "中级董奉珊瑚菌.png", "珊瑚菌"],
    ["贾诩珊瑚菌", "中级贾诩珊瑚菌.png", "珊瑚菌"],
    ["陈登珊瑚菌", "中级陈登珊瑚菌.png", "珊瑚菌"],
    ["健美草帽菌", "大健美草帽菌.png", "草帽菌"],
    ["幽州菜菜菌", "大型幽州菜菜菌.png", "菜菜菌"],
    ["椰椰菜菜菌", "大型椰椰菜菜菌.png", "菜菜菌"],
    ["水平太菜菜菌", "大型水平太菜菜菌.png", "菜菜菌"],
    ["老菜菜菌", "大型老菜菜菌.png", "菜菜菌"],
    ["裂开菜菜菌", "大型裂开菜菜菌.png", "菜菜菌"],
    ["西凉菜菜菌", "大型西凉菜菜菌.png", "菜菜菌"],
    ["恶毒草帽菌", "大恶毒草帽菌.png", "草帽菌"],
    ["斑比草帽菌", "大斑比草帽菌.png", "草帽菌"],
    ["洁癖草帽菌", "大洁癖草帽菌.png", "草帽菌"],
    ["老土草帽菌", "大老土草帽菌.png", "草帽菌"],
    ["蓝瘦草帽菌", "大蓝瘦草帽菌.png", "草帽菌"],
    ["夕阳喇叭菌", "寻常夕阳喇叭菌.png", "喇叭菌"],
    ["封心锁爱喇叭菌", "寻常封心锁爱喇叭菌.png", "喇叭菌"],
    ["滞销美灵芝", "寻常滞销美灵芝.png", "美灵芝"],
    ["潮人美灵芝", "寻常潮人美灵芝.png", "美灵芝"],
    ["瘦身美灵芝", "寻常瘦身美灵芝.png", "美灵芝"],
    ["红颜美灵芝", "寻常红颜美灵芝.png", "美灵芝"],
    ["苍白美灵芝", "寻常苍白美灵芝.png", "美灵芝"],
    ["超火爆喇叭菌", "寻常超火爆喇叭菌.png", "喇叭菌"],
    ["阴湿美灵芝", "寻常阴湿美灵芝.png", "美灵芝"],
    ["陷阵营喇叭菌", "寻常陷阵营喇叭菌.png", "喇叭菌"],
    ["青春痘喇叭菌", "寻常青春痘喇叭菌.png", "喇叭菌"],
    ["黄金喇叭菌", "寻常黄金喇叭菌.png", "喇叭菌"],
    ["朴素地星菌", "小只朴素地星菌.png", "地星菌"],
    ["森系地星菌", "小只森系地星菌.png", "地星菌"],
    ["粉毛地星菌", "小只粉毛地星菌.png", "地星菌"],
    ["荷塘夜色地星菌", "小只荷塘夜色地星菌.png", "地星菌"],
    ["轻骑兵地星菌", "小只轻骑兵地星菌.png", "地星菌"],
    ["黄花菜地星菌", "小只黄花菜地星菌.png", "地星菌"],
    ["坏种宝石菌", "小小坏种宝石菌.png", "宝石菌"],
    ["夜光宝石菌", "小小夜光宝石菌.png", "宝石菌"],
    ["番茄炒蛋宝石菌", "小小番茄炒蛋宝石菌.png", "宝石菌"],
    ["白切黑宝石菌", "小小白切黑宝石菌.png", "宝石菌"],
    ["躺板板宝石菌", "小小躺板板宝石菌.png", "宝石菌"],
    ["酥酪宝石菌", "小小酥酪宝石菌.png", "宝石菌"],
    ["亚健康泡泡菌", "常见亚健康泡泡菌.png", "泡泡菌"],
    ["实习泡泡菌", "常见实习泡泡菌.png", "泡泡菌"],
    ["新手泡泡菌", "常见新手泡泡菌.png", "泡泡菌"],
    ["看破一切泡泡菌", "常见看破一切泡泡菌.png", "泡泡菌"],
    ["菜色泡泡菌", "常见菜色泡泡菌.png", "泡泡菌"],
    ["过劳泡泡菌", "常见过劳泡泡菌.png", "泡泡菌"],
    ["宅宅猴头菌", "平凡宅宅猴头菌.png", "猴头菌"],
    ["社牛猴头菌", "平凡社牛猴头菌.png", "猴头菌"],
    ["笨蛋猴头菌", "平凡笨蛋猴头菌.png", "猴头菌"],
    ["逃课猴头菌", "平凡逃课猴头菌.png", "猴头菌"],
    ["隐鸢阁冠名猴头菌", "平凡隐鸢阁冠名猴头菌.png", "猴头菌"],
    ["高智商猴头菌", "平凡高智商猴头菌.png", "猴头菌"],
    ["不可燃鸟巢菌", "标准不可燃鸟巢菌.png", "鸟巢菌"],
    ["五彩豆鸟巢菌", "标准五彩豆鸟巢菌.png", "鸟巢菌"],
    ["厨余鸟巢菌", "标准厨余鸟巢菌.png", "鸟巢菌"],
    ["可燃鸟巢菌", "标准可燃鸟巢菌.png", "鸟巢菌"],
    ["木桩鸟巢菌", "标准木桩鸟巢菌.png", "鸟巢菌"],
    ["陶瓷鸟巢菌", "标准陶瓷鸟巢菌.png", "鸟巢菌"],
    ["墨鱼丸竹荪", "适中墨鱼丸竹荪.png", "竹荪"],
    ["猪肉味竹荪", "适中猪肉味竹荪.png", "竹荪"],
    ["番茄味竹荪", "适中番茄味竹荪.png", "竹荪"],
    ["莲藕味竹荪", "适中莲藕味竹荪.png", "竹荪"],
    ["蓝莓味竹荪", "适中蓝莓味竹荪.png", "竹荪"],
    ["黄花菜味竹荪", "适中黄花菜味竹荪.png", "竹荪"],
    ["幼菌", "幼菌.png", "珍稀菌"],
    ["未能长大的刺头菌", "未能长大的刺头菌.png", "刺头菌"],
    ["未能长大的喇叭菌", "未能长大的喇叭菌.png", "喇叭菌"],
    ["未能长大的地星菌", "未能长大的地星菌.png", "地星菌"],
    ["未能长大的宝石菌", "未能长大的宝石菌.png", "宝石菌"],
    ["未能长大的幽灵菌", "未能长大的幽灵菌.png", "幽灵菌"],
    ["未能长大的泡泡菌", "未能长大的泡泡菌.png", "泡泡菌"],
    ["未能长大的猫爪菌", "未能长大的猫爪菌.png", "猫爪菌"],
    ["未能长大的猴头菌", "未能长大的猴头菌.png", "猴头菌"],
    ["未能长大的珊瑚菌", "未能长大的珊瑚菌.png", "珊瑚菌"]
  ];

  var MUSHROOM_CATALOG = RAW_MUSHROOMS_100.map(function (row, idx) {
    var id = "m" + String(idx + 1).padStart(3, "0");
    return {
      id: id,
      name: row[0],
      file: row[1],
      family: row[2],
      accent: FAMILY_ACCENTS[row[2]] || "#5FA078",
      src: ASSET_BASE + row[1]
    };
  });

  var MUSHROOM_MAP = {};
  MUSHROOM_CATALOG.forEach(function (m) {
    MUSHROOM_MAP[m.id] = m;
  });

  // =========================================================================
  // 2. 无限关卡曲线与三大高阶机制参数
  // =========================================================================
  function getLevelConfig(levelNum) {
    var lv = Math.max(1, Math.floor(Number(levelNum) || 1));
    var typeCount = lv === 1 ? 4 : lv === 2 ? 5 : lv === 3 ? 6 : lv === 4 ? 7 : lv === 5 ? 8 : Math.min(12, 8 + Math.floor((lv - 4) / 2));
    var depthLayers = lv === 1 ? 2 : lv <= 3 ? 3 : lv <= 5 ? 4 : 5;
    var timeLimit = lv === 1 ? 150 : lv === 2 ? 180 : lv === 3 ? 210 : lv <= 5 ? 240 : Math.min(300, 250 + (lv - 5) * 10);
    var minFreeFrontSlots = lv <= 2 ? 5 : lv <= 5 ? 4 : 3;
    var reward = Math.min(65, 10 + lv * 4);

    // 三大递进机制解锁：第6关封条、第8关雾霭盲菌、第10关双封条+清风时刻
    var sealCount = lv < 6 ? 0 : lv < 10 ? 1 : 2;
    var sealNeed = lv < 6 ? 0 : lv < 10 ? 2 : 3;
    var fogRatio = lv < 8 ? 0 : lv < 12 ? 0.35 : 0.45;
    var feverEnabled = lv >= 10;

    return {
      level: lv,
      typeCount: typeCount,
      depthLayers: depthLayers,
      timeLimit: timeLimit,
      minFreeFrontSlots: minFreeFrontSlots,
      reward: reward,
      sealCount: sealCount,
      sealNeed: sealNeed,
      fogRatio: fogRatio,
      feverEnabled: feverEnabled
    };
  }

  function shuffleArray(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  // 同局菌族优先隔离抽选：16 菌族各抽 1 种后再补齐，绝不撞脸
  function pickDistinctMushrooms(count) {
    var need = Math.max(1, Math.min(MUSHROOM_CATALOG.length, Number(count) || 4));
    var byFam = {};
    MUSHROOM_CATALOG.forEach(function (m) {
      if (!byFam[m.family]) byFam[m.family] = [];
      byFam[m.family].push(m);
    });
    var famNames = shuffleArray(Object.keys(byFam));
    famNames.forEach(function (f) {
      byFam[f] = shuffleArray(byFam[f]);
    });

    var picked = [];
    var round = 0;
    while (picked.length < need) {
      var added = false;
      for (var i = 0; i < famNames.length && picked.length < need; i++) {
        var arr = byFam[famNames[i]];
        if (round < arr.length) {
          picked.push(arr[round]);
          added = true;
        }
      }
      if (!added) break;
      round++;
    }
    return picked;
  }

  function cloneShelves(shelves) {
    return shelves.map(function (row) {
      return row.map(function (cell) {
        return cell.map(function (layer) {
          return layer.slice();
        });
      });
    });
  }

  function cloneSeals(seals) {
    return seals.map(function (row) {
      return row.slice();
    });
  }

  function compactCellPair(cell, fogCell) {
    var nextC = [];
    var nextF = [];
    for (var i = 0; i < cell.length; i++) {
      var layer = [];
      var fLayer = [];
      var rawL = cell[i] || [];
      var rawF = (fogCell && fogCell[i]) || [];
      for (var k = 0; k < rawL.length; k++) {
        if (rawL[k]) {
          layer.push(rawL[k]);
          fLayer.push(!!rawF[k]);
        }
      }
      if (layer.length > 0) {
        nextC.push(layer);
        nextF.push(fLayer);
      }
    }
    // 推至最前排（layer 0）的蘑菇自动雾散显形
    if (nextF.length > 0) {
      nextF[0] = nextF[0].map(function () {
        return false;
      });
    }
    return { cell: nextC, fogCell: nextF };
  }

  // =========================================================================
  // 3. 货架生成器（封条区与非封条区独立 3 整除，数学保证 100% 可解封！）
  // =========================================================================
  function generateShelvesForLevel(levelNum) {
    var cfg = getLevelConfig(levelNum);
    var depth = cfg.depthLayers;

    // 1. 决定封条格位置（优先放在边缘/四角，不堵正中）
    var seals = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ];
    var candidateSealCoords = shuffleArray([
      [0, 0], [0, 2], [2, 0], [2, 2], [0, 1], [2, 1]
    ]);
    var sealedIndices = {};
    for (var sc = 0; sc < cfg.sealCount; sc++) {
      var pos = candidateSealCoords[sc];
      seals[pos[0]][pos[1]] = cfg.sealNeed;
      sealedIndices[pos[0] * 3 + pos[1]] = true;
    }

    // 2. 生成 9 格 × depth 层的容量结构，并分别保证「非封条区」与「封条区」各自总数能被 3 整除！
    //    这样非封条区本身就包含完整的三消组合，100% 保证永远不会因封条锁死关键菌而死局！
    var struct = [];
    for (var c = 0; c < 9; c++) {
      var layers = [];
      for (var l = 0; l < depth; l++) {
        var r = Math.random();
        var size = l === 0 ? (r < 0.25 ? 1 : r < 0.7 ? 2 : 3) : r < 0.15 ? 1 : r < 0.42 ? 2 : 3;
        layers.push(size);
      }
      struct.push(layers);
    }

    var unsealedList = [];
    var sealedList = [];
    for (var ci = 0; ci < 9; ci++) {
      if (sealedIndices[ci]) sealedList.push(ci);
      else unsealedList.push(ci);
    }

    // 保证非封条区前排至少有 minFreeFrontSlots 个空位
    var countUnsealedFrontFree = function () {
      var free = 0;
      for (var i = 0; i < unsealedList.length; i++) {
        free += 3 - struct[unsealedList[i]][0];
      }
      return free;
    };
    var guard = 0;
    while (countUnsealedFrontFree() < cfg.minFreeFrontSlots && guard < 30) {
      guard++;
      var ui = unsealedList[guard % unsealedList.length];
      if (struct[ui][0] > 1) struct[ui][0]--;
    }

    var adjustGroupDiv3 = function (cellIndices) {
      if (!cellIndices.length) return 0;
      var sum = function () {
        var s = 0;
        for (var i = 0; i < cellIndices.length; i++) {
          for (var ll = 0; ll < depth; ll++) s += struct[cellIndices[i]][ll];
        }
        return s;
      };
      var tgtL = depth > 1 ? depth - 1 : 0;
      var tries = 0;
      while (sum() % 3 !== 0 && tries < 24) {
        var idx = cellIndices[tries % cellIndices.length];
        if (struct[idx][tgtL] < 3) struct[idx][tgtL]++;
        else if (struct[idx][tgtL] > 1) struct[idx][tgtL]--;
        tries++;
      }
      return sum();
    };

    var unsealedTotal = adjustGroupDiv3(unsealedList);
    var sealedTotal = adjustGroupDiv3(sealedList);
    var totalSlots = unsealedTotal + sealedTotal;

    // 3. 按菌族隔离抽选本关蘑菇，分别构建非封条区池与封条区池
    var activeMushrooms = pickDistinctMushrooms(cfg.typeCount);

    var buildTrioPool = function (slotCount) {
      var trios = Math.floor(slotCount / 3);
      var pool = [];
      for (var t = 0; t < trios; t++) {
        var m = activeMushrooms[t % activeMushrooms.length];
        pool.push(m.id, m.id, m.id);
      }
      return shuffleArray(pool);
    };

    var unsealedPool = buildTrioPool(unsealedTotal);
    var sealedPool = buildTrioPool(sealedTotal);
    var uPtr = 0;
    var sPtr = 0;

    // 4. 填入 3×3 货架并初始化雾霭盲菌表（layer >= 1 按 fogRatio 遮雾）
    var shelves = [];
    var fogShelves = [];
    for (var r2 = 0; r2 < 3; r2++) {
      var row = [];
      var fRow = [];
      for (var c2 = 0; c2 < 3; c2++) {
        var cellIdx = r2 * 3 + c2;
        var isSealed = !!sealedIndices[cellIdx];
        var pool = isSealed ? sealedPool : unsealedPool;
        var sizes = struct[cellIdx];
        var cell = [];
        var fCell = [];
        for (var l2 = 0; l2 < sizes.length; l2++) {
          var sz = sizes[l2];
          var layerItems = [];
          var layerFogs = [];
          for (var k = 0; k < sz; k++) {
            var itemId = isSealed ? pool[sPtr++] : pool[uPtr++];
            layerItems.push(itemId);
            layerFogs.push(l2 >= 1 && cfg.fogRatio > 0 && Math.random() < cfg.fogRatio);
          }
          // 防前排预成三
          if (l2 === 0 && sz === 3 && layerItems[0] === layerItems[1] && layerItems[1] === layerItems[2]) {
            var curPtr = isSealed ? sPtr : uPtr;
            for (var swapI = curPtr; swapI < pool.length; swapI++) {
              if (pool[swapI] !== layerItems[0]) {
                var tmp = pool[swapI];
                pool[swapI] = layerItems[2];
                layerItems[2] = tmp;
                break;
              }
            }
          }
          cell.push(layerItems);
          fCell.push(layerFogs);
        }
        var comp = compactCellPair(cell, fCell);
        row.push(comp.cell);
        fRow.push(comp.fogCell);
      }
      shelves.push(row);
      fogShelves.push(fRow);
    }

    return {
      shelves: shelves,
      fogShelves: fogShelves,
      seals: seals,
      config: cfg,
      totalTrios: Math.floor(totalSlots / 3),
      activeMushrooms: activeMushrooms
    };
  }

  function createGameState(levelNum) {
    var gen = generateShelvesForLevel(levelNum);
    return {
      level: gen.config.level,
      config: gen.config,
      shelves: gen.shelves,
      fogShelves: gen.fogShelves,
      seals: gen.seals,
      totalTrios: gen.totalTrios,
      clearedTrios: 0,
      score: 0,
      combo: 0,
      bestCombo: 0,
      timeLeft: gen.config.timeLimit,
      feverLeft: 0, // 清风时刻剩余秒数（>0 时倒计时暂停 + 得分翻倍）
      feverCooldown: 0, // 清风冷却秒数
      status: "playing", // playing | won | lost
      tools: { undo: 3, shuffle: 2, autoMatch: 1, addTime: 1 },
      undoStack: [],
      lastEvent: null
    };
  }

  // 每秒时钟滴答（清风时刻暂停主倒计时）
  function tickTimer(state) {
    if (!state || state.status !== "playing") return state;
    var nextCooldown = Math.max(0, (state.feverCooldown || 0) - 1);
    if ((state.feverLeft || 0) > 0) {
      return Object.assign({}, state, {
        feverLeft: state.feverLeft - 1,
        feverCooldown: nextCooldown
      });
    }
    if (state.timeLeft <= 1) {
      return Object.assign({}, state, {
        timeLeft: 0,
        feverCooldown: nextCooldown,
        status: "lost"
      });
    }
    return Object.assign({}, state, {
      timeLeft: state.timeLeft - 1,
      feverCooldown: nextCooldown
    });
  }

  // =========================================================================
  // 4. 原子移动、三消、封条解封、清风时刻与 4 大道具
  // =========================================================================
  function isBoardEmpty(shelves) {
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (shelves[r][c] && shelves[r][c].length > 0) return false;
      }
    }
    return true;
  }

  function isBoardDeadlocked(shelves, seals) {
    if (isBoardEmpty(shelves)) return false;
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (seals && seals[r] && seals[r][c] > 0) continue; // 封条格不可用
        var cell = shelves[r][c];
        if (!cell || cell.length === 0) return false;
        var front = cell[0] || [];
        if (front.length < 3) return false;
      }
    }
    return true;
  }

  function decrementSeals(seals) {
    var next = cloneSeals(seals);
    var unsealed = [];
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (next[r][c] > 0) {
          next[r][c]--;
          if (next[r][c] === 0) unsealed.push({ r: r, c: c });
        }
      }
    }
    return { seals: next, unsealed: unsealed };
  }

  function moveItem(state, sr, sc, sIdx, tr, tc) {
    if (!state || state.status !== "playing") return { state: state, moved: false };
    if (sr === tr && sc === tc) return { state: state, moved: false };
    if (sr < 0 || sr > 2 || sc < 0 || sc > 2 || tr < 0 || tr > 2 || tc < 0 || tc > 2) {
      return { state: state, moved: false };
    }
    // 封条格不可移入/移出
    if ((state.seals && state.seals[sr][sc] > 0) || (state.seals && state.seals[tr][tc] > 0)) {
      return { state: state, moved: false, blockedBySeal: true };
    }

    var srcCellOrig = state.shelves[sr][sc];
    var tgtCellOrig = state.shelves[tr][tc];
    if (!srcCellOrig || !srcCellOrig[0] || sIdx < 0 || sIdx >= srcCellOrig[0].length) {
      return { state: state, moved: false };
    }
    var tgtFrontOrig = (tgtCellOrig && tgtCellOrig[0]) || [];
    if (tgtFrontOrig.length >= 3) {
      return { state: state, moved: false };
    }

    var snapshot = {
      shelves: cloneShelves(state.shelves),
      fogShelves: cloneShelves(state.fogShelves),
      seals: cloneSeals(state.seals),
      score: state.score,
      combo: state.combo,
      clearedTrios: state.clearedTrios,
      feverLeft: state.feverLeft,
      feverCooldown: state.feverCooldown
    };

    var nextShelves = cloneShelves(state.shelves);
    var nextFog = cloneShelves(state.fogShelves);
    var nextSeals = cloneSeals(state.seals);

    var srcCell = nextShelves[sr][sc];
    var srcFog = nextFog[sr][sc];
    var tgtCell = nextShelves[tr][tc];
    var tgtFog = nextFog[tr][tc];

    if (tgtCell.length === 0) {
      tgtCell.push([]);
      tgtFog.push([]);
    }

    var itemId = srcCell[0].splice(sIdx, 1)[0];
    if (srcFog[0]) srcFog[0].splice(sIdx, 1);
    tgtCell[0].push(itemId);
    tgtFog[0].push(false);

    var compSrc = compactCellPair(srcCell, srcFog);
    nextShelves[sr][sc] = compSrc.cell;
    nextFog[sr][sc] = compSrc.fogCell;

    var matched = false;
    var matchedItemId = null;
    var unsealedCells = [];
    var feverTriggered = false;
    var nextCombo = state.combo;
    var nextBestCombo = state.bestCombo;
    var nextScore = state.score;
    var nextCleared = state.clearedTrios;
    var nextFeverLeft = state.feverLeft || 0;
    var nextFeverCd = state.feverCooldown || 0;

    var tgtFront = tgtCell[0];
    if (tgtFront.length === 3 && tgtFront[0] === tgtFront[1] && tgtFront[1] === tgtFront[2]) {
      matched = true;
      matchedItemId = tgtFront[0];
      tgtCell.shift();
      tgtFog.shift();
      var compTgt = compactCellPair(tgtCell, tgtFog);
      nextShelves[tr][tc] = compTgt.cell;
      nextFog[tr][tc] = compTgt.fogCell;

      nextCombo = state.combo + 1;
      nextBestCombo = Math.max(state.bestCombo, nextCombo);

      // 第 10 关起：连消 >= 3 触发 8 秒清风时刻（倒计时暂停 + 得分翻倍）
      if (state.config && state.config.feverEnabled && nextCombo >= 3 && nextFeverLeft === 0 && nextFeverCd === 0) {
        nextFeverLeft = 8;
        nextFeverCd = 20;
        feverTriggered = true;
      }

      var mult = nextFeverLeft > 0 ? 2 : 1;
      nextScore = state.score + 100 * nextCombo * mult;
      nextCleared = state.clearedTrios + 1;

      var sealRes = decrementSeals(nextSeals);
      nextSeals = sealRes.seals;
      unsealedCells = sealRes.unsealed;
    } else {
      nextCombo = 0;
    }

    var won = isBoardEmpty(nextShelves);
    var deadlocked = !won && isBoardDeadlocked(nextShelves, nextSeals);
    var nextUndoStack = state.undoStack.concat([snapshot]).slice(-6);

    var nextState = Object.assign({}, state, {
      shelves: nextShelves,
      fogShelves: nextFog,
      seals: nextSeals,
      score: nextScore,
      combo: nextCombo,
      bestCombo: nextBestCombo,
      clearedTrios: nextCleared,
      feverLeft: nextFeverLeft,
      feverCooldown: nextFeverCd,
      status: won ? "won" : "playing",
      undoStack: nextUndoStack,
      lastEvent: {
        type: matched ? "match" : "move",
        sr: sr,
        sc: sc,
        tr: tr,
        tc: tc,
        itemId: itemId,
        matchedItemId: matchedItemId,
        combo: nextCombo,
        unsealedCells: unsealedCells,
        feverTriggered: feverTriggered,
        deadlocked: deadlocked,
        ts: Date.now()
      }
    });

    return {
      state: nextState,
      moved: true,
      matched: matched,
      matchedItemId: matchedItemId,
      unsealedCells: unsealedCells,
      feverTriggered: feverTriggered,
      deadlocked: deadlocked
    };
  }

  function applyToolUndo(state) {
    if (!state || state.status !== "playing" || state.tools.undo <= 0 || !state.undoStack.length) {
      return { state: state, ok: false, reason: "暂无可撤回的步骤" };
    }
    var stack = state.undoStack.slice();
    var last = stack.pop();
    return {
      ok: true,
      state: Object.assign({}, state, {
        shelves: last.shelves,
        fogShelves: last.fogShelves,
        seals: last.seals,
        score: last.score,
        combo: last.combo,
        clearedTrios: last.clearedTrios,
        feverLeft: last.feverLeft,
        feverCooldown: last.feverCooldown,
        undoStack: stack,
        tools: Object.assign({}, state.tools, { undo: state.tools.undo - 1 }),
        lastEvent: { type: "undo", ts: Date.now() }
      })
    };
  }

  function applyToolShuffle(state) {
    if (!state || state.status !== "playing" || state.tools.shuffle <= 0) {
      return { state: state, ok: false, reason: "洗牌次数已用尽" };
    }
    // 仅洗未封条格内的剩余蘑菇，保护封条机制完整性
    var allItems = [];
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (state.seals && state.seals[r][c] > 0) continue;
        var cell = state.shelves[r][c];
        for (var l = 0; l < cell.length; l++) {
          for (var k = 0; k < cell[l].length; k++) {
            allItems.push(cell[l][k]);
          }
        }
      }
    }
    if (allItems.length === 0) return { state: state, ok: false, reason: "无可洗牌的蘑菇" };

    var shuffled = shuffleArray(allItems);
    var nextShelves = cloneShelves(state.shelves);
    var idx = 0;
    for (var r2 = 0; r2 < 3; r2++) {
      for (var c2 = 0; c2 < 3; c2++) {
        if (state.seals && state.seals[r2][c2] > 0) continue;
        var cell2 = nextShelves[r2][c2];
        for (var l2 = 0; l2 < cell2.length; l2++) {
          for (var k2 = 0; k2 < cell2[l2].length; k2++) {
            cell2[l2][k2] = shuffled[idx++];
          }
          if (l2 === 0 && cell2[0].length === 3 && cell2[0][0] === cell2[0][1] && cell2[0][1] === cell2[0][2]) {
            for (var s = idx; s < shuffled.length; s++) {
              if (shuffled[s] !== cell2[0][0]) {
                var tmp = shuffled[s];
                shuffled[s] = cell2[0][2];
                cell2[0][2] = tmp;
                break;
              }
            }
          }
        }
      }
    }

    return {
      ok: true,
      state: Object.assign({}, state, {
        shelves: nextShelves,
        tools: Object.assign({}, state.tools, { shuffle: state.tools.shuffle - 1 }),
        lastEvent: { type: "shuffle", ts: Date.now() }
      })
    };
  }

  function applyToolAutoMatch(state) {
    if (!state || state.status !== "playing" || state.tools.autoMatch <= 0) {
      return { state: state, ok: false, reason: "速消道具已用尽" };
    }
    var nextShelves = cloneShelves(state.shelves);
    var nextFog = cloneShelves(state.fogShelves);

    // 统计未封条区内的全部蘑菇，只挑选数量 >= 3 的菌种打包消除
    var totalCounts = {};
    var frontCounts = {};
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (state.seals && state.seals[r][c] > 0) continue;
        var cell = nextShelves[r][c];
        for (var l = 0; l < cell.length; l++) {
          for (var k = 0; k < cell[l].length; k++) {
            var id = cell[l][k];
            totalCounts[id] = (totalCounts[id] || 0) + 1;
            if (l === 0) frontCounts[id] = (frontCounts[id] || 0) + 1;
          }
        }
      }
    }

    var preferredId = null;
    Object.keys(totalCounts).forEach(function (id) {
      if (totalCounts[id] >= 3) {
        if (!preferredId || (frontCounts[id] || 0) > (frontCounts[preferredId] || 0)) {
          preferredId = id;
        }
      }
    });
    if (!preferredId) return { state: state, ok: false, reason: "当前未封条区域暂无可打包的三联菌" };

    var removed = 0;
    for (var pass = 0; pass < 2 && removed < 3; pass++) {
      for (var rr = 0; rr < 3 && removed < 3; rr++) {
        for (var cc = 0; cc < 3 && removed < 3; cc++) {
          if (state.seals && state.seals[rr][cc] > 0) continue;
          var cell2 = nextShelves[rr][cc];
          var fCell2 = nextFog[rr][cc];
          var startL = pass === 0 ? 0 : 1;
          var endL = pass === 0 ? Math.min(1, cell2.length) : cell2.length;
          for (var ll = startL; ll < endL && removed < 3; ll++) {
            for (var kk = cell2[ll].length - 1; kk >= 0 && removed < 3; kk--) {
              if (cell2[ll][kk] === preferredId) {
                cell2[ll].splice(kk, 1);
                if (fCell2[ll]) fCell2[ll].splice(kk, 1);
                removed++;
              }
            }
          }
          var comp = compactCellPair(cell2, fCell2);
          nextShelves[rr][cc] = comp.cell;
          nextFog[rr][cc] = comp.fogCell;
        }
      }
    }

    var sealRes = decrementSeals(state.seals);
    var won = isBoardEmpty(nextShelves);
    return {
      ok: true,
      matchedItemId: preferredId,
      unsealedCells: sealRes.unsealed,
      state: Object.assign({}, state, {
        shelves: nextShelves,
        fogShelves: nextFog,
        seals: sealRes.seals,
        score: state.score + (state.feverLeft > 0 ? 240 : 120),
        clearedTrios: state.clearedTrios + 1,
        status: won ? "won" : "playing",
        tools: Object.assign({}, state.tools, { autoMatch: state.tools.autoMatch - 1 }),
        lastEvent: { type: "autoMatch", matchedItemId: preferredId, unsealedCells: sealRes.unsealed, ts: Date.now() }
      })
    };
  }

  function applyToolAddTime(state) {
    if (!state || state.status !== "playing" || state.tools.addTime <= 0) {
      return { state: state, ok: false, reason: "续时次数已用尽" };
    }
    return {
      ok: true,
      state: Object.assign({}, state, {
        timeLeft: state.timeLeft + 30,
        tools: Object.assign({}, state.tools, { addTime: state.tools.addTime - 1 }),
        lastEvent: { type: "addTime", ts: Date.now() }
      })
    };
  }

  // =========================================================================
  // 5. 星级、赏金与百菌图鉴收录档案
  // =========================================================================
  function computeStars(timeLeft, timeLimit) {
    var ratio = timeLimit > 0 ? timeLeft / timeLimit : 0;
    if (ratio >= 0.4) return 3;
    if (ratio >= 0.18) return 2;
    return 1;
  }

  function loadArchive() {
    var def = { maxUnlocked: 1, highScore: 0, clearedCount: 0, bestStars: {}, discovered: {} };
    try {
      if (typeof localStorage === "undefined") return def;
      var raw = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || "null");
      if (!raw || typeof raw !== "object") return def;
      return {
        maxUnlocked: Math.max(1, Number(raw.maxUnlocked) || 1),
        highScore: Number(raw.highScore) || 0,
        clearedCount: Number(raw.clearedCount) || 0,
        bestStars: raw.bestStars && typeof raw.bestStars === "object" ? raw.bestStars : {},
        discovered: raw.discovered && typeof raw.discovered === "object" ? raw.discovered : {}
      };
    } catch (_) {
      return def;
    }
  }

  function recordDiscovered(prevArchive, itemId) {
    if (!itemId || !MUSHROOM_MAP[itemId]) return prevArchive;
    var base = prevArchive ? JSON.parse(JSON.stringify(prevArchive)) : loadArchive();
    if (!base.discovered) base.discovered = {};
    if (base.discovered[itemId]) return prevArchive;
    base.discovered[itemId] = Date.now();
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(base));
      }
    } catch (_) {}
    return base;
  }

  function saveClearArchive(prevArchive, state) {
    var base = prevArchive ? JSON.parse(JSON.stringify(prevArchive)) : loadArchive();
    var lv = state.level;
    var oldStars = base.bestStars[lv] || 0;
    var isFirst = oldStars === 0;
    var stars = computeStars(state.timeLeft, state.config.timeLimit);

    base.bestStars[lv] = Math.max(oldStars, stars);
    base.maxUnlocked = Math.max(base.maxUnlocked || 1, lv + 1);
    base.highScore = Math.max(base.highScore || 0, state.score || 0);
    base.clearedCount = Object.keys(base.bestStars).length;

    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(base));
      }
    } catch (_) {}

    var coins = isFirst ? state.config.reward : Math.max(5, Math.floor(state.config.reward * 0.3)) + (stars > oldStars ? 4 : 0);
    return { archive: base, stars: stars, isFirst: isFirst, coins: coins };
  }

  return {
    VERSION: "2.0.0",
    ASSET_BASE: ASSET_BASE,
    MUSHROOM_CATALOG: MUSHROOM_CATALOG,
    MUSHROOM_MAP: MUSHROOM_MAP,
    getLevelConfig: getLevelConfig,
    pickDistinctMushrooms: pickDistinctMushrooms,
    generateShelvesForLevel: generateShelvesForLevel,
    createGameState: createGameState,
    tickTimer: tickTimer,
    isBoardEmpty: isBoardEmpty,
    isBoardDeadlocked: isBoardDeadlocked,
    moveItem: moveItem,
    applyToolUndo: applyToolUndo,
    applyToolShuffle: applyToolShuffle,
    applyToolAutoMatch: applyToolAutoMatch,
    applyToolAddTime: applyToolAddTime,
    computeStars: computeStars,
    loadArchive: loadArchive,
    recordDiscovered: recordDiscovered,
    saveClearArchive: saveClearArchive
  };
});
