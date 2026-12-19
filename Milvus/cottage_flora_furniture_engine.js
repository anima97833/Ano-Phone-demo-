/**
 * Milvus/cottage_flora_furniture_engine.js (v1.0)
 * 「栖霞小筑 · 高精 3D 花草家具造景引擎」
 *
 * 架构红线：
 * 1. 独立模块化引擎，零改动 Milvus/app.min.js，全程零 Emoji
 * 2. 共享几何体/纹理/材质缓存池 + 零 PointLight 夜光自发光策略，稳保移动端 60FPS
 * 3. 五款高精程序化 3D 模型：萤灯紫卉（暖灯紫花丛）、星露蓝桔梗（五瓣星花丛）、向阳金葵丛（双层向日葵）、苔石小石灯、落英汀步石
 * 4. 完整造景交互控制器：幽灵预览 + 金色落点光环 + 连续摆放 + Q 弹生长动效 + 旋转/缩放/选中移位/删除/撤销 + IndexedDB 序列化
 * 导出：window.CottageWorld.FloraFurnitureEngine
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  var MAX_FLORA_COUNT = 60;
  var SCALE_STEPS = [0.8, 1.0, 1.25];

  var CATALOG = [
    { id: "lantern_violet", name: "萤灯紫卉", sub: "紫花簇拥 · 夜间暖灯", accent: "#9B7CD6" },
    { id: "star_platycodon", name: "星露蓝桔梗", sub: "五瓣星花 · 清雅青黛", accent: "#6B99CF" },
    { id: "sunflower_clump", name: "向阳金葵丛", sub: "双层金瓣 · 迎光轻摇", accent: "#E8AE2E" },
    { id: "golden_willow", name: "垂金祈愿柳", sub: "金丝垂帘 · 素帛茶席", accent: "#E7C254" },
    { id: "autumn_maple", name: "秋韵丹枫树", sub: "苍干三色 · 丹橘秋冠", accent: "#D96634" },
    { id: "coral_taihu_rock", name: "绛霞太湖石", sub: "三孔透漏 · 白花翠枝", accent: "#DE6F6A" },
    { id: "morning_glory_trellis", name: "牵牛花架缸", sub: "蓝喇叭花 · 瓷缸团扇", accent: "#6C9AE2" },
    { id: "moss_lantern", name: "苔石小石灯", sub: "汉风六角 · 暮夜微光", accent: "#D48E48" },
    { id: "flower_stepping", name: "落英汀步石", sub: "青石花径 · 雏菊点缀", accent: "#6E9181" }
  ];

  var EXTERNAL_BUILDERS = {};

  function registerExternalItem(meta, builderFn) {
    if (!meta || !meta.id || typeof builderFn !== "function") return;
    EXTERNAL_BUILDERS[meta.id] = builderFn;
    if (!CATALOG.some(function (c) { return c.id === meta.id; })) {
      CATALOG.push({
        id: meta.id,
        name: meta.name || meta.id,
        sub: meta.sub || "庭院造景",
        accent: meta.accent || "#88A89A"
      });
    }
  }

  function createSeededRand(seed) {
    var s = (seed || 1024) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // 将平面 ShapeGeometry 沿 Y 轴轻柔拱弯，赋予真实 3D 植物叶片/花瓣曲面感
  function bendGeometry(geo, archZ, cupX) {
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var dz = -y * y * (archZ || 0.35) + x * x * (cupX || 0.0);
      pos.setZ(i, z + dz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // ==================== 1. 程序化 Canvas 高清纹理 ====================

  function createStarBlossomTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, "#FFFFFF");
    g.addColorStop(0.32, "#EDF5FF");
    g.addColorStop(0.68, "#9FC1E8");
    g.addColorStop(1.0, "#4E6D9B");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // 细微星瓣脉纹
    ctx.strokeStyle = "rgba(62, 88, 132, 0.35)";
    ctx.lineWidth = 2;
    for (var a = 0; a < 5; a++) {
      var ang = (a / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(ang) * 58, 64 + Math.sin(ang) * 58);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createSunflowerDiskTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0.0, "#3E2414");
    g.addColorStop(0.62, "#593620");
    g.addColorStop(0.88, "#7C4E27");
    g.addColorStop(1.0, "#C78B2E");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // 斐波那契螺旋葵花籽点阵
    var golden = 2.3999632;
    for (var i = 1; i <= 95; i++) {
      var r = Math.sqrt(i / 95) * 52;
      var th = i * golden;
      var px = 64 + Math.cos(th) * r;
      var py = 64 + Math.sin(th) * r;
      ctx.fillStyle = i % 3 === 0 ? "#8B5C32" : "#2D180C";
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createWarmHaloTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, "rgba(255, 212, 118, 0.72)");
    g.addColorStop(0.45, "rgba(246, 178, 72, 0.28)");
    g.addColorStop(1.0, "rgba(246, 178, 72, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createCoralRockTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var ctx = c.getContext("2d");
    var g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0.0, "#F5D7D0");
    g.addColorStop(0.28, "#EB9A92");
    g.addColorStop(0.65, "#D96662");
    g.addColorStop(1.0, "#B84744");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // 太湖石纵向瘦皱石纹
    for (var i = 0; i < 24; i++) {
      var x = (i / 24) * 128 + Math.sin(i * 1.9) * 3;
      ctx.strokeStyle = i % 2 === 0 ? "rgba(128, 38, 38, 0.28)" : "rgba(255, 224, 214, 0.34)";
      ctx.lineWidth = i % 3 === 0 ? 3.2 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.bezierCurveTo(x - 6, 86, x + 7, 42, x - 2, 0);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createMorningGloryTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    var ctx = c.getContext("2d");
    // LatheGeometry V 从 0(花心深处) 到 1(外翻蓝瓣缘)
    var g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0.0, "#FFFDF8");
    g.addColorStop(0.32, "#EEF6FF");
    g.addColorStop(0.68, "#8AB3EE");
    g.addColorStop(1.0, "#5078C4");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 3;
    for (var i = 0; i < 5; i++) {
      var x = (i + 0.5) * (128 / 5);
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.lineTo(x, 10);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // ==================== 2. 共享几何体与材质缓存池 ====================

  function buildSharedAssets(THREE) {
    // 锯齿椭圆叶片
    var leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.11, 0.09, 0.12, 0.20);
    leafShape.quadraticCurveTo(0.08, 0.30, 0, 0.38);
    leafShape.quadraticCurveTo(-0.08, 0.30, -0.12, 0.20);
    leafShape.quadraticCurveTo(-0.11, 0.09, 0, 0);
    var curvedLeafGeo = bendGeometry(new THREE.ShapeGeometry(leafShape, 6), 0.52, 0.35);

    // 向日葵心形大叶
    var heartShape = new THREE.Shape();
    heartShape.moveTo(0, 0);
    heartShape.bezierCurveTo(0.18, 0.04, 0.20, 0.22, 0, 0.34);
    heartShape.bezierCurveTo(-0.20, 0.22, -0.18, 0.04, 0, 0);
    var heartLeafGeo = bendGeometry(new THREE.ShapeGeometry(heartShape, 6), 0.45, 0.22);

    // 五瓣星形花冠（星露蓝桔梗）
    var starShape = new THREE.Shape();
    var outerR = 0.145, innerR = 0.052;
    for (var s = 0; s < 10; s++) {
      var r = (s % 2 === 0) ? outerR : innerR;
      var a = (s / 10) * Math.PI * 2 - Math.PI / 2;
      var sx = Math.cos(a) * r;
      var sy = Math.sin(a) * r;
      if (s === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();
    var starGeo = new THREE.ShapeGeometry(starShape, 2);
    // 归一化 UV 使径向渐变贴图精确对齐花心
    var sp = starGeo.attributes.position;
    var suvs = [];
    for (var ui = 0; ui < sp.count; ui++) {
      suvs.push((sp.getX(ui) / (outerR * 2)) + 0.5, (sp.getY(ui) / (outerR * 2)) + 0.5);
    }
    starGeo.setAttribute("uv", new THREE.Float32BufferAttribute(suvs, 2));
    // 微微杯状内兜
    for (var vi = 0; vi < sp.count; vi++) {
      var rx = sp.getX(vi), ry = sp.getY(vi);
      sp.setZ(vi, (rx * rx + ry * ry) * 1.4);
    }
    starGeo.computeVertexNormals();

    // 向日葵单枚尖瓣
    var sunPetalShape = new THREE.Shape();
    sunPetalShape.moveTo(0, 0);
    sunPetalShape.quadraticCurveTo(0.048, 0.06, 0.036, 0.15);
    sunPetalShape.quadraticCurveTo(0, 0.205, 0, 0.21);
    sunPetalShape.quadraticCurveTo(0, 0.205, -0.036, 0.15);
    sunPetalShape.quadraticCurveTo(-0.048, 0.06, 0, 0);
    var sunPetalGeo = bendGeometry(new THREE.ShapeGeometry(sunPetalShape, 4), -0.35, 0.2);

    // 萤灯紫卉重瓣小花瓣
    var violetPetalShape = new THREE.Shape();
    violetPetalShape.moveTo(0, 0);
    violetPetalShape.quadraticCurveTo(0.055, 0.05, 0.042, 0.12);
    violetPetalShape.quadraticCurveTo(0, 0.145, -0.042, 0.12);
    violetPetalShape.quadraticCurveTo(-0.055, 0.05, 0, 0);
    var violetPetalGeo = bendGeometry(new THREE.ShapeGeometry(violetPetalShape, 4), 0.3, 0.5);

    // 垂金祈愿柳：细长微弯垂丝柳条叶片
    var willowStrandShape = new THREE.Shape();
    willowStrandShape.moveTo(0, 0);
    willowStrandShape.quadraticCurveTo(0.042, -0.18, 0.024, -0.44);
    willowStrandShape.quadraticCurveTo(0, -0.58, -0.024, -0.44);
    willowStrandShape.quadraticCurveTo(-0.042, -0.18, 0, 0);
    var willowStrandGeo = bendGeometry(new THREE.ShapeGeometry(willowStrandShape, 5), -0.22, 0.35);

    // 祈愿素帛飘带
    var ribbonShape = new THREE.Shape();
    ribbonShape.moveTo(-0.036, 0);
    ribbonShape.lineTo(0.036, 0);
    ribbonShape.quadraticCurveTo(0.048, -0.22, 0.030, -0.46);
    ribbonShape.lineTo(-0.030, -0.46);
    ribbonShape.quadraticCurveTo(-0.018, -0.22, -0.036, 0);
    var ribbonGeo = bendGeometry(new THREE.ShapeGeometry(ribbonShape, 5), -0.18, 0.0);

    // 秋韵丹枫：经典五裂枫叶簇几何体
    var mapleShape = new THREE.Shape();
    var mPts = [
      [0.0, 0.0], [0.06, 0.03], [0.16, 0.01], [0.11, 0.08],
      [0.21, 0.16], [0.10, 0.17], [0.13, 0.27], [0.04, 0.21],
      [0.0, 0.31], [-0.04, 0.21], [-0.13, 0.27], [-0.10, 0.17],
      [-0.21, 0.16], [-0.11, 0.08], [-0.16, 0.01], [-0.06, 0.03]
    ];
    mapleShape.moveTo(mPts[0][0], mPts[0][1]);
    for (var mp = 1; mp < mPts.length; mp++) mapleShape.lineTo(mPts[mp][0], mPts[mp][1]);
    mapleShape.closePath();
    var mapleLeafGeo = bendGeometry(new THREE.ShapeGeometry(mapleShape, 2), 0.32, 0.28);

    // 绛霞太湖石：真三孔透漏 ExtrudeGeometry 主体
    var rockShape = new THREE.Shape();
    rockShape.moveTo(-0.52, 0.0);
    rockShape.bezierCurveTo(-0.62, 0.24, -0.56, 0.52, -0.44, 0.72);
    rockShape.bezierCurveTo(-0.36, 0.92, -0.32, 1.12, -0.18, 1.16);
    rockShape.bezierCurveTo(-0.04, 1.18, 0.02, 0.96, 0.08, 0.80);
    rockShape.bezierCurveTo(0.16, 0.74, 0.22, 0.94, 0.34, 0.94);
    rockShape.bezierCurveTo(0.46, 0.94, 0.48, 0.68, 0.54, 0.52);
    rockShape.bezierCurveTo(0.62, 0.36, 0.58, 0.12, 0.48, 0.0);
    rockShape.closePath();

    // 真实透空三孔（左上大孔、中央圆孔、右上竖孔）
    var hole1 = new THREE.Path();
    hole1.absellipse(-0.27, 0.68, 0.11, 0.14, 0, Math.PI * 2, true, 0.15);
    var hole2 = new THREE.Path();
    hole2.absellipse(0.05, 0.44, 0.10, 0.09, 0, Math.PI * 2, true, -0.1);
    var hole3 = new THREE.Path();
    hole3.absellipse(0.32, 0.66, 0.075, 0.12, 0, Math.PI * 2, true, -0.12);
    rockShape.holes.push(hole1, hole2, hole3);

    var taihuMainGeo = new THREE.ExtrudeGeometry(rockShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 2,
      bevelSize: 0.065,
      bevelThickness: 0.075
    });
    taihuMainGeo.translate(0, 0, -0.13);
    // 归一化 UV 让绛霞渐变从脚底粉白过渡到峰顶深红
    var tp = taihuMainGeo.attributes.position;
    var tuvs = [];
    for (var ti = 0; ti < tp.count; ti++) {
      tuvs.push((tp.getX(ti) + 0.65) / 1.3, Math.max(0, Math.min(1, tp.getY(ti) / 1.2)));
    }
    taihuMainGeo.setAttribute("uv", new THREE.Float32BufferAttribute(tuvs, 2));
    taihuMainGeo.computeVertexNormals();

    // 牵牛花真 3D 喇叭花冠（LatheGeometry 车削五瓣微卷外翻喇叭）
    var mgPts = [
      new THREE.Vector2(0.012, 0.0),
      new THREE.Vector2(0.022, 0.055),
      new THREE.Vector2(0.048, 0.095),
      new THREE.Vector2(0.096, 0.128),
      new THREE.Vector2(0.128, 0.136),
      new THREE.Vector2(0.136, 0.126)
    ];
    var mgTrumpetGeo = new THREE.LatheGeometry(mgPts, 15);
    // 沿边缘叠加五瓣花冠波浪起伏
    var mpAttr = mgTrumpetGeo.attributes.position;
    for (var mi = 0; mi < mpAttr.count; mi++) {
      var mx = mpAttr.getX(mi), my = mpAttr.getY(mi), mz = mpAttr.getZ(mi);
      var mr = Math.hypot(mx, mz);
      if (mr > 0.07) {
        var mang = Math.atan2(mz, mx);
        var wave = 1.0 + Math.sin(mang * 5.0) * 0.09;
        mpAttr.setX(mi, mx * wave);
        mpAttr.setZ(mi, mz * wave);
        mpAttr.setY(mi, my + Math.sin(mang * 5.0) * 0.008);
      }
    }
    mgTrumpetGeo.computeVertexNormals();

    // 素白宽口青瓷荷花缸（LatheGeometry 车削）
    var vatPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.19, 0.0),
      new THREE.Vector2(0.28, 0.09),
      new THREE.Vector2(0.30, 0.21),
      new THREE.Vector2(0.27, 0.30),
      new THREE.Vector2(0.295, 0.33),
      new THREE.Vector2(0.255, 0.33),
      new THREE.Vector2(0.245, 0.26)
    ];
    var ceramicVatGeo = new THREE.LatheGeometry(vatPts, 20);

    // 琉璃暖灯罐（LatheGeometry 车削）
    var jarPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.15, 0.0),
      new THREE.Vector2(0.185, 0.05),
      new THREE.Vector2(0.19, 0.28),
      new THREE.Vector2(0.16, 0.37),
      new THREE.Vector2(0.125, 0.40)
    ];
    var lanternJarGeo = new THREE.LatheGeometry(jarPts, 12);

    var starTex = createStarBlossomTexture(THREE);
    var diskTex = createSunflowerDiskTexture(THREE);
    var haloTex = createWarmHaloTexture(THREE);
    var coralRockTex = createCoralRockTexture(THREE);
    var mgTex = createMorningGloryTexture(THREE);

    var mats = {
      leafDeep: new THREE.MeshStandardMaterial({ color: "#4C774E", roughness: 0.78, side: THREE.DoubleSide }),
      leafBright: new THREE.MeshStandardMaterial({ color: "#68985D", roughness: 0.74, side: THREE.DoubleSide }),
      leafTealDeep: new THREE.MeshStandardMaterial({ color: "#436B63", roughness: 0.80, side: THREE.DoubleSide }),
      leafTealMid: new THREE.MeshStandardMaterial({ color: "#5E8E81", roughness: 0.76, side: THREE.DoubleSide }),
      stemDark: new THREE.MeshStandardMaterial({ color: "#4E4139", roughness: 0.88 }),
      stemGreen: new THREE.MeshStandardMaterial({ color: "#5E864B", roughness: 0.82 }),

      violetOuter: new THREE.MeshStandardMaterial({ color: "#9C7FD4", roughness: 0.62, side: THREE.DoubleSide }),
      violetInner: new THREE.MeshStandardMaterial({ color: "#C6B0F0", roughness: 0.55, side: THREE.DoubleSide }),
      violetCore: new THREE.MeshStandardMaterial({ color: "#FFFDF8", emissive: "#E4D7FF", emissiveIntensity: 0.25, roughness: 0.45 }),

      lanternGlass: new THREE.MeshStandardMaterial({
        color: "#F8CF6A",
        emissive: "#F5A62E",
        emissiveIntensity: 0.55,
        roughness: 0.26,
        metalness: 0.05
      }),
      lanternLid: new THREE.MeshStandardMaterial({ color: "#F6F3EC", roughness: 0.42 }),
      haloMat: new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),

      starBlossom: new THREE.MeshStandardMaterial({
        map: starTex,
        color: "#FFFFFF",
        emissive: "#9EC2F0",
        emissiveIntensity: 0.14,
        roughness: 0.52,
        side: THREE.DoubleSide
      }),
      stamenGold: new THREE.MeshStandardMaterial({ color: "#F7D97E", emissive: "#E5B44A", emissiveIntensity: 0.2 }),

      sunDisk: new THREE.MeshStandardMaterial({ map: diskTex, color: "#FFFFFF", roughness: 0.85 }),
      sunPetalOuter: new THREE.MeshStandardMaterial({ color: "#F2B632", roughness: 0.58, side: THREE.DoubleSide }),
      sunPetalInner: new THREE.MeshStandardMaterial({ color: "#FFE06E", roughness: 0.52, side: THREE.DoubleSide }),
      sunCalyx: new THREE.MeshStandardMaterial({ color: "#5A8048", roughness: 0.84 }),

      stoneLight: new THREE.MeshStandardMaterial({ color: "#B8B5AA", roughness: 0.88 }),
      stoneDark: new THREE.MeshStandardMaterial({ color: "#8B8A82", roughness: 0.92 }),
      mossGreen: new THREE.MeshStandardMaterial({ color: "#5B7E52", roughness: 0.90 }),
      stoneLampCore: new THREE.MeshStandardMaterial({
        color: "#FFE3A4",
        emissive: "#FF9F38",
        emissiveIntensity: 0.65,
        roughness: 0.35
      }),
      daisyWhite: new THREE.MeshStandardMaterial({ color: "#FFFBF2", roughness: 0.55 }),
      daisyBlush: new THREE.MeshStandardMaterial({ color: "#F8C8D2", roughness: 0.55 }),

      barkDark: new THREE.MeshStandardMaterial({ color: "#4E3A2D", roughness: 0.92 }),
      barkWarm: new THREE.MeshStandardMaterial({ color: "#634A38", roughness: 0.90 }),
      willowGoldLight: new THREE.MeshStandardMaterial({ color: "#FCE596", roughness: 0.62, side: THREE.DoubleSide }),
      willowGoldMid: new THREE.MeshStandardMaterial({ color: "#F4CE6A", roughness: 0.65, side: THREE.DoubleSide }),
      willowGoldDeep: new THREE.MeshStandardMaterial({ color: "#E4B24A", roughness: 0.68, side: THREE.DoubleSide }),
      wishRibbon: new THREE.MeshStandardMaterial({ color: "#E6EFF5", emissive: "#B9CFE0", emissiveIntensity: 0.12, roughness: 0.48, side: THREE.DoubleSide }),
      teaMatCloth: new THREE.MeshStandardMaterial({ color: "#E6E4DF", roughness: 0.85 }),
      teaMatBorder: new THREE.MeshStandardMaterial({ color: "#667A8E", roughness: 0.82 }),
      teaPorcelain: new THREE.MeshStandardMaterial({ color: "#DCE6EC", roughness: 0.32 }),

      mapleTopRed: new THREE.MeshStandardMaterial({ color: "#DB5F32", roughness: 0.66, side: THREE.DoubleSide }),
      mapleMidOrange: new THREE.MeshStandardMaterial({ color: "#EC8F3E", roughness: 0.64, side: THREE.DoubleSide }),
      mapleLowGold: new THREE.MeshStandardMaterial({ color: "#DFB84B", roughness: 0.64, side: THREE.DoubleSide }),
      mapleAccentGreen: new THREE.MeshStandardMaterial({ color: "#9CB354", roughness: 0.68, side: THREE.DoubleSide }),

      coralRockMat: new THREE.MeshStandardMaterial({ map: coralRockTex, color: "#FFFFFF", roughness: 0.78, metalness: 0.04 }),
      coralRockBaseMat: new THREE.MeshStandardMaterial({ color: "#EEB7AE", roughness: 0.82 }),
      mgBlossomMat: new THREE.MeshStandardMaterial({
        map: mgTex,
        color: "#FFFFFF",
        emissive: "#89B0EC",
        emissiveIntensity: 0.14,
        roughness: 0.48,
        side: THREE.DoubleSide
      }),
      mgLeafMat: new THREE.MeshStandardMaterial({ color: "#76A45B", roughness: 0.74, side: THREE.DoubleSide }),
      vatPorcelainMat: new THREE.MeshStandardMaterial({ color: "#F1F3F5", roughness: 0.28, metalness: 0.06 }),
      vatRimMat: new THREE.MeshStandardMaterial({ color: "#9BA6B2", roughness: 0.36 }),
      vatWaterMat: new THREE.MeshStandardMaterial({ color: "#8AA9BC", roughness: 0.15, metalness: 0.18, transparent: true, opacity: 0.86 }),
      koiOrangeMat: new THREE.MeshStandardMaterial({ color: "#F29D38", emissive: "#D67418", emissiveIntensity: 0.18, roughness: 0.4 }),
      benchWoodMat: new THREE.MeshStandardMaterial({ color: "#A98967", roughness: 0.82 }),
      fanSilkMat: new THREE.MeshStandardMaterial({ color: "#FAF5E8", roughness: 0.55, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
      pebbleSlateMat: new THREE.MeshStandardMaterial({ color: "#7D8592", roughness: 0.86 })
    };

    return {
      geos: {
        curvedLeaf: curvedLeafGeo,
        heartLeaf: heartLeafGeo,
        starBlossom: starGeo,
        sunPetal: sunPetalGeo,
        violetPetal: violetPetalGeo,
        willowStrand: willowStrandGeo,
        wishRibbon: ribbonGeo,
        mapleLeaf: mapleLeafGeo,
        taihuMain: taihuMainGeo,
        mgTrumpet: mgTrumpetGeo,
        ceramicVat: ceramicVatGeo,
        vatWaterDisk: new THREE.CircleGeometry(0.245, 20),
        koiBodyGeo: new THREE.SphereGeometry(0.036, 8, 6),
        benchTopGeo: new THREE.BoxGeometry(0.56, 0.055, 0.28),
        benchLegGeo: new THREE.CylinderGeometry(0.024, 0.02, 0.16, 8),
        fanFaceGeo: new THREE.CircleGeometry(0.115, 18),
        fanRimGeo: new THREE.TorusGeometry(0.115, 0.009, 6, 20),
        trellisPostGeo: new THREE.CylinderGeometry(0.038, 0.044, 1.0, 8),
        lanternJar: lanternJarGeo,
        lidCyl: new THREE.CylinderGeometry(0.135, 0.142, 0.055, 14),
        lidRim: new THREE.TorusGeometry(0.136, 0.016, 8, 18),
        haloPlane: new THREE.PlaneGeometry(1.55, 1.55),
        coreDot: new THREE.SphereGeometry(0.026, 7, 6),
        stemCyl: new THREE.CylinderGeometry(0.013, 0.018, 1.0, 6),
        sunDiskGeo: new THREE.SphereGeometry(0.145, 14, 10),
        calyxGeo: new THREE.ConeGeometry(0.135, 0.08, 10),
        stoneSlab: new THREE.CylinderGeometry(0.28, 0.30, 0.055, 12),
        hexPedestal: new THREE.CylinderGeometry(0.22, 0.26, 0.12, 6),
        hexShaft: new THREE.CylinderGeometry(0.095, 0.12, 0.42, 6),
        hexFirebox: new THREE.CylinderGeometry(0.13, 0.13, 0.20, 6),
        hexRoof: new THREE.ConeGeometry(0.28, 0.18, 6),
        finial: new THREE.SphereGeometry(0.045, 8, 6),
        canopyCap: new THREE.SphereGeometry(0.26, 10, 8),
        smallRock: new THREE.DodecahedronGeometry(0.16, 0),
        teaMatGeo: new THREE.BoxGeometry(0.46, 0.025, 0.30),
        teaCupGeo: new THREE.CylinderGeometry(0.032, 0.024, 0.055, 8),
        teaPotGeo: new THREE.SphereGeometry(0.058, 10, 8)
      },
      mats: mats
    };
  }

  // ==================== 3. 五款高精 3D 花草模型建造器 ====================

  // 1) 萤灯紫卉（图 2：菱形翠叶 + 14 簇重瓣紫花 + 中央暖金琉璃灯罐）
  function buildLanternViolet(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 201);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 地面柔暖光晕贴花
    var halo = new THREE.Mesh(assets.geos.haloPlane, assets.mats.haloMat);
    halo.rotation.x = -Math.PI * 0.5;
    halo.position.y = 0.018;
    halo.userData.isWarmHalo = true;
    root.add(halo);

    // 中央暖金琉璃灯罐 + 白瓷圆盖
    var jar = new THREE.Mesh(assets.geos.lanternJar, assets.mats.lanternGlass);
    jar.position.y = 0.05;
    jar.castShadow = true;
    root.add(jar);

    var lid = new THREE.Mesh(assets.geos.lidCyl, assets.mats.lanternLid);
    lid.position.y = 0.475;
    lid.castShadow = true;
    root.add(lid);

    var rim = new THREE.Mesh(assets.geos.lidRim, assets.mats.lanternLid);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.452;
    root.add(rim);

    // 3 层菱形环抱翠叶（26 片弯曲叶）
    var leafRings = [
      { count: 10, rx: 0.56, rz: 0.44, y: 0.06, tilt: 1.18, sc: 1.08 },
      { count: 9,  rx: 0.40, rz: 0.32, y: 0.11, tilt: 0.92, sc: 0.95 },
      { count: 7,  rx: 0.26, rz: 0.22, y: 0.16, tilt: 0.68, sc: 0.82 }
    ];
    for (var r = 0; r < leafRings.length; r++) {
      var ring = leafRings[r];
      for (var i = 0; i < ring.count; i++) {
        var ang = (i / ring.count) * Math.PI * 2 + r * 0.35 + (rnd() - 0.5) * 0.16;
        var lx = Math.cos(ang) * ring.rx;
        var lz = Math.sin(ang) * ring.rz;
        var leaf = new THREE.Mesh(assets.geos.curvedLeaf, (i + r) % 2 === 0 ? assets.mats.leafDeep : assets.mats.leafBright);
        leaf.position.set(lx * 0.62, ring.y, lz * 0.62);
        leaf.rotation.order = "YXZ";
        leaf.rotation.y = Math.atan2(lx, lz);
        leaf.rotation.x = ring.tilt + (rnd() - 0.5) * 0.14;
        leaf.scale.setScalar(ring.sc * (0.92 + rnd() * 0.18));
        leaf.castShadow = true;
        swayGroup.add(leaf);
      }
    }

    // 14 组重瓣薰衣草紫花簇环绕灯罐
    var flowerRings = [
      { count: 8, rx: 0.46, rz: 0.35, y: 0.19, sc: 1.0 },
      { count: 6, rx: 0.30, rz: 0.24, y: 0.27, sc: 0.92 }
    ];
    for (var fr = 0; fr < flowerRings.length; fr++) {
      var fring = flowerRings[fr];
      for (var j = 0; j < fring.count; j++) {
        var fa = (j / fring.count) * Math.PI * 2 + fr * 0.52 + (rnd() - 0.5) * 0.18;
        var fx = Math.cos(fa) * fring.rx;
        var fz = Math.sin(fa) * fring.rz;
        var cluster = new THREE.Group();
        cluster.position.set(fx, fring.y + (rnd() - 0.5) * 0.04, fz);
        cluster.scale.setScalar(fring.sc * (0.9 + rnd() * 0.22));
        for (var p = 0; p < 5; p++) {
          var pa = (p / 5) * Math.PI * 2 + rnd() * 0.3;
          var pet = new THREE.Mesh(assets.geos.violetPetal, p % 2 === 0 ? assets.mats.violetOuter : assets.mats.violetInner);
          pet.rotation.order = "YXZ";
          pet.rotation.y = pa;
          pet.rotation.x = 0.72 + (p % 2) * 0.25;
          cluster.add(pet);
        }
        var core = new THREE.Mesh(assets.geos.coreDot, assets.mats.violetCore);
        core.position.y = 0.045;
        cluster.add(core);
        swayGroup.add(cluster);
      }
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.028;
    return root;
  }

  // 2) 星露蓝桔梗（图 3：饱满青黛锯齿叶座 + 11 支微弯褐茎 + 五瓣蓝白星花）
  function buildStarPlatycodon(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 307);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 22 片青黛锯齿叶构成菱形舒展花座
    var rings = [
      { count: 12, rx: 0.52, rz: 0.44, y: 0.04, tilt: 1.24, sc: 1.15 },
      { count: 10, rx: 0.34, rz: 0.29, y: 0.10, tilt: 0.94, sc: 0.96 }
    ];
    for (var r = 0; r < rings.length; r++) {
      var rg = rings[r];
      for (var i = 0; i < rg.count; i++) {
        var a = (i / rg.count) * Math.PI * 2 + r * 0.28 + (rnd() - 0.5) * 0.14;
        var lx = Math.cos(a) * rg.rx;
        var lz = Math.sin(a) * rg.rz;
        var leaf = new THREE.Mesh(assets.geos.curvedLeaf, (i + r) % 2 === 0 ? assets.mats.leafTealDeep : assets.mats.leafTealMid);
        leaf.position.set(lx * 0.52, rg.y, lz * 0.52);
        leaf.rotation.order = "YXZ";
        leaf.rotation.y = Math.atan2(lx, lz);
        leaf.rotation.x = rg.tilt + (rnd() - 0.5) * 0.12;
        leaf.scale.setScalar(rg.sc * (0.9 + rnd() * 0.2));
        leaf.castShadow = true;
        swayGroup.add(leaf);
      }
    }

    // 11 支错落挺立的细褐花枝与五瓣星花
    var blooms = [
      { x: 0.0,   z: 0.0,   h: 0.56, tiltX: 0.06,  tiltZ: -0.05, sc: 1.12 },
      { x: -0.18, z: -0.14, h: 0.49, tiltX: -0.18, tiltZ: 0.22,  sc: 1.02 },
      { x: 0.20,  z: -0.12, h: 0.50, tiltX: -0.16, tiltZ: -0.24, sc: 1.04 },
      { x: -0.26, z: 0.06,  h: 0.42, tiltX: 0.14,  tiltZ: 0.32,  sc: 0.98 },
      { x: 0.26,  z: 0.08,  h: 0.43, tiltX: 0.16,  tiltZ: -0.30, sc: 0.96 },
      { x: -0.09, z: 0.20,  h: 0.39, tiltX: 0.26,  tiltZ: 0.12,  sc: 0.95 },
      { x: 0.11,  z: 0.22,  h: 0.36, tiltX: 0.30,  tiltZ: -0.14, sc: 0.92 },
      { x: -0.04, z: -0.24, h: 0.46, tiltX: -0.28, tiltZ: 0.06,  sc: 0.98 },
      { x: 0.34,  z: -0.04, h: 0.35, tiltX: -0.06, tiltZ: -0.38, sc: 0.88 },
      { x: -0.34, z: -0.06, h: 0.36, tiltX: -0.08, tiltZ: 0.36,  sc: 0.88 },
      { x: 0.02,  z: 0.30,  h: 0.28, tiltX: 0.38,  tiltZ: 0.04,  sc: 0.85 }
    ];
    for (var b = 0; b < blooms.length; b++) {
      var bl = blooms[b];
      var stalk = new THREE.Group();
      stalk.position.set(bl.x * 0.45, 0.08, bl.z * 0.45);
      stalk.rotation.set(bl.tiltX, rnd() * 0.4, bl.tiltZ);

      var stem = new THREE.Mesh(assets.geos.stemCyl, assets.mats.stemDark);
      stem.scale.set(0.85, bl.h, 0.85);
      stem.position.y = bl.h * 0.5;
      stem.castShadow = true;
      stalk.add(stem);

      var head = new THREE.Group();
      head.position.y = bl.h;
      head.rotation.x = -Math.PI * 0.36 + (rnd() - 0.5) * 0.22;
      head.rotation.z = rnd() * Math.PI * 2;
      head.scale.setScalar(bl.sc);

      var star = new THREE.Mesh(assets.geos.starBlossom, assets.mats.starBlossom);
      star.castShadow = true;
      head.add(star);

      var stamen = new THREE.Mesh(assets.geos.coreDot, assets.mats.stamenGold);
      stamen.scale.setScalar(0.75);
      stamen.position.z = 0.018;
      head.add(stamen);

      stalk.add(head);
      swayGroup.add(stalk);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.042;
    return root;
  }

  // 3) 向阳金葵丛（图 4：6 株高低错落微弯向日葵 + 螺旋籽粒花盘 + 双层 16 片金瓣）
  function buildSunflowerClump(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 409);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    var stalks = [
      { x: 0.0,   z: 0.06,  h: 0.96, tiltX: 0.08,  tiltZ: 0.02,  faceY: 0.15,  headSc: 1.08 },
      { x: 0.22,  z: -0.14, h: 1.18, tiltX: -0.05, tiltZ: -0.08, faceY: -0.25, headSc: 1.12 },
      { x: -0.24, z: -0.08, h: 1.02, tiltX: 0.04,  tiltZ: 0.10,  faceY: 0.42,  headSc: 0.98 },
      { x: -0.10, z: -0.24, h: 1.16, tiltX: -0.10, tiltZ: 0.05,  faceY: 0.85,  headSc: 0.94 },
      { x: 0.28,  z: 0.14,  h: 0.82, tiltX: 0.14,  tiltZ: -0.14, faceY: -0.55, headSc: 0.92 },
      { x: -0.28, z: 0.16,  h: 0.74, tiltX: 0.12,  tiltZ: 0.12,  faceY: 0.58,  headSc: 0.86 }
    ];

    for (var i = 0; i < stalks.length; i++) {
      var st = stalks[i];
      var plant = new THREE.Group();
      plant.position.set(st.x, 0.02, st.z);
      plant.rotation.set(st.tiltX, 0, st.tiltZ);

      // 翠绿花茎
      var stem = new THREE.Mesh(assets.geos.stemCyl, assets.mats.stemGreen);
      stem.scale.set(1.45, st.h, 1.45);
      stem.position.y = st.h * 0.5;
      stem.castShadow = true;
      plant.add(stem);

      // 2~3 片心形大叶
      for (var l = 0; l < 3; l++) {
        var lf = new THREE.Mesh(assets.geos.heartLeaf, l % 2 === 0 ? assets.mats.leafBright : assets.mats.leafDeep);
        lf.position.y = st.h * (0.24 + l * 0.22);
        lf.rotation.order = "YXZ";
        lf.rotation.y = (i * 1.4 + l * 2.15);
        lf.rotation.x = 1.05 + (rnd() - 0.5) * 0.16;
        lf.scale.setScalar(0.95 + (2 - l) * 0.14);
        lf.castShadow = true;
        plant.add(lf);
      }

      // 双层花盘头
      var head = new THREE.Group();
      head.position.y = st.h;
      head.rotation.order = "YXZ";
      head.rotation.y = st.faceY;
      head.rotation.x = -0.22 + (rnd() - 0.5) * 0.16;
      head.scale.setScalar(st.headSc);

      // 背面翠绿花萼
      var calyx = new THREE.Mesh(assets.geos.calyxGeo, assets.mats.sunCalyx);
      calyx.rotation.x = -Math.PI * 0.5;
      calyx.position.z = -0.04;
      head.add(calyx);

      // 螺旋籽粒圆凸花盘
      var disk = new THREE.Mesh(assets.geos.sunDiskGeo, assets.mats.sunDisk);
      disk.scale.set(1, 1, 0.42);
      disk.castShadow = true;
      head.add(disk);

      // 外层 10 瓣 + 内层 8 瓣交错金黄尖瓣
      for (var p = 0; p < 10; p++) {
        var pa = (p / 10) * Math.PI * 2;
        var pet = new THREE.Mesh(assets.geos.sunPetal, assets.mats.sunPetalOuter);
        pet.position.set(Math.cos(pa) * 0.11, Math.sin(pa) * 0.11, -0.01);
        pet.rotation.z = pa - Math.PI * 0.5;
        pet.rotation.x = 0.14;
        pet.castShadow = true;
        head.add(pet);
      }
      for (var q = 0; q < 8; q++) {
        var qa = (q / 8) * Math.PI * 2 + 0.2;
        var pet2 = new THREE.Mesh(assets.geos.sunPetal, assets.mats.sunPetalInner);
        pet2.position.set(Math.cos(qa) * 0.105, Math.sin(qa) * 0.105, 0.01);
        pet2.rotation.z = qa - Math.PI * 0.5;
        pet2.rotation.x = -0.08;
        pet2.scale.setScalar(0.86);
        head.add(pet2);
      }

      plant.add(head);
      swayGroup.add(plant);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.048;
    return root;
  }

  // 4) 苔石小石灯（汉风六角青石灯 + 青苔蕨叶 + 暮夜暖光）
  function buildMossLantern(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 511);
    var root = new THREE.Group();

    var halo = new THREE.Mesh(assets.geos.haloPlane, assets.mats.haloMat);
    halo.rotation.x = -Math.PI * 0.5;
    halo.position.y = 0.018;
    halo.scale.setScalar(0.88);
    halo.userData.isWarmHalo = true;
    root.add(halo);

    var ped = new THREE.Mesh(assets.geos.hexPedestal, assets.mats.stoneDark);
    ped.position.y = 0.06; ped.castShadow = true; ped.receiveShadow = true;
    root.add(ped);

    var shaft = new THREE.Mesh(assets.geos.hexShaft, assets.mats.stoneLight);
    shaft.position.y = 0.32; shaft.castShadow = true;
    root.add(shaft);

    var firebox = new THREE.Mesh(assets.geos.hexFirebox, assets.mats.stoneLampCore);
    firebox.position.y = 0.62;
    root.add(firebox);

    var roof = new THREE.Mesh(assets.geos.hexRoof, assets.mats.stoneDark);
    roof.position.y = 0.80; roof.castShadow = true;
    root.add(roof);

    var fin = new THREE.Mesh(assets.geos.finial, assets.mats.stoneLight);
    fin.position.y = 0.91;
    root.add(fin);

    // 底座青苔与 6 片小蕨叶
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2 + rnd() * 0.3;
      var leaf = new THREE.Mesh(assets.geos.curvedLeaf, i % 2 === 0 ? assets.mats.leafDeep : assets.mats.mossGreen);
      leaf.position.set(Math.cos(a) * 0.20, 0.04, Math.sin(a) * 0.20);
      leaf.rotation.order = "YXZ";
      leaf.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      leaf.rotation.x = 1.15;
      leaf.scale.setScalar(0.65);
      root.add(leaf);
    }
    return root;
  }

  // 5) 落英汀步石（三枚错落青石板 + 石缝雏菊与细草）
  function buildFlowerStepping(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 613);
    var root = new THREE.Group();
    var slabs = [
      { x: -0.26, z: 0.14, sx: 1.05, sz: 0.82, rot: 0.2 },
      { x: 0.22,  z: -0.04, sx: 0.96, sz: 0.78, rot: -0.35 },
      { x: -0.02, z: -0.32, sx: 0.84, sz: 0.72, rot: 0.5 }
    ];
    for (var i = 0; i < slabs.length; i++) {
      var sl = slabs[i];
      var m = new THREE.Mesh(assets.geos.stoneSlab, i === 1 ? assets.mats.stoneDark : assets.mats.stoneLight);
      m.position.set(sl.x, 0.028, sl.z);
      m.scale.set(sl.sx, 1, sl.sz);
      m.rotation.y = sl.rot;
      m.receiveShadow = true;
      root.add(m);
    }
    var tufts = [
      { x: -0.02, z: 0.18 }, { x: 0.06, z: -0.16 }, { x: -0.28, z: -0.14 }, { x: 0.32, z: 0.16 }, { x: 0.18, z: -0.30 }
    ];
    for (var j = 0; j < tufts.length; j++) {
      var tf = tufts[j];
      for (var k = 0; k < 2; k++) {
        var gLeaf = new THREE.Mesh(assets.geos.curvedLeaf, assets.mats.leafBright);
        gLeaf.position.set(tf.x, 0.02, tf.z);
        gLeaf.rotation.order = "YXZ";
        gLeaf.rotation.y = j * 1.3 + k * 2.4;
        gLeaf.rotation.x = 1.0;
        gLeaf.scale.setScalar(0.42);
        root.add(gLeaf);
      }
      var daisy = new THREE.Mesh(assets.geos.coreDot, j % 2 === 0 ? assets.mats.daisyWhite : assets.mats.daisyBlush);
      daisy.scale.set(1.5, 0.6, 1.5);
      daisy.position.set(tf.x, 0.075, tf.z);
      root.add(daisy);
    }
    return root;
  }

  // 6) 垂金祈愿柳（图 2：1:1 还原虬曲古干 + 满冠垂坠金丝柳帘 + 素青祈愿飘带 + 树下茶席景石）
  function buildGoldenWillow(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 701);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 1. 虬曲 S 形主干（TubeGeometry 沿 CatmullRomCurve3 盘旋生长）
    var trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.0, 0.04),
      new THREE.Vector3(0.08, 0.38, -0.02),
      new THREE.Vector3(0.14, 0.78, 0.04),
      new THREE.Vector3(-0.04, 1.24, -0.04),
      new THREE.Vector3(-0.18, 1.62, 0.02)
    ]);
    var trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 14, 0.095, 8, false), assets.mats.barkDark);
    trunk.castShadow = true; trunk.receiveShadow = true;
    root.add(trunk);

    // 树根抓地分叉
    var rootAngles = [0.2, 1.4, 2.7, 4.1, 5.3];
    for (var r = 0; r < rootAngles.length; r++) {
      var ra = rootAngles[r];
      var rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.04, 0.18, 0.02),
        new THREE.Vector3(-0.04 + Math.cos(ra) * 0.22, 0.08, 0.02 + Math.sin(ra) * 0.22),
        new THREE.Vector3(-0.04 + Math.cos(ra) * 0.36, 0.01, 0.02 + Math.sin(ra) * 0.36)
      ]);
      var rMesh = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 6, 0.042, 6, false), assets.mats.barkDark);
      rMesh.castShadow = true;
      root.add(rMesh);
    }

    // 4 根优雅伸展主枝
    var branches = [
      [[0.08, 0.92, 0.02], [0.46, 1.22, 0.14], [0.76, 1.32, 0.16]],
      [[-0.02, 1.18, -0.02], [-0.46, 1.42, 0.12], [-0.78, 1.38, 0.16]],
      [[0.02, 1.35, -0.04], [0.36, 1.62, -0.26], [0.60, 1.66, -0.34]],
      [[-0.12, 1.48, 0.0], [-0.32, 1.82, -0.14], [-0.08, 2.02, -0.04]]
    ];
    for (var b = 0; b < branches.length; b++) {
      var pts = branches[b].map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      var bMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.045, 6, false), assets.mats.barkWarm);
      bMesh.castShadow = true;
      root.add(bMesh);
    }

    // 2. 10 簇蓬松垂坠金丝柳冠（顶部鹅黄叶冠 + 环绕垂落金丝柳条）
    var clusters = [
      { x: -0.08, y: 2.05, z: -0.02, sc: 1.18 },
      { x: 0.28,  y: 1.88, z: -0.18, sc: 1.05 },
      { x: -0.44, y: 1.78, z: -0.10, sc: 1.02 },
      { x: 0.64,  y: 1.64, z: -0.22, sc: 1.04 },
      { x: -0.78, y: 1.44, z: 0.14,  sc: 1.08 },
      { x: -0.36, y: 1.38, z: 0.28,  sc: 1.06 },
      { x: 0.36,  y: 1.36, z: 0.26,  sc: 1.05 },
      { x: 0.76,  y: 1.30, z: 0.18,  sc: 1.02 },
      { x: 0.06,  y: 1.66, z: 0.22,  sc: 0.96 },
      { x: -0.04, y: 1.54, z: -0.34, sc: 0.95 }
    ];
    for (var c = 0; c < clusters.length; c++) {
      var cl = clusters[c];
      var cg = new THREE.Group();
      cg.position.set(cl.x, cl.y, cl.z);
      cg.scale.setScalar(cl.sc);

      // 顶部圆润蓬松鹅黄柳冠帽
      var cap = new THREE.Mesh(assets.geos.canopyCap, c % 2 === 0 ? assets.mats.willowGoldLight : assets.mats.willowGoldMid);
      cap.scale.set(1.18, 0.68, 1.12);
      cap.castShadow = true;
      cg.add(cap);

      // 11 条环绕向下垂落的弯曲金丝柳条
      for (var s = 0; s < 11; s++) {
        var sa = (s / 11) * Math.PI * 2 + rnd() * 0.25;
        var sr = 0.14 + rnd() * 0.12;
        var matS = s % 3 === 0 ? assets.mats.willowGoldLight : (s % 3 === 1 ? assets.mats.willowGoldMid : assets.mats.willowGoldDeep);
        var strand = new THREE.Mesh(assets.geos.willowStrand, matS);
        strand.position.set(Math.cos(sa) * sr, -0.02, Math.sin(sa) * sr);
        strand.rotation.order = "YXZ";
        strand.rotation.y = sa;
        strand.rotation.x = 0.12 + rnd() * 0.14;
        strand.scale.set(0.95 + rnd() * 0.35, 0.85 + rnd() * 0.45, 1.0);
        cg.add(strand);
      }
      swayGroup.add(cg);
    }

    // 3. 4 条枝间缠绕垂落的月白素青祈愿丝带（图 2 灵魂细节）
    var ribbons = [
      { x: -0.58, y: 1.32, z: 0.20, ry: 0.3 },
      { x: 0.48,  y: 1.24, z: 0.22, ry: -0.4 },
      { x: -0.18, y: 1.56, z: 0.16, ry: 0.8 },
      { x: 0.22,  y: 1.72, z: -0.08, ry: -0.6 }
    ];
    for (var rb = 0; rb < ribbons.length; rb++) {
      var rInfo = ribbons[rb];
      var rib = new THREE.Mesh(assets.geos.wishRibbon, assets.mats.wishRibbon);
      rib.position.set(rInfo.x, rInfo.y, rInfo.z);
      rib.rotation.y = rInfo.ry;
      rib.scale.set(1.0, 1.15, 1.0);
      swayGroup.add(rib);
    }

    // 4. 树下标志性小景：右侧茶席小毯 + 青瓷茶壶双杯，左侧景石 + 散落金叶
    var teaGroup = new THREE.Group();
    teaGroup.position.set(0.38, 0.015, 0.22);
    teaGroup.rotation.y = -0.35;
    var matCloth = new THREE.Mesh(assets.geos.teaMatGeo, assets.mats.teaMatCloth);
    matCloth.receiveShadow = true;
    teaGroup.add(matCloth);
    var pot = new THREE.Mesh(assets.geos.teaPotGeo, assets.mats.teaPorcelain);
    pot.scale.set(1, 0.85, 1); pot.position.set(-0.08, 0.055, -0.02);
    teaGroup.add(pot);
    var cup1 = new THREE.Mesh(assets.geos.teaCupGeo, assets.mats.teaPorcelain);
    cup1.position.set(0.08, 0.04, 0.04);
    var cup2 = new THREE.Mesh(assets.geos.teaCupGeo, assets.mats.teaPorcelain);
    cup2.position.set(0.14, 0.04, -0.05);
    teaGroup.add(cup1, cup2);
    root.add(teaGroup);

    var rock = new THREE.Mesh(assets.geos.smallRock, assets.mats.stoneLight);
    rock.scale.set(1.25, 0.65, 0.95);
    rock.position.set(-0.34, 0.07, 0.18);
    rock.castShadow = true;
    root.add(rock);

    for (var fl = 0; fl < 6; fl++) {
      var fall = new THREE.Mesh(assets.geos.coreDot, assets.mats.willowGoldMid);
      fall.scale.set(1.6, 0.25, 1.0);
      fall.position.set((rnd() - 0.5) * 0.9, 0.016, 0.15 + rnd() * 0.45);
      root.add(fall);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.032;
    return root;
  }

  // 7) 秋韵丹枫树（图 3：1:1 还原苍劲 S 形盆景古干 + 苔石盘根 + 下青黄/中琥珀/顶朱红三层五裂枫叶华盖）
  function buildAutumnMaple(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 809);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 1. 底部苔石基座
    var baseRock = new THREE.Mesh(assets.geos.smallRock, assets.mats.stoneDark);
    baseRock.scale.set(1.6, 0.65, 1.35);
    baseRock.position.set(-0.04, 0.06, 0.02);
    baseRock.receiveShadow = true;
    root.add(baseRock);
    for (var m = 0; m < 5; m++) {
      var ma = (m / 5) * Math.PI * 2;
      var moss = new THREE.Mesh(assets.geos.coreDot, assets.mats.mossGreen);
      moss.scale.set(3.2, 1.4, 2.8);
      moss.position.set(-0.04 + Math.cos(ma) * 0.18, 0.08, 0.02 + Math.sin(ma) * 0.16);
      root.add(moss);
    }

    // 2. 苍劲优美的 S 形古枫树干
    var trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.06, 0.04, 0.02),
      new THREE.Vector3(0.16, 0.42, 0.04),
      new THREE.Vector3(0.08, 0.86, -0.02),
      new THREE.Vector3(-0.14, 1.28, 0.03),
      new THREE.Vector3(0.02, 1.72, -0.02)
    ]);
    var trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 14, 0.088, 8, false), assets.mats.barkDark);
    trunk.castShadow = true; trunk.receiveShadow = true;
    root.add(trunk);

    // 5 根错落苍劲侧枝
    var bList = [
      [[0.12, 0.64, 0.02], [0.46, 0.86, 0.12], [0.68, 0.94, 0.14]],
      [[0.02, 0.96, 0.0], [-0.38, 1.18, 0.14], [-0.68, 1.24, 0.18]],
      [[-0.08, 1.22, -0.02], [0.34, 1.48, -0.18], [0.62, 1.56, -0.22]],
      [[-0.10, 1.36, 0.02], [-0.46, 1.68, -0.08], [-0.64, 1.82, -0.10]],
      [[0.0, 1.56, -0.02], [0.22, 1.92, 0.08], [0.16, 2.12, 0.06]]
    ];
    for (var b = 0; b < bList.length; b++) {
      var bPts = bList[b].map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      var bm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bPts), 8, 0.038, 6, false), assets.mats.barkWarm);
      bm.castShadow = true;
      root.add(bm);
    }

    // 3. 三层自然渐变五裂枫叶华盖（下层青黄、中层琥珀橙、顶层朱橘丹红）
    var foliageClusters = [
      // 下层：金黄 & 嫩青黄（高度 0.88 ~ 1.18）
      { x: 0.56,  y: 0.96, z: 0.14,  tier: 0, sc: 1.05 },
      { x: -0.46, y: 1.02, z: 0.18,  tier: 0, sc: 1.02 },
      { x: 0.18,  y: 1.06, z: 0.28,  tier: 0, sc: 0.96 },
      { x: -0.12, y: 1.10, z: -0.26, tier: 0, sc: 0.94 },
      // 中层：暖琥珀橙红（高度 1.26 ~ 1.62）
      { x: -0.64, y: 1.32, z: 0.14,  tier: 1, sc: 1.08 },
      { x: 0.56,  y: 1.44, z: -0.16, tier: 1, sc: 1.10 },
      { x: 0.08,  y: 1.46, z: 0.26,  tier: 1, sc: 1.04 },
      { x: -0.26, y: 1.54, z: -0.22, tier: 1, sc: 1.06 },
      { x: 0.34,  y: 1.58, z: 0.14,  tier: 1, sc: 1.00 },
      // 顶层：炽烈朱橘红枫（高度 1.76 ~ 2.16）
      { x: -0.52, y: 1.82, z: -0.06, tier: 2, sc: 1.08 },
      { x: 0.36,  y: 1.88, z: -0.08, tier: 2, sc: 1.06 },
      { x: -0.16, y: 2.02, z: 0.12,  tier: 2, sc: 1.12 },
      { x: 0.16,  y: 2.12, z: 0.04,  tier: 2, sc: 1.14 }
    ];

    for (var fc = 0; fc < foliageClusters.length; fc++) {
      var fcl = foliageClusters[fc];
      var fg = new THREE.Group();
      fg.position.set(fcl.x, fcl.y, fcl.z);
      fg.scale.setScalar(fcl.sc);

      // 每簇由 11 片错落伸展的五裂枫叶拼成饱满蓬松秋冠
      for (var lf = 0; lf < 11; lf++) {
        var la = (lf / 11) * Math.PI * 2 + rnd() * 0.4;
        var lr = 0.06 + rnd() * 0.16;
        var matM = fcl.tier === 2
          ? (lf % 3 === 0 ? assets.mats.mapleMidOrange : assets.mats.mapleTopRed)
          : (fcl.tier === 1
            ? (lf % 3 === 0 ? assets.mats.mapleTopRed : (lf % 3 === 1 ? assets.mats.mapleMidOrange : assets.mats.mapleLowGold))
            : (lf % 4 === 0 ? assets.mats.mapleAccentGreen : (lf % 2 === 0 ? assets.mats.mapleLowGold : assets.mats.mapleMidOrange)));
        var leaf = new THREE.Mesh(assets.geos.mapleLeaf, matM);
        leaf.position.set(Math.cos(la) * lr, (rnd() - 0.4) * 0.14, Math.sin(la) * lr);
        leaf.rotation.order = "YXZ";
        leaf.rotation.y = la;
        leaf.rotation.x = 0.65 + (rnd() - 0.5) * 0.7;
        leaf.scale.setScalar(0.88 + rnd() * 0.38);
        leaf.castShadow = true;
        fg.add(leaf);
      }
      swayGroup.add(fg);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.026;
    return root;
  }

  // 8) 绛霞镂空太湖石（图 1：1:1 还原三峰透空三孔珊瑚红太湖石 + 前景双石墩 + 石隙探枝绿叶 + 脚下簇拥小白花）
  function buildCoralTaihuRock(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 907);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 1. 三峰真镂空三孔主体太湖石
    var mainRock = new THREE.Mesh(assets.geos.taihuMain, assets.mats.coralRockMat);
    mainRock.position.set(0, 0.04, 0);
    mainRock.scale.set(1.12, 1.15, 1.08);
    mainRock.castShadow = true;
    mainRock.receiveShadow = true;
    root.add(mainRock);

    // 2. 前景立体护峰（正中前麓小圆峰 + 右前小石柱 + 左前粉石块，增强 3D 纵深体积感）
    var frontCenter = new THREE.Mesh(assets.geos.smallRock, assets.mats.coralRockMat);
    frontCenter.scale.set(1.45, 1.65, 1.15);
    frontCenter.position.set(0.06, 0.22, 0.22);
    frontCenter.castShadow = true; frontCenter.receiveShadow = true;
    root.add(frontCenter);

    var frontRight = new THREE.Mesh(assets.geos.smallRock, assets.mats.coralRockMat);
    frontRight.scale.set(1.25, 2.05, 1.12);
    frontRight.position.set(0.42, 0.28, 0.18);
    frontRight.castShadow = true; frontRight.receiveShadow = true;
    root.add(frontRight);

    var frontLeft = new THREE.Mesh(assets.geos.smallRock, assets.mats.coralRockBaseMat);
    frontLeft.scale.set(1.18, 0.95, 1.05);
    frontLeft.position.set(-0.34, 0.14, 0.24);
    frontLeft.castShadow = true;
    root.add(frontLeft);

    // 3. 石隙四周探出的 6 束细枝翠绿小叶
    var sprigs = [
      { x: -0.60, y: 0.62, z: -0.02, rx: 0.2,  ry: -1.45, rz: 0.55, sc: 0.95 },
      { x: -0.58, y: 0.30, z: 0.12,  rx: 0.35, ry: -1.2,  rz: 0.72, sc: 0.88 },
      { x: 0.54,  y: 0.76, z: -0.04, rx: 0.15, ry: 1.35,  rz: -0.52, sc: 0.94 },
      { x: 0.62,  y: 0.34, z: 0.10,  rx: 0.3,  ry: 1.15,  rz: -0.78, sc: 0.92 },
      { x: 0.18,  y: 0.86, z: -0.14, rx: -0.35, ry: 0.25, rz: -0.25, sc: 0.82 },
      { x: -0.16, y: 0.18, z: -0.22, rx: -0.45, ry: -0.4, rz: 0.35, sc: 0.85 }
    ];
    for (var sp = 0; sp < sprigs.length; sp++) {
      var sg = sprigs[sp];
      var branch = new THREE.Group();
      branch.position.set(sg.x, sg.y, sg.z);
      branch.rotation.set(sg.rx, sg.ry, sg.rz);
      branch.scale.setScalar(sg.sc);

      var twig = new THREE.Mesh(assets.geos.stemCyl, assets.mats.stemDark);
      twig.scale.set(0.65, 0.34, 0.65);
      twig.position.y = 0.17;
      branch.add(twig);

      for (var l = 0; l < 6; l++) {
        var lf = new THREE.Mesh(assets.geos.curvedLeaf, l % 2 === 0 ? assets.mats.leafTealDeep : assets.mats.leafTealMid);
        lf.position.set((l % 2 === 0 ? -0.03 : 0.03), 0.08 + l * 0.045, 0);
        lf.rotation.order = "YXZ";
        lf.rotation.y = (l % 2 === 0 ? -1.1 : 1.1) + (rnd() - 0.5) * 0.3;
        lf.rotation.x = 0.85;
        lf.scale.setScalar(0.38 + rnd() * 0.12);
        branch.add(lf);
      }
      swayGroup.add(branch);
    }

    // 4. 石脚一圈翠叶与 11 朵雪白微黄蕊小圆花簇
    var flowerRing = [
      [-0.46, 0.28], [-0.24, 0.34], [-0.08, 0.36], [0.16, 0.38], [0.36, 0.34], [0.54, 0.26],
      [-0.56, 0.08], [0.58, 0.06], [-0.30, -0.24], [0.08, -0.26], [0.38, -0.22]
    ];
    for (var fi = 0; fi < flowerRing.length; fi++) {
      var fp = flowerRing[fi];
      for (var k = 0; k < 2; k++) {
        var baseLf = new THREE.Mesh(assets.geos.curvedLeaf, assets.mats.leafTealDeep);
        baseLf.position.set(fp[0], 0.04, fp[1]);
        baseLf.rotation.order = "YXZ";
        baseLf.rotation.y = fi * 1.1 + k * 2.1;
        baseLf.rotation.x = 1.15;
        baseLf.scale.setScalar(0.45);
        root.add(baseLf);
      }
      var whiteFl = new THREE.Mesh(assets.geos.coreDot, fi % 4 === 0 ? assets.mats.daisyBlush : assets.mats.daisyWhite);
      whiteFl.scale.set(1.85, 1.35, 1.85);
      whiteFl.position.set(fp[0], 0.11 + (fi % 3) * 0.025, fp[1]);
      root.add(whiteFl);
      var yellowCore = new THREE.Mesh(assets.geos.coreDot, assets.mats.stamenGold);
      yellowCore.scale.setScalar(0.62);
      yellowCore.position.set(fp[0], 0.145 + (fi % 3) * 0.025, fp[1]);
      root.add(yellowCore);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.022;
    return root;
  }

  // 9) 牵牛花架荷缸榻（图 2：1:1 还原双柱原木花架 + 蜿蜒青藤与 20 朵真 3D 蓝喇叭牵牛花 + 素白游鱼荷缸与鹅卵石 + 原木矮榻团扇）
  function buildMorningGloryTrellis(THREE, assets, seed) {
    var rnd = createSeededRand(seed || 953);
    var root = new THREE.Group();
    var swayGroup = new THREE.Group();
    root.add(swayGroup);

    // 1. 双柱原木花架（左柱高 1.18m，右柱高 0.96m，斜向优雅横梁）
    var leftPost = new THREE.Mesh(assets.geos.trellisPostGeo, assets.mats.barkDark);
    leftPost.scale.set(1.0, 1.18, 1.0);
    leftPost.position.set(-0.48, 0.59, -0.26);
    leftPost.castShadow = true;
    root.add(leftPost);

    var rightPost = new THREE.Mesh(assets.geos.trellisPostGeo, assets.mats.barkDark);
    rightPost.scale.set(1.0, 0.96, 1.0);
    rightPost.position.set(0.56, 0.48, 0.12);
    rightPost.castShadow = true;
    root.add(rightPost);

    // 顶部斜向横杆
    var beamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 1.12, -0.32),
      new THREE.Vector3(0.04, 1.02, -0.07),
      new THREE.Vector3(0.68, 0.88, 0.18)
    ]);
    var beamMesh = new THREE.Mesh(new THREE.TubeGeometry(beamCurve, 10, 0.032, 7, false), assets.mats.barkWarm);
    beamMesh.castShadow = true;
    root.add(beamMesh);

    // 2. 饱满盘旋的翠绿牵牛主藤（从左柱顶盘旋过横梁直垂至右柱脚）
    var vinePts = [
      new THREE.Vector3(-0.64, 1.30, -0.34),
      new THREE.Vector3(-0.46, 1.12, -0.24),
      new THREE.Vector3(-0.18, 1.04, -0.14),
      new THREE.Vector3(0.14, 0.96, -0.02),
      new THREE.Vector3(0.46, 0.88, 0.10),
      new THREE.Vector3(0.60, 0.62, 0.16),
      new THREE.Vector3(0.54, 0.34, 0.18),
      new THREE.Vector3(0.58, 0.10, 0.12)
    ];
    var vineCurve = new THREE.CatmullRomCurve3(vinePts);
    var vineMesh = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 26, 0.024, 6, false), assets.mats.stemGreen);
    vineMesh.castShadow = true;
    swayGroup.add(vineMesh);

    // 沿藤蔓精准分布 26 片心形牵牛叶 + 20 朵真 3D 蓝白喇叭牵牛花
    for (var v = 0; v < 26; v++) {
      var u = v / 25;
      var pt = vineCurve.getPoint(u);
      var lf = new THREE.Mesh(assets.geos.heartLeaf, v % 2 === 0 ? assets.mats.mgLeafMat : assets.mats.leafBright);
      lf.position.set(pt.x + (rnd() - 0.5) * 0.16, pt.y + (rnd() - 0.5) * 0.10, pt.z + (rnd() - 0.5) * 0.16);
      lf.rotation.order = "YXZ";
      lf.rotation.y = v * 1.45 + rnd() * 0.5;
      lf.rotation.x = 0.85 + (rnd() - 0.5) * 0.45;
      lf.scale.setScalar(0.58 + rnd() * 0.24);
      lf.castShadow = true;
      swayGroup.add(lf);
    }

    for (var f = 0; f < 20; f++) {
      var fu = (f + 0.3) / 20.5;
      var fpt = vineCurve.getPoint(Math.min(0.98, fu));
      var bloom = new THREE.Group();
      bloom.position.set(
        fpt.x + (rnd() - 0.5) * 0.22,
        fpt.y + (rnd() - 0.35) * 0.16,
        fpt.z + 0.06 + (rnd() - 0.4) * 0.16
      );
      // 喇叭口朝前/朝外自然舒展绽放
      bloom.rotation.order = "YXZ";
      bloom.rotation.y = (rnd() - 0.5) * 1.2;
      bloom.rotation.x = Math.PI * 0.38 + (rnd() - 0.5) * 0.45;
      bloom.scale.setScalar(0.85 + rnd() * 0.28);

      var trumpet = new THREE.Mesh(assets.geos.mgTrumpet, assets.mats.mgBlossomMat);
      trumpet.castShadow = true;
      bloom.add(trumpet);

      var pistil = new THREE.Mesh(assets.geos.coreDot, assets.mats.stamenGold);
      pistil.scale.setScalar(0.45);
      pistil.position.y = 0.055;
      bloom.add(pistil);

      swayGroup.add(bloom);
    }

    // 3. 左柱脚下：素白宽口青瓷荷花缸 + 浮水锦鲤 + 缸外两枚灰青鹅卵石
    var vatGroup = new THREE.Group();
    vatGroup.position.set(-0.46, 0.0, 0.08);
    root.add(vatGroup);

    var vatMesh = new THREE.Mesh(assets.geos.ceramicVat, assets.mats.vatPorcelainMat);
    vatMesh.castShadow = true; vatMesh.receiveShadow = true;
    vatGroup.add(vatMesh);

    var vatRim = new THREE.Mesh(new THREE.TorusGeometry(0.272, 0.022, 8, 22), assets.mats.vatRimMat);
    vatRim.rotation.x = Math.PI * 0.5;
    vatRim.position.y = 0.328;
    vatGroup.add(vatRim);

    var waterDisk = new THREE.Mesh(assets.geos.vatWaterDisk, assets.mats.vatWaterMat);
    waterDisk.rotation.x = -Math.PI * 0.5;
    waterDisk.position.y = 0.292;
    vatGroup.add(waterDisk);

    // 缸内绕圈轻游的金橙锦鲤（在 update 中实时游动！）
    var koiOrbit = new THREE.Group();
    koiOrbit.position.y = 0.296;
    for (var ki = 0; ki < 2; ki++) {
      var koi = new THREE.Mesh(assets.geos.koiBodyGeo, assets.mats.koiOrangeMat);
      koi.scale.set(1.65, 0.55, 0.72);
      var ka = ki * Math.PI + 0.4;
      koi.position.set(Math.cos(ka) * 0.11, 0, Math.sin(ka) * 0.11);
      koi.rotation.y = -ka;
      koiOrbit.add(koi);
    }
    vatGroup.add(koiOrbit);
    root.userData.koiOrbit = koiOrbit;

    // 缸内 3 片浮萍小叶
    for (var lp = 0; lp < 3; lp++) {
      var pad = new THREE.Mesh(assets.geos.coreDot, assets.mats.mgLeafMat);
      pad.scale.set(2.1, 0.22, 1.8);
      pad.position.set(-0.08 + lp * 0.085, 0.298, (lp % 2 === 0 ? -0.06 : 0.07));
      vatGroup.add(pad);
    }

    // 缸外左前两枚圆润灰青鹅卵石
    var peb1 = new THREE.Mesh(assets.geos.smallRock, assets.mats.pebbleSlateMat);
    peb1.scale.set(0.75, 0.48, 0.62); peb1.position.set(-0.28, 0.05, 0.22);
    var peb2 = new THREE.Mesh(assets.geos.smallRock, assets.mats.stoneDark);
    peb2.scale.set(0.58, 0.42, 0.52); peb2.position.set(-0.14, 0.04, 0.29);
    vatGroup.add(peb1, peb2);

    // 4. 花架前侧：原木低矮小榻 + 榻面素白圆团扇 + 散落金瓣
    var benchGroup = new THREE.Group();
    benchGroup.position.set(0.02, 0.0, 0.44);
    benchGroup.rotation.y = -0.32;
    root.add(benchGroup);

    var bTop = new THREE.Mesh(assets.geos.benchTopGeo, assets.mats.benchWoodMat);
    bTop.position.y = 0.175; bTop.castShadow = true; bTop.receiveShadow = true;
    benchGroup.add(bTop);

    var legOffsets = [[-0.22, -0.09], [0.22, -0.09], [-0.22, 0.09], [0.22, 0.09]];
    for (var li = 0; li < legOffsets.length; li++) {
      var leg = new THREE.Mesh(assets.geos.benchLegGeo, assets.mats.barkWarm);
      leg.position.set(legOffsets[li][0], 0.08, legOffsets[li][1]);
      leg.castShadow = true;
      benchGroup.add(leg);
    }

    // 榻面斜放的古风素白圆团扇
    var fanGroup = new THREE.Group();
    fanGroup.position.set(-0.04, 0.212, 0.0);
    fanGroup.rotation.set(-Math.PI * 0.5, 0, -0.45);
    var fanFace = new THREE.Mesh(assets.geos.fanFaceGeo, assets.mats.fanSilkMat);
    var fanRim = new THREE.Mesh(assets.geos.fanRimGeo, assets.mats.barkDark);
    var fanHandle = new THREE.Mesh(assets.geos.stemCyl, assets.mats.barkDark);
    fanHandle.scale.set(0.7, 0.14, 0.7);
    fanHandle.position.set(0, -0.17, 0);
    fanGroup.add(fanFace, fanRim, fanHandle);
    benchGroup.add(fanGroup);

    // 榻面与脚边点缀 4 瓣金黄落花
    for (var gp = 0; gp < 4; gp++) {
      var goldP = new THREE.Mesh(assets.geos.coreDot, assets.mats.willowGoldMid);
      goldP.scale.set(1.3, 0.25, 0.9);
      goldP.position.set(0.12 + gp * 0.055, gp < 2 ? 0.206 : 0.016, (gp % 2 === 0 ? -0.04 : 0.06));
      benchGroup.add(goldP);
    }

    root.userData.swayGroup = swayGroup;
    root.userData.swayAmp = 0.025;
    return root;
  }

  function buildFloraModel(THREE, assets, typeId, seed) {
    if (EXTERNAL_BUILDERS[typeId]) return EXTERNAL_BUILDERS[typeId](THREE, assets, seed);
    if (typeId === "lantern_violet") return buildLanternViolet(THREE, assets, seed);
    if (typeId === "star_platycodon") return buildStarPlatycodon(THREE, assets, seed);
    if (typeId === "sunflower_clump") return buildSunflowerClump(THREE, assets, seed);
    if (typeId === "golden_willow") return buildGoldenWillow(THREE, assets, seed);
    if (typeId === "autumn_maple") return buildAutumnMaple(THREE, assets, seed);
    if (typeId === "coral_taihu_rock") return buildCoralTaihuRock(THREE, assets, seed);
    if (typeId === "morning_glory_trellis") return buildMorningGloryTrellis(THREE, assets, seed);
    if (typeId === "moss_lantern") return buildMossLantern(THREE, assets, seed);
    if (typeId === "flower_stepping") return buildFlowerStepping(THREE, assets, seed);
    return buildLanternViolet(THREE, assets, seed);
  }

  // 检查落点是否避开主宅、西厢、戏台、水池等实体建筑底座
  function isValidPlacementSpot(x, z) {
    if (x < -20.1 || x > 10.0 || z < -17.0 || z > 8.6) return false;
    // 主宅崇台范围
    if (x >= -4.35 && x <= 4.35 && z >= -6.85 && z <= -0.15) return false;
    // 西厢房底座
    if (x >= -9.9 && x <= -4.5 && z >= -8.7 && z <= -3.7) return false;
    // 戏台底座
    if (x >= -2.7 && x <= 2.7 && z >= -15.4 && z <= -11.8) return false;
    // 曲水锦园深水莲池
    if (x >= 4.4 && x <= 9.2 && z >= -1.7 && z <= 5.3) return false;
    return true;
  }

  // ==================== 4. 造景交互控制器工厂 ====================

  function createFloraFurnitureEngine(THREE, opts) {
    var o = opts || {};
    var parent = o.worldRoot || o.scene;
    var onChanged = typeof o.onChanged === "function" ? o.onChanged : null;
    var onStateUi = typeof o.onStateUi === "function" ? o.onStateUi : null;

    var rootGroup = new THREE.Group();
    rootGroup.name = "cottage_flora_furniture_root";
    if (parent) parent.add(rootGroup);

    var assets = buildSharedAssets(THREE);
    var items = []; // { id, type, x, y, z, rotY, scale, group, spawnAnim, phase }
    var undoStack = [];
    var placingType = null;
    var selectedId = null;
    var currentRotY = 0;
    var scaleIdx = 1; // default 1.0x
    var ghostGroup = null;
    var ghostValid = false;
    var lastGhostPos = { x: -15.6, y: 0.14, z: -0.7 };

    // 金色落点 / 选中光环
    var ringMat = new THREE.MeshBasicMaterial({
      color: 0xf6d58e,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    var cursorRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), ringMat);
    cursorRing.rotation.x = -Math.PI * 0.5;
    cursorRing.visible = false;
    rootGroup.add(cursorRing);

    function emitUi() {
      if (onStateUi) {
        onStateUi({
          placingType: placingType,
          selectedId: selectedId,
          count: items.length,
          maxCount: MAX_FLORA_COUNT,
          scale: SCALE_STEPS[scaleIdx],
          canUndo: undoStack.length > 0
        });
      }
    }

    function clearGhost() {
      if (ghostGroup) {
        rootGroup.remove(ghostGroup);
        ghostGroup = null;
      }
      cursorRing.visible = false;
    }

    function rebuildGhost(typeId) {
      clearGhost();
      if (!typeId) return;
      ghostGroup = buildFloraModel(THREE, assets, typeId, 999);
      ghostGroup.traverse(function (ch) {
        if (ch.isMesh && ch.material) {
          var gm = ch.material.clone();
          gm.transparent = true;
          gm.opacity = 0.56;
          gm.depthWrite = false;
          ch.material = gm;
          ch.castShadow = false;
        }
      });
      ghostGroup.position.set(lastGhostPos.x, lastGhostPos.y, lastGhostPos.z);
      ghostGroup.rotation.y = currentRotY;
      ghostGroup.scale.setScalar(SCALE_STEPS[scaleIdx]);
      rootGroup.add(ghostGroup);
      cursorRing.position.set(lastGhostPos.x, lastGhostPos.y + 0.03, lastGhostPos.z);
      cursorRing.visible = true;
    }

    function enterPlaceMode(typeId) {
      var valid = CATALOG.some(function (c) { return c.id === typeId; });
      if (!valid) return;
      selectedId = null;
      placingType = typeId;
      rebuildGhost(typeId);
      emitUi();
    }

    function exitPlaceMode() {
      placingType = null;
      selectedId = null;
      clearGhost();
      emitUi();
    }

    function isPlacing() {
      return Boolean(placingType || selectedId);
    }

    function addItemRecord(rec, withPop) {
      if (items.length >= MAX_FLORA_COUNT) return null;
      var id = String(rec.id || ("flora_" + Date.now() + "_" + Math.floor(Math.random() * 1000)));
      var type = CATALOG.some(function (c) { return c.id === rec.type; }) ? rec.type : "lantern_violet";
      var x = Number(rec.x) || -15.6;
      var y = typeof rec.y === "number" ? rec.y : 0.14;
      var z = Number(rec.z) || -0.7;
      var rotY = Number(rec.rotY) || 0;
      var sc = Math.max(0.65, Math.min(1.5, Number(rec.scale) || 1.0));
      var seed = Math.abs(Math.round((x * 73 + z * 137) * 10)) + items.length * 19;

      var group = buildFloraModel(THREE, assets, type, seed);
      group.position.set(x, y, z);
      group.rotation.y = rotY;
      group.scale.setScalar(withPop ? 0.08 : sc);
      group.traverse(function (ch) {
        if (ch.isMesh) ch.userData.floraItemId = id;
      });
      rootGroup.add(group);

      var entry = {
        id: id,
        type: type,
        x: x,
        y: y,
        z: z,
        rotY: rotY,
        scale: sc,
        group: group,
        spawnAnim: withPop ? 0.01 : 1.0,
        phase: Math.random() * Math.PI * 2
      };
      items.push(entry);
      return entry;
    }

    function removeItemById(id) {
      var idx = items.findIndex(function (it) { return it.id === id; });
      if (idx < 0) return false;
      var it = items[idx];
      rootGroup.remove(it.group);
      items.splice(idx, 1);
      if (selectedId === id) {
        selectedId = null;
        cursorRing.visible = Boolean(placingType);
      }
      if (onChanged) onChanged();
      emitUi();
      return true;
    }

    function raycastGround(raycaster, placeableMeshes) {
      if (!raycaster || !Array.isArray(placeableMeshes) || !placeableMeshes.length) return null;
      var hits = raycaster.intersectObjects(placeableMeshes, false);
      if (!hits.length) return null;
      var pt = hits[0].point;
      return { x: pt.x, y: Math.max(0.14, pt.y), z: pt.z, valid: isValidPlacementSpot(pt.x, pt.z) };
    }

    function updateGhostFromRay(raycaster, placeableMeshes) {
      if (!placingType || !ghostGroup) return false;
      var g = raycastGround(raycaster, placeableMeshes);
      if (!g) return false;
      lastGhostPos = { x: g.x, y: g.y, z: g.z };
      ghostValid = g.valid;
      ghostGroup.position.set(g.x, g.y, g.z);
      cursorRing.position.set(g.x, g.y + 0.03, g.z);
      cursorRing.material.color.setHex(g.valid ? 0xf6d58e : 0xe06b62);
      cursorRing.visible = true;
      return g.valid;
    }

    function handleTap(raycaster, placeableMeshes) {
      if (!isPlacing()) return null;

      // 1. 先检查是否点中已有花草（选中它进行旋转/缩放/移位/删除）
      if (items.length) {
        var allGroups = items.map(function (it) { return it.group; });
        var hitItems = raycaster.intersectObjects(allGroups, true);
        if (hitItems.length) {
          var hitId = hitItems[0].object && hitItems[0].object.userData && hitItems[0].object.userData.floraItemId;
          var found = items.find(function (it) { return it.id === hitId; });
          if (found) {
            selectedId = found.id;
            clearGhost();
            cursorRing.position.set(found.x, found.y + 0.03, found.z);
            cursorRing.material.color.setHex(0xf6d58e);
            cursorRing.visible = true;
            emitUi();
            var catItem = CATALOG.find(function (c) { return c.id === found.type; });
            return { action: "selected", id: found.id, name: catItem ? catItem.name : "花草" };
          }
        }
      }

      // 2. 点击地面：若已有选中花草则移位到新落点；否则摆放新花草
      var g = raycastGround(raycaster, placeableMeshes);
      if (!g || !g.valid) {
        return { action: "invalid", message: "请点击西麓花圃或庭院空旷草坪处摆放" };
      }

      if (selectedId) {
        var sel = items.find(function (it) { return it.id === selectedId; });
        if (sel) {
          sel.x = g.x; sel.y = g.y; sel.z = g.z;
          sel.group.position.set(g.x, g.y, g.z);
          sel.spawnAnim = 0.25;
          cursorRing.position.set(g.x, g.y + 0.03, g.z);
          if (onChanged) onChanged();
          emitUi();
          return { action: "moved", id: sel.id };
        }
      }

      if (placingType) {
        if (items.length >= MAX_FLORA_COUNT) {
          return { action: "limit", message: "庭院花草已达上限（" + MAX_FLORA_COUNT + " 组），可先删除部分再摆" };
        }
        var added = addItemRecord({
          type: placingType,
          x: Number(g.x.toFixed(3)),
          y: Number(g.y.toFixed(3)),
          z: Number(g.z.toFixed(3)),
          rotY: Number(currentRotY.toFixed(3)),
          scale: SCALE_STEPS[scaleIdx]
        }, true);
        if (added) {
          undoStack.push(added.id);
          lastGhostPos = { x: g.x, y: g.y, z: g.z };
          if (onChanged) onChanged();
          emitUi();
          var catInfo = CATALOG.find(function (c) { return c.id === added.type; });
          return { action: "placed", id: added.id, name: catInfo ? catInfo.name : "花草" };
        }
      }
      return null;
    }

    function rotateCurrent(deg) {
      var rad = ((deg || 45) * Math.PI) / 180;
      if (selectedId) {
        var sel = items.find(function (it) { return it.id === selectedId; });
        if (sel) {
          sel.rotY = (sel.rotY + rad) % (Math.PI * 2);
          sel.group.rotation.y = sel.rotY;
          if (onChanged) onChanged();
          return;
        }
      }
      currentRotY = (currentRotY + rad) % (Math.PI * 2);
      if (ghostGroup) ghostGroup.rotation.y = currentRotY;
    }

    function cycleScale() {
      scaleIdx = (scaleIdx + 1) % SCALE_STEPS.length;
      var sc = SCALE_STEPS[scaleIdx];
      if (selectedId) {
        var sel = items.find(function (it) { return it.id === selectedId; });
        if (sel) {
          sel.scale = sc;
          sel.group.scale.setScalar(sc);
          if (onChanged) onChanged();
        }
      } else if (ghostGroup) {
        ghostGroup.scale.setScalar(sc);
      }
      emitUi();
      return sc;
    }

    function deleteSelected() {
      if (!selectedId) return false;
      var ok = removeItemById(selectedId);
      if (ok && placingType) rebuildGhost(placingType);
      return ok;
    }

    function undoLast() {
      while (undoStack.length) {
        var lastId = undoStack.pop();
        if (removeItemById(lastId)) return true;
      }
      return false;
    }

    function clearAll() {
      for (var i = 0; i < items.length; i++) rootGroup.remove(items[i].group);
      items = [];
      undoStack = [];
      selectedId = null;
      if (onChanged) onChanged();
      emitUi();
    }

    function serialize() {
      return items.map(function (it) {
        return {
          id: it.id,
          type: it.type,
          x: Number(it.x.toFixed(3)),
          y: Number(it.y.toFixed(3)),
          z: Number(it.z.toFixed(3)),
          rotY: Number(it.rotY.toFixed(3)),
          scale: Number(it.scale.toFixed(2))
        };
      });
    }

    function restore(list) {
      for (var i = 0; i < items.length; i++) rootGroup.remove(items[i].group);
      items = [];
      undoStack = [];
      selectedId = null;
      if (Array.isArray(list)) {
        for (var j = 0; j < list.length && j < MAX_FLORA_COUNT; j++) {
          if (list[j] && list[j].type) addItemRecord(list[j], false);
        }
      }
      emitUi();
    }

    function update(elapsedSec, rawDt, nightFactor) {
      var dt = Math.min(0.05, Math.max(0.001, Number(rawDt) || 0.016));
      var t = Number(elapsedSec) || 0;
      var nf = Math.max(0, Math.min(1, Number(nightFactor) || 0));

      // 昼夜暖灯自发光呼吸联动（全局共享材质，O(1) 开销）
      var breath = Math.sin(t * 2.2) * 0.12;
      assets.mats.lanternGlass.emissiveIntensity = 0.25 + nf * 1.05 + breath * (0.3 + nf * 0.7);
      assets.mats.stoneLampCore.emissiveIntensity = 0.22 + nf * 1.15 + breath * (0.25 + nf * 0.75);
      assets.mats.haloMat.opacity = 0.18 + nf * 0.52 + breath * 0.08;

      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        // Q 弹生长落地动效
        if (it.spawnAnim < 1.0) {
          it.spawnAnim = Math.min(1.0, it.spawnAnim + dt * 4.5);
          var p = it.spawnAnim;
          var overshoot = p < 0.7 ? (p / 0.7) * 1.08 : (1.08 - ((p - 0.7) / 0.3) * 0.08);
          it.group.scale.setScalar(it.scale * Math.max(0.08, overshoot));
        }
        // 微风轻摆 + 荷花缸锦鲤轻游
        var sg = it.group.userData && it.group.userData.swayGroup;
        if (sg) {
          var amp = it.group.userData.swayAmp || 0.03;
          sg.rotation.z = Math.sin(t * 1.85 + it.phase) * amp;
          sg.rotation.x = Math.cos(t * 1.45 + it.phase * 1.3) * amp * 0.6;
        }
        var koi = it.group.userData && it.group.userData.koiOrbit;
        if (koi) {
          koi.rotation.y = t * 0.55 + it.phase;
        }
      }
    }

    return {
      CATALOG: CATALOG,
      MAX_FLORA_COUNT: MAX_FLORA_COUNT,
      rootGroup: rootGroup,
      enterPlaceMode: enterPlaceMode,
      exitPlaceMode: exitPlaceMode,
      isPlacing: isPlacing,
      updateGhostFromRay: updateGhostFromRay,
      handleTap: handleTap,
      rotateCurrent: rotateCurrent,
      cycleScale: cycleScale,
      deleteSelected: deleteSelected,
      undoLast: undoLast,
      clearAll: clearAll,
      serialize: serialize,
      restore: restore,
      update: update,
      getCount: function () { return items.length; }
    };
  }

  CW.FloraFurnitureEngine = {
    version: "1.1.0",
    CATALOG: CATALOG,
    MAX_FLORA_COUNT: MAX_FLORA_COUNT,
    isValidPlacementSpot: isValidPlacementSpot,
    registerExternalItem: registerExternalItem,
    create: createFloraFurnitureEngine
  };
})(typeof window !== "undefined" ? window : globalThis);

