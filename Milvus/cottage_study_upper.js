/**
 * Milvus/cottage_study_upper.js (v1.0)
 * 「广陵王府 · 二层观星书阁独立交互引擎」
 * 包含：
 *   1. 顶天立地错格胡桃木书架 + InstancedMesh 92 册古籍 + 4 册可真实取下/放回原格的 3D 典籍（附翻阅浮层）
 *   2. 半展立体东汉编联竹简卷（10 根竹片 + 双道韦编 + 14 片阿基米德螺旋卷筒，点击平滑展卷/卷收）
 *   3. 文房四宝：端溪砚台 + 徽墨锭（点击打圈研墨）+ 青瓷笔筒 5 支毛笔 + 印章朱砂盒 + 展卷宣纸（点击第一视角毛笔写字，实时落墨到 3D 宣纸并持久化）
 *   4. 青铜高足烛台 + 内外双层摇曳烛火 + 呼吸 PointLight（点击吹灭生白烟 / 复燃）
 *   5. 案下书房织毯 + 2 枚可按压弹簧回弹软垫 + 可拨动加速三环金铜浑天仪
 * 独立模块化引擎：零外部贴图依赖，100% 离线 file:// & 本地 three.min.js (r128~r138) 兼容，零 Emoji。
 * 导出：window.CottageWorld.UpperStudy
 */
