/**
 * Milvus/agent_iso_room_math.js
 * 密探私室 2.5D 标准等距网格数学内核
 * 严格规范：地面 15×15 格，左墙 15×6 格，右墙 15×6 格（2:1 等距投影 + 三平面像素级逆拾取）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AgentIsoRoomMath = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var SPEC = {
    FLOOR_U: 15,      // 地面长 15 格（沿右前方向）
    FLOOR_V: 15,      // 地面宽 15 格（沿左前方向）
    WALL_LEN: 15,     // 单侧墙长 15 格
    WALL_HEIGHT: 6,   // 单侧墙高 6 格
    TILE_HALF_W: 32,  // 单格等距半宽（整格宽 64px）
    TILE_HALF_H: 16,  // 单格等距半高（标准 2:1 等距，整格高 32px）
    CELL_Z_H: 32      // 单格墙面垂直高度（视觉方正）
  };

  /**
   * 三维网格坐标 (u, v, z) 投影到世界坐标 (x, y)
   * 原点 (0, 0, 0) 为室内后墙角地面交点
   */
  function project(u, v, z) {
    var zz = z || 0;
    return {
      x: (u - v) * SPEC.TILE_HALF_W,
      y: (u + v) * SPEC.TILE_HALF_H - zz * SPEC.CELL_Z_H
    };
  }

  /**
   * 屏幕坐标 -> 世界坐标（扣除相机缩放与平移）
   */
  function screenToWorld(screenX, screenY, camera, viewW, viewH) {
    var zoom = (camera && camera.zoom) || 1;
    var panX = (camera && camera.panX) || 0;
    var panY = (camera && camera.panY) || 0;
    return {
      x: (screenX - viewW * 0.5 - panX) / zoom,
      y: (screenY - viewH * 0.5 - panY) / zoom
    };
  }

  /**
   * 世界坐标 -> 精准拾取三平面网格（优先左墙 / 右墙，再判定地面）
   * 返回 { plane: 'wallL' | 'wallR' | 'floor', u, v, z } 或 null
   */
  function pickWorldPoint(wx, wy) {
    var tw = SPEC.TILE_HALF_W;
    var th = SPEC.TILE_HALF_H;
    var zh = SPEC.CELL_Z_H;

    // 1. 左墙判定 (u = 0, v ∈ [0, 15), z ∈ [0, 6))
    var vLeft = -wx / tw;
    if (vLeft >= 0 && vLeft < SPEC.WALL_LEN) {
      var zLeft = (vLeft * th - wy) / zh;
      if (zLeft >= 0 && zLeft < SPEC.WALL_HEIGHT) {
        return {
          plane: "wallL",
          u: 0,
          v: Math.floor(vLeft),
          z: Math.floor(zLeft)
        };
      }
    }

    // 2. 右墙判定 (v = 0, u ∈ [0, 15), z ∈ [0, 6))
    var uRight = wx / tw;
    if (uRight >= 0 && uRight < SPEC.WALL_LEN) {
      var zRight = (uRight * th - wy) / zh;
      if (zRight >= 0 && zRight < SPEC.WALL_HEIGHT) {
        return {
          plane: "wallR",
          u: Math.floor(uRight),
          v: 0,
          z: Math.floor(zRight)
        };
      }
    }

    // 3. 地面判定 (z = 0, u ∈ [0, 15), v ∈ [0, 15))
    var a = wy / th;
    var b = wx / tw;
    var uFloor = (a + b) * 0.5;
    var vFloor = (a - b) * 0.5;
    if (uFloor >= 0 && uFloor < SPEC.FLOOR_U && vFloor >= 0 && vFloor < SPEC.FLOOR_V) {
      return {
        plane: "floor",
        u: Math.floor(uFloor),
        v: Math.floor(vFloor),
        z: 0
      };
    }

    return null;
  }

  /**
   * 获取指定平面单个格子的 4 个世界坐标顶点（顺时针）
   */
  function getCellPolygon(plane, u, v, z) {
    if (plane === "wallL") {
      return [
        project(0, v, z + 1),
        project(0, v + 1, z + 1),
        project(0, v + 1, z),
        project(0, v, z)
      ];
    }
    if (plane === "wallR") {
      return [
        project(u, 0, z + 1),
        project(u + 1, 0, z + 1),
        project(u + 1, 0, z),
        project(u, 0, z)
      ];
    }
    return [
      project(u, v, 0),
      project(u + 1, v, 0),
      project(u + 1, v + 1, 0),
      project(u, v + 1, 0)
    ];
  }

  /**
   * 获取整座建筑的世界坐标包围盒，便于计算全景适配缩放
   */
  function getRoomWorldBounds() {
    var topCorner = project(0, 0, SPEC.WALL_HEIGHT);
    var leftCorner = project(0, SPEC.FLOOR_V + 1.5, 0);
    var rightCorner = project(SPEC.FLOOR_U + 1.5, 0, 0);
    var bottomCorner = project(SPEC.FLOOR_U + 1.8, SPEC.FLOOR_V + 1.8, 0);
    return {
      minX: leftCorner.x,
      maxX: rightCorner.x,
      minY: topCorner.y - 34,
      maxY: bottomCorner.y + 42,
      centerX: 0,
      centerY: (topCorner.y + bottomCorner.y) * 0.5
    };
  }

  function formatCellLabel(hit) {
    if (!hit) return "";
    if (hit.plane === "wallL") return "左墙 (" + (hit.v + 1) + ", " + (hit.z + 1) + ")";
    if (hit.plane === "wallR") return "右墙 (" + (hit.u + 1) + ", " + (hit.z + 1) + ")";
    return "地面 (" + (hit.u + 1) + ", " + (hit.v + 1) + ")";
  }

  return {
    SPEC: SPEC,
    project: project,
    screenToWorld: screenToWorld,
    pickWorldPoint: pickWorldPoint,
    getCellPolygon: getCellPolygon,
    getRoomWorldBounds: getRoomWorldBounds,
    formatCellLabel: formatCellLabel
  };
});

