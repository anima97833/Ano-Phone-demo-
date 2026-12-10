/**
 * Milvus/cedareco_sim_engine.js
 * 「瓶中生态」纯前端 Lotka-Volterra 食物链与四季演化仿真引擎
 *
 * Required Notice: Copyright (c) 2026 南山君 (https://github.com/Zizuixixiang/cedareco)
 * Licensed under PolyForm Noncommercial License 1.0.0 (noncommercial use only).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CedarEcoSimEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  function getData() {
    return global.CedarEcoData || (typeof require === "function" ? require("./cedareco_data.js") : null);
  }

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function nextRand(state) {
    var s = (state.rngState >>> 0) + 0x6D2B79F5;
    state.rngState = s >>> 0;
    var t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function getSeasonInfo(day) {
    var data = getData();
    var d0 = Math.max(0, (day || 1) - 1);
    var year = Math.floor(d0 / 120) + 1;
    var dayOfYear = d0 % 120;
    var seasonIdx = Math.floor(dayOfYear / 30);
    var dayOfSeason = (dayOfYear % 30) + 1;
    var season = data.SEASONS[seasonIdx] || "春";
    return { year: year, season: season, seasonIdx: seasonIdx, dayOfSeason: dayOfSeason };
  }

  function calcTemp(season, weather, r) {
    var base = season === "春" ? 17 : season === "夏" ? 28 : season === "秋" ? 16 : 2;
    if (weather === "春寒" || weather === "秋霜") base -= 5;
    if (weather === "小雪" || weather === "大雪") base -= 4;
    if (weather === "闷热") base += 4;
    return Math.round(base + (r - 0.5) * 4);
  }

  function appendLog(state, text, kind) {
    if (!Array.isArray(state.chronicle)) state.chronicle = [];
    var sInfo = getSeasonInfo(state.day);
    state.chronicle.unshift({
      id: "log_" + state.day + "_" + state.chronicle.length,
      day: state.day,
      stamp: "第" + sInfo.year + "年·" + sInfo.season + sInfo.dayOfSeason + "日",
      kind: kind || "eco",
      text: text,
    });
    if (state.chronicle.length > 120) state.chronicle.length = 120;
  }

  function unlockCodex(state, speciesId) {
    if (!state.codex) state.codex = {};
    if (!state.codex[speciesId]) {
      state.codex[speciesId] = { firstDay: state.day };
      appendLog(state, "万物志新录：「" + speciesId + "」首次现身于池塘。", "codex");
    }
  }

  function createNewPond(seed, keeperName) {
    var initSeed = (Number(seed) || (Date.now() & 0x7fffffff)) >>> 0;
    var state = {
      id: "pond_" + Date.now(),
      keeperName: keeperName || "绣衣楼",
      rngState: initSeed,
      day: 1,
      weather: "晴",
      temp: 18,
      clarity: 86,     // 0..100
      oxygen: 84,      // 0..100
      nutrients: 32,   // 0..100
      frozen: false,
      populations: {
        "水藻": 32,
        "水蚤": 22,
        "睡莲": 5,
        "芦苇": 8,
        "鳑鲏": 10,
      },
      visitors: [],
      activeDisaster: null,
      pendingHumanNotices: [],
      codex: {
        "水藻": { firstDay: 1 },
        "水蚤": { firstDay: 1 },
        "睡莲": { firstDay: 1 },
        "芦苇": { firstDay: 1 },
        "鳑鲏": { firstDay: 1 },
      },
      chronicle: [],
      updatedAt: Date.now(),
    };
    appendLog(state, "一池春水初成，水藻摇曳、鳑鲏初游，静待造物主落笔。", "eco");
    return state;
  }

  function summonSpecies(state, speciesId, amount, actorName) {
    var data = getData();
    var sp = data && data.SPECIES_BY_ID[speciesId];
    if (!sp) return { ok: false, reason: "未知物种" };
    var amt = Math.max(1, Math.min(80, Math.round(Number(amount) || sp.defaultAmt || 8)));
    var cur = Number(state.populations[speciesId]) || 0;
    state.populations[speciesId] = Math.min(sp.maxCap || 200, cur + amt);
    unlockCodex(state, speciesId);
    appendLog(state, (actorName || "你") + "向池中投放了「" + speciesId + "」×" + amt + "。", "action");
    state.updatedAt = Date.now();
    return { ok: true, count: state.populations[speciesId] };
  }

  function stepOneDay(state) {
    var data = getData();
    state.day = (state.day || 1) + 1;
    var sInfo = getSeasonInfo(state.day);
    var wList = data.WEATHERS_BY_SEASON[sInfo.season] || ["晴"];
    state.weather = wList[Math.floor(nextRand(state) * wList.length)];
    state.temp = calcTemp(sInfo.season, state.weather, nextRand(state));

    // Winter freeze logic
    if (sInfo.season === "冬" && state.temp <= 0) {
      if (!state.frozen && nextRand(state) < 0.32) {
        state.frozen = true;
        if (!state.activeDisaster) {
          state.activeDisaster = "winter_freeze";
          appendLog(state, "寒潮骤降，池面结起厚冰，水下溶氧开始告急！", "disaster");
        }
      }
    } else if (sInfo.season !== "冬" && state.frozen) {
      state.frozen = false;
      if (state.activeDisaster === "winter_freeze") state.activeDisaster = null;
      appendLog(state, "春暖冰消，一池活水重见天日。", "eco");
    }

    var pops = state.populations;
    var nextPops = {};
    var o2Delta = state.frozen ? -7.5 : (state.weather === "晴" ? 2.5 : state.weather === "雷阵雨" ? 3.5 : 0.8);
    var nutDelta = state.weather === "雷阵雨" || state.weather === "秋雨" ? 3.2 : 0.6;

    // Seasonal growth multiplier
    var seasonMult = sInfo.season === "夏" ? 1.25 : sInfo.season === "春" ? 1.12 : sInfo.season === "秋" ? 0.92 : 0.45;

    for (var i = 0; i < data.SPECIES.length; i++) {
      var sp = data.SPECIES[i];
      if (sp.visitor) continue;
      var n = Number(pops[sp.id]) || 0;
      if (n <= 0) continue;

      var cap = sp.maxCap || 100;
      var r = (sp.growth || 0.08) * seasonMult;
      var logistic = r * n * (1 - n / cap);

      // Food web: consumers depend on prey availability
      if (sp.prey && sp.prey.length) {
        var totalPrey = 0;
        for (var pi = 0; pi < sp.prey.length; pi++) {
          totalPrey += (Number(pops[sp.prey[pi]]) || 0);
        }
        if (totalPrey <= 1) {
          logistic = -Math.max(1, n * 0.16);
        } else {
          // Consume a fraction of prey
          var eat = Math.min(totalPrey * 0.14, n * 0.28);
          for (var pj = 0; pj < sp.prey.length; pj++) {
            var pName = sp.prey[pj];
            var pCur = Number(pops[pName]) || 0;
            if (pCur > 0) {
              pops[pName] = Math.max(0, pCur - (eat * (pCur / totalPrey)));
            }
          }
        }
      } else {
        // Producers grow faster with high nutrients
        logistic *= (0.7 + (state.nutrients / 75));
      }

      // Low oxygen stress on aquatic animals
      if (sp.layer === "underwater" && sp.tier !== "植物" && state.oxygen < 26) {
        logistic -= Math.max(1, n * 0.18);
      }

      var updated = Math.max(0, Math.min(cap, n + logistic));

      // Metamorphosis (蝌蚪->青蛙, 蜻蜓幼虫->蜻蜓成虫)
      if (sp.metaTo && updated >= 3 && (sInfo.season === "春" || sInfo.season === "夏") && nextRand(state) < 0.45) {
        var morphed = Math.max(1, Math.floor(updated * (sp.metaRate || 0.07)));
        updated = Math.max(0, updated - morphed);
        nextPops[sp.metaTo] = (nextPops[sp.metaTo] || Number(pops[sp.metaTo]) || 0) + morphed;
        unlockCodex(state, sp.metaTo);
        if (nextRand(state) < 0.35) {
          appendLog(state, "变态奇观：" + morphed + " 只「" + sp.id + "」羽化/蜕变为「" + sp.metaTo + "」！", "eco");
        }
      }

      var rounded = Math.round(updated);
      if (rounded > 0) {
        nextPops[sp.id] = (nextPops[sp.id] || 0) + rounded;
      } else if (n >= 2) {
        appendLog(state, "「" + sp.id + "」在池中悄然绝迹了。", "warn");
      }

      o2Delta += (sp.o2 || 0) * Math.min(n, 60) * 0.06;
      nutDelta += (sp.nut || 0) * Math.min(n, 60) * 0.06;
    }

    state.populations = nextPops;

    // Water quality update
    if (state.activeDisaster === "algae_bloom") { o2Delta -= 4; nutDelta += 3; }
    if (state.activeDisaster === "leaf_clog") { o2Delta -= 3.5; nutDelta += 4; }
    if (state.activeDisaster === "hyacinth_surge") { o2Delta -= 4.5; }

    state.oxygen = Math.round(clamp(state.oxygen + o2Delta, 5, 100));
    state.nutrients = Math.round(clamp(state.nutrients + nutDelta, 5, 100));
    var algaeCount = Number(state.populations["水藻"]) || 0;
    var filterCount = (Number(state.populations["河蚌"]) || 0) + (Number(state.populations["睡莲"]) || 0);
    var clarityTarget = clamp(92 - algaeCount * 0.22 - state.nutrients * 0.25 + filterCount * 0.45, 12, 98);
    state.clarity = Math.round(state.clarity * 0.65 + clarityTarget * 0.35);

    // Wild visitors check
    var fishTotal = (state.populations["鳑鲏"] || 0) + (state.populations["鲫鱼"] || 0) + (state.populations["鲤鱼"] || 0) + (state.populations["草鱼"] || 0);
    var activeVisitors = [];
    if (fishTotal >= 10 && state.clarity >= 65 && nextRand(state) < 0.32) activeVisitors.push("翠鸟");
    if (state.clarity >= 60 && (state.populations["芦苇"] || 0) >= 6 && nextRand(state) < 0.28) activeVisitors.push("白鹭");
    if ((state.populations["浮萍"] || 0) >= 8 && nextRand(state) < 0.28) activeVisitors.push("野鸭");
    if (fishTotal >= 18 && state.clarity >= 72 && nextRand(state) < 0.16) activeVisitors.push("水獭");
    if ((state.populations["鲤鱼"] || 0) >= 3 && nextRand(state) < 0.24) activeVisitors.push("流浪猫");
    if (state.clarity >= 78 && sInfo.season !== "冬" && nextRand(state) < 0.16) activeVisitors.push("鹿");
    if (state.clarity >= 82 && state.oxygen >= 75 && fishTotal >= 14 && nextRand(state) < 0.12) activeVisitors.push("仙鹤");
    state.visitors = activeVisitors;
    for (var vi = 0; vi < activeVisitors.length; vi++) {
      unlockCodex(state, activeVisitors[vi]);
    }

    // Ecological disaster triggers (if none active)
    if (!state.activeDisaster && state.day >= 4) {
      if ((algaeCount >= 115 || state.nutrients >= 68) && nextRand(state) < 0.45) {
        state.activeDisaster = "algae_bloom";
        appendLog(state, "灾害预警：营养盐偏高，池面暴发「绿潮」！等待人类用捞网搭把手。", "disaster");
      } else if (sInfo.season === "秋" && nextRand(state) < 0.26) {
        state.activeDisaster = "leaf_clog";
        appendLog(state, "灾害预警：秋风送来满池「枯叶淤积」，快用捞网清理防止水臭！", "disaster");
      } else if (sInfo.season === "夏" && nextRand(state) < 0.22) {
        state.activeDisaster = "hyacinth_surge";
        state.populations["水葫芦"] = (state.populations["水葫芦"] || 0) + 18;
        unlockCodex(state, "水葫芦");
        appendLog(state, "灾害预警：外来「水葫芦」顺水漂入并迅速蔓延！", "disaster");
      } else if ((state.populations["睡莲"] || 0) + (state.populations["芦苇"] || 0) >= 8 && nextRand(state) < 0.18) {
        state.activeDisaster = nextRand(state) < 0.5 ? "apple_snail" : "vole_burrow";
        if (state.activeDisaster === "apple_snail") {
          state.populations["福寿螺"] = (state.populations["福寿螺"] || 0) + 12;
          unlockCodex(state, "福寿螺");
          appendLog(state, "灾害预警：岸边惊现「福寿螺入侵」，正在啃食水草嫩芽！", "disaster");
        } else {
          appendLog(state, "灾害预警：池岸泥土松动，爆发「岸边鼠患」！", "disaster");
        }
      }
    }

    state.updatedAt = Date.now();
    return state;
  }

  function stepDays(state, count) {
    var n = Math.max(1, Math.min(30, Math.round(Number(count) || 1)));
    for (var i = 0; i < n; i++) stepOneDay(state);
    return state;
  }

  function applyHumanRescue(state, disasterId, helperName) {
    var data = getData();
    var d = data && data.DISASTERS[disasterId];
    if (!d) return { ok: false };
    if (disasterId === "algae_bloom") {
      state.populations["水藻"] = Math.max(18, Math.round((state.populations["水藻"] || 50) * 0.45));
      state.nutrients = Math.max(18, state.nutrients - 22);
      state.clarity = Math.min(96, state.clarity + 18);
      state.oxygen = Math.min(96, state.oxygen + 12);
    } else if (disasterId === "hyacinth_surge") {
      delete state.populations["水葫芦"];
      state.oxygen = Math.min(96, state.oxygen + 16);
      state.clarity = Math.min(96, state.clarity + 12);
    } else if (disasterId === "vole_burrow") {
      state.clarity = Math.min(96, state.clarity + 8);
    } else if (disasterId === "apple_snail") {
      delete state.populations["福寿螺"];
      state.clarity = Math.min(96, state.clarity + 10);
    } else if (disasterId === "winter_freeze") {
      state.frozen = false;
      state.oxygen = Math.min(95, state.oxygen + 26);
    } else if (disasterId === "leaf_clog") {
      state.nutrients = Math.max(18, state.nutrients - 18);
      state.oxygen = Math.min(96, state.oxygen + 15);
      state.clarity = Math.min(96, state.clarity + 16);
    }
    state.activeDisaster = null;
    var notice = (helperName || "你的人类") + "刚才亲自下场" + d.actionVerb + "，池塘化险为夷！";
    if (!Array.isArray(state.pendingHumanNotices)) state.pendingHumanNotices = [];
    state.pendingHumanNotices.push(notice);
    appendLog(state, notice, "rescue");
    state.updatedAt = Date.now();
    return { ok: true, notice: notice };
  }

  function buildPondSummaryForLLM(state) {
    var sInfo = getSeasonInfo(state.day);
    var popLines = Object.keys(state.populations || {})
      .filter(function (k) { return state.populations[k] > 0; })
      .map(function (k) { return k + "×" + state.populations[k]; })
      .join("、") || "目前空荡荡的";
    var visText = (state.visitors && state.visitors.length) ? ("今日访客：" + state.visitors.join("、")) : "今日暂无野生访客";
    var disText = state.activeDisaster && getData().DISASTERS[state.activeDisaster]
      ? ("当前灾害：" + getData().DISASTERS[state.activeDisaster].title)
      : "当前无灾害";
    var notices = (state.pendingHumanNotices && state.pendingHumanNotices.length)
      ? ("\n【人类帮手最新通知】" + state.pendingHumanNotices.join("；"))
      : "";
    return (
      "时间：第" + sInfo.year + "年 " + sInfo.season + sInfo.dayOfSeason + "日（第 " + state.day + " 天） · 天气：" + state.weather + " " + state.temp + "℃" + (state.frozen ? "（池面结冰）" : "") + "\n" +
      "水质：清澈度 " + state.clarity + "/100 · 溶氧量 " + state.oxygen + "/100 · 营养盐 " + state.nutrients + "/100\n" +
      "现有种群：" + popLines + "\n" +
      visText + " · " + disText + notices
    );
  }

  return {
    getSeasonInfo: getSeasonInfo,
    createNewPond: createNewPond,
    summonSpecies: summonSpecies,
    stepDays: stepDays,
    applyHumanRescue: applyHumanRescue,
    appendLog: appendLog,
    buildPondSummaryForLLM: buildPondSummaryForLLM,
  };
});

