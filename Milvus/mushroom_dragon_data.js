/**
 * 躬耕南阳 · 菌林培育 — 白龙系统数值、菌子池与培育道具掉落模块
 * 独立挂载 window.MushroomDragonData
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MushroomDragonData = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var CONFIG = {
    SESSION_DURATION_SEC: 180,
    MAX_ENERGY: 100,
    DEFAULT_ENERGY: 40,
    FEED_ENERGY_GAIN: 20,
    KILL_ENERGY_COST: 4,
    MAX_MAGAZINE: 15,
    STARTER_GIFT_AMMO: 10,
    MAX_ACTIVE_MUSHROOMS: 6,
    BASE_FIRE_COOLDOWN_MS: 380,
    BULLET_SPEED_PX_SEC: 560,
    BG_SCROLL_SPEED_PX_SEC: 54
  };

  var RARITY_RULES = {
    common: {
      weight: 48,
      levelMin: 1,
      levelMax: 2,
      hpMin: 2,
      hpMax: 3,
      dropChance: 0.72,
      qtyMin: 1,
      qtyMax: 1,
      propWeights: { fert_common: 55, nutr_common: 33, fert_epic: 8, nutr_epic: 4 },
      label: "凡品"
    },
    rare: {
      weight: 30,
      levelMin: 2,
      levelMax: 4,
      hpMin: 4,
      hpMax: 6,
      dropChance: 0.84,
      qtyMin: 1,
      qtyMax: 1,
      propWeights: { fert_common: 38, nutr_common: 34, fert_epic: 18, nutr_epic: 10 },
      label: "良品"
    },
    epic: {
      weight: 16,
      levelMin: 4,
      levelMax: 6,
      hpMin: 7,
      hpMax: 9,
      dropChance: 0.94,
      qtyMin: 1,
      qtyMax: 2,
      propWeights: { fert_common: 16, nutr_common: 22, fert_epic: 36, nutr_epic: 26 },
      label: "珍品"
    },
    legendary: {
      weight: 6,
      levelMin: 6,
      levelMax: 8,
      hpMin: 10,
      hpMax: 13,
      dropChance: 1.0,
      qtyMin: 2,
      qtyMax: 2,
      propWeights: { fert_common: 0, nutr_common: 10, fert_epic: 45, nutr_epic: 45 },
      label: "绝品"
    }
  };

  function randInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function pickWeightedKey(weightObj) {
    var keys = Object.keys(weightObj || {});
    var total = 0;
    keys.forEach(function (k) { total += Math.max(0, Number(weightObj[k]) || 0); });
    if (total <= 0) return keys[0] || "fert_common";
    var roll = Math.random() * total;
    for (var i = 0; i < keys.length; i++) {
      roll -= Math.max(0, Number(weightObj[keys[i]]) || 0);
      if (roll <= 0) return keys[i];
    }
    return keys[0] || "fert_common";
  }

  function buildMushroomPool(speciesList) {
    var byRarity = { common: [], rare: [], epic: [], legendary: [] };
    var all = [];
    var stages = ["s", "m", "l"];
    (speciesList || []).forEach(function (sp) {
      if (!sp || !Array.isArray(sp.variants)) return;
      sp.variants.forEach(function (v) {
        if (!v || !v.files) return;
        var rarity = RARITY_RULES[v.rarity] ? v.rarity : "common";
        stages.forEach(function (st) {
          var file = v.files[st];
          if (!file) return;
          var entry = {
            speciesId: sp.id,
            speciesName: sp.name,
            variantId: v.id,
            rarity: rarity,
            stage: st,
            file: file,
            displayName: file.replace(/\.png$/, "")
          };
          byRarity[rarity].push(entry);
          all.push(entry);
        });
      });
    });
    return { byRarity: byRarity, all: all };
  }

  function pickRarity() {
    var keys = ["common", "rare", "epic", "legendary"];
    var total = 0;
    keys.forEach(function (k) { total += RARITY_RULES[k].weight; });
    var roll = Math.random() * total;
    for (var i = 0; i < keys.length; i++) {
      roll -= RARITY_RULES[keys[i]].weight;
      if (roll <= 0) return keys[i];
    }
    return "common";
  }

  function createMushroomSpawnSpec(pool) {
    if (!pool || !pool.all || pool.all.length === 0) return null;
    var rarity = pickRarity();
    var list = (pool.byRarity[rarity] && pool.byRarity[rarity].length > 0) ? pool.byRarity[rarity] : pool.all;
    var base = list[Math.floor(Math.random() * list.length)];
    var rule = RARITY_RULES[base.rarity] || RARITY_RULES.common;

    var level = randInt(rule.levelMin, rule.levelMax);
    var stageHpBonus = base.stage === "l" ? 1 : 0;
    var maxHp = randInt(rule.hpMin, rule.hpMax) + stageHpBonus;

    return {
      speciesId: base.speciesId,
      speciesName: base.speciesName,
      rarity: base.rarity,
      stage: base.stage,
      file: base.file,
      displayName: base.displayName,
      level: level,
      maxHp: maxHp,
      hp: maxHp,
      dropChance: rule.dropChance,
      qtyMin: rule.qtyMin,
      qtyMax: rule.qtyMax,
      propWeights: rule.propWeights
    };
  }

  function getEnergyBuff(energy) {
    var e = Number(energy) || 0;
    if (e >= 80) {
      return {
        fireCooldownMs: Math.round(CONFIG.BASE_FIRE_COOLDOWN_MS * 0.78),
        critChance: 0.4,
        bonusQtyChance: 0.25,
        tierLabel: "白龙神威"
      };
    }
    if (e >= 40) {
      return {
        fireCooldownMs: Math.round(CONFIG.BASE_FIRE_COOLDOWN_MS * 0.86),
        critChance: 0.2,
        bonusQtyChance: 0,
        tierLabel: "顺风吐息"
      };
    }
    return {
      fireCooldownMs: CONFIG.BASE_FIRE_COOLDOWN_MS,
      critChance: 0.05,
      bonusQtyChance: 0,
      tierLabel: "平缓巡航"
    };
  }

  function rollPropDrop(spec, energy) {
    if (!spec) return null;
    if (Math.random() > spec.dropChance) return null;
    var propId = pickWeightedKey(spec.propWeights);
    var qty = randInt(spec.qtyMin || 1, spec.qtyMax || 1);
    var buff = getEnergyBuff(energy);
    if (buff.bonusQtyChance > 0 && Math.random() < buff.bonusQtyChance) {
      qty += 1;
    }
    return { propId: propId, qty: qty };
  }

  return {
    CONFIG: CONFIG,
    RARITY_RULES: RARITY_RULES,
    buildMushroomPool: buildMushroomPool,
    createMushroomSpawnSpec: createMushroomSpawnSpec,
    getEnergyBuff: getEnergyBuff,
    rollPropDrop: rollPropDrop
  };
});
