/**
 * Milvus/taixue_brain_rules_engine.js
 * 「修武扬文 · 太学策训」（对标 3DS 川岛博士魔鬼脑锻炼）纯逻辑与算法底座
 * - 零 DOM / React 依赖，可直接在 Node 环境下执行完整单元测试
 * - 涵盖 4 大核心工作记忆项目：魔鬼算筹 (calc) / 魔鬼符印 (shape) / 魔鬼覆杯 (cups) / 魔鬼方阵 (blocks)
 * - 动态 N-Back 升降级状态机、覆杯洗牌路径规划、14 日脑力成长档案、段位称号与金库赏金计算
 * - 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TaixueBrainRulesEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var ARCHIVE_STORAGE_KEY = "milvus_taixue_brain_archive_v1";

  // =========================================================================
  // 1. 四大特训项目元数据与四象符印定义
  // =========================================================================
  var MODES = [
    {
      id: "calc",
      name: "魔鬼算筹",
      sub: "N-Back 极限心算",
      desc: "边算新题边答 N 步前答案，单键盲打 0–9，把工作记忆压至极限。",
      accent: "#B84C2C",
      bg: "#FDF3EE",
      border: "#E6C6B8",
      type: "nback"
    },
    {
      id: "shape",
      name: "魔鬼符印",
      sub: "四象视觉 N-Back",
      desc: "青龙、朱雀、白虎、玄武依次闪现，延迟复现 N 步之前的符印。",
      accent: "#1F7A68",
      bg: "#EFF7F4",
      border: "#BBD9CE",
      type: "nback"
    },
    {
      id: "cups",
      name: "魔鬼覆杯",
      sub: "多珠三仙归洞",
      desc: "多盏青瓷茶杯高速交叉换位，停稳后依次指认所有藏珠茶盏。",
      accent: "#9E6A1C",
      bg: "#FCF7EA",
      border: "#E5D2A4",
      type: "cups"
    },
    {
      id: "blocks",
      name: "魔鬼方阵",
      sub: "空间宫格 N-Back",
      desc: "3×3 至 4×4 阵盘轮番亮格，默记并点出 N 步之前的亮格方位。",
      accent: "#2B5B84",
      bg: "#EFF5FA",
      border: "#BDD3E5",
      type: "nback"
    }
  ];

  var SHAPES = [
    { id: 0, key: "dragon", name: "青龙", color: "#1F7A68", bg: "#E7F5F1", border: "#9AD0C1" },
    { id: 1, key: "phoenix", name: "朱雀", color: "#C64B38", bg: "#FBECE9", border: "#E6ADA4" },
    { id: 2, key: "tiger", name: "白虎", color: "#B88324", bg: "#FBF4E4", border: "#E3C98D" },
    { id: 3, key: "tortoise", name: "玄武", color: "#2B5B84", bg: "#EBF3FA", border: "#A7C5DF" }
  ];

  var DURATIONS = [
    { id: "trial", seconds: 30, label: "30秒试炼", shortLabel: "30秒" },
    { id: "quick", seconds: 180, label: "3分钟速训", shortLabel: "3分钟" },
    { id: "standard", seconds: 300, label: "5分钟魔鬼", shortLabel: "5分钟" }
  ];

  // =========================================================================
  // 2. 动态难度阶梯配置（Lv.1 ~ Lv.9）
  // =========================================================================
  var NBACK_TIERS = [
    { level: 1, n: 1, fast: false, label: "1步前", itemMs: 3400, warmupMs: 1700, gridSize: 3 },
    { level: 2, n: 1, fast: true, label: "1步前 · 极速", itemMs: 2300, warmupMs: 1300, gridSize: 3 },
    { level: 3, n: 2, fast: false, label: "2步前", itemMs: 3600, warmupMs: 1800, gridSize: 3 },
    { level: 4, n: 2, fast: true, label: "2步前 · 极速", itemMs: 2500, warmupMs: 1400, gridSize: 3 },
    { level: 5, n: 3, fast: false, label: "3步前", itemMs: 3800, warmupMs: 1900, gridSize: 4 },
    { level: 6, n: 3, fast: true, label: "3步前 · 极速", itemMs: 2700, warmupMs: 1500, gridSize: 4 },
    { level: 7, n: 4, fast: false, label: "4步前", itemMs: 4000, warmupMs: 2000, gridSize: 4 },
    { level: 8, n: 4, fast: true, label: "4步前 · 极速", itemMs: 2900, warmupMs: 1600, gridSize: 4 },
    { level: 9, n: 5, fast: true, label: "5步前 · 鬼谷", itemMs: 3200, warmupMs: 1700, gridSize: 4 }
  ];

  var CUPS_TIERS = [
    { level: 1, cupCount: 3, ballCount: 1, swaps: 4, swapMs: 560, ordered: false, label: "3盏1珠" },
    { level: 2, cupCount: 3, ballCount: 2, swaps: 5, swapMs: 480, ordered: false, label: "3盏2珠" },
    { level: 3, cupCount: 4, ballCount: 2, swaps: 6, swapMs: 440, ordered: false, label: "4盏2珠" },
    { level: 4, cupCount: 4, ballCount: 2, swaps: 7, swapMs: 380, ordered: true, label: "4盏2珠 · 按序" },
    { level: 5, cupCount: 5, ballCount: 2, swaps: 8, swapMs: 350, ordered: true, label: "5盏2珠 · 按序" },
    { level: 6, cupCount: 5, ballCount: 3, swaps: 9, swapMs: 310, ordered: true, label: "5盏3珠 · 鬼谷" }
  ];

  function getTierConfig(modeId, level) {
    if (modeId === "cups") {
      var ci = Math.max(0, Math.min(CUPS_TIERS.length - 1, (Number(level) || 1) - 1));
      return CUPS_TIERS[ci];
    }
    var ni = Math.max(0, Math.min(NBACK_TIERS.length - 1, (Number(level) || 1) - 1));
    return NBACK_TIERS[ni];
  }

  function getMaxLevel(modeId) {
    return modeId === "cups" ? CUPS_TIERS.length : NBACK_TIERS.length;
  }

  // =========================================================================
  // 3. 题目生成器（保证手感和防连续重复）
  // =========================================================================
  function generateCalcQuestion(prevAnswer) {
    // 答案严格落在 0~9，支持手机端单键盲打
    for (var attempt = 0; attempt < 24; attempt++) {
      var isAdd = Math.random() < 0.56;
      var a, b, ans, expr;
      if (isAdd) {
        a = Math.floor(Math.random() * 9) + 1; // 1..9
        var maxB = 9 - a;
        if (maxB < 0) continue;
        b = Math.floor(Math.random() * (maxB + 1)); // 0..9-a
        if (b === 0 && Math.random() < 0.7) continue;
        ans = a + b;
        expr = a + " + " + b;
      } else {
        a = Math.floor(Math.random() * 9) + 1; // 1..9
        b = Math.floor(Math.random() * (a + 1)); // 0..a
        if (b === 0 && Math.random() < 0.7) continue;
        ans = a - b;
        expr = a + " - " + b;
      }
      if (ans >= 0 && ans <= 9 && (prevAnswer == null || ans !== prevAnswer || attempt > 15)) {
        return { expr: expr, answer: ans };
      }
    }
    return { expr: "3 + 4", answer: 7 };
  }

  function generateShapeQuestion(prevIds) {
    var recent = Array.isArray(prevIds) ? prevIds : [];
    var last1 = recent.length >= 1 ? recent[recent.length - 1] : -1;
    var last2 = recent.length >= 2 ? recent[recent.length - 2] : -1;
    for (var attempt = 0; attempt < 12; attempt++) {
      var id = Math.floor(Math.random() * SHAPES.length);
      if (id === last1 && id === last2) continue;
      return { shapeId: id, answer: id };
    }
    var fallback = (last1 + 1) % SHAPES.length;
    return { shapeId: fallback, answer: fallback };
  }

  function generateBlockQuestion(gridSize, prevCells) {
    var total = gridSize * gridSize;
    var recent = Array.isArray(prevCells) ? prevCells : [];
    var last1 = recent.length >= 1 ? recent[recent.length - 1] : -1;
    for (var attempt = 0; attempt < 16; attempt++) {
      var cellIdx = Math.floor(Math.random() * total);
      if (cellIdx === last1 && attempt < 10) continue;
      return {
        cellIdx: cellIdx,
        row: Math.floor(cellIdx / gridSize),
        col: cellIdx % gridSize,
        gridSize: gridSize,
        answer: cellIdx
      };
    }
    var fb = (last1 + 1) % total;
    return { cellIdx: fb, row: Math.floor(fb / gridSize), col: fb % gridSize, gridSize: gridSize, answer: fb };
  }

  function generateNBackItem(modeId, level, history) {
    var tier = getTierConfig(modeId, level);
    var hist = Array.isArray(history) ? history : [];
    if (modeId === "calc") {
      var prevAns = hist.length ? hist[hist.length - 1].answer : null;
      return generateCalcQuestion(prevAns);
    }
    if (modeId === "shape") {
      var prevShapes = hist.slice(-2).map(function (h) {
        return h.answer;
      });
      return generateShapeQuestion(prevShapes);
    }
    var prevCells = hist.slice(-2).map(function (h) {
      return h.answer;
    });
    return generateBlockQuestion(tier.gridSize || 3, prevCells);
  }

  // =========================================================================
  // 4. N-Back 实时状态机（含每 8 题小考动态升降级与过渡清队列）
  // =========================================================================
  var BLOCK_EVAL_SIZE = 8;

  function createNBackSession(modeId, startLevel) {
    var lv = Math.max(1, Math.min(getMaxLevel(modeId), Number(startLevel) || 1));
    var tier = getTierConfig(modeId, lv);
    var firstItem = generateNBackItem(modeId, lv, []);
    return {
      modeId: modeId,
      level: lv,
      peakLevel: lv,
      tier: tier,
      history: [firstItem],
      currentItem: firstItem,
      // 热身期：history.length <= tier.n（尚不足 N 步前可答）
      isWarmup: true,
      warmupIndex: 1,
      // 小考统计（每 8 题判定一次升降级）
      blockAnswered: 0,
      blockCorrect: 0,
      // 全场统计
      totalAnswered: 0,
      totalCorrect: 0,
      streak: 0,
      bestStreak: 0,
      lastFeedback: null, // null | { ok, expected, given, timeout }
      levelShift: null // null | { dir: "up"|"down"|"stay", fromLevel, toLevel, label }
    };
  }

  function advanceWarmupStep(session) {
    if (!session || !session.isWarmup) return session;
    var nextItem = generateNBackItem(session.modeId, session.level, session.history);
    var nextHist = session.history.concat([nextItem]);
    var stillWarmup = nextHist.length <= session.tier.n;
    return Object.assign({}, session, {
      history: nextHist,
      currentItem: nextItem,
      isWarmup: stillWarmup,
      warmupIndex: nextHist.length,
      lastFeedback: null,
      levelShift: null
    });
  }

  function getExpectedNBackAnswer(session) {
    if (!session || session.isWarmup) return null;
    var targetIdx = session.history.length - 1 - session.tier.n;
    if (targetIdx < 0 || !session.history[targetIdx]) return null;
    return session.history[targetIdx].answer;
  }

  function submitNBackAnswer(session, givenAnswer, isTimeout) {
    if (!session || session.isWarmup) return session;
    var expected = getExpectedNBackAnswer(session);
    var ok = !isTimeout && givenAnswer !== null && givenAnswer !== undefined && Number(givenAnswer) === Number(expected);

    var nextTotalAnswered = session.totalAnswered + 1;
    var nextTotalCorrect = session.totalCorrect + (ok ? 1 : 0);
    var nextStreak = ok ? session.streak + 1 : 0;
    var nextBestStreak = Math.max(session.bestStreak, nextStreak);
    var nextBlockAnswered = session.blockAnswered + 1;
    var nextBlockCorrect = session.blockCorrect + (ok ? 1 : 0);

    var maxLv = getMaxLevel(session.modeId);
    var nextLevel = session.level;
    var levelShift = null;

    // 满 8 题触发一次小考升降级判定
    if (nextBlockAnswered >= BLOCK_EVAL_SIZE) {
      var blockAcc = nextBlockCorrect / nextBlockAnswered;
      if (blockAcc >= 0.85 && session.level < maxLv) {
        nextLevel = session.level + 1;
        levelShift = {
          dir: "up",
          fromLevel: session.level,
          toLevel: nextLevel,
          label: getTierConfig(session.modeId, nextLevel).label
        };
      } else if (blockAcc <= 0.5 && session.level > 1) {
        nextLevel = session.level - 1;
        levelShift = {
          dir: "down",
          fromLevel: session.level,
          toLevel: nextLevel,
          label: getTierConfig(session.modeId, nextLevel).label
        };
      }
      nextBlockAnswered = 0;
      nextBlockCorrect = 0;
    }

    var nextPeak = Math.max(session.peakLevel, nextLevel);
    var nextTier = getTierConfig(session.modeId, nextLevel);
    var feedback = { ok: ok, expected: expected, given: isTimeout ? null : givenAnswer, timeout: !!isTimeout };

    // 若发生升降级，清空旧历史队列，用新 N 值重新开启热身，彻底防迷失
    if (levelShift) {
      var freshItem = generateNBackItem(session.modeId, nextLevel, []);
      return {
        modeId: session.modeId,
        level: nextLevel,
        peakLevel: nextPeak,
        tier: nextTier,
        history: [freshItem],
        currentItem: freshItem,
        isWarmup: true,
        warmupIndex: 1,
        blockAnswered: 0,
        blockCorrect: 0,
        totalAnswered: nextTotalAnswered,
        totalCorrect: nextTotalCorrect,
        streak: nextStreak,
        bestStreak: nextBestStreak,
        lastFeedback: feedback,
        levelShift: levelShift
      };
    }

    // 否则继续追加新题推进队列（保留最近 16 条即可防内存增长）
    var nextItem = generateNBackItem(session.modeId, nextLevel, session.history);
    var nextHist = session.history.concat([nextItem]);
    if (nextHist.length > 16) nextHist = nextHist.slice(nextHist.length - 16);

    return Object.assign({}, session, {
      level: nextLevel,
      peakLevel: nextPeak,
      tier: nextTier,
      history: nextHist,
      currentItem: nextItem,
      isWarmup: false,
      blockAnswered: nextBlockAnswered,
      blockCorrect: nextBlockCorrect,
      totalAnswered: nextTotalAnswered,
      totalCorrect: nextTotalCorrect,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      lastFeedback: feedback,
      levelShift: null
    });
  }

  // =========================================================================
  // 5. 魔鬼覆杯（多球三仙归洞）洗牌轨迹与校验引擎
  // =========================================================================
  function createCupsRound(level) {
    var tier = getTierConfig("cups", level);
    var cupCount = tier.cupCount;
    var ballCount = tier.ballCount;

    // 随机选出初始藏珠槽位，并赋予编号 1..ballCount
    var slots = [];
    for (var i = 0; i < cupCount; i++) slots.push(i);
    for (var s = slots.length - 1; s > 0; s--) {
      var r = Math.floor(Math.random() * (s + 1));
      var tmp = slots[s];
      slots[s] = slots[r];
      slots[r] = tmp;
    }

    // initialBalls[slotIdx] = 0(空) 或 1..ballCount(珠号)
    var cups = [];
    for (var c = 0; c < cupCount; c++) {
      cups.push({ cupId: c, slot: c, ballNum: 0 });
    }
    for (var b = 0; b < ballCount; b++) {
      cups[slots[b]].ballNum = b + 1;
    }

    // 生成不连续重复的交换步骤序列（每步交换两个槽位上的杯子）
    var swapPlan = [];
    var prevPairKey = "";
    for (var step = 0; step < tier.swaps; step++) {
      var a = 0;
      var d = 1;
      for (var tries = 0; tries < 20; tries++) {
        a = Math.floor(Math.random() * cupCount);
        d = Math.floor(Math.random() * cupCount);
        if (a === d) continue;
        var key = a < d ? a + "_" + d : d + "_" + a;
        if (key === prevPairKey && cupCount > 2) continue;
        prevPairKey = key;
        break;
      }
      swapPlan.push({ slotA: a, slotB: d, dir: step % 2 === 0 ? 1 : -1 });
    }

    // 计算洗牌结束后每个杯子的最终槽位
    var finalSlotOfCup = cups.map(function (c) {
      return c.slot;
    });
    for (var k = 0; k < swapPlan.length; k++) {
      var sw = swapPlan[k];
      var cupA = -1;
      var cupB = -1;
      for (var idx = 0; idx < finalSlotOfCup.length; idx++) {
        if (finalSlotOfCup[idx] === sw.slotA) cupA = idx;
        else if (finalSlotOfCup[idx] === sw.slotB) cupB = idx;
      }
      if (cupA >= 0 && cupB >= 0) {
        finalSlotOfCup[cupA] = sw.slotB;
        finalSlotOfCup[cupB] = sw.slotA;
      }
    }

    var finalCups = cups.map(function (c, idx) {
      return { cupId: c.cupId, startSlot: c.slot, finalSlot: finalSlotOfCup[idx], ballNum: c.ballNum };
    });

    return {
      level: tier.level,
      tier: tier,
      cups: finalCups,
      swapPlan: swapPlan
    };
  }

  function evaluateCupsPick(round, pickedCupIds) {
    if (!round || !Array.isArray(pickedCupIds)) return { ok: false, done: false };
    var need = round.tier.ballCount;
    var ordered = !!round.tier.ordered;

    for (var i = 0; i < pickedCupIds.length; i++) {
      var cid = pickedCupIds[i];
      var cup = round.cups.find(function (c) {
        return c.cupId === cid;
      });
      if (!cup || cup.ballNum <= 0) {
        return { ok: false, done: true, failedCupId: cid };
      }
      if (ordered && cup.ballNum !== i + 1) {
        return { ok: false, done: true, failedCupId: cid };
      }
    }

    if (pickedCupIds.length >= need) {
      return { ok: true, done: true };
    }
    return { ok: true, done: false };
  }

  // =========================================================================
  // 6. 段位称号、金库赏金计算与 14 日成长档案
  // =========================================================================
  function getRankTitle(peakLevel, modeId) {
    var lv = Number(peakLevel) || 1;
    if (modeId === "cups") {
      if (lv >= 6) return "太学宗师";
      if (lv >= 5) return "鬼谷奇才";
      if (lv >= 4) return "射策甲科";
      if (lv >= 3) return "明经弟子";
      if (lv >= 2) return "太学游士";
      return "白丁初学";
    }
    if (lv >= 8) return "太学宗师";
    if (lv >= 6) return "鬼谷奇才";
    if (lv >= 5) return "射策甲科";
    if (lv >= 3) return "明经弟子";
    if (lv >= 2) return "太学游士";
    return "白丁初学";
  }

  function calculateRewardCoins(peakLevel, accuracyPct, durationSec, totalAnswered) {
    if ((Number(totalAnswered) || 0) < 1) return 0;
    var lv = Math.max(1, Number(peakLevel) || 1);
    var acc = Math.max(0, Math.min(100, Number(accuracyPct) || 0));
    var durBonus = durationSec >= 300 ? 8 : durationSec >= 180 ? 4 : 0;
    return Math.min(60, Math.max(5, lv * 4 + Math.floor(acc / 12) + durBonus));
  }

  function getTodayKey(nowMs) {
    var d = new Date(nowMs || Date.now());
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function getDefaultArchive() {
    return {
      totalSessions: 0,
      bestByMode: { calc: 1, shape: 1, cups: 1, blocks: 1 },
      sessionsByMode: { calc: 0, shape: 0, cups: 0, blocks: 0 },
      bestStreak: 0,
      dailyLog: {} // { "YYYY-MM-DD": { count, maxLevel, bestAcc } }
    };
  }

  function loadArchive() {
    try {
      if (typeof localStorage === "undefined") return getDefaultArchive();
      var raw = JSON.parse(localStorage.getItem(ARCHIVE_STORAGE_KEY) || "null");
      if (!raw || typeof raw !== "object") return getDefaultArchive();
      var def = getDefaultArchive();
      return {
        totalSessions: Number(raw.totalSessions) || 0,
        bestByMode: Object.assign({}, def.bestByMode, raw.bestByMode || {}),
        sessionsByMode: Object.assign({}, def.sessionsByMode, raw.sessionsByMode || {}),
        bestStreak: Number(raw.bestStreak) || 0,
        dailyLog: raw.dailyLog && typeof raw.dailyLog === "object" ? raw.dailyLog : {}
      };
    } catch (_) {
      return getDefaultArchive();
    }
  }

  function recordSessionToArchive(prevArchive, result, nowMs) {
    var base = prevArchive ? JSON.parse(JSON.stringify(prevArchive)) : getDefaultArchive();
    var modeId = result.modeId || "calc";
    var peakLv = Math.max(1, Number(result.peakLevel) || 1);
    var acc = Math.max(0, Math.min(100, Math.round(Number(result.accuracyPct) || 0)));
    var streak = Math.max(0, Number(result.bestStreak) || 0);

    base.totalSessions = (base.totalSessions || 0) + 1;
    base.bestByMode[modeId] = Math.max(base.bestByMode[modeId] || 1, peakLv);
    base.sessionsByMode[modeId] = (base.sessionsByMode[modeId] || 0) + 1;
    base.bestStreak = Math.max(base.bestStreak || 0, streak);

    var dayKey = getTodayKey(nowMs);
    var prevDay = base.dailyLog[dayKey] || { count: 0, maxLevel: 0, bestAcc: 0 };
    base.dailyLog[dayKey] = {
      count: (prevDay.count || 0) + 1,
      maxLevel: Math.max(prevDay.maxLevel || 0, peakLv),
      bestAcc: Math.max(prevDay.bestAcc || 0, acc)
    };

    // 仅保留最近 30 天，防止 localStorage 膨胀
    var keys = Object.keys(base.dailyLog).sort();
    if (keys.length > 30) {
      for (var i = 0; i < keys.length - 30; i++) {
        delete base.dailyLog[keys[i]];
      }
    }

    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(base));
      }
    } catch (_) { }

    return base;
  }

  function getLast14DaysSeries(archive, nowMs) {
    var log = (archive && archive.dailyLog) || {};
    var now = nowMs || Date.now();
    var out = [];
    for (var i = 13; i >= 0; i--) {
      var ts = now - i * 86400000;
      var k = getTodayKey(ts);
      var rec = log[k];
      out.push({
        date: k,
        shortDate: k.slice(5),
        count: rec ? rec.count || 0 : 0,
        maxLevel: rec ? rec.maxLevel || 0 : 0,
        bestAcc: rec ? rec.bestAcc || 0 : 0
      });
    }
    return out;
  }

  return {
    VERSION: "1.0.0",
    MODES: MODES,
    SHAPES: SHAPES,
    DURATIONS: DURATIONS,
    NBACK_TIERS: NBACK_TIERS,
    CUPS_TIERS: CUPS_TIERS,
    BLOCK_EVAL_SIZE: BLOCK_EVAL_SIZE,
    getTierConfig: getTierConfig,
    getMaxLevel: getMaxLevel,
    generateCalcQuestion: generateCalcQuestion,
    generateShapeQuestion: generateShapeQuestion,
    generateBlockQuestion: generateBlockQuestion,
    generateNBackItem: generateNBackItem,
    createNBackSession: createNBackSession,
    advanceWarmupStep: advanceWarmupStep,
    getExpectedNBackAnswer: getExpectedNBackAnswer,
    submitNBackAnswer: submitNBackAnswer,
    createCupsRound: createCupsRound,
    evaluateCupsPick: evaluateCupsPick,
    getRankTitle: getRankTitle,
    calculateRewardCoins: calculateRewardCoins,
    loadArchive: loadArchive,
    recordSessionToArchive: recordSessionToArchive,
    getLast14DaysSeries: getLast14DaysSeries
  };
});

