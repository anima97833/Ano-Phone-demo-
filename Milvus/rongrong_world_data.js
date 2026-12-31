/**
 * 绒绒世界 · 静态数据与资源注册表 (Milvus/rongrong_world_data.js)
 * 职责：
 * 1. 统一管理「猫-招募」82只猫绒绒清单（含特例文件名安全映射与 SSR/SR/R 品阶分档）
 * 2. 提供三套坐标锁定舞台参数（猫-招募、单敲、十连）及 10 罐 3-4-3 精准坐标矩阵
 * 3. 提供中文/中间点路径安全编码工具 encodeAssetPath
 * 4. 预留二期「狗绒绒 / 特殊绒绒」卡池扩展槽位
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
    homeBg: '绒绒/图片文件/主页面-新.jpg',
    homeDockSprite: '绒绒/图片文件/招募和任务.png',
    homeBagIcon: '绒绒/图片文件/背包.png',
    homeAdventureIcon: '绒绒/图片文件/局内游戏/冒险图标.png',
    catRecruitBg: '绒绒/图片文件/猫-招募.jpg',
    singleResultBg: '绒绒/图片文件/单敲.jpg',
    tenResultBg: '绒绒/图片文件/十连.jpg',
    jarSprite: '绒绒/图片文件/罐子.png',
    hammerSprite: '绒绒/图片文件/锤子.png'
  };

  var STAGES = {
    catRecruit: { width: 1200, height: 2238, aspect: 1200 / 2238 },
    singleResult: { width: 1199, height: 2345, aspect: 1199 / 2345 },
    tenResult: { width: 1103, height: 2593, aspect: 1103 / 2593 }
  };

  // 对照 绒绒/图片文件/猫-招募-参考.jpg 的 10 罐 3-4-3 交错站位（基于 1200x2238 舞台百分比）
  var JAR_SLOTS = [
    // 第一排（3罐）
    { index: 0, row: 0, left: 15.2, top: 39.8, width: 25.8, zIndex: 11 },
    { index: 1, row: 0, left: 39.8, top: 39.3, width: 25.8, zIndex: 12 },
    { index: 2, row: 0, left: 65.2, top: 41.8, width: 25.8, zIndex: 13 },
    // 第二排（4罐）
    { index: 3, row: 1, left: 8.2,  top: 54.0, width: 25.4, zIndex: 21 },
    { index: 4, row: 1, left: 32.0, top: 55.0, width: 25.4, zIndex: 22 },
    { index: 5, row: 1, left: 56.2, top: 54.8, width: 25.4, zIndex: 23 },
    { index: 6, row: 1, left: 77.6, top: 57.5, width: 24.4, zIndex: 24 },
    // 第三排（3罐）
    { index: 7, row: 2, left: 12.6, top: 69.0, width: 25.8, zIndex: 31 },
    { index: 8, row: 2, left: 38.6, top: 72.2, width: 25.8, zIndex: 32 },
    { index: 9, row: 2, left: 65.8, top: 69.8, width: 25.8, zIndex: 33 }
  ];

  // 品阶配置：绝密 SSR (初始约 11%) / 机密 SR (约 34%) / 隐秘 R (约 55%)
  var RARITY_CONFIG = {
    SSR: {
      code: 'SSR',
      label: '绝密',
      baseWeight: 0.22,
      dupDust: 25,
      accent: '#E2A63B',
      glow: 'rgba(235, 184, 72, 0.72)',
      badgeBg: 'linear-gradient(135deg, #D99B38, #F4D27A)',
      badgeText: '#3A2106'
    },
    SR: {
      code: 'SR',
      label: '机密',
      baseWeight: 1.65,
      dupDust: 12,
      accent: '#9C78D4',
      glow: 'rgba(166, 128, 224, 0.58)',
      badgeBg: 'linear-gradient(135deg, #7C5BB5, #B798E8)',
      badgeText: '#FFFFFF'
    },
    R: {
      code: 'R',
      label: '隐秘',
      baseWeight: 2.95,
      dupDust: 6,
      accent: '#6EA39B',
      glow: 'rgba(126, 182, 173, 0.45)',
      badgeBg: 'linear-gradient(135deg, #56857E, #84B4AC)',
      badgeText: '#FFFFFF'
    }
  };

  // 82 只猫绒绒完整清单：[shortName, rarity, optionalExactFileName]
  var RAW_CAT_LIST = [
    ['阿蝉', 'SR'],
    ['安期', 'SR'],
    ['曹植', 'SSR'],
    ['陈登', 'SR'],
    ['程昱', 'SSR'],
    ['崔烈', 'R'],
    ['第五天', 'R'],
    ['董白', 'SSR'],
    ['董奉', 'SSR'],
    ['蛾使', 'R'],
    ['蜂使', 'R'],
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
    ['蔡琰', 'SSR', '猫绒绒·猫绒绒·蔡琰.png'],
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

  var CAT_POOL = RAW_CAT_LIST.map(function (entry, idx) {
    var shortName = entry[0];
    var rarity = entry[1];
    var fileName = entry[2] || ('猫绒绒·' + shortName + '.png');
    var rawPath = '绒绒/猫/' + fileName;
    var rCfg = RARITY_CONFIG[rarity] || RARITY_CONFIG.R;
    return {
      id: 'cat_' + String(idx + 1).padStart(3, '0'),
      pool: 'cat',
      shortName: shortName,
      fullName: '猫绒绒·' + shortName,
      rarity: rarity,
      rarityLabel: rCfg.label,
      baseWeight: rCfg.baseWeight,
      dupDust: rCfg.dupDust,
      fileName: fileName,
      rawPath: rawPath,
      imageUrl: encodeAssetPath(rawPath)
    };
  });

  var CAT_BY_ID = {};
  CAT_POOL.forEach(function (item) {
    CAT_BY_ID[item.id] = item;
  });

  var DEFAULT_SAVE_CONFIG = {
    storageKey: 'rongrong_world_save_v1',
    initialTokens: 30,
    singleCost: 1,
    tenCost: 10,
    dustPerToken: 30,
    walletCoinPerToken: 20
  };

  var API = {
    version: '1.0.0',
    ASSETS: ASSETS,
    STAGES: STAGES,
    JAR_SLOTS: JAR_SLOTS,
    RARITY_CONFIG: RARITY_CONFIG,
    CAT_POOL: CAT_POOL,
    CAT_BY_ID: CAT_BY_ID,
    DEFAULT_SAVE_CONFIG: DEFAULT_SAVE_CONFIG,
    encodeAssetPath: encodeAssetPath,
    getAssetUrl: function (key) {
      return encodeAssetPath(ASSETS[key] || '');
    },
    getCatById: function (id) {
      return CAT_BY_ID[id] || null;
    },
    getPoolSummary: function () {
      var counts = { SSR: 0, SR: 0, R: 0, total: CAT_POOL.length };
      CAT_POOL.forEach(function (c) {
        if (counts[c.rarity] !== undefined) counts[c.rarity]++;
      });
      return counts;
    }
  };

  global.RongrongWorldData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

