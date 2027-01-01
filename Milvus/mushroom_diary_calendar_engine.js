/**
 * 躬耕南阳 · 菌林培育 — 菌子日记「查看过往」日历区间补写独立子引擎
 * 独立挂载 window.MushroomDiaryCalendarEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomDiaryCalendarEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var MAX_RANGE_DAYS = 7;

  var _maskEl = null;
  var _opts = null;
  var _viewYear = 2027;
  var _viewMonth = 0; // 0-indexed
  var _startDate = null; // 'YYYY-MM-DD'
  var _endDate = null;   // 'YYYY-MM-DD'
  var _existingDates = new Set();
  var _isGenerating = false;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toIso(y, m0, d) {
    return y + "-" + pad2(m0 + 1) + "-" + pad2(d);
  }

  function parseIso(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return null;
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function buildDateRange(startIso, endIso) {
    var s = parseIso(startIso);
    var e = parseIso(endIso || startIso);
    if (!s || !e) return [];
    if (s.getTime() > e.getTime()) {
      var tmp = s; s = e; e = tmp;
    }
    var list = [];
    var cur = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    while (cur.getTime() <= e.getTime() && list.length < 32) {
      list.push(toIso(cur.getFullYear(), cur.getMonth(), cur.getDate()));
      cur.setDate(cur.getDate() + 1);
    }
    return list;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function injectStyles() {
    if (document.getElementById("mg-diary-cal-style")) return;
    var style = document.createElement("style");
    style.id = "mg-diary-cal-style";
    style.textContent = [
      "#mg-dry-cal-mask {",
      "  position: fixed; inset: 0; z-index: 292; display: none;",
      "  align-items: center; justify-content: center; padding: 14px; box-sizing: border-box;",
      "  background: rgba(16, 12, 8, 0.68); backdrop-filter: blur(4px);",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-dry-cal-mask.is-open { display: flex; }",
      ".mg-dcal-card {",
      "  width: 100%; max-width: 344px; border-radius: 16px; padding: 14px 14px 14px;",
      "  background: linear-gradient(180deg, #FBF6EA 0%, #F1E6D0 100%);",
      "  border: 1.5px solid rgba(176, 146, 104, 0.72);",
      "  box-shadow: 0 20px 44px rgba(14, 10, 6, 0.56); color: #4A3828;",
      "  display: flex; flex-direction: column; gap: 10px;",
      "  animation: mgDcalPop 0.18s cubic-bezier(0.22, 1.2, 0.36, 1);",
      "}",
      "@keyframes mgDcalPop { from { opacity: 0; transform: scale(0.93); } to { opacity: 1; transform: scale(1); } }",
      ".mg-dcal-head { display: flex; align-items: center; gap: 8px; }",
      ".mg-dcal-thumb {",
      "  width: 38px; height: 38px; border-radius: 9px; flex-shrink: 0;",
      "  background: url('躬耕南阳-背景/图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center; overflow: hidden;",
      "}",
      ".mg-dcal-thumb img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-dcal-thumb img.stage-s { transform: scale(1.95); }",
      ".mg-dcal-thumb img.stage-m { transform: scale(1.48); }",
      ".mg-dcal-title-wrap { flex: 1; min-width: 0; }",
      ".mg-dcal-title { font-size: 14.5px; font-weight: 800; color: #4A3828; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ".mg-dcal-sub { font-size: 11px; color: #8A735B; margin-top: 1px; }",
      ".mg-dcal-close {",
      "  width: 28px; height: 28px; border-radius: 50%; border: none;",
      "  background: rgba(138, 110, 80, 0.14); color: #6E543B; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;",
      "}",
      ".mg-dcal-close svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }",
      ".mg-dcal-nav {",
      "  display: flex; align-items: center; justify-content: space-between;",
      "  padding: 4px 6px; border-radius: 10px; background: rgba(255, 253, 246, 0.72);",
      "  border: 1px solid rgba(186, 156, 116, 0.35);",
      "}",
      ".mg-dcal-nav-btn {",
      "  width: 28px; height: 26px; border: none; border-radius: 7px;",
      "  background: rgba(164, 134, 98, 0.14); color: #5C4630; font-size: 14px; font-weight: 800; cursor: pointer;",
      "}",
      ".mg-dcal-nav-lbl { font-size: 14px; font-weight: 800; color: #4A3828; font-variant-numeric: tabular-nums; }",
      ".mg-dcal-weekdays {",
      "  display: grid; grid-template-columns: repeat(7, 1fr); text-align: center;",
      "  font-size: 11px; font-weight: 700; color: #967F66;",
      "}",
      ".mg-dcal-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }",
      ".mg-dcal-day {",
      "  position: relative; height: 34px; border-radius: 8px; border: 1px solid transparent;",
      "  background: rgba(255, 253, 246, 0.78); color: #5C4734; font-family: inherit;",
      "  font-size: 12.5px; font-weight: 700; cursor: pointer; font-variant-numeric: tabular-nums;",
      "  display: flex; flex-direction: column; align-items: center; justify-content: center;",
      "}",
      ".mg-dcal-day.is-blank { background: transparent; cursor: default; pointer-events: none; }",
      ".mg-dcal-day.is-in-range { background: rgba(135, 151, 97, 0.28); color: #3F5222; }",
      ".mg-dcal-day.is-edge {",
      "  background: #879761; color: #FFFDF6; font-weight: 800; border-color: #6E7E4A;",
      "}",
      ".mg-dcal-dot {",
      "  width: 4px; height: 4px; border-radius: 50%; background: #C97762;",
      "  position: absolute; bottom: 3px;",
      "}",
      ".mg-dcal-day.is-edge .mg-dcal-dot { background: #FFF8E0; }",
      ".mg-dcal-foot {",
      "  display: flex; flex-direction: column; gap: 8px; padding-top: 4px;",
      "  border-top: 1px dashed rgba(154, 126, 92, 0.34);",
      "}",
      ".mg-dcal-range-txt { font-size: 12px; font-weight: 700; color: #6E5840; text-align: center; }",
      ".mg-dcal-submit {",
      "  width: 100%; height: 36px; border-radius: 999px; border: 1px solid #62773D;",
      "  background: linear-gradient(180deg, #8DA064 0%, #6F8448 100%);",
      "  color: #FFFDF6; font-family: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer;",
      "}",
      ".mg-dcal-submit:disabled { opacity: 0.52; cursor: default; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (_maskEl) return;
    injectStyles();
    _maskEl = document.createElement("div");
    _maskEl.id = "mg-dry-cal-mask";
    _maskEl.innerHTML = '<div class="mg-dcal-card" id="mg-dcal-card"></div>';
    document.body.appendChild(_maskEl);
    _maskEl.addEventListener("click", function (e) {
      if (e.target === _maskEl && !_isGenerating) close();
    });
  }

  function playClick() {
    if (_opts && typeof _opts.playClick === "function") _opts.playClick();
  }

  function toast(msg) {
    if (_opts && typeof _opts.showToast === "function") _opts.showToast(msg);
  }

  function handleDayClick(iso) {
    if (_isGenerating) return;
    playClick();
    if (!_startDate || (_startDate && _endDate)) {
      _startDate = iso;
      _endDate = null;
    } else {
      var list = buildDateRange(_startDate, iso);
      if (list.length > MAX_RANGE_DAYS) {
        toast("单次最多补写连续 " + MAX_RANGE_DAYS + " 天过往日记，请重新选择");
        _startDate = iso;
        _endDate = null;
      } else if (iso === _startDate) {
        _endDate = iso;
      } else {
        _startDate = list[0];
        _endDate = list[list.length - 1];
      }
    }
    render();
  }

  async function handleSubmit() {
    if (_isGenerating || !_startDate || !_opts || !_opts.mushroom) return;
    var AI = global.MushroomDiaryAIEngine;
    if (!AI || typeof AI.generatePastRangeBatch !== "function") {
      toast("日记 AI 模块加载中，请稍候");
      return;
    }
    var dateList = buildDateRange(_startDate, _endDate || _startDate);
    if (dateList.length === 0) return;

    playClick();
    _isGenerating = true;
    render();

    try {
      var batch = await AI.generatePastRangeBatch({
        mushroom: _opts.mushroom,
        dateList: dateList,
        speciesList: _opts.speciesList || [],
        unlockedFiles: _opts.unlockedFiles || []
      });
      _isGenerating = false;
      close();
      if (typeof _opts.onGenerated === "function") {
        _opts.onGenerated(batch);
      }
    } catch (err) {
      _isGenerating = false;
      var code = err && err.message ? err.message : "";
      if (code === "NO_LLM_CONFIG") {
        toast("未检测到 AI 接口配置，请先在小手机设置中填写 API");
      } else if (err && err.name === "AbortError") {
        toast("生成超时，请缩短天数或检查网络后重试");
      } else {
        toast("过往日记生成失败：" + (code || "请检查 API 配置"));
      }
      render();
    }
  }

  function render() {
    if (!_maskEl || !_opts || !_opts.mushroom) return;
    var m = _opts.mushroom;
    var getAssetUrl = typeof _opts.getAssetUrl === "function"
      ? _opts.getAssetUrl
      : function (f) { return encodeURI("躬耕南阳-菌子/" + f); };

    var firstDow = new Date(_viewYear, _viewMonth, 1).getDay();
    var daysInMonth = new Date(_viewYear, _viewMonth + 1, 0).getDate();

    var sIso = _startDate;
    var eIso = _endDate || _startDate;
    if (sIso && eIso && sIso > eIso) {
      var tmp = sIso; sIso = eIso; eIso = tmp;
    }

    var cellsHtml = "";
    for (var b = 0; b < firstDow; b++) {
      cellsHtml += '<div class="mg-dcal-day is-blank"></div>';
    }
    for (var d = 1; d <= daysInMonth; d++) {
      var iso = toIso(_viewYear, _viewMonth, d);
      var isEdge = (iso === sIso || iso === eIso);
      var isIn = sIso && eIso && iso >= sIso && iso <= eIso;
      var hasExist = _existingDates.has(iso);
      var cls = "mg-dcal-day" + (isEdge ? " is-edge" : (isIn ? " is-in-range" : ""));
      cellsHtml += '<button type="button" class="' + cls + '" data-iso="' + iso + '">' + d + (hasExist ? '<span class="mg-dcal-dot"></span>' : "") + "</button>";
    }

    var selectedList = _startDate ? buildDateRange(_startDate, _endDate || _startDate) : [];
    var rangeText = selectedList.length === 0
      ? "点选起止日期（单次最多 " + MAX_RANGE_DAYS + " 天，红点为已有日记）"
      : (selectedList.length === 1
        ? ("已选：" + selectedList[0] + "（1 天，可再点一天组成区间）")
        : ("已选：" + selectedList[0] + " 至 " + selectedList[selectedList.length - 1] + "（共 " + selectedList.length + " 天）"));

    var card = _maskEl.querySelector("#mg-dcal-card");
    card.innerHTML = [
      '<div class="mg-dcal-head">',
      '  <div class="mg-dcal-thumb"><img class="stage-' + (m.stage || "s") + '" src="' + getAssetUrl(m.file) + '" alt="" /></div>',
      '  <div class="mg-dcal-title-wrap">',
      '    <div class="mg-dcal-title">' + escapeHtml(m.displayName) + " · 过往日记</div>",
      '    <div class="mg-dcal-sub">将携带它近 5 篇日记记忆补写所选日期</div>',
      "  </div>",
      '  <button type="button" class="mg-dcal-close" id="mg-dcal-close" aria-label="关闭">',
      '    <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
      "  </button>",
      "</div>",
      '<div class="mg-dcal-nav">',
      '  <button type="button" class="mg-dcal-nav-btn" id="mg-dcal-prev">‹</button>',
      '  <span class="mg-dcal-nav-lbl">' + _viewYear + " 年 " + (_viewMonth + 1) + " 月</span>",
      '  <button type="button" class="mg-dcal-nav-btn" id="mg-dcal-next">›</button>',
      "</div>",
      '<div class="mg-dcal-weekdays"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div>',
      '<div class="mg-dcal-days">' + cellsHtml + "</div>",
      '<div class="mg-dcal-foot">',
      '  <div class="mg-dcal-range-txt">' + rangeText + "</div>",
      '  <button type="button" class="mg-dcal-submit" id="mg-dcal-submit"' + (_isGenerating || selectedList.length === 0 ? " disabled" : "") + ">" + (_isGenerating ? "小菌子正在回忆并补写日记……" : "生成过往日记") + "</button>",
      "</div>"
    ].join("");

    card.querySelector("#mg-dcal-close").addEventListener("click", function (e) {
      e.stopPropagation();
      if (!_isGenerating) close();
    });
    card.querySelector("#mg-dcal-prev").addEventListener("click", function (e) {
      e.stopPropagation();
      playClick();
      _viewMonth--;
      if (_viewMonth < 0) { _viewMonth = 11; _viewYear--; }
      render();
    });
    card.querySelector("#mg-dcal-next").addEventListener("click", function (e) {
      e.stopPropagation();
      playClick();
      _viewMonth++;
      if (_viewMonth > 11) { _viewMonth = 0; _viewYear++; }
      render();
    });
    card.querySelectorAll("[data-iso]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        handleDayClick(btn.getAttribute("data-iso"));
      });
    });
    card.querySelector("#mg-dcal-submit").addEventListener("click", function (e) {
      e.stopPropagation();
      handleSubmit();
    });
  }

  async function open(opts) {
    _opts = opts || {};
    ensureDom();
    var now = new Date();
    _viewYear = now.getFullYear();
    _viewMonth = now.getMonth();
    _startDate = null;
    _endDate = null;
    _isGenerating = false;
    _existingDates = new Set();

    var AI = global.MushroomDiaryAIEngine;
    if (AI && typeof AI.getExistingDatesForMushroom === "function" && _opts.mushroom && _opts.mushroom.file) {
      _existingDates = await AI.getExistingDatesForMushroom(_opts.mushroom.file);
    }

    render();
    _maskEl.classList.add("is-open");
  }

  function close() {
    if (_maskEl) _maskEl.classList.remove("is-open");
  }

  return {
    open: open,
    close: close
  };
});

