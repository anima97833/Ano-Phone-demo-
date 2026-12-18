/* ============================================================================
 * 像素拼豆工坊 <-> 像素世界 / 像素小屋 双向资产桥接引擎
 * 独立模块化引擎，0 修改 Milvus/app.min.js，0 Emoji
 * 导出：window.PixelBeadWorldBridge (UMD)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(typeof globalThis !== "undefined" ? globalThis : root);
  } else {
    root.PixelBeadWorldBridge = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (global) {
  "use strict";

  var WORLD_STORAGE_KEY = "celadon_pixel_world_v1";
  var HOUSE_STORAGE_KEY = "celadon_pixel_workshop_v1";
  var BEAD_DB_NAME = "milvus_pixel_bead_idb";
  var BEAD_DB_VERSION = 1;
  var BEAD_STORE_NAME = "patterns";
  var STYLE_ID = "milvus-bead-world-bridge-style";

  var WORLD_KINDS = [
    { id: "solid",      label: "实体建筑 / 摆设" },
    { id: "crop",       label: "花木植物" },
    { id: "waterFloat", label: "水面漂浮物" },
    { id: "gate",       label: "拱门廊架（可穿行）" },
    { id: "bridge",     label: "小桥栈道" }
  ];

  var HOUSE_CATEGORIES = [
    { id: "furniture", label: "地面摆设 / 家具" },
    { id: "wall",      label: "后墙挂画" },
    { id: "hat",       label: "角色头饰" },
    { id: "prop",      label: "角色手持道具" }
  ];

  var PROP_BEHAVIORS = [
    { id: "none",    label: "静物观赏（仅记录接触）" },
    { id: "attract", label: "吸引围观（名士驻足赏评）" },
    { id: "heal",    label: "休憩治愈（暖光花瓣）" },
    { id: "strike",  label: "靠近击打（如打人柳）" },
    { id: "bounce",  label: "弹跳惊奇机关" },
    { id: "custom",  label: "自由物性" }
  ];

  function getPalette() {
    return global.PixelBeadPalette || (typeof require === "function" ? require("./pixel_bead_palette.js") : null);
  }

  function hexToRgbLocal(hex) {
    var s = String(hex || "").replace(/^#/, "").trim();
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (s.length !== 6) return null;
    var n = parseInt(s, 16);
    if (!isFinite(n)) return null;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function colorDistSq(a, b) {
    if (!a || !b) return 999999;
    var dr = a.r - b.r;
    var dg = a.g - b.g;
    var db = a.b - b.b;
    return dr * dr + dg * dg + db * db;
  }

  function resolveCellToHex(cell, palette) {
    if (!cell) return null;
    var str = String(cell).trim();
    if (!str) return null;
    if (/^#[0-9a-f]{6}$/i.test(str)) return str.toLowerCase();
    if (palette && typeof palette.resolveColor === "function") {
      var col = palette.resolveColor(str);
      if (col && col.hex) return String(col.hex).toLowerCase();
    }
    if (palette && palette.BY_CODE && palette.BY_CODE[str.toUpperCase()]) {
      return String(palette.BY_CODE[str.toUpperCase()].hex).toLowerCase();
    }
    return null;
  }

  // ===================== 1. 边缘泛洪智能去白底 + 自动裁剪 + 众数重采样 =====================
  function stripEdgeBackground(hexGrid, w, h) {
    var out = hexGrid.slice();
    var corners = [
      out[0],
      out[w - 1],
      out[(h - 1) * w],
      out[h * w - 1]
    ].filter(Boolean);
    if (!corners.length) return out;

    // 统计四角中最常见的高亮底色（防止误抠深色边框）
    var freq = {};
    var bestHex = null;
    var bestCnt = 0;
    for (var i = 0; i < corners.length; i++) {
      var c = corners[i];
      freq[c] = (freq[c] || 0) + 1;
      if (freq[c] > bestCnt) {
        bestCnt = freq[c];
        bestHex = c;
      }
    }
    if (!bestHex || bestCnt < 2) return out;
    var bgRgb = hexToRgbLocal(bestHex);
    if (!bgRgb) return out;
    var lum = 0.299 * bgRgb.r + 0.587 * bgRgb.g + 0.114 * bgRgb.b;
    if (lum < 215) return out; // 仅自动抠除浅白/米白外底，保护深色实体

    var visited = new Uint8Array(w * h);
    var queue = [];
    var tryPush = function (x, y) {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      var idx = y * w + x;
      if (visited[idx]) return;
      var hVal = out[idx];
      if (!hVal) {
        visited[idx] = 1;
        queue.push(idx);
        return;
      }
      var rgb = hexToRgbLocal(hVal);
      if (rgb && colorDistSq(rgb, bgRgb) <= 28 * 28) {
        visited[idx] = 1;
        out[idx] = null;
        queue.push(idx);
      }
    };

    for (var bx = 0; bx < w; bx++) {
      tryPush(bx, 0);
      tryPush(bx, h - 1);
    }
    for (var by = 0; by < h; by++) {
      tryPush(0, by);
      tryPush(w - 1, by);
    }

    var head = 0;
    while (head < queue.length) {
      var cur = queue[head++];
      var cx = cur % w;
      var cy = Math.floor(cur / w);
      tryPush(cx + 1, cy);
      tryPush(cx - 1, cy);
      tryPush(cx, cy + 1);
      tryPush(cx, cy - 1);
    }
    return out;
  }

  function beadGridToHexPixels(grid, targetSize, opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    var ts = targetSize === 32 ? 32 : 16;
    var out = new Array(ts * ts).fill(null);
    if (!grid || !Array.isArray(grid.cells) || !grid.width || !grid.height) return out;

    var w = Number(grid.width);
    var h = Number(grid.height);
    var palette = getPalette();

    var hexArr = new Array(w * h);
    for (var i = 0; i < w * h; i++) {
      hexArr[i] = resolveCellToHex(grid.cells[i], palette);
    }

    if (o.removeEdgeBg !== false) {
      hexArr = stripEdgeBackground(hexArr, w, h);
    }

    // 紧致包围盒裁剪（去掉四周纯透明留白，让主体饱满呈现）
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (hexArr[y * w + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return out;

    var useTrim = o.autoTrim !== false;
    var sx0 = useTrim ? minX : 0;
    var sy0 = useTrim ? minY : 0;
    var sw = useTrim ? (maxX - minX + 1) : w;
    var sh = useTrim ? (maxY - minY + 1) : h;

    // 居中保持纵横比（contain）+ 区块众数保真采样（无模糊脏色）
    var span = Math.max(sw, sh);
    var scale = ts / span;
    var drawW = Math.max(1, Math.round(sw * scale));
    var drawH = Math.max(1, Math.round(sh * scale));
    var padX = Math.floor((ts - drawW) / 2);
    var padY = Math.floor((ts - drawH) / 2);

    for (var ty = 0; ty < drawH; ty++) {
      var srcY0 = sy0 + Math.floor((ty * sh) / drawH);
      var srcY1 = Math.max(srcY0 + 1, sy0 + Math.floor(((ty + 1) * sh) / drawH));
      for (var tx = 0; tx < drawW; tx++) {
        var srcX0 = sx0 + Math.floor((tx * sw) / drawW);
        var srcX1 = Math.max(srcX0 + 1, sx0 + Math.floor(((tx + 1) * sw) / drawW));

        var counts = {};
        var winner = null;
        var winnerCnt = 0;
        var totalBlk = 0;
        var nonNullBlk = 0;

        for (var ry = srcY0; ry < srcY1 && ry < h; ry++) {
          for (var rx = srcX0; rx < srcX1 && rx < w; rx++) {
            totalBlk++;
            var val = hexArr[ry * w + rx];
            if (!val) continue;
            nonNullBlk++;
            counts[val] = (counts[val] || 0) + 1;
            if (counts[val] > winnerCnt) {
              winnerCnt = counts[val];
              winner = val;
            }
          }
        }
        // 当区块中超过 35% 为有效像素时保留主色，防止细线条在降采样时断裂
        if (winner && nonNullBlk / Math.max(1, totalBlk) >= 0.35) {
          out[(padY + ty) * ts + (padX + tx)] = winner;
        }
      }
    }
    return out;
  }

  // ===================== 2. 反向：Hex 像素画 -> MARD 221 拼豆网格 =====================
  function hexPixelsToBeadGrid(pixels, size) {
    var arr = Array.isArray(pixels) ? pixels : [];
    var s = Number(size) || Math.round(Math.sqrt(arr.length)) || 16;
    var palette = getPalette();
    var cells = new Array(s * s).fill(null);
    var cache = {};
    var colorSet = {};
    var totalBeads = 0;

    for (var i = 0; i < s * s && i < arr.length; i++) {
      var hex = arr[i];
      if (!hex) continue;
      var key = String(hex).toLowerCase();
      if (!cache[key]) {
        var rgb = hexToRgbLocal(key);
        if (rgb && palette && typeof palette.matchNearestRgb === "function") {
          var matched = palette.matchNearestRgb(rgb.r, rgb.g, rgb.b);
          cache[key] = (matched && matched.color && matched.color.code) ? matched.color.code : "H01";
        } else {
          cache[key] = "H01";
        }
      }
      cells[i] = cache[key];
      colorSet[cache[key]] = true;
      totalBeads++;
    }

    return {
      grid: { width: s, height: s, cells: cells },
      colorCount: Object.keys(colorSet).length,
      totalBeads: totalBeads
    };
  }

  // ===================== 3. 正向投递至像素世界 / 像素小屋存档 =====================
  function buildBeadPropsMeta(doc, stats, opts) {
    var title = String((opts && opts.customTitle) || (doc && doc.title) || "拼豆造物").trim().slice(0, 20);
    var author = String((doc && doc.author) || "拼豆工坊").trim();
    var note = String((doc && doc.note) || "").trim();
    var descParts = [
      "由「" + author + "」在像素拼豆工坊以 " + (stats.colorCount || 1) + " 色、" + (stats.totalBeads || 1) + " 颗 MARD 221 拼豆设计而成。"
    ];
    if (note) descParts.push(note.slice(0, 110));
    return {
      title: title,
      description: descParts.join(" "),
      behavior: String((opts && opts.behavior) || "attract"),
      radius: 34,
      cooldownMs: 6000,
      customBubble: ""
    };
  }

  function deliverBeadDocToTarget(doc, opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    var target = o.target === "house" ? "house" : "world";
    var targetSize = o.targetSize === 32 ? 32 : 16;
    if (!doc || !doc.grid) return { ok: false, error: "拼豆图纸为空" };

    var pixels = beadGridToHexPixels(doc.grid, targetSize, {
      removeEdgeBg: o.removeEdgeBg !== false,
      autoTrim: o.autoTrim !== false
    });
    if (!pixels.some(Boolean)) return { ok: false, error: "转换后画面为空，请关闭去白底重试" };

    var nonNull = 0;
    var cMap = {};
    for (var i = 0; i < pixels.length; i++) {
      if (pixels[i]) { nonNull++; cMap[pixels[i]] = true; }
    }
    var stats = {
      colorCount: o.colorCount || Object.keys(cMap).length,
      totalBeads: o.totalBeads || nonNull
    };

    var title = String(o.customTitle || doc.title || "拼豆造物").trim().slice(0, 20) || "拼豆造物";
    var attachProps = o.attachProps !== false;
    var propsObj = attachProps ? buildBeadPropsMeta(doc, stats, o) : undefined;
    var id = "bead_" + Date.now();
    var storageKey = target === "house" ? HOUSE_STORAGE_KEY : WORLD_STORAGE_KEY;

    var itemRecord = target === "house"
      ? {
          id: id,
          name: title,
          category: String(o.houseCategory || "furniture"),
          pixels: pixels,
          frames: [pixels],
          fps: 4,
          source: "pixel_bead",
          props: propsObj
        }
      : {
          id: id,
          name: title,
          category: "building",
          kind: String(o.worldKind || "solid"),
          pixels: pixels,
          source: "pixel_bead",
          props: propsObj
        };

    try {
      var raw = global.localStorage && global.localStorage.getItem(storageKey);
      var st = raw ? JSON.parse(raw) : {};
      if (!st || typeof st !== "object") st = {};
      if (!Array.isArray(st.customItems)) st.customItems = [];
      st.customItems.unshift(itemRecord);
      global.localStorage.setItem(storageKey, JSON.stringify(st));
    } catch (e) {
      return { ok: false, error: "存档写入失败（可能超出存储上限）：" + ((e && e.message) || "") };
    }

    // 热通知可能已打开的像素世界 / 像素小屋 iframe
    try {
      if (typeof document !== "undefined") {
        var iframes = document.querySelectorAll("iframe");
        for (var k = 0; k < iframes.length; k++) {
          try {
            if (iframes[k].contentWindow) {
              iframes[k].contentWindow.postMessage({
                type: "milvus:reloadCustomItems",
                target: target,
                item: itemRecord
              }, "*");
            }
          } catch (_) {}
        }
      }
    } catch (_) {}

    return { ok: true, target: target, item: itemRecord };
  }

  // ===================== 4. 反向写入拼豆工坊 IndexedDB =====================
  function renderGridThumbDataUrl(grid) {
    try {
      if (typeof document === "undefined" || !grid || !grid.width || !grid.height) return "";
      var palette = getPalette();
      var scale = grid.width <= 16 ? 6 : 4;
      var cvs = document.createElement("canvas");
      cvs.width = grid.width * scale;
      cvs.height = grid.height * scale;
      var ctx = cvs.getContext("2d");
      if (!ctx) return "";
      ctx.fillStyle = "#F5EFE4";
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      for (var y = 0; y < grid.height; y++) {
        for (var x = 0; x < grid.width; x++) {
          var hex = resolveCellToHex(grid.cells[y * grid.width + x], palette);
          if (hex) {
            ctx.fillStyle = hex;
            ctx.fillRect(x * scale, y * scale, scale, scale);
          }
        }
      }
      return cvs.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  function importWorldPixelsToBeadDB(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var converted = hexPixelsToBeadGrid(p.pixels, p.size);
    if (!converted.totalBeads) {
      return Promise.resolve({ ok: false, error: "当前画布为空，无法转为拼豆图纸" });
    }
    var record = {
      id: "pb_world_" + Date.now(),
      title: String(p.title || "像素世界手绘").trim().slice(0, 24),
      author: String(p.author || "像素世界").trim(),
      note: String(p.note || ("由像素世界/小屋手绘转换而来（" + converted.colorCount + " 色 / " + converted.totalBeads + " 颗 MARD 221 拼豆）。")),
      grid: converted.grid,
      thumbUrl: renderGridThumbDataUrl(converted.grid),
      updatedAt: Date.now()
    };

    if (!global.indexedDB) {
      return Promise.resolve({ ok: true, record: record, stats: converted, persisted: false });
    }

    return new Promise(function (resolve) {
      try {
        var req = global.indexedDB.open(BEAD_DB_NAME, BEAD_DB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(BEAD_STORE_NAME)) {
            db.createObjectStore(BEAD_STORE_NAME, { keyPath: "id" });
          }
        };
        req.onsuccess = function () {
          try {
            var db = req.result;
            var tx = db.transaction(BEAD_STORE_NAME, "readwrite");
            tx.objectStore(BEAD_STORE_NAME).put(record);
            tx.oncomplete = function () {
              db.close();
              resolve({ ok: true, record: record, stats: converted, persisted: true });
            };
            tx.onerror = function () {
              db.close();
              resolve({ ok: false, error: "写入拼豆图纸库失败" });
            };
          } catch (err) {
            resolve({ ok: false, error: (err && err.message) || "事务异常" });
          }
        };
        req.onerror = function () {
          resolve({ ok: false, error: "无法打开拼豆图纸库 IndexedDB" });
        };
      } catch (e) {
        resolve({ ok: false, error: (e && e.message) || "IndexedDB 异常" });
      }
    });
  }

  // ===================== 5. 拼豆工坊侧「送入像素世界 / 小屋」可视化弹窗 =====================
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".pbwb-mask { position:fixed;inset:0;z-index:100350;background:rgba(20,16,14,0.58);display:flex;align-items:center;justify-content:center;padding:14px; }",
      ".pbwb-card { width:100%;max-width:360px;max-height:86vh;overflow-y:auto;background:#FBF7F0;color:#2E2822;border:2px solid #8A745E;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,0.3);padding:14px 15px;font-family:'Noto Serif SC','Songti SC',serif; }",
      ".pbwb-hd { display:flex;align-items:center;justify-content:space-between;padding-bottom:9px;margin-bottom:10px;border-bottom:1px dashed rgba(138,116,94,0.35);font-size:14px;font-weight:700; }",
      ".pbwb-close { width:26px;height:26px;border-radius:7px;border:1px solid rgba(138,116,94,0.4);background:#F2E9DB;color:#3B2E24;font-weight:700;cursor:pointer; }",
      ".pbwb-preview-row { display:flex;align-items:center;gap:12px;background:#F3ECE0;border:1px solid rgba(138,116,94,0.3);border-radius:10px;padding:10px;margin-bottom:10px; }",
      ".pbwb-canvas { width:64px;height:64px;flex-shrink:0;image-rendering:pixelated;border:1.5px solid #8A745E;border-radius:6px;background:repeating-conic-gradient(#efe7da 0 25%,#e2d6c3 0 50%) 0 0/12px 12px; }",
      ".pbwb-field { margin-bottom:9px; }",
      ".pbwb-lbl { display:block;font-size:11.5px;font-weight:700;color:#5C4B3B;margin-bottom:4px; }",
      ".pbwb-input,.pbwb-select { width:100%;box-sizing:border-box;border:1.5px solid #B59F85;border-radius:8px;background:#FFFDF9;color:#2E2822;font-size:12px;padding:6px 8px;outline:none; }",
      ".pbwb-pills { display:flex;gap:6px;flex-wrap:wrap; }",
      ".pbwb-pill { flex:1;padding:6px 8px;border-radius:8px;border:1.5px solid #B59F85;background:#FFFDF9;color:#4D3D2F;font-size:11.5px;font-weight:700;cursor:pointer;text-align:center; }",
      ".pbwb-pill.active { background:#4E7668;border-color:#35564B;color:#FFFDF9; }",
      ".pbwb-check { display:flex;align-items:center;gap:6px;font-size:11.5px;color:#4D3D2F;margin-bottom:6px;cursor:pointer; }",
      ".pbwb-ft { display:flex;gap:8px;justify-content:flex-end;margin-top:12px; }",
      ".pbwb-btn { padding:7px 13px;border-radius:9px;border:1.5px solid #8A745E;background:#F2E9DB;color:#2E2822;font-size:12px;font-weight:700;cursor:pointer; }",
      ".pbwb-btn.primary { background:#4E7668;border-color:#35564B;color:#FFFDF9; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function openDeliverModal(doc, opts) {
    if (typeof document === "undefined" || !doc || !doc.grid) return;
    ensureStyles();
    var o = opts && typeof opts === "object" ? opts : {};
    var state = {
      target: "world",
      targetSize: doc.grid.width > 20 ? 32 : 16,
      worldKind: "solid",
      houseCategory: "furniture",
      removeEdgeBg: true,
      attachProps: true,
      behavior: "attract",
      customTitle: String(doc.title || "拼豆造物").slice(0, 20)
    };

    var mask = document.createElement("div");
    mask.className = "pbwb-mask";
    var card = document.createElement("div");
    card.className = "pbwb-card";
    card.innerHTML = [
      '<div class="pbwb-hd"><span>送入像素世界 / 像素小屋</span><button type="button" class="pbwb-close" data-act="close">X</button></div>',
      '<div class="pbwb-preview-row">',
      '  <canvas class="pbwb-canvas" width="64" height="64" data-role="cvs"></canvas>',
      '  <div style="font-size:11.5px;line-height:1.55;color:#5C4B3B;">',
      '    <div style="font-weight:700;color:#2E2822;" data-role="pinfo">实时像素化预览</div>',
      '    <div>支持自动去白底与保真裁剪，直接进入营造图鉴或小屋摆设库。</div>',
      "  </div>",
      "</div>",
      '<div class="pbwb-field"><span class="pbwb-lbl">1. 投递目标</span><div class="pbwb-pills" data-role="targets">',
      '  <button type="button" class="pbwb-pill active" data-t="world">像素世界（室外）</button>',
      '  <button type="button" class="pbwb-pill" data-t="house">像素小屋（室内）</button>',
      "</div></div>",
      '<div class="pbwb-field"><span class="pbwb-lbl">2. 采样精度</span><div class="pbwb-pills" data-role="sizes">',
      '  <button type="button" class="pbwb-pill" data-sz="16">16×16 精简</button>',
      '  <button type="button" class="pbwb-pill" data-sz="32">32×32 高清</button>',
      "</div></div>",
      '<div class="pbwb-field"><label class="pbwb-lbl">3. 物件名称</label><input type="text" class="pbwb-input" data-role="title" maxlength="20" /></div>',
      '<div class="pbwb-field"><label class="pbwb-lbl" data-role="catlbl">4. 生态分类</label><select class="pbwb-select" data-role="catsel"></select></div>',
      '<label class="pbwb-check"><input type="checkbox" data-role="rmbg" checked /> 智能抠除周边白底（落草地/地板无白框）</label>',
      '<label class="pbwb-check"><input type="checkbox" data-role="props" checked /> 继承拼豆创作者与配方为物性（名士靠近可互动）</label>',
      '<div class="pbwb-field" data-role="bhwrap"><label class="pbwb-lbl">靠近行为预设</label><select class="pbwb-select" data-role="bhsel"></select></div>',
      '<div class="pbwb-ft">',
      '  <button type="button" class="pbwb-btn" data-act="close">取消</button>',
      '  <button type="button" class="pbwb-btn primary" data-act="deliver">确认送入</button>',
      "</div>"
    ].join("");
    mask.appendChild(card);

    var cvs = card.querySelector("[data-role='cvs']");
    var pinfo = card.querySelector("[data-role='pinfo']");
    var titleIn = card.querySelector("[data-role='title']");
    var catLbl = card.querySelector("[data-role='catlbl']");
    var catSel = card.querySelector("[data-role='catsel']");
    var rmBgChk = card.querySelector("[data-role='rmbg']");
    var propsChk = card.querySelector("[data-role='props']");
    var bhWrap = card.querySelector("[data-role='bhwrap']");
    var bhSel = card.querySelector("[data-role='bhsel']");

    titleIn.value = state.customTitle;
    PROP_BEHAVIORS.forEach(function (b) {
      var opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.label;
      if (b.id === state.behavior) opt.selected = true;
      bhSel.appendChild(opt);
    });

    function syncCategorySelect() {
      catSel.innerHTML = "";
      var list = state.target === "house" ? HOUSE_CATEGORIES : WORLD_KINDS;
      catLbl.textContent = state.target === "house" ? "4. 小屋用途分类" : "4. 街区生态分类";
      var cur = state.target === "house" ? state.houseCategory : state.worldKind;
      list.forEach(function (it) {
        var opt = document.createElement("option");
        opt.value = it.id;
        opt.textContent = it.label;
        if (it.id === cur) opt.selected = true;
        catSel.appendChild(opt);
      });
    }

    function syncSizePills() {
      card.querySelectorAll("[data-sz]").forEach(function (b) {
        b.classList.toggle("active", Number(b.getAttribute("data-sz")) === state.targetSize);
      });
    }

    function drawPreview() {
      var px = beadGridToHexPixels(doc.grid, state.targetSize, { removeEdgeBg: state.removeEdgeBg, autoTrim: true });
      var ctx = cvs.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, 64, 64);
      var cell = 64 / state.targetSize;
      var nonNull = 0;
      for (var y = 0; y < state.targetSize; y++) {
        for (var x = 0; x < state.targetSize; x++) {
          var col = px[y * state.targetSize + x];
          if (col) {
            nonNull++;
            ctx.fillStyle = col;
            ctx.fillRect(x * cell, y * cell, cell + 0.25, cell + 0.25);
          }
        }
      }
      pinfo.textContent = state.targetSize + "×" + state.targetSize + " 预览（有效像素 " + nonNull + " 格）";
    }

    syncCategorySelect();
    syncSizePills();
    drawPreview();

    card.addEventListener("click", function (ev) {
      var tBtn = ev.target.closest("[data-t]");
      if (tBtn) {
        state.target = tBtn.getAttribute("data-t");
        card.querySelectorAll("[data-t]").forEach(function (b) { b.classList.toggle("active", b === tBtn); });
        syncCategorySelect();
        return;
      }
      var sBtn = ev.target.closest("[data-sz]");
      if (sBtn) {
        state.targetSize = Number(sBtn.getAttribute("data-sz")) || 16;
        syncSizePills();
        drawPreview();
        return;
      }
      if (ev.target.closest("[data-act='close']")) {
        mask.remove();
        return;
      }
      if (ev.target.closest("[data-act='deliver']")) {
        state.customTitle = titleIn.value.trim() || doc.title || "拼豆造物";
        var res = deliverBeadDocToTarget(doc, {
          target: state.target,
          targetSize: state.targetSize,
          worldKind: state.worldKind,
          houseCategory: state.houseCategory,
          removeEdgeBg: state.removeEdgeBg,
          attachProps: state.attachProps,
          behavior: state.behavior,
          customTitle: state.customTitle,
          colorCount: o.colorCount,
          totalBeads: o.totalBeads
        });
        mask.remove();
        if (typeof o.onDone === "function") o.onDone(res);
      }
    });

    catSel.addEventListener("change", function () {
      if (state.target === "house") state.houseCategory = catSel.value;
      else state.worldKind = catSel.value;
    });
    bhSel.addEventListener("change", function () { state.behavior = bhSel.value; });
    rmBgChk.addEventListener("change", function () { state.removeEdgeBg = rmBgChk.checked; drawPreview(); });
    propsChk.addEventListener("change", function () {
      state.attachProps = propsChk.checked;
      bhWrap.style.display = state.attachProps ? "block" : "none";
    });
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    document.body.appendChild(mask);
  }

  return {
    WORLD_STORAGE_KEY: WORLD_STORAGE_KEY,
    HOUSE_STORAGE_KEY: HOUSE_STORAGE_KEY,
    beadGridToHexPixels: beadGridToHexPixels,
    hexPixelsToBeadGrid: hexPixelsToBeadGrid,
    deliverBeadDocToTarget: deliverBeadDocToTarget,
    importWorldPixelsToBeadDB: importWorldPixelsToBeadDB,
    openDeliverModal: openDeliverModal
  };
});

