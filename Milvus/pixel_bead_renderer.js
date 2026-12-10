/**
 * Milvus/pixel_bead_renderer.js
 * 「像素拼豆工坊」纯前端像素光栅化 + MARD 221 专业拼豆图纸渲染 + 4级容错解析引擎
 *
 * 致谢 / Attribution:
 * Geometric pixel ops, empty-vs-H2 bead distinction, and MARD bead pattern sheet layout
 * adapted from HHpetra/PixelDraw (MIT License, Copyright (c) 2026 HHpetra).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.PixelBeadRenderer = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  function getPalette() {
    return global.PixelBeadPalette || (typeof require === "function" ? require("./pixel_bead_palette.js") : null);
  }

  function clampInt(v, lo, hi) {
    var n = Math.round(Number(v));
    if (!Number.isFinite(n)) return lo;
    return n < lo ? lo : n > hi ? hi : n;
  }

  function createGrid(width, height, fillCode) {
    var w = clampInt(width || 29, 4, 128);
    var h = clampInt(height || 29, 4, 128);
    var pal = getPalette();
    var resolved = fillCode && pal ? pal.resolveColor(fillCode) : null;
    var code = resolved ? resolved.code : null;
    var cells = new Array(w * h);
    for (var i = 0; i < cells.length; i++) cells[i] = code;
    return { width: w, height: h, cells: cells };
  }

  function cloneGrid(grid) {
    return { width: grid.width, height: grid.height, cells: grid.cells.slice() };
  }

  function setCell(grid, x, y, code, symAxis) {
    var ix = Math.round(x), iy = Math.round(y);
    var w = grid.width, h = grid.height;
    function put(px, py) {
      if (px >= 0 && px < w && py >= 0 && py < h) {
        grid.cells[py * w + px] = code;
      }
    }
    put(ix, iy);
    if (symAxis === "x" || symAxis === "horizontal" || symAxis === "both") {
      put(w - 1 - ix, iy);
    }
    if (symAxis === "y" || symAxis === "vertical" || symAxis === "both") {
      put(ix, h - 1 - iy);
    }
    if (symAxis === "both") {
      put(w - 1 - ix, h - 1 - iy);
    }
  }

  function getCell(grid, x, y) {
    if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) return null;
    return grid.cells[y * grid.width + x];
  }

  function resolveOpColor(colorVal) {
    var pal = getPalette();
    if (!pal) return null;
    var c = pal.resolveColor(colorVal);
    return c ? c.code : null;
  }

  function drawLine(grid, x0, y0, x1, y1, code, brush, symAxis) {
    var ix0 = Math.round(x0), iy0 = Math.round(y0);
    var ix1 = Math.round(x1), iy1 = Math.round(y1);
    var b = Math.max(1, Math.min(8, Math.round(Number(brush) || 1)));
    var dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
    var dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
    var err = dx + dy;
    var safety = 0;
    while (safety++ < 2048) {
      for (var oy = 0; oy < b; oy++) {
        for (var ox = 0; ox < b; ox++) {
          setCell(grid, ix0 + ox - Math.floor(b / 2), iy0 + oy - Math.floor(b / 2), code, symAxis);
        }
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  }

  function drawRect(grid, op, code, symAxis) {
    var x0 = op.x0 !== undefined ? Number(op.x0) : Number(op.x || 0);
    var y0 = op.y0 !== undefined ? Number(op.y0) : Number(op.y || 0);
    var x1 = op.x1 !== undefined ? Number(op.x1) : (x0 + Number(op.w || op.width || 1) - 1);
    var y1 = op.y1 !== undefined ? Number(op.y1) : (y0 + Number(op.h || op.height || 1) - 1);
    var lx = Math.min(Math.round(x0), Math.round(x1));
    var rx = Math.max(Math.round(x0), Math.round(x1));
    var ty = Math.min(Math.round(y0), Math.round(y1));
    var by = Math.max(Math.round(y0), Math.round(y1));
    var fill = op.fill !== false;
    var rad = op.type === "rounded_rect" ? Math.max(0, Math.round(Number(op.radius) || 2)) : 0;

    for (var y = ty; y <= by; y++) {
      for (var x = lx; x <= rx; x++) {
        if (rad > 0) {
          var dx = x < lx + rad ? (lx + rad - x) : (x > rx - rad ? (x - (rx - rad)) : 0);
          var dy = y < ty + rad ? (ty + rad - y) : (y > by - rad ? (y - (by - rad)) : 0);
          if (dx > 0 && dy > 0 && dx * dx + dy * dy > (rad + 0.35) * (rad + 0.35)) continue;
        }
        if (fill) {
          setCell(grid, x, y, code, symAxis);
        } else {
          var b = Math.max(1, Math.min(6, Math.round(Number(op.brush) || 1)));
          if (x < lx + b || x > rx - b || y < ty + b || y > by - b) {
            setCell(grid, x, y, code, symAxis);
          }
        }
      }
    }
  }

  function drawEllipseOrCircle(grid, op, code, symAxis) {
    var cx, cy, rx, ry;
    if (op.type === "circle" && op.diameter !== undefined) {
      var d = Math.max(1, Number(op.diameter));
      rx = ry = d / 2;
      cx = Number(op.x || 0) + (d - 1) / 2;
      cy = Number(op.y || 0) + (d - 1) / 2;
    } else if (op.x0 !== undefined && op.x1 !== undefined && op.y0 !== undefined && op.y1 !== undefined) {
      cx = (Number(op.x0) + Number(op.x1)) / 2;
      cy = (Number(op.y0) + Number(op.y1)) / 2;
      rx = Math.max(0.5, (Math.abs(Number(op.x1) - Number(op.x0)) + 1) / 2);
      ry = Math.max(0.5, (Math.abs(Number(op.y1) - Number(op.y0)) + 1) / 2);
    } else {
      cx = Number(op.cx !== undefined ? op.cx : (op.x || 0));
      cy = Number(op.cy !== undefined ? op.cy : (op.y || 0));
      rx = Math.max(0.5, Number(op.rx !== undefined ? op.rx : (op.r || 3)));
      ry = Math.max(0.5, Number(op.ry !== undefined ? op.ry : rx));
    }
    var fill = op.fill !== false;
    var minX = Math.floor(cx - rx - 1), maxX = Math.ceil(cx + rx + 1);
    var minY = Math.floor(cy - ry - 1), maxY = Math.ceil(cy + ry + 1);
    var innerRx = Math.max(0, rx - 1.15);
    var innerRy = Math.max(0, ry - 1.15);

    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        var nx = (x - cx) / rx;
        var ny = (y - cy) / ry;
        var dOut = nx * nx + ny * ny;
        if (dOut <= 1.02) {
          if (fill) {
            setCell(grid, x, y, code, symAxis);
          } else {
            var inX = innerRx > 0 ? (x - cx) / innerRx : 99;
            var inY = innerRy > 0 ? (y - cy) / innerRy : 99;
            if (inX * inX + inY * inY >= 0.95) {
              setCell(grid, x, y, code, symAxis);
            }
          }
        }
      }
    }
  }

  function drawPolygon(grid, op, code, symAxis) {
    var rawPts = Array.isArray(op.points) ? op.points : [];
    var pts = [];
    for (var i = 0; i < rawPts.length; i++) {
      var p = rawPts[i];
      if (Array.isArray(p) && p.length >= 2) pts.push({ x: Number(p[0]), y: Number(p[1]) });
      else if (p && typeof p === "object" && Number.isFinite(Number(p.x))) pts.push({ x: Number(p.x), y: Number(p.y) });
    }
    if (pts.length < 3) return;
    var fill = op.fill !== false;
    for (var e = 0; e < pts.length; e++) {
      var a = pts[e], b = pts[(e + 1) % pts.length];
      drawLine(grid, a.x, a.y, b.x, b.y, code, 1, symAxis);
    }
    if (!fill) return;
    var minY = grid.height, maxY = 0;
    for (var k = 0; k < pts.length; k++) {
      if (pts[k].y < minY) minY = Math.floor(pts[k].y);
      if (pts[k].y > maxY) maxY = Math.ceil(pts[k].y);
    }
    minY = Math.max(0, minY);
    maxY = Math.min(grid.height - 1, maxY);
    for (var y = minY; y <= maxY; y++) {
      var nodes = [];
      for (var j = 0; j < pts.length; j++) {
        var p1 = pts[j], p2 = pts[(j + 1) % pts.length];
        if ((p1.y <= y && p2.y > y) || (p2.y <= y && p1.y > y)) {
          nodes.push(p1.x + ((y - p1.y) / (p2.y - p1.y)) * (p2.x - p1.x));
        }
      }
      nodes.sort(function (u, v) { return u - v; });
      for (var n = 0; n + 1 < nodes.length; n += 2) {
        var sx = Math.max(0, Math.ceil(nodes[n]));
        var ex = Math.min(grid.width - 1, Math.floor(nodes[n + 1]));
        for (var x = sx; x <= ex; x++) setCell(grid, x, y, code, symAxis);
      }
    }
  }

  function floodFill(grid, startX, startY, targetCode) {
    var sx = Math.round(startX), sy = Math.round(startY);
    if (sx < 0 || sx >= grid.width || sy < 0 || sy >= grid.height) return;
    var orig = getCell(grid, sx, sy);
    if (orig === targetCode) return;
    var stack = [[sx, sy]];
    var visited = {};
    while (stack.length) {
      var cur = stack.pop();
      var cx = cur[0], cy = cur[1];
      if (cx < 0 || cx >= grid.width || cy < 0 || cy >= grid.height) continue;
      var key = cy * grid.width + cx;
      if (visited[key]) continue;
      if (grid.cells[key] !== orig) continue;
      visited[key] = true;
      grid.cells[key] = targetCode;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  }

  function applyOutline(grid, colorCode, connectivity) {
    if (!colorCode) return;
    var w = grid.width, h = grid.height;
    var snap = grid.cells.slice();
    var dirs = connectivity === 8
      ? [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]]
      : [[0,-1],[-1,0],[1,0],[0,1]];
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (snap[y * w + x] !== null) continue;
        var touches = false;
        for (var d = 0; d < dirs.length; d++) {
          var nx = x + dirs[d][0], ny = y + dirs[d][1];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && snap[ny * w + nx] !== null) {
            touches = true;
            break;
          }
        }
        if (touches) grid.cells[y * w + x] = colorCode;
      }
    }
  }

  function applySingleOp(grid, op, symAxis) {
    if (!op || typeof op !== "object") return;
    var t = String(op.type || "").toLowerCase();

    if (t === "symmetry" && Array.isArray(op.ops)) {
      var axis = op.axis || "x";
      for (var si = 0; si < op.ops.length; si++) {
        applySingleOp(grid, op.ops[si], axis);
      }
      return;
    }

    if (t === "erase") {
      if (op.x0 !== undefined || op.w !== undefined) {
        drawRect(grid, Object.assign({}, op, { fill: true }), null, symAxis);
      } else if (op.x !== undefined && op.y !== undefined) {
        setCell(grid, op.x, op.y, null, symAxis);
      }
      return;
    }

    if (t === "replace_color") {
      var fromC = resolveOpColor(op.from);
      var toC = resolveOpColor(op.to);
      for (var ri = 0; ri < grid.cells.length; ri++) {
        if (grid.cells[ri] === fromC) grid.cells[ri] = toC;
      }
      return;
    }

    if (t === "outline") {
      var oc = resolveOpColor(op.color || "H7");
      applyOutline(grid, oc, Number(op.connectivity) === 8 ? 8 : 4);
      return;
    }

    if (t === "pixels") {
      if (typeof op.pixels === "string") {
        var toks = op.pixels.trim().split(/\s+/);
        for (var pi = 0; pi + 2 < toks.length; pi += 3) {
          var px = Number(toks[pi]), py = Number(toks[pi + 1]);
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
          setCell(grid, px, py, resolveOpColor(toks[pi + 2]), symAxis);
        }
      } else if (Array.isArray(op.pixels)) {
        for (var pj = 0; pj < op.pixels.length; pj++) {
          var item = op.pixels[pj];
          if (Array.isArray(item) && item.length >= 3) {
            setCell(grid, item[0], item[1], resolveOpColor(item[2]), symAxis);
          }
        }
      }
      return;
    }

    if (t === "grid" && Array.isArray(op.rows)) {
      var gx = Math.round(Number(op.x || 0));
      var gy = Math.round(Number(op.y || 0));
      var scale = Math.max(1, Math.min(4, Math.round(Number(op.scale) || 1)));
      var legend = (op.legend && typeof op.legend === "object") ? op.legend : {};
      for (var ry = 0; ry < op.rows.length; ry++) {
        var rowStr = String(op.rows[ry] || "");
        var tokens = rowStr.indexOf(" ") !== -1 ? rowStr.trim().split(/\s+/) : rowStr.split("");
        for (var rx = 0; rx < tokens.length; rx++) {
          var ch = tokens[rx];
          if (!ch || ch === ".") continue;
          var mapped = legend[ch] !== undefined ? legend[ch] : ch;
          if (mapped === ".") continue;
          var cellCode = resolveOpColor(mapped);
          for (var sy = 0; sy < scale; sy++) {
            for (var sx = 0; sx < scale; sx++) {
              setCell(grid, gx + rx * scale + sx, gy + ry * scale + sy, cellCode, symAxis);
            }
          }
        }
      }
      return;
    }

    var code = resolveOpColor(op.color);
    if (t === "rect" || t === "rounded_rect") {
      drawRect(grid, op, code, symAxis);
    } else if (t === "circle" || t === "ellipse") {
      drawEllipseOrCircle(grid, op, code, symAxis);
    } else if (t === "line") {
      drawLine(grid, op.x0, op.y0, op.x1, op.y1, code, op.brush || 1, symAxis);
    } else if (t === "polygon") {
      drawPolygon(grid, op, code, symAxis);
    } else if (t === "flood_fill") {
      floodFill(grid, op.x, op.y, code);
    }
  }

  function applyOps(grid, ops) {
    if (!Array.isArray(ops)) return grid;
    for (var i = 0; i < ops.length; i++) {
      applySingleOp(grid, ops[i], null);
    }
    return grid;
  }

  // ==================== 2. 4-Level Resilient LLM JSON Parser ====================

  function extractBalancedObjects(slice) {
    var out = [];
    var depth = 0, inStr = false, esc = false, start = -1;
    for (var i = 0; i < slice.length; i++) {
      var ch = slice[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === "\"") inStr = false;
        continue;
      }
      if (ch === "\"") { inStr = true; continue; }
      if (ch === "{") {
        if (depth === 0) start = i;
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0 && start !== -1) {
          try { out.push(JSON.parse(slice.slice(start, i + 1))); } catch (_) {}
          start = -1;
        } else if (depth < 0) {
          depth = 0;
          start = -1;
        }
      }
    }
    return out;
  }

  function extractStrField(raw, key) {
    var m = raw.match(new RegExp('"' + key + '"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"'));
    if (!m) return "";
    try { return JSON.parse('"' + m[1] + '"'); } catch (_) { return m[1]; }
  }

  function parsePixelLLMResponse(rawText, defaultSize) {
    var text = String(rawText || "").trim().replace(/,\s*([}\]])/g, "$1");
    if (!text) return { ok: false, error: "empty response" };

    var parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {}

    if (!parsed) {
      var cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      var fb = cleaned.indexOf("{"), lb = cleaned.lastIndexOf("}");
      if (fb !== -1 && lb > fb) {
        try { parsed = JSON.parse(cleaned.slice(fb, lb + 1)); } catch (_) {}
      }
    }

    var recovered = false;
    if (!parsed || typeof parsed !== "object") {
      var opsIdx = text.indexOf('"ops"');
      var arrStart = opsIdx !== -1 ? text.indexOf("[", opsIdx) : text.indexOf("[");
      if (arrStart !== -1) {
        var recOps = extractBalancedObjects(text.slice(arrStart + 1));
        if (recOps.length) {
          var wM = text.match(/"width"\s*:\s*(\d+)/);
          var hM = text.match(/"height"\s*:\s*(\d+)/);
          parsed = {
            title: extractStrField(text, "title") || "像素拼豆",
            note: extractStrField(text, "note") || extractStrField(text, "comment") || "",
            width: wM ? Number(wM[1]) : (defaultSize || 29),
            height: hM ? Number(hM[1]) : (defaultSize || 29),
            ops: recOps,
          };
          recovered = true;
        }
      }
    }

    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "unable to parse pixel JSON" };
    }

    var ops = Array.isArray(parsed.ops) ? parsed.ops : (Array.isArray(parsed.operations) ? parsed.operations : []);
    if (!ops.length) {
      return { ok: false, error: "no valid pixel ops found" };
    }

    return {
      ok: true,
      recovered: recovered,
      title: String(parsed.title || "").trim() || "像素拼豆",
      note: String(parsed.note || parsed.comment || parsed.inscription || "").trim(),
      width: clampInt(parsed.width || defaultSize || 29, 8, 128),
      height: clampInt(parsed.height || defaultSize || 29, 8, 128),
      ops: ops,
    };
  }

  // ==================== 3. Bead Statistics ====================

  function computeStats(grid) {
    var pal = getPalette();
    var map = {};
    var totalBeads = 0;
    for (var i = 0; i < grid.cells.length; i++) {
      var code = grid.cells[i];
      if (!code) continue;
      totalBeads++;
      map[code] = (map[code] || 0) + 1;
    }
    var list = Object.keys(map).map(function (code) {
      var info = (pal && pal.BY_CODE[code]) || { code: code, name: code, hex: "#888888", textColor: "#FFFFFF" };
      return {
        code: info.code,
        name: info.name,
        hex: info.hex,
        textColor: info.textColor,
        count: map[code],
      };
    });
    list.sort(function (a, b) { return b.count - a.count; });
    return {
      totalBeads: totalBeads,
      colorCount: list.length,
      counts: list,
    };
  }

  // ==================== 4. Dual Canvas Renderers (Pixel Art & MARD Pattern Sheet) ====================

  function renderPixelArtToCanvas(canvas, grid, options) {
    if (!canvas || !grid) return;
    var opts = options || {};
    var pal = getPalette();
    var w = grid.width, h = grid.height;
    var cellPx = opts.cellPx || Math.max(8, Math.floor(640 / Math.max(w, h)));
    var showGridLines = !!opts.showGridLines;
    var showChecker = opts.showChecker !== false;

    canvas.width = w * cellPx;
    canvas.height = h * cellPx;
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (opts.bgFill) {
      ctx.fillStyle = opts.bgFill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var code = grid.cells[y * w + x];
        var px = x * cellPx, py = y * cellPx;
        if (!code) {
          if (showChecker) {
            ctx.fillStyle = (x + y) % 2 === 0 ? "#F7F3EA" : "#ECE6D9";
            ctx.fillRect(px, py, cellPx, cellPx);
          }
          continue;
        }
        var info = pal && pal.BY_CODE[code];
        ctx.fillStyle = info ? info.hex : "#333333";
        ctx.fillRect(px, py, cellPx, cellPx);
      }
    }

    if (showGridLines && cellPx >= 6) {
      ctx.strokeStyle = "rgba(44, 40, 36, 0.14)";
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= w; gx++) {
        ctx.beginPath();
        ctx.moveTo(gx * cellPx + 0.5, 0);
        ctx.lineTo(gx * cellPx + 0.5, h * cellPx);
        ctx.stroke();
      }
      for (var gy = 0; gy <= h; gy++) {
        ctx.beginPath();
        ctx.moveTo(0, gy * cellPx + 0.5);
        ctx.lineTo(w * cellPx, gy * cellPx + 0.5);
        ctx.stroke();
      }
    }
  }

  function renderPatternSheetToCanvas(canvas, grid, options) {
    if (!canvas || !grid) return;
    var opts = options || {};
    var pal = getPalette();
    var w = grid.width, h = grid.height;
    var stats = computeStats(grid);

    var cellPx = opts.cellPx || (Math.max(w, h) <= 32 ? 28 : Math.max(w, h) <= 56 ? 22 : 16);
    var rulerPx = 28;
    var padX = 28;
    var headerH = 54;
    var gridW = w * cellPx;
    var gridH = h * cellPx;
    var boardTotalW = gridW + rulerPx * 2;

    // Legend layout
    var legendColW = 136;
    var legendCols = Math.max(2, Math.floor(Math.max(boardTotalW, 420) / legendColW));
    var legendRows = Math.ceil(Math.max(1, stats.counts.length) / legendCols);
    var legendRowH = 30;
    var legendH = 44 + legendRows * legendRowH + 20;

    canvas.width = Math.max(boardTotalW + padX * 2, 480);
    canvas.height = headerH + gridH + rulerPx * 2 + legendH;
    var ctx = canvas.getContext("2d");

    // Warm drafting paper background
    ctx.fillStyle = "#FAF7F0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Header
    var title = String(opts.title || "像素拼豆图纸");
    var author = String(opts.author || "像素拼豆工坊");
    ctx.fillStyle = "#2C2824";
    ctx.font = "700 20px 'Noto Serif SC','Songti SC',sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("《" + title + "》 · MARD 221 拼豆图纸", padX, 28);

    ctx.fillStyle = "#6E6254";
    ctx.font = "13px 'Noto Serif SC',sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(w + "×" + h + " · " + stats.colorCount + " 色 · 共 " + stats.totalBeads + " 颗豆 · " + author, canvas.width - padX, 28);

    var ox = Math.floor((canvas.width - gridW) / 2);
    var oy = headerH + rulerPx;

    // Draw cells
    var codeFontPx = Math.max(8, Math.floor(cellPx * 0.36));
    ctx.font = "700 " + codeFontPx + "px ui-monospace,Consolas,monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var cx = ox + x * cellPx;
        var cy = oy + y * cellPx;
        var code = grid.cells[y * w + x];
        if (!code) {
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(cx, cy, cellPx, cellPx);
          continue;
        }
        var info = pal && pal.BY_CODE[code];
        ctx.fillStyle = info ? info.hex : "#666666";
        ctx.fillRect(cx, cy, cellPx, cellPx);
        if (cellPx >= 16) {
          ctx.fillStyle = info ? info.textColor : "#FFFFFF";
          ctx.fillText(code, cx + cellPx / 2, cy + cellPx / 2 + 0.5);
        }
      }
    }

    // Fine 1-cell grid + bold 5-cell & 10-cell counting lines
    for (var gx = 0; gx <= w; gx++) {
      var is10 = gx % 10 === 0;
      var is5 = gx % 5 === 0;
      ctx.strokeStyle = is10 ? "#2C2824" : is5 ? "rgba(166,58,50,0.68)" : "rgba(44,40,36,0.22)";
      ctx.lineWidth = is10 ? 1.8 : is5 ? 1.3 : 0.7;
      ctx.beginPath();
      ctx.moveTo(ox + gx * cellPx, oy);
      ctx.lineTo(ox + gx * cellPx, oy + gridH);
      ctx.stroke();
    }
    for (var gy = 0; gy <= h; gy++) {
      var r10 = gy % 10 === 0;
      var r5 = gy % 5 === 0;
      ctx.strokeStyle = r10 ? "#2C2824" : r5 ? "rgba(166,58,50,0.68)" : "rgba(44,40,36,0.22)";
      ctx.lineWidth = r10 ? 1.8 : r5 ? 1.3 : 0.7;
      ctx.beginPath();
      ctx.moveTo(ox, oy + gy * cellPx);
      ctx.lineTo(ox + gridW, oy + gy * cellPx);
      ctx.stroke();
    }

    // 4-side rulers (1-based)
    ctx.fillStyle = "#6A5E50";
    ctx.font = "600 10px ui-monospace,Consolas,monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var rx = 0; rx < w; rx++) {
      var lblX = String(rx + 1);
      var tx = ox + rx * cellPx + cellPx / 2;
      ctx.fillText(lblX, tx, oy - rulerPx / 2);
      ctx.fillText(lblX, tx, oy + gridH + rulerPx / 2);
    }
    for (var ry = 0; ry < h; ry++) {
      var lblY = String(ry + 1);
      var ty = oy + ry * cellPx + cellPx / 2;
      ctx.fillText(lblY, ox - rulerPx / 2, ty);
      ctx.fillText(lblY, ox + gridW + rulerPx / 2, ty);
    }

    // Legend section
    var ly = oy + gridH + rulerPx + 14;
    ctx.fillStyle = "#2C2824";
    ctx.font = "700 13px 'Noto Serif SC',sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MARD 221 拼豆色号用量清单（共 " + stats.colorCount + " 色 / " + stats.totalBeads + " 颗）", padX, ly + 8);

    var startY = ly + 28;
    for (var i = 0; i < stats.counts.length; i++) {
      var item = stats.counts[i];
      var col = i % legendCols;
      var row = Math.floor(i / legendCols);
      var ix = padX + col * legendColW;
      var iy = startY + row * legendRowH;
      ctx.fillStyle = item.hex;
      ctx.fillRect(ix, iy, 22, 20);
      ctx.strokeStyle = "rgba(44,40,36,0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(ix, iy, 22, 20);

      ctx.fillStyle = item.textColor;
      ctx.font = "700 9px ui-monospace,monospace";
      ctx.textAlign = "center";
      ctx.fillText(item.code, ix + 11, iy + 10.5);

      ctx.fillStyle = "#2C2824";
      ctx.font = "600 12px 'Noto Serif SC',sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(item.name.slice(0, 4) + " ×" + item.count, ix + 28, iy + 10.5);
    }
  }

  // ==================== 5. Built-in Zero-API Showcase Artworks ====================

  var BUILTIN_SHOWCASES = [{"id":"builtin_daifuku_29","title":"草莓奶油大福","author":"PixelDraw · MIT 范图","note":"29×29 小板原版展品：深棕柔和描边 + 3阶明暗草莓与软糯白大福。","width":29,"height":29,"ops":[{"type":"grid","x":0,"y":0,"legend":{"A":"F11","B":"B31","C":"B11","D":"F2","E":"F7","F":"A19","G":"H2","H":"F24","I":"E18","J":"H19","K":"A23"},"rows":[".............................","...............AAAA..........","..............AABBA..........",".........AAAA.ABBCA.AAAA.....",".........ABBAAABBCAAABBA.....",".........ABBCCDCBBCCBBCA.....","........AADCCCDCCCCDBCDAA....","........AEDDFFDCCDDDCCDEA....","......AAAEDFGFFCDFDDDEEEA....","......AGGEDGGFDDDFDDDEEEAA...",".....AAGGEDGFDDDDDDDDEEEGA...","....AAGGGHEFFDDDDDDFEEEHGAA..","...AAGGGIHEDFDDDDDDFEEHIGGA..","..AAGGGIIHEDDDFDDDDEEEHIGGAA.","..AGGGJIIHHEDDFDDDEEEHIIGGJA.",".AAGGGJJIIHHEDDDDEEEHHIIJGJA.",".AGGGGGJIIIHHEEEEEEHHIIGJJJA.",".AGGGGGGGIIIIHHEEHHIIIGJJJJA.",".AGGGGGGGGIIIIHHHHIIIGGGJJJA.",".AGGGGGGGGGGGIIIIIIGGGGJJJJA.",".AJGGGGGGGGGGGGGGGGGGGJJJJKA.",".AAJGGGGGGGGGGGGGGGGGJJJJJAA.","..AJJGGGGGGGGGGGGGGGGJJJJKA..","..AAJJJGGGGGGGGGGGGJJJKJKAA..","...AAJJJJJGGGGGGJJJJJJKKAA...","....AAKKJJJJJJJJJJJKKKKAA....",".....AAAAKKKKKKKKKKKKAAA.....","........AAAAAAAAAAAAAA.......","............................."]}]},{"id":"builtin_shiba_32","title":"宇航员小柴犬","author":"PixelDraw · MIT 范图","note":"32×32 原版展品：深藏青描边 + 冰蓝头盔高光反光与元气柴犬。","width":32,"height":32,"ops":[{"type":"grid","x":0,"y":0,"legend":{"A":"C12","B":"C28","C":"H1","D":"C13","E":"G13","F":"G10","G":"A18","H":"G18","I":"H6","J":"F9","K":"H3","L":"M3","M":"C26"},"rows":["................................","............AAAAAAAA............",".........AAAABBBBBBAAAA.........",".......AAABCCCBDDDDBBBAAA.......","......AABCCCBDDDDDDDDDBBAA......",".....AACCCBDDDDDDDDDDDDBBAA.....","....AACCBEDDDDDDDDDDDDEDBBAA....","...AACCBEFEDDDDDDDDDDEFEDBBAA...","...ABCCBEFGEDDDDDDDDEGFEDDBBA...","..AACCBDEFGGEDDDDDDEGGFEDDBBAA..","..ABCBDDEFGGFEEEEEEFGGFEDDDBBA..","..ABBDDEFFGFFGGGGGGFFGFFEDDBBA..","..ABBDDEFFFHHFGGGGFHHFFFEDDBBA..","..ABDDDEFFFFFFFGGFFFFFFFEDDDBA..","..ABDDDEFFFIIFFFFFFIIFFFEDDDBA..","..ABDDDEFGFCIIFFFFICIFGFEDDDBA..","..ABDDEFGGGIIFHHHHFIIGGGFEDBBA..","..ABDDEFHHGGFHIIIIHFGGHHFEDBCA..","..ABBDEHHHHGHHHIIHHHGHHHHEBCCA..","..AABBEHHHHHIHHIIHHIHHHHHEBCAA..","...ABBDEHHHHHIIIIIIHHHHHEBCCA...","...AABBDEHHHHHIJJIHHHHHEDBBAA...","....AABBDDEHHHHJJHHHHEDDBBAA....",".....AABBBBBBBBBBBBBBBBBBAA.....","......AAAAAAAAAAAAAAAAAAAA......","......ABKCCCCCCCCCCCCCCKBA......","......ALLKKKKKKKKKKKKKKLLA......",".....AALLLLLLLLLLLLLLLLLLAA.....","....AABCCCCCCCCBBCCCLMMLCBAA....","....AABCCCCCCCCKKCCCBMMBCBAA....",".....AAAAAAAAAAAAAAAAAAAAAA.....","................................"]}]},{"id":"builtin_matcha_36","title":"抹茶红豆刨冰","author":"PixelDraw · MIT 范图","note":"36×36 原版展品：层次分明的抹茶冰山、红豆顶饰与玻璃高脚碗。","width":36,"height":36,"ops":[{"type":"grid","x":0,"y":0,"legend":{"A":"F11","B":"F6","C":"M14","D":"H2","E":"G8","F":"G4","G":"C13","H":"G13","I":"C3","J":"B31","K":"H21","L":"G11","M":"B12","N":"B8","O":"C22"},"rows":["....................................","....................................",".............AAAAA.AAA..............","............ABBCBBADDDA.......AA....","...........ABCCBEBBDDDDA.....AFFA...","..........ABCCBEBBCCDDDGA...AFFFHA..","..........AEEBBEBBBEDGGDDA.AFFHFHA..","..........ABBEBBEBEEIIDDDGAAFHHFHA..",".........AJKEBBBEEEGIDDDDGAFFHHFHA..","........AJKKKEEEEKKKGDDDDGAFFHFHA...",".......AJKKKKLKKKKLKKGDGGGAFFFHA....",".......AJKKKLJKKKKLJKKGGGMAFFHA.....","......AJKKKLJJKKKLNNKKLNNNAFFHA.....",".....AJJKKLJJNNKKKLJKKLJJNAFHA......",".....AJJKLJJNNNJKKKLJKLJNNAFHA......","....AJJJLJJNNJJJKKKLNLNNNNFHM.......","....AJJJJNNJJJJJKKLNNNNMNNNMMA......","...AJJJJNNJJJJJNNNNNNNNMMNNMMA......","...AJJJNNNJJNNNNNNNNNNMMMNMMMA......","...AOGNNNNNNNNNMMMNNNMMMMMMGOAA.....","..AGGDDDMNNNNMMMMMMMMMMMMMGGGGGA....","..AGGGDDDDDGGMMMMMMMMMGGGDDDDGOA....","...AOIIGDDDDDDDGGGGGGGGDDDDGIOA.....","...AOIIIOOODDDDDGGGGGGGDDOIIOOA.....","....AOIIDGGOOOOOOOOOOOOIGGOIOA......","....AOIIDDGIGGIIGGIIGGIIGOIIOA......",".....AOIIDGGIGIIGGIIGGIGOIIOA.......","......AOIIGGIGGIGGIGGIGOIIOA........",".......AAOOGIGGIGGIGIGOOOAA.........",".........AAAOOGDGIIOOOAAA...........","...........AAAODGIIOAAA.............","..........AODDDDDGGGGGOA............",".........AOOOOOOOOOOOOOOA...........","..........AAAAAAAAAAAAAA............","....................................","...................................."]}]},{"id":"builtin_capybara_52","title":"泡温泉的水豚","author":"PixelDraw · MIT 范图","note":"52×52 标准大板原版展品：头顶橘子的淡定水豚与热气腾腾温泉。","width":52,"height":52,"ops":[{"type":"grid","x":0,"y":0,"legend":{"A":"H2","B":"C29","C":"C28","D":"B25","E":"H22","F":"D2","G":"B32","H":"G14","I":"F11","J":"A10","K":"A13","L":"G21","M":"G4","N":"F14","O":"G3","P":"C19","Q":"C22","R":"C25","S":"H4","T":"M7"},"rows":["AAABBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","AAAAAAABBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","CCCCAAAACCBBBBBBBCBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","DCDDDDCAAABBBBBBBBBBBCBBBBBBBBBBBBCBBBBBBBBBBCBBBBBB","DDDDDCACCCAADBBBBBBBBABBBBBBBBBBBBBBBBBBBBBBCACBBBBB","DDDDDDCCCCCCAAAABBBBAAABBBBBBBBBBBBBBBBBBBBBBCBBBBBB","DDDDDDDDDDDCCCCBBBBBBABBBBBBBBBBBBBBBBBBBBBBBBBBBBBB","DDDDDDDDDDDDDDDDBBBBBCBBBBBCBBBBBBBBBBCBBBBBBBBBBBCB","DDDDDDBDDDDDDDDDDDDBBBBBBBBBBBBBBBBBBBBBBBBBBBBEBBBB","DBBBDDBBBDDDDDDDDDBBBBBBBBBBBBBBBBBBBBBBBBBBBBABBBBB","BBBBBDBBBBDBDDBBBDBBBBBBBBBBBBDDDBBBBBBBBBBBBABBBBBB","FFFFFFBBBBBBBBDBBBBBBBBBFFFFDGGGDFFFFFFFFFFFFAFFFFFF","FFFFFFFFFFFFFFFFFFFFFFFFFFFHDDDFFFFFFFFFFFFAFFAFFFFF","FFFFFCFFFFFFFAAAFFFFFFFFFFIJJJIFFFFFFFFAAAAAAAFAFFFF","FFFFFFFFFFFFAAAAAAFFFFFFFJKKKJJIFFFFFAAAACCCAAAAACCC","FFFFFFFFFFFEAACCAAAAFFFFJKKKJJJJIFFFCCCCCCCCCCCACCCC","FFFFFFFFFAAAACCCCCCCCFFFJKJJJJJJIFCIIICCCCCCCCAACCCC","FFFFCCCCCACCCCCCCCIICCCFIJJJJJJJICILLLICCCCCCAACCCCC","CCCCCCCCAACCCCCCCILLICCIIIJJJJJIIILLHLLICCCCAACCCCCC","CCCCCCCCACCCCCCCILLLLIIILLIIIIILHIIHHHLICCCAACCCCCCC","CCCAACCCAECCCCAAILLLLILLMMMMMLLLLHIIHLLICCCACCCCAACC","CCAEAEECCAACCAEAEILLILMMMMMMMMLLLLHIILIECCCAECCAEAEC","AAMLLHAAAAAAAMLLHAIILMMMMMMMMMLLLLLHIILHAAAAAAAMLLHA","LLMLLHLLLLLALMLLHLILMMMMMMMMMMLLLLLHHILHLLLLLAEMLLHL","LLMLLHMMMMLALMLLHILMMMMMMMMMMLLLLLLHHILHMMMLLLEMLLHL","LLMLLHLLLLAELMLLHIMMIIMMMMIIILLLLLLHHHIHLLLLLLLMLLHL","HHMLLHHHHAEHHMLLIMMIMMIMLILLLILLLLLHHHIHHHHHHHHMLLHH","MMMLLHMMMAMMMMLLIMMMMMMLILLLLLILLLLHHHIHMMMMMMMMLLHM","LLMLLHLLLLELLMIIIMMNNMMLLLLLLLLLLLLHHHIHLLLLLLLMLLHL","LLMLLHLLLLLLLIIIIIMMMMMLLLLOOONLLLLHHHIHLLLLLLLMLLHL","HHLHHHHHHHHPIILLHIOOOMMLLLONNNNNLLLLHHIPPPPPPPPPHHHH","PPPPPPPPPPPPIIHHHIIOOOMLLLLNNNNLLLLLHHIQQPPPPPPPPPPP","PPPPPPPRRRRRILIIIIOOOOOLLLLLLLLLLLLLHHIIQQQQQQPPPPPH","PPPRRRRRRRRRILOOIOOOOOIMLLLLLLLLLLLLLHHIIQQQQQQQQDGG","RRRRRRRRRDDRILMOIOOOOIOMLLLLLLLLLLLLLHHHIIQQQQQHDGGG","RRRRRRRRHJJRIHMOOIIIIOOMLLLLLLLLLLLLLLHHHIQQQHGGGDGD","RRRRRRRRKKJRQIHMOOOOOOMMLLLLLLLLLLLLLLLHHIQQGGGGGDDG","RRRRRRJKKJJHQIILMMMMMMMLLLLLLLLHHLLLLLLHHIQDGHGGDDDH","RSAAAAQJJJJHQRIHLLMMMMLLLLLLLMLLLHLLLLLHHIQGIIDDDHHH","AAEEEEAQHHHRRPIILLLLMMMLLLLLMMMLLHLLLLLHHIRGHDDHHHHH","EEEEETSSAAAQRRRIHLLLLLLLLLLMMMLLHLLLLLHHHIRDAGDQHLHH","EETTTTTSQRRRRRRIIHLLLLLLLLLMLLLHLLLLLHHHHHRRARRSHLHH","TTTTTTSSQQRRRRRRIIIHHLLLLLLLHHHHHHHHHHHHIPPARRSAHLHH","TTTTTSSSQQQRRRAARRIIIIHHHHHHHHHHHHHHHHAARRRARRSTHLHH","SSSAAAAAAEQQQRRRAAAAAIIIIIIIIIIIIIIIIAARRPRARSTTHLHT","SSAAAAAAAAEQQQQQPRRRRAAAAAAAAAAAAAAARRRRQQARRQSTTTHT","SAAAAAEEEEESRRRRRRRRRRRRRRRRRRRRRRRDDRQQQARRRAASTTTT","AAAEEEEEEETSSQQQQQQQRRRRRRRRRRQQQQKJJJQQQQAAARRSAAAA","EEEETTTTTTSSSQQQQQRRRQQQQQQQQRQRRKKJJJHQQQQQRSAAEEEE","ETTTTTTTTTSSSQQQQQQQQRRRRRRRRRRQQJJJJHQQQRRRSAEEEEEE","TTTTTTTTSSSSSQQQQQQQQQQQQQQQQQQRRQHHHQQRRQPSEEEETTEE","TTTTSSSSSSSSSPPPPPPPPPPPPPPPPPPPPRAAAARPPPPSTTTTTTTT"]}]}];

  function getBuiltinArtworks() {
    return BUILTIN_SHOWCASES.map(function (item) {
      var grid = createGrid(item.width, item.height, null);
      applyOps(grid, item.ops);
      return {
        id: item.id,
        title: item.title,
        author: item.author,
        note: item.note,
        grid: grid,
        isBuiltin: true,
        updatedAt: 0,
      };
    });
  }

  return {
    createGrid: createGrid,
    cloneGrid: cloneGrid,
    setCell: setCell,
    getCell: getCell,
    floodFill: floodFill,
    applyOutline: applyOutline,
    applyOps: applyOps,
    parsePixelLLMResponse: parsePixelLLMResponse,
    computeStats: computeStats,
    renderPixelArtToCanvas: renderPixelArtToCanvas,
    renderPatternSheetToCanvas: renderPatternSheetToCanvas,
    getBuiltinArtworks: getBuiltinArtworks,
  };
});

