/**
 * 躬耕南阳 · 菌林培育「菌子图鉴」独立视觉美化引擎
 * (Milvus/mushroom_dex_ui_engine.js)
 * 职责：
 * 1. 基于 躬耕南阳-背景/菌子图鉴.jpg (1200x2490) 构建等比锁定舞台（零偏移）
 * 2. 完整复用原有 MUSHROOM_MANIFEST、unlockedFiles、定向诱饵与 286 格数据，零改动数据结构
 * 3. 右上角 15 大菌种宣纸下拉菜单 + 3 页分页/手势横滑 + 名称栏.png + 图标栏.png
 * 4. 明刻婉宋优先字体栈 + 收起▲热区 + 底部总收集度同步 + 通用图标/返回按钮.png
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'mg-dex-root';
  var STYLE_ID = 'mg-dex-styles';
  var STAGE = { width: 1200, height: 2490, aspect: 1200 / 2490 };

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  var ASSETS = {
    bg: encodeAssetPath('躬耕南阳-背景/菌子图鉴.jpg'),
    nameBar: encodeAssetPath('躬耕南阳-背景/名称栏.png'),
    iconBox: encodeAssetPath('躬耕南阳-背景/图标栏.png'),
    backBtn: encodeAssetPath('通用图标/返回按钮.png')
  };

  /**
   * 15 大菌种 × 3 篇官方图鉴简介（源自 躬耕南阳-背景/如鸢 躬耕南阳 · 菌子图鉴.md，已去除（订单）字样）
   * 优先按「花色+菌种名」精准匹配；未列明的同属其他花色按一/二/三阶自动匹配该菌种对应简介
   */
  var SPECIES_LORE = {
    '草帽菌': [
      { key: '洁癖草帽菌', text: '别看草帽菌常年一副正经模样，它对自己的菌盖可有想法了：暑气蒸腾时，那便是用以纳凉的蒲扇；大风骤起时，又能立刻成为挡风的小盾牌……' },
      { key: '老土草帽菌', text: '把所有表情隐藏在帽檐下的菌类，虽然胆小社恐，见到喜欢的人却会脱帽致意……' },
      { key: '蓝瘦草帽菌', text: '有时，草帽菌也会遥望远方，心中升起对远航的渴望——它梦想着召集一群志同道合的菌类伙伴，扬帆起航，去追寻海洋中的大秘宝……' }
    ],
    '泡泡菌': [
      { key: '新手泡泡菌', text: '吹泡泡的游戏风靡一时，作为卫冕冠军，小泡泡菌的脚已经很久没沾过地面了。' },
      { key: '实习泡泡菌', text: '可以抱在怀里尽情揉搓的泡泡菌，大部分时间都处于睡眠状态，听说被挠舒服了会吐出大泡泡，现已成为打工人解压的不二之选。' },
      { key: '看破一切泡泡菌', text: '纵有再多批评声入耳，大泡泡菌也能在一秒内沉入深度睡眠。其心态之好，睡眠质量之高，令无数菇菇羡慕不已。' }
    ],
    '刺头菌': [
      { key: '邪恶刺头菌', text: '小刺猬和袖珍刺头菌的区别是什么？当你冒失地刺挠一下，前者会瞬间将自己围成一个刺刺球，而后者则会主动发起进攻，迸出无数毛茸茸的小刺以示警告。' },
      { key: '魔法少女刺头菌', text: '别被刺头菌友好的模样欺骗，它的每一根绒毛都是带刺的问候。一切妄图靠近并抚摸它的人，都会受到甜蜜的绒毛警告。' },
      { key: '太白金星刺头菌', text: '对于记仇的刺头菌来说，每一次无礼的触碰或挑衅，都会转化为菌盖上一根新的绒刺，日益茂盛的刺丛并非装饰，而是每一次冒犯被定格的沉默记录。' }
    ],
    '猫爪菌': [
      { key: '暗黑猫爪菌', text: '迷你猫爪菌每天都在开握爪会，如果想要体验萌萌的肉垫触感，请备好猫爪菌最爱吃的美食——爽脆口感的枯叶、将腐未腐的稻草和软体昆虫的尸体。' },
      { key: '萌萌猫爪菌', text: '兼具猫爪形状与触感的菌类，是猫毛过敏的爱猫人士最高性价比的平替。' },
      { key: '傲娇猫爪菌', text: '猫爪菌常误以为自己也是只大猫咪，见猫便热情地喵喵叫，菇自以为在求爱，殊不知在猫咪眼里，却是实打实的挑衅宣战。' }
    ],
    '珊瑚菌': [
      { key: '张郃珊瑚菌', text: '传说珊瑚菌的智慧，尽显于其枝杈：分叉越繁密，心思越幽深。且看贾诩珊瑚菌如灌木丛般盘根错节的形态，足见其足智多谋。再看张鲁珊瑚菌……等等，这株圆润平滑的菇菇竟然是珊瑚菌吗？？！' },
      { key: '陈登珊瑚菌', text: '今日绣衣楼点卯全体密探缺勤……同时花园中突然长出五颜六色的珊瑚菌，鉴于颜色过分鲜妍，傅副官压下了炖一锅菌汤的冲动。' },
      { key: '董奉珊瑚菌', text: '巨大的珊瑚菌是广陵王府节庆装饰的经典应急方案——披彩挂灯，它便能从一株安静的珊瑚菌子，华丽转身为最瞩目的装饰树……' }
    ],
    '喇叭菌': [
      { key: '黄金喇叭菌', text: '无法控制音量的小喇叭菌，时常突发尖锐暴鸣，对四周进行无差别的音波攻击。深受其害的邻居菇们投诉成风，最高报官记录曾达一日四十八次。' },
      { key: '陷阵营喇叭菌', text: '若在林间小径偶遇怪影，一边吹着喇叭一边倾吐着连绵的怪话——那或许不是爱奇言怪语的法正，而是一朵天生大嗓门的喇叭菌。' },
      { key: '封心锁爱喇叭菌', text: '爱八卦的大喇叭菌生来就背负着难言的痛苦：每当它兴奋地分享八卦秘密时，声音便随着大喇叭响彻林间，隐秘的快乐瞬间全世界公放。' }
    ],
    '地星菌': [
      { key: '朴素地星菌', text: '地星一族曾被怪物掳走，幸得一位胸口发光的紧身衣外星人相救。为了纪念这位英雄，小地星们相继开始模仿闪烁的红灯，这种变色最终演变为地星们的专属信号。' },
      { key: '荷塘夜色地星菌', text: '总是微笑、令人倍感友善的地星菌其实有着相当强的防卫本能，任何试图靠近它的人，都有可能遭到突如其来的喷喷攻击……' },
      { key: '轻骑兵地星菌', text: '没有动物能挣脱巨型地星的陷阱，就算是长生长乐大将军来挑战也得乖乖挨按。' }
    ],
    '幽灵菌': [
      { key: '挑染幽灵菌', text: '菌子联合会近期多次收到小幽灵菌的改名申请——它郑重提出，因“幽灵”二字带来的恐怖联想，其余小朋菌们不敢和它玩耍，致使它有了严重的交友障碍。' },
      { key: '幻象幽灵菌', text: '酷酷的幽灵菌并不善言谈，总是一副生人莫近的模样。但因为菌盖酷似伞面，下雨时总有小动物到幽灵菌下躲雨。' },
      { key: '蓝天白云幽灵菌', text: '自打误踩了那朵幽灵菌，张郃身后就多了一只由怨念凝成的背后灵……翌日，名为“替班使者”的神秘组织找上门来，向张郃发出了郑重的入伙邀请。' }
    ],
    '菜菜菌': [
      { key: '西凉菜菜菌', text: '菜菜菌于日前发布严正声明：本菇不是褶皱包多的饺子，也不是自助餐里的五色花菜，更非染了夸张发色的木耳，请各界停止令菇困扰的误认！' },
      { key: '幽州菜菜菌', text: '为了破除大众迷信，广陵王以身试法，给绣衣楼众人演示吃下菜菜菌，智商真的不会变低、游戏水平真的不会变菜……那啥，张燕的命盘到底叫啥啊？' },
      { key: '裂开菜菜菌', text: '大只的菜菜菌极善人语，遇到欣赏的同类会发出“好菜啊”的赞美声，由此引发的纷争冲突早已数不胜数。' }
    ],
    '鹿角菌': [
      { key: '二刺螈鹿角菌', text: '凭借出色的商业嗅觉，鹿角菌以自身形象成功试水，打造的鹿角系列饮料品牌广受好评。' },
      { key: '深渊鹿角菌', text: '极具音乐审美的鹿角菇，会随着美妙音乐自由摆动，适用场景也相当多样，既可在演唱会作狂舞的应援棒，又可以拿来跳甩葱舞……' },
      { key: '应援棒鹿角菌', text: '巨体的鹿角菌底气十足，总爱一本正经地纠正旁菇的说法——它可是高贵的钮钴禄鹿角菇，与寻常的菌类才不是一回事儿呢。' }
    ],
    '猴头菌': [
      { key: '笨蛋猴头菌', text: '祢衡曾将猴头菌蓬松不羁的造型引为范本，时常向众仙展示，并放话道：等着吧，我迟早把头发烫成这样，再染成绿的！' },
      { key: '高智商猴头菌', text: '对发型极为挑剔的猴头菌是不折不扣的洗剪吹爱好者，每天都要花一个时辰捯饬脑袋上的绒毛，据说从未有菇同时见到猴头菌的两只眼睛。' },
      { key: '隐鸢阁冠名猴头菌', text: '猴头菌茂密的发顶常遭旁菇嫉恨，总有狂徒试图抓菇制作生发药剂。' }
    ],
    '鸟巢菌': [
      { key: '陶瓷鸟巢菌', text: '鸟巢菌大多都对鸟群避之不及，唯有一小簇喜爱观鸟的狂热群体反其道而行之，主动选择在树杈上伪装成鸟巢，静待一场浪漫的邂逅。' },
      { key: '五彩豆鸟巢菌', text: '虽然被严令禁止给绣球塞点心，颜良将军依旧知法犯法，每次都将糕点偷偷藏进鸟巢菌的桶里……一月下来，绣球又胖了两斤。' },
      { key: '厨余鸟巢菌', text: '请不要再把大鸟巢菌当做垃圾桶并根据颜色擅自进行垃圾分类了！菇菇保护协会针对鸟巢菌常年顶着各类垃圾一事提出强烈抗议。' }
    ],
    '美灵芝': [
      { key: '阴湿美灵芝', text: '丝人心在新刊中坦言曾梦见殿下变成了一株雪山上的美灵芝，于亘古寂静中，看尽了人世爱憎、悲欢离合，梦醒后以此为灵感写下了这本《雪岭秘事·灵芝家族爱恨史》。' },
      { key: '潮人美灵芝', text: '美灵芝，本名灵芝，由于某位仙人经年累月叨叨“啊……俗世间怎么会有如此美丽的菌子啊……”于是自己冠了个美字。' },
      { key: '苍白美灵芝', text: '美灵芝因为扁扁的，曾经想成为菌子界的纸片菌，直到因为减肥过度导致早衰……' }
    ],
    '竹荪': [
      { key: '莲藕味竹荪', text: '处于生长期的小竹荪常会误以为自己是一株小竹笋，直到目睹身旁的竹笋一夜拔节疯长，才从天真的美梦中骤然醒来。' },
      { key: '猪肉味竹荪', text: '竹荪的味道丰富且多种多样，尝起来如开盲盒一般……嚼嚼嚼，这个金色的是甘蔗味，嚼嚼嚼，这个粉色的是番茄味，嚼嚼嚼，这个、咳咳、是辣椒、味的……' },
      { key: '蓝莓味竹荪', text: '晴日里，小动物们都爱在大竹荪下约会——阳光穿过疏阔的菌盖，洒下如梦似幻的光斑，此处堪称约会圣地。当然，要注意天气，这些孔洞可遮不住突来的骤雨。' }
    ],
    '宝石菌': [
      { key: '躺板板宝石菌', text: '指腹轻压，小小宝石菌便会沁出汁液，色泽恰似逼真血彩，郭嘉以此为道具热演数回，成功请了无数个小长假。' },
      { key: '番茄炒蛋宝石菌', text: '传说宝石菌能将矿物质转化为璀璨的宝石，深受人类宠爱。只是菌类并不推崇宝石，所以菇菇们依旧穷得叮当响……' },
      { key: '酥酪宝石菌', text: '史子眇以月光下闪闪发亮的宝石菌为灵感，研制出一道晶莹剔透的糕点，其威力远超以往诸作……绣衣楼上下无一人幸免。' }
    ]
  };

  function resolveMushroomLore(speciesName, variantName, stageIdx, specialKind) {
    if (specialKind === 'sprout') {
      return '万物始生时的初芽幼菌，十五大菌种皆由此萌发，待雨露滋养便会绽出千姿百态。';
    }
    if (specialKind === 'stunted') {
      return '因林间雨露未足或采摘时机尚早，这株小小的' + speciesName + '未能完全舒展菌盖，却仍保留着最初的软萌神态。';
    }
    var list = SPECIES_LORE[speciesName];
    if (!list || !list.length) return '生长于躬耕南阳菌林深处的奇趣菌种，静待进一步培育观察。';
    var fullKey = (variantName || '') + (speciesName || '');
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === fullKey) return list[i].text;
    }
    var idx = Math.max(0, Math.min(list.length - 1, Number(stageIdx) || 0));
    return list[idx].text;
  }

  var _isOpen = false;
  var _ctx = null;
  var _rootEl = null;
  var _stageEl = null;
  var _pageIndex = 0; // 0: 前3花色系 | 1: 后3花色系 | 2: 特殊生态记录
  var _dropdownOpen = false;
  var _resizeHandler = null;
  var _keyHandler = null;

  function applyStageGeometry(el) {
    if (!el) return;
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 844;
    var w, h;
    if (vw <= 560) {
      // 手机端按视口宽度等比例铺满（零拉伸），仅裁剪上下边缘纯装饰留白，保证 17%~84% 交互区完整可见
      w = vw;
      h = w / STAGE.aspect;
      var maxAllowedH = vh * 1.28;
      if (h > maxAllowedH) {
        h = maxAllowedH;
        w = h * STAGE.aspect;
      }
    } else {
      h = vh;
      w = h * STAGE.aspect;
      if (w > vw) {
        w = vw;
        h = w / STAGE.aspect;
      }
    }
    el.style.width = Math.floor(w) + 'px';
    el.style.height = Math.floor(h) + 'px';
    el.style.flexShrink = '0';
    el.style.containerType = 'inline-size';
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + ROOT_ID + ' {',
      '  position: fixed; inset: 0; z-index: 9800;',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  background: rgba(20, 24, 18, 0.78); backdrop-filter: blur(4px);',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "MingKeWanSong", "明刻婉宋", "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", serif;',
      '  animation: mgDexFadeIn 0.2s ease-out;',
      '}',
      '@keyframes mgDexFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.mg-dex-stage {',
      '  position: relative; overflow: hidden;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.56);',
      '}',
      /* 左上通用返回图标（固定在视口左上安全区，舞台等比放大时永不被裁切） */
      '.mg-dex-back-btn {',
      '  position: fixed; left: 12px; top: max(12px, env(safe-area-inset-top)); z-index: 9830;',
      '  width: 34px; height: 34px; padding: 0; border: none; background: transparent;',
      '  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;',
      '  filter: drop-shadow(0 2px 5px rgba(24, 28, 20, 0.42));',
      '  transition: transform 0.14s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.mg-dex-back-btn:active { transform: scale(0.91); }',
      '.mg-dex-back-btn img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }',
      /* 右上菌种大类下拉胶囊（严丝合缝覆盖底图胶囊） */
      '.mg-dex-sp-trigger {',
      '  position: absolute; left: 66.8%; top: 17.1%; width: 32.8%; height: 3.15%; z-index: 65;',
      '  border: none; background: transparent; padding: 0 8% 0 22%; box-sizing: border-box;',
      '  display: flex; align-items: center; justify-content: center; cursor: pointer;',
      '  color: #4D3824; font-size: clamp(11px, 3.6cqw, 16px); font-weight: 800;',
      '  letter-spacing: 1.2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '  font-family: inherit; -webkit-tap-highlight-color: transparent;',
      '}',
      '.mg-dex-sp-trigger:active { opacity: 0.78; }',
      /* 15 大菌种宣纸下拉菜单 */
      '.mg-dex-dropdown {',
      '  position: absolute; right: 2.2%; top: 20.6%; width: 46%; max-height: 46%; z-index: 80;',
      '  padding: 6px; box-sizing: border-box; border-radius: 12px;',
      '  background: rgba(250, 244, 230, 0.97); border: 1.5px solid #B79C74;',
      '  box-shadow: 0 12px 28px rgba(42, 32, 18, 0.35);',
      '  overflow-y: auto; scrollbar-width: none;',
      '  display: none; flex-direction: column; gap: 4px;',
      '}',
      '.mg-dex-dropdown::-webkit-scrollbar { display: none; }',
      '.mg-dex-dropdown.open { display: flex; }',
      '.mg-dex-dd-item {',
      '  border: 1px solid transparent; border-radius: 8px; padding: 6px 9px;',
      '  background: rgba(235, 224, 200, 0.38); color: #4A3724; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: space-between; gap: 6px;',
      '  font-size: clamp(10.5px, 3.1cqw, 13.5px); font-weight: 700; font-family: inherit;',
      '  transition: background 0.14s ease;',
      '}',
      '.mg-dex-dd-item.is-active {',
      '  background: rgba(114, 146, 98, 0.22); border-color: #7A9B68; color: #2E4B24; font-weight: 900;',
      '}',
      '.mg-dex-dd-prog { font-size: clamp(9.5px, 2.6cqw, 11.5px); color: #7C6850; font-weight: 700; }',
      /* 纸页右上角极简定向诱饵印章 */
      '.mg-dex-lure-btn {',
      '  position: absolute; right: 8.4%; top: 23.4%; z-index: 55;',
      '  padding: 2px 9px; border-radius: 999px; cursor: pointer;',
      '  border: 1px solid rgba(118, 138, 92, 0.55);',
      '  background: rgba(236, 240, 222, 0.88); color: #3D562E;',
      '  font-size: clamp(8.5px, 2.4cqw, 11px); font-weight: 800; font-family: inherit;',
      '  white-space: nowrap; transition: transform 0.12s ease;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.mg-dex-lure-btn.is-active {',
      '  background: rgba(94, 126, 78, 0.9); border-color: #4D6C3E; color: #FFFDF7;',
      '}',
      '.mg-dex-lure-btn:active { transform: scale(0.94); }',
      /* 宣纸主内容区（3 组 × 3 格） */
      '.mg-dex-body {',
      '  position: absolute; left: 10.6%; top: 23.4%; width: 81.2%; height: 46.2%; z-index: 40;',
      '  display: grid; grid-template-rows: repeat(3, minmax(0, 1fr)); gap: 1.4%;',
      '  box-sizing: border-box; touch-action: pan-y;',
      '}',
      '.mg-dex-group {',
      '  min-height: 0; display: flex; flex-direction: column; justify-content: flex-start; gap: 3%;',
      '}',
      '.mg-dex-namebar {',
      '  align-self: flex-start; min-width: 48%; max-width: 64%;',
      '  height: 20%; min-height: 18px; padding: 0 12px 0 10px; box-sizing: border-box;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  display: inline-flex; align-items: center; gap: 6px;',
      '  color: #4D3B2A; font-size: clamp(10px, 3.1cqw, 14px); font-weight: 800;',
      '  letter-spacing: 0.6px; white-space: nowrap;',
      '}',
      '.mg-dex-rar {',
      '  font-size: clamp(8px, 2.2cqw, 10px); font-weight: 700; padding: 0 5px; border-radius: 999px;',
      '  background: rgba(132, 106, 76, 0.14); color: #7C6146;',
      '}',
      '.mg-dex-grid {',
      '  flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 3.2%; align-items: stretch;',
      '}',
      '.mg-dex-cell {',
      '  min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 2px;',
      '  cursor: pointer; -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.13s ease;',
      '}',
      '.mg-dex-cell:active { transform: scale(0.95); }',
      '.mg-dex-icon-box {',
      '  width: 100%; flex: 1; min-height: 0; max-height: 82%;',
      '  background-repeat: no-repeat; background-size: contain; background-position: center;',
      '  display: flex; align-items: center; justify-content: center; padding: 9% 12%; box-sizing: border-box;',
      '}',
      '.mg-dex-icon-box img {',
      '  max-width: 100%; max-height: 100%; object-fit: contain; display: block; pointer-events: none;',
      '  filter: drop-shadow(0 2px 3px rgba(58, 44, 28, 0.22));',
      '}',
      '.mg-dex-cell.is-locked .mg-dex-icon-box img {',
      '  filter: brightness(0.28) sepia(0.35) opacity(0.26);',
      '}',
      '.mg-dex-cell-label {',
      '  font-size: clamp(8.5px, 2.55cqw, 11.5px); font-weight: 700; color: #5C4936;',
      '  line-height: 1.15; text-align: center; white-space: nowrap;',
      '  overflow: hidden; text-overflow: ellipsis; max-width: 100%;',
      '}',
      '.mg-dex-cell.is-locked .mg-dex-cell-label { color: #8A7A68; font-weight: 600; }',
      /* 第 3 页生态补充卡 */
      '.mg-dex-eco-note {',
      '  grid-row: 2 / span 2; display: flex; flex-direction: column; justify-content: center; gap: 6px;',
      '  padding: 10px 14px; border-radius: 12px;',
      '  background: rgba(232, 222, 198, 0.34); border: 1px dashed rgba(154, 134, 102, 0.48);',
      '  color: #5C4A36; font-size: clamp(10px, 2.9cqw, 13px); line-height: 1.65;',
      '}',
      /* 右下底图「收起▲」透明热区 */
      '.mg-dex-collapse-hot {',
      '  position: absolute; left: 81.8%; top: 70.3%; width: 12.8%; height: 3.0%; z-index: 65;',
      '  border: none; background: transparent; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      /* 底部极简 3 枚分页点（无厚重底栏） */
      '.mg-dex-dots {',
      '  position: absolute; left: 50%; top: 76.6%; transform: translateX(-50%); z-index: 55;',
      '  display: inline-flex; align-items: center; gap: 9px;',
      '}',
      '.mg-dex-dot {',
      '  width: 8px; height: 8px; border-radius: 999px; border: none; padding: 0; cursor: pointer;',
      '  background: rgba(255, 250, 236, 0.56);',
      '  box-shadow: 0 1px 4px rgba(56, 44, 28, 0.28);',
      '  transition: width 0.2s ease, background 0.2s ease;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.mg-dex-dot.is-active { width: 20px; background: #FFFDF5; }',
      /* 底部「收集度：」右侧进度数字 */
      '.mg-dex-progress-val {',
      '  position: absolute; left: 79.4%; top: 81.1%; z-index: 55; pointer-events: none;',
      '  color: #4D3B28; font-size: clamp(11px, 3.4cqw, 15.5px); font-weight: 800;',
      '  letter-spacing: 0.5px; white-space: nowrap;',
      '}',
      /* 菌子简介浮层（背板采用 图标栏.png，色彩基调与菌子图鉴完全一致） */
      '.mg-dex-info-backdrop {',
      '  position: fixed; inset: 0; z-index: 9860;',
      '  background: rgba(34, 28, 20, 0.44); backdrop-filter: blur(2.5px);',
      '  display: flex !important; visibility: visible !important;',
      '  align-items: center; justify-content: center;',
      '  animation: mgDexFadeIn 0.18s ease-out;',
      '}',
      '.mg-dex-info-card {',
      '  width: min(86vw, 356px); aspect-ratio: 1200 / 1046;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  padding: 28px 34px 24px; box-sizing: border-box;',
      '  display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 8px;',
      '  filter: drop-shadow(0 16px 32px rgba(34, 26, 16, 0.42));',
      '  animation: mgDexCardPop 0.22s cubic-bezier(0.22, 1.25, 0.36, 1);',
      '}',
      '@keyframes mgDexCardPop { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: scale(1); } }',
      '.mg-dex-info-head {',
      '  display: flex; flex-direction: column; align-items: center; gap: 4px; flex-shrink: 0;',
      '}',
      '.mg-dex-info-thumb {',
      '  width: 58px; height: 58px; object-fit: contain; display: block;',
      '  filter: drop-shadow(0 3px 6px rgba(58, 44, 28, 0.24));',
      '}',
      '.mg-dex-info-thumb.is-locked { filter: brightness(0.28) sepia(0.35) opacity(0.32); }',
      '.mg-dex-info-title {',
      '  font-size: 16px; font-weight: 900; color: #4A3724; letter-spacing: 1px; text-align: center;',
      '}',
      '.mg-dex-info-sub {',
      '  font-size: 11px; font-weight: 700; color: #8A745A; letter-spacing: 0.5px;',
      '}',
      '.mg-dex-info-divider {',
      '  width: 78%; height: 1px; flex-shrink: 0;',
      '  background: linear-gradient(90deg, transparent, rgba(146, 122, 92, 0.45), transparent);',
      '}',
      '.mg-dex-info-text {',
      '  flex: 1; min-height: 0; width: 100%; overflow-y: auto; scrollbar-width: none;',
      '  color: #5A4734; font-size: 13px; font-weight: 600; line-height: 1.72;',
      '  text-align: justify; padding: 2px 4px; box-sizing: border-box;',
      '}',
      '.mg-dex-info-text::-webkit-scrollbar { display: none; }',
      '.mg-dex-info-tip {',
      '  font-size: 10.5px; color: #96826A; font-weight: 600; letter-spacing: 0.8px; flex-shrink: 0;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function openInfoCard(info) {
    if (!info) return;
    document.querySelectorAll('.mg-dex-info-backdrop').forEach(function (n) { n.remove(); });
    if (_ctx && _ctx.onClickSfx) _ctx.onClickSfx();

    var backdrop = document.createElement('div');
    backdrop.className = 'mg-dex-info-backdrop';
    backdrop.innerHTML =
      '<div class="mg-dex-info-card" style="background-image:url(\'' + ASSETS.iconBox + '\');">' +
        '<div class="mg-dex-info-head">' +
          '<img class="mg-dex-info-thumb' + (info.unlocked ? '' : ' is-locked') + '" src="' + info.imgSrc + '" alt="" />' +
          '<div class="mg-dex-info-title">' + info.title + '</div>' +
          '<div class="mg-dex-info-sub">' + info.subtitle + '</div>' +
        '</div>' +
        '<div class="mg-dex-info-divider"></div>' +
        '<div class="mg-dex-info-text">' + info.lore + '</div>' +
        '<div class="mg-dex-info-tip">轻触任意处关闭</div>' +
      '</div>';

    backdrop.addEventListener('click', function () {
      backdrop.remove();
    });
    document.body.appendChild(backdrop);
  }

  function renderContent() {
    if (!_isOpen || !_stageEl || !_ctx) return;
    var manifest = _ctx.manifest;
    var state = _ctx.getState ? _ctx.getState() : null;
    if (!manifest || !state) return;

    var unlockedFiles = Array.isArray(state.unlockedFiles) ? state.unlockedFiles : [];
    var activeSpId = _ctx.getActiveSpeciesId ? _ctx.getActiveSpeciesId() : manifest.species[0].id;
    var sp = manifest.species.find(function (x) { return x.id === activeSpId; }) || manifest.species[0];
    var spGot = _ctx.countSpeciesUnlocked ? _ctx.countSpeciesUnlocked(sp) : 0;
    var rarityLabels = _ctx.rarityLabels || { common: '寻常', rare: '珍稀', epic: '罕见', mythic: '绝世' };

    // 1. 顶部菌种大类按钮文字 & 15 菌种下拉列表
    var triggerEl = _stageEl.querySelector('.mg-dex-sp-trigger');
    if (triggerEl) triggerEl.textContent = sp.name;

    var ddEl = _stageEl.querySelector('.mg-dex-dropdown');
    if (ddEl) {
      ddEl.classList.toggle('open', _dropdownOpen);
      ddEl.innerHTML = manifest.species.map(function (item) {
        var got = _ctx.countSpeciesUnlocked ? _ctx.countSpeciesUnlocked(item) : 0;
        var activeCls = item.id === sp.id ? ' is-active' : '';
        return (
          '<button type="button" class="mg-dex-dd-item' + activeCls + '" data-sp-id="' + item.id + '">' +
            '<span>' + item.name + '</span>' +
            '<span class="mg-dex-dd-prog">' + got + '/19</span>' +
          '</button>'
        );
      }).join('');
      ddEl.querySelectorAll('.mg-dex-dd-item').forEach(function (btn) {
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          _dropdownOpen = false;
          _pageIndex = 0;
          if (_ctx.onSelectSpecies) _ctx.onSelectSpecies(btn.dataset.spId);
          renderContent();
        });
      });
    }

    // 2. 右上角营养液定向滴灌按钮
    var lureBtn = _stageEl.querySelector('.mg-dex-lure-btn');
    if (lureBtn) {
      var isLureActive = state.activeLure && state.activeLure.speciesId === sp.id;
      var activePct = isLureActive ? Math.round(((typeof state.activeLure.rate === 'number') ? state.activeLure.rate : 0.8) * 100) : 0;
      lureBtn.classList.toggle('is-active', !!isLureActive);
      lureBtn.textContent = isLureActive
        ? ('营养液' + activePct + '%(' + state.activeLure.remaining + ')')
        : '使用营养液';
    }

    // 3. 宣纸 3 页主体内容
    var bodyEl = _stageEl.querySelector('.mg-dex-body');
    if (bodyEl) {
      if (_pageIndex === 0 || _pageIndex === 1) {
        var sliceStart = _pageIndex * 3;
        var pageVariants = sp.variants.slice(sliceStart, sliceStart + 3);
        bodyEl.innerHTML = pageVariants.map(function (v) {
          var stages = [
            { tag: '一阶小型', file: v.files.s },
            { tag: '二阶中型', file: v.files.m },
            { tag: '三阶菌王', file: v.files.l }
          ];
          var cellsHtml = stages.map(function (st, stIdx) {
            var ok = unlockedFiles.indexOf(st.file) >= 0;
            var cleanName = st.file.replace(/\.png$/, '');
            var imgSrc = _ctx.getAssetUrl ? _ctx.getAssetUrl(st.file) : st.file;
            return (
              '<div class="mg-dex-cell ' + (ok ? 'is-unlocked' : 'is-locked') + '" ' +
                'data-sp-name="' + sp.name + '" data-v-name="' + v.name + '" data-st-idx="' + stIdx + '" ' +
                'data-title="' + (ok ? cleanName : (v.name + '系 ' + sp.name)) + '" ' +
                'data-sub="' + st.tag + ' · ' + (ok ? '已收录' : '未收录') + '" ' +
                'data-img="' + imgSrc + '" data-ok="' + (ok ? '1' : '0') + '">' +
                '<div class="mg-dex-icon-box" style="background-image:url(\'' + ASSETS.iconBox + '\');">' +
                  '<img src="' + imgSrc + '" loading="lazy" alt="' + (ok ? cleanName : '未知') + '" />' +
                '</div>' +
                '<div class="mg-dex-cell-label">' + (ok ? cleanName : (st.tag + ' 未知')) + '</div>' +
              '</div>'
            );
          }).join('');

          return (
            '<div class="mg-dex-group">' +
              '<div class="mg-dex-namebar" style="background-image:url(\'' + ASSETS.nameBar + '\');">' +
                '<span>' + v.name + '系 ' + sp.name + '</span>' +
                '<span class="mg-dex-rar">' + (rarityLabels[v.rarity] || '') + '</span>' +
              '</div>' +
              '<div class="mg-dex-grid">' + cellsHtml + '</div>' +
            '</div>'
          );
        }).join('');
      } else {
        // 第 3 页：特殊生态记录（未能长大 + 初始幼菌）与生态偏好摘要
        var stuntedOk = unlockedFiles.indexOf(sp.stuntedFile) >= 0;
        var stuntedName = sp.stuntedFile.replace(/\.png$/, '');
        var sproutOk = unlockedFiles.indexOf(manifest.sproutFile) >= 0;
        var biomeName = sp.biome === 'moss' ? '青苔森庭偏好' : '金秋枫庭偏好';
        var stuntedUrl = _ctx.getAssetUrl ? _ctx.getAssetUrl(sp.stuntedFile) : sp.stuntedFile;
        var sproutUrl = _ctx.getAssetUrl ? _ctx.getAssetUrl(manifest.sproutFile) : manifest.sproutFile;

        bodyEl.innerHTML =
          '<div class="mg-dex-group">' +
            '<div class="mg-dex-namebar" style="background-image:url(\'' + ASSETS.nameBar + '\');">' +
              '<span>特殊生态记录</span>' +
              '<span class="mg-dex-rar">彩蛋</span>' +
            '</div>' +
            '<div class="mg-dex-grid">' +
              '<div class="mg-dex-cell ' + (stuntedOk ? 'is-unlocked' : 'is-locked') + '" ' +
                'data-sp-name="' + sp.name + '" data-special="stunted" ' +
                'data-title="' + (stuntedOk ? stuntedName : ('未能长大的' + sp.name)) + '" ' +
                'data-sub="特殊生态 · ' + (stuntedOk ? '已收录' : '未收录') + '" ' +
                'data-img="' + stuntedUrl + '" data-ok="' + (stuntedOk ? '1' : '0') + '">' +
                '<div class="mg-dex-icon-box" style="background-image:url(\'' + ASSETS.iconBox + '\');">' +
                  '<img src="' + stuntedUrl + '" loading="lazy" alt="' + (stuntedOk ? stuntedName : '未知') + '" />' +
                '</div>' +
                '<div class="mg-dex-cell-label">' + (stuntedOk ? stuntedName : '未能长大 未知') + '</div>' +
              '</div>' +
              '<div class="mg-dex-cell ' + (sproutOk ? 'is-unlocked' : 'is-locked') + '" ' +
                'data-sp-name="' + sp.name + '" data-special="sprout" ' +
                'data-title="初始幼菌" data-sub="全菌种共源 · ' + (sproutOk ? '已收录' : '未收录') + '" ' +
                'data-img="' + sproutUrl + '" data-ok="' + (sproutOk ? '1' : '0') + '">' +
                '<div class="mg-dex-icon-box" style="background-image:url(\'' + ASSETS.iconBox + '\');">' +
                  '<img src="' + sproutUrl + '" loading="lazy" alt="初始幼菌" />' +
                '</div>' +
                '<div class="mg-dex-cell-label">初始幼菌</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="mg-dex-eco-note">' +
            '<div><b>当前菌种：</b>' + sp.name + '（已收录 ' + spGot + ' / 19）</div>' +
            '<div><b>生态归属：</b>' + biomeName + '</div>' +
            '<div><b>图鉴说明：</b>每类菌种共含 6 种花色 × 3 阶形态及 1 种特殊生态彩蛋，左右滑动或轻点下方圆点即可翻页。</div>' +
          '</div>';
      }
      bodyEl.querySelectorAll('.mg-dex-cell').forEach(function (cell) {
        cell.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var d = cell.dataset;
          var lore = resolveMushroomLore(d.spName, d.vName, d.stIdx, d.special);
          openInfoCard({
            title: d.title || d.spName || '菌子',
            subtitle: d.sub || '',
            imgSrc: d.img || '',
            unlocked: d.ok === '1',
            lore: lore
          });
        });
      });
    }

    // 4. 底部 3 枚分页圆点
    _stageEl.querySelectorAll('.mg-dex-dot').forEach(function (dot, idx) {
      dot.classList.toggle('is-active', idx === _pageIndex);
    });

    // 5. 底部「收集度：」右侧总进度
    var progEl = _stageEl.querySelector('.mg-dex-progress-val');
    if (progEl) {
      progEl.textContent = unlockedFiles.length + ' / ' + manifest.totalAssets;
    }
  }

  function bindSwipePagination(bodyEl) {
    var startX = 0;
    var startY = 0;
    var tracking = false;

    bodyEl.addEventListener('pointerdown', function (ev) {
      tracking = true;
      startX = ev.clientX;
      startY = ev.clientY;
    });
    bodyEl.addEventListener('pointerup', function (ev) {
      if (!tracking) return;
      tracking = false;
      var dx = ev.clientX - startX;
      var dy = ev.clientY - startY;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0 && _pageIndex < 2) {
          _pageIndex += 1;
          if (_ctx && _ctx.onClickSfx) _ctx.onClickSfx();
          renderContent();
        } else if (dx > 0 && _pageIndex > 0) {
          _pageIndex -= 1;
          if (_ctx && _ctx.onClickSfx) _ctx.onClickSfx();
          renderContent();
        }
      }
    });
    bodyEl.addEventListener('pointercancel', function () { tracking = false; });
  }

  function open(context) {
    if (!context || !context.manifest) return;
    if (_isOpen) {
      _ctx = context;
      renderContent();
      return;
    }
    ensureStyles();
    _ctx = context;
    _isOpen = true;
    _pageIndex = 0;
    _dropdownOpen = false;

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.addEventListener('click', function (ev) {
      if (ev.target === root) close();
    });

    var stage = document.createElement('div');
    stage.className = 'mg-dex-stage';
    stage.style.backgroundImage = 'url("' + ASSETS.bg + '")';
    applyStageGeometry(stage);

    stage.innerHTML =
      '<button type="button" class="mg-dex-back-btn" aria-label="返回"><img src="' + ASSETS.backBtn + '" alt="返回" /></button>' +
      '<button type="button" class="mg-dex-sp-trigger" aria-label="切换菌种大类"></button>' +
      '<div class="mg-dex-dropdown"></div>' +
      '<button type="button" class="mg-dex-lure-btn"></button>' +
      '<div class="mg-dex-body"></div>' +
      '<button type="button" class="mg-dex-collapse-hot" aria-label="收起图鉴"></button>' +
      '<div class="mg-dex-dots">' +
        '<button type="button" class="mg-dex-dot is-active" data-page="0" aria-label="第1页"></button>' +
        '<button type="button" class="mg-dex-dot" data-page="1" aria-label="第2页"></button>' +
        '<button type="button" class="mg-dex-dot" data-page="2" aria-label="第3页"></button>' +
      '</div>' +
      '<div class="mg-dex-progress-val">0 / 286</div>';

    stage.addEventListener('click', function () {
      if (_dropdownOpen) {
        _dropdownOpen = false;
        var dd = stage.querySelector('.mg-dex-dropdown');
        if (dd) dd.classList.remove('open');
      }
    });

    stage.querySelector('.mg-dex-back-btn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      close();
    });
    stage.querySelector('.mg-dex-collapse-hot').addEventListener('click', function (ev) {
      ev.stopPropagation();
      close();
    });
    stage.querySelector('.mg-dex-sp-trigger').addEventListener('click', function (ev) {
      ev.stopPropagation();
      _dropdownOpen = !_dropdownOpen;
      if (_ctx && _ctx.onClickSfx) _ctx.onClickSfx();
      renderContent();
    });
    stage.querySelector('.mg-dex-lure-btn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (_ctx && _ctx.onActivateLure && _ctx.getActiveSpeciesId) {
        _ctx.onActivateLure(_ctx.getActiveSpeciesId());
      }
    });
    stage.querySelectorAll('.mg-dex-dot').forEach(function (dot) {
      dot.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var p = Number(dot.dataset.page);
        if (Number.isFinite(p) && p !== _pageIndex) {
          _pageIndex = p;
          if (_ctx && _ctx.onClickSfx) _ctx.onClickSfx();
          renderContent();
        }
      });
    });

    bindSwipePagination(stage.querySelector('.mg-dex-body'));

    root.appendChild(stage);
    document.body.appendChild(root);
    _rootEl = root;
    _stageEl = stage;

    _resizeHandler = function () { applyStageGeometry(_stageEl); };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') {
        if (_dropdownOpen) {
          _dropdownOpen = false;
          renderContent();
        } else {
          close();
        }
      }
    };
    global.addEventListener('keydown', _keyHandler);

    renderContent();
  }

  function refresh(context) {
    if (context) _ctx = context;
    if (_isOpen) renderContent();
  }

  function close() {
    if (!_isOpen) return;
    _isOpen = false;
    _dropdownOpen = false;
    if (_resizeHandler) { global.removeEventListener('resize', _resizeHandler); _resizeHandler = null; }
    if (_keyHandler) { global.removeEventListener('keydown', _keyHandler); _keyHandler = null; }
    document.querySelectorAll('.mg-dex-info-backdrop').forEach(function (n) { n.remove(); });
    if (_rootEl && _rootEl.parentNode) _rootEl.remove();
    _rootEl = null;
    _stageEl = null;
    if (_ctx && typeof _ctx.onClose === 'function') _ctx.onClose();
  }

  var API = {
    version: '1.0.0',
    open: open,
    refresh: refresh,
    close: close,
    resolveMushroomLore: resolveMushroomLore,
    isOpen: function () { return _isOpen; }
  };

  global.MushroomDexUIEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

