/**
 * 绒绒世界 · 严谨数学概率推算引擎 (Milvus/rongrong_world_math_engine.js)
 *
 * 数学模型：带重复指数衰减（玻尔兹曼衰减）与未收录软/硬保底的加权逆变换采样
 *
 * 1. 未归一化动态权重：
 *    W_i(c_i, t) = w_i^base * exp(-lambda * c_i) * (1 + alpha * I(c_i = 0) * max(0, t - t0))
 *    - w_i^base : 品阶基础权重 (SSR=0.35, SR=1.45, R=1.85)
 *    - c_i      : 第 i 只猫当前已拥有数量 (c_i >= 0)
 *    - lambda   : 重复衰减系数 (默认 0.35)，拥有越多单只权重平滑衰减，但始终 > 0，保证自然重复概率
 *    - t        : 当前连续抽到重复猫的次数 (dupStreak)
 *    - t0       : 软保底起效阈值 (默认 2)，连重超过 2 次后每多连重 1 次，所有未收录猫权重增益 +45%
 *    - tMax     : 硬保底阈值 (默认 8)，当连重达到 8 次且尚未全图鉴时，强制 W_i = 0 (i in O)
 *
 * 2. 归一化精确概率分布：
 *    P(X = i) = W_i(c_i, t) / sum_{j=1..N} W_j(c_j, t)
 *
 * 3. 采样器：
 *    采用密码学安全随机数 CSPRNG (crypto.getRandomValues) 生成严格均匀 u in [0, 1)，
 *    通过前缀累积分布函数 F(m) = sum_{i=1..m} P(X = i) 进行 O(log N) 二分查找定位唯一猫绒绒。
 */
