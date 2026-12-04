/**
 * Milvus/t12_char_delivery_engine.js
 * 「太疾驰 · 名士专送（指定收货人与地址 + 送达全屏横幅 + 私聊专送卡片 + 角色背包入库）」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心调度、地址记忆、全屏横幅与私聊卡片 100% 独立封装，Milvus/app.min.js 仅做极轻单行委托埋点；全程零 Emoji
 * 2. 独立 IndexedDB（milvus_t12_char_delivery_idb）存储名士地址簿（addresses）与已派发订单幂等锁（dispatched）
 * 3. 后台每 3 秒轻量巡检 deliveryOrderStore：即使离开太疾驰，骑手送达瞬间即刻触发四重联动：
 *    - 顶层全屏横幅提示（任意页面可见，6 秒自动收起）
 *    - 私聊写入 type:"t12_delivery_card" 签收卡片 + calendarProactiveMessage 实时追加 + insertCenterMessage 居中灰字
 *    - 通过 CharBagPeekEngine.recordTodayGift 顺利存入角色当天随身背包（翻包 100% 必现）
 *    - 订单标记已签收完成，绝不误入玩家自己的背包
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.T12CharDeliveryEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_t12_char_delivery_idb";
  var DB_VER = 1;
  var STORE_ADDR = "addresses";
  var STORE_DISPATCHED = "dispatched";
  var _dbPromise = null;

  var PRESET_ADDRESSES = [
    "广陵绣衣楼西厢",
    "洛阳府邸门房",
    "江东水营大帐",
    "城东别院门房",
    "青石巷雅舍"
  ];

  // 当前收银台暂存的收货人选择（支付提交时由 enrichNewOrder 消费并重置）
  var activeDraft = {
    mode: "self", // "self" | "character"
    charId: null,
    charName: "",
    address: "",
    note: ""
  };

  // 双层幂等去重锁（内存防并发 + IDB 防刷新重发）
  var inFlightOrders = {};
  var dispatchedCache = {};

  // ==================== 1. 独立 IndexedDB（地址簿 + 幂等表） ====================

  function openDeliveryExtDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error("不支持 IndexedDB")); return; }
      var req = global.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_ADDR)) {
          db.createObjectStore(STORE_ADDR, { keyPath: "charId" });
        }
        if (!db.objectStoreNames.contains(STORE_DISPATCHED)) {
          db.createObjectStore(STORE_DISPATCHED, { keyPath: "orderId" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error("打开太疾驰专送库失败")); };
    });
    return _dbPromise;
  }

  async function getSavedAddress(charId) {
    if (charId === undefined || charId === null || charId === "") return "";
    try {
      var db = await openDeliveryExtDB();
      var rec = await new Promise(function (resolve) {
        var tx = db.transaction(STORE_ADDR, "readonly");
        var req = tx.objectStore(STORE_ADDR).get(String(charId));
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
      return rec && rec.address ? String(rec.address) : "";
    } catch (_) { return ""; }
  }

  async function saveCharAddress(charId, address) {
    if (charId === undefined || charId === null || !address) return;
    try {
      var db = await openDeliveryExtDB();
      await new Promise(function (resolve) {
        var tx = db.transaction(STORE_ADDR, "readwrite");
        tx.objectStore(STORE_ADDR).put({
          charId: String(charId),
          address: String(address).trim().slice(0, 60),
          updatedAt: Date.now()
        });
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      });
    } catch (_) {}
  }

  async function isOrderDispatched(orderId) {
    var k = String(orderId || "");
    if (!k) return false;
    if (dispatchedCache[k]) return true;
    try {
      var db = await openDeliveryExtDB();
      var rec = await new Promise(function (resolve) {
        var tx = db.transaction(STORE_DISPATCHED, "readonly");
        var req = tx.objectStore(STORE_DISPATCHED).get(k);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
      if (rec) dispatchedCache[k] = true;
      return Boolean(rec);
    } catch (_) { return false; }
  }

  async function markOrderDispatched(orderId, meta) {
    var k = String(orderId || "");
    if (!k) return;
    dispatchedCache[k] = true;
    try {
      var db = await openDeliveryExtDB();
      await new Promise(function (resolve) {
        var tx = db.transaction(STORE_DISPATCHED, "readwrite");
        tx.objectStore(STORE_DISPATCHED).put({
          orderId: k,
          charId: meta && meta.charId !== undefined ? String(meta.charId) : "",
          dispatchedAt: Date.now()
        });
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      });
    } catch (_) {}
  }

  // ==================== 2. 传讯联系人读取（保留原始 charId 类型） ====================

  async function listAvailableCharacters() {
    var raw = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length) raw = stored;
      }
    } catch (_) {}
    if (!raw.length && Array.isArray(global.__T8_LIVE_CHATS)) raw = global.__T8_LIVE_CHATS;
    if (!raw.length) {
      try {
        var ls = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(ls)) raw = ls;
      } catch (_) {}
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (!c || typeof c !== "object" || c.isGroup) continue;
      if (String(c.id || "").indexOf("group") === 0 || c.type === "group" || c.type === "decor" || c.type === "moments") continue;
      if (c.id === undefined || c.id === null) continue;
      var k = String(c.id);
      if (seen[k]) continue;
      seen[k] = true;
      out.push({
        id: c.id, // 严格保留原始类型（数字或字符串）
        name: String(c.name || (c.profile && c.profile.name) || "名士").trim()
      });
    }
    return out;
  }

  // ==================== 3. 订单增强与收银台草稿消费 ====================

  function setDraft(patch) {
    if (!patch || typeof patch !== "object") return;
    if (patch.mode !== undefined) activeDraft.mode = patch.mode === "character" ? "character" : "self";
    if (patch.charId !== undefined) activeDraft.charId = patch.charId;
    if (patch.charName !== undefined) activeDraft.charName = String(patch.charName || "");
    if (patch.address !== undefined) activeDraft.address = String(patch.address || "");
    if (patch.note !== undefined) activeDraft.note = String(patch.note || "");
  }

  function getDraft() {
    return Object.assign({}, activeDraft);
  }

  function enrichNewOrder(orderPayload) {
    var payload = Object.assign({}, orderPayload || {});
    if (activeDraft.mode === "character" && activeDraft.charId !== null && activeDraft.charId !== "") {
      var addr = String(activeDraft.address || "").trim() || (activeDraft.charName + "府邸门房");
      payload.recipientType = "character";
      payload.recipientCharId = activeDraft.charId;
      payload.recipientCharName = activeDraft.charName || "名士";
      payload.recipientAddress = addr;
      payload.recipientNote = String(activeDraft.note || "").trim().slice(0, 80);
      payload.userAddress = addr;
      saveCharAddress(activeDraft.charId, addr);
    } else {
      payload.recipientType = "self";
    }
    // 重置回默认送给自己，避免下次误送
    activeDraft = { mode: "self", charId: null, charName: "", address: "", note: "" };
    return payload;
  }

  // ==================== 4. 全屏顶部送达横幅（任意页面可见，零 Emoji） ====================

  function showDeliveryBanner(info) {
    if (typeof document === "undefined" || !info) return;
    var old = document.getElementById("t12-char-delivery-banner");
    if (old) old.remove();

    var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
    var wrap = document.createElement("div");
    wrap.id = "t12-char-delivery-banner";
    wrap.style.cssText =
      "position:fixed;top:max(10px,env(safe-area-inset-top,10px));left:10px;right:10px;z-index:99995;" +
      "display:flex;justify-content:center;pointer-events:none;font-family:'Noto Serif SC','Songti SC',serif;";

    wrap.innerHTML =
      '<div style="pointer-events:auto;width:min(96vw,440px);background:linear-gradient(135deg,#fffaf0 0%,#f7e9d4 100%);' +
      'border:1.5px solid rgba(184,72,54,0.45);border-radius:16px;padding:11px 14px;box-shadow:0 12px 32px rgba(42,20,12,0.28);' +
      'display:flex;align-items:center;gap:11px;color:#3d2416;">' +
        '<div style="width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#c44a3a,#962d22);color:#fff8ee;' +
        'display:flex;align-items:center;justify-content:center;flex-shrink:0;">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>' +
          '</svg>' +
        '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div style="font-size:13px;font-weight:700;color:#9e2f24;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">太疾驰专送已抵「' + esc(info.address) + '」</div>' +
          '<div style="font-size:11.5px;color:#5c402c;line-height:1.45;margin-top:2px;">骑手「' + esc(info.courierName) + '」已将「' + esc(info.itemSummary) + '」妥投至 ' + esc(info.charName) + '，已存入 TA 的行囊</div>' +
        '</div>' +
        '<button type="button" id="t12-banner-close" style="border:1px solid rgba(143,96,56,0.3);background:#fffdf8;color:#6e4b30;border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer;flex-shrink:0;">知道了</button>' +
      '</div>';

    document.body.appendChild(wrap);
    var closeFn = function () { if (wrap.parentNode) wrap.remove(); };
    wrap.querySelector("#t12-banner-close").addEventListener("click", closeFn);
    setTimeout(closeFn, 6500);
  }

  // ==================== 5. 送达核心闭环：横幅 + 私聊卡片 + 灰字 + 角色背包 ====================

  async function completeCharacterOrderWithoutUserBackpack(order) {
    var store = global.deliveryOrderStore;
    if (!store || !order || !order.id) return;
    try {
      // 直接通过 getAll + saveAll 更新为 completed，绝不调用 completeOrder 以免误入玩家自己背包
      if (typeof store.getAll === "function" && typeof store.saveAll === "function") {
        var orders = await store.getAll();
        if (Array.isArray(orders)) {
          var target = orders.find(function (o) { return o && String(o.id) === String(order.id); });
          if (target && target.status !== "completed") {
            target.status = "completed";
            target.completedTime = Date.now();
            await store.saveAll(orders);
          }
        }
      } else if (typeof store.updateOrder === "function") {
        await store.updateOrder(Object.assign({}, order, { status: "completed", completedTime: Date.now() }));
      }
    } catch (_) {}
  }

  async function dispatchDeliveredOrder(order) {
    if (!order || order.recipientType !== "character") return { ok: false, skipped: true };
    var orderId = String(order.id || "");
    if (!orderId) return { ok: false, skipped: true };
    if (inFlightOrders[orderId] || (await isOrderDispatched(orderId))) {
      return { ok: true, alreadyDispatched: true };
    }
    inFlightOrders[orderId] = true;

    try {
      var charId = order.recipientCharId;
      var charName = String(order.recipientCharName || "名士").trim();
      var address = String(order.recipientAddress || order.userAddress || (charName + "府邸")).trim();
      var note = String(order.recipientNote || "").trim();
      var courierName = (order.courier && order.courier.name) ? String(order.courier.name) : "太疾驰快马骑手";
      var merchantName = String(order.merchantName || "太疾驰坊市").trim();
      var rawItems = Array.isArray(order.items) ? order.items : [];
      var itemNames = rawItems.map(function (it) { return String((it && (it.name || it.itemName)) || it || "").trim(); }).filter(Boolean);
      var itemSummary = itemNames.length > 1 ? (itemNames[0] + " 等 " + itemNames.length + " 件") : (itemNames[0] || "太疾驰好物");

      var now = new Date();
      var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");

      // 1. 写入幂等锁并完成订单（绝不误入玩家自己背包）
      await markOrderDispatched(orderId, { charId: charId });
      await completeCharacterOrderWithoutUserBackpack(order);

      // 2. 弹出全屏顶部送达横幅
      showDeliveryBanner({
        address: address,
        courierName: courierName,
        itemSummary: itemSummary,
        charName: charName
      });

      // 3. 构造私聊专属「太疾驰专送签收卡片」消息并持久化 + 实时推送
      var cardMsg = {
        id: Date.now() + Math.floor(Math.random() * 500),
        type: "t12_delivery_card",
        isMe: true,
        text: "【太疾驰专送已达】「" + itemSummary + "」已送抵「" + address + "」，" + charName + " 已签收",
        time: timeStr,
        timestamp: Date.now(),
        content: {
          orderId: orderId,
          merchantName: merchantName,
          items: itemNames,
          itemSummary: itemSummary,
          recipientCharName: charName,
          recipientAddress: address,
          courierName: courierName,
          note: note,
          totalPriceStr: String(order.totalPriceStr || ""),
          deliveredTime: timeStr
        }
      };

      if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
        await global.chatHistoryStore.saveMessage(charId, cardMsg);
      }

      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        try {
          // 实时追加进当前已打开的私聊窗口（复用原生监听）
          global.dispatchEvent(new global.CustomEvent("calendarProactiveMessage", {
            detail: { chatId: charId, message: cardMsg }
          }));
          // 插入居中灰字签收回执
          global.dispatchEvent(new global.CustomEvent("insertCenterMessage", {
            detail: {
              chatId: charId,
              text: "太疾驰骑手已将「" + itemSummary + "」送抵「" + address + "」，" + charName + " 已签收并收入行囊"
            }
          }));
          global.dispatchEvent(new global.CustomEvent("milvus-chat-updated", { detail: { chatId: charId } }));
          global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { chatId: charId } }));
          global.dispatchEvent(new global.CustomEvent("reloadChats"));
        } catch (_) {}
      }

      // 4. 逐件放入角色当天随身背包（翻包 100% 必现）
      if (global.CharBagPeekEngine && typeof global.CharBagPeekEngine.recordTodayGift === "function") {
        for (var i = 0; i < itemNames.length; i++) {
          await global.CharBagPeekEngine.recordTodayGift(charId, {
            itemId: "t12_" + orderId + "_" + i,
            name: itemNames[i],
            merchant: merchantName + "（太疾驰专送）",
            blessing: note || ("太疾驰送抵「" + address + "」")
          });
        }
      }

      return { ok: true, orderId: orderId, itemSummary: itemSummary, charName: charName };
    } finally {
      delete inFlightOrders[orderId];
    }
  }

  // ==================== 6. 全局后台送达巡检器 ====================

  async function scanPendingCharacterOrders() {
    var store = global.deliveryOrderStore;
    if (!store || typeof store.getAll !== "function") return;
    try {
      if (typeof store.checkAutoDelivery === "function") {
        await store.checkAutoDelivery();
      }
      var all = await store.getAll();
      if (!Array.isArray(all) || !all.length) return;
      var now = Date.now();
      for (var i = 0; i < all.length; i++) {
        var o = all[i];
        if (!o || o.recipientType !== "character") continue;
        var eta = o.estimatedDeliveryTime || o.estimatedArrivalTime || 0;
        var arrived = o.status === "delivered" || (o.status === "delivering" && eta > 0 && now >= eta);
        if (arrived) {
          await dispatchDeliveredOrder(o);
        }
      }
    } catch (_) {}
  }

  var _watcherTimer = null;
  function startBackgroundWatcher() {
    if (_watcherTimer || typeof setInterval === "undefined") return;
    _watcherTimer = setInterval(function () {
      scanPendingCharacterOrders();
    }, 3000);
  }
  if (typeof window !== "undefined") {
    startBackgroundWatcher();
  }

  // ==================== 7. React 组件：收银台收货人选择器 & 私聊专送卡片 ====================

  function RecipientSelector(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    var modePair = useState(activeDraft.mode);
    var mode = modePair[0], setMode = modePair[1];
    var charsPair = useState([]);
    var chars = charsPair[0], setChars = charsPair[1];
    var selIdPair = useState(activeDraft.charId !== null ? String(activeDraft.charId) : "");
    var selId = selIdPair[0], setSelId = selIdPair[1];
    var addrPair = useState(activeDraft.address);
    var addr = addrPair[0], setAddr = addrPair[1];
    var notePair = useState(activeDraft.note);
    var note = notePair[0], setNote = notePair[1];

    useEffect(function () {
      var alive = true;
      (async function () {
        var list = await listAvailableCharacters();
        if (!alive) return;
        setChars(list);
        if (list.length > 0 && !selId) {
          var first = list[0];
          setSelId(String(first.id));
          var savedAddr = await getSavedAddress(first.id);
          if (!alive) return;
          var nextAddr = savedAddr || (first.name + "府邸门房");
          setAddr(nextAddr);
          setDraft({ charId: first.id, charName: first.name, address: nextAddr });
        }
      })();
      return function () { alive = false; };
    }, []);

    var onSwitchMode = function (nextMode) {
      setMode(nextMode);
      if (nextMode === "character") {
        var ch = chars.find(function (c) { return String(c.id) === String(selId); }) || chars[0];
        setDraft({
          mode: "character",
          charId: ch ? ch.id : null,
          charName: ch ? ch.name : "",
          address: addr || (ch ? (ch.name + "府邸门房") : ""),
          note: note
        });
      } else {
        setDraft({ mode: "self" });
      }
    };

    var onSelectChar = async function (val) {
      setSelId(val);
      var ch = chars.find(function (c) { return String(c.id) === String(val); });
      if (!ch) return;
      var saved = await getSavedAddress(ch.id);
      var nextAddr = saved || (ch.name + "府邸门房");
      setAddr(nextAddr);
      setDraft({ mode: "character", charId: ch.id, charName: ch.name, address: nextAddr, note: note });
    };

    return h(
      "div",
      {
        style: {
          background: "#fffdf9",
          border: "1px solid #EAE2D3",
          borderRadius: "16px",
          padding: "12px 14px",
          marginBottom: "14px",
          fontFamily: "'Noto Serif SC', 'Songti SC', sans-serif"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: mode === "character" ? "10px" : "0" } },
        h("span", { style: { fontSize: "13px", fontWeight: 700, color: "#5A4A3A" } }, "收货方式"),
        h(
          "div",
          { style: { display: "flex", gap: "6px" } },
          h(
            "button",
            {
              type: "button",
              onClick: function () { onSwitchMode("self"); },
              style: {
                padding: "4px 11px",
                borderRadius: "999px",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer",
                border: "1px solid " + (mode === "self" ? "#8FA99D" : "#DDD4C4"),
                background: mode === "self" ? "#8FA99D" : "#FAF7F2",
                color: mode === "self" ? "#FFFFFF" : "#7A6A58"
              }
            },
            "送给自己"
          ),
          h(
            "button",
            {
              type: "button",
              onClick: function () { onSwitchMode("character"); },
              style: {
                padding: "4px 11px",
                borderRadius: "999px",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer",
                border: "1px solid " + (mode === "character" ? "#D6724B" : "#DDD4C4"),
                background: mode === "character" ? "#D6724B" : "#FAF7F2",
                color: mode === "character" ? "#FFFFFF" : "#7A6A58"
              }
            },
            "送给传讯名士"
          )
        )
      ),
      mode === "character" && h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "8px" } },
        chars.length === 0
          ? h("div", { style: { fontSize: "12px", color: "#9B7E68" } }, "暂无已添加的传讯名士，请先在传讯中添加角色。")
          : h(
              React.Fragment,
              null,
              h(
                "select",
                {
                  value: selId,
                  onChange: function (e) { onSelectChar(e.target.value); },
                  style: {
                    width: "100%",
                    padding: "7px 10px",
                    borderRadius: "10px",
                    border: "1px solid #DFD5C5",
                    background: "#FAF7F2",
                    color: "#3F2B1D",
                    fontSize: "12.5px"
                  }
                },
                chars.map(function (c) {
                  return h("option", { key: String(c.id), value: String(c.id) }, "收货名士：" + c.name);
                })
              ),
              h("input", {
                type: "text",
                value: addr,
                maxLength: 48,
                placeholder: "填写收货地址（如：广陵绣衣楼西厢）",
                onChange: function (e) { setAddr(e.target.value); setDraft({ address: e.target.value }); },
                style: {
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "7px 10px",
                  borderRadius: "10px",
                  border: "1px solid #DFD5C5",
                  background: "#FFFFFF",
                  color: "#3F2B1D",
                  fontSize: "12.5px"
                }
              }),
              h(
                "div",
                { style: { display: "flex", flexWrap: "wrap", gap: "5px" } },
                PRESET_ADDRESSES.map(function (pa) {
                  return h(
                    "button",
                    {
                      key: pa,
                      type: "button",
                      onClick: function () { setAddr(pa); setDraft({ address: pa }); },
                      style: {
                        fontSize: "10.5px",
                        padding: "2px 8px",
                        borderRadius: "999px",
                        border: "1px solid #E3D7C5",
                        background: addr === pa ? "#FFF1E6" : "#FAF7F2",
                        color: addr === pa ? "#C4552D" : "#7D6A58",
                        cursor: "pointer"
                      }
                    },
                    pa
                  );
                })
              ),
              h("input", {
                type: "text",
                value: note,
                maxLength: 60,
                placeholder: "快递附言（可选，如：趁热吃，莫凉了）",
                onChange: function (e) { setNote(e.target.value); setDraft({ note: e.target.value }); },
                style: {
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "7px 10px",
                  borderRadius: "10px",
                  border: "1px solid #DFD5C5",
                  background: "#FFFFFF",
                  color: "#3F2B1D",
                  fontSize: "12px"
                }
              }),
              h("div", { style: { fontSize: "11px", color: "#A46B48" } }, "骑手送达后将弹全屏横幅、向对方私聊发签收卡，并自动收入 TA 的今日行囊。")
            )
      )
    );
  }

  function renderChatDeliveryCard(msg) {
    var React = global.React;
    if (!React || !msg) return null;
    var h = React.createElement;
    var c = (msg.content && typeof msg.content === "object") ? msg.content : {};
    var items = Array.isArray(c.items) && c.items.length ? c.items : [c.itemSummary || "太疾驰好物"];

    return h(
      "div",
      {
        style: {
          width: "248px",
          background: "linear-gradient(165deg, #FFFBF3 0%, #F7EBDA 100%)",
          border: "1.5px solid rgba(184, 72, 54, 0.36)",
          borderRadius: "16px",
          overflow: "hidden",
          boxShadow: "0 4px 14px rgba(68, 36, 18, 0.12)",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif",
          color: "#3E2618"
        }
      },
      h(
        "div",
        {
          style: {
            background: "linear-gradient(135deg, #C44A3A 0%, #9A3024 100%)",
            color: "#FFF8EE",
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12px",
            fontWeight: 700
          }
        },
        h("span", null, "太疾驰 · 专送签收单"),
        h("span", { style: { fontSize: "10.5px", padding: "1px 7px", borderRadius: "999px", background: "rgba(255,255,255,0.22)" } }, "已妥投")
      ),
      h(
        "div",
        { style: { padding: "10px 12px" } },
        h("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3D2415", marginBottom: "5px" } }, items.join("、")),
        h("div", { style: { fontSize: "11.5px", color: "#7B5B42", lineHeight: 1.55 } }, "商户：" + (c.merchantName || "太疾驰坊市")),
        h("div", { style: { fontSize: "11.5px", color: "#7B5B42", lineHeight: 1.55 } }, "送抵：" + (c.recipientAddress || "对方府邸")),
        h("div", { style: { fontSize: "11.5px", color: "#7B5B42", lineHeight: 1.55 } }, "骑手：" + (c.courierName || "太疾驰快马骑手")),
        c.note && h(
          "div",
          {
            style: {
              marginTop: "7px",
              padding: "6px 8px",
              borderRadius: "8px",
              background: "rgba(255,255,255,0.78)",
              border: "1px dashed rgba(184,72,54,0.3)",
              fontSize: "11.5px",
              color: "#5C3D28",
              fontStyle: "italic"
            }
          },
          "「" + c.note + "」"
        ),
        h(
          "div",
          {
            style: {
              marginTop: "8px",
              paddingTop: "6px",
              borderTop: "1px solid rgba(143,96,56,0.16)",
              fontSize: "10.5px",
              color: "#9E4636",
              textAlign: "right"
            }
          },
          "已收入 " + (c.recipientCharName || "对方") + " 今日行囊（翻包可查）"
        )
      )
    );
  }

  return {
    version: "1.0.0",
    DB_NAME: DB_NAME,
    PRESET_ADDRESSES: PRESET_ADDRESSES,
    setDraft: setDraft,
    getDraft: getDraft,
    enrichNewOrder: enrichNewOrder,
    dispatchDeliveredOrder: dispatchDeliveredOrder,
    scanPendingCharacterOrders: scanPendingCharacterOrders,
    showDeliveryBanner: showDeliveryBanner,
    RecipientSelector: RecipientSelector,
    renderChatDeliveryCard: renderChatDeliveryCard
  };
});

