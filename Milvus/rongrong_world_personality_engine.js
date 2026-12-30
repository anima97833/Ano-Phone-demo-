/**
 * 绒绒世界 · 友聚式 (Tomodachi Life) 16 型性格调整独立引擎
 * (Milvus/rongrong_world_personality_engine.js)
 * 职责：
 * 1. 5 维 × 8 档勾选量表（行动/言谈/精力/态度/气质）与严谨二维坐标投影算法
 * 2. 4 大性格族 × 4 细分 = 16 型中文性格库（含默认确定性初值推演）
 * 3. 延用透明底 任务-1.png (1088x2176) 构建「左宠右表」友聚风可视化调整页
 * 4. 实时宠物微互动反馈、4×4 象限坐标点移动、随机生成与确认保存
 */
(function (global) {
  'use strict';

  var ROOT_ID = 'rongrong-personality-root';
  var STYLE_ID = 'rongrong-personality-styles';
  var BG_RAW_PATH = '绒绒/图片文件/任务-1.png';
  var STAGE = { width: 1088, height: 2176, aspect: 1088 / 2176 };

  // 8 档薄荷青绿 -> 暖杏橙黄渐变色（对照 Tomodachi Life 原版勾选格）
  var STEP_COLORS = [
    '#5FC78B', '#7BD69E', '#9DE2B6', '#C3EED1',
    '#F9D5B0', '#F8BA7E', '#F6A156', '#F28934'
  ];

  var CHECK_SVG = '<svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.6 3.6 7.4-8.2"/></svg>';

  var AXES = [
    { key: 'm', label: '行动', left: '慢悠悠', right: '风风火火' },
    { key: 's', label: '言谈', left: '温文客气', right: '直来直去' },
    { key: 'e', label: '精力', left: '佛系安静', right: '元气十足' },
    { key: 'a', label: '态度', left: '一丝不苟', right: '随性松弛' },
    { key: 'o', label: '气质', left: '循规蹈矩', right: '古灵精怪' }
  ];

  var GROUPS = {
    independent: { key: 'independent', name: '孤高独立派', short: '孤高', color: '#4F6D9A', bg: 'linear-gradient(135deg, #435E88, #6C8BB8)' },
    confident:   { key: 'confident',   name: '自信主导派', short: '主导', color: '#C9812C', bg: 'linear-gradient(135deg, #B56E1E, #E3A249)' },
    easygoing:   { key: 'easygoing',   name: '随和治愈派', short: '治愈', color: '#4E8E72', bg: 'linear-gradient(135deg, #3F7A60, #6EB092)' },
    outgoing:    { key: 'outgoing',    name: '元气活宝派', short: '活宝', color: '#D95C4C', bg: 'linear-gradient(135deg, #C44839, #EC7A69)' }
  };

  // 4×4 性格矩阵：[row (Y: 0沉稳 -> 3跳脱)][col (X: 0内敛 -> 3外向)]
  var MATRIX_16 = [
    // row 0 (极沉稳严谨)
    [
      { id: 'ind_thinker',  name: '孤高思辨家', group: 'independent', desc: '沉静自持、思虑深远，偏爱在庭院僻静处独自打盹发呆。' },
      { id: 'ind_lonewolf', name: '独行实干家', group: 'independent', desc: '言简意赅、行事干脆，只按自己的节奏稳步巡视领地。' },
      { id: 'con_leader',   name: '天生领袖',   group: 'confident',   desc: '气场笃定、步履生风，走到哪儿都像在检阅整座院落。' },
      { id: 'con_gogetter', name: '犀利直肠子', group: 'confident',   desc: '直来直去、雷厉风行，对喜欢的小零食从不藏着掖着。' }
    ],
    // row 1 (偏沉稳)
    [
      { id: 'ind_freespirit', name: '洒脱自由人', group: 'independent', desc: '不喜束缚、自在随心，偶尔会悄悄挪到茶楼边看风景。' },
      { id: 'ind_artist',     name: '奇思妙想家', group: 'independent', desc: '外表文静乖巧，脑海里却藏着数不清的奇奇怪怪点子。' },
      { id: 'con_adventurer', name: '冒险开拓者', group: 'confident',   desc: '胆大心细、充满干劲，总想把石砖广场每个角落踩个遍。' },
      { id: 'con_designer',   name: '脑洞发明家', group: 'confident',   desc: '行动力满格又爱突发奇想，常摆出令人忍俊不禁的姿势。' }
    ],
    // row 2 (偏随性)
    [
      { id: 'eas_buddy',    name: '温柔守护者', group: 'easygoing',   desc: '温润体贴、脾气极好，总安静守在你目光所及的近旁。' },
      { id: 'eas_softie',   name: '慢热小甜心', group: 'easygoing',   desc: '软糯乖顺、细声细气，被摸摸头就会开心得原地轻晃。' },
      { id: 'out_charmer',  name: '迷人万人迷', group: 'outgoing',    desc: '亲和力十足、笑眼弯弯，天生懂得如何讨主人的欢心。' },
      { id: 'out_trend',    name: '潮流引领者', group: 'outgoing',    desc: '灵动亮眼、步伐轻快，是整座绒绒庭院里最吸睛的小明星。' }
    ],
    // row 3 (极随性跳脱)
    [
      { id: 'eas_dreamer',  name: '白日梦诗人', group: 'easygoing',   desc: '软绵绵、慢吞吞，经常望着天边晚霞做起甜甜的白日梦。' },
      { id: 'eas_optimist', name: '乐观小太阳', group: 'easygoing',   desc: '没心没肺、乐呵呵的，哪怕砸出空罐也能自己玩得很开心。' },
      { id: 'out_entertain',name: '气氛制造机', group: 'outgoing',    desc: '活泼好动、热情似火，有它在的庭院永远热热闹闹。' },
      { id: 'out_energetic',name: '天马行空派', group: 'outgoing',    desc: '古灵精怪、精力爆棚，下一秒会窜到哪里谁也猜不透。' }
    ]
  ];

  var _isOpen = false;
  var _opts = null;
  var _stageEl = null;
  var _draft = null;
  var _resizeHandler = null;
  var _keyHandler = null;

  function encodeAssetPath(rawPath) {
    return String(rawPath || '')
      .split('/')
      .map(function (seg) { return encodeURIComponent(seg); })
      .join('/');
  }

  function clampStep(v) {
    var n = Math.round(Number(v));
    if (!Number.isFinite(n)) return 4;
    return Math.max(1, Math.min(8, n));
  }

  /**
   * Tomodachi Life 5维8档 -> 二维坐标 (X, Y) -> 16 型中文性格推演
   */
  function evaluatePersonality(traits) {
    var m = clampStep(traits && traits.m);
    var s = clampStep(traits && traits.s);
    var e = clampStep(traits && traits.e);
    var a = clampStep(traits && traits.a);
    var o = clampStep(traits && traits.o);

    var x = ((0.45 * m + 0.45 * e + 0.10 * s - 1) / 7) * 100;
    var y = ((0.45 * a + 0.45 * o + 0.10 * (9 - s) - 1) / 7) * 100;
    x = Math.max(0, Math.min(100, x));
    y = Math.max(0, Math.min(100, y));

    var col = Math.min(3, Math.floor(x / 25));
    var row = Math.min(3, Math.floor(y / 25));
    var cell = MATRIX_16[row][col];
    var grp = GROUPS[cell.group];

    return {
      m: m, s: s, e: e, a: a, o: o,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      row: row,
      col: col,
      typeId: cell.id,
      typeName: cell.name,
      desc: cell.desc,
      groupKey: grp.key,
      groupName: grp.name,
      shortBadge: grp.short,
      color: grp.color,
      badgeBg: grp.bg
    };
  }

  /**
   * 按 uid 生成确定性初始 5 维性格（未手动调整过的绒绒也有专属初值）
   */
  function getDefaultTraits(uid) {
    var str = String(uid || 'pet');
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    var nextStep = function () {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      return 1 + (h % 8);
    };
    return { m: nextStep(), s: nextStep(), e: nextStep(), a: nextStep(), o: nextStep() };
  }

  function resolvePetPersonality(save, uid) {
    var saved = save && save.petMeta && save.petMeta[uid] && save.petMeta[uid].personality;
    if (saved && typeof saved === 'object' && typeof saved.m === 'number') {
      return evaluatePersonality(saved);
    }
    return evaluatePersonality(getDefaultTraits(uid));
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#rongrong-personality-root {',
      '  position: fixed; inset: 0; z-index: 9720;',
      '  background: rgba(12, 10, 10, 0.64); backdrop-filter: blur(2.5px);',
      '  display: flex !important; visibility: visible !important; opacity: 1;',
      '  align-items: center; justify-content: center;',
      '  overflow: hidden; user-select: none; -webkit-user-select: none;',
      '  font-family: "Songti SC", "Noto Serif SC", "PingFang SC", "Microsoft YaHei", serif;',
      '  animation: rrPersFadeIn 0.2s ease-out;',
      '}',
      '@keyframes rrPersFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '.rr-pers-stage {',
      '  position: relative; overflow: hidden; background-color: transparent;',
      '  background-repeat: no-repeat; background-size: 100% 100%; background-position: center;',
      '  filter: drop-shadow(0 18px 34px rgba(0, 0, 0, 0.48));',
      '}',
      '.rr-pers-close-hit {',
      '  position: absolute; left: 86.0%; top: 11.8%; width: 9.6%; height: 4.6%; z-index: 60;',
      '  background: transparent; border: none; padding: 0; cursor: pointer;',
      '  -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-pers-content {',
      '  position: absolute; left: 7.4%; top: 21.2%; width: 85.2%; height: 56.6%; z-index: 40;',
      '  display: flex; flex-direction: column; justify-content: space-between; gap: 5px;',
      '  padding: 2px 4px 2px; box-sizing: border-box; color: #443122; overflow: hidden;',
      '}',
      '.rr-pers-header {',
      '  flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 6px;',
      '  padding: 0 4px;',
      '}',
      '.rr-pers-title {',
      '  font-size: clamp(12px, 3.6cqw, 16px); font-weight: 800; color: #4B3522;',
      '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.rr-pers-type-pill {',
      '  padding: 3px 10px; border-radius: 999px; color: #FFFDF7;',
      '  font-size: clamp(10px, 3.0cqw, 13px); font-weight: 800; white-space: nowrap;',
      '  box-shadow: 0 3px 8px rgba(48, 30, 14, 0.22);',
      '  transition: background 0.22s ease, transform 0.18s ease;',
      '}',
      /* 左宠右表双栏主体 */
      '.rr-pers-split {',
      '  flex: 1; min-height: 0; display: flex; align-items: stretch; gap: 6px;',
      '}',
      '.rr-pers-left {',
      '  width: 34%; flex-shrink: 0; display: flex; flex-direction: column;',
      '  align-items: center; justify-content: space-between; gap: 6px;',
      '  padding: 8px 4px; border-radius: 14px;',
      '  background: rgba(255, 251, 240, 0.72); border: 1px solid rgba(188, 156, 114, 0.35);',
      '  box-sizing: border-box;',
      '}',
      '.rr-pers-pet-box {',
      '  flex: 1; width: 100%; display: flex; align-items: center; justify-content: center;',
      '  min-height: 0;',
      '}',
      '.rr-pers-pet-box img {',
      '  width: 94%; max-height: 100%; object-fit: contain; display: block;',
      '  filter: drop-shadow(0 6px 10px rgba(44, 30, 18, 0.26));',
      '  transition: transform 0.22s cubic-bezier(0.22, 1.35, 0.36, 1);',
      '}',
      '.rr-pers-pet-box.react-hop img { animation: rrPersHop 0.34s cubic-bezier(0.22, 1.4, 0.36, 1); }',
      '.rr-pers-pet-box.react-tilt img { animation: rrPersTilt 0.34s ease-in-out; }',
      '@keyframes rrPersHop {',
      '  0% { transform: translateY(0) scale(1); }',
      '  45% { transform: translateY(-10px) scale(0.95, 1.07); }',
      '  100% { transform: translateY(0) scale(1); }',
      '}',
      '@keyframes rrPersTilt {',
      '  0%, 100% { transform: rotate(0deg); }',
      '  35% { transform: rotate(-8deg) scale(1.04); }',
      '  70% { transform: rotate(6deg); }',
      '}',
      /* 4x4 性格象限微缩坐标图 */
      '.rr-pers-quad {',
      '  position: relative; width: 82%; aspect-ratio: 1; border-radius: 10px;',
      '  background: linear-gradient(135deg, rgba(79,109,154,0.14) 0%, rgba(217,92,76,0.14) 100%);',
      '  border: 1px solid rgba(164, 134, 98, 0.35); overflow: hidden; flex-shrink: 0;',
      '}',
      '.rr-pers-quad::before {',
      '  content: ""; position: absolute; left: 50%; top: 0; bottom: 0; width: 1px;',
      '  background: rgba(130, 102, 72, 0.26);',
      '}',
      '.rr-pers-quad::after {',
      '  content: ""; position: absolute; top: 50%; left: 0; right: 0; height: 1px;',
      '  background: rgba(130, 102, 72, 0.26);',
      '}',
      '.rr-pers-quad-dot {',
      '  position: absolute; width: 10px; height: 10px; border-radius: 50%;',
      '  transform: translate(-50%, -50%); border: 2px solid #FFFFFF;',
      '  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);',
      '  transition: left 0.24s cubic-bezier(0.22, 1.2, 0.36, 1), top 0.24s cubic-bezier(0.22, 1.2, 0.36, 1), background 0.2s ease;',
      '}',
      '.rr-pers-quad-lbl {',
      '  position: absolute; font-size: 7.5px; font-weight: 700; color: rgba(92, 68, 44, 0.72); pointer-events: none;',
      '}',
      /* 右栏：5 条 Tomodachi 8 格胶囊（严格约束高度防溢出重叠） */
      '.rr-pers-right {',
      '  flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column;',
      '  justify-content: space-between; gap: 3px; overflow-y: auto; scrollbar-width: none;',
      '}',
      '.rr-pers-right::-webkit-scrollbar { display: none; }',
      '.rr-pers-row {',
      '  flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 2px;',
      '  padding: 2px 6px; border-radius: 10px;',
      '  background: rgba(255, 253, 245, 0.92); border: 1px solid rgba(204, 174, 132, 0.45);',
      '  box-shadow: 0 1px 4px rgba(84, 58, 30, 0.08); box-sizing: border-box;',
      '}',
      '.rr-pers-row-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 4px;',
      '  line-height: 1.05;',
      '}',
      '.rr-pers-axis-name {',
      '  font-size: clamp(9px, 2.55cqw, 11.5px); font-weight: 800; color: #3D2B1E;',
      '}',
      '.rr-pers-ends {',
      '  font-size: clamp(7.5px, 2.05cqw, 9.5px); color: #846648; font-weight: 600;',
      '}',
      '.rr-pers-boxes {',
      '  display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 2.5px;',
      '}',
      '.rr-pers-box {',
      '  width: 100%; aspect-ratio: 1; max-height: 18px; border: none; border-radius: 4px; padding: 0; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: center;',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: transform 0.14s cubic-bezier(0.22, 1.35, 0.36, 1), box-shadow 0.14s ease;',
      '}',
      '.rr-pers-box:active { transform: scale(0.88); }',
      '.rr-pers-box.selected {',
      '  background: #EE5A24 !important; transform: scale(1.06);',
      '  box-shadow: 0 2px 5px rgba(214, 72, 24, 0.45), inset 0 0 0 1.2px rgba(255, 245, 224, 0.7);',
      '}',
      /* 底部短评与操作按钮 */
      '.rr-pers-desc {',
      '  flex-shrink: 0; padding: 4px 8px; border-radius: 10px;',
      '  background: rgba(255, 250, 238, 0.9); border: 1px solid rgba(190, 158, 118, 0.32);',
      '  color: #5C432D; font-size: clamp(9px, 2.55cqw, 11px); line-height: 1.35; text-align: center;',
      '}',
      '.rr-pers-actions {',
      '  flex-shrink: 0; display: flex; align-items: center; justify-content: center; gap: 12px; padding-top: 1px;',
      '}',
      '.rr-pers-btn {',
      '  padding: 6px 18px; border-radius: 999px; border: none; cursor: pointer;',
      '  font-size: clamp(11px, 3.2cqw, 13.5px); font-weight: 800; letter-spacing: 1px;',
      '  transition: transform 0.12s ease; -webkit-tap-highlight-color: transparent;',
      '}',
      '.rr-pers-btn:active { transform: scale(0.94); }',
      '.rr-pers-btn--rand {',
      '  background: rgba(140, 108, 76, 0.16); color: #5C402B; border: 1px solid rgba(140, 108, 76, 0.35);',
      '}',
      '.rr-pers-btn--ok {',
      '  background: linear-gradient(135deg, #EB5E28, #F28C38); color: #FFFDF8;',
      '  box-shadow: 0 4px 12px rgba(224, 86, 36, 0.42);',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function applyStageGeometry(el) {
    if (!el) return;
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 844;
    var w = vw;
    var h = w / STAGE.aspect;
    if (h > vh) {
      h = vh;
      w = h * STAGE.aspect;
    }
    el.style.width = Math.floor(w) + 'px';
    el.style.height = Math.floor(h) + 'px';
    el.style.containerType = 'inline-size';
  }

  function triggerPetReaction(axisKey) {
    if (!_stageEl) return;
    var petBox = _stageEl.querySelector('.rr-pers-pet-box');
    if (!petBox) return;
    var cls = (axisKey === 'm' || axisKey === 'e') ? 'react-hop' : 'react-tilt';
    petBox.classList.remove('react-hop', 'react-tilt');
    void petBox.offsetWidth;
    petBox.classList.add(cls);
  }

  function renderContent() {
    if (!_stageEl || !_opts || !_opts.entry || !_draft) return;
    var entry = _opts.entry;
    var ev = evaluatePersonality(_draft);

    var contentEl = _stageEl.querySelector('.rr-pers-content');
    if (!contentEl) return;

    var rowsHtml = AXES.map(function (ax) {
      var curVal = _draft[ax.key];
      var boxesHtml = '';
      for (var step = 1; step <= 8; step++) {
        var isSel = curVal === step;
        boxesHtml +=
          '<button type="button" class="rr-pers-box' + (isSel ? ' selected' : '') + '" ' +
            'data-axis="' + ax.key + '" data-val="' + step + '" ' +
            'style="background:' + STEP_COLORS[step - 1] + ';" ' +
            'aria-label="' + ax.label + ' ' + step + '档">' +
            (isSel ? CHECK_SVG : '') +
          '</button>';
      }
      return '<div class="rr-pers-row">' +
        '<div class="rr-pers-row-head">' +
          '<span class="rr-pers-axis-name">' + ax.label + '</span>' +
          '<span class="rr-pers-ends">' + ax.left + ' ↔ ' + ax.right + '</span>' +
        '</div>' +
        '<div class="rr-pers-boxes">' + boxesHtml + '</div>' +
      '</div>';
    }).join('');

    contentEl.innerHTML =
      '<div class="rr-pers-header">' +
        '<div class="rr-pers-title">' + entry.pet.shortName + ' · 性格设定</div>' +
        '<div class="rr-pers-type-pill" style="background:' + ev.badgeBg + ';">' + ev.typeName + '</div>' +
      '</div>' +
      '<div class="rr-pers-split">' +
        '<div class="rr-pers-left">' +
          '<div class="rr-pers-pet-box"><img src="' + entry.pet.imageUrl + '" alt="' + entry.pet.fullName + '" /></div>' +
          '<div class="rr-pers-quad">' +
            '<span class="rr-pers-quad-lbl" style="left:4px;top:2px;">孤高</span>' +
            '<span class="rr-pers-quad-lbl" style="right:4px;top:2px;">主导</span>' +
            '<span class="rr-pers-quad-lbl" style="left:4px;bottom:2px;">治愈</span>' +
            '<span class="rr-pers-quad-lbl" style="right:4px;bottom:2px;">活宝</span>' +
            '<div class="rr-pers-quad-dot" style="left:' + (10 + ev.x * 0.8).toFixed(1) + '%;top:' + (10 + ev.y * 0.8).toFixed(1) + '%;background:' + ev.color + ';"></div>' +
          '</div>' +
        '</div>' +
        '<div class="rr-pers-right">' + rowsHtml + '</div>' +
      '</div>' +
      '<div class="rr-pers-desc">「' + ev.groupName + '」' + ev.desc + '</div>' +
      '<div class="rr-pers-actions">' +
        '<button type="button" class="rr-pers-btn rr-pers-btn--rand" id="rr-pers-rand">随机</button>' +
        '<button type="button" class="rr-pers-btn rr-pers-btn--ok" id="rr-pers-ok">确认保存</button>' +
      '</div>';

    contentEl.querySelectorAll('.rr-pers-box').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.dataset.axis;
        var v = Number(btn.dataset.val);
        _draft[k] = clampStep(v);
        renderContent();
        triggerPetReaction(k);
      });
    });

    contentEl.querySelector('#rr-pers-rand').addEventListener('click', function () {
      _draft = {
        m: 1 + Math.floor(Math.random() * 8),
        s: 1 + Math.floor(Math.random() * 8),
        e: 1 + Math.floor(Math.random() * 8),
        a: 1 + Math.floor(Math.random() * 8),
        o: 1 + Math.floor(Math.random() * 8)
      };
      renderContent();
      triggerPetReaction('e');
    });

    contentEl.querySelector('#rr-pers-ok').addEventListener('click', function () {
      var save = _opts && typeof _opts.getSave === 'function' ? _opts.getSave() : (_opts && _opts.save);
      var result = evaluatePersonality(_draft);
      if (save) {
        if (!save.petMeta || typeof save.petMeta !== 'object') save.petMeta = {};
        if (!save.petMeta[entry.uid] || typeof save.petMeta[entry.uid] !== 'object') {
          save.petMeta[entry.uid] = {};
        }
        save.petMeta[entry.uid].personality = {
          m: result.m, s: result.s, e: result.e, a: result.a, o: result.o,
          typeId: result.typeId,
          typeName: result.typeName,
          groupKey: result.groupKey,
          shortBadge: result.shortBadge,
          color: result.color,
          x: result.x,
          y: result.y
        };
      }
      if (_opts && typeof _opts.onSave === 'function') _opts.onSave(result);
      close();
    });
  }

  function open(options) {
    _opts = options || {};
    if (!_opts.entry) return;
    ensureStyles();
    _isOpen = true;

    var save = typeof _opts.getSave === 'function' ? _opts.getSave() : _opts.save;
    var cur = resolvePetPersonality(save, _opts.entry.uid);
    _draft = { m: cur.m, s: cur.s, e: cur.e, a: cur.a, o: cur.o };

    var old = document.getElementById(ROOT_ID);
    if (old) old.remove();

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.addEventListener('click', function (ev) {
      if (ev.target === root) close();
    });

    var stage = document.createElement('div');
    stage.className = 'rr-pers-stage';
    stage.style.backgroundImage = 'url("' + encodeAssetPath(BG_RAW_PATH) + '")';
    applyStageGeometry(stage);
    _stageEl = stage;

    var closeHit = document.createElement('button');
    closeHit.type = 'button';
    closeHit.className = 'rr-pers-close-hit';
    closeHit.setAttribute('aria-label', '关闭性格设定');
    closeHit.addEventListener('click', close);

    var content = document.createElement('div');
    content.className = 'rr-pers-content';

    stage.appendChild(closeHit);
    stage.appendChild(content);
    root.appendChild(stage);
    document.body.appendChild(root);

    renderContent();

    _resizeHandler = function () { applyStageGeometry(stage); };
    global.addEventListener('resize', _resizeHandler);

    _keyHandler = function (ev) {
      if (ev.key === 'Escape') close();
    };
    global.addEventListener('keydown', _keyHandler);
  }

  function close() {
    _isOpen = false;
    _stageEl = null;
    _draft = null;
    var root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    if (_resizeHandler) {
      global.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }
    if (_keyHandler) {
      global.removeEventListener('keydown', _keyHandler);
      _keyHandler = null;
    }
    if (_opts && typeof _opts.onClose === 'function') {
      _opts.onClose();
    }
  }

  var API = {
    version: '1.0.0',
    AXES: AXES,
    GROUPS: GROUPS,
    MATRIX_16: MATRIX_16,
    evaluatePersonality: evaluatePersonality,
    getDefaultTraits: getDefaultTraits,
    resolvePetPersonality: resolvePetPersonality,
    open: open,
    close: close,
    isOpen: function () { return _isOpen; }
  };

  global.RongrongWorldPersonalityEngine = API;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof window !== 'undefined' ? window : globalThis);

