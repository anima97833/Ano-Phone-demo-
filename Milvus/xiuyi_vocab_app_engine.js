/**
 * Milvus/xiuyi_vocab_app_engine.js
 * 「绣衣词场」独立全屏背词应用 UI 引擎
 * 依赖：window.XiuyiVocabStoreEngine (Milvus/xiuyi_vocab_store_engine.js)
 *
 * 架构特性：
 * - 简约明亮奶油浅黄主导航页 + 底部 4 Tab 栏（词场 / 词库 / 演练 / 曲线）
 * - 经典背词页深度复刻图 1（森绿词头、声调核、四格掌握柱、三联发音/伴读/慢速、多维释义、笔记专区、注音例句、跟读麦克风、洗脑/下一词）
 * - 支持 JSON / TXT / MD / CSV 文件导入、自由粘贴实时预览、GitHub Raw JSON 在线拉取
 * - 内置单词训练（四选一/拼写）、单词游戏（词义连连看）与纯矢量 SVG 艾宾浩斯记忆曲线
 * - 全程 0 Emoji（极简手绘矢量 SVG），独立挂载根容器不污染宿主 React 树
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XiuyiVocabAppEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var ROOT_ID = "milvus-xiuyi-vocab-root";
  var CHAR_STORAGE_KEY = "milvus_xiuyi_vocab_char_id";
  var _reactRoot = null;
  var _isOpen = false;
  var _cachedVoices = [];

  // =========================================================================
  // 1. 单词标准发音、原生声线匹配与名士人设/多源上下文工具
  // =========================================================================
  function refreshVoices() {
    try {
      if (root.speechSynthesis && typeof root.speechSynthesis.getVoices === "function") {
        var list = root.speechSynthesis.getVoices();
        if (list && list.length) _cachedVoices = list;
      }
    } catch (_) { }
  }
  try {
    if (root.speechSynthesis) {
      refreshVoices();
      if (typeof root.speechSynthesis.addEventListener === "function") {
        root.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
      } else {
        root.speechSynthesis.onvoiceschanged = refreshVoices;
      }
    }
  } catch (_) { }

  // 严格获取可朗读词头：英文绝不念 IPA 音标 /.../; 日文仅在纯假名时念假名，否则念词头
  function getSpeakableText(wordObj) {
    if (!wordObj) return "";
    if (typeof wordObj === "string") return wordObj.trim();
    var w = String(wordObj.word || "").trim();
    var r = String(wordObj.reading || "").trim();
    var lang = wordObj.lang || "en";
    if (lang === "ja") {
      if (r && /^[\u3040-\u30FFー・\s]+$/.test(r)) return r;
      return w;
    }
    if (lang === "ko") {
      // 韩语汉字词（如 word="親戚", reading="친척"）优先朗读韩文谚文读音
      if (r && /[\uAC00-\uD7AF]/.test(r) && !/[\uAC00-\uD7AF]/.test(w)) return r;
      return w || r;
    }
    // 英语 / 其他：若 reading 含音标斜杠或方括号或与英文词不同，一律强制读 word 本体
    if (!w) return r.replace(/[\/\[\]]/g, "").trim();
    return w;
  }

  function pickNativeVoice(lang) {
    refreshVoices();
    if (!_cachedVoices.length) return null;
    var prefix = lang === "ja" ? "ja" : lang === "ko" ? "ko" : "en";
    var matches = _cachedVoices.filter(function (v) {
      return v && v.lang && String(v.lang).toLowerCase().indexOf(prefix) === 0;
    });
    if (!matches.length) return null;
    // 优先选择清晰自然声线（Nanami / Kyoko / Google / Samantha / Aria / Natural）
    var preferred = matches.find(function (v) {
      return /nanami|kyoko|google|natural|aria|samantha|jenny|haruka/i.test(v.name || "");
    });
    return preferred || matches[0];
  }

  function speakWord(wordOrText, lang, rate, onError) {
    var text = typeof wordOrText === "object" ? getSpeakableText(wordOrText) : String(wordOrText || "").trim();
    var targetLang = (typeof wordOrText === "object" && wordOrText.lang) || lang || "en";
    if (!text) return;
    if (root.XiuyiVocabAudioEngine && typeof root.XiuyiVocabAudioEngine.speak === "function") {
      root.XiuyiVocabAudioEngine.speak(text, targetLang, rate || 1.0, { onError: onError });
      return;
    }
    try {
      if (!root.speechSynthesis) return;
      if (root.speechSynthesis.speaking || root.speechSynthesis.pending) root.speechSynthesis.cancel();
      var utter = new root.SpeechSynthesisUtterance(text);
      utter.lang = targetLang === "ja" ? "ja-JP" : targetLang === "ko" ? "ko-KR" : "en-US";
      var voice = pickNativeVoice(targetLang);
      if (voice) utter.voice = voice;
      utter.rate = rate || 1.0;
      root.speechSynthesis.speak(utter);
    } catch (_) { }
  }

  function speakLoopWash(wordOrText, lang, times, onError) {
    var text = typeof wordOrText === "object" ? getSpeakableText(wordOrText) : String(wordOrText || "").trim();
    var targetLang = (typeof wordOrText === "object" && wordOrText.lang) || lang || "en";
    if (!text) return;
    var count = times || 3;
    if (root.XiuyiVocabAudioEngine && typeof root.XiuyiVocabAudioEngine.speakLoop === "function") {
      root.XiuyiVocabAudioEngine.speakLoop(text, targetLang, count, 0.92, onError);
      return;
    }
    var i = 0;
    function next() {
      if (i >= count) return;
      i++;
      try {
        if (!root.speechSynthesis) return;
        var utter = new root.SpeechSynthesisUtterance(text);
        utter.lang = targetLang === "ja" ? "ja-JP" : targetLang === "ko" ? "ko-KR" : "en-US";
        var voice = pickNativeVoice(targetLang);
        if (voice) utter.voice = voice;
        utter.rate = 0.92;
        utter.onend = function () {
          setTimeout(next, 260);
        };
        root.speechSynthesis.speak(utter);
      } catch (_) { }
    }
    try {
      if (root.speechSynthesis && (root.speechSynthesis.speaking || root.speechSynthesis.pending)) root.speechSynthesis.cancel();
    } catch (_) { }
    next();
  }

  // han-avatar-delivery 标准单人名士过滤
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

  function loadXiuyiAvatarMap() {
    try {
      return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}");
    } catch (_) {
      return {};
    }
  }

  function formatCharacterProfile6D(c) {
    if (!c) return "";
    var p = c.profile || {};
    var name = c.name || p.name || "名士";
    var id = c.id != null ? String(c.id) : "";
    var mbti = p.mbti || c.mbti || "未设定";
    var zodiac = p.zodiac || p.constellation || c.zodiac || c.constellation || "未设定";
    var style = p.style || p.languageStyle || p.speakingStyle || p.tone || c.style || "古风自然";
    var personality = p.personality || p.traits || p.description || c.personality || "机敏睿智";
    var background = p.background || p.bio || p.setting || c.background || "绣衣楼名士";
    return (
      "【名士六维角色配置】\n" +
      "- 角色姓名与ID：" + name + "（ID: " + id + "）\n" +
      "- MBTI 性格类型：" + mbti + "\n" +
      "- 星座：" + zodiac + "\n" +
      "- 语言风格：" + style + "\n" +
      "- 性格特点：" + personality + "\n" +
      "- 个人背景：" + background
    );
  }

  async function buildCompanionVocabContext(charObj, wordObj, prog) {
    // 1. 用户身份配置库
    var userContext = "【用户身份】未配置特定身份";
    try {
      var personas = JSON.parse(localStorage.getItem("user_personas") || "[]");
      var activeId = localStorage.getItem("active_persona_id");
      var activeUser = Array.isArray(personas) && personas.find(function (u) {
        return String(u.id) === String(activeId);
      });
      if (activeUser) {
        userContext =
          "【用户身份配置】姓名：" +
          (activeUser.name || "楼主") +
          "；性格：" +
          (activeUser.personality || "未填") +
          "；背景：" +
          (activeUser.background || "未填");
      }
    } catch (_) { }

    // 2. 开启的世界书条目
    var worldContext = "";
    try {
      if (typeof root.getWorldBookContext === "function") {
        worldContext = await root.getWorldBookContext();
      } else if (root.worldBookStore && typeof root.worldBookStore.getAll === "function") {
        var wbAll = await root.worldBookStore.getAll();
        var enabled = (wbAll || []).filter(function (w) {
          return w && w.enabled !== false && (w.content || w.text);
        });
        worldContext = enabled
          .slice(0, 8)
          .map(function (w) {
            return "【" + (w.title || w.name || "世界书") + "】" + String(w.content || w.text).slice(0, 180);
          })
          .join("\n");
      }
    } catch (_) { }

    // 3. 传讯中该名士与用户的近期 30 条私聊上下文
    var chatContext = "";
    try {
      if (charObj && charObj.id != null && root.chatHistoryStore && typeof root.chatHistoryStore.get === "function") {
        var rawHist = await root.chatHistoryStore.get(charObj.id);
        if (!rawHist && /^\d+$/.test(String(charObj.id))) {
          rawHist = await root.chatHistoryStore.get(Number(charObj.id));
        }
        if (!rawHist) {
          rawHist = await root.chatHistoryStore.get(String(charObj.id));
        }
        var msgs = Array.isArray(rawHist) ? rawHist : (rawHist && (rawHist.messages || rawHist.history)) || [];
        var recent = msgs
          .filter(function (m) {
            return m && m.content && typeof m.content === "string";
          })
          .slice(-30);
        if (recent.length) {
          chatContext =
            "【传讯近期私聊上下文（近" +
            recent.length +
            "条）】\n" +
            recent
              .map(function (m) {
                var sp = m.role === "user" || m.sender === "user" ? "用户" : charObj.name || "名士";
                return sp + "：" + m.content.replace(/\s+/g, " ").slice(0, 90);
              })
              .join("\n");
        }
      }
    } catch (_) { }

    // 4. 当前单词完整信息
    var exText = wordObj.examples && wordObj.examples[0]
      ? wordObj.examples[0].text + "（" + (wordObj.examples[0].translation || "") + "）"
      : "无";
    var wordBlock =
      "【当前背诵单词】\n" +
      "- 词头：" + wordObj.word + (wordObj.accent ? " " + wordObj.accent : "") + "\n" +
      "- 读音/音标：" + (wordObj.reading || "无") + (wordObj.romaji ? " | " + wordObj.romaji : "") + "\n" +
      "- 词性：" + (wordObj.pos || "无") + "；分级：" + (wordObj.level || "无") + "\n" +
      "- 原语释义：" + (wordObj.nativeDef || "无") + "\n" +
      "- 中文释义：" + (wordObj.meaning || "无") + "\n" +
      "- 例句：" + exText + "\n" +
      "- 学习状态：掌握度 " + ((prog && prog.mastery) || 0) + "/4，错误/洗脑次数 " + ((prog && prog.wrongCount) || 0);

    return {
      profile6D: formatCharacterProfile6D(charObj),
      userContext: userContext,
      worldContext: worldContext,
      chatContext: chatContext,
      wordBlock: wordBlock
    };
  }

  // =========================================================================
  // 2. 极简手绘矢量 SVG 图标集（0 Emoji）
  // =========================================================================
  function VIcon(props) {
    var React = root.React;
    var size = props.size || 16;
    var color = props.color || "currentColor";
    var base = {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth: 1.9,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { flexShrink: 0, display: "block" }
    };
    switch (props.name) {
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "home":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" })
        );
      case "book":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }),
          React.createElement("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" })
        );
      case "game":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "3", y: "6", width: "18", height: "12", rx: "4" }),
          React.createElement("path", { d: "M8 10v4M6 12h4M15 11h.01M17 13h.01" })
        );
      case "curve":
        return React.createElement(
          "svg",
          base,
          React.createElement("polyline", { points: "3 17 9 11 13 15 21 7" }),
          React.createElement("polyline", { points: "16 7 21 7 21 12" })
        );
      case "volume":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" })
        );
      case "spark":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" })
        );
      case "star":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", {
            points: "12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2",
            fill: props.filled ? color : "none"
          })
        );
      case "edit":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M12 20h9" }),
          React.createElement("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" })
        );
      case "info":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("line", { x1: "12", y1: "11", x2: "12", y2: "16" }),
          React.createElement("circle", { cx: "12", cy: "8", r: "0.6", fill: color })
        );
      case "copy":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "9", y: "9", width: "11", height: "11", rx: "2" }),
          React.createElement("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" })
        );
      case "mic":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "9", y: "3", width: "6", height: "11", rx: "3" }),
          React.createElement("path", { d: "M5 11a7 7 0 0 0 14 0" }),
          React.createElement("line", { x1: "12", y1: "18", x2: "12", y2: "22" })
        );
      case "refresh":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
          React.createElement("polyline", { points: "21 3 21 9 15 9" })
        );
      case "arrowRight":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "5", y1: "12", x2: "19", y2: "12" }),
          React.createElement("polyline", { points: "13 6 19 12 13 18" })
        );
      case "checkCircle":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("polyline", { points: "8 12.5 11 15.5 16.5 9.5" })
        );
      case "upload":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
          React.createElement("polyline", { points: "17 8 12 3 7 8" }),
          React.createElement("line", { x1: "12", y1: "3", x2: "12", y2: "15" })
        );
      case "plus":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "12", y1: "5", x2: "12", y2: "19" }),
          React.createElement("line", { x1: "5", y1: "12", x2: "19", y2: "12" })
        );
      case "close":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
          React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
        );
      case "bulb":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M9 18h6" }),
          React.createElement("path", { d: "M10 22h4" }),
          React.createElement("path", { d: "M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" })
        );
      case "backspace":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" }),
          React.createElement("line", { x1: "17", y1: "9", x2: "11", y2: "15" }),
          React.createElement("line", { x1: "11", y1: "9", x2: "17", y2: "15" })
        );
      case "trash":
        return React.createElement(
          "svg",
          base,
          React.createElement("polyline", { points: "3 6 5 6 21 6" }),
          React.createElement("path", { d: "M8 6V4h8v2M6 6l1 14h10l1-14" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // 解析名士助记三段回复：【助记】【例句】【译文】
  function parseAiMnemonicReply(rawText) {
    var txt = String(rawText || "").trim();
    if (!txt) return { mnemonic: "", exampleText: "", exampleCn: "" };
    var clean = txt.replace(/\*\*/g, "").replace(/\r\n/g, "\n");
    var mMatch = clean.match(/(?:【助记】|助记[:：])\s*([\s\S]*?)(?=(?:【例句】|例句[:：]|【译文】|译文[:：])|$)/);
    var eMatch = clean.match(/(?:【例句】|例句[:：])\s*([\s\S]*?)(?=(?:【译文】|译文[:：])|$)/);
    var tMatch = clean.match(/(?:【译文】|译文[:：])\s*([\s\S]*?)$/);

    var mnemonic = mMatch ? mMatch[1].trim() : "";
    var exampleText = eMatch ? eMatch[1].replace(/^["'「『]|["'」』]$/g, "").trim() : "";
    var exampleCn = tMatch ? tMatch[1].replace(/^["'「『]|["'」』]$/g, "").trim() : "";

    if (!mnemonic && !exampleText) {
      mnemonic = clean;
    }
    return {
      mnemonic: mnemonic,
      exampleText: exampleText,
      exampleCn: exampleCn
    };
  }

  // 构建语境拼写挖空例句（支持英文大小写变体与日韩文直接匹配）
  function buildClozeSentence(wordObj) {
    if (!wordObj) return { before: "", match: "", after: "", translation: "", hasSentence: false };
    var w = String(wordObj.word || "").trim();
    var exList = Array.isArray(wordObj.examples) ? wordObj.examples : [];
    for (var i = 0; i < exList.length; i++) {
      var ex = exList[i];
      var text = String((ex && ex.text) || "").trim();
      if (!text || !w) continue;
      var escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      var isLatin = /^[A-Za-z][A-Za-z'\-\s]*$/.test(w);
      var re = isLatin ? new RegExp("\\b" + escaped + "(?:s|es|ed|ing|d)?\\b", "i") : new RegExp(escaped, "i");
      var m = text.match(re);
      if (m && m.index != null) {
        return {
          before: text.slice(0, m.index),
          match: m[0],
          after: text.slice(m.index + m[0].length),
          translation: String((ex && ex.translation) || "").trim(),
          hasSentence: true
        };
      }
      if (wordObj.lang === "ko" && w.length >= 2 && w.slice(-1) === "다") {
        var stem = w.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        var km = text.match(new RegExp(stem + "[^\\s,.!?]*"));
        if (km && km.index != null) {
          return {
            before: text.slice(0, km.index),
            match: km[0],
            after: text.slice(km.index + km[0].length),
            translation: String((ex && ex.translation) || "").trim(),
            hasSentence: true
          };
        }
      }
    }
    return {
      before: "",
      match: w,
      after: "",
      translation: String(wordObj.meaning || "").trim(),
      hasSentence: false
    };
  }

  // 精炼释义选项展示（如 n.诉讼 / 形容词 · 发暗，灰暗）
  function formatOptionMeaning(wordObj) {
    if (!wordObj) return "";
    var rawM = String(wordObj.meaning || "").replace(/^\s*1\.\s*/, "").trim();
    var pos = String(wordObj.pos || "").trim();
    if (pos && rawM.indexOf(pos) !== 0 && !/^[a-z]+\./i.test(rawM)) {
      var shortPos = pos.length <= 4 ? pos + " · " : "";
      if (/^(n|v|adj|adv|vi|vt|prep|conj|pron)\.?$/i.test(pos)) {
        shortPos = pos.replace(/\.?$/, ".");
      }
      rawM = shortPos + rawM;
    }
    if (rawM.length > 32) return rawM.slice(0, 32) + "...";
    return rawM;
  }

  // O(1) 快速随机抽取干扰项（避免大词库 O(N log N) 全量排序）
  function pickDistractorsFast(wordsArr, targetWord, count) {
    var list = Array.isArray(wordsArr) ? wordsArr : [];
    var need = count || 3;
    var res = [];
    var used = {};
    if (targetWord) used[targetWord.id] = true;
    var n = list.length;
    if (n <= need + 1) {
      for (var i = 0; i < n && res.length < need; i++) {
        if (!used[list[i].id]) {
          used[list[i].id] = true;
          res.push(list[i]);
        }
      }
      return res;
    }
    var tries = 0;
    while (res.length < need && tries < 60) {
      tries++;
      var idx = Math.floor(Math.random() * n);
      var cand = list[idx];
      if (!cand || used[cand.id]) continue;
      if (targetWord && cand.meaning === targetWord.meaning) continue;
      used[cand.id] = true;
      res.push(cand);
    }
    for (var j = 0; j < n && res.length < need; j++) {
      if (!used[list[j].id]) {
        used[list[j].id] = true;
        res.push(list[j]);
      }
    }
    return res;
  }

  // =========================================================================
  // 3. 主应用组件：XiuyiVocabApp
  // =========================================================================
  function XiuyiVocabApp(props) {
    var React = root.React;
    var onClose = props.onClose;
    var Store = root.XiuyiVocabStoreEngine;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var _tab = useState("home"); // home | library | practice | curve
    var tab = _tab[0];
    var setTab = _tab[1];

    var _books = useState([]);
    var books = _books[0];
    var setBooks = _books[1];

    var _editingBook = useState(null);
    var editingBook = _editingBook[0];
    var setEditingBook = _editingBook[1];

    var _cloudSyncBusy = useState("");
    var cloudSyncBusy = _cloudSyncBusy[0];
    var setCloudSyncBusy = _cloudSyncBusy[1];

    var _cloudSyncInfo = useState(function () {
      return root.XiuyiVocabCloudSyncEngine && root.XiuyiVocabCloudSyncEngine.getVocabSyncSummary
        ? root.XiuyiVocabCloudSyncEngine.getVocabSyncSummary()
        : { configured: false, lastSyncAt: 0 };
    });
    var cloudSyncInfo = _cloudSyncInfo[0];
    var setCloudSyncInfo = _cloudSyncInfo[1];

    var handleCloudSyncVocab = async function () {
      if (cloudSyncBusy) return;
      var Sync = root.XiuyiVocabCloudSyncEngine;
      if (!Sync) {
        showToast("云同步引擎尚未就绪");
        return;
      }
      if (!Sync.isCloudConfigured()) {
        if (root.SupabaseCloudSyncEngine && typeof root.SupabaseCloudSyncEngine.openSettingsModal === "function") {
          root.SupabaseCloudSyncEngine.openSettingsModal();
          showToast("请先填写 Supabase 配置与口令");
        } else {
          showToast("请先在「设置 → 隐私与安全」配置 Supabase");
        }
        return;
      }
      setCloudSyncBusy("正在同步词库与背词进度...");
      try {
        var res = await Sync.syncVocabAll(function (msg) {
          setCloudSyncBusy(msg);
        });
        var nextBooks = await Store.listBooks();
        setBooks(nextBooks);
        var nextMeta = Store.loadMeta();
        setMeta(nextMeta);
        var targetBid = nextBooks.some(function (b) { return b.id === nextMeta.activeBookId; })
          ? nextMeta.activeBookId
          : (nextBooks[0] ? nextBooks[0].id : nextMeta.activeBookId);
        if (targetBid) await loadActiveBookData(targetBid);
        setCloudSyncInfo(Sync.getVocabSyncSummary());
        showToast("云同步完成：上传 " + res.uploadedBooks + " 本，拉取 " + res.downloadedBooks + " 本，合并 " + res.syncedProgressCount + " 条进度");
      } catch (err) {
        showToast("云同步失败：" + (err && err.message ? err.message : "请检查网络与配置"));
      } finally {
        setCloudSyncBusy("");
      }
    };

    var _meta = useState(function () {
      return Store ? Store.loadMeta() : { activeBookId: "builtin_jlpt_n5", dailyGoal: 20, streakDays: 1, todayStudied: 0, autoSpeak: true };
    });
    var meta = _meta[0];
    var setMeta = _meta[1];

    var _customGoal = useState("");
    var customGoal = _customGoal[0];
    var setCustomGoal = _customGoal[1];

    var applyDailyGoal = function (n) {
      var val = Math.max(5, Math.min(500, parseInt(n, 10) || 20));
      var nextMeta = Object.assign({}, meta, { dailyGoal: val });
      if (Store && typeof Store.saveMeta === "function") Store.saveMeta(nextMeta);
      setMeta(nextMeta);
      setCustomGoal("");
      showToast("已设定每轮背诵 " + val + " 词");
    };

    var _words = useState([]);
    var words = _words[0];
    var setWords = _words[1];

    var _progressMap = useState({});
    var progressMap = _progressMap[0];
    var setProgressMap = _progressMap[1];

    var _toast = useState("");
    var toast = _toast[0];
    var setToast = _toast[1];

    // 经典背词模式状态（复刻图 1）
    var _studySession = useState(null); // { modeTitle, queue: Word[], index: number, doneCount: number, washCount: number }
    var studySession = _studySession[0];
    var setStudySession = _studySession[1];

    var _wordNotes = useState([]);
    var wordNotes = _wordNotes[0];
    var setWordNotes = _wordNotes[1];

    var _showNoteModal = useState(false);
    var showNoteModal = _showNoteModal[0];
    var setShowNoteModal = _showNoteModal[1];

    var _noteInput = useState("");
    var noteInput = _noteInput[0];
    var setNoteInput = _noteInput[1];

    var _aiMnemonic = useState("");
    var aiMnemonic = _aiMnemonic[0];
    var setAiMnemonic = _aiMnemonic[1];

    var _aiBusy = useState(false);
    var aiBusy = _aiBusy[0];
    var setAiBusy = _aiBusy[1];

    var _isRecording = useState(false);
    var isRecording = _isRecording[0];
    var setIsRecording = _isRecording[1];

    var _micLevel = useState(0);
    var micLevel = _micLevel[0];
    var setMicLevel = _micLevel[1];

    var _shadowResult = useState(null); // { audioUrl, durationSec, evaluation, targetText }
    var shadowResult = _shadowResult[0];
    var setShadowResult = _shadowResult[1];

    var _isPlayingSelf = useState(false);
    var isPlayingSelf = _isPlayingSelf[0];
    var setIsPlayingSelf = _isPlayingSelf[1];

    // 右上角书写按钮：遮词默写自测模式
    var _dictationMode = useState(false);
    var dictationMode = _dictationMode[0];
    var setDictationMode = _dictationMode[1];

    var _dictationInput = useState("");
    var dictationInput = _dictationInput[0];
    var setDictationInput = _dictationInput[1];

    var _dictationStatus = useState(null); // null | "ok" | "wrong" | "revealed"
    var dictationStatus = _dictationStatus[0];
    var setDictationStatus = _dictationStatus[1];

    // 陪背名士 & VoiceStudioEngine 语音播放状态
    var _availableChars = useState([]);
    var availableChars = _availableChars[0];
    var setAvailableChars = _availableChars[1];

    var _selectedChar = useState(null);
    var selectedChar = _selectedChar[0];
    var setSelectedChar = _selectedChar[1];

    var _showCharModal = useState(false);
    var showCharModal = _showCharModal[0];
    var setShowCharModal = _showCharModal[1];

    var _voiceState = useState({ status: "idle", key: "" });
    var voiceState = _voiceState[0];
    var setVoiceState = _voiceState[1];

    var xiuyiAvatarMap = useMemo(loadXiuyiAvatarMap, []);

    // 词库导入状态
    var _importMode = useState("paste"); // file | paste | github
    var importMode = _importMode[0];
    var setImportMode = _importMode[1];

    var _pasteText = useState("");
    var pasteText = _pasteText[0];
    var setPasteText = _pasteText[1];

    var _importBookName = useState("");
    var importBookName = _importBookName[0];
    var setImportBookName = _importBookName[1];

    var _githubUrl = useState("");
    var githubUrl = _githubUrl[0];
    var setGithubUrl = _githubUrl[1];

    var _fetchingUrl = useState(false);
    var fetchingUrl = _fetchingUrl[0];
    var setFetchingUrl = _fetchingUrl[1];

    // 大词库零卡顿导入态（彻底绕过 <textarea> DOM 重排 + 分片入库实时进度条）
    var _stagedImport = useState(null); // { format, words, sample, sourceLabel }
    var stagedImport = _stagedImport[0];
    var setStagedImport = _stagedImport[1];

    var _importBusyText = useState("");
    var importBusyText = _importBusyText[0];
    var setImportBusyText = _importBusyText[1];

    var _importPct = useState(0);
    var importPct = _importPct[0];
    var setImportPct = _importPct[1];

    // 演练模式状态（看词选义 / 听音选义 / 语境拼写 / 词义连连看）
    var _practiceSub = useState("quiz"); // quiz | listen | cloze | match
    var practiceSub = _practiceSub[0];
    var setPracticeSub = _practiceSub[1];

    var _quizState = useState(null);
    var quizState = _quizState[0];
    var setQuizState = _quizState[1];

    var _spellInput = useState("");
    var spellInput = _spellInput[0];
    var setSpellInput = _spellInput[1];

    var _matchGame = useState(null);
    var matchGame = _matchGame[0];
    var setMatchGame = _matchGame[1];

    var showToast = useCallback(function (msg) {
      setToast(msg);
      setTimeout(function () {
        setToast(function (cur) {
          return cur === msg ? "" : cur;
        });
      }, 2400);
    }, []);

    var loadActiveBookData = useCallback(
      async function (bookId) {
        if (!Store || !bookId) return;
        var w = await Store.getBookWords(bookId);
        var p = await Store.getBookProgressMap(bookId);
        setWords(w || []);
        setProgressMap(p || {});
      },
      [Store]
    );

    // 1. 初始化加载词书与内置示例词库 + 传讯陪背名士 + VoiceStudio 状态监听
    useEffect(function () {
      if (!Store) return;
      (async function () {
        var list = await Store.ensureSeeded();
        setBooks(list);
        var m = Store.loadMeta();
        var active = list.find(function (b) {
          return b.id === m.activeBookId;
        }) || list[0];
        if (active) {
          m.activeBookId = active.id;
          Store.saveMeta(m);
          setMeta(m);
          await loadActiveBookData(active.id);
        }
      })();
      (async function () {
        try {
          var rawChars = [];
          if (root.chatCharacterStore && typeof root.chatCharacterStore.getAll === "function") {
            rawChars = await root.chatCharacterStore.getAll();
          } else {
            rawChars = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          }
          var valid = (rawChars || []).filter(isValidSingleCharacter);
          setAvailableChars(valid);
          var savedCid = localStorage.getItem(CHAR_STORAGE_KEY);
          var picked = valid.find(function (c) {
            return String(c.id) === String(savedCid);
          }) || valid[0];
          if (picked) setSelectedChar(picked);
        } catch (_) { }
      })();
      var onVoiceState = function (e) {
        var d = (e && e.detail) || {};
        setVoiceState({ status: d.status || "idle", key: d.key || "" });
      };
      root.addEventListener && root.addEventListener("milvus-voice-state", onVoiceState);
      return function () {
        root.removeEventListener && root.removeEventListener("milvus-voice-state", onVoiceState);
      };
    }, [Store, loadActiveBookData]);

    var activeBook = useMemo(function () {
      return (
        books.find(function (b) {
          return b.id === meta.activeBookId;
        }) || books[0] || null
      );
    }, [books, meta.activeBookId]);

    var curveStats = useMemo(function () {
      return Store ? Store.computeCurveStats(words, progressMap) : null;
    }, [Store, words, progressMap]);

    // 2. 经典背词当前词条加载笔记 & 自动发音
    var currentStudyWord = studySession && studySession.queue[studySession.index];
    useEffect(
      function () {
        if (!currentStudyWord || !Store) return;
        setAiMnemonic(null);
        setShadowResult(function (prev) {
          if (prev && prev.audioUrl && typeof URL !== "undefined" && URL.revokeObjectURL) {
            try { URL.revokeObjectURL(prev.audioUrl); } catch (_) { }
          }
          return null;
        });
        if (root.XiuyiVocabAudioEngine && typeof root.XiuyiVocabAudioEngine.stopShadowingSession === "function") {
          root.XiuyiVocabAudioEngine.stopShadowingSession();
        }
        setIsRecording(false);
        setMicLevel(0);
        setDictationInput("");
        setDictationStatus(null);
        Store.getWordNotes(currentStudyWord.id).then(function (items) {
          setWordNotes(items || []);
        });
        if (meta.autoSpeak) {
          speakWord(currentStudyWord, currentStudyWord.lang, 1.0);
        }
      },
      [currentStudyWord && currentStudyWord.id, Store, meta.autoSpeak]
    );

    // 3. 开启背词（经典模式 / 错词专攻 / 收藏专攻）
    var launchStudy = function (filterMode) {
      if (!words.length) {
        showToast("当前词书暂无词条，请先导入词库");
        setTab("library");
        return;
      }
      var pool = words.slice();
      var title = "经典模式";
      if (filterMode === "wrong") {
        pool = words.filter(function (w) {
          return progressMap[w.id] && progressMap[w.id].isWrong;
        });
        title = "错词强化";
      } else if (filterMode === "starred") {
        pool = words.filter(function (w) {
          return progressMap[w.id] && progressMap[w.id].starred;
        });
        title = "收藏精研";
      } else {
        // 优先排列到期复习词 + 未学新词
        var now = Date.now();
        pool.sort(function (a, b) {
          var pa = progressMap[a.id];
          var pb = progressMap[b.id];
          var dueA = pa && pa.nextReviewAt <= now ? 0 : !pa || pa.mastery === 0 ? 1 : 2;
          var dueB = pb && pb.nextReviewAt <= now ? 0 : !pb || pb.mastery === 0 ? 1 : 2;
          return dueA - dueB;
        });
      }
      if (!pool.length) {
        showToast(filterMode === "wrong" ? "暂无错词，太棒了！" : "暂无收藏词条");
        return;
      }
      var batch = pool.slice(0, Math.min(pool.length, meta.dailyGoal || 20));
      setStudySession({ modeTitle: title, queue: batch, index: 0, doneCount: 0, washCount: 0, finished: false });
    };

    // 4. 背词动作：洗脑 / 下一词 / 收藏 / 记笔记 / AI助记 / 跟读
    var handleStudyAction = async function (rating) {
      if (!studySession || !currentStudyWord || !Store) return;
      var updatedProg = Store.applyReviewRating(progressMap[currentStudyWord.id], currentStudyWord.id, currentStudyWord.bookId, rating);
      await Store.saveWordProgress(updatedProg);
      setProgressMap(function (prev) {
        var next = Object.assign({}, prev);
        next[currentStudyWord.id] = updatedProg;
        return next;
      });

      if (rating === "wash") {
        speakLoopWash(currentStudyWord, currentStudyWord.lang, 3);
        showToast("已连读3遍强化，并加入稍后复查队列");
        setStudySession(function (prev) {
          if (!prev) return prev;
          var q = prev.queue.slice();
          var insertAt = Math.min(q.length, prev.index + 3);
          q.splice(insertAt, 0, currentStudyWord);
          return Object.assign({}, prev, { queue: q, washCount: prev.washCount + 1 });
        });
        return;
      }

      // 下一词
      var nextMeta = Store.recordDailyStudyCount(1);
      setMeta(nextMeta);
      setStudySession(function (prev) {
        if (!prev) return prev;
        if (prev.index + 1 >= prev.queue.length) {
          return Object.assign({}, prev, { doneCount: prev.doneCount + 1, finished: true });
        }
        return Object.assign({}, prev, { index: prev.index + 1, doneCount: prev.doneCount + 1 });
      });
    };

    var handleToggleStar = async function () {
      if (!currentStudyWord || !Store) return;
      var cur = progressMap[currentStudyWord.id] || {
        wordId: currentStudyWord.id,
        bookId: currentStudyWord.bookId,
        mastery: 0,
        intervalDays: 0,
        ease: 2.5,
        reps: 0,
        wrongCount: 0,
        isWrong: false,
        starred: false,
        lastReviewed: 0,
        nextReviewAt: Date.now()
      };
      var next = Object.assign({}, cur, { starred: !cur.starred });
      await Store.saveWordProgress(next);
      setProgressMap(function (prev) {
        var m = Object.assign({}, prev);
        m[currentStudyWord.id] = next;
        return m;
      });
      showToast(next.starred ? "已加入收藏词本" : "已取消收藏");
    };

    // 调用用户为名士配置好的 VoiceStudioEngine 语音朗读（单词 / 助记回复均可）
    var playCharacterVoice = function (textToSpeak, msgKey) {
      if (!textToSpeak) return;
      if (!selectedChar || selectedChar.id == null) {
        showToast("请先在顶栏选择一位陪背名士");
        return;
      }
      var eng = root.VoiceStudioEngine;
      if (!eng || typeof eng.playTextForCharacter !== "function") {
        showToast("名士语音引擎未就绪，请检查「隐私与安全 → 语音设置」");
        return;
      }
      try {
        if (typeof eng.primeVoiceAudio === "function") eng.primeVoiceAudio();
        eng.playTextForCharacter(String(textToSpeak), selectedChar.id, { msgKey: msgKey || "vocab_" + Date.now() }).catch(function (err) {
          showToast((err && err.message) || "请先在「隐私与安全 → 语音设置」为该名士配置音色");
        });
      } catch (err) {
        showToast((err && err.message) || "名士语音播报失败");
      }
    };

    // 将 AI 生成的地道例句持久化到 IndexedDB 并同步刷新内存词条
    var persistAiExampleToWord = async function (wordObj, exampleText, exampleCn, authorName) {
      if (!wordObj || !exampleText || !Store || typeof Store.appendWordExample !== "function") return;
      var updated = await Store.appendWordExample(wordObj.id, {
        text: exampleText,
        translation: exampleCn || "",
        source: "ai",
        authorName: authorName || ""
      });
      if (!updated) return;
      setWords(function (prev) {
        return prev.map(function (item) {
          return item.id === updated.id ? updated : item;
        });
      });
      setStudySession(function (prev) {
        if (!prev) return prev;
        return Object.assign({}, prev, {
          queue: prev.queue.map(function (item) {
            return item.id === updated.id ? updated : item;
          })
        });
      });
      setQuizState(function (prev) {
        if (!prev || !prev.queue) return prev;
        var nextQ = prev.queue.map(function (item) {
          return item.id === updated.id ? updated : item;
        });
        return Object.assign({}, prev, {
          queue: nextQ,
          target: prev.target && prev.target.id === updated.id ? updated : prev.target
        });
      });
    };

    var handleAskAiMnemonic = async function (overrideWord, onDone) {
      var targetW = overrideWord && overrideWord.id ? overrideWord : currentStudyWord;
      if (!targetW || aiBusy) return;
      var cName = (selectedChar && selectedChar.name) || "名士";
      var langLabel = targetW.lang === "ko" ? "韩语" : targetW.lang === "ja" ? "日语" : "英语";
      if (typeof root.sendToLLM !== "function") {
        var fallback = {
          mnemonic: "结合读音「" + getSpeakableText(targetW) + "」与释义「" + targetW.meaning + "」反复默念三遍，定能过目不忘。",
          exampleText: "",
          exampleCn: ""
        };
        if (!overrideWord) setAiMnemonic(fallback);
        if (typeof onDone === "function") onDone(fallback);
        return;
      }
      setAiBusy(true);
      try {
        var ctxBundle = await buildCompanionVocabContext(selectedChar, targetW, progressMap[targetW.id]);
        var sysPrompt =
          "你现在完全扮演【" +
          cName +
          "】，正坐在案前陪伴用户在「绣衣词场」背单词。\n" +
          (ctxBundle.profile6D ? ctxBundle.profile6D + "\n" : "") +
          ctxBundle.userContext +
          "\n" +
          (ctxBundle.worldContext ? "【已开启的世界书设定】\n" + ctxBundle.worldContext + "\n" : "") +
          (ctxBundle.chatContext ? ctxBundle.chatContext + "\n" : "") +
          ctxBundle.wordBlock +
          "\n【输出格式要求（务必严格遵守这三行标签，不要加多余旁白）】：\n" +
          "【助记】用【" + cName + "】的六维人设口吻（结合你们的近期传讯或世界书），写 35~75 字生动助记点拨。\n" +
          "【例句】用自然地道的" + langLabel + "造 1 句包含原词「" + targetW.word + "」的实用例句。必须从【已开启的世界书设定】中的地点/器物/事件，或你【" + cName + "】本人的六维配置（MBTI/星座/语言风格/性格特点/个人背景）与近期传讯的真实活人感经历中取材来造句（绝不要写干巴巴的教科书例句！），同时保持外语语法地道自然、不夹杂中文解释。\n" +
          "【译文】给出该例句准确自然的中文翻译。";

        root.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: "我正在背这个" + langLabel + "词【" + targetW.word + "】（" + targetW.meaning + "），请结合你自己的活人感经历或已开启的世界书设定，给我一句助记点拨，并造一句包含这个词的地道" + langLabel + "例句与译文。" }
          ],
          null,
          async function (reply) {
            var parsed = parseAiMnemonicReply(reply);
            if (!overrideWord) setAiMnemonic(parsed);
            if (parsed.exampleText) {
              await persistAiExampleToWord(targetW, parsed.exampleText, parsed.exampleCn, cName);
              showToast("已生成地道例句并存入词条");
            }
            setAiBusy(false);
            if (typeof onDone === "function") onDone(parsed);
          },
          function () {
            setAiBusy(false);
            showToast("名士助记请求失败，请检查接口配置");
            if (typeof onDone === "function") onDone(null);
          }
        );
      } catch (_) {
        setAiBusy(false);
        if (typeof onDone === "function") onDone(null);
      }
    };

    var handleSpeechShadowing = function () {
      if (!currentStudyWord) return;
      var Aud = root.XiuyiVocabAudioEngine;
      if (isRecording) {
        if (Aud && typeof Aud.stopShadowingSession === "function") {
          Aud.stopShadowingSession();
        }
        setIsRecording(false);
        setMicLevel(0);
        return;
      }

      var targetForShadow =
        currentStudyWord.examples && currentStudyWord.examples[0] && currentStudyWord.examples[0].text
          ? currentStudyWord.examples[0].text
          : getSpeakableText(currentStudyWord);

      if (Aud && typeof Aud.startShadowingSession === "function") {
        setShadowResult(function (prev) {
          if (prev && prev.audioUrl && typeof URL !== "undefined" && URL.revokeObjectURL) {
            try { URL.revokeObjectURL(prev.audioUrl); } catch (_) { }
          }
          return null;
        });
        setIsRecording(true);
        setMicLevel(0.15);
        Aud.startShadowingSession({
          targetText: targetForShadow,
          lang: currentStudyWord.lang || "en",
          maxMs: 8000,
          onLevel: function (lv) {
            setMicLevel(lv);
          },
          onComplete: function (res) {
            setIsRecording(false);
            setMicLevel(0);
            setShadowResult(Object.assign({}, res, { targetText: targetForShadow }));
          },
          onError: function (msg) {
            setIsRecording(false);
            setMicLevel(0);
            showToast(msg || "麦克风启动失败");
          }
        });
        return;
      }

      showToast("录音引擎未就绪，已为你慢速示范发音");
      speakWord(currentStudyWord, currentStudyWord.lang, 0.65);
    };

    // 5. 词库导入预览与防卡死分片入库（大文件/大粘贴彻底绕过 <textarea>）
    var parsedPreview = useMemo(function () {
      if (stagedImport) return stagedImport;
      if (!Store || !pasteText.trim() || pasteText.length > 40000) return null;
      return Store.parseVocabInput(pasteText, { bookId: "preview" });
    }, [Store, pasteText, stagedImport]);

    var stageLargeTextAsync = function (rawText, suggestedName, sourceLabel) {
      if (!Store || !rawText || !rawText.trim()) return;
      setImportBusyText("正在异步解析词库，请稍候...");
      setImportPct(15);
      if (suggestedName) setImportBookName(suggestedName);
      setPasteText(""); // 绝不把几 MB 原文塞进 <textarea>！
      setTimeout(function () {
        try {
          var bookIdTmp = "staged_" + Date.now();
          var res = Store.parseVocabInput(rawText, { bookId: bookIdTmp });
          if (!res.words.length) {
            setImportBusyText("");
            setImportPct(0);
            showToast(res.errors[0] || "未识别到有效词条");
            return;
          }
          setStagedImport({
            format: res.format,
            words: res.words,
            sample: res.words.slice(0, 5),
            sourceLabel: sourceLabel || "已就绪"
          });
          setImportMode("paste");
          setImportBusyText("");
          setImportPct(0);
          showToast("解析完成：共 " + res.words.length + " 词，点击确认分片入库");
        } catch (err) {
          setImportBusyText("");
          setImportPct(0);
          showToast("解析失败，请确认文件为有效 JSON / TXT / MD");
        }
      }, 24);
    };

    var handleConfirmImport = async function () {
      if (!Store || importBusyText) return;
      var bookId = "custom_" + Date.now();
      var readyWords = null;
      var fmt = "txt";

      if (stagedImport && stagedImport.words && stagedImport.words.length) {
        fmt = stagedImport.format;
        // 重新绑定最终 bookId 与唯一 id
        readyWords = stagedImport.words.map(function (w, idx) {
          return Object.assign({}, w, { id: bookId + "::" + w.word.toLowerCase() + "::" + idx, bookId: bookId, order: idx });
        });
      } else if (pasteText.trim()) {
        var res = Store.parseVocabInput(pasteText, { bookId: bookId });
        if (!res.words.length) {
          showToast(res.errors[0] || "未解析到有效词条");
          return;
        }
        fmt = res.format;
        readyWords = res.words;
      } else {
        return;
      }

      var bName = importBookName.trim() || "导入词书 " + new Date().toLocaleDateString();
      var lang = readyWords[0].lang || "en";
      setImportBusyText("正在分片入库：0 / " + readyWords.length);
      setImportPct(5);
      try {
        await Store.saveBookWithWords(
          { id: bookId, name: bName, lang: lang, desc: "自定义导入（" + fmt + "）", wordCount: readyWords.length, createdAt: Date.now() },
          readyWords,
          function (done, total) {
            var p = Math.max(5, Math.round((done / Math.max(1, total)) * 100));
            setImportPct(p);
            setImportBusyText("正在分片入库：" + done + " / " + total + " (" + p + "%)");
          }
        );
        var updatedBooks = await Store.listBooks();
        setBooks(updatedBooks);
        var nextMeta = Object.assign({}, meta, { activeBookId: bookId });
        Store.saveMeta(nextMeta);
        setMeta(nextMeta);
        await loadActiveBookData(bookId);
        setPasteText("");
        setStagedImport(null);
        setImportBookName("");
        setImportBusyText("");
        setImportPct(0);
        showToast("成功导入「" + bName + "」共 " + readyWords.length + " 词！");
      } catch (err) {
        setImportBusyText("");
        setImportPct(0);
        showToast("入库失败，请稍后重试");
      }
    };

    var handleFileUpload = function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      setImportBusyText("正在读取文件：" + file.name + "...");
      setImportPct(10);
      var reader = new FileReader();
      reader.onload = function (ev) {
        var content = String((ev.target && ev.target.result) || "");
        stageLargeTextAsync(content, file.name.replace(/\.[^.]+$/, ""), "文件：" + file.name);
      };
      reader.onerror = function () {
        setImportBusyText("");
        setImportPct(0);
        showToast("文件读取失败");
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    };

    var handleFetchGithub = async function (url, presetName) {
      var targetUrl = (url || githubUrl).trim();
      if (!targetUrl) return;
      setFetchingUrl(true);
      setImportBusyText("正在拉取开源词库...");
      setImportPct(10);
      try {
        var resp = await fetch(targetUrl);
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var txt = await resp.text();
        stageLargeTextAsync(txt, presetName || "GitHub 开源词书", "GitHub 在线词库");
      } catch (err) {
        setImportBusyText("");
        setImportPct(0);
        showToast("在线拉取受限，建议在浏览器下载该 JSON 后通过「本地文件」上传");
      } finally {
        setFetchingUrl(false);
      }
    };

    // 6. 演练模块：统一队列引擎（看词选义 / 听音选义 / 语境拼写）+ O(1) 抽题 + 词义连连看
    var buildPracticeOptions = useCallback(
      function (target) {
        if (!target) return [];
        var distractors = pickDistractorsFast(words, target, 3);
        return [target].concat(distractors).sort(function () {
          return Math.random() - 0.5;
        });
      },
      [words]
    );

    var startQuiz = useCallback(
      function (overrideMode) {
        var mode = overrideMode || practiceSub;
        if (mode === "match") return;
        if (!words.length) {
          setQuizState(null);
          return;
        }
        var now = Date.now();
        var pool = words.slice();
        // 优先排入到期复习词与未学新词
        pool.sort(function (a, b) {
          var pa = progressMap[a.id];
          var pb = progressMap[b.id];
          var dueA = pa && pa.nextReviewAt <= now && pa.mastery > 0 && pa.mastery < 4 ? 0 : !pa || pa.mastery === 0 ? 1 : pa.mastery < 4 ? 2 : 3;
          var dueB = pb && pb.nextReviewAt <= now && pb.mastery > 0 && pb.mastery < 4 ? 0 : !pb || pb.mastery === 0 ? 1 : pb.mastery < 4 ? 2 : 3;
          return dueA - dueB;
        });
        var limit = Math.min(pool.length, meta.dailyGoal || 20);
        var queue = pool.slice(0, limit);
        var first = queue[0];
        setQuizState({
          mode: mode,
          queue: queue,
          index: 0,
          target: first,
          options: buildPracticeOptions(first),
          pickedId: null,
          hintLevel: 0,
          score: 0,
          streak: 0,
          finished: false,
          lastResult: null
        });
        setSpellInput("");
      },
      [words, progressMap, meta.dailyGoal, practiceSub, buildPracticeOptions]
    );

    var advancePracticeWord = useCallback(
      function (requeueCurrent) {
        setQuizState(function (prev) {
          if (!prev || !prev.queue || !prev.queue.length) return prev;
          var q = prev.queue.slice();
          var cur = q[prev.index];
          if (requeueCurrent && cur) {
            var insertAt = Math.min(q.length, prev.index + 3);
            q.splice(insertAt, 0, cur);
          }
          var nextIdx = prev.index + 1;
          if (nextIdx >= q.length) {
            return Object.assign({}, prev, {
              queue: q,
              index: nextIdx,
              pickedId: null,
              hintLevel: 0,
              finished: true,
              lastResult: null
            });
          }
          var nextTarget = q[nextIdx];
          return Object.assign({}, prev, {
            queue: q,
            index: nextIdx,
            target: nextTarget,
            options: buildPracticeOptions(nextTarget),
            pickedId: null,
            hintLevel: 0,
            lastResult: null
          });
        });
        setSpellInput("");
      },
      [buildPracticeOptions]
    );

    var handlePracticeSlash = useCallback(
      async function () {
        if (!quizState || !quizState.target || quizState.finished) return;
        var target = quizState.target;
        if (Store && typeof Store.markWordMastered === "function") {
          var masteredProg = Store.markWordMastered(progressMap[target.id], target.id, target.bookId);
          await Store.saveWordProgress(masteredProg);
          setProgressMap(function (prev) {
            var m = Object.assign({}, prev);
            m[target.id] = masteredProg;
            return m;
          });
        }
        showToast("已斩「" + target.word + "」，标记为精通");
        advancePracticeWord(false);
      },
      [quizState, Store, progressMap, showToast, advancePracticeWord]
    );

    var handlePracticeOptionPick = useCallback(
      async function (opt) {
        if (!quizState || !quizState.target || quizState.pickedId) return;
        var target = quizState.target;
        var ok = opt.id === target.id;
        setQuizState(function (prev) {
          if (!prev) return prev;
          return Object.assign({}, prev, {
            pickedId: opt.id,
            score: prev.score + (ok ? 10 : 0),
            streak: ok ? prev.streak + 1 : 0,
            lastResult: ok ? "ok" : "wrong"
          });
        });
        if (Store) {
          var wp = Store.applyReviewRating(progressMap[target.id], target.id, target.bookId, ok ? "next" : "wash");
          await Store.saveWordProgress(wp);
          setProgressMap(function (prev) {
            var m = Object.assign({}, prev);
            m[target.id] = wp;
            return m;
          });
          if (ok) {
            var nm = Store.recordDailyStudyCount(1);
            setMeta(nm);
          }
        }
        setTimeout(function () {
          advancePracticeWord(!ok);
        }, ok ? 550 : 950);
      },
      [quizState, Store, progressMap, advancePracticeWord]
    );

    var handleClozeSubmit = useCallback(
      async function () {
        if (!quizState || !quizState.target || quizState.lastResult) return;
        var target = quizState.target;
        var cloze = buildClozeSentence(target);
        var expected = (cloze.match || target.word || "").trim().toLowerCase();
        var ans = spellInput.trim().toLowerCase();
        if (!ans) return;
        var ok =
          ans === expected ||
          ans === String(target.word || "").trim().toLowerCase() ||
          (target.reading && ans === String(target.reading).trim().toLowerCase());
        setQuizState(function (prev) {
          if (!prev) return prev;
          return Object.assign({}, prev, {
            score: prev.score + (ok ? 10 : 0),
            streak: ok ? prev.streak + 1 : 0,
            lastResult: ok ? "ok" : "wrong"
          });
        });
        if (Store) {
          var wp = Store.applyReviewRating(progressMap[target.id], target.id, target.bookId, ok ? "next" : "wash");
          await Store.saveWordProgress(wp);
          setProgressMap(function (prev) {
            var m = Object.assign({}, prev);
            m[target.id] = wp;
            return m;
          });
          if (ok) {
            var nm = Store.recordDailyStudyCount(1);
            setMeta(nm);
          }
        }
        showToast(ok ? "拼写正确！" : "正确答案：" + (cloze.match || target.word));
        setTimeout(function () {
          advancePracticeWord(!ok);
        }, ok ? 650 : 1200);
      },
      [quizState, spellInput, Store, progressMap, showToast, advancePracticeWord]
    );

    var startMatchGame = useCallback(
      function () {
        if (words.length < 4) {
          setMatchGame(null);
          return;
        }
        var pickCount = Math.min(6, words.length);
        var picked = [];
        var first = words[Math.floor(Math.random() * words.length)];
        if (first) picked = [first].concat(pickDistractorsFast(words, first, pickCount - 1));
        var cards = [];
        picked.forEach(function (w) {
          cards.push({ uid: w.id + "_w", pairId: w.id, side: "word", text: w.word, sub: w.reading, matched: false });
          cards.push({ uid: w.id + "_m", pairId: w.id, side: "meaning", text: formatOptionMeaning(w).slice(0, 18), sub: w.pos, matched: false });
        });
        cards.sort(function () {
          return Math.random() - 0.5;
        });
        setMatchGame({ cards: cards, selectedUid: null, matchedPairs: 0, totalPairs: picked.length, moves: 0 });
      },
      [words]
    );

    useEffect(
      function () {
        if (tab === "practice") {
          if (practiceSub === "match" && !matchGame) startMatchGame();
          if ((practiceSub === "quiz" || practiceSub === "listen" || practiceSub === "cloze") && !quizState) {
            startQuiz(practiceSub);
          }
        }
      },
      [tab, practiceSub, matchGame, quizState, startMatchGame, startQuiz]
    );

    // 听音选义模式切题自动播报读音
    useEffect(
      function () {
        if (tab === "practice" && practiceSub === "listen" && quizState && !quizState.finished && quizState.target) {
          speakWord(quizState.target, quizState.target.lang, 0.95);
        }
      },
      [tab, practiceSub, quizState && quizState.target && quizState.target.id, quizState && quizState.index]
    );

    // 语境拼写模式支持 PC 实体键盘直接输入（仅英文词条激活，不干扰中文输入法框）
    useEffect(
      function () {
        if (tab !== "practice" || practiceSub !== "cloze" || !quizState || quizState.finished || !quizState.target) return;
        var isLatinTarget = /^[A-Za-z][A-Za-z'\-\s]*$/.test(String(quizState.target.word || "").trim());
        if (!isLatinTarget) return;
        var onKey = function (e) {
          if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Backspace") {
            e.preventDefault();
            setSpellInput(function (s) {
              return s.slice(0, -1);
            });
          } else if (e.key === "Enter") {
            e.preventDefault();
            handleClozeSubmit();
          } else if (/^[a-zA-Z'\- ]$/.test(e.key)) {
            e.preventDefault();
            setSpellInput(function (s) {
              return s.length < 36 ? s + e.key.toLowerCase() : s;
            });
          }
        };
        root.addEventListener("keydown", onKey);
        return function () {
          root.removeEventListener("keydown", onKey);
        };
      },
      [tab, practiceSub, quizState, handleClozeSubmit]
    );

    // =========================================================================
    // 4. 经典背词全屏视图（深度复刻图 1）
    // =========================================================================
    if (studySession) {
      var curW = studySession.queue[studySession.index];
      var curProg = (curW && progressMap[curW.id]) || { mastery: 0, starred: false };
      var pct = Math.round(((studySession.index + (studySession.finished ? 1 : 0)) / Math.max(1, studySession.queue.length)) * 100);

      return React.createElement(
        "div",
        {
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 9600,
            background: "#F9FCFB",
            display: "flex",
            flexDirection: "column",
            fontFamily: '"Plus Jakarta Sans", "PingFang SC", sans-serif',
            color: "#1F2E2B",
            overflow: "hidden"
          }
        },
        // 顶栏（浅薄荷底，复刻图 1）
        React.createElement(
          "div",
          {
            style: {
              padding: "10px 14px",
              paddingTop: "max(14px, env(safe-area-inset-top))",
              background: "#EBF5F2",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexShrink: 0
            }
          },
          React.createElement(
            "button",
            {
              onClick: function () {
                setStudySession(null);
              },
              style: { background: "none", border: "none", display: "flex", alignItems: "center", gap: 6, color: "#1A2E2A", fontWeight: 700, fontSize: "0.96rem", cursor: "pointer", padding: 0 }
            },
            React.createElement(VIcon, { name: "back", size: 20, color: "#1A2E2A" }),
            React.createElement("span", null, studySession.modeTitle)
          ),
          // 中央柔和进度条
          React.createElement(
            "div",
            { style: { flex: 1, maxWidth: 140, height: 10, borderRadius: 999, background: "#D3E9E2", overflow: "hidden" } },
            React.createElement("div", { style: { width: pct + "%", height: "100%", background: "#0F6D5C", borderRadius: 999, transition: "width 0.25s" } })
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 10 } },
            React.createElement(
              "span",
              { style: { fontSize: "0.75rem", color: "#4E6E66", fontWeight: 600 } },
              Math.min(studySession.index + 1, studySession.queue.length) + "/" + studySession.queue.length
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  var nextM = Object.assign({}, meta, { autoSpeak: !meta.autoSpeak });
                  Store.saveMeta(nextM);
                  setMeta(nextM);
                  showToast(nextM.autoSpeak ? "已开启切词自动发音" : "已关闭自动发音");
                },
                title: "自动发音开关",
                style: { background: "none", border: "none", cursor: "pointer", padding: 2 }
              },
              React.createElement(VIcon, { name: "checkCircle", size: 19, color: meta.autoSpeak ? "#0F6D5C" : "#9BB2AC" })
            )
          )
        ),

        // 中部词卡主体（可滚动）
        studySession.finished
          ? React.createElement(
            "div",
            { style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, gap: 14, background: "#FFFDF4" } },
            React.createElement(VIcon, { name: "checkCircle", size: 48, color: "#0F6D5C" }),
            React.createElement("div", { style: { fontSize: "1.2rem", fontWeight: 700, color: "#1A332D" } }, "本轮背词圆满完成！"),
            React.createElement(
              "div",
              { style: { fontSize: "0.86rem", color: "#5D706B" } },
              "完成 " + studySession.doneCount + " 词 · 洗脑强化 " + studySession.washCount + " 次 · 今日累计 " + meta.todayStudied + " 词"
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: 10, marginTop: 8 } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setStudySession(null);
                  },
                  style: { padding: "10px 22px", borderRadius: 999, background: "#0F6D5C", color: "#FFF", border: "none", fontWeight: 700, cursor: "pointer" }
                },
                "返回词场主页"
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    launchStudy("classic");
                  },
                  style: { padding: "10px 18px", borderRadius: 999, background: "#FFF", color: "#0F6D5C", border: "1.5px solid #0F6D5C", fontWeight: 700, cursor: "pointer" }
                },
                "再来一轮"
              )
            )
          )
          : curW &&
          React.createElement(
            "div",
            { style: { flex: 1, overflowY: "auto", padding: "18px 18px 90px", position: "relative" } },
            // 词头 + 声调核 + 四格掌握度柱 + 右侧工具图标
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                dictationMode && dictationStatus !== "ok" && dictationStatus !== "revealed"
                  ? React.createElement(
                    "span",
                    {
                      style: {
                        fontSize: "1.35rem",
                        fontWeight: 800,
                        color: "#7C938C",
                        background: "#EAF2EF",
                        border: "1.5px dashed #A9C8BF",
                        borderRadius: 10,
                        padding: "4px 14px",
                        letterSpacing: 3
                      }
                    },
                    "默写中 · " + String(curW.word || "").length + "字"
                  )
                  : React.createElement(
                    "span",
                    { style: { fontSize: "1.9rem", fontWeight: 800, color: "#0B6656", letterSpacing: 0.5, lineHeight: 1.2 } },
                    curW.word
                  ),
                (!dictationMode || dictationStatus === "ok" || dictationStatus === "revealed") &&
                curW.accent &&
                React.createElement(
                  "span",
                  { style: { fontSize: "0.9rem", color: "#6E857F", fontWeight: 600, marginTop: -8 } },
                  curW.accent
                ),
                // 4格掌握度竖条
                React.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column-reverse", gap: 2.5, marginLeft: 4 } },
                  [1, 2, 3, 4].map(function (lv) {
                    return React.createElement("span", {
                      key: lv,
                      style: {
                        width: 6,
                        height: 5,
                        borderRadius: 1.5,
                        background: (curProg.mastery || 0) >= lv ? "#0F6D5C" : "#DDE8E4"
                      }
                    });
                  })
                )
              ),
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 10, paddingTop: 4 } },
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      setDictationMode(function (prev) {
                        var next = !prev;
                        setDictationInput("");
                        setDictationStatus(null);
                        showToast(next ? "已开启遮词默写模式，请根据释义拼写" : "已退出默写模式");
                        return next;
                      });
                    },
                    title: dictationMode ? "退出遮词默写" : "遮住单词进行默写自测",
                    style: {
                      background: dictationMode ? "#E1F2EC" : "none",
                      border: dictationMode ? "1px solid #9ECDC0" : "none",
                      borderRadius: 8,
                      cursor: "pointer",
                      padding: dictationMode ? "3px 6px" : 2,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3
                    }
                  },
                  React.createElement(VIcon, { name: "edit", size: 18, color: dictationMode ? "#0F6D5C" : "#5E736D" }),
                  dictationMode && React.createElement("span", { style: { fontSize: "0.7rem", fontWeight: 700, color: "#0F6D5C" } }, "默写")
                ),
                React.createElement(
                  "button",
                  { onClick: handleToggleStar, style: { background: "none", border: "none", cursor: "pointer", padding: 2 } },
                  React.createElement(VIcon, { name: "star", size: 18, color: curProg.starred ? "#D68A27" : "#5E736D", filled: !!curProg.starred })
                ),
                React.createElement(
                  "button",
                  { onClick: handleAskAiMnemonic, style: { background: "none", border: "none", cursor: "pointer", padding: 2 } },
                  React.createElement(VIcon, { name: "info", size: 18, color: "#5E736D" })
                )
              )
            ),

            // 假名/音标 | 罗马音（默写未揭晓时自动遮挡防泄题）
            (!dictationMode || dictationStatus === "ok" || dictationStatus === "revealed") &&
            (curW.reading || curW.romaji) &&
            React.createElement(
              "div",
              { style: { fontSize: "0.94rem", color: "#7B8B87", marginTop: 4, marginBottom: 14 } },
              [curW.reading, curW.romaji].filter(Boolean).join(" | ")
            ),

            // 遮词默写输入面板
            dictationMode &&
            React.createElement(
              "div",
              {
                style: {
                  marginTop: 10,
                  marginBottom: 14,
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: dictationStatus === "ok" ? "#E8F6EE" : dictationStatus === "wrong" ? "#FDF0ED" : "#F3F8F6",
                  border: "1.5px solid " + (dictationStatus === "ok" ? "#4EA075" : dictationStatus === "wrong" ? "#D66556" : "#CBE2DA")
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", gap: 6, alignItems: "center" } },
                React.createElement("input", {
                  value: dictationInput,
                  onChange: function (e) {
                    setDictationInput(e.target.value);
                    if (dictationStatus === "wrong") setDictationStatus(null);
                  },
                  onKeyDown: function (e) {
                    if (e.key === "Enter") {
                      var ans = dictationInput.trim().toLowerCase();
                      if (!ans) return;
                      var ok =
                        ans === String(curW.word || "").trim().toLowerCase() ||
                        (curW.reading && ans === String(curW.reading).trim().toLowerCase());
                      setDictationStatus(ok ? "ok" : "wrong");
                      if (ok) speakWord(curW, curW.lang, 1.0);
                    }
                  },
                  placeholder: "看下方释义默写单词，按回车核对...",
                  style: {
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: 9,
                    border: "1px solid #C5DCD4",
                    background: "#FFF",
                    fontSize: "0.92rem",
                    fontWeight: 600,
                    color: "#1B2E29",
                    outline: "none"
                  }
                }),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      var ans = dictationInput.trim().toLowerCase();
                      if (!ans) {
                        showToast("请先输入默写内容");
                        return;
                      }
                      var ok =
                        ans === String(curW.word || "").trim().toLowerCase() ||
                        (curW.reading && ans === String(curW.reading).trim().toLowerCase());
                      setDictationStatus(ok ? "ok" : "wrong");
                      if (ok) speakWord(curW, curW.lang, 1.0);
                    },
                    style: {
                      padding: "8px 12px",
                      borderRadius: 9,
                      border: "none",
                      background: "#0F6D5C",
                      color: "#FFF",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "核对"
                ),
                dictationStatus !== "ok" &&
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      setDictationStatus("revealed");
                      speakWord(curW, curW.lang, 1.0);
                    },
                    style: {
                      padding: "8px 10px",
                      borderRadius: 9,
                      border: "1px solid #D5C5A3",
                      background: "#FFFBF0",
                      color: "#8A5E18",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "揭晓"
                )
              ),
              dictationStatus === "ok" &&
              React.createElement("div", { style: { marginTop: 6, fontSize: "0.78rem", fontWeight: 700, color: "#1B6B46" } }, "默写完全正确！原词与读音已为你揭晓。"),
              dictationStatus === "wrong" &&
              React.createElement("div", { style: { marginTop: 6, fontSize: "0.78rem", fontWeight: 700, color: "#B83B2E" } }, "拼写有误，请再试一次，或点击「揭晓」查看答案。"),
              dictationStatus === "revealed" &&
              React.createElement("div", { style: { marginTop: 6, fontSize: "0.78rem", fontWeight: 700, color: "#8A5E18" } }, "已揭晓原词：" + curW.word + (curW.reading ? "（" + curW.reading + "）" : ""))
            ),

            // 三联发音胶囊：标准发音 / 名士读(VoiceStudioEngine) / 慢速 + 名士助记按钮
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 18, flexWrap: "wrap" } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    speakWord(curW, curW.lang, 1.0);
                  },
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 13px", borderRadius: 999,
                    background: "#F1F5F4", border: "1px solid #DFECE8", color: "#3A4F4A", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "volume", size: 14, color: "#5E736D" }),
                React.createElement("span", null, "发音")
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    playCharacterVoice(getSpeakableText(curW), "vocab_word_" + curW.id);
                  },
                  title: "使用名士配置好的音色朗读当前单词",
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 13px", borderRadius: 999,
                    background: voiceState.key === "vocab_word_" + curW.id && voiceState.status !== "idle" ? "#0F6D5C" : "#E8F5F1",
                    border: "1px solid #BFE0D6",
                    color: voiceState.key === "vocab_word_" + curW.id && voiceState.status !== "idle" ? "#FFF" : "#0F6D5C",
                    fontSize: "0.8rem", fontWeight: 700, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "volume", size: 14, color: voiceState.key === "vocab_word_" + curW.id && voiceState.status !== "idle" ? "#FFF" : "#0F6D5C" }),
                React.createElement(
                  "span",
                  null,
                  voiceState.key === "vocab_word_" + curW.id && voiceState.status === "loading"
                    ? "合成中"
                    : ((selectedChar && selectedChar.name) || "名士") + "读"
                )
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    speakWord(curW, curW.lang, 0.62);
                  },
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 13px", borderRadius: 999,
                    background: "#F1F5F4", border: "1px solid #DFECE8", color: "#3A4F4A", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "volume", size: 14, color: "#5E736D" }),
                React.createElement("span", null, "慢速")
              ),
              React.createElement(
                "button",
                {
                  onClick: handleAskAiMnemonic,
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 12px", borderRadius: 999,
                    background: "#FFF8E3", border: "1px solid #EBD497", color: "#9C6B16", fontSize: "0.8rem", fontWeight: 700, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "spark", size: 14, color: "#9C6B16" }),
                React.createElement("span", null, aiBusy ? "思索中..." : "名士助记")
              )
            ),

            // 多维释义区（词性 / 原语 / 中文）
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 } },
              curW.pos &&
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "baseline", gap: 10 } },
                React.createElement("span", { style: { fontSize: "0.76rem", padding: "2px 7px", borderRadius: 5, background: "#E1F2EC", color: "#156B5B", fontWeight: 700, flexShrink: 0 } }, curW.pos),
                React.createElement("span", { style: { fontSize: "0.96rem", color: "#222E2B", fontWeight: 600 } }, dictationMode && dictationStatus !== "ok" && dictationStatus !== "revealed" ? "（默写中已隐藏词头）" : curW.word)
              ),
              curW.nativeDef &&
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "baseline", gap: 10 } },
                React.createElement("span", { style: { fontSize: "0.76rem", padding: "2px 7px", borderRadius: 5, background: "#E1F2EC", color: "#156B5B", fontWeight: 700, flexShrink: 0 } }, curW.lang === "ja" ? "日文" : "原释"),
                React.createElement("span", { style: { fontSize: "0.94rem", color: "#2D3B38", lineHeight: 1.5 } }, curW.nativeDef)
              ),
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "baseline", gap: 10 } },
                React.createElement("span", { style: { fontSize: "0.76rem", padding: "2px 7px", borderRadius: 5, background: "#E1F2EC", color: "#156B5B", fontWeight: 700, flexShrink: 0 } }, "中文"),
                React.createElement("span", { style: { fontSize: "0.98rem", color: "#1B2825", fontWeight: 600, lineHeight: 1.5 } }, curW.meaning)
              )
            ),

            // 名士助记卡（带名士语音播报按钮 + 自动生成的地道例句）
            aiMnemonic &&
            (typeof aiMnemonic === "string" ? aiMnemonic : aiMnemonic.mnemonic || aiMnemonic.exampleText) &&
            React.createElement(
              "div",
              {
                style: {
                  background: "#FFFBEF",
                  border: "1px solid #EBD79E",
                  borderRadius: 12,
                  padding: "10px 12px",
                  fontSize: "0.84rem",
                  color: "#5C4724",
                  lineHeight: 1.55,
                  marginBottom: 14
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 } },
                React.createElement("strong", { style: { color: "#A87018" } }, ((selectedChar && selectedChar.name) || "名士") + "助记："),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      var speakTxt = typeof aiMnemonic === "string" ? aiMnemonic : aiMnemonic.mnemonic || aiMnemonic.exampleText;
                      playCharacterVoice(speakTxt, "vocab_mnemonic_" + curW.id);
                    },
                    style: {
                      display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 9px", borderRadius: 999,
                      background: voiceState.key === "vocab_mnemonic_" + curW.id && voiceState.status !== "idle" ? "#0F6D5C" : "#FFF",
                      border: "1px solid #DFC484",
                      color: voiceState.key === "vocab_mnemonic_" + curW.id && voiceState.status !== "idle" ? "#FFF" : "#8A5E18",
                      fontSize: "0.72rem", fontWeight: 700, cursor: "pointer"
                    }
                  },
                  React.createElement(VIcon, { name: "volume", size: 12, color: voiceState.key === "vocab_mnemonic_" + curW.id && voiceState.status !== "idle" ? "#FFF" : "#8A5E18" }),
                  React.createElement("span", null, voiceState.key === "vocab_mnemonic_" + curW.id && voiceState.status === "loading" ? "合成中" : "语音播报")
                )
              ),
              React.createElement("div", null, typeof aiMnemonic === "string" ? aiMnemonic : aiMnemonic.mnemonic),
              typeof aiMnemonic === "object" &&
              aiMnemonic.exampleText &&
              React.createElement(
                "div",
                {
                  style: {
                    marginTop: 8,
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "#F4FBF8",
                    border: "1px solid #CBE6DD"
                  }
                },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 3 } },
                  React.createElement("span", { style: { fontSize: "0.72rem", fontWeight: 700, color: "#0F6D5C" } }, "地道例句（已自动收录）"),
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        speakWord(aiMnemonic.exampleText, curW.lang, 0.92);
                      },
                      style: {
                        display: "inline-flex", alignItems: "center", gap: 3, padding: "2px 8px", borderRadius: 999,
                        background: "#FFF", border: "1px solid #BFE0D6", color: "#0F6D5C", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer"
                      }
                    },
                    React.createElement(VIcon, { name: "volume", size: 11, color: "#0F6D5C" }),
                    React.createElement("span", null, "朗读")
                  )
                ),
                React.createElement("div", { style: { fontSize: "0.86rem", fontWeight: 600, color: "#19332D" } }, aiMnemonic.exampleText),
                aiMnemonic.exampleCn &&
                React.createElement("div", { style: { fontSize: "0.78rem", color: "#58706A", marginTop: 2 } }, aiMnemonic.exampleCn)
              )
            ),

            // 笔记操作行（复刻图 1：+ 添加笔记 / 笔记专区）
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: 10, marginBottom: 20, flexWrap: "wrap" } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowNoteModal(true);
                  },
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 12px", borderRadius: 999,
                    background: "#F4F7F6", border: "1px solid #DFE9E6", color: "#4D635D", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "plus", size: 13, color: "#4D635D" }),
                React.createElement("span", null, "添加笔记")
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowNoteModal(true);
                  },
                  style: {
                    display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 12px", borderRadius: 999,
                    background: "#F4F7F6", border: "1px solid #DFE9E6", color: "#4D635D", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "book", size: 13, color: "#4D635D" }),
                React.createElement("span", null, "笔记专区 (" + wordNotes.length + ")")
              )
            ),

            // 单词例句区（复刻图 1 上假名 + 词块下划线 + 下罗马音 + 等级绿标）
            React.createElement("div", { style: { height: 1, background: "#E8F0ED", marginBottom: 16 } }),
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 } },
              React.createElement(
                "span",
                { style: { fontSize: "0.94rem", fontWeight: 700, color: "#1A2E2A", borderBottom: "2.5px solid #0F6D5C", paddingBottom: 3 } },
                "单词例句"
              ),
              curW.examples &&
              curW.examples[0] &&
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 12 } },
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      try {
                        root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText(curW.examples[0].text);
                        showToast("已复制例句");
                      } catch (_) { }
                    },
                    style: { background: "none", border: "none", cursor: "pointer", padding: 2 }
                  },
                  React.createElement(VIcon, { name: "copy", size: 16, color: "#5E736D" })
                ),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      speakWord(curW.examples[0].text, curW.lang, 0.95);
                    },
                    style: { background: "none", border: "none", cursor: "pointer", padding: 2 }
                  },
                  React.createElement(VIcon, { name: "volume", size: 18, color: "#0F6D5C" })
                )
              )
            ),
            curW.examples && curW.examples.length > 0
              ? React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: 12 } },
                curW.examples[0].tokens
                  ? React.createElement(
                    "div",
                    { style: { display: "flex", flexWrap: "wrap", gap: "8px 6px", alignItems: "flex-end" } },
                    curW.examples[0].tokens.map(function (tk, ti) {
                      return React.createElement(
                        "div",
                        { key: ti, style: { display: "inline-flex", flexDirection: "column", alignItems: "center" } },
                        React.createElement("span", { style: { fontSize: "0.68rem", color: "#6F827D", minHeight: 14 } }, tk.ruby || ""),
                        React.createElement(
                          "span",
                          {
                            style: {
                              fontSize: "1.12rem",
                              fontWeight: tk.highlight ? 700 : 500,
                              color: tk.highlight ? "#0B6656" : "#1F2E2B",
                              borderBottom: tk.ruby || tk.highlight ? "1.5px solid #2A7F6E" : "none",
                              paddingBottom: 1
                            }
                          },
                          tk.text
                        ),
                        React.createElement("span", { style: { fontSize: "0.68rem", color: "#8B9B96", minHeight: 14, marginTop: 2 } }, tk.romaji || "")
                      );
                    })
                  )
                  : React.createElement(
                    "div",
                    { style: { fontSize: "1.02rem", color: "#1E2D2A", lineHeight: 1.6 } },
                    curW.examples[0].text
                  ),
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: 8 } },
                  curW.level &&
                  React.createElement(
                    "span",
                    {
                      style: {
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#E2F2E6",
                        color: "#348454",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        flexShrink: 0
                      }
                    },
                    curW.level
                  ),
                  React.createElement("span", { style: { fontSize: "0.9rem", color: "#4C5E59" } }, curW.examples[0].translation)
                )
              )
              : React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 } },
                React.createElement("div", { style: { fontSize: "0.82rem", color: "#8FA09B" } }, "该词条暂无自带例句。"),
                React.createElement(
                  "button",
                  {
                    disabled: aiBusy,
                    onClick: function () {
                      handleAskAiMnemonic();
                    },
                    style: {
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "6px 12px",
                      borderRadius: 999,
                      background: "#FFF8E3",
                      border: "1px solid #EBD497",
                      color: "#9C6B16",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  React.createElement(VIcon, { name: "spark", size: 13, color: "#9C6B16" }),
                  React.createElement(
                    "span",
                    null,
                    aiBusy ? "名士正结合世界书构思..." : "请" + ((selectedChar && selectedChar.name) || "名士") + "结合世界书造一句活人感例句"
                  )
                )
              ),

            // 真·跟读评测条（实时声波录音 / 准确度打分 / 听自己 vs 听原声对比）
            (isRecording || shadowResult) &&
            React.createElement(
              "div",
              {
                style: {
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: isRecording ? "#FFF4F1" : "#F3FAF7",
                  border: "1px solid " + (isRecording ? "#F0C0B5" : "#C6E3D9"),
                  display: "flex",
                  flexDirection: "column",
                  gap: 8
                }
              },
              isRecording
                ? React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 } },
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: 8 } },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "flex-end", gap: 3, height: 18 } },
                      [0.5, 0.85, 1.0, 0.75, 0.45].map(function (mult, bi) {
                        var h = Math.max(4, Math.min(18, Math.round(4 + micLevel * 16 * mult)));
                        return React.createElement("span", {
                          key: bi,
                          style: { width: 3.5, height: h, borderRadius: 99, background: "#C95232", transition: "height 0.08s ease" }
                        });
                      })
                    ),
                    React.createElement("span", { style: { fontSize: "0.8rem", fontWeight: 700, color: "#A83B22" } }, "正在录音跟读，读完点右侧停止...")
                  ),
                  React.createElement(
                    "button",
                    {
                      onClick: handleSpeechShadowing,
                      style: { padding: "4px 10px", borderRadius: 999, background: "#C95232", color: "#FFF", border: "none", fontSize: "0.74rem", fontWeight: 700, cursor: "pointer" }
                    },
                    "停止并评测"
                  )
                )
                : shadowResult &&
                shadowResult.evaluation &&
                React.createElement(
                  React.Fragment,
                  null,
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 } },
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 6 } },
                      React.createElement(
                        "span",
                        {
                          style: {
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: shadowResult.evaluation.score >= 80 ? "#0F6D5C" : shadowResult.evaluation.score >= 60 ? "#C88A26" : "#C95232",
                            color: "#FFF",
                            fontSize: "0.74rem",
                            fontWeight: 800
                          }
                        },
                        shadowResult.evaluation.score > 0 ? shadowResult.evaluation.score + " 分" : "未检出"
                      ),
                      React.createElement("span", { style: { fontSize: "0.8rem", fontWeight: 700, color: "#1E3A36" } }, shadowResult.evaluation.grade)
                    ),
                    React.createElement(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: 6 } },
                      shadowResult.audioUrl &&
                      React.createElement(
                        "button",
                        {
                          onClick: function () {
                            if (root.XiuyiVocabAudioEngine && typeof root.XiuyiVocabAudioEngine.playBlobUrl === "function") {
                              setIsPlayingSelf(true);
                              root.XiuyiVocabAudioEngine.playBlobUrl(shadowResult.audioUrl, function () {
                                setIsPlayingSelf(false);
                              });
                            }
                          },
                          style: {
                            display: "inline-flex", alignItems: "center", gap: 3, padding: "3px 9px", borderRadius: 999,
                            background: isPlayingSelf ? "#0F6D5C" : "#FFF", border: "1px solid #9ECDC0",
                            color: isPlayingSelf ? "#FFF" : "#0F6D5C", fontSize: "0.72rem", fontWeight: 700, cursor: "pointer"
                          }
                        },
                        React.createElement(VIcon, { name: "volume", size: 11, color: isPlayingSelf ? "#FFF" : "#0F6D5C" }),
                        isPlayingSelf ? "回放中" : "听自己"
                      ),
                      React.createElement(
                        "button",
                        {
                          onClick: function () {
                            speakWord(shadowResult.targetText || currentStudyWord, currentStudyWord.lang, 0.92);
                          },
                          style: {
                            display: "inline-flex", alignItems: "center", gap: 3, padding: "3px 9px", borderRadius: 999,
                            background: "#FFF", border: "1px solid #DFC484", color: "#8A5E18", fontSize: "0.72rem", fontWeight: 700, cursor: "pointer"
                          }
                        },
                        React.createElement(VIcon, { name: "volume", size: 11, color: "#8A5E18" }),
                        "听原声"
                      )
                    )
                  ),
                  // 逐词准确度高亮
                  shadowResult.evaluation.tokens &&
                  shadowResult.evaluation.tokens.length > 0 &&
                  React.createElement(
                    "div",
                    { style: { display: "flex", flexWrap: "wrap", gap: 4, fontSize: "0.78rem", fontWeight: 700 } },
                    shadowResult.evaluation.tokens.map(function (tk, ti) {
                      return React.createElement(
                        "span",
                        {
                          key: ti,
                          style: {
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: tk.ok ? "#DCF2E7" : "#FCE4E0",
                            color: tk.ok ? "#156343" : "#B42318"
                          }
                        },
                        tk.text
                      );
                    })
                  ),
                  shadowResult.evaluation.recognizedText &&
                  React.createElement("div", { style: { fontSize: "0.72rem", color: "#58706A" } }, "识别结果：" + shadowResult.evaluation.recognizedText),
                  React.createElement("div", { style: { fontSize: "0.72rem", color: "#687D77" } }, shadowResult.evaluation.tip)
                )
            ),

            // 右侧悬浮跟读麦克风圆钮
            React.createElement(
              "div",
              {
                style: {
                  position: "fixed",
                  right: 16,
                  bottom: 92,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4
                }
              },
              React.createElement(
                "button",
                {
                  onClick: handleSpeechShadowing,
                  style: {
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    background: isRecording ? "#C95232" : "#DCEFE9",
                    border: "1.5px solid #B5DDD2",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 4px 12px rgba(15, 109, 92, 0.16)",
                    cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "mic", size: 20, color: isRecording ? "#FFF" : "#0F6D5C" })
              ),
              React.createElement("span", { style: { fontSize: "0.66rem", color: "#6F837E" } }, isRecording ? "聆听中" : "点击跟读")
            )
          ),

        // 底部双大键（浅薄荷底 + 洗脑 / 下一词，复刻图 1）
        !studySession.finished &&
        React.createElement(
          "div",
          {
            style: {
              padding: "12px 18px",
              paddingBottom: "max(16px, env(safe-area-inset-bottom))",
              background: "#D8EEE8",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              flexShrink: 0
            }
          },
          React.createElement(
            "button",
            {
              onClick: function () {
                handleStudyAction("wash");
              },
              style: {
                flex: 1,
                padding: "11px 16px",
                borderRadius: 999,
                background: "#FFFFFF",
                border: "1.5px solid #BFE0D6",
                color: "#1B3B35",
                fontSize: "0.94rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: "pointer"
              }
            },
            React.createElement(VIcon, { name: "refresh", size: 16, color: "#0F6D5C" }),
            React.createElement("span", null, "洗脑")
          ),
          React.createElement(
            "button",
            {
              onClick: function () {
                handleStudyAction("known");
              },
              style: {
                flex: 1.25,
                padding: "11px 18px",
                borderRadius: 999,
                background: "#0D6A59",
                border: "none",
                color: "#FFFFFF",
                fontSize: "0.96rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                boxShadow: "0 4px 12px rgba(13, 106, 89, 0.28)",
                cursor: "pointer"
              }
            },
            React.createElement(VIcon, { name: "arrowRight", size: 16, color: "#FFF" }),
            React.createElement("span", null, "下一词")
          )
        ),

        // 笔记弹窗
        showNoteModal &&
        curW &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowNoteModal(false);
            },
            style: { position: "fixed", inset: 0, zIndex: 9700, background: "rgba(20, 32, 28, 0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: { width: "100%", maxWidth: 480, maxHeight: "70vh", background: "#FFFDF6", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, display: "flex", flexDirection: "column", gap: 10 }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#1A332D" } }, "笔记专区 · " + curW.word),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowNoteModal(false);
                  },
                  style: { background: "none", border: "none", cursor: "pointer" }
                },
                React.createElement(VIcon, { name: "close", size: 18, color: "#5E736D" })
              )
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: 8 } },
              React.createElement("input", {
                value: noteInput,
                onChange: function (e) {
                  setNoteInput(e.target.value);
                },
                placeholder: "记下你的记忆窍门或搭配用法...",
                style: { flex: 1, padding: "8px 12px", borderRadius: 10, border: "1px solid #CFE3DC", fontSize: "0.84rem", outline: "none" }
              }),
              React.createElement(
                "button",
                {
                  onClick: async function () {
                    if (!noteInput.trim()) return;
                    var updated = await Store.addWordNote(curW.id, noteInput.trim(), "楼主笔记");
                    setWordNotes(updated);
                    setNoteInput("");
                    showToast("笔记已保存");
                  },
                  style: { padding: "8px 14px", borderRadius: 10, background: "#0F6D5C", color: "#FFF", border: "none", fontWeight: 700, cursor: "pointer" }
                },
                "保存"
              )
            ),
            React.createElement(
              "div",
              { style: { overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, maxHeight: 220 } },
              wordNotes.length === 0
                ? React.createElement("div", { style: { fontSize: "0.8rem", color: "#8BA09A", textAlign: "center", padding: 16 } }, "暂无笔记，写下第一条记忆心得吧。")
                : wordNotes.map(function (n) {
                  return React.createElement(
                    "div",
                    { key: n.id, style: { background: "#FFF", border: "1px solid #E4ECE9", borderRadius: 10, padding: "8px 10px", fontSize: "0.82rem", color: "#2D3D39" } },
                    n.content
                  );
                })
            )
          )
        ),

        // Toast
        toast &&
        React.createElement(
          "div",
          {
            style: {
              position: "fixed",
              top: 66,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(24, 42, 37, 0.88)",
              color: "#FFF",
              padding: "6px 14px",
              borderRadius: 999,
              fontSize: "0.78rem",
              zIndex: 9800,
              whiteSpace: "nowrap"
            }
          },
          toast
        )
      );
    }

    // =========================================================================
    // 5. 主导航容器（简约明亮奶油浅黄 + 底部 4 Tab 栏）
    // =========================================================================
    var cardStyle = {
      background: "rgba(255, 255, 255, 0.92)",
      borderRadius: 16,
      padding: 14,
      border: "1px solid #EFE2BC",
      boxShadow: "0 4px 14px rgba(176, 142, 62, 0.08)"
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9500,
          background: "linear-gradient(180deg, #FFFDF4 0%, #FDF4D7 100%)",
          display: "flex",
          flexDirection: "column",
          fontFamily: '"Plus Jakarta Sans", "PingFang SC", sans-serif',
          color: "#3A3122",
          overflow: "hidden"
        }
      },

      // 顶部极简浅黄导航头
      React.createElement(
        "div",
        {
          style: {
            padding: "10px 14px",
            paddingTop: "max(14px, env(safe-area-inset-top))",
            background: "rgba(255, 252, 240, 0.92)",
            borderBottom: "1px solid #F0E3BC",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0
          }
        },
        React.createElement(
          "button",
          {
            onClick: onClose,
            style: {
              display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 10px", borderRadius: 999,
              background: "#FFF", border: "1px solid #E6D5A6", color: "#5E4C2A", fontSize: "0.78rem", fontWeight: 700, cursor: "pointer"
            }
          },
          React.createElement(VIcon, { name: "back", size: 15, color: "#5E4C2A" }),
          React.createElement("span", null, "桌面")
        ),
        React.createElement(
          "div",
          { style: { fontSize: "1.02rem", fontWeight: 800, color: "#156354", letterSpacing: 1 } },
          "绣衣词场"
        ),
        React.createElement(
          "button",
          {
            onClick: function () {
              setShowCharModal(true);
            },
            title: "切换陪背名士",
            style: {
              display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 999,
              background: "#FEF2CE", border: "1px solid #EBD497", fontSize: "0.74rem", fontWeight: 700, color: "#7A5214", cursor: "pointer"
            }
          },
          React.createElement("span", null, "陪背 · " + ((selectedChar && selectedChar.name) || "选名士"))
        )
      ),

      // 陪背名士切换弹窗（han-avatar-delivery）
      showCharModal &&
      React.createElement(
        "div",
        {
          onClick: function () {
            setShowCharModal(false);
          },
          style: { position: "fixed", inset: 0, zIndex: 9750, background: "rgba(32, 24, 18, 0.48)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) {
              e.stopPropagation();
            },
            style: { width: "100%", maxWidth: 360, maxHeight: "72vh", background: "#FFFDF6", borderRadius: 18, padding: 16, display: "flex", flexDirection: "column", gap: 10 }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement("strong", { style: { color: "#3A3122" } }, "选择陪背名士（支持专属人设与音色）"),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharModal(false);
                },
                style: { background: "none", border: "none", cursor: "pointer" }
              },
              React.createElement(VIcon, { name: "close", size: 16, color: "#6E5A36" })
            )
          ),
          React.createElement(
            "div",
            { style: { overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
            availableChars.map(function (c) {
              var isSel = selectedChar && String(selectedChar.id) === String(c.id);
              var av = c.avatar || xiuyiAvatarMap[c.name] || "";
              return React.createElement(
                "div",
                {
                  key: c.id,
                  onClick: function () {
                    setSelectedChar(c);
                    try {
                      localStorage.setItem(CHAR_STORAGE_KEY, String(c.id));
                    } catch (_) { }
                    setShowCharModal(false);
                    showToast("已邀【" + c.name + "】陪背词汇");
                  },
                  style: {
                    padding: "8px 6px", borderRadius: 12, cursor: "pointer",
                    background: isSel ? "#EEF8F5" : "#FFF",
                    border: isSel ? "1.5px solid #0F6D5C" : "1px solid #EFE1BC",
                    display: "flex", flexDirection: "column", alignItems: "center", gap: 5
                  }
                },
                typeof root.WaterMirrorAvatar === "function"
                  ? React.createElement(root.WaterMirrorAvatar, { avatar: av, avatarId: c.avatarId || c.id, name: c.name, size: 40 })
                  : React.createElement(
                    "div",
                    { style: { width: 40, height: 40, borderRadius: "50%", background: "#E5F2EE", color: "#0F6D5C", fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" } },
                    c.name.slice(0, 1)
                  ),
                React.createElement("span", { style: { fontSize: "0.73rem", color: "#3A3122", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.name)
              );
            })
          )
        )
      ),

      // 中间滚动内容区
      React.createElement(
        "div",
        { style: { flex: 1, overflowY: "auto", padding: "14px 14px 20px", display: "flex", flexDirection: "column", gap: 12 } },

        // -------------------- TAB 1: 词场主页 --------------------
        tab === "home" &&
        React.createElement(
          React.Fragment,
          null,
          // 今日概览卡
          React.createElement(
            "div",
            { style: cardStyle },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
              React.createElement("span", { style: { fontWeight: 700, fontSize: "0.9rem", color: "#4D3D22" } }, "今日学习进度"),
              React.createElement("span", { style: { fontSize: "0.76rem", color: "#9C7A3C", fontWeight: 700 } }, "本轮目标 " + (meta.dailyGoal || 20) + " 词")
            ),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, textAlign: "center" } },
              [
                { label: "今日已学", val: meta.todayStudied || 0, color: "#0F6D5C" },
                { label: "待复习", val: (curveStats && curveStats.dueToday) || 0, color: "#C66D28" },
                { label: "已精通", val: (curveStats && curveStats.mastered) || 0, color: "#3A7D54" }
              ].map(function (st, i) {
                return React.createElement(
                  "div",
                  { key: i, style: { background: "#FFFBF0", borderRadius: 12, padding: "8px 4px", border: "1px solid #F2E5C2" } },
                  React.createElement("div", { style: { fontSize: "1.25rem", fontWeight: 800, color: st.color } }, st.val),
                  React.createElement("div", { style: { fontSize: "0.7rem", color: "#857350", marginTop: 2 } }, st.label)
                );
              })
            ),
            // 自定义背诵词数选择器（快捷档位 + 自定义数字）
            React.createElement(
              "div",
              { style: { marginTop: 10, paddingTop: 10, borderTop: "1px dashed #F0E3BF", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 } },
              React.createElement("span", { style: { fontSize: "0.74rem", color: "#7B6846", fontWeight: 700, marginRight: 2 } }, "每轮词数"),
              [10, 20, 30, 50, 100].map(function (num) {
                var activeGoal = (meta.dailyGoal || 20) === num;
                return React.createElement(
                  "button",
                  {
                    key: num,
                    onClick: function () {
                      applyDailyGoal(num);
                    },
                    style: {
                      padding: "3px 9px",
                      borderRadius: 999,
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      background: activeGoal ? "#0F6D5C" : "#FFFBF0",
                      color: activeGoal ? "#FFF" : "#6B5733",
                      border: "1px solid " + (activeGoal ? "#0F6D5C" : "#E8D7AC")
                    }
                  },
                  num + "词"
                );
              }),
              React.createElement(
                "div",
                { style: { display: "inline-flex", alignItems: "center", gap: 4, marginLeft: "auto" } },
                React.createElement("input", {
                  type: "number",
                  min: 5,
                  max: 500,
                  value: customGoal,
                  onChange: function (e) {
                    setCustomGoal(e.target.value);
                  },
                  onKeyDown: function (e) {
                    if (e.key === "Enter" && customGoal) applyDailyGoal(customGoal);
                  },
                  placeholder: "自定义",
                  style: {
                    width: 58,
                    padding: "3px 6px",
                    borderRadius: 8,
                    border: "1px solid #DFCCA0",
                    background: "#FFF",
                    fontSize: "0.74rem",
                    color: "#3D311E",
                    textAlign: "center"
                  }
                }),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      if (customGoal) applyDailyGoal(customGoal);
                    },
                    style: {
                      padding: "3px 8px",
                      borderRadius: 8,
                      background: "#F4E5BC",
                      border: "1px solid #DFC484",
                      color: "#5E4315",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: "pointer"
                    }
                  },
                  "设定"
                )
              )
            )
          ),

          // 当前词书与大号「开始背词」主卡
          React.createElement(
            "div",
            { style: Object.assign({}, cardStyle, { background: "linear-gradient(135deg, #FFFFFF 0%, #F4FBF8 100%)", borderColor: "#CBE6DD" }) },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 } },
              React.createElement("span", { style: { fontSize: "0.72rem", padding: "2px 8px", borderRadius: 999, background: "#E1F2EC", color: "#0F6D5C", fontWeight: 700 } }, "当前在背"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setTab("library");
                  },
                  style: { background: "none", border: "none", color: "#0F6D5C", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer" }
                },
                "切换词书 →"
              )
            ),
            React.createElement(
              "div",
              { style: { fontSize: "1.14rem", fontWeight: 800, color: "#153A33", marginBottom: 4 } },
              (activeBook && activeBook.name) || "未选择词书"
            ),
            React.createElement(
              "div",
              { style: { fontSize: "0.78rem", color: "#687D77", marginBottom: 12 } },
              "共 " + words.length + " 词 · 未学 " + ((curveStats && curveStats.unlearned) || 0) + " 词 · 错词 " + ((curveStats && curveStats.wrongCount) || 0) + " 词"
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: 10 } },
              React.createElement(
                "button",
                {
                  onClick: function () {
                    launchStudy("classic");
                  },
                  style: {
                    flex: 1.5, padding: "11px 16px", borderRadius: 999, background: "#0F6D5C", color: "#FFF", border: "none",
                    fontSize: "0.94rem", fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 12px rgba(15, 109, 92, 0.24)"
                  }
                },
                "开始背词（本轮 " + Math.min(words.length || (meta.dailyGoal || 20), meta.dailyGoal || 20) + " 词）"
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    launchStudy("wrong");
                  },
                  style: {
                    flex: 1, padding: "11px 10px", borderRadius: 999, background: "#FFF", color: "#B8552E", border: "1.5px solid #E5B39B",
                    fontSize: "0.84rem", fontWeight: 700, cursor: "pointer"
                  }
                },
                "复习错词"
              )
            )
          ),

          // 快捷导航四宫格（词库导入 / 单词训练 / 单词游戏 / 记忆曲线）
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 } },
            [
              { title: "词库导入", sub: "JSON / TXT / MD / GitHub", icon: "upload", color: "#B87A1E", onClick: function () { setTab("library"); } },
              { title: "单词训练", sub: "看词 · 听音 · 语境拼写", icon: "edit", color: "#0F6D5C", onClick: function () { setPracticeSub("quiz"); startQuiz("quiz"); setTab("practice"); } },
              { title: "单词游戏", sub: "词义连连看消消乐", icon: "game", color: "#7B4E9C", onClick: function () { setPracticeSub("match"); setTab("practice"); } },
              { title: "记忆曲线", sub: "艾宾浩斯 7 日负荷", icon: "curve", color: "#C65A38", onClick: function () { setTab("curve"); } }
            ].map(function (nav, idx) {
              return React.createElement(
                "div",
                {
                  key: idx,
                  onClick: nav.onClick,
                  style: Object.assign({}, cardStyle, { display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: 12 })
                },
                React.createElement(
                  "div",
                  { style: { width: 38, height: 38, borderRadius: 11, background: "#FFF8E3", border: "1px solid #F0DFB0", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } },
                  React.createElement(VIcon, { name: nav.icon, size: 18, color: nav.color })
                ),
                React.createElement(
                  "div",
                  { style: { minWidth: 0 } },
                  React.createElement("div", { style: { fontWeight: 700, fontSize: "0.88rem", color: "#3D311E" } }, nav.title),
                  React.createElement("div", { style: { fontSize: "0.7rem", color: "#8C7B5C", marginTop: 2 } }, nav.sub)
                )
              );
            })
          )
        ),

        // -------------------- TAB 2: 词库导入与管理 --------------------
        tab === "library" &&
        React.createElement(
          React.Fragment,
          null,
          // Supabase 跨端云同步卡片栏
          React.createElement(
            "div",
            {
              style: Object.assign({}, cardStyle, {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 12px",
                background: "#EEF8F5",
                border: "1px solid #C8E2DA"
              })
            },
            React.createElement(
              "div",
              { style: { minWidth: 0, flex: 1 } },
              React.createElement("div", { style: { fontWeight: 700, fontSize: "0.84rem", color: "#0F6D5C" } }, "Supabase 跨端云同步"),
              React.createElement(
                "div",
                { style: { fontSize: "0.7rem", color: "#4D6D65", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                cloudSyncBusy
                  ? cloudSyncBusy
                  : (cloudSyncInfo.lastSyncAt
                    ? ("上次同步：" + new Date(cloudSyncInfo.lastSyncAt).toLocaleString())
                    : (cloudSyncInfo.configured ? "已接入隐私与安全 Supabase 接口，可一键双端同步" : "复用隐私与安全中的 Supabase 配置，点击前往配置"))
              )
            ),
            React.createElement(
              "button",
              {
                type: "button",
                disabled: Boolean(cloudSyncBusy),
                onClick: handleCloudSyncVocab,
                style: {
                  padding: "6px 13px",
                  borderRadius: 999,
                  border: "none",
                  background: "#0F6D5C",
                  color: "#FFFFFF",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  cursor: cloudSyncBusy ? "not-allowed" : "pointer",
                  whiteSpace: "nowrap",
                  opacity: cloudSyncBusy ? 0.6 : 1
                }
              },
              cloudSyncBusy ? "同步中..." : (cloudSyncInfo.configured ? "一键同步" : "去配置")
            )
          ),

          React.createElement(
            "div",
            { style: cardStyle },
            React.createElement("div", { style: { fontWeight: 700, fontSize: "0.92rem", color: "#4A3A20", marginBottom: 10 } }, "导入新词库"),
            React.createElement(
              "div",
              { style: { display: "flex", gap: 6, marginBottom: 10 } },
              [
                { id: "paste", label: "粘贴 / 预览" },
                { id: "file", label: "本地文件" },
                { id: "github", label: "GitHub 开源库" }
              ].map(function (m) {
                var on = importMode === m.id;
                return React.createElement(
                  "button",
                  {
                    key: m.id,
                    onClick: function () {
                      setImportMode(m.id);
                    },
                    style: {
                      flex: 1, padding: "6px 8px", borderRadius: 999, fontSize: "0.76rem", fontWeight: 700, cursor: "pointer",
                      background: on ? "#0F6D5C" : "#FFFBF0", color: on ? "#FFF" : "#6E5A36", border: "1px solid " + (on ? "#0F6D5C" : "#E8D7AC")
                    }
                  },
                  m.label
                );
              })
            ),

            importMode === "file" &&
            React.createElement(
              "div",
              { style: { textAlign: "center", padding: "18px 10px", border: "1.5px dashed #D8C28B", borderRadius: 12, background: "#FFFDF6" } },
              React.createElement("div", { style: { fontSize: "0.8rem", color: "#7B6846", marginBottom: 10 } }, "支持 .json / .txt / .md / .csv / .tsv（自动适配 qwerty-learner、KyleBing、OpenJLPT 等）"),
              React.createElement("input", { type: "file", accept: ".json,.txt,.md,.csv,.tsv", onChange: handleFileUpload, style: { fontSize: "0.8rem", maxWidth: "100%" } })
            ),

            importMode === "github" &&
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8 } },
              React.createElement(
                "div",
                { style: { display: "flex", gap: 6 } },
                React.createElement("input", {
                  value: githubUrl,
                  onChange: function (e) {
                    setGithubUrl(e.target.value);
                  },
                  placeholder: "粘贴 GitHub Raw JSON 链接...",
                  style: { flex: 1, padding: "7px 10px", borderRadius: 10, border: "1px solid #E5D4A8", fontSize: "0.78rem" }
                }),
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      handleFetchGithub(githubUrl, "");
                    },
                    disabled: fetchingUrl,
                    style: { padding: "7px 12px", borderRadius: 10, background: "#0F6D5C", color: "#FFF", border: "none", fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }
                  },
                  fetchingUrl ? "拉取中" : "拉取"
                )
              ),
              Store.GITHUB_PRESETS.map(function (pre) {
                return React.createElement(
                  "div",
                  { key: pre.id, style: { padding: "8px 10px", borderRadius: 10, background: "#FFFBF0", border: "1px solid #EFE1BC", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } },
                  React.createElement(
                    "div",
                    { style: { minWidth: 0 } },
                    React.createElement("div", { style: { fontSize: "0.8rem", fontWeight: 700, color: "#43341D" } }, pre.name),
                    React.createElement("div", { style: { fontSize: "0.7rem", color: "#8A7858" } }, pre.desc)
                  ),
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        handleFetchGithub(pre.url, pre.name);
                      },
                      disabled: fetchingUrl,
                      style: { padding: "5px 10px", borderRadius: 999, background: "#E5F4EF", border: "1px solid #B5DDD2", color: "#0F6D5C", fontSize: "0.74rem", fontWeight: 700, flexShrink: 0, cursor: "pointer" }
                    },
                    "一键拉取"
                  )
                );
              })
            ),

            importMode === "paste" &&
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8 } },
              React.createElement("input", {
                value: importBookName,
                onChange: function (e) {
                  setImportBookName(e.target.value);
                },
                placeholder: "新词书名称（例如：考研核心词 / JLPT N2）",
                style: { padding: "7px 10px", borderRadius: 10, border: "1px solid #E5D4A8", fontSize: "0.82rem" }
              }),
              importBusyText &&
              React.createElement(
                "div",
                { style: { background: "#FFFBEF", border: "1px solid #EBD79E", borderRadius: 10, padding: "8px 10px" } },
                React.createElement("div", { style: { fontSize: "0.76rem", fontWeight: 700, color: "#8A5E18", marginBottom: 6 } }, importBusyText),
                React.createElement(
                  "div",
                  { style: { height: 7, borderRadius: 999, background: "#F2E4BE", overflow: "hidden" } },
                  React.createElement("div", { style: { width: importPct + "%", height: "100%", background: "#0F6D5C", transition: "width 0.15s" } })
                )
              ),
              stagedImport
                ? React.createElement(
                  "div",
                  { style: { background: "#EEF8F5", border: "1px solid #BFE0D6", borderRadius: 12, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 } },
                  React.createElement(
                    "div",
                    { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                    React.createElement(
                      "span",
                      { style: { fontSize: "0.8rem", fontWeight: 700, color: "#0F6D5C" } },
                      "大词库已就绪：" + stagedImport.words.length + " 词（" + stagedImport.format + "）"
                    ),
                    React.createElement(
                      "button",
                      {
                        onClick: function () {
                          setStagedImport(null);
                        },
                        style: { background: "none", border: "none", color: "#8A5E18", fontSize: "0.74rem", fontWeight: 700, cursor: "pointer" }
                      },
                      "清除重选"
                    )
                  ),
                  React.createElement(
                    "div",
                    { style: { fontSize: "0.74rem", color: "#3A544E", lineHeight: 1.55 } },
                    stagedImport.sample.map(function (sw, si) {
                      return React.createElement("div", { key: si }, (si + 1) + ". " + sw.word + (sw.reading ? " " + sw.reading : "") + " — " + sw.meaning.slice(0, 26));
                    })
                  )
                )
                : React.createElement("textarea", {
                  value: pasteText,
                  onChange: function (e) {
                    var val = e.target.value;
                    if (val.length > 30000) {
                      stageLargeTextAsync(val, importBookName || "粘贴大词库", "大段文本粘贴");
                    } else {
                      setPasteText(val);
                    }
                  },
                  rows: 5,
                  placeholder: "直接粘贴 JSON、Markdown 表格或每行一个词（超过 3 万字自动切换零卡顿大词库模式）...",
                  style: { padding: 10, borderRadius: 10, border: "1px solid #E5D4A8", fontSize: "0.78rem", resize: "vertical", fontFamily: "monospace" }
                }),
              !stagedImport &&
              parsedPreview &&
              React.createElement(
                "div",
                { style: { fontSize: "0.76rem", color: "#0F6D5C", background: "#EEF8F5", padding: "6px 10px", borderRadius: 8 } },
                "已识别格式【" + parsedPreview.format + "】，共解析出 " + parsedPreview.words.length + " 条去重词汇" +
                (parsedPreview.words[0] ? "（首词：" + parsedPreview.words[0].word + " - " + parsedPreview.words[0].meaning.slice(0, 14) + "）" : "")
              ),
              React.createElement(
                "button",
                {
                  onClick: handleConfirmImport,
                  disabled: !!importBusyText || !parsedPreview || !parsedPreview.words.length,
                  style: {
                    padding: "9px 14px", borderRadius: 999, background: "#0F6D5C", color: "#FFF", border: "none",
                    fontWeight: 700, fontSize: "0.86rem", cursor: "pointer", opacity: !!importBusyText || !parsedPreview || !parsedPreview.words.length ? 0.45 : 1
                  }
                },
                importBusyText ? "入库处理中..." : "确认分片导入词书"
              )
            )
          ),

          // 已安装词书列表
          React.createElement(
            "div",
            { style: cardStyle },
            React.createElement("div", { style: { fontWeight: 700, fontSize: "0.92rem", color: "#4A3A20", marginBottom: 8 } }, "我的词书（" + books.length + "）"),
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8 } },
              books.map(function (b) {
                var isAct = b.id === meta.activeBookId;
                return React.createElement(
                  "div",
                  {
                    key: b.id,
                    onClick: async function () {
                      var nm = Object.assign({}, meta, { activeBookId: b.id });
                      Store.saveMeta(nm);
                      setMeta(nm);
                      await loadActiveBookData(b.id);
                      setQuizState(null);
                      setMatchGame(null);
                      showToast("已切换至「" + b.name + "」");
                    },
                    style: {
                      padding: "10px 12px", borderRadius: 12, cursor: "pointer",
                      background: isAct ? "#EEF8F5" : "#FFFBF0",
                      border: isAct ? "1.5px solid #0F6D5C" : "1px solid #EFE1BC",
                      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8
                    }
                  },
                  React.createElement(
                    "div",
                    null,
                    React.createElement("div", { style: { fontWeight: 700, fontSize: "0.86rem", color: "#2D2518" } }, b.name),
                    React.createElement("div", { style: { fontSize: "0.72rem", color: "#807052", marginTop: 2 } }, b.wordCount + " 词 · " + (b.desc || ""))
                  ),
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: 6 } },
                    isAct && React.createElement("span", { style: { fontSize: "0.7rem", color: "#0F6D5C", fontWeight: 700 } }, "在背"),
                    !b.isBuiltin &&
                    React.createElement(
                      "button",
                      {
                        onClick: function (e) {
                          e.stopPropagation();
                          setEditingBook(b);
                        },
                        title: "编辑词书标题与词条",
                        style: {
                          padding: "3px 8px", borderRadius: 999, border: "1px solid #CFE3DC",
                          background: "#EEF8F5", color: "#0F6D5C", fontSize: "0.7rem", fontWeight: 700, cursor: "pointer"
                        }
                      },
                      "编辑"
                    ),
                    !b.isBuiltin &&
                    React.createElement(
                      "button",
                      {
                        onClick: async function (e) {
                          e.stopPropagation();
                          await Store.deleteBook(b.id);
                          var nextB = await Store.listBooks();
                          setBooks(nextB);
                          if (isAct && nextB[0]) {
                            var nm = Object.assign({}, meta, { activeBookId: nextB[0].id });
                            Store.saveMeta(nm);
                            setMeta(nm);
                            await loadActiveBookData(nextB[0].id);
                          }
                        },
                        style: { background: "none", border: "none", cursor: "pointer", padding: 4 }
                      },
                      React.createElement(VIcon, { name: "trash", size: 15, color: "#B8533E" })
                    )
                  )
                );
              })
            )
          )
        ),

        // -------------------- TAB 3: 单词练习（看词选义 / 听音选义 / 语境拼写）& 单词游戏 --------------------
        tab === "practice" &&
        (function () {
          var remainingQueue = quizState && quizState.queue ? quizState.queue.slice(quizState.index || 0) : [];
          var needNewCount = 0;
          var needRevCount = 0;
          for (var qi = 0; qi < remainingQueue.length; qi++) {
            var qp = progressMap[remainingQueue[qi].id];
            if (!qp || qp.mastery === 0) needNewCount++;
            else needRevCount++;
          }

          var renderPracticeHeader = function () {
            return React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 } },
              React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: 2, fontSize: "0.72rem", color: "#8C7856", lineHeight: 1.25 } },
                React.createElement("span", null, "需新学 " + needNewCount),
                React.createElement("span", null, "需复习 " + needRevCount)
              ),
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: 10, fontSize: "0.74rem", color: "#8C7856", fontWeight: 600 } },
                React.createElement("span", null, "得分 " + ((quizState && quizState.score) || 0)),
                React.createElement("span", { style: { color: "#0F6D5C" } }, "连胜 " + ((quizState && quizState.streak) || 0))
              )
            );
          };

          var renderBottomTools = function (onHint, showSpeaker) {
            var target = quizState && quizState.target;
            return React.createElement(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-around",
                  marginTop: 18,
                  paddingTop: 12,
                  borderTop: "1px solid #F3EAD2"
                }
              },
              React.createElement(
                "button",
                {
                  onClick: handlePracticeSlash,
                  title: "斩：直接标记为已精通并移出本轮",
                  style: {
                    background: "none",
                    border: "none",
                    padding: "6px 14px",
                    fontSize: "0.94rem",
                    fontWeight: 800,
                    color: "#4B5563",
                    cursor: "pointer"
                  }
                },
                "斩"
              ),
              React.createElement(
                "button",
                {
                  onClick: onHint,
                  title: "提示",
                  style: {
                    background: "none",
                    border: "none",
                    padding: "6px 14px",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "bulb", size: 20, color: "#4B5563" })
              ),
              showSpeaker !== false &&
              React.createElement(
                "button",
                {
                  onClick: function () {
                    if (target) speakWord(target, target.lang, 0.95);
                  },
                  title: "播放发音",
                  style: {
                    background: "none",
                    border: "none",
                    padding: "6px 14px",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer"
                  }
                },
                React.createElement(VIcon, { name: "volume", size: 20, color: "#4B5563" })
              )
            );
          };

          var renderChoiceOptions = function () {
            if (!quizState || !quizState.options) return null;
            return React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 10 } },
              quizState.options.map(function (opt) {
                var isPicked = quizState.pickedId === opt.id;
                var isRight = quizState.target && opt.id === quizState.target.id;
                var bg = "#FFFFFF";
                var bd = "#EDE4CE";
                var color = "#1F2937";
                if (quizState.pickedId) {
                  if (isRight) {
                    bg = "#E1F4EA";
                    bd = "#2F8A5B";
                    color = "#135235";
                  } else if (isPicked) {
                    bg = "#FCE4E0";
                    bd = "#C94E3E";
                    color = "#8E281B";
                  }
                }
                return React.createElement(
                  "button",
                  {
                    key: opt.id,
                    onClick: function () {
                      handlePracticeOptionPick(opt);
                    },
                    style: {
                      padding: "13px 15px",
                      borderRadius: 13,
                      background: bg,
                      border: "1.5px solid " + bd,
                      boxShadow: "0 2px 8px rgba(130, 108, 60, 0.06)",
                      textAlign: "left",
                      fontSize: "0.9rem",
                      color: color,
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 0.15s ease"
                    }
                  },
                  formatOptionMeaning(opt)
                );
              })
            );
          };

          var renderPracticeFinished = function () {
            return React.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { textAlign: "center", padding: "28px 18px" }) },
              React.createElement("div", { style: { fontSize: "1.15rem", fontWeight: 800, color: "#0F6D5C", marginBottom: 6 } }, "本轮演练完成"),
              React.createElement(
                "div",
                { style: { fontSize: "0.84rem", color: "#7B6846", marginBottom: 16 } },
                "共完成 " + (quizState.queue ? quizState.queue.length : 0) + " 词 · 总得分 " + (quizState.score || 0)
              ),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    startQuiz(practiceSub);
                  },
                  style: {
                    padding: "10px 26px",
                    borderRadius: 999,
                    background: "#0F6D5C",
                    color: "#FFF",
                    border: "none",
                    fontSize: "0.88rem",
                    fontWeight: 700,
                    cursor: "pointer"
                  }
                },
                "再来一轮（" + (meta.dailyGoal || 20) + " 词）"
              )
            );
          };

          var QWERTY_ROWS = [
            ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
            ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
            ["z", "x", "c", "v", "b", "n", "m"]
          ];

          return React.createElement(
            React.Fragment,
            null,
            // 顶部 4 档模式切换
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 } },
              [
                { id: "quiz", label: "看词选义" },
                { id: "listen", label: "听音选义" },
                { id: "cloze", label: "语境拼写" },
                { id: "match", label: "连连看" },
                { id: "writing", label: "作文翻译" }
              ].map(function (s) {
                var on = practiceSub === s.id;
                return React.createElement(
                  "button",
                  {
                    key: s.id,
                    onClick: function () {
                      setPracticeSub(s.id);
                      if (s.id === "match") startMatchGame();
                      else if (s.id !== "writing") startQuiz(s.id);
                    },
                    style: {
                      padding: "8px 2px",
                      borderRadius: 999,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                      background: on ? "#0F6D5C" : "#FFF",
                      color: on ? "#FFF" : "#5D4B2B",
                      border: "1px solid " + (on ? "#0F6D5C" : "#E8D7AC")
                    }
                  },
                  s.label
                );
              })
            ),

            // 结算页
            practiceSub !== "match" && practiceSub !== "writing" && quizState && quizState.finished && renderPracticeFinished(),

            // 模式 E：已学词作文批改 & 句子/短文翻译
            practiceSub === "writing" &&
            root.XiuyiVocabWritingEngine &&
            React.createElement(root.XiuyiVocabWritingEngine.WritingStudioPanel, {
              words: words,
              progressMap: progressMap,
              activeBook: books.find(function (b) { return b.id === meta.activeBookId; }) || null,
              activeChar: selectedChar,
              onSpeak: function (txt, lang) { speakWord(txt, lang, 1.0); },
              showToast: showToast
            }),

            // 模式 A：看词选义（对齐图 3）
            practiceSub === "quiz" &&
            quizState &&
            !quizState.finished &&
            quizState.target &&
            React.createElement(
              "div",
              { style: cardStyle },
              renderPracticeHeader(),
              React.createElement(
                "div",
                { style: { textAlign: "center", padding: "18px 0 24px" } },
                React.createElement(
                  "div",
                  { style: { fontSize: "2rem", fontWeight: 800, color: "#1B56D6", letterSpacing: "0.01em", wordBreak: "break-word" } },
                  quizState.target.word
                ),
                quizState.target.reading &&
                React.createElement(
                  "div",
                  { style: { fontSize: "0.92rem", color: "#8C959F", marginTop: 6 } },
                  quizState.target.reading
                ),
                quizState.hintLevel > 0 &&
                React.createElement(
                  "div",
                  { style: { marginTop: 10, fontSize: "0.78rem", color: "#8A5E18", background: "#FFFBEF", border: "1px solid #EBD79E", borderRadius: 10, padding: "6px 10px" } },
                  quizState.target.examples && quizState.target.examples[0]
                    ? "例句提示：" + quizState.target.examples[0].text
                    : "词性提示：" + (quizState.target.pos || "常用词") + (quizState.target.level ? " · " + quizState.target.level : "")
                )
              ),
              renderChoiceOptions(),
              renderBottomTools(function () {
                setQuizState(function (prev) {
                  return prev ? Object.assign({}, prev, { hintLevel: (prev.hintLevel || 0) + 1 }) : prev;
                });
              }, true)
            ),

            // 模式 B：听音选义（对齐图 1）
            practiceSub === "listen" &&
            quizState &&
            !quizState.finished &&
            quizState.target &&
            React.createElement(
              "div",
              { style: cardStyle },
              renderPracticeHeader(),
              React.createElement(
                "div",
                { style: { textAlign: "center", padding: "22px 0 26px" } },
                React.createElement(
                  "button",
                  {
                    onClick: function () {
                      speakWord(quizState.target, quizState.target.lang, 0.95);
                    },
                    title: "点击重播读音",
                    style: {
                      width: 76,
                      height: 76,
                      borderRadius: "50%",
                      background: "#EEF4FF",
                      border: "2px solid #D1E1FF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                      boxShadow: "0 4px 14px rgba(27, 86, 214, 0.14)"
                    }
                  },
                  React.createElement(VIcon, { name: "volume", size: 36, color: "#1B56D6" })
                ),
                React.createElement("div", { style: { fontSize: "0.74rem", color: "#8C959F", marginTop: 8 } }, "点击喇叭重播读音"),
                (quizState.hintLevel > 0 || quizState.pickedId) &&
                React.createElement(
                  "div",
                  { style: { marginTop: 10, fontSize: "1.1rem", fontWeight: 800, color: "#1B56D6" } },
                  quizState.target.word + (quizState.target.reading ? "  " + quizState.target.reading : "")
                )
              ),
              renderChoiceOptions(),
              renderBottomTools(function () {
                setQuizState(function (prev) {
                  return prev ? Object.assign({}, prev, { hintLevel: (prev.hintLevel || 0) + 1 }) : prev;
                });
              }, true)
            ),

            // 模式 C：语境拼写填空 + 内置 QWERTY 虚拟键盘（对齐图 2）
            practiceSub === "cloze" &&
            quizState &&
            !quizState.finished &&
            quizState.target &&
            (function () {
              var target = quizState.target;
              var cloze = buildClozeSentence(target);
              var expectedWord = (cloze.match || target.word || "").trim();
              var isLatinWord = /^[A-Za-z][A-Za-z'\-\s]*$/.test(expectedWord);
              var blankBg =
                quizState.lastResult === "ok"
                  ? "#DDF3E6"
                  : quizState.lastResult === "wrong"
                    ? "#FCE4E0"
                    : "#E5E9F0";
              var blankColor =
                quizState.lastResult === "ok"
                  ? "#135235"
                  : quizState.lastResult === "wrong"
                    ? "#B42318"
                    : "#1E293B";

              return React.createElement(
                "div",
                { style: cardStyle },
                renderPracticeHeader(),
                // 词义提示胶囊
                React.createElement(
                  "div",
                  { style: { textAlign: "center", marginBottom: 14 } },
                  React.createElement(
                    "div",
                    {
                      style: {
                        display: "inline-block",
                        padding: "6px 14px",
                        borderRadius: 12,
                        background: "#FFFBF0",
                        border: "1px solid #EBD9AE",
                        fontSize: "0.86rem",
                        fontWeight: 700,
                        color: "#5C4724"
                      }
                    },
                    formatOptionMeaning(target)
                  )
                ),
                // 挖空例句区
                React.createElement(
                  "div",
                  {
                    style: {
                      textAlign: "center",
                      padding: "10px 6px 14px",
                      fontSize: "1.08rem",
                      lineHeight: 1.85,
                      color: "#1F2937",
                      fontWeight: 500
                    }
                  },
                  cloze.hasSentence
                    ? React.createElement(
                      React.Fragment,
                      null,
                      React.createElement("span", null, cloze.before),
                      React.createElement(
                        "span",
                        {
                          style: {
                            display: "inline-block",
                            minWidth: Math.max(76, expectedWord.length * 11),
                            padding: "2px 10px",
                            margin: "0 5px",
                            borderRadius: 8,
                            background: blankBg,
                            color: blankColor,
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                            borderBottom: "2px solid " + (quizState.lastResult === "ok" ? "#2F8A5B" : "#94A3B8")
                          }
                        },
                        spellInput || "\u00A0"
                      ),
                      React.createElement("span", null, cloze.after)
                    )
                    : React.createElement(
                      "div",
                      null,
                      React.createElement(
                        "div",
                        {
                          style: {
                            display: "inline-block",
                            minWidth: 140,
                            padding: "6px 16px",
                            borderRadius: 10,
                            background: blankBg,
                            color: blankColor,
                            fontSize: "1.18rem",
                            fontWeight: 800,
                            letterSpacing: "0.06em"
                          }
                        },
                        spellInput || "请拼写目标词"
                      ),
                      React.createElement(
                        "div",
                        { style: { marginTop: 8 } },
                        React.createElement(
                          "button",
                          {
                            disabled: aiBusy,
                            onClick: function () {
                              handleAskAiMnemonic(target);
                            },
                            style: {
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "4px 11px",
                              borderRadius: 999,
                              background: "#FFF8E3",
                              border: "1px solid #EBD497",
                              color: "#9C6B16",
                              fontSize: "0.74rem",
                              fontWeight: 700,
                              cursor: "pointer"
                            }
                          },
                          React.createElement(VIcon, { name: "spark", size: 12, color: "#9C6B16" }),
                          React.createElement("span", null, aiBusy ? "名士造句中..." : "让名士补一句地道例句")
                        )
                      )
                    ),
                  cloze.hasSentence &&
                  cloze.translation &&
                  React.createElement("div", { style: { fontSize: "0.78rem", color: "#7B8591", marginTop: 6 } }, cloze.translation)
                ),

                // 斩 / 提示（逐字揭晓）/ 发音
                renderBottomTools(function () {
                  var nextLen = Math.min(expectedWord.length, (quizState.hintLevel || 0) + 1);
                  setSpellInput(expectedWord.slice(0, nextLen));
                  setQuizState(function (prev) {
                    return prev ? Object.assign({}, prev, { hintLevel: nextLen }) : prev;
                  });
                }, true),

                // 英文：内置 QWERTY 虚拟键盘（对齐图 2）；日/韩文：原生输入法框
                isLatinWord
                  ? React.createElement(
                    "div",
                    {
                      style: {
                        marginTop: 12,
                        background: "#E8ECF2",
                        borderRadius: 12,
                        padding: "8px 5px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6
                      }
                    },
                    QWERTY_ROWS.map(function (row, rIdx) {
                      return React.createElement(
                        "div",
                        { key: rIdx, style: { display: "flex", justifyContent: "center", gap: 4 } },
                        row.map(function (ch) {
                          return React.createElement(
                            "button",
                            {
                              key: ch,
                              onClick: function () {
                                setSpellInput(function (s) {
                                  return s.length < 36 ? s + ch : s;
                                });
                              },
                              style: {
                                flex: 1,
                                maxWidth: 34,
                                height: 38,
                                borderRadius: 7,
                                background: "#FFFFFF",
                                border: "none",
                                boxShadow: "0 1px 2px rgba(0,0,0,0.16)",
                                fontSize: "0.96rem",
                                fontWeight: 600,
                                color: "#1F2937",
                                cursor: "pointer"
                              }
                            },
                            ch
                          );
                        }),
                        rIdx === 2 &&
                        React.createElement(
                          "button",
                          {
                            onClick: function () {
                              setSpellInput(function (s) {
                                return s.slice(0, -1);
                              });
                            },
                            title: "退格",
                            style: {
                              width: 44,
                              height: 38,
                              borderRadius: 7,
                              background: "#BCC4D0",
                              border: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer"
                            }
                          },
                          React.createElement(VIcon, { name: "backspace", size: 17, color: "#1F2937" })
                        )
                      );
                    }),
                    React.createElement(
                      "div",
                      { style: { display: "flex", gap: 6, marginTop: 2 } },
                      React.createElement(
                        "button",
                        {
                          onClick: function () {
                            setSpellInput("");
                          },
                          style: {
                            padding: "8px 12px",
                            borderRadius: 8,
                            background: "#D3DAE4",
                            border: "none",
                            color: "#334155",
                            fontSize: "0.78rem",
                            fontWeight: 700,
                            cursor: "pointer"
                          }
                        },
                        "清空"
                      ),
                      React.createElement(
                        "button",
                        {
                          onClick: handleClozeSubmit,
                          style: {
                            flex: 1,
                            padding: "8px 14px",
                            borderRadius: 8,
                            background: "#0F6D5C",
                            border: "none",
                            color: "#FFF",
                            fontSize: "0.84rem",
                            fontWeight: 700,
                            cursor: "pointer"
                          }
                        },
                        "确认提交"
                      )
                    )
                  )
                  : React.createElement(
                    "div",
                    { style: { display: "flex", gap: 8, marginTop: 12 } },
                    React.createElement("input", {
                      value: spellInput,
                      onChange: function (e) {
                        setSpellInput(e.target.value);
                      },
                      onKeyDown: function (e) {
                        if (e.key === "Enter") handleClozeSubmit();
                      },
                      placeholder: target.lang === "ko" ? "输入韩语原词或读音..." : "输入对应单词或假名...",
                      style: { flex: 1, padding: "9px 12px", borderRadius: 10, border: "1px solid #DFCCA0", fontSize: "0.9rem" }
                    }),
                    React.createElement(
                      "button",
                      {
                        onClick: handleClozeSubmit,
                        style: { padding: "9px 16px", borderRadius: 10, background: "#0F6D5C", color: "#FFF", border: "none", fontWeight: 700, cursor: "pointer" }
                      },
                      "核对"
                    )
                  )
              );
            })(),

            // 模式 D：词义连连看游戏
            practiceSub === "match" &&
            matchGame &&
            React.createElement(
              "div",
              { style: cardStyle },
              React.createElement(
                "div",
                { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
                React.createElement("span", { style: { fontSize: "0.82rem", fontWeight: 700, color: "#4A3A20" } }, "已消除 " + matchGame.matchedPairs + "/" + matchGame.totalPairs + " 组 · 步数 " + matchGame.moves),
                React.createElement(
                  "button",
                  { onClick: startMatchGame, style: { padding: "4px 10px", borderRadius: 999, background: "#FFFBF0", border: "1px solid #E5D4A8", fontSize: "0.74rem", fontWeight: 700, color: "#7B5B2A", cursor: "pointer" } },
                  "重开"
                )
              ),
              React.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
                matchGame.cards.map(function (card) {
                  var isSel = matchGame.selectedUid === card.uid;
                  return React.createElement(
                    "button",
                    {
                      key: card.uid,
                      disabled: card.matched,
                      onClick: function () {
                        if (card.matched) return;
                        if (!matchGame.selectedUid) {
                          setMatchGame(Object.assign({}, matchGame, { selectedUid: card.uid }));
                          return;
                        }
                        if (matchGame.selectedUid === card.uid) {
                          setMatchGame(Object.assign({}, matchGame, { selectedUid: null }));
                          return;
                        }
                        var first = matchGame.cards.find(function (c) {
                          return c.uid === matchGame.selectedUid;
                        });
                        if (first && first.pairId === card.pairId && first.side !== card.side) {
                          var nextCards = matchGame.cards.map(function (c) {
                            return c.pairId === card.pairId ? Object.assign({}, c, { matched: true }) : c;
                          });
                          var nextMatched = matchGame.matchedPairs + 1;
                          setMatchGame({ cards: nextCards, selectedUid: null, matchedPairs: nextMatched, totalPairs: matchGame.totalPairs, moves: matchGame.moves + 1 });
                          if (nextMatched >= matchGame.totalPairs) showToast("恭喜通关词义连连看！");
                        } else {
                          setMatchGame(Object.assign({}, matchGame, { selectedUid: null, moves: matchGame.moves + 1 }));
                          showToast("词义不匹配，再试一次");
                        }
                      },
                      style: {
                        minHeight: 64, padding: "8px 6px", borderRadius: 12, cursor: card.matched ? "default" : "pointer",
                        background: card.matched ? "#E6F4EE" : isSel ? "#0F6D5C" : card.side === "word" ? "#FFFDF6" : "#F3FAF7",
                        color: card.matched ? "#7BA898" : isSel ? "#FFF" : "#2D2518",
                        border: isSel ? "1.5px solid #0F6D5C" : "1px solid #E8D9B5",
                        opacity: card.matched ? 0.4 : 1,
                        fontSize: "0.78rem", fontWeight: 700, lineHeight: 1.35
                      }
                    },
                    card.text
                  );
                })
              )
            )
          );
        })(),

        // -------------------- TAB 4: SM-2 记忆曲线看板 --------------------
        tab === "curve" &&
        curveStats &&
        React.createElement(
          React.Fragment,
          null,
          // 艾宾浩斯保持率矢量曲线
          React.createElement(
            "div",
            { style: cardStyle },
            React.createElement("div", { style: { fontWeight: 700, fontSize: "0.9rem", color: "#4A3A20", marginBottom: 8 } }, "艾宾浩斯记忆保持率曲线"),
            (function () {
              var pts = curveStats.retentionCurve;
              var w = 300;
              var h = 110;
              var coords = pts.map(function (p, i) {
                var x = 18 + (i / (pts.length - 1)) * (w - 36);
                var y = h - 18 - (p.pct / 100) * (h - 32);
                return x + "," + y;
              });
              return React.createElement(
                "svg",
                { viewBox: "0 0 " + w + " " + h, style: { width: "100%", height: 120, display: "block" } },
                React.createElement("polyline", { points: coords.join(" "), fill: "none", stroke: "#0F6D5C", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" }),
                pts.map(function (p, i) {
                  var x = 18 + (i / (pts.length - 1)) * (w - 36);
                  var y = h - 18 - (p.pct / 100) * (h - 32);
                  return React.createElement(
                    "g",
                    { key: i },
                    React.createElement("circle", { cx: x, cy: y, r: 3.5, fill: "#D68A27" }),
                    React.createElement("text", { x: x, y: h - 3, textAnchor: "middle", fontSize: 9, fill: "#857350" }, p.day),
                    React.createElement("text", { x: x, y: y - 7, textAnchor: "middle", fontSize: 8.5, fill: "#0F6D5C", fontWeight: 700 }, p.pct + "%")
                  );
                })
              );
            })()
          ),

          // 未来 7 日复习负荷柱状图
          React.createElement(
            "div",
            { style: cardStyle },
            React.createElement("div", { style: { fontWeight: 700, fontSize: "0.9rem", color: "#4A3A20", marginBottom: 10 } }, "未来 7 日复习负荷"),
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 6, height: 96, paddingTop: 10 } },
              (function () {
                var maxC = Math.max.apply(
                  null,
                  [1].concat(
                    curveStats.next7Days.map(function (d) {
                      return d.count;
                    })
                  )
                );
                return curveStats.next7Days.map(function (d, i) {
                  var barH = Math.max(6, Math.round((d.count / maxC) * 62));
                  return React.createElement(
                    "div",
                    { key: i, style: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 } },
                    React.createElement("span", { style: { fontSize: "0.68rem", color: "#0F6D5C", fontWeight: 700 } }, d.count),
                    React.createElement("div", { style: { width: "70%", height: barH, borderRadius: 6, background: i === 0 ? "#C66D28" : "#4EA18C" } }),
                    React.createElement("span", { style: { fontSize: "0.66rem", color: "#857350" } }, d.label)
                  );
                });
              })()
            )
          ),

          // 错词本 & 收藏本专攻入口
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  launchStudy("wrong");
                },
                style: Object.assign({}, cardStyle, { textAlign: "left", cursor: "pointer", borderColor: "#E8C0AE" })
              },
              React.createElement("div", { style: { fontWeight: 700, color: "#B84C2C", fontSize: "0.88rem" } }, "错词本专攻"),
              React.createElement("div", { style: { fontSize: "0.74rem", color: "#8C6F62", marginTop: 4 } }, "待攻克 " + curveStats.wrongCount + " 词")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  launchStudy("starred");
                },
                style: Object.assign({}, cardStyle, { textAlign: "left", cursor: "pointer", borderColor: "#EBD79E" })
              },
              React.createElement("div", { style: { fontWeight: 700, color: "#A87018", fontSize: "0.88rem" } }, "收藏本精研"),
              React.createElement("div", { style: { fontSize: "0.74rem", color: "#8C7852", marginTop: 4 } }, "已收藏 " + curveStats.starredCount + " 词")
            )
          )
        )
      ),

      // 底部 4 Tab 导航栏（简约明亮浅黄配森绿激活态）
      React.createElement(
        "div",
        {
          style: {
            padding: "6px 10px",
            paddingBottom: "max(10px, env(safe-area-inset-bottom))",
            background: "rgba(255, 253, 244, 0.96)",
            borderTop: "1px solid #EFE1BC",
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            flexShrink: 0
          }
        },
        [
          { id: "home", label: "词场", icon: "home" },
          { id: "library", label: "词库", icon: "book" },
          { id: "practice", label: "演练", icon: "game" },
          { id: "curve", label: "曲线", icon: "curve" }
        ].map(function (item) {
          var active = tab === item.id;
          return React.createElement(
            "button",
            {
              key: item.id,
              onClick: function () {
                setTab(item.id);
              },
              style: {
                background: "none", border: "none", display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
                padding: "4px 0", cursor: "pointer", color: active ? "#0F6D5C" : "#99896B", fontWeight: active ? 700 : 500, fontSize: "0.7rem"
              }
            },
            React.createElement(VIcon, { name: item.icon, size: 19, color: active ? "#0F6D5C" : "#99896B" }),
            React.createElement("span", null, item.label)
          );
        })
      ),

      editingBook &&
      root.XiuyiVocabBookEditor &&
      React.createElement(root.XiuyiVocabBookEditor.BookEditorModal, {
        book: editingBook,
        showToast: showToast,
        onClose: function () { setEditingBook(null); },
        onChanged: async function (changedId) {
          var nextB = await Store.listBooks();
          setBooks(nextB);
          var refreshed = nextB.find(function (x) { return x.id === changedId; });
          if (refreshed) setEditingBook(refreshed);
          if (changedId === meta.activeBookId) {
            await loadActiveBookData(changedId);
          }
        }
      }),

      toast &&
      React.createElement(
        "div",
        {
          style: {
            position: "fixed",
            top: 64,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(24, 42, 37, 0.88)",
            color: "#FFF",
            padding: "6px 14px",
            borderRadius: 999,
            fontSize: "0.78rem",
            zIndex: 9800,
            whiteSpace: "nowrap"
          }
        },
        toast
      )
    );
  }

  // =========================================================================
  // 6. 独立全屏容器挂载（open / close）
  // =========================================================================
  function open() {
    if (_isOpen || typeof document === "undefined" || !root.React || !root.ReactDOM) return;
    var container = document.getElementById(ROOT_ID);
    if (!container) {
      container = document.createElement("div");
      container.id = ROOT_ID;
      document.body.appendChild(container);
    }
    _isOpen = true;
    var el = root.React.createElement(XiuyiVocabApp, { onClose: close });
    if (typeof root.ReactDOM.createRoot === "function") {
      if (!_reactRoot) _reactRoot = root.ReactDOM.createRoot(container);
      _reactRoot.render(el);
    } else if (typeof root.ReactDOM.render === "function") {
      root.ReactDOM.render(el, container);
    }
  }

  function close() {
    if (!_isOpen || typeof document === "undefined") return;
    _isOpen = false;
    try {
      root.speechSynthesis && root.speechSynthesis.cancel();
    } catch (_) { }
    var container = document.getElementById(ROOT_ID);
    if (_reactRoot) {
      _reactRoot.unmount();
      _reactRoot = null;
    } else if (container && root.ReactDOM && typeof root.ReactDOM.unmountComponentAtNode === "function") {
      root.ReactDOM.unmountComponentAtNode(container);
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }

  return {
    VERSION: "1.2.0",
    open: open,
    close: close,
    XiuyiVocabApp: XiuyiVocabApp,
    getSpeakableText: getSpeakableText,
    formatCharacterProfile6D: formatCharacterProfile6D,
    parseAiMnemonicReply: parseAiMnemonicReply,
    buildClozeSentence: buildClozeSentence,
    formatOptionMeaning: formatOptionMeaning,
    pickDistractorsFast: pickDistractorsFast
  };
});

