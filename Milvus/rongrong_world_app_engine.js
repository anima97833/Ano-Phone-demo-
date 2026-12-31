/**
 * 绒绒世界 · 独立双池视图与交互引擎 (Milvus/rongrong_world_app_engine.js)
 * 依赖：window.RongrongWorldData、window.RongrongWorldDogData、window.RongrongWorldMathEngine
 * 职责：
 * 1. 配置驱动双池舞台（猫-招募 1200x2238 / 犬-招募 980x1702 / 单敲 1199x2345 / 十连 1103x2593）
 * 2. 路牌双向丝滑切换（猫池 <-> 犬池），共享敲锤券与绒绒毛团，独立维护图鉴、余罐与保底存档
 * 3. 10 罐 3-4-3 交错排布、锤子抬起-落下重击、罐子高亮-陶片碎裂-消失动画与 WebAudio 音效
 * 4. 单敲竖排金光名牌揭晓页 & 十连 4-4-2 阵型（精准标注「重复」与「NEW」）
 * 5. 双池敲锤手札（82猫 / 85狗图鉴 + 敲击记录）& 绒绒杂货铺（毛团/钱币兑换与补给）
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-world-root';
  var STYLE_ID = 'rongrong-world-styles';

  var _isOpen = false;
  var _isAnimating = false;
  var _currentView = 'home'; // 'home' | 'recruit'
  var _soundEnabled = true;
  var _audioCtx = null;
  var _save = null;
  var _mainStageEl = null;
  var _resizeHandler = null;
  var _keyHandler = null;
  var _toastTimer = null;

  function getCatData() {
    return global.RongrongWorldData;
  }

  function getDogData() {
    return global.RongrongWorldDogData;
  }

  function getSpecialData() {
    return global.RongrongWorldSpecialData || null;
  }

  function getRarityConfig(rarity) {
    if (rarity === 'SP') {
      var spData = getSpecialData();
      if (spData && spData.SP_RARITY_CONFIG) return spData.SP_RARITY_CONFIG;
    }
    var catData = getCatData();
    return (catData && catData.RARITY_CONFIG && catData.RARITY_CONFIG[rarity]) || catData.RARITY_CONFIG.R;
  }

  function getMath() {
    return global.RongrongWorldMathEngine;
  }

  // ==================== 双池配置适配器 ====================
  function getPoolConfig(poolKey) {
    var catData = getCatData();
    var dogData = getDogData();

    if (poolKey === 'dog' && dogData) {
      return {
        key: 'dog',
        label: '犬绒招募',
        codexTitle: '犬绒绒录',
        petNoun: '狗绒绒',
        bgUrl: dogData.getAssetUrl('dogRecruitBg'),
        jarUrl: dogData.getAssetUrl('dogJarSprite'),
        hammerUrl: dogData.getAssetUrl('dogHammerSprite'),
        stage: dogData.STAGE,
        jarAspect: dogData.JAR_ASPECT,
        jarRatioWH: 523 / 560,
        jarSlots: dogData.JAR_SLOTS,
        pool: dogData.DOG_POOL,
        getById: dogData.getDogById,
        ui: dogData.UI_LAYOUT
      };
    }

    return {
      key: 'cat',
      label: '猫绒招募',
      codexTitle: '猫绒绒录',
      petNoun: '猫绒绒',
      bgUrl: catData.getAssetUrl('catRecruitBg'),
      jarUrl: catData.getAssetUrl('jarSprite'),
      hammerUrl: catData.getAssetUrl('hammerSprite'),
      stage: catData.STAGES.catRecruit,
      jarAspect: '1168 / 1340',
      jarRatioWH: 1168 / 1340,
      jarSlots: catData.JAR_SLOTS,
      pool: catData.CAT_POOL,
      getById: catData.getCatById,
      ui: {
        tokenNum: { left: '32.8%', top: '2.75%', width: '12.6%', height: '2.9%' },
        plusBtn: { left: '45.5%', top: '2.2%', width: '6.2%', height: '4.0%' },
        switchSignBtn: { left: '71.5%', top: '22.0%', width: '16.5%', height: '6.0%', ariaLabel: '切换至犬绒招募池', targetPool: 'dog' },
        scrollBoard: { left: '5.2%', top: '33.7%', width: '39.2%', height: '6.2%' },
        refreshBtn: { left: '77.5%', top: '41.0%', width: '19.0%', height: '3.6%' },
        handbookBtn: { left: '1.5%', top: '80.0%', width: '14.5%', height: '7.8%' },
        shopBtn: { left: '2.0%', top: '88.2%', width: '23.0%', height: '10.6%' },
        tenBtn: { left: '74.0%', top: '82.8%', width: '24.5%', height: '15.8%' },
        showCostOneOverlay: true,
        hammerOffsetX: 0.42,
        hammerOffsetY: -5.2,
        hammerWidth: 22,
        tenHammerLeft: 40,
        tenHammerTop: 44,
        tenHammerWidth: 34
      }
    };
  }

  // ==================== 持久化存储（IndexedDB 主存储 + dbManager + localStorage 三重持久化） ====================
  var IDB_NAME = 'RongrongWorldDB';
  var IDB_STORE = 'saves';
  var IDB_KEY = 'main_save_v2';
  var _idbPromise = null;

  function openRongrongIDB() {
    if (_idbPromise) return _idbPromise;
    _idbPromise = new Promise(function (resolve) {
      if (typeof global.indexedDB === 'undefined') { resolve(null); return; }
      try {
        var req = global.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function (ev) { resolve(ev.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
    return _idbPromise;
  }

  function idbWriteSave(saveObj) {
    openRongrongIDB().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(saveObj, IDB_KEY);
      } catch (e) { /* ignore */ }
    });
  }

  function idbReadSave() {
    return openRongrongIDB().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(IDB_KEY);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) {
          resolve(null);
        }
      });
    });
  }

  function normalizeSaveObject(parsed) {
    var def = createDefaultSave();
    if (!parsed || typeof parsed !== 'object') return def;
    var save = {
      version: 2,
      updatedAt: Number(parsed.updatedAt) || 0,
      activePool: (parsed.activePool === 'dog' && getDogData()) ? 'dog' : 'cat',
      tokens: Math.max(0, Math.floor(Number(parsed.tokens) || 0)),
      fluffDust: Math.max(0, Math.floor(Number(parsed.fluffDust) || 0)),
      claimedTasks: (parsed.claimedTasks && typeof parsed.claimedTasks === 'object') ? parsed.claimedTasks : {},
      courtyardPets: Array.isArray(parsed.courtyardPets) ? parsed.courtyardPets.slice(0, 10) : [],
      petMeta: (parsed.petMeta && typeof parsed.petMeta === 'object') ? parsed.petMeta : {},
      foodInventory: (global.RongrongWorldFoodData && typeof global.RongrongWorldFoodData.sanitizeInventory === 'function')
        ? global.RongrongWorldFoodData.sanitizeInventory(parsed.foodInventory)
        : ((parsed.foodInventory && typeof parsed.foodInventory === 'object') ? parsed.foodInventory : {}),
      sootheInventory: (global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.sanitizeSootheInventory === 'function')
        ? global.RongrongWorldWorkData.sanitizeSootheInventory(parsed.sootheInventory)
        : ((parsed.sootheInventory && typeof parsed.sootheInventory === 'object') ? parsed.sootheInventory : { sooth_hand: 5, sooth_kerchief: 2 }),
      sootheDailyDate: typeof parsed.sootheDailyDate === 'string' ? parsed.sootheDailyDate : '',
      workState: (parsed.workState && typeof parsed.workState === 'object') ? parsed.workState : null,
      adventureState: (parsed.adventureState && typeof parsed.adventureState === 'object') ? parsed.adventureState : { level: 1, bestLevel: 0, totalClears: 0 },
      pools: {
        cat: null,
        dog: null,
        special: null
      }
    };

    if (parsed.pools && typeof parsed.pools === 'object') {
      save.pools.cat = sanitizePoolState(parsed.pools.cat, 101);
      save.pools.dog = sanitizePoolState(parsed.pools.dog, 202);
      save.pools.special = sanitizePoolState(parsed.pools.special, 303);
    } else {
      save.pools.cat = sanitizePoolState({
        totalPulls: parsed.totalPulls,
        dupStreak: parsed.dupStreak,
        batchSeed: parsed.batchSeed,
        batchJars: parsed.batchJars,
        collection: parsed.collection,
        history: parsed.history
      }, 101);
      save.pools.dog = createEmptyPoolState(202);
      save.pools.special = createEmptyPoolState(303);
    }
    return save;
  }

  function saveRichnessScore(s) {
    if (!s || !s.pools) return 0;
    var pulls = (s.pools.cat ? s.pools.cat.totalPulls : 0) +
      (s.pools.dog ? s.pools.dog.totalPulls : 0) +
      (s.pools.special ? s.pools.special.totalPulls : 0);
    return pulls * 100 + (Array.isArray(s.courtyardPets) ? s.courtyardPets.length * 10 : 0);
  }

  function hydrateSaveFromIDB() {
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    var p1 = idbReadSave();
    var p2 = (global.dbManager && typeof global.dbManager.get === 'function')
      ? Promise.resolve(global.dbManager.get(cfg.storageKey)).then(function (v) {
          if (!v) return null;
          try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return null; }
        }).catch(function () { return null; })
      : Promise.resolve(null);

    Promise.all([p1, p2]).then(function (candidates) {
      if (!_isOpen || !_save) return;
      var best = _save;
      candidates.forEach(function (raw) {
        if (!raw || typeof raw !== 'object') return;
        var norm = normalizeSaveObject(raw);
        if (norm.updatedAt > (best.updatedAt || 0) ||
            (norm.updatedAt === (best.updatedAt || 0) && saveRichnessScore(norm) > saveRichnessScore(best))) {
          best = norm;
        }
      });
      if (best !== _save) {
        _save = best;
        // 反向同步到 localStorage
        try { global.localStorage.setItem(cfg.storageKey, JSON.stringify(_save)); } catch (e) {}
        if (_currentView === 'home') {
          renderHomeView();
        } else {
          renderMainStage(false);
        }
      } else if (_save.updatedAt > 0) {
        // 确保旧 localStorage 存档也备份进 IndexedDB
        idbWriteSave(_save);
      }
    });
  }

  function createEmptyPoolState(seedOffset) {
    return {
      totalPulls: 0,
      dupStreak: 0,
      batchSeed: ((Date.now() + (seedOffset || 0)) & 0xfffffff) >>> 0,
      batchJars: [true, true, true, true, true, true, true, true, true, true],
      collection: {},
      history: []
    };
  }

  function sanitizePoolState(raw, seedOffset) {
    var def = createEmptyPoolState(seedOffset);
    if (!raw || typeof raw !== 'object') return def;
    var s = Object.assign(def, raw);
    if (!Array.isArray(s.batchJars) || s.batchJars.length !== 10) {
      s.batchJars = [true, true, true, true, true, true, true, true, true, true];
    }
    if (!s.collection || typeof s.collection !== 'object') s.collection = {};
    if (!Array.isArray(s.history)) s.history = [];
    s.dupStreak = Math.max(0, Math.floor(Number(s.dupStreak) || 0));
    s.totalPulls = Math.max(0, Math.floor(Number(s.totalPulls) || 0));
    return s;
  }

  function createDefaultSave() {
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    return {
      version: 2,
      updatedAt: 0,
      activePool: 'cat',
      tokens: cfg.initialTokens,
      fluffDust: 0,
      claimedTasks: {},
      courtyardPets: [],
      petMeta: {},
      foodInventory: (global.RongrongWorldFoodData && typeof global.RongrongWorldFoodData.createInitialInventory === 'function')
        ? global.RongrongWorldFoodData.createInitialInventory()
        : {},
      sootheInventory: (global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.createInitialSootheInventory === 'function')
        ? global.RongrongWorldWorkData.createInitialSootheInventory()
        : { sooth_hand: 5, sooth_kerchief: 2 },
      sootheDailyDate: (global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.getTodayKey === 'function')
        ? global.RongrongWorldWorkData.getTodayKey()
        : '',
      workState: (global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.createDefaultWorkState === 'function')
        ? global.RongrongWorldWorkData.createDefaultWorkState()
        : null,
      adventureState: (global.RongrongWorldColorData && typeof global.RongrongWorldColorData.createDefaultAdventureState === 'function')
        ? global.RongrongWorldColorData.createDefaultAdventureState()
        : { level: 1, bestLevel: 0, totalClears: 0 },
      pools: {
        cat: createEmptyPoolState(101),
        dog: createEmptyPoolState(202),
        special: createEmptyPoolState(303)
      }
    };
  }

  function loadSave() {
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    try {
      var raw = global.localStorage.getItem(cfg.storageKey);
      if (!raw) return createDefaultSave();
      return normalizeSaveObject(JSON.parse(raw));
    } catch (e) {
      return createDefaultSave();
    }
  }

  function persistSave() {
    if (!_save) return;
    _save.updatedAt = Date.now();
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    var jsonStr = '';
    try { jsonStr = JSON.stringify(_save); } catch (e) { return; }
    // 1. 主存储：独立 IndexedDB (RongrongWorldDB)
    idbWriteSave(_save);
    // 2. 联动备份：小手机全局 dbManager (t8_chat_db user_settings)
    try {
      if (global.dbManager && typeof global.dbManager.set === 'function') {
        global.dbManager.set(cfg.storageKey, jsonStr);
      }
    } catch (e) { /* ignore */ }
    // 3. 同步快读镜像：localStorage
    try {
      global.localStorage.setItem(cfg.storageKey, jsonStr);
    } catch (e) { /* ignore quota error */ }
  }

  function getActivePoolKey() {
    return (_save && _save.activePool === 'dog' && getDogData()) ? 'dog' : 'cat';
  }

  function getPoolState(poolKey) {
    var k = poolKey || getActivePoolKey();
    if (!_save.pools[k]) _save.pools[k] = createEmptyPoolState(k === 'dog' ? 202 : 101);
    return _save.pools[k];
  }

  function applyRollToPool(poolKey, rollResult) {
    var ps = getPoolState(poolKey);
    var now = Date.now();
    ps.totalPulls += 1;

    if (rollResult.isEmpty) {
      if (rollResult.dupDustGained > 0) {
        _save.fluffDust += rollResult.dupDustGained;
      }
      ps.history.unshift({
        outcome: 'empty',
        catId: null,
        rarity: 'EMPTY',
        isDuplicate: false,
        dust: rollResult.dupDustGained,
        prob: Number((rollResult.probability * 100).toFixed(2)),
        at: now
      });
      if (ps.history.length > 200) ps.history.length = 200;
      return;
    }

    var id = rollResult.cat.id;
    if (rollResult.isSpecial) {
      var spPs = getPoolState('special');
      if (!spPs.collection[id]) {
        spPs.collection[id] = { count: 0, firstAt: now, lastAt: now };
      }
      spPs.collection[id].count += 1;
      spPs.collection[id].lastAt = now;
      spPs.totalPulls += 1;
      if (rollResult.dupDustGained > 0) {
        _save.fluffDust += rollResult.dupDustGained;
      }
      var spRec = {
        outcome: 'special',
        pool: 'special',
        catId: id,
        rarity: 'SP',
        isDuplicate: rollResult.isDuplicate,
        dust: rollResult.dupDustGained,
        prob: Number((rollResult.probability * 100).toFixed(3)),
        at: now
      };
      ps.history.unshift(spRec);
      spPs.history.unshift(spRec);
      if (ps.history.length > 200) ps.history.length = 200;
      if (spPs.history.length > 200) spPs.history.length = 200;
      return;
    }

    if (!ps.collection[id]) {
      ps.collection[id] = { count: 0, firstAt: now, lastAt: now };
    }
    ps.collection[id].count += 1;
    ps.collection[id].lastAt = now;
    ps.dupStreak = rollResult.nextDupStreak;
    if (rollResult.dupDustGained > 0) {
      _save.fluffDust += rollResult.dupDustGained;
    }
    ps.history.unshift({
      outcome: 'normal',
      pool: poolKey,
      catId: id,
      rarity: rollResult.cat.rarity,
      isDuplicate: rollResult.isDuplicate,
      dust: rollResult.dupDustGained,
      prob: Number((rollResult.probability * 100).toFixed(3)),
      at: now
    });
    if (ps.history.length > 200) {
      ps.history.length = 200;
    }
  }

  // ==================== WebAudio 轻音效 ====================
  function ensureAudioCtx() {
    if (!_soundEnabled) return null;
    try {
      if (!_audioCtx) {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (Ctx) _audioCtx = new Ctx();
      }
      if (_audioCtx && _audioCtx.state === 'suspended') {
        _audioCtx.resume().catch(function () {});
      }
      return _audioCtx;
    } catch (e) {
      return null;
    }
  }

  function playKnockSfx(isHeavy) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isHeavy ? 210 : 320, now);
      osc.frequency.exponentialRampToValueAtTime(isHeavy ? 68 : 95, now + 0.14);
      gain.gain.setValueAtTime(isHeavy ? 0.34 : 0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);

      var osc2 = ctx.createOscillator();
      var gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(isHeavy ? 920 : 1180, now + 0.03);
      osc2.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      gain2.gain.setValueAtTime(0.11, now + 0.03);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.03);
      osc2.stop(now + 0.18);
    } catch (e) { /* ignore */ }
  }

  function playRevealSfx(rarity) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var notes = rarity === 'SP'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : (rarity === 'SSR'
          ? [523.25, 659.25, 783.99, 1046.5]
          : (rarity === 'SR' ? [440, 554.37, 659.25] : [392, 523.25]));
      notes.forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        var t = now + i * 0.06;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(rarity === 'SP' ? 0.15 : (rarity === 'SSR' ? 0.13 : 0.09), t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.47);
      });
    } catch (e) { /* ignore */ }
  }

  function playEmptySfx() {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 0.22);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch (e) { /* ignore */ }
  }

  function playRefreshSfx() {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      [340, 440, 540].forEach(function (f, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        var t = now + i * 0.045;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.07, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.13);
      });
    } catch (e) { /* ignore */ }
  }

  // ==================== 图片预解码工具（含弱网超时兜底） ====================
  var _decodedCache = {};
  function preloadImage(url, timeoutMs) {
    if (!url) return Promise.resolve();
    if (!_decodedCache[url]) {
      _decodedCache[url] = new Promise(function (resolve) {
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () {
          if (typeof img.decode === 'function') {
            img.decode().then(resolve, resolve);
          } else {
            resolve();
          }
        };
        img.onerror = resolve;
        img.src = url;
      });
    }
    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      return Promise.race([
        _decodedCache[url],
        new Promise(function (resolve) { setTimeout(resolve, timeoutMs); })
      ]);
    }
    return _decodedCache[url];
  }

  // ==================== SVG 图标库（零 Emoji） ====================
  var ICONS = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    soundOn: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    soundOff: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  // ==================== 样式注入 ====================
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-world-root {',
      '  position: fixed; inset: 0; z-index: 9500;',
      '  background: radial-gradient(circle at 50% 25%, #2b2421 0%, #171312 100%);',
      '  display: flex; align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  touch-action: manipulation;',
      '}',
      '.rr-stage {',
      '  position: relative; overflow: hidden;',
      '  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.65);',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  transform-origin: center center;',
      '}',
      '.rr-stage.rr-stage--switch { animation: rrFadeIn 0.22s ease-out; }',
      '.rr-stage.rr-shake { animation: rrStageShake 0.24s ease-out; }',
      '@keyframes rrStageShake {',
      '  0% { transform: translate(0, 0); }',
      '  25% { transform: translate(-3px, 2px); }',
      '  50% { transform: translate(3px, -2px); }',
      '  75% { transform: translate(-2px, 1px); }',
      '  100% { transform: translate(0, 0); }',
      '}',
      '.rr-topbar-ctrl {',
      '  position: absolute; right: 2.8%; top: 2.1%; z-index: 60;',
      '  display: flex; align-items: center; gap: 6px;',
      '}',
      '.rr-icon-btn {',
      '  display: inline-flex; align-items: center; justify-content: center; gap: 4px;',
      '  height: 30px; padding: 0 10px; border-radius: 999px;',
      '  border: 1px solid rgba(255, 240, 210, 0.42);',
      '  background: rgba(34, 26, 22, 0.62); color: #F9ECD2;',
      '  font-size: 12px; font-weight: 600; cursor: pointer;',
      '  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);',
      '  transition: transform 0.14s ease, background 0.14s ease;',
      '}',
      '.rr-icon-btn:active { transform: scale(0.93); }',
      '.rr-icon-btn--sq { width: 30px; padding: 0; }',
      '.rr-token-num {',
      '  position: absolute; z-index: 50;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #FFF4D4; font-size: clamp(12px, 3.6cqw, 17px); font-weight: 700;',
      '  text-shadow: 0 1px 3px rgba(0,0,0,0.85); pointer-events: none; letter-spacing: 0.5px;',
      '}',
      '.rr-hotspot {',
      '  position: absolute; z-index: 52; background: transparent; border: none;',
      '  cursor: pointer; padding: 0; outline: none;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-scroll-board {',
      '  position: absolute; z-index: 45;',
      '  display: flex; flex-direction: column; justify-content: center; gap: 3px;',
      '  padding: 2px 8px; box-sizing: border-box; color: #543B28;',
      '  pointer-events: none;',
      '}',
      '.rr-scroll-row {',
      '  display: flex; align-items: center; justify-content: space-between;',
      '  font-size: clamp(9px, 2.55cqw, 12px); font-weight: 700; line-height: 1.15;',
      '}',
      '.rr-scroll-bar {',
      '  width: 100%; height: 4px; border-radius: 999px;',
      '  background: rgba(114, 83, 55, 0.22); overflow: hidden;',
      '}',
      '.rr-scroll-bar-fill {',
      '  height: 100%; border-radius: 999px;',
      '  background: linear-gradient(90deg, #C78942, #E6B55E);',
      '  transition: width 0.35s ease;',
      '}',
      '.rr-scroll-sub {',
      '  font-size: clamp(8px, 2.2cqw, 10.5px); color: #7C5C42; line-height: 1.1;',
      '  display: flex; justify-content: space-between;',
      '}',
      '.rr-cost-one {',
      '  position: absolute; left: 54.4%; top: 92.0%; z-index: 46;',
      '  color: #FFF4D4; font-size: clamp(12px, 3.3cqw, 15px); font-weight: 700;',
      '  text-shadow: 0 1px 4px rgba(0,0,0,0.85); pointer-events: none;',
      '}',
      '.rr-jar {',
      '  position: absolute; cursor: pointer;',
      '  transform-origin: 50% 78%;',
      '  transition: transform 0.16s ease, filter 0.16s ease;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-jar:hover { transform: translateY(-2.5%) scale(1.03); }',
      '.rr-jar:active { transform: scale(0.95); }',
      '.rr-jar img {',
      '  width: 100%; height: 100%; display: block; object-fit: contain; pointer-events: none;',
      '  filter: drop-shadow(0 5px 7px rgba(58, 37, 22, 0.28));',
      '}',
      '.rr-jar.rr-jar--popin { animation: rrJarPopIn 0.34s cubic-bezier(0.22, 1.25, 0.36, 1) both; }',
      '@keyframes rrJarPopIn {',
      '  0% { opacity: 0; transform: scale(0.45) translateY(14%); }',
      '  100% { opacity: 1; transform: scale(1) translateY(0); }',
      '}',
      '.rr-jar.rr-jar--smashing {',
      '  pointer-events: none;',
      '  animation: rrJarFlashShatter 0.30s ease-out forwards;',
      '}',
      '@keyframes rrJarFlashShatter {',
      '  0% { filter: brightness(1); transform: scale(1); opacity: 1; }',
      '  22% { filter: brightness(2.35) drop-shadow(0 0 18px rgba(255,245,200,0.98)); transform: scale(1.09, 0.91) rotate(-3deg); opacity: 1; }',
      '  48% { filter: brightness(2.6) drop-shadow(0 0 24px rgba(255,248,216,1)); transform: scale(1.13, 0.95) rotate(3deg); opacity: 0.92; }',
      '  100% { filter: brightness(1.8); transform: scale(1.24) translateY(-6%); opacity: 0; }',
      '}',
      '.rr-jar.rr-jar--gone { opacity: 0; pointer-events: none; visibility: hidden; }',
      '.rr-hammer {',
      '  position: absolute; z-index: 80; pointer-events: none;',
      '  transform-origin: 78% 82%;',
      '  filter: drop-shadow(0 6px 10px rgba(34, 18, 8, 0.45));',
      '}',
      '.rr-hammer img { width: 100%; height: auto; display: block; }',
      '.rr-hammer.rr-hammer--strike { animation: rrHammerStrike 0.34s linear forwards; }',
      '@keyframes rrHammerStrike {',
      '  0% { opacity: 0; transform: rotate(10deg) scale(0.86); }',
      '  25% { opacity: 1; transform: rotate(30deg) scale(1.04); }',
      '  52% { opacity: 1; transform: rotate(34deg) scale(1.06); }',
      '  82% { opacity: 1; transform: rotate(-36deg) scale(1.0); }',
      '  100% { opacity: 0; transform: rotate(-24deg) scale(0.95); }',
      '}',
      '.rr-shard {',
      '  position: absolute; z-index: 78; pointer-events: none; border-radius: 3px;',
      '  animation: rrShardFly 0.42s cubic-bezier(0.15, 0.72, 0.32, 1) forwards;',
      '}',
      '@keyframes rrShardFly {',
      '  0% { opacity: 1; transform: translate(0, 0) rotate(0deg) scale(1); }',
      '  100% { opacity: 0; transform: translate(var(--tx), var(--ty)) rotate(var(--rot)) scale(0.3); }',
      '}',
      /* 单敲 & 十连覆盖层（避开全局 style.css 的 [class*="-overlay"] 规则） */
      '.rr-reveal-layer {',
      '  position: fixed; inset: 0; z-index: 9600;',
      '  background: rgba(12, 9, 8, 0.86);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  animation: rrFadeIn 0.22s ease-out;',
      '}',
      '@keyframes rrFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-single-ribbon {',
      '  position: absolute; left: 11.4%; top: 26.2%; width: 7.8%; height: 24.8%; z-index: 20;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center;',
      '  pointer-events: none; overflow: visible;',
      '}',
      '.rr-single-name-vert {',
      '  writing-mode: vertical-rl; text-orientation: upright; white-space: nowrap;',
      '  color: #FFF8E6; font-size: clamp(11px, 3.3cqw, 16px); font-weight: 800;',
      '  letter-spacing: 1px; line-height: 1.05;',
      '  text-shadow: 0 0 10px rgba(246, 206, 114, 0.9), 0 2px 5px rgba(40, 22, 6, 0.95);',
      '  animation: rrNameSlide 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;',
      '}',
      '.rr-single-name-vert--long {',
      '  font-size: clamp(9.5px, 2.7cqw, 13.5px); letter-spacing: 0.4px;',
      '}',
      '@keyframes rrNameSlide {',
      '  0% { opacity: 0; transform: translateY(-14px); }',
      '  100% { opacity: 1; transform: translateY(0); }',
      '}',
      '.rr-single-pet-wrap {',
      '  position: absolute; left: 50%; top: 49.5%; width: 58%; z-index: 15;',
      '  transform: translate(-50%, -50%);',
      '  display: flex; flex-direction: column; align-items: center; pointer-events: none;',
      '}',
      '.rr-single-aura {',
      '  position: absolute; width: 92%; aspect-ratio: 1; border-radius: 50%;',
      '  filter: blur(26px); opacity: 0.72; z-index: -1;',
      '  animation: rrAuraPulse 2.4s ease-in-out infinite alternate;',
      '}',
      '@keyframes rrAuraPulse {',
      '  from { transform: scale(0.92); opacity: 0.56; }',
      '  to { transform: scale(1.08); opacity: 0.85; }',
      '}',
      '.rr-single-pet-img {',
      '  width: 100%; height: auto; max-height: 46vh; object-fit: contain;',
      '  filter: drop-shadow(0 14px 24px rgba(0, 0, 0, 0.55));',
      '  animation: rrPetBounce 0.44s cubic-bezier(0.2, 1.32, 0.36, 1) both;',
      '}',
      '@keyframes rrPetBounce {',
      '  0% { opacity: 0; transform: scale(0.45) translateY(24px); }',
      '  100% { opacity: 1; transform: scale(1) translateY(0); }',
      '}',
      '.rr-single-meta {',
      '  position: absolute; left: 50%; top: 69.5%; transform: translateX(-50%); z-index: 20;',
      '  display: flex; align-items: center; gap: 8px; white-space: nowrap;',
      '}',
      '.rr-pill-badge {',
      '  padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;',
      '  letter-spacing: 0.6px; box-shadow: 0 3px 10px rgba(0,0,0,0.45);',
      '}',
      '.rr-pill-new { background: linear-gradient(135deg, #D94E3B, #F28B50); color: #FFF8EE; }',
      '.rr-pill-dup { background: rgba(48, 36, 28, 0.88); border: 1px solid #E2B368; color: #F9DC9E; }',
      '.rr-single-hint {',
      '  position: absolute; left: 50%; bottom: 8.5%; transform: translateX(-50%); z-index: 20;',
      '  color: rgba(255, 244, 224, 0.72); font-size: 12px; letter-spacing: 2px;',
      '  pointer-events: none;',
      '}',
      /* 十连 4-4-2 网格 */
      '.rr-ten-grid {',
      '  position: absolute; left: 5.5%; top: 32.0%; width: 89%; z-index: 20;',
      '  display: flex; flex-direction: column; gap: 10px; align-items: center;',
      '}',
      '.rr-ten-row {',
      '  display: flex; justify-content: center; gap: 8px; width: 100%;',
      '}',
      '.rr-ten-card {',
      '  position: relative; width: 22.8%; aspect-ratio: 0.86;',
      '  border-radius: 14px; padding: 5px 4px 4px;',
      '  box-sizing: border-box;',
      '  background: rgba(28, 22, 20, 0.76);',
      '  border: 1.5px solid rgba(242, 214, 158, 0.45);',
      '  display: flex; flex-direction: column; align-items: center; justify-content: space-between;',
      '  cursor: pointer; backdrop-filter: blur(4px);',
      '  animation: rrTenCardIn 0.34s cubic-bezier(0.22, 1.25, 0.36, 1) both;',
      '}',
      '@keyframes rrTenCardIn {',
      '  0% { opacity: 0; transform: scale(0.55) translateY(14px); }',
      '  100% { opacity: 1; transform: scale(1) translateY(0); }',
      '}',
      '.rr-ten-card-img-box {',
      '  width: 86%; aspect-ratio: 1; border-radius: 50%; overflow: hidden;',
      '  background: radial-gradient(circle, rgba(255,244,218,0.16), rgba(0,0,0,0.22));',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-ten-card-img-box img { width: 96%; height: 96%; object-fit: contain; }',
      '.rr-ten-card--empty {',
      '  background: rgba(34, 28, 25, 0.56); border-color: rgba(196, 174, 144, 0.34) !important;',
      '  box-shadow: none !important;',
      '}',
      '.rr-ten-card--empty .rr-ten-card-img-box svg { width: 78%; height: 78%; opacity: 0.85; }',
      '.rr-single-empty-svg { width: 58%; max-width: 190px; aspect-ratio: 1; animation: rrPetBounce 0.42s cubic-bezier(0.2, 1.25, 0.36, 1) both; }',
      '.rr-single-empty-svg svg { width: 100%; height: 100%; display: block; filter: drop-shadow(0 10px 18px rgba(0,0,0,0.45)); }',
      '.rr-ten-card-name {',
      '  color: #FFF4DD; font-size: clamp(9px, 2.7cqw, 12px); font-weight: 700;',
      '  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
      '  text-shadow: 0 1px 2px rgba(0,0,0,0.9);',
      '}',
      '.rr-ten-tag {',
      '  position: absolute; top: -5px; right: -4px; z-index: 5;',
      '  padding: 1px 5px; border-radius: 6px; font-size: 9px; font-weight: 800;',
      '  line-height: 1.3; box-shadow: 0 2px 6px rgba(0,0,0,0.55);',
      '}',
      '.rr-ten-tag--dup { background: #B84231; color: #FFF5E8; border: 1px solid #F6B98E; }',
      '.rr-ten-tag--new { background: #D99B38; color: #2E1904; border: 1px solid #FFF0BE; }',
      '.rr-ten-rarity {',
      '  position: absolute; top: -5px; left: -4px; z-index: 5;',
      '  padding: 1px 4px; border-radius: 5px; font-size: 8.5px; font-weight: 800;',
      '  line-height: 1.3;',
      '}',
      '.rr-ten-summary {',
      '  position: absolute; left: 50%; top: 71.2%; transform: translateX(-50%); z-index: 20;',
      '  padding: 4px 12px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(24, 18, 15, 0.72); border: 1px solid rgba(236, 204, 146, 0.35);',
      '  color: #F7E5C0; font-size: clamp(10px, 2.8cqw, 12.5px);',
      '}',
      /* 手札 & 杂货铺弹窗 */
      '.rr-sheet-backdrop {',
      '  position: fixed; inset: 0; z-index: 9700;',
      '  background: rgba(16, 12, 10, 0.72); backdrop-filter: blur(4px);',
      '  display: flex; align-items: center; justify-content: center; padding: 14px;',
      '}',
      /* 敲锤手札.png (1406x2048) 专属可视化弹窗舞台 */
      '.rr-hb-stage {',
      '  position: relative; overflow: hidden; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  width: min(430px, 94vw, calc(88dvh * 1406 / 2048));',
      '  aspect-ratio: 1406 / 2048; max-height: 90dvh;',
      '  filter: drop-shadow(0 20px 44px rgba(0, 0, 0, 0.58));',
      '  color: #3C2B1E; container-type: inline-size;',
      '}',
      '.rr-hb-close-hit {',
      '  position: absolute; right: 0.8%; top: 1.6%; width: 8.4%; height: 5.6%; z-index: 30;',
      '  background: transparent; border: none; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-hb-main-tabs {',
      '  position: absolute; left: 4.5%; top: 9.8%; width: 91.0%; height: 5.4%; z-index: 25;',
      '  display: grid; grid-template-columns: 1fr 1fr;',
      '}',
      '.rr-hb-main-tab {',
      '  position: relative; background: transparent; border: none; padding: 0; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: center;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-hb-main-tab.active::after {',
      '  content: ""; position: absolute; left: 16%; right: 16%; bottom: 4%; height: 3px;',
      '  border-radius: 999px; background: linear-gradient(90deg, #C87F32, #E6B254);',
      '}',
      '.rr-hb-body {',
      '  position: absolute; left: 6.4%; top: 17.2%; width: 87.2%; height: 74.2%; z-index: 20;',
      '  display: flex; flex-direction: column; overflow: hidden;',
      '  padding: 8px 8px 6px; box-sizing: border-box;',
      '}',
      '.rr-hb-scroll {',
      '  flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; padding-right: 2px;',
      '  scrollbar-width: none;',
      '}',
      '.rr-hb-scroll::-webkit-scrollbar { display: none; }',
      '.rr-hb-footer {',
      '  position: absolute; left: 16%; bottom: 1.8%; width: 68%; height: 5.2%; z-index: 22;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #6B523B; font-size: clamp(10px, 3.0cqw, 12.5px); font-weight: 700;',
      '  pointer-events: none; white-space: nowrap;',
      '}',
      '.rr-sheet {',
      '  width: min(440px, 100%); max-height: 86dvh;',
      '  background: linear-gradient(180deg, #FAF4E8 0%, #F1E6D3 100%);',
      '  border: 1.5px solid #C8AA7D; border-radius: 18px;',
      '  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.55);',
      '  display: flex; flex-direction: column; overflow: hidden; color: #3C2B1E;',
      '}',
      '.rr-sheet-head {',
      '  display: flex; align-items: center; justify-content: space-between;',
      '  padding: 12px 14px; border-bottom: 1px solid rgba(160, 126, 84, 0.25);',
      '  background: rgba(255, 250, 240, 0.7);',
      '}',
      '.rr-sheet-title { font-size: 15px; font-weight: 800; letter-spacing: 1px; }',
      '.rr-sheet-close {',
      '  width: 28px; height: 28px; border-radius: 50%; border: 1px solid rgba(140, 108, 72, 0.35);',
      '  background: rgba(255,255,255,0.6); color: #543B28; cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '}',
      '.rr-tabs {',
      '  display: flex; gap: 6px; padding: 8px 12px; border-bottom: 1px solid rgba(160, 126, 84, 0.18);',
      '}',
      '.rr-tab {',
      '  flex: 1; padding: 6px 8px; border-radius: 10px; border: 1px solid transparent;',
      '  background: rgba(154, 120, 82, 0.1); color: #6E523A; font-size: 12px; font-weight: 700;',
      '  cursor: pointer;',
      '}',
      '.rr-tab.active {',
      '  background: #5C402B; color: #FFF5E2; border-color: #3E2A1B;',
      '}',
      '.rr-sheet-body {',
      '  padding: 12px; overflow-y: auto; flex: 1; -webkit-overflow-scrolling: touch;',
      '}',
      '.rr-codex-grid {',
      '  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px;',
      '}',
      '.rr-codex-item {',
      '  position: relative; border-radius: 12px; padding: 6px 4px 5px;',
      '  background: rgba(255, 252, 245, 0.85); border: 1px solid rgba(176, 144, 102, 0.32);',
      '  display: flex; flex-direction: column; align-items: center; gap: 3px;',
      '  cursor: pointer;',
      '}',
      '.rr-codex-item.locked { opacity: 0.56; background: rgba(226, 214, 196, 0.6); }',
      '.rr-codex-item.locked img { filter: grayscale(1) brightness(0.42); }',
      '.rr-codex-item img { width: 58px; height: 58px; object-fit: contain; }',
      '.rr-codex-name { font-size: 11px; font-weight: 700; color: #422F20; text-align: center; }',
      '.rr-codex-cnt {',
      '  position: absolute; top: 3px; right: 4px; font-size: 9.5px; font-weight: 800;',
      '  padding: 1px 4px; border-radius: 6px; background: #5C402B; color: #FFF2D6;',
      '}',
      '.rr-codex-r {',
      '  position: absolute; top: 3px; left: 4px; font-size: 8.5px; font-weight: 800;',
      '  padding: 1px 4px; border-radius: 5px;',
      '}',
      '.rr-math-card {',
      '  background: rgba(255, 252, 246, 0.9); border: 1px solid rgba(176, 144, 102, 0.35);',
      '  border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; font-size: 12px; line-height: 1.6;',
      '}',
      '.rr-shop-row {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  padding: 10px 12px; border-radius: 12px; margin-bottom: 8px;',
      '  background: rgba(255, 252, 245, 0.92); border: 1px solid rgba(176, 144, 102, 0.35);',
      '}',
      '.rr-shop-btn {',
      '  padding: 6px 12px; border-radius: 999px; border: none; cursor: pointer;',
      '  background: linear-gradient(135deg, #B87932, #D89B49); color: #FFF9EC;',
      '  font-size: 12px; font-weight: 700; white-space: nowrap;',
      '}',
      '.rr-shop-btn:disabled { opacity: 0.45; cursor: not-allowed; }',
      '.rr-toast {',
      '  position: fixed; left: 50%; top: 12%; transform: translateX(-50%); z-index: 9800;',
      '  padding: 7px 16px; border-radius: 999px;',
      '  background: rgba(34, 24, 18, 0.9); border: 1px solid rgba(242, 206, 142, 0.55);',
      '  color: #FFF4DC; font-size: 12.5px; font-weight: 600; pointer-events: none;',
      '  box-shadow: 0 8px 24px rgba(0,0,0,0.45); white-space: nowrap;',
      '}',
      /* 主页面全景庭院与底部招募/任务图标 */
      '.rr-home-shell {',
      '  position: relative; width: 100%; height: 100%; overflow: hidden;',
      '  background: #231D1A;',
      '}',
      '.rr-home-pano {',
      '  position: absolute; inset: 0; overflow-x: auto; overflow-y: hidden;',
      '  -webkit-overflow-scrolling: touch; scrollbar-width: none; cursor: grab;',
      '}',
      '.rr-home-pano::-webkit-scrollbar { display: none; }',
      '.rr-home-pano.dragging { cursor: grabbing; }',
      '.rr-home-pano-inner {',
      '  position: relative; height: 100%; width: max(100vw, calc(100dvh * 2342 / 1728));',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '}',
      '.rr-home-dock {',
      '  position: absolute; left: 50%; bottom: max(14px, env(safe-area-inset-bottom, 14px));',
      '  transform: translateX(-50%); z-index: 65;',
      '  display: flex; align-items: flex-end; justify-content: center; gap: 13px;',
      '}',
      '.rr-home-dock-btn {',
      '  position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px;',
      '  background: none; border: none; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.16s cubic-bezier(0.22, 1.25, 0.36, 1);',
      '}',
      '.rr-home-dock-btn:hover { transform: translateY(-2px) scale(1.04); }',
      '.rr-home-dock-btn:active { transform: scale(0.93); }',
      '.rr-home-dock-icon {',
      '  width: 54px; height: 54px; border-radius: 50%;',
      '  background-repeat: no-repeat; background-size: 200% 100%;',
      '  filter: drop-shadow(0 5px 10px rgba(34, 20, 12, 0.34));',
      '}',
      '.rr-home-dock-icon--recruit { background-position: 0% 50%; }',
      '.rr-home-dock-icon--task { background-position: 100% 50%; }',
      '.rr-home-dock-icon--bag { background-size: 100% 100%; background-position: center; }',
      '.rr-home-dock-icon--adventure { background-size: 100% 100%; background-position: center; }',
      '.rr-home-dock-label {',
      '  padding: 1px 9px; border-radius: 999px;',
      '  background: rgba(58, 39, 25, 0.82); border: 1px solid rgba(246, 224, 182, 0.65);',
      '  color: #FFF6E3; font-size: 11px; font-weight: 800; letter-spacing: 1.5px;',
      '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);',
      '}',
      '.rr-dock-dot {',
      '  position: absolute; top: 2px; right: 2px; width: 9px; height: 9px; border-radius: 50%;',
      '  background: #DF483B; border: 1.5px solid #FFF7E8; box-shadow: 0 2px 5px rgba(0,0,0,0.4);',
      '}',
      '.rr-back-img-btn {',
      '  width: 34px; height: 34px; padding: 0; border: none; background: transparent;',
      '  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));',
      '}',
      '.rr-back-img-btn:active { transform: scale(0.91); }',
      '.rr-back-img-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 主页面建筑热区：美绒苑 */
      '.rr-bldg-hotspot {',
      '  position: absolute; z-index: 22; background: transparent; border: none; padding: 0;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  display: flex; align-items: flex-start; justify-content: center;',
      '}',
      '.rr-bldg-meirong { left: 35.8%; top: 23.5%; width: 23.4%; height: 18.8%; }',
      '.rr-bldg-yizhan { left: 6.2%; top: 18.0%; width: 23.6%; height: 24.8%; }',
      '.rr-bldg-yizhan .rr-bldg-plaque { margin-top: 26%; }',
      '.rr-bldg-plaque {',
      '  position: relative; margin-top: 17.5%; padding: 2px 10px; border-radius: 999px;',
      '  background: rgba(58, 39, 25, 0.78); border: 1px solid rgba(246, 224, 182, 0.68);',
      '  color: #FFF6E3; font-size: 11px; font-weight: 800; letter-spacing: 1.8px;',
      '  box-shadow: 0 3px 10px rgba(24, 16, 10, 0.35);',
      '  transition: transform 0.16s ease, background 0.16s ease;',
      '}',
      '.rr-bldg-hotspot:hover .rr-bldg-plaque { transform: translateY(-2px) scale(1.04); background: rgba(78, 52, 32, 0.9); }',
      '.rr-bldg-hotspot:active .rr-bldg-plaque { transform: scale(0.95); }',
      '.rr-bldg-dot {',
      '  position: absolute; top: -3px; right: -3px; width: 9px; height: 9px; border-radius: 50%;',
      '  background: #E04A38; border: 1.5px solid #FFF7E8; box-shadow: 0 2px 5px rgba(0,0,0,0.4);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ==================== 舞台尺寸计算（零偏移） ====================
  function applyStageGeometry(el, stageDef) {
    if (!el || !stageDef) return;
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 844;
    var aspect = stageDef.aspect;
    var w = vw;
    var h = w / aspect;
    if (h > vh) {
      h = vh;
      w = h * aspect;
    }
    el.style.width = Math.floor(w) + 'px';
    el.style.height = Math.floor(h) + 'px';
    el.style.containerType = 'inline-size';
  }

  function applyBoxRect(el, rect) {
    if (!el || !rect) return;
    if (rect.left !== undefined) el.style.left = rect.left;
    if (rect.top !== undefined) el.style.top = rect.top;
    if (rect.width !== undefined) el.style.width = rect.width;
    if (rect.height !== undefined) el.style.height = rect.height;
  }

  function showToast(msg) {
    var old = document.getElementById('rr-toast-el');
    if (old) old.remove();
    if (_toastTimer) clearTimeout(_toastTimer);
    var div = document.createElement('div');
    div.id = 'rr-toast-el';
    div.className = 'rr-toast';
    div.textContent = msg;
    document.body.appendChild(div);
    _toastTimer = setTimeout(function () {
      if (div.parentNode) div.remove();
    }, 2000);
  }

  // ==================== 陶片碎裂粒子 ====================
  function spawnShatterParticles(stageEl, jarSlot, poolCfg) {
    var cx = jarSlot.left + jarSlot.width * 0.5;
    var jarHeightPct = (jarSlot.width / poolCfg.jarRatioWH) * poolCfg.stage.aspect;
    var cy = jarSlot.top + jarHeightPct * 0.45;
    var colors = ['#F7E6BE', '#E8C589', '#FFF7DF', '#D9A557', '#FBE29D'];
    for (var i = 0; i < 14; i++) {
      var p = document.createElement('div');
      p.className = 'rr-shard';
      var angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      var dist = 34 + Math.random() * 54;
      var tx = Math.cos(angle) * dist;
      var ty = Math.sin(angle) * dist - 14;
      var size = 5 + Math.random() * 7;
      p.style.left = cx + '%';
      p.style.top = cy + '%';
      p.style.width = size + 'px';
      p.style.height = (size * (0.6 + Math.random() * 0.7)) + 'px';
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--tx', tx.toFixed(1) + 'px');
      p.style.setProperty('--ty', ty.toFixed(1) + 'px');
      p.style.setProperty('--rot', Math.floor((Math.random() - 0.5) * 320) + 'deg');
      stageEl.appendChild(p);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.remove(); }, 450);
      })(p);
    }
  }

  // ==================== 锤子落下动画 ====================
  function spawnHammerStrike(stageEl, hammerUrl, leftPct, topPct, widthPct) {
    var wrap = document.createElement('div');
    wrap.className = 'rr-hammer rr-hammer--strike';
    wrap.style.left = leftPct + '%';
    wrap.style.top = topPct + '%';
    wrap.style.width = widthPct + '%';
    var img = document.createElement('img');
    img.src = hammerUrl;
    img.alt = '';
    wrap.appendChild(img);
    stageEl.appendChild(wrap);
    setTimeout(function () {
      if (wrap.parentNode) wrap.remove();
    }, 370);
  }

  // ==================== 主舞台局部状态刷新 ====================
  function refreshMainHud() {
    var root = document.getElementById(ROOT_ID);
    if (!root) return;
    var poolKey = getActivePoolKey();
    var poolCfg = getPoolConfig(poolKey);
    var ps = getPoolState(poolKey);

    var numEl = root.querySelector('.rr-token-num');
    if (numEl) numEl.textContent = String(_save.tokens);

    var analytics = getMath().getAnalytics(ps, { pool: poolCfg.pool });
    var intactCount = ps.batchJars.filter(Boolean).length;
    var scrollEl = root.querySelector('.rr-scroll-board');
    if (scrollEl) {
      var pct = Math.round((analytics.ownedUnique / analytics.totalPoolSize) * 100);
      scrollEl.innerHTML =
        '<div class="rr-scroll-row">' +
          '<span>已收录 ' + analytics.ownedUnique + '/' + analytics.totalPoolSize + '</span>' +
          '<span>余罐 ' + intactCount + '/10</span>' +
        '</div>' +
        '<div class="rr-scroll-bar"><div class="rr-scroll-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="rr-scroll-sub">' +
          '<span>累计敲击 ' + ps.totalPulls + ' 次</span>' +
          '<span>毛团 ' + _save.fluffDust + '</span>' +
        '</div>';
    }
  }

  function renderJars(stageEl, poolKey, withPopIn) {
    var poolCfg = getPoolConfig(poolKey);
    var ps = getPoolState(poolKey);
    var oldJars = stageEl.querySelectorAll('.rr-jar');
    oldJars.forEach(function (n) { n.remove(); });

    poolCfg.jarSlots.forEach(function (slot) {
      var intact = !!ps.batchJars[slot.index];
      var btn = document.createElement('div');
      btn.className = 'rr-jar' + (intact ? (withPopIn ? ' rr-jar--popin' : '') : ' rr-jar--gone');
      btn.dataset.slotIndex = String(slot.index);
      btn.style.left = slot.left + '%';
      btn.style.top = slot.top + '%';
      btn.style.width = slot.width + '%';
      btn.style.aspectRatio = poolCfg.jarAspect;
      btn.style.zIndex = String(slot.zIndex);
      if (withPopIn) {
        btn.style.animationDelay = (slot.index * 28) + 'ms';
      }
      var img = document.createElement('img');
      img.src = poolCfg.jarUrl;
      img.alt = poolCfg.petNoun + '罐';
      btn.appendChild(img);
      btn.addEventListener('click', function () {
        handleSingleKnock(poolKey, slot, btn, stageEl);
      });
      stageEl.appendChild(btn);
    });
  }

  // ==================== 单次敲击流程 ====================
  function handleSingleKnock(poolKey, slot, jarEl, stageEl) {
    var ps = getPoolState(poolKey);
    if (_isAnimating || !ps.batchJars[slot.index]) return;
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    if (_save.tokens < cfg.singleCost) {
      showToast('敲锤券不足，可在杂货铺兑换或领取补给');
      openShopSheet();
      return;
    }

    var poolCfg = getPoolConfig(poolKey);
    var spData = getSpecialData();
    _isAnimating = true;
    _save.tokens -= cfg.singleCost;
    var salt = (ps.batchSeed ^ ((slot.index + 1) * 2654435761) ^ (ps.totalPulls * 1013904223)) >>> 0;
    var result = getMath().rollSingle(ps, {
      pool: poolCfg.pool,
      specialPool: spData ? spData.SPECIAL_POOL : null,
      specialCollection: getPoolState('special').collection,
      entropySalt: salt
    });
    ps.batchJars[slot.index] = false;
    applyRollToPool(poolKey, result);
    persistSave();
    refreshMainHud();

    // 动效期间同步预解码目标绒绒 PNG（空罐无需解码，最多等待 450ms 防弱网阻塞）
    var imgPromise = (result.cat && result.cat.imageUrl) ? preloadImage(result.cat.imageUrl, 450) : Promise.resolve();

    // 1. 锤子出现在目标罐右上方并落下
    spawnHammerStrike(
      stageEl,
      poolCfg.hammerUrl,
      slot.left + slot.width * poolCfg.ui.hammerOffsetX,
      slot.top + poolCfg.ui.hammerOffsetY,
      poolCfg.ui.hammerWidth
    );

    // 2. 撞击瞬间：音效 + 震屏 + 罐子高亮破碎消失
    setTimeout(function () {
      playKnockSfx(false);
      stageEl.classList.remove('rr-shake');
      void stageEl.offsetWidth;
      stageEl.classList.add('rr-shake');
      jarEl.classList.add('rr-jar--smashing');
      spawnShatterParticles(stageEl, slot, poolCfg);
    }, 185);

    // 3. 540ms 后进入单敲揭晓页
    setTimeout(function () {
      jarEl.classList.remove('rr-jar--smashing');
      jarEl.classList.add('rr-jar--gone');
      imgPromise.then(function () {
        _isAnimating = false;
        openSingleResultOverlay(result, poolKey);
      });
    }, 540);
  }

  // ==================== 大锤十连流程 ====================
  function handleTenKnock(poolKey, stageEl) {
    if (_isAnimating) return;
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    if (_save.tokens < cfg.tenCost) {
      showToast('敲锤券不足 10 枚，请前往杂货铺补给');
      openShopSheet();
      return;
    }

    var poolCfg = getPoolConfig(poolKey);
    var ps = getPoolState(poolKey);
    var spData = getSpecialData();
    _isAnimating = true;
    _save.tokens -= cfg.tenCost;
    var salt = (ps.batchSeed ^ Date.now() ^ (ps.totalPulls * 1664525)) >>> 0;
    var tenPack = getMath().rollTen(ps, {
      pool: poolCfg.pool,
      specialPool: spData ? spData.SPECIAL_POOL : null,
      specialCollection: getPoolState('special').collection,
      entropySalt: salt
    });
    tenPack.results.forEach(function (r) {
      applyRollToPool(poolKey, r);
    });

    var hadMissing = ps.batchJars.some(function (v) { return !v; });
    if (hadMissing) {
      ps.batchJars = [true, true, true, true, true, true, true, true, true, true];
      renderJars(stageEl, poolKey, true);
    }

    // 后台并发预解码非空绒绒图（最多等待 550ms 防弱网阻塞）
    var decodePromises = tenPack.results.map(function (r) {
      return (r.cat && r.cat.imageUrl) ? preloadImage(r.cat.imageUrl, 550) : Promise.resolve();
    });

    var startDelay = hadMissing ? 180 : 0;
    setTimeout(function () {
      spawnHammerStrike(
        stageEl,
        poolCfg.hammerUrl,
        poolCfg.ui.tenHammerLeft,
        poolCfg.ui.tenHammerTop,
        poolCfg.ui.tenHammerWidth
      );
      setTimeout(function () {
        playKnockSfx(true);
        stageEl.classList.remove('rr-shake');
        void stageEl.offsetWidth;
        stageEl.classList.add('rr-shake');

        var jarNodes = stageEl.querySelectorAll('.rr-jar');
        jarNodes.forEach(function (node, idx) {
          setTimeout(function () {
            node.classList.add('rr-jar--smashing');
            if (poolCfg.jarSlots[idx]) spawnShatterParticles(stageEl, poolCfg.jarSlots[idx], poolCfg);
          }, idx * 28);
        });
      }, 175);

      setTimeout(function () {
        ps.batchJars = [false, false, false, false, false, false, false, false, false, false];
        persistSave();
        refreshMainHud();
        var jarNodes = stageEl.querySelectorAll('.rr-jar');
        jarNodes.forEach(function (node) {
          node.classList.remove('rr-jar--smashing');
          node.classList.add('rr-jar--gone');
        });
        Promise.all(decodePromises).then(function () {
          _isAnimating = false;
          openTenResultOverlay(poolKey, tenPack, stageEl);
        });
      }, 660);
    }, startDelay);
  }

  // ==================== 换一批 ====================
  function handleRefreshBatch(poolKey, stageEl) {
    if (_isAnimating) return;
    var ps = getPoolState(poolKey);
    ps.batchSeed = (Date.now() ^ Math.floor(Math.random() * 0xfffffff)) >>> 0;
    ps.batchJars = [true, true, true, true, true, true, true, true, true, true];
    persistSave();
    playRefreshSfx();
    renderJars(stageEl, poolKey, true);
    refreshMainHud();
    showToast('已换上一批崭新绒绒罐');
  }

  // ==================== 猫/犬招募池无缝切换 ====================
  function switchPool(targetPoolKey) {
    if (_isAnimating) return;
    if (targetPoolKey === 'dog' && !getDogData()) {
      showToast('犬绒招募池数据未加载');
      return;
    }
    var nextKey = targetPoolKey === 'dog' ? 'dog' : 'cat';
    if (_save.activePool === nextKey) return;
    _save.activePool = nextKey;
    persistSave();
    playRefreshSfx();

    var poolCfg = getPoolConfig(nextKey);
    preloadImage(poolCfg.bgUrl);
    preloadImage(poolCfg.jarUrl);
    preloadImage(poolCfg.hammerUrl);

    renderMainStage(true);
    showToast('已切换至' + poolCfg.label + '池');
  }

  // ==================== 单敲揭晓页 (单敲.jpg，兼容普通/特殊异兽/空罐子) ====================
  function openSingleResultOverlay(result, poolKey) {
    var catData = getCatData();
    var spData = getSpecialData();

    var overlay = document.createElement('div');
    overlay.className = 'rr-reveal-layer open';

    var stage = document.createElement('div');
    stage.className = 'rr-stage';
    stage.style.backgroundImage = 'url("' + catData.getAssetUrl('singleResultBg') + '")';
    applyStageGeometry(stage, catData.STAGES.singleResult);

    var ribbon = document.createElement('div');
    ribbon.className = 'rr-single-ribbon';
    var petWrap = document.createElement('div');
    petWrap.className = 'rr-single-pet-wrap';
    var meta = document.createElement('div');
    meta.className = 'rr-single-meta';

    if (result.isEmpty || !result.cat) {
      playEmptySfx();
      ribbon.innerHTML = '<div class="rr-single-name-vert">空空如也</div>';
      petWrap.innerHTML =
        '<div class="rr-single-aura" style="background: radial-gradient(circle, rgba(226, 206, 174, 0.32) 0%, transparent 72%);"></div>' +
        '<div class="rr-single-empty-svg">' + (spData ? spData.EMPTY_JAR_SVG : '') + '</div>';
      meta.innerHTML =
        '<span class="rr-pill-badge rr-pill-dup">空罐子</span>' +
        '<span class="rr-pill-badge rr-pill-dup">拾得碎毛团 +' + (result.dupDustGained || 3) + '</span>';
    } else {
      var rCfg = getRarityConfig(result.cat.rarity);
      playRevealSfx(result.cat.rarity);

      var nameCls = 'rr-single-name-vert' + (result.cat.fullName.length >= 7 ? ' rr-single-name-vert--long' : '');
      ribbon.innerHTML = '<div class="' + nameCls + '">' + result.cat.fullName + '</div>';

      petWrap.innerHTML =
        '<div class="rr-single-aura" style="background: radial-gradient(circle, ' + rCfg.glow + ' 0%, transparent 72%);"></div>' +
        '<img class="rr-single-pet-img" src="' + result.cat.imageUrl + '" alt="' + result.cat.fullName + '" />';

      meta.innerHTML =
        '<span class="rr-pill-badge" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' +
          rCfg.code + ' · ' + rCfg.label +
        '</span>' +
        (result.isDuplicate
          ? '<span class="rr-pill-badge rr-pill-dup">重复 · 毛团 +' + result.dupDustGained + '</span>'
          : '<span class="rr-pill-badge rr-pill-new">NEW 新收录</span>');
    }

    var hint = document.createElement('div');
    hint.className = 'rr-single-hint';
    hint.textContent = '轻触任意处返回';

    stage.appendChild(ribbon);
    stage.appendChild(petWrap);
    stage.appendChild(meta);
    stage.appendChild(hint);
    overlay.appendChild(stage);
    document.body.appendChild(overlay);

    var openedAt = Date.now();
    overlay.addEventListener('click', function () {
      if (Date.now() - openedAt < 320) return;
      overlay.remove();
      var ps = getPoolState(poolKey || getActivePoolKey());
      if (ps.batchJars.every(function (v) { return !v; })) {
        showToast('本批 10 罐已敲空，点击「换一批」补满新罐');
      }
    });
  }

  // ==================== 十连揭晓页 (十连.jpg，含 SP 异兽与空罐子) ====================
  function openTenResultOverlay(poolKey, tenPack, mainStageEl) {
    var catData = getCatData();
    var spData = getSpecialData();
    var sfxTier = tenPack.summary.specialCount > 0 ? 'SP' : (tenPack.summary.ssrCount > 0 ? 'SSR' : 'SR');
    playRevealSfx(sfxTier);

    var overlay = document.createElement('div');
    overlay.className = 'rr-reveal-layer open';

    var stage = document.createElement('div');
    stage.className = 'rr-stage';
    stage.style.backgroundImage = 'url("' + catData.getAssetUrl('tenResultBg') + '")';
    applyStageGeometry(stage, catData.STAGES.tenResult);

    var grid = document.createElement('div');
    grid.className = 'rr-ten-grid';
    var rowSlices = [
      tenPack.results.slice(0, 4),
      tenPack.results.slice(4, 8),
      tenPack.results.slice(8, 10)
    ];

    var cardIdx = 0;
    rowSlices.forEach(function (rowItems) {
      var rowEl = document.createElement('div');
      rowEl.className = 'rr-ten-row';
      rowItems.forEach(function (item) {
        var idxCopy = cardIdx++;
        var card = document.createElement('div');
        card.style.animationDelay = (idxCopy * 45) + 'ms';

        if (item.isEmpty || !item.cat) {
          card.className = 'rr-ten-card rr-ten-card--empty';
          card.innerHTML =
            '<span class="rr-ten-tag rr-ten-tag--dup" style="background:rgba(92,76,62,0.92);border-color:rgba(218,196,162,0.55);">+' + (item.dupDustGained || 3) + '</span>' +
            '<div class="rr-ten-card-img-box">' + (spData ? spData.EMPTY_JAR_SVG : '') + '</div>' +
            '<div class="rr-ten-card-name" style="color:#D8C7AE;">空罐</div>';
          card.addEventListener('click', function (ev) {
            ev.stopPropagation();
            showToast('这只罐子空空如也，拾得碎毛团 +' + (item.dupDustGained || 3));
          });
        } else {
          var rCfg = getRarityConfig(item.cat.rarity);
          card.className = 'rr-ten-card';
          card.style.borderColor = rCfg.accent;
          card.style.boxShadow = '0 0 12px ' + rCfg.glow;

          card.innerHTML =
            '<span class="rr-ten-rarity" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
            (item.isDuplicate
              ? '<span class="rr-ten-tag rr-ten-tag--dup">重复</span>'
              : '<span class="rr-ten-tag rr-ten-tag--new">NEW</span>') +
            '<div class="rr-ten-card-img-box"><img src="' + item.cat.imageUrl + '" alt="' + item.cat.shortName + '" /></div>' +
            '<div class="rr-ten-card-name">' + item.cat.shortName + '</div>';

          card.addEventListener('click', function (ev) {
            ev.stopPropagation();
            openSingleResultOverlay(item, poolKey);
          });
        }
        rowEl.appendChild(card);
      });
      grid.appendChild(rowEl);
    });

    var summaryParts = [
      '新收录 ' + tenPack.summary.newCount,
      '重复 ' + tenPack.summary.dupCount
    ];
    if (tenPack.summary.specialCount > 0) summaryParts.push('异兽 ' + tenPack.summary.specialCount);
    if (tenPack.summary.ssrCount > 0) summaryParts.push('绝密 ' + tenPack.summary.ssrCount);
    if (tenPack.summary.emptyCount > 0) summaryParts.push('空罐 ' + tenPack.summary.emptyCount);
    if (tenPack.summary.totalDust > 0) summaryParts.push('毛团 +' + tenPack.summary.totalDust);

    var summary = document.createElement('div');
    summary.className = 'rr-ten-summary';
    summary.textContent = summaryParts.join(' · ');

    var btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = 'rr-hotspot';
    btnConfirm.setAttribute('aria-label', '确定');
    btnConfirm.style.left = '8.2%';
    btnConfirm.style.top = '76.6%';
    btnConfirm.style.width = '35.8%';
    btnConfirm.style.height = '5.6%';
    btnConfirm.addEventListener('click', function () {
      overlay.remove();
    });

    var btnAgain = document.createElement('button');
    btnAgain.type = 'button';
    btnAgain.className = 'rr-hotspot';
    btnAgain.setAttribute('aria-label', '再招十次');
    btnAgain.style.left = '54.6%';
    btnAgain.style.top = '76.6%';
    btnAgain.style.width = '36.2%';
    btnAgain.style.height = '5.6%';
    btnAgain.addEventListener('click', function () {
      var cfg = catData.DEFAULT_SAVE_CONFIG;
      if (_save.tokens < cfg.tenCost) {
        showToast('敲锤券不足 10 枚，请前往杂货铺补给');
        openShopSheet();
        return;
      }
      overlay.remove();
      handleTenKnock(poolKey, mainStageEl);
    });

    stage.appendChild(grid);
    stage.appendChild(summary);
    stage.appendChild(btnConfirm);
    stage.appendChild(btnAgain);
    overlay.appendChild(stage);
    document.body.appendChild(overlay);
  }

  // ==================== 敲锤手札（套用 敲锤手札.png 外观，保留三池图鉴 + 敲击记录逻辑） ====================
  function openHandbookSheet() {
    var catData = getCatData();
    var spData = getSpecialData();
    var hbBgUrl = catData.encodeAssetPath('绒绒/图片文件/敲锤手札.png');

    var backdrop = document.createElement('div');
    backdrop.className = 'rr-sheet-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var stage = document.createElement('div');
    stage.className = 'rr-hb-stage';
    stage.style.backgroundImage = 'url("' + hbBgUrl + '")';

    var viewPoolKey = getActivePoolKey();
    var activeTab = 'codex'; // 'codex' (绒罐一览) | 'history' (敲锤手札)
    var rarityFilter = 'ALL';

    function countOwned(psObj) {
      return Object.keys(psObj.collection || {}).filter(function (k) {
        return psObj.collection[k] && psObj.collection[k].count > 0;
      }).length;
    }

    function renderSheet() {
      var isSpecialView = viewPoolKey === 'special' && !!spData;
      var poolCfg = isSpecialView
        ? {
          key: 'special',
          codexTitle: '特殊异兽录',
          petNoun: '特殊异兽',
          pool: spData.SPECIAL_POOL,
          getById: spData.getSpecialById
        }
        : getPoolConfig(viewPoolKey);

      var ps = getPoolState(isSpecialView ? 'special' : viewPoolKey);
      var catOwned = countOwned(getPoolState('cat'));
      var dogCfg = getPoolConfig('dog');
      var dogOwned = countOwned(getPoolState('dog'));
      var spOwned = spData ? countOwned(getPoolState('special')) : 0;

      var ownedInView = countOwned(ps);
      var totalInView = poolCfg.pool.length;

      var poolSwitchHtml =
        '<div style="display:flex;gap:5px;margin-bottom:7px;flex-shrink:0;">' +
          '<button type="button" class="rr-tab ' + (viewPoolKey === 'cat' ? 'active' : '') + '" data-vpool="cat" style="padding:5px 4px;font-size:11px;">猫绒绒 (' + catOwned + '/' + catData.CAT_POOL.length + ')</button>' +
          (getDogData() ? '<button type="button" class="rr-tab ' + (viewPoolKey === 'dog' ? 'active' : '') + '" data-vpool="dog" style="padding:5px 4px;font-size:11px;">狗绒绒 (' + dogOwned + '/' + dogCfg.pool.length + ')</button>' : '') +
          (spData ? '<button type="button" class="rr-tab ' + (viewPoolKey === 'special' ? 'active' : '') + '" data-vpool="special" style="padding:5px 4px;font-size:11px;">异兽 (' + spOwned + '/' + spData.SPECIAL_POOL.length + ')</button>' : '') +
        '</div>';

      var bodyHtml = '';
      if (activeTab === 'codex') {
        var filterBar = '';
        if (!isSpecialView) {
          var filters = ['ALL', 'SSR', 'SR', 'R'];
          filterBar = '<div style="display:flex;gap:5px;margin-bottom:8px;flex-shrink:0;">' +
            filters.map(function (f) {
              var lbl = f === 'ALL' ? '全部' : (f + ' ' + catData.RARITY_CONFIG[f].label);
              var activeStyle = rarityFilter === f
                ? 'background:#5C402B;color:#FFF5E2;'
                : 'background:rgba(140,108,72,0.14);color:#5C402B;';
              return '<button type="button" class="rr-filter-btn" data-rf="' + f + '" style="flex:1;padding:4px 4px;border:none;border-radius:8px;font-size:10.5px;font-weight:700;cursor:pointer;' + activeStyle + '">' + lbl + '</button>';
            }).join('') +
          '</div>';
        }

        var list = poolCfg.pool.filter(function (c) {
          return isSpecialView || rarityFilter === 'ALL' || c.rarity === rarityFilter;
        });

        var itemsHtml = list.map(function (pet) {
          var rec = ps.collection[pet.id];
          var cnt = rec ? rec.count : 0;
          var rCfg = getRarityConfig(pet.rarity);
          return '<div class="rr-codex-item ' + (cnt > 0 ? '' : 'locked') + '" data-pet-id="' + pet.id + '">' +
            '<span class="rr-codex-r" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
            (cnt > 0 ? '<span class="rr-codex-cnt">×' + cnt + '</span>' : '') +
            '<img loading="lazy" decoding="async" src="' + pet.imageUrl + '" alt="' + pet.shortName + '" />' +
            '<div class="rr-codex-name">' + (isSpecialView ? pet.fullName : pet.shortName) + '</div>' +
          '</div>';
        }).join('');

        bodyHtml = poolSwitchHtml + filterBar + '<div class="rr-hb-scroll"><div class="rr-codex-grid">' + itemsHtml + '</div></div>';
      } else {
        var histInner = '';
        if (!ps.history.length) {
          histInner = '<div style="text-align:center;padding:36px 0;color:#8B6E52;font-size:13px;">尚未在该卡池留下敲击记录，快去试试手气吧。</div>';
        } else {
          histInner = ps.history.slice(0, 60).map(function (h, i) {
            var timeStr = new Date(h.at).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
            if (h.outcome === 'empty' || h.rarity === 'EMPTY') {
              return '<div class="rr-shop-row" style="padding:7px 10px;margin-bottom:6px;opacity:0.82;">' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  '<span style="font-size:11px;color:#8B6E52;min-width:22px;">#' + (ps.totalPulls - i) + '</span>' +
                  '<span style="padding:1px 5px;border-radius:5px;font-size:10px;font-weight:800;background:#8A7968;color:#FFF8EE;">空罐</span>' +
                  '<span style="font-size:12.5px;font-weight:700;color:#6E5A47;">空空如也 · 毛团 +' + (h.dust || 3) + '</span>' +
                '</div>' +
                '<div style="font-size:10.5px;color:#7C5C42;">' + timeStr + '</div>' +
              '</div>';
            }

            var pet = (h.outcome === 'special' || h.pool === 'special')
              ? (spData && spData.getSpecialById(h.catId))
              : poolCfg.getById(h.catId);
            if (!pet) return '';
            var rCfg = getRarityConfig(pet.rarity);
            return '<div class="rr-shop-row" style="padding:7px 10px;margin-bottom:6px;">' +
              '<div style="display:flex;align-items:center;gap:8px;">' +
                '<span style="font-size:11px;color:#8B6E52;min-width:22px;">#' + (ps.totalPulls - i) + '</span>' +
                '<span style="padding:1px 5px;border-radius:5px;font-size:10px;font-weight:800;background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
                '<span style="font-size:12.5px;font-weight:700;">' + pet.fullName + '</span>' +
                (h.isDuplicate
                  ? '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#B84231;color:#FFF5E8;">重复</span>'
                  : '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#D99B38;color:#2E1904;">NEW</span>') +
              '</div>' +
              '<div style="font-size:10.5px;color:#7C5C42;">' + timeStr + '</div>' +
            '</div>';
          }).join('');
        }
        bodyHtml = poolSwitchHtml + '<div class="rr-hb-scroll">' + histInner + '</div>';
      }

      stage.innerHTML =
        '<button type="button" class="rr-hb-close-hit" id="rr-hb-close" aria-label="关闭敲锤手札"></button>' +
        '<div class="rr-hb-main-tabs">' +
          '<button type="button" class="rr-hb-main-tab ' + (activeTab === 'codex' ? 'active' : '') + '" data-tab="codex" aria-label="绒罐一览"></button>' +
          '<button type="button" class="rr-hb-main-tab ' + (activeTab === 'history' ? 'active' : '') + '" data-tab="history" aria-label="敲锤手札"></button>' +
        '</div>' +
        '<div class="rr-hb-body">' + bodyHtml + '</div>' +
        '<div class="rr-hb-footer">' + poolCfg.codexTitle + ' · 已收录 ' + ownedInView + '/' + totalInView + ' · 累计敲击 ' + (ps.totalPulls || 0) + ' 次</div>';

      stage.querySelector('#rr-hb-close').addEventListener('click', function () {
        backdrop.remove();
      });
      stage.querySelectorAll('[data-vpool]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          viewPoolKey = btn.dataset.vpool;
          rarityFilter = 'ALL';
          renderSheet();
        });
      });
      stage.querySelectorAll('.rr-hb-main-tab[data-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeTab = btn.dataset.tab;
          renderSheet();
        });
      });
      stage.querySelectorAll('.rr-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          rarityFilter = btn.dataset.rf;
          renderSheet();
        });
      });
      stage.querySelectorAll('.rr-codex-item').forEach(function (card) {
        card.addEventListener('click', function () {
          var pet = poolCfg.getById(card.dataset.petId);
          var rec = pet && ps.collection[pet.id];
          if (!pet || !rec || rec.count <= 0) {
            showToast('该' + poolCfg.petNoun + '尚未收录，继续敲罐解锁');
            return;
          }
          openSingleResultOverlay({
            outcome: isSpecialView ? 'special' : 'normal',
            isSpecial: isSpecialView,
            isEmpty: false,
            cat: pet,
            isDuplicate: rec.count > 1,
            isNew: rec.count === 1,
            dupDustGained: 0
          }, isSpecialView ? getActivePoolKey() : viewPoolKey);
        });
      });
    }

    renderSheet();
    backdrop.appendChild(stage);
    document.body.appendChild(backdrop);
  }

  // ==================== 绒绒杂货铺（补给与兑换） ====================
  function readPhoneWalletBalance() {
    try {
      var v = Number(global.localStorage.getItem('t8_wallet_balance'));
      return Number.isFinite(v) ? v : null;
    } catch (e) {
      return null;
    }
  }

  function deductPhoneWallet(amount) {
    try {
      var bal = readPhoneWalletBalance();
      if (bal === null || bal < amount) return false;
      global.localStorage.setItem('t8_wallet_balance', String(bal - amount));
      return true;
    } catch (e) {
      return false;
    }
  }

  function openShopSheet() {
    if (global.RongrongWorldShopEngine && typeof global.RongrongWorldShopEngine.open === 'function') {
      global.RongrongWorldShopEngine.open({
        getSave: function () { return _save; },
        onPersist: persistSave,
        onAfterBuy: refreshMainHud,
        playSfx: playRevealSfx,
        showToast: showToast
      });
      return;
    }
    var cfg = getCatData().DEFAULT_SAVE_CONFIG;
    var backdrop = document.createElement('div');
    backdrop.className = 'rr-sheet-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var sheet = document.createElement('div');
    sheet.className = 'rr-sheet';

    function renderShop() {
      var walletBal = readPhoneWalletBalance();
      sheet.innerHTML =
        '<div class="rr-sheet-head">' +
          '<div class="rr-sheet-title">绒绒杂货铺 · 敲锤补给</div>' +
          '<button type="button" class="rr-sheet-close" id="rr-shop-close">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="rr-sheet-body">' +
          '<div class="rr-math-card" style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span>当前敲锤券：<b>' + _save.tokens + '</b> 枚</span>' +
            '<span>绒绒毛团：<b>' + _save.fluffDust + '</b> 团</span>' +
          '</div>' +
          '<div class="rr-shop-row">' +
            '<div><div style="font-weight:700;font-size:13px;">毛团兑换 · 1 枚敲锤券</div><div style="font-size:11px;color:#7C5C42;">消耗 ' + cfg.dustPerToken + ' 绒绒毛团（重复抽中自动返还）</div></div>' +
            '<button type="button" class="rr-shop-btn" id="rr-buy-dust1" ' + (_save.fluffDust < cfg.dustPerToken ? 'disabled' : '') + '>兑换</button>' +
          '</div>' +
          '<div class="rr-shop-row">' +
            '<div><div style="font-weight:700;font-size:13px;">毛团兑换 · 5 枚敲锤券</div><div style="font-size:11px;color:#7C5C42;">消耗 ' + (cfg.dustPerToken * 5) + ' 绒绒毛团</div></div>' +
            '<button type="button" class="rr-shop-btn" id="rr-buy-dust5" ' + (_save.fluffDust < cfg.dustPerToken * 5 ? 'disabled' : '') + '>兑换</button>' +
          '</div>' +
          (walletBal !== null ? (
            '<div class="rr-shop-row">' +
              '<div><div style="font-weight:700;font-size:13px;">钱币兑换 · 5 枚敲锤券</div><div style="font-size:11px;color:#7C5C42;">消耗 ' + (cfg.walletCoinPerToken * 5) + ' 小手机钱币（当前余额 ' + walletBal + '）</div></div>' +
              '<button type="button" class="rr-shop-btn" id="rr-buy-coin5" ' + (walletBal < cfg.walletCoinPerToken * 5 ? 'disabled' : '') + '>兑换</button>' +
            '</div>'
          ) : '') +
          '<div class="rr-shop-row">' +
            '<div><div style="font-weight:700;font-size:13px;">绣衣楼试玩补给包</div><div style="font-size:11px;color:#7C5C42;">免费领取 10 枚敲锤券，畅快体验大锤十连</div></div>' +
            '<button type="button" class="rr-shop-btn" id="rr-free-10">免费 +10</button>' +
          '</div>' +
        '</div>';

      sheet.querySelector('#rr-shop-close').addEventListener('click', function () {
        backdrop.remove();
      });
      sheet.querySelector('#rr-buy-dust1').addEventListener('click', function () {
        if (_save.fluffDust < cfg.dustPerToken) return;
        _save.fluffDust -= cfg.dustPerToken;
        _save.tokens += 1;
        persistSave();
        refreshMainHud();
        renderShop();
        showToast('已兑换 1 枚敲锤券');
      });
      sheet.querySelector('#rr-buy-dust5').addEventListener('click', function () {
        if (_save.fluffDust < cfg.dustPerToken * 5) return;
        _save.fluffDust -= cfg.dustPerToken * 5;
        _save.tokens += 5;
        persistSave();
        refreshMainHud();
        renderShop();
        showToast('已兑换 5 枚敲锤券');
      });
      var coinBtn = sheet.querySelector('#rr-buy-coin5');
      if (coinBtn) {
        coinBtn.addEventListener('click', function () {
          if (!deductPhoneWallet(cfg.walletCoinPerToken * 5)) {
            showToast('小手机钱币余额不足');
            return;
          }
          _save.tokens += 5;
          persistSave();
          refreshMainHud();
          renderShop();
          showToast('已用钱币兑换 5 枚敲锤券');
        });
      }
      sheet.querySelector('#rr-free-10').addEventListener('click', function () {
        _save.tokens += 10;
        persistSave();
        refreshMainHud();
        renderShop();
        showToast('已领取 10 枚敲锤券');
      });
    }

    renderShop();
    backdrop.appendChild(sheet);
    document.body.appendChild(backdrop);
  }

  // ==================== 主舞台渲染（支持猫/犬配置驱动切换） ====================
  function renderMainStage(withSwitchFade) {
    var root = document.getElementById(ROOT_ID);
    if (!root) return;
    var poolKey = getActivePoolKey();
    var poolCfg = getPoolConfig(poolKey);
    var ui = poolCfg.ui;

    root.innerHTML = '';

    var stage = document.createElement('div');
    stage.className = 'rr-stage' + (withSwitchFade ? ' rr-stage--switch' : '');
    stage.style.backgroundImage = 'url("' + poolCfg.bgUrl + '")';
    applyStageGeometry(stage, poolCfg.stage);
    _mainStageEl = stage;

    // 右上角控制栏：返回主屏 + 音效开关
    var backBtnUrl = getCatData().encodeAssetPath('通用图标/返回按钮.png');
    var topbar = document.createElement('div');
    topbar.className = 'rr-topbar-ctrl';
    topbar.innerHTML =
      '<button type="button" class="rr-back-img-btn" id="rr-btn-exit" aria-label="返回"><img src="' + backBtnUrl + '" alt="返回" /></button>' +
      '<button type="button" class="rr-icon-btn rr-icon-btn--sq" id="rr-btn-sound" title="音效开关">' + (_soundEnabled ? ICONS.soundOn : ICONS.soundOff) + '</button>';

    // 顶部敲锤券数量 + 右侧「+」热区
    var tokenNum = document.createElement('div');
    tokenNum.className = 'rr-token-num';
    applyBoxRect(tokenNum, ui.tokenNum);
    tokenNum.textContent = String(_save.tokens);

    var plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'rr-hotspot';
    plusBtn.setAttribute('aria-label', '补充敲锤券');
    applyBoxRect(plusBtn, ui.plusBtn);
    plusBtn.addEventListener('click', openShopSheet);

    // 路牌双向切换热区（猫 <-> 犬）
    var switchSignBtn = document.createElement('button');
    switchSignBtn.type = 'button';
    switchSignBtn.className = 'rr-hotspot';
    switchSignBtn.setAttribute('aria-label', ui.switchSignBtn.ariaLabel);
    applyBoxRect(switchSignBtn, ui.switchSignBtn);
    switchSignBtn.addEventListener('click', function () {
      switchPool(ui.switchSignBtn.targetPool);
    });

    // 左侧留白卷轴进度板
    var scrollBoard = document.createElement('div');
    scrollBoard.className = 'rr-scroll-board';
    applyBoxRect(scrollBoard, ui.scrollBoard);

    // 右侧「换一批」热区
    var refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'rr-hotspot';
    refreshBtn.setAttribute('aria-label', '换一批');
    applyBoxRect(refreshBtn, ui.refreshBtn);
    refreshBtn.addEventListener('click', function () {
      handleRefreshBatch(poolKey, stage);
    });

    // 左下「敲锤手札」热区
    var handbookBtn = document.createElement('button');
    handbookBtn.type = 'button';
    handbookBtn.className = 'rr-hotspot';
    handbookBtn.setAttribute('aria-label', '敲锤手札');
    applyBoxRect(handbookBtn, ui.handbookBtn);
    handbookBtn.addEventListener('click', openHandbookSheet);

    // 左下「绒绒杂货铺」热区
    var shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.className = 'rr-hotspot';
    shopBtn.setAttribute('aria-label', '绒绒杂货铺');
    applyBoxRect(shopBtn, ui.shopBtn);
    shopBtn.addEventListener('click', openShopSheet);

    // 右下「大锤十连」热区
    var tenBtn = document.createElement('button');
    tenBtn.type = 'button';
    tenBtn.className = 'rr-hotspot';
    tenBtn.setAttribute('aria-label', '大锤十连');
    applyBoxRect(tenBtn, ui.tenBtn);
    tenBtn.addEventListener('click', function () {
      handleTenKnock(poolKey, stage);
    });

    stage.appendChild(topbar);
    stage.appendChild(tokenNum);
    stage.appendChild(plusBtn);
    stage.appendChild(switchSignBtn);
    stage.appendChild(scrollBoard);
    stage.appendChild(refreshBtn);
    stage.appendChild(handbookBtn);
    stage.appendChild(shopBtn);
    if (ui.showCostOneOverlay) {
      var costOne = document.createElement('div');
      costOne.className = 'rr-cost-one';
      costOne.textContent = '1';
      stage.appendChild(costOne);
    }
    stage.appendChild(tenBtn);

    renderJars(stage, poolKey, true);
    root.appendChild(stage);
    refreshMainHud();

    topbar.querySelector('#rr-btn-exit').addEventListener('click', function () {
      if (_isAnimating) return;
      _currentView = 'home';
      renderHomeView();
    });
    topbar.querySelector('#rr-btn-sound').addEventListener('click', function (ev) {
      _soundEnabled = !_soundEnabled;
      ev.currentTarget.innerHTML = _soundEnabled ? ICONS.soundOn : ICONS.soundOff;
      showToast(_soundEnabled ? '音效已开启' : '音效已静音');
    });
  }

  // ==================== 绒绒任务系统 ====================
  function getTaskDefinitions() {
    var catPs = getPoolState('cat');
    var dogPs = getPoolState('dog');
    var spPs = getPoolState('special');
    var countCol = function (c) {
      return Object.keys(c || {}).filter(function (k) { return c[k] && c[k].count > 0; }).length;
    };
    var totalPulls = (catPs.totalPulls || 0) + (dogPs.totalPulls || 0);
    var totalOwned = countCol(catPs.collection) + countCol(dogPs.collection) + countCol(spPs.collection);
    var dogPulls = dogPs.totalPulls || 0;
    var spOwned = countCol(spPs.collection);

    return [
      { id: 'pull_1', title: '初次敲罐', desc: '在任意招募池累计敲罐 1 次', progress: totalPulls, target: 1, reward: 5 },
      { id: 'pull_10', title: '大锤试手', desc: '在任意招募池累计敲罐 10 次', progress: totalPulls, target: 10, reward: 10 },
      { id: 'dog_1', title: '探访犬池', desc: '前往犬绒招募池敲罐 1 次', progress: dogPulls, target: 1, reward: 5 },
      { id: 'own_10', title: '绒绒初聚', desc: '累计收录 10 只不同绒绒', progress: totalOwned, target: 10, reward: 10 },
      { id: 'own_30', title: '满院绒声', desc: '累计收录 30 只不同绒绒', progress: totalOwned, target: 30, reward: 20 },
      { id: 'sp_1', title: '奇遇异兽', desc: '邂逅任意 1 只特殊异兽', progress: spOwned, target: 1, reward: 15 }
    ];
  }

  function hasClaimableTasks() {
    if (global.RongrongWorldTaskEngine && typeof global.RongrongWorldTaskEngine.hasClaimable === 'function') {
      return global.RongrongWorldTaskEngine.hasClaimable(_save);
    }
    var claimed = (_save && _save.claimedTasks) || {};
    return getTaskDefinitions().some(function (t) {
      return !claimed[t.id] && t.progress >= t.target;
    });
  }

  function openTaskSheet() {
    if (global.RongrongWorldTaskEngine && typeof global.RongrongWorldTaskEngine.open === 'function') {
      global.RongrongWorldTaskEngine.open({
        getSave: function () { return _save; },
        onPersist: persistSave,
        playSfx: playRevealSfx,
        showToast: showToast,
        onAfterClaim: function () {
          if (_currentView === 'home') renderHomeView();
          else refreshMainHud();
        }
      });
      return;
    }
    var backdrop = document.createElement('div');
    backdrop.className = 'rr-sheet-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var sheet = document.createElement('div');
    sheet.className = 'rr-sheet';

    function renderTasks() {
      var tasks = getTaskDefinitions();
      var claimed = _save.claimedTasks || {};
      var rowsHtml = tasks.map(function (t) {
        var isClaimed = !!claimed[t.id];
        var done = Math.min(t.progress, t.target);
        var canClaim = !isClaimed && t.progress >= t.target;
        var btnLabel = isClaimed ? '已领取' : (canClaim ? ('领 +' + t.reward + ' 券') : (done + '/' + t.target));
        return '<div class="rr-shop-row">' +
          '<div>' +
            '<div style="font-weight:700;font-size:13px;">' + t.title + '</div>' +
            '<div style="font-size:11px;color:#7C5C42;">' + t.desc + '（奖励 ' + t.reward + ' 敲锤券）</div>' +
          '</div>' +
          '<button type="button" class="rr-shop-btn" data-task-id="' + t.id + '" ' + (canClaim ? '' : 'disabled') + '>' + btnLabel + '</button>' +
        '</div>';
      }).join('');

      sheet.innerHTML =
        '<div class="rr-sheet-head">' +
          '<div class="rr-sheet-title">绒绒任务 · 赏券手记</div>' +
          '<button type="button" class="rr-sheet-close" id="rr-task-close">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="rr-sheet-body">' +
          '<div class="rr-math-card" style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span>当前敲锤券：<b>' + _save.tokens + '</b> 枚</span>' +
            '<span>完成招募即可领赏</span>' +
          '</div>' +
          rowsHtml +
        '</div>';

      sheet.querySelector('#rr-task-close').addEventListener('click', function () {
        backdrop.remove();
      });
      sheet.querySelectorAll('[data-task-id]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tid = btn.dataset.taskId;
          var def = getTaskDefinitions().find(function (x) { return x.id === tid; });
          if (!def || _save.claimedTasks[tid] || def.progress < def.target) return;
          _save.claimedTasks[tid] = true;
          _save.tokens += def.reward;
          persistSave();
          playRevealSfx('SR');
          showToast('任务达成！获得 ' + def.reward + ' 枚敲锤券');
          renderTasks();
          if (_currentView === 'home') renderHomeView();
        });
      });
    }

    renderTasks();
    backdrop.appendChild(sheet);
    document.body.appendChild(backdrop);
  }

  // ==================== 绒绒背包（道具与已拥有绒绒） ====================
  function openBagSheet() {
    var catData = getCatData();
    var dogData = getDogData();
    var spData = getSpecialData();

    var backdrop = document.createElement('div');
    backdrop.className = 'rr-sheet-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var sheet = document.createElement('div');
    sheet.className = 'rr-sheet';
    var filterCat = 'ALL';

    function collectOwnedItems() {
      var list = [];
      var pushFrom = function (poolArr, ps, poolKey) {
        if (!poolArr || !ps || !ps.collection) return;
        poolArr.forEach(function (pet) {
          var rec = ps.collection[pet.id];
          if (rec && rec.count > 0) {
            list.push({ pet: pet, count: rec.count, poolKey: poolKey, lastAt: rec.lastAt || 0 });
          }
        });
      };
      pushFrom(spData && spData.SPECIAL_POOL, getPoolState('special'), 'special');
      pushFrom(catData && catData.CAT_POOL, getPoolState('cat'), 'cat');
      pushFrom(dogData && dogData.DOG_POOL, getPoolState('dog'), 'dog');
      var order = { SP: 0, SSR: 1, SR: 2, R: 3 };
      list.sort(function (a, b) {
        var oa = order[a.pet.rarity] !== undefined ? order[a.pet.rarity] : 9;
        var ob = order[b.pet.rarity] !== undefined ? order[b.pet.rarity] : 9;
        if (oa !== ob) return oa - ob;
        return b.count - a.count;
      });
      return list;
    }

    function renderBag() {
      var allOwned = collectOwnedItems();
      var filtered = allOwned.filter(function (x) {
        return filterCat === 'ALL' || x.poolKey === filterCat;
      });
      var tabs = [
        { k: 'ALL', l: '全部 (' + allOwned.length + ')' },
        { k: 'cat', l: '猫绒绒' },
        { k: 'dog', l: '狗绒绒' },
        { k: 'special', l: '异兽' }
      ];
      var tabHtml = '<div class="rr-tabs">' + tabs.map(function (t) {
        return '<button type="button" class="rr-tab ' + (filterCat === t.k ? 'active' : '') + '" data-bf="' + t.k + '">' + t.l + '</button>';
      }).join('') + '</div>';

      var gridHtml = filtered.length
        ? '<div class="rr-codex-grid">' + filtered.map(function (entry) {
            var rCfg = getRarityConfig(entry.pet.rarity);
            return '<div class="rr-codex-item" data-bag-pool="' + entry.poolKey + '" data-bag-id="' + entry.pet.id + '">' +
              '<span class="rr-codex-r" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
              '<span class="rr-codex-cnt">×' + entry.count + '</span>' +
              '<img loading="lazy" decoding="async" src="' + entry.pet.imageUrl + '" alt="' + entry.pet.shortName + '" />' +
              '<div class="rr-codex-name">' + (entry.poolKey === 'special' ? entry.pet.fullName : entry.pet.shortName) + '</div>' +
            '</div>';
          }).join('') + '</div>'
        : '<div style="text-align:center;padding:30px 0;color:#8B6E52;font-size:13px;">背包里还没有这类绒绒，快去招募敲罐吧。</div>';

      sheet.innerHTML =
        '<div class="rr-sheet-head">' +
          '<div class="rr-sheet-title">绒绒背包 · 随身行囊</div>' +
          '<button type="button" class="rr-sheet-close" id="rr-bag-close">' + ICONS.close + '</button>' +
        '</div>' +
        tabHtml +
        '<div class="rr-sheet-body">' +
          '<div class="rr-math-card" style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span>敲锤券：<b>' + _save.tokens + '</b> 枚 · 毛团：<b>' + _save.fluffDust + '</b> 团</span>' +
            '<button type="button" class="rr-shop-btn" id="rr-bag-shop" style="padding:4px 10px;font-size:11px;">杂货铺</button>' +
          '</div>' +
          gridHtml +
        '</div>';

      sheet.querySelector('#rr-bag-close').addEventListener('click', function () {
        backdrop.remove();
      });
      sheet.querySelector('#rr-bag-shop').addEventListener('click', function () {
        backdrop.remove();
        openShopSheet();
      });
      sheet.querySelectorAll('[data-bf]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          filterCat = btn.dataset.bf;
          renderBag();
        });
      });
      sheet.querySelectorAll('[data-bag-id]').forEach(function (card) {
        card.addEventListener('click', function () {
          var pk = card.dataset.bagPool;
          var pid = card.dataset.bagId;
          var found = allOwned.find(function (x) { return x.poolKey === pk && x.pet.id === pid; });
          if (!found) return;
          openSingleResultOverlay({
            outcome: pk === 'special' ? 'special' : 'normal',
            isSpecial: pk === 'special',
            isEmpty: false,
            cat: found.pet,
            isDuplicate: found.count > 1,
            isNew: found.count === 1,
            dupDustGained: 0
          }, pk === 'special' ? getActivePoolKey() : pk);
        });
      });
    }

    renderBag();
    backdrop.appendChild(sheet);
    document.body.appendChild(backdrop);
  }

  // ==================== 主页面全景庭院 (主页面-新.jpg + 招募/任务/背包底部图标) ====================
  function enterRecruit(poolKey) {
    if (_isAnimating) return;
    if (global.RongrongWorldCourtyardEngine && typeof global.RongrongWorldCourtyardEngine.unmount === 'function') {
      global.RongrongWorldCourtyardEngine.unmount();
    }
    _save.activePool = (poolKey === 'dog' && getDogData()) ? 'dog' : 'cat';
    _currentView = 'recruit';
    persistSave();
    playRefreshSfx();
    renderMainStage(true);
  }

  function renderHomeView() {
    var root = document.getElementById(ROOT_ID);
    if (!root) return;
    var catData = getCatData();
    _currentView = 'home';
    _mainStageEl = null;

    var homeBgUrl = catData.getAssetUrl('homeBg');
    var dockSpriteUrl = catData.getAssetUrl('homeDockSprite');
    var bagIconUrl = catData.getAssetUrl('homeBagIcon');
    var adventureIconUrl = catData.getAssetUrl('homeAdventureIcon');
    var showTaskDot = hasClaimableTasks();

    root.innerHTML = '';

    var shell = document.createElement('div');
    shell.className = 'rr-home-shell';

    var pano = document.createElement('div');
    pano.className = 'rr-home-pano';
    var panoInner = document.createElement('div');
    panoInner.className = 'rr-home-pano-inner';
    panoInner.style.backgroundImage = 'url("' + homeBgUrl + '")';
    pano.appendChild(panoInner);

    // 桌面端鼠标拖拽横向漫游庭院
    var dragActive = false;
    var dragMoved = false;
    var dragStartX = 0;
    var dragStartScroll = 0;
    pano.addEventListener('mousedown', function (ev) {
      dragActive = true;
      dragMoved = false;
      dragStartX = ev.clientX;
      dragStartScroll = pano.scrollLeft;
      pano.classList.add('dragging');
    });
    pano.addEventListener('mousemove', function (ev) {
      if (!dragActive) return;
      if (Math.abs(ev.clientX - dragStartX) > 6) dragMoved = true;
      pano.scrollLeft = dragStartScroll - (ev.clientX - dragStartX);
    });
    var endDrag = function () {
      dragActive = false;
      pano.classList.remove('dragging');
    };
    pano.addEventListener('mouseup', endDrag);
    pano.addEventListener('mouseleave', endDrag);

    // 主页面建筑入口：美绒苑（中央单层屋） & 驿站（左侧二层青瓦木楼）
    var meirongBtn = document.createElement('button');
    meirongBtn.type = 'button';
    meirongBtn.className = 'rr-bldg-hotspot rr-bldg-meirong';
    meirongBtn.setAttribute('aria-label', '美绒苑');

    var yizhanBtn = document.createElement('button');
    yizhanBtn.type = 'button';
    yizhanBtn.className = 'rr-bldg-hotspot rr-bldg-yizhan';
    yizhanBtn.setAttribute('aria-label', '驿站');

    var updateWorkBadges = function () {
      var wd = global.RongrongWorldWorkData;
      var hasMeirong = wd && typeof wd.hasAnyCompletedJob === 'function'
        ? wd.hasAnyCompletedJob(_save, 'meirong')
        : false;
      var hasYizhan = wd && typeof wd.hasAnyCompletedJob === 'function'
        ? wd.hasAnyCompletedJob(_save, 'yizhan')
        : false;
      meirongBtn.innerHTML =
        '<span class="rr-bldg-plaque">美绒苑' + (hasMeirong ? '<span class="rr-bldg-dot"></span>' : '') + '</span>';
      yizhanBtn.innerHTML =
        '<span class="rr-bldg-plaque">驿站' + (hasYizhan ? '<span class="rr-bldg-dot"></span>' : '') + '</span>';
    };
    updateWorkBadges();

    var openVenue = function (venueId) {
      if (global.RongrongWorldWorkEngine && typeof global.RongrongWorldWorkEngine.open === 'function') {
        global.RongrongWorldWorkEngine.open({
          venueId: venueId,
          getSave: function () { return _save; },
          onPersist: persistSave,
          onToast: showToast,
          onRefreshBadge: updateWorkBadges,
          onClose: updateWorkBadges
        });
      }
    };

    meirongBtn.addEventListener('click', function (ev) {
      if (dragMoved) { dragMoved = false; return; }
      ev.stopPropagation();
      openVenue('meirong');
    });
    yizhanBtn.addEventListener('click', function (ev) {
      if (dragMoved) { dragMoved = false; return; }
      ev.stopPropagation();
      openVenue('yizhan');
    });

    panoInner.appendChild(meirongBtn);
    panoInner.appendChild(yizhanBtn);

    // 右上角返回主屏 + 音效
    var homeBackBtnUrl = catData.encodeAssetPath('通用图标/返回按钮.png');
    var topbar = document.createElement('div');
    topbar.className = 'rr-topbar-ctrl';
    topbar.innerHTML =
      '<button type="button" class="rr-back-img-btn" id="rr-home-exit" aria-label="返回"><img src="' + homeBackBtnUrl + '" alt="返回" /></button>' +
      '<button type="button" class="rr-icon-btn rr-icon-btn--sq" id="rr-home-sound" title="音效开关">' + (_soundEnabled ? ICONS.soundOn : ICONS.soundOff) + '</button>';

    // 底部四图标：招募 / 任务 / 背包 / 冒险
    var dock = document.createElement('div');
    dock.className = 'rr-home-dock';
    dock.innerHTML =
      '<button type="button" class="rr-home-dock-btn" id="rr-dock-recruit" aria-label="招募">' +
        '<div class="rr-home-dock-icon rr-home-dock-icon--recruit" style="background-image:url(\'' + dockSpriteUrl + '\');"></div>' +
        '<span class="rr-home-dock-label">招募</span>' +
      '</button>' +
      '<button type="button" class="rr-home-dock-btn" id="rr-dock-task" aria-label="任务">' +
        (showTaskDot ? '<span class="rr-dock-dot"></span>' : '') +
        '<div class="rr-home-dock-icon rr-home-dock-icon--task" style="background-image:url(\'' + dockSpriteUrl + '\');"></div>' +
        '<span class="rr-home-dock-label">任务</span>' +
      '</button>' +
      '<button type="button" class="rr-home-dock-btn" id="rr-dock-bag" aria-label="背包">' +
        '<div class="rr-home-dock-icon rr-home-dock-icon--bag" style="background-image:url(\'' + bagIconUrl + '\');"></div>' +
        '<span class="rr-home-dock-label">背包</span>' +
      '</button>' +
      '<button type="button" class="rr-home-dock-btn" id="rr-dock-adventure" aria-label="冒险">' +
        '<div class="rr-home-dock-icon rr-home-dock-icon--adventure" style="background-image:url(\'' + adventureIconUrl + '\');"></div>' +
        '<span class="rr-home-dock-label">冒险</span>' +
      '</button>';

    shell.appendChild(pano);
    shell.appendChild(topbar);
    shell.appendChild(dock);
    root.appendChild(shell);

    // 挂载主页面庭院绒绒（最多 10 只：自主漫步 + 拎起自由摆放 + 主页面喂食模式）
    if (global.RongrongWorldCourtyardEngine && typeof global.RongrongWorldCourtyardEngine.mount === 'function') {
      global.RongrongWorldCourtyardEngine.mount({
        panoEl: pano,
        panoInnerEl: panoInner,
        save: _save,
        onPersist: persistSave,
        onFeedPet: function (info) {
          if (!info || !global.RongrongWorldFeedingEngine) return;
          if (typeof global.RongrongWorldCourtyardEngine.setFeedingMode === 'function') {
            global.RongrongWorldCourtyardEngine.setFeedingMode(true, info.uid);
          }
          dock.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
          dock.style.opacity = '0';
          dock.style.pointerEvents = 'none';
          topbar.style.transition = 'opacity 0.22s ease';
          topbar.style.opacity = '0';
          topbar.style.pointerEvents = 'none';

          global.RongrongWorldFeedingEngine.open({
            uid: info.uid,
            species: info.species,
            pet: info.pet,
            getSave: function () { return _save; },
            onPersist: persistSave,
            getPetRect: function () {
              return global.RongrongWorldCourtyardEngine.getFocusedPetRect();
            },
            onPetReaction: function (tier) {
              global.RongrongWorldCourtyardEngine.playPetFeedReaction(tier);
            },
            onClose: function () {
              if (global.RongrongWorldCourtyardEngine && typeof global.RongrongWorldCourtyardEngine.setFeedingMode === 'function') {
                global.RongrongWorldCourtyardEngine.setFeedingMode(false);
              }
              dock.style.opacity = '';
              dock.style.pointerEvents = '';
              topbar.style.opacity = '';
              topbar.style.pointerEvents = '';
            }
          });
        },
        onPetSooth: function (info) {
          if (!info || !global.RongrongWorldSoothingEngine) return;
          if (typeof global.RongrongWorldCourtyardEngine.setFeedingMode === 'function') {
            global.RongrongWorldCourtyardEngine.setFeedingMode(true, info.uid);
          }
          dock.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
          dock.style.opacity = '0';
          dock.style.pointerEvents = 'none';
          topbar.style.transition = 'opacity 0.22s ease';
          topbar.style.opacity = '0';
          topbar.style.pointerEvents = 'none';

          global.RongrongWorldSoothingEngine.open({
            uid: info.uid,
            species: info.species,
            pet: info.pet,
            getSave: function () { return _save; },
            onPersist: persistSave,
            getPetRect: function () {
              return global.RongrongWorldCourtyardEngine.getFocusedPetRect();
            },
            onPetSway: function (active) {
              global.RongrongWorldCourtyardEngine.setPetSoothingSway(active);
            },
            onPetComplete: function () {
              global.RongrongWorldCourtyardEngine.playPetSoothComplete();
            },
            onClose: function () {
              if (global.RongrongWorldCourtyardEngine && typeof global.RongrongWorldCourtyardEngine.setFeedingMode === 'function') {
                global.RongrongWorldCourtyardEngine.setFeedingMode(false);
              }
              dock.style.opacity = '';
              dock.style.pointerEvents = '';
              topbar.style.opacity = '';
              topbar.style.pointerEvents = '';
            }
          });
        }
      });
    }

    // 默认将全景庭院居中对准正堂（用户可左右滑动看茶楼与小桥山洞）
    requestAnimationFrame(function () {
      var maxScroll = pano.scrollWidth - pano.clientWidth;
      if (maxScroll > 0) pano.scrollLeft = Math.floor(maxScroll * 0.5);
    });

    topbar.querySelector('#rr-home-exit').addEventListener('click', close);
    topbar.querySelector('#rr-home-sound').addEventListener('click', function (ev) {
      _soundEnabled = !_soundEnabled;
      ev.currentTarget.innerHTML = _soundEnabled ? ICONS.soundOn : ICONS.soundOff;
      showToast(_soundEnabled ? '音效已开启' : '音效已静音');
    });
    dock.querySelector('#rr-dock-recruit').addEventListener('click', function () {
      enterRecruit('cat');
    });
    dock.querySelector('#rr-dock-task').addEventListener('click', openTaskSheet);
    dock.querySelector('#rr-dock-bag').addEventListener('click', function () {
      if (global.RongrongWorldTreehouseEngine && typeof global.RongrongWorldTreehouseEngine.open === 'function') {
        global.RongrongWorldTreehouseEngine.open({
          getSave: function () { return _save; },
          onPersist: persistSave,
          onGoRecruit: function () { enterRecruit('cat'); },
          onGoCourtyard: function () { renderHomeView(); },
          onClose: function () { if (_currentView === 'home') renderHomeView(); }
        });
      } else {
        openBagSheet();
      }
    });
    dock.querySelector('#rr-dock-adventure').addEventListener('click', function () {
      if (global.RongrongWorldColorEngine && typeof global.RongrongWorldColorEngine.open === 'function') {
        global.RongrongWorldColorEngine.open({
          getSave: function () { return _save; },
          onPersist: persistSave,
          onToast: showToast
        });
      }
    });
  }

  // ==================== 打开 / 关闭主应用 ====================
  function open(initialPool) {
    if (_isOpen) {
      if (initialPool === 'cat' || initialPool === 'dog') {
        enterRecruit(initialPool);
      }
      return;
    }
    var catData = getCatData();
    var math = getMath();
    if (!catData || !math) {
      console.error('[RongrongWorld] Missing data or math engine');
      return;
    }

    ensureStyles();
    _save = loadSave();
    _isOpen = true;
    _isAnimating = false;
    hydrateSaveFromIDB();

    // 预加载核心 UI 素材（不预加载 174 张宠物大图，防内存暴涨）
    Object.keys(catData.ASSETS).forEach(function (k) {
      preloadImage(catData.getAssetUrl(k));
    });
    var dogData = getDogData();
    if (dogData) {
      Object.keys(dogData.ASSETS).forEach(function (k) {
        preloadImage(dogData.getAssetUrl(k));
      });
    }

    var existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;
    document.body.appendChild(root);

    if (initialPool === 'cat' || initialPool === 'dog') {
      _save.activePool = (initialPool === 'dog' && dogData) ? 'dog' : 'cat';
      _currentView = 'recruit';
      renderMainStage(false);
    } else {
      _currentView = 'home';
      renderHomeView();
    }

    _resizeHandler = function () {
      if (_currentView === 'recruit' && _mainStageEl) {
        var curCfg = getPoolConfig(getActivePoolKey());
        applyStageGeometry(_mainStageEl, curCfg.stage);
      }
      document.querySelectorAll('.rr-reveal-layer .rr-stage').forEach(function (ovStage) {
        var isTen = ovStage.querySelector('.rr-ten-grid');
        applyStageGeometry(ovStage, isTen ? catData.STAGES.tenResult : catData.STAGES.singleResult);
      });
    };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') {
        if (global.RongrongWorldTaskEngine && global.RongrongWorldTaskEngine.isOpen && global.RongrongWorldTaskEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldShopEngine && global.RongrongWorldShopEngine.isOpen && global.RongrongWorldShopEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldColorEngine && global.RongrongWorldColorEngine.isOpen && global.RongrongWorldColorEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldWorkEngine && global.RongrongWorldWorkEngine.isOpen && global.RongrongWorldWorkEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldSoothingEngine && global.RongrongWorldSoothingEngine.isOpen && global.RongrongWorldSoothingEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldFeedingEngine && global.RongrongWorldFeedingEngine.isOpen && global.RongrongWorldFeedingEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldPetDetailEngine && global.RongrongWorldPetDetailEngine.isOpen && global.RongrongWorldPetDetailEngine.isOpen()) {
          return;
        }
        if (global.RongrongWorldTreehouseEngine && global.RongrongWorldTreehouseEngine.isOpen && global.RongrongWorldTreehouseEngine.isOpen()) {
          return;
        }
        var topSheet = document.querySelector('.rr-sheet-backdrop');
        if (topSheet) { topSheet.remove(); return; }
        var topOverlay = document.querySelector('.rr-reveal-layer');
        if (topOverlay) { topOverlay.remove(); return; }
        if (_currentView === 'recruit') {
          if (!_isAnimating) renderHomeView();
          return;
        }
        close();
      }
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    if (global.RongrongWorldColorEngine && global.RongrongWorldColorEngine.isOpen && global.RongrongWorldColorEngine.isOpen()) {
      global.RongrongWorldColorEngine.close(true);
    }
    if (global.RongrongWorldWorkEngine && global.RongrongWorldWorkEngine.isOpen && global.RongrongWorldWorkEngine.isOpen()) {
      global.RongrongWorldWorkEngine.close(true);
    }
    if (global.RongrongWorldSoothingEngine && global.RongrongWorldSoothingEngine.isOpen && global.RongrongWorldSoothingEngine.isOpen()) {
      global.RongrongWorldSoothingEngine.close(true);
    }
    if (global.RongrongWorldFeedingEngine && global.RongrongWorldFeedingEngine.isOpen && global.RongrongWorldFeedingEngine.isOpen()) {
      global.RongrongWorldFeedingEngine.close(true);
    }
    if (global.RongrongWorldTaskEngine && global.RongrongWorldTaskEngine.isOpen && global.RongrongWorldTaskEngine.isOpen()) {
      global.RongrongWorldTaskEngine.close();
    }
    if (global.RongrongWorldShopEngine && global.RongrongWorldShopEngine.isOpen && global.RongrongWorldShopEngine.isOpen()) {
      global.RongrongWorldShopEngine.close();
    }
    if (global.RongrongWorldCourtyardEngine && typeof global.RongrongWorldCourtyardEngine.unmount === 'function') {
      global.RongrongWorldCourtyardEngine.unmount();
    }
    if (global.RongrongWorldPetDetailEngine && global.RongrongWorldPetDetailEngine.isOpen && global.RongrongWorldPetDetailEngine.isOpen()) {
      global.RongrongWorldPetDetailEngine.close();
    }
    if (global.RongrongWorldTreehouseEngine && global.RongrongWorldTreehouseEngine.isOpen && global.RongrongWorldTreehouseEngine.isOpen()) {
      global.RongrongWorldTreehouseEngine.close();
    }
    _isOpen = false;
    _isAnimating = false;
    _mainStageEl = null;
    var root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    document.querySelectorAll('.rr-reveal-layer, .rr-sheet-backdrop').forEach(function (n) { n.remove(); });
    if (_resizeHandler) {
      global.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    if (_keyHandler) {
      global.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
  }

  global.RongrongWorldAppEngine = {
    version: '2.0.0',
    open: open,
    close: close,
    switchPool: switchPool,
    isOpen: function () { return _isOpen; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
