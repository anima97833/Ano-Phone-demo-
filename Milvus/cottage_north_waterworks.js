/**
 * Milvus/cottage_north_waterworks.js (v1.0)
 * 「广陵王府 · 北后庭东翼水景组（竹畔黛瓦古石井 + 双色叠峰飞瀑假山 + 直汇汉白玉竹排方池）」
 * 独立模块化引擎：标准 GLSL ES 1.00，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.NorthWaterworks
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 8147) >>> 0;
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

  function playWaterDropSound(isWell) {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!CW._waterAudioCtx) CW._waterAudioCtx = new AC();
      var ctx = CW._waterAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      var freqs = isWell ? [480, 620, 740] : [680, 880, 1040];
      freqs.forEach(function (f, i) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, now + i * 0.08);
        osc.frequency.exponentialRampToValueAtTime(f * 1.28, now + i * 0.08 + 0.07);
        g.gain.setValueAtTime(0.001, now + i * 0.08);
        g.gain.linearRampToValueAtTime(0.08, now + i * 0.08 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.08 + 0.16);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.18);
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
   * GLSL ES 1.00 动态瀑布流泉 & 汇水方池同心涟漪着色器
   * ========================================================================== */
  var FALL_VERT = [
    "varying vec2 vUv;",
    "void main() {",
    "  vUv = uv;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
    "}"
  ].join("\n");

  var FALL_FRAG = [
    "uniform float uTime;",
    "uniform float uBoost;",
    "varying vec2 vUv;",
    "void main() {",
    "  float spd = 1.85 + uBoost * 1.4;",
    "  float s1 = sin(vUv.y * 24.0 + uTime * spd * 3.2 + sin(vUv.x * 12.0) * 1.2);",
    "  float s2 = sin(vUv.y * 42.0 + uTime * spd * 5.0 - vUv.x * 14.0);",
    "  float streak = smoothstep(0.25, 0.92, s1 * 0.5 + 0.5) * 0.55 + smoothstep(0.45, 0.96, s2 * 0.5 + 0.5) * 0.45;",
    "  float foamEdge = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.82, vUv.y);",
    "  vec3 waterCol = mix(vec3(0.66, 0.86, 0.94), vec3(0.95, 0.99, 1.0), clamp(streak * 0.85 + (1.0 - foamEdge) * 0.5, 0.0, 1.0));",
    "  float alpha = clamp(0.76 + streak * 0.2 + uBoost * 0.1, 0.72, 0.96);",
    "  gl_FragColor = vec4(waterCol, alpha);",
    "}"
  ].join("\n");

  var POOL_VERT = [
    "uniform float uTime;",
    "uniform float uBoost;",
    "varying vec2 vUv;",
    "void main() {",
    "  vUv = uv;",
    "  vec3 p = position;",
    "  float d = length(uv - vec2(0.5, 0.86));",
    "  float wave = sin(d * 26.0 - uTime * (4.2 + uBoost * 2.5)) * exp(-d * 2.2) * (0.012 + uBoost * 0.014);",
    "  p.y += wave;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
    "}"
  ].join("\n");

  var POOL_FRAG = [
    "uniform float uTime;",
    "uniform float uBoost;",
    "varying vec2 vUv;",
    "void main() {",
    "  vec2 src = vec2(0.5, 0.86);",
    "  float d = length(vUv - src);",
    "  float ring = sin(d * 30.0 - uTime * (4.4 + uBoost * 2.4)) * 0.5 + 0.5;",
    "  float foam = smoothstep(0.68, 0.98, ring) * exp(-d * 2.4) * (0.48 + uBoost * 0.35);",
    "  float shimmer = sin(vUv.x * 18.0 + uTime * 1.6) * sin(vUv.y * 16.0 - uTime * 1.3) * 0.5 + 0.5;",
    "  vec3 shallow = vec3(0.74, 0.88, 0.93);",
    "  vec3 deep = vec3(0.54, 0.77, 0.86);",
    "  vec3 col = mix(shallow, deep, smoothstep(0.08, 0.72, length(vUv - vec2(0.5, 0.5))));",
    "  col += vec3(0.95, 0.99, 1.0) * (foam + shimmer * 0.09);",
    "  gl_FragColor = vec4(col, 0.86);",
    "}"
  ].join("\n");

  function build(theaterRoot) {
    var rand = createRng(8149);
    var root = new THREE.Group();
    theaterRoot.add(root);

    var interactiveMeshes = [];
    function tag(obj, action) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.theaterAction = action;
          interactiveMeshes.push(ch);
        }
      });
    }

    var stoneWhite = new THREE.MeshStandardMaterial({ color: "#E4DFD4", roughness: 0.82 });
    var stoneGrey = new THREE.MeshStandardMaterial({ color: "#80848A", roughness: 0.88 });
    var tileBlue = new THREE.MeshStandardMaterial({ color: "#4D626E", roughness: 0.68 });
    var woodMat = new THREE.MeshStandardMaterial({ color: "#7B5B42", roughness: 0.72 });
    var bambooMat = new THREE.MeshStandardMaterial({ color: "#689458", roughness: 0.55 });
    var bambooLeafMat = new THREE.MeshStandardMaterial({ color: "#588649", roughness: 0.68, side: THREE.DoubleSide });

    /* ========================================================================
     * 1. 竹畔黛瓦古石井（对标图 1，位于戏台东南青石竹径旁 local 4.1, 0, 2.15）
     * ======================================================================== */
    var wellGroup = new THREE.Group();
    wellGroup.position.set(4.1, 0, 2.15);
    wellGroup.rotation.y = -0.35;
    root.add(wellGroup);

    // 八角青灰井身 + 汉白玉厚圆环井口 + 井沿两颗小石墩
    var wellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.58, 0.56, 8), stoneGrey);
    wellBody.position.y = 0.28;
    wellBody.castShadow = true; wellBody.receiveShadow = true;
    var wellRim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.085, 8, 16), stoneWhite);
    wellRim.rotation.x = Math.PI / 2;
    wellRim.position.y = 0.58;
    wellRim.castShadow = true;
    var wellWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 16),
      new THREE.MeshStandardMaterial({ color: "#346472", roughness: 0.14, metalness: 0.22 })
    );
    wellWater.rotation.x = -Math.PI / 2;
    wellWater.position.y = 0.42;
    wellGroup.add(wellBody, wellRim, wellWater);

    // 井口旁小石墩（复刻图 1）
    [[-0.36, -0.34], [-0.42, 0.22]].forEach(function (sp) {
      var st = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.09, 8), stoneWhite);
      st.position.set(sp[0], 0.64, sp[1]);
      wellGroup.add(st);
    });

    // 两侧汉白玉井架立柱 + 马头山尖青黛双坡瓦顶
    [-0.64, 0.64].forEach(function (px) {
      addBox(wellGroup, 0.18, 0.08, 0.36, px, 0.04, 0, stoneWhite);
      addBox(wellGroup, 0.12, 1.48, 0.12, px, 0.78, 0, stoneWhite);
      // 顶部白色马头墙封火山尖（一比一复刻图 1）
      addBox(wellGroup, 0.14, 0.22, 0.16, px, 1.62, 0, stoneWhite);
    });
    addBox(wellGroup, 1.44, 0.1, 0.14, 0, 1.56, 0, stoneWhite);
    var roofSlopeF = addBox(wellGroup, 1.38, 0.07, 0.58, 0, 1.42, 0.22, tileBlue);
    roofSlopeF.rotation.x = 0.56;
    var roofSlopeB = addBox(wellGroup, 1.38, 0.07, 0.58, 0, 1.42, -0.22, tileBlue);
    roofSlopeB.rotation.x = -0.56;

    // 辘轳横轴 + 垂绳 + 可升降打水木桶
    var windlassPivot = new THREE.Group();
    windlassPivot.position.set(0, 1.22, 0);
    var axle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.24, 8), woodMat);
    axle.rotation.z = Math.PI / 2;
    windlassPivot.add(axle);
    wellGroup.add(windlassPivot);

    var ropeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.0, 6), new THREE.MeshStandardMaterial({ color: "#B89A6A", roughness: 0.9 }));
    ropeMesh.position.set(0, 0.95, 0);
    wellGroup.add(ropeMesh);

    var bucketGroup = new THREE.Group();
    bucketGroup.position.set(0, 0.86, 0);
    var bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.18, 10), woodMat);
    var bWater = new THREE.Mesh(new THREE.CircleGeometry(0.095, 10), new THREE.MeshStandardMaterial({ color: "#7CC2D4", roughness: 0.12 }));
    bWater.rotation.x = -Math.PI / 2; bWater.position.y = 0.07;
    bucketGroup.add(bBody, bWater);
    wellGroup.add(bucketGroup);

    // 井亭左右紧贴小翠竹点缀
    [[-0.86, 0.15, 1.1], [-0.96, -0.1, 0.85], [0.88, 0.2, 1.25], [1.0, -0.05, 0.95]].forEach(function (bm) {
      var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, bm[2], 7), bambooMat);
      stalk.position.set(bm[0], bm[2] * 0.5, bm[1]);
      wellGroup.add(stalk);
      for (var lf = 0; lf < 3; lf++) {
        var leaf = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 4), bambooLeafMat);
        leaf.position.set(bm[0] + (lf - 1) * 0.08, bm[2] - 0.15 - lf * 0.18, bm[1] + 0.06);
        leaf.rotation.z = (lf - 1) * 0.9;
        wellGroup.add(leaf);
      }
    });

    tag(wellGroup, "north_well");
    var wellAnim = { active: false, timer: 0, duration: 3.4 };

    /* ========================================================================
     * 2. 叠峰飞瀑假山（对标图 2，位于 local 6.45, 0, -1.55）
     * ======================================================================== */
    var waterSceneGroup = new THREE.Group();
    waterSceneGroup.position.set(6.45, 0, -0.55);
    root.add(waterSceneGroup);

    var rockeryGroup = new THREE.Group();
    rockeryGroup.position.set(0, 0, -1.0);
    waterSceneGroup.add(rockeryGroup);

    // 5 座青灰底 + 米白顶双色叠峰石组（精准还原图 2 双色峰石美感）
    var peakSpecs = [
      { x: -0.22, z: -0.25, r: 0.62, h: 1.42 }, // 主峰
      { x: 0.58,  z: -0.18, r: 0.44, h: 1.02 }, // 右峰
      { x: -0.82, z: 0.22,  r: 0.38, h: 0.74 }, // 左前峰
      { x: 0.52,  z: 0.44,  r: 0.36, h: 0.72 }, // 右前峰
      { x: -0.45, z: 0.52,  r: 0.22, h: 0.34 }  // 溪畔圆石
    ];
    peakSpecs.forEach(function (pk) {
      var bot = new THREE.Mesh(new THREE.CylinderGeometry(pk.r * 0.84, pk.r, pk.h * 0.48, 7), stoneGrey);
      bot.position.set(pk.x, pk.h * 0.24, pk.z);
      bot.castShadow = true; bot.receiveShadow = true;
      var top = new THREE.Mesh(new THREE.ConeGeometry(pk.r * 0.84, pk.h * 0.56, 7), stoneWhite);
      top.position.set(pk.x, pk.h * 0.72, pk.z);
      top.castShadow = true;
      rockeryGroup.add(bot, top);
    });

    // 假山麓小花点缀（粉红 + 鹅黄，复刻图 2）
    [[-0.72, 0.72, "#F2B6C4"], [-0.25, 0.82, "#F4D47A"], [0.18, 0.86, "#F2B6C4"]].forEach(function (fl) {
      var fm = new THREE.Mesh(new THREE.SphereGeometry(0.06, 7, 5), new THREE.MeshStandardMaterial({ color: fl[2], roughness: 0.6 }));
      fm.scale.set(1.2, 0.45, 1.2);
      fm.position.set(fl[0], 0.04, fl[1]);
      rockeryGroup.add(fm);
    });

    // 假山动态流动银白飞瀑（GLSL ES 1.00 ShaderMaterial）
    var waterUniforms = {
      uTime: { value: 0 },
      uBoost: { value: 0 }
    };
    var fallCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, 0.96, -0.05),
      new THREE.Vector3(0.06, 0.72, 0.26),
      new THREE.Vector3(0.02, 0.36, 0.48),
      new THREE.Vector3(0.0,  0.16, 0.78)
    ]);
    var fallGeo = new THREE.TubeGeometry(fallCurve, 20, 0.16, 8, false);
    fallGeo.scale(1.35, 1.0, 0.42); // 压扁成飘逸银练瀑带
    var fallMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: FALL_VERT,
      fragmentShader: FALL_FRAG,
      transparent: true,
      depthWrite: false
    });
    var waterfallMesh = new THREE.Mesh(fallGeo, fallMat);
    waterfallMesh.position.set(0, 0, 0.32);
    waterfallMesh.renderOrder = 2;
    rockeryGroup.add(waterfallMesh);

    // 14 枚瀑布落水点持续跳跃的洁白水花粒子
    var splashDroplets = [];
    var dropGeo = new THREE.SphereGeometry(0.042, 6, 5);
    var dropMat = new THREE.MeshBasicMaterial({ color: "#F6FCFF", transparent: true, opacity: 0.82 });
    for (var sd = 0; sd < 14; sd++) {
      var dm = new THREE.Mesh(dropGeo, dropMat);
      dm.position.set((rand() - 0.5) * 0.45, 0.18, 0.25 + rand() * 0.25);
      waterSceneGroup.add(dm);
      splashDroplets.push({
        mesh: dm,
        bx: (rand() - 0.5) * 0.46,
        bz: 0.12 + (rand() - 0.5) * 0.26,
        phase: rand() * Math.PI * 2,
        speed: 2.2 + rand() * 1.8
      });
    }

    /* ========================================================================
     * 3. 直汇汉白玉竹排方池（对标图 3，紧接瀑布落水点 local 0, 0, 0.9）
     * ======================================================================== */
    var poolGroup = new THREE.Group();
    poolGroup.position.set(0, 0, 0.92);
    waterSceneGroup.add(poolGroup);

    var pW = 2.35, pD = 1.75;
    // 池底深碧与四围汉白玉条石池框
    addBox(poolGroup, pW, 0.05, pD, 0, 0.025, 0, new THREE.MeshStandardMaterial({ color: "#4D7C8A", roughness: 0.9 }));
    addBox(poolGroup, pW + 0.24, 0.22, 0.18, 0, 0.11, -pD * 0.5, stoneWhite);
    addBox(poolGroup, pW + 0.24, 0.22, 0.18, 0, 0.11, pD * 0.5, stoneWhite);
    addBox(poolGroup, 0.18, 0.22, pD, -pW * 0.5, 0.11, 0, stoneWhite);
    addBox(poolGroup, 0.18, 0.22, pD, pW * 0.5, 0.11, 0, stoneWhite);

    // 对角两盏青灰小石灯墩（复刻图 3 左右角小石墩）
    [[-pW * 0.46, -pD * 0.44], [pW * 0.46, pD * 0.44]].forEach(function (cp) {
      var ped = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.22, 8), stoneGrey);
      ped.position.set(cp[0], 0.24, cp[1]);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.08, 8), stoneGrey);
      cap.position.set(cp[0], 0.38, cp[1]);
      poolGroup.add(ped, cap);
    });

    // GLSL 同心扩散波纹方池水面（以北侧瀑布落点为波源）
    var poolGeo = new THREE.PlaneGeometry(pW - 0.08, pD - 0.08, 28, 22);
    poolGeo.rotateX(-Math.PI / 2);
    var poolMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: POOL_VERT,
      fragmentShader: POOL_FRAG,
      transparent: true,
      depthWrite: false
    });
    var poolWaterMesh = new THREE.Mesh(poolGeo, poolMat);
    poolWaterMesh.position.y = 0.16;
    poolWaterMesh.renderOrder = 2;
    poolGroup.add(poolWaterMesh);

    // 池北沿横架 3 根绑扎青竹排（竹笕）+ 两只圆润暖橙/鹅黄小萌雀（一比一复刻图 3）
    for (var br = 0; br < 3; br++) {
      var bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.044, pW + 0.18, 8), bambooMat);
      bPole.rotation.z = Math.PI / 2;
      bPole.position.set(0, 0.24 + (br === 1 ? 0.02 : 0), -pD * 0.5 + 0.14 + br * 0.095);
      bPole.castShadow = true;
      poolGroup.add(bPole);
    }
    // 竹排上两只可爱暖色小雀摆件
    var bird1 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshStandardMaterial({ color: "#D68256", roughness: 0.65 }));
    bird1.scale.set(1.2, 0.9, 0.95); bird1.position.set(-0.22, 0.34, -pD * 0.5 + 0.22);
    var bird2 = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), new THREE.MeshStandardMaterial({ color: "#F2DF98", roughness: 0.65 }));
    bird2.scale.set(1.25, 0.85, 0.9); bird2.position.set(0.32, 0.34, -pD * 0.5 + 0.24);
    poolGroup.add(bird1, bird2);

    tag(waterSceneGroup, "north_waterfall_pool");

    /* ========================================================================
     * 4. 交互控制与动画帧更新
     * ======================================================================== */
    var boostTimer = 0;
    var simTime = 0;

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.theaterAction) return null;
      var act = hit.object.userData.theaterAction;
      if (act === "north_well") {
        wellAnim.active = true;
        wellAnim.timer = 0;
        playWaterDropSound(true);
        triggerHaptic(14);
        return { action: act, message: "摇动古井辘轳，汲上一桶清冽甘泉，水声清脆" };
      }
      if (act === "north_waterfall_pool") {
        boostTimer = 2.6;
        playWaterDropSound(false);
        triggerHaptic(12);
        return { action: act, message: "假山飞瀑流泉倾泻汇入汉白玉方池，溅起层层银白涟漪" };
      }
      return null;
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);
      simTime = typeof t === "number" ? t : (simTime + step);
      waterUniforms.uTime.value = simTime;

      if (boostTimer > 0) {
        boostTimer = Math.max(0, boostTimer - step);
      }
      waterUniforms.uBoost.value = Math.min(1, boostTimer / 2.0);

      // 古井辘轳沉桶汲水与缓缓提起
      if (wellAnim.active) {
        wellAnim.timer += step;
        if (wellAnim.timer < wellAnim.duration) {
          var p = wellAnim.timer / wellAnim.duration;
          var dip = Math.sin(p * Math.PI); // 0 -> 1(井底) -> 0(提起)
          bucketGroup.position.y = 0.86 - dip * 0.44;
          windlassPivot.rotation.x = p * Math.PI * 6;
          var ropeLen = Math.max(0.2, 1.22 - bucketGroup.position.y);
          ropeMesh.scale.y = ropeLen;
          ropeMesh.position.y = 1.22 - ropeLen * 0.5;
        } else {
          wellAnim.active = false;
          bucketGroup.position.y = 0.86;
          ropeMesh.scale.y = 0.36;
          ropeMesh.position.y = 1.04;
        }
      }

      // 瀑布落水点跳跃水花
      var spAmp = 0.14 + waterUniforms.uBoost.value * 0.14;
      for (var i = 0; i < splashDroplets.length; i++) {
        var d = splashDroplets[i];
        var hop = Math.abs(Math.sin(simTime * d.speed + d.phase));
        d.mesh.position.set(
          d.bx + Math.sin(simTime * 2.1 + d.phase) * 0.06,
          0.16 + hop * spAmp,
          d.bz + Math.cos(simTime * 1.9 + d.phase) * 0.05
        );
        var sc = 0.65 + hop * 0.75;
        d.mesh.scale.set(sc, sc, sc);
      }
    }

    return {
      root: root,
      interactiveMeshes: interactiveMeshes,
      handleInteract: handleInteract,
      update: update,
      getStats: function () {
        return {
          bucketY: bucketGroup.position.y,
          wellDrawing: wellAnim.active,
          hasFallShader: waterfallMesh.material === fallMat,
          hasPoolShader: poolWaterMesh.material === poolMat,
          dropletCount: splashDroplets.length,
          boostActive: boostTimer > 0
        };
      }
    };
  }

  CW.NorthWaterworks = {
    build: build
  };
})(typeof window !== "undefined" ? window : globalThis);

