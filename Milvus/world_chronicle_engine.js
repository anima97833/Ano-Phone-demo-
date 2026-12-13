/**
 * Milvus/world_chronicle_engine.js
 * 「东汉十三州 · 活态天下枢机」独立模块化引擎
 *
 * 定位：全小手机共享的「时间宝石（四季因果推演）× 宇宙魔方（全机活态世界书反哺）」
 * 1. 全十三州确定性因果状态簿（告别 3 州随机硬凑，13 州全部有据可查、标明因果来源）
 * 2. 传讯私聊双向感应（聊天提及真实州郡灾异/战事/祥瑞 -> 实时改写州郡数值与邸报）
 * 3. 活态世界书反哺（buildLiveWorldSummary 严格 <= 220 字，支持顶栏一键开关，防日常闲聊出戏）
 * 4. 名士记忆反哺（支持将重大施政/平灾/岁终功绩一键铭刻至「东汉十三州密卷」）
 * 5. 全程 0 Emoji，全手绘矢量 SVG
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.WorldChronicleEngine = api;
    root.WorldChronicleModal = api.WorldChronicleModal;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var STORAGE_KEY = "t13_statistics_data_v2";
  var LINK_ENABLED_KEY = "milvus_world_chronicle_link_enabled";
  var SEASONS = ["春耕", "夏耘", "秋收", "冬藏"];

  // 严格与 T13StatisticsPage 的 allProvinces 索引顺序一致
  var ALL_PROVINCES = [
    "冀州", "徐州", "扬州", "豫州", "荆州", "益州",
    "司隶", "幽州", "并州", "凉州", "交州", "青州", "兖州"
  ];

  var PROVINCE_ALIASES = {
    "冀州": ["冀州", "邺城", "南皮", "中山", "常山", "巨鹿", "河间", "渤海", "袁绍旧部"],
    "徐州": ["徐州", "彭城", "下邳", "琅琊", "广陵北", "东海", "小沛", "郯城"],
    "扬州": ["扬州", "广陵", "广陵王府", "江东", "吴郡", "会稽", "庐江", "丹阳", "豫章", "建业", "寿春", "曲阿"],
    "豫州": ["豫州", "许昌", "许都", "颍川", "汝南", "沛国", "陈国", "梁国", "谯县"],
    "荆州": ["荆州", "襄阳", "江陵", "南阳", "新野", "长沙", "零陵", "桂阳", "武陵", "江夏", "樊城"],
    "益州": ["益州", "成都", "巴蜀", "蜀中", "蜀地", "汉中", "梓潼", "绵竹", "巴郡", "永安", "白帝城"],
    "司隶": ["司隶", "洛阳", "长安", "京畿", "弘农", "河内", "河东", "京兆", "虎牢关", "潼关"],
    "幽州": ["幽州", "涿郡", "蓟城", "右北平", "辽东", "渔阳", "上谷", "代郡", "易京"],
    "并州": ["并州", "晋阳", "太原", "上党", "雁门", "云中", "五原", "朔方", "河套"],
    "凉州": ["凉州", "西凉", "武威", "金城", "陇西", "天水", "敦煌", "酒泉", "张掖", "安定"],
    "交州": ["交州", "交趾", "番禺", "南海", "合浦", "苍梧", "郁林", "岭南"],
    "青州": ["青州", "临淄", "北海", "东莱", "平原", "济南", "齐国", "乐安"],
    "兖州": ["兖州", "陈留", "昌邑", "泰山", "济阴", "东郡", "任城", "山阳", "濮阳", "鄄城"]
  };

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function normalizeRegionToProvince(rawText) {
    var s = String(rawText || "").trim();
    if (!s) return "";
    for (var i = 0; i < ALL_PROVINCES.length; i++) {
      if (s === ALL_PROVINCES[i] || s.indexOf(ALL_PROVINCES[i]) !== -1) {
        return ALL_PROVINCES[i];
      }
    }
    var keys = Object.keys(PROVINCE_ALIASES);
    for (var j = 0; j < keys.length; j++) {
      var prov = keys[j];
      var list = PROVINCE_ALIASES[prov];
      for (var k = 0; k < list.length; k++) {
        if (s.indexOf(list[k]) !== -1) return prov;
      }
    }
    return "";
  }

  function createDefaultStatsData() {
    var ids = ["core_pop", "core_grain", "core_tax", "core_army", "core_order", "ind_agri", "ind_craft", "ind_fish"];
    var init = {};
    ids.forEach(function (id) {
      init[id] = ALL_PROVINCES.map(function (_, i) { return 45 + (i * 7) % 45; });
    });
    return init;
  }

  function loadWorldPayload() {
    var fallback = {
      statsData: createDefaultStatsData(),
      disasters: [],
      customNotes: [],
      yearCount: 1,
      seasonIndex: 0,
      edictPoints: 3,
      annualArchives: [],
      yearStartAvgScore: 55
    };
    if (!global.localStorage) return fallback;
    var parsed = safeJsonParse(global.localStorage.getItem(STORAGE_KEY) || "null", null);
    if (!parsed || typeof parsed !== "object") return fallback;
    return Object.assign({}, fallback, parsed, {
      statsData: parsed.statsData || fallback.statsData,
      disasters: Array.isArray(parsed.disasters) ? parsed.disasters : []
    });
  }

  function saveWorldPayload(payload) {
    if (!global.localStorage || !payload) return;
    try {
      payload.updatedAt = new Date().toLocaleDateString("zh-CN");
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-world-chronicle-updated", { detail: { updatedAt: Date.now() } }));
      }
    } catch (_) {}
  }

  // ==================== 1. 枢机联动总开关 ====================

  function isLiveWorldLinkEnabled() {
    try {
      if (!global.localStorage) return true;
      return global.localStorage.getItem(LINK_ENABLED_KEY) !== "0";
    } catch (_) {
      return true;
    }
  }

  function setLiveWorldLinkEnabled(enabled) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(LINK_ENABLED_KEY, enabled ? "1" : "0");
      }
    } catch (_) {}
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-world-chronicle-updated", { detail: { linkEnabled: Boolean(enabled) } }));
      }
    } catch (_) {}
    return Boolean(enabled);
  }

  // ==================== 2. 全十三州确定性因果引擎 ====================

  function deriveSingleProvinceEntry(region, idx, statsData, seasonIndex) {
    var pop = Number((statsData.core_pop && statsData.core_pop[idx]) || 50);
    var grain = Number((statsData.core_grain && statsData.core_grain[idx]) || 50);
    var tax = Number((statsData.core_tax && statsData.core_tax[idx]) || 50);
    var army = Number((statsData.core_army && statsData.core_army[idx]) || 50);
    var order = Number((statsData.core_order && statsData.core_order[idx]) || 50);
    var agri = Number((statsData.ind_agri && statsData.ind_agri[idx]) || 50);
    var craft = Number((statsData.ind_craft && statsData.ind_craft[idx]) || 50);
    var fish = Number((statsData.ind_fish && statsData.ind_fish[idx]) || 50);
    var seasonTag = SEASONS[seasonIndex || 0] || "春耕";
    var isHarvest = seasonIndex === 2;

    if (grain < 35) {
      return {
        region: region,
        type: "灾异",
        level: grain < 25 ? "告急" : "严重",
        text: seasonTag + "太仓粮储见底（" + grain + "），市面米价腾贵，亟待开仓赈济或兴修农桑。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    if (order < 42) {
      return {
        region: region,
        type: "灾异",
        level: order < 32 ? "告急" : "预警",
        text: seasonTag + "民心治安偏低（" + order + "），郡县流民躁动，需速减田租或整肃兵防安民。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    if (army < 32 && order < 58) {
      return {
        region: region,
        type: "预警",
        level: "预警",
        text: seasonTag + "关隘守备空虚（兵额 " + army + "），偶有游寇窥伺商道。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    if (agri >= 74 && (isHarvest || grain >= 72)) {
      return {
        region: region,
        type: "祥瑞",
        level: isHarvest ? "大稔" : "丰茂",
        text: seasonTag + "风调雨顺、农桑兴盛，太仓盈余，四方流民慕名归附。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    if (craft + fish >= 145 && tax >= 68) {
      return {
        region: region,
        type: "祥瑞",
        level: "富庶",
        text: seasonTag + "工坊织造与漕运商旅络绎不绝，府库充盈。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    if (order >= 78 && pop >= 70) {
      return {
        region: region,
        type: "祥瑞",
        level: "安泰",
        text: seasonTag + "政通人和，乡里安宁，市井烟火平稳有序。",
        source: "rule",
        updatedAt: Date.now()
      };
    }
    return {
      region: region,
      type: "平稳",
      level: "安稳",
      text: seasonTag + "境内无大灾大难，民生粮饷运转如常（丁口 " + pop + " · 民心 " + order + "）。",
      source: "rule",
      updatedAt: Date.now()
    };
  }

  /**
   * 为全部 13 个州生成/补全因果状态（保留未化解的传讯触发事件与本季刚施政成果）
   */
  function computeAllThirteenChronicle(statsData, existingEntries, seasonIndex, opts) {
    var keepSticky = !opts || opts.keepSticky !== false;
    var byRegion = {};
    if (Array.isArray(existingEntries)) {
      existingEntries.forEach(function (d) {
        if (d && d.region) byRegion[d.region] = d;
      });
    }

    return ALL_PROVINCES.map(function (prov, idx) {
      var prev = byRegion[prov];
      // 若为近期传讯触发的未平息灾异，保留 1 季黏性（stickyTurns > 0 时递减）
      if (keepSticky && prev && prev.source === "chat" && Number(prev.stickyTurns || 0) > 0) {
        return Object.assign({}, prev, {
          stickyTurns: Math.max(0, Number(prev.stickyTurns) - 1)
        });
      }
      // 仅补全模式（hydrate）下保留已有自定义/施政条目
      if (opts && opts.hydrateOnly && prev && prev.text) {
        return Object.assign({ source: prev.source || "init" }, prev);
      }
      return deriveSingleProvinceEntry(prov, idx, statsData || createDefaultStatsData(), seasonIndex || 0);
    });
  }

  function hydrateAllThirteenDisasters(statsData, existingEntries, seasonIndex) {
    return computeAllThirteenChronicle(statsData, existingEntries, seasonIndex, { hydrateOnly: true, keepSticky: true });
  }

  // ==================== 3. 传讯聊天 -> 州郡实时感应写入 ====================

  function applyChatWorldEvent(opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    var region = normalizeRegionToProvince(o.regionRaw || o.region);
    if (!region) return { ok: false, reason: "unrecognized_province" };

    var summary = String(o.summary || "").trim().slice(0, 80);
    if (!summary || summary.length < 3) return { ok: false, reason: "empty_summary" };

    var rawType = String(o.eventType || "").trim();
    var type = "平稳";
    var level = "传闻";
    if (/灾|旱|涝|水患|蝗|疫|雪|饥|荒|乱|盗|匪/.test(rawType + summary)) {
      type = "灾异";
      level = "传讯告急";
    } else if (/战|兵|袭|围|乱军|贼寇/.test(rawType + summary)) {
      type = "灾异";
      level = "烽烟预警";
    } else if (/平|赈|捷|胜|丰|稔|兴|盛|祥瑞|大治|商/.test(rawType + summary)) {
      type = "祥瑞";
      level = "传讯佳音";
    } else {
      type = "预警";
      level = "时局异动";
    }

    var payload = loadWorldPayload();
    var pIdx = ALL_PROVINCES.indexOf(region);
    var stats = payload.statsData || createDefaultStatsData();
    if (pIdx >= 0) {
      if (type === "灾异") {
        if (/战|兵|袭|围/.test(rawType + summary)) {
          stats.core_army[pIdx] = Math.max(10, Number(stats.core_army[pIdx] || 50) - 5);
          stats.core_order[pIdx] = Math.max(10, Number(stats.core_order[pIdx] || 50) - 6);
        } else {
          stats.core_grain[pIdx] = Math.max(10, Number(stats.core_grain[pIdx] || 50) - 6);
          stats.core_order[pIdx] = Math.max(10, Number(stats.core_order[pIdx] || 50) - 5);
        }
      } else if (type === "祥瑞") {
        stats.core_grain[pIdx] = Math.min(100, Number(stats.core_grain[pIdx] || 50) + 5);
        stats.core_order[pIdx] = Math.min(100, Number(stats.core_order[pIdx] || 50) + 6);
      }
    }

    var fullList = hydrateAllThirteenDisasters(stats, payload.disasters, payload.seasonIndex);
    var who = String(o.charName || "名士").trim();
    var nextEntry = {
      region: region,
      type: type,
      level: level,
      text: "（" + who + "传讯提及）" + summary,
      source: "chat",
      sourceCharName: who,
      stickyTurns: 1,
      updatedAt: Date.now()
    };
    var updatedList = fullList.map(function (d) {
      return d.region === region ? nextEntry : d;
    });

    payload.statsData = stats;
    payload.disasters = updatedList;
    saveWorldPayload(payload);

    return {
      ok: true,
      region: region,
      type: type,
      level: level,
      entry: nextEntry
    };
  }

  // ==================== 4. 活态世界书反哺（严格 <= 220 字） ====================

  function buildLiveWorldSummary() {
    if (!isLiveWorldLinkEnabled()) return "";
    var payload = loadWorldPayload();
    var stats = payload.statsData || createDefaultStatsData();
    var list = hydrateAllThirteenDisasters(stats, payload.disasters, payload.seasonIndex);
    var yearCount = Number(payload.yearCount || 1);
    var seasonTag = SEASONS[payload.seasonIndex || 0] || "春耕";

    var alerts = list.filter(function (d) { return d && (d.type === "灾异" || d.type === "预警"); });
    var goods = list.filter(function (d) { return d && d.type === "祥瑞"; });

    // 计算十三州均分
    var sumScore = 0;
    for (var i = 0; i < ALL_PROVINCES.length; i++) {
      sumScore += Math.round(
        Number((stats.core_pop && stats.core_pop[i]) || 50) * 0.25 +
        Number((stats.core_grain && stats.core_grain[i]) || 50) * 0.25 +
        Number((stats.core_tax && stats.core_tax[i]) || 50) * 0.2 +
        Number((stats.core_army && stats.core_army[i]) || 50) * 0.15 +
        Number((stats.core_order && stats.core_order[i]) || 50) * 0.15
      );
    }
    var avgScore = Math.round(sumScore / ALL_PROVINCES.length);
    var trend = avgScore >= 75 ? "海晏河清" : avgScore >= 62 ? "政通人和" : avgScore >= 50 ? "大体平稳" : "民生偏紧";

    var alertStr = alerts.length > 0
      ? alerts.slice(0, 3).map(function (a) {
          return a.region + "(" + a.level + (a.source === "chat" && a.sourceCharName ? "·" + a.sourceCharName + "提及" : "") + ")";
        }).join("、")
      : "十三州暂无大灾";

    var goodStr = goods.length > 0
      ? goods.slice(0, 2).map(function (g) { return g.region + "(" + g.level + ")"; }).join("、")
      : "";

    var lines = [
      "【活态天下时局 · 建安第" + yearCount + "年·" + seasonTag + "（均分" + avgScore + "·" + trend + "）】",
      "告急/异动：" + alertStr + "。" + (goodStr ? "兴盛/已赈：" + goodStr + "。" : ""),
      "说明：仅在聊到天下时局、各地风物或相关州郡时自然提及，日常闲聊切勿生硬播报。"
    ];
    return lines.join("\n").slice(0, 220);
  }

  // ==================== 5. 反哺名士「东汉十三州密卷」 ====================

  async function inscribeToThirteenProvinces(charId, charName, entry, yearCount, seasonIndex) {
    var cid = String(charId || "").trim();
    if (!cid || !entry || !entry.region) return { ok: false, reason: "缺少名士或州郡信息" };
    if (!global.ThirteenProvincesEngine || typeof global.ThirteenProvincesEngine.addScroll !== "function") {
      return { ok: false, reason: "未检测到东汉十三州密卷引擎" };
    }
    var seasonTag = SEASONS[seasonIndex || 0] || "春耕";
    var content =
      "建安第" + (yearCount || 1) + "年" + seasonTag + "，主公与" + (charName || "名士") +
      "共观" + entry.region + "政情（" + entry.level + "）：" + String(entry.text || "").slice(0, 68);
    try {
      await global.ThirteenProvincesEngine.addScroll(cid, {
        province: entry.region,
        content: content,
        entities: [entry.region, charName || "名士", "州郡统计年表"],
        importance: entry.type === "灾异" ? 8 : 7,
        source: "world_chronicle"
      });
      return { ok: true, province: entry.region };
    } catch (e) {
      return { ok: false, reason: String((e && e.message) || e || "铭刻失败") };
    }
  }

  // ==================== 6. 全景十三州邸报弹窗（0 Emoji，手绘 SVG） ====================

  function sourceLabel(src) {
    if (src === "chat") return "传讯触发";
    if (src === "edict") return "施政化解";
    if (src === "rule") return "数值因果";
    return "初始时局";
  }

  function WorldChronicleModal(props) {
    var React = global.React;
    if (!React || !props || !props.isOpen) return null;
    var h = React.createElement;
    var useState = React.useState;

    var onClose = props.onClose || function () {};
    var onSelectProvince = props.onSelectProvince || function () {};
    var statsData = props.statsData || createDefaultStatsData();
    var seasonIndex = Number(props.seasonIndex || 0);
    var yearCount = Number(props.yearCount || 1);
    var companionChar = props.companionChar || null;

    var allList = hydrateAllThirteenDisasters(statsData, props.disasters, seasonIndex);
    var _filter = useState("all"); // "all" | "alert" | "good" | "calm"
    var filter = _filter[0];
    var setFilter = _filter[1];

    var _linkOn = useState(isLiveWorldLinkEnabled);
    var linkOn = _linkOn[0];
    var setLinkOn = _linkOn[1];

    var _notice = useState("");
    var notice = _notice[0];
    var setNotice = _notice[1];

    var alertCount = allList.filter(function (d) { return d.type === "灾异" || d.type === "预警"; }).length;
    var goodCount = allList.filter(function (d) { return d.type === "祥瑞"; }).length;
    var calmCount = allList.length - alertCount - goodCount;

    var filtered = allList.filter(function (d) {
      if (filter === "alert") return d.type === "灾异" || d.type === "预警";
      if (filter === "good") return d.type === "祥瑞";
      if (filter === "calm") return d.type !== "灾异" && d.type !== "预警" && d.type !== "祥瑞";
      return true;
    });

    var flash = function (msg) {
      setNotice(msg);
      setTimeout(function () { setNotice(function (p) { return p === msg ? "" : p; }); }, 2800);
    };

    return h(
      "div",
      {
        onClick: function (e) { if (e.target === e.currentTarget) onClose(); },
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 100250,
          background: "rgba(28, 22, 16, 0.56)",
          backdropFilter: "blur(4px)",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center"
        }
      },
      h(
        "div",
        {
          style: {
            width: "100%",
            maxWidth: "460px",
            maxHeight: "86dvh",
            background: "#FAF6EC",
            borderTopLeftRadius: "22px",
            borderTopRightRadius: "22px",
            borderTop: "2px solid #B84A39",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            fontFamily: "'Noto Serif SC','Songti SC',serif",
            color: "#3F372E"
          }
        },
        // 顶栏
        h(
          "div",
          { style: { flexShrink: 0, padding: "14px 16px 10px", background: "#F3ECE0", borderBottom: "1px solid #E3D8C6" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
            h(
              "div",
              null,
              h("div", { style: { fontSize: "15.5px", fontWeight: 900, color: "#3D3228" } }, "东汉十三州 · 天下风云全邸报"),
              h("div", { style: { fontSize: "11px", color: "#7E6F5E", marginTop: "2px" } }, "建安第 " + yearCount + " 年 · " + (SEASONS[seasonIndex] || "春耕") + " ｜ 全部 13 州因果实况")
            ),
            h(
              "button",
              {
                type: "button",
                onClick: onClose,
                style: { border: "1px solid #D5C8B3", background: "#FFFDF8", color: "#6B5E4E", borderRadius: "999px", padding: "4px 11px", fontSize: "11.5px", fontWeight: 700, cursor: "pointer" }
              },
              "关闭"
            )
          ),
          // 活态世界书枢机联动开关条
          h(
            "div",
            {
              style: {
                marginTop: "9px",
                padding: "7px 10px",
                borderRadius: "10px",
                background: linkOn ? "#EEF6F0" : "#F5F1E9",
                border: "1px solid " + (linkOn ? "#BBD6C2" : "#DFD5C3"),
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px"
              }
            },
            h(
              "div",
              { style: { minWidth: 0 } },
              h("div", { style: { fontSize: "11.5px", fontWeight: 800, color: linkOn ? "#356648" : "#7A6D5E" } }, "活态天下枢机 · 反哺全小手机世界书"),
              h("div", { style: { fontSize: "10px", color: "#7B7062", marginTop: "1px" } }, linkOn ? "已开启：私聊/朋友圈等可自然感知当前十三州时局（<=220字）" : "已暂停：州郡推演暂不注入传讯世界书")
            ),
            h(
              "button",
              {
                type: "button",
                onClick: function () {
                  var next = setLiveWorldLinkEnabled(!linkOn);
                  setLinkOn(next);
                  flash(next ? "已开启天下枢机联动：全机世界书将实时同步十三州时局" : "已暂停天下枢机联动");
                },
                style: {
                  border: "none",
                  borderRadius: "999px",
                  padding: "4px 11px",
                  background: linkOn ? "#3F7655" : "#B5A897",
                  color: "#FFFFFF",
                  fontSize: "11px",
                  fontWeight: 800,
                  cursor: "pointer",
                  flexShrink: 0
                }
              },
              linkOn ? "已开启" : "已暂停"
            )
          ),
          // 分组筛选
          h(
            "div",
            { style: { display: "flex", gap: "6px", marginTop: "9px", flexWrap: "wrap" } },
            [
              { key: "all", label: "全部 (" + allList.length + ")" },
              { key: "alert", label: "灾异/预警 (" + alertCount + ")" },
              { key: "good", label: "祥瑞 (" + goodCount + ")" },
              { key: "calm", label: "平稳 (" + calmCount + ")" }
            ].map(function (f) {
              var act = filter === f.key;
              return h(
                "button",
                {
                  key: f.key,
                  type: "button",
                  onClick: function () { setFilter(f.key); },
                  style: {
                    border: act ? "1.2px solid #B84A39" : "1px solid #DDD1BE",
                    background: act ? "#B84A39" : "#FFFDF8",
                    color: act ? "#FFFFFF" : "#6B5E4E",
                    borderRadius: "999px",
                    padding: "3px 10px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }
                },
                f.label
              );
            })
          )
        ),

        notice &&
          h("div", { style: { flexShrink: 0, background: "#3D3228", color: "#FAF6EC", fontSize: "11.5px", textAlign: "center", padding: "6px 12px" } }, notice),

        // 十三州列表
        h(
          "div",
          { className: "no-scrollbar", style: { flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: "12px 14px 20px", display: "flex", flexDirection: "column", gap: "9px" } },
          filtered.map(function (item) {
            var isAlert = item.type === "灾异" || item.type === "预警";
            var isGood = item.type === "祥瑞";
            return h(
              "div",
              {
                key: item.region,
                style: {
                  background: "#FFFFFF",
                  border: "1px solid " + (isAlert ? "#E5B4AA" : isGood ? "#BFD7C5" : "#E6DEC9"),
                  borderLeft: "4px solid " + (isAlert ? "#B84A39" : isGood ? "#4C8560" : "#A89B87"),
                  borderRadius: "12px",
                  padding: "10px 12px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px"
                }
              },
              h(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" } },
                h(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "6px" } },
                  h("span", { style: { fontSize: "13.5px", fontWeight: 900, color: "#3D3228" } }, item.region),
                  h(
                    "span",
                    {
                      style: {
                        fontSize: "10px",
                        fontWeight: 800,
                        padding: "1.5px 7px",
                        borderRadius: "999px",
                        background: isAlert ? "#FBEAE6" : isGood ? "#EAF5EE" : "#F3EFE6",
                        color: isAlert ? "#B84A39" : isGood ? "#3E7351" : "#786C5D"
                      }
                    },
                    item.type + " · " + item.level
                  )
                ),
                h(
                  "span",
                  {
                    style: {
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "1.5px 7px",
                      borderRadius: "999px",
                      background: item.source === "chat" ? "#FFF2DC" : "#F4F0E8",
                      color: item.source === "chat" ? "#A66318" : "#857867"
                    }
                  },
                  sourceLabel(item.source)
                )
              ),
              h("div", { style: { fontSize: "12px", color: "#574D42", lineHeight: 1.6 } }, item.text),
              h(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "8px", paddingTop: "3px" } },
                companionChar &&
                  h(
                    "button",
                    {
                      type: "button",
                      onClick: async function () {
                        var r = await inscribeToThirteenProvinces(companionChar.id, companionChar.name, item, yearCount, seasonIndex);
                        flash(r.ok ? ("已铭刻至" + companionChar.name + "「东汉十三州密卷 · " + r.province + "」") : (r.reason || "铭刻失败"));
                      },
                      style: {
                        border: "1px solid #DECBB0",
                        background: "#FFFBF2",
                        color: "#8C5E30",
                        borderRadius: "999px",
                        padding: "3px 9px",
                        fontSize: "10.5px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    "铭刻入" + companionChar.name + "密卷"
                  ),
                h(
                  "button",
                  {
                    type: "button",
                    onClick: function () {
                      onClose();
                      onSelectProvince(item.region);
                    },
                    style: {
                      border: "none",
                      background: isAlert ? "#B84A39" : "#5A544B",
                      color: "#FFFFFF",
                      borderRadius: "999px",
                      padding: "3px 11px",
                      fontSize: "10.5px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  isAlert ? "即刻施政救灾" : "查看议政"
                )
              )
            );
          })
        )
      )
    );
  }

  return {
    ALL_PROVINCES: ALL_PROVINCES,
    normalizeRegionToProvince: normalizeRegionToProvince,
    computeAllThirteenChronicle: computeAllThirteenChronicle,
    hydrateAllThirteenDisasters: hydrateAllThirteenDisasters,
    applyChatWorldEvent: applyChatWorldEvent,
    isLiveWorldLinkEnabled: isLiveWorldLinkEnabled,
    setLiveWorldLinkEnabled: setLiveWorldLinkEnabled,
    buildLiveWorldSummary: buildLiveWorldSummary,
    inscribeToThirteenProvinces: inscribeToThirteenProvinces,
    WorldChronicleModal: WorldChronicleModal
  };
});

