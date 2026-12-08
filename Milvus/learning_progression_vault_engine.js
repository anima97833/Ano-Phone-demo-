(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var CLAIM_LOG_KEY = "learning_reward_claim_log";
  var VAULT_KEY = "farm_coins";
  var DEFAULT_VAULT_BALANCE = 500;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function getTodayKey() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  function readVaultBalance() {
    try {
      if (typeof localStorage === "undefined") return DEFAULT_VAULT_BALANCE;
      var raw = localStorage.getItem(VAULT_KEY);
      if (raw == null || raw === "") return DEFAULT_VAULT_BALANCE;
      var num = Number(raw);
      return isFinite(num) ? Math.round(num) : DEFAULT_VAULT_BALANCE;
    } catch (e) {
      return DEFAULT_VAULT_BALANCE;
    }
  }

  function readClaimLog() {
    try {
      if (typeof localStorage === "undefined") return {};
      var raw = localStorage.getItem(CLAIM_LOG_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeClaimLog(log) {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(CLAIM_LOG_KEY, JSON.stringify(log || {}));
    } catch (e) {}
  }

  function creditVaultWithLedger(amount, sourceDesc) {
    var delta = Math.max(0, Math.round(Number(amount) || 0));
    var current = readVaultBalance();
    if (delta <= 0) {
      return { credited: 0, nextBalance: current };
    }
    var nextBalance = current + delta;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(VAULT_KEY, String(nextBalance));
      }
    } catch (e) {}

    if (typeof global.addTransactionRecord === "function") {
      try {
        global.addTransactionRecord("income", delta, sourceDesc || "学习档案 · 研习通关赏金");
      } catch (e) {}
    } else {
      try {
        if (typeof localStorage !== "undefined") {
          var records = JSON.parse(localStorage.getItem("wallet_transactions") || "[]");
          if (!Array.isArray(records)) records = [];
          records.unshift({
            id: Date.now(),
            type: "income",
            amount: delta,
            source: sourceDesc || "学习档案 · 研习通关赏金",
            date: new Date().toLocaleString()
          });
          localStorage.setItem("wallet_transactions", JSON.stringify(records));
        }
        if (typeof global.dispatchEvent === "function" && typeof Event === "function") {
          global.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
      } catch (e) {}
    }

    return { credited: delta, nextBalance: nextBalance };
  }

  function computeLevelReward(opts) {
    var o = opts || {};
    var diff = safeStr(o.courseLevel);
    var base = diff === "困难" ? 80 : (diff === "简单" ? 30 : 50);
    var lvl = Math.max(1, Number(o.levelNum) || 1);
    var levelPct = 100 + 15 * Math.min(lvl - 1, 10);
    var cardCount = Number(o.cardCount) || 14;
    var cardFactor = Math.max(0.8, Math.min(1.3, cardCount / 14));
    var firstReward = Math.round((base * levelPct * cardFactor) / 100 + 1e-9);

    if (o.isFirstClear) {
      return {
        reward: firstReward,
        firstReward: firstReward,
        mode: "first"
      };
    }
    if (!o.alreadyReviewedToday) {
      var reviewReward = Math.max(5, Math.round(firstReward * 0.2));
      return {
        reward: reviewReward,
        firstReward: firstReward,
        mode: "review"
      };
    }
    return {
      reward: 0,
      firstReward: firstReward,
      mode: "claimed_today"
    };
  }

  function isLevelCleared(course, levelNum) {
    if (!course) return false;
    var n = Math.max(1, Number(levelNum) || 1);
    if (Array.isArray(course.completedLevels) && course.completedLevels.indexOf(n) !== -1) {
      return true;
    }
    var unlocked = Number(course.unlockedLevel) || 1;
    return n < unlocked;
  }

  function getCompletedCount(course) {
    if (!course || !Array.isArray(course.levels) || !course.levels.length) return 0;
    var count = 0;
    for (var i = 0; i < course.levels.length; i++) {
      var lvlNo = (course.levels[i] && course.levels[i].level) || (i + 1);
      if (isLevelCleared(course, lvlNo)) count += 1;
    }
    return count;
  }

  function dispatchRewardToast(detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("learningVaultRewardToast", { detail: detail }));
      }
    } catch (e) {}
  }

  function settleLevelClearAndReward(opts) {
    var o = opts || {};
    var course = o.course;
    var levelIndex = Number(o.levelIndex);
    if (!course || !Array.isArray(course.levels) || isNaN(levelIndex) || !course.levels[levelIndex]) {
      return null;
    }

    var lvlObj = course.levels[levelIndex];
    var lvlNo = Number(lvlObj.level) || (levelIndex + 1);
    var cardCount = Array.isArray(lvlObj.flashcards) ? lvlObj.flashcards.length : 14;
    var courseName = safeStr(course.content).slice(0, 26) || "研习课程";

    var claimLog = readClaimLog();
    var claimKey = String(course.id || "course") + "::" + String(lvlNo);
    var rec = claimLog[claimKey] || {};
    var today = getTodayKey();

    var alreadyCleared = isLevelCleared(course, lvlNo) || Boolean(rec.firstClaimed);
    var alreadyReviewedToday = rec.lastReviewDate === today;

    var calc = computeLevelReward({
      courseLevel: course.level || "一般",
      levelNum: lvlNo,
      cardCount: cardCount,
      isFirstClear: !alreadyCleared,
      alreadyReviewedToday: alreadyReviewedToday
    });

    var ledgerDesc = calc.mode === "first"
      ? "学习档案 · 通关《" + courseName + "》第" + lvlNo + "关赏金"
      : "学习档案 · 温习《" + courseName + "》第" + lvlNo + "关津贴";

    var creditRes = calc.reward > 0
      ? creditVaultWithLedger(calc.reward, ledgerDesc)
      : { credited: 0, nextBalance: readVaultBalance() };

    if (calc.mode === "first") {
      claimLog[claimKey] = {
        firstClaimed: true,
        firstDate: today,
        lastReviewDate: today,
        amount: calc.reward
      };
      writeClaimLog(claimLog);
    } else if (calc.mode === "review" && calc.reward > 0) {
      claimLog[claimKey] = Object.assign({}, rec, {
        firstClaimed: true,
        lastReviewDate: today
      });
      writeClaimLog(claimLog);
    }

    var prevCompleted = Array.isArray(course.completedLevels) ? course.completedLevels.slice() : [];
    // Preserve legacy cleared levels (< unlockedLevel) when upgrading
    var curUnlocked = Number(course.unlockedLevel) || 1;
    for (var k = 1; k < curUnlocked; k++) {
      if (prevCompleted.indexOf(k) === -1) prevCompleted.push(k);
    }
    if (prevCompleted.indexOf(lvlNo) === -1) prevCompleted.push(lvlNo);
    prevCompleted.sort(function (a, b) { return a - b; });

    var nextUnlocked = Math.max(curUnlocked, lvlNo + 1);
    var prevRewards = course.levelRewards && typeof course.levelRewards === "object"
      ? Object.assign({}, course.levelRewards)
      : {};
    if (calc.mode === "first" && calc.reward > 0) {
      prevRewards[String(lvlNo)] = calc.reward;
    }

    var toastText = calc.mode === "first"
      ? "第 " + lvlNo + " 关通关成功 · 金库 +" + calc.reward + " 金（已记入收支明细）"
      : (calc.mode === "review"
        ? "温故知新 · 第 " + lvlNo + " 关温习津贴 +" + calc.reward + " 金"
        : "第 " + lvlNo + " 关温习完成（今日该关津贴已领）");

    dispatchRewardToast({
      levelNum: lvlNo,
      reward: creditRes.credited,
      mode: calc.mode,
      nextBalance: creditRes.nextBalance,
      toastText: toastText
    });

    return {
      courseUpdates: {
        unlockedLevel: nextUnlocked,
        completedLevels: prevCompleted,
        levelRewards: prevRewards
      },
      reward: creditRes.credited,
      mode: calc.mode,
      nextBalance: creditRes.nextBalance,
      toastText: toastText
    };
  }

  function deleteCourseSafely(courses, activeCourseId, targetId) {
    var list = Array.isArray(courses) ? courses : [];
    var nextCourses = list.filter(function (c) {
      return c && c.id !== targetId;
    });
    var nextActiveId = activeCourseId === targetId
      ? (nextCourses.length > 0 ? nextCourses[0].id : null)
      : activeCourseId;
    return {
      nextCourses: nextCourses,
      nextActiveCourseId: nextActiveId
    };
  }

  function renderCoinSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 14,
        height: 14,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "#B88435",
        strokeWidth: 1.9,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("circle", { cx: 12, cy: 12, r: 9 }),
      R.createElement("rect", { x: 9.2, y: 9.2, width: 5.6, height: 5.6, rx: 0.6 })
    );
  }

  function renderPunchSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 13,
        height: 13,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "#C86D4A",
        strokeWidth: 1.9,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("rect", { x: 4, y: 5, width: 16, height: 15, rx: 2.5 }),
      R.createElement("path", { d: "M8 3v4M16 3v4M4 10h16" }),
      R.createElement("path", { d: "M9 15l2 2 4-4" })
    );
  }

  function renderSealCheckSvg(R, size, color) {
    var s = size || 13;
    return R.createElement(
      "svg",
      {
        width: s,
        height: s,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "#5A7D62",
        strokeWidth: 2.1,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("circle", { cx: 12, cy: 12, r: 9 }),
      R.createElement("path", { d: "M8.2 12.3l2.6 2.6 5.2-5.4" })
    );
  }

  function renderTrashSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 14,
        height: 14,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.85,
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      R.createElement("path", { d: "M4 7h16" }),
      R.createElement("path", { d: "M10 11v6M14 11v6" }),
      R.createElement("path", { d: "M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" }),
      R.createElement("path", { d: "M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" })
    );
  }

  function LearningVaultHeaderBar(props) {
    var R = global.React;
    if (!R) return null;
    var course = props && props.course ? props.course : null;
    var punchCount = props && typeof props.punchCount === "number" ? props.punchCount : 0;

    var balState = R.useState(readVaultBalance);
    var balance = balState[0];
    var setBalance = balState[1];

    var deltaState = R.useState(0);
    var rewardDelta = deltaState[0];
    var setRewardDelta = deltaState[1];

    var toastState = R.useState("");
    var toastMsg = toastState[0];
    var setToastMsg = toastState[1];

    R.useEffect(function () {
      var timer = null;
      var syncBal = function () {
        setBalance(readVaultBalance());
      };
      var onReward = function (ev) {
        var d = ev && ev.detail;
        if (!d) return;
        setBalance(typeof d.nextBalance === "number" ? d.nextBalance : readVaultBalance());
        if (d.reward > 0) setRewardDelta(d.reward);
        if (d.toastText) setToastMsg(d.toastText);
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          setRewardDelta(0);
          setToastMsg("");
        }, 3800);
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("walletTransactionsUpdated", syncBal);
        global.addEventListener("storage", syncBal);
        global.addEventListener("learningVaultRewardToast", onReward);
      }
      return function () {
        if (timer) clearTimeout(timer);
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("walletTransactionsUpdated", syncBal);
          global.removeEventListener("storage", syncBal);
          global.removeEventListener("learningVaultRewardToast", onReward);
        }
      };
    }, []);

    var totalLvls = course && Array.isArray(course.levels) ? course.levels.length : 0;
    var clearedLvls = getCompletedCount(course);

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      padding: "3px 8px",
      borderRadius: "999px",
      backgroundColor: "rgba(94, 103, 86, 0.08)",
      border: "1px solid rgba(94, 103, 86, 0.14)",
      fontSize: "12px",
      fontWeight: 700,
      color: "#525B4B",
      fontVariantNumeric: "tabular-nums",
      lineHeight: 1.2,
      flexShrink: 0
    };

    return R.createElement(
      "div",
      { style: { display: "flex", alignItems: "center", gap: "6px", position: "relative", flexShrink: 0 } },
      R.createElement(
        "div",
        {
          title: "已同步「隐私与安全 · 我的金库」余额",
          style: Object.assign({}, pillStyle, {
            backgroundColor: "rgba(218, 165, 82, 0.14)",
            border: "1px solid rgba(184, 132, 53, 0.28)",
            color: "#7C5821",
            position: "relative"
          })
        },
        renderCoinSvg(R),
        R.createElement("span", null, balance),
        rewardDelta > 0
          ? R.createElement(
              "span",
              {
                style: {
                  position: "absolute",
                  top: "-14px",
                  right: "2px",
                  fontSize: "11px",
                  fontWeight: 800,
                  color: "#B94A32",
                  backgroundColor: "#FFF8EE",
                  border: "1px solid #E5B99E",
                  borderRadius: "999px",
                  padding: "0 5px",
                  whiteSpace: "nowrap"
                }
              },
              "+" + rewardDelta
            )
          : null
      ),
      R.createElement(
        "div",
        { title: "本月学习打卡天数", style: pillStyle },
        renderPunchSvg(R),
        R.createElement("span", null, punchCount)
      ),
      R.createElement(
        "div",
        { title: "本课已通关进度", style: pillStyle },
        renderSealCheckSvg(R, 13, "#5A7D62"),
        R.createElement("span", null, clearedLvls + "/" + totalLvls)
      ),
      toastMsg
        ? R.createElement(
            "div",
            {
              style: {
                position: "fixed",
                top: "64px",
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 100350,
                backgroundColor: "#FDF9F0",
                color: "#4A5243",
                border: "1.5px solid #C8B48E",
                borderRadius: "999px",
                padding: "7px 14px",
                fontSize: "12px",
                fontWeight: 700,
                boxShadow: "0 8px 24px rgba(58, 52, 42, 0.16)",
                whiteSpace: "nowrap",
                maxWidth: "92vw",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }
            },
            toastMsg
          )
        : null
    );
  }

  function LearningLevelClearBadge(props) {
    var R = global.React;
    if (!R || !props || !props.cleared) return null;
    var reward = props.rewardAmount;

    return R.createElement(
      "div",
      {
        title: reward ? "已通关 · 首通领赏 +" + reward + " 金" : "已成功通关",
        style: {
          position: "absolute",
          top: "10px",
          right: "10px",
          zIndex: 15,
          display: "inline-flex",
          alignItems: "center",
          gap: "3px",
          padding: "2px 7px",
          borderRadius: "6px",
          border: "1.5px solid rgba(181, 68, 52, 0.72)",
          backgroundColor: "rgba(255, 248, 244, 0.9)",
          color: "#B54434",
          fontSize: "10px",
          fontWeight: 800,
          letterSpacing: "0.06em",
          transform: "rotate(-6deg)",
          boxShadow: "0 2px 6px rgba(181, 68, 52, 0.12)",
          pointerEvents: "none"
        }
      },
      renderSealCheckSvg(R, 11, "#B54434"),
      R.createElement("span", null, "已通关")
    );
  }

  function CourseDeleteButton(props) {
    var R = global.React;
    if (!R || !props || !props.course) return null;
    var course = props.course;
    var onDelete = typeof props.onDelete === "function" ? props.onDelete : function () {};

    return R.createElement(
      "button",
      {
        type: "button",
        title: "删除课程",
        onClick: function (e) {
          e.stopPropagation();
          var msg = "确定要删除课程「" + (course.content || "未命名课程") + "」吗？\n该课程的关卡、已学概念与错题记录将被清除（不影响阅读书架原书）。";
          if (typeof global.confirm !== "function" || global.confirm(msg)) {
            onDelete(course.id);
          }
        },
        style: {
          width: "28px",
          height: "28px",
          borderRadius: "8px",
          border: "1px solid rgba(181, 68, 52, 0.22)",
          backgroundColor: "rgba(181, 68, 52, 0.06)",
          color: "#B54434",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          flexShrink: 0,
          padding: 0
        }
      },
      renderTrashSvg(R)
    );
  }

  function parseLevelJSONSafe(reply, targetLevel) {
    if (!reply || typeof reply !== "string") return null;
    var cleaned = reply
      .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
      .replace(/```[\s\S]*$/g, "")
      .trim();
    if (!cleaned) cleaned = reply.trim();

    function normalizeObj(obj) {
      if (Array.isArray(obj) && obj.length > 0) obj = obj[0];
      if (obj && obj.data && Array.isArray(obj.data.flashcards)) obj = obj.data;
      if (!obj || typeof obj !== "object") return null;
      var cards = Array.isArray(obj.flashcards) ? obj.flashcards : (Array.isArray(obj.cards) ? obj.cards : null);
      if (!cards || cards.length === 0) return null;
      var validCards = cards.filter(function (c) {
        return c && typeof c === "object" && (c.type || c.concept || c.question || c.statement || c.sentence || c.pairs);
      });
      if (validCards.length === 0) return null;
      return {
        level: Number(targetLevel) || Number(obj.level) || 1,
        title: safeStr(obj.title) || ("第 " + (Number(targetLevel) || 1) + " 关"),
        summary: safeStr(obj.summary) || "本关精选互动研习卡片",
        flashcards: validCards
      };
    }

    // 1. Direct strict parse (with trailing-comma tolerance)
    var tryList = [
      cleaned,
      cleaned.replace(/,\s*([}\]])/g, "$1")
    ];
    var braceMatch = cleaned.match(/\{[\s\S]*\}/);
    if (braceMatch) {
      tryList.push(braceMatch[0]);
      tryList.push(braceMatch[0].replace(/,\s*([}\]])/g, "$1"));
    }
    for (var i = 0; i < tryList.length; i++) {
      try {
        var parsed = JSON.parse(tryList[i]);
        var norm = normalizeObj(parsed);
        if (norm) return norm;
      } catch (e) {}
    }

    // 2. Truncated JSON salvage: harvest all complete flashcard objects before cutoff
    var fcMatch = cleaned.match(/"(?:flashcards|cards)"\s*:\s*\[/);
    if (!fcMatch) return null;

    var arrStart = fcMatch.index + fcMatch[0].length;
    var salvaged = [];
    var inStr = false;
    var escaped = false;
    var depth = 0;
    var objStart = -1;

    for (var pos = arrStart; pos < cleaned.length; pos++) {
      var ch = cleaned[pos];
      if (inStr) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === "\"") {
          inStr = false;
        }
        continue;
      }
      if (ch === "\"") {
        inStr = true;
      } else if (ch === "{") {
        if (depth === 0) objStart = pos;
        depth += 1;
      } else if (ch === "}") {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && objStart !== -1) {
            var rawCard = cleaned.slice(objStart, pos + 1).replace(/,\s*([}\]])/g, "$1");
            try {
              var cardObj = JSON.parse(rawCard);
              if (cardObj && typeof cardObj === "object" && (cardObj.type || cardObj.concept || cardObj.question || cardObj.statement || cardObj.sentence || cardObj.pairs)) {
                salvaged.push(cardObj);
              }
            } catch (e) {}
            objStart = -1;
          }
        }
      } else if (ch === "]" && depth === 0) {
        break;
      }
    }

    if (salvaged.length === 0) return null;

    var headerPart = cleaned.slice(0, fcMatch.index);
    var titleMatch = headerPart.match(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/);
    var summaryMatch = headerPart.match(/"summary"\s*:\s*"((?:\\.|[^"\\])*)"/);
    var titleStr = "";
    var summaryStr = "";
    try { if (titleMatch) titleStr = JSON.parse("\"" + titleMatch[1] + "\""); } catch (e) {}
    try { if (summaryMatch) summaryStr = JSON.parse("\"" + summaryMatch[1] + "\""); } catch (e) {}

    return {
      level: Number(targetLevel) || 1,
      title: safeStr(titleStr) || ("第 " + (Number(targetLevel) || 1) + " 关"),
      summary: safeStr(summaryStr) || "本关精选互动研习卡片",
      flashcards: salvaged,
      _salvaged: true
    };
  }

  global.LearningProgressionVaultEngine = {
    version: VERSION,
    readVaultBalance: readVaultBalance,
    creditVaultWithLedger: creditVaultWithLedger,
    computeLevelReward: computeLevelReward,
    isLevelCleared: isLevelCleared,
    getCompletedCount: getCompletedCount,
    settleLevelClearAndReward: settleLevelClearAndReward,
    deleteCourseSafely: deleteCourseSafely,
    parseLevelJSONSafe: parseLevelJSONSafe,
    LearningVaultHeaderBar: LearningVaultHeaderBar,
    LearningLevelClearBadge: LearningLevelClearBadge,
    CourseDeleteButton: CourseDeleteButton
  };
})(typeof window !== "undefined" ? window : globalThis);
