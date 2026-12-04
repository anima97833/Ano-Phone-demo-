/**
 * Milvus/cottage_stargaze_catalog.js (v1.0)
 * 「广陵王府 · 全天域 J2000 天文星表 + 深空星团星云库 + 太阳系日月/八大行星离线黄道历算内核」
 * 包含：
 *   - 13 大完整星座（含御夫座五车二、牧夫座大角星、天鹅座天津四、南鱼座北落师门、双子座、猎户座、金牛座、大熊座、天琴座、天鹰座、天蝎座、人马座、飞马座）
 *   - 6 大深空星团与星云（M45 昴星团、M42 猎户座大星云、M31 仙女座大星系、M8 礁湖星云、M1 蟹状星云、M44 鬼宿蜂巢星团）
 *   - 太阳、真实月相月亮、及立足地球 (广陵 32.4°N) 观测的水/金/火/木/土/天/海七大行星实时黄道坐标推算
 * 独立纯数学与数据模块：零外部依赖，100% 离线 file:// 可用，零 Emoji。
 * 导出：window.CottageWorld.StargazeCatalog
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var DEG2RAD = Math.PI / 180;
  var RAD2DEG = 180 / Math.PI;
  var OBLIQUITY = 23.4393 * DEG2RAD; // 黄赤交角 ε

  function normDeg(a) {
    return ((a % 360) + 360) % 360;
  }

  function eclipticToEquatorial(lonDeg, latDeg) {
    var lam = lonDeg * DEG2RAD;
    var bet = (latDeg || 0) * DEG2RAD;
    var sinDec = Math.sin(bet) * Math.cos(OBLIQUITY) + Math.cos(bet) * Math.sin(OBLIQUITY) * Math.sin(lam);
    var dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));
    var y = Math.sin(lam) * Math.cos(OBLIQUITY) - Math.tan(bet) * Math.sin(OBLIQUITY);
    var x = Math.cos(lam);
    var ra = normDeg(Math.atan2(y, x) * RAD2DEG);
    return { ra: ra, dec: dec * RAD2DEG };
  }

  /* ==========================================================================
   * 1. 13 大完整 J2000 星座星表（含东汉星官名与西洋名）
   * ========================================================================== */
  var CONSTELLATIONS = [
    {
      id: "big_dipper",
      hanName: "北斗七星",
      westName: "大熊座 · Ursa Major",
      lore: "天枢至摇光七星成杓，绕北极而行。斗柄指东天下皆春，指西天下皆秋，乃紫微外第一仪枢。",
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
      id: "auriga",
      hanName: "五车星官 · 五车二",
      westName: "御夫座 · Auriga",
      lore: "五车二光耀暖金（0.08 等），为北天最亮恒星之一；五车五星连成宏阔五边形，古称天子五帝车舍。",
      stars: [
        { name: "五车二", ra: 79.17, dec: 46.0,  mag: 0.08, tint: "#FFE4A3" },
        { name: "五车三", ra: 89.88, dec: 44.95, mag: 1.9 },
        { name: "五车四", ra: 89.93, dec: 37.21, mag: 2.65 },
        { name: "五车五", ra: 81.57, dec: 28.61, mag: 1.65 },
        { name: "五车一", ra: 74.25, dec: 33.17, mag: 2.69 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]
    },
    {
      id: "bootes",
      hanName: "大角星官 · 大角星",
      westName: "牧夫座 · Boötes",
      lore: "沿北斗斗柄弧线南寻即见大角星（-0.05 等），橙红巨星冠绝北天，古称天王帝廷之座。",
      stars: [
        { name: "大角星", ra: 213.92, dec: 19.18, mag: -0.05, tint: "#FFBA7A" },
        { name: "梗河一", ra: 221.25, dec: 27.07, mag: 2.35 },
        { name: "招摇",   ra: 218.02, dec: 38.31, mag: 3.04 },
        { name: "七公增", ra: 225.49, dec: 40.39, mag: 3.5 },
        { name: "玄戈",   ra: 214.0,  dec: 46.09, mag: 4.1 },
        { name: "右摄提一", ra: 208.67, dec: 18.4, mag: 2.68 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 2], [2, 5], [5, 0]]
    },
    {
      id: "cygnus",
      hanName: "天津星官 · 天津四",
      westName: "天鹅座 · Cygnus",
      lore: "天津四（1.25 等）高悬银汉正中，与织女一、河鼓二共成夏季大三角，展翼如大十字横渡天河。",
      stars: [
        { name: "天津四", ra: 310.36, dec: 45.28, mag: 1.25, tint: "#DDEEFF" },
        { name: "天津一", ra: 305.56, dec: 40.26, mag: 2.23 },
        { name: "辇道增七", ra: 292.68, dec: 27.96, mag: 3.05, tint: "#FFE4B5" },
        { name: "天津九", ra: 311.55, dec: 33.97, mag: 2.48 },
        { name: "天津二", ra: 296.24, dec: 45.13, mag: 2.86 }
      ],
      edges: [[0, 1], [1, 2], [4, 1], [1, 3]]
    },
    {
      id: "piscis_austrinus",
      hanName: "北落师门",
      westName: "南鱼座 · Piscis Austrinus",
      lore: "秋夜南天独明之星北落师门（1.16 等），洁白如孤珠映寒水，古称天军南门，守望四方安宁。",
      stars: [
        { name: "北落师门", ra: 344.41, dec: -29.62, mag: 1.16, tint: "#E6F3FF" },
        { name: "天钱五",   ra: 340.16, dec: -27.04, mag: 4.18 },
        { name: "天钱四",   ra: 343.99, dec: -32.54, mag: 4.21 },
        { name: "败臼三",   ra: 337.88, dec: -32.35, mag: 4.29 },
        { name: "天钱二",   ra: 326.25, dec: -33.03, mag: 4.35 }
      ],
      edges: [[0, 1], [1, 3], [3, 4], [4, 2], [2, 0]]
    },
    {
      id: "gemini",
      hanName: "北河双星",
      westName: "双子座 · Gemini",
      lore: "北河二、北河三比肩耀目于银河之东，双子并立如玉树临风，冬春之夜高悬中天。",
      stars: [
        { name: "北河二", ra: 113.65, dec: 31.89, mag: 1.58, tint: "#E4F0FF" },
        { name: "北河三", ra: 116.33, dec: 28.03, mag: 1.14, tint: "#FFD9A6" },
        { name: "井宿三", ra: 99.43,  dec: 16.4,  mag: 1.93 },
        { name: "井宿一", ra: 95.74,  dec: 22.51, mag: 2.87 },
        { name: "天樽二", ra: 110.03, dec: 21.98, mag: 3.53 },
        { name: "井宿五", ra: 100.98, dec: 25.13, mag: 3.06 }
      ],
      edges: [[0, 1], [0, 5], [5, 3], [1, 4], [4, 2], [3, 2]]
    },
    {
      id: "orion",
      hanName: "参宿七星",
      westName: "猎户座 · Orion",
      lore: "参宿居中，三星连珠如玉带横陈，参宿四赤如丹砂，参宿七澄明若碧玉，下方更藏瑰丽猎户大星云。",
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
      id: "taurus",
      hanName: "毕宿金牛",
      westName: "金牛座 · Taurus",
      lore: "毕宿五金红耀目（0.85 等），V 字毕星团列如玉叉，西北相伴晶莹璀璨的昴星团七姊妹。",
      stars: [
        { name: "毕宿五", ra: 68.98, dec: 16.51, mag: 0.85, tint: "#FFC282" },
        { name: "毕宿四", ra: 67.15, dec: 15.96, mag: 3.4 },
        { name: "毕宿一", ra: 64.95, dec: 15.63, mag: 3.65 },
        { name: "毕宿三", ra: 67.17, dec: 17.54, mag: 3.76 },
        { name: "天关",   ra: 84.41, dec: 21.14, mag: 3.0 },
        { name: "五车五", ra: 81.57, dec: 28.61, mag: 1.65 }
      ],
      edges: [[0, 1], [1, 2], [2, 3], [3, 5], [0, 4]]
    },
    {
      id: "lyra",
      hanName: "织女星官",
      westName: "天琴座 · Lyra",
      lore: "织女一光耀青白（0.03 等），临银河西岸，与东岸河鼓三星、天鹅天津四遥遥相望。",
      stars: [
        { name: "织女一", ra: 279.2, dec: 38.8, mag: 0.03, tint: "#D5EAFF" },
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
        { name: "河鼓二", ra: 297.7, dec: 8.9,  mag: 0.77, tint: "#FFF5DC" },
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
        { name: "心宿二", ra: 247.3, dec: -26.4, mag: 0.96, tint: "#FFA07A" },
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
    }
  ];

  // 预计算每个星座天球中心
  CONSTELLATIONS.forEach(function (c) {
    var sx = 0, sy = 0, sz = 0;
    c.stars.forEach(function (st) {
      var ra = st.ra * DEG2RAD, dec = st.dec * DEG2RAD;
      sx += Math.cos(dec) * Math.cos(ra);
      sy += Math.cos(dec) * Math.sin(ra);
      sz += Math.sin(dec);
    });
    var len = Math.hypot(sx, sy, sz) || 1;
    c.centerDec = Math.asin(sz / len) * RAD2DEG;
    c.centerRa = normDeg(Math.atan2(sy, sx) * RAD2DEG);
    c.reveal = 0;
  });

  /* ==========================================================================
   * 2. 6 大深空星团与星云（M45 昴星团、M42 猎户座大星云、M31 仙女座等）
   * ========================================================================== */
  var DEEP_SKY_OBJECTS = [
    {
      id: "m45",
      type: "cluster",
      hanName: "昴宿七姊妹 · 昴星团",
      westName: "M45 · Pleiades",
      ra: 56.75, dec: 24.12,
      radiusPx: 26,
      tint: "rgba(145, 206, 255, 0.42)",
      lore: "距地球约 444 光年的疏散星团，蓝白反射星云薄雾包裹七颗如钻明珠，古称昴宿，晴夜肉眼可见。"
    },
    {
      id: "m42",
      type: "nebula",
      hanName: "伐星云雾 · 猎户座大星云",
      westName: "M42 · Orion Nebula",
      ra: 83.82, dec: -5.39,
      radiusPx: 30,
      tint: "rgba(232, 134, 188, 0.46)",
      tint2: "rgba(114, 198, 240, 0.34)",
      lore: "垂悬于参宿腰带三星之下，距地球约 1344 光年，是新星诞生的瑰丽玫瑰粉紫发射星云。"
    },
    {
      id: "m31",
      type: "galaxy",
      hanName: "奎宿天河外 · 仙女座星系",
      westName: "M31 · Andromeda Galaxy",
      ra: 10.68, dec: 41.27,
      radiusPx: 34,
      tint: "rgba(244, 224, 182, 0.44)",
      lore: "距地球约 254 万光年的巨大旋涡星系，是人类肉眼所能望见最遥远的河外星海。"
    },
    {
      id: "m8",
      type: "nebula",
      hanName: "箕斗彩雾 · 礁湖星云",
      westName: "M8 · Lagoon Nebula",
      ra: 270.9, dec: -24.38,
      radiusPx: 26,
      tint: "rgba(238, 142, 166, 0.42)",
      tint2: "rgba(148, 186, 238, 0.30)",
      lore: "藏身于南斗人马座银河浓处，星云如碧波礁湖映霞光，深夏夜空尤为动人。"
    },
    {
      id: "m1",
      type: "nebula",
      hanName: "天关客星 · 蟹状星云",
      westName: "M1 · Crab Nebula",
      ra: 83.63, dec: 22.01,
      radiusPx: 20,
      tint: "rgba(128, 214, 206, 0.42)",
      tint2: "rgba(238, 174, 118, 0.32)",
      lore: "北宋至和元年史官记于天关星旁之超新星遗迹，丝缕星云至今仍在星海深处缓缓膨胀。"
    },
    {
      id: "m44",
      type: "cluster",
      hanName: "积尸气 · 鬼宿蜂巢星团",
      westName: "M44 · Beehive Cluster",
      ra: 130.1, dec: 19.67,
      radiusPx: 24,
      tint: "rgba(238, 226, 188, 0.36)",
      lore: "位于巨蟹座中心，百余颗微星聚若银沙薄雾，古人观其明晦以占云气清浊。"
    }
  ];

  /* ==========================================================================
   * 3. 太阳系实时黄道历算（太阳 + 真实月相月亮 + 七颗天球行星，立足地球广陵）
   * ========================================================================== */
  var PLANET_ORBITS = [
    {
      id: "mercury", hanName: "辰星 · 水星", westName: "Mercury",
      a: 0.387, L0: 252.25, rate: 4.09233445, color: "#D4CFC8", rPx: 4.5,
      lore: "太阳系最内侧行星，古称辰星，常紧随日出日落隐现于晨昏地平线低空。"
    },
    {
      id: "venus", hanName: "太白 · 金星", westName: "Venus",
      a: 0.723, L0: 181.98, rate: 1.60213034, color: "#FFF3D2", rPx: 6.5,
      lore: "古称太白、启明、长庚，披浓密云层，为夜空中仅次于明月的璀璨星辰。"
    },
    {
      id: "mars", hanName: "荧惑 · 火星", westName: "Mars",
      a: 1.524, L0: 355.45, rate: 0.52403295, color: "#E87A52", rPx: 5.5,
      lore: "通体赤红如炭，古称荧惑；因轨道外于地球，偶在黄道上呈奇妙顺逆留行。"
    },
    {
      id: "jupiter", hanName: "岁星 · 木星", westName: "Jupiter",
      a: 5.203, L0: 34.40, rate: 0.08309121, color: "#E8CFA4", rPx: 8.2,
      lore: "太阳系最大气态巨行星，十二年一周天，古称岁星，以此纪年定十二辰。"
    },
    {
      id: "saturn", hanName: "镇星 · 土星", westName: "Saturn",
      a: 9.537, L0: 49.94, rate: 0.03345965, color: "#EBD59E", rPx: 7.4, hasRing: true,
      lore: "二十八年一周天，古称镇星，环绕着晶莹璀璨的冰晶星环，为天球奇观。"
    },
    {
      id: "uranus", hanName: "天王星", westName: "Uranus",
      a: 19.19, L0: 313.23, rate: 0.01173129, color: "#A2E0EB", rPx: 5.0,
      lore: "冰巨行星，自转轴几乎横卧于黄道面，呈清冷淡青色微光。"
    },
    {
      id: "neptune", hanName: "海王星", westName: "Neptune",
      a: 30.07, L0: 304.88, rate: 0.00598103, color: "#6698EE", rPx: 4.8,
      lore: "太阳系最外侧深蓝冰巨星，位于地球观测黄道极远之境（本观星点立足地球 · 广陵 32.4°N）。"
    }
  ];

  function getLunarPhaseName(p) {
    if (p < 0.06 || p >= 0.94) return "新月 · 朔";
    if (p < 0.21) return "蛾眉月";
    if (p < 0.29) return "上弦月";
    if (p < 0.46) return "盈凸月";
    if (p < 0.54) return "满月 · 望";
    if (p < 0.71) return "亏凸月";
    if (p < 0.79) return "下弦月";
    return "残月";
  }

  function computeSolarSystem(dateObj) {
    var dt = dateObj instanceof Date ? dateObj : new Date();
    // 距 J2000.0 (2000-01-01 12:00 UTC) 的天数
    var d = (dt.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;

    // 1. 太阳位置（地球公转反演）
    var gSun = normDeg(357.529 + 0.98560028 * d) * DEG2RAD;
    var sunLon = normDeg(280.460 + 0.9856474 * d + 1.915 * Math.sin(gSun) + 0.020 * Math.sin(2 * gSun));
    var sunEq = eclipticToEquatorial(sunLon, 0);

    // 地球日心坐标（用于推算七大行星地心视黄经）
    var earthLonRad = normDeg(sunLon + 180) * DEG2RAD;
    var ex = Math.cos(earthLonRad);
    var ey = Math.sin(earthLonRad);

    // 2. 月亮位置与真实朔望月相（29.530588 天周期）
    var moonL = normDeg(218.316 + 13.176396 * d);
    var moonM = normDeg(134.963 + 13.064993 * d) * DEG2RAD;
    var moonF = normDeg(93.272 + 13.229350 * d) * DEG2RAD;
    var moonLon = normDeg(moonL + 6.289 * Math.sin(moonM));
    var moonLat = 5.128 * Math.sin(moonF);
    var moonEq = eclipticToEquatorial(moonLon, moonLat);
    var moonPhase = normDeg(moonLon - sunLon) / 360; // 0=新月, 0.5=满月
    var phaseLabel = getLunarPhaseName(moonPhase);

    var bodies = [
      {
        id: "sun",
        kind: "sun",
        hanName: "金乌 · 太阳",
        westName: "Sun",
        ra: sunEq.ra,
        dec: sunEq.dec,
        color: "#FFE38A",
        rPx: 14,
        lore: "白昼天穹之主，拖动下方时辰滑条即可观览日升月落、晨昏霞光与星河再现。"
      },
      {
        id: "moon",
        kind: "moon",
        hanName: "太阴 · 明月（" + phaseLabel + "）",
        westName: "Moon · " + phaseLabel,
        ra: moonEq.ra,
        dec: moonEq.dec,
        phase: moonPhase,
        phaseName: phaseLabel,
        color: "#F7F3E6",
        rPx: 13,
        lore: "今日月相为「" + phaseLabel + "」，按真实朔望月周期实时盈亏；明月映广陵，清辉洒栖霞。"
      }
    ];

    // 3. 七大行星实时地心坐标
    PLANET_ORBITS.forEach(function (pl) {
      var pLonRad = normDeg(pl.L0 + pl.rate * d) * DEG2RAD;
      var px = pl.a * Math.cos(pLonRad);
      var py = pl.a * Math.sin(pLonRad);
      var geoLon = normDeg(Math.atan2(py - ey, px - ex) * RAD2DEG);
      var eq = eclipticToEquatorial(geoLon, 0);
      bodies.push({
        id: pl.id,
        kind: "planet",
        hanName: pl.hanName,
        westName: pl.westName,
        ra: eq.ra,
        dec: eq.dec,
        color: pl.color,
        rPx: pl.rPx,
        hasRing: !!pl.hasRing,
        lore: pl.lore
      });
    });

    return bodies;
  }

  function sampleEclipticRing(steps) {
    var n = steps || 72;
    var pts = [];
    for (var i = 0; i <= n; i++) {
      pts.push(eclipticToEquatorial((i / n) * 360, 0));
    }
    return pts;
  }

  CW.StargazeCatalog = {
    CONSTELLATIONS: CONSTELLATIONS,
    DEEP_SKY_OBJECTS: DEEP_SKY_OBJECTS,
    computeSolarSystem: computeSolarSystem,
    sampleEclipticRing: sampleEclipticRing
  };
})(typeof window !== "undefined" ? window : globalThis);

