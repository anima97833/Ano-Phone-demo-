/**
 * 绒绒世界 · 美绒苑打工数据与性格适配/食物产出算法内核
 * (Milvus/rongrong_world_work_data.js)
 * 职责：
 * 1. 定义美绒苑 3 大打工项目（迎宾待客 / 按摩推拿 / 美毛护肤）与 16 型性格精准适配规则
 * 2. 管理每日 240 分钟可打工总额度、宠物满心情准入校验与「适配优先」排序算法
 * 3. 实现时长 × 性格适配食物掉落概率模型（有标签收益多、无标签收益少、时长越长高档食物概率越高）
 * 4. 负责开班、离线倒计时结业判定、食物入库 foodInventory 与打工心情消耗闭环
 */
(function (global) {
  'use strict';

  var WORK_ASSET_DIR = '绒绒/图片文件/打工系列/';
  var DAILY_LIMIT_MINUTES = 240;
  var MIN_DURATION_MINUTES = 10;
  var STEP_MINUTES = 10;
  var MAX_DISPATCH_PETS = 3;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  var ASSETS = {
    buttonUi: encodeAssetPath(WORK_ASSET_DIR + '按钮UI.png'),
    workPageBg: encodeAssetPath(WORK_ASSET_DIR + '打工页面.png'),
    selectPetBg: encodeAssetPath(WORK_ASSET_DIR + '选密探页面.png'),
    loadingImg: encodeAssetPath(WORK_ASSET_DIR + '美绒苑打工loading.png')
  };

  /**
   * 美绒苑 3 大打工项目
   */
  var JOBS = [
    {
      id: 'meirong_welcome',
      name: '迎宾待客',
      shortDesc: '笑眼迎客、招揽坊间贵宾',
      recommendLabel: '元气活宝派',
      recommendDetail: '迷人万人迷 / 气氛制造机 / 潮流引领者 / 天马行空派',
      recommendedGroups: ['outgoing'],
      recommendedTypes: ['out_charmer', 'out_entertain', 'out_trend', 'out_energetic'],
      badgeColor: '#D95C4C'
    },
    {
      id: 'meirong_massage',
      name: '按摩推拿',
      shortDesc: '软爪轻揉、舒缓倦意解乏',
      recommendLabel: '随和治愈派',
      recommendDetail: '温柔守护者 / 慢热小甜心 / 乐观小太阳 / 白日梦诗人',
      recommendedGroups: ['easygoing'],
      recommendedTypes: ['eas_buddy', 'eas_softie', 'eas_optimist', 'eas_dreamer'],
      badgeColor: '#4E8E72'
    },
    {
      id: 'meirong_grooming',
      name: '美毛护肤',
      shortDesc: '细梳绒毛、打理光泽仪容',
      recommendLabel: '孤高独立 / 自信主导',
      recommendDetail: '奇思妙想家 / 脑洞发明家 / 孤高思辨家 / 天生领袖',
      recommendedGroups: ['independent', 'confident'],
      recommendedTypes: ['ind_artist', 'con_designer', 'ind_thinker', 'con_leader'],
      badgeColor: '#4F6D9A'
    }
  ];

  var JOB_MAP = {};
  JOBS.forEach(function (j) { JOB_MAP[j.id] = j; });

  function getJobById(jobId) {
    return JOB_MAP[jobId] || JOBS[0];
  }

  function getTodayKey(nowMs) {
    var d = new Date(nowMs || Date.now());
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function createDefaultWorkState(nowMs) {
    return {
      dailyDate: getTodayKey(nowMs),
      remainingMin: DAILY_LIMIT_MINUTES,
      totalCompleted: 0,
      jobs: {}
    };
  }

  function ensureWorkState(save, nowMs) {
    if (!save || typeof save !== 'object') return createDefaultWorkState(nowMs);
    var today = getTodayKey(nowMs);
    if (!save.workState || typeof save.workState !== 'object') {
      save.workState = createDefaultWorkState(nowMs);
      return save.workState;
    }
    var ws = save.workState;
    if (!ws.jobs || typeof ws.jobs !== 'object') ws.jobs = {};
    if (ws.dailyDate !== today) {
      ws.dailyDate = today;
      ws.remainingMin = DAILY_LIMIT_MINUTES;
    } else {
      var rem = Math.floor(Number(ws.remainingMin));
      ws.remainingMin = Number.isFinite(rem) ? Math.max(0, Math.min(DAILY_LIMIT_MINUTES, rem)) : DAILY_LIMIT_MINUTES;
    }
    ws.totalCompleted = Math.max(0, Math.floor(Number(ws.totalCompleted) || 0));
    return ws;
  }

  /**
   * 判定某只宠物的性格是否适配指定项目
   */
  function evaluateJobMatch(job, personality) {
    if (!job || !personality) return { matched: false, exact: false, tagText: '' };
    var exact = Array.isArray(job.recommendedTypes) && job.recommendedTypes.indexOf(personality.typeId) >= 0;
    var groupHit = Array.isArray(job.recommendedGroups) && job.recommendedGroups.indexOf(personality.groupKey) >= 0;
    if (exact || groupHit) {
      return {
        matched: true,
        exact: exact,
        tagText: personality.shortBadge || '适配'
      };
    }
    return {
      matched: false,
      exact: false,
      tagText: personality.shortBadge || ''
    };
  }

  /**
   * 收集玩家全部已拥有不重复宠物，附带心情值、在岗状态与性格适配度并按规则排序
   * 规则：性格适配且满心情在前 -> 普通满心情 -> 正在打工中 -> 心情未满（不可选）
   */
  function buildCandidateList(save, jobId) {
    var job = getJobById(jobId);
    var ws = ensureWorkState(save);
    var busyMap = {};
    Object.keys(ws.jobs).forEach(function (jKey) {
      var rec = ws.jobs[jKey];
      if (rec && Array.isArray(rec.petUids)) {
        rec.petUids.forEach(function (u) { busyMap[u] = jKey; });
      }
    });

    var list = [];
    var seen = {};
    function collectPool(poolKey, species, dataMod, getterName) {
      var ps = save && save.pools && save.pools[poolKey];
      if (!ps || !ps.collection || !dataMod || typeof dataMod[getterName] !== 'function') return;
      Object.keys(ps.collection).forEach(function (rawId) {
        var col = ps.collection[rawId];
        if (!col || (col.count || 0) <= 0) return;
        var pet = dataMod[getterName](rawId);
        if (!pet) return;
        var uid = species + '_' + pet.id;
        if (seen[uid]) return;
        seen[uid] = true;

        var meta = (save.petMeta && save.petMeta[uid]) || {};
        var mood = typeof meta.mood === 'number' ? Math.max(0, Math.min(100, Math.round(meta.mood))) : 100;
        var level = Math.max(1, Math.floor(Number(meta.level) || 1));
        var pers = (global.RongrongWorldPersonalityEngine && typeof global.RongrongWorldPersonalityEngine.resolvePetPersonality === 'function')
          ? global.RongrongWorldPersonalityEngine.resolvePetPersonality(save, uid)
          : { typeId: 'eas_buddy', typeName: '温柔守护者', groupKey: 'easygoing', shortBadge: '治愈', color: '#4E8E72' };

        var matchInfo = evaluateJobMatch(job, pers);
        var busyJobId = busyMap[uid] || null;
        var eligible = mood >= 100 && !busyJobId;

        list.push({
          uid: uid,
          species: species,
          pet: pet,
          name: species === 'special' ? pet.fullName : pet.shortName,
          mood: mood,
          level: level,
          personality: pers,
          matched: matchInfo.matched,
          exactMatch: matchInfo.exact,
          tagText: matchInfo.tagText,
          busyJobId: busyJobId,
          eligible: eligible
        });
      });
    }

    collectPool('cat', 'cat', global.RongrongWorldData, 'getCatById');
    collectPool('dog', 'dog', global.RongrongWorldDogData, 'getDogById');
    collectPool('special', 'special', global.RongrongWorldSpecialData, 'getSpecialById');

    list.sort(function (a, b) {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (a.matched !== b.matched) return a.matched ? -1 : 1;
      if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
      if (Boolean(a.busyJobId) !== Boolean(b.busyJobId)) return a.busyJobId ? 1 : -1;
      if (a.mood !== b.mood) return b.mood - a.mood;
      return b.level - a.level;
    });

    return list;
  }

  /**
   * 按时长获取基础产出份数、档位权重与心情消耗
   */
  function getDurationProfile(durationMin) {
    var m = Math.max(MIN_DURATION_MINUTES, Math.min(DAILY_LIMIT_MINUTES, Math.round(Number(durationMin) || 10)));
    if (m >= 180) {
      return { baseCount: 4, weights: { 1: 0.12, 2: 0.43, 3: 0.45 }, moodCost: 30, tierHint: '高概率珍馐3档' };
    }
    if (m >= 120) {
      return { baseCount: 3, weights: { 1: 0.26, 2: 0.49, 3: 0.25 }, moodCost: 25, tierHint: '精制2档/珍馐3档为主' };
    }
    if (m >= 60) {
      return { baseCount: 2, weights: { 1: 0.52, 2: 0.38, 3: 0.10 }, moodCost: 20, tierHint: '含2档佳肴' };
    }
    return { baseCount: 1, weights: { 1: 0.82, 2: 0.16, 3: 0.02 }, moodCost: 15, tierHint: '寻常1档小食为主' };
  }

  /**
   * 预计收益计算（用于选密探页实时显示）
   */
  function previewFoodYield(jobId, selectedCandidates, durationMin) {
    var arr = Array.isArray(selectedCandidates) ? selectedCandidates : [];
    var matchedCount = arr.filter(function (c) { return c && c.matched; }).length;
    var normalCount = Math.max(0, arr.length - matchedCount);
    var prof = getDurationProfile(durationMin);

    if (arr.length === 0) {
      return {
        totalCount: 0,
        matchedCount: 0,
        normalCount: 0,
        tierWeights: prof.weights,
        tierHint: prof.tierHint,
        moodCost: prof.moodCost,
        summaryText: '请选择宠物'
      };
    }

    var matchMult = 0.85 + 0.45 * matchedCount + 0.10 * normalCount;
    var totalCount = Math.max(1, Math.round(prof.baseCount * matchMult));
    var bonusNote = matchedCount > 0 ? ('（适配+' + matchedCount + '）') : '（无适配）';

    return {
      totalCount: totalCount,
      matchedCount: matchedCount,
      normalCount: normalCount,
      matchMult: Number(matchMult.toFixed(2)),
      tierWeights: prof.weights,
      tierHint: prof.tierHint,
      moodCost: prof.moodCost,
      summaryText: '约 ' + totalCount + ' 份食物 ' + bonusNote
    };
  }

  function pickTierByWeights(weights) {
    var r = Math.random();
    if (r < weights[1]) return 1;
    if (r < weights[1] + weights[2]) return 2;
    return 3;
  }

  /**
   * 真实抽取食物收益清单
   */
  function rollFoodRewards(jobId, selectedCandidates, durationMin) {
    var fd = global.RongrongWorldFoodData;
    var foods = (fd && Array.isArray(fd.FOODS)) ? fd.FOODS : [];
    if (!foods.length) return [];

    var byTier = { 1: [], 2: [], 3: [] };
    foods.forEach(function (f) {
      if (byTier[f.tier]) byTier[f.tier].push(f);
    });

    var preview = previewFoodYield(jobId, selectedCandidates, durationMin);
    var count = Math.max(1, preview.totalCount);
    var weights = preview.tierWeights;
    var m = Math.round(Number(durationMin) || 10);

    var picks = [];
    for (var i = 0; i < count; i++) {
      var tier = pickTierByWeights(weights);
      // 阶梯保底：超长时且有适配宠，第 1 份必出 3 档珍馐；长时/中时有适配宠保底 2 档+
      if (i === 0 && m >= 180 && preview.matchedCount >= 1) {
        tier = 3;
      } else if (i === 0 && m >= 120 && tier < 2) {
        tier = 2;
      } else if (i === 0 && m >= 60 && preview.matchedCount >= 1 && tier < 2) {
        tier = 2;
      }
      var pool = byTier[tier] && byTier[tier].length ? byTier[tier] : foods;
      var picked = pool[Math.floor(Math.random() * pool.length)];
      picks.push(picked);
    }

    // 合并同名食物计数并按档位降序排列
    var map = {};
    picks.forEach(function (f) {
      if (!map[f.id]) {
        map[f.id] = { foodId: f.id, name: f.name, tier: f.tier, qty: 0 };
      }
      map[f.id].qty += 1;
    });

    return Object.keys(map)
      .map(function (k) { return map[k]; })
      .sort(function (a, b) {
        if (b.tier !== a.tier) return b.tier - a.tier;
        return b.qty - a.qty;
      });
  }

  /**
   * 获取项目当前实时状态：'idle' | 'working' | 'completed'
   */
  function getJobRuntimeStatus(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var rec = ws.jobs[jobId];
    if (!rec || !rec.startAt) {
      return { status: 'idle', remainingMs: 0, record: null };
    }
    var now = nowMs || Date.now();
    var rem = Math.max(0, (rec.endAt || 0) - now);
    if (rem <= 0) {
      return { status: 'completed', remainingMs: 0, record: rec };
    }
    return { status: 'working', remainingMs: rem, record: rec };
  }

  function hasAnyCompletedJob(save, nowMs) {
    for (var i = 0; i < JOBS.length; i++) {
      if (getJobRuntimeStatus(save, JOBS[i].id, nowMs).status === 'completed') return true;
    }
    return false;
  }

  /**
   * 开始打工：校验并锁定宠物、扣除今日剩余时间、预生成食物收益
   */
  function startJob(save, jobId, selectedUids, durationMin, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var st = getJobRuntimeStatus(save, jobId, nowMs);
    if (st.status !== 'idle') {
      return { ok: false, reason: '该项目正在进行或待领奖' };
    }
    var uids = Array.isArray(selectedUids) ? selectedUids.slice(0, MAX_DISPATCH_PETS) : [];
    if (uids.length === 0) {
      return { ok: false, reason: '请至少选择 1 只绒绒' };
    }
    var dur = Math.max(MIN_DURATION_MINUTES, Math.min(ws.remainingMin, Math.round(Number(durationMin) / STEP_MINUTES) * STEP_MINUTES));
    if (ws.remainingMin < MIN_DURATION_MINUTES || dur < MIN_DURATION_MINUTES) {
      return { ok: false, reason: '今日剩余可打工时间不足' };
    }

    var candidates = buildCandidateList(save, jobId);
    var candMap = {};
    candidates.forEach(function (c) { candMap[c.uid] = c; });

    var pickedCands = [];
    for (var i = 0; i < uids.length; i++) {
      var c = candMap[uids[i]];
      if (!c || !c.eligible) {
        return { ok: false, reason: '所选绒绒心情未满或已在其他岗位打工' };
      }
      pickedCands.push(c);
    }

    var now = nowMs || Date.now();
    var rewards = rollFoodRewards(jobId, pickedCands, dur);
    var prof = getDurationProfile(dur);

    ws.remainingMin = Math.max(0, ws.remainingMin - dur);
    ws.jobs[jobId] = {
      jobId: jobId,
      petUids: pickedCands.map(function (c) { return c.uid; }),
      matchedCount: pickedCands.filter(function (c) { return c.matched; }).length,
      durationMin: dur,
      moodCost: prof.moodCost,
      startAt: now,
      endAt: now + dur * 60000,
      rewards: rewards
    };

    return { ok: true, record: ws.jobs[jobId] };
  }

  /**
   * 立即结业（供玩家体验/测试完整结算流）
   */
  function finishJobEarly(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var rec = ws.jobs[jobId];
    if (!rec) return false;
    rec.endAt = (nowMs || Date.now()) - 1000;
    return true;
  }

  /**
   * 领取已完成打工的食物收益并结算宠物心情消耗
   */
  function claimJobRewards(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var st = getJobRuntimeStatus(save, jobId, nowMs);
    if (st.status !== 'completed' || !st.record) {
      return { ok: false, reason: '尚未完成打工' };
    }
    var rec = st.record;
    var fd = global.RongrongWorldFoodData;
    if (!save.foodInventory || typeof save.foodInventory !== 'object') {
      save.foodInventory = (fd && typeof fd.createInitialInventory === 'function')
        ? fd.createInitialInventory()
        : {};
    }

    var rewards = Array.isArray(rec.rewards) ? rec.rewards : [];
    var totalItems = 0;
    rewards.forEach(function (r) {
      if (!r || !r.foodId || !r.qty) return;
      save.foodInventory[r.foodId] = Math.max(0, Math.floor(Number(save.foodInventory[r.foodId]) || 0)) + r.qty;
      totalItems += r.qty;
    });

    // 结算参与宠物的心情消耗（闭环引导去庭院「哄哄」）
    var moodCost = Math.max(10, Math.floor(Number(rec.moodCost) || 15));
    if (!save.petMeta || typeof save.petMeta !== 'object') save.petMeta = {};
    (rec.petUids || []).forEach(function (uid) {
      var m = save.petMeta[uid];
      if (!m || typeof m !== 'object') {
        m = { stage: 1, level: 1, exp: 0, stars: 1, affection: 10, mood: 100, likeText: '待解锁' };
        save.petMeta[uid] = m;
      }
      var prevMood = typeof m.mood === 'number' ? m.mood : 100;
      m.mood = Math.max(0, prevMood - moodCost);
    });

    delete ws.jobs[jobId];
    ws.totalCompleted += 1;

    return {
      ok: true,
      rewards: rewards,
      totalItems: totalItems,
      moodCost: moodCost
    };
  }

  function formatCountdown(ms) {
    var sec = Math.max(0, Math.ceil((ms || 0) / 1000));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) {
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  var API = {
    version: '1.0.0',
    DAILY_LIMIT_MINUTES: DAILY_LIMIT_MINUTES,
    MIN_DURATION_MINUTES: MIN_DURATION_MINUTES,
    STEP_MINUTES: STEP_MINUTES,
    MAX_DISPATCH_PETS: MAX_DISPATCH_PETS,
    ASSETS: ASSETS,
    JOBS: JOBS,
    getJobById: getJobById,
    getTodayKey: getTodayKey,
    createDefaultWorkState: createDefaultWorkState,
    ensureWorkState: ensureWorkState,
    evaluateJobMatch: evaluateJobMatch,
    buildCandidateList: buildCandidateList,
    getDurationProfile: getDurationProfile,
    previewFoodYield: previewFoodYield,
    rollFoodRewards: rollFoodRewards,
    getJobRuntimeStatus: getJobRuntimeStatus,
    hasAnyCompletedJob: hasAnyCompletedJob,
    startJob: startJob,
    finishJobEarly: finishJobEarly,
    claimJobRewards: claimJobRewards,
    formatCountdown: formatCountdown
  };

  global.RongrongWorldWorkData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

