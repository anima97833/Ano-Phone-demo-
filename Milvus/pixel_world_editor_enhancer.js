(function (global, factory) {
  var api = factory(global);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.PixelWorldEditorEnhancer = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STYLE_ID = "milvus-pw-enhancer-style";
  var RECENT_COLORS_KEY = "celadon_recent_colors_v1";

  // ===================== 1. 颜色数学工具 & 帧动画采样 =====================
  function hsvToHex(h, s, v) {
    var hue = ((Number(h) % 360) + 360) % 360;
    var sat = Math.max(0, Math.min(1, Number(s)));
    var val = Math.max(0, Math.min(1, Number(v)));
    var c = val * sat;
    var x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    var m = val - c;
    var r = 0, g = 0, b = 0;
    if (hue < 60) { r = c; g = x; }
    else if (hue < 120) { r = x; g = c; }
    else if (hue < 180) { g = c; b = x; }
    else if (hue < 240) { g = x; b = c; }
    else if (hue < 300) { r = x; b = c; }
    else { r = c; b = x; }
    var toHex = function (n) {
      var hx = Math.round((n + m) * 255).toString(16);
      return hx.length === 1 ? "0" + hx : hx;
    };
    return "#" + toHex(r) + toHex(g) + toHex(b);
  }

  function hexToHsv(hex) {
    var s = String(hex || "#4a6b5d").replace("#", "").trim();
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (s.length !== 6) return { h: 155, s: 0.35, v: 0.55 };
    var r = parseInt(s.slice(0, 2), 16) / 255;
    var g = parseInt(s.slice(2, 4), 16) / 255;
    var b = parseInt(s.slice(4, 6), 16) / 255;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var d = max - min;
    var h = 0;
    if (d > 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return { h: h, s: max === 0 ? 0 : d / max, v: max };
  }

  function getWorldItemFramePixels(item, tick) {
    if (!item) return null;
    if (Array.isArray(item.frames) && item.frames.length > 1) {
      var fps = Math.max(1, Math.min(12, Number(item.fps) || 4));
      var step = Math.max(1, Math.round(60 / fps));
      var idx = Math.floor((Number(tick) || 0) / step) % item.frames.length;
      if (Array.isArray(item.frames[idx])) return item.frames[idx];
    }
    return item.pixels || (Array.isArray(item.frames) && item.frames[0]) || null;
  }

  function loadRecentColors() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(RECENT_COLORS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.slice(0, 8) : [];
    } catch (_) {
      return [];
    }
  }

  function pushRecentColor(hex) {
    if (!hex || typeof hex !== "string") return;
    var clean = hex.toLowerCase();
    var list = loadRecentColors().filter(function (c) { return c !== clean; });
    list.unshift(clean);
    try {
      if (global.localStorage) global.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(list.slice(0, 8)));
    } catch (_) {}
  }

  // ===================== 2. 统一青瓷宣纸风样式注入 =====================
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".pwe-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: nowrap; }",
      ".pwe-label { font-size: 11px; font-weight: 700; color: #5c4334; white-space: nowrap; flex-shrink: 0; }",
      ".pwe-select {",
      "  flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 26px 0 9px;",
      "  border: 2px solid #9c7b62; border-radius: 6px; background: #fffaf0; color: #3a241b;",
      "  font-size: 11.5px; font-weight: 700; outline: none; cursor: pointer;",
      "}",
      ".pwe-slider-wrap { flex: 1 1 auto; display: flex; align-items: center; gap: 8px; min-width: 0; }",
      ".pwe-slider { flex: 1 1 auto; accent-color: #547c6e; height: 6px; cursor: pointer; }",
      ".pwe-badge { font-size: 11px; font-weight: 800; color: #2f5c50; background: #e1f0ea; border: 1px solid #9dc1b4; border-radius: 999px; padding: 1px 7px; white-space: nowrap; }",
      ".pwe-desc { font-size: 11px; color: #6e5544; background: #f8f0df; border: 1px dashed #d0bca0; border-radius: 6px; padding: 5px 8px; margin-bottom: 8px; line-height: 1.45; }",
      ".pwe-anim-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 6px 8px; border-radius: 8px; background: #f3ead7; border: 1.5px solid #c5b094; margin-bottom: 8px; }",
      ".pwe-mini-btn { padding: 3px 7px; border-radius: 5px; border: 1.5px solid #9c7b62; background: #fffaf0; color: #3d251e; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; }",
      ".pwe-mini-btn.active { background: #547c6e; border-color: #3b5d51; color: #ffffff; }",
      ".pwe-mini-btn.danger { border-color: #c86d60; background: #fff4f2; color: #b24234; }",
      ".pwe-mini-btn:disabled { opacity: 0.45; cursor: not-allowed; }",
      ".pwe-wheel-btn { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; border: 1.5px solid #6b4534; background: #fffaf0; color: #3d251e; font-size: 11px; font-weight: 700; cursor: pointer; }",
      ".pwe-wheel-dot { width: 12px; height: 12px; border-radius: 50%; border: 1px solid #3d251e; display: inline-block; }",
      ".pwe-mask { position: fixed; inset: 0; z-index: 9950; background: rgba(20, 14, 12, 0.56); display: flex; align-items: center; justify-content: center; padding: 14px; }",
      ".pwe-dialog { width: 100%; max-width: 310px; background: #faf2e3; border: 2.5px solid #6b4534; border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.35); padding: 14px; color: #3d251e; }",
      ".pwe-dialog-hd { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; font-size: 13.5px; font-weight: 800; }",
      ".pwe-dialog-ft { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }",
      ".pwe-wheel-canvas { display: block; margin: 0 auto 10px; border-radius: 50%; border: 2px solid #6b4534; touch-action: none; cursor: crosshair; }",
      ".pwe-recent-row { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 8px; }",
      ".pwe-recent-sw { width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid #5c4334; cursor: pointer; }",
      ".pwe-frame-strip { display: flex; gap: 6px; overflow-x: auto; padding: 4px 2px 6px; margin-bottom: 8px; scrollbar-width: thin; }",
      ".pwe-frame-card { position: relative; flex: 0 0 auto; width: 46px; padding: 4px 3px 3px; border-radius: 7px; border: 2px solid #bda68a; background: #fffaf0; display: flex; flex-direction: column; align-items: center; gap: 2px; cursor: pointer; }",
      ".pwe-frame-card.active { border-color: #547c6e; background: #e8f5ef; box-shadow: 0 2px 0 #3b5d51; }",
      ".pwe-frame-card canvas { width: 32px; height: 32px; image-rendering: pixelated; background: #f3ead7; border: 1px solid #d5c1a4; border-radius: 3px; }",
      ".pwe-frame-card .f-idx { font-size: 10px; font-weight: 800; color: #5c4334; line-height: 1; }",
      ".pwe-frame-add { flex: 0 0 auto; width: 46px; min-height: 54px; border-radius: 7px; border: 2px dashed #9c7b62; background: #f8f0df; color: #5c4334; font-size: 18px; font-weight: 900; display: flex; align-items: center; justify-content: center; cursor: pointer; }",
      ".pwe-frame-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  // ===================== 3. 防误删二次确认弹框（兼容对象参数与位置参数） =====================
  function confirmDelete(titleOrOpts, desc, onConfirm) {
    var titleText = "确认删除";
    var descText = "删除后无法撤回，确认继续吗？";
    var okLabel = "确认删除";
    var cancelLabel = "再想想";
    var cb = onConfirm;

    if (titleOrOpts && typeof titleOrOpts === "object") {
      titleText = String(titleOrOpts.title || titleText);
      descText = String(titleOrOpts.message || titleOrOpts.desc || descText);
      okLabel = String(titleOrOpts.confirmLabel || okLabel);
      cancelLabel = String(titleOrOpts.cancelLabel || cancelLabel);
      cb = typeof titleOrOpts.onConfirm === "function" ? titleOrOpts.onConfirm : cb;
    } else {
      if (titleOrOpts) titleText = String(titleOrOpts);
      if (desc) descText = String(desc);
    }

    if (typeof document === "undefined") {
      if (typeof cb === "function") cb();
      return;
    }
    ensureStyles();
    var mask = document.createElement("div");
    mask.className = "pwe-mask";
    mask.innerHTML = [
      '<div class="pwe-dialog">',
      '  <div class="pwe-dialog-hd"><span>' + titleText + "</span></div>",
      '  <div style="font-size:12px;line-height:1.55;color:#5c4334;">' + descText + "</div>",
      '  <div class="pwe-dialog-ft">',
      '    <button type="button" class="pwe-mini-btn" data-act="cancel">' + cancelLabel + "</button>",
      '    <button type="button" class="pwe-mini-btn danger" data-act="ok">' + okLabel + "</button>",
      "  </div>",
      "</div>"
    ].join("");
    mask.addEventListener("click", function (ev) {
      if (ev.target === mask || ev.target.closest("[data-act='cancel']")) {
        mask.remove();
        return;
      }
      if (ev.target.closest("[data-act='ok']")) {
        mask.remove();
        if (typeof cb === "function") cb();
      }
    });
    document.body.appendChild(mask);
  }

  // ===================== 4. 纯 Canvas 2D HSV 调色轮盘弹窗 =====================
  function openColorWheelModal(initialHex, onSelect) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var hsv = hexToHsv(initialHex || "#547c6e");
    var curHex = hsvToHex(hsv.h, hsv.s, hsv.v);
    var SIZE = 160;
    var R = SIZE / 2;

    var mask = document.createElement("div");
    mask.className = "pwe-mask";
    mask.innerHTML = [
      '<div class="pwe-dialog">',
      '  <div class="pwe-dialog-hd">',
      '    <span>自由调色轮盘</span>',
      '    <span style="display:inline-flex;align-items:center;gap:6px;">',
      '      <span class="pwe-wheel-dot" data-preview="1" style="width:18px;height:18px;background:' + curHex + ';"></span>',
      '      <span data-hex="1" style="font-family:monospace;font-size:11.5px;">' + curHex.toUpperCase() + "</span>",
      "    </span>",
      "  </div>",
      '  <canvas class="pwe-wheel-canvas" width="' + SIZE + '" height="' + SIZE + '"></canvas>',
      '  <div class="pwe-row">',
      '    <span class="pwe-label">明度</span>',
      '    <input type="range" class="pwe-slider" data-val="1" min="0.15" max="1" step="0.01" value="' + hsv.v.toFixed(2) + '" />',
      "  </div>",
      '  <div class="pwe-recent-row" data-recent="1"></div>',
      '  <div class="pwe-dialog-ft">',
      '    <button type="button" class="pwe-mini-btn" data-act="cancel">取消</button>',
      '    <button type="button" class="pwe-mini-btn active" data-act="apply">使用此色</button>',
      "  </div>",
      "</div>"
    ].join("");

    var canvas = mask.querySelector("canvas");
    var ctx = canvas.getContext("2d");
    var previewEl = mask.querySelector("[data-preview]");
    var hexEl = mask.querySelector("[data-hex]");
    var valSlider = mask.querySelector("[data-val]");
    var recentWrap = mask.querySelector("[data-recent]");

    function drawWheel() {
      var img = ctx.createImageData(SIZE, SIZE);
      var data = img.data;
      for (var y = 0; y < SIZE; y++) {
        for (var x = 0; x < SIZE; x++) {
          var dx = x - R;
          var dy = y - R;
          var dist = Math.sqrt(dx * dx + dy * dy);
          var idx = (y * SIZE + x) * 4;
          if (dist > R) {
            data[idx + 3] = 0;
            continue;
          }
          var sat = Math.min(1, dist / R);
          var ang = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (ang < 0) ang += 360;
          var hx = hsvToHex(ang, sat, hsv.v);
          data[idx] = parseInt(hx.slice(1, 3), 16);
          data[idx + 1] = parseInt(hx.slice(3, 5), 16);
          data[idx + 2] = parseInt(hx.slice(5, 7), 16);
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // 绘制当前选中十字指示环
      var rad = (hsv.h * Math.PI) / 180;
      var px = R + Math.cos(rad) * hsv.s * (R - 3);
      var py = R + Math.sin(rad) * hsv.s * (R - 3);
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.strokeStyle = "#3d251e";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function syncPreview() {
      curHex = hsvToHex(hsv.h, hsv.s, hsv.v);
      if (previewEl) previewEl.style.background = curHex;
      if (hexEl) hexEl.textContent = curHex.toUpperCase();
    }

    function pickAt(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      var dx = ((clientX - rect.left) / rect.width) * SIZE - R;
      var dy = ((clientY - rect.top) / rect.height) * SIZE - R;
      var dist = Math.min(R, Math.sqrt(dx * dx + dy * dy));
      var ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (ang < 0) ang += 360;
      hsv.h = ang;
      hsv.s = dist / R;
      syncPreview();
      drawWheel();
    }

    var dragging = false;
    canvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      dragging = true;
      pickAt(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      e.preventDefault();
      pickAt(e.clientX, e.clientY);
    });
    var endDrag = function () { dragging = false; };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    valSlider.addEventListener("input", function () {
      hsv.v = Number(valSlider.value) || 0.85;
      syncPreview();
      drawWheel();
    });

    loadRecentColors().forEach(function (rc) {
      var sw = document.createElement("button");
      sw.type = "button";
      sw.className = "pwe-recent-sw";
      sw.style.background = rc;
      sw.title = rc;
      sw.addEventListener("click", function () {
        hsv = hexToHsv(rc);
        valSlider.value = hsv.v.toFixed(2);
        syncPreview();
        drawWheel();
      });
      recentWrap.appendChild(sw);
    });

    mask.addEventListener("click", function (ev) {
      if (ev.target === mask || ev.target.closest("[data-act='cancel']")) {
        mask.remove();
        return;
      }
      if (ev.target.closest("[data-act='apply']")) {
        pushRecentColor(curHex);
        mask.remove();
        if (typeof onSelect === "function") onSelect(curHex);
      }
    });

    drawWheel();
    document.body.appendChild(mask);
  }

  // ===================== 5. 紧凑面板渲染器（下拉横条 / 尺寸滑块 / 帧动画条） =====================
  function renderExploreDropdown(container, landmarks, activeId, onPick) {
    ensureStyles();
    var row = document.createElement("div");
    row.className = "pwe-row";
    var lbl = document.createElement("span");
    lbl.className = "pwe-label";
    lbl.textContent = "快速前往";
    var sel = document.createElement("select");
    sel.className = "pwe-select";
    var defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = "选择江南景致（下拉跳转）...";
    sel.appendChild(defOpt);
    (landmarks || []).forEach(function (lm) {
      var opt = document.createElement("option");
      opt.value = lm.id;
      opt.textContent = String(lm.name || "").replace(/[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF]+/g, "").trim();
      if (lm.id === activeId) opt.selected = true;
      sel.appendChild(opt);
    });
    row.appendChild(lbl);
    row.appendChild(sel);
    container.appendChild(row);

    var descBox = document.createElement("div");
    descBox.className = "pwe-desc";
    var curLm = (landmarks || []).find(function (l) { return l.id === activeId; });
    descBox.textContent = curLm ? curLm.desc : "轻点地图自由漫游，点击重檐画阁进工坊，点击名士聊实景；营造模式可直接按住建筑拖拽挪动。";
    container.appendChild(descBox);

    sel.addEventListener("change", function () {
      var found = (landmarks || []).find(function (l) { return l.id === sel.value; });
      if (found) {
        descBox.textContent = found.desc || "";
        if (typeof onPick === "function") onPick(found);
      }
    });
  }

  function renderBuildCompactControls(container, opts) {
    ensureStyles();
    var o = opts || {};

    // 1. 建筑尺寸滑块
    var sizeRow = document.createElement("div");
    sizeRow.className = "pwe-row";
    var sLbl = document.createElement("span");
    sLbl.className = "pwe-label";
    sLbl.textContent = "建筑尺寸";
    var sWrap = document.createElement("div");
    sWrap.className = "pwe-slider-wrap";
    var slider = document.createElement("input");
    slider.type = "range";
    slider.className = "pwe-slider";
    slider.min = "0.5";
    slider.max = "2.5";
    slider.step = "0.25";
    slider.value = String(o.scale || 1.0);
    var badge = document.createElement("span");
    badge.className = "pwe-badge";
    badge.textContent = Number(o.scale || 1.0).toFixed(2).replace(/\.00$/, "") + "x";
    slider.addEventListener("input", function () {
      var v = Number(slider.value) || 1.0;
      badge.textContent = v.toFixed(2).replace(/\.00$/, "") + "x";
      if (typeof o.onScaleChange === "function") o.onScaleChange(v);
    });
    sWrap.appendChild(slider);
    sWrap.appendChild(badge);
    sizeRow.appendChild(sLbl);
    sizeRow.appendChild(sWrap);
    container.appendChild(sizeRow);

    // 2. 全部分类下拉横条
    var catRow = document.createElement("div");
    catRow.className = "pwe-row";
    var cLbl = document.createElement("span");
    cLbl.className = "pwe-label";
    cLbl.textContent = "建筑分类";
    var sel = document.createElement("select");
    sel.className = "pwe-select";
    (o.categories || []).forEach(function (cat) {
      var opt = document.createElement("option");
      opt.value = cat.id;
      opt.textContent = cat.label;
      if (cat.id === o.activeCategory) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", function () {
      if (typeof o.onCategoryChange === "function") o.onCategoryChange(sel.value);
    });
    catRow.appendChild(cLbl);
    catRow.appendChild(sel);
    container.appendChild(catRow);
  }

  function renderAnimControlBar(container, opts) {
    ensureStyles();
    var o = opts || {};
    var total = Math.max(1, Number(o.totalFrames) || 1);
    var cur = Math.max(0, Math.min(total - 1, Number(o.curFrameIdx) || 0));
    var fps = Number(o.fps) || 4;

    var bar = document.createElement("div");
    bar.className = "pwe-anim-bar";

    var addBtn = function (label, cls, disabled, fn) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pwe-mini-btn" + (cls ? (" " + cls) : "");
      b.textContent = label;
      b.disabled = Boolean(disabled);
      b.addEventListener("click", fn);
      bar.appendChild(b);
      return b;
    };

    addBtn("<", "", cur <= 0, function () { o.onSelectFrame && o.onSelectFrame(cur - 1); });
    var info = document.createElement("span");
    info.style.cssText = "font-size:11px;font-weight:800;color:#3d251e;padding:0 4px;";
    info.textContent = "帧 " + (cur + 1) + "/" + total;
    bar.appendChild(info);
    addBtn(">", "", cur >= total - 1, function () { o.onSelectFrame && o.onSelectFrame(cur + 1); });

    addBtn("+复制帧", "", total >= 12, function () { o.onDuplicateFrame && o.onDuplicateFrame(); });
    addBtn("+空白帧", "", total >= 12, function () { o.onAddBlankFrame && o.onAddBlankFrame(); });
    addBtn("删帧", "danger", total <= 1, function () { o.onDeleteFrame && o.onDeleteFrame(); });
    addBtn("洋葱皮", o.onionSkin ? "active" : "", false, function () { o.onToggleOnion && o.onToggleOnion(); });
    addBtn(fps + "FPS", "", false, function () { o.onCycleFps && o.onCycleFps(); });
    addBtn(o.animPlaying ? "暂停" : "播放", o.animPlaying ? "active" : "", total <= 1, function () { o.onTogglePlay && o.onTogglePlay(); });

    container.appendChild(bar);
  }

  function renderAnimPanel(container, opts) {
    ensureStyles();
    var o = opts || {};
    var frames = Array.isArray(o.frames) && o.frames.length ? o.frames : [];
    var total = Math.max(1, frames.length);
    var cur = Math.max(0, Math.min(total - 1, Number(o.curFrameIdx) || 0));
    var fps = Math.max(1, Math.min(12, Number(o.fps) || 4));
    var draftSize = Number(o.draftSize) || 16;

    // 1. 帧率滑块行（精简直观）
    var fpsRow = document.createElement("div");
    fpsRow.className = "pwe-row";
    var fLbl = document.createElement("span");
    fLbl.className = "pwe-label";
    fLbl.textContent = "动画帧率";
    var fWrap = document.createElement("div");
    fWrap.className = "pwe-slider-wrap";
    var fSlider = document.createElement("input");
    fSlider.type = "range";
    fSlider.className = "pwe-slider";
    fSlider.min = "1";
    fSlider.max = "12";
    fSlider.step = "1";
    fSlider.value = String(fps);
    var fBadge = document.createElement("span");
    fBadge.className = "pwe-badge";
    fBadge.textContent = fps + " FPS";
    fSlider.addEventListener("input", function () {
      var v = Math.max(1, Math.min(12, Number(fSlider.value) || 4));
      fBadge.textContent = v + " FPS";
      if (typeof o.onFpsChange === "function") o.onFpsChange(v);
    });
    fWrap.appendChild(fSlider);
    fWrap.appendChild(fBadge);
    fpsRow.appendChild(fLbl);
    fpsRow.appendChild(fWrap);
    container.appendChild(fpsRow);

    // 2. 横向可视化帧序列缩略条（点击直切帧，末尾 + 快速复制帧）
    var strip = document.createElement("div");
    strip.className = "pwe-frame-strip";
    frames.forEach(function (fr, idx) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "pwe-frame-card" + (idx === cur ? " active" : "");
      var cvs = document.createElement("canvas");
      cvs.width = 32;
      cvs.height = 32;
      var cctx = cvs.getContext("2d");
      if (cctx && Array.isArray(fr)) {
        var s = Math.round(Math.sqrt(fr.length)) || draftSize;
        var cell = 32 / s;
        for (var y = 0; y < s; y++) {
          for (var x = 0; x < s; x++) {
            var col = fr[y * s + x];
            if (col) {
              cctx.fillStyle = col;
              cctx.fillRect(x * cell, y * cell, cell + 0.2, cell + 0.2);
            }
          }
        }
      }
      var idxLbl = document.createElement("span");
      idxLbl.className = "f-idx";
      idxLbl.textContent = "第" + (idx + 1) + "帧";
      card.appendChild(cvs);
      card.appendChild(idxLbl);
      card.addEventListener("click", function () {
        if (typeof o.onSelectFrame === "function") o.onSelectFrame(idx);
      });
      strip.appendChild(card);
    });

    if (total < 12) {
      var addCard = document.createElement("button");
      addCard.type = "button";
      addCard.className = "pwe-frame-add";
      addCard.title = "复制当前帧为新帧";
      addCard.textContent = "+";
      addCard.addEventListener("click", function () {
        if (typeof o.onDuplicateFrame === "function") o.onDuplicateFrame();
      });
      strip.appendChild(addCard);
    }
    container.appendChild(strip);

    // 3. 精简 4 键操作条（播放 / 空白帧 / 洋葱皮 / 删帧）
    var actRow = document.createElement("div");
    actRow.className = "pwe-frame-actions";
    var mkBtn = function (label, cls, disabled, fn) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pwe-mini-btn" + (cls ? (" " + cls) : "");
      b.textContent = label;
      b.disabled = Boolean(disabled);
      b.addEventListener("click", fn);
      actRow.appendChild(b);
    };
    mkBtn(o.animPlaying ? "暂停预览" : "播放预览", o.animPlaying ? "active" : "", total <= 1, function () {
      if (typeof o.onTogglePlay === "function") o.onTogglePlay();
    });
    mkBtn("+空白帧", "", total >= 12, function () {
      if (typeof o.onAddBlankFrame === "function") o.onAddBlankFrame();
    });
    mkBtn(o.onionSkin ? "洋葱皮:开" : "洋葱皮:关", o.onionSkin ? "active" : "", false, function () {
      if (typeof o.onToggleOnion === "function") o.onToggleOnion();
    });
    mkBtn("删当前帧", "danger", total <= 1, function () {
      if (typeof o.onDeleteFrame === "function") o.onDeleteFrame();
    });
    container.appendChild(actRow);
  }

  return {
    hsvToHex: hsvToHex,
    hexToHsv: hexToHsv,
    getWorldItemFramePixels: getWorldItemFramePixels,
    confirmDelete: confirmDelete,
    openColorWheelModal: openColorWheelModal,
    renderExploreDropdown: renderExploreDropdown,
    renderBuildCompactControls: renderBuildCompactControls,
    renderAnimControlBar: renderAnimControlBar,
    renderAnimPanel: renderAnimPanel
  };
});

