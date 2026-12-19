/**
 * Milvus/cottage_first_person.js (v1.0)
 * 「广陵王府 · 第一视角漫步游览控制器」（独立模块，零 Emoji）
 *
 * 核心能力：
 *  1. 手机端左下角半透明虚拟摇杆 + 单指划屏 360° 自由环顾；PC 同步支持 WASD / 方向键。
 *  2. 动态地形高度贴合 sampleGroundHeight(x, z)：走上栖霞高楼台阶自动登堂、跨过曲水拱桥随桥面起伏。
 *  3. 软碰撞防穿模：围墙边界钳制、避开深水池区（允许沿拱桥跨池）、避开高楼实体后墙/左墙。
 *  4. 柔和脚步呼吸起伏，绝不眩晕。
 * 导出：window.CottageWorld.FirstPerson
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  var EYE_HEIGHT = 1.48;
  var EYE_HEIGHT_F2 = 1.24;
  var F2_FLOOR_Y = 4.3;
  var WALK_SPEED = 4.2;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // 根据世界坐标 (x, z) 计算当前脚下真实地面高度
  function sampleGroundHeight(x, z) {
    // 1. 栖霞高楼正堂室内与前廊高台（manor 位于 z = -3.5，宽 8.2，深 6.2）
    if (x >= -3.9 && x <= 3.9 && z >= -6.3 && z <= -0.55) {
      return 0.96;
    }
    // 2. 栖霞高楼前阶（z ∈ [-0.55, 0.35], x ∈ [-1.45, 1.45]）平滑抬升
    if (x >= -1.45 && x <= 1.45 && z > -0.55 && z <= 0.4) {
      var tStep = 1 - (z + 0.55) / 0.95;
      return 0.16 + clamp(tStep, 0, 1) * 0.8;
    }
    // 2b. 西厢·霓裳寝殿室内（中心 -7.2, -6.2，宽 5.2 深 4.8 => x∈[-9.6,-4.8], z∈[-8.4,-3.8]）
    if (x >= -9.6 && x <= -4.8 && z >= -8.4 && z <= -3.8) {
      return 0.46;
    }
    if (x >= -8.4 && x <= -6.0 && z > -3.8 && z <= -3.1) {
      var tWest = 1 - (z + 3.8) / 0.7;
      return 0.16 + clamp(tWest, 0, 1) * 0.3;
    }
    // 2c. 北后庭·竹韵戏坊戏台（中心 0, -13.6，宽 4.8 深 3.1 => x∈[-2.4,2.4], z∈[-15.1,-12.0]）
    if (x >= -2.4 && x <= 2.4 && z >= -15.1 && z <= -12.0) {
      return 0.56;
    }
    if (x >= -0.85 && x <= 0.85 && z > -12.0 && z <= -11.3) {
      var tTh = 1 - (z + 12.0) / 0.7;
      return 0.16 + clamp(tTh, 0, 1) * 0.4;
    }
    // 2d. 北后庭观花高台与五阶石梯（world x ∈ [2.6, 5.2], z ∈ [-15.4, -12.6]）
    if (x >= 2.6 && x <= 5.2 && z >= -15.4 && z <= -14.0) {
      return 0.94;
    }
    if (x >= 3.1 && x <= 4.7 && z > -14.0 && z <= -12.6) {
      var tFl = 1 - (z + 14.0) / 1.4;
      return 0.16 + clamp(tFl, 0, 1) * 0.78;
    }
    // 3. 曲水锦园青石拱桥（garden 位于 x = 6.8, z = 1.4，桥在 local z=0.4 => world z=1.8，宽 5.0）
    if (x >= 4.2 && x <= 9.4 && z >= 1.0 && z <= 2.6) {
      var relX = (x - 6.8) / 2.5;
      var arch = Math.max(0, 1 - relX * relX) * 0.58;
      return 0.24 + arch;
    }
    // 4. 默认庭院与官道地面
    return 0.16;
  }

  // 软碰撞检测：判断是否允许踏入 (x, z)
  function isWalkable(x, z) {
    // 王府四周围墙范围（含西麓花圃扩建区 x ∈ [-19.9, -10.6], z ∈ [-9.8, 7.8] 与月洞门 z ∈ [-2.1, 0.7]）
    if (x < -19.9 || x > 9.9 || z < -17.3 || z > 10.6) return false;
    if (x < -10.1 && (z < -9.8 || z > 7.8)) return false;
    if (x < -10.1 && x > -11.0 && (z < -2.1 || z > 0.7)) return false;
    // 栖霞高楼后墙与左墙实体阻挡
    if (x >= -4.1 && x <= 4.1 && z <= -6.15 && z >= -6.8) return false;
    if (x <= -3.1 && x >= -4.1 && z >= -6.4 && z <= -0.8) return false;
    // 栖霞高楼高台左右边缘（非台阶处不能直接穿墙爬上）
    if (x >= -4.1 && x <= 4.1 && z > -0.65 && z < 0.05 && Math.abs(x) > 1.45) return false;
    // 西厢北后墙与西墙实体阻挡（南廊自由出入）
    if (x >= -9.8 && x <= -4.6 && z <= -8.2 && z >= -8.7) return false;
    if (x <= -9.45 && x >= -9.9 && z >= -8.6 && z <= -3.9) return false;
    // 曲水锦园深水莲池（x ∈ [4.5, 9.1], z ∈ [-1.6, 5.2]，但拱桥区 z ∈ [1.0, 2.6] 可通行！）
    if (x >= 4.5 && x <= 9.1 && z >= -1.6 && z <= 5.2 && (z < 1.0 || z > 2.6)) return false;
    return true;
  }

  // 二层观星书阁与观景回廊可行走区（manor 位于 z = -3.5，二层回廊宽 7.2，深 -5.35..-1.25）
  function isWalkableF2(x, z) {
    if (x < -3.15 || x > 3.15 || z < -5.35 || z > -1.25) return false;
    return true;
  }

  function createController(camera, opts) {
    var active = false;
    var currentFloor = 1;
    var pos = { x: 0, y: 0.16 + EYE_HEIGHT, z: 9.6 };
    var yaw = 0;      // 0 = 朝向 -Z（正对栖霞高楼）
    var pitch = 0.04;
    var bobPhase = 0;

    var joyVec = { x: 0, y: 0 }; // 虚拟摇杆 [-1..1]
    var keys = {};

    function onKeyDown(e) {
      if (!active) return;
      keys[e.code] = true;
    }
    function onKeyUp(e) {
      keys[e.code] = false;
    }
    if (typeof global.addEventListener === "function") {
      global.addEventListener("keydown", onKeyDown);
      global.addEventListener("keyup", onKeyUp);
    }

    function enter(spawnKey) {
      active = true;
      var spawns = {
        gate:   { x: 0,    z: 9.6,   yaw: 0,     pitch: 0.04,  floor: 1 },
        manor:  { x: 0,    z: 1.6,   yaw: 0,     pitch: 0.08,  floor: 1 },
        garden: { x: 3.4,  z: 1.8,   yaw: -1.52, pitch: -0.04, floor: 1 },
        farm:   { x: -3.2, z: 1.8,   yaw: 1.52,  pitch: -0.06, floor: 1 },
        inside:   { x: 0,    z: -1.2,  yaw: 0,     pitch: 0.0,   floor: 1 },
        westwing: { x: -7.2, z: -4.2,  yaw: 0,     pitch: 0.02,  floor: 1 },
        theater:  { x: 0,    z: -9.8,  yaw: 0,     pitch: 0.04,  floor: 1 },
        floor2:   { x: 0.18, z: -2.05, yaw: 0,     pitch: -0.06, floor: 2 }
      };
      var sp = spawns[spawnKey] || spawns.gate;
      currentFloor = sp.floor || 1;
      pos.x = sp.x;
      pos.z = sp.z;
      pos.y = currentFloor === 2 ? (F2_FLOOR_Y + EYE_HEIGHT_F2) : (sampleGroundHeight(pos.x, pos.z) + EYE_HEIGHT);
      yaw = sp.yaw;
      pitch = sp.pitch;
      bobPhase = 0;
      applyCamera();
    }

    function setFloor(floorNum) {
      if (!active) return;
      if (floorNum === 2) {
        enter("floor2");
      } else {
        enter("inside");
      }
    }

    function exit() {
      active = false;
      joyVec.x = 0;
      joyVec.y = 0;
      keys = {};
    }

    function teleport(key) {
      if (!active) return;
      enter(key);
    }

    function lookDelta(dx, dy) {
      if (!active) return;
      yaw -= dx * 0.0052;
      pitch = clamp(pitch - dy * 0.0045, -0.72, 0.96);
    }

    function setJoystick(nx, ny) {
      joyVec.x = clamp(nx, -1, 1);
      joyVec.y = clamp(ny, -1, 1);
    }

    function applyCamera() {
      var bobY = Math.sin(bobPhase) * 0.032;
      camera.position.set(pos.x, pos.y + bobY, pos.z);
      var lookX = pos.x - Math.sin(yaw) * Math.cos(pitch);
      var lookY = pos.y + bobY + Math.sin(pitch);
      var lookZ = pos.z - Math.cos(yaw) * Math.cos(pitch);
      camera.lookAt(lookX, lookY, lookZ);
    }

    function update(dt) {
      if (!active) return;
      var stepDt = Math.min(0.05, dt || 0.016);
      var moveForward = -joyVec.y;
      var moveRight = joyVec.x;

      if (keys.KeyW || keys.ArrowUp) moveForward += 1;
      if (keys.KeyS || keys.ArrowDown) moveForward -= 1;
      if (keys.KeyD || keys.ArrowRight) moveRight += 1;
      if (keys.KeyA || keys.ArrowLeft) moveRight -= 1;

      var mag = Math.hypot(moveForward, moveRight);
      if (mag > 0.05) {
        if (mag > 1) { moveForward /= mag; moveRight /= mag; }
        var fwdX = -Math.sin(yaw);
        var fwdZ = -Math.cos(yaw);
        var rightX = Math.cos(yaw);
        var rightZ = -Math.sin(yaw);

        var vx = (fwdX * moveForward + rightX * moveRight) * WALK_SPEED * stepDt;
        var vz = (fwdZ * moveForward + rightZ * moveRight) * WALK_SPEED * stepDt;

        // 分轴软滑动碰撞，贴墙不卡死
        var nextX = pos.x + vx;
        var nextZ = pos.z + vz;
        var checkFn = currentFloor === 2 ? isWalkableF2 : isWalkable;
        if (checkFn(nextX, pos.z)) pos.x = nextX;
        if (checkFn(pos.x, nextZ)) pos.z = nextZ;
        bobPhase += stepDt * 9.5;
      } else {
        bobPhase = 0;
      }

      var targetY = currentFloor === 2 ? (F2_FLOOR_Y + EYE_HEIGHT_F2) : (sampleGroundHeight(pos.x, pos.z) + EYE_HEIGHT);
      pos.y += (targetY - pos.y) * 0.18;
      applyCamera();
    }

    return {
      isActive: function () { return active; },
      enter: enter,
      exit: exit,
      teleport: teleport,
      setFloor: setFloor,
      getFloor: function () { return currentFloor; },
      lookDelta: lookDelta,
      setJoystick: setJoystick,
      update: update,
      getPosition: function () { return { x: pos.x, y: pos.y, z: pos.z }; }
    };
  }

  CW.FirstPerson = {
    sampleGroundHeight: sampleGroundHeight,
    isWalkable: isWalkable,
    isWalkableF2: isWalkableF2,
    create: createController
  };
})(typeof window !== "undefined" ? window : globalThis);

