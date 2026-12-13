/**
 * Milvus/mission_control_engine.js
 * 情侣空间 ·「任务控制台 (MISSION CONTROL)」独立模块化引擎
 *
 * 特性：
 * - 1:1 提炼复古航天手账风 UI（米白卡纸、左侧刻度尺、深海蓝顶栏、四角铆钉暖陶橘卡片、
 *   PRE-LAUNCH PAD、动态 FUEL GAUGE 仪表盘、PRIMARY MISSIONS、BURN TIME 耗时表、
 *   COMMS QUEUE 协同传讯、RE-ENTRY RESTART 重燃归档）
 * - 与「沧海一刻」未完成 / 摸鱼 / 翻车习惯双向联动：可选同步入待救队列，全部完成后一键回写当日「顺利完成」
 * - 双向互助拆解：支持「TA 帮我拆」与「我帮 TA 拆」双模式
 * - 100% 兼容原有 t9_current_breakdown_${charId} 与 t9_breakdown_history_${charId}
 * - 全程 0 Emoji，全手绘矢量 SVG
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.MissionControlEngine = api;
    root.MissionControlModal = api.MissionControlModal;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PRELAUNCH_PREFIX = "t9_mission_prelaunch_";
  var CURRENT_PREFIX = "t9_current_breakdown_";
  var HISTORY_PREFIX = "t9_breakdown_history_";

  // ==================== 1. 工具与数据规范化 ====================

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

  function formatDateSlash(dt) {
    var d = dt instanceof Date ? dt : new Date();
    return d.getFullYear() + " / " + pad2(d.getMonth() + 1) + " / " + pad2(d.getDate());
  }

  function formatNowClock(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function computeFuelAngle(percent) {
    var p = Math.max(0, Math.min(100, Number(percent) || 0));
    return -90 + (p / 100) * 180;
  }

  function statusTextCN(st) {
    if (st === "slacked") return "偷懒摸鱼";
    if (st === "chaos") return "意外翻车";
    if (st === "done") return "顺利完成";
    return "尚未打卡";
  }

  function normalizeMissionRecord(raw, fallbackCharName) {
    if (!raw || typeof raw !== "object") return null;
    var stepsRaw = Array.isArray(raw.steps) ? raw.steps : [];
    var steps = stepsRaw.map(function (s, idx) {
      var item = s && typeof s === "object" ? s : { title: String(s || "执行步骤") };
      return {
        id: item.id !== undefined ? item.id : idx,
        title: String(item.title || "执行步骤 " + (idx + 1)).trim(),
        minutes: Math.max(1, Math.min(180, Number(item.minutes) || 10)),
        actualMinutes: item.actualMinutes != null ? Math.max(1, Math.min(180, Number(item.actualMinutes) || 1)) : null,
        isDone: Boolean(item.isDone),
        charReport: String(item.charReport || "").trim(),
        completedAt: item.completedAt || null
      };
    });
    var comms = Array.isArray(raw.comms) ? raw.comms.slice(-12) : [];
    return {
      id: raw.id || Date.now(),
      charName: String(raw.charName || fallbackCharName || "TA"),
      mode: raw.mode === "user_helps_char" ? "user_helps_char" : "char_helps_user",
      taskName: String(raw.taskName || "未命名任务").trim(),
      taskDesc: String(raw.taskDesc || "").trim(),
      greeting: String(raw.greeting || "准备就绪，我们一步一步来。").trim(),
      steps: steps,
      comms: comms,
      sourceHabit: raw.sourceHabit && typeof raw.sourceHabit === "object" ? raw.sourceHabit : null,
      startedAt: Number(raw.startedAt || raw.lastStepTime || Date.now()),
      lastStepTime: Number(raw.lastStepTime || Date.now()),
      status: raw.status || "ongoing",
      completedAt: raw.completedAt || null,
      hasFlower: Boolean(raw.hasFlower)
    };
  }

  // ==================== 2. 沧海一刻待救队列与双向回写 ====================

  function getPrelaunchKey(charId) {
    return PRELAUNCH_PREFIX + String(charId || "default");
  }

  function listPrelaunchQueue(charId) {
    if (!global.localStorage) return [];
    var raw = global.localStorage.getItem(getPrelaunchKey(charId));
    var arr = safeJsonParse(raw || "[]", []);
    return Array.isArray(arr) ? arr : [];
  }

  function savePrelaunchQueue(charId, list) {
    if (!global.localStorage) return;
    try {
      global.localStorage.setItem(getPrelaunchKey(charId), JSON.stringify(Array.isArray(list) ? list.slice(0, 20) : []));
    } catch (_) {}
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-mission-prelaunch-updated", { detail: { charId: String(charId || "") } }));
      }
    } catch (_) {}
  }

  function syncHabitToPrelaunch(charId, payload) {
    var cid = String(charId || "").trim();
    if (!cid || !payload || !payload.habitId) return { ok: false, reason: "invalid_payload" };
    var date = String(payload.date || "").trim();
    var dedupKey = String(payload.habitId) + "_" + date;
    var queue = listPrelaunchQueue(cid);
    var existingIdx = -1;
    for (var i = 0; i < queue.length; i++) {
      if (queue[i] && queue[i].dedupKey === dedupKey) {
        existingIdx = i;
        break;
      }
    }
    var entry = {
      dedupKey: dedupKey,
      habitId: String(payload.habitId),
      habitName: String(payload.habitName || "日常习惯").trim(),
      date: date,
      ownerRole: payload.ownerRole === "char" ? "char" : "user",
      ownerName: String(payload.ownerName || (payload.ownerRole === "char" ? "TA" : "我")).trim(),
      originStatus: String(payload.originStatus || "unlogged"),
      note: String(payload.note || "").trim().slice(0, 140),
      syncedAt: Date.now()
    };
    var updated = existingIdx >= 0;
    if (updated) {
      queue[existingIdx] = entry;
    } else {
      queue.unshift(entry);
    }
    savePrelaunchQueue(cid, queue);
    return { ok: true, updated: updated, entry: entry };
  }

  function removePrelaunchItem(charId, dedupKey) {
    var cid = String(charId || "").trim();
    if (!cid || !dedupKey) return [];
    var next = listPrelaunchQueue(cid).filter(function (it) {
      return it && it.dedupKey !== dedupKey;
    });
    savePrelaunchQueue(cid, next);
    return next;
  }

  async function writeBackHabitDone(sourceHabit, taskName, charId, charName) {
    if (!sourceHabit || !sourceHabit.habitId || !sourceHabit.date) {
      return { ok: false, reason: "no_source_habit" };
    }
    var store = global.momentCalendarStore;
    if (!store || typeof store.saveHabitLog !== "function") {
      return { ok: false, reason: "store_unavailable" };
    }
    var logId = String(sourceHabit.habitId) + "_" + String(sourceHabit.date);
    var rec = {
      id: logId,
      habitId: String(sourceHabit.habitId),
      date: String(sourceHabit.date),
      status: "done",
      statusLabel: "顺利完成",
      note: "已通过任务控制台拆解并逐项完成（" + String(taskName || sourceHabit.habitName || "") + "）",
      updatedAt: Date.now(),
      source: "mission_control",
      charId: String(charId || ""),
      charName: String(charName || "")
    };
    try {
      await store.saveHabitLog(rec);
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("moment_habit_updated", {
          detail: {
            charId: String(charId || ""),
            owner: sourceHabit.ownerRole === "char" ? "char" : "user",
            habitId: sourceHabit.habitId,
            dateKey: sourceHabit.date,
            status: "done",
            source: "mission_control"
          }
        }));
      }
      return { ok: true, record: rec };
    } catch (e) {
      return { ok: false, reason: String((e && e.message) || e || "save_error") };
    }
  }

  // ==================== 3. 上下文组装与双向 AI 调用 ====================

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
      .filter(function (m) { return m && typeof m.text === "string" && m.text.trim(); })
      .slice(-n)
      .map(function (m) {
        return (m.isMe ? "用户" : (charName || "TA")) + "：" + m.text.trim().slice(0, 60);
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
      (p.constellation || p.zodiac) ? "星座：" + (p.constellation || p.zodiac) : "",
      p.style ? "语言风格：" + p.style : "",
      p.personality ? "性格特点：" + p.personality : "",
      (p.background || p.bio) ? "个人背景：" + String(p.background || p.bio).slice(0, 260) : ""
    ].filter(Boolean).join("；");

    var userLines = mePersona
      ? "用户身份：" + (mePersona.name || "用户") + (mePersona.personality ? "，性格：" + mePersona.personality : "") + (mePersona.background ? "，背景：" + String(mePersona.background).slice(0, 140) : "")
      : "";

    var recentChats = taCharacter && taCharacter.id
      ? await loadRecentChatsText(taCharacter.id, taCharacter.name, 30)
      : "";

    return {
      worldContext: worldContext ? "【世界书设定】\n" + String(worldContext).slice(0, 900) : "",
      charContext: "【你的角色配置】\n" + charLines,
      userContext: userLines ? "【用户身份配置】\n" + userLines : "",
      recentChats: recentChats ? "【近期传讯（近30条）】\n" + recentChats : ""
    };
  }

  function callLLMJson(sysPrompt, userPrompt) {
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
          try {
            var cleaned = String(reply || "").replace(/```json|```/gi, "").trim();
            var data = null;
            if (typeof global.safeParseLLMJson === "function") {
              try { data = global.safeParseLLMJson(cleaned); } catch (_) {}
            }
            if (!data) {
              var m = cleaned.match(/\{[\s\S]*\}/);
              data = JSON.parse(m ? m[0] : cleaned);
            }
            resolve(data);
          } catch (e) {
            reject(new Error("解析返回失败，请重试"));
          }
        },
        function (err) {
          reject(new Error((err && err.message) || "网络连接受阻，请检查 API 配置"));
        }
      );
    });
  }

  async function generateBreakdownForUser(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var habitHint = opts.sourceHabit
      ? "【来自沧海一刻未完成习惯】日期：" + opts.sourceHabit.date + "，习惯：" + opts.sourceHabit.habitName + "，原状态：" + statusTextCN(opts.sourceHabit.originStatus) + (opts.sourceHabit.note ? "，备注：" + opts.sourceHabit.note : "")
      : "";
    var sysPrompt = "你是沉浸式角色扮演 AI 兼任务拆解搭档。禁止使用任何 Emoji，必须严格输出纯 JSON。";
    var userPrompt = [
      ctx.worldContext,
      ctx.charContext,
      ctx.userContext,
      ctx.recentChats,
      habitHint,
      "【任务名称】" + opts.taskName,
      "【任务详情】" + (opts.taskDesc || "希望拆成轻松可落地的小步子，今天顺利完成。"),
      "【指令】请严格以你的角色口吻，帮用户把该任务拆解为 4 到 6 个极易上手、具体可执行的小步骤（每步控制在 3~30 分钟），并写一句简短的开场鼓励/叮嘱。严禁 Emoji。严格输出纯 JSON：",
      '{ "greeting": "一句符合人设的开场鼓励（20~55字）", "steps": [ { "title": "步骤描述（8~24字）", "minutes": 10 } ] }'
    ].filter(Boolean).join("\n\n");

    var data = await callLLMJson(sysPrompt, userPrompt);
    var stepsArr = Array.isArray(data && data.steps) ? data.steps : [];
    if (stepsArr.length === 0) throw new Error("未解析到有效的拆解步骤");
    return {
      greeting: String((data && data.greeting) || "一步步来，我在旁边看着你。").trim(),
      steps: stepsArr.slice(0, 7).map(function (s, idx) {
        return {
          id: idx,
          title: String((s && s.title) || "步骤 " + (idx + 1)).trim(),
          minutes: Math.max(1, Math.min(120, Number(s && s.minutes) || 10)),
          actualMinutes: null,
          isDone: false,
          charReport: "",
          completedAt: null
        };
      })
    };
  }

  async function generateDraftForChar(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var sysPrompt = "你是任务拆解助手。用户正准备帮这位角色拆解一个未完成的习惯/任务，请帮用户拟定 4 条贴合该角色人设与生活背景的可执行小步骤。严禁 Emoji，严格输出纯 JSON。";
    var userPrompt = [
      ctx.charContext,
      "【角色待补救任务】" + opts.taskName,
      "【背景说明】" + (opts.taskDesc || "角色今天摸鱼或翻车了，需要温和又具体地拆成小步骤去完成。"),
      '严格输出纯 JSON：{ "steps": [ { "title": "给角色安排的步骤（8~22字）", "minutes": 10 } ] }'
    ].join("\n\n");
    var data = await callLLMJson(sysPrompt, userPrompt);
    var stepsArr = Array.isArray(data && data.steps) ? data.steps : [];
    if (stepsArr.length === 0) throw new Error("未生成有效草案");
    return stepsArr.slice(0, 6).map(function (s) {
      return {
        title: String((s && s.title) || "").trim(),
        minutes: Math.max(1, Math.min(120, Number(s && s.minutes) || 10))
      };
    });
  }

  async function runCharExecuteStep(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var mission = opts.mission;
    var step = opts.step;
    var sysPrompt = "你是沉浸式角色扮演 AI。用户帮你拆解了任务步骤并监督你执行，请你按照人设真实执行这一步并向用户汇报进展、小插曲和实际用时。严禁 Emoji，严格输出纯 JSON。";
    var userPrompt = [
      ctx.worldContext,
      ctx.charContext,
      ctx.userContext,
      ctx.recentChats,
      "【用户为你拆解的总任务】" + mission.taskName + (mission.taskDesc ? "（" + mission.taskDesc + "）" : ""),
      "【当前要执行的步骤】" + step.title + "（用户预估 " + step.minutes + " 分钟）",
      "【指令】请以第一人称汇报你刚刚完成这一步的真实过程与心情，给出合理的实际耗时（分钟整数）。严禁 Emoji。严格输出纯 JSON：",
      '{ "report": "具体执行汇报与小插曲（25~70字）", "commsLine": "发在传讯队列里的一句简短回应（10~28字）", "actualMinutes": 12 }'
    ].filter(Boolean).join("\n\n");
    var data = await callLLMJson(sysPrompt, userPrompt);
    return {
      report: String((data && data.report) || "这一步已按你说的做完了。").trim(),
      commsLine: String((data && data.commsLine) || "这一步搞定了，看下一步吧。").trim(),
      actualMinutes: Math.max(1, Math.min(120, Number(data && data.actualMinutes) || step.minutes || 10))
    };
  }

  async function requestCommsEncouragement(opts) {
    var ctx = await buildRichContext(opts.taCharacter, opts.mePersona);
    var mission = opts.mission;
    var doneCnt = mission ? mission.steps.filter(function (s) { return s.isDone; }).length : 0;
    var totalCnt = mission ? mission.steps.length : 0;
    var sysPrompt = "你是沉浸式角色扮演 AI。用户在任务控制台的协同传讯栏里发来一句话或请你催一催/打气。请用一句简短贴合人设的话回应。严禁 Emoji，严格输出纯 JSON。";
    var userPrompt = [
      ctx.charContext,
      ctx.userContext,
      mission ? "【当前任务】" + mission.taskName + "（进度 " + doneCnt + "/" + totalCnt + "，模式：" + (mission.mode === "user_helps_char" ? "用户监督你执行" : "你监督用户执行") + "）" : "【当前状态】正在准备挑选下一个任务",
      "【用户刚刚说】" + (opts.userNote || "督促我一下 / 给我打打气吧"),
      '严格输出纯 JSON：{ "reply": "一句自然、简短、符合人设的回应（14~45字）" }'
    ].join("\n\n");
    var data = await callLLMJson(sysPrompt, userPrompt);
    return String((data && data.reply) || "别分神，继续把眼前这一步做完。").trim();
  }

  // ==================== 4. 复古航天手账 SVG 视觉组件（0 Emoji） ====================

  function CornerRivets(h) {
    var dot = function (pos) {
      return h("span", {
        style: Object.assign({
          position: "absolute",
          width: "5px",
          height: "5px",
          borderRadius: "50%",
          background: "#1B2845",
          opacity: 0.85,
          pointerEvents: "none"
        }, pos)
      });
    };
    return [
      dot({ top: "5px", left: "5px" }),
      dot({ top: "5px", right: "5px" }),
      dot({ bottom: "5px", left: "5px" }),
      dot({ bottom: "5px", right: "5px" })
    ];
  }

  function PanelBox(h, props, children) {
    return h(
      "div",
      {
        style: Object.assign({
          position: "relative",
          background: "#FBF7EC",
          border: "1.6px solid #C85A32",
          borderRadius: "10px",
          padding: "11px 11px 10px",
          boxShadow: "2.5px 2.5px 0 #1B2845",
          boxSizing: "border-box",
          minWidth: 0
        }, props && props.style)
      },
      CornerRivets(h),
      children
    );
  }

  function SvgRocketCrest(h) {
    return h(
      "svg",
      { width: "78", height: "30", viewBox: "0 0 120 44", fill: "none" },
      // Smoke puffs
      h("path", { d: "M24 38 C28 28 42 28 48 34 C54 26 66 26 72 34 C78 28 92 28 96 38 Z", fill: "#9BD1C8" }),
      h("path", { d: "M38 38 C44 30 56 26 60 36 C64 26 76 30 82 38 Z", fill: "#E86A33" }),
      // Launch tower
      h("path", { d: "M72 36 V14 M78 36 V14 M72 19 L78 24 M78 19 L72 24 M72 27 L78 32 M78 27 L72 32", stroke: "#C85A32", strokeWidth: "1.6" }),
      // Rocket body
      h("path", { d: "M60 4 C64 10 65 18 64 28 H56 C55 18 56 10 60 4 Z", fill: "#FBF7EC", stroke: "#1B2845", strokeWidth: "1.6" }),
      h("path", { d: "M56 23 L51 30 L56 29 Z M64 23 L69 30 L64 29 Z", fill: "#E86A33", stroke: "#1B2845", strokeWidth: "1.2" }),
      h("circle", { cx: "60", cy: "15", r: "2.6", fill: "#48899B", stroke: "#1B2845", strokeWidth: "1.1" })
    );
  }

  function SvgGlobe(h) {
    return h(
      "svg",
      { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none" },
      h("circle", { cx: "12", cy: "12", r: "9", fill: "#7FA99B", stroke: "#F5EFE2", strokeWidth: "1.3" }),
      h("path", { d: "M6 9 C9 8 11 11 14 10 C17 9 18 12 17 15 C14 16 11 14 8 16", stroke: "#1B2845", strokeWidth: "1.4", fill: "none" }),
      h("path", { d: "M3.5 12 H20.5", stroke: "#F5EFE2", strokeWidth: "0.9", strokeOpacity: "0.65" })
    );
  }

  function SvgSatellite(h) {
    return h(
      "svg",
      { width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "#F5EFE2", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round" },
      h("rect", { x: "9", y: "9", width: "6", height: "6", transform: "rotate(45 12 12)", fill: "#E86A33" }),
      h("rect", { x: "3", y: "4", width: "4.5", height: "7", transform: "rotate(-45 5 7)", fill: "#9BD1C8" }),
      h("rect", { x: "16", y: "13", width: "4.5", height: "7", transform: "rotate(-45 18 16)", fill: "#9BD1C8" }),
      h("path", { d: "M15 9 L19 5" })
    );
  }

  function SvgFuelGauge(h, percent) {
    var p = Math.max(0, Math.min(100, Number(percent) || 0));
    var angle = computeFuelAngle(p);
    var rad = (angle - 90) * (Math.PI / 180);
    var cx = 90;
    var cy = 84;
    var nx = cx + Math.cos(rad) * 50;
    var ny = cy + Math.sin(rad) * 50;
    var arcTotal = 204.2; // PI * 65
    var dashOffset = arcTotal * (1 - p / 100);

    return h(
      "svg",
      { viewBox: "0 0 180 102", style: { width: "100%", maxWidth: "176px", height: "auto", display: "block", margin: "2px auto 0" } },
      // Outer background arc
      h("path", { d: "M 25 84 A 65 65 0 0 1 155 84", fill: "none", stroke: "#E6DEC8", strokeWidth: "16", strokeLinecap: "butt" }),
      // Filled progress arc
      h("path", {
        d: "M 25 84 A 65 65 0 0 1 155 84",
        fill: "none",
        stroke: p >= 100 ? "#5E9E76" : p >= 50 ? "#E86A33" : "#F2A65A",
        strokeWidth: "16",
        strokeDasharray: String(arcTotal),
        strokeDashoffset: String(dashOffset),
        style: { transition: "stroke-dashoffset 0.45s cubic-bezier(0.22,1,0.36,1)" }
      }),
      // Crisp navy outer & inner dial rims
      h("path", { d: "M 17 84 A 73 73 0 0 1 163 84", fill: "none", stroke: "#1B2845", strokeWidth: "1.6" }),
      h("path", { d: "M 33 84 A 57 57 0 0 1 147 84", fill: "none", stroke: "#1B2845", strokeWidth: "1.2" }),
      // Sector dividers (5 segments)
      [180, 144, 108, 72, 36, 0].map(function (deg, i) {
        var r = deg * (Math.PI / 180);
        return h("line", {
          key: i,
          x1: cx - Math.cos(r) * 57,
          y1: cy - Math.sin(r) * 57,
          x2: cx - Math.cos(r) * 73,
          y2: cy - Math.sin(r) * 73,
          stroke: "#1B2845",
          strokeWidth: "1.2"
        });
      }),
      // Needle
      h("line", {
        x1: cx,
        y1: cy,
        x2: nx,
        y2: ny,
        stroke: "#1B2845",
        strokeWidth: "3",
        strokeLinecap: "round",
        style: { transition: "all 0.45s cubic-bezier(0.22,1,0.36,1)" }
      }),
      h("circle", { cx: cx, cy: cy, r: "6.5", fill: "#1B2845" }),
      h("circle", { cx: cx, cy: cy, r: "2.5", fill: "#FBF7EC" }),
      // Labels
      h("text", { x: "22", y: "98", fontSize: "9", fontWeight: "800", fill: "#1B2845", letterSpacing: "0.5" }, "EMPTY"),
      h("text", { x: "90", y: "98", fontSize: "10", fontWeight: "900", fill: "#C85A32", textAnchor: "middle" }, Math.round(p) + "%"),
      h("text", { x: "158", y: "98", fontSize: "9", fontWeight: "800", fill: "#1B2845", textAnchor: "end", letterSpacing: "0.5" }, "FULL")
    );
  }

  function SvgRadioWave(h) {
    return h(
      "svg",
      { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#1B2845", strokeWidth: "2", strokeLinecap: "round" },
      h("path", { d: "M6 8 A7 7 0 0 1 6 16" }),
      h("path", { d: "M10 5 A11 11 0 0 1 10 19" }),
      h("path", { d: "M14 2 A15 15 0 0 1 14 22" })
    );
  }

  function SvgMiniRocket(h) {
    return h(
      "svg",
      { width: "13", height: "13", viewBox: "0 0 24 24", fill: "#1B2845" },
      h("path", { d: "M14 3 C18 3 21 6 21 10 C21 14 16 18 11 19 L5 13 C6 8 10 3 14 3 Z" }),
      h("circle", { cx: "14.5", cy: "9.5", r: "1.8", fill: "#FBF7EC" }),
      h("path", { d: "M5 13 L2 16 L8 22 L11 19 Z", fill: "#E86A33" })
    );
  }

  function SvgKeyIcon(h) {
    return h(
      "svg",
      { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#1B2845", strokeWidth: "2.2", strokeLinecap: "round", strokeLinejoin: "round" },
      h("circle", { cx: "8", cy: "12", r: "4" }),
      h("path", { d: "M12 12 H21 M17 12 V16 M20 12 V15" })
    );
  }

  function SvgStopwatch(h) {
    return h(
      "svg",
      { width: "13", height: "13", viewBox: "0 0 24 24", fill: "none", stroke: "#1B2845", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" },
      h("circle", { cx: "12", cy: "13", r: "7.5" }),
      h("path", { d: "M12 9 V13 L15 15 M9.5 3 H14.5 M12 3 V5.5" })
    );
  }

  // ==================== 5. 主控制台弹窗组件（MissionControlModal） ====================

  function MissionControlModal(props) {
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

    var _mode = useState("char_helps_user");
    var mode = _mode[0];
    var setMode = _mode[1];

    var _current = useState(null);
    var currentMission = _current[0];
    var setCurrentMission = _current[1];

    var _history = useState([]);
    var history = _history[0];
    var setHistory = _history[1];

    var _prelaunch = useState([]);
    var prelaunch = _prelaunch[0];
    var setPrelaunch = _prelaunch[1];

    var _activeSourceHabit = useState(null);
    var activeSourceHabit = _activeSourceHabit[0];
    var setActiveSourceHabit = _activeSourceHabit[1];

    var _taskName = useState("");
    var taskName = _taskName[0];
    var setTaskName = _taskName[1];

    var _taskDesc = useState("");
    var taskDesc = _taskDesc[0];
    var setTaskDesc = _taskDesc[1];

    var _customSteps = useState([
      { title: "", minutes: 10 },
      { title: "", minutes: 10 },
      { title: "", minutes: 10 }
    ]);
    var customSteps = _customSteps[0];
    var setCustomSteps = _customSteps[1];

    var _busy = useState(false);
    var busy = _busy[0];
    var setBusy = _busy[1];

    var _busyStepId = useState(null);
    var busyStepId = _busyStepId[0];
    var setBusyStepId = _busyStepId[1];

    var _toast = useState("");
    var toast = _toast[0];
    var setToast = _toast[1];

    var _commsInput = useState("");
    var commsInput = _commsInput[0];
    var setCommsInput = _commsInput[1];

    var _commsBusy = useState(false);
    var commsBusy = _commsBusy[0];
    var setCommsBusy = _commsBusy[1];

    var _showHistory = useState(false);
    var showHistory = _showHistory[0];
    var setShowHistory = _showHistory[1];

    var _editingActId = useState(null);
    var editingActId = _editingActId[0];
    var setEditingActId = _editingActId[1];

    var flash = function (msg) {
      setToast(String(msg || ""));
      setTimeout(function () {
        setToast(function (prev) { return prev === msg ? "" : prev; });
      }, 2800);
    };

    // 加载当前角色的任务、历史与待救队列
    useEffect(function () {
      if (!props.isOpen || !charId) return;
      var savedCurr = global.localStorage ? safeJsonParse(global.localStorage.getItem(CURRENT_PREFIX + charId) || "null", null) : null;
      var normCurr = normalizeMissionRecord(savedCurr, charName);
      setCurrentMission(normCurr);
      if (normCurr && normCurr.mode) setMode(normCurr.mode);

      var savedHist = global.localStorage ? safeJsonParse(global.localStorage.getItem(HISTORY_PREFIX + charId) || "[]", []) : [];
      setHistory(Array.isArray(savedHist) ? savedHist : []);
      setPrelaunch(listPrelaunchQueue(charId));
    }, [props.isOpen, charId]);

    // 监听外部从沧海一刻同步进来的待救习惯
    useEffect(function () {
      if (!props.isOpen || !charId || typeof global.addEventListener !== "function") return;
      var onPrelaunch = function () {
        setPrelaunch(listPrelaunchQueue(charId));
      };
      global.addEventListener("milvus-mission-prelaunch-updated", onPrelaunch);
      return function () {
        try { global.removeEventListener("milvus-mission-prelaunch-updated", onPrelaunch); } catch (_) {}
      };
    }, [props.isOpen, charId]);

    var persistCurrent = function (next) {
      setCurrentMission(next);
      if (!charId || !global.localStorage) return;
      if (next) {
        global.localStorage.setItem(CURRENT_PREFIX + charId, JSON.stringify(next));
      } else {
        global.localStorage.removeItem(CURRENT_PREFIX + charId);
      }
    };

    var persistHistory = function (nextList) {
      setHistory(nextList);
      if (!charId || !global.localStorage) return;
      global.localStorage.setItem(HISTORY_PREFIX + charId, JSON.stringify(nextList));
    };

    // 从 PRE-LAUNCH PAD 载入一条未完成习惯到拆解区
    var handlePromotePrelaunch = function (item) {
      if (!item) return;
      if (currentMission) {
        flash("请先完成或收起当前进行中的主任务");
        return;
      }
      var targetMode = item.ownerRole === "char" ? "user_helps_char" : "char_helps_user";
      setMode(targetMode);
      setActiveSourceHabit({
        habitId: item.habitId,
        habitName: item.habitName,
        date: item.date,
        ownerRole: item.ownerRole,
        ownerName: item.ownerName,
        originStatus: item.originStatus,
        note: item.note,
        dedupKey: item.dedupKey
      });
      setTaskName(item.habitName + "（" + item.date + "补救）");
      setTaskDesc(
        "来源：沧海一刻 " + item.date + "（" + statusTextCN(item.originStatus) + "）" +
        (item.note ? "；当日记录：" + item.note : "")
      );
      flash("已载入发射台：" + item.habitName + "（" + (targetMode === "user_helps_char" ? "我帮 TA 拆" : "TA 帮我拆") + "）");
    };

    // 模式 A：呼叫 TA 帮我拆解
    var handleCharBreakdown = async function () {
      if (!taskName.trim()) return flash("请先填写任务名称");
      if (!taCharacter) return flash("请先在情侣空间上方选择名士");
      setBusy(true);
      try {
        var res = await generateBreakdownForUser({
          taCharacter: taCharacter,
          mePersona: mePersona,
          taskName: taskName.trim(),
          taskDesc: taskDesc.trim(),
          sourceHabit: activeSourceHabit
        });
        var now = Date.now();
        var mission = normalizeMissionRecord({
          id: now,
          charName: charName,
          mode: "char_helps_user",
          taskName: taskName.trim(),
          taskDesc: taskDesc.trim(),
          greeting: res.greeting,
          steps: res.steps,
          sourceHabit: activeSourceHabit,
          startedAt: now,
          lastStepTime: now,
          comms: [{ time: formatNowClock(now), sender: charName, text: res.greeting }],
          status: "ongoing"
        }, charName);
        persistCurrent(mission);
        setTaskName("");
        setTaskDesc("");
        setActiveSourceHabit(null);
        flash(charName + " 已完成拆解，准备发射");
      } catch (e) {
        flash(e && e.message ? e.message : "拆解失败，请重试");
      } finally {
        setBusy(false);
      }
    };

    // 模式 B：我帮 TA 拆解 -> 可选生成参考草案
    var handleGenerateDraft = async function () {
      if (!taskName.trim()) return flash("请先填写要帮 " + charName + " 拆解的任务名");
      setBusy(true);
      try {
        var draft = await generateDraftForChar({
          taCharacter: taCharacter,
          mePersona: mePersona,
          taskName: taskName.trim(),
          taskDesc: taskDesc.trim(),
          sourceHabit: activeSourceHabit
        });
        setCustomSteps(draft);
        flash("已生成参考步骤草案，你可以自由修改后派发");
      } catch (e) {
        flash(e && e.message ? e.message : "生成草案失败");
      } finally {
        setBusy(false);
      }
    };

    // 模式 B：用户确认派发拆解步骤给 TA 执行
    var handleDispatchToChar = function () {
      if (!taskName.trim()) return flash("请先填写任务名称");
      var validSteps = customSteps
        .map(function (s) {
          return { title: String((s && s.title) || "").trim(), minutes: Math.max(1, Math.min(120, Number(s && s.minutes) || 10)) };
        })
        .filter(function (s) { return s.title.length > 0; });
      if (validSteps.length === 0) return flash("请至少填写 1 条拆解步骤");
      var now = Date.now();
      var mission = normalizeMissionRecord({
        id: now,
        charName: charName,
        mode: "user_helps_char",
        taskName: taskName.trim(),
        taskDesc: taskDesc.trim(),
        greeting: "你亲手拆解了 " + validSteps.length + " 步方案，逐项点击右侧 LAUNCHED 即可派发给 " + charName + " 执行并验收。",
        steps: validSteps.map(function (s, idx) {
          return { id: idx, title: s.title, minutes: s.minutes, actualMinutes: null, isDone: false, charReport: "" };
        }),
        sourceHabit: activeSourceHabit,
        startedAt: now,
        lastStepTime: now,
        comms: [{ time: formatNowClock(now), sender: "我", text: "已把「" + taskName.trim() + "」拆成 " + validSteps.length + " 步派发给你，一步步做完告诉我。" }],
        status: "ongoing"
      }, charName);
      persistCurrent(mission);
      setTaskName("");
      setTaskDesc("");
      setActiveSourceHabit(null);
      setCustomSteps([{ title: "", minutes: 10 }, { title: "", minutes: 10 }, { title: "", minutes: 10 }]);
      flash("任务已派发给 " + charName + "，点击步骤圆圈逐项推进");
    };

    // 完成单一步骤（双向逻辑）
    var handleStepLaunch = async function (step) {
      if (!currentMission || !step || step.isDone || busyStepId !== null) return;
      var now = Date.now();

      if (currentMission.mode === "user_helps_char") {
        setBusyStepId(step.id);
        try {
          var res = await runCharExecuteStep({
            taCharacter: taCharacter,
            mePersona: mePersona,
            mission: currentMission,
            step: step
          });
          var nextSteps = currentMission.steps.map(function (s) {
            return s.id === step.id
              ? Object.assign({}, s, { isDone: true, actualMinutes: res.actualMinutes, charReport: res.report, completedAt: now })
              : s;
          });
          var nextComms = currentMission.comms.concat([{ time: formatNowClock(now), sender: charName, text: res.commsLine }]).slice(-10);
          var updated = Object.assign({}, currentMission, { steps: nextSteps, comms: nextComms, lastStepTime: now });
          persistCurrent(updated);
          flash(charName + " 已完成第 " + (step.id + 1) + " 步");
        } catch (e) {
          flash(e && e.message ? e.message : "派发执行失败，请重试");
        } finally {
          setBusyStepId(null);
        }
        return;
      }

      // TA 帮我拆：用户自己打卡完成一步
      var elapsedMin = Math.max(1, Math.min(120, Math.round((now - (currentMission.lastStepTime || now)) / 60000) || step.minutes));
      var doneCountAfter = currentMission.steps.filter(function (s) { return s.isDone; }).length + 1;
      var totalCount = currentMission.steps.length;
      var praise = doneCountAfter >= totalCount
        ? "全部步骤已点亮，干得漂亮。"
        : "第 " + doneCountAfter + " 步已落袋，还剩 " + (totalCount - doneCountAfter) + " 步。";
      var nextStepsU = currentMission.steps.map(function (s) {
        return s.id === step.id
          ? Object.assign({}, s, { isDone: true, actualMinutes: elapsedMin, completedAt: now })
          : s;
      });
      var nextCommsU = currentMission.comms.concat([{ time: formatNowClock(now), sender: charName, text: praise }]).slice(-10);
      var updatedU = Object.assign({}, currentMission, { steps: nextStepsU, comms: nextCommsU, lastStepTime: now });
      persistCurrent(updatedU);
      flash(charName + "：" + praise);
    };

    // 手动微调 BURN TIME 中的实际耗时
    var handleUpdateActualMinutes = function (stepId, val) {
      if (!currentMission) return;
      var num = Math.max(1, Math.min(180, Number(val) || 1));
      var nextSteps = currentMission.steps.map(function (s) {
        return s.id === stepId ? Object.assign({}, s, { actualMinutes: num }) : s;
      });
      persistCurrent(Object.assign({}, currentMission, { steps: nextSteps }));
      setEditingActId(null);
    };

    // 协同传讯栏：发送督促/打气
    var handleSendComms = async function () {
      if (commsBusy || !taCharacter) return;
      setCommsBusy(true);
      var note = commsInput.trim();
      try {
        var reply = await requestCommsEncouragement({
          taCharacter: taCharacter,
          mePersona: mePersona,
          mission: currentMission,
          userNote: note
        });
        setCommsInput("");
        var now = Date.now();
        if (currentMission) {
          var appended = currentMission.comms.concat(
            note ? [{ time: formatNowClock(now), sender: "我", text: note }] : [],
            [{ time: formatNowClock(now), sender: charName, text: reply }]
          ).slice(-10);
          persistCurrent(Object.assign({}, currentMission, { comms: appended }));
        } else {
          flash(charName + "：" + reply);
        }
      } catch (e) {
        flash(e && e.message ? e.message : "传讯暂未接通");
      } finally {
        setCommsBusy(false);
      }
    };

    // 圆满完成归档（如有关联习惯则自动回写沧海一刻为顺利完成）
    var handleCompleteAndArchive = async function () {
      if (!currentMission) return;
      var finished = Object.assign({}, currentMission, {
        status: "completed",
        completedAt: new Date().toLocaleString(),
        hasFlower: true
      });
      var wroteBack = false;
      if (currentMission.sourceHabit) {
        var wb = await writeBackHabitDone(currentMission.sourceHabit, currentMission.taskName, charId, charName);
        wroteBack = Boolean(wb && wb.ok);
        if (currentMission.sourceHabit.dedupKey) {
          setPrelaunch(removePrelaunchItem(charId, currentMission.sourceHabit.dedupKey));
        }
      }
      persistHistory([finished].concat(history).slice(0, 60));
      persistCurrent(null);
      flash(wroteBack ? "任务圆满归档，并已自动回写沧海一刻为「顺利完成」" : "任务圆满归档，已收录至履历");
    };

    // 重开 / 放弃当前任务
    var handleRelaunchOrCancel = function () {
      if (!currentMission) {
        setTaskName("");
        setTaskDesc("");
        setActiveSourceHabit(null);
        flash("发射台已清空，可开始新任务");
        return;
      }
      var allDone = currentMission.steps.length > 0 && currentMission.steps.every(function (s) { return s.isDone; });
      if (allDone) {
        handleCompleteAndArchive();
        return;
      }
      if (typeof global.confirm === "function" && !global.confirm("确定要中止并归档当前未完成的任务，重新起航吗？")) {
        return;
      }
      var cancelled = Object.assign({}, currentMission, {
        status: "cancelled",
        completedAt: new Date().toLocaleString(),
        hasFlower: false
      });
      persistHistory([cancelled].concat(history).slice(0, 60));
      persistCurrent(null);
      flash("已归档中止记录，发射台重置完成");
    };

    var doneSteps = currentMission ? currentMission.steps.filter(function (s) { return s.isDone; }).length : 0;
    var totalSteps = currentMission ? currentMission.steps.length : 0;
    var fuelPercent = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : (prelaunch.length > 0 ? 15 : 0);
    var allStepsDone = totalSteps > 0 && doneSteps === totalSteps;
    var totalEstMin = currentMission ? currentMission.steps.reduce(function (acc, s) { return acc + (Number(s.minutes) || 0); }, 0) : 0;
    var totalActMin = currentMission ? currentMission.steps.reduce(function (acc, s) { return acc + (Number(s.actualMinutes) || 0); }, 0) : 0;

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99998,
          background: "rgba(18, 25, 42, 0.58)",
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
          className: "no-scrollbar",
          style: {
            position: "relative",
            width: "100%",
            maxWidth: "460px",
            maxHeight: "90dvh",
            overflowY: "auto",
            background: "#F5EFE2",
            borderTopLeftRadius: "22px",
            borderTopRightRadius: "22px",
            borderTop: "2.5px solid #1B2845",
            borderLeft: "1.5px solid #D9CEB8",
            borderRight: "1.5px solid #D9CEB8",
            padding: "14px 14px 28px 22px",
            boxShadow: "0 -12px 36px rgba(15, 22, 38, 0.36)",
            boxSizing: "border-box",
            fontFamily: "'Noto Serif SC', 'Songti SC', -apple-system, sans-serif",
            color: "#1B2845"
          }
        },
        // 左侧复古绘图刻度尺装饰条
        h(
          "svg",
          {
            width: "12",
            height: "240",
            viewBox: "0 0 12 240",
            style: { position: "absolute", left: "5px", top: "145px", opacity: 0.55, pointerEvents: "none" }
          },
          Array.from({ length: 36 }).map(function (_, idx) {
            var y = idx * 6.5 + 2;
            var major = idx % 5 === 0;
            return h("line", { key: idx, x1: "0", y1: y, x2: major ? "10" : "5", y2: y, stroke: "#1B2845", strokeWidth: major ? "1.3" : "0.9" });
          })
        ),

        // 1. 顶部深海蓝 MISSION CONTROL 横幅
        h(
          "div",
          {
            style: {
              background: "#1B2845",
              borderRadius: "14px",
              padding: "10px 12px 12px",
              color: "#F5EFE2",
              marginBottom: "11px",
              boxShadow: "0 3px 0 #C85A32",
              position: "relative"
            }
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "2px" } },
            h("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, SvgGlobe(h)),
            SvgRocketCrest(h),
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "6px" } },
              SvgSatellite(h),
              onReplayGuide &&
                h(
                  "button",
                  {
                    type: "button",
                    title: "重看任务拆解引导",
                    onClick: onReplayGuide,
                    style: {
                      border: "1px solid rgba(245,239,226,0.45)",
                      background: "transparent",
                      color: "#F5EFE2",
                      borderRadius: "999px",
                      width: "22px",
                      height: "22px",
                      fontSize: "11px",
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
                    border: "1px solid rgba(245,239,226,0.45)",
                    background: "rgba(255,255,255,0.1)",
                    color: "#F5EFE2",
                    borderRadius: "999px",
                    width: "24px",
                    height: "24px",
                    fontSize: "14px",
                    lineHeight: "20px",
                    cursor: "pointer"
                  }
                },
                "×"
              )
            )
          ),
          h(
            "div",
            {
              style: {
                textAlign: "center",
                fontSize: "21px",
                fontWeight: 900,
                letterSpacing: "1.8px",
                color: "#E86A33",
                textShadow: "1.5px 1.5px 0 #0E172A",
                lineHeight: 1.15
              }
            },
            "MISSION CONTROL"
          ),
          h(
            "div",
            { style: { textAlign: "center", fontSize: "11px", color: "#D6DFEE", letterSpacing: "0.8px", marginTop: "2px", marginBottom: "9px" } },
            "与 " + charName + " 的协同任务控制台"
          ),
          // Date pill + 7-segment style counter
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
            h(
              "div",
              {
                style: {
                  flex: 1,
                  background: "#F5EFE2",
                  color: "#1B2845",
                  borderRadius: "999px",
                  padding: "4px 10px",
                  fontSize: "10.5px",
                  fontWeight: 800,
                  letterSpacing: "0.4px",
                  border: "1.5px solid #9BD1C8",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }
              },
              "MISSION DATE: " + formatDateSlash(new Date())
            ),
            h(
              "div",
              {
                style: {
                  background: "#FBF7EC",
                  color: "#1B2845",
                  borderRadius: "6px",
                  border: "1.5px solid #C85A32",
                  padding: "3px 8px",
                  fontFamily: "monospace",
                  fontSize: "12.5px",
                  fontWeight: 900,
                  letterSpacing: "1.5px",
                  flexShrink: 0
                }
              },
              pad2(doneSteps) + ":" + pad2(totalSteps)
            )
          )
        ),

        // 顶部提示条
        toast &&
          h(
            "div",
            {
              style: {
                background: "#1B2845",
                color: "#FBF7EC",
                border: "1.2px solid #E86A33",
                borderRadius: "10px",
                padding: "7px 12px",
                fontSize: "11.5px",
                textAlign: "center",
                marginBottom: "10px",
                fontWeight: 600
              }
            },
            toast
          ),

        // 双向拆解模式切换条
        !currentMission &&
          h(
            "div",
            {
              style: {
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
                marginBottom: "11px"
              }
            },
            [
              { key: "char_helps_user", label: charName + " 帮我拆解" },
              { key: "user_helps_char", label: "我帮 " + charName + " 拆解" }
            ].map(function (tab) {
              var active = mode === tab.key;
              return h(
                "button",
                {
                  key: tab.key,
                  type: "button",
                  onClick: function () { setMode(tab.key); },
                  style: {
                    padding: "7px 8px",
                    borderRadius: "999px",
                    border: active ? "1.6px solid #1B2845" : "1.4px solid #C85A32",
                    background: active ? "#1B2845" : "#FBF7EC",
                    color: active ? "#FBF7EC" : "#1B2845",
                    fontSize: "11.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                    boxShadow: active ? "2px 2px 0 #E86A33" : "none"
                  }
                },
                tab.label
              );
            })
          ),

        // 2. 第一排两栏：PRE-LAUNCH PAD + FUEL GAUGE
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "minmax(0, 1.08fr) minmax(0, 0.92fr)", gap: "10px", marginBottom: "11px" } },
          // 左：PRE-LAUNCH PAD（沧海一刻未完成习惯待救队列）
          PanelBox(h, {}, [
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.5px", marginBottom: "7px" } },
              h("span", null, "PRE-LAUNCH PAD"),
              SvgKeyIcon(h)
            ),
            h(
              "div",
              { style: { fontSize: "9.5px", color: "#7A5B47", textAlign: "center", marginBottom: "6px" } },
              "沧海一刻待救队列（" + prelaunch.length + "）"
            ),
            prelaunch.length === 0
              ? h(
                  "div",
                  { style: { fontSize: "10.5px", color: "#8C7B6B", lineHeight: 1.55, textAlign: "center", padding: "12px 2px" } },
                  "暂无待救习惯。可在「沧海一刻」点选未完成/摸鱼/翻车日期，点击同步到此。"
                )
              : h(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: "5px", maxHeight: "108px", overflowY: "auto" } },
                  prelaunch.map(function (it) {
                    var isLoaded = activeSourceHabit && activeSourceHabit.dedupKey === it.dedupKey;
                    return h(
                      "div",
                      {
                        key: it.dedupKey,
                        onClick: function () { handlePromotePrelaunch(it); },
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "4px 5px",
                          borderRadius: "7px",
                          background: isLoaded ? "#FCE8D8" : "#F5EFE2",
                          border: isLoaded ? "1px solid #C85A32" : "1px solid #E2D7C3",
                          cursor: "pointer"
                        }
                      },
                      // 复古拨动开关图形
                      h(
                        "span",
                        {
                          style: {
                            width: "18px",
                            height: "10px",
                            borderRadius: "999px",
                            border: "1.2px solid #1B2845",
                            background: isLoaded ? "#E86A33" : "#D6CFC0",
                            position: "relative",
                            flexShrink: 0
                          }
                        },
                        h("span", {
                          style: {
                            position: "absolute",
                            top: "1px",
                            left: isLoaded ? "9px" : "1px",
                            width: "6px",
                            height: "6px",
                            borderRadius: "50%",
                            background: "#1B2845"
                          }
                        })
                      ),
                      h(
                        "div",
                        { style: { flex: 1, minWidth: 0 } },
                        h(
                          "div",
                          { style: { fontSize: "10.5px", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } },
                          (it.ownerRole === "char" ? charName + "·" : "我·") + it.habitName
                        ),
                        h(
                          "div",
                          { style: { fontSize: "9px", color: "#8C5B44" } },
                          it.date.slice(5) + " " + statusTextCN(it.originStatus)
                        )
                      ),
                      h(
                        "button",
                        {
                          type: "button",
                          onClick: function (e) {
                            e.stopPropagation();
                            setPrelaunch(removePrelaunchItem(charId, it.dedupKey));
                          },
                          style: { border: "none", background: "transparent", color: "#9C8978", fontSize: "12px", cursor: "pointer", padding: "0 2px" }
                        },
                        "×"
                      )
                    );
                  })
                )
          ]),

          // 右：FUEL GAUGE（能量与完成率仪表盘）
          PanelBox(h, { style: { display: "flex", flexDirection: "column", justifyContent: "space-between" } }, [
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.5px" } },
              h("span", null, "FUEL GAUGE")
            ),
            SvgFuelGauge(h, fuelPercent),
            h(
              "div",
              { style: { fontSize: "9.5px", textAlign: "center", color: "#6E5B4C", marginTop: "2px" } },
              totalSteps > 0 ? ("已点亮 " + doneSteps + " / " + totalSteps + " 步") : "待命充能中"
            )
          ])
        ),

        // 3. 第二排全宽：PRIMARY MISSIONS（核心拆解步骤区）
        PanelBox(h, { style: { marginBottom: "11px" } }, [
          h(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", fontSize: "12px", fontWeight: 900, letterSpacing: "0.8px", marginBottom: "8px" } },
            SvgMiniRocket(h),
            h("span", null, "PRIMARY MISSIONS"),
            SvgMiniRocket(h)
          ),

          !currentMission
            ? h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "8px" } },
                activeSourceHabit &&
                  h(
                    "div",
                    {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "5px 9px",
                        borderRadius: "8px",
                        background: "#FCE8D8",
                        border: "1px dashed #C85A32",
                        fontSize: "10.5px",
                        color: "#8E3A1E"
                      }
                    },
                    h("span", null, "关联沧海一刻：" + activeSourceHabit.habitName + "（" + activeSourceHabit.date + "）· 完成后自动回写"),
                    h(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setActiveSourceHabit(null); },
                        style: { border: "none", background: "transparent", color: "#8E3A1E", fontWeight: 700, cursor: "pointer" }
                      },
                      "解除"
                    )
                  ),
                h("input", {
                  type: "text",
                  value: taskName,
                  onChange: function (e) { setTaskName(e.target.value); },
                  placeholder: mode === "user_helps_char" ? ("帮 " + charName + " 拆解什么任务 / 习惯？") : "输入你想攻克的任务或习惯…",
                  style: {
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "8px 10px",
                    borderRadius: "9px",
                    border: "1.3px solid #1B2845",
                    background: "#FFFDF7",
                    fontSize: "12.5px",
                    color: "#1B2845",
                    outline: "none"
                  }
                }),
                h("textarea", {
                  value: taskDesc,
                  onChange: function (e) { setTaskDesc(e.target.value); },
                  placeholder: mode === "user_helps_char"
                    ? ("写一点背景或要求，方便等会儿 " + charName + " 照着执行…")
                    : ("简述目前卡住的地方，方便 " + charName + " 帮你拆成小步…"),
                  style: {
                    width: "100%",
                    boxSizing: "border-box",
                    height: "56px",
                    resize: "none",
                    padding: "7px 10px",
                    borderRadius: "9px",
                    border: "1.2px solid #B7A992",
                    background: "#FFFDF7",
                    fontSize: "12px",
                    color: "#1B2845",
                    outline: "none"
                  }
                }),

                // 我帮 TA 拆模式：用户可编辑步骤列表
                mode === "user_helps_char" &&
                  h(
                    "div",
                    { style: { display: "flex", flexDirection: "column", gap: "6px" } },
                    h(
                      "div",
                      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11px", fontWeight: 700 } },
                      h("span", null, "为 " + charName + " 定制执行步骤："),
                      h(
                        "button",
                        {
                          type: "button",
                          disabled: busy,
                          onClick: handleGenerateDraft,
                          style: {
                            border: "1px solid #C85A32",
                            background: "#FFF4EB",
                            color: "#B54B27",
                            borderRadius: "999px",
                            padding: "2px 9px",
                            fontSize: "10.5px",
                            fontWeight: 700,
                            cursor: busy ? "not-allowed" : "pointer"
                          }
                        },
                        busy ? "拟定中…" : "一键拟草案"
                      )
                    ),
                    customSteps.map(function (st, idx) {
                      return h(
                        "div",
                        { key: idx, style: { display: "flex", alignItems: "center", gap: "5px" } },
                        h(
                          "span",
                          {
                            style: {
                              width: "20px",
                              height: "20px",
                              borderRadius: "50%",
                              background: "#F2C94C",
                              border: "1.3px solid #1B2845",
                              fontSize: "10.5px",
                              fontWeight: 900,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0
                            }
                          },
                          String(idx + 1)
                        ),
                        h("input", {
                          type: "text",
                          value: st.title,
                          onChange: function (e) {
                            var val = e.target.value;
                            setCustomSteps(function (prev) {
                              return prev.map(function (x, i) { return i === idx ? Object.assign({}, x, { title: val }) : x; });
                            });
                          },
                          placeholder: "第 " + (idx + 1) + " 步做什么…",
                          style: {
                            flex: 1,
                            minWidth: 0,
                            padding: "5px 8px",
                            borderRadius: "8px",
                            border: "1px solid #B7A992",
                            background: "#FFFDF7",
                            fontSize: "11.5px",
                            outline: "none"
                          }
                        }),
                        h("input", {
                          type: "number",
                          min: 1,
                          max: 120,
                          value: st.minutes,
                          onChange: function (e) {
                            var val = Number(e.target.value) || 5;
                            setCustomSteps(function (prev) {
                              return prev.map(function (x, i) { return i === idx ? Object.assign({}, x, { minutes: val }) : x; });
                            });
                          },
                          style: {
                            width: "42px",
                            padding: "5px 4px",
                            borderRadius: "8px",
                            border: "1px solid #B7A992",
                            background: "#FFFDF7",
                            fontSize: "11px",
                            textAlign: "center",
                            outline: "none"
                          }
                        }),
                        h("span", { style: { fontSize: "10px", color: "#6E5B4C" } }, "m"),
                        customSteps.length > 1 &&
                          h(
                            "button",
                            {
                              type: "button",
                              onClick: function () {
                                setCustomSteps(function (prev) { return prev.filter(function (_, i) { return i !== idx; }); });
                              },
                              style: { border: "none", background: "transparent", color: "#9C8978", cursor: "pointer", fontSize: "13px" }
                            },
                            "×"
                          )
                      );
                    }),
                    customSteps.length < 7 &&
                      h(
                        "button",
                        {
                          type: "button",
                          onClick: function () {
                            setCustomSteps(function (prev) { return prev.concat([{ title: "", minutes: 10 }]); });
                          },
                          style: {
                            alignSelf: "flex-start",
                            border: "1px dashed #1B2845",
                            background: "transparent",
                            color: "#1B2845",
                            borderRadius: "999px",
                            padding: "2px 10px",
                            fontSize: "10.5px",
                            fontWeight: 700,
                            cursor: "pointer"
                          }
                        },
                        "+ 新增一步"
                      )
                  ),

                h(
                  "button",
                  {
                    type: "button",
                    disabled: busy,
                    onClick: mode === "user_helps_char" ? handleDispatchToChar : handleCharBreakdown,
                    style: {
                      width: "100%",
                      padding: "10px",
                      borderRadius: "10px",
                      border: "1.6px solid #1B2845",
                      background: busy ? "#C8BFB0" : "#E86A33",
                      color: "#FFFDF7",
                      fontSize: "13px",
                      fontWeight: 900,
                      letterSpacing: "0.8px",
                      cursor: busy ? "not-allowed" : "pointer",
                      boxShadow: busy ? "none" : "2px 2px 0 #1B2845"
                    }
                  },
                  busy
                    ? (charName + " 正在精密筹划中…")
                    : mode === "user_helps_char"
                    ? ("派发方案给 " + charName + " 执行")
                    : ("呼叫 " + charName + " 启动任务拆解")
                )
              )
            : h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "7px" } },
                h(
                  "div",
                  {
                    style: {
                      background: "#F5EFE2",
                      border: "1px solid #D9CEB8",
                      borderRadius: "8px",
                      padding: "7px 10px"
                    }
                  },
                  h(
                    "div",
                    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" } },
                    h("span", { style: { fontSize: "13px", fontWeight: 900, color: "#1B2845" } }, currentMission.taskName),
                    h(
                      "span",
                      {
                        style: {
                          fontSize: "9.5px",
                          fontWeight: 800,
                          padding: "1.5px 7px",
                          borderRadius: "999px",
                          background: currentMission.mode === "user_helps_char" ? "#1B2845" : "#E86A33",
                          color: "#FBF7EC",
                          flexShrink: 0
                        }
                      },
                      currentMission.mode === "user_helps_char" ? ("我帮 " + charName + " 拆") : (charName + " 帮我拆")
                    )
                  ),
                  h(
                    "div",
                    { style: { fontSize: "11px", color: "#5C4D42", marginTop: "3px", lineHeight: 1.5 } },
                    currentMission.greeting
                  )
                ),
                // 列头
                h(
                  "div",
                  { style: { display: "flex", justifyContent: "flex-end", fontSize: "9px", fontWeight: 900, letterSpacing: "0.6px", color: "#1B2845", paddingRight: "2px" } },
                  "LAUNCHED"
                ),
                currentMission.steps.map(function (step, idx) {
                  var isWorking = busyStepId === step.id;
                  return h(
                    "div",
                    { key: step.id, style: { display: "flex", flexDirection: "column", gap: "3px" } },
                    h(
                      "div",
                      {
                        onClick: function () { if (!step.isDone) handleStepLaunch(step); },
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "6px 8px",
                          borderRadius: "999px",
                          border: step.isDone ? "1.3px solid #5E9E76" : "1.4px solid #1B2845",
                          background: step.isDone ? "#EEF6F0" : "#FFFDF7",
                          cursor: step.isDone ? "default" : "pointer",
                          opacity: isWorking ? 0.65 : 1
                        }
                      },
                      h(
                        "span",
                        {
                          style: {
                            width: "22px",
                            height: "22px",
                            borderRadius: "50%",
                            background: step.isDone ? "#5E9E76" : "#F2C94C",
                            border: "1.4px solid #1B2845",
                            color: step.isDone ? "#FFFFFF" : "#1B2845",
                            fontSize: "11px",
                            fontWeight: 900,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0
                          }
                        },
                        String(idx + 1)
                      ),
                      h(
                        "div",
                        {
                          style: {
                            flex: 1,
                            minWidth: 0,
                            fontSize: "12px",
                            fontWeight: 700,
                            color: step.isDone ? "#6C7D72" : "#1B2845",
                            textDecoration: step.isDone ? "line-through" : "none"
                          }
                        },
                        isWorking ? (charName + " 正在执行中…") : step.title
                      ),
                      h(
                        "span",
                        { style: { fontSize: "10px", color: "#8C5B44", fontWeight: 700, flexShrink: 0 } },
                        "~" + step.minutes + "m"
                      ),
                      // LAUNCHED 圆形发射印章
                      h(
                        "span",
                        {
                          style: {
                            width: "22px",
                            height: "22px",
                            borderRadius: "50%",
                            border: "1.6px solid " + (step.isDone ? "#E86A33" : "#1B2845"),
                            background: step.isDone ? "#E86A33" : "transparent",
                            color: "#FFFDF7",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0
                          }
                        },
                        step.isDone &&
                          h(
                            "svg",
                            { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "#FFFDF7", strokeWidth: "3", strokeLinecap: "round", strokeLinejoin: "round" },
                            h("polyline", { points: "20 6 9 17 4 12" })
                          )
                      )
                    ),
                    step.charReport &&
                      h(
                        "div",
                        {
                          style: {
                            marginLeft: "28px",
                            padding: "5px 9px",
                            borderRadius: "8px",
                            background: "#F5EFE2",
                            borderLeft: "2.5px solid #C85A32",
                            fontSize: "11px",
                            color: "#4E4137",
                            lineHeight: 1.5
                          }
                        },
                        charName + " 汇报：" + step.charReport
                      )
                  );
                })
              )
        ]),

        // 4. 第三排两栏：BURN TIME + COMMS QUEUE
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "10px", marginBottom: "11px" } },
          // 左：BURN TIME（耗时记录表）
          PanelBox(h, {}, [
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.5px", marginBottom: "6px" } },
              h("span", null, "BURN TIME"),
              SvgStopwatch(h)
            ),
            h(
              "div",
              {
                style: {
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1.4fr) 34px 36px",
                  fontSize: "9px",
                  fontWeight: 900,
                  borderBottom: "1.4px solid #1B2845",
                  paddingBottom: "3px",
                  textAlign: "center"
                }
              },
              h("span", { style: { textAlign: "left" } }, "TASK"),
              h("span", null, "EST"),
              h("span", null, "ACT")
            ),
            !currentMission || currentMission.steps.length === 0
              ? h("div", { style: { fontSize: "10px", color: "#9C8978", textAlign: "center", padding: "14px 0" } }, "启动任务后记录耗时")
              : h(
                  "div",
                  { style: { display: "flex", flexDirection: "column", maxHeight: "104px", overflowY: "auto" } },
                  currentMission.steps.map(function (st, idx) {
                    return h(
                      "div",
                      {
                        key: st.id,
                        style: {
                          display: "grid",
                          gridTemplateColumns: "minmax(0, 1.4fr) 34px 36px",
                          alignItems: "center",
                          fontSize: "10px",
                          padding: "4px 0",
                          borderBottom: "1px solid #E5DAC4"
                        }
                      },
                      h("span", { style: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingRight: "3px" } }, (idx + 1) + "." + st.title),
                      h("span", { style: { textAlign: "center", color: "#6E5B4C" } }, st.minutes + "m"),
                      editingActId === st.id
                        ? h("input", {
                            type: "number",
                            autoFocus: true,
                            defaultValue: st.actualMinutes || st.minutes,
                            onBlur: function (e) { handleUpdateActualMinutes(st.id, e.target.value); },
                            onKeyDown: function (e) { if (e.key === "Enter") handleUpdateActualMinutes(st.id, e.target.value); },
                            style: { width: "32px", fontSize: "10px", textAlign: "center", border: "1px solid #C85A32", borderRadius: "4px" }
                          })
                        : h(
                            "span",
                            {
                              title: "点击修改实际耗时",
                              onClick: function () { if (st.isDone) setEditingActId(st.id); },
                              style: {
                                textAlign: "center",
                                fontWeight: 800,
                                color: st.isDone ? "#C85A32" : "#B5A894",
                                cursor: st.isDone ? "pointer" : "default"
                              }
                            },
                            st.actualMinutes != null ? (st.actualMinutes + "m") : "--"
                          )
                    );
                  })
                )
          ]),

          // 右：COMMS QUEUE（协同传讯栏）
          PanelBox(h, { style: { display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "6px" } }, [
            h(
              "div",
              null,
              h(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", fontSize: "11px", fontWeight: 900, letterSpacing: "0.5px", marginBottom: "6px" } },
                h("span", null, "COMMS QUEUE"),
                SvgRadioWave(h)
              ),
              h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "5px", maxHeight: "82px", overflowY: "auto" } },
                currentMission && currentMission.comms.length > 0
                  ? currentMission.comms.slice(-4).map(function (c, i) {
                      return h(
                        "div",
                        { key: i, style: { display: "flex", alignItems: "flex-start", gap: "4px", fontSize: "10px", lineHeight: 1.4, borderBottom: "1px solid #E5DAC4", paddingBottom: "3px" } },
                        h("span", { style: { fontWeight: 800, color: c.sender === "我" ? "#48899B" : "#C85A32", flexShrink: 0 } }, c.sender + ":"),
                        h("span", { style: { color: "#3A312A", minWidth: 0, wordBreak: "break-word" } }, c.text)
                      );
                    })
                  : h("div", { style: { fontSize: "10px", color: "#9C8978", textAlign: "center", padding: "10px 0" } }, "波段畅通，随时呼叫 " + charName)
              )
            ),
            h(
              "div",
              { style: { display: "flex", gap: "4px" } },
              h("input", {
                type: "text",
                value: commsInput,
                onChange: function (e) { setCommsInput(e.target.value); },
                onKeyDown: function (e) { if (e.key === "Enter") handleSendComms(); },
                placeholder: "呼叫/打气…",
                style: {
                  flex: 1,
                  minWidth: 0,
                  padding: "4px 6px",
                  borderRadius: "6px",
                  border: "1px solid #B7A992",
                  background: "#FFFDF7",
                  fontSize: "10px",
                  outline: "none"
                }
              }),
              h(
                "button",
                {
                  type: "button",
                  disabled: commsBusy,
                  onClick: handleSendComms,
                  style: {
                    border: "1px solid #1B2845",
                    background: "#1B2845",
                    color: "#FBF7EC",
                    borderRadius: "6px",
                    padding: "4px 7px",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: commsBusy ? "not-allowed" : "pointer",
                    flexShrink: 0
                  }
                },
                commsBusy ? "…" : "发送"
              )
            )
          ])
        ),

        // 5. 底部：RE-ENTRY RESTART（重燃发射 / 圆满回写归档 + 履历抽屉）
        PanelBox(h, {}, [
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "12px" } },
            h(
              "button",
              {
                type: "button",
                onClick: handleRelaunchOrCancel,
                style: {
                  width: "60px",
                  height: "60px",
                  borderRadius: "50%",
                  border: "4px solid " + (allStepsDone ? "#5E9E76" : "#E86A33"),
                  boxShadow: "0 0 0 1.5px #1B2845",
                  background: allStepsDone ? "#EEF6F0" : "#FFFDF7",
                  color: "#1B2845",
                  fontSize: "9.5px",
                  fontWeight: 900,
                  letterSpacing: "0.4px",
                  cursor: "pointer",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  lineHeight: 1.2
                }
              },
              allStepsDone ? "圆满\n归档" : "RELAUNCH"
            ),
            h(
              "div",
              { style: { flex: 1, minWidth: 0 } },
              h("div", { style: { fontSize: "11.5px", fontWeight: 900, letterSpacing: "0.6px" } }, "RE-ENTRY RESTART"),
              h(
                "div",
                { style: { fontSize: "10.5px", color: "#6E5B4C", marginTop: "3px" } },
                "RE-ENTRY TIME: 预估 " + totalEstMin + "m / 实耗 " + totalActMin + "m"
              ),
              h(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "8px", marginTop: "6px" } },
                h(
                  "button",
                  {
                    type: "button",
                    onClick: function () { setShowHistory(function (v) { return !v; }); },
                    style: {
                      border: "1px solid #1B2845",
                      background: "#F5EFE2",
                      color: "#1B2845",
                      borderRadius: "999px",
                      padding: "3px 10px",
                      fontSize: "10.5px",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  (showHistory ? "收起" : "查看") + "归档履历（" + history.length + "）"
                )
              )
            )
          ),
          showHistory &&
            h(
              "div",
              { style: { marginTop: "10px", paddingTop: "8px", borderTop: "1px dashed #C85A32", display: "flex", flexDirection: "column", gap: "6px", maxHeight: "150px", overflowY: "auto" } },
              history.length === 0
                ? h("div", { style: { fontSize: "11px", color: "#9C8978", textAlign: "center", padding: "8px 0" } }, "尚无任务归档记录")
                : history.slice(0, 20).map(function (rec) {
                    return h(
                      "div",
                      {
                        key: rec.id,
                        style: {
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          padding: "6px 8px",
                          borderRadius: "7px",
                          background: "#F5EFE2",
                          border: "1px solid #E2D7C3",
                          fontSize: "11px"
                        }
                      },
                      h(
                        "div",
                        { style: { minWidth: 0 } },
                        h("div", { style: { fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }, rec.taskName),
                        h("div", { style: { fontSize: "9.5px", color: "#8C7B6B" } }, rec.completedAt || "")
                      ),
                      h(
                        "span",
                        {
                          style: {
                            fontSize: "9.5px",
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: "999px",
                            background: rec.status === "completed" ? "#E2F1E6" : "#F3E5E2",
                            color: rec.status === "completed" ? "#3F7655" : "#A64B38",
                            flexShrink: 0
                          }
                        },
                        rec.status === "completed" ? "已圆满" : "已中止"
                      )
                    );
                  })
            )
        ])
      )
    );
  }

  return {
    normalizeMissionRecord: normalizeMissionRecord,
    computeFuelAngle: computeFuelAngle,
    listPrelaunchQueue: listPrelaunchQueue,
    syncHabitToPrelaunch: syncHabitToPrelaunch,
    removePrelaunchItem: removePrelaunchItem,
    writeBackHabitDone: writeBackHabitDone,
    generateBreakdownForUser: generateBreakdownForUser,
    generateDraftForChar: generateDraftForChar,
    runCharExecuteStep: runCharExecuteStep,
    requestCommsEncouragement: requestCommsEncouragement,
    MissionControlModal: MissionControlModal
  };
});

