/**
 * Milvus/cottage_north_flora.js (v1.0)
 * 「广陵王府 · 北后庭雅趣组（苔草五阶汉白玉石梯 + 三座双层繁花架 + 竹林两只漫步开屏白孔雀）」
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.NorthFlora
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function playPeacockChime() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!CW._floraAudioCtx) CW._floraAudioCtx = new AC();
      var ctx = CW._floraAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      [880, 1174.66, 1318.5].forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        g.gain.setValueAtTime(0.001, now + idx * 0.1);
        g.gain.linearRampToValueAtTime(0.065, now + idx * 0.1 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.1 + 0.55);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.58);
      });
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
   * 1. 单座双层原木繁花架（对标图 2：向日葵 + 淡紫芙蓉 + 柔粉蝴蝶兰 + 奶黄玉兰）
   * ========================================================================== */
  function buildFlowerRack(shared) {
    var g = new THREE.Group();

    // 双层原木错落架台（前低后高）
    addBox(g, 0.72, 0.04, 0.22, 0, 0.18, 0.14, shared.rackWood);
    addBox(g, 0.72, 0.04, 0.22, 0, 0.34, -0.10, shared.rackWood);
    [[-0.31, 0.14, 0.18], [0.31, 0.14, 0.18], [-0.31, -0.1, 0.34], [0.31, -0.1, 0.34]].forEach(function (lp) {
      addBox(g, 0.04, lp[2], 0.04, lp[0], lp[2] * 0.5, lp[1], shared.rackDark);
    });
    // 两侧连接横撑
    [-0.31, 0.31].forEach(function (sx) {
      addBox(g, 0.03, 0.03, 0.26, sx, 0.06, 0.02, shared.rackDark);
    });

    // 可随点击摇曳的 4 盆立体繁花容器
    var bloomsGroup = new THREE.Group();
    g.add(bloomsGroup);

    function addStemAndLeaves(parent, x, y, z, h) {
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, h, 6), shared.stemMat);
      stem.position.set(x, y + h * 0.5, z);
      parent.add(stem);
      [-1, 1].forEach(function (s) {
        var lf = new THREE.Mesh(shared.leafGeo, shared.leafMat);
        lf.position.set(x + s * 0.065, y + h * 0.35, z);
        lf.rotation.z = -s * 0.72;
        parent.add(lf);
      });
    }

    // A. 左前白方瓷盆 + 鹅黄向日葵
    addBox(bloomsGroup, 0.15, 0.12, 0.15, -0.18, 0.26, 0.14, shared.potWhite);
    addStemAndLeaves(bloomsGroup, -0.18, 0.32, 0.14, 0.16);
    var sunHead = new THREE.Group();
    sunHead.position.set(-0.18, 0.49, 0.16);
    sunHead.rotation.x = 0.35;
    var sunCore = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.026, 10), shared.sunCenter);
    sunCore.rotation.x = Math.PI / 2;
    sunHead.add(sunCore);
    for (var sp = 0; sp < 10; sp++) {
      var sa = (sp / 10) * Math.PI * 2;
      var pt = new THREE.Mesh(shared.petalGeo, shared.sunYellow);
      pt.position.set(Math.cos(sa) * 0.072, Math.sin(sa) * 0.072, 0);
      pt.rotation.z = sa;
      sunHead.add(pt);
    }
    bloomsGroup.add(sunHead);

    // B. 右前青绿小盆 + 淡紫五瓣芙蓉花
    addBox(bloomsGroup, 0.12, 0.11, 0.12, 0.16, 0.255, 0.15, shared.potGreen);
    addStemAndLeaves(bloomsGroup, 0.16, 0.31, 0.15, 0.15);
    var lilacHead = new THREE.Group();
    lilacHead.position.set(0.16, 0.47, 0.17);
    lilacHead.rotation.x = 0.45;
    for (var lp2 = 0; lp2 < 5; lp2++) {
      var la = (lp2 / 5) * Math.PI * 2;
      var pt2 = new THREE.Mesh(shared.widePetalGeo, shared.lilacMat);
      pt2.position.set(Math.cos(la) * 0.068, Math.sin(la) * 0.068, 0);
      pt2.rotation.z = la;
      lilacHead.add(pt2);
    }
    bloomsGroup.add(lilacHead);

    // C. 左后陶圆盆 + 柔粉蝴蝶兰
    var pot3 = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.11, 10), shared.potClay);
    pot3.position.set(-0.16, 0.415, -0.1);
    bloomsGroup.add(pot3);
    addStemAndLeaves(bloomsGroup, -0.16, 0.47, -0.1, 0.22);
    var orchidHead = new THREE.Group();
    orchidHead.position.set(-0.16, 0.70, -0.07);
    orchidHead.rotation.x = 0.28;
    for (var op = 0; op < 5; op++) {
      var oa = (op / 5) * Math.PI * 2;
      var opt = new THREE.Mesh(shared.widePetalGeo, shared.pinkOrchid);
      opt.position.set(Math.cos(oa) * 0.074, Math.sin(oa) * 0.074, 0);
      opt.rotation.z = oa;
      orchidHead.add(opt);
    }
    bloomsGroup.add(orchidHead);

    // D. 右后白圆盆 + 奶黄玉兰/水仙
    var pot4 = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.11, 10), shared.potWhite);
    pot4.position.set(0.18, 0.415, -0.1);
    bloomsGroup.add(pot4);
    addStemAndLeaves(bloomsGroup, 0.18, 0.47, -0.1, 0.2);
    var creamHead = new THREE.Group();
    creamHead.position.set(0.18, 0.68, -0.07);
    creamHead.rotation.x = 0.32;
    for (var cp = 0; cp < 6; cp++) {
      var ca = (cp / 6) * Math.PI * 2;
      var cpt = new THREE.Mesh(shared.widePetalGeo, shared.creamBloom);
      cpt.position.set(Math.cos(ca) * 0.072, Math.sin(ca) * 0.072, 0);
      cpt.rotation.z = ca;
      creamHead.add(cpt);
    }
    bloomsGroup.add(creamHead);

    return { group: g, bloomsGroup: bloomsGroup, sway: 0 };
  }

  /* ==========================================================================
   * 2. 竹林悠闲漫步、可优雅开屏的白孔雀（双层 17 羽暖金眼斑大尾屏，对标图 3）
   * ========================================================================== */
  function buildWhitePeacock(shared) {
    var root = new THREE.Group();

    // 饱满白玉身躯 + 左右贴身折翼
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), shared.peacockWhite);
    body.scale.set(0.85, 0.92, 1.38);
    body.position.set(0, 0.38, 0);
    body.castShadow = true;
    root.add(body);

    [-1, 1].forEach(function (side) {
      var wing = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), shared.peacockPearl);
      wing.scale.set(0.32, 0.72, 1.45);
      wing.position.set(side * 0.145, 0.4, -0.02);
      wing.rotation.z = side * 0.14;
      root.add(wing);
    });

    // 修长 S 形洁白脖颈与头冠枢轴（行走时自然点头）
    var neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.46, 0.16);
    root.add(neckPivot);

    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, 0.34, 8), shared.peacockWhite);
    neck.position.set(0, 0.16, 0.03);
    neck.rotation.x = 0.18;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), shared.peacockWhite);
    head.position.set(0, 0.34, 0.07);
    var beak = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.085, 6), shared.goldEye);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.33, 0.16);
    neckPivot.add(neck, head, beak);

    [-1, 1].forEach(function (s) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), shared.eyeBlack);
      eye.position.set(s * 0.056, 0.355, 0.115);
      neckPivot.add(eye);
    });

    // 头顶三支细羽冠（末端暖金小珠）
    [-0.25, 0, 0.25].forEach(function (cr) {
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 5), shared.peacockWhite);
      stem.position.set(cr * 0.06, 0.44, 0.05);
      stem.rotation.z = -cr * 0.6;
      var bead = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), shared.goldEye);
      bead.position.set(cr * 0.1, 0.5, 0.05);
      neckPivot.add(stem, bead);
    });

    // 双细足（行走交替迈步）
    var legL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.26, 6), shared.legGrey);
    legL.position.set(-0.065, 0.13, 0.02);
    var legR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.26, 6), shared.legGrey);
    legR.position.set(0.065, 0.13, 0.02);
    root.add(legL, legR);

    // 双层 17 根暖金眼斑大尾屏枢轴（精准复刻图 3！）
    var tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.42, -0.18);
    root.add(tailPivot);

    var feathers = [];
    // 外层 9 根长尾羽 + 内层 8 根中尾羽
    var layers = [
      { count: 9, len: 0.92, zOff: -0.02, span: 3.15 },
      { count: 8, len: 0.66, zOff: 0.03,  span: 2.75 }
    ];
    layers.forEach(function (ly) {
      for (var i = 0; i < ly.count; i++) {
        var frac = ly.count > 1 ? (i / (ly.count - 1) - 0.5) : 0;
        var fPivot = new THREE.Group();
        fPivot.position.z = ly.zOff;
        var blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, ly.len, 0.028), shared.peacockWhite);
        blade.position.y = ly.len * 0.5;
        blade.castShadow = true;
        // 尾羽顶端暖金眼斑（双环点睛，对标图 3）
        var eyeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 10), shared.goldEye);
        eyeRing.rotation.x = Math.PI / 2;
        eyeRing.position.set(0, ly.len - 0.09, 0.008);
        var eyeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.042, 8), shared.goldEyeDark);
        eyeCore.rotation.x = Math.PI / 2;
        eyeCore.position.set(0, ly.len - 0.09, 0.01);
        fPivot.add(blade, eyeRing, eyeCore);
        tailPivot.add(fPivot);

        feathers.push({
          pivot: fPivot,
          targetAngle: frac * ly.span
        });
      }
    });

    return {
      root: root,
      neckPivot: neckPivot,
      legL: legL,
      legR: legR,
      tailPivot: tailPivot,
      feathers: feathers,
      fanProgress: 0,
      displayUntil: 0
    };
  }

  function build(theaterRoot) {
    var root = new THREE.Group();
    theaterRoot.add(root);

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

    var shared = {
      stoneWhite: new THREE.MeshStandardMaterial({ color: "#E6E2D8", roughness: 0.82 }),
      stoneGrey: new THREE.MeshStandardMaterial({ color: "#8C8F94", roughness: 0.88 }),
      mossMat: new THREE.MeshStandardMaterial({ color: "#7B9856", roughness: 0.86, side: THREE.DoubleSide }),
      rackWood: new THREE.MeshStandardMaterial({ color: "#C6B79B", roughness: 0.72 }),
      rackDark: new THREE.MeshStandardMaterial({ color: "#8E7E64", roughness: 0.78 }),
      potWhite: new THREE.MeshStandardMaterial({ color: "#DCE4EC", roughness: 0.55 }),
      potGreen: new THREE.MeshStandardMaterial({ color: "#688276", roughness: 0.65 }),
      potClay: new THREE.MeshStandardMaterial({ color: "#B89B78", roughness: 0.74 }),
      stemMat: new THREE.MeshStandardMaterial({ color: "#6B8F50", roughness: 0.76 }),
      leafMat: new THREE.MeshStandardMaterial({ color: "#89A962", roughness: 0.76 }),
      sunCenter: new THREE.MeshStandardMaterial({ color: "#B48C56", roughness: 0.85 }),
      sunYellow: new THREE.MeshStandardMaterial({ color: "#F2DE94", roughness: 0.58 }),
      lilacMat: new THREE.MeshStandardMaterial({ color: "#CDB2DE", roughness: 0.56 }),
      pinkOrchid: new THREE.MeshStandardMaterial({ color: "#F4D4E4", roughness: 0.55 }),
      creamBloom: new THREE.MeshStandardMaterial({ color: "#F6EBC2", roughness: 0.58 }),
      petalGeo: new THREE.SphereGeometry(0.032, 6, 5),
      widePetalGeo: new THREE.SphereGeometry(0.044, 7, 5),
      leafGeo: new THREE.ConeGeometry(0.048, 0.14, 4),
      peacockWhite: new THREE.MeshStandardMaterial({ color: "#F6F5F0", roughness: 0.45, metalness: 0.05 }),
      peacockPearl: new THREE.MeshStandardMaterial({ color: "#E6E4DC", roughness: 0.5 }),
      goldEye: new THREE.MeshStandardMaterial({ color: "#D4B96E", roughness: 0.32, metalness: 0.55 }),
      goldEyeDark: new THREE.MeshStandardMaterial({ color: "#8B7948", roughness: 0.42, metalness: 0.4 }),
      legGrey: new THREE.MeshStandardMaterial({ color: "#9C9A96", roughness: 0.72 }),
      eyeBlack: new THREE.MeshBasicMaterial({ color: "#222024" })
    };
    shared.petalGeo.scale(1.2, 0.5, 0.5);
    shared.widePetalGeo.scale(1.05, 0.85, 0.38);

    /* ========================================================================
     * 1. 苔草汉白玉五阶石梯 + 观花高台（精准落于水井后方、戏台右侧 local 3.9, 0, -0.35）
     * ======================================================================== */
    var terraceGroup = new THREE.Group();
    terraceGroup.position.set(3.9, 0, -0.35);
    root.add(terraceGroup);

    // 五级青灰石踏步（由南 z=+1.25 拾级向北 z=-0.05 升至 y=0.78）
    for (var st = 0; st < 5; st++) {
      var stepH = (st + 1) * 0.156;
      var stepZ = 1.15 - st * 0.28;
      addBox(terraceGroup, 1.56, stepH, 0.30, 0, stepH * 0.5, stepZ, st % 2 === 0 ? shared.stoneGrey : shared.stoneWhite);
      // 左右逐级抬升的汉白玉厚护墙（一比一复刻图 1）
      [-0.92, 0.92].forEach(function (wx) {
        addBox(terraceGroup, 0.28, stepH + 0.16, 0.34, wx, (stepH + 0.16) * 0.5, stepZ, shared.stoneWhite);
      });
    }

    // 石缝与护墙边的 6 丛青翠苔草（复刻图 1 野趣）
    [
      [-0.78, 0.38, 0.95], [0.78, 0.22, 1.18], [-0.76, 0.72, 0.36],
      [0.76, 0.62, 0.48],  [-0.78, 0.92, -0.02], [0.78, 0.86, 0.08]
    ].forEach(function (ms) {
      for (var b = 0; b < 4; b++) {
        var blade = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.18, 4), shared.mossMat);
        blade.position.set(ms[0] + (b - 1.5) * 0.04, ms[1] + 0.07, ms[2]);
        blade.rotation.z = (b - 1.5) * 0.28;
        terraceGroup.add(blade);
      }
    });

    // 高台观花坪（宽 2.55 × 深 1.35 × 高 0.78，稳托三座花架）
    addBox(terraceGroup, 2.55, 0.78, 1.35, 0, 0.39, -0.78, shared.stoneGrey);
    addBox(terraceGroup, 2.62, 0.08, 1.42, 0, 0.76, -0.78, shared.stoneWhite);

    /* ========================================================================
     * 2. 高台上三座双层原木繁花架（对标图 2）
     * ======================================================================== */
    var flowerRacks = [];
    [-0.84, 0.0, 0.84].forEach(function (rx, idx) {
      var rk = buildFlowerRack(shared);
      rk.group.position.set(rx, 0.80, -0.82);
      terraceGroup.add(rk.group);
      tag(rk.group, "north_flower_rack", { rackIndex: idx });
      flowerRacks.push(rk);
    });

    /* ========================================================================
     * 3. 灵禽已升级交由全府漫游引擎 CottageWorld.BirdsEngine 统一调度（3白孔雀+1蓝绿孔雀+6麻雀）
     * ======================================================================== */
    var peacocks = [];

    /* ========================================================================
     * 4. 交互与动画帧更新
     * ======================================================================== */
    var simTime = 0;

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.theaterAction) return null;
      var act = hit.object.userData.theaterAction;
      if (act === "north_flower_rack") {
        var rIdx = hit.object.userData.rackIndex || 0;
        if (flowerRacks[rIdx]) flowerRacks[rIdx].sway = 1.0;
        triggerHaptic(10);
        return { action: act, message: "轻拂高台繁花架，兰菊与向日葵随风轻颤，暗香浮动" };
      }
      if (act === "north_peacock") {
        var pIdx = hit.object.userData.peacockIndex || 0;
        var pk = peacocks[pIdx];
        if (pk) {
          pk.displayUntil = simTime + 6.5;
          playPeacockChime();
          triggerHaptic(14);
        }
        return { action: act, message: "竹林雪白孔雀停步昂首，缓缓展开十七羽金斑玉屏" };
      }
      return null;
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);

      // A. 三座繁花架轻柔微风与点击摇曳
      for (var ri = 0; ri < flowerRacks.length; ri++) {
        var rk = flowerRacks[ri];
        rk.sway = Math.max(0, rk.sway - step * 1.1);
        rk.bloomsGroup.rotation.z = Math.sin(simTime * (rk.sway > 0.05 ? 14 : 2.2) + ri) * (0.018 + rk.sway * 0.09);
      }

      // B. 两只白孔雀漫步与开屏状态机
      for (var pi = 0; pi < peacocks.length; pi++) {
        var pk = peacocks[pi];
        var isDisplaying = simTime < pk.displayUntil;
        var targetFan = isDisplaying ? 1.0 : 0.0;
        pk.fanProgress += (targetFan - pk.fanProgress) * Math.min(1, step * 3.8);

        if (!isDisplaying) {
          // 悠闲散步沿安全椭圆路径缓行
          var prevX = pk.root.position.x;
          var prevZ = pk.root.position.z;
          pk.angle += step * pk.cfg.speed;
          var nx = pk.cfg.cx + Math.cos(pk.angle) * pk.cfg.rx;
          var nz = pk.cfg.cz + Math.sin(pk.angle) * pk.cfg.rz;
          pk.root.position.x = nx;
          pk.root.position.z = nz;
          var vx = nx - prevX, vz = nz - prevZ;
          if (Math.hypot(vx, vz) > 0.0002) {
            pk.root.rotation.y = Math.atan2(vx, vz);
          }
          // 交替迈步与颈部轻点
          var stride = Math.sin(simTime * 5.2 + pi * 2);
          pk.legL.rotation.x = stride * 0.32;
          pk.legR.rotation.x = -stride * 0.32;
          pk.neckPivot.rotation.x = Math.sin(simTime * 5.2 + pi * 2) * 0.12;
        } else {
          // 开屏停步昂首抖羽
          pk.legL.rotation.x = 0;
          pk.legR.rotation.x = 0;
          pk.neckPivot.rotation.x = -0.08 + Math.sin(simTime * 3.5) * 0.05;
        }

        // 尾屏展开插值（收尾平拖 -> 竖直 190° 扇形大尾屏）
        var fp = pk.fanProgress;
        pk.tailPivot.rotation.x = -1.28 * (1 - fp) + Math.sin(simTime * 16) * 0.028 * fp;
        for (var fi = 0; fi < pk.feathers.length; fi++) {
          pk.feathers[fi].pivot.rotation.z = pk.feathers[fi].targetAngle * fp;
        }
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      handleInteract: handleInteract,
      update: update,
      getStats: function () {
        return {
          flowerRackCount: flowerRacks.length,
          peacockCount: peacocks.length,
          peacock0Feathers: peacocks[0].feathers.length,
          peacock0X: peacocks[0].root.position.x,
          peacock0Fan: peacocks[0].fanProgress,
          rack0Sway: flowerRacks[0].sway
        };
      }
    };
  }

  CW.NorthFlora = {
    build: build
  };
})(typeof window !== "undefined" ? window : globalThis);

