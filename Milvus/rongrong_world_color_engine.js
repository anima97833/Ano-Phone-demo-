/**
 * 绒绒世界 · 冒险「调色补绒」副游交互引擎
 * (Milvus/rongrong_world_color_engine.js)
 * 职责：
 * 1. 基于 游戏页面.png (751x1600) 构建等比调色修复舞台
 * 2. 宠物头顶极简无底盘关数标（第一关、第N关）+ 宠物完整立绘与缺失色块实时对比
 * 3. 可鼠标拖拽/手指横滑的 8 枚青瓷 颜料碟.png + 飞滴抛物线动画 + 瓷羽 调色盘.png 实时混色池
 * 4. 底部 按钮UI.png 撤回/提交判定、CIELAB 还原度反馈与方向微提示、WebAudio 水滴/过关音效
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-color-root';
  var STYLE_ID = 'rongrong-color-styles';
  var STAGE = { width: 751, height: 1600, aspect: 751 / 1600 };

  var _isOpen = false;
  var _opts = null;
  var _rootEl = null;
  var _stageEl = null;
  var _levelCfg = null;
  var _drops = []; // array of pigment IDs
  var _clearedCurrent = false;
  var _resizeHandler = null;
  var _keyHandler = null;
  var _audioCtx = null;

  var BACK_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15 5l-7 7 7 7"/>' +
    '</svg>';

  var REROLL_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 12a9 9 0 0 0-15.5-6.3L3 8"/>' +
      '<path d="M3 3v5h5"/>' +
      '<path d="M3 12a9 9 0 0 0 15.5 6.3L21 16"/>' +
      '<path d="M21 21v-5h-5"/>' +
    '</svg>';

  // 有机毛绒补丁形态 SVG（无色时带浅宣纸斜纹，上色后丝滑融入宠物原毛色）
  var PATCH_SVG =
    '<svg class="rr-clr-patch-svg" viewBox="0 0 100 88" width="100%" height="100%" aria-hidden="true">' +
      '<defs>' +
        '<pattern id="rr-clr-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">' +
          '<line x1="0" y1="0" x2="0" y2="8" stroke="rgba(128,112,96,0.22)" stroke-width="2"/>' +
        '</pattern>' +
      '</defs>' +
      '<path class="rr-clr-patch-base" d="M26 14 C40 4, 68 6, 82 20 C94 32, 95 56, 82 70 C68 84, 34 84, 18 70 C5 58, 4 32, 16 20 C19 17, 22 15, 26 14 Z" fill="#EFECE5"/>' +
      '<path class="rr-clr-patch-hatch" d="M26 14 C40 4, 68 6, 82 20 C94 32, 95 56, 82 70 C68 84, 34 84, 18 70 C5 58, 4 32, 16 20 C19 17, 22 15, 26 14 Z" fill="url(#rr-clr-hatch)"/>' +
      '<path class="rr-clr-patch-fill" d="M26 14 C40 4, 68 6, 82 20 C94 32, 95 56, 82 70 C68 84, 34 84, 18 70 C5 58, 4 32, 16 20 C19 17, 22 15, 26 14 Z" fill="transparent"/>' +
      '<path class="rr-clr-patch-outline" d="M26 14 C40 4, 68 6, 82 20 C94 32, 95 56, 82 70 C68 84, 34 84, 18 70 C5 58, 4 32, 16 20 C19 17, 22 15, 26 14 Z" fill="none" stroke="rgba(104,84,64,0.68)" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round"/>' +
    '</svg>';

  function getColorData() {
    return global.RongrongWorldColorData || null;
  }

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function notifyPersist() {
    if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
  }

  function showToast(msg) {
    if (_opts && typeof _opts.onToast === 'function') {
      _opts.onToast(msg);
      return;
    }
    var old = document.querySelector('.rr-clr-toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'rr-clr-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2100);
  }

  // ==================== WebAudio 水滴与过关音效 ====================
  function ensureAudioCtx() {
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

  function playDropSfx(isUndo) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      if (isUndo) {
        osc.frequency.setValueAtTime(480, now);
        osc.frequency.exponentialRampToValueAtTime(280, now + 0.08);
      } else {
        osc.frequency.setValueAtTime(360, now);
        osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.10, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch (e) { /* ignore */ }
  }

  function playResultSfx(passed) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var notes = passed ? [523.25, 659.25, 783.99, 1046.5] : [330, 277.18];
      notes.forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        var t = now + i * 0.075;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(passed ? 0.11 : 0.08, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    } catch (e) { /* ignore */ }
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

  // ==================== 样式注入（严禁使用 -overlay 类名） ====================
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + ROOT_ID + ' {',
      '  position: fixed; inset: 0; z-index: 9690;',
      '  display: flex !important; visibility: visible !important;',
      '  align-items: center; justify-content: center;',
      '  background: #1C1A16; overflow: hidden;',
      '  user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrClrFadeIn 0.22s ease-out;',
      '}',
      '@keyframes rrClrFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-clr-stage {',
      '  position: relative; overflow: hidden; background-color: #EFEAD8;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.55);',
      '}',
      '.rr-clr-back-btn {',
      '  position: absolute; left: 3.6%; top: max(2.2%, env(safe-area-inset-top)); z-index: 50;',
      '  width: 34px; height: 34px; padding: 0; border: none; background: transparent;',
      '  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.32));',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '}',
      '.rr-clr-back-btn:active { transform: scale(0.91); }',
      '.rr-clr-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      '.rr-clr-reroll-btn {',
      '  position: absolute; right: 3.6%; top: max(2.2%, env(safe-area-inset-top)); z-index: 50;',
      '  height: 32px; padding: 0 11px 0 9px; border-radius: 999px;',
      '  border: 1.2px solid rgba(112, 82, 54, 0.45);',
      '  background: rgba(255, 250, 238, 0.78); color: #4A321E;',
      '  display: inline-flex; align-items: center; gap: 4px; cursor: pointer;',
      '  font-size: 11.5px; font-weight: 800; backdrop-filter: blur(4px);',
      '  box-shadow: 0 3px 10px rgba(48, 32, 16, 0.16);',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-clr-reroll-btn:active { transform: scale(0.94); }',
      /* 宠物右侧「原毛色」参考样式图 */
      '.rr-clr-ref-swatch {',
      '  position: absolute; right: 4.5%; top: 34.5%; z-index: 36; pointer-events: none;',
      '  display: flex; flex-direction: column; align-items: center; gap: 4px;',
      '}',
      '.rr-clr-ref-blob {',
      '  width: clamp(38px, 11.5cqw, 52px); aspect-ratio: 1.08;',
      '  border-radius: 48% 52% 46% 54% / 54% 46% 52% 48%;',
      '  border: 2px solid rgba(255, 252, 244, 0.95);',
      '  box-shadow: 0 4px 12px rgba(46, 32, 18, 0.28), inset 2px 2px 6px rgba(255, 255, 255, 0.35), inset -2px -3px 6px rgba(0, 0, 0, 0.14);',
      '  transition: background-color 0.22s ease;',
      '}',
      '.rr-clr-ref-label {',
      '  font-size: clamp(9.5px, 2.7cqw, 11.5px); font-weight: 800; color: #4A321E;',
      '  text-shadow: 0 1px 0 rgba(255, 252, 244, 0.95), 0 0 6px rgba(255, 250, 236, 0.92);',
      '  letter-spacing: 0.8px;',
      '}',
      /* 宠物头顶极简无底盘关数标 */
      '.rr-clr-level-title {',
      '  position: absolute; left: 50%; top: 24.4%; transform: translateX(-50%); z-index: 35;',
      '  pointer-events: none; white-space: nowrap;',
      '  color: #4A301B; font-size: clamp(16px, 5.2cqw, 24px); font-weight: 900;',
      '  letter-spacing: 3px;',
      '  text-shadow: 0 1px 0 rgba(255, 252, 242, 0.96), 0 -1px 0 rgba(255, 252, 242, 0.85), 0 0 10px rgba(255, 248, 228, 0.92);',
      '}',
      /* 宠物立绘与缺失色块实时对比区 */
      '.rr-clr-pet-area {',
      '  position: absolute; left: 50%; top: 30.2%; width: 58%; height: 25.4%;',
      '  transform: translateX(-50%); z-index: 30;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-clr-pet-box {',
      '  position: relative; height: 100%; aspect-ratio: 1;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-clr-pet-box.is-hop { animation: rrClrPetHop 0.56s cubic-bezier(0.22, 1.4, 0.36, 1); }',
      '@keyframes rrClrPetHop {',
      '  0% { transform: translateY(0) scale(1); }',
      '  40% { transform: translateY(-16px) scale(0.96, 1.07); }',
      '  72% { transform: translateY(0) scale(1.05, 0.95); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      '.rr-clr-pet-img {',
      '  width: 100%; height: 100%; object-fit: contain; display: block;',
      '  filter: drop-shadow(0 8px 12px rgba(62, 46, 30, 0.24));',
      '  pointer-events: none;',
      '}',
      '.rr-clr-patch-wrap {',
      '  position: absolute; width: 22%; aspect-ratio: 1.14; z-index: 6;',
      '  transform: translate(-50%, -50%); pointer-events: none;',
      '  transition: opacity 0.35s ease;',
      '}',
      '.rr-clr-patch-wrap.is-painted .rr-clr-patch-base,',
      '.rr-clr-patch-wrap.is-painted .rr-clr-patch-hatch { opacity: 0; }',
      '.rr-clr-patch-wrap.is-painted .rr-clr-patch-fill {',
      '  filter: blur(0.6px); transition: fill 0.22s ease;',
      '}',
      '.rr-clr-patch-wrap.is-painted .rr-clr-patch-outline {',
      '  stroke: rgba(112, 92, 74, 0.34); stroke-width: 1.6;',
      '}',
      '.rr-clr-patch-wrap.is-restored .rr-clr-patch-outline { opacity: 0; transition: opacity 0.32s ease; }',
      /* 横向可滑动 8 枚青瓷颜料碟 */
      '.rr-clr-dishes-strip {',
      '  position: absolute; left: 0; right: 0; top: 58.0%; height: 11.4%; z-index: 40;',
      '  display: flex; align-items: center; gap: 8px; padding: 0 14px;',
      '  overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch;',
      '  scrollbar-width: none; cursor: grab; box-sizing: border-box;',
      '}',
      '.rr-clr-dishes-strip::-webkit-scrollbar { display: none; }',
      '.rr-clr-dishes-strip.is-panning { cursor: grabbing; }',
      '.rr-clr-dish-btn {',
      '  position: relative; flex: 0 0 21.5%; aspect-ratio: 333 / 285;',
      '  border: none; padding: 0; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center;',
      '  transition: transform 0.14s cubic-bezier(0.22, 1.3, 0.36, 1);',
      '}',
      '.rr-clr-dish-btn:active { transform: scale(0.91); }',
      '.rr-clr-dish-blob {',
      '  width: 44%; aspect-ratio: 1.15; border-radius: 52% 48% 50% 50% / 58% 54% 46% 42%;',
      '  margin-top: 2%; box-shadow: inset 0 -3px 5px rgba(0, 0, 0, 0.22), inset 2px 2px 4px rgba(255, 255, 255, 0.45), 0 1px 4px rgba(0, 0, 0, 0.22);',
      '  border: 1px solid rgba(255, 255, 255, 0.48); pointer-events: none;',
      '}',
      '.rr-clr-dish-name {',
      '  position: absolute; bottom: -2px; left: 50%; transform: translateX(-50%);',
      '  font-size: clamp(9.5px, 2.7cqw, 12px); font-weight: 800; color: #4A3424;',
      '  white-space: nowrap; pointer-events: none;',
      '  text-shadow: 0 1px 0 rgba(255, 252, 244, 0.95), 0 0 4px rgba(255, 252, 244, 0.9);',
      '}',
      /* 瓷羽调色盘区域 */
      '.rr-clr-palette-wrap {',
      '  position: absolute; left: 50%; top: 70.6%; width: 91%; aspect-ratio: 1366 / 481;',
      '  transform: translateX(-50%); z-index: 35;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-clr-puddle {',
      '  position: relative; width: 54%; height: 48%; margin-right: 6%; margin-bottom: 2%;',
      '  border-radius: 48% 52% 46% 54% / 56% 44% 56% 44%;',
      '  background: rgba(255, 255, 255, 0.16);',
      '  box-shadow: inset 0 2px 8px rgba(255, 255, 255, 0.42), inset 0 -4px 10px rgba(0, 0, 0, 0.16);',
      '  transition: background-color 0.25s ease, transform 0.2s cubic-bezier(0.22, 1.3, 0.36, 1), opacity 0.2s ease;',
      '  opacity: 0;',
      '}',
      '.rr-clr-puddle.has-paint { opacity: 0.96; }',
      '.rr-clr-puddle.ripple { animation: rrClrPuddleRipple 0.28s ease-out; }',
      '@keyframes rrClrPuddleRipple {',
      '  0% { transform: scale(0.92); }',
      '  55% { transform: scale(1.06); }',
      '  100% { transform: scale(1); }',
      '}',
      '.rr-clr-palette-hint {',
      '  position: absolute; left: 46%; top: 48%; transform: translate(-50%, -50%);',
      '  font-size: clamp(10.5px, 3.1cqw, 13.5px); font-weight: 700; color: rgba(74, 92, 122, 0.65);',
      '  pointer-events: none; white-space: nowrap;',
      '}',
      '.rr-clr-drops-dots {',
      '  position: absolute; left: 47%; bottom: 10%; transform: translateX(-50%);',
      '  display: flex; align-items: center; gap: 4px; pointer-events: none;',
      '}',
      '.rr-clr-dot {',
      '  width: 8px; height: 8px; border-radius: 50%;',
      '  border: 1px solid rgba(255, 255, 255, 0.85); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.24);',
      '}',
      '.rr-clr-drop-count {',
      '  font-size: 9.5px; font-weight: 800; color: #465B7A;',
      '  margin-right: 3px; white-space: nowrap;',
      '  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);',
      '}',
      /* 飞滴动效 */
      '.rr-clr-fly-drop {',
      '  position: fixed; z-index: 9750; width: 18px; height: 18px; border-radius: 50%;',
      '  pointer-events: none; transform: translate(-50%, -50%);',
      '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28), inset 1px 1px 3px rgba(255, 255, 255, 0.55);',
      '  transition: left 0.24s cubic-bezier(0.25, 0.6, 0.45, 1), top 0.24s cubic-bezier(0.45, 0, 0.75, 0.65), transform 0.24s ease, opacity 0.24s ease;',
      '}',
      /* 底部双木牌按钮（撤回 / 提交） */
      '.rr-clr-actions {',
      '  position: absolute; left: 10%; right: 10%; top: 87.8%; z-index: 45;',
      '  display: flex; align-items: center; justify-content: space-between; gap: 14%;',
      '}',
      '.rr-clr-btn {',
      '  flex: 1; aspect-ratio: 680 / 191; border: none; padding: 0; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  display: flex; align-items: center; justify-content: center;',
      '  color: #FFFDF7; font-size: clamp(14px, 4.5cqw, 20px); font-weight: 900; letter-spacing: 3px;',
      '  text-shadow: 0 1px 3px rgba(96, 58, 22, 0.72);',
      '  transition: transform 0.13s ease, opacity 0.16s ease;',
      '}',
      '.rr-clr-btn:active { transform: scale(0.94); }',
      '.rr-clr-btn.is-muted { opacity: 0.55; }',
      /* 判定结果轻卡片（过关 / 未过关方向提示） */
      '.rr-clr-result-layer {',
      '  position: absolute; inset: 0; z-index: 65;',
      '  background: rgba(24, 20, 16, 0.44); backdrop-filter: blur(2.5px);',
      '  display: flex; align-items: center; justify-content: center;',
      '  animation: rrClrFadeIn 0.2s ease-out;',
      '}',
      '.rr-clr-result-card {',
      '  width: 80%; max-width: 310px; padding: 18px 16px 16px; border-radius: 18px;',
      '  background: linear-gradient(180deg, #FFFBF0 0%, #F5EBDA 100%);',
      '  border: 2px solid #CFA874; box-shadow: 0 16px 36px rgba(24, 16, 8, 0.42);',
      '  display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center;',
      '  color: #4A321F;',
      '}',
      '.rr-clr-res-title { font-size: 17px; font-weight: 900; letter-spacing: 1.5px; }',
      '.rr-clr-res-score { font-size: 13px; font-weight: 800; color: #8A5A2B; }',
      '.rr-clr-swatches { display: flex; align-items: center; justify-content: center; gap: 18px; margin: 2px 0; }',
      '.rr-clr-swatch-col { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #6B523E; }',
      '.rr-clr-swatch-dot {',
      '  width: 44px; height: 44px; border-radius: 50%;',
      '  border: 2px solid #FFFDF7; box-shadow: 0 3px 10px rgba(42, 28, 14, 0.24);',
      '}',
      '.rr-clr-res-hint {',
      '  padding: 6px 10px; border-radius: 10px; width: 100%; box-sizing: border-box;',
      '  background: rgba(186, 146, 98, 0.14); font-size: 12px; font-weight: 700; line-height: 1.45; color: #5C3D24;',
      '}',
      '.rr-clr-res-actions { display: flex; gap: 10px; width: 100%; margin-top: 2px; }',
      '.rr-clr-res-btn {',
      '  flex: 1; height: 36px; border-radius: 999px; border: 1.5px solid #B5874E;',
      '  background: rgba(255, 250, 238, 0.9); color: #5A3B1E; font-size: 13px; font-weight: 800;',
      '  cursor: pointer;',
      '}',
      '.rr-clr-res-btn--primary {',
      '  background: linear-gradient(135deg, #E2853E, #C96528); border-color: #9A4818; color: #FFFDF7;',
      '}',
      '.rr-clr-toast {',
      '  position: fixed; left: 50%; top: 12%; transform: translateX(-50%); z-index: 9850;',
      '  padding: 7px 16px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(28, 24, 24, 0.92); border: 1px solid rgba(242, 206, 142, 0.55);',
      '  color: #FFF4DC; font-size: 12.5px; font-weight: 700; pointer-events: none;',
      '  box-shadow: 0 8px 24px rgba(0,0,0,0.45);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ==================== 调色状态刷新 ====================
  function updatePaintVisuals(withRipple) {
    if (!_stageEl) return;
    var cd = getColorData();
    var mixedRgb = cd ? cd.mixPigmentDrops(_drops) : null;
    var mixedHex = mixedRgb ? cd.rgbToHex(mixedRgb) : null;

    var patchWrap = _stageEl.querySelector('.rr-clr-patch-wrap');
    var patchFill = _stageEl.querySelector('.rr-clr-patch-fill');
    var puddleEl = _stageEl.querySelector('.rr-clr-puddle');
    var hintEl = _stageEl.querySelector('.rr-clr-palette-hint');
    var dotsEl = _stageEl.querySelector('.rr-clr-drops-dots');
    var undoBtn = _stageEl.querySelector('#rr-clr-undo');

    if (mixedHex) {
      if (patchWrap) patchWrap.classList.add('is-painted');
      if (patchFill) patchFill.setAttribute('fill', mixedHex);
      if (puddleEl) {
        puddleEl.style.backgroundColor = mixedHex;
        puddleEl.classList.add('has-paint');
        if (withRipple) {
          puddleEl.classList.remove('ripple');
          void puddleEl.offsetWidth;
          puddleEl.classList.add('ripple');
        }
      }
      if (hintEl) hintEl.style.display = 'none';
    } else {
      if (patchWrap) patchWrap.classList.remove('is-painted', 'is-restored');
      if (patchFill) patchFill.setAttribute('fill', 'transparent');
      if (puddleEl) {
        puddleEl.classList.remove('has-paint');
        puddleEl.style.backgroundColor = '';
      }
      if (hintEl) hintEl.style.display = '';
    }

    if (dotsEl && cd) {
      var recent = _drops.slice(-10);
      var countHtml = _drops.length > 0 ? ('<span class="rr-clr-drop-count">共' + _drops.length + '滴</span>') : '';
      dotsEl.innerHTML = countHtml + recent.map(function (pid) {
        var p = cd.PIGMENTS.find(function (x) { return x.id === pid; });
        return '<span class="rr-clr-dot" style="background:' + (p ? p.hex : '#ccc') + ';"></span>';
      }).join('');
    }
    if (undoBtn) {
      undoBtn.classList.toggle('is-muted', _drops.length === 0);
    }
  }

  function spawnFlyDrop(fromEl, colorHex, onArrive) {
    var puddleEl = _stageEl && _stageEl.querySelector('.rr-clr-puddle');
    if (!fromEl || !puddleEl) {
      if (onArrive) onArrive();
      return;
    }
    var r1 = fromEl.getBoundingClientRect();
    var r2 = puddleEl.getBoundingClientRect();
    var drop = document.createElement('div');
    drop.className = 'rr-clr-fly-drop';
    drop.style.backgroundColor = colorHex;
    drop.style.left = (r1.left + r1.width / 2).toFixed(1) + 'px';
    drop.style.top = (r1.top + r1.height * 0.45).toFixed(1) + 'px';
    document.body.appendChild(drop);

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        drop.style.left = (r2.left + r2.width / 2).toFixed(1) + 'px';
        drop.style.top = (r2.top + r2.height / 2).toFixed(1) + 'px';
        drop.style.transform = 'translate(-50%, -50%) scale(0.45)';
        drop.style.opacity = '0.35';
      });
    });

    setTimeout(function () {
      if (drop.parentNode) drop.remove();
      if (onArrive) onArrive();
    }, 240);
  }

  // ==================== 提交判定与结果弹窗 ====================
  function handleSubmit() {
    var cd = getColorData();
    var save = getSave();
    if (!cd || !_levelCfg || !_stageEl) return;
    if (_drops.length === 0) {
      showToast('请先点选颜料碟调出颜色');
      return;
    }

    var mixedRgb = cd.mixPigmentDrops(_drops);
    var mixedHex = cd.rgbToHex(mixedRgb);
    var evalRes = cd.evaluateColorMatch(mixedRgb, _levelCfg.targetRgb, _levelCfg.levelNum);
    playResultSfx(evalRes.passed);

    var oldLayer = _stageEl.querySelector('.rr-clr-result-layer');
    if (oldLayer) oldLayer.remove();

    var layer = document.createElement('div');
    layer.className = 'rr-clr-result-layer';

    if (evalRes.passed) {
      _clearedCurrent = true;
      var patchWrap = _stageEl.querySelector('.rr-clr-patch-wrap');
      var petBox = _stageEl.querySelector('.rr-clr-pet-box');
      if (patchWrap) patchWrap.classList.add('is-restored');
      if (petBox) {
        petBox.classList.remove('is-hop');
        void petBox.offsetWidth;
        petBox.classList.add('is-hop');
      }

      var reward = save ? cd.grantLevelClearReward(save, _levelCfg.levelNum) : { dust: 8, bonusText: '', nextLevel: _levelCfg.levelNum + 1 };
      notifyPersist();

      var rewardLine = '奖励：碎毛团 +' + reward.dust + (reward.bonusText ? (' · ' + reward.bonusText) : '');
      layer.innerHTML =
        '<div class="rr-clr-result-card">' +
          '<div class="rr-clr-res-title">' + _levelCfg.levelTitle + ' · 补色成功</div>' +
          '<div class="rr-clr-res-score">色彩还原度 ' + evalRes.accuracy + '%（要求 ≥' + evalRes.threshold + '%）</div>' +
          '<div class="rr-clr-swatches">' +
            '<div class="rr-clr-swatch-col"><div class="rr-clr-swatch-dot" style="background:' + _levelCfg.targetHex + ';"></div><span>原毛色</span></div>' +
            '<div class="rr-clr-swatch-col"><div class="rr-clr-swatch-dot" style="background:' + mixedHex + ';"></div><span>你的调色</span></div>' +
          '</div>' +
          '<div class="rr-clr-res-hint">' + rewardLine + '</div>' +
          '<div class="rr-clr-res-actions">' +
            '<button type="button" class="rr-clr-res-btn rr-clr-res-btn--primary" id="rr-clr-next-lv">进入下一关</button>' +
          '</div>' +
        '</div>';

      layer.querySelector('#rr-clr-next-lv').addEventListener('click', function () {
        layer.remove();
        loadLevel(reward.nextLevel);
      });
    } else {
      layer.innerHTML =
        '<div class="rr-clr-result-card">' +
          '<div class="rr-clr-res-title">还差一点点</div>' +
          '<div class="rr-clr-res-score">色彩还原度 ' + evalRes.accuracy + '%（过关需 ≥' + evalRes.threshold + '%）</div>' +
          '<div class="rr-clr-swatches">' +
            '<div class="rr-clr-swatch-col"><div class="rr-clr-swatch-dot" style="background:' + mixedHex + ';"></div><span>当前调色</span></div>' +
          '</div>' +
          '<div class="rr-clr-res-hint">' + evalRes.hint + '</div>' +
          '<div class="rr-clr-res-actions">' +
            '<button type="button" class="rr-clr-res-btn" id="rr-clr-clear-mix">清空重调</button>' +
            '<button type="button" class="rr-clr-res-btn rr-clr-res-btn--primary" id="rr-clr-keep-mix">继续微调</button>' +
          '</div>' +
        '</div>';

      layer.querySelector('#rr-clr-clear-mix').addEventListener('click', function () {
        _drops = [];
        updatePaintVisuals(false);
        layer.remove();
      });
      layer.querySelector('#rr-clr-keep-mix').addEventListener('click', function () {
        layer.remove();
      });
    }

    _stageEl.appendChild(layer);
  }

  // ==================== 关卡加载与舞台构建 ====================
  function loadLevel(levelNum, excludePatchKey, excludePetId) {
    var cd = getColorData();
    if (!cd || !_stageEl) return;
    _levelCfg = cd.pickRandomLevelConfig
      ? cd.pickRandomLevelConfig(levelNum, excludePatchKey, excludePetId)
      : cd.getLevelConfig(levelNum);
    _drops = [];
    _clearedCurrent = false;

    var titleEl = _stageEl.querySelector('.rr-clr-level-title');
    if (titleEl) titleEl.textContent = _levelCfg.levelTitle;

    var petImg = _stageEl.querySelector('.rr-clr-pet-img');
    if (petImg && _levelCfg.pet) {
      petImg.src = _levelCfg.pet.imageUrl;
      petImg.alt = _levelCfg.pet.fullName || '绒绒';
    }

    var refBlob = _stageEl.querySelector('.rr-clr-ref-blob');
    if (refBlob) {
      refBlob.style.backgroundColor = _levelCfg.targetHex;
    }

    var patchWrap = _stageEl.querySelector('.rr-clr-patch-wrap');
    if (patchWrap) {
      patchWrap.style.left = _levelCfg.cx + '%';
      patchWrap.style.top = _levelCfg.cy + '%';
      patchWrap.classList.remove('is-painted', 'is-restored');
    }

    updatePaintVisuals(false);
  }

  function bindDishStripPanning(stripEl) {
    var dragging = false;
    var moved = false;
    var startX = 0;
    var startScroll = 0;

    stripEl.addEventListener('mousedown', function (ev) {
      dragging = true;
      moved = false;
      startX = ev.clientX;
      startScroll = stripEl.scrollLeft;
      stripEl.classList.add('is-panning');
    });
    global.addEventListener('mousemove', function (ev) {
      if (!dragging) return;
      var dx = ev.clientX - startX;
      if (Math.abs(dx) > 6) moved = true;
      stripEl.scrollLeft = startScroll - dx;
    });
    global.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      stripEl.classList.remove('is-panning');
      setTimeout(function () { moved = false; }, 30);
    });

    return function () { return moved; };
  }

  // ==================== 生命周期：打开 / 关闭 ====================
  function open(options) {
    var cd = getColorData();
    if (!cd) return;
    if (_isOpen) close(true);

    ensureStyles();
    _opts = options || {};
    _isOpen = true;
    _drops = [];

    var save = getSave();
    var advState = cd.ensureAdventureState(save);

    var root = document.createElement('div');
    root.id = ROOT_ID;

    var stage = document.createElement('div');
    stage.className = 'rr-clr-stage';
    stage.style.backgroundImage = 'url("' + cd.ASSETS.gameBg + '")';
    applyStageGeometry(stage);

    stage.innerHTML =
      '<button type="button" class="rr-clr-back-btn" id="rr-clr-exit" aria-label="返回"><img src="' + encodeURIComponent('通用图标') + '/' + encodeURIComponent('返回按钮.png') + '" alt="返回" /></button>' +
      '<button type="button" class="rr-clr-reroll-btn" id="rr-clr-reroll">' + REROLL_SVG + '<span>换宠/部位</span></button>' +
      '<div class="rr-clr-level-title">第一关</div>' +
      '<div class="rr-clr-ref-swatch">' +
        '<div class="rr-clr-ref-blob"></div>' +
        '<span class="rr-clr-ref-label">原毛色</span>' +
      '</div>' +
      '<div class="rr-clr-pet-area">' +
        '<div class="rr-clr-pet-box">' +
          '<img class="rr-clr-pet-img" decoding="async" alt="绒绒" />' +
          '<div class="rr-clr-patch-wrap">' + PATCH_SVG + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="rr-clr-dishes-strip"></div>' +
      '<div class="rr-clr-palette-wrap" style="background-image:url(\'' + cd.ASSETS.paletteImg + '\');">' +
        '<div class="rr-clr-puddle"></div>' +
        '<div class="rr-clr-palette-hint">点击上方颜料碟调色</div>' +
        '<div class="rr-clr-drops-dots"></div>' +
      '</div>' +
      '<div class="rr-clr-actions">' +
        '<button type="button" class="rr-clr-btn is-muted" id="rr-clr-undo" style="background-image:url(\'' + cd.ASSETS.buttonUi + '\');">撤回</button>' +
        '<button type="button" class="rr-clr-btn" id="rr-clr-submit" style="background-image:url(\'' + cd.ASSETS.buttonUi + '\');">提交</button>' +
      '</div>';

    root.appendChild(stage);
    document.body.appendChild(root);
    _rootEl = root;
    _stageEl = stage;

    // 渲染 8 枚青瓷颜料碟
    var stripEl = stage.querySelector('.rr-clr-dishes-strip');
    var wasPanned = bindDishStripPanning(stripEl);

    cd.PIGMENTS.forEach(function (pigment) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rr-clr-dish-btn';
      btn.style.backgroundImage = 'url("' + cd.ASSETS.dishImg + '")';
      btn.setAttribute('aria-label', pigment.name);
      btn.innerHTML =
        '<div class="rr-clr-dish-blob" style="background:' + pigment.hex + ';"></div>' +
        '<span class="rr-clr-dish-name">' + pigment.name + '</span>';

      btn.addEventListener('click', function () {
        if (wasPanned() || _clearedCurrent) return;
        playDropSfx(false);
        _drops.push(pigment.id);
        spawnFlyDrop(btn, pigment.hex, function () {
          if (_isOpen) updatePaintVisuals(true);
        });
      });
      stripEl.appendChild(btn);
    });

    stage.querySelector('#rr-clr-exit').addEventListener('click', function () { close(false); });
    stage.querySelector('#rr-clr-reroll').addEventListener('click', function () {
      if (!_levelCfg || _clearedCurrent) return;
      playDropSfx(false);
      loadLevel(_levelCfg.levelNum, _levelCfg.patchKey, _levelCfg.petId);
    });
    stage.querySelector('#rr-clr-undo').addEventListener('click', function () {
      if (_drops.length === 0 || _clearedCurrent) return;
      _drops.pop();
      playDropSfx(true);
      updatePaintVisuals(false);
    });
    stage.querySelector('#rr-clr-submit').addEventListener('click', handleSubmit);

    _resizeHandler = function () { applyStageGeometry(_stageEl); };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') close(false);
    };
    global.addEventListener('keydown', _keyHandler);

    loadLevel(advState.level);
  }

  function close(silent) {
    if (!_isOpen) return;
    _isOpen = false;
    _drops = [];
    if (_resizeHandler) { global.removeEventListener('resize', _resizeHandler); _resizeHandler = null; }
    if (_keyHandler) { global.removeEventListener('keydown', _keyHandler); _keyHandler = null; }
    document.querySelectorAll('.rr-clr-fly-drop').forEach(function (n) { n.remove(); });
    if (_rootEl && _rootEl.parentNode) _rootEl.remove();
    _rootEl = null;
    _stageEl = null;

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

  global.RongrongWorldColorEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

