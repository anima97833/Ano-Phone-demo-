/**
 * Milvus/cottage_world_materials.js (v1.0)
 * 「广陵王府 · 3D 微缩大世界」共享材质库、程序化纹理与 InstancedMesh 黛瓦建筑原语
 * 零外部纹理请求，零 CORS，100% 兼容 file://，全程零 Emoji。
 * 导出：window.CottageWorld.Materials
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};

  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  var FINISHES = [
    { id: "natural", name: "素木", hex: "#8B5E3C", accent: "#C9A57C" },
    { id: "vermilion", name: "朱漆", hex: "#9E3B33", accent: "#D8A65E" },
    { id: "obsidian", name: "玄漆", hex: "#2E2A2B", accent: "#B7925E" },
    { id: "celadon", name: "天青", hex: "#6F8E8A", accent: "#DCE6E2" }
  ];

  var TIME_PRESETS = {
    dawn: {
      sky: "#EBD5D2", sunCol: "#FFD4AE", sunInt: 0.9, sunPos: [14, 11, 8],
      hemiSky: "#FFE5DC", hemiGnd: "#6E6568", hemiInt: 0.8,
      winGlow: 0.5, indoorInt: 0.65, porchInt: 1.25
    },
    day: {
      sky: "#DCE7EE", sunCol: "#FFF6E5", sunInt: 1.25, sunPos: [12, 18, 12],
      hemiSky: "#FFFDF7", hemiGnd: "#7B746A", hemiInt: 0.92,
      winGlow: 0.14, indoorInt: 0.4, porchInt: 0.55
    },
    dusk: {
      sky: "#C68D7D", sunCol: "#FF9F63", sunInt: 0.98, sunPos: [-14, 9, 10],
      hemiSky: "#F2B093", hemiGnd: "#514348", hemiInt: 0.74,
      winGlow: 0.82, indoorInt: 0.95, porchInt: 1.75
    },
    night: {
      sky: "#1B2130", sunCol: "#9CB8E8", sunInt: 0.45, sunPos: [-10, 15, -8],
      hemiSky: "#445478", hemiGnd: "#1A1C26", hemiInt: 0.5,
      winGlow: 1.2, indoorInt: 1.25, porchInt: 2.3
    }
  };

  function makeCanvasTex(w, h, drawFn, repeatX, repeatY) {
    var c = global.document.createElement("canvas");
    c.width = w;
    c.height = h;
    drawFn(c.getContext("2d"), w, h);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    if (repeatX || repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    return tex;
  }

  function createSharedPalette() {
    var woodFloorTex = makeCanvasTex(256, 256, function (ctx, w, h) {
      var rand = createRng(1024);
      ctx.fillStyle = "#B88C61";
      ctx.fillRect(0, 0, w, h);
      var plankH = 32;
      for (var y = 0; y < h; y += plankH) {
        var shade = Math.round((rand() - 0.5) * 16);
        ctx.fillStyle = "rgb(" + (182 + shade) + "," + (139 + shade) + "," + (97 + Math.round(shade * 0.7)) + ")";
        ctx.fillRect(0, y, w, plankH - 1);
        ctx.strokeStyle = "rgba(84,54,32,0.16)";
        for (var g = 0; g < 6; g++) {
          ctx.beginPath();
          ctx.moveTo(0, y + rand() * plankH);
          ctx.bezierCurveTo(w * 0.33, y + rand() * plankH, w * 0.66, y + rand() * plankH, w, y + rand() * plankH);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(65,42,24,0.34)";
        ctx.fillRect(0, y + plankH - 1, w, 1);
        ctx.fillRect(Math.floor(rand() * w), y, 1, plankH);
      }
    }, 3, 3);

    var plasterWallTex = makeCanvasTex(256, 256, function (ctx, w, h) {
      var rand = createRng(2048);
      ctx.fillStyle = "#F0E7D8";
      ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 1600; i++) {
        var a = rand() * 0.045;
        ctx.fillStyle = rand() > 0.5 ? "rgba(130,104,78," + a + ")" : "rgba(255,252,246," + (a * 1.2) + ")";
        ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 4, 2 + rand() * 4);
      }
    }, 2, 1);

    var estateGroundTex = makeCanvasTex(512, 512, function (ctx, w, h) {
      var rand = createRng(3099);
      ctx.fillStyle = "#7D8974";
      ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 3600; i++) {
        var a = rand() * 0.08;
        ctx.fillStyle = rand() > 0.48 ? "rgba(62,82,58," + a + ")" : "rgba(202,210,188," + a + ")";
        ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 6, 2 + rand() * 6);
      }
    }, 4, 4);

    var windowPaperTex = makeCanvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = "#FBF3E2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#5B3E2B";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.lineWidth = 4;
      for (var x = 64; x < w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (var y = 64; y < h; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    });

    var inkScreenTex = makeCanvasTex(256, 256, function (ctx, w, h) {
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#F5EFE2");
      g.addColorStop(1, "#E4D8C1");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(86, 102, 98, 0.32)";
      ctx.beginPath(); ctx.moveTo(0, 175); ctx.quadraticCurveTo(64, 92, 130, 150); ctx.quadraticCurveTo(195, 76, 256, 160); ctx.lineTo(256, 256); ctx.lineTo(0, 256); ctx.fill();
      ctx.fillStyle = "rgba(54, 68, 66, 0.55)";
      ctx.beginPath(); ctx.moveTo(0, 210); ctx.quadraticCurveTo(85, 135, 165, 196); ctx.quadraticCurveTo(215, 155, 256, 200); ctx.lineTo(256, 256); ctx.lineTo(0, 256); ctx.fill();
      ctx.fillStyle = "rgba(186, 78, 62, 0.72)";
      ctx.beginPath(); ctx.arc(192, 66, 18, 0, Math.PI * 2); ctx.fill();
    });

    var defaultArtTex = makeCanvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = "#F8F1E3";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#B85442";
      ctx.lineWidth = 4;
      ctx.strokeRect(16, 16, w - 32, h - 32);
      ctx.fillStyle = "#3E2E26";
      ctx.font = "bold 46px 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.fillText("广陵", w / 2, 118);
      ctx.fillText("栖霞", w / 2, 176);
    });

    var plaqueTex = makeCanvasTex(256, 96, function (ctx, w, h) {
      ctx.fillStyle = "#2A1C17";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#D4A857";
      ctx.lineWidth = 5;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.fillStyle = "#E8C374";
      ctx.font = "bold 44px 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("栖 霞 阁", w / 2, h / 2 + 2);
    });

    return {
      textures: {
        woodFloor: woodFloorTex,
        plasterWall: plasterWallTex,
        estateGround: estateGroundTex,
        windowPaper: windowPaperTex,
        inkScreen: inkScreenTex,
        defaultArt: defaultArtTex,
        plaque: plaqueTex
      },
      mats: {
        walnut: new THREE.MeshStandardMaterial({ color: "#442D21", roughness: 0.74, metalness: 0.04 }),
        timber: new THREE.MeshStandardMaterial({ color: "#6D4832", roughness: 0.68, metalness: 0.04 }),
        crimsonCol: new THREE.MeshStandardMaterial({ color: "#8F362E", roughness: 0.56, metalness: 0.06 }),
        plaster: new THREE.MeshStandardMaterial({ map: plasterWallTex, roughness: 0.92, metalness: 0.0 }),
        floor: new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.62, metalness: 0.02 }),
        ground: new THREE.MeshStandardMaterial({ map: estateGroundTex, roughness: 0.95, metalness: 0.0 }),
        stone: new THREE.MeshStandardMaterial({ color: "#A3A79E", roughness: 0.88, metalness: 0.02 }),
        stoneDark: new THREE.MeshStandardMaterial({ color: "#7E837B", roughness: 0.9, metalness: 0.02 }),
        roofBase: new THREE.MeshStandardMaterial({ color: "#394048", roughness: 0.78, metalness: 0.08 }),
        ridge: new THREE.MeshStandardMaterial({ color: "#2D333A", roughness: 0.7, metalness: 0.1 }),
        goldTrim: new THREE.MeshStandardMaterial({ color: "#CFA052", roughness: 0.42, metalness: 0.48 }),
        windowPaper: new THREE.MeshStandardMaterial({
          map: windowPaperTex, emissive: new THREE.Color("#FFBE6B"), emissiveIntensity: 0.25, roughness: 0.85
        }),
        lanternGlow: new THREE.MeshStandardMaterial({
          color: "#FBE5B8", emissive: new THREE.Color("#FFA940"), emissiveIntensity: 1.15, roughness: 0.5
        }),
        plaque: new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.55 })
      }
    };
  }

  function addBox(parent, w, h, d, x, y, z, mat, cast, recv) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (cast !== false) mesh.castShadow = true;
    if (recv !== false) mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // 使用 InstancedMesh 批量绘制单坡/双坡微色差黛瓦飞檐（1 次 Draw Call！）
  function buildPitchedTiledRoof(parent, opts, palette) {
    var width = opts.width || 7.2;
    var depth = opts.depth || 5.8;
    var pitch = opts.pitch || 0.26;
    var seed = opts.seed || 9090;
    var g = new THREE.Group();
    if (opts.position) g.position.set(opts.position[0], opts.position[1], opts.position[2]);
    parent.add(g);

    var halfD = depth * 0.5;
    var slopeLen = halfD / Math.cos(pitch);
    var ridgeY = Math.sin(pitch) * halfD + 0.16;

    // 前后双坡屋面板
    var frontSlab = addBox(g, width, 0.14, slopeLen + 0.22, 0, ridgeY * 0.5, halfD * 0.5, palette.mats.roofBase);
    frontSlab.rotation.x = pitch;
    var backSlab = addBox(g, width, 0.14, slopeLen + 0.22, 0, ridgeY * 0.5, -halfD * 0.5, palette.mats.roofBase);
    backSlab.rotation.x = -pitch;

    // 正脊与两端鸱吻金饰
    addBox(g, width + 0.32, 0.22, 0.24, 0, ridgeY + 0.08, 0, palette.mats.ridge);
    addBox(g, 0.22, 0.34, 0.22, -width * 0.5 - 0.12, ridgeY + 0.22, 0, palette.mats.goldTrim);
    addBox(g, 0.22, 0.34, 0.22, width * 0.5 + 0.12, ridgeY + 0.22, 0, palette.mats.goldTrim);

    // InstancedMesh 筒瓦（去机械重复的伪随机微色差）
    var step = 0.26;
    var cols = Math.floor((width - 0.24) / step) + 1;
    var totalInstances = cols * 2;
    var tileGeo = new THREE.CylinderGeometry(0.058, 0.066, slopeLen + 0.28, 6);
    var tileMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.76, metalness: 0.06 });
    var inst = new THREE.InstancedMesh(tileGeo, tileMat, totalInstances);
    inst.castShadow = true;
    inst.receiveShadow = true;

    var dummy = new THREE.Object3D();
    var color = new THREE.Color();
    var rand = createRng(seed);
    var idx = 0;
    for (var c = 0; c < cols; c++) {
      var x = -width * 0.5 + 0.16 + c * step;
      // 前坡
      dummy.position.set(x, ridgeY * 0.5 + 0.09 + (rand() - 0.5) * 0.012, halfD * 0.5);
      dummy.rotation.set(Math.PI / 2 + pitch, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      var d1 = (rand() - 0.5) * 0.07;
      color.setRGB(0.24 + d1, 0.27 + d1, 0.31 + d1);
      inst.setColorAt(idx, color);
      idx++;
      // 后坡
      dummy.position.set(x, ridgeY * 0.5 + 0.09 + (rand() - 0.5) * 0.012, -halfD * 0.5);
      dummy.rotation.set(Math.PI / 2 - pitch, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      var d2 = (rand() - 0.5) * 0.07;
      color.setRGB(0.24 + d2, 0.27 + d2, 0.31 + d2);
      inst.setColorAt(idx, color);
      idx++;
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    g.add(inst);

    return g;
  }

  CW.Materials = {
    createRng: createRng,
    FINISHES: FINISHES,
    TIME_PRESETS: TIME_PRESETS,
    makeCanvasTex: makeCanvasTex,
    createSharedPalette: createSharedPalette,
    addBox: addBox,
    buildPitchedTiledRoof: buildPitchedTiledRoof
  };
})(typeof window !== "undefined" ? window : globalThis);

