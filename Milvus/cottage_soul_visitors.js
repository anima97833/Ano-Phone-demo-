/**
 * Milvus/cottage_soul_visitors.js
 * 「栖霞小筑 · 绑定名士 3D 魂魂访客与自主交互引擎」
 *
 * 架构红线：
 * 1. 独立模块化引擎，0 行改动 Milvus/app.min.js；全程零 Emoji
 * 2. 高保真真透明双帧魂魂（待机帧 + 挥手帧）+ 地面软阴影 + 圆柱朝向 + 果冻慢回弹 + 纯 WebAudio 水润戳捏音效
 * 3. 20 节点全王府连通航路图（BFS 最短路，经门洞/台阶平滑穿行，杜绝穿墙悬空）
 * 4. 12 处真实家具 POI 自主互动（真实调用 manor / westWing / theater 交互句柄，支持软垫回弹、云贝榻、杠铃举铁、冰鲜鱼箱、浴池、戏台与逗宠）
 * 5. 支持「自由逛宅 / 跟随我」切换、魂魂偶遇挥手彩蛋、点击戳捏互动与按需 AI 感言回调
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CottageSoulVisitors = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // ==================== 1. 栖霞小筑全图连通航路图（防穿墙门洞节点） ====================

  var WAYPOINTS = {
    courtyard_mid:      { x: 0.0,   y: 0.14, z: 2.2,   edges: ["manor_steps_bottom", "gate_statue", "garden_entry", "farm_entry", "west_path"] },
    gate_statue:        { x: 2.1,   y: 0.14, z: 0.65,  edges: ["courtyard_mid", "manor_steps_bottom", "garden_entry"] },
    manor_steps_bottom: { x: 0.0,   y: 0.16, z: 0.35,  edges: ["courtyard_mid", "gate_statue", "manor_door"] },
    manor_door:         { x: 0.0,   y: 0.92, z: -0.95, edges: ["manor_steps_bottom", "manor_center"] },
    manor_center:       { x: 0.0,   y: 1.06, z: -3.2,  edges: ["manor_door", "manor_tea", "manor_bath", "manor_stairs", "manor_backdoor"] },
    manor_tea:          { x: 1.35,  y: 1.06, z: -2.95, edges: ["manor_center"] },
    manor_bath:         { x: -1.75, y: 1.06, z: -4.15, edges: ["manor_center"] },
    manor_stairs:       { x: 2.35,  y: 2.68, z: -4.55, edges: ["manor_center", "manor_f2_study"] },
    manor_f2_study:     { x: 1.25,  y: 4.30, z: -2.75, edges: ["manor_stairs", "manor_f2_rack"] },
    manor_f2_rack:      { x: -1.35, y: 4.30, z: -2.85, edges: ["manor_f2_study"] },
    manor_backdoor:     { x: 0.0,   y: 0.92, z: -6.35, edges: ["manor_center", "north_lawn", "west_door"] },
    west_path:          { x: -3.8,  y: 0.14, z: -2.2,  edges: ["courtyard_mid", "farm_entry", "west_door"] },
    west_door:          { x: -4.9,  y: 0.34, z: -5.6,  edges: ["west_path", "manor_backdoor", "west_center"] },
    west_center:        { x: -7.1,  y: 0.46, z: -6.0,  edges: ["west_door", "west_bed", "west_closet", "west_barbell", "west_fish"] },
    west_bed:           { x: -8.2,  y: 0.50, z: -6.8,  edges: ["west_center"] },
    west_closet:        { x: -6.0,  y: 0.46, z: -7.2,  edges: ["west_center"] },
    west_barbell:       { x: -5.9,  y: 0.46, z: -4.8,  edges: ["west_center"] },
    west_fish:          { x: -8.1,  y: 0.46, z: -4.8,  edges: ["west_center"] },
    north_lawn:         { x: 0.0,   y: 0.14, z: -10.2, edges: ["manor_backdoor", "theater_stage", "north_pond", "north_rabbits"] },
    theater_stage:      { x: 0.0,   y: 0.62, z: -13.9, edges: ["north_lawn"] },
    north_pond:         { x: 4.4,   y: 0.14, z: -11.4, edges: ["north_lawn", "north_flora"] },
    north_flora:        { x: 5.0,   y: 0.52, z: -14.3, edges: ["north_pond"] },
    north_rabbits:      { x: -3.2,  y: 0.14, z: -11.2, edges: ["north_lawn"] },
    garden_entry:       { x: 5.8,   y: 0.14, z: 1.0,   edges: ["courtyard_mid", "gate_statue"] },
    farm_entry:         { x: -5.6,  y: 0.14, z: 1.2,   edges: ["courtyard_mid", "west_path", "west_garden_gate"] },
    west_garden_gate:   { x: -10.6, y: 0.16, z: -0.7,  edges: ["farm_entry", "west_garden_mid"] },
    west_garden_mid:    { x: -15.6, y: 0.14, z: -0.7,  edges: ["west_garden_gate"] }
  };

  /**
   * 精确采样栖霞小筑各区域真实世界坐标地坪顶面 Y（彻底杜绝一楼台基、二楼书阁、西厢房与跟随/召唤沉地穿模）
   * 对应关系：
   * - 主宅二楼书阁：manorRoot(0.14) + F2_Y(3.90) + F2_FLOOR_Y(0.26) = 4.30
   * - 主宅一楼正堂：manorRoot(0.14) + F1_Y(0.78) + 地板(0.14) = 1.06
   * - 主宅崇台前廊：manorRoot(0.14) + BASE_Y(0.68) + 台面(0.10) = 0.92
   * - 西厢房木地板：westRoot(0.14) + FLOOR_Y(0.32) = 0.46
   */
  function resolveSurfaceY(x, z, hintY) {
    var hy = typeof hintY === "number" && isFinite(hintY) ? hintY : 0.14;
    // 1. 主宅二楼书阁与回廊（世界 X: [-3.8, 3.8], Z: [-6.65, -0.85]）
    if (hy >= 3.0 && Math.abs(x) <= 3.8 && z >= -6.65 && z <= -0.85) {
      return 4.30;
    }
    // 2. 主宅一楼室内木地板（世界 X: [-3.35, 3.35], Z: [-6.25, -1.55]）
    if (Math.abs(x) <= 3.35 && z >= -6.25 && z <= -1.55) {
      return 1.06;
    }
    // 3. 主宅崇台石基与前后外廊（世界 X: [-4.25, 4.25], Z: [-6.75, -0.30]）
    if (Math.abs(x) <= 4.25 && z >= -6.75 && z <= -0.30) {
      return 0.92;
    }
    // 4. 主宅南侧三级青石前阶坡度过渡（世界 X: [-1.35, 1.35], Z: (-0.30, 0.25]）
    if (Math.abs(x) <= 1.35 && z > -0.30 && z <= 0.25) {
      var ratio = Math.max(0, Math.min(1, (0.25 - z) / 0.55));
      return 0.16 + ratio * (0.92 - 0.16);
    }
    // 5. 西厢房基座与暖木地板（世界 X: [-9.8, -4.6], Z: [-8.6, -3.8]）
    if (x >= -9.8 && x <= -4.6 && z >= -8.6 && z <= -3.8) {
      return 0.46;
    }
    // 6. 北后庭山水古戏台台面（世界 X: [-3.2, 3.2], Z: [-15.8, -12.2]）
    if (Math.abs(x) <= 3.2 && z >= -15.8 && z <= -12.2) {
      return 0.62;
    }
    return 0.14;
  }

  // ==================== 2. 12 处真实可交互兴趣点（POI）注册表 ====================

  var POI_LIST = [
    {
      id: "poi_manor_tea", wpId: "manor_tea", zone: "manor", label: "正厅茶席软垫",
      keywords: ["cushion", "tea", "seat", "mat", "软垫", "茶"],
      lines: ["这方茶席软垫软乎乎的，坐着歇一盏茶正好。", "先替你把软垫压一压，茶香倒是挺清润。"]
    },
    {
      id: "poi_manor_bath", wpId: "manor_bath", zone: "manor", label: "主宅温泉浴池",
      keywords: ["bath", "pool", "water", "tub", "浴", "池"],
      lines: ["池水温热氤氲，伸手撩一捧水花瞧瞧。", "雾气暖融融的，待在池边整个人都松快了。"]
    },
    {
      id: "poi_gate_statue", wpId: "gate_statue", zone: "manor", label: "门前祈福石雕",
      keywords: ["statue", "bless", "prayer", "石雕", "祈福"],
      lines: ["对着门前石雕默念一句顺遂平安，愿小筑长宁。", "这尊小石雕圆润讨喜，我也沾沾福气。"]
    },
    {
      id: "poi_f2_study", wpId: "manor_f2_study", zone: "manor", label: "二楼雅致书房",
      keywords: ["study", "desk", "book", "lamp", "书", "灯"],
      lines: ["二楼窗明几净，案上的书卷翻起来很是舒心。", "登高望一眼庭院风色，书房果然清幽。"]
    },
    {
      id: "poi_f2_rack", wpId: "manor_f2_rack", zone: "manor", label: "二楼霓裳衣架",
      keywords: ["wardrobe", "rack", "robe", "cloth", "衣"],
      lines: ["衣架上这几身霓裳料子轻盈，颜色衬极了。", "转一圈替你挑挑今日该换哪一件常服。"]
    },
    {
      id: "poi_west_bed", wpId: "west_bed", zone: "westWing", label: "西厢云贝双人榻",
      keywords: ["bed", "shell", "pillow", "couch", "榻", "床"],
      lines: ["云贝榻弹软得像陷进云朵里，忍不住想打个小盹。", "这大软榻也太舒服了，滚一圈再起来逛。"]
    },
    {
      id: "poi_west_closet", wpId: "west_closet", zone: "westWing", label: "西厢步入式衣帽间",
      keywords: ["mirror", "closet", "dress", "镜", "衣帽"],
      lines: ["对着穿衣镜左右照一照，今天这身造型可还精神？", "衣帽间收纳得井井有条，看着真叫人赏心悦目。"]
    },
    {
      id: "poi_west_barbell", wpId: "west_barbell", zone: "westWing", label: "西厢杠铃架",
      keywords: ["barbell", "weight", "gym", "杠铃"],
      lines: ["嘿咻——别小看我这团果冻身子，杠铃也能举得动！", "舒展筋骨练上两下，精神头立时足了不少。"]
    },
    {
      id: "poi_west_fish", wpId: "west_fish", zone: "westWing", label: "西厢冰镇鲜鱼箱",
      keywords: ["fish", "ice", "box", "鱼"],
      lines: ["冰镇鲜鱼箱凉丝丝的，数数里头藏了几尾肥鱼。", "好鲜亮的鱼获，晚膳不如做一尾清蒸鱼？"]
    },
    {
      id: "poi_theater_stage", wpId: "theater_stage", zone: "theater", label: "北后庭山水古戏台",
      keywords: ["stage", "theater", "戏台"],
      lines: ["站上山水古戏台挥挥袖子，也算替你登台献艺一回。", "竹影拂过戏台，在这里听曲看戏最是风雅。"]
    },
    {
      id: "poi_north_pond", wpId: "north_pond", zone: "theater", label: "假山飞瀑与石井方池",
      keywords: ["pond", "well", "waterfall", "水", "池", "井"],
      lines: ["假山飞瀑叮咚作响，蹲在池边看水波能看半日。", "井畔竹风清凉，水声听着格外静心。"]
    },
    {
      id: "poi_north_rabbits", wpId: "north_rabbits", zone: "theater", label: "竹林萌兔与孔雀草坪",
      keywords: ["rabbit", "peacock", "bird", "兔", "孔雀"],
      lines: ["小兔子和白孔雀都凑过来了，挥挥手打声招呼！", "竹林里生机勃勃的，逗一逗小家伙们真开心。"]
    },
    {
      id: "poi_west_garden", wpId: "west_garden_mid", zone: "westGarden", label: "西麓花圃芳草空地",
      keywords: ["garden", "flower", "花", "草"],
      lines: ["穿过月洞门这片西麓花圃真宽敞，好适合种满花草！", "在这片新空地上吹着微风赏花，惬意极了。"]
    }
  ];

  function findPath(startId, goalId) {
    if (!WAYPOINTS[startId] || !WAYPOINTS[goalId]) return [goalId || "courtyard_mid"];
    if (startId === goalId) return [goalId];
    var queue = [[startId]];
    var visited = {};
    visited[startId] = true;
    while (queue.length > 0) {
      var path = queue.shift();
      var cur = path[path.length - 1];
      var edges = (WAYPOINTS[cur] && WAYPOINTS[cur].edges) || [];
      for (var i = 0; i < edges.length; i++) {
        var next = edges[i];
        if (visited[next]) continue;
        var nextPath = path.concat([next]);
        if (next === goalId) return nextPath;
        visited[next] = true;
        queue.push(nextPath);
      }
    }
    return [goalId];
  }

  function findNearestWaypointId(x, y, z) {
    var bestId = "courtyard_mid";
    var bestD = Infinity;
    var keys = Object.keys(WAYPOINTS);
    for (var i = 0; i < keys.length; i++) {
      var wp = WAYPOINTS[keys[i]];
      var dx = wp.x - x;
      var dy = (wp.y - y) * 1.8;
      var dz = wp.z - z;
      var d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; bestId = keys[i]; }
    }
    return bestId;
  }

  // ==================== 3. 纯 WebAudio 水润戳捏音效 ====================

  function createWetPokeAudio() {
    var ctx = null;
    function ensureCtx() {
      if (typeof window === "undefined") return null;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) { try { ctx = new AC(); } catch (_) { return null; } }
      if (ctx.state === "suspended") { try { ctx.resume(); } catch (_) {} }
      return ctx;
    }
    function playPoke() {
      var ac = ensureCtx();
      if (!ac) return;
      var now = ac.currentTime;
      var pr = 0.9 + Math.random() * 0.22;
      try {
        var osc = ac.createOscillator();
        var flt = ac.createBiquadFilter();
        var g = ac.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(250 * pr, now);
        osc.frequency.exponentialRampToValueAtTime(185 * pr, now + 0.03);
        osc.frequency.exponentialRampToValueAtTime(580 * pr, now + 0.10);
        osc.frequency.exponentialRampToValueAtTime(340 * pr, now + 0.18);
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(920 * pr, now);
        flt.Q.setValueAtTime(4.6, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.20, now + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.20);
        osc.connect(flt);
        flt.connect(g);
        g.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.21);
      } catch (_) {}
    }
    return { playPoke: playPoke };
  }

  // ==================== 4. 贴图透明兜底 & 名牌生成 ====================

  function createSoftShadowTexture(THREE) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var ctx = c.getContext("2d");
    var grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(25, 18, 42, 0.36)");
    grad.addColorStop(0.65, "rgba(25, 18, 42, 0.14)");
    grad.addColorStop(1, "rgba(25, 18, 42, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createNameplateTexture(THREE, labelText) {
    if (typeof document === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 256; c.height = 52;
    var ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 256, 52);
    ctx.fillStyle = "rgba(28, 20, 48, 0.72)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(14, 8, 228, 36, 18);
    else ctx.rect(14, 8, 228, 36);
    ctx.fill();
    ctx.strokeStyle = "rgba(243, 215, 155, 0.58)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff6e5";
    ctx.font = '600 18px "Noto Serif SC", "Songti SC", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(labelText || "名士小魂").slice(0, 12), 128, 26);
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function loadCleanSoulTexture(THREE, dataUrl, onReady) {
    if (!dataUrl || typeof document === "undefined" || typeof Image === "undefined") return null;
    var c = document.createElement("canvas");
    c.width = 256; c.height = 320;
    var ctx = c.getContext("2d");
    var tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && "colorSpace" in tex) tex.colorSpace = THREE.SRGBColorSpace;

    var img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      try {
        ctx.clearRect(0, 0, 256, 320);
        var scale = Math.min(256 / (img.naturalWidth || 256), 320 / (img.naturalHeight || 320));
        var dw = (img.naturalWidth || 256) * scale;
        var dh = (img.naturalHeight || 320) * scale;
        var dx = (256 - dw) * 0.5;
        var dy = (320 - dh) * 0.5;
        ctx.drawImage(img, dx, dy, dw, dh);

        // 角像素兼容兜底：若是早期未开 alpha 导出的深紫底图，自动将近背景深紫像素羽化透明
        var corner = ctx.getImageData(2, 2, 1, 1).data;
        if (corner && corner[3] > 235) {
          var bgR = corner[0], bgG = corner[1], bgB = corner[2];
          var imgData = ctx.getImageData(0, 0, 256, 320);
          var d = imgData.data;
          for (var i = 0; i < d.length; i += 4) {
            var diff = Math.abs(d[i] - bgR) + Math.abs(d[i + 1] - bgG) + Math.abs(d[i + 2] - bgB);
            if (diff < 42) d[i + 3] = 0;
            else if (diff < 72) d[i + 3] = Math.round(d[i + 3] * ((diff - 42) / 30));
          }
          ctx.putImageData(imgData, 0, 0);
        }
        tex.needsUpdate = true;
        if (typeof onReady === "function") onReady(tex);
      } catch (_) {}
    };
    img.src = dataUrl;
    return tex;
  }

  // ==================== 5. 主引擎工厂 ====================

  function createCottageSoulVisitors(THREE, opts) {
    var o = opts || {};
    var parentGroup = o.worldRoot || o.scene;
    var zones = o.zones || {}; // { manor, westWing, theater, birdsCtrl }
    var onVisitorSpeak = typeof o.onVisitorSpeak === "function" ? o.onVisitorSpeak : null;
    var onVisitorClick = typeof o.onVisitorClick === "function" ? o.onVisitorClick : null;

    var rootGroup = new THREE.Group();
    rootGroup.name = "cottage_soul_visitors_root";
    if (parentGroup) parentGroup.add(rootGroup);

    var audio = createWetPokeAudio();
    var shadowTex = createSoftShadowTexture(THREE);
    var visitors = [];
    var hitMeshes = [];
    var poiOccupancy = {}; // poiId -> visitorId
    var globalFollowMode = false;
    var enabledMap = {};
    var carriedVisitor = null;

    // 拎起放置时的地面金色落点光环
    var dropRingMat = new THREE.MeshBasicMaterial({
      color: 0xf6d58e,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    var dropRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.50, 28), dropRingMat);
    dropRingMesh.rotation.x = -Math.PI * 0.5;
    dropRingMesh.visible = false;
    rootGroup.add(dropRingMesh);

    function pickFreePoi(excludePoiId) {
      var free = POI_LIST.filter(function (p) {
        return p.id !== excludePoiId && !poiOccupancy[p.id];
      });
      var pool = free.length > 0 ? free : POI_LIST;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    function triggerRealPropInteraction(poi, visitor) {
      if (!poi) return false;
      var zCtrl = zones[poi.zone];
      // 1. 尝试命中真实 interactiveMeshes 并调用 handleInteract
      if (zCtrl && typeof zCtrl.handleInteract === "function" && Array.isArray(zCtrl.interactiveMeshes) && zCtrl.interactiveMeshes.length) {
        var wp = WAYPOINTS[poi.wpId] || { x: 0, y: 0.2, z: 0 };
        var wpVec = new THREE.Vector3(wp.x, wp.y, wp.z);
        var bestMesh = null;
        var bestScore = Infinity;
        var tmpPos = new THREE.Vector3();

        for (var i = 0; i < zCtrl.interactiveMeshes.length; i++) {
          var m = zCtrl.interactiveMeshes[i];
          if (!m) continue;
          var udStr = JSON.stringify(m.userData || {}).toLowerCase() + " " + String(m.name || "").toLowerCase();
          var kwBonus = 0;
          if (Array.isArray(poi.keywords)) {
            for (var k = 0; k < poi.keywords.length; k++) {
              if (udStr.indexOf(poi.keywords[k].toLowerCase()) >= 0) { kwBonus = -8.0; break; }
            }
          }
          if (typeof m.getWorldPosition === "function") m.getWorldPosition(tmpPos);
          else tmpPos.set(wp.x, wp.y, wp.z);
          var dist = tmpPos.distanceTo(wpVec);
          var score = dist + kwBonus;
          if (score < bestScore) {
            bestScore = score;
            bestMesh = m;
          }
        }
        if (bestMesh) {
          try {
            zCtrl.handleInteract({ object: bestMesh, point: wpVec.clone() });
            return true;
          } catch (_) {}
        }
      }
      // 2. 北后庭萌宠撒粮联动
      if (poi.id === "poi_north_rabbits" && zones.birdsCtrl && typeof zones.birdsCtrl.scatterFood === "function") {
        try {
          var wpr = WAYPOINTS[poi.wpId];
          zones.birdsCtrl.scatterFood(wpr.x + (Math.random() - 0.5) * 0.8, wpr.z + (Math.random() - 0.5) * 0.8);
          return true;
        } catch (_) {}
      }
      return false;
    }

    function createVisitorEntity(cfg, idx) {
      var id = String(cfg.id || ("soul_v_" + idx));
      var charName = String(cfg.boundCharName || cfg.charName || "名士").trim();
      var title = String(cfg.title || cfg.name || "小魂").trim();
      var displayName = charName + " · " + title.replace(charName + " · ", "").slice(0, 6);

      var group = new THREE.Group();
      group.name = "soul_visitor_" + id;

      var startWps = ["courtyard_mid", "manor_center", "north_lawn", "west_center", "garden_entry", "north_pond"];
      var startWpId = startWps[idx % startWps.length];
      var swp = WAYPOINTS[startWpId] || WAYPOINTS.courtyard_mid;
      var initX = swp.x + (idx % 2 === 0 ? -0.45 : 0.45);
      var initY = Math.max(swp.y, resolveSurfaceY(initX, swp.z, swp.y));
      group.position.set(initX, initY, swp.z);

      // 1. 地面柔和阴影（防 Z-fighting）
      var shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        opacity: 0.72
      });
      var shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), shadowMat);
      shadowMesh.rotation.x = -Math.PI * 0.5;
      shadowMesh.position.y = 0.025;
      group.add(shadowMesh);

      // 2. 魂魂双帧透明精绘本体（底边高于地坪 >= 0.08m，彻底防切脚底）
      var idleTex = loadCleanSoulTexture(THREE, cfg.thumbnail || "");
      var waveTex = cfg.waveThumbnail ? loadCleanSoulTexture(THREE, cfg.waveThumbnail) : null;
      var spriteMat = new THREE.MeshBasicMaterial({
        map: idleTex,
        transparent: true,
        alphaTest: 0.04,
        side: THREE.DoubleSide
      });
      var spriteGeo = new THREE.PlaneGeometry(1.12, 1.40);
      var spriteMesh = new THREE.Mesh(spriteGeo, spriteMat);
      spriteMesh.position.y = 0.86;
      spriteMesh.userData = { isSoulVisitor: true, visitorId: id };
      group.add(spriteMesh);

      // 3. 悬浮名牌
      var plateTex = createNameplateTexture(THREE, displayName);
      var plateMesh = null;
      if (plateTex) {
        var plateMat = new THREE.MeshBasicMaterial({ map: plateTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.24), plateMat);
        plateMesh.position.y = 1.68;
        group.add(plateMesh);
      }

      rootGroup.add(group);
      hitMeshes.push(spriteMesh);

      var entity = {
        id: id,
        charId: String(cfg.boundCharId || ""),
        charName: charName,
        title: title,
        displayName: displayName,
        mode: globalFollowMode ? "follow" : "roam",
        enabled: enabledMap[id] !== false,
        group: group,
        spriteMesh: spriteMesh,
        spriteMat: spriteMat,
        plateMesh: plateMesh,
        shadowMesh: shadowMesh,
        idleTex: idleTex,
        waveTex: waveTex,
        currentWpId: startWpId,
        pathQueue: [],
        targetPoi: null,
        state: "idle", // idle | roaming | interacting | greeting | carried | resting
        stateTimer: 1.2 + idx * 0.7,
        waveTimer: 0,
        greetCooldown: 0,
        stuckTimer: 0,
        lastCheckX: initX,
        lastCheckZ: swp.z,
        carryHoverY: 0,
        // 果冻慢回弹物理状态
        squash: 0,
        squashVel: 0,
        squashCreep: 0,
        lastLine: "来到栖霞小筑逛一逛，这里风景真不错。",
        currentPlaceLabel: "小筑庭院"
      };
      group.visible = entity.enabled;
      return entity;
    }

    function clearVisitors() {
      for (var i = 0; i < visitors.length; i++) {
        var v = visitors[i];
        rootGroup.remove(v.group);
        if (v.spriteMesh && v.spriteMesh.geometry) v.spriteMesh.geometry.dispose();
        if (v.spriteMat) v.spriteMat.dispose();
        if (v.idleTex) v.idleTex.dispose();
        if (v.waveTex) v.waveTex.dispose();
        if (v.plateMesh) {
          if (v.plateMesh.geometry) v.plateMesh.geometry.dispose();
          if (v.plateMesh.material) {
            if (v.plateMesh.material.map) v.plateMesh.material.map.dispose();
            v.plateMesh.material.dispose();
          }
        }
        if (v.shadowMesh) {
          if (v.shadowMesh.geometry) v.shadowMesh.geometry.dispose();
          if (v.shadowMesh.material) v.shadowMesh.material.dispose();
        }
      }
      visitors = [];
      hitMeshes = [];
      poiOccupancy = {};
    }

    function setVisitors(list) {
      clearVisitors();
      if (!Array.isArray(list) || !list.length) return;
      var maxCount = Math.min(6, list.length);
      for (var i = 0; i < maxCount; i++) {
        visitors.push(createVisitorEntity(list[i], i));
      }
    }

    function releasePoi(v) {
      if (v && v.targetPoi && poiOccupancy[v.targetPoi.id] === v.id) {
        delete poiOccupancy[v.targetPoi.id];
      }
      if (v) v.targetPoi = null;
    }

    function pokeVisitor(v, withAudio) {
      if (!v) return;
      v.squashVel += 2.6;
      v.squashCreep = Math.min(0.24, v.squashCreep + 0.14);
      v.waveTimer = 2.4;
      if (withAudio) audio.playPoke();
    }

    function update(rawDt, elapsedSec, camera, playerPos) {
      var dt = Math.min(0.05, Math.max(0.001, Number(rawDt) || 0.016));
      var t = Number(elapsedSec) || 0;

      for (var i = 0; i < visitors.length; i++) {
        var v = visitors[i];
        if (!v.enabled) continue;
        if (v.greetCooldown > 0) v.greetCooldown = Math.max(0, v.greetCooldown - dt);

        // 0. 正在被玩家拎起悬空状态
        if (v.state === "carried") {
          v.carryHoverY += (0.58 - v.carryHoverY) * Math.min(1, dt * 12);
          if (v.waveTex && v.spriteMat.map !== v.waveTex) {
            v.spriteMat.map = v.waveTex;
            v.spriteMat.needsUpdate = true;
          }
          var sway = Math.sin(t * 9.5 + i) * 0.14;
          v.spriteMesh.position.y = 0.86 + v.carryHoverY;
          v.spriteMesh.scale.set(0.88, 1.16, 1.0);
          v.spriteMesh.rotation.z = sway;
          if (v.plateMesh) v.plateMesh.position.y = 1.72 + v.carryHoverY;
          if (v.shadowMesh) {
            v.shadowMesh.scale.set(0.72, 0.72, 1.0);
            v.shadowMesh.material.opacity = 0.36;
          }
          if (camera && camera.position) {
            var lookCarry = Math.atan2(camera.position.x - v.group.position.x, camera.position.z - v.group.position.z);
            v.spriteMesh.rotation.y = lookCarry;
            if (v.plateMesh) v.plateMesh.rotation.y = lookCarry;
          }
          continue;
        } else {
          v.carryHoverY *= Math.exp(-10 * dt);
          v.spriteMesh.rotation.z *= Math.exp(-10 * dt);
          if (v.shadowMesh) {
            v.shadowMesh.scale.set(1, 1, 1);
            v.shadowMesh.material.opacity = 0.72;
          }
        }

        // 1. 粘弹性果冻慢回弹求解
        var acc = -48.0 * v.squash - 5.2 * v.squashVel;
        v.squashVel += acc * dt;
        v.squash += v.squashVel * dt;
        v.squashCreep *= Math.exp(-1.55 * dt);
        var sq = Math.max(-0.14, Math.min(0.26, v.squash * 0.45 + v.squashCreep));
        var scaleY = 1.0 - sq;
        var scaleX = 1.0 + sq * 0.56;

        // 2. 挥手帧切换
        if (v.waveTimer > 0) {
          v.waveTimer = Math.max(0, v.waveTimer - dt);
          if (v.waveTex && v.spriteMat.map !== v.waveTex) {
            v.spriteMat.map = v.waveTex;
            v.spriteMat.needsUpdate = true;
          }
        } else if (v.idleTex && v.spriteMat.map !== v.idleTex) {
          v.spriteMat.map = v.idleTex;
          v.spriteMat.needsUpdate = true;
        }

        // 3. 移动与状态机
        var moveSpeed = 1.55;
        if (v.mode === "follow" && playerPos) {
          releasePoi(v);
          var angle = (i * 1.15) + 0.6;
          var tx = playerPos.x + Math.cos(angle) * 1.45;
          var tz = playerPos.z + Math.sin(angle) * 1.45;
          var hintY = playerPos.y !== undefined && playerPos.y > 1.5 ? (playerPos.y - 1.3) : v.group.position.y;
          var ty = resolveSurfaceY(tx, tz, hintY);
          var dxF = tx - v.group.position.x;
          var dzF = tz - v.group.position.z;
          var dF = Math.hypot(dxF, dzF);
          if (dF > 0.35) {
            var stepF = Math.min(dF, 2.35 * dt);
            v.group.position.x += (dxF / dF) * stepF;
            v.group.position.z += (dzF / dF) * stepF;
          }
          var floorNowF = resolveSurfaceY(v.group.position.x, v.group.position.z, Math.max(v.group.position.y, ty));
          var nextYF = v.group.position.y + (Math.max(ty, floorNowF) - v.group.position.y) * Math.min(1, dt * 6.0);
          v.group.position.y = Math.max(nextYF, floorNowF);
          v.currentPlaceLabel = "陪你逛小筑";
        } else {
          // 自由逛宅与家具自主交互状态机
          if (v.state === "idle") {
            v.stateTimer -= dt;
            if (v.stateTimer <= 0) {
              var nextPoi = pickFreePoi(v.targetPoi ? v.targetPoi.id : "");
              releasePoi(v);
              v.targetPoi = nextPoi;
              poiOccupancy[nextPoi.id] = v.id;
              v.currentWpId = findNearestWaypointId(v.group.position.x, v.group.position.y, v.group.position.z);
              v.pathQueue = findPath(v.currentWpId, nextPoi.wpId);
              v.state = "roaming";
            }
          } else if (v.state === "roaming") {
            if (!v.pathQueue.length) {
              v.state = "interacting";
              v.stateTimer = 4.6 + Math.random() * 2.4;
              v.waveTimer = 2.6;
              pokeVisitor(v, false);
              if (v.targetPoi) {
                v.currentPlaceLabel = v.targetPoi.label;
                triggerRealPropInteraction(v.targetPoi, v);
                var lines = v.targetPoi.lines || [];
                v.lastLine = lines[Math.floor(Math.random() * lines.length)] || ("正在" + v.targetPoi.label + "瞧瞧。");
                if (onVisitorSpeak) {
                  onVisitorSpeak({
                    visitorId: v.id,
                    charId: v.charId,
                    charName: v.charName,
                    title: v.title,
                    placeLabel: v.targetPoi.label,
                    text: v.lastLine
                  });
                }
              }
            } else {
              var wpId = v.pathQueue[0];
              var wp = WAYPOINTS[wpId];
              if (!wp) {
                v.pathQueue.shift();
              } else {
                var dx = wp.x - v.group.position.x;
                var dy = wp.y - v.group.position.y;
                var dz = wp.z - v.group.position.z;
                var distXZ = Math.hypot(dx, dz);
                var dist = Math.hypot(dx, dy, dz);
                // 水平到达即推进节点（楼梯/下楼不再被楼板钳制卡死）
                var arrived = (wpId === "manor_stairs") ? (dist < 0.30) : (distXZ < 0.24 && Math.abs(dy) < 0.45);
                if (arrived) {
                  v.group.position.set(wp.x, wp.y, wp.z);
                  v.currentWpId = wpId;
                  v.pathQueue.shift();
                  v.stuckTimer = 0;
                  v.lastCheckX = wp.x;
                  v.lastCheckZ = wp.z;
                } else {
                  var step = Math.min(dist, moveSpeed * dt);
                  v.group.position.x += (dx / dist) * step;
                  v.group.position.z += (dz / dist) * step;
                  var interpY = v.group.position.y + (dy / dist) * step;
                  // 上楼或平走用地板托底；下楼经过楼梯时允许平滑下降不被二楼板卡住
                  var isDescendingStairs = wpId === "manor_stairs" || (wp.y < v.group.position.y - 0.5);
                  if (isDescendingStairs) {
                    v.group.position.y = interpY;
                  } else {
                    var surfY = resolveSurfaceY(v.group.position.x, v.group.position.z, Math.min(interpY, wp.y));
                    v.group.position.y = Math.max(interpY, surfY);
                  }
                  // 防卡死看门狗：若 2.2 秒内几乎未移动，自动跳步或换目标
                  var movedDelta = Math.hypot(v.group.position.x - v.lastCheckX, v.group.position.z - v.lastCheckZ);
                  if (movedDelta > 0.08) {
                    v.stuckTimer = 0;
                    v.lastCheckX = v.group.position.x;
                    v.lastCheckZ = v.group.position.z;
                  } else {
                    v.stuckTimer += dt;
                    if (v.stuckTimer > 2.2) {
                      v.stuckTimer = 0;
                      v.pathQueue.shift();
                      if (!v.pathQueue.length) {
                        releasePoi(v);
                        v.state = "idle";
                        v.stateTimer = 0.6;
                      }
                    }
                  }
                }
              }
            }
          } else if (v.state === "interacting" || v.state === "greeting" || v.state === "resting") {
            v.stateTimer -= dt;
            if (v.stateTimer <= 0) {
              releasePoi(v);
              v.state = "idle";
              v.stateTimer = 1.4 + Math.random() * 1.8;
            }
          }
        }

        // 4. 漂浮步态与圆柱面向相机
        var bob = Math.sin(t * 2.8 + i * 1.7) * 0.07 + (v.state === "roaming" ? Math.abs(Math.sin(t * 6.5 + i)) * 0.06 : 0);
        v.spriteMesh.position.y = 0.86 + bob;
        v.spriteMesh.scale.set(scaleX, scaleY, 1.0);
        if (v.plateMesh) v.plateMesh.position.y = 1.68 + bob;
        if (camera && camera.position) {
          var lookAngle = Math.atan2(camera.position.x - v.group.position.x, camera.position.z - v.group.position.z);
          v.spriteMesh.rotation.y = lookAngle;
          if (v.plateMesh) v.plateMesh.rotation.y = lookAngle;
        }
      }

      // 5. 两只魂魂偶遇互相挥手打招呼彩蛋（带 12 秒冷却防原地死循环）
      for (var a = 0; a < visitors.length; a++) {
        var va = visitors[a];
        if (!va.enabled || va.state !== "roaming" || va.greetCooldown > 0) continue;
        for (var b = a + 1; b < visitors.length; b++) {
          var vb = visitors[b];
          if (!vb.enabled || vb.state !== "roaming" || vb.greetCooldown > 0) continue;
          var dd = va.group.position.distanceTo(vb.group.position);
          if (dd < 1.35) {
            va.state = "greeting"; va.stateTimer = 2.2; va.waveTimer = 2.2; va.greetCooldown = 12; pokeVisitor(va, false);
            vb.state = "greeting"; vb.stateTimer = 2.2; vb.waveTimer = 2.2; vb.greetCooldown = 12; pokeVisitor(vb, false);
          }
        }
      }
    }

    function describeLocation(x, y, z) {
      if (x <= -10.8 && z >= -10.2 && z <= 8.2) return "西麓花圃";
      if (y >= 3.5 && Math.abs(x) <= 4.0 && z >= -6.8 && z <= -0.6) return "二楼书阁";
      if (Math.abs(x) <= 4.3 && z >= -6.8 && z <= -0.2) return "主宅一楼";
      if (x >= -9.9 && x <= -4.5 && z >= -8.8 && z <= -3.6) return "西厢房";
      if (Math.abs(x) <= 3.5 && z <= -11.5) return "北后庭古戏台";
      if (z <= -8.5) return "北后庭竹林";
      if (x >= 3.8) return "东侧花园";
      if (x <= -3.8) return "西侧田园";
      return "小筑庭院";
    }

    function hitTest(raycaster) {
      if (!raycaster || !hitMeshes.length) return null;
      var activeHits = hitMeshes.filter(function (m) { return m.parent && m.parent.visible; });
      if (!activeHits.length) return null;
      var hits = raycaster.intersectObjects(activeHits, false);
      if (!hits.length) return null;
      var vid = hits[0].object && hits[0].object.userData && hits[0].object.userData.visitorId;
      var v = visitors.find(function (x) { return x.id === vid; });
      if (!v) return null;
      return { id: v.id, charName: v.charName, displayName: v.displayName, visitor: v };
    }

    function startCarry(visitorId) {
      var v = visitors.find(function (x) { return x.id === String(visitorId) && x.enabled; });
      if (!v) return null;
      releasePoi(v);
      carriedVisitor = v;
      v.state = "carried";
      v.pathQueue = [];
      v.stuckTimer = 0;
      v.waveTimer = 0;
      audio.playPoke();
      dropRingMesh.position.set(v.group.position.x, v.group.position.y + 0.03, v.group.position.z);
      dropRingMesh.visible = true;
      return { id: v.id, charName: v.charName, displayName: v.displayName };
    }

    function moveCarried(raycaster, worldRootObj) {
      if (!carriedVisitor || !raycaster) return null;
      var v = carriedVisitor;
      var targetPt = null;

      // 优先射线命中真实建筑/地板/家具表面（排除魂魂自身）
      if (worldRootObj && typeof raycaster.intersectObjects === "function") {
        var candidates = [];
        for (var i = 0; i < worldRootObj.children.length; i++) {
          var ch = worldRootObj.children[i];
          if (ch && ch !== rootGroup && ch.visible) candidates.push(ch);
        }
        var hits = raycaster.intersectObjects(candidates, true);
        for (var h = 0; h < hits.length; h++) {
          var hit = hits[h];
          // 跳过近乎垂直的墙面，优先落到朝上的水平表面（法线 Y > 0.45）
          if (hit.face && hit.face.normal) {
            var n = hit.face.normal.clone();
            if (hit.object && hit.object.matrixWorld) {
              n.transformDirection(hit.object.matrixWorld);
            }
            if (n.y < 0.45) continue;
          }
          if (hit.point.y >= 0.05 && hit.point.y <= 5.4 && hit.point.x >= -20.2 && hit.point.x <= 10.4 && hit.point.z >= -17.2 && hit.point.z <= 9.2) {
            targetPt = hit.point.clone();
            break;
          }
        }
      }

      // 兜底：与当前高度水平面求交并贴合真实地坪
      if (!targetPt && raycaster.ray) {
        var planeY = v.group.position.y;
        var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
        var out = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(plane, out)) {
          out.x = Math.max(-20.0, Math.min(10.2, out.x));
          out.z = Math.max(-17.0, Math.min(9.0, out.z));
          out.y = resolveSurfaceY(out.x, out.z, planeY);
          targetPt = out;
        }
      }

      if (!targetPt) return null;
      var clampedY = Math.max(targetPt.y, resolveSurfaceY(targetPt.x, targetPt.z, targetPt.y));
      v.group.position.set(targetPt.x, clampedY, targetPt.z);
      dropRingMesh.position.set(targetPt.x, clampedY + 0.03, targetPt.z);
      dropRingMesh.visible = true;
      return { x: targetPt.x, y: clampedY, z: targetPt.z };
    }

    function dropCarried() {
      if (!carriedVisitor) return null;
      var v = carriedVisitor;
      carriedVisitor = null;
      dropRingMesh.visible = false;
      var p = v.group.position;
      p.y = Math.max(p.y, resolveSurfaceY(p.x, p.z, p.y));
      v.currentWpId = findNearestWaypointId(p.x, p.y, p.z);
      v.currentPlaceLabel = describeLocation(p.x, p.y, p.z);
      v.state = "resting";
      v.stateTimer = 18.0; // 放好后乖乖待在原地 18 秒方便观赏，再继续自由逛宅
      v.stuckTimer = 0;
      v.lastCheckX = p.x;
      v.lastCheckZ = p.z;
      pokeVisitor(v, true);
      return {
        id: v.id,
        charName: v.charName,
        displayName: v.displayName,
        placeLabel: v.currentPlaceLabel
      };
    }

    function isCarrying() {
      return Boolean(carriedVisitor);
    }

    function handleClick(raycaster) {
      if (!raycaster || !hitMeshes.length) return null;
      var activeHits = hitMeshes.filter(function (m) { return m.parent && m.parent.visible; });
      if (!activeHits.length) return null;
      var hits = raycaster.intersectObjects(activeHits, false);
      if (!hits.length) return null;
      var vid = hits[0].object && hits[0].object.userData && hits[0].object.userData.visitorId;
      var v = visitors.find(function (x) { return x.id === vid; });
      if (!v) return null;
      pokeVisitor(v, true);
      var info = {
        id: v.id,
        charId: v.charId,
        charName: v.charName,
        title: v.title,
        displayName: v.displayName,
        mode: v.mode,
        placeLabel: v.currentPlaceLabel,
        lastLine: v.lastLine
      };
      if (onVisitorClick) onVisitorClick(info);
      return info;
    }

    function setVisitorMode(visitorId, mode) {
      var m = mode === "follow" ? "follow" : "roam";
      if (!visitorId) {
        globalFollowMode = (m === "follow");
        visitors.forEach(function (v) { v.mode = m; });
        return;
      }
      var v = visitors.find(function (x) { return x.id === String(visitorId); });
      if (v) {
        v.mode = m;
        if (m === "roam") { v.state = "idle"; v.stateTimer = 0.5; }
      }
    }

    function setVisitorEnabled(visitorId, enabled) {
      enabledMap[String(visitorId)] = Boolean(enabled);
      var v = visitors.find(function (x) { return x.id === String(visitorId); });
      if (v) {
        v.enabled = Boolean(enabled);
        v.group.visible = v.enabled;
        if (!v.enabled) releasePoi(v);
      }
    }

    function summonToPosition(visitorId, pos) {
      if (!pos) return;
      var list = visitorId ? visitors.filter(function (x) { return x.id === String(visitorId); }) : visitors;
      list.forEach(function (v, idx) {
        if (!v.enabled) return;
        releasePoi(v);
        var sx = pos.x + (idx - 0.5) * 0.9;
        var sz = pos.z + 1.2;
        var sy = resolveSurfaceY(sx, sz, pos.y !== undefined && pos.y > 1.5 ? pos.y : v.group.position.y);
        v.group.position.set(sx, sy, sz);
        v.state = "idle";
        v.stateTimer = 2.0;
        pokeVisitor(v, true);
      });
    }

    function listVisitorsState() {
      return visitors.map(function (v) {
        return {
          id: v.id,
          charId: v.charId,
          charName: v.charName,
          title: v.title,
          displayName: v.displayName,
          enabled: v.enabled,
          mode: v.mode,
          placeLabel: v.currentPlaceLabel,
          lastLine: v.lastLine
        };
      });
    }

    return {
      rootGroup: rootGroup,
      WAYPOINTS: WAYPOINTS,
      POI_LIST: POI_LIST,
      findPath: findPath,
      setVisitors: setVisitors,
      update: update,
      hitTest: hitTest,
      startCarry: startCarry,
      moveCarried: moveCarried,
      dropCarried: dropCarried,
      isCarrying: isCarrying,
      handleClick: handleClick,
      setVisitorMode: setVisitorMode,
      setVisitorEnabled: setVisitorEnabled,
      summonToPosition: summonToPosition,
      listVisitorsState: listVisitorsState,
      dispose: clearVisitors
    };
  }

  return {
    version: "1.1.0",
    WAYPOINTS: WAYPOINTS,
    POI_LIST: POI_LIST,
    resolveSurfaceY: resolveSurfaceY,
    findPath: findPath,
    create: createCottageSoulVisitors
  };
});

