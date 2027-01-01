/**
 * Milvus/xiuwu_back_icon_skin_engine.js
 * 独立轻量皮肤引擎：将「游戏 · 修武扬文」主页面及旗下全部训练小游戏顶栏的返回/退出按钮
 * 统一替换为 通用图标/返回按钮.png（纯 CSS 皮肤方案，零破坏 React DOM，零改动 app.min.js）
 */
(function (global) {
  "use strict";

  var STYLE_ID = "xiuwu-back-icon-skin-style";
  var CLASS_NAME = "xiuwu-img-back-btn";
  var ICON_URL = "./通用图标/返回按钮.png";

  var EXACT_TEXTS = {
    "返回": true,
    "退出": true,
    "‹返回": true,
    "<返回": true,
    "←返回": true,
    "‹退出": true,
    "<退出": true,
    "←退出": true,
    "←": true,
    "‹": true,
    "<": true,
    "↩": true,
    "返回修武": true,
    "返回修武扬文": true
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "." + CLASS_NAME + " {",
      "  width: 34px !important;",
      "  height: 34px !important;",
      "  min-width: 34px !important;",
      "  min-height: 34px !important;",
      "  max-width: 34px !important;",
      "  max-height: 34px !important;",
      "  padding: 0 !important;",
      "  margin-left: 0 !important;",
      "  border: none !important;",
      "  border-radius: 50% !important;",
      "  background: transparent url('" + ICON_URL + "') no-repeat center / contain !important;",
      "  box-shadow: none !important;",
      "  backdrop-filter: none !important;",
      "  -webkit-backdrop-filter: none !important;",
      "  color: transparent !important;",
      "  font-size: 0 !important;",
      "  line-height: 0 !important;",
      "  filter: drop-shadow(0 2px 5px rgba(20, 16, 12, 0.42)) !important;",
      "  flex-shrink: 0 !important;",
      "  transition: transform 0.14s ease !important;",
      "  overflow: hidden !important;",
      "}",
      "." + CLASS_NAME + ":active {",
      "  transform: scale(0.9) !important;",
      "}",
      "." + CLASS_NAME + " > * {",
      "  display: none !important;",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function findXiuwuContext() {
    var headings = document.querySelectorAll("h2");
    for (var i = 0; i < headings.length; i++) {
      if ((headings[i].textContent || "").trim() === "修武扬文") {
        var header = headings[i].parentElement;
        if (header && header.parentElement) {
          return { root: header.parentElement, outerHeader: header };
        }
      }
    }
    return null;
  }

  function isLeftArrowSvg(el) {
    var svg = el.querySelector("svg");
    if (!svg) return false;
    var markup = svg.innerHTML || "";
    return /15[\s,]+18|19[\s,]+12|12[\s,]+19|10[\s,]+19|14[\s,]+18|l-6[\s,]+-6|L5[\s,]+12|H5\b/i.test(markup);
  }

  function isTargetBackOrExitEl(el, outerHeader) {
    if (!el) return false;
    var tag = el.tagName;
    if (tag !== "BUTTON" && tag !== "DIV") return false;
    if (el.classList.contains(CLASS_NAME)) return false;

    // 保留「修武扬文」外侧主标题栏的原始返回按钮，不替换
    if (outerHeader && outerHeader.contains(el)) return false;

    if (tag === "DIV") {
      // 仅匹配可点击的叶子容器（如音律训练、2048、记忆训练的 ← 按钮 div）
      if (el.style.cursor !== "pointer") return false;
      if (el.querySelector("button, div")) return false;
    }

    var rect = el.getBoundingClientRect();
    // 仅处理小游戏顶栏左上区域的紧凑返回/退出按钮
    if (rect.width === 0 || rect.height === 0) return false;
    if (rect.top > 150 || rect.left > 220) return false;
    if (rect.width > 130 || rect.height > 64) return false;

    var txt = (el.textContent || "").replace(/\s+/g, "");
    if (EXACT_TEXTS[txt]) return true;

    var title = (el.getAttribute("title") || "") + " " + (el.getAttribute("aria-label") || "");
    if (/返回|退出/.test(title)) return true;

    if (!txt && rect.left <= 130 && isLeftArrowSvg(el)) return true;
    return false;
  }

  function scanAndSkin() {
    var ctx = findXiuwuContext();
    if (!ctx) return;
    injectStyles();
    var candidates = ctx.root.querySelectorAll("button, div[style*='cursor']");
    for (var i = 0; i < candidates.length; i++) {
      if (isTargetBackOrExitEl(candidates[i], ctx.outerHeader)) {
        candidates[i].classList.add(CLASS_NAME);
      }
    }
  }

  var scheduled = false;
  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    global.requestAnimationFrame(function () {
      scheduled = false;
      scanAndSkin();
    });
  }

  function boot() {
    if (!document.body) {
      global.addEventListener("DOMContentLoaded", boot, { once: true });
      return;
    }
    scanAndSkin();
    var observer = new MutationObserver(scheduleScan);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  boot();
})(typeof window !== "undefined" ? window : globalThis);

