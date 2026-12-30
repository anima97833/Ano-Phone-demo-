/**
 * 绒绒世界 · 食物数据与性格喜好/严苛升级数值引擎 (Milvus/rongrong_world_food_data.js)
 * 职责：
 * 1. 收录 绒绒/图片文件/食物/ 全部 18 种食物元数据与 2048x2048 九宫格精准单格裁切框
 * 2. 18 种食物 × 16 型性格（4 大性格族）精准契合判定（本命喜好 / 颇为合口 / 平平无奇 / 不合胃口）
 * 3. 苛刻升级经验曲线（Lv.1 -> Lv.10）与喜好暴击倍率纯函数结算
 * 4. 初始库存生成（全 18 种初始数量均为 1，暂不开放获取途径）与背包档案「喜好」格式化
 */
(function (global) {
  'use strict';

  var FOOD_BASE_DIR = '绒绒/图片文件/食物/';
  var MAX_LEVEL = 10;
  var FIRST_FAVORITE_BONUS = 25;

  // 三档食物基础经验（严格控制基数，依赖契合度倍率拉开差距）
  var TIER_BASE_EXP = {
    1: 10,
    2: 14,
    3: 18
  };

  // 严苛契合度倍率（本命喜好 vs 不合胃口拉开 18 倍差距，vs 普通拉开 9 倍差距）
  var MATCH_CONFIG = {
    favorite: {
      tier: 'favorite',
      label: '本命喜好',
      multiplier: 4.5,
      affectionDelta: 8,
      moodDelta: 15,
      color: '#F59E0B',
      accentBg: 'linear-gradient(135deg, #D97706, #F59E0B)'
    },
    liked: {
      tier: 'liked',
      label: '颇为合口',
      multiplier: 1.6,
      affectionDelta: 3,
      moodDelta: 6,
      color: '#3B9A6E',
      accentBg: 'linear-gradient(135deg, #2E8059, #4CB080)'
    },
    neutral: {
      tier: 'neutral',
      label: '味道一般',
      multiplier: 0.5,
      affectionDelta: 1,
      moodDelta: 1,
      color: '#8D7B6C',
      accentBg: 'linear-gradient(135deg, #746458, #99887A)'
    },
    disliked: {
      tier: 'disliked',
      label: '不合胃口',
      multiplier: 0.25,
      affectionDelta: 0,
      moodDelta: -3,
      color: '#A15555',
      accentBg: 'linear-gradient(135deg, #8B4343, #B36565)'
    }
  };

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  /**
   * 18 种食物完整清单
   * crop 为 2048x2048 原图内对应单格实测安全包围盒，避免跨格微噪点
   * 每种 16 型性格均覆盖 2~3 种本命喜好食物，跨 1/2/3 档均衡分布
   */
  var RAW_FOODS = [
    // ===== 1 档 · 寻常小食（6 种） =====
    {
      id: 'di_gua',
      name: '地瓜',
      file: '地瓜.png',
      tier: 1,
      flavor: '暖甜绵软',
      crop: { x: 104, y: 184, w: 528, h: 376 },
      preferredGroups: ['easygoing'],
      favoriteTypes: ['eas_dreamer', 'eas_optimist'],
      dislikedTypes: ['con_leader'],
      reactions: {
        favorite: '热乎乎的甜香味让它幸福得直晃耳朵！',
        liked: '绵密香甜，吃得津津有味。',
        neutral: '慢慢啃完了，似乎觉得有点干。',
        disliked: '闻了闻，勉强咬了一小口就别过头去。'
      }
    },
    {
      id: 'kao_bing',
      name: '烤饼',
      file: '烤饼.png',
      tier: 1,
      flavor: '焦香耐嚼',
      crop: { x: 1420, y: 1508, w: 536, h: 384 },
      preferredGroups: ['independent'],
      favoriteTypes: ['ind_lonewolf', 'ind_thinker'],
      dislikedTypes: ['out_trend'],
      reactions: {
        favorite: '干脆利落的麦香正合它心意，连碎屑都舔干净了！',
        liked: '酥脆扎实，点头表示认可。',
        neutral: '嚼了两口，神情波澜不惊。',
        disliked: '觉得太朴素了，眼神里写着嫌弃。'
      }
    },
    {
      id: 'li_zi',
      name: '栗子',
      file: '栗子.png',
      tier: 1,
      flavor: '清甜粉糯',
      crop: { x: 1436, y: 834, w: 504, h: 400 },
      preferredGroups: ['independent', 'easygoing'],
      favoriteTypes: ['ind_artist', 'eas_softie'],
      dislikedTypes: ['con_gogetter'],
      reactions: {
        favorite: '小口小口剥着吃，眼睛亮成了小月牙！',
        liked: '粉糯清甜，心情好了不少。',
        neutral: '嚼完便安静坐回原地。',
        disliked: '嫌剥壳太麻烦，只尝了一点点。'
      }
    },
    {
      id: 'bao_zi',
      name: '包子',
      file: '包子.png',
      tier: 1,
      flavor: '松软鲜香',
      crop: { x: 1420, y: 1516, w: 568, h: 408 },
      preferredGroups: ['confident', 'easygoing'],
      favoriteTypes: ['con_gogetter', 'eas_buddy'],
      dislikedTypes: ['ind_thinker'],
      reactions: {
        favorite: '一口闷下去满嘴肉汁，开心得原地蹦跶！',
        liked: '皮薄馅足，吃得很满足。',
        neutral: '中规中矩，填饱了肚子。',
        disliked: '觉得味道太日常，没什么兴致。'
      }
    },
    {
      id: 'yao_yao_quan',
      name: '咬咬圈',
      file: '咬咬圈.png',
      tier: 1,
      flavor: '酥脆解馋',
      crop: { x: 56, y: 866, w: 568, h: 344 },
      preferredGroups: ['outgoing'],
      favoriteTypes: ['out_entertain', 'out_energetic'],
      dislikedTypes: ['ind_lonewolf'],
      reactions: {
        favorite: '咔嚓咔嚓咬得停不下来，玩心大起！',
        liked: '又脆又好玩，尾巴摇成小风扇。',
        neutral: '叼起来晃了两下才吞下去。',
        disliked: '觉得太幼稚了，高冷地扭过脑袋。'
      }
    },
    {
      id: 'tian_zhou',
      name: '甜粥',
      file: '甜粥.png',
      tier: 1,
      flavor: '温润甜糯',
      crop: { x: 778, y: 786, w: 496, h: 488 },
      preferredGroups: ['easygoing'],
      favoriteTypes: ['eas_buddy', 'eas_softie'],
      dislikedTypes: ['con_adventurer'],
      reactions: {
        favorite: '暖融融的甜粥下肚，舒服得直打呼噜！',
        liked: '温润顺口，温柔地蹭了蹭碗沿。',
        neutral: '喝了几口，没有太大波澜。',
        disliked: '觉得太清淡黏糊，不太提得起劲。'
      }
    },

    // ===== 2 档 · 精制佳肴（7 种） =====
    {
      id: 'yu_bing',
      name: '鱼饼',
      file: '鱼饼.png',
      tier: 2,
      flavor: '鲜弹咸香',
      crop: { x: 56, y: 1532, w: 576, h: 376 },
      preferredGroups: ['independent', 'outgoing'],
      favoriteTypes: ['ind_freespirit', 'out_charmer'],
      dislikedTypes: ['eas_dreamer'],
      reactions: {
        favorite: '鲜弹的鱼香瞬间俘获了它，眼里闪着小星星！',
        liked: '弹牙鲜美，吃得相当顺心。',
        neutral: '慢吞吞吃完了，反应平平。',
        disliked: '被鱼腥气冲了一下，轻轻皱起眉头。'
      }
    },
    {
      id: 'kao_yu',
      name: '烤鱼',
      file: '烤鱼.png',
      tier: 2,
      flavor: '炭火焦鲜',
      crop: { x: 1444, y: 144, w: 512, h: 456 },
      preferredGroups: ['independent', 'confident'],
      favoriteTypes: ['ind_lonewolf', 'con_adventurer'],
      dislikedTypes: ['eas_softie'],
      reactions: {
        favorite: '焦脆炭香直击灵魂，它叼着鱼串开心得直转圈！',
        liked: '外酥里嫩，很有江湖风味。',
        neutral: '仔细挑完鱼肉吃下，表现淡定。',
        disliked: '觉得烟火气有点重，只舔了两下。'
      }
    },
    {
      id: 'tao_zi',
      name: '桃子',
      file: '桃子.png',
      tier: 2,
      flavor: '清脆多汁',
      crop: { x: 770, y: 1484, w: 504, h: 424 },
      preferredGroups: ['easygoing', 'outgoing'],
      favoriteTypes: ['out_charmer', 'eas_dreamer'],
      dislikedTypes: ['ind_lonewolf'],
      reactions: {
        favorite: '清甜桃汁溅了一鼻尖，甜得它直眯眼！',
        liked: '果香四溢，清爽又讨喜。',
        neutral: '啃了几口，觉得还行。',
        disliked: '对甜腻水果毫无兴趣，敷衍咽下。'
      }
    },
    {
      id: 'zong_zi',
      name: '粽子',
      file: '粽子.png',
      tier: 2,
      flavor: '箬叶幽香',
      crop: { x: 104, y: 818, w: 520, h: 424 },
      preferredGroups: ['independent'],
      favoriteTypes: ['ind_thinker', 'ind_freespirit'],
      dislikedTypes: ['out_energetic'],
      reactions: {
        favorite: '清雅箬叶香让它爱不释口，竟露出罕见的笑意！',
        liked: '软糯清香，很有节令风雅。',
        neutral: '一点一点啃完，神色如常。',
        disliked: '觉得黏牙太耽误跑跳，不太喜欢。'
      }
    },
    {
      id: 'dan_jiao_fan',
      name: '蛋浇饭',
      file: '蛋浇饭.png',
      tier: 2,
      flavor: '滑嫩浓醇',
      crop: { x: 1436, y: 826, w: 536, h: 432 },
      preferredGroups: ['easygoing', 'confident'],
      favoriteTypes: ['eas_optimist', 'con_designer'],
      dislikedTypes: ['ind_artist'],
      reactions: {
        favorite: '金灿灿的滑蛋拌米饭，一口下去元气拉满！',
        liked: '浓香顺滑，大口炫完了半碗。',
        neutral: '规规矩矩吃完，没有特别惊喜。',
        disliked: '觉得搭配太常见，提不起灵感。'
      }
    },
    {
      id: 'zhu_tong_fan',
      name: '竹筒饭',
      file: '竹筒饭.png',
      tier: 2,
      flavor: '清竹幽韵',
      crop: { x: 850, y: 120, w: 344, h: 504 },
      preferredGroups: ['independent', 'easygoing'],
      favoriteTypes: ['ind_artist', 'ind_freespirit'],
      dislikedTypes: ['out_entertain'],
      reactions: {
        favorite: '清冽竹香混着米香，让它陶醉得直点头！',
        liked: '雅致清香，风味颇为独特。',
        neutral: '闻了闻竹筒，慢悠悠吃完了。',
        disliked: '觉得太安静素雅，不够热闹过瘾。'
      }
    },
    {
      id: 'tang_hu_lu',
      name: '糖葫芦',
      file: '糖葫芦.png',
      tier: 2,
      flavor: '酸甜脆壳',
      crop: { x: 778, y: 1460, w: 488, h: 504 },
      preferredGroups: ['outgoing'],
      favoriteTypes: ['out_trend', 'out_entertain'],
      dislikedTypes: ['ind_thinker'],
      reactions: {
        favorite: '晶莹糖壳咔嚓脆响，是它最爱的市井小甜心！',
        liked: '酸酸甜甜，吃得眉飞色舞。',
        neutral: '舔了舔糖衣，感觉一般。',
        disliked: '被酸得眯起眼，默默后退了半步。'
      }
    },

    // ===== 3 档 · 珍馐御膳（5 种） =====
    {
      id: 'rou_gan',
      name: '肉干',
      file: '肉干.png',
      tier: 3,
      flavor: '厚实酱香',
      crop: { x: 56, y: 208, w: 568, h: 320 },
      preferredGroups: ['confident'],
      favoriteTypes: ['con_leader', 'con_adventurer', 'con_gogetter'],
      dislikedTypes: ['eas_dreamer'],
      reactions: {
        favorite: '霸道酱香与扎实嚼劲，完美击中它的王者味蕾！',
        liked: '越嚼越香，气势都足了几分。',
        neutral: '费了些力气嚼完，点点头。',
        disliked: '觉得太硬太费牙，咬不动几口。'
      }
    },
    {
      id: 'huo_tui',
      name: '火腿',
      file: '火腿.png',
      tier: 3,
      flavor: '醇厚咸鲜',
      crop: { x: 754, y: 160, w: 528, h: 416 },
      preferredGroups: ['confident', 'outgoing'],
      favoriteTypes: ['con_leader', 'out_entertain'],
      dislikedTypes: ['eas_softie'],
      reactions: {
        favorite: '大块吃肉的豪迈满足感，让它开心得原地转了两圈！',
        liked: '肉香浓郁，相当过瘾。',
        neutral: '尝了几口，觉得略微偏咸。',
        disliked: '觉得口味太重了，小口抿了一下便放下。'
      }
    },
    {
      id: 'feng_mi',
      name: '蜂蜜',
      file: '蜂蜜.png',
      tier: 3,
      flavor: '琥珀花蜜',
      crop: { x: 128, y: 1492, w: 472, h: 416 },
      preferredGroups: ['easygoing', 'outgoing'],
      favoriteTypes: ['eas_softie', 'out_charmer', 'out_trend'],
      dislikedTypes: ['con_gogetter'],
      reactions: {
        favorite: '琥珀般香甜的花蜜让它幸福到融化，耳朵尖都泛红了！',
        liked: '甜丝丝的，舔得满脸满足。',
        neutral: '沾了一点点尝鲜，神情平静。',
        disliked: '嫌太甜腻了，甩了甩爪子。'
      }
    },
    {
      id: 'pai_gu_tang',
      name: '排骨汤',
      file: '排骨汤.png',
      tier: 3,
      flavor: '文火浓汤',
      crop: { x: 1436, y: 160, w: 536, h: 392 },
      preferredGroups: ['easygoing', 'confident'],
      favoriteTypes: ['eas_buddy', 'eas_optimist', 'con_leader'],
      dislikedTypes: ['out_energetic'],
      reactions: {
        favorite: '醇厚鲜汤下肚，整只绒绒都散发着被宠爱的光！',
        liked: '鲜香暖胃，喝得一滴不剩。',
        neutral: '吹凉喝了几口，表现克制。',
        disliked: '嫌烫口要等太久，急得直跺脚。'
      }
    },
    {
      id: 'shou_qi_he_tun',
      name: '受气河豚',
      file: '受气河豚.png',
      tier: 3,
      flavor: '奇趣鲜味',
      crop: { x: 754, y: 858, w: 544, h: 360 },
      preferredGroups: ['independent', 'outgoing'],
      favoriteTypes: ['ind_artist', 'con_designer', 'out_energetic'],
      dislikedTypes: ['eas_buddy'],
      reactions: {
        favorite: '越奇怪越合它胃口！盯着圆滚滚的河豚兴奋得直拍爪！',
        liked: '新奇又鲜美，吃出了惊喜感。',
        neutral: '试探性咬了一口，觉得有点奇妙。',
        disliked: '看着鼓鼓囊囊的河豚有点害怕，只敢轻碰一下。'
      }
    }
  ];

  var FOODS = RAW_FOODS.map(function (item) {
    return {
      id: item.id,
      name: item.name,
      file: item.file,
      rawPath: FOOD_BASE_DIR + item.file,
      imageUrl: encodeAssetPath(FOOD_BASE_DIR + item.file),
      tier: item.tier,
      flavor: item.flavor,
      crop: item.crop,
      preferredGroups: item.preferredGroups.slice(),
      favoriteTypes: item.favoriteTypes.slice(),
      dislikedTypes: item.dislikedTypes.slice(),
      reactions: item.reactions
    };
  });

  var FOOD_MAP = {};
  FOODS.forEach(function (f) { FOOD_MAP[f.id] = f; });

  function getFoodById(id) {
    return FOOD_MAP[id] || null;
  }

  function createInitialInventory() {
    var inv = {};
    FOODS.forEach(function (f) {
      inv[f.id] = 1;
    });
    return inv;
  }

  function sanitizeInventory(raw) {
    if (!raw || typeof raw !== 'object') {
      return createInitialInventory();
    }
    var inv = {};
    FOODS.forEach(function (f) {
      if (Object.prototype.hasOwnProperty.call(raw, f.id)) {
        var n = Math.floor(Number(raw[f.id]));
        inv[f.id] = Number.isFinite(n) && n >= 0 ? n : 0;
      } else {
        // 兼容后续新增食物，默认补给 1 份
        inv[f.id] = 1;
      }
    });
    return inv;
  }

  /**
   * 苛刻二次递增升级曲线：Lv.1->2 需 100，Lv.2->3 需 180 ... Lv.9->10 需 2140
   */
  function getExpForNextLevel(level) {
    var lv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(level) || 1)));
    if (lv >= MAX_LEVEL) return 0;
    return 100 + 55 * (lv - 1) + 25 * (lv - 1) * (lv - 1);
  }

  /**
   * 成长阶段映射：Lv.1~2 阶段1 | Lv.3~5 阶段2 | Lv.6~8 阶段3 | Lv.9~10 阶段4
   */
  function getStageForLevel(level) {
    var lv = Math.max(1, Math.floor(Number(level) || 1));
    if (lv >= 9) return 4;
    if (lv >= 6) return 3;
    if (lv >= 3) return 2;
    return 1;
  }

  /**
   * 根据宠物当前 16 型性格判定食物契合度
   */
  function evaluateFoodMatch(food, personality) {
    var typeId = personality && personality.typeId ? String(personality.typeId) : '';
    var groupKey = personality && personality.groupKey ? String(personality.groupKey) : '';

    if (food && Array.isArray(food.favoriteTypes) && food.favoriteTypes.indexOf(typeId) >= 0) {
      return MATCH_CONFIG.favorite;
    }
    if (food && Array.isArray(food.dislikedTypes) && food.dislikedTypes.indexOf(typeId) >= 0) {
      return MATCH_CONFIG.disliked;
    }
    if (food && Array.isArray(food.preferredGroups) && food.preferredGroups.indexOf(groupKey) >= 0) {
      return MATCH_CONFIG.liked;
    }
    return MATCH_CONFIG.neutral;
  }

  /**
   * 格式化背包详情页「喜好」字段
   */
  function formatLikedText(likedFoods) {
    if (!Array.isArray(likedFoods) || likedFoods.length === 0) {
      return '待解锁';
    }
    var names = [];
    likedFoods.forEach(function (item) {
      var n = typeof item === 'string' ? item : (item && item.name);
      if (n && names.indexOf(n) < 0) names.push(n);
    });
    if (names.length === 0) return '待解锁';
    if (names.length <= 2) return names.join(' · ');
    return names.slice(0, 2).join(' · ') + ' 等' + names.length + '项';
  }

  /**
   * 纯计算单次投喂收益与升级结果（不修改原对象）
   */
  function computeFeedReward(food, petMeta, personality) {
    var meta = petMeta || {};
    var levelBefore = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(meta.level) || 1)));
    var expBefore = Math.max(0, Math.floor(Number(meta.exp) || 0));
    var stageBefore = getStageForLevel(levelBefore);
    var nextExpBefore = getExpForNextLevel(levelBefore);
    var prevLiked = Array.isArray(meta.likedFoods) ? meta.likedFoods : [];
    var prevLikedIds = Array.isArray(meta.likedFoodIds) ? meta.likedFoodIds : [];

    var match = evaluateFoodMatch(food, personality);
    var baseExp = TIER_BASE_EXP[food && food.tier] || 10;
    var coreExp = Math.max(1, Math.round(baseExp * match.multiplier));

    var alreadyLiked = prevLikedIds.indexOf(food.id) >= 0 || prevLiked.indexOf(food.name) >= 0;
    var isFirstFavorite = match.tier === 'favorite' && !alreadyLiked;
    var firstBonus = isFirstFavorite ? FIRST_FAVORITE_BONUS : 0;
    var totalExpGain = coreExp + firstBonus;

    var lv = levelBefore;
    var exp = expBefore + totalExpGain;
    var levelsGained = 0;

    while (lv < MAX_LEVEL) {
      var need = getExpForNextLevel(lv);
      if (exp >= need) {
        exp -= need;
        lv += 1;
        levelsGained += 1;
      } else {
        break;
      }
    }
    if (lv >= MAX_LEVEL) {
      lv = MAX_LEVEL;
      exp = 0;
    }

    var stageAfter = getStageForLevel(lv);
    var nextExpAfter = getExpForNextLevel(lv);
    var reactionLine = (food && food.reactions && food.reactions[match.tier]) || '乖乖吃下了食物。';

    return {
      food: food,
      match: match,
      baseExp: baseExp,
      coreExp: coreExp,
      firstDiscoveryBonus: firstBonus,
      expGain: totalExpGain,
      isFirstFavorite: isFirstFavorite,
      alreadyLiked: alreadyLiked,
      reactionLine: reactionLine,
      affectionDelta: match.affectionDelta,
      moodDelta: match.moodDelta,
      levelBefore: levelBefore,
      levelAfter: lv,
      expBefore: expBefore,
      expAfter: exp,
      nextExpBefore: nextExpBefore,
      nextExpAfter: nextExpAfter,
      stageBefore: stageBefore,
      stageAfter: stageAfter,
      leveledUp: levelsGained > 0,
      levelsGained: levelsGained,
      stagedUp: stageAfter > stageBefore,
      maxedOut: lv >= MAX_LEVEL
    };
  }

  /**
   * 将一次投喂结果写入 save.petMeta[uid] 并返回结算对象
   */
  function applyFeedToPetMeta(save, uid, food, personality) {
    if (!save || !uid || !food) return null;
    if (!save.petMeta || typeof save.petMeta !== 'object') {
      save.petMeta = {};
    }
    var cur = save.petMeta[uid];
    if (!cur || typeof cur !== 'object') {
      cur = {
        stage: 1,
        level: 1,
        exp: 0,
        stars: 1,
        affection: 10,
        mood: 100,
        likeText: '待解锁',
        likedFoods: [],
        likedFoodIds: []
      };
      save.petMeta[uid] = cur;
    }

    var reward = computeFeedReward(food, cur, personality);
    cur.level = reward.levelAfter;
    cur.exp = reward.expAfter;
    cur.stage = reward.stageAfter;
    cur.affection = Math.max(0, Math.min(999, (typeof cur.affection === 'number' ? cur.affection : 10) + reward.affectionDelta));
    cur.mood = Math.max(0, Math.min(100, (typeof cur.mood === 'number' ? cur.mood : 100) + reward.moodDelta));

    if (!Array.isArray(cur.likedFoods)) cur.likedFoods = [];
    if (!Array.isArray(cur.likedFoodIds)) cur.likedFoodIds = [];

    if (reward.match.tier === 'favorite') {
      if (cur.likedFoodIds.indexOf(food.id) < 0) cur.likedFoodIds.push(food.id);
      if (cur.likedFoods.indexOf(food.name) < 0) cur.likedFoods.push(food.name);
    }
    cur.likeText = formatLikedText(cur.likedFoods);
    cur.lastFedAt = Date.now();
    return reward;
  }

  var API = {
    version: '1.0.0',
    MAX_LEVEL: MAX_LEVEL,
    FIRST_FAVORITE_BONUS: FIRST_FAVORITE_BONUS,
    TIER_BASE_EXP: TIER_BASE_EXP,
    MATCH_CONFIG: MATCH_CONFIG,
    FOODS: FOODS,
    getFoodById: getFoodById,
    createInitialInventory: createInitialInventory,
    sanitizeInventory: sanitizeInventory,
    getExpForNextLevel: getExpForNextLevel,
    getStageForLevel: getStageForLevel,
    evaluateFoodMatch: evaluateFoodMatch,
    formatLikedText: formatLikedText,
    computeFeedReward: computeFeedReward,
    applyFeedToPetMeta: applyFeedToPetMeta
  };

  global.RongrongWorldFoodData = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

