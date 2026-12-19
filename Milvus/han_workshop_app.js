/**
 * Milvus/han_workshop_app.js
 * 主屏幕应用「东汉工坊」独立模块化启动台与插件宿主引擎
 *
 * 视觉风格：1:1 复刻极简雾白新拟态（Mist-Porcelain Neumorphism）× 黛青细线矢量（#1D5A4C）
 * - 零 Emoji，100% 极简细线矢量 SVG
 * - 双列大气留白工位格（支持后续蛋糕工坊、饮品工坊等独立子玩法模块通过 registerWorkshop 热插拔接入，无需再改动 app.min.js）
 */
(function (global) {
  "use strict";

  // ==================== 1. Built-in Default Slots & Plugin Registry ====================

  var DEFAULT_SLOTS = [
    {
      id: "cake",
      title: "蛋糕工坊",
      subtitle: "Cake Studio",
      icon: "cake",
      status: "upcoming", // "ready" | "upcoming" | "empty"
      component: null
    },
    {
      id: "drink",
      title: "饮品工坊",
      subtitle: "Drink Lab",
      icon: "drink",
      status: "upcoming",
      component: null
    },
    {
      id: "sachet",
      title: "香囊造物",
      subtitle: "Sachet Craft",
      icon: "leaf",
      status: "upcoming",
      component: null
    },
    {
      id: "lacquer",
      title: "器物绘彩",
      subtitle: "Lacquer Art",
      icon: "brush",
      status: "upcoming",
      component: null
    },
    {
      id: "slot_5",
      title: "预留工位",
      subtitle: "Open Slot",
      icon: "plus",
      status: "empty",
      component: null
    },
    {
      id: "slot_6",
      title: "预留工位",
      subtitle: "Open Slot",
      icon: "plus",
      status: "empty",
      component: null
    }
  ];

  var registry = DEFAULT_SLOTS.map(function (s) { return Object.assign({}, s); });

  function notifyRegistryChanged() {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-han-workshop-registry-changed"));
      }
    } catch (_) {}
  }

  /**
   * Hot-plug API for future workshop mini-games (e.g. Cake Frosting, Drink Mixing).
   * Calling registerWorkshop("cake", { title, subtitle, component }) activates that slot
   * with zero edits to app.min.js or han_workshop_app.js.
   */
  function registerWorkshop(slotId, config) {
    if (!slotId || !config) return;
    var idx = registry.findIndex(function (s) { return s.id === slotId; });
    if (idx >= 0) {
      registry[idx] = Object.assign({}, registry[idx], config, {
        id: slotId,
        status: config.component ? "ready" : (config.status || registry[idx].status)
      });
    } else {
      registry.push(Object.assign({
        id: slotId,
        title: config.title || "新工坊",
        subtitle: config.subtitle || "Workshop",
        icon: config.icon || "spark",
        status: config.component ? "ready" : "upcoming",
        component: null
      }, config));
    }
    notifyRegistryChanged();
  }

  function getWorkshops() {
    return registry.slice();
  }

  // ==================== 2. Minimal Jade-Teal Line SVG Icon Library (Zero Emoji) ====================

  function WorkshopIcon(h, name, opts) {
    var size = (opts && opts.size) || 28;
    var color = (opts && opts.color) || "#1E5F50";
    var sw = (opts && opts.strokeWidth) || 1.75;
    var common = {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth: sw,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "block", flexShrink: 0 }
    };
    switch (name) {
      case "menu":
        return h("svg", common,
          h("path", { d: "M4 7h16M4 12h16M4 17h16" })
        );
      case "search":
        return h("svg", common,
          h("circle", { cx: "11", cy: "11", r: "6.5" }),
          h("path", { d: "M16 16l4.2 4.2" })
        );
      case "close":
        return h("svg", common,
          h("path", { d: "M6 6l12 12M18 6l-12 12" })
        );
      case "back":
        return h("svg", common,
          h("path", { d: "M15 5l-7 7 7 7M8 12h11" })
        );
      case "cake":
        return h("svg", common,
          h("path", { d: "M4 14h16v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6z" }),
          h("path", { d: "M6 14v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3" }),
          h("path", { d: "M4 14c1.5 1.5 3.5 1.5 5 0 1.5 1.5 3.5 1.5 5 0 1.5 1.5 3.5 1.5 5 0" }),
          h("path", { d: "M12 9V6" }),
          h("path", { d: "M12 3.5c.8 1 .8 2 0 2.5-.8-.5-.8-1.5 0-2.5z" })
        );
      case "drink":
        return h("svg", common,
          h("path", { d: "M7 8h10l-1.2 11a1.5 1.5 0 0 1-1.5 1.3H9.7A1.5 1.5 0 0 1 8.2 19L7 8z" }),
          h("path", { d: "M6 8h12" }),
          h("path", { d: "M13 8l1.6-4.5H17" }),
          h("path", { d: "M8 13h8" })
        );
      case "leaf":
        return h("svg", common,
          h("path", { d: "M18.5 5.5C12 5.5 6.5 9.5 6 17.5c8-.5 12.5-5.5 12.5-12z" }),
          h("path", { d: "M6 17.5L13.5 10" })
        );
      case "brush":
        return h("svg", common,
          h("path", { d: "M18.5 4.5l1 1-9.5 9.5-2.5-2.5L17 3l1.5 1.5z" }),
          h("path", { d: "M8.5 13.5c-2 .4-3 1.8-3.2 3.5-.1 1-.6 1.7-1.5 2 2.2.7 4.6-.1 5.7-1.8.6-.9.7-2 .2-2.9" })
        );
      case "doll":
        return h("svg", common,
          h("circle", { cx: "12", cy: "8.5", r: "4.5" }),
          h("path", { d: "M10.4 8.2h.01M13.6 8.2h.01" }),
          h("path", { d: "M10.8 10.2c.7.6 1.7.6 2.4 0" }),
          h("path", { d: "M7.5 19.5c0-3 2-5 4.5-5s4.5 2 4.5 5" }),
          h("path", { d: "M8.2 15.6L5.5 17.5M15.8 15.6l2.7 1.9" })
        );
      case "treasurebox":
        return h("svg", common,
          h("path", { d: "M4 9.5l1.6-3.2A1.8 1.8 0 0 1 7.2 5.3h9.6a1.8 1.8 0 0 1 1.6 1l1.6 3.2" }),
          h("rect", { x: "3.5", y: "9.5", width: "17", height: "9.5", rx: "2" }),
          h("path", { d: "M3.5 13h17" }),
          h("rect", { x: "10.3", y: "11.5", width: "3.4", height: "3.2", rx: "0.7" })
        );
      case "umbrella":
        return h("svg", common,
          h("path", { d: "M12 3v1.5" }),
          h("path", { d: "M3.5 13a8.5 8.5 0 0 1 17 0H3.5z" }),
          h("path", { d: "M12 4.5v15a2 2 0 0 1-4 0" }),
          h("path", { d: "M12 4.5L7.5 13M12 4.5l4.5 8.5" })
        );
      case "tassel":
        return h("svg", common,
          h("circle", { cx: "12", cy: "5.2", r: "2.2" }),
          h("path", { d: "M12 7.4v4.2M9.5 9.8h5" }),
          h("circle", { cx: "12", cy: "12.8", r: "1.4" }),
          h("path", { d: "M10.4 14.2L8.4 20.5M12 14.2V21M13.6 14.2l2 6.3" })
        );
      case "scabbard":
        return h("svg", common,
          h("path", { d: "M9 3.5h6l-1 16.5a1 1 0 0 1-1 .9h-2a1 1 0 0 1-1-.9L9 3.5z" }),
          h("path", { d: "M7.8 7h8.4M9.4 16.8h5.2" }),
          h("circle", { cx: "12", cy: "11.8", r: "1.2" })
        );
      case "bead":
        return h("svg", common,
          h("circle", { cx: "12", cy: "12", r: "7.2", strokeDasharray: "2 2" }),
          h("circle", { cx: "12", cy: "4.8", r: "2" }),
          h("circle", { cx: "18.2", cy: "8.4", r: "1.8" }),
          h("circle", { cx: "18.2", cy: "15.6", r: "1.8" }),
          h("circle", { cx: "12", cy: "19.2", r: "2" }),
          h("circle", { cx: "5.8", cy: "15.6", r: "1.8" }),
          h("circle", { cx: "5.8", cy: "8.4", r: "1.8" })
        );
      case "fan":
        return h("svg", common,
          h("path", { d: "M3.2 15.5A9.5 9.5 0 0 1 20.8 15.5L12 19.5L3.2 15.5Z" }),
          h("path", { d: "M12 19.5L7.4 10.6M12 19.5V9.5M12 19.5L16.6 10.6" }),
          h("circle", { cx: "12", cy: "19.5", r: "1.2" })
        );
      case "jewelry":
        return h("svg", common,
          h("path", { d: "M12 2.8L15 7.4L12 11.4L9 7.4L12 2.8Z" }),
          h("path", { d: "M12 11.4L16.5 16.8A4.6 4.6 0 0 1 12 21.2A4.6 4.6 0 0 1 7.5 16.8L12 11.4Z" }),
          h("circle", { cx: "12", cy: "16.8", r: "1.3" })
        );
      case "lantern":
        return h("svg", common,
          h("path", { d: "M8.5 5.2h7l3 4.2v5.8l-3 3.4h-7l-3-3.4V9.4l3-4.2Z" }),
          h("path", { d: "M12 2.4v2.8M12 18.6v3M9.5 21.6h5" }),
          h("path", { d: "M12 5.2v13.4" })
        );
      case "kite":
        return h("svg", common,
          h("path", { d: "M12 2.8L20 9.8L12 16.8L4 9.8L12 2.8Z" }),
          h("path", { d: "M12 2.8v14M4 9.8h16" }),
          h("path", { d: "M12 16.8c0 2 2.4 2.2 2.4 4.2" })
        );
      case "stall":
        return h("svg", common,
          h("path", { d: "M3.5 9.2L5.5 4.8h13l2 4.4" }),
          h("path", { d: "M3.5 9.2c0 1.4 1.3 2.2 2.8 2.2s2.8-.8 2.8-2.2c0 1.4 1.3 2.2 2.9 2.2s2.9-.8 2.9-2.2c0 1.4 1.3 2.2 2.8 2.2s2.8-.8 2.8-2.2" }),
          h("path", { d: "M5.5 11.4V20M18.5 11.4V20M3.5 20h17M8.5 15.2h7" })
        );
      case "skewer":
        return h("svg", common,
          h("path", { d: "M4.5 19.5L19.5 4.5" }),
          h("rect", { x: "7.2", y: "11.2", width: "4.6", height: "4.6", rx: "1.2", transform: "rotate(-45 9.5 13.5)" }),
          h("circle", { cx: "14.2", cy: "9.8", r: "2.3" }),
          h("path", { d: "M6.5 8.5c0-1.4 1.2-2.2 1.2-3.4M10.5 6.2c0-1.2 1-1.8 1-2.8" })
        );
      case "tanghulu":
        return h("svg", common,
          h("path", { d: "M5 19L19 5" }),
          h("circle", { cx: "9.2", cy: "14.8", r: "2.4" }),
          h("circle", { cx: "12.5", cy: "11.5", r: "2.4" }),
          h("circle", { cx: "15.8", cy: "8.2", r: "2.4" })
        );
      case "snowman":
        return h("svg", common,
          h("circle", { cx: "12", cy: "8.2", r: "3.2" }),
          h("circle", { cx: "12", cy: "16", r: "4.8" }),
          h("path", { d: "M9 5.3h6M10.2 5.3V3.5h3.6v1.8" }),
          h("path", { d: "M7.5 14.5L4.5 12.8M16.5 14.5l3-1.7" })
        );
      case "cottage":
        return h("svg", common,
          h("path", { d: "M3 10.5L12 4l9 6.5" }),
          h("path", { d: "M5.5 10v9.5h13V10" }),
          h("path", { d: "M10 19.5v-5h4v5" }),
          h("path", { d: "M2.5 10.5c1.5-.3 2.5-.8 3-1.3M21.5 10.5c-1.5-.3-2.5-.8-3-1.3" })
        );
      case "shavedice":
        return h("svg", common,
          h("path", { d: "M4.5 13h15l-1.8 5.2a2 2 0 0 1-1.9 1.3H8.2a2 2 0 0 1-1.9-1.3L4.5 13z" }),
          h("path", { d: "M9 19.5v2h6v-2" }),
          h("path", { d: "M5.5 13C6.2 8.2 9 5.5 12 5.5s5.8 2.7 6.5 7.5" }),
          h("path", { d: "M7.5 10.5c1.5 1.2 3 .8 4.5 0s3-1.2 4.5 0" }),
          h("path", { d: "M14.5 6.8L17.8 3.5" })
        );
      case "candy":
        return h("svg", common,
          h("rect", { x: "7.5", y: "7.5", width: "9", height: "9", rx: "4.2", transform: "rotate(-35 12 12)" }),
          h("path", { d: "M6.5 15.8L3.5 17.5l1.2 3 3-1.7M17.5 8.2l3-1.7-1.2-3-3 1.7" }),
          h("path", { d: "M9.8 10.4c1.2-.8 2.8-.6 3.8.6" })
        );
      case "pastry":
        return h("svg", common,
          h("path", { d: "M12 4.5c2 0 3.2 1.2 3.5 2.5 1.3.3 2.5 1.5 2.5 3.5s-1.2 3.2-2.5 3.5c-.3 1.3-1.5 2.5-3.5 2.5s-3.2-1.2-3.5-2.5C7.2 13.7 6 12.5 6 10.5S7.2 7.3 8.5 7C8.8 5.7 10 4.5 12 4.5z" }),
          h("circle", { cx: "12", cy: "10.5", r: "2.2" }),
          h("path", { d: "M5 18.5h14" })
        );
      case "kitchen":
        return h("svg", common,
          h("path", { d: "M4.5 12.5h15c0 4.2-3.2 7-7.5 7s-7.5-2.8-7.5-7z" }),
          h("path", { d: "M2.5 12.5h2M19.5 12.5h2" }),
          h("path", { d: "M9 8.5c0-1.2 1-2 1-3M12 8c0-1.2 1-2 1-3M15 8.5c0-1.2 1-2 1-3" })
        );
      case "sauce":
        return h("svg", common,
          h("path", { d: "M8.5 5.5h7v2.5c2.2 1.2 3.5 3.4 3.5 6.2 0 3.2-2.2 5.3-7 5.3s-7-2.1-7-5.3c0-2.8 1.3-5 3.5-6.2V5.5z" }),
          h("path", { d: "M7.5 5.5h9M9 12.5h6M9.5 15.2h5" })
        );
      case "soap":
        return h("svg", common,
          h("rect", { x: "3.5", y: "8.5", width: "17", height: "10.5", rx: "4.5" }),
          h("path", { d: "M7.8 13.8c1.6-1.6 4.8-1.6 6.4 0" }),
          h("circle", { cx: "17.8", cy: "5.2", r: "1.6" }),
          h("circle", { cx: "13.4", cy: "4.6", r: "1.0" })
        );
      case "plus":
        return h("svg", common,
          h("path", { d: "M12 6v12M6 12h12" })
        );
      default:
        return h("svg", common,
          h("path", { d: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" })
        );
    }
  }

  // ==================== 3. Main Fullscreen App: 东汉工坊 ====================

  function HanWorkshopAppPage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useState = React.useState;
    var useRef = React.useRef;
    var useCallback = React.useCallback;

    var onClose = props && (props.onClose || props.onBack);
    var [slots, setSlots] = useState(function () { return getWorkshops(); });
    var [activeSlotId, setActiveSlotId] = useState(null);
    var activeSlotIdRef = useRef(null);
    activeSlotIdRef.current = activeSlotId;
    var handleCloseActiveSlot = useCallback(function () {
      setActiveSlotId(null);
    }, []);
    var catalogEng = global.HanWorkshopCatalogEngine || null;
    var initCatalog = (catalogEng && typeof catalogEng.loadSessionState === "function")
      ? catalogEng.loadSessionState()
      : { category: "all", query: "" };
    var [searchOpen, setSearchOpen] = useState(function () { return Boolean(initCatalog.query); });
    var [searchQuery, setSearchQuery] = useState(function () { return initCatalog.query || ""; });
    var [activeCategory, setActiveCategory] = useState(function () { return initCatalog.category || "all"; });
    var searchInputRef = useRef(null);
    var [toast, setToast] = useState("");
    var [auras, setAuras] = useState(function () {
      return (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.getActiveAuras === "function")
        ? global.HanWorkshopAuraEngine.getActiveAuras()
        : [];
    });

    function refreshAuras(force) {
      // 子工坊全屏运行期间跳过后台轮询重渲染，避免引起子宿主组件反复重渲染
      if (!force && activeSlotIdRef.current) return;
      if (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.getActiveAuras === "function") {
        setAuras(global.HanWorkshopAuraEngine.getActiveAuras());
      } else {
        setAuras([]);
      }
    }

    useEffect(function () {
      var onReg = function () { setSlots(getWorkshops()); };
      var onAura = function () { refreshAuras(false); };
      global.addEventListener("milvus-han-workshop-registry-changed", onReg);
      global.addEventListener("milvus-workshop-aura-changed", onAura);
      var iv = setInterval(function () { refreshAuras(false); }, 60000);
      return function () {
        global.removeEventListener("milvus-han-workshop-registry-changed", onReg);
        global.removeEventListener("milvus-workshop-aura-changed", onAura);
        clearInterval(iv);
      };
    }, []);

    useEffect(function () {
      if (!activeSlotId) refreshAuras(true);
    }, [activeSlotId]);

    useEffect(function () {
      if (catalogEng && typeof catalogEng.saveSessionState === "function") {
        catalogEng.saveSessionState({ category: activeCategory, query: searchQuery });
      }
    }, [activeCategory, searchQuery]);

    useEffect(function () {
      if (searchOpen && searchInputRef.current && typeof searchInputRef.current.focus === "function") {
        setTimeout(function () {
          if (searchInputRef.current) searchInputRef.current.focus();
        }, 30);
      }
    }, [searchOpen]);

    function flashToast(msg) {
      setToast(msg);
      setTimeout(function () {
        setToast(function (cur) { return cur === msg ? "" : cur; });
      }, 2200);
    }

    var activeSlot = activeSlotId
      ? slots.find(function (s) { return s.id === activeSlotId; })
      : null;

    // If a registered sub-workshop component is active, render it fullscreen with stable back handler
    if (activeSlot && typeof activeSlot.component === "function") {
      return h(activeSlot.component, {
        onBack: handleCloseActiveSlot,
        onClose: handleCloseActiveSlot
      });
    }

    var catalogResult = (catalogEng && typeof catalogEng.filterSlots === "function")
      ? catalogEng.filterSlots(slots, { category: activeCategory, query: searchQuery })
      : { items: slots, totalInAll: slots.length, categoryCounts: { all: slots.length, food: 0, craft: 0, other: 0 } };
    var visibleSlots = catalogResult.items || [];
    var categoryList = (catalogEng && Array.isArray(catalogEng.CATEGORIES))
      ? catalogEng.CATEGORIES
      : [
          { id: "all", label: "全部" },
          { id: "food", label: "饮食" },
          { id: "craft", label: "手工" },
          { id: "other", label: "其他" }
        ];
    var hasActiveQuery = Boolean(String(searchQuery || "").trim());

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 1010,
          background: "#EBF0F2",
          color: "#1B5648",
          display: "flex",
          flexDirection: "column",
          fontFamily: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
          overflow: "hidden"
        }
      },

      // Top Minimalist Header (Left bold stacked title, Right neumorphic search toggle)
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "max(26px, calc(env(safe-area-inset-top) + 14px)) 24px 12px",
            flexShrink: 0
          }
        },
        h(
          "div",
          null,
          h(
            "div",
            {
              style: {
                fontSize: "20px",
                fontWeight: 900,
                letterSpacing: "1.6px",
                color: "#1A5648",
                lineHeight: 1.15
              }
            },
            "东汉工坊"
          ),
          h(
            "div",
            {
              style: {
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "2.2px",
                color: "#43786B",
                marginTop: "3px"
              }
            },
            "HAN WORKSHOP"
          )
        ),
        h(
          "div",
          { style: { position: "relative" } },
          h(
            "button",
            {
              type: "button",
              onClick: function () { setSearchOpen(function (v) { return !v; }); },
              title: searchOpen ? "收起搜索栏" : "搜索东汉工坊",
              "aria-label": searchOpen ? "收起搜索栏" : "搜索东汉工坊",
              style: {
                position: "relative",
                width: "40px",
                height: "40px",
                border: "none",
                borderRadius: "12px",
                background: "#EBF0F2",
                boxShadow: searchOpen
                  ? "inset 3px 3px 7px rgba(173, 188, 194, 0.55), inset -3px -3px 7px rgba(255, 255, 255, 0.9)"
                  : "-4px -4px 10px rgba(255, 255, 255, 0.88), 4px 4px 10px rgba(173, 188, 194, 0.44)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }
            },
            WorkshopIcon(h, "search", { size: 20, color: "#1A5648", strokeWidth: 2.1 }),
            !searchOpen && hasActiveQuery && h("span", {
              style: {
                position: "absolute",
                top: "7px",
                right: "7px",
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background: "#268C73"
              }
            })
          )
        )
      ),

      // 可折叠雾白凹陷搜索框（点击右上搜索按钮展开）
      searchOpen && h(
        "div",
        {
          style: {
            padding: "0 22px 10px",
            flexShrink: 0
          }
        },
        h(
          "div",
          {
            style: {
              maxWidth: "420px",
              margin: "0 auto",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "0 12px",
              height: "38px",
              borderRadius: "14px",
              background: "#E8EEF0",
              boxShadow: "inset 3px 3px 7px rgba(173, 188, 194, 0.52), inset -3px -3px 7px rgba(255, 255, 255, 0.9)"
            }
          },
          WorkshopIcon(h, "search", { size: 15, color: "#4D7E72", strokeWidth: 2 }),
          h("input", {
            ref: searchInputRef,
            type: "text",
            value: searchQuery,
            placeholder: "搜工坊或别名，如：香皂、瓷器、风筝、做饭…",
            onChange: function (e) { setSearchQuery(e.target.value); },
            onKeyDown: function (e) {
              if (e.key === "Escape") {
                if (searchQuery) setSearchQuery("");
                else setSearchOpen(false);
              }
            },
            style: {
              flex: 1,
              minWidth: 0,
              border: "none",
              outline: "none",
              background: "transparent",
              color: "#1A5648",
              fontSize: "13px",
              fontWeight: 600,
              fontFamily: "inherit"
            }
          }),
          hasActiveQuery && h(
            "button",
            {
              type: "button",
              onClick: function () { setSearchQuery(""); },
              title: "清空搜索词",
              style: {
                width: "22px",
                height: "22px",
                border: "none",
                borderRadius: "50%",
                background: "rgba(26, 86, 72, 0.1)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                padding: 0,
                flexShrink: 0
              }
            },
            WorkshopIcon(h, "close", { size: 12, color: "#1A5648", strokeWidth: 2.2 })
          )
        )
      ),

      // 雾白新拟态分类筛选胶囊栏（全部 / 饮食 / 手工 / 其他）
      h(
        "div",
        {
          style: {
            padding: "0 22px 12px",
            flexShrink: 0
          }
        },
        h(
          "div",
          {
            style: {
              maxWidth: "420px",
              margin: "0 auto",
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: "8px"
            }
          },
          categoryList.map(function (cat) {
            var isAct = activeCategory === cat.id;
            var cnt = (catalogResult.categoryCounts && typeof catalogResult.categoryCounts[cat.id] === "number")
              ? catalogResult.categoryCounts[cat.id]
              : 0;
            return h(
              "button",
              {
                key: cat.id,
                type: "button",
                onClick: function () { setActiveCategory(cat.id); },
                style: {
                  height: "32px",
                  border: isAct ? "1px solid rgba(30, 95, 80, 0.25)" : "1px solid rgba(255, 255, 255, 0.72)",
                  borderRadius: "999px",
                  background: isAct ? "#1E5F50" : "#EDF2F4",
                  color: isAct ? "#F2F7F6" : "#3A6E62",
                  boxShadow: isAct
                    ? "0 4px 10px rgba(26, 86, 72, 0.24)"
                    : "-3px -3px 7px rgba(255, 255, 255, 0.88), 3px 3px 7px rgba(173, 188, 194, 0.42)",
                  fontSize: "12px",
                  fontWeight: 700,
                  fontFamily: "inherit",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "4px",
                  cursor: "pointer",
                  transition: "all 0.16s ease",
                  padding: "0 6px",
                  whiteSpace: "nowrap"
                }
              },
              h("span", null, cat.label),
              h("span", {
                style: {
                  fontSize: "10px",
                  opacity: isAct ? 0.85 : 0.65,
                  fontWeight: 700
                }
              }, String(cnt))
            );
          })
        )
      ),

      // 随身感官余韵状态条（仅在有活跃槽位时展示，零 Emoji，一键可清）
      auras.length > 0 && h(
        "div",
        {
          style: {
            padding: "0 22px 10px",
            flexShrink: 0
          }
        },
        h(
          "div",
          {
            style: {
              maxWidth: "420px",
              margin: "0 auto",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "6px"
            }
          },
          auras.map(function (a) {
            var tag = a.slot === "perfume" ? "香水" : (a.slot === "sachet" ? "香囊" : (a.slot === "soap" ? "皂香" : "食韵"));
            var clearMsg = a.slot === "perfume"
              ? "已散去腕间香水余香"
              : (a.slot === "sachet"
                ? "已取下衣襟香囊"
                : (a.slot === "soap" ? "已散去沐浴皂香余韵" : "已清去食饮余味"));
            return h(
              "span",
              {
                key: a.slot,
                style: {
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "4px 8px 4px 10px",
                  borderRadius: "999px",
                  background: "#EBF0F2",
                  boxShadow: "-3px -3px 7px rgba(255, 255, 255, 0.88), 3px 3px 7px rgba(173, 188, 194, 0.42)",
                  fontSize: "11px",
                  color: "#1B5648",
                  fontWeight: 600,
                  maxWidth: "100%"
                }
              },
              h(
                "span",
                { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "220px" } },
                tag + " · 《" + a.itemName + "》" + a.stage
              ),
              h(
                "button",
                {
                  type: "button",
                  title: "清除此余韵",
                  onClick: function () {
                    if (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.clearAura === "function") {
                      global.HanWorkshopAuraEngine.clearAura(a.slot);
                    }
                    refreshAuras(true);
                    flashToast(clearMsg);
                  },
                  style: {
                    border: "none",
                    background: "rgba(27, 86, 72, 0.1)",
                    color: "#1B5648",
                    width: "16px",
                    height: "16px",
                    borderRadius: "999px",
                    fontSize: "11px",
                    lineHeight: "16px",
                    padding: 0,
                    cursor: "pointer",
                    flexShrink: 0
                  }
                },
                "×"
              )
            );
          })
        )
      ),

      // Main 2-Column Airy Neumorphic Card Grid (1:1 Reference Layout)
      h(
        "div",
        {
          style: {
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: "8px 22px max(34px, env(safe-area-inset-bottom))"
          }
        },
        visibleSlots.length === 0
          ? h(
              "div",
              {
                style: {
                  maxWidth: "420px",
                  margin: "24px auto 0",
                  padding: "28px 20px",
                  borderRadius: "22px",
                  background: "#EDF2F4",
                  boxShadow: "inset 4px 4px 10px rgba(176, 191, 197, 0.34), inset -4px -4px 10px rgba(255, 255, 255, 0.85)",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "12px"
                }
              },
              h(
                "div",
                { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A6E62" } },
                hasActiveQuery
                  ? ("当前分类下未找到与「" + searchQuery.trim() + "」相关的工坊")
                  : "该分类下暂无入驻工坊"
              ),
              activeCategory !== "all" && catalogResult.totalInAll > 0
                ? h(
                    "button",
                    {
                      type: "button",
                      onClick: function () { setActiveCategory("all"); },
                      style: {
                        border: "none",
                        borderRadius: "999px",
                        padding: "8px 18px",
                        background: "#1E5F50",
                        color: "#F2F7F6",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                        boxShadow: "0 4px 10px rgba(26, 86, 72, 0.22)"
                      }
                    },
                    "在全部工坊中查看这 " + catalogResult.totalInAll + " 项"
                  )
                : hasActiveQuery && h(
                    "button",
                    {
                      type: "button",
                      onClick: function () { setSearchQuery(""); },
                      style: {
                        border: "none",
                        borderRadius: "999px",
                        padding: "8px 18px",
                        background: "#EDF2F4",
                        color: "#1E5F50",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer",
                        boxShadow: "-3px -3px 7px rgba(255, 255, 255, 0.9), 3px 3px 7px rgba(173, 188, 194, 0.42)"
                      }
                    },
                    "清空搜索词"
                  )
            )
          : h(
              "div",
              {
                style: {
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "20px",
                  maxWidth: "420px",
                  margin: "0 auto"
                }
              },
              visibleSlots.map(function (slot) {
            var isEmpty = slot.status === "empty";
            var isReady = slot.status === "ready" && typeof slot.component === "function";

            return h(
              "button",
              {
                key: slot.id,
                type: "button",
                onClick: function () {
                  if (isReady) {
                    setActiveSlotId(slot.id);
                  } else if (isEmpty) {
                    flashToast("该工位已预留，静候新造物玩法入驻");
                  } else {
                    flashToast("「" + slot.title + "」正在筹备打磨中，敬请期待");
                  }
                },
                style: {
                  position: "relative",
                  aspectRatio: "1 / 1.04",
                  borderRadius: "24px",
                  border: isEmpty ? "1.5px dashed rgba(30, 95, 80, 0.22)" : "1px solid rgba(255, 255, 255, 0.65)",
                  background: isEmpty ? "rgba(235, 240, 242, 0.65)" : "#EDF2F4",
                  boxShadow: isEmpty
                    ? "inset 4px 4px 10px rgba(176, 191, 197, 0.28), inset -4px -4px 10px rgba(255, 255, 255, 0.72)"
                    : "-8px -8px 18px rgba(255, 255, 255, 0.92), 9px 9px 20px rgba(173, 188, 194, 0.45)",
                  padding: "20px 18px",
                  boxSizing: "border-box",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  alignItems: "stretch",
                  textAlign: "left",
                  cursor: "pointer",
                  transition: "transform 0.16s ease, box-shadow 0.16s ease"
                }
              },
              // Top-right crisp vector icon (1:1 reference placement)
              h(
                "div",
                {
                  style: {
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start"
                  }
                },
                isReady
                  ? h("span", {
                      style: {
                        width: "7px",
                        height: "7px",
                        borderRadius: "50%",
                        background: "#268C73",
                        marginTop: "4px"
                      }
                    })
                  : h("span", null),
                WorkshopIcon(h, slot.icon, {
                  size: 30,
                  color: isEmpty ? "rgba(30, 95, 80, 0.34)" : "#1E5F50",
                  strokeWidth: 1.75
                })
              ),

              // Bottom-left stacked title + airy subtitle (1:1 reference placement)
              h(
                "div",
                null,
                h(
                  "div",
                  {
                    style: {
                      fontSize: "15.5px",
                      fontWeight: 800,
                      color: isEmpty ? "rgba(26, 86, 72, 0.46)" : "#1D5B4D",
                      lineHeight: 1.35,
                      letterSpacing: "0.4px"
                    }
                  },
                  slot.title
                ),
                h(
                  "div",
                  {
                    style: {
                      fontSize: "11.5px",
                      fontWeight: 600,
                      color: isEmpty ? "rgba(67, 120, 107, 0.42)" : "#56857A",
                      marginTop: "3px",
                      letterSpacing: "0.3px"
                    }
                  },
                  isReady ? slot.subtitle : (isEmpty ? "待启封空位" : slot.subtitle + " · 筹备中")
                )
              )
            );
          })
        )
      ),

      // Subtle bottom return pill for easy one-handed exit on mobile
      h(
        "div",
        {
          style: {
            padding: "8px 24px max(18px, env(safe-area-inset-bottom))",
            display: "flex",
            justifyContent: "center",
            flexShrink: 0
          }
        },
        h(
          "button",
          {
            type: "button",
            onClick: onClose,
            style: {
              border: "none",
              borderRadius: "999px",
              padding: "8px 22px",
              background: "#EDF2F4",
              color: "#3A6E62",
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "1px",
              boxShadow: "-4px -4px 10px rgba(255, 255, 255, 0.9), 4px 4px 10px rgba(173, 188, 194, 0.42)",
              cursor: "pointer"
            }
          },
          "返回桌面"
        )
      ),

      // Minimal floating toast
      toast &&
        h(
          "div",
          {
            style: {
              position: "fixed",
              bottom: "74px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 1050,
              background: "rgba(26, 86, 72, 0.92)",
              color: "#F0F6F4",
              padding: "8px 18px",
              borderRadius: "999px",
              fontSize: "12px",
              fontWeight: 600,
              whiteSpace: "nowrap",
              boxShadow: "0 8px 20px rgba(26, 86, 72, 0.24)"
            }
          },
          toast
        )
    );
  }

  global.HanWorkshopApp = {
    version: "1.0.0",
    registerWorkshop: registerWorkshop,
    getWorkshops: getWorkshops,
    HanWorkshopAppPage: HanWorkshopAppPage
  };
  global.HanWorkshopAppPage = HanWorkshopAppPage;
})(typeof window !== "undefined" ? window : globalThis);
