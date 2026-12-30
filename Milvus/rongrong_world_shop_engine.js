/**
 * 绒绒世界 · 可视化杂货铺独立引擎 (Milvus/rongrong_world_shop_engine.js)
 * 职责：
 * 1. 1200x2328 坐标锁定卷轴舞台（对照 绒绒杂货铺.jpg / 杂货铺-参考.jpg）
 * 2. 基于 物品栏1.png (309x489) 的三列可视化商品货架与 5 槽精准排版
 * 3. 承接全部现有兑换规则（毛团换 1/5 券、钱币换 5 券、试玩补给 +10 券）并触发三重持久化
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-shop-root';
  var STYLE_ID = 'rongrong-shop-styles';

  var BG_RAW_PATH = '绒绒/图片文件/绒绒杂货铺.jpg';
  var CARD_RAW_PATH = '绒绒/图片文件/物品栏1.png';
  var STAGE = { width: 1200, height: 2328, aspect: 1200 / 2328 };

  // 极简手绘礼袋 SVG（零 Emoji）
  var GIFT_POUCH_SVG = [
    '<svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
    '  <path d="M29 22c2-7 8-10 11-5 3-5 9-2 11 5" stroke="#B65B3A" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
    '  <path d="M26 26h28l6 10c4 8 3 22-4 28-5 4-27 4-32 0-7-6-8-20-4-28l6-10z" fill="#F2C879" stroke="#7A4C24" stroke-width="3" stroke-linejoin="round"/>',
    '  <path d="M27 30c8 4 18 4 26 0" stroke="#B65B3A" stroke-width="3.2" stroke-linecap="round"/>',
    '  <circle cx="40" cy="48" r="7" fill="#FFF4D8" stroke="#7A4C24" stroke-width="2.4"/>',
    '  <path d="M40 44v8M36 48h8" stroke="#C4623C" stroke-width="2.4" stroke-linecap="round"/>',
    '</svg>'
  ].join('');

  var _isOpen = false;
  var _opts = null;
  var _stageEl = null;
  var _resizeHandler = null;
  var _keyHandler = null;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function readWalletBalance() {
    try {
      var v = Number(global.localStorage.getItem('t8_wallet_balance'));
      return Number.isFinite(v) ? v : null;
    } catch (e) {
      return null;
    }
  }

  function deductWalletBalance(amount) {
    try {
      var bal = readWalletBalance();
      if (bal === null || bal < amount) return false;
      global.localStorage.setItem('t8_wallet_balance', String(bal - amount));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSave() {
    if (_opts && typeof _opts.getSave === 'function') return _opts.getSave();
    return (_opts && _opts.save) || null;
  }

  function notifyToast(msg) {
    if (_opts && typeof _opts.showToast === 'function') {
      _opts.showToast(msg);
    }
  }

  function getShopItems() {
    var catData = global.RongrongWorldData;
    var dogData = global.RongrongWorldDogData;
    var cfg = (catData && catData.DEFAULT_SAVE_CONFIG) || { dustPerToken: 30, walletCoinPerToken: 20 };
    var catHammerUrl = catData ? catData.getAssetUrl('hammerSprite') : encodeAssetPath('绒绒/图片文件/锤子.png');
    var dogHammerUrl = dogData ? dogData.getAssetUrl('dogHammerSprite') : catHammerUrl;

    var items = [
      {
        id: 'dust_1',
        name: '敲锤券',
        stockText: '不限',
        qtyText: '×1',
        costType: 'dust',
        costAmount: cfg.dustPerToken,
        costText: String(cfg.dustPerToken),
        grantTokens: 1,
        iconType: 'img',
        iconSrc: catHammerUrl
      },
      {
        id: 'dust_5',
        name: '敲锤券组',
        stockText: '不限',
        qtyText: '×5',
        costType: 'dust',
        costAmount: cfg.dustPerToken * 5,
        costText: String(cfg.dustPerToken * 5),
        grantTokens: 5,
        iconType: 'img',
        iconSrc: catHammerUrl
      }
    ];

    if (readWalletBalance() !== null) {
      items.push({
        id: 'coin_5',
        name: '钱币换券',
        stockText: '不限',
        qtyText: '×5',
        costType: 'coin',
        costAmount: cfg.walletCoinPerToken * 5,
        costText: (cfg.walletCoinPerToken * 5) + '钱',
        grantTokens: 5,
        iconType: 'img',
        iconSrc: dogHammerUrl
      });
    }

    items.push({
      id: 'free_10',
      name: '试玩补给',
      stockText: '不限',
      qtyText: '×10',
      costType: 'free',
      costAmount: 0,
      costText: '免费',
      grantTokens: 10,
      iconType: 'svg',
      iconSvg: GIFT_POUCH_SVG
    });

    return items;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-shop-root {',
      '  position: fixed; inset: 0; z-index: 9700;',
      '  background: rgba(14, 10, 9, 0.72); backdrop-filter: blur(3px);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrShopFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrShopFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-shop-stage {',
      '  position: relative; overflow: hidden;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);',
      '}',
      '.rr-shop-close-hit {',
      '  position: absolute; left: 84.5%; top: 15.4%; width: 9.8%; height: 4.6%; z-index: 60;',
      '  background: transparent; border: none; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-shop-balance {',
      '  position: absolute; left: 10.5%; top: 27.5%; width: 79.0%; z-index: 50;',
      '  display: flex; align-items: center; justify-content: center; gap: 12px;',
      '  color: #6B4F35; font-size: clamp(10px, 2.8cqw, 13px); font-weight: 700;',
      '  pointer-events: none; white-space: nowrap;',
      '}',
      '.rr-shop-balance b { color: #A65226; }',
      '.rr-shop-shelf {',
      '  position: absolute; left: 10.2%; top: 30.8%; width: 79.6%; height: 53.6%; z-index: 45;',
      '  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  align-content: start; gap: 10px 8px;',
      '  overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 2px;',
      '  box-sizing: border-box; scrollbar-width: none;',
      '}',
      '.rr-shop-shelf::-webkit-scrollbar { display: none; }',
      '.rr-shop-card {',
      '  position: relative; width: 100%; aspect-ratio: 309 / 489;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  container-type: inline-size;',
      '}',
      '.rr-shop-card-stock {',
      '  position: absolute; left: 55.5%; top: 11.2%; z-index: 5; pointer-events: none;',
      '  color: #7D6247; font-size: clamp(8.5px, 11.0cqw, 11.5px); font-weight: 700; white-space: nowrap;',
      '}',
      '.rr-shop-card-visual {',
      '  position: absolute; left: 14.0%; top: 22.0%; width: 72.0%; height: 42.5%; z-index: 4;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;',
      '  pointer-events: none;',
      '}',
      '.rr-shop-card-visual img {',
      '  width: 66%; max-height: 66%; object-fit: contain;',
      '  filter: drop-shadow(0 3px 5px rgba(42, 32, 24, 0.22));',
      '}',
      '.rr-shop-card-visual svg { width: 64%; height: 64%; }',
      '.rr-shop-card-name {',
      '  color: #463A32; font-size: clamp(8.5px, 11.2cqw, 11.5px); font-weight: 800;',
      '  text-align: center; line-height: 1.1; white-space: nowrap;',
      '}',
      '.rr-shop-card-qty {',
      '  position: absolute; right: 11.8%; bottom: 35.0%; z-index: 6; pointer-events: none;',
      '  min-width: 24%; text-align: center;',
      '  color: #5C402B; font-size: clamp(8px, 10.5cqw, 11px); font-weight: 800; line-height: 1;',
      '}',
      '.rr-shop-card-cost {',
      '  position: absolute; left: 53.0%; top: 66.8%; z-index: 6; pointer-events: none;',
      '  color: #6E4A26; font-size: clamp(9px, 11.5cqw, 12px); font-weight: 800; white-space: nowrap;',
      '}',
      '.rr-shop-card-buy {',
      '  position: absolute; left: 11.5%; top: 77.2%; width: 77.0%; height: 15.2%; z-index: 10;',
      '  background: transparent; border: none; padding: 0; border-radius: 6px;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  transition: background 0.14s ease;',
      '}',
      '.rr-shop-card-buy:active:not(:disabled) { background: rgba(120, 72, 28, 0.16); }',
      '.rr-shop-card-buy:disabled {',
      '  cursor: not-allowed; background: rgba(74, 62, 50, 0.28);',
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

  function canAfford(item, save, walletBal) {
    if (item.costType === 'free') return true;
    if (item.costType === 'dust') return (save.fluffDust || 0) >= item.costAmount;
    if (item.costType === 'coin') return walletBal !== null && walletBal >= item.costAmount;
    return false;
  }

  function handleBuy(item) {
    var save = getSave();
    if (!save) return;

    if (item.costType === 'dust') {
      if ((save.fluffDust || 0) < item.costAmount) {
        notifyToast('绒绒毛团不足');
        return;
      }
      save.fluffDust -= item.costAmount;
      save.tokens += item.grantTokens;
    } else if (item.costType === 'coin') {
      if (!deductWalletBalance(item.costAmount)) {
        notifyToast('小手机钱币余额不足');
        return;
      }
      save.tokens += item.grantTokens;
    } else {
      save.tokens += item.grantTokens;
    }

    if (_opts && typeof _opts.onPersist === 'function') _opts.onPersist();
    if (_opts && typeof _opts.onAfterBuy === 'function') _opts.onAfterBuy();
    if (_opts && typeof _opts.playSfx === 'function') _opts.playSfx('SR');

    notifyToast('兑换成功！获得 ' + item.grantTokens + ' 枚敲锤券');
    renderShelf();
  }

  function renderShelf() {
    if (!_stageEl) return;
    var save = getSave();
    if (!save) return;
    var walletBal = readWalletBalance();
    var cardBgUrl = encodeAssetPath(CARD_RAW_PATH);

    var balEl = _stageEl.querySelector('.rr-shop-balance');
    if (balEl) {
      balEl.innerHTML =
        '<span>敲锤券 <b>' + save.tokens + '</b></span>' +
        '<span>毛团 <b>' + save.fluffDust + '</b></span>' +
        (walletBal !== null ? ('<span>钱币 <b>' + walletBal + '</b></span>') : '');
    }

    var shelfEl = _stageEl.querySelector('.rr-shop-shelf');
    if (!shelfEl) return;
    shelfEl.innerHTML = '';

    var items = getShopItems();
    items.forEach(function (item) {
      var affordable = canAfford(item, save, walletBal);
      var card = document.createElement('div');
      card.className = 'rr-shop-card';
      card.style.backgroundImage = 'url("' + cardBgUrl + '")';

      var visualInner = item.iconType === 'svg'
        ? item.iconSvg
        : ('<img src="' + item.iconSrc + '" alt="' + item.name + '" />');

      card.innerHTML =
        '<div class="rr-shop-card-stock">' + item.stockText + '</div>' +
        '<div class="rr-shop-card-visual">' +
        visualInner +
        '<div class="rr-shop-card-name">' + item.name + '</div>' +
        '</div>' +
        '<div class="rr-shop-card-qty">' + item.qtyText + '</div>' +
        '<div class="rr-shop-card-cost">' + item.costText + '</div>' +
        '<button type="button" class="rr-shop-card-buy" aria-label="兑换 ' + item.name + '" ' + (affordable ? '' : 'disabled') + '></button>';

      card.querySelector('.rr-shop-card-buy').addEventListener('click', function () {
        handleBuy(item);
      });
      shelfEl.appendChild(card);
    });
  }

  function open(options) {
    _opts = options || {};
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
    stage.className = 'rr-shop-stage';
    stage.style.backgroundImage = 'url("' + encodeAssetPath(BG_RAW_PATH) + '")';
    applyStageGeometry(stage);
    _stageEl = stage;

    var closeHit = document.createElement('button');
    closeHit.type = 'button';
    closeHit.className = 'rr-shop-close-hit';
    closeHit.setAttribute('aria-label', '关闭绒绒杂货铺');
    closeHit.addEventListener('click', close);

    var balanceBar = document.createElement('div');
    balanceBar.className = 'rr-shop-balance';

    var shelf = document.createElement('div');
    shelf.className = 'rr-shop-shelf';

    stage.appendChild(closeHit);
    stage.appendChild(balanceBar);
    stage.appendChild(shelf);
    root.appendChild(stage);
    document.body.appendChild(root);

    renderShelf();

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
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldShopEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

