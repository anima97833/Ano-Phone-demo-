/**
 * 躬耕南阳 · 菌林培育 — 商店「回收」页独立子引擎（AA回收-参考.jpg 布局 + 稀有度定价 + 步进折现）
 * 独立挂载 window.MushroomShopRecycleEngine，由 MushroomShopUIEngine 轻量委托调用
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomShopRecycleEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var SHOP_ASSET = "躬耕南阳-背景/商店系统/";
  var COIN_ICON = "躬耕南阳-背景/局内金币图标.png";

  var STAGE_BASE_PRICE = {
    stunted: 3,
    s: 6,
    m: 12,
    l: 24
  };

  var RARITY_MULT = {
    common: 1.0,
    rare: 1.5,
    epic: 2.2,
    legendary: 3.2
  };

  var _selectedFile = null;
  var _selectedQty = 1;

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getTodayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // 确定性当日哈希，保证同一天内同款菌子价格稳定在 ±15% 区间内波动
  function calcDailyFactor(file) {
    var seedStr = getTodayKey() + "|" + String(file || "");
    var hash = 2166136261;
    for (var i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    var frac = ((hash >>> 0) % 1000) / 1000; // [0, 1)
    return 0.88 + frac * 0.27; // [0.88, 1.15)
  }

  function calcUnitPrice(item) {
    if (!item) return 3;
    if (item.stage === "stunted") return 3;
    var base = STAGE_BASE_PRICE[item.stage] || 6;
    var mult = RARITY_MULT[item.rarity] || 1.0;
    var daily = calcDailyFactor(item.file);
    return Math.max(2, Math.round(base * mult * daily));
  }

  function injectStyles() {
    if (document.getElementById("mg-shop-recycle-style")) return;
    var style = document.createElement("style");
    style.id = "mg-shop-recycle-style";
    style.textContent = [
      ".mg-rcy-wrap {",
      "  flex: 1; display: flex; flex-direction: column; min-height: 0; gap: 2.2cqw;",
      "}",
      ".mg-rcy-box {",
      "  flex: 1 1 62%; min-height: 0; overflow-y: auto; overflow-x: hidden;",
      "  background: rgba(255, 253, 246, 0.72);",
      "  border: 1.5px solid rgba(196, 178, 150, 0.45);",
      "  border-radius: 10px; padding: 2.2cqw; box-sizing: border-box;",
      "  scrollbar-width: none; -webkit-overflow-scrolling: touch;",
      "}",
      ".mg-rcy-box::-webkit-scrollbar { display: none; }",
      ".mg-rcy-grid {",
      "  display: grid; grid-template-columns: repeat(4, 1fr);",
      "  column-gap: 1.8cqw; row-gap: 2.2cqw; align-items: start;",
      "}",
      ".mg-rcy-cell {",
      "  position: relative; display: flex; flex-direction: column; align-items: center;",
      "  padding: 1.4cqw 1.0cqw 1.6cqw; border-radius: 8px;",
      "  background: #F4ECDD; border: 1.5px solid rgba(198, 180, 152, 0.35);",
      "  cursor: pointer; font-family: inherit; box-sizing: border-box;",
      "  transition: transform 0.12s ease, box-shadow 0.15s ease, border-color 0.15s ease;",
      "  -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-rcy-cell:active { transform: scale(0.94); }",
      ".mg-rcy-cell.is-selected {",
      "  border-color: #C89344; background: #FDF7E6;",
      "  box-shadow: 0 0 0 1.5px #C89344, 0 4px 10px rgba(176, 122, 42, 0.28);",
      "}",
      ".mg-rcy-img-wrap {",
      "  position: relative; width: 100%; aspect-ratio: 1 / 1;",
      "  display: flex; align-items: center; justify-content: center;",
      "  overflow: hidden; border-radius: 6px;",
      "}",
      ".mg-rcy-img-wrap img {",
      "  width: 100%; height: 100%; object-fit: contain; display: block;",
      "  transform-origin: center center; pointer-events: none;",
      "}",
      ".mg-rcy-img-wrap img.stage-s { transform: scale(2.05); }",
      ".mg-rcy-img-wrap img.stage-m { transform: scale(1.52); }",
      ".mg-rcy-img-wrap img.stage-l { transform: scale(1.20); }",
      ".mg-rcy-img-wrap img.stage-stunted { transform: scale(1.85); }",
      ".mg-rcy-tag {",
      "  position: absolute; left: 2%; top: 2%; z-index: 4;",
      "  padding: 0.35cqw 1.1cqw; border-radius: 4px;",
      "  font-size: 2.15cqw; font-weight: 800; line-height: 1.18; pointer-events: none;",
      "}",
      ".mg-rcy-tag.is-order { background: #879761; color: #FFFDF6; }",
      ".mg-rcy-tag.is-stunted { background: #A28568; color: #FFFDF6; }",
      ".mg-rcy-qty {",
      "  position: absolute; right: 2%; bottom: 2%; z-index: 4;",
      "  min-width: 24%; padding: 0.25cqw 1.0cqw; border-radius: 4px;",
      "  background: rgba(255, 252, 244, 0.92); color: #5C4734;",
      "  font-size: 2.45cqw; font-weight: 800; line-height: 1.15; text-align: center;",
      "  font-variant-numeric: tabular-nums; pointer-events: none;",
      "  box-shadow: 0 1px 2px rgba(72, 54, 34, 0.16);",
      "}",
      ".mg-rcy-price-row {",
      "  margin-top: 1.0cqw; display: inline-flex; align-items: center; justify-content: center; gap: 0.6cqw;",
      "  font-size: 2.45cqw; font-weight: 800; color: #7C634A; line-height: 1.1;",
      "  font-variant-numeric: tabular-nums; white-space: nowrap;",
      "}",
      ".mg-rcy-price-row img { width: 3.0cqw; height: 3.0cqw; object-fit: contain; display: block; }",
      ".mg-rcy-empty {",
      "  height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;",
      "  gap: 1.8cqw; text-align: center; padding: 0 4cqw; color: #9A846B;",
      "}",
      ".mg-rcy-empty-title { font-size: 3.8cqw; font-weight: 800; color: #7C634A; }",
      ".mg-rcy-empty-sub { font-size: 2.85cqw; font-weight: 600; color: #A28D76; line-height: 1.55; }",
      ".mg-rcy-footer {",
      "  flex: 0 0 auto; display: flex; flex-direction: column; align-items: center;",
      "  justify-content: space-between; gap: 2.0cqw; padding: 1.2cqw 1cqw 0.4cqw;",
      "}",
      ".mg-rcy-prompt {",
      "  min-height: 11.5cqw; display: flex; align-items: center; justify-content: center;",
      "  font-size: 3.6cqw; font-weight: 700; color: #6E563E; letter-spacing: 0.25cqw;",
      "  text-align: center;",
      "}",
      ".mg-rcy-selected-bar {",
      "  width: 100%; min-height: 11.5cqw; padding: 1.6cqw 2.4cqw; box-sizing: border-box;",
      "  border-radius: 10px; background: rgba(246, 237, 218, 0.9);",
      "  border: 1px solid rgba(186, 154, 110, 0.42);",
      "  display: flex; flex-direction: column; gap: 1.4cqw;",
      "}",
      ".mg-rcy-sel-top {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 2cqw;",
      "}",
      ".mg-rcy-sel-name {",
      "  font-size: 3.25cqw; font-weight: 800; color: #4E3B29;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
      "}",
      ".mg-rcy-sel-total {",
      "  display: inline-flex; align-items: center; gap: 0.8cqw; flex-shrink: 0;",
      "  font-size: 3.35cqw; font-weight: 800; color: #9C5E22; font-variant-numeric: tabular-nums;",
      "}",
      ".mg-rcy-sel-total img { width: 3.8cqw; height: 3.8cqw; object-fit: contain; display: block; }",
      ".mg-rcy-sel-controls {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 2cqw;",
      "}",
      ".mg-rcy-sel-warn { font-size: 2.5cqw; font-weight: 700; color: #7B8E52; }",
      ".mg-rcy-stepper { display: inline-flex; align-items: center; gap: 1.4cqw; margin-left: auto; }",
      ".mg-rcy-step-btn {",
      "  min-width: 6.2cqw; height: 5.8cqw; padding: 0 1.6cqw; border-radius: 999px;",
      "  border: 1px solid rgba(164, 134, 98, 0.5); background: #FFFBF2;",
      "  color: #5C4630; font-family: inherit; font-size: 2.9cqw; font-weight: 800;",
      "  cursor: pointer; display: inline-flex; align-items: center; justify-content: center;",
      "}",
      ".mg-rcy-step-btn:active { transform: scale(0.92); }",
      ".mg-rcy-step-num {",
      "  min-width: 7cqw; text-align: center; font-size: 3.15cqw; font-weight: 800; color: #4E3B29;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mg-rcy-submit-btn {",
      "  width: 44cqw; height: 11.2cqw; border: none; padding: 0; cursor: pointer;",
      "  background: url('" + SHOP_ASSET + "分类-当前选中.png') no-repeat center / 100% 100%;",
      "  color: #FFFDF7; font-family: inherit; font-size: 4.3cqw; font-weight: 800;",
      "  letter-spacing: 0.5cqw; text-shadow: 0 1px 2px rgba(138, 96, 36, 0.55);",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "  transition: transform 0.14s ease, opacity 0.16s ease;",
      "  -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-rcy-submit-btn:active { transform: scale(0.95); }",
      ".mg-rcy-submit-btn:disabled { opacity: 0.5; cursor: default; transform: none; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function resetSelection() {
    _selectedFile = null;
    _selectedQty = 1;
  }

  function render(container, host) {
    if (!container) return;
    injectStyles();

    var stockList = (host && typeof host.getRecyclableStockList === "function")
      ? (host.getRecyclableStockList() || [])
      : [];
    var orderSet = new Set(
      (host && typeof host.getActiveOrderFiles === "function") ? (host.getActiveOrderFiles() || []) : []
    );
    var getAssetUrl = (host && typeof host.getAssetUrl === "function")
      ? host.getAssetUrl
      : function (f) { return encodeURI("躬耕南阳-菌子/" + f); };

    var selectedEntry = _selectedFile
      ? stockList.find(function (x) { return x.file === _selectedFile; }) || null
      : null;
    if (_selectedFile && !selectedEntry) {
      _selectedFile = null;
      _selectedQty = 1;
    }
    if (selectedEntry) {
      _selectedQty = Math.max(1, Math.min(selectedEntry.count, _selectedQty || 1));
    }

    var boxInner = "";
    if (stockList.length === 0) {
      boxInner = [
        '<div class="mg-rcy-empty">',
        '  <div class="mg-rcy-empty-title">暂无可回收的蘑菇</div>',
        '  <div class="mg-rcy-empty-sub">收纳篮或堆肥竹篓里的菌子均可在此回收换取金币</div>',
        "</div>"
      ].join("");
    } else {
      var cellsHtml = stockList.map(function (entry) {
        var unitPrice = calcUnitPrice(entry);
        var isOrder = orderSet.has(entry.file);
        var isSel = _selectedFile === entry.file;
        var tagHtml = isOrder
          ? '<span class="mg-rcy-tag is-order">订单</span>'
          : (entry.stage === "stunted" ? '<span class="mg-rcy-tag is-stunted">畸形</span>' : "");

        return [
          '<button type="button" class="mg-rcy-cell' + (isSel ? " is-selected" : "") + '" data-rcy-file="' + escapeHtml(entry.file) + '" title="' + escapeHtml(entry.displayName) + '">',
          '  <div class="mg-rcy-img-wrap">',
          tagHtml,
          '    <img class="stage-' + (entry.stage || "s") + '" src="' + getAssetUrl(entry.file) + '" loading="lazy" alt="' + escapeHtml(entry.displayName) + '" />',
          '    <span class="mg-rcy-qty">' + entry.count + "</span>",
          "  </div>",
          '  <div class="mg-rcy-price-row"><span>单价</span><img src="' + COIN_ICON + '" alt="币" /><span>' + unitPrice + "</span></div>",
          "</button>"
        ].join("");
      }).join("");
      boxInner = '<div class="mg-rcy-grid">' + cellsHtml + "</div>";
    }

    var footerTopHtml = "";
    if (!selectedEntry) {
      footerTopHtml = '<div class="mg-rcy-prompt">点击选择要回收的蘑菇</div>';
    } else {
      var unit = calcUnitPrice(selectedEntry);
      var total = unit * _selectedQty;
      var inOrder = orderSet.has(selectedEntry.file);
      footerTopHtml = [
        '<div class="mg-rcy-selected-bar">',
        '  <div class="mg-rcy-sel-top">',
        '    <span class="mg-rcy-sel-name">' + escapeHtml(selectedEntry.displayName) + "</span>",
        '    <span class="mg-rcy-sel-total"><img src="' + COIN_ICON + '" alt="币" />+' + total + "</span>",
        "  </div>",
        '  <div class="mg-rcy-sel-controls">',
        inOrder ? '    <span class="mg-rcy-sel-warn">提示：当前订单需要</span>' : '    <span class="mg-rcy-sel-warn" style="color:#8F775C;">优先扣除堆肥竹篓</span>',
        '    <div class="mg-rcy-stepper">',
        '      <button type="button" class="mg-rcy-step-btn" data-step="dec">−</button>',
        '      <span class="mg-rcy-step-num">' + _selectedQty + "/" + selectedEntry.count + "</span>",
        '      <button type="button" class="mg-rcy-step-btn" data-step="inc">+</button>',
        '      <button type="button" class="mg-rcy-step-btn" data-step="max">全部</button>',
        "    </div>",
        "  </div>",
        "</div>"
      ].join("");
    }

    container.innerHTML = [
      '<div class="mg-rcy-wrap">',
      '  <div class="mg-rcy-box">' + boxInner + "</div>",
      '  <div class="mg-rcy-footer">',
      footerTopHtml,
      '    <button type="button" class="mg-rcy-submit-btn" id="mg-rcy-submit"' + (selectedEntry ? "" : " disabled") + ">回收</button>",
      "  </div>",
      "</div>"
    ].join("");

    container.querySelectorAll("[data-rcy-file]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (host && typeof host.playClick === "function") host.playClick();
        var file = btn.getAttribute("data-rcy-file");
        if (_selectedFile === file) {
          _selectedFile = null;
          _selectedQty = 1;
        } else {
          _selectedFile = file;
          _selectedQty = 1;
        }
        render(container, host);
      });
    });

    if (selectedEntry) {
      container.querySelectorAll("[data-step]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          if (host && typeof host.playClick === "function") host.playClick();
          var act = btn.getAttribute("data-step");
          if (act === "dec") _selectedQty = Math.max(1, _selectedQty - 1);
          else if (act === "inc") _selectedQty = Math.min(selectedEntry.count, _selectedQty + 1);
          else if (act === "max") _selectedQty = selectedEntry.count;
          render(container, host);
        });
      });

      var submitBtn = container.querySelector("#mg-rcy-submit");
      if (submitBtn) {
        submitBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          var qty = Math.max(1, Math.min(selectedEntry.count, _selectedQty));
          var earn = calcUnitPrice(selectedEntry) * qty;
          if (!host || typeof host.consumeRecyclableMushroom !== "function") return;
          var ok = host.consumeRecyclableMushroom(selectedEntry.file, qty);
          if (!ok) {
            if (typeof host.showToast === "function") host.showToast("回收失败，库存不足");
            render(container, host);
            return;
          }
          if (typeof host.addCoins === "function") host.addCoins(earn);
          if (typeof host.playSuccess === "function") host.playSuccess();
          if (typeof host.showToast === "function") {
            host.showToast("回收「" + selectedEntry.displayName + " ×" + qty + "」获得 +" + earn + " 金币");
          }
          if (qty >= selectedEntry.count) {
            _selectedFile = null;
            _selectedQty = 1;
          } else {
            _selectedQty = 1;
          }
          render(container, host);
        });
      }
    }
  }

  return {
    render: render,
    resetSelection: resetSelection,
    calcUnitPrice: calcUnitPrice
  };
});

