/**
 * Milvus/han_workshop_catalog_engine.js
 * 「东汉工坊 · 分类筛选与口语别名检索引擎」（独立模块化引擎，零改动 app.min.js）
 *
 * 特性：
 * 1. 统一管理「全部 / 饮食 / 手工 / 其他」四大视图与全部 26 个现存工坊归类
 * 2. 四级归类优先级：显式 slot.category → 静态映射表 → 关键词启发式推断 → 默认 other（零侵入兼容未来新工坊）
 * 3. 口语/雅称/英文全量别名检索（多词空格 AND 匹配、忽略大小写）
 * 4. 实时分类计数 + 跨分类空态提示数据（totalInAll）+ sessionStorage 会话态记忆
 */
(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var SESSION_KEY = "milvus_han_workshop_catalog_v1";

  var CATEGORIES = [
    { id: "all", label: "全部" },
    { id: "food", label: "饮食" },
    { id: "craft", label: "手工" },
    { id: "other", label: "其他" }
  ];

  var VALID_CATEGORY_IDS = ["food", "craft", "other"];

  var CATEGORY_LABEL_MAP = {
    all: "全部",
    food: "饮食 美食 吃喝 饮品 甜品 料理",
    craft: "手工 造物 手作 工艺 调香 制器",
    other: "其他 经营 共居 场景"
  };

  // 全量 26 个现存工坊归类表
  var SLOT_CATEGORY_MAP = {
    // 饮食 (9)
    cake: "food",
    drink: "food",
    skewer: "food",
    tanghulu: "food",
    shavedice: "food",
    candy: "food",
    pastry: "food",
    kitchen: "food",
    sauce: "food",

    // 手工 (14)
    sachet: "craft",
    perfume: "craft",
    soap: "craft",
    lacquer: "craft",
    slot_5: "craft",
    slot_6: "craft",
    umbrella: "craft",
    tassel: "craft",
    scabbard: "craft",
    bead: "craft",
    fan: "craft",
    jewelry: "craft",
    lantern: "craft",
    kite: "craft",

    // 其他 (3)
    night_stall: "other",
    snowman: "other",
    cottage: "other"
  };

  // 白话 / 雅称 / 英文检索别名词库
  var SEARCH_ALIASES = {
    cake: "蛋糕 抹面 奶油 甜品 烘焙 cake",
    drink: "饮品 奶茶 调酒 喝的 茶饮 果汁 咖啡 drink",
    skewer: "烤串 烧烤 撸串 炭烤 串串 skewer bbq",
    tanghulu: "糖葫芦 冰糖葫芦 山楂 糖衣 tanghulu",
    shavedice: "冰沙 刨冰 雪冰 冰菓 绵绵冰 夏日 shavedice",
    candy: "糖果 糖艺 软糖 硬糖 棒棒糖 甜食 candy",
    pastry: "糕点 点心 茶点 中式点心 古法点心 酥饼 pastry",
    kitchen: "厨房 炒菜 做饭 烹饪 中华小厨房 料理 菜肴 kitchen cook",
    sauce: "酱料 研酱 豆豉 鱼醢 蟹胥 调味酱 百味酱坊 sauce",

    sachet: "香囊 香包 荷包 佩香 刺绣 织造 sachet",
    perfume: "香水 调香 调香台 香氛 精油 留香 perfume",
    soap: "皂角 香皂 肥皂 制皂 香氛皂 沐浴皂 手工皂 soap",
    lacquer: "瓷器 陶瓷 陶艺 施釉 拉坯 器物绘彩 青瓷 porcelain lacquer",
    slot_5: "棉花手作 棉花娃娃 捏娃 魂魂捏捏 3D 玩偶 娃娃 doll plush",
    slot_6: "百宝匣 宝匣 首饰盒 妆匣 漆盒 盒匣 box treasurebox",
    umbrella: "油纸伞 纸伞 雨伞 伞坊 云裳伞坊 umbrella",
    tassel: "流苏 剑穗 挂饰 玉佩 穗子 云汉流苏 tassel",
    scabbard: "刀鞘 剑鞘 锦鞘 兵器 鞘饰 云章锦鞘 scabbard",
    bead: "串珠 手链 珠串 水晶 珠玑 琳琅珠玑 bead",
    fan: "扇子 团扇 折扇 扇艺 清风月魄 fan",
    jewelry: "珠宝 首饰 金银 花丝 发簪 耳饰 琳琅金银 jewelry",
    lantern: "花灯 灯笼 上元 元宵 宫灯 云华灯坊 lantern",
    kite: "风筝 纸鸢 放风筝 云鸢工坊 kite",

    night_stall: "夜市 夜市摊 摆摊 烧烤摊 经营 赚钱 stall night",
    snowman: "雪人 堆雪人 冬日 雪景 雪人坊 snowman",
    cottage: "栖霞小筑 小筑 小院 庄园 种田 3D 共居 庭院 cottage"
  };

  var FOOD_HINT_RE = /蛋糕|饮品|奶茶|调酒|烤串|烧烤|糖葫芦|冰沙|刨冰|糖果|糕点|点心|厨房|炒菜|酱|茶|酒|面|饭|菜|吃|喝|食|甜品|food|drink|cake|kitchen|sauce|pastry|candy/i;
  var CRAFT_HINT_RE = /香囊|调香|香水|皂|瓷|陶|漆|娃|捏|匣|盒|伞|流苏|剑穗|刀鞘|剑鞘|串珠|扇|珠宝|金银|花灯|纸鸢|风筝|绣|绘|手作|手工|craft|soap|perfume|sachet|fan|kite|lantern|jewelry|bead|umbrella/i;

  function resolveCategory(slot) {
    if (!slot || typeof slot !== "object") return "other";
    if (slot.category && VALID_CATEGORY_IDS.indexOf(slot.category) >= 0) {
      return slot.category;
    }
    var id = String(slot.id || "");
    if (id && SLOT_CATEGORY_MAP[id]) {
      return SLOT_CATEGORY_MAP[id];
    }
    var text = [slot.title, slot.subtitle, slot.id, slot.icon].filter(Boolean).join(" ");
    if (FOOD_HINT_RE.test(text)) return "food";
    if (CRAFT_HINT_RE.test(text)) return "craft";
    return "other";
  }

  function buildSearchHaystack(slot) {
    if (!slot || typeof slot !== "object") return "";
    var cat = resolveCategory(slot);
    var id = String(slot.id || "");
    return [
      slot.title || "",
      slot.subtitle || "",
      id,
      slot.icon || "",
      CATEGORY_LABEL_MAP[cat] || "",
      SEARCH_ALIASES[id] || "",
      Array.isArray(slot.keywords) ? slot.keywords.join(" ") : (slot.keywords || "")
    ].join(" ").toLowerCase();
  }

  function matchesQuery(slot, rawQuery) {
    var q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return true;
    var tokens = q.split(/\s+/).filter(Boolean);
    if (!tokens.length) return true;
    var haystack = buildSearchHaystack(slot);
    for (var i = 0; i < tokens.length; i++) {
      if (haystack.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  function getCategoryCounts(slots, rawQuery) {
    var counts = { all: 0, food: 0, craft: 0, other: 0 };
    var list = Array.isArray(slots) ? slots : [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!matchesQuery(s, rawQuery)) continue;
      var cat = resolveCategory(s);
      counts.all += 1;
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }

  function filterSlots(slots, opts) {
    var list = Array.isArray(slots) ? slots : [];
    var o = opts || {};
    var category = (o.category && (o.category === "all" || VALID_CATEGORY_IDS.indexOf(o.category) >= 0))
      ? o.category
      : "all";
    var query = String(o.query || "").trim();

    var allMatched = [];
    var items = [];
    var counts = { all: 0, food: 0, craft: 0, other: 0 };

    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!matchesQuery(s, query)) continue;
      var cat = resolveCategory(s);
      counts.all += 1;
      counts[cat] = (counts[cat] || 0) + 1;
      allMatched.push(s);
      if (category === "all" || cat === category) {
        items.push(s);
      }
    }

    return {
      items: items,
      totalInAll: allMatched.length,
      categoryCounts: counts
    };
  }

  function loadSessionState() {
    try {
      if (global.sessionStorage) {
        var raw = global.sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return {
              category: (parsed.category === "all" || VALID_CATEGORY_IDS.indexOf(parsed.category) >= 0) ? parsed.category : "all",
              query: typeof parsed.query === "string" ? parsed.query : ""
            };
          }
        }
      }
    } catch (_) {}
    return { category: "all", query: "" };
  }

  function saveSessionState(state) {
    try {
      if (global.sessionStorage && state) {
        global.sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          category: state.category || "all",
          query: String(state.query || "")
        }));
      }
    } catch (_) {}
  }

  global.HanWorkshopCatalogEngine = {
    version: VERSION,
    CATEGORIES: CATEGORIES,
    SLOT_CATEGORY_MAP: SLOT_CATEGORY_MAP,
    SEARCH_ALIASES: SEARCH_ALIASES,
    resolveCategory: resolveCategory,
    matchesQuery: matchesQuery,
    getCategoryCounts: getCategoryCounts,
    filterSlots: filterSlots,
    loadSessionState: loadSessionState,
    saveSessionState: saveSessionState
  };
})(typeof window !== "undefined" ? window : globalThis);

