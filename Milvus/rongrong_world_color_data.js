/**
 * 绒绒世界 · 冒险「调色补绒」副游数据与光学混色内核
 * (Milvus/rongrong_world_color_data.js)
 * 职责：
 * 1. 定义 8 种国画矿物颜料（朱红/藤黄/群青/松绿/赭石/绛紫/胡粉/松烟）
 * 2. 实现光学减色+散射混合算法（蓝+黄得绿、红+黄得橘、加胡粉柔和提亮）
 * 3. 内置 sRGB -> XYZ -> CIELAB ΔE 人眼感知色差判定与智能方向微提示
 * 4. 固化 24 只实测取色宠物关卡表（零 Canvas 跨域污染，file:// 与 http:// 100% 一致）
 * 5. 管理闯关进度、递进难度阈值与碎毛团/食物/手绢奖励结算
 */
(function (global) {
  'use strict';

  var ASSET_DIR = '绒绒/图片文件/局内游戏/';
  var MAX_DROPS = 99999; // 无限添加颜料

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  var ASSETS = {
    adventureIcon: encodeAssetPath(ASSET_DIR + '冒险图标.png'),
    gameBg: encodeAssetPath(ASSET_DIR + '游戏页面.png'),
    dishImg: encodeAssetPath(ASSET_DIR + '颜料碟.png'),
    paletteImg: encodeAssetPath(ASSET_DIR + '调色盘.png'),
    buttonUi: encodeAssetPath(ASSET_DIR + '按钮UI.png')
  };

  /**
   * 8 种国画矿物颜料（供底部横向滑动颜料碟使用）
   */
  var PIGMENTS = [
    { id: 'zhu_hong',   name: '朱红', rgb: [206, 46, 48],   hex: '#CE2E30', isLight: false },
    { id: 'teng_huang', name: '藤黄', rgb: [242, 196, 56],  hex: '#F2C438', isLight: true  },
    { id: 'qun_qing',   name: '群青', rgb: [42, 78, 168],   hex: '#2A4EA8', isLight: false },
    { id: 'song_lv',    name: '松绿', rgb: [56, 146, 102],  hex: '#389266', isLight: false },
    { id: 'zhe_shi',    name: '赭石', rgb: [158, 92, 54],   hex: '#9E5C36', isLight: false },
    { id: 'jiang_zi',   name: '绛紫', rgb: [132, 48, 118],  hex: '#843076', isLight: false },
    { id: 'hu_fen',     name: '胡粉', rgb: [248, 244, 236], hex: '#F8F4EC', isLight: true  },
    { id: 'song_yan',   name: '松烟', rgb: [36, 36, 44],    hex: '#24242C', isLight: false }
  ];

  var PIGMENT_MAP = {};
  PIGMENTS.forEach(function (p) { PIGMENT_MAP[p.id] = p; });

  /**
   * 24 关精选实测取色宠物表（均从 绒绒/猫 与 绒绒/狗 真实像素均匀区采样，v≈0）
   * cx, cy 为缺失补色块在宠物立绘内的百分比中心坐标，targetRgb 为真实原色
   */
  var LEVEL_CATALOG = [
    // 第 1 ~ 3 关：入门启蒙（鲜明高饱和色，阈值 80%）
    { species: 'cat', petId: 'cat_046', colorName: '朱砂绛红', cx: 48, cy: 30, targetRgb: [166, 23, 41] },
    { species: 'cat', petId: 'cat_030', colorName: '丹砂赤红', cx: 64, cy: 56, targetRgb: [182, 54, 58] },
    { species: 'cat', petId: 'cat_021', colorName: '玫瑰胭脂', cx: 64, cy: 56, targetRgb: [186, 49, 96] },

    // 第 4 ~ 8 关：进阶混色（暖橘/蜜杏/酒红/靛青/黛青，阈值 85%）
    { species: 'dog', petId: 'dog_015', colorName: '焦糖姜橘', cx: 64, cy: 42, targetRgb: [196, 151, 105] },
    { species: 'cat', petId: 'cat_047', colorName: '暖阳蜜杏', cx: 34, cy: 36, targetRgb: [243, 202, 150] },
    { species: 'dog', petId: 'dog_021', colorName: '暗绯酒红', cx: 54, cy: 62, targetRgb: [148, 62, 79] },
    { species: 'cat', petId: 'cat_034', colorName: '靛蓝暮青', cx: 48, cy: 30, targetRgb: [54, 63, 92] },
    { species: 'cat', petId: 'cat_062', colorName: '松石黛青', cx: 48, cy: 42, targetRgb: [51, 74, 88] },

    // 第 9 ~ 15 关：高阶莫兰迪与复色（阈值 88%）
    { species: 'cat', petId: 'cat_048', colorName: '陶土珊瑚', cx: 48, cy: 52, targetRgb: [196, 140, 108] },
    { species: 'dog', petId: 'dog_023', colorName: '鹅黄米金', cx: 28, cy: 56, targetRgb: [220, 189, 147] },
    { species: 'cat', petId: 'cat_022', colorName: '玄冥暮紫', cx: 42, cy: 30, targetRgb: [61, 55, 91] },
    { species: 'dog', petId: 'dog_019', colorName: '浅樱藕粉', cx: 48, cy: 42, targetRgb: [233, 199, 202] },
    { species: 'cat', petId: 'cat_051', colorName: '烟雨青灰', cx: 54, cy: 30, targetRgb: [64, 80, 92] },
    { species: 'dog', petId: 'dog_024', colorName: '赭石古铜', cx: 38, cy: 52, targetRgb: [162, 133, 102] },
    { species: 'cat', petId: 'cat_035', colorName: '橄榄苔褐', cx: 48, cy: 36, targetRgb: [126, 110, 86] },

    // 第 16 ~ 24 关：大师循环池（阈值 90%）
    { species: 'cat', petId: 'cat_054', colorName: '深夜藏青', cx: 42, cy: 36, targetRgb: [46, 49, 79] },
    { species: 'dog', petId: 'dog_005', colorName: '奶杏焦糖', cx: 60, cy: 62, targetRgb: [216, 175, 134] },
    { species: 'cat', petId: 'cat_012', colorName: '蜜桃奶油', cx: 60, cy: 66, targetRgb: [238, 199, 163] },
    { species: 'cat', petId: 'cat_031', colorName: '暖沙拿铁', cx: 34, cy: 42, targetRgb: [184, 154, 130] },
    { species: 'cat', petId: 'cat_058', colorName: '栗壳摩卡', cx: 38, cy: 46, targetRgb: [133, 112, 95] },
    { species: 'dog', petId: 'dog_012', colorName: '深焙胡桃', cx: 48, cy: 42, targetRgb: [92, 74, 62] },
    { species: 'cat', petId: 'cat_019', colorName: '沉香可可', cx: 42, cy: 30, targetRgb: [110, 82, 69] },
    { species: 'cat', petId: 'cat_004', colorName: '宣纸亚麻', cx: 68, cy: 62, targetRgb: [208, 190, 166] },
    { species: 'cat', petId: 'cat_052', colorName: '淡金麦穗', cx: 48, cy: 52, targetRgb: [245, 215, 165] }
  ];

  // 扩展多宠物多部位真实像素采样池（76 组不同宠物/不同部位，凑满 100 组无限随机库）
  var EXTRA_PATCHES = [
    ['cat','cat_001',40,60,134,39,35],['cat','cat_001',40,28,96,77,69],['cat','cat_009',56,44,87,69,57],['cat','cat_009',40,28,86,68,56],
    ['cat','cat_011',56,68,193,171,153],['cat','cat_011',72,68,193,171,153],['cat','cat_017',56,68,156,64,83],['cat','cat_019',40,28,110,82,69],
    ['cat','cat_019',56,60,163,154,126],['cat','cat_021',64,60,181,47,93],['cat','cat_025',48,28,79,64,60],['cat','cat_029',40,28,96,79,74],
    ['cat','cat_031',72,68,184,154,130],['cat','cat_031',56,68,184,154,130],['cat','cat_033',56,44,57,72,98],['cat','cat_033',32,28,67,81,105],
    ['cat','cat_035',48,36,126,110,86],['cat','cat_035',40,52,214,189,154],['cat','cat_045',56,36,83,76,68],['cat','cat_053',56,28,109,114,88],
    ['cat','cat_055',40,68,200,93,115],['cat','cat_055',48,36,126,110,86],['cat','cat_059',56,36,70,56,51],['cat','cat_067',56,44,231,210,174],
    ['cat','cat_071',48,36,52,55,76],['cat','cat_073',56,36,144,19,16],['cat','cat_077',64,28,239,223,197],['cat','cat_077',56,44,238,218,189],
    ['dog','dog_005',64,68,216,175,134],['dog','dog_005',48,28,96,78,73],['dog','dog_007',40,28,119,106,97],['dog','dog_013',64,68,174,158,146],
    ['dog','dog_013',32,52,174,158,146],['dog','dog_015',72,68,63,53,44],['dog','dog_015',48,28,64,62,86],['dog','dog_019',48,60,218,183,185],
    ['dog','dog_021',64,60,148,62,79],['dog','dog_021',48,68,148,62,79],['dog','dog_023',32,52,220,190,148],['dog','dog_023',48,36,46,37,30],
    ['dog','dog_025',56,60,181,47,92],['dog','dog_025',48,44,193,71,113],['dog','dog_027',56,68,60,67,72],['dog','dog_029',56,60,145,127,113],
    ['dog','dog_029',56,36,145,127,113],['dog','dog_033',40,44,202,161,114],['dog','dog_033',40,28,93,77,72],['dog','dog_035',64,68,184,154,130],
    ['dog','dog_035',48,68,184,154,130],['dog','dog_037',64,68,224,192,169],['dog','dog_039',24,52,231,214,190],['dog','dog_043',40,28,114,94,88],
    ['dog','dog_043',56,60,238,224,201],['dog','dog_045',40,52,187,167,158],['dog','dog_045',24,52,187,167,158],['dog','dog_049',48,28,169,25,43],
    ['dog','dog_049',56,68,68,61,55],['dog','dog_051',32,60,196,140,108],['dog','dog_051',56,68,196,140,108],['dog','dog_053',48,36,120,74,54],
    ['dog','dog_055',48,28,85,69,64],['dog','dog_057',48,36,46,49,79],['dog','dog_061',40,68,126,107,93],['dog','dog_061',32,52,126,107,93],
    ['dog','dog_065',40,28,55,73,83],['dog','dog_065',56,28,67,53,39],['dog','dog_069',56,52,138,121,108],['dog','dog_069',40,28,83,75,70],
    ['dog','dog_071',48,28,64,55,53],['dog','dog_073',32,44,211,162,107],['dog','dog_075',72,36,82,109,123],['dog','dog_075',56,60,99,73,72],
    ['dog','dog_079',72,68,213,188,155],['dog','dog_083',48,52,252,230,198],['dog','dog_083',32,52,252,230,198],['dog','dog_085',48,28,76,57,56]
  ];

  EXTRA_PATCHES.forEach(function (row) {
    LEVEL_CATALOG.push({
      species: row[0],
      petId: row[1],
      colorName: '原毛色',
      cx: row[2],
      cy: row[3],
      targetRgb: [row[4], row[5], row[6]]
    });
  });

  // ==================== 光学减色 + 柔光散射颜料混合 ====================
  function toLinear(c255) {
    var v = Math.max(0.015, Math.min(1, c255 / 255));
    return Math.pow(v, 2.2);
  }

  function toSrgb(lin) {
    var v = Math.max(0, Math.min(1, lin));
    return Math.round(Math.pow(v, 1 / 2.2) * 255);
  }

  /**
   * 将多滴颜料按绘画减色直觉混合为最终 RGB
   * - 有色颜料采用几何透射率（减色）混合，确保 群青+藤黄=青绿、朱红+藤黄=暖橘
   * - 胡粉（白）采用柔和散射提亮，调出自然莫兰迪浅色不发脏
   */
  function mixPigmentDrops(dropIds) {
    if (!Array.isArray(dropIds) || dropIds.length === 0) return null;
    var valid = [];
    dropIds.forEach(function (id) {
      if (PIGMENT_MAP[id]) valid.push(PIGMENT_MAP[id]);
    });
    if (valid.length === 0) return null;
    if (valid.length === 1) return valid[0].rgb.slice();

    var n = valid.length;
    var sumLogR = 0, sumLogG = 0, sumLogB = 0;
    var sumLinR = 0, sumLinG = 0, sumLinB = 0;
    var whiteCount = 0;

    valid.forEach(function (p) {
      var lr = toLinear(p.rgb[0]);
      var lg = toLinear(p.rgb[1]);
      var lb = toLinear(p.rgb[2]);
      sumLogR += Math.log(lr);
      sumLogG += Math.log(lg);
      sumLogB += Math.log(lb);
      sumLinR += lr;
      sumLinG += lg;
      sumLinB += lb;
      if (p.id === 'hu_fen') whiteCount += 1;
    });

    // 减色分量（几何平均）与散射分量（算术平均）按胡粉比例平滑融合
    var subR = Math.exp(sumLogR / n);
    var subG = Math.exp(sumLogG / n);
    var subB = Math.exp(sumLogB / n);

    var addR = sumLinR / n;
    var addG = sumLinG / n;
    var addB = sumLinB / n;

    // 含胡粉越多，越偏向散射提亮；纯有色颜料以 72% 减色为主保持鲜艳色相
    var scatterWeight = Math.min(0.86, 0.28 + (whiteCount / n) * 0.68);
    var mixR = subR * (1 - scatterWeight) + addR * scatterWeight;
    var mixG = subG * (1 - scatterWeight) + addG * scatterWeight;
    var mixB = subB * (1 - scatterWeight) + addB * scatterWeight;

    return [toSrgb(mixR), toSrgb(mixG), toSrgb(mixB)];
  }

  function rgbToHex(rgb) {
    if (!rgb || rgb.length < 3) return '#E8E3DA';
    var h = function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'); };
    return '#' + h(rgb[0]) + h(rgb[1]) + h(rgb[2]);
  }

  // ==================== sRGB -> CIELAB ΔE 感知色差判定 ====================
  function srgbToLab(rgb) {
    var r = rgb[0] / 255;
    var g = rgb[1] / 255;
    var b = rgb[2] / 255;
    r = r > 0.04045 ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
    g = g > 0.04045 ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
    b = b > 0.04045 ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

    var x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    var y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.00000;
    var z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;

    var f = function (t) { return t > 0.008856 ? Math.cbrt(t) : (7.787 * t) + (16 / 116); };
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function getPassThreshold(levelNum) {
    var lv = Math.max(1, Math.floor(Number(levelNum) || 1));
    if (lv <= 3) return 80;
    if (lv <= 8) return 85;
    if (lv <= 15) return 88;
    return 90;
  }

  function evaluateColorMatch(mixedRgb, targetRgb, levelNum) {
    var threshold = getPassThreshold(levelNum);
    if (!mixedRgb || !targetRgb) {
      return { passed: false, accuracy: 0, deltaE: 99, threshold: threshold, hint: '请先点选颜料碟调色' };
    }
    var labA = srgbToLab(mixedRgb);
    var labB = srgbToLab(targetRgb);
    var dL = labA[0] - labB[0];
    var da = labA[1] - labB[1];
    var db = labA[2] - labB[2];
    var deltaE = Math.sqrt(dL * dL + da * da + db * db);
    var accuracy = Math.max(0, Math.min(100, Math.round(100 - deltaE * 1.35)));
    var passed = accuracy >= threshold;

    var hint = '色彩恰如其分，天衣无缝！';
    if (!passed) {
      var absL = Math.abs(dL), absA = Math.abs(da), absB = Math.abs(db);
      if (absL >= absA && absL >= absB) {
        hint = dL > 0 ? '略微偏浅了，可补一滴松烟或深色压暗' : '略微偏深了，可加一滴胡粉柔和提亮';
      } else if (absA >= absB) {
        hint = da > 0 ? '略微偏红，可加少许松绿或群青中和' : '略微偏绿，可补一点朱红或赭石';
      } else {
        hint = db > 0 ? '略微偏暖黄，可添少许群青或绛紫调冷' : '略微偏冷蓝，可补一点藤黄或赭石调暖';
      }
    }

    return {
      passed: passed,
      accuracy: accuracy,
      deltaE: Number(deltaE.toFixed(2)),
      threshold: threshold,
      hint: hint
    };
  }

  // ==================== 关卡读取、中文关数与存档结算 ====================
  function formatChineseLevel(num) {
    var n = Math.max(1, Math.floor(Number(num) || 1));
    var digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (n < 10) return '第' + digits[n] + '关';
    if (n < 20) return '第十' + (n === 10 ? '' : digits[n % 10]) + '关';
    if (n < 100) {
      var tens = Math.floor(n / 10);
      var ones = n % 10;
      return '第' + digits[tens] + '十' + (ones === 0 ? '' : digits[ones]) + '关';
    }
    return '第' + n + '关';
  }

  function buildLevelFromEntry(levelNum, base) {
    var lv = Math.max(1, Math.floor(Number(levelNum) || 1));
    var pet = null;
    if (base.species === 'dog' && global.RongrongWorldDogData) {
      pet = global.RongrongWorldDogData.getDogById(base.petId);
    } else if (global.RongrongWorldData) {
      pet = global.RongrongWorldData.getCatById(base.petId);
    }
    return {
      levelNum: lv,
      levelTitle: formatChineseLevel(lv),
      threshold: getPassThreshold(lv),
      patchKey: base.species + ':' + base.petId + '@' + base.cx + ',' + base.cy,
      species: base.species,
      petId: base.petId,
      pet: pet,
      colorName: base.colorName || '原毛色',
      cx: base.cx,
      cy: base.cy,
      targetRgb: base.targetRgb.slice(),
      targetHex: rgbToHex(base.targetRgb)
    };
  }

  /**
   * 无限随机抽取关卡：每次随机挑选不同宠物与不同部位，避免连续重复
   */
  function pickRandomLevelConfig(levelNum, excludePatchKey, excludePetId) {
    var pool = LEVEL_CATALOG.filter(function (item) {
      var k = item.species + ':' + item.petId + '@' + item.cx + ',' + item.cy;
      if (excludePatchKey && k === excludePatchKey) return false;
      if (excludePetId && item.petId === excludePetId) return false;
      return true;
    });
    if (pool.length === 0) pool = LEVEL_CATALOG;
    var chosen = pool[Math.floor(Math.random() * pool.length)];
    return buildLevelFromEntry(levelNum, chosen);
  }

  function getLevelConfig(levelNum) {
    return pickRandomLevelConfig(levelNum, null, null);
  }

  function createDefaultAdventureState() {
    return { level: 1, bestLevel: 0, totalClears: 0 };
  }

  function ensureAdventureState(save) {
    if (!save || typeof save !== 'object') return createDefaultAdventureState();
    if (!save.adventureState || typeof save.adventureState !== 'object') {
      save.adventureState = createDefaultAdventureState();
      return save.adventureState;
    }
    var st = save.adventureState;
    st.level = Math.max(1, Math.floor(Number(st.level) || 1));
    st.bestLevel = Math.max(0, Math.floor(Number(st.bestLevel) || 0));
    st.totalClears = Math.max(0, Math.floor(Number(st.totalClears) || 0));
    return st;
  }

  function grantLevelClearReward(save, levelNum) {
    var st = ensureAdventureState(save);
    var lv = Math.max(1, Math.floor(Number(levelNum) || st.level));
    var dust = lv <= 3 ? 8 : (lv <= 8 ? 10 : (lv <= 15 ? 12 : 15));
    save.fluffDust = Math.max(0, Math.floor(Number(save.fluffDust) || 0)) + dust;

    var bonusText = '';
    if (lv % 5 === 0) {
      // 每逢第 5 关额外赠送随机 1 份食物（第 10/20 关额外再赠 1 条手绢）
      if (global.RongrongWorldFoodData && Array.isArray(global.RongrongWorldFoodData.FOODS)) {
        var foods = global.RongrongWorldFoodData.FOODS;
        var picked = foods[Math.floor(Math.random() * foods.length)];
        if (!save.foodInventory || typeof save.foodInventory !== 'object') {
          save.foodInventory = global.RongrongWorldFoodData.createInitialInventory();
        }
        save.foodInventory[picked.id] = (save.foodInventory[picked.id] || 0) + 1;
        bonusText = picked.name + '×1';
      }
      if (lv % 10 === 0 && global.RongrongWorldWorkData && typeof global.RongrongWorldWorkData.ensureSootheInventory === 'function') {
        var sinv = global.RongrongWorldWorkData.ensureSootheInventory(save);
        sinv.sooth_kerchief = (sinv.sooth_kerchief || 0) + 1;
        bonusText = bonusText ? (bonusText + ' · 手绢×1') : '手绢×1';
      }
    }

    st.bestLevel = Math.max(st.bestLevel, lv);
    st.totalClears += 1;
    st.level = lv + 1;

    return { dust: dust, bonusText: bonusText, nextLevel: st.level };
  }

  var API = {
    version: '1.0.0',
    MAX_DROPS: MAX_DROPS,
    ASSETS: ASSETS,
    PIGMENTS: PIGMENTS,
    LEVEL_CATALOG: LEVEL_CATALOG,
    mixPigmentDrops: mixPigmentDrops,
    rgbToHex: rgbToHex,
    srgbToLab: srgbToLab,
    getPassThreshold: getPassThreshold,
    evaluateColorMatch: evaluateColorMatch,
    formatChineseLevel: formatChineseLevel,
    pickRandomLevelConfig: pickRandomLevelConfig,
    getLevelConfig: getLevelConfig,
    createDefaultAdventureState: createDefaultAdventureState,
    ensureAdventureState: ensureAdventureState,
    grantLevelClearReward: grantLevelClearReward
  };

  global.RongrongWorldColorData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

