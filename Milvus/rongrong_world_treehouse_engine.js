/**
 * 绒绒世界 · 爬架内页独立引擎 (Milvus/rongrong_world_treehouse_engine.js)
 * 职责：
 * 1. 1200x2452 坐标锁定爬架舞台，6 层「之」字形树干软垫精准落位
 * 2. 跨猫/狗/特殊异兽三池去重聚合（重复仅显示一只），按页懒加载（每页 6 只 + 下一页静默预加载）
 * 3. 左上角模糊搜索输入框 + 「筛选」双维浮层（稀有度 × 品种）+ 右上角已收集计数与快捷品类切换
 * 4. 底部自适应分页点（多页自动滑动窗口防溢出）、触屏左右滑翻页、点击绒绒弹名片鉴赏
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-treehouse-root';
  var STYLE_ID = 'rongrong-treehouse-styles';

  var BG_RAW_PATH = '绒绒/图片文件/爬架内页.jpg';
  var STAGE = { width: 1200, height: 2452, aspect: 1200 / 2452 };
  var PAGE_SIZE = 6;

  // 6 层树干软垫精准锚点（对照 爬架内页-参考.jpg 1200x2452）
  var PERCHES = [
    { index: 0, left: 71.0, petTop: 29.2, nameTop: 30.8 },
    { index: 1, left: 28.5, petTop: 42.5, nameTop: 44.1 },
    { index: 2, left: 71.0, petTop: 55.6, nameTop: 57.2 },
    { index: 3, left: 28.5, petTop: 68.6, nameTop: 70.2 },
    { index: 4, left: 71.0, petTop: 81.8, nameTop: 83.4 },
    { index: 5, left: 28.5, petTop: 94.0, nameTop: 95.3 }
  ];

  var ICONS = {
    back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>'
  };

  var _isOpen = false;
  var _opts = null;
  var _stageEl = null;
  var _resizeHandler = null;
  var _keyHandler = null;

  var _state = {
    query: '',
    species: 'ALL',  // 'ALL' | 'cat' | 'dog' | 'special'
    rarity: 'ALL',   // 'ALL' | 'SP' | 'SSR' | 'SR' | 'R'
    page: 0,
    filterOpen: false
  };

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function getRarityConfig(rarity) {
    if (rarity === 'SP' && global.RongrongWorldSpecialData && global.RongrongWorldSpecialData.SP_RARITY_CONFIG) {
      return global.RongrongWorldSpecialData.SP_RARITY_CONFIG;
    }
    var catData = global.RongrongWorldData;
    return (catData && catData.RARITY_CONFIG && catData.RARITY_CONFIG[rarity]) || {
      code: rarity || 'R',
      label: '隐秘',
      accent: '#6EA39B',
      glow: 'rgba(126,182,173,0.45)',
      badgeBg: 'linear-gradient(135deg, #56857E, #84B4AC)',
      badgeText: '#FFFFFF'
    };
  }

  function getSpeciesLabel(speciesKey) {
    if (speciesKey === 'cat') return '猫绒绒';
    if (speciesKey === 'dog') return '狗绒绒';
    if (speciesKey === 'special') return '特殊异兽';
    return '绒绒';
  }

  // ==================== 跨池去重聚合（重复只显示一只） ====================
  function collectUniqueOwned(save) {
    var result = [];
    var seen = {};
    var pools = (save && save.pools) || {};

    function ingest(poolArr, poolState, speciesKey) {
      if (!Array.isArray(poolArr) || !poolState || !poolState.collection) return;
      for (var i = 0; i < poolArr.length; i++) {
        var pet = poolArr[i];
        var rec = poolState.collection[pet.id];
        if (!rec || !(rec.count > 0)) continue;
        var uid = speciesKey + ':' + pet.id;
        if (seen[uid]) continue;
        seen[uid] = true;
        result.push({
          uid: uid,
          species: speciesKey,
          speciesLabel: getSpeciesLabel(speciesKey),
          pet: pet,
          count: rec.count,
          firstAt: rec.firstAt || 0,
          lastAt: rec.lastAt || 0
        });
      }
    }

    var spData = global.RongrongWorldSpecialData;
    var catData = global.RongrongWorldData;
    var dogData = global.RongrongWorldDogData;

    ingest(spData && spData.SPECIAL_POOL, pools.special, 'special');
    ingest(catData && catData.CAT_POOL, pools.cat, 'cat');
    ingest(dogData && dogData.DOG_POOL, pools.dog, 'dog');

    var rarityOrder = { SP: 0, SSR: 1, SR: 2, R: 3 };
    result.sort(function (a, b) {
      var ra = rarityOrder[a.pet.rarity] !== undefined ? rarityOrder[a.pet.rarity] : 9;
      var rb = rarityOrder[b.pet.rarity] !== undefined ? rarityOrder[b.pet.rarity] : 9;
      if (ra !== rb) return ra - rb;
      if (b.lastAt !== a.lastAt) return b.lastAt - a.lastAt;
      return a.pet.shortName.localeCompare(b.pet.shortName, 'zh-CN');
    });

    var totalCatalog =
      (catData && catData.CAT_POOL ? catData.CAT_POOL.length : 0) +
      (dogData && dogData.DOG_POOL ? dogData.DOG_POOL.length : 0) +
      (spData && spData.SPECIAL_POOL ? spData.SPECIAL_POOL.length : 0);

    return { items: result, totalCatalog: totalCatalog };
  }

  function applyFilters(allItems) {
    var q = (_state.query || '').trim().toLowerCase();
    return allItems.filter(function (entry) {
      if (_state.species !== 'ALL' && entry.species !== _state.species) return false;
      if (_state.rarity !== 'ALL' && entry.pet.rarity !== _state.rarity) return false;
      if (q) {
        var hay = (entry.pet.fullName + ' ' + entry.pet.shortName + ' ' + entry.speciesLabel + ' ' + entry.pet.rarity + ' ' + entry.pet.rarityLabel).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  // ==================== 样式注入（无 -overlay 后缀） ====================
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-treehouse-root {',
      '  position: fixed; inset: 0; z-index: 9550;',
      '  background: radial-gradient(circle at 50% 25%, #2c3138 0%, #16181c 100%);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrTreeFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrTreeFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-tree-stage {',
      '  position: relative; overflow: hidden;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.6);',
      '  touch-action: pan-y;',
      '}',
      '.rr-tree-back-btn {',
      '  position: absolute; right: 3.0%; top: 2.0%; z-index: 70;',
      '  width: 34px; height: 34px; padding: 0; border: none; background: transparent;',
      '  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));',
      '}',
      '.rr-tree-back-btn:active { transform: scale(0.91); }',
      '.rr-tree-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 左上搜索框：严丝合缝嵌在底图搜索胶囊中 */
      '.rr-tree-search-wrap {',
      '  position: absolute; left: 6.4%; top: 10.1%; width: 17.8%; height: 2.65%; z-index: 60;',
      '  display: flex; align-items: center;',
      '}',
      '.rr-tree-search-input {',
      '  width: 100%; height: 100%; border: none; outline: none; background: transparent;',
      '  color: #FFF9EE; font-size: clamp(9.5px, 2.7cqw, 12.5px); font-weight: 600;',
      '  padding: 0 14px 0 6px; box-sizing: border-box;',
      '  text-shadow: 0 1px 2px rgba(20, 26, 36, 0.8);',
      '}',
      '.rr-tree-search-input::placeholder { color: rgba(244, 240, 232, 0.72); }',
      '.rr-tree-search-clear {',
      '  position: absolute; right: 2px; top: 50%; transform: translateY(-50%);',
      '  width: 15px; height: 15px; border-radius: 50%; border: none; padding: 0;',
      '  background: rgba(30, 34, 42, 0.55); color: #FFF; cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '}',
      /* 左上筛选按钮热区 */
      '.rr-tree-filter-btn {',
      '  position: absolute; left: 25.4%; top: 10.1%; width: 14.0%; height: 2.65%; z-index: 60;',
      '  background: transparent; border: none; cursor: pointer; padding: 0;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-tree-filter-dot {',
      '  position: absolute; top: -2px; right: 2px; width: 7px; height: 7px; border-radius: 50%;',
      '  background: #F0B643; border: 1.5px solid #2A2E38;',
      '}',
      /* 右上已收集计数 */
      '.rr-tree-count {',
      '  position: absolute; left: 88.0%; top: 10.25%; z-index: 55; pointer-events: none;',
      '  color: #FFF8EA; font-size: clamp(10px, 2.8cqw, 13px); font-weight: 700;',
      '  text-shadow: 0 1px 3px rgba(24, 28, 36, 0.85); white-space: nowrap;',
      '}',
      /* 6 个软垫上的绒绒 */
      '.rr-tree-perch-pet {',
      '  position: absolute; z-index: 30; width: 35%;',
      '  transform: translate(-50%, -93%);',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  animation: rrPerchHop 0.34s cubic-bezier(0.22, 1.28, 0.36, 1) both;',
      '}',
      '@keyframes rrPerchHop {',
      '  0% { opacity: 0; transform: translate(-50%, -78%) scale(0.72); }',
      '  100% { opacity: 1; transform: translate(-50%, -93%) scale(1); }',
      '}',
      '.rr-tree-perch-pet:active img { transform: scale(0.94, 1.05); }',
      '.rr-tree-perch-pet img {',
      '  width: 100%; height: auto; display: block; object-fit: contain; pointer-events: none;',
      '  filter: drop-shadow(0 6px 8px rgba(34, 26, 20, 0.36));',
      '  transition: transform 0.14s ease;',
      '}',
      '.rr-tree-perch-name {',
      '  position: absolute; z-index: 35; transform: translateX(-50%);',
      '  padding: 1px 8px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(44, 42, 46, 0.78); border: 1px solid rgba(242, 224, 186, 0.55);',
      '  color: #FFF7E8; font-size: clamp(9px, 2.65cqw, 12px); font-weight: 700;',
      '  box-shadow: 0 2px 6px rgba(0,0,0,0.35); pointer-events: none;',
      '  display: inline-flex; align-items: center; gap: 4px;',
      '}',
      '.rr-tree-r-dot {',
      '  width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0;',
      '}',
      /* 底部极简分页小点（无厚重底栏） */
      '.rr-tree-pager {',
      '  position: absolute; left: 50%; bottom: 1.2%; transform: translateX(-50%); z-index: 65;',
      '  display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px;',
      '}',
      '.rr-tree-dots { display: inline-flex; align-items: center; gap: 6px; }',
      '.rr-tree-dot {',
      '  width: 6px; height: 6px; border-radius: 999px; border: none; padding: 0; cursor: pointer;',
      '  background: rgba(255, 250, 240, 0.48); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);',
      '  transition: all 0.18s ease;',
      '}',
      '.rr-tree-dot.active { width: 14px; background: rgba(246, 206, 118, 0.95); }',
      /* 筛选浮层 */
      '.rr-tree-popover {',
      '  position: absolute; left: 5.5%; top: 14.0%; width: 89%; z-index: 80;',
      '  background: rgba(250, 244, 232, 0.96); border: 1.5px solid #C8AA7D; border-radius: 16px;',
      '  padding: 12px; box-sizing: border-box; color: #3D2B1E;',
      '  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);',
      '  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);',
      '}',
      '.rr-tree-pop-sec { margin-bottom: 10px; }',
      '.rr-tree-pop-label { font-size: 11.5px; font-weight: 800; color: #6E523A; margin-bottom: 6px; }',
      '.rr-tree-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }',
      '.rr-tree-chip {',
      '  padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(154, 120, 82, 0.35);',
      '  background: rgba(255, 255, 255, 0.75); color: #543B28; font-size: 11.5px; font-weight: 700;',
      '  cursor: pointer;',
      '}',
      '.rr-tree-chip.active { background: #5C402B; color: #FFF5E2; border-color: #3E2A1B; }',
      '.rr-tree-pop-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }',
      /* 空状态提示 */
      '.rr-tree-empty {',
      '  position: absolute; left: 50%; top: 48%; transform: translate(-50%, -50%); z-index: 45;',
      '  width: 76%; padding: 18px 14px; border-radius: 16px; text-align: center;',
      '  background: rgba(250, 244, 232, 0.92); border: 1.5px solid #C8AA7D; color: #4A3525;',
      '  box-shadow: 0 14px 32px rgba(0,0,0,0.32);',
      '}',
      /* 绒绒鉴赏名片弹窗 */
      '.rr-tree-card-backdrop {',
      '  position: fixed; inset: 0; z-index: 9750;',
      '  background: rgba(14, 12, 12, 0.72); backdrop-filter: blur(4px);',
      '  display: flex !important; visibility: visible !important;',
      '  align-items: center; justify-content: center; padding: 16px;',
      '}',
      '.rr-tree-card-modal {',
      '  width: min(330px, 92vw); border-radius: 20px; padding: 18px 16px 16px;',
      '  background: linear-gradient(180deg, #FCF6EA 0%, #F1E5CF 100%);',
      '  border: 1.5px solid #C8AA7D; color: #3D2B1E; text-align: center;',
      '  box-shadow: 0 22px 54px rgba(0,0,0,0.55); position: relative;',
      '}',
      '.rr-tree-card-close {',
      '  position: absolute; right: 12px; top: 12px; width: 28px; height: 28px; border-radius: 50%;',
      '  border: 1px solid rgba(140, 108, 72, 0.35); background: rgba(255,255,255,0.7);',
      '  color: #543B28; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;',
      '}',
      '.rr-tree-card-img {',
      '  width: 72%; max-height: 220px; object-fit: contain; margin: 4px auto 8px; display: block;',
      '  filter: drop-shadow(0 10px 16px rgba(45, 30, 18, 0.28));',
      '}'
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

  function prefetchNextPage(filteredItems, pageIdx) {
    var start = (pageIdx + 1) * PAGE_SIZE;
    if (start >= filteredItems.length) return;
    var slice = filteredItems.slice(start, start + PAGE_SIZE);
    slice.forEach(function (entry) {
      var img = new Image();
      img.decoding = 'async';
      img.src = entry.pet.imageUrl;
    });
  }

  // ==================== 点击绒绒弹出名片 ====================
  function openPetCard(entry) {
    var rCfg = getRarityConfig(entry.pet.rarity);
    var backdrop = document.createElement('div');
    backdrop.className = 'rr-tree-card-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var dateStr = entry.firstAt
      ? new Date(entry.firstAt).toLocaleDateString('zh-CN')
      : '已收录';

    var modal = document.createElement('div');
    modal.className = 'rr-tree-card-modal';
    modal.innerHTML =
      '<button type="button" class="rr-tree-card-close" id="rr-tc-close">' + ICONS.close + '</button>' +
      '<div style="display:inline-flex;gap:6px;margin-bottom:6px;">' +
        '<span style="padding:2px 9px;border-radius:999px;font-size:11px;font-weight:800;background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + ' · ' + rCfg.label + '</span>' +
        '<span style="padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(92,64,43,0.12);color:#5C402B;">' + entry.speciesLabel + '</span>' +
      '</div>' +
      '<img class="rr-tree-card-img" src="' + entry.pet.imageUrl + '" alt="' + entry.pet.fullName + '" />' +
      '<div style="font-size:17px;font-weight:800;margin-bottom:6px;">' + entry.pet.fullName + '</div>' +
      '<div style="font-size:12px;color:#7C5C42;display:flex;justify-content:center;gap:14px;">' +
        '<span>已拥有 <b>×' + entry.count + '</b></span>' +
        '<span>初遇 ' + dateStr + '</span>' +
      '</div>';

    modal.querySelector('#rr-tc-close').addEventListener('click', function () {
      backdrop.remove();
    });
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
  }

  // ==================== 渲染动态内容（软垫、分页、筛选浮层） ====================
  function renderDynamicContent() {
    if (!_stageEl) return;
    var save = _opts && typeof _opts.getSave === 'function' ? _opts.getSave() : (_opts && _opts.save);
    var agg = collectUniqueOwned(save);
    var filtered = applyFilters(agg.items);
    var totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (_state.page >= totalPages) _state.page = totalPages - 1;
    if (_state.page < 0) _state.page = 0;

    // 1. 更新右上角已收集计数
    var countEl = _stageEl.querySelector('.rr-tree-count');
    if (countEl) {
      var isFiltered = _state.species !== 'ALL' || _state.rarity !== 'ALL' || !!_state.query.trim();
      countEl.textContent = isFiltered
        ? (filtered.length + '/' + agg.items.length)
        : (agg.items.length + '/' + agg.totalCatalog);
    }

    // 2. 更新筛选高亮小点
    var filterDot = _stageEl.querySelector('.rr-tree-filter-dot');
    if (filterDot) {
      filterDot.style.display = (_state.species !== 'ALL' || _state.rarity !== 'ALL') ? 'block' : 'none';
    }

    // 3. 清理旧软垫立绘、空提示、分页条与筛选浮层
    _stageEl.querySelectorAll('.rr-tree-perch-pet, .rr-tree-perch-name, .rr-tree-empty, .rr-tree-pager, .rr-tree-popover').forEach(function (n) {
      n.remove();
    });

    // 4. 渲染当前页最多 6 只绒绒到 6 个软垫上
    var pageItems = filtered.slice(_state.page * PAGE_SIZE, (_state.page + 1) * PAGE_SIZE);
    if (!pageItems.length) {
      var emptyBox = document.createElement('div');
      emptyBox.className = 'rr-tree-empty';
      var hasAnyOwned = agg.items.length > 0;
      emptyBox.innerHTML =
        '<div style="font-size:14px;font-weight:800;margin-bottom:6px;">' +
          (hasAnyOwned ? '未找到符合条件的绒绒' : '爬架上还空荡荡的') +
        '</div>' +
        '<div style="font-size:12px;color:#7C5C42;margin-bottom:12px;">' +
          (hasAnyOwned ? '试试清空搜索词或重置筛选条件吧。' : '快去招募砸罐子，把可爱的绒绒接回爬架吧！') +
        '</div>' +
        '<button type="button" id="rr-tree-empty-act" style="padding:6px 16px;border-radius:999px;border:none;background:linear-gradient(135deg,#B87932,#D89B49);color:#FFF9EC;font-size:12px;font-weight:700;cursor:pointer;">' +
          (hasAnyOwned ? '重置筛选' : '去招募') +
        '</button>';
      emptyBox.querySelector('#rr-tree-empty-act').addEventListener('click', function () {
        if (hasAnyOwned) {
          _state.query = '';
          _state.species = 'ALL';
          _state.rarity = 'ALL';
          _state.page = 0;
          var inp = _stageEl.querySelector('.rr-tree-search-input');
          if (inp) inp.value = '';
          var clr = _stageEl.querySelector('.rr-tree-search-clear');
          if (clr) clr.style.display = 'none';
          renderDynamicContent();
        } else {
          close();
          if (_opts && typeof _opts.onGoRecruit === 'function') _opts.onGoRecruit();
        }
      });
      _stageEl.appendChild(emptyBox);
    } else {
      pageItems.forEach(function (entry, idx) {
        var perch = PERCHES[idx];
        if (!perch) return;
        var rCfg = getRarityConfig(entry.pet.rarity);

        var petWrap = document.createElement('div');
        petWrap.className = 'rr-tree-perch-pet';
        petWrap.style.left = perch.left + '%';
        petWrap.style.top = perch.petTop + '%';
        petWrap.style.animationDelay = (idx * 35) + 'ms';
        petWrap.innerHTML = '<img decoding="async" src="' + entry.pet.imageUrl + '" alt="' + entry.pet.fullName + '" />';
        petWrap.addEventListener('click', function () {
          if (global.RongrongWorldPetDetailEngine && typeof global.RongrongWorldPetDetailEngine.open === 'function') {
            global.RongrongWorldPetDetailEngine.open({
              list: filtered,
              initialIndex: _state.page * PAGE_SIZE + idx,
              getSave: function () { return _opts && typeof _opts.getSave === 'function' ? _opts.getSave() : (_opts && _opts.save); },
              onPersist: function () { if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist(); },
              onGoCourtyard: function () {
                close();
                if (_opts && typeof _opts.onGoCourtyard === 'function') _opts.onGoCourtyard();
              },
              onClose: function () { renderDynamicContent(); }
            });
          } else {
            openPetCard(entry);
          }
        });

        var nameTag = document.createElement('div');
        nameTag.className = 'rr-tree-perch-name';
        nameTag.style.left = perch.left + '%';
        nameTag.style.top = perch.nameTop + '%';
        nameTag.innerHTML =
          '<span class="rr-tree-r-dot" style="background:' + rCfg.accent + ';"></span>' +
          '<span>' + (entry.species === 'special' ? entry.pet.fullName : entry.pet.shortName) + '</span>';

        _stageEl.appendChild(petWrap);
        _stageEl.appendChild(nameTag);
      });

      prefetchNextPage(filtered, _state.page);
    }

    // 5. 渲染底部分页点（含多页 7 点滑动窗口防溢出）
    var pager = document.createElement('div');
    pager.className = 'rr-tree-pager';

    var maxDots = 7;
    var winStart = 0;
    var winEnd = totalPages - 1;
    if (totalPages > maxDots) {
      winStart = Math.max(0, _state.page - 3);
      winEnd = Math.min(totalPages - 1, winStart + maxDots - 1);
      if (winEnd - winStart < maxDots - 1) {
        winStart = Math.max(0, winEnd - maxDots + 1);
      }
    }

    var dotsHtml = '';
    for (var p = winStart; p <= winEnd; p++) {
      dotsHtml += '<button type="button" class="rr-tree-dot ' + (p === _state.page ? 'active' : '') + '" data-pg="' + p + '" aria-label="第' + (p + 1) + '页"></button>';
    }

    pager.innerHTML = '<div class="rr-tree-dots">' + dotsHtml + '</div>';

    pager.querySelectorAll('.rr-tree-dot').forEach(function (dot) {
      dot.addEventListener('click', function () {
        _state.page = Number(dot.dataset.pg) || 0;
        renderDynamicContent();
      });
    });
    _stageEl.appendChild(pager);

    // 6. 若筛选浮层展开，则渲染双维筛选面板
    if (_state.filterOpen) {
      renderFilterPopover();
    }
  }

  function renderFilterPopover() {
    var pop = document.createElement('div');
    pop.className = 'rr-tree-popover';

    var speciesOpts = [
      { k: 'ALL', l: '全部品种' },
      { k: 'cat', l: '猫绒绒' },
      { k: 'dog', l: '狗绒绒' },
      { k: 'special', l: '特殊异兽' }
    ];
    var rarityOpts = [
      { k: 'ALL', l: '全部稀有度' },
      { k: 'SP', l: 'SP 异兽' },
      { k: 'SSR', l: 'SSR 绝密' },
      { k: 'SR', l: 'SR 机密' },
      { k: 'R', l: 'R 隐秘' }
    ];

    pop.innerHTML =
      '<div class="rr-tree-pop-sec">' +
        '<div class="rr-tree-pop-label">按品种筛选</div>' +
        '<div class="rr-tree-chip-row">' +
          speciesOpts.map(function (o) {
            return '<button type="button" class="rr-tree-chip ' + (_state.species === o.k ? 'active' : '') + '" data-fsp="' + o.k + '">' + o.l + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="rr-tree-pop-sec">' +
        '<div class="rr-tree-pop-label">按稀有度筛选</div>' +
        '<div class="rr-tree-chip-row">' +
          rarityOpts.map(function (o) {
            return '<button type="button" class="rr-tree-chip ' + (_state.rarity === o.k ? 'active' : '') + '" data-frr="' + o.k + '">' + o.l + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="rr-tree-pop-actions">' +
        '<button type="button" class="rr-tree-chip" id="rr-f-reset">重置</button>' +
        '<button type="button" class="rr-tree-chip active" id="rr-f-done">完成</button>' +
      '</div>';

    pop.querySelectorAll('[data-fsp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        _state.species = btn.dataset.fsp;
        _state.page = 0;
        renderDynamicContent();
      });
    });
    pop.querySelectorAll('[data-frr]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        _state.rarity = btn.dataset.frr;
        _state.page = 0;
        renderDynamicContent();
      });
    });
    pop.querySelector('#rr-f-reset').addEventListener('click', function () {
      _state.species = 'ALL';
      _state.rarity = 'ALL';
      _state.page = 0;
      renderDynamicContent();
    });
    pop.querySelector('#rr-f-done').addEventListener('click', function () {
      _state.filterOpen = false;
      renderDynamicContent();
    });

    _stageEl.appendChild(pop);
  }

  // ==================== 打开 / 关闭爬架内页 ====================
  function open(options) {
    _opts = options || {};
    ensureStyles();
    _isOpen = true;
    _state.query = '';
    _state.species = 'ALL';
    _state.rarity = 'ALL';
    _state.page = 0;
    _state.filterOpen = false;

    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;

    var stage = document.createElement('div');
    stage.className = 'rr-tree-stage';
    stage.style.backgroundImage = 'url("' + encodeAssetPath(BG_RAW_PATH) + '")';
    applyStageGeometry(stage);
    _stageEl = stage;

    // 右上返回主页面按钮
    var backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'rr-tree-back-btn';
    backBtn.setAttribute('aria-label', '返回');
    backBtn.innerHTML = '<img src="' + encodeAssetPath('通用图标/返回按钮.png') + '" alt="返回" />';
    backBtn.addEventListener('click', close);

    // 左上搜索输入框（贴合底图搜索槽）
    var searchWrap = document.createElement('div');
    searchWrap.className = 'rr-tree-search-wrap';
    searchWrap.innerHTML =
      '<input type="text" class="rr-tree-search-input" placeholder="搜名字" autocomplete="off" />' +
      '<button type="button" class="rr-tree-search-clear" style="display:none;" aria-label="清空搜索">' + ICONS.close + '</button>';

    var searchInput = searchWrap.querySelector('.rr-tree-search-input');
    var clearBtn = searchWrap.querySelector('.rr-tree-search-clear');
    searchInput.addEventListener('input', function () {
      _state.query = searchInput.value || '';
      _state.page = 0;
      clearBtn.style.display = _state.query ? 'inline-flex' : 'none';
      renderDynamicContent();
    });
    clearBtn.addEventListener('click', function () {
      searchInput.value = '';
      _state.query = '';
      _state.page = 0;
      clearBtn.style.display = 'none';
      renderDynamicContent();
    });

    // 紧邻右侧「筛选」热区按钮
    var filterBtn = document.createElement('button');
    filterBtn.type = 'button';
    filterBtn.className = 'rr-tree-filter-btn';
    filterBtn.setAttribute('aria-label', '筛选稀有度和品种');
    filterBtn.innerHTML = '<span class="rr-tree-filter-dot" style="display:none;"></span>';
    filterBtn.addEventListener('click', function () {
      _state.filterOpen = !_state.filterOpen;
      renderDynamicContent();
    });

    // 右上已收集计数
    var countEl = document.createElement('div');
    countEl.className = 'rr-tree-count';

    // 触屏左右滑动翻页
    var touchStartX = 0;
    var touchStartY = 0;
    stage.addEventListener('touchstart', function (ev) {
      if (!ev.touches || !ev.touches.length) return;
      touchStartX = ev.touches[0].clientX;
      touchStartY = ev.touches[0].clientY;
    }, { passive: true });
    stage.addEventListener('touchend', function (ev) {
      if (!ev.changedTouches || !ev.changedTouches.length) return;
      var dx = ev.changedTouches[0].clientX - touchStartX;
      var dy = ev.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        var saveObj = _opts && typeof _opts.getSave === 'function' ? _opts.getSave() : (_opts && _opts.save);
        var filtered = applyFilters(collectUniqueOwned(saveObj).items);
        var totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        if (dx < 0 && _state.page < totalPages - 1) {
          _state.page++;
          renderDynamicContent();
        } else if (dx > 0 && _state.page > 0) {
          _state.page--;
          renderDynamicContent();
        }
      }
    }, { passive: true });

    stage.appendChild(backBtn);
    stage.appendChild(searchWrap);
    stage.appendChild(filterBtn);
    stage.appendChild(countEl);
    root.appendChild(stage);
    document.body.appendChild(root);

    renderDynamicContent();

    _resizeHandler = function () {
      applyStageGeometry(stage);
    };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (document.activeElement === searchInput) return;
      if (global.RongrongWorldPetDetailEngine && global.RongrongWorldPetDetailEngine.isOpen && global.RongrongWorldPetDetailEngine.isOpen()) {
        return;
      }
      if (ev.key === 'Escape') {
        var cardModal = document.querySelector('.rr-tree-card-backdrop');
        if (cardModal) { cardModal.remove(); return; }
        if (_state.filterOpen) { _state.filterOpen = false; renderDynamicContent(); return; }
        close();
      } else if (ev.key === 'ArrowLeft') {
        if (_state.page > 0) { _state.page--; renderDynamicContent(); }
      } else if (ev.key === 'ArrowRight') {
        var saveObj = _opts && typeof _opts.getSave === 'function' ? _opts.getSave() : (_opts && _opts.save);
        var totalPages = Math.max(1, Math.ceil(applyFilters(collectUniqueOwned(saveObj).items).length / PAGE_SIZE));
        if (_state.page < totalPages - 1) { _state.page++; renderDynamicContent(); }
      }
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    if (global.RongrongWorldPetDetailEngine && global.RongrongWorldPetDetailEngine.isOpen && global.RongrongWorldPetDetailEngine.isOpen()) {
      global.RongrongWorldPetDetailEngine.close();
    }
    _isOpen = false;
    _stageEl = null;
    var root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    document.querySelectorAll('.rr-tree-card-backdrop').forEach(function (n) { n.remove(); });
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
    open: open,
    close: close,
    isOpen: function () { return _isOpen; },
    collectUniqueOwned: collectUniqueOwned
  };

  global.RongrongWorldTreehouseEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

