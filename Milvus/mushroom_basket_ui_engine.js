/**
 * 躬耕南阳 · 菌林培育 — 收纳篮独立美化引擎（通用栏ui.png + 4列聚合网格 + 底部操作卡）
 * 独立挂载 window.MushroomBasketUIEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomBasketUIEngine = factory(root);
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
  var _activeTab = "mushrooms"; // 'props' | 'mushrooms'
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
    if (document.getElementById("mg-basket-ui-style")) return;
    var style = document.createElement("style");
    style.id = "mg-basket-ui-style";
    style.textContent = [
      "#mg-bsk-backdrop {",
      "  position: fixed; inset: 0; z-index: 255;",
      "  display: none; align-items: center; justify-content: center;",
      "  background: rgba(18, 14, 10, 0.62);",
      "  backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);",
      "  padding: 6px; box-sizing: border-box;",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-bsk-backdrop.is-open { display: flex; }",
      ".mg-bsk-stage {",
      "  position: relative; flex-shrink: 0;",
      "  background: url('" + SHOP_ASSET + "通用栏ui.png') no-repeat center / 100% 100%;",
      "  container-type: inline-size;",
      "  filter: drop-shadow(0 18px 36px rgba(10, 8, 5, 0.48));",
      "  animation: mgBskPopIn 0.22s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgBskPopIn {",
      "  from { opacity: 0; transform: scale(0.94) translateY(8px); }",
      "  to { opacity: 1; transform: scale(1) translateY(0); }",
      "}",
      ".mg-bsk-title-label {",
      "  position: absolute; left: 5.2%; top: 10.0%; z-index: 8; pointer-events: none;",
      "  font-size: 5.2cqw; font-weight: 800; color: #FAF6E8; letter-spacing: 0.45cqw;",
      "  text-shadow: 0 1.5px 3px rgba(48, 38, 22, 0.8), 0 0 1px rgba(48, 38, 22, 0.9);",
      "}",
      ".mg-bsk-close-hotspot {",
      "  position: absolute; left: 88.2%; top: 8.0%; width: 9.8%; height: 6.4%;",
      "  border: none; background: transparent; cursor: pointer; padding: 0; z-index: 12;",
      "  border-radius: 50%; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-bsk-close-hotspot:active { transform: scale(0.88); }",
      ".mg-bsk-tabs {",
      "  position: absolute; left: 10.2%; right: 10.2%; top: 15.6%; height: 5.8%;",
      "  display: flex; align-items: center; gap: 2.8cqw; z-index: 8;",
      "}",
      ".mg-bsk-tab-btn {",
      "  width: 25.2cqw; height: 92%; border: none; padding: 0; cursor: pointer;",
      "  background: url('" + SHOP_ASSET + "分类-非当前选中.png') no-repeat center / 100% 100%;",
      "  color: #7D6449; font-family: inherit; font-size: 3.85cqw; font-weight: 800;",
      "  letter-spacing: 0.25cqw; display: inline-flex; align-items: center; justify-content: center;",
      "  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-bsk-tab-btn:active { transform: scale(0.94); }",
      ".mg-bsk-tab-btn.is-active {",
      "  background-image: url('" + SHOP_ASSET + "分类-当前选中.png');",
      "  color: #6B4D2E; text-shadow: 0 1px 0 rgba(255, 252, 238, 0.72);",
      "}",
      ".mg-bsk-panel {",
      "  position: absolute; left: 10.4%; right: 10.4%; top: 23.6%; bottom: 15.5%;",
      "  display: flex; flex-direction: column; overflow: hidden; z-index: 6;",
      "  border-radius: 10px;",
      "}",
      ".mg-bsk-scroll {",
      "  flex: 1; overflow-y: auto; overflow-x: hidden;",
      "  padding: 2.6cqw 2.4cqw 3.2cqw; box-sizing: border-box;",
      "  scrollbar-width: none; -webkit-overflow-scrolling: touch;",
      "}",
      ".mg-bsk-scroll::-webkit-scrollbar { display: none; }",
      ".mg-bsk-scroll.has-action-card { padding-bottom: 34cqw; }",
      ".mg-bsk-grid {",
      "  display: grid; grid-template-columns: repeat(4, 1fr);",
      "  column-gap: 2.2cqw; row-gap: 2.8cqw; align-items: start;",
      "}",
      ".mg-bsk-cell {",
      "  display: flex; flex-direction: column; align-items: center; gap: 1.0cqw;",
      "  border: none; background: transparent; padding: 0; cursor: pointer;",
      "  font-family: inherit; -webkit-tap-highlight-color: transparent;",
      "  transition: transform 0.14s ease;",
      "}",
      ".mg-bsk-cell:active { transform: scale(0.94); }",
      ".mg-bsk-tile {",
      "  position: relative; width: 100%; aspect-ratio: 1200 / 1046;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  padding: 5%; box-sizing: border-box; border-radius: 10px;",
      "  transition: box-shadow 0.15s ease, transform 0.15s ease;",
      "}",
      ".mg-bsk-cell.is-selected .mg-bsk-tile {",
      "  box-shadow: 0 0 0 2.2px #C89344, 0 4px 10px rgba(176, 122, 42, 0.34);",
      "  transform: translateY(-1px);",
      "}",
      ".mg-bsk-img-mask {",
      "  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;",
      "  overflow: hidden; border-radius: 6px;",
      "}",
      ".mg-bsk-img-mask img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-bsk-img-mask img.stage-s { transform: scale(2.05); }",
      ".mg-bsk-img-mask img.stage-m { transform: scale(1.52); }",
      ".mg-bsk-img-mask img.stage-l { transform: scale(1.20); }",
      ".mg-bsk-img-mask img.stage-stunted { transform: scale(1.85); }",
      ".mg-bsk-order-tag {",
      "  position: absolute; left: 2%; top: 2%; z-index: 4;",
      "  padding: 0.4cqw 1.3cqw; border-radius: 4px;",
      "  background: #879761; color: #FFFDF6;",
      "  font-size: 2.35cqw; font-weight: 800; line-height: 1.2;",
      "  box-shadow: 0 1px 2px rgba(40, 48, 24, 0.32); pointer-events: none;",
      "}",
      ".mg-bsk-qty-tag {",
      "  position: absolute; right: 4%; bottom: 4%; z-index: 4;",
      "  min-width: 24%; padding: 0.3cqw 1.1cqw; border-radius: 5px;",
      "  background: rgba(255, 252, 244, 0.92); color: #5C4734;",
      "  font-size: 2.65cqw; font-weight: 800; line-height: 1.15; text-align: center;",
      "  font-variant-numeric: tabular-nums; pointer-events: none;",
      "  box-shadow: 0 1px 2px rgba(72, 54, 34, 0.18);",
      "}",
      ".mg-bsk-name {",
      "  width: 100%; font-size: 2.75cqw; font-weight: 700; color: #6B533C;",
      "  line-height: 1.22; text-align: center; word-break: break-all;",
      "  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;",
      "}",
      ".mg-bsk-empty {",
      "  height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;",
      "  gap: 2cqw; text-align: center; padding: 0 6cqw; color: #9A846B;",
      "}",
      ".mg-bsk-empty-title { font-size: 4.1cqw; font-weight: 800; color: #7C634A; }",
      ".mg-bsk-empty-sub { font-size: 3.0cqw; font-weight: 600; color: #A28D76; line-height: 1.6; }",
      "/* 底部选中操作卡片 */",
      ".mg-bsk-action-card {",
      "  position: absolute; left: 2.2cqw; right: 2.2cqw; bottom: 2.0cqw; z-index: 10;",
      "  background: rgba(251, 246, 234, 0.97);",
      "  border: 1.5px solid rgba(186, 152, 108, 0.62);",
      "  border-radius: 12px; padding: 2.4cqw 2.8cqw;",
      "  box-shadow: 0 6px 18px rgba(48, 34, 18, 0.24);",
      "  display: flex; flex-direction: column; gap: 2.0cqw;",
      "  animation: mgBskCardUp 0.18s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgBskCardUp {",
      "  from { opacity: 0; transform: translateY(10px); }",
      "  to { opacity: 1; transform: translateY(0); }",
      "}",
      ".mg-bsk-card-head {",
      "  display: flex; align-items: center; gap: 2.4cqw;",
      "}",
      ".mg-bsk-card-thumb {",
      "  width: 11.2cqw; height: 11.2cqw; flex-shrink: 0; border-radius: 8px;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center; overflow: hidden;",
      "}",
      ".mg-bsk-card-thumb img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-bsk-card-thumb img.stage-s { transform: scale(2.05); }",
      ".mg-bsk-card-thumb img.stage-m { transform: scale(1.52); }",
      ".mg-bsk-card-thumb img.stage-l { transform: scale(1.20); }",
      ".mg-bsk-card-thumb img.stage-stunted { transform: scale(1.85); }",
      ".mg-bsk-card-info { flex: 1; min-width: 0; }",
      ".mg-bsk-card-title-row { display: flex; align-items: center; gap: 1.4cqw; flex-wrap: wrap; }",
      ".mg-bsk-card-name { font-size: 3.7cqw; font-weight: 800; color: #4A3828; }",
      ".mg-bsk-card-qty { font-size: 3.1cqw; font-weight: 800; color: #8A653E; font-variant-numeric: tabular-nums; }",
      ".mg-bsk-card-order-pill {",
      "  padding: 0.25cqw 1.3cqw; border-radius: 999px; background: #879761; color: #FFFDF6;",
      "  font-size: 2.35cqw; font-weight: 800;",
      "}",
      ".mg-bsk-card-meta { font-size: 2.75cqw; font-weight: 600; color: #8C745B; margin-top: 0.4cqw; }",
      ".mg-bsk-card-dismiss {",
      "  width: 6.4cqw; height: 6.4cqw; border-radius: 50%; border: none;",
      "  background: rgba(138, 110, 80, 0.14); color: #6E543B; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;",
      "}",
      ".mg-bsk-card-dismiss svg { width: 3.6cqw; height: 3.6cqw; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }",
      ".mg-bsk-card-actions {",
      "  display: flex; align-items: center; flex-wrap: wrap; gap: 1.6cqw;",
      "}",
      ".mg-bsk-act-btn {",
      "  flex: 1 1 auto; min-width: 15cqw; height: 7.4cqw; padding: 0 2.4cqw;",
      "  border-radius: 999px; border: 1px solid rgba(164, 134, 98, 0.45);",
      "  background: #F4EAD6; color: #5C4630; font-family: inherit;",
      "  font-size: 3.0cqw; font-weight: 800; cursor: pointer; white-space: nowrap;",
      "  transition: transform 0.12s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-bsk-act-btn:active { transform: scale(0.94); }",
      ".mg-bsk-act-btn.primary {",
      "  background: linear-gradient(180deg, #8DA064 0%, #6F8448 100%);",
      "  border-color: #62773D; color: #FFFDF6;",
      "}",
      ".mg-bsk-act-btn.compost {",
      "  background: #F7E4D1; border-color: rgba(196, 136, 88, 0.55); color: #8A4D2A;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-bsk-backdrop";
    _rootEl.innerHTML = [
      '<div class="mg-bsk-stage" id="mg-bsk-stage">',
      '  <div class="mg-bsk-title-label">收纳篮</div>',
      '  <button type="button" class="mg-bsk-close-hotspot" id="mg-bsk-close" title="关闭收纳篮" aria-label="关闭收纳篮"></button>',
      '  <div class="mg-bsk-tabs">',
      '    <button type="button" class="mg-bsk-tab-btn" id="mg-bsk-tab-props" data-tab="props">培育道具</button>',
      '    <button type="button" class="mg-bsk-tab-btn is-active" id="mg-bsk-tab-mushrooms" data-tab="mushrooms">菌子</button>',
      '  </div>',
      '  <div class="mg-bsk-panel" id="mg-bsk-panel"></div>',
      '</div>'
    ].join("");
    document.body.appendChild(_rootEl);
    _stageEl = _rootEl.querySelector("#mg-bsk-stage");

    _rootEl.addEventListener("click", function (e) {
      if (e.target === _rootEl) close();
    });
    _rootEl.querySelector("#mg-bsk-close").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });
    _rootEl.querySelector("#mg-bsk-tab-props").addEventListener("click", function (e) {
      e.stopPropagation();
      switchTab("props");
    });
    _rootEl.querySelector("#mg-bsk-tab-mushrooms").addEventListener("click", function (e) {
      e.stopPropagation();
      switchTab("mushrooms");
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

  function groupBasketItems() {
    var list = (_host && typeof _host.getBasketItems === "function") ? (_host.getBasketItems() || []) : [];
    var map = new Map();
    list.forEach(function (item) {
      if (!item || !item.file) return;
      var entry = map.get(item.file);
      if (entry) {
        entry.count++;
        entry.ids.push(item.id);
      } else {
        map.set(item.file, {
          file: item.file,
          item: item,
          ids: [item.id],
          count: 1
        });
      }
    });
    return Array.from(map.values());
  }

  function getOrderFileSet() {
    if (!_host || typeof _host.getActiveOrderFiles !== "function") return new Set();
    return new Set(_host.getActiveOrderFiles() || []);
  }

  function getRarityLabel(r) {
    if (_host && typeof _host.getRarityLabel === "function") return _host.getRarityLabel(r);
    return "凡品";
  }

  function getStageLabel(s) {
    if (_host && typeof _host.getStageLabel === "function") return _host.getStageLabel(s);
    return "";
  }

  function render() {
    if (!_rootEl) return;
    var tabProps = _rootEl.querySelector("#mg-bsk-tab-props");
    var tabMushrooms = _rootEl.querySelector("#mg-bsk-tab-mushrooms");
    var panel = _rootEl.querySelector("#mg-bsk-panel");

    tabProps.classList.toggle("is-active", _activeTab === "props");
    tabMushrooms.classList.toggle("is-active", _activeTab === "mushrooms");

    if (_activeTab === "props") {
      var propEngine = global.MushroomPropsEngine;
      var propDefs = (propEngine && Array.isArray(propEngine.PROPS)) ? propEngine.PROPS : [];
      var counts = (_host && typeof _host.getCultivationProps === "function")
        ? (_host.getCultivationProps() || {})
        : {};
      if (propDefs.length === 0) {
        panel.innerHTML = [
          '<div class="mg-bsk-empty">',
          '  <div class="mg-bsk-empty-title">暂无培育道具</div>',
          '  <div class="mg-bsk-empty-sub">前往「白龙」星空狩猎可获取化肥与营养液</div>',
          "</div>"
        ].join("");
        return;
      }

      var selProp = _selectedFile
        ? propDefs.find(function (p) { return p.id === _selectedFile; }) || null
        : null;
      if (_selectedFile && !selProp) _selectedFile = null;

      var propGridHtml = propDefs.map(function (p) {
        var cnt = Math.max(0, Number(counts[p.id]) || 0);
        var isSel = _selectedFile === p.id;
        return [
          '<button type="button" class="mg-bsk-cell' + (isSel ? " is-selected" : "") + '" data-prop-id="' + escapeHtml(p.id) + '" style="' + (cnt === 0 ? "opacity:0.6;" : "") + '">',
          '  <div class="mg-bsk-tile">',
          '    <div class="mg-bsk-img-mask" style="padding:10%;box-sizing:border-box;">',
          '      <img src="' + p.img + '" loading="lazy" alt="' + escapeHtml(p.name) + '" style="transform:none;" />',
          "    </div>",
          '    <span class="mg-bsk-qty-tag">' + cnt + "</span>",
          "  </div>",
          '  <div class="mg-bsk-name">' + escapeHtml(p.name) + "</div>",
          "</button>"
        ].join("");
      }).join("");

      var propCardHtml = "";
      if (selProp) {
        var pCnt = Math.max(0, Number(counts[selProp.id]) || 0);
        var goLabel = selProp.category === "nutrient" ? "前往图鉴滴灌" : "前往白龙获取";
        var goAct = selProp.category === "nutrient" ? "go-dex" : "go-dragon";
        propCardHtml = [
          '<div class="mg-bsk-action-card">',
          '  <div class="mg-bsk-card-head">',
          '    <div class="mg-bsk-card-thumb" style="padding:1.6cqw;box-sizing:border-box;">',
          '      <img src="' + selProp.img + '" alt="' + escapeHtml(selProp.name) + '" style="transform:none;" />',
          "    </div>",
          '    <div class="mg-bsk-card-info">',
          '      <div class="mg-bsk-card-title-row">',
          '        <span class="mg-bsk-card-name">' + escapeHtml(selProp.name) + "</span>",
          '        <span class="mg-bsk-card-qty">×' + pCnt + "</span>",
          "      </div>",
          '      <div class="mg-bsk-card-meta">' + escapeHtml(selProp.desc) + "</div>",
          "    </div>",
          '    <button type="button" class="mg-bsk-card-dismiss" id="mg-bsk-prop-dismiss" title="收起">',
          '      <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
          "    </button>",
          "  </div>",
          '  <div class="mg-bsk-card-actions">',
          '    <button type="button" class="mg-bsk-act-btn primary" data-prop-act="' + goAct + '">' + goLabel + "</button>",
          selProp.category === "nutrient" ? '    <button type="button" class="mg-bsk-act-btn" data-prop-act="go-dragon">白龙获取</button>' : "",
          "  </div>",
          "</div>"
        ].join("");
      }

      panel.innerHTML = [
        '<div class="mg-bsk-scroll' + (selProp ? " has-action-card" : "") + '">',
        '  <div class="mg-bsk-grid">' + propGridHtml + "</div>",
        "</div>",
        propCardHtml
      ].join("");

      panel.querySelectorAll("[data-prop-id]").forEach(function (cell) {
        cell.addEventListener("click", function (e) {
          e.stopPropagation();
          var pid = cell.getAttribute("data-prop-id");
          playClick();
          _selectedFile = (_selectedFile === pid) ? null : pid;
          render();
        });
      });

      if (selProp) {
        var dBtn = panel.querySelector("#mg-bsk-prop-dismiss");
        if (dBtn) {
          dBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            playClick();
            _selectedFile = null;
            render();
          });
        }
        panel.querySelectorAll("[data-prop-act]").forEach(function (btn) {
          btn.addEventListener("click", function (e) {
            e.stopPropagation();
            var act = btn.getAttribute("data-prop-act");
            close();
            if (act === "go-dex" && _host && typeof _host.onGoDex === "function") _host.onGoDex();
            else if (act === "go-dragon" && _host && typeof _host.onGoDragon === "function") _host.onGoDragon();
          });
        });
      }
      return;
    }

    var groups = groupBasketItems();
    var orderSet = getOrderFileSet();

    if (groups.length === 0) {
      _selectedFile = null;
      panel.innerHTML = [
        '<div class="mg-bsk-empty">',
        '  <div class="mg-bsk-empty-title">收纳篮空空如也</div>',
        '  <div class="mg-bsk-empty-sub">轻点草地上任意未锁定的成熟菌子<br/>它就会自己跳进篮子里</div>',
        "</div>"
      ].join("");
      return;
    }

    var selectedGroup = _selectedFile
      ? groups.find(function (g) { return g.file === _selectedFile; }) || null
      : null;
    if (_selectedFile && !selectedGroup) {
      _selectedFile = null;
    }

    var gridHtml = groups.map(function (g) {
      var it = g.item;
      var isOrder = orderSet.has(g.file);
      var isSel = _selectedFile === g.file;
      return [
        '<button type="button" class="mg-bsk-cell' + (isSel ? " is-selected" : "") + '" data-file="' + escapeHtml(g.file) + '">',
        '  <div class="mg-bsk-tile">',
        isOrder ? '    <span class="mg-bsk-order-tag">订单</span>' : "",
        '    <div class="mg-bsk-img-mask">',
        '      <img class="stage-' + (it.stage || "s") + '" src="' + getAssetUrl(g.file) + '" loading="lazy" alt="' + escapeHtml(it.displayName) + '" />',
        "    </div>",
        '    <span class="mg-bsk-qty-tag">' + g.count + "</span>",
        "  </div>",
        '  <div class="mg-bsk-name">' + escapeHtml(it.displayName) + "</div>",
        "</button>"
      ].join("");
    }).join("");

    var cardHtml = "";
    if (selectedGroup) {
      var sItem = selectedGroup.item;
      var sInOrder = orderSet.has(selectedGroup.file);
      var inHost = Boolean(_host && typeof _host.isInHost === "function" && _host.isInHost());
      cardHtml = [
        '<div class="mg-bsk-action-card" id="mg-bsk-action-card">',
        '  <div class="mg-bsk-card-head">',
        '    <div class="mg-bsk-card-thumb">',
        '      <img class="stage-' + (sItem.stage || "s") + '" src="' + getAssetUrl(selectedGroup.file) + '" alt="' + escapeHtml(sItem.displayName) + '" />',
        "    </div>",
        '    <div class="mg-bsk-card-info">',
        '      <div class="mg-bsk-card-title-row">',
        '        <span class="mg-bsk-card-name">' + escapeHtml(sItem.displayName) + "</span>",
        '        <span class="mg-bsk-card-qty">×' + selectedGroup.count + "</span>",
        sInOrder ? '        <span class="mg-bsk-card-order-pill">订单急需</span>' : "",
        "      </div>",
        '      <div class="mg-bsk-card-meta">' + escapeHtml(getRarityLabel(sItem.rarity)) + " · " + escapeHtml(getStageLabel(sItem.stage)) + "</div>",
        "    </div>",
        '    <button type="button" class="mg-bsk-card-dismiss" id="mg-bsk-card-dismiss" title="收起操作卡">',
        '      <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
        "    </button>",
        "  </div>",
        '  <div class="mg-bsk-card-actions">',
        '    <button type="button" class="mg-bsk-act-btn primary" data-act="place">放回</button>',
        '    <button type="button" class="mg-bsk-act-btn compost" data-act="compost">堆肥</button>',
        '    <button type="button" class="mg-bsk-act-btn" data-act="poster">海报</button>',
        inHost ? '    <button type="button" class="mg-bsk-act-btn" data-act="backpack">行囊</button>' : "",
        inHost ? '    <button type="button" class="mg-bsk-act-btn" data-act="forward">转发</button>' : "",
        "  </div>",
        "</div>"
      ].join("");
    }

    panel.innerHTML = [
      '<div class="mg-bsk-scroll' + (selectedGroup ? " has-action-card" : "") + '">',
      '  <div class="mg-bsk-grid">' + gridHtml + "</div>",
      "</div>",
      cardHtml
    ].join("");

    panel.querySelectorAll(".mg-bsk-cell").forEach(function (cell) {
      cell.addEventListener("click", function (e) {
        e.stopPropagation();
        var file = cell.getAttribute("data-file");
        playClick();
        _selectedFile = (_selectedFile === file) ? null : file;
        render();
      });
    });

    if (selectedGroup) {
      var dismissBtn = panel.querySelector("#mg-bsk-card-dismiss");
      if (dismissBtn) {
        dismissBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          playClick();
          _selectedFile = null;
          render();
        });
      }
      var targetId = selectedGroup.ids[0];
      var targetItem = selectedGroup.item;
      panel.querySelectorAll(".mg-bsk-act-btn").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var act = btn.getAttribute("data-act");
          if (!_host) return;
          if (act === "place" && typeof _host.onPlaceBack === "function") {
            _host.onPlaceBack(targetId);
          } else if (act === "compost" && typeof _host.onCompost === "function") {
            _host.onCompost(targetId);
          } else if (act === "poster" && typeof _host.onPoster === "function") {
            _host.onPoster(targetId);
          } else if (act === "backpack" && typeof _host.onBackpack === "function") {
            _host.onBackpack(targetItem);
          } else if (act === "forward" && typeof _host.onForward === "function") {
            _host.onForward(targetItem);
          }
          if (_isOpen) render();
        });
      });
    }
  }

  function switchTab(tab) {
    if (tab !== "props" && tab !== "mushrooms") return;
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
    _activeTab = (defaultTab === "props" || defaultTab === "mushrooms") ? defaultTab : "mushrooms";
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

