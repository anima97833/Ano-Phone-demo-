/**
 * Milvus/han_workshop_perfume_bridge.js (v1.0)
 * 「东汉工坊 · 东汉调香台（嫁接 lokilily/tiaoxiang MIT）」独立宿主桥接引擎（零 Emoji）
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 *  1. 通过 window.HanWorkshopApp.registerWorkshop("perfume", ...) 热插拔入驻，极简埋点
 *  2. 独立 IndexedDB（milvus_han_workshop_perfume_idb）全权接管存档，零 localStorage 存档占用
 *  3. 接管 writer 走 window.sendToLLM，可选陪调名士（6 维人设 + 记忆胶囊 CompanionMemoryEngine）
 *  4. 监听 sealed 事件：支持一键存入行囊（backpackStore.addItems）与转发传讯画框图（chatHistoryStore.saveMessage）
 *  5. 监听 sprayed / stage 事件：同步真实留香阶段到传讯「身上余香」低优先级氛围提示
 * 导出：window.HanWorkshopPerfumeBridge
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_PERFUME_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_PERFUME_BRIDGE_LOADED__ = true;

  var DB_NAME = "milvus_han_workshop_perfume_idb";
  var DB_VERSION = 1;
  var STORE_SAVE = "save_store";
  var SAVE_KEY = "tiaoxiang_save_v1";
  var ACTIVE_SCENT_KEY = "milvus_active_scent_v1";

  // ==========================================
  // 1. 独立 IndexedDB 存档层（带防坏档覆盖锁）
  // ==========================================
  var _dbPromise = null;
  var _saveLocked = false;

  function openDb() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前浏览器不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_SAVE)) {
          db.createObjectStore(STORE_SAVE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("调香台数据库打开失败")); };
    });
    return _dbPromise;
  }

  async function idbLoadSave() {
    try {
      var db = await openDb();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_SAVE, "readonly");
        var req = tx.objectStore(STORE_SAVE).get(SAVE_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (err) {
      _saveLocked = true;
      throw err;
    }
  }

  async function idbWriteSave(text) {
    if (_saveLocked) return;
    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_SAVE, "readwrite");
      tx.objectStore(STORE_SAVE).put(String(text || ""), SAVE_KEY);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  // ==========================================
  // 2. 传讯名士列表 & 记忆胶囊采集（严格使用新版记忆胶囊）
  // ==========================================
  async function listCharacters() {
    var list = [];
    var seen = {};
    var pushOne = function (c) {
      if (!c || c.isGroup) return;
      var id = c.id !== undefined ? c.id : c.chatId;
      if (id === undefined || id === null) return;
      var k = String(id);
      if (seen[k]) return;
      seen[k] = true;
      list.push({
        id: id,
        name: c.name || (c.profile && c.profile.name) || "名士",
        avatar: c.avatar || (c.profile && c.profile.avatar) || "",
        profile: c.profile || c
      });
    };
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) all.forEach(pushOne);
      }
    } catch (_) {}
    if (Array.isArray(global.__T8_LIVE_CHATS)) global.__T8_LIVE_CHATS.forEach(pushOne);
    try {
      var raw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(pushOne);
      }
    } catch (_) {}
    return list;
  }

  async function buildCompanionPersonaSnippet(charObj) {
    if (!charObj) return "";
    var p = charObj.profile || {};
    var parts = [
      "陪调名士：" + charObj.name,
      p.personality ? "性格：" + String(p.personality).slice(0, 120) : "",
      p.speechStyle ? "语风：" + String(p.speechStyle).slice(0, 100) : "",
      p.background ? "背景：" + String(p.background).slice(0, 140) : ""
    ].filter(Boolean);

    // 严格读取新版记忆胶囊 CompanionMemoryEngine
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (x) { return x && x.pinned; });
          var normal = caps.filter(function (x) { return x && !x.pinned; }).slice(0, 4);
          var picked = pinned.concat(normal).slice(0, 6).map(function (x) {
            return String(x.content || x.summary || x.text || "").trim();
          }).filter(Boolean);
          if (picked.length) {
            parts.push("共同记忆胶囊：" + picked.join("；").slice(0, 420));
          }
        }
      }
    } catch (_) {}

    return parts.join("\n");
  }

  function extractCleanJsonString(rawText) {
    var s = String(rawText || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    var first = s.indexOf("{");
    var last = s.lastIndexOf("}");
    if (first >= 0 && last > first) {
      s = s.slice(first, last + 1);
    }
    JSON.parse(s); // 校验合法 JSON
    return s;
  }

  function createPhoneWriter(getCompanionFn) {
    return async function (req) {
      if (typeof global.sendToLLM !== "function") {
        throw new Error("主应用 LLM 接口未就绪，自动使用内置香评");
      }
      var comp = typeof getCompanionFn === "function" ? getCompanionFn() : null;
      var sys = String((req && req.system) || "");
      if (comp) {
        var snippet = await buildCompanionPersonaSnippet(comp);
        if (snippet) {
          sys += "\n\n【陪调名士语风要求】\n请你以以下名士的口吻与审美撰写这瓶香的前中尾调香评，但必须严格遵守上方要求的纯 JSON 字段结构（不可增删字段，不可输出 JSON 以外的说明文字）：\n" + snippet;
        }
      }
      var messages = [
        { role: "system", content: sys },
        { role: "user", content: String((req && req.user) || "") }
      ];
      return await new Promise(function (resolve, reject) {
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          reject(new Error("香评生成超时"));
        }, 42000);
        try {
          global.sendToLLM(
            messages,
            { disableMCP: true, temperature: 0.78, top_p: 0.9 },
            function (replyText) {
              if (done) return;
              done = true;
              clearTimeout(timer);
              try {
                resolve(extractCleanJsonString(replyText));
              } catch (e) {
                reject(new Error("香评 JSON 解析失败"));
              }
            },
            function (err) {
              if (done) return;
              done = true;
              clearTimeout(timer);
              reject(err instanceof Error ? err : new Error(String(err || "模型调用失败")));
            }
          );
        } catch (err) {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(err);
          }
        }
      });
    };
  }

  // ==========================================
  // 3. 封瓶纪念卡绘制 + 存入行囊 + 转发传讯
  // ==========================================
  function renderBottleCardDataUrl(bottle, companionName) {
    try {
      var c = global.document.createElement("canvas");
      c.width = 520;
      c.height = 680;
      var ctx = c.getContext("2d");

      // 宣纸暖底
      var bg = ctx.createLinearGradient(0, 0, 0, 680);
      bg.addColorStop(0, "#FCF8F1");
      bg.addColorStop(1, "#F1E7D8");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 520, 680);

      // 细金框线
      ctx.strokeStyle = "rgba(140, 90, 60, 0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, 480, 640);

      // 标题
      ctx.fillStyle = "#8C5A3C";
      ctx.font = "600 16px 'Noto Serif SC', serif";
      ctx.textAlign = "center";
      ctx.fillText("东汉工坊 · 调香台封瓶纪念", 260, 64);

      // 简化复古玻璃香水瓶矢量绘制
      var topCol = (bottle && bottle.colors && bottle.colors[0]) || "#C98A5B";
      var botCol = (bottle && bottle.colors && bottle.colors[1]) || "#7A4B3A";
      // 瓶盖
      ctx.fillStyle = "#3E2F29";
      ctx.fillRect(232, 118, 56, 36);
      ctx.fillStyle = "#B89368";
      ctx.fillRect(240, 154, 40, 14);
      // 瓶身渐变液面
      var liq = ctx.createLinearGradient(0, 180, 0, 380);
      liq.addColorStop(0, topCol);
      liq.addColorStop(1, botCol);
      ctx.fillStyle = liq;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(176, 170, 168, 210, 26) : ctx.rect(176, 170, 168, 210);
      ctx.fill();
      ctx.strokeStyle = "rgba(62, 47, 41, 0.45)";
      ctx.lineWidth = 3;
      ctx.stroke();

      // 瓶贴
      ctx.fillStyle = "rgba(252, 248, 241, 0.92)";
      ctx.fillRect(202, 224, 116, 102);
      ctx.strokeStyle = "rgba(140, 90, 60, 0.4)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(206, 228, 108, 94);

      var bName = String((bottle && bottle.name) || "无名之香").slice(0, 14);
      ctx.fillStyle = "#2E2420";
      ctx.font = "700 18px 'Noto Serif SC', serif";
      ctx.fillText(bName, 260, 282);

      // 配方摘要
      ctx.fillStyle = "#3A2E28";
      ctx.font = "700 24px 'Noto Serif SC', serif";
      ctx.fillText("《" + bName + "》", 260, 434);

      var mats = [];
      if (bottle && bottle.rec && typeof bottle.rec === "object") {
        mats = Object.keys(bottle.rec).slice(0, 6);
      }
      ctx.fillStyle = "#6F5A4E";
      ctx.font = "400 15px 'Noto Sans SC', sans-serif";
      ctx.fillText(mats.length ? ("香方：" + mats.join(" · ")) : "独一无二手工调香", 260, 472);

      var noteLine = "";
      if (bottle && bottle.smell) {
        noteLine = [bottle.smell["前"], bottle.smell["中"], bottle.smell["尾"]].filter(Boolean).join(" / ");
      }
      if (noteLine) {
        ctx.fillStyle = "#52433B";
        ctx.font = "400 14px 'Noto Serif SC', serif";
        var chunks = noteLine.slice(0, 68).match(/.{1,22}/g) || [];
        chunks.forEach(function (line, idx) {
          ctx.fillText(line, 260, 514 + idx * 24);
        });
      }

      ctx.fillStyle = "#9A8476";
      ctx.font = "400 13px 'Noto Sans SC', sans-serif";
      ctx.fillText(companionName ? ("陪调名士：" + companionName) : "自调典藏 · 每瓶百喷", 260, 626);

      return c.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  async function saveBottleToBackpack(bottle, thumbUrl, companionName) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      throw new Error("未找到背包存储模块 backpackStore");
    }
    var bName = String((bottle && bottle.name) || "东汉调香");
    var mats = bottle && bottle.rec ? Object.keys(bottle.rec).join("、") : "";
    var item = {
      id: "perfume_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: "《" + bName + "》香水",
      category: "东汉工坊",
      desc: (mats ? "香方：" + mats + "。" : "") + (companionName ? "（与" + companionName + "共调）" : "（东汉调香台封瓶）"),
      icon: "bottle",
      image: thumbUrl || renderBottleCardDataUrl(bottle, companionName),
      from: companionName || "东汉调香台",
      createdAt: Date.now()
    };
    await global.backpackStore.addItems([item]);
    return item;
  }

  async function forwardBottleToChat(targetChar, bottle, thumbUrl, companionName) {
    if (!targetChar || targetChar.id === undefined) throw new Error("请选择要赠送的传讯名士");
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      throw new Error("未找到传讯消息库 chatHistoryStore");
    }
    var bName = String((bottle && bottle.name) || "自调香水");
    var cardUrl = thumbUrl || renderBottleCardDataUrl(bottle, companionName);
    var now = new Date();
    var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    var msg = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      text: "《" + bName + "》（东汉调香台封瓶纪念）",
      content: cardUrl,
      type: "image",
      isEmoji: false,
      isMe: true,
      time: timeStr,
      timestamp: Date.now()
    };
    // 保留 targetChar.id 原始类型，绝不强转字符串
    await global.chatHistoryStore.saveMessage(targetChar.id, msg);
    try {
      global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { chatId: targetChar.id } }));
      global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetChar.id } }));
    } catch (_) {}
    return msg;
  }

  // ==========================================
  // 4. 真实留香「身上余香」传讯微提示
  // ==========================================
  function updateActiveScent(bottle, stage, smellText) {
    try {
      if (!global.localStorage) return;
      if (!bottle || stage === null) {
        global.localStorage.removeItem(ACTIVE_SCENT_KEY);
        return;
      }
      var rec = {
        bottleName: String(bottle.name || "自调香水").slice(0, 30),
        stage: String(stage || "前调"),
        smell: String(smellText || (bottle.smell && (bottle.smell[stage] || bottle.smell["前"])) || "").slice(0, 80),
        updatedAt: Date.now(),
        expiresAt: Date.now() + 4 * 3600 * 1000 // 默认有效 4 小时，后续 stage=null 会提前清空
      };
      global.localStorage.setItem(ACTIVE_SCENT_KEY, JSON.stringify(rec));
    } catch (_) {}
  }

  function buildScentPromptBlock() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(ACTIVE_SCENT_KEY);
      if (!raw) return "";
      var rec = JSON.parse(raw);
      if (!rec || !rec.bottleName || Date.now() > Number(rec.expiresAt || 0)) return "";
      return "\n【身上余香（低优先级氛围感知，可自然顺带夸赞，勿生硬播报）】\n- 此刻对方身上正萦绕着《" + rec.bottleName + "》的" + rec.stage + (rec.smell ? "：" + rec.smell : "") + "。";
    } catch (_) {
      return "";
    }
  }

  // ==========================================
  // 5. 动态懒加载 ./tiaoxiang/embed.js
  // ==========================================
  var _embedPromise = null;
  function ensureTiaoXiangEmbed() {
    if (global.TiaoXiang && typeof global.TiaoXiang.mount === "function") {
      return Promise.resolve(global.TiaoXiang);
    }
    if (_embedPromise) return _embedPromise;
    _embedPromise = new Promise(function (resolve, reject) {
      var s = global.document.createElement("script");
      s.src = "./tiaoxiang/embed.js";
      s.async = true;
      s.onload = function () {
        if (global.TiaoXiang && typeof global.TiaoXiang.mount === "function") resolve(global.TiaoXiang);
        else reject(new Error("tiaoxiang/embed.js 加载完成但未注册 TiaoXiang"));
      };
      s.onerror = function () {
        _embedPromise = null;
        reject(new Error("无法加载 ./tiaoxiang/embed.js"));
      };
      global.document.head.appendChild(s);
    });
    return _embedPromise;
  }

  // ==========================================
  // 6. 东汉工坊全屏托管组件（零 Emoji）
  // ==========================================
  function PerfumeWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var onClose = (props && (props.onBack || props.onClose)) || function () {};

    var mountRef = React.useRef(null);
    var handleRef = React.useRef(null);
    var compRef = React.useRef(null);
    var lastThumbRef = React.useRef("");

    var _s1 = React.useState([]);
    var chars = _s1[0], setChars = _s1[1];
    var _s2 = React.useState("");
    var compId = _s2[0], setCompId = _s2[1];
    var _s3 = React.useState("shelf");
    var page = _s3[0], setPage = _s3[1];
    var _s4 = React.useState("");
    var errMsg = _s4[0], setErrMsg = _s4[1];
    var _s5 = React.useState(null);
    var sealedBottle = _s5[0], setSealedBottle = _s5[1];
    var _s6 = React.useState("");
    var toast = _s6[0], setToast = _s6[1];

    React.useEffect(function () {
      listCharacters().then(setChars).catch(function () {});
    }, []);

    React.useEffect(function () {
      compRef.current = chars.find(function (c) { return String(c.id) === String(compId); }) || null;
    }, [chars, compId]);

    React.useEffect(function () {
      var alive = true;
      setErrMsg("");
      if (global.location && global.location.protocol === "file:") {
        setErrMsg("检测到本地 file:// 协议：调香台同源 iframe 需在本地服务器（http://localhost）或线上 HTTPS 地址运行。");
        return;
      }

      ensureTiaoXiangEmbed().then(function (TX) {
        if (!alive || !mountRef.current) return;
        mountRef.current.innerHTML = "";
        return TX.mount(mountRef.current, {
          page: page,
          theme: "auto",
          seed: "demo",
          storage: {
            load: idbLoadSave,
            save: idbWriteSave
          },
          writer: createPhoneWriter(function () { return compRef.current; }),
          onEvent: function (ev) {
            if (!alive || !ev) return;
            if (ev.type === "close") {
              onClose();
            } else if (ev.type === "thumb" && ev.dataUrl) {
              lastThumbRef.current = ev.dataUrl;
            } else if (ev.type === "sealed" && ev.bottle) {
              setSealedBottle(ev.bottle);
              setToast("《" + (ev.bottle.name || "新香") + "》已封瓶，可存入行囊或送给传讯好友");
            } else if (ev.type === "sprayed" && ev.bottle) {
              updateActiveScent(ev.bottle, "前调", ev.bottle.smell && ev.bottle.smell["前"]);
              setToast("已喷上《" + (ev.bottle.name || "香水") + "》，传讯名士现在能闻到你的余香");
            } else if (ev.type === "stage") {
              updateActiveScent(ev.bottle, ev.stage, ev.smell);
            }
          }
        });
      }).then(function (mounted) {
        if (!alive) {
          if (mounted && mounted.destroy) mounted.destroy();
          return;
        }
        handleRef.current = mounted || null;
      }).catch(function (err) {
        if (alive) setErrMsg((err && err.message) || "调香台启动失败");
      });

      return function () {
        alive = false;
        if (handleRef.current && typeof handleRef.current.destroy === "function") {
          try { handleRef.current.destroy(); } catch (_) {}
          handleRef.current = null;
        }
      };
    }, [page]);

    var handleSaveBp = async function () {
      if (!sealedBottle) return;
      try {
        await saveBottleToBackpack(sealedBottle, lastThumbRef.current, compRef.current && compRef.current.name);
        setToast("已收入「我的背包 · 东汉工坊」");
      } catch (e) {
        setToast("存入失败：" + (e.message || e));
      }
    };

    var handleSendChat = async function () {
      if (!sealedBottle) return;
      var target = compRef.current || chars[0];
      if (!target) {
        setToast("暂无传讯好友，请先在顶部选一位名士");
        return;
      }
      try {
        await forwardBottleToChat(target, sealedBottle, lastThumbRef.current, compRef.current && compRef.current.name);
        setToast("已将《" + (sealedBottle.name || "香水") + "》纪念卡送给 " + target.name);
      } catch (e) {
        setToast("发送失败：" + (e.message || e));
      }
    };

    var navBtn = function (active) {
      return {
        padding: "4px 9px",
        borderRadius: "999px",
        border: active ? "1px solid #8C5A3C" : "1px solid rgba(140, 90, 60, 0.28)",
        background: active ? "#8C5A3C" : "rgba(255, 252, 247, 0.9)",
        color: active ? "#FFFDF9" : "#4A372D",
        fontSize: "11px",
        fontWeight: active ? 600 : 500,
        cursor: "pointer"
      };
    };

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99990,
          background: "#F7F1E7",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }
      },
      // 顶部极简宿主栏
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
            padding: "max(8px, env(safe-area-inset-top)) 10px 8px",
            background: "rgba(250, 245, 236, 0.96)",
            borderBottom: "1px solid rgba(140, 90, 60, 0.18)",
            flexShrink: 0,
            flexWrap: "wrap"
          }
        },
        h(
          "button",
          {
            type: "button",
            onClick: onClose,
            style: { border: "none", background: "transparent", color: "#8C5A3C", fontSize: "13px", fontWeight: 700, cursor: "pointer", padding: "2px 4px" }
          },
          "‹ 返回工坊"
        ),
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "5px" } },
          h(
            "select",
            {
              value: compId,
              onChange: function (e) { setCompId(e.target.value); },
              style: {
                border: "1px solid rgba(140, 90, 60, 0.3)",
                background: "#FFFDF9",
                color: "#3A2C25",
                borderRadius: "999px",
                padding: "3px 8px",
                fontSize: "11px",
                maxWidth: "126px"
              }
            },
            h("option", { value: "" }, "独立调香"),
            chars.map(function (c) {
              return h("option", { key: String(c.id), value: String(c.id) }, "陪调：" + c.name);
            })
          ),
          h("button", { type: "button", style: navBtn(page === "shelf"), onClick: function () { setPage("shelf"); } }, "香架"),
          h("button", { type: "button", style: navBtn(page === "make"), onClick: function () { setPage("make"); } }, "调香"),
          h("button", { type: "button", style: navBtn(page === "settings"), onClick: function () { setPage("settings"); } }, "设置")
        )
      ),
      errMsg
        ? h("div", { style: { padding: "24px 18px", fontSize: "13px", color: "#8C3A2B", lineHeight: 1.6 } }, errMsg)
        : h("div", { ref: mountRef, style: { flex: 1, minHeight: 0, position: "relative" } }),
      // 封瓶动作浮条
      sealedBottle && h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            padding: "8px 12px max(8px, env(safe-area-inset-bottom))",
            background: "rgba(252, 248, 241, 0.96)",
            borderTop: "1px solid rgba(140, 90, 60, 0.22)",
            fontSize: "12px",
            color: "#3A2C25",
            flexShrink: 0
          }
        },
        h("span", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "新封瓶：《" + (sealedBottle.name || "香水") + "》"),
        h(
          "div",
          { style: { display: "flex", gap: "6px", flexShrink: 0 } },
          h("button", { type: "button", style: navBtn(true), onClick: handleSaveBp }, "存入行囊"),
          h("button", { type: "button", style: navBtn(false), onClick: handleSendChat }, "送给传讯"),
          h("button", { type: "button", style: { border: "none", background: "transparent", color: "#8A776B", cursor: "pointer", fontSize: "14px" }, onClick: function () { setSealedBottle(null); } }, "×")
        )
      ),
      toast && h(
        "div",
        {
          onClick: function () { setToast(""); },
          style: {
            position: "fixed",
            left: "50%",
            bottom: sealedBottle ? "58px" : "22px",
            transform: "translateX(-50%)",
            zIndex: 99995,
            background: "rgba(42, 31, 26, 0.88)",
            color: "#FCF8F1",
            padding: "7px 14px",
            borderRadius: "999px",
            fontSize: "12px",
            maxWidth: "88vw",
            textAlign: "center",
            cursor: "pointer"
          }
        },
        toast
      )
    );
  }

  // 自动热插拔注册进「东汉工坊」
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("perfume", {
      title: "东汉调香台",
      subtitle: "315味料 · 留香",
      icon: "leaf",
      component: PerfumeWorkshopHostModal
    });
  }

  global.HanWorkshopPerfumeBridge = {
    version: "1.0.0",
    buildScentPromptBlock: buildScentPromptBlock,
    updateActiveScent: updateActiveScent,
    saveBottleToBackpack: saveBottleToBackpack,
    forwardBottleToChat: forwardBottleToChat
  };
})(typeof window !== "undefined" ? window : globalThis);
