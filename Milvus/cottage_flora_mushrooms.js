/**
 * Milvus/cottage_flora_mushrooms.js (v1.0)
 * 「栖霞小筑 · 躬耕南阳 3D 蘑菇家族扩展模块」（5 款 1:1 精雕复刻）
 *
 * 独立热插拔子模块（零改动 app.min.js，全程零 Emoji）：
 *  1. mush_catpaw     · 萌萌猫爪菌（蓝边蕾丝云朵头冠 + 蓝白波点蓬蓬裙 + 闭眼猫嘴甜笑）
 *  2. mush_ghost_sky  · 蓝天白云幽灵菌（蓝白渐变钟形帽 + 7 滴立体水滴 + 抱臂酷拽白菌柄）
 *  3. mush_antler_jade· 碧玉鹿角菌（温润翡翠多叉鹿角 + 叉腰摆拍 + 悠然微笑）
 *  4. mush_spiky_magic· 魔法少女刺头菌（樱花粉白斜帽 + 24 根立体白刺 + 粉刺软身开心笑）
 *  5. mush_strawhat   · 健美草帽菌（超大焦糖波浪大草帽 + 修长棕白菌柄扶帽 + 死鱼眼）
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var FFE = CW.FloraFurnitureEngine;
  if (!FFE || typeof FFE.registerExternalItem !== "function") return;

  var cache = null;

  function makeCanvasTex(THREE, drawFn, size) {
    if (typeof document === "undefined") return null;
    var s = size || 128;
    var c = document.createElement("canvas");
    c.width = s; c.height = s;
    var ctx = c.getContext("2d");
    drawFn(ctx, s);
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function makeFacePlane(THREE, drawFn, w, h) {
    var tex = makeCanvasTex(THREE, drawFn, 128);
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    return new THREE.Mesh(new THREE.PlaneGeometry(w || 0.24, h || 0.16), mat);
  }

  function ensureCache(THREE) {
    if (cache) return cache;

    // 1. 蓝白波点蓬蓬裙纹理（萌萌猫爪菌）
    var skirtTex = makeCanvasTex(THREE, function (ctx, s) {
      var g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0.0, "#EDF6FF");
      g.addColorStop(0.55, "#B7DCFA");
      g.addColorStop(1.0, "#7EB4E8");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      for (var i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.arc(((i * 37) % 116) + 6, ((i * 53) % 108) + 10, i % 3 === 0 ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 2. 蓝天白云渐变伞盖纹理（幽灵菌）
    var skyCapTex = makeCanvasTex(THREE, function (ctx, s) {
      var g = ctx.createLinearGradient(0, s, 0, 0);
      g.addColorStop(0.0, "#4F95EB");
      g.addColorStop(0.45, "#78B8F7");
      g.addColorStop(0.82, "#CBE6FD");
      g.addColorStop(1.0, "#F6FBFF");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });

    // 3. 魔法少女粉白渐变帽纹理 + 内侧淡紫菌褶纹理
    var magicCapTex = makeCanvasTex(THREE, function (ctx, s) {
      var g = ctx.createLinearGradient(0, s, 0, 0);
      g.addColorStop(0.0, "#FFF4FA");
      g.addColorStop(0.48, "#FBCBE6");
      g.addColorStop(1.0, "#EE96C8");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    var gillTex = makeCanvasTex(THREE, function (ctx, s) {
      ctx.fillStyle = "#D4C6DC";
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = "#8C7B99";
      ctx.lineWidth = 3;
      for (var i = 0; i < 22; i++) {
        var a = (i / 22) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(64, 64);
        ctx.lineTo(64 + Math.cos(a) * 64, 64 + Math.sin(a) * 64);
        ctx.stroke();
      }
    });

    // 4. 健美草帽径向棕渐变纹理 + 棕白渐变菌柄纹理
    var strawHatTex = makeCanvasTex(THREE, function (ctx, s) {
      var g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0.0, "#A96E42");
      g.addColorStop(0.45, "#C78E5A");
      g.addColorStop(0.82, "#E3BE8B");
      g.addColorStop(1.0, "#C99A6B");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = "rgba(110, 68, 36, 0.28)";
      ctx.lineWidth = 2;
      for (var i = 0; i < 24; i++) {
        var a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(64 + Math.cos(a) * 26, 64 + Math.sin(a) * 26);
        ctx.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62);
        ctx.stroke();
      }
    });
    var strawStemTex = makeCanvasTex(THREE, function (ctx, s) {
      var g = ctx.createLinearGradient(0, s, 0, 0);
      g.addColorStop(0.0, "#F3E5CE");
      g.addColorStop(0.45, "#DFC49E");
      g.addColorStop(0.82, "#A87C54");
      g.addColorStop(1.0, "#7E5638");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });

    // 共享几何体
    var dropPts = [
      new THREE.Vector2(0.001, -0.11),
      new THREE.Vector2(0.032, -0.075),
      new THREE.Vector2(0.022, -0.02),
      new THREE.Vector2(0.015, 0.03),
      new THREE.Vector2(0.001, 0.04)
    ];

    cache = {
      mats: {
        whiteSoft: new THREE.MeshStandardMaterial({ color: "#FAF8F6", roughness: 0.58 }),
        indigoEdge: new THREE.MeshStandardMaterial({ color: "#586CB8", roughness: 0.55 }),
        iceBlueTint: new THREE.MeshStandardMaterial({ color: "#C8E0FA", roughness: 0.52 }),
        skirtMat: new THREE.MeshStandardMaterial({ map: skirtTex, color: "#FFFFFF", roughness: 0.52, side: THREE.DoubleSide }),
        blueFoot: new THREE.MeshStandardMaterial({ color: "#88B6E8", roughness: 0.55 }),

        skyCap: new THREE.MeshStandardMaterial({ map: skyCapTex, color: "#FFFFFF", roughness: 0.42, side: THREE.DoubleSide }),
        skyDrop: new THREE.MeshStandardMaterial({ color: "#5B9FEF", roughness: 0.35 }),

        jadeBody: new THREE.MeshStandardMaterial({ color: "#B8ECD9", emissive: "#5CB89B", emissiveIntensity: 0.14, roughness: 0.38 }),
        jadeTip: new THREE.MeshStandardMaterial({ color: "#DCF8EE", emissive: "#78CCB0", emissiveIntensity: 0.16, roughness: 0.32 }),

        magicCap: new THREE.MeshStandardMaterial({ map: magicCapTex, color: "#FFFFFF", roughness: 0.48, side: THREE.DoubleSide }),
        magicGill: new THREE.MeshStandardMaterial({ map: gillTex, color: "#FFFFFF", roughness: 0.72, side: THREE.DoubleSide }),
        magicSpineWhite: new THREE.MeshStandardMaterial({ color: "#FFFDFD", roughness: 0.45 }),
        magicSpinePink: new THREE.MeshStandardMaterial({ color: "#F7AFCF", roughness: 0.5 }),

        strawHat: new THREE.MeshStandardMaterial({ map: strawHatTex, color: "#FFFFFF", roughness: 0.72, side: THREE.DoubleSide }),
        strawStem: new THREE.MeshStandardMaterial({ map: strawStemTex, color: "#FFFFFF", roughness: 0.72 }),
        strawArm: new THREE.MeshStandardMaterial({ color: "#B58A60", roughness: 0.76 })
      },
      geos: {
        dropGeo: new THREE.LatheGeometry(dropPts, 10),
        spikeGeo: new THREE.CylinderGeometry(0.009, 0.014, 0.095, 6),
        spikeTipGeo: new THREE.SphereGeometry(0.011, 6, 5),
        armCyl: new THREE.CylinderGeometry(0.028, 0.024, 0.16, 8),
        footCaps: new THREE.SphereGeometry(0.042, 8, 6)
      }
    };
    return cache;
  }

  // ==================== 1. 萌萌猫爪菌 (一般萌萌猫爪菌.png) ====================
  function buildCatPawMushroom(THREE) {
    var c = ensureCache(THREE);
    var root = new THREE.Group();
    var sway = new THREE.Group();
    root.add(sway);

    // 蓝白波点蓬蓬裙（LatheGeometry）
    var skirtPts = [
      new THREE.Vector2(0.11, 0.28),
      new THREE.Vector2(0.18, 0.19),
      new THREE.Vector2(0.16, 0.12),
      new THREE.Vector2(0.09, 0.11)
    ];
    var skirt = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 18), c.mats.skirtMat);
    skirt.castShadow = true;
    sway.add(skirt);

    // 交叉踮脚小蓝腿
    var legL = new THREE.Mesh(c.geos.armCyl, c.mats.blueFoot);
    legL.position.set(-0.03, 0.075, 0.01); legL.rotation.z = -0.26;
    var legR = new THREE.Mesh(c.geos.armCyl, c.mats.blueFoot);
    legR.position.set(0.03, 0.075, -0.01); legR.rotation.z = 0.26;
    sway.add(legL, legR);

    // 软萌白身躯与圆头
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), c.mats.whiteSoft);
    body.scale.set(0.95, 1.32, 0.88);
    body.position.set(0, 0.42, 0.02);
    body.castShadow = true;
    sway.add(body);

    // 标志性扇形 5 瓣蓝边蕾丝云朵头冠
    var crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.56, -0.05);
    var lobeAngles = [-1.45, -0.82, 0.0, 0.82, 1.45];
    var lobeScales = [0.76, 0.96, 1.18, 0.92, 0.72];
    for (var i = 0; i < lobeAngles.length; i++) {
      var a = lobeAngles[i];
      var sc = lobeScales[i];
      var r = 0.25 + (i === 2 ? 0.05 : 0);
      var lx = Math.sin(a) * r;
      var ly = Math.cos(a) * r * 0.92;
      // 外层冰蓝云边
      var outerLobe = new THREE.Mesh(new THREE.SphereGeometry(0.155 * sc, 12, 10), c.mats.iceBlueTint);
      outerLobe.scale.set(1.08, 1.0, 0.45);
      outerLobe.position.set(lx, ly, -0.025);
      crownGroup.add(outerLobe);
      // 中层靛蓝镶边环
      var rimLobe = new THREE.Mesh(new THREE.TorusGeometry(0.112 * sc, 0.018, 7, 16), c.mats.indigoEdge);
      rimLobe.position.set(lx, ly, 0.025);
      crownGroup.add(rimLobe);
      // 内层雪白云瓣
      var innerLobe = new THREE.Mesh(new THREE.SphereGeometry(0.122 * sc, 12, 10), c.mats.whiteSoft);
      innerLobe.scale.set(1.02, 0.95, 0.42);
      innerLobe.position.set(lx, ly, 0.012);
      innerLobe.castShadow = true;
      crownGroup.add(innerLobe);
    }
    sway.add(crownGroup);

    // 左手抬起挥手、右手自然下垂
    var armL = new THREE.Mesh(c.geos.armCyl, c.mats.whiteSoft);
    armL.position.set(-0.17, 0.39, 0.06); armL.rotation.z = 1.05;
    var armR = new THREE.Mesh(c.geos.armCyl, c.mats.whiteSoft);
    armR.position.set(0.16, 0.33, 0.04); armR.rotation.z = -0.68;
    sway.add(armL, armR);

    // 闭眼甜笑 u w u + 粉腮红
    var face = makeFacePlane(THREE, function (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = "rgba(255, 182, 188, 0.55)";
      ctx.beginPath(); ctx.ellipse(28, 76, 15, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(100, 76, 15, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#3E2F2A"; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(38, 56, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(90, 56, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(58, 72, 7, 0, Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(70, 72, 7, 0, Math.PI); ctx.stroke();
    }, 0.22, 0.16);
    face.position.set(0, 0.47, 0.162);
    sway.add(face);

    root.userData.swayGroup = sway;
    root.userData.swayAmp = 0.04;
    return root;
  }

  // ==================== 2. 蓝天白云幽灵菌 (中号蓝天白云幽灵菌.png) ====================
  function buildSkyGhostMushroom(THREE) {
    var c = ensureCache(THREE);
    var root = new THREE.Group();
    var sway = new THREE.Group();
    root.add(sway);

    // 抱臂酷拽白菌柄
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.46, 14), c.mats.whiteSoft);
    stem.position.y = 0.30;
    stem.castShadow = true;
    sway.add(stem);

    // 两只小短腿
    var fL = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); fL.scale.set(0.85, 1.35, 0.85); fL.position.set(-0.055, 0.05, 0);
    var fR = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); fR.scale.set(0.85, 1.35, 0.85); fR.position.set(0.055, 0.05, 0);
    sway.add(fL, fR);

    // 交叉抱臂
    var crossArm1 = new THREE.Mesh(c.geos.armCyl, c.mats.whiteSoft);
    crossArm1.scale.set(1.0, 1.25, 1.0); crossArm1.position.set(0.0, 0.31, 0.105); crossArm1.rotation.z = 1.42;
    var crossArm2 = new THREE.Mesh(c.geos.armCyl, c.mats.whiteSoft);
    crossArm2.scale.set(1.0, 1.25, 1.0); crossArm2.position.set(0.0, 0.275, 0.115); crossArm2.rotation.z = -1.42;
    sway.add(crossArm1, crossArm2);

    // 钟形蓝天白云渐变大伞盖（LatheGeometry）
    var capPts = [
      new THREE.Vector2(0.001, 0.96),
      new THREE.Vector2(0.11, 0.94),
      new THREE.Vector2(0.20, 0.82),
      new THREE.Vector2(0.32, 0.60),
      new THREE.Vector2(0.40, 0.47),
      new THREE.Vector2(0.36, 0.45)
    ];
    var cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 20), c.mats.skyCap);
    cap.castShadow = true;
    sway.add(cap);

    // 帽檐垂挂 7 滴大小错落的立体天蓝水滴
    var dropSpecs = [
      { a: -2.4, sc: 0.95 }, { a: -1.5, sc: 1.45 }, { a: -0.6, sc: 0.78 },
      { a: 0.35, sc: 1.25 }, { a: 1.25, sc: 0.85 }, { a: 2.05, sc: 1.55 }, { a: 2.85, sc: 0.9 }
    ];
    for (var i = 0; i < dropSpecs.length; i++) {
      var ds = dropSpecs[i];
      var dr = new THREE.Mesh(c.geos.dropGeo, c.mats.skyDrop);
      dr.position.set(Math.cos(ds.a) * 0.355, 0.46, Math.sin(ds.a) * 0.355);
      dr.scale.set(1.0, ds.sc, 1.0);
      sway.add(dr);
    }

    // 帽檐下露出的酷拽半睁眼
    var face = makeFacePlane(THREE, function (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = "#2A2424";
      ctx.beginPath(); ctx.ellipse(42, 64, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(86, 64, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(45, 61, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(89, 61, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#4A3A36"; ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(56, 86); ctx.lineTo(72, 86); ctx.stroke();
    }, 0.16, 0.12);
    face.position.set(0, 0.43, 0.112);
    sway.add(face);

    root.userData.swayGroup = sway;
    root.userData.swayAmp = 0.036;
    return root;
  }

  // ==================== 3. 碧玉鹿角菌 (中庸碧玉鹿角菌.png) ====================
  function buildJadeAntlerMushroom(THREE) {
    var c = ensureCache(THREE);
    var root = new THREE.Group();
    var sway = new THREE.Group();
    root.add(sway);

    // 主翡翠菌身
    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.56, 12), c.mats.jadeBody);
    body.position.y = 0.34;
    body.castShadow = true;
    sway.add(body);

    // 双小玉脚
    var fL = new THREE.Mesh(c.geos.footCaps, c.mats.jadeBody); fL.scale.set(0.75, 1.35, 0.75); fL.position.set(-0.048, 0.05, 0);
    var fR = new THREE.Mesh(c.geos.footCaps, c.mats.jadeBody); fR.scale.set(0.75, 1.35, 0.75); fR.position.set(0.048, 0.05, 0);
    sway.add(fL, fR);

    // 优雅多叉碧玉鹿角（6 条弯曲 TubeGeometry 枝叉）
    var antlerCurves = [
      [[0, 0.56, 0], [-0.14, 0.80, 0.02], [-0.28, 1.06, -0.02], [-0.24, 1.30, 0.02]],
      [[-0.14, 0.80, 0.02], [-0.30, 0.88, 0.06], [-0.42, 0.96, 0.04]],
      [[-0.10, 0.76, 0.0], [-0.08, 0.98, 0.04], [-0.12, 1.14, 0.02]],
      [[0, 0.56, 0], [0.14, 0.82, -0.02], [0.22, 1.08, 0.02], [0.14, 1.34, -0.02]],
      [[0.16, 0.88, 0.0], [0.30, 1.02, 0.04], [0.32, 1.18, 0.02]],
      [[0.12, 0.80, 0.0], [0.06, 0.98, -0.04], [0.09, 1.08, -0.02]]
    ];
    for (var i = 0; i < antlerCurves.length; i++) {
      var pts = antlerCurves[i].map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      var rad = (i === 0 || i === 3) ? 0.044 : 0.026;
      var branch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, rad, 7, false), i % 2 === 0 ? c.mats.jadeBody : c.mats.jadeTip);
      branch.castShadow = true;
      sway.add(branch);
    }

    // 左手叉腰、右手上举挥手
    var hipArm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.09, 0.44, 0.02),
      new THREE.Vector3(-0.20, 0.36, 0.04),
      new THREE.Vector3(-0.11, 0.27, 0.02)
    ]), 8, 0.024, 6, false);
    sway.add(new THREE.Mesh(hipArm, c.mats.jadeBody));

    var waveArm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.09, 0.44, 0.02),
      new THREE.Vector3(0.20, 0.46, 0.04),
      new THREE.Vector3(0.22, 0.58, 0.04)
    ]), 8, 0.024, 6, false);
    sway.add(new THREE.Mesh(waveArm, c.mats.jadeBody));

    // 悠然闭眼小张嘴微笑
    var face = makeFacePlane(THREE, function (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.strokeStyle = "#2E453D"; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(40, 56, 11, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(88, 56, 11, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      ctx.fillStyle = "#F2B6B0";
      ctx.beginPath(); ctx.ellipse(64, 80, 10, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.stroke();
    }, 0.17, 0.13);
    face.position.set(0, 0.48, 0.104);
    sway.add(face);

    root.userData.swayGroup = sway;
    root.userData.swayAmp = 0.032;
    return root;
  }

  // ==================== 4. 魔法少女刺头菌 (中等魔法少女刺头菌.png) ====================
  function buildMagicSpikyMushroom(THREE) {
    var c = ensureCache(THREE);
    var root = new THREE.Group();
    var sway = new THREE.Group();
    root.add(sway);

    // 软胖白身躯
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), c.mats.whiteSoft);
    body.scale.set(1.06, 1.08, 0.96);
    body.position.y = 0.22;
    body.castShadow = true;
    sway.add(body);

    // 两只胖小脚 + 举起的小短手
    var fL = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); fL.position.set(-0.09, 0.04, 0.04);
    var fR = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); fR.position.set(0.09, 0.04, 0.04);
    var aL = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); aL.scale.set(1.2, 0.8, 0.8); aL.position.set(-0.20, 0.24, 0.04);
    var aR = new THREE.Mesh(c.geos.footCaps, c.mats.whiteSoft); aR.scale.set(1.2, 0.8, 0.8); aR.position.set(0.20, 0.27, 0.04);
    sway.add(fL, fR, aL, aR);

    // 身体周围 14 根粉嫩细小绒刺
    for (var s = 0; s < 14; s++) {
      var sa = (s / 14) * Math.PI * 2;
      var sy = 0.14 + (s % 3) * 0.08;
      var sp = new THREE.Mesh(c.geos.spikeGeo, c.mats.magicSpinePink);
      sp.scale.set(0.65, 0.85, 0.65);
      sp.position.set(Math.cos(sa) * 0.195, sy, Math.sin(sa) * 0.18);
      sp.rotation.z = -Math.cos(sa) * 1.3;
      sp.rotation.x = Math.sin(sa) * 1.3;
      sway.add(sp);
    }

    // 樱花粉白渐变斜戴大蘑菇帽 + 淡紫内菌褶 + 24 根立体小白刺
    var capGroup = new THREE.Group();
    capGroup.position.set(0.02, 0.40, -0.02);
    capGroup.rotation.z = -0.24;
    capGroup.rotation.x = 0.10;

    var capPts = [
      new THREE.Vector2(0.001, 0.34),
      new THREE.Vector2(0.16, 0.31),
      new THREE.Vector2(0.30, 0.20),
      new THREE.Vector2(0.38, 0.04),
      new THREE.Vector2(0.34, 0.0)
    ];
    var capMesh = new THREE.Mesh(new THREE.LatheGeometry(capPts, 22), c.mats.magicCap);
    capMesh.castShadow = true;
    capGroup.add(capMesh);

    var gillDisk = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), c.mats.magicGill);
    gillDisk.rotation.x = Math.PI * 0.5;
    gillDisk.position.y = 0.02;
    capGroup.add(gillDisk);

    // 24 根辐射立体小白刺
    var spikeRings = [
      { count: 14, r: 0.34, y: 0.10, tilt: 1.15 },
      { count: 10, r: 0.21, y: 0.25, tilt: 0.58 }
    ];
    for (var sr = 0; sr < spikeRings.length; sr++) {
      var rg = spikeRings[sr];
      for (var j = 0; j < rg.count; j++) {
        var ang = (j / rg.count) * Math.PI * 2 + sr * 0.3;
        var spk = new THREE.Group();
        spk.position.set(Math.cos(ang) * rg.r, rg.y, Math.sin(ang) * rg.r);
        spk.rotation.order = "YXZ";
        spk.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
        spk.rotation.x = rg.tilt;
        var rod = new THREE.Mesh(c.geos.spikeGeo, c.mats.magicSpineWhite);
        rod.position.y = 0.045;
        var tip = new THREE.Mesh(c.geos.spikeTipGeo, c.mats.magicSpineWhite);
        tip.position.y = 0.092;
        spk.add(rod, tip);
        capGroup.add(spk);
      }
    }
    sway.add(capGroup);

    // 萌萌黑豆眼 + 粉腮红 + 开心张嘴笑脸
    var face = makeFacePlane(THREE, function (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = "rgba(255, 175, 195, 0.58)";
      ctx.beginPath(); ctx.ellipse(26, 74, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(102, 74, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#241C20";
      ctx.beginPath(); ctx.ellipse(42, 58, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(86, 58, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(45, 53, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(89, 53, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#E8708C";
      ctx.beginPath(); ctx.arc(64, 74, 10, 0, Math.PI); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#3A222A"; ctx.lineWidth = 4; ctx.stroke();
    }, 0.21, 0.16);
    face.position.set(0, 0.25, 0.185);
    sway.add(face);

    root.userData.swayGroup = sway;
    root.userData.swayAmp = 0.045;
    return root;
  }

  // ==================== 5. 健美草帽菌 (大健美草帽菌.png) ====================
  function buildStrawHatMushroom(THREE) {
    var c = ensureCache(THREE);
    var root = new THREE.Group();
    var sway = new THREE.Group();
    root.add(sway);

    // 修长棕白渐变纤细菌柄（略带俏皮倾斜）
    var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.088, 0.72, 12), c.mats.strawStem);
    stem.position.set(0.02, 0.42, 0);
    stem.rotation.z = 0.08;
    stem.castShadow = true;
    sway.add(stem);

    // 双小细腿
    var fL = new THREE.Mesh(c.geos.armCyl, c.mats.strawArm); fL.scale.set(0.75, 0.7, 0.75); fL.position.set(-0.02, 0.06, 0); fL.rotation.z = 0.12;
    var fR = new THREE.Mesh(c.geos.armCyl, c.mats.strawArm); fR.scale.set(0.75, 0.7, 0.75); fR.position.set(0.07, 0.06, 0); fR.rotation.z = -0.14;
    sway.add(fL, fR);

    // 左手自然垂落、右手优雅弯举扶住大草帽檐
    var leftArm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.05, 0.62, 0.02),
      new THREE.Vector3(-0.11, 0.44, 0.03),
      new THREE.Vector3(-0.12, 0.26, 0.02)
    ]), 8, 0.02, 6, false);
    sway.add(new THREE.Mesh(leftArm, c.mats.strawArm));

    var rightArm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.07, 0.64, 0.02),
      new THREE.Vector3(0.22, 0.62, 0.04),
      new THREE.Vector3(0.25, 0.78, 0.02),
      new THREE.Vector3(0.18, 0.88, 0.0)
    ]), 10, 0.022, 6, false);
    sway.add(new THREE.Mesh(rightArm, c.mats.strawArm));

    // 超大扁平波浪边斜戴焦糖大草帽（LatheGeometry + 边缘波浪起伏）
    var hatPts = [
      new THREE.Vector2(0.001, 0.16),
      new THREE.Vector2(0.22, 0.145),
      new THREE.Vector2(0.42, 0.085),
      new THREE.Vector2(0.56, 0.015),
      new THREE.Vector2(0.54, 0.0)
    ];
    var hatGeo = new THREE.LatheGeometry(hatPts, 28);
    var hp = hatGeo.attributes.position;
    var huvs = [];
    for (var i = 0; i < hp.count; i++) {
      var hx = hp.getX(i), hy = hp.getY(i), hz = hp.getZ(i);
      var hr = Math.hypot(hx, hz);
      if (hr > 0.35) {
        var ha = Math.atan2(hz, hx);
        hp.setY(i, hy + Math.sin(ha * 7.0) * 0.018);
      }
      huvs.push((hx / 1.15) + 0.5, (hz / 1.15) + 0.5);
    }
    hatGeo.setAttribute("uv", new THREE.Float32BufferAttribute(huvs, 2));
    hatGeo.computeVertexNormals();

    var hatMesh = new THREE.Mesh(hatGeo, c.mats.strawHat);
    hatMesh.position.set(-0.02, 0.76, 0);
    hatMesh.rotation.set(0.10, 0, 0.16);
    hatMesh.castShadow = true;
    sway.add(hatMesh);

    // 标志性无语斜睨死鱼眼
    var face = makeFacePlane(THREE, function (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(22, 54, 34, 20);
      ctx.fillRect(72, 54, 34, 20);
      ctx.fillStyle = "#1E1815";
      ctx.beginPath(); ctx.arc(43, 65, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(93, 65, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#2A1F18"; ctx.lineWidth = 6;
      ctx.strokeRect(22, 54, 34, 20);
      ctx.strokeRect(72, 54, 34, 20);
      ctx.beginPath(); ctx.moveTo(58, 86); ctx.lineTo(70, 86); ctx.stroke();
    }, 0.145, 0.10);
    face.position.set(-0.01, 0.67, 0.078);
    sway.add(face);

    root.userData.swayGroup = sway;
    root.userData.swayAmp = 0.03;
    return root;
  }

  // 热插拔注册 5 款南阳蘑菇至 FloraFurnitureEngine
  FFE.registerExternalItem({ id: "mush_catpaw", name: "萌萌猫爪菌", sub: "蕾丝云冠 · 波点甜笑", accent: "#7EAEE8" }, buildCatPawMushroom);
  FFE.registerExternalItem({ id: "mush_ghost_sky", name: "蓝天幽灵菌", sub: "晴空滴液 · 抱臂酷拽", accent: "#5B9FEF" }, buildSkyGhostMushroom);
  FFE.registerExternalItem({ id: "mush_antler_jade", name: "碧玉鹿角菌", sub: "翡翠多叉 · 叉腰微笑", accent: "#6EC4A8" }, buildJadeAntlerMushroom);
  FFE.registerExternalItem({ id: "mush_spiky_magic", name: "魔法刺头菌", sub: "粉白斜帽 · 立体小刺", accent: "#EE96C8" }, buildMagicSpikyMushroom);
  FFE.registerExternalItem({ id: "mush_strawhat", name: "健美草帽菌", sub: "焦糖大帽 · 扶帽斜睨", accent: "#C78E5A" }, buildStrawHatMushroom);

  CW.FloraMushroomsPlugin = { version: "1.0.0", count: 5 };
})(typeof window !== "undefined" ? window : globalThis);

