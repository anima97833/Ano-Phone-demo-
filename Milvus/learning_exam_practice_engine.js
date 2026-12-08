(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "learningExamPracticeDB";
  var DB_VERSION = 1;
  var STORE_EXAMS = "exams";
  var LLM_TIMEOUT_MS = 360000; // 6 分钟，充分兼容大题量试卷出题与推理模型思考耗时

  var TYPE_META = [
    { id: "choice", label: "选择", defaultPct: 30, unitPts: 2 },
    { id: "judge", label: "判断", defaultPct: 10, unitPts: 2 },
    { id: "blank", label: "填空", defaultPct: 15, unitPts: 3 },
    { id: "reading", label: "阅读", defaultPct: 30, unitPts: 3 },
    { id: "essay", label: "作文", defaultPct: 15, unitPts: 15 }
  ];

  var PRESET_DISTRIBUTIONS = [
    { id: "balanced", label: "标准全科卷", weights: { choice: 30, judge: 10, blank: 15, reading: 30, essay: 15 } },
    { id: "objective", label: "客观速刷卷", weights: { choice: 45, judge: 15, blank: 20, reading: 20, essay: 0 } },
    { id: "rw_focus", label: "读写强化卷", weights: { choice: 20, judge: 0, blank: 15, reading: 40, essay: 25 } }
  ];

  function safeStr(v) {
    if (v == null) return "";
    return String(v).trim();
  }

  // ---------------------------------------------------------------------------
  // 1. IndexedDB Persistence (learningExamPracticeDB)
  // ---------------------------------------------------------------------------
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_EXAMS)) {
          db.createObjectStore(STORE_EXAMS, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function loadAllExams() {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([STORE_EXAMS], "readonly");
          var req = tx.objectStore(STORE_EXAMS).getAll();
          req.onsuccess = function () {
            var arr = Array.isArray(req.result) ? req.result : [];
            arr.sort(function (a, b) { return (Number(b.updatedAt || b.createdAt) || 0) - (Number(a.updatedAt || a.createdAt) || 0); });
            resolve(arr);
          };
          req.onerror = function () { resolve([]); };
        } catch (e) { resolve([]); }
      });
    }).catch(function () { return []; });
  }

  function saveExam(exam) {
    if (!exam || !exam.id) return Promise.resolve(exam);
    var rec = Object.assign({}, exam, { updatedAt: Date.now() });
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([STORE_EXAMS], "readwrite");
          tx.objectStore(STORE_EXAMS).put(rec);
          tx.oncomplete = function () { resolve(rec); };
          tx.onerror = function () { resolve(rec); };
        } catch (e) { resolve(rec); }
      });
    }).catch(function () { return rec; });
  }

  function deleteExam(examId) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([STORE_EXAMS], "readwrite");
          tx.objectStore(STORE_EXAMS).delete(examId);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    }).catch(function () { return false; });
  }

  // ---------------------------------------------------------------------------
  // 2. Exam Blueprint Calculator (Strict 100-Point Normalization)
  // ---------------------------------------------------------------------------
  function computeExamBlueprint(rawWeights) {
    var w = rawWeights && typeof rawWeights === "object" ? rawWeights : PRESET_DISTRIBUTIONS[0].weights;
    var active = [];
    var totalW = 0;
    TYPE_META.forEach(function (m) {
      var val = Math.max(0, Math.round(Number(w[m.id]) || 0));
      if (val > 0) {
        active.push({ id: m.id, label: m.label, weight: val, unitPts: m.unitPts });
        totalW += val;
      }
    });
    if (active.length === 0) {
      active = [{ id: "choice", label: "选择", weight: 100, unitPts: 2 }];
      totalW = 100;
    }

    // Normalize points to strictly sum to 100
    var allocated = 0;
    var ptsMap = {};
    for (var i = 0; i < active.length; i++) {
      var item = active[i];
      if (i === active.length - 1) {
        ptsMap[item.id] = Math.max(1, 100 - allocated);
      } else {
        var pts = Math.max(1, Math.round((item.weight / totalW) * 100));
        if (allocated + pts >= 100) pts = Math.max(1, 99 - allocated);
        ptsMap[item.id] = pts;
        allocated += pts;
      }
    }

    // Calculate question counts (~30-36 total sub-questions for junior-high-English scale)
    var bp = { totalPoints: 100, items: {}, totalQuestions: 0 };
    TYPE_META.forEach(function (m) {
      var pts = ptsMap[m.id] || 0;
      if (pts <= 0) {
        bp.items[m.id] = { enabled: false, points: 0, count: 0, passages: 0 };
        return;
      }
      var count = 0;
      var passages = 0;
      if (m.id === "essay") {
        count = 1;
      } else if (m.id === "reading") {
        passages = pts >= 24 ? 2 : 1;
        count = passages === 2 ? Math.max(8, Math.min(10, Math.round(pts / 3))) : Math.max(4, Math.min(6, Math.round(pts / 3)));
      } else if (m.id === "choice") {
        count = Math.max(5, Math.min(20, Math.round(pts / 2)));
      } else if (m.id === "judge") {
        count = Math.max(3, Math.min(10, Math.round(pts / 2)));
      } else if (m.id === "blank") {
        count = Math.max(3, Math.min(10, Math.round(pts / 3)));
      }
      bp.items[m.id] = { enabled: true, points: pts, count: count, passages: passages };
      bp.totalQuestions += count;
    });
    return bp;
  }

  function extractCourseCorpus(course) {
    if (!course) return { courseName: "综合通识课程", level: "一般", topicsText: "通用语言与人文知识", mistakesText: "" };
    var levels = Array.isArray(course.levels) ? course.levels : [];
    var concepts = [];
    levels.forEach(function (lvl) {
      if (lvl && lvl.title) concepts.push("关卡《" + lvl.title + "》");
      if (lvl && Array.isArray(lvl.flashcards)) {
        lvl.flashcards.slice(0, 8).forEach(function (f) {
          var c = safeStr(f && (f.concept || f.front || f.word || f.sentence));
          var e = safeStr(f && (f.explanation || f.back || f.meaning || f.translation));
          if (c) concepts.push(e ? (c + "：" + e.slice(0, 45)) : c);
        });
      }
    });
    if (Array.isArray(course.learnedConcepts)) {
      course.learnedConcepts.slice(0, 20).forEach(function (lc) {
        var s = safeStr(lc);
        if (s && concepts.indexOf(s) === -1) concepts.push(s);
      });
    }
    var mistakes = Array.isArray(course.mistakes) ? course.mistakes : [];
    var mistakeList = mistakes.slice(0, 10).map(function (m) {
      return safeStr(m && (m.concept || m.question || m.front || m.sentence));
    }).filter(Boolean);

    return {
      courseName: safeStr(course.content) || "未命名课程",
      level: safeStr(course.level) || "一般",
      topicsText: concepts.slice(0, 40).join("；").slice(0, 1800) || safeStr(course.content),
      mistakesText: mistakeList.join("；").slice(0, 500)
    };
  }

  // ---------------------------------------------------------------------------
  // 3. LLM JSON Helper & Two-Stage Anti-Truncation Exam Generator
  // ---------------------------------------------------------------------------
  function parseLLMJsonSafe(reply) {
    var cleaned = String(reply || "")
      .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
      .replace(/```[\s\S]*$/g, "")
      .trim();
    try {
      return JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1"));
    } catch (e1) {
      var m = cleaned.match(/\{[\s\S]*\}/);
      if (m) {
        try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1")); } catch (e2) { }
      }
      throw new Error("AI 返回 JSON 解析失败，请重试");
    }
  }

  function callLLMJson(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("AI 服务不可用，请先在设置中配置 API"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("AI 出题/批卷超时，请重试"));
      }, LLM_TIMEOUT_MS);

      global.sendToLLM(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        { disableMCP: true, timeoutMs: LLM_TIMEOUT_MS },
        function (reply) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            resolve(parseLLMJsonSafe(reply));
          } catch (err) {
            reject(err);
          }
        },
        function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(typeof err === "string" ? err : "AI 请求失败"));
        }
      );
    });
  }

  function distributePoints(totalPts, count) {
    if (count <= 0) return [];
    var base = Math.floor((totalPts / count) * 10) / 10;
    var arr = [];
    var acc = 0;
    for (var i = 0; i < count; i++) {
      if (i === count - 1) {
        arr.push(Math.round((totalPts - acc) * 10) / 10);
      } else {
        arr.push(base);
        acc += base;
      }
    }
    return arr;
  }

  function generateExamPaper(course, weights, onProgress) {
    var bp = computeExamBlueprint(weights);
    var corpus = extractCourseCorpus(course);
    var progressFn = typeof onProgress === "function" ? onProgress : function () { };

    var needPart1 = bp.items.choice.enabled || bp.items.judge.enabled || bp.items.blank.enabled;
    var needPart2 = bp.items.reading.enabled || bp.items.essay.enabled;

    var sections = { choice: [], judge: [], blank: [], reading: [], essay: null };

    var p1 = needPart1
      ? (function () {
        progressFn("正在命制第一卷（选择 / 判断 / 填空）...");
        var reqLines = [];
        if (bp.items.choice.enabled) reqLines.push("- choice（单选题）：共 " + bp.items.choice.count + " 题，每题含 q(题干)、options(4个选项数组，如[\"A. ...\",\"B. ...\",\"C. ...\",\"D. ...\"])、answer(\"A\"|\"B\"|\"C\"|\"D\")、analysis(简短解析)");
        if (bp.items.judge.enabled) reqLines.push("- judge（判断题）：共 " + bp.items.judge.count + " 题，每题含 q(陈述句)、answer(true或false)、analysis(简短解析)");
        if (bp.items.blank.enabled) reqLines.push("- blank（填空题）：共 " + bp.items.blank.count + " 题，题干用 ____ 表示空位，每题含 q(题干)、answer(标准答案，多答案用 / 分隔)、analysis(简短解析)");

        var sys =
          "你是一位严谨专业的学科命题教研员。请严格根据用户的已学课程内容与错题薄弱点，命制一份高质量实战演练第一卷（不使用 Emoji）。\n" +
          "【题量与结构要求】：\n" + reqLines.join("\n") + "\n" +
          "严格返回纯 JSON 对象：{\"choice\":[...],\"judge\":[...],\"blank\":[...]}。";
        var user =
          "课程主题：" + corpus.courseName + "（难度：" + corpus.level + "）\n" +
          "已学知识点与闪卡：" + corpus.topicsText + "\n" +
          (corpus.mistakesText ? ("历史错题薄弱点（请重点变式考查）：" + corpus.mistakesText) : "");
        return callLLMJson(sys, user).then(function (res) {
          if (bp.items.choice.enabled && Array.isArray(res.choice)) {
            var cList = res.choice.slice(0, bp.items.choice.count);
            var cPts = distributePoints(bp.items.choice.points, cList.length);
            sections.choice = cList.map(function (it, idx) {
              return {
                id: "ch_" + (idx + 1),
                q: safeStr(it.q || it.question),
                options: Array.isArray(it.options) ? it.options.slice(0, 4) : ["A.", "B.", "C.", "D."],
                answer: safeStr(it.answer).toUpperCase().replace(/[^A-D]/g, "").slice(0, 1) || "A",
                analysis: safeStr(it.analysis),
                points: cPts[idx] || 2
              };
            });
          }
          if (bp.items.judge.enabled && Array.isArray(res.judge)) {
            var jList = res.judge.slice(0, bp.items.judge.count);
            var jPts = distributePoints(bp.items.judge.points, jList.length);
            sections.judge = jList.map(function (it, idx) {
              var ansBool = it.answer === true || String(it.answer).toLowerCase() === "true" || String(it.answer) === "对" || String(it.answer) === "正确";
              return {
                id: "jd_" + (idx + 1),
                q: safeStr(it.q || it.question),
                answer: ansBool,
                analysis: safeStr(it.analysis),
                points: jPts[idx] || 2
              };
            });
          }
          if (bp.items.blank.enabled && Array.isArray(res.blank)) {
            var bList = res.blank.slice(0, bp.items.blank.count);
            var bPts = distributePoints(bp.items.blank.points, bList.length);
            sections.blank = bList.map(function (it, idx) {
              return {
                id: "bl_" + (idx + 1),
                q: safeStr(it.q || it.question),
                answer: safeStr(it.answer),
                analysis: safeStr(it.analysis),
                points: bPts[idx] || 3
              };
            });
          }
        });
      })()
      : Promise.resolve();

    return p1.then(function () {
      if (!needPart2) return;
      progressFn("正在命制第二卷（阅读理解 / 作文）...");
      var req2 = [];
      if (bp.items.reading.enabled) {
        var perPassage = Math.max(3, Math.round(bp.items.reading.count / Math.max(1, bp.items.reading.passages)));
        req2.push("- reading（阅读理解数组）：共 " + bp.items.reading.passages + " 篇与课程紧密相关的短文（每篇约 180~260 字），每篇含 title(标题)、passage(正文)、questions(约 " + perPassage + " 道单选题，每题含 q、options(4个选项)、answer(\"A\"|\"B\"|\"C\"|\"D\")、analysis)");
      }
      if (bp.items.essay.enabled) {
        req2.push("- essay（作文对象）：1 篇紧扣本课程主题的写作题，含 title(作文标题/命题)、prompt(写作要求与要点提示，含建议字数)、rubric(评分标准要点)");
      }
      var sys2 =
        "你是一位严谨专业的学科命题教研员。请紧扣课程内容命制实战演练第二卷（读写综合卷，不使用 Emoji）。\n" +
        "【结构要求】：\n" + req2.join("\n") + "\n" +
        "严格返回纯 JSON 对象：{\"reading\":[...],\"essay\":{...}}。";
      var user2 =
        "课程主题：" + corpus.courseName + "（难度：" + corpus.level + "）\n" +
        "已学知识点：" + corpus.topicsText;
      return callLLMJson(sys2, user2).then(function (res2) {
        if (bp.items.reading.enabled && Array.isArray(res2.reading)) {
          var allRQs = [];
          res2.reading.slice(0, bp.items.reading.passages).forEach(function (psg) {
            if (psg && Array.isArray(psg.questions)) allRQs = allRQs.concat(psg.questions);
          });
          var rPts = distributePoints(bp.items.reading.points, allRQs.length);
          var rIdx = 0;
          sections.reading = res2.reading.slice(0, bp.items.reading.passages).map(function (psg, pi) {
            var qs = Array.isArray(psg.questions) ? psg.questions.map(function (q, qi) {
              var pt = rPts[rIdx] || 3;
              rIdx += 1;
              return {
                id: "rd_" + (pi + 1) + "_" + (qi + 1),
                q: safeStr(q.q || q.question),
                options: Array.isArray(q.options) ? q.options.slice(0, 4) : ["A.", "B.", "C.", "D."],
                answer: safeStr(q.answer).toUpperCase().replace(/[^A-D]/g, "").slice(0, 1) || "A",
                analysis: safeStr(q.analysis),
                points: pt
              };
            }) : [];
            return {
              id: "psg_" + (pi + 1),
              title: safeStr(psg.title) || ("阅读材料 " + (pi + 1)),
              passage: safeStr(psg.passage || psg.text),
              questions: qs
            };
          });
        }
        if (bp.items.essay.enabled && res2.essay && typeof res2.essay === "object") {
          sections.essay = {
            id: "essay_1",
            title: safeStr(res2.essay.title) || (corpus.courseName + " 主题写作"),
            prompt: safeStr(res2.essay.prompt || res2.essay.requirement),
            rubric: safeStr(res2.essay.rubric),
            points: bp.items.essay.points
          };
        }
      });
    }).then(function () {
      var exam = {
        id: "exam_" + Date.now(),
        courseId: course ? String(course.id || "") : "",
        courseName: corpus.courseName,
        courseLevel: corpus.level,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        status: "in_progress",
        blueprint: bp,
        sections: sections,
        answers: {},
        objectiveResult: null,
        grading: null,
        totalScore: null
      };
      return saveExam(exam);
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Deterministic Objective Auto-Grader
  // ---------------------------------------------------------------------------
  function normBlank(s) {
    return safeStr(s).toLowerCase().replace(/[\s，,。\.！!？?；;'"“”‘’()（）]/g, "");
  }

  function gradeObjectiveAnswers(exam) {
    var sec = (exam && exam.sections) || {};
    var ans = (exam && exam.answers) || {};
    var objectiveScore = 0;
    var objectiveMaxScore = 0;
    var essayMaxScore = sec.essay ? Number(sec.essay.points || 0) : 0;
    var wrongItems = [];
    var perQ = {};

    (sec.choice || []).forEach(function (q, i) {
      var pt = Number(q.points || 0);
      objectiveMaxScore += pt;
      var userA = safeStr(ans[q.id]).toUpperCase().slice(0, 1);
      var ok = Boolean(userA && userA === q.answer);
      if (ok) objectiveScore += pt;
      else wrongItems.push({ id: q.id, label: "选择第" + (i + 1) + "题", q: q.q, userAnswer: userA || "未作答", correctAnswer: q.answer, analysis: q.analysis });
      perQ[q.id] = { correct: ok, earned: ok ? pt : 0, max: pt };
    });

    (sec.judge || []).forEach(function (q, i) {
      var pt = Number(q.points || 0);
      objectiveMaxScore += pt;
      var raw = ans[q.id];
      var answered = raw === true || raw === false || raw === "true" || raw === "false";
      var userBool = raw === true || raw === "true";
      var ok = answered && userBool === Boolean(q.answer);
      if (ok) objectiveScore += pt;
      else wrongItems.push({ id: q.id, label: "判断第" + (i + 1) + "题", q: q.q, userAnswer: answered ? (userBool ? "正确" : "错误") : "未作答", correctAnswer: q.answer ? "正确" : "错误", analysis: q.analysis });
      perQ[q.id] = { correct: ok, earned: ok ? pt : 0, max: pt };
    });

    (sec.blank || []).forEach(function (q, i) {
      var pt = Number(q.points || 0);
      objectiveMaxScore += pt;
      var userStr = safeStr(ans[q.id]);
      var userNorm = normBlank(userStr);
      var accepted = safeStr(q.answer).split(/[\/|｜]/).map(normBlank).filter(Boolean);
      var ok = Boolean(userNorm && accepted.indexOf(userNorm) !== -1);
      if (ok) objectiveScore += pt;
      else wrongItems.push({ id: q.id, label: "填空第" + (i + 1) + "题", q: q.q, userAnswer: userStr || "未作答", correctAnswer: q.answer, analysis: q.analysis });
      perQ[q.id] = { correct: ok, earned: ok ? pt : 0, max: pt };
    });

    (sec.reading || []).forEach(function (psg, pi) {
      (psg.questions || []).forEach(function (q, qi) {
        var pt = Number(q.points || 0);
        objectiveMaxScore += pt;
        var userA = safeStr(ans[q.id]).toUpperCase().slice(0, 1);
        var ok = Boolean(userA && userA === q.answer);
        if (ok) objectiveScore += pt;
        else wrongItems.push({ id: q.id, label: "阅读" + (pi + 1) + "第" + (qi + 1) + "题", q: q.q, userAnswer: userA || "未作答", correctAnswer: q.answer, analysis: q.analysis });
        perQ[q.id] = { correct: ok, earned: ok ? pt : 0, max: pt };
      });
    });

    return {
      objectiveScore: Math.round(objectiveScore * 10) / 10,
      objectiveMaxScore: Math.round(objectiveMaxScore * 10) / 10,
      essayMaxScore: essayMaxScore,
      wrongItems: wrongItems,
      perQ: perQ
    };
  }

  // ---------------------------------------------------------------------------
  // 5. 5-Dimensional 传讯名士 Red-Pen Grader (han-avatar-delivery Compliant)
  // ---------------------------------------------------------------------------
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function extractCharProfile6D(src, settingsMap) {
    var sMap = settingsMap || {};
    var idStr = String(src.id !== undefined ? src.id : "");
    var sf = sMap[idStr] || sMap[src.name] || {};
    var p = (src.profile && typeof src.profile === "object") ? src.profile : {};
    var sfp = (sf.profile && typeof sf.profile === "object") ? sf.profile : {};
    var pick = function () {
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
      }
      return "";
    };
    return {
      id: idStr,
      rawId: src.id,
      avatarId: src.avatarId !== undefined ? src.avatarId : src.id,
      name: pick(src.name, p.name, sf.name, "传讯名士"),
      avatar: pick(src.avatar, p.avatar, sf.avatar, ""),
      mbti: pick(p.mbti, src.mbti, sfp.mbti, ""),
      constellation: pick(p.constellation, p.zodiac, src.constellation, src.zodiac, sfp.constellation, sfp.zodiac, ""),
      languageStyle: pick(p.languageStyle, p.speechStyle, p.speakingStyle, src.languageStyle, src.speechStyle, sfp.languageStyle, sfp.speechStyle, ""),
      personality: pick(p.personality, src.personality, sfp.personality, ""),
      background: pick(p.background, p.bio, p.description, p.systemPrompt, src.background, src.bio, src.description, sfp.background, sfp.bio, "")
    };
  }

  function loadSingleCharacters() {
    var settingsMap = {};
    try { settingsMap = JSON.parse(localStorage.getItem("character_settings") || "{}"); } catch (e) { }
    var pList = (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function")
      ? Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; })
      : Promise.resolve([]);
    return pList.then(function (raw) {
      var list = Array.isArray(raw) && raw.length ? raw : [];
      if (!list.length && Array.isArray(global.__T8_LIVE_CHATS)) list = global.__T8_LIVE_CHATS;
      if (!list.length) {
        try {
          var cached = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          if (Array.isArray(cached)) list = cached;
        } catch (e) { }
      }
      var seen = {};
      var out = [];
      list.forEach(function (c) {
        if (!isValidSingleCharacter(c)) return;
        var prof = extractCharProfile6D(c, settingsMap);
        if (!prof.id || seen[prof.id]) return;
        seen[prof.id] = true;
        out.push(prof);
      });
      return out;
    });
  }

  function collectGraderContext(charProf) {
    // 1. User Persona from Settings -> 身份配置库
    var userPersona = { name: "主公", identity: "", personality: "", bio: "" };
    try {
      var upRaw = localStorage.getItem("user_personas");
      var activeId = localStorage.getItem("active_persona_id") || localStorage.getItem("active_user_persona_id") || "";
      if (upRaw) {
        var upList = JSON.parse(upRaw);
        if (Array.isArray(upList) && upList.length) {
          var activeUP = activeId
            ? upList.find(function (x) { return x && String(x.id) === String(activeId); })
            : upList[0];
          if (!activeUP) activeUP = upList[0];
          if (activeUP) {
            userPersona = {
              name: safeStr(activeUP.name) || "主公",
              identity: safeStr(activeUP.identity || activeUP.title).slice(0, 80),
              personality: safeStr(activeUP.personality).slice(0, 100),
              bio: safeStr(activeUP.bio || activeUP.description || activeUP.background).slice(0, 180)
            };
          }
        }
      }
    } catch (e) { }

    // 2. Enabled World Book Entries
    var wbPromise = (function () {
      try {
        if (typeof global.getWorldBookContext === "function") {
          var keyArg = charProf.rawId !== undefined ? charProf.rawId : charProf.id;
          return Promise.resolve(global.getWorldBookContext(keyArg)).then(function (r) { return safeStr(r).slice(0, 1000); }).catch(function () { return ""; });
        }
      } catch (e) { }
      return Promise.resolve("");
    })().then(function (wbText) {
      if (wbText) return wbText;
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        return Promise.resolve(global.worldBookStore.getData()).then(function (wb) {
          var entries = Array.isArray(wb)
            ? wb
            : (wb && Array.isArray(wb.books) ? wb.books : (wb && Array.isArray(wb.entries) ? wb.entries : []));
          return entries
            .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
            .map(function (e) {
              var t = safeStr(e.title || e.name);
              var c = safeStr(e.content || e.text).slice(0, 200);
              return t ? ("【" + t + "】" + c) : c;
            })
            .filter(Boolean)
            .slice(0, 6)
            .join("\n")
            .slice(0, 1000);
        }).catch(function () { return ""; });
      }
      return "";
    });

    // 3. Recent 30 Chat Messages between Character & User (Number/String dual-key)
    var chatPromise = (function () {
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.getRecentMessages !== "function") {
        return Promise.resolve("");
      }
      var keys = [charProf.id];
      if (charProf.rawId !== undefined && keys.indexOf(charProf.rawId) < 0) keys.unshift(charProf.rawId);
      if (/^\d+$/.test(charProf.id)) {
        var nk = Number(charProf.id);
        if (keys.indexOf(nk) < 0) keys.push(nk);
      }
      var p = Promise.resolve([]);
      keys.forEach(function (k) {
        p = p.then(function (prev) {
          if (Array.isArray(prev) && prev.length > 0) return prev;
          return Promise.resolve(global.chatHistoryStore.getRecentMessages(k, 30))
            .then(function (res) { return Array.isArray(res) ? res : (res && Array.isArray(res.messages) ? res.messages : []); })
            .catch(function () { return []; });
        });
      });
      return p.then(function (msgs) {
        return msgs.slice(-30).map(function (m) {
          if (!m || typeof m !== "object") return "";
          var txt = String(m.text || (typeof m.content === "string" ? m.content : "") || "")
            .replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]")
            .replace(/\s+/g, " ")
            .trim();
          if (!txt) return "";
          var speaker = (m.isMe || m.role === "user") ? userPersona.name : charProf.name;
          return speaker + "：" + txt.slice(0, 100);
        }).filter(Boolean).join("\n").slice(0, 1800);
      });
    })();

    // 4. Optional Memory Capsules
    var capPromise = (function () {
      if (!global.CompanionMemoryEngine || typeof global.CompanionMemoryEngine.getCapsules !== "function") {
        return Promise.resolve("");
      }
      return Promise.resolve(global.CompanionMemoryEngine.getCapsules(charProf.id))
        .then(function (caps) {
          if (!Array.isArray(caps) || !caps.length) return "";
          return caps.slice(0, 4).map(function (c) { return safeStr(c && (c.summary || c.content || c.text)); }).filter(Boolean).join("；").slice(0, 300);
        })
        .catch(function () { return ""; });
    })();

    return Promise.all([wbPromise, chatPromise, capPromise]).then(function (res) {
      return {
        charProfile: charProf,
        userPersona: userPersona,
        worldBookText: res[0] || "",
        recentChatText: res[1] || "",
        capsuleText: res[2] || ""
      };
    });
  }

  function gradeExamWithCharacter(exam, charProf) {
    var objRes = exam.objectiveResult || gradeObjectiveAnswers(exam);
    var essaySec = exam.sections && exam.sections.essay;
    var essayAns = essaySec ? safeStr(exam.answers && exam.answers[essaySec.id]) : "";

    return collectGraderContext(charProf).then(function (ctx) {
      var c = ctx.charProfile;
      var u = ctx.userPersona;
      var charLines = [
        "- 角色姓名与 ID：" + c.name + "（ID: " + c.id + "）",
        c.mbti ? "- MBTI 性格类型：" + c.mbti : "",
        c.constellation ? "- 星座：" + c.constellation : "",
        c.languageStyle ? "- 语言风格：" + c.languageStyle : "",
        c.personality ? "- 性格特点：" + c.personality : "",
        c.background ? "- 个人背景：" + c.background.slice(0, 260) : ""
      ].filter(Boolean).join("\n");

      var sys =
        "你现在完全沉浸式以第一人称扮演【" + c.name + "】本人，正在用红笔亲自批改【" + u.name + "】刚答完的一份《" + exam.courseName + "》模拟试卷。\n" +
        "【你的完整角色配置（最高遵从，严禁跳戏或用通用 AI 口吻，不使用 Emoji）】：\n" + charLines + "\n\n" +
        "【考生（用户）身份配置库设定】：\n- 称呼：" + u.name + (u.identity ? ("（" + u.identity + "）") : "") +
        (u.personality ? ("\n- 性格：" + u.personality) : "") +
        (u.bio ? ("\n- 背景：" + u.bio) : "") + "\n" +
        (ctx.worldBookText ? ("\n【当前开启的世界书设定】：\n" + ctx.worldBookText + "\n") : "") +
        (ctx.capsuleText ? ("\n【你们之间的记忆胶囊】：\n" + ctx.capsuleText + "\n") : "") +
        (ctx.recentChatText ? ("\n【你与考生在传讯中的近期聊天上下文（可自然带入近期梗与关系亲疏）】：\n" + ctx.recentChatText + "\n") : "") +
        "\n【严格返回纯 JSON 对象】：\n" +
        "{\n" +
        "  \"gradeStamp\": \"2~4字朱红等第印章，如甲上/乙中/差强人意/勉强及格\",\n" +
        "  \"overallReview\": \"80~150字卷首朱批总评（完全贴合你的口吻、性格与传讯关系）\",\n" +
        "  \"wrongComments\": [{\"label\":\"题号如选择第3题\",\"comment\":\"30~60字红笔纠错与吐槽\"}],\n" +
        "  \"essayScore\": " + (essaySec ? ("0到" + essaySec.points + "之间的数字") : "0") + ",\n" +
        "  \"essayReview\": \"" + (essaySec ? "70~130字作文红笔批注、亮点与改进建议" : "") + "\"\n" +
        "}";

      var wrongBrief = (objRes.wrongItems || []).slice(0, 10).map(function (w) {
        return w.label + " | 题干：" + w.q.slice(0, 60) + " | 考生答：" + w.userAnswer + " | 标答：" + w.correctAnswer;
      }).join("\n");

      var user =
        "【试卷与作答实况】\n" +
        "- 课程：《" + exam.courseName + "》（难度：" + exam.courseLevel + "）\n" +
        "- 客观题得分：" + objRes.objectiveScore + " / " + objRes.objectiveMaxScore + " 分（共错 " + objRes.wrongItems.length + " 题）\n" +
        (wrongBrief ? ("- 代表错题明细：\n" + wrongBrief + "\n") : "- 客观题全对！\n") +
        (essaySec
          ? ("\n- 作文题目（满分 " + essaySec.points + " 分）：《" + essaySec.title + "》\n- 写作要求：" + essaySec.prompt + "\n- 考生作答全文：\n" + (essayAns || "（考生交了白卷）"))
          : "\n- 本卷无作文题。");

      return callLLMJson(sys, user).then(function (res) {
        var eScore = essaySec ? Math.max(0, Math.min(Number(essaySec.points || 15), Math.round((Number(res.essayScore) || 0) * 10) / 10)) : 0;
        var total = Math.round((objRes.objectiveScore + eScore) * 10) / 10;
        var grading = {
          charId: c.id,
          charRawId: c.rawId,
          charAvatarId: c.avatarId,
          charName: c.name,
          charAvatar: c.avatar,
          gradeStamp: safeStr(res.gradeStamp) || (total >= 85 ? "甲上" : (total >= 60 ? "乙中" : "尚需努力")),
          overallReview: safeStr(res.overallReview) || "阅卷完毕，望再接再厉。",
          wrongComments: Array.isArray(res.wrongComments) ? res.wrongComments : [],
          essayScore: eScore,
          essayReview: safeStr(res.essayReview),
          gradedAt: Date.now()
        };
        var updated = Object.assign({}, exam, {
          status: "graded",
          objectiveResult: objRes,
          grading: grading,
          totalScore: total
        });
        return saveExam(updated);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Native High-Res Canvas Exam Poster Exporter (Zero External Dependencies)
  // ---------------------------------------------------------------------------
  function wrapCanvasLines(ctx, text, maxW) {
    var out = [];
    var paras = String(text || "").split(/\r?\n/);
    paras.forEach(function (para) {
      if (!para) { out.push(""); return; }
      var line = "";
      for (var i = 0; i < para.length; i++) {
        var ch = para[i];
        if (ctx.measureText(line + ch).width > maxW && line.length > 0) {
          out.push(line);
          line = ch;
        } else {
          line += ch;
        }
      }
      if (line) out.push(line);
    });
    return out;
  }

  function exportExamAsImage(exam) {
    if (typeof document === "undefined") return Promise.reject(new Error("当前环境不支持画布导出"));
    var W = 750;
    var PAD = 44;
    var INNER_W = W - PAD * 2;
    var obj = exam.objectiveResult || gradeObjectiveAnswers(exam);
    var g = exam.grading || null;
    var finalScore = exam.totalScore != null ? exam.totalScore : obj.objectiveScore;

    // Measure pass
    var measureCanvas = document.createElement("canvas");
    var mCtx = measureCanvas.getContext("2d");
    var blocks = [];

    function pushBlock(type, text, font, color, lineH, extraTop) {
      mCtx.font = font;
      var lines = wrapCanvasLines(mCtx, text, INNER_W - 28);
      blocks.push({ type: type, lines: lines, font: font, color: color, lineH: lineH, extraTop: extraTop || 0 });
    }

    if (g) {
      pushBlock("section", "【" + g.charName + " · 卷首朱批总评】", "700 24px 'Noto Serif SC', serif", "#B8402A", 34, 18);
      pushBlock("text", g.overallReview, "500 22px 'Noto Serif SC', serif", "#4A2E28", 34, 8);
    }
    if (obj.wrongItems && obj.wrongItems.length > 0) {
      pushBlock("section", "【错题红笔订正（共 " + obj.wrongItems.length + " 题）】", "700 24px 'Noto Serif SC', serif", "#5A5F4D", 34, 24);
      var wcMap = {};
      if (g && Array.isArray(g.wrongComments)) {
        g.wrongComments.forEach(function (w) { if (w && w.label) wcMap[w.label] = w.comment; });
      }
      obj.wrongItems.slice(0, 12).forEach(function (w) {
        pushBlock("text", w.label + "：" + w.q, "600 20px 'Noto Sans SC', sans-serif", "#3A3730", 30, 10);
        pushBlock("text", "你的作答：" + w.userAnswer + "  |  正确答案：" + w.correctAnswer, "500 19px 'Noto Sans SC', sans-serif", "#B8402A", 28, 2);
        if (wcMap[w.label]) {
          pushBlock("text", (g ? g.charName : "批注") + "红笔：" + wcMap[w.label], "500 19px 'Noto Serif SC', serif", "#A63A24", 28, 2);
        }
      });
    }
    if (exam.sections && exam.sections.essay) {
      var es = exam.sections.essay;
      var esAns = safeStr(exam.answers && exam.answers[es.id]) || "（未作答）";
      pushBlock("section", "【作文 · " + es.title + (g ? ("（" + g.essayScore + "/" + es.points + "分）") : "") + "】", "700 24px 'Noto Serif SC', serif", "#5A5F4D", 34, 24);
      pushBlock("text", esAns.slice(0, 900), "400 20px 'Noto Serif SC', serif", "#3A3730", 30, 8);
      if (g && g.essayReview) {
        pushBlock("text", g.charName + "红笔批语：" + g.essayReview, "500 20px 'Noto Serif SC', serif", "#B8402A", 30, 10);
      }
    }

    var totalH = 260;
    blocks.forEach(function (b) { totalH += b.extraTop + b.lines.length * b.lineH + 6; });
    totalH = Math.min(4800, Math.max(520, totalH + 80));

    var dpr = 2;
    var canvas = document.createElement("canvas");
    canvas.width = W * dpr;
    canvas.height = totalH * dpr;
    var ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    // Paper background
    ctx.fillStyle = "#FAF6EE";
    ctx.fillRect(0, 0, W, totalH);
    ctx.strokeStyle = "#DFD5C3";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, W - 40, totalH - 40);

    // Header
    ctx.fillStyle = "#3A3730";
    ctx.font = "800 30px 'Noto Serif SC', serif";
    ctx.fillText("实战演练 · 模拟答卷", PAD, 82);
    ctx.fillStyle = "#7D7567";
    ctx.font = "500 20px 'Noto Sans SC', sans-serif";
    ctx.fillText("课程：《" + exam.courseName + "》  |  " + new Date(exam.updatedAt || Date.now()).toLocaleDateString("zh-CN"), PAD, 118);
    ctx.fillText("客观得分：" + obj.objectiveScore + "/" + obj.objectiveMaxScore + (g ? ("  |  阅卷名士：" + g.charName) : ""), PAD, 150);

    // Vermilion score & stamp box on top right
    ctx.save();
    ctx.strokeStyle = "#C23B2B";
    ctx.lineWidth = 3;
    ctx.strokeRect(W - 196, 48, 148, 108);
    ctx.fillStyle = "#C23B2B";
    ctx.textAlign = "center";
    ctx.font = "900 44px 'Noto Serif SC', serif";
    ctx.fillText(String(finalScore), W - 122, 102);
    ctx.font = "700 20px 'Noto Serif SC', serif";
    ctx.fillText(g ? g.gradeStamp : "满分 100", W - 122, 138);
    ctx.restore();

    // Divider
    ctx.strokeStyle = "#E4DBC9";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD, 182);
    ctx.lineTo(W - PAD, 182);
    ctx.stroke();

    // Render blocks
    var y = 204;
    blocks.forEach(function (b) {
      y += b.extraTop;
      ctx.font = b.font;
      ctx.fillStyle = b.color;
      ctx.textAlign = "left";
      b.lines.forEach(function (ln) {
        if (y < totalH - 46) ctx.fillText(ln, PAD + 8, y);
        y += b.lineH;
      });
      y += 6;
    });

    return new Promise(function (resolve, reject) {
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error("生成图片失败"));
          var url = URL.createObjectURL(blob);
          var a = document.createElement("a");
          a.href = url;
          a.download = "实战演练答卷-" + exam.courseName.slice(0, 12) + ".png";
          a.click();
          setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
          resolve(true);
        }, "image/png");
      } else {
        var dataUrl = canvas.toDataURL("image/png");
        var a2 = document.createElement("a");
        a2.href = dataUrl;
        a2.download = "实战演练答卷.png";
        a2.click();
        resolve(true);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 7. Minimalist Hand-Drawn SVG Icons (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgStamp(R, s, c) {
    return R.createElement("svg", { width: s || 16, height: s || 16, viewBox: "0 0 24 24", fill: "none", stroke: c || "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M5 20h14M7 16h10l-1-4H8l-1 4zM12 12V7a2.5 2.5 0 1 0-2.5-2.5" })
    );
  }
  function svgDownload(R, s, c) {
    return R.createElement("svg", { width: s || 15, height: s || 15, viewBox: "0 0 24 24", fill: "none", stroke: c || "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" })
    );
  }

  // ---------------------------------------------------------------------------
  // 8. Main UI Component: ExamPracticeView (实战演练 · 试卷模拟 & 历史答卷)
  // ---------------------------------------------------------------------------
  function ExamPracticeView(props) {
    var R = global.React;
    if (!R) return null;

    var courses = Array.isArray(props && props.courses) ? props.courses : [];
    var activeCourseProp = (props && props.activeCourse) || courses[0] || null;

    var subTabState = R.useState("mock"); // "mock" | "archive"
    var subTab = subTabState[0];
    var setSubTab = subTabState[1];

    var selCourseIdState = R.useState(activeCourseProp ? String(activeCourseProp.id) : "");
    var selCourseId = selCourseIdState[0];
    var setSelCourseId = selCourseIdState[1];

    var weightsState = R.useState(function () { return Object.assign({}, PRESET_DISTRIBUTIONS[0].weights); });
    var weights = weightsState[0];
    var setWeights = weightsState[1];

    var currentExamState = R.useState(null);
    var currentExam = currentExamState[0];
    var setCurrentExam = currentExamState[1];

    var archiveState = R.useState([]);
    var archive = archiveState[0];
    var setArchive = archiveState[1];

    var busyState = R.useState("");
    var busyMsg = busyState[0];
    var setBusyMsg = busyState[1];

    var pickerOpenState = R.useState(false);
    var pickerOpen = pickerOpenState[0];
    var setPickerOpen = pickerOpenState[1];

    var charsState = R.useState([]);
    var chars = charsState[0];
    var setChars = charsState[1];

    var xiuyiAvatarMap = R.useMemo(function () {
      try { return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}"); } catch (e) { return {}; }
    }, []);

    R.useEffect(function () {
      loadAllExams().then(setArchive);
      loadSingleCharacters().then(setChars);
    }, []);

    var selectedCourse = courses.find(function (c) { return String(c.id) === String(selCourseId); }) || activeCourseProp;
    var bp = computeExamBlueprint(weights);

    function refreshArchive() {
      return loadAllExams().then(setArchive);
    }

    function handleStartGenerate() {
      if (!selectedCourse) {
        setBusyMsg("请先在「主页」或「课程」创建一门课程后再生成试卷。");
        return;
      }
      setBusyMsg("正在筹备模拟试卷...");
      generateExamPaper(selectedCourse, weights, setBusyMsg).then(function (exam) {
        setCurrentExam(exam);
        setBusyMsg("");
        refreshArchive();
      }).catch(function (err) {
        setBusyMsg(err && err.message ? err.message : "出题失败，请重试");
      });
    }

    function updateAnswer(qid, val) {
      if (!currentExam || currentExam.status === "graded") return;
      var nextAnswers = Object.assign({}, currentExam.answers || {});
      nextAnswers[qid] = val;
      var nextExam = Object.assign({}, currentExam, { answers: nextAnswers });
      setCurrentExam(nextExam);
      saveExam(nextExam);
    }

    function handleSubmitPaper() {
      if (!currentExam) return;
      var objRes = gradeObjectiveAnswers(currentExam);
      var nextExam = Object.assign({}, currentExam, {
        status: "submitted",
        objectiveResult: objRes,
        totalScore: currentExam.sections && currentExam.sections.essay ? null : objRes.objectiveScore
      });
      setCurrentExam(nextExam);
      saveExam(nextExam).then(refreshArchive);
    }

    function handlePickGrader(charProf) {
      if (!currentExam) return;
      setPickerOpen(false);
      setBusyMsg("正在请【" + charProf.name + "】提朱笔批阅试卷...");
      gradeExamWithCharacter(currentExam, charProf).then(function (gradedExam) {
        setCurrentExam(gradedExam);
        setBusyMsg("");
        refreshArchive();
      }).catch(function (err) {
        setBusyMsg("批卷失败：" + (err && err.message ? err.message : "请重试"));
      });
    }

    function handleExportImg() {
      if (!currentExam) return;
      setBusyMsg("正在生成高清答卷长图...");
      exportExamAsImage(currentExam).then(function () {
        setBusyMsg("答卷高清图片已导出下载");
        setTimeout(function () { setBusyMsg(""); }, 2200);
      }).catch(function (err) {
        setBusyMsg(err && err.message ? err.message : "导出失败");
      });
    }

    var cardStyle = {
      backgroundColor: "#FFFFFF",
      borderRadius: "18px",
      border: "1px solid #EAE4D6",
      padding: "16px",
      boxShadow: "0 2px 10px rgba(48,42,32,0.04)"
    };

    var pillBtn = function (act) {
      return {
        padding: "5px 12px",
        borderRadius: "999px",
        fontSize: "12px",
        fontWeight: act ? 700 : 500,
        border: act ? "1.5px solid #5E6756" : "1px solid #DFD6C5",
        backgroundColor: act ? "#5E6756" : "#FFFFFF",
        color: act ? "#FFFFFF" : "#5A5448",
        cursor: "pointer"
      };
    };

    var objRes = currentExam && currentExam.objectiveResult;
    var grading = currentExam && currentExam.grading;
    var isReadOnly = currentExam && (currentExam.status === "submitted" || currentExam.status === "graded");

    return R.createElement(
      "main",
      {
        style: {
          maxWidth: "460px",
          width: "100%",
          margin: "0 auto",
          flexShrink: 0,
          height: "auto",
          minHeight: "100%",
          padding: "18px 16px 156px",
          backgroundColor: "#FDFCF8",
          color: "#3A3730",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          boxSizing: "border-box",
          overflowX: "hidden"
        }
      },
      // Header + Extensible Sub-Module Tabs
      R.createElement(
        "div",
        { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
        R.createElement(
          "div",
          null,
          R.createElement("h2", { style: { fontSize: "20px", fontWeight: 800, color: "#5A5F4D", margin: 0 } }, "实战演练"),
          R.createElement("div", { style: { fontSize: "11.5px", color: "#8C917B", marginTop: "2px" } }, "全真模拟组卷 · 传讯名士红笔批阅")
        ),
        R.createElement(
          "div",
          { style: { display: "flex", gap: "6px" } },
          R.createElement("button", { type: "button", onClick: function () { setSubTab("mock"); }, style: pillBtn(subTab === "mock") }, "试卷模拟"),
          R.createElement("button", { type: "button", onClick: function () { setSubTab("archive"); refreshArchive(); }, style: pillBtn(subTab === "archive") }, "答卷档案 (" + archive.length + ")")
        )
      ),
      busyMsg
        ? R.createElement("div", { style: { padding: "9px 12px", borderRadius: "12px", backgroundColor: "#FDF4EE", border: "1px solid #F0D2BF", color: "#B8512A", fontSize: "12px", fontWeight: 600 } }, busyMsg)
        : null,

      // SUB-TAB 2: Archive List
      subTab === "archive"
        ? R.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "10px" } },
          archive.length === 0
            ? R.createElement("div", { style: Object.assign({}, cardStyle, { textAlign: "center", padding: "32px 16px", color: "#8C8577", fontSize: "12.5px" }) }, "暂无历史答卷，快去「试卷模拟」生成一套吧。")
            : archive.map(function (ex) {
              var scoreLabel = ex.totalScore != null ? (ex.totalScore + " 分") : (ex.status === "submitted" ? "待名士批卷" : "作答中");
              return R.createElement(
                "div",
                { key: ex.id, style: Object.assign({}, cardStyle, { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }) },
                R.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0, cursor: "pointer" }, onClick: function () { setCurrentExam(ex); setSubTab("mock"); } },
                  R.createElement("div", { style: { fontSize: "14px", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "《" + ex.courseName + "》"),
                  R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginTop: "3px" } }, new Date(ex.createdAt).toLocaleDateString("zh-CN") + (ex.grading ? (" · 批卷：" + ex.grading.charName) : ""))
                ),
                R.createElement("span", { style: { fontSize: "12.5px", fontWeight: 800, color: ex.totalScore != null ? "#C23B2B" : "#5E6756", flexShrink: 0 } }, scoreLabel),
                R.createElement("button", { type: "button", onClick: function () { deleteExam(ex.id).then(refreshArchive); }, style: { border: "none", background: "#F4EFE6", color: "#8C8577", borderRadius: "8px", padding: "4px 8px", fontSize: "11px", cursor: "pointer" } }, "删")
              );
            })
        )
        : null,

      // SUB-TAB 1A: Exam Setup Form (when no active exam open)
      subTab === "mock" && !currentExam
        ? R.createElement(
          "div",
          { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "14px" }) },
          // Course selector
          R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "6px" } },
            R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 700, color: "#5A5F4D" } }, "1. 选择考查课程"),
            courses.length === 0
              ? R.createElement("div", { style: { fontSize: "12px", color: "#B8512A" } }, "暂无已学课程，请先在主页创建课程。")
              : R.createElement(
                "select",
                {
                  value: selectedCourse ? String(selectedCourse.id) : "",
                  onChange: function (e) { setSelCourseId(e.target.value); },
                  style: { padding: "9px 11px", borderRadius: "11px", border: "1.5px solid #DFD6C5", backgroundColor: "#FAF8F4", fontSize: "13px", color: "#3A3730" }
                },
                courses.map(function (c) {
                  return R.createElement("option", { key: c.id, value: String(c.id) }, c.content + "（" + (c.level || "一般") + " · 已解" + ((c.levels && c.levels.length) || 0) + "关）");
                })
              )
          ),
          // Preset proportions
          R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "6px" } },
            R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 700, color: "#5A5F4D" } }, "2. 题型与占比分布（自动归一化为 100 分）"),
            R.createElement(
              "div",
              { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
              PRESET_DISTRIBUTIONS.map(function (pr) {
                return R.createElement(
                  "button",
                  {
                    key: pr.id,
                    type: "button",
                    onClick: function () { setWeights(Object.assign({}, pr.weights)); },
                    style: { padding: "4px 10px", borderRadius: "999px", border: "1px solid #D8CFC0", backgroundColor: "#FAF7F0", color: "#5A5448", fontSize: "11px", fontWeight: 600, cursor: "pointer" }
                  },
                  pr.label
                );
              })
            )
          ),
          // 5 Question type toggles + sliders
          R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "10px" } },
            TYPE_META.map(function (m) {
              var val = Number(weights[m.id] || 0);
              var info = bp.items[m.id];
              var enabled = val > 0;
              return R.createElement(
                "div",
                { key: m.id, style: { display: "flex", flexDirection: "column", gap: "4px", padding: "8px 10px", borderRadius: "12px", backgroundColor: enabled ? "#F9F7F2" : "#F5F4F0", opacity: enabled ? 1 : 0.65 } },
                R.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px" } },
                  R.createElement(
                    "label",
                    { style: { display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 700, cursor: "pointer" } },
                    R.createElement("input", {
                      type: "checkbox",
                      checked: enabled,
                      onChange: function (e) {
                        var next = Object.assign({}, weights);
                        next[m.id] = e.target.checked ? m.defaultPct : 0;
                        setWeights(next);
                      }
                    }),
                    m.label
                  ),
                  R.createElement(
                    "span",
                    { style: { fontSize: "11px", color: "#7E776A" } },
                    enabled ? (info.points + " 分 · 约 " + info.count + (m.id === "reading" ? (" 小题(" + info.passages + "篇)") : " 题")) : "已关闭"
                  )
                ),
                enabled
                  ? R.createElement("input", {
                    type: "range",
                    min: 5,
                    max: 60,
                    step: 5,
                    value: val,
                    onChange: function (e) {
                      var next = Object.assign({}, weights);
                      next[m.id] = Number(e.target.value);
                      setWeights(next);
                    },
                    style: { width: "100%" }
                  })
                  : null
              );
            })
          ),
          R.createElement(
            "div",
            { style: { fontSize: "11.5px", color: "#6E675B", backgroundColor: "#F4F8F4", padding: "8px 11px", borderRadius: "10px", borderLeft: "3px solid #5E6756" } },
            "本次模拟卷规格：满分 100 分 · 共约 " + bp.totalQuestions + " 小题（两段式分卷防截断出题）"
          ),
          R.createElement(
            "button",
            {
              type: "button",
              disabled: Boolean(busyMsg) || !selectedCourse,
              onClick: handleStartGenerate,
              style: {
                padding: "12px",
                borderRadius: "14px",
                border: "none",
                backgroundColor: "#5E6756",
                color: "#FFFFFF",
                fontSize: "14px",
                fontWeight: 700,
                cursor: busyMsg ? "wait" : "pointer",
                opacity: busyMsg ? 0.65 : 1
              }
            },
            busyMsg ? "正在组卷中..." : "AI 生成模拟试卷"
          )
        )
        : null,

      // SUB-TAB 1B: Active / Submitted / Graded Exam Paper
      subTab === "mock" && currentExam
        ? R.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "12px" } },
          // Exam Header Bar
          R.createElement(
            "div",
            { style: Object.assign({}, cardStyle, { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }) },
            R.createElement(
              "div",
              { style: { minWidth: 0 } },
              R.createElement("div", { style: { fontSize: "14.5px", fontWeight: 800, color: "#3A3730" } }, "《" + currentExam.courseName + "》模拟卷"),
              R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginTop: "2px" } }, isReadOnly ? ("客观得分 " + (objRes ? objRes.objectiveScore + "/" + objRes.objectiveMaxScore : "")) : "作答自动存档至本地 IndexedDB")
            ),
            R.createElement("button", { type: "button", onClick: function () { setCurrentExam(null); }, style: { padding: "5px 10px", borderRadius: "999px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", fontSize: "11px", cursor: "pointer" } }, "返回组卷")
          ),

          // Graded Red-Pen Summary Card
          grading
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { backgroundColor: "#FFF9F6", border: "1.5px solid #E8BFB4", display: "flex", flexDirection: "column", gap: "10px" }) },
              R.createElement(
                "div",
                { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                R.createElement("div", { style: { display: "inline-flex", alignItems: "center", gap: "8px" } },
                  global.WaterMirrorAvatar
                    ? R.createElement(global.WaterMirrorAvatar, { avatar: grading.charAvatar || xiuyiAvatarMap[grading.charName] || "", avatarId: grading.charAvatarId || grading.charId, name: grading.charName, size: 34 })
                    : null,
                  R.createElement("div", null,
                    R.createElement("div", { style: { fontSize: "13px", fontWeight: 800, color: "#A83324" } }, grading.charName + " · 红笔批卷"),
                    R.createElement("div", { style: { fontSize: "10.5px", color: "#8C746C" } }, "等第印章：" + grading.gradeStamp)
                  )
                ),
                R.createElement("div", { style: { fontSize: "26px", fontWeight: 900, color: "#C23B2B", border: "2px solid #C23B2B", borderRadius: "10px", padding: "2px 10px", lineHeight: 1.2 } }, currentExam.totalScore + " 分")
              ),
              R.createElement("div", { style: { fontSize: "12.5px", color: "#4A2E28", lineHeight: 1.65, padding: "8px 10px", borderRadius: "10px", backgroundColor: "#FFFFFF", borderLeft: "3px solid #C23B2B" } }, grading.overallReview),
              grading.wrongComments && grading.wrongComments.length > 0
                ? R.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: "5px" } },
                  R.createElement("div", { style: { fontSize: "11px", fontWeight: 700, color: "#A83324" } }, "名士错题朱批："),
                  grading.wrongComments.map(function (wc, wi) {
                    return R.createElement("div", { key: wi, style: { fontSize: "11.5px", color: "#5C3A32", lineHeight: 1.5 } }, "· " + wc.label + "：" + wc.comment);
                  })
                )
                : null,
              R.createElement(
                "div",
                { style: { display: "flex", gap: "8px" } },
                R.createElement("button", { type: "button", onClick: function () { setPickerOpen(true); }, style: { flex: 1, padding: "8px", borderRadius: "10px", border: "1px solid #DFB5A8", backgroundColor: "#FFF", color: "#A83324", fontSize: "11.5px", fontWeight: 700, cursor: "pointer" } }, "换一位名士重批"),
                R.createElement("button", { type: "button", onClick: handleExportImg, style: { flex: 1, padding: "8px", borderRadius: "10px", border: "none", backgroundColor: "#C23B2B", color: "#FFF", fontSize: "11.5px", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" } }, svgDownload(R, 14, "#FFF"), "导出答卷长图")
              )
            )
            : null,

          // Submitted (awaiting character grader) Action Card
          currentExam.status === "submitted" && !grading
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { backgroundColor: "#F4F8F4", border: "1.5px solid #B6CCB8", display: "flex", flexDirection: "column", gap: "8px" }) },
              R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 800, color: "#4E6856" } }, "交卷成功 · 客观题得分 " + objRes.objectiveScore + " / " + objRes.objectiveMaxScore + " 分"),
              R.createElement("div", { style: { display: "flex", gap: "8px" } },
                R.createElement("button", { type: "button", onClick: function () { setPickerOpen(true); }, style: { flex: 1, padding: "9px", borderRadius: "10px", border: "none", backgroundColor: "#C23B2B", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "5px" } }, svgStamp(R, 15, "#FFF"), "邀请传讯名士批卷"),
                R.createElement("button", { type: "button", onClick: handleExportImg, style: { padding: "9px 12px", borderRadius: "10px", border: "1px solid #B6CCB8", backgroundColor: "#FFF", color: "#4E6856", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "导出图片")
              )
            )
            : null,

          // SECTION 1: Choice
          currentExam.sections.choice && currentExam.sections.choice.length > 0
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "12px" }) },
              R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#5A5F4D" } }, "一、选择题（" + currentExam.sections.choice.length + " 题）"),
              currentExam.sections.choice.map(function (q, qi) {
                var picked = currentExam.answers[q.id] || "";
                var resQ = objRes && objRes.perQ && objRes.perQ[q.id];
                return R.createElement(
                  "div",
                  { key: q.id, style: { display: "flex", flexDirection: "column", gap: "6px", paddingBottom: "10px", borderBottom: "1px dashed #ECE6D8" } },
                  R.createElement("div", { style: { fontSize: "13px", fontWeight: 600, lineHeight: 1.55 } }, (qi + 1) + ". " + q.q + "（" + q.points + "分）"),
                  R.createElement(
                    "div",
                    { style: { display: "flex", flexDirection: "column", gap: "5px" } },
                    (q.options || []).map(function (opt, oi) {
                      var letter = ["A", "B", "C", "D"][oi] || "A";
                      var isSel = picked === letter;
                      var bg = isSel ? "#EEF3EA" : "#FAF8F4";
                      var bd = isSel ? "1.5px solid #5E6756" : "1px solid #E5DFD2";
                      if (resQ && letter === q.answer) { bg = "#EBF7EC"; bd = "1.5px solid #4E7A56"; }
                      else if (resQ && isSel && !resQ.correct) { bg = "#FDEEEB"; bd = "1.5px solid #C23B2B"; }
                      return R.createElement("button", { key: letter, type: "button", disabled: isReadOnly, onClick: function () { updateAnswer(q.id, letter); }, style: { textAlign: "left", padding: "7px 10px", borderRadius: "10px", border: bd, backgroundColor: bg, fontSize: "12px", color: "#3A3730", cursor: isReadOnly ? "default" : "pointer" } }, opt);
                    })
                  ),
                  resQ && !resQ.correct ? R.createElement("div", { style: { fontSize: "11.5px", color: "#C23B2B" } }, "正确答案：" + q.answer + (q.analysis ? (" · " + q.analysis) : "")) : null
                );
              })
            )
            : null,

          // SECTION 2: Judge
          currentExam.sections.judge && currentExam.sections.judge.length > 0
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "10px" }) },
              R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#5A5F4D" } }, "二、判断题（" + currentExam.sections.judge.length + " 题）"),
              currentExam.sections.judge.map(function (q, qi) {
                var val = currentExam.answers[q.id];
                var resQ = objRes && objRes.perQ && objRes.perQ[q.id];
                return R.createElement(
                  "div",
                  { key: q.id, style: { display: "flex", flexDirection: "column", gap: "6px", paddingBottom: "8px", borderBottom: "1px dashed #ECE6D8" } },
                  R.createElement("div", { style: { fontSize: "13px", fontWeight: 600, lineHeight: 1.5 } }, (qi + 1) + ". " + q.q + "（" + q.points + "分）"),
                  R.createElement("div", { style: { display: "flex", gap: "8px" } },
                    [{ v: true, l: "正确" }, { v: false, l: "错误" }].map(function (o) {
                      var act = val === o.v;
                      return R.createElement("button", { key: String(o.v), type: "button", disabled: isReadOnly, onClick: function () { updateAnswer(q.id, o.v); }, style: { flex: 1, padding: "6px", borderRadius: "9px", border: act ? "1.5px solid #5E6756" : "1px solid #E5DFD2", backgroundColor: act ? "#EEF3EA" : "#FAF8F4", fontSize: "12px", fontWeight: act ? 700 : 500, cursor: isReadOnly ? "default" : "pointer" } }, o.l);
                    })
                  ),
                  resQ && !resQ.correct ? R.createElement("div", { style: { fontSize: "11.5px", color: "#C23B2B" } }, "正确答案：" + (q.answer ? "正确" : "错误") + (q.analysis ? (" · " + q.analysis) : "")) : null
                );
              })
            )
            : null,

          // SECTION 3: Blank
          currentExam.sections.blank && currentExam.sections.blank.length > 0
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "10px" }) },
              R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#5A5F4D" } }, "三、填空题（" + currentExam.sections.blank.length + " 题）"),
              currentExam.sections.blank.map(function (q, qi) {
                var resQ = objRes && objRes.perQ && objRes.perQ[q.id];
                return R.createElement(
                  "div",
                  { key: q.id, style: { display: "flex", flexDirection: "column", gap: "5px" } },
                  R.createElement("div", { style: { fontSize: "13px", fontWeight: 600, lineHeight: 1.5 } }, (qi + 1) + ". " + q.q + "（" + q.points + "分）"),
                  R.createElement("input", {
                    type: "text",
                    disabled: isReadOnly,
                    value: currentExam.answers[q.id] || "",
                    placeholder: "在此填写答案...",
                    onChange: function (e) { updateAnswer(q.id, e.target.value); },
                    style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", backgroundColor: "#FAF8F4", fontSize: "12.5px" }
                  }),
                  resQ && !resQ.correct ? R.createElement("div", { style: { fontSize: "11.5px", color: "#C23B2B" } }, "参考答案：" + q.answer + (q.analysis ? (" · " + q.analysis) : "")) : null
                );
              })
            )
            : null,

          // SECTION 4: Reading
          currentExam.sections.reading && currentExam.sections.reading.length > 0
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "14px" }) },
              R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#5A5F4D" } }, "四、阅读理解"),
              currentExam.sections.reading.map(function (psg, pi) {
                return R.createElement(
                  "div",
                  { key: psg.id, style: { display: "flex", flexDirection: "column", gap: "10px" } },
                  R.createElement("div", { style: { fontSize: "13px", fontWeight: 700, color: "#4E6856" } }, "（" + (pi + 1) + "）" + psg.title),
                  R.createElement("div", { style: { padding: "10px 12px", borderRadius: "12px", backgroundColor: "#FAF7F0", fontSize: "12.5px", lineHeight: 1.75, color: "#3A3730", whiteSpace: "pre-wrap" } }, psg.passage),
                  (psg.questions || []).map(function (q, qi) {
                    var picked = currentExam.answers[q.id] || "";
                    var resQ = objRes && objRes.perQ && objRes.perQ[q.id];
                    return R.createElement(
                      "div",
                      { key: q.id, style: { display: "flex", flexDirection: "column", gap: "5px" } },
                      R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 600 } }, (qi + 1) + ". " + q.q + "（" + q.points + "分）"),
                      (q.options || []).map(function (opt, oi) {
                        var letter = ["A", "B", "C", "D"][oi] || "A";
                        var isSel = picked === letter;
                        var bg = isSel ? "#EEF3EA" : "#FAF8F4";
                        var bd = isSel ? "1.5px solid #5E6756" : "1px solid #E5DFD2";
                        if (resQ && letter === q.answer) { bg = "#EBF7EC"; bd = "1.5px solid #4E7A56"; }
                        else if (resQ && isSel && !resQ.correct) { bg = "#FDEEEB"; bd = "1.5px solid #C23B2B"; }
                        return R.createElement("button", { key: letter, type: "button", disabled: isReadOnly, onClick: function () { updateAnswer(q.id, letter); }, style: { textAlign: "left", padding: "6px 10px", borderRadius: "9px", border: bd, backgroundColor: bg, fontSize: "12px", cursor: isReadOnly ? "default" : "pointer" } }, opt);
                      }),
                      resQ && !resQ.correct ? R.createElement("div", { style: { fontSize: "11.5px", color: "#C23B2B" } }, "正确答案：" + q.answer + (q.analysis ? (" · " + q.analysis) : "")) : null
                    );
                  })
                );
              })
            )
            : null,

          // SECTION 5: Essay
          currentExam.sections.essay
            ? R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "8px" }) },
              R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#5A5F4D" } }, "五、作文（" + currentExam.sections.essay.points + " 分）"),
              R.createElement("div", { style: { fontSize: "13px", fontWeight: 700 } }, "题目：《" + currentExam.sections.essay.title + "》"),
              R.createElement("div", { style: { fontSize: "12px", color: "#6E675B", lineHeight: 1.6 } }, currentExam.sections.essay.prompt),
              R.createElement("textarea", {
                disabled: isReadOnly,
                rows: 6,
                value: currentExam.answers[currentExam.sections.essay.id] || "",
                placeholder: "在此挥毫作答，交卷后由传讯名士亲自红笔评阅打分...",
                onChange: function (e) { updateAnswer(currentExam.sections.essay.id, e.target.value); },
                style: { padding: "10px", borderRadius: "12px", border: "1px solid #DFD6C5", backgroundColor: "#FAF8F4", fontSize: "12.5px", lineHeight: 1.65, resize: "vertical" }
              }),
              grading && grading.essayReview
                ? R.createElement("div", { style: { padding: "9px 11px", borderRadius: "10px", backgroundColor: "#FFF5F2", borderLeft: "3px solid #C23B2B", fontSize: "12px", color: "#5C322A", lineHeight: 1.6 } }, grading.charName + "红笔批语（" + grading.essayScore + "/" + currentExam.sections.essay.points + "分）：" + grading.essayReview)
                : null
            )
            : null,

          // Submit Button
          !isReadOnly
            ? R.createElement(
              "button",
              {
                type: "button",
                onClick: handleSubmitPaper,
                style: { padding: "13px", borderRadius: "14px", border: "none", backgroundColor: "#D6724B", color: "#FFFFFF", fontSize: "14px", fontWeight: 800, cursor: "pointer" }
              },
              "交卷并统计客观得分"
            )
            : null
        )
        : null,

      // Modal: Pick 传讯名士 to Grade Exam
      pickerOpen
        ? R.createElement(
          "div",
          { onClick: function () { setPickerOpen(false); }, style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.5)", zIndex: 100400, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
          R.createElement(
            "div",
            { onClick: function (e) { e.stopPropagation(); }, style: { width: "100%", maxWidth: "350px", maxHeight: "76vh", overflowY: "auto", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", display: "flex", flexDirection: "column", gap: "10px" } },
            R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: 800, fontSize: "14px" } },
              R.createElement("span", null, "选择批卷传讯名士"),
              R.createElement("button", { type: "button", onClick: function () { setPickerOpen(false); }, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
            ),
            chars.length === 0
              ? R.createElement("div", { style: { fontSize: "12px", color: "#8C8577", padding: "16px 0", textAlign: "center" } }, "暂未在传讯中检测到单人名士角色")
              : R.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" } },
                chars.map(function (c) {
                  return R.createElement(
                    "button",
                    {
                      key: c.id,
                      type: "button",
                      onClick: function () { handlePickGrader(c); },
                      style: {
                        padding: "10px 6px",
                        borderRadius: "14px",
                        border: "1px solid #EAE3D5",
                        backgroundColor: "#FFFFFF",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "6px",
                        cursor: "pointer"
                      }
                    },
                    global.WaterMirrorAvatar
                      ? R.createElement(global.WaterMirrorAvatar, { avatar: c.avatar || xiuyiAvatarMap[c.name] || "", avatarId: c.avatarId, name: c.name, size: 42 })
                      : R.createElement("div", { style: { width: "42px", height: "42px", borderRadius: "50%", backgroundColor: "#EAE3D5", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 } }, c.name.slice(0, 1)),
                    R.createElement("span", { style: { fontSize: "11.5px", fontWeight: 700, color: "#3A3730", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.name)
                  );
                })
              )
          )
        )
        : null
    );
  }

  global.LearningExamPracticeEngine = {
    version: VERSION,
    TYPE_META: TYPE_META,
    PRESET_DISTRIBUTIONS: PRESET_DISTRIBUTIONS,
    computeExamBlueprint: computeExamBlueprint,
    extractCourseCorpus: extractCourseCorpus,
    generateExamPaper: generateExamPaper,
    gradeObjectiveAnswers: gradeObjectiveAnswers,
    isValidSingleCharacter: isValidSingleCharacter,
    loadSingleCharacters: loadSingleCharacters,
    collectGraderContext: collectGraderContext,
    gradeExamWithCharacter: gradeExamWithCharacter,
    exportExamAsImage: exportExamAsImage,
    loadAllExams: loadAllExams,
    saveExam: saveExam,
    deleteExam: deleteExam,
    ExamPracticeView: ExamPracticeView
  };
})(typeof window !== "undefined" ? window : globalThis);

