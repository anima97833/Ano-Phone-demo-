(function (global, factory) {
  var api = factory(global);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ImpressionFormReviewEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  // ===================== 1. 角色六维配置 + 世界书 + 身份配置库 =====================
  function formatCharProfile6D(c, titleLabel) {
    if (!c || typeof c !== "object") return "";
    var p = c.profile && typeof c.profile === "object" ? c.profile : {};
    var name = c.name || p.name || "名士";
    var id = c.id != null ? String(c.id) : "";
    var mbti = c.mbti || p.mbti || "";
    var zodiac = c.zodiac || c.constellation || p.zodiac || p.constellation || "";
    var speechStyle = c.speechStyle || c.languageStyle || p.speechStyle || p.languageStyle || "";
    var personality = c.personality || c.traits || p.personality || p.traits || "";
    var background = c.background || c.bio || c.setting || p.background || p.bio || p.setting || "";

    var lines = ["【" + (titleLabel || "名士自身完整角色配置") + "】"];
    lines.push("- 角色姓名和ID：" + name + (id ? "（ID：" + id + "）" : ""));
    if (mbti) lines.push("- MBTI 性格类型：" + mbti);
    if (zodiac) lines.push("- 星座：" + zodiac);
    if (speechStyle) lines.push("- 语言风格：" + speechStyle);
    if (personality) lines.push("- 性格特点：" + personality);
    if (background) lines.push("- 个人背景：" + String(background).slice(0, 600));
    return lines.join("\n");
  }

  async function readEnabledWorldBook(queryText) {
    var chunks = [];
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext(queryText || "印象填表互评");
        if (typeof wb === "string" && wb.trim()) {
          chunks.push(wb.trim().slice(0, 1800));
        }
      }
    } catch (_) {}

    if (!chunks.length) {
      try {
        if (global.localStorage) {
          var raw = global.localStorage.getItem("worldBooks") || global.localStorage.getItem("milvus_world_books");
          if (raw) {
            var arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              var enabled = arr
                .filter(function (x) { return x && x.enabled !== false && (x.content || x.description); })
                .slice(0, 10)
                .map(function (x) {
                  return "· " + (x.title || x.name || "世界书条目") + "：" + String(x.content || x.description).slice(0, 220);
                });
              if (enabled.length) chunks.push(enabled.join("\n"));
            }
          }
        }
      } catch (_) {}
    }
    return chunks.join("\n").slice(0, 2200);
  }

  function readActiveUserPersona(fallbackPersona) {
    if (fallbackPersona && fallbackPersona.name) return fallbackPersona;
    try {
      if (!global.localStorage) return { name: "我" };
      var list = JSON.parse(global.localStorage.getItem("user_personas") || "[]");
      if (!Array.isArray(list) || !list.length) return { name: "我" };
      var aid = global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id") || "";
      var found = (aid && list.find(function (p) { return p && String(p.id) === String(aid); })) || list[0];
      return found || { name: "我" };
    } catch (_) {
      return { name: "我" };
    }
  }

  function formatUserPersonaBlock(persona) {
    if (!persona || typeof persona !== "object") return "";
    var lines = ["【用户身份配置】", "- 称呼：" + (persona.name || "我")];
    if (persona.identity || persona.background) lines.push("- 身份背景：" + String(persona.identity || persona.background).slice(0, 260));
    if (persona.personality || persona.desc) lines.push("- 性格设定：" + String(persona.personality || persona.desc).slice(0, 260));
    return lines.join("\n");
  }

  async function readRecentPrivateChat(charId, charName, userName) {
    try {
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.get !== "function" || charId == null) return "";
      var key = /^\d+$/.test(String(charId)) ? Number(charId) : String(charId);
      var rec = await global.chatHistoryStore.get(key);
      if (!rec && typeof key === "number") rec = await global.chatHistoryStore.get(String(key));
      var msgs = Array.isArray(rec) ? rec : (rec && Array.isArray(rec.messages) ? rec.messages : []);
      return msgs
        .slice(-16)
        .map(function (m) {
          var who = m && m.sender === "user" ? (userName || "用户") : (charName || "名士");
          var txt = (m && (m.text || m.content)) || "";
          return txt ? (who + "：" + String(txt).replace(/\s+/g, " ").slice(0, 80)) : "";
        })
        .filter(Boolean)
        .join("\n");
    } catch (_) {
      return "";
    }
  }

  // ===================== 2. 兼容回调与 Promise 的 LLM 调用 =====================
  function callHostLLM(messages, cfg) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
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
        var ret = global.sendToLLM(
          messages,
          cfg || { temperature: 0.8 },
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

  function extractReplyText(reply) {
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

  function formatColumnQA(col) {
    if (!col || !Array.isArray(col.answers) || !col.answers.length) return "";
    return col.answers
      .filter(function (item) { return item && String(item.a || "").trim(); })
      .map(function (item, idx) {
        return (idx + 1) + ". " + item.q + " -> " + String(item.a).trim();
      })
      .join("\n");
  }

  // ===================== 3. Prompt 构造器（严格六维人设 + 世界书） =====================
  function buildMutualReviewPrompt(opts) {
    var reviewerChar = opts.reviewerChar;
    var partnerName = opts.partnerName || "对方";
    var partnerType = opts.partnerType || "user"; // "user" | "char"
    var partnerChar = opts.partnerChar || null;
    var userPersona = opts.userPersona || null;
    var worldBookText = opts.worldBookText || "";
    var chatContext = opts.chatContext || "";
    var templateTitle = opts.templateTitle || "印象填表";
    var aboutMeQA = opts.aboutMeQA || "";     // 对方写给“我(reviewerChar)”的印象表
    var myFilledQA = opts.myFilledQA || "";   // “我(reviewerChar)”写给对方的印象表
    var rowNotesText = opts.rowNotesText || ""; // 用户针对具体题目写的逐条批注

    var rName = (reviewerChar && reviewerChar.name) || "名士";
    var sysPrompt = [
      "你现在完全化身传讯名士【" + rName + "】，正在与【" + partnerName + "】一起互相翻看刚刚完成的「" + templateTitle + "」问卷并发表真实互评。",
      "你必须严格依照自身的角色配置（姓名和ID、MBTI性格类型、星座、语言风格、性格特点、个人背景）以及已开启的世界书设定来思考和说话，绝不要 OOC，不要像AI客服，不要使用任何 Emoji。",
      "必须严格输出纯 JSON 对象，不要包裹代码块，直接以 { 开头、} 结尾：",
      '{"syncRate":88,"verdict":"四字默契判词","comment":"你看完对方填表后的活人感总评(45~110字，第一人称口吻，可有惊喜/傲娇/被戳中/反驳吐槽)","notes":[{"q":"原题干","reply":"你针对这一题答案写的朱笔眉批吐槽(12~40字)"}]}'
    ].join("\n");

    var blocks = [];
    blocks.push(formatCharProfile6D(reviewerChar, "你自身完整角色配置（务必严格贴合）"));
    if (partnerType === "user") {
      blocks.push(formatUserPersonaBlock(userPersona));
    } else if (partnerChar) {
      blocks.push(formatCharProfile6D(partnerChar, "与你互评的另一位名士资料"));
    }
    if (worldBookText) {
      blocks.push("【用户在设置-世界书设置中开启的世界书条目（务必参考）】\n" + worldBookText);
    }
    if (chatContext) {
      blocks.push("【传讯近期互动记忆】\n" + chatContext);
    }
    if (aboutMeQA) {
      blocks.push("【" + partnerName + " 写给你的印象表（你此刻正在逐条翻看）】\n" + aboutMeQA);
    }
    if (myFilledQA) {
      blocks.push("【你此前写给 " + partnerName + " 的印象表（供你对比默契度）】\n" + myFilledQA);
    }
    if (rowNotesText) {
      blocks.push("【" + partnerName + " 针对你的回答写下的逐条批注（务必留意并在总评中有所呼应）】\n" + rowNotesText);
    }
    blocks.push("请从对方写给你的题目中，挑选 3~5 条最让你有触动、最精准或最想反驳吐槽的题目写进 notes 数组，并给出你们的默契度 syncRate(60~100)、四字判词 verdict 以及你的真情实感总评 comment。");

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.filter(Boolean).join("\n\n")
    };
  }

  function buildUserCommentReplyPrompt(opts) {
    var reviewerChar = opts.reviewerChar;
    var userPersona = opts.userPersona || { name: "我" };
    var worldBookText = opts.worldBookText || "";
    var chatContext = opts.chatContext || "";
    var templateTitle = opts.templateTitle || "印象填表";
    var aboutUserQA = opts.aboutUserQA || "";
    var userComment = opts.userComment || "";
    var prevComment = opts.prevComment || "";

    var rName = (reviewerChar && reviewerChar.name) || "名士";
    var uName = (userPersona && userPersona.name) || "你";

    var sysPrompt = [
      "你现在完全化身传讯名士【" + rName + "】，刚刚在「" + templateTitle + "」互看互评环节里，看到了【" + uName + "】对你填表的评语/吐槽。",
      "请严格结合你的六维角色配置（姓名和ID、MBTI、星座、语言风格、性格特点、个人背景）与已开启的世界书设定，用极具活人感的第一人称口吻回应对方（30~95字，不要加引号、不要写动作括号、不要使用任何 Emoji）。"
    ].join("\n");

    var blocks = [];
    blocks.push(formatCharProfile6D(reviewerChar, "你自身完整角色配置（务必严格贴合）"));
    blocks.push(formatUserPersonaBlock(userPersona));
    if (worldBookText) {
      blocks.push("【用户在设置-世界书设置中开启的世界书条目（务必参考）】\n" + worldBookText);
    }
    if (chatContext) {
      blocks.push("【传讯近期互动记忆】\n" + chatContext);
    }
    if (aboutUserQA) {
      blocks.push("【你刚才写给 " + uName + " 的印象表】\n" + aboutUserQA);
    }
    if (prevComment) {
      blocks.push("【你刚才发表的互评总评】\n" + prevComment);
    }
    blocks.push("【" + uName + " 刚写下的评语/吐槽】\n" + userComment);
    blocks.push("请直接以【" + rName + "】的口吻回应这句评语或吐槽：");

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.filter(Boolean).join("\n\n")
    };
  }

  async function runSingleCharReview(opts) {
    var reviewerChar = opts.reviewerChar;
    var partnerName = opts.partnerName || "对方";
    var userPersona = readActiveUserPersona(opts.myPersona);
    var wb = await readEnabledWorldBook((opts.templateTitle || "") + " " + ((reviewerChar && reviewerChar.name) || "") + " " + partnerName);
    var chatCtx = opts.partnerType === "user" && reviewerChar
      ? await readRecentPrivateChat(reviewerChar.id, reviewerChar.name, userPersona.name)
      : "";

    var built = buildMutualReviewPrompt({
      reviewerChar: reviewerChar,
      partnerName: partnerName,
      partnerType: opts.partnerType || "user",
      partnerChar: opts.partnerChar || null,
      userPersona: userPersona,
      worldBookText: wb,
      chatContext: chatCtx,
      templateTitle: opts.templateTitle,
      aboutMeQA: opts.aboutMeQA,
      myFilledQA: opts.myFilledQA,
      rowNotesText: opts.rowNotesText || ""
    });

    var raw = await callHostLLM([
      { role: "system", content: built.sysPrompt },
      { role: "user", content: built.userPrompt }
    ], { temperature: 0.82 });

    var txt = extractReplyText(raw);
    var parsed = parseJsonLoose(txt);
    if (!parsed) {
      return {
        reviewerId: reviewerChar ? String(reviewerChar.id) : "",
        reviewerName: (reviewerChar && reviewerChar.name) || "名士",
        syncRate: 86,
        verdict: "心有灵犀",
        comment: txt || "逐条看下来，倒有不少出乎意料又颇合心意之处。",
        notes: [],
        createdAt: Date.now()
      };
    }
    return {
      reviewerId: reviewerChar ? String(reviewerChar.id) : "",
      reviewerName: (reviewerChar && reviewerChar.name) || "名士",
      syncRate: Math.max(50, Math.min(100, parseInt(parsed.syncRate, 10) || 86)),
      verdict: String(parsed.verdict || "心照不宣").trim().slice(0, 10),
      comment: String(parsed.comment || "").trim() || "细读完这张表，倒觉得你比我想象中更懂我几分。",
      notes: Array.isArray(parsed.notes)
        ? parsed.notes
            .filter(function (n) { return n && n.q && n.reply; })
            .slice(0, 6)
            .map(function (n) { return { q: String(n.q).trim(), reply: String(n.reply).trim() }; })
        : [],
      createdAt: Date.now()
    };
  }

  async function runReplyToUserComment(opts) {
    var reviewerChar = opts.reviewerChar;
    var userPersona = readActiveUserPersona(opts.myPersona);
    var wb = await readEnabledWorldBook((opts.templateTitle || "") + " " + ((reviewerChar && reviewerChar.name) || "") + " " + (opts.userComment || ""));
    var chatCtx = reviewerChar
      ? await readRecentPrivateChat(reviewerChar.id, reviewerChar.name, userPersona.name)
      : "";

    var built = buildUserCommentReplyPrompt({
      reviewerChar: reviewerChar,
      userPersona: userPersona,
      worldBookText: wb,
      chatContext: chatCtx,
      templateTitle: opts.templateTitle,
      aboutUserQA: opts.aboutUserQA,
      userComment: opts.userComment,
      prevComment: opts.prevComment
    });

    var raw = await callHostLLM([
      { role: "system", content: built.sysPrompt },
      { role: "user", content: built.userPrompt }
    ], { temperature: 0.85 });

    var txt = extractReplyText(raw).replace(/^["“「『]+|["”」』]+$/g, "").trim();
    return txt || "既被你看穿了，那我也没什么好辩驳的。";
  }

  // ===================== 3.5 逐条批注名士精准回应（六维设定 + 世界书） =====================
  async function runRowAnnotationReply(opts) {
    var reviewerChar = opts.reviewerChar;
    var userPersona = readActiveUserPersona(opts.myPersona);
    var wb = await readEnabledWorldBook((opts.templateTitle || "") + " " + (opts.question || "") + " " + (opts.userNote || ""));
    var chatCtx = reviewerChar
      ? await readRecentPrivateChat(reviewerChar.id, reviewerChar.name, userPersona.name)
      : "";
    var rName = (reviewerChar && reviewerChar.name) || "名士";
    var uName = (userPersona && userPersona.name) || "你";

    var sysPrompt = [
      "你现在完全化身传讯名士【" + rName + "】，在「" + (opts.templateTitle || "印象填表") + "」中看到了【" + uName + "】针对某一道具体题目写下的批注。",
      "请严格结合你的完整六维角色配置（角色姓名和ID、MBTI性格类型、星座、语言风格、性格特点、个人背景）以及用户在设置中开启的世界书条目，用自然有活人感的第一人称口吻回应这条批注（20~75字，不要加引号、不要写动作括号、不要使用任何 Emoji）。"
    ].join("\n");

    var blocks = [
      formatCharProfile6D(reviewerChar, "你自身完整角色配置（务必严格贴合）"),
      formatUserPersonaBlock(userPersona),
      wb ? ("【用户在设置-世界书设置中开启的世界书条目（务必参考）】\n" + wb) : "",
      chatCtx ? ("【传讯近期互动记忆】\n" + chatCtx) : "",
      "【该题题干】" + (opts.question || ""),
      opts.charAnswer ? ("【你当时写给 " + uName + " 的答案】" + opts.charAnswer) : "",
      opts.userAnswer ? ("【" + uName + " 当时写给你的答案】" + opts.userAnswer) : "",
      "【" + uName + " 在这一题留下的批注】" + (opts.userNote || ""),
      "请直接以【" + rName + "】的口吻回应这条逐条批注："
    ].filter(Boolean);

    var raw = await callHostLLM([
      { role: "system", content: sysPrompt },
      { role: "user", content: blocks.join("\n\n") }
    ], { temperature: 0.85 });

    var txt = extractReplyText(raw).replace(/^["“「『]+|["”」』]+$/g, "").trim();
    return txt || "这一条批注我收下了，倒真是你的风格。";
  }

  // ===================== 3.6 兼容历史旧问卷的用户列识别工具 =====================
  function isUserColumn(col, record) {
    if (!col || typeof col !== "object") return false;
    if (col.editable === true) return true;
    if (col.fillerId === "user" || col.isUser === true) return true;
    if (col.fillerId == null && record && (record.mode === "user_char_mutual" || record.mode === "char_user_mutual" || record.mode === "user_to_char")) {
      return true;
    }
    return false;
  }

  function resolveParticipants(record, findCharById, findCharByName) {
    var leftCol = (record && record.leftCol) || null;
    var rightCol = (record && record.rightCol) || null;
    var leftIsUser = isUserColumn(leftCol, record);
    var rightIsUser = isUserColumn(rightCol, record);

    var leftChar = leftCol && !leftIsUser ? (findCharById(leftCol.fillerId) || (findCharByName && findCharByName(leftCol.fillerName))) : null;
    var rightChar = rightCol && !rightIsUser ? (findCharById(rightCol.fillerId) || (findCharByName && findCharByName(rightCol.fillerName))) : null;
    var targetCharFromLeft = leftCol && leftCol.targetId && leftCol.targetId !== "user"
      ? findCharById(leftCol.targetId)
      : (leftCol && leftIsUser && leftCol.targetName && findCharByName ? findCharByName(leftCol.targetName) : null);

    var isDualCharMode = Boolean(leftChar && rightChar && String(leftChar.id) !== String(rightChar.id));
    var primaryChar = rightChar || leftChar || targetCharFromLeft;
    return {
      leftCol: leftCol,
      rightCol: rightCol,
      leftIsUser: leftIsUser,
      rightIsUser: rightIsUser,
      leftChar: leftChar,
      rightChar: rightChar,
      isDualCharMode: isDualCharMode,
      primaryChar: primaryChar
    };
  }

  function formatRowAnnotationsForPrompt(rowAnnotations) {
    if (!rowAnnotations || typeof rowAnnotations !== "object") return "";
    return Object.keys(rowAnnotations)
      .map(function (k) {
        var it = rowAnnotations[k];
        if (!it || !String(it.userNote || "").trim()) return "";
        return "· 题「" + (it.q || ("第" + (Number(k) + 1) + "题")) + "」批注：" + String(it.userNote).trim();
      })
      .filter(Boolean)
      .join("\n");
  }

  // ===================== 4. 纯矢量 SVG 图标 (0 Emoji) =====================
  function SvgIcon(React, name, size, color) {
    var s = size || 14;
    var c = color || "currentColor";
    var common = {
      width: s, height: s, viewBox: "0 0 24 24",
      fill: "none", stroke: c, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round"
    };
    if (name === "eye") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" }),
        React.createElement("circle", { cx: 12, cy: 12, r: 3 })
      );
    }
    if (name === "pen") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M12 20h9" }),
        React.createElement("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" })
      );
    }
    if (name === "send") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M22 2L11 13" }),
        React.createElement("path", { d: "M22 2L15 22l-4-9-9-4 20-7z" })
      );
    }
    return null;
  }

  // ===================== 5. 宣纸朱批风格「互看 · 互评」面板组件 =====================
  function MutualReviewPanel(props) {
    var React = global.React;
    if (!React || !props || !props.record) return null;

    var record = props.record;
    var findCharById = props.findCharById || function () { return null; };
    var findCharByName = props.findCharByName || function () { return null; };
    var myPersona = props.myPersona || null;
    var onSaveReview = props.onSaveReview || function () {};

    var review = record.mutualReview || null;

    var busyState = React.useState("");
    var busyText = busyState[0];
    var setBusyText = busyState[1];

    var userDraftState = React.useState("");
    var userDraft = userDraftState[0];
    var setUserDraft = userDraftState[1];

    // 兼容历史旧问卷（editable: true / 无 fillerId）精准识别用户列与名士列
    var parts = resolveParticipants(record, findCharById, findCharByName);
    var leftCol = parts.leftCol;
    var rightCol = parts.rightCol;
    var leftIsUser = parts.leftIsUser;
    var rightIsUser = parts.rightIsUser;
    var leftChar = parts.leftChar;
    var rightChar = parts.rightChar;
    var isDualCharMode = parts.isDualCharMode;
    var primaryChar = parts.primaryChar;

    var handleRunMutualReview = async function () {
      if (busyText) return;
      if (isDualCharMode) {
        setBusyText("正在邀请 " + leftChar.name + " 与 " + rightChar.name + " 互看互评...");
        try {
          var qaLeft = formatColumnQA(leftCol);   // leftChar 填 rightChar
          var qaRight = formatColumnQA(rightCol); // rightChar 填 leftChar
          var revA = await runSingleCharReview({
            reviewerChar: leftChar,
            partnerName: rightChar.name,
            partnerType: "char",
            partnerChar: rightChar,
            myPersona: myPersona,
            templateTitle: record.templateTitle,
            aboutMeQA: qaRight,
            myFilledQA: qaLeft
          });
          setBusyText("正在等待 " + rightChar.name + " 写下回应互评...");
          var revB = await runSingleCharReview({
            reviewerChar: rightChar,
            partnerName: leftChar.name,
            partnerType: "char",
            partnerChar: leftChar,
            myPersona: myPersona,
            templateTitle: record.templateTitle,
            aboutMeQA: qaLeft,
            myFilledQA: qaRight
          });
          var nextReview = {
            mode: "dual_char",
            syncRate: Math.round(((revA.syncRate || 86) + (revB.syncRate || 86)) / 2),
            verdict: revA.verdict || "棋逢对手",
            reviews: [revA, revB],
            userThread: (review && review.userThread) || [],
            updatedAt: Date.now()
          };
          onSaveReview(nextReview);
        } catch (err) {
          global.alert && global.alert("互评生成失败：" + (err && err.message ? err.message : "请重试"));
        } finally {
          setBusyText("");
        }
        return;
      }

      if (!primaryChar) {
        global.alert && global.alert("未找到可参与互评的传讯名士");
        return;
      }

      var aboutCharQA = leftIsUser ? formatColumnQA(leftCol) : (rightIsUser ? formatColumnQA(rightCol) : "");
      var charFilledUserQA = rightCol && !rightIsUser ? formatColumnQA(rightCol) : (leftCol && !leftIsUser ? formatColumnQA(leftCol) : "");
      var rowNotesText = formatRowAnnotationsForPrompt(record.rowAnnotations);
      if (!aboutCharQA && !charFilledUserQA && !rowNotesText) {
        global.alert && global.alert("请先完成至少一侧的问卷填写，再开启互看互评");
        return;
      }

      setBusyText("正在请 " + primaryChar.name + " 逐条翻看问卷并写朱笔眉批...");
      try {
        var userP = readActiveUserPersona(myPersona);
        var rev = await runSingleCharReview({
          reviewerChar: primaryChar,
          partnerName: userP.name || "你",
          partnerType: "user",
          myPersona: userP,
          templateTitle: record.templateTitle,
          aboutMeQA: aboutCharQA || "（对方尚未填写，请先就你写给对方的表格发表一段感言）",
          myFilledQA: charFilledUserQA,
          rowNotesText: rowNotesText
        });
        var nextRev = {
          mode: "user_char",
          syncRate: rev.syncRate,
          verdict: rev.verdict,
          reviews: [rev],
          userThread: (review && review.userThread) || [],
          updatedAt: Date.now()
        };
        onSaveReview(nextRev);
      } catch (err) {
        global.alert && global.alert("互评生成失败：" + (err && err.message ? err.message : "请重试"));
      } finally {
        setBusyText("");
      }
    };

    var handleSendUserComment = async function (askReply) {
      var txt = String(userDraft || "").trim();
      if (!txt || busyText) return;
      var userP = readActiveUserPersona(myPersona);
      var prevThread = (review && Array.isArray(review.userThread)) ? review.userThread.slice() : [];
      prevThread.push({
        id: "u_" + Date.now(),
        sender: "user",
        name: userP.name || "我",
        text: txt,
        createdAt: Date.now()
      });
      setUserDraft("");

      var baseReview = Object.assign(
        { mode: isDualCharMode ? "dual_char" : "user_char", syncRate: 86, verdict: "心照不宣", reviews: [] },
        review || {},
        { userThread: prevThread, updatedAt: Date.now() }
      );
      onSaveReview(baseReview);

      if (askReply && primaryChar) {
        setBusyText("正在等 " + primaryChar.name + " 回应你的评语...");
        try {
          var charFilledQA = rightCol && !rightIsUser ? formatColumnQA(rightCol) : (leftCol && !leftIsUser ? formatColumnQA(leftCol) : "");
          var prevComment = baseReview.reviews && baseReview.reviews[0] ? baseReview.reviews[0].comment : "";
          var replyTxt = await runReplyToUserComment({
            reviewerChar: primaryChar,
            myPersona: userP,
            templateTitle: record.templateTitle,
            aboutUserQA: charFilledQA,
            userComment: txt,
            prevComment: prevComment
          });
          var nextThread = prevThread.concat([{
            id: "c_" + Date.now(),
            sender: "char",
            name: primaryChar.name,
            text: replyTxt,
            createdAt: Date.now()
          }]);
          onSaveReview(Object.assign({}, baseReview, { userThread: nextThread, updatedAt: Date.now() }));
        } catch (err) {
          global.alert && global.alert("回应失败：" + (err && err.message ? err.message : "请重试"));
        } finally {
          setBusyText("");
        }
      }
    };

    var reviewsList = (review && Array.isArray(review.reviews)) ? review.reviews : [];
    var userThread = (review && Array.isArray(review.userThread)) ? review.userThread : [];

    return React.createElement(
      "div",
      {
        style: {
          marginTop: "16px",
          padding: "16px 14px",
          borderRadius: "16px",
          background: "#FAF7F1",
          border: "1.5px solid #D8CEBC",
          boxShadow: "0 4px 16px rgba(62, 52, 36, 0.06)"
        }
      },
      // 标题栏 + 一键互评按钮
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "12px" } },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "7px" } },
          SvgIcon(React, "eye", 16, "#8C3D2E"),
          React.createElement("span", { style: { fontSize: "14px", fontWeight: "bold", color: "#2C2822" } }, "互看 · 互评"),
          review && review.syncRate && React.createElement(
            "span",
            {
              style: {
                fontSize: "11px", fontWeight: "bold", padding: "2px 8px", borderRadius: "999px",
                background: "#F4E5DF", color: "#8C3D2E", border: "1px solid #DFBFB4"
              }
            },
            "默契 " + review.syncRate + "% · " + (review.verdict || "心有灵犀")
          )
        ),
        React.createElement(
          "button",
          {
            type: "button",
            disabled: Boolean(busyText),
            onClick: handleRunMutualReview,
            style: {
              display: "inline-flex", alignItems: "center", gap: "5px",
              padding: "6px 13px", borderRadius: "999px", border: "none",
              background: "#8C3D2E", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold",
              cursor: busyText ? "not-allowed" : "pointer", opacity: busyText ? 0.6 : 1
            }
          },
          SvgIcon(React, "pen", 12, "#FFFFFF"),
          busyText
            ? "阅卷中..."
            : (reviewsList.length ? "重新阅卷互评" : (isDualCharMode ? "请两位名士互看互评" : ("请 " + ((primaryChar && primaryChar.name) || "名士") + " 阅卷互评")))
        )
      ),

      busyText && React.createElement(
        "div",
        { style: { fontSize: "12px", color: "#7B6846", padding: "8px 10px", borderRadius: "10px", background: "#EFE8D8", marginBottom: "10px" } },
        busyText
      ),

      // 名士互评总评与逐题朱笔眉批
      reviewsList.length === 0 && !busyText && React.createElement(
        "div",
        { style: { fontSize: "12px", color: "#8C8376", lineHeight: 1.6, padding: "6px 2px 10px" } },
        "填完表格后点击上方按钮，名士将结合自身六维设定与已开启的世界书逐条翻看你们的答案，写下真实总评与逐题朱笔眉批。"
      ),

      reviewsList.map(function (rv, idx) {
        return React.createElement(
          "div",
          {
            key: idx,
            style: {
              padding: "12px", borderRadius: "12px", background: "#FFFFFF",
              border: "1px solid #E5DCCB", marginBottom: "10px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } },
            React.createElement("span", { style: { fontSize: "13px", fontWeight: "bold", color: "#8C3D2E" } }, rv.reviewerName + " 的阅卷总评"),
            React.createElement("span", { style: { fontSize: "11px", color: "#8C8376" } }, rv.verdict || "")
          ),
          React.createElement(
            "div",
            { style: { fontSize: "13px", lineHeight: 1.65, color: "#342F28", marginBottom: rv.notes && rv.notes.length ? "10px" : "0" } },
            rv.comment
          ),
          Array.isArray(rv.notes) && rv.notes.length > 0 && React.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "6px", paddingTop: "8px", borderTop: "1px dashed #E5DCCB" } },
            React.createElement("div", { style: { fontSize: "11.5px", fontWeight: "bold", color: "#7D6A4E" } }, "逐题朱笔眉批"),
            rv.notes.map(function (nt, ni) {
              return React.createElement(
                "div",
                { key: ni, style: { padding: "7px 9px", borderRadius: "8px", background: "#FDF7F4", borderLeft: "3px solid #B2523E" } },
                React.createElement("div", { style: { fontSize: "11.5px", color: "#7D6A4E", marginBottom: "2px" } }, "题：" + nt.q),
                React.createElement("div", { style: { fontSize: "12.5px", color: "#52251B", lineHeight: 1.5 } }, nt.reply)
              );
            })
          )
        );
      }),

      // 用户写评语 / 吐槽 + 名士回嘴区
      !isDualCharMode && primaryChar && React.createElement(
        "div",
        { style: { marginTop: "8px", paddingTop: "10px", borderTop: "1px dashed #D8CEBC" } },
        React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#5A4E3C", marginBottom: "6px" } }, "我来点评 / 吐槽 " + primaryChar.name + " 填的表"),
        userThread.length > 0 && React.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "6px", marginBottom: "8px" } },
          userThread.map(function (msg) {
            var isMe = msg.sender === "user";
            return React.createElement(
              "div",
              {
                key: msg.id,
                style: {
                  alignSelf: isMe ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  padding: "7px 10px",
                  borderRadius: "10px",
                  background: isMe ? "#2A2927" : "#FFFFFF",
                  color: isMe ? "#FFFFFF" : "#342F28",
                  border: isMe ? "none" : "1px solid #E5DCCB",
                  fontSize: "12.5px",
                  lineHeight: 1.5
                }
              },
              React.createElement("div", { style: { fontSize: "10.5px", opacity: 0.72, marginBottom: "2px" } }, msg.name),
              msg.text
            );
          })
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "6px", alignItems: "center" } },
          React.createElement("input", {
            type: "text",
            value: userDraft,
            onChange: function (e) { setUserDraft(e.target.value); },
            onKeyDown: function (e) { if (e.key === "Enter") handleSendUserComment(true); },
            placeholder: "写句吐槽或评语（如：你竟然记得这个！）...",
            style: {
              flex: 1, minWidth: 0, padding: "7px 10px", borderRadius: "10px",
              border: "1px solid #D5C9B4", background: "#FFFFFF", fontSize: "12.5px", color: "#2C2822", outline: "none"
            }
          }),
          React.createElement(
            "button",
            {
              type: "button",
              disabled: Boolean(busyText) || !userDraft.trim(),
              onClick: function () { handleSendUserComment(true); },
              style: {
                display: "inline-flex", alignItems: "center", gap: "4px",
                padding: "7px 12px", borderRadius: "10px", border: "none",
                background: "#5A7D6C", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold",
                cursor: "pointer", whiteSpace: "nowrap", opacity: Boolean(busyText) || !userDraft.trim() ? 0.5 : 1
              }
            },
            SvgIcon(React, "send", 12, "#FFFFFF"),
            "发并等回应"
          )
        )
      )
    );
  }

  // ===================== 6. 仿 Word 行内逐条批注气泡组件 (0 Emoji) =====================
  function RowAnnotationBar(props) {
    var React = global.React;
    if (!React || !props || !props.record) return null;

    var record = props.record;
    var rowIdx = props.rowIdx;
    var question = props.question || "";
    var leftAnswer = props.leftAnswer || "";
    var rightAnswer = props.rightAnswer || "";
    var findCharById = props.findCharById || function () { return null; };
    var findCharByName = props.findCharByName || function () { return null; };
    var myPersona = props.myPersona || null;
    var onSaveRowAnnotation = props.onSaveRowAnnotation || function () {};

    var annMap = record.rowAnnotations || {};
    var existing = annMap[String(rowIdx)] || null;
    var hasNote = Boolean(existing && String(existing.userNote || "").trim());

    var openState = React.useState(false);
    var isEditing = openState[0];
    var setIsEditing = openState[1];

    var draftState = React.useState(hasNote ? existing.userNote : "");
    var draft = draftState[0];
    var setDraft = draftState[1];

    var busyState = React.useState(false);
    var isBusy = busyState[0];
    var setIsBusy = busyState[1];

    React.useEffect(function () {
      setDraft(existing && existing.userNote ? existing.userNote : "");
    }, [record.id, rowIdx, existing && existing.userNote]);

    var parts = resolveParticipants(record, findCharById, findCharByName);
    var targetChar = parts.primaryChar;
    var charAnswer = parts.rightCol && !parts.rightIsUser ? rightAnswer : (!parts.leftIsUser ? leftAnswer : "");
    var userAnswer = parts.leftIsUser ? leftAnswer : (parts.rightIsUser ? rightAnswer : "");

    var handleSave = async function (askCharReply) {
      var clean = String(draft || "").trim();
      if (!clean) {
        onSaveRowAnnotation(rowIdx, null);
        setIsEditing(false);
        return;
      }
      var nextObj = {
        q: question,
        userNote: clean,
        charReply: (existing && existing.charReply) || "",
        charName: (targetChar && targetChar.name) || "",
        updatedAt: Date.now()
      };
      onSaveRowAnnotation(rowIdx, nextObj);
      setIsEditing(false);

      if (askCharReply && targetChar && !isBusy) {
        setIsBusy(true);
        try {
          var replyTxt = await runRowAnnotationReply({
            reviewerChar: targetChar,
            myPersona: myPersona,
            templateTitle: record.templateTitle,
            question: question,
            charAnswer: charAnswer,
            userAnswer: userAnswer,
            userNote: clean
          });
          onSaveRowAnnotation(rowIdx, Object.assign({}, nextObj, {
            charReply: replyTxt,
            updatedAt: Date.now()
          }));
        } catch (err) {
          global.alert && global.alert("回应失败：" + (err && err.message ? err.message : "请重试"));
        } finally {
          setIsBusy(false);
        }
      }
    };

    return React.createElement(
      "div",
      {
        style: {
          gridColumn: "1 / -1",
          background: hasNote || isEditing ? "#FCF8F2" : "#F6F2EA",
          borderTop: "1px dashed #E5DCCA",
          padding: "5px 10px 7px"
        }
      },
      // 紧凑操作条（仿 Word 批注锚点）
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () { setIsEditing(!isEditing); },
            style: {
              display: "inline-flex", alignItems: "center", gap: "4px",
              padding: "2px 8px", borderRadius: "999px",
              border: "1px solid " + (hasNote ? "#D9B2A6" : "#DFD6C6"),
              background: hasNote ? "#F9ECE7" : "#FFFFFF",
              color: hasNote ? "#8C3D2E" : "#7D7466",
              fontSize: "11px", fontWeight: hasNote ? "bold" : "normal", cursor: "pointer"
            }
          },
          SvgIcon(React, "pen", 11, hasNote ? "#8C3D2E" : "#7D7466"),
          isEditing ? "收起批注" : (hasNote ? "修改此条批注" : "批注此条")
        ),
        isBusy && React.createElement("span", { style: { fontSize: "11px", color: "#8C3D2E" } }, ((targetChar && targetChar.name) || "名士") + " 正在回应这条批注...")
      ),

      // 已有批注展示气泡（仿 Word 侧栏批注卡）
      hasNote && !isEditing && React.createElement(
        "div",
        {
          style: {
            marginTop: "6px", padding: "7px 10px", borderRadius: "8px",
            background: "#FFFFFF", border: "1px solid #E5D6C8", borderLeft: "3px solid #B2523E",
            fontSize: "12px", lineHeight: 1.55, color: "#3A2F26"
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" } },
          React.createElement("span", { style: { fontWeight: "bold", color: "#8C3D2E", fontSize: "11px" } }, "我的批注"),
          targetChar && !existing.charReply && !isBusy && React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { handleSave(true); },
              style: {
                padding: "1px 7px", borderRadius: "999px", border: "1px solid #C5D7CE",
                background: "#F0F7F4", color: "#3F6A57", fontSize: "10.5px", fontWeight: "bold", cursor: "pointer"
              }
            },
            "请 " + targetChar.name + " 回应"
          )
        ),
        React.createElement("div", { style: { marginTop: "2px", wordBreak: "break-word" } }, existing.userNote),
        existing.charReply && React.createElement(
          "div",
          {
            style: {
              marginTop: "6px", paddingTop: "5px", borderTop: "1px dashed #EADFD2",
              color: "#4E4337", fontSize: "11.5px"
            }
          },
          React.createElement("span", { style: { fontWeight: "bold", color: "#5A7D6C" } }, (existing.charName || (targetChar && targetChar.name) || "名士") + " 回应："),
          existing.charReply
        )
      ),

      // 批注编辑输入框
      isEditing && React.createElement(
        "div",
        { style: { marginTop: "6px", display: "flex", flexDirection: "column", gap: "6px" } },
        React.createElement("textarea", {
          value: draft,
          onChange: function (e) { setDraft(e.target.value); },
          placeholder: "写下你对这一题答案的批注或吐槽...",
          style: {
            width: "100%", boxSizing: "border-box", minHeight: "48px", padding: "6px 8px",
            borderRadius: "8px", border: "1px solid #D8C7B4", background: "#FFFFFF",
            fontSize: "12px", lineHeight: 1.5, color: "#2C2822", outline: "none", resize: "vertical", fontFamily: "inherit"
          }
        }),
        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "flex-end", gap: "6px", flexWrap: "wrap" } },
          hasNote && React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setDraft(""); onSaveRowAnnotation(rowIdx, null); setIsEditing(false); },
              style: {
                padding: "4px 9px", borderRadius: "999px", border: "1px solid #E3C7BF",
                background: "#FFF6F4", color: "#A24936", fontSize: "11px", cursor: "pointer"
              }
            },
            "删除"
          ),
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { handleSave(false); },
              style: {
                padding: "4px 10px", borderRadius: "999px", border: "1px solid #CFC3AE",
                background: "#FFFFFF", color: "#5C4E38", fontSize: "11px", fontWeight: "bold", cursor: "pointer"
              }
            },
            "保存批注"
          ),
          targetChar && React.createElement(
            "button",
            {
              type: "button",
              disabled: isBusy || !draft.trim(),
              onClick: function () { handleSave(true); },
              style: {
                padding: "4px 10px", borderRadius: "999px", border: "none",
                background: "#5A7D6C", color: "#FFFFFF", fontSize: "11px", fontWeight: "bold",
                cursor: "pointer", opacity: isBusy || !draft.trim() ? 0.5 : 1
              }
            },
            "保存并请 " + targetChar.name + " 回应"
          )
        )
      )
    );
  }

  return {
    formatCharProfile6D: formatCharProfile6D,
    isUserColumn: isUserColumn,
    resolveParticipants: resolveParticipants,
    buildMutualReviewPrompt: buildMutualReviewPrompt,
    buildUserCommentReplyPrompt: buildUserCommentReplyPrompt,
    runSingleCharReview: runSingleCharReview,
    runReplyToUserComment: runReplyToUserComment,
    runRowAnnotationReply: runRowAnnotationReply,
    MutualReviewPanel: MutualReviewPanel,
    RowAnnotationBar: RowAnnotationBar
  };
});

