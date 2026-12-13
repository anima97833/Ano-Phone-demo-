/* ============================================================================
 * 《中华小厨房》独立移动端排版与手绘 SVG 图标编排引擎 (对标 调酒.html)
 * 架构：零侵入 Milvus/app.min.js；DOM 原位搬迁 + 手绘极简矢量 SVG 图标替换
 * ============================================================================ */
(function () {
  'use strict';

  var MODES = [
    { key: 'prep', label: '备菜', dockTitle: '轻点食材放入砧板，划动洗切' },
    { key: 'stir_fry', label: '炒菜', dockTitle: '放油下锅，轻划翻炒控火候' },
    { key: 'boil', label: '煮菜', dockTitle: '选汤底慢炖，看食材翻滚入味' },
    { key: 'season', label: '调味', dockTitle: '点洒调料或微调六维风味' },
    { key: 'plate', label: '装盘', dockTitle: '择盘摆件点缀，封存今日佳肴' }
  ];

  var EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu;

  function ic(name) {
    return '<svg class="kic" aria-hidden="true"><use href="#kic-' + name + '"/></svg>';
  }

  function stripEmoji(str) {
    return String(str || '').replace(EMOJI_RE, '').replace(/\s+/g, ' ').trim();
  }

  function injectSvgSprite() {
    if (document.getElementById('kmlSvgSprite')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<svg id="kmlSvgSprite" xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">' +
      '<symbol id="kic-undo" viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></symbol>' +
      '<symbol id="kic-redo" viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></symbol>' +
      '<symbol id="kic-book" viewBox="0 0 24 24"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v16.5H7a2.5 2.5 0 0 0-2.5 2.5V5.5z"/><path d="M4.5 19.5A2.5 2.5 0 0 1 7 17h12.5"/></symbol>' +
      '<symbol id="kic-box" viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="13" rx="3"/><path d="M4 11h16M10 11v8"/></symbol>' +
      '<symbol id="kic-sound-on" viewBox="0 0 24 24"><polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></symbol>' +
      '<symbol id="kic-sound-off" viewBox="0 0 24 24"><polygon points="11 5 6 9 3 9 3 15 6 15 11 19 11 5"/><path d="M16 9l5 6M21 9l-5 6"/></symbol>' +
      '<symbol id="kic-trash" viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V5c0-.6.5-1 1-1h3c.6 0 1 .4 1 1v2M7 7l.8 12c.1.8.7 1.3 1.5 1.3h5.4c.8 0 1.4-.5 1.5-1.3L17 7"/></symbol>' +
      '<symbol id="kic-flame" viewBox="0 0 24 24"><path d="M12 3.2c2.8 3.2 5.5 6.2 5.5 10.1a5.5 5.5 0 1 1-11 0c0-2.2 1.1-4.3 2.6-6.2.1 1.6 1 2.7 2 3 .3-2.5.4-4.7.9-6.9z"/></symbol>' +
      '<symbol id="kic-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>' +
      '<symbol id="kic-dice" viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/><circle cx="9.2" cy="9.2" r="1" fill="currentColor"/><circle cx="14.8" cy="9.2" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="9.2" cy="14.8" r="1" fill="currentColor"/><circle cx="14.8" cy="14.8" r="1" fill="currentColor"/></symbol>' +
      '<symbol id="kic-save" viewBox="0 0 24 24"><path d="M5 4.5h11l3.5 3.5V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V6A1.5 1.5 0 0 1 5.5 4.5z"/><path d="M8 4.5v5h7v-5M8 20.5v-6h8v6"/></symbol>' +
      '<symbol id="kic-sparkle" viewBox="0 0 24 24"><path d="M12 3.5c.8 5 3.5 7.7 8.5 8.5-5 .8-7.7 3.5-8.5 8.5-.8-5-3.5-7.7-8.5-8.5 5-.8 7.7-3.5 8.5-8.5z"/></symbol>' +
      '<symbol id="kic-sliders" viewBox="0 0 24 24"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.2" fill="#FFFDF9"/><circle cx="15" cy="17" r="2.2" fill="#FFFDF9"/></symbol>' +
      '<symbol id="kic-close" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>' +
      '<symbol id="kic-download" viewBox="0 0 24 24"><path d="M12 4v11M8 11l4 4 4-4M5 19.5h14"/></symbol>' +
      '<symbol id="kic-meat" viewBox="0 0 24 24"><path d="M6.5 15.5c-2-2.2-1.8-6 1.2-8.5 3.2-2.6 8.2-2.5 10.6.4 2.2 2.7 1.2 7.2-2.2 9.4-3.2 2-7.5 1-9.6-1.3z"/><circle cx="14.2" cy="10.2" r="2.1"/></symbol>' +
      '<symbol id="kic-veg" viewBox="0 0 24 24"><path d="M12 20c0-5.5 3.2-11.5 7.5-13.5-5.5-.5-11 2.2-13.5 7.5 2 .5 4.2 1.8 6 6z"/><path d="M12 20c-1.5-3.8-4.5-6.8-7.5-8.5 1.8-2.2 4.8-3.8 8-3.8"/></symbol>' +
      '<symbol id="kic-mush" viewBox="0 0 24 24"><path d="M4.5 13c0-4.6 3.4-8 7.5-8s7.5 3.4 7.5 8H4.5z"/><path d="M9.5 13v5.5a2.5 2.5 0 0 0 5 0V13"/></symbol>' +
      '<symbol id="kic-shrimp" viewBox="0 0 24 24"><path d="M16.5 6.5c-4.5-1.5-9.5 1-10.5 5.5-.8 3.6 1.8 6.8 5.5 7 2.8.1 4.8-1.5 5.2-3.5"/><path d="M16.5 6.5l3-1.5M16.5 6.5l2.5 1.8"/></symbol>' +
      '<symbol id="kic-tofu" viewBox="0 0 24 24"><path d="M12 4l7.5 4v8L12 20l-7.5-4V8L12 4z"/><path d="M4.5 8L12 12l7.5-4M12 12v8"/></symbol>' +
      '<symbol id="kic-noodle" viewBox="0 0 24 24"><path d="M4 13h16a8 8 0 0 1-16 0z"/><path d="M8 13V6M12 13V5M16 13V7M6 5l12 2"/></symbol>' +
      '<symbol id="kic-herb" viewBox="0 0 24 24"><path d="M12 20V8M12 13c-3.5 0-6-2.2-6-5.5 3.2 0 6 2 6 5.5zm0 2c3.5 0 6-2.2 6-5.5-3.2 0-6 2-6 5.5z"/></symbol>' +
      '<symbol id="kic-salt" viewBox="0 0 24 24"><path d="M8.5 9h7l1.2 10a1.5 1.5 0 0 1-1.5 1.5H8.8A1.5 1.5 0 0 1 7.3 19L8.5 9z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/></symbol>' +
      '<symbol id="kic-sweet" viewBox="0 0 24 24"><path d="M12 4.5c-3.5 3.5-6 6.8-6 10a6 6 0 1 0 12 0c0-3.2-2.5-6.5-6-10z"/></symbol>' +
      '<symbol id="kic-sour" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15M4.5 12h15M6.7 6.7l10.6 10.6M17.3 6.7L6.7 17.3"/></symbol>' +
      '<symbol id="kic-spicy" viewBox="0 0 24 24"><path d="M16.5 6.5c-1.5 5.5-5.5 10.5-11.5 11.5 1.5-5 5.5-10.5 11.5-11.5z"/><path d="M16.5 6.5c.8-1.5 2-2.2 3-2"/></symbol>' +
      '<symbol id="kic-flower" viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.2"/><path d="M12 5a2.5 2.5 0 1 1 0 4.8A2.5 2.5 0 1 1 12 5zm0 9.2a2.5 2.5 0 1 1 0 4.8 2.5 2.5 0 1 1 0-4.8zM5 12a2.5 2.5 0 1 1 4.8 0A2.5 2.5 0 1 1 5 12zm9.2 0a2.5 2.5 0 1 1 4.8 0 2.5 2.5 0 1 1-4.8 0z"/></symbol>' +
      '<symbol id="kic-wok" viewBox="0 0 24 24"><path d="M4 11h16c0 4.6-3.6 8-8 8s-8-3.4-8-8z"/><path d="M2 10h2.5M19.5 10H22M9 6.5c0-1.2.8-1.8.8-2.8M14 6.5c0-1.2.8-1.8.8-2.8"/></symbol>' +
      '</svg>';
    document.body.insertBefore(wrap.firstElementChild, document.body.firstChild);
  }

  var CAT_ICON_MAP = {
    '肉类': 'meat',
    '蔬菜': 'veg',
    '菌菇': 'mush',
    '海鲜': 'shrimp',
    '豆制品': 'tofu',
    '主食': 'noodle',
    '配料': 'herb',
    '调味': 'salt',
    '装盘点缀': 'flower',
    '自定义': 'sparkle'
  };

  var FLAVOR_ICON_MAP = {
    '咸味': 'salt',
    '甜味': 'sweet',
    '酸味': 'sour',
    '辣味': 'spicy',
    '鲜味': 'mush',
    '香味': 'herb'
  };

  function decorateCategoryTabs() {
    var tabs = document.querySelectorAll('#categoryTabs .cat-tab');
    tabs.forEach(function (tab) {
      if (tab.dataset.kmlDecorated) return;
      var clean = stripEmoji(tab.textContent);
      var iconName = CAT_ICON_MAP[clean] || 'sparkle';
      tab.innerHTML = ic(iconName) + clean;
      tab.dataset.kmlDecorated = '1';
    });
  }

  function decorateDynamicLists() {
    decorateCategoryTabs();

    // 菜谱模板标题去 Emoji 换手绘锅具图标
    document.querySelectorAll('#recipeTemplateList .recipe-title').forEach(function (el) {
      if (el.dataset.kmlDecorated) return;
      el.innerHTML = ic('wok') + stripEmoji(el.textContent);
      el.dataset.kmlDecorated = '1';
    });

    // 舞台子工具栏去 Emoji
    document.querySelectorAll('#stageSubToolbar .stage-tool-btn').forEach(function (btn) {
      if (btn.dataset.kmlDecorated) return;
      btn.textContent = stripEmoji(btn.textContent);
      btn.dataset.kmlDecorated = '1';
    });
  }

  function mountKitchenMobileLayout() {
    var app = document.getElementById('app');
    var topHeader = app && app.querySelector('.top-header');
    var stageWrap = app && app.querySelector('.stage-canvas-wrap');
    if (!app || !topHeader || !stageWrap) return;
    if (document.body.classList.contains('kml-active')) return;

    injectSvgSprite();
    document.body.classList.add('kml-active');

    /* -------------------- 1. 重编排顶部紧凑栏 + 5 步 Stepper -------------------- */
    var brandPlaque = topHeader.querySelector('.brand-plaque');
    var undoBtn = document.getElementById('undoBtn');
    var redoBtn = document.getElementById('redoBtn');
    var recipesBtn = document.getElementById('openRecipesBtn');
    var galleryBtn = document.getElementById('openGalleryBtn');
    var soundBtn = document.getElementById('soundSwitchBtn');
    var clearBtn = document.getElementById('clearStageBtn');
    var randomBtn = document.getElementById('randomRecipeBtn');
    var exportBtn = document.getElementById('exportShowcaseBtn');
    var customUploadBtn = document.getElementById('openCustomUploadBtn');
    var saveDraftBtn = document.getElementById('saveDraftBtn');

    var headerRow = document.createElement('div');
    headerRow.className = 'kml-header-row';

    var brandLeft = document.createElement('div');
    brandLeft.className = 'kml-brand-left';
    if (brandPlaque) {
      var bSpan = brandPlaque.querySelector('span');
      if (bSpan) bSpan.innerHTML = ic('wok') + stripEmoji(bSpan.textContent);
      brandLeft.appendChild(brandPlaque);
    }

    var topActions = document.createElement('div');
    topActions.className = 'kml-top-actions';

    if (undoBtn) {
      undoBtn.innerHTML = ic('undo');
      undoBtn.classList.add('kml-icon-btn');
      topActions.appendChild(undoBtn);
    }
    if (redoBtn) {
      redoBtn.innerHTML = ic('redo');
      redoBtn.classList.add('kml-icon-btn');
      topActions.appendChild(redoBtn);
    }
    if (recipesBtn) {
      recipesBtn.innerHTML = ic('book') + '菜谱';
      topActions.appendChild(recipesBtn);
    }
    if (galleryBtn) {
      galleryBtn.innerHTML = ic('box') + '作品';
      topActions.appendChild(galleryBtn);
    }

    var soundMuted = false;
    function renderSoundIcon() {
      if (!soundBtn) return;
      soundBtn.className = 'cute-btn kml-icon-btn' + (soundMuted ? ' kml-muted' : '');
      soundBtn.title = soundMuted ? '音效：关' : '音效：开';
      soundBtn.innerHTML = ic(soundMuted ? 'sound-off' : 'sound-on');
    }
    if (soundBtn) {
      renderSoundIcon();
      topActions.appendChild(soundBtn);
      // 监听原 onclick 写入的文本变化，立即同步为矢量 SVG
      var soundObs = new MutationObserver(function () {
        var txt = soundBtn.textContent || '';
        if (txt.indexOf('关') >= 0) soundMuted = true;
        else if (txt.indexOf('开') >= 0) soundMuted = false;
        soundObs.disconnect();
        renderSoundIcon();
        soundObs.observe(soundBtn, { childList: true, characterData: true, subtree: true });
      });
      soundObs.observe(soundBtn, { childList: true, characterData: true, subtree: true });
    }

    headerRow.appendChild(brandLeft);
    headerRow.appendChild(topActions);

    var stepper = document.createElement('div');
    stepper.className = 'kml-stepper';
    var stepButtons = [];
    MODES.forEach(function (m, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'kml-step-item' + (idx === 0 ? ' active' : '');
      b.dataset.mode = m.key;
      b.textContent = (idx + 1) + '.' + m.label;
      b.addEventListener('click', function () {
        var origBtn = document.querySelector('.bottom-mode-bar .mode-btn[data-mode="' + m.key + '"]');
        if (origBtn) origBtn.click();
      });
      stepper.appendChild(b);
      stepButtons.push(b);
    });

    var hiddenStatsBin = document.createElement('div');
    hiddenStatsBin.style.display = 'none';
    var statusPills = topHeader.querySelector('.status-pills');
    if (statusPills) hiddenStatsBin.appendChild(statusPills);
    if (exportBtn) hiddenStatsBin.appendChild(exportBtn);
    app.appendChild(hiddenStatsBin);

    topHeader.innerHTML = '';
    topHeader.appendChild(headerRow);
    topHeader.appendChild(stepper);

    /* -------------------- 2. 舞台左上角微 HUD + 右上角快捷浮囊/清空 -------------------- */
    var miniHud = document.createElement('div');
    miniHud.className = 'kml-mini-hud';
    miniHud.innerHTML =
      '<div class="kml-hud-row"><span class="kml-hud-dot" style="background:#FF8E71;"></span><span id="kmlHudCount">0 份</span></div>' +
      '<div class="kml-hud-row"><span class="kml-hud-dot" style="background:#FFB74D;"></span><span id="kmlHudHeat">中火 55°</span></div>' +
      '<div class="kml-hud-row"><span class="kml-hud-dot" style="background:#66BB6A;"></span><span id="kmlHudCook">熟度 0%</span></div>';
    stageWrap.appendChild(miniHud);

    var stageTr = document.createElement('div');
    stageTr.className = 'kml-stage-tr';

    // 舞台左侧常驻「实时味型微胶囊」+ 点击展开「我的调味小配方」浮卡
    var FLAVOR_META = [
      { key: 'salty', label: '咸', color: '#8FB8DE' },
      { key: 'sweet', label: '甜', color: '#F6B86B' },
      { key: 'sour',  label: '酸', color: '#E8D258' },
      { key: 'spicy', label: '辣', color: '#E86352' },
      { key: 'umami', label: '鲜', color: '#C48B62' },
      { key: 'aroma', label: '香', color: '#78B87E' }
    ];
    var flavorWidget = document.createElement('div');
    flavorWidget.className = 'kml-flavor-widget';
    flavorWidget.innerHTML =
      '<button type="button" class="kml-flavor-pill" id="kmlFlavorPill" title="点击展开/收起实时调味小配方">' +
        '<div class="kml-flavor-pill-head">' +
          '<span id="kmlFlavorSummaryMini">家常均衡</span>' +
          '<span class="kml-flavor-pill-caret">▾</span>' +
        '</div>' +
        '<div class="kml-flavor-mini-bars">' +
          FLAVOR_META.map(function (f) {
            return '<div class="kml-mini-col" title="' + f.label + '"><div class="kml-mini-bar-fill" data-kfmini="' + f.key + '" style="height:20%;background:' + f.color + ';"></div></div>';
          }).join('') +
        '</div>' +
      '</button>' +
      '<div class="kml-flavor-popover" id="kmlFlavorPopover">' +
        '<div class="kml-fp-head">' +
          '<span>' + ic('salt') + '实时调味小配方</span>' +
          '<span class="kml-fp-tag" id="kmlFlavorTagPop">家常均衡</span>' +
        '</div>' +
        '<div class="kml-fp-list">' +
          FLAVOR_META.map(function (f) {
            return '<div class="kml-fp-row">' +
              '<span class="kml-fp-lbl">' + f.label + '味</span>' +
              '<div class="kml-fp-track"><div class="kml-fp-fill" data-kfpbar="' + f.key + '" style="width:20%;background:' + f.color + ';"></div></div>' +
              '<span class="kml-fp-val" data-kfpval="' + f.key + '">20%</span>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="kml-fp-foot">' +
          '<span>系统按实际加料自动演算</span>' +
          '<button type="button" class="kml-fp-btn" id="kmlFpClose">收起</button>' +
        '</div>' +
      '</div>';
    stageWrap.appendChild(flavorWidget);

    var flavorPillBtn = document.getElementById('kmlFlavorPill');
    var lastFlavorSig = '';
    var pulseTimer = null;

    function computeFlavorFormulaTag(vals) {
      var s = vals.salty || 0, sw = vals.sweet || 0, so = vals.sour || 0,
          sp = vals.spicy || 0, u = vals.umami || 0, a = vals.aroma || 0;
      if (sp >= 55 && a >= 35) return '川香麻辣';
      if (sp >= 45 && so >= 35) return '酸辣过瘾';
      if (sw >= 42 && so >= 35) return '酸甜开胃';
      if (s >= 55 && u >= 45) return '浓油赤酱';
      if (u >= 52 && a >= 40) return '鲜香浓郁';
      if (sw >= 50) return '蜜汁微甜';
      if (sp >= 45) return '香辣带劲';
      if (so >= 45) return '清爽酸香';
      if (s + sw + so + sp + u + a < 95) return '原味清淡';
      return '家常均衡';
    }

    function syncLiveFlavorHud(shouldPulse) {
      var vals = {};
      document.querySelectorAll('.flavor-range').forEach(function (sl) {
        var k = sl.dataset.f;
        if (k) vals[k] = Number(sl.value) || 0;
      });
      var sig = FLAVOR_META.map(function (f) { return vals[f.key] || 0; }).join(',');
      var changed = lastFlavorSig && sig !== lastFlavorSig;
      lastFlavorSig = sig;

      var tag = computeFlavorFormulaTag(vals);
      var miniTagEl = document.getElementById('kmlFlavorSummaryMini');
      var popTagEl = document.getElementById('kmlFlavorTagPop');
      var origTagEl = document.getElementById('flavorSummaryTag');
      if (miniTagEl) miniTagEl.textContent = tag;
      if (popTagEl) popTagEl.textContent = tag;
      if (origTagEl && origTagEl.textContent !== tag) origTagEl.textContent = tag;

      FLAVOR_META.forEach(function (f) {
        var v = Math.max(0, Math.min(100, Math.round(vals[f.key] || 0)));
        var mb = flavorWidget.querySelector('[data-kfmini="' + f.key + '"]');
        var pb = flavorWidget.querySelector('[data-kfpbar="' + f.key + '"]');
        var pv = flavorWidget.querySelector('[data-kfpval="' + f.key + '"]');
        if (mb) mb.style.height = Math.max(12, v) + '%';
        if (pb) pb.style.width = v + '%';
        if (pv) pv.textContent = v + '%';
      });

      if ((changed || shouldPulse) && flavorPillBtn) {
        flavorPillBtn.classList.add('pulse');
        if (pulseTimer) clearTimeout(pulseTimer);
        pulseTimer = setTimeout(function () { flavorPillBtn.classList.remove('pulse'); }, 520);
      }
    }

    if (flavorPillBtn) {
      flavorPillBtn.addEventListener('click', function () {
        syncLiveFlavorHud(false);
        flavorWidget.classList.toggle('open');
      });
    }

    // 锁定六维调味滑块为纯系统自动演算（不支持用户手动拖动）
    document.querySelectorAll('.flavor-range').forEach(function (sl) {
      sl.disabled = true;
      sl.setAttribute('aria-readonly', 'true');
    });
    setInterval(function () { syncLiveFlavorHud(false); }, 350);

    var selQuickPill = document.createElement('button');
    selQuickPill.type = 'button';
    selQuickPill.className = 'kml-sel-quick-pill';
    selQuickPill.title = '点击立即调整大小与旋转';
    stageTr.appendChild(selQuickPill);

    // 舞台缩放控制胶囊（支持点击缩放 + 手机双指捏合平移 + 鼠标滚轮缩放）
    var zoomPill = document.createElement('div');
    zoomPill.className = 'kml-zoom-pill';
    zoomPill.innerHTML =
      '<button type="button" class="kml-zoom-btn" id="kmlZoomOut" title="缩小">−</button>' +
      '<span class="kml-zoom-val" id="kmlZoomVal" title="点击复原 1.0x">1.0×</span>' +
      '<button type="button" class="kml-zoom-btn" id="kmlZoomIn" title="放大查看">＋</button>';
    stageTr.appendChild(zoomPill);

    if (clearBtn) {
      clearBtn.innerHTML = ic('trash') + '清空';
      stageTr.appendChild(clearBtn);
    }
    stageWrap.appendChild(stageTr);

    // 缩放与双指平移引擎（CSS transform 缩放，getBoundingClientRect 自动保持画布触控坐标 100% 精准）
    var kitchenCanvas = document.getElementById('kitchenCanvas');
    var zoomValEl = document.getElementById('kmlZoomVal');
    var zoomInBtn = document.getElementById('kmlZoomIn');
    var zoomOutBtn = document.getElementById('kmlZoomOut');
    var view = { scale: 1, x: 0, y: 0 };

    function clampView() {
      view.scale = Math.max(1, Math.min(2.4, view.scale));
      if (view.scale <= 1.01) {
        view.scale = 1;
        view.x = 0;
        view.y = 0;
        return;
      }
      var rect = stageWrap.getBoundingClientRect();
      var maxX = rect.width * (view.scale - 1) * 0.52;
      var maxY = rect.height * (view.scale - 1) * 0.52;
      view.x = Math.max(-maxX, Math.min(maxX, view.x));
      view.y = Math.max(-maxY, Math.min(maxY, view.y));
    }

    function applyViewTransform() {
      clampView();
      if (kitchenCanvas) {
        kitchenCanvas.style.transform = view.scale === 1
          ? ''
          : 'translate(' + view.x.toFixed(1) + 'px, ' + view.y.toFixed(1) + 'px) scale(' + view.scale.toFixed(3) + ')';
      }
      if (zoomValEl) {
        zoomValEl.textContent = view.scale.toFixed(1) + '×';
        zoomValEl.classList.toggle('zoomed', view.scale > 1.01);
      }
    }

    if (zoomInBtn) {
      zoomInBtn.addEventListener('click', function () {
        var wasOne = view.scale <= 1.01;
        view.scale = +(view.scale + 0.35).toFixed(2);
        // 备菜模式下首次放大时，自动轻微向右侧砧板居中聚焦
        if (wasOne && currentModeIdx === 0) {
          var r = stageWrap.getBoundingClientRect();
          view.x = -r.width * 0.14;
        }
        applyViewTransform();
      });
    }
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener('click', function () {
        view.scale = +(view.scale - 0.35).toFixed(2);
        applyViewTransform();
      });
    }
    if (zoomValEl) {
      zoomValEl.addEventListener('click', function () {
        view.scale = 1;
        view.x = 0;
        view.y = 0;
        applyViewTransform();
      });
    }

    // 桌面端滚轮缩放
    stageWrap.addEventListener('wheel', function (e) {
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.18 : -0.18;
      view.scale = +(view.scale + delta).toFixed(2);
      applyViewTransform();
    }, { passive: false });

    // 手机端双指捏合缩放 + 双指平移
    var pinchState = null;
    stageWrap.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        var t0 = e.touches[0], t1 = e.touches[1];
        pinchState = {
          dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1,
          midX: (t0.clientX + t1.clientX) * 0.5,
          midY: (t0.clientY + t1.clientY) * 0.5,
          startScale: view.scale,
          startX: view.x,
          startY: view.y
        };
        if (kitchenCanvas) kitchenCanvas.classList.add('kml-pinching');
      }
    }, { passive: true });

    stageWrap.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinchState) {
        e.preventDefault();
        var t0 = e.touches[0], t1 = e.touches[1];
        var dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        var midX = (t0.clientX + t1.clientX) * 0.5;
        var midY = (t0.clientY + t1.clientY) * 0.5;
        view.scale = pinchState.startScale * (dist / pinchState.dist);
        view.x = pinchState.startX + (midX - pinchState.midX);
        view.y = pinchState.startY + (midY - pinchState.midY);
        applyViewTransform();
      }
    }, { passive: false });

    stageWrap.addEventListener('touchend', function (e) {
      if (e.touches.length < 2 && pinchState) {
        pinchState = null;
        if (kitchenCanvas) kitchenCanvas.classList.remove('kml-pinching');
      }
    }, { passive: true });

    // 火力滑块标签去 Emoji 换火焰 SVG
    var heatControlBox = document.getElementById('heatControlBox');
    if (heatControlBox && heatControlBox.firstElementChild) {
      heatControlBox.firstElementChild.innerHTML = ic('flame') + '火力';
    }

    var hintBadge = document.getElementById('stageHintBadge');
    if (hintBadge) {
      hintBadge.title = '点击收起/展开提示';
      hintBadge.addEventListener('click', function () {
        hintBadge.classList.toggle('kml-collapsed');
      });
    }

    /* -------------------- 3. 构建底部拇指控制坞（对标 调酒.html） -------------------- */
    var dock = document.createElement('section');
    dock.className = 'kml-bottom-dock';

    var handleWrap = document.createElement('div');
    handleWrap.className = 'kml-dock-handle-wrap';
    handleWrap.title = '点击收起/展开底部面板';
    var handle = document.createElement('div');
    handle.className = 'kml-dock-handle';
    handleWrap.appendChild(handle);
    handleWrap.addEventListener('click', function () {
      dock.classList.toggle('collapsed');
    });

    var dockHead = document.createElement('div');
    dockHead.className = 'kml-dock-head';

    var dockTitle = document.createElement('div');
    dockTitle.className = 'kml-dock-title';
    dockTitle.textContent = MODES[0].dockTitle;

    var subTabsWrap = document.createElement('div');
    subTabsWrap.className = 'kml-dock-sub-tabs';
    var SUB_TABS = [
      { id: 'ing', label: '食材库' },
      { id: 'tools', label: '工具/锅具' },
      { id: 'info', label: '味型/详情', dot: true }
    ];
    var subTabBtns = {};
    var dockPanes = {};

    var dockBody = document.createElement('div');
    dockBody.className = 'kml-dock-body';

    function switchDockTab(tabId) {
      dock.classList.remove('collapsed');
      Object.keys(subTabBtns).forEach(function (k) {
        subTabBtns[k].classList.toggle('active', k === tabId);
        dockPanes[k].classList.toggle('active', k === tabId);
      });
    }

    selQuickPill.addEventListener('click', function () {
      syncLiveFlavorHud(false);
      flavorWidget.classList.toggle('open');
      switchDockTab('info');
    });

    var fpCloseBtn = document.getElementById('kmlFpClose');
    if (fpCloseBtn) {
      fpCloseBtn.addEventListener('click', function () {
        flavorWidget.classList.remove('open');
      });
    }

    SUB_TABS.forEach(function (t, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kml-sub-tab' + (i === 0 ? ' active' : '');
      btn.textContent = t.label;
      if (t.dot) {
        var dot = document.createElement('span');
        dot.className = 'kml-badge-dot';
        btn.appendChild(dot);
      }
      btn.addEventListener('click', function () { switchDockTab(t.id); });
      subTabsWrap.appendChild(btn);
      subTabBtns[t.id] = btn;

      var pane = document.createElement('div');
      pane.className = 'kml-dock-pane' + (i === 0 ? ' active' : '');
      dockBody.appendChild(pane);
      dockPanes[t.id] = pane;
    });

    dockHead.appendChild(dockTitle);
    dockHead.appendChild(subTabsWrap);

    // 原位迁入原有 DOM
    var catTabs = document.getElementById('categoryTabs');
    var ingGrid = document.getElementById('ingredientGrid');
    if (catTabs) dockPanes.ing.appendChild(catTabs);
    if (ingGrid) dockPanes.ing.appendChild(ingGrid);

    var toolsWrap = document.createElement('div');
    toolsWrap.className = 'kml-tools-pane-wrap';
    var stageSubToolbar = document.getElementById('stageSubToolbar');
    if (stageSubToolbar) toolsWrap.appendChild(stageSubToolbar);
    dockPanes.tools.appendChild(toolsWrap);

    var inspectorBody = document.querySelector('.panel-card.right-inspector .inspector-body');
    if (inspectorBody) {
      // 替换六维味型滑块左侧 Emoji 为手绘 SVG
      inspectorBody.querySelectorAll('.prop-row > span:first-child').forEach(function (sp) {
        var clean = stripEmoji(sp.textContent);
        if (FLAVOR_ICON_MAP[clean]) {
          sp.innerHTML = ic(FLAVOR_ICON_MAP[clean]) + clean;
        }
      });
      dockPanes.info.appendChild(inspectorBody);
    }

    // 坞底主操作行
    var actionRow = document.createElement('div');
    actionRow.className = 'kml-dock-action-row';

    var leftOps = document.createElement('div');
    leftOps.className = 'kml-dock-left-ops';
    if (customUploadBtn) {
      customUploadBtn.style.padding = '';
      customUploadBtn.style.fontSize = '';
      customUploadBtn.innerHTML = ic('plus') + '自定义';
      leftOps.appendChild(customUploadBtn);
    }
    if (randomBtn) {
      randomBtn.innerHTML = ic('dice') + '随机菜';
      leftOps.appendChild(randomBtn);
    }
    if (saveDraftBtn) {
      saveDraftBtn.style.padding = '';
      saveDraftBtn.style.fontSize = '';
      saveDraftBtn.innerHTML = ic('save') + '存草稿';
      leftOps.appendChild(saveDraftBtn);
    }

    var primaryNextBtn = document.createElement('button');
    primaryNextBtn.type = 'button';
    primaryNextBtn.className = 'kml-primary-next-btn';
    primaryNextBtn.textContent = '下一步：炒菜 →';

    actionRow.appendChild(leftOps);
    actionRow.appendChild(primaryNextBtn);

    dock.appendChild(handleWrap);
    dock.appendChild(dockHead);
    dock.appendChild(dockBody);
    dock.appendChild(actionRow);
    app.appendChild(dock);

    /* -------------------- 4. 弹窗标题与按钮统一手绘 SVG 化 -------------------- */
    var modalTitleMap = [
      ['#recipesModal .modal-title', 'book'],
      ['#customUploadModal .modal-title', 'veg'],
      ['#showcaseModal .modal-title', 'sparkle'],
      ['#galleryModal .modal-title', 'box']
    ];
    modalTitleMap.forEach(function (pair) {
      var el = document.querySelector(pair[0]);
      if (el) el.innerHTML = ic(pair[1]) + stripEmoji(el.textContent);
    });
    document.querySelectorAll('.modal-head .icon-only').forEach(function (btn) {
      btn.innerHTML = ic('close');
    });
    var dlBtn = document.getElementById('downloadPngBtn');
    if (dlBtn) dlBtn.innerHTML = ic('download') + stripEmoji(dlBtn.textContent);
    var saveDbBtn = document.getElementById('saveArtworkDbBtn');
    if (saveDbBtn) saveDbBtn.innerHTML = ic('box') + stripEmoji(saveDbBtn.textContent);

    /* -------------------- 5. 实时状态同步引擎 -------------------- */
    var currentModeIdx = 0;

    function syncModeState() {
      var activeOrig = document.querySelector('.bottom-mode-bar .mode-btn.active');
      var modeKey = activeOrig ? activeOrig.dataset.mode : 'prep';
      var idx = MODES.findIndex(function (m) { return m.key === modeKey; });
      if (idx < 0) idx = 0;
      currentModeIdx = idx;

      stepButtons.forEach(function (btn, i) {
        btn.classList.toggle('active', i === idx);
        btn.classList.toggle('done', i < idx);
      });

      dockTitle.textContent = MODES[idx].dockTitle;

      if (heatControlBox) {
        heatControlBox.style.display = (modeKey === 'stir_fry' || modeKey === 'boil') ? 'flex' : 'none';
      }

      if (idx < MODES.length - 1) {
        primaryNextBtn.textContent = '下一步：' + MODES[idx + 1].label + ' →';
      } else {
        primaryNextBtn.innerHTML = ic('sparkle') + '完成出菜';
      }
      decorateDynamicLists();
    }

    primaryNextBtn.addEventListener('click', function () {
      if (currentModeIdx < MODES.length - 1) {
        var nextKey = MODES[currentModeIdx + 1].key;
        var origBtn = document.querySelector('.bottom-mode-bar .mode-btn[data-mode="' + nextKey + '"]');
        if (origBtn) origBtn.click();
      } else if (exportBtn) {
        exportBtn.click();
      }
    });

    var origModeBar = document.querySelector('.bottom-mode-bar');
    if (origModeBar) {
      new MutationObserver(syncModeState).observe(origModeBar, {
        attributes: true, subtree: true, attributeFilter: ['class']
      });
    }

    // 监听分类标签、子工具栏与菜谱列表重绘，自动替换 Emoji
    ['categoryTabs', 'stageSubToolbar', 'recipeTemplateList'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        new MutationObserver(decorateDynamicLists).observe(el, { childList: true });
      }
    });

    function syncMiniHud() {
      var cEl = document.getElementById('statIngCount');
      var hEl = document.getElementById('statHeatText');
      var kEl = document.getElementById('statCookPct');
      var outC = document.getElementById('kmlHudCount');
      var outH = document.getElementById('kmlHudHeat');
      var outK = document.getElementById('kmlHudCook');
      if (cEl && outC) outC.textContent = cEl.textContent;
      if (hEl && outH) outH.textContent = hEl.textContent;
      if (kEl && outK) outK.textContent = '熟度 ' + kEl.textContent;
    }
    ['statIngCount', 'statHeatText', 'statCookPct'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        new MutationObserver(syncMiniHud).observe(el, {
          characterData: true, childList: true, subtree: true
        });
      }
    });

    var selNameEl = document.getElementById('selItemName');
    function syncSelAlert() {
      if (!selNameEl || !subTabBtns.info) return;
      var txt = stripEmoji(selNameEl.textContent || '');
      var hasSel = txt.length > 0 && txt !== '未选中食材';
      subTabBtns.info.classList.toggle('has-alert', hasSel);
      if (hasSel) {
        selQuickPill.innerHTML = ic('sliders') + '调:' + txt;
        selQuickPill.classList.add('show');
      } else {
        selQuickPill.classList.remove('show');
      }
    }
    if (selNameEl) {
      new MutationObserver(syncSelAlert).observe(selNameEl, {
        characterData: true, childList: true, subtree: true
      });
    }

    syncModeState();
    syncMiniHud();
    syncSelAlert();
    syncLiveFlavorHud(false);
    decorateDynamicLists();

    window.KitchenMobileLayout = {
      switchDockTab: switchDockTab,
      syncModeState: syncModeState,
      syncMiniHud: syncMiniHud,
      decorateDynamicLists: decorateDynamicLists
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountKitchenMobileLayout);
  } else {
    mountKitchenMobileLayout();
  }
})();
