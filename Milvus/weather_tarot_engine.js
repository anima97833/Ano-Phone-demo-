/**
 * Milvus/weather_tarot_engine.js
 * 「天气 APP · 第三页：经典韦特塔罗占卜」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄三页挂载，绝不膨胀主包）；UI 控件全程 0 Emoji（极简手绘矢量 SVG）
 * 2. 100% 保留原版 1909 经典韦特塔罗（Rider-Waite-Smith）卡面原画（多节点 jsDelivr CDN 自动回退 + 预加载 + 断网优雅降级）
 * 3. 逆位采用真实占卜 180° 倒置呈现（内外双层 DOM 隔离 3D 翻转与倒置变换），支持点击高清原画大图鉴赏
 * 4. 4 大经典牌阵（单张指引 / 三张时间流 / 六芒星 7 张 / 凯尔特十字 10 张）+ 纯粹客观专业 AI 塔罗解牌师（严格非名士人设）
 * 5. 独立 IndexedDB（HanWeatherTarotDB）留存往期占卜牌阵与解牌记录
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.WeatherTarotEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "HanWeatherTarotDB";
  var DB_VERSION = 1;
  var STORE_NAME = "tarot_readings";
  var _styleInjected = false;
  var _dbPromise = null;
  var _memoryStore = [];

  var CDN_BASES = [
    "https://cdn.jsdelivr.net/gh/strawberrynine/tarot-archive@main/assets/cards/",
    "https://testingcf.jsdelivr.net/gh/strawberrynine/tarot-archive@main/assets/cards/",
    "https://gcore.jsdelivr.net/gh/strawberrynine/tarot-archive@main/assets/cards/",
    "https://raw.githubusercontent.com/strawberrynine/tarot-archive/main/assets/cards/"
  ];

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function formatTime(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  // ==================== 1. 完整 78 张 1909 经典韦特塔罗牌库 ====================

  var MAJOR_RAW = [
    ["ar00", "0", "愚者", "The Fool", "风", "新起点、赤子之心、勇敢跃迁、无限可能", "草率鲁莽、逃避责任、过度天真、犹豫不前"],
    ["ar01", "I", "魔术师", "The Magician", "风", "创造力、显化行动、掌控资源、意志专注", "能力分散、自我怀疑、华而不实、时机未熟"],
    ["ar02", "II", "女祭司", "The High Priestess", "水", "直觉洞察、静默智慧、潜意识、隐藏真相", "忽视直觉、内心封闭、流于表面、思绪混乱"],
    ["ar03", "III", "女皇", "The Empress", "土", "丰饶滋养、爱与美感、创造孕育、感官富足", "过度依赖、创造受阻、忽视自我、情绪消耗"],
    ["ar04", "IV", "皇帝", "The Emperor", "火", "秩序权威、稳固结构、理性决断、保护力", "固执专断、控制欲强、缺乏弹性、边界失守"],
    ["ar05", "V", "教皇", "The Hierophant", "土", "传统智慧、精神指引、契约共识、向师学习", "墨守成规、盲从教条、渴望突破、独立思考"],
    ["ar06", "VI", "恋人", "The Lovers", "风", "灵魂契合、真诚抉择、价值对齐、爱与吸引", "摇摆不定、价值分歧、逃避选择、关系失衡"],
    ["ar07", "VII", "战车", "The Chariot", "水", "坚定前行、驾驭对立、突破阻力、凯旋意志", "方向迷失、急躁失控、内耗拉扯、暂缓推进"],
    ["ar08", "VIII", "力量", "Strength", "火", "温柔坚韧、以柔克刚、内在勇气、驯服欲望", "自我否定、耐心耗尽、情绪压抑、信心动摇"],
    ["ar09", "IX", "隐士", "The Hermit", "土", "独处自省、寻觅真知、内在明灯、沉淀抽离", "过度孤立、逃避现实、闭门造车、拒绝求助"],
    ["ar10", "X", "命运之轮", "Wheel of Fortune", "火", "周期转折、顺势而为、机遇降临、因果流转", "抗拒变化、暂遇波折、重复旧循环、需耐心等待"],
    ["ar11", "XI", "正义", "Justice", "风", "公正清明、因果明晰、理性权衡、诚实面对", "失衡偏颇、逃避后果、自我欺骗、评判过苛"],
    ["ar12", "XII", "倒吊人", "The Hanged Man", "水", "换位视角、主动留白、以退为进、精神顿悟", "徒劳僵持、无谓牺牲、抗拒放下、停滞拖延"],
    ["ar13", "XIII", "死神", "Death", "水", "彻底蜕变、旧局终结、断舍离、破茧新生", "执念旧事、畏惧改变、拖泥带水、缓慢转型"],
    ["ar14", "XIV", "节制", "Temperance", "火", "调和平衡、循序渐进、疗愈融合、中庸从容", "失衡极端、急于求成、节奏紊乱、能量消耗"],
    ["ar15", "XV", "恶魔", "The Devil", "土", "执念诱惑、物质牵绊、阴影觉察、强烈渴望", "挣脱束缚、看清执念、重获自由、戒断内耗"],
    ["ar16", "XVI", "高塔", "The Tower", "火", "骤然破局、真相揭露、旧壳崩塌、清醒重建", "延迟爆发、抗拒震荡、内在动摇、避险减损"],
    ["ar17", "XVII", "星星", "The Star", "风", "希望微光、身心疗愈、灵感澄澈、笃定前行", "信心低落、暂时疲惫、自我怀疑、重拾初心"],
    ["ar18", "XVIII", "月亮", "The Moon", "水", "潜意识波动、迷雾梦境、直觉暗涌、敏感洞察", "拨云见日、看破幻象、情绪释怀、走出焦虑"],
    ["ar19", "XIX", "太阳", "The Sun", "火", "明朗喜悦、坦荡成功、生命活力、温暖丰收", "短暂阴霾、过度乐观、光芒暂敛、回归朴实"],
    ["ar20", "XX", "审判", "Judgement", "火", "觉醒召唤、阶段清算、自我宽恕、跃入新章", "过度自责、犹豫回应、忽视内省、错失契机"],
    ["ar21", "XXI", "世界", "The World", "土", "圆满达成、阶段闭环、融会贯通、辽阔视野", "临门一脚、收尾未竟、留恋旧域、尚需沉淀"]
  ];

  var MINOR_SUITS = [
    {
      prefix: "wa", suitZh: "权杖", suitEn: "Wands", element: "火",
      cards: [
        ["ac", "王牌", "Ace", "灵感迸发、热情点燃、全新行动、创造契机", "动力受阻、构想未落、热情延后、需蓄力"],
        ["02", "二", "Two", "远眺筹划、格局扩展、走出舒适、胸有蓝图", "犹豫观望、畏惧未知、计划滞后、囿于原地"],
        ["03", "三", "Three", "初见成效、视野开阔、远方合作、稳步推进", "进展延迟、预期落差、协作卡顿、需调航向"],
        ["04", "四", "Four", "欢庆归属、阶段稳固、家宅和睦、共享喜悦", "短暂动荡、仪式延后、归属感弱、内稳待建"],
        ["05", "五", "Five", "竞争切磋、意见碰撞、活力交锋、磨砺成长", "化解纷争、逃避冲突、无谓内耗、收敛锋芒"],
        ["06", "六", "Six", "凯旋认可、信心高涨、众望所归、阶段胜出", "期待外界肯定、暂未获誉、骄躁失察、回归本心"],
        ["07", "七", "Seven", "坚守阵地、迎难而上、意志坚定、捍卫立场", "防御疲惫、退让妥协、信心松动、择机休整"],
        ["08", "八", "Eight", "迅疾推进、消息速至、势如破竹、顺风启程", "节奏放缓、急中生乱、讯息延迟、忌仓促决定"],
        ["09", "九", "Nine", "身经百战、咬牙坚持、警惕守成、最后冲刺", "筋疲力尽、过度防备、固守旧伤、学会松手"],
        ["10", "十", "Ten", "重担在肩、全力承担、近在咫尺、负重前行", "卸下过载、学会分工、压力透支、简化目标"],
        ["pa", "侍从", "Page", "热忱探索、好消息来、赤诚好奇、跃跃欲试", "三分钟热度、消息反复、缺乏定力、冲动行事"],
        ["kn", "骑士", "Knight", "果敢冲锋、行动炽烈、无畏冒险、激情奔赴", "鲁莽急躁、半途而废、脾气上头、欠缺章法"],
        ["qu", "王后", "Queen", "自信明媚、独立笃定、温暖魅力、掌控全场", "自我怀疑、情绪焦躁、锋芒过露、能量透支"],
        ["ki", "国王", "King", "远见卓识、领袖魄力、果断担当、宏图可期", "急于掌控、过于强势、期望偏高、宜多倾听"]
      ]
    },
    {
      prefix: "cu", suitZh: "圣杯", suitEn: "Cups", element: "水",
      cards: [
        ["ac", "王牌", "Ace", "心湖盈满、真情萌动、灵性滋养、情感新生", "情绪压抑、心门紧闭、爱意迟疑、需先爱己"],
        ["02", "二", "Two", "两情相悦、平等互信、默契共鸣、温和联结", "沟通误解、情感失衡、心生隔阂、需要坦诚"],
        ["03", "三", "Three", "挚友欢聚、共享成果、轻松愉悦、情感支持", "社交疲惫、小圈疏离、过度纵乐、独处充电"],
        ["04", "四", "Four", "倦怠抽离、陷入沉思、忽略眼前、静待觉醒", "走出沉闷、重燃兴趣、把握新机、敞开心扉"],
        ["05", "五", "Five", "黯然失落、追悔过往、忽略尚存、情绪低谷", "接纳遗憾、转身前行、走出悲伤、重见希望"],
        ["06", "六", "Six", "温暖怀旧、旧友重逢、纯粹善意、童心慰藉", "沉溺过去、难以释怀、迈向当下、成熟成长"],
        ["07", "七", "Seven", "缤纷幻想、选择繁多、白日憧憬、迷雾诱惑", "回归现实、理清选项、识破泡影、笃定聚焦"],
        ["08", "八", "Eight", "主动转身、告别消耗、追寻更高、内心觉醒", "不舍离开、畏惧未知、徘徊旧境、暂缓启程"],
        ["09", "九", "Nine", "心想事成、知足常乐、情绪富足、享受当下", "欲壑难填、表面满足、期待落空、回归简朴"],
        ["10", "十", "Ten", "情感圆满、家和心安、长久幸福、内心归宿", "期望错位、沟通疏忽、短暂摩擦、用心经营"],
        ["pa", "侍从", "Page", "细腻敏感、温柔讯息、艺术灵感、纯真示好", "情绪脆弱、逃避现实、犹豫不语、过度联想"],
        ["kn", "骑士", "Knight", "浪漫奔赴、温柔邀约、追随内心、真诚表达", "情绪化波动、理想过高、承诺摇摆、落回实处"],
        ["qu", "王后", "Queen", "深情共情、直觉敏锐、温柔包容、情绪稳定", "过度操心、边界模糊、情绪内耗、先护自己"],
        ["ki", "国王", "King", "成熟稳重、情绪自持、宽厚智慧、值得托付", "压抑感受、冷漠疏离、情绪暗涌、坦诚抒怀"]
      ]
    },
    {
      prefix: "sw", suitZh: "宝剑", suitEn: "Swords", element: "风",
      cards: [
        ["ac", "王牌", "Ace", "豁然开朗、锋锐洞察、果断决断、真相显现", "思绪混沌、判断犹疑、表达受阻、需再厘清"],
        ["02", "二", "Two", "理性僵局、蒙眼回避、两难权衡、暂维平衡", "打破僵持、看清真相、信息过载、勇敢抉择"],
        ["03", "三", "Three", "清醒阵痛、心结显露、坦然面对、痛后释怀", "逐步愈合、放下执痛、原谅过往、走出阴霾"],
        ["04", "四", "Four", "静养休整、暂停思虑、积蓄心力、安宁沉淀", "难以静心、倦怠勉强、准备复苏、切忌透支"],
        ["05", "五", "Five", "争胜两伤、立场摩擦、以退为智、看清得失", "停战和解、放下执争、止损抽身、避免内耗"],
        ["06", "六", "Six", "渡过风浪、平静过渡、远行疗愈、渐入佳境", "拖延启程、旧念牵绊、过渡波折、稳住心神"],
        ["07", "七", "Seven", "巧思策略、独立迂回、审时度势、留有余地", "坦诚直面、计策失灵、卸下心防、光明磊落"],
        ["08", "八", "Eight", "自我设限、思虑困局、其实有路、等待破茧", "松绑觉醒、看清出路、重掌主动、走出焦虑"],
        ["09", "九", "Nine", "深夜焦虑、思虑过重、放大担忧、心神难安", "破晓释怀、面对恐惧、寻求倾诉、焦虑渐退"],
        ["10", "十", "Ten", "低谷触底、旧局彻底结束、黎明将至、再无更坏", "触底反弹、缓慢复原、抗拒翻篇、迎来转机"],
        ["pa", "侍从", "Page", "机敏好学、消息灵通、锐意求真、头脑清醒", "言辞急切、流于八卦、思虑散乱、慎言笃行"],
        ["kn", "骑士", "Knight", "雷厉风行、直奔目标、思维迅捷、破冰突进", "操之过急、言辞锋利、缺乏周全、慢半拍看清"],
        ["qu", "王后", "Queen", "清明独立、边界清晰、一针见血、理性公正", "过于冷峻、评判苛刻、情绪压抑、多一分柔和"],
        ["ki", "国王", "King", "逻辑严密、客观权威、深谋远虑、冷静决断", "过度理性、固执己见、缺乏温度、兼顾人情"]
      ]
    },
    {
      prefix: "pe", suitZh: "星币", suitEn: "Pentacles", element: "土",
      cards: [
        ["ac", "王牌", "Ace", "务实契机、财运萌芽、扎根落地、稳健起步", "机会延迟、规划不足、细节疏漏、夯实基础"],
        ["02", "二", "Two", "灵活平衡、多线程应对、游刃有余、弹性调节", "顾此失彼、事务繁杂、节奏失衡、聚焦主线"],
        ["03", "三", "Three", "精进技艺、团队协作、口碑积累、稳步雕琢", "配合不畅、标准不一、急于求成、打磨细节"],
        ["04", "四", "Four", "稳守积累、谨慎理财、安全边界、守成有道", "过度保守、害怕失去、适度放手、激活流动"],
        ["05", "五", "Five", "短暂拮据、体感孤寒、勿忘求助、共渡难关", "困境缓解、迎来转机、重拾信心、善用外援"],
        ["06", "六", "Six", "慷慨互助、收支平衡、公平往来、善意流转", "付出失衡、计较得失、界定边界、量力而行"],
        ["07", "七", "Seven", "耐心耕耘、阶段盘点、静待花开、长期主义", "急于见效、怀疑投入、调整策略、稳住节奏"],
        ["08", "八", "Eight", "匠心专注、日积月累、踏实精进、厚积薄发", "枯燥倦怠、分心敷衍、重拾专注、优化方法"],
        ["09", "九", "Nine", "独立富足、品味优雅、自给自足、收获回报", "过度操劳、依赖外界、重拾松弛、肯定自我"],
        ["10", "十", "Ten", "基业长青、家族安稳、丰厚沉淀、长远传承", "短期波动、观念分歧、稳固根基、长远规划"],
        ["pa", "侍从", "Page", "踏实求学、务实好消息、认真规划、新技能起步", "拖延分心、缺乏耐心、落地偏慢、脚踏实地"],
        ["kn", "骑士", "Knight", "稳扎稳打、可靠履约、持之以恒、步步为营", "过于固执、节奏偏慢、略显沉闷、适度变通"],
        ["qu", "王后", "Queen", "温厚务实、照料有方、生活丰盈、安稳从容", "操劳过度、忽略自己、财务紧绷、回归日常滋养"],
        ["ki", "国王", "King", "稳重富足、善理资源、格局厚实、可堪大任", "过于保守、执着物质、固步自封、稳中求新"]
      ]
    }
  ];

  function buildFullDeck() {
    var deck = [];
    MAJOR_RAW.forEach(function (m, idx) {
      deck.push({
        id: m[0],
        file: m[0] + ".jpg",
        arcana: "major",
        suit: "major",
        suitZh: "大阿卡纳",
        numeral: m[1],
        nameZh: m[2],
        nameEn: m[3],
        element: m[4],
        upKw: m[5],
        revKw: m[6],
        index: idx
      });
    });
    MINOR_SUITS.forEach(function (s) {
      s.cards.forEach(function (c, i) {
        var code = s.prefix + c[0];
        deck.push({
          id: code,
          file: code + ".jpg",
          arcana: "minor",
          suit: s.prefix,
          suitZh: s.suitZh,
          numeral: c[1],
          nameZh: s.suitZh + c[1],
          nameEn: c[2] + " of " + s.suitEn,
          element: s.element,
          upKw: c[3],
          revKw: c[4],
          index: deck.length
        });
      });
    });
    return deck;
  }

  var DECK = buildFullDeck();

  // ==================== 2. 四大经典牌阵定义 ====================

  var SPREADS = {
    single: {
      id: "single",
      name: "单张指引",
      shortName: "单张",
      subtitle: "快速求签 · 今日核心启示",
      count: 1,
      positions: [
        { idx: 1, title: "今日核心启示", desc: "当下最值得你留意的核心能量与指引" }
      ]
    },
    three: {
      id: "three",
      name: "时间之流",
      shortName: "三张",
      subtitle: "经典三牌阵 · 过去 / 现在 / 未来",
      count: 3,
      positions: [
        { idx: 1, title: "过去根源", desc: "促成现状的过往因缘与累积" },
        { idx: 2, title: "当前局势", desc: "此刻所处的核心状态与能量" },
        { idx: 3, title: "未来趋势", desc: "顺着当下脉络最可能展开的走向" }
      ]
    },
    hexagram: {
      id: "hexagram",
      name: "六芒星阵",
      shortName: "六芒星",
      subtitle: "经典七牌阵 · 全维度局势洞察",
      count: 7,
      positions: [
        { idx: 1, title: "过去", desc: "事件起因与过往基础" },
        { idx: 2, title: "现在", desc: "目前所处的核心状态" },
        { idx: 3, title: "未来", desc: "顺势发展的近期结果" },
        { idx: 4, title: "行动建议", desc: "最有助于破局的态度与做法" },
        { idx: 5, title: "外界环境", desc: "周围人事与外部客观影响" },
        { idx: 6, title: "潜在阻碍", desc: "需要注意的盲点、担忧或阻力" },
        { idx: 7, title: "最终指引", desc: "统领全局的核心答案（中心牌）" }
      ]
    },
    celtic: {
      id: "celtic",
      name: "凯尔特十字",
      shortName: "凯尔特",
      subtitle: "传统十牌阵 · 深度剖析复杂议题",
      count: 10,
      positions: [
        { idx: 1, title: "当下现状", desc: "问题本身的核心与此刻心境" },
        { idx: 2, title: "横向阻碍", desc: "横亘眼前的影响力、挑战或催化" },
        { idx: 3, title: "潜意识根基", desc: "内心深处未曾言明的动机与情绪" },
        { idx: 4, title: "近期过去", desc: "刚刚发生且仍在发挥余波的因素" },
        { idx: 5, title: "显意识目标", desc: "你理智上期待达成的最佳方向" },
        { idx: 6, title: "近期未来", desc: "接下来很快会显现的新动态" },
        { idx: 7, title: "自我姿态", desc: "你在这件事中的真实态度与定位" },
        { idx: 8, title: "外界环境", desc: "他人看法、关系互动与外部局势" },
        { idx: 9, title: "希望与恐惧", desc: "内心最期盼也最忐忑的隐秘念头" },
        { idx: 10, title: "最终走向", desc: "综合所有力量后的阶段性结果" }
      ]
    }
  };

  // ==================== 3. 原版 RWS 卡面多源 CDN 与预加载 ====================

  function getCardImageUrls(card) {
    var urls = [];
    var localBase = (global && global.WEATHER_TAROT_LOCAL_BASE) ? String(global.WEATHER_TAROT_LOCAL_BASE) : "";
    if (localBase) {
      urls.push(localBase.replace(/\/?$/, "/") + card.file);
    }
    for (var i = 0; i < CDN_BASES.length; i++) {
      urls.push(CDN_BASES[i] + card.file);
    }
    return urls;
  }

  function preloadCards(drawnList) {
    if (typeof Image === "undefined" || !Array.isArray(drawnList)) return;
    drawnList.forEach(function (item) {
      var urls = getCardImageUrls(item.card);
      if (!urls.length) return;
      var img = new Image();
      img.decoding = "async";
      img.src = urls[0];
    });
  }

  // ==================== 4. Fisher-Yates 真随机洗牌与抽牌 ====================

  function shuffleAndDraw(spreadId, allowReversed) {
    var spread = SPREADS[spreadId] || SPREADS.single;
    var pool = DECK.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    var drawn = [];
    for (var k = 0; k < spread.count; k++) {
      var card = pool[k];
      var reversed = allowReversed ? (Math.random() < 0.4) : false;
      drawn.push({
        posIdx: spread.positions[k].idx,
        posTitle: spread.positions[k].title,
        posDesc: spread.positions[k].desc,
        card: card,
        reversed: reversed,
        flipped: false
      });
    }
    return {
      spread: spread,
      drawn: drawn
    };
  }

  // ==================== 5. 独立 IndexedDB（占卜手账） ====================

  function openDB() {
    if (_dbPromise) return _dbPromise;
    if (typeof indexedDB === "undefined") {
      return Promise.resolve(null);
    }
    _dbPromise = new Promise(function (resolve) {
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            var store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
            store.createIndex("createdAt", "createdAt", { unique: false });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
    return _dbPromise;
  }

  function saveReading(record) {
    var rec = Object.assign({
      id: "tarot_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now()
    }, record);
    return openDB().then(function (db) {
      if (!db) {
        _memoryStore.unshift(rec);
        if (_memoryStore.length > 50) _memoryStore.length = 50;
        return rec;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(rec);
          tx.oncomplete = function () { resolve(rec); };
          tx.onerror = function () { resolve(rec); };
        } catch (_) {
          resolve(rec);
        }
      });
    });
  }

  function listReadings() {
    return openDB().then(function (db) {
      if (!db) return _memoryStore.slice();
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readonly");
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            var rows = (req.result || []).sort(function (a, b) {
              return (b.createdAt || 0) - (a.createdAt || 0);
            });
            resolve(rows);
          };
          req.onerror = function () { resolve([]); };
        } catch (_) {
          resolve([]);
        }
      });
    });
  }

  function deleteReading(id) {
    return openDB().then(function (db) {
      if (!db) {
        _memoryStore = _memoryStore.filter(function (r) { return r.id !== id; });
        return true;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).delete(id);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) {
          resolve(false);
        }
      });
    });
  }

  function clearReadings() {
    return openDB().then(function (db) {
      if (!db) {
        _memoryStore = [];
        return true;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) {
          resolve(false);
        }
      });
    });
  }

  // ==================== 6. 纯粹客观 AI 塔罗解牌师（严格非名士） ====================

  function summarizeEnergy(drawn) {
    var majorCount = 0;
    var elements = { "火": 0, "水": 0, "风": 0, "土": 0 };
    var revCount = 0;
    drawn.forEach(function (d) {
      if (d.card.arcana === "major") majorCount++;
      if (elements[d.card.element] != null) elements[d.card.element]++;
      if (d.reversed) revCount++;
    });
    return { majorCount: majorCount, elements: elements, revCount: revCount, total: drawn.length };
  }

  function buildTarotPrompt(reading) {
    var q = (reading.question || "").trim() || "近期综合指引与当下最需要留意之事";
    var spread = reading.spread || SPREADS.single;
    var drawn = reading.drawn || [];
    var stats = summarizeEnergy(drawn);

    var lines = drawn.map(function (d) {
      var orient = d.reversed ? "逆位" : "正位";
      var kw = d.reversed ? d.card.revKw : d.card.upKw;
      return d.posIdx + ". 【" + d.posTitle + "】（" + d.posDesc + "）："
        + d.card.nameZh + "（" + d.card.nameEn + "）· " + orient
        + " · " + d.card.element + "元素 · 核心意象：" + kw;
    }).join("\n");

    var systemPrompt = [
      "你是一位专业、冷静、温和且富有同理心的传统韦特塔罗（Rider-Waite-Smith）解牌师。",
      "严格边界：",
      "1. 你只是纯粹客观的塔罗解牌师，绝不进行任何角色扮演，不要模仿古风人物或任何名士口吻，保持现代、清澈、真诚的中文表达。",
      "2. 结合传统 1909 韦特塔罗的经典牌面象征、正逆位含义、牌位关系与四元素能量进行有机串联，避免机械背诵词典。",
      "3. 不制造宿命论焦虑，逆位着重于内在阻滞、延迟或自我觉察的契机，给予温和而务实的现实行动建议。",
      "4. 全文不使用任何 Emoji 表情符号。"
    ].join("\n");

    var userPrompt = [
      "【求问者问题】" + q,
      "【使用牌阵】" + spread.name + "（共 " + drawn.length + " 张）",
      "【牌面能量统计】大阿卡纳 " + stats.majorCount + " 张 / 逆位 " + stats.revCount + " 张；元素分布：火 " + stats.elements["火"] + "、水 " + stats.elements["水"] + "、风 " + stats.elements["风"] + "、土 " + stats.elements["土"],
      "【抽牌结果】",
      lines,
      "",
      "请按以下四部分给出清晰、有温度的深度解读：",
      "### 一、整体牌面气象与元素能量",
      "### 二、逐位深度解析",
      "### 三、牌面间的隐秘呼应与转折点",
      "### 四、给你的务实行动建议"
    ].join("\n");

    return { systemPrompt: systemPrompt, userPrompt: userPrompt, stats: stats };
  }

  function buildLocalFallbackReading(reading) {
    var q = (reading.question || "").trim() || "近期综合指引";
    var spread = reading.spread || SPREADS.single;
    var drawn = reading.drawn || [];
    var stats = summarizeEnergy(drawn);
    var domEl = "火";
    var maxEl = -1;
    ["火", "水", "风", "土"].forEach(function (el) {
      if (stats.elements[el] > maxEl) { maxEl = stats.elements[el]; domEl = el; }
    });
    var elDesc = {
      "火": "行动力、热情与意志推动力较强，适合主动破局但需留意节奏",
      "水": "情感感知、直觉与内在共鸣占据主导，宜先照拂情绪再作决定",
      "风": "理性思辨、沟通与边界梳理尤为关键，适合厘清事实与放下内耗",
      "土": "务实落地、资源沉淀与长期积累是主旋律，稳扎稳打最为妥当"
    }[domEl];

    var out = [];
    out.push("### 一、整体牌面气象与元素能量");
    out.push("围绕「" + q + "」，本次「" + spread.name + "」共抽出 " + drawn.length + " 张牌，其中大阿卡纳 " + stats.majorCount + " 张、逆位 " + stats.revCount + " 张。牌面以「" + domEl + "元素」最为突出：" + elDesc + "。");
    out.push("");
    out.push("### 二、逐位牌义速览");
    drawn.forEach(function (d) {
      var orient = d.reversed ? "逆位" : "正位";
      var kw = d.reversed ? d.card.revKw : d.card.upKw;
      out.push("- **" + d.posIdx + ". " + d.posTitle + " · " + d.card.nameZh + "（" + orient + "）**：" + kw + "。");
    });
    out.push("");
    out.push("### 三、务实行动建议");
    var lastCard = drawn[drawn.length - 1];
    if (lastCard) {
      out.push("结合终局牌「" + lastCard.card.nameZh + "（" + (lastCard.reversed ? "逆位" : "正位") + "）」提示的核心关键词（" + (lastCard.reversed ? lastCard.card.revKw : lastCard.card.upKw) + "），建议先稳住当下节奏，将精力聚焦在可控的一两件具体小事上。");
    }
    out.push("（注：当前为离线基础牌义解读；配置 AI 接口后可获得更深入的连贯解牌。）");
    return out.join("\n");
  }

  function requestAIReading(reading) {
    var payload = buildTarotPrompt(reading);
    if (typeof global.sendToLLM !== "function") {
      return Promise.resolve({ text: buildLocalFallbackReading(reading), isFallback: true });
    }
    var messages = [
      { role: "system", content: payload.systemPrompt },
      { role: "user", content: payload.userPrompt }
    ];
    function extractText(res) {
      if (typeof res === "string") return res.trim();
      if (res && typeof res.content === "string") return res.content.trim();
      if (res && res.choices && res.choices[0] && res.choices[0].message) {
        return String(res.choices[0].message.content || "").trim();
      }
      return "";
    }
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        resolve({ text: buildLocalFallbackReading(reading), isFallback: true });
      }, 150000);
      function finishWith(res) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        var txt = extractText(res);
        if (!txt) {
          resolve({ text: buildLocalFallbackReading(reading), isFallback: true });
        } else {
          resolve({ text: txt, isFallback: false });
        }
      }
      function failFallback() {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ text: buildLocalFallbackReading(reading), isFallback: true });
      }
      try {
        var ret = global.sendToLLM(
          messages,
          {
            disableMCP: true,
            temperature: 0.72,
            max_tokens: 1800,
            routeScope: "tarot_reading"
          },
          function (reply) {
            finishWith(reply);
          },
          function () {
            failFallback();
          }
        );
        // 兼容直接返回非空字符串或带内容 Promise 的自定义桩函数
        if (ret && typeof ret.then === "function") {
          ret.then(function (val) {
            var directTxt = extractText(val);
            if (directTxt) finishWith(directTxt);
          }, function () {
            failFallback();
          });
        } else if (typeof ret === "string" && ret.trim()) {
          finishWith(ret);
        }
      } catch (_) {
        failFallback();
      }
    });
  }

  function renderSimpleMarkdown(md) {
    var lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    var html = [];
    var inList = false;
    function fmtInline(str) {
      var s = escHtml(str);
      s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      return s;
    }
    lines.forEach(function (line) {
      var t = line.trim();
      if (!t) {
        if (inList) { html.push("</ul>"); inList = false; }
        return;
      }
      if (/^#{1,4}\s+/.test(t)) {
        if (inList) { html.push("</ul>"); inList = false; }
        html.push("<h4 class=\"wt-ai-h4\">" + fmtInline(t.replace(/^#{1,4}\s+/, "")) + "</h4>");
      } else if (/^[-*•]\s+/.test(t)) {
        if (!inList) { html.push("<ul class=\"wt-ai-ul\">"); inList = true; }
        html.push("<li>" + fmtInline(t.replace(/^[-*•]\s+/, "")) + "</li>");
      } else {
        if (inList) { html.push("</ul>"); inList = false; }
        html.push("<p class=\"wt-ai-p\">" + fmtInline(t) + "</p>");
      }
    });
    if (inList) html.push("</ul>");
    return html.join("");
  }

  // ==================== 7. 极简手绘矢量 SVG 图标（0 Emoji） ====================

  var SVG_ICONS = {
    starMoon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/><path d="M16 4v3M14.5 5.5h3"/></svg>',
    history: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="M9 7h7M9 11h5"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3Z"/></svg>',
    flipAll: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="11" height="15" rx="2"/><path d="M9 3h9a2 2 0 0 1 2 2v12"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>',
    cardBackSvg: '<svg viewBox="0 0 100 170" preserveAspectRatio="xMidYMid meet" class="wt-back-svg"><rect x="6" y="6" width="88" height="158" rx="4" fill="none" stroke="#d8bc84" stroke-width="1.2" opacity="0.82"/><rect x="11" y="11" width="78" height="148" rx="2" fill="none" stroke="#d8bc84" stroke-width="0.6" stroke-dasharray="2 2" opacity="0.55"/><circle cx="50" cy="85" r="22" fill="none" stroke="#e4cb97" stroke-width="1"/><path d="M50 56 L55 80 L79 85 L55 90 L50 114 L45 90 L21 85 L45 80 Z" fill="none" stroke="#e4cb97" stroke-width="1"/><circle cx="50" cy="85" r="4" fill="#e4cb97" opacity="0.85"/><path d="M50 24 A7 7 0 1 0 56 34 A5.5 5.5 0 1 1 50 24 Z" fill="#e4cb97" opacity="0.8"/><path d="M50 146 A7 7 0 1 1 56 136 A5.5 5.5 0 1 0 50 146 Z" fill="#e4cb97" opacity="0.8"/></svg>'
  };

  // ==================== 8. 样式注入 ====================

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".wt-root{position:relative;width:100%;height:100%;overflow-y:auto;overflow-x:hidden;padding:10px 14px 72px;box-sizing:border-box;color:#2f2b26;font-family:'Noto Serif SC','Noto Sans SC',serif;-webkit-overflow-scrolling:touch;}",
      ".wt-topbar{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;}",
      ".wt-brand{display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:#2c2824;letter-spacing:0.5px;}",
      ".wt-brand-sub{font-size:11px;color:#7d7468;font-weight:400;margin-left:4px;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-hist-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:999px;border:1px solid rgba(118,104,84,0.28);background:rgba(255,252,245,0.75);color:#4b4338;font-size:12px;cursor:pointer;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-hist-btn:active{transform:scale(0.96);}",
      ".wt-panel{background:rgba(255,253,248,0.82);border:1px solid rgba(130,115,92,0.2);border-radius:16px;padding:12px;box-shadow:0 4px 16px rgba(56,48,36,0.05);margin-bottom:12px;}",
      ".wt-input-wrap{margin-bottom:10px;}",
      ".wt-q-input{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;border:1px solid rgba(128,112,90,0.25);background:rgba(255,255,255,0.88);color:#2f2b26;font-size:13px;outline:none;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-q-input:focus{border-color:#8a6f47;background:#fff;}",
      ".wt-spread-row{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px;}",
      ".wt-spread-pill{padding:7px 4px;border-radius:10px;border:1px solid rgba(128,112,90,0.22);background:rgba(255,252,246,0.75);color:#5c5347;font-size:12px;text-align:center;cursor:pointer;transition:all .18s ease;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-spread-pill .wt-sp-num{display:block;font-size:10px;opacity:0.72;margin-top:1px;}",
      ".wt-spread-pill.active{background:#2c3248;border-color:#2c3248;color:#f4e6c8;box-shadow:0 3px 10px rgba(44,50,72,0.22);}",
      ".wt-ctrl-row{display:flex;align-items:center;justify-content:space-between;gap:8px;}",
      ".wt-toggle{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#5a5146;cursor:pointer;user-select:none;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-toggle input{accent-color:#2c3248;width:14px;height:14px;margin:0;}",
      ".wt-primary-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 16px;border-radius:999px;border:none;background:linear-gradient(135deg,#2d334b,#434b6b);color:#f7ebd2;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 4px 12px rgba(45,51,75,0.24);font-family:'Noto Sans SC',sans-serif;}",
      ".wt-primary-btn:active{transform:scale(0.97);}",
      ".wt-primary-btn:disabled{opacity:0.55;cursor:not-allowed;}",
      ".wt-sub-btn{display:inline-flex;align-items:center;gap:4px;padding:5px 11px;border-radius:999px;border:1px solid rgba(120,104,82,0.28);background:rgba(255,253,248,0.85);color:#463e34;font-size:12px;cursor:pointer;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-stage-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}",
      ".wt-stage-title{font-size:13px;font-weight:600;color:#3b342c;}",
      ".wt-stage-sub{font-size:11px;color:#7a7165;font-family:'Noto Sans SC',sans-serif;}",
      /* 卡牌 3D 翻牌容器（内外分层，避免逆位与 3D 镜像冲突） */
      ".wt-card-slot{position:relative;perspective:900px;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;}",
      ".wt-card-inner{position:relative;width:100%;aspect-ratio:100/173;transform-style:preserve-3d;transition:transform 0.58s cubic-bezier(.22,.61,.36,1);border-radius:8px;box-shadow:0 4px 12px rgba(26,28,42,0.18);}",
      ".wt-card-slot.flipped .wt-card-inner{transform:rotateY(180deg);}",
      ".wt-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:8px;overflow:hidden;}",
      ".wt-face-back{background:linear-gradient(160deg,#1f253a 0%,#2c3350 55%,#1b2033 100%);border:1.5px solid #c9ad74;display:flex;align-items:center;justify-content:center;}",
      ".wt-back-svg{width:100%;height:100%;display:block;}",
      ".wt-face-front{transform:rotateY(180deg);background:#f5eedc;border:1.5px solid #c4a76d;display:flex;align-items:center;justify-content:center;}",
      ".wt-card-img{width:100%;height:100%;object-fit:cover;display:block;transition:transform 0.2s ease;}",
      ".wt-card-img.is-rev{transform:rotate(180deg);}",
      ".wt-card-offline{display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6px;width:100%;height:100%;box-sizing:border-box;background:linear-gradient(180deg,#faf4e4,#efe3c8);color:#3b3226;}",
      ".wt-face-front.offline .wt-card-img{display:none;}",
      ".wt-face-front.offline .wt-card-offline{display:flex;}",
      ".wt-off-num{font-size:10px;letter-spacing:1px;color:#8a6e3e;font-weight:700;}",
      ".wt-off-zh{font-size:12px;font-weight:700;margin:3px 0 2px;line-height:1.2;}",
      ".wt-off-en{font-size:9px;color:#6d6152;line-height:1.2;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-pos-badge{position:absolute;top:4px;left:4px;z-index:3;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:rgba(28,33,52,0.82);color:#f3e2bc;font-size:10px;line-height:16px;text-align:center;font-family:'Noto Sans SC',sans-serif;pointer-events:none;}",
      ".wt-card-cap{margin-top:4px;text-align:center;font-size:11px;line-height:1.25;color:#3d352c;font-family:'Noto Sans SC',sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".wt-rev-tag{display:inline-block;padding:0 4px;margin-left:3px;border-radius:4px;background:rgba(158,66,58,0.12);color:#9e423a;font-size:9px;vertical-align:middle;}",
      ".wt-up-tag{display:inline-block;padding:0 4px;margin-left:3px;border-radius:4px;background:rgba(61,107,82,0.12);color:#3d6b52;font-size:9px;vertical-align:middle;}",
      /* 四大牌阵布局 */
      ".wt-layout-single{display:flex;justify-content:center;padding:8px 0 6px;}",
      ".wt-layout-single .wt-card-slot{width:142px;}",
      ".wt-layout-three{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:6px 2px;}",
      /* 六芒星几何布局（7 张） */
      ".wt-layout-hexagram{position:relative;width:100%;max-width:340px;height:348px;margin:4px auto 8px;}",
      ".wt-layout-hexagram .wt-card-slot{position:absolute;width:68px;transform:translate(-50%,-50%);}",
      ".wt-hex-1{left:50%;top:16%;} .wt-hex-2{left:82%;top:34%;} .wt-hex-3{left:82%;top:68%;}",
      ".wt-hex-4{left:50%;top:85%;} .wt-hex-5{left:18%;top:68%;} .wt-hex-6{left:18%;top:34%;}",
      ".wt-hex-7{left:50%;top:50%;z-index:2;}",
      ".wt-layout-hexagram .wt-card-cap{font-size:10px;}",
      /* 凯尔特十字双区布局（10 张） */
      ".wt-layout-celtic{display:grid;grid-template-columns:1.55fr 0.65fr;gap:8px;align-items:center;max-width:360px;margin:4px auto 8px;}",
      ".wt-celtic-cross{position:relative;height:330px;}",
      ".wt-celtic-cross .wt-card-slot{position:absolute;width:58px;transform:translate(-50%,-50%);}",
      ".wt-cc-1{left:46%;top:50%;z-index:2;}",
      ".wt-cc-2{left:58%;top:54%;z-index:3;transform:translate(-50%,-50%) rotate(16deg);}",
      ".wt-cc-3{left:50%;top:84%;}",
      ".wt-cc-4{left:18%;top:50%;}",
      ".wt-cc-5{left:50%;top:16%;}",
      ".wt-cc-6{left:82%;top:50%;}",
      ".wt-celtic-staff{display:flex;flex-direction:column-reverse;gap:6px;align-items:center;}",
      ".wt-celtic-staff .wt-card-slot{width:54px;}",
      ".wt-layout-celtic .wt-card-cap{display:none;}",
      /* 牌位清单条（方便六芒星/凯尔特直接点看原画大图） */
      ".wt-roster{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding-top:8px;border-top:1px dashed rgba(130,115,92,0.22);}",
      ".wt-roster-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:8px;border:1px solid rgba(130,115,92,0.22);background:rgba(255,253,248,0.85);font-size:11px;color:#4a4136;cursor:pointer;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-roster-chip.is-unflipped{opacity:0.65;}",
      /* AI 解牌区 */
      ".wt-ai-bar{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px;}",
      ".wt-ai-box{margin-top:12px;background:rgba(255,253,248,0.92);border:1px solid rgba(130,115,92,0.24);border-radius:14px;padding:13px 14px;font-family:'Noto Sans SC',sans-serif;line-height:1.68;font-size:13px;color:#342e27;}",
      ".wt-ai-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(130,115,92,0.16);font-size:13px;font-weight:700;color:#2c3248;}",
      ".wt-ai-h4{margin:10px 0 4px;font-size:13px;font-weight:700;color:#2c3248;}",
      ".wt-ai-p{margin:4px 0;}",
      ".wt-ai-ul{margin:4px 0 6px;padding-left:18px;}",
      ".wt-ai-ul li{margin:3px 0;}",
      /* 高清原画鉴赏弹窗 & 历史抽屉 */
      ".wt-modal-mask{position:fixed;inset:0;z-index:10060;background:rgba(20,22,32,0.62);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;}",
      ".wt-modal-card{width:100%;max-width:340px;max-height:86vh;overflow-y:auto;background:#fcf9f1;border:1px solid rgba(196,167,109,0.55);border-radius:18px;padding:16px;box-sizing:border-box;box-shadow:0 16px 40px rgba(0,0,0,0.3);color:#2f2b26;font-family:'Noto Sans SC',sans-serif;}",
      ".wt-modal-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;}",
      ".wt-modal-title{font-size:15px;font-weight:700;color:#2c2824;font-family:'Noto Serif SC',serif;}",
      ".wt-icon-btn{width:30px;height:30px;border-radius:50%;border:none;background:rgba(120,104,82,0.12);color:#4a4136;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;}",
      ".wt-zoom-art{width:188px;aspect-ratio:100/173;margin:4px auto 12px;border-radius:10px;overflow:hidden;border:2px solid #c4a76d;box-shadow:0 8px 22px rgba(28,30,44,0.22);background:#f5eedc;display:flex;align-items:center;justify-content:center;}",
      ".wt-zoom-art img{width:100%;height:100%;object-fit:cover;display:block;}",
      ".wt-zoom-art img.is-rev{transform:rotate(180deg);}",
      ".wt-meta-row{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:10px;}",
      ".wt-meta-tag{padding:3px 8px;border-radius:999px;background:rgba(44,50,72,0.08);color:#2c3248;font-size:11px;}",
      ".wt-kw-box{background:rgba(255,255,255,0.75);border:1px solid rgba(130,115,92,0.18);border-radius:10px;padding:9px 11px;font-size:12px;line-height:1.6;margin-bottom:8px;}",
      ".wt-hist-item{background:rgba(255,255,255,0.82);border:1px solid rgba(130,115,92,0.2);border-radius:12px;padding:10px 11px;margin-bottom:8px;}",
      ".wt-hist-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;}",
      ".wt-hist-q{font-size:13px;font-weight:600;color:#2f2b26;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
      ".wt-hist-meta{font-size:11px;color:#7c7367;margin-bottom:6px;}",
      ".wt-hist-cards{font-size:11px;color:#4f473d;line-height:1.5;margin-bottom:6px;}",
      ".wt-hist-actions{display:flex;justify-content:flex-end;gap:6px;}",
      ".wt-empty-tip{text-align:center;padding:24px 12px;color:#7c7367;font-size:12px;line-height:1.7;font-family:'Noto Sans SC',sans-serif;}"
    ].join("\n");
    var styleEl = document.createElement("style");
    styleEl.id = "weather-tarot-engine-style";
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }

  // ==================== 9. 交互渲染与生命周期 ====================

  var _state = {
    container: null,
    spreadId: "three",
    allowReversed: true,
    question: "",
    currentReading: null, // { id, spread, drawn, question, aiText, isFallback, createdAt }
    loadingAI: false,
    zoomIdx: -1,
    showHistory: false,
    historyList: []
  };

  function bindImageFallback(imgEl, card) {
    var urls = getCardImageUrls(card);
    var attempt = 0;
    imgEl.src = urls[0];
    imgEl.onerror = function () {
      attempt++;
      if (attempt < urls.length) {
        imgEl.src = urls[attempt];
      } else {
        imgEl.onerror = null;
        if (imgEl.parentNode) imgEl.parentNode.classList.add("offline");
      }
    };
  }

  function renderCardSlotHtml(item, idx, extraClass) {
    var c = item.card;
    var flippedCls = item.flipped ? " flipped" : "";
    var orientTag = item.flipped
      ? (item.reversed ? '<span class="wt-rev-tag">逆</span>' : '<span class="wt-up-tag">正</span>')
      : "";
    var capText = item.flipped ? (escHtml(c.nameZh) + orientTag) : escHtml(item.posTitle);
    return [
      '<div class="wt-card-slot ' + (extraClass || "") + flippedCls + '" data-card-idx="' + idx + '" title="' + escHtml(item.posIdx + ". " + item.posTitle) + '">',
      '  <span class="wt-pos-badge">' + item.posIdx + '</span>',
      '  <div class="wt-card-inner">',
      '    <div class="wt-face wt-face-back">' + SVG_ICONS.cardBackSvg + '</div>',
      '    <div class="wt-face wt-face-front">',
      '      <img class="wt-card-img' + (item.reversed ? " is-rev" : "") + '" data-img-idx="' + idx + '" alt="' + escHtml(c.nameZh) + '" loading="eager" decoding="async" />',
      '      <div class="wt-card-offline">',
      '        <span class="wt-off-num">' + escHtml(c.numeral) + '</span>',
      '        <span class="wt-off-zh">' + escHtml(c.nameZh) + '</span>',
      '        <span class="wt-off-en">' + escHtml(c.nameEn) + '</span>',
      '        <span class="' + (item.reversed ? "wt-rev-tag" : "wt-up-tag") + '">' + (item.reversed ? "逆位" : "正位") + '</span>',
      '      </div>',
      '    </div>',
      '  </div>',
      '  <div class="wt-card-cap">' + capText + '</div>',
      '</div>'
    ].join("");
  }

  function renderSpreadStageHtml(reading) {
    var sp = reading.spread;
    var drawn = reading.drawn;
    var html = "";
    if (sp.id === "single") {
      html = '<div class="wt-layout-single">' + renderCardSlotHtml(drawn[0], 0, "") + '</div>';
    } else if (sp.id === "three") {
      html = '<div class="wt-layout-three">' + drawn.map(function (d, i) {
        return renderCardSlotHtml(d, i, "");
      }).join("") + '</div>';
    } else if (sp.id === "hexagram") {
      html = '<div class="wt-layout-hexagram">' + drawn.map(function (d, i) {
        return renderCardSlotHtml(d, i, "wt-hex-" + (i + 1));
      }).join("") + '</div>';
    } else if (sp.id === "celtic") {
      var crossHtml = drawn.slice(0, 6).map(function (d, i) {
        return renderCardSlotHtml(d, i, "wt-cc-" + (i + 1));
      }).join("");
      var staffHtml = drawn.slice(6, 10).map(function (d, i) {
        return renderCardSlotHtml(d, i + 6, "");
      }).join("");
      html = '<div class="wt-layout-celtic"><div class="wt-celtic-cross">' + crossHtml + '</div><div class="wt-celtic-staff">' + staffHtml + '</div></div>';
    }

    if (sp.id === "hexagram" || sp.id === "celtic") {
      html += '<div class="wt-roster">' + drawn.map(function (d, i) {
        var label = d.flipped
          ? (d.posIdx + ". " + d.card.nameZh + (d.reversed ? "(逆)" : "(正)"))
          : (d.posIdx + ". " + d.posTitle);
        return '<button type="button" class="wt-roster-chip' + (d.flipped ? "" : " is-unflipped") + '" data-roster-idx="' + i + '">' + escHtml(label) + '</button>';
      }).join("") + '</div>';
    }
    return html;
  }

  function renderZoomModalHtml() {
    if (_state.zoomIdx < 0 || !_state.currentReading) return "";
    var item = _state.currentReading.drawn[_state.zoomIdx];
    if (!item) return "";
    var c = item.card;
    var orient = item.reversed ? "逆位" : "正位";
    var curKw = item.reversed ? c.revKw : c.upKw;
    var otherKw = item.reversed ? c.upKw : c.revKw;
    return [
      '<div class="wt-modal-mask" data-modal-close="zoom">',
      '  <div class="wt-modal-card" onclick="event.stopPropagation()">',
      '    <div class="wt-modal-head">',
      '      <div class="wt-modal-title">' + escHtml(c.nameZh) + ' · ' + escHtml(orient) + '</div>',
      '      <button type="button" class="wt-icon-btn" data-close-zoom="1">' + SVG_ICONS.close + '</button>',
      '    </div>',
      '    <div class="wt-zoom-art"><img class="' + (item.reversed ? "is-rev" : "") + '" data-zoom-img="1" alt="' + escHtml(c.nameZh) + '" /></div>',
      '    <div class="wt-meta-row">',
      '      <span class="wt-meta-tag">第 ' + item.posIdx + ' 位 · ' + escHtml(item.posTitle) + '</span>',
      '      <span class="wt-meta-tag">' + escHtml(c.nameEn) + '</span>',
      '      <span class="wt-meta-tag">' + escHtml(c.element) + '元素</span>',
      '    </div>',
      '    <div class="wt-kw-box"><strong>牌位含义：</strong>' + escHtml(item.posDesc) + '</div>',
      '    <div class="wt-kw-box"><strong>本次' + escHtml(orient) + '意象：</strong>' + escHtml(curKw) + '</div>',
      '    <div class="wt-kw-box" style="opacity:0.78"><strong>' + (item.reversed ? "正位" : "逆位") + '参考：</strong>' + escHtml(otherKw) + '</div>',
      '  </div>',
      '</div>'
    ].join("");
  }

  function renderHistoryModalHtml() {
    if (!_state.showHistory) return "";
    var itemsHtml = "";
    if (!_state.historyList.length) {
      itemsHtml = '<div class="wt-empty-tip">暂无占卜记录。<br/>完成抽牌或 AI 解牌后会自动收藏于此。</div>';
    } else {
      itemsHtml = _state.historyList.map(function (rec) {
        var cardsSummary = (rec.drawn || []).map(function (d) {
          return d.posIdx + "." + d.card.nameZh + (d.reversed ? "(逆)" : "");
        }).join(" / ");
        return [
          '<div class="wt-hist-item">',
          '  <div class="wt-hist-top">',
          '    <div class="wt-hist-q">' + escHtml(rec.question || "近期综合指引") + '</div>',
          '    <span class="wt-meta-tag">' + escHtml((rec.spread && rec.spread.shortName) || "塔罗") + '</span>',
          '  </div>',
          '  <div class="wt-hist-meta">' + escHtml(formatTime(rec.createdAt)) + (rec.aiText ? " · 含解牌" : "") + '</div>',
          '  <div class="wt-hist-cards">' + escHtml(cardsSummary) + '</div>',
          '  <div class="wt-hist-actions">',
          '    <button type="button" class="wt-sub-btn" data-hist-load="' + escHtml(rec.id) + '">回看</button>',
          '    <button type="button" class="wt-sub-btn" data-hist-del="' + escHtml(rec.id) + '">' + SVG_ICONS.trash + '</button>',
          '  </div>',
          '</div>'
        ].join("");
      }).join("");
    }
    return [
      '<div class="wt-modal-mask" data-modal-close="history">',
      '  <div class="wt-modal-card" onclick="event.stopPropagation()">',
      '    <div class="wt-modal-head">',
      '      <div class="wt-modal-title">塔罗占卜手账</div>',
      '      <div style="display:flex;gap:6px;align-items:center;">',
      _state.historyList.length ? '<button type="button" class="wt-sub-btn" data-hist-clear="1">清空</button>' : "",
      '        <button type="button" class="wt-icon-btn" data-close-hist="1">' + SVG_ICONS.close + '</button>',
      '      </div>',
      '    </div>',
      itemsHtml,
      '  </div>',
      '</div>'
    ].join("");
  }

  function render() {
    if (!_state.container) return;
    var r = _state.currentReading;
    var allFlipped = !!(r && r.drawn.every(function (d) { return d.flipped; }));
    var spreadKeys = ["single", "three", "hexagram", "celtic"];

    var html = [
      '<div class="wt-root">',
      '  <div class="wt-topbar">',
      '    <div class="wt-brand">' + SVG_ICONS.starMoon + '<span>经典韦特塔罗</span><span class="wt-brand-sub">1909 RWS 原版牌面</span></div>',
      '    <button type="button" class="wt-hist-btn" data-open-hist="1">' + SVG_ICONS.history + '<span>占卜记录</span></button>',
      '  </div>',
      '  <div class="wt-panel">',
      '    <div class="wt-input-wrap">',
      '      <input type="text" class="wt-q-input" data-q-input="1" maxlength="80" placeholder="静心写下所问之事（留空则默占近期指引）" value="' + escHtml(_state.question) + '" />',
      '    </div>',
      '    <div class="wt-spread-row">',
      spreadKeys.map(function (k) {
        var sp = SPREADS[k];
        return '<button type="button" class="wt-spread-pill' + (_state.spreadId === k ? " active" : "") + '" data-spread="' + k + '">' + escHtml(sp.shortName) + '<span class="wt-sp-num">' + sp.count + '张</span></button>';
      }).join(""),
      '    </div>',
      '    <div class="wt-ctrl-row">',
      '      <label class="wt-toggle"><input type="checkbox" data-rev-toggle="1"' + (_state.allowReversed ? " checked" : "") + ' /><span>启用正逆位</span></label>',
      '      <button type="button" class="wt-primary-btn" data-draw-btn="1">' + SVG_ICONS.shuffle + '<span>' + (r ? "重新洗牌抽牌" : "洗牌并抽牌") + '</span></button>',
      '    </div>',
      '  </div>'
    ];

    if (!r) {
      var curSp = SPREADS[_state.spreadId] || SPREADS.three;
      html.push(
        '<div class="wt-panel">',
        '  <div class="wt-empty-tip">',
        '    <strong>' + escHtml(curSp.name) + '</strong> · ' + escHtml(curSp.subtitle) + '<br/>',
        '    默念你的问题，点击上方「洗牌并抽牌」铺开 78 张传统韦特牌阵。<br/>',
        '    翻牌后轻点任意卡牌可欣赏高清原画与牌义，全翻后可请 AI 塔罗师客观解牌。',
        '  </div>',
        '</div>'
      );
    } else {
      html.push(
        '<div class="wt-panel">',
        '  <div class="wt-stage-head">',
        '    <div><div class="wt-stage-title">' + escHtml(r.spread.name) + '</div><div class="wt-stage-sub">' + (allFlipped ? "点击任意牌面可看原版韦特高清大图" : "逐张轻点卡背翻牌，或点击一键全翻") + '</div></div>',
        (!allFlipped ? '<button type="button" class="wt-sub-btn" data-flip-all="1">' + SVG_ICONS.flipAll + '<span>一键全翻</span></button>' : ""),
        '  </div>',
        renderSpreadStageHtml(r),
        '  <div class="wt-ai-bar">',
        '    <button type="button" class="wt-primary-btn" data-ai-read="1"' + ((!allFlipped || _state.loadingAI) ? " disabled" : "") + '>' + SVG_ICONS.spark + '<span>' + (_state.loadingAI ? "塔罗师正在观象解牌..." : (r.aiText ? "重新生成 AI 解牌" : "请 AI 塔罗师解牌")) + '</span></button>',
        '  </div>',
        '</div>'
      );

      if (r.aiText) {
        html.push(
          '<div class="wt-ai-box">',
          '  <div class="wt-ai-head"><span>塔罗师解牌手记</span><span style="font-size:11px;font-weight:400;color:#7a7165;">' + (r.isFallback ? "本地经典牌义" : "AI 客观解读") + '</span></div>',
          renderSimpleMarkdown(r.aiText),
          '</div>'
        );
      }
    }

    html.push(renderZoomModalHtml());
    html.push(renderHistoryModalHtml());
    html.push('</div>');

    _state.container.innerHTML = html.join("");

    // 绑定所有原版 RWS 卡面图片（含多源 CDN 自动回退）
    if (r) {
      var imgs = _state.container.querySelectorAll("img[data-img-idx]");
      for (var i = 0; i < imgs.length; i++) {
        var idx = parseInt(imgs[i].getAttribute("data-img-idx"), 10);
        if (r.drawn[idx]) bindImageFallback(imgs[i], r.drawn[idx].card);
      }
      var zoomImg = _state.container.querySelector("img[data-zoom-img]");
      if (zoomImg && _state.zoomIdx >= 0 && r.drawn[_state.zoomIdx]) {
        bindImageFallback(zoomImg, r.drawn[_state.zoomIdx].card);
      }
    }

    bindEvents();
  }

  function handleCardTap(idx) {
    var r = _state.currentReading;
    if (!r || !r.drawn[idx]) return;
    if (!r.drawn[idx].flipped) {
      r.drawn[idx].flipped = true;
      if (r.drawn.every(function (d) { return d.flipped; })) {
        saveReading(r);
      }
      render();
    } else {
      _state.zoomIdx = idx;
      render();
    }
  }

  function bindEvents() {
    var rootEl = _state.container;
    if (!rootEl) return;

    var qInput = rootEl.querySelector("[data-q-input]");
    if (qInput) {
      qInput.addEventListener("input", function (e) {
        _state.question = e.target.value;
      });
    }

    var revToggle = rootEl.querySelector("[data-rev-toggle]");
    if (revToggle) {
      revToggle.addEventListener("change", function (e) {
        _state.allowReversed = !!e.target.checked;
      });
    }

    var spreadBtns = rootEl.querySelectorAll("[data-spread]");
    for (var i = 0; i < spreadBtns.length; i++) {
      spreadBtns[i].addEventListener("click", function () {
        _state.spreadId = this.getAttribute("data-spread");
        render();
      });
    }

    var drawBtn = rootEl.querySelector("[data-draw-btn]");
    if (drawBtn) {
      drawBtn.addEventListener("click", function () {
        var res = shuffleAndDraw(_state.spreadId, _state.allowReversed);
        preloadCards(res.drawn);
        _state.currentReading = {
          id: "tarot_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          spread: res.spread,
          drawn: res.drawn,
          question: (_state.question || "").trim(),
          aiText: "",
          isFallback: false,
          createdAt: Date.now()
        };
        _state.loadingAI = false;
        _state.zoomIdx = -1;
        render();
      });
    }

    var flipAllBtn = rootEl.querySelector("[data-flip-all]");
    if (flipAllBtn) {
      flipAllBtn.addEventListener("click", function () {
        if (!_state.currentReading) return;
        _state.currentReading.drawn.forEach(function (d) { d.flipped = true; });
        saveReading(_state.currentReading);
        render();
      });
    }

    var cardSlots = rootEl.querySelectorAll("[data-card-idx]");
    for (var j = 0; j < cardSlots.length; j++) {
      cardSlots[j].addEventListener("click", function () {
        handleCardTap(parseInt(this.getAttribute("data-card-idx"), 10));
      });
    }

    var rosterChips = rootEl.querySelectorAll("[data-roster-idx]");
    for (var k = 0; k < rosterChips.length; k++) {
      rosterChips[k].addEventListener("click", function () {
        handleCardTap(parseInt(this.getAttribute("data-roster-idx"), 10));
      });
    }

    var aiBtn = rootEl.querySelector("[data-ai-read]");
    if (aiBtn) {
      aiBtn.addEventListener("click", function () {
        if (!_state.currentReading || _state.loadingAI) return;
        _state.loadingAI = true;
        render();
        var targetRef = _state.currentReading;
        requestAIReading(targetRef).then(function (res) {
          if (_state.currentReading !== targetRef) return;
          targetRef.aiText = res.text;
          targetRef.isFallback = !!res.isFallback;
          _state.loadingAI = false;
          saveReading(targetRef);
          render();
        });
      });
    }

    var openHistBtn = rootEl.querySelector("[data-open-hist]");
    if (openHistBtn) {
      openHistBtn.addEventListener("click", function () {
        openHistoryDrawer();
      });
    }

    var closeZoom = rootEl.querySelector("[data-close-zoom]");
    if (closeZoom) {
      closeZoom.addEventListener("click", function () { _state.zoomIdx = -1; render(); });
    }
    var closeHist = rootEl.querySelector("[data-close-hist]");
    if (closeHist) {
      closeHist.addEventListener("click", function () { _state.showHistory = false; render(); });
    }
    var masks = rootEl.querySelectorAll("[data-modal-close]");
    for (var m = 0; m < masks.length; m++) {
      masks[m].addEventListener("click", function () {
        var kind = this.getAttribute("data-modal-close");
        if (kind === "zoom") _state.zoomIdx = -1;
        if (kind === "history") _state.showHistory = false;
        render();
      });
    }

    var loadBtns = rootEl.querySelectorAll("[data-hist-load]");
    for (var a = 0; a < loadBtns.length; a++) {
      loadBtns[a].addEventListener("click", function () {
        var id = this.getAttribute("data-hist-load");
        var found = _state.historyList.find(function (x) { return x.id === id; });
        if (found) {
          _state.currentReading = JSON.parse(JSON.stringify(found));
          _state.currentReading.drawn.forEach(function (d) { d.flipped = true; });
          _state.question = found.question || "";
          _state.spreadId = (found.spread && found.spread.id) || "three";
          _state.showHistory = false;
          _state.zoomIdx = -1;
          render();
        }
      });
    }

    var delBtns = rootEl.querySelectorAll("[data-hist-del]");
    for (var b = 0; b < delBtns.length; b++) {
      delBtns[b].addEventListener("click", function () {
        var id = this.getAttribute("data-hist-del");
        deleteReading(id).then(function () {
          return listReadings();
        }).then(function (rows) {
          _state.historyList = rows;
          render();
        });
      });
    }

    var clearBtn = rootEl.querySelector("[data-hist-clear]");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        clearReadings().then(function () {
          _state.historyList = [];
          render();
        });
      });
    }
  }

  function openHistoryDrawer() {
    listReadings().then(function (rows) {
      _state.historyList = rows || [];
      _state.showHistory = true;
      render();
    });
  }

  function mount(containerEl) {
    if (!containerEl) return;
    injectStyles();
    _state.container = containerEl;
    render();
  }

  function unmount() {
    if (_state.container) {
      _state.container.innerHTML = "";
    }
    _state.container = null;
    _state.zoomIdx = -1;
    _state.showHistory = false;
  }

  return {
    VERSION: VERSION,
    DECK: DECK,
    SPREADS: SPREADS,
    CDN_BASES: CDN_BASES,
    getCardImageUrls: getCardImageUrls,
    shuffleAndDraw: shuffleAndDraw,
    buildTarotPrompt: buildTarotPrompt,
    buildLocalFallbackReading: buildLocalFallbackReading,
    requestAIReading: requestAIReading,
    saveReading: saveReading,
    listReadings: listReadings,
    deleteReading: deleteReading,
    clearReadings: clearReadings,
    openHistoryDrawer: openHistoryDrawer,
    mount: mount,
    unmount: unmount
  };
});

