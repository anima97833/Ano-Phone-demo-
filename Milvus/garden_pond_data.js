/**
 * Milvus/garden_pond_data.js
 * 「寻霖花园」纯静态数据层（123 盲盒作物 / 四季 / 5品相 / 4档土地 / 三场景手绘资源）
 *
 * 许可与署名声明（永久非商业使用）：
 * - 种植规则数据源自 aifarm-oss (Required Notice: Copyright 2026 tutusagi., PolyForm Noncommercial 1.0.0)
 * - 场景与作物原画源自 Rainholm Garden (Guchen Zoran & suwanblue & Kelin, MIT)
 * - 白猫/黑猫形象源自 LittleCat by Ezri (Ezri Free Material License, 不可转卖模型本身)
 * - 完整协议副本留存于 assets/rainholm_garden/LICENSE、NOTICE 与 LICENSE-Ezri.txt
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.RainholmGardenData = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  return {
  "ASSET_BASE": "assets/rainholm_garden",
  "SCENES": {
    "garden": {
      "name": "手绘小花园",
      "day": "assets/rainholm_garden/garden-day.webp",
      "night": "assets/rainholm_garden/garden-night.webp"
    },
    "greenhouse": {
      "name": "玻璃小花房",
      "day": "assets/rainholm_garden/greenhouse-day.webp",
      "night": "assets/rainholm_garden/greenhouse-night.webp"
    },
    "cathome": {
      "name": "猫猫小窝",
      "day": "assets/rainholm_garden/cathome-day.webp",
      "night": "assets/rainholm_garden/cathome-night.webp"
    }
  },
  "PLANTS": [
    "assets/rainholm_garden/plants/plant-0.png",
    "assets/rainholm_garden/plants/plant-1.png",
    "assets/rainholm_garden/plants/plant-2.png",
    "assets/rainholm_garden/plants/plant-3.png",
    "assets/rainholm_garden/plants/plant-4.png",
    "assets/rainholm_garden/plants/plant-5.png"
  ],
  "SEASONS": [
    {
      "name": "春",
      "desc": "",
      "ambience": [
        ""
      ],
      "topCrops": [
        "草莓",
        "豌豆",
        "芦笋",
        "花椰菜",
        "洋蓟",
        "小葱"
      ],
      "shopBias": "喜嫩叶和花朵类，出价偏高"
    },
    {
      "name": "夏",
      "desc": "",
      "ambience": [
        ""
      ],
      "topCrops": [
        "西瓜",
        "向日葵",
        "辣椒",
        "秋葵",
        "西葫芦",
        "罗勒"
      ],
      "shopBias": "喜多汁果实，瓜类溢价"
    },
    {
      "name": "秋",
      "desc": "",
      "ambience": [
        ""
      ],
      "topCrops": [
        "南瓜",
        "红薯",
        "甜菜",
        "羽衣甘蓝",
        "欧防风",
        "抱子甘蓝"
      ],
      "shopBias": "喜根茎与硬壳果实，偏好储存类"
    },
    {
      "name": "冬",
      "desc": "",
      "ambience": [
        ""
      ],
      "topCrops": [
        "芜菁",
        "韭葱",
        "冬小麦",
        "苦苣",
        "白萝卜",
        "芥兰"
      ],
      "shopBias": "喜温室作物和腌制品，偏好耐储类"
    }
  ],
  "QUALITIES": [
    {
      "tier": 1,
      "name": "袖珍",
      "sizeRange": "0-30%",
      "priceFactor": 0.6,
      "lines": [
        ""
      ]
    },
    {
      "tier": 2,
      "name": "常品",
      "sizeRange": "30-70%",
      "priceFactor": 1,
      "lines": [
        ""
      ]
    },
    {
      "tier": 3,
      "name": "良品",
      "sizeRange": "70-90%",
      "priceFactor": 1.4,
      "lines": [
        ""
      ]
    },
    {
      "tier": 4,
      "name": "极品",
      "sizeRange": "90-99%",
      "priceFactor": 2,
      "lines": [
        ""
      ]
    },
    {
      "tier": 5,
      "name": "纪录级",
      "sizeRange": "99-100%",
      "priceFactor": 3.5,
      "lines": [
        ""
      ]
    }
  ],
  "LAND_TIERS": [
    {
      "tier": 1,
      "name": "荒地",
      "plots": 6,
      "maxRarity": "R",
      "upgradeCost": null,
      "achieveText": ""
    },
    {
      "tier": 2,
      "name": "熟地",
      "plots": 9,
      "maxRarity": "SR",
      "upgradeCost": "3500 金币 + 集齐 6 种普通作物图鉴",
      "achieveText": ""
    },
    {
      "tier": 3,
      "name": "沃土",
      "plots": 12,
      "maxRarity": "SSR",
      "upgradeCost": "20000 金币 + 普通图鉴 14 种 + 奇幻图鉴 3 种",
      "achieveText": ""
    },
    {
      "tier": 4,
      "name": "灵田",
      "plots": 16,
      "maxRarity": "SP",
      "upgradeCost": null,
      "achieveText": ""
    }
  ],
  "CROPS": [
    {
      "id": "wheat",
      "name": "小麦",
      "rarity": "N",
      "seasons": null,
      "baseValue": 12,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/wheat.webp"
    },
    {
      "id": "corn",
      "name": "玉米",
      "rarity": "N",
      "seasons": null,
      "baseValue": 15,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/corn.webp"
    },
    {
      "id": "carrot",
      "name": "胡萝卜",
      "rarity": "N",
      "seasons": null,
      "baseValue": 18,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/carrot.webp"
    },
    {
      "id": "potato",
      "name": "马铃薯",
      "rarity": "N",
      "seasons": null,
      "baseValue": 20,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/potato.webp"
    },
    {
      "id": "cabbage",
      "name": "卷心菜",
      "rarity": "N",
      "seasons": null,
      "baseValue": 22,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cabbage.webp"
    },
    {
      "id": "onion",
      "name": "洋葱",
      "rarity": "N",
      "seasons": null,
      "baseValue": 18,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/onion.webp"
    },
    {
      "id": "tomato",
      "name": "番茄",
      "rarity": "R",
      "seasons": "春-夏",
      "baseValue": 24,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/tomato.webp"
    },
    {
      "id": "cucumber",
      "name": "黄瓜",
      "rarity": "N",
      "seasons": "春-夏",
      "baseValue": 18,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cucumber.webp"
    },
    {
      "id": "bell_pepper",
      "name": "甜椒",
      "rarity": "R",
      "seasons": "春-夏",
      "baseValue": 28,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/bell_pepper.webp"
    },
    {
      "id": "eggplant",
      "name": "茄子",
      "rarity": "R",
      "seasons": "夏-秋",
      "baseValue": 28,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/eggplant.webp"
    },
    {
      "id": "green_bean",
      "name": "四季豆",
      "rarity": "N",
      "seasons": "春-秋",
      "baseValue": 15,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/green_bean.webp"
    },
    {
      "id": "radish",
      "name": "萝卜",
      "rarity": "N",
      "seasons": "春-秋",
      "baseValue": 18,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/radish.webp"
    },
    {
      "id": "spinach",
      "name": "菠菜",
      "rarity": "N",
      "seasons": "春-秋",
      "baseValue": 15,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/spinach.webp"
    },
    {
      "id": "lettuce",
      "name": "生菜",
      "rarity": "N",
      "seasons": "春-秋",
      "baseValue": 14,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/lettuce.webp"
    },
    {
      "id": "celery",
      "name": "芹菜",
      "rarity": "N",
      "seasons": "春-秋",
      "baseValue": 20,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/celery.webp"
    },
    {
      "id": "broccoli",
      "name": "西蓝花",
      "rarity": "R",
      "seasons": "秋-冬",
      "baseValue": 32,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/broccoli.webp"
    },
    {
      "id": "strawberry",
      "name": "草莓",
      "rarity": "R",
      "seasons": "春",
      "baseValue": 35,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/strawberry.webp"
    },
    {
      "id": "pea",
      "name": "豌豆",
      "rarity": "N",
      "seasons": "春",
      "baseValue": 18,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/pea.webp"
    },
    {
      "id": "asparagus",
      "name": "芦笋",
      "rarity": "R",
      "seasons": "春",
      "baseValue": 40,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/asparagus.webp"
    },
    {
      "id": "cauliflower",
      "name": "花椰菜",
      "rarity": "SR",
      "seasons": "春",
      "baseValue": 60,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cauliflower.webp"
    },
    {
      "id": "artichoke",
      "name": "洋蓟",
      "rarity": "R",
      "seasons": "春",
      "baseValue": 42,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/artichoke.webp"
    },
    {
      "id": "spring_onion",
      "name": "小葱",
      "rarity": "N",
      "seasons": "春",
      "baseValue": 14,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/spring_onion.webp"
    },
    {
      "id": "watermelon",
      "name": "西瓜",
      "rarity": "R",
      "seasons": "夏",
      "baseValue": 55,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/watermelon.webp"
    },
    {
      "id": "sunflower",
      "name": "向日葵",
      "rarity": "N",
      "seasons": "夏",
      "baseValue": 22,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/sunflower.webp"
    },
    {
      "id": "chili",
      "name": "辣椒",
      "rarity": "R",
      "seasons": "夏",
      "baseValue": 32,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/chili.webp"
    },
    {
      "id": "okra",
      "name": "秋葵",
      "rarity": "R",
      "seasons": "夏",
      "baseValue": 28,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/okra.webp"
    },
    {
      "id": "summer_squash",
      "name": "西葫芦",
      "rarity": "N",
      "seasons": "夏",
      "baseValue": 20,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/summer_squash.webp"
    },
    {
      "id": "basil",
      "name": "罗勒",
      "rarity": "R",
      "seasons": "夏",
      "baseValue": 22,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/basil.webp"
    },
    {
      "id": "pumpkin",
      "name": "南瓜",
      "rarity": "R",
      "seasons": "秋",
      "baseValue": 50,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/pumpkin.webp"
    },
    {
      "id": "sweet_potato",
      "name": "红薯",
      "rarity": "N",
      "seasons": "秋",
      "baseValue": 35,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/sweet_potato.webp"
    },
    {
      "id": "beet",
      "name": "甜菜",
      "rarity": "R",
      "seasons": "秋",
      "baseValue": 38,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/beet.webp"
    },
    {
      "id": "kale",
      "name": "羽衣甘蓝",
      "rarity": "R",
      "seasons": "秋",
      "baseValue": 32,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/kale.webp"
    },
    {
      "id": "parsnip",
      "name": "欧防风",
      "rarity": "SR",
      "seasons": "秋",
      "baseValue": 60,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/parsnip.webp"
    },
    {
      "id": "brussels_sprout",
      "name": "抱子甘蓝",
      "rarity": "SR",
      "seasons": "秋",
      "baseValue": 65,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/brussels_sprout.webp"
    },
    {
      "id": "turnip",
      "name": "芜菁",
      "rarity": "N",
      "seasons": "冬",
      "baseValue": 22,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/turnip.webp"
    },
    {
      "id": "leek",
      "name": "韭葱",
      "rarity": "N",
      "seasons": "冬",
      "baseValue": 28,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/leek.webp"
    },
    {
      "id": "winter_wheat",
      "name": "冬小麦",
      "rarity": "R",
      "seasons": "冬",
      "baseValue": 42,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/winter_wheat.webp"
    },
    {
      "id": "endive",
      "name": "苦苣",
      "rarity": "R",
      "seasons": "冬",
      "baseValue": 32,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/endive.webp"
    },
    {
      "id": "daikon",
      "name": "白萝卜",
      "rarity": "R",
      "seasons": "冬",
      "baseValue": 40,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/daikon.webp"
    },
    {
      "id": "broccoli_rabe",
      "name": "芥兰",
      "rarity": "SR",
      "seasons": "冬",
      "baseValue": 55,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/broccoli_rabe.webp"
    },
    {
      "id": "glow_flower",
      "name": "夜光花",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 90,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/glow_flower.webp"
    },
    {
      "id": "echo_bloom",
      "name": "回声花",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 100,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/echo_bloom.webp"
    },
    {
      "id": "weeping_lily",
      "name": "垂泪百合",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 65,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/weeping_lily.webp"
    },
    {
      "id": "lunar_rose",
      "name": "月相玫瑰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 260,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/lunar_rose.webp"
    },
    {
      "id": "melody_petal",
      "name": "旋律花瓣",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 120,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/melody_petal.webp"
    },
    {
      "id": "mirror_orchid",
      "name": "镜面兰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 230,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/mirror_orchid.webp"
    },
    {
      "id": "phantom_lotus",
      "name": "幻影莲",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 240,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/phantom_lotus.webp"
    },
    {
      "id": "ember_tulip",
      "name": "余烬郁金香",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/ember_tulip.webp"
    },
    {
      "id": "whisper_crysanth",
      "name": "低语菊",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 70,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/whisper_crysanth.webp"
    },
    {
      "id": "void_lily",
      "name": "虚空百合",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 300,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/void_lily.webp"
    },
    {
      "id": "bubble_peony",
      "name": "气泡牡丹",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 60,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/bubble_peony.webp"
    },
    {
      "id": "time_daisy",
      "name": "时光雏菊",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 105,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/time_daisy.webp"
    },
    {
      "id": "sunglow_iris",
      "name": "日辉鸢尾",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 80,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/sunglow_iris.webp"
    },
    {
      "id": "screaming_mandrake",
      "name": "尖叫曼陀罗",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 200,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/screaming_mandrake.webp"
    },
    {
      "id": "pig_nose_grass",
      "name": "猪鼻草",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 55,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/pig_nose_grass.webp"
    },
    {
      "id": "tickle_fern",
      "name": "怕痒蕨",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 60,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/tickle_fern.webp"
    },
    {
      "id": "glass_cactus",
      "name": "玻璃仙人掌",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 140,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/glass_cactus.webp"
    },
    {
      "id": "umbrella_moss",
      "name": "雨伞苔",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 50,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/umbrella_moss.webp"
    },
    {
      "id": "mirror_bamboo",
      "name": "镜竹",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 230,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/mirror_bamboo.webp"
    },
    {
      "id": "ink_weed",
      "name": "墨草",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 50,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/ink_weed.webp"
    },
    {
      "id": "gravity_vine",
      "name": "失重藤",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 120,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/gravity_vine.webp"
    },
    {
      "id": "clock_thistle",
      "name": "时钟蓟",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/clock_thistle.webp"
    },
    {
      "id": "frost_moss",
      "name": "霜衣苔",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 90,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/frost_moss.webp"
    },
    {
      "id": "fire_ivy",
      "name": "火藤",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 70,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/fire_ivy.webp"
    },
    {
      "id": "shadow_creeper",
      "name": "影匍藤",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 210,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/shadow_creeper.webp"
    },
    {
      "id": "spiral_aloe",
      "name": "螺旋芦荟",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 105,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/spiral_aloe.webp"
    },
    {
      "id": "bread_fruit",
      "name": "面包果",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 120,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/bread_fruit.webp"
    },
    {
      "id": "honey_melon",
      "name": "蜜露瓜",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 135,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/honey_melon.webp"
    },
    {
      "id": "butter_bean",
      "name": "黄油豆",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 58,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/butter_bean.webp"
    },
    {
      "id": "rainbow_corn",
      "name": "彩虹玉米",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/rainbow_corn.webp"
    },
    {
      "id": "cheese_leaf",
      "name": "奶酪叶",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 70,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cheese_leaf.webp"
    },
    {
      "id": "soda_mushroom",
      "name": "气泡菇",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 62,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/soda_mushroom.webp"
    },
    {
      "id": "candy_root",
      "name": "糖果根",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 78,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/candy_root.webp"
    },
    {
      "id": "spice_bush",
      "name": "百味灌木",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 100,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/spice_bush.webp"
    },
    {
      "id": "chocolate_vine",
      "name": "巧克力藤",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 230,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/chocolate_vine.webp"
    },
    {
      "id": "cloud_cotton",
      "name": "云棉花",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cloud_cotton.webp"
    },
    {
      "id": "pepper_lava",
      "name": "熔岩椒",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 120,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/pepper_lava.webp"
    },
    {
      "id": "vanilla_orchid",
      "name": "香草兰",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 85,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/vanilla_orchid.webp"
    },
    {
      "id": "walking_root",
      "name": "行路根",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 120,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/walking_root.webp"
    },
    {
      "id": "shy_tuber",
      "name": "害羞薯",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 65,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/shy_tuber.webp"
    },
    {
      "id": "juggling_vine",
      "name": "杂耍藤",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/juggling_vine.webp"
    },
    {
      "id": "guard_shrub",
      "name": "护卫灌木",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 100,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/guard_shrub.webp"
    },
    {
      "id": "dancing_grass",
      "name": "跳舞草",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 58,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/dancing_grass.webp"
    },
    {
      "id": "huff_puff_shroom",
      "name": "气鼓菇",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 52,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/huff_puff_shroom.webp"
    },
    {
      "id": "migratory_bulb",
      "name": "候鸟鳞茎",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 250,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/migratory_bulb.webp"
    },
    {
      "id": "fortune_root",
      "name": "占卜根",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 130,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/fortune_root.webp"
    },
    {
      "id": "slumber_cabbage",
      "name": "打盹卷心菜",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 110,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/slumber_cabbage.webp"
    },
    {
      "id": "crab_weed",
      "name": "螃蟹草",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 62,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/crab_weed.webp"
    },
    {
      "id": "gobble_melon",
      "name": "贪吃瓜",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 260,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/gobble_melon.webp"
    },
    {
      "id": "peekaboo_fern",
      "name": "躲猫猫蕨",
      "rarity": "R",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 55,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/peekaboo_fern.webp"
    },
    {
      "id": "christmas_tree",
      "name": "圣诞树",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/christmas_tree.webp"
    },
    {
      "id": "pumpkin_lantern",
      "name": "南瓜灯藤",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/pumpkin_lantern.webp"
    },
    {
      "id": "red_envelope_bamboo",
      "name": "红包竹",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/red_envelope_bamboo.webp"
    },
    {
      "id": "tangyuan_vine",
      "name": "汤圆藤",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/tangyuan_vine.webp"
    },
    {
      "id": "dragon_boat_reed",
      "name": "龙舟芦苇",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/dragon_boat_reed.webp"
    },
    {
      "id": "mooncake_tree",
      "name": "月饼树",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/mooncake_tree.webp"
    },
    {
      "id": "valentine_rose",
      "name": "情人玫瑰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/valentine_rose.webp"
    },
    {
      "id": "easter_eggplant",
      "name": "彩蛋茄",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/easter_eggplant.webp"
    },
    {
      "id": "thanks_gourd",
      "name": "感恩葫芦",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/thanks_gourd.webp"
    },
    {
      "id": "new_year_bell_flower",
      "name": "新年钟花",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/new_year_bell_flower.webp"
    },
    {
      "id": "magpie_bridge_vine",
      "name": "鹊桥藤",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/magpie_bridge_vine.webp"
    },
    {
      "id": "childrens_dream_flower",
      "name": "童梦花",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/childrens_dream_flower.webp"
    },
    {
      "id": "collector_wheat",
      "name": "收集者之麦",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/collector_wheat.webp"
    },
    {
      "id": "compendium_orchid",
      "name": "百科兰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/compendium_orchid.webp"
    },
    {
      "id": "archivist_tree",
      "name": "档案树",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/archivist_tree.webp"
    },
    {
      "id": "completion_bloom",
      "name": "圆满之花",
      "rarity": "SP",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 12000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/completion_bloom.webp"
    },
    {
      "id": "hermit_moss",
      "name": "隐士苔",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/hermit_moss.webp"
    },
    {
      "id": "witness_root",
      "name": "见证根",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/witness_root.webp"
    },
    {
      "id": "night_owl_cactus",
      "name": "夜猫子仙人掌",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/night_owl_cactus.webp"
    },
    {
      "id": "max_land_bloom",
      "name": "满田花",
      "rarity": "SP",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 12000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/max_land_bloom.webp"
    },
    {
      "id": "botanist_rose",
      "name": "植物学家玫瑰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/botanist_rose.webp"
    },
    {
      "id": "eternal_frost_bloom",
      "name": "永恒霜花",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/eternal_frost_bloom.webp"
    },
    {
      "id": "star_rebirth_orchid",
      "name": "涅槃星兰",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/star_rebirth_orchid.webp"
    },
    {
      "id": "clockwork_fern",
      "name": "齿轮蕨",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/clockwork_fern.webp"
    },
    {
      "id": "coral_moon_cactus",
      "name": "月珊瑚仙人掌",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/coral_moon_cactus.webp"
    },
    {
      "id": "mirage_thistle",
      "name": "幻景蓟",
      "rarity": "SR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 2000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/mirage_thistle.webp"
    },
    {
      "id": "void_orchid",
      "name": "虚空兰",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/void_orchid.webp"
    },
    {
      "id": "dragon_breath_bamboo",
      "name": "龙息竹",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/dragon_breath_bamboo.webp"
    },
    {
      "id": "melody_vine",
      "name": "旋律藤",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/melody_vine.webp"
    },
    {
      "id": "solar_ember_flower",
      "name": "日烬花",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/solar_ember_flower.webp"
    },
    {
      "id": "abyss_bloom",
      "name": "深渊水母花",
      "rarity": "SSR",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 4000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/abyss_bloom.webp"
    },
    {
      "id": "origin_vine",
      "name": "始源藤",
      "rarity": "SP",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 12000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/origin_vine.webp"
    },
    {
      "id": "cosmos_apple_tree",
      "name": "宇宙苹果树",
      "rarity": "SP",
      "seasons": [
        "spring",
        "summer",
        "autumn",
        "winter"
      ],
      "baseValue": 12000,
      "desc": "",
      "family": null,
      "image": "assets/rainholm_garden/codex/cosmos_apple_tree.webp"
    }
  ]
};
});
