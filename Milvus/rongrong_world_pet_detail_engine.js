/**
 * 绒绒世界 · 具体宠物详情页独立引擎 (Milvus/rongrong_world_pet_detail_engine.js)
 * 职责：
 * 1. 1200x2506 坐标锁定舞台（严格对照 具体宠物.jpg / 具体宠物-参考.jpg）
 * 2. 左侧竖排名字位、初始 1 颗鎏金星、橙红竖签品阶占位、木台立绘与左右箭头切换
 * 3. 阶段/等级/喜好/好感度/心情值占位区（为后期养成系统预留数据结构）
 * 4. 左下「放入 / 收回」按钮（主页面严格上限 10 只）与右下「去庭院」快捷入口
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-pet-detail-root';
  var STYLE_ID = 'rongrong-pet-detail-styles';

  var BG_RAW_PATH = '绒绒/图片文件/具体宠物.jpg';
  var FEED_ICON_PATH = '绒绒/图片文件/喂食图标.png';
  var PET_ICON_PATH = '绒绒/图片文件/哄哄图标.png';
  var STAGE = { width: 1200, height: 2506, aspect: 1200 / 2506 };
  var MAX_COURTYARD_PETS = 10;

  var ICONS = {
    back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="15" height="15" fill="url(#rrStarGrad)" stroke="#FFF4C8" stroke-width="1.2"><defs><linearGradient id="rrStarGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFF2B2"/><stop offset="55%" stop-color="#E8B24B"/><stop offset="100%" stop-color="#B87624"/></linearGradient></defs><path d="M12 2.2l2.6 6.8 6.9 2.6-6.9 2.6L12 21l-2.6-6.8-6.9-2.6 6.9-2.6z"/></svg>'
  };

  var _isOpen = false;
  var _opts = null;
  var _list = [];
  var _index = 0;
  var _stageEl = null;
  var _resizeHandler = null;
  var _keyHandler = null;
  var _toastTimer = null;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function showToast(msg) {
    var old = document.getElementById('rr-pd-toast');
    if (old) old.remove();
    if (_toastTimer) clearTimeout(_toastTimer);
    var div = document.createElement('div');
    div.id = 'rr-pd-toast';
    div.className = 'rr-pd-toast';
    div.textContent = msg;
    document.body.appendChild(div);
    _toastTimer = setTimeout(function () {
      if (div.parentNode) div.remove();
    }, 1800);
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-pet-detail-root {',
      '  position: fixed; inset: 0; z-index: 9650;',
      '  background: radial-gradient(circle at 50% 25%, #232a36 0%, #11151d 100%);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrPdFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrPdFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-pd-stage {',
      '  position: relative; overflow: hidden;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);',
      '}',
      '.rr-pd-back {',
      '  position: absolute; right: 3.0%; top: 2.0%; z-index: 70;',
      '  width: 34px; height: 34px; padding: 0; border: none; background: transparent;',
      '  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));',
      '}',
      '.rr-pd-back:active { transform: scale(0.91); }',
      '.rr-pd-back img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 左侧竖排名字 + 初始1星 + 橙红竖签品阶 */
      '.rr-pd-name-vert {',
      '  position: absolute; left: 10.6%; top: 14.8%; width: 7.8%; z-index: 30;',
      '  writing-mode: vertical-rl; text-orientation: upright; white-space: nowrap;',
      '  display: flex; align-items: center; justify-content: flex-start;',
      '  color: #FFFBF0; font-size: clamp(13px, 4.1cqw, 19px); font-weight: 800;',
      '  letter-spacing: 2px; line-height: 1.05; pointer-events: none;',
      '  text-shadow: 0 2px 8px rgba(18, 24, 38, 0.85);',
      '}',
      '.rr-pd-name-vert--long { font-size: clamp(11px, 3.3cqw, 16px); letter-spacing: 1px; }',
      '.rr-pd-stars {',
      '  position: absolute; left: 12.2%; top: 26.5%; z-index: 30;',
      '  display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none;',
      '  filter: drop-shadow(0 2px 4px rgba(20, 14, 6, 0.5));',
      '}',
      '.rr-pd-seal {',
      '  position: absolute; left: 20.2%; top: 19.2%; width: 4.9%; height: 9.2%; z-index: 30;',
      '  display: flex; align-items: center; justify-content: center;',
      '  writing-mode: vertical-rl; text-orientation: upright; white-space: nowrap;',
      '  color: #FFF7E4; font-size: clamp(8px, 2.4cqw, 11.5px); font-weight: 800;',
      '  letter-spacing: 0.4px; line-height: 1.02; pointer-events: none;',
      '  text-shadow: 0 1px 3px rgba(72, 24, 12, 0.8);',
      '}',
      /* 木台居中立绘 */
      '.rr-pd-pet-wrap {',
      '  position: absolute; left: 50%; top: 58.6%; width: 62%; z-index: 25;',
      '  transform: translate(-50%, -95%); cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-pd-pet-img {',
      '  width: 100%; height: auto; max-height: 40vh; object-fit: contain; display: block;',
      '  filter: drop-shadow(0 12px 18px rgba(18, 22, 34, 0.45));',
      '  animation: rrPdBreathe 3.2s ease-in-out infinite;',
      '}',
      '@keyframes rrPdBreathe {',
      '  0%, 100% { transform: translateY(0) scale(1); }',
      '  50% { transform: translateY(-3px) scale(1.015, 0.99); }',
      '}',
      '.rr-pd-pet-wrap.hop .rr-pd-pet-img { animation: rrPdHop 0.36s cubic-bezier(0.22, 1.35, 0.36, 1); }',
      '@keyframes rrPdHop {',
      '  0% { transform: translateY(0) scale(1); }',
      '  40% { transform: translateY(-16px) scale(0.96, 1.05); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      /* 透明精准热区 */
      '.rr-pd-hotspot {',
      '  position: absolute; z-index: 50; background: transparent; border: none; padding: 0;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '}',
      /* 喂食 / 哄哄圆形手绘图标（精准裁切 2688x1512 透明画布中的 732x732 圆形主体） */
      '.rr-pd-circle-icon {',
      '  position: absolute; top: 70.65%; width: 10.6%; aspect-ratio: 1; z-index: 48;',
      '  border-radius: 50%; overflow: hidden; border: none; padding: 0; cursor: pointer;',
      '  background-color: #FAF4E8; background-repeat: no-repeat; background-size: 367.2% 206.6%;',
      '  box-shadow: 0 2px 6px rgba(34, 24, 18, 0.25);',
      '  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-pd-circle-icon:active { transform: scale(0.92); }',
      '.rr-pd-circle-icon--feed { left: 42.6%; background-position: 12.07% 43.08%; }',
      '.rr-pd-circle-icon--pet { left: 55.1%; background-position: 54.40% 43.08%; }',
      '.rr-pd-circle-pers {',
      '  position: absolute; left: 67.6%; top: 70.65%; width: 10.6%; aspect-ratio: 1; z-index: 48;',
      '  border-radius: 50%; border: 1.5px solid rgba(255, 245, 224, 0.82); padding: 0; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #FFFDF7; font-size: clamp(9.5px, 2.9cqw, 13px); font-weight: 800; letter-spacing: 0.5px;',
      '  box-shadow: 0 2px 6px rgba(34, 24, 18, 0.28);',
      '  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-pd-circle-pers:active { transform: scale(0.92); }',
      /* 数值占位区 */
      '.rr-pd-stat-num {',
      '  position: absolute; z-index: 35; pointer-events: none; font-weight: 800;',
      '  text-shadow: 0 1px 3px rgba(24, 18, 14, 0.75);',
      '}',
      '.rr-pd-stage-num {',
      '  left: 11.4%; top: 66.8%; transform: translateX(-50%);',
      '  color: #FFF8E6; font-size: clamp(14px, 4.4cqw, 20px);',
      '}',
      '.rr-pd-level-num {',
      '  left: 30.8%; top: 65.1%; color: #FFF8E6; font-size: clamp(12px, 3.6cqw, 16px);',
      '}',
      '.rr-pd-like-val {',
      '  left: 55.2%; top: 65.2%; color: rgba(255, 245, 224, 0.86); font-size: clamp(10.5px, 3.0cqw, 13.5px); font-weight: 600;',
      '}',
      '.rr-pd-affection {',
      '  left: 24.0%; top: 71.5%; color: #FFF6E4; font-size: clamp(10.5px, 3.1cqw, 14px);',
      '}',
      '.rr-pd-mood {',
      '  left: 24.0%; top: 74.65%; color: #FFF6E4; font-size: clamp(10.5px, 3.1cqw, 14px);',
      '}',
      /* 中部信息区 */
      '.rr-pd-info-box {',
      '  position: absolute; left: 9.0%; top: 79.6%; width: 82%; height: 8.6%; z-index: 35;',
      '  display: flex; flex-direction: column; justify-content: center; gap: 4px;',
      '  padding: 4px 10px; box-sizing: border-box; color: #3D3642;',
      '  font-size: clamp(10px, 2.85cqw, 12.5px); line-height: 1.45; pointer-events: none;',
      '}',
      '.rr-pd-info-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
      '.rr-pd-status-pill {',
      '  padding: 1px 8px; border-radius: 999px; font-size: clamp(9px, 2.5cqw, 11px); font-weight: 800;',
      '}',
      '.rr-pd-status-pill--in { background: rgba(74, 138, 92, 0.18); color: #2B6B40; border: 1px solid rgba(74, 138, 92, 0.45); }',
      '.rr-pd-status-pill--out { background: rgba(112, 96, 82, 0.14); color: #635347; border: 1px solid rgba(112, 96, 82, 0.3); }',
      /* 底部双黄按钮（严丝合缝贴合底图两个米黄按钮） */
      '.rr-pd-btn-yellow {',
      '  position: absolute; top: 91.5%; width: 27.6%; height: 3.7%; z-index: 55;',
      '  background: transparent; border: none; padding: 0; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #5C3A18; font-size: clamp(12px, 3.6cqw, 16px); font-weight: 800; letter-spacing: 2px;',
      '  text-shadow: 0 1px 0 rgba(255, 250, 232, 0.85);',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.12s ease;',
      '}',
      '.rr-pd-btn-yellow:active { transform: scale(0.95); }',
      '.rr-pd-btn-left { left: 16.0%; }',
      '.rr-pd-btn-right { left: 55.3%; }',
      '.rr-pd-toast {',
      '  position: fixed; left: 50%; top: 12%; transform: translateX(-50%); z-index: 9850;',
      '  padding: 7px 16px; border-radius: 999px;',
      '  background: rgba(28, 24, 24, 0.92); border: 1px solid rgba(242, 206, 142, 0.55);',
      '  color: #FFF4DC; font-size: 12.5px; font-weight: 600; pointer-events: none;',
      '  box-shadow: 0 8px 24px rgba(0,0,0,0.45); white-space: nowrap;',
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

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function getCourtyardList(save) {
    if (!save) return [];
    if (!Array.isArray(save.courtyardPets)) save.courtyardPets = [];
    return save.courtyardPets;
  }

  function isDeployed(save, uid) {
    return getCourtyardList(save).some(function (p) { return p && p.uid === uid; });
  }

  function getPetMeta(save, uid) {
    var metaMap = save && save.petMeta && typeof save.petMeta === 'object' ? save.petMeta : {};
    var m = metaMap[uid] || {};
    var lv = m.level || 1;
    var stage = (global.RongrongWorldFoodData && typeof global.RongrongWorldFoodData.getStageForLevel === 'function')
      ? global.RongrongWorldFoodData.getStageForLevel(lv)
      : (m.stage || 1);
    var likeText = m.likeText || '待解锁';
    if (Array.isArray(m.likedFoods) && m.likedFoods.length > 0 &&
        global.RongrongWorldFoodData && typeof global.RongrongWorldFoodData.formatLikedText === 'function') {
      likeText = global.RongrongWorldFoodData.formatLikedText(m.likedFoods);
    }
    return {
      stage: stage,
      level: lv,
      stars: m.stars || 1,
      affection: typeof m.affection === 'number' ? m.affection : 10,
      mood: typeof m.mood === 'number' ? m.mood : 100,
      likeText: likeText,
      sootheCount: Math.max(0, Math.floor(Number(m.sootheCount) || 0)),
      lastSoothedAt: Number(m.lastSoothedAt) || 0
    };
  }

  function toggleDeployCurrent() {
    var entry = _list[_index];
    var save = getSave();
    if (!entry || !save) return;
    var deployed = getCourtyardList(save);
    var idx = deployed.findIndex(function (p) { return p && p.uid === entry.uid; });

    if (idx >= 0) {
      deployed.splice(idx, 1);
      if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
      showToast('已将 ' + entry.pet.shortName + ' 收回爬架');
      renderContent();
      return;
    }

    if (deployed.length >= MAX_COURTYARD_PETS) {
      showToast('主页面最多可放入 ' + MAX_COURTYARD_PETS + ' 只绒绒，请先收回一只');
      return;
    }

    // 在主页面石砖广场内分配一个错开初始落点
    var spreadX = 24 + ((deployed.length * 13) % 54) + (Math.random() * 6 - 3);
    var spreadY = 56 + ((deployed.length * 9) % 24) + (Math.random() * 4 - 2);
    deployed.push({
      uid: entry.uid,
      species: entry.species,
      petId: entry.pet.id,
      x: Math.max(8, Math.min(92, Number(spreadX.toFixed(1)))),
      y: Math.max(50, Math.min(84, Number(spreadY.toFixed(1))))
    });
    if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
    showToast('已将 ' + entry.pet.shortName + ' 放入主页面庭院 (' + deployed.length + '/' + MAX_COURTYARD_PETS + ')');
    renderContent();
  }

  function renderContent() {
    if (!_stageEl || !_list.length) return;
    var entry = _list[_index];
    var save = getSave();
    var meta = getPetMeta(save, entry.uid);
    var deployedArr = getCourtyardList(save);
    var deployedNow = isDeployed(save, entry.uid);
    var dateStr = entry.firstAt ? new Date(entry.firstAt).toLocaleDateString('zh-CN') : '已收录';

    _stageEl.querySelectorAll('.rr-pd-dyn').forEach(function (n) { n.remove(); });

    // 1. 左侧竖排名字 + 初始 1 颗星 + 橙红竖签品阶
    var nameEl = document.createElement('div');
    var displayName = entry.species === 'special' ? entry.pet.fullName : entry.pet.shortName;
    nameEl.className = 'rr-pd-dyn rr-pd-name-vert' + (displayName.length >= 5 ? ' rr-pd-name-vert--long' : '');
    nameEl.textContent = displayName;

    var starsEl = document.createElement('div');
    starsEl.className = 'rr-pd-dyn rr-pd-stars';
    var starsHtml = '';
    for (var s = 0; s < Math.max(1, Math.min(5, meta.stars)); s++) {
      starsHtml += ICONS.star;
    }
    starsEl.innerHTML = starsHtml;

    var persInfo = (global.RongrongWorldPersonalityEngine && typeof global.RongrongWorldPersonalityEngine.resolvePetPersonality === 'function')
      ? global.RongrongWorldPersonalityEngine.resolvePetPersonality(save, entry.uid)
      : { shortBadge: '性格', typeName: entry.pet.rarityLabel || '隐秘', badgeBg: 'linear-gradient(135deg, #6E6A7C, #8E899E)' };

    var sealEl = document.createElement('div');
    sealEl.className = 'rr-pd-dyn rr-pd-seal';
    sealEl.textContent = persInfo.typeName;

    // 2. 木台居中立绘
    var petWrap = document.createElement('div');
    petWrap.className = 'rr-pd-dyn rr-pd-pet-wrap';
    petWrap.innerHTML = '<img class="rr-pd-pet-img" src="' + entry.pet.imageUrl + '" alt="' + entry.pet.fullName + '" />';
    petWrap.addEventListener('click', function () {
      petWrap.classList.remove('hop');
      void petWrap.offsetWidth;
      petWrap.classList.add('hop');
    });

    // 3. 占位数值（阶段、等级、喜好、好感度、心情值）
    var stageNum = document.createElement('div');
    stageNum.className = 'rr-pd-dyn rr-pd-stat-num rr-pd-stage-num';
    stageNum.textContent = String(meta.stage);

    var levelNum = document.createElement('div');
    levelNum.className = 'rr-pd-dyn rr-pd-stat-num rr-pd-level-num';
    levelNum.textContent = String(meta.level);

    var likeVal = document.createElement('div');
    likeVal.className = 'rr-pd-dyn rr-pd-stat-num rr-pd-like-val';
    likeVal.textContent = meta.likeText;

    var affEl = document.createElement('div');
    affEl.className = 'rr-pd-dyn rr-pd-stat-num rr-pd-affection';
    affEl.textContent = String(meta.affection);

    var moodEl = document.createElement('div');
    moodEl.className = 'rr-pd-dyn rr-pd-stat-num rr-pd-mood';
    moodEl.textContent = String(meta.mood);

    // 4. 中部信息摘要
    var sootheInfoHtml = meta.sootheCount > 0
      ? (' · 安抚回满 ' + meta.sootheCount + ' 次')
      : '';
    var infoBox = document.createElement('div');
    infoBox.className = 'rr-pd-dyn rr-pd-info-box';
    infoBox.innerHTML =
      '<div class="rr-pd-info-row">' +
        '<span><b>' + entry.pet.fullName + '</b> · ' + entry.speciesLabel + '</span>' +
        '<span class="rr-pd-status-pill ' + (deployedNow ? 'rr-pd-status-pill--in' : 'rr-pd-status-pill--out') + '">' +
          (deployedNow ? '庭院漫步中' : '爬架休憩中') +
        '</span>' +
      '</div>' +
      '<div class="rr-pd-info-row" style="color:#675B68;">' +
        '<span>已拥有 ×' + entry.count + ' · 初遇 ' + dateStr + sootheInfoHtml + '</span>' +
        '<span>庭院 ' + deployedArr.length + '/' + MAX_COURTYARD_PETS + '</span>' +
      '</div>';

    // 4.5 性格圆形印记按钮（展示当前性格族简称，点击打开友聚式 16 型性格调整页）
    var persBtn = document.createElement('button');
    persBtn.type = 'button';
    persBtn.className = 'rr-pd-dyn rr-pd-circle-pers';
    persBtn.style.background = persInfo.badgeBg;
    persBtn.setAttribute('aria-label', '调整性格：' + persInfo.typeName);
    persBtn.textContent = persInfo.shortBadge;
    persBtn.addEventListener('click', function () {
      if (global.RongrongWorldPersonalityEngine && typeof global.RongrongWorldPersonalityEngine.open === 'function') {
        global.RongrongWorldPersonalityEngine.open({
          entry: entry,
          getSave: getSave,
          onSave: function (res) {
            if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
            showToast(entry.pet.shortName + ' 的性格已设为「' + res.typeName + '」');
            renderContent();
          }
        });
      } else {
        showToast('性格引擎未加载');
      }
    });

    // 5. 左下「放入 / 收回」按钮 & 右下「去庭院」按钮
    var btnDeploy = document.createElement('button');
    btnDeploy.type = 'button';
    btnDeploy.className = 'rr-pd-dyn rr-pd-btn-yellow rr-pd-btn-left';
    btnDeploy.textContent = deployedNow ? '收回' : '放入';
    btnDeploy.addEventListener('click', toggleDeployCurrent);

    var btnGoHome = document.createElement('button');
    btnGoHome.type = 'button';
    btnGoHome.className = 'rr-pd-dyn rr-pd-btn-yellow rr-pd-btn-right';
    btnGoHome.textContent = '去庭院';
    btnGoHome.addEventListener('click', function () {
      close();
      if (_opts && typeof _opts.onGoCourtyard === 'function') {
        _opts.onGoCourtyard();
      }
    });

    _stageEl.appendChild(nameEl);
    _stageEl.appendChild(starsEl);
    _stageEl.appendChild(sealEl);
    _stageEl.appendChild(petWrap);
    _stageEl.appendChild(stageNum);
    _stageEl.appendChild(levelNum);
    _stageEl.appendChild(likeVal);
    _stageEl.appendChild(affEl);
    _stageEl.appendChild(moodEl);
    _stageEl.appendChild(infoBox);
    _stageEl.appendChild(persBtn);
    _stageEl.appendChild(btnDeploy);
    _stageEl.appendChild(btnGoHome);
  }

  function stepIndex(delta) {
    if (_list.length <= 1) return;
    _index = (_index + delta + _list.length) % _list.length;
    renderContent();
  }

  function open(options) {
    _opts = options || {};
    _list = Array.isArray(_opts.list) ? _opts.list : (_opts.entry ? [_opts.entry] : []);
    if (!_list.length) return;
    _index = Math.max(0, Math.min(_list.length - 1, Number(_opts.initialIndex) || 0));

    ensureStyles();
    _isOpen = true;

    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;

    var stage = document.createElement('div');
    stage.className = 'rr-pd-stage';
    stage.style.backgroundImage = 'url("' + encodeAssetPath(BG_RAW_PATH) + '")';
    applyStageGeometry(stage);
    _stageEl = stage;

    // 右上返回按钮
    var backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'rr-pd-back';
    backBtn.setAttribute('aria-label', '返回');
    backBtn.innerHTML = '<img src="' + encodeAssetPath('通用图标/返回按钮.png') + '" alt="返回" />';
    backBtn.addEventListener('click', close);

    // 左右切换箭头热区（贴合底图 < >）
    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'rr-pd-hotspot';
    prevBtn.setAttribute('aria-label', '上一只绒绒');
    prevBtn.style.left = '1.5%';
    prevBtn.style.top = '43.5%';
    prevBtn.style.width = '11%';
    prevBtn.style.height = '6.5%';
    prevBtn.addEventListener('click', function () { stepIndex(-1); });

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'rr-pd-hotspot';
    nextBtn.setAttribute('aria-label', '下一只绒绒');
    nextBtn.style.right = '1.5%';
    nextBtn.style.top = '43.5%';
    nextBtn.style.width = '11%';
    nextBtn.style.height = '6.5%';
    nextBtn.addEventListener('click', function () { stepIndex(1); });

    // 喂食 / 哄哄手绘圆形图标按钮（精准贴合底图两个圆槽）
    var feedBtn = document.createElement('button');
    feedBtn.type = 'button';
    feedBtn.className = 'rr-pd-circle-icon rr-pd-circle-icon--feed';
    feedBtn.setAttribute('aria-label', '喂食');
    feedBtn.style.backgroundImage = 'url("' + encodeAssetPath(FEED_ICON_PATH) + '")';
    feedBtn.addEventListener('click', function () { showToast('喂食功能筹备中，敬请期待'); });
    stage.appendChild(feedBtn);

    var petBtn = document.createElement('button');
    petBtn.type = 'button';
    petBtn.className = 'rr-pd-circle-icon rr-pd-circle-icon--pet';
    petBtn.setAttribute('aria-label', '哄哄');
    petBtn.style.backgroundImage = 'url("' + encodeAssetPath(PET_ICON_PATH) + '")';
    petBtn.addEventListener('click', function () { showToast('哄哄互动筹备中，敬请期待'); });
    stage.appendChild(petBtn);

    // 预留互动热区（详情）
    var placeholderZones = [
      { left: '78.5%', top: '57.0%', width: '19.0%', height: '3.2%', msg: '详录档案将在后续版本开放' }
    ];
    placeholderZones.forEach(function (z) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rr-pd-hotspot';
      b.style.left = z.left;
      b.style.top = z.top;
      b.style.width = z.width;
      b.style.height = z.height;
      b.addEventListener('click', function () { showToast(z.msg); });
      stage.appendChild(b);
    });

    stage.appendChild(backBtn);
    stage.appendChild(prevBtn);
    stage.appendChild(nextBtn);
    root.appendChild(stage);
    document.body.appendChild(root);

    renderContent();

    _resizeHandler = function () { applyStageGeometry(stage); };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (global.RongrongWorldPersonalityEngine && global.RongrongWorldPersonalityEngine.isOpen && global.RongrongWorldPersonalityEngine.isOpen()) {
        return;
      }
      if (ev.key === 'Escape') {
        close();
      } else if (ev.key === 'ArrowLeft') {
        stepIndex(-1);
      } else if (ev.key === 'ArrowRight') {
        stepIndex(1);
      }
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    if (global.RongrongWorldPersonalityEngine && global.RongrongWorldPersonalityEngine.isOpen && global.RongrongWorldPersonalityEngine.isOpen()) {
      global.RongrongWorldPersonalityEngine.close();
    }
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
    MAX_COURTYARD_PETS: MAX_COURTYARD_PETS,
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldPetDetailEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

