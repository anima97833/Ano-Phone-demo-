/**
 * Milvus/cottage_zone_westgarden.js (v1.0)
 * 「栖霞小筑 · 西麓花圃（西侧扩建自由造景空地 + 月洞拱门连通）」
 * 独立模块化引擎，零改动 Milvus/app.min.js，全程零 Emoji。
 * 导出：window.CottageWorld.WestGardenZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function buildWestGardenZone(parent, palette) {
    var M = CW.Materials;
    var addBox = M.addBox;
    var mats = palette.mats;

    var root = new THREE.Group();
    root.name = "cottage_west_garden_zone";
    parent.add(root);

    var placeableMeshes = [];

    // 1. 胡桃木沙盘底座向西无缝延展（x ∈ [-21.2, -10.8], z ∈ [-10.8, +8.8]）
    addBox(root, 10.6, 0.65, 19.6, -16.1, -0.325, -1.0, mats.walnut, true, true);

    // 2. 西麓花圃青翠芳草空地（顶面严格对齐 Y = 0.14，供自由摆放 3D 花草）
    var meadowMat = new THREE.MeshStandardMaterial({ color: "#6F8875", roughness: 0.94, metalness: 0.0 });
    var meadowMesh = addBox(root, 10.0, 0.14, 18.8, -15.6, 0.07, -1.0, meadowMat, false, true);
    meadowMesh.name = "west_garden_meadow";
    meadowMesh.userData = { isFloraPlaceable: true, zoneName: "西麓花圃" };
    placeableMeshes.push(meadowMesh);

    // 中央微暖草坪花畦底纹（视觉引导区，同样支持摆放）
    var innerLawnMat = new THREE.MeshStandardMaterial({ color: "#79947D", roughness: 0.92, metalness: 0.0 });
    var innerLawnMesh = addBox(root, 7.6, 0.02, 15.6, -15.6, 0.145, -1.0, innerLawnMat, false, true);
    innerLawnMesh.name = "west_garden_inner_lawn";
    innerLawnMesh.userData = { isFloraPlaceable: true, zoneName: "西麓花圃" };
    placeableMeshes.push(innerLawnMesh);

    // 3. 连通西侧原有青畦良田的「月洞拱门」（位于 x = -10.6, z = -0.7, 门洞宽 3.4m）
    var gateGroup = new THREE.Group();
    gateGroup.position.set(-10.6, 0.14, -0.7);
    root.add(gateGroup);

    // 门框两侧粉墙垛
    addBox(gateGroup, 0.34, 2.35, 0.56, 0, 1.175, -1.55, mats.plaster);
    addBox(gateGroup, 0.34, 2.35, 0.56, 0, 1.175, 1.55, mats.plaster);
    // 门楣与黛瓦小檐顶
    addBox(gateGroup, 0.42, 0.34, 3.66, 0, 2.28, 0, mats.plaster);
    addBox(gateGroup, 0.72, 0.14, 4.05, 0, 2.52, 0, mats.roofBase);
    addBox(gateGroup, 0.48, 0.10, 3.85, 0, 2.63, 0, mats.roofBase);
    // 朱漆月洞圆环装饰
    var moonArch = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.075, 10, 32, Math.PI), mats.crimsonCol);
    moonArch.rotation.y = Math.PI * 0.5;
    moonArch.position.set(0, 1.05, 0);
    moonArch.castShadow = true;
    gateGroup.add(moonArch);
    // 青石门槛
    addBox(gateGroup, 0.68, 0.05, 2.65, 0, 0.025, 0, mats.stone, false, true);

    // 4. 穿过月洞门的蜿蜒青石汀步小径（不遮挡大片自由草坪）
    var stepStones = [
      [-9.85, -0.70, 0.78, 0.56],
      [-11.35, -0.68, 0.80, 0.58],
      [-12.25, -0.82, 0.68, 0.52],
      [-13.15, -0.58, 0.72, 0.54],
      [-14.05, -0.78, 0.66, 0.50],
      [-14.95, -0.62, 0.74, 0.56]
    ];
    for (var i = 0; i < stepStones.length; i++) {
      var st = stepStones[i];
      var stoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(st[2] * 0.5, st[2] * 0.54, 0.045, 12), mats.stone);
      stoneMesh.scale.set(1, 1, st[3] / st[2]);
      stoneMesh.position.set(st[0], 0.16, st[1]);
      stoneMesh.receiveShadow = true;
      root.add(stoneMesh);
    }

    // 5. 西麓花圃外围粉墙黛瓦矮墙（西墙 x = -20.6，北墙 z = -10.3，南墙 z = +8.3）
    addBox(root, 0.28, 1.25, 18.8, -20.6, 0.70, -1.0, mats.plaster);
    addBox(root, 0.48, 0.14, 19.0, -20.6, 1.38, -1.0, mats.roofBase);

    addBox(root, 10.2, 1.25, 0.28, -15.6, 0.70, -10.3, mats.plaster);
    addBox(root, 10.4, 0.14, 0.48, -15.6, 1.38, -10.3, mats.roofBase);

    addBox(root, 10.2, 1.25, 0.28, -15.6, 0.70, 8.3, mats.plaster);
    addBox(root, 10.4, 0.14, 0.48, -15.6, 1.38, 8.3, mats.roofBase);

    // 6. 四角自然景石与低矮灌木点缀（紧贴外墙角落，中央完全留白供用户自由造景）
    var shrubMat1 = new THREE.MeshStandardMaterial({ color: "#4D6D56", roughness: 0.9 });
    var shrubMat2 = new THREE.MeshStandardMaterial({ color: "#5E8064", roughness: 0.88 });
    var corners = [
      { x: -19.6, z: -9.3, s: 1.0 },
      { x: -19.5, z: 7.3, s: 0.92 },
      { x: -11.6, z: -9.4, s: 0.85 },
      { x: -11.6, z: 7.4, s: 0.88 }
    ];
    for (var c = 0; c < corners.length; c++) {
      var co = corners[c];
      var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 * co.s, 0), mats.stoneDark);
      rock.scale.set(1.2, 0.82, 0.95);
      rock.position.set(co.x, 0.34, co.z);
      rock.castShadow = true;
      rock.receiveShadow = true;
      root.add(rock);

      var bushA = new THREE.Mesh(new THREE.SphereGeometry(0.38 * co.s, 10, 8), shrubMat1);
      bushA.scale.set(1.25, 0.72, 1.1);
      bushA.position.set(co.x + (co.x < -15 ? 0.55 : -0.55), 0.32, co.z + (co.z < 0 ? 0.38 : -0.38));
      bushA.castShadow = true;
      root.add(bushA);

      var bushB = new THREE.Mesh(new THREE.SphereGeometry(0.28 * co.s, 9, 7), shrubMat2);
      bushB.scale.set(1.15, 0.76, 1.15);
      bushB.position.set(co.x + (co.x < -15 ? 0.25 : -0.25), 0.28, co.z + (co.z < 0 ? 0.72 : -0.72));
      bushB.castShadow = true;
      root.add(bushB);
    }

    return {
      root: root,
      meadowMesh: meadowMesh,
      placeableMeshes: placeableMeshes,
      bounds: { minX: -20.2, maxX: -11.0, minZ: -9.9, maxZ: 7.9, floorY: 0.14 }
    };
  }

  CW.WestGardenZone = {
    version: "1.0.0",
    build: buildWestGardenZone
  };
})(typeof window !== "undefined" ? window : globalThis);

