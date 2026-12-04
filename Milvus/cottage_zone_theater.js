/**
 * Milvus/cottage_zone_theater.js (v1.0)
 * 「广陵王府 · 区块六：北后庭 · 竹韵戏坊（一比一山水古戏台 + 三色萌兔 + 高精度多节生长翠竹林）」
 * 包含：
 *   1. 山水画幕露天古戏台（青石台基、三阶步梯、三面雕柱围栏、右前白绸飘带、抹角石框 3 幕切换画卷、四角暖灯、古卷戏本、16 片旋落白羽、五声古筝音）
 *   2. 三色萌系小兔（棕褐站立举爪兔、青灰伏地打盹兔、奶白前探好奇兔，点击触发三兔专属欢腾萌动效）
 *   3. 高精度真竹节生长翠竹林（38 株多节微弯竹竿 + 凸起竹节环 + 640+ 弯曲披针形竹叶，全部批处理为 3 个 InstancedMesh）
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.TheaterZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 7913) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  // 零外链 WebAudio 五声音阶古筝拨弦泛音
  function playGuzhengChord() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!CW._theaterAudioCtx) CW._theaterAudioCtx = new AC();
      var ctx = CW._theaterAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var notes = [392.0, 440.0, 523.25, 587.33, 783.99]; // G4 A4 C5 D5 G5 五声音阶
      var now = ctx.currentTime;
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.001, now + idx * 0.09);
        gain.gain.linearRampToValueAtTime(0.085, now + idx * 0.09 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.09 + 0.95);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 1.0);
      });
    } catch (e) {}
  }

  /* ==========================================================================
   * 3 幕古戏台青绿山水画幕贴图（青绿旭日 / 丹霞暮云 / 月夜沧浪）
   * ========================================================================== */
  var BACKDROP_SCENES = [
    {
      name: "青绿旭日图",
      skyTop: "#EAE5CE", skyBot: "#D9E4D8",
      sunCol: "#F6D98B", sunX: 256, sunY: 118, sunR: 54,
      farMtn: "#9EB08E", midMtn: "#7C966E", nearMtn: "#5C7952",
      waterTop: "#B7D3DA", waterBot: "#8EB6C4"
    },
    {
      name: "丹霞暮云图",
      skyTop: "#E8C3A4", skyBot: "#F4DCC4",
      sunCol: "#F29E6E", sunX: 292, sunY: 132, sunR: 50,
      farMtn: "#B08278", midMtn: "#8D5D5C", nearMtn: "#664348",
      waterTop: "#DFB8A6", waterBot: "#B98E8A"
    },
    {
      name: "月夜沧浪图",
      skyTop: "#243554", skyBot: "#486382",
      sunCol: "#FBF3D8", sunX: 224, sunY: 96, sunR: 42,
      farMtn: "#3B536E", midMtn: "#2B415A", nearMtn: "#1C2E42",
      waterTop: "#4B6D8E", waterBot: "#2D4B6A"
    }
  ];

  function createBackdropTexture(sceneSpec) {
    var c = makeCanvas(512, 280);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;

    var g = ctx.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, sceneSpec.skyTop);
    g.addColorStop(1, sceneSpec.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 280);

    // 暖日 / 明月
    ctx.fillStyle = sceneSpec.sunCol;
    ctx.beginPath();
    ctx.arc(sceneSpec.sunX, sceneSpec.sunY, sceneSpec.sunR, 0, Math.PI * 2);
    ctx.fill();

    // 远中近三层青绿叠嶂青山（一比一复刻图 1 构图）
    function drawMountain(color, pts) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 210);
      for (var i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineTo(512, 210);
      ctx.closePath();
      ctx.fill();
    }
    drawMountain(sceneSpec.farMtn, [[0, 155], [95, 78], [195, 138], [320, 88], [435, 128], [512, 108]]);
    drawMountain(sceneSpec.midMtn, [[0, 178], [62, 112], [148, 168], [268, 116], [385, 162], [468, 118], [512, 154]]);
    drawMountain(sceneSpec.nearMtn, [[0, 198], [110, 154], [215, 196], [352, 148], [452, 186], [512, 174]]);

    // 底部碧波流水与水纹
    var wg = ctx.createLinearGradient(0, 196, 0, 280);
    wg.addColorStop(0, sceneSpec.waterTop);
    wg.addColorStop(1, sceneSpec.waterBot);
    ctx.fillStyle = wg;
    ctx.fillRect(0, 196, 512, 84);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
    ctx.lineWidth = 2.5;
    for (var w = 0; w < 6; w++) {
      var wy = 212 + w * 11;
      ctx.beginPath();
      ctx.moveTo(20 + w * 18, wy);
      ctx.bezierCurveTo(160, wy - 6, 320, wy + 6, 490 - w * 14, wy);
      ctx.stroke();
    }

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /**
   * 构建弯曲披针形真竹叶几何体（纤长尖梢 + 自然下垂弧度）
   */
  function createBambooLeafGeometry() {
    var shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.032, 0.11, 0.018, 0.25);
    shape.quadraticCurveTo(0.008, 0.34, 0, 0.40);
    shape.quadraticCurveTo(-0.008, 0.34, -0.018, 0.25);
    shape.quadraticCurveTo(-0.032, 0.11, 0, 0);

    var geo = new THREE.ShapeGeometry(shape, 5);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      // 沿长度方向自然向下弧垂，并翻平沿 +Z 伸展
      var droop = -y * y * 0.48;
      pos.setXYZ(i, x, droop, y);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildTheaterZone(parent, palette, opts) {
    opts = opts || {};
    var M = CW.Materials;
    var addBox = M ? M.addBox : function (p, w, h, d, x, y, z, mat) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      p.add(m);
      return m;
    };
    var rand = createRng(7919);

    var root = new THREE.Group();
    var pos = opts.position || [0, 0.14, -13.6];
    root.position.set(pos[0], pos[1], pos[2]);
    parent.add(root);

    var interactiveMeshes = [];
    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.theaterAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) ch.userData[k] = extra[k];
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    var stoneLight = new THREE.MeshStandardMaterial({ color: "#C6C2B8", roughness: 0.84 });
    var stoneDark = new THREE.MeshStandardMaterial({ color: "#7F8287", roughness: 0.88 });
    var stageWood = new THREE.MeshStandardMaterial({ color: "#C9B08A", roughness: 0.72 });
    var silkWhite = new THREE.MeshStandardMaterial({ color: "#F6F3EC", roughness: 0.65, side: THREE.DoubleSide });
    var lampPaper = new THREE.MeshStandardMaterial({ color: "#FFF6DA", emissive: new THREE.Color("#FFB858"), emissiveIntensity: 1.05, roughness: 0.42 });
    var bronzeDark = new THREE.MeshStandardMaterial({ color: "#4D453F", roughness: 0.5, metalness: 0.45 });

    /* ========================================================================
     * 1. 一比一古风山水戏台（对标图 1）
     * ======================================================================== */
    var stageGroup = new THREE.Group();
    root.add(stageGroup);

    var stageW = 4.8, stageD = 3.1, stageH = 0.42;
    // 青石双层台基 + 暖木拼板舞台面
    addBox(stageGroup, stageW + 0.18, stageH * 0.55, stageD + 0.18, 0, stageH * 0.275, 0, stoneDark);
    addBox(stageGroup, stageW, stageH * 0.45, stageD, 0, stageH * 0.775, 0, stoneLight);
    addBox(stageGroup, stageW - 0.16, 0.04, stageD - 0.16, 0, stageH + 0.02, 0, stageWood);

    // 正面居中三阶汉白玉登台步梯
    addBox(stageGroup, 1.45, 0.12, 0.34, 0, 0.06, stageD * 0.5 + 0.52, stoneDark);
    addBox(stageGroup, 1.38, 0.24, 0.32, 0, 0.12, stageD * 0.5 + 0.32, stoneLight);
    addBox(stageGroup, 1.32, 0.36, 0.28, 0, 0.18, stageD * 0.5 + 0.14, stoneLight);

    // 三面雕柱汉白玉围栏（前侧留出中梯通道）
    function addPost(px, pz) {
      addBox(stageGroup, 0.13, 0.62, 0.13, px, stageH + 0.31, pz, stoneLight);
      var finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), stoneLight);
      finial.position.set(px, stageH + 0.67, pz);
      stageGroup.add(finial);
    }
    // 左右栏杆
    [-stageW * 0.5 + 0.12, stageW * 0.5 - 0.12].forEach(function (rx) {
      addPost(rx, stageD * 0.5 - 0.12);
      addPost(rx, 0);
      addPost(rx, -stageD * 0.5 + 0.28);
      addBox(stageGroup, 0.08, 0.08, stageD - 0.42, rx, stageH + 0.52, 0.08, stoneLight);
      addBox(stageGroup, 0.06, 0.28, stageD - 0.42, rx, stageH + 0.26, 0.08, stoneDark);
    });
    // 前侧左右护栏
    [-1.58, 1.58].forEach(function (fx) {
      addBox(stageGroup, 1.48, 0.08, 0.08, fx, stageH + 0.52, stageD * 0.5 - 0.12, stoneLight);
      addBox(stageGroup, 1.44, 0.28, 0.06, fx, stageH + 0.26, stageD * 0.5 - 0.12, stoneDark);
      addPost(fx > 0 ? 0.85 : -0.85, stageD * 0.5 - 0.12);
    });

    // 右前栏杆垂挂素白绸缎飘带（精准复刻图 1 右前细节）
    var drapeSilk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.04), silkWhite);
    drapeSilk.position.set(1.52, stageH + 0.26, stageD * 0.5 - 0.04);
    drapeSilk.rotation.x = -0.14;
    stageGroup.add(drapeSilk);

    // 抹角石框「青绿山水」巨幅背屏画幕
    var screenZ = -stageD * 0.5 + 0.18;
    var screenW = 4.6, screenH = 2.45;
    // 厚重青石抹角框（左/右/顶/底 + 顶部双斜角）
    addBox(stageGroup, 0.26, screenH - 0.3, 0.24, -screenW * 0.5 + 0.13, stageH + (screenH - 0.3) * 0.5, screenZ, stoneDark);
    addBox(stageGroup, 0.26, screenH - 0.3, 0.24, screenW * 0.5 - 0.13, stageH + (screenH - 0.3) * 0.5, screenZ, stoneDark);
    addBox(stageGroup, screenW - 0.56, 0.24, 0.24, 0, stageH + screenH - 0.12, screenZ, stoneDark);
    // 左右抹角斜梁
    var cornerL = addBox(stageGroup, 0.42, 0.22, 0.24, -screenW * 0.5 + 0.26, stageH + screenH - 0.24, screenZ, stoneDark);
    cornerL.rotation.z = 0.78;
    var cornerR = addBox(stageGroup, 0.42, 0.22, 0.24, screenW * 0.5 - 0.26, stageH + screenH - 0.24, screenZ, stoneDark);
    cornerR.rotation.z = -0.78;

    var backdropTextures = BACKDROP_SCENES.map(createBackdropTexture);
    var backdropIdx = 0;
    var backdropMat = new THREE.MeshStandardMaterial({
      color: backdropTextures[0] ? "#FFFFFF" : "#C5D4B8",
      map: backdropTextures[0] || null,
      emissive: new THREE.Color("#2A3024"),
      emissiveIntensity: 0.22,
      roughness: 0.72
    });
    var backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(screenW - 0.44, screenH - 0.32), backdropMat);
    backdropMesh.position.set(0, stageH + (screenH - 0.18) * 0.5, screenZ + 0.13);
    stageGroup.add(backdropMesh);

    // 四隅暖光落地纱灯（对标图 1 四盏立灯）
    [
      [-2.12, 1.38], [2.12, 1.38],
      [-1.75, -0.95], [1.75, -0.95]
    ].forEach(function (lp) {
      var lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.72, 7), bronzeDark);
      lPole.position.set(lp[0], stageH + 0.36, lp[1]);
      var lShade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.26, 8), lampPaper);
      lShade.position.set(lp[0], stageH + 0.78, lp[1]);
      var lCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.08, 8), bronzeDark);
      lCap.position.set(lp[0], stageH + 0.94, lp[1]);
      stageGroup.add(lPole, lShade, lCap);
    });
    var stageLight = new THREE.PointLight("#FFCB7E", 0.95, 8.5, 1.8);
    stageLight.position.set(0, stageH + 1.8, 0.2);
    stageGroup.add(stageLight);

    // 台面散放古画卷轴与蓝色戏本（复刻图 1 戏台散景）
    var scrollMat = new THREE.MeshStandardMaterial({ color: "#E8DAC0", roughness: 0.78 });
    var scriptBlueMat = new THREE.MeshStandardMaterial({ color: "#6F88A8", roughness: 0.72 });
    [[-0.85, 0.15, 0.4], [-0.45, -0.25, -0.7]].forEach(function (sc) {
      var sr = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.42, 8), scrollMat);
      sr.rotation.z = Math.PI / 2; sr.rotation.y = sc[2];
      sr.position.set(sc[0], stageH + 0.06, sc[1]);
      stageGroup.add(sr);
    });
    [[0.45, 0.35, 0.25], [0.72, 0.12, -0.35], [0.22, 0.55, 0.6]].forEach(function (bk) {
      var b = addBox(stageGroup, 0.24, 0.032, 0.18, bk[0], stageH + 0.056, bk[1], scriptBlueMat);
      b.rotation.y = bk[2];
    });

    // 16 片洁白灵动飞羽（复刻图 1 戏台周围轻飘白羽）
    var feathers = [];
    var featherGeo = new THREE.SphereGeometry(0.085, 7, 5);
    featherGeo.scale(1.8, 0.14, 0.55);
    for (var f = 0; f < 16; f++) {
      var fm = new THREE.Mesh(featherGeo, silkWhite);
      var bx = (rand() - 0.5) * 6.2;
      var by = 0.6 + rand() * 2.8;
      var bz = (rand() - 0.5) * 4.2;
      fm.position.set(bx, by, bz);
      stageGroup.add(fm);
      feathers.push({ mesh: fm, bx: bx, by: by, bz: bz, phase: rand() * Math.PI * 2, speed: 0.55 + rand() * 0.55 });
    }
    var featherBoost = 0;

    tag(stageGroup, "theater_stage");

    /* ========================================================================
     * 2. 一比一三色萌系小兔（全北后庭自由蹦跳漫步 + 投喂立体胡萝卜与白菜）
     * ======================================================================== */
    var rabbitsGroup = new THREE.Group();
    root.add(rabbitsGroup);

    var eyeDark = new THREE.MeshBasicMaterial({ color: "#282220" });
    var rabbitRigs = [];

    function isNorthCourtyardWalkable(lx, lz) {
      if (lx < -8.6 || lx > 8.6 || lz < -3.4 || lz > 3.6) return false;
      // 避开戏台基座
      if (lx >= -2.6 && lx <= 2.6 && lz >= -1.8 && lz <= 1.8) return false;
      // 避开观花高台与石梯
      if (lx >= 2.5 && lx <= 5.3 && lz >= -1.7 && lz <= 1.1) return false;
      // 避开古井与假山方池
      if (lx >= 3.3 && lx <= 4.9 && lz >= 1.4 && lz <= 2.9) return false;
      if (lx >= 5.0 && lx <= 7.9 && lz >= -2.1 && lz <= 2.0) return false;
      return true;
    }

    function pickRabbitWaypoint() {
      for (var tries = 0; tries < 28; tries++) {
        var rx = (rand() * 2 - 1) * 8.2;
        var rz = -3.2 + rand() * 6.5;
        if (isNorthCourtyardWalkable(rx, rz)) return { x: rx, z: rz };
      }
      return { x: -2.6, z: 2.5 };
    }

    function makeEar(mat, len) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), mat);
      e.scale.set(0.65, len / 0.095, 0.45);
      return e;
    }

    // 左兔：棕褐站立举爪小兔
    (function buildBrownRabbit() {
      var g = new THREE.Group();
      g.position.set(-2.9, 0.02, 2.4);
      var fur = new THREE.MeshStandardMaterial({ color: "#7B6B58", roughness: 0.85 });
      var belly = new THREE.MeshStandardMaterial({ color: "#C8BBA6", roughness: 0.88 });
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), fur);
      body.scale.set(0.88, 1.18, 0.85); body.position.y = 0.22;
      var chest = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), belly);
      chest.scale.set(0.75, 1.05, 0.6); chest.position.set(0, 0.21, 0.11);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), fur);
      head.position.set(0, 0.46, 0.04);
      [-1, 1].forEach(function (s) {
        var paw = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), fur);
        paw.scale.set(1.4, 0.65, 0.7); paw.position.set(s * 0.16, 0.29, 0.11);
        var ear = makeEar(fur, 0.22);
        ear.position.set(s * 0.075, 0.56, -0.05); ear.rotation.set(-0.65, 0, -s * 0.22);
        var eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), eyeDark);
        eye.position.set(s * 0.06, 0.48, 0.165);
        g.add(paw, ear, eye);
      });
      var tail = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), belly);
      tail.position.set(0, 0.12, -0.16);
      g.add(body, chest, head, tail);
      rabbitsGroup.add(g);
      rabbitRigs.push({ group: g, kind: "brown", speed: 1.35, target: pickRabbitWaypoint(), waitTimer: 0.4, eatUntil: 0, hopPhase: 0 });
    })();

    // 中兔：青灰圆润小兔
    (function buildGreyRabbit() {
      var g = new THREE.Group();
      g.position.set(-2.2, 0.02, 2.7);
      var fur = new THREE.MeshStandardMaterial({ color: "#9BA7BC", roughness: 0.82 });
      var light = new THREE.MeshStandardMaterial({ color: "#D6DFEC", roughness: 0.86 });
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), fur);
      body.scale.set(0.95, 0.72, 1.25); body.position.y = 0.13;
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), fur);
      head.position.set(0, 0.20, 0.19);
      var stripe = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), light);
      stripe.scale.set(0.55, 0.85, 1.2); stripe.position.set(0, 0.22, 0.25);
      var earL = makeEar(fur, 0.24); earL.position.set(-0.06, 0.38, 0.16); earL.rotation.set(-0.18, 0, 0.12);
      var earR = makeEar(fur, 0.22); earR.position.set(0.06, 0.36, 0.16); earR.rotation.set(0.32, 0, -0.26);
      var tail = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), light);
      tail.position.set(0, 0.12, -0.22);
      g.add(body, head, stripe, earL, earR, tail);
      rabbitsGroup.add(g);
      rabbitRigs.push({ group: g, kind: "grey", speed: 1.15, target: pickRabbitWaypoint(), waitTimer: 1.2, eatUntil: 0, hopPhase: 1.5 });
    })();

    // 右兔：奶白好奇小兔
    (function buildWhiteRabbit() {
      var g = new THREE.Group();
      g.position.set(-1.5, 0.02, 2.5);
      var fur = new THREE.MeshStandardMaterial({ color: "#F2EBD9", roughness: 0.84 });
      var warm = new THREE.MeshStandardMaterial({ color: "#D8CEB8", roughness: 0.86 });
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), warm);
      body.scale.set(0.92, 0.96, 1.12); body.position.y = 0.18;
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), fur);
      head.position.set(0, 0.34, 0.13);
      [-1, 1].forEach(function (s) {
        var ear = makeEar(fur, 0.25);
        ear.position.set(s * 0.07, 0.41, -0.02); ear.rotation.set(-0.92, 0, -s * 0.18);
        var eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 7, 6), eyeDark);
        eye.position.set(s * 0.07, 0.36, 0.255);
        g.add(ear, eye);
      });
      var tail = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), fur);
      tail.position.set(0, 0.14, -0.21);
      g.add(body, head, tail);
      rabbitsGroup.add(g);
      rabbitRigs.push({ group: g, kind: "white", speed: 1.45, target: pickRabbitWaypoint(), waitTimer: 0.8, eatUntil: 0, hopPhase: 3.1 });
    })();

    tag(rabbitsGroup, "theater_rabbits");
    var rabbitsHappyUntil = 0;

    // 投喂胡萝卜 & 嫩白菜立体食堆
    var rabbitSnacks = [];
    var snackToggle = 0;
    var carrotOrange = new THREE.MeshStandardMaterial({ color: "#EE7A2E", roughness: 0.52 });
    var carrotLeaf = new THREE.MeshStandardMaterial({ color: "#589444", roughness: 0.72 });
    var cabbageCore = new THREE.MeshStandardMaterial({ color: "#F3F2E2", roughness: 0.68 });
    var cabbageLeaf = new THREE.MeshStandardMaterial({ color: "#7EC068", roughness: 0.66, side: THREE.DoubleSide });

    function buildCarrotMesh() {
      var cg = new THREE.Group();
      var body = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.28, 8), carrotOrange);
      body.rotation.z = Math.PI / 2;
      body.position.set(0, 0.065, 0);
      cg.add(body);
      for (var i = 0; i < 3; i++) {
        var lf = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.12, 4), carrotLeaf);
        lf.position.set(-0.17, 0.075 + (i - 1) * 0.018, (i - 1) * 0.025);
        lf.rotation.z = Math.PI / 2 + (i - 1) * 0.35;
        cg.add(lf);
      }
      return cg;
    }

    function buildCabbageMesh() {
      var bg = new THREE.Group();
      var core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), cabbageCore);
      core.scale.set(1.0, 0.85, 1.0);
      core.position.y = 0.095;
      bg.add(core);
      for (var i = 0; i < 6; i++) {
        var ang = (i / 6) * Math.PI * 2;
        var leaf = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), cabbageLeaf);
        leaf.scale.set(0.95, 1.15, 0.38);
        leaf.position.set(Math.cos(ang) * 0.085, 0.11, Math.sin(ang) * 0.085);
        leaf.rotation.y = -ang + Math.PI / 2;
        leaf.rotation.x = 0.28;
        bg.add(leaf);
      }
      return bg;
    }

    function feedRabbitsAtWorld(worldX, worldZ, forcedKind) {
      var lx = Math.max(-8.4, Math.min(8.4, worldX - pos[0]));
      var lz = Math.max(-3.3, Math.min(3.5, worldZ - pos[2]));
      var kind = forcedKind || (snackToggle % 2 === 0 ? "carrot" : "cabbage");
      snackToggle++;

      if (rabbitSnacks.length >= 6) {
        var old = rabbitSnacks.shift();
        rabbitsGroup.remove(old.mesh);
      }
      var mesh = kind === "carrot" ? buildCarrotMesh() : buildCabbageMesh();
      mesh.position.set(lx, 0.02, lz);
      mesh.rotation.y = rand() * Math.PI * 2;
      rabbitsGroup.add(mesh);

      var snack = { mesh: mesh, kind: kind, x: lx, z: lz, bitesLeft: 4 };
      rabbitSnacks.push(snack);

      rabbitRigs.forEach(function (rb) {
        rb.target = { x: lx + (rand() - 0.5) * 0.55, z: lz + (rand() - 0.5) * 0.55, isSnack: true, snack: snack };
        rb.waitTimer = 0;
      });
      triggerHaptic(12);
      return {
        kind: kind,
        snackCount: rabbitSnacks.length,
        message: kind === "carrot"
          ? "投下一根脆甜胡萝卜，后庭三只小兔蹦跳着欢快围拢啃食"
          : "投下一颗水灵嫩白菜，后庭三只小兔竖起长耳奔来大快朵颐"
      };
    }

    /* ========================================================================
     * 3. 高精度真竹节生长翠竹林（38 株多节竹竿 + 节环 + 640+ 披针叶 = 仅 3 Draw Calls）
     * ======================================================================== */
    var bambooGroup = new THREE.Group();
    root.add(bambooGroup);

    var bambooSpots = [];
    // 环绕戏台左、右、后三面生长 38 株高低错落翠竹
    for (var bLeft = 0; bLeft < 12; bLeft++) {
      bambooSpots.push([-3.4 - rand() * 4.8, -2.4 + rand() * 5.8]);
    }
    for (var bRight = 0; bRight < 12; bRight++) {
      // 环绕水景组外侧与北缘生长，避开古井与假山方池核心区
      if (bRight < 7) bambooSpots.push([8.2 + rand() * 1.4, -2.8 + rand() * 5.6]);
      else bambooSpots.push([3.5 + rand() * 4.2, -2.9 - rand() * 0.9]);
    }
    for (var bBack = 0; bBack < 14; bBack++) {
      bambooSpots.push([-5.2 + bBack * 0.8 + (rand() - 0.5) * 0.4, -2.6 - rand() * 1.3]);
    }

    var segMatrices = [];
    var segColors = [];
    var ringMatrices = [];
    var leafTransforms = [];
    var leafColors = [];

    var stalkPalette = ["#56894A", "#447341", "#6C9756", "#3E6B40", "#769956"];
    var leafPalette = ["#5E944D", "#4D8043", "#74A65B", "#3F6F3D"];
    var dummy = new THREE.Object3D();
    var upVec = new THREE.Vector3(0, 1, 0);

    bambooSpots.forEach(function (sp) {
      var segCount = 6 + Math.floor(rand() * 2); // 6~7 节
      var segLen = 0.44 + rand() * 0.18;
      var leanX = (rand() - 0.5) * 0.08;
      var leanZ = (rand() - 0.5) * 0.08;
      var baseR = 0.042 + rand() * 0.018;
      var stalkCol = stalkPalette[Math.floor(rand() * stalkPalette.length)];

      var curX = sp[0], curY = 0, curZ = sp[1];
      for (var s = 0; s < segCount; s++) {
        var frac = s / segCount;
        var bend = (s + 1) * (s + 1) * 0.012;
        var nx = curX + leanX + (leanX >= 0 ? bend : -bend);
        var ny = curY + segLen;
        var nz = curZ + leanZ + (leanZ >= 0 ? bend : -bend);

        var pA = new THREE.Vector3(curX, curY, curZ);
        var pB = new THREE.Vector3(nx, ny, nz);
        var dir = new THREE.Vector3().subVectors(pB, pA);
        var len = dir.length();
        var r = baseR * (1 - frac * 0.42);

        // 竹节段矩阵
        dummy.position.copy(pA).addScaledVector(dir, 0.5);
        dummy.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
        dummy.scale.set(r / 0.045, len, r / 0.045);
        dummy.updateMatrix();
        segMatrices.push(dummy.matrix.clone());
        segColors.push(stalkCol);

        // 节口凸起浅黄竹节环
        dummy.position.copy(pB);
        dummy.scale.set((r * 1.18) / 0.045, 1, (r * 1.18) / 0.045);
        dummy.updateMatrix();
        ringMatrices.push(dummy.matrix.clone());

        // 中高节位生出高密度放射状披针竹叶簇
        if (s >= 2) {
          var clusterCount = s >= 4 ? 5 : 3;
          for (var lf = 0; lf < clusterCount; lf++) {
            var yaw = rand() * Math.PI * 2;
            var pitch = -0.15 + rand() * 0.55;
            var lSc = 0.72 + rand() * 0.58;
            leafTransforms.push({
              x: nx, y: ny - 0.04, z: nz,
              rx: pitch, ry: yaw, rz: (rand() - 0.5) * 0.35,
              sc: lSc, phase: rand() * Math.PI * 2
            });
            leafColors.push(leafPalette[Math.floor(rand() * leafPalette.length)]);
          }
        }
        curX = nx; curY = ny; curZ = nz;
      }
    });

    // InstancedMesh 1: 竹节段
    var segGeo = new THREE.CylinderGeometry(0.042, 0.046, 1.0, 7);
    var segMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.48 });
    var segInst = new THREE.InstancedMesh(segGeo, segMat, segMatrices.length);
    segInst.castShadow = true; segInst.receiveShadow = true;
    var tmpCol = new THREE.Color();
    for (var si = 0; si < segMatrices.length; si++) {
      segInst.setMatrixAt(si, segMatrices[si]);
      tmpCol.set(segColors[si]);
      segInst.setColorAt(si, tmpCol);
    }
    segInst.instanceMatrix.needsUpdate = true;
    if (segInst.instanceColor) segInst.instanceColor.needsUpdate = true;
    bambooGroup.add(segInst);

    // InstancedMesh 2: 竹节凸环
    var ringGeo = new THREE.TorusGeometry(0.045, 0.0085, 5, 10);
    ringGeo.rotateX(Math.PI / 2);
    var ringMat = new THREE.MeshStandardMaterial({ color: "#D6D8A4", roughness: 0.62 });
    var ringInst = new THREE.InstancedMesh(ringGeo, ringMat, ringMatrices.length);
    for (var rgi = 0; rgi < ringMatrices.length; rgi++) {
      ringInst.setMatrixAt(rgi, ringMatrices[rgi]);
    }
    ringInst.instanceMatrix.needsUpdate = true;
    bambooGroup.add(ringInst);

    // InstancedMesh 3: 640+ 弯曲披针形竹叶
    var leafGeo = createBambooLeafGeometry();
    var leafMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.64, side: THREE.DoubleSide });
    var leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafTransforms.length);
    leafInst.castShadow = true;
    for (var li = 0; li < leafTransforms.length; li++) {
      var lt = leafTransforms[li];
      dummy.position.set(lt.x, lt.y, lt.z);
      dummy.rotation.set(lt.rx, lt.ry, lt.rz);
      dummy.scale.set(lt.sc, lt.sc, lt.sc);
      dummy.updateMatrix();
      leafInst.setMatrixAt(li, dummy.matrix);
      tmpCol.set(leafColors[li]);
      leafInst.setColorAt(li, tmpCol);
    }
    leafInst.instanceMatrix.needsUpdate = true;
    if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    bambooGroup.add(leafInst);

    /* ========================================================================
     * 3b. 独立挂载北后庭东翼水景组（竹畔古石井 + 飞瀑假山 + 汇水竹排方池）
     * ======================================================================== */
    var waterworks = (CW.NorthWaterworks && typeof CW.NorthWaterworks.build === "function")
      ? CW.NorthWaterworks.build(root)
      : null;
    if (waterworks && waterworks.interactiveMeshes) {
      for (var wwi = 0; wwi < waterworks.interactiveMeshes.length; wwi++) {
        interactiveMeshes.push(waterworks.interactiveMeshes[wwi]);
      }
    }
    var northFlora = (CW.NorthFlora && typeof CW.NorthFlora.build === "function")
      ? CW.NorthFlora.build(root)
      : null;
    if (northFlora && northFlora.interactiveMeshes) {
      for (var nfi = 0; nfi < northFlora.interactiveMeshes.length; nfi++) {
        interactiveMeshes.push(northFlora.interactiveMeshes[nfi]);
      }
    }

    /* ========================================================================
     * 4. 统一交互与动画帧循环
     * ======================================================================== */
    var simTime = 0;

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.theaterAction) return null;
      var act = hit.object.userData.theaterAction;
      if (act === "theater_stage") {
        backdropIdx = (backdropIdx + 1) % BACKDROP_SCENES.length;
        if (backdropTextures[backdropIdx]) {
          backdropMat.map = backdropTextures[backdropIdx];
          backdropMat.needsUpdate = true;
        }
        featherBoost = 1.0;
        playGuzhengChord();
        triggerHaptic(14);
        return {
          action: act,
          backdropIndex: backdropIdx,
          message: "古戏台换景「" + BACKDROP_SCENES[backdropIdx].name + "」，琴韵悠扬、白羽纷飞"
        };
      }
      if (act === "theater_rabbits") {
        rabbitsHappyUntil = simTime + 3.2;
        var pt = hit.point ? hit.point : { x: pos[0] + rabbitRigs[0].group.position.x, z: pos[2] + rabbitRigs[0].group.position.z };
        return feedRabbitsAtWorld(pt.x, pt.z);
      }
      if (waterworks) {
        var wwRes = waterworks.handleInteract(hit);
        if (wwRes) return wwRes;
      }
      if (northFlora) {
        var nfRes = northFlora.handleInteract(hit);
        if (nfRes) return nfRes;
      }
      return null;
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);
      if (waterworks) waterworks.update(simTime, step);
      if (northFlora) northFlora.update(simTime, step);

      // 竹海整体轻柔随风摇曳
      bambooGroup.rotation.z = Math.sin(simTime * 1.1) * 0.016;
      bambooGroup.rotation.x = Math.cos(simTime * 0.85) * 0.01;

      // 戏台白羽纷飞
      featherBoost = Math.max(0, featherBoost - step * 0.55);
      for (var fi = 0; fi < feathers.length; fi++) {
        var ft = feathers[fi];
        var spd = ft.speed * (1 + featherBoost * 1.6);
        var cyc = (simTime * 0.14 * spd + ft.phase) % 1;
        ft.mesh.position.set(
          ft.bx + Math.sin(simTime * 1.6 + ft.phase) * 0.42,
          0.35 + (1 - cyc) * 2.9,
          ft.bz + Math.cos(simTime * 1.3 + ft.phase) * 0.32
        );
        ft.mesh.rotation.set(Math.sin(simTime * 2 + ft.phase) * 0.5, simTime * 1.4 + ft.phase, Math.cos(simTime * 2.2 + ft.phase) * 0.4);
      }

      // 三色萌兔全北后庭蹦跳漫步 + 围啃胡萝卜/白菜
      var happy = simTime < rabbitsHappyUntil;
      for (var ri = 0; ri < rabbitRigs.length; ri++) {
        var rb = rabbitRigs[ri];
        if (simTime < rb.eatUntil) {
          rb.group.position.y = 0.02;
          rb.group.rotation.x = 0.24 + Math.sin(simTime * 18 + ri) * 0.14;
          rb.group.rotation.z = 0;
        } else if (rb.waitTimer > 0 && !happy) {
          rb.waitTimer -= step;
          rb.group.position.y = 0.02 + Math.abs(Math.sin(simTime * 2.4 + ri)) * 0.012;
          rb.group.rotation.x = 0;
          rb.group.rotation.z = 0;
        } else {
          rb.group.rotation.x = 0;
          if (!rb.target) rb.target = pickRabbitWaypoint();
          var rdx = rb.target.x - rb.group.position.x;
          var rdz = rb.target.z - rb.group.position.z;
          var rDist = Math.hypot(rdx, rdz);
          if (rDist < 0.25) {
            if (rb.target.isSnack && rb.target.snack && rb.target.snack.bitesLeft > 0) {
              rb.eatUntil = simTime + 1.8;
              rb.target.snack.bitesLeft--;
              var left = rb.target.snack.bitesLeft;
              if (left <= 0) {
                var sIdx = rabbitSnacks.indexOf(rb.target.snack);
                if (sIdx >= 0) {
                  rabbitsGroup.remove(rb.target.snack.mesh);
                  rabbitSnacks.splice(sIdx, 1);
                }
                rabbitsHappyUntil = simTime + 2.5;
              } else {
                rb.target.snack.mesh.scale.setScalar(0.35 + (left / 4) * 0.65);
              }
              rb.target = null;
            } else {
              rb.waitTimer = 1.0 + rand() * 2.2;
              rb.target = pickRabbitWaypoint();
            }
          } else {
            var rSpd = (rb.target.isSnack || happy) ? rb.speed * 1.45 : rb.speed;
            var rnx = rb.group.position.x + (rdx / rDist) * rSpd * step;
            var rnz = rb.group.position.z + (rdz / rDist) * rSpd * step;
            if (isNorthCourtyardWalkable(rnx, rnz) || rb.target.isSnack) {
              rb.group.position.x = rnx;
              rb.group.position.z = rnz;
            } else {
              rb.target = pickRabbitWaypoint();
            }
            rb.group.rotation.y = Math.atan2(rdx, rdz);
            rb.hopPhase += step * (rb.target.isSnack ? 13 : 9);
            rb.group.position.y = 0.02 + Math.abs(Math.sin(rb.hopPhase)) * (happy ? 0.22 : 0.14);
            rb.group.rotation.z = Math.sin(rb.hopPhase) * 0.08;
          }
        }
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      feedRabbitsAtWorld: feedRabbitsAtWorld,
      handleInteract: handleInteract,
      update: update,
      getStats: function () {
        return {
          bambooSegCount: segInst.count,
          bambooRingCount: ringInst.count,
          bambooLeafCount: leafInst.count,
          rabbitCount: rabbitRigs.length,
          snackCount: rabbitSnacks.length,
          featherCount: feathers.length,
          backdropIndex: backdropIdx,
          rabbitsHappy: simTime < rabbitsHappyUntil,
          brownRabbitPos: { x: rabbitRigs[0].group.position.x, z: rabbitRigs[0].group.position.z },
          brownRabbitY: rabbitRigs[0].group.position.y
        };
      }
    };
  }

  CW.TheaterZone = {
    build: buildTheaterZone
  };
})(typeof window !== "undefined" ? window : globalThis);

