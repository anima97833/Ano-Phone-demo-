/**
 * 绒绒世界 · 可视化任务页面独立引擎 (Milvus/rongrong_world_task_engine.js)
 * 职责：
 * 1. 1088x2176 坐标锁定卷轴舞台（对照 任务.jpg / 任务-参考.jpg）
 * 2. 顶部 5 栏任务分类（普通-任务分类.png 深棕字 / 高亮-任务分类.png 狐耳探出 + 白字）
 * 3. 基于 任务栏.png (2048x600) 的上下分区任务卡片（加粗名称 + 稍细要求 + 奖励行 + 领奖闭环）
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-task-root';
  var STYLE_ID = 'rongrong-task-styles';

  var BG_RAW_PATH = '绒绒/图片文件/任务-1.png';
  var CARD_RAW_PATH = '绒绒/图片文件/任务栏.png';
  var TAB_NORMAL_PATH = '绒绒/图片文件/普通-任务分类.png';
  var TAB_ACTIVE_PATH = '绒绒/图片文件/高亮-任务分类.png';
  var STAGE = { width: 1088, height: 2176, aspect: 1088 / 2176 };

  var CATEGORIES = [
    { key: 'all', label: '全部' },
    { key: 'recruit', label: '招募' },
    { key: 'collect', label: '收集' },
    { key: 'special', label: '异兽' },
    { key: 'courtyard', label: '庭院' }
  ];

  var _isOpen = false;
  var _opts = null;
  var _stageEl = null;
  var _activeCategory = 'all';
  var _resizeHandler = null;
  var _keyHandler = null;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function countOwned(col) {
    if (!col || typeof col !== 'object') return 0;
    return Object.keys(col).filter(function (k) { return col[k] && col[k].count > 0; }).length;
  }

  function getTaskDefinitions(save) {
    var pools = (save && save.pools) || {};
    var catPs = pools.cat || {};
    var dogPs = pools.dog || {};
    var spPs = pools.special || {};
    var totalPulls = (catPs.totalPulls || 0) + (dogPs.totalPulls || 0);
    var dogPulls = dogPs.totalPulls || 0;
    var totalOwned = countOwned(catPs.collection) + countOwned(dogPs.collection) + countOwned(spPs.collection);
    var spOwned = countOwned(spPs.collection);
    var courtyardCount = Array.isArray(save && save.courtyardPets) ? save.courtyardPets.length : 0;

    return [
      { id: 'pull_1', category: 'recruit', title: '初次敲罐', desc: '在任意招募池累计敲罐 1 次', progress: totalPulls, target: 1, reward: 5 },
      { id: 'pull_10', category: 'recruit', title: '大锤试手', desc: '在任意招募池累计敲罐 10 次', progress: totalPulls, target: 10, reward: 10 },
      { id: 'dog_1', category: 'recruit', title: '探访犬池', desc: '前往犬绒招募池敲罐 1 次', progress: dogPulls, target: 1, reward: 5 },
      { id: 'own_10', category: 'collect', title: '绒绒初聚', desc: '累计收录 10 只不同绒绒', progress: totalOwned, target: 10, reward: 10 },
      { id: 'own_30', category: 'collect', title: '满院绒声', desc: '累计收录 30 只不同绒绒', progress: totalOwned, target: 30, reward: 20 },
      { id: 'sp_1', category: 'special', title: '奇遇异兽', desc: '邂逅任意 1 只特殊异兽', progress: spOwned, target: 1, reward: 15 },
      { id: 'yard_1', category: 'courtyard', title: '庭院初栖', desc: '在主页面庭院放入 1 只绒绒', progress: courtyardCount, target: 1, reward: 5 }
    ];
  }

  function hasClaimable(save, categoryKey) {
    if (!save) return false;
    var claimed = save.claimedTasks || {};
    return getTaskDefinitions(save).some(function (t) {
      if (categoryKey && categoryKey !== 'all' && t.category !== categoryKey) return false;
      return !claimed[t.id] && t.progress >= t.target;
    });
  }

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function notifyToast(msg) {
    if (_opts && typeof _opts.showToast === 'function') _opts.showToast(msg);
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-task-root {',
      '  position: fixed; inset: 0; z-index: 9700;',
      '  background: rgba(12, 10, 10, 0.62); backdrop-filter: blur(2px);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrTaskFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrTaskFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-task-stage {',
      '  position: relative; overflow: hidden; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  filter: drop-shadow(0 16px 32px rgba(0, 0, 0, 0.45));',
      '}',
      '.rr-task-close-hit {',
      '  position: absolute; left: 86.0%; top: 11.8%; width: 9.6%; height: 4.6%; z-index: 60;',
      '  background: transparent; border: none; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      /* 顶部 5 栏分类条（底部对齐，高亮态向上探出小狐耳不抖动） */
      '.rr-task-tabs {',
      '  position: absolute; left: 9.2%; top: 22.3%; width: 81.6%; height: 4.5%; z-index: 50;',
      '  display: flex; align-items: flex-end; gap: 4px;',
      '}',
      '.rr-task-tab {',
      '  position: relative; flex: 1; height: 82%; border: none; padding: 0; cursor: pointer;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: bottom center;',
      '  background-color: transparent;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #5B422C; font-size: clamp(10.5px, 3.3cqw, 14px); font-weight: 700;',
      '  letter-spacing: 1px; -webkit-tap-highlight-color: transparent;',
      '  transition: color 0.14s ease;',
      '}',
      '.rr-task-tab.active {',
      '  height: 100%; color: #FFFFFF; font-weight: 800; padding-top: 4px;',
      '  text-shadow: 0 1px 3px rgba(108, 64, 24, 0.82);',
      '}',
      '.rr-task-tab-dot {',
      '  position: absolute; top: 1px; right: 3px; width: 7px; height: 7px; border-radius: 50%;',
      '  background: #DF483B; border: 1.5px solid #FFF7E8;',
      '}',
      /* 任务滚动区 */
      '.rr-task-list {',
      '  position: absolute; left: 9.6%; top: 28.4%; width: 80.8%; height: 47.6%; z-index: 45;',
      '  display: flex; flex-direction: column; gap: 10px;',
      '  overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 2px 1px 6px;',
      '  box-sizing: border-box; scrollbar-width: none;',
      '}',
      '.rr-task-list::-webkit-scrollbar { display: none; }',
      /* 任务栏.png (2048x600) 卡片 */
      '.rr-task-card {',
      '  position: relative; width: 100%; flex-shrink: 0; aspect-ratio: 2048 / 600;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  container-type: inline-size;',
      '}',
      '.rr-task-card-top {',
      '  position: absolute; left: 4.5%; right: 4.5%; top: 8%; height: 50%;',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '}',
      '.rr-task-card-info {',
      '  min-width: 0; flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 2px;',
      '}',
      '.rr-task-title {',
      '  color: #46321F; font-size: clamp(11.5px, 4.7cqw, 16px); font-weight: 800;',
      '  line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.rr-task-desc {',
      '  color: #70553B; font-size: clamp(9.5px, 3.6cqw, 12.5px); font-weight: 500;',
      '  line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.rr-task-act-btn {',
      '  flex-shrink: 0; padding: 4px 12px; border-radius: 999px; border: none;',
      '  font-size: clamp(9.5px, 3.5cqw, 12px); font-weight: 800; cursor: pointer;',
      '  white-space: nowrap; transition: transform 0.12s ease;',
      '}',
      '.rr-task-act-btn:active:not(:disabled) { transform: scale(0.94); }',
      '.rr-task-act-btn--claim {',
      '  background: linear-gradient(135deg, #C87B2E, #E5A74B); color: #FFFDF6;',
      '  box-shadow: 0 3px 8px rgba(164, 96, 28, 0.35);',
      '}',
      '.rr-task-act-btn--prog {',
      '  background: rgba(138, 108, 76, 0.16); color: #7C5E42; cursor: default;',
      '}',
      '.rr-task-act-btn--done {',
      '  background: rgba(110, 96, 82, 0.12); color: #9A8570; cursor: default;',
      '}',
      /* 下半奖励行（避开右下角小狐狸） */
      '.rr-task-card-bottom {',
      '  position: absolute; left: 4.5%; right: 20%; bottom: 8%; height: 34%;',
      '  display: flex; align-items: center; gap: 6px;',
      '}',
      '.rr-task-reward-label {',
      '  color: #B49470; font-size: clamp(9.5px, 3.7cqw, 12.5px); font-weight: 700;',
      '}',
      '.rr-task-reward-chip {',
      '  display: inline-flex; align-items: center; gap: 4px;',
      '  padding: 1px 8px 1px 4px; border-radius: 999px;',
      '  background: rgba(217, 166, 84, 0.16); border: 1px solid rgba(196, 146, 74, 0.35);',
      '  color: #6B4722; font-size: clamp(9.5px, 3.5cqw, 12px); font-weight: 800;',
      '}',
      '.rr-task-reward-chip img { width: 15px; height: 15px; object-fit: contain; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function applyStageGeometry(el) {
    if (!el) return;
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 844;
    var w = vw;
    var h = w / STAGE.aspect;
    if (h > vh) {
      h = vh;
      w = h * STAGE.aspect;
    }
    el.style.width = Math.floor(w) + 'px';
    el.style.height = Math.floor(h) + 'px';
    el.style.containerType = 'inline-size';
  }

  function handleClaim(taskDef) {
    var save = getSave();
    if (!save) return;
    if (!save.claimedTasks) save.claimedTasks = {};
    if (save.claimedTasks[taskDef.id] || taskDef.progress < taskDef.target) return;

    save.claimedTasks[taskDef.id] = true;
    save.tokens = (save.tokens || 0) + taskDef.reward;

    if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
    if (_opts && typeof _opts.playSfx === 'function') _opts.playSfx('SR');
    if (_opts && typeof _opts.onAfterClaim === 'function') _opts.onAfterClaim();

    notifyToast('任务达成！获得 ' + taskDef.reward + ' 枚敲锤券');
    renderContent();
  }

  function renderContent() {
    if (!_stageEl) return;
    var save = getSave();
    if (!save) return;
    var claimed = save.claimedTasks || {};

    var normalTabUrl = encodeAssetPath(TAB_NORMAL_PATH);
    var activeTabUrl = encodeAssetPath(TAB_ACTIVE_PATH);
    var cardBgUrl = encodeAssetPath(CARD_RAW_PATH);
    var catData = global.RongrongWorldData;
    var hammerIconUrl = catData ? catData.getAssetUrl('hammerSprite') : encodeAssetPath('绒绒/图片文件/锤子.png');

    // 1. 渲染 5 栏分类页签
    var tabsEl = _stageEl.querySelector('.rr-task-tabs');
    if (tabsEl) {
      tabsEl.innerHTML = '';
      CATEGORIES.forEach(function (cat) {
        var isAct = _activeCategory === cat.key;
        var hasDot = hasClaimable(save, cat.key);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rr-task-tab' + (isAct ? ' active' : '');
        btn.style.backgroundImage = 'url("' + (isAct ? activeTabUrl : normalTabUrl) + '")';
        btn.innerHTML = '<span>' + cat.label + '</span>' + (hasDot ? '<span class="rr-task-tab-dot"></span>' : '');
        btn.addEventListener('click', function () {
          _activeCategory = cat.key;
          renderContent();
        });
        tabsEl.appendChild(btn);
      });
    }

    // 2. 渲染任务栏卡片列表（可领取置顶 -> 进行中 -> 已领取）
    var listEl = _stageEl.querySelector('.rr-task-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    var tasks = getTaskDefinitions(save).filter(function (t) {
      return _activeCategory === 'all' || t.category === _activeCategory;
    });

    tasks.sort(function (a, b) {
      var sa = claimed[a.id] ? 2 : (a.progress >= a.target ? 0 : 1);
      var sb = claimed[b.id] ? 2 : (b.progress >= b.target ? 0 : 1);
      return sa - sb;
    });

    tasks.forEach(function (t) {
      var isClaimed = !!claimed[t.id];
      var canClaim = !isClaimed && t.progress >= t.target;
      var done = Math.min(t.progress, t.target);

      var card = document.createElement('div');
      card.className = 'rr-task-card';
      card.style.backgroundImage = 'url("' + cardBgUrl + '")';

      var btnCls = isClaimed
        ? 'rr-task-act-btn rr-task-act-btn--done'
        : (canClaim ? 'rr-task-act-btn rr-task-act-btn--claim' : 'rr-task-act-btn rr-task-act-btn--prog');
      var btnText = isClaimed ? '已领取' : (canClaim ? '领取' : (done + '/' + t.target));

      card.innerHTML =
        '<div class="rr-task-card-top">' +
          '<div class="rr-task-card-info">' +
            '<div class="rr-task-title">' + t.title + '</div>' +
            '<div class="rr-task-desc">' + t.desc + '（' + done + '/' + t.target + '）</div>' +
          '</div>' +
          '<button type="button" class="' + btnCls + '" ' + (canClaim ? '' : 'disabled') + '>' + btnText + '</button>' +
        '</div>' +
        '<div class="rr-task-card-bottom">' +
          '<span class="rr-task-reward-label">奖励</span>' +
          '<span class="rr-task-reward-chip"><img src="' + hammerIconUrl + '" alt="" />敲锤券 ×' + t.reward + '</span>' +
        '</div>';

      if (canClaim) {
        card.querySelector('.rr-task-act-btn').addEventListener('click', function () {
          handleClaim(t);
        });
      }
      listEl.appendChild(card);
    });
  }

  function open(options) {
    _opts = options || {};
    _activeCategory = 'all';
    ensureStyles();
    _isOpen = true;

    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.addEventListener('click', function (ev) {
      if (ev.target === root) close();
    });

    var stage = document.createElement('div');
    stage.className = 'rr-task-stage';
    stage.style.backgroundImage = 'url("' + encodeAssetPath(BG_RAW_PATH) + '")';
    applyStageGeometry(stage);
    _stageEl = stage;

    var closeHit = document.createElement('button');
    closeHit.type = 'button';
    closeHit.className = 'rr-task-close-hit';
    closeHit.setAttribute('aria-label', '关闭任务页面');
    closeHit.addEventListener('click', close);

    var tabs = document.createElement('div');
    tabs.className = 'rr-task-tabs';

    var list = document.createElement('div');
    list.className = 'rr-task-list';

    stage.appendChild(closeHit);
    stage.appendChild(tabs);
    stage.appendChild(list);
    root.appendChild(stage);
    document.body.appendChild(root);

    renderContent();

    _resizeHandler = function () { applyStageGeometry(stage); };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') close();
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    _isOpen = false;
    _stageEl = null;
    var root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    if (_resizeHandler) {
      global.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    if (_keyHandler) {
      global.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
    if (_opts && typeof _opts.onClose === 'function') {
      _opts.onClose();
    }
  }

  var API = {
    version: '1.0.0',
    getTaskDefinitions: getTaskDefinitions,
    hasClaimable: hasClaimable,
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldTaskEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