(function (global) {
  "use strict";

  var CW = global.CottageWorld = global.CottageWorld || {};
  var CALLIGRAPHY_STORAGE_KEY = "milvus_cottage_study_scroll_v1";

  function createRng(seed) {
    if (CW.Materials && typeof CW.Materials.createRng === "function") {
      return CW.Materials.createRng(seed);
    }
    var s = (seed || 5091) >>> 0;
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

  function triggerHaptic(ms) {
    try {
      if (global.navigator && typeof global.navigator.vibrate === "function") {
        global.navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  /* ==========================================================================
   * 4 册可从书架取下、翻阅并放回原格的东汉藏书内容
   * ========================================================================== */
  var COLLECTIBLE_BOOKS = [
    {
      id: "star_classic",
      title: "《广陵星经》",
      spineColor: "#283E58",
      accentColor: "#D6B065",
      pages: [
        { heading: "卷一 · 紫微垣", body: "紫微居北极之中，统御群星。秋分初夜，斗柄指西，观星楼凭栏北望，可见天枢明如悬珠，主江东岁稔人和。" },
        { heading: "卷二 · 浑仪法", body: "铜仪三环，外曰六合，中曰三辰，内曰四游。轻拨铜环以校赤道，候气察微，知霜露寒暑之期。" },
        { heading: "卷三 · 广陵占", body: "扬州分野属斗牛，星辉温润而不芒。若夜见银汉澄清、梅影浮水，乃清平雅集之兆。" }
      ]
    },
    {
      id: "jianan_poems",
      title: "《建安风雅集》",
      spineColor: "#6B3832",
      accentColor: "#E8C88B",
      pages: [
        { heading: "栖霞夜读", body: "高阁临风竹影长，一灯松烟照青箱。莫道山中无历日，案头梅瓣已生香。" },
        { heading: "曲水寄怀", body: "石桥横碧水，锦鲤戏残红。谁拨七弦月，清音落晚风。" },
        { heading: "赠客书怀", body: "研磨端溪雪，展纸写云烟。愿君常驻马，共酌广陵泉。" }
      ]
    },
    {
      id: "herb_notes",
      title: "《青囊本草录》",
      spineColor: "#3A5A46",
      accentColor: "#DFC99B",
      pages: [
        { heading: "丹参篇", body: "丹参生山谷向阳处，叶对生而花紫。秋采其根，晒之如朱，入药安神活血，王府良田岁植三畦。" },
        { heading: "青梅篇", body: "四月梅熟，青圆如翠玉。渍以蜜糖可生津解暑，煮茶佐酒最宜清夏。" },
        { heading: "合香篇", body: "沉水七分，檀香三分，佐以寒梅干蕊与蜜和丸，入博山炉慢熏，清雅不腻。" }
      ]
    },
    {
      id: "jiangdong_map",
      title: "《江东堪舆图志》",
      spineColor: "#5C4738",
      accentColor: "#D7B988",
      pages: [
        { heading: "广陵形胜", body: "广陵枕江带淮，水网纵横。城北栖霞山势蜿蜒，王府择高台而筑，前开朱门双阙，东引曲水入园。" },
        { heading: "农桑水利", body: "西畦引溪水转木车，昼夜不息。稻香牡丹随四时更迭，足供府中清赏与岁计。" },
        { heading: "园林记", body: "东园筑八角临水亭，环池叠太湖奇石。冬末春初红梅破雪，落英满苔阶，为一府胜景。" }
      ]
    }
  ];

  /* ==========================================================================
   * 程序化贴图：竹简隶书字面 & 宣纸初始墨迹
   * ========================================================================== */
  function createBambooSlipTexture() {
    var c = makeCanvas(256, 256);
    if (!c) return null;
    var ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#D8B072";
    ctx.fillRect(0, 0, 256, 256);
    // 竹纤维竖纹
    ctx.strokeStyle = "rgba(128, 84, 34, 0.14)";
    ctx.lineWidth = 2;
    for (var x = 0; x < 256; x += 8) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
    // 上下双道韦编绳纹
    ctx.fillStyle = "#6E4A2C";
    ctx.fillRect(0, 26, 256, 7);
    ctx.fillRect(0, 223, 256, 7);
    // 竖排古籍墨字
    ctx.fillStyle = "#2E1E14";
    ctx.font = "bold 17px serif";
    var cols = ["广陵星经", "斗柄指西", "紫微明朗", "栖霞夜读", "清风入阁", "墨香满案"];
    for (var i = 0; i < cols.length; i++) {
      var cx = 222 - i * 38;
      for (var ch = 0; ch < cols[i].length; ch++) {
        ctx.fillText(cols[i][ch], cx, 72 + ch * 36);
      }
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function drawDefaultXuanPaper(ctx, w, h) {
    var g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#F7EEDB");
    g.addColorStop(0.5, "#F3E6CC");
    g.addColorStop(1, "#ECDCC0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 宣纸纤细红褐乌丝栏竖格
    ctx.strokeStyle = "rgba(168, 76, 62, 0.24)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 18, w - 40, h - 36);
    for (var x = 64; x < w - 40; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, h - 18); ctx.stroke();
    }
    // 淡雅题字引导（用户一落笔即覆盖其上）
    ctx.fillStyle = "rgba(42, 34, 28, 0.78)";
    ctx.font = "28px serif";
    var poem = ["栖", "霞", "夜", "读"];
    for (var i = 0; i < poem.length; i++) {
      ctx.fillText(poem[i], w - 58, 72 + i * 44);
    }
    ctx.fillStyle = "rgba(168, 52, 46, 0.85)";
    ctx.fillRect(w - 60, h - 72, 24, 24);
    ctx.fillStyle = "#F7EEDB";
    ctx.font = "bold 11px serif";
    ctx.fillText("广", w - 54, h - 60);
    ctx.fillText("陵", w - 54, h - 50);
  }

  function createPlushCushionGeometry(radius, height) {
    var geo = new THREE.SphereGeometry(radius, 18, 12);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var y = pos.getY(i);
      var z = pos.getZ(i);
      var rNorm = Math.hypot(x, z) / radius;
      var ny = y * (height / radius);
      if (ny < -height * 0.45) ny = -height * 0.45 + (ny + height * 0.45) * 0.18;
      if (ny > 0) ny -= Math.exp(-rNorm * rNorm * 4.5) * height * 0.14;
      pos.setXYZ(i, x, ny + height * 0.52, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /* ==========================================================================
   * 独立轻量浮层 UI：第一视角宣纸毛笔写字 + 古籍翻阅器（自动注入一次样式）
   * ========================================================================== */
  function ensureStudyModalStyles() {
    if (typeof document === "undefined" || document.getElementById("studyUpperModalCss")) return;
    var st = document.createElement("style");
    st.id = "studyUpperModalCss";
    st.textContent = [
      ".study-modal-mask{position:fixed;inset:0;z-index:80;background:rgba(24,20,17,0.58);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:none;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;}",
      ".study-modal-mask.show{display:flex;}",
      ".study-card{width:min(94vw,460px);background:#F5ECD9;border:1px solid rgba(112,78,52,0.28);border-radius:18px;box-shadow:0 22px 54px rgba(18,12,8,0.42);padding:14px;display:flex;flex-direction:column;gap:10px;color:#332419;font-family:'PingFang SC','Noto Serif SC',serif;}",
      ".study-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}",
      ".study-title{font-size:15px;font-weight:700;letter-spacing:1px;}",
      ".study-sub{font-size:11px;color:#78604B;}",
      ".study-btn{border:1px solid rgba(112,78,52,0.24);background:rgba(255,252,245,0.92);color:#3B291C;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;}",
      ".study-btn.active{background:#9E4736;color:#FFF9F0;border-color:#9E4736;}",
      ".study-paper-wrap{position:relative;border-radius:12px;overflow:hidden;border:2px solid #8E6342;background:#F4E8CE;box-shadow:inset 0 0 22px rgba(115,82,45,0.18);}",
      ".study-paper-canvas{display:block;width:100%;height:260px;touch-action:none;cursor:crosshair;}",
      ".study-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;}",
      ".study-group{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}",
      ".book-page-box{min-height:190px;background:#FAF2E1;border:1px solid rgba(128,90,56,0.26);border-radius:12px;padding:18px 16px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:inset 0 0 18px rgba(120,82,44,0.12);}",
      ".book-page-h{font-size:14px;font-weight:700;color:#7C382B;border-bottom:1px dashed rgba(124,56,43,0.28);padding-bottom:6px;margin-bottom:10px;letter-spacing:1.2px;}",
      ".book-page-p{font-size:13.5px;line-height:1.9;color:#3A2A1E;letter-spacing:0.6px;}",
      ".book-page-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11px;color:#826953;}"
    ].join("");
    document.head.appendChild(st);
  }

  /* ==========================================================================
   * 主构建入口：window.CottageWorld.UpperStudy.build(floor2Group, palette)
   * ========================================================================== */
  function build(floor2Group, palette) {
    var M = CW.Materials;
    var addBox = M ? M.addBox : function (p, w, h, d, x, y, z, mat) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      p.add(m);
      return m;
    };
    var mats = palette && palette.mats ? palette.mats : {};
    var rand = createRng(5209);
    var F2_FLOOR_Y = 0.26;
    var interactiveMeshes = [];

    function tag(obj, action, extra) {
      obj.traverse(function (ch) {
        if (ch.isMesh) {
          ch.userData.manorAction = action;
          if (extra) {
            for (var k in extra) {
              if (Object.prototype.hasOwnProperty.call(extra, k)) ch.userData[k] = extra[k];
            }
          }
          interactiveMeshes.push(ch);
        }
      });
    }

    var studyRoot = new THREE.Group();
    floor2Group.add(studyRoot);

    var walnutMat = mats.walnut || new THREE.MeshStandardMaterial({ color: "#4A3426", roughness: 0.72 });
    var goldMat = mats.goldTrim || new THREE.MeshStandardMaterial({ color: "#D6AE52", roughness: 0.26, metalness: 0.82 });
    var celadonMat = new THREE.MeshStandardMaterial({ color: "#88B0A6", roughness: 0.26, metalness: 0.08 });
    var bronzeMat = new THREE.MeshStandardMaterial({ color: "#6A5A42", roughness: 0.38, metalness: 0.65 });
    var inkStoneMat = new THREE.MeshStandardMaterial({ color: "#34373D", roughness: 0.62, metalness: 0.1 });
    var inkPoolMat = new THREE.MeshStandardMaterial({ color: "#111317", roughness: 0.08, metalness: 0.25 });

    /* ------------------------------------------------------------------------
     * 1. 顶天立地错格胡桃木书架 + 92 册 InstancedMesh 古籍 + 4 册可取下典籍（对标图 1）
     * ------------------------------------------------------------------------ */
    var shelfGroup = new THREE.Group();
    shelfGroup.position.set(-2.14, F2_FLOOR_Y, -0.45);
    shelfGroup.rotation.y = Math.PI / 2; // 贴左墙朝向 +X 正对书案
    studyRoot.add(shelfGroup);

    var shelfW = 2.68, shelfH = 1.92, shelfD = 0.34;
    var colCount = 4;
    var colW = shelfW / colCount;
    // 5 根竖立板
    for (var c = 0; c <= colCount; c++) {
      var sx = -shelfW * 0.5 + c * colW;
      addBox(shelfGroup, 0.042, shelfH, shelfD, sx, shelfH * 0.5, 0, walnutMat);
    }
    // 顶板与底板
    addBox(shelfGroup, shelfW + 0.04, 0.045, shelfD + 0.02, 0, shelfH, 0, walnutMat);
    addBox(shelfGroup, shelfW + 0.04, 0.045, shelfD + 0.02, 0, 0.022, 0, walnutMat);

    // 4 列交错横隔板高度（还原图 1 的建筑错落书格）
    var rowYsByCol = [
      [0.38, 0.72, 1.12, 1.52],
      [0.44, 0.86, 1.24, 1.58],
      [0.36, 0.78, 1.18, 1.50],
      [0.42, 0.82, 1.22, 1.56]
    ];
    for (var rc = 0; rc < colCount; rc++) {
      var colCenterX = -shelfW * 0.5 + (rc + 0.5) * colW;
      rowYsByCol[rc].forEach(function (ry) {
        addBox(shelfGroup, colW - 0.03, 0.032, shelfD - 0.02, colCenterX, ry, 0, walnutMat);
      });
    }

    // 格间雅玩：陶瓶、奇石摆件、绿植、2 盏暖光圆盘壁灯
    var vase1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.068, 0.22, 10), new THREE.MeshStandardMaterial({ color: "#7B3E2B", roughness: 0.4 }));
    vase1.position.set(-shelfW * 0.5 + 0.5 * colW - 0.08, 0.72 + 0.125, 0.02);
    shelfGroup.add(vase1);

    var rockArt = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 0), new THREE.MeshStandardMaterial({ color: "#4D5256", roughness: 0.85, flatShading: true }));
    rockArt.scale.set(1.2, 0.85, 0.75);
    rockArt.position.set(-shelfW * 0.5 + 2.5 * colW, 1.18 + 0.1, 0.02);
    shelfGroup.add(rockArt);

    var shelfPlantPot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.044, 0.09, 10), new THREE.MeshStandardMaterial({ color: "#C68B55", roughness: 0.7 }));
    shelfPlantPot.position.set(-shelfW * 0.5 + 1.5 * colW - 0.08, 0.44 + 0.06, 0.02);
    shelfGroup.add(shelfPlantPot);
    var leafM = new THREE.MeshStandardMaterial({ color: "#587F46", roughness: 0.78 });
    for (var pl = 0; pl < 6; pl++) {
      var lf = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.11, 4), leafM);
      var pa = (pl / 6) * Math.PI * 2;
      lf.position.set(shelfPlantPot.position.x + Math.cos(pa) * 0.025, shelfPlantPot.position.y + 0.08, 0.02 + Math.sin(pa) * 0.025);
      lf.rotation.z = -Math.cos(pa) * 0.35;
      shelfGroup.add(lf);
    }

    // 2 盏书架嵌壁暖光圆灯（对标图 1）
    var shelfLampMat = new THREE.MeshStandardMaterial({ color: "#FFF7E4", emissive: new THREE.Color("#FFCC7A"), emissiveIntensity: 0.95, roughness: 0.35 });
    [[-shelfW * 0.5 + 1.5 * colW - 0.12, 1.42], [-shelfW * 0.5 + 0.5 * colW + 0.12, 0.96]].forEach(function (lp) {
      var disc = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.024, 16), shelfLampMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(lp[0], lp[1], 0.14);
      shelfGroup.add(disc);
    });

    // 92 册 InstancedMesh 古籍密排
    var BOOK_INST_COUNT = 92;
    var bookGeo = new THREE.BoxGeometry(0.036, 0.22, 0.2);
    var bookMat = new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 0.78 });
    var bookInst = new THREE.InstancedMesh(bookGeo, bookMat, BOOK_INST_COUNT);
    var dummy = new THREE.Object3D();
    var tmpCol = new THREE.Color();
    var spineTints = ["#2B3E54", "#DFD4BE", "#6E4B3A", "#3D524A", "#59463A", "#B8A58B", "#7C3E35"];

    // 收集可摆书的格槽（避开雅玩格与 4 册可取下英雄书的专属位）
    var shelfBookSlots = [
      { col: 0, y: 0.045, count: 9 }, { col: 0, y: 0.38, count: 8 }, { col: 0, y: 1.12, count: 9 },
      { col: 1, y: 0.045, count: 9 }, { col: 1, y: 0.86, count: 9 }, { col: 1, y: 1.24, count: 8 },
      { col: 2, y: 0.045, count: 8 }, { col: 2, y: 0.36, count: 9 },
      { col: 3, y: 0.42, count: 8 },  { col: 3, y: 0.82, count: 8 }, { col: 3, y: 1.22, count: 7 }
    ];
    var bIdx = 0;
    for (var sbi = 0; sbi < shelfBookSlots.length && bIdx < BOOK_INST_COUNT; sbi++) {
      var sl = shelfBookSlots[sbi];
      var startX = -shelfW * 0.5 + sl.col * colW + 0.06;
      for (var k = 0; k < sl.count && bIdx < BOOK_INST_COUNT; k++) {
        var bh = 0.78 + rand() * 0.44;
        var bw = 0.72 + rand() * 0.55;
        var bx = startX + k * 0.056;
        dummy.position.set(bx, sl.y + 0.018 + (0.22 * bh) * 0.5, (rand() - 0.5) * 0.03);
        dummy.rotation.set(0, (rand() - 0.5) * 0.06, k === sl.count - 1 && rand() > 0.55 ? -0.18 : 0);
        dummy.scale.set(bw, bh, 0.92 + rand() * 0.16);
        dummy.updateMatrix();
        bookInst.setMatrixAt(bIdx, dummy.matrix);
        tmpCol.set(spineTints[Math.floor(rand() * spineTints.length)]);
        bookInst.setColorAt(bIdx, tmpCol);
        bIdx++;
      }
    }
    bookInst.count = bIdx;
    bookInst.instanceMatrix.needsUpdate = true;
    if (bookInst.instanceColor) bookInst.instanceColor.needsUpdate = true;
    shelfGroup.add(bookInst);

    // 4 册独立 3D 可取下、可翻阅、可放回原格的精装典籍（置于书架齐眉黄金格）
    var deskTopY = F2_FLOOR_Y + 0.56;
    var heroBooks = [];
    var activeBookId = null;

    COLLECTIBLE_BOOKS.forEach(function (bk, idx) {
      var bGrp = new THREE.Group();
      var coverM = new THREE.MeshStandardMaterial({ color: bk.spineColor, roughness: 0.58 });
      var labelM = new THREE.MeshStandardMaterial({ color: bk.accentColor, roughness: 0.5 });
      var pageM = new THREE.MeshStandardMaterial({ color: "#F6EBD4", roughness: 0.85 });

      var cover = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.26, 0.21), coverM);
      var pages = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.245, 0.196), pageM);
      pages.position.x = 0.008;
      var spineTag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.016), labelM);
      spineTag.position.set(0, 0.03, 0.105);
      bGrp.add(cover, pages, spineTag);

      // 停放在书架第 2/3 列黄金格位（在 studyRoot 坐标系中便于直接飞到书案上）
      var shelfZ = -0.45 - (-shelfW * 0.5 + (idx < 2 ? 2.5 : 3.5) * colW - 0.16 + (idx % 2) * 0.085);
      var shelfY = F2_FLOOR_Y + (idx < 2 ? 0.94 : 1.71);
      var restPos = new THREE.Vector3(-2.08, shelfY, shelfZ);
      var restRot = new THREE.Euler(0, Math.PI / 2, 0);
      // 取下后平放于书案左前侧阅读位
      var deskPos = new THREE.Vector3(-0.74, deskTopY + 0.032, 0.02);
      var deskRot = new THREE.Euler(0, 0.22, Math.PI / 2);

      bGrp.position.copy(restPos);
      bGrp.rotation.copy(restRot);
      studyRoot.add(bGrp);
      tag(bGrp, "study_book", { bookId: bk.id, bookTitle: bk.title });

      heroBooks.push({
        id: bk.id,
        meta: bk,
        group: bGrp,
        restPos: restPos,
        restRot: restRot,
        deskPos: deskPos,
        deskRot: deskRot,
        takenOut: false,
        animT: 0
      });
    });

    /* ------------------------------------------------------------------------
     * 2. 宽大胡桃木观星书案 + 案下书房织毯 + 2 枚弹簧回弹软垫
     * ------------------------------------------------------------------------ */
    var deskGroup = new THREE.Group();
    deskGroup.position.set(0.18, F2_FLOOR_Y, -0.32);
    studyRoot.add(deskGroup);

    var deskW = 2.08, deskD = 1.04, deskH = 0.56;
    addBox(deskGroup, deskW, 0.075, deskD, 0, deskH - 0.0375, 0, walnutMat);
    addBox(deskGroup, deskW - 0.14, 0.055, deskD - 0.14, 0, deskH - 0.095, 0, walnutMat);
    [[-0.92, -0.42], [0.92, -0.42], [-0.92, 0.42], [0.92, 0.42]].forEach(function (lp) {
      addBox(deskGroup, 0.08, deskH - 0.06, 0.08, lp[0], (deskH - 0.06) * 0.5, lp[1], walnutMat);
    });

    // 案下深雅书房织毯
    var studyRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 0.016, 1.95),
      new THREE.MeshStandardMaterial({ color: "#7B614C", roughness: 0.94 })
    );
    studyRug.position.set(0, 0.008, 0.24);
    deskGroup.add(studyRug);

    // 2 枚可按压弹簧回弹蒲团软垫
    var cushionGeo = createPlushCushionGeometry(0.25, 0.17);
    var cushions = [];
    [
      { x: -0.32, z: 0.78, color: "#EADEC9", label: "书案左侧软垫" },
      { x: 0.48,  z: 0.78, color: "#E2D2BA", label: "书案右侧软垫" }
    ].forEach(function (cs, idx) {
      var cm = new THREE.Mesh(cushionGeo, new THREE.MeshStandardMaterial({ color: cs.color, roughness: 0.92 }));
      cm.position.set(cs.x, 0.016, cs.z);
      deskGroup.add(cm);
      tag(cm, "study_cushion", { cushionIndex: idx, cushionLabel: cs.label });
      cushions.push({ mesh: cm, label: cs.label, compression: 0, velocity: 0 });
    });

    /* ------------------------------------------------------------------------
     * 3. 半展开立体东汉编联竹简卷（对标图 2，点击平滑展卷/卷收）
     * ------------------------------------------------------------------------ */
    var bambooGroup = new THREE.Group();
    bambooGroup.position.set(-0.46, deskH + 0.004, -0.12);
    deskGroup.add(bambooGroup);

    var slipTex = createBambooSlipTexture();
    var slipMat = new THREE.MeshStandardMaterial({
      color: slipTex ? "#FFFFFF" : "#D8B072",
      map: slipTex || null,
      roughness: 0.68
    });
    var cordMat = new THREE.MeshStandardMaterial({ color: "#684426", roughness: 0.9 });

    // 展开的 10 根立体竹片编联区（通过缩放 X 呈现展卷/卷收）
    var flatSlipsPivot = new THREE.Group();
    flatSlipsPivot.position.set(-0.22, 0, 0);
    bambooGroup.add(flatSlipsPivot);

    for (var slp = 0; slp < 10; slp++) {
      var slip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.009, 0.28), slipMat);
      slip.position.set(0.016 + slp * 0.031, 0.0045, 0);
      flatSlipsPivot.add(slip);
    }
    // 上下两道编联麻绳
    [-0.095, 0.095].forEach(function (cz) {
      var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.31, 6), cordMat);
      cord.rotation.z = Math.PI / 2;
      cord.position.set(0.16, 0.009, cz);
      flatSlipsPivot.add(cord);
    });

    // 右侧多层阿基米德螺旋竹简卷筒（14 根竹片真实卷绕，对标图 2）
    var rollGroup = new THREE.Group();
    rollGroup.position.set(0.1, 0.042, 0);
    bambooGroup.add(rollGroup);
    for (var rl = 0; rl < 14; rl++) {
      var theta = rl * 0.68;
      var rad = 0.014 + theta * 0.0042;
      var rSlip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.28), slipMat);
      rSlip.position.set(Math.cos(theta) * rad, Math.sin(theta) * rad, 0);
      rSlip.rotation.z = theta + Math.PI / 2;
      rollGroup.add(rSlip);
    }
    tag(bambooGroup, "study_bamboo");

    var bambooOpen = true;
    var bambooProgress = 1.0;

    /* ------------------------------------------------------------------------
     * 4. 文房四宝：端溪砚台研墨 + 青瓷笔筒毛笔 + 朱砂印盒 + 可写字展卷宣纸（对标图 3）
     * ------------------------------------------------------------------------ */
    // A. 端溪砚台 + 润泽墨池 + 可打圈研磨徽墨锭
    var inkstoneGroup = new THREE.Group();
    inkstoneGroup.position.set(-0.26, deskH, 0.22);
    deskGroup.add(inkstoneGroup);
    addBox(inkstoneGroup, 0.22, 0.028, 0.15, 0, 0.014, 0, inkStoneMat);
    var inkPool = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.008, 16), inkPoolMat);
    inkPool.scale.set(1.2, 1, 0.82);
    inkPool.position.set(0.015, 0.028, 0);
    inkstoneGroup.add(inkPool);

    var inkStickRest = new THREE.Vector3(-0.07, 0.036, 0.04);
    var inkStick = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.088, 0.016), new THREE.MeshStandardMaterial({ color: "#191A1F", roughness: 0.35 }));
    inkStick.position.copy(inkStickRest);
    inkStick.rotation.z = 1.18;
    inkstoneGroup.add(inkStick);
    tag(inkstoneGroup, "study_grind_ink");

    var grindState = { active: false, timer: 0, duration: 3.8 };

    // B. 青瓷笔筒 + 5 支长短毛笔
    var brushPotGroup = new THREE.Group();
    brushPotGroup.position.set(-0.76, deskH, -0.22);
    deskGroup.add(brushPotGroup);
    var brushPot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.145, 14), celadonMat);
    brushPot.position.y = 0.0725;
    brushPotGroup.add(brushPot);

    var bWood = new THREE.MeshStandardMaterial({ color: "#8C5D3B", roughness: 0.62 });
    var bTipMat = new THREE.MeshStandardMaterial({ color: "#1D1B1A", roughness: 0.85 });
    [[-0.016, 0.15, 0.12], [0.018, -0.18, -0.08], [0, 0.06, -0.16], [-0.01, -0.1, 0.18], [0.014, 0.22, 0.04]].forEach(function (br, idx) {
      var bg = new THREE.Group();
      bg.position.set(br[0], 0.11, (idx - 2) * 0.008);
      bg.rotation.z = br[1];
      bg.rotation.x = br[2];
      var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 0.19 + (idx % 3) * 0.025, 6), bWood);
      shaft.position.y = 0.06;
      var tip = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.042, 7), bTipMat);
      tip.position.y = 0.17;
      bg.add(shaft, tip);
      brushPotGroup.add(bg);
    });
    tag(brushPotGroup, "study_write");

    // C. 朱漆印章印泥方盒（内置青玉/寿山石印章与朱砂印泥）
    var sealBox = new THREE.Group();
    sealBox.position.set(-0.56, deskH, 0.26);
    deskGroup.add(sealBox);
    addBox(sealBox, 0.14, 0.032, 0.1, 0, 0.016, 0, new THREE.MeshStandardMaterial({ color: "#6E2823", roughness: 0.42 }));
    var cinnabar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 12), new THREE.MeshStandardMaterial({ color: "#B8332A", roughness: 0.55 }));
    cinnabar.position.set(0.032, 0.034, 0);
    var seal1 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.046, 0.022), new THREE.MeshStandardMaterial({ color: "#D6E5CE", roughness: 0.28 }));
    seal1.position.set(-0.035, 0.044, -0.015);
    var seal2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.038, 0.02), new THREE.MeshStandardMaterial({ color: "#EAD598", roughness: 0.32 }));
    seal2.position.set(-0.01, 0.04, 0.018);
    sealBox.add(cinnabar, seal1, seal2);

    // D. 可第一视角毛笔写字的 3D 展卷宣纸（实时 CanvasTexture 同步）
    var xuanCanvas = makeCanvas(512, 320);
    var xuanCtx = xuanCanvas ? xuanCanvas.getContext("2d") : null;
    var xuanTex = null;
    if (xuanCanvas && xuanCtx) {
      drawDefaultXuanPaper(xuanCtx, 512, 320);
      xuanTex = new THREE.CanvasTexture(xuanCanvas);
      if (THREE.sRGBEncoding) xuanTex.encoding = THREE.sRGBEncoding;
    }

    var paperGroup = new THREE.Group();
    paperGroup.position.set(0.24, deskH + 0.005, 0.08);
    deskGroup.add(paperGroup);
    var paperMat = new THREE.MeshStandardMaterial({
      color: xuanTex ? "#FFFFFF" : "#F4E8CE",
      map: xuanTex || null,
      roughness: 0.86
    });
    var paperMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.36), paperMat);
    paperMesh.rotation.x = -Math.PI / 2;
    paperGroup.add(paperMesh);
    // 宣纸左右两根木轴卷边
    [-0.29, 0.29].forEach(function (rx) {
      var rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.39, 10), walnutMat);
      rod.rotation.x = Math.PI / 2;
      rod.position.set(rx, 0.014, 0);
      paperGroup.add(rod);
    });
    tag(paperGroup, "study_write");

    function applyCalligraphyDataUrl(dataUrl) {
      if (!dataUrl || !xuanCtx || !xuanTex || typeof Image === "undefined") return;
      var img = new Image();
      img.onload = function () {
        xuanCtx.clearRect(0, 0, 512, 320);
        xuanCtx.drawImage(img, 0, 0, 512, 320);
        xuanTex.needsUpdate = true;
      };
      img.src = dataUrl;
    }

    // 读取上次手写落墨记录
    try {
      if (global.localStorage) {
        var savedScroll = global.localStorage.getItem(CALLIGRAPHY_STORAGE_KEY);
        if (savedScroll) applyCalligraphyDataUrl(savedScroll);
      }
    } catch (_) {}

    /* ------------------------------------------------------------------------
     * 5. 青铜高足烛台 + 内外双层动态摇曳烛火 + 呼吸 PointLight + 吹灭青烟
     * ------------------------------------------------------------------------ */
    var candleGroup = new THREE.Group();
    candleGroup.position.set(0.68, deskH, -0.26);
    deskGroup.add(candleGroup);

    var cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.076, 0.032, 12), bronzeMat);
    cBase.position.y = 0.016;
    var cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.14, 8), bronzeMat);
    cStem.position.y = 0.095;
    var cDish = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.038, 0.022, 12), bronzeMat);
    cDish.position.y = 0.168;
    var wax = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.15, 10), new THREE.MeshStandardMaterial({ color: "#FBF3E2", roughness: 0.52 }));
    wax.position.y = 0.25;
    candleGroup.add(cBase, cStem, cDish, wax);

    var flamePivot = new THREE.Group();
    flamePivot.position.y = 0.335;
    candleGroup.add(flamePivot);

    var outerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.024, 0.078, 8),
      new THREE.MeshBasicMaterial({ color: "#FF922E", transparent: true, opacity: 0.88 })
    );
    outerFlame.position.y = 0.038;
    var innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.012, 0.048, 8),
      new THREE.MeshBasicMaterial({ color: "#FFFBE0" })
    );
    innerFlame.position.y = 0.026;
    flamePivot.add(outerFlame, innerFlame);

    var candleLight = new THREE.PointLight("#FFB14E", 1.15, 5.2, 1.8);
    candleLight.position.set(0, 0.42, 0);
    candleGroup.add(candleLight);

    // 吹灭后的 6 枚轻柔白烟粒子
    var smokeParticles = [];
    var smokeGeo = new THREE.SphereGeometry(0.016, 6, 5);
    for (var sm = 0; sm < 6; sm++) {
      var smMesh = new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: "#ECEAE4", transparent: true, opacity: 0, depthWrite: false }));
      smMesh.position.set(0, 0.34, 0);
      candleGroup.add(smMesh);
      smokeParticles.push({ mesh: smMesh, offset: sm * 0.14 });
    }
    tag(candleGroup, "study_candle");

    var candleOn = true;
    var smokeTimer = 0;

    function setCandleOn(nextOn) {
      candleOn = !!nextOn;
      flamePivot.visible = candleOn;
      candleLight.intensity = candleOn ? 1.15 : 0;
      if (!candleOn) smokeTimer = 2.6;
    }

    /* ------------------------------------------------------------------------
     * 6. 金铜三环观星浑天仪（点击拨动加速旋转星轨）
     * ------------------------------------------------------------------------ */
    var armillary = new THREE.Group();
    armillary.position.set(0.76, deskH + 0.24, 0.14);
    deskGroup.add(armillary);
    var ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.014, 8, 24), goldMat);
    var ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.012, 8, 22), goldMat);
    ring2.rotation.y = Math.PI / 2;
    var ring3 = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.01, 8, 20), goldMat);
    ring3.rotation.x = Math.PI / 3;
    var starCore = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), goldMat);
    var armStand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.085, 0.15, 8), bronzeMat);
    armStand.position.y = -0.175;
    armillary.add(ring1, ring2, ring3, starCore, armStand);
    tag(armillary, "study_armillary");

    var armillaryBoost = 0;

    /* ------------------------------------------------------------------------
     * 7. 第一视角宣纸毛笔写字浮层 & 古籍翻阅浮层
     * ------------------------------------------------------------------------ */
    var calligModal = null;
    function openCalligraphyModal() {
      if (typeof document === "undefined" || !document.body) return;
      ensureStudyModalStyles();
      if (!calligModal) {
        var mask = document.createElement("div");
        mask.className = "study-modal-mask";
        mask.innerHTML = [
          '<div class="study-card">',
          '  <div class="study-head">',
          '    <div><div class="study-title">观星书案 · 提笔挥毫</div><div class="study-sub">行笔缓则墨厚，疾则笔锋轻细，落笔即映于 3D 宣纸</div></div>',
          '    <button type="button" class="study-btn" data-act="close">收笔落案</button>',
          '  </div>',
          '  <div class="study-paper-wrap"><canvas class="study-paper-canvas" width="512" height="320"></canvas></div>',
          '  <div class="study-toolbar">',
          '    <div class="study-group">',
          '      <button type="button" class="study-btn active" data-ink="#1E1B18">浓墨</button>',
          '      <button type="button" class="study-btn" data-ink="#5A534C">淡墨</button>',
          '      <button type="button" class="study-btn" data-ink="#A83228">朱砂</button>',
          '    </div>',
          '    <div class="study-group">',
          '      <button type="button" class="study-btn" data-act="seal">钤王府印</button>',
          '      <button type="button" class="study-btn" data-act="clear">换新宣纸</button>',
          '    </div>',
          '  </div>',
          '</div>'
        ].join("");
        document.body.appendChild(mask);

        var padCanvas = mask.querySelector(".study-paper-canvas");
        var padCtx = padCanvas.getContext("2d");
        var inkColor = "#1E1B18";
        var drawing = false;
        var lastPt = null;
        var lastTs = 0;

        function syncTo3D() {
          if (xuanCtx && xuanTex) {
            xuanCtx.clearRect(0, 0, 512, 320);
            xuanCtx.drawImage(padCanvas, 0, 0, 512, 320);
            xuanTex.needsUpdate = true;
          }
          try {
            if (global.localStorage) {
              global.localStorage.setItem(CALLIGRAPHY_STORAGE_KEY, padCanvas.toDataURL("image/png"));
            }
          } catch (_) {}
        }

        function getPt(ev) {
          var rect = padCanvas.getBoundingClientRect();
          return {
            x: ((ev.clientX - rect.left) / rect.width) * padCanvas.width,
            y: ((ev.clientY - rect.top) / rect.height) * padCanvas.height
          };
        }

        padCanvas.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          drawing = true;
          lastPt = getPt(ev);
          lastTs = Date.now();
          padCtx.fillStyle = inkColor;
          padCtx.beginPath();
          padCtx.arc(lastPt.x, lastPt.y, 4.5, 0, Math.PI * 2);
          padCtx.fill();
        });

        padCanvas.addEventListener("pointermove", function (ev) {
          if (!drawing || !lastPt) return;
          ev.preventDefault();
          var pt = getPt(ev);
          var now = Date.now();
          var dist = Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y);
          var dtMs = Math.max(8, now - lastTs);
          var speed = dist / dtMs;
          // 模拟毛笔提按：行笔慢则粗润，疾则锋细
          var lineW = Math.max(2.2, Math.min(11.5, 10.5 - speed * 3.8));
          padCtx.strokeStyle = inkColor;
          padCtx.lineWidth = lineW;
          padCtx.lineCap = "round";
          padCtx.lineJoin = "round";
          padCtx.beginPath();
          padCtx.moveTo(lastPt.x, lastPt.y);
          padCtx.lineTo(pt.x, pt.y);
          padCtx.stroke();
          lastPt = pt;
          lastTs = now;
        });

        function finishStroke() {
          if (!drawing) return;
          drawing = false;
          lastPt = null;
          syncTo3D();
        }
        padCanvas.addEventListener("pointerup", finishStroke);
        padCanvas.addEventListener("pointercancel", finishStroke);
        padCanvas.addEventListener("pointerleave", finishStroke);

        mask.querySelectorAll("[data-ink]").forEach(function (btn) {
          btn.onclick = function () {
            inkColor = btn.getAttribute("data-ink");
            mask.querySelectorAll("[data-ink]").forEach(function (b) { b.classList.remove("active"); });
            btn.classList.add("active");
          };
        });
        mask.querySelector('[data-act="seal"]').onclick = function () {
          var sx = 44 + Math.random() * 64;
          var sy = 230 + Math.random() * 34;
          padCtx.fillStyle = "rgba(176, 44, 36, 0.88)";
          padCtx.fillRect(sx, sy, 30, 30);
          padCtx.fillStyle = "#F7EEDB";
          padCtx.font = "bold 12px serif";
          padCtx.fillText("广陵", sx + 3, sy + 13);
          padCtx.fillText("王印", sx + 3, sy + 26);
          syncTo3D();
        };
        mask.querySelector('[data-act="clear"]').onclick = function () {
          drawDefaultXuanPaper(padCtx, 512, 320);
          syncTo3D();
        };
        mask.querySelector('[data-act="close"]').onclick = function () {
          syncTo3D();
          mask.classList.remove("show");
        };

        calligModal = {
          mask: mask,
          syncFrom3D: function () {
            if (xuanCanvas) {
              padCtx.clearRect(0, 0, 512, 320);
              padCtx.drawImage(xuanCanvas, 0, 0, 512, 320);
            } else {
              drawDefaultXuanPaper(padCtx, 512, 320);
            }
          }
        };
      }
      calligModal.syncFrom3D();
      calligModal.mask.classList.add("show");
    }

    var bookModal = null;
    function openBookReaderModal(bookRec) {
      if (typeof document === "undefined" || !document.body || !bookRec) return;
      ensureStudyModalStyles();
      if (!bookModal) {
        var mask = document.createElement("div");
        mask.className = "study-modal-mask";
        mask.innerHTML = [
          '<div class="study-card">',
          '  <div class="study-head">',
          '    <div><div class="study-title" id="studyBookTitle"></div><div class="study-sub">已从书架取下置于案头，可轻翻品读</div></div>',
          '    <button type="button" class="study-btn active" data-act="putback">合卷放回书架</button>',
          '  </div>',
          '  <div class="book-page-box">',
          '    <div><div class="book-page-h" id="studyPageH"></div><div class="book-page-p" id="studyPageP"></div></div>',
          '    <div class="book-page-foot"><span id="studyPageNum"></span><span>广陵王府藏书阁</span></div>',
          '  </div>',
          '  <div class="study-toolbar">',
          '    <button type="button" class="study-btn" data-act="prev">上一页</button>',
          '    <button type="button" class="study-btn" data-act="keep">留在案头</button>',
          '    <button type="button" class="study-btn" data-act="next">下一页</button>',
          '  </div>',
          '</div>'
        ].join("");
        document.body.appendChild(mask);

        var curBook = null;
        var curPage = 0;

        function renderPage() {
          if (!curBook) return;
          var pages = curBook.meta.pages;
          var pg = pages[curPage] || pages[0];
          mask.querySelector("#studyBookTitle").textContent = curBook.meta.title;
          mask.querySelector("#studyPageH").textContent = pg.heading;
          mask.querySelector("#studyPageP").textContent = pg.body;
          mask.querySelector("#studyPageNum").textContent = "第 " + (curPage + 1) + " / " + pages.length + " 页";
        }

        mask.querySelector('[data-act="prev"]').onclick = function () {
          if (!curBook) return;
          curPage = (curPage - 1 + curBook.meta.pages.length) % curBook.meta.pages.length;
          renderPage();
        };
        mask.querySelector('[data-act="next"]').onclick = function () {
          if (!curBook) return;
          curPage = (curPage + 1) % curBook.meta.pages.length;
          renderPage();
        };
        mask.querySelector('[data-act="keep"]').onclick = function () {
          mask.classList.remove("show");
        };
        mask.querySelector('[data-act="putback"]').onclick = function () {
          if (curBook) {
            curBook.takenOut = false;
            if (activeBookId === curBook.id) activeBookId = null;
          }
          mask.classList.remove("show");
        };

        bookModal = {
          show: function (rec) {
            curBook = rec;
            curPage = 0;
            renderPage();
            mask.classList.add("show");
          }
        };
      }
      bookModal.show(bookRec);
    }

    /* ------------------------------------------------------------------------
     * 8. 统一交互分发与帧循环
     * ------------------------------------------------------------------------ */
    function takeOrReturnBook(bookId, openUi) {
      var target = null;
      for (var i = 0; i < heroBooks.length; i++) {
        if (heroBooks[i].id === bookId) target = heroBooks[i];
      }
      if (!target) return null;

      if (target.takenOut) {
        // 已在案头：再次点击直接打开翻阅或放回
        if (openUi !== false) openBookReaderModal(target);
        return { takenOut: true, title: target.meta.title, message: "展卷品读" + target.meta.title + "，阅毕可一键放回书架" };
      }

      // 将此前取下的其他书平滑放回书架
      heroBooks.forEach(function (hb) { hb.takenOut = false; });
      target.takenOut = true;
      activeBookId = target.id;
      triggerHaptic(12);
      if (openUi !== false) openBookReaderModal(target);
      return { takenOut: true, title: target.meta.title, message: "自书架取下" + target.meta.title + "置于书案翻阅" };
    }

    function putBackAllBooks() {
      heroBooks.forEach(function (hb) { hb.takenOut = false; });
      activeBookId = null;
    }

    function handleInteract(hit) {
      if (!hit || !hit.object || !hit.object.userData.manorAction) return null;
      var act = hit.object.userData.manorAction;

      if (act === "study_candle") {
        setCandleOn(!candleOn);
        triggerHaptic(12);
        return { action: act, message: candleOn ? "重燃青铜烛台，书阁暖光摇曳" : "轻吹熄灭案头烛火，缕缕清烟散去" };
      }
      if (act === "study_bamboo") {
        bambooOpen = !bambooOpen;
        triggerHaptic(10);
        return { action: act, message: bambooOpen ? "徐徐展卷《广陵星经》竹简，隶书古朴" : "轻卷竹简系好韦编，收于案侧" };
      }
      if (act === "study_grind_ink") {
        grindState.active = true;
        grindState.timer = 0;
        triggerHaptic(14);
        return { action: act, message: "手执徽墨于端溪砚中缓缓研墨，松烟浮香" };
      }
      if (act === "study_write") {
        openCalligraphyModal();
        return { action: act, message: "铺开案头宣纸，可提笔落墨并实时映于书案" };
      }
      if (act === "study_book") {
        var bkRes = takeOrReturnBook(hit.object.userData.bookId, true);
        return bkRes ? { action: act, message: bkRes.message } : null;
      }
      if (act === "study_cushion") {
        var c = cushions[hit.object.userData.cushionIndex];
        if (c) {
          c.velocity += 2.4;
          c.compression = Math.min(0.36, c.compression + 0.22);
          triggerHaptic(14);
          return { action: act, message: "轻按" + c.label + "，棉芯绵软回弹" };
        }
      }
      if (act === "study_armillary") {
        armillaryBoost = 4.2;
        triggerHaptic(10);
        if (CW.StargazeDome && typeof CW.StargazeDome.open === "function") {
          CW.StargazeDome.open();
          return { action: act, message: "推窗仰观广陵夜空，随视线连缀二十八星宿" };
        }
        return { action: act, message: "轻拨金铜浑天仪，三环星轨缓缓旋转" };
      }
      return null;
    }

    function update(t, dt) {
      var step = Math.min(0.05, dt || 0.016);

      // A. 动态摇曳烛火与呼吸灯光
      if (candleOn) {
        var flick = Math.sin(t * 13.5) * 0.08 + Math.sin(t * 21.7) * 0.05;
        flamePivot.scale.set(1 - flick * 0.4, 1 + flick * 1.4, 1 - flick * 0.4);
        flamePivot.rotation.z = Math.sin(t * 9.2) * 0.14;
        flamePivot.rotation.x = Math.cos(t * 7.8) * 0.08;
        candleLight.intensity = 1.12 + flick * 1.1;
      } else if (smokeTimer > 0) {
        smokeTimer = Math.max(0, smokeTimer - step);
        var life = smokeTimer / 2.6;
        for (var sm = 0; sm < smokeParticles.length; sm++) {
          var sp = smokeParticles[sm];
          var prog = ((2.6 - smokeTimer) * 0.55 + sp.offset) % 1;
          sp.mesh.position.y = 0.34 + prog * 0.32;
          sp.mesh.position.x = Math.sin(t * 2.6 + sm) * 0.03 * prog;
          sp.mesh.material.opacity = Math.sin(prog * Math.PI) * 0.32 * life;
        }
      } else {
        for (var sm2 = 0; sm2 < smokeParticles.length; sm2++) {
          smokeParticles[sm2].mesh.material.opacity = 0;
        }
      }

      // B. 立体竹简平滑展卷/卷收
      var targetBm = bambooOpen ? 1.0 : 0.18;
      bambooProgress += (targetBm - bambooProgress) * Math.min(1, step * 7.5);
      flatSlipsPivot.scale.x = bambooProgress;
      rollGroup.position.x = -0.22 + bambooProgress * 0.32;
      rollGroup.rotation.z = -(1 - bambooProgress) * 4.5;

      // C. 端溪砚台椭圆打圈研墨动效
      if (grindState.active) {
        grindState.timer += step;
        if (grindState.timer < grindState.duration) {
          var ang = grindState.timer * 4.4;
          inkStick.position.set(0.015 + Math.cos(ang) * 0.042, 0.068, Math.sin(ang) * 0.026);
          inkStick.rotation.z = Math.sin(ang) * 0.12;
          inkStick.rotation.x = Math.cos(ang) * 0.1;
        } else {
          grindState.active = false;
          inkStick.position.copy(inkStickRest);
          inkStick.rotation.set(0, 0, 1.18);
        }
      }

      // D. 4 册英雄典籍取下/放回原格的平滑飞行动画
      for (var bi = 0; bi < heroBooks.length; bi++) {
        var hb = heroBooks[bi];
        var targetT = hb.takenOut ? 1 : 0;
        if (Math.abs(hb.animT - targetT) > 0.002) {
          hb.animT += (targetT - hb.animT) * Math.min(1, step * 7.5);
          var ease = hb.animT * hb.animT * (3 - 2 * hb.animT);
          hb.group.position.lerpVectors(hb.restPos, hb.deskPos, ease);
          // 飞行中段优雅抬起弧线，避免穿模书架
          hb.group.position.y += Math.sin(ease * Math.PI) * 0.28;
          hb.group.rotation.x = hb.restRot.x + (hb.deskRot.x - hb.restRot.x) * ease;
          hb.group.rotation.y = hb.restRot.y + (hb.deskRot.y - hb.restRot.y) * ease;
          hb.group.rotation.z = hb.restRot.z + (hb.deskRot.z - hb.restRot.z) * ease;
        }
      }

      // E. 案前软垫弹簧回弹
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

      // F. 金铜三环浑天仪星轨旋转
      armillaryBoost = Math.max(0, armillaryBoost - step * 1.4);
      var spinSpd = 0.35 + armillaryBoost;
      ring1.rotation.y += step * spinSpd;
      ring2.rotation.x += step * spinSpd * 0.72;
      ring3.rotation.z += step * spinSpd * 1.15;
    }

    return {
      root: studyRoot,
      interactiveMeshes: interactiveMeshes,
      handleInteract: handleInteract,
      setCandleOn: setCandleOn,
      takeOrReturnBook: takeOrReturnBook,
      putBackAllBooks: putBackAllBooks,
      openCalligraphyModal: openCalligraphyModal,
      update: update,
      getStats: function () {
        return {
          instancedBookCount: bookInst.count,
          collectibleBookCount: heroBooks.length,
          activeBookId: activeBookId,
          candleOn: candleOn,
          candleIntensity: candleLight.intensity,
          bambooOpen: bambooOpen,
          bambooProgress: bambooProgress,
          isGrindingInk: grindState.active,
          inkStickX: inkStick.position.x,
          cushionCount: cushions.length,
          cushion0ScaleY: cushions[0].mesh.scale.y,
          armillaryBoost: armillaryBoost,
          book0PosX: heroBooks[0].group.position.x
        };
      }
    };
  }

  CW.UpperStudy = {
    build: build,
    COLLECTIBLE_BOOKS: COLLECTIBLE_BOOKS
  };
})(typeof window !== "undefined" ? window : globalThis);

