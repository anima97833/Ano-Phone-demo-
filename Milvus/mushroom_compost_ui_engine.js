/**
 * 躬耕南阳 · 菌林培育 — 堆肥竹篓独立美化引擎（通用栏ui.png + 4列聚合网格 + 商店交换联动）
 * 独立挂载 window.MushroomCompostUIEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomCompostUIEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STAGE = { width: 1200, height: 1797, aspect: 1200 / 1797 };
  var SHOP_ASSET = "躬耕南阳-背景/商店系统/";
  var BG_ASSET = "躬耕南阳-背景/";

  var _host = null;
  var _rootEl = null;
  var _stageEl = null;
  var _isOpen = false;
  var _activeTab = "all"; // 'all' | 'stunted' | 'mature'
  var _selectedFile = null;
  var _resizeBound = false;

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
      w = Math.min(vw * 0.94, vh * 0.91 * STAGE.aspect);
      h = w / STAGE.aspect;
      if (h > vh * 0.92) {
        h = vh * 0.92;
        w = h * STAGE.aspect;
      }
    } else {
      h = Math.min(vh * 0.89, 730);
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
    if (document.getElementById("mg-compost-ui-style")) return;
    var style = document.createElement("style");
    style.id = "mg-compost-ui-style";
    style.textContent = [
      "#mg-cmp-backdrop {",
      "  position: fixed; inset: 0; z-index: 256;",
      "  display: none; align-items: center; justify-content: center;",
      "  background: rgba(18, 14, 10, 0.62);",
      "  backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);",
      "  padding: 6px; box-sizing: border-box;",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-cmp-backdrop.is-open { display: flex; }",
      ".mg-cmp-stage {",
      "  position: relative; flex-shrink: 0;",
      "  background: url('" + SHOP_ASSET + "通用栏ui.png') no-repeat center / 100% 100%;",
      "  container-type: inline-size;",
      "  filter: drop-shadow(0 18px 36px rgba(10, 8, 5, 0.48));",
      "  animation: mgCmpPopIn 0.22s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgCmpPopIn {",
      "  from { opacity: 0; transform: scale(0.94) translateY(8px); }",
      "  to { opacity: 1; transform: scale(1) translateY(0); }",
      "}",
      ".mg-cmp-title-label {",
      "  position: absolute; left: 5.2%; top: 10.0%; z-index: 8; pointer-events: none;",
      "  font-size: 5.0cqw; font-weight: 800; color: #FAF6E8; letter-spacing: 0.35cqw;",
      "  text-shadow: 0 1.5px 3px rgba(48, 38, 22, 0.8), 0 0 1px rgba(48, 38, 22, 0.9);",
      "}",
      ".mg-cmp-close-hotspot {",
      "  position: absolute; left: 88.2%; top: 8.0%; width: 9.8%; height: 6.4%;",
      "  border: none; background: transparent; cursor: pointer; padding: 0; z-index: 12;",
      "  border-radius: 50%; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-cmp-close-hotspot:active { transform: scale(0.88); }",
      ".mg-cmp-top-bar {",
      "  position: absolute; left: 10.0%; right: 10.0%; top: 15.6%; height: 5.8%;",
      "  display: flex; align-items: center; justify-content: space-between; gap: 1.5cqw; z-index: 8;",
      "}",
      ".mg-cmp-tabs { display: flex; align-items: center; gap: 1.6cqw; height: 100%; }",
      ".mg-cmp-tab-btn {",
      "  width: 18.6cqw; height: 90%; border: none; padding: 0; cursor: pointer;",
      "  background: url('" + SHOP_ASSET + "分类-非当前选中.png') no-repeat center / 100% 100%;",
      "  color: #7D6449; font-family: inherit; font-size: 3.6cqw; font-weight: 800;",
      "  letter-spacing: 0.2cqw; display: inline-flex; align-items: center; justify-content: center;",
      "  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-cmp-tab-btn:active { transform: scale(0.94); }",
      ".mg-cmp-tab-btn.is-active {",
      "  background-image: url('" + SHOP_ASSET + "分类-当前选中.png');",
      "  color: #6B4D2E; text-shadow: 0 1px 0 rgba(255, 252, 238, 0.72);",
      "}",
      ".mg-cmp-energy-pill {",
      "  padding: 0.8cqw 2.2cqw; border-radius: 999px;",
      "  background: rgba(126, 102, 74, 0.14); border: 1px solid rgba(138, 110, 78, 0.28);",
      "  color: #6D543B; font-size: 2.75cqw; font-weight: 800; white-space: nowrap;",
      "  font-variant-numeric: tabular-nums; flex-shrink: 0;",
      "}",
      ".mg-cmp-energy-pill.is-fertile {",
      "  background: rgba(135, 151, 97, 0.24); border-color: rgba(114, 134, 72, 0.52); color: #4E6329;",
      "}",
      ".mg-cmp-panel {",
      "  position: absolute; left: 10.4%; right: 10.4%; top: 23.6%; bottom: 15.5%;",
      "  display: flex; flex-direction: column; overflow: hidden; z-index: 6;",
      "  border-radius: 10px;",
      "}",
      ".mg-cmp-scroll {",
      "  flex: 1; overflow-y: auto; overflow-x: hidden;",
      "  padding: 2.6cqw 2.4cqw 3.2cqw; box-sizing: border-box;",
      "  scrollbar-width: none; -webkit-overflow-scrolling: touch;",
      "}",
      ".mg-cmp-scroll::-webkit-scrollbar { display: none; }",
      ".mg-cmp-scroll.has-action-card { padding-bottom: 33cqw; }",
      ".mg-cmp-grid {",
      "  display: grid; grid-template-columns: repeat(4, 1fr);",
      "  column-gap: 2.2cqw; row-gap: 2.8cqw; align-items: start;",
      "}",
      ".mg-cmp-cell {",
      "  display: flex; flex-direction: column; align-items: center; gap: 1.0cqw;",
      "  border: none; background: transparent; padding: 0; cursor: pointer;",
      "  font-family: inherit; -webkit-tap-highlight-color: transparent;",
      "  transition: transform 0.14s ease;",
      "}",
      ".mg-cmp-cell:active { transform: scale(0.94); }",
      ".mg-cmp-tile {",
      "  position: relative; width: 100%; aspect-ratio: 1200 / 1046;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  padding: 5%; box-sizing: border-box; border-radius: 10px;",
      "  transition: box-shadow 0.15s ease, transform 0.15s ease;",
      "}",
      ".mg-cmp-cell.is-selected .mg-cmp-tile {",
      "  box-shadow: 0 0 0 2.2px #C89344, 0 4px 10px rgba(176, 122, 42, 0.34);",
      "  transform: translateY(-1px);",
      "}",
      ".mg-cmp-img-mask {",
      "  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;",
      "  overflow: hidden; border-radius: 6px;",
      "}",
      ".mg-cmp-img-mask img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-cmp-img-mask img.stage-s { transform: scale(2.05); }",
      ".mg-cmp-img-mask img.stage-m { transform: scale(1.52); }",
      ".mg-cmp-img-mask img.stage-l { transform: scale(1.20); }",
      ".mg-cmp-img-mask img.stage-stunted { transform: scale(1.85); }",
      ".mg-cmp-swap-tag {",
      "  position: absolute; left: 2%; top: 2%; z-index: 4;",
      "  padding: 0.4cqw 1.3cqw; border-radius: 4px;",
      "  background: #879761; color: #FFFDF6;",
      "  font-size: 2.35cqw; font-weight: 800; line-height: 1.2;",
      "  box-shadow: 0 1px 2px rgba(40, 48, 24, 0.32); pointer-events: none;",
      "}",
      ".mg-cmp-qty-tag {",
      "  position: absolute; right: 4%; bottom: 4%; z-index: 4;",
      "  min-width: 24%; padding: 0.3cqw 1.1cqw; border-radius: 5px;",
      "  background: rgba(255, 252, 244, 0.92); color: #5C4734;",
      "  font-size: 2.65cqw; font-weight: 800; line-height: 1.15; text-align: center;",
      "  font-variant-numeric: tabular-nums; pointer-events: none;",
      "  box-shadow: 0 1px 2px rgba(72, 54, 34, 0.18);",
      "}",
      ".mg-cmp-name {",
      "  width: 100%; font-size: 2.75cqw; font-weight: 700; color: #6B533C;",
      "  line-height: 1.22; text-align: center; word-break: break-all;",
      "  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;",
      "}",
      ".mg-cmp-empty {",
      "  height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;",
      "  gap: 2cqw; text-align: center; padding: 0 6cqw; color: #9A846B;",
      "}",
      ".mg-cmp-empty-title { font-size: 4.1cqw; font-weight: 800; color: #7C634A; }",
      ".mg-cmp-empty-sub { font-size: 3.0cqw; font-weight: 600; color: #A28D76; line-height: 1.6; }",
      "/* 底部选中操作卡片 */",
      ".mg-cmp-action-card {",
      "  position: absolute; left: 2.2cqw; right: 2.2cqw; bottom: 2.0cqw; z-index: 10;",
      "  background: rgba(251, 246, 234, 0.97);",
      "  border: 1.5px solid rgba(186, 152, 108, 0.62);",
      "  border-radius: 12px; padding: 2.4cqw 2.8cqw;",
      "  box-shadow: 0 6px 18px rgba(48, 34, 18, 0.24);",
      "  display: flex; flex-direction: column; gap: 2.0cqw;",
      "  animation: mgCmpCardUp 0.18s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgCmpCardUp {",
      "  from { opacity: 0; transform: translateY(10px); }",
      "  to { opacity: 1; transform: translateY(0); }",
      "}",
      ".mg-cmp-card-head { display: flex; align-items: center; gap: 2.4cqw; }",
      ".mg-cmp-card-thumb {",
      "  width: 11.2cqw; height: 11.2cqw; flex-shrink: 0; border-radius: 8px;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center; overflow: hidden;",
      "}",
      ".mg-cmp-card-thumb img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-cmp-card-thumb img.stage-s { transform: scale(2.05); }",
      ".mg-cmp-card-thumb img.stage-m { transform: scale(1.52); }",
      ".mg-cmp-card-thumb img.stage-l { transform: scale(1.20); }",
      ".mg-cmp-card-thumb img.stage-stunted { transform: scale(1.85); }",
      ".mg-cmp-card-info { flex: 1; min-width: 0; }",
      ".mg-cmp-card-title-row { display: flex; align-items: center; gap: 1.4cqw; flex-wrap: wrap; }",
      ".mg-cmp-card-name { font-size: 3.7cqw; font-weight: 800; color: #4A3828; }",
      ".mg-cmp-card-qty { font-size: 3.1cqw; font-weight: 800; color: #8A653E; font-variant-numeric: tabular-nums; }",
      ".mg-cmp-card-swap-pill {",
      "  padding: 0.25cqw 1.3cqw; border-radius: 999px; background: #879761; color: #FFFDF6;",
      "  font-size: 2.35cqw; font-weight: 800;",
      "}",
      ".mg-cmp-card-meta { font-size: 2.75cqw; font-weight: 600; color: #8C745B; margin-top: 0.4cqw; }",
      ".mg-cmp-card-dismiss {",
      "  width: 6.4cqw; height: 6.4cqw; border-radius: 50%; border: none;",
      "  background: rgba(138, 110, 80, 0.14); color: #6E543B; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;",
      "}",
      ".mg-cmp-card-dismiss svg { width: 3.6cqw; height: 3.6cqw; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }",
      ".mg-cmp-card-actions { display: flex; align-items: center; gap: 2.0cqw; }",
      ".mg-cmp-act-btn {",
      "  flex: 1 1 auto; height: 7.6cqw; padding: 0 2.6cqw;",
      "  border-radius: 999px; border: 1px solid rgba(164, 134, 98, 0.45);",
      "  background: #F4EAD6; color: #5C4630; font-family: inherit;",
      "  font-size: 3.1cqw; font-weight: 800; cursor: pointer; white-space: nowrap;",
      "  transition: transform 0.12s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-cmp-act-btn:active { transform: scale(0.94); }",
      ".mg-cmp-act-btn.primary {",
      "  background: linear-gradient(180deg, #8DA064 0%, #6F8448 100%);",
      "  border-color: #62773D; color: #FFFDF6;",
      "}",
      ".mg-cmp-act-btn.danger {",
      "  background: #F8E5DF; border-color: rgba(196, 118, 98, 0.5); color: #9C4638;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-cmp-backdrop";
    _rootEl.innerHTML = [
      '<div class="mg-cmp-stage" id="mg-cmp-stage">',
      '  <div class="mg-cmp-title-label">堆肥竹篓</div>',
      '  <button type="button" class="mg-cmp-close-hotspot" id="mg-cmp-close" title="关闭堆肥竹篓" aria-label="关闭堆肥竹篓"></button>',
      '  <div class="mg-cmp-top-bar">',
      '    <div class="mg-cmp-tabs">',
      '      <button type="button" class="mg-cmp-tab-btn is-active" id="mg-cmp-tab-all" data-tab="all">全部</button>',
      '      <button type="button" class="mg-cmp-tab-btn" id="mg-cmp-tab-stunted" data-tab="stunted">畸形</button>',
      '      <button type="button" class="mg-cmp-tab-btn" id="mg-cmp-tab-mature" data-tab="mature">成熟</button>',
      '    </div>',
      '    <span class="mg-cmp-energy-pill" id="mg-cmp-energy-pill">养分 0%</span>',
      '  </div>',
      '  <div class="mg-cmp-panel" id="mg-cmp-panel"></div>',
      '</div>'
    ].join("");
    document.body.appendChild(_rootEl);
    _stageEl = _rootEl.querySelector("#mg-cmp-stage");

    _rootEl.addEventListener("click", function (e) {
      if (e.target === _rootEl) close();
    });
    _rootEl.querySelector("#mg-cmp-close").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });
    ["all", "stunted", "mature"].forEach(function (tab) {
      _rootEl.querySelector("#mg-cmp-tab-" + tab).addEventListener("click", function (e) {
        e.stopPropagation();
        switchTab(tab);
      });
    });

    if (!_resizeBound) {
      _resizeBound = true;
      global.addEventListener("resize", function () {
        if (_isOpen && _stageEl) applyStageGeometry(_stageEl);
      });
    }
  }

  function playClick() {
    if (_host && typeof _host.playClick === "function") _host.playClick();
  }

  function getAssetUrl(file) {
    if (_host && typeof _host.getAssetUrl === "function") return _host.getAssetUrl(file);
    return encodeURI("躬耕南阳-菌子/" + file);
  }

  function groupCompostItems() {
    var list = (_host && typeof _host.getCompostItems === "function") ? (_host.getCompostItems() || []) : [];
    var filtered = list.filter(function (it) {
      if (!it || !it.file) return false;
      if (_activeTab === "stunted") return it.stage === "stunted";
      if (_activeTab === "mature") return it.stage !== "stunted";
      return true;
    });
    var map = new Map();
    filtered.forEach(function (item) {
      var entry = map.get(item.file);
      if (entry) {
        entry.count++;
      } else {
        map.set(item.file, {
          file: item.file,
          item: item,
          count: 1
        });
      }
    });
    return Array.from(map.values());
  }

  function getShopExchangeFileSet() {
    if (!_host || typeof _host.getShopExchangeFiles !== "function") return new Set();
    return new Set(_host.getShopExchangeFiles() || []);
  }

  function getRarityLabel(r) {
    if (_host && typeof _host.getRarityLabel === "function") return _host.getRarityLabel(r);
    return "凡品";
  }

  function getStageLabel(s) {
    if (s === "stunted") return "发育不良";
    if (_host && typeof _host.getStageLabel === "function") return _host.getStageLabel(s);
    return "";
  }

  function render() {
    if (!_rootEl) return;
    ["all", "stunted", "mature"].forEach(function (tab) {
      var btn = _rootEl.querySelector("#mg-cmp-tab-" + tab);
      if (btn) btn.classList.toggle("is-active", _activeTab === tab);
    });

    var energyPill = _rootEl.querySelector("#mg-cmp-energy-pill");
    if (energyPill && _host && typeof _host.getCompostEnergyInfo === "function") {
      var info = _host.getCompostEnergyInfo() || { energy: 0, fertileReady: false };
      energyPill.classList.toggle("is-fertile", Boolean(info.fertileReady));
      energyPill.textContent = info.fertileReady ? "丰沃就绪" : ("养分 " + Math.round(info.energy || 0) + "%");
    }

    var panel = _rootEl.querySelector("#mg-cmp-panel");
    var groups = groupCompostItems();
    var swapSet = getShopExchangeFileSet();

    if (groups.length === 0) {
      _selectedFile = null;
      var emptySub = _activeTab === "all"
        ? "将草地或收纳篮中多余、畸形的菌子投入堆肥<br/>即可在此查看并前往商店「交换」页换取新菌子"
        : ("当前分类下暂无废弃菌子");
      panel.innerHTML = [
        '<div class="mg-cmp-empty">',
        '  <div class="mg-cmp-empty-title">堆肥竹篓空空如也</div>',
        '  <div class="mg-cmp-empty-sub">' + emptySub + "</div>",
        "</div>"
      ].join("");
      return;
    }

    var selectedGroup = _selectedFile
      ? groups.find(function (g) { return g.file === _selectedFile; }) || null
      : null;
    if (_selectedFile && !selectedGroup) _selectedFile = null;

    var gridHtml = groups.map(function (g) {
      var it = g.item;
      var canSwap = swapSet.has(g.file);
      var isSel = _selectedFile === g.file;
      return [
        '<button type="button" class="mg-cmp-cell' + (isSel ? " is-selected" : "") + '" data-file="' + escapeHtml(g.file) + '">',
        '  <div class="mg-cmp-tile">',
        canSwap ? '    <span class="mg-cmp-swap-tag">可换</span>' : "",
        '    <div class="mg-cmp-img-mask">',
        '      <img class="stage-' + (it.stage || "s") + '" src="' + getAssetUrl(g.file) + '" loading="lazy" alt="' + escapeHtml(it.displayName) + '" />',
        "    </div>",
        '    <span class="mg-cmp-qty-tag">' + g.count + "</span>",
        "  </div>",
        '  <div class="mg-cmp-name">' + escapeHtml(it.displayName) + "</div>",
        "</button>"
      ].join("");
    }).join("");

    var cardHtml = "";
    if (selectedGroup) {
      var sItem = selectedGroup.item;
      var sCanSwap = swapSet.has(selectedGroup.file);
      var rarityTxt = sItem.stage === "stunted" ? "畸形" : getRarityLabel(sItem.rarity);
      cardHtml = [
        '<div class="mg-cmp-action-card" id="mg-cmp-action-card">',
        '  <div class="mg-cmp-card-head">',
        '    <div class="mg-cmp-card-thumb">',
        '      <img class="stage-' + (sItem.stage || "s") + '" src="' + getAssetUrl(selectedGroup.file) + '" alt="' + escapeHtml(sItem.displayName) + '" />',
        "    </div>",
        '    <div class="mg-cmp-card-info">',
        '      <div class="mg-cmp-card-title-row">',
        '        <span class="mg-cmp-card-name">' + escapeHtml(sItem.displayName) + "</span>",
        '        <span class="mg-cmp-card-qty">×' + selectedGroup.count + "</span>",
        sCanSwap ? '        <span class="mg-cmp-card-swap-pill">商店可换</span>' : "",
        "      </div>",
        '      <div class="mg-cmp-card-meta">' + escapeHtml(rarityTxt) + " · " + escapeHtml(getStageLabel(sItem.stage)) + "</div>",
        "    </div>",
        '    <button type="button" class="mg-cmp-card-dismiss" id="mg-cmp-card-dismiss" title="收起操作卡">',
        '      <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
        "    </button>",
        "  </div>",
        '  <div class="mg-cmp-card-actions">',
        '    <button type="button" class="mg-cmp-act-btn primary" data-act="exchange">前往交换</button>',
        '    <button type="button" class="mg-cmp-act-btn danger" data-act="discard">清理1株</button>',
        "  </div>",
        "</div>"
      ].join("");
    }

    panel.innerHTML = [
      '<div class="mg-cmp-scroll' + (selectedGroup ? " has-action-card" : "") + '">',
      '  <div class="mg-cmp-grid">' + gridHtml + "</div>",
      "</div>",
      cardHtml
    ].join("");

    panel.querySelectorAll(".mg-cmp-cell").forEach(function (cell) {
      cell.addEventListener("click", function (e) {
        e.stopPropagation();
        var file = cell.getAttribute("data-file");
        playClick();
        _selectedFile = (_selectedFile === file) ? null : file;
        render();
      });
    });

    if (selectedGroup) {
      var dismissBtn = panel.querySelector("#mg-cmp-card-dismiss");
      if (dismissBtn) {
        dismissBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          playClick();
          _selectedFile = null;
          render();
        });
      }
      var selFile = selectedGroup.file;
      panel.querySelectorAll(".mg-cmp-act-btn").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var act = btn.getAttribute("data-act");
          if (!_host) return;
          if (act === "exchange" && typeof _host.onGoExchange === "function") {
            _host.onGoExchange();
          } else if (act === "discard" && typeof _host.onDiscardOne === "function") {
            _host.onDiscardOne(selFile);
            if (_isOpen) render();
          }
        });
      });
    }
  }

  function switchTab(tab) {
    if (tab !== "all" && tab !== "stunted" && tab !== "mature") return;
    if (_activeTab === tab) return;
    _activeTab = tab;
    _selectedFile = null;
    playClick();
    render();
  }

  function init(hostBridge) {
    _host = hostBridge || {};
    ensureDom();
  }

  function open(defaultTab) {
    ensureDom();
    _activeTab = (defaultTab === "all" || defaultTab === "stunted" || defaultTab === "mature") ? defaultTab : "all";
    _selectedFile = null;
    _isOpen = true;
    applyStageGeometry(_stageEl);
    render();
    _rootEl.classList.add("is-open");
  }

  function close() {
    if (!_rootEl || !_isOpen) return;
    _isOpen = false;
    _selectedFile = null;
    _rootEl.classList.remove("is-open");
    playClick();
  }

  return {
    init: init,
    open: open,
    close: close,
    render: render,
    switchTab: switchTab,
    isOpen: function () { return _isOpen; }
  };
});

