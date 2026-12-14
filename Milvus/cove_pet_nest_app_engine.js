/**
 * Milvus/cove_pet_nest_app_engine.js
 * 「灵宠屋」独立桌面 APP 全屏沉浸 UI 与 AI 名士共养/串门引擎
 *
 * 严格遵循：
 * - 独立模块化架构，零膨胀 Milvus/app.min.js
 * - 全屏温暖小屋舞台 + 顶部极简磨砂条 + 底部 2 枚透明磨砂浮窗按钮
 * - 一楼多舍：支持「我的主屋」与所有传讯名士「名士灵宠舍」串门参观、自主领养与共养
 * - window.sendToLLM(messages, config, onFinish, onError) 标准回调模式
 * - 严格 han-avatar-delivery / han-chat-card-forward / backpackStore 接入
 * - 全程 0 Emoji（手绘极简矢量 SVG）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CovePetNestAppEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var ROOT_ID = "milvus-cove-pet-nest-root";
  var STYLE_ID = "milvus-cove-pet-nest-style";

  var _mounted = false;
  var _currentOwnerId = "user";
  var _currentOwnerName = "我的主屋";
  var _currentCharObj = null;
  var _characters = [];
  var _houseSummaries = {};
  var _houseState = null;
  var _activeSheet = null; // null | "visit" | "care" | "roster" | "toy" | "note" | "pet" | "adopt" | "album" | "habitat" | "credits"
  var _rosterTab = "pets"; // "pets" | "toys" | "notes" | "logs"
  var _notesFavOnly = false;
  var _albumTab = "stages"; // "stages" | "photos"
  var _habSelectedIdx = 0;
  var _selectedPetId = null;
  var _petAnimFrames = {}; // { [petId]: { frame: "idle", until: 0 } }
  var _aiBusy = false;
  var _speechBubble = null; // { text, speaker, until }
  var _toastTimer = null;

  // ==================== 手绘极简矢量 SVG（0 Emoji） ====================

  var SVG = {
    back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    grain: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 3 4.5 6.2 4.5 9.2A4.5 4.5 0 0 1 12 16.7a4.5 4.5 0 0 1-4.5-4.5C7.5 9.2 9 6 12 3z"/><path d="M12 16.7V21"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    paw: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="9.5" r="1.6"/><circle cx="12" cy="7.2" r="1.6"/><circle cx="16.5" cy="9.5" r="1.6"/><path d="M8.5 16.5c0-2.1 1.6-3.7 3.5-3.7s3.5 1.6 3.5 3.7c0 1.4-1.2 2.2-3.5 2.2s-3.5-.8-3.5-2.2z"/></svg>',
    book: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5V19"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
    send: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3L10 14"/><path d="M21 3l-6.5 18-3.5-7-7-3.5z"/></svg>',
    bag: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.5-7-9.8A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7 3.2C19 15.5 12 20 12 20z"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c2-8 7-13 14-14-1 7-6 12-14 14z"/><path d="M5 19l6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="3"/><circle cx="12" cy="12.5" r="3.2"/><path d="M8.5 6l1.2-2h4.6l1.2 2"/></svg>',
  };

  function renderToySvg(iconKey, color) {
    var c = color || "#B68D6A";
    if (iconKey === "bell") {
      return '<svg viewBox="0 0 40 40" width="34" height="34" fill="none"><circle cx="20" cy="22" r="10" fill="' + c + '" stroke="#4C392B" stroke-width="2"/><path d="M14 23h12M20 12V7M17 7h6" stroke="#4C392B" stroke-width="2" stroke-linecap="round"/><circle cx="20" cy="26" r="2" fill="#4C392B"/></svg>';
    }
    if (iconKey === "boat") {
      return '<svg viewBox="0 0 40 40" width="34" height="34" fill="none"><path d="M6 25l6 6h16l6-6H6z" fill="' + c + '" stroke="#4C392B" stroke-width="2" stroke-linejoin="round"/><path d="M13 25l7-14 7 14" fill="#FBF6EE" stroke="#4C392B" stroke-width="2" stroke-linejoin="round"/></svg>';
    }
    if (iconKey === "cushion") {
      return '<svg viewBox="0 0 40 40" width="34" height="34" fill="none"><rect x="7" y="12" width="26" height="18" rx="7" fill="' + c + '" stroke="#4C392B" stroke-width="2"/><path d="M13 18c4 3 10 3 14 0" stroke="#FBF6EE" stroke-width="2" stroke-linecap="round"/></svg>';
    }
    if (iconKey === "feather") {
      return '<svg viewBox="0 0 40 40" width="34" height="34" fill="none"><path d="M10 32L24 16" stroke="#4C392B" stroke-width="2.2" stroke-linecap="round"/><path d="M22 18c2-7 8-10 11-9-1 6-5 10-11 9z" fill="' + c + '" stroke="#4C392B" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    }
    return '<svg viewBox="0 0 40 40" width="34" height="34" fill="none"><circle cx="20" cy="21" r="11" fill="' + c + '" stroke="#4C392B" stroke-width="2"/><path d="M12 16c5 3 11 3 16 0M11 23c6-2 12-2 18 1M28 29c3 1 5 0 6-2" stroke="#4C392B" stroke-width="1.8" stroke-linecap="round"/></svg>';
  }

  // ==================== 定制/灵兽手绘矢量精灵渲染 ====================

  function getCoatColors(pet, DATA) {
    if (pet.kind === "egg" && pet.stage >= 1) {
      var pal = (DATA.FANTASY_PALETTES || []).find(function (p) { return p.name === pet.palette; }) || DATA.FANTASY_PALETTES[0];
      return { primary: pal.primary, secondary: pal.secondary, accent: pal.accent };
    }
    var coatKey = (pet.appearance && (pet.appearance.coat || pet.appearance.skin)) || "";
    var coatDef = DATA.APPEARANCE_CATALOG.coats[coatKey];
    if (coatDef) return { primary: coatDef.hex, secondary: coatDef.secondary, accent: "#5A4638" };
    var sp = DATA.SPECIES_MAP[pet.kind] || {};
    return { primary: sp.defaultColor || "#DFC7A9", secondary: "#F5EDE1", accent: "#5A4638" };
  }

  function getEyeHex(val, DATA) {
    var found = (DATA.APPEARANCE_CATALOG.eyes || []).find(function (e) { return e.value === val; });
    return found ? found.hex : "#4A3628";
  }

  function renderAccessorySvg(accKey, DATA) {
    if (!accKey || accKey === "none") return "";
    var found = (DATA.APPEARANCE_CATALOG.accessories || []).find(function (a) { return a.value === accKey; });
    var col = found ? found.hex : "#C87D6C";
    if (accKey === "gold_bell") {
      return '<circle cx="50" cy="67" r="4.5" fill="' + col + '" stroke="#4C392B" stroke-width="1.6"/><circle cx="50" cy="68.2" r="1.2" fill="#4C392B"/>';
    }
    if (accKey === "heart_pendant") {
      return '<path d="M50 71s-4.5-3-4.5-5.8A2.5 2.5 0 0 1 50 63.6a2.5 2.5 0 0 1 4.5 1.6C54.5 68 50 71 50 71z" fill="' + col + '" stroke="#4C392B" stroke-width="1.4"/>';
    }
    if (accKey === "coral_scarf") {
      return '<path d="M35 62c6 4 24 4 30 0l-2 7c-7 3-19 3-26 0z" fill="' + col + '" stroke="#4C392B" stroke-width="1.6"/><path d="M56 67l5 10-6 1-3-10z" fill="' + col + '" stroke="#4C392B" stroke-width="1.5"/>';
    }
    // bow
    return '<path d="M50 65l-7-4v8l7-4zm0 0l7-4v8l-7-4z" fill="' + col + '" stroke="#4C392B" stroke-width="1.5" stroke-linejoin="round"/><circle cx="50" cy="65" r="2.2" fill="#FBF6EE" stroke="#4C392B" stroke-width="1.4"/>';
  }

  function renderCustomPetSvg(pet, DATA) {
    var col = getCoatColors(pet, DATA);
    var app = pet.appearance || {};
    var leftEye = getEyeHex(app.leftEye, DATA);
    var rightEye = getEyeHex(app.rightEye || app.leftEye, DATA);
    var acc = renderAccessorySvg(app.accessory, DATA);
    var kind = pet.kind;
    var body = "";

    if (kind === "parrot") {
      body =
        '<ellipse cx="50" cy="62" rx="18" ry="22" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<ellipse cx="50" cy="68" rx="11" ry="13" fill="' + col.secondary + '"/>' +
        '<path d="M33 56c-7 4-9 14-3 22 4-5 6-12 5-19zM67 56c7 4 9 14 3 22-4-5-6-12-5-19z" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2"/>' +
        '<circle cx="50" cy="40" r="15" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<path d="M46 26c2-6 7-7 10-3-3 1-5 3-6 5" fill="' + col.secondary + '" stroke="#4A382A" stroke-width="1.8"/>' +
        '<path d="M47 45c3-2 6-2 7 2-1 4-4 6-6 6-2-2-2-5-1-8z" fill="#E3A84B" stroke="#4A382A" stroke-width="1.8"/>' +
        '<circle cx="43" cy="40" r="2.8" fill="' + leftEye + '"/><circle cx="57" cy="40" r="2.8" fill="' + rightEye + '"/>' +
        '<circle cx="42.2" cy="39.2" r="0.9" fill="#FFF"/><circle cx="56.2" cy="39.2" r="0.9" fill="#FFF"/>';
    } else if (kind === "snake") {
      body =
        '<path d="M24 76c0-11 10-16 26-16s26 5 26 16c0 9-12 13-26 13s-26-4-26-13z" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<path d="M32 74c5-6 31-6 36 0" stroke="' + col.secondary + '" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M52 60c2-11 8-18 6-26-2-6-12-7-16-2-4 5-1 13 3 20" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4" stroke-linecap="round"/>' +
        '<ellipse cx="50" cy="38" rx="13" ry="10.5" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<circle cx="44" cy="37" r="2.6" fill="' + leftEye + '"/><circle cx="56" cy="37" r="2.6" fill="' + rightEye + '"/>' +
        '<circle cx="43.3" cy="36.2" r="0.9" fill="#FFF"/><circle cx="55.3" cy="36.2" r="0.9" fill="#FFF"/>' +
        '<path d="M50 47v4m0 0l-2 2m2-2l2 2" stroke="#C9595F" stroke-width="1.5" stroke-linecap="round"/>';
    } else if (kind === "lizard") {
      body =
        '<path d="M68 74c12 1 18-5 19-13" stroke="' + col.primary + '" stroke-width="6.5" stroke-linecap="round"/>' +
        '<path d="M68 74c12 1 18-5 19-13" stroke="#4A382A" stroke-width="2" stroke-linecap="round" fill="none"/>' +
        '<ellipse cx="48" cy="68" rx="22" ry="13" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<ellipse cx="48" cy="71" rx="14" ry="7" fill="' + col.secondary + '"/>' +
        '<path d="M33 77l-4 7M62 77l4 7" stroke="#4A382A" stroke-width="2.6" stroke-linecap="round"/>' +
        '<ellipse cx="42" cy="46" rx="15" ry="12" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<circle cx="36" cy="44" r="3" fill="' + leftEye + '"/><circle cx="49" cy="44" r="3" fill="' + rightEye + '"/>' +
        '<circle cx="35.2" cy="43.2" r="1" fill="#FFF"/><circle cx="48.2" cy="43.2" r="1" fill="#FFF"/>' +
        '<path d="M38 52c3 2 7 2 10 0" stroke="#4A382A" stroke-width="1.6" stroke-linecap="round"/>';
    } else if (kind === "snow_leopard") {
      body =
        '<path d="M68 74c13 0 18-10 14-18-3-5-10-4-11 2" fill="none" stroke="' + col.primary + '" stroke-width="8" stroke-linecap="round"/>' +
        '<ellipse cx="50" cy="66" rx="20" ry="18" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<ellipse cx="50" cy="70" rx="12" ry="11" fill="' + col.secondary + '"/>' +
        '<circle cx="35" cy="30" r="6" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2"/>' +
        '<circle cx="65" cy="30" r="6" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2"/>' +
        '<circle cx="50" cy="42" r="17" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<circle cx="39" cy="64" r="2.2" fill="' + col.secondary + '" stroke="#6E7580" stroke-width="1.2"/>' +
        '<circle cx="61" cy="67" r="2.2" fill="' + col.secondary + '" stroke="#6E7580" stroke-width="1.2"/>' +
        '<circle cx="43" cy="41" r="2.8" fill="' + leftEye + '"/><circle cx="57" cy="41" r="2.8" fill="' + rightEye + '"/>' +
        '<path d="M48 46h4l-2 2.5z" fill="#C98A8A"/><path d="M46 50c2 2 6 2 8 0" stroke="#4A382A" stroke-width="1.6" stroke-linecap="round"/>';
    } else if (kind === "egg" && pet.stage >= 1) {
      // 4 大神秘灵兽
      var isLongEar = pet.identity === "森林长耳兽";
      var isHorn = pet.identity === "星尘角兽";
      var isTide = pet.identity === "潮汐软鳞兽";
      var earSvg = isLongEar
        ? '<path d="M36 33c-8-14-16-8-11 6M64 33c8-14 16-8 11 6" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2"/>'
        : isHorn
          ? '<path d="M46 25l4-11 4 11z" fill="#E8C97A" stroke="#4A382A" stroke-width="1.8"/>'
          : isTide
            ? '<path d="M31 39c-7-4-9 2-4 7M69 39c7-4 9 2 4 7" fill="' + col.secondary + '" stroke="#4A382A" stroke-width="2"/>'
            : '<path d="M35 31l-4-10 11 5M65 31l4-10-11 5" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2" stroke-linejoin="round"/>';
      var markSvg = pet.marking && pet.marking.indexOf("心形") !== -1
        ? '<path d="M50 34s-3-2-3-4a1.6 1.6 0 0 1 3-1 1.6 1.6 0 0 1 3 1c0 2-3 4-3 4z" fill="' + col.accent + '"/>'
        : '<circle cx="50" cy="31" r="2.5" fill="' + col.accent + '"/>';
      body =
        '<ellipse cx="50" cy="66" rx="20" ry="17" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<ellipse cx="50" cy="69" rx="12" ry="10" fill="' + col.secondary + '"/>' +
        earSvg +
        '<circle cx="50" cy="43" r="17" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        markSvg +
        '<circle cx="43" cy="43" r="2.8" fill="' + leftEye + '"/><circle cx="57" cy="43" r="2.8" fill="' + rightEye + '"/>' +
        '<circle cx="42.2" cy="42.2" r="1" fill="#FFF"/><circle cx="56.2" cy="42.2" r="1" fill="#FFF"/>' +
        '<path d="M47 49c2 2 4 2 6 0" stroke="#4A382A" stroke-width="1.6" stroke-linecap="round"/>';
    } else {
      // 定制外观的猫/狗
      var isDog = kind === "dog";
      var ears = isDog
        ? '<path d="M35 32l-7-9 2 14M65 32l7-9-2 14" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2" stroke-linejoin="round"/>'
        : '<path d="M35 31l-4-11 12 6M65 31l4-11-12 6" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.2" stroke-linejoin="round"/>';
      body =
        '<ellipse cx="50" cy="67" rx="19" ry="17" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<ellipse cx="50" cy="70" rx="11" ry="10" fill="' + col.secondary + '"/>' +
        ears +
        '<circle cx="50" cy="43" r="16.5" fill="' + col.primary + '" stroke="#4A382A" stroke-width="2.4"/>' +
        '<circle cx="43" cy="42" r="2.8" fill="' + leftEye + '"/><circle cx="57" cy="42" r="2.8" fill="' + rightEye + '"/>' +
        '<circle cx="42.2" cy="41.2" r="0.9" fill="#FFF"/><circle cx="56.2" cy="41.2" r="0.9" fill="#FFF"/>' +
        '<path d="M48 47h4l-2 2z" fill="#D08D8A"/><path d="M46 51c2 2 6 2 8 0" stroke="#4A382A" stroke-width="1.6" stroke-linecap="round"/>';
    }

    return '<svg viewBox="0 0 100 95" width="88" height="84" fill="none">' + body + acc + "</svg>";
  }

  // ==================== 基础工具 & Toast ====================

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var h = d.getHours();
    var min = d.getMinutes();
    return m + "/" + day + " " + (h < 10 ? "0" + h : h) + ":" + (min < 10 ? "0" + min : min);
  }

  function showToast(text) {
    var rootEl = global.document && global.document.getElementById(ROOT_ID);
    if (!rootEl) return;
    var box = rootEl.querySelector("#cpn-toast");
    if (!box) return;
    box.textContent = text;
    box.style.opacity = "1";
    box.style.transform = "translate(-50%, 0)";
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () {
      box.style.opacity = "0";
      box.style.transform = "translate(-50%, -8px)";
    }, 2400);
  }

  function triggerPetFrame(petId, frameName, durationMs) {
    _petAnimFrames[petId] = { frame: frameName, until: Date.now() + (durationMs || 2600) };
    render();
    setTimeout(function () {
      if (_petAnimFrames[petId] && Date.now() >= _petAnimFrames[petId].until) {
        delete _petAnimFrames[petId];
        render();
      }
    }, (durationMs || 2600) + 60);
  }

  // ==================== AI 名士上下文与 sendToLLM 回调封装 ====================

  function getEnabledWorldbooksText() {
    try {
      var raw = global.localStorage && global.localStorage.getItem("t8_worldbooks");
      if (!raw) return "";
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return "";
      return arr
        .filter(function (w) { return w && (w.enabled === true || w.isEnabled === true || w.active === true); })
        .map(function (w) { return (w.title || w.name || "") + "：" + String(w.content || w.text || "").slice(0, 140); })
        .slice(0, 6)
        .join("\n");
    } catch (_) {
      return "";
    }
  }

  function buildCharPersonaPrompt(charItem) {
    if (!charItem || !charItem.rawObj) return "你是绣衣楼的一位温柔细心的名士伙伴。";
    var c = charItem.rawObj;
    var p = c.profile || {};
    var lines = [
      "角色姓名：" + (charItem.name || c.name || "名士") + "（ID：" + charItem.idStr + "）",
      p.mbti || c.mbti ? ("MBTI：" + (p.mbti || c.mbti)) : "",
      p.zodiac || p.constellation || c.zodiac ? ("星座：" + (p.zodiac || p.constellation || c.zodiac)) : "",
      p.speechStyle || c.speechStyle ? ("语言风格：" + (p.speechStyle || c.speechStyle)) : "",
      p.personality || c.personality || c.persona ? ("性格特点：" + String(p.personality || c.personality || c.persona).slice(0, 260)) : "",
      p.background || c.background || c.setting ? ("个人背景：" + String(p.background || c.background || c.setting).slice(0, 260)) : "",
    ].filter(Boolean);
    var wb = getEnabledWorldbooksText();
    if (wb) lines.push("已开启世界书参考：\n" + wb);
    return lines.join("\n");
  }

  function callLLMJson(systemPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("当前未配置 AI 接口，无法召唤名士"));
        return;
      }
      var messages = [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ];
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) { settled = true; reject(new Error("名士思考超时，请稍后再试")); }
      }, 45000);

      try {
        global.sendToLLM(
          messages,
          { temperature: 0.85, max_tokens: 600 },
          function (reply) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            var text = String(reply || "").trim();
            var m = text.match(/\{[\s\S]*\}/);
            if (!m) { resolve({ rawText: text }); return; }
            try { resolve(JSON.parse(m[0])); } catch (_) { resolve({ rawText: text }); }
          },
          function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error((err && err.message) || String(err || "AI 请求失败")));
          }
        );
      } catch (e) {
        if (!settled) { settled = true; clearTimeout(timer); reject(e); }
      }
    });
  }

  async function askCharToAdoptOrCare(mode) {
    if (_aiBusy) return;
    var targetChar = _currentCharObj || (_characters[0] || null);
    if (!targetChar) {
      showToast("暂未检测到传讯名士，请先在传讯中建立角色");
      return;
    }
    var SIM = global.CovePetNestSimEngine;
    var DATA = global.CovePetNestData;
    _aiBusy = true;
    render();
    showToast("正在请 " + targetChar.name + " 来到灵宠屋...");

    try {
      var persona = buildCharPersonaPrompt(targetChar);
      var petsSummary = (_houseState.pets || []).map(function (p) {
        return p.name + "（" + (p.identity || p.kind) + "，饱腹" + Math.round(p.liveSatiety) + "，成长" + p.growth + "）";
      }).join("、") || "目前还没有宠物";

      if (mode === "adopt") {
        var sys = persona + "\n你正在「灵宠屋」里挑选并领养一只符合你气质与喜好的宠物。必须只输出一个 JSON 对象，不要包含任何 Emoji 或 markdown 解释。";
        var usr =
          "当前小屋：" + _currentOwnerName + "，已有宠物：" + petsSummary + "。\n" +
          "请从以下物种中选一种：cat（小猫）、dog（小狗）、egg（神秘灵宠蛋）、parrot（鹦鹉）、snow_leopard（雪豹）、snake（蛇）、lizard（蜥蜴）。\n" +
          '请严格输出 JSON：{"kind":"物种key","name":"2到6字宠物名","coat":"white/black/orange/calico/tabby/red/blue/green/yellow/silver/snow/coral/emerald/midnight/sand之一","accessory":"none/sage_bow/coral_scarf/red_bow/gold_bell/heart_pendant之一","speech":"你以第一人称说的一句简短领养感言（20-45字，贴合人设）","petNote":"小宠物初来乍到留下的纸心小纸条（15-35字）"}';
        var res = await callLLMJson(sys, usr);
        var kind = DATA.SPECIES_MAP[res.kind] ? res.kind : "cat";
        var petName = String(res.name || (targetChar.name.slice(0, 1) + "小团")).trim().slice(0, 12);
        var appearance = kind === "egg" ? null : {
          coat: DATA.APPEARANCE_CATALOG.coats[res.coat] ? res.coat : "white",
          leftEye: "amber",
          rightEye: "amber",
          accessory: res.accessory || "none",
        };
        var adopted = await SIM.adoptPet(_currentOwnerId, {
          kind: kind,
          name: petName,
          ownerName: _currentOwnerName,
          actor: "assistant",
          actorName: targetChar.name,
          appearance: appearance,
          adoptionNote: res.speech || (targetChar.name + "亲自挑选并接回了「" + petName + "」。"),
        });
        if (res.petNote) {
          await SIM.addNote(_currentOwnerId, {
            petId: adopted.pet.id,
            petName: adopted.pet.name,
            kind: "observation",
            text: String(res.petNote).slice(0, 80),
          });
        }
        _speechBubble = { speaker: targetChar.name, text: res.speech || ("我接回了「" + petName + "」，以后便养在这里。"), until: Date.now() + 7000 };
        _activeSheet = null;
        await refreshHouse();
        triggerPetFrame(adopted.pet.id, "happy", 3200);
        showToast(targetChar.name + " 接回了「" + petName + "」");
      } else {
        // 名士亲自照料 + 写纸条
        if (!_houseState.pets.length) {
          _aiBusy = false;
          await askCharToAdoptOrCare("adopt");
          return;
        }
        var targetPet = _houseState.pets.slice().sort(function (a, b) { return a.liveSatiety - b.liveSatiety; })[0];
        var sysCare = persona + "\n你正在「灵宠屋」照料宠物。必须只输出一个 JSON 对象，不要包含 Emoji。";
        var usrCare =
          "当前小屋：" + _currentOwnerName + "，粮仓剩余 " + _houseState.grains + " 粒。\n" +
          "准备照料的宝宝：" + targetPet.name + "（" + (targetPet.identity || targetPet.kind) + "，饱腹 " + Math.round(targetPet.liveSatiety) + "/100，成长 " + targetPet.growth + "）。\n" +
          '请选择一个动作 feed / play / comfort，严格输出 JSON：{"action":"feed或play或comfort","speech":"你以第一人称对用户说的一句照料反馈（18-45字，贴合人设）","noteKind":"observation/affection/snack/doodle","petNote":"宝宝事后留下的可爱纸心小纸条（15-35字）"}';
        var resCare = await callLLMJson(sysCare, usrCare);
        var act = (resCare.action === "feed" || resCare.action === "play" || resCare.action === "comfort")
          ? resCare.action
          : (targetPet.liveSatiety < 70 && _houseState.grains > 0 ? "feed" : "comfort");
        var careRes = await SIM.carePet(_currentOwnerId, targetPet.id, act, {
          actor: "assistant",
          actorName: targetChar.name,
          ownerName: _currentOwnerName,
        });
        if (careRes.status === "full" || careRes.status === "no_food") {
          await SIM.carePet(_currentOwnerId, targetPet.id, "comfort", {
            actor: "assistant",
            actorName: targetChar.name,
            ownerName: _currentOwnerName,
          });
          act = "comfort";
        }
        if (resCare.petNote) {
          await SIM.addNote(_currentOwnerId, {
            petId: targetPet.id,
            petName: targetPet.name,
            kind: resCare.noteKind || "affection",
            text: String(resCare.petNote).slice(0, 80),
          });
        }
        _speechBubble = {
          speaker: targetChar.name,
          text: resCare.speech || ("刚帮「" + targetPet.name + "」照料过了，它看起来很舒坦。"),
          until: Date.now() + 7000,
        };
        _activeSheet = null;
        await refreshHouse();
        triggerPetFrame(targetPet.id, act === "feed" ? "eat" : (act === "play" ? "play" : "comfort"), 3200);
        showToast(targetChar.name + " 照料了「" + targetPet.name + "」");
      }
    } catch (err) {
      showToast((err && err.message) || "名士暂时没空，请稍后再试");
    } finally {
      _aiBusy = false;
      render();
    }
  }

  // ==================== 存入「我的背包」 ====================

  function saveItemToBackpack(item) {
    try {
      if (global.backpackStore && typeof global.backpackStore.addItems === "function") {
        global.backpackStore.addItems([item]);
        showToast("已收入「我的背包」：" + item.name);
        return true;
      }
      showToast("当前未检测到背包模块");
      return false;
    } catch (_) {
      showToast("收入背包失败");
      return false;
    }
  }

  // ==================== 数据加载与切换小屋 ====================

  async function refreshHouse() {
    var SIM = global.CovePetNestSimEngine;
    if (!SIM) return;
    _houseState = await SIM.getHouseState(_currentOwnerId, _currentOwnerName);
    _houseSummaries = await SIM.listAllHouseSummaries();
    render();
  }

  async function switchHouse(ownerId, ownerName, charObj) {
    _currentOwnerId = ownerId || "user";
    _currentOwnerName = ownerName || (_currentOwnerId === "user" ? "我的主屋" : "名士灵宠舍");
    _currentCharObj = charObj || null;
    _selectedPetId = null;
    _speechBubble = null;
    _activeSheet = null;
    await refreshHouse();
  }

  // ==================== 注入专属样式 ====================

  function injectStyles() {
    if (!global.document || global.document.getElementById(STYLE_ID)) return;
    var style = global.document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "#" + ROOT_ID + "{position:fixed;inset:0;z-index:99940;overflow:hidden;font-family:'Noto Serif SC','Songti SC',serif;color:#3D3026;user-select:none;-webkit-user-select:none;background:#EFE6D5;}",
      ".cpn-stage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#EFE6D5;}",
      ".cpn-stage-bg{position:absolute;inset:-24px;background-size:cover;background-position:center;filter:blur(18px) brightness(0.95);opacity:0.42;pointer-events:none;}",
      ".cpn-scene-box{position:relative;aspect-ratio:2/3;height:100%;max-width:100%;width:auto;overflow:hidden;box-shadow:0 12px 40px rgba(60,42,24,0.18);}",
      "@media(max-aspect-ratio:2/3){.cpn-scene-box{width:100%;height:auto;min-height:100%;}}",
      ".cpn-room-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;}",
      ".cpn-basket-btn{position:absolute;left:83%;top:77%;width:18%;max-width:88px;transform:translate(-50%,-50%);background:none;border:none;padding:0;cursor:pointer;z-index:11;isolation:isolate;transition:transform .16s ease;}",
      ".cpn-basket-btn:active{transform:translate(-50%,-50%) scale(0.94);}",
      ".cpn-basket-btn>img:first-child{position:relative;display:block;width:100%;z-index:2;filter:drop-shadow(0 5px 8px rgba(45,30,16,0.22));}",
      ".cpn-basket-preview{position:absolute;width:38%;top:-10%;z-index:1;pointer-events:none;}",
      ".cpn-basket-label{position:relative;z-index:3;display:inline-block;margin-top:-4px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:700;color:#4C3828;background:rgba(255,246,228,0.86);box-shadow:0 2px 6px rgba(45,30,16,0.14);}",
      ".cpn-notes-hotspot{position:absolute;left:91.5%;top:17.5%;width:14%;max-width:62px;aspect-ratio:4/5;transform:translate(-50%,-50%);background:rgba(255,248,236,0.16);border:1px dashed rgba(186,120,104,0.42);border-radius:10px;cursor:pointer;z-index:11;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2px;transition:transform .16s ease,background .16s ease;}",
      ".cpn-notes-hotspot:active{transform:translate(-50%,-50%) scale(0.94);background:rgba(255,248,236,0.36);}",
      ".cpn-placed-toy{position:absolute;transform:translate(-50%,-50%);background:none;border:none;padding:2px;cursor:grab;z-index:11;touch-action:none;transition:transform .14s ease;}",
      ".cpn-placed-toy.dragging{cursor:grabbing;z-index:18;transform:translate(-50%,-50%) scale(1.16);}",
      ".cpn-hab-board{position:relative;width:100%;aspect-ratio:3/2;border-radius:14px;overflow:hidden;border:1px solid #D8C7B0;background-size:cover;background-position:center;background-repeat:no-repeat;margin-bottom:10px;touch-action:none;}",
      ".cpn-hab-decor{position:absolute;transform:translate(-50%,-50%);background:none;border:none;padding:0;cursor:grab;touch-action:none;}",
      ".cpn-hab-decor.selected{filter:drop-shadow(0 0 6px #FFE09E) drop-shadow(0 3px 6px rgba(50,34,18,0.35));}",
      ".cpn-topbar{position:absolute;top:max(12px,env(safe-area-inset-top));left:12px;right:12px;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:none;}",
      ".cpn-glass{background:rgba(252,247,239,0.74);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,250,242,0.78);box-shadow:0 8px 24px rgba(45,30,18,0.14);color:#3D3026;pointer-events:auto;}",
      ".cpn-pill-btn{height:38px;padding:0 12px;border-radius:999px;display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;transition:transform .15s ease,background .15s ease;}",
      ".cpn-pill-btn:active{transform:scale(0.96);}",
      ".cpn-icon-btn{width:38px;height:38px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;}",
      ".cpn-dock{position:absolute;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:20;display:flex;align-items:center;gap:12px;width:calc(100% - 32px);max-width:380px;pointer-events:none;}",
      ".cpn-dock-btn{flex:1;height:46px;border-radius:999px;display:flex;align-items:center;justify-content:center;gap:7px;font-size:13.5px;font-weight:700;letter-spacing:0.5px;cursor:pointer;font-family:inherit;transition:transform .15s ease,background .15s ease;}",
      ".cpn-dock-btn:active{transform:scale(0.97);}",
      ".cpn-dock-btn.active{background:rgba(76,57,43,0.86);color:#FBF6EE;border-color:rgba(235,216,191,0.55);}",
      ".cpn-pet-node{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;cursor:pointer;z-index:10;background:none;border:none;padding:0;}",
      ".cpn-pet-sprite{width:92px;height:92px;background-size:300% 200%;background-repeat:no-repeat;filter:drop-shadow(0 8px 10px rgba(48,32,18,0.22));animation:cpnFloat 3.4s ease-in-out infinite;}",
      ".cpn-pet-img{width:90px;height:90px;object-fit:contain;display:block;pointer-events:none;filter:drop-shadow(0 8px 10px rgba(48,32,18,0.22));animation:cpnFloat 3.4s ease-in-out infinite;}",
      ".cpn-pet-img.cpn-anim-play{animation:cpnHop .55s ease-in-out infinite;}",
      ".cpn-pet-img.cpn-anim-eat{animation:cpnNib .48s ease-in-out infinite;}",
      ".cpn-pet-img.cpn-anim-comfort{animation:cpnSwy 1.1s ease-in-out infinite;}",
      ".cpn-pet-img.cpn-anim-hungry{filter:drop-shadow(0 8px 10px rgba(48,32,18,0.2)) saturate(0.84) brightness(0.95);}",
      "@keyframes cpnHop{0%,100%{transform:translateY(0) scale(1);}50%{transform:translateY(-10px) scale(1.06);}}",
      "@keyframes cpnNib{0%,100%{transform:translateY(0) rotate(0deg);}50%{transform:translateY(3px) rotate(-5deg) scale(1.03);}}",
      "@keyframes cpnSwy{0%,100%{transform:rotate(-3deg);}50%{transform:rotate(3deg) scale(1.04);}}",
      ".cpn-pet-svg{filter:drop-shadow(0 8px 10px rgba(48,32,18,0.22));animation:cpnFloat 3.4s ease-in-out infinite;}",
      ".cpn-pet-tag{margin-top:-2px;padding:2px 9px;border-radius:999px;background:rgba(252,247,239,0.82);backdrop-filter:blur(8px);border:1px solid rgba(215,196,170,0.75);font-size:11px;font-weight:700;color:#473629;white-space:nowrap;box-shadow:0 3px 10px rgba(40,26,14,0.12);}",
      ".cpn-prop{position:absolute;background:none;border:none;padding:0;cursor:pointer;z-index:9;transition:transform .18s ease;}",
      ".cpn-prop:active{transform:scale(0.93);}",
      ".cpn-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#C55A4F;color:#FFFDF9;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(150,45,35,0.38);}",
      ".cpn-speech{position:absolute;left:50%;top:max(64px,calc(env(safe-area-inset-top) + 54px));transform:translateX(-50%);z-index:18;width:calc(100% - 36px);max-width:360px;padding:10px 14px;border-radius:16px;font-size:12.5px;line-height:1.55;animation:cpnFadeIn .22s ease;}",
      ".cpn-empty-hint{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%);z-index:12;width:calc(100% - 56px);max-width:310px;padding:16px 18px;border-radius:18px;text-align:center;}",
      ".cpn-sheet-mask{position:absolute;inset:0;z-index:30;background:rgba(34,25,18,0.34);backdrop-filter:blur(3px);display:flex;align-items:flex-end;justify-content:center;padding:12px 12px max(14px,env(safe-area-inset-bottom));}",
      ".cpn-sheet{width:100%;max-width:430px;max-height:76dvh;border-radius:22px;background:rgba(251,246,238,0.92);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,250,242,0.88);box-shadow:0 18px 46px rgba(30,20,12,0.28);display:flex;flex-direction:column;overflow:hidden;animation:cpnSlideUp .2s ease;}",
      ".cpn-sheet-hd{padding:13px 16px;border-bottom:1px solid rgba(210,192,167,0.55);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;}",
      ".cpn-sheet-bd{padding:14px 16px 18px;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;}",
      ".cpn-btn-primary{padding:10px 14px;border-radius:12px;border:none;background:#594433;color:#FBF6EE;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:6px;}",
      ".cpn-btn-primary:disabled{opacity:0.55;cursor:not-allowed;}",
      ".cpn-btn-soft{padding:9px 12px;border-radius:12px;border:1px solid #DFD0BA;background:rgba(255,253,249,0.88);color:#4A382A;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:5px;}",
      ".cpn-card{padding:11px 12px;border-radius:14px;background:rgba(255,253,249,0.84);border:1px solid rgba(220,203,180,0.8);}",
      ".cpn-tabs{display:flex;gap:6px;padding:10px 16px 0;flex-shrink:0;}",
      ".cpn-tab{flex:1;padding:7px 4px;border-radius:10px;border:1px solid transparent;background:rgba(232,220,202,0.55);color:#6B5747;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;}",
      ".cpn-tab.active{background:#594433;color:#FBF6EE;}",
      ".cpn-input{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:10px;border:1px solid #D8C8B2;background:#FFFDF9;color:#3D3026;font-size:13px;font-family:inherit;outline:none;}",
      "#cpn-toast{position:absolute;left:50%;top:max(62px,calc(env(safe-area-inset-top) + 52px));transform:translate(-50%,-8px);opacity:0;z-index:60;background:rgba(52,40,31,0.92);color:#FBF6EE;padding:8px 16px;border-radius:999px;font-size:12px;font-weight:600;pointer-events:none;transition:all .22s ease;white-space:nowrap;max-width:88vw;overflow:hidden;text-overflow:ellipsis;box-shadow:0 8px 22px rgba(0,0,0,0.24);}",
      "@keyframes cpnFloat{0%,100%{transform:translateY(0);}50%{transform:translateY(-4px);}}",
      "@keyframes cpnSlideUp{from{transform:translateY(18px);opacity:0;}to{transform:translateY(0);opacity:1;}}",
      "@keyframes cpnFadeIn{from{opacity:0;transform:translate(-50%,-6px);}to{opacity:1;transform:translate(-50%,0);}}",
    ].join("\n");
    global.document.head.appendChild(style);
  }

  // ==================== 渲染各模块 ====================

  function getPetStagePos(pet, index) {
    if (pet.kind === "egg" && pet.stage === 0) {
      return { left: (82 - (index % 3) * 5) + "%", top: (34 + Math.floor(index / 3) * 3) + "%" };
    }
    var slots = [
      { left: "26%", top: "53%" },
      { left: "50%", top: "57%" },
      { left: "72%", top: "53%" },
      { left: "36%", top: "65%" },
      { left: "60%", top: "66%" },
      { left: "22%", top: "63%" },
      { left: "76%", top: "63%" },
    ];
    return slots[index % slots.length];
  }

  function resolveStorybookSingleAsset(pet, DATA) {
    if (!pet || !DATA) return "";
    if (pet.kind === "egg" && pet.stage >= 1) {
      var fMap = (DATA.ASSETS && DATA.ASSETS.fantasy) || {};
      if (pet.identity && fMap[pet.identity]) return fMap[pet.identity];
      return fMap["月光绒兽"] || "";
    }
    var sp = DATA.SPECIES_MAP && DATA.SPECIES_MAP[pet.kind];
    if (sp && !sp.hasStarterSprite && sp.spriteAsset) return sp.spriteAsset;
    return "";
  }

  function extractPetFrameDataUrl(pet, DATA, frameKey) {
    return new Promise(function (resolve) {
      if (!pet) { resolve(""); return; }
      if (pet.customImageUrl) { resolve(pet.customImageUrl); return; }
      var sp = DATA.SPECIES_MAP[pet.kind];
      var useStarter = sp && sp.hasStarterSprite && !(pet.kind === "egg" && pet.stage >= 1);
      if (useStarter && typeof document !== "undefined") {
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
          try {
            var f = DATA.SPRITE_FRAMES[frameKey || "idle"] || DATA.SPRITE_FRAMES.idle;
            var cw = Math.floor(img.naturalWidth / 3);
            var ch = Math.floor(img.naturalHeight / 2);
            var cvs = document.createElement("canvas");
            cvs.width = 240; cvs.height = 240;
            var ctx = cvs.getContext("2d");
            ctx.drawImage(img, f.col * cw, f.row * ch, cw, ch, 0, 0, 240, 240);
            resolve(cvs.toDataURL("image/png"));
          } catch (_) {
            resolve(sp.spriteAsset);
          }
        };
        img.onerror = function () { resolve(sp.spriteAsset || DATA.ASSETS.room); };
        img.src = sp.spriteAsset;
        return;
      }
      var singleAsset = resolveStorybookSingleAsset(pet, DATA);
      if (singleAsset) { resolve(singleAsset); return; }
      try {
        var svgStr = renderCustomPetSvg(pet, DATA);
        resolve("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr));
      } catch (_) {
        resolve(DATA.ASSETS.room);
      }
    });
  }

  function renderPetVisual(pet, DATA, forceFrame) {
    if (pet.customImageUrl) {
      return '<img src="' + esc(pet.customImageUrl) + '" class="cpn-pet-img" style="border-radius:14px;" />';
    }
    var anim = _petAnimFrames[pet.id];
    var frameKey = forceFrame || ((anim && Date.now() < anim.until) ? anim.frame : (pet.liveSatiety < 25 ? "hungry" : "idle"));
    var sp = DATA.SPECIES_MAP[pet.kind];
    var useStarter = sp && sp.hasStarterSprite && !(pet.kind === "egg" && pet.stage >= 1);
    if (useStarter) {
      var f = DATA.SPRITE_FRAMES[frameKey] || DATA.SPRITE_FRAMES.idle;
      var posX = (f.col * 50) + "%";
      var posY = (f.row * 100) + "%";
      return '<span class="cpn-pet-sprite" style="background-image:url(\'' + esc(sp.spriteAsset) + '\');background-position:' + posX + " " + posY + ';"></span>';
    }
    var singleAsset = resolveStorybookSingleAsset(pet, DATA);
    if (singleAsset) {
      var animCls = (frameKey === "play" || frameKey === "eat" || frameKey === "comfort" || frameKey === "hungry") ? (" cpn-anim-" + frameKey) : "";
      return '<img src="' + esc(singleAsset) + '" class="cpn-pet-img' + animCls + '" alt="' + esc(pet.name || "灵宠") + '" />';
    }
    return '<div class="cpn-pet-svg">' + renderCustomPetSvg(pet, DATA) + "</div>";
  }

  function renderStageHtml(DATA) {
    var pets = (_houseState && _houseState.pets) || [];
    var toys = (_houseState && _houseState.toys) || [];
    var unread = (_houseState && _houseState.unreadNotes) || 0;

    // 摆放的玩具（支持拖拽移动与拖到宠物身上直接陪玩）
    var placedToysHtml = toys.filter(function (t) { return t.placed; }).map(function (t) {
      return (
        '<button type="button" class="cpn-placed-toy" data-placed-toy="' + esc(t.id) + '" style="left:' + Math.round(t.x * 100) + '%;top:' + Math.round(t.y * 100) + '%;" title="' + esc(t.name) + '（可拖动至宝宝身边陪玩）">' +
          renderToySvg(t.iconKey, t.color) +
        "</button>"
      );
    }).join("");

    // 藤篮口最多探出 3 件未摆出玩具的缩略预览
    var basketPreviewHtml = toys.filter(function (t) { return !t.placed; }).slice(0, 3).map(function (t, i) {
      var leftPct = 10 + i * 24;
      var rot = -10 + i * 9;
      return '<span class="cpn-basket-preview" style="left:' + leftPct + '%;transform:rotate(' + rot + 'deg);">' + renderToySvg(t.iconKey, t.color) + "</span>";
    }).join("");

    // 房间内宠物
    var petsHtml = pets.map(function (pet, idx) {
      var pos = getPetStagePos(pet, idx);
      var readyDot = pet.growthTarget && pet.growthTarget.ready
        ? '<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#C97A40;margin-left:4px;"></span>'
        : "";
      return (
        '<button type="button" class="cpn-pet-node" data-pet-id="' + esc(pet.id) + '" style="left:' + pos.left + ';top:' + pos.top + ';">' +
          renderPetVisual(pet, DATA) +
          '<span class="cpn-pet-tag">' + esc(pet.name) + readyDot + "</span>" +
        "</button>"
      );
    }).join("");

    // 空屋引导
    var emptyHtml = pets.length === 0
      ? '<div class="cpn-empty-hint cpn-glass">' +
          '<div style="font-size:14.5px;font-weight:700;color:#473527;">' + esc(_currentOwnerName) + " · 虚席以待</div>" +
          '<div style="font-size:12px;color:#735F4E;margin-top:6px;line-height:1.55;">' +
            (_currentOwnerId === "user"
              ? "领养第一位宝宝即赠 36 粒初始宠粮，日常传讯聊天也会自动换粮。"
              : "这间灵宠舍还是空的，可请 " + esc(_currentCharObj ? _currentCharObj.name : "名士") + " 亲自挑选一只宠物，或由你帮 TA 领养。") +
          "</div>" +
          '<div style="margin-top:12px;display:flex;gap:8px;justify-content:center;">' +
            '<button type="button" class="cpn-btn-primary" id="cpn-empty-adopt">' + SVG.plus + "<span>接宝宝回家</span></button>" +
            (_currentCharObj ? '<button type="button" class="cpn-btn-soft" id="cpn-empty-ai-adopt" ' + (_aiBusy ? "disabled" : "") + ">" + SVG.spark + "<span>请" + esc(_currentCharObj.name) + "领养</span></button>" : "") +
          "</div>" +
        "</div>"
      : "";

    // 名士说话气泡
    var speechHtml = (_speechBubble && Date.now() < _speechBubble.until)
      ? '<div class="cpn-speech cpn-glass">' +
          '<div style="font-size:11px;font-weight:700;color:#85664C;margin-bottom:2px;">' + esc(_speechBubble.speaker) + "</div>" +
          '<div>「' + esc(_speechBubble.text) + "」</div>" +
        "</div>"
      : "";

    return (
      '<div class="cpn-stage">' +
        '<div class="cpn-stage-bg" style="background-image:url(\'' + esc(DATA.ASSETS.room) + '\');"></div>' +
        '<div class="cpn-scene-box" id="cpn-scene-box">' +
          '<img class="cpn-room-img" src="' + esc(DATA.ASSETS.room) + '" alt="阳光下的绘本小屋" />' +
          // 原版右下角藤篮玩具箱（带篮口玩具探头预览，避开左下角原画食盆与宠粮罐）
          '<button type="button" class="cpn-basket-btn" id="cpn-open-basket" title="藤篮玩具箱">' +
            '<img src="' + esc(DATA.ASSETS.toyBasket) + '" alt="玩具箱" />' +
            basketPreviewHtml +
            '<span class="cpn-basket-label">玩具箱</span>' +
          "</button>" +
          // 右上角对准原画「木板红心纸条」的透明交互热区（不再覆盖白底图片）
          '<button type="button" class="cpn-notes-hotspot" id="cpn-open-notes" title="查看宠物纸条" aria-label="查看宠物纸条">' +
            (unread > 0 ? '<span class="cpn-badge">' + unread + "</span>" : "") +
          "</button>" +
          placedToysHtml +
          petsHtml +
          emptyHtml +
        "</div>" +
        speechHtml +
      "</div>"
    );
  }

  function renderTopBarHtml() {
    var grains = _houseState ? _houseState.grains : 0;
    var avHtml = (_currentCharObj && _currentCharObj.avatar)
      ? '<img src="' + esc(_currentCharObj.avatar) + '" style="width:22px;height:22px;border-radius:50%;object-fit:cover;border:1px solid rgba(160,130,100,0.5);" />'
      : '<span style="width:22px;height:22px;border-radius:50%;background:#594433;color:#FBF6EE;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;">' + esc(_currentOwnerName.slice(0, 1)) + "</span>";

    return (
      '<div class="cpn-topbar">' +
        '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
          '<button type="button" class="cpn-icon-btn cpn-glass" id="cpn-close-app" aria-label="返回桌面">' + SVG.back + "</button>" +
          '<button type="button" class="cpn-pill-btn cpn-glass" id="cpn-open-visit" style="max-width:190px;">' +
            avHtml +
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(_currentOwnerName) + "</span>" +
            SVG.chevron +
          "</button>" +
        "</div>" +
        '<div style="display:flex;align-items:center;gap:7px;">' +
          '<div class="cpn-pill-btn cpn-glass" style="cursor:default;padding:0 11px;">' + SVG.grain + "<span>" + grains + " 粒</span></div>" +
          '<button type="button" class="cpn-icon-btn cpn-glass" id="cpn-open-credits" aria-label="许可与说明">' + SVG.info + "</button>" +
        "</div>" +
      "</div>"
    );
  }

  function renderBottomDockHtml() {
    return (
      '<div class="cpn-dock">' +
        '<button type="button" class="cpn-dock-btn cpn-glass ' + (_activeSheet === "care" || _activeSheet === "adopt" ? "active" : "") + '" id="cpn-dock-care">' +
          SVG.paw + "<span>照料 · 领养</span>" +
        "</button>" +
        '<button type="button" class="cpn-dock-btn cpn-glass ' + (_activeSheet === "roster" ? "active" : "") + '" id="cpn-dock-roster">' +
          SVG.book + "<span>名册 · 志录</span>" +
        "</button>" +
      "</div>"
    );
  }

  // ==================== 各类磨砂浮窗抽屉 ====================

  function renderSheetHtml(DATA) {
    if (!_activeSheet) return "";

    if (_activeSheet === "visit") {
      var userSum = _houseSummaries["user"] || { petCount: 0, avgSatiety: 0, unreadNotes: 0 };
      var itemsHtml =
        '<button type="button" class="cpn-card" data-switch-owner="user" style="width:100%;display:flex;align-items:center;gap:10px;text-align:left;cursor:pointer;margin-bottom:8px;border-color:' + (_currentOwnerId === "user" ? "#594433" : "") + ';">' +
          '<div style="width:38px;height:38px;border-radius:50%;background:#594433;color:#FBF6EE;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">我</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:13.5px;font-weight:700;">我的主屋' + (_currentOwnerId === "user" ? " · 当前所在" : "") + "</div>" +
            '<div style="font-size:11.5px;color:#7C6856;margin-top:2px;">宠物 ' + userSum.petCount + " 只" + (userSum.petCount ? (" · 平均饱腹 " + userSum.avgSatiety) : " · 尚未领养") + "</div>" +
          "</div>" +
        "</button>";

      itemsHtml += _characters.map(function (c) {
        var oid = "char_" + c.idStr;
        var sum = _houseSummaries[oid] || { petCount: 0, avgSatiety: 0, petNames: [] };
        var av = c.avatar
          ? '<img src="' + esc(c.avatar) + '" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:1px solid #D9CBB7;flex-shrink:0;" />'
          : '<div style="width:38px;height:38px;border-radius:50%;background:#E4D5C0;color:#594433;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">' + esc(c.name.slice(0, 1)) + "</div>";
        var sub = sum.petCount
          ? ("养着 " + sum.petNames.slice(0, 3).join("、") + "（饱腹 " + sum.avgSatiety + "）")
          : "屋里还空着，可串门请 TA 领养";
        return (
          '<button type="button" class="cpn-card" data-switch-owner="' + esc(oid) + '" data-char-id="' + esc(c.idStr) + '" style="width:100%;display:flex;align-items:center;gap:10px;text-align:left;cursor:pointer;margin-bottom:8px;border-color:' + (_currentOwnerId === oid ? "#594433" : "") + ';">' +
            av +
            '<div style="flex:1;min-width:0;">' +
              '<div style="font-size:13.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(c.name) + "的灵宠舍" + (_currentOwnerId === oid ? " · 当前所在" : "") + "</div>" +
              '<div style="font-size:11.5px;color:#7C6856;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(sub) + "</div>" +
            "</div>" +
          "</button>"
        );
      }).join("");

      return wrapSheet("串门 · 切换灵宠屋", '<div style="font-size:11.5px;color:#85705D;margin-bottom:10px;">一楼多舍：可随时切换至任意传讯名士的灵宠舍，查看并共同照顾 TA 的宠物。</div>' + itemsHtml);
    }

    if (_activeSheet === "care") {
      var charName = _currentCharObj ? _currentCharObj.name : (_characters[0] ? _characters[0].name : "传讯名士");
      var body =
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">' +
          '<button type="button" class="cpn-btn-primary" id="cpn-act-feed-all">' + SVG.grain + "<span>全屋喂食</span></button>" +
          '<button type="button" class="cpn-btn-primary" id="cpn-act-open-adopt" style="background:#7A5B43;">' + SVG.plus + "<span>接新宝宝</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-act-ai-care" ' + (_aiBusy ? "disabled" : "") + ">" + SVG.spark + "<span>请" + esc(charName) + "照料</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-act-ai-adopt" ' + (_aiBusy ? "disabled" : "") + ">" + SVG.paw + "<span>请" + esc(charName) + "领养</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-act-photo">' + SVG.camera + "<span>拍张生活照</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-act-forward-room">' + SVG.send + "<span>转发至传讯</span></button>" +
        "</div>" +
        '<div class="cpn-card" style="margin-top:12px;font-size:12px;color:#6E5A49;line-height:1.6;">' +
          "提示：在「传讯」中和名士聊天时，每轮对话都会按原版梯度算法自动换算为宠粮（每日上限 40 粒 + 首聊基础粮），并悄悄记录相处信号，塑造神秘蛋孵化后的专属纹样。" +
        "</div>";
      return wrapSheet("照料 · 领养", body);
    }

    if (_activeSheet === "adopt") {
      var speciesOpts = DATA.SPECIES_LIST.map(function (s) {
        return '<option value="' + esc(s.kind) + '">' + esc(s.label) + (s.hasStarterSprite ? "（原版精绘动态图）" : "（同款绘本精绘立绘）") + "</option>";
      }).join("");
      var coatOpts = Object.keys(DATA.APPEARANCE_CATALOG.coats).map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(DATA.APPEARANCE_CATALOG.coats[k].label) + "</option>";
      }).join("");
      var eyeOpts = DATA.APPEARANCE_CATALOG.eyes.map(function (e) {
        return '<option value="' + esc(e.value) + '">' + esc(e.label) + "</option>";
      }).join("");
      var accOpts = DATA.APPEARANCE_CATALOG.accessories.map(function (a) {
        return '<option value="' + esc(a.value) + '">' + esc(a.label) + "</option>";
      }).join("");

      var adoptBody =
        '<div style="display:flex;flex-direction:column;gap:10px;">' +
          '<div><div style="font-size:12px;font-weight:700;margin-bottom:4px;">选择物种</div><select id="cpn-adopt-kind" class="cpn-input">' + speciesOpts + "</select></div>" +
          '<div><div style="font-size:12px;font-weight:700;margin-bottom:4px;">给宝宝起个名字</div><input id="cpn-adopt-name" class="cpn-input" maxlength="20" placeholder="例如：团团、雪球、青玉..." /></div>' +
          '<label style="display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;cursor:pointer;"><input type="checkbox" id="cpn-adopt-custom-toggle" /><span>定制模样（毛色 / 双瞳 / 配饰）</span></label>' +
          '<div id="cpn-adopt-custom-box" style="display:none;grid-template-columns:1fr 1fr;gap:8px;padding:10px;border-radius:12px;background:rgba(241,232,218,0.65);border:1px solid #DFD0BA;">' +
            '<div><div style="font-size:11px;color:#76614F;margin-bottom:3px;">毛色 / 鳞色</div><select id="cpn-adopt-coat" class="cpn-input">' + coatOpts + "</select></div>" +
            '<div><div style="font-size:11px;color:#76614F;margin-bottom:3px;">配饰</div><select id="cpn-adopt-acc" class="cpn-input">' + accOpts + "</select></div>" +
            '<div><div style="font-size:11px;color:#76614F;margin-bottom:3px;">左眼颜色</div><select id="cpn-adopt-leye" class="cpn-input">' + eyeOpts + "</select></div>" +
            '<div><div style="font-size:11px;color:#76614F;margin-bottom:3px;">右眼颜色</div><select id="cpn-adopt-reye" class="cpn-input">' + eyeOpts + "</select></div>" +
          "</div>" +
          '<div><div style="font-size:11.5px;color:#76614F;margin-bottom:4px;">可选：导入本地专属图片（留空则使用自带精绘）</div><input type="file" id="cpn-adopt-file" accept="image/*" style="font-size:12px;" /></div>' +
          '<button type="button" class="cpn-btn-primary" id="cpn-adopt-submit" style="margin-top:4px;">' + SVG.paw + "<span>接进" + esc(_currentOwnerName) + "</span></button>" +
        "</div>";
      return wrapSheet("接一位宝宝回家", adoptBody);
    }

    if (_activeSheet === "pet") {
      var pet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; });
      if (!pet) return "";
      var sp = DATA.SPECIES_MAP[pet.kind] || {};
      var gt = pet.growthTarget || {};
      var traitHtml = (DATA.TRAIT_DEFS || []).map(function (td) {
        var val = Math.round((pet.traits && pet.traits[td.key]) || 50);
        return (
          '<div style="display:flex;align-items:center;gap:6px;font-size:11px;">' +
            '<span style="width:28px;color:#786452;">' + esc(td.label) + "</span>" +
            '<div style="flex:1;height:6px;border-radius:99px;background:#E8DCCB;overflow:hidden;"><div style="width:' + val + '%;height:100%;background:#8D6E53;"></div></div>' +
            '<span style="width:22px;text-align:right;color:#5B4736;">' + val + "</span>" +
          "</div>"
        );
      }).join("");

      var petBody =
        '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">' +
          '<div style="width:76px;height:76px;display:flex;align-items:center;justify-content:center;border-radius:16px;background:rgba(241,232,218,0.7);border:1px solid #DFD0BA;flex-shrink:0;overflow:hidden;">' + renderPetVisual(pet, DATA) + "</div>" +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:16px;font-weight:700;">' + esc(pet.name) + ' <span style="font-size:11.5px;font-weight:500;color:#836D5A;">· ' + esc(pet.identity || sp.label) + "</span></div>" +
            '<div style="font-size:12px;color:#6E5A49;margin-top:3px;">第 ' + pet.stage + " 阶段 · 饱腹 " + Math.round(pet.liveSatiety) + "/100 · 成长 " + pet.growth + "</div>" +
            '<div style="font-size:11px;color:#8D7764;margin-top:2px;">下一阶段需成长 ' + gt.requiredGrowth + "、相处 " + gt.elapsedDays + "/" + gt.requiredDays + " 天</div>" +
            (pet.marking ? '<div style="margin-top:4px;font-size:11px;color:#7B5438;">印记：' + esc(pet.marking) + "</div>" : "") +
          "</div>" +
        "</div>" +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">' +
          '<button type="button" class="cpn-btn-primary" data-care-act="feed">' + SVG.grain + "<span>喂食</span></button>" +
          '<button type="button" class="cpn-btn-soft" data-care-act="play">' + SVG.spark + "<span>陪玩</span></button>" +
          '<button type="button" class="cpn-btn-soft" data-care-act="comfort">' + SVG.heart + "<span>摸摸</span></button>" +
        "</div>" +
        (gt.ready
          ? '<button type="button" class="cpn-btn-primary" id="cpn-pet-evolve" style="width:100%;margin-bottom:10px;background:#A65E38;">' + SVG.spark + "<span>" + (pet.kind === "egg" && pet.stage === 0 ? "破壳孵化！" : "迎来新阶段蜕变") + "</span></button>"
          : "") +
        '<div style="display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;">' +
          '<button type="button" class="cpn-btn-soft" id="cpn-pet-album">' + SVG.book + "<span>成长相册</span></button>" +
          (sp.hasHabitat ? '<button type="button" class="cpn-btn-soft" id="cpn-pet-habitat">' + SVG.leaf + "<span>专属栖息地</span></button>" : "") +
          '<button type="button" class="cpn-btn-soft" id="cpn-pet-forward">' + SVG.send + "<span>转发留念卡</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-pet-backpack">' + SVG.bag + "<span>留念入背包</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-pet-upload-btn">' + SVG.camera + "<span>上传换图</span></button>" +
          '<button type="button" class="cpn-btn-soft" id="cpn-pet-ai-redraw" ' + (_aiBusy ? "disabled" : "") + ">" + SVG.spark + "<span>AI 重绘模样</span></button>" +
          (pet.customImageUrl ? '<button type="button" class="cpn-btn-soft" id="cpn-pet-reset-img" style="color:#8A5A44;">恢复绘本原图</button>' : "") +
          '<input type="file" id="cpn-pet-upload-input" accept="image/*" style="display:none;" />' +
        "</div>" +
        '<div class="cpn-card"><div style="font-size:11.5px;font-weight:700;color:#6E5A49;margin-bottom:6px;">个体性格</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;">' + traitHtml + "</div></div>";

      return wrapSheet(pet.name + " · 小屋照顾", petBody);
    }

    if (_activeSheet === "album") {
      var aPet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; }) || (_houseState.pets && _houseState.pets[0]);
      if (!aPet) return "";
      var albumTabBar =
        '<div class="cpn-tabs">' +
          '<button type="button" class="cpn-tab ' + (_albumTab === "stages" ? "active" : "") + '" data-atab="stages">成长相册</button>' +
          '<button type="button" class="cpn-tab ' + (_albumTab === "photos" ? "active" : "") + '" data-atab="photos">生活照片</button>' +
        "</div>";
      var albumContent = "";
      if (_albumTab === "stages") {
        var progText = aPet.growthTarget
          ? ("下一阶段需成长 " + aPet.growthTarget.requiredGrowth + " · 已相处 " + aPet.growthTarget.elapsedDays + "/" + aPet.growthTarget.requiredDays + " 天")
          : "已达最高成长阶段";
        var portraitCard =
          '<div class="cpn-card" style="display:flex;align-items:center;gap:14px;margin-bottom:10px;background:linear-gradient(135deg,#FFFBF3,#F7EFE0);">' +
            '<div style="width:88px;height:88px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">' + renderPetVisual(aPet, DATA, "happy") + "</div>" +
            '<div style="flex:1;min-width:0;">' +
              '<div style="font-size:14px;font-weight:700;">' + esc(aPet.name) + ' · 第 ' + aPet.stage + ' 阶</div>' +
              '<div style="font-size:11.5px;color:#6E5A49;margin-top:4px;line-height:1.5;">' + esc(aPet.identity || aPet.kind) + (aPet.marking ? (" · " + esc(aPet.marking)) : "") + "</div>" +
              '<div style="font-size:11px;color:#8E755F;margin-top:4px;">' + esc(progText) + "</div>" +
            "</div>" +
          "</div>";
        var albumHtml = (aPet.album || []).slice().reverse().map(function (entry) {
          return (
            '<div class="cpn-card" style="margin-bottom:8px;">' +
              '<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700;"><span>第 ' + entry.stage + " 阶段 · " + esc(entry.label) + '</span><span style="font-size:11px;color:#8B7664;font-weight:500;">' + fmtTime(entry.recordedAt) + "</span></div>" +
              '<div style="font-size:12px;color:#5A4839;margin-top:4px;line-height:1.55;">' + esc(entry.note) + "</div>" +
            "</div>"
          );
        }).join("");
        albumContent = portraitCard + (albumHtml || '<div style="text-align:center;color:#8A7765;padding:18px 0;">暂无阶段记录</div>');
      } else {
        var photos = _houseState.photos || [];
        var photoCards = photos.map(function (ph) {
          var names = (ph.petSnapshots || []).map(function (ps) { return ps.name; }).join("、") || aPet.name;
          return (
            '<div class="cpn-card" style="margin-bottom:8px;">' +
              '<div style="position:relative;width:100%;aspect-ratio:3/2;border-radius:10px;overflow:hidden;margin-bottom:6px;background:url(\'' + esc(DATA.ASSETS.room) + '\') center 55%/cover no-repeat;display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px;">' +
                '<div style="transform:scale(0.85);">' + renderPetVisual(aPet, DATA, "happy") + "</div>" +
              "</div>" +
              '<div style="font-size:12.5px;font-weight:700;color:#463528;">' + esc(ph.caption) + "</div>" +
              '<div style="font-size:11px;color:#8A7562;margin-top:3px;display:flex;justify-content:space-between;"><span>出镜：' + esc(names) + "</span><span>" + fmtTime(ph.createdAt) + "</span></div>" +
            "</div>"
          );
        }).join("");
        albumContent =
          '<button type="button" class="cpn-btn-primary" id="cpn-album-snap-photo" style="width:100%;margin-bottom:10px;">' + SVG.camera + "<span>拍下此刻生活照</span></button>" +
          (photoCards || '<div style="text-align:center;color:#8A7765;padding:20px 0;font-size:12px;">还没有生活照，点上方按钮留住温暖片刻吧。</div>');
      }
      return wrapSheet(aPet.name + " · 一起长大的日子", albumContent, albumTabBar);
    }

    if (_activeSheet === "habitat") {
      var hPet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; });
      if (!hPet) return "";
      var hab = (_houseState.habitats && _houseState.habitats[hPet.id]) || { theme: "interior", decor: [] };
      var decorList = Array.isArray(hab.decor) ? hab.decor : [];
      if (_habSelectedIdx >= decorList.length) _habSelectedIdx = decorList.length - 1;
      var themeObj = DATA.HABITAT_THEMES.find(function (t) { return t.id === hab.theme; }) || DATA.HABITAT_THEMES[0];
      var toys = _houseState.toys || [];
      var decorDefMap = {};
      DATA.HABITAT_DECORS.forEach(function (d) { decorDefMap[d.id] = d; });

      var decorHtml = decorList.map(function (item, idx) {
        var isSel = idx === _habSelectedIdx;
        var inner = "";
        var label = "装饰";
        if (item.kind === "toy") {
          var tObj = toys.find(function (t) { return t.id === item.toyId; });
          label = tObj ? tObj.name : "玩具";
          inner = tObj ? renderToySvg(tObj.iconKey, tObj.color) : renderToySvg("yarn", "#C99A74");
        } else {
          var dObj = decorDefMap[item.kind];
          label = dObj ? dObj.label : item.kind;
          inner = dObj ? ('<img src="' + esc(dObj.asset) + '" style="width:100%;display:block;pointer-events:none;" />') : "";
        }
        var wPct = Math.round((item.scale || 1) * 23);
        return (
          '<button type="button" class="cpn-hab-decor' + (isSel ? " selected" : "") + '" data-hab-item="' + idx + '" style="left:' + Math.round((item.x || 0.5) * 100) + '%;top:' + Math.round((item.y || 0.65) * 100) + '%;width:' + wPct + '%;" title="' + esc(label) + '（拖动调整位置）">' +
            inner +
          "</button>"
        );
      }).join("");

      var selItem = _habSelectedIdx >= 0 ? decorList[_habSelectedIdx] : null;
      var addOptions = DATA.HABITAT_DECORS.map(function (d) {
        return '<option value="' + esc(d.id) + '">' + esc(d.label) + "</option>";
      }).concat(toys.map(function (t) {
        return '<option value="toy:' + esc(t.id) + '">玩具 · ' + esc(t.name) + "</option>";
      })).join("");

      var habBody =
        '<div class="cpn-hab-board" id="cpn-hab-board" style="background-image:url(\'' + esc(themeObj.asset) + '\');background-position:' + (hab.theme === "jungle" ? "center 64%" : "center") + ';">' +
          '<div style="position:absolute;left:22%;top:46%;transform:translate(-50%,-50%);pointer-events:none;">' + renderPetVisual(hPet, DATA, "idle") + "</div>" +
          decorHtml +
        "</div>" +
        '<div style="font-size:11px;color:#7C6856;margin-bottom:8px;">提示：在缸内直接拖动摆件可调整位置，最多可放 20 件（当前 ' + decorList.length + '/20）。</div>' +
        '<div style="display:flex;gap:8px;margin-bottom:10px;">' +
          DATA.HABITAT_THEMES.map(function (t) {
            return '<button type="button" class="' + (hab.theme === t.id ? "cpn-btn-primary" : "cpn-btn-soft") + '" data-hab-theme="' + esc(t.id) + '" style="flex:1;padding:7px 10px;font-size:12px;">' + esc(t.label) + "</button>";
          }).join("") +
        "</div>" +
        '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">' +
          '<select id="cpn-hab-add-sel" class="cpn-input" style="flex:1;padding:7px 10px;font-size:12px;">' + addOptions + "</select>" +
          '<button type="button" class="cpn-btn-primary" id="cpn-hab-add-btn" style="padding:8px 14px;font-size:12px;" ' + (decorList.length >= 20 ? "disabled" : "") + ">加入缸内</button>" +
        "</div>" +
        (selItem
          ? '<div class="cpn-card" style="display:flex;align-items:center;gap:10px;padding:9px 12px;">' +
              '<span style="font-size:12px;font-weight:700;white-space:nowrap;">大小</span>' +
              '<input type="range" id="cpn-hab-scale" min="0.5" max="1.5" step="0.05" value="' + (selItem.scale || 1) + '" style="flex:1;" />' +
              '<button type="button" class="cpn-btn-soft" id="cpn-hab-remove-btn" style="padding:5px 10px;font-size:11.5px;color:#A8463E;">移除此件</button>' +
            "</div>"
          : "");
      return wrapSheet(hPet.name + " · 专属栖息地", habBody);
    }

    if (_activeSheet === "credits") {
      var cr = DATA.CREDITS;
      var crBody =
        '<div class="cpn-card" style="line-height:1.7;font-size:12.5px;color:#4E3D30;">' +
          '<div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">' + esc(cr.licenseName) + "</div>" +
          "<div>" + esc(cr.summary) + "</div>" +
          '<div style="margin-top:8px;color:#745E4C;">' + esc(cr.artworkNote) + "</div>" +
          '<div style="margin-top:10px;font-size:11.5px;color:#8A7360;">原项目地址：' + esc(cr.repoUrl) + "</div>" +
        "</div>";
      return wrapSheet(cr.title, crBody);
    }

    // 默认「名册 · 志录」四标签抽屉
    var tabBar =
      '<div class="cpn-tabs">' +
        '<button type="button" class="cpn-tab ' + (_rosterTab === "pets" ? "active" : "") + '" data-rtab="pets">名册</button>' +
        '<button type="button" class="cpn-tab ' + (_rosterTab === "toys" ? "active" : "") + '" data-rtab="toys">藤篮</button>' +
        '<button type="button" class="cpn-tab ' + (_rosterTab === "notes" ? "active" : "") + '" data-rtab="notes">纸心</button>' +
        '<button type="button" class="cpn-tab ' + (_rosterTab === "logs" ? "active" : "") + '" data-rtab="logs">手记</button>' +
      "</div>";

    var contentHtml = "";
    if (_rosterTab === "pets") {
      var feedAllRow = (_houseState.pets || []).length
        ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
            '<span style="font-size:11.5px;color:#7A6554;">共 ' + _houseState.pets.length + ' 位宝宝 · 粮仓 ' + (_houseState.grains || 0) + ' 粒</span>' +
            '<button type="button" class="cpn-btn-primary" id="cpn-roster-feed-all" style="padding:6px 12px;font-size:12px;">给大家开饭</button>' +
          "</div>"
        : "";
      contentHtml = (_houseState.pets || []).length
        ? feedAllRow + _houseState.pets.map(function (p) {
            return (
              '<div class="cpn-card" style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">' +
                '<div style="flex:1;min-width:0;">' +
                  '<div style="font-size:13.5px;font-weight:700;">' + esc(p.name) + ' <span style="font-size:11px;color:#856F5C;font-weight:500;">· ' + esc(p.identity || p.kind) + " · 第" + p.stage + "阶</span></div>" +
                  '<div style="font-size:11.5px;color:#725E4D;margin-top:3px;">饱腹 ' + Math.round(p.liveSatiety) + " · 成长 " + p.growth + (p.marking ? (" · " + esc(p.marking)) : "") + "</div>" +
                "</div>" +
                '<button type="button" class="cpn-btn-soft" data-open-pet="' + esc(p.id) + '" style="padding:6px 10px;font-size:12px;">照顾</button>' +
              "</div>"
            );
          }).join("")
        : '<div style="text-align:center;color:#8A7765;padding:24px 0;font-size:12.5px;">小屋里还没有宝宝，点「照料 · 领养」接一只回家吧。</div>';
    } else if (_rosterTab === "toys") {
      contentHtml = (_houseState.toys || []).map(function (t) {
        return (
          '<div class="cpn-card" style="margin-bottom:8px;">' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              renderToySvg(t.iconKey, t.color) +
              '<div style="flex:1;min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;">' + esc(t.name) + ' <span style="font-size:11px;color:#86715F;font-weight:500;">· ' + esc(t.forms[t.form] || "") + "</span></div>" +
                '<div style="font-size:11.5px;color:#745F4E;margin-top:2px;line-height:1.45;">' + esc(t.origin) + "</div>" +
              "</div>" +
            "</div>" +
            '<div style="display:flex;gap:7px;margin-top:8px;">' +
              '<button type="button" class="cpn-btn-soft" data-toy-toggle="' + esc(t.id) + '" style="flex:1;padding:6px 8px;font-size:11.5px;">' + (t.placed ? "收回藤篮" : "摆进小屋") + "</button>" +
              '<button type="button" class="cpn-btn-soft" data-toy-form="' + esc(t.id) + '" style="flex:1;padding:6px 8px;font-size:11.5px;">换种姿态</button>' +
              '<button type="button" class="cpn-btn-soft" data-toy-bag="' + esc(t.id) + '" style="padding:6px 9px;font-size:11.5px;">' + SVG.bag + "</button>" +
            "</div>" +
          "</div>"
        );
      }).join("");
    } else if (_rosterTab === "notes") {
      var allNotes = _houseState.notes || [];
      var shownNotes = _notesFavOnly ? allNotes.filter(function (n) { return n.favorite; }) : allNotes;
      var filterRow =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<span style="font-size:11.5px;color:#7D6856;">共 ' + shownNotes.length + ' 条纸条</span>' +
          '<button type="button" class="cpn-btn-soft" id="cpn-notes-filter-fav" style="padding:5px 11px;font-size:11.5px;">' + (_notesFavOnly ? "查看全部纸条" : "只看收藏") + "</button>" +
        "</div>";
      contentHtml = filterRow + (shownNotes.length
        ? shownNotes.map(function (n) {
            var doodleImg = n.kind === "doodle"
              ? '<img src="' + esc(DATA.ASSETS.doodleHeart) + '" alt="手绘爱心" style="width:48px;height:48px;object-fit:contain;mix-blend-mode:multiply;margin-top:6px;display:block;" />'
              : "";
            return (
              '<div class="cpn-card" style="margin-bottom:8px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#86715E;">' +
                  "<span>" + esc(n.petName) + " · " + esc(DATA.NOTE_KINDS[n.kind] || "小纸条") + (n.isRead ? "" : " · 未读") + "</span>" +
                  '<div style="display:flex;gap:8px;align-items:center;">' +
                    '<button type="button" data-note-read="' + esc(n.id) + '" style="background:none;border:none;color:#8B7562;font-size:11px;cursor:pointer;font-family:inherit;">' + (n.isRead ? "标为未读" : "标为已读") + "</button>" +
                    '<button type="button" data-note-fav="' + esc(n.id) + '" style="background:none;border:none;color:' + (n.favorite ? "#C45B55" : "#9E8B7A") + ';font-size:11.5px;cursor:pointer;font-family:inherit;">' + (n.favorite ? "已收藏" : "收藏") + "</button>" +
                  "</div>" +
                "</div>" +
                '<div style="font-size:12.5px;color:#413328;margin-top:5px;line-height:1.6;">「' + esc(n.text) + "」</div>" +
                doodleImg +
                '<div style="font-size:10.5px;color:#9A8775;margin-top:4px;text-align:right;">' + fmtTime(n.createdAt) + "</div>" +
              "</div>"
            );
          }).join("")
        : '<div style="text-align:center;color:#8A7765;padding:24px 0;font-size:12.5px;">' + (_notesFavOnly ? "还没有收藏的纸条。" : "还没有收到纸心小纸条，多照料宝宝或请名士来屋里坐坐吧。") + "</div>");
    } else {
      var evHtml = (_houseState.events || []).slice(0, 12).map(function (e) {
        return '<div style="font-size:12px;color:#4E3E31;padding:5px 0;border-bottom:1px dashed #E5D8C5;display:flex;justify-content:space-between;gap:8px;"><span>' + esc(e.text) + '</span><span style="color:#968371;font-size:11px;white-space:nowrap;">' + fmtTime(e.createdAt) + "</span></div>";
      }).join("");
      var ledHtml = (_houseState.ledger || []).slice(0, 10).map(function (l) {
        var sign = l.amount > 0 ? ("+" + l.amount) : String(l.amount);
        return '<div style="font-size:11.5px;color:#6A5645;padding:4px 0;display:flex;justify-content:space-between;gap:8px;"><span>' + esc(l.note) + '</span><span style="font-weight:700;color:' + (l.amount > 0 ? "#4D8059" : "#9A5B47") + ';">' + sign + "粒</span></div>";
      }).join("");
      contentHtml =
        '<div class="cpn-card" style="margin-bottom:10px;"><div style="font-size:12px;font-weight:700;margin-bottom:4px;">照顾手记</div>' + (evHtml || '<div style="font-size:12px;color:#8A7765;">暂无照顾记录</div>') + "</div>" +
        '<div class="cpn-card"><div style="font-size:12px;font-weight:700;margin-bottom:4px;">粮仓收支与传讯换粮</div>' + (ledHtml || '<div style="font-size:12px;color:#8A7765;">暂无换粮记录</div>') + "</div>";
    }

    return wrapSheet("名册 · 志录", contentHtml, tabBar);
  }

  function wrapSheet(title, bodyHtml, extraTopHtml) {
    return (
      '<div class="cpn-sheet-mask" id="cpn-sheet-mask">' +
        '<div class="cpn-sheet">' +
          '<div class="cpn-sheet-hd">' +
            '<div style="font-size:14.5px;font-weight:700;color:#443326;">' + esc(title) + "</div>" +
            '<button type="button" class="cpn-icon-btn" id="cpn-sheet-close" style="width:30px;height:30px;border:1px solid #DFD0BA;background:rgba(255,253,249,0.85);color:#5A4638;">' + SVG.close + "</button>" +
          "</div>" +
          (extraTopHtml || "") +
          '<div class="cpn-sheet-bd">' + bodyHtml + "</div>" +
        "</div>" +
      "</div>"
    );
  }

  // ==================== 主渲染与事件绑定 ====================

  function render() {
    if (!_mounted || !global.document) return;
    var rootEl = global.document.getElementById(ROOT_ID);
    if (!rootEl) return;
    var DATA = global.CovePetNestData;
    if (!DATA || !_houseState) return;

    rootEl.innerHTML =
      renderStageHtml(DATA) +
      renderTopBarHtml() +
      renderBottomDockHtml() +
      renderSheetHtml(DATA) +
      '<div id="cpn-toast"></div>';

    bindEvents(rootEl);
  }

  function bindEvents(rootEl) {
    var SIM = global.CovePetNestSimEngine;
    var FWD = global.CovePetNestForwardEngine;

    var on = function (sel, fn) {
      var el = rootEl.querySelector(sel);
      if (el) el.addEventListener("click", fn);
    };

    on("#cpn-close-app", close);
    on("#cpn-open-visit", function () { _activeSheet = _activeSheet === "visit" ? null : "visit"; render(); });
    on("#cpn-open-credits", function () { _activeSheet = "credits"; render(); });
    on("#cpn-dock-care", function () { _activeSheet = _activeSheet === "care" ? null : "care"; render(); });
    on("#cpn-dock-roster", function () { _activeSheet = _activeSheet === "roster" ? null : "roster"; render(); });
    on("#cpn-open-basket", function () { _activeSheet = "roster"; _rosterTab = "toys"; render(); });
    on("#cpn-open-notes", async function () {
      _activeSheet = "roster";
      _rosterTab = "notes";
      // 标记未读纸条为已读
      if (_houseState && Array.isArray(_houseState.notes)) {
        for (var i = 0; i < _houseState.notes.length; i++) {
          if (!_houseState.notes[i].isRead) await SIM.flagNote(_currentOwnerId, _houseState.notes[i].id, { isRead: true });
        }
        await refreshHouse();
      } else {
        render();
      }
    });

    on("#cpn-empty-adopt", function () { _activeSheet = "adopt"; render(); });
    on("#cpn-empty-ai-adopt", function () { askCharToAdoptOrCare("adopt"); });

    // 点击遮罩关闭浮窗
    var mask = rootEl.querySelector("#cpn-sheet-mask");
    if (mask) {
      mask.addEventListener("click", function (e) {
        if (e.target === mask) { _activeSheet = null; render(); }
      });
    }
    on("#cpn-sheet-close", function () { _activeSheet = null; render(); });

    // 点击宠物
    rootEl.querySelectorAll("[data-pet-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        _selectedPetId = this.getAttribute("data-pet-id");
        _activeSheet = "pet";
        render();
      });
    });

    // 房间内摆放的玩具：支持自由拖拽移动 & 拖到宠物身上直接陪玩（对照原版 keepsakes.js）
    var sceneBox = rootEl.querySelector("#cpn-scene-box");
    rootEl.querySelectorAll("[data-placed-toy]").forEach(function (btn) {
      btn.addEventListener("pointerdown", function (ev) {
        if (!sceneBox) return;
        ev.preventDefault();
        var el = this;
        var tid = el.getAttribute("data-placed-toy");
        var startX = ev.clientX, startY = ev.clientY;
        var moved = false;
        var boxRect = sceneBox.getBoundingClientRect();
        var curX = parseFloat(el.style.left) / 100 || 0.5;
        var curY = parseFloat(el.style.top) / 100 || 0.72;
        el.classList.add("dragging");
        try { el.setPointerCapture(ev.pointerId); } catch (_) {}

        var onMove = function (me) {
          if (Math.hypot(me.clientX - startX, me.clientY - startY) > 6) moved = true;
          if (!moved) return;
          curX = Math.max(0.12, Math.min(0.88, (me.clientX - boxRect.left) / Math.max(1, boxRect.width)));
          curY = Math.max(0.45, Math.min(0.86, (me.clientY - boxRect.top) / Math.max(1, boxRect.height)));
          el.style.left = Math.round(curX * 100) + "%";
          el.style.top = Math.round(curY * 100) + "%";
        };

        var onUp = async function (ue) {
          el.classList.remove("dragging");
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", onUp);
          el.removeEventListener("pointercancel", onUp);
          try { el.releasePointerCapture(ue.pointerId); } catch (_) {}

          // 检测是否落到某只宠物身上
          var hitPetId = null;
          rootEl.querySelectorAll("[data-pet-id]").forEach(function (pNode) {
            var pr = pNode.getBoundingClientRect();
            if (ue.clientX >= pr.left && ue.clientX <= pr.right && ue.clientY >= pr.top && ue.clientY <= pr.bottom) {
              hitPetId = pNode.getAttribute("data-pet-id");
            }
          });

          if (hitPetId) {
            var prRes = await SIM.playWithToy(_currentOwnerId, tid, hitPetId);
            await refreshHouse();
            if (prRes && prRes.toy && prRes.pet) {
              triggerPetFrame(hitPetId, "play", 2600);
              showToast("「" + prRes.pet.name + "」开心地玩了会儿「" + prRes.toy.name + "」");
            }
            return;
          }
          if (moved) {
            await SIM.updateToy(_currentOwnerId, tid, { placed: true, x: curX, y: curY });
            await refreshHouse();
            return;
          }
          // 轻点未拖动：陪第一只宠物玩或切换姿态
          var firstPet = _houseState.pets && _houseState.pets[0];
          if (firstPet) {
            var r = await SIM.playWithToy(_currentOwnerId, tid, firstPet.id);
            await refreshHouse();
            if (r && r.toy) {
              triggerPetFrame(firstPet.id, "play", 2400);
              showToast("「" + firstPet.name + "」开心地拨弄了「" + r.toy.name + "」");
            }
          } else {
            var t = (_houseState.toys || []).find(function (x) { return x.id === tid; });
            if (t) {
              await SIM.updateToy(_currentOwnerId, tid, { form: t.form + 1 });
              await refreshHouse();
            }
          }
        };

        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      });
    });

    // 串门切换小屋
    rootEl.querySelectorAll("[data-switch-owner]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var oid = this.getAttribute("data-switch-owner");
        var cid = this.getAttribute("data-char-id");
        if (oid === "user") {
          await switchHouse("user", "我的主屋", null);
        } else {
          var cObj = _characters.find(function (c) { return c.idStr === cid; }) || null;
          await switchHouse(oid, (cObj ? cObj.name : "名士") + "的灵宠舍", cObj);
        }
      });
    });

    // 照料抽屉按钮
    on("#cpn-act-feed-all", async function () {
      var res = await SIM.feedAll(_currentOwnerId, { ownerName: _currentOwnerName });
      await refreshHouse();
      var fedCnt = res.results.filter(function (r) { return r.status === "fed"; }).length;
      if (fedCnt > 0) {
        _houseState.pets.forEach(function (p) { triggerPetFrame(p.id, "eat", 2500); });
        showToast("已喂食 " + fedCnt + " 只宝宝，剩余 " + res.grains + " 粒粮");
      } else if (res.results.some(function (r) { return r.status === "no_food"; })) {
        showToast("粮仓暂无粮食，去传讯聊聊天就能换粮");
      } else {
        showToast(_houseState.pets.length ? "大家现在都是饱饱的" : "小屋里还没有宝宝");
      }
      _activeSheet = null;
      render();
    });
    on("#cpn-act-open-adopt", function () { _activeSheet = "adopt"; render(); });
    on("#cpn-act-ai-care", function () { askCharToAdoptOrCare("care"); });
    on("#cpn-act-ai-adopt", function () { askCharToAdoptOrCare("adopt"); });
    on("#cpn-act-photo", async function () {
      if (!_houseState.pets.length) { showToast("先接一位宝宝回家再拍生活照吧"); return; }
      await SIM.saveLifePhoto(_currentOwnerId, _currentOwnerName + "里暖洋洋的片刻");
      await refreshHouse();
      _activeSheet = null;
      render();
      showToast("已拍下生活照并收进手记");
    });
    on("#cpn-act-forward-room", function () {
      if (FWD && typeof FWD.openForwardPicker === "function") {
        FWD.openForwardPicker(_houseState, _houseState.pets[0] || null);
      }
    });

    // 领养表单
    var customToggle = rootEl.querySelector("#cpn-adopt-custom-toggle");
    var customBox = rootEl.querySelector("#cpn-adopt-custom-box");
    if (customToggle && customBox) {
      customToggle.addEventListener("change", function () {
        customBox.style.display = this.checked ? "grid" : "none";
      });
    }
    var customImgDataUrl = "";
    var fileInput = rootEl.querySelector("#cpn-adopt-file");
    if (fileInput) {
      fileInput.addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () { customImgDataUrl = String(reader.result || ""); };
        reader.readAsDataURL(f);
      });
    }
    on("#cpn-adopt-submit", async function () {
      var kindEl = rootEl.querySelector("#cpn-adopt-kind");
      var nameEl = rootEl.querySelector("#cpn-adopt-name");
      var kind = kindEl ? kindEl.value : "cat";
      var name = nameEl ? nameEl.value.trim() : "";
      if (!name) { showToast("请先给宝宝起个名字"); return; }
      var useCustom = customToggle && customToggle.checked && kind !== "egg";
      var appearance = useCustom ? {
        coat: rootEl.querySelector("#cpn-adopt-coat").value,
        accessory: rootEl.querySelector("#cpn-adopt-acc").value,
        leftEye: rootEl.querySelector("#cpn-adopt-leye").value,
        rightEye: rootEl.querySelector("#cpn-adopt-reye").value,
      } : null;
      try {
        var res = await SIM.adoptPet(_currentOwnerId, {
          kind: kind,
          name: name,
          ownerName: _currentOwnerName,
          appearance: appearance,
          customImageUrl: customImgDataUrl,
        });
        _activeSheet = null;
        await refreshHouse();
        triggerPetFrame(res.pet.id, "happy", 3000);
        showToast(res.grantedInitialGrains ? ("欢迎「" + name + "」！已赠 " + res.grantedInitialGrains + " 粒初始粮") : ("「" + name + "」来到" + _currentOwnerName + "啦"));
      } catch (e) {
        showToast(e.message || "领养失败");
      }
    });

    // 单宠照顾按钮
    rootEl.querySelectorAll("[data-care-act]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var act = this.getAttribute("data-care-act");
        var res = await SIM.carePet(_currentOwnerId, _selectedPetId, act, { ownerName: _currentOwnerName });
        await refreshHouse();
        var DATA = global.CovePetNestData;
        var msg = (DATA.CARE_STATUS_LABELS && DATA.CARE_STATUS_LABELS[res.status]) || "照顾完成";
        if (res.status === "fed" || res.status === "played" || res.status === "comforted") {
          triggerPetFrame(_selectedPetId, act === "feed" ? "eat" : (act === "play" ? "play" : "comfort"), 2600);
        }
        showToast(msg);
      });
    });

    on("#cpn-pet-evolve", async function () {
      var res = await SIM.evolveOrHatchPet(_currentOwnerId, _selectedPetId, { ownerName: _currentOwnerName });
      await refreshHouse();
      if (res.evolved) {
        triggerPetFrame(_selectedPetId, "happy", 3400);
        showToast("蜕变成功！「" + res.pet.name + "」获得了「" + res.pet.marking + "」");
      }
    });
    on("#cpn-pet-album", function () { _activeSheet = "album"; render(); });
    on("#cpn-pet-habitat", function () { _activeSheet = "habitat"; render(); });
    on("#cpn-pet-forward", function () {
      var pet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; });
      if (FWD && typeof FWD.openForwardPicker === "function") FWD.openForwardPicker(_houseState, pet);
    });
    on("#cpn-pet-backpack", async function () {
      var pet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; });
      if (!pet) return;
      var petImg = await extractPetFrameDataUrl(pet, global.CovePetNestData, "happy");
      saveItemToBackpack({
        name: "灵宠留念 · " + pet.name,
        price: 0,
        merchant: _currentOwnerName,
        type: "纪念收藏",
        image: petImg || global.CovePetNestData.ASSETS.room,
        icon: "paw",
        description: pet.name + "（" + (pet.identity || pet.kind) + "，第" + pet.stage + "阶段" + (pet.marking ? "，" + pet.marking : "") + "）在" + _currentOwnerName + "的成长留念。",
      });
    });

    // 上传自定义专属模样（自动等比压缩 <=360px 持久化）
    var petUploadInput = rootEl.querySelector("#cpn-pet-upload-input");
    on("#cpn-pet-upload-btn", function () {
      if (petUploadInput) petUploadInput.click();
    });
    if (petUploadInput) {
      petUploadInput.addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var rawUrl = String(reader.result || "");
          var img = new Image();
          img.onload = async function () {
            try {
              var maxD = 360;
              var sc = Math.min(1, maxD / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
              var cvs = document.createElement("canvas");
              cvs.width = Math.max(1, Math.round((img.naturalWidth || 240) * sc));
              cvs.height = Math.max(1, Math.round((img.naturalHeight || 240) * sc));
              cvs.getContext("2d").drawImage(img, 0, 0, cvs.width, cvs.height);
              var dataUrl = cvs.toDataURL("image/png");
              await SIM.updatePetCustomImage(_currentOwnerId, _selectedPetId, dataUrl);
              await refreshHouse();
              showToast("已更换宝宝的专属模样");
            } catch (_) {
              await SIM.updatePetCustomImage(_currentOwnerId, _selectedPetId, rawUrl);
              await refreshHouse();
              showToast("已更换宝宝的专属模样");
            }
          };
          img.src = rawUrl;
        };
        reader.readAsDataURL(f);
      });
    }
    on("#cpn-pet-reset-img", async function () {
      await SIM.updatePetCustomImage(_currentOwnerId, _selectedPetId, "");
      await refreshHouse();
      showToast("已恢复同款绘本原图");
    });
    on("#cpn-pet-ai-redraw", async function () {
      var pet = (_houseState.pets || []).find(function (p) { return p.id === _selectedPetId; });
      if (!pet || _aiBusy) return;
      var hub = global.ImageGenHub;
      var hasCfg = hub && typeof hub.hasConfiguredAIImageAPI === "function" && hub.hasConfiguredAIImageAPI();
      if (!hub || typeof hub.generateImage !== "function") {
        showToast("未检测到生图模块，可使用「上传换图」");
        return;
      }
      if (!hasCfg) {
        showToast("请先在「设置 - 生图设置」配置 AI 生图，或直接使用「上传换图」");
        return;
      }
      _aiBusy = true;
      render();
      showToast("正在按绘本画风为「" + pet.name + "」重绘专属模样…");
      try {
        var DATA = global.CovePetNestData;
        var sp = DATA.SPECIES_MAP[pet.kind] || { label: pet.kind };
        var app = pet.appearance || {};
        var coatLbl = app.coat && DATA.APPEARANCE_CATALOG.coats[app.coat] ? DATA.APPEARANCE_CATALOG.coats[app.coat].label : "";
        var accLbl = app.accessory && app.accessory !== "none"
          ? ((DATA.APPEARANCE_CATALOG.accessories.find(function (a) { return a.value === app.accessory; }) || {}).label || "")
          : "";
        var prompt =
          "A single adorable chubby baby " + (pet.identity || sp.label) +
          (coatLbl ? (" with " + coatLbl + " fur/color") : "") +
          (accLbl ? (", wearing a cute " + accLbl) : "") +
          (pet.marking ? (", featuring subtle " + pet.marking) : "") +
          ", warm cozy picture-book watercolor plush illustration style, soft golden sunlight highlights, big glossy dark eyes, full-body centered on pure solid white background, no text, no frame";
        var url = await hub.generateImage(prompt, { width: 512, height: 512 });
        if (url) {
          await SIM.updatePetCustomImage(_currentOwnerId, _selectedPetId, url);
          await refreshHouse();
          showToast("AI 专属绘本模样已生成并换上");
        } else {
          showToast("生图未返回有效图片，请稍后再试");
        }
      } catch (e) {
        showToast("AI 重绘失败：" + String((e && e.message) || e).slice(0, 32));
      } finally {
        _aiBusy = false;
        render();
      }
    });

    // 成长相册双 Tab 切换与拍生活照
    rootEl.querySelectorAll("[data-atab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        _albumTab = this.getAttribute("data-atab");
        render();
      });
    });
    on("#cpn-album-snap-photo", async function () {
      if (!_houseState.pets.length) return;
      await SIM.saveLifePhoto(_currentOwnerId, _currentOwnerName + "里暖洋洋的片刻");
      await refreshHouse();
      showToast("已拍下生活照并存入相册");
    });

    // 爬宠栖息地自由布置（主题切换、添加最多20件、拖动坐标、滑块缩放、移除）
    rootEl.querySelectorAll("[data-hab-theme]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        await SIM.updateHabitat(_currentOwnerId, _selectedPetId, { theme: this.getAttribute("data-hab-theme") });
        await refreshHouse();
      });
    });
    on("#cpn-hab-add-btn", async function () {
      var sel = rootEl.querySelector("#cpn-hab-add-sel");
      if (!sel) return;
      var val = sel.value;
      var cur = (_houseState.habitats && _houseState.habitats[_selectedPetId]) || { theme: "interior", decor: [] };
      var list = (cur.decor || []).slice();
      if (list.length >= 20) { showToast("每个栖息地最多放置 20 件装饰"); return; }
      list.push(val.indexOf("toy:") === 0
        ? { kind: "toy", toyId: val.slice(4), x: 0.5, y: 0.65, scale: 1 }
        : { kind: val, toyId: "", x: 0.5, y: 0.65, scale: 1 });
      _habSelectedIdx = list.length - 1;
      await SIM.updateHabitat(_currentOwnerId, _selectedPetId, { decor: list });
      await refreshHouse();
    });
    var habScale = rootEl.querySelector("#cpn-hab-scale");
    if (habScale) {
      habScale.addEventListener("change", async function () {
        var cur = (_houseState.habitats && _houseState.habitats[_selectedPetId]) || { theme: "interior", decor: [] };
        var list = (cur.decor || []).slice();
        if (_habSelectedIdx >= 0 && list[_habSelectedIdx]) {
          list[_habSelectedIdx] = Object.assign({}, list[_habSelectedIdx], { scale: Number(this.value) || 1 });
          await SIM.updateHabitat(_currentOwnerId, _selectedPetId, { decor: list });
          await refreshHouse();
        }
      });
    }
    on("#cpn-hab-remove-btn", async function () {
      var cur = (_houseState.habitats && _houseState.habitats[_selectedPetId]) || { theme: "interior", decor: [] };
      var list = (cur.decor || []).slice();
      if (_habSelectedIdx >= 0 && _habSelectedIdx < list.length) {
        list.splice(_habSelectedIdx, 1);
        _habSelectedIdx = Math.min(_habSelectedIdx, list.length - 1);
        await SIM.updateHabitat(_currentOwnerId, _selectedPetId, { decor: list });
        await refreshHouse();
      }
    });
    var habBoard = rootEl.querySelector("#cpn-hab-board");
    rootEl.querySelectorAll("[data-hab-item]").forEach(function (btn) {
      btn.addEventListener("pointerdown", function (ev) {
        if (!habBoard) return;
        ev.preventDefault();
        var el = this;
        var idx = Number(el.getAttribute("data-hab-item"));
        var startX = ev.clientX, startY = ev.clientY;
        var moved = false;
        var br = habBoard.getBoundingClientRect();
        var nx = parseFloat(el.style.left) / 100 || 0.5;
        var ny = parseFloat(el.style.top) / 100 || 0.65;
        try { el.setPointerCapture(ev.pointerId); } catch (_) {}

        var onMove = function (me) {
          if (Math.hypot(me.clientX - startX, me.clientY - startY) > 4) moved = true;
          if (!moved) return;
          nx = Math.max(0.08, Math.min(0.92, (me.clientX - br.left) / Math.max(1, br.width)));
          ny = Math.max(0.14, Math.min(0.90, (me.clientY - br.top) / Math.max(1, br.height)));
          el.style.left = Math.round(nx * 100) + "%";
          el.style.top = Math.round(ny * 100) + "%";
        };
        var onUp = async function (ue) {
          el.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerup", onUp);
          el.removeEventListener("pointercancel", onUp);
          try { el.releasePointerCapture(ue.pointerId); } catch (_) {}
          _habSelectedIdx = idx;
          if (moved) {
            var cur = (_houseState.habitats && _houseState.habitats[_selectedPetId]) || { theme: "interior", decor: [] };
            var list = (cur.decor || []).slice();
            if (list[idx]) {
              list[idx] = Object.assign({}, list[idx], { x: nx, y: ny });
              await SIM.updateHabitat(_currentOwnerId, _selectedPetId, { decor: list });
              await refreshHouse();
              return;
            }
          }
          render();
        };
        el.addEventListener("pointermove", onMove);
        el.addEventListener("pointerup", onUp);
        el.addEventListener("pointercancel", onUp);
      });
    });

    // 名册内一键「给大家开饭」
    on("#cpn-roster-feed-all", async function () {
      var res = await SIM.feedAll(_currentOwnerId, { ownerName: _currentOwnerName });
      await refreshHouse();
      var fedCnt = res.results.filter(function (r) { return r.status === "fed"; }).length;
      if (fedCnt > 0) {
        _houseState.pets.forEach(function (p) { triggerPetFrame(p.id, "eat", 2500); });
        showToast("已喂食 " + fedCnt + " 只宝宝，剩余 " + res.grains + " 粒粮");
      } else if (res.results.some(function (r) { return r.status === "no_food"; })) {
        showToast("粮仓暂无粮食，去传讯聊聊天就能换粮");
      } else {
        showToast("大家现在都是饱饱的");
      }
    });

    // 名册标签切换
    rootEl.querySelectorAll("[data-rtab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        _rosterTab = this.getAttribute("data-rtab");
        render();
      });
    });
    rootEl.querySelectorAll("[data-open-pet]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        _selectedPetId = this.getAttribute("data-open-pet");
        _activeSheet = "pet";
        render();
      });
    });

    // 藤篮玩具控制
    rootEl.querySelectorAll("[data-toy-toggle]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var tid = this.getAttribute("data-toy-toggle");
        var t = (_houseState.toys || []).find(function (x) { return x.id === tid; });
        if (!t) return;
        await SIM.updateToy(_currentOwnerId, tid, { placed: !t.placed });
        await refreshHouse();
      });
    });
    rootEl.querySelectorAll("[data-toy-form]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var tid = this.getAttribute("data-toy-form");
        var t = (_houseState.toys || []).find(function (x) { return x.id === tid; });
        if (!t) return;
        await SIM.updateToy(_currentOwnerId, tid, { form: t.form + 1 });
        await refreshHouse();
      });
    });
    rootEl.querySelectorAll("[data-toy-bag]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tid = this.getAttribute("data-toy-bag");
        var t = (_houseState.toys || []).find(function (x) { return x.id === tid; });
        if (!t) return;
        saveItemToBackpack({
          name: "灵宠屋玩具 · " + t.name,
          price: 0,
          merchant: _currentOwnerName,
          type: "手作纪念",
          image: global.CovePetNestData.ASSETS.toyBasket,
          icon: "gift",
          description: t.origin,
        });
      });
    });

    // 纸条收藏、筛选与已读切换
    on("#cpn-notes-filter-fav", function () {
      _notesFavOnly = !_notesFavOnly;
      render();
    });
    rootEl.querySelectorAll("[data-note-read]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var nid = this.getAttribute("data-note-read");
        var n = (_houseState.notes || []).find(function (x) { return x.id === nid; });
        if (!n) return;
        await SIM.flagNote(_currentOwnerId, nid, { isRead: !n.isRead });
        await refreshHouse();
      });
    });
    rootEl.querySelectorAll("[data-note-fav]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var nid = this.getAttribute("data-note-fav");
        var n = (_houseState.notes || []).find(function (x) { return x.id === nid; });
        if (!n) return;
        await SIM.flagNote(_currentOwnerId, nid, { favorite: !n.favorite, isRead: true });
        await refreshHouse();
      });
    });
  }

  // ==================== 打开 / 关闭独立桌面 APP ====================

  async function open(opts) {
    if (!global.document || !global.document.body) return;
    injectStyles();
    var old = global.document.getElementById(ROOT_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var container = global.document.createElement("div");
    container.id = ROOT_ID;
    global.document.body.appendChild(container);
    _mounted = true;
    _activeSheet = null;

    var FWD = global.CovePetNestForwardEngine;
    if (FWD && typeof FWD.loadTargetCharacters === "function") {
      try { _characters = await FWD.loadTargetCharacters(); } catch (_) { _characters = []; }
    }

    if (opts && opts.charId) {
      var found = _characters.find(function (c) { return c.idStr === String(opts.charId); }) || null;
      _currentOwnerId = "char_" + String(opts.charId);
      _currentOwnerName = (found ? found.name : (opts.charName || "名士")) + "的灵宠舍";
      _currentCharObj = found;
    } else {
      _currentOwnerId = "user";
      _currentOwnerName = "我的主屋";
      _currentCharObj = null;
    }

    await refreshHouse();
  }

  function close() {
    _mounted = false;
    _activeSheet = null;
    var el = global.document && global.document.getElementById(ROOT_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  return {
    open: open,
    close: close,
  };
});

