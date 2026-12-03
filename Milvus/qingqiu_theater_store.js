/**
 * Milvus/qingqiu_theater_store.js
 * 「青丘戏坊」独立 IndexedDB 舞库与节目单存储引擎（milvus_qingqiu_theater_idb）
 *
 * 职责：
 * 1. 存储用户导入的 .vmd 舞蹈动作、.mp3/.wav/.ogg 伴奏音乐、camera.vmd 镜头与自定义节目单
 * 2. 持久化用户微调参数（A-Pose 臂角、身高偏移、默认灯光模式、追光开关）
 * 3. 零 localStorage 膨胀，零 Emoji
 */
(function (global) {
  "use strict";

  var DB_NAME = "milvus_qingqiu_theater_idb";
  var DB_VER = 1;
  var STORE_MOTIONS = "motions";
  var STORE_AUDIOS = "audios";
  var STORE_CAMERAS = "cameras";
  var STORE_PROGRAMS = "programs";
  var STORE_PREFS = "prefs";

  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_MOTIONS)) db.createObjectStore(STORE_MOTIONS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_AUDIOS)) db.createObjectStore(STORE_AUDIOS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_CAMERAS)) db.createObjectStore(STORE_CAMERAS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_PROGRAMS)) db.createObjectStore(STORE_PROGRAMS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_PREFS)) db.createObjectStore(STORE_PREFS, { keyPath: "key" });
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) {
        dbPromise = null;
        reject(ev.target.error || new Error("无法打开青丘戏坊数据库"));
      };
    });
    return dbPromise;
  }

  function runTx(storeName, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, mode);
        var store = tx.objectStore(storeName);
        var res;
        try {
          res = fn(store);
        } catch (err) {
          reject(err);
          return;
        }
        if (res && typeof res.onsuccess !== "undefined") {
          res.onsuccess = function () { resolve(res.result); };
          res.onerror = function (ev) { reject(ev.target.error); };
        } else {
          tx.oncomplete = function () { resolve(res); };
          tx.onerror = function (ev) { reject(ev.target.error); };
        }
      });
    });
  }

  function makeId(prefix) {
    return prefix + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }

  function listStoreMeta(storeName) {
    return runTx(storeName, "readonly", function (s) { return s.getAll(); }).then(function (rows) {
      return (Array.isArray(rows) ? rows : [])
        .map(function (r) {
          var copy = Object.assign({}, r);
          delete copy.blob;
          delete copy.buffer;
          return copy;
        })
        .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    });
  }

  function saveMotion(meta, arrayBuffer) {
    var rec = {
      id: (meta && meta.id) || makeId("vmd"),
      name: String((meta && meta.name) || "未命名舞蹈").slice(0, 48),
      durationSec: Number((meta && meta.durationSec) || 0),
      maxFrame: Number((meta && meta.maxFrame) || 0),
      sizeKB: Math.round(((arrayBuffer && arrayBuffer.byteLength) || 0) / 1024),
      boneTrackCount: Number((meta && meta.boneTrackCount) || 0),
      morphTrackCount: Number((meta && meta.morphTrackCount) || 0),
      buffer: arrayBuffer,
      createdAt: Date.now()
    };
    return runTx(STORE_MOTIONS, "readwrite", function (s) { s.put(rec); return rec; }).then(function () {
      var out = Object.assign({}, rec);
      delete out.buffer;
      return out;
    });
  }

  function saveCamera(meta, arrayBuffer) {
    var rec = {
      id: (meta && meta.id) || makeId("cam"),
      name: String((meta && meta.name) || "未命名镜头").slice(0, 48),
      durationSec: Number((meta && meta.durationSec) || 0),
      sizeKB: Math.round(((arrayBuffer && arrayBuffer.byteLength) || 0) / 1024),
      cameraFrameCount: Number((meta && meta.cameraFrameCount) || 0),
      buffer: arrayBuffer,
      createdAt: Date.now()
    };
    return runTx(STORE_CAMERAS, "readwrite", function (s) { s.put(rec); return rec; }).then(function () {
      var out = Object.assign({}, rec);
      delete out.buffer;
      return out;
    });
  }

  function saveAudio(meta, blob) {
    var rec = {
      id: (meta && meta.id) || makeId("bgm"),
      name: String((meta && meta.name) || "未命名伴奏").slice(0, 48),
      mimeType: (blob && blob.type) || "audio/mpeg",
      sizeKB: Math.round(((blob && blob.size) || 0) / 1024),
      blob: blob,
      createdAt: Date.now()
    };
    return runTx(STORE_AUDIOS, "readwrite", function (s) { s.put(rec); return rec; }).then(function () {
      var out = Object.assign({}, rec);
      delete out.blob;
      return out;
    });
  }

  function saveProgram(prog) {
    var rec = {
      id: (prog && prog.id) || makeId("prog"),
      name: String((prog && prog.name) || "未命名节目单").slice(0, 48),
      petId: String((prog && prog.petId) || ""),
      motionId: String((prog && prog.motionId) || ""),
      audioId: String((prog && prog.audioId) || ""),
      cameraId: String((prog && prog.cameraId) || ""),
      createdAt: (prog && prog.createdAt) || Date.now(),
      updatedAt: Date.now()
    };
    return runTx(STORE_PROGRAMS, "readwrite", function (s) { s.put(rec); return rec; }).then(function () { return rec; });
  }

  function getPrefs() {
    return runTx(STORE_PREFS, "readonly", function (s) { return s.get("user_prefs"); }).then(function (row) {
      var def = { aPoseDeg: 35, heightOffset: 0, followSpot: true, spotIntensity: 1.0, lightTheme: "crimson", lastPetId: "" };
      return row && row.value ? Object.assign(def, row.value) : def;
    }).catch(function () {
      return { aPoseDeg: 35, heightOffset: 0, followSpot: true, spotIntensity: 1.0, lightTheme: "crimson", lastPetId: "" };
    });
  }

  function savePrefs(patch) {
    return getPrefs().then(function (cur) {
      var next = Object.assign({}, cur, patch || {});
      return runTx(STORE_PREFS, "readwrite", function (s) {
        s.put({ key: "user_prefs", value: next, updatedAt: Date.now() });
        return next;
      }).then(function () { return next; });
    });
  }

  global.QingqiuTheaterStore = {
    listMotions: function () { return listStoreMeta(STORE_MOTIONS); },
    getMotion: function (id) { return runTx(STORE_MOTIONS, "readonly", function (s) { return s.get(id); }); },
    saveMotion: saveMotion,
    deleteMotion: function (id) { return runTx(STORE_MOTIONS, "readwrite", function (s) { s.delete(id); }); },

    listAudios: function () { return listStoreMeta(STORE_AUDIOS); },
    getAudio: function (id) { return runTx(STORE_AUDIOS, "readonly", function (s) { return s.get(id); }); },
    saveAudio: saveAudio,
    deleteAudio: function (id) { return runTx(STORE_AUDIOS, "readwrite", function (s) { s.delete(id); }); },

    listCameras: function () { return listStoreMeta(STORE_CAMERAS); },
    getCamera: function (id) { return runTx(STORE_CAMERAS, "readonly", function (s) { return s.get(id); }); },
    saveCamera: saveCamera,
    deleteCamera: function (id) { return runTx(STORE_CAMERAS, "readwrite", function (s) { s.delete(id); }); },

    listPrograms: function () { return listStoreMeta(STORE_PROGRAMS); },
    saveProgram: saveProgram,
    deleteProgram: function (id) { return runTx(STORE_PROGRAMS, "readwrite", function (s) { s.delete(id); }); },

    getPrefs: getPrefs,
    savePrefs: savePrefs
  };
})(typeof window !== "undefined" ? window : globalThis);

