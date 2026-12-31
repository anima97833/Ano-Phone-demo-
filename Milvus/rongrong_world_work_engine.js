/**
 * 绒绒世界 · 美绒苑打工全流程 UI 交互引擎
 * (Milvus/rongrong_world_work_engine.js)
 * 职责：
 * 1. 美绒苑 3 枚 按钮UI.png 项目菜单（迎宾待客 / 按摩推拿 / 美毛护肤，实时状态与倒计时）
 * 2. 打工页面.png 三态合一舞台（空闲配置态 / 打工进行态 / 食物收益结算态）与左右切换
 * 3. 选密探页面.png 4 列筛选网格（仅满心情可选、性格适配在前）+ 10~240 分钟猫爪滑块
 * 4. 美绒苑打工loading.png 3 秒全屏过渡演出（自动遮蔽原图顶部状态栏残影）与食物入库提示
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-work-root';
  var STYLE_ID = 'rongrong-work-styles';
  var LOADING_DURATION_MS = 3000;
  var FOOD_CANVAS_SIZE = 2048;

  var STAGE_JOB = { width: 1200, height: 1560, aspect: 1200 / 1560 };
  var STAGE_SEL = { width: 1200, height: 1544, aspect: 1200 / 1544 };

  var _isOpen = false;
  var _opts = null;
  var _rootEl = null;
  var _view = 'menu'; // 'menu' | 'job' | 'select' | 'loading'
  var _venueId = 'meirong';
  var _activeJobIndex = 0;
  var _draftUids = [];
  var _draftDuration = 60;
  var _tickTimer = null;
  var _loadingTimer = null;
  var _resizeHandler = null;
  var _keyHandler = null;
  var _audioCtx = null;

  var CHECK_SVG =
    '<svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="#5CE05C" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 14.5l6.2 6.2L23 8.5"/>' +
    '</svg>';

  var SMILE_SVG =
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">' +
      '<circle cx="10" cy="10" r="9" fill="#52C46B" stroke="#FFFFFF" stroke-width="1.5"/>' +
      '<circle cx="7" cy="8.2" r="1.1" fill="#FFFFFF"/>' +
      '<circle cx="13" cy="8.2" r="1.1" fill="#FFFFFF"/>' +
      '<path d="M6.4 11.8c1 1.8 6.2 1.8 7.2 0" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  var CLOSE_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">' +
      '<path d="M6 6l12 12M18 6L6 18"/>' +
    '</svg>';

  function getWorkData() {
    return global.RongrongWorldWorkData || null;
  }

  function getActiveVenue() {
    var wd = getWorkData();
    if (!wd) return null;
    return typeof wd.getVenueById === 'function' ? wd.getVenueById(_venueId) : { id: 'meirong', name: '美绒苑', jobs: wd.JOBS || [], loadingImg: wd.ASSETS.loadingImg, loadingAlt: '美绒苑打工中' };
  }

  function getActiveJobs() {
    var v = getActiveVenue();
    return (v && Array.isArray(v.jobs)) ? v.jobs : [];
  }

  function getFoodData() {
    return global.RongrongWorldFoodData || null;
  }

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function notifyPersist() {
    if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
    if (_opts && typeof _opts.onRefreshBadge === 'function') _opts.onRefreshBadge();
  }

  function showToast(msg) {
    if (_opts && typeof _opts.onToast === 'function') {
      _opts.onToast(msg);
      return;
    }
    var old = document.querySelector('.rr-work-toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'rr-work-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2200);
  }

  function playChimeSfx(isReward) {
    try {
      if (!_audioCtx) {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (Ctx) _audioCtx = new Ctx();
      }
      if (!_audioCtx) return;
      if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(function () {});
      var now = _audioCtx.currentTime;
      var notes = isReward ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
      notes.forEach(function (freq, i) {
        var osc = _audioCtx.createOscillator();
        var gain = _audioCtx.createGain();
        osc.type = 'sine';
        var t = now + i * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } catch (e) { /* ignore */ }
  }

  function computeFoodCropStyle(food) {
    if (!food) return '';
    var c = food.crop || { x: 0, y: 0, w: FOOD_CANVAS_SIZE, h: FOOD_CANVAS_SIZE };
    var box = Math.max(c.w, c.h) * 1.08;
    var cx = c.x + c.w / 2;
    var cy = c.y + c.h / 2;
    var scalePct = (FOOD_CANVAS_SIZE / box) * 100;
    var denom = Math.max(1, FOOD_CANVAS_SIZE - box);
    var posX = Math.max(0, Math.min(100, ((cx - box / 2) / denom) * 100));
    var posY = Math.max(0, Math.min(100, ((cy - box / 2) / denom) * 100));
    return (
      'background-image:url(\'' + food.imageUrl + '\');' +
      'background-size:' + scalePct.toFixed(1) + '% ' + scalePct.toFixed(1) + '%;' +
      'background-position:' + posX.toFixed(2) + '% ' + posY.toFixed(2) + '%;'
    );
  }

  function computeSootheCropStyle(item) {
    if (!item) return '';
    var sw = item.srcW || 2688;
    var sh = item.srcH || 1512;
    var c = item.crop || { x: 0, y: 0, w: sw, h: sh };
    var box = Math.max(c.w, c.h) * 1.08;
    var cx = c.x + c.w / 2;
    var cy = c.y + c.h / 2;
    var sizeW = (sw / box) * 100;
    var sizeH = (sh / box) * 100;
    var denomX = Math.max(1, sw - box);
    var denomY = Math.max(1, sh - box);
    var posX = Math.max(0, Math.min(100, ((cx - box / 2) / denomX) * 100));
    var posY = Math.max(0, Math.min(100, ((cy - box / 2) / denomY) * 100));
    return (
      'background-image:url(\'' + item.imageUrl + '\');' +
      'background-size:' + sizeW.toFixed(1) + '% ' + sizeH.toFixed(1) + '%;' +
      'background-position:' + posX.toFixed(2) + '% ' + posY.toFixed(2) + '%;'
    );
  }

  function resolvePetByUid(uid) {
    if (!uid) return null;
    var sepIdx = uid.indexOf(':');
    if (sepIdx > 0) {
      var sp = uid.slice(0, sepIdx);
      var pid = uid.slice(sepIdx + 1);
      if (sp === 'special' && global.RongrongWorldSpecialData) return global.RongrongWorldSpecialData.getSpecialById(pid);
      if (sp === 'dog' && global.RongrongWorldDogData) return global.RongrongWorldDogData.getDogById(pid);
      if (sp === 'cat' && global.RongrongWorldData) return global.RongrongWorldData.getCatById(pid);
    }
    if (uid.indexOf('special_') === 0 && global.RongrongWorldSpecialData) {
      return global.RongrongWorldSpecialData.getSpecialById(uid.slice(8));
    }
    if (uid.indexOf('dog_') === 0 && global.RongrongWorldDogData) {
      return global.RongrongWorldDogData.getDogById(uid.slice(4));
    }
    if (uid.indexOf('cat_') === 0 && global.RongrongWorldData) {
      return global.RongrongWorldData.getCatById(uid.slice(4));
    }
    return null;
  }

  function applyStageGeometry(el, stageCfg) {
    if (!el || !stageCfg) return;
    var vw = Math.min(global.innerWidth || 390, 460);
    var vh = global.innerHeight || 844;
    var maxW = vw * 0.96;
    var maxH = vh * 0.90;
    var w = maxW;
    var h = w / stageCfg.aspect;
    if (h > maxH) {
      h = maxH;
      w = h * stageCfg.aspect;
    }
    el.style.width = Math.floor(w) + 'px';
    el.style.height = Math.floor(h) + 'px';
    el.style.containerType = 'inline-size';
  }

  // ==================== 样式注入（严禁使用 -overlay 类名） ====================
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + ROOT_ID + ' {',
      '  position: fixed; inset: 0; z-index: 9660;',
      '  display: flex !important; visibility: visible !important;',
      '  align-items: center; justify-content: center;',
      '  background: rgba(14, 12, 12, 0.58); backdrop-filter: blur(3px);',
      '  user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrWorkFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrWorkFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      /* 视图一：美绒苑 3 选项菜单 */
      '.rr-work-menu-wrap {',
      '  width: min(90vw, 356px); padding: 18px 16px 20px; border-radius: 18px;',
      '  background: linear-gradient(180deg, rgba(44, 34, 30, 0.92), rgba(30, 23, 22, 0.94));',
      '  border: 1.5px solid rgba(242, 214, 162, 0.55);',
      '  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.52);',
      '  display: flex; flex-direction: column; gap: 12px;',
      '  animation: rrWorkPopIn 0.24s cubic-bezier(0.22, 1.2, 0.36, 1);',
      '}',
      '@keyframes rrWorkPopIn { from { opacity: 0; transform: scale(0.92) translateY(10px); } to { opacity: 1; transform: scale(1) translateY(0); } }',
      '.rr-work-menu-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px;',
      '}',
      '.rr-work-menu-title { font-size: 17px; font-weight: 900; color: #FFF5E2; letter-spacing: 2px; }',
      '.rr-work-menu-sub { font-size: 11px; color: #E5CFA8; margin-top: 2px; }',
      '.rr-work-close-btn {',
      '  width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(245, 218, 170, 0.45);',
      '  background: rgba(255, 245, 224, 0.12); color: #FFF4DC; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-work-btn-list { display: flex; flex-direction: column; gap: 10px; }',
      '.rr-work-ui-btn {',
      '  position: relative; width: 100%; aspect-ratio: 1000 / 209;',
      '  border: none; padding: 0 10%; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '  cursor: pointer; transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '  box-sizing: border-box;',
      '}',
      '.rr-work-ui-btn:active { transform: scale(0.96); }',
      '.rr-work-ui-name {',
      '  font-size: 15px; font-weight: 900; color: #4A321F; letter-spacing: 1px;',
      '  text-shadow: 0 1px 0 rgba(255, 252, 240, 0.85);',
      '}',
      '.rr-work-ui-status {',
      '  padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; white-space: nowrap;',
      '}',
      '.rr-work-ui-status--idle { background: rgba(96, 128, 92, 0.18); color: #3A6438; border: 1px solid rgba(96, 128, 92, 0.35); }',
      '.rr-work-ui-status--working { background: rgba(217, 132, 40, 0.20); color: #9A5410; border: 1px solid rgba(217, 132, 40, 0.45); }',
      '.rr-work-ui-status--completed {',
      '  background: linear-gradient(135deg, #D95338, #E87D36); color: #FFFDF8;',
      '  box-shadow: 0 3px 8px rgba(217, 83, 56, 0.42);',
      '}',
      /* 视图二 / 视图三：透明古风卷轴舞台 */
      '.rr-work-stage {',
      '  position: relative; overflow: hidden; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  filter: drop-shadow(0 18px 34px rgba(0, 0, 0, 0.52));',
      '  animation: rrWorkPopIn 0.22s cubic-bezier(0.22, 1.15, 0.36, 1);',
      '}',
      '.rr-work-hotspot {',
      '  position: absolute; z-index: 50; background: transparent; border: none; padding: 0;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '}',
      /* 打工页面.png 文字与槽位 */
      '.rr-work-job-title {',
      '  position: absolute; left: 40.6%; top: 21.8%; max-width: 15.5%; z-index: 30;',
      '  color: #FFFDF7; font-size: clamp(12px, 3.8cqw, 17px); font-weight: 900;',
      '  text-shadow: 0 1px 4px rgba(24, 28, 42, 0.65); white-space: nowrap;',
      '}',
      '.rr-work-job-rec {',
      '  position: absolute; left: 55.6%; top: 27.1%; width: 32.5%; z-index: 30;',
      '  color: #FFF5DC; font-size: clamp(10px, 3.0cqw, 13.5px); font-weight: 800;',
      '  text-shadow: 0 1px 3px rgba(24, 28, 42, 0.6);',
      '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.rr-work-job-rem {',
      '  position: absolute; left: 69.8%; top: 32.1%; width: 7.5%; text-align: center; z-index: 30;',
      '  color: #FFE9A8; font-size: clamp(10.5px, 3.1cqw, 14px); font-weight: 900;',
      '  text-shadow: 0 1px 3px rgba(24, 28, 42, 0.65);',
      '}',
      '.rr-work-help-pop {',
      '  position: absolute; left: 16%; right: 16%; top: 37%; z-index: 70;',
      '  padding: 10px 12px; border-radius: 12px;',
      '  background: rgba(34, 30, 36, 0.94); border: 1px solid rgba(245, 218, 166, 0.6);',
      '  color: #FFF5E2; font-size: clamp(10px, 2.8cqw, 12px); line-height: 1.55;',
      '  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);',
      '}',
      /* 中部 3 个圆形槽位（严丝合缝贴合原图 3 个棕色 + 圆） */
      '.rr-work-slot {',
      '  position: absolute; top: 52.3%; width: 12.8%; aspect-ratio: 1; z-index: 40;',
      '  border-radius: 50%; border: none; padding: 0; background: transparent;',
      '  cursor: pointer; display: flex; align-items: center; justify-content: center;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-work-slot--0 { left: 26.8%; }',
      '.rr-work-slot--1 { left: 43.6%; }',
      '.rr-work-slot--2 { left: 60.4%; }',
      '.rr-work-slot-filled {',
      '  width: 100%; height: 100%; border-radius: 50%; overflow: hidden;',
      '  background: radial-gradient(circle, #FFF8E6 20%, #DEC7A2 100%);',
      '  border: 2px solid #F7DA9C; box-shadow: 0 3px 10px rgba(24, 18, 14, 0.4);',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-work-slot-filled img { width: 88%; height: 88%; object-fit: contain; display: block; }',
      '.rr-work-slot-badge {',
      '  position: absolute; right: -4px; bottom: -2px; padding: 1px 5px; border-radius: 999px;',
      '  background: #3B9A6E; color: #FFFFFF; font-size: 9px; font-weight: 800;',
      '  border: 1px solid #FFFDF7;',
      '}',
      '.rr-work-job-mid-info {',
      '  position: absolute; left: 14%; right: 14%; top: 66.8%; z-index: 35;',
      '  text-align: center; color: #FFF5E2; font-size: clamp(10.5px, 3.0cqw, 13px); font-weight: 700;',
      '  text-shadow: 0 1px 3px rgba(20, 24, 38, 0.68);',
      '  display: flex; flex-direction: column; align-items: center; gap: 6px;',
      '}',
      '.rr-work-early-btn {',
      '  pointer-events: auto; padding: 3px 11px; border-radius: 999px;',
      '  border: 1px solid rgba(255, 232, 180, 0.72); background: rgba(42, 34, 44, 0.72);',
      '  color: #FFE9A8; font-size: clamp(9.5px, 2.6cqw, 11.5px); font-weight: 800; cursor: pointer;',
      '}',
      /* 收益结算食物展示区（复用打工页面.png 中部） */
      '.rr-work-reward-panel {',
      '  position: absolute; left: 13.5%; right: 13.5%; top: 43.2%; height: 32.5%; z-index: 42;',
      '  border-radius: 14px; padding: 10px 10px 8px; box-sizing: border-box;',
      '  background: rgba(34, 40, 56, 0.76); border: 1.5px solid rgba(245, 218, 166, 0.55);',
      '  display: flex; flex-direction: column; gap: 7px; backdrop-filter: blur(2px);',
      '}',
      '.rr-work-reward-title {',
      '  text-align: center; color: #FFE8A3; font-size: clamp(11px, 3.2cqw, 14px); font-weight: 900;',
      '  letter-spacing: 1px;',
      '}',
      '.rr-work-reward-grid {',
      '  flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-wrap: wrap;',
      '  align-content: flex-start; justify-content: center; gap: 8px; scrollbar-width: none;',
      '}',
      '.rr-work-reward-grid::-webkit-scrollbar { display: none; }',
      '.rr-work-reward-chip {',
      '  width: 60px; padding: 5px 4px 4px; border-radius: 10px;',
      '  background: rgba(255, 246, 228, 0.14); border: 1px solid rgba(246, 210, 148, 0.42);',
      '  display: flex; flex-direction: column; align-items: center; gap: 2px; position: relative;',
      '}',
      '.rr-work-reward-sprite { width: 42px; height: 42px; background-repeat: no-repeat; }',
      '.rr-work-reward-qty {',
      '  position: absolute; right: 3px; top: 2px; color: #FFFFFF; font-size: 11px; font-weight: 900;',
      '  text-shadow: -1px -1px 0 #3B1F12, 1px -1px 0 #3B1F12, -1px 1px 0 #3B1F12, 1px 1px 0 #3B1F12;',
      '}',
      '.rr-work-reward-name { font-size: 10px; font-weight: 800; color: #FFF8E8; white-space: nowrap; }',
      /* 底部金色主按钮覆层（复用原图金色胶囊位置） */
      '.rr-work-main-btn {',
      '  position: absolute; left: 34.0%; top: 79.2%; width: 32.0%; height: 6.4%; z-index: 55;',
      '  border-radius: 999px; border: 1.5px solid #9D6A2E; cursor: pointer;',
      '  background: linear-gradient(180deg, #FBE2A4 0%, #EAB866 100%);',
      '  color: #5C3714; font-size: clamp(12px, 3.6cqw, 16px); font-weight: 900; letter-spacing: 1.5px;',
      '  box-shadow: 0 3px 10px rgba(34, 22, 10, 0.35);',
      '  display: flex; align-items: center; justify-content: center;',
      '  transition: transform 0.12s ease;',
      '}',
      '.rr-work-main-btn:active { transform: scale(0.95); }',
      '.rr-work-main-btn--ghost {',
      '  background: transparent; border: none; box-shadow: none; color: transparent;',
      '}',
      /* 视图三：选密探页面.png */
      '.rr-work-sel-count {',
      '  position: absolute; left: 59.3%; top: 27.1%; width: 4.5%; text-align: center; z-index: 35;',
      '  color: #FFFDF7; font-size: clamp(10.5px, 3.2cqw, 14px); font-weight: 900;',
      '  text-shadow: 0 1px 3px rgba(20, 24, 38, 0.65);',
      '}',
      '.rr-work-sel-grid {',
      '  position: absolute; left: 15.8%; top: 31.6%; width: 68.4%; height: 33.4%; z-index: 35;',
      '  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 8px 6px; padding: 4px 2px; box-sizing: border-box;',
      '  overflow-y: auto; align-content: start; scrollbar-width: none;',
      '}',
      '.rr-work-sel-grid::-webkit-scrollbar { display: none; }',
      '.rr-work-pet-card {',
      '  position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-work-pet-card.is-disabled { opacity: 0.44; filter: grayscale(0.65); cursor: not-allowed; }',
      '.rr-work-pet-avatar-wrap {',
      '  position: relative; width: 82%; aspect-ratio: 1; border-radius: 50%;',
      '  background: radial-gradient(circle, #FFF8E8 25%, #D9C4A4 100%);',
      '  border: 2px solid #D5B37C; box-sizing: border-box;',
      '  display: flex; align-items: center; justify-content: center; overflow: hidden;',
      '  transition: border-color 0.15s ease, box-shadow 0.15s ease;',
      '}',
      '.rr-work-pet-card.is-selected .rr-work-pet-avatar-wrap {',
      '  border-color: #6CE66C; box-shadow: 0 0 10px rgba(92, 224, 92, 0.72);',
      '}',
      '.rr-work-pet-avatar-wrap img { width: 88%; height: 88%; object-fit: contain; display: block; }',
      '.rr-work-pet-check {',
      '  position: absolute; inset: 0; background: rgba(24, 34, 24, 0.36);',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-work-pet-vtag {',
      '  position: absolute; left: -2px; top: 2px; z-index: 6;',
      '  writing-mode: vertical-rl; text-orientation: upright;',
      '  padding: 2px 1px; border-radius: 4px; font-size: 8.5px; font-weight: 900; line-height: 1.05;',
      '  background: rgba(255, 246, 224, 0.94); color: #5C3A16; border: 1px solid #C89B54;',
      '}',
      '.rr-work-pet-vtag--match { background: #F59E0B; color: #FFFDF7; border-color: #FFF4C8; }',
      '.rr-work-pet-mood {',
      '  position: absolute; right: 0; top: 0; z-index: 6; display: flex; align-items: center;',
      '}',
      '.rr-work-pet-mood-low {',
      '  padding: 1px 4px; border-radius: 999px; background: rgba(44, 36, 40, 0.85);',
      '  color: #FCA5A5; font-size: 8.5px; font-weight: 800;',
      '}',
      '.rr-work-pet-name {',
      '  font-size: clamp(9px, 2.5cqw, 11px); font-weight: 800; color: #FFF8E8;',
      '  text-shadow: 0 1px 2px rgba(20, 24, 38, 0.75); white-space: nowrap;',
      '  overflow: hidden; text-overflow: ellipsis; max-width: 100%;',
      '}',
      /* 选密探页：时长与预计收益 */
      '.rr-work-sel-dur-val {',
      '  position: absolute; left: 28.5%; top: 66.4%; width: 7%; text-align: center; z-index: 35;',
      '  color: #FFE9A8; font-size: clamp(10.5px, 3.1cqw, 14px); font-weight: 900;',
      '}',
      '.rr-work-sel-yield {',
      '  position: absolute; right: 16.0%; top: 66.5%; z-index: 35;',
      '  color: #FFE9A8; font-size: clamp(9.5px, 2.75cqw, 12.5px); font-weight: 800;',
      '  text-shadow: 0 1px 3px rgba(20, 24, 38, 0.7); white-space: nowrap;',
      '}',
      '.rr-work-slider-wrap {',
      '  position: absolute; left: 15.8%; top: 69.6%; width: 68.4%; height: 4.5%; z-index: 45;',
      '  display: flex; align-items: center;',
      '}',
      '.rr-work-slider {',
      '  -webkit-appearance: none; appearance: none; width: 100%; height: 8px;',
      '  background: transparent; outline: none; cursor: pointer; margin: 0;',
      '}',
      '.rr-work-slider::-webkit-slider-thumb {',
      '  -webkit-appearance: none; appearance: none; width: 24px; height: 24px; border-radius: 50%;',
      '  background: radial-gradient(circle at 50% 56%, #E8A7A7 0 28%, #FFF6EB 30% 100%);',
      '  border: 2px solid #8A5A44; box-shadow: 0 2px 6px rgba(28, 16, 10, 0.45);',
      '}',
      '.rr-work-sel-tier-tip {',
      '  position: absolute; left: 16%; right: 16%; top: 76.2%; text-align: center; z-index: 35;',
      '  color: rgba(255, 242, 214, 0.88); font-size: clamp(9px, 2.5cqw, 11px); font-weight: 700;',
      '}',
      /* 视图四：3 秒全屏美绒苑打工 Loading（半透明暗色遮罩，clip-path 裁去顶部状态栏残影） */
      '.rr-work-loading-layer {',
      '  position: fixed; inset: 0; z-index: 9780;',
      '  background: rgba(12, 10, 12, 0.72); backdrop-filter: blur(4px);',
      '  display: flex !important; visibility: visible !important;',
      '  align-items: center; justify-content: center; overflow: hidden;',
      '  animation: rrWorkFadeIn 0.22s ease-out;',
      '}',
      '.rr-work-loading-frame {',
      '  position: relative; width: min(96vw, 420px); height: 100vh; overflow: hidden;',
      '  display: flex; align-items: center; justify-content: center; background: transparent;',
      '}',
      '.rr-work-loading-img {',
      '  width: 100%; height: 100%; object-fit: contain; object-position: center 54%;',
      '  clip-path: inset(18% 0 0 0);',
      '  filter: drop-shadow(0 10px 24px rgba(0, 0, 0, 0.45));',
      '  animation: rrWorkLoadingFloat 2.2s ease-in-out infinite;',
      '}',
      '@keyframes rrWorkLoadingFloat {',
      '  0%, 100% { transform: translateY(0) scale(1); }',
      '  50% { transform: translateY(-6px) scale(1.015); }',
      '}',
      '.rr-work-toast {',
      '  position: fixed; left: 50%; top: 12%; transform: translateX(-50%); z-index: 9850;',
      '  padding: 7px 16px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(28, 24, 24, 0.92); border: 1px solid rgba(242, 206, 142, 0.55);',
      '  color: #FFF4DC; font-size: 12.5px; font-weight: 700; pointer-events: none;',
      '  box-shadow: 0 8px 24px rgba(0,0,0,0.45);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ==================== 视图渲染 ====================
  function renderCurrentView() {
    if (!_rootEl || !_isOpen) return;
    if (_view === 'menu') renderMenuView();
    else if (_view === 'job') renderJobView();
    else if (_view === 'select') renderSelectView();
    else if (_view === 'loading') renderLoadingView();
  }

  function renderMenuView() {
    var wd = getWorkData();
    var save = getSave();
    var venue = getActiveVenue();
    if (!wd || !save || !venue) return;
    var remMin = wd.getVenueRemainingMin(save, venue.id);
    var jobs = venue.jobs || [];

    _rootEl.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'rr-work-menu-wrap';
    wrap.innerHTML =
      '<div class="rr-work-menu-head">' +
        '<div>' +
          '<div class="rr-work-menu-title">' + venue.name + '</div>' +
          '<div class="rr-work-menu-sub">今日剩余可打工：' + remMin + ' 分钟</div>' +
        '</div>' +
        '<button type="button" class="rr-work-close-btn" aria-label="关闭">' + CLOSE_SVG + '</button>' +
      '</div>' +
      '<div class="rr-work-btn-list"></div>';

    wrap.querySelector('.rr-work-close-btn').addEventListener('click', function () { close(); });

    var listEl = wrap.querySelector('.rr-work-btn-list');
    jobs.forEach(function (job, idx) {
      var st = wd.getJobRuntimeStatus(save, job.id);
      var statusCls = st.status === 'completed'
        ? 'rr-work-ui-status--completed'
        : (st.status === 'working' ? 'rr-work-ui-status--working' : 'rr-work-ui-status--idle');
      var statusText = st.status === 'completed'
        ? ('已完成 · 领' + (venue.rewardType === 'soothe' ? '道具' : '食物'))
        : (st.status === 'working' ? ('打工中 ' + wd.formatCountdown(st.remainingMs)) : '空闲中');

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rr-work-ui-btn';
      btn.style.backgroundImage = 'url("' + wd.ASSETS.buttonUi + '")';
      btn.dataset.jobId = job.id;
      btn.innerHTML =
        '<span class="rr-work-ui-name">' + job.name + '</span>' +
        '<span class="rr-work-ui-status ' + statusCls + '">' + statusText + '</span>';

      btn.addEventListener('click', function () {
        _activeJobIndex = idx;
        _draftUids = [];
        _draftDuration = Math.min(60, Math.max(wd.MIN_DURATION_MINUTES, remMin));
        _view = 'job';
        renderCurrentView();
      });
      listEl.appendChild(btn);
    });

    _rootEl.appendChild(wrap);
  }

  function renderJobView() {
    var wd = getWorkData();
    var fd = getFoodData();
    var save = getSave();
    var venue = getActiveVenue();
    if (!wd || !save || !venue) return;
    var jobs = venue.jobs || [];
    var remMin = wd.getVenueRemainingMin(save, venue.id);
    var job = jobs[_activeJobIndex] || jobs[0];
    var st = wd.getJobRuntimeStatus(save, job.id);

    _rootEl.innerHTML = '';
    var stage = document.createElement('div');
    stage.className = 'rr-work-stage';
    stage.style.backgroundImage = 'url("' + wd.ASSETS.workPageBg + '")';
    applyStageGeometry(stage, STAGE_JOB);

    // 1. 顶部工作名称 / 推荐性格 / 今日剩余时间
    var titleEl = document.createElement('div');
    titleEl.className = 'rr-work-job-title';
    titleEl.textContent = job.name;

    var recEl = document.createElement('div');
    recEl.className = 'rr-work-job-rec';
    recEl.textContent = job.recommendLabel;

    var remEl = document.createElement('div');
    remEl.className = 'rr-work-job-rem';
    remEl.textContent = String(remMin);

    stage.appendChild(titleEl);
    stage.appendChild(recEl);
    stage.appendChild(remEl);

    // 关闭 X 热区 + 左右切换热区 + ? 规则热区
    var closeHot = document.createElement('button');
    closeHot.type = 'button';
    closeHot.className = 'rr-work-hotspot';
    closeHot.style.cssText = 'left:86.2%;top:6.2%;width:9.5%;height:6.5%;';
    closeHot.setAttribute('aria-label', '返回项目菜单');
    closeHot.addEventListener('click', function () {
      _view = 'menu';
      renderCurrentView();
    });

    var prevHot = document.createElement('button');
    prevHot.type = 'button';
    prevHot.className = 'rr-work-hotspot';
    prevHot.style.cssText = 'left:1.0%;top:50.5%;width:8.5%;height:9.5%;';
    prevHot.setAttribute('aria-label', '上一个项目');
    prevHot.addEventListener('click', function () {
      _activeJobIndex = (_activeJobIndex - 1 + jobs.length) % jobs.length;
      _draftUids = [];
      renderCurrentView();
    });

    var nextHot = document.createElement('button');
    nextHot.type = 'button';
    nextHot.className = 'rr-work-hotspot';
    nextHot.style.cssText = 'left:90.5%;top:50.5%;width:8.5%;height:9.5%;';
    nextHot.setAttribute('aria-label', '下一个项目');
    nextHot.addEventListener('click', function () {
      _activeJobIndex = (_activeJobIndex + 1) % jobs.length;
      _draftUids = [];
      renderCurrentView();
    });

    var helpHot = document.createElement('button');
    helpHot.type = 'button';
    helpHot.className = 'rr-work-hotspot';
    helpHot.style.cssText = 'left:55.5%;top:21.5%;width:6.2%;height:4.4%;';
    helpHot.setAttribute('aria-label', '规则说明');
    helpHot.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var ex = stage.querySelector('.rr-work-help-pop');
      if (ex) { ex.remove(); return; }
      var pop = document.createElement('div');
      pop.className = 'rr-work-help-pop';
      var isSootheV = venue.rewardType === 'soothe';
      pop.innerHTML =
        '<b>' + job.name + '</b> · ' + job.shortDesc + '<br/>' +
        '适配性格：' + job.recommendDetail + '<br/>' +
        (isSootheV
          ? '心情 ≥ 60 即可打工，产出「手 / 手绢」；带适配标签收益更高，时长越长「手绢」概率越高。'
          : '仅心情满值绒绒可打工，产出食物；带适配标签收益更高，时长越长食物越珍贵。');
      pop.addEventListener('click', function () { pop.remove(); });
      stage.appendChild(pop);
    });

    stage.appendChild(closeHot);
    stage.appendChild(prevHot);
    stage.appendChild(nextHot);
    stage.appendChild(helpHot);

    // 2. 按状态渲染中部与底部按钮
    if (st.status === 'completed' && st.record) {
      // === 收益结算态（复用打工页面.png，按场馆展示收获的安抚道具或食物） ===
      var rewards = st.record.rewards || [];
      var isSootheRes = st.record.rewardType === 'soothe' || (rewards[0] && rewards[0].itemType === 'soothe');
      var rwPanel = document.createElement('div');
      rwPanel.className = 'rr-work-reward-panel';
      rwPanel.innerHTML =
        '<div class="rr-work-reward-title">' + (isSootheRes ? '本次打工收获安抚道具' : '本次打工收获食物') + '</div>' +
        '<div class="rr-work-reward-grid"></div>';

      var gridEl = rwPanel.querySelector('.rr-work-reward-grid');
      rewards.forEach(function (r) {
        var chip = document.createElement('div');
        chip.className = 'rr-work-reward-chip';
        var spriteStyle = '';
        var displayName = r.name || '';
        if (isSootheRes) {
          var sItem = wd.getSootheItemById(r.itemId || r.foodId);
          spriteStyle = computeSootheCropStyle(sItem);
          displayName = displayName || (sItem && sItem.name) || '安抚道具';
        } else {
          var food = fd ? fd.getFoodById(r.foodId) : null;
          spriteStyle = computeFoodCropStyle(food);
          displayName = displayName || (food && food.name) || '食物';
        }
        chip.innerHTML =
          '<div class="rr-work-reward-sprite" style="' + spriteStyle + '"></div>' +
          '<div class="rr-work-reward-qty">×' + r.qty + '</div>' +
          '<div class="rr-work-reward-name">' + displayName + '</div>';
        gridEl.appendChild(chip);
      });
      stage.appendChild(rwPanel);

      var claimBtn = document.createElement('button');
      claimBtn.type = 'button';
      claimBtn.className = 'rr-work-main-btn';
      claimBtn.textContent = isSootheRes ? '领取道具' : '领取食物';
      claimBtn.addEventListener('click', function () {
        var res = wd.claimJobRewards(save, job.id);
        if (res.ok) {
          notifyPersist();
          playChimeSfx(true);
          var names = res.rewards.map(function (x) { return x.name + '×' + x.qty; }).join('、');
          showToast((res.rewardType === 'soothe' ? '收获安抚道具：' : '收获食物：') + names);
          _view = 'menu';
          renderCurrentView();
        }
      });
      stage.appendChild(claimBtn);
    } else if (st.status === 'working' && st.record) {
      // === 打工进行态 ===
      var workingUids = st.record.petUids || [];
      for (var i = 0; i < 3; i++) {
        var slot = document.createElement('div');
        slot.className = 'rr-work-slot rr-work-slot--' + i;
        if (workingUids[i]) {
          var petObj = resolvePetByUid(workingUids[i]);
          if (petObj) {
            slot.innerHTML = '<div class="rr-work-slot-filled"><img src="' + petObj.imageUrl + '" alt="" /></div>';
          }
        }
        stage.appendChild(slot);
      }

      var midInfo = document.createElement('div');
      midInfo.className = 'rr-work-job-mid-info';
      midInfo.innerHTML =
        '<div class="rr-work-cd-text">正在打工中 · 剩余 ' + wd.formatCountdown(st.remainingMs) + '</div>' +
        '<button type="button" class="rr-work-early-btn">中途离场</button>';
      var confirmCancel = false;
      var earlyBtn = midInfo.querySelector('.rr-work-early-btn');
      earlyBtn.addEventListener('click', function () {
        if (!confirmCancel) {
          confirmCancel = true;
          earlyBtn.textContent = '再点一次确认离场（无食物收益）';
          earlyBtn.style.borderColor = '#FCA5A5';
          earlyBtn.style.color = '#FECACA';
          return;
        }
        wd.cancelJobEarly(save, job.id);
        notifyPersist();
        showToast('已中途离场，本次未获得食物收益');
        _view = 'menu';
        renderCurrentView();
      });
      stage.appendChild(midInfo);

      var busyBtn = document.createElement('button');
      busyBtn.type = 'button';
      busyBtn.className = 'rr-work-main-btn';
      busyBtn.textContent = wd.formatCountdown(st.remainingMs);
      busyBtn.style.opacity = '0.88';
      stage.appendChild(busyBtn);
    } else {
      // === 空闲配置态 ===
      var candidates = wd.buildCandidateList(save, job.id);
      var candMap = {};
      candidates.forEach(function (c) { candMap[c.uid] = c; });
      // 过滤掉已失效的草稿 uid
      _draftUids = _draftUids.filter(function (u) { return candMap[u] && candMap[u].eligible; });

      for (var s = 0; s < 3; s++) {
        var slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = 'rr-work-slot rr-work-slot--' + s;
        slotBtn.setAttribute('aria-label', '选择打工密探');
        var uid = _draftUids[s];
        if (uid && candMap[uid]) {
          var cObj = candMap[uid];
          slotBtn.innerHTML =
            '<div class="rr-work-slot-filled"><img src="' + cObj.pet.imageUrl + '" alt="' + cObj.name + '" /></div>' +
            (cObj.matched ? '<span class="rr-work-slot-badge">适配</span>' : '');
        }
        slotBtn.addEventListener('click', function () {
          _view = 'select';
          renderCurrentView();
        });
        stage.appendChild(slotBtn);
      }

      var midTip = document.createElement('div');
      midTip.className = 'rr-work-job-mid-info';
      if (_draftUids.length > 0) {
        var pickedArr = _draftUids.map(function (u) { return candMap[u]; }).filter(Boolean);
        var prev = wd.previewFoodYield(job.id, pickedArr, _draftDuration);
        midTip.textContent = '已选 ' + pickedArr.length + ' 只 · ' + _draftDuration + ' 分钟 · ' + prev.summaryText;
      } else {
        midTip.textContent = '点击中间 + 号选择打工绒绒';
      }
      stage.appendChild(midTip);

      // 底部原图「开始打工」透明热区
      var startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'rr-work-main-btn rr-work-main-btn--ghost';
      startBtn.setAttribute('aria-label', '开始打工');
      startBtn.addEventListener('click', function () {
        if (_draftUids.length === 0) {
          _view = 'select';
          renderCurrentView();
          return;
        }
        triggerStartJob(job.id);
      });
      stage.appendChild(startBtn);
    }

    _rootEl.appendChild(stage);
  }

  function renderSelectView() {
    var wd = getWorkData();
    var save = getSave();
    var venue = getActiveVenue();
    if (!wd || !save || !venue) return;
    var jobs = venue.jobs || [];
    var remMin = wd.getVenueRemainingMin(save, venue.id);
    var job = jobs[_activeJobIndex] || jobs[0];
    var candidates = wd.buildCandidateList(save, job.id);
    var candMap = {};
    candidates.forEach(function (c) { candMap[c.uid] = c; });

    _draftUids = _draftUids.filter(function (u) { return candMap[u] && candMap[u].eligible; });
    var maxDur = Math.max(wd.MIN_DURATION_MINUTES, Math.min(wd.DAILY_LIMIT_MINUTES, remMin));
    _draftDuration = Math.max(wd.MIN_DURATION_MINUTES, Math.min(maxDur, _draftDuration));

    _rootEl.innerHTML = '';
    var stage = document.createElement('div');
    stage.className = 'rr-work-stage';
    stage.style.backgroundImage = 'url("' + wd.ASSETS.selectPetBg + '")';
    applyStageGeometry(stage, STAGE_SEL);

    // 关闭 X 与圆箭头 v 返回打工页
    var closeHot = document.createElement('button');
    closeHot.type = 'button';
    closeHot.className = 'rr-work-hotspot';
    closeHot.style.cssText = 'left:86.2%;top:6.2%;width:9.5%;height:6.5%;';
    closeHot.addEventListener('click', function () { _view = 'job'; renderCurrentView(); });

    var downBackHot = document.createElement('button');
    downBackHot.type = 'button';
    downBackHot.className = 'rr-work-hotspot';
    downBackHot.style.cssText = 'left:79.2%;top:20.4%;width:6.8%;height:4.8%;';
    downBackHot.addEventListener('click', function () { _view = 'job'; renderCurrentView(); });

    stage.appendChild(closeHot);
    stage.appendChild(downBackHot);

    // 顶部已选计数 (X/3)
    var countEl = document.createElement('div');
    countEl.className = 'rr-work-sel-count';
    countEl.textContent = String(_draftUids.length);
    stage.appendChild(countEl);

    // 4 列宠物选择网格（适配在前，仅满心情可选）
    var gridEl = document.createElement('div');
    gridEl.className = 'rr-work-sel-grid';

    if (candidates.length === 0) {
      gridEl.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:28px 0;color:#FFF4DC;font-size:12px;">暂无已收录绒绒，请先前往招募</div>';
    } else {
      candidates.forEach(function (c) {
        var isSel = _draftUids.indexOf(c.uid) >= 0;
        var card = document.createElement('div');
        card.className = 'rr-work-pet-card' + (isSel ? ' is-selected' : '') + (!c.eligible ? ' is-disabled' : '');

        var tagText = c.matched ? '适配' : (c.tagText || '普通');
        var minReqMood = typeof c.minMood === 'number' ? c.minMood : 100;
        var moodHtml = c.busyJobId
          ? '<span class="rr-work-pet-mood-low">打工中</span>'
          : (c.mood >= minReqMood
            ? SMILE_SVG
            : ('<span class="rr-work-pet-mood-low">心' + c.mood + '</span>'));

        card.innerHTML =
          '<span class="rr-work-pet-vtag' + (c.matched ? ' rr-work-pet-vtag--match' : '') + '">' + tagText + '</span>' +
          '<span class="rr-work-pet-mood">' + moodHtml + '</span>' +
          '<div class="rr-work-pet-avatar-wrap">' +
            '<img decoding="async" src="' + c.pet.imageUrl + '" alt="' + c.name + '" />' +
            (isSel ? '<div class="rr-work-pet-check">' + CHECK_SVG + '</div>' : '') +
          '</div>' +
          '<div class="rr-work-pet-name">' + c.name + '</div>';

        card.addEventListener('click', function () {
          if (c.busyJobId) {
            showToast(c.name + ' 正在' + (c.busyVenueName || '其他岗位') + '打工中');
            return;
          }
          if (c.mood < minReqMood) {
            showToast(c.name + ' 心情不足（' + c.mood + '/' + minReqMood + '），请先在庭院哄哄');
            return;
          }
          var idx = _draftUids.indexOf(c.uid);
          if (idx >= 0) {
            _draftUids.splice(idx, 1);
          } else {
            if (_draftUids.length >= wd.MAX_DISPATCH_PETS) {
              showToast('最多可同时派遣 3 只绒绒');
              return;
            }
            _draftUids.push(c.uid);
          }
          renderSelectView();
        });
        gridEl.appendChild(card);
      });
    }
    stage.appendChild(gridEl);

    // 时长与预计收益
    var pickedCands = _draftUids.map(function (u) { return candMap[u]; }).filter(Boolean);
    var preview = wd.previewFoodYield(job.id, pickedCands, _draftDuration);

    var durValEl = document.createElement('div');
    durValEl.className = 'rr-work-sel-dur-val';
    durValEl.textContent = String(_draftDuration);

    var yieldEl = document.createElement('div');
    yieldEl.className = 'rr-work-sel-yield';
    yieldEl.textContent = '预计：' + preview.summaryText;

    var isSootheTip = venue.rewardType === 'soothe';
    var tierTipEl = document.createElement('div');
    tierTipEl.className = 'rr-work-sel-tier-tip';
    tierTipEl.textContent = (isSootheTip ? '时长越长「手绢」概率越高（' : '时长越长食物越珍贵（') + preview.tierHint + '）';

    var sliderWrap = document.createElement('div');
    sliderWrap.className = 'rr-work-slider-wrap';
    var slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'rr-work-slider';
    slider.min = String(wd.MIN_DURATION_MINUTES);
    slider.max = String(maxDur);
    slider.step = String(wd.STEP_MINUTES);
    slider.value = String(_draftDuration);
    if (remMin < wd.MIN_DURATION_MINUTES) slider.disabled = true;

    slider.addEventListener('input', function () {
      _draftDuration = Math.max(wd.MIN_DURATION_MINUTES, Math.min(maxDur, Number(slider.value) || 10));
      durValEl.textContent = String(_draftDuration);
      var pNow = wd.previewFoodYield(job.id, pickedCands, _draftDuration);
      yieldEl.textContent = '预计：' + pNow.summaryText;
      tierTipEl.textContent = (isSootheTip ? '时长越长「手绢」概率越高（' : '时长越长食物越珍贵（') + pNow.tierHint + '）';
    });
    sliderWrap.appendChild(slider);

    stage.appendChild(durValEl);
    stage.appendChild(yieldEl);
    stage.appendChild(sliderWrap);
    stage.appendChild(tierTipEl);

    // 底部「开始打工」透明热区（精准覆盖原图金色按钮）
    var startHot = document.createElement('button');
    startHot.type = 'button';
    startHot.className = 'rr-work-main-btn rr-work-main-btn--ghost';
    startHot.style.top = '80.0%';
    startHot.setAttribute('aria-label', '开始打工');
    startHot.addEventListener('click', function () {
      triggerStartJob(job.id);
    });
    stage.appendChild(startHot);

    _rootEl.appendChild(stage);
  }

  function triggerStartJob(jobId) {
    var wd = getWorkData();
    var save = getSave();
    if (!wd || !save) return;
    var res = wd.startJob(save, jobId, _draftUids, _draftDuration);
    if (!res.ok) {
      showToast(res.reason || '无法开始打工');
      return;
    }
    notifyPersist();
    playChimeSfx(false);
    _draftUids = [];
    _view = 'loading';
    renderCurrentView();
  }

  function renderLoadingView() {
    var venue = getActiveVenue();
    if (!venue || !_rootEl) return;
    if (_loadingTimer) clearTimeout(_loadingTimer);

    _rootEl.innerHTML =
      '<div class="rr-work-loading-layer">' +
        '<div class="rr-work-loading-frame">' +
          '<img class="rr-work-loading-img" src="' + venue.loadingImg + '" alt="' + venue.loadingAlt + '" />' +
        '</div>' +
      '</div>';

    _loadingTimer = setTimeout(function () {
      _loadingTimer = null;
      if (!_isOpen) return;
      _view = 'menu';
      renderCurrentView();
      showToast('已开始' + venue.name + '打工，完成后可领取' + (venue.rewardLabel || '收益'));
    }, LOADING_DURATION_MS);
  }

  // ==================== 实时 1s 倒计时刷新 ====================
  function startTickLoop() {
    if (_tickTimer) clearInterval(_tickTimer);
    _tickTimer = setInterval(function () {
      if (!_isOpen || !_rootEl) return;
      var wd = getWorkData();
      var save = getSave();
      var jobs = getActiveJobs();
      if (!wd || !save || !jobs.length) return;

      if (_view === 'menu') {
        var needsFullRender = false;
        jobs.forEach(function (job) {
          var btn = _rootEl.querySelector('.rr-work-ui-btn[data-job-id="' + job.id + '"]');
          if (!btn) return;
          var st = wd.getJobRuntimeStatus(save, job.id);
          var badge = btn.querySelector('.rr-work-ui-status');
          if (!badge) return;
          if (st.status === 'working') {
            badge.textContent = '打工中 ' + wd.formatCountdown(st.remainingMs);
          } else if (st.status === 'completed' && !badge.classList.contains('rr-work-ui-status--completed')) {
            needsFullRender = true;
          }
        });
        if (needsFullRender) {
          notifyPersist();
          renderMenuView();
        }
      } else if (_view === 'job') {
        var job = jobs[_activeJobIndex];
        if (!job) return;
        var stJob = wd.getJobRuntimeStatus(save, job.id);
        var cdEl = _rootEl.querySelector('.rr-work-cd-text');
        if (cdEl) {
          if (stJob.status === 'working') {
            cdEl.textContent = '正在打工中 · 剩余 ' + wd.formatCountdown(stJob.remainingMs);
            var mainB = _rootEl.querySelector('.rr-work-main-btn');
            if (mainB) mainB.textContent = wd.formatCountdown(stJob.remainingMs);
          } else if (stJob.status === 'completed') {
            notifyPersist();
            renderJobView();
          }
        }
      }
    }, 1000);
  }

  // ==================== 生命周期：打开 / 关闭 ====================
  function open(options) {
    if (!getWorkData()) return;
    if (_isOpen) close(true);

    ensureStyles();
    _opts = options || {};
    _venueId = (_opts.venueId && typeof _opts.venueId === 'string') ? _opts.venueId : 'meirong';
    _isOpen = true;
    _view = 'menu';
    _activeJobIndex = 0;
    _draftUids = [];

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.addEventListener('click', function (ev) {
      if (ev.target === root && _view !== 'loading') {
        if (_view === 'menu') close();
        else if (_view === 'job') { _view = 'menu'; renderCurrentView(); }
        else if (_view === 'select') { _view = 'job'; renderCurrentView(); }
      }
    });

    document.body.appendChild(root);
    _rootEl = root;

    _resizeHandler = function () {
      var stEl = _rootEl && _rootEl.querySelector('.rr-work-stage');
      if (stEl) {
        applyStageGeometry(stEl, _view === 'select' ? STAGE_SEL : STAGE_JOB);
      }
    };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape' && _view !== 'loading') {
        if (_view === 'select') { _view = 'job'; renderCurrentView(); }
        else if (_view === 'job') { _view = 'menu'; renderCurrentView(); }
        else close();
      }
    };
    global.addEventListener('keydown', _keyHandler);

    renderCurrentView();
    startTickLoop();
  }

  function close(silent) {
    if (!_isOpen) return;
    _isOpen = false;
    if (_tickTimer) { clearInterval(_tickTimer); _tickTimer = null; }
    if (_loadingTimer) { clearTimeout(_loadingTimer); _loadingTimer = null; }
    if (_resizeHandler) { global.removeEventListener('resize', _resizeHandler); _resizeHandler = null; }
    if (_keyHandler) { global.removeEventListener('keydown', _keyHandler); _keyHandler = null; }
    if (_rootEl && _rootEl.parentNode) _rootEl.remove();
    _rootEl = null;

    var cb = _opts && _opts.onClose;
    _opts = null;
    if (!silent && typeof cb === 'function') cb();
  }

  var API = {
    version: '1.0.0',
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldWorkEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

