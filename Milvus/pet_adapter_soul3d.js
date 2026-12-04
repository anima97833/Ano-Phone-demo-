/**
 * Milvus/pet_adapter_soul3d.js
 * 「广陵播报 & 桌宠系统 · 3D 魂魂捏捏实时演播适配器」
 *
 * 架构红线：
 * 1. 0 行改动 Milvus/app.min.js；零新增 localStorage；零 Emoji
 * 2. 通过 window.HomeDollPetEngine.registerAdapter("soul3d", createSoul3DPetAdapter) 自动热插拔注册
 * 3. 在透明离屏画布中按 pet.meta.soulState 实时重建 3D 魂魂（果冻渐变躯干 / 眉眼 / 发式与圆管 / 冠冕额饰 / 法器 / 肩关节双手）
 * 4. 完整响应广陵播报 applyCallFrame(frame)：实时口型张合、眨眼、情绪眉眼联动、头部微转、播报手势挥动与果冻弹跳
 * 5. 若运行环境无 THREE 或 WebGL 上下文受限，自动平滑降级至 2D 透明快照 + 弹跳播报动画
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_PET_ADAPTER_SOUL3D_LOADED__) return;
  global.__MILVUS_PET_ADAPTER_SOUL3D_LOADED__ = true;

  function safeHex(val, fallback) {
    if (typeof val === "string" && /^#[0-9a-fA-F]{3,6}$/.test(val.trim())) return val.trim();
    return fallback;
  }

  function createJellyBodyMaterial(THREE, st) {
    var topCol = new THREE.Color(safeHex(st.bodyTopColor, "#f0f7ff"));
    var midCol = new THREE.Color(safeHex(st.bodyMidColor, "#b8d6ff"));
    var botCol = new THREE.Color(safeHex(st.bodyBotColor, "#7c98e8"));
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTopColor: { value: topCol },
        uMidColor: { value: midCol },
        uBottomColor: { value: botCol },
        uLightDir: { value: new THREE.Vector3(0.45, 0.8, 0.65).normalize() }
      },
      vertexShader: [
        "varying vec3 vNormal;",
        "varying vec3 vViewPos;",
        "varying vec3 vLocalPos;",
        "void main() {",
        "  vLocalPos = position;",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  vViewPos = -mv.xyz;",
        "  vNormal = normalize(normalMatrix * normal);",
        "  gl_Position = projectionMatrix * mv;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uTopColor;",
        "uniform vec3 uMidColor;",
        "uniform vec3 uBottomColor;",
        "uniform vec3 uLightDir;",
        "varying vec3 vNormal;",
        "varying vec3 vViewPos;",
        "varying vec3 vLocalPos;",
        "void main() {",
        "  vec3 n = normalize(vNormal);",
        "  vec3 v = normalize(vViewPos);",
        "  float h = smoothstep(-2.4, 1.6, vLocalPos.y);",
        "  vec3 col = mix(uBottomColor, uMidColor, smoothstep(0.0, 0.5, h));",
        "  col = mix(col, uTopColor, smoothstep(0.45, 1.0, h));",
        "  float wrap = max(0.0, (dot(n, uLightDir) + 0.72) / 1.72);",
        "  col *= mix(vec3(0.88, 0.90, 0.98), vec3(1.0), wrap * 0.65);",
        "  vec3 halfDir = normalize(uLightDir + v);",
        "  float spec = pow(max(dot(n, halfDir), 0.0), 28.0) * 0.24 + pow(max(dot(n, halfDir), 0.0), 72.0) * 0.36;",
        "  col += vec3(0.97, 0.99, 1.0) * spec;",
        "  float fres = 1.0 - max(dot(v, n), 0.0);",
        "  col = mix(col, vec3(1.0), pow(fres, 2.2) * 0.48);",
        "  float alpha = mix(0.82, 0.96, smoothstep(-2.8, -1.2, vLocalPos.y));",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n")
    });
  }

  function buildSoul3DActor(THREE, soulState) {
    var st = soulState && typeof soulState === "object" ? soulState : {};
    var root = new THREE.Group();
    var torsoGroup = new THREE.Group();
    root.add(torsoGroup);

    var bodyMat = createJellyBodyMaterial(THREE, st);
    var fat = Math.max(0.75, Math.min(1.35, Number(st.bodyFat) || 1.0));
    var tall = Math.max(0.80, Math.min(1.30, Number(st.bodyTall) || 1.0));
    var tailLen = Math.max(0.60, Math.min(1.50, Number(st.tailLen) || 1.0));

    // 1. 主躯干（果冻圆润灵体）
    var bodyGeo = new THREE.SphereGeometry(1.18, 32, 24);
    bodyGeo.scale(1.0, 1.12, 0.96);
    var bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    torsoGroup.add(bodyMesh);

    // 2. 小尾巴
    var tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, -1.05, -0.05),
      new THREE.Vector3(0.42, -1.65, -0.08),
      new THREE.Vector3(0.24, -2.18, 0.04),
      new THREE.Vector3(0.56, -2.55, 0.10)
    ]);
    var tailGeo = new THREE.TubeGeometry(tailCurve, 22, 0.24, 12, false);
    var tailMesh = new THREE.Mesh(tailGeo, bodyMat);
    tailMesh.scale.set(fat, tailLen, fat);
    root.add(tailMesh);

    // 3. 肩关节双手（支持播报手势挥动）
    var leftPivot = new THREE.Group();
    leftPivot.position.set(-0.98, -0.14, 0.34);
    var leftHandGeo = new THREE.SphereGeometry(0.29, 20, 16);
    leftHandGeo.scale(1.35, 0.92, 0.92);
    var leftHand = new THREE.Mesh(leftHandGeo, bodyMat);
    leftHand.position.set(-0.22, -0.08, 0.18);
    leftPivot.add(leftHand);
    torsoGroup.add(leftPivot);

    var rightPivot = new THREE.Group();
    rightPivot.position.set(0.98, -0.12, 0.42);
    var rightHandGeo = new THREE.SphereGeometry(0.29, 20, 16);
    rightHandGeo.scale(1.42, 0.90, 0.86);
    var rightHand = new THREE.Mesh(rightHandGeo, bodyMat);
    rightHand.position.set(0.18, -0.08, 0.24);
    rightPivot.add(rightHand);
    torsoGroup.add(rightPivot);

    // 4. 动态五官（支持眨眼、情绪切换与播报实时口型）
    var faceGroup = new THREE.Group();
    var faceY = 0.06 + (Number(st.faceOffsetY) || 0) * 0.8;
    faceGroup.position.set(0, faceY, 1.10);
    torsoGroup.add(faceGroup);

    var eyeSpacing = Math.max(0.8, Math.min(1.25, Number(st.eyeSpacing) || 1.0)) * 0.42;
    var darkMat = new THREE.MeshStandardMaterial({ color: 0x261d3a, roughness: 0.35, metalness: 0.05 });
    var whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var blushMat = new THREE.MeshBasicMaterial({ color: 0xff8ea8, transparent: true, opacity: st.blush ? 0.52 : 0.0 });

    var leftEyeGroup = new THREE.Group();
    leftEyeGroup.position.set(-eyeSpacing, 0.12, 0.02);
    var rightEyeGroup = new THREE.Group();
    rightEyeGroup.position.set(eyeSpacing, 0.12, 0.02);

    var eyeGeo = new THREE.SphereGeometry(0.125, 16, 14);
    eyeGeo.scale(1.0, st.eyeStyle === "squint" ? 0.42 : (st.eyeStyle === "sleepy" ? 0.58 : 1.15), 0.55);
    var lEye = new THREE.Mesh(eyeGeo, darkMat);
    var rEye = new THREE.Mesh(eyeGeo, darkMat);
    var hiGeo = new THREE.SphereGeometry(0.04, 10, 10);
    var lHi = new THREE.Mesh(hiGeo, whiteMat);
    lHi.position.set(0.035, 0.045, 0.06);
    var rHi = new THREE.Mesh(hiGeo, whiteMat);
    rHi.position.set(0.035, 0.045, 0.06);
    leftEyeGroup.add(lEye, lHi);
    rightEyeGroup.add(rEye, rHi);
    faceGroup.add(leftEyeGroup, rightEyeGroup);

    // 颊边腮红
    var blushGeo = new THREE.CircleGeometry(0.16, 18);
    var lBlush = new THREE.Mesh(blushGeo, blushMat);
    lBlush.position.set(-eyeSpacing - 0.14, -0.06, 0.0);
    var rBlush = new THREE.Mesh(blushGeo, blushMat);
    rBlush.position.set(eyeSpacing + 0.14, -0.06, 0.0);
    faceGroup.add(lBlush, rBlush);

    // 实时口型嘴部
    var mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, -0.14, 0.04);
    var mouthMat = new THREE.MeshBasicMaterial({ color: 0x5c2f44 });
    var mouthGeo = new THREE.SphereGeometry(0.075, 14, 12);
    mouthGeo.scale(1.45, 0.45, 0.45);
    var mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
    mouthGroup.add(mouthMesh);
    faceGroup.add(mouthGroup);

    // 5. 发型与手绘圆管
    var hairCol = new THREE.Color(safeHex(st.hairColor, "#eef4ff"));
    var hairMat = new THREE.MeshStandardMaterial({
      color: hairCol,
      emissive: hairCol.clone().multiplyScalar(0.22),
      roughness: 0.42,
      metalness: 0.08
    });
    var hairLen = Math.max(0.6, Math.min(1.5, Number(st.hairLength) || 1.0));
    var hairStyle = String(st.hairStyle || "bald");

    if (hairStyle === "elven" || hairStyle === "twintails") {
      var cap = new THREE.Mesh(new THREE.SphereGeometry(1.22, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
      cap.position.set(0, 0.12, -0.02);
      torsoGroup.add(cap);
      var sideCount = hairStyle === "twintails" ? 2 : 3;
      for (var sIdx = 0; sIdx < sideCount; sIdx++) {
        var sideX = sIdx === 0 ? -1.12 : (sIdx === 1 ? 1.12 : 0);
        var sideZ = sIdx === 2 ? -1.05 : -0.12;
        var lockGeo = new THREE.ConeGeometry(hairStyle === "twintails" ? 0.30 : 0.42, 1.55 * hairLen, 14);
        var lock = new THREE.Mesh(lockGeo, hairMat);
        lock.position.set(sideX, -0.25 * hairLen, sideZ);
        lock.rotation.z = sideX < 0 ? 0.22 : (sideX > 0 ? -0.22 : 0);
        lock.rotation.x = Math.PI;
        torsoGroup.add(lock);
      }
    } else if (hairStyle === "ahoge") {
      var ahCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.24, 0.05),
        new THREE.Vector3(0.18, 1.66, 0.08),
        new THREE.Vector3(-0.08, 1.92, 0.12)
      ]);
      torsoGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ahCurve, 14, 0.085, 8, false), hairMat));
    }

    // 轻量化还原手绘 3D 圆管发束
    if (Array.isArray(st.tubeStrands) && st.tubeStrands.length) {
      for (var tIdx = 0; tIdx < Math.min(24, st.tubeStrands.length); tIdx++) {
        var tb = st.tubeStrands[tIdx];
        if (!tb || !Array.isArray(tb.points) || tb.points.length < 2) continue;
        var vecs = [];
        for (var pIdx = 0; pIdx < tb.points.length; pIdx++) {
          var pt = tb.points[pIdx];
          if (Array.isArray(pt) && pt.length >= 3) {
            vecs.push(new THREE.Vector3(Number(pt[0]) || 0, Number(pt[1]) || 0, Number(pt[2]) || 0));
          }
        }
        if (vecs.length >= 2) {
          var tMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(safeHex(tb.color, safeHex(st.hairColor, "#eef4ff"))),
            roughness: 0.45
          });
          var tCurve = new THREE.CatmullRomCurve3(vecs);
          var tGeo = new THREE.TubeGeometry(tCurve, 12, Math.max(0.03, Math.min(0.22, Number(tb.radius) || 0.08)), 7, false);
          torsoGroup.add(new THREE.Mesh(tGeo, tMat));
        }
      }
    }

    // 6. 冠冕与额饰
    var crownStyle = String(st.crownStyle || "none");
    if (crownStyle === "halo") {
      var haloMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffc857, emissiveIntensity: 0.65, roughness: 0.25 });
      var halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 12, 32), haloMat);
      halo.rotation.x = Math.PI * 0.48;
      halo.position.set(0, 1.62, -0.05);
      torsoGroup.add(halo);
    } else if (crownStyle === "ice") {
      var iceMat = new THREE.MeshStandardMaterial({ color: 0xb9ecff, emissive: 0x62b6ff, emissiveIntensity: 0.45, roughness: 0.18 });
      for (var cIdx = -1; cIdx <= 1; cIdx++) {
        var spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, cIdx === 0 ? 0.52 : 0.36, 6), iceMat);
        spike.position.set(cIdx * 0.28, 1.44 + (cIdx === 0 ? 0.08 : 0), 0.15);
        spike.rotation.z = -cIdx * 0.24;
        torsoGroup.add(spike);
      }
    } else if (crownStyle === "horns") {
      var hornMat = new THREE.MeshStandardMaterial({ color: 0x5c4778, roughness: 0.35 });
      for (var hSide = -1; hSide <= 1; hSide += 2) {
        var horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 10), hornMat);
        horn.position.set(hSide * 0.56, 1.38, 0.05);
        horn.rotation.z = -hSide * 0.42;
        torsoGroup.add(horn);
      }
    }

    if (st.tiaraStyle === "rune") {
      var runeMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
      var rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), runeMat);
      rune.scale.set(0.85, 1.35, 0.35);
      rune.position.set(0, 0.66, 1.08);
      torsoGroup.add(rune);
    }

    // 7. 随身小法器（简化演播室装饰）
    var weaponStyle = String(st.weaponStyle || "none");
    if (weaponStyle !== "none") {
      var wGroup = new THREE.Group();
      var shaftMat = new THREE.MeshStandardMaterial({ color: 0xd9e8ff, metalness: 0.25, roughness: 0.3 });
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 1.65, 10), shaftMat);
      wGroup.add(shaft);
      if (weaponStyle === "wand" || weaponStyle === "lollipop") {
        var orbMat = new THREE.MeshStandardMaterial({
          color: weaponStyle === "lollipop" ? 0xff94b8 : 0xffe49e,
          emissive: weaponStyle === "lollipop" ? 0xff5e94 : 0xffbd4a,
          emissiveIntensity: 0.45
        });
        var orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), orbMat);
        orb.position.y = 0.88;
        wGroup.add(orb);
      } else if (weaponStyle === "spear") {
        var tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), new THREE.MeshStandardMaterial({ color: 0x9be7ff, emissive: 0x5cc4ff, emissiveIntensity: 0.5 }));
        tip.position.y = 0.96;
        wGroup.add(tip);
      }
      wGroup.position.set(st.weaponPose === "float" ? 1.38 : -1.28, 0.16, st.weaponPose === "float" ? -0.35 : 0.28);
      wGroup.rotation.z = st.weaponPose === "float" ? -0.22 : 0.18;
      torsoGroup.add(wGroup);
    }

    torsoGroup.scale.set(fat, tall, fat);

    return {
      root: root,
      torsoGroup: torsoGroup,
      leftPivot: leftPivot,
      rightPivot: rightPivot,
      leftEyeGroup: leftEyeGroup,
      rightEyeGroup: rightEyeGroup,
      mouthGroup: mouthGroup,
      blushMat: blushMat,
      baseFat: fat,
      baseTall: tall,
      baseBlush: Boolean(st.blush)
    };
  }

  function createSoul3DPetAdapter() {
    var container = null;
    var renderer = null;
    var scene = null;
    var camera = null;
    var actor = null;
    var fallbackCanvas = null;
    var fallbackCtx = null;
    var fallbackImg = null;
    var waveImg = null;
    var useExactSprite = false;
    var width = 480;
    var height = 600;
    var destroyed = false;
    var currentClip = "idle";
    var clockStart = Date.now();
    var lastFrame = null;

    function disposeObject3D(obj) {
      if (!obj || typeof obj.traverse !== "function") return;
      obj.traverse(function (node) {
        if (node.geometry && typeof node.geometry.dispose === "function") node.geometry.dispose();
        if (node.material) {
          if (Array.isArray(node.material)) {
            node.material.forEach(function (m) { if (m && typeof m.dispose === "function") m.dispose(); });
          } else if (typeof node.material.dispose === "function") {
            node.material.dispose();
          }
        }
      });
    }

    function renderFallback2D(frame) {
      if (!fallbackCtx || !fallbackCanvas) return;
      var t = (Date.now() - clockStart) * 0.001;
      var f = frame || {};
      var speaking = Boolean(f.speaking) || currentClip === "happy";
      var lipLvl = (f.lip && Number(f.lip.level)) || (speaking ? (0.28 + Math.abs(Math.sin(t * 13)) * 0.5) : 0);
      var emotion = String(f.emotion || "relaxed");
      var fr = f.framing || {};
      var frScale = Math.max(0.6, Math.min(2.6, Number(fr.scale) || 1.0));
      var frOx = (Number(fr.offsetX) || 0) * width * 0.25;
      var frOy = (Number(fr.offsetY) || 0) * height * 0.25;

      // 说话欢快/手势点头时自然切至挥手态透明 3D 帧，呈现生动播报动作
      var showWave = Boolean(
        waveImg && waveImg.complete && waveImg.naturalWidth > 0 &&
        (currentClip === "wave" || (speaking && (f.gesture === "nod" || emotion === "happy" || Math.sin(t * 2.2) > 0.55)))
      );
      var activeImg = showWave ? waveImg : fallbackImg;

      fallbackCtx.clearRect(0, 0, width, height);
      if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
        var sw = activeImg.naturalWidth;
        var sh = activeImg.naturalHeight;
        var baseScale = Math.min(width / sw, height / sh) * 0.96 * frScale;

        // 果冻慢回弹 Squash & Stretch + 播报节奏微晃
        var sqY = speaking
          ? (1.0 - lipLvl * 0.055 + Math.sin(t * 8.5) * 0.015)
          : (1.0 + Math.sin(t * 2.0) * 0.016);
        var sqX = 1.0 + (1.0 - sqY) * 0.58;
        var dw = sw * baseScale * sqX;
        var dh = sh * baseScale * sqY;
        var bobY = speaking
          ? (-lipLvl * 9 - Math.abs(Math.sin(t * 7.2)) * 5)
          : (Math.sin(t * 2.0) * 5);
        var tilt = speaking
          ? ((Number(f.headRoll) || 0) * 0.9 + Math.sin(t * 3.1) * 0.045)
          : (Math.sin(t * 1.3) * 0.02);

        fallbackCtx.save();
        fallbackCtx.translate(width * 0.5 + frOx, height * 0.54 + frOy + bobY);
        fallbackCtx.rotate(tilt);
        fallbackCtx.drawImage(activeImg, 0, 0, sw, sh, -dw * 0.5, -dh * 0.52, dw, dh);
        fallbackCtx.restore();
      }
    }

    function renderWebGL(frame) {
      if (!renderer || !scene || !camera || !actor) return;
      var t = (Date.now() - clockStart) * 0.001;
      var f = frame || {};
      var speaking = Boolean(f.speaking) || currentClip === "happy";
      var lipLvl = (f.lip && Number(f.lip.level)) || (speaking ? (0.3 + Math.abs(Math.sin(t * 13)) * 0.5) : 0);
      var blink = Number(f.blink) || 0;
      var emotion = String(f.emotion || "relaxed");

      // 1. 摄像机半身构图响应导播台 framing 缩放与偏移
      var fr = f.framing || {};
      var sc = Math.max(0.65, Math.min(2.6, Number(fr.scale) || 1.02));
      var ox = Number(fr.offsetX) || 0;
      var oy = Number(fr.offsetY) || 0;
      camera.position.set(ox * 1.1, 0.16 - oy * 0.9, 6.2 / sc);
      camera.lookAt(ox * 0.4, -0.04 - oy * 0.4, 0);

      // 2. 果冻呼吸与说话 Q 弹微颤
      var jellySquash = speaking ? (lipLvl * 0.055) : (Math.sin(t * 2.0) * 0.015);
      actor.torsoGroup.scale.set(
        actor.baseFat * (1.0 + jellySquash * 0.55),
        actor.baseTall * (1.0 - jellySquash),
        actor.baseFat * (1.0 + jellySquash * 0.55)
      );
      actor.root.position.y = Math.sin(t * 2.1) * 0.07 + (speaking ? lipLvl * 0.05 : 0);
      actor.root.rotation.y = (Number(f.headYaw) || 0) * 1.45;
      actor.root.rotation.x = (Number(f.headPitch) || 0) * 1.2;
      actor.root.rotation.z = (Number(f.headRoll) || 0) * 1.1 + Math.sin(t * 1.4) * 0.025;

      // 3. 实时口型张合
      var openScaleY = 0.65 + lipLvl * 2.2;
      var openScaleX = 1.0 + lipLvl * 0.35;
      actor.mouthGroup.scale.set(openScaleX, openScaleY, 1.0);

      // 4. 眨眼与情绪眉眼联动
      var eyeScaleY = Math.max(0.12, 1.0 - blink * 0.88);
      if (emotion === "happy") eyeScaleY *= 0.62;
      else if (emotion === "surprised") eyeScaleY *= 1.22;
      actor.leftEyeGroup.scale.set(1.0, eyeScaleY, 1.0);
      actor.rightEyeGroup.scale.set(1.0, eyeScaleY, 1.0);
      actor.leftEyeGroup.rotation.z = emotion === "angry" ? -0.22 : (emotion === "sad" ? 0.18 : 0);
      actor.rightEyeGroup.rotation.z = emotion === "angry" ? 0.22 : (emotion === "sad" ? -0.18 : 0);
      actor.blushMat.opacity = (actor.baseBlush || emotion === "happy") ? 0.56 : 0.08;

      // 5. 肩关节播报挥手手势
      if (speaking || currentClip === "wave" || currentClip === "happy") {
        var wavePhase = Math.sin(t * 7.8);
        actor.rightPivot.rotation.set(-0.22, 0.2, 0.52 + wavePhase * 0.34);
        actor.leftPivot.rotation.set(0.08, 0, -0.15 + Math.cos(t * 4.2) * 0.12);
      } else {
        actor.rightPivot.rotation.set(Math.cos(t * 1.7) * 0.04, 0, Math.sin(t * 2.0) * 0.06);
        actor.leftPivot.rotation.set(Math.cos(t * 1.7 + 0.5) * 0.04, 0, Math.sin(t * 2.0 + 0.5) * 0.06);
      }

      renderer.render(scene, camera);
    }

    return {
      mount: async function (el, petRecord, opts) {
        container = el;
        width = (opts && opts.width) || 480;
        height = (opts && opts.height) || 600;
        var maxDpr = (opts && opts.maxDpr) || 1.5;
        currentClip = (opts && opts.initialClip) || "idle";
        clockStart = Date.now();
        destroyed = false;

        var meta = (petRecord && petRecord.meta) || {};
        var soulState = meta.soulState || {};
        var thumb = (petRecord && (petRecord.thumbnail || petRecord.preview)) || "";
        var waveThumb = String(meta.waveThumbnail || "");

        // 优先使用 100% 还原玩家精捏细节的透明 3D 魂魂高清帧（零走样、保留全部手绘五官/雕塑/圆管发型/锻造法器）
        if (thumb && typeof global.Image === "function") {
          useExactSprite = true;
          fallbackCanvas = document.createElement("canvas");
          fallbackCanvas.width = width;
          fallbackCanvas.height = height;
          fallbackCanvas.style.cssText = "width:100%;height:100%;display:block;background:transparent;";
          fallbackCtx = fallbackCanvas.getContext("2d");
          container.innerHTML = "";
          container.appendChild(fallbackCanvas);

          fallbackImg = new global.Image();
          fallbackImg.crossOrigin = "anonymous";
          fallbackImg.onload = function () { renderFallback2D(lastFrame); };
          fallbackImg.src = thumb;

          if (waveThumb) {
            waveImg = new global.Image();
            waveImg.crossOrigin = "anonymous";
            waveImg.onload = function () { renderFallback2D(lastFrame); };
            waveImg.src = waveThumb;
          }
          renderFallback2D(null);
          return;
        }

        // 无透明精绘帧时回退至轻量程序化 3D 重建
        var THREE = global.THREE;

        if (THREE && typeof THREE.WebGLRenderer === "function") {
          try {
            renderer = new THREE.WebGLRenderer({
              alpha: true,
              antialias: true,
              premultipliedAlpha: false,
              preserveDrawingBuffer: true
            });
            renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, maxDpr));
            renderer.setSize(width, height, false);
            renderer.setClearColor(0x000000, 0);
            renderer.domElement.style.cssText = "width:100%;height:100%;display:block;background:transparent;";
            container.innerHTML = "";
            container.appendChild(renderer.domElement);

            scene = new THREE.Scene();
            camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
            camera.position.set(0, 0.16, 6.2);

            scene.add(new THREE.AmbientLight(0xe4ecff, 1.7));
            var keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
            keyLight.position.set(4, 6, 6);
            scene.add(keyLight);
            var rimLight = new THREE.DirectionalLight(0xaac8ff, 1.5);
            rimLight.position.set(-5, 3, -5);
            scene.add(rimLight);

            actor = buildSoul3DActor(THREE, soulState);
            scene.add(actor.root);
            renderWebGL({ speaking: false, emotion: "relaxed", blink: 0, lip: { level: 0 } });
            return;
          } catch (_) {
            if (renderer) {
              try { renderer.dispose(); } catch (__) {}
              renderer = null;
            }
          }
        }

        // 安全 2D 透明快照降级通道
        fallbackCanvas = document.createElement("canvas");
        fallbackCanvas.width = width;
        fallbackCanvas.height = height;
        fallbackCanvas.style.cssText = "width:100%;height:100%;display:block;background:transparent;";
        fallbackCtx = fallbackCanvas.getContext("2d");
        container.innerHTML = "";
        container.appendChild(fallbackCanvas);
        var thumb = (petRecord && (petRecord.thumbnail || petRecord.preview)) || "";
        if (thumb && typeof global.Image === "function") {
          fallbackImg = new global.Image();
          fallbackImg.crossOrigin = "anonymous";
          fallbackImg.onload = function () { renderFallback2D(lastFrame); };
          fallbackImg.src = thumb;
        }
        renderFallback2D(null);
      },

      applyCallFrame: function (frame) {
        if (destroyed) return;
        lastFrame = frame;
        if (renderer) renderWebGL(frame);
        else renderFallback2D(frame);
      },

      setAnimation: function (clip) {
        currentClip = String(clip || "idle");
        if (!destroyed) {
          if (renderer) renderWebGL(lastFrame);
          else renderFallback2D(lastFrame);
        }
      },

      destroy: function () {
        destroyed = true;
        if (scene) {
          disposeObject3D(scene);
          scene = null;
        }
        if (renderer) {
          try { renderer.dispose(); } catch (_) {}
          renderer = null;
        }
        if (container) container.innerHTML = "";
        actor = null;
        camera = null;
        fallbackCanvas = null;
        fallbackCtx = null;
      }
    };
  }

  if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.registerAdapter === "function") {
    global.HomeDollPetEngine.registerAdapter("soul3d", createSoul3DPetAdapter);
  }

  global.Soul3DPetAdapter = {
    version: "1.0.0",
    create: createSoul3DPetAdapter
  };
})(typeof window !== "undefined" ? window : globalThis);

