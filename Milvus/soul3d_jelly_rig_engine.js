/**
 * Milvus/soul3d_jelly_rig_engine.js
 * 「东汉工坊 · 3D 魂魂捏捏」独立柔体果冻物理 + 手部绑骨挥动 + 水润戳捏音效引擎
 *
 * 架构特性：
 * 1. 零改动 app.min.js，兼容经典 <script>（支持 file:// 零 CORS）与 CommonJS 单元测试
 * 2. 手部层级肩关节绑骨（leftShoulderPivot / rightShoulderPivot），支持 idle / wave / cheer / shy 4 种平滑动作，兼容武器握持姿态
 * 3. GPU 顶点位移驱动的粘弹性果冻慢回弹物理（Kelvin-Voigt 慢回弹记忆形变 + 欠阻尼 Q 弹余震 + 体积守恒 Squash & Stretch），不修改 CPU 雕塑顶点缓冲
 * 4. 纯 WebAudio 三层水润戳捏音效合成器（水润泡音 + 低频软弹颤音 + 水膜轻触瞬态），离线零外部音频依赖
 * 5. 全程零 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Soul3DJellyRigEngine = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var MAX_POKES = 4;

  // ==================== 1. 纯 WebAudio 水润戳捏音效合成器 ====================

  function createWetJellyAudioEngine() {
    var ctx = null;
    var muted = false;

    function ensureContext() {
      if (muted || typeof window === "undefined") return null;
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
        } catch (_) {
          return null;
        }
      }
      if (ctx.state === "suspended") {
        try { ctx.resume(); } catch (_) {}
      }
      return ctx;
    }

    function unlock() {
      ensureContext();
    }

    function setMuted(flag) {
      muted = Boolean(flag);
    }

    function isMuted() {
      return muted;
    }

    function playPoke(strength) {
      var ac = ensureContext();
      if (!ac) return false;
      var s = Math.max(0.35, Math.min(1.4, Number(strength) || 1.0));
      var now = ac.currentTime;
      var pitchRand = 0.88 + Math.random() * 0.24;

      try {
        // 层 1：水润泡音“啵啾”主声部（先压低再上挑回落的共振频率包络）
        var osc1 = ac.createOscillator();
        var filter1 = ac.createBiquadFilter();
        var gain1 = ac.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(245 * pitchRand, now);
        osc1.frequency.exponentialRampToValueAtTime(175 * pitchRand, now + 0.032);
        osc1.frequency.exponentialRampToValueAtTime(590 * pitchRand, now + 0.105);
        osc1.frequency.exponentialRampToValueAtTime(340 * pitchRand, now + 0.19);

        filter1.type = "bandpass";
        filter1.frequency.setValueAtTime(920 * pitchRand, now);
        filter1.Q.setValueAtTime(4.8, now);

        gain1.gain.setValueAtTime(0.001, now);
        gain1.gain.linearRampToValueAtTime(0.24 * s, now + 0.014);
        gain1.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);

        osc1.connect(filter1);
        filter1.connect(gain1);
        gain1.connect(ac.destination);
        osc1.start(now);
        osc1.stop(now + 0.22);

        // 层 2：果冻低频软弹震颤（带轻微 LFO 振幅颤动）
        var osc2 = ac.createOscillator();
        var lfo = ac.createOscillator();
        var lfoGain = ac.createGain();
        var gain2 = ac.createGain();
        osc2.type = "triangle";
        osc2.frequency.setValueAtTime(112 * pitchRand, now);
        osc2.frequency.exponentialRampToValueAtTime(64 * pitchRand, now + 0.24);

        lfo.type = "sine";
        lfo.frequency.setValueAtTime(13.5, now);
        lfoGain.gain.setValueAtTime(0.045 * s, now);

        gain2.gain.setValueAtTime(0.001, now);
        gain2.gain.linearRampToValueAtTime(0.16 * s, now + 0.018);
        gain2.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

        lfo.connect(lfoGain);
        lfoGain.connect(gain2.gain);
        osc2.connect(gain2);
        gain2.connect(ac.destination);
        osc2.start(now);
        lfo.start(now);
        osc2.stop(now + 0.29);
        lfo.stop(now + 0.29);

        // 层 3：湿润表层水膜瞬态微响（24ms 高通滤波噪声）
        var bufLen = Math.max(1, Math.floor(ac.sampleRate * 0.026));
        var noiseBuf = ac.createBuffer(1, bufLen, ac.sampleRate);
        var ch = noiseBuf.getChannelData(0);
        for (var i = 0; i < bufLen; i++) {
          var env = 1 - i / bufLen;
          ch[i] = (Math.random() * 2 - 1) * env * env;
        }
        var noiseSrc = ac.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        var hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(2600, now);
        var gain3 = ac.createGain();
        gain3.gain.setValueAtTime(0.055 * s, now);
        gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

        noiseSrc.connect(hp);
        hp.connect(gain3);
        gain3.connect(ac.destination);
        noiseSrc.start(now);
        noiseSrc.stop(now + 0.028);
        return true;
      } catch (_) {
        return false;
      }
    }

    function playWaveChime() {
      var ac = ensureContext();
      if (!ac) return false;
      var now = ac.currentTime;
      try {
        var freqs = [587.3, 880.0];
        for (var i = 0; i < freqs.length; i++) {
          var osc = ac.createOscillator();
          var g = ac.createGain();
          osc.type = "sine";
          var t0 = now + i * 0.065;
          osc.frequency.setValueAtTime(freqs[i], t0);
          osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.04, t0 + 0.14);
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.065, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.18);
          osc.connect(g);
          g.connect(ac.destination);
          osc.start(t0);
          osc.stop(t0 + 0.19);
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    return {
      unlock: unlock,
      setMuted: setMuted,
      isMuted: isMuted,
      playPoke: playPoke,
      playWaveChime: playWaveChime
    };
  }

  // ==================== 2. 粘弹性果冻慢回弹柔体物理求解器 ====================

  function createJellyPhysicsController(THREE) {
    var pokes = [];
    for (var i = 0; i < MAX_POKES; i++) {
      pokes.push({
        active: false,
        pos: new THREE.Vector3(0, 0, 0),
        normal: new THREE.Vector3(0, 0, 1),
        indent: 0,
        vel: 0,
        slowCreep: 0,
        age: 0
      });
    }
    var nextSlot = 0;

    // 全局体积守恒挤压回弹（慢回弹 + Q 弹余震）
    var squash = 0;
    var squashVel = 0;
    var squashCreep = 0;
    var recentPokeCount = 0;
    var lastPokeAt = 0;

    function createUniforms() {
      var posArr = [];
      var normArr = [];
      var ampArr = [];
      var ageArr = [];
      for (var i = 0; i < MAX_POKES; i++) {
        posArr.push(new THREE.Vector3(0, 0, 0));
        normArr.push(new THREE.Vector3(0, 0, 1));
        ampArr.push(0.0);
        ageArr.push(0.0);
      }
      return {
        uPokePos: { value: posArr },
        uPokeNormal: { value: normArr },
        uPokeAmp: { value: ampArr },
        uPokeAge: { value: ageArr },
        uJellyGloss: { value: 1.0 }
      };
    }

    function triggerPoke(localPos, localNormal, strength) {
      var s = Math.max(0.35, Math.min(1.5, Number(strength) || 1.0));
      // 优先选择非活跃槽位，否则覆盖轮询槽位
      var slotIdx = -1;
      for (var i = 0; i < MAX_POKES; i++) {
        if (!pokes[i].active) { slotIdx = i; break; }
      }
      if (slotIdx < 0) {
        slotIdx = nextSlot % MAX_POKES;
        nextSlot++;
      }
      var p = pokes[slotIdx];
      p.active = true;
      p.pos.copy(localPos);
      p.normal.copy(localNormal).normalize();
      // 瞬间向内柔弹初速 + 粘弹性慢回弹记忆凹痕
      p.indent = Math.min(0.42, p.indent * 0.35 + 0.14 * s);
      p.vel = 2.65 * s;
      p.slowCreep = Math.min(0.48, p.slowCreep * 0.4 + 0.30 * s);
      p.age = 0;

      // 全局整体 Q 弹挤压
      squashVel += 1.85 * s;
      squashCreep = Math.min(0.16, squashCreep + 0.085 * s);

      var now = Date.now();
      if (now - lastPokeAt < 1800) recentPokeCount++;
      else recentPokeCount = 1;
      lastPokeAt = now;

      return { slotIndex: slotIdx, comboCount: recentPokeCount };
    }

    function triggerBounce(strength) {
      var s = Math.max(0.3, Math.min(1.4, Number(strength) || 0.85));
      squashVel += 2.1 * s;
      squashCreep = Math.min(0.14, squashCreep + 0.06 * s);
    }

    function step(rawDt) {
      var dt = Math.min(0.05, Math.max(0.001, Number(rawDt) || 0.016));

      // 1. 更新每个局部戳击点的粘弹性慢回弹
      var kFast = 54.0;   // 果冻 Q 弹刚度
      var cFast = 5.2;    // 果冻欠阻尼系数（保留 2~3 次水润余震）
      var creepDecay = Math.exp(-1.55 * dt); // 慢回弹记忆释放（~1.8 秒徐徐复原）

      for (var i = 0; i < MAX_POKES; i++) {
        var p = pokes[i];
        if (!p.active) continue;
        p.age += dt;
        var acc = -kFast * p.indent - cFast * p.vel;
        p.vel += acc * dt;
        p.indent += p.vel * dt;
        p.slowCreep *= creepDecay;

        if (Math.abs(p.indent) < 0.0015 && Math.abs(p.vel) < 0.004 && p.slowCreep < 0.002 && p.age > 0.35) {
          p.active = false;
          p.indent = 0;
          p.vel = 0;
          p.slowCreep = 0;
          p.age = 0;
        }
      }

      // 2. 更新全局体积守恒 Squash & Stretch
      var sqAcc = -46.0 * squash - 5.4 * squashVel;
      squashVel += sqAcc * dt;
      squash += squashVel * dt;
      squashCreep *= Math.exp(-1.75 * dt);

      var totalSquash = Math.max(-0.14, Math.min(0.20, squash * 0.42 + squashCreep));
      return {
        scaleY: 1.0 - totalSquash,
        scaleXZ: 1.0 + totalSquash * 0.56
      };
    }

    function syncUniforms(uniforms) {
      if (!uniforms || !uniforms.uPokeAmp) return;
      for (var i = 0; i < MAX_POKES; i++) {
        var p = pokes[i];
        uniforms.uPokePos.value[i].copy(p.pos);
        uniforms.uPokeNormal.value[i].copy(p.normal);
        // 慢回弹凹痕 + Q 弹余震合成最终凹陷幅值
        uniforms.uPokeAmp.value[i] = p.active ? Math.max(-0.22, Math.min(0.55, p.slowCreep + p.indent * 0.62)) : 0.0;
        uniforms.uPokeAge.value[i] = p.active ? p.age : 0.0;
      }
    }

    function getDebugState() {
      return {
        activePokes: pokes.filter(function (p) { return p.active; }).length,
        maxAmp: pokes.reduce(function (m, p) { return Math.max(m, p.active ? (p.slowCreep + Math.abs(p.indent)) : 0); }, 0),
        squashCreep: squashCreep
      };
    }

    return {
      MAX_POKES: MAX_POKES,
      createUniforms: createUniforms,
      triggerPoke: triggerPoke,
      triggerBounce: triggerBounce,
      step: step,
      syncUniforms: syncUniforms,
      getDebugState: getDebugState
    };
  }

  // ==================== 3. 手部肩关节层级绑骨与基础挥动动作 ====================

  function createHandRigController(THREE, opts) {
    var o = opts || {};
    var torsoScaleGroup = o.torsoScaleGroup;
    var leftHandMesh = o.leftHandMesh;
    var rightHandMesh = o.rightHandMesh;
    var armArcMesh = o.armArcMesh || null;
    var getState = typeof o.getState === "function" ? o.getState : function () { return {}; };

    var leftShoulderPivot = new THREE.Group();
    leftShoulderPivot.name = "soul3d_left_shoulder_bone";
    var rightShoulderPivot = new THREE.Group();
    rightShoulderPivot.name = "soul3d_right_shoulder_bone";

    var leftShoulderBase = new THREE.Vector3(-0.46, -0.06, 0.32);
    var rightShoulderBase = new THREE.Vector3(0.90, -0.04, 0.70);

    leftShoulderPivot.position.copy(leftShoulderBase);
    rightShoulderPivot.position.copy(rightShoulderBase);

    if (torsoScaleGroup) {
      torsoScaleGroup.add(leftShoulderPivot);
      torsoScaleGroup.add(rightShoulderPivot);
    }

    var leftBaseLocalPos = new THREE.Vector3(-0.46, -0.09, 0.03);
    var rightBaseLocalPos = new THREE.Vector3(-0.05, -0.12, 0.42);
    var leftBaseRot = new THREE.Euler(0.2, 0.4, -0.45);
    var rightBaseRot = new THREE.Euler(-0.15, -0.35, -0.52);

    function attachHandsToPivots() {
      if (leftHandMesh && leftHandMesh.parent !== leftShoulderPivot) {
        var lp = leftHandMesh.position.clone();
        var lr = leftHandMesh.rotation.clone();
        if (leftHandMesh.parent) leftHandMesh.parent.remove(leftHandMesh);
        leftShoulderPivot.add(leftHandMesh);
        leftBaseLocalPos.copy(lp).sub(leftShoulderBase);
        leftBaseRot.copy(lr);
        leftHandMesh.position.copy(leftBaseLocalPos);
        leftHandMesh.rotation.copy(leftBaseRot);
      }
      if (rightHandMesh && rightHandMesh.parent !== rightShoulderPivot) {
        var rp = rightHandMesh.position.clone();
        var rr = rightHandMesh.rotation.clone();
        if (rightHandMesh.parent) rightHandMesh.parent.remove(rightHandMesh);
        rightShoulderPivot.add(rightHandMesh);
        rightBaseLocalPos.copy(rp).sub(rightShoulderBase);
        rightBaseRot.copy(rr);
        rightHandMesh.position.copy(rightBaseLocalPos);
        rightHandMesh.rotation.copy(rightBaseRot);
      }
    }

    // 供 rebuildWeapon() 设置完 leftHandMesh 世界/躯干局部坐标后调用，重新校准肩关节本地偏移
    function syncFromWeaponPose() {
      if (!leftHandMesh) return;
      // 如果外部代码直接改了 leftHandMesh.position（以为父级是 torsoScaleGroup），将其转为肩关节相对坐标
      var curPos = leftHandMesh.position.clone();
      leftBaseLocalPos.copy(curPos).sub(leftShoulderBase);
      leftBaseRot.copy(leftHandMesh.rotation);
      leftHandMesh.position.copy(leftBaseLocalPos);
      leftHandMesh.rotation.copy(leftBaseRot);
    }

    attachHandsToPivots();

    // 动作状态机：idle | wave | cheer | shy
    var actionName = "idle";
    var actionElapsed = 0;
    var actionDuration = 2.6;
    var blendWeight = 0;

    function triggerAction(name, durationSec) {
      var valid = ["idle", "wave", "cheer", "shy"];
      actionName = valid.indexOf(name) >= 0 ? name : "wave";
      actionElapsed = 0;
      actionDuration = Math.max(0.8, Number(durationSec) || (actionName === "cheer" ? 2.4 : 2.6));
    }

    function update(rawDt, elapsedSec, breathAmp) {
      var dt = Math.min(0.05, Math.max(0.001, Number(rawDt) || 0.016));
      var t = Number(elapsedSec) || 0;
      var amp = breathAmp !== undefined ? breathAmp : 1.0;

      if (actionName !== "idle") {
        actionElapsed += dt;
        if (actionElapsed >= actionDuration) {
          actionName = "idle";
          actionElapsed = 0;
        }
      }

      var targetWeight = actionName === "idle" ? 0.0 : 1.0;
      if (actionName !== "idle" && actionDuration - actionElapsed < 0.45) {
        targetWeight = Math.max(0, (actionDuration - actionElapsed) / 0.45);
      }
      blendWeight += (targetWeight - blendWeight) * Math.min(1, dt * 10.0);

      var st = getState() || {};
      var leftHoldingWeapon = Boolean(st.weaponStyle && st.weaponStyle !== "none" && st.weaponPose === "hand");

      // 待机微呼吸摆动
      var idleL_Z = Math.sin(t * 2.0) * 0.055 * amp * (leftHoldingWeapon ? 0.35 : 1.0);
      var idleL_X = Math.cos(t * 1.6) * 0.03 * amp * (leftHoldingWeapon ? 0.3 : 1.0);
      var idleR_Z = Math.sin(t * 2.0 + 0.6) * 0.045 * amp;
      var idleR_X = Math.cos(t * 1.6 + 0.6) * 0.025 * amp;

      var actL_X = 0, actL_Y = 0, actL_Z = 0;
      var actR_X = 0, actR_Y = 0, actR_Z = 0;
      var rightLiftPosX = 0, rightLiftPosY = 0, rightLiftPosZ = 0;

      if (blendWeight > 0.005) {
        var waveOsc = Math.sin(actionElapsed * 10.5);
        var slowOsc = Math.sin(actionElapsed * 5.2);
        if (actionName === "wave") {
          // 右手高举到右侧俏皮挥手
          actR_Z = 0.78 + waveOsc * 0.36;
          actR_X = -0.22 + Math.cos(actionElapsed * 10.5) * 0.10;
          actR_Y = 0.28;
          rightLiftPosX = 0.38;
          rightLiftPosY = 0.28;
          rightLiftPosZ = -0.18;
          // 左手若未持武器，也配合轻幅呼应摆动
          if (!leftHoldingWeapon) {
            actL_Z = -0.18 + slowOsc * 0.14;
            actL_X = 0.08;
          }
        } else if (actionName === "cheer") {
          // 双手欢呼交替上下挥舞
          actR_Z = 0.92 + Math.sin(actionElapsed * 11.0) * 0.30;
          actR_X = -0.18;
          rightLiftPosX = 0.34;
          rightLiftPosY = 0.36;
          rightLiftPosZ = -0.15;
          if (!leftHoldingWeapon) {
            actL_Z = -0.85 + Math.sin(actionElapsed * 11.0 + Math.PI) * 0.30;
            actL_X = -0.16;
          } else {
            actL_Z = -0.22 + Math.sin(actionElapsed * 8.0) * 0.10;
          }
        } else if (actionName === "shy") {
          // 害羞轻晃
          actR_Z = -0.14 + Math.sin(actionElapsed * 7.5) * 0.14;
          actR_X = 0.12;
          if (!leftHoldingWeapon) {
            actL_Z = 0.16 + Math.sin(actionElapsed * 7.5 + 1.2) * 0.14;
            actL_X = 0.10;
          }
        }
      }

      leftShoulderPivot.rotation.set(
        idleL_X + actL_X * blendWeight,
        actL_Y * blendWeight,
        idleL_Z + actL_Z * blendWeight
      );
      rightShoulderPivot.rotation.set(
        idleR_X + actR_X * blendWeight,
        actR_Y * blendWeight,
        idleR_Z + actR_Z * blendWeight
      );
      rightShoulderPivot.position.set(
        rightShoulderBase.x + rightLiftPosX * blendWeight,
        rightShoulderBase.y + rightLiftPosY * blendWeight,
        rightShoulderBase.z + rightLiftPosZ * blendWeight
      );

      // 右手抬起挥动时平滑隐藏胸前 C 形静态高光线，回落后恢复
      if (armArcMesh) {
        var rightLifted = (actionName === "wave" || actionName === "cheer") && blendWeight > 0.18;
        if (rightHandMesh && rightHandMesh.visible) {
          armArcMesh.visible = !rightLifted;
        }
      }
    }

    function getActionState() {
      return { actionName: actionName, blendWeight: blendWeight, rightRotZ: rightShoulderPivot.rotation.z };
    }

    return {
      leftShoulderPivot: leftShoulderPivot,
      rightShoulderPivot: rightShoulderPivot,
      syncFromWeaponPose: syncFromWeaponPose,
      triggerAction: triggerAction,
      update: update,
      getActionState: getActionState
    };
  }

  return {
    version: "1.0.0",
    MAX_POKES: MAX_POKES,
    createWetJellyAudioEngine: createWetJellyAudioEngine,
    createJellyPhysicsController: createJellyPhysicsController,
    createHandRigController: createHandRigController
  };
});

