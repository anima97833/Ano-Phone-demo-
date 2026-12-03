/**
 * Milvus/cottage_bath_cabinet.js (v1.0)
 * 「广陵王府 · 多层可拉出储物抽屉柜 & 东汉汉白玉浮雕汤泉花瓣沐浴池」
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.BathCabinet
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 7731) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function addBox(parent, w, h, d, x, y, z, mat) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /* ==========================================================================
   * 模块一：双列 7 抽屉原木象牙漆储物柜（对标图 1，每只抽屉均可平滑拉出/推回）
   * ========================================================================== */
  function buildCabinet(parent, opts) {
    opts = opts || {};
    var rand = createRng(opts.seed || 4412);
    var root = new THREE.Group();
    if (opts.position) root.position.set(opts.position[0], opts.position[1], opts.position[2]);
    if (typeof opts.rotY === "number") root.rotation.y = opts.rotY;
    parent.add(root);

    var interactiveMeshes = [];
    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) ch.userData[k] = extra[k];
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    var oakMat = new THREE.MeshStandardMaterial({ color: "#CFA87C", roughness: 0.68 });
    var oakDarkMat = new THREE.MeshStandardMaterial({ color: "#A9825A", roughness: 0.74 });
    var ivoryMat = new THREE.MeshStandardMaterial({ color: "#F1ECE2", roughness: 0.52 });
    var handleMat = new THREE.MeshStandardMaterial({ color: "#3A312A", roughness: 0.35, metalness: 0.62 });
    var stonePadMat = new THREE.MeshStandardMaterial({ color: "#34373B", roughness: 0.72 });

    var cabW = 1.62, cabH = 0.72, cabD = 0.48;
    // 顶部通长原木台面 + 底座支脚
    addBox(root, cabW, 0.048, cabD, 0, cabH - 0.024, 0, oakMat);
    // 左柜体 (x: -0.52, w: 0.54) & 右柜体 (x: +0.52, w: 0.54)，中间留雅致净空
    [-0.52, 0.52].forEach(function (cx) {
      addBox(root, 0.54, cabH - 0.09, cabD - 0.04, cx, (cabH - 0.09) * 0.5 + 0.04, -0.01, oakMat);
      addBox(root, 0.48, 0.04, cabD - 0.08, cx, 0.02, -0.01, oakDarkMat);
    });

    // 7 只独立可拉出象牙白抽屉（左侧 3 格 + 右侧 4 格，还原图 1 错落层高）
    var drawers = [];
    var drawerSecrets = [
      { name: "丝绸书信卷", color: "#D9B982" },
      { name: "绣纹香囊",   color: "#C45B56" },
      { name: "温润白玉佩", color: "#CBE2D0" },
      { name: "朱砂印泥匣", color: "#9C3B34" },
      { name: "松烟墨条",   color: "#2B2D33" },
      { name: "素雅折扇",   color: "#E8DCC2" },
      { name: "青瓷小香盒", color: "#80AAA0" }
    ];

    function addDrawer(colX, yCenter, dHeight, idx) {
      var dGroup = new THREE.Group();
      var restZ = cabD * 0.5 - 0.02;
      dGroup.position.set(colX, yCenter, restZ);
      root.add(dGroup);

      // 象牙白抽屉面板 + 暗木抽屉匣身
      var face = addBox(dGroup, 0.49, dHeight - 0.016, 0.026, 0, 0, 0, ivoryMat);
      var tray = addBox(dGroup, 0.45, dHeight * 0.62, 0.34, 0, -dHeight * 0.14, -0.18, oakDarkMat);
      // 精致深铜一字长拉手
      var pull = addBox(dGroup, 0.14, 0.016, 0.022, 0, dHeight * 0.12, 0.022, handleMat);
      // 抽屉内藏小物（拉出时清晰可见）
      var sec = drawerSecrets[idx % drawerSecrets.length];
      var item = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.032, 0.09),
        new THREE.MeshStandardMaterial({ color: sec.color, roughness: 0.55 })
      );
      item.position.set((rand() - 0.5) * 0.1, -dHeight * 0.08, -0.14);
      item.rotation.y = (rand() - 0.5) * 0.5;
      dGroup.add(item);

      tag(dGroup, "cabinet_drawer", { drawerIndex: idx, secretName: sec.name });
      drawers.push({
        group: dGroup,
        face: face,
        tray: tray,
        pull: pull,
        restZ: restZ,
        open: false,
        curOffset: 0,
        secretName: sec.name
      });
    }

    // 左列 3 格（高抽屉）
    addDrawer(-0.52, 0.56, 0.19, 0);
    addDrawer(-0.52, 0.36, 0.19, 1);
    addDrawer(-0.52, 0.16, 0.19, 2);
    // 右列 4 格（精细 4 层抽屉）
    addDrawer(0.52, 0.59, 0.14, 3);
    addDrawer(0.52, 0.44, 0.14, 4);
    addDrawer(0.52, 0.29, 0.14, 5);
    addDrawer(0.52, 0.14, 0.14, 6);

    // 台面陈设（对标图 1：黑石垫、翻开书册、一对琥珀香薰瓶、两盆青翠小绿植）
    addBox(root, 0.44, 0.01, 0.3, 0.0, cabH + 0.005, 0.02, stonePadMat);
    // 左侧翻开书册
    addBox(root, 0.22, 0.022, 0.16, -0.34, cabH + 0.011, 0.02, new THREE.MeshStandardMaterial({ color: "#F2E9D8", roughness: 0.85 }));
    // 右侧红棕手札
    addBox(root, 0.16, 0.022, 0.13, 0.32, cabH + 0.011, 0.06, new THREE.MeshStandardMaterial({ color: "#B86E58", roughness: 0.72 }));
    // 一对琥珀色玻璃香薰瓶
    var amberGlass = new THREE.MeshStandardMaterial({ color: "#C6833A", roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.86 });
    [0.24, 0.32].forEach(function (bx, i) {
      var bt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, i === 0 ? 0.11 : 0.085, 10), amberGlass);
      bt.position.set(bx, cabH + (i === 0 ? 0.055 : 0.0425), -0.11);
      root.add(bt);
    });
    // 两盆青翠绿植（左后 + 右中）
    var greenM = new THREE.MeshStandardMaterial({ color: "#588644", roughness: 0.76, side: THREE.DoubleSide });
    [[-0.64, -0.06, 0.075], [0.54, -0.06, 0.058]].forEach(function (pt) {
      var pot = new THREE.Mesh(new THREE.CylinderGeometry(pt[2], pt[2] * 0.82, 0.1, 10), new THREE.MeshStandardMaterial({ color: "#4D453F", roughness: 0.82 }));
      pot.position.set(pt[0], cabH + 0.05, pt[1]);
      root.add(pot);
      for (var k = 0; k < 8; k++) {
        var lf = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.13, 4), greenM);
        var a = (k / 8) * Math.PI * 2;
        lf.position.set(pt[0] + Math.cos(a) * 0.03, cabH + 0.13, pt[1] + Math.sin(a) * 0.03);
        lf.rotation.z = -Math.cos(a) * 0.45;
        lf.rotation.x = Math.sin(a) * 0.45;
        root.add(lf);
      }
    });

    function toggleDrawer(idx) {
      var d = drawers[idx];
      if (!d) return null;
      d.open = !d.open;
      triggerHaptic(10);
      return {
        index: idx,
        open: d.open,
        message: d.open ? ("轻拉抽屉，内藏一方「" + d.secretName + "」") : "轻轻推回抽屉，严丝合缝"
      };
    }

    function update(dt) {
      var step = Math.min(0.05, dt || 0.016);
      for (var i = 0; i < drawers.length; i++) {
        var d = drawers[i];
        var target = d.open ? 0.19 : 0;
        if (Math.abs(d.curOffset - target) > 0.001) {
          d.curOffset += (target - d.curOffset) * Math.min(1, step * 10);
          d.group.position.z = d.restZ + d.curOffset;
        }
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      toggleDrawer: toggleDrawer,
      update: update,
      getStats: function () {
        return {
          drawerCount: drawers.length,
          drawer1Open: drawers[1].open,
          drawer1Offset: drawers[1].curOffset
        };
      }
    };
  }

  /* ==========================================================================
   * 模块二：东汉汉白玉浮雕汤泉花瓣沐浴池（对标图 2）
   * ========================================================================== */
  function buildBathPool(parent, opts) {
    opts = opts || {};
    var rand = createRng(opts.seed || 8821);
    var root = new THREE.Group();
    if (opts.position) root.position.set(opts.position[0], opts.position[1], opts.position[2]);
    if (typeof opts.rotY === "number") root.rotation.y = opts.rotY;
    parent.add(root);

    var interactiveMeshes = [];
    function tag(obj, action) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = action;
          interactiveMeshes.push(ch);
        }
      });
    }

    var jadeStoneMat = new THREE.MeshStandardMaterial({ color: "#DFD5C2", roughness: 0.62 });
    var reliefGoldMat = new THREE.MeshStandardMaterial({ color: "#C8A978", roughness: 0.46, metalness: 0.25 });
    var woodMat = new THREE.MeshStandardMaterial({ color: "#7A5B47", roughness: 0.68 });
    var bronzeMat = new THREE.MeshStandardMaterial({ color: "#5E5042", roughness: 0.42, metalness: 0.58 });

    var R = 0.68;
    var wallH = 0.38;

    // 1. 圆形汉白玉浴池外壁 + 环绕云纹浮雕带 + 圆润池沿
    var tubOuter = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.94, wallH, 28, 1, true), jadeStoneMat);
    tubOuter.position.y = wallH * 0.5;
    tubOuter.material.side = THREE.DoubleSide;
    tubOuter.castShadow = true; tubOuter.receiveShadow = true;
    root.add(tubOuter);

    var tubFloor = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.92, R * 0.92, 0.05, 24), jadeStoneMat);
    tubFloor.position.y = 0.025;
    root.add(tubFloor);

    // 池沿厚实圆环
    var rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.048, 10, 32), woodMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = wallH;
    rim.castShadow = true;
    root.add(rim);

    // 池壁外圈 12 枚古典云纹浮雕饰块
    for (var rl = 0; rl < 12; rl++) {
      var ra = (rl / 12) * Math.PI * 2;
      var motif = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.015, 6, 12), reliefGoldMat);
      motif.position.set(Math.cos(ra) * (R * 0.99), wallH * 0.46, Math.sin(ra) * (R * 0.99));
      motif.rotation.y = -ra + Math.PI / 2;
      root.add(motif);
    }

    // 2. 左右双弧形原木扶手（左搭绯红柔巾，右挂墨蓝束带，对标图 2）
    [-1, 1].forEach(function (side) {
      var arch = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 16, Math.PI), woodMat);
      arch.position.set(side * (R - 0.02), wallH + 0.02, 0);
      arch.rotation.y = Math.PI / 2;
      arch.rotation.x = side * 0.18;
      root.add(arch);
    });
    // 左侧绯红搭巾
    var towel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.18), new THREE.MeshStandardMaterial({ color: "#9C3F44", roughness: 0.88 }));
    towel.position.set(-R - 0.02, wallH - 0.02, 0.02);
    towel.rotation.z = 0.22;
    root.add(towel);

    // 3. 三阶汉白玉登池台阶 + 池畔香露小矮几（对标图 2 右下角）
    var stepGroup = new THREE.Group();
    stepGroup.position.set(0.46, 0, 0.56);
    stepGroup.rotation.y = -0.62;
    root.add(stepGroup);
    addBox(stepGroup, 0.4, 0.1, 0.14, 0, 0.05, 0.14, jadeStoneMat);
    addBox(stepGroup, 0.4, 0.2, 0.14, 0, 0.1, 0.0, jadeStoneMat);
    addBox(stepGroup, 0.4, 0.3, 0.14, 0, 0.15, -0.14, jadeStoneMat);

    // 池边香露瓶托盘
    addBox(root, 0.26, 0.05, 0.14, 0.12, 0.05, 0.78, woodMat);
    var oil1 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.09, 10), new THREE.MeshStandardMaterial({ color: "#E9F0F2", roughness: 0.25 }));
    oil1.position.set(0.16, 0.12, 0.78);
    var oil2 = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshStandardMaterial({ color: "#9BB8D0", roughness: 0.25 }));
    oil2.position.set(0.08, 0.1, 0.78);
    root.add(oil1, oil2);

    // 4. 跨池原木置物桥 + 立体鲜果茶盘（葡萄、西瓜、蜜柑，对标图 2）
    addBox(root, R * 1.92, 0.036, 0.16, 0, wallH + 0.015, 0, woodMat);
    var tray = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.025, 18), woodMat);
    tray.position.set(0, wallH + 0.044, 0);
    root.add(tray);

    // 紫葡萄串（7 颗小珠簇）
    var grapeMat = new THREE.MeshStandardMaterial({ color: "#6851A8", roughness: 0.35 });
    for (var gr = 0; gr < 7; gr++) {
      var gp = new THREE.Mesh(new THREE.SphereGeometry(0.02, 7, 6), grapeMat);
      gp.position.set(-0.05 + (gr % 3) * 0.024, wallH + 0.072 + (gr > 3 ? 0.018 : 0), 0.03 + Math.floor(gr / 3) * 0.022);
      root.add(gp);
    }
    // 红瓤西瓜切瓣
    var melon = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.085, 4), new THREE.MeshStandardMaterial({ color: "#D95B58", roughness: 0.55 }));
    melon.rotation.z = -1.2;
    melon.position.set(0.06, wallH + 0.078, -0.04);
    root.add(melon);
    // 金黄蜜柑两颗
    var citrusMat = new THREE.MeshStandardMaterial({ color: "#E8A642", roughness: 0.42 });
    [[0.07, 0.05], [-0.04, -0.06]].forEach(function (cp) {
      var ct = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), citrusMat);
      ct.position.set(cp[0], wallH + 0.075, cp[1]);
      root.add(ct);
    });

    // 5. 池畔曲杆粉红宫灯（可点击开关暖光，对标图 2 左侧）
    var lampGroup = new THREE.Group();
    lampGroup.position.set(-R - 0.14, 0, -0.32);
    root.add(lampGroup);
    var lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.04, 10), bronzeMat);
    lBase.position.y = 0.02;
    var lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1.02, 8), bronzeMat);
    lPole.position.y = 0.52;
    var lHook = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.015, 6, 14, Math.PI), bronzeMat);
    lHook.position.set(0.11, 1.02, 0);
    var lGlobeMat = new THREE.MeshStandardMaterial({
      color: "#FFD4DE", emissive: new THREE.Color("#FF8DA8"), emissiveIntensity: 1.05, roughness: 0.35
    });
    var lGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), lGlobeMat);
    lGlobe.scale.set(1.0, 0.88, 1.0);
    lGlobe.position.set(0.22, 0.9, 0);
    var lTassel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.12, 6), new THREE.MeshStandardMaterial({ color: "#B84254", roughness: 0.7 }));
    lTassel.position.set(0.22, 0.78, 0);
    var lLight = new THREE.PointLight("#FFA8BC", 0.72, 3.6, 1.8);
    lLight.position.set(0.22, 0.88, 0);
    lampGroup.add(lBase, lPole, lHook, lGlobe, lTassel, lLight);
    tag(lampGroup, "bath_lamp");

    var lampOn = true;
    function toggleLamp() {
      lampOn = !lampOn;
      lLight.intensity = lampOn ? 0.72 : 0;
      lGlobeMat.emissiveIntensity = lampOn ? 1.05 : 0.06;
      triggerHaptic(10);
      return { on: lampOn, message: lampOn ? "点亮池畔粉红莲灯，汤泉暖意融融" : "熄灭池畔宫灯，静享温汤幽韵" };
    }

    // 6. 温润奶白汤泉水面 + 漂浮红梅花瓣与香叶 + 16 枚袅袅氤氲热雾
    var waterY = wallH - 0.045;
    var waterMat = new THREE.MeshStandardMaterial({
      color: "#F3EAD6", roughness: 0.16, metalness: 0.08, transparent: true, opacity: 0.92
    });
    var waterMesh = new THREE.Mesh(new THREE.CircleGeometry(R - 0.03, 28), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = waterY;
    root.add(waterMesh);
    tag(waterMesh, "bath_splash");

    var rippleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.12, 24),
      new THREE.MeshBasicMaterial({ color: "#FFFDF6", transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    rippleRing.rotation.x = -Math.PI / 2;
    rippleRing.position.y = waterY + 0.006;
    root.add(rippleRing);

    var floatingPetals = [];
    var pColors = ["#E26D76", "#F2A0A8", "#C84B58", "#6B965E"];
    function spawnFloatingPetal() {
      if (floatingPetals.length >= 28) return;
      var ang = rand() * Math.PI * 2;
      var rad = 0.24 + rand() * (R - 0.34);
      var pm = new THREE.Mesh(
        new THREE.CircleGeometry(0.034 + rand() * 0.016, 5),
        new THREE.MeshStandardMaterial({ color: pColors[Math.floor(rand() * pColors.length)], roughness: 0.55, side: THREE.DoubleSide })
      );
      pm.rotation.x = -Math.PI / 2;
      pm.position.set(Math.cos(ang) * rad, waterY + 0.008, Math.sin(ang) * rad);
      root.add(pm);
      floatingPetals.push({ mesh: pm, angle: ang, rad: rad, speed: (rand() - 0.5) * 0.35, phase: rand() * Math.PI * 2 });
    }
    for (var fp = 0; fp < 14; fp++) spawnFloatingPetal();

    // 16 枚袅袅氤氲热汽
    var steamWisps = [];
    var steamGeo = new THREE.SphereGeometry(0.055, 7, 6);
    for (var sw = 0; sw < 16; sw++) {
      var sMesh = new THREE.Mesh(
        steamGeo,
        new THREE.MeshBasicMaterial({ color: "#FFFDF8", transparent: true, opacity: 0.18, depthWrite: false })
      );
      var sa = rand() * Math.PI * 2;
      var sr = rand() * (R - 0.16);
      sMesh.position.set(Math.cos(sa) * sr, waterY + 0.06, Math.sin(sa) * sr);
      root.add(sMesh);
      steamWisps.push({ mesh: sMesh, bx: Math.cos(sa) * sr, bz: Math.sin(sa) * sr, phase: rand(), speed: 0.28 + rand() * 0.2 });
    }

    var splashBoostUntil = 0;
    var rippleAge = 99;
    var simTime = 0;

    function splashAndAddPetals() {
      splashBoostUntil = simTime + 8.5;
      rippleAge = 0;
      for (var k = 0; k < 4; k++) spawnFloatingPetal();
      triggerHaptic(16);
      return {
        petalCount: floatingPetals.length,
        message: "撒入一把红梅香瓣，温热汤泉泛起涟漪、热雾氤氲"
      };
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);

      // 汤泉水面微伏呼吸
      waterMesh.position.y = waterY + Math.sin(simTime * 1.8) * 0.006;

      // 涟漪扩散
      if (rippleAge < 1.4) {
        rippleAge += step;
        var p = rippleAge / 1.4;
        rippleRing.scale.set(1 + p * 4.5, 1 + p * 4.5, 1);
        rippleRing.material.opacity = (1 - p) * 0.58;
      } else {
        rippleRing.material.opacity = 0;
      }

      // 漂浮花瓣随波缓转
      for (var i = 0; i < floatingPetals.length; i++) {
        var f = floatingPetals[i];
        f.angle += step * f.speed * 0.45;
        f.mesh.position.set(
          Math.cos(f.angle) * f.rad,
          waterMesh.position.y + 0.008 + Math.sin(simTime * 2.2 + f.phase) * 0.004,
          Math.sin(f.angle) * f.rad
        );
        f.mesh.rotation.z += step * 0.4;
      }

      // 氤氲热雾持续升腾
      var boost = simTime < splashBoostUntil ? 1.55 : 0.72;
      for (var j = 0; j < steamWisps.length; j++) {
        var wp = steamWisps[j];
        var cyc = (simTime * wp.speed + wp.phase) % 1;
        wp.mesh.position.y = waterY + 0.04 + cyc * 0.62;
        wp.mesh.position.x = wp.bx + Math.sin(simTime * 1.4 + wp.phase * 6) * 0.07 * cyc;
        wp.mesh.position.z = wp.bz + Math.cos(simTime * 1.2 + wp.phase * 6) * 0.07 * cyc;
        var sc = 0.7 + cyc * 1.6;
        wp.mesh.scale.set(sc, sc * 1.1, sc);
        wp.mesh.material.opacity = Math.sin(cyc * Math.PI) * 0.24 * boost;
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      splashAndAddPetals: splashAndAddPetals,
      toggleLamp: toggleLamp,
      update: update,
      getStats: function () {
        return {
          petalCount: floatingPetals.length,
          lampOn: lampOn,
          steamCount: steamWisps.length,
          isSplashing: simTime < splashBoostUntil
        };
      }
    };
  }

  CW.BathCabinet = {
    buildCabinet: buildCabinet,
    buildBathPool: buildBathPool
  };
})(typeof window !== "undefined" ? window : globalThis);

