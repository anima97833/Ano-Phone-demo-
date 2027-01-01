/**
 * 躬耕南阳 · 菌林培育 — 「收集度奖励 / 成就」独立美化引擎
 * 复用 通用栏ui.png + 成就栏.png + 图标栏.png + 按钮UI.png
 * 独立挂载 window.MushroomAchievementUIEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomAchievementUIEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STAGE = { width: 1200, height: 1797, aspect: 1200 / 1797 };
  var SHOP_ASSET = "躬耕南阳-背景/商店系统/";
  var BG_ASSET = "躬耕南阳-背景/";
  var BTN_UI = "绒绒/图片文件/局内游戏/按钮UI.png";

  var _host = null;
  var _rootEl = null;
  var _stageEl = null;
  var _isOpen = false;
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
    if (document.getElementById("mg-ach-ui-style")) return;
    var style = document.createElement("style");
    style.id = "mg-ach-ui-style";
    style.textContent = [
      "#mg-ach-backdrop {",
      "  position: fixed; inset: 0; z-index: 264;",
      "  display: none; align-items: center; justify-content: center;",
      "  background: rgba(18, 14, 10, 0.64);",
      "  backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);",
      "  padding: 6px; box-sizing: border-box;",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-ach-backdrop.is-open { display: flex; }",
      ".mg-ach-stage {",
      "  position: relative; flex-shrink: 0;",
      "  background: url('" + SHOP_ASSET + "通用栏ui.png') no-repeat center / 100% 100%;",
      "  container-type: inline-size;",
      "  filter: drop-shadow(0 18px 36px rgba(10, 8, 5, 0.48));",
      "  animation: mgAchPopIn 0.22s cubic-bezier(0.22, 1.18, 0.36, 1);",
      "}",
      "@keyframes mgAchPopIn {",
      "  from { opacity: 0; transform: scale(0.94) translateY(8px); }",
      "  to { opacity: 1; transform: scale(1) translateY(0); }",
      "}",
      ".mg-ach-title-label {",
      "  position: absolute; left: 5.2%; top: 10.0%; z-index: 8; pointer-events: none;",
      "  font-size: 5.0cqw; font-weight: 800; color: #FAF6E8; letter-spacing: 0.35cqw;",
      "  text-shadow: 0 1.5px 3px rgba(48, 38, 22, 0.8), 0 0 1px rgba(48, 38, 22, 0.9);",
      "}",
      ".mg-ach-close-hotspot {",
      "  position: absolute; left: 88.2%; top: 8.0%; width: 9.8%; height: 6.4%;",
      "  border: none; background: transparent; cursor: pointer; padding: 0; z-index: 12;",
      "  border-radius: 50%; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-ach-close-hotspot:active { transform: scale(0.88); }",
      ".mg-ach-summary-bar {",
      "  position: absolute; left: 10.6%; right: 10.6%; top: 15.8%; height: 5.4%;",
      "  display: flex; align-items: center; justify-content: space-between; z-index: 8;",
      "}",
      ".mg-ach-summary-text {",
      "  font-size: 3.35cqw; font-weight: 800; color: #6E563E;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mg-ach-claim-all-btn {",
      "  height: 7.4cqw; padding: 0 3.2cqw; border: none; cursor: pointer;",
      "  background: url('" + BTN_UI + "') no-repeat center / 100% 100%;",
      "  color: #5C3F23; font-family: inherit; font-size: 3.05cqw; font-weight: 800;",
      "  display: none; align-items: center; justify-content: center;",
      "  transition: transform 0.12s ease; -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-ach-claim-all-btn.is-visible { display: inline-flex; }",
      ".mg-ach-claim-all-btn:active { transform: scale(0.94); }",
      ".mg-ach-panel {",
      "  position: absolute; left: 9.4%; right: 9.4%; top: 22.8%; bottom: 15.2%;",
      "  overflow-y: auto; overflow-x: hidden; padding: 1.4cqw 0.6cqw 3cqw; box-sizing: border-box;",
      "  display: flex; flex-direction: column; gap: 2.2cqw; z-index: 6;",
      "  scrollbar-width: none; -webkit-overflow-scrolling: touch;",
      "}",
      ".mg-ach-panel::-webkit-scrollbar { display: none; }",
      ".mg-ach-row {",
      "  position: relative; width: 100%; aspect-ratio: 1071 / 339; flex-shrink: 0;",
      "  background: url('" + BG_ASSET + "成就栏.png') no-repeat center / 100% 100%;",
      "  box-sizing: border-box;",
      "}",
      ".mg-ach-row.is-claimed { filter: saturate(0.65) opacity(0.82); }",
      ".mg-ach-row-head {",
      "  position: absolute; left: 10.6%; right: 6.4%; top: 12.4%; height: 20.0%;",
      "  display: flex; align-items: center; justify-content: space-between; gap: 2cqw;",
      "}",
      ".mg-ach-row-title {",
      "  font-size: 3.25cqw; font-weight: 800; color: #5B4836;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
      "}",
      ".mg-ach-row-prog {",
      "  font-size: 2.85cqw; font-weight: 800; color: #6E8248; flex-shrink: 0;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mg-ach-row-prog.is-pending { color: #8D765E; }",
      ".mg-ach-rewards {",
      "  position: absolute; left: 7.4%; top: 34.5%; bottom: 13.0%;",
      "  display: flex; align-items: center; gap: 2.6cqw;",
      "}",
      ".mg-ach-reward-slot {",
      "  position: relative; height: 100%; aspect-ratio: 1200 / 1046;",
      "  background: url('" + BG_ASSET + "图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center;",
      "  padding: 1.4cqw; box-sizing: border-box;",
      "}",
      ".mg-ach-reward-slot img {",
      "  width: 82%; height: 82%; object-fit: contain; display: block; pointer-events: none;",
      "}",
      ".mg-ach-reward-slot img.is-prop {",
      "  width: 96%; height: 96%; transform: scale(1.18);",
      "}",
      ".mg-ach-reward-qty {",
      "  position: absolute; right: 2%; bottom: 2%; padding: 0.2cqw 1.0cqw;",
      "  border-radius: 4px; background: rgba(255, 252, 244, 0.92); color: #5C4734;",
      "  font-size: 2.35cqw; font-weight: 800; line-height: 1.15;",
      "  font-variant-numeric: tabular-nums; box-shadow: 0 1px 2px rgba(60, 44, 28, 0.16);",
      "}",
      ".mg-ach-claim-btn {",
      "  position: absolute; left: 68.8%; top: 44.5%; width: 24.4%; height: 24.8%;",
      "  border: none; padding: 0; cursor: pointer;",
      "  background: url('" + BTN_UI + "') no-repeat center / 100% 100%;",
      "  color: #5C3F23; font-family: inherit; font-size: 3.3cqw; font-weight: 800;",
      "  letter-spacing: 0.35cqw; display: inline-flex; align-items: center; justify-content: center;",
      "  transition: transform 0.12s ease, filter 0.15s ease;",
      "  -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-ach-claim-btn:active { transform: scale(0.93); }",
      ".mg-ach-claim-btn.is-locked { filter: grayscale(0.75) opacity(0.68); color: #6F6152; cursor: default; }",
      ".mg-ach-claim-btn.is-done { filter: saturate(0.35) opacity(0.62); color: #6E5D4C; cursor: default; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_rootEl) return;
    injectStyles();
    _rootEl = document.createElement("div");
    _rootEl.id = "mg-ach-backdrop";
    _rootEl.innerHTML = [
      '<div class="mg-ach-stage" id="mg-ach-stage">',
      '  <div class="mg-ach-title-label">收集度奖励</div>',
      '  <button type="button" class="mg-ach-close-hotspot" id="mg-ach-close" title="关闭收集度奖励" aria-label="关闭"></button>',
      '  <div class="mg-ach-summary-bar">',
      '    <span class="mg-ach-summary-text" id="mg-ach-summary-text">已达成 0 / 30</span>',
      '    <button type="button" class="mg-ach-claim-all-btn" id="mg-ach-claim-all">一键领取</button>',
      '  </div>',
      '  <div class="mg-ach-panel" id="mg-ach-panel"></div>',
      '</div>'
    ].join("");
    document.body.appendChild(_rootEl);
    _stageEl = _rootEl.querySelector("#mg-ach-stage");

    _rootEl.addEventListener("click", function (e) {
      if (e.target === _rootEl) close();
    });
    _stageEl.querySelector("#mg-ach-close").addEventListener("click", function (e) {
      e.stopPropagation();
      close();
    });
    _stageEl.querySelector("#mg-ach-claim-all").addEventListener("click", function (e) {
      e.stopPropagation();
      claimAll();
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

  function getEvaluated() {
    var D = global.MushroomAchievementData;
    if (!D || !_host || typeof _host.getSnapshot !== "function") return [];
    return D.evaluateAll(_host.getSnapshot());
  }

  function claimSingle(achId) {
    var list = getEvaluated();
    var target = list.find(function (x) { return x.id === achId; });
    if (!target || !target.claimable) {
      playClick();
      return;
    }
    if (_host && typeof _host.onClaim === "function") {
      _host.onClaim([target]);
    }
    render();
  }

  function claimAll() {
    var list = getEvaluated().filter(function (x) { return x.claimable; });
    if (list.length === 0) return;
    if (_host && typeof _host.onClaim === "function") {
      _host.onClaim(list);
    }
    render();
  }

  function render() {
    if (!_stageEl) return;
    var list = getEvaluated();
    var unlockedCnt = list.filter(function (x) { return x.unlocked; }).length;
    var claimableCnt = list.filter(function (x) { return x.claimable; }).length;

    var sumEl = _stageEl.querySelector("#mg-ach-summary-text");
    if (sumEl) {
      sumEl.textContent = "已达成 " + unlockedCnt + " / " + list.length + (claimableCnt > 0 ? (" · 可领 " + claimableCnt) : "");
    }
    var claimAllBtn = _stageEl.querySelector("#mg-ach-claim-all");
    if (claimAllBtn) {
      claimAllBtn.classList.toggle("is-visible", claimableCnt > 0);
    }

    var panel = _stageEl.querySelector("#mg-ach-panel");
    panel.innerHTML = list.map(function (ach) {
      var rewardsHtml = ach.rewards.map(function (r) {
        return [
          '<div class="mg-ach-reward-slot" title="' + escapeHtml(r.name) + ' ×' + r.qty + '">',
          '  <img class="' + (r.type === "prop" ? "is-prop" : "") + '" src="' + r.img + '" loading="lazy" alt="' + escapeHtml(r.name) + '" />',
          '  <span class="mg-ach-reward-qty">×' + r.qty + "</span>",
          "</div>"
        ].join("");
      }).join("");

      var btnCls = ach.claimable ? "" : (ach.claimed ? " is-done" : " is-locked");
      var btnTxt = ach.claimable ? "领取" : (ach.claimed ? "已领取" : "未达成");
      var dispCur = Math.min(ach.current, ach.target);

      return [
        '<div class="mg-ach-row' + (ach.claimed ? " is-claimed" : "") + '">',
        '  <div class="mg-ach-row-head">',
        '    <span class="mg-ach-row-title">' + escapeHtml(ach.title) + "</span>",
        '    <span class="mg-ach-row-prog' + (ach.unlocked ? "" : " is-pending") + '">' + dispCur + "/" + ach.target + "</span>",
        "  </div>",
        '  <div class="mg-ach-rewards">' + rewardsHtml + "</div>",
        '  <button type="button" class="mg-ach-claim-btn' + btnCls + '" data-ach-id="' + escapeHtml(ach.id) + '"' + (ach.claimable ? "" : " disabled") + ">" + btnTxt + "</button>",
        "</div>"
      ].join("");
    }).join("");

    panel.querySelectorAll("[data-ach-id]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        claimSingle(btn.getAttribute("data-ach-id"));
      });
    });
  }

  function init(hostBridge) {
    _host = hostBridge || {};
    ensureDom();
  }

  function open(hostBridge) {
    if (hostBridge) _host = hostBridge;
    ensureDom();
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
    playClick();
  }

  return {
    init: init,
    open: open,
    close: close,
    render: render,
    isOpen: function () { return _isOpen; }
  };
});

