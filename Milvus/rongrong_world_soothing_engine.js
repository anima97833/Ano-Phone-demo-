/**
 * 绒绒世界 · 主页面「哄哄安抚与莫兰迪爱心回满」独立引擎
 * (Milvus/rongrong_world_soothing_engine.js)
 * 职责：
 * 1. 仅由主页面庭院宠物半弧「哄哄」按钮触发，不介入背包-宠物详情页入口
 * 2. 收录 手.png (1.0x) 与 手绢.png (1.75x) 两种无限数量安抚道具，采用与喂食一致的暖橙红底栏与「全部」抽屉
 * 3. Pointer Events 连续拖拽抚摸动力学：持续抚摸触发宠物微微享受摇晃，手与手绢仅区分安抚速率
 * 4. 宠物头顶莫兰迪色温和 SVG 液态爱心（空 -> 满可视化回满动效），回满后持久化写入背包详情档案
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-soothing-root';
  var STYLE_ID = 'rongrong-soothing-styles';
  var BASE_DIR = '绒绒/图片文件/安抚/';
  var SRC_W = 2688;
  var SRC_H = 1512;
  var PROGRESS_PER_PX = 0.042; // 手(1.0x) 约 2380px (~4.5-6s) 满心；手绢(1.75x) 约 1360px (~2.5-3.5s) 满心

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  var SOOTH_TOOLS = [
    {
      id: 'sooth_hand',
      name: '手',
      file: '手.png',
      rawPath: BASE_DIR + '手.png',
      imageUrl: encodeAssetPath(BASE_DIR + '手.png'),
      tier: 1,
      speed: 1.0,
      moodGain: 25,
      affectionGain: 5,
      speedLabel: '温和慢抚 · 心情+25',
      crop: { x: 240, y: 400, w: 960, h: 768 }
    },
    {
      id: 'sooth_kerchief',
      name: '手绢',
      file: '手绢.png',
      rawPath: BASE_DIR + '手绢.png',
      imageUrl: encodeAssetPath(BASE_DIR + '手绢.png'),
      tier: 2,
      speed: 1.85,
      moodGain: 45,
      affectionGain: 10,
      speedLabel: '软绒快抚 · 心情+45',
      crop: { x: 1488, y: 352, w: 944, h: 872 }
    }
  ];

  var _isOpen = false;
  var _opts = null;
  var _rootEl = null;
  var _heartWrapEl = null;
  var _waveGroupEl = null;
  var _drawerOpen = false;
  var _progress = 0; // 0 ~ 100
  var _roundCompleted = false;
  var _dragState = null;
  var _swayActive = false;
  var _swayStopTimer = null;
  var _lastSparkleTs = 0;
  var _lastBrushSfxTs = 0;
  var _cropCache = {};
  var _audioCtx = null;
  var _keyHandler = null;
  var _resizeHandler = null;
  var _trackRafId = 0;
  var _bannerTimer = null;

  var BACK_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15 5l-7 7 7 7"/>' +
    '</svg>';

  function hexTierSvg(tier) {
    var fill = tier === 2 ? '#9E6138' : '#8C6244';
    return (
      '<svg class="rr-sooth-hex-svg" viewBox="0 0 36 40" width="24" height="26" aria-hidden="true">' +
        '<polygon points="18,2 34,11 34,29 18,38 2,29 2,11" fill="' + fill + '" stroke="#FFF5E2" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<text x="18" y="25.5" text-anchor="middle" fill="#FFFDF7" font-size="17" font-weight="900" font-family="system-ui, -apple-system, sans-serif">' + tier + '</text>' +
      '</svg>'
    );
  }

  var ALL_HEX_SVG =
    '<svg class="rr-sooth-all-hex-svg" viewBox="0 0 64 72" width="54" height="60" aria-hidden="true">' +
      '<polygon points="32,3 60,19 60,53 32,69 4,53 4,19" fill="#E8C988" stroke="#9B672C" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<polygon points="32,8 55,21.5 55,50.5 32,64 9,50.5 9,21.5" fill="#F9EBC8" stroke="#C59852" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<text x="32" y="42" text-anchor="middle" fill="#3B2314" font-size="20" font-weight="900" letter-spacing="1">全部</text>' +
    '</svg>';

  var MORANDI_HEART_SVG =
    '<svg class="rr-sooth-heart-svg" viewBox="0 0 48 44" width="46" height="42" aria-hidden="true">' +
      '<defs>' +
        '<clipPath id="rr-sooth-heart-clip">' +
          '<path d="M24 39.2 C24 39.2 5.5 27.6 5.5 14.8 C5.5 8.6 10.3 4.2 16.0 4.2 C19.7 4.2 22.6 6.2 24 8.8 C25.4 6.2 28.3 4.2 32.0 4.2 C37.7 4.2 42.5 8.6 42.5 14.8 C42.5 27.6 24 39.2 24 39.2 Z"/>' +
        '</clipPath>' +
        '<linearGradient id="rr-sooth-morandi-grad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#D7A9A6"/>' +
          '<stop offset="55%" stop-color="#C68E90"/>' +
          '<stop offset="100%" stop-color="#B0777C"/>' +
        '</linearGradient>' +
      '</defs>' +
      /* 空心温和莫兰迪底 */
      '<path d="M24 39.2 C24 39.2 5.5 27.6 5.5 14.8 C5.5 8.6 10.3 4.2 16.0 4.2 C19.7 4.2 22.6 6.2 24 8.8 C25.4 6.2 28.3 4.2 32.0 4.2 C37.7 4.2 42.5 8.6 42.5 14.8 C42.5 27.6 24 39.2 24 39.2 Z" fill="rgba(248, 240, 238, 0.36)"/>' +
      /* 液面填充裁剪组 */
      '<g clip-path="url(#rr-sooth-heart-clip)">' +
        '<g class="rr-sooth-wave-level" style="transform: translateY(42px);">' +
          '<path class="rr-sooth-wave-back" d="M-48 4 Q-36 0 -24 4 T0 4 T24 4 T48 4 T72 4 T96 4 L96 52 L-48 52 Z" fill="rgba(232, 200, 198, 0.62)"/>' +
          '<path class="rr-sooth-wave-front" d="M-48 5 Q-36 9 -24 5 T0 5 T24 5 T48 5 T72 5 T96 5 L96 52 L-48 52 Z" fill="url(#rr-sooth-morandi-grad)"/>' +
        '</g>' +
      '</g>' +
      /* 莫兰迪柔粉外描边 + 左上轻柔高光 */
      '<path d="M24 39.2 C24 39.2 5.5 27.6 5.5 14.8 C5.5 8.6 10.3 4.2 16.0 4.2 C19.7 4.2 22.6 6.2 24 8.8 C25.4 6.2 28.3 4.2 32.0 4.2 C37.7 4.2 42.5 8.6 42.5 14.8 C42.5 27.6 24 39.2 24 39.2 Z" fill="none" stroke="#C8A2A0" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M12.2 11.4 C10.8 12.8 10.4 14.8 10.8 16.8" fill="none" stroke="rgba(255, 250, 248, 0.68)" stroke-width="1.8" stroke-linecap="round"/>' +
    '</svg>';

  var MINI_HEART_SVG =
    '<svg viewBox="0 0 20 18" width="12" height="11" aria-hidden="true">' +
      '<path d="M10 16.5 S2 11.5 2 6.2 C2 3.5 4.1 1.6 6.6 1.6 C8.2 1.6 9.4 2.5 10 3.6 C10.6 2.5 11.8 1.6 13.4 1.6 C15.9 1.6 18 3.5 18 6.2 C18 11.5 10 16.5 10 16.5 Z" fill="#CFA1A0"/>' +
    '</svg>';

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function ensureSootheInventory(save) {
    if (!save) return { sooth_hand: 0, sooth_kerchief: 0 };
    if (global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.ensureSootheInventory === 'function') {
      return global.RongrongWorldWorkData.ensureSootheInventory(save);
    }
    if (!save.sootheInventory || typeof save.sootheInventory !== 'object') {
      save.sootheInventory = { sooth_hand: 5, sooth_kerchief: 2 };
    }
    return save.sootheInventory;
  }

  // ==================== 离屏 Canvas 精准裁切（带 2688x1512 CSS 回退） ====================
  function computeCssCropStyle(tool) {
    var c = tool.crop;
    var box = Math.max(c.w, c.h) * 1.08;
    var cx = c.x + c.w / 2;
    var cy = c.y + c.h / 2;
    var sizeW = (SRC_W / box) * 100;
    var sizeH = (SRC_H / box) * 100;
    var denomX = Math.max(1, SRC_W - box);
    var denomY = Math.max(1, SRC_H - box);
    var posX = Math.max(0, Math.min(100, ((cx - box / 2) / denomX) * 100));
    var posY = Math.max(0, Math.min(100, ((cy - box / 2) / denomY) * 100));
    return (
      'background-image:url(\'' + tool.imageUrl + '\');' +
      'background-size:' + sizeW.toFixed(1) + '% ' + sizeH.toFixed(1) + '%;' +
      'background-position:' + posX.toFixed(2) + '% ' + posY.toFixed(2) + '%;'
    );
  }

  function requestCroppedToolUrl(tool, onReady) {
    if (!tool) return;
    var cached = _cropCache[tool.id];
    if (cached && cached.status === 'done') {
      if (onReady) onReady(cached.dataUrl);
      return;
    }
    if (cached && cached.status === 'loading') {
      if (onReady) cached.callbacks.push(onReady);
      return;
    }
    if (cached && cached.status === 'fallback') return;

    var entry = { status: 'loading', dataUrl: null, callbacks: onReady ? [onReady] : [] };
    _cropCache[tool.id] = entry;

    var img = new Image();
    img.onload = function () {
      try {
        var c = tool.crop;
        var outSize = 160;
        var canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        var ctx = canvas.getContext('2d');
        var pad = 8;
        var avail = outSize - pad * 2;
        var ratio = Math.min(avail / c.w, avail / c.h);
        var dw = c.w * ratio;
        var dh = c.h * ratio;
        var dx = (outSize - dw) / 2;
        var dy = (outSize - dh) / 2;
        ctx.drawImage(img, c.x, c.y, c.w, c.h, dx, dy, dw, dh);
        var dataUrl = canvas.toDataURL('image/png');
        entry.status = 'done';
        entry.dataUrl = dataUrl;
        entry.callbacks.forEach(function (cb) { cb(dataUrl); });
        entry.callbacks = [];
      } catch (e) {
        entry.status = 'fallback';
        entry.callbacks = [];
      }
    };
    img.onerror = function () {
      entry.status = 'fallback';
      entry.callbacks = [];
    };
    img.src = tool.imageUrl;
  }

  function applyToolSpriteToEl(el, tool) {
    if (!el || !tool) return;
    var cached = _cropCache[tool.id];
    if (cached && cached.status === 'done' && cached.dataUrl) {
      el.style.backgroundImage = 'url("' + cached.dataUrl + '")';
      el.style.backgroundSize = 'contain';
      el.style.backgroundPosition = 'center';
      return;
    }
    el.setAttribute('style', computeCssCropStyle(tool));
    requestCroppedToolUrl(tool, function (dataUrl) {
      if (!el.isConnected) return;
      el.style.backgroundImage = 'url("' + dataUrl + '")';
      el.style.backgroundSize = 'contain';
      el.style.backgroundPosition = 'center';
    });
  }

  // ==================== WebAudio 轻柔安抚音效 ====================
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

  function playSoftRubSfx(progressRatio) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      var baseFreq = 290 + progressRatio * 180;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.038, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch (e) { /* ignore */ }
  }

  function playHeartFullSfx() {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      // 柔和温暖莫兰迪竖琴和弦 C5 - E5 - G5 - B5
      [523.25, 659.25, 783.99, 987.77].forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        var t = now + i * 0.075;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.10, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.58);
      });
    } catch (e) { /* ignore */ }
  }

  // ==================== 样式注入（严禁使用 -overlay 类名） ====================
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + ROOT_ID + ' {',
      '  position: fixed; inset: 0; z-index: 9520;',
      '  display: block !important; visibility: visible !important;',
      '  pointer-events: none; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '}',
      '.rr-sooth-hud {',
      '  position: fixed; left: 12px; top: max(12px, env(safe-area-inset-top));',
      '  z-index: 9560; pointer-events: none;',
      '  animation: rrSoothFadeDown 0.24s cubic-bezier(0.22, 1.15, 0.36, 1);',
      '}',
      '@keyframes rrSoothFadeDown { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }',
      '.rr-sooth-back-btn {',
      '  pointer-events: auto; width: 36px; height: 36px; padding: 0;',
      '  border: none; background: transparent; cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '}',
      '.rr-sooth-back-btn:active { transform: scale(0.91); }',
      '.rr-sooth-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 宠物头顶莫兰迪温和爱心 */
      '.rr-sooth-heart-wrap {',
      '  position: fixed; z-index: 9555; pointer-events: none;',
      '  transform: translate(-50%, -100%);',
      '  display: flex; align-items: center; justify-content: center;',
      '  filter: drop-shadow(0 3px 8px rgba(132, 86, 86, 0.26));',
      '  animation: rrSoothHeartIn 0.26s ease-out;',
      '}',
      '@keyframes rrSoothHeartIn { from { opacity: 0; transform: translate(-50%, -84%) scale(0.84); } to { opacity: 1; transform: translate(-50%, -100%) scale(1); } }',
      '.rr-sooth-heart-wrap.is-rubbing .rr-sooth-heart-svg {',
      '  transform: scale(1.06); transition: transform 0.18s ease;',
      '}',
      '.rr-sooth-heart-wrap.is-full .rr-sooth-heart-svg {',
      '  animation: rrSoothHeartFullPulse 0.68s cubic-bezier(0.22, 1.45, 0.36, 1);',
      '  filter: drop-shadow(0 0 14px rgba(214, 158, 158, 0.9));',
      '}',
      '@keyframes rrSoothHeartFullPulse {',
      '  0% { transform: scale(1); }',
      '  35% { transform: scale(1.28); }',
      '  65% { transform: scale(0.96); }',
      '  100% { transform: scale(1.05); }',
      '}',
      '.rr-sooth-wave-level { transition: transform 0.14s ease-out; }',
      '.rr-sooth-wave-front { animation: rrSoothWaveSlide 2.6s linear infinite; }',
      '.rr-sooth-wave-back { animation: rrSoothWaveSlideRev 3.4s linear infinite; }',
      '@keyframes rrSoothWaveSlide { from { transform: translateX(0); } to { transform: translateX(48px); } }',
      '@keyframes rrSoothWaveSlideRev { from { transform: translateX(0); } to { transform: translateX(-48px); } }',
      /* 回满光环与轻盈微粒 */
      '.rr-sooth-full-ring {',
      '  position: absolute; inset: -4px; border-radius: 50%; pointer-events: none;',
      '  border: 2px solid rgba(215, 169, 166, 0.85); opacity: 0;',
      '}',
      '.rr-sooth-heart-wrap.is-full .rr-sooth-full-ring {',
      '  animation: rrSoothRingExpand 0.72s ease-out forwards;',
      '}',
      '@keyframes rrSoothRingExpand {',
      '  0% { transform: scale(0.7); opacity: 0.9; }',
      '  100% { transform: scale(1.95); opacity: 0; }',
      '}',
      '.rr-sooth-particle {',
      '  position: fixed; z-index: 9600; pointer-events: none;',
      '  transform: translate(-50%, -50%);',
      '  animation: rrSoothParticleFloat 0.95s ease-out forwards;',
      '}',
      '@keyframes rrSoothParticleFloat {',
      '  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.5); }',
      '  25% { opacity: 0.92; transform: translate(calc(-50% + var(--px, 0px) * 0.4), calc(-50% + var(--py, -26px) * 0.4)) scale(1); }',
      '  100% { opacity: 0; transform: translate(calc(-50% + var(--px, 0px)), calc(-50% + var(--py, -40px))) scale(0.75); }',
      '}',
      /* 顶部克制回满提示条 */
      '.rr-sooth-banner {',
      '  position: fixed; left: 50%; top: 58px; transform: translate(-50%, -8px) scale(0.94);',
      '  z-index: 9590; pointer-events: none; opacity: 0;',
      '  padding: 6px 15px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(154, 108, 110, 0.92); border: 1px solid rgba(246, 224, 222, 0.85);',
      '  color: #FFFBF9; font-size: 12px; font-weight: 800; letter-spacing: 0.4px;',
      '  box-shadow: 0 8px 20px rgba(84, 48, 50, 0.35);',
      '  transition: opacity 0.24s ease, transform 0.28s cubic-bezier(0.22, 1.25, 0.36, 1);',
      '}',
      '.rr-sooth-banner.show { opacity: 1; transform: translate(-50%, 0) scale(1); }',
      /* 底部暖橙红托盘（与喂食布局保持一致） */
      '.rr-sooth-tray {',
      '  position: fixed; left: 0; right: 0; bottom: 0; z-index: 9550;',
      '  height: calc(102px + env(safe-area-inset-bottom, 0px));',
      '  padding-bottom: env(safe-area-inset-bottom, 0px);',
      '  pointer-events: auto; box-sizing: border-box;',
      '  background:',
      '    repeating-linear-gradient(45deg, rgba(255, 224, 178, 0.06) 0 12px, transparent 12px 24px),',
      '    repeating-linear-gradient(-45deg, rgba(130, 32, 10, 0.08) 0 12px, transparent 12px 24px),',
      '    linear-gradient(180deg, #E66D3E 0%, #D5542B 52%, #BC421F 100%);',
      '  border-top: 2.5px solid #F6C27D;',
      '  box-shadow: 0 -8px 24px rgba(36, 14, 6, 0.42), inset 0 2px 0 rgba(255, 238, 204, 0.45);',
      '  animation: rrSoothSlideUp 0.3s cubic-bezier(0.22, 1.12, 0.36, 1);',
      '}',
      '@keyframes rrSoothSlideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }',
      '.rr-sooth-scroll {',
      '  height: 100%; display: flex; align-items: flex-end; gap: 14px;',
      '  padding: 0 98px 8px 18px; overflow-x: auto; overflow-y: visible;',
      '  scrollbar-width: none; box-sizing: border-box;',
      '}',
      '.rr-sooth-scroll::-webkit-scrollbar { display: none; }',
      '.rr-sooth-card {',
      '  position: relative; flex: 0 0 74px; height: 92px;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: flex-end;',
      '  cursor: grab; touch-action: none; -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.14s ease;',
      '}',
      '.rr-sooth-card:active { transform: scale(0.95); }',
      '.rr-sooth-card.is-empty { opacity: 0.42; filter: grayscale(0.75); cursor: not-allowed; }',
      '.rr-sooth-card-icon-wrap {',
      '  position: relative; width: 64px; height: 64px; margin-bottom: 2px;',
      '  border-radius: 12px;',
      '  background: radial-gradient(circle at 50% 62%, rgba(255, 244, 218, 0.32), rgba(255, 244, 218, 0) 72%);',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-sooth-sprite {',
      '  width: 60px; height: 60px; background-repeat: no-repeat;',
      '  filter: drop-shadow(0 4px 6px rgba(42, 16, 6, 0.45)); pointer-events: none;',
      '}',
      '.rr-sooth-qty {',
      '  position: absolute; right: -2px; top: -4px; z-index: 5; pointer-events: none;',
      '  color: #FFFFFF; font-size: 16px; font-weight: 900; line-height: 1;',
      '  font-family: system-ui, -apple-system, "PingFang SC", sans-serif;',
      '  text-shadow: -1.5px -1.5px 0 #3B1F12, 1.5px -1.5px 0 #3B1F12, -1.5px 1.5px 0 #3B1F12, 1.5px 1.5px 0 #3B1F12, 0 2px 4px rgba(0,0,0,0.45);',
      '}',
      '.rr-sooth-hex-wrap {',
      '  position: absolute; left: -3px; bottom: -2px; z-index: 5; pointer-events: none;',
      '  filter: drop-shadow(0 2px 3px rgba(34, 14, 6, 0.45));',
      '}',
      '.rr-sooth-name {',
      '  font-size: 12.5px; font-weight: 900; color: #FFFFFF; line-height: 1.15;',
      '  white-space: nowrap; letter-spacing: 0.4px; pointer-events: none;',
      '  text-shadow: -1.4px -1.4px 0 #472110, 1.4px -1.4px 0 #472110, -1.4px 1.4px 0 #472110, 1.4px 1.4px 0 #472110, 0 2px 3px rgba(0,0,0,0.45);',
      '}',
      /* 右下角祥云底座 + 六边形「全部」 */
      '.rr-sooth-all-wrap {',
      '  position: absolute; right: 0; bottom: env(safe-area-inset-bottom, 0px); z-index: 12;',
      '  width: 90px; height: 86px; pointer-events: auto;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-sooth-all-pedestal {',
      '  position: absolute; right: 0; bottom: 0; width: 92px; height: 74px;',
      '  border-radius: 26px 0 0 0;',
      '  background: linear-gradient(135deg, #8F321B 0%, #6D2111 100%);',
      '  border-top: 2px solid #E9B56F; border-left: 2px solid #E9B56F;',
      '  box-shadow: -6px -4px 14px rgba(34, 10, 4, 0.42);',
      '}',
      '.rr-sooth-all-btn {',
      '  position: relative; z-index: 2; border: none; background: transparent; padding: 0;',
      '  cursor: pointer; margin-top: 4px; margin-left: 4px;',
      '  filter: drop-shadow(0 4px 8px rgba(32, 12, 6, 0.48));',
      '  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-sooth-all-btn:active { transform: scale(0.92); }',
      /* 「全部」安抚物品抽屉 */
      '.rr-sooth-drawer {',
      '  position: fixed; left: 10px; right: 10px;',
      '  bottom: calc(110px + env(safe-area-inset-bottom, 0px));',
      '  z-index: 9545; pointer-events: none; opacity: 0;',
      '  border-radius: 16px; padding: 10px 12px 12px; box-sizing: border-box;',
      '  background: linear-gradient(180deg, rgba(64, 34, 22, 0.94), rgba(44, 22, 14, 0.96));',
      '  border: 1.5px solid rgba(245, 200, 132, 0.72);',
      '  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.48); backdrop-filter: blur(6px);',
      '  transform: translateY(12px) scale(0.97);',
      '  transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1.15, 0.36, 1);',
      '}',
      '.rr-sooth-drawer.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }',
      '.rr-sooth-drawer.dimmed { opacity: 0.12; pointer-events: none; }',
      '.rr-sooth-drawer-title {',
      '  font-size: 11.5px; font-weight: 800; color: #F7DEC0; margin-bottom: 8px;',
      '  display: flex; align-items: center; justify-content: space-between;',
      '}',
      '.rr-sooth-drawer-grid {',
      '  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;',
      '}',
      '.rr-sooth-drawer-item {',
      '  position: relative; padding: 8px 10px; border-radius: 12px;',
      '  background: rgba(255, 244, 224, 0.09); border: 1px solid rgba(245, 204, 142, 0.28);',
      '  display: flex; align-items: center; gap: 10px; cursor: grab; touch-action: none;',
      '}',
      '.rr-sooth-drawer-item.is-empty { opacity: 0.42; filter: grayscale(0.75); cursor: not-allowed; }',
      '.rr-sooth-drawer-item .rr-sooth-sprite { width: 48px; height: 48px; flex-shrink: 0; }',
      '.rr-sooth-drawer-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
      '.rr-sooth-drawer-sub { font-size: 10.5px; color: rgba(255, 232, 198, 0.78); }',
      /* 拖拽跟手精灵 */
      '.rr-sooth-ghost {',
      '  position: fixed; z-index: 9650; width: 76px; height: 76px; pointer-events: none;',
      '  transform: translate(-50%, -50%) scale(1.05);',
      '  transition: transform 0.08s linear;',
      '}',
      '.rr-sooth-ghost .rr-sooth-sprite { width: 100%; height: 100%; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ==================== 爱心定位与进度渲染 ====================
  function getPetTargetRect() {
    if (_opts && typeof _opts.getPetRect === 'function') {
      var r = _opts.getPetRect();
      if (r && r.width > 0 && r.height > 0) return r;
    }
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 844;
    return { left: vw * 0.35, right: vw * 0.65, top: vh * 0.30, bottom: vh * 0.56, width: vw * 0.3, height: vh * 0.26 };
  }

  function isPointInPetZone(x, y) {
    var r = getPetTargetRect();
    var pad = 26;
    return x >= (r.left - pad) && x <= (r.right + pad) && y >= (r.top - pad) && y <= (r.bottom + pad);
  }

  function positionHeartAbovePet() {
    if (!_heartWrapEl) return;
    var r = getPetTargetRect();
    var cx = r.left + r.width / 2;
    var topY = Math.max(54, r.top - 10);
    _heartWrapEl.style.left = cx.toFixed(1) + 'px';
    _heartWrapEl.style.top = topY.toFixed(1) + 'px';
  }

  function startHeartTracking(durationMs) {
    if (_trackRafId) global.cancelAnimationFrame(_trackRafId);
    var start = performance.now();
    var dur = durationMs || 520;
    function tick(now) {
      if (!_isOpen || !_heartWrapEl) { _trackRafId = 0; return; }
      positionHeartAbovePet();
      if (now - start < dur) {
        _trackRafId = global.requestAnimationFrame(tick);
      } else {
        _trackRafId = 0;
      }
    }
    _trackRafId = global.requestAnimationFrame(tick);
  }

  function renderHeartFill() {
    if (!_waveGroupEl) return;
    var pct = Math.max(0, Math.min(100, _progress));
    // SVG viewBox 高度 44，爱心液面区间 y=42 (空) -> y=-2 (满)
    var ty = 42 - (pct / 100) * 44;
    _waveGroupEl.style.transform = 'translateY(' + ty.toFixed(2) + 'px)';
  }

  function showBanner(text) {
    if (!_rootEl) return;
    var el = _rootEl.querySelector('.rr-sooth-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    if (_bannerTimer) clearTimeout(_bannerTimer);
    _bannerTimer = setTimeout(function () {
      if (el) el.classList.remove('show');
    }, 2200);
  }

  function spawnMorandiParticle(x, y, vx, vy) {
    if (!_rootEl) return;
    var el = document.createElement('div');
    el.className = 'rr-sooth-particle';
    el.style.left = x.toFixed(1) + 'px';
    el.style.top = y.toFixed(1) + 'px';
    el.style.setProperty('--px', (vx || 0).toFixed(1) + 'px');
    el.style.setProperty('--py', (vy || -34).toFixed(1) + 'px');
    el.innerHTML = MINI_HEART_SVG;
    _rootEl.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 980);
  }

  function setSway(active) {
    if (_swayStopTimer) {
      clearTimeout(_swayStopTimer);
      _swayStopTimer = null;
    }
    if (active) {
      if (!_swayActive) {
        _swayActive = true;
        if (_heartWrapEl) _heartWrapEl.classList.add('is-rubbing');
        if (_opts && typeof _opts.onPetSway === 'function') _opts.onPetSway(true);
      }
      _swayStopTimer = setTimeout(function () {
        setSway(false);
      }, 260);
    } else if (_swayActive) {
      _swayActive = false;
      if (_heartWrapEl) _heartWrapEl.classList.remove('is-rubbing');
      if (_opts && typeof _opts.onPetSway === 'function') _opts.onPetSway(false);
    }
  }

  function recordSootheCompletion(tool) {
    var save = getSave();
    if (!save || !_opts || !_opts.uid) return;
    var inv = ensureSootheInventory(save);
    if (tool && tool.id) {
      inv[tool.id] = Math.max(0, Math.floor(Number(inv[tool.id]) || 0) - 1);
    }
    if (!save.petMeta || typeof save.petMeta !== 'object') save.petMeta = {};
    var uid = _opts.uid;
    var cur = save.petMeta[uid];
    if (!cur || typeof cur !== 'object') {
      cur = { stage: 1, level: 1, exp: 0, stars: 1, affection: 10, mood: 100, likeText: '待解锁' };
      save.petMeta[uid] = cur;
    }
    var affGain = (tool && tool.affectionGain) || 5;
    var moodGain = (tool && tool.moodGain) || 25;
    cur.sootheCount = Math.max(0, Math.floor(Number(cur.sootheCount) || 0)) + 1;
    cur.lastSoothedAt = Date.now();
    cur.affection = Math.min(999, (typeof cur.affection === 'number' ? cur.affection : 10) + affGain);
    cur.mood = Math.min(100, (typeof cur.mood === 'number' ? cur.mood : 80) + moodGain);
    if (!Array.isArray(cur.soothedTools)) cur.soothedTools = [];
    if (tool && cur.soothedTools.indexOf(tool.name) < 0) cur.soothedTools.push(tool.name);

    if (typeof _opts.onPersist === 'function') _opts.onPersist();
    renderTray();
    if (_drawerOpen) renderDrawer();
  }

  function triggerHeartFull(tool) {
    _roundCompleted = true;
    _progress = 100;
    renderHeartFill();
    setSway(false);

    if (_heartWrapEl) {
      _heartWrapEl.classList.remove('is-full');
      void _heartWrapEl.offsetWidth;
      _heartWrapEl.classList.add('is-full');

      var hr = _heartWrapEl.getBoundingClientRect();
      var cx = hr.left + hr.width / 2;
      var cy = hr.top + hr.height / 2;
      var angles = [-145, -110, -70, -35, 160, 20];
      angles.forEach(function (deg) {
        var rad = (deg * Math.PI) / 180;
        var dist = 34 + Math.random() * 18;
        spawnMorandiParticle(cx, cy, Math.cos(rad) * dist, Math.sin(rad) * dist - 10);
      });
    }

    if (_opts && typeof _opts.onPetComplete === 'function') _opts.onPetComplete();
    playHeartFullSfx();
    recordSootheCompletion(tool);
    var mGain = (tool && tool.moodGain) || 25;
    var aGain = (tool && tool.affectionGain) || 5;
    showBanner('安抚完成 · 心情+' + mGain + ' 好感+' + aGain);
  }

  // ==================== 拖拽连续抚摸手势 ====================
  function bindToolDrag(cardEl, tool, fromDrawer) {
    cardEl.addEventListener('pointerdown', function (ev) {
      var save = getSave();
      var inv = ensureSootheInventory(save);
      if ((inv[tool.id] || 0) <= 0) {
        showBanner('「' + tool.name + '」已用完，可前往美绒苑打工获取');
        return;
      }
      if (_dragState) return;
      ev.preventDefault();

      // 若上一轮已满心，重新拿起道具时自动重置为空心开始新一轮安抚
      if (_roundCompleted) {
        _roundCompleted = false;
        _progress = 0;
        if (_heartWrapEl) _heartWrapEl.classList.remove('is-full');
        renderHeartFill();
      }

      var pointerId = ev.pointerId;
      var isTouch = ev.pointerType === 'touch';
      var lastX = ev.clientX;
      var lastY = ev.clientY;
      var ghostEl = null;

      _dragState = { tool: tool, pointerId: pointerId };
      if (fromDrawer) {
        var dr = _rootEl && _rootEl.querySelector('.rr-sooth-drawer');
        if (dr) dr.classList.add('dimmed');
      }

      ghostEl = document.createElement('div');
      ghostEl.className = 'rr-sooth-ghost';
      var sp = document.createElement('div');
      sp.className = 'rr-sooth-sprite';
      applyToolSpriteToEl(sp, tool);
      ghostEl.appendChild(sp);
      ghostEl.style.left = ev.clientX + 'px';
      ghostEl.style.top = (ev.clientY - (isTouch ? 26 : 6)) + 'px';
      document.body.appendChild(ghostEl);

      function onMove(moveEv) {
        if (moveEv.pointerId !== pointerId || !ghostEl) return;
        moveEv.preventDefault();

        var gx = moveEv.clientX;
        var gy = moveEv.clientY - (isTouch ? 26 : 6);
        var dx = moveEv.clientX - lastX;
        var dy = moveEv.clientY - lastY;
        lastX = moveEv.clientX;
        lastY = moveEv.clientY;

        var tilt = Math.max(-15, Math.min(15, dx * 0.55));
        ghostEl.style.left = gx + 'px';
        ghostEl.style.top = gy + 'px';
        ghostEl.style.transform = 'translate(-50%, -50%) scale(1.08) rotate(' + tilt.toFixed(1) + 'deg)';

        if (isPointInPetZone(gx, gy) && !_roundCompleted) {
          var dist = Math.hypot(dx, dy);
          if (dist >= 1.2) {
            var effDist = Math.min(34, dist);
            _progress = Math.min(100, _progress + effDist * PROGRESS_PER_PX * tool.speed);
            renderHeartFill();
            setSway(true);

            var now = performance.now();
            if (now - _lastSparkleTs > 180) {
              _lastSparkleTs = now;
              spawnMorandiParticle(gx + (Math.random() - 0.5) * 26, gy - 8, (Math.random() - 0.5) * 24, -28 - Math.random() * 14);
            }
            if (now - _lastBrushSfxTs > 250) {
              _lastBrushSfxTs = now;
              playSoftRubSfx(_progress / 100);
            }

            if (_progress >= 100) {
              triggerHeartFull(tool);
            }
          }
        } else {
          setSway(false);
        }
      }

      function onEnd(endEv) {
        if (endEv.pointerId !== pointerId) return;
        global.removeEventListener('pointermove', onMove, { passive: false });
        global.removeEventListener('pointerup', onEnd);
        global.removeEventListener('pointercancel', onEnd);

        setSway(false);
        _dragState = null;

        if (fromDrawer) {
          var dr = _rootEl && _rootEl.querySelector('.rr-sooth-drawer');
          if (dr) dr.classList.remove('dimmed');
        }
        if (ghostEl) {
          var ref = ghostEl;
          ghostEl = null;
          ref.style.transition = 'transform 0.16s ease, opacity 0.16s ease';
          ref.style.transform = 'translate(-50%, -50%) scale(0.55)';
          ref.style.opacity = '0';
          setTimeout(function () { if (ref.parentNode) ref.remove(); }, 170);
        }
      }

      global.addEventListener('pointermove', onMove, { passive: false });
      global.addEventListener('pointerup', onEnd);
      global.addEventListener('pointercancel', onEnd);
    });
  }

  // ==================== 底栏与「全部」抽屉渲染 ====================
  function renderTray() {
    if (!_rootEl) return;
    var scrollEl = _rootEl.querySelector('.rr-sooth-scroll');
    if (!scrollEl) return;
    var inv = ensureSootheInventory(getSave());
    scrollEl.innerHTML = '';

    SOOTH_TOOLS.forEach(function (tool) {
      var qty = inv[tool.id] || 0;
      var card = document.createElement('div');
      card.className = 'rr-sooth-card' + (qty <= 0 ? ' is-empty' : '');
      card.dataset.toolId = tool.id;
      card.innerHTML =
        '<div class="rr-sooth-card-icon-wrap">' +
          '<div class="rr-sooth-sprite"></div>' +
          '<div class="rr-sooth-qty">×' + qty + '</div>' +
          '<div class="rr-sooth-hex-wrap">' + hexTierSvg(tool.tier) + '</div>' +
        '</div>' +
        '<div class="rr-sooth-name">' + tool.name + '</div>';

      applyToolSpriteToEl(card.querySelector('.rr-sooth-sprite'), tool);
      bindToolDrag(card, tool, false);
      scrollEl.appendChild(card);
    });
  }

  function renderDrawer() {
    if (!_rootEl) return;
    var grid = _rootEl.querySelector('.rr-sooth-drawer-grid');
    if (!grid) return;
    var inv = ensureSootheInventory(getSave());
    grid.innerHTML = '';

    SOOTH_TOOLS.forEach(function (tool) {
      var qty = inv[tool.id] || 0;
      var item = document.createElement('div');
      item.className = 'rr-sooth-drawer-item' + (qty <= 0 ? ' is-empty' : '');
      item.innerHTML =
        '<div class="rr-sooth-sprite"></div>' +
        '<div class="rr-sooth-drawer-meta">' +
          '<div class="rr-sooth-name">' + tool.name + '（×' + qty + '）</div>' +
          '<div class="rr-sooth-drawer-sub">' + tool.speedLabel + '</div>' +
        '</div>';

      applyToolSpriteToEl(item.querySelector('.rr-sooth-sprite'), tool);
      bindToolDrag(item, tool, true);
      grid.appendChild(item);
    });
  }

  function toggleDrawer(forceState) {
    _drawerOpen = typeof forceState === 'boolean' ? forceState : !_drawerOpen;
    var drawer = _rootEl && _rootEl.querySelector('.rr-sooth-drawer');
    if (!drawer) return;
    if (_drawerOpen) {
      renderDrawer();
      drawer.classList.add('open');
    } else {
      drawer.classList.remove('open');
    }
  }

  // ==================== 生命周期：打开 / 关闭 ====================
  function open(options) {
    if (!options || !options.uid) return;
    if (_isOpen) close(true);

    ensureStyles();
    _opts = options;
    _isOpen = true;
    _drawerOpen = false;
    _progress = 0;
    _roundCompleted = false;
    _dragState = null;
    _swayActive = false;

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML =
      '<div class="rr-sooth-hud">' +
        '<button type="button" class="rr-sooth-back-btn" id="rr-sooth-exit-btn" aria-label="返回"><img src="' + encodeAssetPath('通用图标/返回按钮.png') + '" alt="返回" /></button>' +
      '</div>' +
      '<div class="rr-sooth-heart-wrap">' +
        '<div class="rr-sooth-full-ring"></div>' +
        MORANDI_HEART_SVG +
      '</div>' +
      '<div class="rr-sooth-banner"></div>' +
      '<div class="rr-sooth-drawer">' +
        '<div class="rr-sooth-drawer-title"><span>全部安抚物品</span><span style="opacity:0.72;font-weight:600;">按住拖至宠物轻抚</span></div>' +
        '<div class="rr-sooth-drawer-grid"></div>' +
      '</div>' +
      '<div class="rr-sooth-tray">' +
        '<div class="rr-sooth-scroll"></div>' +
        '<div class="rr-sooth-all-wrap">' +
          '<div class="rr-sooth-all-pedestal"></div>' +
          '<button type="button" class="rr-sooth-all-btn" aria-label="全部安抚物品">' + ALL_HEX_SVG + '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(root);
    _rootEl = root;
    _heartWrapEl = root.querySelector('.rr-sooth-heart-wrap');
    _waveGroupEl = root.querySelector('.rr-sooth-wave-level');

    root.querySelector('#rr-sooth-exit-btn').addEventListener('click', function () {
      close(false);
    });
    root.querySelector('.rr-sooth-all-btn').addEventListener('click', function () {
      toggleDrawer();
    });

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') {
        if (_drawerOpen) toggleDrawer(false);
        else close(false);
      }
    };
    global.addEventListener('keydown', _keyHandler);

    _resizeHandler = function () { positionHeartAbovePet(); };
    global.addEventListener('resize', _resizeHandler);

    renderHeartFill();
    positionHeartAbovePet();
    startHeartTracking(520);
    renderTray();
  }

  function close(silent) {
    if (!_isOpen) return;
    setSway(false);
    _isOpen = false;
    _drawerOpen = false;
    _dragState = null;

    if (_trackRafId) { global.cancelAnimationFrame(_trackRafId); _trackRafId = 0; }
    if (_bannerTimer) { clearTimeout(_bannerTimer); _bannerTimer = null; }
    if (_swayStopTimer) { clearTimeout(_swayStopTimer); _swayStopTimer = null; }
    if (_keyHandler) {
      global.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
    if (_resizeHandler) {
      global.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    document.querySelectorAll('.rr-sooth-ghost').forEach(function (n) { n.remove(); });
    if (_rootEl && _rootEl.parentNode) _rootEl.remove();
    _rootEl = null;
    _heartWrapEl = null;
    _waveGroupEl = null;

    var cb = _opts && _opts.onClose;
    _opts = null;
    if (!silent && typeof cb === 'function') cb();
  }

  var API = {
    version: '1.0.0',
    SOOTH_TOOLS: SOOTH_TOOLS,
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldSoothingEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

