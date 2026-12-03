/**
 * Milvus/cottage_zone_farm.js (v1.0)
 * 「广陵王府 · 区块三与四：青畦良田（6 块可种/浇水/收获直通金库 + 转动水车）与朱门双阙（可推开朱漆府门）」
 * 依赖：window.CottageWorld.Materials，零 Emoji。
 * 导出：window.CottageWorld.FarmGateZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  var CROPS = {
    rice:  { id: "rice",  name: "香稻",     growSec: 120, reward: 28, color: "#DFB84A", stem: "#7A9A4E" },
    herb:  { id: "herb",  name: "丹参药草", growSec: 180, reward: 42, color: "#9C6FB8", stem: "#4E7F5B" },
    peony: { id: "peony", name: "洛阳牡丹", growSec: 240, reward: 60, color: "#D95D74", stem: "#4D7C52" },
    plum:  { id: "plum",  name: "青梅佳果", growSec: 300, reward: 75, color: "#8EC26A", stem: "#5C4738" }
  };

  function buildFarmAndGate(parent, palette, opts) {
    var M = CW.Materials;
    var addBox = M.addBox;
    var mats = palette.mats;

    var interactiveMeshes = [];
    function tagInteractive(obj, kind, id) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.farmKind = kind;
          ch.userData.farmId = id;
          interactiveMeshes.push(ch);
        }
      });
    }

    /* ========================================================================
     * A. 西侧「青畦良田」（6 块可耕作田畦 + 水渠 + 可拨动加速水车 + 田边草庐）
     * ======================================================================== */
    var farmRoot = new THREE.Group();
    var fp = (opts && opts.farmPosition) || [-6.8, 0.14, 1.4];
    farmRoot.position.set(fp[0], fp[1], fp[2]);
    parent.add(farmRoot);

    // 灌溉小水渠
    var canalMat = new THREE.MeshStandardMaterial({ color: "#4E8B8A", roughness: 0.2, metalness: 0.15, transparent: true, opacity: 0.85 });
    addBox(farmRoot, 0.72, 0.12, 9.6, 2.35, 0.06, 0.2, canalMat, false, true);
    addBox(farmRoot, 0.16, 0.2, 9.8, 1.92, 0.1, 0.2, mats.stone);
    addBox(farmRoot, 0.16, 0.2, 9.8, 2.78, 0.1, 0.2, mats.stone);

    // 转动木质水车（点击可加速引水）
    var wheelPivot = new THREE.Group();
    wheelPivot.position.set(2.35, 0.88, -2.5);
    farmRoot.add(wheelPivot);
    addBox(farmRoot, 0.16, 1.2, 0.16, 1.85, 0.6, -2.5, mats.timber);
    addBox(farmRoot, 0.16, 1.2, 0.16, 2.85, 0.6, -2.5, mats.timber);
    var wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.06, 8, 24), mats.timber);
    wheelRim.rotation.y = Math.PI / 2;
    wheelPivot.add(wheelRim);
    for (var sp = 0; sp < 8; sp++) {
      var ang = (sp / 8) * Math.PI * 2;
      var spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.48, 0.06), mats.walnut);
      spoke.rotation.x = ang;
      wheelPivot.add(spoke);
      var bucket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.14), mats.timber);
      bucket.position.set(0, Math.sin(ang) * 0.76, Math.cos(ang) * 0.76);
      wheelPivot.add(bucket);
    }
    tagInteractive(wheelPivot, "waterwheel", "main_wheel");
    var wheelBoost = 0;

    // 6 块可耕作田畦（2 列 × 3 行）
    var soilMat = new THREE.MeshStandardMaterial({ color: "#6E503B", roughness: 0.96 });
    var wetSoilMat = new THREE.MeshStandardMaterial({ color: "#4E3727", roughness: 0.92 });
    var plots = [];

    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 2; col++) {
        var pid = row * 2 + col;
        var px = -1.65 + col * 2.15;
        var pz = -2.4 + row * 2.55;
        var plotGroup = new THREE.Group();
        plotGroup.position.set(px, 0.06, pz);
        farmRoot.add(plotGroup);

        // 木框田埂与耕土
        addBox(plotGroup, 1.88, 0.16, 2.08, 0, 0.08, 0, mats.timber);
        var soil = addBox(plotGroup, 1.66, 0.18, 1.86, 0, 0.1, 0, soilMat.clone(), false, true);
        // 3 道微隆起田垄
        for (var r = -1; r <= 1; r++) {
          addBox(plotGroup, 1.48, 0.06, 0.34, 0, 0.21, r * 0.56, wetSoilMat, false, true);
        }

        // 作物容器 & 成熟金光环
        var cropHolder = new THREE.Group();
        cropHolder.position.y = 0.22;
        plotGroup.add(cropHolder);

        var readyRing = new THREE.Mesh(
          new THREE.RingGeometry(0.62, 0.72, 24),
          new THREE.MeshBasicMaterial({ color: "#F2C45A", transparent: true, opacity: 0.85, side: THREE.DoubleSide })
        );
        readyRing.rotation.x = -Math.PI / 2;
        readyRing.position.y = 0.25;
        readyRing.visible = false;
        plotGroup.add(readyRing);

        tagInteractive(plotGroup, "plot", pid);
        plots.push({
          id: pid,
          group: plotGroup,
          soil: soil,
          cropHolder: cropHolder,
          readyRing: readyRing,
          cropId: null,
          plantedAt: 0,
          visualStage: -1
        });
      }
    }

    function clearGroup(g) {
      while (g.children.length) {
        var ch = g.children.pop();
        g.remove(ch);
      }
    }

    function rebuildPlotVisual(plot, stage) {
      clearGroup(plot.cropHolder);
      plot.visualStage = stage;
      plot.readyRing.visible = stage === 2;
      if (!plot.cropId || stage < 0) return;
      if (CW.CropModels && typeof CW.CropModels.buildCropCluster === "function") {
        var cluster = CW.CropModels.buildCropCluster(plot.cropId, stage, 1300 + plot.id * 97 + stage * 13);
        plot.cropHolder.add(cluster);
        return;
      }
      var cfg = CROPS[plot.cropId] || CROPS.rice;
      var stemMat = new THREE.MeshStandardMaterial({ color: cfg.stem, roughness: 0.8 });
      var headMat = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.65 });
      var scaleH = stage === 0 ? 0.35 : (stage === 1 ? 0.72 : 1.05);
      for (var r = -1; r <= 1; r++) {
        for (var c = -1; c <= 1; c++) {
          var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.52 * scaleH, 5), stemMat);
          stem.position.set(c * 0.44, 0.26 * scaleH, r * 0.52);
          plot.cropHolder.add(stem);
        }
      }
    }

    function getPlotStatus(plot, nowMs) {
      if (!plot.cropId || !plot.plantedAt) return { state: "empty", remainSec: 0, stage: -1 };
      var cfg = CROPS[plot.cropId] || CROPS.rice;
      var elapsed = Math.max(0, (nowMs - plot.plantedAt) / 1000);
      var ratio = elapsed / cfg.growSec;
      if (ratio >= 1) return { state: "ready", remainSec: 0, stage: 2, crop: cfg };
      var stage = ratio < 0.45 ? 0 : 1;
      return { state: "growing", remainSec: Math.ceil(cfg.growSec - elapsed), stage: stage, crop: cfg };
    }

    // 浇水飞溅微粒
    var droplets = [];
    var dropGeo = new THREE.SphereGeometry(0.045, 5, 5);
    var dropMat = new THREE.MeshBasicMaterial({ color: "#8ED2E6", transparent: true, opacity: 0.85 });
    function spawnWaterSplash(worldX, worldY, worldZ) {
      var lp = farmRoot.worldToLocal(new THREE.Vector3(worldX, worldY, worldZ));
      for (var i = 0; i < 16; i++) {
        var m = new THREE.Mesh(dropGeo, dropMat);
        m.position.set(lp.x + (Math.random() - 0.5) * 0.9, lp.y + 0.5, lp.z + (Math.random() - 0.5) * 0.9);
        farmRoot.add(m);
        droplets.push({ mesh: m, vy: 1.4 + Math.random() * 1.1, vx: (Math.random() - 0.5) * 1.1, vz: (Math.random() - 0.5) * 1.1 });
      }
    }

    function plantCrop(plotId, cropId) {
      var p = plots[plotId];
      if (!p || !CROPS[cropId]) return null;
      p.cropId = cropId;
      p.plantedAt = Date.now();
      rebuildPlotVisual(p, 0);
      return { plotId: plotId, crop: CROPS[cropId] };
    }

    function waterPlot(plotId) {
      var p = plots[plotId];
      if (!p || !p.cropId) return null;
      p.plantedAt -= 60000; // 引渠浇水缩短 60 秒
      wheelBoost = 1.0;
      var wp = new THREE.Vector3();
      p.group.getWorldPosition(wp);
      spawnWaterSplash(wp.x, wp.y + 0.3, wp.z);
      var st = getPlotStatus(p, Date.now());
      rebuildPlotVisual(p, st.stage);
      return st;
    }

    function harvestPlot(plotId) {
      var p = plots[plotId];
      if (!p || !p.cropId) return null;
      var st = getPlotStatus(p, Date.now());
      if (st.state !== "ready") return null;
      var crop = st.crop;
      p.cropId = null;
      p.plantedAt = 0;
      rebuildPlotVisual(p, -1);
      return { plotId: plotId, crop: crop, reward: crop.reward };
    }

    /* ========================================================================
     * B. 正前方「东汉朱门双阙」（左右重檐高阙 + 可推开双扇朱漆大门 + 石狮 + 门灯）
     * ======================================================================== */
    var gateRoot = new THREE.Group();
    var gp = (opts && opts.gatePosition) || [0, 0.14, 8.6];
    gateRoot.position.set(gp[0], gp[1], gp[2]);
    parent.add(gateRoot);

    // 左右双阙高台与重檐阙顶
    [-3.15, 3.15].forEach(function (qx) {
      addBox(gateRoot, 1.55, 0.55, 1.45, qx, 0.275, 0, mats.stone);
      addBox(gateRoot, 1.25, 2.35, 1.15, qx, 1.72, 0, mats.plaster);
      addBox(gateRoot, 1.38, 0.16, 1.28, qx, 2.95, 0, mats.crimsonCol);
      var qRoof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.92, 4), mats.roofBase);
      qRoof.rotation.y = Math.PI / 4;
      qRoof.position.set(qx, 3.48, 0);
      qRoof.castShadow = true;
      gateRoot.add(qRoof);
      // 门前石狮
      var lion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.56), mats.stoneDark);
      lion.position.set(qx * 0.72, 0.34, 1.15);
      lion.castShadow = true;
      gateRoot.add(lion);
      // 门灯
      var lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.3, 6), mats.lanternGlow);
      lamp.position.set(qx * 0.65, 2.45, 0.68);
      gateRoot.add(lamp);
    });

    // 中央门楼横枋与屋檐
    addBox(gateRoot, 4.9, 0.36, 0.68, 0, 2.65, 0, mats.crimsonCol);
    M.buildPitchedTiledRoof(gateRoot, {
      width: 5.4, depth: 1.9, pitch: 0.3, seed: 7373, position: [0, 2.86, 0]
    }, palette);

    // 双扇可绕轴开合朱漆大门（带金色门钉）
    var leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-1.32, 0, 0);
    gateRoot.add(leftDoorPivot);
    addBox(leftDoorPivot, 1.3, 2.42, 0.12, 0.65, 1.21, 0, mats.crimsonCol);
    addBox(leftDoorPivot, 0.14, 0.14, 0.18, 1.08, 1.22, 0, mats.goldTrim);

    var rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(1.32, 0, 0);
    gateRoot.add(rightDoorPivot);
    addBox(rightDoorPivot, 1.3, 2.42, 0.12, -0.65, 1.21, 0, mats.crimsonCol);
    addBox(rightDoorPivot, 0.14, 0.14, 0.18, -1.08, 1.22, 0, mats.goldTrim);

    tagInteractive(leftDoorPivot, "gate_door", "gate");
    tagInteractive(rightDoorPivot, "gate_door", "gate");

    var gateOpen = false;
    function setGateOpen(flag) {
      gateOpen = Boolean(flag);
    }

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.farmKind) return null;
      var kind = hit.object.userData.farmKind;
      var id = hit.object.userData.farmId;
      if (kind === "gate_door") {
        gateOpen = !gateOpen;
        return { kind: "gate_door", gateOpen: gateOpen, message: gateOpen ? "已推开广陵王府朱漆大门，迎客入府" : "已掩上王府朱门，庭院归于静谧" };
      }
      if (kind === "waterwheel") {
        wheelBoost = 1.0;
        var wp = new THREE.Vector3();
        wheelPivot.getWorldPosition(wp);
        spawnWaterSplash(wp.x, wp.y, wp.z);
        return { kind: "waterwheel", message: "拨动青畦木水车，清泉汩汩流入田渠" };
      }
      if (kind === "plot") {
        var p = plots[id];
        if (!p) return null;
        var st = getPlotStatus(p, Date.now());
        return { kind: "plot", plotId: id, status: st };
      }
      return null;
    }

    function exportFarmState() {
      return {
        gateOpen: gateOpen,
        plots: plots.map(function (p) {
          return { id: p.id, cropId: p.cropId, plantedAt: p.plantedAt };
        })
      };
    }

    function importFarmState(data) {
      if (!data || typeof data !== "object") return;
      if (typeof data.gateOpen === "boolean") gateOpen = data.gateOpen;
      if (Array.isArray(data.plots)) {
        var now = Date.now();
        data.plots.forEach(function (saved) {
          var p = plots[saved.id];
          if (!p) return;
          p.cropId = saved.cropId || null;
          p.plantedAt = Number(saved.plantedAt || 0);
          var st = getPlotStatus(p, now);
          rebuildPlotVisual(p, st.stage);
        });
      }
    }

    var lastPlotCheck = 0;
    function update(t, dt) {
      var stepDt = Math.min(0.05, dt || 0.016);
      // 水车转动
      var speed = 0.85 + wheelBoost * 4.2;
      wheelPivot.rotation.x -= speed * stepDt;
      if (wheelBoost > 0.01) wheelBoost *= 0.96;

      // 朱漆大门平滑开合
      var targetAngle = gateOpen ? 1.45 : 0;
      leftDoorPivot.rotation.y += (-targetAngle - leftDoorPivot.rotation.y) * 0.12;
      rightDoorPivot.rotation.y += (targetAngle - rightDoorPivot.rotation.y) * 0.12;

      // 定时刷新 6 块田畦生长阶段（每 1 秒）
      if (t - lastPlotCheck > 1.0) {
        lastPlotCheck = t;
        var now = Date.now();
        for (var i = 0; i < plots.length; i++) {
          var p = plots[i];
          if (!p.cropId) continue;
          var st = getPlotStatus(p, now);
          if (st.stage !== p.visualStage) rebuildPlotVisual(p, st.stage);
        }
      }

      // 成熟田畦微颤 & 金光呼吸
      for (var j = 0; j < plots.length; j++) {
        if (plots[j].readyRing.visible) {
          plots[j].readyRing.material.opacity = 0.55 + Math.sin(t * 4 + j) * 0.3;
          plots[j].cropHolder.rotation.z = Math.sin(t * 2.4 + j) * 0.04;
        }
      }

      // 水花粒子下落
      for (var di = droplets.length - 1; di >= 0; di--) {
        var dr = droplets[di];
        dr.vy -= 4.8 * stepDt;
        dr.mesh.position.x += dr.vx * stepDt;
        dr.mesh.position.y += dr.vy * stepDt;
        dr.mesh.position.z += dr.vz * stepDt;
        if (dr.mesh.position.y <= 0.1) {
          farmRoot.remove(dr.mesh);
          droplets.splice(di, 1);
        }
      }
    }

    return {
      farmRoot: farmRoot,
      gateRoot: gateRoot,
      CROPS: CROPS,
      interactiveMeshes: interactiveMeshes,
      handleInteract: handleInteract,
      plantCrop: plantCrop,
      waterPlot: waterPlot,
      harvestPlot: harvestPlot,
      setGateOpen: setGateOpen,
      exportFarmState: exportFarmState,
      importFarmState: importFarmState,
      update: update
    };
  }

  CW.FarmGateZone = {
    CROPS: CROPS,
    build: buildFarmAndGate
  };
})(typeof window !== "undefined" ? window : globalThis);

