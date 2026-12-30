/**
 * 绒绒世界 · 严谨两层数学概率推算引擎 (Milvus/rongrong_world_math_engine.js)
 *
 * 第一层（Outcome Gate，独立 CSPRNG u1）：
 *   - 0 <= u1 < p_sp (2.2%)                  => 特殊异兽彩蛋 (绒绒/特殊/ 7只，跨池共享)
 *   - p_sp <= u1 < p_sp + p_empty_eff (12%)  => 空罐子（常规池硬保底时 p_empty_eff = 0，十连上限 3 空罐）
 *   - 其余 (85.8%)                           => 常规猫/犬招募池
 *
 * 第二层（Conditional Sub-Pool，独立 CSPRNG u2）：
 *   W_i(c_i, t) = w_i^base * exp(-lambda * c_i) * (1 + alpha * I(c_i = 0) * max(0, t - t0))
 *   P(X = i)    = W_i(c_i, t) / sum_{j=1..N} W_j(c_j, t)
 *   通过前缀累积分布函数 F(m) 进行 O(log N) 二分查找定位唯一目标。
 */
(function (global) {
  'use strict';

  var PARAMS = {
    lambda: 0.04,         // 常规池极轻重复衰减，中后期高重复率
    softPityStart: 7,     // 连续重复超过 7 次后轻微介入软保底
    softPityAlpha: 0.12,  // 每次超阈值连重的未收录权重增益 alpha
    hardPityAt: 18,       // 硬保底连重阈值 tMax（触发时免空罐且必出新）
    tenPullSsrPity: false,// 保持真实 SSR 出率
    specialRate: 0.022,   // 特殊异兽概率 2.2%（1%–3% 区间）
    specialLambda: 0.15,  // 特殊异兽内部弱重复衰减
    emptyRate: 0.12,      // 空罐子基础概率 12%
    emptyDust: 3,         // 空罐子安慰返还毛团
    maxEmptyPerTen: 3     // 单次十连最多空罐数
  };

  function getPool(dataOverride) {
    var data = dataOverride || global.RongrongWorldData;
    if (!data || !Array.isArray(data.CAT_POOL)) {
      throw new Error('RongrongWorldData.CAT_POOL is not loaded');
    }
    return data.CAT_POOL;
  }

  function getSpecialData() {
    return global.RongrongWorldSpecialData || null;
  }

  function nextUniformRandom(entropySalt) {
    var rawUint32 = 0;
    if (typeof global.crypto !== 'undefined' && typeof global.crypto.getRandomValues === 'function') {
      var arr = new Uint32Array(1);
      global.crypto.getRandomValues(arr);
      rawUint32 = arr[0];
    } else if (typeof require === 'function') {
      try {
        var nodeCrypto = require('crypto');
        rawUint32 = nodeCrypto.randomBytes(4).readUInt32BE(0);
      } catch (e) {
        rawUint32 = Math.floor(Math.random() * 4294967296) >>> 0;
      }
    } else {
      rawUint32 = Math.floor(Math.random() * 4294967296) >>> 0;
    }

    if (typeof entropySalt === 'number' && Number.isFinite(entropySalt)) {
      var s = (entropySalt >>> 0);
      s = Math.imul(s ^ (s >>> 16), 0x85ebca6b) >>> 0;
      s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
      s = (s ^ (s >>> 16)) >>> 0;
      rawUint32 = (rawUint32 ^ s) >>> 0;
    }
    return rawUint32 / 4294967296;
  }

  function getOwnedCount(collection, id) {
    if (!collection || !collection[id]) return 0;
    var v = collection[id];
    if (typeof v === 'number') return Math.max(0, Math.floor(v));
    if (typeof v === 'object' && typeof v.count === 'number') return Math.max(0, Math.floor(v.count));
    return 0;
  }

  function computeDistribution(state, options) {
    var opts = options || {};
    var pool = opts.pool || getPool();
    var collection = (state && state.collection) || {};
    var dupStreak = Math.max(0, Math.floor((state && state.dupStreak) || 0));
    var lambdaVal = typeof opts.lambda === 'number' ? opts.lambda : PARAMS.lambda;
    var usePity = opts.disablePity !== true;

    var ownedUnique = 0;
    var unownedCount = 0;
    for (var k = 0; k < pool.length; k++) {
      if (getOwnedCount(collection, pool[k].id) > 0) ownedUnique++;
      else unownedCount++;
    }

    var hardPityTriggered = usePity && (opts.forceUnowned === true || dupStreak >= PARAMS.hardPityAt) && unownedCount > 0;
    var softExtra = usePity ? Math.max(0, dupStreak - PARAMS.softPityStart) : 0;
    var softBoostFactor = 1 + PARAMS.softPityAlpha * softExtra;

    var weights = new Array(pool.length);
    var totalWeight = 0;

    for (var i = 0; i < pool.length; i++) {
      var cat = pool[i];
      var c_i = getOwnedCount(collection, cat.id);
      var w = 0;

      if (opts.filterRarity && cat.rarity !== opts.filterRarity) {
        w = 0;
      } else if (hardPityTriggered && c_i > 0) {
        w = 0;
      } else {
        var decay = Math.exp(-lambdaVal * c_i);
        var boost = (c_i === 0) ? softBoostFactor : 1;
        w = cat.baseWeight * decay * boost;
      }

      weights[i] = w;
      totalWeight += w;
    }

    if (totalWeight <= 0) {
      for (var j = 0; j < pool.length; j++) {
        var cat2 = pool[j];
        var c2 = getOwnedCount(collection, cat2.id);
        var w2 = (opts.filterRarity && cat2.rarity !== opts.filterRarity)
          ? 0
          : cat2.baseWeight * Math.exp(-lambdaVal * c2);
        weights[j] = w2;
        totalWeight += w2;
      }
    }

    var probs = new Array(pool.length);
    var cdf = new Array(pool.length);
    var acc = 0;
    var pNew = 0;
    var pDup = 0;
    var tierProbs = { SSR: 0, SR: 0, R: 0, SP: 0 };

    for (var m = 0; m < pool.length; m++) {
      var p = totalWeight > 0 ? (weights[m] / totalWeight) : (1 / pool.length);
      probs[m] = p;
      acc += p;
      cdf[m] = (m === pool.length - 1) ? 1.0 : acc;

      var ownedM = getOwnedCount(collection, pool[m].id) > 0;
      if (ownedM) pDup += p;
      else pNew += p;

      if (tierProbs[pool[m].rarity] !== undefined) {
        tierProbs[pool[m].rarity] += p;
      }
    }

    return {
      pool: pool,
      weights: weights,
      totalWeight: totalWeight,
      probs: probs,
      cdf: cdf,
      pNew: pNew,
      pDup: pDup,
      tierProbs: tierProbs,
      ownedUnique: ownedUnique,
      unownedCount: unownedCount,
      totalPoolSize: pool.length,
      dupStreak: dupStreak,
      softBoostFactor: softBoostFactor,
      hardPityTriggered: hardPityTriggered
    };
  }

  function binarySearchCdf(cdf, u) {
    var lo = 0;
    var hi = cdf.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >>> 1;
      if (u < cdf[mid]) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    return lo;
  }

  function cloneCollection(src) {
    var nextCol = {};
    var map = src || {};
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      nextCol[k] = { count: getOwnedCount(map, k) };
    }
    return nextCol;
  }

  function cloneSimState(state) {
    return {
      collection: cloneCollection(state && state.collection),
      dupStreak: Math.max(0, Math.floor((state && state.dupStreak) || 0))
    };
  }

  function resolveGateParams(options) {
    var opts = options || {};
    var spData = getSpecialData();
    var spCfg = spData && spData.GATE_CONFIG;
    var specialPool = opts.specialPool || (spData && spData.SPECIAL_POOL) || null;
    var specialRate = (typeof opts.specialRate === 'number')
      ? opts.specialRate
      : (spCfg ? spCfg.specialRate : PARAMS.specialRate);
    var emptyRate = (typeof opts.emptyRate === 'number')
      ? opts.emptyRate
      : (spCfg ? spCfg.emptyRate : PARAMS.emptyRate);
    var emptyDust = (typeof opts.emptyDust === 'number')
      ? opts.emptyDust
      : (spCfg ? spCfg.emptyDust : PARAMS.emptyDust);
    var specialLambda = spCfg ? spCfg.specialLambda : PARAMS.specialLambda;
    var maxEmptyPerTen = (typeof opts.maxEmptyPerTen === 'number')
      ? opts.maxEmptyPerTen
      : (spCfg ? spCfg.maxEmptyPerTen : PARAMS.maxEmptyPerTen);

    if (!specialPool || !specialPool.length) {
      specialRate = 0;
    }
    return {
      specialPool: specialPool,
      specialRate: Math.max(0, specialRate),
      specialLambda: specialLambda,
      emptyRate: Math.max(0, emptyRate),
      emptyDust: emptyDust,
      maxEmptyPerTen: maxEmptyPerTen
    };
  }

  /**
   * 单次敲击推算（两层条件概率门控 + 子池 CDF 二分查找）
   */
  function rollSingle(state, options) {
    var opts = options || {};
    var dist = computeDistribution(state, opts);
    var gate = resolveGateParams(opts);
    var enableGate = opts.enableGate !== false;

    if (enableGate && (gate.specialRate > 0 || gate.emptyRate > 0)) {
      var uGate = (typeof opts.fixedGateU === 'number')
        ? Math.min(0.9999999999, Math.max(0, opts.fixedGateU))
        : nextUniformRandom(typeof opts.entropySalt === 'number' ? (opts.entropySalt ^ 0x9e3779b9) : undefined);

      // 硬保底触发或显式禁用空罐时，空罐概率归零，确保硬保底不被空罐吞掉
      var effectiveEmptyRate = (opts.disableEmpty === true || dist.hardPityTriggered) ? 0 : gate.emptyRate;

      // 1. 命中特殊异兽（2.2%）
      if (gate.specialPool && uGate < gate.specialRate) {
        var spCol = opts.specialCollection || {};
        var spDist = computeDistribution(
          { collection: spCol, dupStreak: 0 },
          { pool: gate.specialPool, lambda: gate.specialLambda, disablePity: true }
        );
        var uSp = (typeof opts.fixedU === 'number')
          ? Math.min(0.9999999999, Math.max(0, opts.fixedU))
          : nextUniformRandom(typeof opts.entropySalt === 'number' ? (opts.entropySalt ^ 0x517cc1b7) : undefined);
        var spIdx = binarySearchCdf(spDist.cdf, uSp);
        var spPet = spDist.pool[spIdx];
        var spPrev = getOwnedCount(spCol, spPet.id);
        var spDup = spPrev > 0;

        return {
          outcome: 'special',
          isSpecial: true,
          isEmpty: false,
          cat: spPet,
          isDuplicate: spDup,
          isNew: !spDup,
          prevCount: spPrev,
          newCount: spPrev + 1,
          dupDustGained: spDup ? spPet.dupDust : 0,
          probability: gate.specialRate * spDist.probs[spIdx],
          pDupAtRoll: spDist.pDup,
          pNewAtRoll: spDist.pNew,
          hardPityTriggered: false,
          u: uSp,
          uGate: uGate,
          nextDupStreak: dist.dupStreak
        };
      }

      // 2. 命中空罐子（12%）
      if (effectiveEmptyRate > 0 && uGate < (gate.specialRate + effectiveEmptyRate)) {
        return {
          outcome: 'empty',
          isSpecial: false,
          isEmpty: true,
          cat: null,
          isDuplicate: false,
          isNew: false,
          prevCount: 0,
          newCount: 0,
          dupDustGained: gate.emptyDust,
          probability: effectiveEmptyRate,
          pDupAtRoll: dist.pDup,
          pNewAtRoll: dist.pNew,
          hardPityTriggered: false,
          u: uGate,
          uGate: uGate,
          nextDupStreak: dist.dupStreak
        };
      }
    }

    // 3. 常规猫/犬招募池采样
    var u = (typeof opts.fixedU === 'number')
      ? Math.min(0.9999999999, Math.max(0, opts.fixedU))
      : nextUniformRandom(opts.entropySalt);

    var idx = binarySearchCdf(dist.cdf, u);
    var cat = dist.pool[idx];
    var prevCount = getOwnedCount(state && state.collection, cat.id);
    var isDuplicate = prevCount > 0;
    var nextDupStreak = isDuplicate ? (dist.dupStreak + 1) : 0;

    return {
      outcome: 'normal',
      isSpecial: false,
      isEmpty: false,
      cat: cat,
      isDuplicate: isDuplicate,
      isNew: !isDuplicate,
      prevCount: prevCount,
      newCount: prevCount + 1,
      dupDustGained: isDuplicate ? cat.dupDust : 0,
      probability: dist.probs[idx],
      pDupAtRoll: dist.pDup,
      pNewAtRoll: dist.pNew,
      hardPityTriggered: dist.hardPityTriggered,
      u: u,
      nextDupStreak: nextDupStreak
    };
  }

  /**
   * 十连顺序条件推算：
   * 逐抽递推常规池与特殊池状态，精准判定同发十连内重复；
   * 同时严格限制单次十连空罐总数 <= maxEmptyPerTen (默认 3)。
   */
  function rollTen(state, options) {
    var opts = options || {};
    var simState = cloneSimState(state);
    var simSpecialCol = cloneCollection(opts.specialCollection);
    var gate = resolveGateParams(opts);
    var pool = opts.pool || getPool();
    var results = [];
    var hasSsr = false;
    var emptyCount = 0;

    for (var step = 0; step < 10; step++) {
      var stepOpts = {
        pool: pool,
        specialPool: gate.specialPool,
        specialCollection: simSpecialCol,
        specialRate: opts.specialRate,
        emptyRate: opts.emptyRate,
        emptyDust: opts.emptyDust,
        enableGate: opts.enableGate,
        disableEmpty: (opts.disableEmpty === true) || (emptyCount >= gate.maxEmptyPerTen),
        entropySalt: typeof opts.entropySalt === 'number' ? (opts.entropySalt + step * 7919) : undefined
      };

      if (step === 9 && PARAMS.tenPullSsrPity && !hasSsr) {
        stepOpts.filterRarity = 'SSR';
        stepOpts.disableEmpty = true;
      }

      var r = rollSingle(simState, stepOpts);
      results.push(r);

      if (r.isEmpty) {
        emptyCount++;
      } else if (r.isSpecial && r.cat) {
        if (!simSpecialCol[r.cat.id]) simSpecialCol[r.cat.id] = { count: 0 };
        simSpecialCol[r.cat.id].count += 1;
      } else if (r.cat) {
        if (r.cat.rarity === 'SSR') hasSsr = true;
        if (!simState.collection[r.cat.id]) simState.collection[r.cat.id] = { count: 0 };
        simState.collection[r.cat.id].count += 1;
        simState.dupStreak = r.nextDupStreak;
      }
    }

    var newCount = 0;
    var dupCount = 0;
    var ssrCount = 0;
    var specialCount = 0;
    var totalDust = 0;
    for (var d = 0; d < results.length; d++) {
      var item = results[d];
      if (item.isEmpty) {
        totalDust += item.dupDustGained;
        continue;
      }
      if (item.isSpecial) specialCount++;
      if (item.isNew) newCount++;
      else dupCount++;
      if (item.cat && item.cat.rarity === 'SSR') ssrCount++;
      totalDust += item.dupDustGained;
    }

    return {
      results: results,
      summary: {
        total: results.length,
        newCount: newCount,
        dupCount: dupCount,
        ssrCount: ssrCount,
        specialCount: specialCount,
        emptyCount: emptyCount,
        totalDust: totalDust,
        finalDupStreak: simState.dupStreak
      }
    };
  }

  function getAnalytics(state, options) {
    var dist = computeDistribution(state, options);
    var maxStepsToHardPity = Math.max(1, PARAMS.hardPityAt - dist.dupStreak + 1);
    var expectedToNextNew = dist.unownedCount === 0
      ? 0
      : Math.min(maxStepsToHardPity, dist.pNew > 0 ? (1 / dist.pNew) : maxStepsToHardPity);

    return {
      ownedUnique: dist.ownedUnique,
      unownedCount: dist.unownedCount,
      totalPoolSize: dist.totalPoolSize,
      pNew: dist.pNew,
      pDup: dist.pDup,
      tierProbs: dist.tierProbs,
      dupStreak: dist.dupStreak,
      hardPityAt: PARAMS.hardPityAt,
      softBoostFactor: dist.softBoostFactor,
      hardPityTriggered: dist.hardPityTriggered,
      expectedToNextNew: expectedToNextNew,
      params: Object.assign({}, PARAMS)
    };
  }

  var API = {
    version: '2.0.0',
    PARAMS: PARAMS,
    nextUniformRandom: nextUniformRandom,
    computeDistribution: computeDistribution,
    rollSingle: rollSingle,
    rollTen: rollTen,
    getAnalytics: getAnalytics
  };

  global.RongrongWorldMathEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
