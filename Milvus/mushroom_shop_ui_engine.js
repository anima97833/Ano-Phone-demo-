/**
 * 躬耕南阳 · 菌林培育 — 商店系统独立引擎（杂货 + 堆肥交换 + 回收占位）
 * 独立挂载 window.MushroomShopUIEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomShopUIEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STAGE = { width: 1200, height: 1904, aspect: 1200 / 1904 };
  var ASSET_BASE = "躬耕南阳-背景/商店系统/";
  var FREE_REFRESH_PER_DAY = 4;
  var PAID_REFRESH_COST = 10;
  var EXCHANGE_SCHEMA_VERSION = 2;

  var GROCERY_ITEMS = [
    {
      id: "sweetPotato",
      name: "白薯",
      img: ASSET_BASE + "白薯.png",
      qty: 5,
      price: 30,
      desc: "南阳烤白薯，香甜软糯"
    },
    {
      id: "bullet",
      name: "子弹",
      img: ASSET_BASE + "子弹.png",
      qty: 40,
      price: 40,
      desc: "菌子纹样特制小弹丸"
    }
  ];

  var _host = null;
  var _rootEl = null;
  var _stageEl = null;
  var _isOpen = false;
  var _activeTab = "grocery"; // 'grocery' | 'exchange' | 'recycle'
  var _resizeBound = false;

  function getTodayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyStageGeometry(el) {
    if (!el) return;
    var vw = Math.max(280, global.innerWidth || 390);
    var vh = Math.max(460, global.innerHeight || 844);
    var w, h;
    if (vw <= 560) {
      w = Math.min(vw * 0.94, vh * 0.92 * STAGE.aspect);
      h = w / STAGE.aspect;
      if (h > vh * 0.93) {
        h = vh * 0.93;
        w = h * STAGE.aspect;
      }
    } else {
      h = Math.min(vh * 0.90, 760);
      w = h * STAGE.aspect;
      if (w > vw * 0.90) {
        w = vw * 0.90;
        h = w / STAGE.aspect;
      }
    }
    el.style.width = Math.round(w) + "px";
    el.style.height = Math.round(h) + "px";
  }

  function injectStyles() {
    if (document.getElementById("mg-shop-ui-style")) return;
    var style = document.createElement("style");
    style.id = "mg-shop-ui-style";
    style.textContent = [
      "#mg-shop-backdrop {",
      "  position: fixed; inset: 0; z-index: 260;",
      "  display: none; align-items: center; justify-content: center;",
      "  background: rgba(18, 14, 10, 0.62);",
      "  backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);",
      "  padding: 6px; box-sizing: border-box;",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-shop-backdrop.is-open { display: flex; }",
      ".mg-shop-stage {",
      "  position: relative; flex-shrink: 0;",
      "  background: url('" + ASSET_BASE + "商店页面.png') no-repeat center / 100% 100%;",
      "  container-type: inline-size;",
      "  filter: drop-shadow(0 18px 36px rgba(10, 8, 5, 0.48));",
      "  animation: mgShopPopIn 0.22s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgShopPopIn {",
      "  from { opacity: 0; transform: scale(0.94) translateY(8px); }",
      "  to { opacity: 1; transform: scale(1) translateY(0); }",
      "}",
      ".mg-shop-close-hotspot {",
      "  position: absolute; left: 88.4%; top: 2.8%; width: 9.2%; height: 5.8%;",
      "  border: none; background: transparent; cursor: pointer; padding: 0; z-index: 12;",
      "  border-radius: 50%; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-shop-close-hotspot:active { transform: scale(0.88); }",
      ".mg-shop-top-bar {",
      "  position: absolute; left: 10.8%; right: 10.2%; top: 25.2%; height: 5.6%;",
      "  display: flex; align-items: center; justify-content: space-between; z-index: 6;",
      "}",
      ".mg-shop-tabs { display: flex; align-items: center; gap: 1.8cqw; height: 100%; }",
      ".mg-shop-tab-btn {",
      "  position: relative; width: 19.2cqw; height: 86%;",
      "  border: none; padding: 0; cursor: pointer;",
      "  background: url('" + ASSET_BASE + "分类-非当前选中.png') no-repeat center / 100% 100%;",
      "  color: #846A4F; font-family: inherit; font-size: 3.85cqw; font-weight: 800;",
      "  letter-spacing: 0.35cqw; display: inline-flex; align-items: center; justify-content: center;",
      "  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-shop-tab-btn:active { transform: scale(0.94); }",
      ".mg-shop-tab-btn.is-active {",
      "  background-image: url('" + ASSET_BASE + "分类-当前选中.png');",
      "  color: #FFFDF7; text-shadow: 0 1px 2px rgba(138, 96, 36, 0.52);",
      "}",
      ".mg-shop-refresh-btn {",
      "  display: none; flex-direction: column; align-items: center; justify-content: center;",
      "  gap: 0.25cqw; padding: 0.4cqw 1cqw; border: none; background: transparent;",
      "  cursor: pointer; color: #5B4634; font-family: inherit;",
      "  transition: transform 0.16s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-shop-refresh-btn.is-visible { display: inline-flex; }",
      ".mg-shop-refresh-btn:active { transform: scale(0.88); }",
      ".mg-shop-refresh-btn svg { width: 5.4cqw; height: 5.4cqw; stroke: #5A4532; fill: none; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }",
      ".mg-shop-refresh-btn.is-spinning svg { animation: mgShopSpin 0.38s ease; }",
      "@keyframes mgShopSpin { from { transform: rotate(0deg); } to { transform: rotate(180deg); } }",
      ".mg-shop-refresh-meta {",
      "  font-size: 2.25cqw; font-weight: 800; color: #8A6E50; line-height: 1; white-space: nowrap;",
      "}",
      ".mg-shop-refresh-meta.is-paid { color: #B45A45; }",
      ".mg-shop-content {",
      "  position: absolute; left: 10.6%; right: 10.6%; top: 32.6%; bottom: 8.4%;",
      "  display: flex; flex-direction: column; justify-content: flex-start; z-index: 5;",
      "}",
      ".mg-shop-grid {",
      "  display: grid; grid-template-columns: 1fr 1fr;",
      "  column-gap: 4.4%; row-gap: 3.0cqw; align-content: start; width: 100%;",
      "}",
      ".mg-shop-card {",
      "  position: relative; width: 100%; aspect-ratio: 914 / 1024;",
      "  background: url('" + ASSET_BASE + "货架栏.png') no-repeat center / 100% 100%;",
      "  box-sizing: border-box;",
      "}",
      ".mg-shop-card.is-traded { filter: saturate(0.55) opacity(0.84); }",
      ".mg-shop-card-title {",
      "  position: absolute; left: 9%; right: 9%; top: 3.4%; height: 11.2%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  font-size: 4.2cqw; font-weight: 800; color: #8A6748; letter-spacing: 0.25cqw;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;",
      "}",
      ".mg-shop-card-title.is-compact { font-size: 3.15cqw; letter-spacing: 0; }",
      ".mg-shop-item-box {",
      "  position: absolute; left: 26.2%; top: 20.8%; width: 47.6%; height: 42.6%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  overflow: hidden; border-radius: 3px;",
      "}",
      ".mg-shop-item-box img {",
      "  width: 84%; height: 84%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-shop-item-box img.stage-s { width: 100%; height: 100%; transform: scale(2.05); }",
      ".mg-shop-item-box img.stage-m { width: 100%; height: 100%; transform: scale(1.52); }",
      ".mg-shop-item-box img.stage-l { width: 100%; height: 100%; transform: scale(1.22); }",
      ".mg-shop-item-box img.stage-stunted { width: 100%; height: 100%; transform: scale(1.85); }",
      ".mg-shop-qty-tag {",
      "  position: absolute; right: 26.4%; top: 56.2%; min-width: 11.5%; height: 7.4%;",
      "  display: flex; align-items: center; justify-content: center; padding: 0 1cqw;",
      "  font-size: 2.55cqw; font-weight: 800; color: #7C6550; line-height: 1;",
      "  font-variant-numeric: tabular-nums; pointer-events: none; z-index: 3;",
      "}",
      ".mg-shop-buy-btn {",
      "  position: absolute; left: 6.8%; right: 6.8%; bottom: 5.8%; height: 17.6%;",
      "  border: none; background: transparent; padding: 0; cursor: pointer;",
      "  display: flex; align-items: center; justify-content: center;",
      "  border-radius: 999px; font-family: inherit;",
      "  transition: transform 0.12s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-shop-buy-btn:active { transform: scale(0.95); }",
      ".mg-shop-buy-btn:disabled { cursor: default; transform: none; }",
      ".mg-shop-price-num {",
      "  padding-left: 19%; font-size: 4.4cqw; font-weight: 800; color: #8B5E42;",
      "  font-variant-numeric: tabular-nums; line-height: 1;",
      "}",
      ".mg-shop-price-num.is-lack { color: #B93E36; }",
      "/* 交换页：用同色系橘粉胶囊遮盖货架栏底图自带的金币水印，杜绝穿帮 */",
      ".mg-shop-barter-pill {",
      "  width: 95%; height: 86%; border-radius: 999px;",
      "  background: linear-gradient(180deg, #F6BC91 0%, #EEAD80 100%);",
      "  display: flex; align-items: center; justify-content: center; gap: 2.2cqw;",
      "  padding: 0 3.2cqw; box-sizing: border-box;",
      "}",
      ".mg-shop-cost-icon-wrap {",
      "  width: 7.4cqw; height: 7.4cqw; flex-shrink: 0;",
      "  display: flex; align-items: center; justify-content: center;",
      "  overflow: hidden; border-radius: 50%;",
      "  background: rgba(255, 250, 242, 0.52);",
      "}",
      ".mg-shop-cost-icon-wrap img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-shop-cost-icon-wrap img.stage-s { transform: scale(2.15); }",
      ".mg-shop-cost-icon-wrap img.stage-m { transform: scale(1.58); }",
      ".mg-shop-cost-icon-wrap img.stage-l { transform: scale(1.22); }",
      ".mg-shop-cost-icon-wrap img.stage-stunted { transform: scale(1.85); }",
      ".mg-shop-cost-count {",
      "  font-size: 3.45cqw; font-weight: 800; color: #6E452A; line-height: 1;",
      "  font-variant-numeric: tabular-nums; white-space: nowrap;",
      "}",
      ".mg-shop-cost-count .lack { color: #B93E36; }",
      ".mg-shop-traded-stamp {",
      "  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;",
      "  pointer-events: none; z-index: 6;",
      "}",
      ".mg-shop-traded-stamp span {",
      "  padding: 1.2cqw 3.8cqw; border-radius: 999px;",
      "  background: rgba(94, 72, 52, 0.84); color: #FAF3E3;",
      "  border: 1.5px solid rgba(250, 243, 227, 0.72);",
      "  font-size: 3.4cqw; font-weight: 800; letter-spacing: 0.4cqw;",
      "  transform: rotate(-10deg);",
      "}",
      ".mg-shop-exchange-tip {",
      "  margin-top: auto; padding-top: 1.6cqw; text-align: center;",
      "  font-size: 2.65cqw; font-weight: 700; color: #927A60; letter-spacing: 0.15cqw;",
      "}",
      ".mg-shop-grocery-foot {",
      "  margin-top: auto; padding: 2.6cqw 2cqw 1cqw;",
      "  display: flex; align-items: center; justify-content: space-between; gap: 2cqw;",
      "  border-top: 1px dashed rgba(146, 118, 86, 0.28);",
      "  color: #7E654C; font-size: 3.1cqw; font-weight: 700;",
      "}",
      ".mg-shop-foot-coins {",
      "  display: inline-flex; align-items: center; gap: 1.2cqw; color: #6B4F33; font-weight: 800;",
      "}",
      ".mg-shop-foot-coins img { width: 4.2cqw; height: 4.2cqw; object-fit: contain; display: block; }",
      ".mg-shop-empty-placeholder {",
      "  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;",
      "  gap: 2.2cqw; color: #9A8268; text-align: center; padding: 0 6cqw;",
      "}",
      ".mg-shop-empty-title { font-size: 4.4cqw; font-weight: 800; color: #7C634A; letter-spacing: 0.3cqw; }",
      ".mg-shop-empty-sub { font-size: 3.1cqw; font-weight: 600; color: #A18B73; line-height: 1.6; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-shop-backdrop";
    _rootEl.innerHTML = [
      '<div class="mg-shop-stage" id="mg-shop-stage">',
      '  <button type="button" class="mg-shop-close-hotspot" id="mg-shop-close" title="关闭商店" aria-label="关闭商店"></button>',
      '  <div class="mg-shop-top-bar">',
      '    <div class="mg-shop-tabs">',
      '      <button type="button" class="mg-shop-tab-btn is-active" id="mg-shop-tab-grocery" data-tab="grocery">杂货</button>',
      '      <button type="button" class="mg-shop-tab-btn" id="mg-shop-tab-exchange" data-tab="exchange">交换</button>',
      '      <button type="button" class="mg-shop-tab-btn" id="mg-shop-tab-recycle" data-tab="recycle">回收</button>',
      '    </div>',
      '    <button type="button" class="mg-shop-refresh-btn" id="mg-shop-refresh-btn" title="刷新交换货架">',
      '      <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-15.5-6.36L3 8"/><polyline points="3 3 3 8 8 8"/><path d="M3 12a9 9 0 0 0 15.5 6.36L21 16"/><polyline points="21 21 21 16 16 16"/></svg>',
      '      <span class="mg-shop-refresh-meta" id="mg-shop-refresh-meta">免费 4/4</span>',
      '    </button>',
      '  </div>',
      '  <div class="mg-shop-content" id="mg-shop-content"></div>',
      '</div>'
    ].join("");
    document.body.appendChild(_rootEl);
    _stageEl = _rootEl.querySelector("#mg-shop-stage");

    _rootEl.addEventListener("click", function (e) {
      if (e.target === _rootEl) close();
    });
    _rootEl.querySelector("#mg-shop-close").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });
    _rootEl.querySelector("#mg-shop-tab-grocery").addEventListener("click", function (e) {
      e.stopPropagation();
      switchTab("grocery");
    });
    _rootEl.querySelector("#mg-shop-tab-exchange").addEventListener("click", function (e) {
      e.stopPropagation();
      switchTab("exchange");
    });
    _rootEl.querySelector("#mg-shop-tab-recycle").addEventListener("click", function (e) {
      e.stopPropagation();
      switchTab("recycle");
    });
    _rootEl.querySelector("#mg-shop-refresh-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      refreshExchangeSlots();
    });

    if (!_resizeBound) {
      _resizeBound = true;
      global.addEventListener("resize", function () {
        if (_isOpen && _stageEl) applyStageGeometry(_stageEl);
      });
    }
  }

  function getShopState() {
    var st = (_host && typeof _host.getShopState === "function") ? _host.getShopState() : null;
    if (!st || typeof st !== "object") {
      st = {
        shopBag: { sweetPotato: 0, bullet: 0 },
        recycleSlots: [],
        freeRefreshLeft: FREE_REFRESH_PER_DAY,
        refreshDate: "",
        exchangeSchemaVersion: EXCHANGE_SCHEMA_VERSION
      };
    }
    if (!st.shopBag || typeof st.shopBag !== "object") st.shopBag = { sweetPotato: 0, bullet: 0 };
    if (typeof st.shopBag.sweetPotato !== "number") st.shopBag.sweetPotato = 0;
    if (typeof st.shopBag.bullet !== "number") st.shopBag.bullet = 0;
    if (!Array.isArray(st.recycleSlots)) st.recycleSlots = [];
    var today = getTodayKey();
    if (st.refreshDate !== today) {
      st.refreshDate = today;
      st.freeRefreshLeft = FREE_REFRESH_PER_DAY;
    }
    if (typeof st.freeRefreshLeft !== "number" || st.freeRefreshLeft < 0) {
      st.freeRefreshLeft = 0;
    }
    return st;
  }

  function buildAllMushroomCatalog() {
    if (!_host || typeof _host.getSpeciesList !== "function") return [];
    var species = _host.getSpeciesList() || [];
    var list = [];
    var stages = ["s", "m", "l"];
    species.forEach(function (sp) {
      if (!sp || !Array.isArray(sp.variants)) return;
      sp.variants.forEach(function (v) {
        if (!v || !v.files) return;
        stages.forEach(function (st) {
          var file = v.files[st];
          if (!file) return;
          list.push({
            speciesId: sp.id,
            speciesName: sp.name,
            variantId: v.id,
            rarity: v.rarity || "common",
            stage: st,
            file: file,
            displayName: file.replace(/\.png$/, "")
          });
        });
      });
    });
    return list;
  }

  function getCompostStockList() {
    if (_host && typeof _host.getCompostStockList === "function") {
      return _host.getCompostStockList() || [];
    }
    return [];
  }

  function getOrderNeededFiles() {
    if (!_host || typeof _host.getActiveOrderFiles !== "function") return new Set();
    return new Set(_host.getActiveOrderFiles() || []);
  }

  function getUnlockedFileSet() {
    if (!_host || typeof _host.getUnlockedFiles !== "function") return new Set();
    return new Set(_host.getUnlockedFiles() || []);
  }

  function pickRandom(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function generateFourExchangeSlots() {
    var catalog = buildAllMushroomCatalog();
    if (catalog.length === 0) return [];
    var compostOwned = getCompostStockList();
    var unlockedSet = getUnlockedFileSet();
    var orderFiles = getOrderNeededFiles();

    var commonCatalog = catalog.filter(function (c) { return c.stage === "s"; });
    var unlockedCatalog = catalog.filter(function (c) { return unlockedSet.has(c.file); });
    var fallbackCostPool = unlockedCatalog.length > 0 ? unlockedCatalog : (commonCatalog.length > 0 ? commonCatalog : catalog);

    var usedCostFiles = new Set();
    var usedRewardFiles = new Set();
    var slots = [];

    for (var i = 0; i < 4; i++) {
      // 1. 严格优先从「堆肥竹篓」已有废弃菌子中抽取（包括发育不良畸形菌）
      var costPick = null;
      if (compostOwned.length > 0) {
        var availCompost = compostOwned.filter(function (o) { return !usedCostFiles.has(o.file); });
        if (availCompost.length > 0) {
          costPick = pickRandom(availCompost);
        }
      }
      if (!costPick) {
        var availFallback = fallbackCostPool.filter(function (c) { return !usedCostFiles.has(c.file); });
        costPick = pickRandom(availFallback.length > 0 ? availFallback : catalog);
      }
      if (!costPick) continue;
      usedCostFiles.add(costPick.file);

      // 2. 匹配产出正常蘑菇（偏向订单缺口 & 未解锁图鉴花色）
      var rewardStagePool = catalog.filter(function (c) {
        if (c.file === costPick.file || usedRewardFiles.has(c.file)) return false;
        if (costPick.stage === "stunted" || costPick.stage === "s") return c.stage === "s" || c.stage === "m";
        if (costPick.stage === "m") return c.stage === "s" || c.stage === "m" || c.stage === "l";
        return true;
      });
      if (rewardStagePool.length === 0) {
        rewardStagePool = catalog.filter(function (c) { return c.file !== costPick.file; });
      }

      var rewardPick = null;
      var orderMatches = rewardStagePool.filter(function (c) { return orderFiles.has(c.file); });
      var lockedMatches = rewardStagePool.filter(function (c) { return !unlockedSet.has(c.file); });

      var roll = Math.random();
      if (orderMatches.length > 0 && roll < 0.35) {
        rewardPick = pickRandom(orderMatches);
      } else if (lockedMatches.length > 0 && roll < 0.80) {
        rewardPick = pickRandom(lockedMatches);
      } else {
        rewardPick = pickRandom(rewardStagePool);
      }
      if (!rewardPick) continue;
      usedRewardFiles.add(rewardPick.file);

      // 3. 等价数量计算
      var stageRank = { stunted: 1, s: 1, m: 2, l: 3 };
      var cRank = stageRank[costPick.stage] || 1;
      var rRank = stageRank[rewardPick.stage] || 1;
      var costQty = 1;
      var rewardQty = 1;

      if (rRank > cRank) {
        costQty = (costPick.count && costPick.count >= 2) ? 2 : 1;
        rewardQty = 1;
      } else if (cRank > rRank) {
        costQty = 1;
        rewardQty = 2;
      } else {
        costQty = (costPick.count && costPick.count >= 3 && Math.random() < 0.35) ? 2 : 1;
        rewardQty = costQty === 2 ? 2 : 1;
      }

      slots.push({
        id: "exg_" + Date.now() + "_" + i + "_" + Math.random().toString(36).slice(2, 6),
        cost: {
          speciesId: costPick.speciesId,
          speciesName: costPick.speciesName,
          variantId: costPick.variantId,
          rarity: costPick.rarity || "common",
          stage: costPick.stage || "s",
          file: costPick.file,
          displayName: costPick.displayName || costPick.file.replace(/\.png$/, "")
        },
        costQty: costQty,
        reward: {
          speciesId: rewardPick.speciesId,
          speciesName: rewardPick.speciesName,
          variantId: rewardPick.variantId,
          rarity: rewardPick.rarity || "common",
          stage: rewardPick.stage || "s",
          file: rewardPick.file,
          displayName: rewardPick.displayName || rewardPick.file.replace(/\.png$/, "")
        },
        rewardQty: rewardQty,
        traded: false
      });
    }
    return slots;
  }

  function ensureExchangeSlots() {
    var st = getShopState();
    var needMigrate = (st.exchangeSchemaVersion || 0) < EXCHANGE_SCHEMA_VERSION;
    if (needMigrate || !Array.isArray(st.recycleSlots) || st.recycleSlots.length < 4) {
      st.exchangeSchemaVersion = EXCHANGE_SCHEMA_VERSION;
      st.recycleSlots = generateFourExchangeSlots();
      if (_host && typeof _host.save === "function") _host.save();
    }
    return st;
  }

  function getAssetUrl(file) {
    if (_host && typeof _host.getAssetUrl === "function") {
      return _host.getAssetUrl(file);
    }
    return encodeURI("躬耕南阳-菌子/" + file);
  }

  function getCompostStockByFile(file) {
    if (_host && typeof _host.getCompostStock === "function") {
      return _host.getCompostStock(file);
    }
    return 0;
  }

  function getCoins() {
    return (_host && typeof _host.getCoins === "function") ? _host.getCoins() : 0;
  }

  function playClick() {
    if (_host && typeof _host.playClick === "function") _host.playClick();
  }

  function playSuccess() {
    if (_host && typeof _host.playSuccess === "function") _host.playSuccess();
  }

  function toast(msg) {
    if (_host && typeof _host.showToast === "function") _host.showToast(msg);
  }

  function buyGrocery(itemId) {
    var item = GROCERY_ITEMS.find(function (x) { return x.id === itemId; });
    if (!item) return;
    var coins = getCoins();
    if (coins < item.price) {
      playClick();
      toast("金币不足，购买「" + item.name + "」需要 " + item.price + " 金币");
      return;
    }
    if (_host && typeof _host.spendCoins === "function") {
      if (!_host.spendCoins(item.price)) {
        toast("金币不足");
        return;
      }
    }
    var st = getShopState();
    st.shopBag[item.id] = (st.shopBag[item.id] || 0) + item.qty;
    if (_host && typeof _host.onGroceryBought === "function") _host.onGroceryBought();
    if (_host && typeof _host.save === "function") _host.save();
    playSuccess();
    toast("购入「" + item.name + " ×" + item.qty + "」，当前持有 " + st.shopBag[item.id]);
    render();
  }

  function executeExchange(slotIndex) {
    var st = ensureExchangeSlots();
    var slot = st.recycleSlots[slotIndex];
    if (!slot || slot.traded) return;

    var owned = getCompostStockByFile(slot.cost.file);
    if (owned < slot.costQty) {
      playClick();
      toast("堆肥竹篓中「" + slot.cost.displayName + "」不足（当前 " + owned + "/" + slot.costQty + "）");
      return;
    }

    if (_host && typeof _host.consumeCompostMushroom === "function") {
      var consumed = _host.consumeCompostMushroom(slot.cost.file, slot.costQty);
      if (!consumed) {
        toast("堆肥竹篓库存不足");
        return;
      }
    }
    if (_host && typeof _host.grantMushroom === "function") {
      _host.grantMushroom(slot.reward, slot.rewardQty);
    }

    slot.traded = true;
    if (_host && typeof _host.onExchangeSuccess === "function") _host.onExchangeSuccess();
    if (_host && typeof _host.save === "function") _host.save();
    playSuccess();
    toast("交换成功！获得「" + slot.reward.displayName + " ×" + slot.rewardQty + "」（已放入收纳篮）");
    render();
  }

  function refreshExchangeSlots() {
    var st = getShopState();
    var refreshBtn = _rootEl ? _rootEl.querySelector("#mg-shop-refresh-btn") : null;

    if (st.freeRefreshLeft > 0) {
      st.freeRefreshLeft--;
      st.recycleSlots = generateFourExchangeSlots();
      if (_host && typeof _host.save === "function") _host.save();
      playClick();
      toast("已免费刷新交换货架（今日剩余 " + st.freeRefreshLeft + "/" + FREE_REFRESH_PER_DAY + " 次）");
    } else {
      var coins = getCoins();
      if (coins < PAID_REFRESH_COST) {
        playClick();
        toast("今日免费次数已用完，再次刷新需要 " + PAID_REFRESH_COST + " 金币");
        return;
      }
      if (_host && typeof _host.spendCoins === "function") {
        if (!_host.spendCoins(PAID_REFRESH_COST)) return;
      }
      st.recycleSlots = generateFourExchangeSlots();
      if (_host && typeof _host.save === "function") _host.save();
      playClick();
      toast("已消耗 " + PAID_REFRESH_COST + " 金币刷新交换货架");
    }

    if (refreshBtn) {
      refreshBtn.classList.remove("is-spinning");
      void refreshBtn.offsetWidth;
      refreshBtn.classList.add("is-spinning");
    }
    render();
  }

  function render() {
    if (!_rootEl) return;
    var tabGrocery = _rootEl.querySelector("#mg-shop-tab-grocery");
    var tabExchange = _rootEl.querySelector("#mg-shop-tab-exchange");
    var tabRecycle = _rootEl.querySelector("#mg-shop-tab-recycle");
    var refreshBtn = _rootEl.querySelector("#mg-shop-refresh-btn");
    var refreshMeta = _rootEl.querySelector("#mg-shop-refresh-meta");
    var content = _rootEl.querySelector("#mg-shop-content");

    tabGrocery.classList.toggle("is-active", _activeTab === "grocery");
    tabExchange.classList.toggle("is-active", _activeTab === "exchange");
    tabRecycle.classList.toggle("is-active", _activeTab === "recycle");
    refreshBtn.classList.toggle("is-visible", _activeTab === "exchange");

    var st = ensureExchangeSlots();
    var coins = getCoins();

    if (_activeTab === "exchange") {
      if (st.freeRefreshLeft > 0) {
        refreshMeta.textContent = "免费 " + st.freeRefreshLeft + "/" + FREE_REFRESH_PER_DAY;
        refreshMeta.classList.remove("is-paid");
      } else {
        refreshMeta.textContent = PAID_REFRESH_COST + "金币";
        refreshMeta.classList.add("is-paid");
      }

      var cardsHtml = st.recycleSlots.slice(0, 4).map(function (slot, idx) {
        var owned = getCompostStockByFile(slot.cost.file);
        var titleCls = slot.reward.displayName.length >= 6 ? " is-compact" : "";
        var countHtml = owned >= slot.costQty
          ? (owned + "/" + slot.costQty)
          : ('<span class="lack">' + owned + "</span>/" + slot.costQty);

        return [
          '<div class="mg-shop-card' + (slot.traded ? " is-traded" : "") + '">',
          '  <div class="mg-shop-card-title' + titleCls + '">' + escapeHtml(slot.reward.displayName) + "</div>",
          '  <div class="mg-shop-item-box">',
          '    <img class="stage-' + (slot.reward.stage || "s") + '" src="' + getAssetUrl(slot.reward.file) + '" alt="' + escapeHtml(slot.reward.displayName) + '" />',
          "  </div>",
          '  <div class="mg-shop-qty-tag">×' + slot.rewardQty + "</div>",
          '  <button type="button" class="mg-shop-buy-btn" data-exchange-idx="' + idx + '"' + (slot.traded ? " disabled" : "") + ' title="消耗堆肥竹篓内 ' + escapeHtml(slot.cost.displayName) + ' ×' + slot.costQty + '">',
          '    <div class="mg-shop-barter-pill">',
          '      <div class="mg-shop-cost-icon-wrap">',
          '        <img class="stage-' + (slot.cost.stage || "s") + '" src="' + getAssetUrl(slot.cost.file) + '" alt="' + escapeHtml(slot.cost.displayName) + '" />',
          "      </div>",
          '      <span class="mg-shop-cost-count">' + (slot.traded ? "已换完" : countHtml) + "</span>",
          "    </div>",
          "  </button>",
          slot.traded ? '  <div class="mg-shop-traded-stamp"><span>已交换</span></div>' : "",
          "</div>"
        ].join("");
      }).join("");

      content.innerHTML = [
        '<div class="mg-shop-grid">' + cardsHtml + "</div>",
        '<div class="mg-shop-exchange-tip">仅可使用「堆肥竹篓」中的废弃菌子进行交换</div>'
      ].join("");

      content.querySelectorAll("[data-exchange-idx]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          executeExchange(Number(btn.getAttribute("data-exchange-idx")));
        });
      });
    } else if (_activeTab === "recycle") {
      if (global.MushroomShopRecycleEngine && typeof global.MushroomShopRecycleEngine.render === "function") {
        global.MushroomShopRecycleEngine.render(content, _host);
      } else {
        content.innerHTML = [
          '<div class="mg-shop-empty-placeholder">',
          '  <div class="mg-shop-empty-title">回收模块加载中</div>',
          '  <div class="mg-shop-empty-sub">请稍候重试</div>',
          "</div>"
        ].join("");
      }
    } else {
      var groceryHtml = GROCERY_ITEMS.map(function (item) {
        var lack = coins < item.price;
        return [
          '<div class="mg-shop-card">',
          '  <div class="mg-shop-card-title">' + escapeHtml(item.name) + "</div>",
          '  <div class="mg-shop-item-box">',
          '    <img src="' + item.img + '" alt="' + escapeHtml(item.name) + '" />',
          "  </div>",
          '  <div class="mg-shop-qty-tag">×' + item.qty + "</div>",
          '  <button type="button" class="mg-shop-buy-btn" data-grocery-id="' + item.id + '" title="花费 ' + item.price + ' 金币购买 ' + escapeHtml(item.name) + '">',
          '    <span class="mg-shop-price-num' + (lack ? " is-lack" : "") + '">' + item.price + "</span>",
          "  </button>",
          "</div>"
        ].join("");
      }).join("");

      content.innerHTML = [
        '<div class="mg-shop-grid">' + groceryHtml + "</div>",
        '<div class="mg-shop-grocery-foot">',
        '  <span>行囊持有：白薯 ' + st.shopBag.sweetPotato + " · 子弹 " + st.shopBag.bullet + "</span>",
        '  <span class="mg-shop-foot-coins"><img src="躬耕南阳-背景/局内金币图标.png" alt="金币" />' + coins + "</span>",
        "</div>"
      ].join("");

      content.querySelectorAll("[data-grocery-id]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          buyGrocery(btn.getAttribute("data-grocery-id"));
        });
      });
    }
  }

  function switchTab(tab) {
    if (tab !== "grocery" && tab !== "exchange" && tab !== "recycle") return;
    if (_activeTab === tab) return;
    _activeTab = tab;
    if (global.MushroomShopRecycleEngine && typeof global.MushroomShopRecycleEngine.resetSelection === "function") {
      global.MushroomShopRecycleEngine.resetSelection();
    }
    playClick();
    render();
  }

  function init(hostBridge) {
    _host = hostBridge || {};
    ensureDom();
  }

  function open(defaultTab) {
    ensureDom();
    if (defaultTab === "grocery" || defaultTab === "exchange" || defaultTab === "recycle") {
      _activeTab = defaultTab;
    }
    _isOpen = true;
    applyStageGeometry(_stageEl);
    render();
    _rootEl.classList.add("is-open");
    playClick();
  }

  function close() {
    if (!_rootEl || !_isOpen) return;
    _isOpen = false;
    _rootEl.classList.remove("is-open");
    if (global.MushroomShopRecycleEngine && typeof global.MushroomShopRecycleEngine.resetSelection === "function") {
      global.MushroomShopRecycleEngine.resetSelection();
    }
    playClick();
  }

  return {
    init: init,
    open: open,
    close: close,
    switchTab: switchTab,
    render: render,
    isOpen: function () { return _isOpen; }
  };
});