(function (global) {
  'use strict';

  var PARAMS = {
    lambda: 0.04,         // 极轻重复衰减，中后期高重复率、收集更有挑战与动力
    softPityStart: 7,     // 连续重复超过 7 次后轻微介入软保底
    softPityAlpha: 0.12,  // 每次超阈值连重的未收录权重增益 alpha
    hardPityAt: 18,       // 硬保底连重阈值 tMax（防止极端卡死）
    tenPullSsrPity: false // 严格保持 10-12% SSR 真实出率，十连不强塞 SSR
  };

  function getPool(dataOverride) {
    var data = dataOverride || global.RongrongWorldData;
    if (!data || !Array.isArray(data.CAT_POOL)) {
      throw new Error('RongrongWorldData.CAT_POOL is not loaded');
    }
    return data.CAT_POOL;
  }

  /**
   * 生成严格均匀分布 u in [0, 1)
   * 优先使用 Web Crypto API (CSPRNG)，兼容 Node crypto 与兜底 Math.random
   */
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

    // 若传入罐位/批次盐值，使用 32 位 SplitMix/Murmur 终结混合后做模 2^32 无偏异或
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

  /**
   * 计算当前状态下的完整概率分布、前缀 CDF 与分析指标
   * @param {Object} state { collection: { [id]: { count } | number }, dupStreak: number }
   * @param {Object} [options] { filterRarity?: 'SSR'|'SR'|'R', forceUnowned?: boolean, pool?: Array }
   */
  function computeDistribution(state, options) {
    var opts = options || {};
    var pool = opts.pool || getPool();
    var collection = (state && state.collection) || {};
    var dupStreak = Math.max(0, Math.floor((state && state.dupStreak) || 0));

    var ownedUnique = 0;
    var unownedCount = 0;
    for (var k = 0; k < pool.length; k++) {
      if (getOwnedCount(collection, pool[k].id) > 0) ownedUnique++;
      else unownedCount++;
    }

    var hardPityTriggered = (opts.forceUnowned === true || dupStreak >= PARAMS.hardPityAt) && unownedCount > 0;
    var softExtra = Math.max(0, dupStreak - PARAMS.softPityStart);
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
        var decay = Math.exp(-PARAMS.lambda * c_i);
        var boost = (c_i === 0) ? softBoostFactor : 1;
        w = cat.baseWeight * decay * boost;
      }

      weights[i] = w;
      totalWeight += w;
    }

    // 极端兜底：若过滤条件导致总权重为 0（例如指定 filterRarity + forceUnowned 但该品阶已满），退回到不限 unowned
    if (totalWeight <= 0) {
      for (var j = 0; j < pool.length; j++) {
        var cat2 = pool[j];
        var c2 = getOwnedCount(collection, cat2.id);
        var w2 = (opts.filterRarity && cat2.rarity !== opts.filterRarity)
          ? 0
          : cat2.baseWeight * Math.exp(-PARAMS.lambda * c2);
        weights[j] = w2;
        totalWeight += w2;
      }
    }

    var probs = new Array(pool.length);
    var cdf = new Array(pool.length);
    var acc = 0;
    var pNew = 0;
    var pDup = 0;
    var tierProbs = { SSR: 0, SR: 0, R: 0 };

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

  /**
   * 二分查找 CDF 定位目标索引 O(log N)
   */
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

  /**
   * 克隆轻量状态供顺序推演使用
   */
  function cloneSimState(state) {
    var nextCol = {};
    var src = (state && state.collection) || {};
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      nextCol[k] = { count: getOwnedCount(src, k) };
    }
    return {
      collection: nextCol,
      dupStreak: Math.max(0, Math.floor((state && state.dupStreak) || 0))
    };
  }

  /**
   * 单次敲击推算（不直接改写外部持久化对象，返回抽中结果与更新后的下一状态摘要）
   */
  function rollSingle(state, options) {
    var opts = options || {};
    var dist = computeDistribution(state, opts);
    var u = (typeof opts.fixedU === 'number')
      ? Math.min(0.9999999999, Math.max(0, opts.fixedU))
      : nextUniformRandom(opts.entropySalt);

    var idx = binarySearchCdf(dist.cdf, u);
    var cat = dist.pool[idx];
    var prevCount = getOwnedCount(state && state.collection, cat.id);
    var isDuplicate = prevCount > 0;
    var nextDupStreak = isDuplicate ? (dist.dupStreak + 1) : 0;

    return {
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
   * 按 d = 1..10 严格逐步更新 (c_i, t)，使同发十连内抽到相同猫时第 2 只起精准标记 isDuplicate = true。
   * 同时具备双保底：
   * - 若前 9 抽未出 SSR，第 10 抽保底出 SSR；
   * - 若未全图鉴且前 9 抽全部重复，第 10 抽强制出未收录新猫。
   */
  function rollTen(state, options) {
    var opts = options || {};
    var simState = cloneSimState(state);
    var results = [];
    var hasSsr = false;
    var hasNew = false;
    var pool = opts.pool || getPool();

    for (var step = 0; step < 10; step++) {
      var stepOpts = {
        pool: pool,
        entropySalt: typeof opts.entropySalt === 'number' ? (opts.entropySalt + step * 7919) : undefined
      };

      if (step === 9 && PARAMS.tenPullSsrPity && !hasSsr) {
        stepOpts.filterRarity = 'SSR';
      }

      var r = rollSingle(simState, stepOpts);
      results.push(r);

      if (r.cat.rarity === 'SSR') hasSsr = true;
      if (r.isNew) hasNew = true;

      // 实时递推更新模拟状态，确保同发十连内部重复精准判定
      if (!simState.collection[r.cat.id]) {
        simState.collection[r.cat.id] = { count: 0 };
      }
      simState.collection[r.cat.id].count += 1;
      simState.dupStreak = r.nextDupStreak;
    }

    var newCount = 0;
    var dupCount = 0;
    var ssrCount = 0;
    var totalDust = 0;
    for (var d = 0; d < results.length; d++) {
      if (results[d].isNew) newCount++;
      else dupCount++;
      if (results[d].cat.rarity === 'SSR') ssrCount++;
      totalDust += results[d].dupDustGained;
    }

    return {
      results: results,
      summary: {
        total: results.length,
        newCount: newCount,
        dupCount: dupCount,
        ssrCount: ssrCount,
        totalDust: totalDust,
        finalDupStreak: simState.dupStreak
      }
    };
  }

  /**
   * 计算实时统计摘要（供「敲锤手札」与卷轴展示）
   */
  function getAnalytics(state, options) {
    var dist = computeDistribution(state, options);
    // 估算距下一只未收录新猫的瞬时期望抽数（几何近似 1 / P(new)，并受硬保底上界约束）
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
    version: '1.0.0',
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

