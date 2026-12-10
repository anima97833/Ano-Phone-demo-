/**
 * Milvus/cedar_scales_scoring.js
 * 「心测书院」6 套量表纯前端数学计分、双人契合对照、SVG 图表、4级容错解析与 PNG 报告导出引擎
 *
 * 致谢 / Attribution:
 * Scoring models adapted from Zizuixixiang/cedartoy (© 2026 南山君, PolyForm Noncommercial 1.0.0).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CedarScalesScoring = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  function getData() {
    return global.CedarScalesData || (typeof require === "function" ? require("./cedar_scales_data.js") : null);
  }

  var ENNEAGRAM_NAMES = {
    1: "1号 · 完美改革者",
    2: "2号 · 热情助人者",
    3: "3号 · 耀眼成就者",
    4: "4号 · 浪漫自我者",
    5: "5号 · 深沉观察者",
    6: "6号 · 警觉忠诚者",
    7: "7号 · 自由享乐者",
    8: "8号 · 锋芒掌控者",
    9: "9号 · 淡泊调停者",
  };

  var DND_MATRIX = [
    ["守序善良", "中立善良", "混乱善良"],
    ["守序中立", "绝对中立", "混乱中立"],
    ["守序邪恶", "中立邪恶", "混乱邪恶"],
  ];

  var ECR_QUADRANTS = {
    secure: { title: "安全型依恋", desc: "低焦虑、低回避。既敢敞开心扉，也保有从容边界，是亲密关系里最稳固的锚点。" },
    preoccupied: { title: "痴迷型（高焦虑）", desc: "高焦虑、低回避。炽热渴望靠近与确认，在意对方每一丝情绪波动。" },
    dismissing: { title: "疏离型（高回避）", desc: "低焦虑、高回避。习惯独自消化与克制距离，外表冷静自持，内心慢热谨慎。" },
    fearful: { title: "恐惧型（双高）", desc: "高焦虑、高回避。既极度渴望被偏爱，又本能害怕受伤而反复试探退缩。" },
  };

  function escSvg(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clamp(v, lo, hi) {
    var n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return n < lo ? lo : n > hi ? hi : n;
  }

  function getAnswerVal(answers, qid, fallback) {
    if (!answers) return fallback;
    var v = answers[qid] !== undefined ? answers[qid] : answers[String(qid)];
    var n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  // ==================== 1. Six Scale Mathematical Scorers ====================

  function scoreScale(scaleId, answers) {
    var data = getData();
    var def = data && data[scaleId];
    if (!def) return null;

    if (scaleId === "ecr") {
      var avSum = 0, avN = 0, axSum = 0, axN = 0;
      for (var i = 0; i < def.items.length; i++) {
        var it = def.items[i];
        var raw = clamp(getAnswerVal(answers, it.id, 4), 1, 7);
        var val = it.rev ? (8 - raw) : raw;
        if (it.dim === "avoidance") { avSum += val; avN++; }
        else { axSum += val; axN++; }
      }
      var avoidance = +(avSum / Math.max(1, avN)).toFixed(2);
      var anxiety = +(axSum / Math.max(1, axN)).toFixed(2);
      var qKey = (anxiety < 4 && avoidance < 4) ? "secure"
        : (anxiety >= 4 && avoidance < 4) ? "preoccupied"
        : (anxiety < 4 && avoidance >= 4) ? "dismissing"
        : "fearful";
      var qInfo = ECR_QUADRANTS[qKey];
      return {
        scaleId: "ecr",
        primaryLabel: qInfo.title,
        summary: "回避均值 " + avoidance + " / 焦虑均值 " + anxiety + "（1~7分制，4分为中轴）。" + qInfo.desc,
        avoidance: avoidance,
        anxiety: anxiety,
        quadrant: qKey,
        dimensions: [
          { key: "avoidance", label: "依恋回避", value: avoidance, max: 7, pct: Math.round(((avoidance - 1) / 6) * 100) },
          { key: "anxiety", label: "依恋焦虑", value: anxiety, max: 7, pct: Math.round(((anxiety - 1) / 6) * 100) },
        ],
      };
    }

    if (scaleId === "love") {
      var counts = { A: 0, B: 0, C: 0, D: 0, E: 0 };
      for (var li = 0; li < def.items.length; li++) {
        var lq = def.items[li];
        var lv = clamp(getAnswerVal(answers, lq.id, 1), 1, lq.options.length);
        var chosen = lq.options[lv - 1] || lq.options[0];
        if (chosen && counts[chosen.d] !== undefined) counts[chosen.d]++;
      }
      var dims = Object.keys(counts).map(function (k) {
        return { key: k, label: def.dimensions[k] || k, value: counts[k], max: 12, pct: Math.round((counts[k] / 12) * 100) };
      });
      dims.sort(function (a, b) { return b.value - a.value; });
      return {
        scaleId: "love",
        primaryLabel: dims[0].label + " · " + dims[1].label,
        summary: "首选爱之语为「" + dims[0].label + "」（" + dims[0].value + "/12），次选为「" + dims[1].label + "」（" + dims[1].value + "/12）。",
        dimensions: dims,
      };
    }

    if (scaleId === "enneagram") {
      var eCounts = {};
      for (var t = 1; t <= 9; t++) eCounts[t] = 0;
      for (var ei = 0; ei < def.items.length; ei++) {
        var eq = def.items[ei];
        var ev = clamp(getAnswerVal(answers, eq.id, 1), 1, eq.options.length);
        var eo = eq.options[ev - 1] || eq.options[0];
        if (eo && eCounts[eo.type] !== undefined) eCounts[eo.type]++;
      }
      var eDims = [];
      for (var et = 1; et <= 9; et++) {
        eDims.push({ key: String(et), typeNum: et, label: ENNEAGRAM_NAMES[et], value: eCounts[et], max: 8, pct: Math.round((eCounts[et] / 8) * 100) });
      }
      var sorted = eDims.slice().sort(function (a, b) { return b.value - a.value; });
      var mainType = sorted[0].typeNum;
      var leftW = mainType === 1 ? 9 : mainType - 1;
      var rightW = mainType === 9 ? 1 : mainType + 1;
      var wing = eCounts[leftW] >= eCounts[rightW] ? leftW : rightW;
      return {
        scaleId: "enneagram",
        primaryLabel: mainType + "w" + wing + " · " + ENNEAGRAM_NAMES[mainType].split(" · ")[1],
        summary: "主型为 " + ENNEAGRAM_NAMES[mainType] + "（" + sorted[0].value + "/8），侧翼偏向 " + wing + " 号。",
        mainType: mainType,
        wing: wing,
        dimensions: sorted,
      };
    }

    if (scaleId === "dnd") {
      var b = { lx: 0, nx: 0, cx: 0, xg: 0, xn: 0, xe: 0 };
      for (var di = 0; di < def.items.length; di++) {
        var dq = def.items[di];
        var dv = clamp(getAnswerVal(answers, dq.id, 1), 1, dq.options.length);
        var opt = dq.options[dv - 1] || dq.options[0];
        if (opt && b[opt.b] !== undefined) b[opt.b] += (Number(opt.p) || 1);
      }
      var colIdx = (b.lx >= b.nx && b.lx >= b.cx) ? 0 : (b.cx >= b.lx && b.cx >= b.nx) ? 2 : 1;
      var rowIdx = (b.xg >= b.xn && b.xg >= b.xe) ? 0 : (b.xe >= b.xg && b.xe >= b.xn) ? 2 : 1;
      var alignName = DND_MATRIX[rowIdx][colIdx];
      var lcMax = Math.max(1, b.lx + b.nx + b.cx);
      var geMax = Math.max(1, b.xg + b.xn + b.xe);
      return {
        scaleId: "dnd",
        primaryLabel: alignName,
        summary: "秩序轴（守序 " + b.lx + " / 中立 " + b.nx + " / 混乱 " + b.cx + "），道德轴（善良 " + b.xg + " / 中立 " + b.xn + " / 邪恶 " + b.xe + "）。",
        rowIdx: rowIdx,
        colIdx: colIdx,
        buckets: b,
        dimensions: [
          { key: "lx", label: "守序", value: b.lx, max: lcMax, pct: Math.round((b.lx / lcMax) * 100) },
          { key: "cx", label: "混乱", value: b.cx, max: lcMax, pct: Math.round((b.cx / lcMax) * 100) },
          { key: "xg", label: "善良", value: b.xg, max: geMax, pct: Math.round((b.xg / geMax) * 100) },
          { key: "xe", label: "邪恶", value: b.xe, max: geMax, pct: Math.round((b.xe / geMax) * 100) },
        ],
      };
    }

    if (scaleId === "sins_virtues") {
      var sums = {}, maxs = {};
      var allKeys = Object.keys(def.sins).concat(Object.keys(def.virtues));
      for (var ak = 0; ak < allKeys.length; ak++) { sums[allKeys[ak]] = 0; maxs[allKeys[ak]] = 0; }
      for (var si = 0; si < def.items.length; si++) {
        var sq = def.items[si];
        var sv = clamp(getAnswerVal(answers, sq.id, 3), 1, 5);
        var ld = sq.loadings || {};
        var lKeys = Object.keys(ld);
        for (var lk = 0; lk < lKeys.length; lk++) {
          var k = lKeys[lk], w = Number(ld[k]) || 0;
          if (w > 0) { sums[k] += (sv - 1) * w; maxs[k] += 4 * w; }
          else if (w < 0) { sums[k] += (5 - sv) * Math.abs(w); maxs[k] += 4 * Math.abs(w); }
        }
      }
      var sinDims = Object.keys(def.sins).map(function (k) {
        var pct = maxs[k] > 0 ? Math.round((sums[k] / maxs[k]) * 100) : 50;
        return { key: k, label: "罪·" + def.sins[k], value: pct, max: 100, pct: pct, group: "sin" };
      }).sort(function (a, b) { return b.pct - a.pct; });
      var virDims = Object.keys(def.virtues).map(function (k) {
        var pct = maxs[k] > 0 ? Math.round((sums[k] / maxs[k]) * 100) : 50;
        return { key: k, label: "德·" + def.virtues[k], value: pct, max: 100, pct: pct, group: "virtue" };
      }).sort(function (a, b) { return b.pct - a.pct; });
      return {
        scaleId: "sins_virtues",
        primaryLabel: sinDims[0].label + " / " + virDims[0].label,
        summary: "最显著倾向：「" + sinDims[0].label + "」(" + sinDims[0].pct + "%) 与「" + virDims[0].label + "」(" + virDims[0].pct + "%)。仅供趣味画像参考。",
        dimensions: sinDims.slice(0, 4).concat(virDims.slice(0, 4)),
      };
    }

    if (scaleId === "humanity") {
      var hSum = 0, hMax = 0;
      for (var hi = 0; hi < def.items.length; hi++) {
        var hq = def.items[hi];
        var hv = clamp(getAnswerVal(answers, hq.id, 2), 1, hq.options.length);
        var ho = hq.options[hv - 1] || hq.options[0];
        hSum += (Number(ho.w) || 0);
        hMax += 3;
      }
      var pct = Math.round((hSum / Math.max(1, hMax)) * 100);
      var tier = pct >= 80 ? "高纯度活人" : pct >= 60 ? "烟火气满满" : pct >= 40 ? "半人半机混合体" : pct >= 22 ? "优雅人机感" : "冷冽人机本机";
      return {
        scaleId: "humanity",
        primaryLabel: pct + "% · " + tier,
        summary: "人类浓度得分 " + hSum + "/" + hMax + "（" + pct + "%），属于「" + tier + "」。",
        scorePct: pct,
        dimensions: [
          { key: "human", label: "活人感浓度", value: pct, max: 100, pct: pct },
          { key: "machine", label: "人机冷静度", value: 100 - pct, max: 100, pct: 100 - pct },
        ],
      };
    }

    if (scaleId === "mbti") {
      var poles = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 };
      for (var mi = 0; mi < def.items.length; mi++) {
        var mq = def.items[mi];
        var mv = clamp(getAnswerVal(answers, mq.id, 1), 1, mq.options.length);
        var mo = mq.options[mv - 1] || mq.options[0];
        if (mo && poles[mo.pole] !== undefined) poles[mo.pole]++;
      }
      var code =
        (poles.E >= poles.I ? "E" : "I") +
        (poles.S >= poles.N ? "S" : "N") +
        (poles.T >= poles.F ? "T" : "F") +
        (poles.J >= poles.P ? "J" : "P");
      var pairs = [
        { k: "EI", l: "外向 E / 内向 I", a: poles.E, b: poles.I, win: poles.E >= poles.I ? "E" : "I" },
        { k: "SN", l: "实感 S / 直觉 N", a: poles.S, b: poles.N, win: poles.S >= poles.N ? "S" : "N" },
        { k: "TF", l: "理智 T / 情感 F", a: poles.T, b: poles.F, win: poles.T >= poles.F ? "T" : "F" },
        { k: "JP", l: "判断 J / 感知 P", a: poles.J, b: poles.P, win: poles.J >= poles.P ? "J" : "P" },
      ];
      return {
        scaleId: "mbti",
        primaryLabel: code,
        summary: "四维落点为 " + code + "（" + pairs.map(function (p) { return p.win + ":" + Math.max(p.a, p.b) + "/" + (p.a + p.b); }).join(" · ") + "）。",
        dimensions: pairs.map(function (p) {
          var tot = Math.max(1, p.a + p.b);
          return { key: p.k, label: p.l, value: Math.max(p.a, p.b), max: tot, pct: Math.round((Math.max(p.a, p.b) / tot) * 100) };
        }),
      };
    }

    if (scaleId === "big_five") {
      var bfSums = {}, bfCnts = {};
      var bfKeys = Object.keys(def.dimensions || {});
      for (var bk = 0; bk < bfKeys.length; bk++) { bfSums[bfKeys[bk]] = 0; bfCnts[bfKeys[bk]] = 0; }
      for (var bi = 0; bi < def.items.length; bi++) {
        var bq = def.items[bi];
        var bv = clamp(getAnswerVal(answers, bq.id, 3), 1, 5);
        var bScore = bq.rev ? (6 - bv) : bv;
        if (bfSums[bq.dim] !== undefined) { bfSums[bq.dim] += bScore; bfCnts[bq.dim]++; }
      }
      var bfDims = bfKeys.map(function (k) {
        var maxS = Math.max(1, bfCnts[k] * 5);
        var minS = bfCnts[k];
        var pctV = Math.round(((bfSums[k] - minS) / Math.max(1, maxS - minS)) * 100);
        return { key: k, label: def.dimensions[k].name, value: bfSums[k], max: maxS, pct: clamp(pctV, 0, 100) };
      });
      var bfSorted = bfDims.slice().sort(function (a, b) { return b.pct - a.pct; });
      return {
        scaleId: "big_five",
        primaryLabel: "高" + bfSorted[0].label + " · " + bfSorted[1].label,
        summary: "大五人格最突出维度为「" + bfSorted[0].label + "」(" + bfSorted[0].pct + "%) 与「" + bfSorted[1].label + "」(" + bfSorted[1].pct + "%)，最低维度为「" + bfSorted[bfSorted.length - 1].label + "」(" + bfSorted[bfSorted.length - 1].pct + "%)。",
        dimensions: bfDims,
      };
    }

    if (scaleId === "twelve_affection") {
      var taSums = {}, taCnts = {};
      var taKeys = Object.keys(def.dimensions || {});
      for (var tk = 0; tk < taKeys.length; tk++) { taSums[taKeys[tk]] = 0; taCnts[taKeys[tk]] = 0; }
      for (var ti = 0; ti < def.items.length; ti++) {
        var tq = def.items[ti];
        var tv = clamp(getAnswerVal(answers, tq.id, 3), 1, 5);
        var tScore = tq.rev ? (6 - tv) : tv;
        if (taSums[tq.dim] !== undefined) { taSums[tq.dim] += tScore; taCnts[tq.dim]++; }
      }
      var taDims = taKeys.map(function (k) {
        var minS = taCnts[k], maxS = taCnts[k] * 5;
        var pctV = Math.round(((taSums[k] - minS) / Math.max(1, maxS - minS)) * 100);
        return { key: k, label: def.dimensions[k], value: taSums[k], max: maxS, pct: clamp(pctV, 0, 100) };
      }).sort(function (a, b) { return b.pct - a.pct; });
      return {
        scaleId: "twelve_affection",
        primaryLabel: taDims[0].label + " · " + taDims[1].label,
        summary: "十二爱恋维度前三为「" + taDims[0].label + "」(" + taDims[0].pct + "%)、「" + taDims[1].label + "」(" + taDims[1].pct + "%)、「" + taDims[2].label + "」(" + taDims[2].pct + "%)。",
        dimensions: taDims.slice(0, 8),
      };
    }

    if (scaleId === "lbti") {
      var order = def.order || [];
      var scores = {};
      for (var ok = 0; ok < order.length; ok++) scores[order[ok]] = 0;
      for (var qi = 0; qi < def.items.length; qi++) {
        var lq2 = def.items[qi];
        var lv2 = clamp(getAnswerVal(answers, lq2.id, 2), 1, 4);
        if (scores[lq2.dim] !== undefined) scores[lq2.dim] += lv2;
      }
      var th = (def.scoring && def.scoring.levelThresholds) || { L: [2, 3], H: [7, 8] };
      var numMap = (def.scoring && def.scoring.levelNumeric) || { L: 0, M: 1, H: 2 };
      var levels = {};
      for (var lk2 = 0; lk2 < order.length; lk2++) {
        var dk = order[lk2], sc = scores[dk];
        levels[dk] = sc <= th.L[1] ? "L" : sc >= th.H[0] ? "H" : "M";
      }
      var rankings = (def.standard || []).map(function (st) {
        var pat = String(st.pattern || "").replace(/-/g, "");
        var dist = 0, exact = 0;
        for (var idx = 0; idx < order.length; idx++) {
          var diff = Math.abs((numMap[levels[order[idx]]] || 0) - (numMap[pat.charAt(idx)] || 0));
          dist += diff;
          if (diff === 0) exact++;
        }
        return { code: st.code, distance: dist, exact: exact, similarity: 100 - 5 * dist };
      }).sort(function (a, b) { return a.distance - b.distance || b.exact - a.exact; });
      var best = rankings[0] || { code: "SCHRODINGER", similarity: 0 };
      var fallbackTh = (def.scoring && def.scoring.fallbackThreshold) || 65;
      var finalCode = best.similarity < fallbackTh ? "SCHRODINGER" : best.code;
      var tInfo = (def.types && def.types[finalCode]) || { cn: finalCode, intro: "", slogan: "" };
      var lbDims = order.map(function (dk) {
        return { key: dk, label: (def.dims && def.dims[dk]) || dk, value: scores[dk], max: 8, pct: Math.round(((scores[dk] - 2) / 6) * 100) };
      });
      return {
        scaleId: "lbti",
        primaryLabel: tInfo.cn + "（" + finalCode + "）",
        summary: (tInfo.slogan ? ("「" + tInfo.slogan + "」") : "") + (tInfo.intro || "") + "（匹配度 " + best.similarity + "%）",
        dimensions: lbDims.slice(0, 8),
      };
    }

    if (scaleId === "fwti") {
      var fSums = { C: 0, R: 0, A: 0, S: 0 };
      var fCnts = { C: 0, R: 0, A: 0, S: 0 };
      for (var fi = 0; fi < def.items.length; fi++) {
        var fq = def.items[fi];
        var fv = clamp(getAnswerVal(answers, fq.id, 2), 1, fq.options.length);
        var fo = fq.options[fv - 1] || fq.options[0];
        if (fSums[fq.dim] !== undefined) {
          fSums[fq.dim] += (Number(fo.s) || 0) / 2;
          fCnts[fq.dim]++;
        }
      }
      var ratio = {};
      var fKeys = ["C", "R", "A", "S"];
      for (var fk = 0; fk < fKeys.length; fk++) {
        var k = fKeys[fk];
        ratio[k] = fCnts[k] > 0 ? +(fSums[k] / fCnts[k]).toFixed(3) : 0;
      }
      var protos = def.prototypes || {};
      var bestCode = "CMD", bestDist = Infinity;
      var pCodes = Object.keys(protos);
      for (var pc = 0; pc < pCodes.length; pc++) {
        var code = pCodes[pc], pv = protos[code];
        if (!pv) continue;
        var d2 = Math.pow(ratio.C - (pv.C || 0), 2) + Math.pow(ratio.R - (pv.R || 0), 2) +
                 Math.pow(ratio.A - (pv.A || 0), 2) + Math.pow(ratio.S - (pv.S || 0), 2);
        if (d2 < bestDist) { bestDist = d2; bestCode = code; }
      }
      var ft = (def.types && def.types[bestCode]) || { name: bestCode, tagline: "", advice: "" };
      var fDims = fKeys.map(function (k) {
        var info = (def.dims && def.dims[k]) || { name: k, pos: "+", neg: "-" };
        var pctV = Math.round(((ratio[k] + 1) / 2) * 100);
        return { key: k, label: info.name + "(" + (ratio[k] >= 0 ? info.pos : info.neg) + ")", value: ratio[k], max: 1, pct: clamp(pctV, 0, 100) };
      });
      return {
        scaleId: "fwti",
        primaryLabel: ft.name + "（" + bestCode + "）",
        summary: (ft.tagline ? ("「" + ft.tagline + "」") : "") + (ft.advice || ""),
        dimensions: fDims,
      };
    }

    return null;
  }

  // ==================== 2. 4-Level Resilient Batch Answer Parser ====================

  function parseBatchAnswerLLMResponse(rawText, scaleDef) {
    var text = String(rawText || "").trim().replace(/,\s*([}\]])/g, "$1");
    if (!text || !scaleDef) return { ok: false, error: "empty response" };

    var parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {}

    if (!parsed) {
      var cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
      var fb = cleaned.indexOf("{"), lb = cleaned.lastIndexOf("}");
      if (fb !== -1 && lb > fb) {
        try { parsed = JSON.parse(cleaned.slice(fb, lb + 1)); } catch (_) {}
      }
    }

    var answers = {};
    var highlights = [];
    var comment = "";
    var recovered = false;

    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.answers)) {
        for (var i = 0; i < parsed.answers.length; i++) answers[i + 1] = Number(parsed.answers[i]);
      } else if (parsed.answers && typeof parsed.answers === "object") {
        var keys = Object.keys(parsed.answers);
        for (var k = 0; k < keys.length; k++) {
          var qn = parseInt(keys[k].replace(/[^\d]/g, ""), 10);
          if (Number.isFinite(qn)) answers[qn] = Number(parsed.answers[keys[k]]);
        }
      }
      if (Array.isArray(parsed.highlights)) {
        for (var h = 0; h < parsed.highlights.length; h++) {
          var hi = parsed.highlights[h];
          if (hi && hi.thought) highlights.push({ q: Number(hi.q) || 1, thought: String(hi.thought).trim() });
        }
      }
      comment = String(parsed.comment || parsed.summary || "").trim();
    } else {
      // Level 3: Regex extraction of "1": 5 pairs even on truncated JSON
      var re = /"(\d{1,3})"\s*:\s*(\d)/g;
      var m;
      while ((m = re.exec(text)) !== null) {
        answers[Number(m[1])] = Number(m[2]);
      }
      var cm = text.match(/"comment"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (cm) { try { comment = JSON.parse('"' + cm[1] + '"'); } catch (_) { comment = cm[1]; } }
      recovered = true;
    }

    var answeredCount = Object.keys(answers).length;
    if (answeredCount < Math.max(3, Math.floor(scaleDef.items.length * 0.3))) {
      return { ok: false, error: "parsed too few answers (" + answeredCount + ")" };
    }

    // Clamp & fill any missing items cleanly
    var defaultVal = scaleDef.kind === "likert7" ? 4 : scaleDef.kind === "likert5" ? 3 : 1;
    var maxVal = scaleDef.kind === "likert7" ? 7 : scaleDef.kind === "likert5" ? 5 : 4;
    var normalized = {};
    for (var qi = 0; qi < scaleDef.items.length; qi++) {
      var item = scaleDef.items[qi];
      var itemMax = item.options ? item.options.length : maxVal;
      normalized[item.id] = clamp(getAnswerVal(answers, item.id, defaultVal), 1, itemMax);
    }

    return {
      ok: true,
      recovered: recovered,
      answers: normalized,
      highlights: highlights.slice(0, 6),
      comment: comment,
    };
  }

  // ==================== 3. Visual SVG Chart Generators ====================

  function renderResultSvg(scaleId, primaryRec, peerRec) {
    if (!primaryRec || !primaryRec.result) return "";
    var r1 = primaryRec.result;
    var r2 = peerRec && peerRec.result ? peerRec.result : null;
    var n1 = String(primaryRec.subjectName || "我").slice(0, 5);
    var n2 = peerRec ? String(peerRec.subjectName || "名士").slice(0, 5) : "";

    if (scaleId === "ecr") {
      var W = 320, H = 220, pad = 28;
      var plotW = W - pad * 2, plotH = H - pad * 2;
      var toX = function (av) { return pad + ((clamp(av, 1, 7) - 1) / 6) * plotW; };
      var toY = function (ax) { return pad + plotH - ((clamp(ax, 1, 7) - 1) / 6) * plotH; };
      var x1 = toX(r1.avoidance), y1 = toY(r1.anxiety);
      var peerSvg = "";
      if (r2) {
        var x2 = toX(r2.avoidance), y2 = toY(r2.anxiety);
        peerSvg =
          '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="#9A8870" stroke-width="1.4" stroke-dasharray="4 3"/>' +
          '<circle cx="' + x2.toFixed(1) + '" cy="' + y2.toFixed(1) + '" r="6" fill="#4E6A5C" stroke="#FAF7F0" stroke-width="2"/>' +
          '<text x="' + (x2 + 9).toFixed(1) + '" y="' + (y2 + 4).toFixed(1) + '" font-size="10" font-weight="700" fill="#3B5347">' + escSvg(n2) + '</text>';
      }
      return (
        '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;max-width:360px;display:block;margin:4px auto;background:#F7F2E7;border-radius:10px;border:1px solid rgba(138,125,107,0.28);">' +
          '<line x1="' + (pad + plotW / 2) + '" y1="' + pad + '" x2="' + (pad + plotW / 2) + '" y2="' + (H - pad) + '" stroke="rgba(138,125,107,0.45)" stroke-dasharray="3 3"/>' +
          '<line x1="' + pad + '" y1="' + (pad + plotH / 2) + '" x2="' + (W - pad) + '" y2="' + (pad + plotH / 2) + '" stroke="rgba(138,125,107,0.45)" stroke-dasharray="3 3"/>' +
          '<text x="' + (pad + 6) + '" y="' + (pad + 14) + '" font-size="10" fill="#8C7E6A">痴迷型(高焦虑)</text>' +
          '<text x="' + (W - pad - 6) + '" y="' + (pad + 14) + '" text-anchor="end" font-size="10" fill="#8C7E6A">恐惧型(双高)</text>' +
          '<text x="' + (pad + 6) + '" y="' + (H - pad - 6) + '" font-size="10" fill="#8C7E6A">安全型</text>' +
          '<text x="' + (W - pad - 6) + '" y="' + (H - pad - 6) + '" text-anchor="end" font-size="10" fill="#8C7E6A">疏离型(高回避)</text>' +
          peerSvg +
          '<circle cx="' + x1.toFixed(1) + '" cy="' + y1.toFixed(1) + '" r="6" fill="#A63A32" stroke="#FAF7F0" stroke-width="2"/>' +
          '<text x="' + (x1 + 9).toFixed(1) + '" y="' + (y1 - 4).toFixed(1) + '" font-size="10" font-weight="700" fill="#A63A32">' + escSvg(n1) + '</text>' +
        '</svg>'
      );
    }

    if (scaleId === "dnd") {
      var cw = 94, ch = 46, gap = 6, ox = 12, oy = 10;
      var tw = ox * 2 + cw * 3 + gap * 2, th = oy * 2 + ch * 3 + gap * 2;
      var cells = [];
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 3; c++) {
          var bx = ox + c * (cw + gap), by = oy + r * (ch + gap);
          var hit1 = r1.rowIdx === r && r1.colIdx === c;
          var hit2 = r2 && r2.rowIdx === r && r2.colIdx === c;
          var bg = hit1 && hit2 ? "#6E4B5E" : hit1 ? "#A63A32" : hit2 ? "#4E6A5C" : "#EFE8DA";
          var tc = (hit1 || hit2) ? "#FAF7F0" : "#5D5346";
          var tag = hit1 && hit2 ? (n1 + "&" + n2) : hit1 ? n1 : hit2 ? n2 : "";
          cells.push(
            '<rect x="' + bx + '" y="' + by + '" width="' + cw + '" height="' + ch + '" rx="8" fill="' + bg + '" stroke="rgba(138,125,107,0.3)"/>' +
            '<text x="' + (bx + cw / 2) + '" y="' + (by + (tag ? 20 : 27)) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + tc + '">' + DND_MATRIX[r][c] + '</text>' +
            (tag ? '<text x="' + (bx + cw / 2) + '" y="' + (by + 36) + '" text-anchor="middle" font-size="9" fill="' + tc + '">' + escSvg(tag) + '</text>' : '')
          );
        }
      }
      return '<svg viewBox="0 0 ' + tw + ' ' + th + '" style="width:100%;max-width:340px;display:block;margin:4px auto;">' + cells.join("") + '</svg>';
    }

    // Horizontal dimension bars (supports single or dual overlay)
    var dims1 = r1.dimensions || [];
    var r2Map = {};
    if (r2 && Array.isArray(r2.dimensions)) {
      for (var j = 0; j < r2.dimensions.length; j++) r2Map[r2.dimensions[j].key] = r2.dimensions[j];
    }
    var rowH = r2 ? 32 : 24;
    var svgW = 340, svgH = 14 + dims1.length * rowH;
    var barX = 96, barMaxW = 196;
    var bars = dims1.map(function (d, idx) {
      var y = 10 + idx * rowH;
      var w1 = Math.max(4, Math.round((clamp(d.pct, 0, 100) / 100) * barMaxW));
      var d2 = r2Map[d.key];
      var w2 = d2 ? Math.max(4, Math.round((clamp(d2.pct, 0, 100) / 100) * barMaxW)) : 0;
      return (
        '<text x="' + (barX - 8) + '" y="' + (y + 11) + '" text-anchor="end" font-size="11" fill="#473E34">' + escSvg(d.label.slice(0, 7)) + '</text>' +
        '<rect x="' + barX + '" y="' + (y + 2) + '" width="' + barMaxW + '" height="9" rx="4" fill="#EAE2D2"/>' +
        '<rect x="' + barX + '" y="' + (y + 2) + '" width="' + w1 + '" height="9" rx="4" fill="#A63A32"/>' +
        '<text x="' + (barX + barMaxW + 6) + '" y="' + (y + 10) + '" font-size="10" fill="#A63A32">' + d.pct + '%</text>' +
        (d2
          ? '<rect x="' + barX + '" y="' + (y + 14) + '" width="' + barMaxW + '" height="9" rx="4" fill="#EAE2D2"/>' +
            '<rect x="' + barX + '" y="' + (y + 14) + '" width="' + w2 + '" height="9" rx="4" fill="#4E6A5C"/>' +
            '<text x="' + (barX + barMaxW + 6) + '" y="' + (y + 22) + '" font-size="10" fill="#4E6A5C">' + d2.pct + '%</text>'
          : '')
      );
    }).join("");
    return '<svg viewBox="0 0 ' + svgW + ' ' + svgH + '" style="width:100%;max-width:360px;display:block;margin:4px auto;">' + bars + '</svg>';
  }

  function buildDualComparisonNote(scaleId, recA, recB) {
    if (!recA || !recB || !recA.result || !recB.result) return "";
    var a = recA.result, b = recB.result;
    var na = recA.subjectName || "你", nb = recB.subjectName || "名士";
    if (scaleId === "ecr") {
      var dist = Math.hypot(a.avoidance - b.avoidance, a.anxiety - b.anxiety).toFixed(2);
      return na + "（" + a.primaryLabel + "）与 " + nb + "（" + b.primaryLabel + "）在依恋坐标系中的距离为 " + dist + "。" +
        (a.quadrant === b.quadrant ? "两人同处一个象限，情感节奏高度同频。" : "两人依恋姿态形成鲜明互补与张力。");
    }
    if (scaleId === "dnd") {
      var same = a.primaryLabel === b.primaryLabel;
      return na + "落在「" + a.primaryLabel + "」，" + nb + "落在「" + b.primaryLabel + "」。" +
        (same ? "阵营完全一致，堪称同道中人。" : "一守一变或一明一暗，碰撞起来格外有戏。");
    }
    if (scaleId === "humanity") {
      var diff = Math.abs(a.scorePct - b.scorePct);
      return na + "人类浓度 " + a.scorePct + "%，" + nb + "人类浓度 " + b.scorePct + "%，相差 " + diff + "%。";
    }
    return na + "主倾向「" + a.primaryLabel + "」，" + nb + "主倾向「" + b.primaryLabel + "」。";
  }

  // ==================== 4. Framed Xuan-Paper PNG Report Exporter ====================

  function exportReportPng(record, peerRecord) {
    if (!global.document || !record || !record.result) return "";
    var r = record.result;
    var W = 720;
    var highlights = Array.isArray(record.highlights) ? record.highlights.slice(0, 4) : [];
    var H = 560 + highlights.length * 46 + (peerRecord ? 90 : 0);
    var canvas = global.document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");

    ctx.fillStyle = "#F4EEE2";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#C5B49A";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    ctx.fillStyle = "#8C7D6A";
    ctx.font = "600 15px 'Noto Serif SC',serif";
    ctx.fillText("心测书院 · 灵魂量表档案", 44, 58);

    ctx.fillStyle = "#2C2824";
    ctx.font = "700 28px 'Noto Serif SC',serif";
    ctx.fillText(record.scaleTitle + " · " + (record.subjectName || "自测"), 44, 102);

    // Primary badge
    ctx.fillStyle = "#A63A32";
    ctx.fillRect(44, 124, Math.min(W - 88, 380), 42);
    ctx.fillStyle = "#FAF7F0";
    ctx.font = "700 20px 'Noto Serif SC',serif";
    ctx.fillText(r.primaryLabel, 60, 152);

    // Summary wrap
    ctx.fillStyle = "#4A4137";
    ctx.font = "16px 'Noto Serif SC',serif";
    var sum = String(r.summary || "");
    var y = 198;
    for (var i = 0; i < sum.length; i += 34) {
      ctx.fillText(sum.slice(i, i + 34), 44, y);
      y += 26;
    }

    // Dimension bars
    y += 12;
    var dims = (r.dimensions || []).slice(0, 6);
    for (var d = 0; d < dims.length; d++) {
      var dim = dims[d];
      ctx.fillStyle = "#473E34";
      ctx.font = "600 14px 'Noto Serif SC',serif";
      ctx.fillText(dim.label, 44, y + 14);
      ctx.fillStyle = "#E5DCCB";
      ctx.fillRect(180, y + 3, 420, 14);
      ctx.fillStyle = "#A63A32";
      ctx.fillRect(180, y + 3, Math.max(8, Math.round((clamp(dim.pct, 0, 100) / 100) * 420)), 14);
      ctx.fillStyle = "#6E6254";
      ctx.fillText(dim.pct + "%", 614, y + 14);
      y += 32;
    }

    if (peerRecord && peerRecord.result) {
      y += 14;
      ctx.fillStyle = "#3B5347";
      ctx.font = "700 16px 'Noto Serif SC',serif";
      ctx.fillText("双人对照：" + buildDualComparisonNote(record.scaleId, record, peerRecord).slice(0, 38), 44, y);
      y += 32;
    }

    if (highlights.length) {
      y += 10;
      ctx.fillStyle = "#2C2824";
      ctx.font = "700 15px 'Noto Serif SC',serif";
      ctx.fillText("答题内心独白", 44, y);
      y += 24;
      ctx.fillStyle = "#5A4F42";
      ctx.font = "14px 'Noto Serif SC',serif";
      for (var h = 0; h < highlights.length; h++) {
        ctx.fillText("Q" + highlights[h].q + "：「" + String(highlights[h].thought || "").slice(0, 36) + "」", 44, y);
        y += 28;
      }
    }

    if (record.comment) {
      y += 8;
      ctx.fillStyle = "#6E6254";
      ctx.font = "italic 14px 'Noto Serif SC',serif";
      ctx.fillText("总评：" + String(record.comment).slice(0, 40), 44, y);
    }

    return canvas.toDataURL("image/png");
  }

  return {
    scoreScale: scoreScale,
    parseBatchAnswerLLMResponse: parseBatchAnswerLLMResponse,
    renderResultSvg: renderResultSvg,
    buildDualComparisonNote: buildDualComparisonNote,
    exportReportPng: exportReportPng,
  };
});

