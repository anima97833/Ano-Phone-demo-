(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XiuyiVocabWritingEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var HISTORY_KEY = "xiuyi_vocab_writing_history_v1";
  var MAX_HISTORY = 30;

  function loadHistory() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      if (root.localStorage) {
        root.localStorage.setItem(HISTORY_KEY, JSON.stringify((list || []).slice(0, MAX_HISTORY)));
      }
    } catch (_) {}
  }

  function callHostLLM(messages, cfg) {
    return new Promise(function (resolve, reject) {
      if (typeof root.sendToLLM !== "function") {
        reject(new Error("当前未配置大模型接口"));
        return;
      }
      var settled = false;
      var done = function (val) {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      var fail = function (err) {
        if (settled) return;
        settled = true;
        reject(err);
      };
      try {
        var ret = root.sendToLLM(
          messages,
          cfg || { temperature: 0.7 },
          function (fullText) { done(fullText); },
          function (err) { fail(err); }
        );
        if (ret && typeof ret.then === "function") {
          ret.then(function (val) {
            if (val !== undefined && val !== null && val !== "") done(val);
          }).catch(fail);
        } else if (ret !== undefined && ret !== null && ret !== "") {
          done(ret);
        }
      } catch (e) {
        fail(e);
      }
    });
  }

  function extractTextFromReply(reply) {
    if (typeof reply === "string") return reply.trim();
    if (reply && typeof reply === "object") {
      return String(
        reply.content ||
        reply.text ||
        (reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content) ||
        ""
      ).trim();
    }
    return "";
  }

  function parseJsonLoose(rawText) {
    var txt = String(rawText || "").trim();
    if (!txt) return null;
    var fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) txt = fenced[1].trim();
    var first = txt.indexOf("{");
    var last = txt.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(txt.slice(first, last + 1));
      } catch (_) {}
    }
    return null;
  }

  function readActiveUserPersonaText() {
    try {
      var list = JSON.parse((root.localStorage && root.localStorage.getItem("user_personas")) || "[]");
      if (!Array.isArray(list) || !list.length) return "";
      var aid =
        (root.localStorage && (root.localStorage.getItem("active_persona_id") || root.localStorage.getItem("active_user_persona_id"))) ||
        "";
      var found = (aid && list.find(function (p) { return p && String(p.id) === String(aid); })) || list[0];
      if (!found) return "";
      var parts = ["称呼：" + (found.name || "我")];
      if (found.identity || found.background) parts.push("身份：" + String(found.identity || found.background).slice(0, 160));
      if (found.personality || found.desc) parts.push("性格：" + String(found.personality || found.desc).slice(0, 160));
      return parts.join("；");
    } catch (_) {
      return "";
    }
  }

  function formatChar6D(charObj) {
    if (!charObj || typeof charObj !== "object") return "角色：绣衣词场学官（温和严谨、循循善诱）";
    var p = charObj.profile && typeof charObj.profile === "object" ? charObj.profile : {};
    var lines = ["角色姓名：" + (charObj.name || p.name || "名士") + (charObj.id != null ? "（ID：" + charObj.id + "）" : "")];
    var mbti = charObj.mbti || p.mbti || "";
    var zodiac = charObj.zodiac || charObj.constellation || p.zodiac || p.constellation || "";
    var style = charObj.speechStyle || charObj.languageStyle || p.speechStyle || p.languageStyle || "";
    var traits = charObj.personality || charObj.traits || p.personality || p.traits || "";
    var bg = charObj.background || charObj.bio || p.background || p.bio || "";
    if (mbti) lines.push("MBTI：" + mbti);
    if (zodiac) lines.push("星座：" + zodiac);
    if (style) lines.push("语言风格：" + style);
    if (traits) lines.push("性格特点：" + traits);
    if (bg) lines.push("个人背景：" + String(bg).slice(0, 300));
    return lines.join("\n");
  }

  async function readWorldBookText(query) {
    try {
      if (typeof root.getWorldBookContext === "function") {
        var wb = await root.getWorldBookContext(query || "学习写作翻译");
        if (typeof wb === "string" && wb.trim()) return wb.trim().slice(0, 900);
      }
    } catch (_) {}
    return "";
  }

  function pickTargetWords(words, progressMap, count) {
    var list = Array.isArray(words) ? words : [];
    var pMap = progressMap && typeof progressMap === "object" ? progressMap : {};
    var learned = list.filter(function (w) {
      var pr = w && pMap[w.id];
      return pr && (pr.reps > 0 || pr.mastery > 0);
    });
    var pool = learned.length >= 3 ? learned.slice() : list.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return {
      words: pool.slice(0, Math.min(count || 5, pool.length)),
      fromLearned: learned.length >= 3
    };
  }

  function checkWordUsedInText(text, wordObj) {
    if (!text || !wordObj) return false;
    var lower = String(text).toLowerCase();
    var w = String(wordObj.word || "").trim().toLowerCase();
    if (!w) return false;
    if (lower.indexOf(w) >= 0) return true;
    // 兼容英文常见词尾变形（复数/过去式/进行时）
    if (/^[a-z]{4,}$/.test(w)) {
      var stem = w.replace(/(e|y)$/, "");
      if (stem.length >= 3 && lower.indexOf(stem) >= 0) return true;
    }
    if (wordObj.reading) {
      var r = String(wordObj.reading).trim().toLowerCase();
      if (r && lower.indexOf(r) >= 0) return true;
    }
    return false;
  }

  function detectBookLangLabel(words, activeBook) {
    var lang = (activeBook && activeBook.lang) || (words && words[0] && words[0].lang) || "en";
    if (lang === "ja") return { code: "ja", label: "日语" };
    if (lang === "ko") return { code: "ko", label: "韩语" };
    if (lang === "fr") return { code: "fr", label: "法语" };
    return { code: "en", label: "英语" };
  }

  function SvgIcon(React, name, size, color) {
    var s = size || 15;
    var c = color || "currentColor";
    var common = {
      width: s, height: s, viewBox: "0 0 24 24",
      fill: "none", stroke: c, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round"
    };
    if (name === "refresh") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M21 12a9 9 0 0 1-15.4 6.4L3 16" }),
        React.createElement("path", { d: "M3 12a9 9 0 0 1 15.4-6.4L21 8" }),
        React.createElement("path", { d: "M21 3v5h-5" }),
        React.createElement("path", { d: "M3 21v-5h5" })
      );
    }
    if (name === "speaker") {
      return React.createElement("svg", common,
        React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
        React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" })
      );
    }
    if (name === "history") {
      return React.createElement("svg", common,
        React.createElement("circle", { cx: 12, cy: 12, r: 9 }),
        React.createElement("path", { d: "M12 7v5l3 2" })
      );
    }
    return null;
  }

  function WritingStudioPanel(props) {
    var React = root.React;
    if (!React) return null;

    var words = (props && props.words) || [];
    var progressMap = (props && props.progressMap) || {};
    var activeBook = (props && props.activeBook) || null;
    var activeChar = (props && props.activeChar) || null;
    var onSpeak = props && props.onSpeak;
    var showToast = (props && props.showToast) || function () {};

    var langInfo = detectBookLangLabel(words, activeBook);

    var modeState = React.useState("essay"); // "essay" | "translate"
    var mode = modeState[0];
    var setMode = modeState[1];

    // ---- 作文状态 ----
    var targetPackState = React.useState(function () { return pickTargetWords(words, progressMap, 5); });
    var targetPack = targetPackState[0];
    var setTargetPack = targetPackState[1];

    var essayPromptState = React.useState("请尽量自然地使用上方目标词汇，写一段 3~6 句的" + langInfo.label + "短文。");
    var essayPrompt = essayPromptState[0];
    var setEssayPrompt = essayPromptState[1];

    var essayDraftState = React.useState("");
    var essayDraft = essayDraftState[0];
    var setEssayDraft = essayDraftState[1];

    var essayResultState = React.useState(null);
    var essayResult = essayResultState[0];
    var setEssayResult = essayResultState[1];

    // ---- 翻译状态 ----
    var transTypeState = React.useState("sentence"); // "sentence" | "passage"
    var transType = transTypeState[0];
    var setTransType = transTypeState[1];

    var transDirState = React.useState("toCn"); // "toCn" (外译中) | "toForeign" (中译外)
    var transDir = transDirState[0];
    var setTransDir = transDirState[1];

    var transSourceState = React.useState("");
    var transSource = transSourceState[0];
    var setTransSource = transSourceState[1];

    var transAnswerState = React.useState("");
    var transAnswer = transAnswerState[0];
    var setTransAnswer = transAnswerState[1];

    var transResultState = React.useState(null);
    var transResult = transResultState[0];
    var setTransResult = transResultState[1];

    var busyState = React.useState("");
    var busyText = busyState[0];
    var setBusyText = busyState[1];

    var historyState = React.useState(loadHistory);
    var history = historyState[0];
    var setHistory = historyState[1];

    var showHistState = React.useState(false);
    var showHistory = showHistState[0];
    var setShowHistory = showHistState[1];

    React.useEffect(function () {
      setTargetPack(pickTargetWords(words, progressMap, 5));
      setEssayResult(null);
      setTransResult(null);
    }, [activeBook && activeBook.id]);

    var appendHistory = function (entry) {
      var next = [entry].concat(history).slice(0, MAX_HISTORY);
      setHistory(next);
      saveHistory(next);
    };

    var handleRefreshTargets = function () {
      setTargetPack(pickTargetWords(words, progressMap, 5));
      setEssayResult(null);
    };

    // 名士出作文题
    var handleGenEssayTopic = async function () {
      if (busyText) return;
      var tWords = targetPack.words || [];
      var wList = tWords.map(function (w) { var m = w.meaningCn || w.meaning; return w.word + (m && m !== "（暂未填写释义）" ? "（" + m + "）" : ""); }).join("、");
      setBusyText("正在构思写作题目...");
      try {
        var wb = await readWorldBookText(wList);
        var sys = [
          "你是陪同学员练笔的名士学官，请结合以下目标词汇，出一道简短有趣的" + langInfo.label + "微作文题目（中文题目要求，40~75 字），引导学员自然用上这些词。",
          formatChar6D(activeChar),
          wb ? ("世界书参考：" + wb) : ""
        ].filter(Boolean).join("\n");
        var reply = await callHostLLM([
          { role: "system", content: sys },
          { role: "user", content: "目标词汇：" + (wList || "日常高频词") + "。请直接输出写作题目与场景提示，不要多余寒暄。" }
        ], { temperature: 0.8 });
        var txt = extractTextFromReply(reply);
        if (txt) setEssayPrompt(txt);
      } catch (err) {
        showToast("出题失败：" + (err && err.message ? err.message : "请检查 API 配置"));
      } finally {
        setBusyText("");
      }
    };

    // 提交作文批改
    var handleGradeEssay = async function () {
      if (busyText) return;
      var draft = String(essayDraft || "").trim();
      if (draft.length < 8) {
        showToast("请先写一段至少 8 个字符的作文再提交批改");
        return;
      }
      var tWords = targetPack.words || [];
      var wList = tWords.map(function (w) { var m = w.meaningCn || w.meaning; return w.word + (m && m !== "（暂未填写释义）" ? "(" + m + ")" : ""); }).join(", ");
      setBusyText("名士正在执笔精批...");
      try {
        var userPersona = readActiveUserPersonaText();
        var wb = await readWorldBookText(draft.slice(0, 120));
        var sys = [
          "你正在扮演指定名士为学员批改一篇" + langInfo.label + "作文。请严格保持人设口吻，同时给出专业、精准、可落地的语言批改。",
          formatChar6D(activeChar),
          userPersona ? ("学员身份设定：" + userPersona) : "",
          wb ? ("世界书背景：" + wb) : "",
          "必须严格输出如下 JSON（不要附加任何其他文字）：",
          '{"score":88,"comment":"名士人设口吻总评(40~90字)","wordUsage":["逐词点评目标词用法"],"corrections":[{"original":"原句片段","revised":"修改后","reason":"修改原因"}],"modelEssay":"高分润色范文(' + langInfo.label + ')"}'
        ].filter(Boolean).join("\n");
        var usr = [
          "【写作题目】" + essayPrompt,
          "【要求使用的目标词汇】" + (wList || "无指定"),
          "【学员作文】\n" + draft
        ].join("\n");
        var reply = await callHostLLM([
          { role: "system", content: sys },
          { role: "user", content: usr }
        ], { temperature: 0.55 });
        var rawTxt = extractTextFromReply(reply);
        var parsed = parseJsonLoose(rawTxt) || {
          score: 85,
          comment: rawTxt || "行文通顺，目标词运用得当。",
          wordUsage: [],
          corrections: [],
          modelEssay: ""
        };
        setEssayResult(parsed);
        appendHistory({
          id: "w_" + Date.now(),
          kind: "essay",
          title: "已学词作文（" + (parsed.score || 85) + "分）",
          source: essayPrompt,
          answer: draft,
          result: parsed,
          charName: (activeChar && activeChar.name) || "名士学官",
          createdAt: Date.now()
        });
        showToast("批改完成");
      } catch (err) {
        showToast("批改失败：" + (err && err.message ? err.message : "请稍后再试"));
      } finally {
        setBusyText("");
      }
    };

    // 生成翻译题（单句 / 短文）
    var handleGenTransPrompt = async function () {
      if (busyText) return;
      var pack = pickTargetWords(words, progressMap, transType === "passage" ? 6 : 3);
      var wList = pack.words.map(function (w) { var m = w.meaningCn || w.meaning; return w.word + (m && m !== "（暂未填写释义）" ? "(" + m + ")" : ""); }).join("、");
      setBusyText("正在生成" + (transType === "passage" ? "短文" : "单句") + "翻译题...");
      try {
        var wb = await readWorldBookText(wList);
        var isToCn = transDir === "toCn";
        var sys = [
          "你是" + langInfo.label + "翻译出题官。请结合下方词汇生成一道高质量翻译题。",
          "题型：" + (transType === "passage" ? "连贯短文（3~5 句，约 60~110 词/字）" : "地道单句（1~2 句）") + "。",
          "方向：" + (isToCn ? ("输出一段自然地道的" + langInfo.label + "原文供学员译为中文") : ("输出一段自然优美的中文原文供学员译为" + langInfo.label)) + "。",
          wb ? ("世界书语境参考：" + wb) : "",
          "要求：仅直接输出待翻译的原文，不要输出译文、不要加标题或解释。"
        ].filter(Boolean).join("\n");
        var reply = await callHostLLM([
          { role: "system", content: sys },
          { role: "user", content: "请融入这些词汇（尽量自然）：" + (wList || "日常高频词汇") }
        ], { temperature: 0.8 });
        var txt = extractTextFromReply(reply);
        if (txt) {
          setTransSource(txt);
          setTransAnswer("");
          setTransResult(null);
        }
      } catch (err) {
        // 离线兜底题
        var fallback = transDir === "toCn"
          ? (langInfo.code === "ja"
            ? (transType === "passage" ? "朝の光が静かな庭に差し込んでいます。私は温かいお茶を飲みながら、今日覚えた新しい言葉をノートに書き留めました。" : "静かな午後に、新しい言葉を一つずつ丁寧に覚えています。")
            : (transType === "passage" ? "Morning light spilled across the quiet courtyard as I brewed a pot of tea. Reviewing newly learned words beside the window always brings a calm sense of progress." : "Careful practice every morning turns unfamiliar words into lasting fluency."))
          : (transType === "passage" ? "晨光漫过安静的庭院，我沏了一壶热茶，把今日新学的词句逐一抄在宣纸册页上。日积月累的功夫，终会化作从容自如的表达。" : "每天清晨静心温习片刻，生疏的词句也会渐渐烂熟于心。");
        setTransSource(fallback);
        setTransResult(null);
        showToast("已切换离线练习题");
      } finally {
        setBusyText("");
      }
    };

    // 提交翻译批改
    var handleGradeTrans = async function () {
      if (busyText) return;
      var src = String(transSource || "").trim();
      var ans = String(transAnswer || "").trim();
      if (!src) {
        showToast("请先点击「名士出题」或粘贴待翻译原文");
        return;
      }
      if (!ans) {
        showToast("请输入你的译文后再提交批改");
        return;
      }
      setBusyText("名士正在逐句批改译文...");
      try {
        var userPersona = readActiveUserPersonaText();
        var dirDesc = transDir === "toCn" ? (langInfo.label + "译中文") : ("中文译" + langInfo.label);
        var sys = [
          "你正在扮演指定名士为学员批改一篇" + dirDesc + "（" + (transType === "passage" ? "短文翻译" : "单句翻译") + "）。",
          formatChar6D(activeChar),
          userPersona ? ("学员身份设定：" + userPersona) : "",
          "必须严格输出如下 JSON（不要附加其他文字）：",
          '{"score":86,"comment":"名士口吻总评(40~90字)","highlights":["翻译亮点或准确用词"],"issues":[{"part":"原译片段","better":"建议译法","reason":"简明原因"}],"reference":"完整地道参考译文"}'
        ].filter(Boolean).join("\n");
        var usr = "【待译原文】\n" + src + "\n\n【学员译文】\n" + ans;
        var reply = await callHostLLM([
          { role: "system", content: sys },
          { role: "user", content: usr }
        ], { temperature: 0.5 });
        var rawTxt = extractTextFromReply(reply);
        var parsed = parseJsonLoose(rawTxt) || {
          score: 85,
          comment: rawTxt || "译文达意通顺。",
          highlights: [],
          issues: [],
          reference: ""
        };
        setTransResult(parsed);
        appendHistory({
          id: "t_" + Date.now(),
          kind: "translate",
          title: (transType === "passage" ? "短文翻译" : "单句翻译") + "（" + (parsed.score || 85) + "分）",
          source: src,
          answer: ans,
          result: parsed,
          charName: (activeChar && activeChar.name) || "名士学官",
          createdAt: Date.now()
        });
        showToast("翻译批改完成");
      } catch (err) {
        showToast("批改失败：" + (err && err.message ? err.message : "请稍后再试"));
      } finally {
        setBusyText("");
      }
    };

    var usedCount = 0;
    (targetPack.words || []).forEach(function (w) {
      if (checkWordUsedInText(essayDraft, w)) usedCount++;
    });

    var cardBox = {
      background: "#FFFFFF",
      borderRadius: 16,
      border: "1px solid #EFE1BC",
      padding: 14,
      boxShadow: "0 4px 14px rgba(130, 104, 48, 0.06)"
    };
    var pillBtn = function (active) {
      return {
        padding: "6px 12px",
        borderRadius: 999,
        fontSize: "0.76rem",
        fontWeight: 700,
        cursor: "pointer",
        background: active ? "#0F6D5C" : "#FFFBF0",
        color: active ? "#FFFFFF" : "#6E5A36",
        border: "1px solid " + (active ? "#0F6D5C" : "#E8D7AC")
      };
    };

    return React.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: 12 } },

      // 子模式切换 + 卷宗按钮
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
        React.createElement(
          "div",
          { style: { display: "flex", gap: 6 } },
          React.createElement("button", { type: "button", onClick: function () { setMode("essay"); }, style: pillBtn(mode === "essay") }, "已学词作文"),
          React.createElement("button", { type: "button", onClick: function () { setMode("translate"); }, style: pillBtn(mode === "translate") }, "句子/短文翻译")
        ),
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () { setShowHistory(!showHistory); },
            style: Object.assign({}, pillBtn(showHistory), { display: "inline-flex", alignItems: "center", gap: 4 })
          },
          SvgIcon(React, "history", 13, showHistory ? "#FFF" : "#6E5A36"),
          "卷宗(" + history.length + ")"
        )
      ),

      // 历史批改卷宗
      showHistory && React.createElement(
        "div",
        { style: cardBox },
        React.createElement("div", { style: { fontWeight: 800, fontSize: "0.84rem", color: "#3A2F1B", marginBottom: 8 } }, "近期批改卷宗"),
        history.length === 0
          ? React.createElement("div", { style: { fontSize: "0.76rem", color: "#8C7856", textAlign: "center", padding: "12px 0" } }, "暂无批改记录")
          : React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" } },
              history.map(function (h) {
                return React.createElement(
                  "div",
                  {
                    key: h.id,
                    style: { padding: "8px 10px", borderRadius: 10, background: "#FFFBF0", border: "1px solid #EFE1BC", fontSize: "0.75rem" }
                  },
                  React.createElement(
                    "div",
                    { style: { display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#0F6D5C", marginBottom: 3 } },
                    React.createElement("span", null, h.title),
                    React.createElement("span", { style: { color: "#8C7856", fontWeight: 500 } }, h.charName)
                  ),
                  React.createElement("div", { style: { color: "#4A3A20", lineHeight: 1.45 } }, (h.result && h.result.comment) || "")
                );
              })
            )
      ),

      // ==================== 模式 1：用已学词写作文 ====================
      mode === "essay" && React.createElement(
        "div",
        { style: cardBox },
        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 } },
          React.createElement("div", { style: { fontWeight: 800, fontSize: "0.86rem", color: "#3A2F1B" } },
            (targetPack.fromLearned ? "已学目标词" : "本册精选词") + "（已用 " + usedCount + "/" + (targetPack.words || []).length + "）"
          ),
          React.createElement(
            "div",
            { style: { display: "flex", gap: 6 } },
            React.createElement("button", {
              type: "button",
              onClick: handleRefreshTargets,
              style: { padding: "4px 9px", borderRadius: 999, border: "1px solid #E5D4A8", background: "#FFFBF0", fontSize: "0.72rem", color: "#5C4B2C", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 3 }
            }, SvgIcon(React, "refresh", 12, "#5C4B2C"), "换一批"),
            React.createElement("button", {
              type: "button",
              disabled: !!busyText,
              onClick: handleGenEssayTopic,
              style: { padding: "4px 9px", borderRadius: 999, border: "none", background: "#0F6D5C", fontSize: "0.72rem", color: "#FFF", fontWeight: 700, cursor: "pointer" }
            }, "名士出题")
          )
        ),

        // 目标词胶囊（实时点亮已用词）
        React.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 } },
          (targetPack.words || []).map(function (w) {
            var used = checkWordUsedInText(essayDraft, w);
            var mTxt = w.meaningCn || (w.meaning && w.meaning !== "（暂未填写释义）" ? w.meaning : "");
            return React.createElement(
              "span",
              {
                key: w.id,
                title: mTxt || "",
                style: {
                  padding: "4px 9px",
                  borderRadius: 999,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  background: used ? "#0F6D5C" : "#FFF8E4",
                  color: used ? "#FFFFFF" : "#5C4B2C",
                  border: "1px solid " + (used ? "#0F6D5C" : "#E8D7AC")
                }
              },
              w.word + (mTxt ? " · " + String(mTxt).slice(0, 8) : "")
            );
          })
        ),

        // 题目提示
        React.createElement(
          "div",
          { style: { padding: "8px 10px", borderRadius: 10, background: "#FFFBF0", border: "1px dashed #DFC994", fontSize: "0.76rem", color: "#5C4B2C", lineHeight: 1.5, marginBottom: 10 } },
          essayPrompt
        ),

        // 作文输入区
        React.createElement("textarea", {
          value: essayDraft,
          onChange: function (e) { setEssayDraft(e.target.value); },
          placeholder: "在此写下你的" + langInfo.label + "作文，用到上方目标词会自动点亮...",
          style: {
            width: "100%", boxSizing: "border-box", minHeight: 112, padding: 10,
            borderRadius: 12, border: "1px solid #E5D4A8", background: "#FFFDF8",
            fontSize: "0.84rem", lineHeight: 1.6, color: "#2D2518", outline: "none", resize: "vertical"
          }
        }),

        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "flex-end", marginTop: 10 } },
          React.createElement("button", {
            type: "button",
            disabled: !!busyText,
            onClick: handleGradeEssay,
            style: {
              padding: "8px 18px", borderRadius: 999, border: "none", background: "#0F6D5C", color: "#FFF",
              fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", opacity: busyText ? 0.6 : 1
            }
          }, busyText || ("请" + ((activeChar && activeChar.name) || "名士") + "批改作文"))
        ),

        // 作文批改结果
        essayResult && React.createElement(
          "div",
          { style: { marginTop: 14, paddingTop: 12, borderTop: "1px solid #EFE1BC", display: "flex", flexDirection: "column", gap: 10 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "#EEF8F5", padding: "10px 12px", borderRadius: 12, border: "1px solid #C9E3DB" } },
            React.createElement("div", null,
              React.createElement("div", { style: { fontSize: "0.74rem", color: "#0F6D5C", fontWeight: 700 } }, ((activeChar && activeChar.name) || "名士") + "评语"),
              React.createElement("div", { style: { fontSize: "0.8rem", color: "#24423A", marginTop: 3, lineHeight: 1.5 } }, essayResult.comment || "")
            ),
            React.createElement("div", { style: { fontSize: "1.35rem", fontWeight: 900, color: "#0F6D5C", marginLeft: 10, flexShrink: 0 } }, (essayResult.score || 85) + "分")
          ),

          Array.isArray(essayResult.wordUsage) && essayResult.wordUsage.length > 0 && React.createElement(
            "div",
            { style: { fontSize: "0.76rem", color: "#4A3A20", background: "#FFFBF0", padding: "9px 11px", borderRadius: 10, border: "1px solid #EFE1BC" } },
            React.createElement("div", { style: { fontWeight: 700, marginBottom: 4 } }, "目标词运用核查"),
            essayResult.wordUsage.map(function (item, idx) {
              return React.createElement("div", { key: idx, style: { lineHeight: 1.5 } }, "· " + item);
            })
          ),

          Array.isArray(essayResult.corrections) && essayResult.corrections.length > 0 && React.createElement(
            "div",
            { style: { fontSize: "0.76rem", color: "#4A3A20", background: "#FFF9F6", padding: "9px 11px", borderRadius: 10, border: "1px solid #F0D6CC" } },
            React.createElement("div", { style: { fontWeight: 700, color: "#A24936", marginBottom: 4 } }, "逐句纠错与优化"),
            essayResult.corrections.map(function (c, idx) {
              return React.createElement(
                "div",
                { key: idx, style: { marginBottom: 6, lineHeight: 1.45 } },
                React.createElement("div", { style: { color: "#A24936", textDecoration: "line-through" } }, c.original || ""),
                React.createElement("div", { style: { color: "#0F6D5C", fontWeight: 700 } }, "→ " + (c.revised || "")),
                c.reason && React.createElement("div", { style: { color: "#7B6846", fontSize: "0.72rem" } }, c.reason)
              );
            })
          ),

          essayResult.modelEssay && React.createElement(
            "div",
            { style: { fontSize: "0.78rem", color: "#2D2518", background: "#FFFDF4", padding: "10px 12px", borderRadius: 10, border: "1px solid #E5D4A8" } },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 } },
              React.createElement("span", { style: { fontWeight: 700, color: "#0F6D5C" } }, "高分润色范文"),
              typeof onSpeak === "function" && React.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { onSpeak(essayResult.modelEssay, langInfo.code); },
                  style: { padding: "3px 8px", borderRadius: 999, border: "1px solid #CFE3DC", background: "#EEF8F5", color: "#0F6D5C", fontSize: "0.72rem", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 3 }
                },
                SvgIcon(React, "speaker", 12, "#0F6D5C"),
                "朗读"
              )
            ),
            React.createElement("div", { style: { lineHeight: 1.6, whiteSpace: "pre-wrap" } }, essayResult.modelEssay)
          )
        )
      ),

      // ==================== 模式 2：句子 / 短文翻译 ====================
      mode === "translate" && React.createElement(
        "div",
        { style: cardBox },
        React.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
          React.createElement(
            "div",
            { style: { display: "flex", gap: 5 } },
            React.createElement("button", { type: "button", onClick: function () { setTransType("sentence"); }, style: pillBtn(transType === "sentence") }, "单句精译"),
            React.createElement("button", { type: "button", onClick: function () { setTransType("passage"); }, style: pillBtn(transType === "passage") }, "短文翻译")
          ),
          React.createElement(
            "div",
            { style: { display: "flex", gap: 5 } },
            React.createElement("button", { type: "button", onClick: function () { setTransDir("toCn"); }, style: pillBtn(transDir === "toCn") }, langInfo.label + "→中"),
            React.createElement("button", { type: "button", onClick: function () { setTransDir("toForeign"); }, style: pillBtn(transDir === "toForeign") }, "中→" + langInfo.label)
          )
        ),

        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 } },
          React.createElement("span", { style: { fontSize: "0.76rem", fontWeight: 700, color: "#5C4B2C" } }, "待译原文（可点出题或自行粘贴）"),
          React.createElement("button", {
            type: "button",
            disabled: !!busyText,
            onClick: handleGenTransPrompt,
            style: { padding: "4px 10px", borderRadius: 999, border: "none", background: "#0F6D5C", color: "#FFF", fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }
          }, "名士出题")
        ),

        React.createElement("textarea", {
          value: transSource,
          onChange: function (e) { setTransSource(e.target.value); },
          placeholder: "点击「名士出题」自动结合已学词汇出题，或直接在此粘贴你想练的句子/短文...",
          style: {
            width: "100%", boxSizing: "border-box", minHeight: 74, padding: 10, marginBottom: 10,
            borderRadius: 12, border: "1px solid #E5D4A8", background: "#FFFBF0",
            fontSize: "0.82rem", lineHeight: 1.55, color: "#2D2518", outline: "none", resize: "vertical"
          }
        }),

        React.createElement("div", { style: { fontSize: "0.76rem", fontWeight: 700, color: "#5C4B2C", marginBottom: 6 } }, "你的译文"),
        React.createElement("textarea", {
          value: transAnswer,
          onChange: function (e) { setTransAnswer(e.target.value); },
          placeholder: "在此写下你的译文...",
          style: {
            width: "100%", boxSizing: "border-box", minHeight: 84, padding: 10,
            borderRadius: 12, border: "1px solid #E5D4A8", background: "#FFFFFF",
            fontSize: "0.84rem", lineHeight: 1.55, color: "#2D2518", outline: "none", resize: "vertical"
          }
        }),

        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "flex-end", marginTop: 10 } },
          React.createElement("button", {
            type: "button",
            disabled: !!busyText,
            onClick: handleGradeTrans,
            style: {
              padding: "8px 18px", borderRadius: 999, border: "none", background: "#0F6D5C", color: "#FFF",
              fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", opacity: busyText ? 0.6 : 1
            }
          }, busyText || "提交翻译批改")
        ),

        transResult && React.createElement(
          "div",
          { style: { marginTop: 14, paddingTop: 12, borderTop: "1px solid #EFE1BC", display: "flex", flexDirection: "column", gap: 10 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "#EEF8F5", padding: "10px 12px", borderRadius: 12, border: "1px solid #C9E3DB" } },
            React.createElement("div", null,
              React.createElement("div", { style: { fontSize: "0.74rem", color: "#0F6D5C", fontWeight: 700 } }, ((activeChar && activeChar.name) || "名士") + "批注"),
              React.createElement("div", { style: { fontSize: "0.8rem", color: "#24423A", marginTop: 3, lineHeight: 1.5 } }, transResult.comment || "")
            ),
            React.createElement("div", { style: { fontSize: "1.35rem", fontWeight: 900, color: "#0F6D5C", marginLeft: 10, flexShrink: 0 } }, (transResult.score || 85) + "分")
          ),

          Array.isArray(transResult.issues) && transResult.issues.length > 0 && React.createElement(
            "div",
            { style: { fontSize: "0.76rem", color: "#4A3A20", background: "#FFF9F6", padding: "9px 11px", borderRadius: 10, border: "1px solid #F0D6CC" } },
            React.createElement("div", { style: { fontWeight: 700, color: "#A24936", marginBottom: 4 } }, "译文精修建议"),
            transResult.issues.map(function (it, idx) {
              return React.createElement(
                "div",
                { key: idx, style: { marginBottom: 6, lineHeight: 1.45 } },
                React.createElement("div", { style: { color: "#A24936" } }, it.part || ""),
                React.createElement("div", { style: { color: "#0F6D5C", fontWeight: 700 } }, "→ " + (it.better || "")),
                it.reason && React.createElement("div", { style: { color: "#7B6846", fontSize: "0.72rem" } }, it.reason)
              );
            })
          ),

          transResult.reference && React.createElement(
            "div",
            { style: { fontSize: "0.78rem", color: "#2D2518", background: "#FFFDF4", padding: "10px 12px", borderRadius: 10, border: "1px solid #E5D4A8" } },
            React.createElement("div", { style: { fontWeight: 700, color: "#0F6D5C", marginBottom: 4 } }, "地道参考译文"),
            React.createElement("div", { style: { lineHeight: 1.6, whiteSpace: "pre-wrap" } }, transResult.reference)
          )
        )
      )
    );
  }

  return {
    WritingStudioPanel: WritingStudioPanel,
    pickTargetWords: pickTargetWords,
    checkWordUsedInText: checkWordUsedInText
  };
});

