/**
 * Milvus/cottage_stargaze_dome.js (v1.0)
 * 「广陵王府 · Star Walk 2 级 360° 沉浸式天穹观星引擎」
 * 真实广陵纬度 (32.4°N) 球面天球投影：800 颗分级闪烁恒星 + 银河星云带 + 偶发流星 + 8 大东汉星官/星座动态连线
 * 支持：单指 360° 惯性拖拽、手机陀螺仪实景跟踪、视角锁定逐段点亮星轨、戌→寅时辰星图推移、东汉/西洋星名切换。
 * 独立模块化引擎：零外部依赖，100% 离线 file:// 可用，零 Emoji。
 * 导出：window.CottageWorld.StargazeDome
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var DEG2RAD = Math.PI / 180;
  var LAT_RAD = 32.4 * DEG2RAD; // 广陵（扬州）真实北纬 32.4°

  /* ==========================================================================
   * 1. 八大东汉星官 / 经典星座数据（赤经 RA 0~360°, 赤纬 Dec -45~+85°）
   * ========================================================================== */
  var CONSTELLATIONS = [
    {
      id: "big_dipper",
      hanName: "北斗七星",
      westName: "大熊座 · Ursa Major",
      lore: "天枢、天璇、天玑、天权为魁，玉衡、开阳、摇光为杓。斗柄绕北极而行，指东天下皆春，指西天下皆秋。",
      stars: [
        { name: "天枢", ra: 165.9, dec: 61.7, mag: 1.8 },
        { name: "天璇", ra: 165.4, dec: 56.4, mag: 2.3 },
        { name: "天玑", ra: 178.4, dec: 53.7, mag: 2.4 },
        { name: "天权", ra: 183.9, dec: 57.0, mag: 3.3 },
        { name: "玉衡", ra: 193.5, dec: 56.0, mag: 1.7 },
        { name: "开阳", ra: 200.9, dec: 54.9, mag: 2.2 },
        { name: "摇光", ra: 206.9, dec: 49.3, mag: 1.8 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]]
    },
    {
      id: "orion",
      hanName: "参宿七星",
      westName: "猎户座 · Orion",
      lore: "参宿居中，三星连珠如玉带横陈，参宿四赤如丹砂，参宿七澄明若碧玉，乃冬夜最盛之白虎星官。",
      stars: [
        { name: "参宿四", ra: 88.8, dec: 7.4,  mag: 0.5, tint: "#FFBE88" },
        { name: "参宿五", ra: 81.3, dec: 6.3,  mag: 1.6 },
        { name: "参宿一", ra: 85.2, dec: -1.9, mag: 1.7 },
        { name: "参宿二", ra: 84.1, dec: -1.2, mag: 1.7 },
        { name: "参宿三", ra: 83.0, dec: -0.3, mag: 2.2 },
        { name: "参宿六", ra: 86.9, dec: -9.7, mag: 2.1 },
        { name: "参宿七", ra: 78.6, dec: -8.2, mag: 0.1, tint: "#CFE6FF" }
      ],
      edges: [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [5, 6]]
    },
    {
      id: "lyra",
      hanName: "织女星官",
      westName: "天琴座 · Lyra",
      lore: "织女一光耀青白，临银河西岸，与东岸河鼓三星遥遥相望。夏夜登高阁仰观，清辉映水。",
      stars: [
        { name: "织女一", ra: 279.2, dec: 38.8, mag: 0.0, tint: "#D5EAFF" },
        { name: "渐台二", ra: 282.5, dec: 33.4, mag: 3.4 },
        { name: "渐台三", ra: 284.7, dec: 32.7, mag: 3.2 },
        { name: "织女二", ra: 281.1, dec: 37.6, mag: 4.3 },
        { name: "织女三", ra: 283.6, dec: 36.9, mag: 4.4 }
      ],
      edges: [[0, 3], [3, 4], [4, 2], [2, 1], [1, 3], [0, 4]]
    },
    {
      id: "aquila",
      hanName: "河鼓三星",
      westName: "天鹰座 · Aquila",
      lore: "河鼓二即牵牛星，左右河鼓一、河鼓三如扁担相随，横渡银汉东畔，古称天军之鼓。",
      stars: [
        { name: "河鼓二", ra: 297.7, dec: 8.9,  mag: 0.8, tint: "#FFF5DC" },
        { name: "河鼓三", ra: 296.6, dec: 10.6, mag: 2.7 },
        { name: "河鼓一", ra: 298.8, dec: 6.4,  mag: 3.7 },
        { name: "右旗三", ra: 291.4, dec: 3.1,  mag: 3.4 },
        { name: "天桴一", ra: 302.8, dec: -0.8, mag: 3.2 }
      ],
      edges: [[1, 0], [0, 2], [0, 3], [2, 4]]
    },
    {
      id: "scorpius",
      hanName: "心宿大火",
      westName: "天蝎座 · Scorpius",
      lore: "心宿二赤曜如火，古称大火，乃东方青龙之心。七月流火，星移西倾，知秋风将至。",
      stars: [
        { name: "房宿三", ra: 240.1, dec: -22.6, mag: 2.3 },
        { name: "心宿一", ra: 245.3, dec: -25.6, mag: 2.9 },
        { name: "心宿二", ra: 247.3, dec: -26.4, mag: 1.0, tint: "#FFA07A" },
        { name: "心宿三", ra: 249.0, dec: -28.2, mag: 2.8 },
        { name: "尾宿二", ra: 252.5, dec: -34.3, mag: 2.3 },
        { name: "尾宿五", ra: 264.3, dec: -42.9, mag: 1.9 },
        { name: "尾宿八", ra: 263.4, dec: -37.1, mag: 1.6 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]
    },
    {
      id: "sagittarius",
      hanName: "南斗六星",
      westName: "人马座 · Sagittarius",
      lore: "扬州广陵分野正当斗牛之间。南斗六星列于银河浓处，形似小杓，主江东丰穰安泰。",
      stars: [
        { name: "斗宿一", ra: 276.9, dec: -25.4, mag: 2.8 },
        { name: "斗宿二", ra: 281.4, dec: -27.0, mag: 3.2 },
        { name: "斗宿三", ra: 283.8, dec: -26.3, mag: 2.0 },
        { name: "斗宿四", ra: 285.6, dec: -29.9, mag: 2.6 },
        { name: "斗宿五", ra: 282.5, dec: -21.1, mag: 3.5 },
        { name: "斗宿六", ra: 286.0, dec: -21.0, mag: 2.9 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [5, 3]]
    },
    {
      id: "pegasus",
      hanName: "室宿玄武",
      westName: "飞马座 · Pegasus",
      lore: "室宿与壁宿四星方正，秋夜高悬中天，古称营室，主宫室营造与清平规矩。",
      stars: [
        { name: "室宿一", ra: 346.2, dec: 15.2, mag: 2.5 },
        { name: "室宿二", ra: 345.9, dec: 28.1, mag: 2.4 },
        { name: "壁宿一", ra: 3.3,   dec: 15.2, mag: 2.8 },
        { name: "壁宿二", ra: 2.1,   dec: 29.1, mag: 2.1 }
      ],
      edges: [[0, 1], [1, 3], [3, 2], [2, 0]]
    },
    {
      id: "taurus",
      hanName: "毕宿与昴宿",
      westName: "金牛座 · Taurus",
      lore: "毕宿五金红耀目，列作叉形；西北昴宿七星聚若明珠，古称昴日星官，晴夜肉眼可辨。",
      stars: [
        { name: "毕宿五", ra: 68.9, dec: 16.5, mag: 0.9, tint: "#FFC68A" },
        { name: "毕宿四", ra: 67.1, dec: 15.9, mag: 3.4 },
        { name: "毕宿一", ra: 64.9, dec: 15.6, mag: 3.6 },
        { name: "毕宿三", ra: 67.2, dec: 17.5, mag: 3.7 },
        { name: "天关",   ra: 84.4, dec: 21.1, mag: 3.0 },
        { name: "昴宿六", ra: 56.9, dec: 24.1, mag: 2.9, tint: "#CDE6FF" }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [2, 5]]
    }
  ];

  // 计算每个星座的中心赤经赤纬
  CONSTELLATIONS.forEach(function (c) {
    var sx = 0, sy = 0, sz = 0;
    c.stars.forEach(function (st) {
      var ra = st.ra * DEG2RAD, dec = st.dec * DEG2RAD;
      sx += Math.cos(dec) * Math.cos(ra);
      sy += Math.cos(dec) * Math.sin(ra);
      sz += Math.sin(dec);
    });
    var len = Math.hypot(sx, sy, sz) || 1;
    c.centerDec = Math.asin(sz / len) / DEG2RAD;
    c.centerRa = ((Math.atan2(sy, sx) / DEG2RAD) + 360) % 360;
    c.reveal = 0;
  });

  /* ==========================================================================
   * 2. 纯数学天球投影内核（导出供单元测试验证）
   * ========================================================================== */
  function celestialToUnitVec(raDeg, decDeg, lstDeg) {
    var dec = decDeg * DEG2RAD;
    var H = ((lstDeg - raDeg) * DEG2RAD);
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
    return {
      x: cp * Math.sin(yaw),
      y: Math.sin(pitch),
      z: cp * Math.cos(yaw)
    };
  }

  function projectToScreen(u, yaw, pitch, w, h, focal) {
    // 将水平系单位向量旋转到相机局部系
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

  function findLockedConstellation(yaw, pitch, lstDeg) {
    var fwd = viewForwardVec(yaw, pitch);
    var best = null;
    var bestDot = Math.cos(24 * DEG2RAD);
    for (var i = 0; i < CONSTELLATIONS.length; i++) {
      var c = CONSTELLATIONS[i];
      var u = celestialToUnitVec(c.centerRa, c.centerDec, lstDeg);
      if (u.y < -0.08) continue; // 地平线以下不锁定
      var d = u.x * fwd.x + u.y * fwd.y + u.z * fwd.z;
      if (d > bestDot) {
        bestDot = d;
        best = c;
      }
    }
    return best;
  }

  /* ==========================================================================
   * 3. 沉浸式全屏 Star Walk 2 UI 与交互循环
   * ========================================================================== */
  var domeState = {
    mounted: false,
    open: false,
    rafId: 0,
    yaw: 0.0,     // 0 = 正北（北极星方向）
    pitch: 0.62,  // 初始仰角约 35°
    velYaw: 0,
    velPitch: 0,
    lstDeg: 185,  // 默认恒星时（北斗与参宿皆可见）
    nameMode: "han", // han | west
    showAllLines: false,
    gyroEnabled: false,
    lockedId: null
  };

  // 生成 780 颗背景闪烁微星
  var bgStars = [];
  (function initBgStars() {
    var s = 918273;
    function rng() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    var tints = ["#E8F1FF", "#FFFFFF", "#FFF2D6", "#D2E4FF", "#FFE1B8"];
    for (var i = 0; i < 780; i++) {
      var ra = rng() * 360;
      var dec = Math.asin(rng() * 1.85 - 0.85) / DEG2RAD;
      bgStars.push({
        ra: ra,
        dec: dec,
        size: 0.6 + Math.pow(rng(), 2.4) * 2.1,
        alpha: 0.35 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        twinkle: 1.4 + rng() * 2.8,
        tint: tints[Math.floor(rng() * tints.length)]
      });
    }
  })();

  var meteors = [];
  var overlayEl = null;
  var skyCanvas = null;
  var skyCtx = null;
  var loreCardEl = null;
  var loreTitleEl = null;
  var loreSubEl = null;
  var loreBodyEl = null;
  var compassEl = null;
  var timeLabelEl = null;
  var gyroBtnEl = null;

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
      ".sg-pill{pointer-events:auto;border:1px solid rgba(196,218,248,0.28);background:rgba(10,18,36,0.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#E8F1FF;border-radius:999px;padding:6px 13px;font-size:12px;font-weight:600;cursor:pointer;letter-spacing:0.6px;}",
      ".sg-pill.active{background:rgba(216,174,94,0.88);color:#141210;border-color:rgba(242,208,136,0.9);}",
      ".sg-compass{pointer-events:none;color:rgba(218,232,255,0.82);font-size:11px;letter-spacing:1.4px;background:rgba(8,14,28,0.52);padding:5px 12px;border-radius:999px;border:1px solid rgba(180,206,245,0.18);}",
      ".sg-lore{position:absolute;left:50%;bottom:112px;transform:translateX(-50%);z-index:3;width:min(90vw,360px);background:rgba(10,17,34,0.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(226,188,112,0.42);border-radius:16px;padding:12px 14px;color:#F3EFE4;opacity:0;pointer-events:none;transition:opacity 0.28s ease;}",
      ".sg-lore.show{opacity:1;pointer-events:auto;}",
      ".sg-lore-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px;}",
      ".sg-lore-t{font-size:15px;font-weight:700;color:#F4D48E;letter-spacing:1px;}",
      ".sg-lore-s{font-size:11px;color:rgba(202,220,248,0.78);}",
      ".sg-lore-p{font-size:12px;line-height:1.68;color:rgba(238,242,250,0.88);}",
      ".sg-bottom{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:10px 14px calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:8px;background:linear-gradient(to top,rgba(4,8,18,0.86),rgba(4,8,18,0));pointer-events:none;}",
      ".sg-slider-row{pointer-events:auto;display:flex;align-items:center;gap:10px;max-width:440px;width:100%;margin:0 auto;color:#D8E6FA;font-size:11px;}",
      ".sg-slider{flex:1;accent-color:#E2BA6C;cursor:pointer;}",
      ".sg-bar{pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:center;gap:7px;}"
    ].join("");
    document.head.appendChild(st);
  }

  function formatAzimuthCompass(yawRad) {
    var deg = (((yawRad / DEG2RAD) % 360) + 360) % 360;
    var dirs = ["子正北", "丑东北", "卯正东", "辰东南", "午正南", "未西南", "酉正西", "戌西北"];
    var idx = Math.round(deg / 45) % 8;
    return dirs[idx] + " · " + Math.round(deg) + "°";
  }

  function formatShichen(sliderVal) {
    var names = ["戌初", "戌正", "亥初", "亥正", "子初", "子正", "丑初", "丑正", "寅初"];
    var idx = Math.min(names.length - 1, Math.max(0, Math.round((sliderVal / 100) * (names.length - 1))));
    return names[idx];
  }

  function mountDom() {
    if (domeState.mounted || typeof document === "undefined" || !document.body) return;
    ensureStyles();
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
      '  <div class="sg-slider-row">',
      '    <span>星图推移</span>',
      '    <input type="range" class="sg-slider" id="sgTimeSlider" min="0" max="100" value="38">',
      '    <span id="sgTimeLabel" style="min-width:32px;text-align:right;">子初</span>',
      '  </div>',
      '  <div class="sg-bar">',
      '    <button type="button" class="sg-pill active" data-sg="name">星名：东汉星官</button>',
      '    <button type="button" class="sg-pill" data-sg="lines">星轨：准星感应</button>',
      '    <button type="button" class="sg-pill" data-sg="find_dipper">寻北斗</button>',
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
    timeLabelEl = overlayEl.querySelector("#sgTimeLabel");
    gyroBtnEl = overlayEl.querySelector('[data-sg="gyro"]');

    // 360° 拖拽与惯性
    var dragging = false, lastX = 0, lastY = 0;
    skyCanvas.addEventListener("pointerdown", function (e) {
      e.stopPropagation();
      dragging = true;
      lastX = e.clientX; lastY = e.clientY;
      domeState.velYaw = 0; domeState.velPitch = 0;
    });
    skyCanvas.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      e.stopPropagation();
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      domeState.velYaw = -dx * 0.0048;
      domeState.velPitch = dy * 0.0044;
      domeState.yaw += domeState.velYaw;
      domeState.pitch = Math.max(-0.18, Math.min(1.48, domeState.pitch + domeState.velPitch));
    });
    function endDrag() { dragging = false; }
    skyCanvas.addEventListener("pointerup", endDrag);
    skyCanvas.addEventListener("pointercancel", endDrag);

    // 底部与顶部按钮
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
    overlayEl.querySelector('[data-sg="find_dipper"]').onclick = function () {
      var u = celestialToUnitVec(CONSTELLATIONS[0].centerRa, CONSTELLATIONS[0].centerDec, domeState.lstDeg);
      domeState.yaw = Math.atan2(u.x, u.z);
      domeState.pitch = Math.max(0.1, Math.min(1.35, Math.asin(Math.max(-1, Math.min(1, u.y)))));
    };

    var slider = overlayEl.querySelector("#sgTimeSlider");
    slider.oninput = function () {
      var v = Number(slider.value) || 0;
      domeState.lstDeg = (110 + v * 2.2) % 360;
      timeLabelEl.textContent = formatShichen(v);
    };

    // 手机陀螺仪实景跟踪（安全降级）
    function onDeviceOrientation(ev) {
      if (!domeState.gyroEnabled || !domeState.open) return;
      if (typeof ev.alpha === "number" && typeof ev.beta === "number") {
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
        }).catch(function () {
          gyroBtnEl.textContent = "拖拽观星中";
        });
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

  function renderFrame(ts) {
    if (!domeState.open) return;
    domeState.rafId = global.requestAnimationFrame(renderFrame);
    resizeSkyCanvas();
    if (!skyCtx || !skyCanvas) return;

    var t = (ts || 0) * 0.001;
    var w = skyCanvas.width;
    var h = skyCanvas.height;
    var focal = Math.min(w, h) * 0.88;

    // 惯性阻尼
    if (!domeState.gyroEnabled) {
      domeState.yaw += domeState.velYaw;
      domeState.pitch = Math.max(-0.18, Math.min(1.48, domeState.pitch + domeState.velPitch));
      domeState.velYaw *= 0.92;
      domeState.velPitch *= 0.92;
    }

    // 1. 深邃夜空背景渐变
    var bg = skyCtx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#040814");
    bg.addColorStop(0.58, "#0A1530");
    bg.addColorStop(0.88, "#162647");
    bg.addColorStop(1, "#1D2C4A");
    skyCtx.fillStyle = bg;
    skyCtx.fillRect(0, 0, w, h);

    // 2. 倾斜银河星云微光带
    skyCtx.save();
    for (var mw = 0; mw < 14; mw++) {
      var raM = (mw * 25 + 210) % 360;
      var decM = Math.sin(mw * 0.45) * 58;
      var uM = celestialToUnitVec(raM, decM, domeState.lstDeg);
      var pM = projectToScreen(uM, domeState.yaw, domeState.pitch, w, h, focal);
      if (!pM) continue;
      var rM = focal * 0.28;
      var grd = skyCtx.createRadialGradient(pM.x, pM.y, 4, pM.x, pM.y, rM);
      grd.addColorStop(0, "rgba(148, 178, 232, 0.09)");
      grd.addColorStop(0.55, "rgba(104, 136, 198, 0.04)");
      grd.addColorStop(1, "rgba(10, 18, 38, 0)");
      skyCtx.fillStyle = grd;
      skyCtx.beginPath();
      skyCtx.arc(pM.x, pM.y, rM, 0, Math.PI * 2);
      skyCtx.fill();
    }
    skyCtx.restore();

    // 3. 780 颗闪烁微星
    for (var i = 0; i < bgStars.length; i++) {
      var st = bgStars[i];
      var u = celestialToUnitVec(st.ra, st.dec, domeState.lstDeg);
      if (u.y < -0.02) continue;
      var p = projectToScreen(u, domeState.yaw, domeState.pitch, w, h, focal);
      if (!p || p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) continue;
      var tw = 0.65 + 0.35 * Math.sin(t * st.twinkle + st.phase);
      skyCtx.globalAlpha = st.alpha * tw;
      skyCtx.fillStyle = st.tint;
      skyCtx.beginPath();
      skyCtx.arc(p.x, p.y, st.size, 0, Math.PI * 2);
      skyCtx.fill();
    }
    skyCtx.globalAlpha = 1;

    // 4. 偶发流星
    if (Math.random() < 0.008 && meteors.length < 2) {
      meteors.push({
        x: Math.random() * w * 0.8 + w * 0.1,
        y: Math.random() * h * 0.45 + h * 0.05,
        vx: (Math.random() > 0.5 ? 1 : -1) * (w * 0.018),
        vy: h * 0.011,
        life: 1.0
      });
    }
    for (var mi = meteors.length - 1; mi >= 0; mi--) {
      var mt = meteors[mi];
      mt.x += mt.vx; mt.y += mt.vy; mt.life -= 0.032;
      if (mt.life <= 0) { meteors.splice(mi, 1); continue; }
      var mg = skyCtx.createLinearGradient(mt.x, mt.y, mt.x - mt.vx * 6, mt.y - mt.vy * 6);
      mg.addColorStop(0, "rgba(255,250,235," + mt.life.toFixed(2) + ")");
      mg.addColorStop(1, "rgba(180,210,255,0)");
      skyCtx.strokeStyle = mg;
      skyCtx.lineWidth = 2;
      skyCtx.beginPath();
      skyCtx.moveTo(mt.x, mt.y);
      skyCtx.lineTo(mt.x - mt.vx * 6, mt.y - mt.vy * 6);
      skyCtx.stroke();
    }

    // 5. 8 大东汉星官/星座连线与准星动态点亮
    var locked = findLockedConstellation(domeState.yaw, domeState.pitch, domeState.lstDeg);
    domeState.lockedId = locked ? locked.id : null;

    for (var ci = 0; ci < CONSTELLATIONS.length; ci++) {
      var cst = CONSTELLATIONS[ci];
      var isLocked = locked && locked.id === cst.id;
      var targetRev = isLocked ? 1.0 : (domeState.showAllLines ? 0.36 : 0.06);
      cst.reveal += (targetRev - cst.reveal) * 0.09;

      var pts = [];
      for (var si = 0; si < cst.stars.length; si++) {
        var star = cst.stars[si];
        var us = celestialToUnitVec(star.ra, star.dec, domeState.lstDeg);
        pts.push(us.y > -0.05 ? projectToScreen(us, domeState.yaw, domeState.pitch, w, h, focal) : null);
      }

      // 逐段点亮星轨连线
      if (cst.reveal > 0.03) {
        skyCtx.save();
        skyCtx.strokeStyle = isLocked ? "rgba(244, 212, 138, " + (0.85 * cst.reveal).toFixed(3) + ")" : "rgba(164, 202, 248, " + (0.55 * cst.reveal).toFixed(3) + ")";
        skyCtx.lineWidth = isLocked ? 2.2 : 1.3;
        for (var ei = 0; ei < cst.edges.length; ei++) {
          var eA = pts[cst.edges[ei][0]];
          var eB = pts[cst.edges[ei][1]];
          if (!eA || !eB) continue;
          skyCtx.beginPath();
          skyCtx.moveTo(eA.x, eA.y);
          skyCtx.lineTo(eB.x, eB.y);
          skyCtx.stroke();
        }
        skyCtx.restore();
      }

      // 绘制主星光晕与名称
      for (var sj = 0; sj < cst.stars.length; sj++) {
        var sp = pts[sj];
        if (!sp) continue;
        var stInfo = cst.stars[sj];
        var rad = Math.max(2.6, 5.8 - stInfo.mag * 0.75) * (isLocked ? 1.18 : 1.0);
        var glow = skyCtx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, rad * 3.4);
        glow.addColorStop(0, stInfo.tint || "#FFFFFF");
        glow.addColorStop(0.35, isLocked ? "rgba(246, 218, 152, 0.55)" : "rgba(195, 224, 255, 0.35)");
        glow.addColorStop(1, "rgba(20, 40, 80, 0)");
        skyCtx.fillStyle = glow;
        skyCtx.beginPath();
        skyCtx.arc(sp.x, sp.y, rad * 3.4, 0, Math.PI * 2);
        skyCtx.fill();

        skyCtx.fillStyle = "#FFFFFF";
        skyCtx.beginPath();
        skyCtx.arc(sp.x, sp.y, rad * 0.65, 0, Math.PI * 2);
        skyCtx.fill();

        if (isLocked && sj < 3) {
          skyCtx.fillStyle = "rgba(246, 226, 178, 0.9)";
          skyCtx.font = "12px 'PingFang SC', serif";
          skyCtx.fillText(stInfo.name, sp.x + rad + 5, sp.y + 4);
        }
      }

      // 星座中心浮标名
      var uc = celestialToUnitVec(cst.centerRa, cst.centerDec, domeState.lstDeg);
      var pc = uc.y > -0.02 ? projectToScreen(uc, domeState.yaw, domeState.pitch, w, h, focal) : null;
      if (pc && (isLocked || domeState.showAllLines)) {
        skyCtx.fillStyle = isLocked ? "#F8DCA0" : "rgba(186, 212, 246, 0.72)";
        skyCtx.font = (isLocked ? "bold 16px" : "13px") + " 'PingFang SC', serif";
        skyCtx.textAlign = "center";
        skyCtx.fillText(domeState.nameMode === "han" ? cst.hanName : cst.westName, pc.x, pc.y - 16);
        skyCtx.textAlign = "left";
      }
    }

    // 6. 中央雅致星象准星环
    skyCtx.strokeStyle = locked ? "rgba(244, 212, 138, 0.65)" : "rgba(188, 214, 248, 0.28)";
    skyCtx.lineWidth = 1.2;
    skyCtx.beginPath();
    skyCtx.arc(w * 0.5, h * 0.5, 22, 0, Math.PI * 2);
    skyCtx.stroke();

    // 7. 地平线剪影（当视线平视时隐约映出广陵王府飞檐）
    var horizP = projectToScreen(viewForwardVec(domeState.yaw, 0), domeState.yaw, domeState.pitch, w, h, focal);
    if (horizP && horizP.y < h + 40) {
      skyCtx.fillStyle = "rgba(4, 7, 16, 0.88)";
      skyCtx.fillRect(0, horizP.y, w, h - horizP.y + 40);
      skyCtx.strokeStyle = "rgba(142, 174, 224, 0.22)";
      skyCtx.beginPath();
      skyCtx.moveTo(0, horizP.y);
      skyCtx.lineTo(w, horizP.y);
      skyCtx.stroke();
    }

    // 8. 更新方位罗盘与星官卡片
    if (compassEl) compassEl.textContent = formatAzimuthCompass(domeState.yaw);
    if (loreCardEl) {
      if (locked) {
        loreTitleEl.textContent = locked.hanName;
        loreSubEl.textContent = locked.westName;
        loreBodyEl.textContent = locked.lore;
        loreCardEl.classList.add("show");
      } else {
        loreCardEl.classList.remove("show");
      }
    }
  }

  function open() {
    mountDom();
    if (!overlayEl) return;
    domeState.open = true;
    // 默认一打开就朝向北斗七星所在方位，立刻看到星轨连线点亮
    var u = celestialToUnitVec(CONSTELLATIONS[0].centerRa, CONSTELLATIONS[0].centerDec, domeState.lstDeg);
    domeState.yaw = Math.atan2(u.x, u.z);
    domeState.pitch = Math.max(0.2, Math.min(1.25, Math.asin(Math.max(-1, Math.min(1, u.y)))));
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
    isOpen: function () { return domeState.open; },
    CONSTELLATIONS: CONSTELLATIONS,
    celestialToUnitVec: celestialToUnitVec,
    findLockedConstellation: findLockedConstellation
  };
})(typeof window !== "undefined" ? window : globalThis);

