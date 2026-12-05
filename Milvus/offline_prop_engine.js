/**
 * Milvus/offline_prop_engine.js
 * 「传讯 · 线下模式 `#` 真实背包递物 / 展示系统」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心逻辑与 UI 100% 独立封装，Milvus/app.min.js 仅做极轻单行委托埋点；全程零 Emoji
 * 2. 仅在线下私聊模式（plotMode === "offline" && !isGroupChat）生效，支持句中任意位置键入 `#` 或 `＃` 唤起真实背包
 * 3. 两阶段提交防误扣：选中仅暂存，真正发送时校验文本中保留的 `[展示:xxx]` / `[递赠:xxx]` 才执行扣除与入账
 * 4. 递赠自动联动 CharBagPeekEngine.onUserSentGift（角色回复收下显示灰字，且 100% 进入对方当日翻包）
 * 5. AI 上下文真实实物档案注入（默认纯文本稳妥直通，支持一键开启多模态实物识图）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.OfflinePropEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  // 每个会话的待发送暂存实物表（两阶段提交，防止用户反悔删字误扣背包）
  var pendingByChat = {};
  var visionOptIn = false;

  function getChatKey(chatId) {
    return String(chatId !== undefined && chatId !== null ? chatId : "_default");
  }

  // ==================== 1. 句中 `#` / `＃` 触发解析器 ====================

  function matchHashTrigger(text, cursorPos) {
    var s = String(text || "");
    var end = typeof cursorPos === "number" && cursorPos >= 0 && cursorPos <= s.length ? cursorPos : s.length;
    var before = s.slice(0, end);
    var m = before.match(/(?:^|[\s（(「【，,。；;：:])([#＃])([^\s#＃\]】）)]{0,16})$/);
    if (!m) return { open: false, query: "", startIdx: -1, endIdx: -1 };
    var hashPos = before.lastIndexOf(m[1]);
    return {
      open: true,
      query: m[2] || "",
      startIdx: hashPos,
      endIdx: end
    };
  }

  function buildToken(action, itemName) {
    var prefix = action === "give" ? "递赠" : "展示";
    return "[" + prefix + ":" + String(itemName || "物件").trim().slice(0, 22) + "]";
  }

  var WORKSHOP_PREFIXES = [
    "cake_", "drink_", "perfume_", "tanghulu_", "snowman_", "sachet_", "skewer_",
    "bead_", "fan_", "jewelry_", "kite_", "lantern_", "umbrella_", "tassel_",
    "scabbard_", "box_", "doll_", "porcelain_", "soul3d_"
  ];

  function resolveItemName(it) {
    if (!it || typeof it !== "object") return "";
    return String(it.name || it.title || it.item || "").trim();
  }

  function resolveItemImage(it) {
    if (!it || typeof it !== "object") return "";
    if (global.BackpackVisualEngine && typeof global.BackpackVisualEngine.getItemImage === "function") {
      try {
        var img = global.BackpackVisualEngine.getItemImage(it);
        if (img) return img;
      } catch (_) {}
    }
    var cands = [it.image, it.posterDataUrl, it.spriteDataUrl, it.img, it.cover, it.imageUrl, it.thumbnail];
    for (var i = 0; i < cands.length; i++) {
      if (typeof cands[i] === "string" && cands[i].trim().length >= 6) return cands[i].trim();
    }
    return "";
  }

  function classifyItem(it) {
    if (!it || typeof it !== "object") return "goods";
    var cat = String(it.category || "");
    var id = String(it.id || "").toLowerCase();
    if (cat.indexOf("东汉工坊") >= 0 || cat.indexOf("工坊") >= 0) return "workshop";
    for (var i = 0; i < WORKSHOP_PREFIXES.length; i++) {
      if (id.indexOf(WORKSHOP_PREFIXES[i]) === 0) return "workshop";
    }
    if (it.type === "food") return "food";
    if (it.type === "ticket") return "ticket";
    if (it.type === "shopping" || it.type === "secondhand") return "goods";
    return "goods";
  }

  function isTaijichiItem(it) {
    if (!it || typeof it !== "object") return false;
    if (classifyItem(it) === "workshop") return false;
    var t = String(it.type || "").toLowerCase();
    if (t === "food" || t === "shopping" || t === "secondhand" || t === "ticket") return true;
    var id = String(it.id || "");
    if (id.indexOf("item_") === 0) return true;
    return false;
  }

  function sortAndFilterItems(items, category, query) {
    var list = Array.isArray(items) ? items.slice() : [];
    // 按获得时间倒序，最新在太疾驰收货或工坊手作的物件排在最前
    list.sort(function (a, b) {
      var ta = Number((a && (a.acquiredAt || a.createdAt)) || 0);
      var tb = Number((b && (b.acquiredAt || b.createdAt)) || 0);
      return tb - ta;
    });
    var q = String(query || "").trim().toLowerCase();
    var cat = String(category || "all");
    return list.filter(function (it) {
      var nm = resolveItemName(it);
      if (!nm) return false;
      if (cat === "taijichi") {
        if (!isTaijichiItem(it)) return false;
      } else if (cat !== "all") {
        if (classifyItem(it) !== cat) return false;
      }
      if (!q) return true;
      var hay = (
        nm + " " +
        String(it.merchant || it.shop || it.from || "") + " " +
        String(it.type || it.category || "") + " " +
        String(it.description || it.desc || "")
      ).toLowerCase();
      return hay.indexOf(q) >= 0;
    }).slice(0, 120);
  }

  function stageProp(chatId, item, action) {
    var cleanName = resolveItemName(item);
    if (!item || !cleanName) return "";
    var key = getChatKey(chatId);
    if (!pendingByChat[key]) pendingByChat[key] = [];
    var token = buildToken(action, cleanName);
    // 去重替换同 token 暂存
    pendingByChat[key] = pendingByChat[key].filter(function (x) { return x.token !== token; });
    pendingByChat[key].push({
      token: token,
      action: action === "give" ? "give" : "show",
      attachVision: Boolean(visionOptIn),
      item: {
        id: item.id !== undefined ? item.id : "",
        name: cleanName.slice(0, 26),
        merchant: String(item.merchant || item.shop || item.from || "随身行囊").trim().slice(0, 24),
        type: String(item.type || item.category || "随身物件").trim().slice(0, 16),
        description: String(item.description || item.desc || "").trim().slice(0, 140),
        image: resolveItemImage(item)
      }
    });
    if (pendingByChat[key].length > 6) pendingByChat[key] = pendingByChat[key].slice(-6);
    return token;
  }

  function compressThumb(dataUrl, maxSide) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") {
        resolve(dataUrl || "");
        return;
      }
      var img = new Image();
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var limit = maxSide || 240;
          var w = img.naturalWidth || img.width || 240;
          var h = img.naturalHeight || img.height || 240;
          if (w > limit || h > limit) {
            var r = Math.min(limit / w, limit / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", 0.78) || dataUrl);
        } catch (_) { resolve(dataUrl); }
      };
      img.src = dataUrl;
    });
  }

  // ==================== 2. 发送期两阶段提交（扣除背包 + 联动翻包） ====================

  async function attachPropsToMessage(chatData, userMsg) {
    if (!chatData || !userMsg || typeof userMsg.text !== "string") return [];
    var key = getChatKey(chatData.id);
    var staged = pendingByChat[key];
    pendingByChat[key] = [];
    if (!Array.isArray(staged) || !staged.length) return [];

    var confirmed = [];
    for (var i = 0; i < staged.length; i++) {
      var entry = staged[i];
      if (!entry || !entry.token) continue;
      // 仅当最终发送文本里确实保留了该标记，才提交（反悔删字零误扣！）
      if (userMsg.text.indexOf(entry.token) < 0) continue;
      if (confirmed.length >= 3) break;

      var it = entry.item;
      var thumb = it.image ? await compressThumb(it.image, 240) : "";

      if (entry.action === "give") {
        // 1. 从「我的背包」真实扣除
        if (global.backpackStore && typeof global.backpackStore.removeItem === "function" && it.id) {
          try { await global.backpackStore.removeItem(it.id); } catch (_) {}
        }
        // 2. 联动翻包当日赠礼账本 + 对方回复收下居中灰字
        if (global.CharBagPeekEngine && typeof global.CharBagPeekEngine.onUserSentGift === "function") {
          try {
            global.CharBagPeekEngine.onUserSentGift(chatData, {
              id: userMsg.id || Date.now(),
              type: "gift_card",
              isMe: true,
              text: "【心意佳礼】赠送了【" + it.name + "】",
              content: {
                itemId: it.id,
                itemName: it.name,
                merchant: it.merchant,
                blessing: userMsg.text.slice(0, 48)
              }
            });
          } catch (_) {}
        }
      }

      confirmed.push({
        id: it.id,
        name: it.name,
        merchant: it.merchant,
        type: it.type,
        description: it.description,
        action: entry.action,
        thumb: thumb,
        attachVision: Boolean(entry.attachVision && thumb)
      });
    }

    if (confirmed.length > 0) {
      userMsg.offlineProps = confirmed;
    }
    return confirmed;
  }

  // ==================== 3. AI 上下文真实实物档案注入 ====================

  function buildPropsContextBlock(propsList) {
    if (!Array.isArray(propsList) || !propsList.length) return "";
    var lines = ["\n\n【线下真实实物档案（以下为对方此刻亲手从随身背包取出的真实物件，请务必依据真实描述自然回应，不要忽略也不要篡改物品属性）】"];
    for (var i = 0; i < propsList.length; i++) {
      var p = propsList[i];
      var actLabel = p.action === "give" ? "亲手递赠给你（将归入你的随身行囊）" : "拿出来给你细看展示（仍归对方保留）";
      lines.push(
        (i + 1) + ". 《" + p.name + "》 | 行为：" + actLabel +
        (p.merchant ? " | 来源：" + p.merchant : "") +
        (p.type ? " | 类别：" + p.type : "") +
        (p.description ? " | 实物详情：" + p.description : "")
      );
    }
    return lines.join("\n");
  }

  function enrichApiMessages(apiMessages, currentHistory) {
    if (!Array.isArray(apiMessages) || !apiMessages.length || !Array.isArray(currentHistory) || !currentHistory.length) {
      return apiMessages;
    }
    // 查找最近一条带 offlineProps 的用户消息（限定在最近 2 条以内）
    var targetProps = null;
    for (var i = currentHistory.length - 1; i >= Math.max(0, currentHistory.length - 2); i--) {
      var m = currentHistory[i];
      if (m && m.isMe && Array.isArray(m.offlineProps) && m.offlineProps.length > 0) {
        targetProps = m.offlineProps;
        break;
      }
    }
    if (!targetProps) return apiMessages;

    var block = buildPropsContextBlock(targetProps);
    var visionThumbs = targetProps.filter(function (p) { return p.attachVision && p.thumb; }).map(function (p) { return p.thumb; });

    for (var j = apiMessages.length - 1; j >= 0; j--) {
      if (apiMessages[j] && apiMessages[j].role === "user") {
        var c = apiMessages[j].content;
        if (typeof c === "string") {
          if (c.indexOf("【线下真实实物档案") < 0) {
            if (visionThumbs.length > 0) {
              var parts = [{ type: "text", text: c + block }];
              visionThumbs.slice(0, 2).forEach(function (url) {
                parts.push({ type: "image_url", image_url: { url: url } });
              });
              apiMessages[j] = { role: "user", content: parts };
            } else {
              apiMessages[j] = { role: "user", content: c + block };
            }
          }
        } else if (Array.isArray(c)) {
          var hasBlock = c.some(function (x) { return x && x.type === "text" && String(x.text || "").indexOf("【线下真实实物档案") >= 0; });
          if (!hasBlock) {
            var nextArr = c.slice();
            nextArr.push({ type: "text", text: block });
            visionThumbs.slice(0, 2).forEach(function (url) {
              nextArr.push({ type: "image_url", image_url: { url: url } });
            });
            apiMessages[j] = { role: "user", content: nextArr };
          }
        }
        break;
      }
    }
    return apiMessages;
  }

  // ==================== 4. 实物证物卡点击细赏弹窗（零 Emoji） ====================

  function openPropLightbox(prop) {
    if (typeof document === "undefined" || !prop) return;
    var old = document.getElementById("offline-prop-lightbox");
    if (old) old.remove();
    var mask = document.createElement("div");
    mask.id = "offline-prop-lightbox";
    mask.style.cssText = "position:fixed;inset:0;z-index:99988;background:rgba(20,14,10,0.68);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:'Noto Serif SC','Songti SC',serif;";
    var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
    var actBadge = prop.action === "give"
      ? '<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:#b83b32;color:#fff8f0;">亲手递赠</span>'
      : '<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:#4d6580;color:#fff8f0;">拿出展示</span>';
    mask.innerHTML =
      '<div style="width:min(90vw,360px);background:#fcf7ee;border:1.5px solid rgba(143,96,56,0.36);border-radius:18px;padding:16px;color:#3c2518;box-shadow:0 18px 46px rgba(0,0,0,0.42);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
          '<div style="font-size:15px;font-weight:700;">' + esc(prop.name) + '</div>' + actBadge +
        '</div>' +
        (prop.thumb ? '<div style="text-align:center;margin-bottom:10px;"><img src="' + esc(prop.thumb) + '" style="max-width:100%;max-height:220px;border-radius:12px;border:1px solid rgba(143,96,56,0.22);"/></div>' : "") +
        '<div style="font-size:12px;color:#82644d;margin-bottom:6px;">来源：' + esc(prop.merchant || "我的背包") + (prop.type ? (" · " + esc(prop.type)) : "") + '</div>' +
        (prop.description ? '<div style="font-size:12.5px;line-height:1.6;color:#4a2f1e;background:rgba(143,96,56,0.08);border-radius:10px;padding:8px 10px;">' + esc(prop.description) + '</div>' : "") +
        '<div style="text-align:right;margin-top:12px;"><button type="button" id="opl-close" style="border:1px solid rgba(143,96,56,0.34);background:#fffaf2;color:#5c3d28;border-radius:999px;padding:5px 14px;font-size:12px;cursor:pointer;">收起</button></div>' +
      '</div>';
    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    mask.querySelector("#opl-close").addEventListener("click", function () { mask.remove(); });
  }

  // ==================== 5. React 悬浮背包选择面板 & 证物卡渲染 ====================

  function PickerPanel(props) {
    var React = global.React;
    if (!React || !props || !props.open) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    var itemsPair = useState([]);
    var items = itemsPair[0], setItems = itemsPair[1];
    var actPair = useState("give");
    var action = actPair[0], setAction = actPair[1];
    var visPair = useState(visionOptIn);
    var useVis = visPair[0], setUseVis = visPair[1];
    var catPair = useState("all");
    var category = catPair[0], setCategory = catPair[1];
    var pendOrdPair = useState([]);
    var pendingOrders = pendOrdPair[0], setPendingOrders = pendOrdPair[1];
    var claimingPair = useState(false);
    var claiming = claimingPair[0], setClaiming = claimingPair[1];

    function loadBagAndOrders(aliveRef) {
      return (async function () {
        try {
          if (global.deliveryOrderStore && typeof global.deliveryOrderStore.checkAutoDelivery === "function") {
            await global.deliveryOrderStore.checkAutoDelivery();
          }
          if (global.deliveryOrderStore && typeof global.deliveryOrderStore.getAll === "function") {
            var ords = await global.deliveryOrderStore.getAll();
            var selfDelivered = (Array.isArray(ords) ? ords : []).filter(function (o) {
              return o && o.status === "delivered" && o.recipientType !== "character";
            });
            if (!aliveRef || aliveRef.alive) setPendingOrders(selfDelivered);
          }
        } catch (_) {}
        try {
          if (global.backpackStore && typeof global.backpackStore.getAll === "function") {
            var all = await global.backpackStore.getAll();
            if ((!aliveRef || aliveRef.alive) && Array.isArray(all)) setItems(all);
          }
        } catch (_) {}
      })();
    }

    useEffect(function () {
      var aliveRef = { alive: true };
      loadBagAndOrders(aliveRef);
      return function () { aliveRef.alive = false; };
    }, [props.open]);

    var q = String(props.query || "").trim().toLowerCase();
    var filtered = sortAndFilterItems(items, category, q);
    var CAT_TABS = [
      { id: "all", label: "全部" },
      { id: "taijichi", label: "太疾驰" },
      { id: "workshop", label: "工坊" },
      { id: "food", label: "食饮" },
      { id: "goods", label: "杂货" },
      { id: "ticket", label: "票务" }
    ];

    async function handleClaimDelivered() {
      if (claiming || !pendingOrders.length || !global.deliveryOrderStore || typeof global.deliveryOrderStore.completeOrder !== "function") return;
      setClaiming(true);
      try {
        for (var i = 0; i < pendingOrders.length; i++) {
          await global.deliveryOrderStore.completeOrder(pendingOrders[i].id);
        }
        await loadBagAndOrders(null);
      } catch (_) {}
      setClaiming(false);
    }

    return h(
      "div",
      {
        style: {
          margin: "0 12px 6px",
          background: "rgba(252, 247, 238, 0.98)",
          backdropFilter: "blur(12px)",
          border: "1.5px solid rgba(143, 96, 56, 0.34)",
          borderRadius: "16px",
          boxShadow: "0 10px 28px rgba(38, 22, 10, 0.18)",
          padding: "10px 12px",
          maxHeight: "276px",
          display: "flex",
          flexDirection: "column",
          fontFamily: "'Noto Serif SC', 'Songti SC', serif"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "8px", flexWrap: "wrap" } },
        h(
          "div",
          { style: { display: "flex", gap: "6px" } },
          h(
            "button",
            {
              type: "button",
              onClick: function () { setAction("give"); },
              style: {
                border: "1px solid " + (action === "give" ? "#b83b32" : "rgba(143,96,56,0.28)"),
                background: action === "give" ? "#b83b32" : "#fffaf2",
                color: action === "give" ? "#fff8f0" : "#6b4c35",
                borderRadius: "999px",
                padding: "3px 10px",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer"
              }
            },
            "亲手递赠（扣背包）"
          ),
          h(
            "button",
            {
              type: "button",
              onClick: function () { setAction("show"); },
              style: {
                border: "1px solid " + (action === "show" ? "#4d6580" : "rgba(143,96,56,0.28)"),
                background: action === "show" ? "#4d6580" : "#fffaf2",
                color: action === "show" ? "#fff8f0" : "#6b4c35",
                borderRadius: "999px",
                padding: "3px 10px",
                fontSize: "11.5px",
                fontWeight: 700,
                cursor: "pointer"
              }
            },
            "拿出展示（不扣）"
          )
        ),
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px" } },
          h(
            "button",
            {
              type: "button",
              onClick: function () { visionOptIn = !useVis; setUseVis(visionOptIn); },
              style: {
                border: "1px solid rgba(143,96,56,0.28)",
                background: useVis ? "rgba(143,96,56,0.16)" : "transparent",
                color: "#6b4c35",
                borderRadius: "999px",
                padding: "2px 8px",
                fontSize: "10.5px",
                cursor: "pointer"
              }
            },
            useVis ? "实物识图：开" : "实物识图：关"
          ),
          h(
            "button",
            {
              type: "button",
              onClick: function () { props.onClose && props.onClose(); },
              style: { border: "none", background: "transparent", color: "#8a6b52", fontSize: "12px", cursor: "pointer", padding: "2px 4px" }
            },
            "关闭"
          )
        )
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "5px", marginBottom: "7px", overflowX: "auto", flexShrink: 0 } },
        CAT_TABS.map(function (tb) {
          var active = category === tb.id;
          return h(
            "button",
            {
              key: tb.id,
              type: "button",
              onClick: function () { setCategory(tb.id); },
              style: {
                border: "1px solid " + (active ? "#8f6038" : "rgba(143,96,56,0.24)"),
                background: active ? "rgba(143,96,56,0.16)" : "#fffdf9",
                color: active ? "#4a2c17" : "#7c5f47",
                borderRadius: "999px",
                padding: "2px 9px",
                fontSize: "11px",
                fontWeight: active ? 700 : 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
                flexShrink: 0
              }
            },
            tb.label
          );
        }),
        h("span", { style: { marginLeft: "auto", fontSize: "10.5px", color: "#967860", whiteSpace: "nowrap", flexShrink: 0 } }, "共 " + filtered.length + " 件")
      ),
      pendingOrders.length > 0 &&
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              marginBottom: "7px",
              padding: "5px 9px",
              borderRadius: "10px",
              background: "rgba(184,59,50,0.08)",
              border: "1px solid rgba(184,59,50,0.24)",
              fontSize: "11px",
              color: "#7a2c24",
              flexShrink: 0
            }
          },
          h("span", null, "太疾驰有 " + pendingOrders.length + " 笔已送达订单待收货入包"),
          h(
            "button",
            {
              type: "button",
              disabled: claiming,
              onClick: handleClaimDelivered,
              style: {
                border: "1px solid #b83b32",
                background: "#b83b32",
                color: "#fff8f0",
                borderRadius: "999px",
                padding: "2px 9px",
                fontSize: "10.5px",
                fontWeight: 700,
                cursor: claiming ? "wait" : "pointer",
                whiteSpace: "nowrap"
              }
            },
            claiming ? "入包中…" : "一键收货"
          )
        ),
      filtered.length === 0
        ? h("div", { style: { fontSize: "12px", color: "#8a6b52", textAlign: "center", padding: "16px 6px" } },
            items.length === 0
              ? "你的随身背包空空如也，先去东汉工坊手作或太疾驰坊市置办几件物件吧。"
              : (q ? "未找到匹配「" + q + "」的背包物件。" : "当前分类下暂无背包物件。")
          )
        : h(
            "div",
            { style: { overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "7px" } },
            filtered.map(function (it, idx) {
              var itName = resolveItemName(it);
              var itImg = resolveItemImage(it);
              return h(
                "button",
                {
                  key: String(it.id || idx),
                  type: "button",
                  onClick: function () {
                    var tok = stageProp(props.chatId, it, action);
                    if (props.onSelect) props.onSelect(tok, it, action);
                  },
                  style: {
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "6px 8px",
                    borderRadius: "11px",
                    border: "1px solid rgba(143,96,56,0.22)",
                    background: "#fffdf9",
                    cursor: "pointer",
                    textAlign: "left"
                  }
                },
                itImg
                  ? h("img", { src: itImg, alt: itName, style: { width: "36px", height: "36px", borderRadius: "8px", objectFit: "cover", flexShrink: 0, border: "1px solid rgba(143,96,56,0.18)" } })
                  : h("div", { style: { width: "36px", height: "36px", borderRadius: "8px", background: "#f2e5d0", color: "#7a5130", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: 700, flexShrink: 0 } }, itName.slice(0, 1) || "物"),
                h(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  h("div", { style: { fontSize: "12px", fontWeight: 700, color: "#3c2518", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, itName),
                  h("div", { style: { fontSize: "10px", color: "#8c6d54", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: "2px" } }, it.merchant || it.shop || it.type || "随身行囊")
                )
              );
            })
          )
    );
  }

  function renderMessageProps(msg) {
    var React = global.React;
    if (!React || !msg || !Array.isArray(msg.offlineProps) || !msg.offlineProps.length) return null;
    var h = React.createElement;
    return h(
      "div",
      { style: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px", justifyContent: msg.isMe ? "flex-end" : "flex-start" } },
      msg.offlineProps.map(function (p, idx) {
        var isGive = p.action === "give";
        return h(
          "button",
          {
            key: String(p.id || idx) + "_" + idx,
            type: "button",
            onClick: function () { openPropLightbox(p); },
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "5px 9px",
              borderRadius: "11px",
              border: "1px solid " + (isGive ? "rgba(184,59,50,0.42)" : "rgba(77,101,128,0.38)"),
              background: isGive ? "rgba(255,247,244,0.92)" : "rgba(245,248,252,0.92)",
              cursor: "pointer",
              textAlign: "left",
              maxWidth: "220px",
              boxShadow: "0 2px 8px rgba(32,20,12,0.08)"
            }
          },
          p.thumb && h("img", { src: p.thumb, alt: p.name, style: { width: "28px", height: "28px", borderRadius: "6px", objectFit: "cover", flexShrink: 0 } }),
          h(
            "div",
            { style: { minWidth: 0 } },
            h("div", { style: { fontSize: "11.5px", fontWeight: 700, color: "#3a2518", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, p.name),
            h("div", { style: { fontSize: "10px", color: isGive ? "#a8332a" : "#445c78", marginTop: "1px" } }, isGive ? "亲手递赠 · 点击细看" : "拿出展示 · 点击细看")
          )
        );
      })
    );
  }

  return {
    version: "1.1.0",
    matchHashTrigger: matchHashTrigger,
    sortAndFilterItems: sortAndFilterItems,
    isTaijichiItem: isTaijichiItem,
    stageProp: stageProp,
    attachPropsToMessage: attachPropsToMessage,
    enrichApiMessages: enrichApiMessages,
    PickerPanel: PickerPanel,
    renderMessageProps: renderMessageProps,
    openPropLightbox: openPropLightbox
  };
});

