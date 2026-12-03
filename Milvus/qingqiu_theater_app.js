/* ============================================================================
 * 青丘戏坊 · 独立模块化宿主桥接与全屏戏台壳层 (Milvus/qingqiu_theater_app.js)
 * ----------------------------------------------------------------------------
 * 架构规范：对齐 star_isle_app.js（独立宿主桥 + 全屏 iframe + 双向 postMessage）
 *  - 挂载时自动暂停主屏桌宠防移动端 WebGL 显存冲突，退出立即恢复
 *  - 只读读取 HomeDollPetStore 中已有 3D VRM 桌宠，支持 ArrayBuffer 零拷贝传输
 *  - 留影存入行囊（window.backpackStore.addItems）
 *  - 预留 customRpcHandlers 供 Phase 2（棉花娃娃齐舞）与 Phase 3（台下名士弹幕）热插拔扩展
 *  - 全程零 Emoji
 * ============================================================================ */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000253";
  var PAGE_SRC = encodeURI("./青丘戏坊.html") + "?v=" + PAGE_VERSION;

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) {}
  }

  var customRpcHandlers = {};
  function registerRpcHandler(type, fn) {
    if (type && typeof fn === "function") {
      customRpcHandlers[String(type)] = fn;
    }
  }

  async function listVrmPetsMeta() {
    var store = global.HomeDollPetStore;
    if (!store || typeof store.listAllPets !== "function") return [];
    var all = await store.listAllPets();
    if (!Array.isArray(all)) return [];
    return all
      .filter(function (p) {
        if (!p || !p.id) return false;
        if (p.type !== "glb") return false;
        var isVrm = Boolean((p.meta && p.meta.isVrm) || (p.files && p.files.isVrm) || /\.vrm$/i.test(p.name || ""));
        return isVrm;
      })
      .map(function (p) {
        return {
          id: String(p.id),
          name: String(p.name || "VRM 角色").trim(),
          sub: String(p.sub || "3D VRM 桌宠"),
          createdAt: Number(p.createdAt || 0)
        };
      })
      .sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  async function readVrmPetArrayBuffer(petId) {
    var store = global.HomeDollPetStore;
    if (!store) throw new Error("未检测到桌宠存储模块");
    var rec = null;
    if (typeof store.getPet === "function") {
      rec = await store.getPet(petId);
    }
    if (!rec && typeof store.listAllPets === "function") {
      var all = await store.listAllPets();
      if (Array.isArray(all)) {
        rec = all.find(function (p) { return p && String(p.id) === String(petId); }) || null;
      }
    }
    var blob = rec && rec.files && rec.files.glbBlob;
    if (!blob) throw new Error("未找到该 VRM 模型的二进制数据");
    if (blob instanceof ArrayBuffer) return blob.slice(0);
    if (typeof blob.arrayBuffer === "function") return await blob.arrayBuffer();
    return await new Response(blob).arrayBuffer();
  }

  async function savePhotoToBackpack(payload) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      throw new Error("未检测到行囊存储接口");
    }
    var item = {
      id: "qingqiu_photo_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: String((payload && payload.name) || "青丘戏坊留影").slice(0, 32),
      category: "青丘戏坊",
      desc: String((payload && payload.desc) || "青丘戏坊舞台留影纪念"),
      icon: "stage",
      image: String((payload && payload.image) || ""),
      from: "青丘戏坊",
      createdAt: Date.now()
    };
    await global.backpackStore.addItems([item]);
    return { saved: true, id: item.id };
  }

  function QingqiuTheaterAppPage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && props.onClose;
    var iframeRef = useRef(null);
    var _r = useState(false);
    var hostReady = _r[0], setHostReady = _r[1];

    function handleSafeClose() {
      try {
        if (iframeRef.current && iframeRef.current.contentWindow) {
          iframeRef.current.contentWindow.postMessage({ type: "QINGQIU_SHUTDOWN" }, "*");
        }
      } catch (_) {}
      if (typeof onClose === "function") onClose();
    }

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () {
        setDesktopPetPaused(false);
      };
    }, []);

    useEffect(function () {
      function onMessage(e) {
        if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
        var data = e.data;
        if (!data || typeof data !== "object" || typeof data.type !== "string") return;
        if (data.type.indexOf("QINGQIU_") !== 0) return;

        var reply = function (payload, transferList) {
          try {
            if (iframeRef.current && iframeRef.current.contentWindow) {
              var msg = Object.assign({ type: data.type + "_RES", reqId: data.reqId || "" }, payload || {});
              if (Array.isArray(transferList) && transferList.length > 0) {
                iframeRef.current.contentWindow.postMessage(msg, "*", transferList);
              } else {
                iframeRef.current.contentWindow.postMessage(msg, "*");
              }
            }
          } catch (_) {}
        };

        if (data.type === "QINGQIU_READY") {
          setHostReady(true);
          return;
        }
        if (data.type === "QINGQIU_CLOSE") {
          handleSafeClose();
          return;
        }
        if (data.type === "QINGQIU_LIST_VRM_PETS") {
          listVrmPetsMeta().then(
            function (pets) { reply({ ok: true, data: { pets: pets } }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "LIST_PETS_ERR" }); }
          );
          return;
        }
        if (data.type === "QINGQIU_GET_PET_BLOB") {
          var pid = data.payload && data.payload.petId;
          readVrmPetArrayBuffer(pid).then(
            function (buf) { reply({ ok: true, data: { buffer: buf } }, [buf]); },
            function (err) { reply({ ok: false, error: (err && err.message) || "READ_BLOB_ERR" }); }
          );
          return;
        }
        if (data.type === "QINGQIU_SAVE_BACKPACK") {
          savePhotoToBackpack(data.payload || {}).then(
            function (res) { reply({ ok: true, data: res }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "SAVE_BACKPACK_ERR" }); }
          );
          return;
        }
        if (customRpcHandlers[data.type]) {
          Promise.resolve(customRpcHandlers[data.type](data.payload || {})).then(
            function (res) { reply({ ok: true, data: res }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "CUSTOM_RPC_ERR" }); }
          );
        }
      }

      global.addEventListener("message", onMessage);
      return function () {
        global.removeEventListener("message", onMessage);
      };
    }, []);

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99988,
          backgroundColor: "#120406",
          display: "flex",
          flexDirection: "column"
        }
      },
      !hostReady &&
        h(
          "button",
          {
            type: "button",
            onClick: handleSafeClose,
            style: {
              position: "absolute",
              top: "max(12px, env(safe-area-inset-top, 12px))",
              left: "12px",
              zIndex: 5,
              padding: "6px 12px",
              borderRadius: "999px",
              border: "1px solid rgba(245, 205, 158, 0.4)",
              background: "rgba(38, 10, 14, 0.85)",
              color: "#F8E5D2",
              fontSize: "12px",
              cursor: "pointer"
            }
          },
          "返回主屏"
        ),
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "青丘戏坊",
        allow: "autoplay",
        style: {
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          backgroundColor: "#120406"
        }
      })
    );
  }

  global.QingqiuTheaterAppPage = QingqiuTheaterAppPage;
  global.QingqiuTheaterApp = {
    registerRpcHandler: registerRpcHandler,
    listVrmPetsMeta: listVrmPetsMeta
  };
})(typeof window !== "undefined" ? window : globalThis);
