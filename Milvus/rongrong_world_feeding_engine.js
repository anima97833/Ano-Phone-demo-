/**
 * 绒绒世界 · 主页面拖拽喂食与实时等级条独立引擎
 * (Milvus/rongrong_world_feeding_engine.js)
 * 职责：
 * 1. 仅由主页面庭院宠物半弧「喂食」按钮触发，不介入背包-宠物详情页入口
 * 2. 顶部悬浮实时 Lv.X 经验条 HUD + 升级演出 + 本命喜好解锁提示
 * 3. 底部暖橙红和风食物托盘（×N 描边角标 + 六边形档位徽章 + 右下角祥云六边形「全部」抽屉）
 * 4. Pointer Events 拖拽投喂状态机（兼容移动端横滑浏览与向上拖出投喂）+ 离屏精灵精准裁切
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-feeding-root';
  var STYLE_ID = 'rongrong-feeding-styles';
  var CANVAS_SIZE = 2048;

  var _isOpen = false;
  var _opts = null;
  var _rootEl = null;
  var _drawerOpen = false;
  var _drawerFilter = 'all'; // 'all' | 'owned' | 'liked'
  var _dragState = null;
  var _cropCache = {}; // foodId -> { status, dataUrl }
  var _audioCtx = null;
  var _keyHandler = null;
  var _resizeHandler = null;
  var _bannerTimer = null;
  var _bubbleTimer = null;
  var _dropRingEl = null;
  var _headLvEl = null;
  var _trackRafId = 0;

  var BACK_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M15 5l-7 7 7 7"/>' +
    '</svg>';

  var HEART_SVG =
    '<svg viewBox="0 0 20 20" width="11" height="11" fill="#FDE047" stroke="#8C4212" stroke-width="1.5">' +
      '<path d="M10 17.2s-6.2-3.9-7.6-7.6C1.4 7 2.8 4.4 5.4 4.1c1.6-.2 3.1.6 4.6 2.1 1.5-1.5 3-2.3 4.6-2.1 2.6.3 4 2.9 3 5.5-1.4 3.7-7.6 7.6-7.6 7.6z"/>' +
    '</svg>';

  var HEX_TIER_SVG = function (tier) {
    var fill = tier === 3 ? '#B4532A' : (tier === 2 ? '#9E6138' : '#8C6244');
    return (
      '<svg class="rr-feed-hex-svg" viewBox="0 0 36 40" width="24" height="26" aria-hidden="true">' +
        '<polygon points="18,2 34,11 34,29 18,38 2,29 2,11" fill="' + fill + '" stroke="#FFF5E2" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<text x="18" y="25.5" text-anchor="middle" fill="#FFFDF7" font-size="17" font-weight="900" font-family="system-ui, -apple-system, sans-serif">' + tier + '</text>' +
      '</svg>'
    );
  };

  var ALL_HEX_SVG =
    '<svg class="rr-feed-all-hex-svg" viewBox="0 0 64 72" width="54" height="60" aria-hidden="true">' +
      '<polygon points="32,3 60,19 60,53 32,69 4,53 4,19" fill="#E8C988" stroke="#9B672C" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<polygon points="32,8 55,21.5 55,50.5 32,64 9,50.5 9,21.5" fill="#F9EBC8" stroke="#C59852" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<text x="32" y="42" text-anchor="middle" fill="#3B2314" font-size="20" font-weight="900" letter-spacing="1">全部</text>' +
    '</svg>';

  function getFoodData() {
    return global.RongrongWorldFoodData || null;
  }

  function getPersonalityEngine() {
    return global.RongrongWorldPersonalityEngine || null;
  }

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function ensureInventory(save) {
    var fd = getFoodData();
    if (!save || !fd) return {};
    if (!save.foodInventory || typeof save.foodInventory !== 'object') {
      save.foodInventory = fd.createInitialInventory();
    }
    return save.foodInventory;
  }

  function getPetMeta(save, uid) {
    var fd = getFoodData();
    var m = (save && save.petMeta && save.petMeta[uid]) || {};
    var lv = Math.max(1, Math.min(fd ? fd.MAX_LEVEL : 10, Math.floor(Number(m.level) || 1)));
    var exp = Math.max(0, Math.floor(Number(m.exp) || 0));
    var stage = fd ? fd.getStageForLevel(lv) : (m.stage || 1);
    return {
      level: lv,
      exp: exp,
      stage: stage,
      nextExp: fd ? fd.getExpForNextLevel(lv) : 100,
      likedFoods: Array.isArray(m.likedFoods) ? m.likedFoods : [],
      likedFoodIds: Array.isArray(m.likedFoodIds) ? m.likedFoodIds : [],
      likeText: m.likeText || '待解锁'
    };
  }

  function resolvePersonality(save, uid) {
    var pe = getPersonalityEngine();
    if (pe && typeof pe.resolvePetPersonality === 'function') {
      return pe.resolvePetPersonality(save, uid);
    }
    return { typeId: 'eas_buddy', typeName: '温柔守护者', groupKey: 'easygoing', badgeBg: 'linear-gradient(135deg,#3F7A60,#6EB092)' };
  }

  // ==================== 离屏 Canvas 精准裁切（带 CSS 回退） ====================
  function computeCssCropStyle(food) {
    var c = food.crop || { x: 0, y: 0, w: CANVAS_SIZE, h: CANVAS_SIZE };
    var box = Math.max(c.w, c.h) * 1.08;
    var cx = c.x + c.w / 2;
    var cy = c.y + c.h / 2;
    var scalePct = (CANVAS_SIZE / box) * 100;
    var denom = Math.max(1, CANVAS_SIZE - box);
    var posX = Math.max(0, Math.min(100, ((cx - box / 2) / denom) * 100));
    var posY = Math.max(0, Math.min(100, ((cy - box / 2) / denom) * 100));
    return (
      'background-image:url(\'' + food.imageUrl + '\');' +
      'background-size:' + scalePct.toFixed(1) + '% ' + scalePct.toFixed(1) + '%;' +
      'background-position:' + posX.toFixed(2) + '% ' + posY.toFixed(2) + '%;'
    );
  }

  function requestCroppedFoodUrl(food, onReady) {
    if (!food) return;
    var cached = _cropCache[food.id];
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
    _cropCache[food.id] = entry;

    var img = new Image();
    img.onload = function () {
      try {
        var c = food.crop;
        var outSize = 160;
        var canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        var ctx = canvas.getContext('2d');
        var pad = 10;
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
    img.src = food.imageUrl;
  }

  function applyFoodSpriteToEl(el, food) {
    if (!el || !food) return;
    var cached = _cropCache[food.id];
    if (cached && cached.status === 'done' && cached.dataUrl) {
      el.style.backgroundImage = 'url("' + cached.dataUrl + '")';
      el.style.backgroundSize = 'contain';
      el.style.backgroundPosition = 'center';
      return;
    }
    // 先立即以精确 CSS 裁切显示，避免空白闪烁，再异步切换为无噪点离屏裁切缓存
    el.setAttribute('style', computeCssCropStyle(food));
    requestCroppedFoodUrl(food, function (dataUrl) {
      if (!el.isConnected) return;
      el.style.backgroundImage = 'url("' + dataUrl + '")';
      el.style.backgroundSize = 'contain';
      el.style.backgroundPosition = 'center';
    });
  }

  // ==================== WebAudio 轻音效 ====================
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

  function playFeedSfx(matchTier, leveledUp) {
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      // 轻巧咀嚼两声（啵-啵）
      [0, 0.09].forEach(function (offset, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx === 0 ? 340 : 420, now + offset);
        osc.frequency.exponentialRampToValueAtTime(160, now + offset + 0.06);
        gain.gain.setValueAtTime(0.14, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.08);
      });

      // 契合度反馈音
      var notes = matchTier === 'favorite'
        ? [523.25, 659.25, 783.99, 1046.5]
        : (matchTier === 'liked'
          ? [440, 554.37, 659.25]
          : (matchTier === 'disliked' ? [260, 210] : [392, 440]));

      notes.forEach(function (freq, i) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        var t = now + 0.16 + i * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(matchTier === 'favorite' ? 0.13 : 0.08, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.30);
      });

      if (leveledUp) {
        [659.25, 783.99, 1046.5, 1318.5].forEach(function (freq, i) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = 'triangle';
          var t = now + 0.42 + i * 0.07;
          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.40);
        });
      }
    } catch (e) { /* ignore */ }
  }

  // ==================== 样式注入（严格规避 -overlay 类名） ====================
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
      /* 顶部轻量返回按钮 */
      '.rr-feed-hud {',
      '  position: fixed; left: 12px; top: max(12px, env(safe-area-inset-top));',
      '  z-index: 9560; pointer-events: none;',
      '  animation: rrFeedSlideDown 0.24s cubic-bezier(0.22, 1.15, 0.36, 1);',
      '}',
      '@keyframes rrFeedSlideDown { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: translateY(0); } }',
      '.rr-feed-back-btn {',
      '  pointer-events: auto; width: 36px; height: 36px; padding: 0;',
      '  border: none; background: transparent; cursor: pointer;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));',
      '  -webkit-tap-highlight-color: transparent; transition: transform 0.14s ease;',
      '}',
      '.rr-feed-back-btn:active { transform: scale(0.91); }',
      '.rr-feed-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 角色头顶轻量等级标志 */
      '.rr-feed-head-lv {',
      '  position: fixed; z-index: 9555; pointer-events: none;',
      '  transform: translate(-50%, -100%);',
      '  display: inline-flex; align-items: center; gap: 6px;',
      '  padding: 3px 8px 3px 4px; border-radius: 999px;',
      '  background: rgba(38, 24, 16, 0.76); border: 1px solid rgba(248, 218, 160, 0.68);',
      '  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.30); backdrop-filter: blur(3px);',
      '  animation: rrFeedHeadIn 0.24s ease-out;',
      '}',
      '@keyframes rrFeedHeadIn { from { opacity: 0; transform: translate(-50%, -82%) scale(0.88); } to { opacity: 1; transform: translate(-50%, -100%) scale(1); } }',
      '.rr-feed-lv-badge {',
      '  padding: 1px 7px; border-radius: 999px; flex-shrink: 0;',
      '  background: linear-gradient(135deg, #F59E0B, #D97706);',
      '  color: #FFFDF5; font-size: 10.5px; font-weight: 900; letter-spacing: 0.3px;',
      '  line-height: 1.35; box-shadow: 0 1px 5px rgba(245, 158, 11, 0.45);',
      '  transition: transform 0.25s cubic-bezier(0.22, 1.5, 0.36, 1);',
      '}',
      '.rr-feed-lv-badge.pop { transform: scale(1.28); }',
      '.rr-feed-bar-track {',
      '  position: relative; width: 64px; height: 7px; border-radius: 999px; overflow: hidden;',
      '  background: rgba(255, 240, 212, 0.2); border: 1px solid rgba(248, 216, 160, 0.4);',
      '}',
      '.rr-feed-bar-glow {',
      '  position: absolute; left: 0; top: 0; bottom: 0; width: 0%; border-radius: 999px;',
      '  background: linear-gradient(90deg, #FDE047, #FFF7B2);',
      '  transition: width 0.22s ease-out;',
      '}',
      '.rr-feed-bar-fill {',
      '  position: absolute; left: 0; top: 0; bottom: 0; width: 0%; border-radius: 999px;',
      '  background: linear-gradient(90deg, #E87D2F 0%, #F5B041 55%, #FCD34D 100%);',
      '  box-shadow: 0 0 6px rgba(251, 191, 36, 0.55);',
      '  transition: width 0.46s cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      /* 喜好解锁 / 升级欢庆横幅 */
      '.rr-feed-banner {',
      '  position: fixed; left: 50%; top: 108px; transform: translate(-50%, -10px) scale(0.92);',
      '  z-index: 9590; pointer-events: none; opacity: 0;',
      '  padding: 7px 16px; border-radius: 999px; white-space: nowrap;',
      '  background: linear-gradient(135deg, rgba(186, 86, 24, 0.95), rgba(226, 134, 34, 0.96));',
      '  border: 1.5px solid #FFE8A3; color: #FFFDF5;',
      '  font-size: 12.5px; font-weight: 900; letter-spacing: 0.4px;',
      '  box-shadow: 0 10px 26px rgba(140, 56, 10, 0.52);',
      '  transition: opacity 0.24s ease, transform 0.3s cubic-bezier(0.22, 1.3, 0.36, 1);',
      '}',
      '.rr-feed-banner.show { opacity: 1; transform: translate(-50%, 0) scale(1); }',
      /* 宠物受食热区指示圈 */
      '.rr-feed-drop-ring {',
      '  position: fixed; z-index: 9530; pointer-events: none; opacity: 0;',
      '  border-radius: 50%; border: 2.5px dashed rgba(255, 232, 152, 0.92);',
      '  background: radial-gradient(circle, rgba(255, 226, 132, 0.22) 0%, rgba(255, 226, 132, 0) 70%);',
      '  transform: translate(-50%, -50%) scale(0.88);',
      '  transition: opacity 0.16s ease, transform 0.18s ease, border-color 0.16s ease;',
      '}',
      '.rr-feed-drop-ring.visible { opacity: 0.72; transform: translate(-50%, -50%) scale(1); }',
      '.rr-feed-drop-ring.hot {',
      '  opacity: 1; transform: translate(-50%, -50%) scale(1.1);',
      '  border-color: #FFF099;',
      '  box-shadow: 0 0 22px rgba(255, 214, 102, 0.65);',
      '}',
      '.rr-feed-drop-label {',
      '  position: absolute; left: 50%; bottom: -22px; transform: translateX(-50%);',
      '  padding: 2px 9px; border-radius: 999px; white-space: nowrap;',
      '  background: rgba(44, 28, 16, 0.88); border: 1px solid #F7D488;',
      '  color: #FFF5D6; font-size: 10.5px; font-weight: 800;',
      '}',
      /* 宠物上方反馈飘字与台词气泡 */
      '.rr-feed-float-exp {',
      '  position: fixed; z-index: 9610; pointer-events: none;',
      '  transform: translate(-50%, 0); font-weight: 900; font-size: 15px; white-space: nowrap;',
      '  text-shadow: 0 2px 6px rgba(28, 16, 8, 0.85), 0 0 2px #2B170A;',
      '  animation: rrFeedFloatUp 1.15s cubic-bezier(0.22, 1, 0.36, 1) forwards;',
      '}',
      '@keyframes rrFeedFloatUp {',
      '  0% { opacity: 0; transform: translate(-50%, 8px) scale(0.75); }',
      '  20% { opacity: 1; transform: translate(-50%, -14px) scale(1.08); }',
      '  80% { opacity: 1; transform: translate(-50%, -44px) scale(1); }',
      '  100% { opacity: 0; transform: translate(-50%, -62px) scale(0.95); }',
      '}',
      '.rr-feed-bubble {',
      '  position: fixed; z-index: 9585; pointer-events: none; max-width: 240px;',
      '  transform: translate(-50%, -100%); padding: 6px 12px; border-radius: 12px;',
      '  background: rgba(255, 250, 238, 0.95); border: 1.5px solid #D9A96A;',
      '  color: #4A301C; font-size: 11.5px; font-weight: 700; line-height: 1.4;',
      '  box-shadow: 0 8px 18px rgba(34, 20, 10, 0.28); text-align: center;',
      '  animation: rrFeedBubbleIn 0.24s cubic-bezier(0.22, 1.25, 0.36, 1);',
      '}',
      '@keyframes rrFeedBubbleIn { from { opacity: 0; transform: translate(-50%, -86%) scale(0.86); } to { opacity: 1; transform: translate(-50%, -100%) scale(1); } }',
      /* 底部暖橙红和风食物托盘（复刻参考图） */
      '.rr-feed-tray {',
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
      '  animation: rrFeedSlideUp 0.3s cubic-bezier(0.22, 1.12, 0.36, 1);',
      '}',
      '@keyframes rrFeedSlideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }',
      '.rr-feed-scroll {',
      '  height: 100%; display: flex; align-items: flex-end; gap: 10px;',
      '  padding: 0 98px 8px 14px; overflow-x: auto; overflow-y: visible;',
      '  -webkit-overflow-scrolling: touch; scrollbar-width: none; box-sizing: border-box;',
      '}',
      '.rr-feed-scroll::-webkit-scrollbar { display: none; }',
      '.rr-feed-card {',
      '  position: relative; flex: 0 0 74px; height: 92px;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: flex-end;',
      '  cursor: grab; touch-action: pan-x; -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.14s ease, opacity 0.2s ease;',
      '}',
      '.rr-feed-card:active { transform: scale(0.95); }',
      '.rr-feed-card.is-empty { opacity: 0.42; filter: grayscale(0.75); cursor: not-allowed; }',
      '.rr-feed-card-icon-wrap {',
      '  position: relative; width: 64px; height: 64px; margin-bottom: 2px;',
      '  border-radius: 12px;',
      '  background: radial-gradient(circle at 50% 62%, rgba(255, 244, 218, 0.32), rgba(255, 244, 218, 0) 72%);',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-feed-sprite {',
      '  width: 60px; height: 60px; background-repeat: no-repeat;',
      '  filter: drop-shadow(0 4px 6px rgba(42, 16, 6, 0.45)); pointer-events: none;',
      '}',
      '.rr-feed-qty {',
      '  position: absolute; right: -2px; top: -4px; z-index: 5; pointer-events: none;',
      '  color: #FFFFFF; font-size: 15px; font-weight: 900; line-height: 1;',
      '  font-family: system-ui, -apple-system, "PingFang SC", sans-serif;',
      '  text-shadow: -1.5px -1.5px 0 #3B1F12, 1.5px -1.5px 0 #3B1F12, -1.5px 1.5px 0 #3B1F12, 1.5px 1.5px 0 #3B1F12, 0 2px 4px rgba(0,0,0,0.45);',
      '}',
      '.rr-feed-hex-wrap {',
      '  position: absolute; left: -3px; bottom: -2px; z-index: 5; pointer-events: none;',
      '  filter: drop-shadow(0 2px 3px rgba(34, 14, 6, 0.45));',
      '}',
      '.rr-feed-fav-mark {',
      '  position: absolute; left: -2px; top: -3px; z-index: 6; pointer-events: none;',
      '  width: 17px; height: 17px; border-radius: 50%;',
      '  background: rgba(154, 52, 18, 0.92); border: 1px solid #FDE047;',
      '  display: flex; align-items: center; justify-content: center;',
      '  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);',
      '}',
      '.rr-feed-name {',
      '  font-size: 12.5px; font-weight: 900; color: #FFFFFF; line-height: 1.15;',
      '  white-space: nowrap; letter-spacing: 0.4px; pointer-events: none;',
      '  text-shadow: -1.4px -1.4px 0 #472110, 1.4px -1.4px 0 #472110, -1.4px 1.4px 0 #472110, 1.4px 1.4px 0 #472110, 0 2px 3px rgba(0,0,0,0.45);',
      '}',
      /* 右下角祥云暗红底座 + 六边形「全部」按钮 */
      '.rr-feed-all-wrap {',
      '  position: absolute; right: 0; bottom: env(safe-area-inset-bottom, 0px); z-index: 12;',
      '  width: 90px; height: 86px; pointer-events: auto;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-feed-all-pedestal {',
      '  position: absolute; right: 0; bottom: 0; width: 92px; height: 74px;',
      '  border-radius: 26px 0 0 0;',
      '  background: linear-gradient(135deg, #8F321B 0%, #6D2111 100%);',
      '  border-top: 2px solid #E9B56F; border-left: 2px solid #E9B56F;',
      '  box-shadow: -6px -4px 14px rgba(34, 10, 4, 0.42);',
      '}',
      '.rr-feed-all-btn {',
      '  position: relative; z-index: 2; border: none; background: transparent; padding: 0;',
      '  cursor: pointer; margin-top: 4px; margin-left: 4px;',
      '  filter: drop-shadow(0 4px 8px rgba(32, 12, 6, 0.48));',
      '  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-feed-all-btn:active { transform: scale(0.92); }',
      /* 「全部」食物总览抽屉 */
      '.rr-feed-drawer {',
      '  position: fixed; left: 10px; right: 10px;',
      '  bottom: calc(110px + env(safe-area-inset-bottom, 0px));',
      '  max-height: 46vh; z-index: 9545; pointer-events: auto;',
      '  border-radius: 16px; padding: 10px 10px 12px; box-sizing: border-box;',
      '  background: linear-gradient(180deg, rgba(64, 34, 22, 0.94), rgba(44, 22, 14, 0.96));',
      '  border: 1.5px solid rgba(245, 200, 132, 0.72);',
      '  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.48); backdrop-filter: blur(6px);',
      '  display: flex; flex-direction: column; gap: 8px;',
      '  opacity: 0; transform: translateY(14px) scale(0.97); pointer-events: none;',
      '  transition: opacity 0.2s ease, transform 0.24s cubic-bezier(0.22, 1.15, 0.36, 1);',
      '}',
      '.rr-feed-drawer.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }',
      '.rr-feed-drawer.dimmed { opacity: 0.15; pointer-events: none; }',
      '.rr-feed-drawer-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-shrink: 0;',
      '}',
      '.rr-feed-drawer-tabs { display: flex; gap: 6px; }',
      '.rr-feed-tab {',
      '  padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(245, 206, 146, 0.42);',
      '  background: rgba(255, 240, 214, 0.1); color: #F5DEC0; font-size: 11px; font-weight: 700;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-feed-tab.active {',
      '  background: linear-gradient(135deg, #E26938, #C94D24); border-color: #FCE09B; color: #FFFDF7;',
      '}',
      '.rr-feed-drawer-tip { font-size: 10px; color: rgba(255, 232, 196, 0.72); }',
      '.rr-feed-drawer-grid {',
      '  overflow-y: auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 8px; padding: 2px 2px 4px; scrollbar-width: none;',
      '}',
      '.rr-feed-drawer-grid::-webkit-scrollbar { display: none; }',
      '.rr-feed-drawer-item {',
      '  position: relative; padding: 6px 4px 5px; border-radius: 12px;',
      '  background: rgba(255, 244, 224, 0.08); border: 1px solid rgba(245, 204, 142, 0.25);',
      '  display: flex; flex-direction: column; align-items: center; gap: 2px;',
      '  cursor: grab; touch-action: none;',
      '}',
      '.rr-feed-drawer-item.is-empty { opacity: 0.4; filter: grayscale(0.75); cursor: not-allowed; }',
      '.rr-feed-drawer-item .rr-feed-sprite { width: 46px; height: 46px; }',
      '.rr-feed-drawer-item .rr-feed-name { font-size: 11px; }',
      '.rr-feed-drawer-item .rr-feed-qty { font-size: 12.5px; right: 4px; top: 3px; }',
      '.rr-feed-drawer-flavor { font-size: 9.5px; color: rgba(255, 230, 192, 0.72); }',
      /* 拖拽跟手食物幽灵 */
      '.rr-feed-ghost {',
      '  position: fixed; z-index: 9650; width: 72px; height: 72px; pointer-events: none;',
      '  transform: translate(-50%, -50%) scale(1.06);',
      '  transition: transform 0.14s ease;',
      '}',
      '.rr-feed-ghost.hot { transform: translate(-50%, -50%) scale(1.2) rotate(-6deg); }',
      '.rr-feed-ghost.suck {',
      '  transition: left 0.18s ease-in, top 0.18s ease-in, transform 0.18s ease-in, opacity 0.18s ease-in;',
      '  transform: translate(-50%, -50%) scale(0.18) rotate(18deg); opacity: 0;',
      '}',
      '.rr-feed-ghost .rr-feed-sprite { width: 100%; height: 100%; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ==================== 拖拽与命中检测 ====================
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
    var pad = 28;
    return x >= (r.left - pad) && x <= (r.right + pad) && y >= (r.top - pad) && y <= (r.bottom + pad);
  }

  function positionDropRing(visible, isHot) {
    if (!_dropRingEl) return;
    if (!visible) {
      _dropRingEl.classList.remove('visible', 'hot');
      return;
    }
    var r = getPetTargetRect();
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height * 0.52;
    var size = Math.max(96, Math.min(176, Math.max(r.width, r.height) * 1.15));
    _dropRingEl.style.left = cx.toFixed(1) + 'px';
    _dropRingEl.style.top = cy.toFixed(1) + 'px';
    _dropRingEl.style.width = size.toFixed(1) + 'px';
    _dropRingEl.style.height = size.toFixed(1) + 'px';
    _dropRingEl.classList.add('visible');
    _dropRingEl.classList.toggle('hot', !!isHot);
  }

  function showBanner(text) {
    if (!_rootEl) return;
    var el = _rootEl.querySelector('.rr-feed-banner');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    if (_bannerTimer) clearTimeout(_bannerTimer);
    _bannerTimer = setTimeout(function () {
      if (el) el.classList.remove('show');
    }, 2400);
  }

  function spawnFloatExp(reward) {
    if (!_rootEl) return;
    var r = getPetTargetRect();
    var cx = r.left + r.width / 2;
    var cy = Math.max(120, r.top + 10);

    var el = document.createElement('div');
    el.className = 'rr-feed-float-exp';
    el.style.left = cx.toFixed(1) + 'px';
    el.style.top = cy.toFixed(1) + 'px';
    el.style.color = reward.match.tier === 'favorite'
      ? '#FDE047'
      : (reward.match.tier === 'liked' ? '#86EFAC' : (reward.match.tier === 'disliked' ? '#FCA5A5' : '#FFF4DC'));

    var bonusTag = reward.isFirstFavorite ? ' (喜好首解+' + reward.firstDiscoveryBonus + ')' : '';
    el.textContent = reward.match.label + '  +' + reward.expGain + ' EXP' + bonusTag;
    _rootEl.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 1200);

    // 宠物上方简短台词气泡
    _rootEl.querySelectorAll('.rr-feed-bubble').forEach(function (n) { n.remove(); });
    var bub = document.createElement('div');
    bub.className = 'rr-feed-bubble';
    bub.style.left = cx.toFixed(1) + 'px';
    bub.style.top = Math.max(132, r.top - 4).toFixed(1) + 'px';
    bub.textContent = reward.reactionLine;
    _rootEl.appendChild(bub);
    if (_bubbleTimer) clearTimeout(_bubbleTimer);
    _bubbleTimer = setTimeout(function () {
      if (bub.parentNode) bub.remove();
    }, 2200);
  }

  function positionHeadLevelBadge() {
    if (!_headLvEl) return;
    var r = getPetTargetRect();
    var cx = r.left + r.width / 2;
    var topY = Math.max(54, r.top - 10);
    _headLvEl.style.left = cx.toFixed(1) + 'px';
    _headLvEl.style.top = topY.toFixed(1) + 'px';
  }

  function startHeadBadgeTracking(durationMs) {
    if (_trackRafId) global.cancelAnimationFrame(_trackRafId);
    var start = performance.now();
    var dur = durationMs || 520;
    function tick(now) {
      if (!_isOpen || !_headLvEl) { _trackRafId = 0; return; }
      positionHeadLevelBadge();
      if (now - start < dur) {
        _trackRafId = global.requestAnimationFrame(tick);
      } else {
        _trackRafId = 0;
      }
    }
    _trackRafId = global.requestAnimationFrame(tick);
  }

  function updateLevelHud(animateReward) {
    if (!_rootEl || !_opts) return;
    var save = getSave();
    var meta = getPetMeta(save, _opts.uid);
    var fd = getFoodData();

    var lvEl = _rootEl.querySelector('.rr-feed-lv-badge');
    var fillEl = _rootEl.querySelector('.rr-feed-bar-fill');
    var glowEl = _rootEl.querySelector('.rr-feed-bar-glow');

    positionHeadLevelBadge();

    var isMax = fd && meta.level >= fd.MAX_LEVEL;
    var pct = isMax ? 100 : Math.min(100, (meta.exp / Math.max(1, meta.nextExp)) * 100);

    if (animateReward && animateReward.leveledUp && fillEl && glowEl && lvEl) {
      // 先拉满至 100%，再切换新等级并平滑推进溢出经验
      glowEl.style.width = '100%';
      fillEl.style.width = '100%';
      setTimeout(function () {
        if (!_isOpen || !fillEl.isConnected) return;
        lvEl.textContent = 'Lv.' + meta.level;
        lvEl.classList.add('pop');
        setTimeout(function () { if (lvEl) lvEl.classList.remove('pop'); }, 340);

        fillEl.style.transition = 'none';
        glowEl.style.transition = 'none';
        fillEl.style.width = '0%';
        glowEl.style.width = '0%';
        void fillEl.offsetWidth;
        fillEl.style.transition = '';
        glowEl.style.transition = '';
        glowEl.style.width = pct.toFixed(1) + '%';
        fillEl.style.width = pct.toFixed(1) + '%';
      }, 360);
    } else {
      if (lvEl) lvEl.textContent = 'Lv.' + meta.level;
      if (glowEl) glowEl.style.width = pct.toFixed(1) + '%';
      if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
    }
  }

  function executeFeed(food) {
    var save = getSave();
    var fd = getFoodData();
    if (!save || !fd || !_opts || !food) return;
    var inv = ensureInventory(save);
    if ((inv[food.id] || 0) <= 0) {
      showBanner('「' + food.name + '」已用完');
      return;
    }

    inv[food.id] = Math.max(0, (inv[food.id] || 0) - 1);
    var pers = resolvePersonality(save, _opts.uid);
    var reward = fd.applyFeedToPetMeta(save, _opts.uid, food, pers);
    if (!reward) return;

    if (typeof _opts.onPersist === 'function') _opts.onPersist();
    if (typeof _opts.onPetReaction === 'function') _opts.onPetReaction(reward.match.tier);

    playFeedSfx(reward.match.tier, reward.leveledUp);
    spawnFloatExp(reward);
    updateLevelHud(reward);

    if (reward.isFirstFavorite && reward.leveledUp) {
      showBanner('解锁本命喜好「' + food.name + '」且升至 Lv.' + reward.levelAfter + '！');
    } else if (reward.isFirstFavorite) {
      showBanner('发现本命喜好「' + food.name + '」，已记入背包档案！');
    } else if (reward.leveledUp) {
      var stText = reward.stagedUp ? (' · 晋升阶段 ' + reward.stageAfter) : '';
      showBanner('等级提升！Lv.' + reward.levelBefore + ' -> Lv.' + reward.levelAfter + stText);
    }

    renderFoodTray();
    if (_drawerOpen) renderDrawerGrid();
  }

  function bindFoodCardDrag(cardEl, food, fromDrawer) {
    cardEl.addEventListener('pointerdown', function (ev) {
      var save = getSave();
      var inv = ensureInventory(save);
      if ((inv[food.id] || 0) <= 0) {
        showBanner('「' + food.name + '」数量为 0，暂未开放获取途径');
        return;
      }
      if (_dragState) return;

      var pointerId = ev.pointerId;
      var startX = ev.clientX;
      var startY = ev.clientY;
      var isTouch = ev.pointerType === 'touch';
      var decided = false;
      var dragging = false;
      var ghostEl = null;

      function startDragging(cx, cy) {
        dragging = true;
        _dragState = { food: food, pointerId: pointerId };
        if (fromDrawer) {
          var dr = _rootEl && _rootEl.querySelector('.rr-feed-drawer');
          if (dr) dr.classList.add('dimmed');
        }
        ghostEl = document.createElement('div');
        ghostEl.className = 'rr-feed-ghost';
        var sp = document.createElement('div');
        sp.className = 'rr-feed-sprite';
        applyFoodSpriteToEl(sp, food);
        ghostEl.appendChild(sp);
        ghostEl.style.left = cx + 'px';
        ghostEl.style.top = (cy - (isTouch ? 28 : 8)) + 'px';
        document.body.appendChild(ghostEl);
        positionDropRing(true, isPointInPetZone(cx, cy - (isTouch ? 28 : 8)));
      }

      function onMove(moveEv) {
        if (moveEv.pointerId !== pointerId) return;
        var dx = moveEv.clientX - startX;
        var dy = moveEv.clientY - startY;
        var dist = Math.hypot(dx, dy);

        if (!decided && dist >= 8) {
          decided = true;
          // 移动端在横向底栏内时，横向滑动优先放行给滚动条；向上拖出进入投喂
          if (!fromDrawer && isTouch && Math.abs(dx) > Math.abs(dy) * 1.1) {
            cleanupListeners();
            return;
          }
          startDragging(moveEv.clientX, moveEv.clientY);
        }

        if (dragging && ghostEl) {
          moveEv.preventDefault();
          var gx = moveEv.clientX;
          var gy = moveEv.clientY - (isTouch ? 28 : 8);
          ghostEl.style.left = gx + 'px';
          ghostEl.style.top = gy + 'px';
          var hot = isPointInPetZone(gx, gy);
          ghostEl.classList.toggle('hot', hot);
          positionDropRing(true, hot);
        }
      }

      function onEnd(endEv) {
        if (endEv.pointerId !== pointerId) return;
        cleanupListeners();

        if (fromDrawer) {
          var dr = _rootEl && _rootEl.querySelector('.rr-feed-drawer');
          if (dr) dr.classList.remove('dimmed');
        }
        positionDropRing(false, false);

        if (dragging && ghostEl) {
          var gx = endEv.clientX;
          var gy = endEv.clientY - (isTouch ? 28 : 8);
          var hit = isPointInPetZone(gx, gy);
          var refGhost = ghostEl;
          ghostEl = null;
          _dragState = null;

          if (hit) {
            var r = getPetTargetRect();
            refGhost.classList.add('suck');
            refGhost.style.left = (r.left + r.width / 2).toFixed(1) + 'px';
            refGhost.style.top = (r.top + r.height * 0.48).toFixed(1) + 'px';
            setTimeout(function () { if (refGhost.parentNode) refGhost.remove(); }, 200);
            executeFeed(food);
          } else {
            refGhost.style.transition = 'transform 0.18s ease, opacity 0.18s ease';
            refGhost.style.transform = 'translate(-50%, -50%) scale(0.45)';
            refGhost.style.opacity = '0';
            setTimeout(function () { if (refGhost.parentNode) refGhost.remove(); }, 190);
          }
        } else {
          _dragState = null;
          if (!decided) {
            showBanner('按住「' + food.name + '」向上拖给宠物即可喂食');
          }
        }
      }

      function cleanupListeners() {
        global.removeEventListener('pointermove', onMove, { passive: false });
        global.removeEventListener('pointerup', onEnd);
        global.removeEventListener('pointercancel', onEnd);
      }

      global.addEventListener('pointermove', onMove, { passive: false });
      global.addEventListener('pointerup', onEnd);
      global.addEventListener('pointercancel', onEnd);
    });
  }

  // ==================== 底栏与「全部」抽屉渲染 ====================
  function getSortedFoods(save) {
    var fd = getFoodData();
    if (!fd) return [];
    var inv = ensureInventory(save);
    return fd.FOODS.slice().sort(function (a, b) {
      var qa = inv[a.id] || 0;
      var qb = inv[b.id] || 0;
      if ((qa > 0) !== (qb > 0)) return qa > 0 ? -1 : 1;
      if (a.tier !== b.tier) return a.tier - b.tier;
      return 0;
    });
  }

  function renderFoodTray() {
    if (!_rootEl || !_opts) return;
    var scrollEl = _rootEl.querySelector('.rr-feed-scroll');
    if (!scrollEl) return;
    var save = getSave();
    var inv = ensureInventory(save);
    var meta = getPetMeta(save, _opts.uid);
    var list = getSortedFoods(save);

    scrollEl.innerHTML = '';
    list.forEach(function (food) {
      var qty = inv[food.id] || 0;
      var isFavUnlocked = meta.likedFoodIds.indexOf(food.id) >= 0 || meta.likedFoods.indexOf(food.name) >= 0;

      var card = document.createElement('div');
      card.className = 'rr-feed-card' + (qty <= 0 ? ' is-empty' : '');
      card.dataset.foodId = food.id;

      card.innerHTML =
        '<div class="rr-feed-card-icon-wrap">' +
          '<div class="rr-feed-sprite"></div>' +
          (isFavUnlocked ? '<div class="rr-feed-fav-mark" title="已解锁本命喜好">' + HEART_SVG + '</div>' : '') +
          '<div class="rr-feed-qty">×' + qty + '</div>' +
          '<div class="rr-feed-hex-wrap">' + HEX_TIER_SVG(food.tier) + '</div>' +
        '</div>' +
        '<div class="rr-feed-name">' + food.name + '</div>';

      applyFoodSpriteToEl(card.querySelector('.rr-feed-sprite'), food);
      bindFoodCardDrag(card, food, false);
      scrollEl.appendChild(card);
    });
  }

  function renderDrawerGrid() {
    if (!_rootEl || !_opts) return;
    var drawer = _rootEl.querySelector('.rr-feed-drawer');
    if (!drawer) return;
    var save = getSave();
    var inv = ensureInventory(save);
    var meta = getPetMeta(save, _opts.uid);
    var allFoods = getSortedFoods(save);

    var ownedCount = allFoods.filter(function (f) { return (inv[f.id] || 0) > 0; }).length;
    var likedCount = allFoods.filter(function (f) {
      return meta.likedFoodIds.indexOf(f.id) >= 0 || meta.likedFoods.indexOf(f.name) >= 0;
    }).length;

    drawer.querySelectorAll('.rr-feed-tab').forEach(function (btn) {
      var key = btn.dataset.tab;
      btn.classList.toggle('active', key === _drawerFilter);
      if (key === 'all') btn.textContent = '全部 (' + allFoods.length + ')';
      if (key === 'owned') btn.textContent = '持有中 (' + ownedCount + ')';
      if (key === 'liked') btn.textContent = '喜好 (' + likedCount + ')';
    });

    var grid = drawer.querySelector('.rr-feed-drawer-grid');
    if (!grid) return;
    grid.innerHTML = '';

    var filtered = allFoods.filter(function (f) {
      if (_drawerFilter === 'owned') return (inv[f.id] || 0) > 0;
      if (_drawerFilter === 'liked') {
        return meta.likedFoodIds.indexOf(f.id) >= 0 || meta.likedFoods.indexOf(f.name) >= 0;
      }
      return true;
    });

    if (filtered.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:20px 0;font-size:12px;color:rgba(255,232,196,0.72);">暂无符合条件的食物</div>';
      return;
    }

    filtered.forEach(function (food) {
      var qty = inv[food.id] || 0;
      var isFavUnlocked = meta.likedFoodIds.indexOf(food.id) >= 0 || meta.likedFoods.indexOf(food.name) >= 0;

      var item = document.createElement('div');
      item.className = 'rr-feed-drawer-item' + (qty <= 0 ? ' is-empty' : '');
      item.innerHTML =
        '<div class="rr-feed-sprite"></div>' +
        (isFavUnlocked ? '<div class="rr-feed-fav-mark" style="left:4px;top:4px;">' + HEART_SVG + '</div>' : '') +
        '<div class="rr-feed-qty">×' + qty + '</div>' +
        '<div class="rr-feed-name">' + food.name + '</div>' +
        '<div class="rr-feed-drawer-flavor">' + food.tier + '档 · ' + food.flavor + '</div>';

      applyFoodSpriteToEl(item.querySelector('.rr-feed-sprite'), food);
      bindFoodCardDrag(item, food, true);
      grid.appendChild(item);
    });
  }

  function toggleDrawer(forceState) {
    _drawerOpen = typeof forceState === 'boolean' ? forceState : !_drawerOpen;
    var drawer = _rootEl && _rootEl.querySelector('.rr-feed-drawer');
    if (!drawer) return;
    if (_drawerOpen) {
      renderDrawerGrid();
      drawer.classList.add('open');
    } else {
      drawer.classList.remove('open');
    }
  }

  // ==================== 生命周期：打开 / 关闭 ====================
  function open(options) {
    var fd = getFoodData();
    if (!fd || !options || !options.uid) return;
    if (_isOpen) close(true);

    ensureStyles();
    _opts = options;
    _isOpen = true;
    _drawerOpen = false;
    _drawerFilter = 'all';

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML =
      '<div class="rr-feed-hud">' +
        '<button type="button" class="rr-feed-back-btn" id="rr-feed-exit-btn" aria-label="返回"><img src="' + encodeURIComponent('通用图标') + '/' + encodeURIComponent('返回按钮.png') + '" alt="返回" /></button>' +
      '</div>' +
      '<div class="rr-feed-head-lv">' +
        '<span class="rr-feed-lv-badge">Lv.1</span>' +
        '<div class="rr-feed-bar-track">' +
          '<div class="rr-feed-bar-glow"></div>' +
          '<div class="rr-feed-bar-fill"></div>' +
        '</div>' +
      '</div>' +
      '<div class="rr-feed-banner"></div>' +
      '<div class="rr-feed-drop-ring"><span class="rr-feed-drop-label">松手投喂</span></div>' +
      '<div class="rr-feed-drawer">' +
        '<div class="rr-feed-drawer-head">' +
          '<div class="rr-feed-drawer-tabs">' +
            '<button type="button" class="rr-feed-tab active" data-tab="all">全部</button>' +
            '<button type="button" class="rr-feed-tab" data-tab="owned">持有中</button>' +
            '<button type="button" class="rr-feed-tab" data-tab="liked">喜好</button>' +
          '</div>' +
          '<span class="rr-feed-drawer-tip">按住拖出即可喂食</span>' +
        '</div>' +
        '<div class="rr-feed-drawer-grid"></div>' +
      '</div>' +
      '<div class="rr-feed-tray">' +
        '<div class="rr-feed-scroll"></div>' +
        '<div class="rr-feed-all-wrap">' +
          '<div class="rr-feed-all-pedestal"></div>' +
          '<button type="button" class="rr-feed-all-btn" aria-label="全部食物">' + ALL_HEX_SVG + '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(root);
    _rootEl = root;
    _dropRingEl = root.querySelector('.rr-feed-drop-ring');
    _headLvEl = root.querySelector('.rr-feed-head-lv');

    root.querySelector('#rr-feed-exit-btn').addEventListener('click', function () {
      close(false);
    });
    root.querySelector('.rr-feed-all-btn').addEventListener('click', function () {
      toggleDrawer();
    });
    root.querySelectorAll('.rr-feed-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        _drawerFilter = btn.dataset.tab || 'all';
        renderDrawerGrid();
      });
    });

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') {
        if (_drawerOpen) toggleDrawer(false);
        else close(false);
      }
    };
    global.addEventListener('keydown', _keyHandler);

    _resizeHandler = function () { positionHeadLevelBadge(); };
    global.addEventListener('resize', _resizeHandler);

    updateLevelHud(null);
    startHeadBadgeTracking(520);
    renderFoodTray();
  }

  function close(silent) {
    if (!_isOpen) return;
    _isOpen = false;
    _drawerOpen = false;
    _dragState = null;

    if (_trackRafId) { global.cancelAnimationFrame(_trackRafId); _trackRafId = 0; }
    if (_bannerTimer) { clearTimeout(_bannerTimer); _bannerTimer = null; }
    if (_bubbleTimer) { clearTimeout(_bubbleTimer); _bubbleTimer = null; }
    if (_keyHandler) {
      global.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
    if (_resizeHandler) {
      global.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    document.querySelectorAll('.rr-feed-ghost').forEach(function (n) { n.remove(); });
    if (_rootEl && _rootEl.parentNode) _rootEl.remove();
    _rootEl = null;
    _dropRingEl = null;
    _headLvEl = null;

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

  global.RongrongWorldFeedingEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

