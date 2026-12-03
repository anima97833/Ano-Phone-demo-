/**
 * Milvus/cottage_plum_engine.js (v1.0)
 * 「广陵王府 · 苍劲雕塑感红梅古树 + InstancedMesh 五瓣花簇 + 真实弯曲花瓣与地面/池面常驻落英引擎」
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.PlumEngine
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 5197) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /**
   * 轻量非索引 BufferGeometry 合并器（不依赖外部 BufferGeometryUtils，自动写入顶点色）
   */
  function mergeNonIndexedGeometries(parts) {
    var totalVerts = 0;
    var prepared = [];
    for (var i = 0; i < parts.length; i++) {
      var g = parts[i].geo;
      var nonIdx = g.index ? g.toNonIndexed() : g.clone();
      if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
      var posAttr = nonIdx.attributes.position;
      var count = posAttr.count;
      totalVerts += count;
      prepared.push({
        geo: nonIdx,
        color: parts[i].color || [1, 1, 1],
        count: count
      });
    }

    var positions = new Float32Array(totalVerts * 3);
    var normals = new Float32Array(totalVerts * 3);
    var colors = new Float32Array(totalVerts * 3);
    var offset = 0;

    for (var j = 0; j < prepared.length; j++) {
      var item = prepared[j];
      var pArr = item.geo.attributes.position.array;
      var nArr = item.geo.attributes.normal.array;
      var c = item.color;
      positions.set(pArr, offset * 3);
      normals.set(nArr, offset * 3);
      for (var v = 0; v < item.count; v++) {
        var idx = (offset + v) * 3;
        colors[idx] = c[0];
        colors[idx + 1] = c[1];
        colors[idx + 2] = c[2];
      }
      offset += item.count;
      item.geo.dispose();
    }

    var merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return merged;
  }

  /**
   * 构建单朵立体五瓣梅花（5 片微碗状心形花瓣 + 中心淡金花蕊）
   */
  function createFivePetalBlossomGeometry() {
    var shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.036, 0.012, 0.056, 0.052, 0.044, 0.088);
    shape.bezierCurveTo(0.032, 0.112, 0.008, 0.116, 0, 0.104);
    shape.bezierCurveTo(-0.008, 0.116, -0.032, 0.112, -0.044, 0.088);
    shape.bezierCurveTo(-0.056, 0.052, -0.036, 0.012, 0, 0);

    var basePetal = new THREE.ShapeGeometry(shape, 4);
    // 将 XY 平面花瓣翻平至 XZ 并沿径向微向上卷曲成碗状
    var pos = basePetal.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i);
      var py = pos.getY(i);
      var cup = py * py * 2.1 + Math.abs(px) * 0.12;
      pos.setXYZ(i, px, cup, py);
    }
    basePetal.computeVertexNormals();

    var parts = [];
    for (var p = 0; p < 5; p++) {
      var ang = (p / 5) * Math.PI * 2;
      var cloned = basePetal.clone();
      cloned.rotateY(ang);
      cloned.translate(0, p * 0.0018, 0); // 微量错层杜绝 Z-fighting
      parts.push({ geo: cloned, color: [1.0, 1.0, 1.0] });
    }
    basePetal.dispose();

    // 中心淡金花蕊
    var stamen = new THREE.SphereGeometry(0.022, 6, 5);
    stamen.scale(1.0, 0.65, 1.0);
    stamen.translate(0, 0.016, 0);
    parts.push({ geo: stamen, color: [1.0, 0.84, 0.38] });

    return mergeNonIndexedGeometries(parts);
  }

  /**
   * 构建真实弯曲微卷的单片落瓣模型（用于空中飘落与地面常驻落英）
   */
  function createCurvedSinglePetalGeometry() {
    var shape = new THREE.Shape();
    shape.moveTo(0, -0.038);
    shape.bezierCurveTo(0.032, -0.026, 0.044, 0.014, 0.032, 0.044);
    shape.bezierCurveTo(0.02, 0.06, 0.005, 0.058, 0, 0.049);
    shape.bezierCurveTo(-0.005, 0.058, -0.02, 0.06, -0.032, 0.044);
    shape.bezierCurveTo(-0.044, 0.014, -0.032, -0.026, 0, -0.038);

    var geo = new THREE.ShapeGeometry(shape, 4);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      // 翻平至 XZ 并施加自然马鞍微卷曲度
      var curl = (x * x * 4.5) + (y * y * 2.2);
      pos.setXYZ(i, x, curl, y);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 连接两点生成苍劲棱面枝干与关节微球
   */
  function addBranchSegment(parent, pA, pB, rBot, rTop, mat) {
    var dir = new THREE.Vector3().subVectors(pB, pA);
    var len = dir.length();
    if (len < 0.001) return;

    var seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 6), mat);
    seg.position.copy(pA).addScaledVector(dir, 0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    seg.castShadow = true;
    seg.receiveShadow = true;
    parent.add(seg);

    // 枝干折角处的树节衔接，消除棱面断口
    var joint = new THREE.Mesh(new THREE.DodecahedronGeometry(rTop * 1.06, 0), mat);
    joint.position.copy(pB);
    joint.castShadow = true;
    parent.add(joint);
  }

  function create(opts) {
    opts = opts || {};
    var rand = createRng(opts.seed || 7331);
    var rootPos = opts.position || [-1.95, 0.14, 4.45];
    var pondBounds = opts.pondBounds || { minX: -2.4, maxX: 2.4, minZ: -3.2, maxZ: 4.0, waterY: 0.168 };
    var floorY = typeof opts.floorY === "number" ? opts.floorY : 0.152;

    // 外层容器放在庭院坐标系原点，内部拆分为 treeGroup（可晃动）与 petalLayerGroup（不随树晃动）
    var wrapper = new THREE.Group();
    var treeGroup = new THREE.Group();
    treeGroup.position.set(rootPos[0], rootPos[1], rootPos[2]);
    wrapper.add(treeGroup);

    var petalLayer = new THREE.Group();
    wrapper.add(petalLayer);

    /* ------------------------------------------------------------------------
     * 1. 树下青苔土丘底座（对标参考图 1 盆景缓坡绿丘 + 深木镶边）
     * ------------------------------------------------------------------------ */
    var moundRadius = 1.12;
    var moundHeight = 0.28;
    var mossMat = new THREE.MeshStandardMaterial({ color: "#6E8E3B", roughness: 0.92, metalness: 0.02 });
    var moundGeo = new THREE.SphereGeometry(moundRadius, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.48);
    moundGeo.scale(1.0, moundHeight / moundRadius, 0.96);
    var moundMesh = new THREE.Mesh(moundGeo, mossMat);
    moundMesh.position.y = -0.02;
    moundMesh.receiveShadow = true;
    treeGroup.add(moundMesh);

    var rimMat = new THREE.MeshStandardMaterial({ color: "#442F25", roughness: 0.88 });
    var rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(moundRadius * 1.01, moundRadius * 1.04, 0.07, 16), rimMat);
    rimMesh.position.y = 0.02;
    rimMesh.receiveShadow = true;
    treeGroup.add(rimMesh);

    function sampleMoundSurfaceY(localX, localZ) {
      var r2 = (localX * localX) / (moundRadius * moundRadius) + (localZ * localZ) / (moundRadius * moundRadius * 0.92);
      if (r2 >= 1.0) return 0;
      return Math.sqrt(Math.max(0, 1.0 - r2)) * moundHeight - 0.015;
    }

    /* ------------------------------------------------------------------------
     * 2. 苍劲虬曲三级枝干骨架
     * ------------------------------------------------------------------------ */
    var barkMat = new THREE.MeshStandardMaterial({
      color: "#432D24",
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true
    });

    // 主干折角路径（左下斜出 → 急折向右 → 挺拔上扬）
    var trunkPts = [
      new THREE.Vector3(-0.34, 0.12, 0.06),
      new THREE.Vector3(-0.08, 0.56, 0.02),
      new THREE.Vector3(0.22, 0.98, -0.05),
      new THREE.Vector3(0.06, 1.48, 0.02),
      new THREE.Vector3(0.24, 1.92, -0.06)
    ];
    var trunkRadii = [0.165, 0.132, 0.106, 0.084, 0.056];
    for (var t = 0; t < trunkPts.length - 1; t++) {
      addBranchSegment(treeGroup, trunkPts[t], trunkPts[t + 1], trunkRadii[t], trunkRadii[t + 1], barkMat);
    }

    // 树根抓地气根
    addBranchSegment(treeGroup, new THREE.Vector3(-0.48, 0.14, 0.22), trunkPts[0], 0.075, 0.12, barkMat);
    addBranchSegment(treeGroup, new THREE.Vector3(-0.46, 0.12, -0.18), trunkPts[0], 0.065, 0.11, barkMat);

    var twigAnchors = [];
    function growTwigChain(pts, rStart, rEnd) {
      for (var i = 0; i < pts.length - 1; i++) {
        var fracA = i / (pts.length - 1);
        var fracB = (i + 1) / (pts.length - 1);
        var ra = rStart + (rEnd - rStart) * fracA;
        var rb = rStart + (rEnd - rStart) * fracB;
        addBranchSegment(treeGroup, pts[i], pts[i + 1], ra, rb, barkMat);
        if (i >= 1) {
          twigAnchors.push(pts[i + 1].clone());
          twigAnchors.push(pts[i].clone().lerp(pts[i + 1], 0.55));
        }
      }
    }

    // 四大主枝 + 错落二级/三级梢枝（营造广覆伞形古梅华盖）
    var branchSpecs = [
      // 左侧低垂探枝
      [trunkPts[2], new THREE.Vector3(-0.36, 1.24, 0.18), new THREE.Vector3(-0.88, 1.42, 0.32), new THREE.Vector3(-1.26, 1.32, 0.24)],
      [new THREE.Vector3(-0.36, 1.24, 0.18), new THREE.Vector3(-0.74, 1.66, -0.12), new THREE.Vector3(-1.08, 1.88, -0.22)],
      [new THREE.Vector3(-0.88, 1.42, 0.32), new THREE.Vector3(-1.12, 1.56, 0.58)],
      // 右侧舒展主枝
      [trunkPts[2], new THREE.Vector3(0.68, 1.34, -0.16), new THREE.Vector3(1.16, 1.58, -0.08), new THREE.Vector3(1.42, 1.48, 0.14)],
      [new THREE.Vector3(0.68, 1.34, -0.16), new THREE.Vector3(0.98, 1.72, -0.44), new THREE.Vector3(1.24, 1.94, -0.52)],
      [new THREE.Vector3(1.16, 1.58, -0.08), new THREE.Vector3(1.36, 1.84, 0.26)],
      // 中上部前探枝
      [trunkPts[3], new THREE.Vector3(-0.18, 1.86, 0.42), new THREE.Vector3(-0.46, 2.18, 0.66), new THREE.Vector3(-0.72, 2.28, 0.72)],
      [new THREE.Vector3(-0.18, 1.86, 0.42), new THREE.Vector3(0.28, 2.12, 0.64), new THREE.Vector3(0.62, 2.24, 0.72)],
      // 中上部后展枝
      [trunkPts[3], new THREE.Vector3(0.32, 1.92, -0.48), new THREE.Vector3(0.64, 2.24, -0.72), new THREE.Vector3(0.86, 2.34, -0.76)],
      [new THREE.Vector3(0.32, 1.92, -0.48), new THREE.Vector3(-0.24, 2.18, -0.64), new THREE.Vector3(-0.56, 2.36, -0.68)],
      // 树冠顶枝
      [trunkPts[4], new THREE.Vector3(0.08, 2.34, 0.08), new THREE.Vector3(-0.22, 2.58, 0.16)],
      [trunkPts[4], new THREE.Vector3(0.46, 2.38, -0.04), new THREE.Vector3(0.76, 2.54, 0.06)],
      [new THREE.Vector3(0.08, 2.34, 0.08), new THREE.Vector3(0.18, 2.68, -0.18)]
    ];

    branchSpecs.forEach(function (chain, idx) {
      var rStart = idx < 4 ? 0.066 : 0.046;
      growTwigChain(chain, rStart, 0.017);
    });

    /* ------------------------------------------------------------------------
     * 3. InstancedMesh 真实五瓣立体梅花 (280 朵) + 玫红花蕾 (120 颗)
     * ------------------------------------------------------------------------ */
    var BLOSSOM_COUNT = 280;
    var blossomGeo = createFivePetalBlossomGeometry();
    var blossomMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    var blossomMesh = new THREE.InstancedMesh(blossomGeo, blossomMat, BLOSSOM_COUNT);
    blossomMesh.castShadow = true;
    blossomMesh.receiveShadow = true;

    var dummy = new THREE.Object3D();
    var tmpColor = new THREE.Color();
    var blossomTints = ["#FFF4F7", "#FCD6E0", "#F6B4C4", "#EC8EA5", "#FADDE5"];

    for (var b = 0; b < BLOSSOM_COUNT; b++) {
      var anchor = twigAnchors[b % twigAnchors.length];
      var rad = 0.06 + rand() * 0.28;
      var th = rand() * Math.PI * 2;
      var ph = (rand() - 0.35) * Math.PI * 0.72;
      var ox = Math.cos(th) * Math.cos(ph) * rad;
      var oy = Math.sin(ph) * rad * 0.72 + 0.04;
      var oz = Math.sin(th) * Math.cos(ph) * rad;

      dummy.position.set(anchor.x + ox, anchor.y + oy, anchor.z + oz);
      // 花朵自然朝向外侧与上方绽放
      dummy.rotation.set(
        (rand() - 0.5) * 1.15,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 1.15
      );
      var sc = 0.78 + rand() * 0.62;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      blossomMesh.setMatrixAt(b, dummy.matrix);

      tmpColor.set(blossomTints[Math.floor(rand() * blossomTints.length)]);
      blossomMesh.setColorAt(b, tmpColor);
    }
    blossomMesh.instanceMatrix.needsUpdate = true;
    if (blossomMesh.instanceColor) blossomMesh.instanceColor.needsUpdate = true;
    treeGroup.add(blossomMesh);

    // 未绽玫红花蕾层
    var BUD_COUNT = 120;
    var budGeo = new THREE.SphereGeometry(0.036, 7, 6);
    budGeo.scale(0.85, 1.25, 0.85);
    var budMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.52 });
    var budMesh = new THREE.InstancedMesh(budGeo, budMat, BUD_COUNT);
    var budTints = ["#C94362", "#B73452", "#DB5D79", "#A82A48"];

    for (var u = 0; u < BUD_COUNT; u++) {
      var bAnchor = twigAnchors[Math.floor(rand() * twigAnchors.length)];
      var bRad = 0.16 + rand() * 0.24;
      var bTh = rand() * Math.PI * 2;
      dummy.position.set(
        bAnchor.x + Math.cos(bTh) * bRad,
        bAnchor.y + 0.05 + rand() * 0.22,
        bAnchor.z + Math.sin(bTh) * bRad
      );
      dummy.rotation.set((rand() - 0.5) * 0.9, rand() * Math.PI * 2, (rand() - 0.5) * 0.9);
      var bSc = 0.75 + rand() * 0.55;
      dummy.scale.set(bSc, bSc, bSc);
      dummy.updateMatrix();
      budMesh.setMatrixAt(u, dummy.matrix);

      tmpColor.set(budTints[Math.floor(rand() * budTints.length)]);
      budMesh.setColorAt(u, tmpColor);
    }
    budMesh.instanceMatrix.needsUpdate = true;
    if (budMesh.instanceColor) budMesh.instanceColor.needsUpdate = true;
    treeGroup.add(budMesh);

    /* ------------------------------------------------------------------------
     * 4. 真实弯曲单片花瓣飘落 + 地面/苔藓/池面常驻落英环形缓冲 (220 槽位)
     * ------------------------------------------------------------------------ */
    var singlePetalGeo = createCurvedSinglePetalGeometry();
    var fallingPetalMat = new THREE.MeshStandardMaterial({
      color: "#F9CAD6",
      roughness: 0.55,
      side: THREE.DoubleSide
    });
    var groundPetalMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      roughness: 0.62,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });

    var MAX_GROUND_PETALS = 220;
    var groundPetalMesh = new THREE.InstancedMesh(singlePetalGeo, groundPetalMat, MAX_GROUND_PETALS);
    groundPetalMesh.receiveShadow = true;
    groundPetalMesh.count = 0;
    petalLayer.add(groundPetalMesh);

    var groundSlots = [];
    var groundCursor = 0;
    var groundTotalPlaced = 0;
    var groundTints = ["#FFF4F7", "#FAD3DD", "#F3AFC0", "#FCE3EA"];

    function placeGroundPetal(worldX, worldY, worldZ, rotY, onWater) {
      var slotIdx = groundCursor;
      groundCursor = (groundCursor + 1) % MAX_GROUND_PETALS;
      if (groundTotalPlaced < MAX_GROUND_PETALS) groundTotalPlaced++;

      var microY = onWater ? 0.005 : (0.014 + (slotIdx % 7) * 0.0022);
      var sc = 0.85 + rand() * 0.45;
      var slot = {
        x: worldX,
        y: worldY + microY,
        z: worldZ,
        rotY: rotY,
        tiltX: (rand() - 0.5) * 0.24,
        tiltZ: (rand() - 0.5) * 0.24,
        scale: sc,
        onWater: !!onWater,
        phase: rand() * Math.PI * 2
      };
      groundSlots[slotIdx] = slot;

      dummy.position.set(slot.x, slot.y, slot.z);
      dummy.rotation.set(slot.tiltX, slot.rotY, slot.tiltZ);
      dummy.scale.set(slot.scale, slot.scale, slot.scale);
      dummy.updateMatrix();
      groundPetalMesh.setMatrixAt(slotIdx, dummy.matrix);

      tmpColor.set(groundTints[slotIdx % groundTints.length]);
      groundPetalMesh.setColorAt(slotIdx, tmpColor);

      groundPetalMesh.count = groundTotalPlaced;
      groundPetalMesh.instanceMatrix.needsUpdate = true;
      if (groundPetalMesh.instanceColor) groundPetalMesh.instanceColor.needsUpdate = true;
    }

    function getLandingInfo(wx, wz) {
      // 1. 是否落在树下苔藓土丘上
      var lx = wx - rootPos[0];
      var lz = wz - rootPos[2];
      var moundY = sampleMoundSurfaceY(lx, lz);
      if (moundY > 0.01) {
        return { y: rootPos[1] + moundY, onWater: false };
      }
      // 2. 是否飘入莲池水面
      if (wx >= pondBounds.minX + 0.15 && wx <= pondBounds.maxX - 0.15 &&
          wz >= pondBounds.minZ + 0.15 && wz <= pondBounds.maxZ - 0.15) {
        return { y: pondBounds.waterY, onWater: true };
      }
      // 3. 默认落在青石庭院地面
      return { y: floorY, onWater: false };
    }

    // 进场预铺 28 片自然落瓣（树下青苔土丘为主，兼有少许青石地面散瓣）
    for (var initP = 0; initP < 28; initP++) {
      var angP = rand() * Math.PI * 2;
      var distP = initP < 18 ? (0.18 + rand() * 0.85) : (1.12 + rand() * 0.95);
      var px = rootPos[0] + Math.cos(angP) * distP;
      var pz = rootPos[2] + Math.sin(angP) * distP;
      var land = getLandingInfo(px, pz);
      placeGroundPetal(px, land.y, pz, rand() * Math.PI * 2, land.onWater);
    }

    // 空中飘落花瓣池
    var fallingPetals = [];
    var MAX_AIR_PETALS = 90;
    var plumShake = 0;
    var ambientTimer = 0.8;

    function spawnAirPetal(boostWind) {
      if (fallingPetals.length >= MAX_AIR_PETALS) return;
      var anchor = twigAnchors[Math.floor(rand() * twigAnchors.length)];
      var pm = new THREE.Mesh(singlePetalGeo, fallingPetalMat);
      pm.position.set(
        rootPos[0] + anchor.x + (rand() - 0.5) * 0.36,
        rootPos[1] + anchor.y + (rand() - 0.5) * 0.24,
        rootPos[2] + anchor.z + (rand() - 0.5) * 0.36
      );
      pm.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      var sc = 0.92 + rand() * 0.42;
      pm.scale.set(sc, sc, sc);
      petalLayer.add(pm);

      fallingPetals.push({
        mesh: pm,
        vy: 0.34 + rand() * 0.24,
        vx: (rand() - 0.28) * (boostWind ? 0.55 : 0.28),
        vz: (rand() - 0.52) * (boostWind ? 0.58 : 0.32),
        swayFreq: 2.2 + rand() * 1.8,
        swayAmp: 0.28 + rand() * 0.22,
        phase: rand() * Math.PI * 2,
        spinX: (rand() - 0.5) * 3.6,
        spinY: (rand() - 0.5) * 3.2,
        spinZ: (rand() - 0.5) * 2.8,
        age: 0
      });
    }

    function shake() {
      plumShake = 1.0;
      for (var i = 0; i < 34; i++) {
        spawnAirPetal(true);
      }
    }

    function update(dt, elapsed) {
      var step = Math.min(0.05, dt || 0.016);

      // 树冠摇曳（点击弹性晃动 + 平时极轻柔微风呼吸）
      if (plumShake > 0.001) {
        plumShake = Math.max(0, plumShake - step * 1.15);
        treeGroup.rotation.z = Math.sin(elapsed * 26) * 0.048 * plumShake;
        treeGroup.rotation.x = Math.cos(elapsed * 21) * 0.025 * plumShake;
      } else {
        treeGroup.rotation.z = Math.sin(elapsed * 1.25) * 0.006;
        treeGroup.rotation.x = Math.cos(elapsed * 0.95) * 0.004;
      }

      // 日常微风自然飘落
      ambientTimer -= step;
      if (ambientTimer <= 0) {
        ambientTimer = 1.0 + rand() * 0.95;
        spawnAirPetal(false);
      }

      // 更新空中飘落花瓣，触地后转入地面常驻环形缓冲（不再凭空消失）
      for (var i = fallingPetals.length - 1; i >= 0; i--) {
        var fp = fallingPetals[i];
        fp.age += step;
        var swayX = Math.sin(fp.age * fp.swayFreq + fp.phase) * fp.swayAmp;
        var swayZ = Math.cos(fp.age * fp.swayFreq * 0.8 + fp.phase) * fp.swayAmp * 0.8;

        fp.mesh.position.y -= fp.vy * step;
        fp.mesh.position.x += (fp.vx + swayX) * step;
        fp.mesh.position.z += (fp.vz + swayZ) * step;
        fp.mesh.rotation.x += fp.spinX * step;
        fp.mesh.rotation.y += fp.spinY * step;
        fp.mesh.rotation.z += fp.spinZ * step;

        var land = getLandingInfo(fp.mesh.position.x, fp.mesh.position.z);
        if (fp.mesh.position.y <= land.y) {
          placeGroundPetal(
            fp.mesh.position.x,
            land.y,
            fp.mesh.position.z,
            fp.mesh.rotation.y,
            land.onWater
          );
          petalLayer.remove(fp.mesh);
          fallingPetals.splice(i, 1);
        }
      }

      // 飘入池面的花瓣随微浪缓缓漂浮打转
      var waterMoved = false;
      for (var g = 0; g < groundTotalPlaced; g++) {
        var sl = groundSlots[g];
        if (!sl || !sl.onWater) continue;
        sl.rotY += step * 0.35;
        var waveY = Math.sin(elapsed * 1.9 + sl.phase) * 0.008;
        dummy.position.set(
          sl.x + Math.sin(elapsed * 0.45 + sl.phase) * 0.03,
          sl.y + waveY,
          sl.z + Math.cos(elapsed * 0.38 + sl.phase) * 0.03
        );
        dummy.rotation.set(Math.sin(elapsed * 1.6 + sl.phase) * 0.08, sl.rotY, Math.cos(elapsed * 1.4 + sl.phase) * 0.08);
        dummy.scale.set(sl.scale, sl.scale, sl.scale);
        dummy.updateMatrix();
        groundPetalMesh.setMatrixAt(g, dummy.matrix);
        waterMoved = true;
      }
      if (waterMoved) {
        groundPetalMesh.instanceMatrix.needsUpdate = true;
      }
    }

    function getStats() {
      return {
        blossomCount: BLOSSOM_COUNT,
        budCount: BUD_COUNT,
        groundPetalCount: groundTotalPlaced,
        fallingCount: fallingPetals.length
      };
    }

    return {
      group: wrapper,
      treeGroup: treeGroup,
      shake: shake,
      update: update,
      getStats: getStats
    };
  }

  CW.PlumEngine = {
    create: create
  };
})(typeof window !== "undefined" ? window : globalThis);

