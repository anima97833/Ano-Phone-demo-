/**
 * 躬耕南阳 · 菌林培育 — 培育道具独立内核（化肥催熟 + 营养液定向 + 轻浮层选择器）
 * 独立挂载 window.MushroomPropsEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomPropsEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var PROP_ASSET = "躬耕南阳-背景/道具/";

  var PROPS = [
    {
      id: "fert_common",
      name: "凡品化肥",
      category: "fertilizer",
      tier: "common",
      tierLabel: "凡品",
      img: PROP_ASSET + "凡品化肥.png",
      reduceMs: 8000,
      shortEffect: "成长时间 -8秒",
      desc: "轻点草地幼菌施用，可缩短 8 秒破土成熟时间。通过「白龙」星空狩猎获取。"
    },
    {
      id: "fert_epic",
      name: "珍品化肥",
      category: "fertilizer",
      tier: "epic",
      tierLabel: "珍品",
      img: PROP_ASSET + "珍品化肥.png",
      reduceMs: 28000,
      shortEffect: "强效催熟 -28秒",
      desc: "轻点草地幼菌施用，大幅缩短 28 秒成长时间，常规幼菌可瞬间破土。通过「白龙」星空狩猎获取。"
    },
    {
      id: "nutr_common",
      name: "凡品营养液",
      category: "nutrient",
      tier: "common",
      tierLabel: "凡品",
      img: PROP_ASSET + "凡品营养液.png",
      rate: 0.3,
      charges: 3,
      shortEffect: "30% 定向概率 · 3株",
      desc: "在「菌子图鉴」内为目标菌种滴灌，后续 3 株幼菌有 30% 概率分化为该菌种。通过「白龙」星空狩猎获取。"
    },
    {
      id: "nutr_epic",
      name: "珍品营养液",
      category: "nutrient",
      tier: "epic",
      tierLabel: "珍品",
      img: PROP_ASSET + "珍品营养液.png",
      rate: 0.8,
      charges: 3,
      shortEffect: "80% 定向概率 · 3株",
      desc: "在「菌子图鉴」内为目标菌种滴灌，后续 3 株幼菌有 80% 概率分化为该菌种。通过「白龙」星空狩猎获取。"
    }
  ];

  var PROP_MAP = {};
  PROPS.forEach(function (p) { PROP_MAP[p.id] = p; });

  var _pickerEl = null;

  function createDefaultProps() {
    return {
      fert_common: 2,
      fert_epic: 0,
      nutr_common: 1,
      nutr_epic: 0
    };
  }

  function normalizeProps(raw) {
    var base = { fert_common: 0, fert_epic: 0, nutr_common: 0, nutr_epic: 0 };
    if (!raw || typeof raw !== "object") return createDefaultProps();
    PROPS.forEach(function (p) {
      var v = Number(raw[p.id]);
      base[p.id] = isFinite(v) && v > 0 ? Math.floor(v) : 0;
    });
    return base;
  }

  function getPropById(id) {
    return PROP_MAP[id] || null;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function injectStyles() {
    if (document.getElementById("mg-props-picker-style")) return;
    var style = document.createElement("style");
    style.id = "mg-props-picker-style";
    style.textContent = [
      "#mg-prop-picker-mask {",
      "  position: fixed; inset: 0; z-index: 268; display: none;",
      "  align-items: center; justify-content: center; padding: 16px;",
      "  background: rgba(18, 14, 10, 0.56); backdrop-filter: blur(3px);",
      "  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'Source Han Serif SC', 'SimSun', serif;",
      "  user-select: none; -webkit-user-select: none;",
      "}",
      "#mg-prop-picker-mask.is-open { display: flex; }",
      ".mg-pp-card {",
      "  width: 100%; max-width: 316px; border-radius: 16px; padding: 16px 16px 14px;",
      "  background: linear-gradient(180deg, #FBF6EA 0%, #F2E7D2 100%);",
      "  border: 1.5px solid rgba(176, 146, 104, 0.65);",
      "  box-shadow: 0 18px 38px rgba(20, 14, 8, 0.45); color: #4A3828;",
      "  animation: mgPpPop 0.18s cubic-bezier(0.22, 1.2, 0.36, 1);",
      "}",
      "@keyframes mgPpPop { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: scale(1); } }",
      ".mg-pp-head {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px;",
      "}",
      ".mg-pp-title { font-size: 16px; font-weight: 800; color: #4A3828; }",
      ".mg-pp-close {",
      "  width: 26px; height: 26px; border-radius: 50%; border: none;",
      "  background: rgba(138, 110, 80, 0.14); color: #6E543B; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center;",
      "}",
      ".mg-pp-close svg { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 2.2; stroke-linecap: round; }",
      ".mg-pp-sub { font-size: 12px; color: #826B52; margin-bottom: 12px; line-height: 1.45; }",
      ".mg-pp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }",
      ".mg-pp-opt {",
      "  display: flex; flex-direction: column; align-items: center; gap: 6px;",
      "  padding: 12px 8px 10px; border-radius: 12px; cursor: pointer;",
      "  background: rgba(255, 253, 246, 0.85); border: 1.5px solid rgba(186, 156, 116, 0.48);",
      "  font-family: inherit; transition: transform 0.12s ease, border-color 0.15s ease;",
      "  -webkit-tap-highlight-color: transparent;",
      "}",
      ".mg-pp-opt:active { transform: scale(0.95); }",
      ".mg-pp-opt.is-epic { border-color: rgba(196, 142, 62, 0.65); background: linear-gradient(180deg, #FFFBF0 0%, #F9EED6 100%); }",
      ".mg-pp-opt.is-empty { opacity: 0.56; }",
      ".mg-pp-icon-box {",
      "  position: relative; width: 58px; height: 58px; border-radius: 10px;",
      "  background: url('躬耕南阳-背景/图标栏.png') no-repeat center / 100% 100%;",
      "  display: flex; align-items: center; justify-content: center; padding: 8px; box-sizing: border-box;",
      "}",
      ".mg-pp-icon-box img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".mg-pp-qty {",
      "  position: absolute; right: 2px; bottom: 2px; padding: 1px 6px; border-radius: 999px;",
      "  background: rgba(74, 56, 40, 0.88); color: #FAF3E3; font-size: 10px; font-weight: 800;",
      "  font-variant-numeric: tabular-nums;",
      "}",
      ".mg-pp-name { font-size: 13.5px; font-weight: 800; color: #4A3828; }",
      ".mg-pp-eff { font-size: 11px; font-weight: 700; color: #6E8248; }",
      ".mg-pp-opt.is-epic .mg-pp-eff { color: #B46A22; }",
      ".mg-pp-foot { margin-top: 10px; text-align: center; font-size: 11px; color: #967F66; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function ensurePickerDom() {
    if (_pickerEl) return;
    injectStyles();
    _pickerEl = document.createElement("div");
    _pickerEl.id = "mg-prop-picker-mask";
    _pickerEl.innerHTML = '<div class="mg-pp-card" id="mg-pp-card"></div>';
    document.body.appendChild(_pickerEl);
    _pickerEl.addEventListener("click", function (e) {
      if (e.target === _pickerEl) closePicker();
    });
  }

  function closePicker() {
    if (_pickerEl) _pickerEl.classList.remove("is-open");
  }

  function openCategoryPicker(opts) {
    ensurePickerDom();
    var propsObj = normalizeProps(opts && opts.props);
    var items = PROPS.filter(function (p) { return p.category === opts.category; });
    var card = _pickerEl.querySelector("#mg-pp-card");

    var gridHtml = items.map(function (p) {
      var cnt = propsObj[p.id] || 0;
      return [
        '<button type="button" class="mg-pp-opt' + (p.tier === "epic" ? " is-epic" : "") + (cnt <= 0 ? " is-empty" : "") + '" data-prop-id="' + p.id + '">',
        '  <div class="mg-pp-icon-box">',
        '    <img src="' + p.img + '" alt="' + escapeHtml(p.name) + '" />',
        '    <span class="mg-pp-qty">×' + cnt + "</span>",
        "  </div>",
        '  <div class="mg-pp-name">' + escapeHtml(p.name) + "</div>",
        '  <div class="mg-pp-eff">' + escapeHtml(p.shortEffect) + "</div>",
        "</button>"
      ].join("");
    }).join("");

    card.innerHTML = [
      '<div class="mg-pp-head">',
      '  <div class="mg-pp-title">' + escapeHtml(opts.title || "选择培育道具") + "</div>",
      '  <button type="button" class="mg-pp-close" id="mg-pp-close" aria-label="关闭">',
      '    <svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
      "  </button>",
      "</div>",
      '<div class="mg-pp-sub">' + escapeHtml(opts.subtitle || "") + "</div>",
      '<div class="mg-pp-grid">' + gridHtml + "</div>",
      '<div class="mg-pp-foot">道具不足？点击左下角「白龙」星空狩猎即可获取</div>'
    ].join("");

    card.querySelector("#mg-pp-close").addEventListener("click", function (e) {
      e.stopPropagation();
      closePicker();
    });

    card.querySelectorAll("[data-prop-id]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var pid = btn.getAttribute("data-prop-id");
        closePicker();
        if (opts && typeof opts.onSelect === "function") {
          opts.onSelect(pid, getPropById(pid));
        }
      });
    });

    _pickerEl.classList.add("is-open");
  }

  function openFertilizePicker(opts) {
    openCategoryPicker({
      category: "fertilizer",
      title: "为幼菌施用化肥",
      subtitle: (opts && opts.remainSec != null)
        ? ("当前幼菌预计还需 " + opts.remainSec + " 秒破土，选择化肥可加速成长：")
        : "选择化肥加速幼菌成长：",
      props: opts && opts.props,
      onSelect: opts && opts.onSelect
    });
  }

  function openNutrientPicker(opts) {
    openCategoryPicker({
      category: "nutrient",
      title: "滴灌「" + ((opts && opts.speciesName) || "目标菌种") + "」营养液",
      subtitle: "滴灌后对后续 3 株破土幼菌生效，高级营养液大幅提高定向概率：",
      props: opts && opts.props,
      onSelect: opts && opts.onSelect
    });
  }

  return {
    PROPS: PROPS,
    createDefaultProps: createDefaultProps,
    normalizeProps: normalizeProps,
    getPropById: getPropById,
    openFertilizePicker: openFertilizePicker,
    openNutrientPicker: openNutrientPicker,
    closePicker: closePicker
  };
});

