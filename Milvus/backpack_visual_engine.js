/**
 * Milvus/backpack_visual_engine.js (v1.0)
 * 「我的背包 · 真实图片显示与图文管理引擎」（独立模块，零 Emoji，零膨胀 app.min.js）
 *
 * 核心能力：
 *  1. 多字段真实图片解析 getItemImage(item) + 裂图 onError 自动回退
 *  2. 5 大分类（全部 / 工坊 / 食饮 / 杂货 / 票务）+ acquiredAt/createdAt 稳定倒序
 *  3. 完整「我的行囊」页面：真实缩略图 4 列宫格 + 详情抽屉 + 全屏高清灯箱（支持下载）
 *  4. 任意物品支持本地上传自定义配图（自动等比压缩 <=640px JPEG 0.82 后经 backpackStore.updateItem 持久化）
 *  5. 背包内直接「赠予传讯好友」（带真实图片走 260px 画框卡片，保留原始 charId 类型）
 *  6. 提供 renderThumbElement(React, item, sizePx) 供太疾驰选物弹窗等处跨页复用
 * 导出：window.BackpackVisualEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_BACKPACK_VISUAL_ENGINE_LOADED__) return;
  global.__MILVUS_BACKPACK_VISUAL_ENGINE_LOADED__ = true;

  var WORKSHOP_ID_PREFIXES = [
    "cake_", "drink_", "perfume_", "tanghulu_", "snowman_", "sachet_", "skewer_",
    "bead_", "fan_", "jewelry_", "kite_", "lantern_", "umbrella_", "tassel_",
    "scabbard_", "box_", "doll_", "porcelain_"
  ];

  var TABS = [
    { id: "all", name: "全部" },
    { id: "workshop", name: "工坊" },
    { id: "food", name: "食饮" },
    { id: "goods", name: "杂货" },
    { id: "ticket", name: "票务" }
  ];

  function isSafeImageSrc(val) {
    if (!val || typeof val !== "string") return false;
    var s = val.trim();
    if (s.length < 6) return false;
    return (
      s.indexOf("data:image/") === 0 ||
      s.indexOf("blob:") === 0 ||
      s.indexOf("http://") === 0 ||
      s.indexOf("https://") === 0 ||
      s.indexOf("./") === 0 ||
      s.indexOf("/") === 0 ||
      s.indexOf("assets/") === 0 ||
      s.indexOf("Milvus/") === 0 ||
      s.indexOf("image/") === 0 ||
      s.indexOf("images/") === 0 ||
      s.indexOf("emoji-time/") === 0
    );
  }

  function getItemImage(item) {
    if (!item || typeof item !== "object") return "";
    var candidates = [
      item.image,
      item.posterDataUrl,
      item.spriteDataUrl,
      item.img,
      item.cover,
      item.imageUrl,
      item.thumbnail
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (isSafeImageSrc(candidates[i])) return candidates[i].trim();
    }
    return "";
  }

  function getItemCategoryKey(item) {
    if (!item || typeof item !== "object") return "goods";
    var cat = String(item.category || "");
    var id = String(item.id || "").toLowerCase();
    if (cat.indexOf("东汉工坊") >= 0 || cat.indexOf("工坊") >= 0) return "workshop";
    for (var i = 0; i < WORKSHOP_ID_PREFIXES.length; i++) {
      if (id.indexOf(WORKSHOP_ID_PREFIXES[i]) === 0) return "workshop";
    }
    if (item.type === "food") return "food";
    if (item.type === "ticket") return "ticket";
    return "goods";
  }

  function sortBackpackItems(items) {
    if (!Array.isArray(items)) return [];
    return items.slice().sort(function (a, b) {
      var ta = Number((a && (a.acquiredAt || a.createdAt)) || 0);
      var tb = Number((b && (b.acquiredAt || b.createdAt)) || 0);
      return tb - ta;
    });
  }

  function getRarityStyle(item) {
    var name = String((item && item.name) || "");
    var catKey = getItemCategoryKey(item);
    if (catKey === "workshop") {
      return {
        bg: "linear-gradient(135deg, #F8ECE0 0%, #E7C8A8 100%)",
        border: "#B97D52",
        text: "手作"
      };
    }
    if (item && item.price && String(item.price).indexOf("金") >= 0) {
      return {
        bg: "linear-gradient(135deg, #FFF9C4 0%, #F1C40F 100%)",
        border: "#D4AC0D",
        text: "绝品"
      };
    }
    if (name.length > 6) {
      return {
        bg: "linear-gradient(135deg, #E8DAEF 0%, #BB8FCE 100%)",
        border: "#9B59B6",
        text: "珍品"
      };
    }
    if (name.length > 4) {
      return {
        bg: "linear-gradient(135deg, #D4E6F1 0%, #5DADE2 100%)",
        border: "#2E86C1",
        text: "稀有"
      };
    }
    return {
      bg: "linear-gradient(135deg, #D5F5E3 0%, #58D68D 100%)",
      border: "#28B463",
      text: "凡品"
    };
  }

  function getIconByItem(item) {
    if (!item) return "ph-shopping-bag";
    if (getItemCategoryKey(item) === "workshop") return "ph-sparkle";
    if (item.type === "ticket") return "ph-ticket";
    if (item.type === "food") return "ph-bowl-food";
    if (item.type === "secondhand") return "ph-package";
    return "ph-shopping-bag";
  }

  function compressImageFile(file, maxEdge, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error("未选择图片")); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var limit = maxEdge || 640;
            var w = img.width || limit;
            var h = img.height || limit;
            if (w > limit || h > limit) {
              var ratio = Math.min(limit / w, limit / h);
              w = Math.max(1, Math.round(w * ratio));
              h = Math.max(1, Math.round(h * ratio));
            }
            var canvas = global.document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            canvas.getContext("2d").drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", quality || 0.82));
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = function () { reject(new Error("图片解码失败")); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error("读取图片失败")); };
      reader.readAsDataURL(file);
    });
  }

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
        name: String(c.name || (c.profile && c.profile.name) || "名士")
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

  function renderThumbElement(React, item, sizePx) {
    if (!React) return null;
    var h = React.createElement;
    var sz = sizePx || 28;
    var imgUrl = getItemImage(item);
    if (imgUrl) {
      return h("img", {
        src: imgUrl,
        alt: String((item && item.name) || "物品"),
        loading: "lazy",
        decoding: "async",
        style: {
          width: sz + "px",
          height: sz + "px",
          borderRadius: "6px",
          objectFit: "cover",
          flexShrink: 0,
          border: "1px solid rgba(0,0,0,0.08)"
        }
      });
    }
    var rarity = getRarityStyle(item);
    return h(
      "span",
      {
        style: {
          width: sz + "px",
          height: sz + "px",
          borderRadius: "6px",
          background: rarity.bg,
          border: "1px solid " + rarity.border,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0
        }
      },
      h("i", {
        className: "ph-fill " + getIconByItem(item),
        style: { fontSize: Math.round(sz * 0.56) + "px", color: "rgba(255,255,255,0.92)" }
      })
    );
  }

  function formatAcquiredTime(item) {
    var ts = Number((item && (item.acquiredAt || item.createdAt)) || 0);
    if (!ts) return "";
    var d = new Date(ts);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
      String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function BackpackVisualPage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var onClose = props && (props.onClose || props.onBack);

    var _s1 = React.useState([]);
    var items = _s1[0], setItems = _s1[1];
    var _s2 = React.useState("all");
    var activeTab = _s2[0], setActiveTab = _s2[1];
    var _s3 = React.useState(null);
    var selectedItem = _s3[0], setSelectedItem = _s3[1];
    var _s4 = React.useState({});
    var brokenIds = _s4[0], setBrokenIds = _s4[1];
    var _s5 = React.useState("");
    var lightboxUrl = _s5[0], setLightboxUrl = _s5[1];
    var _s6 = React.useState("");
    var toast = _s6[0], setToast = _s6[1];
    var _s7 = React.useState(false);
    var giftOpen = _s7[0], setGiftOpen = _s7[1];
    var _s8 = React.useState([]);
    var chars = _s8[0], setChars = _s8[1];
    var _s9 = React.useState("");
    var targetCharId = _s9[0], setTargetCharId = _s9[1];
    var _s10 = React.useState("");
    var giftNote = _s10[0], setGiftNote = _s10[1];
    var _s11 = React.useState(true);
    var keepCopy = _s11[0], setKeepCopy = _s11[1];
    var _s12 = React.useState(null);
    var readingItem = _s12[0], setReadingItem = _s12[1];

    var fileInputRef = React.useRef(null);

    function showToast(msg) {
      setToast(msg || "");
      if (msg) {
        setTimeout(function () {
          setToast(function (cur) { return cur === msg ? "" : cur; });
        }, 2400);
      }
    }

    async function reloadItems(keepSelectedId) {
      if (!global.backpackStore || typeof global.backpackStore.getAll !== "function") return;
      try {
        var res = await global.backpackStore.getAll();
        var sorted = sortBackpackItems(res || []);
        setItems(sorted);
        if (keepSelectedId) {
          var found = sorted.find(function (x) { return String(x.id) === String(keepSelectedId); }) || null;
          setSelectedItem(found);
        }
      } catch (_) {}
    }

    React.useEffect(function () {
      reloadItems();
      listCharacters().then(function (list) {
        setChars(list);
        if (list.length) setTargetCharId(String(list[0].id));
      }).catch(function () {});
    }, []);

    var filteredItems = items.filter(function (item) {
      if (activeTab === "all") return true;
      return getItemCategoryKey(item) === activeTab;
    });

    var totalSlots = Math.max(20, Math.ceil(filteredItems.length / 4) * 4);
    var displaySlots = filteredItems.slice();
    while (displaySlots.length < totalSlots) displaySlots.push(null);

    var handleUploadImage = async function (e) {
      var file = e && e.target && e.target.files && e.target.files[0];
      if (e && e.target) e.target.value = "";
      if (!file || !selectedItem) return;
      try {
        var compressed = await compressImageFile(file, 640, 0.82);
        if (global.backpackStore && typeof global.backpackStore.updateItem === "function") {
          await global.backpackStore.updateItem(selectedItem.id, { image: compressed });
        } else if (global.backpackStore && typeof global.backpackStore.addItems === "function") {
          await global.backpackStore.addItems([Object.assign({}, selectedItem, { image: compressed })]);
        }
        setBrokenIds(function (prev) {
          var next = Object.assign({}, prev);
          delete next[selectedItem.id];
          return next;
        });
        await reloadItems(selectedItem.id);
        try { global.dispatchEvent(new CustomEvent("milvus-backpack-updated")); } catch (_) {}
        showToast("已为「" + selectedItem.name + "」换上实拍图");
      } catch (err) {
        showToast("换图失败：" + ((err && err.message) || err));
      }
    };

    var handleRemoveSelected = async function () {
      if (!selectedItem || !selectedItem.id) return;
      if (!global.confirm || !global.confirm("确定要丢弃「" + selectedItem.name + "」吗？")) return;
      try {
        if (global.backpackStore && typeof global.backpackStore.removeItem === "function") {
          await global.backpackStore.removeItem(selectedItem.id);
        }
        setSelectedItem(null);
        await reloadItems();
        try { global.dispatchEvent(new CustomEvent("milvus-backpack-updated")); } catch (_) {}
        showToast("已移出行囊");
      } catch (_) {
        showToast("移除失败");
      }
    };

    var handleConfirmGift = async function () {
      if (!selectedItem) return;
      var target = chars.find(function (c) { return String(c.id) === String(targetCharId); });
      if (!target) {
        showToast("暂无可赠送的传讯好友");
        return;
      }
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
        showToast("未找到传讯消息库");
        return;
      }
      try {
        var imgUrl = getItemImage(selectedItem);
        var now = new Date();
        var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
        var note = String(giftNote || "").trim();
        var msg = imgUrl
          ? {
              id: Date.now() + Math.floor(Math.random() * 1000),
              text: "赠予《" + selectedItem.name + "》" + (note ? " · " + note : ""),
              content: imgUrl,
              type: "image",
              isEmoji: false,
              isMe: true,
              time: timeStr,
              timestamp: Date.now()
            }
          : {
              id: Date.now() + Math.floor(Math.random() * 1000),
              text: "【行囊赠礼】送你一件「" + selectedItem.name + "」" + (note ? "：" + note : ""),
              type: "text",
              isMe: true,
              time: timeStr,
              timestamp: Date.now()
            };
        await global.chatHistoryStore.saveMessage(target.id, msg);
        try {
          global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { chatId: target.id } }));
          global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: target.id } }));
          global.dispatchEvent(new CustomEvent("reloadChats"));
        } catch (_) {}
        if (!keepCopy && global.backpackStore && typeof global.backpackStore.removeItem === "function") {
          await global.backpackStore.removeItem(selectedItem.id);
          setSelectedItem(null);
          await reloadItems();
        }
        setGiftOpen(false);
        setGiftNote("");
        showToast("已赠予「" + target.name + "」");
      } catch (e) {
        showToast("赠予失败：" + ((e && e.message) || e));
      }
    };

    var selImgUrl = selectedItem && !brokenIds[selectedItem.id] ? getItemImage(selectedItem) : "";
    var selRarity = selectedItem ? getRarityStyle(selectedItem) : null;

    var actionBtnStyle = function (primary, danger) {
      return {
        padding: "5px 10px",
        borderRadius: "999px",
        border: danger ? "1px solid rgba(196,74,62,0.35)" : (primary ? "1px solid #B96D45" : "1px solid rgba(140,120,96,0.32)"),
        background: danger ? "#FFF5F4" : (primary ? "#D6724B" : "#FAF8F2"),
        color: danger ? "#C44A3E" : (primary ? "#FFFFFF" : "#5A5046"),
        fontSize: "11px",
        fontWeight: 600,
        cursor: "pointer"
      };
    };

    return h(
      "div",
      {
        style: {
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          background: "#F5F3EA",
          zIndex: 60,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }
      },
      // 隐藏本地图片上传输入
      h("input", {
        ref: fileInputRef,
        type: "file",
        accept: "image/*",
        onChange: handleUploadImage,
        style: { display: "none" }
      }),
      // 顶栏
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "max(14px, env(safe-area-inset-top)) 16px 12px",
            background: "#FFFFFF",
            borderBottom: "1px solid #EAE6D6",
            flexShrink: 0
          }
        },
        h(
          "button",
          {
            type: "button",
            onClick: onClose,
            style: { border: "none", background: "transparent", color: "#5A5F4D", fontSize: "14px", fontWeight: 700, cursor: "pointer", padding: "2px 4px" }
          },
          "‹ 返回"
        ),
        h(
          "div",
          { style: { fontSize: "16px", fontWeight: 700, color: "#3D3A32" } },
          "我的背包"
        ),
        h(
          "div",
          { style: { fontSize: "11px", color: "#8C917B", fontWeight: 600 } },
          "共 " + items.length + " 件"
        )
      ),
      // 主体：左分类 + 右 4 列宫格
      h(
        "div",
        { style: { display: "flex", flex: 1, overflow: "hidden" } },
        h(
          "div",
          {
            style: {
              width: "76px",
              background: "#EAE6D6",
              padding: "14px 0",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              alignItems: "center",
              flexShrink: 0
            }
          },
          TABS.map(function (tab) {
            var active = activeTab === tab.id;
            return h(
              "div",
              {
                key: tab.id,
                onClick: function () {
                  setActiveTab(tab.id);
                  setSelectedItem(null);
                },
                style: {
                  width: "60px",
                  padding: "10px 0",
                  textAlign: "center",
                  borderRadius: "12px",
                  fontSize: "13px",
                  fontWeight: 700,
                  background: active ? "#FFFFFF" : "transparent",
                  color: active ? "#D6724B" : "#7F8470",
                  boxShadow: active ? "0 3px 8px rgba(0,0,0,0.06)" : "none",
                  cursor: "pointer"
                }
              },
              tab.name
            );
          })
        ),
        h(
          "div",
          {
            className: "no-scrollbar",
            style: {
              flex: 1,
              padding: "14px",
              overflowY: "auto",
              position: "relative"
            }
          },
          h(
            "div",
            {
              style: {
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: "10px",
                alignContent: "start"
              }
            },
            displaySlots.map(function (item, idx) {
              if (!item) {
                return h("div", {
                  key: "empty-" + idx,
                  style: {
                    aspectRatio: "1 / 1",
                    background: "rgba(0,0,0,0.03)",
                    borderRadius: "12px",
                    border: "1px solid rgba(0,0,0,0.05)"
                  }
                });
              }
              var rarity = getRarityStyle(item);
              var isSel = selectedItem && selectedItem.id === item.id;
              var imgUrl = !brokenIds[item.id] ? getItemImage(item) : "";
              return h(
                "div",
                {
                  key: item.id,
                  onClick: function () { setSelectedItem(item); },
                  style: {
                    aspectRatio: "1 / 1",
                    background: imgUrl ? "#FAF6EE" : rarity.bg,
                    borderRadius: "12px",
                    border: "2px solid " + (isSel ? "#D6724B" : rarity.border),
                    boxShadow: isSel ? "0 0 0 2px rgba(214,114,75,0.28), 0 4px 12px rgba(0,0,0,0.16)" : "0 2px 6px rgba(0,0,0,0.08)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    position: "relative",
                    overflow: "hidden",
                    transform: isSel ? "scale(1.04)" : "scale(1)",
                    transition: "transform 0.12s"
                  }
                },
                imgUrl
                  ? h("img", {
                      src: imgUrl,
                      alt: item.name || "物品",
                      loading: "lazy",
                      decoding: "async",
                      onError: function () {
                        setBrokenIds(function (prev) {
                          var next = Object.assign({}, prev);
                          next[item.id] = true;
                          return next;
                        });
                      },
                      style: {
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block"
                      }
                    })
                  : h("i", {
                      className: "ph-fill " + getIconByItem(item),
                      style: { fontSize: "26px", color: "rgba(255,255,255,0.92)" }
                    }),
                // 底部半透明名签
                h(
                  "div",
                  {
                    style: {
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: "2px 4px",
                      background: "linear-gradient(180deg, rgba(28,22,18,0) 0%, rgba(28,22,18,0.68) 100%)",
                      color: "#FFFFFF",
                      fontSize: "9px",
                      fontWeight: 600,
                      textAlign: "center",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }
                  },
                  String(item.name || "物什").replace(/[《》]/g, "")
                )
              );
            })
          )
        )
      ),
      // 底部详情抽屉
      selectedItem && h(
        "div",
        {
          style: {
            background: "#FFFFFF",
            borderTopLeftRadius: "20px",
            borderTopRightRadius: "20px",
            boxShadow: "0 -4px 18px rgba(0,0,0,0.08)",
            padding: "14px 16px max(14px, env(safe-area-inset-bottom))",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            flexShrink: 0
          }
        },
        h(
          "div",
          { style: { display: "flex", gap: "12px", alignItems: "flex-start" } },
          h(
            "div",
            {
              onClick: function () { if (selImgUrl) setLightboxUrl(selImgUrl); },
              title: selImgUrl ? "点击查看大图" : "",
              style: {
                width: "82px",
                height: "82px",
                borderRadius: "14px",
                background: selImgUrl ? "#FAF6EE" : selRarity.bg,
                border: "2px solid " + selRarity.border,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                flexShrink: 0,
                cursor: selImgUrl ? "zoom-in" : "default"
              }
            },
            selImgUrl
              ? h("img", {
                  src: selImgUrl,
                  alt: selectedItem.name,
                  style: { width: "100%", height: "100%", objectFit: "cover", display: "block" }
                })
              : h("i", {
                  className: "ph-fill " + getIconByItem(selectedItem),
                  style: { fontSize: "34px", color: "rgba(255,255,255,0.92)" }
                })
          ),
          h(
            "div",
            { style: { flex: 1, minWidth: 0 } },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" } },
              h(
                "div",
                { style: { fontSize: "15px", fontWeight: 700, color: "#333", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                selectedItem.name
              ),
              h(
                "span",
                {
                  style: {
                    fontSize: "10px",
                    padding: "2px 7px",
                    borderRadius: "999px",
                    background: "rgba(214,114,75,0.12)",
                    color: "#B96D45",
                    fontWeight: 700,
                    flexShrink: 0
                  }
                },
                selRarity.text
              )
            ),
            h(
              "div",
              { style: { fontSize: "11px", color: "#8C917B", marginTop: "2px" } },
              [
                selectedItem.from ? ("来源：" + selectedItem.from) : (selectedItem.category || ""),
                formatAcquiredTime(selectedItem)
              ].filter(Boolean).join(" · ")
            ),
            h(
              "div",
              {
                onClick: function () {
                  var fullTxt = String(selectedItem.fullContent || selectedItem.desc || selectedItem.description || "");
                  if (selectedItem.fullContent || selectedItem.type === "star_letter" || fullTxt.length > 48) {
                    setReadingItem(selectedItem);
                  }
                },
                style: {
                  fontSize: "12px",
                  color: "#5A554C",
                  marginTop: "5px",
                  lineHeight: 1.45,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                  cursor: (selectedItem.fullContent || selectedItem.type === "star_letter" || String(selectedItem.desc || selectedItem.description || "").length > 48) ? "pointer" : "default"
                }
              },
              selectedItem.fullContent || selectedItem.desc || selectedItem.description || "妥帖收在行囊中的珍藏物什。"
            )
          )
        ),
        // 底部操作按钮行
        h(
          "div",
          { style: { display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" } },
          (selectedItem.fullContent || selectedItem.type === "star_letter" || String(selectedItem.desc || selectedItem.description || "").length > 48) &&
            h("button", { type: "button", style: actionBtnStyle(false, false), onClick: function () { setReadingItem(selectedItem); } },
              (selectedItem.fullContent || selectedItem.type === "star_letter" || String(selectedItem.id || "").indexOf("star_letter_") === 0) ? "展信细读" : "查看全文"
            ),
          selImgUrl && h("button", { type: "button", style: actionBtnStyle(false, false), onClick: function () { setLightboxUrl(selImgUrl); } }, "查看大图"),
          h("button", { type: "button", style: actionBtnStyle(false, false), onClick: function () { if (fileInputRef.current) fileInputRef.current.click(); } }, selImgUrl ? "更换图片" : "上传实拍图"),
          h("button", { type: "button", style: actionBtnStyle(true, false), onClick: function () { setGiftOpen(true); } }, "赠予传讯好友"),
          h("button", { type: "button", style: actionBtnStyle(false, true), onClick: handleRemoveSelected }, "丢弃")
        )
      ),
      // 完整书信 / 长文物品阅读浮层（彻底杜绝 2 行截断）
      readingItem && h(
        "div",
        {
          onClick: function (e) { if (e.target === e.currentTarget) setReadingItem(null); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 99997,
            background: "rgba(22, 18, 16, 0.72)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            boxSizing: "border-box"
          }
        },
        h(
          "div",
          {
            style: {
              width: "min(92vw, 396px)",
              maxHeight: "82vh",
              borderRadius: "16px",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              background: "#FAF4E8",
              border: "1.5px solid #CBB692",
              boxShadow: "0 20px 52px rgba(0,0,0,0.44)",
              fontFamily: "'Noto Serif SC', 'Songti SC', serif"
            }
          },
          h(
            "div",
            {
              style: {
                padding: "13px 16px",
                borderBottom: "1px solid #E6D9C2",
                background: "#F5ECDA",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "10px"
              }
            },
            h(
              "div",
              { style: { minWidth: 0 } },
              h("div", { style: { fontSize: "15px", fontWeight: 800, color: "#33251A", lineHeight: 1.4 } }, readingItem.name || "行囊珍藏"),
              h(
                "div",
                { style: { fontSize: "11px", color: "#87725D", marginTop: "3px" } },
                [
                  readingItem.from ? ("寄信 / 来源：" + readingItem.from) : (readingItem.category || ""),
                  readingItem.postmark ? ("驿站：" + readingItem.postmark) : "",
                  readingItem.stampName ? ("邮票：" + readingItem.stampName) : ""
                ].filter(Boolean).join(" · ")
              )
            ),
            h(
              "button",
              {
                type: "button",
                onClick: function () { setReadingItem(null); },
                style: {
                  border: "1px solid #D3C3A8",
                  background: "#FFFDF9",
                  color: "#5C4735",
                  borderRadius: "999px",
                  padding: "4px 11px",
                  fontSize: "11.5px",
                  cursor: "pointer",
                  flexShrink: 0
                }
              },
              "收起"
            )
          ),
          h(
            "div",
            { style: { padding: "15px 16px 18px", overflowY: "auto", flex: 1, background: "#FBF6EC" } },
            h(
              "div",
              {
                style: {
                  fontSize: "13.5px",
                  lineHeight: 1.82,
                  color: "#33251A",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word"
                }
              },
              readingItem.fullContent || readingItem.desc || readingItem.description || "暂无正文内容"
            ),
            readingItem.keepsake && h(
              "div",
              {
                style: {
                  marginTop: "12px",
                  padding: "8px 11px",
                  borderRadius: "10px",
                  background: "rgba(166,120,66,0.1)",
                  border: "1px solid rgba(166,120,66,0.24)",
                  fontSize: "12px",
                  color: "#6E4A22"
                }
              },
              "随信附赠小物：",
              h("strong", null, readingItem.keepsake)
            )
          )
        )
      ),
      // 全屏高清灯箱
      lightboxUrl && h(
        "div",
        {
          onClick: function () { setLightboxUrl(""); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 99998,
            background: "rgba(22, 18, 16, 0.9)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            gap: "12px"
          }
        },
        h("img", {
          src: lightboxUrl,
          alt: (selectedItem && selectedItem.name) || "高清大图",
          onClick: function (e) { e.stopPropagation(); },
          style: {
            maxWidth: "92vw",
            maxHeight: "76vh",
            borderRadius: "14px",
            boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
            objectFit: "contain"
          }
        }),
        h(
          "div",
          { style: { display: "flex", gap: "10px" }, onClick: function (e) { e.stopPropagation(); } },
          h(
            "a",
            {
              href: lightboxUrl,
              download: ((selectedItem && selectedItem.name) || "行囊藏品") + ".png",
              style: Object.assign({}, actionBtnStyle(true, false), { textDecoration: "none", padding: "7px 14px" })
            },
            "保存高清原图"
          ),
          h(
            "button",
            {
              type: "button",
              onClick: function () { setLightboxUrl(""); },
              style: Object.assign({}, actionBtnStyle(false, false), { padding: "7px 14px" })
            },
            "关闭"
          )
        )
      ),
      // 赠予好友弹窗
      giftOpen && selectedItem && h(
        "div",
        {
          onClick: function () { setGiftOpen(false); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 99997,
            background: "rgba(28, 22, 18, 0.52)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px"
          }
        },
        h(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: {
              width: "100%",
              maxWidth: "330px",
              background: "#FCF9F2",
              borderRadius: "16px",
              padding: "16px",
              boxShadow: "0 14px 32px rgba(0,0,0,0.22)",
              display: "flex",
              flexDirection: "column",
              gap: "10px"
            }
          },
          h("div", { style: { fontSize: "14px", fontWeight: 700, color: "#3D322A" } }, "将「" + selectedItem.name + "」赠予好友"),
          h(
            "select",
            {
              value: targetCharId,
              onChange: function (e) { setTargetCharId(e.target.value); },
              style: {
                padding: "8px 10px",
                borderRadius: "10px",
                border: "1px solid #DDD5C5",
                background: "#FFFFFF",
                fontSize: "13px",
                color: "#333"
              }
            },
            chars.map(function (c) {
              return h("option", { key: String(c.id), value: String(c.id) }, c.name);
            })
          ),
          h("input", {
            type: "text",
            value: giftNote,
            onChange: function (e) { setGiftNote(e.target.value); },
            placeholder: "附上一句赠言（可选）",
            style: {
              padding: "8px 10px",
              borderRadius: "10px",
              border: "1px solid #DDD5C5",
              background: "#FFFFFF",
              fontSize: "12px",
              color: "#333"
            }
          }),
          h(
            "label",
            { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#665E54", cursor: "pointer" } },
            h("input", {
              type: "checkbox",
              checked: keepCopy,
              onChange: function (e) { setKeepCopy(e.target.checked); }
            }),
            "赠送后在行囊保留一份纪念副本"
          ),
          h(
            "div",
            { style: { display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "4px" } },
            h("button", { type: "button", style: actionBtnStyle(false, false), onClick: function () { setGiftOpen(false); } }, "取消"),
            h("button", { type: "button", style: actionBtnStyle(true, false), onClick: handleConfirmGift }, "确认赠予")
          )
        )
      ),
      toast && h(
        "div",
        {
          style: {
            position: "fixed",
            left: "50%",
            bottom: "28px",
            transform: "translateX(-50%)",
            zIndex: 99999,
            background: "rgba(42, 34, 28, 0.88)",
            color: "#FFFDF8",
            padding: "7px 14px",
            borderRadius: "999px",
            fontSize: "12px"
          }
        },
        toast
      )
    );
  }

  function renderPage(props) {
    var React = global.React;
    if (!React) return null;
    return React.createElement(BackpackVisualPage, props || {});
  }

  global.BackpackVisualEngine = {
    version: "1.0.0",
    getItemImage: getItemImage,
    getItemCategoryKey: getItemCategoryKey,
    sortBackpackItems: sortBackpackItems,
    renderThumbElement: renderThumbElement,
    renderPage: renderPage,
    BackpackVisualPage: BackpackVisualPage
  };
})(typeof window !== "undefined" ? window : globalThis);
