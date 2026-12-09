(function (global) {
  "use strict";

  var BOOKS_KEY_PREFIX = "tavern_novel_books_";
  var PREF_KEY = "tavern_novel_reader_pref_v1";

  var THEMES = {
    paper: {
      name: "宣纸",
      bg: "#FBF8F1",
      card: "#F4EFE4",
      text: "#2F2B25",
      subText: "#8A8174",
      quoteColor: "#6B3F1D",
      userBorder: "#8EA89A",
      userBg: "rgba(90, 125, 108, 0.06)",
      border: "#E8E0D0",
      accent: "#9B6D38",
      inputBg: "#FFFFFF"
    },
    parchment: {
      name: "羊皮",
      bg: "#F3EBD8",
      card: "#EAE0C8",
      text: "#3A2D20",
      subText: "#84725B",
      quoteColor: "#7A4318",
      userBorder: "#9E8259",
      userBg: "rgba(158, 130, 89, 0.08)",
      border: "#DDD0B4",
      accent: "#8E5E2A",
      inputBg: "#FAF5E8"
    },
    ink: {
      name: "墨玉",
      bg: "#17191D",
      card: "#202329",
      text: "#D5D1C8",
      subText: "#8A877F",
      quoteColor: "#E8C78A",
      userBorder: "#6C8C7C",
      userBg: "rgba(108, 140, 124, 0.12)",
      border: "#2C3038",
      accent: "#CFA660",
      inputBg: "#23272E"
    }
  };

  function buildCandidateIds(chatId) {
    var ids = [];
    if (chatId === undefined || chatId === null || chatId === "") return ids;
    ids.push(chatId);
    var s = String(chatId);
    if (ids.indexOf(s) === -1) ids.push(s);
    if (/^\d+$/.test(s)) {
      var n = Number(s);
      if (!isNaN(n) && ids.indexOf(n) === -1) ids.push(n);
    }
    return ids;
  }

  function idbGet(store, key) {
    return new Promise(function (resolve) {
      try {
        var req = store.get(key);
        req.onsuccess = function () { resolve(req.result ? req.result.value : undefined); };
        req.onerror = function () { resolve(undefined); };
      } catch (e) { resolve(undefined); }
    });
  }

  function idbPut(store, obj) {
    return new Promise(function (resolve, reject) {
      try {
        var req = store.put(obj);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function (err) { reject(err); };
      } catch (e) { reject(e); }
    });
  }

  // ==================== 1. 书卷存储与 Swipes 纯函数 ====================
  function createNewBook(opts) {
    var title = (opts && opts.title && String(opts.title).trim()) || "新卷 · 线下长篇";
    var prelude = (opts && opts.preludeText && String(opts.preludeText).trim()) || "";
    var entries = [];
    if (prelude) {
      entries.push({
        id: "ent_pre_" + Date.now(),
        role: "prelude",
        swipes: [prelude],
        activeSwipe: 0,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      });
    }
    return {
      id: "book_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      title: title,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      authorNote: "",
      targetWords: 1000,
      antiGodmod: true,
      activePresetId: "",
      entries: entries
    };
  }

  function getActiveSwipeText(entry) {
    if (!entry) return "";
    if (Array.isArray(entry.swipes) && entry.swipes.length > 0) {
      var idx = typeof entry.activeSwipe === "number" ? entry.activeSwipe : 0;
      if (idx < 0) idx = 0;
      if (idx >= entry.swipes.length) idx = entry.swipes.length - 1;
      return String(entry.swipes[idx] || "");
    }
    return String(entry.text || "");
  }

  function addSwipeToEntry(entry, newText) {
    var list = Array.isArray(entry.swipes) ? entry.swipes.slice() : [String(entry.text || "")];
    list.push(String(newText || "").trim());
    return Object.assign({}, entry, {
      swipes: list,
      activeSwipe: list.length - 1,
      _undoText: undefined
    });
  }

  function switchEntrySwipe(entry, delta) {
    var list = Array.isArray(entry.swipes) ? entry.swipes : [];
    if (list.length <= 1) return entry;
    var cur = typeof entry.activeSwipe === "number" ? entry.activeSwipe : 0;
    var next = (cur + delta + list.length) % list.length;
    return Object.assign({}, entry, { activeSwipe: next, _undoText: undefined });
  }

  function appendContinueToEntry(entry, contText) {
    var list = Array.isArray(entry.swipes) ? entry.swipes.slice() : [String(entry.text || "")];
    var idx = typeof entry.activeSwipe === "number" ? entry.activeSwipe : 0;
    if (idx < 0 || idx >= list.length) idx = list.length - 1;
    var prevText = String(list[idx] || "");
    var addition = String(contText || "").trim();
    if (!addition) return entry;
    var sep = (prevText && !/[，。！？、…—\n]$/.test(prevText) && !/^[，。！？、…—]/.test(addition)) ? "\n" : "";
    list[idx] = prevText + sep + addition;
    return Object.assign({}, entry, {
      swipes: list,
      activeSwipe: idx,
      _undoText: prevText
    });
  }

  function editEntryText(entry, newText) {
    var list = Array.isArray(entry.swipes) ? entry.swipes.slice() : [String(entry.text || "")];
    var idx = typeof entry.activeSwipe === "number" ? entry.activeSwipe : 0;
    if (idx < 0 || idx >= list.length) idx = Math.max(0, list.length - 1);
    list[idx] = String(newText || "");
    return Object.assign({}, entry, { swipes: list, activeSwipe: idx });
  }

  function buildChatPreludeText(messages, charName, userName, count) {
    var list = Array.isArray(messages) ? messages : [];
    var limit = count || 10;
    var valid = list.filter(function (m) {
      return m && !m.recalled && !m.tap && typeof m.text === "string" && m.text.trim() &&
        (!m.type || m.type === "text" || m.type === "narration");
    });
    if (valid.length === 0) return "";
    var tail = valid.slice(-limit);
    return tail.map(function (m) {
      var clean = m.text.replace(/\[发表情\s*[:：][^\]]+\]/g, "").trim();
      if (m.type === "narration") return clean;
      return (m.isMe ? (userName || "我") : (charName || "对方")) + "：「" + clean + "」";
    }).filter(Boolean).join("\n");
  }

  async function loadNovelBooks(chatId) {
    var candidates = buildCandidateIds(chatId);
    if (candidates.length === 0 || typeof global.openDB !== "function") return [];
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readonly");
      var store = tx.objectStore("user_settings");
      for (var i = 0; i < candidates.length; i++) {
        var val = await idbGet(store, BOOKS_KEY_PREFIX + candidates[i]);
        if (Array.isArray(val) && val.length > 0) return val;
      }
    } catch (e) {
      console.error("[TavernNovelModeEngine] loadNovelBooks failed:", e);
    }
    return [];
  }

  async function saveNovelBooks(chatId, books) {
    if (chatId === undefined || chatId === null || chatId === "" || typeof global.openDB !== "function") return false;
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readwrite");
      var store = tx.objectStore("user_settings");
      await idbPut(store, { key: BOOKS_KEY_PREFIX + chatId, value: books });
      return true;
    } catch (e) {
      console.error("[TavernNovelModeEngine] saveNovelBooks failed:", e);
      return false;
    }
  }

  function loadReaderPref() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(PREF_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        return {
          theme: THEMES[p.theme] ? p.theme : "paper",
          fontSize: (p.fontSize >= 13 && p.fontSize <= 22) ? p.fontSize : 16
        };
      }
    } catch (e) { }
    return { theme: "paper", fontSize: 16 };
  }

  function saveReaderPref(pref) {
    try {
      if (global.localStorage && pref) {
        global.localStorage.setItem(PREF_KEY, JSON.stringify(pref));
      }
    } catch (e) { }
  }

  // ==================== 2. 长文小说 Prompt 组装器（完整继承人设/世界书/记忆/酒馆预设/作者注释） ====================
  function buildSlidingNovelContext(entries, mode, targetIndex) {
    var list = Array.isArray(entries) ? entries : [];
    var slice = (mode === "swipe" && typeof targetIndex === "number")
      ? list.slice(0, targetIndex)
      : (mode === "continue" && typeof targetIndex === "number")
        ? list.slice(0, targetIndex + 1)
        : list.slice();

    if (slice.length === 0) return "（本章刚刚开卷，尚未落笔。）";

    var formatEntry = function (ent) {
      var txt = getActiveSwipeText(ent);
      if (ent.role === "prelude") return "【衔接前情】\n" + txt;
      if (ent.role === "user") return "【用户行动/发言】\n" + txt;
      return txt;
    };

    if (slice.length <= 9) {
      return slice.map(formatEntry).join("\n\n");
    }
    var head = formatEntry(slice[0]);
    var tail = slice.slice(-8).map(formatEntry).join("\n\n");
    var skipped = slice.length - 9;
    return "【开篇定调】\n" + head + "\n\n...（中间略去 " + skipped + " 段已演正文）...\n\n【近期正文（最近 8 段）】\n" + tail;
  }

  function buildTavernNovelPrompts(ctx) {
    var mode = (ctx && ctx.mode) || "normal"; // "normal" | "swipe" | "continue"
    var chatData = (ctx && ctx.chatData) || {};
    var myPersona = (ctx && ctx.myPersona) || null;
    var worldContext = (ctx && ctx.worldContext) || "";
    var memoryContext = (ctx && ctx.memoryContext) || "";
    var book = (ctx && ctx.book) || createNewBook({});
    var activePreset = (ctx && ctx.activePreset) || null;
    var targetEntryIndex = ctx && ctx.targetEntryIndex;

    var charName = chatData.name || "对方";
    var userName = (chatData.profile && chatData.profile.userNickname) || (myPersona && myPersona.name) || "我";
    var profile = chatData.profile || {};
    var targetWords = book.targetWords || 1000;

    var charLines = [
      "角色姓名：" + charName + (chatData.id ? "（ID: " + chatData.id + "）" : "")
    ];
    if (profile.mbti) charLines.push("MBTI：" + profile.mbti);
    if (profile.constellation || profile.zodiac) charLines.push("星座：" + (profile.constellation || profile.zodiac));
    if (profile.style) charLines.push("语言风格：" + profile.style);
    if (profile.personality) charLines.push("性格特点：" + profile.personality);
    if (profile.background) charLines.push("个人背景：" + profile.background);

    var userLines = ["用户称呼：" + userName];
    if (myPersona) {
      if (myPersona.personality) userLines.push("性格设定：" + myPersona.personality);
      if (myPersona.background) userLines.push("身份背景：" + myPersona.background);
    }

    var compiledPreset = "";
    if (activePreset && global.SanqianCosmosConfigEngine && typeof global.SanqianCosmosConfigEngine.compilePresetText === "function") {
      compiledPreset = global.SanqianCosmosConfigEngine.compilePresetText(activePreset, {
        charName: charName,
        userName: userName
      });
    }

    var sysParts = [
      "你是一位功底深厚的长篇小说作家与沉浸式角色扮演（SillyTavern 风格）叙事大师。",
      "请直接输出高质量的中文文学长篇正文（段落自然换行、对话使用中文引号「」或“”，无需 JSON、无需 Markdown 标题、无需括号套动作、无需任何场外解释）。"
    ];
    if (compiledPreset) {
      sysParts.push("\n【激活的酒馆文风与写作预设：" + activePreset.name + "】\n" + compiledPreset);
    }

    var userParts = [];
    if (worldContext && String(worldContext).trim()) {
      userParts.push("【世界书设定】\n" + String(worldContext).trim().slice(0, 2600));
    }
    if (memoryContext && String(memoryContext).trim()) {
      userParts.push("【记忆胶囊与共同回忆】\n" + String(memoryContext).trim().slice(0, 1800));
    }
    userParts.push("【角色完整设定】\n" + charLines.join("\n"));
    userParts.push("【用户设定】\n" + userLines.join("\n"));

    var storyCtx = buildSlidingNovelContext(book.entries, mode, targetEntryIndex);
    userParts.push("【当前长篇正文上下文】\n" + storyCtx);

    var rules = [
      "【写作要求】",
      "1. 沉浸小说体：将环境光影、感官细节、微表情、肢体动作、内心潜台词与角色台词自然融合为连贯流畅的文学段落。",
      "2. 严格贴合人设：角色【" + charName + "】的言行举止、语气用词、情绪反应必须 100% 贴合其性格、MBTI 与语言风格。"
    ];
    if (book.antiGodmod !== false) {
      rules.push("3. 【禁止抢写用户（严禁代演）】：绝对不要替用户（" + userName + "）说话、做决定或擅自描写用户的心理活动；请只聚焦环境与角色【" + charName + "】自身的反应，把互动空间留给用户。");
    }
    if (mode === "continue") {
      rules.push("4. 【无缝续写模式】：请紧接着上文最后一个字/句子无缝往下续写约 " + Math.round(targetWords * 0.65) + " 字，绝对不要重复上文已经写过的内容，不要重新开头。");
    } else if (mode === "swipe") {
      rules.push("4. 【重抽新演绎版本】：请基于上文，换一种更有张力或更细腻的叙事切入点与情绪层次，重新撰写约 " + targetWords + " 字的全新正文段落。");
    } else {
      rules.push("4. 【篇幅要求】：请顺着上文与用户的最新行动，细腻推进剧情，本次输出约 " + targetWords + " 字（节奏舒缓自然，切忌仓促跳过过程）。");
    }
    userParts.push(rules.join("\n"));

    if (book.authorNote && String(book.authorNote).trim()) {
      userParts.push("【作者注释 / 导演指令（最高优先级，仅指导本段写作方向，切勿照抄进正文）】\n" + String(book.authorNote).trim());
    }

    return {
      sysPrompt: sysParts.join("\n"),
      userPrompt: userParts.join("\n\n")
    };
  }

  function callLLMNovel(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("请先在设置中配置 API 接口"));
        return;
      }
      global.sendToLLM(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        null,
        function (reply) {
          var clean = String(reply || "").replace(/^```[\w]*\n?|\n?```$/g, "").trim();
          resolve(clean);
        },
        function (err) {
          reject(new Error((err && err.message) || String(err || "生成失败，请重试")));
        }
      );
    });
  }

  // ==================== 3. 极简手绘 SVG 图标（0 Emoji） ====================
  function renderBookSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 14,
        height: size || 14,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      React.createElement("path", { d: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16z" }),
      React.createElement("path", { d: "M4 18.5A2.5 2.5 0 0 1 6.5 16H20" }),
      React.createElement("line", { x1: "9", y1: "8", x2: "16", y2: "8" }),
      React.createElement("line", { x1: "9", y1: "11.5", x2: "14.5", y2: "11.5" })
    );
  }

  function renderFeatherSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 14,
        height: size || 14,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      React.createElement("path", { d: "M20.2 3.8a5.5 5.5 0 0 0-7.8 0L5 11.2V19h7.8l7.4-7.4a5.5 5.5 0 0 0 0-7.8z" }),
      React.createElement("line", { x1: "16", y1: "8", x2: "4", y2: "20" })
    );
  }

  // ==================== 4. 私聊设置内入口 & 顶栏芯片 ====================
  function TavernNovelPreferenceBlock(props) {
    var React = global.React;
    if (!React) return null;

    var settings = props.settings || {};
    var onChange = props.onChange;
    var onEnterNovel = props.onEnterNovel;
    var enabled = Boolean(settings.offlineTavernEnabled);

    return React.createElement(
      "div",
      {
        style: {
          margin: "0 0 14px 0",
          padding: "12px 13px",
          borderRadius: "14px",
          border: "1px solid #D3DDD6",
          background: "linear-gradient(135deg, #F6FAF7 0%, #EEF4F0 100%)",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" } },
        React.createElement(
          "div",
          null,
          React.createElement(
            "div",
            { style: { fontSize: "13px", fontWeight: "bold", color: "#3C5749", display: "flex", alignItems: "center", gap: "5px" } },
            renderBookSvg(React, 14, "#5A7D6C"),
            React.createElement("span", null, "酒馆长文模式（SillyTavern 书卷）")
          ),
          React.createElement(
            "div",
            { style: { fontSize: "11px", color: "#6A7D72", marginTop: "2px" } },
            "独立全屏小说排版 · 多版本抽卡 Swipes · 无缝续写 · 作者注释，不弄乱气泡"
          )
        ),
        React.createElement(
          "label",
          { className: "toggle-switch", style: { flexShrink: 0 } },
          React.createElement("input", {
            type: "checkbox",
            className: "toggle-input",
            checked: enabled,
            onChange: function () {
              if (onChange) {
                onChange(Object.assign({}, settings, { offlineTavernEnabled: !enabled }));
              }
            }
          }),
          React.createElement("span", { className: "toggle-slider" })
        )
      ),
      React.createElement(
        "button",
        {
          type: "button",
          onClick: function () { if (onEnterNovel) onEnterNovel(); },
          style: {
            width: "100%",
            padding: "9px 12px",
            borderRadius: "10px",
            border: "1px solid #6E917F",
            background: "linear-gradient(135deg, #6A8E7C 0%, #4E7260 100%)",
            color: "#FFFDF8",
            fontSize: "12px",
            fontWeight: "bold",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            boxShadow: "0 2px 8px rgba(78, 114, 96, 0.22)"
          }
        },
        renderBookSvg(React, 14, "#FFFDF8"),
        React.createElement("span", null, "立即打开酒馆长文书卷")
      )
    );
  }

  function TavernNovelHeaderChip(props) {
    var React = global.React;
    if (!React) return null;
    return React.createElement(
      "button",
      {
        type: "button",
        title: "打开酒馆长文模式",
        onClick: function (e) {
          e.stopPropagation();
          if (props.onClick) props.onClick();
        },
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          padding: "4px 9px",
          borderRadius: "999px",
          border: "1px solid rgba(106, 142, 124, 0.6)",
          background: "linear-gradient(135deg, rgba(242, 248, 244, 0.94), rgba(230, 240, 234, 0.94))",
          color: "#3F6351",
          fontSize: "11px",
          fontWeight: "bold",
          cursor: "pointer",
          flexShrink: 0
        }
      },
      renderBookSvg(React, 12, "#4F7562"),
      React.createElement("span", null, "长文")
    );
  }

  // ==================== 5. 段落富文本排版（引号对白微调色温） ====================
  function renderParagraphWithQuotes(React, paragraph, quoteColor) {
    var parts = String(paragraph || "").split(/(「[^」]+」|“[^”]+”)/g);
    return parts.map(function (seg, i) {
      if (!seg) return null;
      if ((seg.charAt(0) === "「" && seg.charAt(seg.length - 1) === "」") ||
        (seg.charAt(0) === "“" && seg.charAt(seg.length - 1) === "”")) {
        return React.createElement("span", { key: i, style: { color: quoteColor, fontWeight: "500" } }, seg);
      }
      return React.createElement("span", { key: i }, seg);
    });
  }

  // ==================== 6. 全屏酒馆长文书卷视图（TavernNovelModeView） ====================
  function TavernNovelModeView(props) {
    var React = global.React;
    if (!React) return null;

    var chatData = props.chatData || {};
    var messages = Array.isArray(props.messages) ? props.messages : [];
    var myPersona = props.myPersona || null;
    var onClose = props.onClose;
    var onWriteBackSummary = props.onWriteBackSummary;

    var charName = chatData.name || "对方";
    var userName = (chatData.profile && chatData.profile.userNickname) || (myPersona && myPersona.name) || "我";

    var booksState = React.useState([]);
    var books = booksState[0];
    var setBooks = booksState[1];

    var activeBookIdState = React.useState("");
    var activeBookId = activeBookIdState[0];
    var setActiveBookId = activeBookIdState[1];

    var presetsState = React.useState([]);
    var stylePresets = presetsState[0];
    var setStylePresets = presetsState[1];

    var prefState = React.useState(loadReaderPref);
    var readerPref = prefState[0];
    var setReaderPref = prefState[1];

    var inputState = React.useState("");
    var userInput = inputState[0];
    var setUserInput = inputState[1];

    var noteOpenState = React.useState(false);
    var showAuthorNote = noteOpenState[0];
    var setShowAuthorNote = noteOpenState[1];

    var drawerOpenState = React.useState(false);
    var showSettingsDrawer = drawerOpenState[0];
    var setShowSettingsDrawer = drawerOpenState[1];

    var genState = React.useState(false);
    var isGenerating = genState[0];
    var setIsGenerating = genState[1];

    var elapsedState = React.useState(0);
    var elapsedSec = elapsedState[0];
    var setElapsedSec = elapsedState[1];

    var editingIdState = React.useState("");
    var editingId = editingIdState[0];
    var setEditingId = editingIdState[1];

    var editingTextState = React.useState("");
    var editingText = editingTextState[0];
    var setEditingText = editingTextState[1];

    var toastState = React.useState("");
    var toast = toastState[0];
    var setToast = toastState[1];

    var scrollEndRef = React.useRef(null);
    var hydratedRef = React.useRef(false);
    var genTokenRef = React.useRef(0);

    var showToast = function (msg) {
      setToast(msg);
      setTimeout(function () {
        setToast(function (cur) { return cur === msg ? "" : cur; });
      }, 2600);
    };

    // 加载书卷与共享酒馆文风预设库
    React.useEffect(function () {
      if (!chatData.id) return;
      var cancelled = false;
      hydratedRef.current = false;
      Promise.all([
        loadNovelBooks(chatData.id),
        (global.SanqianCosmosConfigEngine && global.SanqianCosmosConfigEngine.loadStylePresets)
          ? global.SanqianCosmosConfigEngine.loadStylePresets()
          : Promise.resolve([])
      ]).then(function (res) {
        if (cancelled) return;
        var loadedBooks = res[0];
        var loadedPresets = res[1];
        setStylePresets(loadedPresets || []);
        if (loadedBooks.length > 0) {
          setBooks(loadedBooks);
          setActiveBookId(loadedBooks[0].id);
        } else {
          var firstBook = createNewBook({
            title: "卷一 · 与" + charName + "的线下长篇",
            preludeText: buildChatPreludeText(messages, charName, userName, 8)
          });
          setBooks([firstBook]);
          setActiveBookId(firstBook.id);
          saveNovelBooks(chatData.id, [firstBook]);
        }
        hydratedRef.current = true;
      });
      return function () { cancelled = true; };
    }, [chatData.id]);

    // 生成耗时计时器
    React.useEffect(function () {
      if (!isGenerating) {
        setElapsedSec(0);
        return;
      }
      var t0 = Date.now();
      var timer = setInterval(function () {
        setElapsedSec(Math.floor((Date.now() - t0) / 1000));
      }, 500);
      return function () { clearInterval(timer); };
    }, [isGenerating]);

    var activeBook = books.find(function (b) { return b.id === activeBookId; }) || books[0] || null;

    var updateActiveBook = function (updater) {
      setBooks(function (prev) {
        var next = prev.map(function (b) {
          if (b.id !== (activeBook && activeBook.id)) return b;
          var updated = typeof updater === "function" ? updater(b) : Object.assign({}, b, updater);
          return Object.assign({}, updated, { updatedAt: Date.now() });
        });
        if (chatData.id && hydratedRef.current) {
          saveNovelBooks(chatData.id, next);
        }
        return next;
      });
    };

    var collectRuntimeContext = async function () {
      var worldCtx = "";
      if (typeof global.getWorldBookContext === "function") {
        try { worldCtx = await global.getWorldBookContext(); } catch (e) { }
      }
      var memCtx = "";
      try {
        var savedMem = JSON.parse(global.localStorage.getItem("t8_memory_config") || "{}");
        if (savedMem.memories && Array.isArray(savedMem.memories) && savedMem.memories.length > 0) {
          memCtx = savedMem.memories.slice(0, 6).map(function (m) {
            return (m.title ? m.title + "：" : "") + (m.content || m.text || "");
          }).filter(Boolean).join("\n");
        }
      } catch (e) { }
      return { worldContext: worldCtx, memoryContext: memCtx };
    };

    var triggerNovelGeneration = async function (mode, targetBook, targetEntryIndex) {
      if (!targetBook || isGenerating) return;
      var token = ++genTokenRef.current;
      setIsGenerating(true);
      try {
        var runtime = await collectRuntimeContext();
        var presetObj = targetBook.activePresetId
          ? stylePresets.find(function (p) { return p && p.id === targetBook.activePresetId; }) || null
          : null;
        var built = buildTavernNovelPrompts({
          mode: mode,
          chatData: chatData,
          myPersona: myPersona,
          worldContext: runtime.worldContext,
          memoryContext: runtime.memoryContext,
          book: targetBook,
          activePreset: presetObj,
          targetEntryIndex: targetEntryIndex
        });
        var reply = await callLLMNovel(built.sysPrompt, built.userPrompt);
        if (genTokenRef.current !== token) return;
        if (!reply) throw new Error("未生成有效正文");

        if (mode === "swipe" && typeof targetEntryIndex === "number") {
          updateActiveBook(function (b) {
            return Object.assign({}, b, {
              entries: b.entries.map(function (ent, idx) {
                return idx === targetEntryIndex ? addSwipeToEntry(ent, reply) : ent;
              })
            });
          });
        } else if (mode === "continue" && typeof targetEntryIndex === "number") {
          updateActiveBook(function (b) {
            return Object.assign({}, b, {
              entries: b.entries.map(function (ent, idx) {
                return idx === targetEntryIndex ? appendContinueToEntry(ent, reply) : ent;
              })
            });
          });
        } else {
          var aiEntry = {
            id: "ent_ai_" + Date.now(),
            role: "assistant",
            swipes: [reply],
            activeSwipe: 0,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          };
          updateActiveBook(function (b) {
            return Object.assign({}, b, { entries: b.entries.concat([aiEntry]) });
          });
          setTimeout(function () {
            scrollEndRef.current && scrollEndRef.current.scrollIntoView({ behavior: "smooth" });
          }, 80);
        }
      } catch (err) {
        if (genTokenRef.current === token) {
          showToast(err.message || "落墨失败，请重试");
        }
      } finally {
        if (genTokenRef.current === token) setIsGenerating(false);
      }
    };

    var handleSendOrAdvance = function () {
      if (!activeBook || isGenerating) return;
      var text = userInput.trim();
      if (text) {
        var userEntry = {
          id: "ent_u_" + Date.now(),
          role: "user",
          swipes: [text],
          activeSwipe: 0,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };
        var nextBook = Object.assign({}, activeBook, {
          entries: activeBook.entries.concat([userEntry])
        });
        setUserInput("");
        updateActiveBook(function () { return nextBook; });
        setTimeout(function () {
          scrollEndRef.current && scrollEndRef.current.scrollIntoView({ behavior: "smooth" });
        }, 50);
        triggerNovelGeneration("normal", nextBook);
      } else {
        triggerNovelGeneration("normal", activeBook);
      }
    };

    var handleExportTxt = function () {
      if (!activeBook) return;
      var lines = [activeBook.title, "=".repeat(24), ""];
      activeBook.entries.forEach(function (ent) {
        var txt = getActiveSwipeText(ent);
        if (ent.role === "prelude") lines.push("【前情衔接】\n" + txt + "\n");
        else if (ent.role === "user") lines.push("【" + userName + "】\n" + txt + "\n");
        else lines.push(txt + "\n");
      });
      var blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = (activeBook.title || "酒馆长文") + ".txt";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast("已导出 TXT 书卷");
    };

    var handleSummarizeToChat = async function () {
      if (!activeBook || activeBook.entries.length === 0 || isGenerating) return;
      if (typeof onWriteBackSummary !== "function") return;
      setIsGenerating(true);
      try {
        var fullText = activeBook.entries.map(function (e) { return getActiveSwipeText(e); }).join("\n\n").slice(-5000);
        var summary = await callLLMNovel(
          "你是一位精准的剧情记录官，擅长将长篇剧情凝练为 80~140 字的雅致纪要（纯文本，不要 Markdown）。",
          "请将以下与【" + charName + "】的长篇互动凝练为一段第三人称剧情纪要，保留关键事件、情感变化与承诺：\n\n" + fullText
        );
        onWriteBackSummary(activeBook.title, summary);
        showToast("已将本章纪要回写至私聊记录");
        setShowSettingsDrawer(false);
      } catch (err) {
        showToast(err.message || "纪要凝练失败");
      } finally {
        setIsGenerating(false);
      }
    };

    var theme = THEMES[readerPref.theme] || THEMES.paper;
    var totalWords = activeBook
      ? activeBook.entries.reduce(function (sum, e) { return sum + getActiveSwipeText(e).length; }, 0)
      : 0;

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9998,
          background: theme.bg,
          color: theme.text,
          display: "flex",
          flexDirection: "column",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', serif"
        }
      },
      // 顶栏
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "11px 14px",
            borderBottom: "1px solid " + theme.border,
            background: theme.bg,
            flexShrink: 0,
            gap: "8px"
          }
        },
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () { if (onClose) onClose(); },
            style: {
              padding: "5px 10px",
              borderRadius: "999px",
              border: "1px solid " + theme.border,
              background: theme.card,
              color: theme.text,
              fontSize: "12px",
              fontWeight: "bold",
              cursor: "pointer",
              flexShrink: 0
            }
          },
          "← 私聊"
        ),
        React.createElement(
          "div",
          { style: { minWidth: 0, flex: 1, textAlign: "center" } },
          React.createElement(
            "div",
            { style: { fontSize: "14px", fontWeight: "bold", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
            (activeBook && activeBook.title) || "酒馆长文"
          ),
          React.createElement(
            "div",
            { style: { fontSize: "10px", color: theme.subText, marginTop: "1px" } },
            charName + " · 全卷 " + totalWords + " 字 · 目标 " + ((activeBook && activeBook.targetWords) || 1000) + " 字/段"
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () {
                var order = ["paper", "parchment", "ink"];
                var nextTheme = order[(order.indexOf(readerPref.theme) + 1) % order.length];
                var nextPref = Object.assign({}, readerPref, { theme: nextTheme });
                setReaderPref(nextPref);
                saveReaderPref(nextPref);
              },
              style: {
                padding: "5px 9px",
                borderRadius: "999px",
                border: "1px solid " + theme.border,
                background: theme.card,
                color: theme.text,
                fontSize: "11px",
                cursor: "pointer"
              }
            },
            theme.name
          ),
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setShowSettingsDrawer(true); },
              style: {
                padding: "5px 10px",
                borderRadius: "999px",
                border: "1px solid " + theme.accent,
                background: theme.card,
                color: theme.accent,
                fontSize: "11px",
                fontWeight: "bold",
                cursor: "pointer"
              }
            },
            "书卷"
          )
        )
      ),
      toast && React.createElement(
        "div",
        {
          style: {
            position: "fixed",
            top: "58px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 10010,
            padding: "6px 14px",
            borderRadius: "999px",
            background: "rgba(32, 34, 38, 0.9)",
            color: "#F6E7C8",
            fontSize: "12px",
            fontWeight: "bold"
          }
        },
        toast
      ),
      // 正文长文书卷区
      React.createElement(
        "div",
        {
          className: "no-scrollbar",
          style: {
            flex: 1,
            overflowY: "auto",
            padding: "18px 18px 28px",
            maxWidth: "740px",
            width: "100%",
            margin: "0 auto"
          }
        },
        activeBook && activeBook.entries.length === 0 && React.createElement(
          "div",
          { style: { textAlign: "center", padding: "48px 16px", color: theme.subText, lineHeight: "1.8", fontSize: "13px" } },
          "卷首已备好。在下方写下你的开场动作或话语，或者留空直接点击「落墨续演」，让 " + charName + " 为本章落笔。"
        ),
        activeBook && activeBook.entries.map(function (ent, idx) {
          var txt = getActiveSwipeText(ent);
          var isEditing = editingId === ent.id;
          var swipeCount = Array.isArray(ent.swipes) ? ent.swipes.length : 1;
          var activeSwipeNum = (typeof ent.activeSwipe === "number" ? ent.activeSwipe : 0) + 1;
          var paragraphs = txt.split(/\n+/).filter(function (p) { return p.trim(); });

          return React.createElement(
            "div",
            {
              key: ent.id,
              style: {
                marginBottom: "22px",
                padding: ent.role === "user" ? "11px 14px" : ent.role === "prelude" ? "10px 13px" : "2px 0",
                borderLeft: ent.role === "user" ? "2.5px solid " + theme.userBorder : ent.role === "prelude" ? "2.5px solid " + theme.border : "none",
                background: ent.role === "user" ? theme.userBg : ent.role === "prelude" ? theme.card : "transparent",
                borderRadius: ent.role !== "assistant" ? "0 10px 10px 0" : "0"
              }
            },
            ent.role === "prelude" && React.createElement(
              "div",
              { style: { fontSize: "11px", color: theme.subText, fontWeight: "bold", marginBottom: "6px" } },
              "衔接私聊前情"
            ),
            ent.role === "user" && React.createElement(
              "div",
              { style: { fontSize: "11px", color: theme.subText, fontWeight: "bold", marginBottom: "5px" } },
              userName
            ),
            isEditing
              ? React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "8px" } },
                React.createElement("textarea", {
                  value: editingText,
                  onChange: function (e) { setEditingText(e.target.value); },
                  style: {
                    width: "100%",
                    minHeight: "140px",
                    padding: "10px",
                    borderRadius: "10px",
                    border: "1px solid " + theme.accent,
                    background: theme.inputBg,
                    color: theme.text,
                    fontSize: readerPref.fontSize + "px",
                    lineHeight: "1.8",
                    fontFamily: "inherit",
                    outline: "none"
                  }
                }),
                React.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "flex-end", gap: "8px" } },
                  React.createElement("button", {
                    type: "button",
                    onClick: function () { setEditingId(""); },
                    style: { padding: "5px 12px", borderRadius: "8px", border: "1px solid " + theme.border, background: theme.card, color: theme.subText, fontSize: "12px", cursor: "pointer" }
                  }, "取消"),
                  React.createElement("button", {
                    type: "button",
                    onClick: function () {
                      updateActiveBook(function (b) {
                        return Object.assign({}, b, {
                          entries: b.entries.map(function (x) { return x.id === ent.id ? editEntryText(x, editingText) : x; })
                        });
                      });
                      setEditingId("");
                    },
                    style: { padding: "5px 12px", borderRadius: "8px", border: "none", background: theme.accent, color: "#FFFDF8", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
                  }, "保存修改")
                )
              )
              : React.createElement(
                "div",
                { style: { fontSize: readerPref.fontSize + "px", lineHeight: "1.9", letterSpacing: "0.4px" } },
                paragraphs.map(function (para, pi) {
                  return React.createElement(
                    "p",
                    {
                      key: pi,
                      style: {
                        margin: "0 0 10px 0",
                        textIndent: ent.role === "assistant" ? "2em" : "0",
                        wordBreak: "break-word"
                      }
                    },
                    renderParagraphWithQuotes(React, para, theme.quoteColor)
                  );
                })
              ),
            // 段落操作栏（Swipes / 抽新版本 / 续写 / 编辑 / 删除）
            !isEditing && React.createElement(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "6px",
                  marginTop: "6px",
                  paddingTop: "6px",
                  borderTop: "1px dashed " + theme.border,
                  fontSize: "11px",
                  color: theme.subText
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "8px" } },
                React.createElement("span", null, txt.length + " 字"),
                ent.role === "assistant" && swipeCount > 1 && React.createElement(
                  "span",
                  { style: { display: "inline-flex", alignItems: "center", gap: "4px" } },
                  React.createElement("button", {
                    type: "button",
                    onClick: function () {
                      updateActiveBook(function (b) {
                        return Object.assign({}, b, {
                          entries: b.entries.map(function (x) { return x.id === ent.id ? switchEntrySwipe(x, -1) : x; })
                        });
                      });
                    },
                    style: { padding: "1px 6px", borderRadius: "6px", border: "1px solid " + theme.border, background: theme.card, color: theme.text, cursor: "pointer" }
                  }, "<"),
                  React.createElement("span", null, activeSwipeNum + "/" + swipeCount),
                  React.createElement("button", {
                    type: "button",
                    onClick: function () {
                      updateActiveBook(function (b) {
                        return Object.assign({}, b, {
                          entries: b.entries.map(function (x) { return x.id === ent.id ? switchEntrySwipe(x, 1) : x; })
                        });
                      });
                    },
                    style: { padding: "1px 6px", borderRadius: "6px", border: "1px solid " + theme.border, background: theme.card, color: theme.text, cursor: "pointer" }
                  }, ">")
                )
              ),
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "8px" } },
                ent.role === "assistant" && React.createElement("button", {
                  type: "button",
                  disabled: isGenerating,
                  onClick: function () { triggerNovelGeneration("swipe", activeBook, idx); },
                  style: { background: "none", border: "none", color: theme.accent, cursor: "pointer", fontSize: "11px", fontWeight: "bold", opacity: isGenerating ? 0.5 : 1 }
                }, "抽新版本"),
                ent.role === "assistant" && React.createElement("button", {
                  type: "button",
                  disabled: isGenerating,
                  onClick: function () { triggerNovelGeneration("continue", activeBook, idx); },
                  style: { background: "none", border: "none", color: theme.accent, cursor: "pointer", fontSize: "11px", fontWeight: "bold", opacity: isGenerating ? 0.5 : 1 }
                }, "续写"),
                React.createElement("button", {
                  type: "button",
                  onClick: function () { setEditingId(ent.id); setEditingText(txt); },
                  style: { background: "none", border: "none", color: theme.subText, cursor: "pointer", fontSize: "11px" }
                }, "编辑"),
                React.createElement("button", {
                  type: "button",
                  onClick: function () {
                    updateActiveBook(function (b) {
                      return Object.assign({}, b, { entries: b.entries.filter(function (x) { return x.id !== ent.id; }) });
                    });
                  },
                  style: { background: "none", border: "none", color: theme.subText, cursor: "pointer", fontSize: "11px" }
                }, "删除")
              )
            )
          );
        }),
        isGenerating && React.createElement(
          "div",
          {
            style: {
              padding: "12px 14px",
              borderRadius: "12px",
              background: theme.card,
              border: "1px solid " + theme.border,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "12px",
              color: theme.accent
            }
          },
          React.createElement("span", null, "正在落墨长篇正文 · 已耗时 " + elapsedSec + " 秒..."),
          React.createElement("button", {
            type: "button",
            onClick: function () { genTokenRef.current += 1; setIsGenerating(false); },
            style: { background: "none", border: "none", color: theme.subText, fontSize: "11px", cursor: "pointer" }
          }, "取消")
        ),
        React.createElement("div", { ref: scrollEndRef })
      ),
      // 底部：作者注释折叠条 + 写作输入区
      React.createElement(
        "div",
        {
          style: {
            borderTop: "1px solid " + theme.border,
            background: theme.card,
            padding: "10px 12px calc(10px + env(safe-area-inset-bottom, 0px))",
            flexShrink: 0
          }
        },
        showAuthorNote && activeBook && React.createElement(
          "div",
          { style: { marginBottom: "8px", padding: "9px 10px", borderRadius: "10px", background: theme.bg, border: "1px solid " + theme.border } },
          React.createElement("div", { style: { fontSize: "11px", fontWeight: "bold", color: theme.accent, marginBottom: "5px" } }, "作者注释 / 导演耳麦（仅指导下一段氛围与走向，不写入正文）"),
          React.createElement("textarea", {
            value: activeBook.authorNote || "",
            onChange: function (e) { updateActiveBook({ authorNote: e.target.value }); },
            placeholder: "例如：接下来雨势渐大，节奏放慢，多描写神态与潜台词，他表面嘴硬其实心疼...",
            style: {
              width: "100%",
              height: "56px",
              padding: "7px 9px",
              borderRadius: "8px",
              border: "1px solid " + theme.border,
              background: theme.inputBg,
              color: theme.text,
              fontSize: "12px",
              outline: "none",
              resize: "none",
              fontFamily: "inherit"
            }
          })
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "flex-end", gap: "8px", maxWidth: "740px", margin: "0 auto" } },
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setShowAuthorNote(!showAuthorNote); },
              style: {
                padding: "9px 10px",
                borderRadius: "10px",
                border: "1px solid " + (showAuthorNote || (activeBook && activeBook.authorNote) ? theme.accent : theme.border),
                background: theme.inputBg,
                color: showAuthorNote || (activeBook && activeBook.authorNote) ? theme.accent : theme.subText,
                fontSize: "11px",
                fontWeight: "bold",
                cursor: "pointer",
                flexShrink: 0
              }
            },
            "注释" + (activeBook && activeBook.authorNote && activeBook.authorNote.trim() ? " · 开" : "")
          ),
          React.createElement("textarea", {
            value: userInput,
            onChange: function (e) { setUserInput(e.target.value); },
            placeholder: "写下你的动作、神态或台词（留空直接点落墨可让 TA 顺势续演）...",
            disabled: isGenerating,
            style: {
              flex: 1,
              minHeight: "40px",
              maxHeight: "100px",
              padding: "9px 11px",
              borderRadius: "10px",
              border: "1px solid " + theme.border,
              background: theme.inputBg,
              color: theme.text,
              fontSize: "13px",
              lineHeight: "1.45",
              outline: "none",
              resize: "none",
              fontFamily: "inherit"
            }
          }),
          React.createElement(
            "button",
            {
              type: "button",
              disabled: isGenerating,
              onClick: handleSendOrAdvance,
              style: {
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "9px 13px",
                borderRadius: "10px",
                border: "none",
                background: theme.accent,
                color: "#FFFDF8",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: isGenerating ? "wait" : "pointer",
                opacity: isGenerating ? 0.55 : 1,
                flexShrink: 0
              }
            },
            renderFeatherSvg(React, 13, "#FFFDF8"),
            React.createElement("span", null, userInput.trim() ? "落墨" : "续演")
          )
        )
      ),
      // 书卷设置与篇章管理抽屉
      showSettingsDrawer && activeBook && React.createElement(
        "div",
        {
          onClick: function () { setShowSettingsDrawer(false); },
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 10006,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: {
              width: "100%",
              maxHeight: "78vh",
              overflowY: "auto",
              background: "#FDFCF8",
              color: "#3F4336",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "14px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement("h3", { style: { margin: 0, fontSize: "16px", fontWeight: "bold" } }, "酒馆书卷设置"),
            React.createElement("button", { type: "button", onClick: function () { setShowSettingsDrawer(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          // 期望字数档位
          React.createElement(
            "div",
            null,
            React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#7B7468", marginBottom: "6px" } }, "每段期望字数"),
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px" } },
              [
                { n: 500, label: "中篇 · 约500字" },
                { n: 1000, label: "长篇 · 约1000字" },
                { n: 1500, label: "史诗 · 约1500字" }
              ].map(function (opt) {
                var act = (activeBook.targetWords || 1000) === opt.n;
                return React.createElement("button", {
                  key: opt.n,
                  type: "button",
                  onClick: function () { updateActiveBook({ targetWords: opt.n }); },
                  style: {
                    flex: 1,
                    padding: "8px 6px",
                    borderRadius: "10px",
                    border: act ? "1.5px solid #5A7D6C" : "1px solid #E2DBD0",
                    background: act ? "#EFF6F2" : "#FAF8F4",
                    color: act ? "#3F6351" : "#6D675B",
                    fontSize: "11px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                }, opt.label);
              })
            )
          ),
          // 共享酒馆文风预设库选择
          React.createElement(
            "div",
            null,
            React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#7B7468", marginBottom: "6px" } }, "激活酒馆文风预设（与三千宇宙预设库共享）"),
            React.createElement(
              "div",
              { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
              React.createElement("button", {
                type: "button",
                onClick: function () { updateActiveBook({ activePresetId: "" }); },
                style: {
                  padding: "6px 10px",
                  borderRadius: "999px",
                  border: !activeBook.activePresetId ? "1.5px solid #5A7D6C" : "1px solid #E2DBD0",
                  background: !activeBook.activePresetId ? "#5A7D6C" : "#FAF8F4",
                  color: !activeBook.activePresetId ? "#FFF" : "#6D675B",
                  fontSize: "11px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, "默认文学风"),
              stylePresets.map(function (p) {
                var act = activeBook.activePresetId === p.id;
                return React.createElement("button", {
                  key: p.id,
                  type: "button",
                  onClick: function () { updateActiveBook({ activePresetId: p.id }); },
                  style: {
                    padding: "6px 10px",
                    borderRadius: "999px",
                    border: act ? "1.5px solid #5A7D6C" : "1px solid #E2DBD0",
                    background: act ? "#5A7D6C" : "#FAF8F4",
                    color: act ? "#FFF" : "#6D675B",
                    fontSize: "11px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                }, p.name);
              })
            )
          ),
          // 禁止抢写开关 + 字号调节
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: "10px", background: "#F8F6F0" } },
            React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#545849" } }, "禁止 AI 抢写用户台词与心理"),
            React.createElement("input", {
              type: "checkbox",
              checked: activeBook.antiGodmod !== false,
              onChange: function () { updateActiveBook({ antiGodmod: activeBook.antiGodmod === false }); },
              style: { accentColor: "#5A7D6C", width: "16px", height: "16px" }
            })
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: "10px", background: "#F8F6F0" } },
            React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#545849" } }, "正文字号"),
            React.createElement(
              "div",
              { style: { display: "flex", gap: "6px" } },
              [14, 16, 18].map(function (sz) {
                var act = readerPref.fontSize === sz;
                return React.createElement("button", {
                  key: sz,
                  type: "button",
                  onClick: function () {
                    var np = Object.assign({}, readerPref, { fontSize: sz });
                    setReaderPref(np);
                    saveReaderPref(np);
                  },
                  style: {
                    padding: "3px 10px",
                    borderRadius: "8px",
                    border: act ? "1px solid #5A7D6C" : "1px solid #DDD",
                    background: act ? "#5A7D6C" : "#FFF",
                    color: act ? "#FFF" : "#666",
                    fontSize: "11px",
                    cursor: "pointer"
                  }
                }, sz + "px");
              })
            )
          ),
          // 多篇章切换与新开一卷
          React.createElement(
            "div",
            null,
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } },
              React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#7B7468" } }, "本角色书卷列表（" + books.length + " 卷）"),
              React.createElement("button", {
                type: "button",
                onClick: function () {
                  var title = typeof global.prompt === "function" ? global.prompt("请输入新卷标题：", "卷" + (books.length + 1) + " · 新篇") : ("卷" + (books.length + 1));
                  if (title === null) return;
                  var nb = createNewBook({ title: title || ("卷" + (books.length + 1)) });
                  var nextList = [nb].concat(books);
                  setBooks(nextList);
                  setActiveBookId(nb.id);
                  saveNovelBooks(chatData.id, nextList);
                  showToast("已开启新卷");
                },
                style: { padding: "4px 10px", borderRadius: "8px", border: "1px solid #C8D8CE", background: "#F2F8F4", color: "#3F6351", fontSize: "11px", fontWeight: "bold", cursor: "pointer" }
              }, "+ 新开空白卷")
            ),
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px" } },
              books.map(function (b) {
                var act = b.id === activeBook.id;
                return React.createElement(
                  "div",
                  {
                    key: b.id,
                    onClick: function () { setActiveBookId(b.id); },
                    style: {
                      padding: "9px 11px",
                      borderRadius: "10px",
                      border: act ? "1.5px solid #5A7D6C" : "1px solid #EAE4D8",
                      background: act ? "#F2F8F4" : "#FAF8F4",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      cursor: "pointer"
                    }
                  },
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#3F4336" } }, b.title),
                  React.createElement("span", { style: { fontSize: "10px", color: "#8C8477" } }, b.entries.length + " 段")
                );
              })
            )
          ),
          // 回写私聊纪要 & 导出 TXT
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", marginTop: "4px" } },
            React.createElement("button", {
              type: "button",
              disabled: isGenerating,
              onClick: handleSummarizeToChat,
              style: {
                flex: 1,
                padding: "10px",
                borderRadius: "12px",
                border: "none",
                background: "#5A7D6C",
                color: "#FFF",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: "pointer"
              }
            }, "凝练本章纪要回写私聊"),
            React.createElement("button", {
              type: "button",
              onClick: handleExportTxt,
              style: {
                padding: "10px 14px",
                borderRadius: "12px",
                border: "1px solid #D5C8B0",
                background: "#F9F5EC",
                color: "#7C5A2B",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: "pointer"
              }
            }, "导出 TXT")
          )
        )
      )
    );
  }

  global.TavernNovelModeEngine = {
    THEMES: THEMES,
    createNewBook: createNewBook,
    getActiveSwipeText: getActiveSwipeText,
    addSwipeToEntry: addSwipeToEntry,
    switchEntrySwipe: switchEntrySwipe,
    appendContinueToEntry: appendContinueToEntry,
    editEntryText: editEntryText,
    buildChatPreludeText: buildChatPreludeText,
    loadNovelBooks: loadNovelBooks,
    saveNovelBooks: saveNovelBooks,
    buildTavernNovelPrompts: buildTavernNovelPrompts,
    TavernNovelPreferenceBlock: TavernNovelPreferenceBlock,
    TavernNovelHeaderChip: TavernNovelHeaderChip,
    TavernNovelModeView: TavernNovelModeView
  };
})(typeof window !== "undefined" ? window : globalThis);

