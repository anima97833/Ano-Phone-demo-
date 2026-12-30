/**
 * 绒绒世界 · 犬绒招募池独立数据模块 (Milvus/rongrong_world_dog_data.js)
 * 职责：
 * 1. 收录全部 85 只狗绒绒（含甘宁、垫-甘宁、垫-飞云），按 SSR(49)/SR(19)/R(17) 分档配权
 * 2. 提供犬-招募舞台参数 (980x1702)、犬-罐子 (523x560)、犬-锤子 (996x798) 与 10 罐 3-4-3 精准坐标
 * 3. 提供犬池专属 UI 热区坐标（路牌猫头切回、顶部计数、左侧木框卷轴、换一批、底部按钮）
 */
(function (global) {
  'use strict';

  function encodeAssetPath(rawPath) {
    if (!rawPath) return '';
    return String(rawPath)
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  var ASSETS = {
    dogRecruitBg: '绒绒/图片文件/犬-招募.jpg',
    dogJarSprite: '绒绒/图片文件/犬-罐子.png',
    dogHammerSprite: '绒绒/图片文件/犬-锤子.png'
  };

  var STAGE = {
    width: 980,
    height: 1702,
    aspect: 980 / 1702
  };

  var JAR_ASPECT = '523 / 560';

  // 对照 绒绒/图片文件/犬-招募-参考.jpg 的 10 罐 3-4-3 交错站位（基于 980x1702 舞台百分比）
  var JAR_SLOTS = [
    // 第一排（3罐）
    { index: 0, row: 0, left: 9.0,  top: 37.2, width: 24.4, zIndex: 11 },
    { index: 1, row: 0, left: 36.2, top: 39.2, width: 24.4, zIndex: 12 },
    { index: 2, row: 0, left: 65.0, top: 42.2, width: 24.4, zIndex: 13 },
    // 第二排（4罐）
    { index: 3, row: 1, left: 4.2,  top: 51.0, width: 23.8, zIndex: 21 },
    { index: 4, row: 1, left: 31.8, top: 54.6, width: 23.8, zIndex: 22 },
    { index: 5, row: 1, left: 55.8, top: 54.4, width: 23.8, zIndex: 23 },
    { index: 6, row: 1, left: 77.6, top: 57.6, width: 23.4, zIndex: 24 },
    // 第三排（3罐）
    { index: 7, row: 2, left: 10.4, top: 66.2, width: 24.4, zIndex: 31 },
    { index: 8, row: 2, left: 36.8, top: 70.6, width: 24.4, zIndex: 32 },
    { index: 9, row: 2, left: 64.2, top: 68.0, width: 24.4, zIndex: 33 }
  ];

  // 犬池界面热区布局（严格贴合 980x1702 犬-招募.jpg）
  var UI_LAYOUT = {
    tokenNum: { left: '32.5%', top: '4.55%', width: '13.0%', height: '3.0%' },
    plusBtn: { left: '45.5%', top: '4.1%', width: '6.0%', height: '3.9%' },
    switchSignBtn: { left: '50.6%', top: '16.5%', width: '19.5%', height: '6.4%', ariaLabel: '切换至猫绒招募池', targetPool: 'cat' },
    scrollBoard: { left: '4.0%', top: '28.7%', width: '40.5%', height: '7.1%' },
    refreshBtn: { left: '78.0%', top: '37.2%', width: '18.0%', height: '3.6%' },
    handbookBtn: { left: '1.5%', top: '79.5%', width: '14.5%', height: '7.6%' },
    shopBtn: { left: '2.0%', top: '87.8%', width: '23.0%', height: '10.4%' },
    tenBtn: { left: '74.0%', top: '82.6%', width: '24.5%', height: '15.6%' },
    showCostOneOverlay: false, // 犬-招募.jpg 底部已自带数字 1，无需程序叠加
    hammerOffsetX: 0.30,
    hammerOffsetY: -5.4,
    hammerWidth: 28,
    tenHammerLeft: 36,
    tenHammerTop: 43,
    tenHammerWidth: 40
  };

  // 犬池品阶权重：49 SSR * 0.21 + 19 SR * 1.65 + 17 R * 2.95 => SSR 初始 11.21% / SR 34.15% / R 54.64%
  var RARITY_WEIGHTS = {
    SSR: 0.21,
    SR: 1.65,
    R: 2.95
  };

  var RARITY_DUST = {
    SSR: 25,
    SR: 12,
    R: 6
  };

  var RARITY_LABELS = {
    SSR: '绝密',
    SR: '机密',
    R: '隐秘'
  };

  // 85 只狗绒绒完整清单：[shortName, rarity, optionalExactFileName]
  var RAW_DOG_LIST = [
    ['阿蝉', 'SR'],
    ['安期', 'SR'],
    ['蔡琰', 'SSR'],
    ['曹植', 'SSR'],
    ['陈登', 'SR'],
    ['程昱', 'SSR'],
    ['崔烈', 'R'],
    ['第五天', 'R'],
    ['垫-飞云', 'SSR'],
    ['垫-甘宁', 'SSR'],
    ['董白', 'SSR'],
    ['董奉', 'SSR'],
    ['蛾使', 'R'],
    ['蜂使', 'R'],
    ['甘宁', 'SSR'],
    ['甘缇', 'SSR'],
    ['干吉', 'SSR'],
    ['高览', 'R'],
    ['公孙珊', 'SR'],
    ['关靖', 'R'],
    ['郭嘉', 'SSR'],
    ['郭解', 'SSR'],
    ['华佗', 'SSR'],
    ['黄盖', 'R'],
    ['黄月英', 'SSR'],
    ['贾诩', 'SSR'],
    ['孔融', 'SSR'],
    ['蒯越', 'SR'],
    ['李脱', 'SR'],
    ['李真', 'R'],
    ['凌统', 'SR'],
    ['令狐茂', 'SSR'],
    ['刘豹', 'SR'],
    ['刘繇', 'SR'],
    ['楼班', 'R'],
    ['鲁肃', 'SSR'],
    ['陆绩', 'R'],
    ['陆逊', 'SSR'],
    ['吕蒙', 'SSR'],
    ['马超', 'SSR'],
    ['马腾', 'SSR'],
    ['满宠', 'SSR'],
    ['毛玠', 'SR'],
    ['庞统', 'SSR'],
    ['雀使', 'R'],
    ['山九', 'R'],
    ['史子眇', 'SR'],
    ['眭固', 'R'],
    ['孙权', 'SSR'],
    ['孙尚香', 'SSR'],
    ['太史慈', 'SSR'],
    ['王粲', 'SSR'],
    ['王异', 'SSR'],
    ['文丑', 'SR'],
    ['伍丹', 'R'],
    ['戏学', 'SSR'],
    ['夏侯惇', 'SSR'],
    ['小红莲', 'SSR'],
    ['小乔', 'SSR'],
    ['徐庶', 'SSR'],
    ['徐稺', 'SSR'],
    ['许曼', 'SR'],
    ['许攸', 'R'],
    ['荀攸', 'SSR'],
    ['荀彧', 'SSR'],
    ['严白虎', 'SR'],
    ['严颜', 'SR'],
    ['颜良', 'SR'],
    ['杨阜', 'SR'],
    ['杨修', 'SSR'],
    ['鸢使', 'R'],
    ['张飞', 'SSR'],
    ['张角', 'SSR'],
    ['张闿', 'R'],
    ['张辽', 'SSR'],
    ['张鲁', 'SSR'],
    ['张修', 'SSR'],
    ['张绣', 'SSR'],
    ['张昭', 'SSR'],
    ['张仲景', 'SSR'],
    ['甄宓', 'SSR'],
    ['周群', 'SR'],
    ['朱然', 'SR'],
    ['诸葛诞', 'SSR'],
    ['诸葛瑾', 'SSR']
  ];

  var DOG_POOL = RAW_DOG_LIST.map(function (entry, idx) {
    var shortName = entry[0];
    var rarity = entry[1];
    var fileName = entry[2] || ('狗绒绒·' + shortName + '.png');
    var rawPath = '绒绒/狗/' + fileName;
    return {
      id: 'dog_' + String(idx + 1).padStart(3, '0'),
      pool: 'dog',
      shortName: shortName,
      fullName: '狗绒绒·' + shortName,
      rarity: rarity,
      rarityLabel: RARITY_LABELS[rarity] || '隐秘',
      baseWeight: RARITY_WEIGHTS[rarity] || RARITY_WEIGHTS.R,
      dupDust: RARITY_DUST[rarity] || RARITY_DUST.R,
      fileName: fileName,
      rawPath: rawPath,
      imageUrl: encodeAssetPath(rawPath)
    };
  });

  var DOG_BY_ID = {};
  DOG_POOL.forEach(function (item) {
    DOG_BY_ID[item.id] = item;
  });

  var API = {
    version: '1.0.0',
    ASSETS: ASSETS,
    STAGE: STAGE,
    JAR_ASPECT: JAR_ASPECT,
    JAR_SLOTS: JAR_SLOTS,
    UI_LAYOUT: UI_LAYOUT,
    DOG_POOL: DOG_POOL,
    DOG_BY_ID: DOG_BY_ID,
    encodeAssetPath: encodeAssetPath,
    getAssetUrl: function (key) {
      return encodeAssetPath(ASSETS[key] || '');
    },
    getDogById: function (id) {
      return DOG_BY_ID[id] || null;
    },
    getPoolSummary: function () {
      var counts = { SSR: 0, SR: 0, R: 0, total: DOG_POOL.length };
      DOG_POOL.forEach(function (d) {
        if (counts[d.rarity] !== undefined) counts[d.rarity]++;
      });
      return counts;
    }
  };

  global.RongrongWorldDogData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

