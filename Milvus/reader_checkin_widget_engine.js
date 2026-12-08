(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerCheckinDB";
  var DB_VERSION = 1;
  var STORE_CONFIG = "config";
  var STORE_LOGS = "daily_logs";
  var STORE_MEDIA = "media";
  var CONFIG_KEY = "checkin_cfg_v1";
  var SNAP_KEY = "milvus_reader_checkin_snap_v1";
  var EVENT_NAME = "milvus:reader-checkin-updated";

  var BG_PRESETS = {
    duo_sky: {
      id: "duo_sky",
      name: "晴空催读蓝",
      background: "linear-gradient(160deg, #5BA4F5 0%, #4C8FE8 58%, #3B7AD6 100%)",
      textColor: "#FFFFFF",
      subColor: "rgba(255,255,255,0.88)",
      flameOn: "#FFD24C",
      flameOff: "rgba(255,255,255,0.85)"
    },
    duo_flame: {
      id: "duo_flame",
      name: "连胜烈焰橙",
      background: "linear-gradient(155deg, #FF9A44 0%, #F26B3A 62%, #D94E2A 100%)",
      textColor: "#FFFFFF",
      subColor: "rgba(255,255,255,0.9)",
      flameOn: "#FFF4C2",
      flameOff: "rgba(255,255,255,0.85)"
    },
    sage_ink: {
      id: "sage_ink",
      name: "松烟竹青",
      background: "linear-gradient(155deg, #6E826E 0%, #566858 60%, #435246 100%)",
      textColor: "#FAF8F2",
      subColor: "rgba(250,248,242,0.86)",
      flameOn: "#F3C669",
      flameOff: "rgba(250,248,242,0.78)"
    },
    warm_paper: {
      id: "warm_paper",
      name: "宣纸暖白",
      background: "linear-gradient(160deg, #FBF8F1 0%, #F3ECE0 100%)",
      textColor: "#3A3730",
      subColor: "#786E5E",
      flameOn: "#D6683C",
      flameOff: "#9C9282"
    },
    night_slate: {
      id: "night_slate",
      name: "夜读深墨",
      background: "linear-gradient(155deg, #2E3440 0%, #222630 62%, #191C24 100%)",
      textColor: "#F5F2EB",
      subColor: "rgba(245,242,235,0.78)",
      flameOn: "#F5A642",
      flameOff: "rgba(245,242,235,0.68)"
    },
    urgent_crimson: {
      id: "urgent_crimson",
      name: "危急警报红",
      background: "linear-gradient(155deg, #E25B5B 0%, #C73E3E 62%, #A62D2D 100%)",
      textColor: "#FFFFFF",
      subColor: "rgba(255,255,255,0.88)",
      flameOn: "#FFE066",
      flameOff: "rgba(255,255,255,0.86)"
    }
  };

  var QUOTES = {
    pending: {
      encourage: [
        "今天也翻几页吧。",
        "十分钟，给灵魂透透气。",
        "书页正安静等你呢。",
        "慢一点也没关系，读就行。"
      ],
      sharp: [
        "书买来是供着的吗？",
        "你完全不读是吗？",
        "刷手机的手，翻书就不行？",
        "连十分钟都挤不出来？"
      ],
      abstract: [
        "再不看书我就在桌面发芽。",
        "你的书架正在发出尖锐爆鸣。",
        "再不动手，书页要自己私奔了。",
        "今天不看书，明天变平滑。"
      ]
    },
    urgent: {
      encourage: [
        "睡前十分钟，保住连胜。",
        "夜深了，读完这几页就安睡。",
        "还来得及，把今天点亮吧。"
      ],
      sharp: [
        "你完全不读是吗？",
        "马上零点了，真打算摆烂？",
        "连胜快断气了，快抢救！"
      ],
      abstract: [
        "还有几小时，连胜要火化了。",
        "再不翻书，我就盯着你睡不着。",
        "电子木鱼敲不醒装睡的读者。"
      ]
    },
    missed: {
      encourage: [
        "从今天重新开始也不晚。",
        "断一次没关系，再点亮它。",
        "新的一天，新的第一页。"
      ],
      sharp: [
        "灰都积三层了，装看不见？",
        "你上次翻书还是上辈子？",
        "连胜归零了，满意了吗？"
      ],
      abstract: [
        "电子书长出了赛博蘑菇。",
        "书架已经对你提出了离婚。",
        "再不看书，字都要不认识你了。"
      ]
    },
    checked_in: {
      encourage: [
        "今日份墨香已签收。",
        "做得真好，明天继续。",
        "又为自己攒下十分钟静气。"
      ],
      sharp: [
        "居然真读完了，罕见。",
        "勉强过关，明天别偷懒。",
        "太阳今天从西边出来了？"
      ],
      abstract: [
        "脑子突然长出了一道新褶皱。",
        "知识以一种刁钻的角度进脑了。",
        "今日已进化为高等阅读生物。"
      ]
    },
    completed: {
      encourage: [
        "整轮周期圆满通关！",
        "这段坚持闪闪发光。",
        "这一轮圆满收官，敬你一杯茶。"
      ],
      sharp: [
        "算你有点定力，开下一轮？",
        "居然真熬完了，刮目相看。",
        "别飘，下一轮周期在等你。"
      ],
      abstract: [
        "恭喜炼成不动如山读书精。",
        "你已超越 99% 的赛博鸽子。",
        "书架感动得连夜给你磕一个。"
      ]
    }
  };

  var _memState = null;

  function safeStr(v) {
    if (v == null) return "";
    return String(v).trim();
  }

  function toLocalDateKey(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function shiftDateKey(dateKey, deltaDays) {
    var parts = String(dateKey || "").split("-");
    if (parts.length !== 3) return toLocalDateKey(new Date());
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setDate(d.getDate() + deltaDays);
    return toLocalDateKey(d);
  }

  function defaultConfig() {
    return {
      key: CONFIG_KEY,
      cycleDays: 21,
      cycleStartDate: toLocalDateKey(new Date()),
      dailyTargetSec: 600,
      autoCheckin: true,
      widget: {
        bgMode: "preset",
        bgPreset: "duo_sky",
        charMode: "character",
        charId: "",
        charName: "",
        charScale: 100,
        charOffsetY: 0,
        quoteMood: "mixed",
        customQuote: ""
      }
    };
  }

  function normalizeConfig(raw) {
    var def = defaultConfig();
    var src = raw && typeof raw === "object" ? raw : {};
    var w = src.widget && typeof src.widget === "object" ? src.widget : {};
    return {
      key: CONFIG_KEY,
      cycleDays: Math.max(1, Math.min(365, Math.round(Number(src.cycleDays) || def.cycleDays))),
      cycleStartDate: /^\d{4}-\d{2}-\d{2}$/.test(safeStr(src.cycleStartDate)) ? safeStr(src.cycleStartDate) : def.cycleStartDate,
      dailyTargetSec: Math.max(60, Math.min(7200, Math.round(Number(src.dailyTargetSec) || def.dailyTargetSec))),
      autoCheckin: src.autoCheckin !== false,
      widget: {
        bgMode: w.bgMode === "custom" ? "custom" : "preset",
        bgPreset: BG_PRESETS[w.bgPreset] ? w.bgPreset : "duo_sky",
        charMode: w.charMode === "custom" ? "custom" : (w.charMode === "none" ? "none" : "character"),
        charId: safeStr(w.charId),
        charName: safeStr(w.charName),
        charScale: Math.max(65, Math.min(150, Math.round(Number(w.charScale) || 100))),
        charOffsetY: Math.max(-40, Math.min(40, Math.round(Number(w.charOffsetY) || 0))),
        quoteMood: ["mixed", "encourage", "sharp", "abstract"].indexOf(w.quoteMood) !== -1 ? w.quoteMood : "mixed",
        customQuote: safeStr(w.customQuote).slice(0, 40)
      }
    };
  }

  function readLightSnapshot() {
    try {
      if (typeof localStorage === "undefined") return null;
      var raw = localStorage.getItem(SNAP_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function writeLightSnapshot(stats, cfg) {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(SNAP_KEY, JSON.stringify({
        dateKey: stats.todayKey,
        streakDays: stats.streakDays,
        todayReadSec: stats.todayReadSec,
        todayCheckedIn: stats.todayCheckedIn,
        cycleDays: stats.cycleDays,
        cycleDoneDays: stats.cycleDoneDays,
        stateBucket: stats.stateBucket,
        bgPreset: cfg.widget.bgPreset,
        quoteMood: cfg.widget.quoteMood,
        customQuote: cfg.widget.customQuote
      }));
    } catch (e) {}
  }

  function emitUpdate(detail) {
    try {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: detail || {} }));
      }
    } catch (e) {}
  }

  // ---------------------------------------------------------------------------
  // 1. IndexedDB Persistence (readerCheckinDB)
  // ---------------------------------------------------------------------------
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_CONFIG)) db.createObjectStore(STORE_CONFIG, { keyPath: "key" });
        if (!db.objectStoreNames.contains(STORE_LOGS)) db.createObjectStore(STORE_LOGS, { keyPath: "dateKey" });
        if (!db.objectStoreNames.contains(STORE_MEDIA)) db.createObjectStore(STORE_MEDIA, { keyPath: "key" });
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function dbGet(storeName, key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([storeName], "readonly");
          var req = tx.objectStore(storeName).get(key);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    }).catch(function () { return null; });
  }

  function dbPut(storeName, record) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([storeName], "readwrite");
          tx.objectStore(storeName).put(record);
          tx.oncomplete = function () { resolve(record); };
          tx.onerror = function () { resolve(record); };
        } catch (e) { resolve(record); }
      });
    }).catch(function () { return record; });
  }

  function dbDelete(storeName, key) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([storeName], "readwrite");
          tx.objectStore(storeName).delete(key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }).catch(function () { return false; });
  }

  function dbGetAll(storeName) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([storeName], "readonly");
          var req = tx.objectStore(storeName).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (e) { resolve([]); }
      });
    }).catch(function () { return []; });
  }

  function loadFullState() {
    return Promise.all([
      dbGet(STORE_CONFIG, CONFIG_KEY),
      dbGetAll(STORE_LOGS),
      dbGet(STORE_MEDIA, "custom_char_img"),
      dbGet(STORE_MEDIA, "custom_bg_img")
    ]).then(function (res) {
      var cfg = normalizeConfig(res[0]);
      var logsMap = {};
      (res[1] || []).forEach(function (row) {
        if (row && row.dateKey) logsMap[row.dateKey] = row;
      });
      var media = {
        customCharImg: (res[2] && res[2].dataUrl) || "",
        customBgImg: (res[3] && res[3].dataUrl) || ""
      };
      var stats = computeCheckinStats(cfg, logsMap, new Date());
      writeLightSnapshot(stats, cfg);
      _memState = { config: cfg, logsMap: logsMap, media: media, stats: stats };
      return _memState;
    });
  }

  function saveConfig(nextCfg) {
    var clean = normalizeConfig(nextCfg);
    return dbPut(STORE_CONFIG, clean).then(function () {
      return loadFullState().then(function (st) {
        emitUpdate({ reason: "config", state: st });
        return st;
      });
    });
  }

  function saveMediaImage(mediaKey, dataUrl) {
    if (!dataUrl) {
      return dbDelete(STORE_MEDIA, mediaKey).then(function () {
        return loadFullState().then(function (st) {
          emitUpdate({ reason: "media", state: st });
          return st;
        });
      });
    }
    return dbPut(STORE_MEDIA, { key: mediaKey, dataUrl: dataUrl, updatedAt: Date.now() }).then(function () {
      return loadFullState().then(function (st) {
        emitUpdate({ reason: "media", state: st });
        return st;
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Pure Stats, Streak, Cycle & Quote Engine
  // ---------------------------------------------------------------------------
  function computeCheckinStats(cfg, logsMap, nowDate) {
    var c = normalizeConfig(cfg);
    var map = logsMap && typeof logsMap === "object" ? logsMap : {};
    var now = nowDate instanceof Date ? nowDate : new Date();
    var todayKey = toLocalDateKey(now);
    var todayRow = map[todayKey] || { dateKey: todayKey, readSeconds: 0, checkedIn: false };
    var todayReadSec = Math.max(0, Math.round(Number(todayRow.readSeconds) || 0));
    var todayCheckedIn = Boolean(todayRow.checkedIn || todayReadSec >= c.dailyTargetSec);

    // Streak calculation: if checked in today, count back from today; else protect streak by counting back from yesterday
    var streakDays = 0;
    var cursor = todayCheckedIn ? todayKey : shiftDateKey(todayKey, -1);
    for (var guard = 0; guard < 1500; guard++) {
      var row = map[cursor];
      var ok = Boolean(row && (row.checkedIn || Number(row.readSeconds || 0) >= c.dailyTargetSec));
      if (!ok) break;
      streakDays += 1;
      cursor = shiftDateKey(cursor, -1);
    }

    // Cycle dots & progress
    var cycleDays = c.cycleDays;
    var cycleStart = c.cycleStartDate;
    var cycleDoneDays = 0;
    var cycleDots = [];
    for (var i = 0; i < cycleDays; i++) {
      var dk = shiftDateKey(cycleStart, i);
      var r = map[dk];
      var done = Boolean(r && (r.checkedIn || Number(r.readSeconds || 0) >= c.dailyTargetSec));
      if (done) cycleDoneDays += 1;
      var status = done ? "done" : (dk === todayKey ? "today" : (dk < todayKey ? "missed" : "future"));
      cycleDots.push({ dayNum: i + 1, dateKey: dk, status: status });
    }
    var cycleCompleted = cycleDoneDays >= cycleDays;

    // State bucket for quotes & visual mood
    var hour = now.getHours();
    var stateBucket = "pending";
    if (cycleCompleted) {
      stateBucket = "completed";
    } else if (todayCheckedIn) {
      stateBucket = "checked_in";
    } else if (streakDays === 0) {
      stateBucket = "missed";
    } else if (hour >= 20) {
      stateBucket = "urgent";
    } else {
      stateBucket = "pending";
    }

    return {
      todayKey: todayKey,
      todayReadSec: todayReadSec,
      dailyTargetSec: c.dailyTargetSec,
      todayProgressPct: Math.min(100, Math.round((todayReadSec / c.dailyTargetSec) * 100)),
      todayCheckedIn: todayCheckedIn,
      streakDays: streakDays,
      cycleDays: cycleDays,
      cycleStartDate: cycleStart,
      cycleDoneDays: cycleDoneDays,
      cycleCompleted: cycleCompleted,
      cycleDots: cycleDots,
      stateBucket: stateBucket
    };
  }

  function pickQuote(stateBucket, mood, offset, customQuote) {
    if (safeStr(customQuote)) return safeStr(customQuote);
    var bucket = QUOTES[stateBucket] || QUOTES.pending;
    var pool = [];
    if (mood === "encourage" || mood === "sharp" || mood === "abstract") {
      pool = bucket[mood] || [];
    } else {
      pool = (bucket.sharp || []).concat(bucket.abstract || [], bucket.encourage || []);
    }
    if (!pool.length) return "今天也翻几页吧。";
    var idx = Math.abs(Math.round(Number(offset) || 0)) % pool.length;
    return pool[idx];
  }

  function onReadingChunk(durationSec) {
    var sec = Math.max(0, Math.round(Number(durationSec) || 0));
    if (sec <= 0) return Promise.resolve(_memState);
    var todayKey = toLocalDateKey(new Date());
    return Promise.all([
      dbGet(STORE_CONFIG, CONFIG_KEY),
      dbGet(STORE_LOGS, todayKey)
    ]).then(function (pair) {
      var cfg = normalizeConfig(pair[0]);
      var row = pair[1] || { dateKey: todayKey, readSeconds: 0, checkedIn: false, checkedInAt: 0 };
      var nextSec = Math.max(0, Math.round(Number(row.readSeconds) || 0)) + sec;
      var wasChecked = Boolean(row.checkedIn);
      var nowChecked = wasChecked || (cfg.autoCheckin && nextSec >= cfg.dailyTargetSec);
      var nextRow = {
        dateKey: todayKey,
        readSeconds: nextSec,
        checkedIn: nowChecked,
        checkedInAt: nowChecked ? (row.checkedInAt || Date.now()) : 0
      };
      return dbPut(STORE_LOGS, nextRow).then(function () {
        return loadFullState().then(function (st) {
          emitUpdate({ reason: "chunk", justCheckedIn: !wasChecked && nowChecked, state: st });
          return st;
        });
      });
    });
  }

  function manualCheckinToday() {
    var todayKey = toLocalDateKey(new Date());
    return Promise.all([
      dbGet(STORE_CONFIG, CONFIG_KEY),
      dbGet(STORE_LOGS, todayKey)
    ]).then(function (pair) {
      var cfg = normalizeConfig(pair[0]);
      var row = pair[1] || { dateKey: todayKey, readSeconds: 0, checkedIn: false, checkedInAt: 0 };
      if (Number(row.readSeconds || 0) < cfg.dailyTargetSec) {
        var remainMin = Math.ceil((cfg.dailyTargetSec - Number(row.readSeconds || 0)) / 60);
        return Promise.reject(new Error("今日还差约 " + remainMin + " 分钟满 10 分钟达标"));
      }
      var nextRow = Object.assign({}, row, { checkedIn: true, checkedInAt: row.checkedInAt || Date.now() });
      return dbPut(STORE_LOGS, nextRow).then(function () {
        return loadFullState().then(function (st) {
          emitUpdate({ reason: "manual_checkin", justCheckedIn: true, state: st });
          return st;
        });
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 3. han-avatar-delivery Compliant Character Loader & Image Compression
  // ---------------------------------------------------------------------------
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function loadSingleCharacters() {
    var p = (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function")
      ? Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; })
      : Promise.resolve([]);
    return p.then(function (raw) {
      var list = Array.isArray(raw) && raw.length ? raw : [];
      if (!list.length && Array.isArray(global.__T8_LIVE_CHATS)) list = global.__T8_LIVE_CHATS;
      if (!list.length) {
        try {
          var cached = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          if (Array.isArray(cached)) list = cached;
        } catch (e) {}
      }
      var seen = {};
      var out = [];
      list.forEach(function (c) {
        if (!isValidSingleCharacter(c)) return;
        var idStr = String(c.id);
        if (seen[idStr]) return;
        seen[idStr] = true;
        out.push({
          id: idStr,
          rawId: c.id,
          avatarId: c.avatarId !== undefined ? c.avatarId : c.id,
          name: safeStr(c.name || (c.profile && c.profile.name)),
          avatar: safeStr(c.avatar || (c.profile && c.profile.avatar))
        });
      });
      return out;
    });
  }

  function compressImageFile(file, maxEdge, keepAlpha) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error("未选择图片"));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("读取图片失败")); };
      reader.onload = function () {
        var src = String(reader.result || "");
        if (typeof Image === "undefined" || typeof document === "undefined") {
          return resolve(src);
        }
        var img = new Image();
        img.onerror = function () { resolve(src); };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || 1;
            var h = img.naturalHeight || img.height || 1;
            var limit = Number(maxEdge) || 640;
            var scale = Math.min(1, limit / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * scale));
            var ch = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement("canvas");
            canvas.width = cw;
            canvas.height = ch;
            var ctx = canvas.getContext("2d");
            if (!ctx) return resolve(src);
            ctx.clearRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            var isTransparentType = keepAlpha && (/png|webp|gif/i.test(file.type || "") || src.indexOf("data:image/png") === 0 || src.indexOf("data:image/webp") === 0);
            var out = isTransparentType ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85);
            resolve(out);
          } catch (e) {
            resolve(src);
          }
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Hand-Drawn Vector SVG Icons (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgFlame(R, size, color, filled) {
    return R.createElement(
      "svg",
      {
        width: size || 22,
        height: size || 22,
        viewBox: "0 0 24 24",
        fill: filled ? color : "none",
        stroke: color || "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block", flexShrink: 0 }
      },
      R.createElement("path", {
        d: "M12.3 2.6c.4 3.1-1.9 5.2-3.4 6.9-1.7 1.9-2.9 3.6-2.9 6.1a6 6 0 0 0 12 0c0-3.4-2.2-6.1-3.8-8.1-.5 1.4-1.4 2.2-2.4 2.4.7-2.2 1.2-4.7.5-7.3z"
      }),
      filled
        ? R.createElement("path", {
            d: "M12 18.6a2.4 2.4 0 0 1-2.4-2.4c0-1.4 1.1-2.5 2.4-3.7 1.3 1.2 2.4 2.3 2.4 3.7a2.4 2.4 0 0 1-2.4 2.4z",
            fill: "rgba(255,255,255,0.42)",
            stroke: "none"
          })
        : null
    );
  }

  function svgCheckBadge(R, size, color) {
    return R.createElement(
      "svg",
      { width: size || 14, height: size || 14, viewBox: "0 0 24 24", fill: "none", stroke: color || "currentColor", strokeWidth: 2.3, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M20 6 9 17l-5-5" })
    );
  }

  function svgRefresh(R, size, color) {
    return R.createElement(
      "svg",
      { width: size || 13, height: size || 13, viewBox: "0 0 24 24", fill: "none", stroke: color || "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M21 12a9 9 0 0 0-15.5-6.3L3 8M3 3v5h5M3 12a9 9 0 0 0 15.5 6.3L21 16M21 21v-5h-5" })
    );
  }

  // ---------------------------------------------------------------------------
  // 5. React Hook for Live State Subscription
  // ---------------------------------------------------------------------------
  function useCheckinState() {
    var R = global.React;
    var statePair = R.useState(function () { return _memState; });
    var st = statePair[0];
    var setSt = statePair[1];

    R.useEffect(function () {
      var alive = true;
      loadFullState().then(function (loaded) {
        if (alive) setSt(loaded);
      });
      function onEvt(ev) {
        if (!alive) return;
        if (ev && ev.detail && ev.detail.state) {
          setSt(ev.detail.state);
        } else {
          loadFullState().then(function (loaded) { if (alive) setSt(loaded); });
        }
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener(EVENT_NAME, onEvt);
      }
      return function () {
        alive = false;
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener(EVENT_NAME, onEvt);
        }
      };
    }, []);

    return st;
  }

  // ---------------------------------------------------------------------------
  // 6. UI Component A: Reading Settings Drawer -> 「周期打卡」 (below 文本朗读)
  // ---------------------------------------------------------------------------
  function ReaderCheckinSettingsSection() {
    var R = global.React;
    if (!R) return null;

    var st = useCheckinState();
    var customInputState = R.useState("");
    var customDaysInput = customInputState[0];
    var setCustomDaysInput = customInputState[1];
    var tipState = R.useState("");
    var tip = tipState[0];
    var setTip = tipState[1];

    var cfg = (st && st.config) || defaultConfig();
    var stats = (st && st.stats) || computeCheckinStats(cfg, {}, new Date());
    var mins = Math.floor(stats.todayReadSec / 60);
    var secs = stats.todayReadSec % 60;
    var targetMins = Math.round(stats.dailyTargetSec / 60);

    function applyCycleDays(days) {
      var n = Math.max(1, Math.min(365, Math.round(Number(days) || 21)));
      saveConfig(Object.assign({}, cfg, { cycleDays: n })).then(function () {
        setTip("已将打卡周期设为 " + n + " 天");
      });
    }

    function handleRestartCycle() {
      saveConfig(Object.assign({}, cfg, { cycleStartDate: toLocalDateKey(new Date()) })).then(function () {
        setTip("已从今天开启新一轮 " + cfg.cycleDays + " 天打卡周期");
      });
    }

    function handleManualCheck() {
      manualCheckinToday().then(function () {
        setTip("今日阅读打卡已盖章达成");
      }).catch(function (err) {
        setTip(err && err.message ? err.message : "尚未满 10 分钟");
      });
    }

    var presetDays = [7, 14, 21, 30];
    var visibleDots = stats.cycleDots.slice(0, 30);

    return R.createElement(
      "div",
      {
        style: {
          marginTop: "14px",
          paddingTop: "14px",
          borderTop: "1px dashed rgba(130, 120, 102, 0.25)",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      // Header
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        R.createElement(
          "div",
          { style: { display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: "inherit" } },
          svgFlame(R, 15, stats.todayCheckedIn ? "#D96638" : "currentColor", stats.todayCheckedIn),
          R.createElement("span", null, "周期打卡"),
          R.createElement("span", { style: { fontSize: "11px", fontWeight: 600, opacity: 0.72 } }, "连胜 " + stats.streakDays + " 天")
        ),
        R.createElement(
          "button",
          {
            type: "button",
            onClick: handleRestartCycle,
            style: {
              border: "1px solid rgba(130,120,102,0.3)",
              background: "transparent",
              color: "inherit",
              fontSize: "11px",
              padding: "3px 9px",
              borderRadius: "999px",
              cursor: "pointer",
              opacity: 0.85
            }
          },
          "重置周期"
        )
      ),
      // Today's 10-min progress bar
      R.createElement(
        "div",
        {
          style: {
            padding: "10px 12px",
            borderRadius: "12px",
            backgroundColor: "rgba(140, 130, 110, 0.08)",
            display: "flex",
            flexDirection: "column",
            gap: "6px"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11.5px" } },
          R.createElement("span", { style: { opacity: 0.85 } }, "今日阅读：" + mins + " 分 " + secs + " 秒 / " + targetMins + " 分钟达标"),
          stats.todayCheckedIn
            ? R.createElement(
                "span",
                { style: { display: "inline-flex", alignItems: "center", gap: "3px", color: "#4E7A56", fontWeight: 700 } },
                svgCheckBadge(R, 13, "#4E7A56"),
                "今日已打卡"
              )
            : R.createElement(
                "button",
                {
                  type: "button",
                  onClick: handleManualCheck,
                  style: {
                    border: "none",
                    borderRadius: "999px",
                    padding: "2px 9px",
                    fontSize: "11px",
                    fontWeight: 700,
                    backgroundColor: stats.todayReadSec >= stats.dailyTargetSec ? "#5E6756" : "rgba(130,120,102,0.22)",
                    color: stats.todayReadSec >= stats.dailyTargetSec ? "#FFF" : "inherit",
                    cursor: "pointer"
                  }
                },
                stats.todayReadSec >= stats.dailyTargetSec ? "立即打卡" : "满10分自动打卡"
              )
        ),
        R.createElement(
          "div",
          { style: { width: "100%", height: "6px", borderRadius: "999px", backgroundColor: "rgba(130,120,102,0.18)", overflow: "hidden" } },
          R.createElement("div", {
            style: {
              width: stats.todayProgressPct + "%",
              height: "100%",
              borderRadius: "999px",
              backgroundColor: stats.todayCheckedIn ? "#5E7F5E" : "#D6724B",
              transition: "width 0.3s ease"
            }
          })
        )
      ),
      // Cycle duration picker (preset + custom days)
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } },
        presetDays.map(function (d) {
          var act = cfg.cycleDays === d;
          return R.createElement(
            "button",
            {
              key: d,
              type: "button",
              onClick: function () { applyCycleDays(d); },
              style: {
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "11.5px",
                fontWeight: act ? 700 : 500,
                border: act ? "1.5px solid #D6724B" : "1px solid rgba(130,120,102,0.28)",
                backgroundColor: act ? "rgba(214,114,75,0.14)" : "transparent",
                color: act ? "#B8512A" : "inherit",
                cursor: "pointer"
              }
            },
            d + " 天"
          );
        }),
        R.createElement("input", {
          type: "number",
          min: 1,
          max: 365,
          value: customDaysInput,
          placeholder: "自定义天数",
          onChange: function (e) { setCustomDaysInput(e.target.value); },
          style: {
            width: "78px",
            padding: "4px 7px",
            borderRadius: "8px",
            border: "1px solid rgba(130,120,102,0.3)",
            backgroundColor: "transparent",
            color: "inherit",
            fontSize: "11.5px"
          }
        }),
        R.createElement(
          "button",
          {
            type: "button",
            onClick: function () {
              if (!customDaysInput) return;
              applyCycleDays(customDaysInput);
              setCustomDaysInput("");
            },
            style: {
              padding: "4px 9px",
              borderRadius: "8px",
              border: "none",
              backgroundColor: "#5E6756",
              color: "#FFF",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer"
            }
          },
          "设定"
        )
      ),
      // Cycle progress dots
      R.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "5px" } },
        R.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", opacity: 0.78 } },
          R.createElement("span", null, "本周期进度：" + stats.cycleDoneDays + " / " + stats.cycleDays + " 天"),
          R.createElement("span", null, "起始 " + stats.cycleStartDate)
        ),
        R.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "4px" } },
          visibleDots.map(function (dot) {
            var bg = dot.status === "done"
              ? "#5E7F5E"
              : (dot.status === "today" ? "#D6724B" : (dot.status === "missed" ? "rgba(180,90,70,0.28)" : "rgba(130,120,102,0.16)"));
            return R.createElement("div", {
              key: dot.dateKey,
              title: "第 " + dot.dayNum + " 天 (" + dot.dateKey + ")",
              style: { width: "12px", height: "12px", borderRadius: "4px", backgroundColor: bg }
            });
          }),
          stats.cycleDays > 30
            ? R.createElement("span", { style: { fontSize: "10.5px", opacity: 0.65, marginLeft: "4px" } }, "...共 " + stats.cycleDays + " 天")
            : null
        )
      ),
      tip ? R.createElement("div", { style: { fontSize: "11px", color: "#B8512A" } }, tip) : null
    );
  }

  // ---------------------------------------------------------------------------
  // 7. UI Component B: Duolingo-Style Home Screen Widget Card (2x2 / 2x1 / 3x1)
  // ---------------------------------------------------------------------------
  function ReaderCheckinHomeWidgetCard(props) {
    var R = global.React;
    if (!R) return null;

    var size = (props && props.size) || "2x2";
    var st = useCheckinState();
    var quoteIdxState = R.useState(0);
    var quoteIdx = quoteIdxState[0];
    var setQuoteIdx = quoteIdxState[1];
    var charListState = R.useState([]);
    var charList = charListState[0];
    var setCharList = charListState[1];

    var xiuyiAvatarMap = R.useMemo(function () {
      try { return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}"); } catch (e) { return {}; }
    }, []);

    R.useEffect(function () {
      loadSingleCharacters().then(setCharList);
    }, []);

    var snap = readLightSnapshot();
    var cfg = (st && st.config) || defaultConfig();
    var stats = (st && st.stats) || (snap ? {
      streakDays: Number(snap.streakDays) || 0,
      todayReadSec: Number(snap.todayReadSec) || 0,
      todayCheckedIn: Boolean(snap.todayCheckedIn),
      cycleDays: Number(snap.cycleDays) || 21,
      cycleDoneDays: Number(snap.cycleDoneDays) || 0,
      stateBucket: snap.stateBucket || "pending"
    } : computeCheckinStats(cfg, {}, new Date()));
    var media = (st && st.media) || { customCharImg: "", customBgImg: "" };
    var wCfg = cfg.widget;
    var preset = BG_PRESETS[wCfg.bgPreset] || BG_PRESETS.duo_sky;
    var useCustomBg = wCfg.bgMode === "custom" && Boolean(media.customBgImg);

    var quoteText = pickQuote(stats.stateBucket, wCfg.quoteMood, quoteIdx, wCfg.customQuote);

    // Resolve character
    var selectedChar = null;
    if (wCfg.charMode === "character" && charList.length > 0) {
      if (wCfg.charId) {
        selectedChar = charList.find(function (c) { return c.id === wCfg.charId || c.name === wCfg.charName; }) || null;
      }
      if (!selectedChar) selectedChar = charList[0];
    }

    var isSquare = size === "2x2";
    var flameColor = stats.todayCheckedIn ? preset.flameOn : preset.flameOff;
    var textColor = useCustomBg ? "#FFFFFF" : preset.textColor;
    var subColor = useCustomBg ? "rgba(255,255,255,0.9)" : preset.subColor;

    function renderCharacterGraphic(boxSize) {
      if (wCfg.charMode === "none") return null;
      var scaleFactor = (wCfg.charScale || 100) / 100;
      var offsetY = wCfg.charOffsetY || 0;
      var transformStr = "translateY(" + offsetY + "px) scale(" + scaleFactor + ")";

      if (wCfg.charMode === "custom" && media.customCharImg) {
        return R.createElement("img", {
          src: media.customCharImg,
          alt: "阅读打卡角色",
          style: {
            maxWidth: "92%",
            maxHeight: "100%",
            height: "auto",
            width: "auto",
            objectFit: "contain",
            display: "block",
            transform: transformStr,
            transformOrigin: "bottom center",
            filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.18))"
          }
        });
      }

      if (selectedChar && global.WaterMirrorAvatar) {
        return R.createElement(
          "div",
          { style: { transform: transformStr, transformOrigin: "bottom center", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.2))" } },
          R.createElement(global.WaterMirrorAvatar, {
            avatar: selectedChar.avatar || xiuyiAvatarMap[selectedChar.name] || "",
            avatarId: selectedChar.avatarId,
            name: selectedChar.name,
            size: Math.round(boxSize * 0.86)
          })
        );
      }

      // Minimalist hand-drawn peeking owl/book-spirit SVG fallback (0 Emoji)
      return R.createElement(
        "svg",
        {
          width: boxSize,
          height: Math.round(boxSize * 0.84),
          viewBox: "0 0 120 100",
          style: { display: "block", transform: transformStr, transformOrigin: "bottom center" }
        },
        R.createElement("path", { d: "M18 100 C18 46 28 16 60 16 C92 16 102 46 102 100 Z", fill: "#8ED448" }),
        R.createElement("path", { d: "M24 34 L34 10 L48 24 Z", fill: "#8ED448" }),
        R.createElement("path", { d: "M96 34 L86 10 L72 24 Z", fill: "#8ED448" }),
        R.createElement("circle", { cx: 43, cy: 56, r: 14, fill: "#FFFFFF" }),
        R.createElement("circle", { cx: 77, cy: 56, r: 14, fill: "#FFFFFF" }),
        R.createElement("circle", { cx: 45, cy: 58, r: 5.5, fill: "#262626" }),
        R.createElement("circle", { cx: 79, cy: 58, r: 5.5, fill: "#262626" }),
        stats.todayCheckedIn
          ? null
          : R.createElement("rect", { x: 28, y: 42, width: 64, height: 11, rx: 4, fill: "#7CC438" }),
        R.createElement("path", { d: "M53 68 Q60 62 67 68 Q60 80 53 68 Z", fill: "#F59E2D" })
      );
    }

    var containerStyle = {
      width: "100%",
      height: "100%",
      borderRadius: "inherit",
      position: "relative",
      overflow: "hidden",
      background: useCustomBg ? ("url(" + media.customBgImg + ") center / cover no-repeat") : preset.background,
      color: textColor,
      display: "flex",
      flexDirection: isSquare ? "column" : "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: isSquare ? "8px 10px 0" : "8px 11px",
      boxSizing: "border-box",
      userSelect: "none",
      cursor: "pointer"
    };

    var scrimNode = useCustomBg
      ? R.createElement("div", {
          style: {
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(18,20,24,0.42) 0%, rgba(18,20,24,0.22) 60%, rgba(18,20,24,0.34) 100%)",
            pointerEvents: "none"
          }
        })
      : null;

    if (!isSquare) {
      // Compact horizontal 2x1 / 3x1 layout
      return R.createElement(
        "div",
        {
          onClick: function () { setQuoteIdx(function (n) { return n + 1; }); },
          title: "点击切换一句打卡语录",
          style: containerStyle
        },
        scrimNode,
        R.createElement(
          "div",
          { style: { position: "relative", zIndex: 1, flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "4px" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px" } },
            svgFlame(R, 20, flameColor, stats.todayCheckedIn),
            R.createElement("span", { style: { fontSize: "22px", fontWeight: 900, lineHeight: 1, letterSpacing: "-0.02em" } }, String(stats.streakDays)),
            R.createElement("span", { style: { fontSize: "10px", fontWeight: 700, padding: "2px 6px", borderRadius: "999px", backgroundColor: "rgba(255,255,255,0.2)", color: textColor } }, stats.cycleDoneDays + "/" + stats.cycleDays + "天")
          ),
          R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: subColor, lineHeight: 1.35, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, quoteText)
        ),
        R.createElement(
          "div",
          { style: { position: "relative", zIndex: 1, flexShrink: 0, marginLeft: "8px", display: "flex", alignItems: "flex-end" } },
          renderCharacterGraphic(54)
        )
      );
    }

    // Duolingo-style 2x2 square layout (adaptive height so top text & bottom peeking character never clip)
    return R.createElement(
      "div",
      {
        onClick: function () { setQuoteIdx(function (n) { return n + 1; }); },
        title: "点击切换一句打卡语录",
        style: containerStyle
      },
      scrimNode,
      // Top streak + quote + compact cycle badge
      R.createElement(
        "div",
        { style: { position: "relative", zIndex: 2, width: "100%", flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: "3px" } },
        R.createElement(
          "div",
          { style: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" } },
          svgFlame(R, 21, flameColor, stats.todayCheckedIn),
          R.createElement("span", { style: { fontSize: "24px", fontWeight: 900, lineHeight: 1, letterSpacing: "-0.03em", textShadow: useCustomBg ? "0 1px 5px rgba(0,0,0,0.38)" : "none" } }, String(stats.streakDays))
        ),
        R.createElement(
          "div",
          {
            style: {
              fontSize: "11.5px",
              fontWeight: 700,
              textAlign: "center",
              lineHeight: 1.28,
              color: subColor,
              padding: "0 2px",
              maxWidth: "100%",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              textShadow: useCustomBg ? "0 1px 4px rgba(0,0,0,0.45)" : "none"
            }
          },
          quoteText
        ),
        R.createElement(
          "div",
          {
            style: {
              fontSize: "9.5px",
              fontWeight: 600,
              padding: "1px 7px",
              borderRadius: "999px",
              backgroundColor: "rgba(0,0,0,0.16)",
              color: subColor,
              lineHeight: 1.3
            }
          },
          (stats.todayCheckedIn ? "今日已打卡" : ("今日 " + Math.floor(stats.todayReadSec / 60) + "/10 分")) + " · 周期 " + stats.cycleDoneDays + "/" + stats.cycleDays
        )
      ),
      // Bottom peeking character (auto-fits remaining height with minHeight: 0)
      R.createElement(
        "div",
        { style: { position: "relative", zIndex: 1, width: "100%", flex: "1 1 0%", minHeight: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", marginTop: "3px" } },
        renderCharacterGraphic(64)
      )
    );
  }

  // ---------------------------------------------------------------------------
  // 8. UI Component C: Settings -> Home Widget Config Panel (Role / BG / Mood)
  // ---------------------------------------------------------------------------
  function ReaderCheckinWidgetConfigPanel() {
    var R = global.React;
    if (!R) return null;

    var st = useCheckinState();
    var charListState = R.useState([]);
    var charList = charListState[0];
    var setCharList = charListState[1];
    var msgState = R.useState("");
    var msg = msgState[0];
    var setMsg = msgState[1];

    R.useEffect(function () {
      loadSingleCharacters().then(setCharList);
    }, []);

    var cfg = (st && st.config) || defaultConfig();
    var wCfg = cfg.widget;
    var media = (st && st.media) || { customCharImg: "", customBgImg: "" };

    function patchWidget(patch) {
      var next = Object.assign({}, cfg, { widget: Object.assign({}, wCfg, patch) });
      saveConfig(next);
    }

    function handleUploadChar(e) {
      var file = e.target && e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      setMsg("正在处理透明角色图...");
      compressImageFile(file, 640, true).then(function (dataUrl) {
        return saveMediaImage("custom_char_img", dataUrl).then(function () {
          patchWidget({ charMode: "custom" });
          setMsg("已更新自定义角色图（已保留透明通道）");
        });
      }).catch(function (err) {
        setMsg(err && err.message ? err.message : "上传失败");
      });
    }

    function handleUploadBg(e) {
      var file = e.target && e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      setMsg("正在压缩背景图...");
      compressImageFile(file, 960, false).then(function (dataUrl) {
        return saveMediaImage("custom_bg_img", dataUrl).then(function () {
          patchWidget({ bgMode: "custom" });
          setMsg("已更新自定义背景图");
        });
      }).catch(function (err) {
        setMsg(err && err.message ? err.message : "上传失败");
      });
    }

    var pillBtn = function (active) {
      return {
        padding: "5px 10px",
        borderRadius: "999px",
        fontSize: "11px",
        fontWeight: active ? 700 : 500,
        border: active ? "1.5px solid #D6724B" : "1px solid #DFD6C5",
        backgroundColor: active ? "#FBECE5" : "#FFFFFF",
        color: active ? "#B54C28" : "#5E574B",
        cursor: "pointer"
      };
    };

    return R.createElement(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          padding: "12px",
          borderRadius: "14px",
          backgroundColor: "#FAF7F0",
          border: "1px solid #E8E1D3",
          color: "#3A3730"
        }
      },
      // Live preview
      R.createElement(
        "div",
        { style: { display: "flex", justifyContent: "center" } },
        R.createElement(
          "div",
          { style: { width: "156px", height: "156px", borderRadius: "22px", overflow: "hidden", boxShadow: "0 6px 18px rgba(48,42,32,0.12)" } },
          R.createElement(ReaderCheckinHomeWidgetCard, { size: "2x2" })
        )
      ),
      // Background selection
      R.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "6px" } },
        R.createElement("div", { style: { fontSize: "11.5px", fontWeight: 700 } }, "卡片背景（纯色渐变 / 自定义图片）"),
        R.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" } },
          Object.keys(BG_PRESETS).map(function (k) {
            var p = BG_PRESETS[k];
            var act = wCfg.bgMode === "preset" && wCfg.bgPreset === k;
            return R.createElement("button", {
              key: k,
              type: "button",
              title: p.name,
              onClick: function () { patchWidget({ bgMode: "preset", bgPreset: k }); },
              style: {
                width: "26px",
                height: "26px",
                borderRadius: "50%",
                background: p.background,
                border: act ? "2.5px solid #3A3730" : "1.5px solid rgba(0,0,0,0.12)",
                cursor: "pointer",
                padding: 0
              }
            });
          }),
          R.createElement(
            "label",
            { style: Object.assign({}, pillBtn(wCfg.bgMode === "custom"), { display: "inline-flex", alignItems: "center" }) },
            media.customBgImg ? "换背景图" : "上传背景图",
            R.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: handleUploadBg })
          )
        )
      ),
      // Character selection
      R.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "6px" } },
        R.createElement("div", { style: { fontSize: "11.5px", fontWeight: 700 } }, "底部探头角色"),
        R.createElement(
          "div",
          { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          R.createElement("button", { type: "button", onClick: function () { patchWidget({ charMode: "character" }); }, style: pillBtn(wCfg.charMode === "character") }, "传讯名士"),
          R.createElement(
            "label",
            { style: Object.assign({}, pillBtn(wCfg.charMode === "custom"), { display: "inline-flex", alignItems: "center" }) },
            media.customCharImg ? "换角色图(PNG)" : "上传角色图(支持透明PNG)",
            R.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: handleUploadChar })
          ),
          R.createElement("button", { type: "button", onClick: function () { patchWidget({ charMode: "none" }); }, style: pillBtn(wCfg.charMode === "none") }, "不显示角色")
        ),
        wCfg.charMode === "character" && charList.length > 0
          ? R.createElement(
              "select",
              {
                value: wCfg.charId || charList[0].id,
                onChange: function (e) {
                  var picked = charList.find(function (c) { return c.id === e.target.value; });
                  patchWidget({ charId: e.target.value, charName: picked ? picked.name : "" });
                },
                style: { padding: "7px 9px", borderRadius: "9px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", fontSize: "12px", color: "#3A3730" }
              },
              charList.map(function (c) {
                return R.createElement("option", { key: c.id, value: c.id }, c.name);
              })
            )
          : null,
        wCfg.charMode !== "none"
          ? R.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", fontSize: "11px", color: "#6E675B" } },
              R.createElement(
                "label",
                null,
                "缩放 " + wCfg.charScale + "%",
                R.createElement("input", { type: "range", min: 65, max: 145, value: wCfg.charScale, onChange: function (e) { patchWidget({ charScale: Number(e.target.value) }); }, style: { width: "100%" } })
              ),
              R.createElement(
                "label",
                null,
                "上下偏移 " + wCfg.charOffsetY + "px",
                R.createElement("input", { type: "range", min: -40, max: 40, value: wCfg.charOffsetY, onChange: function (e) { patchWidget({ charOffsetY: Number(e.target.value) }); }, style: { width: "100%" } })
              )
            )
          : null
      ),
      // Quote mood & custom quote
      R.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "6px" } },
        R.createElement("div", { style: { fontSize: "11.5px", fontWeight: 700 } }, "语录风格（随打卡记录自动变化）"),
        R.createElement(
          "div",
          { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          [
            { id: "mixed", label: "全随机混搭" },
            { id: "sharp", label: "犀利毒舌" },
            { id: "abstract", label: "抽象搞笑" },
            { id: "encourage", label: "温柔鼓励" }
          ].map(function (m) {
            return R.createElement("button", { key: m.id, type: "button", onClick: function () { patchWidget({ quoteMood: m.id }); }, style: pillBtn(wCfg.quoteMood === m.id) }, m.label);
          })
        ),
        R.createElement("input", {
          type: "text",
          maxLength: 40,
          value: wCfg.customQuote,
          placeholder: "可选：固定自定义一句话（留空则按打卡状态动态切换）",
          onChange: function (e) { patchWidget({ customQuote: e.target.value }); },
          style: { padding: "7px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", fontSize: "12px", color: "#3A3730" }
        })
      ),
      msg ? R.createElement("div", { style: { fontSize: "11px", color: "#B8512A" } }, msg) : null
    );
  }

  global.ReaderCheckinWidgetEngine = {
    version: VERSION,
    EVENT_NAME: EVENT_NAME,
    BG_PRESETS: BG_PRESETS,
    QUOTES: QUOTES,
    toLocalDateKey: toLocalDateKey,
    shiftDateKey: shiftDateKey,
    defaultConfig: defaultConfig,
    normalizeConfig: normalizeConfig,
    loadFullState: loadFullState,
    saveConfig: saveConfig,
    saveMediaImage: saveMediaImage,
    computeCheckinStats: computeCheckinStats,
    pickQuote: pickQuote,
    onReadingChunk: onReadingChunk,
    manualCheckinToday: manualCheckinToday,
    isValidSingleCharacter: isValidSingleCharacter,
    loadSingleCharacters: loadSingleCharacters,
    compressImageFile: compressImageFile,
    ReaderCheckinSettingsSection: ReaderCheckinSettingsSection,
    ReaderCheckinHomeWidgetCard: ReaderCheckinHomeWidgetCard,
    ReaderCheckinWidgetConfigPanel: ReaderCheckinWidgetConfigPanel
  };
})(typeof window !== "undefined" ? window : globalThis);

