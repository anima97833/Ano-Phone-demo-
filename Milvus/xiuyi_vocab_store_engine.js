/**
 * Milvus/xiuyi_vocab_store_engine.js
 * 「绣衣词场」数据层、万能多格式词库解析器、GitHub 开源词库适配与 SM-2 艾宾浩斯记忆曲线引擎
 *
 * 架构特性：
 * - 独立 IndexedDB（MilvusXiuyiVocabDB：books / words / progress / notes），轻松承载数万词条不占 localStorage
 * - 原生兼容标准 JSON、KyleBing/english-vocabulary、qwerty-learner、OpenJLPT、JLPT_Vocabulary、Markdown 表格、CSV/TSV、TXT 自由粘贴
 * - 内置 2 套开箱即用精选词书（JLPT N5 精研版 + 高频职场与学术词汇）
 * - 0 DOM 依赖（核心解析与 SM-2 算法可直接在 Node.js 跑单元测试），0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XiuyiVocabStoreEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var DB_NAME = "MilvusXiuyiVocabDB";
  var DB_VERSION = 1;
  var META_STORAGE_KEY = "milvus_xiuyi_vocab_meta_v1";

  var GITHUB_PRESETS = [
    {
      id: "qwerty_cet4",
      name: "CET-4 四级核心词库（qwerty-learner）",
      lang: "en",
      repo: "Kaiyiwing/qwerty-learner",
      url: "https://raw.githubusercontent.com/Kaiyiwing/qwerty-learner/master/public/dicts/CET4_T.json",
      desc: "标准英文音标 + 中文释义，适合大学英语四级与日常阅读。"
    },
    {
      id: "qwerty_ielts",
      name: "IELTS 雅思核心词库（qwerty-learner）",
      lang: "en",
      repo: "Kaiyiwing/qwerty-learner",
      url: "https://raw.githubusercontent.com/Kaiyiwing/qwerty-learner/master/public/dicts/IELTS_3_T.json",
      desc: "雅思高频学术与场景词汇，含美英音标与精准中文释义。"
    },
    {
      id: "qwerty_jlpt_n5",
      name: "JLPT N5 日语词汇（qwerty-learner）",
      lang: "ja",
      repo: "Kaiyiwing/qwerty-learner",
      url: "https://raw.githubusercontent.com/Kaiyiwing/qwerty-learner/master/public/dicts/Japanes_N5.json",
      desc: "日语能力考 N5 基础词汇，含假名读音与中文释义。"
    },
    {
      id: "kylebing_cet6",
      name: "CET-6 六级词库（KyleBing）",
      lang: "en",
      repo: "KyleBing/english-vocabulary",
      url: "https://raw.githubusercontent.com/KyleBing/english-vocabulary/master/json/4-CET6-顺序.json",
      desc: "含词性分类释义与高频短语的开源六级词汇 JSON。"
    }
  ];

  // =========================================================================
  // 1. 内置开箱即用双精选词书（复刻图 1 日语精研卡片 + 高频职场学术英语）
  // =========================================================================
  var BUILTIN_BOOKS = [
    {
      id: "builtin_jlpt_n5",
      name: "JLPT N5 核心精研",
      lang: "ja",
      desc: "含假名、罗马音、声调核、日汉双解与分词注音例句",
      createdAt: 1700000001000,
      words: [
        {
          word: "日本人",
          reading: "にほんじん",
          romaji: "nihonjin",
          accent: "④",
          pos: "名词",
          nativeDef: "日本の国籍を持つ人",
          meaning: "拥有日本国籍的人；日本人",
          level: "N5",
          examples: [
            {
              text: "日本人はお寿司が大好きです。",
              tokens: [
                { text: "日本人", ruby: "にほんじん", romaji: "nihonjin", highlight: true },
                { text: "は", ruby: "わ", romaji: "" },
                { text: "お寿司", ruby: "おすし", romaji: "osushi" },
                { text: "が", ruby: "", romaji: "ga" },
                { text: "大好き", ruby: "だいすき", romaji: "daisuki" },
                { text: "です。", ruby: "", romaji: "desu" }
              ],
              translation: "日本人非常喜欢寿司。"
            }
          ]
        },
        {
          word: "図書館",
          reading: "としょかん",
          romaji: "toshokan",
          accent: "②",
          pos: "名词",
          nativeDef: "本を集めて、人々が読んだり借りたりできる施設",
          meaning: "图书馆",
          level: "N5",
          examples: [
            {
              text: "毎日図書館で日本語を勉強します。",
              tokens: [
                { text: "毎日", ruby: "まいにち", romaji: "mainichi" },
                { text: "図書館", ruby: "としょかん", romaji: "toshokan", highlight: true },
                { text: "で", ruby: "", romaji: "de" },
                { text: "日本語", ruby: "にほんご", romaji: "nihongo" },
                { text: "を", ruby: "", romaji: "o" },
                { text: "勉強します。", ruby: "べんきょうします", romaji: "benkyoushimasu" }
              ],
              translation: "每天在图书馆学习日语。"
            }
          ]
        },
        {
          word: "約束",
          reading: "やくそく",
          romaji: "yakusoku",
          accent: "⓪",
          pos: "名词 / サ变",
          nativeDef: "これからのことを互いに決めて守ること",
          meaning: "约定；诺言",
          level: "N5",
          examples: [
            {
              text: "友達と大切な約束をしました。",
              tokens: [
                { text: "友達", ruby: "ともだち", romaji: "tomodachi" },
                { text: "と", ruby: "", romaji: "to" },
                { text: "大切な", ruby: "たいせつな", romaji: "taisetsuna" },
                { text: "約束", ruby: "やくそく", romaji: "yakusoku", highlight: true },
                { text: "をしました。", ruby: "", romaji: "o shimashita" }
              ],
              translation: "和朋友许下了重要的约定。"
            }
          ]
        },
        {
          word: "季節",
          reading: "きせつ",
          romaji: "kisetsu",
          accent: "②",
          pos: "名词",
          nativeDef: "春・夏・秋・冬という一年の区分",
          meaning: "季节",
          level: "N5",
          examples: [
            {
              text: "春が一番好きな季節です。",
              tokens: [
                { text: "春", ruby: "はる", romaji: "haru" },
                { text: "が", ruby: "", romaji: "ga" },
                { text: "一番", ruby: "いちばん", romaji: "ichiban" },
                { text: "好きな", ruby: "すきな", romaji: "sukina" },
                { text: "季節", ruby: "きせつ", romaji: "kisetsu", highlight: true },
                { text: "です。", ruby: "", romaji: "desu" }
              ],
              translation: "春天是最喜欢的季节。"
            }
          ]
        },
        {
          word: "準備",
          reading: "じゅんび",
          romaji: "junbi",
          accent: "①",
          pos: "名词 / サ变",
          nativeDef: "物事を行う前にあらかじめ整えておくこと",
          meaning: "准备；预备",
          level: "N5",
          examples: [
            {
              text: "会議の準備はもう終わりました。",
              tokens: [
                { text: "会議", ruby: "かいぎ", romaji: "kaigi" },
                { text: "の", ruby: "", romaji: "no" },
                { text: "準備", ruby: "じゅんび", romaji: "junbi", highlight: true },
                { text: "はもう", ruby: "", romaji: "wa mou" },
                { text: "終わりました。", ruby: "おわりました", romaji: "owarimashita" }
              ],
              translation: "会议的准备已经完成了。"
            }
          ]
        },
        {
          word: "静か",
          reading: "しずか",
          romaji: "shizuka",
          accent: "①",
          pos: "な形容词",
          nativeDef: "物音や騒がしさがなく落ち着いているさま",
          meaning: "安静的；宁静的",
          level: "N5",
          examples: [
            {
              text: "ここはとても静かな公園です。",
              tokens: [
                { text: "ここはとても", ruby: "", romaji: "koko wa totemo" },
                { text: "静かな", ruby: "しずかな", romaji: "shizukana", highlight: true },
                { text: "公園", ruby: "こうえん", romaji: "kouen" },
                { text: "です。", ruby: "", romaji: "desu" }
              ],
              translation: "这里是非常安静的公园。"
            }
          ]
        },
        {
          word: "経験",
          reading: "けいけん",
          romaji: "keiken",
          accent: "⓪",
          pos: "名词 / サ变",
          nativeDef: "実際に見たり聞いたり行ったりして得た知識や技能",
          meaning: "经验；经历",
          level: "N4",
          examples: [
            {
              text: "とても貴重な経験になりました。",
              tokens: [
                { text: "とても", ruby: "", romaji: "totemo" },
                { text: "貴重な", ruby: "きちょうな", romaji: "kichouna" },
                { text: "経験", ruby: "けいけん", romaji: "keiken", highlight: true },
                { text: "になりました。", ruby: "", romaji: "ni narimashita" }
              ],
              translation: "成为了一次非常宝贵的经历。"
            }
          ]
        },
        {
          word: "習慣",
          reading: "しゅうかん",
          romaji: "shuukan",
          accent: "⓪",
          pos: "名词",
          nativeDef: "長い間繰り返し行うことで身についた行動",
          meaning: "习惯；习俗",
          level: "N4",
          examples: [
            {
              text: "朝早く起きる習慣があります。",
              tokens: [
                { text: "朝", ruby: "あさ", romaji: "asa" },
                { text: "早く", ruby: "はやく", romaji: "hayaku" },
                { text: "起きる", ruby: "おきる", romaji: "okiru" },
                { text: "習慣", ruby: "しゅうかん", romaji: "shuukan", highlight: true },
                { text: "があります。", ruby: "", romaji: "ga arimasu" }
              ],
              translation: "有早起的习惯。"
            }
          ]
        }
      ]
    },
    {
      id: "builtin_en_pro",
      name: "高频职场与学术核心词",
      lang: "en",
      desc: "精选工作、论文与外刊高频词，含音标、英汉双解与地道例句",
      createdAt: 1700000002000,
      words: [
        {
          word: "articulate",
          reading: "/ɑːrˈtɪkjuleɪt/",
          romaji: "ar-TIK-yoo-layt",
          accent: "",
          pos: "v. / adj.",
          nativeDef: "To express an idea or feeling fluently and coherently",
          meaning: "清晰表达；善于言辞的",
          level: "IELTS",
          examples: [
            {
              text: "She was able to articulate her vision clearly in the briefing.",
              translation: "她在简报会上清晰地阐述了自己的愿景。"
            }
          ]
        },
        {
          word: "pragmatic",
          reading: "/præɡˈmætɪk/",
          romaji: "prag-MAT-ik",
          accent: "",
          pos: "adj.",
          nativeDef: "Dealing with things sensibly and realistically in a practical way",
          meaning: "务实的；讲究实效的",
          level: "TOEFL",
          examples: [
            {
              text: "We need a pragmatic approach to deliver the release on schedule.",
              translation: "我们需要务实的方法来按期交付版本。"
            }
          ]
        },
        {
          word: "resilient",
          reading: "/rɪˈzɪliənt/",
          romaji: "ri-ZIL-yuhnt",
          accent: "",
          pos: "adj.",
          nativeDef: "Able to withstand or recover quickly from difficult conditions",
          meaning: "有韧性的；能迅速恢复的",
          level: "CET6",
          examples: [
            {
              text: "A resilient architecture isolates failures before they spread.",
              translation: "具备韧性的架构能在故障蔓延前将其隔离。"
            }
          ]
        },
        {
          word: "nuance",
          reading: "/ˈnjuːɑːns/",
          romaji: "NOO-ahns",
          accent: "",
          pos: "n.",
          nativeDef: "A subtle difference in or shade of meaning, expression, or sound",
          meaning: "细微差别；微妙之处",
          level: "GRE",
          examples: [
            {
              text: "Good translation preserves both the literal meaning and emotional nuance.",
              translation: "优秀的翻译既保留字面意思，也传递情感上的微妙之处。"
            }
          ]
        },
        {
          word: "coherent",
          reading: "/koʊˈhɪrənt/",
          romaji: "koh-HEER-uhnt",
          accent: "",
          pos: "adj.",
          nativeDef: "Logical, consistent, and easy to understand",
          meaning: "连贯的；条理清晰的",
          level: "IELTS",
          examples: [
            {
              text: "Every paragraph should contribute to a coherent argument.",
              translation: "每一段都应服务于条理清晰的论证。"
            }
          ]
        },
        {
          word: "leverage",
          reading: "/ˈlevərɪdʒ/",
          romaji: "LEV-er-ij",
          accent: "",
          pos: "v. / n.",
          nativeDef: "Use something to maximum advantage",
          meaning: "充分利用；杠杆优势",
          level: "BEC",
          examples: [
            {
              text: "The team leveraged open datasets to accelerate prototyping.",
              translation: "团队充分利用公开数据集加速了原型开发。"
            }
          ]
        },
        {
          word: "mitigate",
          reading: "/ˈmɪtɪɡeɪt/",
          romaji: "MIT-i-gayt",
          accent: "",
          pos: "v.",
          nativeDef: "Make something less severe, serious, or painful",
          meaning: "缓解；减轻（风险或损失）",
          level: "TOEFL",
          examples: [
            {
              text: "Modular isolation helps mitigate regression risks.",
              translation: "模块化隔离有助于降低回归风险。"
            }
          ]
        },
        {
          word: "iterate",
          reading: "/ˈɪtəreɪt/",
          romaji: "IT-uh-rayt",
          accent: "",
          pos: "v.",
          nativeDef: "Perform or utter repeatedly to refine a result",
          meaning: "迭代；反复优化",
          level: "TECH",
          examples: [
            {
              text: "We iterate quickly based on real user feedback.",
              translation: "我们基于真实用户反馈快速迭代。"
            }
          ]
        }
      ]
    }
  ];

  // =========================================================================
  // 2. 语言自动检测与万能多格式解析器（JSON / MD 表格 / CSV / TSV / TXT）
  // =========================================================================
  function detectLang(text) {
    var s = String(text || "");
    if (/[\u3040-\u30FF]/.test(s)) return "ja";
    if (/[\uAC00-\uD7AF]/.test(s)) return "ko";
    if (/[A-Za-z]{2,}/.test(s)) return "en";
    return "ja";
  }

  function extractYomitanLines(node, outLines, meta) {
    if (node == null) return;
    if (typeof node === "string") {
      if (outLines.length) outLines[outLines.length - 1] += node;
      else outLines.push(node);
      return;
    }
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        extractYomitanLines(node[i], outLines, meta);
      }
      return;
    }
    if (typeof node === "object") {
      if (node.lang && !meta.lang && (node.lang === "ko" || node.lang === "ja" || node.lang === "en")) {
        meta.lang = node.lang;
      }
      if (node.type === "structured-content") {
        extractYomitanLines(node.content, outLines, meta);
        return;
      }
      var tag = node.tag || "";
      var isBlock = tag === "div" || tag === "li" || tag === "p" || tag === "tr";
      if (tag === "br") {
        outLines.push("");
        return;
      }
      if (
        !meta.headerReading &&
        tag === "span" &&
        (node.lang === "ko" || node.lang === "ja") &&
        typeof node.content === "string" &&
        node.style &&
        node.style.fontWeight === "bold"
      ) {
        meta.headerReading = node.content.replace(/^-+|-+$/g, "").trim();
      }
      if (isBlock && outLines.length && outLines[outLines.length - 1] !== "") {
        outLines.push("");
      }
      if (node.content !== undefined) {
        extractYomitanLines(node.content, outLines, meta);
      }
      if (isBlock && outLines.length && outLines[outLines.length - 1] !== "") {
        outLines.push("");
      }
    }
  }

  function parseYomitanTuple(arr) {
    if (!Array.isArray(arr) || arr.length < 6 || typeof arr[0] !== "string") return null;
    var word = arr[0].trim();
    if (!word) return null;
    var reading = typeof arr[1] === "string" ? arr[1].trim() : "";
    var rawDefTags = typeof arr[2] === "string" ? arr[2] : "";
    var rawRules = typeof arr[3] === "string" ? arr[3] : "";
    var rawTermTags = typeof arr[7] === "string" ? arr[7] : "";

    var starMatches = rawDefTags.match(/[\u2B50\u2605]/g);
    var level = starMatches && starMatches.length ? starMatches.length + "星" : rawTermTags.trim();
    var pos = rawDefTags.replace(/[\u2B50\u2605\u2606\uFE0F]/g, "").trim() || rawRules.trim();

    var glossary = Array.isArray(arr[5]) ? arr[5] : typeof arr[5] === "string" ? [arr[5]] : [];
    var rawLines = [];
    var meta = { lang: "", headerReading: "" };
    for (var i = 0; i < glossary.length; i++) {
      rawLines.push("");
      extractYomitanLines(glossary[i], rawLines, meta);
    }

    if (!reading && meta.headerReading && meta.headerReading !== word) {
      reading = meta.headerReading;
    }

    var meaningParts = [];
    var examples = [];
    var seenLine = {};
    for (var j = 0; j < rawLines.length; j++) {
      var line = rawLines[j].replace(/\s+/g, " ").trim();
      if (!line) continue;
      if (line === word || line === reading || line === word + "-" || line === reading + "-") continue;
      if (reading && line.indexOf(reading) === 0 && line.indexOf(word) >= 0 && line.length <= reading.length + word.length + 8) {
        continue;
      }
      if (seenLine[line]) continue;
      seenLine[line] = true;

      if (line.indexOf("句型") === 0 || line.indexOf("例句") === 0 || line.indexOf("例：") === 0) {
        if (examples.length < 3) {
          var exText = line.replace(/^(?:句型|例句|例)[:：\s]*/, "").trim();
          if (exText) examples.push({ text: exText, translation: "" });
        }
        continue;
      }
      meaningParts.push(line);
    }

    var meaning = meaningParts.join("；");
    if (meaning.length > 260) meaning = meaning.slice(0, 260) + "...";

    var lang = detectLang(word + " " + reading);
    if (lang === "ja" && meta.lang && meta.lang !== "ja") {
      // 纯汉字词头（如「親戚」）在韩语词典中应识别为 ko
      if (!/[\u3040-\u30FF]/.test(word + reading)) lang = meta.lang;
    }

    return {
      word: word,
      reading: reading,
      pos: pos,
      level: level,
      meaning: meaning || "（暂未填写释义）",
      examples: examples,
      lang: lang
    };
  }

  function normalizeWordEntry(raw, bookId, idx) {
    if (!raw || typeof raw !== "object") return null;
    if (Array.isArray(raw)) {
      raw = parseYomitanTuple(raw);
      if (!raw) return null;
    }
    var word = String(raw.word || raw.name || raw.kanji || raw.term || raw.expression || "").trim();
    if (!word) return null;

    var reading = String(
      raw.reading ||
        raw.kana ||
        raw.furigana ||
        raw.phonetic ||
        (raw.usphone ? "/" + String(raw.usphone).replace(/^\/|\/$/g, "") + "/" : "") ||
        (raw.ukphone ? "/" + String(raw.ukphone).replace(/^\/|\/$/g, "") + "/" : "") ||
        ""
    ).trim();

    var romaji = String(raw.romaji || raw.pronunciation || "").trim();
    var accent = String(raw.accent != null ? raw.accent : raw.pitch != null ? raw.pitch : "").trim();
    var pos = String(raw.pos || raw.partOfSpeech || raw.type || "").trim();
    var nativeDef = String(raw.nativeDef || raw.jpDef || raw.enDef || "").trim();

    var meaning = "";
    if (typeof raw.meaning === "string") {
      meaning = raw.meaning.trim();
    } else if (Array.isArray(raw.meaning)) {
      meaning = raw.meaning.join("；");
    } else if (Array.isArray(raw.trans)) {
      meaning = raw.trans.join("；");
    } else if (typeof raw.trans === "string") {
      meaning = raw.trans.trim();
    } else if (Array.isArray(raw.translations)) {
      // 兼容 KyleBing/english-vocabulary 格式
      meaning = raw.translations
        .map(function (t) {
          if (typeof t === "string") return t;
          var p = t.type ? "[" + t.type + "] " : "";
          return p + (t.translation || t.meaning || "");
        })
        .filter(Boolean)
        .join("；");
      if (!pos && raw.translations[0] && raw.translations[0].type) {
        pos = String(raw.translations[0].type);
      }
    } else if (typeof raw.translation === "string") {
      meaning = raw.translation.trim();
    } else if (typeof raw.definition === "string") {
      meaning = raw.definition.trim();
    } else if (typeof raw.cn === "string") {
      meaning = raw.cn.trim();
    }

    var level = String(raw.level || raw.jlpt || raw.tag || "").trim();
    if (/^[1-5]$/.test(level)) level = "N" + level;

    var examples = [];
    if (Array.isArray(raw.examples)) {
      examples = raw.examples
        .map(function (ex) {
          if (typeof ex === "string") return { text: ex, translation: "" };
          if (!ex || typeof ex !== "object") return null;
          return {
            text: String(ex.text || ex.sentence || ex.jp || ex.en || "").trim(),
            tokens: Array.isArray(ex.tokens) ? ex.tokens : null,
            translation: String(ex.translation || ex.cn || ex.meaning || "").trim()
          };
        })
        .filter(function (ex) {
          return ex && ex.text;
        });
    } else if (typeof raw.example === "string" && raw.example.trim()) {
      examples = [{ text: raw.example.trim(), translation: String(raw.exampleCn || "").trim() }];
    }

    var lang = raw.lang || detectLang(word + " " + reading);
    var id = raw.id || bookId + "::" + word.toLowerCase() + "::" + idx;

    return {
      id: String(id),
      bookId: String(bookId),
      word: word,
      reading: reading,
      romaji: romaji,
      accent: accent,
      pos: pos,
      nativeDef: nativeDef,
      meaning: meaning || "（暂未填写释义）",
      level: level,
      lang: lang,
      examples: examples,
      order: idx
    };
  }

  function parseVocabInput(rawText, options) {
    var opts = options || {};
    var bookId = opts.bookId || "book_" + Date.now();
    var dedupe = opts.dedupe !== false;
    var text = String(rawText || "").replace(/^\uFEFF/, "").trim();
    if (!text) return { format: "empty", words: [], errors: ["输入内容为空"] };

    var rawList = [];
    var detectedFormat = "txt";

    // 1. 尝试 JSON 解析
    if (text[0] === "[" || text[0] === "{") {
      try {
        var parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          rawList = parsed;
          detectedFormat = parsed.length && Array.isArray(parsed[0]) ? "yomitan_json" : "json";
        } else if (parsed && typeof parsed === "object") {
          var arr = parsed.words || parsed.data || parsed.items || parsed.list || parsed.vocabulary;
          if (Array.isArray(arr)) {
            rawList = arr;
            detectedFormat = "json";
          } else if (parsed.word || parsed.name || parsed.kanji) {
            rawList = [parsed];
            detectedFormat = "json";
          }
        }
      } catch (_) {
        // 回退到文本解析
      }
    }

    // 2. 若非 JSON，按行解析 MD 表格 / TSV / CSV / 自由文本
    if (!rawList.length) {
      var lines = text.split(/\r?\n/).map(function (l) {
        return l.trim();
      });

      // 检测是否为 Markdown 表格
      var isMdTable = lines.some(function (l) {
        return /^\|?[\s:-]+\|[\s|:-]+$/.test(l);
      });
      if (isMdTable) detectedFormat = "markdown_table";

      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line) continue;
        // 跳过 MD 标题、分隔线、表头
        if (/^#{1,6}\s/.test(line)) continue;
        if (/^\|?[\s:-]+\|[\s|:-]+$/.test(line)) continue;

        if (isMdTable && line.indexOf("|") >= 0) {
          var cols = line
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map(function (c) {
              return c.trim();
            });
          if (cols.length >= 2) {
            if (/^(word|单词|词头|词汇|kanji)$/i.test(cols[0])) continue;
            if (cols.length >= 4) {
              rawList.push({ word: cols[0], reading: cols[1], pos: cols[2], meaning: cols[3], example: cols[4] || "" });
            } else if (cols.length === 3) {
              rawList.push({ word: cols[0], reading: cols[1], meaning: cols[2] });
            } else {
              rawList.push({ word: cols[0], meaning: cols[1] });
            }
          }
          continue;
        }

        // 去掉无序列表前缀 "- " / "* " / "1. "
        line = line.replace(/^(?:[-*•]|\d+[.)、])\s+/, "").trim();
        if (!line) continue;

        // Tab 分隔 (TSV)
        if (line.indexOf("\t") >= 0) {
          detectedFormat = "tsv";
          var tParts = line.split("\t").map(function (s) {
            return s.trim();
          });
          if (/^(word|单词|词头)$/i.test(tParts[0])) continue;
          if (tParts.length >= 3) {
            rawList.push({ word: tParts[0], reading: tParts[1], meaning: tParts.slice(2).join("；") });
          } else {
            rawList.push({ word: tParts[0], meaning: tParts[1] || "" });
          }
          continue;
        }

        // 冒号 / 破折号分隔：word : meaning 或 word - meaning 或 word [reading] meaning
        var bracketMatch = line.match(/^([^\[\]()/]+?)\s*[\[（(/]([^\]）)/]+)[\]）)/]\s*[:：\-—]?\s*(.*)$/);
        if (bracketMatch) {
          rawList.push({
            word: bracketMatch[1].trim(),
            reading: bracketMatch[2].trim(),
            meaning: bracketMatch[3].trim()
          });
          continue;
        }

        var sepMatch = line.match(/^([^:：\-—|]+?)\s*[:：\-—|]\s*(.+)$/);
        if (sepMatch) {
          rawList.push({ word: sepMatch[1].trim(), meaning: sepMatch[2].trim() });
          continue;
        }

        // CSV 简单逗号分隔
        if (line.indexOf(",") >= 0) {
          detectedFormat = "csv";
          var cParts = line.split(",").map(function (s) {
            return s.replace(/^"|"$/g, "").trim();
          });
          if (/^(word|单词|词头)$/i.test(cParts[0])) continue;
          if (cParts.length >= 3) {
            rawList.push({ word: cParts[0], reading: cParts[1], meaning: cParts.slice(2).join("，") });
          } else {
            rawList.push({ word: cParts[0], meaning: cParts[1] || "" });
          }
          continue;
        }

        // 空格分隔（英文词 + 中文释义）
        var spMatch = line.match(/^([A-Za-z0-9'-]+(?:\s+[A-Za-z0-9'-]+)?)\s+([\u4e00-\u9fff].*)$/);
        if (spMatch) {
          rawList.push({ word: spMatch[1].trim(), meaning: spMatch[2].trim() });
          continue;
        }

        // 兜底：纯单词行
        rawList.push({ word: line, meaning: "" });
      }
    }

    var seen = {};
    var normalized = [];
    for (var k = 0; k < rawList.length; k++) {
      var entry = normalizeWordEntry(rawList[k], bookId, normalized.length);
      if (!entry) continue;
      var key = entry.word.toLowerCase();
      if (dedupe && seen[key]) continue;
      seen[key] = true;
      normalized.push(entry);
    }

    return {
      format: detectedFormat,
      words: normalized,
      errors: normalized.length ? [] : ["未能识别有效词条，请检查文本格式"]
    };
  }

  // =========================================================================
  // 3. SM-2 艾宾浩斯记忆曲线算法
  // =========================================================================
  var DAY_MS = 24 * 60 * 60 * 1000;
  var EBBINGHAUS_DAYS = [1, 2, 4, 7, 15, 30];

  function applyReviewRating(prevProg, wordId, bookId, rating, nowMs) {
    var now = nowMs || Date.now();
    var p = Object.assign(
      {
        wordId: wordId,
        bookId: bookId,
        mastery: 0, // 0=未学, 1=初识, 2=巩固, 3=熟悉, 4=精通
        intervalDays: 0,
        ease: 2.5,
        reps: 0,
        wrongCount: 0,
        isWrong: false,
        starred: false,
        lastReviewed: 0,
        nextReviewAt: now
      },
      prevProg || {}
    );

    p.lastReviewed = now;
    if (rating === "wash") {
      // 「洗脑」强化：降权、入错词本、当天需再次巩固
      p.mastery = Math.max(1, p.mastery - 1);
      p.reps = 0;
      p.intervalDays = 0;
      p.ease = Math.max(1.3, +(p.ease - 0.2).toFixed(2));
      p.wrongCount += 1;
      p.isWrong = true;
      p.nextReviewAt = now + 10 * 60 * 1000; // 10 分钟后可复查
    } else {
      // 「下一词 / 掌握」：按艾宾浩斯递增间隔推进
      p.reps += 1;
      p.mastery = Math.min(4, p.mastery + 1);
      p.isWrong = false;
      p.ease = Math.min(2.8, +(p.ease + 0.08).toFixed(2));
      var stepIdx = Math.min(EBBINGHAUS_DAYS.length - 1, p.reps - 1);
      var days = p.reps <= EBBINGHAUS_DAYS.length ? EBBINGHAUS_DAYS[stepIdx] : Math.round(p.intervalDays * p.ease);
      p.intervalDays = Math.max(1, days);
      p.nextReviewAt = now + p.intervalDays * DAY_MS;
    }
    return p;
  }

  function computeCurveStats(words, progressMap, nowMs) {
    var now = nowMs || Date.now();
    var total = words.length;
    var unlearned = 0;
    var learning = 0;
    var familiar = 0;
    var mastered = 0;
    var dueToday = 0;
    var wrongCount = 0;
    var starredCount = 0;

    var dayBuckets = [0, 0, 0, 0, 0, 0, 0];
    var todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    var t0 = todayStart.getTime();

    for (var i = 0; i < total; i++) {
      var w = words[i];
      var p = progressMap[w.id];
      if (!p || p.mastery === 0) {
        unlearned++;
        continue;
      }
      if (p.mastery === 1) learning++;
      else if (p.mastery === 2 || p.mastery === 3) familiar++;
      else mastered++;

      if (p.isWrong) wrongCount++;
      if (p.starred) starredCount++;
      if (p.nextReviewAt <= now) {
        dueToday++;
        dayBuckets[0]++;
      } else {
        var diffDays = Math.floor((p.nextReviewAt - t0) / DAY_MS);
        if (diffDays >= 0 && diffDays < 7) dayBuckets[diffDays]++;
      }
    }

    var next7Days = dayBuckets.map(function (cnt, idx) {
      return { label: idx === 0 ? "今日" : "+" + idx + "日", count: cnt };
    });

    // 艾宾浩斯保持率参考曲线（结合已学掌握比做动态微调）
    var studied = total - unlearned;
    var avgStrength = studied > 0 ? (learning * 0.45 + familiar * 0.78 + mastered * 0.96) / studied : 0.65;
    var retentionCurve = [
      { day: "即刻", pct: 100 },
      { day: "1日", pct: Math.round(58 + avgStrength * 28) },
      { day: "2日", pct: Math.round(48 + avgStrength * 32) },
      { day: "4日", pct: Math.round(40 + avgStrength * 36) },
      { day: "7日", pct: Math.round(35 + avgStrength * 40) },
      { day: "15日", pct: Math.round(30 + avgStrength * 44) },
      { day: "30日", pct: Math.round(26 + avgStrength * 48) }
    ];

    return {
      total: total,
      unlearned: unlearned,
      learning: learning,
      familiar: familiar,
      mastered: mastered,
      dueToday: dueToday,
      wrongCount: wrongCount,
      starredCount: starredCount,
      next7Days: next7Days,
      retentionCurve: retentionCurve
    };
  }

  // =========================================================================
  // 4. IndexedDB 持久化存储层（MilvusXiuyiVocabDB）
  // =========================================================================
  var dbPromise = null;
  function getDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("No IndexedDB"));
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains("books")) {
          db.createObjectStore("books", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("words")) {
          var ws = db.createObjectStore("words", { keyPath: "id" });
          ws.createIndex("by_book", "bookId", { unique: false });
        }
        if (!db.objectStoreNames.contains("progress")) {
          var ps = db.createObjectStore("progress", { keyPath: "wordId" });
          ps.createIndex("by_book", "bookId", { unique: false });
        }
        if (!db.objectStoreNames.contains("notes")) {
          db.createObjectStore("notes", { keyPath: "wordId" });
        }
      };
      req.onsuccess = function (e) {
        resolve(e.target.result);
      };
      req.onerror = function (e) {
        reject(e);
      };
    });
    return dbPromise;
  }

  function loadMeta() {
    try {
      var m = JSON.parse(localStorage.getItem(META_STORAGE_KEY) || "{}");
      return Object.assign(
        {
          activeBookId: "builtin_jlpt_n5",
          dailyGoal: 20,
          streakDays: 1,
          lastStudyDate: "",
          todayStudied: 0,
          autoSpeak: true
        },
        m
      );
    } catch (_) {
      return { activeBookId: "builtin_jlpt_n5", dailyGoal: 20, streakDays: 1, lastStudyDate: "", todayStudied: 0, autoSpeak: true };
    }
  }

  function saveMeta(meta) {
    try {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    } catch (_) {}
  }

  function recordDailyStudyCount(delta) {
    var meta = loadMeta();
    var today = new Date().toISOString().slice(0, 10);
    if (meta.lastStudyDate !== today) {
      var yesterday = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
      meta.streakDays = meta.lastStudyDate === yesterday ? (meta.streakDays || 0) + 1 : 1;
      meta.lastStudyDate = today;
      meta.todayStudied = 0;
    }
    meta.todayStudied = (meta.todayStudied || 0) + (delta || 1);
    saveMeta(meta);
    return meta;
  }

  async function ensureSeeded() {
    var db = await getDB();
    var books = await listBooks();
    if (books.length > 0) return books;

    for (var i = 0; i < BUILTIN_BOOKS.length; i++) {
      var b = BUILTIN_BOOKS[i];
      var normWords = b.words
        .map(function (w, idx) {
          return normalizeWordEntry(w, b.id, idx);
        })
        .filter(Boolean);
      await saveBookWithWords(
        { id: b.id, name: b.name, lang: b.lang, desc: b.desc, wordCount: normWords.length, createdAt: b.createdAt, isBuiltin: true },
        normWords
      );
    }
    return listBooks();
  }

  async function listBooks() {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("books", "readonly");
      var req = tx.objectStore("books").getAll();
      req.onsuccess = function () {
        var arr = req.result || [];
        arr.sort(function (a, b) {
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        resolve(arr);
      };
      req.onerror = function () {
        resolve([]);
      };
    });
  }

  // 分片异步写入 IndexedDB（每批 300 词，批间让出主线程防卡死，支持 onProgress(done, total) 进度回调）
  async function saveBookWithWords(bookMeta, words, onProgress) {
    var db = await getDB();
    var total = words.length;
    var CHUNK_SIZE = 300;

    // 1. 先写入词书元数据
    await new Promise(function (resolve, reject) {
      var tx = db.transaction("books", "readwrite");
      tx.objectStore("books").put(Object.assign({}, bookMeta, { wordCount: total }));
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function (e) { reject(e); };
    });

    // 2. 按每批 300 词分片写入，每批完成后让出主线程渲染进度条
    for (var start = 0; start < total; start += CHUNK_SIZE) {
      var end = Math.min(total, start + CHUNK_SIZE);
      await new Promise(function (resolve, reject) {
        var tx = db.transaction("words", "readwrite");
        var ws = tx.objectStore("words");
        for (var i = start; i < end; i++) {
          ws.put(words[i]);
        }
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function (e) { reject(e); };
      });
      if (typeof onProgress === "function") {
        try { onProgress(end, total); } catch (_) {}
      }
      if (end < total) {
        await new Promise(function (r) { setTimeout(r, 0); });
      }
    }
    return true;
  }

  async function getBookWords(bookId) {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("words", "readonly");
      var idx = tx.objectStore("words").index("by_book");
      var req = idx.getAll(String(bookId));
      req.onsuccess = function () {
        var arr = (req.result || []).map(function (w) {
          if (w && w.meaningCn && (!w.meaning || w.meaning === "（暂未填写释义）")) {
            w.meaning = w.meaningCn;
          }
          if (w && w.phonetic && !w.romaji) {
            w.romaji = w.phonetic;
          }
          return w;
        });
        arr.sort(function (a, b) {
          return (a.order || 0) - (b.order || 0);
        });
        resolve(arr);
      };
      req.onerror = function () {
        resolve([]);
      };
    });
  }

  var DELETED_BOOKS_KEY = "xiuyi_vocab_deleted_books_v1";

  function getDeletedBooksMap() {
    try {
      if (typeof localStorage === "undefined") return {};
      var raw = localStorage.getItem(DELETED_BOOKS_KEY);
      if (!raw) return {};
      var obj = JSON.parse(raw);
      return obj && typeof obj === "object" ? obj : {};
    } catch (_) {
      return {};
    }
  }

  function markBookDeletedTombstone(bookId, ts) {
    try {
      if (typeof localStorage === "undefined" || !bookId) return;
      var map = getDeletedBooksMap();
      map[String(bookId)] = Number(ts) || Date.now();
      localStorage.setItem(DELETED_BOOKS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function clearBookDeletedTombstone(bookId) {
    try {
      if (typeof localStorage === "undefined" || !bookId) return;
      var map = getDeletedBooksMap();
      if (Object.prototype.hasOwnProperty.call(map, String(bookId))) {
        delete map[String(bookId)];
        localStorage.setItem(DELETED_BOOKS_KEY, JSON.stringify(map));
      }
    } catch (_) {}
  }

  async function deleteBook(bookId, opts) {
    var db = await getDB();
    var words = await getBookWords(bookId);
    return new Promise(function (resolve) {
      var tx = db.transaction(["books", "words", "progress"], "readwrite");
      tx.objectStore("books").delete(String(bookId));
      var ws = tx.objectStore("words");
      var ps = tx.objectStore("progress");
      for (var i = 0; i < words.length; i++) {
        ws.delete(words[i].id);
        ps.delete(words[i].id);
      }
      tx.oncomplete = function () {
        if (!opts || !opts.skipTombstone) {
          markBookDeletedTombstone(bookId, (opts && opts.deletedAt) || Date.now());
        }
        resolve(true);
      };
      tx.onerror = function () {
        resolve(false);
      };
    });
  }

  async function getBookProgressMap(bookId) {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("progress", "readonly");
      var idx = tx.objectStore("progress").index("by_book");
      var req = idx.getAll(String(bookId));
      req.onsuccess = function () {
        var map = {};
        (req.result || []).forEach(function (p) {
          map[p.wordId] = p;
        });
        resolve(map);
      };
      req.onerror = function () {
        resolve({});
      };
    });
  }

  async function saveWordProgress(prog) {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("progress", "readwrite");
      tx.objectStore("progress").put(prog);
      tx.oncomplete = function () {
        resolve(true);
      };
      tx.onerror = function () {
        resolve(false);
      };
    });
  }

  async function getWordNotes(wordId) {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("notes", "readonly");
      var req = tx.objectStore("notes").get(String(wordId));
      req.onsuccess = function () {
        resolve((req.result && req.result.items) || []);
      };
      req.onerror = function () {
        resolve([]);
      };
    });
  }

  async function addWordNote(wordId, content, author) {
    var db = await getDB();
    var items = await getWordNotes(wordId);
    items.unshift({
      id: Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      content: String(content || "").trim(),
      author: author || "楼主笔记",
      createdAt: Date.now()
    });
    return new Promise(function (resolve) {
      var tx = db.transaction("notes", "readwrite");
      tx.objectStore("notes").put({ wordId: String(wordId), items: items });
      tx.oncomplete = function () {
        resolve(items);
      };
      tx.onerror = function () {
        resolve(items);
      };
    });
  }

  async function appendWordExample(wordId, exampleObj) {
    if (!wordId || !exampleObj || !exampleObj.text) return null;
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("words", "readwrite");
      var store = tx.objectStore("words");
      var req = store.get(String(wordId));
      req.onsuccess = function () {
        var w = req.result;
        if (!w) return resolve(null);
        var list = Array.isArray(w.examples) ? w.examples.slice() : [];
        var cleanText = String(exampleObj.text || "").trim();
        var exists = list.some(function (ex) {
          return ex && String(ex.text || "").trim().toLowerCase() === cleanText.toLowerCase();
        });
        if (!exists && cleanText) {
          list.unshift({
            text: cleanText,
            tokens: null,
            translation: String(exampleObj.translation || "").trim(),
            source: exampleObj.source || "ai",
            authorName: exampleObj.authorName || ""
          });
          w.examples = list;
          store.put(w);
        }
        tx.oncomplete = function () {
          resolve(w);
        };
      };
      req.onerror = function () {
        resolve(null);
      };
      tx.onerror = function () {
        resolve(null);
      };
    });
  }

  function markWordMastered(prevProg, wordId, bookId, nowMs) {
    var now = nowMs || Date.now();
    var p = Object.assign(
      {
        wordId: wordId,
        bookId: bookId,
        mastery: 0,
        intervalDays: 0,
        ease: 2.5,
        reps: 0,
        wrongCount: 0,
        isWrong: false,
        starred: false,
        lastReviewed: 0,
        nextReviewAt: now
      },
      prevProg || {}
    );
    p.mastery = 4;
    p.isWrong = false;
    p.intervalDays = Math.max(30, p.intervalDays || 30);
    p.reps = Math.max(4, (p.reps || 0) + 1);
    p.lastReviewed = now;
    p.nextReviewAt = now + p.intervalDays * DAY_MS;
    return p;
  }

  async function updateBookMeta(bookId, patch) {
    if (!bookId || !patch || typeof patch !== "object") return null;
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("books", "readwrite");
      var store = tx.objectStore("books");
      var req = store.get(String(bookId));
      req.onsuccess = function () {
        var existing = req.result;
        if (!existing) {
          resolve(null);
          return;
        }
        var updated = Object.assign({}, existing);
        if (typeof patch.name === "string" && patch.name.trim()) {
          updated.name = patch.name.trim().slice(0, 60);
        }
        if (typeof patch.desc === "string") {
          updated.desc = patch.desc.trim().slice(0, 120);
        }
        if (typeof patch.lang === "string" && patch.lang.trim()) {
          updated.lang = patch.lang.trim();
        }
        updated.updatedAt = Date.now();
        store.put(updated);
        tx.oncomplete = function () { resolve(updated); };
        tx.onerror = function () { resolve(null); };
      };
      req.onerror = function () { resolve(null); };
    });
  }

  async function saveSingleWord(wordObj) {
    if (!wordObj || !wordObj.bookId) return null;
    var db = await getDB();
    var bookId = String(wordObj.bookId);
    var isNew = !wordObj.id;
    var normalized = Object.assign({}, wordObj);
    if (!normalized.id) {
      normalized.id = bookId + "_custom_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    }
    normalized.bookId = bookId;
    normalized.word = String(normalized.word || "").trim();
    if (!normalized.word) return null;
    var cnVal = String(normalized.meaning || normalized.meaningCn || "").trim();
    var phVal = String(normalized.romaji || normalized.phonetic || "").trim();
    normalized.reading = String(normalized.reading || "").trim();
    normalized.romaji = phVal;
    normalized.phonetic = phVal;
    normalized.pos = String(normalized.pos || "").trim();
    normalized.meaning = cnVal || "（暂未填写释义）";
    normalized.meaningCn = cnVal;
    normalized.lang = String(normalized.lang || detectLang(normalized.word) || "en");
    if (!Array.isArray(normalized.examples)) {
      normalized.examples = [];
    }
    return new Promise(function (resolve) {
      var tx = db.transaction(["words", "books"], "readwrite");
      var ws = tx.objectStore("words");
      var bs = tx.objectStore("books");
      var putAndCount = function () {
        if (typeof normalized.order !== "number") {
          normalized.order = Date.now();
        }
        ws.put(normalized);
        if (isNew) {
          var bReq = bs.get(bookId);
          bReq.onsuccess = function () {
            var bk = bReq.result;
            if (bk) {
              bk.wordCount = (Number(bk.wordCount) || 0) + 1;
              bk.updatedAt = Date.now();
              bs.put(bk);
            }
          };
        }
      };
      putAndCount();
      tx.oncomplete = function () { resolve(normalized); };
      tx.onerror = function () { resolve(null); };
    });
  }

  async function deleteSingleWord(bookId, wordId) {
    if (!bookId || !wordId) return false;
    var db = await getDB();
    var bid = String(bookId);
    var wid = String(wordId);
    return new Promise(function (resolve) {
      var tx = db.transaction(["words", "progress", "books"], "readwrite");
      var ws = tx.objectStore("words");
      var ps = tx.objectStore("progress");
      var bs = tx.objectStore("books");
      ws.delete(wid);
      ps.delete(wid);
      var bReq = bs.get(bid);
      bReq.onsuccess = function () {
        var bk = bReq.result;
        if (bk) {
          bk.wordCount = Math.max(0, (Number(bk.wordCount) || 1) - 1);
          bk.updatedAt = Date.now();
          bs.put(bk);
        }
      };
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  }

  async function getAllProgressList() {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("progress", "readonly");
      var req = tx.objectStore("progress").getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { resolve([]); };
    });
  }

  async function batchSaveProgress(progList) {
    if (!Array.isArray(progList) || !progList.length) return true;
    var db = await getDB();
    var CHUNK = 300;
    for (var start = 0; start < progList.length; start += CHUNK) {
      var end = Math.min(progList.length, start + CHUNK);
      await new Promise(function (resolve) {
        var tx = db.transaction("progress", "readwrite");
        var ps = tx.objectStore("progress");
        for (var i = start; i < end; i++) {
          if (progList[i] && progList[i].wordId) ps.put(progList[i]);
        }
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    }
    return true;
  }

  async function getAllNotesList() {
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("notes", "readonly");
      var req = tx.objectStore("notes").getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { resolve([]); };
    });
  }

  async function batchSaveNotes(noteList) {
    if (!Array.isArray(noteList) || !noteList.length) return true;
    var db = await getDB();
    return new Promise(function (resolve) {
      var tx = db.transaction("notes", "readwrite");
      var ns = tx.objectStore("notes");
      for (var i = 0; i < noteList.length; i++) {
        if (noteList[i] && noteList[i].id) ns.put(noteList[i]);
      }
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  }

  return {
    VERSION: "1.3.0",
    GITHUB_PRESETS: GITHUB_PRESETS,
    BUILTIN_BOOKS: BUILTIN_BOOKS,
    parseVocabInput: parseVocabInput,
    normalizeWordEntry: normalizeWordEntry,
    applyReviewRating: applyReviewRating,
    markWordMastered: markWordMastered,
    computeCurveStats: computeCurveStats,
    loadMeta: loadMeta,
    saveMeta: saveMeta,
    recordDailyStudyCount: recordDailyStudyCount,
    ensureSeeded: ensureSeeded,
    listBooks: listBooks,
    saveBookWithWords: saveBookWithWords,
    getBookWords: getBookWords,
    updateBookMeta: updateBookMeta,
    saveSingleWord: saveSingleWord,
    deleteSingleWord: deleteSingleWord,
    appendWordExample: appendWordExample,
    deleteBook: deleteBook,
    getDeletedBooksMap: getDeletedBooksMap,
    markBookDeletedTombstone: markBookDeletedTombstone,
    clearBookDeletedTombstone: clearBookDeletedTombstone,
    getBookProgressMap: getBookProgressMap,
    saveWordProgress: saveWordProgress,
    getAllProgressList: getAllProgressList,
    batchSaveProgress: batchSaveProgress,
    getWordNotes: getWordNotes,
    addWordNote: addWordNote,
    getAllNotesList: getAllNotesList,
    batchSaveNotes: batchSaveNotes
  };
});

