/**
 * Milvus/cove_pet_nest_data.js
 * 「灵宠屋」核心配置与图鉴数据模块（基于 Cove Pet Nest 非商业许可 1.0 + MIT 美术素材）
 *
 * 严格遵循：
 * - 独立模块化架构，兼容 Node (CommonJS) 与浏览器 (window.CovePetNestData)
 * - 全程 0 Emoji
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CovePetNestData = factory();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var ASSET_BASE = "assets/cove-pet-nest";

  var ASSETS = {
    room: ASSET_BASE + "/room-light.webp",
    catSprites: ASSET_BASE + "/cat-sprites-light.webp",
    dogSprites: ASSET_BASE + "/dog-sprites-light.webp",
    eggSprites: ASSET_BASE + "/egg-sprites-light.webp",
    parrot: ASSET_BASE + "/parrot-light.webp",
    snowLeopard: ASSET_BASE + "/snow-leopard-light.webp",
    snake: ASSET_BASE + "/snake-light.webp",
    lizard: ASSET_BASE + "/lizard-light.webp",
    fantasy: {
      "月光绒兽": ASSET_BASE + "/fantasy-moon-light.webp",
      "森林长耳兽": ASSET_BASE + "/fantasy-forest-light.webp",
      "星尘角兽": ASSET_BASE + "/fantasy-star-light.webp",
      "潮汐软鳞兽": ASSET_BASE + "/fantasy-tide-light.webp",
    },
    toyBasket: ASSET_BASE + "/toy-basket-light.webp",
    doodleHeart: ASSET_BASE + "/doodle-heart-light.webp",
    habitats: {
      interior: ASSET_BASE + "/habitats/interior-light.webp",
      jungle: ASSET_BASE + "/habitats/jungle-light.webp",
      hide: ASSET_BASE + "/habitats/hide-light.webp",
      stone: ASSET_BASE + "/habitats/stone-light.webp",
      fern: ASSET_BASE + "/habitats/fern-light.webp",
    },
  };

  // 3列 x 2行 透明精灵图帧位映射（严格对照原版 cat/dog/egg-sprites-light.webp 实拍格位）
  var SPRITE_FRAMES = {
    idle: { col: 0, row: 0, label: "小憩待机" },
    happy: { col: 1, row: 0, label: "眯眼开心" },
    comfort: { col: 1, row: 0, label: "依偎撒娇" },
    sleep: { col: 2, row: 0, label: "安稳打盹" },
    eat: { col: 0, row: 1, label: "大口进食" },
    hungry: { col: 1, row: 1, label: "委屈饿肚" },
    play: { col: 2, row: 1, label: "举爪欢呼" },
  };

  var SPECIES_LIST = [
    {
      kind: "cat",
      label: "小猫",
      shortDesc: "自带精绘六态动态图集，软糯粘人，也可定制花色与双瞳",
      hasStarterSprite: true,
      spriteAsset: ASSETS.catSprites,
      hasHabitat: false,
      defaultColor: "#F2C79D",
    },
    {
      kind: "dog",
      label: "小狗",
      shortDesc: "自带精绘六态动态图集，忠实热情，摇尾相迎",
      hasStarterSprite: true,
      spriteAsset: ASSETS.dogSprites,
      hasHabitat: false,
      defaultColor: "#DF9C5A",
    },
    {
      kind: "egg",
      label: "神秘灵宠蛋",
      shortDesc: "自带精绘灵蛋图集，成长满12且跨2日后结合相处信号破壳孵化",
      hasStarterSprite: true,
      spriteAsset: ASSETS.eggSprites,
      hasHabitat: false,
      defaultColor: "#E8DFD3",
    },
    {
      kind: "parrot",
      label: "鹦鹉",
      shortDesc: "自带同款绘本立绘，羽色明艳、爱学人语，支持换图与AI重绘",
      hasStarterSprite: false,
      spriteAsset: ASSETS.parrot,
      hasHabitat: false,
      defaultColor: "#4D9E8A",
    },
    {
      kind: "snow_leopard",
      label: "雪豹",
      shortDesc: "自带同款绘本立绘，毛绒大尾、清冷温柔，支持换图与AI重绘",
      hasStarterSprite: false,
      spriteAsset: ASSETS.snowLeopard,
      hasHabitat: false,
      defaultColor: "#C9CFD6",
    },
    {
      kind: "snake",
      label: "蛇",
      shortDesc: "自带同款绘本立绘，温顺灵动、盘踞暖石，拥有专属爬宠栖息地",
      hasStarterSprite: false,
      spriteAsset: ASSETS.snake,
      hasHabitat: true,
      defaultColor: "#4A8F73",
    },
    {
      kind: "lizard",
      label: "蜥蜴",
      shortDesc: "自带同款绘本立绘，爱晒暖灯、好奇灵巧，拥有专属爬宠栖息地",
      hasStarterSprite: false,
      spriteAsset: ASSETS.lizard,
      hasHabitat: true,
      defaultColor: "#7FA66B",
    },
  ];

  var SPECIES_MAP = {};
  for (var i = 0; i < SPECIES_LIST.length; i++) {
    SPECIES_MAP[SPECIES_LIST[i].kind] = SPECIES_LIST[i];
  }

  var TRAIT_DEFS = [
    { key: "attachment", label: "依恋" },
    { key: "energy", label: "活力" },
    { key: "curiosity", label: "好奇" },
    { key: "sociability", label: "亲人" },
    { key: "calm", label: "沉静" },
    { key: "sensitivity", label: "敏锐" },
  ];

  var DIMENSIONS = {
    affection: {
      key: "affection",
      label: "亲近相伴",
      marking: "心形绒纹",
      theme: "心形",
      trait: "attachment",
      accent: "#D9777F",
      keywords: ["想你", "喜欢", "抱", "晚安", "早安", "陪", "心", "乖", "亲", "爱", "温暖"],
    },
    reading: {
      key: "reading",
      label: "共读卷帙",
      marking: "书页月纹",
      theme: "层叠书页形",
      trait: "calm",
      accent: "#6B8E9B",
      keywords: ["书", "诗", "信", "卷", "读", "写", "墨", "茶", "字", "史", "册"],
    },
    watching: {
      key: "watching",
      label: "同赏风物",
      marking: "流光肩纹",
      theme: "流星形",
      trait: "curiosity",
      accent: "#8E7BB8",
      keywords: ["看", "戏", "画", "月", "星", "灯", "景", "花", "雪", "雨", "云"],
    },
    listening: {
      key: "listening",
      label: "共听清音",
      marking: "风铃耳尖",
      theme: "风铃形",
      trait: "sensitivity",
      accent: "#C79B59",
      keywords: ["听", "琴", "歌", "乐", "风", "铃", "声", "曲", "笛", "萧", "语"],
    },
    exploration: {
      key: "exploration",
      label: "并肩探游",
      marking: "森林尾尖",
      theme: "叶芽形",
      trait: "energy",
      accent: "#5C9A72",
      keywords: ["去", "走", "游", "市", "山", "水", "城", "路", "寻", "探", "吃"],
    },
  };

  var FANTASY_IDENTITIES = [
    { name: "月光绒兽", desc: "身披清辉般细软绒毛的温和灵兽" },
    { name: "森林长耳兽", desc: "长耳轻垂、能听见林间细风的灵巧生灵" },
    { name: "星尘角兽", desc: "额间生出微光小角、眸含碎星的灵宠" },
    { name: "潮汐软鳞兽", desc: "覆着温润柔鳞、自带水雾清气的灵兽" },
  ];

  var FANTASY_PALETTES = [
    { name: "奶油银白", primary: "#F3EFE7", secondary: "#D4DAE3", accent: "#A9B7C9" },
    { name: "青绿蜜金", primary: "#9AC4AE", secondary: "#EED69B", accent: "#5A8A70" },
    { name: "莓紫暖灰", primary: "#B9A5BE", secondary: "#DDD5CE", accent: "#8C658F" },
    { name: "湖蓝珊瑚", primary: "#8ABBD0", secondary: "#EBA695", accent: "#4C849E" },
  ];

  var APPEARANCE_CATALOG = {
    eyes: [
      { value: "brown", label: "深棕", hex: "#5A3A28" },
      { value: "amber", label: "琥珀", hex: "#D48B28" },
      { value: "green", label: "翠绿", hex: "#4E9A67" },
      { value: "blue", label: "湖蓝", hex: "#4A89B8" },
      { value: "pink", label: "粉色", hex: "#D97F99" },
      { value: "purple", label: "紫色", hex: "#8B69B5" },
      { value: "emerald", label: "祖母绿", hex: "#2A7F68" },
    ],
    accessories: [
      { value: "none", label: "不加配饰", hex: "transparent" },
      { value: "sage_bow", label: "鼠尾草蝴蝶结", hex: "#8DA88E" },
      { value: "coral_scarf", label: "珊瑚围巾", hex: "#DF7F6E" },
      { value: "red_bow", label: "红领结", hex: "#B93D45" },
      { value: "gray_bow", label: "灰领结", hex: "#7E838A" },
      { value: "gold_bell", label: "金色铃铛", hex: "#D9A844" },
      { value: "heart_pendant", label: "爱心吊坠", hex: "#D66E7D" },
      { value: "custom", label: "自定义", hex: "#9E8B78" },
    ],
    coats: {
      white: { label: "纯白", hex: "#F7F4EE", secondary: "#E5DFD5" },
      black: { label: "纯黑", hex: "#3A3B40", secondary: "#555760" },
      orange: { label: "橘猫", hex: "#E59D5B", secondary: "#F8E3CA" },
      calico: { label: "三花", hex: "#F5EFE6", secondary: "#D98A4E" },
      tabby: { label: "狸花", hex: "#A89886", secondary: "#6E6053" },
      cow: { label: "奶牛", hex: "#F3F1EC", secondary: "#3A3B40" },
      red: { label: "赤色", hex: "#D6824B", secondary: "#F5DEC3" },
      blue: { label: "蓝色", hex: "#5A92BD", secondary: "#B8D6E8" },
      green: { label: "绿色", hex: "#5CA371", secondary: "#C2DFB9" },
      yellow: { label: "明黄色", hex: "#E5BE4E", secondary: "#FAF0C5" },
      silver: { label: "银灰", hex: "#C8CDD4", secondary: "#7F8792" },
      snow: { label: "雪白", hex: "#F1F3F6", secondary: "#B6BFC9" },
      coral: { label: "珊瑚", hex: "#DE7C69", secondary: "#F7D4C5" },
      emerald: { label: "翠绿", hex: "#43946E", secondary: "#A7D9BF" },
      midnight: { label: "午夜蓝", hex: "#3B527A", secondary: "#849CC2" },
      sand: { label: "沙金", hex: "#D6B57A", secondary: "#EFE0BE" },
      natural: { label: "自然肤色", hex: "#E7C5B3", secondary: "#D6A894" },
      peach: { label: "桃色", hex: "#F0C5BE", secondary: "#DFA099" },
      dark: { label: "深色", hex: "#6F6462", secondary: "#948885" },
      bicolor: { label: "黑白拼色", hex: "#ECE8E2", secondary: "#4D4D52" },
      custom: { label: "自定义", hex: "#C9B79C", secondary: "#EFE6D8" },
    },
    species: {
      cat: [
        { value: "domestic", label: "普通猫", coats: ["white", "black", "orange", "calico", "tabby", "cow", "custom"] },
        { value: "devon_rex", label: "德文卷毛猫", coats: ["white", "black", "orange", "calico", "tabby", "cow", "custom"] },
        { value: "sphynx", label: "斯芬克斯", coats: ["natural", "peach", "dark", "bicolor", "custom"] },
      ],
      dog: [
        { value: "shiba", label: "柴犬", coats: ["red", "black", "white", "custom"] },
      ],
      parrot: [
        { value: "parrot", label: "鹦鹉", coats: ["blue", "green", "red", "yellow", "custom"] },
      ],
      snow_leopard: [
        { value: "snow_leopard", label: "雪豹", coats: ["silver", "snow", "custom"] },
      ],
      snake: [
        { value: "snake", label: "蛇", coats: ["coral", "emerald", "midnight", "custom"] },
      ],
      lizard: [
        { value: "lizard", label: "蜥蜴", coats: ["blue", "green", "sand", "custom"] },
      ],
      egg: [
        { value: "egg", label: "未知灵蛋", coats: ["white"] },
      ],
    },
  };

  var STARTER_TOYS = [
    {
      id: "toy_yarn_ball",
      name: "月白绒线球",
      origin: "不知是谁留在绣衣楼廊下的一团松软绒线，滚起来几乎没有声响。",
      iconKey: "yarn",
      forms: ["静置绒球", "松开线尾", "滚到垫边", "沾着碎花"],
      color: "#D99477",
    },
    {
      id: "toy_wind_chime",
      name: "青铜小风铃",
      origin: "檐角摘下来的袖珍铜铃，轻轻一碰便会发出清脆短音。",
      iconKey: "bell",
      forms: ["垂穗静悬", "微风轻晃", "系上红绳", "映着日光"],
      color: "#C59A4B",
    },
    {
      id: "toy_paper_boat",
      name: "宣纸小乌篷",
      origin: "用边角宣纸折成的小船，船舱里似乎还带着一点墨香。",
      iconKey: "boat",
      forms: ["折角齐整", "压着干花", "微卷船头", "画着小爪"],
      color: "#7E9AA8",
    },
    {
      id: "toy_warm_cushion",
      name: "荞麦暖午垫",
      origin: "晒过整个午后太阳的小布垫，闻起来像晒暖的草叶。",
      iconKey: "cushion",
      forms: ["蓬松方垫", "压出小窝", "折起一角", "盖着薄巾"],
      color: "#9BAA86",
    },
    {
      id: "toy_feather_wand",
      name: "竹柄雀羽逗棒",
      origin: "削得光滑的小竹枝顶端绑着三根柔软羽穗，晃动时沙沙作响。",
      iconKey: "feather",
      forms: ["羽穗并拢", "迎风舒展", "系着小珠", "斜靠藤篮"],
      color: "#B47A8F",
    },
  ];

  var NOTE_KINDS = {
    observation: "观察纸条",
    affection: "撒娇纸条",
    snack: "馋嘴纸条",
    doodle: "小爪涂鸦",
    arrival: "新物来信",
  };

  var NOTE_TEMPLATES = {
    observation: [
      "今天窗台上的光影挪得很慢，我盯着它发了半个时辰的呆。",
      "门外有脚步声经过时，我立刻竖起耳朵看了一眼，不是你，就又趴回去了。",
      "藤篮边落了一小片不知从哪飘来的干花瓣，我帮你拨到了桌角。",
    ],
    affection: [
      "刚才摸摸的时候，手心很暖，下次再多停一会儿好不好。",
      "如果你今天很忙，记得回来时先看看我，我会乖乖守在屋里。",
      "听到你推门的声音，尾巴比脑袋先一步高兴起来了。",
    ],
    snack: [
      "粮仓里沙沙响的声音最好听，感觉里面藏着很多香香的小圆粒。",
      "刚刚路过饭碗闻了一下，已经吃得干干净净，一颗都没有剩下。",
      "要是聊完天顺路带回来几粒新粮，我会把最软的垫子分你一半。",
    ],
    doodle: [
      "纸角歪歪扭扭按了两个梅花小印，旁边画着一团圆滚滚的云。",
      "用爪尖在纸边划了三条波浪线，大概是想告诉你今天心情不错。",
      "纸心正中画了一个圆圆的小碗，碗里堆得冒尖。",
    ],
  };

  var HABITAT_THEMES = [
    { id: "interior", label: "暖石室内缸", asset: ASSETS.habitats.interior },
    { id: "jungle", label: "苔林微景缸", asset: ASSETS.habitats.jungle },
  ];

  var HABITAT_DECORS = [
    { id: "hide", label: "树洞躲避屋", asset: ASSETS.habitats.hide, defaultX: 0.24, defaultY: 0.68 },
    { id: "stone", label: "晒背暖苔石", asset: ASSETS.habitats.stone, defaultX: 0.56, defaultY: 0.72 },
    { id: "fern", label: "羽叶蕨草丛", asset: ASSETS.habitats.fern, defaultX: 0.80, defaultY: 0.62 },
  ];

  var CARE_STATUS_LABELS = {
    fed: "吃饱啦",
    played: "一起玩了一会儿",
    comforted: "收到了温柔摸摸",
    full: "现在还是饱饱的",
    no_food: "粮仓暂时没有粮食了，去传讯聊聊天就能换粮",
    pending: "宝宝还在路上",
  };

  var CREDITS = {
    title: "Cove 灵宠屋 · 开源许可与致谢",
    repoName: "moonlin1213/cove-pet-nest",
    repoUrl: "https://github.com/moonlin1213/cove-pet-nest",
    licenseName: "Cove 灵宠屋非商业使用许可 1.0 + MIT 美术素材",
    summary:
      "本「灵宠屋」独立桌面应用改编自开源项目 moonlin1213/cove-pet-nest（原版基于 Python/SQLite/MCP），" +
      "已按 Ano-Phone 需求重构为纯前端 IndexedDB 独立引擎，并新增跨传讯名士串门共养、传讯聊天自动换粮、" +
      "全屏磨砂交互与传讯卡片转发等修改。本项目永久免费、非商业使用。",
    artworkNote:
      "小屋背景、小猫/小狗/神秘蛋 3×2 精灵图集、藤篮、纸心及 5 张爬宠栖息地素材均源自原仓库 assets/manifest.json 标注的 MIT 通用共享美术素材。",
  };

  return {
    ASSETS: ASSETS,
    SPRITE_FRAMES: SPRITE_FRAMES,
    SPECIES_LIST: SPECIES_LIST,
    SPECIES_MAP: SPECIES_MAP,
    TRAIT_DEFS: TRAIT_DEFS,
    DIMENSIONS: DIMENSIONS,
    FANTASY_IDENTITIES: FANTASY_IDENTITIES,
    FANTASY_PALETTES: FANTASY_PALETTES,
    APPEARANCE_CATALOG: APPEARANCE_CATALOG,
    STARTER_TOYS: STARTER_TOYS,
    NOTE_KINDS: NOTE_KINDS,
    NOTE_TEMPLATES: NOTE_TEMPLATES,
    HABITAT_THEMES: HABITAT_THEMES,
    HABITAT_DECORS: HABITAT_DECORS,
    CARE_STATUS_LABELS: CARE_STATUS_LABELS,
    CREDITS: CREDITS,
  };
});

