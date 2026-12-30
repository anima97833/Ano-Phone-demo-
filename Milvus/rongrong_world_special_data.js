/**
 * 绒绒世界 · 特殊异兽彩蛋 & 空罐子独立数据模块 (Milvus/rongrong_world_special_data.js)
 * 职责：
 * 1. 收录 绒绒/特殊/ 全部 7 种特殊产物（跨猫池/犬池共享图鉴）
 * 2. 提供 SP 异兽绯金流光视觉配置与空罐子概率参数（特殊 2.2% / 空罐 12% / 十连最多 3 空罐）
 * 3. 提供极简手绘碎陶空罐矢量 SVG（零 Emoji）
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

  var SP_RARITY_CONFIG = {
    code: 'SP',
    label: '异兽',
    dupDust: 50,
    accent: '#E8534A',
    glow: 'rgba(244, 118, 86, 0.78)',
    badgeBg: 'linear-gradient(135deg, #B8292F, #E86A4A 52%, #F6C667)',
    badgeText: '#FFF9EC'
  };

  var GATE_CONFIG = {
    specialRate: 0.022,   // 2.2%（严格落在 1%–3% 区间，猫/犬双池通用）
    specialLambda: 0.15,  // 特殊异兽内部弱重复衰减系数
    emptyRate: 0.12,      // 12.0% 空罐子几率
    emptyDust: 3,         // 空罐子安慰返还毛团
    maxEmptyPerTen: 3     // 单次十连最多出现 3 个空罐防极端挫败
  };

  // 7 种特殊产物：[fullName, shortName, exactFileName]
  var RAW_SPECIAL_LIST = [
    ['狐绒·周瑜', '周瑜', '狐绒·周瑜.png'],
    ['兔绒·葛洪', '葛洪', '兔绒·葛洪.png'],
    ['猴绒·祢衡', '祢衡', '猴绒·祢衡.png'],
    ['狸绒·张邈', '张邈', '狸绒·张邈.png'],
    ['鼬绒·张郃', '张郃', '鼬绒·张郃.png'],
    ['鸢绒·绣球', '绣球', '鸢绒·绣球.png'],
    ['狗绒绒·飞云', '飞云', '狗绒绒·飞云.png']
  ];

  var SPECIAL_POOL = RAW_SPECIAL_LIST.map(function (entry, idx) {
    var fullName = entry[0];
    var shortName = entry[1];
    var fileName = entry[2];
    var rawPath = '绒绒/特殊/' + fileName;
    return {
      id: 'sp_' + String(idx + 1).padStart(3, '0'),
      pool: 'special',
      shortName: shortName,
      fullName: fullName,
      rarity: 'SP',
      rarityLabel: SP_RARITY_CONFIG.label,
      baseWeight: 1.0,
      dupDust: SP_RARITY_CONFIG.dupDust,
      fileName: fileName,
      rawPath: rawPath,
      imageUrl: encodeAssetPath(rawPath)
    };
  });

  var SPECIAL_BY_ID = {};
  SPECIAL_POOL.forEach(function (item) {
    SPECIAL_BY_ID[item.id] = item;
  });

  // 极简手绘裂开空陶罐 SVG（带袅袅轻烟，无 Emoji）
  var EMPTY_JAR_SVG = [
    '<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
    '  <path d="M44 34c-2-6 4-11 2-17M62 28c-1-5 5-9 3-15M78 36c1-5 6-8 5-13" stroke="#E8DAC2" stroke-width="2.4" stroke-linecap="round" opacity="0.72"/>',
    '  <ellipse cx="60" cy="98" rx="34" ry="7" fill="rgba(0,0,0,0.28)"/>',
    '  <path d="M30 56c-5 14-2 32 10 38h39c12-6 15-24 10-38l-11 6-8-10-10 9-9-11-10 10-11-4z" fill="rgba(232,213,183,0.18)" stroke="#E5CFA8" stroke-width="3" stroke-linejoin="round"/>',
    '  <path d="M51 50l6 15-5 11 7 12" stroke="#E5CFA8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>',
    '  <path d="M22 84l11-4-3 10-8-6zM91 79l10 5-9 6-1-11z" fill="rgba(232,213,183,0.22)" stroke="#E5CFA8" stroke-width="2.2" stroke-linejoin="round"/>',
    '</svg>'
  ].join('');

  var API = {
    version: '1.0.0',
    SP_RARITY_CONFIG: SP_RARITY_CONFIG,
    GATE_CONFIG: GATE_CONFIG,
    SPECIAL_POOL: SPECIAL_POOL,
    SPECIAL_BY_ID: SPECIAL_BY_ID,
    EMPTY_JAR_SVG: EMPTY_JAR_SVG,
    encodeAssetPath: encodeAssetPath,
    getSpecialById: function (id) {
      return SPECIAL_BY_ID[id] || null;
    }
  };

  global.RongrongWorldSpecialData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

