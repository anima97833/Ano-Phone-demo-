/**
 * Milvus/cottage_stargaze_dome.js (v2.0)
 * 「广陵王府 · Star Walk 2 级全天域 360° 沉浸式天穹观星引擎」
 * 依赖：window.CottageWorld.StargazeCatalog（13 星座 + 6 深空星团星云 + 太阳/真实月相/七大行星黄道历算）
 * 核心能力：
 *   - 真实广陵北纬 32.4° 球面天穹投影 + 24 小时昼夜大气色温无缝演化 + 黄道虚线弧
 *   - 真实月相明暗面与月海、太阳日冕光芒、土星倾斜双金环、昴星团七钻蓝雾、猎户大星云粉紫柔雾
 *   - 360° 惯性拖拽 + 手机陀螺仪实景跟踪 + 优先级准星锁定 + 底部横向一键丝滑寻星导航条（自动调时升星）
 * 独立模块化引擎：零外部依赖，100% 离线 file:// 可用，零 Emoji。
 * 导出：window.CottageWorld.StargazeDome
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var DEG2RAD = Math.PI / 180;
  var LAT_RAD = 32.4 * DEG2RAD; // 广陵真实北纬 32.4°

  function getCatalog() {
    return CW.StargazeCatalog || {
      CONSTELLATIONS: [],
      DEEP_SKY_OBJECTS: [],
      computeSolarSystem: function () { return []; },
      sampleEclipticRing: function () { return []; }
    };
  }

  /* ==========================================================================
   * 1. 纯数学天球投影与优先级锁定内核（导出供单元测试验证）
   * ========================================================================== */
  function celestialToUnitVec(raDeg, decDeg, lstDeg) {
    var dec = decDeg * DEG2RAD;
    var H = (lstDeg - raDeg) * DEG2RAD;
    var sinAlt = Math.sin(LAT_RAD) * Math.sin(dec) + Math.cos(LAT_RAD) * Math.cos(dec) * Math.cos(H);
    sinAlt = Math.max(-1, Math.min(1, sinAlt));
    var alt = Math.asin(sinAlt);
    var cosAlt = Math.cos(alt);
    var az = 0;
    if (cosAlt > 0.0001) {
      var cosAz = (Math.sin(dec) - Math.sin(LAT_RAD) * sinAlt) / (Math.cos(LAT_RAD) * cosAlt);
      var sinAz = (-Math.cos(dec) * Math.sin(H)) / cosAlt;
      az = Math.atan2(sinAz, Math.max(-1, Math.min(1, cosAz)));
    }
    return {
      x: cosAlt * Math.sin(az),
      y: sinAlt,
      z: cosAlt * Math.cos(az),
      alt: alt,
      az: az
    };
  }

  function viewForwardVec(yaw, pitch) {
    var cp = Math.cos(pitch);
    return { x: cp * Math.sin(yaw), y: Math.sin(pitch), z: cp * Math.cos(yaw) };
  }

  function projectToScreen(u, yaw, pitch, w, h, focal) {
    var cy = Math.cos(-yaw), sy = Math.sin(-yaw);
    var rx = u.x * cy + u.z * sy;
    var rz = -u.x * sy + u.z * cy;
    var ry = u.y;
    var cp = Math.cos(-pitch), sp = Math.sin(-pitch);
    var camY = ry * cp - rz * sp;
    var camZ = ry * sp + rz * cp;
    var camX = rx;
    if (camZ <= 0.08) return null;
    return {
      x: w * 0.5 + (camX / camZ) * focal,
      y: h * 0.5 - (camY / camZ) * focal,
      depth: camZ
    };
  }

  // 优先级准星锁定：日月/行星 & 深空天体 (10°内优先) > 星座中心 (22°内)
  function findLockedTarget(yaw, pitch, lstDeg, solarBodies) {
    var cat = getCatalog();
    var fwd = viewForwardVec(yaw, pitch);

    var bestPoint = null;
    var bestPointDot = Math.cos(11 * DEG2RAD);
    var bodies = solarBodies || [];
    for (var b = 0; b < bodies.length; b++) {
      var bd = bodies[b];
      var ub = celestialToUnitVec(bd.ra, bd.dec, lstDeg);
      if (ub.y < -0.06) continue;
      var db = ub.x * fwd.x + ub.y * fwd.y + ub.z * fwd.z;
      if (db > bestPointDot) {
        bestPointDot = db;
        bestPoint = { type: "solar", item: bd };
      }
    }

    var dsos = cat.DEEP_SKY_OBJECTS || [];
    for (var d = 0; d < dsos.length; d++) {
      var ds = dsos[d];
      var ud = celestialToUnitVec(ds.ra, ds.dec, lstDeg);
      if (ud.y < -0.06) continue;
      var dd = ud.x * fwd.x + ud.y * fwd.y + ud.z * fwd.z;
      if (dd > bestPointDot) {
        bestPointDot = dd;
        bestPoint = { type: "dso", item: ds };
      }
    }
    if (bestPoint) return bestPoint;

    var bestCst = null;
    var bestCstDot = Math.cos(22 * DEG2RAD);
    var csts = cat.CONSTELLATIONS || [];
    for (var i = 0; i < csts.length; i++) {
      var c = csts[i];
      var uc = celestialToUnitVec(c.centerRa, c.centerDec, lstDeg);
      if (uc.y < -0.08) continue;
      var dc = uc.x * fwd.x + uc.y * fwd.y + uc.z * fwd.z;
      if (dc > bestCstDot) {
        bestCstDot = dc;
        bestCst = { type: "constellation", item: c };
      }
    }
    return bestCst;
  }

  /* ==========================================================================
   * 2. 天穹状态、背景星与快捷寻星列表
   * ========================================================================== */
  var FINDER_ITEMS = [
    { id: "big_dipper", label: "北斗" },
    { id: "orion", label: "猎户座" },
    { id: "auriga", label: "五车二" },
    { id: "bootes", label: "大角星" },
    { id: "cygnus", label: "天津四" },
    { id: "piscis_austrinus", label: "北落师门" },
    { id: "gemini", label: "双子座" },
    { id: "taurus", label: "金牛座" },
    { id: "m45", label: "昴星团" },
    { id: "m42", label: "猎户星云" },
    { id: "m31", label: "仙女座" },
    { id: "moon", label: "月亮" },
    { id: "sun", label: "太阳" },
    { id: "saturn", label: "土星" },
    { id: "jupiter", label: "木星" },
    { id: "venus", label: "金星" },
    { id: "mars", label: "火星" },
    { id: "mercury", label: "水星" },
    { id: "uranus", label: "天王星" },
    { id: "neptune", label: "海王星" }
  ];

  var domeState = {
    mounted: false,
    open: false,
    rafId: 0,
    yaw: 0.0,
    pitch: 0.62,
    slewTarget: null, // { yaw, pitch, lstDeg }
    velYaw: 0,
    velPitch: 0,
    lstDeg: 88,       // 默认冬夜恒星时（猎户、金牛、昴星团、御夫五车二、双子高悬）
    nameMode: "han",
    showAllLines: false,
    gyroEnabled: false,
    solarBodies: [],
    eclipticPts: []
  };

  var bgStars = [];
  (function initBgStars() {
    var s = 918273;
    function rng() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    var tints = ["#E8F1FF", "#FFFFFF", "#FFF2D6", "#D2E4FF", "#FFE1B8"];
    for (var i = 0; i < 780; i++) {
      bgStars.push({
        ra: rng() * 360,
        dec: Math.asin(rng() * 1.85 - 0.85) / DEG2RAD,
        size: 0.6 + Math.pow(rng(), 2.4) * 2.1,
        alpha: 0.35 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        twinkle: 1.4 + rng() * 2.8,
        tint: tints[Math.floor(rng() * tints.length)]
      });
    }
  })();

  var meteors = [];
  var overlayEl = null, skyCanvas = null, skyCtx = null;
  var loreCardEl = null, loreTitleEl = null, loreSubEl = null, loreBodyEl = null;
  var compassEl = null, timeSliderEl = null, timeLabelEl = null, gyroBtnEl = null;

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("cottageStargazeCss")) return;
    var st = document.createElement("style");
    st.id = "cottageStargazeCss";
    st.textContent = [
      ".sg-overlay{position:fixed;inset:0;z-index:95;background:#050A18;display:none;flex-direction:column;touch-action:none;user-select:none;-webkit-user-select:none;font-family:'PingFang SC','Noto Serif SC',serif;}",
      ".sg-overlay.show{display:flex;}",
      ".sg-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;}",
      ".sg-canvas:active{cursor:grabbing;}",
      ".sg-top{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:calc(12px + env(safe-area-inset-top)) 14px 8px;pointer-events:none;}",
      ".sg-pill{pointer-events:auto;border:1px solid rgba(196,218,248,0.28);background:rgba(10,18,36,0.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#E8F1FF;border-radius:999px;padding:5px 12px;font-size:11.5px;font-weight:600;cursor:pointer;letter-spacing:0.5px;white-space:nowrap;flex-shrink:0;}",
      ".sg-pill.active{background:rgba(216,174,94,0.88);color:#141210;border-color:rgba(242,208,136,0.9);}",
      ".sg-compass{pointer-events:none;color:rgba(218,232,255,0.86);font-size:11px;letter-spacing:1.2px;background:rgba(8,14,28,0.56);padding:5px 12px;border-radius:999px;border:1px solid rgba(180,206,245,0.2);}",
      ".sg-lore{position:absolute;left:50%;bottom:146px;transform:translateX(-50%);z-index:3;width:min(90vw,365px);background:rgba(10,17,34,0.80);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(226,188,112,0.44);border-radius:16px;padding:11px 14px;color:#F3EFE4;opacity:0;pointer-events:none;transition:opacity 0.25s ease;}",
      ".sg-lore.show{opacity:1;pointer-events:auto;}",
      ".sg-lore-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px;}",
      ".sg-lore-t{font-size:14.5px;font-weight:700;color:#F4D48E;letter-spacing:0.8px;}",
      ".sg-lore-s{font-size:10.5px;color:rgba(202,220,248,0.78);}",
      ".sg-lore-p{font-size:11.5px;line-height:1.62;color:rgba(238,242,250,0.9);}",
      ".sg-bottom{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:8px 12px calc(12px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:7px;background:linear-gradient(to top,rgba(4,8,18,0.9),rgba(4,8,18,0));pointer-events:none;}",
      ".sg-finder{pointer-events:auto;display:flex;gap:6px;overflow-x:auto;padding:2px 2px 4px;scrollbar-width:none;-webkit-overflow-scrolling:touch;}",
      ".sg-finder::-webkit-scrollbar{display:none;}",
      ".sg-slider-row{pointer-events:auto;display:flex;align-items:center;gap:10px;max-width:440px;width:100%;margin:0 auto;color:#D8E6FA;font-size:11px;}",
      ".sg-slider{flex:1;accent-color:#E2BA6C;cursor:pointer;}",
      ".sg-bar{pointer-events:auto;display:flex;justify-content:center;gap:7px;flex-wrap:wrap;}"
    ].join("");
    document.head.appendChild(st);
  }

  function formatAzimuthCompass(yawRad) {
    var deg = (((yawRad / DEG2RAD) % 360) + 360) % 360;
    var dirs = ["子正北", "丑东北", "卯正东", "辰东南", "午正南", "未西南", "酉正西", "戌西北"];
    return dirs[Math.round(deg / 45) % 8] + " · " + Math.round(deg) + "°";
  }

  function formatShichen24(deg) {
    var hrs = Math.floor((((deg % 360) + 360) % 360) / 15);
    var shichen = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
    return shichen[Math.floor(((hrs + 1) % 24) / 2)] + "时";
  }

  function lookupTargetCoords(targetId) {
    var cat = getCatalog();
    for (var b = 0; b < domeState.solarBodies.length; b++) {
      if (domeState.solarBodies[b].id === targetId) return { ra: domeState.solarBodies[b].ra, dec: domeState.solarBodies[b].dec };
    }
    for (var d = 0; d < cat.DEEP_SKY_OBJECTS.length; d++) {
      if (cat.DEEP_SKY_OBJECTS[d].id === targetId) return { ra: cat.DEEP_SKY_OBJECTS[d].ra, dec: cat.DEEP_SKY_OBJECTS[d].dec };
    }
    for (var c = 0; c < cat.CONSTELLATIONS.length; c++) {
      if (cat.CONSTELLATIONS[c].id === targetId) return { ra: cat.CONSTELLATIONS[c].centerRa, dec: cat.CONSTELLATIONS[c].centerDec };
    }
    return null;
  }

  function flyToTarget(targetId) {
    var coords = lookupTargetCoords(targetId);
    if (!coords) return false;
    var targetLst = domeState.lstDeg;
    var u = celestialToUnitVec(coords.ra, coords.dec, targetLst);
    // 若该天体此时落在地平线下方，自动将天球恒星时旋转至该天体高悬中天附近！
    if (u.y < 0.14) {
      targetLst = ((coords.ra + 12) % 360 + 360) % 360;
      u = celestialToUnitVec(coords.ra, coords.dec, targetLst);
    }
    domeState.slewTarget = {
      yaw: Math.atan2(u.x, u.z),
      pitch: Math.max(0.08, Math.min(1.42, Math.asin(Math.max(-1, Math.min(1, u.y))))),
      lstDeg: targetLst
    };
    domeState.velYaw = 0;
    domeState.velPitch = 0;
    return true;
  }

  function mountDom() {
    if (domeState.mounted || typeof document === "undefined" || !document.body) return;
    ensureStyles();
    var finderHtml = FINDER_ITEMS.map(function (it) {
      return '<button type="button" class="sg-pill" data-find="' + it.id + '">' + it.label + '</button>';
    }).join("");

    overlayEl = document.createElement("div");
    overlayEl.className = "sg-overlay";
    overlayEl.innerHTML = [
      '<canvas class="sg-canvas"></canvas>',
      '<div class="sg-top">',
      '  <button type="button" class="sg-pill" data-sg="close">‹ 返回书阁</button>',
      '  <div class="sg-compass" id="sgCompass">子正北 · 0°</div>',
      '  <button type="button" class="sg-pill" data-sg="gyro">实景陀螺仪</button>',
      '</div>',
      '<div class="sg-lore" id="sgLore">',
      '  <div class="sg-lore-h"><span class="sg-lore-t" id="sgLoreT"></span><span class="sg-lore-s" id="sgLoreS"></span></div>',
      '  <div class="sg-lore-p" id="sgLoreP"></div>',
      '</div>',
      '<div class="sg-bottom">',
      '  <div class="sg-finder" id="sgFinder">' + finderHtml + '</div>',
      '  <div class="sg-slider-row">',
      '    <span>24时星图</span>',
      '    <input type="range" class="sg-slider" id="sgTimeSlider" min="0" max="360" value="88">',
      '    <span id="sgTimeLabel" style="min-width:30px;text-align:right;">子时</span>',
      '  </div>',
      '  <div class="sg-bar">',
      '    <button type="button" class="sg-pill active" data-sg="name">星名：东汉星官</button>',
      '    <button type="button" class="sg-pill" data-sg="lines">星轨：准星感应</button>',
      '  </div>',
      '</div>'
    ].join("");
    document.body.appendChild(overlayEl);

    skyCanvas = overlayEl.querySelector(".sg-canvas");
    skyCtx = skyCanvas.getContext("2d");
    loreCardEl = overlayEl.querySelector("#sgLore");
    loreTitleEl = overlayEl.querySelector("#sgLoreT");
    loreSubEl = overlayEl.querySelector("#sgLoreS");
    loreBodyEl = overlayEl.querySelector("#sgLoreP");
    compassEl = overlayEl.querySelector("#sgCompass");
    timeSliderEl = overlayEl.querySelector("#sgTimeSlider");
    timeLabelEl = overlayEl.querySelector("#sgTimeLabel");
    gyroBtnEl = overlayEl.querySelector('[data-sg="gyro"]');

    var dragging = false, lastX = 0, lastY = 0;
    skyCanvas.addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      dragging = true;
      domeState.slewTarget = null;
      lastX = e.clientX; lastY = e.clientY;
      domeState.velYaw = 0; domeState.velPitch = 0;
    });
    skyCanvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      e.stopPropagation();
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      domeState.velYaw = -dx * 0.0048;
      domeState.velPitch = dy * 0.0044;
      domeState.yaw += domeState.velYaw;
      domeState.pitch = Math.max(-0.18, Math.min(1.48, domeState.pitch + domeState.velPitch));
    });
    function endDrag() { dragging = false; }
    skyCanvas.addEventListener("pointerup", endDrag);
    skyCanvas.addEventListener("pointercancel", endDrag);

    overlayEl.querySelector('[data-sg="close"]').onclick = function () { close(); };
    var nameBtn = overlayEl.querySelector('[data-sg="name"]');
    nameBtn.onclick = function () {
      domeState.nameMode = domeState.nameMode === "han" ? "west" : "han";
      nameBtn.textContent = domeState.nameMode === "han" ? "星名：东汉星官" : "星名：西洋星座";
    };
    var linesBtn = overlayEl.querySelector('[data-sg="lines"]');
    linesBtn.onclick = function () {
      domeState.showAllLines = !domeState.showAllLines;
      linesBtn.classList.toggle("active", domeState.showAllLines);
      linesBtn.textContent = domeState.showAllLines ? "星轨：全天常显" : "星轨：准星感应";
    };

    overlayEl.querySelectorAll("[data-find]").forEach(function (btn) {
      btn.onclick = function () {
        flyToTarget(btn.getAttribute("data-find"));
      };
    });

    timeSliderEl.oninput = function () {
      domeState.slewTarget = null;
      domeState.lstDeg = Number(timeSliderEl.value) || 0;
      timeLabelEl.textContent = formatShichen24(domeState.lstDeg);
    };

    function onDeviceOrientation(ev) {
      if (!domeState.gyroEnabled || !domeState.open) return;
      if (typeof ev.alpha === "number" && typeof ev.beta === "number") {
        domeState.slewTarget = null;
        domeState.yaw = (-ev.alpha) * DEG2RAD;
        domeState.pitch = Math.max(-0.18, Math.min(1.48, (ev.beta - 60) * DEG2RAD));
      }
    }
    gyroBtnEl.onclick = function () {
      if (domeState.gyroEnabled) {
        domeState.gyroEnabled = false;
        gyroBtnEl.classList.remove("active");
        gyroBtnEl.textContent = "实景陀螺仪";
        global.removeEventListener("deviceorientation", onDeviceOrientation);
        return;
      }
      if (typeof global.DeviceOrientationEvent === "undefined") {
        gyroBtnEl.textContent = "拖拽观星中";
        return;
      }
      if (typeof global.DeviceOrientationEvent.requestPermission === "function") {
        global.DeviceOrientationEvent.requestPermission().then(function (res) {
          if (res === "granted") {
            domeState.gyroEnabled = true;
            gyroBtnEl.classList.add("active");
            gyroBtnEl.textContent = "陀螺仪：开";
            global.addEventListener("deviceorientation", onDeviceOrientation);
          }
        }).catch(function () { gyroBtnEl.textContent = "拖拽观星中"; });
      } else {
        domeState.gyroEnabled = true;
        gyroBtnEl.classList.add("active");
        gyroBtnEl.textContent = "陀螺仪：开";
        global.addEventListener("deviceorientation", onDeviceOrientation);
      }
    };

    domeState.mounted = true;
  }

  function resizeSkyCanvas() {
    if (!skyCanvas) return;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = global.innerWidth || 390;
    var h = global.innerHeight || 844;
    if (skyCanvas.width !== Math.floor(w * dpr) || skyCanvas.height !== Math.floor(h * dpr)) {
      skyCanvas.width = Math.floor(w * dpr);
      skyCanvas.height = Math.floor(h * dpr);
    }
  }

  function shortestAngleDelta(from, to) {
    var diff = ((to - from + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return diff;
  }

  function drawSkyBackground(ctx, w, h, sunAltDeg) {
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    if (sunAltDeg > 6) {
      // 澄澈晴昼蔚蓝天穹
      bg.addColorStop(0, "#1D4D8C");
      bg.addColorStop(0.55, "#427EC0");
      bg.addColorStop(1, "#8CBCE2");
    } else if (sunAltDeg > -8) {
      // 晨昏丹霞紫金霞光
      bg.addColorStop(0, "#131D3E");
      bg.addColorStop(0.55, "#3E3864");
      bg.addColorStop(0.85, "#A45B56");
      bg.addColorStop(1, "#DC9B6E");
    } else {
      // 深邃广陵墨蓝星海
      bg.addColorStop(0, "#040814");
      bg.addColorStop(0.58, "#0A1530");
      bg.addColorStop(0.88, "#162647");
      bg.addColorStop(1, "#1D2C4A");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  function drawMoonBody(ctx, x, y, r, phase) {
    // 柔和月晕
    var halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.4);
    halo.addColorStop(0, "rgba(255, 250, 232, 0.45)");
    halo.addColorStop(1, "rgba(200, 220, 255, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();

    // 暗面底圆
    ctx.fillStyle = "rgba(38, 46, 68, 0.85)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();

    // 真实月相亮面绘制（0=新月, 0.25=上弦, 0.5=满月, 0.75=下弦）
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    var waxing = phase <= 0.5;
    var k = Math.cos(phase * Math.PI * 2); // 1 -> -1 -> 1
    ctx.fillStyle = "#F8F3E4";
    ctx.beginPath();
    ctx.arc(x, y, r, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : -Math.PI / 2, false);
    ctx.ellipse(x, y, Math.abs(k) * r, r, 0, waxing ? Math.PI / 2 : -Math.PI / 2, waxing ? -Math.PI / 2 : Math.PI / 2, (waxing ? k < 0 : k > 0));
    ctx.closePath();
    ctx.fill();

    // 柔和月海纹理暗斑
    ctx.fillStyle = "rgba(150, 146, 134, 0.22)";
    ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.18, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.22, y + r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function renderFrame(ts) {
    if (!domeState.open) return;
    domeState.rafId = global.requestAnimationFrame(renderFrame);
    resizeSkyCanvas();
    if (!skyCtx || !skyCanvas) return;

    var t = (ts || 0) * 0.001;
    var w = skyCanvas.width, h = skyCanvas.height;
    var focal = Math.min(w, h) * 0.88;
    var cat = getCatalog();

    // 丝滑寻星缓动飞镜
    if (domeState.slewTarget) {
      var stg = domeState.slewTarget;
      var dyaw = shortestAngleDelta(domeState.yaw, stg.yaw);
      var dpitch = stg.pitch - domeState.pitch;
      var dlst = ((stg.lstDeg - domeState.lstDeg + 540) % 360) - 180;
      domeState.yaw += dyaw * 0.14;
      domeState.pitch += dpitch * 0.14;
      domeState.lstDeg = (domeState.lstDeg + dlst * 0.14 + 360) % 360;
      if (timeSliderEl) timeSliderEl.value = String(Math.round(domeState.lstDeg));
      if (timeLabelEl) timeLabelEl.textContent = formatShichen24(domeState.lstDeg);
      if (Math.abs(dyaw) < 0.004 && Math.abs(dpitch) < 0.004 && Math.abs(dlst) < 0.3) {
        domeState.slewTarget = null;
      }
    } else if (!domeState.gyroEnabled) {
      domeState.yaw += domeState.velYaw;
      domeState.pitch = Math.max(-0.18, Math.min(1.48, domeState.pitch + domeState.velPitch));
      domeState.velYaw *= 0.92;
      domeState.velPitch *= 0.92;
    }

    // 计算太阳高度决定昼夜大气色温
    var sunBody = domeState.solarBodies[0];
    var sunAltDeg = -30;
    if (sunBody) {
      var uSun = celestialToUnitVec(sunBody.ra, sunBody.dec, domeState.lstDeg);
      sunAltDeg = uSun.alt / DEG2RAD;
    }
    var nightVis = sunAltDeg > 6 ? 0.32 : (sunAltDeg > -8 ? 0.68 : 1.0);

    // 1. 昼夜天穹背景
    drawSkyBackground(skyCtx, w, h, sunAltDeg);

    // 2. 倾斜银河带（夜间显）
    if (nightVis > 0.45) {
      for (var mw = 0; mw < 14; mw++) {
        var uM = celestialToUnitVec((mw * 25 + 210) % 360, Math.sin(mw * 0.45) * 58, domeState.lstDeg);
        var pM = projectToScreen(uM, domeState.yaw, domeState.pitch, w, h, focal);
        if (!pM) continue;
        var rM = focal * 0.28;
        var grd = skyCtx.createRadialGradient(pM.x, pM.y, 4, pM.x, pM.y, rM);
        grd.addColorStop(0, "rgba(148, 178, 232, " + (0.09 * nightVis).toFixed(3) + ")");
        grd.addColorStop(1, "rgba(10, 18, 38, 0)");
        skyCtx.fillStyle = grd;
        skyCtx.beginPath(); skyCtx.arc(pM.x, pM.y, rM, 0, Math.PI * 2); skyCtx.fill();
      }
    }

    // 3. 淡金色黄道虚线弧（Ecliptic）
    if (domeState.eclipticPts.length > 1) {
      skyCtx.save();
      skyCtx.strokeStyle = "rgba(232, 198, 128, 0.22)";
      skyCtx.setLineDash([6, 8]);
      skyCtx.lineWidth = 1.1;
      skyCtx.beginPath();
      var started = false;
      for (var ep = 0; ep < domeState.eclipticPts.length; ep++) {
        var ue = celestialToUnitVec(domeState.eclipticPts[ep].ra, domeState.eclipticPts[ep].dec, domeState.lstDeg);
        var pe = ue.y > -0.05 ? projectToScreen(ue, domeState.yaw, domeState.pitch, w, h, focal) : null;
        if (!pe) { started = false; continue; }
        if (!started) { skyCtx.moveTo(pe.x, pe.y); started = true; }
        else skyCtx.lineTo(pe.x, pe.y);
      }
      skyCtx.stroke();
      skyCtx.restore();
    }

    // 4. 背景闪烁微星
    for (var i = 0; i < bgStars.length; i++) {
      var st = bgStars[i];
      var u = celestialToUnitVec(st.ra, st.dec, domeState.lstDeg);
      if (u.y < -0.02) continue;
      var p = projectToScreen(u, domeState.yaw, domeState.pitch, w, h, focal);
      if (!p || p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) continue;
      var tw = 0.65 + 0.35 * Math.sin(t * st.twinkle + st.phase);
      skyCtx.globalAlpha = st.alpha * tw * nightVis;
      skyCtx.fillStyle = st.tint;
      skyCtx.beginPath(); skyCtx.arc(p.x, p.y, st.size, 0, Math.PI * 2); skyCtx.fill();
    }
    skyCtx.globalAlpha = 1;

    // 5. 夜间偶发流星
    if (nightVis > 0.7 && Math.random() < 0.008 && meteors.length < 2) {
      meteors.push({ x: Math.random() * w * 0.8 + w * 0.1, y: Math.random() * h * 0.45 + h * 0.05, vx: (Math.random() > 0.5 ? 1 : -1) * w * 0.018, vy: h * 0.011, life: 1.0 });
    }
    for (var mi = meteors.length - 1; mi >= 0; mi--) {
      var mt = meteors[mi];
      mt.x += mt.vx; mt.y += mt.vy; mt.life -= 0.032;
      if (mt.life <= 0) { meteors.splice(mi, 1); continue; }
      var mg = skyCtx.createLinearGradient(mt.x, mt.y, mt.x - mt.vx * 6, mt.y - mt.vy * 6);
      mg.addColorStop(0, "rgba(255,250,235," + mt.life.toFixed(2) + ")");
      mg.addColorStop(1, "rgba(180,210,255,0)");
      skyCtx.strokeStyle = mg; skyCtx.lineWidth = 2;
      skyCtx.beginPath(); skyCtx.moveTo(mt.x, mt.y); skyCtx.lineTo(mt.x - mt.vx * 6, mt.y - mt.vy * 6); skyCtx.stroke();
    }

    // 6. 锁定判定
    var locked = findLockedTarget(domeState.yaw, domeState.pitch, domeState.lstDeg, domeState.solarBodies);

    // 7. 渲染 6 大深空星团与星云（昴星团 M45、猎户大星云 M42、仙女座 M31 等）
    var dsos = cat.DEEP_SKY_OBJECTS || [];
    for (var d = 0; d < dsos.length; d++) {
      var ds = dsos[d];
      var ud = celestialToUnitVec(ds.ra, ds.dec, domeState.lstDeg);
      if (ud.y < -0.03) continue;
      var pd = projectToScreen(ud, domeState.yaw, domeState.pitch, w, h, focal);
      if (!pd) continue;
      var isLockD = locked && locked.type === "dso" && locked.item.id === ds.id;
      var radD = ds.radiusPx * (isLockD ? 1.25 : 1.0);

      skyCtx.save();
      if (ds.type === "galaxy") {
        skyCtx.translate(pd.x, pd.y);
        skyCtx.rotate(-0.52);
        skyCtx.scale(1.8, 0.62);
        var gg = skyCtx.createRadialGradient(0, 0, 2, 0, 0, radD);
        gg.addColorStop(0, "rgba(255, 246, 224, 0.85)");
        gg.addColorStop(0.45, ds.tint);
        gg.addColorStop(1, "rgba(20, 30, 60, 0)");
        skyCtx.fillStyle = gg;
        skyCtx.beginPath(); skyCtx.arc(0, 0, radD, 0, Math.PI * 2); skyCtx.fill();
      } else {
        var ng = skyCtx.createRadialGradient(pd.x, pd.y, 2, pd.x, pd.y, radD);
        ng.addColorStop(0, ds.tint);
        if (ds.tint2) ng.addColorStop(0.55, ds.tint2);
        ng.addColorStop(1, "rgba(10, 20, 45, 0)");
        skyCtx.fillStyle = ng;
        skyCtx.beginPath(); skyCtx.arc(pd.x, pd.y, radD, 0, Math.PI * 2); skyCtx.fill();

        if (ds.type === "cluster") {
          // 昴星团七姊妹细钻星点
          var offsets = [[-8, -5], [-2, -9], [5, -4], [0, 1], [8, 4], [-6, 6], [2, 9]];
          skyCtx.fillStyle = "#EBF6FF";
          for (var cl = 0; cl < offsets.length; cl++) {
            skyCtx.beginPath();
            skyCtx.arc(pd.x + offsets[cl][0], pd.y + offsets[cl][1], cl < 3 ? 2.4 : 1.7, 0, Math.PI * 2);
            skyCtx.fill();
          }
        }
      }
      if (isLockD || domeState.showAllLines) {
        skyCtx.fillStyle = isLockD ? "#F8DCA0" : "rgba(182, 220, 255, 0.78)";
        skyCtx.font = (isLockD ? "bold 13px" : "11px") + " 'PingFang SC', serif";
        skyCtx.fillText(domeState.nameMode === "han" ? ds.hanName : ds.westName, pd.x + radD * 0.7, pd.y - 6);
      }
      skyCtx.restore();
    }

    // 8. 渲染 13 大星座连线与主星
    var csts = cat.CONSTELLATIONS || [];
    for (var ci = 0; ci < csts.length; ci++) {
      var cst = csts[ci];
      var isLockC = locked && locked.type === "constellation" && locked.item.id === cst.id;
      var targetRev = isLockC ? 1.0 : (domeState.showAllLines ? 0.42 : 0.08);
      cst.reveal += (targetRev - cst.reveal) * 0.1;

      var pts = [];
      for (var si = 0; si < cst.stars.length; si++) {
        var us = celestialToUnitVec(cst.stars[si].ra, cst.stars[si].dec, domeState.lstDeg);
        pts.push(us.y > -0.05 ? projectToScreen(us, domeState.yaw, domeState.pitch, w, h, focal) : null);
      }

      if (cst.reveal > 0.03) {
        skyCtx.save();
        skyCtx.strokeStyle = isLockC ? "rgba(244, 212, 138, " + (0.88 * cst.reveal).toFixed(3) + ")" : "rgba(164, 202, 248, " + (0.52 * cst.reveal).toFixed(3) + ")";
        skyCtx.lineWidth = isLockC ? 2.2 : 1.25;
        for (var ei = 0; ei < cst.edges.length; ei++) {
          var eA = pts[cst.edges[ei][0]], eB = pts[cst.edges[ei][1]];
          if (!eA || !eB) continue;
          skyCtx.beginPath(); skyCtx.moveTo(eA.x, eA.y); skyCtx.lineTo(eB.x, eB.y); skyCtx.stroke();
        }
        skyCtx.restore();
      }

      for (var sj = 0; sj < cst.stars.length; sj++) {
        var sp = pts[sj];
        if (!sp) continue;
        var stInfo = cst.stars[sj];
        var rad = Math.max(2.4, 5.8 - stInfo.mag * 0.72) * (isLockC ? 1.18 : 1.0);
        var glow = skyCtx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, rad * 3.4);
        glow.addColorStop(0, stInfo.tint || "#FFFFFF");
        glow.addColorStop(0.35, isLockC ? "rgba(246, 218, 152, 0.55)" : "rgba(195, 224, 255, 0.35)");
        glow.addColorStop(1, "rgba(20, 40, 80, 0)");
        skyCtx.fillStyle = glow;
        skyCtx.beginPath(); skyCtx.arc(sp.x, sp.y, rad * 3.4, 0, Math.PI * 2); skyCtx.fill();

        skyCtx.fillStyle = "#FFFFFF";
        skyCtx.beginPath(); skyCtx.arc(sp.x, sp.y, rad * 0.65, 0, Math.PI * 2); skyCtx.fill();

        if ((isLockC && sj < 3) || stInfo.mag < 1.3) {
          skyCtx.fillStyle = isLockC ? "rgba(248, 228, 180, 0.94)" : "rgba(210, 228, 250, 0.72)";
          skyCtx.font = "11.5px 'PingFang SC', serif";
          skyCtx.fillText(stInfo.name, sp.x + rad + 5, sp.y + 4);
        }
      }

      var uc = celestialToUnitVec(cst.centerRa, cst.centerDec, domeState.lstDeg);
      var pc = uc.y > -0.02 ? projectToScreen(uc, domeState.yaw, domeState.pitch, w, h, focal) : null;
      if (pc && (isLockC || domeState.showAllLines)) {
        skyCtx.fillStyle = isLockC ? "#F8DCA0" : "rgba(186, 212, 246, 0.74)";
        skyCtx.font = (isLockC ? "bold 15px" : "12.5px") + " 'PingFang SC', serif";
        skyCtx.textAlign = "center";
        skyCtx.fillText(domeState.nameMode === "han" ? cst.hanName : cst.westName, pc.x, pc.y - 16);
        skyCtx.textAlign = "left";
      }
    }

    // 9. 渲染太阳、真实月相月亮与七大行星（含土星光环）
    for (var sb = 0; sb < domeState.solarBodies.length; sb++) {
      var bd = domeState.solarBodies[sb];
      var ub = celestialToUnitVec(bd.ra, bd.dec, domeState.lstDeg);
      if (ub.y < -0.05) continue;
      var pb = projectToScreen(ub, domeState.yaw, domeState.pitch, w, h, focal);
      if (!pb) continue;
      var isLockS = locked && locked.type === "solar" && locked.item.id === bd.id;

      if (bd.kind === "sun") {
        var sg = skyCtx.createRadialGradient(pb.x, pb.y, 4, pb.x, pb.y, 68);
        sg.addColorStop(0, "#FFFDF2");
        sg.addColorStop(0.25, "rgba(255, 224, 132, 0.92)");
        sg.addColorStop(0.6, "rgba(255, 174, 78, 0.28)");
        sg.addColorStop(1, "rgba(255, 160, 60, 0)");
        skyCtx.fillStyle = sg;
        skyCtx.beginPath(); skyCtx.arc(pb.x, pb.y, 68, 0, Math.PI * 2); skyCtx.fill();
        skyCtx.fillStyle = "#FFF9DC";
        skyCtx.beginPath(); skyCtx.arc(pb.x, pb.y, 15, 0, Math.PI * 2); skyCtx.fill();
      } else if (bd.kind === "moon") {
        drawMoonBody(skyCtx, pb.x, pb.y, 14, bd.phase || 0.5);
      } else {
        // 七大行星
        var pr = bd.rPx * (isLockS ? 1.25 : 1.0);
        if (bd.hasRing) {
          skyCtx.save();
          skyCtx.translate(pb.x, pb.y);
          skyCtx.rotate(-0.38);
          skyCtx.strokeStyle = "rgba(240, 218, 164, 0.85)";
          skyCtx.lineWidth = 2.6;
          skyCtx.beginPath(); skyCtx.ellipse(0, 0, pr * 2.3, pr * 0.72, 0, 0, Math.PI * 2); skyCtx.stroke();
          skyCtx.restore();
        }
        var pg = skyCtx.createRadialGradient(pb.x, pb.y, 1, pb.x, pb.y, pr * 2.8);
        pg.addColorStop(0, bd.color);
        pg.addColorStop(1, "rgba(20, 30, 60, 0)");
        skyCtx.fillStyle = pg;
        skyCtx.beginPath(); skyCtx.arc(pb.x, pb.y, pr * 2.8, 0, Math.PI * 2); skyCtx.fill();
        skyCtx.fillStyle = bd.color;
        skyCtx.beginPath(); skyCtx.arc(pb.x, pb.y, pr, 0, Math.PI * 2); skyCtx.fill();
      }

      skyCtx.fillStyle = isLockS ? "#FFE49E" : "rgba(244, 232, 198, 0.88)";
      skyCtx.font = (isLockS ? "bold 13.5px" : "11.5px") + " 'PingFang SC', serif";
      skyCtx.fillText(domeState.nameMode === "han" ? bd.hanName : bd.westName, pb.x + bd.rPx + 8, pb.y + 4);
    }

    // 10. 中央雅致准星环
    skyCtx.strokeStyle = locked ? "rgba(244, 212, 138, 0.75)" : "rgba(188, 214, 248, 0.30)";
    skyCtx.lineWidth = 1.3;
    skyCtx.beginPath(); skyCtx.arc(w * 0.5, h * 0.5, 22, 0, Math.PI * 2); skyCtx.stroke();

    // 11. 地平线剪影
    var horizP = projectToScreen(viewForwardVec(domeState.yaw, 0), domeState.yaw, domeState.pitch, w, h, focal);
    if (horizP && horizP.y < h + 40) {
      skyCtx.fillStyle = "rgba(4, 7, 16, 0.88)";
      skyCtx.fillRect(0, horizP.y, w, h - horizP.y + 40);
      skyCtx.strokeStyle = "rgba(142, 174, 224, 0.24)";
      skyCtx.beginPath(); skyCtx.moveTo(0, horizP.y); skyCtx.lineTo(w, horizP.y); skyCtx.stroke();
    }

    if (compassEl) compassEl.textContent = formatAzimuthCompass(domeState.yaw);
    if (loreCardEl) {
      if (locked && locked.item) {
        loreTitleEl.textContent = locked.item.hanName;
        loreSubEl.textContent = locked.item.westName;
        loreBodyEl.textContent = locked.item.lore;
        loreCardEl.classList.add("show");
      } else {
        loreCardEl.classList.remove("show");
      }
    }
  }

  function refreshEphemeris(dateObj) {
    var cat = getCatalog();
    domeState.solarBodies = cat.computeSolarSystem(dateObj || new Date());
    domeState.eclipticPts = cat.sampleEclipticRing(72);
  }

  function open() {
    refreshEphemeris(new Date());
    mountDom();
    if (!overlayEl) return;
    domeState.open = true;
    flyToTarget("orion");
    overlayEl.classList.add("show");
    if (typeof global.requestAnimationFrame === "function") {
      domeState.rafId = global.requestAnimationFrame(renderFrame);
    }
  }

  function close() {
    domeState.open = false;
    if (domeState.rafId && typeof global.cancelAnimationFrame === "function") {
      global.cancelAnimationFrame(domeState.rafId);
      domeState.rafId = 0;
    }
    if (overlayEl) overlayEl.classList.remove("show");
  }

  CW.StargazeDome = {
    open: open,
    close: close,
    flyToTarget: flyToTarget,
    refreshEphemeris: refreshEphemeris,
    isOpen: function () { return domeState.open; },
    celestialToUnitVec: celestialToUnitVec,
    findLockedTarget: findLockedTarget
  };
})(typeof window !== "undefined" ? window : globalThis);
