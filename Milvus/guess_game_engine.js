/**
 * Milvus/guess_game_engine.js
 * 情侣空间 ·「我问你猜」独立模块化引擎
 *
 * 核心能力：
 * 1. 三段式零溢出弹性布局（彻底解决长题干/长回答冲出边框覆盖输入框、悬浮按钮压字的问题）
 * 2. 完整持久化「过往默契档案」与胜负计分板（支持筛选、翻阅、删除）
 * 3. 二层长期记忆沉淀：支持一键/自动将高光默契提炼收录至「东汉十三州密卷」（扬州·主公画像 / 司隶·羁绊心动），
 *    在传讯时由记忆胶囊协同自动召回，且不污染按日传讯流水
 * 4. 融合角色 6 维设定 + 用户身份配置 + 世界书 + 近 30 条传讯 + 近 5 题防重机制
 * 5. 全程 0 Emoji，全手绘矢量 SVG
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.GuessGameEngine = api;
    root.GuessGameModal = api.GuessGameModal;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var HISTORY_PREFIX = "t9_guess_history_";
  var SCORE_PREFIX = "t9_guess_score_";
  var PREFS_PREFIX = "t9_guess_prefs_";
  var MAX_HISTORY = 150;

  // ==================== 1. 工具与持久化存储 ====================

  function safeJsonParse(raw, fallback) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatDateTime(ts) {
    var d = new Date(ts || Date.now());
    return (
      d.getFullYear() +
      "-" +
      pad2(d.getMonth() + 1) +
      "-" +
      pad2(d.getDate()) +
      " " +
      pad2(d.getHours()) +
      ":" +
      pad2(d.getMinutes())
    );
  }

  function loadGuessScore(charId) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return { charScore: 0, userScore: 0 };
    var parsed = safeJsonParse(global.localStorage.getItem(SCORE_PREFIX + cid) || "null", null);
    return {
      charScore: Math.max(0, Number(parsed && parsed.charScore) || 0),
      userScore: Math.max(0, Number(parsed && parsed.userScore) || 0)
    };
  }

  function saveGuessScore(charId, score) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return;
    try {
      global.localStorage.setItem(
        SCORE_PREFIX + cid,
        JSON.stringify({
          charScore: Math.max(0, Number(score && score.charScore) || 0),
          userScore: Math.max(0, Number(score && score.userScore) || 0)
        })
      );
    } catch (_) {}
  }

  function loadGuessPrefs(charId) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return { autoArchiveToProvinces: false };
    var parsed = safeJsonParse(global.localStorage.getItem(PREFS_PREFIX + cid) || "null", null);
    return {
      autoArchiveToProvinces: Boolean(parsed && parsed.autoArchiveToProvinces)
    };
  }

  function saveGuessPrefs(charId, prefs) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return;
    try {
      global.localStorage.setItem(
        PREFS_PREFIX + cid,
        JSON.stringify({
          autoArchiveToProvinces: Boolean(prefs && prefs.autoArchiveToProvinces)
        })
      );
    } catch (_) {}
  }

  function listGuessHistory(charId) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return [];
    var arr = safeJsonParse(global.localStorage.getItem(HISTORY_PREFIX + cid) || "[]", []);
    return Array.isArray(arr) ? arr : [];
  }

  function saveGuessHistory(charId, list) {
    var cid = String(charId || "").trim();
    if (!cid || !global.localStorage) return;
    try {
      global.localStorage.setItem(
        HISTORY_PREFIX + cid,
        JSON.stringify(Array.isArray(list) ? list.slice(0, MAX_HISTORY) : [])
      );
    } catch (_) {}
  }

  function appendGuessHistory(charId, record) {
    var cid = String(charId || "").trim();
    if (!cid || !record) return null;
    var now = Date.now();
    var entry = {
      id: record.id || "guess_" + now + "_" + Math.random().toString(36).slice(2, 6),
      turn: record.turn === "user" ? "user" : "char",
      question: String(record.question || "").trim(),
      answer: String(record.answer || "").trim(),
      feedback: String(record.feedback || "").trim(),
      isCorrect: Boolean(record.isCorrect),
      charName: String(record.charName || "名士").trim(),
      userName: String(record.userName || "我").trim(),
      createdAt: Number(record.createdAt || now),
      dateStr: record.dateStr || formatDateTime(record.createdAt || now),
      archivedToProvince: record.archivedToProvince || null,
      archivedScrollId: record.archivedScrollId || null,
      archivedSummary: record.archivedSummary || null
    };
    var list = listGuessHistory(cid);
    list.unshift(entry);
    saveGuessHistory(cid, list);
    return entry;
  }

  function deleteGuessHistoryItem(charId, id) {
    var cid = String(charId || "").trim();
    if (!cid || !id) return [];
    var next = listGuessHistory(cid).filter(function (x) {
      return x && x.id !== id;
    });
    saveGuessHistory(cid, next);
    return next;
  }

  function markHistoryArchived(charId, id, province, scrollId, summary) {
    var cid = String(charId || "").trim();
    if (!cid || !id) return [];
    var next = listGuessHistory(cid).map(function (x) {
      if (x && x.id === id) {
        return Object.assign({}, x, {
          archivedToProvince: province,
          archivedScrollId: scrollId || null,
          archivedSummary: summary || null
        });
      }
      return x;
    });
    saveGuessHistory(cid, next);
    return next;
  }

  // ==================== 2. 东汉十三州密卷归档桥接 ====================

  function resolveTargetProvince(turn) {
    // 我出题、TA猜我（揭示主公性格、偏好与真实做法） -> 扬州（主公画像）
    // TA出题、我猜TA（加深对名士行事风格与两人默契的理解） -> 司隶（羁绊与心动）
    return turn === "user" ? "yangzhou" : "sili";
  }

  function provinceDisplayName(provinceId) {
    return provinceId === "yangzhou" ? "扬州·主公画像" : "司隶·羁绊心动";
  }

  function buildOfflineScrollSummary(record, charName, userName) {
    var q = String((record && record.question) || "").replace(/\s+/g, " ").trim().slice(0, 42);
    var a = String((record && record.answer) || "").replace(/\s+/g, " ").trim().slice(0, 38);
    var hit = record && record.isCorrect ? "默契猜中" : "虽未完全猜中但更懂彼此";
    if (record && record.turn === "user") {
      return (
        "在「我问你猜」中，" +
        (userName || "主公") +
        "出题「" +
        q +
        "」，" +
        (charName || "名士") +
        "猜测「" +
        a +
        "」（" +
        hit +
        "）。"
      );
    }
    return (
      "在「我问你猜」中，" +
      (charName || "名士") +
      "设问「" +
      q +
      "」，" +
      (userName || "主公") +
      "回答「" +
      a +
      "」（" +
      hit +
      "）。"
    );
  }

  async function archiveRoundToThirteenProvinces(charId, charName, userName, record, opts) {
    var cid = String(charId || "").trim();
    if (!cid || !record) return { ok: false, reason: "invalid_record" };
    if (record.archivedToProvince) {
      return { ok: true, alreadyArchived: true, province: record.archivedToProvince };
    }
    var engine = global.ThirteenProvincesEngine;
    if (!engine || typeof engine.addScroll !== "function") {
      return { ok: false, reason: "未检测到东汉十三州密卷引擎" };
    }

    var province = resolveTargetProvince(record.turn);
    var summary = buildOfflineScrollSummary(record, charName, userName);

    // 若网络可用且未禁用 LLM 精炼，尝试浓缩成 1 句高密度长期记忆
    if ((!opts || opts.useLLM !== false) && typeof global.sendToLLM === "function") {
      try {
        var distillSys =
          "你是长期记忆提炼助手。请把一轮「我问你猜」互动浓缩为 1 句客观精炼的长期记忆（35~65字），突出两人的真实性格偏好或默契结论。禁止 Emoji，仅输出纯文本句子，不要引号和前后缀。";
        var distillUser =
          "出题人：" +
          (record.turn === "user" ? userName || "主公" : charName || "名士") +
          "\n题目：" +
          record.question +
          "\n猜测回答：" +
          record.answer +
          "\n评判结果：" +
          (record.isCorrect ? "猜中" : "未完全猜中") +
          (record.feedback ? "\n补充评价：" + record.feedback : "");
        var refined = await callLLMText(distillSys, distillUser);
        if (refined && refined.length >= 12 && refined.length <= 110) {
          summary = refined.replace(/^["'「『]+|["'」』]+$/g, "").trim();
        }
      } catch (_) {}
    }

    try {
      var res = await engine.addScroll(cid, {
        province: province,
        content: summary,
        entities: [charName || "名士", userName || "主公", "我问你猜"],
        importance: record.isCorrect ? 7 : 6,
        source: "guess_game"
      });
      var scrollId = (res && res.scroll && res.scroll.id) || (res && res.id) || null;
      markHistoryArchived(cid, record.id, province, scrollId, summary);
      return {
        ok: true,
        province: province,
        provinceLabel: provinceDisplayName(province),
        scrollId: scrollId,
        summary: summary
      };
    } catch (e) {
      return { ok: false, reason: String((e && e.message) || e || "收录失败") };
    }
  }

  // ==================== 3. 增强型上下文与 LLM 引擎 ====================

  async function loadRecentChatsText(charId, charName, limit) {
    var n = limit || 30;
    var msgs = [];
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getHistory === "function") {
        var cidNum = /^\d+$/.test(String(charId)) ? Number(charId) : charId;
        var h1 = await global.chatHistoryStore.getHistory(cidNum);
        if (Array.isArray(h1) && h1.length) msgs = h1;
        else {
          var h2 = await global.chatHistoryStore.getHistory(String(charId));
          if (Array.isArray(h2)) msgs = h2;
        }
      }
    } catch (_) {}
    if (msgs.length === 0 && global.localStorage) {
      msgs = safeJsonParse(global.localStorage.getItem("t8_chat_history_" + String(charId)) || "[]", []);
    }
    if (!Array.isArray(msgs) || msgs.length === 0) return "";
    return msgs
      .filter(function (m) {
        return m && typeof m.text === "string" && m.text.trim();
      })
      .slice(-n)
      .map(function (m) {
        return (m.isMe ? "用户" : charName || "TA") + "：" + m.text.trim().slice(0, 60);
      })
      .join("\n");
  }

  async function buildRichContext(taCharacter, mePersona) {
    var worldContext = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldContext = (await global.getWorldBookContext()) || "";
      }
    } catch (_) {}

    var p = (taCharacter && taCharacter.profile) || {};
    var charLines = [
      "姓名：" + ((taCharacter && taCharacter.name) || "名士") + (taCharacter && taCharacter.id ? "（ID:" + taCharacter.id + "）" : ""),
      p.mbti ? "MBTI：" + p.mbti : "",
      p.constellation || p.zodiac ? "星座：" + (p.constellation || p.zodiac) : "",
      p.style ? "语言风格：" + p.style : "",
      p.personality ? "性格特点：" + p.personality : "",
      p.background || p.bio ? "个人背景：" + String(p.background || p.bio).slice(0, 260) : ""
    ]
      .filter(Boolean)
      .join("；");

    var userLines = mePersona
      ? "用户身份：" +
        (mePersona.name || "用户") +
        (mePersona.personality ? "，性格：" + mePersona.personality : "") +
        (mePersona.background ? "，背景：" + String(mePersona.background).slice(0, 140) : "")
      : "";

    var recentChats =
      taCharacter && taCharacter.id ? await loadRecentChatsText(taCharacter.id, taCharacter.name, 30) : "";

    return {
      worldContext: worldContext ? "【世界书设定】\n" + String(worldContext).slice(0, 900) : "",
      charContext: "【你的角色配置】\n" + charLines,
      userContext: userLines ? "【用户身份配置】\n" + userLines : "",
      recentChats: recentChats ? "【近期传讯（近30条）】\n" + recentChats : ""
    };
  }

  function callLLMText(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        return reject(new Error("未检测到 API 连接（sendToLLM）"));
      }
      global.sendToLLM(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        null,
        function (reply) {
          resolve(String(reply || "").trim());
        },
        function (err) {
          reject(new Error((err && err.message) || "网络连接受阻，请检查 API 配置"));
        }
      );
    });
  }

  async function generateCharQuestion(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var recentQs = Array.isArray(opts.recentHistory)
      ? opts.recentHistory
          .filter(function (x) {
            return x && x.turn === "char" && x.question;
          })
          .slice(0, 5)
          .map(function (x, i) {
            return i + 1 + ". " + x.question.slice(0, 36);
          })
          .join("\n")
      : "";

    var sysPrompt =
      "你是沉浸式角色扮演 AI，正在和用户玩情侣默契游戏「我问你猜」。严禁使用 Emoji，严禁使用括号动作旁白。";
    var userPrompt = [
      ctx.worldContext,
      ctx.charContext,
      ctx.userContext,
      ctx.recentChats,
      recentQs ? "【最近已出过的题目（请勿重复题材）】\n" + recentQs : "",
      "【指令】请你以第一人称向用户出一道贴合你性格、生活日常或两人关系的假设情境题（如：遇到某件小事或突发状况时，猜你会怎么做/怎么说/怎么选）。控制在 45~100 字，结尾自然落到让对方猜你反应。仅输出题目本身，不要加「题目：」前缀。"
    ]
      .filter(Boolean)
      .join("\n\n");

    return await callLLMText(sysPrompt, userPrompt);
  }

  async function judgeUserAnswer(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var sysPrompt =
      "你是沉浸式角色扮演 AI，正在和用户玩「我问你猜」。用户刚刚猜了你出的题，请你严格按自己人设评判对方是否猜中你的心思，并给出自然有温度的评价。严禁 Emoji，严格输出纯 JSON。";
    var userPrompt = [
      ctx.worldContext,
      ctx.charContext,
      ctx.userContext,
      "【你出的题】" + opts.question,
      "【用户的猜测】" + opts.userAnswer,
      '严格输出纯 JSON：{ "isCorrect": true 或 false, "feedback": "以你的第一人称口吻点评对方猜得准不准、以及你真正的想法/做法（35~95字）" }'
    ]
      .filter(Boolean)
      .join("\n\n");

    var raw = await callLLMText(sysPrompt, userPrompt);
    var cleaned = raw.replace(/```json|```/gi, "").trim();
    var data = null;
    if (typeof global.safeParseLLMJson === "function") {
      try {
        data = global.safeParseLLMJson(cleaned);
      } catch (_) {}
    }
    if (!data) {
      var m = cleaned.match(/\{[\s\S]*\}/);
      data = JSON.parse(m ? m[0] : cleaned);
    }
    return {
      isCorrect: Boolean(data && data.isCorrect),
      feedback: String((data && data.feedback) || "你倒是挺了解我的。").trim()
    };
  }

  async function generateCharAnswer(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var sysPrompt =
      "你是沉浸式角色扮演 AI，正在和用户玩「我问你猜」。现在轮到用户出题、你来猜测用户的做法或心思。严禁 Emoji，请以第一人称自然作答（35~85字）。";
    var userPrompt = [
      ctx.worldContext,
      ctx.charContext,
      ctx.userContext,
      ctx.recentChats,
      "【用户出的题】" + opts.question,
      "【指令】请结合你对用户的了解，直接说出你的猜测和理由，语气贴合你的人设。"
    ]
      .filter(Boolean)
      .join("\n\n");

    return await callLLMText(sysPrompt, userPrompt);
  }

  // ==================== 4. 手绘矢量 SVG 图标（0 Emoji） ====================

  function SvgRefresh(h, spinning) {
    return h(
      "svg",
      {
        width: "13",
        height: "13",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2.2",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        className: spinning ? "animate-spin" : ""
      },
      h("polyline", { points: "23 4 23 10 17 10" }),
      h("path", { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" })
    );
  }

  function SvgScrollIcon(h) {
    return h(
      "svg",
      {
        width: "13",
        height: "13",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      h("path", { d: "M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" }),
      h("path", { d: "M19 17V5a2 2 0 0 0-2-2H4" })
    );
  }

  function SvgTrophy(h) {
    return h(
      "svg",
      {
        width: "14",
        height: "14",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      h("path", { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6" }),
      h("path", { d: "M18 9h1.5a2.5 2.5 0 0 0 0-5H18" }),
      h("path", { d: "M4 22h16" }),
      h("path", { d: "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" }),
      h("path", { d: "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" }),
      h("path", { d: "M18 2H6v7a6 6 0 0 0 12 0V2Z" })
    );
  }

  // ==================== 5. 零溢出主弹窗（GuessGameModal） ====================

  function GuessGameModal(props) {
    var React = global.React;
    if (!React || !props || !props.isOpen) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    var taCharacter = props.taCharacter || null;
    var mePersona = props.mePersona || null;
    var onClose = props.onClose || function () {};
    var onReplayGuide = props.onReplayGuide || null;

    var charId = taCharacter && taCharacter.id != null ? String(taCharacter.id) : "";
    var charName = (taCharacter && taCharacter.name) || "名士";
    var userName = (mePersona && mePersona.name) || "我";

    var _tab = useState("play"); // "play" | "history"
    var tab = _tab[0];
    var setTab = _tab[1];

    var _historyFilter = useState("all"); // "all" | "char" | "user"
    var historyFilter = _historyFilter[0];
    var setHistoryFilter = _historyFilter[1];

    var _showScore = useState(false);
    var showScore = _showScore[0];
    var setShowScore = _showScore[1];

    var _score = useState({ charScore: 0, userScore: 0 });
    var score = _score[0];
    var setScore = _score[1];

    var _history = useState([]);
    var history = _history[0];
    var setHistory = _history[1];

    var _prefs = useState({ autoArchiveToProvinces: false });
    var prefs = _prefs[0];
    var setPrefs = _prefs[1];

    // 当前对弈回合态
    var _turn = useState("char"); // "char" | "user"
    var turn = _turn[0];
    var setTurn = _turn[1];

    var _status = useState("idle"); // "idle" | "asking" | "waiting_user_judge" | "judged"
    var status = _status[0];
    var setStatus = _status[1];

    var _question = useState("");
    var question = _question[0];
    var setQuestion = _question[1];

    var _answer = useState("");
    var answer = _answer[0];
    var setAnswer = _answer[1];

    var _feedback = useState("");
    var feedback = _feedback[0];
    var setFeedback = _feedback[1];

    var _isCorrect = useState(false);
    var isCorrect = _isCorrect[0];
    var setIsCorrect = _isCorrect[1];

    var _lastSavedRecord = useState(null);
    var lastSavedRecord = _lastSavedRecord[0];
    var setLastSavedRecord = _lastSavedRecord[1];

    var _input = useState("");
    var input = _input[0];
    var setInput = _input[1];

    var _userNote = useState("");
    var userNote = _userNote[0];
    var setUserNote = _userNote[1];

    var _busy = useState(false);
    var busy = _busy[0];
    var setBusy = _busy[1];

    var _archivingId = useState(null);
    var archivingId = _archivingId[0];
    var setArchivingId = _archivingId[1];

    var _toast = useState("");
    var toast = _toast[0];
    var setToast = _toast[1];

    var flash = function (msg) {
      setToast(String(msg || ""));
      setTimeout(function () {
        setToast(function (prev) {
          return prev === msg ? "" : prev;
        });
      }, 3000);
    };

    useEffect(
      function () {
        if (!props.isOpen || !charId) return;
        setScore(loadGuessScore(charId));
        setHistory(listGuessHistory(charId));
        setPrefs(loadGuessPrefs(charId));
      },
      [props.isOpen, charId]
    );

    var toggleAutoArchive = function () {
      var next = { autoArchiveToProvinces: !prefs.autoArchiveToProvinces };
      setPrefs(next);
      saveGuessPrefs(charId, next);
      flash(next.autoArchiveToProvinces ? "已开启：每轮结束后自动提炼收录至东汉十三州密卷" : "已关闭自动收录，可随时手动点击收录");
    };

    // 收录单条档案至东汉十三州密卷
    var handleArchiveRecord = async function (rec) {
      if (!rec || !charId || archivingId) return;
      setArchivingId(rec.id);
      try {
        var res = await archiveRoundToThirteenProvinces(charId, charName, userName, rec);
        if (res && res.ok) {
          var updatedList = listGuessHistory(charId);
          setHistory(updatedList);
          if (lastSavedRecord && lastSavedRecord.id === rec.id) {
            var found = updatedList.find(function (x) {
              return x && x.id === rec.id;
            });
            if (found) setLastSavedRecord(found);
          }
          flash(res.alreadyArchived ? "该条默契已收录在东汉十三州密卷中" : "已提炼收录至「" + res.provinceLabel + "」");
        } else {
          flash((res && res.reason) || "收录失败");
        }
      } finally {
        setArchivingId(null);
      }
    };

    // TA 出题
    var handleGenerateQuestion = async function () {
      if (busy || !taCharacter) return;
      setBusy(true);
      setQuestion("");
      setAnswer("");
      setFeedback("");
      setLastSavedRecord(null);
      try {
        var q = await generateCharQuestion({
          taCharacter: taCharacter,
          mePersona: mePersona,
          recentHistory: history
        });
        setQuestion(q);
        setStatus("asking");
        setInput("");
      } catch (e) {
        flash((e && e.message) || "出题失败，请重试");
      } finally {
        setBusy(false);
      }
    };

    // 用户提交对 TA 题目的猜测
    var handleSubmitUserGuess = async function () {
      if (busy || !input.trim()) return flash("请先写下你的猜测");
      setBusy(true);
      var guessText = input.trim();
      try {
        var res = await judgeUserAnswer({
          taCharacter: taCharacter,
          mePersona: mePersona,
          question: question,
          userAnswer: guessText
        });
        setAnswer(guessText);
        setFeedback(res.feedback);
        setIsCorrect(res.isCorrect);
        setStatus("judged");
        setInput("");

        var nextScore = {
          charScore: score.charScore,
          userScore: score.userScore + (res.isCorrect ? 1 : 0)
        };
        setScore(nextScore);
        saveGuessScore(charId, nextScore);

        var saved = appendGuessHistory(charId, {
          turn: "char",
          question: question,
          answer: guessText,
          feedback: res.feedback,
          isCorrect: res.isCorrect,
          charName: charName,
          userName: userName
        });
        setHistory(listGuessHistory(charId));
        setLastSavedRecord(saved);

        if (prefs.autoArchiveToProvinces && saved) {
          handleArchiveRecord(saved);
        }
      } catch (e) {
        flash((e && e.message) || "评判失败，请重试");
      } finally {
        setBusy(false);
      }
    };

    // 用户出题，请 TA 猜
    var handleSubmitUserQuestion = async function () {
      if (busy || !input.trim()) return flash("请先写下你要考 " + charName + " 的题目");
      setBusy(true);
      var qText = input.trim();
      setQuestion(qText);
      setAnswer("");
      setFeedback("");
      setUserNote("");
      setLastSavedRecord(null);
      try {
        var ans = await generateCharAnswer({
          taCharacter: taCharacter,
          mePersona: mePersona,
          question: qText
        });
        setAnswer(ans);
        setStatus("waiting_user_judge");
        setInput("");
      } catch (e) {
        flash((e && e.message) || "等待对方作答失败，请重试");
      } finally {
        setBusy(false);
      }
    };

    // 用户判定 TA 是否猜中
    var handleUserJudgeChar = function (correct) {
      var note = userNote.trim() || (correct ? "猜中了我的心思。" : "其实我真正会做的是另一回事。");
      setIsCorrect(correct);
      setFeedback(note);
      setStatus("judged");

      var nextScore = {
        charScore: score.charScore + (correct ? 1 : 0),
        userScore: score.userScore
      };
      setScore(nextScore);
      saveGuessScore(charId, nextScore);

      var saved = appendGuessHistory(charId, {
        turn: "user",
        question: question,
        answer: answer,
        feedback: note,
        isCorrect: correct,
        charName: charName,
        userName: userName
      });
      setHistory(listGuessHistory(charId));
      setLastSavedRecord(saved);

      if (prefs.autoArchiveToProvinces && saved) {
        handleArchiveRecord(saved);
      }
    };

    // 切换下一轮（攻守互换）
    var handleNextRound = function (forceTurn) {
      var nextTurn = forceTurn || (turn === "char" ? "user" : "char");
      setTurn(nextTurn);
      setStatus("idle");
      setQuestion("");
      setAnswer("");
      setFeedback("");
      setInput("");
      setUserNote("");
      setLastSavedRecord(null);
    };

    var filteredHistory = history.filter(function (item) {
      if (!item) return false;
      if (historyFilter === "char") return item.turn === "char";
      if (historyFilter === "user") return item.turn === "user";
      return true;
    });

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99998,
          background: "rgba(28, 25, 23, 0.5)",
          backdropFilter: "blur(3px)",
          WebkitBackdropFilter: "blur(3px)",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center"
        },
        onClick: function (e) {
          if (e.target === e.currentTarget) onClose();
        }
      },
      h(
        "div",
        {
          style: {
            width: "100%",
            maxWidth: "460px",
            maxHeight: "88dvh",
            background: "#FAF8F3",
            borderTopLeftRadius: "24px",
            borderTopRightRadius: "24px",
            boxShadow: "0 -12px 36px rgba(24, 20, 16, 0.24)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            boxSizing: "border-box",
            fontFamily: "'Noto Serif SC', 'Songti SC', -apple-system, sans-serif",
            color: "#3F3A34"
          }
        },
        // 1. 固定顶栏（flexShrink: 0）
        h(
          "div",
          {
            style: {
              flexShrink: 0,
              padding: "16px 18px 12px",
              borderBottom: "1px solid #EBE5D9",
              background: "#F5F1E8"
            }
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
            h(
              "div",
              { style: { fontSize: "16px", fontWeight: 800, color: "#434A3C", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
              "我问你猜 · 与 " + charName
            ),
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
              h(
                "button",
                {
                  type: "button",
                  title: "默契比分",
                  onClick: function () {
                    setShowScore(function (v) {
                      return !v;
                    });
                  },
                  style: {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    border: "1px solid #D5CEC0",
                    background: showScore ? "#5E7B6B" : "#FFFDF9",
                    color: showScore ? "#FFFFFF" : "#5E7B6B",
                    borderRadius: "999px",
                    padding: "4px 9px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }
                },
                SvgTrophy(h),
                score.userScore + ":" + score.charScore
              ),
              onReplayGuide &&
                h(
                  "button",
                  {
                    type: "button",
                    title: "重看我问你猜引导",
                    onClick: onReplayGuide,
                    style: {
                      border: "1px solid #D5CEC0",
                      background: "#FFFDF9",
                      color: "#7B7468",
                      borderRadius: "999px",
                      width: "26px",
                      height: "26px",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "?"
                ),
              h(
                "button",
                {
                  type: "button",
                  onClick: onClose,
                  style: {
                    border: "none",
                    background: "#EAE4D7",
                    color: "#6B655B",
                    borderRadius: "999px",
                    width: "26px",
                    height: "26px",
                    fontSize: "15px",
                    cursor: "pointer"
                  }
                },
                "×"
              )
            )
          ),
          // 双标签切换：正在对弈 / 过往档案
          h(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "10px" } },
            [
              { key: "play", label: "正在对弈" },
              { key: "history", label: "过往默契档案（" + history.length + "）" }
            ].map(function (t) {
              var active = tab === t.key;
              return h(
                "button",
                {
                  key: t.key,
                  type: "button",
                  onClick: function () {
                    setTab(t.key);
                  },
                  style: {
                    padding: "6px 10px",
                    borderRadius: "999px",
                    border: active ? "1.3px solid #5E7B6B" : "1px solid #DDD5C7",
                    background: active ? "#5E7B6B" : "#FFFDF9",
                    color: active ? "#FFFFFF" : "#6A6358",
                    fontSize: "12px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }
                },
                t.label
              );
            })
          )
        ),

        // 2. 中段独立滚动内容区（flex: 1 1 auto; minHeight: 0; overflowY: auto —— 彻底杜绝文字溢出覆盖）
        h(
          "div",
          {
            className: "no-scrollbar",
            style: {
              flex: "1 1 auto",
              minHeight: 0,
              overflowY: "auto",
              WebkitOverflowScrolling: "touch",
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: "12px"
            }
          },
          toast &&
            h(
              "div",
              {
                style: {
                  background: "#434A3C",
                  color: "#FAF8F3",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  fontSize: "12px",
                  textAlign: "center",
                  flexShrink: 0
                }
              },
              toast
            ),

          showScore &&
            h(
              "div",
              {
                style: {
                  background: "#FFFFFF",
                  border: "1px solid #E8E1D3",
                  borderRadius: "14px",
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-around",
                  flexShrink: 0
                }
              },
              h(
                "div",
                { style: { textAlign: "center" } },
                h("div", { style: { fontSize: "11px", color: "#8C8476" } }, charName + " 猜中"),
                h("div", { style: { fontSize: "22px", fontWeight: 800, color: "#C86A4B" } }, score.charScore)
              ),
              h("div", { style: { width: "1px", height: "30px", background: "#ECE6DA" } }),
              h(
                "div",
                { style: { textAlign: "center" } },
                h("div", { style: { fontSize: "11px", color: "#8C8476" } }, userName + " 猜中"),
                h("div", { style: { fontSize: "22px", fontWeight: 800, color: "#5E7B6B" } }, score.userScore)
              ),
              h(
                "button",
                {
                  type: "button",
                  onClick: function () {
                    var zero = { charScore: 0, userScore: 0 };
                    setScore(zero);
                    saveGuessScore(charId, zero);
                    flash("默契比分已清零");
                  },
                  style: {
                    border: "1px solid #E5DDD0",
                    background: "#FAF8F3",
                    color: "#8C8476",
                    borderRadius: "999px",
                    padding: "4px 9px",
                    fontSize: "10.5px",
                    cursor: "pointer"
                  }
                },
                "重置"
              )
            ),

          // ===== 视图 A：正在对弈 =====
          tab === "play"
            ? h(
                React.Fragment,
                null,
                // 攻守切换提示条
                h(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexShrink: 0 } },
                  h(
                    "span",
                    { style: { fontSize: "11.5px", color: "#7B7468", fontWeight: 600 } },
                    turn === "char" ? "当前回合：" + charName + " 出题，你来猜" : "当前回合：你出题，" + charName + " 来猜"
                  ),
                  status === "idle" &&
                    h(
                      "button",
                      {
                        type: "button",
                        onClick: function () {
                          handleNextRound(turn === "char" ? "user" : "char");
                        },
                        style: {
                          border: "1px solid #D5CEC0",
                          background: "#FFFDF9",
                          color: "#5E7B6B",
                          borderRadius: "999px",
                          padding: "3px 10px",
                          fontSize: "11px",
                          fontWeight: 700,
                          cursor: "pointer"
                        }
                      },
                      turn === "char" ? "换我出题" : "换 " + charName + " 出题"
                    )
                ),

                // 题目卡（独立顶栏放换题按钮，正文自然撑开，永不溢出压字）
                h(
                  "div",
                  {
                    style: {
                      background: "#FFFFFF",
                      border: "1px solid #E5DEC9",
                      borderRadius: "16px",
                      padding: "14px 15px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                      flexShrink: 0,
                      boxShadow: "0 2px 8px rgba(60, 50, 35, 0.04)"
                    }
                  },
                  h(
                    "div",
                    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
                    h(
                      "span",
                      { style: { fontSize: "11.5px", fontWeight: 800, color: "#7D8772" } },
                      "【提问者】：" + (turn === "char" ? charName : userName)
                    ),
                    turn === "char" &&
                      (status === "idle" || status === "asking") &&
                      h(
                        "button",
                        {
                          type: "button",
                          disabled: busy,
                          onClick: handleGenerateQuestion,
                          style: {
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            border: "1px solid #D8E2DC",
                            background: "#F4F8F5",
                            color: "#527563",
                            borderRadius: "999px",
                            padding: "4px 10px",
                            fontSize: "11px",
                            fontWeight: 700,
                            cursor: busy ? "not-allowed" : "pointer"
                          }
                        },
                        SvgRefresh(h, busy),
                        question ? "换一题" : "请 TA 出题"
                      )
                  ),
                  h(
                    "div",
                    {
                      style: {
                        fontSize: "14.5px",
                        lineHeight: "1.72",
                        color: question ? "#3F3A34" : "#9E9689",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        overflowWrap: "anywhere"
                      }
                    },
                    question ||
                      (turn === "char"
                        ? "点击上方「请 TA 出题」，由 " + charName + " 出一道默契情景题。"
                        : "在下方写下你的假设情景或问题，考考 " + charName + " 有多了解你。")
                  )
                ),

                // 作答 / 待判定 / 已评判 卡片区
                status === "idle" && turn === "user"
                  ? h("textarea", {
                      value: input,
                      onChange: function (e) {
                        setInput(e.target.value);
                      },
                      placeholder: "写下你想考 " + charName + " 的情景题，例如：如果下雨天我忘带伞了，猜我会怎么做…",
                      style: {
                        width: "100%",
                        minHeight: "108px",
                        boxSizing: "border-box",
                        padding: "13px 14px",
                        borderRadius: "15px",
                        border: "1px solid #DDD5C7",
                        background: "#FFFFFF",
                        fontSize: "13.5px",
                        lineHeight: "1.6",
                        color: "#3F3A34",
                        resize: "vertical",
                        outline: "none",
                        flexShrink: 0
                      }
                    })
                  : status === "asking" && turn === "char"
                  ? h("textarea", {
                      value: input,
                      onChange: function (e) {
                        setInput(e.target.value);
                      },
                      placeholder: "猜测 " + charName + " 会怎么做、或者会说什么…",
                      style: {
                        width: "100%",
                        minHeight: "108px",
                        boxSizing: "border-box",
                        padding: "13px 14px",
                        borderRadius: "15px",
                        border: "1px solid #DDD5C7",
                        background: "#FFFFFF",
                        fontSize: "13.5px",
                        lineHeight: "1.6",
                        color: "#3F3A34",
                        resize: "vertical",
                        outline: "none",
                        flexShrink: 0
                      }
                    })
                  : status === "waiting_user_judge"
                  ? h(
                      "div",
                      {
                        style: {
                          background: "#FFFDF9",
                          border: "1.2px solid #E5D6C5",
                          borderRadius: "16px",
                          padding: "14px 15px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "10px",
                          flexShrink: 0
                        }
                      },
                      h("div", { style: { fontSize: "11.5px", fontWeight: 800, color: "#B86446" } }, charName + " 的猜测："),
                      h(
                        "div",
                        { style: { fontSize: "14px", lineHeight: "1.7", color: "#3F3A34", whiteSpace: "pre-wrap", wordBreak: "break-word" } },
                        answer
                      ),
                      h("input", {
                        type: "text",
                        value: userNote,
                        onChange: function (e) {
                          setUserNote(e.target.value);
                        },
                        placeholder: "写一句真实答案或点评（可选，会存入过往档案与十三州密卷）…",
                        style: {
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "9px 11px",
                          borderRadius: "10px",
                          border: "1px solid #E0D7C8",
                          background: "#FAF8F3",
                          fontSize: "12.5px",
                          outline: "none"
                        }
                      })
                    )
                  : status === "judged"
                  ? h(
                      "div",
                      {
                        style: {
                          background: "#FFF7F4",
                          border: "1.2px dashed #DFB2A6",
                          borderRadius: "16px",
                          padding: "14px 15px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "9px",
                          flexShrink: 0
                        }
                      },
                      h(
                        "div",
                        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
                        h(
                          "span",
                          { style: { fontSize: "12px", fontWeight: 800, color: "#B86446" } },
                          turn === "char" ? "我的猜测" : charName + " 的猜测"
                        ),
                        h(
                          "span",
                          {
                            style: {
                              fontSize: "11px",
                              fontWeight: 800,
                              padding: "2px 9px",
                              borderRadius: "999px",
                              background: isCorrect ? "#E3F2E8" : "#F5E5DF",
                              color: isCorrect ? "#3F7355" : "#B0553D"
                            }
                          },
                          isCorrect ? "默契命中 +1" : "差一点点"
                        )
                      ),
                      h(
                        "div",
                        { style: { fontSize: "13.5px", lineHeight: "1.65", color: "#4E463F", whiteSpace: "pre-wrap", wordBreak: "break-word" } },
                        answer
                      ),
                      h(
                        "div",
                        {
                          style: {
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "#FFFFFF",
                            border: "1px solid #EFE4DD",
                            fontSize: "13.5px",
                            lineHeight: "1.7",
                            color: "#3F3A34",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word"
                          }
                        },
                        h(
                          "div",
                          { style: { fontSize: "11px", fontWeight: 700, color: "#7D8772", marginBottom: "4px" } },
                          turn === "char" ? "【" + charName + " 的评价】" : "【我的真实答案】"
                        ),
                        feedback
                      ),
                      // 东汉十三州密卷收录条
                      lastSavedRecord &&
                        h(
                          "div",
                          {
                            style: {
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "8px",
                              paddingTop: "4px",
                              borderTop: "1px solid #F0DFD8"
                            }
                          },
                          h(
                            "span",
                            { style: { fontSize: "11px", color: "#8B6E63" } },
                            lastSavedRecord.archivedToProvince
                              ? "已归入「" + provinceDisplayName(lastSavedRecord.archivedToProvince) + "」"
                              : "值得记住？可提炼归入「" + provinceDisplayName(resolveTargetProvince(lastSavedRecord.turn)) + "」"
                          ),
                          h(
                            "button",
                            {
                              type: "button",
                              disabled: Boolean(lastSavedRecord.archivedToProvince) || archivingId === lastSavedRecord.id,
                              onClick: function () {
                                handleArchiveRecord(lastSavedRecord);
                              },
                              style: {
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                border: "1px solid " + (lastSavedRecord.archivedToProvince ? "#C5D7CB" : "#D6A394"),
                                background: lastSavedRecord.archivedToProvince ? "#EDF5F0" : "#FFFFFF",
                                color: lastSavedRecord.archivedToProvince ? "#4B7A5E" : "#B0553D",
                                borderRadius: "999px",
                                padding: "4px 10px",
                                fontSize: "11px",
                                fontWeight: 700,
                                cursor: lastSavedRecord.archivedToProvince ? "default" : "pointer",
                                flexShrink: 0
                              }
                            },
                            SvgScrollIcon(h),
                            archivingId === lastSavedRecord.id
                              ? "提炼中…"
                              : lastSavedRecord.archivedToProvince
                              ? "已入密卷"
                              : "收录十三州"
                          )
                        )
                    )
                  : null
              )
            : // ===== 视图 B：过往默契档案 =====
              h(
                React.Fragment,
                null,
                h(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", flexShrink: 0 } },
                  h(
                    "div",
                    { style: { display: "flex", gap: "6px" } },
                    [
                      { key: "all", label: "全部" },
                      { key: "char", label: charName + "出题" },
                      { key: "user", label: "我出题" }
                    ].map(function (f) {
                      var act = historyFilter === f.key;
                      return h(
                        "button",
                        {
                          key: f.key,
                          type: "button",
                          onClick: function () {
                            setHistoryFilter(f.key);
                          },
                          style: {
                            border: act ? "1px solid #5E7B6B" : "1px solid #DDD5C7",
                            background: act ? "#EEF5F1" : "#FFFFFF",
                            color: act ? "#456B57" : "#7B7468",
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
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      onClick: toggleAutoArchive,
                      style: {
                        border: "1px solid " + (prefs.autoArchiveToProvinces ? "#5E7B6B" : "#DDD5C7"),
                        background: prefs.autoArchiveToProvinces ? "#5E7B6B" : "#FFFFFF",
                        color: prefs.autoArchiveToProvinces ? "#FFFFFF" : "#7B7468",
                        borderRadius: "999px",
                        padding: "3px 10px",
                        fontSize: "10.5px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    prefs.autoArchiveToProvinces ? "自动入十三州：开" : "自动入十三州：关"
                  )
                ),
                filteredHistory.length === 0
                  ? h(
                      "div",
                      { style: { textAlign: "center", padding: "36px 12px", fontSize: "12.5px", color: "#A0988A" } },
                      "暂无过往问答档案，完成一轮「我问你猜」后会自动留存在这里。"
                    )
                  : filteredHistory.map(function (item) {
                      var prov = item.archivedToProvince;
                      return h(
                        "div",
                        {
                          key: item.id,
                          style: {
                            background: "#FFFFFF",
                            border: "1px solid #E7DFD2",
                            borderRadius: "14px",
                            padding: "12px 13px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "7px",
                            flexShrink: 0
                          }
                        },
                        h(
                          "div",
                          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", fontSize: "10.5px", color: "#8C8476" } },
                          h(
                            "span",
                            { style: { fontWeight: 700, color: item.turn === "char" ? "#B86446" : "#527563" } },
                            (item.turn === "char" ? charName + "出题" : "我出题") + " · " + (item.isCorrect ? "默契命中" : "差一点点")
                          ),
                          h("span", null, item.dateStr || "")
                        ),
                        h(
                          "div",
                          { style: { fontSize: "13px", fontWeight: 700, color: "#3F3A34", lineHeight: "1.6", whiteSpace: "pre-wrap", wordBreak: "break-word" } },
                          "问：" + item.question
                        ),
                        h(
                          "div",
                          { style: { fontSize: "12.5px", color: "#5C544B", lineHeight: "1.6", whiteSpace: "pre-wrap", wordBreak: "break-word" } },
                          "猜：" + item.answer
                        ),
                        item.feedback &&
                          h(
                            "div",
                            { style: { fontSize: "12px", color: "#756C61", background: "#FAF8F3", padding: "7px 9px", borderRadius: "8px", lineHeight: "1.55", whiteSpace: "pre-wrap", wordBreak: "break-word" } },
                            "评：" + item.feedback
                          ),
                        h(
                          "div",
                          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", paddingTop: "4px", borderTop: "1px solid #F2ECE1" } },
                          h(
                            "button",
                            {
                              type: "button",
                              disabled: Boolean(prov) || archivingId === item.id,
                              onClick: function () {
                                handleArchiveRecord(item);
                              },
                              style: {
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                border: "1px solid " + (prov ? "#C5D7CB" : "#D6A394"),
                                background: prov ? "#EDF5F0" : "#FFFDF9",
                                color: prov ? "#4B7A5E" : "#B0553D",
                                borderRadius: "999px",
                                padding: "3px 9px",
                                fontSize: "10.5px",
                                fontWeight: 700,
                                cursor: prov ? "default" : "pointer"
                              }
                            },
                            SvgScrollIcon(h),
                            archivingId === item.id
                              ? "提炼中…"
                              : prov
                              ? "已入" + (prov === "yangzhou" ? "扬州卷" : "司隶卷")
                              : "收录至" + (item.turn === "user" ? "扬州·主公画像" : "司隶·羁绊心动")
                          ),
                          h(
                            "button",
                            {
                              type: "button",
                              onClick: function () {
                                setHistory(deleteGuessHistoryItem(charId, item.id));
                                flash("已删除该条档案");
                              },
                              style: { border: "none", background: "transparent", color: "#A9A196", fontSize: "11px", cursor: "pointer" }
                            },
                            "删除"
                          )
                        )
                      );
                    })
              )
        ),

        // 3. 固定底栏操作区（flexShrink: 0，永不被长文挤出可视区）
        tab === "play" &&
          h(
            "div",
            {
              style: {
                flexShrink: 0,
                padding: "12px 16px calc(14px + env(safe-area-inset-bottom))",
                borderTop: "1px solid #EBE5D9",
                background: "#F5F1E8",
                display: "flex",
                gap: "10px"
              }
            },
            status === "idle" && turn === "char"
              ? h(
                  "button",
                  {
                    type: "button",
                    disabled: busy,
                    onClick: handleGenerateQuestion,
                    style: {
                      flex: 1,
                      padding: "12px",
                      borderRadius: "14px",
                      border: "none",
                      background: busy ? "#C6CFC9" : "#5E7B6B",
                      color: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 700,
                      cursor: busy ? "not-allowed" : "pointer"
                    }
                  },
                  busy ? charName + " 正在构思题目…" : "请 " + charName + " 出题"
                )
              : status === "idle" && turn === "user"
              ? h(
                  "button",
                  {
                    type: "button",
                    disabled: busy,
                    onClick: handleSubmitUserQuestion,
                    style: {
                      flex: 1,
                      padding: "12px",
                      borderRadius: "14px",
                      border: "none",
                      background: busy ? "#C6CFC9" : "#5E7B6B",
                      color: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 700,
                      cursor: busy ? "not-allowed" : "pointer"
                    }
                  },
                  busy ? charName + " 正在认真猜测…" : "出题考考 " + charName
                )
              : status === "asking" && turn === "char"
              ? h(
                  "button",
                  {
                    type: "button",
                    disabled: busy,
                    onClick: handleSubmitUserGuess,
                    style: {
                      flex: 1,
                      padding: "12px",
                      borderRadius: "14px",
                      border: "none",
                      background: busy ? "#C6CFC9" : "#5E7B6B",
                      color: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 700,
                      cursor: busy ? "not-allowed" : "pointer"
                    }
                  },
                  busy ? charName + " 正在评判…" : "提交我的猜测"
                )
              : status === "waiting_user_judge"
              ? [
                  h(
                    "button",
                    {
                      key: "miss",
                      type: "button",
                      onClick: function () {
                        handleUserJudgeChar(false);
                      },
                      style: {
                        flex: 1,
                        padding: "12px",
                        borderRadius: "14px",
                        border: "1px solid #DFB2A6",
                        background: "#FFF5F2",
                        color: "#B0553D",
                        fontSize: "13.5px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    "差一点点"
                  ),
                  h(
                    "button",
                    {
                      key: "hit",
                      type: "button",
                      onClick: function () {
                        handleUserJudgeChar(true);
                      },
                      style: {
                        flex: 1,
                        padding: "12px",
                        borderRadius: "14px",
                        border: "none",
                        background: "#5E7B6B",
                        color: "#FFFFFF",
                        fontSize: "13.5px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    "猜对了（+1）"
                  )
                ]
              : h(
                  "button",
                  {
                    type: "button",
                    onClick: function () {
                      handleNextRound();
                    },
                    style: {
                      flex: 1,
                      padding: "12px",
                      borderRadius: "14px",
                      border: "none",
                      background: "#5E7B6B",
                      color: "#FFFFFF",
                      fontSize: "14px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "攻守互换 · 下一轮"
                )
          )
      )
    );
  }

  return {
    loadGuessScore: loadGuessScore,
    saveGuessScore: saveGuessScore,
    loadGuessPrefs: loadGuessPrefs,
    saveGuessPrefs: saveGuessPrefs,
    listGuessHistory: listGuessHistory,
    appendGuessHistory: appendGuessHistory,
    deleteGuessHistoryItem: deleteGuessHistoryItem,
    markHistoryArchived: markHistoryArchived,
    resolveTargetProvince: resolveTargetProvince,
    archiveRoundToThirteenProvinces: archiveRoundToThirteenProvinces,
    GuessGameModal: GuessGameModal
  };
});

