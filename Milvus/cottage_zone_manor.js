/**
 * Milvus/cottage_zone_manor.js (v1.0)
 * 「广陵王府 · 区块一：栖霞高楼（二层重檐主殿 + 观星书阁 + 剖切赏室 + 可挪家具）」
 * 依赖：window.CottageWorld.Materials，零 Emoji。
 * 导出：window.CottageWorld.ManorZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function buildManorZone(parent, palette, opts) {
    var M = CW.Materials;
    var addBox = M.addBox;
    var mats = palette.mats;

    var manorRoot = new THREE.Group();
    if (opts && opts.position) {
      manorRoot.position.set(opts.position[0], opts.position[1], opts.position[2]);
    }
    parent.add(manorRoot);

    /* ========================================================================
     * A. 崇台基座与双级汉白玉青石阶（王侯高台气势）
     * ======================================================================== */
    var BASE_Y = 0.68;
    // 主高台
    addBox(manorRoot, 8.2, BASE_Y, 6.2, 0, BASE_Y * 0.5, 0, mats.stone);
    addBox(manorRoot, 8.4, 0.12, 6.4, 0, BASE_Y + 0.04, 0, mats.stoneDark);
    // 前阶三级台阶
    addBox(manorRoot, 2.5, 0.22, 0.48, 0, 0.11, 3.45, mats.stone);
    addBox(manorRoot, 2.35, 0.44, 0.44, 0, 0.22, 3.16, mats.stone);
    addBox(manorRoot, 2.2, 0.62, 0.36, 0, 0.31, 2.95, mats.stone);
    // 丹陛石雕斜板
    var ramp = addBox(manorRoot, 0.72, 0.1, 1.05, 0, 0.34, 3.3, mats.stoneDark);
    ramp.rotation.x = 0.56;

    /* ========================================================================
     * B. 一层「栖霞正堂」（室内地板、双墙凹陷格栅窗、朱漆立柱、前廊）
     * ======================================================================== */
    var F1_Y = BASE_Y + 0.1;
    var indoorFloorMesh = addBox(manorRoot, 6.6, 0.14, 4.6, 0, F1_Y + 0.07, -0.4, mats.floor, true, true);
    var FLOOR_TOP = F1_Y + 0.14;

    // 后墙（真凹陷格栅窗洞）
    addBox(manorRoot, 2.2, 2.85, 0.26, -2.2, FLOOR_TOP + 1.425, -2.65, mats.plaster);
    addBox(manorRoot, 2.2, 2.85, 0.26, 2.2, FLOOR_TOP + 1.425, -2.65, mats.plaster);
    addBox(manorRoot, 2.2, 0.96, 0.26, 0, FLOOR_TOP + 0.48, -2.65, mats.plaster);
    addBox(manorRoot, 2.2, 0.62, 0.26, 0, FLOOR_TOP + 2.54, -2.65, mats.plaster);
    // 后窗凹框与宣纸窗格
    addBox(manorRoot, 2.24, 0.1, 0.34, 0, FLOOR_TOP + 0.98, -2.65, mats.timber);
    addBox(manorRoot, 2.24, 0.1, 0.34, 0, FLOOR_TOP + 2.22, -2.65, mats.timber);
    addBox(manorRoot, 0.1, 1.28, 0.34, -1.08, FLOOR_TOP + 1.6, -2.65, mats.timber);
    addBox(manorRoot, 0.1, 1.28, 0.34, 1.08, FLOOR_TOP + 1.6, -2.65, mats.timber);
    var f1BackPane = new THREE.Mesh(new THREE.PlaneGeometry(2.08, 1.18), mats.windowPaper);
    f1BackPane.position.set(0, FLOOR_TOP + 1.6, -2.66);
    manorRoot.add(f1BackPane);

    // 左墙 + 月洞窗
    addBox(manorRoot, 0.26, 2.85, 4.6, -3.22, FLOOR_TOP + 1.425, -0.4, mats.plaster);
    var moonRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.055, 10, 28), mats.timber);
    moonRing.rotation.y = Math.PI / 2;
    moonRing.position.set(-3.08, FLOOR_TOP + 1.56, -0.4);
    manorRoot.add(moonRing);
    var moonPane = new THREE.Mesh(new THREE.CircleGeometry(0.53, 24), mats.windowPaper);
    moonPane.rotation.y = Math.PI / 2;
    moonPane.position.set(-3.07, FLOOR_TOP + 1.56, -0.4);
    manorRoot.add(moonPane);

    // 一层六根朱漆圆柱
    [[-3.25, -2.65], [3.25, -2.65], [-3.25, 2.15], [-1.3, 2.15], [1.3, 2.15], [3.25, 2.15]].forEach(function (p) {
      var col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 2.9, 12), mats.crimsonCol);
      col.position.set(p[0], FLOOR_TOP + 1.45, p[1]);
      col.castShadow = true; col.receiveShadow = true;
      manorRoot.add(col);
      // 柱础石墩
      var plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 10), mats.stone);
      plinth.position.set(p[0], FLOOR_TOP + 0.06, p[1]);
      manorRoot.add(plinth);
    });

    // 前廊护栏（中门留开）
    [-2.28, 2.28].forEach(function (cx) {
      addBox(manorRoot, 1.85, 0.07, 0.08, cx, FLOOR_TOP + 0.62, 2.15, mats.crimsonCol);
      addBox(manorRoot, 1.85, 0.06, 0.06, cx, FLOOR_TOP + 0.22, 2.15, mats.timber);
      for (var dx = -0.7; dx <= 0.72; dx += 0.35) {
        addBox(manorRoot, 0.05, 0.48, 0.05, cx + dx, FLOOR_TOP + 0.4, 2.15, mats.timber);
      }
    });

    // 一层额枋与「栖霞阁」金字匾额
    addBox(manorRoot, 6.9, 0.18, 0.2, 0, FLOOR_TOP + 2.86, 2.15, mats.crimsonCol);
    addBox(manorRoot, 6.9, 0.18, 0.2, 0, FLOOR_TOP + 2.86, -2.65, mats.timber);
    var plaqueMesh = addBox(manorRoot, 1.5, 0.52, 0.08, 0, FLOOR_TOP + 2.52, 2.26, mats.plaque);
    plaqueMesh.castShadow = true;

    // 一层外檐双盏垂挂宫灯
    var lanterns = [];
    [-1.3, 1.3].forEach(function (lx, idx) {
      var piv = new THREE.Group();
      piv.position.set(lx, FLOOR_TOP + 2.78, 2.38);
      manorRoot.add(piv);
      var rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), mats.walnut);
      rope.position.y = -0.17; piv.add(rope);
      var lTop = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.07, 6), mats.walnut);
      lTop.position.y = -0.36; piv.add(lTop);
      var lBody = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.32, 6), mats.lanternGlow);
      lBody.position.y = -0.54; piv.add(lBody);
      var lBot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.06, 6), mats.walnut);
      lBot.position.y = -0.72; piv.add(lBot);
      var tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 0.18, 6), mats.crimsonCol);
      tassel.position.y = -0.84; piv.add(tassel);
      piv.userData.phase = idx * 1.4;
      lanterns.push(piv);
    });

    /* ========================================================================
     * C. 一层下檐裙顶 + 二层「观星书阁」（支持平滑剖切隐藏）
     * ======================================================================== */
    var floor2Group = new THREE.Group();
    var F2_Y = FLOOR_TOP + 2.98;
    floor2Group.position.set(0, F2_Y, 0);
    manorRoot.add(floor2Group);

    // 二层地板与四周出挑回廊
    addBox(floor2Group, 7.6, 0.2, 5.8, 0, 0.1, -0.25, mats.timber);
    addBox(floor2Group, 5.2, 0.08, 3.6, 0, 0.22, -0.45, mats.floor);

    // 二层一圈下檐飞檐（四面出挑黛瓦裙檐）
    var skirtFront = addBox(floor2Group, 8.2, 0.12, 0.88, 0, -0.12, 2.75, mats.roofBase);
    skirtFront.rotation.x = 0.28;
    var skirtBack = addBox(floor2Group, 8.2, 0.12, 0.88, 0, -0.12, -3.25, mats.roofBase);
    skirtBack.rotation.x = -0.28;
    var skirtLeft = addBox(floor2Group, 0.88, 0.12, 6.2, -4.15, -0.12, -0.25, mats.roofBase);
    skirtLeft.rotation.z = 0.28;
    var skirtRight = addBox(floor2Group, 0.88, 0.12, 6.2, 4.15, -0.12, -0.25, mats.roofBase);
    skirtRight.rotation.z = -0.28;

    // 二层朱漆回廊栏杆
    addBox(floor2Group, 7.2, 0.07, 0.07, 0, 0.72, 2.48, mats.crimsonCol);
    addBox(floor2Group, 7.2, 0.06, 0.06, 0, 0.34, 2.48, mats.timber);
    for (var bx = -3.3; bx <= 3.32; bx += 0.55) {
      addBox(floor2Group, 0.05, 0.54, 0.05, bx, 0.45, 2.48, mats.timber);
    }
    [-3.55, 3.55].forEach(function (sx) {
      addBox(floor2Group, 0.07, 0.07, 5.2, sx, 0.72, -0.1, mats.crimsonCol);
      for (var bz = -2.4; bz <= 2.2; bz += 0.65) {
        addBox(floor2Group, 0.05, 0.54, 0.05, sx, 0.45, bz, mats.timber);
      }
    });

    // 二层观星书阁墙体与透光格栅窗
    addBox(floor2Group, 5.0, 2.25, 0.22, 0, 1.32, -2.18, mats.plaster);
    addBox(floor2Group, 0.22, 2.25, 3.5, -2.46, 1.32, -0.45, mats.plaster);
    var f2BackWin = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05), mats.windowPaper);
    f2BackWin.position.set(0, 1.38, -2.05);
    floor2Group.add(f2BackWin);

    // 二层四角朱漆柱
    [[-2.5, -2.2], [2.5, -2.2], [-2.5, 1.3], [2.5, 1.3]].forEach(function (p) {
      var col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 2.35, 10), mats.crimsonCol);
      col2.position.set(p[0], 1.35, p[1]);
      col2.castShadow = true;
      floor2Group.add(col2);
    });

    // 二层书阁内饰：交由独立模块 CottageWorld.UpperStudy 构建 + 东侧 7 抽屉储物柜
    var upperStudyCtrl = null;
    if (CW.UpperStudy && typeof CW.UpperStudy.build === "function") {
      upperStudyCtrl = CW.UpperStudy.build(floor2Group, palette);
    }
    var cabinetCtrl = null;
    if (CW.BathCabinet && typeof CW.BathCabinet.buildCabinet === "function") {
      cabinetCtrl = CW.BathCabinet.buildCabinet(floor2Group, {
        position: [2.04, 0.26, -0.45],
        rotY: -Math.PI / 2,
        seed: 4412
      });
    }
    var wardrobeCtrl = null;
    if (CW.EstateProps && typeof CW.EstateProps.buildWardrobeRack === "function") {
      wardrobeCtrl = CW.EstateProps.buildWardrobeRack(floor2Group, {
        position: [1.48, 0.26, -1.64],
        rotY: -0.58
      });
    }
    var gateStatuesCtrl = null;
    if (CW.EstateProps && typeof CW.EstateProps.buildGateStatues === "function") {
      gateStatuesCtrl = CW.EstateProps.buildGateStatues(manorRoot, { baseY: 0.02 });
    }

    /* ========================================================================
     * D. 顶层重檐歇山黛瓦屋顶（InstancedMesh 批处理，支持独立掀顶）
     * ======================================================================== */
    var roofGroup = new THREE.Group();
    roofGroup.position.set(0, F2_Y + 2.42, -0.45);
    manorRoot.add(roofGroup);
    M.buildPitchedTiledRoof(roofGroup, {
      width: 6.4, depth: 4.9, pitch: 0.34, seed: 9191
    }, palette);

    /* ========================================================================
     * E. 一层室内 8 件可挪动、可转向、可换漆色的东汉古风家具
     * ======================================================================== */
    var furnitureList = [];
    var furnitureMap = {};
    var artMeshRef = null;
    var incenseWisps = [];
    var manorInteractiveMeshes = [];
    if (upperStudyCtrl && upperStudyCtrl.interactiveMeshes) {
      for (var ui = 0; ui < upperStudyCtrl.interactiveMeshes.length; ui++) {
        manorInteractiveMeshes.push(upperStudyCtrl.interactiveMeshes[ui]);
      }
    }
    if (cabinetCtrl && cabinetCtrl.interactiveMeshes) {
      for (var ci = 0; ci < cabinetCtrl.interactiveMeshes.length; ci++) {
        manorInteractiveMeshes.push(cabinetCtrl.interactiveMeshes[ci]);
      }
    }
    if (wardrobeCtrl && wardrobeCtrl.interactiveMeshes) {
      for (var wi = 0; wi < wardrobeCtrl.interactiveMeshes.length; wi++) {
        manorInteractiveMeshes.push(wardrobeCtrl.interactiveMeshes[wi]);
      }
    }
    if (gateStatuesCtrl && gateStatuesCtrl.interactiveMeshes) {
      for (var gi = 0; gi < gateStatuesCtrl.interactiveMeshes.length; gi++) {
        manorInteractiveMeshes.push(gateStatuesCtrl.interactiveMeshes[gi]);
      }
    }
    var bathPoolCtrl = null;
    if (CW.BathCabinet && typeof CW.BathCabinet.buildBathPool === "function") {
      bathPoolCtrl = CW.BathCabinet.buildBathPool(manorRoot, {
        position: [2.08, FLOOR_TOP, -1.48],
        rotY: 0.25,
        seed: 8821
      });
      for (var bi = 0; bi < bathPoolCtrl.interactiveMeshes.length; bi++) {
        manorInteractiveMeshes.push(bathPoolCtrl.interactiveMeshes[bi]);
      }
    }
    var teaSuiteCtrl = null;
    var vanitySuiteCtrl = null;
    var floorLampGlowMat = new THREE.MeshStandardMaterial({
      color: "#FFF1D4", emissive: new THREE.Color("#FFB152"), emissiveIntensity: 0.9, roughness: 0.5
    });

    function createFurniture(cfg) {
      var root = new THREE.Group();
      root.position.set(cfg.x, cfg.y !== undefined ? cfg.y : FLOOR_TOP, cfg.z);
      root.rotation.y = cfg.rot || 0;
      root.userData.furnId = cfg.id;

      var mainMat = new THREE.MeshStandardMaterial({ color: M.FINISHES[0].hex, roughness: 0.66, metalness: 0.04 });
      var accentMat = new THREE.MeshStandardMaterial({ color: M.FINISHES[0].accent, roughness: 0.78 });
      cfg.build(root, mainMat, accentMat);

      root.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.furnId = cfg.id;
          ch.castShadow = true;
          ch.receiveShadow = true;
        }
      });

      manorRoot.add(root);
      var rec = {
        id: cfg.id,
        name: cfg.name,
        sub: cfg.sub,
        movable: cfg.movable !== false,
        defaultPos: { x: cfg.x, y: cfg.y !== undefined ? cfg.y : FLOOR_TOP, z: cfg.z, rot: cfg.rot || 0 },
        finishId: "natural",
        root: root,
        mainMat: mainMat,
        accentMat: accentMat
      };
      furnitureList.push(rec);
      furnitureMap[cfg.id] = rec;
      return rec;
    }

    createFurniture({
      id: "daybed", name: "罗汉榻", sub: "正堂小憩读卷", x: -1.85, z: -1.55, rot: 0,
      build: function (g, main, acc) {
        addBox(g, 1.95, 0.34, 1.05, 0, 0.22, 0, main);
        addBox(g, 1.82, 0.1, 0.94, 0, 0.42, 0.02, acc);
        addBox(g, 1.95, 0.48, 0.1, 0, 0.56, -0.48, main);
        addBox(g, 0.1, 0.38, 1.05, -0.92, 0.52, 0, main);
        addBox(g, 0.1, 0.38, 1.05, 0.92, 0.52, 0, main);
        var p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.48, 10), new THREE.MeshStandardMaterial({ color: "#C66353", roughness: 0.85 }));
        p1.rotation.x = Math.PI / 2; p1.position.set(-0.68, 0.56, -0.02); g.add(p1);
      }
    });

    createFurniture({
      id: "tea_table", name: "紫檀棋茶案", sub: "可对弈落子、倾壶斟热茶、轻按软垫", x: -0.06, z: 0.14, rot: 0,
      build: function (g, main) {
        if (CW.ManorInterior && typeof CW.ManorInterior.buildTeaSuite === "function") {
          teaSuiteCtrl = CW.ManorInterior.buildTeaSuite(g, main);
          for (var ti = 0; ti < teaSuiteCtrl.interactiveMeshes.length; ti++) {
            manorInteractiveMeshes.push(teaSuiteCtrl.interactiveMeshes[ti]);
          }
        } else {
          addBox(g, 1.25, 0.08, 0.78, 0, 0.44, 0, main);
        }
      }
    });

    createFurniture({
      id: "bookshelf", name: "博古书架", sub: "陈列竹简与青瓷", x: 2.45, z: 1.15, rot: -Math.PI / 2,
      build: function (g, main, acc) {
        addBox(g, 1.15, 1.72, 0.42, 0, 0.86, 0, main);
        addBox(g, 1.02, 1.56, 0.05, 0, 0.86, -0.17, new THREE.MeshStandardMaterial({ color: "#3A261B", roughness: 0.9 }));
        [0.42, 0.92, 1.4].forEach(function (sy) { addBox(g, 1.06, 0.05, 0.38, 0, sy, 0.01, acc); });
        var scMat = new THREE.MeshStandardMaterial({ color: "#DFC89B", roughness: 0.82 });
        for (var i = 0; i < 4; i++) {
          var sc = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.28, 8), scMat);
          sc.rotation.z = Math.PI / 2; sc.position.set(-0.22 + i * 0.08, 1.02, 0.05); g.add(sc);
        }
        var vase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.085, 0.24, 10), new THREE.MeshStandardMaterial({ color: "#79A39A", roughness: 0.32 }));
        vase.position.set(0.26, 1.54, 0.04); g.add(vase);
      }
    });

    createFurniture({
      id: "screen", name: "山水屏风", sub: "屏风之后藏着汤泉花瓣浴池", x: 1.72, z: -0.18, rot: -0.22,
      build: function (g, main) {
        var artM = new THREE.MeshStandardMaterial({ map: palette.textures.inkScreen, roughness: 0.85 });
        [-0.56, 0, 0.56].forEach(function (ox, idx) {
          var panel = new THREE.Group();
          panel.position.set(ox, 0.86, idx === 1 ? 0 : 0.12);
          panel.rotation.y = idx === 0 ? 0.32 : (idx === 2 ? -0.32 : 0);
          addBox(panel, 0.54, 1.65, 0.05, 0, 0, 0, main);
          var f = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 1.48), artM); f.position.z = 0.028; panel.add(f);
          var b = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 1.48), artM); b.rotation.y = Math.PI; b.position.z = -0.028; panel.add(b);
          g.add(panel);
        });
      }
    });

    createFurniture({
      id: "censer", name: "博山香炉", sub: "青烟袅袅", x: -2.45, z: 0.95, rot: 0,
      build: function (g, main) {
        addBox(g, 0.44, 0.52, 0.44, 0, 0.26, 0, main);
        var bronze = new THREE.MeshStandardMaterial({ color: "#6E7B6A", roughness: 0.42, metalness: 0.55 });
        var bowl = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), bronze); bowl.position.set(0, 0.64, 0); g.add(bowl);
        var lid = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 10), bronze); lid.position.set(0, 0.78, 0); g.add(lid);
        for (var w = 0; w < 5; w++) {
          var wisp = new THREE.Mesh(
            new THREE.SphereGeometry(0.032 + w * 0.008, 6, 6),
            new THREE.MeshBasicMaterial({ color: "#F7F3EA", transparent: true, opacity: 0.32 })
          );
          wisp.position.set(0, 0.92 + w * 0.14, 0);
          wisp.userData.phase = w * 1.25;
          g.add(wisp);
          incenseWisps.push(wisp);
        }
      }
    });

    createFurniture({
      id: "vanity_table", name: "临窗梳妆台", sub: "可拭镜面薄雾、轻启雕花镜奁", x: -2.52, z: -0.28, rot: Math.PI / 2,
      build: function (g, main) {
        if (CW.ManorInterior && typeof CW.ManorInterior.buildVanitySuite === "function") {
          vanitySuiteCtrl = CW.ManorInterior.buildVanitySuite(g);
          for (var vi = 0; vi < vanitySuiteCtrl.interactiveMeshes.length; vi++) {
            manorInteractiveMeshes.push(vanitySuiteCtrl.interactiveMeshes[vi]);
          }
        } else {
          addBox(g, 1.08, 0.56, 0.48, 0, 0.28, 0, main);
        }
      }
    });

    createFurniture({
      id: "guqin", name: "案上古琴", sub: "七弦清音", x: 0.15, z: -2.05, rot: 0,
      build: function (g, main) {
        addBox(g, 1.28, 0.06, 0.42, 0, 0.58, 0, main);
        addBox(g, 0.08, 0.56, 0.36, -0.52, 0.28, 0, main);
        addBox(g, 0.08, 0.56, 0.36, 0.52, 0.28, 0, main);
        addBox(g, 1.12, 0.055, 0.2, 0, 0.64, 0, new THREE.MeshStandardMaterial({ color: "#2B1E1A", roughness: 0.32, metalness: 0.12 }));
      }
    });

    createFurniture({
      id: "floor_lamp", name: "落地宫灯", sub: "夜读暖光", x: 0.95, z: 1.38, rot: 0,
      build: function (g, main) {
        var base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 10), main); base.position.y = 0.03; g.add(base);
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.28, 8), main); pole.position.y = 0.66; g.add(pole);
        var shade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.32, 6), floorLampGlowMat); shade.position.y = 1.38; g.add(shade);
      }
    });

    createFurniture({
      id: "frame_wall", name: "藏品装裱画框", sub: "可展陈背包手作真图", x: -2.18, y: FLOOR_TOP + 1.52, z: -2.49, rot: 0, movable: false,
      build: function (g, main) {
        addBox(g, 1.18, 1.38, 0.07, 0, 0, 0, main);
        artMeshRef = new THREE.Mesh(
          new THREE.PlaneGeometry(1.02, 1.22),
          new THREE.MeshStandardMaterial({ map: palette.textures.defaultArt, roughness: 0.6 })
        );
        artMeshRef.position.z = 0.04;
        g.add(artMeshRef);
      }
    });

    // 选中高亮光圈
    var selRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.65, 28),
      new THREE.MeshBasicMaterial({ color: "#D96A52", transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.position.y = FLOOR_TOP + 0.03;
    selRing.visible = false;
    manorRoot.add(selRing);

    /* ========================================================================
     * F. 剖切视图控制（合檐观楼 / 赏二层 / 赏一层）+ 动画更新
     * ======================================================================== */
    var cutawayMode = "full"; // full | floor2 | floor1
    var targetRoofY = F2_Y + 2.42;
    var targetF2Y = F2_Y;

    function setCutawayMode(mode) {
      cutawayMode = mode || "full";
      if (cutawayMode === "full") {
        roofGroup.visible = true;
        floor2Group.visible = true;
        targetRoofY = F2_Y + 2.42;
        targetF2Y = F2_Y;
      } else if (cutawayMode === "floor2") {
        roofGroup.visible = false;
        floor2Group.visible = true;
        targetF2Y = F2_Y;
      } else if (cutawayMode === "floor1") {
        roofGroup.visible = false;
        floor2Group.visible = false;
      }
    }

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.manorAction) return null;
      var act = hit.object.userData.manorAction;
      if (act === "pour_tea" && teaSuiteCtrl) {
        teaSuiteCtrl.pour();
        return { action: "pour_tea", message: "轻提青瓷茶壶，热气腾腾的琥珀茶汤注满茶盏" };
      }
      if (act === "place_stone" && teaSuiteCtrl) {
        var res = teaSuiteCtrl.placeStoneFromWorldPoint(hit.point);
        return { action: "place_stone", message: res.message };
      }
      if (act === "squish_cushion" && teaSuiteCtrl) {
        var cRes = teaSuiteCtrl.squishCushion(hit.object.userData.cushionIndex);
        return { action: "squish_cushion", message: "轻按" + (cRes ? cRes.label : "软垫") + "，棉芯绵软回弹" };
      }
      if (act === "toggle_vanity_box" && vanitySuiteCtrl) {
        var bRes = vanitySuiteCtrl.toggleBox();
        return { action: "toggle_vanity_box", message: bRes.message };
      }
      if (act === "wipe_mirror" && vanitySuiteCtrl) {
        var mRes = vanitySuiteCtrl.wipeMirror(hit.uv);
        return { action: "wipe_mirror", message: mRes.message };
      }
      if (act === "cabinet_drawer" && cabinetCtrl) {
        var dRes = cabinetCtrl.toggleDrawer(hit.object.userData.drawerIndex);
        return dRes ? { action: act, message: dRes.message } : null;
      }
      if (act === "bath_splash" && bathPoolCtrl) {
        var sRes = bathPoolCtrl.splashAndAddPetals();
        return sRes ? { action: act, message: sRes.message } : null;
      }
      if (act === "bath_lamp" && bathPoolCtrl) {
        var lRes = bathPoolCtrl.toggleLamp();
        return lRes ? { action: act, message: lRes.message } : null;
      }
      if (act === "gate_statue" && gateStatuesCtrl) {
        var stRes = gateStatuesCtrl.tapStatue(hit.object.userData.statueIndex);
        return stRes ? { action: act, message: stRes.message } : null;
      }
      if (act === "wardrobe_rack" && wardrobeCtrl) {
        var wrRes = wardrobeCtrl.cycleOutfit();
        return wrRes ? { action: act, message: wrRes.message } : null;
      }
      if (upperStudyCtrl) {
        var uRes = upperStudyCtrl.handleInteract(hit);
        if (uRes) return uRes;
      }
      return null;
    }

    function update(t, dt) {
      var stepDt = Math.min(0.05, dt || 0.016);
      // 廊灯随风轻摆
      for (var i = 0; i < lanterns.length; i++) {
        var lv = lanterns[i];
        lv.rotation.z = Math.sin(t * 1.3 + lv.userData.phase) * 0.05;
        lv.rotation.x = Math.cos(t * 1.0 + lv.userData.phase) * 0.022;
      }
      // 二层观星书阁、抽屉柜、衣架、门前石雕与一层汤泉浴池帧更新
      if (upperStudyCtrl) upperStudyCtrl.update(t, stepDt);
      if (cabinetCtrl) cabinetCtrl.update(stepDt);
      if (wardrobeCtrl) wardrobeCtrl.update(t, stepDt);
      if (gateStatuesCtrl) gateStatuesCtrl.update(t, stepDt);
      if (bathPoolCtrl) bathPoolCtrl.update(t, stepDt);
      // 博山香炉青烟
      for (var j = 0; j < incenseWisps.length; j++) {
        var w = incenseWisps[j];
        var cyc = (t * 0.42 + w.userData.phase) % 1;
        w.position.y = 0.9 + cyc * 0.72;
        w.position.x = Math.sin(t * 1.8 + w.userData.phase) * 0.06 * cyc;
        w.material.opacity = Math.sin(cyc * Math.PI) * 0.34;
      }
      // 室内精装互动模块帧更新（倒茶、热气、软垫回弹、落子动画、梳妆盒与镜雾）
      if (teaSuiteCtrl) teaSuiteCtrl.update(stepDt, t);
      if (vanitySuiteCtrl) vanitySuiteCtrl.update(stepDt, t);
      // 剖切平滑位置
      roofGroup.position.y += (targetRoofY - roofGroup.position.y) * 0.16;
      floor2Group.position.y += (targetF2Y - floor2Group.position.y) * 0.16;
    }

    function setLampGlow(on) {
      floorLampGlowMat.emissiveIntensity = on ? 0.95 : 0.1;
    }

    return {
      root: manorRoot,
      indoorFloorMesh: indoorFloorMesh,
      floorTopY: FLOOR_TOP,
      furnitureList: furnitureList,
      furnitureMap: furnitureMap,
      interactiveMeshes: manorInteractiveMeshes,
      handleInteract: handleInteract,
      selRing: selRing,
      artMeshRef: artMeshRef,
      setCutawayMode: setCutawayMode,
      getCutawayMode: function () { return cutawayMode; },
      setLampGlow: setLampGlow,
      update: update
    };
  }

  CW.ManorZone = {
    build: buildManorZone
  };
})(typeof window !== "undefined" ? window : globalThis);

