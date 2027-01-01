/**
 * 躬耕南阳 · 菌林培育 — 成就（收集度奖励）30 条任务配置与进度评估模块
 * 独立挂载 window.MushroomAchievementData
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MushroomAchievementData = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var SHOP_ASSET = "躬耕南阳-背景/商店系统/";
  var PROP_ASSET = "躬耕南阳-背景/道具/";

  var REWARD_META = {
    sweetPotato: { id: "sweetPotato", type: "grocery", name: "白薯", img: SHOP_ASSET + "白薯.png" },
    bullet: { id: "bullet", type: "grocery", name: "子弹", img: SHOP_ASSET + "子弹.png" },
    fert_common: { id: "fert_common", type: "prop", name: "凡品化肥", img: PROP_ASSET + "凡品化肥.png" },
    fert_epic: { id: "fert_epic", type: "prop", name: "珍品化肥", img: PROP_ASSET + "珍品化肥.png" },
    nutr_common: { id: "nutr_common", type: "prop", name: "凡品营养液", img: PROP_ASSET + "凡品营养液.png" },
    nutr_epic: { id: "nutr_epic", type: "prop", name: "珍品营养液", img: PROP_ASSET + "珍品营养液.png" }
  };

  // 共计 30 条成就任务
  var ACHIEVEMENTS = [
    // 一、图鉴收集里程碑（10 条）
    { id: "dex_10", title: "初探菌林 · 收集 10 种菌子", metric: "dexTotal", target: 10, rewards: [{ id: "bullet", qty: 10 }, { id: "fert_common", qty: 1 }] },
    { id: "dex_20", title: "菌林新芽 · 收集 20 种菌子", metric: "dexTotal", target: 20, rewards: [{ id: "bullet", qty: 15 }, { id: "sweetPotato", qty: 2 }] },
    { id: "dex_40", title: "林间拾趣 · 收集 40 种菌子", metric: "dexTotal", target: 40, rewards: [{ id: "fert_common", qty: 2 }, { id: "nutr_common", qty: 1 }] },
    { id: "dex_60", title: "百菌初成 · 收集 60 种菌子", metric: "dexTotal", target: 60, rewards: [{ id: "bullet", qty: 20 }, { id: "sweetPotato", qty: 3 }] },
    { id: "dex_80", title: "繁茂菌庭 · 收集 80 种菌子", metric: "dexTotal", target: 80, rewards: [{ id: "fert_epic", qty: 1 }, { id: "nutr_common", qty: 2 }] },
    { id: "dex_100", title: "百菌图鉴 · 收集 100 种菌子", metric: "dexTotal", target: 100, rewards: [{ id: "bullet", qty: 25 }, { id: "nutr_epic", qty: 1 }] },
    { id: "dex_140", title: "南阳菌师 · 收集 140 种菌子", metric: "dexTotal", target: 140, rewards: [{ id: "fert_epic", qty: 2 }, { id: "sweetPotato", qty: 5 }] },
    { id: "dex_180", title: "灵芝满园 · 收集 180 种菌子", metric: "dexTotal", target: 180, rewards: [{ id: "bullet", qty: 30 }, { id: "nutr_epic", qty: 2 }] },
    { id: "dex_220", title: "菌林大宗师 · 收集 220 种菌子", metric: "dexTotal", target: 220, rewards: [{ id: "fert_epic", qty: 3 }, { id: "sweetPotato", qty: 6 }] },
    { id: "dex_260", title: "万菌归宗 · 收集 260 种菌子", metric: "dexTotal", target: 260, rewards: [{ id: "nutr_epic", qty: 3 }, { id: "bullet", qty: 40 }] },

    // 二、高阶与稀有菌子收集（6 条）
    { id: "king_1", title: "初见菌王 · 解锁 1 种三阶菌王", metric: "kingTotal", target: 1, rewards: [{ id: "fert_epic", qty: 1 }] },
    { id: "king_5", title: "菌王列阵 · 解锁 5 种三阶菌王", metric: "kingTotal", target: 5, rewards: [{ id: "nutr_epic", qty: 1 }, { id: "sweetPotato", qty: 3 }] },
    { id: "king_15", title: "群王俯首 · 解锁 15 种三阶菌王", metric: "kingTotal", target: 15, rewards: [{ id: "fert_epic", qty: 2 }, { id: "nutr_epic", qty: 2 }] },
    { id: "high_1", title: "珍稀偶得 · 解锁 1 种珍品或绝品菌", metric: "highRarityTotal", target: 1, rewards: [{ id: "nutr_common", qty: 2 }] },
    { id: "high_5", title: "稀世奇珍 · 解锁 5 种珍品或绝品菌", metric: "highRarityTotal", target: 5, rewards: [{ id: "nutr_epic", qty: 1 }, { id: "bullet", qty: 20 }] },
    { id: "high_12", title: "绝世菌藏 · 解锁 12 种珍品或绝品菌", metric: "highRarityTotal", target: 12, rewards: [{ id: "fert_epic", qty: 2 }, { id: "nutr_epic", qty: 2 }] },

    // 三、名士委托订单（5 条）
    { id: "ord_1", title: "初接委托 · 累计完成 1 笔名士订单", metric: "ordersCompleted", target: 1, rewards: [{ id: "bullet", qty: 10 }, { id: "sweetPotato", qty: 2 }] },
    { id: "ord_3", title: "声名鹊起 · 累计完成 3 笔名士订单", metric: "ordersCompleted", target: 3, rewards: [{ id: "fert_common", qty: 2 }, { id: "bullet", qty: 15 }] },
    { id: "ord_8", title: "南阳名商 · 累计完成 8 笔名士订单", metric: "ordersCompleted", target: 8, rewards: [{ id: "nutr_common", qty: 2 }, { id: "sweetPotato", qty: 4 }] },
    { id: "ord_15", title: "满城赞誉 · 累计完成 15 笔名士订单", metric: "ordersCompleted", target: 15, rewards: [{ id: "fert_epic", qty: 2 }, { id: "bullet", qty: 25 }] },
    { id: "ord_30", title: "皇商贡菌 · 累计完成 30 笔名士订单", metric: "ordersCompleted", target: 30, rewards: [{ id: "nutr_epic", qty: 2 }, { id: "sweetPotato", qty: 6 }] },

    // 四、商店杂货与交换（5 条）
    { id: "groc_1", title: "初逛杂货 · 在商店购买 1 次杂货", metric: "groceryBuys", target: 1, rewards: [{ id: "fert_common", qty: 1 }, { id: "sweetPotato", qty: 2 }] },
    { id: "groc_3", title: "常客贵人 · 在商店购买 3 次杂货", metric: "groceryBuys", target: 3, rewards: [{ id: "bullet", qty: 15 }, { id: "nutr_common", qty: 1 }] },
    { id: "groc_8", title: "慷慨东家 · 在商店购买 8 次杂货", metric: "groceryBuys", target: 8, rewards: [{ id: "fert_epic", qty: 1 }, { id: "sweetPotato", qty: 4 }] },
    { id: "exg_1", title: "以物换物 · 在商店成功交换 1 次", metric: "shopExchanges", target: 1, rewards: [{ id: "fert_common", qty: 2 }] },
    { id: "exg_5", title: "变废为宝 · 在商店成功交换 5 次", metric: "shopExchanges", target: 5, rewards: [{ id: "nutr_epic", qty: 1 }, { id: "fert_epic", qty: 1 }] },

    // 五、培育与白龙探索（4 条）
    { id: "fert_1", title: "精心呵护 · 施用化肥催熟 1 次", metric: "fertUses", target: 1, rewards: [{ id: "fert_common", qty: 2 }] },
    { id: "fert_5", title: "沃土丰收 · 施用化肥催熟 5 次", metric: "fertUses", target: 5, rewards: [{ id: "fert_epic", qty: 1 }, { id: "nutr_common", qty: 2 }] },
    { id: "drg_5", title: "御龙初试 · 白龙星空击败 5 只蘑菇", metric: "dragonKills", target: 5, rewards: [{ id: "bullet", qty: 15 }, { id: "sweetPotato", qty: 2 }] },
    { id: "drg_20", title: "星海猎手 · 白龙星空击败 20 只蘑菇", metric: "dragonKills", target: 20, rewards: [{ id: "bullet", qty: 30 }, { id: "nutr_epic", qty: 1 }] }
  ];

  function computeMetrics(snapshot) {
    var speciesList = (snapshot && Array.isArray(snapshot.speciesList)) ? snapshot.speciesList : [];
    var unlockedFiles = (snapshot && Array.isArray(snapshot.unlockedFiles)) ? snapshot.unlockedFiles : [];
    var unlockedSet = new Set(unlockedFiles);
    var stats = (snapshot && snapshot.stats && typeof snapshot.stats === "object") ? snapshot.stats : {};

    var kingTotal = 0;
    var highRarityTotal = 0;
    speciesList.forEach(function (sp) {
      if (!sp || !Array.isArray(sp.variants)) return;
      sp.variants.forEach(function (v) {
        if (!v || !v.files) return;
        if (v.files.l && unlockedSet.has(v.files.l)) kingTotal++;
        if (v.rarity === "epic" || v.rarity === "legendary") {
          ["s", "m", "l"].forEach(function (st) {
            if (v.files[st] && unlockedSet.has(v.files[st])) highRarityTotal++;
          });
        }
      });
    });

    return {
      dexTotal: unlockedFiles.length,
      kingTotal: kingTotal,
      highRarityTotal: highRarityTotal,
      ordersCompleted: Math.max(0, Number(snapshot && snapshot.ordersCompleted) || 0),
      groceryBuys: Math.max(0, Number(stats.groceryBuys) || 0),
      shopExchanges: Math.max(0, Number(stats.shopExchanges) || 0),
      fertUses: Math.max(0, Number(stats.fertUses) || 0),
      dragonKills: Math.max(0, Number(stats.dragonKills) || 0)
    };
  }

  function evaluateAll(snapshot) {
    var metrics = computeMetrics(snapshot);
    var claimedSet = new Set((snapshot && Array.isArray(snapshot.claimedIds)) ? snapshot.claimedIds : []);

    var list = ACHIEVEMENTS.map(function (ach, idx) {
      var cur = metrics[ach.metric] || 0;
      var unlocked = cur >= ach.target;
      var claimed = claimedSet.has(ach.id);
      var claimable = unlocked && !claimed;
      var pct = Math.min(1, cur / Math.max(1, ach.target));
      return {
        id: ach.id,
        order: idx,
        title: ach.title,
        current: cur,
        target: ach.target,
        unlocked: unlocked,
        claimed: claimed,
        claimable: claimable,
        pct: pct,
        rewards: ach.rewards.map(function (r) {
          var meta = REWARD_META[r.id] || REWARD_META.bullet;
          return {
            id: meta.id,
            type: meta.type,
            name: meta.name,
            img: meta.img,
            qty: r.qty
          };
        })
      };
    });

    // 智能排序：可领取置顶 → 进行中按完成度降序 → 已领取沉底
    list.sort(function (a, b) {
      var rankA = a.claimable ? 0 : (a.claimed ? 2 : 1);
      var rankB = b.claimable ? 0 : (b.claimed ? 2 : 1);
      if (rankA !== rankB) return rankA - rankB;
      if (rankA === 1 && Math.abs(b.pct - a.pct) > 0.001) return b.pct - a.pct;
      return a.order - b.order;
    });

    return list;
  }

  function countClaimable(snapshot) {
    var list = evaluateAll(snapshot);
    var n = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].claimable) n++;
    }
    return n;
  }

  return {
    REWARD_META: REWARD_META,
    ACHIEVEMENTS: ACHIEVEMENTS,
    evaluateAll: evaluateAll,
    countClaimable: countClaimable
  };
});

