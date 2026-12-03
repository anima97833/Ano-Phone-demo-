/**
 * Milvus/cottage_manor_interior.js (v1.0)
 * 「广陵王府 · 栖霞正堂微缩精装交互引擎」
 * 包含：
 *   1. 暖棕圆毯 + 3 枚可按压弹簧回弹软垫蒲团 + 绿植盆景
 *   2. 13x13 木质围棋盘（真实可下黑白棋子 + 落子微弹 + 轻脆落子音）+ 棋笥
 *   3. 精雕青瓷茶壶（弯流嘴/圈柄/珠钮）+ 点击真实倾身倒琥珀茶水柱 + 液面上升 + 袅袅热气
 *   4. 临窗左侧精雕梳妆台（椭圆鎏金立镜 + 可擦拭雾气层 + 可开合雕花镜奁 + 软包妆凳 + 全套妆品）
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.ManorInterior
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 6123) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function playGoClickSound() {
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!CW._interiorAudioCtx) CW._interiorAudioCtx = new AC();
      var ctx = CW._interiorAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch (e) {}
  }

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 14);
      }
    } catch (e) {}
  }

  function createRugTexture() {
    var c = makeCanvas(256, 256);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#B57956";
    ctx.fillRect(0, 0, 256, 256);
    // 细密编织同心纹
    ctx.strokeStyle = "rgba(86, 48, 28, 0.12)";
    ctx.lineWidth = 2;
    for (var r = 10; r < 126; r += 6) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(74, 40, 24, 0.34)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(128, 128, 122, 0, Math.PI * 2);
    ctx.stroke();
    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createGoBoardTexture() {
    var c = makeCanvas(512, 512);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;
    var grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, "#E7C587");
    grad.addColorStop(0.5, "#DDB672");
    grad.addColorStop(1, "#D2A760");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // 淡雅榧木竖纹
    ctx.strokeStyle = "rgba(130, 88, 36, 0.08)";
    ctx.lineWidth = 2;
    for (var g = 0; g < 512; g += 9) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g + (g % 3 === 0 ? 4 : -3), 512);
      ctx.stroke();
    }

    var pad = 38;
    var span = 512 - pad * 2;
    var step = span / 12;
    ctx.strokeStyle = "#3B2818";
    ctx.lineWidth = 2.2;
    for (var i = 0; i < 13; i++) {
      var p = pad + i * step;
      ctx.beginPath(); ctx.moveTo(pad, p); ctx.lineTo(512 - pad, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, 512 - pad); ctx.stroke();
    }

    // 5 枚星位（含天元）
    var stars = [[3, 3], [9, 3], [6, 6], [3, 9], [9, 9]];
    ctx.fillStyle = "#2E1E12";
    stars.forEach(function (st) {
      ctx.beginPath();
      ctx.arc(pad + st[0] * step, pad + st[1] * step, 5.2, 0, Math.PI * 2);
      ctx.fill();
    });

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createMirrorSheenTexture() {
    var c = makeCanvas(256, 256);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;
    var g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#DCE6F0");
    g.addColorStop(0.38, "#F8FBFF");
    g.addColorStop(0.55, "#C7D6E6");
    g.addColorStop(0.82, "#EEF4FA");
    g.addColorStop(1, "#BAC9D9");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // 柔美斜向镜面光带
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.lineTo(95, 0); ctx.lineTo(20, 256); ctx.lineTo(-20, 256);
    ctx.closePath(); ctx.fill();
    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /**
   * 构造顶部微凹、圆润饱满的软糯蒲团软垫几何体（对标图 1）
   */
  function createPlushCushionGeometry(radius, height) {
    var geo = new THREE.SphereGeometry(radius, 20, 14);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var rNorm = Math.hypot(x, z) / radius;
      var ny = y * (height / radius);
      // 底部压平贴地
      if (ny < -height * 0.45) {
        ny = -height * 0.45 + (ny + height * 0.45) * 0.18;
      }
      // 顶部中心微凹软陷，模拟棉芯饱满感
      if (ny > 0) {
        var dimple = Math.exp(-rNorm * rNorm * 4.5) * height * 0.14;
        ny -= dimple;
      }
      // 将底面对齐到 y = 0，方便缩放回弹时底部稳贴地面不悬浮
      pos.setXYZ(i, x, ny + height * 0.52, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /* ==========================================================================
   * 模块一：正堂软垫圆毯 + 可下围棋盘 + 真实倾身倒热茶系统
   * ========================================================================== */
  function buildTeaSuite(tableGroup, mainMat) {
    var rand = createRng(4117);
    var interactiveMeshes = [];

    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) {
                ch.userData[k] = extra[k];
              }
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    // 1. 紫檀茶案本体（略宽裕桌面以从容安放棋盘与茶具）
    var tableW = 1.44, tableD = 0.88, tableTopY = 0.48;
    var topMesh = new THREE.Mesh(new THREE.BoxGeometry(tableW, 0.075, tableD), mainMat);
    topMesh.position.set(0, tableTopY - 0.0375, 0);
    tableGroup.add(topMesh);
    // 案沿束腰细框
    var apron = new THREE.Mesh(new THREE.BoxGeometry(tableW - 0.12, 0.055, tableD - 0.12), mainMat);
    apron.position.set(0, tableTopY - 0.095, 0);
    tableGroup.add(apron);
    [[-0.62, -0.35], [0.62, -0.35], [-0.62, 0.35], [0.62, 0.35]].forEach(function (p) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.43, 0.075), mainMat);
      leg.position.set(p[0], 0.215, p[1]);
      tableGroup.add(leg);
    });

    // 2. 暖陶棕编织圆毯（对标图 1）
    var rugTex = createRugTexture();
    var rugMat = new THREE.MeshStandardMaterial({
      color: rugTex ? "#FFFFFF" : "#B57956",
      map: rugTex || null,
      roughness: 0.94
    });
    var rugMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.2, 0.016, 36), rugMat);
    rugMesh.position.set(0, 0.01, 0.04);
    tableGroup.add(rugMesh);

    // 3. 三枚可按压弹簧回弹圆鼓软垫（对标图 1）
    var cushionGeo = createPlushCushionGeometry(0.27, 0.19);
    var cushionSpecs = [
      { x: -0.92, z: 0.42, color: "#EFE4D4", label: "左侧软垫" },
      { x: 0.92,  z: 0.22, color: "#E8D9C5", label: "右侧软垫" },
      { x: -0.18, z: 0.88, color: "#F2E9DB", label: "案前软垫" }
    ];
    var cushions = [];
    cushionSpecs.forEach(function (cs, idx) {
      var cMat = new THREE.MeshStandardMaterial({ color: cs.color, roughness: 0.92, metalness: 0.02 });
      var cMesh = new THREE.Mesh(cushionGeo, cMat);
      cMesh.position.set(cs.x, 0.016, cs.z);
      tableGroup.add(cMesh);
      tag(cMesh, "squish_cushion", { cushionIndex: idx, cushionLabel: cs.label });
      cushions.push({
        mesh: cMesh,
        label: cs.label,
        compression: 0,
        velocity: 0
      });
    });

    // 案前小绿植盆栽（呼应图 1 暖木与生机绿意）
    var plantGroup = new THREE.Group();
    plantGroup.position.set(0.32, 0.016, 0.84);
    var potMat = new THREE.MeshStandardMaterial({ color: "#EAE2D3", roughness: 0.55 });
    var pPot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.16, 12), potMat);
    pPot.position.y = 0.08;
    plantGroup.add(pPot);
    var foliageMat = new THREE.MeshStandardMaterial({ color: "#688E4E", roughness: 0.78, side: THREE.DoubleSide });
    for (var lf = 0; lf < 14; lf++) {
      var leaf = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.16 + rand() * 0.08, 4), foliageMat);
      var la = (lf / 14) * Math.PI * 2 + rand() * 0.3;
      var lr = 0.02 + rand() * 0.05;
      leaf.position.set(Math.cos(la) * lr, 0.19 + rand() * 0.05, Math.sin(la) * lr);
      leaf.rotation.z = -Math.cos(la) * (0.35 + rand() * 0.45);
      leaf.rotation.x = Math.sin(la) * (0.35 + rand() * 0.45);
      plantGroup.add(leaf);
    }
    tableGroup.add(plantGroup);

    // 4. 13x13 真实可下围棋盘 + 棋笥 + InstancedMesh 棋子池（容量 169）
    var BOARD_SIZE = 0.56;
    var BOARD_H = 0.042;
    var GRID_N = 13;
    var GRID_SPAN = BOARD_SIZE * (1 - (38 * 2) / 512);
    var GRID_STEP = GRID_SPAN / (GRID_N - 1);

    var boardGroup = new THREE.Group();
    boardGroup.position.set(0.28, tableTopY, 0.0);
    tableGroup.add(boardGroup);

    var boardTex = createGoBoardTexture();
    var boardSideMat = new THREE.MeshStandardMaterial({ color: "#B88446", roughness: 0.65 });
    var boardTopMat = new THREE.MeshStandardMaterial({
      color: boardTex ? "#FFFFFF" : "#DDB672",
      map: boardTex || null,
      roughness: 0.58
    });
    var boardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE, BOARD_H, BOARD_SIZE),
      [boardSideMat, boardSideMat, boardTopMat, boardSideMat, boardSideMat, boardSideMat]
    );
    boardMesh.position.y = BOARD_H * 0.5;
    boardGroup.add(boardMesh);
    tag(boardMesh, "place_stone", {});

    // 一对黑白棋笥
    var bowlDarkMat = new THREE.MeshStandardMaterial({ color: "#3D2B22", roughness: 0.45 });
    var bowlLightMat = new THREE.MeshStandardMaterial({ color: "#8BA89E", roughness: 0.35 });
    var bowl1 = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 8), bowlDarkMat);
    bowl1.scale.set(1, 0.72, 1); bowl1.position.set(0.62, tableTopY + 0.04, -0.22);
    tableGroup.add(bowl1);
    var bowl2 = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 8), bowlLightMat);
    bowl2.scale.set(1, 0.72, 1); bowl2.position.set(0.62, tableTopY + 0.04, 0.22);
    tableGroup.add(bowl2);

    // 棋子 InstancedMesh（最多 169 枚，含落子微弹动画）
    var MAX_STONES = GRID_N * GRID_N;
    var stoneGeo = new THREE.SphereGeometry(0.0175, 10, 6);
    stoneGeo.scale(1.0, 0.44, 1.0);
    var stoneMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.26, metalness: 0.06 });
    var stoneMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, MAX_STONES);
    stoneMesh.count = 0;
    boardGroup.add(stoneMesh);

    var occupied = {};
    var stones = [];
    var nextTurn = "black";
    var dummy = new THREE.Object3D();
    var tmpCol = new THREE.Color();

    function gridToLocalXZ(col, row) {
      return {
        x: (col - 6) * GRID_STEP,
        z: (row - 6) * GRID_STEP
      };
    }

    function addStoneAt(col, row, colorKey, animateDrop) {
      var key = col + "," + row;
      if (occupied[key] || stones.length >= MAX_STONES) return false;
      var idx = stones.length;
      occupied[key] = colorKey;
      var pos = gridToLocalXZ(col, row);
      var rec = {
        idx: idx,
        col: col,
        row: row,
        x: pos.x,
        z: pos.z,
        colorKey: colorKey,
        dropProgress: animateDrop ? 0 : 1
      };
      stones.push(rec);

      dummy.position.set(rec.x, BOARD_H + 0.007 + (animateDrop ? 0.055 : 0), rec.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stoneMesh.setMatrixAt(idx, dummy.matrix);
      tmpCol.set(colorKey === "black" ? "#1E2025" : "#F7F3EA");
      stoneMesh.setColorAt(idx, tmpCol);
      stoneMesh.count = stones.length;
      stoneMesh.instanceMatrix.needsUpdate = true;
      if (stoneMesh.instanceColor) stoneMesh.instanceColor.needsUpdate = true;
      return true;
    }

    // 预摆 20 枚雅致对弈残局
    var initMoves = [
      [3, 3, "black"], [9, 9, "white"], [9, 3, "black"], [3, 9, "white"],
      [6, 3, "black"], [6, 9, "white"], [4, 4, "black"], [8, 8, "white"],
      [5, 4, "black"], [5, 5, "white"], [4, 5, "black"], [4, 6, "white"],
      [8, 4, "black"], [8, 5, "white"], [9, 5, "black"], [7, 5, "white"],
      [6, 6, "black"], [7, 6, "white"], [6, 7, "black"], [5, 7, "white"]
    ];
    initMoves.forEach(function (mv) {
      addStoneAt(mv[0], mv[1], mv[2], false);
    });

    function placeStoneFromWorldPoint(worldPoint) {
      var lp = boardGroup.worldToLocal(worldPoint.clone());
      var col = Math.round(lp.x / GRID_STEP + 6);
      var row = Math.round(lp.z / GRID_STEP + 6);
      col = Math.max(0, Math.min(GRID_N - 1, col));
      row = Math.max(0, Math.min(GRID_N - 1, row));

      var key = col + "," + row;
      if (occupied[key]) {
        return { placed: false, message: "此处已有棋子，请另择空位落子" };
      }
      var curColor = nextTurn;
      var ok = addStoneAt(col, row, curColor, true);
      if (!ok) {
        return { placed: false, message: "棋盘已满局，堪称妙手对弈" };
      }
      nextTurn = curColor === "black" ? "white" : "black";
      playGoClickSound();
      triggerHaptic(10);
      var colName = String.fromCharCode(65 + col);
      var label = (col === 6 && row === 6) ? "天元" : (colName + (row + 1));
      return {
        placed: true,
        color: curColor,
        col: col,
        row: row,
        message: (curColor === "black" ? "黑子" : "白子") + "落于 " + label + "，轮到" + (nextTurn === "black" ? "黑子" : "白子")
      };
    }

    // 5. 精雕青瓷茶壶 + 双茶盏 + 抛物线茶水柱 + 袅袅热气
    var celadonMat = new THREE.MeshStandardMaterial({ color: "#8BB5AA", roughness: 0.24, metalness: 0.1 });
    var celadonDarkMat = new THREE.MeshStandardMaterial({ color: "#699086", roughness: 0.32, metalness: 0.08 });

    // 茶壶总枢轴（默认位于桌面左侧）
    var potRestPos = new THREE.Vector3(-0.44, tableTopY + 0.082, -0.06);
    var potPourPos = new THREE.Vector3(-0.34, tableTopY + 0.27, 0.05);
    var teapotPivot = new THREE.Group();
    teapotPivot.position.copy(potRestPos);
    tableGroup.add(teapotPivot);

    // 扁圆壶腹
    var potBody = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), celadonMat);
    potBody.scale.set(1.0, 0.78, 1.0);
    teapotPivot.add(potBody);
    // 壶底圈足
    var potFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.02, 12), celadonDarkMat);
    potFoot.position.y = -0.072;
    teapotPivot.add(potFoot);
    // 壶盖与宝珠盖钮
    var potLid = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), celadonDarkMat);
    potLid.position.y = 0.062;
    teapotPivot.add(potLid);
    var potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), celadonMat);
    potKnob.position.y = 0.122;
    teapotPivot.add(potKnob);

    // 优雅弯曲鹅颈壶嘴（朝向 +X/+Z 指向主茶盏）
    var spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.072, -0.01, 0.0),
      new THREE.Vector3(0.125, 0.018, 0.0),
      new THREE.Vector3(0.148, 0.066, 0.0),
      new THREE.Vector3(0.168, 0.078, 0.0)
    ]);
    var spoutMesh = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 12, 0.015, 8, false), celadonMat);
    teapotPivot.add(spoutMesh);

    // 弧形壶柄（-X 侧）
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.075, 0.048, 0.0),
      new THREE.Vector3(-0.142, 0.045, 0.0),
      new THREE.Vector3(-0.146, -0.022, 0.0),
      new THREE.Vector3(-0.082, -0.045, 0.0)
    ]);
    var handleMesh = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 12, 0.013, 8, false), celadonDarkMat);
    teapotPivot.add(handleMesh);

    tag(teapotPivot, "pour_tea", {});

    // 两只青瓷茶盏（含可升降琥珀茶汤液面）
    var teaLiquidMat = new THREE.MeshStandardMaterial({
      color: "#C97D2B", roughness: 0.14, metalness: 0.12, transparent: true, opacity: 0.92
    });
    function buildTeaCup(cx, cz) {
      var cup = new THREE.Group();
      cup.position.set(cx, tableTopY, cz);
      var outer = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.036, 0.064, 14, 1, true), celadonMat);
      outer.position.y = 0.032;
      outer.material.side = THREE.DoubleSide;
      var base = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.012, 12), celadonDarkMat);
      base.position.y = 0.006;
      var liquid = new THREE.Mesh(new THREE.CircleGeometry(0.042, 14), teaLiquidMat);
      liquid.rotation.x = -Math.PI / 2;
      liquid.position.y = 0.024;
      cup.add(outer, base, liquid);
      tableGroup.add(cup);
      tag(cup, "pour_tea", {});
      return { group: cup, liquid: liquid, fill: 0.22 };
    }
    var mainCup = buildTeaCup(-0.16, 0.16);
    var guestCup = buildTeaCup(-0.24, -0.22);

    // 抛物线琥珀茶水柱（倾倒时显现并动态脉动）
    var streamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.21, tableTopY + 0.22, 0.06),
      new THREE.Vector3(-0.175, tableTopY + 0.155, 0.115),
      new THREE.Vector3(-0.16, tableTopY + 0.042, 0.16)
    ]);
    var streamMat = new THREE.MeshStandardMaterial({
      color: "#DC9134",
      emissive: new THREE.Color("#A85B14"),
      emissiveIntensity: 0.28,
      roughness: 0.12,
      transparent: true,
      opacity: 0.86
    });
    var teaStreamMesh = new THREE.Mesh(new THREE.TubeGeometry(streamCurve, 14, 0.0095, 7, false), streamMat);
    teaStreamMesh.visible = false;
    tableGroup.add(teaStreamMesh);

    // 14 枚袅袅上升热气微云（平时极淡，倒茶后浓郁升腾 10 秒）
    var steamWisps = [];
    var steamGeo = new THREE.SphereGeometry(0.026, 7, 6);
    for (var sw = 0; sw < 14; sw++) {
      var sMat = new THREE.MeshBasicMaterial({
        color: "#FFFDF8",
        transparent: true,
        opacity: 0.12,
        depthWrite: false
      });
      var wMesh = new THREE.Mesh(steamGeo, sMat);
      var onMain = sw < 10;
      var baseC = onMain ? mainCup.group.position : guestCup.group.position;
      wMesh.position.set(baseC.x, tableTopY + 0.06, baseC.z);
      tableGroup.add(wMesh);
      steamWisps.push({
        mesh: wMesh,
        baseX: baseC.x,
        baseZ: baseC.z,
        phase: rand(),
        speed: 0.34 + rand() * 0.22,
        driftX: (rand() - 0.5) * 0.06,
        driftZ: (rand() - 0.5) * 0.06
      });
    }

    var pourState = { active: false, timer: 0, duration: 4.6, hotSteamUntil: 0 };
    var simElapsed = 0;

    function pour() {
      pourState.active = true;
      pourState.timer = 0;
      pourState.hotSteamUntil = simElapsed + 11.5;
      if (mainCup.fill > 0.92) mainCup.fill = 0.24;
      triggerHaptic(18);
    }

    function squishCushion(idx) {
      var c = cushions[idx];
      if (!c) return null;
      c.velocity += 2.4;
      c.compression = Math.min(0.36, c.compression + 0.22);
      triggerHaptic(14);
      return { label: c.label };
    }

    function update(dt, elapsed) {
      var step = Math.min(0.05, dt || 0.016);
      simElapsed = typeof elapsed === "number" ? elapsed : (simElapsed + step);

      // A. 软垫阻尼弹簧回弹（保持体积径向微鼓）
      for (var ci = 0; ci < cushions.length; ci++) {
        var c = cushions[ci];
        if (Math.abs(c.compression) > 0.0005 || Math.abs(c.velocity) > 0.0005) {
          var force = -165 * c.compression - 12.5 * c.velocity;
          c.velocity += force * step;
          c.compression += c.velocity * step;
          if (c.compression > 0.42) { c.compression = 0.42; c.velocity *= -0.35; }
          if (c.compression < -0.14) { c.compression = -0.14; c.velocity *= -0.35; }
          var sy = Math.max(0.56, 1.0 - c.compression);
          var sxz = 1.0 / Math.sqrt(sy);
          c.mesh.scale.set(sxz, sy, sxz);
        } else if (c.mesh.scale.y !== 1) {
          c.mesh.scale.set(1, 1, 1);
        }
      }

      // B. 新落围棋子轻弹落位动画
      var stoneMoved = false;
      for (var si = 0; si < stones.length; si++) {
        var st = stones[si];
        if (st.dropProgress < 1) {
          st.dropProgress = Math.min(1, st.dropProgress + step * 5.2);
          var p = st.dropProgress;
          var bounce = p < 0.72
            ? (1 - p / 0.72) * (1 - p / 0.72) * 0.055
            : Math.sin(((p - 0.72) / 0.28) * Math.PI) * 0.009;
          dummy.position.set(st.x, BOARD_H + 0.007 + bounce, st.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          stoneMesh.setMatrixAt(st.idx, dummy.matrix);
          stoneMoved = true;
        }
      }
      if (stoneMoved) stoneMesh.instanceMatrix.needsUpdate = true;

      // C. 茶壶倾身倒茶状态机
      if (pourState.active) {
        pourState.timer += step;
        var pt = pourState.timer;
        if (pt < 0.85) {
          var k1 = pt / 0.85;
          var ease1 = k1 * k1 * (3 - 2 * k1);
          teapotPivot.position.lerpVectors(potRestPos, potPourPos, ease1);
          teapotPivot.rotation.z = -0.74 * ease1;
          teapotPivot.rotation.y = -0.42 * ease1;
          teaStreamMesh.visible = false;
        } else if (pt < 3.35) {
          teapotPivot.position.copy(potPourPos);
          teapotPivot.rotation.z = -0.74 + Math.sin(pt * 6) * 0.025;
          teapotPivot.rotation.y = -0.42;
          teaStreamMesh.visible = true;
          var pulse = 0.88 + Math.sin(pt * 24) * 0.14;
          teaStreamMesh.scale.set(pulse, 1, pulse);
          mainCup.fill = Math.min(0.95, mainCup.fill + step * 0.28);
          mainCup.liquid.position.y = 0.018 + mainCup.fill * 0.034;
        } else if (pt < pourState.duration) {
          var k2 = (pt - 3.35) / (pourState.duration - 3.35);
          var ease2 = k2 * k2 * (3 - 2 * k2);
          teapotPivot.position.lerpVectors(potPourPos, potRestPos, ease2);
          teapotPivot.rotation.z = -0.74 * (1 - ease2);
          teapotPivot.rotation.y = -0.42 * (1 - ease2);
          teaStreamMesh.visible = false;
        } else {
          teapotPivot.position.copy(potRestPos);
          teapotPivot.rotation.set(0, 0, 0);
          teaStreamMesh.visible = false;
          pourState.active = false;
        }
      }

      // D. 袅袅热气升腾
      var steamBoost = simElapsed < pourState.hotSteamUntil ? 1.0 : 0.28;
      for (var wi = 0; wi < steamWisps.length; wi++) {
        var wp = steamWisps[wi];
        var cyc = (simElapsed * wp.speed + wp.phase) % 1;
        wp.mesh.position.y = tableTopY + 0.065 + cyc * 0.42;
        wp.mesh.position.x = wp.baseX + Math.sin(simElapsed * 1.9 + wp.phase * 6) * 0.032 * cyc + wp.driftX * cyc;
        wp.mesh.position.z = wp.baseZ + Math.cos(simElapsed * 1.5 + wp.phase * 6) * 0.032 * cyc + wp.driftZ * cyc;
        var sc = 0.65 + cyc * 1.45;
        wp.mesh.scale.set(sc, sc * 1.15, sc);
        wp.mesh.material.opacity = Math.sin(cyc * Math.PI) * 0.38 * steamBoost;
      }
    }

    return {
      interactiveMeshes: interactiveMeshes,
      pour: pour,
      squishCushion: squishCushion,
      placeStoneFromWorldPoint: placeStoneFromWorldPoint,
      update: update,
      getStats: function () {
        return {
          cushionCount: cushions.length,
          stoneCount: stones.length,
          nextTurn: nextTurn,
          isPouring: pourState.active,
          streamVisible: teaStreamMesh.visible,
          mainCupFill: mainCup.fill,
          cushion0ScaleY: cushions[0].mesh.scale.y
        };
      }
    };
  }

  /* ==========================================================================
   * 模块二：临窗左侧精雕梳妆台 + 可擦雾气椭圆立镜 + 可开合雕花镜奁（对标图 2）
   * ========================================================================== */
  function buildVanitySuite(vanityGroup) {
    var interactiveMeshes = [];

    function tag(obj, action) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = action;
          interactiveMeshes.push(ch);
        }
      });
    }

    var ivoryMat = new THREE.MeshStandardMaterial({ color: "#ECE7DF", roughness: 0.48, metalness: 0.04 });
    var goldMat = new THREE.MeshStandardMaterial({ color: "#D6AE52", roughness: 0.25, metalness: 0.82 });
    var lavenderMat = new THREE.MeshStandardMaterial({ color: "#9C83B0", roughness: 0.64, metalness: 0.05 });
    var lavenderDarkMat = new THREE.MeshStandardMaterial({ color: "#7B6392", roughness: 0.42, metalness: 0.1 });
    var lacquerMat = new THREE.MeshStandardMaterial({ color: "#6E2E2B", roughness: 0.36, metalness: 0.1 });
    var velvetMat = new THREE.MeshStandardMaterial({ color: "#A43A3F", roughness: 0.92 });
    var glassMat = new THREE.MeshStandardMaterial({
      color: "#E8E0F0", roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.46
    });

    // 1. 台下素雅藕荷织毯
    var vMat = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.014, 1.06), lavenderMat);
    vMat.position.set(0, 0.008, 0.18);
    vanityGroup.add(vMat);

    // 2. 三抽屉曲腿象牙漆梳妆台
    var topY = 0.56;
    var deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.055, 0.48), ivoryMat);
    deskTop.position.set(0, topY - 0.0275, 0);
    vanityGroup.add(deskTop);

    var drawerBody = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.15, 0.42), ivoryMat);
    drawerBody.position.set(0, topY - 0.125, 0);
    vanityGroup.add(drawerBody);

    // 3 个独立嵌框抽屉 + 鎏金半环拉手
    [-0.31, 0, 0.31].forEach(function (dx) {
      var panel = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.115, 0.022), ivoryMat);
      panel.position.set(dx, topY - 0.125, 0.215);
      vanityGroup.add(panel);
      var pull = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0055, 6, 12, Math.PI), goldMat);
      pull.rotation.z = Math.PI;
      pull.position.set(dx, topY - 0.12, 0.232);
      vanityGroup.add(pull);
    });

    // 4 支微曲雕腿（上粗下收微S折角）
    [[-0.46, -0.18], [0.46, -0.18], [-0.46, 0.18], [0.46, 0.18]].forEach(function (lp) {
      var upper = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.24, 8), ivoryMat);
      upper.position.set(lp[0], 0.34, lp[1]);
      upper.rotation.z = lp[0] > 0 ? -0.08 : 0.08;
      var lower = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.24, 8), ivoryMat);
      lower.position.set(lp[0] * 1.03, 0.12, lp[1] * 1.04);
      lower.rotation.z = lp[0] > 0 ? 0.06 : -0.06;
      vanityGroup.add(upper, lower);
    });

    // 3. 软包鎏金滚边梳妆凳（置于台前）
    var stool = new THREE.Group();
    stool.position.set(0.02, 0.016, 0.36);
    var sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.045, 0.3), ivoryMat);
    sFrame.position.y = 0.22;
    var sGoldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.395, 0.016, 0.315), goldMat);
    sGoldTrim.position.y = 0.246;
    var sPad = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), lavenderMat);
    sPad.scale.set(0.92, 0.28, 0.74);
    sPad.position.y = 0.275;
    stool.add(sFrame, sGoldTrim, sPad);
    [[-0.15, -0.11], [0.15, -0.11], [-0.15, 0.11], [0.15, 0.11]].forEach(function (sp) {
      var sl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.22, 7), ivoryMat);
      sl.position.set(sp[0], 0.11, sp[1]);
      stool.add(sl);
    });
    vanityGroup.add(stool);

    // 4. 椭圆鎏金内框立式梳妆镜 + 可擦拭雾气层
    var mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(-0.04, topY + 0.36, -0.14);
    vanityGroup.add(mirrorGroup);

    // 两侧镜架立柱
    [-0.27, 0.27].forEach(function (sx) {
      var sup = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.26, 8), ivoryMat);
      sup.position.set(sx, -0.23, 0);
      sup.rotation.z = sx > 0 ? 0.12 : -0.12;
      mirrorGroup.add(sup);
    });

    // 外圈象牙椭圆框 + 内圈鎏金环
    var outerFrame = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 10, 28), ivoryMat);
    outerFrame.scale.set(0.84, 1.08, 1.0);
    var innerGold = new THREE.Mesh(new THREE.TorusGeometry(0.234, 0.012, 8, 28), goldMat);
    innerGold.scale.set(0.84, 1.08, 1.0);
    innerGold.position.z = 0.008;
    mirrorGroup.add(outerFrame, innerGold);

    // 澄明银镜底层
    var sheenTex = createMirrorSheenTexture();
    var mirrorMat = new THREE.MeshStandardMaterial({
      color: sheenTex ? "#FFFFFF" : "#D6E2EE",
      map: sheenTex || null,
      roughness: 0.08,
      metalness: 0.86
    });
    var mirrorBase = new THREE.Mesh(new THREE.CircleGeometry(0.232, 28), mirrorMat);
    mirrorBase.scale.set(0.84, 1.08, 1.0);
    mirrorBase.position.z = 0.006;
    mirrorGroup.add(mirrorBase);

    // 可擦拭雾气覆层（离屏 Canvas 实时擦除 + 极缓慢微凝结）
    var mistCanvas = makeCanvas(256, 256);
    var mistCtx = mistCanvas ? mistCanvas.getContext("2d") : null;
    var mistTex = null;
    var mistCoverage = 1.0; // 1.0 = 全雾，0.0 = 拭净

    function fillMirrorMist(alpha) {
      if (!mistCtx) return;
      mistCtx.globalCompositeOperation = "source-over";
      mistCtx.fillStyle = "rgba(232, 240, 248, " + alpha.toFixed(3) + ")";
      mistCtx.fillRect(0, 0, 256, 256);
    }

    if (mistCanvas && mistCtx) {
      fillMirrorMist(0.76);
      // 加少许自然水雾斑驳肌理
      for (var m = 0; m < 18; m++) {
        var mx = (m * 53) % 256;
        var my = (m * 97) % 256;
        var mg = mistCtx.createRadialGradient(mx, my, 4, mx, my, 42);
        mg.addColorStop(0, "rgba(248, 252, 255, 0.25)");
        mg.addColorStop(1, "rgba(248, 252, 255, 0)");
        mistCtx.fillStyle = mg;
        mistCtx.fillRect(0, 0, 256, 256);
      }
      mistTex = new THREE.CanvasTexture(mistCanvas);
    }

    var mistMat = new THREE.MeshBasicMaterial({
      color: "#F2F7FC",
      map: mistTex || null,
      transparent: true,
      opacity: mistTex ? 0.94 : 0.72,
      depthWrite: false
    });
    var mistMesh = new THREE.Mesh(new THREE.CircleGeometry(0.23, 28), mistMat);
    mistMesh.scale.set(0.84, 1.08, 1.0);
    mistMesh.position.z = 0.012;
    mirrorGroup.add(mistMesh);
    tag(mistMesh, "wipe_mirror");

    var wipeCount = 0;
    function wipeMirror(uv) {
      wipeCount++;
      var ux = uv && typeof uv.x === "number" ? uv.x : 0.5;
      var uy = uv && typeof uv.y === "number" ? uv.y : 0.5;
      if (mistCtx && mistTex) {
        var cx = ux * 256;
        var cy = (1 - uy) * 256;
        mistCtx.globalCompositeOperation = "destination-out";
        var grd = mistCtx.createRadialGradient(cx, cy, 8, cx, cy, 48);
        grd.addColorStop(0, "rgba(0,0,0,0.95)");
        grd.addColorStop(0.65, "rgba(0,0,0,0.55)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        mistCtx.fillStyle = grd;
        mistCtx.beginPath();
        mistCtx.arc(cx, cy, 48, 0, Math.PI * 2);
        mistCtx.fill();
        mistTex.needsUpdate = true;
      }
      mistCoverage = Math.max(0, mistCoverage - 0.22);
      if (!mistTex) mistMat.opacity = Math.max(0.04, mistCoverage * 0.72);
      triggerHaptic(8);
      return {
        coverage: mistCoverage,
        wipeCount: wipeCount,
        message: mistCoverage <= 0.18 ? "铜镜已拭净澄明，照见满室清辉" : "指尖轻拭镜面薄雾，水汽渐散"
      };
    }

    // 5. 可点击开合雕花漆木梳妆盒（镜奁，内藏白玉簪与珍珠）
    var boxGroup = new THREE.Group();
    boxGroup.position.set(0.34, topY, -0.05);
    vanityGroup.add(boxGroup);

    var boxBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.095, 0.16), lacquerMat);
    boxBase.position.y = 0.0475;
    boxGroup.add(boxBase);
    var boxInner = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.02, 0.13), velvetMat);
    boxInner.position.y = 0.088;
    boxGroup.add(boxInner);
    // 盒内白玉簪 + 3 颗圆润珍珠
    var jadeMat = new THREE.MeshStandardMaterial({ color: "#CFE8D5", roughness: 0.22 });
    var hairpin = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.003, 0.15, 6), jadeMat);
    hairpin.rotation.z = Math.PI / 2;
    hairpin.rotation.y = 0.2;
    hairpin.position.set(0, 0.102, 0.02);
    boxGroup.add(hairpin);
    var pearlMat = new THREE.MeshStandardMaterial({ color: "#FFF9F2", roughness: 0.18, metalness: 0.25 });
    [-0.045, 0, 0.045].forEach(function (px) {
      var prl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), pearlMat);
      prl.position.set(px, 0.104, -0.025);
      boxGroup.add(prl);
    });

    // 盒盖独立铰链枢轴（位于后沿）
    var lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.095, -0.08);
    var lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.224, 0.028, 0.164), lacquerMat);
    lidMesh.position.set(0, 0.014, 0.08);
    var lidClasp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.012), goldMat);
    lidClasp.position.set(0, 0.008, 0.165);
    lidPivot.add(lidMesh, lidClasp);
    boxGroup.add(lidPivot);
    tag(boxGroup, "toggle_vanity_box");

    var boxOpen = false;
    var boxAngle = 0;

    function toggleBox() {
      boxOpen = !boxOpen;
      triggerHaptic(12);
      return {
        open: boxOpen,
        message: boxOpen ? "轻启雕花梳妆镜奁，玉簪明珠映光" : "合上漆木梳妆盒，案面整洁如初"
      };
    }

    // 6. 桌面全套精微妆品（对标图 2：笔筒妆刷、口脂、香膏瓶、发梳、粉扑、珍珠项链）
    // 玻璃笔筒 + 3 支木杆绒头妆刷
    var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 12), glassMat);
    cup.position.set(-0.42, topY + 0.0475, 0.02);
    vanityGroup.add(cup);
    var brushWoodMat = new THREE.MeshStandardMaterial({ color: "#8E5E3E", roughness: 0.6 });
    var bristleMat = new THREE.MeshStandardMaterial({ color: "#C89B7B", roughness: 0.88 });
    [[-0.012, 0.12, 0.08], [0.012, -0.14, -0.06], [0, 0.04, -0.15]].forEach(function (br) {
      var bGrp = new THREE.Group();
      bGrp.position.set(-0.42 + br[0], topY + 0.06, 0.02);
      bGrp.rotation.z = br[1];
      bGrp.rotation.x = br[2];
      var stick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 0.12, 6), brushWoodMat);
      stick.position.y = 0.03;
      var tip = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), bristleMat);
      tip.scale.set(1, 1.25, 1);
      tip.position.y = 0.1;
      bGrp.add(stick, tip);
      vanityGroup.add(bGrp);
    });

    // 金管朱砂口脂 + 旁置口脂盖
    var lipBase = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.048, 8), lavenderDarkMat);
    lipBase.position.set(-0.31, topY + 0.024, 0.09);
    var lipGold = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 8), goldMat);
    lipGold.position.set(-0.31, topY + 0.056, 0.09);
    var lipRed = new THREE.Mesh(new THREE.ConeGeometry(0.0095, 0.026, 8), new THREE.MeshStandardMaterial({ color: "#C94A58", roughness: 0.32 }));
    lipRed.position.set(-0.31, topY + 0.078, 0.09);
    var lipCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.038, 8), lavenderDarkMat);
    lipCap.position.set(-0.26, topY + 0.019, 0.11);
    vanityGroup.add(lipBase, lipGold, lipRed, lipCap);

    // 香膏圆瓶 + 细颈花露瓶（对标图 2 紫釉金塞）
    var bottle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 12), lavenderDarkMat);
    bottle1.position.set(0.14, topY + 0.055, -0.02);
    var cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 8), goldMat);
    cap1.position.set(0.14, topY + 0.122, -0.02);
    var bottle2 = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), lavenderMat);
    bottle2.scale.set(1, 0.9, 1);
    bottle2.position.set(0.04, topY + 0.032, 0.01);
    var cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 8), goldMat);
    cap2.position.set(0.04, topY + 0.068, 0.01);
    vanityGroup.add(bottle1, cap1, bottle2, cap2);

    // 水滴粉扑 + 椭圆发梳
    var puff = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: "#F2D5DF", roughness: 0.92 }));
    puff.scale.set(0.95, 1.32, 0.95);
    puff.position.set(0.24, topY + 0.036, 0.11);
    vanityGroup.add(puff);

    var combHead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 6), lavenderMat);
    combHead.scale.set(1.35, 0.25, 0.72);
    combHead.position.set(0.06, topY + 0.012, 0.14);
    var combHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.1, 6), lavenderMat);
    combHandle.rotation.z = Math.PI / 2;
    combHandle.position.set(0.14, topY + 0.012, 0.14);
    vanityGroup.add(combHead, combHandle);

    // 14 颗 InstancedMesh 散落桌面珍珠项链
    var PEARL_COUNT = 14;
    var pearlGeo = new THREE.SphereGeometry(0.0085, 7, 6);
    var pearlMesh = new THREE.InstancedMesh(pearlGeo, pearlMat, PEARL_COUNT);
    var dummy = new THREE.Object3D();
    for (var pi = 0; pi < PEARL_COUNT; pi++) {
      var pa = (pi / PEARL_COUNT) * Math.PI * 2;
      var px = -0.18 + Math.cos(pa) * 0.055;
      var pz = 0.15 + Math.sin(pa) * 0.036;
      dummy.position.set(px, topY + 0.009, pz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pearlMesh.setMatrixAt(pi, dummy.matrix);
    }
    pearlMesh.instanceMatrix.needsUpdate = true;
    vanityGroup.add(pearlMesh);

    var reMistTimer = 0;
    function update(dt) {
      var step = Math.min(0.05, dt || 0.016);
      // 梳妆盒铰链平滑开合
      var targetAngle = boxOpen ? -1.36 : 0;
      boxAngle += (targetAngle - boxAngle) * Math.min(1, step * 9.5);
      lidPivot.rotation.x = boxAngle;

      // 镜面极缓慢自然回雾（每隔 1.2 秒极淡补一层水汽，约 35 秒恢复微雾）
      if (mistCoverage < 0.92) {
        reMistTimer += step;
        if (reMistTimer >= 1.2) {
          reMistTimer = 0;
          mistCoverage = Math.min(0.92, mistCoverage + 0.025);
          if (mistCtx && mistTex) {
            fillMirrorMist(0.035);
            mistTex.needsUpdate = true;
          } else {
            mistMat.opacity = Math.min(0.72, mistCoverage * 0.72);
          }
        }
      }
    }

    return {
      interactiveMeshes: interactiveMeshes,
      toggleBox: toggleBox,
      wipeMirror: wipeMirror,
      update: update,
      getStats: function () {
        return {
          boxOpen: boxOpen,
          lidAngle: lidPivot.rotation.x,
          mistCoverage: mistCoverage,
          wipeCount: wipeCount,
          pearlCount: PEARL_COUNT
        };
      }
    };
  }

  CW.ManorInterior = {
    buildTeaSuite: buildTeaSuite,
    buildVanitySuite: buildVanitySuite
  };
})(typeof window !== "undefined" ? window : globalThis);
