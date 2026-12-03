/**
 * Milvus/cottage_pond_water.js (v1.0)
 * 「广陵王府 · GLSL 动态起伏水体着色器 + 水底焦散 + 鹅卵石浅滩 + 天然驳岸 + 柔性摆尾锦鲤引擎」
 * 独立模块化引擎：标准 GLSL ES 1.00，100% 兼容 WebGL1 与本地 three.min.js (r128~r138)，零外部贴图，零 Emoji。
 * 导出：window.CottageWorld.PondWater
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 9203) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  var MAX_RIPPLES = 6;

  var TIME_PRESETS = {
    morning: {
      shallow: "#49A69E",
      deep: "#145369",
      sky: "#D5E5EC",
      sun: "#FFE7C4",
      sunDir: [0.55, 0.72, 0.42],
      causticIntensity: 0.36
    },
    day: {
      shallow: "#3EA39D",
      deep: "#0E4C68",
      sky: "#B8DEF2",
      sun: "#FFF8E6",
      sunDir: [0.42, 0.86, 0.35],
      causticIntensity: 0.48
    },
    dusk: {
      shallow: "#45888A",
      deep: "#153D56",
      sky: "#F2A87E",
      sun: "#FFAE63",
      sunDir: [-0.62, 0.48, 0.45],
      causticIntensity: 0.34
    },
    night: {
      shallow: "#1F576A",
      deep: "#082236",
      sky: "#5A7EA6",
      sun: "#DCEBFF",
      sunDir: [-0.35, 0.78, -0.45],
      causticIntensity: 0.24
    }
  };

  /* ==========================================================================
   * GLSL ES 1.00 动态水体着色器（顶点微浪 + 6组实波涟漪 + 流动焦散 + 菲涅尔）
   * ========================================================================== */
  var WATER_VERTEX_SHADER = [
    "uniform float uTime;",
    "uniform vec4 uRipples[6];",
    "varying vec2 vLocalXZ;",
    "varying vec3 vWorldPos;",
    "varying vec3 vNormalW;",
    "varying float vRippleCrest;",
    "",
    "float sampleWave(vec2 p, float t, out float crest) {",
    "  float w = 0.0;",
    "  w += sin(p.x * 2.9 + t * 1.45) * 0.012;",
    "  w += sin(p.y * 2.5 - t * 1.18 + p.x * 1.15) * 0.0095;",
    "  w += cos((p.x - p.y) * 4.2 + t * 1.82) * 0.0055;",
    "  crest = 0.0;",
    "  for (int i = 0; i < 6; i++) {",
    "    vec4 rp = uRipples[i];",
    "    if (rp.w > 0.001) {",
    "      float age = t - rp.z;",
    "      if (age >= 0.0 && age < 3.6) {",
    "        float d = length(p - rp.xy);",
    "        float front = age * 1.65;",
    "        float band = exp(-pow((d - front) * 2.6, 2.0));",
    "        float env = exp(-age * 1.15) * exp(-d * 0.55) * rp.w;",
    "        float rWave = sin(d * 14.0 - age * 8.5) * env * (0.45 + 0.55 * band);",
    "        w += rWave * 0.028;",
    "        crest += max(0.0, rWave) * 1.35;",
    "      }",
    "    }",
    "  }",
    "  return w;",
    "}",
    "",
    "void main() {",
    "  vec3 pos = position;",
    "  float crest = 0.0;",
    "  float h = sampleWave(pos.xz, uTime, crest);",
    "  float dummyC = 0.0;",
    "  float eps = 0.07;",
    "  float hx = sampleWave(pos.xz + vec2(eps, 0.0), uTime, dummyC) - sampleWave(pos.xz - vec2(eps, 0.0), uTime, dummyC);",
    "  float hz = sampleWave(pos.xz + vec2(0.0, eps), uTime, dummyC) - sampleWave(pos.xz - vec2(0.0, eps), uTime, dummyC);",
    "  pos.y += h;",
    "  vec3 localN = normalize(vec3(-hx / (2.0 * eps), 1.0, -hz / (2.0 * eps)));",
    "  vLocalXZ = pos.xz;",
    "  vRippleCrest = crest;",
    "  vec4 worldPosition = modelMatrix * vec4(pos, 1.0);",
    "  vWorldPos = worldPosition.xyz;",
    "  vNormalW = normalize(mat3(modelMatrix) * localN);",
    "  gl_Position = projectionMatrix * viewMatrix * worldPosition;",
    "}"
  ].join("\n");

  var WATER_FRAGMENT_SHADER = [
    "precision mediump float;",
    "uniform float uTime;",
    "uniform vec2 uPondSize;",
    "uniform vec3 uShallowColor;",
    "uniform vec3 uDeepColor;",
    "uniform vec3 uSkyColor;",
    "uniform vec3 uSunColor;",
    "uniform vec3 uSunDir;",
    "uniform float uCausticIntensity;",
    "varying vec2 vLocalXZ;",
    "varying vec3 vWorldPos;",
    "varying vec3 vNormalW;",
    "varying float vRippleCrest;",
    "",
    "float causticLayer(vec2 p, float t) {",
    "  vec2 a = p * 2.5 + vec2(t * 0.28, -t * 0.21);",
    "  vec2 b = p * 3.1 - vec2(t * 0.22, t * 0.31);",
    "  float s1 = sin(a.x + sin(a.y * 1.4 + t * 0.6));",
    "  float s2 = sin(b.y + cos(b.x * 1.3 - t * 0.55));",
    "  float ridge = 1.0 - abs(s1 + s2) * 0.5;",
    "  return pow(clamp(ridge, 0.0, 1.0), 4.0);",
    "}",
    "",
    "void main() {",
    "  vec2 halfSize = uPondSize * 0.5;",
    "  vec2 normP = vLocalXZ / halfSize;",
    "  float edgeDist = length(normP);",
    "  float depth = clamp(1.0 - edgeDist * edgeDist * 0.92, 0.0, 1.0);",
    "",
    "  // 浅滩碧透 -> 池心深翠蓝",
    "  vec3 baseCol = mix(uShallowColor, uDeepColor, smoothstep(0.08, 0.85, depth));",
    "",
    "  // 双层交错动态水底焦散光网 (Caustics)",
    "  float c1 = causticLayer(vLocalXZ * 0.95, uTime);",
    "  float c2 = causticLayer(vLocalXZ * 1.38 + vec2(1.7, -2.3), uTime * 1.15);",
    "  float caustics = (c1 * 0.62 + c2 * 0.55) * uCausticIntensity;",
    "  vec3 causticCol = mix(vec3(0.65, 0.96, 0.95), uSunColor, 0.42);",
    "  baseCol += causticCol * caustics * (0.55 + 0.45 * depth);",
    "",
    "  // 视角菲涅尔反射与日光碎闪",
    "  vec3 N = normalize(vNormalW);",
    "  vec3 V = normalize(cameraPosition - vWorldPos);",
    "  vec3 L = normalize(uSunDir);",
    "  vec3 H = normalize(L + V);",
    "  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);",
    "  float spec = pow(max(dot(N, H), 0.0), 56.0);",
    "",
    "  vec3 col = mix(baseCol, uSkyColor, fresnel * 0.42);",
    "  col += uSunColor * spec * 0.72;",
    "",
    "  // 交互涟漪波峰微白水花 + 池边微光水际线",
    "  float rimGlow = smoothstep(0.78, 1.02, edgeDist) * 0.14;",
    "  col += vec3(0.86, 0.97, 0.97) * (clamp(vRippleCrest * 0.55, 0.0, 0.48) + rimGlow);",
    "",
    "  // 浅滩半透清晰可见池底卵石，深水区饱满通透",
    "  float alpha = mix(0.46, 0.86, smoothstep(0.04, 0.78, depth));",
    "  alpha = clamp(alpha + fresnel * 0.12 + vRippleCrest * 0.14, 0.42, 0.94);",
    "  gl_FragColor = vec4(col, alpha);",
    "}"
  ].join("\n");

  function sampleWaveHeightJS(lx, lz, t) {
    return (
      Math.sin(lx * 2.9 + t * 1.45) * 0.012 +
      Math.sin(lz * 2.5 - t * 1.18 + lx * 1.15) * 0.0095 +
      Math.cos((lx - lz) * 4.2 + t * 1.82) * 0.0055
    );
  }

  /**
   * 构建三段柔性摆尾花斑锦鲤（对标图 2：红白大正 / 黄金 / 丹顶 / 墨斑）
   */
  function buildDetailedKoi(variantIdx) {
    var koiRoot = new THREE.Group();

    var schemes = [
      { base: "#F6F3EE", spot: "#DC442E", fin: "#F8E9DF", tail: "#E85B3F" }, // 红白大正
      { base: "#F2B63D", spot: "#E39124", fin: "#FAE09A", tail: "#F2BE4E" }, // 黄金锦鲤
      { base: "#F7F4EF", spot: "#D93529", fin: "#F2EBE4", tail: "#F5F0E8", dark: "#2A2B2E" }, // 三色昭和
      { base: "#E65236", spot: "#F7F3ED", fin: "#F6CFC2", tail: "#E86B4F" }  // 朱红白斑
    ];
    var sc = schemes[variantIdx % schemes.length];
    var baseMat = new THREE.MeshStandardMaterial({ color: sc.base, roughness: 0.28, metalness: 0.06 });
    var spotMat = new THREE.MeshStandardMaterial({ color: sc.spot, roughness: 0.3 });
    var finMat = new THREE.MeshStandardMaterial({
      color: sc.fin, roughness: 0.4, transparent: true, opacity: 0.78, side: THREE.DoubleSide
    });

    // 丰满前躯与圆吻
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 8), baseMat);
    body.scale.set(0.72, 0.62, 1.85);
    koiRoot.add(body);

    // 背部花斑（微微浮于鱼背，避免 Z-fighting）
    var spot1 = new THREE.Mesh(new THREE.SphereGeometry(0.064, 8, 6), spotMat);
    spot1.scale.set(0.84, 0.48, 1.15);
    spot1.position.set(0, 0.028, 0.055);
    koiRoot.add(spot1);

    var spot2 = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), sc.dark ? new THREE.MeshStandardMaterial({ color: sc.dark, roughness: 0.35 }) : spotMat);
    spot2.scale.set(0.75, 0.44, 0.95);
    spot2.position.set(0.008, 0.024, -0.065);
    koiRoot.add(spot2);

    // 两侧半透胸鳍（可轻拍）
    var finGeo = new THREE.PlaneGeometry(0.11, 0.065);
    var finL = new THREE.Mesh(finGeo, finMat);
    finL.rotation.x = -Math.PI / 2;
    finL.rotation.z = -0.45;
    finL.position.set(-0.072, -0.01, 0.045);
    var finR = new THREE.Mesh(finGeo, finMat);
    finR.rotation.x = -Math.PI / 2;
    finR.rotation.z = 0.45;
    finR.position.set(0.072, -0.01, 0.045);
    koiRoot.add(finL, finR);

    // 柔性中尾枢轴（第 2 段）
    var midTailPivot = new THREE.Group();
    midTailPivot.position.set(0, 0, -0.13);
    koiRoot.add(midTailPivot);

    var midTail = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.16, 7), baseMat);
    midTail.rotation.x = -Math.PI / 2;
    midTail.position.set(0, 0, -0.06);
    midTail.scale.set(0.78, 1.0, 0.72);
    midTailPivot.add(midTail);

    // 飘逸双叶尾鳍枢轴（第 3 段）
    var tailFinPivot = new THREE.Group();
    tailFinPivot.position.set(0, 0, -0.135);
    midTailPivot.add(tailFinPivot);

    var tailMat = new THREE.MeshStandardMaterial({
      color: sc.tail, roughness: 0.38, transparent: true, opacity: 0.85, side: THREE.DoubleSide
    });
    var lobeGeo = new THREE.ConeGeometry(0.042, 0.14, 4);
    var lobeL = new THREE.Mesh(lobeGeo, tailMat);
    lobeL.rotation.x = -Math.PI / 2;
    lobeL.rotation.z = 0.36;
    lobeL.scale.set(0.35, 1.0, 1.0);
    lobeL.position.set(-0.026, 0, -0.058);

    var lobeR = new THREE.Mesh(lobeGeo, tailMat);
    lobeR.rotation.x = -Math.PI / 2;
    lobeR.rotation.z = -0.36;
    lobeR.scale.set(0.35, 1.0, 1.0);
    lobeR.position.set(0.026, 0, -0.058);
    tailFinPivot.add(lobeL, lobeR);

    return {
      group: koiRoot,
      midTailPivot: midTailPivot,
      tailFinPivot: tailFinPivot,
      finL: finL,
      finR: finR
    };
  }

  function create(opts) {
    opts = opts || {};
    var rand = createRng(opts.seed || 8429);
    var pondW = opts.width || 4.9;
    var pondD = opts.depth || 7.2;
    var centerX = opts.centerX || 0;
    var centerZ = typeof opts.centerZ === "number" ? opts.centerZ : 0.4;
    var waterY = typeof opts.waterY === "number" ? opts.waterY : 0.165;

    var root = new THREE.Group();
    root.position.set(centerX, 0, centerZ);

    /* ------------------------------------------------------------------------
     * 1. 深潭池底 + 140 颗 InstancedMesh 水底鹅卵石浅滩（透水可见）
     * ------------------------------------------------------------------------ */
    var bedMat = new THREE.MeshStandardMaterial({ color: "#1B3B42", roughness: 0.94 });
    var bed = new THREE.Mesh(new THREE.BoxGeometry(pondW + 0.1, 0.06, pondD + 0.1), bedMat);
    bed.position.set(0, 0.015, 0);
    bed.receiveShadow = true;
    root.add(bed);

    var PEBBLE_COUNT = 140;
    var pebbleGeo = new THREE.DodecahedronGeometry(0.11, 1);
    pebbleGeo.scale(1.25, 0.46, 0.95);
    var pebbleMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.86 });
    var pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, PEBBLE_COUNT);
    pebbleMesh.receiveShadow = true;

    var dummy = new THREE.Object3D();
    var tmpCol = new THREE.Color();
    var pebbleTints = ["#5B6F6C", "#485E60", "#77857B", "#6A6A62", "#3B5257", "#8B8778"];

    for (var pb = 0; pb < PEBBLE_COUNT; pb++) {
      // 65% 分布在浅水池周以便透水清晰可见，35% 散落池心
      var isRim = pb < Math.floor(PEBBLE_COUNT * 0.65);
      var ang = rand() * Math.PI * 2;
      var rad = isRim ? (0.64 + rand() * 0.34) : (rand() * 0.65);
      var px = Math.cos(ang) * (pondW * 0.46) * rad;
      var pz = Math.sin(ang) * (pondD * 0.46) * rad;
      var sc = 0.65 + rand() * 1.15;
      dummy.position.set(px, 0.048 + (isRim ? 0.012 : 0), pz);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      dummy.scale.set(sc, sc * (0.7 + rand() * 0.4), sc * (0.85 + rand() * 0.35));
      dummy.updateMatrix();
      pebbleMesh.setMatrixAt(pb, dummy.matrix);
      tmpCol.set(pebbleTints[Math.floor(rand() * pebbleTints.length)]);
      pebbleMesh.setColorAt(pb, tmpCol);
    }
    pebbleMesh.instanceMatrix.needsUpdate = true;
    if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
    root.add(pebbleMesh);

    /* ------------------------------------------------------------------------
     * 2. 天然错落驳岸大石 + 碎卵石 + 水边菖蒲草（精准避让拱桥东西入口）
     * ------------------------------------------------------------------------ */
    var shoreStoneGeo = new THREE.DodecahedronGeometry(0.28, 1);
    var shoreStoneMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.9, flatShading: true });
    var boulderSpecs = [];

    // 沿池周长采样天然圆角轮廓
    var RING_SAMPLES = 40;
    for (var s = 0; s < RING_SAMPLES; s++) {
      var tAng = (s / RING_SAMPLES) * Math.PI * 2;
      var cx = Math.cos(tAng);
      var cz = Math.sin(tAng);
      // 圆角矩形超椭圆轮廓，完美贴合莲池并柔和边角
      var bx = Math.sign(cx) * Math.pow(Math.abs(cx), 0.72) * (pondW * 0.52);
      var bz = Math.sign(cz) * Math.pow(Math.abs(cz), 0.72) * (pondD * 0.51);

      // 显式避开拱桥东西两端的通行入口（localZ ≈ 0 ± 1.05）
      if (Math.abs(bz) < 1.05 && Math.abs(bx) > pondW * 0.36) continue;

      boulderSpecs.push({
        x: bx + (rand() - 0.5) * 0.14,
        y: 0.14 + rand() * 0.08,
        z: bz + (rand() - 0.5) * 0.14,
        sx: 0.85 + rand() * 0.85,
        sy: 0.58 + rand() * 0.45,
        sz: 0.85 + rand() * 0.85,
        ry: rand() * Math.PI * 2,
        tint: ["#8C8A82", "#7B7D77", "#9A9387", "#6E736F"][Math.floor(rand() * 4)]
      });
    }

    var shoreMesh = new THREE.InstancedMesh(shoreStoneGeo, shoreStoneMat, boulderSpecs.length);
    shoreMesh.castShadow = true;
    shoreMesh.receiveShadow = true;
    for (var bs = 0; bs < boulderSpecs.length; bs++) {
      var b = boulderSpecs[bs];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set((rand() - 0.5) * 0.2, b.ry, (rand() - 0.5) * 0.2);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      shoreMesh.setMatrixAt(bs, dummy.matrix);
      tmpCol.set(b.tint);
      shoreMesh.setColorAt(bs, tmpCol);
    }
    shoreMesh.instanceMatrix.needsUpdate = true;
    if (shoreMesh.instanceColor) shoreMesh.instanceColor.needsUpdate = true;
    root.add(shoreMesh);

    // 岸边点缀 8 丛水畔菖蒲草
    var reedMat = new THREE.MeshStandardMaterial({ color: "#4C7D3F", roughness: 0.76, side: THREE.DoubleSide });
    var reedSpots = [
      [-pondW * 0.48, -pondD * 0.44], [pondW * 0.46, -pondD * 0.42],
      [-pondW * 0.49, pondD * 0.42],  [pondW * 0.47, pondD * 0.44],
      [-pondW * 0.5, -1.75],          [pondW * 0.5, -1.85],
      [-pondW * 0.5, 1.95],           [pondW * 0.5, 2.05]
    ];
    reedSpots.forEach(function (rs) {
      var tuft = new THREE.Group();
      tuft.position.set(rs[0], 0.14, rs[1]);
      for (var k = 0; k < 7; k++) {
        var blade = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.36 + rand() * 0.22, 4), reedMat);
        var ka = (k / 7) * Math.PI * 2 + rand() * 0.4;
        blade.position.set(Math.cos(ka) * 0.08, 0.16, Math.sin(ka) * 0.08);
        blade.rotation.z = -Math.cos(ka) * (0.28 + rand() * 0.22);
        blade.rotation.x = Math.sin(ka) * (0.28 + rand() * 0.22);
        blade.castShadow = true;
        tuft.add(blade);
      }
      root.add(tuft);
    });

    /* ------------------------------------------------------------------------
     * 3. GLSL 动态起伏水体网格（支持 6 组交互波纹 + 焦散 + 浅滩透明）
     * ------------------------------------------------------------------------ */
    var rippleUniforms = [];
    for (var ri = 0; ri < MAX_RIPPLES; ri++) {
      rippleUniforms.push(new THREE.Vector4(0, 0, -99.0, 0.0));
    }
    var rippleCursor = 0;
    var currentElapsed = 0;

    var initPreset = TIME_PRESETS.day;
    var waterUniforms = {
      uTime: { value: 0 },
      uPondSize: { value: new THREE.Vector2(pondW, pondD) },
      uRipples: { value: rippleUniforms },
      uShallowColor: { value: new THREE.Color(initPreset.shallow) },
      uDeepColor: { value: new THREE.Color(initPreset.deep) },
      uSkyColor: { value: new THREE.Color(initPreset.sky) },
      uSunColor: { value: new THREE.Color(initPreset.sun) },
      uSunDir: { value: new THREE.Vector3(initPreset.sunDir[0], initPreset.sunDir[1], initPreset.sunDir[2]) },
      uCausticIntensity: { value: initPreset.causticIntensity }
    };

    var waterGeo = new THREE.PlaneGeometry(pondW - 0.06, pondD - 0.06, 56, 72);
    waterGeo.rotateX(-Math.PI / 2); // 旋转后：x=水平X，z=水平Z，y=垂直波高

    var waterMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false
    });
    var waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, waterY, 0);
    waterMesh.renderOrder = 2;
    root.add(waterMesh);

    function addRipple(localX, localZ, strength) {
      var slot = rippleUniforms[rippleCursor];
      rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
      slot.set(localX, localZ, currentElapsed, typeof strength === "number" ? strength : 1.0);
    }

    function setTimeOfDay(presetKey) {
      var k = presetKey === "dawn" ? "morning" : presetKey;
      var p = TIME_PRESETS[k] || TIME_PRESETS.day;
      waterUniforms.uShallowColor.value.set(p.shallow);
      waterUniforms.uDeepColor.value.set(p.deep);
      waterUniforms.uSkyColor.value.set(p.sky);
      waterUniforms.uSunColor.value.set(p.sun);
      waterUniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]);
      waterUniforms.uCausticIntensity.value = p.causticIntensity;
    }

    /* ------------------------------------------------------------------------
     * 4. 随波浮动缺口荷叶与粉白莲花
     * ------------------------------------------------------------------------ */
    var padMat = new THREE.MeshStandardMaterial({ color: "#4D8254", roughness: 0.62, side: THREE.DoubleSide });
    var lotusPinkMat = new THREE.MeshStandardMaterial({ color: "#F6A8B8", roughness: 0.5 });
    var lotusCoords = [
      [-1.45, -2.0], [-0.95, -1.55], [1.28, -2.25], [1.58, -1.65],
      [-1.38, 1.45], [-0.88, 1.98],  [1.35, 1.55],  [0.95, 2.22],
      [0.12, 2.42],  [-1.55, 0.05]
    ];
    var floatingPads = [];
    lotusCoords.forEach(function (lc, idx) {
      var padGroup = new THREE.Group();
      var rad = 0.24 + rand() * 0.13;
      var pad = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.018, 14, 1, false, 0, Math.PI * 1.82), padMat);
      pad.rotation.y = rand() * Math.PI * 2;
      pad.receiveShadow = true;
      padGroup.add(pad);

      if (idx % 2 === 0) {
        var bud = new THREE.Group();
        bud.position.y = 0.03;
        for (var p = 0; p < 5; p++) {
          var petal = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.15, 5), lotusPinkMat);
          var ang = (p / 5) * Math.PI * 2;
          petal.position.set(Math.cos(ang) * 0.052, 0.04, Math.sin(ang) * 0.052);
          petal.rotation.z = -Math.cos(ang) * 0.45;
          petal.rotation.x = Math.sin(ang) * 0.45;
          bud.add(petal);
        }
        padGroup.add(bud);
      }

      padGroup.position.set(lc[0], waterY + 0.012, lc[1]);
      root.add(padGroup);
      floatingPads.push({ group: padGroup, x: lc[0], z: lc[1], phase: rand() * Math.PI * 2 });
    });

    /* ------------------------------------------------------------------------
     * 5. 6 条柔性三段摆尾花斑锦鲤（喂食聚拢抢食并激发次生涟漪）
     * ------------------------------------------------------------------------ */
    var koiList = [];
    for (var ki = 0; ki < 6; ki++) {
      var koiRig = buildDetailedKoi(ki);
      var kAng = (ki / 6) * Math.PI * 2;
      koiRig.group.position.set(Math.cos(kAng) * 1.25, 0.108, Math.sin(kAng) * 2.1);
      koiRig.group.renderOrder = 1;
      root.add(koiRig.group);

      koiList.push({
        rig: koiRig,
        angle: kAng,
        speed: 0.42 + rand() * 0.25,
        rx: 0.9 + rand() * 0.85,
        rz: 1.45 + rand() * 1.4,
        target: null,
        excitedUntil: 0,
        rippleCooldown: 0
      });
    }

    function feedAt(gardenLocalX, gardenLocalZ) {
      var lx = gardenLocalX - centerX;
      var lz = gardenLocalZ - centerZ;
      addRipple(lx, lz, 1.0);
      var excitedEnd = currentElapsed + 5.2;
      koiList.forEach(function (k) {
        k.target = {
          x: Math.max(-pondW * 0.42, Math.min(pondW * 0.42, lx + (rand() - 0.5) * 0.65)),
          z: Math.max(-pondD * 0.42, Math.min(pondD * 0.42, lz + (rand() - 0.5) * 0.65))
        };
        k.excitedUntil = excitedEnd;
      });
    }

    function update(dt, elapsed) {
      var step = Math.min(0.05, dt || 0.016);
      currentElapsed = typeof elapsed === "number" ? elapsed : (currentElapsed + step);
      waterUniforms.uTime.value = currentElapsed;

      // 荷叶随波起伏与微倾
      for (var f = 0; f < floatingPads.length; f++) {
        var fp = floatingPads[f];
        var wh = sampleWaveHeightJS(fp.x, fp.z, currentElapsed);
        fp.group.position.y = waterY + 0.012 + wh;
        fp.group.rotation.x = Math.sin(currentElapsed * 1.6 + fp.phase) * 0.045;
        fp.group.rotation.z = Math.cos(currentElapsed * 1.4 + fp.phase) * 0.045;
      }

      // 锦鲤游动与三段柔性摆尾
      for (var i = 0; i < koiList.length; i++) {
        var k = koiList[i];
        var g = k.rig.group;
        var prevX = g.position.x;
        var prevZ = g.position.z;
        var isExcited = k.target && currentElapsed < k.excitedUntil;

        if (isExcited) {
          var dx = k.target.x - g.position.x;
          var dz = k.target.z - g.position.z;
          var dist = Math.hypot(dx, dz);
          if (dist > 0.14) {
            g.position.x += (dx / dist) * step * 1.55;
            g.position.z += (dz / dist) * step * 1.55;
          } else {
            // 到达饵点轻啄水面，激发一圈柔和次生水波
            k.rippleCooldown -= step;
            if (k.rippleCooldown <= 0) {
              k.rippleCooldown = 1.3 + rand() * 0.9;
              addRipple(g.position.x, g.position.z, 0.42);
            }
          }
        } else {
          k.angle += step * k.speed;
          var nx = Math.cos(k.angle) * k.rx;
          var nz = Math.sin(k.angle * 0.85) * k.rz;
          g.position.x += (nx - g.position.x) * step * 2.1;
          g.position.z += (nz - g.position.z) * step * 2.1;
        }

        var vx = g.position.x - prevX;
        var vz = g.position.z - prevZ;
        if (Math.hypot(vx, vz) > 0.0005) {
          g.rotation.y = Math.atan2(vx, vz);
        }

        // 三段相位差柔性摆尾
        var wagFreq = isExcited ? 16.5 : 8.2;
        var wagAmp = isExcited ? 0.34 : 0.22;
        k.rig.midTailPivot.rotation.y = Math.sin(currentElapsed * wagFreq + i * 1.3) * wagAmp;
        k.rig.tailFinPivot.rotation.y = Math.sin(currentElapsed * wagFreq + i * 1.3 - 0.85) * (wagAmp * 1.35);
        k.rig.finL.rotation.z = -0.45 + Math.sin(currentElapsed * wagFreq * 0.6 + i) * 0.18;
        k.rig.finR.rotation.z = 0.45 - Math.sin(currentElapsed * wagFreq * 0.6 + i) * 0.18;
      }
    }

    function getStats() {
      return {
        pebbleCount: PEBBLE_COUNT,
        boulderCount: boulderSpecs.length,
        koiCount: koiList.length,
        rippleSlots: MAX_RIPPLES,
        hasShaderMaterial: waterMesh.material === waterMat
      };
    }

    return {
      group: root,
      waterMesh: waterMesh,
      addRipple: addRipple,
      feedAt: feedAt,
      setTimeOfDay: setTimeOfDay,
      update: update,
      getStats: getStats
    };
  }

  CW.PondWater = {
    create: create
  };
})(typeof window !== "undefined" ? window : globalThis);
