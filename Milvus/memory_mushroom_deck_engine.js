/**
 * Milvus/memory_mushroom_deck_engine.js
 * 「修武扬文 · 记忆训练」躬耕南阳蘑菇牌面与极简矢量图标独立引擎
 *
 * 架构特性：
 * - 收录「躬耕南阳-蘑菇不加底」去重精选的 90 款大号高清无底 PNG，分为 8 大主题卡池（每池 12 款不撞脸）
 * - 卡背采用「幼菌.png」柔光印记，开局并发预加载本关图片防闪烁
 * - 提供极简单色手绘矢量 SVG 图标，彻底清零记忆训练页面所有 Emoji
 * - 兼容浏览器全局 window.MemoryMushroomDeckEngine 与 Node CommonJS
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MemoryMushroomDeckEngine = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var ASSET_DIR = "./躬耕南阳-蘑菇不加底";
  var CARD_BACK_FILE = "幼菌.png";

  function buildSrc(file) {
    return encodeURI(ASSET_DIR + "/" + file);
  }

  var RAW_DECKS = [
    {
      name: "猫爪幽灵菌",
      items: [
        { name: "傲娇猫爪菌", file: "巨大傲娇猫爪菌.png" },
        { name: "凑凑猫爪菌", file: "巨大凑凑猫爪菌.png" },
        { name: "撞色猫爪菌", file: "巨大撞色猫爪菌.png" },
        { name: "暗黑猫爪菌", file: "巨大暗黑猫爪菌.png" },
        { name: "红温猫爪菌", file: "巨大红温猫爪菌.png" },
        { name: "萌萌猫爪菌", file: "巨大萌萌猫爪菌.png" },
        { name: "一口见阿祖", file: "大号一口见阿祖幽灵菌.png" },
        { name: "冰山幽灵菌", file: "大号冰山幽灵菌.png" },
        { name: "幻象幽灵菌", file: "大号幻象幽灵菌.png" },
        { name: "挑染幽灵菌", file: "大号挑染幽灵菌.png" },
        { name: "暗黑幽灵菌", file: "大号暗黑幽灵菌.png" },
        { name: "蓝天白云菌", file: "大号蓝天白云幽灵菌.png" }
      ]
    },
    {
      name: "鹿角珊瑚菌",
      items: [
        { name: "二刺螈鹿角", file: "巨型二刺螈鹿角菌.png" },
        { name: "应援棒鹿角", file: "巨体应援棒鹿角菌.png" },
        { name: "深渊鹿角菌", file: "巨体深渊鹿角菌.png" },
        { name: "碧玉鹿角菌", file: "巨体碧玉鹿角菌.png" },
        { name: "素描鹿角菌", file: "巨体素描鹿角菌.png" },
        { name: "蔫蔫鹿角菌", file: "巨体蔫蔫鹿角菌.png" },
        { name: "公孙珊珊瑚", file: "膨胀公孙珊珊瑚菌.png" },
        { name: "张邰珊瑚菌", file: "膨胀张邰珊瑚菌.png" },
        { name: "戏学珊瑚菌", file: "膨胀戏学珊瑚菌.png" },
        { name: "董奉珊瑚菌", file: "膨胀董奉珊瑚菌.png" },
        { name: "贾诩珊瑚菌", file: "膨胀贾诩珊瑚菌.png" },
        { name: "陈登珊瑚菌", file: "膨胀陈登珊瑚菌.png" }
      ]
    },
    {
      name: "刺头草帽菌",
      items: [
        { name: "善良刺头菌", file: "巨巨善良刺头菌.png" },
        { name: "太白金星刺", file: "巨巨太白金星刺头菌.png" },
        { name: "寒冰刺头菌", file: "巨巨寒冰刺头菌.png" },
        { name: "荧光刺头菌", file: "巨巨荧光刺头菌.png" },
        { name: "邪恶刺头菌", file: "巨巨邪恶刺头菌.png" },
        { name: "魔法少女刺", file: "巨巨魔法少女刺头菌.png" },
        { name: "健美草帽菌", file: "大健美草帽菌.png" },
        { name: "恶毒草帽菌", file: "大恶毒草帽菌.png" },
        { name: "斑比草帽菌", file: "大斑比草帽菌.png" },
        { name: "洁癖草帽菌", file: "大洁癖草帽菌.png" },
        { name: "老土草帽菌", file: "大老土草帽菌.png" },
        { name: "蓝瘦草帽菌", file: "大蓝瘦草帽菌.png" }
      ]
    },
    {
      name: "菜菜喇叭菌",
      items: [
        { name: "幽州菜菜菌", file: "大型幽州菜菜菌.png" },
        { name: "椰椰菜菜菌", file: "大型椰椰菜菜菌.png" },
        { name: "水平太菜菌", file: "大型水平太菜菜菌.png" },
        { name: "老菜菜菌", file: "大型老菜菜菌.png" },
        { name: "裂开菜菜菌", file: "大型裂开菜菜菌.png" },
        { name: "西凉菜菜菌", file: "大型西凉菜菜菌.png" },
        { name: "夕阳喇叭菌", file: "特大夕阳喇叭菌.png" },
        { name: "封心锁爱菌", file: "特大封心锁爱喇叭菌.png" },
        { name: "超火爆喇叭", file: "特大超火爆喇叭菌.png" },
        { name: "陷阵营喇叭", file: "特大陷阵营喇叭菌.png" },
        { name: "青春痘喇叭", file: "特大青春痘喇叭菌.png" },
        { name: "黄金喇叭菌", file: "特大黄金喇叭菌.png" }
      ]
    },
    {
      name: "灵芝地星菌",
      items: [
        { name: "滞销美灵芝", file: "硕大滞销美灵芝.png" },
        { name: "潮人美灵芝", file: "硕大潮人美灵芝.png" },
        { name: "瘦身美灵芝", file: "硕大瘦身美灵芝.png" },
        { name: "红颜美灵芝", file: "硕大红颜美灵芝.png" },
        { name: "苍白美灵芝", file: "硕大苍白美灵芝.png" },
        { name: "阴湿美灵芝", file: "硕大阴湿美灵芝.png" },
        { name: "朴素地星菌", file: "巨型朴素地星菌.png" },
        { name: "森系地星菌", file: "巨型森系地星菌.png" },
        { name: "粉毛地星菌", file: "巨型粉毛地星菌.png" },
        { name: "荷塘夜色菌", file: "巨型荷塘夜色地星菌.png" },
        { name: "轻骑兵地星", file: "巨型轻骑兵地星菌.png" },
        { name: "黄花菜地星", file: "巨型黄花菜地星菌.png" }
      ]
    },
    {
      name: "宝石鸟巢菌",
      items: [
        { name: "坏种宝石菌", file: "庞大坏种宝石菌.png" },
        { name: "夜光宝石菌", file: "庞大夜光宝石菌.png" },
        { name: "番茄炒蛋菌", file: "庞大番茄炒蛋宝石菌.png" },
        { name: "白切黑宝石", file: "庞大白切黑宝石菌.png" },
        { name: "躺板板宝石", file: "庞大躺板板宝石菌.png" },
        { name: "酥酪宝石菌", file: "庞大酥酪宝石菌.png" },
        { name: "不可燃鸟巢", file: "超大型不可燃鸟巢菌.png" },
        { name: "五彩豆鸟巢", file: "超大型五彩豆鸟巢菌.png" },
        { name: "厨余鸟巢菌", file: "超大型厨余鸟巢菌.png" },
        { name: "可燃鸟巢菌", file: "超大型可燃鸟巢菌.png" },
        { name: "木桩鸟巢菌", file: "超大型木桩鸟巢菌.png" },
        { name: "陶瓷鸟巢菌", file: "超大型陶瓷鸟巢菌.png" }
      ]
    },
    {
      name: "竹荪泡泡菌",
      items: [
        { name: "墨鱼丸竹荪", file: "浓厚墨鱼丸竹荪.png" },
        { name: "猪肉味竹荪", file: "浓厚猪肉味竹荪.png" },
        { name: "番茄味竹荪", file: "浓厚番茄味竹荪.png" },
        { name: "莲藕味竹荪", file: "浓厚莲藕味竹荪.png" },
        { name: "蓝莓味竹荪", file: "浓厚蓝莓味竹荪.png" },
        { name: "黄花菜竹荪", file: "浓厚黄花菜味竹荪.png" },
        { name: "亚健康泡泡", file: "超大亚健康泡泡菌.png" },
        { name: "实习泡泡菌", file: "超大实习泡泡菌.png" },
        { name: "新手泡泡菌", file: "超大新手泡泡菌.png" },
        { name: "看破一切菌", file: "超大看破一切泡泡菌.png" },
        { name: "菜色泡泡菌", file: "超大菜色泡泡菌.png" },
        { name: "过劳泡泡菌", file: "超大过劳泡泡菌.png" }
      ]
    },
    {
      name: "猴头百菌荟",
      items: [
        { name: "宅宅猴头菌", file: "超级宅宅猴头菌.png" },
        { name: "社牛猴头菌", file: "超级社牛猴头菌.png" },
        { name: "笨蛋猴头菌", file: "超级笨蛋猴头菌.png" },
        { name: "逃课猴头菌", file: "超级逃课猴头菌.png" },
        { name: "隐鸢阁猴头", file: "超级隐鸢阁冠名猴头菌.png" },
        { name: "高智商猴头", file: "超级高智商猴头菌.png" },
        { name: "陈登珊瑚菌", file: "膨胀陈登珊瑚菌.png" },
        { name: "一口见阿祖", file: "大号一口见阿祖幽灵菌.png" },
        { name: "番茄炒蛋菌", file: "庞大番茄炒蛋宝石菌.png" },
        { name: "红温猫爪菌", file: "巨大红温猫爪菌.png" },
        { name: "陷阵营喇叭", file: "特大陷阵营喇叭菌.png" },
        { name: "阴湿美灵芝", file: "硕大阴湿美灵芝.png" }
      ]
    }
  ];

  var MUSHROOM_MAP = {};
  var THEME_POOLS = RAW_DECKS.map(function (deck) {
    var names = deck.items.map(function (it) {
      if (!MUSHROOM_MAP[it.name]) {
        MUSHROOM_MAP[it.name] = {
          name: it.name,
          file: it.file,
          src: buildSrc(it.file)
        };
      }
      return it.name;
    });
    return { name: deck.name, list: names };
  });

  var _preloadCache = {};
  function preloadSrc(src) {
    if (!src || _preloadCache[src] || typeof Image === "undefined") return;
    try {
      var img = new Image();
      img.src = src;
      _preloadCache[src] = img;
    } catch (_) {}
  }

  function preloadStageCards(symbols) {
    preloadSrc(buildSrc(CARD_BACK_FILE));
    if (!Array.isArray(symbols)) return;
    for (var i = 0; i < symbols.length; i++) {
      var key = typeof symbols[i] === "string" ? symbols[i] : (symbols[i] && symbols[i].symbol);
      var item = MUSHROOM_MAP[key];
      if (item && item.src) preloadSrc(item.src);
    }
  }

  function getThemePools() {
    return THEME_POOLS;
  }

  function getMushroom(symbol) {
    return MUSHROOM_MAP[symbol] || null;
  }

  function getCardBackSrc() {
    return buildSrc(CARD_BACK_FILE);
  }

  function renderIcon(ReactObj, name, size, color) {
    var R = ReactObj || (typeof window !== "undefined" ? window.React : null);
    if (!R) return null;
    var s = size || 16;
    var c = color || "currentColor";
    var common = {
      width: s,
      height: s,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: c,
      strokeWidth: 1.9,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "inline-block", verticalAlign: "middle", flexShrink: 0 }
    };
    if (name === "auto") {
      return R.createElement("svg", common,
        R.createElement("path", { d: "M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" }),
        R.createElement("path", { d: "M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" })
      );
    }
    if (name === "user") {
      return R.createElement("svg", common,
        R.createElement("circle", { cx: 12, cy: 8, r: 4 }),
        R.createElement("path", { d: "M4.5 20a7.5 7.5 0 0 1 15 0" })
      );
    }
    if (name === "roster") {
      return R.createElement("svg", common,
        R.createElement("circle", { cx: 9, cy: 8.5, r: 3.2 }),
        R.createElement("path", { d: "M3.5 19a5.5 5.5 0 0 1 11 0" }),
        R.createElement("circle", { cx: 16.5, cy: 9.5, r: 2.5 }),
        R.createElement("path", { d: "M15.5 19a4.5 4.5 0 0 1 5.2-4.2" })
      );
    }
    if (name === "chat") {
      return R.createElement("svg", common,
        R.createElement("path", { d: "M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z" })
      );
    }
    if (name === "refresh") {
      return R.createElement("svg", common,
        R.createElement("path", { d: "M20 11a8 8 0 1 0 2 5.3" }),
        R.createElement("polyline", { points: "20 4 20 11 13 11" })
      );
    }
    if (name === "target") {
      return R.createElement("svg", common,
        R.createElement("circle", { cx: 12, cy: 12, r: 8.5 }),
        R.createElement("circle", { cx: 12, cy: 12, r: 4.5 }),
        R.createElement("circle", { cx: 12, cy: 12, r: 1.2, fill: c })
      );
    }
    if (name === "thinking") {
      return R.createElement("svg", common,
        R.createElement("path", { d: "M4 19l4.5-1.2L19 7.3a1.8 1.8 0 0 0-2.5-2.5L6 15.3 4 19z" })
      );
    }
    // default: mushroom card emblem
    return R.createElement("svg", common,
      R.createElement("path", { d: "M4 13a8 8 0 0 1 16 0z" }),
      R.createElement("path", { d: "M9.5 13v5.2a2.5 2.5 0 0 0 5 0V13" })
    );
  }

  function renderCardBack(ReactObj) {
    var R = ReactObj || (typeof window !== "undefined" ? window.React : null);
    if (!R) return null;
    return R.createElement(
      "div",
      {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "10%",
          boxSizing: "border-box"
        }
      },
      R.createElement("img", {
        src: getCardBackSrc(),
        alt: "幼菌卡背",
        draggable: false,
        style: {
          width: "56%",
          height: "56%",
          objectFit: "contain",
          opacity: 0.42,
          filter: "sepia(0.25) saturate(0.85)",
          pointerEvents: "none",
          userSelect: "none"
        }
      })
    );
  }

  function renderCardFace(ReactObj, symbol, opts) {
    var R = ReactObj || (typeof window !== "undefined" ? window.React : null);
    if (!R) return null;
    var item = MUSHROOM_MAP[symbol];
    var isMatched = Boolean(opts && opts.isMatched);
    if (!item) {
      return R.createElement(
        "span",
        { style: { fontSize: "0.82rem", fontWeight: "700", color: "#5D4037", textAlign: "center", padding: "0 4px" } },
        String(symbol || "")
      );
    }
    return R.createElement(
      "div",
      {
        style: {
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "5px 4px 4px",
          boxSizing: "border-box",
          gap: "2px"
        }
      },
      R.createElement("img", {
        src: item.src,
        alt: item.name,
        draggable: false,
        style: {
          width: "76%",
          height: "70%",
          objectFit: "contain",
          display: "block",
          pointerEvents: "none",
          userSelect: "none",
          filter: isMatched
            ? "drop-shadow(0 3px 6px rgba(92, 64, 42, 0.28)) brightness(1.03)"
            : "drop-shadow(0 3px 5px rgba(72, 52, 38, 0.22))"
        }
      }),
      R.createElement(
        "span",
        {
          style: {
            maxWidth: "94%",
            fontSize: "clamp(9px, 2.2vw, 11px)",
            lineHeight: 1.15,
            fontWeight: "600",
            color: "#5D4638",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            letterSpacing: "0.01em"
          }
        },
        item.name
      )
    );
  }

  return {
    ASSET_DIR: ASSET_DIR,
    CARD_BACK_FILE: CARD_BACK_FILE,
    THEME_POOLS: THEME_POOLS,
    MUSHROOM_MAP: MUSHROOM_MAP,
    getThemePools: getThemePools,
    getMushroom: getMushroom,
    getCardBackSrc: getCardBackSrc,
    preloadStageCards: preloadStageCards,
    renderCardBack: renderCardBack,
    renderCardFace: renderCardFace,
    renderIcon: renderIcon
  };
});

