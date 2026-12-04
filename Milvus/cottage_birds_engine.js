/**
 * Milvus/cottage_birds_engine.js (v1.0)
 * 「广陵王府 · 全府漫游灵禽与撒粮喂食引擎」
 * 包含：
 *   1. 3 只雪白玉孔雀 + 1 只蓝绿彩羽孔雀（全府地基自由漫步，自动避障建筑与深水池，点击华美 190° 开屏）
 *   2. 6 只栗棕小麻雀（全府一蹦一跳觅食，闻粮扑翅聚拢）
 *   3. 地面撒粮喂食系统：点击地面洒下金黄谷粒堆，周围孔雀与麻雀闻香小跑/蹦跳聚拢低头啄食，吃饱后孔雀开心开屏致谢！
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.BirdsEngine
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 9527) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 10);
      }
    } catch (e) {}
  }

  function playBirdChirp(isPeacock) {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!CW._birdsAudioCtx) CW._birdsAudioCtx = new AC();
      var ctx = CW._birdsAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      var notes = isPeacock ? [880, 1174.66, 1318.5] : [1860, 2240, 1980];
      notes.forEach(function (f, i) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = "sine";
        var t0 = now + i * (isPeacock ? 0.09 : 0.06);
        osc.frequency.setValueAtTime(f, t0);
        if (!isPeacock) osc.frequency.exponentialRampToValueAtTime(f * 1.18, t0 + 0.045);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.055, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + (isPeacock ? 0.45 : 0.085));
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + (isPeacock ? 0.48 : 0.095));
      });
    } catch (e) {}
  }

  // 判断全王府地面坐标 (x, z) 是否为鸟类可自由漫步的开阔区（覆盖整个地基，避开建筑实体与深水荷塘）
  function isBirdWalkable(x, z) {
    if (x < -9.6 || x > 9.6 || z < -16.8 || z > 9.1) return false;
    // 避开栖霞高楼主体底座
    if (x >= -4.2 && x <= 4.2 && z >= -6.6 && z <= -0.3) return false;
    // 避开西厢寝殿主体底座
    if (x >= -9.8 && x <= -4.6 && z >= -8.6 && z <= -3.7) return false;
    // 避开曲水锦园深水荷塘
    if (x >= 4.4 && x <= 9.2 && z >= -1.8 && z <= 5.3) return false;
    // 避开北后庭戏台高台与假山方池
    if (x >= -2.5 && x <= 2.5 && z >= -15.3 && z <= -11.9) return false;
    if (x >= 5.1 && x <= 7.9 && z >= -15.6 && z <= -11.9) return false;
    return true;
  }

  function pickRoamWaypoint(rand) {
    for (var attempt = 0; attempt < 30; attempt++) {
      var x = (rand() * 2 - 1) * 9.2;
      var z = -16.4 + rand() * 25.0;
      if (isBirdWalkable(x, z)) return { x: x, z: z };
    }
    return { x: 0, z: 4.5 };
  }

  /* ==========================================================================
   * 1. 构建 3D 孔雀（variant: "white" 雪白玉孔雀 | "blue" 蓝绿彩羽普通孔雀）
   * ========================================================================== */
  function buildPeacock(variant) {
    var isBlue = variant === "blue";
    var root = new THREE.Group();

    var bodyMat = new THREE.MeshStandardMaterial({
      color: isBlue ? "#1D528C" : "#F6F5F0",
      roughness: isBlue ? 0.36 : 0.45,
      metalness: isBlue ? 0.24 : 0.05
    });
    var wingMat = new THREE.MeshStandardMaterial({
      color: isBlue ? "#2A7A68" : "#E6E4DC",
      roughness: 0.48,
      metalness: isBlue ? 0.18 : 0.05
    });
    var featherMat = new THREE.MeshStandardMaterial({
      color: isBlue ? "#288464" : "#F7F6F1",
      roughness: 0.42,
      metalness: isBlue ? 0.22 : 0.05
    });
    var eyeOuterMat = new THREE.MeshStandardMaterial({
      color: isBlue ? "#E6B84C" : "#D4B96E",
      roughness: 0.28,
      metalness: 0.58
    });
    var eyeInnerMat = new THREE.MeshStandardMaterial({
      color: isBlue ? "#1C4E9E" : "#8B7948",
      roughness: 0.28,
      metalness: 0.45
    });
    var legMat = new THREE.MeshStandardMaterial({ color: "#9C9488", roughness: 0.72 });
    var eyeBlack = new THREE.MeshBasicMaterial({ color: "#1E1D20" });

    var body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), bodyMat);
    body.scale.set(0.85, 0.92, 1.38);
    body.position.set(0, 0.38, 0);
    body.castShadow = true;
    root.add(body);

    [-1, 1].forEach(function (side) {
      var wing = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), wingMat);
      wing.scale.set(0.32, 0.72, 1.45);
      wing.position.set(side * 0.145, 0.4, -0.02);
      wing.rotation.z = side * 0.14;
      root.add(wing);
    });

    var neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.46, 0.16);
    root.add(neckPivot);

    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, 0.34, 8), bodyMat);
    neck.position.set(0, 0.16, 0.03);
    neck.rotation.x = 0.18;
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bodyMat);
    head.position.set(0, 0.34, 0.07);
    var beak = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.085, 6), eyeOuterMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.33, 0.16);
    neckPivot.add(neck, head, beak);

    [-1, 1].forEach(function (s) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), eyeBlack);
      eye.position.set(s * 0.056, 0.355, 0.115);
      neckPivot.add(eye);
    });

    // 三支金珠羽冠
    [-0.25, 0, 0.25].forEach(function (cr) {
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 5), bodyMat);
      stem.position.set(cr * 0.06, 0.44, 0.05);
      stem.rotation.z = -cr * 0.6;
      var bead = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), eyeOuterMat);
      bead.position.set(cr * 0.1, 0.5, 0.05);
      neckPivot.add(stem, bead);
    });

    var legL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.26, 6), legMat);
    legL.position.set(-0.065, 0.13, 0.02);
    var legR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.26, 6), legMat);
    legR.position.set(0.065, 0.13, 0.02);
    root.add(legL, legR);

    // 双层 17 羽尾屏
    var tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.42, -0.18);
    root.add(tailPivot);

    var feathers = [];
    [
      { count: 9, len: 0.92, zOff: -0.02, span: 3.15 },
      { count: 8, len: 0.66, zOff: 0.03,  span: 2.75 }
    ].forEach(function (ly) {
      for (var i = 0; i < ly.count; i++) {
        var frac = ly.count > 1 ? (i / (ly.count - 1) - 0.5) : 0;
        var fPivot = new THREE.Group();
        fPivot.position.z = ly.zOff;
        var blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, ly.len, 0.028), featherMat);
        blade.position.y = ly.len * 0.5;
        blade.castShadow = true;
        var eyeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 10), eyeOuterMat);
        eyeRing.rotation.x = Math.PI / 2;
        eyeRing.position.set(0, ly.len - 0.09, 0.008);
        var eyeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.042, 8), eyeInnerMat);
        eyeCore.rotation.x = Math.PI / 2;
        eyeCore.position.set(0, ly.len - 0.09, 0.01);
        fPivot.add(blade, eyeRing, eyeCore);
        tailPivot.add(fPivot);
        feathers.push({ pivot: fPivot, targetAngle: frac * ly.span });
      }
    });

    return {
      kind: "peacock",
      variant: variant,
      name: isBlue ? "蓝绿彩羽孔雀" : "雪白玉孔雀",
      root: root,
      neckPivot: neckPivot,
      legL: legL,
      legR: legR,
      tailPivot: tailPivot,
      feathers: feathers,
      fanProgress: 0,
      displayUntil: 0,
      peckingUntil: 0,
      speed: 1.05,
      target: null,
      waitTimer: 0
    };
  }

  /* ==========================================================================
   * 2. 构建圆滚滚小麻雀（一蹦一跳觅食 + 扑翅小飞）
   * ========================================================================== */
  function buildSparrow() {
    var root = new THREE.Group();
    var backMat = new THREE.MeshStandardMaterial({ color: "#8E6345", roughness: 0.82 });
    var bellyMat = new THREE.MeshStandardMaterial({ color: "#EAE0CC", roughness: 0.86 });
    var wingMat = new THREE.MeshStandardMaterial({ color: "#6E4A32", roughness: 0.8 });
    var beakMat = new THREE.MeshStandardMaterial({ color: "#C89846", roughness: 0.5 });
    var eyeBlack = new THREE.MeshBasicMaterial({ color: "#1C1A18" });

    var body = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), bellyMat);
    body.scale.set(0.95, 0.88, 1.25);
    body.position.set(0, 0.11, 0);
    body.castShadow = true;
    var backCap = new THREE.Mesh(new THREE.SphereGeometry(0.084, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), backMat);
    backCap.scale.set(0.96, 0.9, 1.22);
    backCap.position.set(0, 0.116, -0.005);

    var head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), backMat);
    head.position.set(0, 0.175, 0.08);
    var beak = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.048, 5), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.17, 0.155);

    [-1, 1].forEach(function (s) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), eyeBlack);
      eye.position.set(s * 0.044, 0.185, 0.115);
      root.add(eye);
    });

    var wingL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.06, 0.11), wingMat);
    wingL.position.set(-0.082, 0.12, -0.01);
    var wingR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.06, 0.11), wingMat);
    wingR.position.set(0.082, 0.12, -0.01);

    var tail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 0.11), wingMat);
    tail.position.set(0, 0.125, -0.13);
    tail.rotation.x = 0.32;

    root.add(body, backCap, head, beak, wingL, wingR, tail);

    return {
      kind: "sparrow",
      name: "庭院小麻雀",
      root: root,
      wingL: wingL,
      wingR: wingR,
      speed: 1.85,
      target: null,
      peckingUntil: 0,
      hopPhase: Math.random() * Math.PI * 2,
      waitTimer: 0
    };
  }

  function create(worldRoot) {
    var rand = createRng(9533);
    var root = new THREE.Group();
    worldRoot.add(root);

    var interactiveMeshes = [];
    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.birdAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) ch.userData[k] = extra[k];
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    // 1. 生成 3 只白孔雀 + 1 只蓝绿普通孔雀，分布于全王府庭院自由漫步
    var peacockSpawns = [
      { variant: "white", x: -4.2, z: -12.8 },
      { variant: "white", x: 1.8,  z: -10.8 },
      { variant: "white", x: -2.4, z: 3.2 },
      { variant: "blue",  x: 2.8,  z: 4.4 }
    ];
    var peacocks = [];
    peacockSpawns.forEach(function (sp, idx) {
      var pk = buildPeacock(sp.variant);
      pk.root.position.set(sp.x, 0.14, sp.z);
      pk.target = pickRoamWaypoint(rand);
      root.add(pk.root);
      tag(pk.root, "tap_peacock", { birdIndex: idx });
      peacocks.push(pk);
    });

    // 2. 生成 6 只活泼小麻雀分布于全王府庭院
    var sparrowSpawns = [
      [-1.8, 5.2], [2.4, 2.5], [-5.2, -2.5],
      [3.6, -9.8], [-3.2, -11.2], [0.8, 6.8]
    ];
    var sparrows = [];
    sparrowSpawns.forEach(function (sp, idx) {
      var spw = buildSparrow();
      spw.root.position.set(sp[0], 0.14, sp[1]);
      spw.target = pickRoamWaypoint(rand);
      root.add(spw.root);
      tag(spw.root, "tap_sparrow", { birdIndex: idx });
      sparrows.push(spw);
    });

    // 3. 撒粮喂食谷粒堆池（最多同时存在 6 堆金黄谷粒，被啄完后自动消失）
    var grainGeo = new THREE.SphereGeometry(0.024, 5, 4);
    grainGeo.scale(1.4, 0.6, 0.8);
    var grainMat = new THREE.MeshStandardMaterial({ color: "#F2CA52", roughness: 0.55 });
    var foodPiles = [];

    function scatterFood(x, y, z) {
      var fx = Math.max(-9.4, Math.min(9.4, x));
      var fz = Math.max(-16.6, Math.min(8.9, z));
      if (foodPiles.length >= 6) {
        var old = foodPiles.shift();
        root.remove(old.group);
      }
      var pileGrp = new THREE.Group();
      pileGrp.position.set(fx, (typeof y === "number" ? y : 0.14) + 0.012, fz);
      var grains = [];
      for (var i = 0; i < 12; i++) {
        var gm = new THREE.Mesh(grainGeo, grainMat);
        var ang = rand() * Math.PI * 2;
        var rad = rand() * 0.28;
        gm.position.set(Math.cos(ang) * rad, 0.008, Math.sin(ang) * rad);
        gm.rotation.y = rand() * Math.PI;
        pileGrp.add(gm);
        grains.push(gm);
      }
      root.add(pileGrp);
      var pile = { group: pileGrp, x: fx, z: fz, grains: grains, remain: 12, createdAt: simTime };
      foodPiles.push(pile);

      // 吸引全府孔雀与麻雀前来啄食！
      var calledCount = 0;
      peacocks.forEach(function (pk) {
        if (Math.hypot(pk.root.position.x - fx, pk.root.position.z - fz) < 16) {
          pk.target = { x: fx + (rand() - 0.5) * 0.85, z: fz + (rand() - 0.5) * 0.85, isFood: true, pile: pile };
          pk.waitTimer = 0;
          calledCount++;
        }
      });
      sparrows.forEach(function (sp) {
        sp.target = { x: fx + (rand() - 0.5) * 0.65, z: fz + (rand() - 0.5) * 0.65, isFood: true, pile: pile };
        sp.waitTimer = 0;
        calledCount++;
      });

      playBirdChirp(false);
      triggerHaptic(12);
      return {
        pileCount: foodPiles.length,
        calledCount: calledCount,
        message: "往地上撒下一把金黄谷粒，庭院孔雀与小麻雀闻香纷纷聚来啄食"
      };
    }

    var simTime = 0;

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.birdAction) return null;
      var act = hit.object.userData.birdAction;
      var idx = hit.object.userData.birdIndex || 0;
      if (act === "tap_peacock") {
        var pk = peacocks[idx];
        if (pk) {
          pk.displayUntil = simTime + 6.5;
          playBirdChirp(true);
          triggerHaptic(14);
          return { action: act, message: pk.name + "停步昂首，缓缓展开十七羽华美大尾屏" };
        }
      }
      if (act === "tap_sparrow") {
        var sp = sparrows[idx];
        if (sp) {
          return scatterFood(sp.root.position.x, 0.14, sp.root.position.z);
        }
      }
      return null;
    }

    function eatFromPile(pile) {
      if (!pile || pile.remain <= 0) return;
      pile.remain--;
      if (pile.grains[pile.remain]) pile.grains[pile.remain].visible = false;
      if (pile.remain <= 0) {
        var idx = foodPiles.indexOf(pile);
        if (idx >= 0) {
          root.remove(pile.group);
          foodPiles.splice(idx, 1);
        }
      }
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);

      // A. 更新 4 只孔雀（3 白 + 1 蓝绿）全府漫游 + 啄食 + 开屏
      for (var i = 0; i < peacocks.length; i++) {
        var pk = peacocks[i];
        var isDisplaying = simTime < pk.displayUntil;
        var targetFan = isDisplaying ? 1.0 : 0.0;
        pk.fanProgress += (targetFan - pk.fanProgress) * Math.min(1, step * 3.8);

        if (isDisplaying) {
          pk.legL.rotation.x = 0;
          pk.legR.rotation.x = 0;
          pk.neckPivot.rotation.x = -0.08 + Math.sin(simTime * 3.5) * 0.05;
        } else if (simTime < pk.peckingUntil) {
          // 低头啄食动画
          pk.legL.rotation.x = 0;
          pk.legR.rotation.x = 0;
          pk.neckPivot.rotation.x = 0.72 + Math.sin(simTime * 16) * 0.24;
        } else {
          if (pk.waitTimer > 0) {
            pk.waitTimer -= step;
            pk.legL.rotation.x = 0;
            pk.legR.rotation.x = 0;
            pk.neckPivot.rotation.x = Math.sin(simTime * 2.0 + i) * 0.06;
          } else {
            if (!pk.target) pk.target = pickRoamWaypoint(rand);
            var dx = pk.target.x - pk.root.position.x;
            var dz = pk.target.z - pk.root.position.z;
            var dist = Math.hypot(dx, dz);
            if (dist < 0.28) {
              if (pk.target.isFood && pk.target.pile && pk.target.pile.remain > 0) {
                pk.peckingUntil = simTime + 1.8;
                eatFromPile(pk.target.pile);
                // 吃饱后偶尔开心开屏致谢！
                if (pk.target.pile.remain <= 2) pk.displayUntil = simTime + 5.0;
                pk.target = null;
              } else {
                pk.waitTimer = 1.2 + rand() * 2.2;
                pk.target = pickRoamWaypoint(rand);
              }
            } else {
              var moveSpd = pk.target.isFood ? pk.speed * 1.45 : pk.speed;
              var nx = pk.root.position.x + (dx / dist) * moveSpd * step;
              var nz = pk.root.position.z + (dz / dist) * moveSpd * step;
              if (isBirdWalkable(nx, nz) || pk.target.isFood) {
                pk.root.position.x = nx;
                pk.root.position.z = nz;
              } else {
                pk.target = pickRoamWaypoint(rand);
              }
              pk.root.rotation.y = Math.atan2(dx, dz);
              var stride = Math.sin(simTime * 6.2 + i * 1.7);
              pk.legL.rotation.x = stride * 0.34;
              pk.legR.rotation.x = -stride * 0.34;
              pk.neckPivot.rotation.x = Math.sin(simTime * 6.2 + i * 1.7) * 0.12;
            }
          }
        }

        // 尾屏开合插值
        var fp = pk.fanProgress;
        pk.tailPivot.rotation.x = -1.28 * (1 - fp) + Math.sin(simTime * 16) * 0.028 * fp;
        for (var fi = 0; fi < pk.feathers.length; fi++) {
          pk.feathers[fi].pivot.rotation.z = pk.feathers[fi].targetAngle * fp;
        }
      }

      // B. 更新 6 只小麻雀蹦跳漫游与啄食
      for (var j = 0; j < sparrows.length; j++) {
        var sp = sparrows[j];
        if (simTime < sp.peckingUntil) {
          sp.root.position.y = 0.14;
          sp.root.rotation.x = 0.48 + Math.sin(simTime * 22 + j) * 0.22;
          sp.wingL.rotation.z = 0; sp.wingR.rotation.z = 0;
        } else {
          sp.root.rotation.x = 0;
          if (!sp.target) sp.target = pickRoamWaypoint(rand);
          var sdx = sp.target.x - sp.root.position.x;
          var sdz = sp.target.z - sp.root.position.z;
          var sDist = Math.hypot(sdx, sdz);
          if (sDist < 0.22) {
            if (sp.target.isFood && sp.target.pile && sp.target.pile.remain > 0) {
              sp.peckingUntil = simTime + 1.4;
              eatFromPile(sp.target.pile);
              sp.target = null;
            } else {
              sp.target = pickRoamWaypoint(rand);
            }
          } else {
            var spSpd = sp.target.isFood ? sp.speed * 1.55 : sp.speed;
            sp.root.position.x += (sdx / sDist) * spSpd * step;
            sp.root.position.z += (sdz / sDist) * spSpd * step;
            sp.root.rotation.y = Math.atan2(sdx, sdz);
            // 一蹦一跳 + 闻粮扑翅
            sp.hopPhase += step * (sp.target.isFood ? 14 : 9.5);
            var hop = Math.abs(Math.sin(sp.hopPhase));
            sp.root.position.y = 0.14 + hop * (sp.target.isFood ? 0.24 : 0.11);
            var flap = sp.target.isFood ? Math.sin(simTime * 32 + j) * 0.75 : hop * 0.25;
            sp.wingL.rotation.z = flap;
            sp.wingR.rotation.z = -flap;
          }
        }
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      scatterFood: scatterFood,
      handleInteract: handleInteract,
      update: update,
      getStats: function () {
        return {
          whitePeacockCount: peacocks.filter(function (p) { return p.variant === "white"; }).length,
          bluePeacockCount: peacocks.filter(function (p) { return p.variant === "blue"; }).length,
          sparrowCount: sparrows.length,
          foodPileCount: foodPiles.length,
          peacock0Pos: { x: peacocks[0].root.position.x, z: peacocks[0].root.position.z },
          peacock3Fan: peacocks[3].fanProgress
        };
      }
    };
  }

  CW.BirdsEngine = {
    create: create,
    isBirdWalkable: isBirdWalkable
  };
})(typeof window !== "undefined" ? window : globalThis);

