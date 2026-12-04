/**
 * Milvus/han_cottage_bridge.js (v1.0)
 * 「东汉工坊 · 栖霞小筑（3D 微缩共居小院）」独立宿主桥接引擎（零 Emoji，零改动 app.min.js）
 *
 * Phase 2 核心能力：
 *  1. 通过 window.HanWorkshopApp.registerWorkshop("cottage", ...) 热插拔入驻
 *  2. 全屏托管 ./栖霞小筑.html，进入时自动暂停桌宠防遮挡
 *  3. 独立 IndexedDB（milvus_han_cottage_idb）持久化 3D 家具布局、漆色、时辰、天气、廊灯与装裱画作
 *  4. 直连 backpackStore，把背包中带真实图片的工坊作品/实拍图推送给 3D 小院装裱上墙
 *  5. 独立 WORKSHOP_COTTAGE_* postMessage 命名空间，100% 兼容 file:// 与 http/https
 * 导出：window.HanCottageBridge
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_COTTAGE_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_COTTAGE_BRIDGE_LOADED__ = true;

  var PAGE_VERSION = "1795720000300";
  var PAGE_SRC = encodeURI("./栖霞小筑.html") + "?v=" + PAGE_VERSION;

  var DB_NAME = "milvus_han_cottage_idb";
  var DB_VER = 1;
  var STORE_STATE = "cottage_state";
  var MAIN_KEY = "main_house";
  var _dbPromise = null;

  function openCottageDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("不支持 IndexedDB")); return; }
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { _dbPromise = null; reject(ev.target.error); };
    });
    return _dbPromise;
  }

  async function loadCottageState() {
    try {
      var db = await openCottageDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_STATE, "readonly");
        var req = tx.objectStore(STORE_STATE).get(MAIN_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    } catch (_) {
      return null;
    }
  }

  async function saveCottageState(stateObj) {
    if (!stateObj || typeof stateObj !== "object") return { ok: false };
    var clean = Object.assign({}, stateObj, { id: MAIN_KEY, updatedAt: Date.now() });
    try {
      var db = await openCottageDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_STATE, "readwrite");
        tx.objectStore(STORE_STATE).put(clean);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, updatedAt: clean.updatedAt };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  function resolveItemImage(item) {
    if (global.BackpackVisualEngine && typeof global.BackpackVisualEngine.getItemImage === "function") {
      return global.BackpackVisualEngine.getItemImage(item);
    }
    if (!item || typeof item !== "object") return "";
    var list = [item.image, item.posterDataUrl, item.spriteDataUrl, item.img, item.cover];
    for (var i = 0; i < list.length; i++) {
      if (typeof list[i] === "string" && list[i].indexOf("data:image/") === 0) return list[i];
    }
    return "";
  }

  async function listBackpackArtworks() {
    if (!global.backpackStore || typeof global.backpackStore.getAll !== "function") return [];
    try {
      var all = await global.backpackStore.getAll();
      if (!Array.isArray(all)) return [];
      var out = [];
      for (var i = 0; i < all.length; i++) {
        var it = all[i];
        var img = resolveItemImage(it);
        if (!img) continue;
        out.push({
          id: String(it.id || ("art_" + i)),
          name: String(it.name || "行囊藏品").slice(0, 24),
          from: String(it.from || it.category || "东汉工坊").slice(0, 18),
          image: img,
          ts: Number(it.acquiredAt || it.createdAt || 0)
        });
      }
      out.sort(function (a, b) { return b.ts - a.ts; });
      return out.slice(0, 36);
    } catch (_) {
      return [];
    }
  }

  async function listCharactersLight() {
    var list = [];
    var seen = {};
    var addOne = function (c) {
      if (!c || c.isGroup) return;
      var id = c.id !== undefined ? c.id : c.chatId;
      if (id === undefined || id === null) return;
      var k = String(id);
      if (seen[k]) return;
      seen[k] = true;
      list.push({ id: id, name: String(c.name || (c.profile && c.profile.name) || "名士") });
    };
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) all.forEach(addOne);
      }
    } catch (_) { }
    if (Array.isArray(global.__T8_LIVE_CHATS)) global.__T8_LIVE_CHATS.forEach(addOne);
    try {
      var raw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(addOne);
      }
    } catch (_) { }
    return list;
  }

  function creditFarmHarvest(payload) {
    var p = payload || {};
    var amt = Math.max(0, Math.min(9999, Math.round(Number(p.reward || p.amount) || 0)));
    if (amt <= 0) return { ok: false, amount: 0 };
    var cropName = String(p.cropName || "农桑作物").trim().slice(0, 14);
    var cur = 500;
    try {
      if (global.localStorage) {
        var parsed = parseInt(global.localStorage.getItem("farm_coins") || "500", 10);
        cur = isFinite(parsed) ? parsed : 500;
      }
    } catch (_) { }
    var nextBalance = cur + amt;
    try {
      if (global.localStorage) global.localStorage.setItem("farm_coins", String(nextBalance));
    } catch (_) { }
    var source = "广陵王府 · 青畦农桑收成（收获" + cropName + "）";
    if (typeof global.addTransactionRecord === "function") {
      try { global.addTransactionRecord("income", amt, source); } catch (_) { }
    } else {
      try {
        if (global.localStorage) {
          var arr = JSON.parse(global.localStorage.getItem("wallet_transactions") || "[]");
          if (!Array.isArray(arr)) arr = [];
          arr.unshift({ id: Date.now(), type: "income", amount: amt, source: source, timestamp: new Date().toLocaleString() });
          global.localStorage.setItem("wallet_transactions", JSON.stringify(arr));
        }
        if (typeof global.dispatchEvent === "function") {
          global.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
      } catch (_) { }
    }
    return { ok: true, amount: amt, nextBalance: nextBalance, source: source };
  }

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) { }
  }

  async function listBoundSoulVisitors() {
    var store = global.HomeDollPetStore;
    if (!store || typeof store.listAllPets !== "function") return [];
    try {
      var all = await store.listAllPets();
      if (!Array.isArray(all) || !all.length) return [];
      var souls = all.filter(function (p) {
        return p && p.type === "soul3d" && p.meta && p.meta.boundCharId;
      });
      souls.sort(function (a, b) {
        var ta = Number((a.meta && a.meta.createdAt) || a.createdAt || 0);
        var tb = Number((b.meta && b.meta.createdAt) || b.createdAt || 0);
        return tb - ta;
      });
      var seenChar = {};
      var out = [];
      for (var i = 0; i < souls.length; i++) {
        var p = souls[i];
        var cid = String(p.meta.boundCharId);
        if (seenChar[cid]) continue;
        seenChar[cid] = true;
        out.push({
          id: String(p.id),
          boundCharId: cid,
          boundCharName: String(p.meta.boundCharName || p.name || "名士").trim(),
          title: String(p.meta.title || p.name || "小魂").trim(),
          thumbnail: String(p.thumbnail || p.preview || ""),
          waveThumbnail: String(p.meta.waveThumbnail || ""),
          createdAt: Number(p.meta.createdAt || p.createdAt || 0)
        });
        if (out.length >= 6) break;
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  async function generateSoulVisitorLine(payload) {
    var p = payload || {};
    var charId = String(p.charId || "").trim();
    var charName = String(p.charName || "名士").trim();
    var placeLabel = String(p.placeLabel || "栖霞小筑").trim();
    if (typeof global.sendToLLM !== "function") {
      return { ok: false, text: "未检测到 AI 接口，已使用小筑本地台词。" };
    }
    var styleText = "";
    var personalityText = "";
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var allC = await global.chatCharacterStore.getAll();
        var found = Array.isArray(allC) ? allC.find(function (c) { return c && String(c.id) === charId; }) : null;
        if (found) {
          var prof = found.profile || found;
          charName = String(found.name || prof.name || charName);
          styleText = String(prof.languageStyle || prof.speechStyle || "").slice(0, 180);
          personalityText = String(prof.personality || "").slice(0, 180);
        }
      }
    } catch (_) {}

    // 严格读取新版记忆胶囊 CompanionMemoryEngine
    var capsuleText = "";
    try {
      if (charId && global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(charId);
        if (Array.isArray(caps) && caps.length) {
          capsuleText = caps.slice(0, 4).map(function (x) {
            return String(x && (x.content || x.summary || x.text) || "").trim();
          }).filter(Boolean).join("；").slice(0, 360);
        }
      }
    } catch (_) {}

    var sysPrompt = [
      "你现在就是「" + charName + "」的 Q 版 3D 小魂魂，正在「栖霞小筑」里串门逛宅。",
      personalityText ? "性格：" + personalityText : "",
      styleText ? "语言风格（严格贴合）：" + styleText : "",
      capsuleText ? "共同记忆胶囊：" + capsuleText : "",
      "只输出 1 句 14~38 字的纯中文台词，严禁 Emoji，严禁引号外的多余解释。"
    ].filter(Boolean).join("\n");

    var userPrompt = "你此刻正停在「" + placeLabel + "」旁玩耍，玩家刚刚轻轻戳了戳你。请用你的口吻说一句自然、可爱又贴合人设的即兴感言。";

    try {
      var replyText = await new Promise(function (resolve, reject) {
        global.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: userPrompt }
          ],
          { disableMCP: true, temperature: 0.85, max_tokens: 120 },
          function (res) { resolve(String(res || "")); },
          function (err) { reject(new Error(String(err || "LLM_ERR"))); }
        );
      });
      var clean = replyText.replace(/[\r\n]+/g, " ").replace(/^["“”「」]+|["“”「」]+$/g, "").trim().slice(0, 68);
      return { ok: true, text: clean || ("这处" + placeLabel + "倒是挺有意思。") };
    } catch (e) {
      return { ok: false, text: "这处" + placeLabel + "很合心意，多陪我逛一会儿吧。" };
    }
  }

  function CottageHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && (props.onClose || props.onBack);
    var iframeRef = useRef(null);

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () { setDesktopPetPaused(false); };
    }, []);

    async function pushHostSync() {
      var win = iframeRef.current && iframeRef.current.contentWindow;
      if (!win) return;
      var results = await Promise.all([
        loadCottageState(),
        listBackpackArtworks(),
        listCharactersLight(),
        listBoundSoulVisitors()
      ]);
      win.postMessage({
        type: "WORKSHOP_COTTAGE_SYNC",
        payload: {
          savedState: results[0],
          artworks: results[1],
          characters: results[2],
          soulVisitors: results[3]
        }
      }, "*");
    }

    useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object" || !data.type) return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (win && ev.source && ev.source !== win) return;

        if (data.type === "WORKSHOP_COTTAGE_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_COTTAGE_REQUEST_SYNC") {
          await pushHostSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_COTTAGE_SAVE_STATE") {
          var res = await saveCottageState(p.state || p);
          win.postMessage({ type: "WORKSHOP_COTTAGE_ACTION_RES", requestId: reqId, result: res }, "*");
        } else if (data.type === "WORKSHOP_COTTAGE_LIST_ARTWORKS") {
          var arts = await listBackpackArtworks();
          win.postMessage({ type: "WORKSHOP_COTTAGE_ACTION_RES", requestId: reqId, result: arts }, "*");
        } else if (data.type === "WORKSHOP_COTTAGE_HARVEST_REWARD") {
          var hRes = creditFarmHarvest(p);
          win.postMessage({ type: "WORKSHOP_COTTAGE_HARVEST_RES", requestId: reqId, result: hRes }, "*");
        } else if (data.type === "WORKSHOP_COTTAGE_SOUL_SAY") {
          var sRes = await generateSoulVisitorLine(p);
          win.postMessage({ type: "WORKSHOP_COTTAGE_ACTION_RES", requestId: reqId, result: sRes }, "*");
        }
      };
      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-cottage-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#23202A",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 栖霞小筑",
        onLoad: function () { pushHostSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#23202A"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("cottage", {
        title: "栖霞小筑",
        subtitle: "3D 微缩共居小院",
        icon: "cottage",
        status: "ready",
        component: CottageHostModal
      });
    }
  }
  registerNow();

  global.HanCottageBridge = {
    version: "1.1.0",
    pageSrc: PAGE_SRC,
    loadCottageState: loadCottageState,
    saveCottageState: saveCottageState,
    listBackpackArtworks: listBackpackArtworks,
    listBoundSoulVisitors: listBoundSoulVisitors,
    generateSoulVisitorLine: generateSoulVisitorLine,
    creditFarmHarvest: creditFarmHarvest,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

