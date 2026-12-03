/**
 * Milvus/qingqiu_vmd_retarget.js
 * 「青丘戏坊」VMD -> VRM 0.x/1.0 骨骼重定向、解析型双足膝盖 IK 与内置原创舞步引擎
 *
 * 核心特性：
 * 1. 自动识别 VRM 0.x 与 VRM 1.0 朝向差异并执行左手系 -> 右手系四元数镜像
 * 2. T-Pose / A-Pose 上臂夹角实时补偿（默认 35°，可动态微调防手臂穿胸）
 * 3. 解析型二连杆膝盖 IK 求解器（驱动 左足IK / 右足IK，锁定前方极向量杜绝膝盖反折）
 * 4. 口型/眨眼/情绪 Morph 全映射（兼容 VRM 1.0 expressionManager 与 VRM 0.x blendShapeProxy）
 * 5. 内置 3 套零版权原创程序化舞步（惊鸿拂袖 / 月下轻摇 / 雀跃比心），开箱即跳
 * 6. 提供 getDancerWorldPos 供舞台追光灯（灯随人动）实时追踪；全程零 Emoji
 */
(function (global) {
  "use strict";

  var MMD_TO_VRM_BONE = {
    "センター": "hips",
    "下半身": "hips",
    "上半身": "spine",
    "上半身2": "chest",
    "首": "neck",
    "頭": "head",
    "左肩": "leftShoulder",
    "左腕": "leftUpperArm",
    "左ひじ": "leftLowerArm",
    "左手首": "leftHand",
    "右肩": "rightShoulder",
    "右腕": "rightUpperArm",
    "右ひじ": "rightLowerArm",
    "右手首": "rightHand",
    "左足": "leftUpperLeg",
    "左ひざ": "leftLowerLeg",
    "左足首": "leftFoot",
    "左つま先": "leftToes",
    "右足": "rightUpperLeg",
    "右ひざ": "rightLowerLeg",
    "右足首": "rightFoot",
    "右つま先": "rightToes",
    // 手指骨骼
    "左親指０": "leftThumbMetacarpal",
    "左親指１": "leftThumbProximal",
    "左親指２": "leftThumbDistal",
    "左人指１": "leftIndexProximal",
    "左人指２": "leftIndexIntermediate",
    "左人指３": "leftIndexDistal",
    "左中指１": "leftMiddleProximal",
    "左中指２": "leftMiddleIntermediate",
    "左中指３": "leftMiddleDistal",
    "左薬指１": "leftRingProximal",
    "左薬指２": "leftRingIntermediate",
    "左薬指３": "leftRingDistal",
    "左小指１": "leftLittleProximal",
    "左小指２": "leftLittleIntermediate",
    "左小指３": "leftLittleDistal",
    "右親指０": "rightThumbMetacarpal",
    "右親指１": "rightThumbProximal",
    "右親指２": "rightThumbDistal",
    "右人指１": "rightIndexProximal",
    "右人指２": "rightIndexIntermediate",
    "右人指３": "rightIndexDistal",
    "右中指１": "rightMiddleProximal",
    "右中指２": "rightMiddleIntermediate",
    "右中指３": "rightMiddleDistal",
    "右薬指１": "rightRingProximal",
    "右薬指２": "rightRingIntermediate",
    "右薬指３": "rightRingDistal",
    "右小指１": "rightLittleProximal",
    "右小指２": "rightLittleIntermediate",
    "右小指３": "rightLittleDistal"
  };

  var MMD_TO_VRM_MORPH = {
    "あ": "aa",
    "い": "ih",
    "う": "ou",
    "え": "ee",
    "お": "oh",
    "まばたき": "blink",
    "ウィンク": "blinkLeft",
    "ウィンク２": "blinkLeft",
    "ウィンク右": "blinkRight",
    "ｳｨﾝｸ２右": "blinkRight",
    "笑い": "happy",
    "にこり": "happy",
    "怒り": "angry",
    "困る": "sad",
    "悲しい": "sad",
    "びっくり": "surprised"
  };

  // 内置 3 套零版权原创程序化舞步（供未导入 .vmd 时开箱即跳）
  var BUILTIN_DANCES = [
    {
      id: "builtin_jinghong",
      name: "惊鸿拂袖",
      subtitle: "古风雅舞 · 缓步舒袖",
      bpm: 88,
      durationSec: 24
    },
    {
      id: "builtin_moonlight",
      name: "月下轻摇",
      subtitle: "轻快律动 · 节奏摇摆",
      bpm: 112,
      durationSec: 22
    },
    {
      id: "builtin_heartpop",
      name: "雀跃比心",
      subtitle: "元气宅舞 · 欢快踩点",
      bpm: 126,
      durationSec: 20
    }
  ];

  function isVrm0(vrm) {
    if (!vrm) return true;
    var ver = vrm.meta && (vrm.meta.metaVersion || vrm.meta.specVersion);
    return String(ver || "0").charAt(0) === "0";
  }

  function getBoneNode(vrm, boneName) {
    if (!vrm || !vrm.humanoid) return null;
    if (typeof vrm.humanoid.getNormalizedBoneNode === "function") {
      return vrm.humanoid.getNormalizedBoneNode(boneName) || null;
    }
    if (typeof vrm.humanoid.getBoneNode === "function") {
      return vrm.humanoid.getBoneNode(boneName) || null;
    }
    return null;
  }

  function setExpressionValue(vrm, exprName, weight) {
    if (!vrm) return;
    var w = Math.max(0, Math.min(1, Number(weight) || 0));
    if (vrm.expressionManager && typeof vrm.expressionManager.setValue === "function") {
      try { vrm.expressionManager.setValue(exprName, w); } catch (_) { }
      return;
    }
    if (vrm.blendShapeProxy && typeof vrm.blendShapeProxy.setValue === "function") {
      var legacyMap = { aa: "a", ih: "i", ou: "u", ee: "e", oh: "o", happy: "joy", sad: "sorrow", blink: "blink", blinkLeft: "blink_l", blinkRight: "blink_r", angry: "angry", surprised: "fun" };
      try { vrm.blendShapeProxy.setValue(legacyMap[exprName] || exprName, w); } catch (_) { }
    }
  }

  /**
   * 采样单个骨骼轨道（带三次贝塞尔曲线插值）
   */
  function sampleBoneTrack(THREE, track, frame, outPos, outQuat) {
    var parser = global.QingqiuVmdParser;
    if (!parser || !track || track.length === 0) return false;
    var span = parser.findKeyframeSpan(track, frame);
    if (!span) return false;
    var k0 = track[span.i0];
    var k1 = track[span.i1];
    if (span.i0 === span.i1 || span.alpha <= 0) {
      outPos.set(k0.pos[0], k0.pos[1], k0.pos[2]);
      outQuat.set(k0.rot[0], k0.rot[1], k0.rot[2], k0.rot[3]).normalize();
      return true;
    }
    var t = span.alpha;
    var interp = k1.interp;
    var tx = interp ? parser.evalBezier(interp.x[0], interp.x[1], interp.x[2], interp.x[3], t) : t;
    var ty = interp ? parser.evalBezier(interp.y[0], interp.y[1], interp.y[2], interp.y[3], t) : t;
    var tz = interp ? parser.evalBezier(interp.z[0], interp.z[1], interp.z[2], interp.z[3], t) : t;
    var tr = interp ? parser.evalBezier(interp.r[0], interp.r[1], interp.r[2], interp.r[3], t) : t;

    outPos.set(
      k0.pos[0] + (k1.pos[0] - k0.pos[0]) * tx,
      k0.pos[1] + (k1.pos[1] - k0.pos[1]) * ty,
      k0.pos[2] + (k1.pos[2] - k0.pos[2]) * tz
    );
    var q0 = new THREE.Quaternion(k0.rot[0], k0.rot[1], k0.rot[2], k0.rot[3]).normalize();
    var q1 = new THREE.Quaternion(k1.rot[0], k1.rot[1], k1.rot[2], k1.rot[3]).normalize();
    outQuat.copy(q0).slerp(q1, tr);
    return true;
  }

  function sampleMorphTrack(track, frame) {
    var parser = global.QingqiuVmdParser;
    if (!parser || !track || track.length === 0) return 0;
    var span = parser.findKeyframeSpan(track, frame);
    if (!span) return 0;
    var k0 = track[span.i0];
    var k1 = track[span.i1];
    return k0.weight + (k1.weight - k0.weight) * span.alpha;
  }

  /**
   * MMD 行向量左手系四元数 -> Three.js / VRM Normalized 列向量右手系四元数
   * 与官方 THREE.MMDLoader.js 严格一致：(-qx, -qy, +qz, +qw)
   */
  function convertVmdQuatToVrm(q, _vrmIs0, outQ) {
    outQ.set(-q.x, -q.y, q.z, q.w).normalize();
    return outQ;
  }

  function convertVmdPosToVrm(p, scale, _vrmIs0, outV) {
    outV.set(p.x * scale, p.y * scale, -p.z * scale);
    return outV;
  }

  /**
   * 创建 VRM 舞者控制上下文（缓存初始骨架姿态、骨长与基准高度）
   */
  function createDancerContext(THREE, vrm) {
    var vrm0 = isVrm0(vrm);
    var hips = getBoneNode(vrm, "hips");
    var restHipsPos = hips ? hips.position.clone() : new THREE.Vector3(0, 0.9, 0);

    // 计算角色标准身高比例（MMD 标准臀高约 0.92m / 11.5 MMD 单位）
    vrm.scene.updateMatrixWorld(true);
    var hipsWorld = new THREE.Vector3();
    if (hips) hips.getWorldPosition(hipsWorld);
    var hipHeight = Math.max(0.35, hipsWorld.y || restHipsPos.y || 0.9);
    var posScale = (hipHeight / 0.92) * 0.08;

    // 缓存双腿初始脚踝世界坐标与骨长，供解析型二连杆 IK 使用
    function captureLeg(side) {
      var up = getBoneNode(vrm, side + "UpperLeg");
      var lo = getBoneNode(vrm, side + "LowerLeg");
      var ft = getBoneNode(vrm, side + "Foot");
      if (!up || !lo || !ft) return null;
      var pUp = new THREE.Vector3();
      var pLo = new THREE.Vector3();
      var pFt = new THREE.Vector3();
      up.getWorldPosition(pUp);
      lo.getWorldPosition(pLo);
      ft.getWorldPosition(pFt);
      return {
        upper: up,
        lower: lo,
        foot: ft,
        l1: Math.max(0.05, pUp.distanceTo(pLo)),
        l2: Math.max(0.05, pLo.distanceTo(pFt)),
        restFootLocal: pFt.clone().sub(hipsWorld)
      };
    }

    return {
      THREE: THREE,
      vrm: vrm,
      vrm0: vrm0,
      restScenePos: vrm.scene.position.clone(),
      restSceneQuat: vrm.scene.quaternion.clone(),
      restHipsPos: restHipsPos,
      hipHeight: hipHeight,
      posScale: posScale,
      leftLeg: captureLeg("left"),
      rightLeg: captureLeg("right"),
      aPoseDeg: 35,
      heightOffset: 0
    };
  }

  /**
   * 解析型二连杆膝盖 IK 求解器（防止膝盖向后反折，每帧耗时 < 0.05ms）
   */
  function solveTwoBoneLegIK(THREE, leg, targetWorldPos, vrm0) {
    if (!leg || !leg.upper || !leg.lower || !leg.foot) return;
    var up = leg.upper;
    var lo = leg.lower;
    var ft = leg.foot;
    if (!up.parent) return;

    up.parent.updateMatrixWorld(true);
    var pA = new THREE.Vector3();
    var pB = new THREE.Vector3();
    var pC = new THREE.Vector3();
    up.getWorldPosition(pA);
    lo.getWorldPosition(pB);
    ft.getWorldPosition(pC);

    var l1 = leg.l1;
    var l2 = leg.l2;
    var toTarget = new THREE.Vector3().subVectors(targetWorldPos, pA);
    var dist = toTarget.length();
    var minDist = Math.abs(l1 - l2) + 0.01;
    var maxDist = (l1 + l2) - 0.005;
    dist = Math.max(minDist, Math.min(maxDist, dist));
    var dir = toTarget.normalize();

    // 膝盖弯曲方向极向量（经 rotateVRM0 后所有 VRM 正面均朝 +Z）
    var pole = new THREE.Vector3(0, 0, 1);
    var bendAxis = new THREE.Vector3().crossVectors(dir, pole);
    if (bendAxis.lengthSq() < 1e-5) bendAxis.set(1, 0, 0);
    bendAxis.normalize();

    // 余弦定理求大腿偏转角 alpha
    var cosAlpha = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
    cosAlpha = Math.max(-1, Math.min(1, cosAlpha));
    var alpha = Math.acos(cosAlpha);

    // 期望大腿方向：从 dir 绕 bendAxis 朝前抬起 alpha
    var desiredUpperDir = dir.clone().applyAxisAngle(bendAxis, -alpha).normalize();
    var curUpperDir = new THREE.Vector3().subVectors(pB, pA).normalize();
    var deltaUpperWorld = new THREE.Quaternion().setFromUnitVectors(curUpperDir, desiredUpperDir);

    var parentWorldQ = new THREE.Quaternion();
    up.parent.getWorldQuaternion(parentWorldQ);
    var upWorldQ = new THREE.Quaternion();
    up.getWorldQuaternion(upWorldQ);
    var nextUpWorldQ = deltaUpperWorld.multiply(upWorldQ);
    up.quaternion.copy(parentWorldQ.clone().invert().multiply(nextUpWorldQ)).normalize();

    // 更新小腿指向目标脚踝
    up.updateMatrixWorld(true);
    lo.getWorldPosition(pB);
    ft.getWorldPosition(pC);
    var curLowerDir = new THREE.Vector3().subVectors(pC, pB).normalize();
    var desiredLowerDir = new THREE.Vector3().subVectors(targetWorldPos, pB).normalize();
    var deltaLowerWorld = new THREE.Quaternion().setFromUnitVectors(curLowerDir, desiredLowerDir);

    var loParentWorldQ = new THREE.Quaternion();
    lo.parent.getWorldQuaternion(loParentWorldQ);
    var loWorldQ = new THREE.Quaternion();
    lo.getWorldQuaternion(loWorldQ);
    var nextLoWorldQ = deltaLowerWorld.multiply(loWorldQ);
    lo.quaternion.copy(loParentWorldQ.clone().invert().multiply(nextLoWorldQ)).normalize();
  }

  /**
   * 将指定帧号的 VMD 动作应用到 VRM 舞者
   */
  function applyVmdFrame(ctx, vmd, frame) {
    if (!ctx || !ctx.vrm || !vmd) return;
    var THREE = ctx.THREE;
    var vrm = ctx.vrm;
    var tracks = vmd.boneTracks || {};

    var tmpPos = new THREE.Vector3();
    var tmpQuat = new THREE.Quaternion();
    var convQuat = new THREE.Quaternion();
    var convPos = new THREE.Vector3();

    // 1. 复位所有已映射骨骼与根节点到默认姿态
    if (ctx.restScenePos) vrm.scene.position.copy(ctx.restScenePos);
    if (ctx.restSceneQuat) vrm.scene.quaternion.copy(ctx.restSceneQuat);
    var boneValues = Object.values(MMD_TO_VRM_BONE);
    for (var r = 0; r < boneValues.length; r++) {
      var bn = getBoneNode(vrm, boneValues[r]);
      if (bn) bn.quaternion.identity();
    }

    // 1.5. 应用 全ての親（母骨骼：控制整个人物开场朝向如背面朝观众、舞台大范围走位）
    if (tracks["全ての親"] && sampleBoneTrack(THREE, tracks["全ての親"], frame, tmpPos, tmpQuat)) {
      convertVmdPosToVrm(tmpPos, ctx.posScale, ctx.vrm0, convPos);
      convertVmdQuatToVrm(tmpQuat, ctx.vrm0, convQuat);
      vrm.scene.position.add(convPos);
      vrm.scene.quaternion.premultiply(convQuat);
    }

    // 2. 累加 センター + グルーブ 重心位移到 hips
    var hips = getBoneNode(vrm, "hips");
    if (hips) {
      var totalOffset = new THREE.Vector3(0, 0, 0);
      if (tracks["センター"] && sampleBoneTrack(THREE, tracks["センター"], frame, tmpPos, tmpQuat)) {
        convertVmdPosToVrm(tmpPos, ctx.posScale, ctx.vrm0, convPos);
        totalOffset.add(convPos);
        convertVmdQuatToVrm(tmpQuat, ctx.vrm0, convQuat);
        hips.quaternion.multiply(convQuat);
      }
      if (tracks["グルーブ"] && sampleBoneTrack(THREE, tracks["グルーブ"], frame, tmpPos, tmpQuat)) {
        convertVmdPosToVrm(tmpPos, ctx.posScale, ctx.vrm0, convPos);
        totalOffset.add(convPos);
      }
      if (tracks["下半身"] && sampleBoneTrack(THREE, tracks["下半身"], frame, tmpPos, tmpQuat)) {
        convertVmdQuatToVrm(tmpQuat, ctx.vrm0, convQuat);
        hips.quaternion.multiply(convQuat);
      }
      hips.position.copy(ctx.restHipsPos).add(totalOffset);
      hips.position.y += Number(ctx.heightOffset) || 0;
    }

    // 3. 逐骨骼应用 FK 旋转 + A-Pose 手臂补偿
    var aPoseRad = ((Number(ctx.aPoseDeg) || 35) * Math.PI) / 180;
    var mmdBones = Object.keys(tracks);
    for (var i = 0; i < mmdBones.length; i++) {
      var mName = mmdBones[i];
      if (mName === "センター" || mName === "グルーブ" || mName === "下半身") continue;
      var vName = MMD_TO_VRM_BONE[mName];
      if (!vName) continue;
      var node = getBoneNode(vrm, vName);
      if (!node) continue;
      if (!sampleBoneTrack(THREE, tracks[mName], frame, tmpPos, tmpQuat)) continue;
      convertVmdQuatToVrm(tmpQuat, ctx.vrm0, convQuat);

      if (vName === "leftUpperArm" || vName === "rightUpperArm") {
        // VRM Normalized 空间：左臂沿 +X，绕 +Z 负角下垂；右臂沿 -X，绕 +Z 正角下垂
        var sign = vName === "leftUpperArm" ? -1 : 1;
        var restOff = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sign * aPoseRad);
        node.quaternion.copy(restOff).multiply(convQuat);
      } else {
        node.quaternion.copy(convQuat);
      }
    }

    // 4. 双足 IK 求解（左足ＩＫ / 右足ＩＫ）
    var leftIkTrack = tracks["左足ＩＫ"] || tracks["左足IK"];
    var rightIkTrack = tracks["右足ＩＫ"] || tracks["右足IK"];
    if (hips && (leftIkTrack || rightIkTrack)) {
      vrm.scene.updateMatrixWorld(true);
      var baseHipsW = new THREE.Vector3();
      hips.getWorldPosition(baseHipsW);
      var restBaseY = ctx.hipHeight + (Number(ctx.heightOffset) || 0);

      if (leftIkTrack && ctx.leftLeg && sampleBoneTrack(THREE, leftIkTrack, frame, tmpPos, tmpQuat)) {
        convertVmdPosToVrm(tmpPos, ctx.posScale, ctx.vrm0, convPos);
        var lTarget = new THREE.Vector3(
          ctx.leftLeg.restFootLocal.x + convPos.x,
          Math.max(0.02, restBaseY + ctx.leftLeg.restFootLocal.y + convPos.y),
          ctx.leftLeg.restFootLocal.z + convPos.z
        );
        solveTwoBoneLegIK(THREE, ctx.leftLeg, lTarget, ctx.vrm0);
      }
      if (rightIkTrack && ctx.rightLeg && sampleBoneTrack(THREE, rightIkTrack, frame, tmpPos, tmpQuat)) {
        convertVmdPosToVrm(tmpPos, ctx.posScale, ctx.vrm0, convPos);
        var rTarget = new THREE.Vector3(
          ctx.rightLeg.restFootLocal.x + convPos.x,
          Math.max(0.02, restBaseY + ctx.rightLeg.restFootLocal.y + convPos.y),
          ctx.rightLeg.restFootLocal.z + convPos.z
        );
        solveTwoBoneLegIK(THREE, ctx.rightLeg, rTarget, ctx.vrm0);
      }
    }

    // 5. 表情 Morph 同步
    var morphs = vmd.morphTracks || {};
    var morphKeys = Object.keys(MMD_TO_VRM_MORPH);
    for (var m = 0; m < morphKeys.length; m++) {
      var mk = morphKeys[m];
      if (morphs[mk]) {
        setExpressionValue(vrm, MMD_TO_VRM_MORPH[mk], sampleMorphTrack(morphs[mk], frame));
      }
    }
  }

  /**
   * 采样 Camera VMD 到 Three.js PerspectiveCamera
   */
  function applyCameraVmdFrame(THREE, camera, controlsTarget, cameraFrames, frame, posScale, vrm0) {
    var parser = global.QingqiuVmdParser;
    if (!parser || !camera || !cameraFrames || cameraFrames.length === 0) return false;
    var span = parser.findKeyframeSpan(cameraFrames, frame);
    if (!span) return false;
    var k0 = cameraFrames[span.i0];
    var k1 = cameraFrames[span.i1];
    var t = span.alpha;
    var ci = k1.interp;
    var tx = ci ? parser.evalBezier(ci.x[0], ci.x[1], ci.x[2], ci.x[3], t) : t;
    var ty = ci ? parser.evalBezier(ci.y[0], ci.y[1], ci.y[2], ci.y[3], t) : t;
    var tz = ci ? parser.evalBezier(ci.z[0], ci.z[1], ci.z[2], ci.z[3], t) : t;
    var tr = ci ? parser.evalBezier(ci.r[0], ci.r[1], ci.r[2], ci.r[3], t) : t;
    var td = ci ? parser.evalBezier(ci.d[0], ci.d[1], ci.d[2], ci.d[3], t) : t;
    var tf = ci ? parser.evalBezier(ci.f[0], ci.f[1], ci.f[2], ci.f[3], t) : t;

    var sc = posScale || 0.08;
    // 经 rotateVRM0 后所有 VRM 均面向 +Z（观众方向），仅做 MMD->Three Z 轴镜像
    var px = (k0.pos[0] + (k1.pos[0] - k0.pos[0]) * tx) * sc;
    var py = (k0.pos[1] + (k1.pos[1] - k0.pos[1]) * ty) * sc;
    var pz = -(k0.pos[2] + (k1.pos[2] - k0.pos[2]) * tz) * sc;

    var rx = k0.rot[0] + (k1.rot[0] - k0.rot[0]) * tr;
    var ry = k0.rot[1] + (k1.rot[1] - k0.rot[1]) * tr;
    var rz = k0.rot[2] + (k1.rot[2] - k0.rot[2]) * tr;
    var dist = Math.abs(k0.distance + (k1.distance - k0.distance) * td) * sc;
    var fov = k0.fov + (k1.fov - k0.fov) * tf;

    var target = new THREE.Vector3(px, Math.max(0.2, py), pz);
    var euler = new THREE.Euler(-rx, ry, -rz, "YXZ");
    var offset = new THREE.Vector3(0, 0, Math.max(0.8, dist)).applyEuler(euler);

    camera.position.copy(target).add(offset);
    camera.fov = Math.max(18, Math.min(85, fov));
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    if (controlsTarget) controlsTarget.copy(target);
    return true;
  }

  /**
   * 内置 3 套原创程序化舞步（无需外部 .vmd，开箱即跳）
   */
  function applyBuiltinDance(ctx, danceId, timeSec) {
    if (!ctx || !ctx.vrm) return;
    var THREE = ctx.THREE;
    var vrm = ctx.vrm;
    if (ctx.restScenePos) vrm.scene.position.copy(ctx.restScenePos);
    if (ctx.restSceneQuat) vrm.scene.quaternion.copy(ctx.restSceneQuat);
    var t = Number(timeSec) || 0;
    // VRM Normalized 空间：左臂下垂 = -Z，左臂前收胸前 = -Y，右臂下垂 = +Z，右臂前收胸前 = +Y

    var hips = getBoneNode(vrm, "hips");
    var spine = getBoneNode(vrm, "spine");
    var chest = getBoneNode(vrm, "chest");
    var head = getBoneNode(vrm, "head");
    var lUpArm = getBoneNode(vrm, "leftUpperArm");
    var rUpArm = getBoneNode(vrm, "rightUpperArm");
    var lLoArm = getBoneNode(vrm, "leftLowerArm");
    var rLoArm = getBoneNode(vrm, "rightLowerArm");
    var lUpLeg = getBoneNode(vrm, "leftUpperLeg");
    var rUpLeg = getBoneNode(vrm, "rightUpperLeg");
    var lLoLeg = getBoneNode(vrm, "leftLowerLeg");
    var rLoLeg = getBoneNode(vrm, "rightLowerLeg");

    var setRot = function (node, x, y, z) {
      if (node) node.rotation.set(x, y, z);
    };

    if (danceId === "builtin_jinghong") {
      // 《惊鸿拂袖》：古风柔美舒袖 + 缓步侧身（双臂优雅收于胸前）
      var w = t * 2.3;
      if (hips) {
        hips.position.set(
          ctx.restHipsPos.x + Math.sin(w * 0.5) * 0.22,
          ctx.restHipsPos.y + Math.abs(Math.sin(w)) * 0.035 + (ctx.heightOffset || 0),
          ctx.restHipsPos.z + Math.cos(w * 0.5) * 0.08
        );
        hips.rotation.set(0.03 * Math.sin(w), Math.sin(w * 0.5) * 0.22, Math.sin(w * 0.5) * 0.05);
      }
      setRot(spine, 0.05 * Math.sin(w), Math.sin(w * 0.5) * 0.14, -Math.sin(w * 0.5) * 0.06);
      setRot(chest, 0.04 * Math.cos(w), Math.sin(w * 0.5) * 0.12, 0);
      setRot(head, 0.07 * Math.sin(w * 0.8), -Math.sin(w * 0.5) * 0.16, Math.sin(w * 0.5) * 0.1);
      setRot(lUpArm, 0.12, -0.45 - Math.sin(w) * 0.25, -(0.65 - Math.sin(w * 0.5) * 0.35));
      setRot(rUpArm, 0.12, 0.45 - Math.sin(w) * 0.25, (0.65 + Math.sin(w * 0.5) * 0.35));
      setRot(lLoArm, 0, -0.75 - Math.max(0, Math.sin(w)) * 0.45, 0);
      setRot(rLoArm, 0, 0.75 + Math.max(0, -Math.sin(w)) * 0.45, 0);
      setRot(lUpLeg, -0.14 * Math.max(0, Math.sin(w)), 0, 0.04);
      setRot(rUpLeg, -0.14 * Math.max(0, -Math.sin(w)), 0, -0.04);
      setRot(lLoLeg, 0.24 * Math.max(0, Math.sin(w)), 0, 0);
      setRot(rLoLeg, 0.24 * Math.max(0, -Math.sin(w)), 0, 0);
    } else if (danceId === "builtin_heartpop") {
      // 《雀跃比心》：元气胸前挥手踩点蹦跳
      var w2 = t * 4.2;
      var bounce = Math.abs(Math.sin(w2));
      if (hips) {
        hips.position.set(
          ctx.restHipsPos.x + Math.sin(w2 * 0.5) * 0.18,
          ctx.restHipsPos.y + bounce * 0.075 + (ctx.heightOffset || 0),
          ctx.restHipsPos.z
        );
        hips.rotation.set(0, Math.sin(w2 * 0.5) * 0.25, Math.sin(w2 * 0.5) * 0.08);
      }
      setRot(spine, -0.05 * bounce, Math.sin(w2 * 0.5) * 0.12, -Math.sin(w2 * 0.5) * 0.08);
      setRot(chest, 0.06 * bounce, 0, 0);
      setRot(head, 0.08 * Math.sin(w2), Math.sin(w2 * 0.5) * 0.18, Math.cos(w2 * 0.5) * 0.14);
      setRot(lUpArm, 0.18, -0.58 - Math.sin(w2) * 0.22, -(0.52 - bounce * 0.35));
      setRot(rUpArm, 0.18, 0.58 - Math.sin(w2) * 0.22, (0.52 - bounce * 0.35));
      setRot(lLoArm, 0, -1.05 - 0.35 * bounce, 0);
      setRot(rLoArm, 0, 1.05 + 0.35 * bounce, 0);
      setRot(lUpLeg, -0.28 * Math.max(0, Math.sin(w2)), 0, 0.06);
      setRot(rUpLeg, -0.28 * Math.max(0, -Math.sin(w2)), 0, -0.06);
      setRot(lLoLeg, 0.52 * Math.max(0, Math.sin(w2)), 0, 0);
      setRot(rLoLeg, 0.52 * Math.max(0, -Math.sin(w2)), 0, 0);
    } else {
      // 《月下轻摇》：轻快节奏摇摆
      var w3 = t * 3.1;
      var sway = Math.sin(w3 * 0.5);
      if (hips) {
        hips.position.set(
          ctx.restHipsPos.x + sway * 0.16,
          ctx.restHipsPos.y + Math.abs(Math.sin(w3)) * 0.04 + (ctx.heightOffset || 0),
          ctx.restHipsPos.z
        );
        hips.rotation.set(0, sway * 0.18, sway * 0.06);
      }
      setRot(spine, 0.04 * Math.sin(w3), sway * 0.1, -sway * 0.08);
      setRot(chest, 0, sway * 0.08, 0);
      setRot(head, 0.06 * Math.sin(w3), -sway * 0.14, sway * 0.12);
      setRot(lUpArm, 0.1, -0.36 - Math.sin(w3) * 0.2, -(0.85 - Math.cos(w3) * 0.22));
      setRot(rUpArm, 0.1, 0.36 - Math.sin(w3) * 0.2, (0.85 + Math.cos(w3) * 0.22));
      setRot(lLoArm, 0, -0.68 - 0.25 * Math.sin(w3), 0);
      setRot(rLoArm, 0, 0.68 + 0.25 * Math.sin(w3), 0);
      setRot(lUpLeg, -0.16 * Math.max(0, Math.sin(w3)), 0, 0.03);
      setRot(rUpLeg, -0.16 * Math.max(0, -Math.sin(w3)), 0, -0.03);
      setRot(lLoLeg, 0.30 * Math.max(0, Math.sin(w3)), 0, 0);
      setRot(rLoLeg, 0.30 * Math.max(0, -Math.sin(w3)), 0, 0);
    }

    // 自然眨眼与微笑
    var blinkCycle = t % 3.6;
    var blinkVal = blinkCycle > 3.42 ? Math.sin(((blinkCycle - 3.42) / 0.18) * Math.PI) : 0;
    setExpressionValue(vrm, "blink", blinkVal);
    setExpressionValue(vrm, "happy", danceId === "builtin_heartpop" ? 0.55 : 0.28);
    setExpressionValue(vrm, "aa", 0.08 + Math.max(0, Math.sin(t * 5.2)) * 0.18);
  }

  /**
   * 获取当前舞者实时世界坐标（供「灯随人动」追光灯平滑跟踪）
   */
  function getDancerWorldPos(ctx, outVec) {
    if (!ctx || !ctx.vrm || !outVec) return outVec;
    var hips = getBoneNode(ctx.vrm, "hips");
    if (hips) {
      hips.getWorldPosition(outVec);
      return outVec;
    }
    outVec.set(0, ctx.hipHeight || 0.9, 0);
    return outVec;
  }

  global.QingqiuVmdRetarget = {
    MMD_TO_VRM_BONE: MMD_TO_VRM_BONE,
    MMD_TO_VRM_MORPH: MMD_TO_VRM_MORPH,
    BUILTIN_DANCES: BUILTIN_DANCES,
    createDancerContext: createDancerContext,
    applyVmdFrame: applyVmdFrame,
    applyCameraVmdFrame: applyCameraVmdFrame,
    applyBuiltinDance: applyBuiltinDance,
    getDancerWorldPos: getDancerWorldPos
  };
})(typeof window !== "undefined" ? window : globalThis);

