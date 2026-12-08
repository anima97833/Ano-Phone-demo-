/**
 * Milvus/weather_almanac_engine.js
 * 「天气 APP · 第二页：中国传统民俗黄历（协纪辨方）」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄双页挂载与分页小点，绝不膨胀主包）；100% 零 Emoji（手绘极简矢量 SVG）
 * 2. 优先调用已加载的 lunar-javascript（window.Solar / window.Lunar，源自清代《钦定协纪辨方书》），0ms 本地推演、0 Token 消耗
 * 3. 内置纯 JS 离线兜底历法（干支、建除十二神、彭祖百忌、基础宜忌与十二时辰），断网或 CDN 异常时绝不白屏
 * 4. 内置防误触左右滑动切页手势引擎（自动避开十二时辰横滑条与垂直滚动）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.WeatherAlmanacEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var _styleInjected = false;

  var WEEK_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  var STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
  var BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
  var ZODIACS = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"];
  var JIANCHU = ["建", "除", "满", "平", "定", "执", "破", "危", "成", "收", "开", "闭"];
  var PENGZU_GAN = [
    "甲不开仓财物耗散", "乙不栽植千株不长", "丙不修灶必见灾殃", "丁不剃头头必生疮", "戊不受田田主不祥",
    "己不破券二比并亡", "庚不经络织机虚张", "辛不合酱主人不尝", "壬不泱水更难提防", "癸不词讼理弱敌强"
  ];
  var PENGZU_ZHI = [
    "子不问卜自惹祸殃", "丑不冠带主不还乡", "寅不祭祀神鬼不尝", "卯不穿井水泉不香", "辰不哭泣必主重丧", "巳不远行财物伏藏",
    "午不苫盖屋主更张", "未不服药毒气入肠", "申不安床鬼祟入房", "酉不会客醉坐颠狂", "戌不吃犬作怪上床", "亥不嫁娶不利新郎"
  ];
  var SHICHEN_RANGES = [
    "23-01", "01-03", "03-05", "05-07", "07-09", "09-11",
    "11-13", "13-15", "15-17", "17-19", "19-21", "21-23"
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

  function isSameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function getCurrentShichenIdx(d) {
    var h = (d || new Date()).getHours();
    return Math.floor(((h + 1) % 24) / 2);
  }

  // ==================== 1. 历法数据层（lunar-javascript 优先 + 离线纯 JS 兜底） ====================

  function buildOfflineFallback(dateObj) {
    var y = dateObj.getFullYear();
    var m = dateObj.getMonth() + 1;
    var day = dateObj.getDate();
    // 儒略日基准推算日干支（2000-01-01 为戊午日，60 干支序号 54）
    var utcNow = Date.UTC(y, m - 1, day);
    var utcRef = Date.UTC(2000, 0, 1);
    var diffDays = Math.floor((utcNow - utcRef) / 86400000);
    var gzIdx = ((54 + diffDays) % 60 + 60) % 60;
    var stemIdx = gzIdx % 10;
    var branchIdx = gzIdx % 12;
    var yearStem = ((y - 4) % 10 + 10) % 10;
    var yearBranch = ((y - 4) % 12 + 12) % 12;
    var jcIdx = ((branchIdx - (m % 12)) % 12 + 12) % 12;
    var jcName = JIANCHU[jcIdx];
    var isHuangDao = ["除", "危", "定", "执", "成", "开"].indexOf(jcName) >= 0;
    var chongBranch = (branchIdx + 6) % 12;

    var times = BRANCHES.map(function (b, idx) {
      var good = ((gzIdx + idx) % 2 === 0);
      return {
        idx: idx,
        zhi: b + "时",
        ganZhi: STEMS[(stemIdx * 2 + idx) % 10] + b,
        range: SHICHEN_RANGES[idx],
        luck: good ? "吉" : "凶",
        tianShen: good ? "黄道" : "黑道",
        yi: good ? ["出行", "会友", "祈福"] : ["宜静守"],
        ji: good ? ["诸事无忌"] : ["动土", "争讼"]
      };
    });

    return {
      source: "offline_fallback",
      solarDate: y + "年" + pad2(m) + "月" + pad2(day) + "日",
      weekStr: WEEK_ZH[dateObj.getDay()],
      lunarDate: "传统历法（离线简版）",
      ganZhiLine: STEMS[yearStem] + BRANCHES[yearBranch] + "年（" + ZODIACS[yearBranch] + "） · " + STEMS[stemIdx] + BRANCHES[branchIdx] + "日",
      jieQiText: "",
      yi: isHuangDao ? ["祭祀", "祈福", "出行", "会亲友", "沐浴", "修整"] : ["扫舍", "静心", "读书", "沐浴"],
      ji: isHuangDao ? ["争讼", "词讼"] : ["动土", "破土", "远行", "嫁娶"],
      zhiXing: jcName + "日",
      tianShen: isHuangDao ? "黄道吉日" : "黑道平守",
      tianShenLuck: isHuangDao ? "吉" : "平",
      xiuName: "东方青龙宿",
      xiuLuck: isHuangDao ? "吉" : "平",
      xiuSong: "离线简版暂未载入二十八宿全歌诀，联网后自动加载《协纪辨方书》完整历法。",
      chongSha: "冲" + ZODIACS[chongBranch] + "（" + BRANCHES[chongBranch] + "）",
      naYin: "五行流转",
      positions: { xi: "东北", cai: "正南", fu: "西北" },
      pengZu: PENGZU_GAN[stemIdx] + " · " + PENGZU_ZHI[branchIdx],
      taiShen: "占门碓外东南",
      times: times
    };
  }

  function safeCall(fn, fallback) {
    try {
      var v = fn();
      return (v !== undefined && v !== null) ? v : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function getAlmanacData(dateInput) {
    var d = dateInput instanceof Date && !isNaN(dateInput.getTime()) ? dateInput : new Date();
    var Solar = global.Solar;
    if (!Solar || typeof Solar.fromYmd !== "function") {
      return buildOfflineFallback(d);
    }
    try {
      var solar = Solar.fromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
      var lunar = solar.getLunar();

      var jieQi = safeCall(function () { return lunar.getJieQi(); }, "");
      var nextJqText = "";
      if (!jieQi) {
        var nextJq = safeCall(function () { return lunar.getNextJieQi(true); }, null);
        if (nextJq && typeof nextJq.getName === "function" && typeof nextJq.getSolar === "function") {
          var jqSolar = nextJq.getSolar();
          var diff = Math.round((Date.UTC(jqSolar.getYear(), jqSolar.getMonth() - 1, jqSolar.getDay()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
          if (diff > 0) nextJqText = "距" + nextJq.getName() + "还有 " + diff + " 天";
        }
      }

      var rawYi = safeCall(function () { return lunar.getDayYi(); }, []);
      var rawJi = safeCall(function () { return lunar.getDayJi(); }, []);
      var yi = Array.isArray(rawYi) && rawYi.length ? rawYi : ["诸事皆宜"];
      var ji = Array.isArray(rawJi) && rawJi.length ? rawJi : ["诸事无忌"];

      var rawTimes = safeCall(function () { return lunar.getTimes(); }, []);
      var times = [];
      if (Array.isArray(rawTimes) && rawTimes.length >= 12) {
        for (var i = 0; i < 12; i++) {
          var t = rawTimes[i];
          if (!t) continue;
          times.push({
            idx: i,
            zhi: safeCall(function () { return t.getZhi(); }, BRANCHES[i]) + "时",
            ganZhi: safeCall(function () { return t.getGanZhi(); }, ""),
            range: SHICHEN_RANGES[i],
            luck: safeCall(function () { return t.getTianShenLuck(); }, "吉"),
            tianShen: safeCall(function () { return t.getTianShen(); }, ""),
            yi: safeCall(function () { return t.getYi(); }, []),
            ji: safeCall(function () { return t.getJi(); }, [])
          });
        }
      }

      var xiuBase = safeCall(function () { return lunar.getXiu(); }, "");
      var xiuAnimal = safeCall(function () { return lunar.getAnimal(); }, "");
      var tsName = safeCall(function () { return lunar.getDayTianShen(); }, "");
      var tsType = safeCall(function () { return lunar.getDayTianShenType(); }, "");
      var tsLuck = safeCall(function () { return lunar.getDayTianShenLuck(); }, "吉");

      return {
        source: "lunar-javascript",
        solarDate: d.getFullYear() + "年" + pad2(d.getMonth() + 1) + "月" + pad2(d.getDate()) + "日",
        weekStr: WEEK_ZH[d.getDay()],
        lunarDate: safeCall(function () { return lunar.getMonthInChinese() + "月" + lunar.getDayInChinese(); }, ""),
        ganZhiLine: [
          safeCall(function () { return lunar.getYearInGanZhi() + "年（" + lunar.getYearShengXiao() + "）"; }, ""),
          safeCall(function () { return lunar.getMonthInGanZhi() + "月"; }, ""),
          safeCall(function () { return lunar.getDayInGanZhi() + "日"; }, "")
        ].filter(Boolean).join(" · "),
        jieQiText: jieQi ? ("今日节气 · " + jieQi) : nextJqText,
        yi: yi,
        ji: ji,
        zhiXing: safeCall(function () { return lunar.getZhiXing() + "日"; }, ""),
        tianShen: [tsName, tsType].filter(Boolean).join(" · "),
        tianShenLuck: tsLuck,
        xiuName: xiuBase + (xiuAnimal ? xiuAnimal : "") + "宿",
        xiuLuck: safeCall(function () { return lunar.getXiuLuck(); }, ""),
        xiuSong: safeCall(function () { return lunar.getXiuSong(); }, ""),
        chongSha: "冲" + safeCall(function () { return lunar.getDayChongDesc(); }, "") + " · 煞" + safeCall(function () { return lunar.getDaySha(); }, ""),
        naYin: safeCall(function () { return lunar.getDayNaYin(); }, ""),
        positions: {
          xi: safeCall(function () { return lunar.getDayPositionXiDesc(); }, ""),
          cai: safeCall(function () { return lunar.getDayPositionCaiDesc(); }, ""),
          fu: safeCall(function () { return lunar.getDayPositionFuDesc(); }, "")
        },
        pengZu: [
          safeCall(function () { return lunar.getPengZuGan(); }, ""),
          safeCall(function () { return lunar.getPengZuZhi(); }, "")
        ].filter(Boolean).join(" · "),
        taiShen: safeCall(function () { return lunar.getDayPositionTai(); }, ""),
        times: times.length ? times : buildOfflineFallback(d).times
      };
    } catch (_) {
      return buildOfflineFallback(d);
    }
  }

  // ==================== 2. 宣纸朱墨 0-Emoji 黄历样式与手绘 SVG ====================

  var SVG = {
    prev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    compass: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/></svg>',
    star: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 14.8 9 21 9.6 16.3 13.8 17.7 20 12 16.8 6.3 20 7.7 13.8 3 9.6 9.2 9 12 3"/></svg>',
    scroll: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11a2 2 0 0 1 2 2V19a1.5 1.5 0 0 1-1.5 1.5H6.5A2.5 2.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1-1.5z"/><path d="M8 9h6M8 13h6"/></svg>',
    clock: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".han-alm-wrap{width:100%;max-width:450px;margin:0 auto;padding:12px 18px 26px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;color:#484C42;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;}",
      ".han-alm-hero{background:linear-gradient(180deg,#FDFCF8 0%,#F5F1E6 100%);border:1px solid #E3DCCB;border-radius:18px;padding:14px 16px;text-align:center;box-shadow:0 4px 14px rgba(80,74,58,0.05);position:relative;}",
      ".han-alm-date-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}",
      ".han-alm-step-btn{width:28px;height:28px;border-radius:50%;border:1px solid #DFD7C5;background:#FFF;color:#6E7364;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}",
      ".han-alm-step-btn:active{transform:scale(0.93);background:#F2EFE6;}",
      ".han-alm-solar{font-size:12.5px;font-weight:700;color:#6F7465;letter-spacing:0.5px;}",
      ".han-alm-today-btn{position:absolute;top:12px;right:48px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;border:1px solid #D8CBB3;background:#FFF;color:#8D5B3E;cursor:pointer;}",
      ".han-alm-lunar{font-size:26px;font-weight:800;color:#3E4437;letter-spacing:3px;margin:2px 0 4px;font-family:'STKaiti','KaiTi','Songti SC',serif;}",
      ".han-alm-gz{font-size:12px;color:#7A7E70;letter-spacing:0.5px;}",
      ".han-alm-jq{display:inline-block;margin-top:7px;font-size:11px;font-weight:700;color:#4B6E58;background:#EBF2EC;border:1px solid #D0E0D3;padding:2px 10px;border-radius:999px;}",
      ".han-alm-yiji{display:grid;grid-template-columns:1fr 1fr;gap:10px;}",
      ".han-alm-yiji-box{background:#FFF;border:1px solid #E6E2D5;border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:8px;}",
      ".han-alm-seal{width:24px;height:24px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:800;font-family:'STKaiti','KaiTi',serif;flex-shrink:0;}",
      ".han-alm-seal.yi{background:#E8F2EC;color:#3D6B4F;border:1px solid #C4DEC9;}",
      ".han-alm-seal.ji{background:#FAECEB;color:#B24738;border:1px solid #EBCAC5;}",
      ".han-alm-tags{display:flex;flex-wrap:wrap;gap:5px;}",
      ".han-alm-tag{font-size:11.5px;color:#4F5349;background:#F7F6F0;padding:2px 7px;border-radius:7px;}",
      ".han-alm-grid4{display:grid;grid-template-columns:1fr 1fr;gap:10px;}",
      ".han-alm-cell{background:#FFF;border:1px solid #E6E2D5;border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;}",
      ".han-alm-cell-k{font-size:11px;font-weight:700;color:#828778;display:inline-flex;align-items:center;gap:4px;}",
      ".han-alm-cell-v{font-size:13px;font-weight:700;color:#42473C;line-height:1.45;}",
      ".han-alm-cell-sub{font-size:11px;color:#7F8476;line-height:1.45;}",
      ".han-alm-strip{background:#FFF;border:1px solid #E6E2D5;border-radius:14px;padding:11px 13px;display:flex;flex-direction:column;gap:6px;}",
      ".han-alm-hours-scroll{display:flex;gap:6px;overflow-x:auto;padding:2px 0 4px;-webkit-overflow-scrolling:touch;scrollbar-width:none;}",
      ".han-alm-hours-scroll::-webkit-scrollbar{display:none;}",
      ".han-alm-hchip{flex-shrink:0;padding:6px 9px;border-radius:11px;border:1px solid #E3DFD2;background:#FAF9F4;text-align:center;cursor:pointer;min-width:52px;transition:all .15s;}",
      ".han-alm-hchip.active{background:#5C6353;border-color:#5C6353;color:#FFF;}",
      ".han-alm-hchip-l{font-size:10px;font-weight:700;margin-top:2px;}",
      ".han-alm-hdetail{background:#F8F6EF;border-radius:10px;padding:8px 10px;font-size:11.5px;color:#55594E;line-height:1.6;}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "han-weather-almanac-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  function mount(container) {
    if (!container || typeof document === "undefined") return;
    injectStyles();

    var curDate = new Date();
    var selectedHourIdx = getCurrentShichenIdx(curDate);
    var showXiuSong = false;

    function render() {
      var today = new Date();
      var isToday = isSameDay(curDate, today);
      var data = getAlmanacData(curDate);
      var activeHour = data.times[selectedHourIdx] || data.times[0];

      var yiHtml = data.yi.slice(0, 10).map(function (t) { return '<span class="han-alm-tag">' + escHtml(t) + "</span>"; }).join("");
      var jiHtml = data.ji.slice(0, 10).map(function (t) { return '<span class="han-alm-tag">' + escHtml(t) + "</span>"; }).join("");

      var hoursHtml = data.times.map(function (t) {
        var isAct = t.idx === selectedHourIdx;
        var isGood = t.luck === "吉";
        return (
          '<button type="button" class="han-alm-hchip ' + (isAct ? "active" : "") + '" data-hidx="' + t.idx + '">' +
            '<div style="font-size:12px;font-weight:700;">' + escHtml(t.zhi) + "</div>" +
            '<div style="font-size:9.5px;opacity:0.75;">' + escHtml(t.range) + "</div>" +
            '<div class="han-alm-hchip-l" style="color:' + (isAct ? "#F5E4B8" : (isGood ? "#437352" : "#B24738")) + ';">' + escHtml(t.luck) + "</div>" +
          "</button>"
        );
      }).join("");

      container.innerHTML =
        '<div class="han-alm-wrap">' +
          '<div class="han-alm-hero">' +
            '<div class="han-alm-date-bar">' +
              '<button type="button" class="han-alm-step-btn" id="almPrevDay" title="前一日">' + SVG.prev + "</button>" +
              '<div class="han-alm-solar">' + escHtml(data.solarDate + " · " + data.weekStr) + "</div>" +
              '<button type="button" class="han-alm-step-btn" id="almNextDay" title="后一日">' + SVG.next + "</button>" +
            "</div>" +
            (!isToday ? '<button type="button" class="han-alm-today-btn" id="almBackToday">回今日</button>' : "") +
            '<div class="han-alm-lunar">' + escHtml(data.lunarDate) + "</div>" +
            '<div class="han-alm-gz">' + escHtml(data.ganZhiLine) + "</div>" +
            (data.jieQiText ? '<div class="han-alm-jq">' + escHtml(data.jieQiText) + "</div>" : "") +
            '<div style="margin-top:8px;display:flex;justify-content:center;">' +
              '<button type="button" id="almForwardBtn" style="display:inline-flex;align-items:center;gap:4px;padding:4px 12px;border-radius:999px;border:1px solid rgba(155,58,48,0.28);background:rgba(255,253,248,0.85);color:#8F3B31;font-size:11.5px;font-weight:600;cursor:pointer;">' +
                '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/></svg>' +
                '<span>转发黄历至传讯</span>' +
              '</button>' +
            '</div>' +
          "</div>" +

          '<div class="han-alm-yiji">' +
            '<div class="han-alm-yiji-box">' +
              '<div style="display:flex;align-items:center;gap:6px;"><span class="han-alm-seal yi">宜</span><span style="font-size:12px;font-weight:700;color:#4B6E58;">今日宜行</span></div>' +
              '<div class="han-alm-tags">' + yiHtml + "</div>" +
            "</div>" +
            '<div class="han-alm-yiji-box">' +
              '<div style="display:flex;align-items:center;gap:6px;"><span class="han-alm-seal ji">忌</span><span style="font-size:12px;font-weight:700;color:#B24738;">今日忌避</span></div>' +
              '<div class="han-alm-tags">' + jiHtml + "</div>" +
            "</div>" +
          "</div>" +

          '<div class="han-alm-grid4">' +
            '<div class="han-alm-cell">' +
              '<div class="han-alm-cell-k">' + SVG.scroll + "<span>建除 · 值神</span></div>" +
              '<div class="han-alm-cell-v">' + escHtml(data.zhiXing) + ' <span style="font-size:11px;color:' + (data.tianShenLuck === "吉" ? "#437352" : "#B24738") + ';">' + escHtml(data.tianShenLuck) + "</span></div>" +
              '<div class="han-alm-cell-sub">' + escHtml(data.tianShen) + "</div>" +
            "</div>" +
            '<div class="han-alm-cell" id="almXiuCard" style="cursor:pointer;" title="点击展开星宿歌诀">' +
              '<div class="han-alm-cell-k">' + SVG.star + "<span>二十八宿</span></div>" +
              '<div class="han-alm-cell-v">' + escHtml(data.xiuName) + ' <span style="font-size:11px;color:' + (data.xiuLuck === "吉" ? "#437352" : "#B24738") + ';">' + escHtml(data.xiuLuck) + "</span></div>" +
              '<div class="han-alm-cell-sub">' + (showXiuSong ? escHtml(data.xiuSong) : "点击查看古籍星宿歌诀 ›") + "</div>" +
            "</div>" +
            '<div class="han-alm-cell">' +
              '<div class="han-alm-cell-k">' + SVG.compass + "<span>冲煞 · 纳音</span></div>" +
              '<div class="han-alm-cell-v">' + escHtml(data.chongSha) + "</div>" +
              '<div class="han-alm-cell-sub">纳音五行：' + escHtml(data.naYin) + "</div>" +
            "</div>" +
            '<div class="han-alm-cell">' +
              '<div class="han-alm-cell-k">' + SVG.compass + "<span>吉神方位</span></div>" +
              '<div class="han-alm-cell-sub" style="color:#484C42;font-weight:600;">喜神：' + escHtml(data.positions.xi || "—") + "<br/>财神：" + escHtml(data.positions.cai || "—") + "<br/>福神：" + escHtml(data.positions.fu || "—") + "</div>" +
            "</div>" +
          "</div>" +

          '<div class="han-alm-strip">' +
            '<div class="han-alm-cell-k">' + SVG.scroll + "<span>彭祖百忌 · 胎神占方</span></div>" +
            '<div style="font-size:12.5px;color:#484C42;line-height:1.55;">' + escHtml(data.pengZu) + "</div>" +
            (data.taiShen ? '<div style="font-size:11.5px;color:#7F8476;">胎神：' + escHtml(data.taiShen) + "</div>" : "") +
          "</div>" +

          '<div class="han-alm-strip">' +
            '<div class="han-alm-cell-k">' + SVG.clock + "<span>十二时辰吉凶（点选查看宜忌）</span></div>" +
            '<div class="han-alm-hours-scroll">' + hoursHtml + "</div>" +
            (activeHour ? (
              '<div class="han-alm-hdetail">' +
                '<strong>' + escHtml(activeHour.zhi + "（" + activeHour.ganZhi + " · " + activeHour.range + "）") + '</strong> · ' +
                '<span style="color:' + (activeHour.luck === "吉" ? "#437352" : "#B24738") + ';font-weight:700;">' + escHtml(activeHour.tianShen + " " + activeHour.luck) + "</span><br/>" +
                '<span>宜：' + escHtml((activeHour.yi && activeHour.yi.length ? activeHour.yi : ["无"]).slice(0, 6).join("、")) + "</span><br/>" +
                '<span>忌：' + escHtml((activeHour.ji && activeHour.ji.length ? activeHour.ji : ["无"]).slice(0, 6).join("、")) + "</span>" +
              "</div>"
            ) : "") +
          "</div>" +
        "</div>";

      container.querySelector("#almPrevDay").onclick = function () {
        curDate = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate() - 1);
        showXiuSong = false;
        render();
      };
      container.querySelector("#almNextDay").onclick = function () {
        curDate = new Date(curDate.getFullYear(), curDate.getMonth(), curDate.getDate() + 1);
        showXiuSong = false;
        render();
      };
      var backToday = container.querySelector("#almBackToday");
      if (backToday) {
        backToday.onclick = function () {
          curDate = new Date();
          selectedHourIdx = getCurrentShichenIdx(curDate);
          showXiuSong = false;
          render();
        };
      }
      var fwdBtn = container.querySelector("#almForwardBtn");
      if (fwdBtn) {
        fwdBtn.onclick = function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          if (global.WeatherChatForwardEngine && typeof global.WeatherChatForwardEngine.openForwardAlmanac === "function") {
            global.WeatherChatForwardEngine.openForwardAlmanac({
              solarDate: data.solarDate,
              weekZh: data.weekStr,
              lunarDate: data.lunarDate,
              ganZhi: data.ganZhiLine,
              jieQi: data.jieQiText || "",
              jianChu: (data.zhiXing || "") + (data.tianShen ? (" · " + data.tianShen + (data.tianShenLuck || "")) : ""),
              yi: data.yi || [],
              ji: data.ji || [],
              xiu: (data.xiuName || "") + (data.xiuLuck ? ("（" + data.xiuLuck + "）") : ""),
              xiuSong: data.xiuSong || "",
              chongSha: data.chongSha || "",
              pengZu: data.pengZu || "",
              taiShen: data.taiShen || "",
              curShichen: activeHour ? (activeHour.zhi + "（" + activeHour.range + "）" + activeHour.tianShen + activeHour.luck) : ""
            });
          }
        };
      }
      var xiuCard = container.querySelector("#almXiuCard");
      if (xiuCard) {
        xiuCard.onclick = function () { showXiuSong = !showXiuSong; render(); };
      }
      container.querySelectorAll(".han-alm-hchip").forEach(function (btn) {
        btn.onclick = function () {
          selectedHourIdx = Number(btn.getAttribute("data-hidx")) || 0;
          render();
        };
      });
    }

    render();
  }

  // ==================== 3. 防误触左右滑动切页手势引擎 ====================

  function bindSwipe(el, getPage, onPageChange) {
    if (!el || typeof el.addEventListener !== "function") return function () {};
    var startX = 0, startY = 0, tracking = false;

    var onStart = function (ev) {
      if (!ev.touches || ev.touches.length !== 1) return;
      var target = ev.target;
      // 避开十二时辰横滑条与弹层
      if (target && target.closest && target.closest(".han-alm-hours-scroll, .han-wh-overlay, input, textarea")) {
        tracking = false;
        return;
      }
      startX = ev.touches[0].clientX;
      startY = ev.touches[0].clientY;
      tracking = true;
    };

    var onEnd = function (ev) {
      if (!tracking || !ev.changedTouches || !ev.changedTouches.length) return;
      tracking = false;
      var dx = ev.changedTouches[0].clientX - startX;
      var dy = ev.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        var cur = typeof getPage === "function" ? getPage() : 0;
        if (dx < 0 && cur === 0) onPageChange(1);
        else if (dx > 0 && cur === 1) onPageChange(0);
      }
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    return function detach() {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchend", onEnd);
    };
  }

  return {
    version: VERSION,
    getAlmanacData: getAlmanacData,
    mount: mount,
    bindSwipe: bindSwipe
  };
});

