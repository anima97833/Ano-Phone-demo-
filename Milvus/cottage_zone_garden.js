/**
 * Milvus/cottage_zone_garden.js (v2.0)
 * 「广陵王府 · 区块二：曲水锦园（GLSL 动态莲池、拱桥、八角凉亭、假山、苍劲古梅与常驻落瓣）」
 * 依赖：window.CottageWorld.Materials，轻量接入 CottageWorld.PondWater & CottageWorld.PlumEngine，零 Emoji。
 * 导出：window.CottageWorld.GardenZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function buildGardenZone(parent, palette, opts) {
    var M = CW.Materials;
    var addBox = M.addBox;
    var mats = palette.mats;
    var rand = M.createRng(8421);

    var root = new THREE.Group();
    if (opts && opts.position) {
      root.position.set(opts.position[0], opts.position[1], opts.position[2]);
    }
    parent.add(root);

    var interactiveMeshes = [];
    function tagInteractive(obj, action, label) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.gardenAction = action;
          ch.userData.gardenLabel = label;
          interactiveMeshes.push(ch);
        }
      });
    }

    /* ========================================================================
     * A. 碧波莲池 + 鹅卵石浅滩 + 天然驳岸 + 柔性摆尾锦鲤（独立引擎接入）
     * ======================================================================== */
    var pondW = 4.9, pondD = 7.2, pondCenterZ = 0.4;
    var pondEngine = CW.PondWater ? CW.PondWater.create({
      width: pondW,
      depth: pondD,
      centerX: 0,
      centerZ: pondCenterZ,
      waterY: 0.165,
      seed: 8429
    }) : null;

    if (pondEngine) {
      root.add(pondEngine.group);
      tagInteractive(pondEngine.waterMesh, "feed_koi", "碧波莲池");
    }

    /* ========================================================================
     * B. 青石拱桥（横跨池中）
     * ======================================================================== */
    var bridge = new THREE.Group();
    bridge.position.set(0, 0.2, pondCenterZ);
    root.add(bridge);
    for (var seg = -2; seg <= 2; seg++) {
      var bx = seg * 0.98;
      var by = (1 - (seg * seg) / 6.5) * 0.48;
      var plank = addBox(bridge, 1.06, 0.12, 1.35, bx, by, 0, mats.stone);
      plank.rotation.z = -seg * 0.14;
      addBox(bridge, 0.1, 0.46, 0.1, bx, by + 0.26, 0.62, mats.stoneDark);
      addBox(bridge, 0.1, 0.46, 0.1, bx, by + 0.26, -0.62, mats.stoneDark);
    }

    /* ========================================================================
     * C. 八角临水凉亭（可点选开关亭灯）
     * ======================================================================== */
    var pavilion = new THREE.Group();
    pavilion.position.set(0.2, 0.14, -4.15);
    root.add(pavilion);
    var pavBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.88, 0.34, 8), mats.stone);
    pavBase.position.y = 0.17; pavBase.castShadow = true; pavBase.receiveShadow = true;
    pavilion.add(pavBase);
    for (var pi = 0; pi < 6; pi++) {
      var pa = (pi / 6) * Math.PI * 2;
      var col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.05, 8), mats.crimsonCol);
      col.position.set(Math.cos(pa) * 1.35, 1.32, Math.sin(pa) * 1.35);
      col.castShadow = true;
      pavilion.add(col);
    }
    var pavRoof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 1.28, 8), mats.roofBase);
    pavRoof.position.y = 2.95; pavRoof.castShadow = true;
    pavilion.add(pavRoof);
    var pavFinial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mats.goldTrim);
    pavFinial.position.y = 3.64; pavilion.add(pavFinial);

    var pavTable = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.56, 8), mats.stoneDark);
    pavTable.position.y = 0.62; pavilion.add(pavTable);
    var pavLampMat = new THREE.MeshStandardMaterial({ color: "#FFE8B8", emissive: "#FFA63E", emissiveIntensity: 1.1, roughness: 0.5 });
    var pavLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.28, 6), pavLampMat);
    pavLamp.position.y = 2.15; pavilion.add(pavLamp);
    var pavLight = new THREE.PointLight("#FFB35C", 0.9, 6.5, 1.8);
    pavLight.position.set(0, 2.05, 0);
    pavilion.add(pavLight);
    var pavLightOn = true;
    tagInteractive(pavilion, "toggle_pavilion_lamp", "八角临水凉亭");

    /* ========================================================================
     * D. 太湖石假山 + 精雕苍劲红梅与常驻落瓣引擎 + 翠竹林
     * ======================================================================== */
    var rockMat = new THREE.MeshStandardMaterial({ color: "#6E7570", roughness: 0.92, flatShading: true });
    [[1.85, 0.55, -2.5, 0.65], [2.15, 0.85, -1.9, 0.52], [1.65, 0.42, -1.65, 0.44]].forEach(function (rk) {
      var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rk[3], 1), rockMat);
      rock.position.set(rk[0], rk[1], rk[2]);
      rock.scale.set(1.1, 1.35, 0.9);
      rock.castShadow = true; rock.receiveShadow = true;
      root.add(rock);
    });

    var plumEngine = CW.PlumEngine ? CW.PlumEngine.create({
      position: [-1.85, 0.14, 4.55],
      floorY: 0.152,
      pondBounds: {
        minX: -pondW * 0.5,
        maxX: pondW * 0.5,
        minZ: pondCenterZ - pondD * 0.5,
        maxZ: pondCenterZ + pondD * 0.5,
        waterY: 0.168
      },
      seed: 7331
    }) : null;

    if (plumEngine) {
      root.add(plumEngine.group);
      tagInteractive(plumEngine.treeGroup, "shake_plum", "庭院红梅");
    }

    // 翠竹林
    var bambooGroup = new THREE.Group();
    bambooGroup.position.set(1.95, 0.14, 4.35);
    root.add(bambooGroup);
    var bamMat = new THREE.MeshStandardMaterial({ color: "#587A54", roughness: 0.58 });
    var leafMat = new THREE.MeshStandardMaterial({ color: "#6A8E62", roughness: 0.72, side: THREE.DoubleSide });
    for (var bi = 0; bi < 6; bi++) {
      var bh = 2.0 + rand() * 1.3;
      var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.044, bh, 7), bamMat);
      stalk.position.set((rand() - 0.5) * 0.9, bh / 2, (rand() - 0.5) * 0.9);
      stalk.rotation.z = (rand() - 0.5) * 0.12;
      stalk.castShadow = true;
      bambooGroup.add(stalk);
      for (var li = 0; li < 4; li++) {
        var lf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.32, 4), leafMat);
        lf.position.set(stalk.position.x + (rand() - 0.5) * 0.28, bh - 0.15 - li * 0.26, stalk.position.z + (rand() - 0.5) * 0.28);
        lf.rotation.set(rand() * 1.2, rand() * 3.14, 0.8 + rand() * 0.6);
        bambooGroup.add(lf);
      }
    }

    /* ========================================================================
     * E. 交互入口、时辰水面同步与帧循环
     * ======================================================================== */
    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.gardenAction) return null;
      var act = hit.object.userData.gardenAction;
      if (act === "feed_koi") {
        if (pondEngine) {
          var lp = root.worldToLocal(hit.point.clone());
          pondEngine.feedAt(lp.x, lp.z);
        }
        return { action: "feed_koi", message: "撒下一把鱼饵，碧水波纹漾开，锦鲤摆尾争食" };
      }
      if (act === "shake_plum") {
        if (plumEngine) plumEngine.shake();
        return { action: "shake_plum", message: "轻摇寒梅古枝，绯红五瓣梅英飘落苔阶与水面" };
      }
      if (act === "toggle_pavilion_lamp") {
        pavLightOn = !pavLightOn;
        pavLight.intensity = pavLightOn ? 0.95 : 0;
        pavLampMat.emissiveIntensity = pavLightOn ? 1.15 : 0.05;
        return { action: "toggle_pavilion_lamp", message: pavLightOn ? "已点亮八角凉亭临水烛灯" : "已熄灭凉亭烛灯，静赏清月" };
      }
      return null;
    }

    function setTimeOfDay(presetKey) {
      if (pondEngine && pondEngine.setTimeOfDay) {
        pondEngine.setTimeOfDay(presetKey);
      }
    }

    function update(t, dt) {
      var stepDt = Math.min(0.05, dt || 0.016);
      if (pondEngine) pondEngine.update(stepDt, t);
      if (plumEngine) plumEngine.update(stepDt, t);
      bambooGroup.rotation.z = Math.sin(t * 1.15 + 0.5) * 0.022;
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      handleInteract: handleInteract,
      setTimeOfDay: setTimeOfDay,
      update: update
    };
  }

  CW.GardenZone = {
    build: buildGardenZone
  };
})(typeof window !== "undefined" ? window : globalThis);
