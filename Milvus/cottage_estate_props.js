/**
 * Milvus/cottage_estate_props.js (v1.0)
 * 「广陵王府 · 门前 Q 版束冠汉服祈福石雕 + 二层滚轮双层汉服霓裳衣架」
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.EstateProps
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var WARDROBE_STORAGE_KEY = "milvus_cottage_wardrobe_v1";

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
   * 模块一：门前 Q 版束冠汉服祈福石雕（左尊素白汉白玉 + 右尊鎏金黄玉举星，对标图 1）
   * ========================================================================== */
  var BLESSINGS = [
    "白玉石雕挥了挥广袖：今日广陵晴好，万事顺遂",
    "金玉举星石雕祈福：紫微星辉照拂，平安喜乐",
    "石雕轻晃小高冠：愿君长乐未央，岁岁常安",
    "门前玉雕递来朱红封书：今日宜烹茶、宜赏梅、宜听风",
    "举星玉雕眨了眨眼：吉星高照，府中诸事皆成"
  ];

  function buildPuffyStar(mat) {
    var starGrp = new THREE.Group();
    var core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat);
    core.scale.set(1.0, 1.0, 0.56);
    starGrp.add(core);
    for (var i = 0; i < 5; i++) {
      var ang = (i / 5) * Math.PI * 2 + Math.PI / 2;
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.19, 7), mat);
      tip.scale.set(1.0, 1.0, 0.56);
      tip.position.set(Math.cos(ang) * 0.125, Math.sin(ang) * 0.125, 0);
      tip.rotation.z = ang - Math.PI / 2;
      tip.castShadow = true;
      starGrp.add(tip);
    }
    return starGrp;
  }

  function buildSingleStatue(spec) {
    var root = new THREE.Group();
    var bodyMat = new THREE.MeshStandardMaterial({
      color: spec.stoneHex,
      roughness: spec.roughness || 0.56,
      metalness: spec.metalness || 0.08
    });
    var trimMat = new THREE.MeshStandardMaterial({
      color: spec.trimHex,
      roughness: 0.48,
      metalness: 0.16
    });
    var redPacketMat = new THREE.MeshStandardMaterial({ color: "#B83B3A", roughness: 0.48 });
    var eyeMat = new THREE.MeshStandardMaterial({ color: "#28221F", roughness: 0.35 });

    // 1. 棋子圆石双层底座
    var baseBot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.09, 18), trimMat);
    baseBot.position.y = 0.045;
    baseBot.castShadow = true; baseBot.receiveShadow = true;
    var baseTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.07, 18), bodyMat);
    baseTop.position.y = 0.12;
    baseTop.castShadow = true;
    root.add(baseBot, baseTop);

    // 可弹跳摇摆的雕像本体枢轴
    var figPivot = new THREE.Group();
    figPivot.position.y = 0.15;
    root.add(figPivot);

    // 2. 交领汉服袍身 + 束腰玉带
    var robe = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.215, 0.48, 14), bodyMat);
    robe.position.y = 0.24;
    robe.castShadow = true;
    figPivot.add(robe);

    // 立体斜交领条与束腰玉带
    var collarL = addBox(figPivot, 0.036, 0.24, 0.04, -0.04, 0.34, 0.145, trimMat);
    collarL.rotation.z = -0.38;
    var collarR = addBox(figPivot, 0.036, 0.24, 0.04, 0.04, 0.34, 0.145, trimMat);
    collarR.rotation.z = 0.38;
    var belt = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.022, 6, 16), trimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.24;
    figPivot.add(belt);
    addBox(figPivot, 0.055, 0.055, 0.03, 0, 0.24, 0.178, trimMat);

    // 3. 张开双臂大广袖 + 袖口朱红封书/锦囊
    [-1, 1].forEach(function (side) {
      var sleeveGrp = new THREE.Group();
      sleeveGrp.position.set(side * 0.16, 0.38, 0.02);
      sleeveGrp.rotation.z = side * 0.42;
      var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.125, 0.28, 10), bodyMat);
      sleeve.rotation.z = -side * Math.PI / 2;
      sleeve.position.set(side * 0.12, -0.02, 0);
      sleeve.castShadow = true;
      sleeveGrp.add(sleeve);

      // 手捧朱红封书/锦囊
      var packet = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.035), redPacketMat);
      packet.position.set(side * 0.27, 0.02, 0.03);
      packet.rotation.z = side * -0.25;
      packet.castShadow = true;
      sleeveGrp.add(packet);
      figPivot.add(sleeveGrp);
    });

    // 4. 软萌圆头 + 左右垂鬓长发 + 乌黑豆豆眼 + 东汉小高冠
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 12), bodyMat);
    head.scale.set(1.04, 0.94, 0.98);
    head.position.set(0, 0.65, 0.01);
    head.castShadow = true;
    figPivot.add(head);

    // 后脑蓬松束发与两侧垂鬓
    var hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.212, 14, 10), bodyMat);
    hairBack.position.set(0, 0.67, -0.03);
    figPivot.add(hairBack);
    [-1, 1].forEach(function (side) {
      var lock = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.014, 0.24, 7), bodyMat);
      lock.position.set(side * 0.175, 0.56, 0.11);
      lock.rotation.z = side * 0.18;
      figPivot.add(lock);
      // 豆豆眼
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeMat);
      eye.scale.set(0.85, 1.25, 0.6);
      eye.position.set(side * 0.068, 0.64, 0.196);
      figPivot.add(eye);
    });

    // 束发小高冠 + 横簪
    var crown = addBox(figPivot, 0.12, 0.14, 0.11, 0, 0.89, -0.01, trimMat);
    var pin = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6), trimMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, 0.89, -0.01);
    figPivot.add(crown, pin);

    // 5. 若带举星款：左侧高举蓬松立体五角金星（精准对标图 1 下尊）
    var heldStar = null;
    if (spec.withStar) {
      var starMat = new THREE.MeshStandardMaterial({
        color: "#F6DC78",
        emissive: new THREE.Color("#C99624"),
        emissiveIntensity: 0.22,
        roughness: 0.36,
        metalness: 0.28
      });
      heldStar = buildPuffyStar(starMat);
      heldStar.position.set(-0.46, 0.68, 0.08);
      heldStar.rotation.z = 0.24;
      figPivot.add(heldStar);
    }

    // 6. 祈福头顶闪烁金星粒子池（点击时浮升消散）
    var sparkles = [];
    var spGeo = new THREE.OctahedronGeometry(0.032, 0);
    for (var s = 0; s < 6; s++) {
      var sp = new THREE.Mesh(
        spGeo,
        new THREE.MeshBasicMaterial({ color: "#FFE57E", transparent: true, opacity: 0 })
      );
      sp.position.set(0, 1.05, 0);
      root.add(sp);
      sparkles.push({
        mesh: sp,
        ang: (s / 6) * Math.PI * 2,
        rad: 0.14 + (s % 2) * 0.09,
        age: 99
      });
    }

    return {
      root: root,
      figPivot: figPivot,
      heldStar: heldStar,
      sparkles: sparkles,
      name: spec.name,
      bounceY: 0,
      bounceVel: 0,
      wiggle: 0
    };
  }

  function buildGateStatues(manorRoot, opts) {
    opts = opts || {};
    var interactiveMeshes = [];
    var statues = [];
    var baseY = typeof opts.baseY === "number" ? opts.baseY : 0.02;

    var specs = [
      {
        name: "白玉祈福石雕",
        pos: [-2.18, baseY, 3.62],
        rotY: 0.14,
        stoneHex: "#ECEAE3",
        trimHex: "#CFCBC0",
        roughness: 0.54,
        metalness: 0.06,
        withStar: false
      },
      {
        name: "金玉举星石雕",
        pos: [2.18, baseY, 3.62],
        rotY: -0.14,
        stoneHex: "#E8CB74",
        trimHex: "#C9A147",
        roughness: 0.42,
        metalness: 0.22,
        withStar: true
      }
    ];

    specs.forEach(function (sp, idx) {
      var st = buildSingleStatue(sp);
      st.root.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      st.root.rotation.y = sp.rotY;
      manorRoot.add(st.root);
      st.root.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = "gate_statue";
          ch.userData.statueIndex = idx;
          interactiveMeshes.push(ch);
        }
      });
      statues.push(st);
    });

    var blessCursor = 0;
    function tapStatue(idx) {
      var st = statues[idx];
      if (!st) return null;
      st.bounceVel = 2.6;
      st.wiggle = 1.0;
      for (var i = 0; i < st.sparkles.length; i++) {
        st.sparkles[i].age = -i * 0.06;
      }
      triggerHaptic(14);
      var msg = BLESSINGS[blessCursor % BLESSINGS.length];
      blessCursor++;
      return { name: st.name, message: msg };
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      for (var i = 0; i < statues.length; i++) {
        var st = statues[i];
        // 阻尼弹簧小跳
        if (st.bounceY > 0.0005 || Math.abs(st.bounceVel) > 0.005) {
          st.bounceVel -= 14.5 * step;
          st.bounceY += st.bounceVel * step;
          if (st.bounceY <= 0) {
            st.bounceY = 0;
            st.bounceVel = Math.abs(st.bounceVel) > 0.35 ? -st.bounceVel * 0.32 : 0;
          }
          st.figPivot.position.y = 0.15 + st.bounceY;
        }
        // 左右欢快微晃
        if (st.wiggle > 0.002) {
          st.wiggle = Math.max(0, st.wiggle - step * 1.15);
          st.figPivot.rotation.z = Math.sin(t * 20) * 0.11 * st.wiggle;
        } else {
          st.figPivot.rotation.z = 0;
        }
        // 举星轻轻悬浮微旋
        if (st.heldStar) {
          st.heldStar.rotation.z = 0.24 + Math.sin(t * 2.2) * 0.08;
        }
        // 头顶祈福金星浮升
        for (var s = 0; s < st.sparkles.length; s++) {
          var sp = st.sparkles[s];
          if (sp.age < 1.35) {
            sp.age += step;
            if (sp.age < 0) { sp.mesh.material.opacity = 0; continue; }
            var p = sp.age / 1.35;
            sp.mesh.position.set(
              Math.cos(sp.ang + p * 2.2) * sp.rad,
              1.04 + p * 0.45,
              Math.sin(sp.ang + p * 2.2) * sp.rad
            );
            sp.mesh.rotation.y += step * 4;
            sp.mesh.material.opacity = Math.sin(p * Math.PI) * 0.92;
          } else {
            sp.mesh.material.opacity = 0;
          }
        }
      }
    }

    return {
      statues: statues,
      interactiveMeshes: interactiveMeshes,
      tapStatue: tapStatue,
      update: update,
      getStats: function () {
        return {
          statueCount: statues.length,
          statue0BounceY: statues[0].bounceY,
          statue1HasStar: !!statues[1].heldStar
        };
      }
    };
  }

  /* ==========================================================================
   * 模块二：二层滚轮双层汉服霓裳衣架（4 套东汉华服点击换挂 + 翘头绣履 + 玉佩，对标图 2）
   * ========================================================================== */
  var OUTFITS = [
    { id: "moon_white",  name: "月华素白深衣", robe: "#F1F3F7", trim: "#8DAAC2", ribbon: "#B59AC8" },
    { id: "crimson_han", name: "广陵朱雀王服", robe: "#B24040", trim: "#DFB864", ribbon: "#E6C77E" },
    { id: "bamboo_cyan", name: "松烟竹韵曲裾", robe: "#4D7469", trim: "#EAE2D2", ribbon: "#9EBFA8" },
    { id: "cloud_lilac", name: "云霞藕荷襦裙", robe: "#B69CC9", trim: "#F2ECF7", ribbon: "#E2A6B8" }
  ];

  function buildWardrobeRack(floor2Group, opts) {
    opts = opts || {};
    var root = new THREE.Group();
    var pos = opts.position || [1.48, 0.26, -1.64];
    root.position.set(pos[0], pos[1], pos[2]);
    root.rotation.y = typeof opts.rotY === "number" ? opts.rotY : -0.58;
    floor2Group.add(root);

    var woodMat = new THREE.MeshStandardMaterial({ color: "#6E503B", roughness: 0.64 });
    var trayMat = new THREE.MeshStandardMaterial({ color: "#DFD7CA", roughness: 0.68 });
    var wheelMat = new THREE.MeshStandardMaterial({ color: "#4C5C6E", roughness: 0.42, metalness: 0.35 });
    var goldMat = new THREE.MeshStandardMaterial({ color: "#DCBA64", roughness: 0.28, metalness: 0.72 });
    var shoeMat = new THREE.MeshStandardMaterial({ color: "#F6F3ED", roughness: 0.65 });

    // 1. 底部托盘 + 4 只小滚轮
    addBox(root, 0.56, 0.036, 0.3, 0, 0.095, 0, trayMat);
    addBox(root, 0.58, 0.022, 0.02, 0, 0.115, 0.145, woodMat);
    addBox(root, 0.58, 0.022, 0.02, 0, 0.115, -0.145, woodMat);
    [[-0.22, 0.12], [0.22, 0.12], [-0.22, -0.12], [0.22, -0.12]].forEach(function (wp) {
      var wh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.024, 12), wheelMat);
      wh.rotation.x = Math.PI / 2;
      wh.position.set(wp[0], 0.046, wp[1]);
      root.add(wh);
      var axle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.032, 8), goldMat);
      axle.rotation.x = Math.PI / 2;
      axle.position.set(wp[0], 0.046, wp[1]);
      root.add(axle);
    });

    // 托盘内一对洁白翘头绣花汉履（对标图 2 底层）
    [-0.085, 0.085].forEach(function (sx) {
      var shoe = new THREE.Group();
      shoe.position.set(sx, 0.132, 0.02);
      var body = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 7), shoeMat);
      body.scale.set(0.82, 0.62, 1.55);
      var toe = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 6), shoeMat);
      toe.position.set(0, 0.02, 0.058);
      toe.rotation.x = 0.55;
      shoe.add(body, toe);
      root.add(shoe);
    });

    // 2. 前低后高双层红木支架
    // 后侧高衣架立柱与宽横杆（挂汉服）
    addBox(root, 0.028, 0.88, 0.028, -0.22, 0.54, -0.08, woodMat);
    addBox(root, 0.028, 0.88, 0.028, 0.22, 0.54, -0.08, woodMat);
    var highBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.64, 8), woodMat);
    highBar.rotation.z = Math.PI / 2;
    highBar.position.set(0, 0.96, -0.08);
    root.add(highBar);

    // 前侧低横杆（搭丝带与玉佩）
    addBox(root, 0.024, 0.44, 0.024, -0.22, 0.32, 0.1, woodMat);
    addBox(root, 0.024, 0.44, 0.024, 0.22, 0.32, 0.1, woodMat);
    var lowBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.48, 8), woodMat);
    lowBar.rotation.z = Math.PI / 2;
    lowBar.position.set(0, 0.53, 0.1);
    root.add(lowBar);

    // 3. 立体广袖交领汉服深衣（挂于后高横杆，可受风轻摆与换色）
    var outfitIdx = 0;
    try {
      if (global.localStorage) {
        var saved = parseInt(global.localStorage.getItem(WARDROBE_STORAGE_KEY), 10);
        if (!isNaN(saved) && saved >= 0 && saved < OUTFITS.length) outfitIdx = saved;
      }
    } catch (_) {}

    var curOutfit = OUTFITS[outfitIdx];
    var robeMat = new THREE.MeshStandardMaterial({ color: curOutfit.robe, roughness: 0.78, side: THREE.DoubleSide });
    var robeTrimMat = new THREE.MeshStandardMaterial({ color: curOutfit.trim, roughness: 0.62 });
    var ribbonMat = new THREE.MeshStandardMaterial({ color: curOutfit.ribbon, roughness: 0.66, side: THREE.DoubleSide });

    var garmentPivot = new THREE.Group();
    garmentPivot.position.set(0, 0.955, -0.08);
    root.add(garmentPivot);

    // 主袍身
    var torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.56, 0.065), robeMat);
    torso.position.set(0, -0.3, 0);
    torso.castShadow = true;
    // 左右垂落宽大广袖
    var sleeveL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.055), robeMat);
    sleeveL.position.set(-0.2, -0.17, 0);
    sleeveL.rotation.z = -0.08;
    var sleeveR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.055), robeMat);
    sleeveR.position.set(0.2, -0.17, 0);
    sleeveR.rotation.z = 0.08;
    // 交领与袖口镶边
    var lapelL = addBox(garmentPivot, 0.032, 0.28, 0.072, -0.04, -0.16, 0, robeTrimMat);
    lapelL.rotation.z = -0.22;
    var lapelR = addBox(garmentPivot, 0.032, 0.28, 0.072, 0.04, -0.16, 0, robeTrimMat);
    lapelR.rotation.z = 0.22;
    addBox(garmentPivot, 0.025, 0.31, 0.062, -0.265, -0.17, 0, robeTrimMat);
    addBox(garmentPivot, 0.025, 0.31, 0.062, 0.265, -0.17, 0, robeTrimMat);
    garmentPivot.add(torso, sleeveL, sleeveR);

    // 前低杆垂挂飘带 + 玉环流苏香佩
    var pendantPivot = new THREE.Group();
    pendantPivot.position.set(0.08, 0.525, 0.1);
    root.add(pendantPivot);
    var pCord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 6), goldMat);
    pCord.position.y = -0.05;
    var jadeRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 16), new THREE.MeshStandardMaterial({ color: "#E6DFBD", roughness: 0.28 }));
    jadeRing.position.y = -0.12;
    var tassel = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.085, 6), goldMat);
    tassel.position.y = -0.2;
    pendantPivot.add(pCord, jadeRing, tassel);

    // 两条垂落丝带
    [-0.1, -0.06].forEach(function (rx, idx) {
      var rib = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.22 + idx * 0.04, 0.012), ribbonMat);
      rib.position.set(rx, 0.42 - idx * 0.02, 0.105);
      root.add(rib);
    });

    var interactiveMeshes = [];
    root.traverse(function (ch) {
      if (ch.isMesh) {
        ch.userData.manorAction = "wardrobe_rack";
        interactiveMeshes.push(ch);
      }
    });

    var swayBoost = 0;

    function cycleOutfit() {
      outfitIdx = (outfitIdx + 1) % OUTFITS.length;
      var next = OUTFITS[outfitIdx];
      robeMat.color.set(next.robe);
      robeTrimMat.color.set(next.trim);
      ribbonMat.color.set(next.ribbon);
      swayBoost = 1.0;
      triggerHaptic(12);
      try {
        if (global.localStorage) {
          global.localStorage.setItem(WARDROBE_STORAGE_KEY, String(outfitIdx));
        }
      } catch (_) {}
      return {
        outfitIndex: outfitIdx,
        outfitName: next.name,
        message: "轻拂霓裳衣架，换挂「" + next.name + "」"
      };
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      swayBoost = Math.max(0, swayBoost - step * 0.9);
      var amp = 0.022 + swayBoost * 0.14;
      garmentPivot.rotation.x = Math.sin(t * 3.4) * amp;
      pendantPivot.rotation.z = Math.sin(t * 4.2 + 0.6) * (amp * 1.45);
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      cycleOutfit: cycleOutfit,
      update: update,
      getStats: function () {
        return {
          outfitIndex: outfitIdx,
          outfitName: OUTFITS[outfitIdx].name,
          swayBoost: swayBoost,
          garmentRotX: garmentPivot.rotation.x
        };
      }
    };
  }

  CW.EstateProps = {
    buildGateStatues: buildGateStatues,
    buildWardrobeRack: buildWardrobeRack,
    OUTFITS: OUTFITS
  };
})(typeof window !== "undefined" ? window : globalThis);

