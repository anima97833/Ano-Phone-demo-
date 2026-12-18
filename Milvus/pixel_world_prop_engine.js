/* ============================================================================
 * 像素世界 · 万物赋性、实时行为触发与像素风接触状态面板引擎
 * 独立模块化引擎（Iframe 侧），0 修改 Milvus/app.min.js，0 Emoji
 * 导出：window.PixelWorldPropEngine (UMD)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(typeof globalThis !== "undefined" ? globalThis : root);
  } else {
    root.PixelWorldPropEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (global) {
  "use strict";

  var STYLE_ID = "milvus-pixel-prop-engine-style";
  var CACHE_STORAGE_KEY = "milvus_pixel_prop_encounter_cache_v1";
  var MAX_ENCOUNTERS_PER_PLACED = 30;
  var DEFAULT_RADIUS = 34;
  var DEFAULT_COOLDOWN_MS = 6000;

  var BEHAVIORS = [
    { id: "none",    label: "静物观赏", short: "观赏", desc: "靠近仅记录驻足观察，不触发强制物理动作" },
    { id: "strike",  label: "靠近击打", short: "击打", desc: "如打人柳：有人靠近即挥击抖动、击退并弹出惊呼" },
    { id: "heal",    label: "休憩治愈", short: "治愈", desc: "如灵泉茶炉：靠近冒出暖光花瓣微粒并惬意感叹" },
    { id: "attract", label: "吸引围观", short: "围观", desc: "路过名士更容易停步朝向它端详并冒泡" },
    { id: "bounce",  label: "弹跳惊奇", short: "弹跳", desc: "如机关踏板：靠近触发原地蹦跳旋转与惊奇微粒" },
    { id: "custom",  label: "自由物性", short: "自由", desc: "完全按自然语言设定触发驻足、微粒与自定义短气泡" }
  ];

  var DEFAULT_STAGES = [
    "初遇试探",
    "正面触发",
    "再次路过",
    "熟稔相处"
  ];

  // 运行时冷却表与待回包请求表
  var cooldownMap = {};
  var pendingRequests = {};
  var reqSeq = 1;

  // ===================== 1. 数据规范化与双层属性合并 =====================
  function clampNum(v, min, max, fb) {
    var n = Number(v);
    if (!isFinite(n)) return fb;
    return Math.max(min, Math.min(max, n));
  }

  function sanitizeProps(raw, fallbackTitle) {
    if (!raw || typeof raw !== "object") return null;
    var title = String(raw.title || fallbackTitle || "").trim();
    var description = String(raw.description || "").trim();
    var behavior = String(raw.behavior || "none").trim();
    if (!BEHAVIORS.some(function (b) { return b.id === behavior; })) {
      behavior = "none";
    }
    var radius = Math.round(clampNum(raw.radius, 20, 64, DEFAULT_RADIUS));
    var cooldownMs = Math.round(clampNum(raw.cooldownMs, 2000, 30000, DEFAULT_COOLDOWN_MS));
    var customBubble = String(raw.customBubble || "").trim().slice(0, 36);
    if (!title && !description && behavior === "none" && !customBubble) return null;
    return {
      title: title || String(fallbackTitle || "无名造物"),
      description: description,
      behavior: behavior,
      radius: radius,
      cooldownMs: cooldownMs,
      customBubble: customBubble
    };
  }

  function resolveEffectiveProps(placed, spriteItem) {
    var fallbackName = (spriteItem && spriteItem.name) || "街区建筑";
    var instProps = placed && placed.props ? sanitizeProps(placed.props, fallbackName) : null;
    if (instProps) return instProps;
    var itemProps = spriteItem && spriteItem.props ? sanitizeProps(spriteItem.props, fallbackName) : null;
    if (itemProps) return itemProps;
    return null;
  }

  function getBehaviorMeta(behaviorId) {
    for (var i = 0; i < BEHAVIORS.length; i++) {
      if (BEHAVIORS[i].id === behaviorId) return BEHAVIORS[i];
    }
    return BEHAVIORS[0];
  }

  // ===================== 2. 本地 AI 接触报告缓存 =====================
  function loadCacheMap() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(CACHE_STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveCacheMap(map) {
    try {
      if (!global.localStorage) return;
      var keys = Object.keys(map);
      if (keys.length > 80) {
        keys.sort(function (a, b) {
          return ((map[a] && map[a].cachedAt) || 0) - ((map[b] && map[b].cachedAt) || 0);
        });
        for (var i = 0; i < keys.length - 80; i++) {
          delete map[keys[i]];
        }
      }
      global.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function makeCacheKey(placedUid, dateStr, propSig) {
    return [String(placedUid || ""), String(dateStr || ""), String(propSig || "")].join("::");
  }

  function getCachedReport(key) {
    var map = loadCacheMap();
    return map[key] || null;
  }

  function setCachedReport(key, report) {
    if (!key || !report) return;
    var map = loadCacheMap();
    map[key] = Object.assign({}, report, { cachedAt: Date.now() });
    saveCacheMap(map);
  }

  // ===================== 3. 接触阶段日志记录 =====================
  function recordEncounter(placed, info) {
    if (!placed || typeof placed !== "object") return null;
    if (!Array.isArray(placed.encounters)) placed.encounters = [];
    var actorKey = String(info.charId || info.actorType || "actor");
    var prevCount = 0;
    for (var i = 0; i < placed.encounters.length; i++) {
      var e = placed.encounters[i];
      if (e && String(e.charId || e.actorType || "") === actorKey) prevCount++;
    }
    var nth = prevCount + 1;
    var actionTag = info.behavior === "strike"
      ? "触发击打"
      : info.behavior === "heal"
      ? "沐光休憩"
      : info.behavior === "bounce"
      ? "触动机关"
      : info.behavior === "attract"
      ? "驻足端详"
      : "近前接触";
    var stage = info.stage || ("第" + nth + "次接触 · " + actionTag);
    var rec = {
      id: "enc_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      timestamp: Date.now(),
      timeLabel: String(info.timeLabel || "晨"),
      actorType: info.actorType || "npc",
      charId: info.charId != null ? String(info.charId) : "",
      actorName: String(info.actorName || "游人"),
      behavior: String(info.behavior || "none"),
      stage: stage,
      summary: String(info.summary || "")
    };
    placed.encounters.unshift(rec);
    if (placed.encounters.length > MAX_ENCOUNTERS_PER_PLACED) {
      placed.encounters.length = MAX_ENCOUNTERS_PER_PLACED;
    }
    return rec;
  }

  // ===================== 4. 实时靠近行为触发器（如打人柳击打） =====================
  function pickTriggerBubble(props, actorName) {
    if (props.customBubble) return props.customBubble;
    var title = props.title || "此物";
    if (props.behavior === "strike") {
      return "哎哟！这「" + title + "」竟会出手打人！";
    }
    if (props.behavior === "heal") {
      return "靠在「" + title + "」旁，顿觉神清气爽。";
    }
    if (props.behavior === "bounce") {
      return "咦？「" + title + "」里藏着弹簧机关！";
    }
    if (props.behavior === "attract") {
      return "这「" + title + "」颇有意思，容我细看一番。";
    }
    return actorName ? ("原是「" + title + "」，果真别具匠心。") : ("细观「" + title + "」。");
  }

  function triggerBehaviorOnActor(app, placed, props, actor, actorType, nowMs) {
    var sz = 16 * (placed.scale || 1);
    var cx = placed.x + sz * 0.5;
    var cy = placed.y + sz * 0.5;
    var dx = actor.x - cx;
    var dy = actor.y - cy;
    var dist = Math.hypot(dx, dy) || 1;
    var nx = dx / dist;
    var ny = dy / dist;
    var bh = props.behavior || "none";
    var bubble = pickTriggerBubble(props, actor.name);

    // 物体本身触发动画抖动标记（渲染层可读取 placed._shakeUntil）
    if (bh === "strike" || bh === "bounce") {
      placed._shakeUntil = nowMs + 520;
    }

    if (bh === "strike") {
      var pushDist = 16;
      var tx = actor.x + nx * pushDist;
      var ty = actor.y + ny * pushDist;
      if (typeof app.isWalkable !== "function" || app.isWalkable(tx, ty)) {
        actor.x = tx;
        actor.y = ty;
        actor.tx = tx;
        actor.ty = ty;
      }
      actor.jumpV = 2.9;
      if (typeof app.spawnPluginFx === "function") {
        app.spawnPluginFx(cx, cy, "sparkle", 6);
        app.spawnPluginFx(actor.x, actor.y, "petals", 4);
      }
      if (app.sfx && typeof app.sfx.click === "function") {
        try { app.sfx.click(); } catch (_) {}
      }
    } else if (bh === "heal") {
      if (actorType === "npc") actor.wait = Math.max(actor.wait || 0, 120);
      if (typeof app.spawnPluginFx === "function") {
        app.spawnPluginFx(actor.x, actor.y, "hearts", 5);
      }
    } else if (bh === "bounce") {
      actor.jumpV = 3.2;
      actor.spinTicks = 16;
      if (typeof app.spawnPluginFx === "function") {
        app.spawnPluginFx(actor.x, actor.y, "notes", 5);
      }
    } else if (bh === "attract") {
      if (actorType === "npc") {
        actor.wait = Math.max(actor.wait || 0, 150);
        actor.tx = actor.x;
        actor.ty = actor.y;
      }
      if (typeof app.spawnPluginFx === "function") {
        app.spawnPluginFx(cx, cy, "sparkle", 3);
      }
    } else if (bh === "custom") {
      if (actorType === "npc") actor.wait = Math.max(actor.wait || 0, 90);
      if (typeof app.spawnPluginFx === "function") {
        app.spawnPluginFx(cx, cy, "sparkle", 4);
      }
    }

    // 头顶像素气泡提示（NPC 与玩家）
    if (actorType === "npc") {
      actor.bubbleThinking = false;
      actor.bubbleText = bubble;
      actor.bubbleUntil = nowMs + 4200;
    } else if (typeof app.say === "function" && bh !== "none") {
      app.say(props.title || "物性触发", bubble);
    }

    var timeLabel = "晨";
    try {
      var tEl = typeof document !== "undefined" && document.getElementById("btn-time");
      var wEl = typeof document !== "undefined" && document.getElementById("btn-weather");
      var clean = function (el) {
        return ((el && el.textContent) || "").replace(/[\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF]+/g, "").trim();
      };
      var t = clean(tEl);
      var w = clean(wEl);
      if (t || w) timeLabel = [t, w].filter(Boolean).join(" · ");
    } catch (_) {}

    var rec = recordEncounter(placed, {
      timeLabel: timeLabel,
      actorType: actorType,
      charId: actorType === "npc" ? (actor.charId || actor.name) : "player",
      actorName: actorType === "npc" ? (actor.name || "游人") : "我",
      behavior: bh,
      summary: bubble
    });

    if (typeof app.saveState === "function") {
      try { app.saveState(); } catch (_) {}
    }
    return rec;
  }

  function stepProximityTriggers(app, nowMs) {
    if (!app || !app.state) return 0;
    var placedList = Array.isArray(app.state.placed) ? app.state.placed : [];
    var now = nowMs || Date.now();
    var spMap = typeof app.getAllSpritesMap === "function" ? app.getAllSpritesMap() : {};
    var triggeredCount = 0;

    var actors = [];
    if (app.player) {
      actors.push({ type: "player", key: "player", actor: app.player });
    }
    if (Array.isArray(app.npcs)) {
      for (var i = 0; i < app.npcs.length; i++) {
        var npc = app.npcs[i];
        if (npc) actors.push({ type: "npc", key: "npc_" + (npc.charId || npc.name || i), actor: npc });
      }
    }

    for (var pIdx = 0; pIdx < placedList.length; pIdx++) {
      var pl = placedList[pIdx];
      if (!pl) continue;
      var sp = spMap[pl.itemId];
      var props = resolveEffectiveProps(pl, sp);
      if (!props) continue;

      var sz = 16 * (pl.scale || 1);
      var cx = pl.x + sz * 0.5;
      var cy = pl.y + sz * 0.5;
      var radius = props.radius || DEFAULT_RADIUS;
      var cd = props.cooldownMs || DEFAULT_COOLDOWN_MS;

      for (var aIdx = 0; aIdx < actors.length; aIdx++) {
        var item = actors[aIdx];
        var ac = item.actor;
        var dist = Math.hypot(ac.x - cx, ac.y - cy);
        if (dist > radius) continue;

        var cdKey = String(pl.uid || pIdx) + "::" + item.key;
        if (cooldownMap[cdKey] && now < cooldownMap[cdKey]) continue;
        cooldownMap[cdKey] = now + cd;

        // 静物（none）只在 NPC 非常近时静默记录一次接触，不弹打断气泡
        if (props.behavior === "none" && item.type === "player") continue;
        triggerBehaviorOnActor(app, pl, props, ac, item.type, now);
        triggeredCount++;
      }
    }

    // 同时扫描已写入物性的原生默认景物（staticProps + sceneryOverrides）
    var overrides = app.state.sceneryOverrides;
    if (overrides && Array.isArray(app.staticProps)) {
      for (var sIdx = 0; sIdx < app.staticProps.length; sIdx++) {
        var sc = app.staticProps[sIdx];
        if (!sc || !sc.id) continue;
        var ov = overrides[sc.id];
        if (!ov || ov.hidden || !ov.props) continue;
        var scProps = sanitizeProps(ov.props, sc.name);
        if (!scProps) continue;

        var scx = (sc.x || 0) + (ov.dx || 0);
        var scy = (sc.y || 0) + (ov.dy || 0) - 6;
        var sRad = scProps.radius || DEFAULT_RADIUS;
        var sCd = scProps.cooldownMs || DEFAULT_COOLDOWN_MS;

        for (var saIdx = 0; saIdx < actors.length; saIdx++) {
          var sItem = actors[saIdx];
          var sac = sItem.actor;
          var sDist = Math.hypot(sac.x - scx, sac.y - scy);
          if (sDist > sRad) continue;

          var sCdKey = "sc_" + sc.id + "::" + sItem.key;
          if (cooldownMap[sCdKey] && now < cooldownMap[sCdKey]) continue;
          cooldownMap[sCdKey] = now + sCd;

          if (scProps.behavior === "none" && sItem.type === "player") continue;
          // 构造轻量代理对象，使 triggerBehaviorOnActor 写入 ov.encounters 与 ov._shakeUntil
          var proxyPlaced = {
            uid: "sc_" + sc.id,
            x: scx - 8,
            y: scy - 8,
            scale: 1,
            encounters: Array.isArray(ov.encounters) ? ov.encounters : (ov.encounters = [])
          };
          triggerBehaviorOnActor(app, proxyPlaced, scProps, sac, sItem.type, now);
          if (proxyPlaced._shakeUntil) ov._shakeUntil = proxyPlaced._shakeUntil;
          triggeredCount++;
        }
      }
    }
    return triggeredCount;
  }

  function resetCooldowns() {
    cooldownMap = {};
  }

  // ===================== 5. 复古像素风 UI 样式注入 =====================
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".pwp-mask {",
      "  position: fixed; inset: 0; z-index: 9960; background: rgba(16, 11, 10, 0.62);",
      "  display: flex; align-items: center; justify-content: center; padding: 12px;",
      "  touch-action: manipulation;",
      "}",
      ".pwp-panel {",
      "  width: 100%; max-width: 368px; max-height: 86vh; overflow-y: auto;",
      "  -webkit-overflow-scrolling: touch;",
      "  background: #f7eedc; color: #3b241b;",
      "  border: 3px solid #4a2d22;",
      "  box-shadow: inset 0 0 0 2px #d9c39f, 0 6px 0 #261611, 0 12px 28px rgba(0,0,0,0.45);",
      "  padding: 12px 13px; font-family: inherit;",
      "}",
      ".pwp-hd {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 8px;",
      "  padding-bottom: 8px; margin-bottom: 9px; border-bottom: 2px dashed #c8b08c;",
      "}",
      ".pwp-hd-left { display: flex; align-items: center; gap: 8px; min-width: 0; }",
      ".pwp-thumb {",
      "  width: 36px; height: 36px; flex-shrink: 0; image-rendering: pixelated;",
      "  background: #e9dcc2; border: 2px solid #6b4534; padding: 2px;",
      "}",
      ".pwp-title { font-size: 14px; font-weight: 900; color: #3b241b; line-height: 1.2; }",
      ".pwp-sub { font-size: 11px; color: #7a5b47; margin-top: 2px; }",
      ".pwp-close {",
      "  width: 26px; height: 26px; flex-shrink: 0; border: 2px solid #5c3a2b;",
      "  background: #efe2ca; color: #3b241b; font-size: 13px; font-weight: 900; cursor: pointer;",
      "}",
      ".pwp-field { margin-bottom: 9px; }",
      ".pwp-label { display: block; font-size: 11px; font-weight: 800; color: #5c4030; margin-bottom: 4px; }",
      ".pwp-input, .pwp-textarea, .pwp-select {",
      "  width: 100%; box-sizing: border-box; border: 2px solid #8c6a52; background: #fffaf0;",
      "  color: #3b241b; font-size: 12px; padding: 6px 8px; outline: none; font-family: inherit;",
      "}",
      ".pwp-textarea { min-height: 66px; resize: vertical; line-height: 1.45; }",
      ".pwp-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }",
      ".pwp-slider { flex: 1; accent-color: #547c6e; cursor: pointer; }",
      ".pwp-badge {",
      "  display: inline-block; padding: 2px 7px; font-size: 10.5px; font-weight: 800;",
      "  background: #e0efe8; color: #2d594c; border: 1.5px solid #86b0a1; white-space: nowrap;",
      "}",
      ".pwp-badge.warn { background: #fbe8e4; color: #9c382c; border-color: #d68b80; }",
      ".pwp-btn-row { display: flex; flex-wrap: wrap; gap: 7px; justify-content: flex-end; margin-top: 10px; }",
      ".pwp-btn {",
      "  padding: 6px 11px; border: 2px solid #4a2d22; background: #efe2ca; color: #3b241b;",
      "  font-size: 11.5px; font-weight: 900; cursor: pointer; box-shadow: 0 2px 0 #4a2d22;",
      "}",
      ".pwp-btn:active { transform: translateY(1px); box-shadow: 0 1px 0 #4a2d22; }",
      ".pwp-btn.primary { background: #547c6e; color: #fffaf0; }",
      ".pwp-btn.accent { background: #c9564a; color: #fffaf0; }",
      ".pwp-btn:disabled { opacity: 0.5; cursor: not-allowed; }",
      ".pwp-card {",
      "  background: #fffaf0; border: 2px solid #a98b6c; padding: 9px 10px; margin-bottom: 8px;",
      "  box-shadow: inset 0 0 0 1px #eadcc3;",
      "}",
      ".pwp-status-hd {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 7px;",
      "}",
      ".pwp-status-title { font-size: 13px; font-weight: 900; color: #3b241b; }",
      ".pwp-stat-row { display: flex; align-items: center; gap: 7px; margin-bottom: 5px; }",
      ".pwp-stat-lbl { width: 48px; font-size: 11px; font-weight: 800; color: #684b3a; flex-shrink: 0; }",
      ".pwp-stat-bar {",
      "  flex: 1; height: 10px; background: #e8dac0; border: 1.5px solid #6b4534; position: relative; overflow: hidden;",
      "}",
      ".pwp-stat-fill {",
      "  height: 100%; background: repeating-linear-gradient(90deg, #547c6e 0 6px, #6a9686 6px 8px);",
      "}",
      ".pwp-stat-val { width: 26px; text-align: right; font-size: 10.5px; font-weight: 800; color: #3b241b; }",
      ".pwp-scene { font-size: 12px; line-height: 1.58; color: #3f291f; margin-bottom: 7px; }",
      ".pwp-quote {",
      "  font-size: 12px; line-height: 1.5; color: #2c4e43; background: #edf6f2;",
      "  border-left: 3px solid #547c6e; padding: 6px 8px; margin-bottom: 7px; font-weight: 700;",
      "}",
      ".pwp-thought { font-size: 11px; line-height: 1.48; color: #7a5844; border-top: 1px dashed #d3be9c; padding-top: 6px; }",
      ".pwp-loading { text-align: center; padding: 18px 8px; font-size: 12px; color: #6d4f3d; font-weight: 700; }",
      ".pwp-hint-box { font-size: 11.5px; line-height: 1.5; color: #5c4030; background: #f2e6cf; border: 1.5px dashed #b99e7d; padding: 7px 9px; margin-bottom: 8px; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function renderPixelThumb(pixels, sizePx) {
    var cvs = document.createElement("canvas");
    cvs.className = "pwp-thumb";
    cvs.width = 32;
    cvs.height = 32;
    if (sizePx) {
      cvs.style.width = sizePx + "px";
      cvs.style.height = sizePx + "px";
    }
    var ctx = cvs.getContext("2d");
    if (ctx && Array.isArray(pixels) && pixels.length) {
      var s = Math.round(Math.sqrt(pixels.length)) || 16;
      var cell = 32 / s;
      for (var y = 0; y < s; y++) {
        for (var x = 0; x < s; x++) {
          var col = pixels[y * s + x];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(x * cell, y * cell, cell + 0.2, cell + 0.2);
          }
        }
      }
    }
    return cvs;
  }

  function stopCanvasBubble(el) {
    ["pointerdown", "touchstart", "mousedown"].forEach(function (evName) {
      el.addEventListener(evName, function (e) { e.stopPropagation(); }, { passive: true });
    });
  }

  // ===================== 6. 物性编辑器弹窗（新建自绘 & 存量建筑通用） =====================
  function openPropEditorModal(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var o = opts || {};
    var cur = sanitizeProps(o.initialProps, o.defaultTitle) || {
      title: String(o.defaultTitle || "街区造物"),
      description: "",
      behavior: "none",
      radius: DEFAULT_RADIUS,
      cooldownMs: DEFAULT_COOLDOWN_MS,
      customBubble: ""
    };

    var mask = document.createElement("div");
    mask.className = "pwp-mask";
    stopCanvasBubble(mask);

    var panel = document.createElement("div");
    panel.className = "pwp-panel";

    var hd = document.createElement("div");
    hd.className = "pwp-hd";
    var hdLeft = document.createElement("div");
    hdLeft.className = "pwp-hd-left";
    if (o.pixels) hdLeft.appendChild(renderPixelThumb(o.pixels, 34));
    var hdText = document.createElement("div");
    hdText.innerHTML =
      '<div class="pwp-title">' + (o.modalTitle || "赋予建筑 / 造物属性") + "</div>" +
      '<div class="pwp-sub">写下物性与行为，角色靠近即可触发实时互动</div>';
    hdLeft.appendChild(hdText);
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pwp-close";
    closeBtn.textContent = "X";
    hd.appendChild(hdLeft);
    hd.appendChild(closeBtn);
    panel.appendChild(hd);

    var formHtml = [
      '<div class="pwp-field">',
      '  <label class="pwp-label">物体名称</label>',
      '  <input type="text" class="pwp-input" data-f="title" maxlength="20" placeholder="例如：打人柳、醉月茶炉、机关木鸢" />',
      "</div>",
      '<div class="pwp-field">',
      '  <label class="pwp-label">物性设定（自然语言，AI 接触面板与角色反应将严格参考）</label>',
      '  <textarea class="pwp-textarea" data-f="desc" maxlength="240" placeholder="例如：脾气暴躁的百年打人柳，凡有人靠近三步之内，便会甩出柳条抽人..."></textarea>',
      "</div>",
      '<div class="pwp-field">',
      '  <label class="pwp-label">街区靠近行为预设</label>',
      '  <select class="pwp-select" data-f="behavior"></select>',
      '  <div class="pwp-sub" data-f="bdesc" style="margin-top:4px;"></div>',
      "</div>",
      '<div class="pwp-row">',
      '  <span class="pwp-label" style="margin:0;width:62px;">触发半径</span>',
      '  <input type="range" class="pwp-slider" data-f="radius" min="20" max="64" step="2" />',
      '  <span class="pwp-badge" data-f="rval">34px</span>',
      "</div>",
      '<div class="pwp-field">',
      '  <label class="pwp-label">触发时短气泡台词（选填，留空则按行为自动生成）</label>',
      '  <input type="text" class="pwp-input" data-f="bubble" maxlength="36" placeholder="例如：哎哟！这柳树怎么还打人！" />',
      "</div>"
    ].join("");
    var bodyWrap = document.createElement("div");
    bodyWrap.innerHTML = formHtml;
    panel.appendChild(bodyWrap);

    var titleIn = bodyWrap.querySelector("[data-f='title']");
    var descIn = bodyWrap.querySelector("[data-f='desc']");
    var bhSel = bodyWrap.querySelector("[data-f='behavior']");
    var bhDesc = bodyWrap.querySelector("[data-f='bdesc']");
    var radIn = bodyWrap.querySelector("[data-f='radius']");
    var radVal = bodyWrap.querySelector("[data-f='rval']");
    var bubIn = bodyWrap.querySelector("[data-f='bubble']");

    BEHAVIORS.forEach(function (b) {
      var opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.label;
      if (b.id === cur.behavior) opt.selected = true;
      bhSel.appendChild(opt);
    });
    titleIn.value = cur.title;
    descIn.value = cur.description;
    radIn.value = String(cur.radius);
    radVal.textContent = cur.radius + "px";
    bubIn.value = cur.customBubble;

    var syncBhDesc = function () {
      var m = getBehaviorMeta(bhSel.value);
      bhDesc.textContent = m.desc;
    };
    syncBhDesc();
    bhSel.addEventListener("change", syncBhDesc);
    radIn.addEventListener("input", function () {
      radVal.textContent = radIn.value + "px";
    });

    var ft = document.createElement("div");
    ft.className = "pwp-btn-row";
    if (o.allowSkip) {
      var skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "pwp-btn";
      skipBtn.textContent = "暂不设属性";
      skipBtn.addEventListener("click", function () {
        mask.remove();
        if (typeof o.onSkip === "function") o.onSkip();
      });
      ft.appendChild(skipBtn);
    }
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "pwp-btn";
    cancelBtn.textContent = "取消";
    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "pwp-btn primary";
    saveBtn.textContent = "保存物性";
    ft.appendChild(cancelBtn);
    ft.appendChild(saveBtn);
    panel.appendChild(ft);

    var closeModal = function () { mask.remove(); };
    closeBtn.addEventListener("click", closeModal);
    cancelBtn.addEventListener("click", closeModal);
    mask.addEventListener("click", function (ev) {
      if (ev.target === mask) closeModal();
    });
    saveBtn.addEventListener("click", function () {
      var saved = sanitizeProps({
        title: titleIn.value,
        description: descIn.value,
        behavior: bhSel.value,
        radius: Number(radIn.value) || DEFAULT_RADIUS,
        cooldownMs: cur.cooldownMs || DEFAULT_COOLDOWN_MS,
        customBubble: bubIn.value
      }, o.defaultTitle);
      mask.remove();
      if (typeof o.onSave === "function") o.onSave(saved);
    });

    mask.appendChild(panel);
    document.body.appendChild(mask);
  }

  // ===================== 7. 点击物体交互询问框 =====================
  function openObjectInteractPrompt(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var o = opts || {};
    var props = o.props || { title: o.defaultTitle || "街区建筑", description: "", behavior: "none" };
    var bhMeta = getBehaviorMeta(props.behavior);
    var encCount = Array.isArray(o.encounters) ? o.encounters.length : 0;

    var mask = document.createElement("div");
    mask.className = "pwp-mask";
    stopCanvasBubble(mask);

    var panel = document.createElement("div");
    panel.className = "pwp-panel";

    var hd = document.createElement("div");
    hd.className = "pwp-hd";
    var hdLeft = document.createElement("div");
    hdLeft.className = "pwp-hd-left";
    if (o.pixels) hdLeft.appendChild(renderPixelThumb(o.pixels, 36));
    var hdTxt = document.createElement("div");
    hdTxt.innerHTML =
      '<div class="pwp-title">' + props.title + "</div>" +
      '<div class="pwp-sub"><span class="pwp-badge' + (props.behavior === "strike" ? " warn" : "") + '">' + bhMeta.label + "</span> 已记录 " + encCount + " 次接触</div>";
    hdLeft.appendChild(hdTxt);
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pwp-close";
    closeBtn.textContent = "X";
    hd.appendChild(hdLeft);
    hd.appendChild(closeBtn);
    panel.appendChild(hd);

    var descBox = document.createElement("div");
    descBox.className = "pwp-hint-box";
    descBox.textContent = props.description
      ? ("物性：" + props.description)
      : "该建筑暂未写下物性说明，你可以现在为它补充设定，或直接查看名士与它的接触状态。";
    panel.appendChild(descBox);

    var ask = document.createElement("div");
    ask.style.cssText = "font-size:12px;font-weight:800;color:#3b241b;margin-bottom:8px;";
    ask.textContent = "是否查看各阶段名士与「" + props.title + "」的接触状态？";
    panel.appendChild(ask);

    var ft = document.createElement("div");
    ft.className = "pwp-btn-row";
    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "pwp-btn";
    editBtn.textContent = "编辑物性";
    var touchBtn = document.createElement("button");
    touchBtn.type = "button";
    touchBtn.className = "pwp-btn";
    touchBtn.textContent = "亲自触碰";
    var viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "pwp-btn primary";
    viewBtn.textContent = "查看接触状态";
    ft.appendChild(editBtn);
    ft.appendChild(touchBtn);
    ft.appendChild(viewBtn);
    panel.appendChild(ft);

    closeBtn.addEventListener("click", function () { mask.remove(); });
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    editBtn.addEventListener("click", function () {
      mask.remove();
      if (typeof o.onEditProps === "function") o.onEditProps();
    });
    touchBtn.addEventListener("click", function () {
      mask.remove();
      if (typeof o.onTouchNow === "function") o.onTouchNow();
    });
    viewBtn.addEventListener("click", function () {
      mask.remove();
      if (typeof o.onViewEncounterPanel === "function") o.onViewEncounterPanel();
    });

    mask.appendChild(panel);
    document.body.appendChild(mask);
  }

  // ===================== 8. 像素风单日随机 0~6 名士接触状态面板 =====================
  function formatDateYMD(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function shiftDateYMD(ymd, deltaDays) {
    var parts = String(ymd || "").split("-");
    var d = parts.length === 3
      ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      : new Date();
    d.setDate(d.getDate() + deltaDays);
    return formatDateYMD(d);
  }

  function buildLocalDailyFallback(props, dateStr, npcs) {
    var title = (props && props.title) || "此物";
    var bh = (props && props.behavior) || "none";
    var pool = Array.isArray(npcs) ? npcs.filter(function (n) { return n && n.name; }) : [];
    var maxN = Math.min(6, pool.length);
    var count = Math.floor(Math.random() * (maxN + 1));
    if (count === 0) {
      return {
        dateStr: dateStr,
        visitorCount: 0,
        daySummary: "「" + dateStr + "」这一日风平浪静，无人行至「" + title + "」近前，倒落得满院清幽。",
        visitors: []
      };
    }
    var copy = pool.slice().sort(function () { return Math.random() - 0.5; }).slice(0, count);
    var slots = ["辰时", "巳时", "午后", "未时", "申时", "暮色"];
    var visitors = copy.map(function (npc, idx) {
      if (bh === "strike") {
        return {
          charId: npc.charId || "",
          charName: npc.name,
          timeSlot: slots[idx % slots.length],
          statusTitle: "猝不及防 · 拂袖避枝",
          moodTag: "惊愕微愠",
          stats: [
            { label: "戒备值", value: 78 + (idx * 3) % 18 },
            { label: "兴致值", value: 55 + (idx * 7) % 25 },
            { label: "从容度", value: 44 + (idx * 5) % 26 }
          ],
          sceneText: npc.name + "于" + slots[idx % slots.length] + "行至「" + title + "」近前，未料枝影骤动迎面抽来，只得侧身撤步避开。",
          spokenLine: "好一株烈性造物，险些叫它占了先手。",
          thoughtAboutUser: "心下暗忖，这般古怪物件正合你的趣意，回头定要提醒你莫离太近。"
        };
      }
      return {
        charId: npc.charId || "",
        charName: npc.name,
        timeSlot: slots[idx % slots.length],
        statusTitle: "驻足端详 · 兴味盎然",
        moodTag: "从容好奇",
        stats: [
          { label: "戒备值", value: 20 + (idx * 4) % 20 },
          { label: "兴致值", value: 72 + (idx * 6) % 22 },
          { label: "从容度", value: 80 + (idx * 3) % 16 }
        ],
        sceneText: npc.name + "于" + slots[idx % slots.length] + "停步于「" + title + "」前细细打量，眉梢微动，将此物神韵尽收眼底。",
        spokenLine: "这「" + title + "」摆在此处，倒为街区添了几分活气。",
        thoughtAboutUser: "想起先前与你谈起的趣事，觉着等会儿见着你正好拉你一道来看看。"
      };
    });
    return {
      dateStr: dateStr,
      visitorCount: visitors.length,
      daySummary: "「" + dateStr + "」共有 " + visitors.length + " 位名士先后行经「" + title + "」，各自留下一段街区剪影。",
      visitors: visitors
    };
  }

  function renderVisitorCard(v) {
    var card = document.createElement("div");
    card.className = "pwp-card";

    var shd = document.createElement("div");
    shd.className = "pwp-status-hd";
    shd.innerHTML =
      '<span class="pwp-status-title">' + String(v.charName || "名士") + " · " + String(v.statusTitle || "街区接触") + "</span>" +
      '<span class="pwp-badge">' + String(v.timeSlot || "日间") + " · " + String(v.moodTag || "实景") + "</span>";
    card.appendChild(shd);

    var stats = Array.isArray(v.stats) && v.stats.length ? v.stats : [];
    stats.slice(0, 3).forEach(function (st) {
      var val = Math.round(clampNum(st && st.value, 0, 100, 50));
      var row = document.createElement("div");
      row.className = "pwp-stat-row";
      row.innerHTML =
        '<span class="pwp-stat-lbl">' + String((st && st.label) || "状态").slice(0, 4) + "</span>" +
        '<div class="pwp-stat-bar"><div class="pwp-stat-fill" style="width:' + val + '%;"></div></div>' +
        '<span class="pwp-stat-val">' + val + "</span>";
      card.appendChild(row);
    });

    if (v.sceneText) {
      var sc = document.createElement("div");
      sc.className = "pwp-scene";
      sc.textContent = String(v.sceneText);
      card.appendChild(sc);
    }
    if (v.spokenLine) {
      var q = document.createElement("div");
      q.className = "pwp-quote";
      q.textContent = "「" + String(v.spokenLine).replace(/^[「“"]|[」”"]$/g, "") + "」";
      card.appendChild(q);
    }
    if (v.thoughtAboutUser) {
      var th = document.createElement("div");
      th.className = "pwp-thought";
      th.textContent = "心绪与羁绊：" + String(v.thoughtAboutUser);
      card.appendChild(th);
    }
    return card;
  }

  function renderReportIntoBox(box, report, isFromCache) {
    box.innerHTML = "";
    if (!report) {
      box.innerHTML = '<div class="pwp-loading">选定日期后，点击下方「推演当日接触」即可随机生成 0~6 位名士与该物体的接触档案。</div>';
      return;
    }
    var visitors = Array.isArray(report.visitors) ? report.visitors : [];
    var count = visitors.length;

    var sumCard = document.createElement("div");
    sumCard.className = "pwp-hint-box";
    sumCard.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">' +
      '  <strong>' + String(report.dateStr || "当日") + " · 接触总记</strong>" +
      '  <span class="pwp-badge' + (count === 0 ? "" : " warn") + '">造访 ' + count + " 位" + (isFromCache ? " · 存档" : "") + "</span>" +
      "</div>" +
      "<div>" + String(report.daySummary || "") + "</div>";
    box.appendChild(sumCard);

    if (count === 0) {
      var emptyCard = document.createElement("div");
      emptyCard.className = "pwp-card";
      emptyCard.innerHTML = '<div class="pwp-scene" style="margin:0;text-align:center;color:#7a5b47;">今日无人近前接触，风物静好。可切换其他日期或点击「重新推演当日」。</div>';
      box.appendChild(emptyCard);
      return;
    }

    visitors.forEach(function (v) {
      box.appendChild(renderVisitorCard(v));
    });
  }

  function requestHostAIReport(payload, fallbackNpcs, onDone) {
    var isEmbed = typeof global.location !== "undefined" && /[?&]embed=phone(?:&|$)/.test(global.location.search || "");
    if (!isEmbed || !global.parent || global.parent === global) {
      var fb = buildLocalDailyFallback(payload.propConfig, payload.dateStr, fallbackNpcs);
      setTimeout(function () { onDone(fb, false); }, 180);
      return;
    }
    var reqId = "prop_ai_" + Date.now() + "_" + (reqSeq++);
    var timer = setTimeout(function () {
      if (!pendingRequests[reqId]) return;
      delete pendingRequests[reqId];
      onDone(buildLocalDailyFallback(payload.propConfig, payload.dateStr, fallbackNpcs), false);
    }, 120000);

    pendingRequests[reqId] = function (data, ok) {
      clearTimeout(timer);
      delete pendingRequests[reqId];
      if (ok && data) {
        onDone(data, true);
      } else {
        onDone(buildLocalDailyFallback(payload.propConfig, payload.dateStr, fallbackNpcs), false);
      }
    };

    global.parent.postMessage({
      type: "milvus:propEncounterAIRequest",
      reqId: reqId,
      payload: payload
    }, "*");
  }

  function handleHostAIResult(msg) {
    if (!msg || !msg.reqId || !pendingRequests[msg.reqId]) return false;
    var cb = pendingRequests[msg.reqId];
    cb(msg.data || null, !!msg.ok);
    return true;
  }

  function openEncounterStatePanel(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var o = opts || {};
    var placed = o.placed || {};
    var props = o.props || { title: o.defaultTitle || "街区建筑", description: "", behavior: "none" };
    var bhMeta = getBehaviorMeta(props.behavior);
    var npcs = Array.isArray(o.npcs) ? o.npcs : [];
    var encounters = Array.isArray(placed.encounters) ? placed.encounters : [];
    var propSig = [props.title, props.behavior, (props.description || "").slice(0, 24)].join("|");
    var todayStr = formatDateYMD(new Date());

    var mask = document.createElement("div");
    mask.className = "pwp-mask";
    stopCanvasBubble(mask);

    var panel = document.createElement("div");
    panel.className = "pwp-panel";

    var hd = document.createElement("div");
    hd.className = "pwp-hd";
    var hdLeft = document.createElement("div");
    hdLeft.className = "pwp-hd-left";
    if (o.pixels) hdLeft.appendChild(renderPixelThumb(o.pixels, 36));
    var hdTxt = document.createElement("div");
    hdTxt.innerHTML =
      '<div class="pwp-title">' + props.title + " · 每日接触档案</div>" +
      '<div class="pwp-sub"><span class="pwp-badge' + (props.behavior === "strike" ? " warn" : "") + '">' + bhMeta.label + "</span> 随机 0~6 位名士</div>";
    hdLeft.appendChild(hdTxt);
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pwp-close";
    closeBtn.textContent = "X";
    hd.appendChild(hdLeft);
    hd.appendChild(closeBtn);
    panel.appendChild(hd);

    // 日期阶段选择器（前一日 / 日期框 / 后一日 / 今日）
    var ctrlWrap = document.createElement("div");
    ctrlWrap.innerHTML = [
      '<div class="pwp-row">',
      '  <span class="pwp-label" style="margin:0;white-space:nowrap;">日期</span>',
      '  <button type="button" class="pwp-btn" data-d="prev" style="padding:4px 8px;">&lt;</button>',
      '  <input type="date" class="pwp-input" data-d="date" style="flex:1;padding:4px 6px;" />',
      '  <button type="button" class="pwp-btn" data-d="next" style="padding:4px 8px;">&gt;</button>',
      '  <button type="button" class="pwp-btn" data-d="today" style="padding:4px 7px;">今日</button>',
      "</div>"
    ].join("");
    panel.appendChild(ctrlWrap);

    var dateIn = ctrlWrap.querySelector("[data-d='date']");
    var prevBtn = ctrlWrap.querySelector("[data-d='prev']");
    var nextBtn = ctrlWrap.querySelector("[data-d='next']");
    var todayBtn = ctrlWrap.querySelector("[data-d='today']");
    dateIn.value = todayStr;

    var reportBox = document.createElement("div");
    panel.appendChild(reportBox);

    var ft = document.createElement("div");
    ft.className = "pwp-btn-row";
    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "pwp-btn";
    editBtn.textContent = "改写物性";
    var genBtn = document.createElement("button");
    genBtn.type = "button";
    genBtn.className = "pwp-btn primary";
    genBtn.textContent = "推演当日接触";
    ft.appendChild(editBtn);
    ft.appendChild(genBtn);
    panel.appendChild(ft);

    var loadOrShowCache = function () {
      var curDate = dateIn.value || todayStr;
      var key = makeCacheKey(placed.uid, curDate, propSig);
      var cached = getCachedReport(key);
      if (cached) {
        renderReportIntoBox(reportBox, cached, true);
        genBtn.textContent = "重新推演当日";
      } else {
        renderReportIntoBox(reportBox, null, false);
        genBtn.textContent = "推演当日接触";
      }
    };
    loadOrShowCache();

    dateIn.addEventListener("change", loadOrShowCache);
    prevBtn.addEventListener("click", function () {
      dateIn.value = shiftDateYMD(dateIn.value || todayStr, -1);
      loadOrShowCache();
    });
    nextBtn.addEventListener("click", function () {
      dateIn.value = shiftDateYMD(dateIn.value || todayStr, 1);
      loadOrShowCache();
    });
    todayBtn.addEventListener("click", function () {
      dateIn.value = todayStr;
      loadOrShowCache();
    });

    genBtn.addEventListener("click", function () {
      var curDate = dateIn.value || todayStr;
      var key = makeCacheKey(placed.uid, curDate, propSig);
      var dayLogsText = encounters
        .filter(function (e) { return e && e.timestamp && formatDateYMD(new Date(e.timestamp)) === curDate; })
        .slice(0, 6)
        .map(function (e) { return e.actorName + "：" + e.stage + (e.summary ? ("（" + e.summary + "）") : ""); })
        .join("；");

      genBtn.disabled = true;
      genBtn.textContent = "推演中...";
      reportBox.innerHTML = '<div class="pwp-loading">正在为「' + curDate + '」随机抽取 0~6 位名士，并结合角色配置、身份库、世界书与近 50 条传讯推演接触档案...</div>';

      requestHostAIReport({
        placedUid: placed.uid || "",
        dateStr: curDate,
        dayLogsText: dayLogsText,
        sceneLabel: o.sceneLabel || "江南青瓷街区",
        propConfig: props,
        fallbackNpcNames: npcs.map(function (n) { return n && n.name; }).filter(Boolean)
      }, npcs, function (report) {
        setCachedReport(key, report);
        renderReportIntoBox(reportBox, report, false);
        genBtn.disabled = false;
        genBtn.textContent = "重新推演当日";
      });
    });

    editBtn.addEventListener("click", function () {
      mask.remove();
      if (typeof o.onEditProps === "function") o.onEditProps();
    });
    closeBtn.addEventListener("click", function () { mask.remove(); });
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });

    mask.appendChild(panel);
    document.body.appendChild(mask);
  }

  return {
    BEHAVIORS: BEHAVIORS,
    sanitizeProps: sanitizeProps,
    resolveEffectiveProps: resolveEffectiveProps,
    recordEncounter: recordEncounter,
    stepProximityTriggers: stepProximityTriggers,
    triggerBehaviorOnActor: triggerBehaviorOnActor,
    resetCooldowns: resetCooldowns,
    openPropEditorModal: openPropEditorModal,
    openObjectInteractPrompt: openObjectInteractPrompt,
    openEncounterStatePanel: openEncounterStatePanel,
    handleHostAIResult: handleHostAIResult
  };
});

