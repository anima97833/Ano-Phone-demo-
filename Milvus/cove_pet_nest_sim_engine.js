/**
 * Milvus/cove_pet_nest_sim_engine.js
 * 「灵宠屋」核心仿真、多屋主隔离 IndexedDB 与聊天换粮引擎
 *
 * 完整移植 moonlin1213/cove-pet-nest 核心规则：
 * - ledger.py 梯度换粮（前 4000 token 每 200 得 1 粒，之后每 800 得 1 粒，日上限 40 粒 + 首聊基础粮 + 首次领养 36 粒）
 * - store.py 饱腹自然衰减（2/小时）、防刷成长递减、6 维确定性性格种子
 * - growth.py 神秘蛋 5 维相处信号孵化与持续蜕变相册
 * - keepsakes.py 藤篮玩具箱、纸心小纸条与爬宠微景栖息地
 * - 新增：一楼多舍（「我的主屋」+ 所有传讯名士各自独立的「名士灵宠舍」）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root, require("./cove_pet_nest_data.js"));
  } else {
    root.CovePetNestSimEngine = factory(root, root.CovePetNestData);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global, DATA) {
  "use strict";

  var DB_NAME = "milvus_pet_nest_idb";
  var DB_VERSION = 1;
  var STORE_HOUSES = "houses";
  var STORE_META = "meta";
  var META_KEY_PANTRY = "shared_pantry_v1";

  var _dbPromise = null;
  var _memHouses = {};
  var _memMeta = {};

  // ==================== 基础工具 ====================

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function hash32(str) {
    var h = 2166136261;
    var s = String(str || "");
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function localDayKey(ts) {
    var d = new Date(ts || Date.now());
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  function daysBetween(tsA, tsB) {
    var a = new Date(localDayKey(tsA) + "T00:00:00");
    var b = new Date(localDayKey(tsB) + "T00:00:00");
    return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
  }

  function buildTemperament(seed) {
    var traits = {};
    var defs = DATA.TRAIT_DEFS || [];
    for (var i = 0; i < defs.length; i++) {
      var k = defs[i].key;
      var h = hash32(String(seed) + ":" + k);
      traits[k] = Math.round((10 + (80 * h) / 4294967295) * 100) / 100;
    }
    return traits;
  }

  function normalizeOwnerId(ownerId) {
    var s = String(ownerId == null ? "user" : ownerId).trim();
    return s || "user";
  }

  // ==================== IndexedDB / 内存双轨持久化 ====================

  function hasIDB() {
    return typeof global.indexedDB !== "undefined" && global.indexedDB !== null;
  }

  function openDB() {
    if (!hasIDB()) return Promise.resolve(null);
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve) {
      try {
        var req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_HOUSES)) {
            db.createObjectStore(STORE_HOUSES, { keyPath: "ownerId" });
          }
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, { keyPath: "key" });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
    return _dbPromise;
  }

  function idbGet(storeName, key) {
    return openDB().then(function (db) {
      if (!db) {
        var bag = storeName === STORE_HOUSES ? _memHouses : _memMeta;
        return bag[key] ? clone(bag[key]) : null;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).get(key);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (_) {
          resolve(null);
        }
      });
    });
  }

  function idbPut(storeName, val) {
    return openDB().then(function (db) {
      if (!db) {
        if (storeName === STORE_HOUSES) _memHouses[val.ownerId] = clone(val);
        else _memMeta[val.key] = clone(val);
        return true;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).put(val);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) {
          resolve(false);
        }
      });
    });
  }

  function idbGetAll(storeName) {
    return openDB().then(function (db) {
      if (!db) {
        var bag = storeName === STORE_HOUSES ? _memHouses : _memMeta;
        return Object.keys(bag).map(function (k) { return clone(bag[k]); });
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (_) {
          resolve([]);
        }
      });
    });
  }

  // ==================== 默认数据结构 ====================

  function createDefaultPantry() {
    return {
      key: META_KEY_PANTRY,
      grains: 0,
      firstAdoptionGranted: false,
      usageDays: {},       // { "2026-12-10": { tokens: 0, baseline: 0 } }
      seenMsgIds: [],      // 近期幂等去重队列（最多保留 400 条）
      ledger: [],          // 换粮账本（最多保留 80 条）
      updatedAt: Date.now(),
    };
  }

  function createDefaultHouse(ownerId, ownerName) {
    var now = Date.now();
    var starterToys = (DATA.STARTER_TOYS || []).slice(0, 3).map(function (t, idx) {
      return {
        id: t.id + "_" + hash32(ownerId).toString(36).slice(0, 4),
        name: t.name,
        origin: t.origin,
        iconKey: t.iconKey,
        forms: t.forms.slice(),
        color: t.color,
        form: 0,
        placed: idx === 0,
        x: idx === 0 ? 0.24 : 0.5,
        y: idx === 0 ? 0.78 : 0.76,
        plays: {},
        createdAt: now - (3 - idx) * 60000,
      };
    });

    return {
      ownerId: normalizeOwnerId(ownerId),
      ownerName: String(ownerName || (ownerId === "user" ? "我的主屋" : "名士灵宠舍")),
      pets: [],
      events: [],          // 照顾记录（最新在前，最多 120 条）
      toys: starterToys,
      notes: [],           // 纸心小纸条（最新在前，最多 80 条）
      habitats: {},        // { [petId]: { theme: "interior", decor: ["hide","stone","fern"] } }
      relationships: [],   // { day, signals: { affection.. }, occurredAt }
      photos: [],          // 生活照记录（最新在前，最多 40 条）
      createdAt: now,
      updatedAt: now,
    };
  }

  async function loadPantry() {
    var p = await idbGet(STORE_META, META_KEY_PANTRY);
    if (!p) {
      p = createDefaultPantry();
      await idbPut(STORE_META, p);
    }
    if (!p.usageDays) p.usageDays = {};
    if (!Array.isArray(p.seenMsgIds)) p.seenMsgIds = [];
    if (!Array.isArray(p.ledger)) p.ledger = [];
    return p;
  }

  async function savePantry(pantry) {
    pantry.updatedAt = Date.now();
    if (pantry.seenMsgIds.length > 400) {
      pantry.seenMsgIds = pantry.seenMsgIds.slice(pantry.seenMsgIds.length - 400);
    }
    if (pantry.ledger.length > 80) {
      pantry.ledger = pantry.ledger.slice(0, 80);
    }
    await idbPut(STORE_META, pantry);
    return pantry;
  }

  async function loadHouse(ownerId, ownerName) {
    var oid = normalizeOwnerId(ownerId);
    var h = await idbGet(STORE_HOUSES, oid);
    if (!h) {
      h = createDefaultHouse(oid, ownerName);
      await idbPut(STORE_HOUSES, h);
    } else if (ownerName && h.ownerName !== ownerName) {
      h.ownerName = ownerName;
      await idbPut(STORE_HOUSES, h);
    }
    if (!Array.isArray(h.pets)) h.pets = [];
    if (!Array.isArray(h.events)) h.events = [];
    if (!Array.isArray(h.toys)) h.toys = [];
    if (!Array.isArray(h.notes)) h.notes = [];
    if (!h.habitats) h.habitats = {};
    if (!Array.isArray(h.relationships)) h.relationships = [];
    if (!Array.isArray(h.photos)) h.photos = [];
    return h;
  }

  async function saveHouse(house) {
    house.updatedAt = Date.now();
    if (house.events.length > 120) house.events = house.events.slice(0, 120);
    if (house.notes.length > 80) house.notes = house.notes.slice(0, 80);
    if (house.photos.length > 40) house.photos = house.photos.slice(0, 40);
    if (house.relationships.length > 300) house.relationships = house.relationships.slice(-300);
    await idbPut(STORE_HOUSES, house);
    return house;
  }

  // ==================== 饱腹与成长核心公式（完全忠实原版） ====================

  function calcTokenGrains(totalTokens) {
    var t = Math.max(0, Math.min(20000, Math.floor(totalTokens || 0)));
    return Math.floor(Math.min(t, 4000) / 200) + Math.floor(Math.max(0, t - 4000) / 800);
  }

  function computeLiveSatiety(pet, now) {
    var t = now || Date.now();
    var elapsedHours = Math.max(0, (t - (pet.settledAt || pet.createdAt || t)) / 3600000);
    return Math.round(Math.max(0, (pet.satiety || 0) - elapsedHours * 2) * 100) / 100;
  }

  function getGrowthTarget(pet, now) {
    var t = now || Date.now();
    var target = (pet.stage || 0) + 1;
    var isEgg = pet.kind === "egg";
    var rules = isEgg
      ? { 1: [12, 2], 2: [40, 7], 3: [100, 14], 4: [220, 21] }
      : { 1: [40, 7], 2: [100, 14], 3: [220, 21] };
    var rule = rules[target] || [Math.round((pet.growthAtStage || 0) + 120), 30];
    var anchor = target === 1 ? (pet.createdAt || t) : (pet.stageActivatedAt || pet.createdAt || t);
    var elapsedDays = daysBetween(anchor, t);
    return {
      stage: target,
      requiredGrowth: rule[0],
      requiredDays: rule[1],
      elapsedDays: elapsedDays,
      ready: (pet.growth || 0) >= rule[0] && elapsedDays >= rule[1],
    };
  }

  function decoratePetView(pet, now) {
    var t = now || Date.now();
    var copy = clone(pet);
    copy.liveSatiety = computeLiveSatiety(pet, t);
    copy.growthTarget = getGrowthTarget(pet, t);
    return copy;
  }

  // ==================== 1. 领养宠物 ====================

  async function adoptPet(ownerId, opts) {
    var o = opts || {};
    var kind = String(o.kind || "cat");
    if (!DATA.SPECIES_MAP[kind]) throw new Error("不支持的宠物物种");
    var name = String(o.name || "").trim().slice(0, 24);
    if (!name) throw new Error("请先给宝宝起个名字");

    var now = o.now || Date.now();
    var house = await loadHouse(ownerId, o.ownerName);
    var pantry = await loadPantry();

    var grantedInitialGrains = 0;
    if (!pantry.firstAdoptionGranted) {
      pantry.grains += 36;
      pantry.firstAdoptionGranted = true;
      grantedInitialGrains = 36;
      pantry.ledger.unshift({
        id: uid("led"),
        source: "first_adoption",
        day: localDayKey(now),
        amount: 36,
        balanceAfter: pantry.grains,
        note: "首次领养迎新粮",
        createdAt: now,
      });
      await savePantry(pantry);
    }

    var seed = uid("seed");
    var traits = buildTemperament(seed);
    var appearance = o.appearance ? clone(o.appearance) : null;
    var pet = {
      id: uid("pet"),
      kind: kind,
      name: name,
      seed: seed,
      createdAt: now,
      stageActivatedAt: now,
      settledAt: now,
      satiety: 68,
      growth: 0,
      growthAtStage: 0,
      stage: 0,
      status: "ready",
      adoptedBy: o.actor || "user",
      adoptedByName: o.actorName || (o.actor === "assistant" ? house.ownerName : "你"),
      appearance: appearance,
      customImageUrl: o.customImageUrl || "",
      identity: kind === "egg" ? "神秘灵宠蛋" : DATA.SPECIES_MAP[kind].label,
      palette: "",
      marking: "",
      features: [],
      traits: traits,
      lastFeed: 0,
      lastPlay: 0,
      lastComfort: 0,
      playStreak: 0,
      comfortStreak: 0,
      album: [
        {
          stage: 0,
          label: kind === "egg" ? "初遇灵蛋" : "初到小屋",
          identity: kind === "egg" ? "神秘灵宠蛋" : DATA.SPECIES_MAP[kind].label,
          marking: "",
          features: [],
          recordedAt: now,
          note: o.adoptionNote || (house.ownerName + "迎来了新伙伴「" + name + "」。"),
        },
      ],
    };

    house.pets.push(pet);
    if (DATA.SPECIES_MAP[kind].hasHabitat && !house.habitats[pet.id]) {
      house.habitats[pet.id] = {
        theme: "interior",
        decor: ["hide", "stone", "fern"],
        revision: 1,
      };
    }

    house.events.unshift({
      id: uid("evt"),
      petId: pet.id,
      petName: pet.name,
      actor: o.actor || "user",
      actorName: pet.adoptedByName,
      action: "adopt",
      growthDelta: 0,
      text: pet.adoptedByName + "接回了" + DATA.SPECIES_MAP[kind].label + "「" + pet.name + "」",
      createdAt: now,
    });

    house.notes.unshift({
      id: uid("note"),
      petId: pet.id,
      petName: pet.name,
      kind: "arrival",
      text: kind === "egg"
        ? "一颗温热的神秘蛋安静地卧在软垫上，似乎在听你们说话。"
        : "「" + pet.name + "」好奇地绕着小屋嗅了一圈，选好了最舒服的角落。",
      createdAt: now,
      isRead: false,
      favorite: false,
    });

    await saveHouse(house);
    return {
      pet: decoratePetView(pet, now),
      grains: pantry.grains,
      grantedInitialGrains: grantedInitialGrains,
    };
  }

  // ==================== 2. 照顾（喂食 / 陪玩 / 摸摸） ====================

  async function carePet(ownerId, petId, action, opts) {
    var o = opts || {};
    var now = o.now || Date.now();
    var actor = o.actor || "user";
    var house = await loadHouse(ownerId, o.ownerName);
    var pantry = await loadPantry();
    var actorName = o.actorName || (actor === "assistant" ? house.ownerName : "你");

    var pet = null;
    for (var i = 0; i < house.pets.length; i++) {
      if (house.pets[i].id === petId) { pet = house.pets[i]; break; }
    }
    if (!pet) return { status: "not_found", grains: pantry.grains };

    var liveSat = computeLiveSatiety(pet, now);
    var growthDelta = 0;
    var status = "";

    if (action === "feed") {
      if (liveSat >= 95) {
        return { status: "full", pet: decoratePetView(pet, now), grains: pantry.grains };
      }
      if (pantry.grains < 1) {
        return { status: "no_food", pet: decoratePetView(pet, now), grains: pantry.grains };
      }
      pantry.grains -= 1;
      pet.satiety = Math.min(100, Math.round((liveSat + 30) * 100) / 100);
      pet.settledAt = now;
      pet.lastFeed = now;
      growthDelta = 3;
      pet.growth = Math.round((pet.growth + growthDelta) * 100) / 100;
      status = "fed";
      pantry.ledger.unshift({
        id: uid("led"),
        source: "feed",
        day: localDayKey(now),
        amount: -1,
        balanceAfter: pantry.grains,
        note: actorName + "喂食了「" + pet.name + "」",
        createdAt: now,
      });
      await savePantry(pantry);
    } else if (action === "play") {
      var recentPlay = pet.lastPlay && (now - pet.lastPlay < 20 * 60000);
      pet.playStreak = recentPlay ? Math.min(5, (pet.playStreak || 0) + 1) : 1;
      growthDelta = Math.round((2.2 / pet.playStreak) * 100) / 100;
      pet.satiety = Math.max(0, Math.round((liveSat - 2) * 100) / 100);
      pet.settledAt = now;
      pet.lastPlay = now;
      pet.growth = Math.round((pet.growth + growthDelta) * 100) / 100;
      status = "played";
    } else if (action === "comfort") {
      var recentComfort = pet.lastComfort && (now - pet.lastComfort < 20 * 60000);
      pet.comfortStreak = recentComfort ? Math.min(5, (pet.comfortStreak || 0) + 1) : 1;
      growthDelta = Math.round((1.8 / pet.comfortStreak) * 100) / 100;
      pet.satiety = liveSat;
      pet.settledAt = now;
      pet.lastComfort = now;
      pet.growth = Math.round((pet.growth + growthDelta) * 100) / 100;
      status = "comforted";
    } else {
      throw new Error("未知照顾动作");
    }

    var verbMap = { feed: "喂了", play: "陪玩了", comfort: "摸摸了" };
    house.events.unshift({
      id: uid("evt"),
      petId: pet.id,
      petName: pet.name,
      actor: actor,
      actorName: actorName,
      action: action,
      growthDelta: growthDelta,
      text: o.customText || (actorName + verbMap[action] + "「" + pet.name + "」"),
      createdAt: now,
    });

    // 轻微累积相处信号（陪伴照顾也会影响性格与孵化）
    if (action === "comfort" || action === "play") {
      recordRelationshipInHouse(house, action === "comfort" ? { affection: 0.4 } : { exploration: 0.4 }, now);
    }

    await saveHouse(house);
    return {
      status: status,
      growthDelta: growthDelta,
      pet: decoratePetView(pet, now),
      grains: pantry.grains,
    };
  }

  async function feedAll(ownerId, opts) {
    var o = opts || {};
    var house = await loadHouse(ownerId, o.ownerName);
    var results = [];
    for (var i = 0; i < house.pets.length; i++) {
      var res = await carePet(ownerId, house.pets[i].id, "feed", o);
      results.push({ petId: house.pets[i].id, petName: house.pets[i].name, status: res.status });
      if (res.status === "no_food") break;
    }
    var pantry = await loadPantry();
    return { results: results, grains: pantry.grains };
  }

  // ==================== 3. 相处信号、神秘蛋孵化与持续蜕变 ====================

  function recordRelationshipInHouse(house, signals, now) {
    if (!signals || typeof signals !== "object") return;
    var clean = {};
    var hasAny = false;
    Object.keys(DATA.DIMENSIONS).forEach(function (k) {
      var v = Number(signals[k] || 0);
      if (v > 0) {
        clean[k] = Math.min(3, Math.round(v * 100) / 100);
        hasAny = true;
      }
    });
    if (!hasAny) return;
    house.relationships.push({
      day: localDayKey(now),
      signals: clean,
      occurredAt: now || Date.now(),
    });
  }

  function tallyRelationshipScores(house, fromTs, toTs) {
    var scores = {};
    Object.keys(DATA.DIMENSIONS).forEach(function (k) { scores[k] = 0; });
    var daily = {};
    var rels = house.relationships || [];
    for (var i = 0; i < rels.length; i++) {
      var r = rels[i];
      if (r.occurredAt < fromTs || r.occurredAt > toTs) continue;
      var sigs = r.signals || {};
      Object.keys(sigs).forEach(function (k) {
        if (!DATA.DIMENSIONS[k]) return;
        var bKey = r.day + "|" + k;
        daily[bKey] = Math.min(3, (daily[bKey] || 0) + Number(sigs[k] || 0));
      });
    }
    Object.keys(daily).forEach(function (bk) {
      var k = bk.split("|")[1];
      scores[k] = (scores[k] || 0) + daily[bk];
    });
    return scores;
  }

  async function evolveOrHatchPet(ownerId, petId, opts) {
    var o = opts || {};
    var now = o.now || Date.now();
    var house = await loadHouse(ownerId, o.ownerName);
    var pet = null;
    for (var i = 0; i < house.pets.length; i++) {
      if (house.pets[i].id === petId) { pet = house.pets[i]; break; }
    }
    if (!pet) throw new Error("未找到该宠物");

    var target = getGrowthTarget(pet, now);
    if (!o.forceReady && !target.ready) {
      return { evolved: false, reason: "not_ready", target: target, pet: decoratePetView(pet, now) };
    }

    var scores = tallyRelationshipScores(house, pet.stageActivatedAt || pet.createdAt, now);
    // 照顾次数次级影响（与原版 growth.py 一致）
    var playCnt = 0, comfortCnt = 0;
    for (var j = 0; j < house.events.length; j++) {
      if (house.events[j].petId !== pet.id) continue;
      if (house.events[j].action === "play") playCnt++;
      if (house.events[j].action === "comfort") comfortCnt++;
    }
    scores.affection = (scores.affection || 0) + Math.min(1, comfortCnt * 0.1);
    scores.exploration = (scores.exploration || 0) + Math.min(1, playCnt * 0.1);

    var dimKeys = Object.keys(DATA.DIMENSIONS);
    var topDim = "random";
    var topScore = 0;
    for (var d = 0; d < dimKeys.length; d++) {
      var dk = dimKeys[d];
      if (scores[dk] > topScore) {
        topScore = scores[dk];
        topDim = dk;
      }
    }

    var h = hash32(pet.seed + ":" + target.stage);
    if (pet.kind === "egg" && pet.stage === 0) {
      // 首次孵化！
      var identObj = DATA.FANTASY_IDENTITIES[h % DATA.FANTASY_IDENTITIES.length];
      var palObj = DATA.FANTASY_PALETTES[(h >>> 4) % DATA.FANTASY_PALETTES.length];
      var dimObj = DATA.DIMENSIONS[topDim];
      var marking = dimObj ? dimObj.marking : "柔和星屑纹";
      pet.stage = 1;
      pet.identity = identObj.name;
      pet.palette = palObj.name;
      pet.marking = marking;
      pet.features = [marking];
      pet.stageActivatedAt = now;
      pet.growthAtStage = pet.growth;
      if (dimObj && pet.traits) {
        pet.traits[dimObj.trait] = Math.round(Math.min(100, (pet.traits[dimObj.trait] || 50) + Math.min(20, topScore * 3)) * 100) / 100;
      }
      pet.album.push({
        stage: 1,
        label: "破壳孵化",
        identity: pet.identity,
        palette: pet.palette,
        marking: marking,
        features: pet.features.slice(),
        recordedAt: now,
        note: "神秘蛋破壳而出，化作带有「" + marking + "」的" + pet.identity + "（" + pet.palette + "）。",
      });
      house.notes.unshift({
        id: uid("note"),
        petId: pet.id,
        petName: pet.name,
        kind: "affection",
        text: "蛋壳裂开的那一刻，我第一眼记住的是你们相处的温度。",
        createdAt: now,
        isRead: false,
        favorite: false,
      });
    } else {
      // 持续蜕变！
      var chosenDim = topDim !== "random" ? topDim : dimKeys[h % dimKeys.length];
      var cDimObj = DATA.DIMENSIONS[chosenDim];
      var surface = (pet.kind === "snake" || pet.kind === "lizard") ? "软鳞" : (pet.kind === "parrot" ? "羽簇" : "绒簇");
      var placements = ["额心", "背侧", "尾尖"];
      var placement = placements[(target.stage - 1) % 3];
      var feature = placement + "新增第" + (Math.floor((target.stage - 1) / 3) + 1) + "簇" + cDimObj.theme + surface;
      pet.stage = target.stage;
      pet.marking = feature;
      if (!Array.isArray(pet.features)) pet.features = [];
      pet.features.push(feature);
      pet.stageActivatedAt = now;
      pet.growthAtStage = pet.growth;
      if (pet.traits) {
        pet.traits[cDimObj.trait] = Math.round(Math.min(100, (pet.traits[cDimObj.trait] || 50) + 3) * 100) / 100;
      }
      pet.album.push({
        stage: pet.stage,
        label: "第 " + pet.stage + " 阶段蜕变",
        identity: pet.identity || DATA.SPECIES_MAP[pet.kind].label,
        palette: pet.palette || "",
        marking: feature,
        features: pet.features.slice(),
        recordedAt: now,
        note: "在日复一日的陪伴中，「" + pet.name + "」长出了新印记：" + feature + "。",
      });
    }

    house.events.unshift({
      id: uid("evt"),
      petId: pet.id,
      petName: pet.name,
      actor: "system",
      actorName: "灵宠屋",
      action: "evolve",
      growthDelta: 0,
      text: "「" + pet.name + "」完成了第 " + pet.stage + " 阶段成长：" + pet.marking,
      createdAt: now,
    });

    await saveHouse(house);
    return { evolved: true, pet: decoratePetView(pet, now) };
  }

  // ==================== 4. 传讯聊天自动换粮（核心轻量钩子目标） ====================

  function detectSignalsFromText(text) {
    var s = String(text || "");
    if (!s) return null;
    var signals = {};
    var found = false;
    Object.keys(DATA.DIMENSIONS).forEach(function (k) {
      var kws = DATA.DIMENSIONS[k].keywords || [];
      for (var i = 0; i < kws.length; i++) {
        if (s.indexOf(kws[i]) !== -1) {
          signals[k] = (signals[k] || 0) + 0.5;
          found = true;
          break;
        }
      }
    });
    return found ? signals : null;
  }

  async function creditChatMessage(payload) {
    try {
      var p = payload || {};
      var now = p.timestamp || Date.now();
      var text = String(p.text || "");
      var textLen = Number(p.textLen || text.length || 0);
      if (textLen < 4) return { creditedGrains: 0 };

      var pantry = await loadPantry();
      var msgId = String(p.msgId || ("chat_" + (p.charId || "u") + "_" + Math.floor(now / 1000) + "_" + textLen));
      if (pantry.seenMsgIds.indexOf(msgId) !== -1) {
        return { creditedGrains: 0, deduplicated: true, grains: pantry.grains };
      }
      pantry.seenMsgIds.push(msgId);

      // 估算本轮新增可见贡献（兼容短句，防止太难攒粮）
      var contributionTokens = Math.max(80, Math.min(2400, Math.round(textLen * 1.4)));
      var day = localDayKey(now);
      var daily = pantry.usageDays[day];
      var before = daily ? (daily.tokens || 0) : 0;
      var after = Math.min(20000, before + contributionTokens);
      var baselineGrains = 0;

      if (!daily) {
        var allHouses = await idbGetAll(STORE_HOUSES);
        var totalPets = 0;
        for (var i = 0; i < allHouses.length; i++) {
          totalPets += Array.isArray(allHouses[i].pets) ? allHouses[i].pets.length : 0;
        }
        baselineGrains = Math.min(6, 2 + Math.ceil(Math.sqrt(Math.max(1, totalPets))));
        pantry.usageDays[day] = { tokens: after, baseline: baselineGrains };
      } else {
        daily.tokens = after;
      }

      var tokenGrains = calcTokenGrains(after) - calcTokenGrains(before);
      var credited = tokenGrains + baselineGrains;
      if (credited > 0) {
        pantry.grains += credited;
        pantry.ledger.unshift({
          id: uid("led"),
          source: "chat",
          day: day,
          amount: credited,
          balanceAfter: pantry.grains,
          note: (p.charName ? ("与" + p.charName + "传讯换粮") : "传讯对话换粮") + (baselineGrains ? "（含今日首聊基础粮）" : ""),
          createdAt: now,
        });
      }
      await savePantry(pantry);

      // 同时根据聊天内容，给对应名士灵宠舍与我的主屋记录轻量相处信号
      var sigs = detectSignalsFromText(text);
      if (sigs) {
        var userHouse = await loadHouse("user", "我的主屋");
        recordRelationshipInHouse(userHouse, sigs, now);
        await saveHouse(userHouse);
        if (p.charId != null && String(p.charId).trim()) {
          var charHouse = await loadHouse("char_" + String(p.charId), (p.charName || "名士") + "的灵宠舍");
          recordRelationshipInHouse(charHouse, sigs, now);
          await saveHouse(charHouse);
        }
      }

      return {
        creditedGrains: credited,
        tokenGrains: tokenGrains,
        baselineGrains: baselineGrains,
        grains: pantry.grains,
      };
    } catch (_) {
      return { creditedGrains: 0 };
    }
  }

  // ==================== 5. 藤篮玩具、纸心小纸条、爬宠栖息地与生活照 ====================

  async function updateToy(ownerId, toyId, changes) {
    var house = await loadHouse(ownerId);
    for (var i = 0; i < house.toys.length; i++) {
      if (house.toys[i].id === toyId) {
        var t = house.toys[i];
        if (typeof changes.placed === "boolean") t.placed = changes.placed;
        if (typeof changes.form === "number") t.form = ((changes.form % 4) + 4) % 4;
        if (typeof changes.x === "number") t.x = Math.max(0.12, Math.min(0.88, changes.x));
        if (typeof changes.y === "number") t.y = Math.max(0.45, Math.min(0.86, changes.y));
        await saveHouse(house);
        return clone(t);
      }
    }
    return null;
  }

  async function playWithToy(ownerId, toyId, petId) {
    var now = Date.now();
    var house = await loadHouse(ownerId);
    var toy = house.toys.find(function (x) { return x.id === toyId; });
    var pet = house.pets.find(function (x) { return x.id === petId; });
    if (!toy || !pet) return null;
    if (!toy.plays) toy.plays = {};
    toy.plays[pet.id] = (toy.plays[pet.id] || 0) + 1;
    toy.form = (toy.form + 1) % 4;
    house.events.unshift({
      id: uid("evt"),
      petId: pet.id,
      petName: pet.name,
      actor: "user",
      actorName: "你",
      action: "toy",
      growthDelta: 0.8,
      text: "「" + pet.name + "」兴致勃勃地玩了会儿「" + toy.name + "」",
      createdAt: now,
    });
    pet.growth = Math.round((pet.growth + 0.8) * 100) / 100;
    await saveHouse(house);
    return { toy: clone(toy), pet: decoratePetView(pet, now) };
  }

  async function addCustomToy(ownerId, toyData) {
    var now = Date.now();
    var house = await loadHouse(ownerId);
    var t = {
      id: uid("toy"),
      name: String(toyData.name || "惊喜手作玩具").trim().slice(0, 20),
      origin: String(toyData.origin || "不知何时悄悄出现在藤篮里的小玩意。").trim().slice(0, 120),
      iconKey: toyData.iconKey || "yarn",
      forms: Array.isArray(toyData.forms) && toyData.forms.length === 4
        ? toyData.forms
        : ["崭新静置", "轻轻晃动", "带着抓痕", "阳光暖透"],
      color: toyData.color || "#B68D6A",
      form: 0,
      placed: true,
      x: 0.3 + Math.random() * 0.4,
      y: 0.72 + Math.random() * 0.1,
      plays: {},
      createdAt: now,
    };
    house.toys.unshift(t);
    house.notes.unshift({
      id: uid("note"),
      petId: house.pets[0] ? house.pets[0].id : "",
      petName: house.pets[0] ? house.pets[0].name : "小屋",
      kind: "arrival",
      text: "藤篮里多了一件「" + t.name + "」：" + t.origin.slice(0, 36),
      createdAt: now,
      isRead: false,
      favorite: false,
    });
    await saveHouse(house);
    return clone(t);
  }

  async function addNote(ownerId, noteData) {
    var now = Date.now();
    var house = await loadHouse(ownerId);
    var n = {
      id: uid("note"),
      petId: noteData.petId || "",
      petName: noteData.petName || "灵宠",
      kind: DATA.NOTE_KINDS[noteData.kind] ? noteData.kind : "observation",
      text: String(noteData.text || "").trim().slice(0, 120),
      createdAt: now,
      isRead: false,
      favorite: false,
    };
    if (!n.text) return null;
    house.notes.unshift(n);
    await saveHouse(house);
    return clone(n);
  }

  async function flagNote(ownerId, noteId, changes) {
    var house = await loadHouse(ownerId);
    for (var i = 0; i < house.notes.length; i++) {
      if (house.notes[i].id === noteId) {
        if (typeof changes.isRead === "boolean") house.notes[i].isRead = changes.isRead;
        if (typeof changes.favorite === "boolean") house.notes[i].favorite = changes.favorite;
        await saveHouse(house);
        return clone(house.notes[i]);
      }
    }
    return null;
  }

  function normalizeHabitatLayout(raw) {
    var defMap = {};
    (DATA.HABITAT_DECORS || []).forEach(function (d) { defMap[d.id] = d; });
    var src = raw && typeof raw === "object" ? raw : {};
    var theme = (src.theme === "jungle" || src.theme === "moss_forest") ? "jungle" : "interior";
    var rawDecor = Array.isArray(src.decor) ? src.decor : ["hide", "stone", "fern"];
    var decor = [];
    for (var i = 0; i < rawDecor.length && decor.length < 20; i++) {
      var it = rawDecor[i];
      if (typeof it === "string") {
        var d0 = defMap[it];
        if (d0) decor.push({ kind: it, toyId: "", x: d0.defaultX, y: d0.defaultY, scale: 1 });
      } else if (it && typeof it === "object") {
        var k = it.kind;
        if (k === "hide" || k === "stone" || k === "fern" || (k === "toy" && it.toyId)) {
          var d1 = defMap[k];
          decor.push({
            kind: k,
            toyId: k === "toy" ? String(it.toyId) : "",
            x: Math.max(0.08, Math.min(0.92, typeof it.x === "number" ? it.x : (d1 ? d1.defaultX : 0.5))),
            y: Math.max(0.14, Math.min(0.90, typeof it.y === "number" ? it.y : (d1 ? d1.defaultY : 0.68))),
            scale: Math.max(0.5, Math.min(1.5, typeof it.scale === "number" ? it.scale : 1))
          });
        }
      }
    }
    return { theme: theme, decor: decor, revision: Number(src.revision || 1) };
  }

  async function updateHabitat(ownerId, petId, changes) {
    var house = await loadHouse(ownerId);
    var cur = normalizeHabitatLayout(house.habitats[petId]);
    if (changes.theme && (changes.theme === "interior" || changes.theme === "jungle" || changes.theme === "warm_stone" || changes.theme === "moss_forest")) {
      cur.theme = (changes.theme === "jungle" || changes.theme === "moss_forest") ? "jungle" : "interior";
    }
    if (Array.isArray(changes.decor)) {
      cur.decor = normalizeHabitatLayout({ theme: cur.theme, decor: changes.decor }).decor;
    }
    cur.revision = (cur.revision || 1) + 1;
    house.habitats[petId] = cur;
    await saveHouse(house);
    return clone(cur);
  }

  async function updatePetCustomImage(ownerId, petId, imageUrl) {
    var house = await loadHouse(ownerId);
    for (var i = 0; i < house.pets.length; i++) {
      if (house.pets[i].id === petId) {
        house.pets[i].customImageUrl = String(imageUrl || "");
        await saveHouse(house);
        return decoratePetView(house.pets[i], Date.now());
      }
    }
    return null;
  }

  async function saveLifePhoto(ownerId, caption, petIds) {
    var now = Date.now();
    var house = await loadHouse(ownerId);
    var chosen = (Array.isArray(petIds) && petIds.length ? petIds : house.pets.slice(0, 4).map(function (p) { return p.id; }))
      .map(function (id) { return house.pets.find(function (p) { return p.id === id; }); })
      .filter(Boolean);
    var photo = {
      id: uid("photo"),
      caption: String(caption || (house.ownerName + "的温暖日常片刻")).trim().slice(0, 100),
      petSnapshots: chosen.map(function (p) {
        return { id: p.id, name: p.name, kind: p.kind, stage: p.stage, identity: p.identity, marking: p.marking };
      }),
      createdAt: now,
    };
    house.photos.unshift(photo);
    await saveHouse(house);
    return clone(photo);
  }

  // ==================== 6. 状态查询与跨屋串门汇总 ====================

  async function getHouseState(ownerId, ownerName, now) {
    var t = now || Date.now();
    var house = await loadHouse(ownerId, ownerName);
    var pantry = await loadPantry();
    var viewPets = house.pets.map(function (p) { return decoratePetView(p, t); });
    var unreadNotes = house.notes.filter(function (n) { return !n.isRead; }).length;
    return {
      ownerId: house.ownerId,
      ownerName: house.ownerName,
      grains: pantry.grains,
      ledger: pantry.ledger.slice(0, 30),
      pets: viewPets,
      events: house.events.slice(0, 30),
      toys: clone(house.toys),
      notes: clone(house.notes),
      unreadNotes: unreadNotes,
      habitats: (function () {
        var outH = {};
        var rawH = house.habitats || {};
        Object.keys(rawH).forEach(function (pid) { outH[pid] = normalizeHabitatLayout(rawH[pid]); });
        return outH;
      })(),
      photos: clone(house.photos),
    };
  }

  async function listAllHouseSummaries(now) {
    var t = now || Date.now();
    var all = await idbGetAll(STORE_HOUSES);
    var out = {};
    for (var i = 0; i < all.length; i++) {
      var h = all[i];
      var pets = Array.isArray(h.pets) ? h.pets : [];
      var avgSat = 0;
      if (pets.length) {
        var sum = 0;
        for (var j = 0; j < pets.length; j++) sum += computeLiveSatiety(pets[j], t);
        avgSat = Math.round(sum / pets.length);
      }
      out[h.ownerId] = {
        ownerId: h.ownerId,
        ownerName: h.ownerName,
        petCount: pets.length,
        petNames: pets.map(function (p) { return p.name; }),
        avgSatiety: avgSat,
        unreadNotes: (h.notes || []).filter(function (n) { return !n.isRead; }).length,
      };
    }
    return out;
  }

  // 仅用于测试重置内存库
  function _resetMemoryStoreForTest() {
    _memHouses = {};
    _memMeta = {};
  }

  return {
    DB_NAME: DB_NAME,
    calcTokenGrains: calcTokenGrains,
    computeLiveSatiety: computeLiveSatiety,
    getGrowthTarget: getGrowthTarget,
    loadPantry: loadPantry,
    loadHouse: loadHouse,
    getHouseState: getHouseState,
    listAllHouseSummaries: listAllHouseSummaries,
    adoptPet: adoptPet,
    carePet: carePet,
    feedAll: feedAll,
    evolveOrHatchPet: evolveOrHatchPet,
    creditChatMessage: creditChatMessage,
    updateToy: updateToy,
    playWithToy: playWithToy,
    addCustomToy: addCustomToy,
    addNote: addNote,
    flagNote: flagNote,
    updateHabitat: updateHabitat,
    updatePetCustomImage: updatePetCustomImage,
    saveLifePhoto: saveLifePhoto,
    _resetMemoryStoreForTest: _resetMemoryStoreForTest,
  };
});

