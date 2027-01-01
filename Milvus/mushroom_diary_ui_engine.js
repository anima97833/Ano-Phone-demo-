/**
 * 躬耕南阳 · 菌林培育 — 「菌子日记」独立美化与交互引擎
 * 独立挂载 window.MushroomDiaryUIEngine，配合 MushroomDiaryAIEngine 完成 AI 日记生成、翻页与历史查阅
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomDiaryUIEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STAGE = { width: 1200, height: 2490, aspect: 1200 / 2490 };
  var BG_ASSET = "躬耕南阳-背景/";

  // 手绘红棕蜡笔波浪下划线 & 椭圆圈选 SVG（URL-encoded，零外链依赖）
  var WAVE_SVG_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 14' preserveAspectRatio='none'%3E%3Cpath d='M2 8 C18 13, 32 3, 50 8 C68 13, 84 4, 102 9 C110 11, 115 8, 118 7' fill='none' stroke='%23D27662' stroke-width='2.4' stroke-linecap='round' opacity='0.78'/%3E%3Cpath d='M8 11 C28 9, 48 12, 74 10 C94 8, 108 11, 116 10' fill='none' stroke='%23D27662' stroke-width='1.1' stroke-linecap='round' opacity='0.42'/%3E%3C/svg%3E";
  var CIRCLE_SVG_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 44' preserveAspectRatio='none'%3E%3Cellipse cx='50' cy='22' rx='46' ry='18' transform='rotate(-2 50 22)' fill='none' stroke='%23D27662' stroke-width='2.1' stroke-linecap='round' opacity='0.72'/%3E%3Cpath d='M16 10 C38 2, 74 3, 90 15' fill='none' stroke='%23D27662' stroke-width='1.2' stroke-linecap='round' opacity='0.45'/%3E%3C/svg%3E";

  var _ctx = null;
  var _rootEl = null;
  var _stageEl = null;
  var _isOpen = false;
  var _activeSpeciesId = null;
  var _pickedMushroom = null;
  var _currentBatch = null;
  var _currentPageIdx = 0;
  var _isGenerating = false;
  var _dropdownOpen = false;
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
    var vh = Math.max(480, global.innerHeight || 844);
    var w, h;
    if (vw <= 560) {
      w = vw;
      h = w / STAGE.aspect;
      var maxAllowedH = vh * 1.28;
      if (h > maxAllowedH) {
        h = maxAllowedH;
        w = h * STAGE.aspect;
      }
    } else {
      h = vh;
      w = h * STAGE.aspect;
      if (w > vw) {
        w = vw;
        h = w / STAGE.aspect;
      }
    }
    el.style.width = Math.floor(w) + "px";
    el.style.height = Math.floor(h) + "px";
  }

  function injectStyles() {
    if (document.getElementById("mg-diary-ui-style")) return;
    var style = document.createElement("style");
    style.id = "mg-diary-ui-style";
    style.textContent = [
      "#mg-dry-backdrop {",
      "  position: fixed; inset: 0; z-index: 262;",
      "  display: none; align-items: center; justify-content: center;",
      "  background: rgba(16, 14, 10, 0.78);",
      "  backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);",
      "  overflow: hidden; padding: 0; box-sizing: border-box;",
      "  font-family: 'MingKeWanSong', 'PingFang SC', 'Noto Serif SC', 'Songti SC', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-dry-backdrop.is-open { display: flex; }",
      ".mg-dry-stage {",
      "  position: relative; flex-shrink: 0;",
      "  background: url('" + BG_ASSET + "菌子日记.jpg') no-repeat center / 100% 100%;",
      "  overflow: hidden; container-type: inline-size;",
      "  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.56);",
      "  animation: mgDryPopIn 0.2s cubic-bezier(0.22, 1.15, 0.36, 1);",
      "}",
      "@keyframes mgDryPopIn {",
      "  from { opacity: 0; transform: scale(0.95); }",
      "  to { opacity: 1; transform: scale(1); }",
      "}",
      ".mg-dry-back-btn {",
      "  position: fixed; left: 12px; top: max(12px, env(safe-area-inset-top));",
      "  width: 34px; height: 34px;",
      "  border: none; background: transparent; padding: 0; cursor: pointer; z-index: 280;",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "  filter: drop-shadow(0 2px 5px rgba(24, 28, 20, 0.42));",
      "  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-dry-back-btn:active { transform: scale(0.9); }",
      ".mg-dry-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }",
      "/* 右上角菌体种类筛选 */",
      ".mg-dry-filter-btn {",
      "  position: absolute; left: 66.5%; top: 17.3%; right: 2.0%; height: 2.85%;",
      "  border: none; background: transparent; padding: 0 3.2cqw 0 7.8cqw;",
      "  cursor: pointer; z-index: 14; display: flex; align-items: center; justify-content: center;",
      "  color: #5C4630; font-family: inherit; font-size: 3.85cqw; font-weight: 800;",
      "  letter-spacing: 0.35cqw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
      "  -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-dry-dropdown {",
      "  position: absolute; right: 2.2%; top: 20.6%; width: 42%; max-height: 44%;",
      "  overflow-y: auto; z-index: 20; display: none; flex-direction: column; gap: 1cqw;",
      "  padding: 2cqw; box-sizing: border-box; border-radius: 10px;",
      "  background: rgba(251, 246, 234, 0.98);",
      "  border: 1.5px solid rgba(168, 138, 98, 0.65);",
      "  box-shadow: 0 12px 26px rgba(42, 30, 16, 0.32); scrollbar-width: none;",
      "}",
      ".mg-dry-dropdown::-webkit-scrollbar { display: none; }",
      ".mg-dry-dropdown.is-open { display: flex; }",
      ".mg-dry-dd-item {",
      "  width: 100%; border: none; border-radius: 7px; padding: 1.8cqw 2.4cqw;",
      "  background: transparent; color: #5C4630; font-family: inherit;",
      "  font-size: 3.45cqw; font-weight: 700; text-align: left; cursor: pointer;",
      "  display: flex; align-items: center; justify-content: space-between;",
      "}",
      ".mg-dry-dd-item:hover, .mg-dry-dd-item.is-active {",
      "  background: rgba(164, 134, 92, 0.2); color: #3E2B19; font-weight: 800;",
      "}",
      ".mg-dry-dd-cnt { font-size: 2.75cqw; color: #8F775C; font-variant-numeric: tabular-nums; }",
      "/* 左侧 From 菌体名称 */",
      ".mg-dry-from-line {",
      "  position: absolute; left: 13.8%; top: 33.1%; width: 49%;",
      "  font-size: 3.9cqw; font-weight: 700; color: #5F4C39; line-height: 1.2;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; z-index: 6;",
      "}",
      "/* 右侧 菌体立绘（图标栏.png 底板） */",
      ".mg-dry-portrait-box {",
      "  position: absolute; left: 65.0%; top: 24.4%; width: 27.0%; height: 11.3%;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  padding: 2.4cqw; box-sizing: border-box; overflow: hidden; border-radius: 12px; z-index: 6;",
      "}",
      ".mg-dry-portrait-box img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-dry-portrait-box img.stage-s { transform: scale(2.05); }",
      ".mg-dry-portrait-box img.stage-m { transform: scale(1.52); }",
      ".mg-dry-portrait-box img.stage-l { transform: scale(1.20); }",
      ".mg-dry-portrait-box img.is-locked { filter: brightness(0) opacity(0.22); }",
      "/* 中央信纸日记正文（支持任意字数顺滑滚动 + 手绘红棕蜡笔圈点） */",
      ".mg-dry-body {",
      "  position: absolute; left: 13.4%; right: 10.2%; top: 38.4%; bottom: 29.8%;",
      "  padding: 0.4cqw 0.6cqw 3cqw; box-sizing: border-box;",
      "  font-size: 3.6cqw; font-weight: 600; color: #5C4938; line-height: 2.08;",
      "  overflow-y: auto; overflow-x: hidden; scrollbar-width: none; z-index: 6;",
      "  word-break: break-word; -webkit-overflow-scrolling: touch;",
      "  user-select: text; -webkit-user-select: text;",
      "}",
      ".mg-dry-body::-webkit-scrollbar { display: none; }",
      ".mg-dry-body.is-placeholder { color: #96836E; }",
      ".mg-dry-u {",
      "  display: inline; padding-bottom: 1.0cqw;",
      "  background-image: url(\"" + WAVE_SVG_URI + "\");",
      "  background-repeat: no-repeat; background-position: 0 100%; background-size: 100% 1.6cqw;",
      "}",
      ".mg-dry-o {",
      "  display: inline-block; padding: 0 2.0cqw; margin: 0 0.3cqw; line-height: 1.45;",
      "  background-image: url(\"" + CIRCLE_SVG_URI + "\");",
      "  background-repeat: no-repeat; background-position: center; background-size: 100% 100%;",
      "}",
      ".mg-dry-doodle {",
      "  display: inline-block; height: 4.8cqw; width: auto; vertical-align: -0.9cqw; margin-left: 0.8cqw;",
      "}",
      ".mg-dry-mention {",
      "  display: inline-flex; align-items: center; gap: 0.5cqw; vertical-align: baseline;",
      "  padding: 0 0.6cqw; border-radius: 6px; background: rgba(210, 118, 98, 0.08);",
      "  color: #5C412B; font-weight: 700;",
      "}",
      ".mg-dry-mention-ico {",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "  width: 5.2cqw; height: 5.2cqw; overflow: hidden; border-radius: 4px; flex-shrink: 0;",
      "}",
      ".mg-dry-mention-ico img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-dry-mention-ico img.stage-s { transform: scale(2.0); }",
      ".mg-dry-mention-ico img.stage-m { transform: scale(1.48); }",
      ".mg-dry-mention-ico img.stage-l { transform: scale(1.18); }",
      "/* 页码与翻页按钮 */",
      ".mg-dry-page-ind {",
      "  position: absolute; left: 66%; top: 70.7%; width: 15.5%; height: 2.3%;",
      "  display: flex; align-items: center; justify-content: flex-end; padding-right: 1.2cqw;",
      "  font-size: 2.9cqw; font-weight: 800; color: #8A745C; font-variant-numeric: tabular-nums;",
      "  pointer-events: none; z-index: 8;",
      "}",
      ".mg-dry-page-btn {",
      "  position: absolute; left: 82.6%; top: 70.6%; width: 12.0%; height: 2.4%;",
      "  border: none; background: transparent; cursor: pointer; z-index: 10;",
      "}",
      ".mg-dry-page-btn:active { transform: scale(0.92); }",
      "/* 左下角生成按钮 + 加载光环 */",
      ".mg-dry-gen-btn {",
      "  position: absolute; left: 1.6%; top: 79.1%; width: 8.8%; height: 4.2%;",
      "  border: none; background: transparent; cursor: pointer; border-radius: 50%; z-index: 10;",
      "}",
      ".mg-dry-gen-btn:active { transform: scale(0.9); }",
      ".mg-dry-gen-btn.is-loading::after {",
      "  content: ''; position: absolute; inset: -3px; border-radius: 50%;",
      "  border: 2.5px solid rgba(255, 246, 224, 0.35); border-top-color: #D27662;",
      "  animation: mgDrySpin 0.8s linear infinite;",
      "}",
      "@keyframes mgDrySpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }",
      ".mg-dry-history-btn {",
      "  position: absolute; left: 58.0%; top: 81.0%; width: 37.6%; height: 3.0%;",
      "  border: none; background: transparent; cursor: pointer; z-index: 10;",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "  color: #6B543E; font-family: inherit; font-size: 3.7cqw; font-weight: 800;",
      "  letter-spacing: 0.35cqw; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-dry-history-btn:active { transform: scale(0.96); }",
      "/* 历史日记查阅弹窗 */",
      "#mg-dry-hist-mask {",
      "  position: fixed; inset: 0; z-index: 285; display: none;",
      "  align-items: center; justify-content: center; padding: 14px;",
      "  background: rgba(16, 12, 8, 0.68); backdrop-filter: blur(4px);",
      "  font-family: 'MingKeWanSong', 'PingFang SC', 'Noto Serif SC', serif;",
      "}",
      "#mg-dry-hist-mask.is-open { display: flex; }",
      ".mg-dry-hist-sheet {",
      "  width: 100%; max-width: 360px; max-height: 78vh; border-radius: 16px;",
      "  background: linear-gradient(180deg, #FBF6EA 0%, #F1E6D0 100%);",
      "  border: 1.5px solid rgba(176, 146, 104, 0.68);",
      "  box-shadow: 0 20px 44px rgba(14, 10, 6, 0.52); color: #4A3828;",
      "  display: flex; flex-direction: column; overflow: hidden;",
      "}",
      ".mg-dry-hist-head {",
      "  display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px;",
      "  border-bottom: 1px dashed rgba(154, 126, 92, 0.34);",
      "}",
      ".mg-dry-hist-title { font-size: 16px; font-weight: 800; color: #4A3828; }",
      ".mg-dry-hist-close {",
      "  width: 28px; height: 28px; border-radius: 50%; border: none;",
      "  background: rgba(138, 110, 80, 0.14); color: #6E543B; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "}",
      ".mg-dry-hist-close svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }",
      ".mg-dry-hist-list {",
      "  flex: 1; overflow-y: auto; padding: 12px 14px 16px; display: flex; flex-direction: column; gap: 10px;",
      "}",
      ".mg-dry-hist-card {",
      "  padding: 11px 12px; border-radius: 12px; background: rgba(255, 253, 246, 0.88);",
      "  border: 1px solid rgba(186, 156, 116, 0.48); display: flex; flex-direction: column; gap: 7px;",
      "}",
      ".mg-dry-hist-meta {",
      "  display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #8A735B;",
      "}",
      ".mg-dry-hist-sp { font-size: 14px; font-weight: 800; color: #4A3828; }",
      ".mg-dry-hist-thumbs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
      ".mg-dry-hist-chip {",
      "  display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px 2px 4px;",
      "  border-radius: 999px; background: #F3E9D6; font-size: 11px; font-weight: 700; color: #5C4734;",
      "}",
      ".mg-dry-hist-chip-ico { width: 18px; height: 18px; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; }",
      ".mg-dry-hist-chip-ico img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-dry-hist-chip-ico img.stage-s { transform: scale(1.9); }",
      ".mg-dry-hist-chip-ico img.stage-m { transform: scale(1.45); }",
      ".mg-dry-hist-actions { display: flex; gap: 8px; margin-top: 2px; }",
      ".mg-dry-hbtn {",
      "  flex: 1; height: 30px; border-radius: 999px; border: 1px solid rgba(164, 134, 98, 0.48);",
      "  background: #F4EAD6; color: #5C4630; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer;",
      "}",
      ".mg-dry-hbtn.primary { background: linear-gradient(180deg, #8DA064 0%, #6F8448 100%); border-color: #62773D; color: #FFFDF6; }",
      ".mg-dry-hbtn.danger { flex: 0 0 68px; background: #F8E5DF; border-color: rgba(196, 118, 98, 0.5); color: #9C4638; }",
      ".mg-dry-hist-empty { padding: 36px 16px; text-align: center; font-size: 13px; color: #96816A; line-height: 1.7; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-dry-backdrop";
    _rootEl.innerHTML = [
      '<div class="mg-dry-stage" id="mg-dry-stage">',
      '  <button type="button" class="mg-dry-back-btn" id="mg-dry-back" title="返回菌林" aria-label="返回菌林">',
      '    <img src="通用图标/返回按钮.png" alt="返回" />',
      "  </button>",
      '  <button type="button" class="mg-dry-filter-btn" id="mg-dry-filter-btn" title="筛选菌体种类">菌体筛选</button>',
      '  <div class="mg-dry-dropdown" id="mg-dry-dropdown"></div>',
      '  <div class="mg-dry-from-line" id="mg-dry-from-line">From 尚未种出该类菌子</div>',
      '  <div class="mg-dry-portrait-box" id="mg-dry-portrait-box"></div>',
      '  <div class="mg-dry-body is-placeholder" id="mg-dry-body">点击左下角按钮，让小菌子写下今天的日记……</div>',
      '  <div class="mg-dry-page-ind" id="mg-dry-page-ind"></div>',
      '  <button type="button" class="mg-dry-page-btn" id="mg-dry-page-btn" title="翻阅下一篇日记" aria-label="翻页"></button>',
      '  <button type="button" class="mg-dry-gen-btn" id="mg-dry-gen-btn" title="调用 AI 生成今日日记" aria-label="生成今日日记"></button>',
      '  <button type="button" class="mg-dry-history-btn" id="mg-dry-history-btn">历史日记查阅</button>',
      "</div>"
    ].join("");
    document.body.appendChild(_rootEl);
    _stageEl = _rootEl.querySelector("#mg-dry-stage");

    // 历史日记查阅弹窗
    var histMask = document.createElement("div");
    histMask.id = "mg-dry-hist-mask";
    histMask.innerHTML = [
      '<div class="mg-dry-hist-sheet">',
      '  <div class="mg-dry-hist-head">',
      '    <div class="mg-dry-hist-title">历史菌子日记</div>',
      '    <button type="button" class="mg-dry-hist-close" id="mg-dry-hist-close" aria-label="关闭">',
      '      <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
      "    </button>",
      "  </div>",
      '  <div class="mg-dry-hist-list" id="mg-dry-hist-list"></div>',
      "</div>"
    ].join("");
    document.body.appendChild(histMask);

    histMask.addEventListener("click", function (e) {
      if (e.target === histMask) closeHistoryModal();
    });
    histMask.querySelector("#mg-dry-hist-close").addEventListener("click", function (e) {
      e.stopPropagation();
      closeHistoryModal();
    });

    _rootEl.addEventListener("click", function (e) {
      if (e.target === _rootEl) close();
      else if (_dropdownOpen && !e.target.closest("#mg-dry-dropdown") && !e.target.closest("#mg-dry-filter-btn")) {
        _dropdownOpen = false;
        _stageEl.querySelector("#mg-dry-dropdown").classList.remove("is-open");
      }
    });

    _stageEl.querySelector("#mg-dry-back").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });

    _stageEl.querySelector("#mg-dry-filter-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      playClick();
      _dropdownOpen = !_dropdownOpen;
      _stageEl.querySelector("#mg-dry-dropdown").classList.toggle("is-open", _dropdownOpen);
    });

    _stageEl.querySelector("#mg-dry-gen-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      handleGenerate();
    });

    _stageEl.querySelector("#mg-dry-page-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      flipPage(1);
    });

    _stageEl.querySelector("#mg-dry-history-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      playClick();
      openHistoryModal();
    });

    // 正文区左右滑动翻页
    var bodyEl = _stageEl.querySelector("#mg-dry-body");
    var touchStartX = 0;
    var touchStartY = 0;
    bodyEl.addEventListener("touchstart", function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    bodyEl.addEventListener("touchend", function (e) {
      if (!e.changedTouches || e.changedTouches.length !== 1) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        flipPage(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    if (!_resizeBound) {
      _resizeBound = true;
      global.addEventListener("resize", function () {
        if (_isOpen && _stageEl) applyStageGeometry(_stageEl);
      });
    }
  }

  function playClick() {
    if (_ctx && typeof _ctx.playClick === "function") _ctx.playClick();
  }

  function toast(msg) {
    if (_ctx && typeof _ctx.showToast === "function") _ctx.showToast(msg);
  }

  function getAssetUrl(file) {
    if (_ctx && typeof _ctx.getAssetUrl === "function") return _ctx.getAssetUrl(file);
    return encodeURI("躬耕南阳-菌子/" + file);
  }

  function getGrownMushroomsForSpecies(sp) {
    if (!sp || !Array.isArray(sp.variants)) return [];
    var unlocked = new Set((_ctx && Array.isArray(_ctx.unlockedFiles)) ? _ctx.unlockedFiles : []);
    var result = [];
    var stages = ["s", "m", "l"];
    sp.variants.forEach(function (v) {
      if (!v || !v.files) return;
      stages.forEach(function (st) {
        var file = v.files[st];
        if (file && unlocked.has(file)) {
          result.push({
            speciesId: sp.id,
            speciesName: sp.name,
            variantId: v.id,
            rarity: v.rarity || "common",
            stage: st,
            file: file,
            displayName: file.replace(/\.png$/, "")
          });
        }
      });
    });
    return result;
  }

  function pickRandomGrownForSpecies(sp) {
    var grown = getGrownMushroomsForSpecies(sp);
    if (grown.length === 0) return null;
    return grown[Math.floor(Math.random() * grown.length)];
  }

  function flipPage(delta) {
    if (!_currentBatch || !Array.isArray(_currentBatch.entries) || _currentBatch.entries.length <= 1) {
      playClick();
      toast("本批仅 1 篇日记，点击左下角可重新生成 2~4 篇");
      return;
    }
    var len = _currentBatch.entries.length;
    _currentPageIdx = (_currentPageIdx + delta + len) % len;
    playClick();
    render();
  }

  async function handleGenerate() {
    if (_isGenerating) return;
    var AI = global.MushroomDiaryAIEngine;
    if (!AI || typeof AI.generateBatch !== "function") {
      toast("日记 AI 模块加载中，请稍候");
      return;
    }
    playClick();
    _isGenerating = true;
    var genBtn = _stageEl.querySelector("#mg-dry-gen-btn");
    var bodyEl = _stageEl.querySelector("#mg-dry-body");
    if (genBtn) genBtn.classList.add("is-loading");
    if (bodyEl) {
      bodyEl.classList.add("is-placeholder");
      bodyEl.textContent = "小菌子们正在握着红蜡笔写今天的日记……";
    }

    try {
      var batch = await AI.generateBatch({
        speciesList: (_ctx && _ctx.species) || [],
        speciesId: _activeSpeciesId,
        unlockedFiles: (_ctx && _ctx.unlockedFiles) || []
      });
      _currentBatch = batch;
      _currentPageIdx = 0;
      toast("已生成 " + batch.entries.length + " 篇「" + batch.speciesName + "」今日日记（已存入历史）");
      render();
    } catch (err) {
      var code = err && err.message ? err.message : "";
      if (code === "NO_GROWN_IN_SPECIES") {
        toast("该类菌子尚未种出，先去菌林培育后再来写日记吧");
      } else if (code === "NO_LLM_CONFIG") {
        toast("未检测到 AI 接口配置，请先在小手机设置中填写 API");
      } else if (err && err.name === "AbortError") {
        toast("生成超时，请检查网络后重试");
      } else {
        toast("日记生成失败：" + (code || "请检查 API 配置或网络"));
      }
      render();
    } finally {
      _isGenerating = false;
      if (genBtn) genBtn.classList.remove("is-loading");
    }
  }

  async function openHistoryModal() {
    var mask = document.getElementById("mg-dry-hist-mask");
    var listEl = document.getElementById("mg-dry-hist-list");
    if (!mask || !listEl) return;
    mask.classList.add("is-open");
    listEl.innerHTML = '<div class="mg-dry-hist-empty">正在翻阅日记本……</div>';

    var AI = global.MushroomDiaryAIEngine;
    var batches = (AI && typeof AI.listBatches === "function") ? await AI.listBatches() : [];
    if (batches.length === 0) {
      listEl.innerHTML = '<div class="mg-dry-hist-empty">还没有保存的历史日记。<br/>选好菌体种类，点击左下角生成按钮试试吧！</div>';
      return;
    }

    listEl.innerHTML = batches.map(function (b) {
      var chips = (b.entries || []).map(function (e) {
        return [
          '<span class="mg-dry-hist-chip">',
          '  <span class="mg-dry-hist-chip-ico"><img class="stage-' + (e.stage || "s") + '" src="' + getAssetUrl(e.file) + '" alt="" /></span>',
          "  <span>" + escapeHtml(e.displayName) + "</span>",
          "</span>"
        ].join("");
      }).join("");
      return [
        '<div class="mg-dry-hist-card" data-batch-id="' + escapeHtml(b.id) + '">',
        '  <div class="mg-dry-hist-meta">',
        '    <span class="mg-dry-hist-sp">' + escapeHtml(b.speciesName || "菌子日记") + "（" + (b.entries ? b.entries.length : 0) + " 篇）</span>",
        "    <span>" + escapeHtml(b.dateLabel || "") + "</span>",
        "  </div>",
        '  <div class="mg-dry-hist-thumbs">' + chips + "</div>",
        '  <div class="mg-dry-hist-actions">',
        '    <button type="button" class="mg-dry-hbtn primary" data-act="load">载入阅读</button>',
        '    <button type="button" class="mg-dry-hbtn danger" data-act="del">删除</button>',
        "  </div>",
        "</div>"
      ].join("");
    }).join("");

    listEl.querySelectorAll(".mg-dry-hist-card").forEach(function (card) {
      var bid = card.getAttribute("data-batch-id");
      card.querySelector('[data-act="load"]').addEventListener("click", function (e) {
        e.stopPropagation();
        playClick();
        var found = batches.find(function (x) { return x.id === bid; });
        if (found) {
          _activeSpeciesId = found.speciesId || _activeSpeciesId;
          _currentBatch = found;
          _currentPageIdx = 0;
          closeHistoryModal();
          render();
          toast("已载入「" + (found.speciesName || "") + "」历史日记");
        }
      });
      card.querySelector('[data-act="del"]').addEventListener("click", async function (e) {
        e.stopPropagation();
        playClick();
        if (AI && typeof AI.deleteBatch === "function") {
          await AI.deleteBatch(bid);
        }
        if (_currentBatch && _currentBatch.id === bid) {
          _currentBatch = null;
          _currentPageIdx = 0;
          render();
        }
        toast("已删除该条历史日记");
        openHistoryModal();
      });
    });
  }

  function closeHistoryModal() {
    var mask = document.getElementById("mg-dry-hist-mask");
    if (mask) mask.classList.remove("is-open");
  }

  function render() {
    if (!_stageEl || !_ctx) return;
    var speciesList = Array.isArray(_ctx.species) ? _ctx.species : [];
    if (speciesList.length === 0) return;

    var sp = speciesList.find(function (x) { return x.id === _activeSpeciesId; }) || speciesList[0];
    _activeSpeciesId = sp.id;

    // 1. 筛选按钮文案 & 下拉列表
    var filterBtn = _stageEl.querySelector("#mg-dry-filter-btn");
    if (filterBtn) filterBtn.textContent = sp.name;

    var dd = _stageEl.querySelector("#mg-dry-dropdown");
    if (dd) {
      dd.innerHTML = speciesList.map(function (item) {
        var grownCnt = getGrownMushroomsForSpecies(item).length;
        var active = item.id === sp.id;
        return [
          '<button type="button" class="mg-dry-dd-item' + (active ? " is-active" : "") + '" data-sp-id="' + escapeHtml(item.id) + '">',
          "  <span>" + escapeHtml(item.name) + "</span>",
          '  <span class="mg-dry-dd-cnt">已种 ' + grownCnt + "</span>",
          "</button>"
        ].join("");
      }).join("");
      dd.querySelectorAll("[data-sp-id]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          playClick();
          var nextId = btn.getAttribute("data-sp-id");
          _dropdownOpen = false;
          dd.classList.remove("is-open");
          selectSpecies(nextId);
        });
      });
    }

    // 2. 当前展示的条目（优先展示已生成/已载入批次中的当前页）
    var activeEntry = (_currentBatch && Array.isArray(_currentBatch.entries) && _currentBatch.entries[_currentPageIdx])
      ? _currentBatch.entries[_currentPageIdx]
      : null;

    var fromEl = _stageEl.querySelector("#mg-dry-from-line");
    var portraitEl = _stageEl.querySelector("#mg-dry-portrait-box");
    var bodyEl = _stageEl.querySelector("#mg-dry-body");
    var pageInd = _stageEl.querySelector("#mg-dry-page-ind");

    if (activeEntry) {
      if (fromEl) fromEl.textContent = "From " + activeEntry.displayName;
      if (portraitEl) {
        portraitEl.innerHTML = '<img class="stage-' + (activeEntry.stage || "s") + '" src="' + getAssetUrl(activeEntry.file) + '" alt="' + escapeHtml(activeEntry.displayName) + '" />';
      }
      if (bodyEl) {
        bodyEl.classList.remove("is-placeholder");
        var AI = global.MushroomDiaryAIEngine;
        bodyEl.innerHTML = (AI && typeof AI.renderRichDiaryHtml === "function")
          ? AI.renderRichDiaryHtml(activeEntry.body, speciesList, getAssetUrl, activeEntry.displayName)
          : escapeHtml(activeEntry.body).replace(/\n/g, "<br/>");
        bodyEl.scrollTop = 0;
      }
      if (pageInd) {
        pageInd.textContent = (_currentPageIdx + 1) + " / " + _currentBatch.entries.length;
      }
    } else {
      if (pageInd) pageInd.textContent = "";
      if (_pickedMushroom) {
        if (fromEl) fromEl.textContent = "From " + _pickedMushroom.displayName;
        if (portraitEl) {
          portraitEl.innerHTML = '<img class="stage-' + (_pickedMushroom.stage || "s") + '" src="' + getAssetUrl(_pickedMushroom.file) + '" alt="' + escapeHtml(_pickedMushroom.displayName) + '" />';
        }
      } else {
        if (fromEl) fromEl.textContent = "From 尚未种出" + sp.name;
        var fallbackFile = (sp.variants && sp.variants[0] && sp.variants[0].files && sp.variants[0].files.m) || "";
        if (portraitEl) {
          portraitEl.innerHTML = fallbackFile
            ? '<img class="stage-m is-locked" src="' + getAssetUrl(fallbackFile) + '" alt="" />'
            : "";
        }
      }
      if (bodyEl && !_isGenerating) {
        bodyEl.classList.add("is-placeholder");
        bodyEl.textContent = "点击左下角按钮，让小菌子写下今天的日记……";
      }
    }
  }

  function selectSpecies(spId) {
    if (!_ctx || !Array.isArray(_ctx.species)) return;
    var sp = _ctx.species.find(function (x) { return x.id === spId; }) || _ctx.species[0];
    if (!sp) return;
    _activeSpeciesId = sp.id;
    _currentBatch = null;
    _currentPageIdx = 0;
    _pickedMushroom = pickRandomGrownForSpecies(sp);
    render();
  }

  function open(context) {
    _ctx = context || _ctx || {};
    ensureDom();
    var speciesList = Array.isArray(_ctx.species) ? _ctx.species : [];
    var initialSp = speciesList.find(function (s) { return getGrownMushroomsForSpecies(s).length > 0; }) || speciesList[0];
    if (initialSp) {
      _activeSpeciesId = initialSp.id;
      _pickedMushroom = pickRandomGrownForSpecies(initialSp);
    } else {
      _activeSpeciesId = null;
      _pickedMushroom = null;
    }
    _currentBatch = null;
    _currentPageIdx = 0;
    _dropdownOpen = false;
    var dd = _stageEl.querySelector("#mg-dry-dropdown");
    if (dd) dd.classList.remove("is-open");

    _isOpen = true;
    applyStageGeometry(_stageEl);
    render();
    _rootEl.classList.add("is-open");
    playClick();
  }

  function close() {
    if (!_rootEl || !_isOpen) return;
    _isOpen = false;
    _dropdownOpen = false;
    closeHistoryModal();
    _rootEl.classList.remove("is-open");
    playClick();
  }

  return {
    open: open,
    close: close,
    selectSpecies: selectSpecies,
    isOpen: function () { return _isOpen; }
  };
});
