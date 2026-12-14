/**
 * Milvus/han_workshop_stall_stations.js
 * 「东汉夜市摊」四门类台面渲染、配方矢量本体重绘、按需 Canvas 特效与 WebAudio 冰糖脆响引擎
 *
 * 架构红线：
 * 1. 独立模块化封装糖葫芦（圆形熬糖铜锅 + 凉石凝糖台）与蛋糕双台，零改动 app.min.js
 * 2. 彻底禁止用 posterDataUrl 海报卡片充当食物本体：优先透明 spriteDataUrl，旧档按配方/描述动态矢量重绘（同饮料机制）
 * 3. 糖葫芦方案 A 二段工艺：先入左侧圆形熬糖铜锅挂热糖浆 -> 再移至右侧凉石台极速凝成脆糖壳（附 WebAudio 冰糖脆响）
 * 4. Canvas 粒子严格按当前激活台面按需渲染，全程零 Emoji
 */
(function (global) {
  "use strict";

  var STATION_META = {
    grill: {
      id: "grill",
      shortLabel: "炙烤",
      label: "炭火烤炉",
      fullName: "炭火炙烤",
      rowId: "grills-row",
      trayId: "skewer-tray",
      slotAttr: "slot",
      readyTag: "烤熟",
      burntTagLeft: "烤焦",
      burntTagRight: "烤焦",
      prefix: "cskw_"
    },
    drink: {
      id: "drink",
      shortLabel: "曲水饮",
      label: "温茶暖饮台",
      fullName: "曲水调饮",
      rowId: "drinks-row",
      trayId: "drink-tray",
      slotAttr: "dslot",
      readyTag: "可出杯",
      burntTagLeft: "茶凉了",
      burntTagRight: "冰化了",
      prefix: "craft_"
    },
    tanghulu: {
      id: "tanghulu",
      shortLabel: "糖葫芦",
      label: "熬糖铜锅与凉石台",
      fullName: "锦绣糖坊",
      rowId: "tanghulus-row",
      trayId: "tanghulu-tray",
      slotAttr: "tslot",
      readyTag: "脆糖壳",
      burntTagLeft: "焦糖苦",
      burntTagRight: "返潮了",
      prefix: "cthl_"
    },
    cake: {
      id: "cake",
      shortLabel: "蛋糕",
      label: "奶油裱花台",
      fullName: "暖光蛋糕",
      rowId: "cakes-row",
      trayId: "cake-tray",
      slotAttr: "cslot",
      readyTag: "可出盘",
      burntTagLeft: "干硬了",
      burntTagRight: "融霜了",
      prefix: "ccake_"
    },
    candy: {
      id: "candy",
      shortLabel: "糖果",
      label: "敞口糖果花篮",
      fullName: "梦幻糖坊",
      rowId: "candies-row",
      trayId: "candy-tray",
      slotAttr: "kslot",
      readyTag: "可出篮",
      burntTagLeft: "糖纸受潮",
      burntTagRight: "粘手化糖",
      prefix: "ccnd_"
    },
    shavedice: {
      id: "shavedice",
      shortLabel: "冰沙",
      label: "凌阴寒玉大冰台",
      fullName: "凌阴冰坊",
      rowId: "shavedices-row",
      trayId: "shavedice-tray",
      slotAttr: "islot",
      readyTag: "冰霜满碗",
      burntTagLeft: "冰化水了",
      burntTagRight: "冰化水了",
      prefix: "cice_"
    },
    pastry: {
      id: "pastry",
      shortLabel: "点心",
      label: "竹编蒸笼与紫檀点心橱",
      fullName: "古法点心坊",
      rowId: "pastries-row",
      trayId: "pastry-tray",
      slotAttr: "pslot",
      readyTag: "热腾出笼",
      burntTagLeft: "蒸塌了",
      burntTagRight: "回软了",
      prefix: "cpst_"
    },
    kitchen: {
      id: "kitchen",
      shortLabel: "小炒",
      label: "青砖铁镬灶与楠木暖盅台",
      fullName: "中华小厨房",
      rowId: "kitchens-row",
      trayId: "kitchen-tray",
      slotAttr: "wslot",
      readyTag: "香热出锅",
      burntTagLeft: "炒焦粘锅",
      burntTagRight: "熬干变凉",
      prefix: "ckit_"
    },
    sauce: {
      id: "sauce",
      shortLabel: "秘酱",
      label: "朱砂红泥封坛台与青釉试味架",
      fullName: "百味酱坊",
      rowId: "sauces-row",
      trayId: "sauce-tray",
      slotAttr: "sslot",
      readyTag: "红泥封妥",
      burntTagLeft: "封口受潮",
      burntTagRight: "表层风干",
      prefix: "csau_"
    }
  };

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* =========================================================================
     1. WebAudio 冰糖脆响合成器（零外链音频，纯浏览器实时合成）
     ========================================================================= */
  var _audioCtx = null;
  function getAudioCtx() {
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      if (!_audioCtx) _audioCtx = new Ctx();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      return _audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playNoiseBurst(ctx, startTime, duration, freq, qVal, gainPeak) {
    var sampleRate = ctx.sampleRate || 44100;
    var length = Math.max(64, Math.floor(sampleRate * duration));
    var buffer = ctx.createBuffer(1, length, sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      var env = Math.pow(1 - i / length, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(qVal, startTime);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  function playTonePing(ctx, startTime, freqStart, freqEnd, duration, gainPeak, wave) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = wave || "sine";
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  function playTanghuluSound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      if (kind === "dip") {
        // 下铜锅滚糖浆：温润冒泡咕嘟两声
        playTonePing(ctx, now, 220, 390, 0.09, 0.07, "sine");
        playTonePing(ctx, now + 0.07, 290, 480, 0.08, 0.05, "sine");
      } else if (kind === "glazed") {
        // 挂浆完成：琥珀晶莹轻提示
        playTonePing(ctx, now, 780, 1180, 0.11, 0.055, "triangle");
      } else if (kind === "crisp") {
        // 凉石凝成脆糖壳：冰糖结晶 + 清脆“咔嚓”玻璃糖壳声
        playNoiseBurst(ctx, now, 0.045, 4200, 3.2, 0.22);
        playNoiseBurst(ctx, now + 0.032, 0.055, 6200, 4.0, 0.18);
        playTonePing(ctx, now + 0.01, 2650, 3400, 0.09, 0.06, "triangle");
        playTonePing(ctx, now + 0.045, 3520, 4180, 0.12, 0.05, "sine");
      } else if (kind === "serve") {
        // 上盘脆响：两连清脆冰糖“咔吱咔嚓”
        playNoiseBurst(ctx, now, 0.038, 4800, 3.5, 0.20);
        playTonePing(ctx, now, 2900, 3600, 0.06, 0.045, "triangle");
        playNoiseBurst(ctx, now + 0.065, 0.048, 5600, 3.8, 0.22);
        playTonePing(ctx, now + 0.065, 3300, 4400, 0.09, 0.05, "sine");
      }
    } catch (_) { }
  }

  /* =========================================================================
     2. 门类三：糖葫芦双台（左：真圆形熬糖铜锅 / 右：凉石凝糖台，共 8 槽）
     ========================================================================= */
  function buildTanghuluStationsHTML() {
    return '' +
      '<div class="drink-station-box tanghulu-station-box tanghulu-pot-box">' +
      '<canvas class="drink-effect-canvas" id="tanghulu-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="xMidYMid meet">' +
      '<defs>' +
      '<radialGradient id="thlPotSyrup" cx="46%" cy="42%" r="54%">' +
      '<stop offset="0%" stop-color="#FCE09A"/>' +
      '<stop offset="45%" stop-color="#E39A46"/>' +
      '<stop offset="85%" stop-color="#B86224"/>' +
      '<stop offset="100%" stop-color="#8B4016"/>' +
      '</radialGradient>' +
      '<linearGradient id="thlCopperBody" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0%" stop-color="#7D4A3A"/>' +
      '<stop offset="28%" stop-color="#C68668"/>' +
      '<stop offset="55%" stop-color="#E6B292"/>' +
      '<stop offset="82%" stop-color="#A86950"/>' +
      '<stop offset="100%" stop-color="#6B3C2F"/>' +
      '</linearGradient>' +
      '<linearGradient id="thlCopperRim" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#F6D4BA"/>' +
      '<stop offset="50%" stop-color="#C98A6B"/>' +
      '<stop offset="100%" stop-color="#8A523F"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<!-- 锅底炭炉柔影 -->' +
      '<ellipse cx="105" cy="138" rx="76" ry="15" fill="rgba(72,42,36,0.28)" />' +
      '<!-- 左右对称双铜耳 -->' +
      '<path d="M26,76 C8,72 8,96 28,94" fill="none" stroke="#8A523F" stroke-width="6.5" stroke-linecap="round" />' +
      '<path d="M26,76 C10,73 10,94 28,93" fill="none" stroke="#E6B494" stroke-width="2.6" stroke-linecap="round" />' +
      '<path d="M184,76 C202,72 202,96 182,94" fill="none" stroke="#8A523F" stroke-width="6.5" stroke-linecap="round" />' +
      '<path d="M184,76 C200,73 200,94 182,93" fill="none" stroke="#E6B494" stroke-width="2.6" stroke-linecap="round" />' +
      '<!-- 圆形紫铜锅肚（2.5D 立体弧底） -->' +
      '<path d="M26,76 A79,54 0 0,0 184,76 L178,108 C170,136 142,146 105,146 C68,146 40,136 32,108 Z" fill="url(#thlCopperBody)" stroke="#5A362C" stroke-width="2.2" />' +
      '<!-- 锅身束腰金纹 -->' +
      '<path d="M35,104 Q105,122 175,104" fill="none" stroke="#F4D3B6" stroke-width="1.6" stroke-opacity="0.65" />' +
      '<!-- 宽圆铜锅口沿 -->' +
      '<ellipse cx="105" cy="74" rx="80" ry="56" fill="url(#thlCopperRim)" stroke="#5A362C" stroke-width="2.4" />' +
      '<!-- 锅内深壁与滚烫琥珀冰糖浆 -->' +
      '<ellipse cx="105" cy="74" rx="70" ry="47" fill="#703618" stroke="#5A3018" stroke-width="1.4" />' +
      '<ellipse cx="105" cy="77" rx="67" ry="44" fill="url(#thlPotSyrup)" />' +
      '<!-- 糖浆熬煮涟漪与冰糖气泡高光 -->' +
      '<ellipse cx="105" cy="77" rx="52" ry="33" fill="none" stroke="#FFF1C8" stroke-width="1.2" stroke-opacity="0.45" stroke-dasharray="10 8" />' +
      '<ellipse cx="80" cy="64" rx="16" ry="9" fill="#FFF4D2" opacity="0.34" />' +
      '<circle cx="136" cy="86" r="5" fill="#FFE8B0" opacity="0.55" />' +
      '<circle cx="146" cy="74" r="3" fill="#FFF8E2" opacity="0.65" />' +
      '<circle cx="68" cy="88" r="3.6" fill="#FFE8B0" opacity="0.5" />' +
      '<!-- 锅沿高光弧线 -->' +
      '<path d="M34,58 A76,52 0 0,1 176,58" fill="none" stroke="#FFF5EA" stroke-width="2.2" stroke-opacity="0.72" stroke-linecap="round" />' +
      '<!-- 铜锅底牌铭文 -->' +
      '<rect x="64" y="131" width="82" height="19" rx="9.5" fill="#F8E8DA" stroke="#6E4438" stroke-width="1.5" />' +
      '<text x="105" y="144" font-size="10.5" fill="#5A352C" font-weight="bold" text-anchor="middle">1. 熬糖铜锅</text>' +
      '</svg>' +
      '<div class="tanghulu-slots-layer tanghulu-pot-slots">' +
      '<div class="tanghulu-slot" data-tslot="0"></div>' +
      '<div class="tanghulu-slot" data-tslot="1"></div>' +
      '<div class="tanghulu-slot" data-tslot="2"></div>' +
      '<div class="tanghulu-slot" data-tslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box tanghulu-station-box">' +
      '<canvas class="drink-effect-canvas" id="tanghulu-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#88A09E" stroke="#4D6164" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#88A09E" stroke="#4D6164" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#B6CCC8" stroke="#4D6164" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#8FA8A4" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#D8E8E4" stroke="#4D6164" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#EAF4F2" stroke="#789490" stroke-width="1.8" />' +
      '<g fill="#FFFFFF" stroke="#A6C8C4" stroke-width="1.1" opacity="0.88">' +
      '<polygon points="38,34 48,28 54,38 44,44"/>' +
      '<polygon points="150,32 162,28 166,40 154,42"/>' +
      '<polygon points="66,90 78,86 82,98 70,100"/>' +
      '<polygon points="134,88 144,82 150,94 138,98"/>' +
      '</g>' +
      '<rect x="102" y="16" width="6" height="100" fill="#B6CCC8" stroke="#4D6164" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFFFFF" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="10.5" fill="#3F565A" font-weight="bold" text-anchor="middle">2. 凉石凝脆台</text>' +
      '</svg>' +
      '<div class="tanghulu-slots-layer">' +
      '<div class="tanghulu-slot" data-tslot="4"></div>' +
      '<div class="tanghulu-slot" data-tslot="5"></div>' +
      '<div class="tanghulu-slot" data-tslot="6"></div>' +
      '<div class="tanghulu-slot" data-tslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     3. 门类四：蛋糕双台（左：暖光裱花转盘 / 右：琉璃冰酪冷柜，共 8 槽）
     ========================================================================= */
  function buildCakeStationsHTML() {
    return '' +
      '<div class="drink-station-box cake-station-box">' +
      '<canvas class="drink-effect-canvas" id="cake-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#A88A7E" stroke="#5E464E" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#A88A7E" stroke="#5E464E" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#DFC8B8" stroke="#5E464E" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#BA9F8E" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#F5E6D6" stroke="#5E464E" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#FBF2E8" stroke="#B08E7A" stroke-width="1.8" />' +
      '<ellipse cx="64" cy="70" rx="34" ry="30" fill="#F2D2B4" opacity="0.52" />' +
      '<ellipse cx="146" cy="70" rx="34" ry="30" fill="#F2D2B4" opacity="0.52" />' +
      '<ellipse cx="64" cy="70" rx="24" ry="20" fill="none" stroke="#C99B8E" stroke-width="1.8" stroke-dasharray="4 3" />' +
      '<ellipse cx="146" cy="70" rx="24" ry="20" fill="none" stroke="#C99B8E" stroke-width="1.8" stroke-dasharray="4 3" />' +
      '<rect x="102" y="16" width="6" height="100" fill="#DFC8B8" stroke="#5E464E" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFF9F2" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="11" fill="#5A3F4A" font-weight="bold" text-anchor="middle">暖光裱花转盘</text>' +
      '</svg>' +
      '<div class="cake-slots-layer">' +
      '<div class="cake-slot" data-cslot="0"></div>' +
      '<div class="cake-slot" data-cslot="1"></div>' +
      '<div class="cake-slot" data-cslot="2"></div>' +
      '<div class="cake-slot" data-cslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box cake-station-box">' +
      '<canvas class="drink-effect-canvas" id="cake-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#9286A4" stroke="#4F455E" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#9286A4" stroke="#4F455E" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#CCC1D9" stroke="#4F455E" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#A698B8" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#E5DCEB" stroke="#4F455E" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#EDF2FA" stroke="#8C82A6" stroke-width="1.8" />' +
      '<path d="M36,20 L58,112 M124,20 L146,112" stroke="#FFFFFF" stroke-width="8" stroke-opacity="0.38" />' +
      '<rect x="102" y="16" width="6" height="100" fill="#CCC1D9" stroke="#4F455E" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFFFFF" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="11" fill="#4B3E5E" font-weight="bold" text-anchor="middle">琉璃冰酪冷柜</text>' +
      '</svg>' +
      '<div class="cake-slots-layer">' +
      '<div class="cake-slot" data-cslot="4"></div>' +
      '<div class="cake-slot" data-cslot="5"></div>' +
      '<div class="cake-slot" data-cslot="6"></div>' +
      '<div class="cake-slot" data-cslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  function playCandySound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var t = ctx.currentTime;
    try {
      if (kind === "place") {
        playNoiseBurst(ctx, t, 0.08, 3600, 3.2, 0.09);
        playTonePing(ctx, t + 0.02, 740, 960, 0.09, 0.06, "sine");
      } else if (kind === "ready") {
        playTonePing(ctx, t, 980, 1320, 0.12, 0.07, "triangle");
        playTonePing(ctx, t + 0.08, 1320, 1660, 0.14, 0.06, "sine");
      } else {
        playNoiseBurst(ctx, t, 0.06, 4200, 4.0, 0.07);
        playTonePing(ctx, t + 0.01, 1180, 1480, 0.1, 0.06, "sine");
      }
    } catch (_) { }
  }

  /* =========================================================================
     3.5 糖果双篮（2.5D 两只精致敞口售卖糖果小篮子：左「金箔藤编糖篮」+ 右「粉瓷蕾丝糖篮」）
     ========================================================================= */
  function buildCandyStationsHTML() {
    return '' +
      '<div class="drink-station-box candy-station-box">' +
      '<canvas class="drink-effect-canvas" id="candy-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 底层投影 -->' +
      '<ellipse cx="105" cy="144" rx="84" ry="11" fill="#6E4E3A" opacity="0.22" />' +
      '<!-- 拱形竹编提手 -->' +
      '<path d="M36,68 C38,10 172,10 174,68" fill="none" stroke="#8C5D3B" stroke-width="6.5" stroke-linecap="round" />' +
      '<path d="M36,68 C38,10 172,10 174,68" fill="none" stroke="#E2B97C" stroke-width="3" stroke-linecap="round" stroke-dasharray="7 5" />' +
      '<!-- 提手顶部茱萸红小蝴蝶结 -->' +
      '<path d="M105,22 L92,14 L94,28 Z M105,22 L118,14 L116,28 Z" fill="#C9646D" stroke="#6E3036" stroke-width="1.3" stroke-linejoin="round" />' +
      '<circle cx="105" cy="22" r="3.4" fill="#E8A1A8" stroke="#6E3036" stroke-width="1.2" />' +
      '<!-- 敞口藤编篮身 -->' +
      '<path d="M22,64 L38,132 Q105,148 172,132 L188,64 Z" fill="#DFB883" stroke="#6E4A2E" stroke-width="2.2" stroke-linejoin="round" />' +
      '<path d="M28,84 Q105,98 182,84 M33,104 Q105,118 177,104 M37,122 Q105,134 173,122" fill="none" stroke="#B68650" stroke-width="1.8" />' +
      '<path d="M58,68 L64,135 M88,70 L90,138 M122,70 L120,138 M152,68 L146,135" fill="none" stroke="#B68650" stroke-width="1.5" opacity="0.72" />' +
      '<!-- 敞口内部奶油蕾丝衬巾 -->' +
      '<ellipse cx="105" cy="64" rx="84" ry="25" fill="#F8E9D2" stroke="#6E4A2E" stroke-width="2" />' +
      '<ellipse cx="105" cy="65" rx="75" ry="20" fill="#FFF8EE" stroke="#D9B68C" stroke-width="1.4" stroke-dasharray="5 3" />' +
      '<!-- 篮沿花边蕾丝裙摆 -->' +
      '<path d="M22,64 Q34,79 46,69 Q58,82 70,72 Q82,84 94,74 Q105,85 116,74 Q128,84 140,72 Q152,82 164,69 Q176,79 188,64" fill="#FFF9F0" stroke="#C8A582" stroke-width="1.4" />' +
      '<text x="105" y="148" font-size="11" fill="#5A3D28" font-weight="bold" text-anchor="middle">金箔藤编糖篮</text>' +
      '</svg>' +
      '<div class="candy-slots-layer">' +
      '<div class="candy-slot" data-kslot="0"></div>' +
      '<div class="candy-slot" data-kslot="1"></div>' +
      '<div class="candy-slot" data-kslot="2"></div>' +
      '<div class="candy-slot" data-kslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box candy-station-box">' +
      '<canvas class="drink-effect-canvas" id="candy-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 底层投影 -->' +
      '<ellipse cx="105" cy="144" rx="84" ry="11" fill="#5E4652" opacity="0.22" />' +
      '<!-- 拱形金丝提手 -->' +
      '<path d="M36,68 C38,10 172,10 174,68" fill="none" stroke="#8C6E76" stroke-width="6" stroke-linecap="round" />' +
      '<path d="M36,68 C38,10 172,10 174,68" fill="none" stroke="#F4D7DE" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="6 5" />' +
      '<!-- 提手顶部青瓷丝带结 -->' +
      '<path d="M105,22 L92,14 L94,28 Z M105,22 L118,14 L116,28 Z" fill="#8DB8B0" stroke="#466963" stroke-width="1.3" stroke-linejoin="round" />' +
      '<circle cx="105" cy="22" r="3.4" fill="#CDE5E0" stroke="#466963" stroke-width="1.2" />' +
      '<!-- 敞口粉瓷花瓣篮身 -->' +
      '<path d="M22,64 L38,132 Q105,148 172,132 L188,64 Z" fill="#F0CFD6" stroke="#6E4E59" stroke-width="2.2" stroke-linejoin="round" />' +
      '<path d="M32,96 Q105,112 178,96" fill="none" stroke="#D5A6B2" stroke-width="1.8" stroke-dasharray="5 4" />' +
      '<path d="M56,74 Q64,116 68,134 M105,76 L105,138 M154,74 Q146,116 142,134" fill="none" stroke="#E0B6C1" stroke-width="1.6" />' +
      '<!-- 敞口内部淡青丝帕衬底 -->' +
      '<ellipse cx="105" cy="64" rx="84" ry="25" fill="#E6F1EE" stroke="#6E4E59" stroke-width="2" />' +
      '<ellipse cx="105" cy="65" rx="75" ry="20" fill="#F6FBF9" stroke="#B6D1CA" stroke-width="1.4" stroke-dasharray="5 3" />' +
      '<!-- 篮沿蕾丝波浪边 -->' +
      '<path d="M22,64 Q34,79 46,69 Q58,82 70,72 Q82,84 94,74 Q105,85 116,74 Q128,84 140,72 Q152,82 164,69 Q176,79 188,64" fill="#FFFDF9" stroke="#D1AAB4" stroke-width="1.4" />' +
      '<text x="105" y="148" font-size="11" fill="#543A44" font-weight="bold" text-anchor="middle">粉瓷蕾丝糖篮</text>' +
      '</svg>' +
      '<div class="candy-slots-layer">' +
      '<div class="candy-slot" data-kslot="4"></div>' +
      '<div class="candy-slot" data-kslot="5"></div>' +
      '<div class="candy-slot" data-kslot="6"></div>' +
      '<div class="candy-slot" data-kslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     3.6 凌阴冰坊 · 一体式大横向「凌阴寒玉大冰台」（432x160 横贯全宽，4x2 共 8 槽 + WebAudio 刨冰脆响）
     ========================================================================= */
  function playShavedIceSound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      if (kind === "place") {
        // 现刨冰沙沙沙入槽声（高频带通白噪）
        var len = Math.floor(ctx.sampleRate * 0.14);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) {
          ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
        }
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(3600, now);
        bp.Q.setValueAtTime(1.8, now);
        var gn = ctx.createGain();
        gn.gain.setValueAtTime(0.14, now);
        gn.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        src.connect(bp);
        bp.connect(gn);
        gn.connect(ctx.destination);
        src.start(now);
      } else if (kind === "ready") {
        // 冰晶凝霜清铃双音
        var notes = [1174.66, 1567.98];
        for (var n = 0; n < notes.length; n++) {
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(notes[n], now + n * 0.06);
          g.gain.setValueAtTime(0.08, now + n * 0.06);
          g.gain.exponentialRampToValueAtTime(0.001, now + n * 0.06 + 0.2);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now + n * 0.06);
          osc.stop(now + n * 0.06 + 0.21);
        }
      } else {
        // 琉璃冰碗端上餐盘清脆微碰
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = "triangle";
        o2.frequency.setValueAtTime(1046.5, now);
        o2.frequency.exponentialRampToValueAtTime(1396.91, now + 0.09);
        g2.gain.setValueAtTime(0.075, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        o2.connect(g2);
        g2.connect(ctx.destination);
        o2.start(now);
        o2.stop(now + 0.13);
      }
    } catch (_) { }
  }

  function buildShavedIceStationsHTML() {
    return '' +
      '<div class="ice-bar-box">' +
      '<canvas class="ice-bar-canvas" id="shavedice-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 432 160" preserveAspectRatio="none">' +
      '<!-- 底层台脚与柔影 -->' +
      '<ellipse cx="216" cy="151" rx="204" ry="8" fill="#465D66" opacity="0.22" />' +
      '<rect x="26" y="144" width="22" height="10" rx="3" fill="#7D9CA6" stroke="#3F5660" stroke-width="1.8" />' +
      '<rect x="384" y="144" width="22" height="10" rx="3" fill="#7D9CA6" stroke="#3F5660" stroke-width="1.8" />' +
      '<!-- 大横向冰台前裙板（霜玉青瓷） -->' +
      '<polygon points="8,124 424,124 416,148 16,148" fill="#A9C9D2" stroke="#3F5660" stroke-width="2" stroke-linejoin="round" />' +
      '<line x1="14" y1="136" x2="418" y2="136" stroke="#84AAB6" stroke-width="1.6" />' +
      '<!-- 大横向冰台透视顶面边框 -->' +
      '<polygon points="18,12 414,12 426,124 6,124" fill="#DDF1F6" stroke="#3F5660" stroke-width="2.2" stroke-linejoin="round" />' +
      '<!-- 顶部左侧：古风手摇铜刨冰机微缩剪影（纯装饰不挡槽） -->' +
      '<g transform="translate(22, 1)" opacity="0.92">' +
      '<rect x="4" y="6" width="18" height="11" rx="3" fill="#C9A270" stroke="#5E4428" stroke-width="1.4" />' +
      '<circle cx="25" cy="9" r="4.5" fill="none" stroke="#5E4428" stroke-width="1.4" />' +
      '<line x1="25" y1="9" x2="31" y2="6" stroke="#5E4428" stroke-width="1.5" stroke-linecap="round" />' +
      '</g>' +
      '<!-- 顶部右侧：三色琉璃果浆瓶剪影 -->' +
      '<g transform="translate(362, 1)" opacity="0.92">' +
      '<rect x="2" y="5" width="9" height="12" rx="2.5" fill="#F2A4B4" stroke="#5A4650" stroke-width="1.2" />' +
      '<rect x="14" y="4" width="9" height="13" rx="2.5" fill="#9FD4B8" stroke="#445C50" stroke-width="1.2" />' +
      '<rect x="26" y="5" width="9" height="12" rx="2.5" fill="#F4CC78" stroke="#6B5630" stroke-width="1.2" />' +
      '</g>' +
      '<!-- 横贯全宽的凹陷碎冰寒槽 -->' +
      '<polygon points="28,20 404,20 412,115 20,115" fill="#C2E4EE" stroke="#5C8594" stroke-width="1.8" stroke-linejoin="round" />' +
      '<polygon points="34,26 398,26 404,109 28,109" fill="#E6F6FA" opacity="0.82" />' +
      '<!-- 槽底手绘半透明碎冰块与冰裂纹 -->' +
      '<g fill="#FFFFFF" stroke="#9AC3D1" stroke-width="1.1" opacity="0.82">' +
      '<rect x="44" y="32" width="16" height="13" rx="3" transform="rotate(-11 52 38)" />' +
      '<rect x="136" y="88" width="17" height="13" rx="3" transform="rotate(12 144 94)" />' +
      '<rect x="218" y="30" width="16" height="14" rx="3" transform="rotate(8 226 37)" />' +
      '<rect x="296" y="86" width="18" height="13" rx="3" transform="rotate(-14 305 92)" />' +
      '<rect x="366" y="34" width="15" height="13" rx="3" transform="rotate(15 373 40)" />' +
      '</g>' +
      '<path d="M40,68 Q130,62 216,68 T392,68" fill="none" stroke="#99C2D0" stroke-width="1.2" stroke-dasharray="6 5" opacity="0.65" />' +
      '<!-- 8 处冰碗位微光虚线冷圈（4列x2行） -->' +
      '<g fill="none" stroke="#85B3C2" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.72">' +
      '<ellipse cx="76" cy="48" rx="28" ry="14" /><ellipse cx="169" cy="48" rx="28" ry="14" />' +
      '<ellipse cx="263" cy="48" rx="28" ry="14" /><ellipse cx="356" cy="48" rx="28" ry="14" />' +
      '<ellipse cx="76" cy="91" rx="28" ry="14" /><ellipse cx="169" cy="91" rx="28" ry="14" />' +
      '<ellipse cx="263" cy="91" rx="28" ry="14" /><ellipse cx="356" cy="91" rx="28" ry="14" />' +
      '</g>' +
      '<!-- 台沿高光 -->' +
      '<path d="M18,12 L6,124 M414,12 L426,124" stroke="#FFFFFF" stroke-width="2.6" fill="none" opacity="0.85" />' +
      '<!-- 前裙板铭牌 -->' +
      '<rect x="134" y="128" width="164" height="17" rx="8" fill="#F0FAFC" stroke="#5C8594" stroke-width="1.2" />' +
      '<text x="216" y="140" font-size="10.5" fill="#35515C" font-weight="bold" text-anchor="middle">凌阴寒玉大冰台 · 现刨冰沙</text>' +
      '</svg>' +
      '<div class="shavedice-slots-layer">' +
      '<div class="shavedice-slot" data-islot="0"></div>' +
      '<div class="shavedice-slot" data-islot="1"></div>' +
      '<div class="shavedice-slot" data-islot="2"></div>' +
      '<div class="shavedice-slot" data-islot="3"></div>' +
      '<div class="shavedice-slot" data-islot="4"></div>' +
      '<div class="shavedice-slot" data-islot="5"></div>' +
      '<div class="shavedice-slot" data-islot="6"></div>' +
      '<div class="shavedice-slot" data-islot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     3.7 古法点心坊 · 左「竹编热蒸笼」+ 右「紫檀点心橱」（各 4 槽，共 8 槽 + WebAudio 竹木轻叩/暖铃音效）
     ========================================================================= */
  function playPastrySound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      if (kind === "place") {
        // 竹笼木屉轻叩声
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(340, now);
        o.frequency.exponentialRampToValueAtTime(190, now + 0.08);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now);
        o.stop(now + 0.1);
      } else if (kind === "ready") {
        // 温润木鱼暖铃双音
        var notes = [659.25, 880.0];
        for (var i = 0; i < notes.length; i++) {
          var osc = ctx.createOscillator();
          var gn = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(notes[i], now + i * 0.065);
          gn.gain.setValueAtTime(0.08, now + i * 0.065);
          gn.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.22);
          osc.connect(gn);
          gn.connect(ctx.destination);
          osc.start(now + i * 0.065);
          osc.stop(now + i * 0.065 + 0.23);
        }
      } else {
        // 青瓷小碟上盘轻脆声
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = "sine";
        o2.frequency.setValueAtTime(987.77, now);
        o2.frequency.exponentialRampToValueAtTime(1318.51, now + 0.09);
        g2.gain.setValueAtTime(0.075, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        o2.connect(g2);
        g2.connect(ctx.destination);
        o2.start(now);
        o2.stop(now + 0.13);
      }
    } catch (_) { }
  }

  function buildPastryStationsHTML() {
    return '' +
      '<div class="drink-station-box pastry-station-box">' +
      '<canvas class="drink-effect-canvas" id="pastry-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 底层柔影与蒸笼底座 -->' +
      '<ellipse cx="105" cy="144" rx="84" ry="11" fill="#5A4232" opacity="0.24" />' +
      '<path d="M26,74 L32,126 Q105,146 178,126 L184,74 Z" fill="#D4B07A" stroke="#6B4C2A" stroke-width="2.2" stroke-linejoin="round" />' +
      '<path d="M29,94 Q105,112 181,94 M31,112 Q105,130 179,112" fill="none" stroke="#A67E46" stroke-width="2" />' +
      '<!-- 左右竹编提耳 -->' +
      '<path d="M26,78 Q12,78 14,94 Q16,108 30,104" fill="none" stroke="#8C6634" stroke-width="4" stroke-linecap="round" />' +
      '<path d="M184,78 Q198,78 196,94 Q194,108 180,104" fill="none" stroke="#8C6634" stroke-width="4" stroke-linecap="round" />' +
      '<!-- 蒸笼敞口内膛与竹屉网格 -->' +
      '<ellipse cx="105" cy="70" rx="80" ry="44" fill="#E9CFA0" stroke="#6B4C2A" stroke-width="2.4" />' +
      '<ellipse cx="105" cy="70" rx="71" ry="37" fill="#F8EBD0" stroke="#B68E56" stroke-width="1.5" />' +
      '<g stroke="#D2B484" stroke-width="1.2" opacity="0.72">' +
      '<line x1="48" y1="54" x2="162" y2="54" /><line x1="40" y1="70" x2="170" y2="70" /><line x1="48" y1="86" x2="162" y2="86" />' +
      '<line x1="76" y1="36" x2="76" y2="104" /><line x1="105" y1="33" x2="105" y2="107" /><line x1="134" y1="36" x2="134" y2="104" />' +
      '</g>' +
      '<!-- 荷叶油纸垫 -->' +
      '<ellipse cx="105" cy="70" rx="56" ry="27" fill="#DCE9D4" stroke="#8FB080" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.82" />' +
      '<text x="105" y="148" font-size="11" fill="#543B22" font-weight="bold" text-anchor="middle">竹编热蒸笼</text>' +
      '</svg>' +
      '<div class="pastry-slots-layer">' +
      '<div class="pastry-slot" data-pslot="0"></div>' +
      '<div class="pastry-slot" data-pslot="1"></div>' +
      '<div class="pastry-slot" data-pslot="2"></div>' +
      '<div class="pastry-slot" data-pslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box pastry-station-box">' +
      '<canvas class="drink-effect-canvas" id="pastry-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 紫檀木雕花点心橱底座 -->' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#6E4A42" stroke="#3E2520" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#6E4A42" stroke="#3E2520" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#8C6258" stroke="#3E2520" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#6B4840" stroke-width="1.8" />' +
      '<!-- 橱面紫檀木框与暖光宣纸衬垫 -->' +
      '<polygon points="16,10 194,10 206,126 4,126" fill="#A67B6E" stroke="#3E2520" stroke-width="2.2" />' +
      '<polygon points="24,18 186,18 194,116 16,116" fill="#FBF4E6" stroke="#7A5248" stroke-width="1.8" />' +
      '<!-- 宣纸暗纹菱格与金边花角 -->' +
      '<path d="M28,67 L182,67 M105,22 L105,112" stroke="#E2D2BA" stroke-width="1.2" stroke-dasharray="4 3" />' +
      '<g fill="none" stroke="#CFA664" stroke-width="1.4" opacity="0.85">' +
      '<path d="M28,28 L38,28 L38,22 M182,28 L172,28 L172,22" />' +
      '<path d="M24,106 L34,106 L34,112 M186,106 L176,106 L176,112" />' +
      '</g>' +
      '<circle cx="64" cy="44" r="16" fill="none" stroke="#DEC5A0" stroke-width="1.1" stroke-dasharray="3 3" />' +
      '<circle cx="146" cy="44" r="16" fill="none" stroke="#DEC5A0" stroke-width="1.1" stroke-dasharray="3 3" />' +
      '<circle cx="64" cy="92" r="16" fill="none" stroke="#DEC5A0" stroke-width="1.1" stroke-dasharray="3 3" />' +
      '<circle cx="146" cy="92" r="16" fill="none" stroke="#DEC5A0" stroke-width="1.1" stroke-dasharray="3 3" />' +
      '<path d="M16,10 L4,126 M194,10 L206,126" stroke="#E5CBBF" stroke-width="2.2" fill="none" opacity="0.7" />' +
      '<text x="105" y="143" font-size="11" fill="#FFF4E6" font-weight="bold" text-anchor="middle">紫檀点心橱</text>' +
      '</svg>' +
      '<div class="pastry-slots-layer">' +
      '<div class="pastry-slot" data-pslot="4"></div>' +
      '<div class="pastry-slot" data-pslot="5"></div>' +
      '<div class="pastry-slot" data-pslot="6"></div>' +
      '<div class="pastry-slot" data-pslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  function playKitchenSound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      if (kind === "sizzle") {
        var bufSize = Math.floor(ctx.sampleRate * 0.16);
        var buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.42));
        }
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(2600, now);
        bp.Q.value = 1.4;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        src.connect(bp); bp.connect(g); g.connect(ctx.destination);
        src.start(now);
      } else if (kind === "simmer") {
        [0, 0.09].forEach(function (off, idx) {
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(idx === 0 ? 220 : 285, now + off);
          osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 340 : 410, now + off + 0.08);
          g.gain.setValueAtTime(0.08, now + off);
          g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.09);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(now + off);
          osc.stop(now + off + 0.10);
        });
      } else if (kind === "ready") {
        [0, 0.07].forEach(function (off, idx) {
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(idx === 0 ? 880 : 1175, now + off);
          g.gain.setValueAtTime(0.09, now + off);
          g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.16);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(now + off);
          osc.stop(now + off + 0.17);
        });
      } else {
        var osc2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(660, now);
        osc2.frequency.exponentialRampToValueAtTime(990, now + 0.09);
        g2.gain.setValueAtTime(0.08, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc2.connect(g2); g2.connect(ctx.destination);
        osc2.start(now);
        osc2.stop(now + 0.13);
      }
    } catch (_) { }
  }

  function buildKitchenStationsHTML() {
    return '' +
      '<div class="drink-station-box kitchen-station-box">' +
      '<canvas class="drink-effect-canvas" id="kitchen-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 左台：青砖铁镬猛火灶 -->' +
      '<rect x="18" y="146" width="16" height="9" rx="2" fill="#525A62" stroke="#2D3338" stroke-width="1.8" />' +
      '<rect x="176" y="146" width="16" height="9" rx="2" fill="#525A62" stroke="#2D3338" stroke-width="1.8" />' +
      '<polygon points="8,124 202,124 196,148 14,148" fill="#7D868E" stroke="#363D44" stroke-width="2" />' +
      '<line x1="12" y1="136" x2="198" y2="136" stroke="#5A636B" stroke-width="1.5" />' +
      '<!-- 灶面青石台 -->' +
      '<polygon points="16,12 194,12 204,124 6,124" fill="#A5AEB6" stroke="#363D44" stroke-width="2.2" />' +
      '<polygon points="24,18 186,18 194,116 16,116" fill="#CBD2D8" stroke="#6E7882" stroke-width="1.4" />' +
      '<!-- 旺火灶眼与橘红火光 -->' +
      '<ellipse cx="105" cy="70" rx="76" ry="44" fill="#E87A48" opacity="0.26" />' +
      '<ellipse cx="105" cy="68" rx="72" ry="41" fill="#3B3836" stroke="#1E1C1A" stroke-width="2.6" />' +
      '<ellipse cx="105" cy="67" rx="63" ry="34" fill="#4C4845" stroke="#6E6762" stroke-width="1.5" />' +
      '<ellipse cx="105" cy="67" rx="44" ry="22" fill="#5D5650" opacity="0.72" />' +
      '<!-- 铁镬双木耳 -->' +
      '<path d="M31,64 Q16,62 17,72 Q18,80 33,76" fill="none" stroke="#7A4F30" stroke-width="5.2" stroke-linecap="round" />' +
      '<path d="M179,64 Q194,62 193,72 Q192,80 177,76" fill="none" stroke="#7A4F30" stroke-width="5.2" stroke-linecap="round" />' +
      '<!-- 锅边暖火高光弧 -->' +
      '<path d="M52,92 Q105,108 158,92" fill="none" stroke="#F49B54" stroke-width="2.2" stroke-linecap="round" opacity="0.75" />' +
      '<text x="105" y="143" font-size="11" fill="#FFF7EE" font-weight="bold" text-anchor="middle">青砖铁镬猛火灶</text>' +
      '</svg>' +
      '<div class="kitchen-slots-layer">' +
      '<div class="kitchen-slot" data-wslot="0"></div>' +
      '<div class="kitchen-slot" data-wslot="1"></div>' +
      '<div class="kitchen-slot" data-wslot="2"></div>' +
      '<div class="kitchen-slot" data-wslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box kitchen-station-box">' +
      '<canvas class="drink-effect-canvas" id="kitchen-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 右台：楠木暖盅保鲜柜 -->' +
      '<rect x="20" y="146" width="16" height="9" rx="2" fill="#78523A" stroke="#422B1D" stroke-width="1.8" />' +
      '<rect x="174" y="146" width="16" height="9" rx="2" fill="#78523A" stroke="#422B1D" stroke-width="1.8" />' +
      '<polygon points="8,124 202,124 196,148 14,148" fill="#9E7152" stroke="#422B1D" stroke-width="2" />' +
      '<line x1="12" y1="136" x2="198" y2="136" stroke="#7A5339" stroke-width="1.5" />' +
      '<!-- 楠木传菜暖台框与青石温板 -->' +
      '<polygon points="16,12 194,12 204,124 6,124" fill="#B88966" stroke="#422B1D" stroke-width="2.2" />' +
      '<polygon points="24,18 186,18 194,116 16,116" fill="#F8EFE2" stroke="#8C6245" stroke-width="1.6" />' +
      '<!-- 四格青瓷暖盅托位 -->' +
      '<path d="M26,67 L184,67 M105,22 L105,112" stroke="#DFC9AE" stroke-width="1.2" stroke-dasharray="4 3" />' +
      '<circle cx="64" cy="44" r="18" fill="#E9F0EA" stroke="#9EB6A4" stroke-width="1.5" />' +
      '<circle cx="146" cy="44" r="18" fill="#E9F0EA" stroke="#9EB6A4" stroke-width="1.5" />' +
      '<circle cx="64" cy="91" r="18" fill="#E9F0EA" stroke="#9EB6A4" stroke-width="1.5" />' +
      '<circle cx="146" cy="91" r="18" fill="#E9F0EA" stroke="#9EB6A4" stroke-width="1.5" />' +
      '<g fill="none" stroke="#CFA664" stroke-width="1.4" opacity="0.82">' +
      '<path d="M28,28 L38,28 L38,22 M182,28 L172,28 L172,22" />' +
      '<path d="M24,106 L34,106 L34,112 M186,106 L176,106 L176,112" />' +
      '</g>' +
      '<text x="105" y="143" font-size="11" fill="#FFF7EE" font-weight="bold" text-anchor="middle">楠木暖盅保鲜柜</text>' +
      '</svg>' +
      '<div class="kitchen-slots-layer">' +
      '<div class="kitchen-slot" data-wslot="4"></div>' +
      '<div class="kitchen-slot" data-wslot="5"></div>' +
      '<div class="kitchen-slot" data-wslot="6"></div>' +
      '<div class="kitchen-slot" data-wslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  function playSauceSound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      if (kind === "seal") {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(195, now);
        osc.frequency.exponentialRampToValueAtTime(112, now + 0.11);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.14);
      } else if (kind === "scoop") {
        var oscS = ctx.createOscillator();
        var gS = ctx.createGain();
        oscS.type = "sine";
        oscS.frequency.setValueAtTime(240, now);
        oscS.frequency.exponentialRampToValueAtTime(420, now + 0.10);
        gS.gain.setValueAtTime(0.09, now);
        gS.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        oscS.connect(gS); gS.connect(ctx.destination);
        oscS.start(now); oscS.stop(now + 0.13);
      } else if (kind === "ready") {
        [0, 0.08].forEach(function (off, idx) {
          var o = ctx.createOscillator();
          var gR = ctx.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(idx === 0 ? 784 : 1046, now + off);
          gR.gain.setValueAtTime(0.09, now + off);
          gR.gain.exponentialRampToValueAtTime(0.001, now + off + 0.18);
          o.connect(gR); gR.connect(ctx.destination);
          o.start(now + off); o.stop(now + off + 0.19);
        });
      } else {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = "sine";
        o2.frequency.setValueAtTime(720, now);
        o2.frequency.exponentialRampToValueAtTime(1080, now + 0.08);
        g2.gain.setValueAtTime(0.08, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        o2.connect(g2); g2.connect(ctx.destination);
        o2.start(now); o2.stop(now + 0.12);
      }
    } catch (_) { }
  }

  function buildSauceStationsHTML() {
    return '' +
      '<div class="drink-station-box sauce-station-box">' +
      '<canvas class="drink-effect-canvas" id="sauce-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 左台：朱砂红泥封坛台 -->' +
      '<rect x="18" y="146" width="16" height="9" rx="2" fill="#5D3A34" stroke="#361E1A" stroke-width="1.8" />' +
      '<rect x="176" y="146" width="16" height="9" rx="2" fill="#5D3A34" stroke="#361E1A" stroke-width="1.8" />' +
      '<polygon points="8,124 202,124 196,148 14,148" fill="#8C5448" stroke="#361E1A" stroke-width="2" />' +
      '<line x1="12" y1="136" x2="198" y2="136" stroke="#6E3F35" stroke-width="1.5" />' +
      '<polygon points="16,12 194,12 204,124 6,124" fill="#B57464" stroke="#361E1A" stroke-width="2.2" />' +
      '<polygon points="24,18 186,18 194,116 16,116" fill="#F8EEE6" stroke="#8C5448" stroke-width="1.6" />' +
      '<!-- 四格红泥封坛印盘 -->' +
      '<path d="M26,67 L184,67 M105,22 L105,112" stroke="#E2C6BA" stroke-width="1.2" stroke-dasharray="4 3" />' +
      '<circle cx="64" cy="44" r="18" fill="#F3DDD4" stroke="#B85642" stroke-width="1.6" />' +
      '<circle cx="146" cy="44" r="18" fill="#F3DDD4" stroke="#B85642" stroke-width="1.6" />' +
      '<circle cx="64" cy="91" r="18" fill="#F3DDD4" stroke="#B85642" stroke-width="1.6" />' +
      '<circle cx="146" cy="91" r="18" fill="#F3DDD4" stroke="#B85642" stroke-width="1.6" />' +
      '<circle cx="64" cy="44" r="11" fill="none" stroke="#CFA664" stroke-width="1.1" stroke-dasharray="3 2.5" />' +
      '<circle cx="146" cy="44" r="11" fill="none" stroke="#CFA664" stroke-width="1.1" stroke-dasharray="3 2.5" />' +
      '<circle cx="64" cy="91" r="11" fill="none" stroke="#CFA664" stroke-width="1.1" stroke-dasharray="3 2.5" />' +
      '<circle cx="146" cy="91" r="11" fill="none" stroke="#CFA664" stroke-width="1.1" stroke-dasharray="3 2.5" />' +
      '<text x="105" y="143" font-size="11" fill="#FFF7EE" font-weight="bold" text-anchor="middle">朱砂红泥封坛台</text>' +
      '</svg>' +
      '<div class="sauce-slots-layer">' +
      '<div class="sauce-slot" data-sslot="0"></div>' +
      '<div class="sauce-slot" data-sslot="1"></div>' +
      '<div class="sauce-slot" data-sslot="2"></div>' +
      '<div class="sauce-slot" data-sslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box sauce-station-box">' +
      '<canvas class="drink-effect-canvas" id="sauce-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<!-- 右台：青釉酱瓮试味架 -->' +
      '<rect x="20" y="146" width="16" height="9" rx="2" fill="#465852" stroke="#23302C" stroke-width="1.8" />' +
      '<rect x="174" y="146" width="16" height="9" rx="2" fill="#465852" stroke="#23302C" stroke-width="1.8" />' +
      '<polygon points="8,124 202,124 196,148 14,148" fill="#688078" stroke="#23302C" stroke-width="2" />' +
      '<line x1="12" y1="136" x2="198" y2="136" stroke="#4D635C" stroke-width="1.5" />' +
      '<polygon points="16,12 194,12 204,124 6,124" fill="#8EA89E" stroke="#23302C" stroke-width="2.2" />' +
      '<polygon points="24,18 186,18 194,116 16,116" fill="#F2F6F3" stroke="#627B72" stroke-width="1.6" />' +
      '<path d="M26,67 L184,67 M105,22 L105,112" stroke="#CDDCD5" stroke-width="1.2" stroke-dasharray="4 3" />' +
      '<circle cx="64" cy="44" r="18" fill="#E3EFEA" stroke="#7A9E90" stroke-width="1.5" />' +
      '<circle cx="146" cy="44" r="18" fill="#E3EFEA" stroke="#7A9E90" stroke-width="1.5" />' +
      '<circle cx="64" cy="91" r="18" fill="#E3EFEA" stroke="#7A9E90" stroke-width="1.5" />' +
      '<circle cx="146" cy="91" r="18" fill="#E3EFEA" stroke="#7A9E90" stroke-width="1.5" />' +
      '<text x="105" y="143" font-size="11" fill="#FFF7EE" font-weight="bold" text-anchor="middle">青釉酱瓮试味架</text>' +
      '</svg>' +
      '<div class="sauce-slots-layer">' +
      '<div class="sauce-slot" data-sslot="4"></div>' +
      '<div class="sauce-slot" data-sslot="5"></div>' +
      '<div class="sauce-slot" data-sslot="6"></div>' +
      '<div class="sauce-slot" data-sslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     4. 糖葫芦透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方/描述动态矢量重绘）
     ========================================================================= */
  var THL_COLOR_MAP = {
    strawberry: { fill: "#E04A52", stroke: "#8A1E26", shape: "berry" },
    hawthorn: { fill: "#C93438", stroke: "#6E181C", shape: "round" },
    green_grape: { fill: "#95C968", stroke: "#48742B", shape: "oval" },
    purple_grape: { fill: "#7A5299", stroke: "#422759", shape: "oval" },
    tangerine_seg: { fill: "#F0953C", stroke: "#995216", shape: "round" },
    kiwi_slice: { fill: "#78B852", stroke: "#3F6E24", shape: "round" },
    dragonfruit_wedge: { fill: "#E3528A", stroke: "#8A224B", shape: "round" },
    pineapple_chunk: { fill: "#F2C84B", stroke: "#9E7818", shape: "cube" },
    blueberry: { fill: "#4F6AA8", stroke: "#283966", shape: "round" },
    milk_skin_fold: { fill: "#FBF1DC", stroke: "#B89870", shape: "cube" },
    milk_skin_roll: { fill: "#F8EBD0", stroke: "#B29068", shape: "cube" },
    hawthorn_milk: { fill: "#D9565A", stroke: "#82262A", shape: "round" },
    cheese_cube: { fill: "#F7D97A", stroke: "#A88428", shape: "cube" },
    glutinous_ball: { fill: "#FAF6EE", stroke: "#B5A898", shape: "round" },
    osmanthus_cake: { fill: "#F3D28B", stroke: "#A67C32", shape: "cube" },
    red_date_walnut: { fill: "#8C3B34", stroke: "#4D1B18", shape: "oval" },
    marshmallow_twist: { fill: "#F6C8D6", stroke: "#B8788E", shape: "cube" }
  };

  function parseTanghuluPalette(item) {
    var r = (item && item.recipe && typeof item.recipe === "object") ? item.recipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var fruits = [];
    if (Array.isArray(r.ingredientIds) && r.ingredientIds.length > 0) {
      for (var i = 0; i < Math.min(5, r.ingredientIds.length); i++) {
        fruits.push(THL_COLOR_MAP[r.ingredientIds[i]] || THL_COLOR_MAP.hawthorn);
      }
    } else {
      if (/草莓|红颜/.test(text)) fruits.push(THL_COLOR_MAP.strawberry);
      if (/青提|晴王|猕猴桃/.test(text)) fruits.push(THL_COLOR_MAP.green_grape);
      if (/葡萄|蓝莓/.test(text)) fruits.push(THL_COLOR_MAP.purple_grape);
      if (/奶皮|糯米|芝士|奶酪/.test(text)) fruits.push(THL_COLOR_MAP.milk_skin_fold);
      if (/橘|橙|凤梨|桂花/.test(text)) fruits.push(THL_COLOR_MAP.tangerine_seg);
      if (/山楂|红果/.test(text)) fruits.push(THL_COLOR_MAP.hawthorn);
      while (fruits.length < 4) {
        fruits.push(fruits.length % 2 === 0 ? THL_COLOR_MAP.strawberry : THL_COLOR_MAP.hawthorn);
      }
      fruits = fruits.slice(0, 4);
    }
    var glazeColor = "#FFF8E6";
    if (r.coatingId === "amber" || /琥珀|焦糖/.test(text)) glazeColor = "#F5B85B";
    else if (r.coatingId === "brown_sugar" || /红糖|黑糖/.test(text)) glazeColor = "#B86436";
    else if (r.coatingId === "strawberry" || /粉晶|草莓糖/.test(text)) glazeColor = "#F6A6B8";
    else if (r.coatingId === "blueberry" || /星空|蓝莓糖/.test(text)) glazeColor = "#9CB2E8";
    return { fruits: fruits, glazeColor: glazeColor };
  }

  function getCraftTanghuluHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-skewer-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "糖葫芦") + '">';
    }
    var pal = parseTanghuluPalette(item);
    var count = pal.fruits.length;
    var stepY = count >= 5 ? 19 : 23;
    var startY = count >= 5 ? 24 : 28;
    var bodies = "";
    for (var i = 0; i < count; i++) {
      var f = pal.fruits[i];
      var cy = startY + i * stepY;
      if (f.shape === "cube") {
        bodies += '<rect x="19" y="' + (cy - 9) + '" width="22" height="18" rx="5" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      } else if (f.shape === "oval") {
        bodies += '<ellipse cx="30" cy="' + cy + '" rx="10.5" ry="11.5" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      } else {
        bodies += '<circle cx="30" cy="' + cy + '" r="10.8" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      }
      bodies += '<circle cx="26" cy="' + (cy - 4) + '" r="2.8" fill="#FFFFFF" opacity="0.82"/>';
    }
    return '' +
      '<svg viewBox="0 0 60 140">' +
      '<line x1="30" y1="7" x2="30" y2="134" stroke="#C89B5B" stroke-width="3.4" stroke-linecap="round"/>' +
      '<rect x="27.5" y="114" width="5" height="18" rx="2" fill="#B58446"/>' +
      bodies +
      '<path d="M18,22 Q13,44 18,66 Q14,88 19,106" fill="none" stroke="' + pal.glazeColor + '" stroke-width="2.2" stroke-opacity="0.78" stroke-linecap="round"/>' +
      '<path d="M41,26 Q45,48 41,70 Q44,88 40,104" fill="none" stroke="' + pal.glazeColor + '" stroke-width="1.4" stroke-opacity="0.58" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* =========================================================================
     5. 蛋糕透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方/描述动态矢量重绘）
     ========================================================================= */
  function parseCakePalette(item) {
    var r = (item && item.recipe && typeof item.recipe === "object") ? item.recipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var body = "#FFF6EC";
    var top = "#FFFDF8";
    var drip = "#F2B8C2";
    var berry = "#D94E52";

    var fc = r.frostingColorId || "";
    if (fc === "blush" || /粉|草莓|树莓|胭脂|洛神|桃/.test(text)) { body = "#FAD8DF"; top = "#FCE7EC"; drip = "#E47E96"; }
    else if (fc === "pistachio" || /抹茶|开心果|青梅|竹|薄荷/.test(text)) { body = "#DCECD2"; top = "#EAF4E2"; drip = "#86B572"; }
    else if (fc === "taro" || /芋泥|紫|葡萄|紫苏/.test(text)) { body = "#E4D8F0"; top = "#EFE8F7"; drip = "#9E82C4"; }
    else if (fc === "cocoa" || /可可|巧|黑糖|摩卡|乌梅/.test(text)) { body = "#D9B8A6"; top = "#E8CFC0"; drip = "#6E4234"; }
    else if (fc === "butter" || /焦糖|芒|崖蜜|桂花|黄/.test(text)) { body = "#FBE9C4"; top = "#FDF2DA"; drip = "#D99442"; }

    if (r.dripGlazeId === "dark_choco" || /黑巧|甘纳许/.test(text)) drip = "#663B2E";
    else if (r.dripGlazeId === "matcha_glaze" || /抹茶淋面/.test(text)) drip = "#7BA866";
    else if (r.dripGlazeId === "caramel" || /焦糖淋|桂花蜜/.test(text)) drip = "#D68E3C";
    else if (r.dripGlazeId === "white_choco" || /白巧|牛乳/.test(text)) drip = "#FFFDF8";

    if (/蓝莓|石榴/.test(text)) berry = "#5368A6";
    else if (/芒|枇杷|橘/.test(text)) berry = "#EE9A3A";
    else if (/无花果|紫/.test(text)) berry = "#8C4D72";

    return { body: body, top: top, drip: drip, berry: berry };
  }

  function getCraftCakeHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-cake-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "蛋糕") + '">';
    }
    var p = parseCakePalette(item);
    return '' +
      '<svg viewBox="0 0 88 96">' +
      '<!-- 瓷盘底座 -->' +
      '<ellipse cx="44" cy="83" rx="34" ry="8" fill="#EFE4DA" stroke="#6E535F" stroke-width="1.6"/>' +
      '<ellipse cx="44" cy="81" rx="28" ry="5" fill="#FFF9F2" opacity="0.8"/>' +
      '<!-- 底层蛋糕 -->' +
      '<rect x="15" y="48" width="58" height="31" rx="9" fill="' + p.body + '" stroke="#73535A" stroke-width="1.8"/>' +
      '<!-- 淋面滴落 -->' +
      '<path d="M15,55 Q21,66 27,57 Q33,69 39,58 Q45,67 51,57 Q57,68 63,57 Q68,64 73,55 L73,48 L15,48 Z" fill="' + p.drip + '" opacity="0.9"/>' +
      '<!-- 上层奶油顶 -->' +
      '<rect x="23" y="30" width="42" height="20" rx="7" fill="' + p.top + '" stroke="#73535A" stroke-width="1.6"/>' +
      '<!-- 裱花奶油珠边 -->' +
      '<circle cx="23" cy="49" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="33" cy="50" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="44" cy="50.5" r="3.6" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="55" cy="50" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="65" cy="49" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<!-- 顶面鲜果与薄荷叶 -->' +
      '<ellipse cx="36" cy="27" rx="5.5" ry="3" transform="rotate(-24 36 27)" fill="#7EB56E" stroke="#456E38" stroke-width="1"/>' +
      '<ellipse cx="52" cy="27" rx="5.5" ry="3" transform="rotate(24 52 27)" fill="#7EB56E" stroke="#456E38" stroke-width="1"/>' +
      '<circle cx="34" cy="28" r="5" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.2"/>' +
      '<circle cx="54" cy="28" r="5" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.2"/>' +
      '<circle cx="44" cy="23" r="6" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.3"/>' +
      '<circle cx="42" cy="21" r="1.8" fill="#FFFFFF" opacity="0.85"/>' +
      '<!-- 食用金箔点缀 -->' +
      '<circle cx="29" cy="38" r="1.4" fill="#E8B94A"/>' +
      '<circle cx="58" cy="39" r="1.4" fill="#E8B94A"/>' +
      '</svg>';
  }

  /* =========================================================================
     5.2 糖果透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方动态矢量重绘）
     ========================================================================= */
  function parseCandyPalette(item) {
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var c1 = "#F2A7B5", c2 = "#FFF2E2", wrap = "#E58B9D";
    if (/抹茶|青柠|薄荷|翡翠/.test(text)) { c1 = "#8CC49E"; c2 = "#EBF7EC"; wrap = "#68A47B"; }
    else if (/星海|蓝|蝶豆|冰晶/.test(text)) { c1 = "#8AB8DC"; c2 = "#EAF4FC"; wrap = "#5E92BF"; }
    else if (/巧|可可|榛子|焦糖/.test(text)) { c1 = "#8E5D46"; c2 = "#E8C9B0"; wrap = "#6A4230"; }
    else if (/柠檬|芒|金|琥珀|桂/.test(text)) { c1 = "#F0C36A"; c2 = "#FFF6DF"; wrap = "#D69D3A"; }
    else if (/薰衣草|紫|葡萄|蓝莓/.test(text)) { c1 = "#B79CD4"; c2 = "#F3ECFA"; wrap = "#8D70B0"; }
    return { c1: c1, c2: c2, wrap: wrap };
  }

  function getCraftCandyHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-candy-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "糖果") + '">';
    }
    var p = parseCandyPalette(item);
    return '' +
      '<svg viewBox="0 0 88 88">' +
      '<!-- 左侧扭结糖纸 -->' +
      '<path d="M23,44 L7,31 L11,44 L7,57 Z" fill="' + p.wrap + '" opacity="0.82" stroke="#6B4650" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<!-- 右侧扭结糖纸 -->' +
      '<path d="M65,44 L81,31 L77,44 L81,57 Z" fill="' + p.wrap + '" opacity="0.82" stroke="#6B4650" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<!-- 晶莹糖体 -->' +
      '<rect x="20" y="23" width="48" height="42" rx="18" fill="' + p.c1 + '" stroke="#6B4650" stroke-width="1.8"/>' +
      '<path d="M26,44 Q36,30 46,44 Q56,58 64,44" fill="none" stroke="' + p.c2 + '" stroke-width="4.5" stroke-linecap="round" opacity="0.85"/>' +
      '<ellipse cx="36" cy="33" rx="9" ry="4" transform="rotate(-14 36 33)" fill="#FFFFFF" opacity="0.72"/>' +
      '<circle cx="55" cy="34" r="2.2" fill="#F2C85B"/>' +
      '<circle cx="52" cy="54" r="1.8" fill="#FFFDF9" opacity="0.9"/>' +
      '</svg>';
  }

  /* =========================================================================
     5.3 冰沙透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方动态矢量重绘）
     ========================================================================= */
  function parseShavedIcePalette(item) {
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var syrup = "#F28B9C", ice = "#FFF7FA", bowl = "#C7E2EA", top = "#FFFDF8";
    if (/抹茶|青提|薄荷|青柠|翡翠|竹/.test(text)) { syrup = "#7BB874"; ice = "#F1FAF0"; bowl = "#D4E4DA"; }
    else if (/芒|柠|桂|橙|蜜|黄|凤梨/.test(text)) { syrup = "#F2B649"; ice = "#FFF9EA"; bowl = "#E8DFD0"; }
    else if (/蓝|海|蝶豆|冰晶|薄荷蓝|星/.test(text)) { syrup = "#6CAEE0"; ice = "#EEF8FF"; bowl = "#CFE2F2"; }
    else if (/紫|葡萄|芋|桑葚|蓝莓/.test(text)) { syrup = "#9F7BC9"; ice = "#F7F1FC"; bowl = "#DDD5EA"; }
    else if (/可可|巧|黑糖|红豆|乌梅/.test(text)) { syrup = "#8C5A44"; ice = "#F8EFEA"; bowl = "#DFCFC6"; }
    return { syrup: syrup, ice: ice, bowl: bowl, top: top };
  }

  function getCraftShavedIceHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-shavedice-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "冰沙") + '">';
    }
    var p = parseShavedIcePalette(item);
    return '' +
      '<svg viewBox="0 0 88 96">' +
      '<!-- 琉璃冰碗底座 -->' +
      '<ellipse cx="44" cy="86" rx="20" ry="5" fill="#9BBCC7" stroke="#425C66" stroke-width="1.5"/>' +
      '<path d="M35,76 L32,85 L56,85 L53,76 Z" fill="' + p.bowl + '" stroke="#425C66" stroke-width="1.5"/>' +
      '<path d="M14,54 Q18,78 44,80 Q70,78 74,54 Z" fill="' + p.bowl + '" stroke="#425C66" stroke-width="1.8"/>' +
      '<!-- 绵密刨冰山 -->' +
      '<path d="M16,54 Q20,24 44,18 Q68,24 72,54 Z" fill="' + p.ice + '" stroke="#5D7882" stroke-width="1.6"/>' +
      '<!-- 鲜果淋浆与滴落 -->' +
      '<path d="M22,42 Q28,22 44,18 Q60,22 66,42 Q58,50 52,41 Q45,52 38,42 Q30,50 22,42 Z" fill="' + p.syrup + '" opacity="0.88"/>' +
      '<!-- 厚奶盖与顶果 -->' +
      '<path d="M31,26 Q44,14 57,26 Q49,31 44,27 Q39,31 31,26 Z" fill="' + p.top + '" stroke="#C2B5BC" stroke-width="1"/>' +
      '<circle cx="44" cy="18" r="5" fill="' + p.syrup + '" stroke="#5E2B36" stroke-width="1.2"/>' +
      '<circle cx="42.5" cy="16.5" r="1.5" fill="#FFFFFF" opacity="0.88"/>' +
      '<ellipse cx="52" cy="19" rx="4.5" ry="2.4" transform="rotate(-24 52 19)" fill="#78B568" stroke="#3F6B34" stroke-width="1"/>' +
      '<!-- 碗口高光 -->' +
      '<ellipse cx="44" cy="54" rx="30" ry="5" fill="none" stroke="#425C66" stroke-width="1.6"/>' +
      '</svg>';
  }

  /* =========================================================================
     5.4 古法点心透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方动态矢量重绘）
     ========================================================================= */
  function parsePastryPalette(item) {
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var body = "#E8D5A8", accent = "#C99642", stamp = "#A84A3A";
    if (/桃花|荷花|樱|粉|红豆|玫瑰|枣/.test(text)) { body = "#F3CDD2"; accent = "#D88290"; stamp = "#9E3B4A"; }
    else if (/绿豆|青团|抹茶|艾草|青梅|竹/.test(text)) { body = "#BFD8AE"; accent = "#7FA66B"; stamp = "#4B6E3A"; }
    else if (/紫薯|芋|山药|兰/.test(text)) { body = "#D8C6E4"; accent = "#9A7CB2"; stamp = "#664882"; }
    else if (/桂花|黄|蛋黄|栗|松子|奶黄/.test(text)) { body = "#F4DC9A"; accent = "#D49E3C"; stamp = "#9C5B20"; }
    else if (/黑芝麻|可可|乌梅|核桃/.test(text)) { body = "#B8A69E"; accent = "#6B564E"; stamp = "#3F2E28"; }
    return { body: body, accent: accent, stamp: stamp };
  }

  function getCraftPastryHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-pastry-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "点心") + '">';
    }
    var p = parsePastryPalette(item);
    return '' +
      '<svg viewBox="0 0 88 88">' +
      '<!-- 花瓣形中式酥点/雕花糕体 -->' +
      '<g stroke="#6B4E42" stroke-width="1.8" stroke-linejoin="round">' +
      '<circle cx="44" cy="24" r="14" fill="' + p.body + '"/>' +
      '<circle cx="62" cy="37" r="14" fill="' + p.body + '"/>' +
      '<circle cx="55" cy="59" r="14" fill="' + p.body + '"/>' +
      '<circle cx="33" cy="59" r="14" fill="' + p.body + '"/>' +
      '<circle cx="26" cy="37" r="14" fill="' + p.body + '"/>' +
      '</g>' +
      '<circle cx="44" cy="44" r="20" fill="' + p.body + '"/>' +
      '<circle cx="44" cy="44" r="13" fill="none" stroke="' + p.accent + '" stroke-width="1.5" stroke-dasharray="3 2.5"/>' +
      '<!-- 朱砂花蕊点印 -->' +
      '<circle cx="44" cy="44" r="4.5" fill="' + p.stamp + '" opacity="0.88"/>' +
      '<circle cx="44" cy="35" r="1.8" fill="' + p.stamp + '" opacity="0.72"/>' +
      '<circle cx="52" cy="41" r="1.8" fill="' + p.stamp + '" opacity="0.72"/>' +
      '<circle cx="49" cy="51" r="1.8" fill="' + p.stamp + '" opacity="0.72"/>' +
      '<circle cx="39" cy="51" r="1.8" fill="' + p.stamp + '" opacity="0.72"/>' +
      '<circle cx="36" cy="41" r="1.8" fill="' + p.stamp + '" opacity="0.72"/>' +
      '</svg>';
  }

  function parseKitchenPalette(item) {
    var r = (item && item.kitchenRecipe && typeof item.kitchenRecipe === "object") ? item.kitchenRecipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "") + " " + (Array.isArray(r.ingredients) ? r.ingredients.join(" ") : "");
    var outer = r.tablewareOuter || "#FABDB6";
    var inner = r.tablewareInner || "#FFFDF9";
    var shape = r.tablewareShape || "round";
    if (!r.tablewareOuter) {
      if (/青花/.test(text)) { outer = "#9DBAE0"; inner = "#F8FBFF"; }
      else if (/原木|木盘/.test(text)) { outer = "#C99A6B"; inner = "#F5E6D3"; }
      else if (/青瓷|汤|煲|羹|面/.test(text)) { outer = "#9CC2B0"; inner = "#EEF7F2"; shape = "bowl"; }
      else if (/便当/.test(text)) { outer = "#C28B59"; inner = "#FAF0E1"; shape = "bento"; }
    }
    var mainColor = "#D96A42";
    var subColor = "#E8B968";
    var vegColor = "#6BA865";
    if (/辣|麻辣|水煮|豆瓣|番茄|茄汁/.test(text)) { mainColor = "#D84D38"; subColor = "#F09B4B"; }
    else if (/青菜|时蔬|清炒|豆腐|菌菇|莲藕/.test(text)) { mainColor = "#7AB56B"; subColor = "#EFE5C8"; }
    else if (/牛肉|红烧|五花肉|鸡翅/.test(text)) { mainColor = "#A85434"; subColor = "#D99252"; }
    else if (/虾|蛤|鱼丸|海鲜/.test(text)) { mainColor = "#EB8366"; subColor = "#F6D9A8"; }
    return { outer: outer, inner: inner, shape: shape, main: mainColor, sub: subColor, veg: vegColor };
  }

  function getCraftKitchenHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-kitchen-sprite" src="' + escHtml(item.spriteDataUrl) + '" alt="' + escHtml(item.name || "小炒") + '" draggable="false" style="width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 3px 4px rgba(74,48,32,0.22));" />';
    }
    var p = parseKitchenPalette(item);
    var plateSvg = p.shape === "bento"
      ? '<rect x="12" y="18" width="64" height="52" rx="9" fill="' + p.outer + '" stroke="#5C4434" stroke-width="2.4"/>' +
        '<rect x="17" y="23" width="54" height="42" rx="6" fill="' + p.inner + '" stroke="#C8B29A" stroke-width="1.3"/>' +
        '<line x1="44" y1="23" x2="44" y2="65" stroke="' + p.outer + '" stroke-width="3"/>'
      : '<circle cx="44" cy="44" r="35" fill="' + p.outer + '" stroke="#5C4434" stroke-width="2.4"/>' +
        '<circle cx="44" cy="44" r="28" fill="' + p.inner + '" stroke="#D8C8B8" stroke-width="1.4"/>';
    return '<svg viewBox="0 0 88 88" width="100%" height="100%" style="display:block;pointer-events:none;">' +
      '<ellipse cx="44" cy="78" rx="28" ry="5" fill="#4A3222" opacity="0.18"/>' +
      plateSvg +
      '<circle cx="35" cy="42" r="9.5" fill="' + p.main + '" stroke="#6B3A26" stroke-width="1.4"/>' +
      '<circle cx="52" cy="40" r="8.5" fill="' + p.sub + '" stroke="#7C562C" stroke-width="1.4"/>' +
      '<circle cx="44" cy="52" r="9" fill="' + p.main + '" stroke="#6B3A26" stroke-width="1.4"/>' +
      '<ellipse cx="32" cy="53" rx="6.5" ry="4.5" fill="' + p.veg + '" stroke="#3E6E3A" stroke-width="1.2"/>' +
      '<ellipse cx="56" cy="51" rx="6.5" ry="4.5" fill="' + p.veg + '" stroke="#3E6E3A" stroke-width="1.2"/>' +
      '<circle cx="43" cy="36" r="2.2" fill="#FFF2D6"/>' +
      '<circle cx="48" cy="47" r="2" fill="#D84030"/>' +
      '<circle cx="38" cy="48" r="1.8" fill="#5CA352"/>' +
      '</svg>';
  }

  function parseSaucePalette(item) {
    var r = (item && item.sauceRecipe && typeof item.sauceRecipe === "object") ? item.sauceRecipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var vessel = r.vesselColor || "#A67C64";
    var rim = r.rimColor || "#855A44";
    var sauce = r.baseColor || "#A83B26";
    if (!r.baseColor) {
      if (/梅|莓|桑葚|山楂|果|蜜/.test(text)) { sauce = "#B83B52"; vessel = "#D6C4B4"; }
      else if (/青椒|葱|韭|青梅|薄荷|芥/.test(text)) { sauce = "#5C8A4B"; vessel = "#94ABA0"; }
      else if (/芝麻|花生|麻酱|蒜|腐乳|菌/.test(text)) { sauce = "#C29258"; vessel = "#B58E6D"; }
      else if (/黑豆|豆豉|老抽|甜面/.test(text)) { sauce = "#4E3024"; vessel = "#8C6954"; }
    }
    return { vessel: vessel, rim: rim, sauce: sauce };
  }

  function getCraftSauceHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-sauce-sprite" src="' + escHtml(item.spriteDataUrl) + '" alt="' + escHtml(item.name || "秘酱") + '" draggable="false" style="width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 3px 4px rgba(74,48,32,0.24));" />';
    }
    var p = parseSaucePalette(item);
    return '<svg viewBox="0 0 88 88" width="100%" height="100%" style="display:block;pointer-events:none;">' +
      '<ellipse cx="44" cy="77" rx="26" ry="5.5" fill="#4A3222" opacity="0.2"/>' +
      '<ellipse cx="44" cy="52" rx="30" ry="26" fill="' + p.vessel + '" stroke="#4E3426" stroke-width="2.4"/>' +
      '<path d="M18,56 Q44,68 70,56" fill="none" stroke="rgba(255,244,225,0.34)" stroke-width="2"/>' +
      '<ellipse cx="44" cy="34" rx="25" ry="12" fill="' + p.rim + '" stroke="#4E3426" stroke-width="2"/>' +
      '<ellipse cx="44" cy="34" rx="20" ry="8.5" fill="' + p.sauce + '"/>' +
      '<ellipse cx="38" cy="32" rx="6" ry="2.4" fill="rgba(255,255,255,0.36)"/>' +
      '<circle cx="48" cy="35" r="2" fill="#FFF2D6"/>' +
      '<circle cx="41" cy="37" r="1.7" fill="#D84030"/>' +
      '<rect x="33" y="54" width="22" height="14" rx="3" fill="#FAF0DC" stroke="#A67C52" stroke-width="1.2"/>' +
      '<line x1="37" y1="61" x2="51" y2="61" stroke="#8C4834" stroke-width="1.6"/>' +
      '</svg>';
  }

  /* =========================================================================
     5.5 历史旧作品海报自动抠图引擎（从已保存海报精确裁切玩家真实作品本体并去背景）
     ========================================================================= */
  var _posterSpriteCache = {};

  function extractTransparentSpriteFromPoster(posterDataUrl, kind) {
    return new Promise(function (resolve) {
      if (!posterDataUrl || typeof document === "undefined") {
        resolve("");
        return;
      }
      var cacheKey = kind + "::" + posterDataUrl.slice(0, 64) + "::" + posterDataUrl.length;
      if (_posterSpriteCache[cacheKey]) {
        resolve(_posterSpriteCache[cacheKey]);
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var iw = img.naturalWidth || img.width;
          var ih = img.naturalHeight || img.height;
          if (!iw || !ih) { resolve(""); return; }

          // 1. 按工坊海报精确版式裁切出“纯食物本体区域”（严格避开标题、外框、印章与底部贺卡）
          var sx, sy, sw, sh;
          if (kind === "cake") {
            sx = Math.round(iw * 0.10);
            sy = Math.round(ih * 0.125);
            sw = Math.round(iw * 0.80);
            sh = Math.round(ih * 0.605);
          } else if (kind === "candy") {
            sx = Math.round(iw * 0.14);
            sy = Math.round(ih * 0.12);
            sw = Math.round(iw * 0.72);
            sh = Math.round(ih * 0.68);
          } else if (kind === "shavedice") {
            // 冰沙手账配方卡：画框主体位于中部 x: 8%~92%, y: 14%~72%（避开顶栏标题与底部签名栏）
            sx = Math.round(iw * 0.08);
            sy = Math.round(ih * 0.14);
            sw = Math.round(iw * 0.84);
            sh = Math.round(ih * 0.58);
          } else if (kind === "pastry") {
            // 古法点心缩略图/藏品卡：核心点心位于画布中央 x: 14%~86%, y: 14%~86%
            sx = Math.round(iw * 0.14);
            sy = Math.round(ih * 0.14);
            sw = Math.round(iw * 0.72);
            sh = Math.round(ih * 0.72);
          } else if (kind === "kitchen") {
            // 中华小厨房：餐盘主体位于画布正中，裁去外围珊瑚粉蕾丝餐垫与边缘留白
            sx = Math.round(iw * 0.19);
            sy = Math.round(ih * 0.12);
            sw = Math.round(iw * 0.62);
            sh = Math.round(ih * 0.76);
          } else if (kind === "sauce") {
            // 百味酱坊：酱瓮/酱碗位于画布中上主体区，裁去周边宣纸边框与底部落款
            sx = Math.round(iw * 0.16);
            sy = Math.round(ih * 0.12);
            sw = Math.round(iw * 0.68);
            sh = Math.round(ih * 0.62);
          } else {
            // tanghulu：画面框在 x:68..PW-68, y:68..1128（约 y: 5.5% ~ 69%）
            sx = Math.round(iw * 0.18);
            sy = Math.round(ih * 0.06);
            sw = Math.round(iw * 0.64);
            sh = Math.round(ih * 0.625);
          }

          var maxDim = 220;
          var sc = Math.min(maxDim / sw, maxDim / sh, 1);
          var cw = Math.max(48, Math.round(sw * sc));
          var ch = Math.max(48, Math.round(sh * sc));

          var cvs = document.createElement("canvas");
          cvs.width = cw;
          cvs.height = ch;
          var ctx = cvs.getContext("2d");
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

          var imgData = ctx.getImageData(0, 0, cw, ch);
          var d = imgData.data;

          // 2. 逐行采样左右边缘像素作为该行渐变背景基准色
          var rowBgR = new Float32Array(ch);
          var rowBgG = new Float32Array(ch);
          var rowBgB = new Float32Array(ch);
          for (var y = 0; y < ch; y++) {
            var rSum = 0, gSum = 0, bSum = 0, cnt = 0;
            var samples = [0, 1, 2, cw - 3, cw - 2, cw - 1];
            for (var s = 0; s < samples.length; s++) {
              var x = samples[s];
              if (x < 0 || x >= cw) continue;
              var idx = (y * cw + x) * 4;
              if (d[idx + 3] < 20) continue;
              rSum += d[idx];
              gSum += d[idx + 1];
              bSum += d[idx + 2];
              cnt++;
            }
            if (cnt > 0) {
              rowBgR[y] = rSum / cnt;
              rowBgG[y] = gSum / cnt;
              rowBgB[y] = bSum / cnt;
            }
          }

          // 3. 四边 BFS 连通域洪水填充去背景（保留内部白色奶油/糖壳不被误删）
          var visited = new Uint8Array(cw * ch);
          var removed = new Uint8Array(cw * ch);
          var q = new Int32Array(cw * ch);
          var head = 0, tail = 0;
          var tol = kind === "cake" ? 26 : 34;

          function isBgPixel(x, y) {
            var p = (y * cw + x) * 4;
            if (d[p + 3] < 20) return true;
            var dr = d[p] - rowBgR[y];
            var dg = d[p + 1] - rowBgG[y];
            var db = d[p + 2] - rowBgB[y];
            return Math.sqrt(dr * dr + dg * dg + db * db) <= tol;
          }

          function enqueue(x, y) {
            var pos = y * cw + x;
            if (visited[pos]) return;
            if (!isBgPixel(x, y)) return;
            visited[pos] = 1;
            removed[pos] = 1;
            q[tail++] = pos;
          }

          for (var bx = 0; bx < cw; bx++) {
            enqueue(bx, 0);
            enqueue(bx, ch - 1);
          }
          for (var by = 0; by < ch; by++) {
            enqueue(0, by);
            enqueue(cw - 1, by);
          }

          while (head < tail) {
            var cur = q[head++];
            var cx = cur % cw;
            var cy = (cur - cx) / cw;
            if (cx > 0) enqueue(cx - 1, cy);
            if (cx < cw - 1) enqueue(cx + 1, cy);
            if (cy > 0) enqueue(cx, cy - 1);
            if (cy < ch - 1) enqueue(cx, cy + 1);
          }

          // 4. 应用透明通道并对前景边缘做 1px 柔和羽化
          var keptCount = 0;
          var minX = cw, minY = ch, maxX = 0, maxY = 0;
          for (var py = 0; py < ch; py++) {
            for (var px = 0; px < cw; px++) {
              var pos = py * cw + px;
              var p4 = pos * 4;
              if (removed[pos]) {
                d[p4 + 3] = 0;
              } else {
                // 检查 4 邻域是否贴着透明背景，轻微羽化消除锯齿
                var adjRemoved =
                  (px > 0 && removed[pos - 1]) ||
                  (px < cw - 1 && removed[pos + 1]) ||
                  (py > 0 && removed[pos - cw]) ||
                  (py < ch - 1 && removed[pos + cw]);
                if (adjRemoved) {
                  var dr2 = d[p4] - rowBgR[py];
                  var dg2 = d[p4 + 1] - rowBgG[py];
                  var db2 = d[p4 + 2] - rowBgB[py];
                  var dist2 = Math.sqrt(dr2 * dr2 + dg2 * dg2 + db2 * db2);
                  if (dist2 < tol * 1.45) {
                    d[p4 + 3] = Math.round(d[p4 + 3] * 0.45);
                  }
                }
                if (d[p4 + 3] > 28) {
                  keptCount++;
                  if (px < minX) minX = px;
                  if (px > maxX) maxX = px;
                  if (py < minY) minY = py;
                  if (py > maxY) maxY = py;
                }
              }
            }
          }

          ctx.putImageData(imgData, 0, 0);

          // 5. 若遇到深色纹理砖墙背景导致去背面积极小，则采用柔和椭圆透明渐隐裁切，确保依然显示玩家真实成品而非卡片框
          var keptRatio = keptCount / (cw * ch);
          var outCvs = document.createElement("canvas");
          if (keptRatio > 0.90) {
            outCvs.width = cw;
            outCvs.height = ch;
            var octx = outCvs.getContext("2d");
            octx.save();
            octx.beginPath();
            octx.ellipse(cw * 0.5, ch * 0.5, cw * 0.46, ch * 0.47, 0, 0, Math.PI * 2);
            octx.clip();
            octx.drawImage(cvs, 0, 0);
            octx.restore();
          } else if (maxX > minX && maxY > minY) {
            var pad = 4;
            var rx = Math.max(0, minX - pad);
            var ry = Math.max(0, minY - pad);
            var rw = Math.min(cw - rx, maxX - minX + pad * 2);
            var rh = Math.min(ch - ry, maxY - minY + pad * 2);
            outCvs.width = rw;
            outCvs.height = rh;
            outCvs.getContext("2d").drawImage(cvs, rx, ry, rw, rh, 0, 0, rw, rh);
          } else {
            resolve("");
            return;
          }

          var resultUrl = outCvs.toDataURL("image/png");
          _posterSpriteCache[cacheKey] = resultUrl;
          resolve(resultUrl);
        } catch (_) {
          resolve("");
        }
      };
      img.onerror = function () { resolve(""); };
      img.src = posterDataUrl;
    });
  }

  /* =========================================================================
     6. 按需 Canvas 粒子特效：仅对当前激活台面绘制，隐藏台面零 GPU/CPU 开销
     ========================================================================= */
  function startStationFxLoop(getActiveMode) {
    if (typeof document === "undefined" || typeof requestAnimationFrame === "undefined") return;
    var configs = [
      { id: "tanghulu-canvas-0", mode: "tanghulu", kind: "syrup" },
      { id: "tanghulu-canvas-1", mode: "tanghulu", kind: "frost" },
      { id: "cake-canvas-0", mode: "cake", kind: "warm" },
      { id: "cake-canvas-1", mode: "cake", kind: "sparkle" },
      { id: "candy-canvas-0", mode: "candy", kind: "sparkle" },
      { id: "candy-canvas-1", mode: "candy", kind: "frost" },
      { id: "shavedice-canvas-0", mode: "shavedice", kind: "frost" },
      { id: "pastry-canvas-0", mode: "pastry", kind: "warm" },
      { id: "pastry-canvas-1", mode: "pastry", kind: "sparkle" },
      { id: "kitchen-canvas-0", mode: "kitchen", kind: "wokfire" },
      { id: "kitchen-canvas-1", mode: "kitchen", kind: "warm" },
      { id: "sauce-canvas-0", mode: "sauce", kind: "warm" },
      { id: "sauce-canvas-1", mode: "sauce", kind: "sparkle" }
    ];
    var instances = configs.map(function (cfg) {
      var cvs = document.getElementById(cfg.id);
      if (!cvs) return null;
      var ctx = cvs.getContext("2d");
      var particles = [];
      for (var i = 0; i < 12; i++) {
        particles.push({
          x: 0.22 + Math.random() * 0.56,
          y: 0.25 + Math.random() * 0.52,
          r: 1.8 + Math.random() * 3.0,
          sp: 0.003 + Math.random() * 0.005,
          ph: Math.random() * Math.PI * 2
        });
      }
      return { cfg: cfg, cvs: cvs, ctx: ctx, particles: particles };
    }).filter(Boolean);

    function frame() {
      var active = typeof getActiveMode === "function" ? getActiveMode() : "";
      for (var i = 0; i < instances.length; i++) {
        var inst = instances[i];
        if (inst.cfg.mode !== active) continue;
        var w = inst.cvs.width = inst.cvs.clientWidth || 160;
        var h = inst.cvs.height = inst.cvs.clientHeight || 120;
        inst.ctx.clearRect(0, 0, w, h);
        for (var j = 0; j < inst.particles.length; j++) {
          var p = inst.particles[j];
          p.y -= p.sp;
          p.ph += 0.06;
          if (p.y < 0.16) {
            p.y = 0.68 + Math.random() * 0.12;
            p.x = 0.24 + Math.random() * 0.52;
          }
          var px = (p.x + Math.sin(p.ph) * 0.025) * w;
          var py = p.y * h;
          inst.ctx.beginPath();
          if (inst.cfg.kind === "syrup") {
            // 圆形熬糖锅里翻涌的琥珀糖泡
            inst.ctx.strokeStyle = "rgba(255, 240, 198, 0.72)";
            inst.ctx.fillStyle = "rgba(248, 200, 112, 0.42)";
            inst.ctx.lineWidth = 1.1;
            inst.ctx.arc(px, py, p.r, 0, Math.PI * 2);
            inst.ctx.fill();
            inst.ctx.stroke();
          } else if (inst.cfg.kind === "frost") {
            inst.ctx.fillStyle = "rgba(218, 246, 242, 0.58)";
            inst.ctx.arc(px, py, p.r * 0.9, 0, Math.PI * 2);
            inst.ctx.fill();
          } else if (inst.cfg.kind === "wokfire") {
            inst.ctx.fillStyle = "rgba(255, 168, 92, 0.52)";
            inst.ctx.arc(px, py, p.r * 0.95, 0, Math.PI * 2);
            inst.ctx.fill();
          } else if (inst.cfg.kind === "warm") {
            inst.ctx.fillStyle = "rgba(248, 212, 166, 0.40)";
            inst.ctx.arc(px, py, p.r * 1.1, 0, Math.PI * 2);
            inst.ctx.fill();
          } else {
            inst.ctx.fillStyle = "rgba(232, 224, 255, 0.62)";
            inst.ctx.arc(px, py, p.r * 0.8, 0, Math.PI * 2);
            inst.ctx.fill();
          }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  global.HanStallStations = {
    STATION_META: STATION_META,
    buildTanghuluStationsHTML: buildTanghuluStationsHTML,
    buildCakeStationsHTML: buildCakeStationsHTML,
    buildCandyStationsHTML: buildCandyStationsHTML,
    buildShavedIceStationsHTML: buildShavedIceStationsHTML,
    buildPastryStationsHTML: buildPastryStationsHTML,
    buildKitchenStationsHTML: buildKitchenStationsHTML,
    buildSauceStationsHTML: buildSauceStationsHTML,
    getCraftTanghuluHTML: getCraftTanghuluHTML,
    getCraftCakeHTML: getCraftCakeHTML,
    getCraftCandyHTML: getCraftCandyHTML,
    getCraftShavedIceHTML: getCraftShavedIceHTML,
    getCraftPastryHTML: getCraftPastryHTML,
    getCraftKitchenHTML: getCraftKitchenHTML,
    getCraftSauceHTML: getCraftSauceHTML,
    extractTransparentSpriteFromPoster: extractTransparentSpriteFromPoster,
    playTanghuluSound: playTanghuluSound,
    playCandySound: playCandySound,
    playShavedIceSound: playShavedIceSound,
    playPastrySound: playPastrySound,
    playKitchenSound: playKitchenSound,
    playSauceSound: playSauceSound,
    startStationFxLoop: startStationFxLoop
  };
})(typeof window !== "undefined" ? window : globalThis);
