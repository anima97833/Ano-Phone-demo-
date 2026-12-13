/**
 * Milvus/rainholm_garden_engine.js
 * 「游戏 · 寻霖花园」独立模块化引擎（全屏手绘三场景 + 双猫同园共种 + 123盲盒作物 + 我的背包 & 金库三成分润）
 *
 * 许可与署名声明（永久非商业使用）：
 * - 种植规则引擎数据源自 aifarm-oss (Required Notice: Copyright 2026 tutusagi., PolyForm Noncommercial 1.0.0)
 * - 场景与作物原画源自 Rainholm Garden (Guchen Zoran & suwanblue & Kelin, MIT)
 * - 白猫/黑猫角色形象源自 LittleCat by Ezri (Ezri Free Material License，不可转卖模型本身)
 * - 全程零 Emoji（手绘极简矢量 SVG + 原版手绘 WebP/PNG 资产），严格遵循 han-avatar-delivery 单人名士规范
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.RainholmGardenEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_rainholm_garden_idb";
  var DB_VERSION = 1;
  var STORE_SAVE = "save";
  var SAVE_KEY = "rainholm_garden_save_v1";
  var VAULT_KEY = "farm_coins";
  var VAULT_RATIO = 0.3;

  var SEASON_IDS = ["spring", "summer", "autumn", "winter"];
  var SEASON_NAMES = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" };

  var RARITY_META = {
    common: { label: "常见", weight: 1000, bg: "#ECEAE4", fg: "#6A655C", border: "#D6D1C6" },
    uncommon: { label: "少见", weight: 380, bg: "#E3EFE8", fg: "#2E6A4E", border: "#B9D8C6" },
    rare: { label: "稀有", weight: 110, bg: "#E2ECF5", fg: "#2A5A8A", border: "#B4CEE6" },
    epic: { label: "史诗", weight: 32, bg: "#EFE6F5", fg: "#6B3FA0", border: "#D2BCE6" },
    legendary: { label: "传说", weight: 9, bg: "#FAF0DC", fg: "#A66A14", border: "#E5C687" }
  };

  var QUALITY_LIST = [
    { id: "normal", label: "寻常", mult: 1.0, weight: 65 },
    { id: "fine", label: "上佳", mult: 1.25, weight: 25 },
    { id: "rare", label: "珍品", mult: 1.6, weight: 8 },
    { id: "perfect", label: "绝品", mult: 2.2, weight: 2 }
  ];

  // 花园 8 块畦与花房 8 个盆的精确 1536×1024 像素中心百分比坐标（锁定 3:2 世界容器，全机型零偏移）
  var GARDEN_PLOT_COORDS = [
    { x: 35.35, y: 39.26 }, { x: 52.85, y: 32.93 },
    { x: 40.09, y: 49.22 }, { x: 58.9, y: 42.75 },
    { x: 44.99, y: 59.86 }, { x: 64.94, y: 53.3 },
    { x: 50.26, y: 71.66 }, { x: 71.0, y: 64.84 }
  ];
  var GREENHOUSE_POT_COORDS = [
    { x: 16.08, y: 38.48 }, { x: 22.59, y: 33.79 },
    { x: 29.23, y: 29.2 }, { x: 35.48, y: 24.61 },
    { x: 67.25, y: 29.59 }, { x: 72.79, y: 35.06 },
    { x: 78.45, y: 41.02 }, { x: 83.92, y: 46.68 }
  ];
  var CATHOME_SPOTS = [
    { id: "bed", label: "猫窝小床 · 一起打盹", x: 30, y: 60 },
    { id: "sofa", label: "软垫沙发 · 一起窝着", x: 66, y: 56 },
    { id: "rug", label: "窗边暖毯 · 晒太阳", x: 48, y: 70 }
  ];

  var UNLOCK_PLOT_COSTS = [0, 0, 0, 0, 120, 220, 360, 520];
  var GROW_DURATION_MS = 28000; // 28 秒自然成熟（浇水每次缩短 4 秒，体验轻快舒心）

  function getGardenData() {
    if (global.RainholmGardenData) return global.RainholmGardenData;
    try { if (typeof require === "function") return require("./garden_pond_data.js"); } catch (_) {}
    return { SCENES: {}, PLANTS: [], CROPS: [] };
  }

  function createEmptyPlots(unlockedCount) {
    var arr = [];
    for (var i = 0; i < 8; i++) {
      arr.push({
        idx: i,
        unlocked: i < (unlockedCount || 4),
        seedType: null, // "common" | "fantasy"
        plantedAt: 0,
        waterCount: 0,
        matureAt: 0,
        lastActor: ""
      });
    }
    return arr;
  }

  function createDefaultSave() {
    return {
      id: SAVE_KEY,
      coins: 160,
      seasonIdx: 0,
      gardenPlots: createEmptyPlots(4),
      greenhousePlots: createEmptyPlots(4),
      warehouse: [],
      dex: {}, // { [cropId]: { count, bestQuality, firstAt } }
      companionCharId: "",
      logs: [{ id: "g0", text: "欢迎回到寻霖花园！点空地种下神秘种子，收获那一刻才揭晓品种。", ts: Date.now() }],
      updatedAt: Date.now()
    };
  }

  // ==================== 1. 专属 IndexedDB（milvus_rainholm_garden_idb） ====================
  function openGardenDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("不支持 IndexedDB")); return; }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_SAVE)) {
          db.createObjectStore(STORE_SAVE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开花园数据库失败")); };
    });
  }

  async function loadGardenSave() {
    try {
      var db = await openGardenDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_SAVE, "readonly");
        var req = tx.objectStore(STORE_SAVE).get(SAVE_KEY);
        req.onsuccess = function () {
          var base = createDefaultSave();
          if (req.result) resolve(Object.assign(base, req.result));
          else resolve(base);
        };
        req.onerror = function () { resolve(createDefaultSave()); };
      });
    } catch (_) {
      return createDefaultSave();
    }
  }

  async function persistGardenSave(saveObj) {
    if (!saveObj) return false;
    try {
      var db = await openGardenDB();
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

  // ==================== 2. 盲盒收获算法 + 我的背包 & 金库三成桥接 ====================
  function pickWeighted(list) {
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += Math.max(0, list[i].w || 0);
    if (sum <= 0) return list[0] ? list[0].item : null;
    var r = Math.random() * sum;
    for (var j = 0; j < list.length; j++) {
      r -= Math.max(0, list[j].w || 0);
      if (r <= 0) return list[j].item;
    }
    return list[list.length - 1].item;
  }

  function rollHarvestCrop(opts) {
    var data = getGardenData();
    var crops = data.CROPS || [];
    var seasonId = opts.seasonId || "spring";
    var seedType = opts.seedType || "common"; // "common" | "fantasy"
    var waterCount = Math.min(6, Math.max(0, Number(opts.waterCount) || 0));
    var isGreenhouse = Boolean(opts.isGreenhouse);

    var candidates = crops.filter(function (c) {
      return isGreenhouse || !Array.isArray(c.seasons) || c.seasons.length === 0 || c.seasons.indexOf(seasonId) !== -1;
    });
    if (candidates.length === 0) candidates = crops;

    var luckBoost = 1 + waterCount * 0.24 + (seedType === "fantasy" ? 1.8 : 0) + (isGreenhouse ? 0.35 : 0);
    var weighted = candidates.map(function (c) {
      var rInfo = RARITY_META[c.rarity] || RARITY_META.common;
      var w = rInfo.weight;
      if (c.rarity === "rare" || c.rarity === "epic" || c.rarity === "legendary") {
        w *= luckBoost;
      } else if (seedType === "fantasy" && c.rarity === "common") {
        w *= 0.25;
      }
      return { item: c, w: w };
    });

    var crop = pickWeighted(weighted) || candidates[0];
    var qWeighted = QUALITY_LIST.map(function (q) {
      var qw = q.weight;
      if (q.id !== "normal") qw *= (1 + waterCount * 0.22 + (seedType === "fantasy" ? 0.6 : 0));
      return { item: q, w: qw };
    });
    var quality = pickWeighted(qWeighted) || QUALITY_LIST[0];
    var baseVal = Number(crop.baseValue) || 18;
    var value = Math.max(8, Math.round(baseVal * quality.mult * (seedType === "fantasy" ? 1.35 : 1)));

    return { crop: crop, quality: quality, value: value };
  }

  function creditGardenVaultThirtyPercent(gardenCoins, desc) {
    if (global.FishingPondBridgeEngine && typeof global.FishingPondBridgeEngine.creditVaultThirtyPercent === "function") {
      return global.FishingPondBridgeEngine.creditVaultThirtyPercent(gardenCoins, desc);
    }
    var raw = Number(gardenCoins) || 0;
    if (raw <= 0) return { credited: 0 };
    var delta = Math.max(1, Math.round(raw * VAULT_RATIO));
    try {
      if (global.localStorage) {
        var cur = Number(global.localStorage.getItem(VAULT_KEY));
        if (!isFinite(cur)) cur = 500;
        global.localStorage.setItem(VAULT_KEY, String(Math.round(cur) + delta));
        if (typeof global.addTransactionRecord === "function") {
          global.addTransactionRecord("income", delta, desc || "寻霖花园 · 作物售出三成分润");
        } else {
          var list = JSON.parse(global.localStorage.getItem("wallet_transactions") || "[]");
          if (!Array.isArray(list)) list = [];
          list.unshift({ id: Date.now(), type: "income", amount: delta, source: desc || "寻霖花园 · 作物售出三成分润", date: new Date().toLocaleString() });
          global.localStorage.setItem("wallet_transactions", JSON.stringify(list.slice(0, 300)));
          if (typeof global.dispatchEvent === "function" && typeof global.Event === "function") {
            global.dispatchEvent(new global.Event("walletTransactionsUpdated"));
          }
        }
      }
    } catch (_) {}
    return { credited: delta };
  }

  async function depositCropToBackpack(itemObj) {
    if (!itemObj) return { ok: false, reason: "缺少作物数据" };
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, reason: "未检测到背包存储模块" };
    }
    var displayName = (itemObj.qualityLabel && itemObj.qualityLabel !== "寻常" ? (itemObj.qualityLabel + "·") : "") + itemObj.name;
    var rawImg = String(itemObj.image || "").trim();
    var normalizedImg = rawImg && rawImg.indexOf("assets/") === 0 ? ("./" + rawImg) : rawImg;
    try {
      await global.backpackStore.addItems([{
        name: displayName,
        price: Math.max(1, Number(itemObj.value) || 12),
        merchant: "寻霖花园 · 亲手采收",
        type: "garden_crop",
        image: normalizedImg,
        icon: normalizedImg,
        description: itemObj.desc || "自寻霖花园亲手种下、收获开盲盒所得的珍藏作物。"
      }]);
      return { ok: true, itemName: displayName };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || "写入背包失败" };
    }
  }

  // ==================== 3. han-avatar-delivery 单人名士筛选 & 黑猫名士 Prompt ====================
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
    ) return false;
    return true;
  }

  function getActiveUserPersona() {
    try {
      var list = JSON.parse(global.localStorage.getItem("user_personas") || "[]");
      var aid = global.localStorage.getItem("active_persona_id");
      if (aid && Array.isArray(list)) return list.find(function (p) { return p && p.id == aid; }) || null;
    } catch (_) {}
    return null;
  }

  function buildGardenCatChatPrompt(ctx) {
    var charObj = ctx.charObj || {};
    var p = charObj.profile || {};
    var charName = charObj.name || "名士";
    var myPersona = ctx.myPersona;
    var userName = p.userNickname || (myPersona && myPersona.name) || "主公";
    var sceneName = ctx.sceneName || "手绘小花园";
    var seasonName = ctx.seasonName || "春";
    var gardenSummary = ctx.gardenSummary || "";
    var worldContext = ctx.worldContext || "";
    var userSay = ctx.userSay || "今天花园里长势怎么样？";

    var lines = [
      "你现在完全化身角色【" + charName + "】（ID: " + charObj.id + "），正化作一只黑猫陪着化作白猫的【" + userName + "】同住在「" + sceneName + "」（" + seasonName + "季）里一起种地、浇水、窝在猫窝里闲聊。",
      p.mbti ? ("- MBTI：" + p.mbti) : "",
      (p.constellation || p.zodiac) ? ("- 星座：" + (p.constellation || p.zodiac)) : "",
      p.style ? ("- 语言风格：" + p.style) : "",
      p.personality ? ("- 性格特点：" + p.personality) : "",
      p.background ? ("- 个人背景：" + p.background) : "",
      myPersona ? ("- 对方身份设定：" + [myPersona.name, myPersona.personality, myPersona.background].filter(Boolean).join(" / ")) : "",
      worldContext ? ("- 开启的世界书：" + String(worldContext).slice(0, 1000)) : "",
      gardenSummary ? ("【当前花园实况】\n" + gardenSummary) : "",
      "请完全以【" + charName + "】的鲜活口吻回 1~2 句话（贴合人设，带一点猫猫同居种地的慵懒趣味，不要带括号动作戏）。"
    ].filter(Boolean);

    return { sysPrompt: lines.join("\n"), userPrompt: userSay };
  }

  // ==================== 4. 手绘极简矢量 SVG 图标（0 Emoji） ====================
  function svgEl(React, sz, col, paths) {
    return React.createElement.apply(
      React,
      ["svg", { width: sz || 15, height: sz || 15, viewBox: "0 0 24 24", fill: "none", stroke: col || "currentColor", strokeWidth: "1.85", strokeLinecap: "round", strokeLinejoin: "round", style: { display: "block", flexShrink: 0 } }].concat(paths)
    );
  }
  function iconSunMoon(React, isNight, sz, col) {
    if (isNight) {
      return svgEl(React, sz, col, [React.createElement("path", { key: "1", d: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" })]);
    }
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "12", cy: "12", r: "4.5" }),
      React.createElement("path", { key: "2", d: "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" })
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
  function iconInfo(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("circle", { key: "1", cx: "12", cy: "12", r: "9" }),
      React.createElement("path", { key: "2", d: "M12 10v6M12 7h.01" })
    ]);
  }
  function iconDroplet(React, sz, col) {
    return svgEl(React, sz, col, [
      React.createElement("path", { key: "1", d: "M12 2.7l5.6 7.4a7 7 0 1 1-11.2 0L12 2.7z" })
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
        size: size || 22
      });
    }
    return React.createElement("div", { style: { width: (size || 22) + "px", height: (size || 22) + "px", borderRadius: "50%", background: "#DFD5C3", color: "#4A3F32", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: "bold", flexShrink: 0 } }, String(charObj.name || "?").slice(0, 1));
  }

  // ==================== 5. 主应用 UI（RainholmGardenApp） ====================
  function RainholmGardenApp(props) {
    var React = global.React;
    if (!React) return null;
    var onClose = props.onClose;
    var data = React.useMemo(getGardenData, []);

    var saveState = React.useState(createDefaultSave);
    var save = saveState[0];
    var setSave = saveState[1];

    var sceneState = React.useState("garden"); // "garden" | "greenhouse" | "cathome"
    var scene = sceneState[0];
    var setScene = sceneState[1];

    var nightState = React.useState(function () {
      var h = new Date().getHours();
      return h >= 22 || h < 6;
    });
    var isNight = nightState[0];
    var setIsNight = nightState[1];

    var nowTickState = React.useState(Date.now);
    var nowTick = nowTickState[0];
    var setNowTick = nowTickState[1];

    var charsState = React.useState([]);
    var characters = charsState[0];
    var setCharacters = charsState[1];

    // 双猫位置与走路帧状态
    var whiteCatState = React.useState({ x: 22, y: 42, dir: "front", walking: false, frame: 1, bubble: "" });
    var whiteCat = whiteCatState[0];
    var setWhiteCat = whiteCatState[1];

    var blackCatState = React.useState({ x: 76, y: 74, dir: "left", walking: false, frame: 1, bubble: "" });
    var blackCat = blackCatState[0];
    var setBlackCat = blackCatState[1];

    // 选中的菜畦/花盆操作弹窗
    var selPlotState = React.useState(null); // { idx }
    var selectedPlotIdx = selPlotState[0];
    var setSelectedPlotIdx = selPlotState[1];

    // 收获毛玻璃票签
    var ticketState = React.useState(null);
    var harvestTicket = ticketState[0];
    var setHarvestTicket = ticketState[1];

    // 弹窗："none" | "dex" | "warehouse" | "companions" | "credits"
    var modalState = React.useState("none");
    var activeModal = modalState[0];
    var setActiveModal = modalState[1];

    var chatInputState = React.useState("");
    var chatInput = chatInputState[0];
    var setChatInput = chatInputState[1];

    var aiBusyState = React.useState(false);
    var isAiBusy = aiBusyState[0];
    var setIsAiBusy = aiBusyState[1];

    var scrollStageRef = React.useRef(null);

    // 切换场景或首屏进入时，自动将 3:2 世界画布横向居中对准菜畦区域
    React.useEffect(function () {
      var timer = setTimeout(function () {
        var el = scrollStageRef.current;
        if (el && el.scrollWidth > el.clientWidth) {
          el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) * 0.48);
        }
      }, 40);
      return function () { clearTimeout(timer); };
    }, [scene]);

    var myPersona = React.useMemo(getActiveUserPersona, []);
    var userDisplayName = (myPersona && myPersona.name) || "我";

    // 加载存档与传讯单人名士
    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var loaded = await loadGardenSave();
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
        if (!loaded.companionCharId && singles.length > 0) {
          loaded.companionCharId = String(singles[0].id);
        }
        setSave(loaded);
      })();
      return function () { cancelled = true; };
    }, []);

    // 1 秒生长倒计时刷新 + 黑猫慵懒自主巡园
    React.useEffect(function () {
      var t = setInterval(function () { setNowTick(Date.now()); }, 1000);
      var catTimer = setInterval(function () {
        setBlackCat(function (prev) {
          var nx = 22 + Math.random() * 58;
          var ny = 42 + Math.random() * 34;
          var dx = nx - prev.x;
          var dy = ny - prev.y;
          var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "front" : "back");
          return Object.assign({}, prev, { x: nx, y: ny, dir: dir, walking: true, frame: prev.frame === 1 ? 2 : 1 });
        });
        setTimeout(function () {
          setBlackCat(function (prev) { return Object.assign({}, prev, { walking: false }); });
        }, 1200);
      }, 7500);
      return function () { clearInterval(t); clearInterval(catTimer); };
    }, []);

    var commitSave = React.useCallback(function (updater) {
      setSave(function (prev) {
        var next = typeof updater === "function" ? updater(prev) : updater;
        persistGardenSave(next);
        return next;
      });
    }, []);

    var companionChar = React.useMemo(function () {
      return characters.find(function (c) { return String(c.id) === String(save.companionCharId); }) || characters[0] || null;
    }, [characters, save.companionCharId]);

    var seasonId = SEASON_IDS[(save.seasonIdx || 0) % 4] || "spring";
    var seasonName = SEASON_NAMES[seasonId] || "春";
    var sceneInfo = (data.SCENES && data.SCENES[scene]) || { name: "手绘小花园", day: "assets/rainholm_garden/garden-day.webp", night: "assets/rainholm_garden/garden-night.webp" };
    var bgUrl = isNight ? sceneInfo.night : sceneInfo.day;

    var currentPlots = scene === "greenhouse" ? (save.greenhousePlots || []) : (save.gardenPlots || []);
    var currentCoords = scene === "greenhouse" ? GREENHOUSE_POT_COORDS : GARDEN_PLOT_COORDS;

    var updatePlotAt = function (idx, updater) {
      commitSave(function (prev) {
        var key = scene === "greenhouse" ? "greenhousePlots" : "gardenPlots";
        var arr = (prev[key] || []).slice();
        arr[idx] = typeof updater === "function" ? updater(arr[idx]) : updater;
        var patch = {};
        patch[key] = arr;
        return Object.assign({}, prev, patch);
      });
    };

    var flashCatBubble = function (which, text) {
      if (which === "white") {
        setWhiteCat(function (p) { return Object.assign({}, p, { bubble: text }); });
        setTimeout(function () { setWhiteCat(function (p) { return p.bubble === text ? Object.assign({}, p, { bubble: "" }) : p; }); }, 3800);
      } else {
        setBlackCat(function (p) { return Object.assign({}, p, { bubble: text }); });
        setTimeout(function () { setBlackCat(function (p) { return p.bubble === text ? Object.assign({}, p, { bubble: "" }) : p; }); }, 5500);
      }
    };

    var moveWhiteCatTo = function (xPct, yPct) {
      var clampedX = Math.max(10, Math.min(90, xPct));
      var clampedY = Math.max(26, Math.min(82, yPct));
      setWhiteCat(function (prev) {
        var dx = clampedX - prev.x;
        var dy = clampedY - prev.y;
        var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "front" : "back");
        return Object.assign({}, prev, { x: clampedX, y: clampedY, dir: dir, walking: true, frame: prev.frame === 1 ? 2 : 1 });
      });
      setTimeout(function () {
        setWhiteCat(function (prev) { return Object.assign({}, prev, { walking: false }); });
      }, 900);
    };

    var handlePlant = function (idx, seedType) {
      var cost = seedType === "fantasy" ? 40 : 8;
      if (save.coins < cost) {
        flashCatBubble("black", "花园金币不够啦，先把熟菜收了卖掉吧。");
        return;
      }
      var now = Date.now();
      commitSave(function (prev) {
        var key = scene === "greenhouse" ? "greenhousePlots" : "gardenPlots";
        var arr = (prev[key] || []).slice();
        arr[idx] = Object.assign({}, arr[idx], {
          seedType: seedType,
          plantedAt: now,
          waterCount: 0,
          matureAt: now + GROW_DURATION_MS,
          lastActor: userDisplayName
        });
        var patch = { coins: prev.coins - cost };
        patch[key] = arr;
        return Object.assign({}, prev, patch);
      });
      setSelectedPlotIdx(null);
      flashCatBubble("white", seedType === "fantasy" ? "种下奇幻种子啦，不知会长出什么。" : "种下神秘幼苗啦。");
    };

    var handleWater = function (idx, fillAll) {
      updatePlotAt(idx, function (pl) {
        if (!pl || !pl.seedType) return pl;
        var add = fillAll ? (6 - (pl.waterCount || 0)) : 1;
        if (add <= 0) return pl;
        var nextW = Math.min(6, (pl.waterCount || 0) + add);
        var nextMat = Math.max(Date.now(), (pl.matureAt || Date.now()) - add * 4000);
        return Object.assign({}, pl, { waterCount: nextW, matureAt: nextMat, lastActor: userDisplayName });
      });
    };

    var handleHarvest = function (idx) {
      var pl = currentPlots[idx];
      if (!pl || !pl.seedType) return;
      var res = rollHarvestCrop({
        seasonId: seasonId,
        seedType: pl.seedType,
        waterCount: pl.waterCount,
        isGreenhouse: scene === "greenhouse"
      });
      var isNewDex = !(save.dex && save.dex[res.crop.id]);
      var itemObj = {
        uid: "crop_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
        id: res.crop.id,
        name: res.crop.name,
        rarity: res.crop.rarity,
        qualityId: res.quality.id,
        qualityLabel: res.quality.label,
        value: res.value,
        desc: res.crop.desc,
        image: res.crop.image,
        harvestedAt: Date.now()
      };

      commitSave(function (prev) {
        var key = scene === "greenhouse" ? "greenhousePlots" : "gardenPlots";
        var arr = (prev[key] || []).slice();
        arr[idx] = Object.assign({}, arr[idx], { seedType: null, plantedAt: 0, waterCount: 0, matureAt: 0 });
        var nextDex = Object.assign({}, prev.dex || {});
        var prevD = nextDex[res.crop.id];
        nextDex[res.crop.id] = {
          count: ((prevD && prevD.count) || 0) + 1,
          bestQuality: res.quality.label,
          firstAt: (prevD && prevD.firstAt) || Date.now()
        };
        var patch = {
          coins: prev.coins + (isNewDex ? 30 : 0),
          dex: nextDex,
          warehouse: [itemObj].concat(prev.warehouse || []).slice(0, 120)
        };
        patch[key] = arr;
        return Object.assign({}, prev, patch);
      });
      setSelectedPlotIdx(null);
      setHarvestTicket(Object.assign({}, itemObj, { isNewDex: isNewDex }));
    };

    // 黑猫（传讯名士）巡园帮忙 + AI 活人感对话
    var handleCompanionHelpOrChat = async function (overrideMsg, autoAction) {
      var text = String(overrideMsg || chatInput || "").trim();
      if (!text && !autoAction) return;
      if (isAiBusy) return;
      setChatInput("");

      var actionNote = "";
      if (autoAction && scene !== "cathome") {
        // 黑猫自主找一块最需要打理的田：先收熟菜 -> 否则浇水 -> 否则种普通种子
        var targetIdx = -1;
        for (var i = 0; i < currentPlots.length; i++) {
          var p = currentPlots[i];
          if (p.unlocked && p.seedType && nowTick < p.matureAt && p.waterCount < 6) {
            targetIdx = i;
            updatePlotAt(i, function (pl) {
              return Object.assign({}, pl, { waterCount: Math.min(6, (pl.waterCount || 0) + 2), matureAt: Math.max(Date.now(), pl.matureAt - 8000), lastActor: companionChar ? companionChar.name : "黑猫" });
            });
            actionNote = "我顺手给 " + (i + 1) + " 号地浇了两次水。";
            break;
          }
        }
        if (targetIdx === -1) {
          for (var j = 0; j < currentPlots.length; j++) {
            var p2 = currentPlots[j];
            if (p2.unlocked && !p2.seedType && save.coins >= 8) {
              targetIdx = j;
              var now = Date.now();
              commitSave(function (prev) {
                var key = scene === "greenhouse" ? "greenhousePlots" : "gardenPlots";
                var arr = (prev[key] || []).slice();
                arr[j] = Object.assign({}, arr[j], { seedType: "common", plantedAt: now, waterCount: 1, matureAt: now + GROW_DURATION_MS - 4000, lastActor: companionChar ? companionChar.name : "黑猫" });
                var patch = { coins: prev.coins - 8 };
                patch[key] = arr;
                return Object.assign({}, prev, patch);
              });
              actionNote = "我替你在 " + (j + 1) + " 号空地种下了一株神秘幼苗。";
              break;
            }
          }
        }
        if (targetIdx !== -1 && currentCoords[targetIdx]) {
          setBlackCat(function (prev) {
            return Object.assign({}, prev, { x: currentCoords[targetIdx].x, y: currentCoords[targetIdx].y - 6, walking: true });
          });
          setTimeout(function () { setBlackCat(function (prev) { return Object.assign({}, prev, { walking: false }); }); }, 1000);
        }
      }

      if (text) flashCatBubble("white", text);
      if (!companionChar || typeof global.sendToLLM !== "function") {
        if (actionNote) flashCatBubble("black", actionNote);
        return;
      }

      setIsAiBusy(true);
      try {
        var worldCtx = "";
        if (typeof global.getWorldBookContext === "function") {
          try { worldCtx = await global.getWorldBookContext(); } catch (_) {}
        }
        var summary = "当前金币 " + save.coins + "，已收集图鉴 " + Object.keys(save.dex || {}).length + "/123 种。" + (actionNote ? ("刚刚黑猫执行了：" + actionNote) : "");
        var built = buildGardenCatChatPrompt({
          charObj: companionChar,
          myPersona: myPersona,
          sceneName: sceneInfo.name,
          seasonName: seasonName,
          gardenSummary: summary,
          worldContext: worldCtx,
          userSay: text || ("帮我看看花园，" + (actionNote || "顺便陪我歇一会儿。"))
        });
        await new Promise(function (resolve) {
          global.sendToLLM(
            [{ role: "system", content: built.sysPrompt }, { role: "user", content: built.userPrompt }],
            null,
            function (reply) {
              var clean = String(reply || "").trim().slice(0, 120) || actionNote || "喵，这片地长势正旺呢。";
              flashCatBubble("black", clean);
              resolve();
            },
            function () {
              if (actionNote) flashCatBubble("black", actionNote);
              resolve();
            }
          );
        });
      } finally {
        setIsAiBusy(false);
      }
    };

    var getCatSprite = function (color, cat) {
      var base = "assets/rainholm_garden/cats/" + color + "/";
      if (!cat.walking) return base + "idle.webp?v=2";
      return base + cat.dir + "-" + cat.frame + ".webp?v=2";
    };

    var glassDark = {
      background: "rgba(26, 22, 18, 0.56)",
      backdropFilter: "blur(10px)",
      WebkitBackdropFilter: "blur(10px)",
      border: "1px solid rgba(255, 255, 255, 0.22)",
      color: "#FAF6EE"
    };
    var glassLight = {
      background: "rgba(255, 252, 246, 0.78)",
      backdropFilter: "blur(10px)",
      WebkitBackdropFilter: "blur(10px)",
      border: "1px solid rgba(255, 255, 255, 0.58)",
      color: "#3A3127"
    };

    var dexCount = Object.keys(save.dex || {}).length;
    var totalCrops = (data.CROPS || []).length;
    var activePlot = selectedPlotIdx !== null ? currentPlots[selectedPlotIdx] : null;

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9996,
          background: "#1E1B17",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif",
          overflow: "hidden",
          userSelect: "none"
        }
      },
      // ==================== 1. 全屏手绘 3:2 比例锁定世界画布（手机可单指左右平移，热区100%像素对齐！） ====================
      React.createElement(
        "div",
        {
          ref: scrollStageRef,
          className: "no-scrollbar",
          style: {
            position: "absolute",
            inset: 0,
            overflowX: "auto",
            overflowY: "hidden",
            WebkitOverflowScrolling: "touch"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) {
              if (selectedPlotIdx !== null) { setSelectedPlotIdx(null); return; }
              var rect = e.currentTarget.getBoundingClientRect();
              var xp = ((e.clientX - rect.left) / rect.width) * 100;
              var yp = ((e.clientY - rect.top) / rect.height) * 100;
              moveWhiteCatTo(xp, yp);
            },
            style: {
              position: "relative",
              height: "100%",
              aspectRatio: "3 / 2",
              minWidth: "100%",
              backgroundImage: "url('" + bgUrl + "')",
              backgroundSize: "100% 100%",
              backgroundPosition: "center",
              transition: "background-image 0.45s ease"
            }
          },
          // 菜畦 / 花盆精准透明热区（无遮挡灰框，直接贴合手绘土畦与花盆）
          scene !== "cathome" && currentPlots.map(function (pl, idx) {
            var pos = currentCoords[idx] || { x: 50, y: 50 };
            var isMature = Boolean(pl.seedType && nowTick >= pl.matureAt);
            var remainSec = pl.seedType ? Math.max(0, Math.ceil((pl.matureAt - nowTick) / 1000)) : 0;
            var stageIdx = 0;
            if (pl.seedType) {
              if (isMature) stageIdx = 5;
              else {
                var frac = 1 - remainSec / (GROW_DURATION_MS / 1000);
                stageIdx = Math.min(4, Math.max(0, Math.floor(frac * 5)));
              }
            }
            var plantImg = (data.PLANTS && data.PLANTS[stageIdx]) || "assets/rainholm_garden/plants/plant-0.png";

            return React.createElement(
              "div",
              {
                key: idx,
                onClick: function (e) {
                  e.stopPropagation();
                  moveWhiteCatTo(pos.x - 5, pos.y + 3);
                  if (!pl.unlocked) {
                    var cost = UNLOCK_PLOT_COSTS[idx] || 150;
                    if (save.coins < cost) { flashCatBubble("black", "开垦 " + (idx + 1) + " 号地需要 " + cost + " 金哦。"); return; }
                    commitSave(function (prev) {
                      var key = scene === "greenhouse" ? "greenhousePlots" : "gardenPlots";
                      var arr = (prev[key] || []).slice();
                      arr[idx] = Object.assign({}, arr[idx], { unlocked: true });
                      var patch = { coins: prev.coins - cost };
                      patch[key] = arr;
                      return Object.assign({}, prev, patch);
                    });
                    flashCatBubble("white", "新开垦了 " + (idx + 1) + " 号地！");
                    return;
                  }
                  if (isMature) {
                    handleHarvest(idx);
                  } else {
                    setSelectedPlotIdx(idx);
                  }
                },
                style: {
                  position: "absolute",
                  left: pos.x + "%",
                  top: pos.y + "%",
                  transform: "translate(-50%, -50%)",
                  width: scene === "greenhouse" ? "7%" : "13%",
                  height: scene === "greenhouse" ? "9%" : "11%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  zIndex: 8
                }
              },
              !pl.unlocked
                ? React.createElement("span", { style: { fontSize: "10px", fontWeight: "bold", padding: "3px 8px", borderRadius: "999px", background: "rgba(32,26,20,0.62)", backdropFilter: "blur(6px)", color: "#F4E5C8", border: "1px solid rgba(255,255,255,0.22)", whiteSpace: "nowrap" } }, "开垦 " + (UNLOCK_PLOT_COSTS[idx] || 150) + "金")
                : pl.seedType
                  ? React.createElement(
                      React.Fragment,
                      null,
                      React.createElement("img", { src: plantImg, alt: "", style: { width: "48px", height: "44px", objectFit: "contain", marginTop: "-14px", filter: isMature ? "drop-shadow(0 0 9px rgba(255,232,148,0.95))" : "drop-shadow(0 3px 4px rgba(0,0,0,0.25))" } }),
                      React.createElement("span", { style: { fontSize: "9.5px", fontWeight: "bold", padding: "1px 7px", borderRadius: "999px", background: isMature ? "rgba(196,91,56,0.92)" : "rgba(24,22,18,0.66)", color: "#FFFFFF", marginTop: "-2px", whiteSpace: "nowrap" } }, isMature ? "可收获" : (remainSec + "s · 水" + pl.waterCount))
                    )
                  : React.createElement("span", { style: { fontSize: "10px", fontWeight: "bold", padding: "2px 8px", borderRadius: "999px", background: "rgba(255,252,246,0.68)", backdropFilter: "blur(6px)", color: "#4A3A28", border: "1px solid rgba(255,255,255,0.5)", whiteSpace: "nowrap" } }, "+ 种植")
            );
          }),

        // 猫猫小窝互动点
        scene === "cathome" && CATHOME_SPOTS.map(function (sp) {
          return React.createElement("button", {
            key: sp.id,
            type: "button",
            onClick: function (e) {
              e.stopPropagation();
              moveWhiteCatTo(sp.x - 5, sp.y);
              setBlackCat(function (p) { return Object.assign({}, p, { x: sp.x + 6, y: sp.y, walking: false }); });
              flashCatBubble("white", "一起窝在" + sp.label.split(" · ")[0] + "上歇会儿吧~");
              flashCatBubble("black", (companionChar ? companionChar.name + "：" : "") + "嗯，今日风暖，正好打个盹。");
            },
            style: Object.assign({}, glassLight, {
              position: "absolute",
              left: sp.x + "%",
              top: sp.y + "%",
              transform: "translate(-50%, -50%)",
              padding: "6px 11px",
              borderRadius: "999px",
              fontSize: "11px",
              fontWeight: "bold",
              cursor: "pointer",
              zIndex: 8
            })
          }, sp.label);
        }),

        // 白猫（你）+ 磨砂漫画气泡
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); flashCatBubble("white", "喵~"); },
            style: {
              position: "absolute",
              left: whiteCat.x + "%",
              top: whiteCat.y + "%",
              transform: "translate(-50%, -50%)",
              transition: "left 0.9s ease-out, top 0.9s ease-out",
              zIndex: 14,
              cursor: "pointer"
            }
          },
          whiteCat.bubble && React.createElement(
            "div",
            {
              style: Object.assign({}, glassLight, {
                position: "absolute",
                bottom: "62px",
                left: "50%",
                transform: "translateX(-50%)",
                whiteSpace: "nowrap",
                maxWidth: "190px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                padding: "5px 10px",
                borderRadius: "12px",
                fontSize: "11px",
                fontWeight: "bold",
                boxShadow: "0 4px 12px rgba(0,0,0,0.16)"
              })
            },
            whiteCat.bubble
          ),
          React.createElement("img", { src: getCatSprite("white", whiteCat), alt: "", style: { width: "62px", height: "62px", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.28))" } })
        ),

        // 黑猫（传讯名士）+ 磨砂漫画气泡
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); flashCatBubble("black", (companionChar ? companionChar.name + "：" : "") + "喵……别戳我耳朵。"); },
            style: {
              position: "absolute",
              left: blackCat.x + "%",
              top: blackCat.y + "%",
              transform: "translate(-50%, -50%)",
              transition: "left 1.2s ease-in-out, top 1.2s ease-in-out",
              zIndex: 15,
              cursor: "pointer"
            }
          },
          blackCat.bubble && React.createElement(
            "div",
            {
              style: {
                position: "absolute",
                bottom: "64px",
                left: "50%",
                transform: "translateX(-50%)",
                width: "max-content",
                maxWidth: "215px",
                padding: "7px 11px",
                borderRadius: "14px",
                background: "rgba(255, 252, 246, 0.78)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
                border: "1px solid rgba(255,255,255,0.62)",
                color: "#2E261E",
                fontSize: "11.5px",
                lineHeight: "1.48",
                boxShadow: "0 6px 18px rgba(0,0,0,0.2)"
              }
            },
            companionChar && React.createElement("div", { style: { fontSize: "10px", fontWeight: "bold", color: "#6E5233", marginBottom: "2px" } }, companionChar.name + "（黑猫）"),
            blackCat.bubble
          ),
          React.createElement("img", { src: getCatSprite("black", blackCat), alt: "", style: { width: "64px", height: "64px", objectFit: "contain", filter: "drop-shadow(0 4px 6px rgba(0,0,0,0.32))" } })
        )
        )
      ),

      // ==================== 2. 顶部磨砂悬浮极简 HUD（2行流式，0 Emoji） ====================
      React.createElement(
        "div",
        { style: { position: "absolute", top: "max(10px, env(safe-area-inset-top))", left: "10px", right: "10px", zIndex: 20, display: "flex", flexDirection: "column", gap: "6px", pointerEvents: "none" } },
        // Row 1：退出 + 三场景切换 | 金币 + 昼夜 + 致谢
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("button", { type: "button", onClick: function () { if (onClose) onClose(); }, style: Object.assign({}, glassDark, { padding: "5px 9px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, "← 退出"),
            React.createElement(
              "div",
              { style: Object.assign({}, glassDark, { display: "inline-flex", padding: "2px", borderRadius: "999px" }) },
              [
                { k: "garden", l: "花园" },
                { k: "greenhouse", l: "花房" },
                { k: "cathome", l: "小窝" }
              ].map(function (s) {
                var act = scene === s.k;
                return React.createElement("button", {
                  key: s.k,
                  type: "button",
                  onClick: function () { setScene(s.k); setSelectedPlotIdx(null); },
                  style: { padding: "3px 8px", borderRadius: "999px", border: "none", background: act ? "#F4D694" : "transparent", color: act ? "#2C241B" : "#FAF6EE", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }
                }, s.l);
              })
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("div", { style: Object.assign({}, glassDark, { padding: "5px 9px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "bold", color: "#F4D694", whiteSpace: "nowrap" }) }, save.coins + " 金"),
            React.createElement("button", { type: "button", title: "切换昼夜", onClick: function () { setIsNight(!isNight); }, style: Object.assign({}, glassDark, { width: "28px", height: "28px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }) }, iconSunMoon(React, isNight, 13, "#F4D694")),
            React.createElement("button", { type: "button", title: "致谢与许可", onClick: function () { setActiveModal("credits"); }, style: Object.assign({}, glassDark, { width: "28px", height: "28px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }) }, iconInfo(React, 13, "#FAF6EE"))
          )
        ),
        // Row 2：黑猫名士名牌 + 季节 | 图鉴 + 菜篮
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("button", {
              type: "button",
              onClick: function () { setActiveModal("companions"); },
              style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "5px", padding: "4px 9px", borderRadius: "999px", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" })
            }, renderAvatarNode(React, companionChar, 18), companionChar ? (companionChar.name + " · 黑猫") : "选黑猫名士"),
            React.createElement("button", {
              type: "button",
              onClick: function () { commitSave(function (p) { return Object.assign({}, p, { seasonIdx: ((p.seasonIdx || 0) + 1) % 4 }); }); },
              style: Object.assign({}, glassDark, { padding: "4px 8px", borderRadius: "999px", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" })
            }, seasonName + "季")
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            React.createElement("button", { type: "button", onClick: function () { setActiveModal("dex"); }, style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "4px", padding: "4px 9px", borderRadius: "999px", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, iconBook(React, 11, "#3A3127"), "图鉴 " + dexCount + "/" + totalCrops),
            React.createElement("button", { type: "button", onClick: function () { setActiveModal("warehouse"); }, style: Object.assign({}, glassLight, { display: "inline-flex", alignItems: "center", gap: "4px", padding: "4px 9px", borderRadius: "999px", fontSize: "11px", fontWeight: "bold", cursor: "pointer", whiteSpace: "nowrap" }) }, iconBasket(React, 11, "#3A3127"), "菜篮(" + (save.warehouse || []).length + ")")
          )
        )
      ),

      // ==================== 3. 菜畦操作磨砂浮条（选定某块地时弹出） ====================
      activePlot && React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: Object.assign({}, glassLight, {
            position: "absolute",
            left: "50%",
            bottom: "80px",
            transform: "translateX(-50%)",
            zIndex: 24,
            width: "min(330px, 90vw)",
            padding: "12px 14px",
            borderRadius: "18px",
            boxShadow: "0 10px 28px rgba(0,0,0,0.24)",
            display: "flex",
            flexDirection: "column",
            gap: "8px"
          })
        },
        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
          React.createElement("span", { style: { fontSize: "13px", fontWeight: "bold" } }, (scene === "greenhouse" ? "花盆 #" : "菜畦 #") + (selectedPlotIdx + 1) + (activePlot.seedType ? (" · 浇水 " + activePlot.waterCount + "/6") : " · 空地待种")),
          React.createElement("button", { type: "button", onClick: function () { setSelectedPlotIdx(null); }, style: { background: "none", border: "none", fontSize: "18px", color: "#7B7265", cursor: "pointer" } }, "×")
        ),
        !activePlot.seedType
          ? React.createElement(
              "div",
              { style: { display: "flex", gap: "8px" } },
              React.createElement("button", { type: "button", onClick: function () { handlePlant(selectedPlotIdx, "common"); }, style: { flex: 1, padding: "9px", borderRadius: "10px", border: "1px solid #CBBFA9", background: "#FFFFFF", color: "#3A3127", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, "普通种子 (8金)"),
              React.createElement("button", { type: "button", onClick: function () { handlePlant(selectedPlotIdx, "fantasy"); }, style: { flex: 1, padding: "9px", borderRadius: "10px", border: "none", background: "#5A3F7A", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, "奇幻种子 (40金)")
            )
          : React.createElement(
              "div",
              { style: { display: "flex", gap: "8px" } },
              React.createElement("button", { type: "button", onClick: function () { handleWater(selectedPlotIdx, false); }, style: { flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px", padding: "9px", borderRadius: "10px", border: "1px solid #B7CED8", background: "#E8F2F6", color: "#2A5A70", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, iconDroplet(React, 13, "#2A5A70"), "浇水叠运"),
              React.createElement("button", { type: "button", onClick: function () { handleWater(selectedPlotIdx, true); }, style: { flex: 1, padding: "9px", borderRadius: "10px", border: "none", background: "#2A5A70", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold", cursor: "pointer" } }, "一键浇满(6/6)")
            )
      ),

      // ==================== 4. 毛玻璃收获票签（揭晓盲盒作物 + 收背包/三成售出） ====================
      harvestTicket && React.createElement(
        "div",
        {
          onClick: function () { setHarvestTicket(null); },
          style: { position: "absolute", inset: 0, zIndex: 28, background: "rgba(16,14,12,0.34)", display: "flex", alignItems: "center", justifyContent: "center", padding: "18px" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: {
              width: "min(316px, 88vw)",
              padding: "18px 16px",
              borderRadius: "20px",
              background: "rgba(255, 252, 246, 0.90)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              border: "1.5px solid rgba(255,255,255,0.75)",
              boxShadow: "0 16px 40px rgba(0,0,0,0.28)",
              color: "#2C2823",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "8px"
            }
          },
          React.createElement("div", { style: { fontSize: "10.5px", letterSpacing: "2px", color: "#8C8274", fontWeight: "bold" } }, "HARVEST TICKET · 收获票签"),
          React.createElement("img", { src: harvestTicket.image, alt: "", style: { width: "92px", height: "92px", objectFit: "contain", filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.16))" } }),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", justifyContent: "center" } },
            React.createElement("span", { style: { fontSize: "16.5px", fontWeight: "bold" } }, harvestTicket.name),
            React.createElement("span", { style: { fontSize: "10.5px", fontWeight: "bold", padding: "2px 8px", borderRadius: "999px", background: (RARITY_META[harvestTicket.rarity] || RARITY_META.common).bg, color: (RARITY_META[harvestTicket.rarity] || RARITY_META.common).fg } }, (RARITY_META[harvestTicket.rarity] || RARITY_META.common).label + " · " + harvestTicket.qualityLabel),
            harvestTicket.isNewDex && React.createElement("span", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#A82C24" } }, "新图鉴 +30金")
          ),
          harvestTicket.desc && React.createElement("div", { style: { fontSize: "12px", color: "#524A40", lineHeight: "1.55" } }, harvestTicket.desc),
          React.createElement("div", { style: { fontSize: "11px", color: "#8B8071" } }, "估价 " + harvestTicket.value + " 金（售出按三成同步我的金库 +" + Math.max(1, Math.round(harvestTicket.value * VAULT_RATIO)) + " 金）"),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "7px", width: "100%", marginTop: "4px" } },
            React.createElement("button", {
              type: "button",
              onClick: async function () {
                var r = await depositCropToBackpack(harvestTicket);
                if (r.ok) {
                  commitSave(function (p) { return Object.assign({}, p, { warehouse: (p.warehouse || []).filter(function (x) { return x.uid !== harvestTicket.uid; }) }); });
                  flashCatBubble("white", "已将【" + r.itemName + "】收入我的背包！");
                  setHarvestTicket(null);
                } else {
                  global.alert && global.alert(r.reason || "收入背包失败");
                }
              },
              style: { flex: 1, padding: "8px", borderRadius: "10px", border: "1px solid #C5D6CC", background: "#EEF5F1", color: "#2F5E48", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer" }
            }, "收背包"),
            React.createElement("button", {
              type: "button",
              onClick: function () {
                var v = harvestTicket.value || 12;
                var vr = creditGardenVaultThirtyPercent(v, "寻霖花园 · 售出【" + harvestTicket.name + "】三成分润");
                commitSave(function (p) {
                  return Object.assign({}, p, {
                    coins: p.coins + v,
                    warehouse: (p.warehouse || []).filter(function (x) { return x.uid !== harvestTicket.uid; })
                  });
                });
                flashCatBubble("white", "售出 +" + v + " 金，金库同步 +" + (vr.credited || 0) + " 金！");
                setHarvestTicket(null);
              },
              style: { flex: 1, padding: "8px", borderRadius: "10px", border: "none", background: "#2C2823", color: "#FFFFFF", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer" }
            }, "立刻售出")
          )
        )
      ),

      // ==================== 5. 底部磨砂闲聊与巡园帮忙栏 ====================
      React.createElement(
        "div",
        { style: { position: "absolute", left: "10px", right: "10px", bottom: "max(12px, env(safe-area-inset-bottom))", zIndex: 20, maxWidth: "520px", margin: "0 auto", display: "flex", gap: "6px" } },
        React.createElement("button", {
          type: "button",
          disabled: isAiBusy,
          onClick: function () { handleCompanionHelpOrChat("", true); },
          style: Object.assign({}, glassDark, { padding: "9px 11px", borderRadius: "12px", fontSize: "11.5px", fontWeight: "bold", color: "#F4D694", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 })
        }, "请黑猫巡园"),
        React.createElement("input", {
          type: "text",
          value: chatInput,
          onChange: function (e) { setChatInput(e.target.value); },
          onKeyDown: function (e) { if (e.key === "Enter") handleCompanionHelpOrChat(); },
          placeholder: companionChar ? ("和黑猫 " + companionChar.name + " 说句话...") : "在花园里说句话...",
          style: Object.assign({}, glassLight, { flex: 1, padding: "8px 11px", borderRadius: "12px", fontSize: "12px", outline: "none", fontFamily: "inherit" })
        }),
        React.createElement("button", {
          type: "button",
          disabled: isAiBusy || !chatInput.trim(),
          onClick: function () { handleCompanionHelpOrChat(); },
          style: Object.assign({}, glassDark, { padding: "8px 13px", borderRadius: "12px", fontSize: "12px", fontWeight: "bold", cursor: "pointer", flexShrink: 0 })
        }, isAiBusy ? "..." : "说")
      ),

      // ==================== 6. 弹窗群：123作物图鉴 / 菜篮 / 选黑猫名士 / 合规致谢 ====================
      activeModal !== "none" && React.createElement(
        "div",
        { onClick: function () { setActiveModal("none"); }, style: { position: "fixed", inset: 0, background: "rgba(18,16,14,0.58)", zIndex: 10012, display: "flex", flexDirection: "column", justifyContent: "flex-end" } },
        React.createElement(
          "div",
          { onClick: function (e) { e.stopPropagation(); }, className: "no-scrollbar", style: { width: "100%", maxHeight: "82vh", overflowY: "auto", background: "#FAF8F3", color: "#2C2823", borderTopLeftRadius: "22px", borderTopRightRadius: "22px", padding: "18px 16px 26px", display: "flex", flexDirection: "column", gap: "12px" } },
          // 图鉴
          activeModal === "dex" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "123 种神秘作物图鉴（已收录 " + dexCount + " / " + totalCrops + "）"),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: "8px" } },
              (data.CROPS || []).map(function (c) {
                var got = save.dex && save.dex[c.id];
                var rM = RARITY_META[c.rarity] || RARITY_META.common;
                return React.createElement(
                  "div",
                  { key: c.id, style: { padding: "8px 6px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid " + (got ? rM.border : "#E6E0D4"), textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" } },
                  React.createElement("img", { src: c.image, loading: "lazy", alt: "", style: { width: "54px", height: "54px", objectFit: "contain", filter: got ? "none" : "brightness(0) opacity(0.2)" } }),
                  React.createElement("div", { style: { fontSize: "11px", fontWeight: "bold", color: got ? "#2C2823" : "#A0988C" } }, got ? c.name : "？？？"),
                  got && React.createElement("div", { style: { fontSize: "9.5px", color: rM.fg } }, "收 " + got.count + " 次")
                );
              })
            )
          ),

          // 菜篮（收背包 + 三成同步金库）
          activeModal === "warehouse" && React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
              React.createElement("div", null,
                React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "我的菜篮 (" + (save.warehouse || []).length + ")"),
                React.createElement("div", { style: { fontSize: "11px", color: "#8A8072" } }, "售出按三成（30%）自动同步我的金库与收支明细")
              ),
              (save.warehouse || []).length > 0 && React.createElement("button", {
                type: "button",
                onClick: function () {
                  var total = (save.warehouse || []).reduce(function (s, x) { return s + (x.value || 10); }, 0);
                  if (total <= 0) return;
                  var vr = creditGardenVaultThirtyPercent(total, "寻霖花园 · 批量售出作物三成分润");
                  commitSave(function (p) { return Object.assign({}, p, { coins: p.coins + total, warehouse: [] }); });
                  flashCatBubble("white", "清空菜篮 +" + total + " 金，金库同步 +" + (vr.credited || 0) + " 金！");
                },
                style: { padding: "6px 11px", borderRadius: "999px", border: "none", background: "#5A7D6C", color: "#FFFFFF", fontSize: "11px", fontWeight: "bold", cursor: "pointer", flexShrink: 0 }
              }, "一键全售")
            ),
            (save.warehouse || []).length === 0
              ? React.createElement("div", { style: { textAlign: "center", padding: "32px", color: "#968E82", fontSize: "12.5px" } }, "菜篮空空如也，去院子里种点什么吧。")
              : (save.warehouse || []).map(function (it) {
                  return React.createElement(
                    "div",
                    { key: it.uid, style: { display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid #E5DEC9" } },
                    React.createElement("img", { src: it.image, loading: "lazy", alt: "", style: { width: "42px", height: "42px", objectFit: "contain", flexShrink: 0 } }),
                    React.createElement(
                      "div",
                      { style: { flex: 1, minWidth: 0 } },
                      React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold" } }, it.name + "（" + it.qualityLabel + "）"),
                      React.createElement("div", { style: { fontSize: "11px", color: "#8A8072" } }, "售 " + it.value + " 金 · 金库 +" + Math.max(1, Math.round(it.value * VAULT_RATIO)))
                    ),
                    React.createElement("button", {
                      type: "button",
                      onClick: async function () {
                        var r = await depositCropToBackpack(it);
                        if (!r.ok) { global.alert && global.alert(r.reason); return; }
                        commitSave(function (p) { return Object.assign({}, p, { warehouse: (p.warehouse || []).filter(function (x) { return x.uid !== it.uid; }) }); });
                        flashCatBubble("white", "已将【" + r.itemName + "】收入我的背包！");
                      },
                      style: { padding: "5px 8px", borderRadius: "8px", border: "1px solid #C5D6CC", background: "#EEF5F1", color: "#2F5E48", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }
                    }, "收背包"),
                    React.createElement("button", {
                      type: "button",
                      onClick: function () {
                        var v = it.value || 10;
                        var vr = creditGardenVaultThirtyPercent(v, "寻霖花园 · 售出【" + it.name + "】三成分润");
                        commitSave(function (p) { return Object.assign({}, p, { coins: p.coins + v, warehouse: (p.warehouse || []).filter(function (x) { return x.uid !== it.uid; }) }); });
                        flashCatBubble("white", "售出 +" + v + " 金（金库 +" + (vr.credited || 0) + "）");
                      },
                      style: { padding: "5px 9px", borderRadius: "8px", border: "1px solid #D4C8B4", background: "#FAF4E8", color: "#6A5334", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }
                    }, "售出")
                  );
                })
          ),

          // 选择黑猫搭档名士
          activeModal === "companions" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "选择同住花园的黑猫名士"),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: "8px" } },
              characters.map(function (c) {
                var act = String(c.id) === String(save.companionCharId);
                return React.createElement(
                  "button",
                  {
                    key: c.id,
                    type: "button",
                    onClick: function () {
                      commitSave(function (p) { return Object.assign({}, p, { companionCharId: String(c.id) }); });
                      setActiveModal("none");
                      flashCatBubble("black", "今天这片小花园，就由我陪你一起打理吧。");
                    },
                    style: { padding: "9px 6px", borderRadius: "12px", border: act ? "1.5px solid #2C2823" : "1px solid #E5DEC9", background: act ? "#EFE8DA" : "#FFFFFF", display: "flex", flexDirection: "column", alignItems: "center", gap: "5px", cursor: "pointer" }
                  },
                  renderAvatarNode(React, c, 34),
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold" } }, c.name)
                );
              })
            )
          ),

          // 合规非商致谢与许可弹窗
          activeModal === "credits" && React.createElement(
            React.Fragment,
            null,
            React.createElement("div", { style: { fontSize: "15.5px", fontWeight: "bold" } }, "致谢与非商业许可声明"),
            React.createElement(
              "div",
              { style: { fontSize: "12px", color: "#4A4339", lineHeight: "1.75", padding: "12px 14px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #E5DEC9", display: "flex", flexDirection: "column", gap: "6px" } },
              React.createElement("div", null, "本模块的手绘花园/花房/小窝场景、123 种作物原画、双猫形象与盲盒种植规则源自开源/源可用项目「Rainholm Garden」及其上游项目："),
              React.createElement("div", { style: { fontWeight: "bold" } }, "1. 种植引擎 aifarm-oss：Required Notice: Copyright 2026 tutusagi.（PolyForm Noncommercial License 1.0.0）"),
              React.createElement("div", { style: { fontWeight: "bold" } }, "2. Rainholm Garden 代码与原创场景/作物原画：suwanblue & Kelin & Guchen Zoran（MIT）"),
              React.createElement("div", { style: { fontWeight: "bold" } }, "3. 白猫/黑猫角色形象：LittleCat by Ezri（Ezri Free Material License，不可转卖模型本身）"),
              React.createElement("div", null, "完整协议与归属副本已随包留存于 assets/rainholm_garden/LICENSE、NOTICE 与 LICENSE-Ezri.txt。本小手机集成仅供永久个人非商业游玩与学习。")
            )
          )
        )
      )
    );
  }

  return {
    createDefaultSave: createDefaultSave,
    loadGardenSave: loadGardenSave,
    persistGardenSave: persistGardenSave,
    rollHarvestCrop: rollHarvestCrop,
    creditGardenVaultThirtyPercent: creditGardenVaultThirtyPercent,
    depositCropToBackpack: depositCropToBackpack,
    isValidSingleCharacter: isValidSingleCharacter,
    buildGardenCatChatPrompt: buildGardenCatChatPrompt,
    RainholmGardenApp: RainholmGardenApp
  };
});

