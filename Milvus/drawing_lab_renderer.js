/**
 * Milvus/drawing_lab_renderer.js
 * 「丹青画室」纯前端自然笔触渲染与逐笔回放核心引擎（无 UI 依赖，支持浏览器与 Node 单测）
 *
 * 致谢 / Attribution:
 * Brush geometry, watercolor/gouache pigment field, paper grain tiling, and compact spine/steps
 * protocol adapted from `heychim/drawing-lab` (MIT License, Copyright (c) 2026 Drawing Lab contributors).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.DrawingLabRenderer = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var CANVAS_WIDTH = 1000;
  var CANVAS_HEIGHT = 750;
  var DEFAULT_PAPER = "#F6F1E6";
  var GRAIN_TILE_SIZE = 96;
  var CENTERLINE_MAX_STATIONS = 16;
  var CENTERLINE_MAX_WIDTH = 280;
  var SAMPLES_PER_SEGMENT = 12;
  var BOUNDARY_TOLERANCE = 0.25;

  var VALID_TOOLS = {
    soft_pencil: true,
    ink_brush: true,
    wash_fill: true,
    gouache_fill: true,
    eraser: true,
  };

  function isPaintRegionTool(tool) {
    return tool === "wash_fill" || tool === "gouache_fill";
  }

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function xyStr(x, y) {
    return (+x.toFixed(2)) + " " + (+y.toFixed(2));
  }

  function normalizeHexColor(c, fallback) {
    var fb = fallback || "#2C2824";
    if (typeof c !== "string") return fb;
    var s = c.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return (
        "#" +
        s[1] + s[1] +
        s[2] + s[2] +
        s[3] + s[3]
      ).toUpperCase();
    }
    return fb;
  }

  function hashSeed(str) {
    var seed = 2166136261 | 0;
    var s = String(str || "stroke");
    for (var i = 0; i < s.length; i++) {
      seed = (Math.imul(31, seed) + s.charCodeAt(i)) | 0;
    }
    return seed >>> 0;
  }

  // ==================== 1. Curve Fitting & Subdivision (curvePath) ====================

  function copyPoint(p) {
    return { x: p.x, y: p.y };
  }

  function isFinitePoint(p) {
    return p && Number.isFinite(p.x) && Number.isFinite(p.y);
  }

  function fallbackPolyline(points) {
    var safe = [];
    for (var i = 0; i < points.length; i++) {
      if (isFinitePoint(points[i])) safe.push(copyPoint(points[i]));
    }
    var start = safe[0] || { x: 0, y: 0 };
    var denom = Math.max(1, safe.length - 1);
    var segs = [];
    for (var j = 1; j < safe.length; j++) {
      segs.push({
        type: "line",
        start: safe[j - 1],
        end: safe[j],
        tStart: (j - 1) / denom,
        tEnd: j / denom,
      });
    }
    return { interpolation: "polyline", start: start, segments: segs };
  }

  function tangentAt(points, tValues, index) {
    var last = points.length - 1;
    var isClosed = points.length > 3 && dist(points[0], points[last]) < 0.0001;
    var span;
    if (isClosed && (index === 0 || index === last)) {
      span = (tValues[1] - tValues[0]) + (tValues[last] - tValues[last - 1]);
      return {
        x: (points[1].x - points[last - 1].x) / span,
        y: (points[1].y - points[last - 1].y) / span,
      };
    }
    if (index === 0) {
      span = tValues[1] - tValues[0];
      return { x: (points[1].x - points[0].x) / span, y: (points[1].y - points[0].y) / span };
    }
    if (index === last) {
      span = tValues[last] - tValues[last - 1];
      return { x: (points[last].x - points[last - 1].x) / span, y: (points[last].y - points[last - 1].y) / span };
    }
    span = tValues[index + 1] - tValues[index - 1];
    return {
      x: (points[index + 1].x - points[index - 1].x) / span,
      y: (points[index + 1].y - points[index - 1].y) / span,
    };
  }

  function boundedControl(anchor, candidate, maxDistance) {
    var len = dist(anchor, candidate);
    if (len <= maxDistance || len === 0) return candidate;
    var scale = maxDistance / len;
    return {
      x: anchor.x + (candidate.x - anchor.x) * scale,
      y: anchor.y + (candidate.y - anchor.y) * scale,
    };
  }

  function normalizeTValues(points, tValues) {
    var n = points.length;
    if (n < 2) return [0];
    if (Array.isArray(tValues) && tValues.length === n) {
      var valid = true;
      for (var i = 0; i < n; i++) {
        if (!Number.isFinite(tValues[i]) || tValues[i] < 0 || tValues[i] > 1) { valid = false; break; }
        if (i > 0 && tValues[i] <= tValues[i - 1]) { valid = false; break; }
      }
      if (valid && tValues[0] === 0 && tValues[n - 1] === 1) return tValues;
    }
    var out = new Array(n);
    for (var k = 0; k < n; k++) out[k] = k / (n - 1);
    return out;
  }

  function createDerivedPath(points, tValues) {
    if (!Array.isArray(points) || points.length < 2) return fallbackPolyline(points || []);
    var tv = normalizeTValues(points, tValues);
    if (points.length === 2) return fallbackPolyline(points);
    for (var i = 0; i < points.length; i++) {
      if (!isFinitePoint(points[i])) return fallbackPolyline(points);
    }
    try {
      var tangents = [];
      for (var j = 0; j < points.length; j++) tangents.push(tangentAt(points, tv, j));
      var segments = [];
      for (var k = 0; k < points.length - 1; k++) {
        var start = copyPoint(points[k]);
        var end = copyPoint(points[k + 1]);
        var tStart = tv[k];
        var tEnd = tv[k + 1];
        var tSpan = tEnd - tStart;
        var limit = Math.max(dist(start, end), 0.0001);
        var c1 = boundedControl(start, {
          x: start.x + (tangents[k].x * tSpan) / 3,
          y: start.y + (tangents[k].y * tSpan) / 3,
        }, limit);
        var c2 = boundedControl(end, {
          x: end.x - (tangents[k + 1].x * tSpan) / 3,
          y: end.y - (tangents[k + 1].y * tSpan) / 3,
        }, limit);
        if (!isFinitePoint(c1) || !isFinitePoint(c2)) return fallbackPolyline(points);
        segments.push({
          type: "cubic",
          start: start,
          control1: c1,
          control2: c2,
          end: end,
          tStart: tStart,
          tEnd: tEnd,
        });
      }
      return { interpolation: "bezier", start: copyPoint(points[0]), segments: segments };
    } catch (_) {
      return fallbackPolyline(points);
    }
  }

  function lerpPoint(a, b, p) {
    return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
  }

  function partialCubic(seg, p) {
    var ab = lerpPoint(seg.start, seg.control1, p);
    var bc = lerpPoint(seg.control1, seg.control2, p);
    var cd = lerpPoint(seg.control2, seg.end, p);
    var abc = lerpPoint(ab, bc, p);
    var bcd = lerpPoint(bc, cd, p);
    return { control1: ab, control2: abc, end: lerpPoint(abc, bcd, p) };
  }

  function tipAtProgress(path, progress) {
    var p = clamp(progress, 0, 1);
    var cur = copyPoint(path.start);
    for (var i = 0; i < path.segments.length; i++) {
      var seg = path.segments[i];
      if (p >= seg.tEnd) {
        cur = copyPoint(seg.end);
        continue;
      }
      if (p <= seg.tStart) break;
      var local = (p - seg.tStart) / Math.max(1e-8, seg.tEnd - seg.tStart);
      if (seg.type === "line") {
        cur = lerpPoint(seg.start, seg.end, local);
      } else {
        cur = partialCubic(seg, local).end;
      }
      break;
    }
    return cur;
  }

  // ==================== 2. Centerline Spine Expansion (centerlinePath) ====================

  function sampleSegmentWithTangent(seg, t) {
    var u = 1 - t;
    if (seg.type === "line") {
      return {
        x: u * seg.start.x + t * seg.end.x,
        y: u * seg.start.y + t * seg.end.y,
        dx: seg.end.x - seg.start.x,
        dy: seg.end.y - seg.start.y,
      };
    }
    var a = seg.start, b = seg.control1, c = seg.control2, d = seg.end;
    var x = u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x;
    var y = u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y;
    var dx = 3 * u * u * (b.x - a.x) + 6 * u * t * (c.x - b.x) + 3 * t * t * (d.x - c.x);
    var dy = 3 * u * u * (b.y - a.y) + 6 * u * t * (c.y - b.y) + 3 * t * t * (d.y - c.y);
    return { x: x, y: y, dx: dx, dy: dy };
  }

  function segDistXY(pt, start, end) {
    var dx = end[0] - start[0], dy = end[1] - start[1];
    var lenSq = dx * dx + dy * dy;
    var proj = lenSq === 0 ? 0 : clamp(((pt[0] - start[0]) * dx + (pt[1] - start[1]) * dy) / lenSq, 0, 1);
    return Math.hypot(pt[0] - start[0] - proj * dx, pt[1] - start[1] - proj * dy);
  }

  function simplifyBoundary(points) {
    var last = points.length;
    if (last <= 6) return points;
    var ring = points.concat([points[0]]);
    var keep = { 0: true };
    keep[last] = true;
    var extrema = [0, 0, 0, 0, 0];
    for (var i = 1; i < last; i++) {
      if (points[i][0] < points[extrema[0]][0]) extrema[0] = i;
      if (points[i][0] > points[extrema[1]][0]) extrema[1] = i;
      if (points[i][1] < points[extrema[2]][1]) extrema[2] = i;
      if (points[i][1] > points[extrema[3]][1]) extrema[3] = i;
      if (Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]) >
          Math.hypot(points[extrema[4]][0] - points[0][0], points[extrema[4]][1] - points[0][1])) {
        extrema[4] = i;
      }
    }
    for (var e = 0; e < extrema.length; e++) keep[extrema[e]] = true;
    var anchors = Object.keys(keep).map(Number).sort(function (a, b) { return a - b; });
    var pending = [];
    for (var a = 1; a < anchors.length; a++) pending.push([anchors[a - 1], anchors[a]]);
    while (pending.length) {
      var pair = pending.pop();
      var s = pair[0], en = pair[1];
      var furthest = -1, maxD = BOUNDARY_TOLERANCE;
      for (var m = s + 1; m < en; m++) {
        var d = segDistXY(ring[m], ring[s], ring[en]);
        if (d > maxD) { maxD = d; furthest = m; }
      }
      if (furthest !== -1) {
        keep[furthest] = true;
        pending.push([s, furthest], [furthest, en]);
      }
    }
    var keptIdx = Object.keys(keep).map(Number).filter(function (idx) { return idx < last; }).sort(function (a, b) { return a - b; });
    return keptIdx.map(function (idx) { return points[idx]; });
  }

  function expandCenterlinePath(pathObj) {
    if (!pathObj || !Array.isArray(pathObj.spine) || pathObj.spine.length < 2) {
      return { ok: false, error: "spine needs at least 2 stations" };
    }
    var rawSpine = pathObj.spine.slice(0, CENTERLINE_MAX_STATIONS);
    var caps = Array.isArray(pathObj.caps) && pathObj.caps.length === 2
      ? [pathObj.caps[0] === "flat" ? "flat" : "round", pathObj.caps[1] === "flat" ? "flat" : "round"]
      : ["round", "round"];

    var spine = [];
    for (var i = 0; i < rawSpine.length; i++) {
      var st = rawSpine[i];
      if (!Array.isArray(st) || st.length < 2) continue;
      var sx = clamp(Number(st[0]), 0, CANVAS_WIDTH);
      var sy = clamp(Number(st[1]), 0, CANVAS_HEIGHT);
      var rawW = st.length >= 3 ? Number(st[2]) : 10;
      if (!Number.isFinite(rawW) || rawW <= 0) rawW = Math.max(4, Math.abs(rawW) || 10);
      var sw = clamp(rawW, 1, CENTERLINE_MAX_WIDTH);
      if (spine.length > 0 && Math.abs(spine[spine.length - 1][0] - sx) < 0.01 && Math.abs(spine[spine.length - 1][1] - sy) < 0.01) {
        continue;
      }
      spine.push([sx, sy, sw]);
    }
    if (spine.length < 2) return { ok: false, error: "spine collapsed after dedup" };
    if (spine.every(function (s) { return s[2] <= 0.1; })) return { ok: false, error: "zero width spine" };

    var centers = spine.map(function (s) { return { x: s[0], y: s[1] }; });
    var tVals = centers.map(function (_, idx) { return idx / (centers.length - 1); });
    var curve = createDerivedPath(centers, tVals);
    var stations = [];
    for (var si = 0; si < curve.segments.length; si++) {
      var seg = curve.segments[si];
      var jStart = si === 0 ? 0 : 1;
      for (var j = jStart; j <= SAMPLES_PER_SEGMENT; j++) {
        var t = j / SAMPLES_PER_SEGMENT;
        var pt = sampleSegmentWithTangent(seg, t);
        var speed = Math.hypot(pt.dx, pt.dy);
        if (speed < 1e-6) continue;
        var blend = t * t * (3 - 2 * t);
        var width = spine[si][2] * (1 - blend) + spine[si + 1][2] * blend;
        stations.push({
          x: pt.x, y: pt.y,
          tx: pt.dx / speed, ty: pt.dy / speed,
          nx: -pt.dy / speed, ny: pt.dx / speed,
          radius: width * 0.5,
        });
      }
    }
    if (stations.length < 2) return { ok: false, error: "insufficient stations" };

    var xy = [];
    function append(px, py) {
      var q = [
        Number(clamp(px, 0, CANVAS_WIDTH).toFixed(2)),
        Number(clamp(py, 0, CANVAS_HEIGHT).toFixed(2)),
      ];
      if (!xy.length || xy[xy.length - 1][0] !== q[0] || xy[xy.length - 1][1] !== q[1]) {
        xy.push(q);
      }
    }
    function addCap(station, sign) {
      var capType = caps[sign === 1 ? 1 : 0];
      if (capType !== "round" || station.radius < 0.5) return;
      for (var ci = 1; ci < SAMPLES_PER_SEGMENT; ci++) {
        var angle = (Math.PI * ci) / SAMPLES_PER_SEGMENT;
        append(
          station.x + sign * station.radius * (station.nx * Math.cos(angle) + station.tx * Math.sin(angle)),
          station.y + sign * station.radius * (station.ny * Math.cos(angle) + station.ty * Math.sin(angle))
        );
      }
    }
    for (var l = 0; l < stations.length; l++) {
      append(stations[l].x + stations[l].nx * stations[l].radius, stations[l].y + stations[l].ny * stations[l].radius);
    }
    addCap(stations[stations.length - 1], 1);
    for (var r = stations.length - 1; r >= 0; r--) {
      append(stations[r].x - stations[r].nx * stations[r].radius, stations[r].y - stations[r].ny * stations[r].radius);
    }
    addCap(stations[0], -1);
    if (xy.length > 1 && xy[0][0] === xy[xy.length - 1][0] && xy[0][1] === xy[xy.length - 1][1]) {
      xy.pop();
    }
    var boundary = simplifyBoundary(xy);
    if (boundary.length < 3) return { ok: false, error: "boundary collapsed" };
    return { ok: true, value: boundary };
  }

  // ==================== 3. Paper Pigment Grain (pigmentGrain) ====================

  var grainTileCache = {};
  var grainPatternCache = {};

  function getPigmentGrainLayers(medium) {
    if (grainTileCache[medium]) return grainTileCache[medium];
    var wash = medium === "wash_fill";
    var seed = wash ? 811 : 191;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    var layers = [
      { color: "#53473D", alpha: wash ? 0.14 : 0.085, d: "" },
      { color: "#FFF9ED", alpha: wash ? 0.33 : 0.24, d: "" },
    ];
    for (var li = 0; li < layers.length; li++) {
      var layer = layers[li];
      var count = wash ? 240 : 150;
      var chunks = [];
      for (var i = 0; i < count; i++) {
        var x = random() * GRAIN_TILE_SIZE;
        var y = random() * GRAIN_TILE_SIZE;
        var rv = random();
        var length = wash ? 0.5 + rv * 2.4 : 1 + rv * rv * (li ? 12 : 8);
        var height = 0.5 + random() * (wash ? 1.8 : 1.2);
        var slope = wash ? height * 0.4 : -length * 0.22;
        var mark = "l" + length.toFixed(1) + " " + slope.toFixed(1) +
                   "l" + (-length * 0.8).toFixed(1) + " " + (height - slope).toFixed(1) + "Z";
        var dxs = x + length > GRAIN_TILE_SIZE ? [0, -GRAIN_TILE_SIZE] : [0];
        var dys = [0];
        if (y + slope < 0) dys.push(GRAIN_TILE_SIZE);
        if (y + height > GRAIN_TILE_SIZE) dys.push(-GRAIN_TILE_SIZE);
        for (var xi = 0; xi < dxs.length; xi++) {
          for (var yi = 0; yi < dys.length; yi++) {
            chunks.push("M" + (x + dxs[xi]).toFixed(1) + " " + (y + dys[yi]).toFixed(1) + mark);
          }
        }
      }
      layer.d = chunks.join("");
    }
    grainTileCache[medium] = layers;
    return layers;
  }

  function getPigmentPattern(ctx, medium) {
    if (grainPatternCache[medium]) return grainPatternCache[medium];
    if (!global.document || typeof global.Path2D !== "function") return null;
    var tile = global.document.createElement("canvas");
    tile.width = GRAIN_TILE_SIZE;
    tile.height = GRAIN_TILE_SIZE;
    var ink = tile.getContext("2d");
    var layers = getPigmentGrainLayers(medium);
    for (var i = 0; i < layers.length; i++) {
      ink.fillStyle = layers[i].color;
      ink.globalAlpha = layers[i].alpha;
      ink.fill(new global.Path2D(layers[i].d));
    }
    var pat = ctx.createPattern(tile, "repeat");
    grainPatternCache[medium] = pat;
    return pat;
  }

  // ==================== 4. Watercolor & Gouache Region Paint (paintRegion) ====================

  var regionCache = typeof WeakMap === "function" ? new WeakMap() : null;
  var regionPathCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function smoothBoundary(points, corners) {
    var sharp = {};
    if (Array.isArray(corners)) {
      for (var ci = 0; ci < corners.length; ci++) sharp[corners[ci]] = true;
    }
    var n = points.length;
    var handles = new Array(n);
    for (var i = 0; i < n; i++) {
      if (sharp[i]) { handles[i] = null; continue; }
      var p = points[i];
      var prev = points[(i + n - 1) % n];
      var next = points[(i + 1) % n];
      var incoming = Math.hypot(p.x - prev.x, p.y - prev.y);
      var outgoing = Math.hypot(next.x - p.x, next.y - p.y);
      if (incoming < 1e-6 || outgoing < 1e-6) { handles[i] = { x: 0, y: 0 }; continue; }
      var dx = (p.x - prev.x) / incoming + (next.x - p.x) / outgoing;
      var dy = (p.y - prev.y) / incoming + (next.y - p.y) / outgoing;
      var span = Math.hypot(dx, dy);
      if (span < 1e-8) { handles[i] = { x: 0, y: 0 }; continue; }
      var len = ((2 / 3) * Math.min(incoming, outgoing)) / (1 + span / 2);
      handles[i] = { x: (dx / span) * len, y: (dy / span) * len };
    }
    var origin = points[0];
    var extent = 0;
    function ctrl(cx, cy) {
      var rx = +cx.toFixed(3);
      var ry = +cy.toFixed(3);
      extent = Math.max(extent, Math.hypot(rx - origin.x, ry - origin.y));
      return rx + " " + ry;
    }
    var parts = ["M" + origin.x + " " + origin.y];
    for (var k = 0; k < n; k++) {
      var j = (k + 1) % n;
      var a = points[k], b = points[j], from = handles[k], to = handles[j];
      if (!from && !to) {
        if (j !== 0) parts.push("L" + b.x + " " + b.y);
        continue;
      }
      var ddx = (b.x - a.x) / 3, ddy = (b.y - a.y) / 3;
      var c1 = ctrl(a.x + (from ? from.x : ddx), a.y + (from ? from.y : ddy));
      var c2 = ctrl(b.x - (to ? to.x : ddx), b.y - (to ? to.y : ddy));
      parts.push("C" + c1 + " " + c2 + " " + b.x + " " + b.y);
    }
    return { boundary: parts.join("") + "Z", extent: extent };
  }

  function mixPigment(op, seed) {
    var wash = op.tool === "wash_fill";
    var origin = op.points[0];
    var left = origin.x, right = left, top = origin.y, bottom = top, extent = 0;
    for (var i = 0; i < op.points.length; i++) {
      var pt = op.points[i];
      if (pt.x < left) left = pt.x;
      if (pt.x > right) right = pt.x;
      if (pt.y < top) top = pt.y;
      if (pt.y > bottom) bottom = pt.y;
      extent = Math.max(extent, Math.hypot(pt.x - origin.x, pt.y - origin.y));
    }
    var width = Math.max(1, right - left);
    var height = Math.max(1, bottom - top);
    var curve = op.smooth && op.points.length >= 3 ? smoothBoundary(op.points, op.corners) : null;
    if (curve) extent = Math.max(extent, curve.extent);
    var s = seed >>> 0;
    function random() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    }
    var field = {
      x: left + width * (0.22 + random() * 0.54),
      y: top + height * (0.18 + random() * 0.50),
      radius: Math.max(1, Math.hypot(width, height) * 0.72),
      stops: wash
        ? [[0, 49], [0.34, 88], [0.66, 146], [1, 95]]
        : [[0, 248], [0.58, 238], [1, 252]],
    };
    var marks = [];
    var count = Math.min(24, Math.ceil((width * height) / 820));
    for (var m = 0; m < count; m++) {
      var mx = left + width * random();
      var my = top + height * random();
      var length = Math.min(width, (wash ? width * 0.34 : 5 + op.brushSize * 2) * (0.5 + random()));
      var depth = Math.min(height, (wash ? height * 0.12 : 2 + op.brushSize * 0.13) * (0.4 + random()));
      var c0 = (mx - 0.5 * length).toFixed(1) + " " + my.toFixed(1);
      var c1 = (mx - 0.12 * length).toFixed(1) + " " + (my - 0.9 * depth).toFixed(1);
      var c2 = (mx + 0.5 * length).toFixed(1) + " " + (my - 0.4 * depth).toFixed(1);
      var c3 = (mx + 0.18 * length).toFixed(1) + " " + (my + 0.65 * depth).toFixed(1);
      marks.push("M" + c0 + "Q" + c1 + " " + c2 + "Q" + c3 + " " + c0 + "Z");
    }
    var polyBoundary = "M" + op.points.map(function (p) { return p.x + " " + p.y; }).join("L") + "Z";
    return {
      medium: wash ? "wash_fill" : "gouache_fill",
      grain: op.grain !== undefined ? clamp(Number(op.grain), 0, 1.5) : 1,
      boundary: curve ? curve.boundary : polyBoundary,
      field: field,
      marks: marks.join(""),
      origin: origin,
      extent: Math.max(1, extent),
      markColor: wash ? op.color : "#FFFFFF",
      markAlpha: 0.065,
      rimWidth: wash ? 1.6 + op.brushSize * 0.14 : 0,
      rimAlpha: wash ? 0.17 : 0,
    };
  }

  function paintRegionAt(op, progress, seed) {
    var paint = regionCache ? regionCache.get(op) : null;
    if (!paint) {
      paint = mixPigment(op, seed);
      if (regionCache) regionCache.set(op, paint);
    }
    if (progress >= 1) return { paint: paint };
    var tv = normalizeTValues(op.points, op.tValues);
    var idx = -1;
    for (var i = 0; i < tv.length; i++) {
      if (tv[i] > progress) { idx = i; break; }
    }
    if (idx <= 0) return { paint: paint, revealRadius: paint.extent * Math.max(0.02, progress) };
    var part = (progress - tv[idx - 1]) / Math.max(1e-8, tv[idx] - tv[idx - 1]);
    return {
      paint: paint,
      revealRadius: paint.extent * ((idx - 1 + part) / Math.max(1, tv.length - 1)),
    };
  }

  function paintRegionToCanvas(ctx, region, color) {
    if (typeof global.Path2D !== "function") return;
    var p = region.paint;
    var paths = regionPathCache ? regionPathCache.get(p) : null;
    if (!paths) {
      paths = {
        boundary: new global.Path2D(p.boundary),
        marks: p.marks ? new global.Path2D(p.marks) : null,
      };
      if (regionPathCache) regionPathCache.set(p, paths);
    }
    ctx.save();
    if (region.revealRadius !== undefined) {
      ctx.beginPath();
      ctx.arc(p.origin.x, p.origin.y, Math.max(0.5, region.revealRadius), 0, 2 * Math.PI);
      ctx.clip();
    }
    ctx.clip(paths.boundary, "evenodd");
    var f = p.field;
    var grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius);
    var baseHex = normalizeHexColor(color, "#5D736B");
    for (var s = 0; s < f.stops.length; s++) {
      var alphaHex = f.stops[s][1].toString(16);
      if (alphaHex.length < 2) alphaHex = "0" + alphaHex;
      grad.addColorStop(f.stops[s][0], baseHex + alphaHex);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(p.origin.x - p.extent, p.origin.y - p.extent, 2 * p.extent, 2 * p.extent);
    if (p.grain > 0) {
      var pat = getPigmentPattern(ctx, p.medium);
      if (pat) {
        ctx.fillStyle = pat;
        ctx.globalAlpha = clamp(p.grain, 0, 1);
        ctx.fillRect(p.origin.x - p.extent, p.origin.y - p.extent, 2 * p.extent, 2 * p.extent);
      }
    }
    if (paths.marks) {
      ctx.fillStyle = p.markColor;
      ctx.globalAlpha = p.markAlpha;
      ctx.fill(paths.marks);
    }
    if (p.rimWidth > 0) {
      ctx.strokeStyle = baseHex;
      ctx.lineWidth = p.rimWidth;
      ctx.lineJoin = "round";
      ctx.globalAlpha = p.rimAlpha;
      ctx.stroke(paths.boundary);
    }
    ctx.restore();
  }

  // ==================== 5. Natural Pencil & Ink Brush (naturalStroke) ====================

  var strokeCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function onCurve(seg, t) {
    var u = 1 - t;
    if (seg.type === "line") {
      return { x: u * seg.start.x + t * seg.end.x, y: u * seg.start.y + t * seg.end.y };
    }
    var a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return {
      x: a * seg.start.x + b * seg.control1.x + c * seg.control2.x + d * seg.end.x,
      y: a * seg.start.y + b * seg.control1.y + c * seg.control2.y + d * seg.end.y,
    };
  }

  function sampleNaturalStations(path, op) {
    var spans = [];
    var extent = 0;
    for (var i = 0; i < path.segments.length; i++) {
      var s = path.segments[i];
      var sp = s.type === "line"
        ? dist(s.start, s.end)
        : dist(s.start, s.control1) + dist(s.control1, s.control2) + dist(s.control2, s.end);
      spans.push(sp);
      extent += sp;
    }
    var spacing = Math.max(1e-6, extent / 256, Math.min(3, extent / 8));
    var stations = [{ x: path.start.x, y: path.start.y, t: 0, distance: 0, nx: 0, ny: 1, radius: 0 }];
    for (var si = 0; si < path.segments.length; si++) {
      var seg = path.segments[si];
      var n = Math.max(1, Math.ceil(spans[si] / spacing));
      for (var j = 1; j <= n; j++) {
        var pt = onCurve(seg, j / n);
        var last = stations[stations.length - 1];
        stations.push({
          x: pt.x, y: pt.y,
          t: j === n ? seg.tEnd : seg.tStart + ((seg.tEnd - seg.tStart) * j) / n,
          distance: last.distance + dist(pt, last),
          nx: 0, ny: 1, radius: 0,
        });
      }
    }
    var lastIdx = stations.length - 1;
    var totalLen = stations[lastIdx].distance;
    var loop = totalLen > 0 && dist(stations[0], stations[lastIdx]) < 0.001;
    var contact = Math.min(1, totalLen / Math.max(1, op.brushSize));
    for (var k = 0; k < stations.length; k++) {
      var p = stations[k];
      var prev = stations[k === 0 && loop ? lastIdx - 1 : Math.max(0, k - 1)];
      var next = stations[k === lastIdx && loop ? 1 : Math.min(lastIdx, k + 1)];
      var span = dist(prev, next);
      p.nx = span > 0 ? -(next.y - prev.y) / span : prev.nx;
      p.ny = span > 0 ? (next.x - prev.x) / span : prev.ny;
      var u = totalLen ? p.distance / totalLen : 0;
      var taper = loop
        ? 1
        : contact * Math.sqrt(clamp(Math.min(
            p.distance / Math.max(1, Math.min(totalLen * 0.24, op.brushSize * 3)),
            (totalLen - p.distance) / Math.max(1, Math.min(totalLen * 0.34, op.brushSize * 5))
          ), 0, 1));
      var nib = Math.abs(0.8 * p.nx + 0.6 * p.ny);
      var rhythm = 0.92 - 0.08 * Math.cos(2 * Math.PI * u);
      var pressure = op.tool === "ink_brush"
        ? (0.10 + 0.90 * taper) * (0.30 + 0.70 * nib) * rhythm
        : op.tool === "eraser"
          ? 1.0
          : (0.29 + 0.71 * taper) * (0.72 + 0.28 * nib);
      p.radius = Math.max(0.22, op.brushSize * 0.5 * pressure);
    }
    return stations;
  }

  function offsetStation(p, k) {
    return xyStr(p.x + p.nx * p.radius * k, p.y + p.ny * p.radius * k);
  }

  function buildInkLayers(points, pencil, seed, stationCount) {
    if (points.length < 2) return [];
    if (points[points.length - 1].distance === 0) {
      var p0 = points[0], r = p0.radius;
      return [{
        d: "M" + xyStr(p0.x - r, p0.y) + "a" + r + " " + r + " 0 1 0 " + (2 * r) + " 0a" + r + " " + r + " 0 1 0 " + (-2 * r) + " 0Z",
        opacity: pencil ? 0.55 : 0.96,
      }];
    }
    function ribbon(leftFn, rightFn) {
      var a = new Array(points.length);
      var b = new Array(points.length);
      for (var i = 0; i < points.length; i++) {
        a[i] = offsetStation(points[i], leftFn(points[i], i));
        b[points.length - 1 - i] = offsetStation(points[i], rightFn(points[i], i));
      }
      return "M" + a.join("L") + "L" + b.join("L") + "Z";
    }
    if (!pencil) {
      return [{ d: ribbon(function () { return 1; }, function () { return -1; }), opacity: 0.96 }];
    }
    function grain(i, lane) {
      var h = Math.imul(i + 1, 0x45d9f3b) ^ Math.imul(lane + 1, 0x27d4eb2d) ^ seed;
      h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    var body = ribbon(
      function (_, i) { return 0.72 + 0.28 * grain(i, 4); },
      function (_, i) { return -0.72 - 0.28 * grain(i, 5); }
    );
    var deposits = [];
    var cells = (stationCount - 1) * 3;
    var budget = Math.min(192, Math.max(0, cells));
    for (var slot = 0; slot < budget; slot++) {
      var first = Math.floor((slot * cells) / budget);
      var endEx = Math.floor(((slot + 1) * cells) / budget);
      var cell = first + Math.floor(grain(slot, 20) * (endEx - first));
      var idx = 1 + Math.floor(cell / 3);
      if (idx >= points.length) break;
      var lane = cell % 3;
      if (grain(idx, lane + 12) < 0.22) continue;
      var k = (lane - 1) * 0.54;
      var start = k + 0.44 * (grain(idx - 1, lane) - 0.5);
      var end = k + 0.44 * (grain(idx, lane) - 0.5);
      var half = 0.10 + 0.17 * grain(idx, lane + 6);
      deposits.push(
        "M" + offsetStation(points[idx - 1], start - half) +
        "L" + offsetStation(points[idx], end - half) +
        "L" + offsetStation(points[idx], end + half) +
        "L" + offsetStation(points[idx - 1], start + half) + "Z"
      );
    }
    return [
      { d: body, opacity: 0.36 },
      { d: deposits.join(""), opacity: 0.53 },
    ];
  }

  function naturalInk(op, path, progress, tip) {
    var entry = strokeCache ? strokeCache.get(op) : null;
    if (!entry) {
      entry = { stations: sampleNaturalStations(path, op), final: null };
      if (strokeCache) strokeCache.set(op, entry);
    }
    if (progress >= 1 && entry.final) return entry.final;
    var stations = entry.stations;
    var stop = -1;
    if (progress < 1) {
      for (var i = 0; i < stations.length; i++) {
        if (stations[i].t > progress) { stop = i; break; }
      }
    }
    var visible = stop < 0 ? stations.slice() : stations.slice(0, stop);
    var prev = visible.length ? visible[visible.length - 1] : null;
    if (stop > 0 && prev && progress > prev.t) {
      var next = stations[stop];
      var f = (progress - prev.t) / Math.max(1e-8, next.t - prev.t);
      visible.push({
        x: tip.x, y: tip.y,
        t: progress,
        distance: prev.distance + dist(prev, tip),
        nx: prev.nx + (next.nx - prev.nx) * f,
        ny: prev.ny + (next.ny - prev.ny) * f,
        radius: prev.radius + (next.radius - prev.radius) * f,
      });
    }
    var seed = hashSeed(op.semanticId || "ink");
    var result = buildInkLayers(visible, op.tool === "soft_pencil", seed, stations.length);
    if (progress >= 1) entry.final = result;
    return result;
  }

  // ==================== 6. Compact Steps Expansion & 4-Level Resilient Parser ====================

  function normalizePointPair(pair) {
    if (Array.isArray(pair) && pair.length >= 2) {
      var x = Number(pair[0]), y = Number(pair[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        return { x: clamp(x, 0, CANVAS_WIDTH), y: clamp(y, 0, CANVAS_HEIGHT) };
      }
    } else if (pair && typeof pair === "object" && Number.isFinite(Number(pair.x)) && Number.isFinite(Number(pair.y))) {
      return { x: clamp(Number(pair.x), 0, CANVAS_WIDTH), y: clamp(Number(pair.y), 0, CANVAS_HEIGHT) };
    }
    return null;
  }

  function normalizePointArray(rawArr, isFillTool) {
    if (!Array.isArray(rawArr) || !rawArr.length) return [];
    var pts = [];
    // Case A: Flat number array [x1, y1, x2, y2, ...]
    if (typeof rawArr[0] === "number" || (typeof rawArr[0] === "string" && Number.isFinite(Number(rawArr[0])))) {
      var nums = [];
      for (var fi = 0; fi < rawArr.length; fi++) {
        var n = Number(rawArr[fi]);
        if (Number.isFinite(n)) nums.push(n);
      }
      // Rectangle shorthand [x1, y1, x2, y2] for fill tools
      if (isFillTool && nums.length === 4) {
        var x1 = clamp(nums[0], 0, CANVAS_WIDTH);
        var y1 = clamp(nums[1], 0, CANVAS_HEIGHT);
        var x2 = clamp(nums[2], 0, CANVAS_WIDTH);
        var y2 = clamp(nums[3], 0, CANVAS_HEIGHT);
        if (Math.abs(x2 - x1) >= 1 && Math.abs(y2 - y1) >= 1) {
          return [
            { x: x1, y: y1 },
            { x: x2, y: y1 },
            { x: x2, y: y2 },
            { x: x1, y: y2 },
          ];
        }
      }
      for (var k = 0; k + 1 < nums.length; k += 2) {
        pts.push({
          x: clamp(nums[k], 0, CANVAS_WIDTH),
          y: clamp(nums[k + 1], 0, CANVAS_HEIGHT),
        });
      }
    } else {
      for (var i = 0; i < rawArr.length; i++) {
        var np = normalizePointPair(rawArr[i]);
        if (np) pts.push(np);
      }
    }
    // Deduplicate consecutive identical points
    var dedup = [];
    for (var d = 0; d < pts.length; d++) {
      if (!dedup.length || Math.hypot(pts[d].x - dedup[dedup.length - 1].x, pts[d].y - dedup[dedup.length - 1].y) >= 0.05) {
        dedup.push(pts[d]);
      }
    }
    return dedup;
  }

  function repairMalformedDrawingJson(raw) {
    var s = String(raw || "");
    // Repair `"xy":[x1,y1],[x2,y2],...` missing outer brackets -> `"xy":[[x1,y1],[x2,y2],...]`
    s = s.replace(
      /"(xy|points|spine)"\s*:\s*(\[\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){1,2}\s*\](?:\s*,\s*\[\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){1,2}\s*\])+)/g,
      '"$1":[$2]'
    );
    // Remove trailing commas before } or ]
    s = s.replace(/,\s*([}\]])/g, "$1");
    return s;
  }

  function expandCompactSteps(steps, initialState) {
    if (!Array.isArray(steps)) return [];
    var tool = (initialState && VALID_TOOLS[initialState.tool]) ? initialState.tool : "ink_brush";
    var color = normalizeHexColor(initialState && initialState.color, "#2C2824");
    var brushSize = clamp(Number(initialState && initialState.brushSize) || 6, 1, 64);

    var ops = [];
    var undoStack = [];
    var seq = 1;

    for (var i = 0; i < steps.length; i++) {
      var step = steps[i];
      if (!step) continue;
      if (step === "undo") {
        if (ops.length) undoStack.push(ops.pop());
        continue;
      }
      if (step === "redo") {
        if (undoStack.length) ops.push(undoStack.pop());
        continue;
      }
      if (step === "complete") continue;
      if (typeof step !== "object") continue;

      if (typeof step.tool === "string" && VALID_TOOLS[step.tool]) {
        tool = step.tool;
      }
      if (typeof step.color === "string") {
        color = normalizeHexColor(step.color, color);
      }
      if (step.brushSize !== undefined && Number.isFinite(Number(step.brushSize))) {
        brushSize = clamp(Number(step.brushSize), 1, 64);
      }

      var rawPaths = null;
      if (Array.isArray(step.paths)) {
        rawPaths = step.paths;
      } else if (step.path && typeof step.path === "object") {
        rawPaths = Array.isArray(step.path) ? step.path : [step.path];
      } else if (Array.isArray(step.xy) || Array.isArray(step.spine) || Array.isArray(step.points)) {
        rawPaths = [step];
      }
      if (!rawPaths) continue;

      for (var j = 0; j < rawPaths.length; j++) {
        var rp = rawPaths[j];
        if (!rp || typeof rp !== "object") continue;
        var strokeTool = (typeof rp.tool === "string" && VALID_TOOLS[rp.tool]) ? rp.tool : tool;
        var strokeColor = typeof rp.color === "string" ? normalizeHexColor(rp.color, color) : color;
        var strokeSize = rp.brushSize !== undefined && Number.isFinite(Number(rp.brushSize))
          ? clamp(Number(rp.brushSize), 1, 64)
          : brushSize;

        var pts = [];
        var smoothFlag = !!rp.smooth;
        var cornersArr = Array.isArray(rp.corners) ? rp.corners : undefined;

        if (Array.isArray(rp.spine) && rp.spine.length >= 2) {
          var isTwoTuple = Array.isArray(rp.spine[0]) && rp.spine[0].length === 2;
          if (!isPaintRegionTool(strokeTool) && isTwoTuple) {
            pts = normalizePointArray(rp.spine, false);
          } else {
            if (!isPaintRegionTool(strokeTool)) strokeTool = "gouache_fill";
            var exp = expandCenterlinePath(rp);
            if (exp.ok) {
              for (var ei = 0; ei < exp.value.length; ei++) {
                pts.push({ x: exp.value[ei][0], y: exp.value[ei][1] });
              }
              smoothFlag = false;
            } else {
              // Fallback: treat spine centers as ink/pencil stroke if expansion collapsed
              pts = normalizePointArray(rp.spine, false);
              if (pts.length >= 2) strokeTool = "ink_brush";
            }
          }
        } else if (Array.isArray(rp.xy) && rp.xy.length >= 2) {
          pts = normalizePointArray(rp.xy, isPaintRegionTool(strokeTool));
        } else if (Array.isArray(rp.points) && rp.points.length >= 2) {
          pts = normalizePointArray(rp.points, isPaintRegionTool(strokeTool));
        }

        if (pts.length < 2) continue;
        if (isPaintRegionTool(strokeTool) && pts.length < 3) {
          strokeTool = "ink_brush";
        }

        undoStack.length = 0;
        ops.push({
          type: strokeTool === "eraser" ? "erase" : "stroke",
          tool: strokeTool,
          color: strokeColor,
          brushSize: strokeSize,
          semanticId: String(rp.id || rp.semanticId || ("stroke_" + (seq++))),
          points: pts,
          tValues: normalizeTValues(pts, rp.t || rp.tValues),
          smooth: smoothFlag,
          corners: cornersArr,
          grain: rp.grain !== undefined ? clamp(Number(rp.grain), 0, 1.5) : 1,
        });
      }
    }
    return ops;
  }

  function extractBalancedObjectsFromArraySlice(text) {
    var out = [];
    var depth = 0;
    var inStr = false;
    var esc = false;
    var start = -1;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === "\"") { inStr = false; }
        continue;
      }
      if (ch === "\"") { inStr = true; continue; }
      if (ch === "{") {
        if (depth === 0) start = i;
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0 && start !== -1) {
          var slice = text.slice(start, i + 1);
          try {
            out.push(JSON.parse(slice));
          } catch (_) {}
          start = -1;
        } else if (depth < 0) {
          depth = 0;
          start = -1;
        }
      }
    }
    return out;
  }

  function extractJsonStringField(raw, fieldName) {
    var re = new RegExp("\"" + fieldName + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
    var m = raw.match(re);
    if (!m) return "";
    try {
      return JSON.parse("\"" + m[1] + "\"");
    } catch (_) {
      return m[1];
    }
  }

  function parseDrawingLLMResponse(rawText, initialState) {
    var text = repairMalformedDrawingJson(String(rawText || "").trim());
    if (!text) return { ok: false, error: "empty response", operations: [] };

    var parsed = null;
    // Level 1: Direct JSON.parse
    try {
      parsed = JSON.parse(text);
    } catch (_) {}

    // Level 2: Strip markdown fence or surrounding prose
    if (!parsed) {
      var cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      var firstBrace = cleaned.indexOf("{");
      var lastBrace = cleaned.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        } catch (_) {}
      }
    }

    // Level 3: Partial / Truncated JSON Recovery
    var recovered = false;
    if (!parsed || typeof parsed !== "object") {
      var stepsIdx = text.indexOf("\"steps\"");
      var arrStart = stepsIdx !== -1 ? text.indexOf("[", stepsIdx) : text.indexOf("[");
      if (arrStart !== -1) {
        var recoveredSteps = extractBalancedObjectsFromArraySlice(text.slice(arrStart + 1));
        if (recoveredSteps.length > 0) {
          var recPriceM = text.match(/"price"\s*:\s*(\d+)/);
          var recDlg = [];
          var dlgIdx = text.indexOf("\"dialogue\"");
          if (dlgIdx !== -1) {
            var dlgArrStart = text.indexOf("[", dlgIdx);
            if (dlgArrStart !== -1 && (stepsIdx === -1 || dlgArrStart < stepsIdx)) {
              recDlg = extractBalancedObjectsFromArraySlice(text.slice(dlgArrStart + 1, stepsIdx > dlgArrStart ? stepsIdx : undefined));
            }
          }
          parsed = {
            title: extractJsonStringField(text, "title") || "未命名画作",
            inscription: extractJsonStringField(text, "inscription") || "",
            paper: extractJsonStringField(text, "paper") || DEFAULT_PAPER,
            price: recPriceM ? Number(recPriceM[1]) : 0,
            dialogue: recDlg,
            steps: recoveredSteps,
          };
          recovered = true;
        }
      }
    }

    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "unable to parse drawing JSON", operations: [] };
    }

    // Level 4: Normalize steps / operations / paths
    var stepsInput = null;
    if (Array.isArray(parsed.steps)) {
      stepsInput = parsed.steps;
    } else if (Array.isArray(parsed.operations)) {
      stepsInput = parsed.operations;
    } else if (Array.isArray(parsed.paths)) {
      stepsInput = [{ paths: parsed.paths }];
    }

    var ops = stepsInput ? expandCompactSteps(stepsInput, initialState) : [];
    if (!ops.length) {
      return { ok: false, error: "no valid drawing strokes found", operations: [] };
    }

    var rawPrice = Number(parsed.price);
    var safePrice = Number.isFinite(rawPrice) && rawPrice >= 200
      ? Math.round(rawPrice)
      : (200 + Math.max(0, ops.length * 5));

    var dialogue = [];
    if (Array.isArray(parsed.dialogue)) {
      for (var di = 0; di < parsed.dialogue.length; di++) {
        var item = parsed.dialogue[di];
        if (!item || typeof item !== "object") continue;
        var spk = String(item.speaker || item.name || item.role || "").trim();
        var txt = String(item.text || item.line || item.content || "").trim();
        if (spk && txt) dialogue.push({ speaker: spk, text: txt });
      }
    }

    return {
      ok: true,
      recovered: recovered,
      title: String(parsed.title || "").trim() || "墨宝",
      inscription: String(parsed.inscription || parsed.note || parsed.comment || "").trim(),
      paper: normalizeHexColor(parsed.paper, DEFAULT_PAPER),
      price: safePrice,
      dialogue: dialogue,
      operations: ops,
    };
  }

  // ==================== 7. Canvas Rendering & Stroke-by-Stroke Replay ====================

  var derivedPathCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function getDerivedPath(op) {
    var p = derivedPathCache ? derivedPathCache.get(op) : null;
    if (!p) {
      p = createDerivedPath(op.points, op.tValues);
      if (derivedPathCache) derivedPathCache.set(op, p);
    }
    return p;
  }

  function renderSingleOperation(ctx, op, progress, paperColor) {
    if (!op || !Array.isArray(op.points) || op.points.length < 2) return;
    var p = clamp(progress, 0, 1);
    if (p <= 0) return;

    if (isPaintRegionTool(op.tool)) {
      var region = paintRegionAt(op, p, hashSeed(op.semanticId));
      paintRegionToCanvas(ctx, region, op.color);
      return;
    }

    if (typeof global.Path2D !== "function") return;
    var path = getDerivedPath(op);
    var tip = tipAtProgress(path, p);
    var layers = naturalInk(op, path, p, tip);
    var fillCol = op.tool === "eraser" ? normalizeHexColor(paperColor, DEFAULT_PAPER) : normalizeHexColor(op.color, "#2C2824");
    ctx.save();
    ctx.fillStyle = fillCol;
    for (var i = 0; i < layers.length; i++) {
      if (!layers[i].d) continue;
      ctx.globalAlpha = layers[i].opacity;
      ctx.fill(new global.Path2D(layers[i].d));
    }
    ctx.restore();
  }

  function drawPaperBackground(ctx, paperColor, width, height) {
    var bg = normalizeHexColor(paperColor, DEFAULT_PAPER);
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    var pat = getPigmentPattern(ctx, "wash_fill");
    if (pat) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  function drawSoulPortraitDecor(ctx, doc, width, height) {
    ctx.save();
    // Subtle diagonal warm parchment shading like ancient album leaf
    var grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "rgba(182, 165, 138, 0.14)");
    grad.addColorStop(0.45, "rgba(255, 250, 240, 0.04)");
    grad.addColorStop(1, "rgba(150, 134, 108, 0.16)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Faint archaic vertical cursive watermark strokes in top-left
    ctx.strokeStyle = "rgba(86, 75, 62, 0.085)";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    var wmPaths = [
      [[82, 36], [76, 68], [94, 62], [74, 96]],
      [[82, 114], [95, 126], [72, 148], [88, 165]],
      [[136, 44], [122, 68], [146, 74], [126, 108]],
      [[134, 124], [144, 148], [122, 162]],
    ];
    for (var i = 0; i < wmPaths.length; i++) {
      var seg = wmPaths[i];
      ctx.beginPath();
      ctx.moveTo(seg[0][0], seg[0][1]);
      for (var j = 1; j < seg.length; j++) ctx.lineTo(seg[j][0], seg[j][1]);
      ctx.stroke();
    }

    // Left & right vermilion album hairlines
    ctx.strokeStyle = "rgba(164, 72, 54, 0.48)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(16, height);
    ctx.moveTo(width - 16, 0);
    ctx.lineTo(width - 16, height);
    ctx.stroke();

    // Right-side vertical ochre-vermilion calligraphy title
    var title = String(doc.title || "").trim();
    if (title) {
      var chars = Array.from(title).slice(0, 8);
      ctx.fillStyle = "rgba(156, 76, 44, 0.88)";
      ctx.font = "600 34px 'Noto Serif SC', 'Songti SC', 'KaiTi', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      var tx = width - 64;
      var ty = 64;
      for (var c = 0; c < chars.length; c++) {
        ctx.fillText(chars[c], tx, ty + c * 44);
      }
    }
    ctx.restore();
  }

  /**
   * Renders a full or partially-replayed document onto a 1000x750 CanvasRenderingContext2D.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ paper?: string, styleId?: string, title?: string, operations: Array }} doc
   * @param {{ progress?: number, activeCount?: number, activeSubProgress?: number }} [options]
   */
  function renderDocumentToCanvas(ctx, doc, options) {
    if (!ctx || !doc) return;
    var opts = options || {};
    var paper = normalizeHexColor(doc.paper, doc.styleId === "soul_portrait" ? "#EAE2D2" : DEFAULT_PAPER);
    var ops = Array.isArray(doc.operations) ? doc.operations : [];

    ctx.save();
    drawPaperBackground(ctx, paper, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (doc.styleId === "soul_portrait") {
      drawSoulPortraitDecor(ctx, doc, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    if (!ops.length) {
      ctx.restore();
      return;
    }

    if (typeof opts.activeCount === "number") {
      var fullCount = Math.min(ops.length, Math.max(0, Math.floor(opts.activeCount)));
      for (var i = 0; i < fullCount; i++) {
        renderSingleOperation(ctx, ops[i], 1, paper);
      }
      if (fullCount < ops.length && opts.activeSubProgress > 0) {
        renderSingleOperation(ctx, ops[fullCount], clamp(opts.activeSubProgress, 0, 1), paper);
      }
    } else {
      var totalP = opts.progress === undefined ? 1 : clamp(opts.progress, 0, 1);
      var exact = totalP * ops.length;
      var complete = Math.floor(exact);
      var frac = exact - complete;
      for (var j = 0; j < Math.min(complete, ops.length); j++) {
        renderSingleOperation(ctx, ops[j], 1, paper);
      }
      if (complete < ops.length && frac > 0.001) {
        renderSingleOperation(ctx, ops[complete], frac, paper);
      }
    }

    ctx.restore();
  }

  function summarizeOperationsForLLM(ops) {
    if (!Array.isArray(ops) || !ops.length) return "画布目前为空白宣纸。";
    var lines = [];
    var maxShow = 28;
    var start = Math.max(0, ops.length - maxShow);
    for (var i = start; i < ops.length; i++) {
      var op = ops[i];
      var minX = CANVAS_WIDTH, maxX = 0, minY = CANVAS_HEIGHT, maxY = 0;
      for (var j = 0; j < op.points.length; j++) {
        var pt = op.points[j];
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      lines.push(
        "- " + (op.semanticId || ("s" + (i + 1))) +
        " (" + op.tool + ", " + op.color +
        ", 区域[" + Math.round(minX) + "," + Math.round(minY) + "~" + Math.round(maxX) + "," + Math.round(maxY) + "])"
      );
    }
    return "画布已有 " + ops.length + " 笔，近期元素：\n" + lines.join("\n");
  }

  function exportFramedPng(doc, meta) {
    if (!global.document) return "";
    var m = meta || {};
    var padX = 48;
    var padTop = 52;
    var padBottom = 132;
    var outW = CANVAS_WIDTH + padX * 2;
    var outH = CANVAS_HEIGHT + padTop + padBottom;

    var canvas = global.document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    var ctx = canvas.getContext("2d");

    // Outer scroll mat
    ctx.fillStyle = "#EDE5D4";
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = "#C7B89E";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, outW - 36, outH - 36);

    // Artwork area
    var artCanvas = global.document.createElement("canvas");
    artCanvas.width = CANVAS_WIDTH;
    artCanvas.height = CANVAS_HEIGHT;
    renderDocumentToCanvas(artCanvas.getContext("2d"), doc, { progress: 1 });
    ctx.drawImage(artCanvas, padX, padTop);

    ctx.strokeStyle = "rgba(74, 62, 48, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX, padTop, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Title & inscription footer
    var title = String(m.title || doc.title || "翼德墨宝");
    var author = String(m.author || "张飞");
    var inscription = String(m.inscription || doc.inscription || "");

    ctx.fillStyle = "#2C2824";
    ctx.font = "600 28px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText("《" + title + "》", padX, padTop + CANVAS_HEIGHT + 46);

    ctx.fillStyle = "#6E6254";
    ctx.font = "18px 'Noto Serif SC', 'Songti SC', serif";
    var subText = inscription ? (inscription.length > 46 ? inscription.slice(0, 46) + "…" : inscription) : ("绘者：" + author + " · 共 " + (doc.operations ? doc.operations.length : 0) + " 笔");
    ctx.fillText(subText, padX, padTop + CANVAS_HEIGHT + 86);

    // Vermilion seal stamp
    var sealX = outW - padX - 44;
    var sealY = padTop + CANVAS_HEIGHT + 28;
    ctx.save();
    ctx.fillStyle = "#A63A32";
    ctx.fillRect(sealX, sealY, 44, 44);
    ctx.strokeStyle = "#F6F1E6";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sealX + 3, sealY + 3, 38, 38);
    ctx.fillStyle = "#F6F1E6";
    ctx.font = "600 18px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(author === "张飞" ? "飞" : (author.slice(0, 1) || "飞"), sealX + 22, sealY + 23);
    ctx.restore();

    ctx.fillStyle = "#8C7F6E";
    ctx.font = "15px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "right";
    var priceTag = (m.price || doc.price) ? ("润格 " + (m.price || doc.price) + " 金 · ") : "";
    ctx.fillText(priceTag + author + " 落款", sealX - 14, padTop + CANVAS_HEIGHT + 58);

    return canvas.toDataURL("image/png");
  }

  // ==================== 8. Built-in Showcase Artworks (Zero-API Instant Replay) ====================

  var BUILTIN_GALLERY = [
    {
      id: "builtin_soul_halberd",
      title: "颈上添花",
      author: "张飞",
      price: 380,
      inscription: "画完了。三百八十金。可开发票。",
      dialogue: [
        { speaker: "张飞", text: "画完了。红缨和肩甲多费了半盏朱砂。三百八十金。" },
        { speaker: "请画人", text: "……张飞，这下巴是不是尖得能直接戳死人？还要三百八十金？" },
        { speaker: "张飞", text: "你刚才皱眉，就是这个角度。像不像，不知道。大哥说我画得好。给钱，九折免谈。" },
      ],
      paper: "#EAE2D2",
      styleId: "soul_portrait",
      steps: [
        { tool: "wash_fill" }, { color: "#B83B44" }, { brushSize: 20 },
        { paths: [
          { id: "crimson_tassel_wash", xy: [[105,195],[215,155],[340,175],[360,240],[245,270],[115,265]], smooth: true, grain: 1.3 },
          { id: "cheek_flower_wash", spine: [[400,295,46],[425,310,36]], caps: ["round","round"], grain: 1.2 },
          { id: "hair_red_blush", spine: [[280,320,42],[370,380,50],[520,350,48]], caps: ["round","round"], grain: 1.25 },
        ]},
        { color: "#B5945B" },
        { paths: [
          { id: "pauldron_ochre", xy: [[585,310],[675,265],[695,380],[725,445],[595,460],[565,375]], smooth: true, grain: 1.25 },
          { id: "chest_armor_ochre", xy: [[415,420],[550,405],[565,535],[425,530]], smooth: true, grain: 1.2 },
          { id: "waist_ochre", spine: [[355,610,58],[510,625,54]], caps: ["round","round"], grain: 1.2 },
        ]},
        { color: "#2D2A26" },
        { paths: [
          { id: "pauldron_ink_wash", spine: [[575,415,52],[710,435,62]], caps: ["round","round"], grain: 1.35 },
          { id: "skirt_ink_wash", spine: [[310,665,64],[465,675,70],[545,660,54]], caps: ["round","round"], grain: 1.35 },
          { id: "tassel_ink_wash", spine: [[180,210,48],[265,195,42]], caps: ["round","round"], grain: 1.3 },
        ]},
        { color: "#455A73" },
        { paths: [
          { id: "sleeve_blue_wash", spine: [[580,555,54],[725,650,62]], caps: ["round","round"], grain: 1.3 },
          { id: "collar_blue_wash", spine: [[420,415,32],[395,525,28]], caps: ["round","round"], grain: 1.2 },
        ]},
        { tool: "ink_brush" }, { color: "#1C1917" }, { brushSize: 8 },
        { paths: [
          { id: "halberd_shaft", xy: [[115,280],[360,445],[590,585],[815,720]] },
          { id: "halberd_blade_top", xy: [[110,275],[185,205],[275,185],[450,155],[640,168]] },
          { id: "halberd_blade_hook", xy: [[250,230],[310,215],[355,170]] },
          { id: "jaw_v_shape", xy: [[445,285],[482,368],[542,272]] },
          { id: "hair_crown_top", xy: [[395,215],[495,188],[575,192],[532,250]] },
          { id: "hair_bangs", xy: [[535,235],[488,268],[425,292]] },
          { id: "hair_flow_left1", xy: [[415,260],[315,275],[215,330]] },
          { id: "hair_flow_left2", xy: [[385,335],[255,385],[155,495]] },
          { id: "pauldron_spike1", xy: [[578,345],[655,255],[685,355]] },
          { id: "pauldron_spike2", xy: [[605,395],[715,385],[765,455]] },
          { id: "chest_outline", xy: [[430,410],[548,395],[560,520]] },
          { id: "robe_left_swing", xy: [[325,435],[215,565],[115,695]] },
          { id: "robe_right_swing", xy: [[595,535],[695,620],[805,695]] },
          { id: "waist_belt", xy: [[355,585],[495,610],[545,595]] },
        ]},
        { brushSize: 4 },
        { paths: [
          { id: "eye_left", xy: [[458,278],[478,284],[465,288]] },
          { id: "eye_right", xy: [[506,282],[524,276],[518,286]] },
          { id: "mouth_smirk", xy: [[482,318],[498,316]] },
          { id: "ear_flower", xy: [[402,292],[416,282],[426,298],[412,312],[400,298]] },
        ]},
      ],
    },
    {
      id: "builtin_plum_snow",
      title: "风雪孤梅",
      author: "丹青范本",
      inscription: "寒枝不借东风力，自向霜天开数花。",
      paper: "#F4EFE4",
      steps: [
        { tool: "wash_fill" }, { color: "#C6D3DC" }, { brushSize: 22 },
        { paths: [
          { id: "winter_sky", xy: [[30,25],[970,25],[970,380],[720,420],[320,395],[30,430]], smooth: true, grain: 1.0 },
        ]},
        { color: "#DCE3E6" },
        { paths: [
          { id: "snow_mist", spine: [[40,460,150],[360,440,170],[700,455,165],[960,435,145]], caps: ["round","round"], grain: 0.9 },
        ]},
        { color: "#B8C7D1" },
        { paths: [
          { id: "far_ridge", xy: [[20,560],[240,465],[490,510],[760,445],[980,535],[980,720],[20,720]], smooth: true, grain: 0.95 },
        ]},
        { tool: "gouache_fill" }, { color: "#F7F3EA" }, { brushSize: 16 },
        { paths: [
          { id: "moon_disc", spine: [[765,168,122],[772,168,122]], caps: ["round","round"], grain: 0.45 },
        ]},
        { tool: "ink_brush" }, { color: "#2F2A26" }, { brushSize: 15 },
        { paths: [
          { id: "trunk_main", xy: [[75,710],[185,595],[315,500],[455,415],[605,345],[735,280]] },
        ]},
        { brushSize: 9 },
        { paths: [
          { id: "branch_upper", xy: [[340,480],[390,375],[455,285],[535,220]] },
          { id: "branch_right", xy: [[515,385],[640,380],[770,355],[875,320]] },
          { id: "branch_twig1", xy: [[455,285],[420,210],[380,170]] },
          { id: "branch_twig2", xy: [[640,380],[695,435],[755,465]] },
        ]},
        { tool: "gouache_fill" }, { color: "#B93A3A" }, { brushSize: 10 },
        { paths: [
          { id: "blossom_1", spine: [[448,286,32],[454,282,32]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_2", spine: [[534,224,28],[539,220,28]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_3", spine: [[615,340,34],[621,336,34]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_4", spine: [[732,278,30],[738,275,30]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_5", spine: [[820,338,26],[825,335,26]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_6", spine: [[386,174,24],[391,170,24]], caps: ["round","round"], grain: 0.5 },
          { id: "blossom_7", spine: [[715,448,28],[720,444,28]], caps: ["round","round"], grain: 0.5 },
        ]},
        { color: "#DF7A73" },
        { paths: [
          { id: "petal_hi_1", spine: [[458,280,15],[462,278,15]], caps: ["round","round"], grain: 0.4 },
          { id: "petal_hi_2", spine: [[624,334,16],[628,332,16]], caps: ["round","round"], grain: 0.4 },
          { id: "petal_hi_3", spine: [[740,274,14],[744,272,14]], caps: ["round","round"], grain: 0.4 },
          { id: "bud_1", spine: [[320,492,16],[324,490,16]], caps: ["round","round"], grain: 0.4 },
          { id: "bud_2", spine: [[874,318,14],[878,316,14]], caps: ["round","round"], grain: 0.4 },
        ]},
        { tool: "soft_pencil" }, { color: "#F6E7B8" }, { brushSize: 4 },
        { paths: [
          { id: "stamen_1", xy: [[450,285],[456,277]] },
          { id: "stamen_2", xy: [[618,338],[624,330]] },
          { id: "stamen_3", xy: [[734,276],[740,268]] },
        ]},
        { tool: "gouache_fill" }, { color: "#FFFFFF" }, { brushSize: 6 },
        { paths: [
          { id: "snow_1", spine: [[180,160,10],[183,160,10]], caps: ["round","round"], grain: 0.2 },
          { id: "snow_2", spine: [[290,260,8],[293,260,8]], caps: ["round","round"], grain: 0.2 },
          { id: "snow_3", spine: [[610,130,9],[613,130,9]], caps: ["round","round"], grain: 0.2 },
          { id: "snow_4", spine: [[860,210,10],[863,210,10]], caps: ["round","round"], grain: 0.2 },
          { id: "snow_5", spine: [[520,490,9],[523,490,9]], caps: ["round","round"], grain: 0.2 },
        ]},
      ],
    },
    {
      id: "builtin_misty_river",
      title: "江上孤舟",
      author: "丹青范本",
      inscription: "烟波千顷杳无涯，一点渔灯照晚沙。",
      paper: "#F5F0E3",
      steps: [
        { tool: "wash_fill" }, { color: "#D9D2C0" }, { brushSize: 22 },
        { paths: [
          { id: "sky_wash", xy: [[20,20],[980,20],[980,320],[20,320]], smooth: true, grain: 0.9 },
        ]},
        { color: "#9CB3AE" },
        { paths: [
          { id: "distant_peak", xy: [[40,370],[190,235],[360,315],[545,190],[735,305],[880,240],[970,350],[970,415],[40,415]], smooth: true, grain: 1.0 },
        ]},
        { color: "#6F8B86" },
        { paths: [
          { id: "mid_mountain", xy: [[20,445],[165,335],[320,395],[460,360],[540,445],[20,445]], smooth: true, grain: 1.0 },
        ]},
        { color: "#BACAC6" },
        { paths: [
          { id: "river_surface", spine: [[40,565,220],[480,580,235],[960,560,220]], caps: ["round","round"], grain: 0.85 },
        ]},
        { tool: "gouache_fill" }, { color: "#E6A964" }, { brushSize: 14 },
        { paths: [
          { id: "setting_sun", spine: [[740,145,86],[746,145,86]], caps: ["round","round"], grain: 0.4 },
        ]},
        { tool: "ink_brush" }, { color: "#2E312E" }, { brushSize: 10 },
        { paths: [
          { id: "boat_hull", xy: [[515,540],[585,565],[685,565],[750,536]] },
          { id: "boat_canopy", xy: [[575,545],[605,500],[665,500],[685,545]] },
          { id: "oar_pole", xy: [[555,515],[510,585]] },
        ]},
        { tool: "gouache_fill" }, { color: "#F2B84B" }, { brushSize: 8 },
        { paths: [
          { id: "lantern_glow", spine: [[715,518,22],[719,518,22]], caps: ["round","round"], grain: 0.3 },
        ]},
        { tool: "soft_pencil" }, { color: "#5A6C69" }, { brushSize: 4 },
        { paths: [
          { id: "ripple_1", xy: [[460,595],[615,595],[770,595]] },
          { id: "ripple_2", xy: [[525,625],[650,625],[730,625]] },
          { id: "bird_1", xy: [[250,155],[270,145],[290,158]] },
          { id: "bird_2", xy: [[310,130],[328,122],[346,133]] },
        ]},
      ],
    },
    {
      id: "builtin_celadon_tea",
      title: "案头青瓷",
      author: "丹青范本",
      inscription: "一瓶青釉插春枝，半盏新茶待故人。",
      paper: "#F7F2E7",
      steps: [
        { tool: "wash_fill" }, { color: "#DFD3BE" }, { brushSize: 22 },
        { paths: [
          { id: "table_wash", xy: [[40,485],[960,485],[960,725],[40,725]], smooth: true, grain: 0.9 },
        ]},
        { color: "#C5B49A" },
        { paths: [
          { id: "vase_shadow", spine: [[355,610,70],[505,618,66]], caps: ["round","round"], grain: 0.8 },
        ]},
        { tool: "gouache_fill" }, { color: "#88A89D" }, { brushSize: 16 },
        { paths: [
          { id: "vase_body", spine: [[420,270,58],[420,340,72],[420,445,175],[420,560,145],[420,605,98]], caps: ["flat","flat"], grain: 0.7 },
        ]},
        { color: "#AFC8BE" },
        { paths: [
          { id: "vase_highlight", spine: [[382,390,26],[376,475,32],[386,545,22]], caps: ["round","round"], grain: 0.35 },
        ]},
        { color: "#D6C5A9" },
        { paths: [
          { id: "tea_cup", spine: [[645,535,92],[645,585,78]], caps: ["flat","round"], grain: 0.6 },
        ]},
        { tool: "wash_fill" }, { color: "#A2B07A" }, { brushSize: 10 },
        { paths: [
          { id: "tea_liquid", spine: [[615,532,20],[675,532,20]], caps: ["round","round"], grain: 0.4 },
        ]},
        { tool: "ink_brush" }, { color: "#35302A" }, { brushSize: 7 },
        { paths: [
          { id: "twig_stem", xy: [[422,272],[448,205],[495,148],[555,105]] },
          { id: "twig_side", xy: [[462,186],[395,145],[350,122]] },
        ]},
        { tool: "gouache_fill" }, { color: "#7B9669" }, { brushSize: 10 },
        { paths: [
          { id: "leaf_1", spine: [[495,148,24],[532,140,12]], caps: ["round","round"], grain: 0.5 },
          { id: "leaf_2", spine: [[402,148,22],[365,155,10]], caps: ["round","round"], grain: 0.5 },
          { id: "leaf_3", spine: [[542,114,20],[578,104,8]], caps: ["round","round"], grain: 0.5 },
        ]},
        { tool: "soft_pencil" }, { color: "#9C9284" }, { brushSize: 4 },
        { paths: [
          { id: "steam_1", xy: [[636,510],[624,470],[644,430],[632,390]] },
          { id: "steam_2", xy: [[662,506],[674,468],[658,434]] },
        ]},
      ],
    },
  ];

  function getBuiltinArtworks() {
    return BUILTIN_GALLERY.map(function (item) {
      return {
        id: item.id,
        title: item.title,
        author: item.author,
        price: item.price || 260,
        inscription: item.inscription,
        dialogue: Array.isArray(item.dialogue) ? item.dialogue : [],
        paper: item.paper,
        styleId: item.styleId || "classic",
        operations: expandCompactSteps(item.steps, { paper: item.paper }),
        isBuiltin: true,
        updatedAt: 0,
      };
    });
  }

  return {
    CANVAS_WIDTH: CANVAS_WIDTH,
    CANVAS_HEIGHT: CANVAS_HEIGHT,
    DEFAULT_PAPER: DEFAULT_PAPER,
    VALID_TOOLS: VALID_TOOLS,
    isPaintRegionTool: isPaintRegionTool,
    createDerivedPath: createDerivedPath,
    expandCenterlinePath: expandCenterlinePath,
    expandCompactSteps: expandCompactSteps,
    parseDrawingLLMResponse: parseDrawingLLMResponse,
    renderSingleOperation: renderSingleOperation,
    renderDocumentToCanvas: renderDocumentToCanvas,
    summarizeOperationsForLLM: summarizeOperationsForLLM,
    exportFramedPng: exportFramedPng,
    getBuiltinArtworks: getBuiltinArtworks,
  };
});

