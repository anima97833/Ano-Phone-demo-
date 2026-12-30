/**
 * 绒绒世界 · 主页面庭院漫步与拎起摆放引擎 (Milvus/rongrong_world_courtyard_engine.js)
 * 职责：
 * 1. 在主页面全景庭院 (.rr-home-pano-inner) 石砖可行走区域内渲染最多 10 只已放入绒绒
 * 2. 单 rAF 轻量驱动自主漫步 AI（驻足呼吸 / 随机漫步 / 防扎堆 / 朝向自动翻转 / Y 轴动态景深）
 * 3. 基于 Pointer Events 独占捕获实现「拎起来」悬空微晃、边缘自动卷屏、可行走区提示与松手落位持久化
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'rongrong-courtyard-styles';
  var LAYER_CLASS = 'rr-cy-layer';
  var MAX_PETS = 10;

  var ARC_ACTIONS = [
    { key: 'feed', label: '喂食', file: '绒绒/图片文件/喂食图标.png', posX: '12.07%', angleDeg: -42 },
    { key: 'pet',  label: '哄哄', file: '绒绒/图片文件/哄哄图标.png', posX: '54.40%', angleDeg: 0 },
    { key: 'chat', label: '聊天', file: '绒绒/图片文件/聊天图标.png', posX: '96.73%', angleDeg: 42 }
  ];

  // 主页面-新.jpg (2342x1728) 开放石砖广场可行走百分比边界
  var WALK_BOUNDS = {
    minX: 5.5,
    maxX: 94.5,
    minY: 47.5,
    maxY: 86.5
  };

  var _rafId = 0;
  var _lastTs = 0;
  var _layerEl = null;
  var _panoEl = null;
  var _panoInnerEl = null;
  var _guideEl = null;
  var _dimEl = null;
  var _actors = [];
  var _draggingActor = null;
  var _focusedActor = null;
  var _feedingMode = false;
  var _onPersist = null;
  var _onFeedPet = null;
  var _onPetSooth = null;
  var _bgClickHandler = null;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function resolvePetRecord(item) {
    if (!item) return null;
    if (item.species === 'special' && global.RongrongWorldSpecialData) {
      return global.RongrongWorldSpecialData.getSpecialById(item.petId);
    }
    if (item.species === 'dog' && global.RongrongWorldDogData) {
      return global.RongrongWorldDogData.getDogById(item.petId);
    }
    if (global.RongrongWorldData) {
      return global.RongrongWorldData.getCatById(item.petId);
    }
    return null;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.rr-cy-layer {',
      '  position: absolute; inset: 0; pointer-events: none; z-index: 25;',
      '}',
      '.rr-cy-guide {',
      '  position: absolute; pointer-events: none; border-radius: 18px;',
      '  left: 5.5%; top: 47.5%; width: 89%; height: 39%;',
      '  border: 2px dashed rgba(255, 240, 196, 0.72);',
      '  background: rgba(255, 244, 212, 0.08);',
      '  opacity: 0; transition: opacity 0.18s ease;',
      '}',
      '.rr-cy-guide.active { opacity: 1; }',
      '.rr-cy-pet {',
      '  position: absolute; pointer-events: auto; cursor: grab;',
      '  width: clamp(68px, 11.5vh, 108px);',
      '  transform: translate(-50%, -88%);',
      '  touch-action: none; user-select: none; -webkit-user-select: none;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-cy-pet.is-dragging { cursor: grabbing; }',
      '.rr-cy-shadow {',
      '  position: absolute; left: 50%; bottom: 4%; width: 64%; height: 14%;',
      '  transform: translateX(-50%); border-radius: 50%;',
      '  background: radial-gradient(ellipse at center, rgba(44, 32, 24, 0.36) 0%, rgba(44, 32, 24, 0) 74%);',
      '  transition: transform 0.16s ease, opacity 0.16s ease;',
      '  pointer-events: none;',
      '}',
      '.rr-cy-pet.is-dragging .rr-cy-shadow {',
      '  transform: translateX(-50%) scale(0.68); opacity: 0.45;',
      '}',
      '.rr-cy-body {',
      '  position: relative; width: 100%; transform-origin: 50% 85%;',
      '  transition: transform 0.14s ease;',
      '}',
      '.rr-cy-img-wrap {',
      '  width: 100%; transform-origin: 50% 18%;',
      '}',
      '.rr-cy-img-wrap img {',
      '  width: 100%; height: auto; display: block; object-fit: contain; pointer-events: none;',
      '  filter: drop-shadow(0 4px 6px rgba(38, 26, 18, 0.24));',
      '}',
      '.rr-cy-pet.is-idle .rr-cy-img-wrap {',
      '  animation: rrCyBreathe 2.8s ease-in-out infinite;',
      '}',
      '@keyframes rrCyBreathe {',
      '  0%, 100% { transform: scale(1, 1); }',
      '  50% { transform: scale(1.025, 0.975); }',
      '}',
      '.rr-cy-pet.is-dragging .rr-cy-body {',
      '  transform: translateY(-22px) scale(1.08);',
      '}',
      '.rr-cy-pet.is-dragging .rr-cy-img-wrap {',
      '  animation: rrCyDangle 0.52s ease-in-out infinite alternate;',
      '}',
      '@keyframes rrCyDangle {',
      '  0% { transform: rotate(-6deg); }',
      '  100% { transform: rotate(6deg); }',
      '}',
      '.rr-cy-pet.is-landing .rr-cy-img-wrap {',
      '  animation: rrCyLand 0.3s cubic-bezier(0.22, 1.35, 0.36, 1);',
      '}',
      '@keyframes rrCyLand {',
      '  0% { transform: scale(1.12, 0.86); }',
      '  55% { transform: scale(0.95, 1.07); }',
      '  100% { transform: scale(1, 1); }',
      '}',
      '.rr-cy-pet.is-hop .rr-cy-img-wrap {',
      '  animation: rrCyHop 0.38s cubic-bezier(0.22, 1.4, 0.36, 1);',
      '}',
      '@keyframes rrCyHop {',
      '  0% { transform: translateY(0) scale(1); }',
      '  45% { transform: translateY(-16px) scale(0.96, 1.06); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      '.rr-cy-tag {',
      '  position: absolute; left: 50%; top: -18px; transform: translateX(-50%);',
      '  padding: 2px 8px; border-radius: 999px; white-space: nowrap; pointer-events: none;',
      '  background: rgba(44, 34, 26, 0.84); border: 1px solid rgba(246, 224, 182, 0.65);',
      '  color: #FFF7E8; font-size: 10.5px; font-weight: 700;',
      '  opacity: 0; transition: opacity 0.18s ease;',
      '}',
      '.rr-cy-tag.show { opacity: 1; }',
      /* 镜头聚焦暗角与右半弧三选项（小巧纯图标，无文字） */
      '.rr-cy-focus-dim {',
      '  position: absolute; inset: 0; pointer-events: none; z-index: 4500;',
      '  background: radial-gradient(circle at var(--fx, 50%) var(--fy, 60%), rgba(12, 10, 9, 0) 9%, rgba(12, 10, 9, 0.36) 46%);',
      '  opacity: 0; transition: opacity 0.34s ease;',
      '}',
      '.rr-cy-focus-dim.active { opacity: 1; }',
      '.rr-cy-pet.is-focused { z-index: 6000 !important; }',
      '.rr-cy-arc-menu {',
      '  position: absolute; left: 50%; top: 44%; width: 0; height: 0; z-index: 30;',
      '  pointer-events: none;',
      '}',
      '.rr-cy-arc-track {',
      '  position: absolute; left: -10px; top: -52px; width: 76px; height: 104px;',
      '  pointer-events: none; opacity: 0; transform: scale(0.65);',
      '  transition: opacity 0.28s ease, transform 0.34s cubic-bezier(0.22, 1.25, 0.36, 1);',
      '}',
      '.rr-cy-arc-menu.open .rr-cy-arc-track { opacity: 1; transform: scale(1); }',
      '.rr-cy-arc-btn {',
      '  position: absolute; left: 0; top: 0; width: 28px; height: 28px; margin: -14px 0 0 -14px;',
      '  border: none; padding: 0; background: transparent; cursor: pointer;',
      '  pointer-events: none; opacity: 0;',
      '  transform: translate(0px, 0px) scale(0.25);',
      '  transition: transform 0.36s cubic-bezier(0.22, 1.32, 0.36, 1), opacity 0.22s ease;',
      '  -webkit-tap-highlight-color: transparent;',
      '  display: flex; align-items: center; justify-content: center;',
      '}',
      '.rr-cy-arc-menu.open .rr-cy-arc-btn {',
      '  pointer-events: auto; opacity: 1;',
      '  transform: translate(var(--ax), var(--ay)) scale(1);',
      '}',
      '.rr-cy-arc-menu.open .rr-cy-arc-btn:active {',
      '  transform: translate(var(--ax), var(--ay)) scale(0.9);',
      '}',
      '.rr-cy-arc-icon {',
      '  width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;',
      '  background-color: #FAF4E8; background-repeat: no-repeat; background-size: 367.2% 206.6%;',
      '  box-shadow: 0 3px 9px rgba(28, 18, 12, 0.34), 0 0 0 1.2px rgba(255, 245, 224, 0.88);',
      '}',
      /* 喂食受食互动动画 */
      '.rr-cy-pet.is-feed-fav .rr-cy-img-wrap { animation: rrCyFeedFav 0.62s cubic-bezier(0.22, 1.4, 0.36, 1); }',
      '@keyframes rrCyFeedFav {',
      '  0% { transform: translateY(0) scale(1); filter: drop-shadow(0 4px 6px rgba(38,26,18,0.24)); }',
      '  28% { transform: translateY(-18px) scale(0.92, 1.12); filter: drop-shadow(0 0 16px rgba(253,224,71,0.92)); }',
      '  55% { transform: translateY(0) scale(1.12, 0.88); }',
      '  78% { transform: translateY(-10px) scale(0.96, 1.06); filter: drop-shadow(0 0 12px rgba(253,224,71,0.75)); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      '.rr-cy-pet.is-feed-liked .rr-cy-img-wrap { animation: rrCyFeedLiked 0.44s cubic-bezier(0.22, 1.35, 0.36, 1); }',
      '@keyframes rrCyFeedLiked {',
      '  0% { transform: translateY(0) scale(1); }',
      '  40% { transform: translateY(-12px) scale(0.95, 1.08); }',
      '  72% { transform: translateY(0) scale(1.06, 0.94); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      '.rr-cy-pet.is-feed-neutral .rr-cy-img-wrap { animation: rrCyFeedNeutral 0.36s ease-in-out; }',
      '@keyframes rrCyFeedNeutral {',
      '  0%, 100% { transform: scale(1, 1); }',
      '  45% { transform: scale(1.07, 0.93); }',
      '}',
      '.rr-cy-pet.is-feed-disliked .rr-cy-img-wrap { animation: rrCyFeedDisliked 0.42s ease-in-out; }',
      '@keyframes rrCyFeedDisliked {',
      '  0%, 100% { transform: translateX(0) rotate(0deg); }',
      '  25% { transform: translateX(-5px) rotate(-6deg); }',
      '  60% { transform: translateX(5px) rotate(6deg); }',
      '}',
      /* 哄哄安抚享受摇晃与满心轻跳动效 */
      '.rr-cy-pet.is-sooth-sway .rr-cy-img-wrap {',
      '  transform-origin: 50% 88%;',
      '  animation: rrCySoothSway 0.85s ease-in-out infinite alternate;',
      '}',
      '@keyframes rrCySoothSway {',
      '  0% { transform: rotate(-4.5deg) scale(1.02, 0.98); }',
      '  50% { transform: rotate(0deg) scale(1.035, 0.965); }',
      '  100% { transform: rotate(4.5deg) scale(1.02, 0.98); }',
      '}',
      '.rr-cy-pet.is-sooth-complete .rr-cy-img-wrap {',
      '  animation: rrCySoothComplete 0.65s cubic-bezier(0.22, 1.38, 0.36, 1);',
      '}',
      '@keyframes rrCySoothComplete {',
      '  0% { transform: translateY(0) scale(1); filter: drop-shadow(0 4px 6px rgba(38,26,18,0.24)); }',
      '  35% { transform: translateY(-14px) scale(0.95, 1.09); filter: drop-shadow(0 0 16px rgba(215,169,166,0.92)); }',
      '  70% { transform: translateY(0) scale(1.06, 0.94); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function pickNextTarget(actor) {
    var bestX = actor.x;
    var bestY = actor.y;
    var bestScore = -1;

    for (var tries = 0; tries < 6; tries++) {
      var dx = (Math.random() - 0.5) * 30;
      var dy = (Math.random() - 0.5) * 20;
      var cx = clamp(actor.x + dx, WALK_BOUNDS.minX, WALK_BOUNDS.maxX);
      var cy = clamp(actor.y + dy, WALK_BOUNDS.minY, WALK_BOUNDS.maxY);

      var moveDist = Math.hypot(cx - actor.x, cy - actor.y);
      if (moveDist < 5.5) continue;

      // 防扎堆：计算离其他绒绒的最小距离
      var minOther = 999;
      for (var i = 0; i < _actors.length; i++) {
        var other = _actors[i];
        if (other === actor) continue;
        var d = Math.hypot(cx - other.x, cy - other.y);
        if (d < minOther) minOther = d;
      }

      if (minOther > bestScore) {
        bestScore = minOther;
        bestX = cx;
        bestY = cy;
      }
    }

    actor.tx = bestX;
    actor.ty = bestY;
    actor.state = 'walk';
    actor.walkPhase = 0;
    actor.el.classList.remove('is-idle');
  }

  function applyActorTransform(actor) {
    actor.el.style.left = actor.x.toFixed(2) + '%';
    actor.el.style.top = actor.y.toFixed(2) + '%';
    actor.el.style.zIndex = actor.dragging ? '9999' : String(100 + Math.round(actor.y * 10));

    if (!actor.dragging) {
      var hopY = actor.state === 'walk' ? (-Math.abs(Math.sin(actor.walkPhase)) * 6.5) : 0;
      var tilt = actor.state === 'walk' ? (Math.sin(actor.walkPhase) * 3.2) : 0;
      actor.bodyEl.style.transform =
        'translateY(' + hopY.toFixed(1) + 'px) rotate(' + tilt.toFixed(1) + 'deg) scaleX(' + actor.facing + ')';
    } else {
      actor.bodyEl.style.transform = 'translateY(-22px) scale(1.08) scaleX(' + actor.facing + ')';
    }
  }

  function flashNameTag(actor, durationMs) {
    if (actor.tagTimer) clearTimeout(actor.tagTimer);
    actor.tagEl.classList.add('show');
    actor.tagTimer = setTimeout(function () {
      if (!actor.dragging) actor.tagEl.classList.remove('show');
    }, durationMs || 1500);
  }

  function clearFocus() {
    if (!_focusedActor) return;
    var actor = _focusedActor;
    _focusedActor = null;
    actor.focused = false;
    actor.el.classList.remove('is-focused');
    actor.tagEl.classList.remove('show');
    if (actor.arcMenuEl) {
      actor.arcMenuEl.classList.remove('open');
      var menuRef = actor.arcMenuEl;
      actor.arcMenuEl = null;
      setTimeout(function () {
        if (menuRef && menuRef.parentNode) menuRef.remove();
      }, 260);
    }
    if (_dimEl) _dimEl.classList.remove('active');
    if (_panoInnerEl) {
      _panoInnerEl.style.transition = 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)';
      _panoInnerEl.style.transform = 'scale(1)';
    }
    actor.state = 'idle';
    actor.idleTimer = 1.6 + Math.random() * 2.0;
    actor.el.classList.add('is-idle');
    applyActorTransform(actor);
  }

  function focusActor(actor) {
    if (_focusedActor === actor) {
      clearFocus();
      return;
    }
    if (_focusedActor) {
      clearFocus();
    }

    _focusedActor = actor;
    actor.focused = true;
    actor.state = 'idle';
    actor.el.classList.add('is-focused', 'is-idle');
    actor.tagEl.classList.add('show');
    applyActorTransform(actor);

    if (_panoEl && _panoInnerEl) {
      var innerW = _panoInnerEl.offsetWidth || 1000;
      var viewW = _panoEl.clientWidth || 390;
      var petPxX = (actor.x / 100) * innerW;
      var targetScroll = clamp(petPxX - viewW * 0.40, 0, Math.max(0, innerW - viewW));
      try {
        _panoEl.scrollTo({ left: targetScroll, behavior: 'smooth' });
      } catch (e) {
        _panoEl.scrollLeft = targetScroll;
      }

      _panoInnerEl.style.transformOrigin = actor.x.toFixed(2) + '% ' + actor.y.toFixed(2) + '%';
      _panoInnerEl.style.transition = 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)';
      _panoInnerEl.style.transform = 'scale(1.42)';
    }

    if (_dimEl) {
      _dimEl.style.setProperty('--fx', actor.x.toFixed(2) + '%');
      _dimEl.style.setProperty('--fy', actor.y.toFixed(2) + '%');
      _dimEl.classList.add('active');
    }

    var menu = document.createElement('div');
    menu.className = 'rr-cy-arc-menu';

    var trackSvg =
      '<svg class="rr-cy-arc-track" viewBox="0 0 76 104" fill="none" aria-hidden="true">' +
        '<path d="M18 12 A 52 52 0 0 1 18 92" stroke="rgba(255,244,216,0.72)" stroke-width="1.6" stroke-dasharray="3.5 3.5" stroke-linecap="round"/>' +
      '</svg>';
    menu.innerHTML = trackSvg;

    var radius = 50;
    ARC_ACTIONS.forEach(function (act, idx) {
      var rad = (act.angleDeg * Math.PI) / 180;
      var ax = Math.round(Math.cos(rad) * radius) + 6;
      var ay = Math.round(Math.sin(rad) * radius);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rr-cy-arc-btn';
      btn.dataset.cyAction = act.key;
      btn.setAttribute('aria-label', act.label);
      btn.style.setProperty('--ax', ax + 'px');
      btn.style.setProperty('--ay', ay + 'px');
      btn.style.transitionDelay = (idx * 45) + 'ms';
      btn.innerHTML =
        '<div class="rr-cy-arc-icon" style="background-image:url(\'' + encodeAssetPath(act.file) + '\');background-position:' + act.posX + ' 43.08%;"></div>';

      btn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      btn.addEventListener('pointerup', function (ev) { ev.stopPropagation(); });
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (act.key === 'feed' && typeof _onFeedPet === 'function') {
          _onFeedPet({
            uid: actor.uid,
            species: actor.dataRef && actor.dataRef.species,
            pet: actor.pet,
            actor: actor
          });
        } else if (act.key === 'pet' && typeof _onPetSooth === 'function') {
          _onPetSooth({
            uid: actor.uid,
            species: actor.dataRef && actor.dataRef.species,
            pet: actor.pet,
            actor: actor
          });
        }
      });

      menu.appendChild(btn);
    });

    actor.el.appendChild(menu);
    actor.arcMenuEl = menu;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (actor.arcMenuEl === menu) menu.classList.add('open');
      });
    });
  }

  function bindActorPointerEvents(actor) {
    var el = actor.el;
    var pointerId = null;
    var downClientX = 0;
    var downClientY = 0;
    var hasMoved = false;
    var lastClientX = 0;

    el.addEventListener('pointerdown', function (ev) {
      if (_feedingMode) return;
      ev.stopPropagation();
      ev.preventDefault();
      pointerId = ev.pointerId;
      downClientX = ev.clientX;
      downClientY = ev.clientY;
      lastClientX = ev.clientX;
      hasMoved = false;
      try { el.setPointerCapture(pointerId); } catch (e) { /* ignore */ }
    });

    el.addEventListener('pointermove', function (ev) {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      ev.stopPropagation();
      var dist = Math.hypot(ev.clientX - downClientX, ev.clientY - downClientY);
      if (!hasMoved && dist >= 6) {
        hasMoved = true;
        if (_focusedActor) clearFocus();
        actor.dragging = true;
        actor.state = 'drag';
        _draggingActor = actor;
        el.classList.remove('is-idle', 'is-landing', 'is-hop');
        el.classList.add('is-dragging');
        actor.tagEl.classList.add('show');
        if (_guideEl) _guideEl.classList.add('active');
      }

      if (actor.dragging && _panoInnerEl) {
        var rect = _panoInnerEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          var rawX = ((ev.clientX - rect.left) / rect.width) * 100;
          var rawY = ((ev.clientY - rect.top) / rect.height) * 100;
          if (Math.abs(ev.clientX - lastClientX) > 1.5) {
            actor.facing = ev.clientX < lastClientX ? -1 : 1;
          }
          lastClientX = ev.clientX;
          actor.x = clamp(rawX, WALK_BOUNDS.minX, WALK_BOUNDS.maxX);
          actor.y = clamp(rawY, WALK_BOUNDS.minY, WALK_BOUNDS.maxY);
          applyActorTransform(actor);
        }

        // 拖至屏幕左右边缘时自动平缓卷动全景庭院
        if (_panoEl) {
          var vw = global.innerWidth || 390;
          if (ev.clientX < 46) {
            _panoEl.scrollLeft = Math.max(0, _panoEl.scrollLeft - 8);
          } else if (ev.clientX > vw - 46) {
            _panoEl.scrollLeft = Math.min(_panoEl.scrollWidth - _panoEl.clientWidth, _panoEl.scrollLeft + 8);
          }
        }
      }
    });

    function finishPointer(ev) {
      if (pointerId === null || ev.pointerId !== pointerId) return;
      ev.stopPropagation();
      try { el.releasePointerCapture(pointerId); } catch (e) { /* ignore */ }
      pointerId = null;

      if (actor.dragging) {
        actor.dragging = false;
        _draggingActor = null;
        el.classList.remove('is-dragging');
        if (_guideEl) _guideEl.classList.remove('active');

        actor.x = Number(clamp(actor.x, WALK_BOUNDS.minX, WALK_BOUNDS.maxX).toFixed(1));
        actor.y = Number(clamp(actor.y, WALK_BOUNDS.minY, WALK_BOUNDS.maxY).toFixed(1));
        actor.dataRef.x = actor.x;
        actor.dataRef.y = actor.y;
        actor.state = 'idle';
        actor.idleTimer = 2.4 + Math.random() * 1.8;

        el.classList.add('is-landing');
        setTimeout(function () {
          el.classList.remove('is-landing');
          if (!actor.dragging && actor.state === 'idle') el.classList.add('is-idle');
        }, 310);

        applyActorTransform(actor);
        flashNameTag(actor, 1200);
        if (typeof _onPersist === 'function') _onPersist();
      } else {
        // 短按点击：聚焦该宠物并展开/收回右侧半弧三选项（小巧纯图标，无文字）
        el.classList.remove('is-hop');
        void el.offsetWidth;
        el.classList.add('is-hop');
        setTimeout(function () { el.classList.remove('is-hop'); }, 380);
        focusActor(actor);
      }
    }

    el.addEventListener('pointerup', finishPointer);
    el.addEventListener('pointercancel', finishPointer);
  }

  function stepLoop(ts) {
    if (!_layerEl) return;
    if (!_lastTs) _lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - _lastTs) / 1000));
    _lastTs = ts;

    for (var i = 0; i < _actors.length; i++) {
      var a = _actors[i];
      if (a.dragging || a.focused) continue;

      if (a.state === 'idle') {
        a.idleTimer -= dt;
        if (a.idleTimer <= 0) {
          pickNextTarget(a);
        }
      } else if (a.state === 'walk') {
        var dx = a.tx - a.x;
        var dy = a.ty - a.y;
        var dist = Math.hypot(dx, dy);
        if (dist < 0.45) {
          a.x = a.tx;
          a.y = a.ty;
          a.dataRef.x = Number(a.x.toFixed(1));
          a.dataRef.y = Number(a.y.toFixed(1));
          a.state = 'idle';
          a.idleTimer = a.idleBase + Math.random() * 2.2;
          a.el.classList.add('is-idle');
        } else {
          var step = a.speed * dt;
          var ratio = Math.min(1, step / dist);
          a.x = clamp(a.x + dx * ratio, WALK_BOUNDS.minX, WALK_BOUNDS.maxX);
          a.y = clamp(a.y + dy * ratio, WALK_BOUNDS.minY, WALK_BOUNDS.maxY);
          if (Math.abs(dx) > 0.15) a.facing = dx < 0 ? -1 : 1;
          a.walkPhase += dt * 9.5;
        }
        applyActorTransform(a);
      }
    }

    _rafId = global.requestAnimationFrame(stepLoop);
  }

  function mount(options) {
    unmount();
    var opts = options || {};
    _panoEl = opts.panoEl || null;
    _panoInnerEl = opts.panoInnerEl || null;
    _onPersist = opts.onPersist || null;
    _onFeedPet = opts.onFeedPet || null;
    _onPetSooth = opts.onPetSooth || null;
    _feedingMode = false;
    var save = opts.save;
    if (!_panoInnerEl || !save) return;

    ensureStyles();

    var deployed = Array.isArray(save.courtyardPets) ? save.courtyardPets.slice(0, MAX_PETS) : [];
    var layer = document.createElement('div');
    layer.className = LAYER_CLASS;

    var guide = document.createElement('div');
    guide.className = 'rr-cy-guide';
    layer.appendChild(guide);
    _guideEl = guide;

    var dim = document.createElement('div');
    dim.className = 'rr-cy-focus-dim';
    layer.appendChild(dim);
    _dimEl = dim;

    if (_panoEl) {
      _bgClickHandler = function (ev) {
        if (!_focusedActor || _feedingMode) return;
        if (ev.target && ev.target.closest && ev.target.closest('.rr-cy-pet')) return;
        clearFocus();
      };
      _panoEl.addEventListener('click', _bgClickHandler);
    }

    _actors = [];
    deployed.forEach(function (item, idx) {
      var pet = resolvePetRecord(item);
      if (!pet) return;

      var initX = clamp(typeof item.x === 'number' ? item.x : (25 + (idx * 11) % 50), WALK_BOUNDS.minX, WALK_BOUNDS.maxX);
      var initY = clamp(typeof item.y === 'number' ? item.y : (55 + (idx * 7) % 26), WALK_BOUNDS.minY, WALK_BOUNDS.maxY);
      item.x = initX;
      item.y = initY;

      var petEl = document.createElement('div');
      petEl.className = 'rr-cy-pet is-idle';
      petEl.innerHTML =
        '<div class="rr-cy-shadow"></div>' +
        '<div class="rr-cy-tag">' + (item.species === 'special' ? pet.fullName : pet.shortName) + '</div>' +
        '<div class="rr-cy-body"><div class="rr-cy-img-wrap"><img decoding="async" src="' + pet.imageUrl + '" alt="' + pet.fullName + '" /></div></div>';

      var pers = (global.RongrongWorldPersonalityEngine && typeof global.RongrongWorldPersonalityEngine.resolvePetPersonality === 'function')
        ? global.RongrongWorldPersonalityEngine.resolvePetPersonality(save, item.uid)
        : null;
      var moveSpeed = pers ? (2.6 + ((pers.m - 1) / 7) * 3.6) : (3.6 + Math.random() * 1.6);
      var idleBase = pers ? (3.6 - ((pers.e - 1) / 7) * 2.3) : 2.2;

      var actor = {
        uid: item.uid,
        pet: pet,
        dataRef: item,
        el: petEl,
        bodyEl: petEl.querySelector('.rr-cy-body'),
        tagEl: petEl.querySelector('.rr-cy-tag'),
        tagTimer: null,
        x: initX,
        y: initY,
        tx: initX,
        ty: initY,
        facing: Math.random() < 0.5 ? 1 : -1,
        speed: moveSpeed,
        idleBase: idleBase,
        state: 'idle',
        idleTimer: 0.8 + Math.random() * idleBase,
        walkPhase: 0,
        dragging: false
      };

      applyActorTransform(actor);
      bindActorPointerEvents(actor);
      layer.appendChild(petEl);
      _actors.push(actor);
    });

    _panoInnerEl.appendChild(layer);
    _layerEl = layer;
    _lastTs = 0;

    if (_actors.length > 0) {
      _rafId = global.requestAnimationFrame(stepLoop);
    }
  }

  function unmount() {
    if (_rafId) {
      global.cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
    if (_panoEl && _bgClickHandler) {
      _panoEl.removeEventListener('click', _bgClickHandler);
      _bgClickHandler = null;
    }
    if (_panoInnerEl) {
      _panoInnerEl.style.transition = '';
      _panoInnerEl.style.transform = '';
      _panoInnerEl.style.transformOrigin = '';
    }
    _actors.forEach(function (a) {
      if (a.tagTimer) clearTimeout(a.tagTimer);
    });
    _actors = [];
    _draggingActor = null;
    _focusedActor = null;
    _feedingMode = false;
    if (_layerEl && _layerEl.parentNode) _layerEl.remove();
    _layerEl = null;
    _guideEl = null;
    _dimEl = null;
    _panoEl = null;
    _panoInnerEl = null;
    _onPersist = null;
    _onFeedPet = null;
    _onPetSooth = null;
  }

  function setFeedingMode(active, uid) {
    if (active) {
      var target = _focusedActor;
      if (uid && (!target || target.uid !== uid)) {
        for (var i = 0; i < _actors.length; i++) {
          if (_actors[i].uid === uid) { target = _actors[i]; break; }
        }
        if (target && _focusedActor !== target) focusActor(target);
      }
      if (!target) return;
      _feedingMode = true;
      if (target.arcMenuEl) {
        target.arcMenuEl.classList.remove('open');
        var mRef = target.arcMenuEl;
        target.arcMenuEl = null;
        setTimeout(function () { if (mRef && mRef.parentNode) mRef.remove(); }, 220);
      }
      target.tagEl.classList.remove('show');
      if (_panoEl && _panoInnerEl) {
        var innerW = _panoInnerEl.offsetWidth || 1000;
        var viewW = _panoEl.clientWidth || 390;
        var petPxX = (target.x / 100) * innerW;
        var targetScroll = clamp(petPxX - viewW * 0.50, 0, Math.max(0, innerW - viewW));
        try {
          _panoEl.scrollTo({ left: targetScroll, behavior: 'smooth' });
        } catch (e) {
          _panoEl.scrollLeft = targetScroll;
        }
        // 镜头略微抬升聚焦主体，避让底部食物栏
        var originY = clamp(target.y + 8, 40, 96);
        _panoInnerEl.style.transformOrigin = target.x.toFixed(2) + '% ' + originY.toFixed(2) + '%';
        _panoInnerEl.style.transition = 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)';
        _panoInnerEl.style.transform = 'scale(1.52) translateY(-4%)';
      }
    } else {
      _feedingMode = false;
      clearFocus();
    }
  }

  function getFocusedPetRect() {
    if (!_focusedActor) return null;
    var el = _focusedActor.bodyEl || _focusedActor.el;
    return el ? el.getBoundingClientRect() : null;
  }

  function playPetFeedReaction(tier) {
    if (!_focusedActor || !_focusedActor.el) return;
    var el = _focusedActor.el;
    var cls = tier === 'favorite'
      ? 'is-feed-fav'
      : (tier === 'liked' ? 'is-feed-liked' : (tier === 'disliked' ? 'is-feed-disliked' : 'is-feed-neutral'));
    el.classList.remove('is-feed-fav', 'is-feed-liked', 'is-feed-neutral', 'is-feed-disliked');
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(function () {
      if (el) el.classList.remove(cls);
    }, 660);
  }

  function setPetSoothingSway(active) {
    if (!_focusedActor || !_focusedActor.el) return;
    _focusedActor.el.classList.toggle('is-sooth-sway', !!active);
  }

  function playPetSoothComplete() {
    if (!_focusedActor || !_focusedActor.el) return;
    var el = _focusedActor.el;
    el.classList.remove('is-sooth-sway', 'is-sooth-complete');
    void el.offsetWidth;
    el.classList.add('is-sooth-complete');
    setTimeout(function () {
      if (el) el.classList.remove('is-sooth-complete');
    }, 680);
  }

  var API = {
    version: '1.2.0',
    MAX_PETS: MAX_PETS,
    WALK_BOUNDS: WALK_BOUNDS,
    mount: mount,
    unmount: unmount,
    setFeedingMode: setFeedingMode,
    getFocusedPetRect: getFocusedPetRect,
    playPetFeedReaction: playPetFeedReaction,
    setPetSoothingSway: setPetSoothingSway,
    playPetSoothComplete: playPetSoothComplete
  };

  global.RongrongWorldCourtyardEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

