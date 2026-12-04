/**
 * Milvus/cottage_crop_models.js (v1.0)
 * 「广陵王府 · 青畦良田」精细多部件 3D 东汉植物模型库（零 Emoji）
 * 支持 4 种特色作物 × 3 个生长阶段（0幼苗 / 1抽枝 / 2成熟盛放），共享几何体与材质池保证 60fps。
 * 导出：window.CottageWorld.CropModels
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  var _cache = null;
  function getShared() {
    if (_cache) return _cache;
    var mats = {
      sprout: new THREE.MeshStandardMaterial({ color: "#76A853", roughness: 0.72 }),
      leafDark: new THREE.MeshStandardMaterial({ color: "#3F6D45", roughness: 0.72, side: THREE.DoubleSide }),
      leafMid: new THREE.MeshStandardMaterial({ color: "#588C4F", roughness: 0.7, side: THREE.DoubleSide }),
      riceStalk: new THREE.MeshStandardMaterial({ color: "#B8A64B", roughness: 0.78 }),
      riceGrain: new THREE.MeshStandardMaterial({ color: "#E6C14F", roughness: 0.62 }),
      herbStem: new THREE.MeshStandardMaterial({ color: "#6E404C", roughness: 0.76 }),
      herbFlower: new THREE.MeshStandardMaterial({ color: "#8864B8", roughness: 0.58 }),
      peonyOuter: new THREE.MeshStandardMaterial({ color: "#CC445F", roughness: 0.54, side: THREE.DoubleSide }),
      peonyInner: new THREE.MeshStandardMaterial({ color: "#E67288", roughness: 0.5, side: THREE.DoubleSide }),
      peonyCore: new THREE.MeshStandardMaterial({ color: "#F2C85B", roughness: 0.48 }),
      woodStem: new THREE.MeshStandardMaterial({ color: "#5A3D2B", roughness: 0.88 }),
      plumGreen: new THREE.MeshStandardMaterial({ color: "#7DBB5B", roughness: 0.42 }),
      plumBlush: new THREE.MeshStandardMaterial({ color: "#B2C863", roughness: 0.45 })
    };
    var geos = {
      blade: new THREE.ConeGeometry(0.032, 0.34, 4),
      thinStalk: new THREE.CylinderGeometry(0.014, 0.022, 0.38, 5),
      grain: new THREE.SphereGeometry(0.028, 5, 4),
      petal: new THREE.SphereGeometry(0.068, 6, 5),
      smallFlower: new THREE.ConeGeometry(0.036, 0.085, 5),
      leafOval: new THREE.SphereGeometry(0.065, 6, 4),
      plumFruit: new THREE.SphereGeometry(0.048, 7, 6)
    };
    _cache = { mats: mats, geos: geos };
    return _cache;
  }

  // 1. 香稻：弯曲稻秆 + 展开披针叶 + 低垂饱满金黄稻穗串
  function buildRicePlant(stage, rand) {
    var S = getShared();
    var g = new THREE.Group();
    if (stage === 0) {
      for (var i = 0; i < 3; i++) {
        var sp = new THREE.Mesh(S.geos.blade, S.mats.sprout);
        sp.scale.set(0.65, 0.55, 0.65);
        sp.position.set((i - 1) * 0.04, 0.09, (rand() - 0.5) * 0.04);
        sp.rotation.z = (i - 1) * 0.25;
        g.add(sp);
      }
      return g;
    }
    var stalkCount = stage === 2 ? 4 : 3;
    for (var s = 0; s < stalkCount; s++) {
      var ang = (s / stalkCount) * Math.PI * 2 + rand() * 0.4;
      var tilt = stage === 2 ? 0.28 : 0.16;
      var stemPivot = new THREE.Group();
      stemPivot.rotation.y = ang;
      var stalk = new THREE.Mesh(S.geos.thinStalk, stage === 2 ? S.mats.riceStalk : S.mats.leafMid);
      stalk.scale.set(0.85, stage === 2 ? 1.25 : 0.95, 0.85);
      stalk.position.set(0.03, 0.22, 0);
      stalk.rotation.z = -tilt;
      stemPivot.add(stalk);

      // 细长展开稻叶
      var lf = new THREE.Mesh(S.geos.blade, S.mats.leafMid);
      lf.scale.set(0.75, 0.9, 0.28);
      lf.position.set(0.11, 0.19, 0);
      lf.rotation.z = -0.78;
      stemPivot.add(lf);

      // 成熟期：低垂弯曲的 5 粒金黄稻穗
      if (stage === 2) {
        for (var k = 0; k < 5; k++) {
          var gr = new THREE.Mesh(S.geos.grain, S.mats.riceGrain);
          gr.scale.set(0.8, 1.45, 0.8);
          gr.position.set(0.11 + k * 0.038, 0.44 - k * 0.028 - k * k * 0.005, (k % 2 === 0 ? 0.015 : -0.015));
          gr.rotation.z = -0.6 - k * 0.18;
          stemPivot.add(gr);
        }
      }
      g.add(stemPivot);
    }
    return g;
  }

  // 2. 丹参药草：对生翠绿基叶 + 紫红方茎 + 3 层轮生紫蓝唇形花序
  function buildHerbPlant(stage, rand) {
    var S = getShared();
    var g = new THREE.Group();
    // 莲座状基叶（3~5片展开）
    var leafCount = stage === 0 ? 4 : 6;
    for (var i = 0; i < leafCount; i++) {
      var la = (i / leafCount) * Math.PI * 2 + rand() * 0.2;
      var leaf = new THREE.Mesh(S.geos.leafOval, S.mats.leafDark);
      leaf.scale.set(1.45, 0.22, 0.72);
      leaf.position.set(Math.cos(la) * 0.1, 0.045, Math.sin(la) * 0.1);
      leaf.rotation.y = -la;
      leaf.rotation.z = 0.22;
      g.add(leaf);
    }
    if (stage === 0) return g;

    // 挺拔紫红药茎
    var hScale = stage === 2 ? 1.3 : 0.85;
    var stem = new THREE.Mesh(S.geos.thinStalk, S.mats.herbStem);
    stem.scale.set(1.0, hScale, 1.0);
    stem.position.y = 0.22 * hScale;
    g.add(stem);

    // 中部对生叶片
    for (var m = 0; m < 2; m++) {
      var ml = new THREE.Mesh(S.geos.leafOval, S.mats.leafMid);
      ml.scale.set(1.15, 0.2, 0.62);
      ml.position.set(m === 0 ? 0.08 : -0.08, 0.18, 0);
      ml.rotation.z = m === 0 ? -0.3 : 0.3;
      g.add(ml);
    }

    // 成熟期：3 层轮生紫蓝花序
    if (stage === 2) {
      [0.34, 0.44, 0.53].forEach(function (fy, tier) {
        var petals = 5 - tier;
        for (var p = 0; p < petals; p++) {
          var pa = (p / petals) * Math.PI * 2 + tier * 0.5;
          var fl = new THREE.Mesh(S.geos.smallFlower, S.mats.herbFlower);
          fl.position.set(Math.cos(pa) * 0.048, fy, Math.sin(pa) * 0.048);
          fl.rotation.z = -Math.cos(pa) * 0.9;
          fl.rotation.x = Math.sin(pa) * 0.9;
          g.add(fl);
        }
      });
    }
    return g;
  }

  // 3. 洛阳牡丹：深绿三出羽状叶 + 3 层 18 片渐变胭脂花瓣 + 鎏金花蕊
  function buildPeonyPlant(stage, rand) {
    var S = getShared();
    var g = new THREE.Group();
    var stem = new THREE.Mesh(S.geos.thinStalk, S.mats.woodStem);
    stem.scale.set(1.1, stage === 0 ? 0.45 : (stage === 1 ? 0.8 : 1.05), 1.1);
    stem.position.y = stage === 0 ? 0.09 : (stage === 1 ? 0.16 : 0.22);
    g.add(stem);

    // 环绕深绿宽大牡丹叶
    var lc = stage === 0 ? 3 : 6;
    for (var i = 0; i < lc; i++) {
      var la = (i / lc) * Math.PI * 2 + rand() * 0.25;
      var lf = new THREE.Mesh(S.geos.leafOval, S.mats.leafDark);
      lf.scale.set(1.5, 0.22, 1.05);
      lf.position.set(Math.cos(la) * 0.13, stage === 0 ? 0.11 : 0.18 + (i % 2) * 0.06, Math.sin(la) * 0.13);
      lf.rotation.y = -la;
      lf.rotation.z = 0.25;
      g.add(lf);
    }

    if (stage === 1) {
      // 饱胀含苞花蕾
      var bud = new THREE.Mesh(S.geos.petal, S.mats.peonyOuter);
      bud.scale.set(1.0, 1.2, 1.0);
      bud.position.y = 0.34;
      g.add(bud);
      return g;
    }

    if (stage === 2) {
      var bloom = new THREE.Group();
      bloom.position.y = 0.41;
      // 外层 8 片大胭脂瓣
      for (var o = 0; o < 8; o++) {
        var oa = (o / 8) * Math.PI * 2;
        var op = new THREE.Mesh(S.geos.petal, S.mats.peonyOuter);
        op.scale.set(1.2, 0.35, 0.92);
        op.position.set(Math.cos(oa) * 0.1, 0, Math.sin(oa) * 0.1);
        op.rotation.y = -oa;
        op.rotation.z = 0.45;
        bloom.add(op);
      }
      // 中层 6 片浅粉胭脂瓣
      for (var m = 0; m < 6; m++) {
        var ma = (m / 6) * Math.PI * 2 + 0.35;
        var mp = new THREE.Mesh(S.geos.petal, S.mats.peonyInner);
        mp.scale.set(0.95, 0.38, 0.78);
        mp.position.set(Math.cos(ma) * 0.068, 0.045, Math.sin(ma) * 0.068);
        mp.rotation.y = -ma;
        mp.rotation.z = 0.78;
        bloom.add(mp);
      }
      // 中心 4 片立瓣 + 鎏金花蕊
      for (var c = 0; c < 4; c++) {
        var ca = (c / 4) * Math.PI * 2;
        var cp = new THREE.Mesh(S.geos.petal, S.mats.peonyInner);
        cp.scale.set(0.65, 0.42, 0.55);
        cp.position.set(Math.cos(ca) * 0.032, 0.075, Math.sin(ca) * 0.032);
        cp.rotation.y = -ca;
        cp.rotation.z = 1.1;
        bloom.add(cp);
      }
      var core = new THREE.Mesh(S.geos.grain, S.mats.peonyCore);
      core.scale.set(1.5, 1.0, 1.5);
      core.position.y = 0.075;
      bloom.add(core);
      g.add(bloom);
    }
    return g;
  }

  // 4. 青梅佳果：分叉小梅树干 + 错落翠绿叶冠 + 枝头垂挂青梅果
  function buildPlumPlant(stage, rand) {
    var S = getShared();
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(S.geos.thinStalk, S.mats.woodStem);
    trunk.scale.set(1.25, stage === 0 ? 0.5 : (stage === 1 ? 1.0 : 1.35), 1.25);
    trunk.position.y = stage === 0 ? 0.1 : (stage === 1 ? 0.2 : 0.27);
    g.add(trunk);

    if (stage === 0) {
      for (var s = 0; s < 2; s++) {
        var sl = new THREE.Mesh(S.geos.leafOval, S.mats.sprout);
        sl.scale.set(1.0, 0.25, 0.65);
        sl.position.set(s === 0 ? 0.06 : -0.06, 0.19, 0);
        g.add(sl);
      }
      return g;
    }

    // 两条斜伸小枝
    [-1, 1].forEach(function (dir) {
      var br = new THREE.Mesh(S.geos.thinStalk, S.mats.woodStem);
      br.scale.set(0.7, 0.65, 0.7);
      br.position.set(dir * 0.08, 0.36, dir * 0.03);
      br.rotation.z = -dir * 0.55;
      g.add(br);
    });

    // 错落绿叶冠
    var canopy = [[0, 0.52, 0], [0.14, 0.44, 0.06], [-0.14, 0.45, -0.05], [0.04, 0.46, -0.12], [-0.06, 0.47, 0.12]];
    canopy.forEach(function (pt, idx) {
      var lf = new THREE.Mesh(S.geos.leafOval, idx % 2 === 0 ? S.mats.leafDark : S.mats.leafMid);
      lf.scale.set(1.4, 0.85, 1.3);
      lf.position.set(pt[0], pt[1], pt[2]);
      g.add(lf);
    });

    // 成熟期：枝头垂挂 5 颗圆润青梅果
    if (stage === 2) {
      var fruitPts = [[0.14, 0.37, 0.1], [-0.13, 0.38, 0.08], [0.06, 0.4, -0.13], [-0.08, 0.36, -0.1], [0.02, 0.46, 0.13]];
      fruitPts.forEach(function (fp, idx) {
        var fr = new THREE.Mesh(S.geos.plumFruit, idx % 2 === 0 ? S.mats.plumGreen : S.mats.plumBlush);
        fr.position.set(fp[0], fp[1], fp[2]);
        g.add(fr);
      });
    }
    return g;
  }

  function buildCropCluster(cropId, stage, seed) {
    var rand = CW.Materials ? CW.Materials.createRng(seed || 1337) : Math.random;
    var root = new THREE.Group();
    // 2×3 错落排布（每株略带随机偏转与高度差，杜绝机械排阵）
    var positions = [
      [-0.48, -0.52], [0.0, -0.5], [0.48, -0.54],
      [-0.46, 0.02],  [0.02, 0.0], [0.46, 0.04],
      [-0.48, 0.54],  [0.0, 0.52], [0.48, 0.5]
    ];
    // 牡丹与青梅枝冠较宽，取 2×2 四株显得疏朗大气；香稻与丹参取 3×3 九株显丰茂
    var usePts = (cropId === "peony" || cropId === "plum")
      ? [[-0.4, -0.42], [0.4, -0.4], [-0.38, 0.42], [0.4, 0.4]]
      : positions;

    for (var i = 0; i < usePts.length; i++) {
      var plant = null;
      if (cropId === "rice") plant = buildRicePlant(stage, rand);
      else if (cropId === "herb") plant = buildHerbPlant(stage, rand);
      else if (cropId === "peony") plant = buildPeonyPlant(stage, rand);
      else plant = buildPlumPlant(stage, rand);

      plant.position.set(usePts[i][0] + (rand() - 0.5) * 0.08, 0, usePts[i][1] + (rand() - 0.5) * 0.08);
      plant.rotation.y = rand() * Math.PI * 2;
      var sc = 0.92 + rand() * 0.18;
      plant.scale.set(sc, sc, sc);
      plant.traverse(function (ch) {
        if (ch.isMesh) ch.castShadow = true;
      });
      root.add(plant);
    }
    return root;
  }

  /* ==========================================================================
   * 庭院草地点按生花引擎（点一下草地随机绽放一朵 3D 五瓣小花，带弹性绽放与持久化）
   * ========================================================================== */
  var WILDFLOWER_KEY = "milvus_cottage_wildflowers_v1";
  var WILDFLOWER_PALETTE = [
    { name: "樱粉", hex: "#F4A4B8" },
    { name: "鹅黄", hex: "#F7D66E" },
    { name: "淡紫", hex: "#C2A6E8" },
    { name: "天青", hex: "#9BD0EC" },
    { name: "月白", hex: "#FFF9F0" },
    { name: "杏橘", hex: "#F5B88E" },
    { name: "绯红", hex: "#E46B76" },
    { name: "桃夭", hex: "#F28AA8" }
  ];

  function createWildflowerGarden(worldRoot) {
    var root = new THREE.Group();
    worldRoot.add(root);

    var stemGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.22, 5);
    var leafGeo = new THREE.ConeGeometry(0.032, 0.095, 4);
    var petalGeo = new THREE.SphereGeometry(0.038, 6, 5);
    petalGeo.scale(1.1, 0.42, 0.78);
    var centerGeo = new THREE.SphereGeometry(0.024, 6, 5);

    var stemMat = new THREE.MeshStandardMaterial({ color: "#588547", roughness: 0.78 });
    var centerMat = new THREE.MeshStandardMaterial({ color: "#F6CB55", roughness: 0.45 });
    var petalMats = WILDFLOWER_PALETTE.map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c.hex, roughness: 0.55 });
    });

    var MAX_FLOWERS = 120;
    var flowers = [];
    var savedList = [];

    function isGrassSpotValid(x, z) {
      if (x < -10.2 || x > 10.2 || z < -17.4 || z > 9.4) return false;
      // 避开栖霞高楼基座与台阶
      if (x >= -4.25 && x <= 4.25 && z >= -6.7 && z <= 0.2) return false;
      // 避开西厢·霓裳寝殿基座
      if (x >= -9.9 && x <= -4.5 && z >= -8.8 && z <= -3.5) return false;
      // 避开北后庭·竹韵戏坊戏台基座
      if (x >= -2.7 && x <= 2.7 && z >= -15.4 && z <= -11.4) return false;
      // 避开正中青石官道
      if (x >= -1.45 && x <= 1.45 && z >= 0.0 && z <= 9.5) return false;
      // 避开曲水锦园深水莲池
      if (x >= 4.2 && x <= 9.4 && z >= -1.9 && z <= 5.5) return false;
      // 避开西侧 6 块农田木框
      if (x >= -9.8 && x <= -3.8 && z >= -3.2 && z <= 6.2) return false;
      return true;
    }

    function buildFlowerMesh(x, y, z, colorIdx, scaleMul, rotY, animatePop) {
      var g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rotY;

      var stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.y = 0.11;
      g.add(stem);

      for (var li = 0; li < 2; li++) {
        var lf = new THREE.Mesh(leafGeo, stemMat);
        var sign = li === 0 ? 1 : -1;
        lf.position.set(sign * 0.036, 0.085, 0);
        lf.rotation.z = -sign * 0.85;
        g.add(lf);
      }

      var head = new THREE.Group();
      head.position.y = 0.22;
      var pMat = petalMats[colorIdx % petalMats.length];
      for (var p = 0; p < 5; p++) {
        var ang = (p / 5) * Math.PI * 2;
        var pt = new THREE.Mesh(petalGeo, pMat);
        pt.position.set(Math.cos(ang) * 0.044, 0.008, Math.sin(ang) * 0.044);
        pt.rotation.y = -ang;
        pt.rotation.z = 0.22;
        head.add(pt);
      }
      var ctr = new THREE.Mesh(centerGeo, centerMat);
      ctr.position.y = 0.015;
      head.add(ctr);
      g.add(head);

      var targetScale = scaleMul || 1.0;
      g.scale.setScalar(animatePop ? 0.01 : targetScale);
      root.add(g);

      return {
        group: g,
        targetScale: targetScale,
        popT: animatePop ? 0 : 1,
        phase: Math.random() * Math.PI * 2
      };
    }

    function persist() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(WILDFLOWER_KEY, JSON.stringify(savedList));
        }
      } catch (_) {}
    }

    function bloomAt(x, y, z) {
      if (!isGrassSpotValid(x, z)) return null;
      var colorIdx = Math.floor(Math.random() * WILDFLOWER_PALETTE.length);
      var sc = 0.85 + Math.random() * 0.45;
      var ry = Math.random() * Math.PI * 2;
      if (flowers.length >= MAX_FLOWERS) {
        var old = flowers.shift();
        root.remove(old.group);
        savedList.shift();
      }
      var rec = buildFlowerMesh(x, y, z, colorIdx, sc, ry, true);
      flowers.push(rec);
      savedList.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), z: Number(z.toFixed(2)), c: colorIdx, s: Number(sc.toFixed(2)), r: Number(ry.toFixed(2)) });
      persist();
      return {
        colorName: WILDFLOWER_PALETTE[colorIdx].name,
        total: flowers.length,
        message: "草间绽开一朵「" + WILDFLOWER_PALETTE[colorIdx].name + "」野花（已植 " + flowers.length + " 朵）"
      };
    }

    // 恢复此前点种的草地小花
    try {
      if (global.localStorage) {
        var raw = global.localStorage.getItem(WILDFLOWER_KEY);
        if (raw) {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            arr.slice(-MAX_FLOWERS).forEach(function (it) {
              if (typeof it.x === "number" && typeof it.z === "number") {
                flowers.push(buildFlowerMesh(it.x, it.y || 0.14, it.z, it.c || 0, it.s || 1, it.r || 0, false));
                savedList.push(it);
              }
            });
          }
        }
      }
    } catch (_) {}

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      for (var i = 0; i < flowers.length; i++) {
        var f = flowers[i];
        if (f.popT < 1) {
          f.popT = Math.min(1, f.popT + step * 3.8);
          // 弹性回弹绽放曲线
          var p = f.popT;
          var s = p < 0.72 ? (p / 0.72) * 1.18 : (1.18 - ((p - 0.72) / 0.28) * 0.18);
          f.group.scale.setScalar(Math.max(0.01, s * f.targetScale));
        }
        f.group.rotation.z = Math.sin(t * 2.1 + f.phase) * 0.07;
      }
    }

    return {
      group: root,
      bloomAt: bloomAt,
      isGrassSpotValid: isGrassSpotValid,
      update: update,
      getCount: function () { return flowers.length; }
    };
  }

  CW.CropModels = {
    buildCropCluster: buildCropCluster,
    createWildflowerGarden: createWildflowerGarden
  };
})(typeof window !== "undefined" ? window : globalThis);

