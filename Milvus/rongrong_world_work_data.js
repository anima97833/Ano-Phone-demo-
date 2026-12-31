/**
 * 绒绒世界 · 多场馆打工数据与性格适配/食物产出算法内核
 * (Milvus/rongrong_world_work_data.js)
 * 职责：
 * 1. 统一注册多场馆（美绒苑 meirong / 驿站 yizhan）及各馆 3 大打工项目与 16 型性格精准适配规则
 * 2. 管理分场馆每日 240 分钟可打工总额度（无感兼容旧存档）、跨场馆宠物互斥校验与「适配优先」排序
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
    loadingImg: encodeAssetPath(WORK_ASSET_DIR + '美绒苑打工loading.png'),
    meirongLoadingImg: encodeAssetPath(WORK_ASSET_DIR + '美绒苑打工loading.png'),
    yizhanLoadingImg: encodeAssetPath(WORK_ASSET_DIR + '驿站打工loading.png')
  };

  /**
   * 安抚道具定义（美绒苑产出，供主页面「哄哄」有限消耗）
   */
  var SOOTHE_ITEMS = [
    {
      id: 'sooth_hand',
      name: '手',
      tier: 1,
      imageUrl: encodeAssetPath('绒绒/图片文件/安抚/手.png'),
      srcW: 2688,
      srcH: 1512,
      crop: { x: 240, y: 400, w: 960, h: 768 },
      initialQty: 5,
      dailyFloor: 2,
      moodGain: 25,
      affectionGain: 5
    },
    {
      id: 'sooth_kerchief',
      name: '手绢',
      tier: 2,
      imageUrl: encodeAssetPath('绒绒/图片文件/安抚/手绢.png'),
      srcW: 2688,
      srcH: 1512,
      crop: { x: 1488, y: 352, w: 944, h: 872 },
      initialQty: 2,
      dailyFloor: 0,
      moodGain: 45,
      affectionGain: 10
    }
  ];

  var SOOTHE_ITEM_MAP = {};
  SOOTHE_ITEMS.forEach(function (it) { SOOTHE_ITEM_MAP[it.id] = it; });

  function getSootheItemById(id) {
    return SOOTHE_ITEM_MAP[id] || null;
  }

  function createInitialSootheInventory() {
    var inv = {};
    SOOTHE_ITEMS.forEach(function (it) { inv[it.id] = it.initialQty; });
    return inv;
  }

  function sanitizeSootheInventory(raw) {
    if (!raw || typeof raw !== 'object') return createInitialSootheInventory();
    var inv = {};
    SOOTHE_ITEMS.forEach(function (it) {
      if (Object.prototype.hasOwnProperty.call(raw, it.id)) {
        var n = Math.floor(Number(raw[it.id]));
        inv[it.id] = Number.isFinite(n) && n >= 0 ? n : 0;
      } else {
        inv[it.id] = it.initialQty;
      }
    });
    return inv;
  }

  function ensureSootheInventory(save, nowMs) {
    if (!save || typeof save !== 'object') return createInitialSootheInventory();
    save.sootheInventory = sanitizeSootheInventory(save.sootheInventory);
    var today = getTodayKey(nowMs);
    if (save.sootheDailyDate !== today) {
      save.sootheDailyDate = today;
      SOOTHE_ITEMS.forEach(function (it) {
        if (it.dailyFloor > 0 && (save.sootheInventory[it.id] || 0) < it.dailyFloor) {
          save.sootheInventory[it.id] = it.dailyFloor;
        }
      });
    }
    return save.sootheInventory;
  }

  /**
   * 多场馆注册表（美绒苑：安抚道具产线 / 驿站：食物产线）
   */
  var VENUES = {
    meirong: {
      id: 'meirong',
      name: '美绒苑',
      rewardType: 'soothe',
      rewardLabel: '安抚道具',
      minMood: 60,
      dailyLimitMin: DAILY_LIMIT_MINUTES,
      loadingImg: ASSETS.meirongLoadingImg,
      loadingAlt: '美绒苑打工中',
      jobs: [
        {
          id: 'meirong_welcome',
          venueId: 'meirong',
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
          venueId: 'meirong',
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
          venueId: 'meirong',
          name: '美毛护肤',
          shortDesc: '细梳绒毛、打理光泽仪容',
          recommendLabel: '孤高独立 / 自信主导',
          recommendDetail: '奇思妙想家 / 脑洞发明家 / 孤高思辨家 / 天生领袖',
          recommendedGroups: ['independent', 'confident'],
          recommendedTypes: ['ind_artist', 'con_designer', 'ind_thinker', 'con_leader'],
          badgeColor: '#4F6D9A'
        }
      ]
    },
    yizhan: {
      id: 'yizhan',
      name: '驿站',
      rewardType: 'food',
      rewardLabel: '食物',
      minMood: 100,
      dailyLimitMin: DAILY_LIMIT_MINUTES,
      loadingImg: ASSETS.yizhanLoadingImg,
      loadingAlt: '驿站打工中',
      jobs: [
        {
          id: 'yizhan_guide',
          venueId: 'yizhan',
          name: '接引指路',
          shortDesc: '热情迎送往来驿客、指引坊间去处',
          recommendLabel: '元气活宝 / 随和治愈',
          recommendDetail: '迷人万人迷 / 温柔守护者 / 潮流引领者 / 乐观小太阳',
          recommendedGroups: ['outgoing', 'easygoing'],
          recommendedTypes: ['out_charmer', 'eas_buddy', 'out_trend', 'eas_optimist'],
          badgeColor: '#D95C4C'
        },
        {
          id: 'yizhan_clean',
          venueId: 'yizhan',
          name: '洒扫出尘',
          shortDesc: '拂拭驿馆梁柱尘埃、整理行囊厢房',
          recommendLabel: '随和治愈 / 孤高独立',
          recommendDetail: '慢热小甜心 / 奇思妙想家 / 孤高思辨家 / 洒脱自由人',
          recommendedGroups: ['easygoing', 'independent'],
          recommendedTypes: ['eas_softie', 'ind_artist', 'ind_thinker', 'ind_freespirit'],
          badgeColor: '#4E8E72'
        },
        {
          id: 'yizhan_guard',
          venueId: 'yizhan',
          name: '守宅护院',
          shortDesc: '巡视门庭夜灯、守护驿站车马货箱',
          recommendLabel: '自信主导 / 孤高独立',
          recommendDetail: '天生领袖 / 冒险开拓者 / 犀利直肠子 / 独行实干家',
          recommendedGroups: ['confident', 'independent'],
          recommendedTypes: ['con_leader', 'con_adventurer', 'con_gogetter', 'ind_lonewolf'],
          badgeColor: '#C9812C'
        }
      ]
    }
  };

  var VENUE_IDS = Object.keys(VENUES);
  var ALL_JOBS = [];
  var JOB_MAP = {};

  VENUE_IDS.forEach(function (vId) {
    VENUES[vId].jobs.forEach(function (j) {
      ALL_JOBS.push(j);
      JOB_MAP[j.id] = j;
    });
  });

  function getVenueById(venueId) {
    return VENUES[venueId] || VENUES.meirong;
  }

  function getVenueJobs(venueId) {
    return getVenueById(venueId).jobs;
  }

  function getJobById(jobId) {
    return JOB_MAP[jobId] || ALL_JOBS[0];
  }

  function getTodayKey(nowMs) {
    var d = new Date(nowMs || Date.now());
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function createDefaultVenueRemaining() {
    var map = {};
    VENUE_IDS.forEach(function (vId) {
      map[vId] = VENUES[vId].dailyLimitMin || DAILY_LIMIT_MINUTES;
    });
    return map;
  }

  function createDefaultWorkState(nowMs) {
    return {
      dailyDate: getTodayKey(nowMs),
      remainingMin: DAILY_LIMIT_MINUTES,
      venueRemaining: createDefaultVenueRemaining(),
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
    // 兼容迁移旧版下划线 uid（如 cat_xxx -> cat:xxx），统一与背包/性格/庭院一致的冒号格式
    Object.keys(ws.jobs).forEach(function (jKey) {
      var rec = ws.jobs[jKey];
      if (rec && Array.isArray(rec.petUids)) {
        rec.petUids = rec.petUids.map(function (u) {
          if (typeof u !== 'string' || u.indexOf(':') >= 0) return u;
          if (u.indexOf('special_') === 0) return 'special:' + u.slice(8);
          if (u.indexOf('dog_') === 0) return 'dog:' + u.slice(4);
          if (u.indexOf('cat_') === 0) return 'cat:' + u.slice(4);
          return u;
        });
      }
    });

    if (ws.dailyDate !== today) {
      ws.dailyDate = today;
      ws.remainingMin = DAILY_LIMIT_MINUTES;
      ws.venueRemaining = createDefaultVenueRemaining();
    } else {
      if (!ws.venueRemaining || typeof ws.venueRemaining !== 'object') {
        ws.venueRemaining = createDefaultVenueRemaining();
        // 无感迁移旧存档美绒苑剩余时长
        var legacyRem = Math.floor(Number(ws.remainingMin));
        if (Number.isFinite(legacyRem)) {
          ws.venueRemaining.meirong = Math.max(0, Math.min(DAILY_LIMIT_MINUTES, legacyRem));
        }
      }
      VENUE_IDS.forEach(function (vId) {
        var limit = VENUES[vId].dailyLimitMin || DAILY_LIMIT_MINUTES;
        var val = Math.floor(Number(ws.venueRemaining[vId]));
        ws.venueRemaining[vId] = Number.isFinite(val) ? Math.max(0, Math.min(limit, val)) : limit;
      });
      ws.remainingMin = ws.venueRemaining.meirong;
    }
    ws.totalCompleted = Math.max(0, Math.floor(Number(ws.totalCompleted) || 0));
    return ws;
  }

  function getVenueRemainingMin(save, venueId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var v = getVenueById(venueId);
    return ws.venueRemaining[v.id];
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
   * 收集玩家全部已拥有不重复宠物，附带心情值、跨场馆在岗状态与性格适配度并排序
   * 规则：性格适配且满心情在前 -> 普通满心情 -> 正在打工中 -> 心情未满（不可选）
   */
  function buildCandidateList(save, jobId) {
    var job = getJobById(jobId);
    var venue = getVenueById(job.venueId);
    var minMood = typeof venue.minMood === 'number' ? venue.minMood : 100;
    var ws = ensureWorkState(save);
    var busyMap = {};
    Object.keys(ws.jobs).forEach(function (jKey) {
      var rec = ws.jobs[jKey];
      if (rec && Array.isArray(rec.petUids)) {
        var jInfo = JOB_MAP[jKey];
        var vName = jInfo ? getVenueById(jInfo.venueId).name : '其他岗位';
        rec.petUids.forEach(function (u) {
          busyMap[u] = { jobId: jKey, venueName: vName };
        });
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
        var uid = species + ':' + pet.id;
        if (seen[uid]) return;
        seen[uid] = true;

        var meta = (save.petMeta && save.petMeta[uid]) || {};
        var mood = typeof meta.mood === 'number' ? Math.max(0, Math.min(100, Math.round(meta.mood))) : 100;
        var level = Math.max(1, Math.floor(Number(meta.level) || 1));
        var pers = (global.RongrongWorldPersonalityEngine && typeof global.RongrongWorldPersonalityEngine.resolvePetPersonality === 'function')
          ? global.RongrongWorldPersonalityEngine.resolvePetPersonality(save, uid)
          : { typeId: 'eas_buddy', typeName: '温柔守护者', groupKey: 'easygoing', shortBadge: '治愈', color: '#4E8E72' };

        var matchInfo = evaluateJobMatch(job, pers);
        var busyInfo = busyMap[uid] || null;
        var busyJobId = busyInfo ? busyInfo.jobId : null;
        var busyVenueName = busyInfo ? busyInfo.venueName : '';
        var eligible = mood >= minMood && !busyJobId;

        list.push({
          uid: uid,
          species: species,
          pet: pet,
          name: species === 'special' ? pet.fullName : pet.shortName,
          mood: mood,
          minMood: minMood,
          level: level,
          personality: pers,
          matched: matchInfo.matched,
          exactMatch: matchInfo.exact,
          tagText: matchInfo.tagText,
          busyJobId: busyJobId,
          busyVenueName: busyVenueName,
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
   * 预计收益计算（自动按场馆区分安抚道具 vs 食物）
   */
  function previewFoodYield(jobId, selectedCandidates, durationMin) {
    var job = getJobById(jobId);
    var venue = getVenueById(job.venueId);
    var isSoothe = venue.rewardType === 'soothe';
    var arr = Array.isArray(selectedCandidates) ? selectedCandidates : [];
    var matchedCount = arr.filter(function (c) { return c && c.matched; }).length;
    var normalCount = Math.max(0, arr.length - matchedCount);
    var prof = getDurationProfile(durationMin);
    var m = Math.round(Number(durationMin) || 10);

    var tierHint = prof.tierHint;
    if (isSoothe) {
      if (m >= 180) tierHint = '高概率手绢(75%) · 保底手绢';
      else if (m >= 120) tierHint = '手绢为主(55%) · 保底手绢';
      else if (m >= 60) tierHint = '手/手绢混产(35%手绢)';
      else tierHint = '以「手」为主(15%手绢)';
    }

    if (arr.length === 0) {
      return {
        rewardType: venue.rewardType,
        totalCount: 0,
        matchedCount: 0,
        normalCount: 0,
        tierWeights: prof.weights,
        tierHint: tierHint,
        moodCost: prof.moodCost,
        summaryText: '请选择宠物'
      };
    }

    var matchMult = 0.85 + 0.45 * matchedCount + 0.10 * normalCount;
    var totalCount = Math.max(1, Math.round(prof.baseCount * matchMult));
    var bonusNote = matchedCount > 0 ? ('（适配+' + matchedCount + '）') : '（无适配）';
    var unitLabel = isSoothe ? '份安抚道具' : '份食物';

    return {
      rewardType: venue.rewardType,
      totalCount: totalCount,
      matchedCount: matchedCount,
      normalCount: normalCount,
      matchMult: Number(matchMult.toFixed(2)),
      tierWeights: prof.weights,
      tierHint: tierHint,
      moodCost: prof.moodCost,
      summaryText: '约 ' + totalCount + ' ' + unitLabel + ' ' + bonusNote
    };
  }

  /**
   * 抽取美绒苑安抚道具收益（手 / 手绢）
   */
  function rollSootheRewards(jobId, selectedCandidates, durationMin) {
    var preview = previewFoodYield(jobId, selectedCandidates, durationMin);
    var count = Math.max(1, preview.totalCount);
    var m = Math.round(Number(durationMin) || 10);
    var kerchiefProb = m >= 180 ? 0.75 : (m >= 120 ? 0.55 : (m >= 60 ? 0.35 : 0.15));

    var handQty = 0;
    var kerchiefQty = 0;
    for (var i = 0; i < count; i++) {
      if (i === 0 && m >= 120) {
        kerchiefQty += 1;
      } else if (i === 0 && m >= 60 && preview.matchedCount >= 1) {
        kerchiefQty += 1;
      } else if (i === 1 && m >= 180 && preview.matchedCount >= 1) {
        kerchiefQty += 1;
      } else if (Math.random() < kerchiefProb) {
        kerchiefQty += 1;
      } else {
        handQty += 1;
      }
    }

    var res = [];
    if (kerchiefQty > 0) {
      res.push({ itemType: 'soothe', itemId: 'sooth_kerchief', name: '手绢', tier: 2, qty: kerchiefQty });
    }
    if (handQty > 0) {
      res.push({ itemType: 'soothe', itemId: 'sooth_hand', name: '手', tier: 1, qty: handQty });
    }
    return res;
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

  /**
   * 检查指定场馆（或全部场馆）是否存在已完成待领奖的打工项目
   */
  function hasAnyCompletedJob(save, venueId, nowMs) {
    var list = (typeof venueId === 'string' && VENUES[venueId]) ? VENUES[venueId].jobs : ALL_JOBS;
    var ts = typeof venueId === 'number' ? venueId : nowMs;
    for (var i = 0; i < list.length; i++) {
      if (getJobRuntimeStatus(save, list[i].id, ts).status === 'completed') return true;
    }
    return false;
  }

  /**
   * 开始打工：校验并锁定宠物、扣除对应场馆今日剩余时间、预生成食物收益
   */
  function startJob(save, jobId, selectedUids, durationMin, nowMs) {
    var job = getJobById(jobId);
    var venueId = job.venueId || 'meirong';
    var ws = ensureWorkState(save, nowMs);
    var st = getJobRuntimeStatus(save, job.id, nowMs);
    if (st.status !== 'idle') {
      return { ok: false, reason: '该项目正在进行或待领奖' };
    }
    var uids = Array.isArray(selectedUids) ? selectedUids.slice(0, MAX_DISPATCH_PETS) : [];
    if (uids.length === 0) {
      return { ok: false, reason: '请至少选择 1 只绒绒' };
    }
    var venueRem = ws.venueRemaining[venueId];
    var dur = Math.max(MIN_DURATION_MINUTES, Math.min(venueRem, Math.round(Number(durationMin) / STEP_MINUTES) * STEP_MINUTES));
    if (venueRem < MIN_DURATION_MINUTES || dur < MIN_DURATION_MINUTES) {
      return { ok: false, reason: getVenueById(venueId).name + '今日剩余可打工时间不足' };
    }

    var candidates = buildCandidateList(save, job.id);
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
    var venue = getVenueById(venueId);
    var rewards = venue.rewardType === 'soothe'
      ? rollSootheRewards(job.id, pickedCands, dur)
      : rollFoodRewards(job.id, pickedCands, dur);
    var prof = getDurationProfile(dur);

    ws.venueRemaining[venueId] = Math.max(0, venueRem - dur);
    if (venueId === 'meirong') ws.remainingMin = ws.venueRemaining.meirong;

    ws.jobs[job.id] = {
      jobId: job.id,
      venueId: venueId,
      rewardType: venue.rewardType,
      petUids: pickedCands.map(function (c) { return c.uid; }),
      matchedCount: pickedCands.filter(function (c) { return c.matched; }).length,
      durationMin: dur,
      moodCost: prof.moodCost,
      startAt: now,
      endAt: now + dur * 60000,
      rewards: rewards
    };

    return { ok: true, record: ws.jobs[job.id] };
  }

  function finishJobEarly(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var rec = ws.jobs[jobId];
    if (!rec) return false;
    rec.endAt = (nowMs || Date.now()) - 1000;
    return true;
  }

  /**
   * 中途离场：立即释放参与绒绒并恢复岗位空闲，不发放任何食物收益
   */
  function cancelJobEarly(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    if (!ws.jobs || !ws.jobs[jobId]) return false;
    delete ws.jobs[jobId];
    return true;
  }

  function claimJobRewards(save, jobId, nowMs) {
    var ws = ensureWorkState(save, nowMs);
    var st = getJobRuntimeStatus(save, jobId, nowMs);
    if (st.status !== 'completed' || !st.record) {
      return { ok: false, reason: '尚未完成打工' };
    }
    var rec = st.record;
    var rewards = Array.isArray(rec.rewards) ? rec.rewards : [];
    var isSootheReward = rec.rewardType === 'soothe' || (rewards[0] && rewards[0].itemType === 'soothe');
    var totalItems = 0;

    if (isSootheReward) {
      var sinv = ensureSootheInventory(save, nowMs);
      rewards.forEach(function (r) {
        var key = r && (r.itemId || r.foodId);
        if (!key || !r.qty) return;
        sinv[key] = Math.max(0, Math.floor(Number(sinv[key]) || 0)) + r.qty;
        totalItems += r.qty;
      });
    } else {
      var fd = global.RongrongWorldFoodData;
      if (!save.foodInventory || typeof save.foodInventory !== 'object') {
        save.foodInventory = (fd && typeof fd.createInitialInventory === 'function')
          ? fd.createInitialInventory()
          : {};
      }
      rewards.forEach(function (r) {
        if (!r || !r.foodId || !r.qty) return;
        save.foodInventory[r.foodId] = Math.max(0, Math.floor(Number(save.foodInventory[r.foodId]) || 0)) + r.qty;
        totalItems += r.qty;
      });
    }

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
      rewardType: isSootheReward ? 'soothe' : 'food',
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
    version: '2.0.0',
    DAILY_LIMIT_MINUTES: DAILY_LIMIT_MINUTES,
    MIN_DURATION_MINUTES: MIN_DURATION_MINUTES,
    STEP_MINUTES: STEP_MINUTES,
    MAX_DISPATCH_PETS: MAX_DISPATCH_PETS,
    ASSETS: ASSETS,
    SOOTHE_ITEMS: SOOTHE_ITEMS,
    VENUES: VENUES,
    JOBS: VENUES.meirong.jobs,
    ALL_JOBS: ALL_JOBS,
    getSootheItemById: getSootheItemById,
    createInitialSootheInventory: createInitialSootheInventory,
    sanitizeSootheInventory: sanitizeSootheInventory,
    ensureSootheInventory: ensureSootheInventory,
    getVenueById: getVenueById,
    getVenueJobs: getVenueJobs,
    getJobById: getJobById,
    getTodayKey: getTodayKey,
    createDefaultWorkState: createDefaultWorkState,
    ensureWorkState: ensureWorkState,
    getVenueRemainingMin: getVenueRemainingMin,
    evaluateJobMatch: evaluateJobMatch,
    buildCandidateList: buildCandidateList,
    getDurationProfile: getDurationProfile,
    previewFoodYield: previewFoodYield,
    rollFoodRewards: rollFoodRewards,
    rollSootheRewards: rollSootheRewards,
    getJobRuntimeStatus: getJobRuntimeStatus,
    hasAnyCompletedJob: hasAnyCompletedJob,
    startJob: startJob,
    finishJobEarly: finishJobEarly,
    cancelJobEarly: cancelJobEarly,
    claimJobRewards: claimJobRewards,
    formatCountdown: formatCountdown
  };

  global.RongrongWorldWorkData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);
