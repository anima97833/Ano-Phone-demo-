/**
 * Milvus/forum_creative_prompt_engine.js
 * 论坛「超话圈」与「路人信箱」活人新鲜事发散与随机题材抽签引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎，Milvus/app.min.js 仅做 2 处极薄调用（绝不膨胀主包）；全程 0 Emoji
 * 2. 超话圈：18 类烟火活人新鲜事题材池，每轮真随机抽取 5 个不重复视角，明确授权围绕角色六维癖好与世界书合理脑补偶遇/乌龙/现场目击
 * 3. 路人信箱：彻底废除固定 5 方向，建立 20 类高活人感私信原型池，每轮真随机抽取 5 种鲜活来信，增强反差感与生活气息
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.ForumCreativePromptEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var VERSION = "1.0.0";

  // 18 类超话圈「活人新鲜事 / 市井目击 / 合理发散」题材池
  var SUPERTOPIC_SEEDS = [
    { id: "tavern_sighting", tag: "酒肆茶楼目击", hint: "酒楼伙计、茶客或路人亲眼撞见 TA 在酒肆/茶楼的离谱或名场面（如贪杯醉倒门口被巡夜衙役请走、喝高兴了替邻桌买单、挑剔茶叶把掌柜问懵等，紧扣角色癖好合理编造）" },
    { id: "street_mishap", tag: "街头乌龙社死", hint: "路人在集市/巷口撞见 TA 发生的小乌龙或反差社死瞬间（如走神撞柱、认错人、被小贩追着推销、顺手帮人反被误会等，有具体时间地点细节）" },
    { id: "lost_found", tag: "失物招领悬赏", hint: "客栈小二、车夫或路人发帖寻找失主：捡到 TA 落下的随身小物/扇子/玉佩/酒壶/手写字条，附带对其上奇葩细节的吐槽" },
    { id: "vendor_rant", tag: "摊主掌柜吐槽", hint: "东市摊贩、当铺掌柜、书肆老板或跑腿小哥实名吐槽今天招待 TA 的奇葩经历（砍价、赊账、出手阔绰、挑剔讲究等贴合性格的烟火细节）" },
    { id: "patrol_watch", tag: "巡夜衙役目击", hint: "巡街兵卒、更夫或驿卒发帖八卦昨晚/今晨执勤时撞见 TA 的奇事（深夜独行、翻墙捷径、醉酒闹笑话、顺手替官差解围等）" },
    { id: "secret_kindness", tag: "反差暗中善举", hint: "偶遇 TA 嘴硬心软或私下反差的一面（如高冷人物半夜蹲巷口喂流浪猫、顺手替老妪扶起菜筐又迅速装作若无其事离开等）" },
    { id: "neighbor_gossip", tag: "街坊邻里闲话", hint: "住在附近或常路过 TA 府邸/驻地的街坊发帖聊聊近日动静（半夜飘出的奇异香味、院里传出的琴声/吵架声/练武声、门前排队的访客等）" },
    { id: "wild_rumor", tag: "离谱传闻辟谣", hint: "坊间突然传开一条关于 TA 的离谱谣言（结合世界书势力或角色传闻），发帖人半信半疑求证，评论区有人现身辟谣或越传越离谱" },
    { id: "money_scene", tag: "银钱砍价名场面", hint: "围绕钱财观、消费习惯或俸禄状况编造的新鲜事（一掷千金买无用小玩意、为一两文铜钱据理力争、被同僚借钱找借口开溜等）" },
    { id: "pet_mount", tag: "坐骑萌宠闯祸", hint: "TA 的坐骑、信鸽、猫狗或偶遇的小动物闹出笑话（战马偷啃路边菜摊、信鸽飞错屋檐、路边小狗死跟着 TA 不放等）" },
    { id: "colleague_leak", tag: "同僚小厮匿爆", hint: "同僚、下属或打杂小厮开小号匿名爆料 TA 办公/议事/私下里的真实怪癖或突发趣事（绝非泛泛而谈，要有具体某件刚发生的小事）" },
    { id: "mistaken_id", tag: "微服被误认", hint: "TA 便装出行时被不识货的路人误认成算命的、落魄书生、跑腿伙计或戏班角儿，由此引发一段啼笑皆非的对话" },
    { id: "night_encounter", tag: "雨夜/深夜奇遇", hint: "雨天共躲一处屋檐、深夜夜市同吃一碗面、桥头偶遇赏月等自带电影感与氛围感的偶遇帖" },
    { id: "food_habit", tag: "饮食奇癖曝光", hint: "食客或厨娘爆料 TA 极其独特的吃喝习惯（爱吃某道怪菜、绝不碰某样配料、吃辣/吃甜的真实反应等）" },
    { id: "rivalry_clash", tag: "冤家狭路相逢", hint: "路人围观 TA 与世界书中的对家/熟人/同僚在公共场合狭路相逢、明枪暗箭或幼稚互呛的吃瓜直播贴" },
    { id: "craft_skill", tag: "意外才艺露一手", hint: "路人偶然撞见 TA 展露意料之外的生活技能或手艺（下厨翻车/惊艳、修物件、写对联、投壶赢走摊主全部奖品等）" },
    { id: "microscope_fan", tag: "显微镜细节党", hint: "细心路人或粉丝从 TA 最近露面的衣着配饰、神情小动作或口头禅里扒出耐人寻味的新鲜细节并展开脑洞分析" },
    { id: "abstract_meme", tag: "乐子人抽象整活", hint: "用接地气的网感段子、热梗或打油诗调侃 TA 近期刚发生的某件具体新鲜事，引发评论区接龙爆笑" }
  ];

  // 20 类路人信箱「烟火活人 / 意外惊喜」私信原型池（彻底打破固定 5 方向）
  var DM_ARCHETYPES = [
    { id: "tab_collector", label: "催账掌柜", hint: "酒楼/茶肆/书坊/当铺掌柜发来私信：客气又崩溃地催结昨晚或前几日签单记账的酒钱/茶钱/赔损费" },
    { id: "lost_item_yamen", label: "失物招领", hint: "巡夜衙役、驿卒或客栈小二发信：喊 TA 赶紧来领昨晚醉酒/匆忙落下的随身物件（酒坛、折扇、外袍、佩玉等）" },
    { id: "wrong_recipient", label: "发错人了", hint: "一个社死路人把原本发给相亲对象、亲妈买菜清单或吐槽上司的私信错发给了正主，发完才惊恐撤回不及连声求饶" },
    { id: "scam_backfire", label: "诈骗撞枪", hint: "不长眼的江湖骗子/微商推销员撞到枪口上：给大佬推销祖传生发秘方、稳赚不赔钱庄集资或冒充官府发假公文" },
    { id: "neighbor_complaint", label: "街坊投诉", hint: "巷口邻居或菜摊老板发来吐槽：投诉 TA 的猫狗/坐骑/手下小厮又在门口闯了小祸，语气接地气又带点敬畏" },
    { id: "grateful_passerby", label: "萍水致谢", hint: "曾被 TA 顺手解围（拦惊马、付了药钱、赶走地痞等）的小摊贩或寒门书生发来真挚道谢，想送两斤自家晒的干果/腊肉" },
    { id: "subordinate_slack", label: "小厮匿报", hint: "手下小兵/书童/幕僚开小号偷偷私信：匿名吐槽同僚、试探能不能请半天假、或者汇报一件鸡毛蒜皮却好笑的军中/府中趣事" },
    { id: "incident_witness", label: "乌龙当事", hint: "刚和 TA 在酒楼/集市/街头发生某桩合理脑补乌龙新鲜事的当事人找上门来（如被误撞打翻糖葫芦、昨晚一起拼桌喝断片的酒友）" },
    { id: "weird_help", label: "奇葩求助", hint: "路人病急乱投医发来离谱生活求助（如吵架怎么回怼、给对象挑礼物、算命问姻缘、怎么挑不苦的瓜），把大佬当万能树洞" },
    { id: "old_acquaintance", label: "故人借钱", hint: "八百年不联系的远房表亲或昔日同窗突然套近乎，铺垫三行寒暄最后图穷匕见想借五百五铢钱或托关系走后门" },
    { id: "rival_taunt", label: "对家碰瓷", hint: "世界书相关对家或酸鸡小号半夜睡不着发来阴阳怪气的挑衅或翻旧账小作文，气急败坏又带点滑稽" },
    { id: "passionate_fan", label: "直球迷妹", hint: "真情实感又带点沙雕的粉丝/仰慕者发来土味情话、手绘抽象画像或激动汇报今天在街上远远看见 TA 的心跳实录" },
    { id: "rumor_check", label: "吃瓜求证", hint: "八卦话痨路人发私信小心翼翼向正主本人求证坊间刚传开的离谱谣言（如“大人您真把某酒楼喝倒闭了吗？”）" },
    { id: "secret_tip", label: "神秘风声", hint: "语焉不详、自带故事感的匿名线人或神秘过客递来一句半真半假的暗语提醒或世界书相关风声" },
    { id: "matchmaker", label: "热心说媒", hint: "热心媒婆或自来熟大婶发私信热情推荐门当户对的相亲人选，把对方夸得天花乱坠，完全没察觉正主的气场" },
    { id: "chef_feedback", label: "食肆回访", hint: "常去那家面馆/点心铺的老板发私信问新研发的奇葩口味（如香菜冰酪、加倍辣面）合不合口味，顺便求个好评" },
    { id: "colleague_dump", label: "同僚甩锅", hint: "同僚或合作方发来欲言又止的甩锅/求救私信（折子写错了、经费超支了、约好喝酒要放鸽子），卑微求罩" },
    { id: "fortune_teller", label: "江湖神算", hint: "摆摊算命先生发来危言耸听的免费试算：“观君印堂微动，三日内必破小财，转账十铢解厄”，话术荒诞好笑" },
    { id: "courier_notice", label: "驿站派件", hint: "太疾驰/驿站跑腿小哥发信：“您的包裹/活物已放门房，那玩意儿一直在盒子里面哼哼叫，麻烦您早点签收！”" },
    { id: "midnight_emo", label: "深夜树洞", hint: "失眠路人把 TA 的私信箱当成无人树洞，碎碎念倾诉今晚加完班/考砸了/失恋了的丧气话，以为大佬绝对不会看" }
  ];

  function pickRandomUnique(pool, count) {
    var copy = pool.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy.slice(0, Math.min(count, copy.length));
  }

  function buildSuperTopicPrompt(opts) {
    var dossier = opts.dossier || {};
    var mode = opts.mode || "mixed";
    var existingTitlesText = opts.existingTitlesText || "暂无";
    var pickedSeeds = pickRandomUnique(SUPERTOPIC_SEEDS, 5);

    var windDesc =
      mode === "praise"
        ? "【全员吹爆】大家整体对 TA 充满喜爱与滤镜，即便撞见 TA 的小乌龙或烟火日常也会被夸成可爱/有担当/细节拉满。"
        : mode === "meme"
          ? "【吃瓜玩梗】超话里满是乐子人、抽象网友和段子手，把围绕 TA 发生的新鲜事、口癖与性格反差聊成爆笑名场面。"
          : "【真实杂谈（含吐槽）】还原最鲜活的市井与微博超话生态：有现场目击新鲜事、摊主街坊实名吐槽、显微镜细节党，也有 1-2 个带点质疑或护主反驳的争论帖，活人感拉满。";

    var seedLines = pickedSeeds.map(function (s, idx) {
      return (idx + 1) + ". 【" + s.tag + "】" + s.hint;
    }).join("\n");

    return [
      "你正在模拟一个微博式【#" + (dossier.charName || "名士") + "超话#】的真实活人吃瓜与市井生态。请生成 5 条画风各异、鲜活有画面感的超话帖子。",
      "",
      "【角色公开档案（含六维性格、习惯与关系）】",
      dossier.profileText || "暂无",
      "",
      "【当前世界观背景（来自用户已开启的世界书）】",
      dossier.worldBookContext || "暂无",
      "",
      "【该角色在论坛各光晕球的公开足迹】",
      dossier.footprintText || "暂无",
      "",
      "【本轮超话风向】",
      windDesc,
      "",
      "【核心创作铁律 —— 拒绝一板一眼复读人设！】",
      "1. 严禁把帖子写成“人设说明书复读机”（不要翻来覆去只夸/只念 MBTI、星座或简介里的原话）。",
      "2. 鼓励并要求你围绕角色的六维性格、生活癖好、弱点反差与世界书地理/势力，大胆合理发散并编造 3~4 件有具体时间、地点、动作细节的“可能发生的新鲜事 / 现场目击 / 离谱乌龙”（例如：爱喝酒的人醉倒在某酒楼外被巡夜衙役请走；爱钱的人在东市为两文钱跟菜贩讨价还价半个时辰；高冷的人半夜蹲巷口喂流浪猫）。",
      "3. 每条帖子必须有强烈“活人亲历感”与口语网感，评论区要像真网友在插科打诨、接梗、补充现场细节或护主互怼。",
      "",
      "【本轮随机抽取的 5 个发散题材视角（请分别对应生成 5 篇，互不撞梗）】",
      seedLines,
      "",
      "【已存在的历史帖子标题（严禁重复相同事件、相同梗或相似标题！）】",
      existingTitlesText,
      "",
      "【输出要求（必须严格输出纯 JSON 对象，不要包含任何多余解释或 markdown 标记）】",
      "{",
      '  "impressions": [',
      '    { "label": "路人对TA最鲜活的4~8字专属印象标签", "value": 46 },',
      '    { "label": "第二个专属印象标签（4~8字）", "value": 32 },',
      '    { "label": "第三个专属印象标签（4~8字）", "value": 22 }',
      "  ],",
      '  "posts": [',
      "    {",
      '      "authorName": "接地气的活人网名或市井昵称",',
      '      "personaTag": "贴合本帖视角的2~6字活人身份标签（如：醉仙楼小二、巡夜衙役、目击路人、东市菜贩、隔壁掌柜、考据党等，不要千篇一律）",',
      '      "title": "有画面感、吸引点开的帖子标题（12~26字）",',
      '      "content": "极度口语化、有具体场景/细节/笑点的活人正文（75~150字）",',
      '      "date": "刚刚 | 8分钟前 | 1小时前 | 今天 20:14",',
      '      "likes": 88,',
      '      "seedComments": [',
      '        { "author": "评论路人A", "content": "接地气的神评回复或现场补充（20~50字）" },',
      '        { "author": "评论路人B", "content": "接梗、反驳或楼中楼吐槽（20~50字）" },',
      '        { "author": "评论路人C", "content": "结合角色癖好/世界书的吃瓜爆料（20~50字）" },',
      '        { "author": "评论路人D", "content": "护主或围观爆笑回复（15~45字）" }',
      "      ]",
      "    }",
      "  ]",
      "}",
      "注意：impressions 3项的 value 之和尽量接近 100；posts 数组长度固定为 5。"
    ].join("\n");
  }

  function buildPasserbyDmPrompt(opts) {
    var dossier = opts.dossier || {};
    var existingDmSummary = opts.existingDmSummary || "暂无";
    var pickedTypes = pickRandomUnique(DM_ARCHETYPES, 5);

    var typeLines = pickedTypes.map(function (t, idx) {
      return (idx + 1) + ". 【" + t.label + "】" + t.hint;
    }).join("\n");

    return [
      "你正在模拟【" + (dossier.charName || "名士") + "】的未读私信收件箱（上帝视角偷窥各路烟火活人给 TA 发的私信），并同时附带【" + (dossier.charName || "名士") + "】本人看到每封信后的真实反应。",
      "",
      "【角色完整人设与灵魂准则（正主反应必须 100% 遵循其说话口吻、六维性格、癖好与系统提示词）】",
      dossier.fullProfileText || dossier.profileText || "暂无",
      "",
      "【当前开启的世界书背景】",
      dossier.worldBookContext || "暂无",
      "",
      "【该角色在论坛各光晕球的公开足迹】",
      dossier.footprintText || "暂无",
      "",
      "【已存在的历史私信（严禁重复相同内容、发信人名字或相似梗！）】",
      existingDmSummary,
      "",
      "【活人感与合理发散准则】",
      "1. 彻底告别刻板的“饭圈彩虹屁/黑粉/谜语人”流水线！请围绕角色六维性格、生活癖好与世界书背景，大胆合理脑补 TA 生活中可能真实招惹来的烟火私信与突发新鲜事当事方。",
      "2. 私信文字要极度口语化、有真实生活气息、具体物件/金额/地点细节，读起来让人忍俊不禁或拍案叫绝。",
      "3. 正主处理动作（actionTag）、回复（replyText）与内心 OS（innerThought）要精准踩中人设反差。",
      "",
      "【本轮随机抽取的 5 种私信来路（请严格按以下 5 个截然不同的方向各写 1 封，共 5 封）】",
      typeLines,
      "",
      "【必须严格输出纯 JSON 数组，不要包含任何多余解释或 markdown 标记】",
      "[",
      "  {",
      '    "senderName": "接地气的发信人网名、店铺名或称呼",',
      '    "senderType": "贴合本封私信的4字活人标签（可直接用上方括号里的标签或更贴切的4字词）",',
      '    "time": "刚刚 | 12分钟前 | 2小时前 | 昨天 23:41",',
      '    "content": "极富活人感与具体细节的私信正文（45~120字）",',
      '    "charHandling": {',
      '      "actionTag": "贴合人设的4字处理动作（如：已读不回 / 反手拉黑 / 毒舌回怼 / 顺手转账 / 认真回复 / 截图挂超话 / 沉默关屏 等）",',
      '      "replyText": "正主实际回复（贴合人设口吻；若已读不回/拉黑可写敲到一半删掉的话或未发送直接划走）",',
      '      "innerThought": "正主看到这封私信时的真实内心OS（20~55字，体现强烈反差感）"',
      "    }",
      "  }",
      "]"
    ].join("\n");
  }

  return {
    VERSION: VERSION,
    SUPERTOPIC_SEEDS: SUPERTOPIC_SEEDS,
    DM_ARCHETYPES: DM_ARCHETYPES,
    pickRandomUnique: pickRandomUnique,
    buildSuperTopicPrompt: buildSuperTopicPrompt,
    buildPasserbyDmPrompt: buildPasserbyDmPrompt
  };
});
