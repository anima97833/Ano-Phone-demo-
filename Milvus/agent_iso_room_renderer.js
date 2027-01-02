/**
 * Milvus/agent_iso_room_renderer.js
 * 密探私室 2.5D 高清建筑渲染器
 * 还原远山云瀑、青石庭院、汉风须弥座台基、木牌、15×15 错缝木地板、双侧 15×6 灰泥木梁墙体与翠绿网格高亮
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.AgentIsoRoomRenderer = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  function drawPoly(ctx, pts, fill, stroke, lineWidth) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }

  function drawMountainBackdrop(ctx, viewW, viewH, camera) {
    // 1. 天空与水墨远山渐层
    var skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
    skyGrad.addColorStop(0, "#979CC4");
    skyGrad.addColorStop(0.24, "#6D78A6");
    skyGrad.addColorStop(0.52, "#46557C");
    skyGrad.addColorStop(0.72, "#626E8A");
    skyGrad.addColorStop(1, "#7B859D");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    var parallaxX = ((camera && camera.panX) || 0) * 0.12;
    var horizonY = Math.max(viewH * 0.36, 210);

    // 2. 远山轮廓（靛青叠嶂）
    ctx.save();
    ctx.translate(parallaxX, 0);

    // 远景淡雾山峰
    ctx.fillStyle = "rgba(86, 98, 146, 0.72)";
    ctx.beginPath();
    ctx.moveTo(-viewW * 0.4, horizonY + 80);
    ctx.lineTo(-viewW * 0.15, horizonY - 120);
    ctx.lineTo(viewW * 0.08, horizonY - 210);
    ctx.lineTo(viewW * 0.28, horizonY - 70);
    ctx.lineTo(viewW * 0.48, horizonY - 190);
    ctx.lineTo(viewW * 0.72, horizonY - 95);
    ctx.lineTo(viewW * 0.94, horizonY - 220);
    ctx.lineTo(viewW * 1.35, horizonY + 80);
    ctx.closePath();
    ctx.fill();

    // 瀑布云雾丝带
    var mistGrad = ctx.createLinearGradient(0, horizonY - 140, 0, horizonY + 40);
    mistGrad.addColorStop(0, "rgba(230, 236, 250, 0.48)");
    mistGrad.addColorStop(0.5, "rgba(216, 224, 244, 0.22)");
    mistGrad.addColorStop(1, "rgba(180, 194, 224, 0)");
    ctx.fillStyle = mistGrad;
    ctx.beginPath();
    ctx.ellipse(viewW * 0.56, horizonY - 55, viewW * 0.28, 48, -0.06, 0, Math.PI * 2);
    ctx.fill();

    // 细瀑
    ctx.fillStyle = "rgba(226, 234, 250, 0.55)";
    ctx.beginPath();
    ctx.moveTo(viewW * 0.55, horizonY - 122);
    ctx.quadraticCurveTo(viewW * 0.59, horizonY - 68, viewW * 0.61, horizonY - 10);
    ctx.lineTo(viewW * 0.54, horizonY - 12);
    ctx.quadraticCurveTo(viewW * 0.55, horizonY - 66, viewW * 0.52, horizonY - 120);
    ctx.closePath();
    ctx.fill();

    // 近景青黛山崖
    ctx.fillStyle = "rgba(67, 79, 122, 0.85)";
    ctx.beginPath();
    ctx.moveTo(-viewW * 0.3, horizonY + 90);
    ctx.lineTo(viewW * 0.04, horizonY - 165);
    ctx.lineTo(viewW * 0.16, horizonY - 145);
    ctx.lineTo(viewW * 0.24, horizonY - 40);
    ctx.lineTo(viewW * 0.36, horizonY - 175);
    ctx.lineTo(viewW * 0.47, horizonY - 35);
    ctx.lineTo(viewW * 0.78, horizonY - 170);
    ctx.lineTo(viewW * 0.96, horizonY - 130);
    ctx.lineTo(viewW * 1.25, horizonY + 90);
    ctx.closePath();
    ctx.fill();

    // 山脚湖面薄霭
    var fogGrad = ctx.createLinearGradient(0, horizonY - 30, 0, horizonY + 90);
    fogGrad.addColorStop(0, "rgba(176, 190, 218, 0.28)");
    fogGrad.addColorStop(1, "rgba(74, 88, 122, 0)");
    ctx.fillStyle = fogGrad;
    ctx.fillRect(-viewW * 0.3, horizonY - 30, viewW * 1.6, 120);
    ctx.restore();
  }

  function drawCourtyardStoneBase(ctx, M) {
    // 围绕台基铺设一层柔和的等距青石板庭院
    var pad = 6;
    var uMin = -3, uMax = M.SPEC.FLOOR_U + pad;
    var vMin = -3, vMax = M.SPEC.FLOOR_V + pad;
    var quad = [
      M.project(uMin, vMin, -0.8),
      M.project(uMax, vMin, -0.8),
      M.project(uMax, vMax, -0.8),
      M.project(uMin, vMax, -0.8)
    ];
    drawPoly(ctx, quad, "#7E899E", null);

    // 青石砖缝（等距大块石砖）
    ctx.strokeStyle = "rgba(62, 72, 92, 0.26)";
    ctx.lineWidth = 1.1;
    for (var u = uMin; u <= uMax; u += 1.5) {
      var a = M.project(u, vMin, -0.8);
      var b = M.project(u, vMax, -0.8);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (var v = vMin; v <= vMax; v += 1.5) {
      var c = M.project(uMin, v, -0.8);
      var d = M.project(uMax, v, -0.8);
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }
  }

  function drawStoneTerraceAndStairs(ctx, M, ownerName) {
    var U = M.SPEC.FLOOR_U;
    var V = M.SPEC.FLOOR_V;
    var m = 1.15; // 台基外延宽度

    // 1. 台基外圈顶面（素白青石）
    var outerTop = [
      M.project(-0.35, -0.35, 0),
      M.project(U + m, -0.35, 0),
      M.project(U + m, V + m, 0),
      M.project(-0.35, V + m, 0)
    ];
    drawPoly(ctx, outerTop, "#E7E2D3", "#9D9788", 1.2);

    // 内嵌暖褐边线
    var innerRim = [
      M.project(-0.1, -0.1, 0),
      M.project(U + 0.35, -0.1, 0),
      M.project(U + 0.35, V + 0.35, 0),
      M.project(-0.1, V + 0.35, 0)
    ];
    drawPoly(ctx, innerRim, "#DFD9C8", "#745746", 1.8);

    // 2. 台基左下斜立面（沿 u = -0.35..U+m, v = V+m）
    var leftSkirt = [
      M.project(-0.35, V + m, 0),
      M.project(U + m, V + m, 0),
      M.project(U + m, V + m, -0.78),
      M.project(-0.35, V + m, -0.78)
    ];
    drawPoly(ctx, leftSkirt, "#D4CFC0", "#8A8475", 1.2);

    // 台基底部收边线
    var leftFoot = [
      M.project(-0.35, V + m, -0.62),
      M.project(U + m, V + m, -0.62),
      M.project(U + m, V + m, -0.78),
      M.project(-0.35, V + m, -0.78)
    ];
    drawPoly(ctx, leftFoot, "#BDB7A8", "#7D776A", 1);

    // 3. 台基右下斜立面（沿 u = U+m, v = -0.35..V+m）
    var rightSkirt = [
      M.project(U + m, -0.35, 0),
      M.project(U + m, V + m, 0),
      M.project(U + m, V + m, -0.78),
      M.project(U + m, -0.35, -0.78)
    ];
    drawPoly(ctx, rightSkirt, "#C4BFAF", "#7E786A", 1.2);

    var rightFoot = [
      M.project(U + m, -0.35, -0.62),
      M.project(U + m, V + m, -0.62),
      M.project(U + m, V + m, -0.78),
      M.project(U + m, -0.35, -0.78)
    ];
    drawPoly(ctx, rightFoot, "#ABA596", "#716C60", 1);

    // 4. 右侧 3 级石台阶（位于 u = U+0.4..U+m, v = 6.2..8.6）
    var sv0 = 6.2, sv1 = 8.6;
    for (var s = 0; s < 3; s++) {
      var su0 = U + 0.35 + s * 0.28;
      var su1 = su0 + 0.30;
      var szTop = -s * 0.24;
      var szBot = szTop - 0.24;
      var tread = [
        M.project(su0, sv0, szTop),
        M.project(su1, sv0, szTop),
        M.project(su1, sv1, szTop),
        M.project(su0, sv1, szTop)
      ];
      drawPoly(ctx, tread, "#E2DDD0", "#8D8779", 0.9);
      var riser = [
        M.project(su1, sv0, szTop),
        M.project(su1, sv1, szTop),
        M.project(su1, sv1, szBot),
        M.project(su1, sv0, szBot)
      ];
      drawPoly(ctx, riser, "#B8B2A3", "#7C7668", 0.9);
    }

    // 5. 左下角「土地所有者」古风木牌
    drawOwnerPlaque(ctx, M, ownerName);

    // 6. 右下角「扩充」小木牌装饰
    drawExpandPlaque(ctx, M);
  }

  function drawOwnerPlaque(ctx, M, ownerName) {
    var V = M.SPEC.FLOOR_V + 1.18;
    var pTL = M.project(1.6, V, 0.22);
    var pTR = M.project(4.6, V, 0.22);
    var pBR = M.project(4.6, V, -0.76);
    var pBL = M.project(1.6, V, -0.76);

    // 木柱支脚
    ctx.strokeStyle = "#5B3E2A";
    ctx.lineWidth = 4;
    var legLTop = M.project(2.1, V, -0.65);
    var legLBot = M.project(2.1, V, -1.02);
    var legRTop = M.project(4.1, V, -0.65);
    var legRBot = M.project(4.1, V, -1.02);
    ctx.beginPath();
    ctx.moveTo(legLTop.x, legLTop.y); ctx.lineTo(legLBot.x, legLBot.y);
    ctx.moveTo(legRTop.x, legRTop.y); ctx.lineTo(legRBot.x, legRBot.y);
    ctx.stroke();

    // 木牌主体
    drawPoly(ctx, [pTL, pTR, pBR, pBL], "#E8CFAF", "#6B4930", 2.2);

    // 倾斜书写「土地所有者 / 密探名」
    ctx.save();
    var cx = (pTL.x + pBR.x) * 0.5;
    var cy = (pTL.y + pBR.y) * 0.5;
    var angle = Math.atan2(pTR.y - pTL.y, pTR.x - pTL.x);
    ctx.translate(cx, cy);
    ctx.transform(1, Math.tan(angle), 0, 1, 0, 0);
    ctx.fillStyle = "#5E3F29";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 10px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText("土地所有者", 0, -7);
    ctx.font = "800 11px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText((ownerName || "密探").slice(0, 8), 0, 7);
    ctx.restore();
  }

  function drawExpandPlaque(ctx, M) {
    var U = M.SPEC.FLOOR_U + 1.18;
    var pTL = M.project(U, 10.6, -0.15);
    var pTR = M.project(U, 9.2, -0.15);
    var pBR = M.project(U, 9.2, -0.74);
    var pBL = M.project(U, 10.6, -0.74);
    drawPoly(ctx, [pTL, pTR, pBR, pBL], "#E5C8A3", "#5F4028", 1.8);

    ctx.save();
    var cx = (pTL.x + pBR.x) * 0.5;
    var cy = (pTL.y + pBR.y) * 0.5;
    var angle = Math.atan2(pTR.y - pTL.y, pTR.x - pTL.x);
    ctx.translate(cx, cy);
    ctx.transform(1, Math.tan(angle), 0, 1, 0, 0);
    ctx.fillStyle = "#4A2E1A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 10px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText("扩充", 0, 0);
    ctx.restore();
  }

  function drawWoodFloor(ctx, M, onRenderFloorSurfaces) {
    var U = M.SPEC.FLOOR_U;
    var V = M.SPEC.FLOOR_V;

    // 1. 地板暖棕底面（自然透视渐变）
    var topP = M.project(0, 0, 0);
    var botP = M.project(U, V, 0);
    var floorGrad = ctx.createLinearGradient(topP.x, topP.y, botP.x, botP.y);
    floorGrad.addColorStop(0, "#AA8052");
    floorGrad.addColorStop(0.5, "#B68C5D");
    floorGrad.addColorStop(1, "#BE9566");

    var floorQuad = [
      M.project(0, 0, 0),
      M.project(U, 0, 0),
      M.project(U, V, 0),
      M.project(0, V, 0)
    ];
    drawPoly(ctx, floorQuad, floorGrad, "#6C4C30", 1.4);

    // 2. 交错木条地板拼花（严格对齐图 1 / 图 2 的长条错缝木板）
    ctx.strokeStyle = "rgba(88, 56, 28, 0.34)";
    ctx.lineWidth = 1;
    for (var v = 1; v < V; v++) {
      var p1 = M.project(0, v, 0);
      var p2 = M.project(U, v, 0);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (var row = 0; row < V; row++) {
      var offset = (row % 2 === 0) ? 0 : 1.5;
      for (var col = offset; col < U; col += 3) {
        if (col <= 0) continue;
        var s1 = M.project(col, row, 0);
        var s2 = M.project(col, row + 1, 0);
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
      }
    }

    // 2.5 自定义地板表面渲染钩子（在默认木板之上、墙根 AO 阴影之下，保证自然立体感与局部透明露底）
    if (typeof onRenderFloorSurfaces === "function") {
      onRenderFloorSurfaces(ctx, M);
    }

    // 3. 墙根柔和环境遮蔽阴影（AO）
    var leftAo = [
      M.project(0, 0, 0),
      M.project(0.55, 0, 0),
      M.project(0.55, V, 0),
      M.project(0, V, 0)
    ];
    drawPoly(ctx, leftAo, "rgba(62, 40, 20, 0.14)", null);
    var rightAo = [
      M.project(0, 0, 0),
      M.project(U, 0, 0),
      M.project(U, 0.55, 0),
      M.project(0, 0.55, 0)
    ];
    drawPoly(ctx, rightAo, "rgba(62, 40, 20, 0.11)", null);
  }

  function drawWalls(ctx, M, onRenderWallSurfaces, onRenderWallDecors) {
    var L = M.SPEC.WALL_LEN;
    var H = M.SPEC.WALL_HEIGHT;
    var beamH = 0.42;

    // 1. 左墙主体（15×6，暖白宣纸灰泥）
    var leftWall = [
      M.project(0, 0, H),
      M.project(0, L, H),
      M.project(0, L, 0),
      M.project(0, 0, 0)
    ];
    var lGrad = ctx.createLinearGradient(leftWall[0].x, leftWall[0].y, leftWall[2].x, leftWall[2].y);
    lGrad.addColorStop(0, "#F5F1E3");
    lGrad.addColorStop(1, "#EAE4D2");
    drawPoly(ctx, leftWall, lGrad, "#523A2A", 1.3);

    // 2. 右墙主体（15×6，微暖灰泥形成墙角明暗折面）
    var rightWall = [
      M.project(0, 0, H),
      M.project(L, 0, H),
      M.project(L, 0, 0),
      M.project(0, 0, 0)
    ];
    var rGrad = ctx.createLinearGradient(rightWall[0].x, rightWall[0].y, rightWall[2].x, rightWall[2].y);
    rGrad.addColorStop(0, "#EFEAD9");
    rGrad.addColorStop(1, "#E3DCC8");
    drawPoly(ctx, rightWall, rGrad, "#523A2A", 1.3);

    // 2.5 墙面贴纸/墙纸渲染钩子（位于灰泥之上、深木顶梁之下）
    if (typeof onRenderWallSurfaces === "function") {
      onRenderWallSurfaces(ctx, M);
    }

    // 2.6 墙上挂件渲染钩子（位于墙纸之上、深木顶梁之下）
    if (typeof onRenderWallDecors === "function") {
      onRenderWallDecors(ctx, M);
    }

    // 3. 顶部深胡桃木厚檐梁（内立面 + 顶厚度面）
    var leftBeamInner = [
      M.project(0, 0, H),
      M.project(0, L, H),
      M.project(0, L, H - beamH),
      M.project(0, 0, H - beamH)
    ];
    drawPoly(ctx, leftBeamInner, "#4C3323", "#362216", 1);

    var rightBeamInner = [
      M.project(0, 0, H),
      M.project(L, 0, H),
      M.project(L, 0, H - beamH),
      M.project(0, 0, H - beamH)
    ];
    drawPoly(ctx, rightBeamInner, "#412A1C", "#2F1D12", 1);

    // 墙顶厚檐（向墙外微拓 0.36 格）
    var capT = 0.36;
    var leftCap = [
      M.project(0, 0, H),
      M.project(-capT, -capT, H),
      M.project(-capT, L, H),
      M.project(0, L, H)
    ];
    drawPoly(ctx, leftCap, "#B9AA98", "#5A4434", 1);

    var rightCap = [
      M.project(0, 0, H),
      M.project(L, 0, H),
      M.project(L, -capT, H),
      M.project(-capT, -capT, H)
    ];
    drawPoly(ctx, rightCap, "#ACA08F", "#5A4434", 1);

    // 左端与右端深木立柱封边
    var leftEndPillar = [
      M.project(0, L, H),
      M.project(-capT, L, H),
      M.project(-capT, L, 0),
      M.project(0, L, 0)
    ];
    drawPoly(ctx, leftEndPillar, "#4A3122", "#321F14", 1.1);

    var rightEndPillar = [
      M.project(L, 0, H),
      M.project(L, -capT, H),
      M.project(L, -capT, 0),
      M.project(L, 0, 0)
    ];
    drawPoly(ctx, rightEndPillar, "#3D271A", "#2A1A10", 1.1);

    // 墙角垂直细线
    var cornerTop = M.project(0, 0, H);
    var cornerBot = M.project(0, 0, 0);
    ctx.strokeStyle = "rgba(74, 52, 36, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cornerTop.x, cornerTop.y);
    ctx.lineTo(cornerBot.x, cornerBot.y);
    ctx.stroke();
  }

  function drawStandardGrid(ctx, M, showFullGrid) {
    var U = M.SPEC.FLOOR_U;
    var V = M.SPEC.FLOOR_V;
    var H = M.SPEC.WALL_HEIGHT;

    // 地面 15×15 网格线
    ctx.strokeStyle = showFullGrid ? "rgba(255, 248, 226, 0.42)" : "rgba(92, 62, 34, 0.12)";
    ctx.lineWidth = showFullGrid ? 0.95 : 0.6;
    for (var u = 0; u <= U; u++) {
      var a = M.project(u, 0, 0);
      var b = M.project(u, V, 0);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (var v = 0; v <= V; v++) {
      var c = M.project(0, v, 0);
      var d = M.project(U, v, 0);
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }

    if (!showFullGrid) return;

    // 左墙 15×6 网格线
    ctx.strokeStyle = "rgba(116, 94, 72, 0.24)";
    ctx.lineWidth = 0.85;
    for (var lv = 1; lv < V; lv++) {
      var l1 = M.project(0, lv, 0);
      var l2 = M.project(0, lv, H);
      ctx.beginPath(); ctx.moveTo(l1.x, l1.y); ctx.lineTo(l2.x, l2.y); ctx.stroke();
    }
    for (var lz = 1; lz < H; lz++) {
      var l3 = M.project(0, 0, lz);
      var l4 = M.project(0, V, lz);
      ctx.beginPath(); ctx.moveTo(l3.x, l3.y); ctx.lineTo(l4.x, l4.y); ctx.stroke();
    }

    // 右墙 15×6 网格线
    for (var ru = 1; ru < U; ru++) {
      var r1 = M.project(ru, 0, 0);
      var r2 = M.project(ru, 0, H);
      ctx.beginPath(); ctx.moveTo(r1.x, r1.y); ctx.lineTo(r2.x, r2.y); ctx.stroke();
    }
    for (var rz = 1; rz < H; rz++) {
      var r3 = M.project(0, 0, rz);
      var r4 = M.project(U, 0, rz);
      ctx.beginPath(); ctx.moveTo(r3.x, r3.y); ctx.lineTo(r4.x, r4.y); ctx.stroke();
    }
  }

  function drawHighlightCell(ctx, M, cell, isSelected) {
    if (!cell) return;
    var poly = M.getCellPolygon(cell.plane, cell.u, cell.v, cell.z);
    var fill = isSelected ? "rgba(114, 214, 118, 0.48)" : "rgba(134, 224, 138, 0.28)";
    var stroke = isSelected ? "rgba(76, 178, 84, 0.95)" : "rgba(98, 198, 104, 0.72)";
    drawPoly(ctx, poly, fill, stroke, isSelected ? 2 : 1.3);

    // 中心微星点（复刻参考图 2 的翠绿格子高亮质感）
    if (isSelected) {
      var cx = (poly[0].x + poly[2].x) * 0.5;
      var cy = (poly[0].y + poly[2].y) * 0.5;
      ctx.fillStyle = "rgba(255, 255, 232, 0.85)";
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHighlightColumn(ctx, M, colHit) {
    if (!colHit || (colHit.plane !== "wallL" && colHit.plane !== "wallR")) return;
    var H = M.SPEC.WALL_HEIGHT;
    var poly;
    if (colHit.plane === "wallL") {
      poly = [
        M.project(0, colHit.col, H),
        M.project(0, colHit.col + 1, H),
        M.project(0, colHit.col + 1, 0),
        M.project(0, colHit.col, 0)
      ];
    } else {
      poly = [
        M.project(colHit.col, 0, H),
        M.project(colHit.col + 1, 0, H),
        M.project(colHit.col + 1, 0, 0),
        M.project(colHit.col, 0, 0)
      ];
    }
    drawPoly(ctx, poly, "rgba(114, 214, 118, 0.30)", "rgba(84, 194, 92, 0.92)", 1.8);
  }

  function drawHighlightWallRect(ctx, M, rect) {
    if (!rect || (rect.plane !== "wallL" && rect.plane !== "wallR")) return;
    var c0 = rect.col;
    var c1 = rect.col + (rect.spanW || 1);
    var z0 = rect.z;
    var z1 = rect.z + (rect.spanH || 1);
    var poly;
    if (rect.plane === "wallL") {
      poly = [
        M.project(0, c0, z1),
        M.project(0, c1, z1),
        M.project(0, c1, z0),
        M.project(0, c0, z0)
      ];
    } else {
      poly = [
        M.project(c0, 0, z1),
        M.project(c1, 0, z1),
        M.project(c1, 0, z0),
        M.project(c0, 0, z0)
      ];
    }
    var fill = rect.isRemove
      ? "rgba(232, 166, 84, 0.30)"
      : (rect.valid ? "rgba(114, 214, 118, 0.28)" : "rgba(224, 96, 84, 0.30)");
    var stroke = rect.isRemove
      ? "rgba(220, 134, 42, 0.95)"
      : (rect.valid ? "rgba(84, 194, 92, 0.94)" : "rgba(218, 72, 62, 0.94)");
    drawPoly(ctx, poly, fill, stroke, 1.9);
  }

  function drawHighlightFloorRect(ctx, M, rect) {
    if (!rect) return;
    var u0 = rect.u;
    var u1 = rect.u + (rect.spanU || 1);
    var v0 = rect.v;
    var v1 = rect.v + (rect.spanV || 1);
    var poly = [
      M.project(u0, v0, 0),
      M.project(u1, v0, 0),
      M.project(u1, v1, 0),
      M.project(u0, v1, 0)
    ];
    var fill = rect.isRemove
      ? "rgba(232, 166, 84, 0.30)"
      : (rect.valid ? "rgba(114, 214, 118, 0.28)" : "rgba(224, 96, 84, 0.30)");
    var stroke = rect.isRemove
      ? "rgba(220, 134, 42, 0.95)"
      : (rect.valid ? "rgba(84, 194, 92, 0.94)" : "rgba(218, 72, 62, 0.94)");
    drawPoly(ctx, poly, fill, stroke, 1.9);
  }

  function renderFrame(ctx, viewW, viewH, state) {
    var M = global.AgentIsoRoomMath;
    if (!ctx || !M) return;

    var camera = (state && state.camera) || { zoom: 1, panX: 0, panY: 0 };
    var ownerName = (state && state.ownerName) || "密探";
    var showGrid = Boolean(state && state.showGrid);

    ctx.clearRect(0, 0, viewW, viewH);
    drawMountainBackdrop(ctx, viewW, viewH, camera);

    ctx.save();
    ctx.translate(viewW * 0.5 + camera.panX, viewH * 0.5 + camera.panY);
    ctx.scale(camera.zoom, camera.zoom);

    drawCourtyardStoneBase(ctx, M);
    drawStoneTerraceAndStairs(ctx, M, ownerName);
    drawWoodFloor(ctx, M, state && state.onRenderFloorSurfaces);
    drawWalls(ctx, M, state && state.onRenderWallSurfaces, state && state.onRenderWallDecors);
    drawStandardGrid(ctx, M, showGrid);

    if (state && state.hoverFloorRect) {
      drawHighlightFloorRect(ctx, M, state.hoverFloorRect);
    } else if (state && state.hoverWallRect) {
      drawHighlightWallRect(ctx, M, state.hoverWallRect);
    } else if (state && state.hoverColumn) {
      drawHighlightColumn(ctx, M, state.hoverColumn);
    } else if (state && state.hoverCell) {
      drawHighlightCell(ctx, M, state.hoverCell, false);
    }
    if (state && state.selectedCell) {
      drawHighlightCell(ctx, M, state.selectedCell, true);
    }

    // 预留后续家具与密探实体渲染钩子
    if (state && typeof state.onRenderEntities === "function") {
      state.onRenderEntities(ctx, M);
    }

    ctx.restore();
  }

  return {
    renderFrame: renderFrame
  };
});

