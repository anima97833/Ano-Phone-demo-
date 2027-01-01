/**
 * 躬耕南阳 · 菌林培育 — 白龙无限星空狩猎核心引擎
 * 独立挂载 window.MushroomDragonEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomDragonEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DRG_ASSET = "躬耕南阳-背景/白龙系统/";
  var SHOP_ASSET = "躬耕南阳-背景/商店系统/";
  var PROP_ASSET = "躬耕南阳-背景/道具/";

  var _host = null;
  var _rootEl = null;
  var _isOpen = false;
  var _rafId = 0;
  var _lastTs = 0;

  var _pool = null;
  var _mushrooms = [];
  var _bullets = [];
  var _flyingDrops = [];
  var _seq = 0;

  var _targetId = null;
  var _fireCooldownLeft = 0;
  var _timeLeftSec = 180;
  var _sessionEnded = false;
  var _sessionPropTotal = 0;
  var _sessionProps = { fert_common: 0, fert_epic: 0, nutr_common: 0, nutr_epic: 0 };
  var _sessionKills = 0;

  var _bgOffsetY = 0;
  var _bgTileH = 1200;
  var _heroXFrac = 0.5;
  var _heroYFrac = 0.72;
  var _heroTilt = 0;
  var _heroRecoil = 0;
  var _heroDragging = false;
  var _dragStartX = 0;
  var _dragStartY = 0;
  var _dragHeroStartX = 0.5;
  var _dragHeroStartY = 0.72;
  var _reloadHoldTimer = null;

  function getData() {
    return global.MushroomDragonData || null;
  }

  function getCfg() {
    var D = getData();
    return D ? D.CONFIG : {
      SESSION_DURATION_SEC: 180,
      MAX_ENERGY: 100,
      DEFAULT_ENERGY: 40,
      FEED_ENERGY_GAIN: 20,
      KILL_ENERGY_COST: 4,
      MAX_MAGAZINE: 15,
      STARTER_GIFT_AMMO: 10,
      MAX_ACTIVE_MUSHROOMS: 6,
      BASE_FIRE_COOLDOWN_MS: 380,
      BULLET_SPEED_PX_SEC: 560,
      BG_SCROLL_SPEED_PX_SEC: 54
    };
  }

  function formatCountdown(sec) {
    var s = Math.max(0, Math.ceil(sec));
    var mm = Math.floor(s / 60);
    var ss = String(s % 60).padStart(2, "0");
    return mm + ":" + ss;
  }

  function getDragonState() {
    var cfg = getCfg();
    var st = (_host && typeof _host.getDragonState === "function") ? _host.getDragonState() : null;
    if (!st || typeof st !== "object") {
      st = { energy: cfg.DEFAULT_ENERGY, loadedAmmo: 0, starterGifted: false };
    }
    if (typeof st.energy !== "number" || !isFinite(st.energy)) st.energy = cfg.DEFAULT_ENERGY;
    if (typeof st.loadedAmmo !== "number" || !isFinite(st.loadedAmmo)) st.loadedAmmo = 0;
    st.energy = Math.max(0, Math.min(cfg.MAX_ENERGY, Math.round(st.energy)));
    st.loadedAmmo = Math.max(0, Math.min(cfg.MAX_MAGAZINE, Math.round(st.loadedAmmo)));
    return st;
  }

  function getShopBag() {
    if (_host && typeof _host.getShopBag === "function") {
      return _host.getShopBag() || { sweetPotato: 0, bullet: 0 };
    }
    return { sweetPotato: 0, bullet: 0 };
  }

  function getAssetUrl(file) {
    if (_host && typeof _host.getAssetUrl === "function") return _host.getAssetUrl(file);
    return encodeURI("躬耕南阳-菌子/" + file);
  }

  function toast(msg) {
    if (_host && typeof _host.showToast === "function") _host.showToast(msg);
  }

  function playClick() {
    if (_host && typeof _host.playClick === "function") _host.playClick();
  }

  function playPop(isBig) {
    if (_host && typeof _host.playPop === "function") _host.playPop(Boolean(isBig));
  }

  function playSuccess() {
    if (_host && typeof _host.playSuccess === "function") _host.playSuccess();
  }

  function injectStyles() {
    if (document.getElementById("mg-dragon-style")) return;
    var style = document.createElement("style");
    style.id = "mg-dragon-style";
    style.textContent = [
      "#mg-drg-screen {",
      "  position: fixed; inset: 0; z-index: 270; display: none;",
      "  background: #080A14; overflow: hidden; touch-action: manipulation;",
      "  user-select: none; -webkit-user-select: none;",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "}",
      "#mg-drg-screen.is-open { display: block; }",
      ".mg-drg-sky-wrap { position: absolute; inset: 0; overflow: hidden; }",
      ".mg-drg-bg-tile {",
      "  position: absolute; left: 0; width: 100%; background-image: url('" + DRG_ASSET + "背景.jpg');",
      "  background-size: 100% 100%; background-repeat: no-repeat; will-change: transform;",
      "  pointer-events: none;",
      "}",
      ".mg-drg-bg-tile.is-flipped { transform: scaleY(-1); }",
      ".mg-drg-playfield { position: absolute; inset: 0; z-index: 4; overflow: hidden; touch-action: none; }",
      "/* 顶部右上角倒计时（时钟.png + 倒计时3:00） */",
      ".mg-drg-timer-hud {",
      "  position: absolute; top: max(10px, env(safe-area-inset-top)); right: 12px; z-index: 18;",
      "  display: inline-flex; align-items: center; gap: 6px; pointer-events: none;",
      "}",
      ".mg-drg-clock-img {",
      "  width: 44px; height: 44px; object-fit: contain; display: block;",
      "  filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.55));",
      "}",
      ".mg-drg-timer-text {",
      "  color: #FAF6EC; font-size: 16px; font-weight: 800; letter-spacing: 0.6px;",
      "  font-variant-numeric: tabular-nums;",
      "  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.85);",
      "}",
      ".mg-drg-timer-text.is-urgent { color: #FF9C94; animation: mgDrgPulse 0.9s infinite; }",
      "@keyframes mgDrgPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }",
      "/* 主角白龙 */",
      ".mg-drg-hero {",
      "  position: absolute; width: 112px; height: 124px; margin-left: -56px; margin-top: -62px;",
      "  z-index: 10; pointer-events: none; will-change: transform;",
      "  filter: drop-shadow(0 8px 18px rgba(80, 175, 255, 0.32));",
      "}",
      ".mg-drg-hero img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      "/* 游动蘑菇 */",
      ".mg-drg-mush {",
      "  position: absolute; width: 82px; margin-left: -41px; margin-top: -46px;",
      "  display: flex; flex-direction: column; align-items: center; z-index: 8;",
      "  cursor: pointer; will-change: transform; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-drg-mush-lv {",
      "  font-size: 14px; font-weight: 800; color: #FFFFFF; line-height: 1.1;",
      "  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.92), 0 0 8px rgba(60, 110, 210, 0.6);",
      "  margin-bottom: 3px; pointer-events: none;",
      "}",
      ".mg-drg-hp-track {",
      "  width: 52px; height: 5px; border-radius: 999px; overflow: hidden;",
      "  background: rgba(14, 18, 32, 0.82); border: 1px solid rgba(255, 255, 255, 0.35);",
      "  margin-bottom: 4px; pointer-events: none;",
      "}",
      ".mg-drg-hp-fill {",
      "  height: 100%; width: 100%; border-radius: 999px;",
      "  background: linear-gradient(90deg, #7CE69B 0%, #F5D061 100%);",
      "  transition: width 0.14s ease;",
      "}",
      ".mg-drg-mush-sprite-wrap {",
      "  position: relative; width: 66px; height: 66px;",
      "  display: flex; align-items: center; justify-content: center; pointer-events: none;",
      "}",
      ".mg-drg-mush-sprite-wrap img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.55));",
      "}",
      ".mg-drg-mush-sprite-wrap img.stage-s { transform: scale(1.62); }",
      ".mg-drg-mush-sprite-wrap img.stage-m { transform: scale(1.28); }",
      ".mg-drg-mush-sprite-wrap img.stage-l { transform: scale(1.04); }",
      ".mg-drg-mush.is-targeted .mg-drg-mush-sprite-wrap::after {",
      "  content: ''; position: absolute; inset: -4px; border-radius: 50%;",
      "  border: 2px dashed rgba(130, 224, 255, 0.92);",
      "  box-shadow: 0 0 14px rgba(104, 206, 255, 0.55);",
      "  animation: mgDrgLockSpin 3.4s linear infinite;",
      "}",
      "@keyframes mgDrgLockSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }",
      ".mg-drg-mush.is-hit .mg-drg-mush-sprite-wrap img { filter: brightness(1.9) drop-shadow(0 0 8px #FFF); }",
      "/* 子弹与飞向背包的金币 */",
      ".mg-drg-bullet {",
      "  position: absolute; width: 22px; height: 22px; margin-left: -11px; margin-top: -11px;",
      "  z-index: 12; pointer-events: none; will-change: transform;",
      "  filter: drop-shadow(0 0 6px rgba(255, 240, 190, 0.85));",
      "}",
      ".mg-drg-bullet img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-drg-fly-coin {",
      "  position: absolute; width: 26px; height: 26px; margin-left: -13px; margin-top: -13px;",
      "  z-index: 24; pointer-events: none; will-change: transform;",
      "  filter: drop-shadow(0 0 8px rgba(255, 224, 130, 0.9));",
      "}",
      ".mg-drg-fly-coin img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-drg-fx-text {",
      "  position: absolute; z-index: 25; pointer-events: none;",
      "  font-size: 14px; font-weight: 800; color: #FFE58F;",
      "  text-shadow: 0 2px 5px rgba(0, 0, 0, 0.88); white-space: nowrap;",
      "  animation: mgDrgFloatUp 0.72s ease-out forwards;",
      "}",
      "@keyframes mgDrgFloatUp {",
      "  0% { opacity: 0; transform: translate(-50%, 0) scale(0.85); }",
      "  22% { opacity: 1; transform: translate(-50%, -10px) scale(1.06); }",
      "  100% { opacity: 0; transform: translate(-50%, -36px) scale(0.95); }",
      "}",
      "/* 底部进攻状态控制面板（1182x260 严格等比容器） */",
      ".mg-drg-bottom-dock {",
      "  position: absolute; left: 0; right: 0; bottom: 0; z-index: 20;",
      "  display: flex; justify-content: center; pointer-events: none;",
      "  padding-bottom: env(safe-area-inset-bottom);",
      "}",
      ".mg-drg-bottom-bar {",
      "  position: relative; width: 100%; max-width: 520px; aspect-ratio: 1182 / 260;",
      "  background: url('" + DRG_ASSET + "进攻状态-底部.png') no-repeat center / 100% 100%;",
      "  container-type: inline-size; pointer-events: auto;",
      "}",
      ".mg-drg-back-btn {",
      "  position: absolute; left: 1.5%; top: 2%; width: 11.5%; height: 48%;",
      "  border: none; background: transparent; cursor: pointer; padding: 0; border-radius: 50%;",
      "}",
      ".mg-drg-back-btn:active { transform: scale(0.9); }",
      ".mg-drg-stat-num {",
      "  position: absolute; left: 6.0%; width: 12.6%; text-align: center;",
      "  font-size: 2.35cqw; font-weight: 800; color: #F7EFE2; line-height: 1;",
      "  font-variant-numeric: tabular-nums; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);",
      "  pointer-events: none;",
      "}",
      ".mg-drg-stat-num.is-energy { top: 56.5%; }",
      ".mg-drg-stat-num.is-ammo { top: 83.2%; }",
      ".mg-drg-energy-track {",
      "  position: absolute; left: 19.6%; top: 55.6%; width: 30.8%; height: 11.2%;",
      "  border-radius: 999px; overflow: hidden; pointer-events: none;",
      "}",
      ".mg-drg-energy-fill {",
      "  height: 100%; width: 40%; border-radius: 999px;",
      "  background: linear-gradient(90deg, #5BA8FF 0%, #98D4FF 100%);",
      "  box-shadow: 0 0 8px rgba(102, 184, 255, 0.72);",
      "  transition: width 0.24s cubic-bezier(0.22, 1.15, 0.36, 1);",
      "}",
      ".mg-drg-ammo-slots {",
      "  position: absolute; left: 19.7%; top: 80.4%; width: 30.4%; height: 13.8%;",
      "  display: grid; grid-template-columns: repeat(15, 1fr); gap: 1.2%;",
      "  padding: 0.4% 0.5%; box-sizing: border-box; pointer-events: none;",
      "}",
      ".mg-drg-ammo-cell {",
      "  width: 100%; height: 100%; border-radius: 2px;",
      "  background: rgba(56, 36, 26, 0.35); transition: background 0.14s ease, box-shadow 0.14s ease;",
      "}",
      ".mg-drg-ammo-cell.is-loaded {",
      "  background: linear-gradient(180deg, #FFE484 0%, #D99B32 100%);",
      "  box-shadow: 0 0 4px rgba(255, 224, 122, 0.8);",
      "}",
      ".mg-drg-potato-count {",
      "  position: absolute; left: 67.2%; top: 28.5%; font-size: 2.35cqw; font-weight: 800;",
      "  color: #FFF7E2; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9); pointer-events: none;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mg-drg-feed-btn {",
      "  position: absolute; left: 59.0%; top: 44.0%; width: 19.0%; height: 25.5%;",
      "  border: none; background: transparent; cursor: pointer; border-radius: 999px;",
      "}",
      ".mg-drg-feed-btn:active { background: rgba(255, 255, 255, 0.16); }",
      ".mg-drg-reload-btn {",
      "  position: absolute; left: 59.0%; top: 74.5%; width: 19.0%; height: 24.5%;",
      "  border: none; background: transparent; cursor: pointer; border-radius: 999px;",
      "}",
      ".mg-drg-reload-btn:active { background: rgba(255, 255, 255, 0.16); }",
      ".mg-drg-bag-ammo-pill {",
      "  position: absolute; right: 20.6%; top: 72.0%; padding: 0.4cqw 1.4cqw;",
      "  border-radius: 999px; background: rgba(24, 20, 34, 0.84);",
      "  border: 1px solid rgba(255, 226, 152, 0.65); color: #FFE8A3;",
      "  font-size: 2.1cqw; font-weight: 800; pointer-events: none; font-variant-numeric: tabular-nums;",
      "}",
      ".mg-drg-bag-btn {",
      "  position: absolute; left: 85.0%; top: 38.0%; width: 13.8%; height: 60.0%;",
      "  border: none; background: transparent; cursor: pointer; border-radius: 50%;",
      "  transition: transform 0.18s cubic-bezier(0.22, 1.4, 0.36, 1);",
      "}",
      ".mg-drg-bag-btn.is-pop { transform: scale(1.16); }",
      ".mg-drg-bag-badge {",
      "  position: absolute; right: 1.5%; top: 36.0%; min-width: 5.5cqw; padding: 0.4cqw 1.5cqw;",
      "  border-radius: 999px; background: #D99B32; color: #FFFDF6;",
      "  border: 1px solid #FFF2C2; font-size: 2.2cqw; font-weight: 800; text-align: center;",
      "  pointer-events: none; font-variant-numeric: tabular-nums;",
      "  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);",
      "}",
      "/* 背包战利品 & 结算弹层 */",
      ".mg-drg-modal-mask {",
      "  position: absolute; inset: 0; z-index: 30; display: none;",
      "  align-items: center; justify-content: center; padding: 18px;",
      "  background: rgba(8, 10, 20, 0.72); backdrop-filter: blur(4px);",
      "}",
      ".mg-drg-modal-mask.is-open { display: flex; }",
      ".mg-drg-modal-card {",
      "  width: 100%; max-width: 310px; border-radius: 16px; padding: 18px 18px 16px;",
      "  background: linear-gradient(180deg, #1A2038 0%, #111526 100%);",
      "  border: 1.5px solid rgba(164, 198, 255, 0.38);",
      "  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65); color: #F4F1E8; text-align: center;",
      "}",
      ".mg-drg-modal-title { font-size: 18px; font-weight: 800; color: #FFE8A8; margin-bottom: 10px; }",
      ".mg-drg-modal-stats {",
      "  display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0 12px;",
      "}",
      ".mg-drg-loot-grid {",
      "  display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 0 0 12px;",
      "}",
      ".mg-drg-loot-cell {",
      "  padding: 6px 4px; border-radius: 9px; background: rgba(255, 255, 255, 0.06);",
      "  border: 1px solid rgba(255, 255, 255, 0.1); display: flex; flex-direction: column; align-items: center; gap: 3px;",
      "}",
      ".mg-drg-loot-cell img { width: 28px; height: 28px; object-fit: contain; display: block; }",
      ".mg-drg-loot-cell .l-name { font-size: 10px; color: #C6D0EA; white-space: nowrap; }",
      ".mg-drg-loot-cell .l-qty { font-size: 12px; font-weight: 800; color: #FFE8A8; font-variant-numeric: tabular-nums; }",
      ".mg-drg-stat-box {",
      "  padding: 10px 8px; border-radius: 10px; background: rgba(255, 255, 255, 0.06);",
      "  border: 1px solid rgba(255, 255, 255, 0.1);",
      "}",
      ".mg-drg-stat-val { font-size: 18px; font-weight: 800; color: #FFF8E0; font-variant-numeric: tabular-nums; }",
      ".mg-drg-stat-lbl { font-size: 11px; color: #A9B4D0; margin-top: 2px; }",
      ".mg-drg-modal-note { font-size: 12px; color: #9CA9C8; line-height: 1.5; margin-bottom: 14px; }",
      ".mg-drg-modal-btns { display: flex; gap: 10px; }",
      ".mg-drg-mbtn {",
      "  flex: 1; height: 36px; border-radius: 999px; border: 1px solid rgba(186, 208, 255, 0.35);",
      "  background: rgba(255, 255, 255, 0.08); color: #EEF2FF; font-family: inherit;",
      "  font-size: 13px; font-weight: 800; cursor: pointer;",
      "}",
      ".mg-drg-mbtn.primary {",
      "  background: linear-gradient(180deg, #74B9FF 0%, #4285E6 100%); border-color: #8ECAFF; color: #FFF;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-drg-screen";

    var ammoCells = "";
    for (var i = 0; i < 15; i++) {
      ammoCells += '<div class="mg-drg-ammo-cell" data-slot="' + i + '"></div>';
    }

    _rootEl.innerHTML = [
      '<div class="mg-drg-sky-wrap">',
      '  <div class="mg-drg-bg-tile" id="mg-drg-bg-a"></div>',
      '  <div class="mg-drg-bg-tile is-flipped" id="mg-drg-bg-b"></div>',
      '</div>',
      '<div class="mg-drg-timer-hud">',
      '  <img class="mg-drg-clock-img" src="' + DRG_ASSET + '时钟.png" alt="时钟" />',
      '  <span class="mg-drg-timer-text" id="mg-drg-timer">倒计时 3:00</span>',
      '</div>',
      '<div class="mg-drg-playfield" id="mg-drg-playfield">',
      '  <div class="mg-drg-hero" id="mg-drg-hero"><img src="' + DRG_ASSET + '主角.png" alt="白龙" /></div>',
      '</div>',
      '<div class="mg-drg-bottom-dock">',
      '  <div class="mg-drg-bottom-bar" id="mg-drg-bottom-bar">',
      '    <button type="button" class="mg-drg-back-btn" id="mg-drg-back" title="返回菌林" aria-label="返回菌林"></button>',
      '    <div class="mg-drg-stat-num is-energy" id="mg-drg-energy-num">40/100</div>',
      '    <div class="mg-drg-energy-track"><div class="mg-drg-energy-fill" id="mg-drg-energy-fill"></div></div>',
      '    <div class="mg-drg-stat-num is-ammo" id="mg-drg-ammo-num">0/15</div>',
      '    <div class="mg-drg-ammo-slots" id="mg-drg-ammo-slots">' + ammoCells + '</div>',
      '    <div class="mg-drg-potato-count" id="mg-drg-potato-count">持有 0</div>',
      '    <button type="button" class="mg-drg-feed-btn" id="mg-drg-feed" title="喂食白薯推进蓝条" aria-label="喂食"></button>',
      '    <span class="mg-drg-bag-ammo-pill" id="mg-drg-bag-ammo">弹药 0</span>',
      '    <button type="button" class="mg-drg-reload-btn" id="mg-drg-reload" title="装填1格孢子弹（长按连装）" aria-label="装配孢子弹"></button>',
      '    <button type="button" class="mg-drg-bag-btn" id="mg-drg-bag" title="查看本局战利品背包" aria-label="背包"></button>',
      '    <span class="mg-drg-bag-badge" id="mg-drg-bag-badge">0</span>',
      '  </div>',
      '</div>',
      '<div class="mg-drg-modal-mask" id="mg-drg-modal-mask">',
      '  <div class="mg-drg-modal-card" id="mg-drg-modal-card"></div>',
      '</div>'
    ].join("");
    document.body.appendChild(_rootEl);

    bindEvents();
  }

  function bindEvents() {
    _rootEl.querySelector("#mg-drg-back").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });

    _rootEl.querySelector("#mg-drg-feed").addEventListener("click", function (e) {
      e.stopPropagation();
      handleFeed();
    });

    var reloadBtn = _rootEl.querySelector("#mg-drg-reload");
    var stopHold = function () {
      if (_reloadHoldTimer) {
        clearInterval(_reloadHoldTimer);
        _reloadHoldTimer = null;
      }
    };
    reloadBtn.addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      handleReloadOne();
      stopHold();
      _reloadHoldTimer = setInterval(function () {
        if (!_isOpen || !handleReloadOne(true)) stopHold();
      }, 130);
    });
    reloadBtn.addEventListener("pointerup", stopHold);
    reloadBtn.addEventListener("pointerleave", stopHold);
    reloadBtn.addEventListener("pointercancel", stopHold);

    _rootEl.querySelector("#mg-drg-bag").addEventListener("click", function (e) {
      e.stopPropagation();
      playClick();
      openLootModal(false);
    });

    var pf = _rootEl.querySelector("#mg-drg-playfield");
    var activeDragPointerId = null;

    pf.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".mg-drg-mush")) return;
      if (e.cancelable) e.preventDefault();
      activeDragPointerId = e.pointerId;
      _heroDragging = true;
      _dragStartX = e.clientX;
      _dragStartY = e.clientY;
      _dragHeroStartX = _heroXFrac;
      _dragHeroStartY = _heroYFrac;
      try { pf.setPointerCapture(e.pointerId); } catch (_) {}
    });
    pf.addEventListener("pointermove", function (e) {
      if (!_isOpen || !_heroDragging) return;
      if (activeDragPointerId !== null && e.pointerId !== activeDragPointerId) return;
      if (e.cancelable) e.preventDefault();
      var vw = Math.max(300, global.innerWidth || 390);
      var vh = Math.max(480, global.innerHeight || 844);
      var sens = e.pointerType === "touch" ? 1.25 : 1.0;
      var dx = ((e.clientX - _dragStartX) / vw) * sens;
      var dy = ((e.clientY - _dragStartY) / vh) * sens;
      _heroXFrac = Math.max(0.12, Math.min(0.88, _dragHeroStartX + dx));
      _heroYFrac = Math.max(0.38, Math.min(0.78, _dragHeroStartY + dy));
      _heroTilt = Math.max(-16, Math.min(16, (e.movementX || dx * vw * 0.15) * 0.45));
    });
    var endHeroDrag = function (e) {
      if (activeDragPointerId !== null && e && e.pointerId !== activeDragPointerId) return;
      if (activeDragPointerId !== null) {
        try { pf.releasePointerCapture(activeDragPointerId); } catch (_) {}
      }
      activeDragPointerId = null;
      _heroDragging = false;
    };
    pf.addEventListener("pointerup", endHeroDrag);
    pf.addEventListener("pointercancel", endHeroDrag);
    pf.addEventListener("touchmove", function (e) {
      if (_isOpen && _heroDragging && e.cancelable) e.preventDefault();
    }, { passive: false });
  }

  function handleFeed() {
    var cfg = getCfg();
    var st = getDragonState();
    var bag = getShopBag();
    if (st.energy >= cfg.MAX_ENERGY) {
      playClick();
      toast("白龙蓝条已满，正处于「白龙神威」状态");
      return;
    }
    if ((bag.sweetPotato || 0) <= 0) {
      playClick();
      toast("白薯不足，可前往「南阳商店 → 杂货」购买白薯");
      return;
    }
    if (_host && typeof _host.consumeSweetPotato === "function") {
      if (!_host.consumeSweetPotato(1)) return;
    }
    st.energy = Math.min(cfg.MAX_ENERGY, st.energy + cfg.FEED_ENERGY_GAIN);
    _heroRecoil = -12;
    if (_host && typeof _host.save === "function") _host.save();
    playSuccess();
    spawnFloatingText(getHeroScreenPos().x, getHeroScreenPos().y - 54, "蓝条 +" + cfg.FEED_ENERGY_GAIN, "#8ECAFF");
    updateBottomHud();
  }

  function handleReloadOne(silentFull) {
    var cfg = getCfg();
    var st = getDragonState();
    var bag = getShopBag();
    if (st.loadedAmmo >= cfg.MAX_MAGAZINE) {
      if (!silentFull) {
        playClick();
        toast("孢子弹匣已装满（15/15）");
      }
      return false;
    }
    if ((bag.bullet || 0) <= 0) {
      if (!silentFull) {
        playClick();
        toast("行囊子弹不足，可前往「南阳商店 → 杂货」购买子弹");
      }
      return false;
    }
    if (_host && typeof _host.consumeBullet === "function") {
      if (!_host.consumeBullet(1)) return false;
    }
    st.loadedAmmo = Math.min(cfg.MAX_MAGAZINE, st.loadedAmmo + 1);
    if (_host && typeof _host.save === "function") _host.save();
    playClick();
    updateBottomHud();
    return true;
  }

  function getHeroScreenPos() {
    var vw = Math.max(300, global.innerWidth || 390);
    var vh = Math.max(480, global.innerHeight || 844);
    return { x: vw * _heroXFrac, y: vh * _heroYFrac };
  }

  function getBagScreenPos() {
    var bagBtn = _rootEl ? _rootEl.querySelector("#mg-drg-bag") : null;
    if (bagBtn) {
      var r = bagBtn.getBoundingClientRect();
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    }
    return { x: (global.innerWidth || 390) - 42, y: (global.innerHeight || 844) - 44 };
  }

  function spawnFloatingText(x, y, text, color) {
    var pf = _rootEl ? _rootEl.querySelector("#mg-drg-playfield") : null;
    if (!pf) return;
    var el = document.createElement("div");
    el.className = "mg-drg-fx-text";
    el.style.left = x.toFixed(1) + "px";
    el.style.top = y.toFixed(1) + "px";
    if (color) el.style.color = color;
    el.textContent = text;
    pf.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 750);
  }

  function spawnMushroom(initialSpread) {
    var D = getData();
    var pf = _rootEl ? _rootEl.querySelector("#mg-drg-playfield") : null;
    if (!D || !pf || !_pool) return;
    var spec = D.createMushroomSpawnSpec(_pool);
    if (!spec) return;

    var vw = Math.max(300, global.innerWidth || 390);
    var vh = Math.max(480, global.innerHeight || 844);
    _seq++;
    var id = "dm_" + _seq;

    var x = vw * (0.14 + Math.random() * 0.72);
    var y = initialSpread
      ? vh * (0.14 + Math.random() * 0.42)
      : (-40 - Math.random() * 90);

    var el = document.createElement("div");
    el.className = "mg-drg-mush";
    el.dataset.id = id;
    el.innerHTML = [
      '<div class="mg-drg-mush-lv">lv.' + spec.level + "</div>",
      '<div class="mg-drg-hp-track"><div class="mg-drg-hp-fill"></div></div>',
      '<div class="mg-drg-mush-sprite-wrap">',
      '  <img class="stage-' + (spec.stage || "s") + '" src="' + getAssetUrl(spec.file) + '" alt="' + spec.displayName + '" />',
      "</div>"
    ].join("");

    el.addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      selectTarget(id);
    });
    pf.appendChild(el);

    _mushrooms.push({
      id: id,
      spec: spec,
      el: el,
      hpFillEl: el.querySelector(".mg-drg-hp-fill"),
      x: x,
      y: y,
      vx: (Math.random() - 0.5) * 46,
      vy: 14 + Math.random() * 20,
      phaseX: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      freqX: 0.7 + Math.random() * 1.1,
      freqY: 0.5 + Math.random() * 0.9,
      hitFlashTimer: 0
    });
  }

  function selectTarget(id) {
    if (_sessionEnded) return;
    _targetId = id;
    _mushrooms.forEach(function (m) {
      m.el.classList.toggle("is-targeted", m.id === _targetId);
    });
    playClick();
    if (_fireCooldownLeft <= 0) {
      tryFireAtTarget();
    }
  }

  function tryFireAtTarget() {
    if (_sessionEnded || !_targetId) return;
    var target = _mushrooms.find(function (m) { return m.id === _targetId; });
    if (!target) {
      _targetId = null;
      return;
    }
    var st = getDragonState();
    if (st.loadedAmmo <= 0) {
      toast("弹匣已空，请点击「装配孢子弹」装填");
      _fireCooldownLeft = 900;
      return;
    }
    var D = getData();
    var buff = D ? D.getEnergyBuff(st.energy) : { fireCooldownMs: 380, critChance: 0.05 };
    st.loadedAmmo = Math.max(0, st.loadedAmmo - 1);
    _fireCooldownLeft = buff.fireCooldownMs;
    _heroRecoil = 7;

    var heroPos = getHeroScreenPos();
    var dx = target.x - heroPos.x;
    var dy = target.y - heroPos.y;
    _heroTilt = Math.max(-16, Math.min(16, dx * 0.06));

    var pf = _rootEl.querySelector("#mg-drg-playfield");
    var el = document.createElement("div");
    el.className = "mg-drg-bullet";
    el.innerHTML = '<img src="' + SHOP_ASSET + '子弹.png" alt="" />';
    pf.appendChild(el);

    var isCrit = Math.random() < buff.critChance;
    _bullets.push({
      el: el,
      x: heroPos.x,
      y: heroPos.y - 36,
      targetId: target.id,
      damage: isCrit ? 2 : 1,
      isCrit: isCrit,
      rot: 0
    });

    playPop(false);
    updateBottomHud();
    if (_host && typeof _host.save === "function") _host.save();
  }

  function getPropMeta(propId) {
    if (global.MushroomPropsEngine && typeof global.MushroomPropsEngine.getPropById === "function") {
      var p = global.MushroomPropsEngine.getPropById(propId);
      if (p) return p;
    }
    var fallback = {
      fert_common: { id: "fert_common", name: "凡品化肥", img: PROP_ASSET + "凡品化肥.png" },
      fert_epic: { id: "fert_epic", name: "珍品化肥", img: PROP_ASSET + "珍品化肥.png" },
      nutr_common: { id: "nutr_common", name: "凡品营养液", img: PROP_ASSET + "凡品营养液.png" },
      nutr_epic: { id: "nutr_epic", name: "珍品营养液", img: PROP_ASSET + "珍品营养液.png" }
    };
    return fallback[propId] || fallback.fert_common;
  }

  function launchDropToBag(startX, startY, propId, qty) {
    var pf = _rootEl ? _rootEl.querySelector("#mg-drg-playfield") : null;
    if (!pf) return;
    var bagPos = getBagScreenPos();
    var meta = getPropMeta(propId);
    var el = document.createElement("div");
    el.className = "mg-drg-fly-coin";
    el.innerHTML = '<img src="' + meta.img + '" alt="' + meta.name + '" />';
    pf.appendChild(el);

    var ctrlX = Math.max(startX, bagPos.x) + 46;
    var ctrlY = Math.min(startY, bagPos.y) - 65;

    _flyingDrops.push({
      el: el,
      sx: startX,
      sy: startY,
      cx: ctrlX,
      cy: ctrlY,
      ex: bagPos.x,
      ey: bagPos.y,
      t: 0,
      dur: 0.62,
      propId: propId,
      qty: qty
    });
  }

  function handleMushroomDefeated(m) {
    var D = getData();
    var cfg = getCfg();
    var st = getDragonState();
    _sessionKills++;
    if (_host && typeof _host.onDragonKill === "function") _host.onDragonKill();

    var drop = (D && typeof D.rollPropDrop === "function") ? D.rollPropDrop(m.spec, st.energy) : { propId: "fert_common", qty: 1 };
    if (st.energy > 0) {
      st.energy = Math.max(0, st.energy - cfg.KILL_ENERGY_COST);
    }

    if (m.el && m.el.parentNode) m.el.parentNode.removeChild(m.el);
    var idx = _mushrooms.indexOf(m);
    if (idx >= 0) _mushrooms.splice(idx, 1);
    if (_targetId === m.id) _targetId = null;

    playSuccess();
    if (drop && drop.propId && drop.qty > 0) {
      var meta = getPropMeta(drop.propId);
      var color = drop.propId.indexOf("epic") >= 0 ? "#FFD97D" : "#B8F2C6";
      spawnFloatingText(m.x, m.y - 18, meta.name + " ×" + drop.qty, color);
      launchDropToBag(m.x, m.y, drop.propId, drop.qty);
    } else {
      spawnFloatingText(m.x, m.y - 18, "击破！", "#B8E1FF");
    }

    updateBottomHud();
    if (_host && typeof _host.save === "function") _host.save();
  }

  function updateBottomHud() {
    if (!_rootEl) return;
    var cfg = getCfg();
    var st = getDragonState();
    var bag = getShopBag();

    var eNum = _rootEl.querySelector("#mg-drg-energy-num");
    var eFill = _rootEl.querySelector("#mg-drg-energy-fill");
    var aNum = _rootEl.querySelector("#mg-drg-ammo-num");
    var pCnt = _rootEl.querySelector("#mg-drg-potato-count");
    var bagAmmo = _rootEl.querySelector("#mg-drg-bag-ammo");
    var bagBadge = _rootEl.querySelector("#mg-drg-bag-badge");

    if (eNum) eNum.textContent = st.energy + "/" + cfg.MAX_ENERGY;
    if (eFill) eFill.style.width = Math.round((st.energy / cfg.MAX_ENERGY) * 100) + "%";
    if (aNum) aNum.textContent = st.loadedAmmo + "/" + cfg.MAX_MAGAZINE;
    if (pCnt) pCnt.textContent = "持有 " + (bag.sweetPotato || 0);
    if (bagAmmo) bagAmmo.textContent = "弹药 " + (bag.bullet || 0);
    if (bagBadge) bagBadge.textContent = String(_sessionPropTotal);

    _rootEl.querySelectorAll(".mg-drg-ammo-cell").forEach(function (cell, i) {
      cell.classList.toggle("is-loaded", i < st.loadedAmmo);
    });
  }

  function openLootModal(isTimeUp) {
    var mask = _rootEl.querySelector("#mg-drg-modal-mask");
    var card = _rootEl.querySelector("#mg-drg-modal-card");
    var title = isTimeUp ? "星空巡航结算" : "白龙战利品背包";
    var note = isTimeUp
      ? "本局 3 分钟巡航已结束，所获培育道具已全部存入「收纳篮 → 培育道具」。"
      : "击破星空蘑菇掉落的化肥与营养液已实时存入「收纳篮 → 培育道具」。";

    var propIds = ["fert_common", "fert_epic", "nutr_common", "nutr_epic"];
    var lootHtml = propIds.map(function (pid) {
      var meta = getPropMeta(pid);
      return [
        '<div class="mg-drg-loot-cell">',
        '  <img src="' + meta.img + '" alt="' + meta.name + '" />',
        '  <span class="l-name">' + meta.name.replace("营养液", "营养") + "</span>",
        '  <span class="l-qty">×' + (_sessionProps[pid] || 0) + "</span>",
        "</div>"
      ].join("");
    }).join("");

    card.innerHTML = [
      '<div class="mg-drg-modal-title">' + title + "</div>",
      '<div class="mg-drg-modal-stats">',
      '  <div class="mg-drg-stat-box"><div class="mg-drg-stat-val">' + _sessionKills + '</div><div class="mg-drg-stat-lbl">击败蘑菇</div></div>',
      '  <div class="mg-drg-stat-box"><div class="mg-drg-stat-val">+' + _sessionPropTotal + '</div><div class="mg-drg-stat-lbl">收获道具</div></div>',
      "</div>",
      '<div class="mg-drg-loot-grid">' + lootHtml + "</div>",
      '<div class="mg-drg-modal-note">' + note + "</div>",
      '<div class="mg-drg-modal-btns">',
      '  <button type="button" class="mg-drg-mbtn" id="mg-drg-m-exit">返回菌林</button>',
      '  <button type="button" class="mg-drg-mbtn primary" id="mg-drg-m-cont">' + (isTimeUp ? "再来一局" : "继续巡航") + "</button>",
      "</div>"
    ].join("");

    mask.classList.add("is-open");
    card.querySelector("#mg-drg-m-exit").addEventListener("click", function () {
      mask.classList.remove("is-open");
      close();
    });
    card.querySelector("#mg-drg-m-cont").addEventListener("click", function () {
      mask.classList.remove("is-open");
      playClick();
      if (isTimeUp) {
        resetSession(false);
      }
    });
  }

  function tick(ts) {
    if (!_isOpen) return;
    if (!_lastTs) _lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - _lastTs) / 1000));
    _lastTs = ts;

    var cfg = getCfg();
    var vw = Math.max(300, global.innerWidth || 390);
    var vh = Math.max(480, global.innerHeight || 844);

    // 1. 无限延伸镜像星空滚动
    _bgTileH = Math.max(vh, Math.round(vw * (2502 / 1204)));
    var period = _bgTileH * 2;
    _bgOffsetY = (_bgOffsetY + cfg.BG_SCROLL_SPEED_PX_SEC * dt) % period;
    var bgA = _rootEl.querySelector("#mg-drg-bg-a");
    var bgB = _rootEl.querySelector("#mg-drg-bg-b");
    if (bgA && bgB) {
      bgA.style.height = _bgTileH + "px";
      bgB.style.height = _bgTileH + "px";
      var yA = _bgOffsetY - _bgTileH;
      var yB = _bgOffsetY;
      if (yA > vh) yA -= period;
      if (yB > vh) yB -= period;
      bgA.style.transform = "translate3d(0," + yA.toFixed(1) + "px,0)";
      bgB.style.transform = "translate3d(0," + yB.toFixed(1) + "px,0) scaleY(-1)";
    }

    // 2. 倒计时更新
    if (!_sessionEnded) {
      _timeLeftSec = Math.max(0, _timeLeftSec - dt);
      var timerEl = _rootEl.querySelector("#mg-drg-timer");
      if (timerEl) {
        timerEl.textContent = "倒计时 " + formatCountdown(_timeLeftSec);
        timerEl.classList.toggle("is-urgent", _timeLeftSec <= 15);
      }
      if (_timeLeftSec <= 0) {
        _sessionEnded = true;
        openLootModal(true);
      }
    }

    // 3. 主角悬浮与后坐力回弹
    var heroEl = _rootEl.querySelector("#mg-drg-hero");
    if (heroEl) {
      var hp = getHeroScreenPos();
      var bob = Math.sin(ts * 0.0032) * 5;
      _heroRecoil *= 0.84;
      _heroTilt *= 0.92;
      heroEl.style.transform = "translate3d(" + hp.x.toFixed(1) + "px," + (hp.y + bob + _heroRecoil).toFixed(1) + "px,0) rotate(" + _heroTilt.toFixed(1) + "deg)";
    }

    // 4. 补足前方游动蘑菇
    if (!_sessionEnded && _mushrooms.length < cfg.MAX_ACTIVE_MUSHROOMS) {
      spawnMushroom(false);
    }

    // 5. 更新蘑菇不规则游动
    var bottomLimit = vh * 0.78;
    for (var i = _mushrooms.length - 1; i >= 0; i--) {
      var m = _mushrooms[i];
      m.phaseX += dt * m.freqX;
      m.phaseY += dt * m.freqY;
      m.x += (m.vx + Math.sin(m.phaseX) * 34) * dt;
      m.y += (m.vy + Math.cos(m.phaseY) * 14) * dt;

      if (m.x < 44) { m.x = 44; m.vx = Math.abs(m.vx); }
      else if (m.x > vw - 44) { m.x = vw - 44; m.vx = -Math.abs(m.vx); }

      if (m.y > bottomLimit) {
        if (m.el && m.el.parentNode) m.el.parentNode.removeChild(m.el);
        if (_targetId === m.id) _targetId = null;
        _mushrooms.splice(i, 1);
        continue;
      }

      if (m.hitFlashTimer > 0) {
        m.hitFlashTimer -= dt * 1000;
        if (m.hitFlashTimer <= 0) m.el.classList.remove("is-hit");
      }
      m.el.style.transform = "translate3d(" + m.x.toFixed(1) + "px," + m.y.toFixed(1) + "px,0)";
    }

    // 6. 自动连射冷却
    if (_fireCooldownLeft > 0) _fireCooldownLeft -= dt * 1000;
    if (!_sessionEnded && _targetId && _fireCooldownLeft <= 0) {
      var st = getDragonState();
      if (st.loadedAmmo > 0) {
        tryFireAtTarget();
      }
    }

    // 7. 更新飞行子弹与碰撞命中
    for (var bIdx = _bullets.length - 1; bIdx >= 0; bIdx--) {
      var b = _bullets[bIdx];
      var tgt = _mushrooms.find(function (x) { return x.id === b.targetId; });
      if (!tgt) {
        if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el);
        _bullets.splice(bIdx, 1);
        continue;
      }
      var bdx = tgt.x - b.x;
      var bdy = tgt.y - b.y;
      var dist = Math.hypot(bdx, bdy);
      var step = cfg.BULLET_SPEED_PX_SEC * dt;
      if (dist <= step + 22) {
        if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el);
        _bullets.splice(bIdx, 1);

        tgt.spec.hp = Math.max(0, tgt.spec.hp - b.damage);
        if (tgt.hpFillEl) {
          tgt.hpFillEl.style.width = Math.round((tgt.spec.hp / tgt.spec.maxHp) * 100) + "%";
        }
        tgt.hitFlashTimer = 110;
        tgt.el.classList.add("is-hit");
        if (b.isCrit) {
          spawnFloatingText(tgt.x, tgt.y - 26, "暴击 -" + b.damage, "#94D8FF");
        }
        if (tgt.spec.hp <= 0) {
          handleMushroomDefeated(tgt);
        }
      } else {
        b.x += (bdx / dist) * step;
        b.y += (bdy / dist) * step;
        b.rot += 540 * dt;
        b.el.style.transform = "translate3d(" + b.x.toFixed(1) + "px," + b.y.toFixed(1) + "px,0) rotate(" + b.rot.toFixed(0) + "deg)";
      }
    }

    // 8. 更新抛物线飞入背包的培育道具
    for (var cIdx = _flyingDrops.length - 1; cIdx >= 0; cIdx--) {
      var c = _flyingDrops[cIdx];
      c.t += dt / c.dur;
      if (c.t >= 1) {
        if (c.el && c.el.parentNode) c.el.parentNode.removeChild(c.el);
        _flyingDrops.splice(cIdx, 1);
        _sessionProps[c.propId] = (_sessionProps[c.propId] || 0) + c.qty;
        _sessionPropTotal += c.qty;
        if (_host && typeof _host.addCultivationProp === "function") {
          _host.addCultivationProp(c.propId, c.qty);
        }
        var bagBtn = _rootEl.querySelector("#mg-drg-bag");
        if (bagBtn) {
          bagBtn.classList.remove("is-pop");
          void bagBtn.offsetWidth;
          bagBtn.classList.add("is-pop");
          setTimeout(function () { if (bagBtn) bagBtn.classList.remove("is-pop"); }, 220);
        }
        updateBottomHud();
        continue;
      }
      var u = 1 - c.t;
      var cx = u * u * c.sx + 2 * u * c.t * c.cx + c.t * c.t * c.ex;
      var cy = u * u * c.sy + 2 * u * c.t * c.cy + c.t * c.t * c.ey;
      var sc = 1 - 0.32 * c.t;
      c.el.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0) scale(" + sc.toFixed(2) + ")";
    }

    _rafId = global.requestAnimationFrame(tick);
  }

  function clearEntities() {
    _mushrooms.forEach(function (m) { if (m.el && m.el.parentNode) m.el.parentNode.removeChild(m.el); });
    _bullets.forEach(function (b) { if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el); });
    _flyingDrops.forEach(function (c) { if (c.el && c.el.parentNode) c.el.parentNode.removeChild(c.el); });
    _mushrooms = [];
    _bullets = [];
    _flyingDrops = [];
    _targetId = null;
    _fireCooldownLeft = 0;
  }

  function resetSession(isFirstOpen) {
    clearEntities();
    var cfg = getCfg();
    _timeLeftSec = cfg.SESSION_DURATION_SEC;
    _sessionEnded = false;
    _sessionPropTotal = 0;
    _sessionProps = { fert_common: 0, fert_epic: 0, nutr_common: 0, nutr_epic: 0 };
    _sessionKills = 0;
    _heroXFrac = 0.5;
    _heroYFrac = 0.72;
    _lastTs = 0;

    if (isFirstOpen) {
      var st = getDragonState();
      var bag = getShopBag();
      if (!st.starterGifted && st.loadedAmmo === 0 && (bag.bullet || 0) === 0) {
        st.starterGifted = true;
        st.loadedAmmo = cfg.STARTER_GIFT_AMMO;
        if (_host && typeof _host.save === "function") _host.save();
        toast("白龙初次巡航：已免费装填 10 格孢子弹");
      }
    }

    for (var i = 0; i < 4; i++) {
      spawnMushroom(true);
    }
    updateBottomHud();
  }

  function open(hostBridge) {
    _host = hostBridge || _host || {};
    ensureDom();
    var D = getData();
    if (D && _host && typeof _host.getSpeciesList === "function") {
      _pool = D.buildMushroomPool(_host.getSpeciesList());
    }
    _isOpen = true;
    _rootEl.classList.add("is-open");
    var mask = _rootEl.querySelector("#mg-drg-modal-mask");
    if (mask) mask.classList.remove("is-open");
    resetSession(true);
    playClick();
    if (_rafId) global.cancelAnimationFrame(_rafId);
    _rafId = global.requestAnimationFrame(tick);
  }

  function close() {
    if (!_isOpen) return;
    _isOpen = false;
    if (_rafId) {
      global.cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
    if (_reloadHoldTimer) {
      clearInterval(_reloadHoldTimer);
      _reloadHoldTimer = null;
    }
    // 若退出时还有尚未飞完的培育道具，立即结算入账不丢失
    if (_flyingDrops.length > 0 && _host && typeof _host.addCultivationProp === "function") {
      _flyingDrops.forEach(function (c) {
        if (c && c.propId && c.qty > 0) _host.addCultivationProp(c.propId, c.qty);
      });
    }
    clearEntities();
    if (_rootEl) {
      _rootEl.classList.remove("is-open");
      var mask = _rootEl.querySelector("#mg-drg-modal-mask");
      if (mask) mask.classList.remove("is-open");
    }
    playClick();
  }

  return {
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };
});

