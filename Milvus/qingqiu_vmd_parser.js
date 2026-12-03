/**
 * Milvus/qingqiu_vmd_parser.js
 * 「青丘戏坊」纯本地 MMD .vmd 二进制解析器（零外部依赖 · 支持 Shift-JIS · 64字节贝塞尔曲线）
 *
 * 支持轨道：
 * 1. 骨骼关键帧（Bone Frames）：位置、四元数旋转、X/Y/Z/R 四通道三次贝塞尔插值
 * 2. 表情关键帧（Morph Frames）：口型、眨眼、情绪权重
 * 3. 镜头关键帧（Camera Frames）：距离、目标点、欧拉角、FOV、透视开关、贝塞尔曲线
 * 4. 兼容 VMD v1 / v2 文件头；零 Emoji
 */
(function (global) {
  "use strict";

  // 核心 MMD 骨骼/表情 Shift-JIS 原始十六进制兜底表（防止极端无 shift-jis 解码器环境）
  var SJIS_FALLBACK_HEX = {
    "915382c482cc9065": "全ての親",
    "835a8393835e815b": "センター",
    "834f838b815b8375": "グルーブ",
    "89ba94bc9067": "下半身",
    "8fe394bc9067": "上半身",
    "8fe394bc906732": "上半身2",
    "8ef1": "首",
    "93aa": "頭",
    "8db68ca8": "左肩",
    "89458ca8": "右肩",
    "8db69872": "左腕",
    "89459872": "右腕",
    "8db682d082b6": "左ひじ",
    "894582d082b6": "右ひじ",
    "8db68ee88ef1": "左手首",
    "89458ee88ef1": "右手首",
    "8db691ab": "左足",
    "894591ab": "右足",
    "8db682d082b4": "左ひざ",
    "894582d082b4": "右ひざ",
    "8db691ab8ef1": "左足首",
    "894591ab8ef1": "右足首",
    "8db691ab8268826a": "左足ＩＫ",
    "894591ab8268826a": "右足ＩＫ",
    "8db691ab494b": "左足IK",
    "894591ab494b": "右足IK",
    "82a0": "あ",
    "82a2": "い",
    "82a4": "う",
    "82a6": "え",
    "82a8": "お",
    "82dc82ce82bd82ab": "まばたき",
    "834583428393834e": "ウィンク",
    "8fce82a2": "笑い"
  };

  var _sjisDecoder = null;
  var _sjisChecked = false;

  function getSjisDecoder() {
    if (_sjisChecked) return _sjisDecoder;
    _sjisChecked = true;
    try {
      if (typeof TextDecoder !== "undefined") {
        _sjisDecoder = new TextDecoder("shift-jis");
      }
    } catch (_) {
      _sjisDecoder = null;
    }
    return _sjisDecoder;
  }

  function decodeShiftJis(bytes) {
    // 截断到第一个 0x00
    var len = 0;
    while (len < bytes.length && bytes[len] !== 0) len++;
    if (len === 0) return "";
    var slice = bytes.subarray(0, len);
    var dec = getSjisDecoder();
    if (dec) {
      try {
        return dec.decode(slice).trim();
      } catch (_) {}
    }
    // 兜底：查十六进制表或 ASCII
    var hex = "";
    var ascii = "";
    var isAscii = true;
    for (var i = 0; i < slice.length; i++) {
      var b = slice[i];
      hex += (b < 16 ? "0" : "") + b.toString(16);
      if (b < 32 || b > 126) isAscii = false;
      else ascii += String.fromCharCode(b);
    }
    if (SJIS_FALLBACK_HEX[hex]) return SJIS_FALLBACK_HEX[hex];
    return isAscii ? ascii.trim() : ("bone_" + hex.slice(0, 12));
  }

  /**
   * 三次贝塞尔缓动求解（MMD 标准控制点范围 0..127 -> 0..1）
   * P0=(0,0), P1=(x1,y1), P2=(x2,y2), P3=(1,1)
   */
  function evalBezier(x1, y1, x2, y2, t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // 线性快路径
    if (Math.abs(x1 - y1) < 0.004 && Math.abs(x2 - y2) < 0.004) return t;

    var ax = 3 * x1 - 3 * x2 + 1;
    var bx = 3 * x2 - 6 * x1;
    var cx = 3 * x1;

    var ay = 3 * y1 - 3 * y2 + 1;
    var by = 3 * y2 - 6 * y1;
    var cy = 3 * y1;

    // 4 步牛顿迭代求解 x(u) = t
    var u = t;
    for (var i = 0; i < 4; i++) {
      var x = ((ax * u + bx) * u + cx) * u - t;
      var dx = (3 * ax * u + 2 * bx) * u + cx;
      if (Math.abs(dx) < 1e-6) break;
      u -= x / dx;
      if (u < 0) u = 0;
      else if (u > 1) u = 1;
    }
    var y = ((ay * u + by) * u + cy) * u;
    return y < 0 ? 0 : (y > 1 ? 1 : y);
  }

  /**
   * 解析标准 MMD .vmd 二进制 ArrayBuffer
   * @param {ArrayBuffer|Uint8Array} input
   * @returns {Object} { version, modelName, isCameraOnly, boneTracks, morphTracks, cameraFrames, maxFrame, durationSec, stats }
   */
  function parseVmd(input) {
    if (!input) throw new Error("VMD 数据为空");
    var buffer = input instanceof ArrayBuffer ? input : input.buffer;
    var byteOffset = input instanceof ArrayBuffer ? 0 : (input.byteOffset || 0);
    var byteLength = input instanceof ArrayBuffer ? input.byteLength : input.byteLength;
    if (byteLength < 50) throw new Error("VMD 文件长度不足，可能已损坏");

    var view = new DataView(buffer, byteOffset, byteLength);
    var bytes = new Uint8Array(buffer, byteOffset, byteLength);
    var offset = 0;

    // 1. 文件头（30 字节）
    var headerStr = "";
    for (var h = 0; h < 30; h++) {
      if (bytes[h] === 0) break;
      headerStr += String.fromCharCode(bytes[h]);
    }
    offset += 30;

    var version = 2;
    var modelNameLen = 20;
    if (headerStr.indexOf("Vocaloid Motion Data 0002") === 0) {
      version = 2;
      modelNameLen = 20;
    } else if (headerStr.indexOf("Vocaloid Motion Data file") === 0) {
      version = 1;
      modelNameLen = 10;
    } else {
      throw new Error("非法的 VMD 文件头：" + headerStr.slice(0, 28));
    }

    var modelName = decodeShiftJis(bytes.subarray(offset, offset + modelNameLen));
    offset += modelNameLen;

    var boneTracks = {};
    var morphTracks = {};
    var cameraFrames = [];
    var maxFrame = 0;
    var boneCount = 0;
    var morphCount = 0;
    var cameraCount = 0;

    // 2. 骨骼关键帧区（每帧 111 字节）
    if (offset + 4 <= byteLength) {
      boneCount = view.getUint32(offset, true);
      offset += 4;
      for (var i = 0; i < boneCount; i++) {
        if (offset + 111 > byteLength) break;
        var boneName = decodeShiftJis(bytes.subarray(offset, offset + 15));
        offset += 15;
        var frame = view.getUint32(offset, true);
        offset += 4;
        var px = view.getFloat32(offset, true);
        var py = view.getFloat32(offset + 4, true);
        var pz = view.getFloat32(offset + 8, true);
        offset += 12;
        var qx = view.getFloat32(offset, true);
        var qy = view.getFloat32(offset + 4, true);
        var qz = view.getFloat32(offset + 8, true);
        var qw = view.getFloat32(offset + 12, true);
        offset += 16;

        // 64 字节插值表：按 MMD 规范取 X(0,4,8,12), Y(1,5,9,13), Z(2,6,10,14), R(3,7,11,15)
        var base = offset;
        var interp = {
          x: [bytes[base] / 127, bytes[base + 4] / 127, bytes[base + 8] / 127, bytes[base + 12] / 127],
          y: [bytes[base + 1] / 127, bytes[base + 5] / 127, bytes[base + 9] / 127, bytes[base + 13] / 127],
          z: [bytes[base + 2] / 127, bytes[base + 6] / 127, bytes[base + 10] / 127, bytes[base + 14] / 127],
          r: [bytes[base + 3] / 127, bytes[base + 7] / 127, bytes[base + 11] / 127, bytes[base + 15] / 127]
        };
        offset += 64;

        if (frame > maxFrame) maxFrame = frame;
        if (!boneName) continue;
        if (!boneTracks[boneName]) boneTracks[boneName] = [];
        boneTracks[boneName].push({
          frame: frame,
          pos: [px, py, pz],
          rot: [qx, qy, qz, qw],
          interp: interp
        });
      }
    }

    // 3. 表情 Morph 关键帧区（每帧 23 字节）
    if (offset + 4 <= byteLength) {
      morphCount = view.getUint32(offset, true);
      offset += 4;
      for (var m = 0; m < morphCount; m++) {
        if (offset + 23 > byteLength) break;
        var morphName = decodeShiftJis(bytes.subarray(offset, offset + 15));
        offset += 15;
        var mFrame = view.getUint32(offset, true);
        offset += 4;
        var weight = view.getFloat32(offset, true);
        offset += 4;
        if (mFrame > maxFrame) maxFrame = mFrame;
        if (!morphName) continue;
        if (!morphTracks[morphName]) morphTracks[morphName] = [];
        morphTracks[morphName].push({
          frame: mFrame,
          weight: weight
        });
      }
    }

    // 4. 镜头 Camera 关键帧区（每帧 61 字节）
    if (offset + 4 <= byteLength) {
      cameraCount = view.getUint32(offset, true);
      offset += 4;
      for (var c = 0; c < cameraCount; c++) {
        if (offset + 61 > byteLength) break;
        var cFrame = view.getUint32(offset, true);
        offset += 4;
        var dist = view.getFloat32(offset, true);
        offset += 4;
        var tx = view.getFloat32(offset, true);
        var ty = view.getFloat32(offset + 4, true);
        var tz = view.getFloat32(offset + 8, true);
        offset += 12;
        var rx = view.getFloat32(offset, true);
        var ry = view.getFloat32(offset + 4, true);
        var rz = view.getFloat32(offset + 8, true);
        offset += 12;
        // 24 字节镜头插值（X, Y, Z, R, Dist, FOV 各 4 字节：x1, x2, y1, y2）
        var cb = offset;
        var cInterp = {
          x: [bytes[cb] / 127, bytes[cb + 2] / 127, bytes[cb + 1] / 127, bytes[cb + 3] / 127],
          y: [bytes[cb + 4] / 127, bytes[cb + 6] / 127, bytes[cb + 5] / 127, bytes[cb + 7] / 127],
          z: [bytes[cb + 8] / 127, bytes[cb + 10] / 127, bytes[cb + 9] / 127, bytes[cb + 11] / 127],
          r: [bytes[cb + 12] / 127, bytes[cb + 14] / 127, bytes[cb + 13] / 127, bytes[cb + 15] / 127],
          d: [bytes[cb + 16] / 127, bytes[cb + 18] / 127, bytes[cb + 17] / 127, bytes[cb + 19] / 127],
          f: [bytes[cb + 20] / 127, bytes[cb + 22] / 127, bytes[cb + 21] / 127, bytes[cb + 23] / 127]
        };
        offset += 24;
        var fov = view.getUint32(offset, true);
        offset += 4;
        var perspective = bytes[offset] === 0;
        offset += 1;

        if (cFrame > maxFrame) maxFrame = cFrame;
        cameraFrames.push({
          frame: cFrame,
          distance: dist,
          pos: [tx, ty, tz],
          rot: [rx, ry, rz],
          fov: fov > 5 && fov < 140 ? fov : 35,
          perspective: perspective,
          interp: cInterp
        });
      }
    }

    // 按帧号升序排序，便于二分查找
    var boneKeys = Object.keys(boneTracks);
    for (var bk = 0; bk < boneKeys.length; bk++) {
      boneTracks[boneKeys[bk]].sort(function (a, b) { return a.frame - b.frame; });
    }
    var morphKeys = Object.keys(morphTracks);
    for (var mk = 0; mk < morphKeys.length; mk++) {
      morphTracks[morphKeys[mk]].sort(function (a, b) { return a.frame - b.frame; });
    }
    cameraFrames.sort(function (a, b) { return a.frame - b.frame; });

    return {
      version: version,
      modelName: modelName,
      isCameraOnly: boneCount === 0 && cameraCount > 0,
      boneTracks: boneTracks,
      morphTracks: morphTracks,
      cameraFrames: cameraFrames,
      maxFrame: maxFrame,
      durationSec: maxFrame / 30,
      stats: {
        boneFrameCount: boneCount,
        boneTrackCount: boneKeys.length,
        morphFrameCount: morphCount,
        morphTrackCount: morphKeys.length,
        cameraFrameCount: cameraCount
      }
    };
  }

  /**
   * 二分查找当前帧所在区间 [prevIdx, nextIdx]
   */
  function findKeyframeSpan(list, frame) {
    var n = list.length;
    if (n === 0) return null;
    if (frame <= list[0].frame) return { i0: 0, i1: 0, alpha: 0 };
    if (frame >= list[n - 1].frame) return { i0: n - 1, i1: n - 1, alpha: 0 };
    var lo = 0;
    var hi = n - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (list[mid].frame <= frame) lo = mid;
      else hi = mid;
    }
    var f0 = list[lo].frame;
    var f1 = list[hi].frame;
    var span = f1 - f0;
    return {
      i0: lo,
      i1: hi,
      alpha: span > 0 ? (frame - f0) / span : 0
    };
  }

  global.QingqiuVmdParser = {
    parseVmd: parseVmd,
    evalBezier: evalBezier,
    findKeyframeSpan: findKeyframeSpan,
    decodeShiftJis: decodeShiftJis
  };
})(typeof window !== "undefined" ? window : globalThis);

