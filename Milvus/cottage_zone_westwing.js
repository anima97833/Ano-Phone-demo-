/**
 * Milvus/cottage_zone_westwing.js (v1.0)
 * 「广陵王府 · 区块五：西厢 · 霓裳寝殿」
 * 包含：
 *   1. 西厢敞廊殿宇 + 可平滑掀顶黛瓦屋面 + 青石连廊小径
 *   2. 云贝双人榻（三瓣云贝靠背 + 暖杏条纹软垫 + 嫩绿方枕与粉红五角海星枕，点击弹簧压陷回弹）
 *   3. 步入式大衣帽间（顶天立地开放式原木多宝衣橱 + 6 件多色立体汉服 + 锦盒绣履 + 落地穿衣镜，点击切三档橱灯并拂袖齐摆）
 *   4. 杠铃架 · 慵驰（波浪弯梁铁架 + 青蓝重磅杠铃片 + 淡紫擦汗帕 + 深棕卧推凳卷白毛巾，点击触发 3 组卧推举重动效）
 *   5. 冰镇鲜鱼箱（拼木贝壳徽章箱 + 半掀箱盖 + 18 枚 InstancedMesh 晶莹碎冰 + 3 条活蹦乱跳粉红鲜鱼 + 冰雾寒气）
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.WestWingZone
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 6421) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function createStripedCushionTexture() {
    var c = makeCanvas(256, 128);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#F0E2BE";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "rgba(196, 168, 120, 0.34)";
    for (var y = 0; y < 128; y += 18) {
      ctx.fillRect(0, y, 256, 7);
    }
    // 中央双人坐垫分缝线
    ctx.strokeStyle = "rgba(130, 108, 86, 0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 128); ctx.stroke();
    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildPuffyStarPillow(mat) {
    var g = new THREE.Group();
    var core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat);
    core.scale.set(1.0, 1.0, 0.45);
    g.add(core);
    for (var i = 0; i < 5; i++) {
      var ang = (i / 5) * Math.PI * 2 + Math.PI / 2;
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.18, 7), mat);
      tip.scale.set(1.0, 1.0, 0.46);
      tip.position.set(Math.cos(ang) * 0.115, Math.sin(ang) * 0.115, 0);
      tip.rotation.z = ang - Math.PI / 2;
      g.add(tip);
    }
    return g;
  }

  function buildWestWingZone(parent, palette, opts) {
    opts = opts || {};
    var M = CW.Materials;
    var addBox = M ? M.addBox : function (p, w, h, d, x, y, z, mat) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      p.add(m);
      return m;
    };
    var mats = palette && palette.mats ? palette.mats : {
      stone: new THREE.MeshStandardMaterial({ color: "#B8B2A6", roughness: 0.88 }),
      stoneDark: new THREE.MeshStandardMaterial({ color: "#8E8A82", roughness: 0.9 }),
      floor: new THREE.MeshStandardMaterial({ color: "#C69B6D", roughness: 0.72 }),
      plaster: new THREE.MeshStandardMaterial({ color: "#EFE8DA", roughness: 0.88 }),
      timber: new THREE.MeshStandardMaterial({ color: "#5E402E", roughness: 0.72 }),
      crimsonCol: new THREE.MeshStandardMaterial({ color: "#8C332C", roughness: 0.56 }),
      windowPaper: new THREE.MeshStandardMaterial({ color: "#FFF6E3", emissive: "#FFD08A", emissiveIntensity: 0.35 }),
      lanternGlow: new THREE.MeshStandardMaterial({ color: "#FFE8BA", emissive: "#FFA942", emissiveIntensity: 1.0 }),
      goldTrim: new THREE.MeshStandardMaterial({ color: "#D6AE52", roughness: 0.28, metalness: 0.75 }),
      roofBase: new THREE.MeshStandardMaterial({ color: "#36414F", roughness: 0.78 })
    };
    var rand = createRng(6429);

    var root = new THREE.Group();
    var pos = opts.position || [-7.2, 0.14, -6.2];
    root.position.set(pos[0], pos[1], pos[2]);
    parent.add(root);

    var interactiveMeshes = [];
    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.westAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) ch.userData[k] = extra[k];
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    /* ========================================================================
     * 1. 西厢殿宇基座、暖木地板、粉墙花窗、朱漆柱与可掀黛瓦屋顶
     * ======================================================================== */
    var BASE_H = 0.28;
    var FLOOR_Y = BASE_H + 0.04;
    addBox(root, 5.2, BASE_H, 4.8, 0, BASE_H * 0.5, 0, mats.stone);
    addBox(root, 4.9, 0.08, 4.4, 0, BASE_H, 0, mats.floor);
    // 南侧双级登殿青石阶
    addBox(root, 2.1, 0.14, 0.38, 0, 0.07, 2.58, mats.stone);
    addBox(root, 1.9, 0.24, 0.32, 0, 0.12, 2.38, mats.stone);
    // 连接主楼的青石小径
    addBox(root, 1.5, 0.05, 1.1, 3.25, 0.025, 1.2, mats.stoneDark);

    // 北后墙 + 西侧墙（留南侧敞廊与东侧通透赏室视野）
    addBox(root, 4.9, 2.55, 0.2, 0, FLOOR_Y + 1.275, -2.18, mats.plaster);
    addBox(root, 0.2, 2.55, 4.4, -2.42, FLOOR_Y + 1.275, 0, mats.plaster);
    // 后墙透光圆花窗
    var backWinRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.042, 8, 24), mats.timber);
    backWinRing.position.set(0, FLOOR_Y + 1.56, -2.06);
    var backWinPane = new THREE.Mesh(new THREE.CircleGeometry(0.44, 22), mats.windowPaper);
    backWinPane.position.set(0, FLOOR_Y + 1.56, -2.07);
    root.add(backWinRing, backWinPane);

    // 六根朱漆圆柱与顶枋
    [[-2.38, -2.12], [2.38, -2.12], [-2.38, 2.08], [-1.05, 2.08], [1.05, 2.08], [2.38, 2.08]].forEach(function (cp) {
      var col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.58, 10), mats.crimsonCol);
      col.position.set(cp[0], FLOOR_Y + 1.29, cp[1]);
      col.castShadow = true;
      root.add(col);
    });
    addBox(root, 5.05, 0.14, 0.16, 0, FLOOR_Y + 2.58, 2.08, mats.crimsonCol);
    addBox(root, 5.05, 0.14, 0.16, 0, FLOOR_Y + 2.58, -2.12, mats.timber);

    // 檐下暖光宫灯
    var eaveLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.24, 6), mats.lanternGlow);
    eaveLamp.position.set(0, FLOOR_Y + 2.26, 2.18);
    root.add(eaveLamp);

    // 可平滑掀开的黛瓦歇山屋顶组
    var roofGroup = new THREE.Group();
    roofGroup.position.set(0, FLOOR_Y + 2.66, 0);
    root.add(roofGroup);
    if (M && typeof M.buildPitchedTiledRoof === "function" && palette) {
      M.buildPitchedTiledRoof(roofGroup, { width: 5.5, depth: 4.9, pitch: 0.32, seed: 6433 }, palette);
    } else {
      addBox(roofGroup, 5.5, 0.25, 4.9, 0, 0.15, 0, mats.roofBase);
    }

    var roofVisible = true;
    function setRoofVisible(vis) {
      roofVisible = !!vis;
      roofGroup.visible = roofVisible;
    }

    /* ========================================================================
     * 2. 云贝双人榻（对标图 2：三瓣云贝靠背 + 暖杏条纹垫 + 嫩绿方枕与粉红海星枕）
     * ======================================================================== */
    var sofaGroup = new THREE.Group();
    sofaGroup.position.set(0.15, FLOOR_Y, -1.25);
    root.add(sofaGroup);

    var shellCreamMat = new THREE.MeshStandardMaterial({ color: "#F6F1E6", roughness: 0.62 });
    var trimLilacMat = new THREE.MeshStandardMaterial({ color: "#9C9EC6", roughness: 0.56 });
    var stripTex = createStripedCushionTexture();
    var seatMat = new THREE.MeshStandardMaterial({
      color: stripTex ? "#FFFFFF" : "#EFE0BC",
      map: stripTex || null,
      roughness: 0.82
    });

    // 榻前柔雾藕荷圆毯
    var sofaRug = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.2, 0.014, 32),
      new THREE.MeshStandardMaterial({ color: "#C6B8D6", roughness: 0.94 })
    );
    sofaRug.position.set(0, 0.008, 0.35);
    sofaGroup.add(sofaRug);

    // 蓝紫雕花底座裙脚与四足
    addBox(sofaGroup, 1.72, 0.16, 0.82, 0, 0.18, 0, trimLilacMat);
    [[-0.78, -0.34], [0.78, -0.34], [-0.78, 0.34], [0.78, 0.34]].forEach(function (lp) {
      var foot = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.12, 8), trimLilacMat);
      foot.position.set(lp[0], 0.06, lp[1]);
      sofaGroup.add(foot);
    });

    // 左右卷形优雅扶手
    [-0.84, 0.84].forEach(function (ax) {
      var armBase = addBox(sofaGroup, 0.18, 0.36, 0.82, ax, 0.36, 0, shellCreamMat);
      var armRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.84, 12), shellCreamMat);
      armRoll.rotation.x = Math.PI / 2;
      armRoll.position.set(ax * 1.03, 0.54, 0);
      var armTrim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.018, 6, 16), trimLilacMat);
      armTrim.position.set(ax * 1.03, 0.54, 0.42);
      sofaGroup.add(armBase, armRoll, armTrim);
    });

    // 三瓣云贝形靠背（中间高、两侧微低，带浅蓝紫包边）
    [
      { x: 0,     y: 0.66, sx: 0.48, sy: 0.52 },
      { x: -0.48, y: 0.56, sx: 0.38, sy: 0.40 },
      { x: 0.48,  y: 0.56, sx: 0.38, sy: 0.40 }
    ].forEach(function (lobe) {
      var backLobe = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), shellCreamMat);
      backLobe.scale.set(lobe.sx, lobe.sy, 0.11);
      backLobe.position.set(lobe.x, lobe.y, -0.34);
      var backEdge = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), trimLilacMat);
      backEdge.scale.set(lobe.sx + 0.03, lobe.sy + 0.03, 0.09);
      backEdge.position.set(lobe.x, lobe.y, -0.37);
      sofaGroup.add(backEdge, backLobe);
    });

    // 可按压弹簧回弹的坐垫与双抱枕总枢轴
    var sofaSoftPivot = new THREE.Group();
    sofaSoftPivot.position.set(0, 0.26, 0.04);
    sofaGroup.add(sofaSoftPivot);

    var seatCushion = addBox(sofaSoftPivot, 1.52, 0.18, 0.74, 0, 0.09, 0, seatMat);
    // 嫩绿方形拉扣抱枕（左）
    var greenPillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.34, 0.13),
      new THREE.MeshStandardMaterial({ color: "#B8DC9E", roughness: 0.88 })
    );
    greenPillow.position.set(-0.34, 0.32, -0.14);
    greenPillow.rotation.set(-0.26, 0.18, 0.08);
    // 粉红五角海星抱枕（右）
    var starPillow = buildPuffyStarPillow(new THREE.MeshStandardMaterial({ color: "#F4B0C2", roughness: 0.85 }));
    starPillow.position.set(0.14, 0.30, -0.06);
    starPillow.rotation.set(-0.32, -0.22, -0.14);
    sofaSoftPivot.add(seatCushion, greenPillow, starPillow);

    tag(sofaGroup, "west_sofa");
    var sofaSpring = { comp: 0, vel: 0 };

    /* ========================================================================
     * 3. 步入式大衣帽间（西墙：顶天立地开放式原木多宝衣橱 + 6 件汉服 + 落地穿衣镜）
     * ======================================================================== */
    var closetGroup = new THREE.Group();
    closetGroup.position.set(-2.06, FLOOR_Y, 0.05);
    closetGroup.rotation.y = Math.PI / 2; // 贴西墙朝向 +X
    root.add(closetGroup);

    var oakMat = new THREE.MeshStandardMaterial({ color: "#B88C62", roughness: 0.66 });
    var oakDark = new THREE.MeshStandardMaterial({ color: "#8B6342", roughness: 0.72 });
    var cW = 2.35, cH = 1.96, cD = 0.46;
    // 框架与背板、三层隔板
    addBox(closetGroup, cW, cH, 0.04, 0, cH * 0.5, -cD * 0.5, oakDark);
    addBox(closetGroup, 0.05, cH, cD, -cW * 0.5, cH * 0.5, 0, oakMat);
    addBox(closetGroup, 0.05, cH, cD, cW * 0.5, cH * 0.5, 0, oakMat);
    addBox(closetGroup, 0.04, cH, cD, 0.42, cH * 0.5, 0, oakMat);
    addBox(closetGroup, cW + 0.06, 0.05, cD + 0.04, 0, cH, 0, oakMat);
    addBox(closetGroup, cW + 0.04, 0.05, cD, 0, 0.025, 0, oakMat);
    addBox(closetGroup, 1.56, 0.04, cD - 0.04, -0.38, 0.62, 0, oakMat);
    addBox(closetGroup, 0.76, 0.04, cD - 0.04, 0.8, 0.52, 0, oakMat);
    addBox(closetGroup, 0.76, 0.04, cD - 0.04, 0.8, 1.05, 0, oakMat);
    addBox(closetGroup, 0.76, 0.04, cD - 0.04, 0.8, 1.52, 0, oakMat);

    // 上层挂衣铜杆 + 6 件多色立体广袖汉服
    var rail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.54, 8), mats.goldTrim);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(-0.38, 1.72, 0.02);
    closetGroup.add(rail);

    var robeColors = ["#F2F4F8", "#B84444", "#4E786C", "#B69AC8", "#ECCE78", "#354B6B"];
    var hangingRobes = [];
    for (var ri = 0; ri < 6; ri++) {
      var rPivot = new THREE.Group();
      rPivot.position.set(-1.0 + ri * 0.245, 1.71, 0.02);
      var rMat = new THREE.MeshStandardMaterial({ color: robeColors[ri], roughness: 0.76 });
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.86, 0.28), rMat);
      body.position.y = -0.45;
      body.castShadow = true;
      var collar = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.3), mats.goldTrim);
      collar.position.y = -0.08;
      rPivot.add(body, collar);
      closetGroup.add(rPivot);
      hangingRobes.push(rPivot);
    }

    // 下层陈列：丝绸叠衣、朱漆锦盒、3 对绣花鞋履
    var boxColors = ["#9C3B34", "#D8B67A", "#688E84"];
    for (var bx = 0; bx < 3; bx++) {
      addBox(closetGroup, 0.24, 0.14, 0.24, -0.88 + bx * 0.45, 0.12, 0.04, new THREE.MeshStandardMaterial({ color: boxColors[bx], roughness: 0.55 }));
      addBox(closetGroup, 0.34, 0.11, 0.26, 0.8, 0.6 + bx * 0.5, 0.02, new THREE.MeshStandardMaterial({ color: robeColors[(bx + 2) % 6], roughness: 0.82 }));
    }

    // 旁立全身鎏金落地穿衣镜（置于衣橱南侧）
    var standMirror = new THREE.Group();
    standMirror.position.set(-1.55, 0.0, 0.45);
    standMirror.rotation.y = 0.45;
    var mFrame = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.38, 0.04), mats.goldTrim);
    mFrame.position.y = 0.74;
    var mGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.41, 1.28),
      new THREE.MeshStandardMaterial({ color: "#DCE8F4", roughness: 0.08, metalness: 0.88 })
    );
    mGlass.position.set(0, 0.74, 0.024);
    standMirror.add(mFrame, mGlass);
    closetGroup.add(standMirror);

    // 橱顶暖光灯带
    var closetLight = new THREE.PointLight("#FFCA7A", 0.9, 3.8, 1.8);
    closetLight.position.set(-0.2, 1.82, 0.28);
    closetGroup.add(closetLight);
    var closetLampMode = 1; // 1=暖金, 2=清月, 0=关
    var closetSwayBoost = 0;

    tag(closetGroup, "west_closet");

    /* ========================================================================
     * 4. 杠铃架 · 慵驰（对标图 1：波浪弯梁双柱架 + 青蓝杠铃片 + 紫帕 + 卧推凳）
     * ======================================================================== */
    var rackGroup = new THREE.Group();
    rackGroup.position.set(1.58, FLOOR_Y, -0.25);
    rackGroup.rotation.y = -0.45;
    root.add(rackGroup);

    var steelMat = new THREE.MeshStandardMaterial({ color: "#AAB2BC", roughness: 0.34, metalness: 0.68 });
    var plateBlueMat = new THREE.MeshStandardMaterial({ color: "#5788A8", roughness: 0.42, metalness: 0.25 });
    var benchMat = new THREE.MeshStandardMaterial({ color: "#7E5B48", roughness: 0.72 });
    var woodBarMat = new THREE.MeshStandardMaterial({ color: "#7A5438", roughness: 0.55 });
    var purpleTowelMat = new THREE.MeshStandardMaterial({ color: "#C29CE2", roughness: 0.86 });

    // 左右双柱铁架与弧形底座
    [-0.46, 0.46].forEach(function (sx) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.96, 8), steelMat);
      post.position.set(sx, 0.48, -0.18);
      var foot = addBox(rackGroup, 0.06, 0.045, 0.56, sx, 0.025, 0.02, steelMat);
      var brace = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 6), steelMat);
      brace.position.set(sx, 0.26, 0.04);
      brace.rotation.x = 0.65;
      // 承托卡钩
      addBox(rackGroup, 0.05, 0.03, 0.1, sx, 0.74, -0.12, steelMat);
      rackGroup.add(post, foot, brace);
    });
    // 顶部波浪弯梁横杆（CatmullRomCurve3 + TubeGeometry，精准复刻图 1）
    var waveCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.94, -0.18),
      new THREE.Vector3(-0.22, 1.06, -0.18),
      new THREE.Vector3(0.0,   0.92, -0.18),
      new THREE.Vector3(0.22,  1.06, -0.18),
      new THREE.Vector3(0.46,  0.94, -0.18)
    ]);
    var waveBeam = new THREE.Mesh(new THREE.TubeGeometry(waveCurve, 18, 0.022, 8, false), steelMat);
    rackGroup.add(waveBeam);

    // 可上下卧推举重的杠铃杆总枢轴
    var barbellRestY = 0.77;
    var barbellPivot = new THREE.Group();
    barbellPivot.position.set(0, barbellRestY, -0.12);
    rackGroup.add(barbellPivot);

    var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.42, 10), woodBarMat);
    bar.rotation.z = Math.PI / 2;
    barbellPivot.add(bar);
    // 左右各两片青蓝重磅杠铃片
    [-0.56, -0.62, 0.56, 0.62].forEach(function (px, idx) {
      var r = idx % 2 === 0 ? 0.19 : 0.145;
      var plate = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 18), plateBlueMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.x = px;
      plate.castShadow = true;
      barbellPivot.add(plate);
    });
    // 杆中央搭挂淡紫擦汗帕
    var sweatTowel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.055), purpleTowelMat);
    sweatTowel.position.set(0.06, -0.07, 0);
    barbellPivot.add(sweatTowel);

    // 深棕卧推长凳 + 凳尾素白卷毛巾
    addBox(rackGroup, 0.36, 0.065, 1.04, 0, 0.32, 0.24, benchMat);
    addBox(rackGroup, 0.05, 0.3, 0.05, 0, 0.15, 0.66, steelMat);
    addBox(rackGroup, 0.05, 0.3, 0.05, 0, 0.15, -0.18, steelMat);
    var rolledTowel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.22, 10), new THREE.MeshStandardMaterial({ color: "#F4EFE4", roughness: 0.9 }));
    rolledTowel.rotation.z = Math.PI / 2;
    rolledTowel.position.set(0, 0.39, 0.62);
    rackGroup.add(rolledTowel);

    tag(rackGroup, "west_barbell");
    var workout = { active: false, timer: 0, duration: 3.6 };

    /* ========================================================================
     * 5. 冰镇鲜鱼箱（对标图 3：木条贝壳箱 + 18 枚晶莹冰块 + 3 条活蹦乱跳粉红鲜鱼）
     * ======================================================================== */
    var fishBoxGroup = new THREE.Group();
    fishBoxGroup.position.set(1.42, FLOOR_Y, 1.38);
    fishBoxGroup.rotation.y = -0.35;
    root.add(fishBoxGroup);

    var crateWoodMat = new THREE.MeshStandardMaterial({ color: "#E2CE8C", roughness: 0.72 });
    var crateRimMat = new THREE.MeshStandardMaterial({ color: "#8E99B0", roughness: 0.48, metalness: 0.18 });
    var shellBadgeMat = new THREE.MeshStandardMaterial({ color: "#E6B8D6", roughness: 0.45 });
    var pinkFishMat = new THREE.MeshStandardMaterial({ color: "#E896A2", roughness: 0.34 });
    var iceMat = new THREE.MeshStandardMaterial({ color: "#DFF2FA", roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.86 });

    // 箱体与包边、正面粉紫贝壳徽章
    addBox(fishBoxGroup, 0.56, 0.32, 0.42, 0, 0.16, 0, crateWoodMat);
    addBox(fishBoxGroup, 0.6, 0.055, 0.46, 0, 0.32, 0, crateRimMat);
    var shellBadge = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), shellBadgeMat);
    shellBadge.scale.set(1.0, 0.9, 0.35);
    shellBadge.position.set(0, 0.16, 0.22);
    fishBoxGroup.add(shellBadge);

    // 半掀斜靠右侧的箱盖
    var lidPivot = new THREE.Group();
    lidPivot.position.set(0.3, 0.34, 0);
    lidPivot.rotation.z = -1.05;
    addBox(lidPivot, 0.56, 0.045, 0.44, 0.24, 0, 0, crateRimMat);
    fishBoxGroup.add(lidPivot);

    // 18 枚 InstancedMesh 晶莹碎冰块
    var ICE_COUNT = 18;
    var iceGeo = new THREE.BoxGeometry(0.09, 0.085, 0.09);
    var iceMesh = new THREE.InstancedMesh(iceGeo, iceMat, ICE_COUNT);
    var dummy = new THREE.Object3D();
    for (var ic = 0; ic < ICE_COUNT; ic++) {
      dummy.position.set((rand() - 0.5) * 0.44, 0.33 + rand() * 0.05, (rand() - 0.5) * 0.3);
      dummy.rotation.set(rand() * 0.8, rand() * 3.14, rand() * 0.8);
      var sc = 0.78 + rand() * 0.45;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      iceMesh.setMatrixAt(ic, dummy.matrix);
    }
    iceMesh.instanceMatrix.needsUpdate = true;
    fishBoxGroup.add(iceMesh);

    // 3 条探头粉红鲜鱼 + 1 条翘起分叉鱼尾（点击活蹦乱跳扑腾！）
    var fishList = [];
    [
      { x: -0.15, z: 0.04, rz: 0.48, ry: 0.2 },
      { x: -0.04, z: -0.08, rz: 0.35, ry: -0.3 },
      { x: 0.15,  z: 0.05, rz: -0.38, ry: 0.4 }
    ].forEach(function (fs, idx) {
      var fg = new THREE.Group();
      fg.position.set(fs.x, 0.36, fs.z);
      fg.rotation.set(0, fs.ry, fs.rz);
      var fBody = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), pinkFishMat);
      fBody.scale.set(0.68, 1.55, 0.55);
      fBody.position.y = 0.08;
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), new THREE.MeshBasicMaterial({ color: "#282224" }));
      eye.position.set(0.025, 0.13, 0.032);
      fg.add(fBody, eye);
      fishBoxGroup.add(fg);
      fishList.push({ group: fg, baseY: 0.36, baseRz: fs.rz, phase: idx * 2.1 });
    });

    // 10 枚冰凉寒气白雾粒子
    var frostWisps = [];
    var frostGeo = new THREE.SphereGeometry(0.04, 6, 5);
    for (var fw = 0; fw < 10; fw++) {
      var fm = new THREE.Mesh(
        frostGeo,
        new THREE.MeshBasicMaterial({ color: "#EAF7FF", transparent: true, opacity: 0.16, depthWrite: false })
      );
      fm.position.set((rand() - 0.5) * 0.42, 0.38, (rand() - 0.5) * 0.28);
      fishBoxGroup.add(fm);
      frostWisps.push({ mesh: fm, bx: fm.position.x, bz: fm.position.z, phase: rand(), speed: 0.35 + rand() * 0.25 });
    }

    tag(fishBoxGroup, "west_fishbox");
    var fishFlopUntil = 0;
    var simTime = 0;

    /* ========================================================================
     * 6. 统一交互分发与帧更新
     * ======================================================================== */
    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.westAction) return null;
      var act = hit.object.userData.westAction;
      if (act === "west_sofa") {
        sofaSpring.vel += 2.5;
        sofaSpring.comp = Math.min(0.32, sofaSpring.comp + 0.2);
        triggerHaptic(14);
        return { action: act, message: "倚入云贝双人榻，绿方枕与粉红海星软枕绵软回弹" };
      }
      if (act === "west_closet") {
        closetLampMode = (closetLampMode + 1) % 3;
        closetSwayBoost = 1.0;
        if (closetLampMode === 1) { closetLight.color.set("#FFCA7A"); closetLight.intensity = 0.95; }
        else if (closetLampMode === 2) { closetLight.color.set("#D8E8FF"); closetLight.intensity = 0.85; }
        else { closetLight.intensity = 0; }
        triggerHaptic(10);
        var modeNames = ["熄灭衣帽间橱灯", "点亮衣帽间暖金橱灯，满架霓裳轻拂微摆", "切换衣帽间清雅月光灯"];
        return { action: act, message: modeNames[closetLampMode] };
      }
      if (act === "west_barbell") {
        workout.active = true;
        workout.timer = 0;
        triggerHaptic(16);
        return { action: act, message: "杠铃架起势卧推三组，文武双全、臂力精进" };
      }
      if (act === "west_fishbox") {
        fishFlopUntil = simTime + 3.0;
        triggerHaptic(14);
        return { action: act, message: "轻拍冰镇鲜鱼箱，寒雾缭绕，几尾粉红鲜鱼活蹦乱跳" };
      }
      return null;
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);

      // A. 云贝双人榻阻尼弹簧回弹
      if (Math.abs(sofaSpring.comp) > 0.0005 || Math.abs(sofaSpring.vel) > 0.0005) {
        var force = -165 * sofaSpring.comp - 12.5 * sofaSpring.vel;
        sofaSpring.vel += force * step;
        sofaSpring.comp += sofaSpring.vel * step;
        var sy = Math.max(0.62, 1.0 - sofaSpring.comp);
        var sxz = 1.0 / Math.sqrt(sy);
        sofaSoftPivot.scale.set(sxz, sy, sxz);
      }

      // B. 大衣帽间 6 件汉服受风轻摆
      closetSwayBoost = Math.max(0, closetSwayBoost - step * 0.9);
      for (var r = 0; r < hangingRobes.length; r++) {
        hangingRobes[r].rotation.z = Math.sin(simTime * 3.1 + r * 0.7) * (0.018 + closetSwayBoost * 0.12);
      }

      // C. 杠铃架 3 组卧推举重动画
      if (workout.active) {
        workout.timer += step;
        if (workout.timer < workout.duration) {
          var lift = Math.pow(Math.sin((workout.timer / workout.duration) * Math.PI * 3), 2);
          barbellPivot.position.y = barbellRestY + lift * 0.28;
          sweatTowel.rotation.x = Math.sin(workout.timer * 10) * 0.18;
        } else {
          workout.active = false;
          barbellPivot.position.y = barbellRestY;
          sweatTowel.rotation.x = 0;
        }
      }

      // D. 冰镇鲜鱼活蹦乱跳 + 寒气白雾
      var isFlopping = simTime < fishFlopUntil;
      for (var f = 0; f < fishList.length; f++) {
        var fs = fishList[f];
        if (isFlopping) {
          fs.group.rotation.z = fs.baseRz + Math.sin(simTime * 24 + fs.phase) * 0.28;
          fs.group.position.y = fs.baseY + Math.abs(Math.sin(simTime * 14 + fs.phase)) * 0.065;
        } else {
          fs.group.rotation.z = fs.baseRz + Math.sin(simTime * 2.2 + fs.phase) * 0.03;
          fs.group.position.y = fs.baseY;
        }
      }
      var frostBoost = isFlopping ? 1.5 : 0.65;
      for (var w = 0; w < frostWisps.length; w++) {
        var wp = frostWisps[w];
        var cyc = (simTime * wp.speed + wp.phase) % 1;
        wp.mesh.position.y = 0.36 + cyc * 0.34;
        wp.mesh.position.x = wp.bx + Math.sin(simTime * 1.8 + w) * 0.03 * cyc;
        wp.mesh.material.opacity = Math.sin(cyc * Math.PI) * 0.22 * frostBoost;
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      setRoofVisible: setRoofVisible,
      handleInteract: handleInteract,
      update: update,
      getStats: function () {
        return {
          sofaScaleY: sofaSoftPivot.scale.y,
          closetLampMode: closetLampMode,
          barbellY: barbellPivot.position.y,
          isWorkingOut: workout.active,
          fishFlopping: simTime < fishFlopUntil,
          fish0RotZ: fishList[0].group.rotation.z,
          roofVisible: roofVisible
        };
      }
    };
  }

  CW.WestWingZone = {
    build: buildWestWingZone
  };
})(typeof window !== "undefined" ? window : globalThis);

