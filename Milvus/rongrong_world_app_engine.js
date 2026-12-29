/**
 * 绒绒世界 · 独立视图与交互引擎 (Milvus/rongrong_world_app_engine.js)
 * 依赖：window.RongrongWorldData、window.RongrongWorldMathEngine
 * 职责：
 * 1. 坐标锁定舞台（猫-招募 1200x2238 / 单敲 1199x2345 / 十连 1103x2593），多端零偏移
 * 2. 10 罐 3-4-3 交错排布、锤子抬起-落下重击、罐子高亮-陶片碎裂-消失动画与 WebAudio 音效
 * 3. 单敲竖排金光名牌揭晓页 & 十连 4-4-2 阵型（精准标注「重复」与「NEW」）
 * 4. 敲锤手札（82猫图鉴 + 数学公式实时概率面板 + 历史记录）& 绒绒杂货铺（毛团/钱币兑换与补给）
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-world-root';
  var STYLE_ID = 'rongrong-world-styles';

  var _isOpen = false;
  var _isAnimating = false;
  var _soundEnabled = true;
  var _audioCtx = null;
  var _save = null;
  var _resizeHandler = null;
  var _keyHandler = null;
  var _toastTimer = null;

  function getData() {
    return global.RongrongWorldData;
  }

  function getMath() {
    return global.RongrongWorldMathEngine;
  }

  // ==================== 持久化存储 ====================
  function createDefaultSave() {
    var cfg = getData().DEFAULT_SAVE_CONFIG;
    return {
      version: 1,
      tokens: cfg.initialTokens,
      fluffDust: 0,
      totalPulls: 0,
      dupStreak: 0,
      batchSeed: Date.now() & 0xfffffff,
      batchJars: [true, true, true, true, true, true, true, true, true, true],
      collection: {},
      history: []
    };
  }

  function loadSave() {
    var cfg = getData().DEFAULT_SAVE_CONFIG;
    var def = createDefaultSave();
    try {
      var raw = global.localStorage.getItem(cfg.storageKey);
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      var merged = Object.assign(def, parsed);
      if (!Array.isArray(merged.batchJars) || merged.batchJars.length !== 10) {
        merged.batchJars = [true, true, true, true, true, true, true, true, true, true];
      }
      if (!merged.collection || typeof merged.collection !== 'object') merged.collection = {};
      if (!Array.isArray(merged.history)) merged.history = [];
      merged.tokens = Math.max(0, Math.floor(Number(merged.tokens) || 0));
      merged.fluffDust = Math.max(0, Math.floor(Number(merged.fluffDust) || 0));
      merged.dupStreak = Math.max(0, Math.floor(Number(merged.dupStreak) || 0));
      merged.totalPulls = Math.max(0, Math.floor(Number(merged.totalPulls) || 0));
      return merged;
    } catch (e) {
      return def;
    }
  }

  function persistSave() {
    if (!_save) return;
    try {
      var cfg = getData().DEFAULT_SAVE_CONFIG;
      global.localStorage.setItem(cfg.storageKey, JSON.stringify(_save));
    } catch (e) { /* ignore quota error */ }
  }

  function applyRollToSave(rollResult) {
    var now = Date.now();
    var id = rollResult.cat.id;
    if (!_save.collection[id]) {
      _save.collection[id] = { count: 0, firstAt: now, lastAt: now };
    }
    _save.collection[id].count += 1;
    _save.collection[id].lastAt = now;
    _save.dupStreak = rollResult.nextDupStreak;
    _save.totalPulls += 1;
    if (rollResult.dupDustGained > 0) {
      _save.fluffDust += rollResult.dupDustGained;
    }
    _save.history.unshift({
      catId: id,
      rarity: rollResult.cat.rarity,
      isDuplicate: rollResult.isDuplicate,
      dust: rollResult.dupDustGained,
      prob: Number((rollResult.probability * 100).toFixed(3)),
      at: now
    });
    if (_save.history.length > 200) {
      _save.history.length = 200;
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
      // 陶罐木锤敲击声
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

      // 陶罐脆裂高频短瞬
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
      var notes = rarity === 'SSR'
        ? [523.25, 659.25, 783.99, 1046.5]
        : (rarity === 'SR' ? [440, 554.37, 659.25] : [392, 523.25]);
      notes.forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        var t = now + i * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(rarity === 'SSR' ? 0.13 : 0.09, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.44);
      });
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

  // ==================== 图片预解码工具 ====================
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
      '  position: absolute; left: 32.8%; top: 2.75%; width: 12.6%; height: 2.9%; z-index: 50;',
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
      '  position: absolute; left: 5.2%; top: 33.7%; width: 39.2%; height: 6.2%; z-index: 45;',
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
      '  position: absolute; aspect-ratio: 1168 / 1340; cursor: pointer;',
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
      /* 单敲 & 十连覆盖层（避免使用 -overlay 后缀，同时显式加 .open 防止被全局 style.css 误伤） */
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
      '  font-size: clamp(10px, 2.85cqw, 14px); letter-spacing: 0.5px;',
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
      '.rr-formula-box {',
      '  font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px;',
      '  background: #2C2119; color: #FCEBC8; padding: 8px 10px; border-radius: 8px;',
      '  overflow-x: auto; margin: 6px 0; line-height: 1.5;',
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
  function spawnShatterParticles(stageEl, jarSlot) {
    var cx = jarSlot.left + jarSlot.width * 0.5;
    var cy = jarSlot.top + (jarSlot.width * (1340 / 1168) * (1200 / 2238)) * 0.45;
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
  function spawnHammerStrike(stageEl, leftPct, topPct, widthPct) {
    var data = getData();
    var wrap = document.createElement('div');
    wrap.className = 'rr-hammer rr-hammer--strike';
    wrap.style.left = leftPct + '%';
    wrap.style.top = topPct + '%';
    wrap.style.width = widthPct + '%';
    var img = document.createElement('img');
    img.src = data.getAssetUrl('hammerSprite');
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
    var numEl = root.querySelector('.rr-token-num');
    if (numEl) numEl.textContent = String(_save.tokens);

    var analytics = getMath().getAnalytics(_save);
    var intactCount = _save.batchJars.filter(Boolean).length;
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
          '<span>累计敲击 ' + _save.totalPulls + ' 次</span>' +
          '<span>毛团 ' + _save.fluffDust + '</span>' +
        '</div>';
    }
  }

  function renderJars(stageEl, withPopIn) {
    var data = getData();
    var oldJars = stageEl.querySelectorAll('.rr-jar');
    oldJars.forEach(function (n) { n.remove(); });
    var jarUrl = data.getAssetUrl('jarSprite');

    data.JAR_SLOTS.forEach(function (slot) {
      var intact = !!_save.batchJars[slot.index];
      var btn = document.createElement('div');
      btn.className = 'rr-jar' + (intact ? (withPopIn ? ' rr-jar--popin' : '') : ' rr-jar--gone');
      btn.dataset.slotIndex = String(slot.index);
      btn.style.left = slot.left + '%';
      btn.style.top = slot.top + '%';
      btn.style.width = slot.width + '%';
      btn.style.zIndex = String(slot.zIndex);
      if (withPopIn) {
        btn.style.animationDelay = (slot.index * 28) + 'ms';
      }
      var img = document.createElement('img');
      img.src = jarUrl;
      img.alt = '绒绒罐';
      btn.appendChild(img);
      btn.addEventListener('click', function () {
        handleSingleKnock(slot, btn, stageEl);
      });
      stageEl.appendChild(btn);
    });
  }

  // ==================== 单次敲击流程 ====================
  function handleSingleKnock(slot, jarEl, stageEl) {
    if (_isAnimating || !_save.batchJars[slot.index]) return;
    var cfg = getData().DEFAULT_SAVE_CONFIG;
    if (_save.tokens < cfg.singleCost) {
      showToast('敲锤券不足，可在杂货铺兑换或领取补给');
      openShopSheet();
      return;
    }

    _isAnimating = true;
    _save.tokens -= cfg.singleCost;
    var salt = (_save.batchSeed ^ ((slot.index + 1) * 2654435761) ^ (_save.totalPulls * 1013904223)) >>> 0;
    var result = getMath().rollSingle(_save, { entropySalt: salt });
    _save.batchJars[slot.index] = false;
    applyRollToSave(result);
    persistSave();
    refreshMainHud();

    // 动效期间同步预解码目标猫绒绒 PNG（最多等待 450ms 防弱网阻塞）
    var imgPromise = preloadImage(result.cat.imageUrl, 450);

    // 1. 锤子出现在目标罐右上方并落下
    spawnHammerStrike(stageEl, slot.left + slot.width * 0.42, slot.top - 5.2, 22);

    // 2. 撞击瞬间：音效 + 震屏 + 罐子高亮破碎消失
    setTimeout(function () {
      playKnockSfx(false);
      stageEl.classList.remove('rr-shake');
      void stageEl.offsetWidth;
      stageEl.classList.add('rr-shake');
      jarEl.classList.add('rr-jar--smashing');
      spawnShatterParticles(stageEl, slot);
    }, 185);

    // 3. 560ms 后进入单敲揭晓页
    setTimeout(function () {
      jarEl.classList.remove('rr-jar--smashing');
      jarEl.classList.add('rr-jar--gone');
      imgPromise.then(function () {
        _isAnimating = false;
        openSingleResultOverlay(result);
      });
    }, 540);
  }

  // ==================== 大锤十连流程 ====================
  function handleTenKnock(stageEl) {
    if (_isAnimating) return;
    var cfg = getData().DEFAULT_SAVE_CONFIG;
    if (_save.tokens < cfg.tenCost) {
      showToast('敲锤券不足 10 枚，请前往杂货铺补给');
      openShopSheet();
      return;
    }

    _isAnimating = true;
    _save.tokens -= cfg.tenCost;
    var salt = (_save.batchSeed ^ Date.now() ^ (_save.totalPulls * 1664525)) >>> 0;
    var tenPack = getMath().rollTen(_save, { entropySalt: salt });
    tenPack.results.forEach(function (r) {
      applyRollToSave(r);
    });

    // 若台面不足 10 罐，先视觉补满再齐碎
    var hadMissing = _save.batchJars.some(function (v) { return !v; });
    if (hadMissing) {
      _save.batchJars = [true, true, true, true, true, true, true, true, true, true];
      renderJars(stageEl, true);
    }

    // 后台并发预解码 10 只猫绒绒图（最多等待 550ms 防弱网阻塞）
    var decodePromises = tenPack.results.map(function (r) {
      return preloadImage(r.cat.imageUrl, 550);
    });

    var startDelay = hadMissing ? 180 : 0;
    setTimeout(function () {
      // 中央大锤重击
      spawnHammerStrike(stageEl, 40, 44, 34);
      setTimeout(function () {
        playKnockSfx(true);
        stageEl.classList.remove('rr-shake');
        void stageEl.offsetWidth;
        stageEl.classList.add('rr-shake');

        var slots = getData().JAR_SLOTS;
        var jarNodes = stageEl.querySelectorAll('.rr-jar');
        jarNodes.forEach(function (node, idx) {
          setTimeout(function () {
            node.classList.add('rr-jar--smashing');
            if (slots[idx]) spawnShatterParticles(stageEl, slots[idx]);
          }, idx * 28);
        });
      }, 175);

      setTimeout(function () {
        // 十连敲完台面清空，持久化
        _save.batchJars = [false, false, false, false, false, false, false, false, false, false];
        persistSave();
        refreshMainHud();
        var jarNodes = stageEl.querySelectorAll('.rr-jar');
        jarNodes.forEach(function (node) {
          node.classList.remove('rr-jar--smashing');
          node.classList.add('rr-jar--gone');
        });
        Promise.all(decodePromises).then(function () {
          _isAnimating = false;
          openTenResultOverlay(tenPack, stageEl);
        });
      }, 660);
    }, startDelay);
  }

  // ==================== 换一批 ====================
  function handleRefreshBatch(stageEl) {
    if (_isAnimating) return;
    _save.batchSeed = (Date.now() ^ Math.floor(Math.random() * 0xfffffff)) >>> 0;
    _save.batchJars = [true, true, true, true, true, true, true, true, true, true];
    persistSave();
    playRefreshSfx();
    renderJars(stageEl, true);
    refreshMainHud();
    showToast('已换上一批崭新绒绒罐');
  }

  // ==================== 单敲揭晓页 (单敲.jpg) ====================
  function openSingleResultOverlay(result) {
    var data = getData();
    var rCfg = data.RARITY_CONFIG[result.cat.rarity] || data.RARITY_CONFIG.R;
    playRevealSfx(result.cat.rarity);

    var overlay = document.createElement('div');
    overlay.className = 'rr-reveal-layer open';

    var stage = document.createElement('div');
    stage.className = 'rr-stage';
    stage.style.backgroundImage = 'url("' + data.getAssetUrl('singleResultBg') + '")';
    applyStageGeometry(stage, data.STAGES.singleResult);

    // 左侧金光竖排宠物名（保证单列不换行）
    var ribbon = document.createElement('div');
    ribbon.className = 'rr-single-ribbon';
    var nameCls = 'rr-single-name-vert' + (result.cat.fullName.length >= 7 ? ' rr-single-name-vert--long' : '');
    ribbon.innerHTML = '<div class="' + nameCls + '">' + result.cat.fullName + '</div>';

    // 居中宠物立绘 + 品阶光晕
    var petWrap = document.createElement('div');
    petWrap.className = 'rr-single-pet-wrap';
    petWrap.innerHTML =
      '<div class="rr-single-aura" style="background: radial-gradient(circle, ' + rCfg.glow + ' 0%, transparent 72%);"></div>' +
      '<img class="rr-single-pet-img" src="' + result.cat.imageUrl + '" alt="' + result.cat.fullName + '" />';

    // 品阶 & NEW/重复徽章
    var meta = document.createElement('div');
    meta.className = 'rr-single-meta';
    meta.innerHTML =
      '<span class="rr-pill-badge" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' +
        rCfg.code + ' · ' + rCfg.label +
      '</span>' +
      (result.isDuplicate
        ? '<span class="rr-pill-badge rr-pill-dup">重复 · 毛团 +' + result.dupDustGained + '</span>'
        : '<span class="rr-pill-badge rr-pill-new">NEW 新收录</span>');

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
      // 若全部 10 罐敲空，提示可点换一批
      if (_save.batchJars.every(function (v) { return !v; })) {
        showToast('本批 10 罐已敲空，点击「换一批」补满新罐');
      }
    });
  }

  // ==================== 十连揭晓页 (十连.jpg) ====================
  function openTenResultOverlay(tenPack, mainStageEl) {
    var data = getData();
    var hasSsr = tenPack.summary.ssrCount > 0;
    playRevealSfx(hasSsr ? 'SSR' : 'SR');

    var overlay = document.createElement('div');
    overlay.className = 'rr-reveal-layer open';

    var stage = document.createElement('div');
    stage.className = 'rr-stage';
    stage.style.backgroundImage = 'url("' + data.getAssetUrl('tenResultBg') + '")';
    applyStageGeometry(stage, data.STAGES.tenResult);

    // 4 - 4 - 2 阵型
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
        var rCfg = data.RARITY_CONFIG[item.cat.rarity] || data.RARITY_CONFIG.R;
        var card = document.createElement('div');
        card.className = 'rr-ten-card';
        card.style.borderColor = rCfg.accent;
        card.style.boxShadow = '0 0 12px ' + rCfg.glow;
        card.style.animationDelay = (idxCopy * 45) + 'ms';

        card.innerHTML =
          '<span class="rr-ten-rarity" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
          (item.isDuplicate
            ? '<span class="rr-ten-tag rr-ten-tag--dup">重复</span>'
            : '<span class="rr-ten-tag rr-ten-tag--new">NEW</span>') +
          '<div class="rr-ten-card-img-box"><img src="' + item.cat.imageUrl + '" alt="' + item.cat.shortName + '" /></div>' +
          '<div class="rr-ten-card-name">' + item.cat.shortName + '</div>';

        card.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openSingleResultOverlay(item);
        });
        rowEl.appendChild(card);
      });
      grid.appendChild(rowEl);
    });

    var summary = document.createElement('div');
    summary.className = 'rr-ten-summary';
    summary.textContent =
      '新收录 ' + tenPack.summary.newCount +
      ' · 重复 ' + tenPack.summary.dupCount +
      ' · 绝密 ' + tenPack.summary.ssrCount +
      (tenPack.summary.totalDust > 0 ? (' · 毛团 +' + tenPack.summary.totalDust) : '');

    // 「确定」热区（严格贴合 十连.jpg 左下按钮）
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

    // 「再招十次」热区（严格贴合 十连.jpg 右下按钮）
    var btnAgain = document.createElement('button');
    btnAgain.type = 'button';
    btnAgain.className = 'rr-hotspot';
    btnAgain.setAttribute('aria-label', '再招十次');
    btnAgain.style.left = '54.6%';
    btnAgain.style.top = '76.6%';
    btnAgain.style.width = '36.2%';
    btnAgain.style.height = '5.6%';
    btnAgain.addEventListener('click', function () {
      var cfg = data.DEFAULT_SAVE_CONFIG;
      if (_save.tokens < cfg.tenCost) {
        showToast('敲锤券不足 10 枚，请前往杂货铺补给');
        openShopSheet();
        return;
      }
      overlay.remove();
      handleTenKnock(mainStageEl);
    });

    stage.appendChild(grid);
    stage.appendChild(summary);
    stage.appendChild(btnConfirm);
    stage.appendChild(btnAgain);
    overlay.appendChild(stage);
    document.body.appendChild(overlay);
  }

  // ==================== 敲锤手札（图鉴 + 概率公式 + 历史） ====================
  function openHandbookSheet() {
    var data = getData();
    var backdrop = document.createElement('div');
    backdrop.className = 'rr-sheet-backdrop';
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) backdrop.remove();
    });

    var sheet = document.createElement('div');
    sheet.className = 'rr-sheet';

    var activeTab = 'codex';
    var rarityFilter = 'ALL';

    function renderSheet() {
      var analytics = getMath().getAnalytics(_save);
      var headerHtml =
        '<div class="rr-sheet-head">' +
          '<div class="rr-sheet-title">敲锤手札 · 猫绒绒录</div>' +
          '<button type="button" class="rr-sheet-close" id="rr-hb-close">' + ICONS.close + '</button>' +
        '</div>' +
        '<div class="rr-tabs">' +
          '<button type="button" class="rr-tab ' + (activeTab === 'codex' ? 'active' : '') + '" data-tab="codex">绒绒图鉴 (' + analytics.ownedUnique + '/' + analytics.totalPoolSize + ')</button>' +
          '<button type="button" class="rr-tab ' + (activeTab === 'history' ? 'active' : '') + '" data-tab="history">敲击记录</button>' +
        '</div>';

      var bodyHtml = '';
      if (activeTab === 'codex') {
        var filters = ['ALL', 'SSR', 'SR', 'R'];
        var filterBar = '<div style="display:flex;gap:6px;margin-bottom:10px;">' +
          filters.map(function (f) {
            var lbl = f === 'ALL' ? '全部' : (f + ' ' + data.RARITY_CONFIG[f].label);
            var activeStyle = rarityFilter === f
              ? 'background:#5C402B;color:#FFF5E2;'
              : 'background:rgba(140,108,72,0.14);color:#5C402B;';
            return '<button type="button" class="rr-filter-btn" data-rf="' + f + '" style="flex:1;padding:4px 6px;border:none;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;' + activeStyle + '">' + lbl + '</button>';
          }).join('') +
        '</div>';

        var list = data.CAT_POOL.filter(function (c) {
          return rarityFilter === 'ALL' || c.rarity === rarityFilter;
        });

        var itemsHtml = list.map(function (cat) {
          var rec = _save.collection[cat.id];
          var cnt = rec ? rec.count : 0;
          var rCfg = data.RARITY_CONFIG[cat.rarity];
          return '<div class="rr-codex-item ' + (cnt > 0 ? '' : 'locked') + '" data-cat-id="' + cat.id + '">' +
            '<span class="rr-codex-r" style="background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
            (cnt > 0 ? '<span class="rr-codex-cnt">×' + cnt + '</span>' : '') +
            '<img loading="lazy" decoding="async" src="' + cat.imageUrl + '" alt="' + cat.shortName + '" />' +
            '<div class="rr-codex-name">' + cat.shortName + '</div>' +
          '</div>';
        }).join('');

        bodyHtml = filterBar + '<div class="rr-codex-grid">' + itemsHtml + '</div>';
      } else {
        if (!_save.history.length) {
          bodyHtml = '<div style="text-align:center;padding:30px 0;color:#8B6E52;font-size:13px;">尚未敲击过绒绒罐，快去试试手气吧。</div>';
        } else {
          bodyHtml = _save.history.slice(0, 60).map(function (h, i) {
            var cat = data.getCatById(h.catId);
            if (!cat) return '';
            var rCfg = data.RARITY_CONFIG[cat.rarity];
            var timeStr = new Date(h.at).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
            return '<div class="rr-shop-row" style="padding:7px 10px;margin-bottom:6px;">' +
              '<div style="display:flex;align-items:center;gap:8px;">' +
                '<span style="font-size:11px;color:#8B6E52;min-width:22px;">#' + (_save.totalPulls - i) + '</span>' +
                '<span style="padding:1px 5px;border-radius:5px;font-size:10px;font-weight:800;background:' + rCfg.badgeBg + ';color:' + rCfg.badgeText + ';">' + rCfg.code + '</span>' +
                '<span style="font-size:13px;font-weight:700;">' + cat.fullName + '</span>' +
                (h.isDuplicate
                  ? '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#B84231;color:#FFF5E8;">重复</span>'
                  : '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#D99B38;color:#2E1904;">NEW</span>') +
              '</div>' +
              '<div style="font-size:10.5px;color:#7C5C42;">' + timeStr + '</div>' +
            '</div>';
          }).join('');
        }
      }

      sheet.innerHTML = headerHtml + '<div class="rr-sheet-body">' + bodyHtml + '</div>';

      sheet.querySelector('#rr-hb-close').addEventListener('click', function () {
        backdrop.remove();
      });
      sheet.querySelectorAll('.rr-tab').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeTab = btn.dataset.tab;
          renderSheet();
        });
      });
      sheet.querySelectorAll('.rr-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          rarityFilter = btn.dataset.rf;
          renderSheet();
        });
      });
      sheet.querySelectorAll('.rr-codex-item').forEach(function (card) {
        card.addEventListener('click', function () {
          var cat = data.getCatById(card.dataset.catId);
          var rec = cat && _save.collection[cat.id];
          if (!cat || !rec || rec.count <= 0) {
            showToast('该猫绒绒尚未收录，继续敲罐解锁');
            return;
          }
          openSingleResultOverlay({
            cat: cat,
            isDuplicate: rec.count > 1,
            isNew: rec.count === 1,
            dupDustGained: 0
          });
        });
      });
    }

    renderSheet();
    backdrop.appendChild(sheet);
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
    var cfg = getData().DEFAULT_SAVE_CONFIG;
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

  // ==================== 打开 / 关闭主应用 ====================
  function open() {
    if (_isOpen) return;
    var data = getData();
    var math = getMath();
    if (!data || !math) {
      console.error('[RongrongWorld] Missing data or math engine');
      return;
    }

    ensureStyles();
    _save = loadSave();
    _isOpen = true;
    _isAnimating = false;

    // 预加载 5 张核心 UI 素材（不预加载 82 张大图，防内存暴涨）
    Object.keys(data.ASSETS).forEach(function (k) {
      preloadImage(data.getAssetUrl(k));
    });

    var existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;

    var stage = document.createElement('div');
    stage.className = 'rr-stage';
    stage.style.backgroundImage = 'url("' + data.getAssetUrl('catRecruitBg') + '")';
    applyStageGeometry(stage, data.STAGES.catRecruit);

    // 左上角控制栏：返回主屏 + 音效开关
    var topbar = document.createElement('div');
    topbar.className = 'rr-topbar-ctrl';
    topbar.innerHTML =
      '<button type="button" class="rr-icon-btn" id="rr-btn-exit">' + ICONS.back + '<span>返回</span></button>' +
      '<button type="button" class="rr-icon-btn rr-icon-btn--sq" id="rr-btn-sound" title="音效开关">' + (_soundEnabled ? ICONS.soundOn : ICONS.soundOff) + '</button>';

    // 顶部敲锤券数量 + 右侧「+」热区
    var tokenNum = document.createElement('div');
    tokenNum.className = 'rr-token-num';
    tokenNum.textContent = String(_save.tokens);

    var plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'rr-hotspot';
    plusBtn.setAttribute('aria-label', '补充敲锤券');
    plusBtn.style.left = '45.5%';
    plusBtn.style.top = '2.2%';
    plusBtn.style.width = '6.2%';
    plusBtn.style.height = '4.0%';
    plusBtn.addEventListener('click', openShopSheet);

    // 路牌右侧「狗」预留热区
    var dogSignBtn = document.createElement('button');
    dogSignBtn.type = 'button';
    dogSignBtn.className = 'rr-hotspot';
    dogSignBtn.setAttribute('aria-label', '犬绒招募池');
    dogSignBtn.style.left = '71.5%';
    dogSignBtn.style.top = '22.0%';
    dogSignBtn.style.width = '16.5%';
    dogSignBtn.style.height = '6.0%';
    dogSignBtn.addEventListener('click', function () {
      showToast('犬绒招募池筹备中，敬请期待');
    });

    // 左侧留白卷轴进度板
    var scrollBoard = document.createElement('div');
    scrollBoard.className = 'rr-scroll-board';

    // 右侧「换一批」热区
    var refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'rr-hotspot';
    refreshBtn.setAttribute('aria-label', '换一批');
    refreshBtn.style.left = '77.5%';
    refreshBtn.style.top = '41.0%';
    refreshBtn.style.width = '19.0%';
    refreshBtn.style.height = '3.6%';
    refreshBtn.addEventListener('click', function () {
      handleRefreshBatch(stage);
    });

    // 左下「敲锤手札」热区
    var handbookBtn = document.createElement('button');
    handbookBtn.type = 'button';
    handbookBtn.className = 'rr-hotspot';
    handbookBtn.setAttribute('aria-label', '敲锤手札');
    handbookBtn.style.left = '1.5%';
    handbookBtn.style.top = '80.0%';
    handbookBtn.style.width = '14.5%';
    handbookBtn.style.height = '7.8%';
    handbookBtn.addEventListener('click', openHandbookSheet);

    // 左下「绒绒杂货铺」热区
    var shopBtn = document.createElement('button');
    shopBtn.type = 'button';
    shopBtn.className = 'rr-hotspot';
    shopBtn.setAttribute('aria-label', '绒绒杂货铺');
    shopBtn.style.left = '2.0%';
    shopBtn.style.top = '88.2%';
    shopBtn.style.width = '23.0%';
    shopBtn.style.height = '10.6%';
    shopBtn.addEventListener('click', openShopSheet);

    // 中下消耗数字「1」
    var costOne = document.createElement('div');
    costOne.className = 'rr-cost-one';
    costOne.textContent = '1';

    // 右下「大锤十连」热区
    var tenBtn = document.createElement('button');
    tenBtn.type = 'button';
    tenBtn.className = 'rr-hotspot';
    tenBtn.setAttribute('aria-label', '大锤十连');
    tenBtn.style.left = '74.0%';
    tenBtn.style.top = '82.8%';
    tenBtn.style.width = '24.5%';
    tenBtn.style.height = '15.8%';
    tenBtn.addEventListener('click', function () {
      handleTenKnock(stage);
    });

    stage.appendChild(topbar);
    stage.appendChild(tokenNum);
    stage.appendChild(plusBtn);
    stage.appendChild(dogSignBtn);
    stage.appendChild(scrollBoard);
    stage.appendChild(refreshBtn);
    stage.appendChild(handbookBtn);
    stage.appendChild(shopBtn);
    stage.appendChild(costOne);
    stage.appendChild(tenBtn);

    renderJars(stage, true);
    root.appendChild(stage);
    document.body.appendChild(root);
    refreshMainHud();

    topbar.querySelector('#rr-btn-exit').addEventListener('click', close);
    topbar.querySelector('#rr-btn-sound').addEventListener('click', function (ev) {
      _soundEnabled = !_soundEnabled;
      ev.currentTarget.innerHTML = _soundEnabled ? ICONS.soundOn : ICONS.soundOff;
      showToast(_soundEnabled ? '音效已开启' : '音效已静音');
    });

    _resizeHandler = function () {
      applyStageGeometry(stage, data.STAGES.catRecruit);
      document.querySelectorAll('.rr-reveal-layer .rr-stage').forEach(function (ovStage) {
        var isTen = ovStage.querySelector('.rr-ten-grid');
        applyStageGeometry(ovStage, isTen ? data.STAGES.tenResult : data.STAGES.singleResult);
      });
    };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') {
        var topSheet = document.querySelector('.rr-sheet-backdrop');
        if (topSheet) { topSheet.remove(); return; }
        var topOverlay = document.querySelector('.rr-reveal-layer');
        if (topOverlay) { topOverlay.remove(); return; }
        close();
      }
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    _isOpen = false;
    _isAnimating = false;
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
    version: '1.0.0',
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };
})(typeof window !== 'undefined' ? window : globalThis);

