/**
 * Milvus/fishing_pond_engine.js
 * 「游戏 · 寻霖垂钓」独立模块化引擎（方案 A：完整寻霖塘素材与规则 + 传讯名士并肩同塘）
 *
 * 署名与许可声明（PolyForm Noncommercial License 1.0.0）：
 * - Required Notice: Copyright 2026 tutusagi. (upstream ai-fishing-game)
 * - Modifications and original assets Copyright (c) 2026 wuxuyun0606-collab. (rainholm-fish)
 * - 本模块与 assets/rainholm_fish/ 素材仅作非商业个人使用，详见游戏内「致谢/许可」与 assets/rainholm_fish/LICENSE。
 * - 全程零 Emoji（手绘极简矢量 SVG + 原版透明底 PNG 立绘），严格遵循 han-avatar-delivery 单人名士规范。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.FishingPondEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_fishing_pond_idb";
  var DB_VERSION = 1;
  var STORE_SAVE = "save";
  var SAVE_KEY = "main_pond_save_v1";

  var SEASON_ORDER = ["spring", "summer", "autumn", "winter"];
  var OXYGEN_COST = 120;

  var RARITY_COLORS = {
    common: { bg: "#ECEAE4", fg: "#6A655C", border: "#D6D1C6" },
    uncommon: { bg: "#E3EFE8", fg: "#2E6A4E", border: "#B9D8C6" },
    rare: { bg: "#E2ECF5", fg: "#2A5A8A", border: "#B4CEE6" },
    epic: { bg: "#EFE6F5", fg: "#6B3FA0", border: "#D2BCE6" },
    legendary: { bg: "#FAF0DC", fg: "#A66A14", border: "#E5C687" },
    mythic: { bg: "#FAE4E2", fg: "#A82C24", border: "#E6ACA6" }
  };

  var RELIEF_QUIZ = [
    {
      q: "河神自波心缓缓浮起：“我在河里捡到了金鱼竿和银鱼竿，请问你掉的是哪一根？”",
      options: [
        { text: "都不是，我掉的是那根最普通的旧竹竿。", ok: true, reply: "河神颔首微笑：“诚实可嘉，赠你启动灵玉与一盒蚯蚓，且去再试一竿罢。”" },
        { text: "两根都是我的，顺便把水底宝箱也一并还我。", ok: false, reply: "河神挑眉轻叹：“胃口太大反倒容易空军，念你初犯，还是先领份基础补给吧。”" }
      ]
    },
    {
      q: "河神托起一盏浮萍灯问道：“垂钓之道，最怕的是什么？”",
      options: [
        { text: "心浮气躁，见浮漂微动便急着起竿。", ok: true, reply: "河神击节赞叹：“深得静心垂钓三昧！这袋灵玉与鱼饵便归你了。”" },
        { text: "身旁的名士比我先钓上神话大鱼。", ok: true, reply: "河神忍俊不禁：“倒也是大实话！拿去买些好饵，赢回一局罢。”" }
      ]
    }
  ];

  // 轻量拟真水声/抛竿/咬钩/收线 WebAudio 音效
  function playPondSound(type) {
    try {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      if (!global._pondAudioCtx) global._pondAudioCtx = new AudioCtx();
      var ctx = global._pondAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;

      if (type === "cast") {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(240, now);
        o.frequency.exponentialRampToValueAtTime(620, now + 0.14);
        g.gain.setValueAtTime(0.12, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        o.connect(g); g.connect(ctx.destination);
        o.start(now); o.stop(now + 0.17);
      } else if (type === "plop") {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = "sine";
        o2.frequency.setValueAtTime(340, now);
        o2.frequency.exponentialRampToValueAtTime(140, now + 0.08);
        o2.frequency.exponentialRampToValueAtTime(480, now + 0.14);
        g2.gain.setValueAtTime(0.18, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        o2.connect(g2); g2.connect(ctx.destination);
        o2.start(now); o2.stop(now + 0.17);
      } else if (type === "bite") {
        [520, 760].forEach(function (f, i) {
          var ob = ctx.createOscillator();
          var gb = ctx.createGain();
          ob.type = "sine";
          ob.frequency.setValueAtTime(f, now + i * 0.07);
          gb.gain.setValueAtTime(0.2, now + i * 0.07);
          gb.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.14);
          ob.connect(gb); gb.connect(ctx.destination);
          ob.start(now + i * 0.07); ob.stop(now + i * 0.07 + 0.15);
        });
      } else if (type === "catch") {
        [523, 659, 784, 1046].forEach(function (f, i) {
          var oc = ctx.createOscillator();
          var gc = ctx.createGain();
          oc.type = "triangle";
          oc.frequency.setValueAtTime(f, now + i * 0.06);
          gc.gain.setValueAtTime(0.15, now + i * 0.06);
          gc.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.2);
          oc.connect(gc); gc.connect(ctx.destination);
          oc.start(now + i * 0.06); oc.stop(now + i * 0.06 + 0.21);
        });
      }
    } catch (_) {}
  }

  function getPondData() {
    if (global.FishingPondData) return global.FishingPondData;
    try {
      if (typeof require === "function") return require("./fishing_pond_data.js");
    } catch (_) {}
    return {
      OXYGEN_IMAGE: "assets/rainholm_fish/shop/oxygen.png",
      RARITY: {}, SEASONS: {}, LOCATIONS: {}, FISH: {}, ITEMS: {}, BAITS: {}, EVENTS: {}, CHEST_ART: {}
    };
  }

  // ==================== 1. 专属 IndexedDB（milvus_fishing_pond_idb） ====================
  function createDefaultSave() {
    return {
      id: SAVE_KEY,
      points: 1000,
      seasonIdx: 0,
      castsInSeason: 0,
      totalCasts: 0,
      currentSpot: "moonlit_pond",
      unlockedSpots: ["moonlit_pond", "reed_river"],
      baits: { basic_worm: 12, glow_bait: 2, golden_lure: 0 },
      activeBait: "basic_worm",
      oxygen: 1,
      basket: [],
      companionBaskets: {},
      dexFish: {},
      dexItems: {},
      companionIds: [],
      feed: [
        {
          id: "welcome_0",
          kind: "system",
          text: "欢迎来到寻霖垂钓！邀请传讯名士坐上塘边席位，一起抛竿、下潜、开宝箱吧。",
          ts: Date.now()
        }
      ],
      cfConfig: { enabled: false, workerUrl: "", roomId: "" },
      updatedAt: Date.now()
    };
  }

  function openPondDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_SAVE)) {
          db.createObjectStore(STORE_SAVE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开寻霖垂钓数据库失败")); };
    });
  }

  async function loadPondSave() {
    try {
      var db = await openPondDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_SAVE, "readonly");
        var req = tx.objectStore(STORE_SAVE).get(SAVE_KEY);
        req.onsuccess = function () {
          resolve(req.result ? Object.assign(createDefaultSave(), req.result) : createDefaultSave());
        };
        req.onerror = function () { resolve(createDefaultSave()); };
      });
    } catch (_) {
      return createDefaultSave();
    }
  }

  async function persistPondSave(saveObj) {
    if (!saveObj) return false;
    try {
      var db = await openPondDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_SAVE, "readwrite");
        var req = tx.objectStore(STORE_SAVE).put(Object.assign({}, saveObj, { id: SAVE_KEY, updatedAt: Date.now() }));
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (_) {
      return false;
    }
  }

  // ==================== 2. 核心概率规则引擎（复刻寻霖塘算法） ====================
  function pickWeighted(entries) {
    var total = 0;
    for (var i = 0; i < entries.length; i++) total += Math.max(0, entries[i].weight || 0);
    if (total <= 0) return entries[0] ? entries[0].item : null;
    var r = Math.random() * total;
    for (var j = 0; j < entries.length; j++) {
      r -= Math.max(0, entries[j].weight || 0);
      if (r <= 0) return entries[j].item;
    }
    return entries[entries.length - 1].item;
  }

  function isDiveFish(f) {
    return Boolean(f && (f.dive || (Array.isArray(f.tags) && f.tags.indexOf("underwater") !== -1)));
  }

  function rollCatch(opts) {
    var data = getPondData();
    var spotId = opts.spotId || "moonlit_pond";
    var seasonId = opts.seasonId || "spring";
    var baitId = opts.baitId || "basic_worm";
    var isDive = Boolean(opts.isDive);
    var quality = opts.quality || "good"; // "perfect" | "good"

    var spot = data.LOCATIONS[spotId] || Object.values(data.LOCATIONS)[0];
    var season = data.SEASONS[seasonId] || { tag_weight_mult: {} };
    var bait = data.BAITS[baitId] || { effects: {} };
    var effects = bait.effects || {};

    // 1. 潜水或水面随机触发宝箱/奇遇事件
    var eventRoll = Math.random();
    var eventChance = isDive ? 0.34 : 0.09;
    if (eventRoll < eventChance) {
      var allItems = Object.values(data.ITEMS || {});
      var chosenItem = allItems[Math.floor(Math.random() * allItems.length)];
      if (isDive && Math.random() < 0.55) {
        var chestKeys = Object.keys(data.CHEST_ART || {});
        var ck = chestKeys[Math.floor(Math.random() * chestKeys.length)] || "rusty";
        var chestArt = (data.CHEST_ART && data.CHEST_ART[ck]) || { name: "沉船宝箱", closed: "", open: "" };
        var bonusPts = 80 + Math.floor(Math.random() * 180);
        return {
          kind: "chest",
          chestKey: ck,
          chestName: chestArt.name,
          closedImage: chestArt.closed,
          openImage: chestArt.open,
          treasure: chosenItem,
          bonusPoints: bonusPts
        };
      }
      if (chosenItem) {
        return {
          kind: "item",
          item: chosenItem
        };
      }
    }

    // 2. 按钓点 × 季节 × 水面/水下筛选鱼池
    var allFishes = Object.values(data.FISH || {});
    var candidates = allFishes.filter(function (f) {
      var locOk = !Array.isArray(f.locations) || f.locations.length === 0 || f.locations.indexOf(spotId) !== -1;
      var seaOk = !Array.isArray(f.seasons) || f.seasons.length === 0 || f.seasons.indexOf(seasonId) !== -1;
      var diveMatch = isDive ? isDiveFish(f) : !isDiveFish(f);
      return locOk && seaOk && diveMatch;
    });

    // 若该钓点水下/当季候选过少，则放宽季节或钓点限制兜底
    if (candidates.length === 0) {
      candidates = allFishes.filter(function (f) {
        return isDive ? isDiveFish(f) : !isDiveFish(f);
      });
    }
    if (candidates.length === 0) candidates = allFishes;

    var rarityMap = data.RARITY || {};
    var weighted = candidates.map(function (f) {
      var rInfo = rarityMap[f.rarity] || { weight: 100 };
      var w = (rInfo.weight || 100) * (f.individual_weight || 1);

      // 钓点标签加成
      var locMult = (spot && spot.tag_weight_mult) || {};
      var seaMult = (season && season.tag_weight_mult) || {};
      var baitTagMult = effects.tag_weight_mult || {};
      var baitRarMult = effects.rarity_weight_mult || {};

      (f.tags || []).forEach(function (tg) {
        if (locMult[tg]) w *= locMult[tg];
        if (seaMult[tg]) w *= seaMult[tg];
        if (baitTagMult[tg]) w *= baitTagMult[tg];
      });
      if (baitRarMult[f.rarity]) w *= baitRarMult[f.rarity];

      // Perfect 手感对稀有及以上鱼类加成（名士公平锁定 good）
      if (quality === "perfect" && (f.rarity === "rare" || f.rarity === "epic" || f.rarity === "legendary" || f.rarity === "mythic")) {
        w *= 1.35;
      }
      return { item: f, weight: w };
    });

    var caughtFish = pickWeighted(weighted);
    var sMin = Number(caughtFish.size_min) || 10;
    var sMax = Number(caughtFish.size_max) || 40;
    var ratio = quality === "perfect" ? (0.35 + Math.random() * 0.65) : Math.random();
    var size = Math.round((sMin + (sMax - sMin) * ratio) * 10) / 10;
    var valMult = 0.8 + ((size - sMin) / Math.max(1, sMax - sMin)) * 0.45 + (quality === "perfect" ? 0.12 : 0);
    var value = Math.max(5, Math.round((caughtFish.base_value || 20) * valMult));

    return {
      kind: "fish",
      fish: caughtFish,
      size: size,
      sizeUnit: caughtFish.size_unit || "cm",
      value: value,
      quality: quality
    };
  }

  // ==================== 3. han-avatar-delivery 单人名士筛选 & AI 同塘闲聊 Prompt ====================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup || c.type === "group" || c.type === "decor" || c.type === "moments" || c.type === "system" ||
      id.indexOf("group") === 0 || id.indexOf("style_") === 0 || id === "moments_data" ||
      Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function getActiveUserPersona() {
    try {
      var list = JSON.parse(global.localStorage.getItem("user_personas") || "[]");
      var aid = global.localStorage.getItem("active_persona_id");
      if (aid && Array.isArray(list)) {
        return list.find(function (p) { return p && p.id == aid; }) || null;
      }
    } catch (_) {}
    return null;
  }

  function buildPondChatPrompt(ctx) {
    var charObj = ctx.charObj;
    var p = (charObj && charObj.profile) || {};
    var charName = (charObj && charObj.name) || "名士";
    var myPersona = ctx.myPersona;
    var userName = p.userNickname || (myPersona && myPersona.name) || "主公";
    var spotName = ctx.spotName || "月光池塘";
    var seasonName = ctx.seasonName || "春";
    var recentFeed = (ctx.recentFeed || []).slice(0, 8).map(function (f) { return "- " + f.text; }).join("\n");
    var worldContext = ctx.worldContext || "";
    var userSay = ctx.userSay || "看看我刚钓上来的这条鱼！";

    var lines = [
      "你现在完全化身角色【" + charName + "】（ID: " + (charObj && charObj.id) + "），正与【" + userName + "】并肩坐在「" + spotName + "」（当前季节：" + seasonName + "）一起悠闲垂钓。",
      p.mbti ? ("- MBTI：" + p.mbti) : "",
      (p.constellation || p.zodiac) ? ("- 星座：" + (p.constellation || p.zodiac)) : "",
      p.style ? ("- 语言风格：" + p.style) : "",
      p.personality ? ("- 性格特点：" + p.personality) : "",
      p.background ? ("- 个人背景：" + p.background) : "",
      myPersona ? ("- 对方身份设定：" + [myPersona.name, myPersona.personality, myPersona.background].filter(Boolean).join(" / ")) : "",
      worldContext ? ("- 开启的世界书：" + String(worldContext).slice(0, 1000)) : "",
      recentFeed ? ("【塘边刚刚发生的渔获实况】\n" + recentFeed) : "",
      "请完全以【" + charName + "】的自然口吻回应对方（1~3 句，活人感强，可以夸赞、调侃、炫耀自己刚钓的鱼或吐槽空军，不要带括号动作戏）。"
    ].filter(Boolean);

    return {
      sysPrompt: lines.join("\n"),
      userPrompt: userSay
    };
  }

  // ==================== 4. 手绘极简矢量 SVG 图标（0 Emoji） ====================
  function svgEl(React, sz, col, paths) {
    return React.createElement.apply(
      React,
      ["svg", { width: sz || 15, height: sz || 15, viewBox: "0 0 24 24", fill: "none", stroke: col || "currentColor", strokeWidth: "1.85", strokeLinecap: "round", strokeLinejoin: "round", style: { display: "block", flexShrink: 0 } }].concat(paths)
    );
  }
  function iconFish(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M2 12s4-6 10-6 7 4 10 6c-3 2-4 6-10 6S2 12 2 12z" }),
      React.createElement("circle", { key: "2", cx: "15.5", cy: "11", r: "1.1", fill: col || "currentColor" })
    ]);
  }
  function iconMapPin(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M12 21s-6.5-5.5-6.5-11a6.5 6.5 0 1 1 13 0c0 5.5-6.5 11-6.5 11z" }),
      React.createElement("circle", { key: "2", cx: "12", cy: "10", r: "2.2" })
    ]);
  }
  function iconBook(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5z" }),
      React.createElement("path", { key: "2", d: "M8 8h8M8 12h6" })
    ]);
  }
  function iconBasket(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M5 10h14l-1.5 9h-11L5 10z" }),
      React.createElement("path", { key: "2", d: "M8.5 10L11 5M15.5 10L13 5" })
    ]);
  }
  function iconShop(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M4 9l1.5-5h13L20 9v11H4V9z" }),
      React.createElement("path", { key: "2", d: "M4 9h16M9 20v-6h6v6" })
    ]);
  }
  function iconInfo(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "12", cy: "12", r: "9" }),
      React.createElement("path", { key: "2", d: "M12 10v6M12 7h.01" })
    ]);
  }
  function iconUsers(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "9", cy: "8", r: "3.5" }),
      React.createElement("path", { key: "2", d: "M3 19a6 6 0 0 1 12 0" }),
      React.createElement("circle", { key: "3", cx: "17", cy: "9", r: "2.5" }),
      React.createElement("path", { key: "4", d: "M16 19h5a4 4 0 0 0-4-4" })
    ]);
  }

  function renderAvatarNode(React, charObj, size) {
    if (!charObj) return null;
    if (global.WaterMirrorAvatar) {
      var xiuyiMap = {};
      try { xiuyiMap = JSON.parse(global.localStorage.getItem("绣衣楼头像") || "{}"); } catch (_) {}
      return React.createElement(global.WaterMirrorAvatar, {
        avatar: charObj.avatar || xiuyiMap[charObj.name] || "",
        avatarId: charObj.avatarId || charObj.id,
        name: charObj.name,
        size: size || 28
      });
    }
    return React.createElement(
      "div",
      { style: { width: (size || 28) + "px", height: (size || 28) + "px", borderRadius: "50%", background: "#DFD5C3", color: "#4D4132", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: "bold", flexShrink: 0 } },
      String(charObj.name || "?").slice(0, 1)
    );
  }

  // ==================== 5. 主应用 UI（FishingPondApp） ====================
  function FishingPondApp(props) {
    var React = global.React;
    if (!React) return null;
    var onClose = props.onClose;
    var data = React.useMemo(getPondData, []);

    var saveState = React.useState(createDefaultSave);
    var save = saveState[0];
    var setSave = saveState[1];

    var charsState = React.useState([]);
    var characters = charsState[0];
    var setCharacters = charsState[1];

    // 弹窗切换："none" | "spots" | "dex" | "basket" | "shop" | "companions" | "credits" | "relief" | "log"
    var modalState = React.useState("none");
    var activeModal = modalState[0];
    var setActiveModal = modalState[1];

    var dexTabState = React.useState("fish"); // "fish" | "items"
    var dexTab = dexTabState[0];
    var setDexTab = dexTabState[1];

    var basketTabState = React.useState("mine"); // "mine" | "companions"
    var basketTab = basketTabState[0];
    var setBasketTab = basketTabState[1];

    var compNoteBusyState = React.useState("");
    var compNoteBusyId = compNoteBusyState[0];
    var setCompNoteBusyId = compNoteBusyState[1];

    // 真实 4 阶段钓鱼物理状态："idle" | "casting" | "waiting" | "biting" | "reeling"
    var fishPhaseState = React.useState("idle");
    var fishPhase = fishPhaseState[0];
    var setFishPhase = fishPhaseState[1];

    var reelHudState = React.useState({ progress: 0, tension: 20, statusText: "" });
    var reelHud = reelHudState[0];
    var setReelHud = reelHudState[1];

    // 磨砂漫画气泡状态（名士头顶浮动，不喧宾夺主）
    var comicBubbleState = React.useState(null); // { speaker, text, ts }
    var comicBubble = comicBubbleState[0];
    var setComicBubble = comicBubbleState[1];
    var comicTimerRef = React.useRef(null);

    var canvasRef = React.useRef(null);
    var simRef = React.useRef({
      phase: "idle",
      phaseStart: 0,
      waitDuration: 2200,
      biteWindow: 2600,
      nibbleAt: 1000,
      nibbled: false,
      targetX: 0.46,
      targetY: 0.56,
      bobberX: 0.46,
      bobberY: 0.56,
      isHoldingReel: false,
      reelProgress: 0,
      reelTension: 22,
      perfectTicks: 0,
      totalReelTicks: 0,
      fishPullPhase: 0,
      ripples: [],
      splashes: [],
      shadowAngle: 0,
      shadowDist: 75
    });

    // 刚刚钓起的高光弹窗卡片（含宝箱点击开箱动画）
    var revealState = React.useState(null);
    var lastReveal = revealState[0];
    var setLastReveal = revealState[1];

    var chatInputState = React.useState("");
    var chatInput = chatInputState[0];
    var setChatInput = chatInputState[1];

    var aiBusyState = React.useState(false);
    var isAiBusy = aiBusyState[0];
    var setIsAiBusy = aiBusyState[1];

    var reliefIdxState = React.useState(0);
    var reliefIdx = reliefIdxState[0];
    var setReliefIdx = reliefIdxState[1];

    var myPersona = React.useMemo(getActiveUserPersona, []);
    var userDisplayName = (myPersona && myPersona.name) || "我";

    var showComicBubble = React.useCallback(function (speaker, text) {
      if (!text) return;
      setComicBubble({ speaker: speaker || "", text: text, ts: Date.now() });
      if (comicTimerRef.current) clearTimeout(comicTimerRef.current);
      comicTimerRef.current = setTimeout(function () { setComicBubble(null); }, 6500);
    }, []);

    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var loaded = await loadPondSave();
        var raw = [];
        try {
          if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
            raw = (await global.chatCharacterStore.getAll()) || [];
          } else if (global.localStorage) {
            raw = JSON.parse(global.localStorage.getItem("t8_chat_list") || "[]");
          }
        } catch (_) {}
        var singles = raw.filter(isValidSingleCharacter);
        if (cancelled) return;
        setCharacters(singles);
        if ((!loaded.companionIds || loaded.companionIds.length === 0) && singles.length > 0) {
          loaded.companionIds = [String(singles[0].id)];
        }
        setSave(loaded);
      })();
      return function () { cancelled = true; };
    }, []);

    var commitSave = React.useCallback(function (updater) {
      setSave(function (prev) {
        var next = typeof updater === "function" ? updater(prev) : updater;
        persistPondSave(next);
        return next;
      });
    }, []);

    var seasonId = SEASON_ORDER[save.seasonIdx % 4] || "spring";
    var seasonObj = data.SEASONS[seasonId] || { name: "春", description: "" };
    var spotObj = data.LOCATIONS[save.currentSpot] || Object.values(data.LOCATIONS)[0] || { name: "月光池塘", image: "assets/rainholm_fish/pond_bg.png", description: "" };

    var activeCompanions = React.useMemo(function () {
      return (save.companionIds || []).map(function (id) {
        return characters.find(function (c) { return String(c.id) === String(id); });
      }).filter(Boolean);
    }, [save.companionIds, characters]);

    // 让一位同塘名士公平抛一竿（锁定 Good 手感）
    var runCompanionTurn = function (baseSave) {
      if (activeCompanions.length === 0) return baseSave;
      var comp = activeCompanions[Math.floor(Math.random() * activeCompanions.length)];
      var res = rollCatch({
        spotId: baseSave.currentSpot,
        seasonId: SEASON_ORDER[baseSave.seasonIdx % 4],
        baitId: "basic_worm",
        isDive: false,
        quality: "good"
      });
      var line = "";
      var compKey = String(comp.id);
      var nextCompBaskets = Object.assign({}, baseSave.companionBaskets || {});
      var prevCb = nextCompBaskets[compKey] || { charId: comp.id, charName: comp.name, catches: [], totalPoints: 0, note: "" };
      var nextCatches = (prevCb.catches || []).slice();
      var nextTotal = prevCb.totalPoints || 0;

      if (res.kind === "fish") {
        var rLbl = (data.RARITY[res.fish.rarity] && data.RARITY[res.fish.rarity].label) || "";
        line = comp.name + " 在身旁稳稳起竿，钓获【" + rLbl + " · " + res.fish.name + "】（" + res.size + res.sizeUnit + "）！";
        showComicBubble(comp.name, "刚起了一尾" + res.fish.name + "（" + res.size + res.sizeUnit + "），手感不错。");
        nextCatches.unshift({
          uid: "cc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 4),
          kind: "fish",
          id: res.fish.id,
          name: res.fish.name,
          rarity: res.fish.rarity,
          size: res.size,
          sizeUnit: res.sizeUnit,
          value: res.value,
          image: res.fish.image,
          spotName: (data.LOCATIONS[baseSave.currentSpot] && data.LOCATIONS[baseSave.currentSpot].name) || "月光池塘",
          ts: Date.now()
        });
        nextTotal += (res.value || 0);
      } else if (res.kind === "item") {
        line = comp.name + " 顺手捞起一件水底奇珍【" + res.item.name + "】。";
        showComicBubble(comp.name, "咦？水底竟勾上来一件" + res.item.name + "。");
        nextCatches.unshift({
          uid: "cc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 4),
          kind: "item",
          id: res.item.id,
          name: res.item.name,
          rarity: "rare",
          value: res.item.value || 60,
          image: res.item.image,
          spotName: (data.LOCATIONS[baseSave.currentSpot] && data.LOCATIONS[baseSave.currentSpot].name) || "月光池塘",
          ts: Date.now()
        });
        nextTotal += (res.item.value || 60);
      } else {
        line = comp.name + " 盯着水面打了个哈欠，鱼漂轻轻晃了一下。";
      }
      nextCompBaskets[compKey] = Object.assign({}, prevCb, {
        charId: comp.id,
        charName: comp.name,
        catches: nextCatches.slice(0, 40),
        totalPoints: nextTotal,
        updatedAt: Date.now()
      });
      return Object.assign({}, baseSave, {
        companionBaskets: nextCompBaskets,
        feed: [{ id: "comp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 4), kind: "companion", speaker: comp.name, text: line, ts: Date.now() }].concat(baseSave.feed || []).slice(0, 60)
      });
    };

    var executeCastOrDive = React.useCallback(function (isDive, quality) {
      var curBaitCount = (save.baits && save.baits[save.activeBait]) || 0;
      if (!isDive && curBaitCount <= 0) {
        var totalBaits = Object.values(save.baits || {}).reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
        if (totalBaits === 0 && save.points < 10) {
          setReliefIdx(Math.floor(Math.random() * RELIEF_QUIZ.length));
          setActiveModal("relief");
        } else {
          setActiveModal("shop");
        }
        return;
      }
      if (isDive && (save.oxygen || 0) <= 0) {
        setActiveModal("shop");
        return;
      }

      var curSeasonId = SEASON_ORDER[save.seasonIdx % 4];
      var res = rollCatch({
        spotId: save.currentSpot,
        seasonId: curSeasonId,
        baitId: save.activeBait,
        isDive: isDive,
        quality: quality
      });

      var ambList = spotObj.ambience || [];
      var ambLine = ambList.length > 0 ? ambList[Math.floor(Math.random() * ambList.length)] : "";

      commitSave(function (prev) {
        var nextBaits = Object.assign({}, prev.baits);
        var nextOxygen = prev.oxygen || 0;
        if (isDive) nextOxygen = Math.max(0, nextOxygen - 1);
        else nextBaits[prev.activeBait] = Math.max(0, (nextBaits[prev.activeBait] || 0) - 1);

        var nextBasket = (prev.basket || []).slice();
        var nextDexFish = Object.assign({}, prev.dexFish);
        var nextDexItems = Object.assign({}, prev.dexItems);
        var nextPoints = prev.points || 0;
        var feedText = "";
        var isNewDex = false;
        var isNewRecord = false;

        if (res.kind === "fish") {
          var f = res.fish;
          var prevRec = nextDexFish[f.id];
          isNewDex = !prevRec;
          isNewRecord = Boolean(prevRec && res.size > (prevRec.maxSize || 0));
          nextDexFish[f.id] = {
            count: ((prevRec && prevRec.count) || 0) + 1,
            maxSize: Math.max((prevRec && prevRec.maxSize) || 0, res.size),
            firstAt: (prevRec && prevRec.firstAt) || Date.now()
          };
          if (isNewDex) nextPoints += 20;
          nextBasket.unshift({
            uid: "b_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
            kind: "fish",
            id: f.id,
            name: f.name,
            rarity: f.rarity,
            size: res.size,
            sizeUnit: res.sizeUnit,
            value: res.value,
            image: f.image,
            description: f.description || ""
          });
          var rLabel = (data.RARITY[f.rarity] && data.RARITY[f.rarity].label) || "";
          feedText = userDisplayName + (isDive ? " 潜入水底捕获" : (quality === "perfect" ? " 绝妙起竿钓获" : " 钓获")) +
            "【" + rLabel + " · " + f.name + "】" + res.size + res.sizeUnit + "（估价 " + res.value + " 点）" + (isNewDex ? " · 新图鉴 +20点！" : "");
          setLastReveal({ kind: "fish", fish: f, size: res.size, sizeUnit: res.sizeUnit, value: res.value, quality: quality, isNewDex: isNewDex, isNewRecord: isNewRecord, ambience: ambLine });
        } else if (res.kind === "item") {
          var it = res.item;
          isNewDex = !nextDexItems[it.id];
          nextDexItems[it.id] = { count: ((nextDexItems[it.id] && nextDexItems[it.id].count) || 0) + 1, firstAt: (nextDexItems[it.id] && nextDexItems[it.id].firstAt) || Date.now() };
          if (isNewDex) nextPoints += 20;
          nextBasket.unshift({
            uid: "b_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
            kind: "item",
            id: it.id,
            name: it.name,
            rarity: "rare",
            value: it.value || 60,
            image: it.image,
            description: it.description || ""
          });
          feedText = userDisplayName + " 在水底发现奇珍【" + it.name + "】（估价 " + (it.value || 60) + " 点）！";
          setLastReveal({ kind: "item", item: it, isNewDex: isNewDex, ambience: ambLine });
        } else if (res.kind === "chest") {
          var tr = res.treasure;
          if (tr) {
            isNewDex = !nextDexItems[tr.id];
            nextDexItems[tr.id] = { count: ((nextDexItems[tr.id] && nextDexItems[tr.id].count) || 0) + 1, firstAt: (nextDexItems[tr.id] && nextDexItems[tr.id].firstAt) || Date.now() };
            nextBasket.unshift({
              uid: "b_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
              kind: "item",
              id: tr.id,
              name: tr.name,
              rarity: "epic",
              value: tr.value || 100,
              image: tr.image,
              description: tr.description || ""
            });
          }
          nextPoints += res.bonusPoints;
          var chestVaultNote = "";
          if (global.FishingPondBridgeEngine && typeof global.FishingPondBridgeEngine.creditVaultThirtyPercent === "function") {
            var cv = global.FishingPondBridgeEngine.creditVaultThirtyPercent(res.bonusPoints, "寻霖垂钓 · 开启【" + res.chestName + "】三成分润");
            if (cv && cv.credited > 0) chestVaultNote = "（金库同步 +" + cv.credited + " 金）";
          }
          feedText = userDisplayName + " 潜水捞起【" + res.chestName + "】，获得 " + res.bonusPoints + " 点" + (tr ? (" 与【" + tr.name + "】") : "") + chestVaultNote + "！";
          setLastReveal({ kind: "chest", chestName: res.chestName, closedImage: res.closedImage, openImage: res.openImage, opened: false, treasure: tr, bonusPoints: res.bonusPoints, ambience: ambLine });
        }

        var nextCastsInSeason = (prev.castsInSeason || 0) + 1;
        var nextSeasonIdx = prev.seasonIdx || 0;
        if (nextCastsInSeason >= 20) {
          nextCastsInSeason = 0;
          nextSeasonIdx = (nextSeasonIdx + 1) % 4;
        }

        var updated = Object.assign({}, prev, {
          points: nextPoints,
          baits: nextBaits,
          oxygen: nextOxygen,
          basket: nextBasket.slice(0, 120),
          dexFish: nextDexFish,
          dexItems: nextDexItems,
          castsInSeason: nextCastsInSeason,
          seasonIdx: nextSeasonIdx,
          totalCasts: (prev.totalCasts || 0) + 1,
          feed: [{ id: "u_" + Date.now(), kind: "catch", text: feedText, ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
        });

        // 55% 概率同塘名士也同步起一竿
        if (Math.random() < 0.55) {
          updated = runCompanionTurn(updated);
        }
        return updated;
      });
    }, [save, spotObj, data, commitSave, userDisplayName, activeCompanions]);

    var executeCastOrDiveRef = React.useRef(executeCastOrDive);
    executeCastOrDiveRef.current = executeCastOrDive;

    // 真实钓鱼主操作（抛竿 -> 候鱼 -> 黑漂提竿 -> 长按溜鱼收线）
    var handleCastOrHookAction = function () {
      var sim = simRef.current;
      if (sim.phase === "idle") {
        var curBaitCount = (save.baits && save.baits[save.activeBait]) || 0;
        if (curBaitCount <= 0) {
          executeCastOrDive(false, "good");
          return;
        }
        setLastReveal(null);
        sim.phase = "casting";
        sim.phaseStart = Date.now();
        sim.targetX = 0.34 + Math.random() * 0.28;
        sim.targetY = 0.48 + Math.random() * 0.14;
        sim.bobberX = sim.targetX;
        sim.bobberY = sim.targetY;
        sim.waitDuration = 1600 + Math.random() * 1900;
        sim.nibbleAt = sim.waitDuration * (0.45 + Math.random() * 0.25);
        sim.nibbled = false;
        sim.shadowDist = 78;
        sim.shadowAngle = Math.random() * Math.PI * 2;
        sim.ripples = [];
        sim.splashes = [];
        setFishPhase("casting");
        setReelHud({ progress: 0, tension: 20, statusText: "甩竿抛线..." });
        playPondSound("cast");
      } else if (sim.phase === "waiting") {
        // 提前收竿取消
        sim.phase = "idle";
        setFishPhase("idle");
        setReelHud({ progress: 0, tension: 20, statusText: "" });
      } else if (sim.phase === "biting") {
        // 精准提竿进入溜鱼拉锯阶段！
        sim.phase = "reeling";
        sim.phaseStart = Date.now();
        sim.reelProgress = 22;
        sim.reelTension = 36;
        sim.perfectTicks = 0;
        sim.totalReelTicks = 0;
        sim.isHoldingReel = true;
        setFishPhase("reeling");
        setReelHud({ progress: 22, tension: 36, statusText: "按住收线溜鱼 · 莫让张力爆红！" });
        playPondSound("bite");
      }
    };

    var setHoldingReel = function (holding) {
      var sim = simRef.current;
      if (sim.phase === "reeling") {
        sim.isHoldingReel = holding;
      } else if (holding && (sim.phase === "idle" || sim.phase === "biting")) {
        handleCastOrHookAction();
      }
    };

    // ==================== 全屏透明 Canvas 真实钓鱼物理与动画循环 ====================
    React.useEffect(function () {
      var canvas = canvasRef.current;
      if (!canvas) return;
      var ctx = canvas.getContext("2d");
      var rafId = 0;
      var frame = 0;

      var resize = function () {
        if (!canvas) return;
        var rect = canvas.getBoundingClientRect();
        var dpr = Math.min(global.devicePixelRatio || 1, 2);
        var w = Math.max(300, Math.round(rect.width || global.innerWidth || 390));
        var h = Math.max(400, Math.round(rect.height || global.innerHeight || 720));
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
          canvas.width = w * dpr;
          canvas.height = h * dpr;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      };
      resize();
      global.addEventListener && global.addEventListener("resize", resize);

      var addRipple = function (x, y, maxR) {
        simRef.current.ripples.push({ x: x, y: y, r: 4, maxR: maxR || 46, life: 1 });
      };
      var addSplash = function (x, y, count) {
        for (var i = 0; i < (count || 10); i++) {
          var a = -Math.PI * (0.15 + Math.random() * 0.7);
          var sp = 1.6 + Math.random() * 3.2;
          simRef.current.splashes.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2, life: 1 });
        }
      };

      var loop = function () {
        frame++;
        resize();
        var rect = canvas.getBoundingClientRect();
        var W = rect.width || global.innerWidth || 390;
        var H = rect.height || global.innerHeight || 720;
        ctx.clearRect(0, 0, W, H);

        var sim = simRef.current;
        var now = Date.now();
        var elapsed = now - sim.phaseStart;

        var bx = sim.bobberX * W;
        var by = sim.bobberY * H;

        // 鱼竿手握基点（右下角）
        var rodBaseX = W * 0.94;
        var rodBaseY = H * 0.88;
        var rodTipX = W * 0.68;
        var rodTipY = H * 0.44;
        var rodBend = 0;

        if (sim.phase === "idle") {
          rodTipX = W * 0.74 + Math.sin(frame * 0.025) * 4;
          rodTipY = H * 0.47 + Math.cos(frame * 0.025) * 3;
        } else if (sim.phase === "casting") {
          var t = Math.min(1, elapsed / 620);
          if (t < 0.35) {
            // 后扬蓄力
            var p1 = t / 0.35;
            rodTipX = W * (0.74 + 0.16 * p1);
            rodTipY = H * (0.47 - 0.12 * p1);
          } else {
            // 向前挥竿甩出抛物线
            var p2 = (t - 0.35) / 0.65;
            var ease = 1 - Math.pow(1 - p2, 3);
            rodTipX = W * (0.90 - 0.25 * ease);
            rodTipY = H * (0.35 + 0.12 * ease);
            bx = rodTipX + (sim.targetX * W - rodTipX) * ease;
            by = rodTipY + (sim.targetY * H - rodTipY) * ease - Math.sin(ease * Math.PI) * 95;
          }
          if (t >= 1) {
            sim.phase = "waiting";
            sim.phaseStart = now;
            setFishPhase("waiting");
            setReelHud({ progress: 0, tension: 20, statusText: "静候鱼讯..." });
            addRipple(sim.targetX * W, sim.targetY * H, 58);
            addSplash(sim.targetX * W, sim.targetY * H, 12);
            playPondSound("plop");
          }
        } else if (sim.phase === "waiting") {
          rodTipX = W * 0.65 + Math.sin(frame * 0.03) * 3;
          rodTipY = H * 0.47 + Math.sin(frame * 0.04) * 2;
          sim.shadowDist = Math.max(8, 78 * (1 - elapsed / sim.waitDuration));
          if (!sim.nibbled && elapsed >= sim.nibbleAt) {
            sim.nibbled = true;
            addRipple(bx, by, 30);
          }
          if (frame % 48 === 0) addRipple(bx, by, 26);
          if (elapsed >= sim.waitDuration) {
            sim.phase = "biting";
            sim.phaseStart = now;
            setFishPhase("biting");
            setReelHud({ progress: 0, tension: 30, statusText: "黑漂咬钩！速点提竿！" });
            addRipple(bx, by, 64);
            addSplash(bx, by, 14);
            playPondSound("bite");
          }
        } else if (sim.phase === "biting") {
          rodBend = 26 + Math.sin(frame * 0.65) * 10;
          rodTipX = W * 0.63 + Math.sin(frame * 0.6) * 4;
          rodTipY = H * 0.50 + Math.abs(Math.sin(frame * 0.55)) * 12;
          by = sim.targetY * H + 12 + Math.sin(frame * 0.7) * 5;
          if (frame % 14 === 0) {
            addRipple(bx, by, 42);
            addSplash(bx, by, 6);
          }
          if (elapsed > sim.biteWindow) {
            // 错失咬钩时机，鱼儿脱钩游走
            sim.phase = "idle";
            setFishPhase("idle");
            setReelHud({ progress: 0, tension: 20, statusText: "" });
            showComicBubble("", "鱼儿试探了一口见未提竿，甩尾游走了。");
          }
        } else if (sim.phase === "reeling") {
          sim.fishPullPhase += 0.08;
          var surge = Math.sin(sim.fishPullPhase) > 0.55 ? 0.62 : 0.22;
          if (sim.isHoldingReel) {
            sim.reelProgress = Math.min(100, sim.reelProgress + 0.85);
            sim.reelTension = Math.min(100, sim.reelTension + 0.72 + surge * 0.55);
          } else {
            sim.reelProgress = Math.max(5, sim.reelProgress - 0.16);
            sim.reelTension = Math.max(10, sim.reelTension - 1.15);
          }
          sim.totalReelTicks++;
          if (sim.reelTension >= 35 && sim.reelTension <= 82) sim.perfectTicks++;

          // 鱼被逐渐拉近水面下方
          var pullFrac = sim.reelProgress / 100;
          bx = (sim.targetX * W) + (W * 0.55 - sim.targetX * W) * pullFrac * 0.55 + Math.sin(frame * 0.35) * (14 * (1 - pullFrac * 0.4));
          by = (sim.targetY * H) + (H * 0.66 - sim.targetY * H) * pullFrac * 0.65 + Math.cos(frame * 0.45) * 6;
          rodBend = 28 + (sim.reelTension / 100) * 44;
          rodTipX = W * 0.62 - (sim.reelTension / 100) * 16;
          rodTipY = H * 0.46 + (sim.reelTension / 100) * 26;

          if (frame % 9 === 0) {
            addRipple(bx, by, 38);
            addSplash(bx, by, 5);
          }
          if (frame % 4 === 0) {
            setReelHud({
              progress: Math.round(sim.reelProgress),
              tension: Math.round(sim.reelTension),
              statusText: sim.reelTension > 82 ? "鱼线紧绷！松手泄力！" : (sim.isHoldingReel ? "正在用力收线..." : "按住水面/按钮继续收线！")
            });
          }

          if (sim.reelTension >= 100) {
            // 爆红断线，轻微保护：扣1饵但不卡死
            sim.phase = "idle";
            sim.isHoldingReel = false;
            setFishPhase("idle");
            setReelHud({ progress: 0, tension: 20, statusText: "" });
            showComicBubble("", "鱼线绷得太紧，大鱼挣脱鱼钩潜回深水了！");
          } else if (sim.reelProgress >= 100) {
            var perfectRatio = sim.totalReelTicks > 0 ? (sim.perfectTicks / sim.totalReelTicks) : 0;
            var quality = perfectRatio >= 0.42 ? "perfect" : "good";
            sim.phase = "idle";
            sim.isHoldingReel = false;
            setFishPhase("idle");
            setReelHud({ progress: 0, tension: 20, statusText: "" });
            playPondSound("catch");
            executeCastOrDiveRef.current(false, quality);
          }
        }

        // 1. 绘制水下靠近的鱼影（waiting 阶段）
        if (sim.phase === "waiting") {
          var sx = bx + Math.cos(sim.shadowAngle) * sim.shadowDist;
          var sy = by + Math.sin(sim.shadowAngle) * (sim.shadowDist * 0.55);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(Math.atan2(by - sy, bx - sx));
          ctx.fillStyle = "rgba(10, 18, 22, 0.34)";
          ctx.beginPath();
          ctx.ellipse(0, 0, 18, 6.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-16, 0);
          ctx.lineTo(-26, -6 + Math.sin(frame * 0.25) * 3);
          ctx.lineTo(-26, 6 + Math.sin(frame * 0.25) * 3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // 2. 绘制水面扩散涟漪
        for (var ri = sim.ripples.length - 1; ri >= 0; ri--) {
          var rp = sim.ripples[ri];
          rp.r += 0.9;
          rp.life -= 0.02;
          if (rp.life <= 0) { sim.ripples.splice(ri, 1); continue; }
          ctx.save();
          ctx.strokeStyle = "rgba(255, 250, 235, " + (rp.life * 0.65).toFixed(2) + ")";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.42, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // 3. 绘制水花颗粒
        for (var si = sim.splashes.length - 1; si >= 0; si--) {
          var sp = sim.splashes[si];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vy += 0.16;
          sp.life -= 0.035;
          if (sp.life <= 0) { sim.splashes.splice(si, 1); continue; }
          ctx.save();
          ctx.fillStyle = "rgba(255, 252, 245, " + (sp.life * 0.85).toFixed(2) + ")";
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 4. 绘制鱼线与红白浮漂（casting / waiting / biting / reeling）
        if (sim.phase !== "idle") {
          var floatBob = sim.phase === "waiting" ? Math.sin(frame * 0.12) * 3.5 : 0;
          var curBy = by + floatBob;

          ctx.save();
          ctx.strokeStyle = sim.phase === "reeling" && sim.reelTension > 80
            ? "rgba(255, 130, 100, 0.92)"
            : "rgba(248, 244, 232, 0.78)";
          ctx.lineWidth = sim.phase === "reeling" ? 1.6 : 1.15;
          ctx.beginPath();
          ctx.moveTo(rodTipX, rodTipY);
          if (sim.phase === "reeling") {
            ctx.lineTo(bx, curBy);
          } else {
            ctx.quadraticCurveTo((rodTipX + bx) * 0.5, Math.max(rodTipY, curBy) + 28, bx, curBy);
          }
          ctx.stroke();
          ctx.restore();

          // 红白浮漂（黑漂时沉入水下仅露微尖）
          if (sim.phase !== "reeling") {
            ctx.save();
            ctx.translate(bx, curBy);
            ctx.fillStyle = "#D94C3D";
            ctx.beginPath();
            ctx.ellipse(0, -4, 4.2, 6.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#FAF6EE";
            ctx.beginPath();
            ctx.ellipse(0, 1.5, 4.0, 4.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#FFF5CC";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, -10);
            ctx.lineTo(0, -17);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 5. 绘制右侧古风竹制鱼竿（带自然弹性弯曲与竹节）
        ctx.save();
        var ctrlX = (rodBaseX + rodTipX) * 0.52 + rodBend * 0.4;
        var ctrlY = (rodBaseY + rodTipY) * 0.45 - rodBend * 0.85;
        ctx.strokeStyle = "#3B2818";
        ctx.lineWidth = 7;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(rodBaseX, rodBaseY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, rodTipX, rodTipY);
        ctx.stroke();

        ctx.strokeStyle = "#BFA06A";
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(rodBaseX, rodBaseY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, rodTipX, rodTipY);
        ctx.stroke();

        // 竿尖金环
        ctx.fillStyle = "#F4D694";
        ctx.beginPath();
        ctx.arc(rodTipX, rodTipY, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        rafId = global.requestAnimationFrame(loop);
      };

      rafId = global.requestAnimationFrame(loop);
      return function () {
        global.cancelAnimationFrame(rafId);
        global.removeEventListener && global.removeEventListener("resize", resize);
      };
    }, [showComicBubble]);

    var handleSendPondChat = async function (overrideText) {
      var text = String(overrideText || chatInput || "").trim();
      if (!text || isAiBusy) return;
      if (activeCompanions.length === 0) {
        setActiveModal("companions");
        return;
      }
      setChatInput("");
      commitSave(function (prev) {
        return Object.assign({}, prev, {
          feed: [{ id: "me_" + Date.now(), kind: "chat_me", text: userDisplayName + "：" + text, ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
        });
      });

      if (typeof global.sendToLLM !== "function") return;
      var targetComp = activeCompanions[Math.floor(Math.random() * activeCompanions.length)];
      setIsAiBusy(true);
      try {
        var worldCtx = "";
        if (typeof global.getWorldBookContext === "function") {
          try { worldCtx = await global.getWorldBookContext(); } catch (_) {}
        }
        var built = buildPondChatPrompt({
          charObj: targetComp,
          myPersona: myPersona,
          spotName: spotObj.name,
          seasonName: seasonObj.name,
          recentFeed: save.feed || [],
          worldContext: worldCtx,
          userSay: text
        });
        await new Promise(function (resolve) {
          global.sendToLLM(
            [{ role: "system", content: built.sysPrompt }, { role: "user", content: built.userPrompt }],
            null,
            function (reply) {
              var clean = String(reply || "").trim().slice(0, 140) || "水面起了波纹，快看鱼漂。";
              commitSave(function (prev) {
                return Object.assign({}, prev, {
                  feed: [{ id: "ai_" + Date.now(), kind: "chat_ai", speaker: targetComp.name, text: targetComp.name + "：" + clean, ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
                });
              });
              showComicBubble(targetComp.name, clean);
              resolve();
            },
            function () { resolve(); }
          );
        });
      } finally {
        setIsAiBusy(false);
      }
    };

    var totalFishSpecies = Object.keys(data.FISH || {}).length;
    var unlockedFishCount = Object.keys(save.dexFish || {}).length;
    var totalItemSpecies = Object.keys(data.ITEMS || {}).length;
    var unlockedItemCount = Object.keys(save.dexItems || {}).length;
    var curBaitObj = data.BAITS[save.activeBait] || Object.values(data.BAITS)[0] || { id: "basic_worm", name: "普通蚯蚓", image: "assets/rainholm_fish/shop/basic_worm.png" };
    var curBaitQty = (save.baits && save.baits[curBaitObj.id]) || 0;

    var glassDark = {
      background: "rgba(18, 22, 26, 0.48)",
      backdropFilter: "blur(10px)",
      WebkitBackdropFilter: "blur(10px)",
      border: "1px solid rgba(255, 255, 255, 0.2)",
      color: "#FAF6EE"
    };
    var glassLight = {
      background: "rgba(255, 252, 246, 0.76)",
      backdropFilter: "blur(10px)",
      WebkitBackdropFilter: "blur(10px)",
      border: "1px solid rgba(255, 255, 255, 0.52)",
      color: "#332B22"
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9996,
          background: "#12181B",
          color: "#FAF6EE",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif",
          overflow: "hidden",
          userSelect: "none"
        }
      },
      // ==================== 1. 完整全屏实景钓点背景（绝不分屏！） ====================
      React.createElement("div", {
        style: {
          position: "absolute",
          inset: 0,
          backgroundImage: "url('" + spotObj.image + "')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          transition: "background-image 0.5s ease"
        }
      }),
      // 极轻边缘暗角，保留 90% 画面通透度
      React.createElement("div", {
        style: {
          position: "absolute",
          inset: 0,
          background: "linear-gradient(180deg, rgba(12,16,20,0.42) 0%, rgba(12,16,20,0.04) 24%, rgba(12,16,20,0.04) 72%, rgba(12,16,20,0.52) 100%)",
          pointerEvents: "none"
        }
      }),

      // ==================== 2. 全屏透明物理钓鱼画布（抛竿弧线/鱼线/浮漂/水花/竹竿弯曲） ====================
      React.createElement("canvas", {
        ref: canvasRef,
        onPointerDown: function () { setHoldingReel(true); },
        onPointerUp: function () { setHoldingReel(false); },
        onPointerCancel: function () { setHoldingReel(false); },
        onPointerLeave: function () { setHoldingReel(false); },
        style: {
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          touchAction: "none",
          zIndex: 4,
          cursor: fishPhase === "biting" || fishPhase === "reeling" ? "pointer" : "default"
        }
      }),

      // ==================== 3. 顶部磨砂悬浮极简 HUD（2行流式，不遮挡水面） ====================
      React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            top: "max(10px, env(safe-area-inset-top))",
            left: "10px",
            right: "10px",
            zIndex: 20,
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            pointerEvents: "none"
          }
        },
        // Row 1：左 [退出 + 钓点 + 季节] | 右 [点数 + 致谢]
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px", minWidth: 0 } },
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); if (onClose) onClose(); },
              style: Object.assign({}, glassDark, { padding: "5px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" })
            }, "← 退出"),
            React.createElement("button", {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setActiveModal("spots"); },
              style: Object.assign({}, glassDark, { display: "inline-flex", alignItems: "center", gap: "4px", padding: "5px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" })
            }, iconMapPin(React, 12, "#F4D694"), spotObj.name + " ›"),
            React.createElement("button", {
              type: "button",
              onClick: function (e) {
                e.stopPropagation();
                commitSave(function (prev) { return Object.assign({}, prev, { seasonIdx: ((prev.seasonIdx || 0) + 1) % 4, castsInSeason: 0 }); });
              },
              style: Object.assign({}, glassDark, { padding: "5px 8px", borderRadius: "999px", fontSize: "11px", fontWeight: "bold", color: "#F4D694", cursor: "pointer", whiteSpace: "nowrap" })
            }, seasonObj.name)
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px", flexShrink: 0 } },
            React.createElement("div", { style: Object.assign({}, glassDark, { padding: "5px 9px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "bold", color: "#F4D694", whiteSpace: "nowrap" }) }, save.points + " 点"),
            React.createElement("button", {
              type: "button",
              title: "致谢与非商许可",
              onClick: function (e) { e.stopPropagation(); setActiveModal("credits"); },
              style: Object.assign({}, glassDark, { width: "28px", height: "28px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" })
            }, iconInfo(React, 13, "#FAF6EE"))
          )
        ),
        // Row 2：左 [同塘名士头像席位] | 右 [图鉴 / 鱼篓 / 渔具铺 / 塘史]
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function (e) { e.stopPropagation(); setActiveModal("companions"); },
              style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "4px", padding: "4px 9px", borderRadius: "999px", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" })
            },
            activeCompanions.length > 0
              ? React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "3px" } },
                  activeCompanions.map(function (c) { return React.createElement("span", { key: c.id }, renderAvatarNode(React, c, 20)); }),
                  React.createElement("span", { style: { marginLeft: "2px" } }, "同塘")
                )
              : React.createElement("span", { style: { display: "inline-flex", alignItems: "center", gap: "4px" } }, iconUsers(React, 12, "#332B22"), "邀名士")
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px", flexShrink: 0 } },
            React.createElement("button", { type: "button", onClick: function (e) { e.stopPropagation(); setActiveModal("dex"); }, style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "3px", padding: "4px 8px", borderRadius: "999px", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, iconBook(React, 11, "#332B22"), "图鉴 " + unlockedFishCount),
            React.createElement("button", { type: "button", onClick: function (e) { e.stopPropagation(); setActiveModal("basket"); }, style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "3px", padding: "4px 8px", borderRadius: "999px", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, iconBasket(React, 11, "#332B22"), "篓(" + (save.basket || []).length + ")"),
            React.createElement("button", { type: "button", onClick: function (e) { e.stopPropagation(); setActiveModal("shop"); }, style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "3px", padding: "4px 8px", borderRadius: "999px", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, iconShop(React, 11, "#332B22"), "铺"),
            React.createElement("button", { type: "button", onClick: function (e) { e.stopPropagation(); setActiveModal("log"); }, style: Object.assign({}, glassDark, { padding: "4px 8px", borderRadius: "999px", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, "塘史")
          )
        ),

        // ==================== 4. 磨砂透明漫画气泡（紧贴名士头像下方浮现，不喧宾夺主！） ====================
        comicBubble && React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); setComicBubble(null); },
            style: {
              alignSelf: "flex-start",
              position: "relative",
              marginTop: "6px",
              marginLeft: "6px",
              maxWidth: "min(270px, 76vw)",
              padding: "8px 12px",
              borderRadius: "14px",
              background: "rgba(255, 252, 246, 0.72)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              border: "1px solid rgba(255, 255, 255, 0.56)",
              boxShadow: "0 6px 20px rgba(10, 14, 18, 0.18)",
              color: "#2E261E",
              fontSize: "12px",
              lineHeight: "1.52",
              pointerEvents: "auto",
              cursor: "pointer"
            }
          },
          // 漫画气泡左上角小三角尾翼
          React.createElement("div", {
            style: {
              position: "absolute",
              top: "-6px",
              left: "18px",
              width: "10px",
              height: "10px",
              background: "rgba(255, 252, 246, 0.78)",
              borderLeft: "1px solid rgba(255, 255, 255, 0.56)",
              borderTop: "1px solid rgba(255, 255, 255, 0.56)",
              transform: "rotate(45deg)"
            }
          }),
          comicBubble.speaker && React.createElement("div", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#6E5233", marginBottom: "2px" } }, comicBubble.speaker),
          React.createElement("div", null, comicBubble.text)
        )
      ),

      // ==================== 5. 溜鱼张力条与实时咬钩提示（磨砂悬浮于水面中下） ====================
      (fishPhase === "waiting" || fishPhase === "biting" || fishPhase === "reeling") && React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            left: "50%",
            bottom: "132px",
            transform: "translateX(-50%)",
            zIndex: 18,
            width: "min(270px, 82vw)",
            padding: "10px 14px",
            borderRadius: "16px",
            background: "rgba(18, 22, 26, 0.62)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            border: "1px solid " + (fishPhase === "biting" ? "rgba(244,214,148,0.85)" : "rgba(255,255,255,0.22)"),
            textAlign: "center",
            pointerEvents: "none"
          }
        },
        React.createElement(
          "div",
          { style: { fontSize: "12px", fontWeight: "bold", color: fishPhase === "biting" ? "#FFE082" : "#FAF6EE", letterSpacing: "0.6px" } },
          reelHud.statusText || "静候鱼讯..."
        ),
        fishPhase === "reeling" && React.createElement(
          "div",
          { style: { marginTop: "8px", display: "flex", flexDirection: "column", gap: "6px" } },
          // 收线进度条
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px" } },
            React.createElement("span", { style: { fontSize: "10px", color: "#D6CFC3", width: "26px" } }, "收线"),
            React.createElement(
              "div",
              { style: { flex: 1, height: "7px", borderRadius: "999px", background: "rgba(255,255,255,0.18)", overflow: "hidden" } },
              React.createElement("div", { style: { width: reelHud.progress + "%", height: "100%", background: "linear-gradient(90deg, #7BC6A4, #F4D694)", transition: "width 0.08s linear" } })
            )
          ),
          // 鱼线张力条（35..82 为黄金张力区）
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px" } },
            React.createElement("span", { style: { fontSize: "10px", color: "#D6CFC3", width: "26px" } }, "张力"),
            React.createElement(
              "div",
              { style: { position: "relative", flex: 1, height: "7px", borderRadius: "999px", background: "rgba(255,255,255,0.18)", overflow: "hidden" } },
              React.createElement("div", { style: { position: "absolute", left: "35%", width: "47%", top: 0, bottom: 0, background: "rgba(244,214,148,0.28)" } }),
              React.createElement("div", { style: { width: reelHud.tension + "%", height: "100%", background: reelHud.tension > 82 ? "#E85A4F" : "#F4D694", transition: "width 0.08s linear" } })
            )
          )
        )
      ),

      // ==================== 6. 鱼获 / 宝箱磨砂浮卡（居中弹出，轻触收起不挡景） ====================
      lastReveal && React.createElement(
        "div",
        {
          onClick: function () { setLastReveal(null); },
          style: {
            position: "absolute",
            inset: 0,
            zIndex: 25,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            background: "rgba(10, 14, 18, 0.28)"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: {
              width: "min(320px, 88vw)",
              padding: "16px",
              borderRadius: "20px",
              background: "rgba(255, 252, 246, 0.86)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              border: "1px solid rgba(255, 255, 255, 0.7)",
              boxShadow: "0 16px 40px rgba(10, 14, 18, 0.3)",
              color: "#2C2823",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "8px"
            }
          },
          React.createElement("img", {
            src: lastReveal.kind === "fish"
              ? lastReveal.fish.image
              : lastReveal.kind === "item"
                ? lastReveal.item.image
                : (lastReveal.opened ? lastReveal.openImage : lastReveal.closedImage),
            alt: "",
            onClick: function () {
              if (lastReveal.kind === "chest" && !lastReveal.opened) {
                setLastReveal(Object.assign({}, lastReveal, { opened: true }));
              }
            },
            style: { width: "104px", height: "96px", objectFit: "contain", cursor: lastReveal.kind === "chest" ? "pointer" : "default", filter: "drop-shadow(0 8px 14px rgba(0,0,0,0.18))" }
          }),
          lastReveal.kind === "fish" && React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", flexWrap: "wrap" } },
              React.createElement("span", { style: { fontSize: "16px", fontWeight: "bold" } }, lastReveal.fish.name),
              React.createElement("span", {
                style: {
                  fontSize: "10.5px", fontWeight: "bold", padding: "2px 8px", borderRadius: "999px",
                  background: (RARITY_COLORS[lastReveal.fish.rarity] || RARITY_COLORS.common).bg,
                  color: (RARITY_COLORS[lastReveal.fish.rarity] || RARITY_COLORS.common).fg
                }
              }, (data.RARITY[lastReveal.fish.rarity] && data.RARITY[lastReveal.fish.rarity].label) || "常见"),
              lastReveal.isNewDex && React.createElement("span", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#A82C24" } }, "新图鉴 +20"),
              lastReveal.quality === "perfect" && React.createElement("span", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#A66A14" } }, "绝妙溜鱼")
            ),
            React.createElement("div", { style: { fontSize: "11px", color: "#7B7265" } }, (lastReveal.fish.latin || "") + " · " + lastReveal.size + lastReveal.sizeUnit + " · 估价 " + lastReveal.value + " 点"),
            React.createElement("div", { style: { fontSize: "12px", color: "#4A4339", lineHeight: "1.55" } }, lastReveal.fish.description)
          ),
          lastReveal.kind === "item" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold", color: "#2A5A8A" } }, "水底奇珍 · " + lastReveal.item.name),
            React.createElement("div", { style: { fontSize: "12px", color: "#4A4339", lineHeight: "1.55" } }, lastReveal.item.description)
          ),
          lastReveal.kind === "chest" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold", color: "#A66A14" } }, lastReveal.chestName + (lastReveal.opened ? "（已开启）" : "（轻触宝箱开启）")),
            React.createElement("div", { style: { fontSize: "12px", color: "#4A4339", lineHeight: "1.55" } },
              lastReveal.opened
                ? ("获得 " + lastReveal.bonusPoints + " 灵玉" + (lastReveal.treasure ? (" 与奇珍【" + lastReveal.treasure.name + "】") : "") + "！")
                : "轻触上方沉箱打开看看里面藏着什么。"
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", width: "100%", marginTop: "4px" } },
            lastReveal.kind === "fish" && activeCompanions.length > 0 && React.createElement("button", {
              type: "button",
              disabled: isAiBusy,
              onClick: function () {
                var fName = lastReveal.fish.name;
                var fSize = lastReveal.size + lastReveal.sizeUnit;
                setLastReveal(null);
                handleSendPondChat("快看我刚钓到的【" + fName + "】(" + fSize + ")！");
              },
              style: { flex: 1, padding: "8px", borderRadius: "10px", border: "1px solid #CBBFA9", background: "#FAF4E8", color: "#6A5334", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
            }, "叫名士评评"),
            React.createElement("button", {
              type: "button",
              onClick: function () { setLastReveal(null); },
              style: { flex: 1, padding: "8px", borderRadius: "10px", border: "none", background: "#2C2823", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
            }, "收入鱼篓")
          )
        )
      ),

      // ==================== 7. 底部磨砂操作坞（抛竿/收线溜鱼 + 潜水 + 极简闲聊条） ====================
      React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            left: "10px",
            right: "10px",
            bottom: "max(12px, env(safe-area-inset-bottom))",
            zIndex: 20,
            display: "flex",
            flexDirection: "column",
            gap: "7px",
            maxWidth: "520px",
            margin: "0 auto"
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "7px" } },
          React.createElement(
            "button",
            {
              type: "button",
              onPointerDown: function (e) { e.stopPropagation(); setHoldingReel(true); },
              onPointerUp: function (e) { e.stopPropagation(); setHoldingReel(false); },
              onPointerCancel: function () { setHoldingReel(false); },
              onPointerLeave: function () { setHoldingReel(false); },
              style: {
                flex: 1.6,
                padding: "11px 12px",
                borderRadius: "14px",
                border: "1px solid " + (fishPhase === "biting" || fishPhase === "reeling" ? "rgba(244,214,148,0.85)" : "rgba(255,255,255,0.28)"),
                background: fishPhase === "biting"
                  ? "rgba(196, 86, 52, 0.9)"
                  : fishPhase === "reeling"
                    ? "rgba(166, 106, 20, 0.88)"
                    : "rgba(24, 28, 32, 0.72)",
                backdropFilter: "blur(10px)",
                WebkitBackdropFilter: "blur(10px)",
                color: "#FFFFFF",
                fontSize: "13px",
                fontWeight: "bold",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                cursor: "pointer"
              }
            },
            iconFish(React, 15, "#F4D694"),
            fishPhase === "idle"
              ? ("抛竿 · " + curBaitObj.name + "(" + curBaitQty + ")")
              : fishPhase === "casting"
                ? "正在甩竿..."
                : fishPhase === "waiting"
                  ? "静候鱼讯（点此收竿）"
                  : fishPhase === "biting"
                    ? "黑漂了！立刻提竿！"
                    : "按住收线 · 松开泄力"
          ),
          React.createElement(
            "button",
            {
              type: "button",
              disabled: fishPhase !== "idle",
              onClick: function (e) { e.stopPropagation(); executeCastOrDive(true, "good"); },
              style: Object.assign({}, glassLight, {
                flex: 0.9,
                padding: "11px 10px",
                borderRadius: "14px",
                fontSize: "12px",
                fontWeight: "bold",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "5px",
                cursor: fishPhase === "idle" ? "pointer" : "default",
                opacity: fishPhase === "idle" ? 1 : 0.6
              })
            },
            React.createElement("img", { src: data.OXYGEN_IMAGE, alt: "", style: { width: "16px", height: "16px", objectFit: "contain" } }),
            "潜水(" + (save.oxygen || 0) + ")"
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "6px" } },
          React.createElement("input", {
            type: "text",
            value: chatInput,
            onChange: function (e) { setChatInput(e.target.value); },
            onKeyDown: function (e) { if (e.key === "Enter") handleSendPondChat(); },
            placeholder: activeCompanions.length > 0 ? ("和塘边的 " + activeCompanions.map(function (c) { return c.name; }).join("、") + " 闲聊两句...") : "点左上角邀名士同塘后可边钓边聊...",
            style: Object.assign({}, glassLight, { flex: 1, padding: "8px 12px", borderRadius: "12px", fontSize: "12px", outline: "none", fontFamily: "inherit" })
          }),
          React.createElement("button", {
            type: "button",
            disabled: isAiBusy || !chatInput.trim(),
            onClick: function () { handleSendPondChat(); },
            style: Object.assign({}, glassDark, { padding: "8px 14px", borderRadius: "12px", fontSize: "12px", fontWeight: "bold", color: "#F4D694", cursor: "pointer" })
          }, isAiBusy ? "..." : "说")
        )
      ),

      // ==================== 弹窗群：钓点 / 图鉴 / 鱼篓 / 渔具铺 / 同塘名士 / 河神 / 致谢许可 ====================
      activeModal !== "none" && React.createElement(
        "div",
        {
          onClick: function () { setActiveModal("none"); },
          style: { position: "fixed", inset: 0, background: "rgba(18,16,14,0.58)", zIndex: 10010, display: "flex", flexDirection: "column", justifyContent: "flex-end" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: { width: "100%", maxHeight: "82vh", overflowY: "auto", background: "#FAF8F3", color: "#2C2823", borderTopLeftRadius: "22px", borderTopRightRadius: "22px", padding: "18px 16px 26px", display: "flex", flexDirection: "column", gap: "12px" }
          },
          // 1. 钓点选择
          activeModal === "spots" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "11 大钓点切换与解锁"),
            Object.values(data.LOCATIONS || {}).map(function (loc) {
              var unlocked = (save.unlockedSpots || []).indexOf(loc.id) !== -1;
              var seasonOk = !Array.isArray(loc.available_seasons) || loc.available_seasons.indexOf(seasonId) !== -1;
              var isCur = save.currentSpot === loc.id;
              return React.createElement(
                "div",
                { key: loc.id, style: { display: "flex", gap: "10px", padding: "10px", borderRadius: "14px", background: "#FFFFFF", border: isCur ? "1.5px solid #2C2823" : "1px solid #E5DEC9", alignItems: "center" } },
                React.createElement("img", { src: loc.image, loading: "lazy", alt: "", style: { width: "68px", height: "54px", borderRadius: "10px", objectFit: "cover", flexShrink: 0 } }),
                React.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  React.createElement("div", { style: { fontSize: "13.5px", fontWeight: "bold" } }, loc.name + (seasonOk ? "" : "（当前季节封水）")),
                  React.createElement("div", { style: { fontSize: "11px", color: "#7B7366", marginTop: "3px", lineHeight: "1.4" } }, loc.description)
                ),
                unlocked
                  ? React.createElement("button", {
                      type: "button",
                      disabled: !seasonOk,
                      onClick: function () {
                        commitSave(function (prev) { return Object.assign({}, prev, { currentSpot: loc.id }); });
                        setActiveModal("none");
                      },
                      style: { padding: "6px 11px", borderRadius: "999px", border: "none", background: isCur ? "#5A7D6C" : (seasonOk ? "#2C2823" : "#C5BEB2"), color: "#FFFFFF", fontSize: "11px", fontWeight: "bold", cursor: seasonOk ? "pointer" : "default", flexShrink: 0 }
                    }, isCur ? "当前" : "前往")
                  : React.createElement("button", {
                      type: "button",
                      onClick: function () {
                        var cost = Number(loc.unlock_cost) || 0;
                        if (save.points < cost) { global.alert && global.alert("点数不足，还需 " + (cost - save.points) + " 点"); return; }
                        commitSave(function (prev) {
                          return Object.assign({}, prev, {
                            points: prev.points - cost,
                            unlockedSpots: (prev.unlockedSpots || []).concat([loc.id]),
                            currentSpot: seasonOk ? loc.id : prev.currentSpot
                          });
                        });
                      },
                      style: { padding: "6px 10px", borderRadius: "999px", border: "1px solid #CBBFA9", background: "#EFE8DA", color: "#5C4D39", fontSize: "11px", fontWeight: "bold", cursor: "pointer", flexShrink: 0 }
                    }, (loc.unlock_cost || 0) + "点解锁")
              );
            })
          ),

          // 2. 高清图鉴（82 鱼 + 25 宝物）
          activeModal === "dex" && React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE6DA" } },
              React.createElement("button", { type: "button", onClick: function () { setDexTab("fish"); }, style: { flex: 1, padding: "7px", borderRadius: "9px", border: "none", background: dexTab === "fish" ? "#2C2823" : "transparent", color: dexTab === "fish" ? "#FFFFFF" : "#645C50", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, "鱼类图鉴 (" + unlockedFishCount + "/" + totalFishSpecies + ")"),
              React.createElement("button", { type: "button", onClick: function () { setDexTab("items"); }, style: { flex: 1, padding: "7px", borderRadius: "9px", border: "none", background: dexTab === "items" ? "#2C2823" : "transparent", color: dexTab === "items" ? "#FFFFFF" : "#645C50", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, "水底珍宝 (" + unlockedItemCount + "/" + totalItemSpecies + ")")
            ),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: "8px" } },
              (dexTab === "fish" ? Object.values(data.FISH || {}) : Object.values(data.ITEMS || {})).map(function (entry) {
                var got = dexTab === "fish" ? (save.dexFish && save.dexFish[entry.id]) : (save.dexItems && save.dexItems[entry.id]);
                var rCol = RARITY_COLORS[entry.rarity] || RARITY_COLORS.common;
                return React.createElement(
                  "div",
                  { key: entry.id, style: { padding: "9px 7px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid " + (got ? rCol.border : "#E6E0D4"), textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" } },
                  React.createElement("img", { src: entry.image, loading: "lazy", alt: "", style: { width: "60px", height: "54px", objectFit: "contain", filter: got ? "none" : "brightness(0) opacity(0.22)" } }),
                  React.createElement("div", { style: { fontSize: "11.5px", fontWeight: "bold", color: got ? "#2C2823" : "#A0988C" } }, got ? entry.name : "？？？"),
                  got && dexTab === "fish" && React.createElement("div", { style: { fontSize: "10px", color: rCol.fg } }, "纪录 " + got.maxSize + (entry.size_unit || "cm"))
                );
              })
            )
          ),

          // 3. 渔篓双页签（我的鱼篓[售出+收入背包+金库三成] | 名士垂钓实况[6维人设+世界书手记]）
          activeModal === "basket" && React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE6DA" } },
              React.createElement("button", {
                type: "button",
                onClick: function () { setBasketTab("mine"); },
                style: { flex: 1, padding: "7px", borderRadius: "9px", border: "none", background: basketTab === "mine" ? "#2C2823" : "transparent", color: basketTab === "mine" ? "#FFFFFF" : "#645C50", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
              }, "我的鱼篓 (" + (save.basket || []).length + ")"),
              React.createElement("button", {
                type: "button",
                onClick: function () { setBasketTab("companions"); },
                style: { flex: 1, padding: "7px", borderRadius: "9px", border: "none", background: basketTab === "companions" ? "#2C2823" : "transparent", color: basketTab === "companions" ? "#FFFFFF" : "#645C50", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
              }, "名士垂钓 (" + activeCompanions.length + "人)")
            ),

            basketTab === "mine"
              ? React.createElement(
                  React.Fragment,
                  null,
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" } },
                    React.createElement("div", { style: { fontSize: "11px", color: "#7B7265" } }, "售鱼收益按三成（30%）同步「我的金库」并记入收支明细"),
                    React.createElement("button", {
                      type: "button",
                      onClick: function () {
                        var gain = 0;
                        var remain = [];
                        (save.basket || []).forEach(function (b) {
                          if (b.kind === "fish" && (b.rarity === "common" || b.rarity === "uncommon")) gain += (b.value || 10);
                          else remain.push(b);
                        });
                        if (gain === 0) return;
                        var vaultNote = "";
                        if (global.FishingPondBridgeEngine && typeof global.FishingPondBridgeEngine.creditVaultThirtyPercent === "function") {
                          var vr = global.FishingPondBridgeEngine.creditVaultThirtyPercent(gain, "寻霖垂钓 · 批量售鱼三成分润");
                          if (vr && vr.credited > 0) vaultNote = " · 金库同步 +" + vr.credited + " 金";
                        }
                        commitSave(function (prev) {
                          return Object.assign({}, prev, {
                            points: prev.points + gain,
                            basket: remain,
                            feed: [{ id: "sell_" + Date.now(), kind: "system", text: "批量售出常见/少见鱼获，入账 " + gain + " 点" + vaultNote + "！", ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
                          });
                        });
                        showComicBubble("金库账房", "批量售鱼 +" + gain + " 点" + vaultNote);
                      },
                      style: { padding: "5px 11px", borderRadius: "999px", border: "none", background: "#5A7D6C", color: "#FFFFFF", fontSize: "11px", fontWeight: "bold", cursor: "pointer", flexShrink: 0 }
                    }, "一键售常见/少见鱼")
                  ),
                  (save.basket || []).length === 0
                    ? React.createElement("div", { style: { textAlign: "center", padding: "32px", color: "#968E82", fontSize: "12.5px" } }, "渔篓空空如也，快去抛一竿吧。")
                    : (save.basket || []).map(function (b) {
                        return React.createElement(
                          "div",
                          { key: b.uid, style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "8px 10px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid #E5DEC9" } },
                          React.createElement("img", { src: b.image, loading: "lazy", alt: "", style: { width: "42px", height: "42px", objectFit: "contain", flexShrink: 0 } }),
                          React.createElement(
                            "div",
                            { style: { flex: 1, minWidth: 0 } },
                            React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#2C2823" } }, b.name),
                            React.createElement("div", { style: { fontSize: "11px", color: "#8A8072" } }, (b.size ? (b.size + b.sizeUnit + " · ") : "珍宝 · ") + "售 " + b.value + " 点（金库+" + Math.max(1, Math.round((b.value || 10) * 0.3)) + "）")
                          ),
                          React.createElement(
                            "div",
                            { style: { display: "flex", alignItems: "center", gap: "5px", flexShrink: 0 } },
                            React.createElement("button", {
                              type: "button",
                              onClick: async function () {
                                if (!global.FishingPondBridgeEngine || typeof global.FishingPondBridgeEngine.depositCatchToBackpack !== "function") {
                                  global.alert && global.alert("背包桥接模块尚未加载");
                                  return;
                                }
                                var res = await global.FishingPondBridgeEngine.depositCatchToBackpack(b, spotObj.name);
                                if (!res.ok) {
                                  global.alert && global.alert(res.reason || "收入背包失败");
                                  return;
                                }
                                commitSave(function (prev) {
                                  return Object.assign({}, prev, {
                                    basket: (prev.basket || []).filter(function (x) { return x.uid !== b.uid; }),
                                    feed: [{ id: "bp_" + Date.now(), kind: "system", text: "已将【" + res.itemName + "】收入「隐私与安全 · 我的背包」。", ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
                                  });
                                });
                                showComicBubble("我的背包", "已将【" + res.itemName + "】妥善收进背包。");
                              },
                              style: { padding: "5px 8px", borderRadius: "8px", border: "1px solid #C5D6CC", background: "#EEF5F1", color: "#2F5E48", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }
                            }, "收背包"),
                            React.createElement("button", {
                              type: "button",
                              onClick: function () {
                                var pts = b.value || 10;
                                var vaultNote = "";
                                if (global.FishingPondBridgeEngine && typeof global.FishingPondBridgeEngine.creditVaultThirtyPercent === "function") {
                                  var vr = global.FishingPondBridgeEngine.creditVaultThirtyPercent(pts, "寻霖垂钓 · 售出【" + b.name + "】三成分润");
                                  if (vr && vr.credited > 0) vaultNote = " · 金库 +" + vr.credited + " 金";
                                }
                                commitSave(function (prev) {
                                  return Object.assign({}, prev, {
                                    points: prev.points + pts,
                                    basket: (prev.basket || []).filter(function (x) { return x.uid !== b.uid; }),
                                    feed: [{ id: "sell1_" + Date.now(), kind: "system", text: "售出【" + b.name + "】入账 " + pts + " 点" + vaultNote + "。", ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
                                  });
                                });
                                showComicBubble("金库账房", "售出【" + b.name + "】+" + pts + " 点" + vaultNote);
                              },
                              style: { padding: "5px 9px", borderRadius: "8px", border: "1px solid #D4C8B4", background: "#FAF4E8", color: "#6A5334", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }
                            }, "售出")
                          )
                        );
                      })
                )
              : React.createElement(
                  React.Fragment,
                  null,
                  activeCompanions.length === 0
                    ? React.createElement("div", { style: { textAlign: "center", padding: "32px", color: "#968E82", fontSize: "12.5px" } }, "尚未邀请名士同塘，先在左上角点「邀名士」请他们坐下一起钓吧。")
                    : activeCompanions.map(function (comp) {
                        var cKey = String(comp.id);
                        var cb = (save.companionBaskets && save.companionBaskets[cKey]) || { catches: [], totalPoints: 0, note: "" };
                        var catches = cb.catches || [];
                        var isBusyNote = compNoteBusyId === cKey;
                        return React.createElement(
                          "div",
                          { key: cKey, style: { padding: "12px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #E5DEC9", display: "flex", flexDirection: "column", gap: "8px" } },
                          React.createElement(
                            "div",
                            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
                            React.createElement(
                              "div",
                              { style: { display: "flex", alignItems: "center", gap: "8px" } },
                              renderAvatarNode(React, comp, 32),
                              React.createElement(
                                "div",
                                null,
                                React.createElement("div", { style: { fontSize: "13.5px", fontWeight: "bold", color: "#2C2823" } }, comp.name),
                                React.createElement("div", { style: { fontSize: "11px", color: "#8A8072" } }, "已钓 " + catches.length + " 尾 · 累计估价 " + (cb.totalPoints || 0) + " 点")
                              )
                            ),
                            React.createElement("button", {
                              type: "button",
                              disabled: Boolean(compNoteBusyId),
                              onClick: async function () {
                                if (!global.FishingPondBridgeEngine || typeof global.FishingPondBridgeEngine.generateCompanionFishingNote !== "function") return;
                                setCompNoteBusyId(cKey);
                                try {
                                  var noteTxt = await global.FishingPondBridgeEngine.generateCompanionFishingNote({
                                    charObj: comp,
                                    spotName: spotObj.name,
                                    seasonName: seasonObj.name,
                                    catches: catches
                                  });
                                  commitSave(function (prev) {
                                    var nextCbs = Object.assign({}, prev.companionBaskets || {});
                                    var oldCb = nextCbs[cKey] || { charId: comp.id, charName: comp.name, catches: [], totalPoints: 0 };
                                    nextCbs[cKey] = Object.assign({}, oldCb, { note: noteTxt, noteUpdatedAt: Date.now() });
                                    return Object.assign({}, prev, { companionBaskets: nextCbs });
                                  });
                                } catch (err) {
                                  global.alert && global.alert((err && err.message) || "获取名士垂钓近况失败");
                                } finally {
                                  setCompNoteBusyId("");
                                }
                              },
                              style: { padding: "5px 10px", borderRadius: "999px", border: "1px solid #CBBFA9", background: isBusyNote ? "#DFD7C8" : "#FAF4E8", color: "#5C4D39", fontSize: "11px", fontWeight: "bold", cursor: isBusyNote ? "default" : "pointer", whiteSpace: "nowrap" }
                            }, isBusyNote ? "落笔中..." : "听 TA 说垂钓近况")
                          ),
                          catches.length > 0 && React.createElement(
                            "div",
                            { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "2px" } },
                            catches.slice(0, 12).map(function (ct) {
                              return React.createElement(
                                "div",
                                { key: ct.uid, style: { flexShrink: 0, width: "68px", padding: "6px 4px", borderRadius: "10px", background: "#FAF8F3", border: "1px solid #EBE4D6", textAlign: "center" } },
                                React.createElement("img", { src: ct.image, loading: "lazy", alt: "", style: { width: "42px", height: "38px", objectFit: "contain", margin: "0 auto" } }),
                                React.createElement("div", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#3A342C", marginTop: "3px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, ct.name),
                                React.createElement("div", { style: { fontSize: "9.5px", color: "#8B8071" } }, ct.size ? (ct.size + ct.sizeUnit) : (ct.value + "点"))
                              );
                            })
                          ),
                          cb.note && React.createElement(
                            "div",
                            { style: { padding: "8px 10px", borderRadius: "10px", background: "#FAF4E8", borderLeft: "3px solid #B89B6A", fontSize: "12px", color: "#4B3F31", lineHeight: "1.6" } },
                            cb.note
                          )
                        );
                      })
                )
          ),

          // 4. 渔具铺（3 种鱼饵 + 氧气瓶 + 河神救急）
          activeModal === "shop" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "寻霖渔具铺（余额：" + save.points + " 点）"),
            Object.values(data.BAITS || {}).map(function (bt) {
              var qty = (save.baits && save.baits[bt.id]) || 0;
              var isAct = save.activeBait === bt.id;
              return React.createElement(
                "div",
                { key: bt.id, style: { display: "flex", alignItems: "center", gap: "10px", padding: "10px", borderRadius: "14px", background: "#FFFFFF", border: isAct ? "1.5px solid #2C2823" : "1px solid #E5DEC9" } },
                React.createElement("img", { src: bt.image, alt: "", style: { width: "44px", height: "44px", objectFit: "contain", flexShrink: 0 } }),
                React.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold" } }, bt.name + "（现有 " + qty + "）"),
                  React.createElement("div", { style: { fontSize: "11px", color: "#7D7468", marginTop: "2px" } }, bt.description)
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: "5px", flexShrink: 0 } },
                  React.createElement("button", {
                    type: "button",
                    onClick: function () {
                      var cost5 = (bt.cost || 10) * 5;
                      if (save.points < cost5) { global.alert && global.alert("点数不足"); return; }
                      commitSave(function (prev) {
                        var nb = Object.assign({}, prev.baits);
                        nb[bt.id] = (nb[bt.id] || 0) + 5;
                        return Object.assign({}, prev, { points: prev.points - cost5, baits: nb, activeBait: bt.id });
                      });
                    },
                    style: { padding: "5px 9px", borderRadius: "8px", border: "none", background: "#2C2823", color: "#FFFFFF", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }
                  }, "买5个(" + ((bt.cost || 10) * 5) + "点)"),
                  React.createElement("button", {
                    type: "button",
                    onClick: function () { commitSave(function (prev) { return Object.assign({}, prev, { activeBait: bt.id }); }); },
                    style: { padding: "4px 9px", borderRadius: "8px", border: "1px solid #D4C8B4", background: isAct ? "#5A7D6C" : "#FAF4E8", color: isAct ? "#FFFFFF" : "#5C4D39", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer" }
                  }, isAct ? "已装备" : "装备")
                )
              );
            }),
            // 氧气瓶
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "10px", padding: "10px", borderRadius: "14px", background: "#F2F8FA", border: "1px solid #C5DCE4" } },
              React.createElement("img", { src: data.OXYGEN_IMAGE, alt: "", style: { width: "44px", height: "44px", objectFit: "contain", flexShrink: 0 } }),
              React.createElement(
                "div",
                { style: { flex: 1 } },
                React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#234E61" } }, "潜水氧气瓶（现有 " + (save.oxygen || 0) + "）"),
                React.createElement("div", { style: { fontSize: "11px", color: "#587684", marginTop: "2px" } }, "消耗 1 瓶下潜深水，专获 22 种水下秘鱼与沉船宝箱")
              ),
              React.createElement("button", {
                type: "button",
                onClick: function () {
                  if (save.points < OXYGEN_COST) { global.alert && global.alert("点数不足"); return; }
                  commitSave(function (prev) { return Object.assign({}, prev, { points: prev.points - OXYGEN_COST, oxygen: (prev.oxygen || 0) + 1 }); });
                },
                style: { padding: "6px 10px", borderRadius: "8px", border: "none", background: "#2A5A70", color: "#FFFFFF", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }
              }, OXYGEN_COST + "点购买")
            ),
            React.createElement("button", {
              type: "button",
              onClick: function () { setReliefIdx(Math.floor(Math.random() * RELIEF_QUIZ.length)); setActiveModal("relief"); },
              style: { padding: "9px", borderRadius: "10px", border: "1px dashed #CBBFA9", background: "#FAF4E8", color: "#6E5636", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
            }, "囊中羞涩？去河边求见河神问答领救济")
          ),

          // 5. 邀请 1~3 位传讯名士同塘
          activeModal === "companions" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "邀请传讯名士并肩同塘（最多选 3 位）"),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: "8px" } },
              characters.map(function (c) {
                var idStr = String(c.id);
                var act = (save.companionIds || []).indexOf(idStr) !== -1;
                return React.createElement(
                  "button",
                  {
                    key: c.id,
                    type: "button",
                    onClick: function () {
                      commitSave(function (prev) {
                        var cur = (prev.companionIds || []).slice();
                        if (cur.indexOf(idStr) !== -1) cur = cur.filter(function (x) { return x !== idStr; });
                        else cur = cur.concat([idStr]).slice(-3);
                        return Object.assign({}, prev, { companionIds: cur });
                      });
                    },
                    style: { padding: "9px 6px", borderRadius: "12px", border: act ? "1.5px solid #2C2823" : "1px solid #E5DEC9", background: act ? "#EFE8DA" : "#FFFFFF", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", cursor: "pointer" }
                  },
                  renderAvatarNode(React, c, 34),
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                );
              })
            )
          ),

          // 6. 河神救济问答
          activeModal === "relief" && (function () {
            var quiz = RELIEF_QUIZ[reliefIdx % RELIEF_QUIZ.length];
            return React.createElement(
              React.Fragment,
              null,
              React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold", color: "#6E5636" } }, "河神救济问答"),
              React.createElement("div", { style: { fontSize: "13px", color: "#3A342C", lineHeight: "1.65", padding: "12px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid #E5DEC9" } }, quiz.q),
              quiz.options.map(function (op, idx) {
                return React.createElement("button", {
                  key: idx,
                  type: "button",
                  onClick: function () {
                    var pts = op.ok ? 260 : 120;
                    commitSave(function (prev) {
                      var nb = Object.assign({}, prev.baits);
                      nb.basic_worm = (nb.basic_worm || 0) + 8;
                      return Object.assign({}, prev, {
                        points: prev.points + pts,
                        baits: nb,
                        feed: [{ id: "rel_" + Date.now(), kind: "system", text: op.reply + "（获得 " + pts + " 点 + 8 份普通蚯蚓）", ts: Date.now() }].concat(prev.feed || []).slice(0, 60)
                      });
                    });
                    setActiveModal("none");
                  },
                  style: { padding: "10px 12px", borderRadius: "12px", border: "1px solid #D4C8B4", background: "#FFFFFF", color: "#2C2823", fontSize: "12.5px", textAlign: "left", cursor: "pointer", lineHeight: "1.5" }
                }, op.text);
              })
            );
          })(),

          // 7. 规范致谢与 PolyForm Noncommercial 1.0.0 许可声明
          activeModal === "credits" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold", color: "#2C2823" } }, "致谢与非商业许可声明"),
            React.createElement(
              "div",
              { style: { fontSize: "12px", color: "#4A4339", lineHeight: "1.75", padding: "12px 14px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #E5DEC9", display: "flex", flexDirection: "column", gap: "6px" } },
              React.createElement("div", null, "本模块的美术素材（11 钓点场景、82 种鱼类、25 件珍宝、宝箱与渔具立绘）及核心数值规则骨架源自开源/源可用项目「寻霖塘（Rainholm Fish）」及其上游项目「ai-fishing-game」。"),
              React.createElement("div", { style: { fontWeight: "bold", color: "#2A251F" } }, "Required Notice: Copyright 2026 tutusagi."),
              React.createElement("div", { style: { fontWeight: "bold", color: "#2A251F" } }, "Modifications and original assets Copyright (c) 2026 wuxuyun0606-collab."),
              React.createElement("div", null, "许可协议：PolyForm Noncommercial License 1.0.0（完整协议副本已留存于 assets/rainholm_fish/LICENSE 与 NOTICE）。本小手机集成仅供纯个人非商业游玩与学习，严禁任何商业用途。")
            )
          ),

          // 8. 可收起「塘史」动态实录抽屉
          activeModal === "log" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold", color: "#2C2823" } }, "塘史与闲聊实录"),
            (save.feed || []).map(function (ev) {
              var isAi = ev.kind === "chat_ai";
              return React.createElement(
                "div",
                {
                  key: ev.id,
                  style: {
                    padding: "9px 11px",
                    borderRadius: "11px",
                    background: isAi ? "#FAF3E4" : "#FFFFFF",
                    border: "1px solid " + (isAi ? "#E2CCA3" : "#E6E0D4"),
                    fontSize: "12px",
                    color: "#3F3931",
                    lineHeight: "1.55"
                  }
                },
                ev.text
              );
            })
          )
        )
      )
    );
  }

  return {
    createDefaultSave: createDefaultSave,
    loadPondSave: loadPondSave,
    persistPondSave: persistPondSave,
    rollCatch: rollCatch,
    isValidSingleCharacter: isValidSingleCharacter,
    buildPondChatPrompt: buildPondChatPrompt,
    FishingPondApp: FishingPondApp
  };
});

