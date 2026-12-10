/**
 * Milvus/cedareco_data.js
 * 「瓶中生态」物种图鉴、食物链参数、场景/道具 WebP 映射与 6 大灾害定义
 *
 * Required Notice: Copyright (c) 2026 南山君 (https://github.com/Zizuixixiang/cedareco)
 * Licensed under PolyForm Noncommercial License 1.0.0 (noncommercial use only).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CedarEcoData = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var SCENES = {
    iceFull: "assets/cedareco/scene/scene_01.webp",
    iceCrack: "assets/cedareco/scene/scene_02.webp",
    shore: "assets/cedareco/scene/scene_03.webp",
    underwater: "assets/cedareco/scene/scene_04.webp",
    surface: "assets/cedareco/scene/scene_05.webp",
  };

  var PROPS = {
    iceThinCrack: "assets/cedareco/props/props_01.webp",
    minnow: "assets/cedareco/props/props_02.webp",
    alertBubble: "assets/cedareco/props/props_03.webp",
    net: "assets/cedareco/props/props_04.webp",
    deadLeaf: "assets/cedareco/props/props_05.webp",
    bubbles: "assets/cedareco/props/props_06.webp",
    splash: "assets/cedareco/props/props_07.webp",
    volePeek: "assets/cedareco/props/props_08.webp",
    stone: "assets/cedareco/props/props_09.webp",
    rareAlgae: "assets/cedareco/props/props_10.webp",
    algaeClump: "assets/cedareco/props/props_11.webp",
    algaeA: "assets/cedareco/props/props_12.webp",
    algaeB: "assets/cedareco/props/props_13.webp",
    claw: "assets/cedareco/props/props_14.webp",
    hammer: "assets/cedareco/props/props_15.webp",
    stickyAlgae: "assets/cedareco/props/props_16.webp",
    voleHole: "assets/cedareco/props/props_17.webp",
  };

  var SPECIES = [
    // Producers & Plants
    { id: "水藻", layer: "underwater", tier: "植物", summonable: true, defaultAmt: 35, maxCap: 260, growth: 0.24, o2: 0.14, nut: -0.08, prey: [], img: "assets/cedareco/species/species_07.webp", desc: "池塘食物网的起点，白天产氧，营养过剩时易暴发绿潮。" },
    { id: "浮萍", layer: "surface", tier: "植物", summonable: true, defaultAmt: 25, maxCap: 180, growth: 0.20, o2: 0.08, nut: -0.10, prey: [], img: "assets/cedareco/species/species_17.webp", desc: "浮在水面的嫩绿小叶，能遮阴控藻，也是草鱼与野鸭的口粮。" },
    { id: "睡莲", layer: "surface", tier: "植物", summonable: true, defaultAmt: 6, maxCap: 40, growth: 0.06, o2: 0.18, nut: -0.12, prey: [], img: "assets/cedareco/species/species_23.webp", desc: "夏日绽放清雅花朵，为鱼虾提供阴凉，净化水质。" },
    { id: "芦苇", layer: "shore", tier: "植物", summonable: true, defaultAmt: 10, maxCap: 60, growth: 0.08, o2: 0.12, nut: -0.15, prey: [], img: "assets/cedareco/species/species_27.webp", desc: "立在岸边的风中哨兵，根系固土滤水，招来翠鸟与白鹭。" },
    { id: "水葫芦", layer: "surface", tier: "入侵植物", summonable: false, defaultAmt: 8, maxCap: 160, growth: 0.28, o2: -0.12, nut: -0.05, prey: [], img: "assets/cedareco/species/species_06.webp", desc: "繁殖极快的外来漂浮植物，一旦蔓延会封死水面阳光。" },

    // Primary Consumers & Benthic
    { id: "水蚤", layer: "underwater", tier: "微生", summonable: true, defaultAmt: 30, maxCap: 220, growth: 0.22, o2: -0.03, nut: 0.03, prey: ["水藻"], img: "assets/cedareco/species/species_08.webp", desc: "透明小精灵，专吃绿藻，是小鱼与蝌蚪最爱的活饵。" },
    { id: "田螺", layer: "underwater", tier: "底栖", summonable: true, defaultAmt: 12, maxCap: 90, growth: 0.09, o2: -0.04, nut: -0.06, prey: ["水藻"], img: "assets/cedareco/species/species_20.webp", desc: "慢吞吞的池底清道夫，啃食附着藻类与有机碎屑。" },
    { id: "河蚌", layer: "underwater", tier: "底栖", summonable: true, defaultAmt: 8, maxCap: 55, growth: 0.05, o2: -0.03, nut: -0.14, prey: ["水藻"], img: "assets/cedareco/species/species_13.webp", desc: "高效滤水大师，能让浑浊池水重归澄澈，也是鳑鲏的产卵温床。" },
    { id: "淡水虾", layer: "underwater", tier: "底栖", summonable: true, defaultAmt: 18, maxCap: 130, growth: 0.14, o2: -0.04, nut: -0.05, prey: ["水藻", "水蚤"], img: "assets/cedareco/species/species_18.webp", desc: "晶莹剔透的小虾，清理残渣、活跃底层生态。" },
    { id: "蝌蚪", layer: "underwater", tier: "两栖", summonable: true, defaultAmt: 16, maxCap: 100, growth: 0.10, o2: -0.04, nut: 0.03, prey: ["水藻", "浮萍"], metaTo: "青蛙", metaRate: 0.08, img: "assets/cedareco/species/species_35.webp", desc: "黑溜溜的小逗号，春夏之际会悄悄长出后腿变态成青蛙。" },
    { id: "蜻蜓幼虫", layer: "underwater", tier: "昆虫", summonable: true, defaultAmt: 10, maxCap: 65, growth: 0.08, o2: -0.04, nut: 0.02, prey: ["水蚤", "孑孓", "蝌蚪"], metaTo: "蜻蜓成虫", metaRate: 0.07, img: "assets/cedareco/species/species_33.webp", desc: "水下小霸王（水虿），羽化后会化作掠水轻盈的蜻蜓。" },
    { id: "福寿螺", layer: "shore", tier: "入侵", summonable: false, defaultAmt: 8, maxCap: 120, growth: 0.24, o2: -0.06, nut: 0.08, prey: ["睡莲", "芦苇", "浮萍"], img: "assets/cedareco/species/species_24.webp", desc: "贪婪的入侵螺类，狂啃嫩叶与荷苗，需及时清理。" },

    // Fish & Amphibians
    { id: "鳑鲏", layer: "underwater", tier: "鱼类", summonable: true, defaultAmt: 12, maxCap: 90, growth: 0.11, o2: -0.06, nut: 0.04, prey: ["水藻", "水蚤"], img: "assets/cedareco/species/species_44.webp", desc: "泛着彩虹微光的本土小鱼，与河蚌共生共荣。" },
    { id: "鲫鱼", layer: "underwater", tier: "鱼类", summonable: true, defaultAmt: 8, maxCap: 70, growth: 0.09, o2: -0.08, nut: 0.06, prey: ["水蚤", "淡水虾", "水藻"], img: "assets/cedareco/species/species_43.webp", desc: "皮实温和的银白游鱼，穿梭水草之间。" },
    { id: "草鱼", layer: "underwater", tier: "鱼类", summonable: true, defaultAmt: 5, maxCap: 42, growth: 0.07, o2: -0.10, nut: 0.08, prey: ["浮萍", "水藻", "水葫芦"], img: "assets/cedareco/species/species_29.webp", desc: "食草大胃王，能有效压制水藻与浮萍泛滥。" },
    { id: "鲤鱼", layer: "underwater", tier: "鱼类", summonable: true, defaultAmt: 4, maxCap: 35, growth: 0.06, o2: -0.11, nut: 0.09, prey: ["淡水虾", "田螺", "水蚤"], img: "assets/cedareco/species/species_42.webp", desc: "朱红锦鳞跃然池中，自带吉祥气韵。" },
    { id: "泥鳅", layer: "underwater", tier: "鱼类", summonable: true, defaultAmt: 10, maxCap: 75, growth: 0.10, o2: -0.04, nut: 0.04, prey: ["水蚤", "孑孓"], img: "assets/cedareco/species/species_14.webp", desc: "耐低氧的滑溜泥底居民，暴风雨前会浮头吞气。" },
    { id: "螃蟹", layer: "shore", tier: "甲壳", summonable: true, defaultAmt: 6, maxCap: 40, growth: 0.07, o2: -0.05, nut: 0.04, prey: ["田螺", "淡水虾", "水藻"], img: "assets/cedareco/species/species_37.webp", desc: "横行石缝的铁甲小将，偶尔挥钳挑衅路过鱼群。" },
    { id: "青蛙", layer: "shore", tier: "两栖", summonable: true, defaultAmt: 5, maxCap: 45, growth: 0.06, o2: -0.03, nut: 0.02, prey: ["蚊子", "蜻蜓成虫"], img: "assets/cedareco/species/species_41.webp", desc: "夏夜蹲在睡莲叶上高歌，专捕蚊虫。" },
    { id: "蜻蜓成虫", layer: "air", tier: "飞虫", summonable: false, defaultAmt: 4, maxCap: 40, growth: 0.04, o2: 0, nut: 0, prey: ["蚊子"], img: "assets/cedareco/species/species_34.webp", desc: "点水掠过的碧翼精灵，说明这口池塘已成气候。" },
    { id: "萤火虫", layer: "air", tier: "奇观", summonable: true, defaultAmt: 8, maxCap: 80, growth: 0.08, o2: 0, nut: 0, prey: ["田螺"], img: "assets/cedareco/species/species_30.webp", desc: "只在清澈干净的夏夜亮起星星点点的微光。" },
    { id: "水黾", layer: "surface", tier: "昆虫", summonable: true, defaultAmt: 10, maxCap: 70, growth: 0.10, o2: 0, nut: 0, prey: ["孑孓"], img: "assets/cedareco/species/species_11.webp", desc: "踏水无痕的轻功侠客，滑行在水面张力之上。" },

    // Wild Visitors (appear naturally when ecosystem thrives!)
    { id: "翠鸟", layer: "air", tier: "访客", summonable: false, maxCap: 6, visitor: true, img: "assets/cedareco/species/species_26.webp", desc: "身披翡翠蓝羽的捕鱼箭影，水清鱼多时才会驻足芦苇梢。" },
    { id: "白鹭", layer: "shore", tier: "访客", summonable: false, maxCap: 5, visitor: true, img: "assets/cedareco/species/species_22.webp", desc: "一行白鹭临水照影，亭亭玉立于浅滩。" },
    { id: "野鸭", layer: "surface", tier: "访客", summonable: false, maxCap: 10, visitor: true, img: "assets/cedareco/species/species_40.webp", desc: "嘎嘎戏水的旅人，顺嘴啃几口浮萍便心满意足。" },
    { id: "水獭", layer: "shore", tier: "访客", summonable: false, maxCap: 3, visitor: true, img: "assets/cedareco/species/species_05.webp", desc: "圆眼贪玩的顶级生态认证官，只在鱼虾丰饶时露面。" },
    { id: "流浪猫", layer: "shore", tier: "访客", summonable: false, maxCap: 3, visitor: true, img: "assets/cedareco/species/species_16.webp", desc: "蹲在岸边石头上目不转睛盯着锦鲤的神秘过客。" },
    { id: "鹿", layer: "shore", tier: "访客", summonable: false, maxCap: 3, visitor: true, img: "assets/cedareco/species/species_47.webp", desc: "林间偶至的清灵牡鹿，低头啜饮一池清泉。" },
    { id: "仙鹤", layer: "shore", tier: "祥瑞", summonable: false, maxCap: 2, visitor: true, img: "assets/cedareco/species/species_01.webp", desc: "池塘生机勃勃、清澈如镜时才会降临的祥瑞灵禽。" },
  ];

  var SPECIES_BY_ID = {};
  for (var i = 0; i < SPECIES.length; i++) SPECIES_BY_ID[SPECIES[i].id] = SPECIES[i];

  var DISASTERS = {
    algae_bloom: {
      id: "algae_bloom",
      title: "绿潮暴发",
      toolName: "捞网清绿藻",
      toolImg: PROPS.net,
      targetImg: PROPS.algaeClump,
      altTargetImg: PROPS.stickyAlgae,
      avoidImg: PROPS.minnow,
      desc: "池水富营养化引发绿藻疯长，快用捞网点捞漂浮藻团（小心别捞走小杂鱼）！",
      targetCount: 10,
      actionVerb: "捞清了暴发的绿藻",
    },
    hyacinth_surge: {
      id: "hyacinth_surge",
      title: "水葫芦泛滥",
      toolName: "钩爪清葫芦",
      toolImg: PROPS.claw,
      targetImg: "assets/cedareco/species/species_06.webp",
      desc: "外来水葫芦正在封锁水面阳光，用钩爪快速抓除蔓延的水葫芦！",
      targetCount: 9,
      actionVerb: "用钩爪清除了泛滥的水葫芦",
    },
    vole_burrow: {
      id: "vole_burrow",
      title: "岸边鼠患",
      toolName: "锤子驱田鼠",
      toolImg: PROPS.hammer,
      targetImg: PROPS.volePeek,
      holeImg: PROPS.voleHole,
      desc: "田鼠在池岸打洞偷啃芦苇根！盯着鼠洞，趁田鼠探头时轻敲赶走它们！",
      targetCount: 8,
      actionVerb: "赶走了岸边打洞的田鼠",
    },
    apple_snail: {
      id: "apple_snail",
      title: "福寿螺入侵",
      toolName: "清理福寿螺",
      toolImg: PROPS.claw,
      targetImg: "assets/cedareco/species/species_24.webp",
      desc: "福寿螺正顺着岸边啃食睡莲与芦苇，快把它们逐个夹走！",
      targetCount: 9,
      actionVerb: "清理了岸边入侵的福寿螺",
    },
    winter_freeze: {
      id: "winter_freeze",
      title: "寒冬封冰缺氧",
      toolName: "锤子凿冰透气",
      toolImg: PROPS.hammer,
      targetImg: PROPS.iceThinCrack,
      desc: "严寒将池面彻底封冻，水下溶氧骤降！连续敲击冰面凿出透气冰洞！",
      targetCount: 12,
      actionVerb: "凿开了冬日冰面让池水恢复透气",
    },
    leaf_clog: {
      id: "leaf_clog",
      title: "枯叶淤积",
      toolName: "捞网清枯叶",
      toolImg: PROPS.net,
      targetImg: PROPS.deadLeaf,
      desc: "秋风卷来大批枯叶沉底腐败，快用捞网把水面枯叶打捞干净！",
      targetCount: 10,
      actionVerb: "打捞干净了淤积水面的枯叶",
    },
  };

  var SEASONS = ["春", "夏", "秋", "冬"];
  var WEATHERS_BY_SEASON = {
    "春": ["晴", "微雨", "多云", "春寒", "和风"],
    "夏": ["晴", "雷阵雨", "多云", "闷热", "晚风"],
    "秋": ["晴", "秋雨", "大风", "秋霜", "薄雾"],
    "冬": ["晴", "小雪", "阴冷", "大雪", "寒风"],
  };

  return {
    SCENES: SCENES,
    PROPS: PROPS,
    SPECIES: SPECIES,
    SPECIES_BY_ID: SPECIES_BY_ID,
    DISASTERS: DISASTERS,
    SEASONS: SEASONS,
    WEATHERS_BY_SEASON: WEATHERS_BY_SEASON,
  };
});

