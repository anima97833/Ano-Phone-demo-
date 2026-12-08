(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var PREFS_KEY = "reader_tts_prefs_v1";
  var MAX_SEGMENT_CHARS = 140;
  var SPEEDS = [0.8, 1.0, 1.25, 1.5];

  var activeRunId = 0;
  var currentAudio = null;
  var currentAudioBlobUrl = "";
  var playState = {
    status: "idle", // "idle" | "loading" | "playing" | "paused" | "error"
    pageNum: 1,
    segIndex: 0,
    segTotal: 0,
    voiceLabel: "",
    errorMsg: ""
  };
  var activeSession = null;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function emitState() {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("readerTtsStateChanged", { detail: Object.assign({}, playState) }));
      }
    } catch (e) {}
  }

  function setPlayState(patch) {
    playState = Object.assign({}, playState, patch);
    emitState();
  }

  function readPrefs() {
    var fallback = {
      enabled: false,
      voiceKey: "",
      speed: 1.0,
      autoTurnPage: true
    };
    try {
      if (typeof localStorage === "undefined") return fallback;
      var raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return fallback;
      var p = JSON.parse(raw);
      if (!p || typeof p !== "object") return fallback;
      var spd = Number(p.speed);
      return {
        enabled: Boolean(p.enabled),
        voiceKey: safeStr(p.voiceKey),
        speed: isFinite(spd) && spd >= 0.6 && spd <= 2.0 ? spd : 1.0,
        autoTurnPage: p.autoTurnPage !== false
      };
    } catch (e) {
      return fallback;
    }
  }

  function writePrefs(next) {
    var clean = {
      enabled: Boolean(next && next.enabled),
      voiceKey: safeStr(next && next.voiceKey),
      speed: isFinite(Number(next && next.speed)) ? Number(next.speed) : 1.0,
      autoTurnPage: next ? next.autoTurnPage !== false : true
    };
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
      }
    } catch (e) {}
    return clean;
  }

  // ---------------------------------------------------------------------------
  // 1. Voice Discovery: Cloned Voices (VoiceStudioEngine + IndexTTS) & Built-in
  // ---------------------------------------------------------------------------
  function loadCharNameMap() {
    var loader;
    if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
      loader = Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; });
    } else {
      try {
        var raw = typeof localStorage !== "undefined" ? localStorage.getItem("t8_chat_list") : "[]";
        loader = Promise.resolve(JSON.parse(raw || "[]"));
      } catch (e) {
        loader = Promise.resolve([]);
      }
    }
    return loader.then(function (list) {
      var map = {};
      if (Array.isArray(list)) {
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          if (c && c.id != null) {
            map[String(c.id)] = safeStr(c.name || (c.profile && c.profile.name)) || ("角色 " + c.id);
          }
        }
      }
      return map;
    });
  }

  function listAllAvailableVoices() {
    var vse = global.VoiceStudioEngine;
    var itts = global.IndexTtsHfEngine;
    var bvb = global.BuiltinVoiceBridge;

    var hydrateP = vse && typeof vse.hydrate === "function"
      ? Promise.resolve(vse.hydrate()).catch(function () {})
      : Promise.resolve();

    return Promise.all([hydrateP, loadCharNameMap()]).then(function (pair) {
      var charNameMap = pair[1] || {};
      var cloned = [];
      var seenChar = {};

      if (vse && typeof vse.getAllCharVoices === "function") {
        var allVoices = vse.getAllCharVoices() || {};
        var cfg = typeof vse.getConfig === "function" ? (vse.getConfig() || {}) : {};
        var globalProvider = safeStr(cfg.ttsProvider) || "fishaudio";

        Object.keys(allVoices).forEach(function (cid) {
          var vp = allVoices[cid];
          if (!vp) return;
          var hasFish = Boolean(safeStr(vp.fishReferenceId || vp.referenceId));
          var hasMinimax = Boolean(safeStr(vp.minimaxVoiceId));
          var hasEleven = Boolean(safeStr(vp.elevenVoiceId));
          var hasIndex = Boolean(itts && typeof itts.hasVoiceSync === "function" && itts.hasVoiceSync(cid));
          var hasAny = hasFish || hasMinimax || hasEleven || hasIndex || (typeof vse.hasVoiceForCharacter === "function" && vse.hasVoiceForCharacter(cid));
          if (!hasAny) return;
          seenChar[String(cid)] = true;
          var tag = hasIndex && globalProvider === "indextts2"
            ? "IndexTTS"
            : (hasFish ? "Fish" : (hasMinimax ? "MiniMax" : (hasEleven ? "ElevenLabs" : (hasIndex ? "IndexTTS" : "克隆"))));
          var cname = charNameMap[String(cid)] || safeStr(vp.charName) || ("名士 " + cid);
          cloned.push({
            key: "clone:" + String(cid),
            group: "cloned",
            charId: cid,
            name: cname,
            providerTag: tag,
            label: cname + " · 克隆音色 (" + tag + ")"
          });
        });
      }

      // Also pick up characters with standalone IndexTTS-2 refs not yet in VoiceStudioEngine
      if (itts && typeof itts.loadMetaSync === "function") {
        var meta = itts.loadMetaSync() || {};
        var ownMeta = meta.ownRefMeta || {};
        Object.keys(ownMeta).forEach(function (cid) {
          if (seenChar[String(cid)]) return;
          seenChar[String(cid)] = true;
          var cname = charNameMap[String(cid)] || ("名士 " + cid);
          cloned.push({
            key: "clone:" + String(cid),
            group: "cloned",
            charId: cid,
            name: cname,
            providerTag: "IndexTTS",
            label: cname + " · 免费克隆干声 (IndexTTS)"
          });
        });
      }

      var builtin = [];
      var seenBuiltin = {};

      if (bvb && typeof bvb.getCatalog === "function") {
        var cat = bvb.getCatalog();
        var webList = Array.isArray(cat && cat.webSpeech) ? cat.webSpeech : [];
        var aniList = Array.isArray(cat && cat.animalese) ? cat.animalese : [];
        var flatList = Array.isArray(cat) ? cat : webList.concat(aniList);

        for (var i = 0; i < flatList.length; i++) {
          var item = flatList[i];
          if (!item || !item.key) continue;
          var bk = "builtin:" + item.key;
          if (seenBuiltin[bk]) continue;
          seenBuiltin[bk] = true;
          builtin.push({
            key: bk,
            group: "builtin",
            mode: item.mode || (item.webSpeechVoiceURI ? "webspeech" : "animalese"),
            presetId: item.presetId || "",
            webSpeechVoiceURI: item.webSpeechVoiceURI || "",
            name: safeStr(item.name) || item.key,
            label: (item.categoryLabel ? "[" + item.categoryLabel + "] " : "") + (safeStr(item.name) || item.key)
          });
        }
      }

      // Add native browser speechSynthesis voices (supports Chinese + foreign languages)
      if (typeof global.speechSynthesis !== "undefined" && typeof global.speechSynthesis.getVoices === "function") {
        var sysVoices = global.speechSynthesis.getVoices() || [];
        for (var s = 0; s < sysVoices.length; s++) {
          var sv = sysVoices[s];
          if (!sv || !sv.voiceURI) continue;
          var sk = "sys:" + sv.voiceURI;
          if (seenBuiltin[sk]) continue;
          seenBuiltin[sk] = true;
          builtin.push({
            key: sk,
            group: "builtin",
            mode: "webspeech",
            presetId: "",
            webSpeechVoiceURI: sv.voiceURI,
            lang: sv.lang || "",
            name: sv.name || sv.voiceURI,
            label: "[系统人声 · " + (sv.lang || "默认") + "] " + (sv.name || sv.voiceURI)
          });
        }
      }

      if (builtin.length === 0) {
        builtin.push({
          key: "sys:default",
          group: "builtin",
          mode: "webspeech",
          presetId: "",
          webSpeechVoiceURI: "",
          lang: "zh-CN",
          name: "浏览器默认朗读",
          label: "[系统人声] 浏览器默认朗读"
        });
      }

      return { cloned: cloned, builtin: builtin, all: cloned.concat(builtin) };
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Markdown Cleaning & Natural Sentence Chunking
  // ---------------------------------------------------------------------------
  function cleanLineForSpeech(line) {
    var t = safeStr(line);
    if (!t) return "";
    if (/^(?:---+|\*\*\*+|___+)$/.test(t)) return "";
    if (/^[-*+]\s*\[[^\]]+\]\(#[^)]+\)$/.test(t)) return "";
    t = t
      .replace(/^#{1,6}\s+/, "")
      .replace(/^>\s?/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    return t;
  }

  function prepareSpeechSegments(rawPageText, opts) {
    var o = opts || {};
    var lines = String(rawPageText || "").replace(/\r\n/g, "\n").split("\n");
    var trEngine = global.ReaderTranslationEngine;
    var trCfg = o.bookId != null && trEngine && typeof trEngine.getActiveTranslationConfig === "function"
      ? trEngine.getActiveTranslationConfig(o.bookId)
      : null;

    var cleanedLines = [];
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var forLookup = trEngine && typeof trEngine.stripBlockPrefix === "function"
        ? trEngine.stripBlockPrefix(raw)
        : cleanLineForSpeech(raw);
      if (!forLookup) continue;

      if (trCfg && trCfg.mode === "target_only") {
        var tr = trEngine.getTranslatedText(trCfg.bookId, trCfg.targetLang, forLookup);
        var chosen = cleanLineForSpeech(tr || forLookup);
        if (chosen) cleanedLines.push(chosen);
      } else {
        var c = cleanLineForSpeech(raw);
        if (c) cleanedLines.push(c);
      }
    }

    var segments = [];
    var buf = "";

    function flushBuf() {
      if (buf.trim()) segments.push(buf.trim());
      buf = "";
    }

    for (var j = 0; j < cleanedLines.length; j++) {
      var ln = cleanedLines[j];
      if (ln.length <= MAX_SEGMENT_CHARS) {
        if (buf && (buf.length + ln.length + 1) > MAX_SEGMENT_CHARS) {
          flushBuf();
        }
        buf = buf ? (buf + " " + ln) : ln;
      } else {
        flushBuf();
        var sents = ln.match(/[^。！？!?\n]+[。！？!?]?/g) || [ln];
        for (var k = 0; k < sents.length; k++) {
          var s = safeStr(sents[k]);
          if (!s) continue;
          if (s.length > MAX_SEGMENT_CHARS) {
            flushBuf();
            for (var p = 0; p < s.length; p += MAX_SEGMENT_CHARS) {
              segments.push(s.slice(p, p + MAX_SEGMENT_CHARS));
            }
          } else {
            if (buf && (buf.length + s.length + 1) > MAX_SEGMENT_CHARS) {
              flushBuf();
            }
            buf = buf ? (buf + " " + s) : s;
          }
        }
      }
    }
    flushBuf();
    return segments;
  }

  // ---------------------------------------------------------------------------
  // 3. Playback Engine (Cloned Audio + BuiltinVoiceBridge + WebSpeech)
  // ---------------------------------------------------------------------------
  function cleanupAudioElement() {
    if (currentAudio) {
      try {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.pause();
        currentAudio.src = "";
      } catch (e) {}
      currentAudio = null;
    }
    if (currentAudioBlobUrl) {
      try { URL.revokeObjectURL(currentAudioBlobUrl); } catch (e) {}
      currentAudioBlobUrl = "";
    }
  }

  function stopReading() {
    activeRunId += 1;
    activeSession = null;
    cleanupAudioElement();
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.stopPlayback === "function") {
        global.VoiceStudioEngine.stopPlayback();
      }
    } catch (e) {}
    try {
      if (global.BuiltinVoiceBridge && typeof global.BuiltinVoiceBridge.stop === "function") {
        global.BuiltinVoiceBridge.stop();
      }
    } catch (e) {}
    try {
      if (typeof global.speechSynthesis !== "undefined" && typeof global.speechSynthesis.cancel === "function") {
        global.speechSynthesis.cancel();
      }
    } catch (e) {}
    setPlayState({ status: "idle", errorMsg: "" });
  }

  function pauseReading() {
    if (playState.status !== "playing") return;
    if (currentAudio) {
      try { currentAudio.pause(); } catch (e) {}
      setPlayState({ status: "paused" });
      return;
    }
    if (typeof global.speechSynthesis !== "undefined" && typeof global.speechSynthesis.pause === "function") {
      try { global.speechSynthesis.pause(); } catch (e) {}
      setPlayState({ status: "paused" });
    }
  }

  function resumeReading() {
    if (playState.status !== "paused") return;
    if (currentAudio) {
      try {
        currentAudio.play();
        setPlayState({ status: "playing" });
      } catch (e) {}
      return;
    }
    if (typeof global.speechSynthesis !== "undefined" && typeof global.speechSynthesis.resume === "function") {
      try { global.speechSynthesis.resume(); } catch (e) {}
      setPlayState({ status: "playing" });
    }
  }

  function speakSegmentWithWebSpeech(text, voiceItem, speed, runId) {
    return new Promise(function (resolve, reject) {
      if (typeof global.speechSynthesis === "undefined" || typeof global.SpeechSynthesisUtterance === "undefined") {
        reject(new Error("当前浏览器不支持系统语音朗读"));
        return;
      }
      try { global.speechSynthesis.cancel(); } catch (e) {}
      var utt = new global.SpeechSynthesisUtterance(text);
      utt.rate = Math.max(0.6, Math.min(2.0, Number(speed) || 1.0));
      if (voiceItem && voiceItem.webSpeechVoiceURI) {
        var all = global.speechSynthesis.getVoices() || [];
        for (var i = 0; i < all.length; i++) {
          if (all[i].voiceURI === voiceItem.webSpeechVoiceURI) {
            utt.voice = all[i];
            if (all[i].lang) utt.lang = all[i].lang;
            break;
          }
        }
      }
      utt.onend = function () { resolve(); };
      utt.onerror = function (ev) {
        if (runId !== activeRunId) resolve();
        else reject(new Error("系统朗读中断：" + (ev && ev.error ? ev.error : "未知错误")));
      };
      global.speechSynthesis.speak(utt);
    });
  }

  function speakSegmentWithBuiltin(text, voiceItem, speed, runId) {
    var bvb = global.BuiltinVoiceBridge;
    if (voiceItem && voiceItem.mode === "animalese" && bvb && typeof bvb.speakText === "function") {
      return new Promise(function (resolve, reject) {
        bvb.speakText(
          text,
          {
            key: "reader_tts_" + runId + "_" + Date.now(),
            mode: "animalese",
            presetId: voiceItem.presetId || "scholar-warm",
            speed: speed,
            forceRestart: true
          },
          {
            onEnd: function () { resolve(); },
            onError: function (err) { reject(err instanceof Error ? err : new Error(String(err || "内置音色播放失败"))); }
          }
        ).catch(reject);
      });
    }
    return speakSegmentWithWebSpeech(text, voiceItem, speed, runId);
  }

  function speakSegmentWithClone(text, voiceItem, speed, runId) {
    var vse = global.VoiceStudioEngine;
    if (!vse || typeof vse.synthesizeForCharacter !== "function") {
      return Promise.reject(new Error("语音工作台引擎未就绪"));
    }
    return vse.synthesizeForCharacter(text, voiceItem.charId, { speed: speed }).then(function (res) {
      if (runId !== activeRunId) return;
      cleanupAudioElement();
      var url = (res && (res.audioUrl || res.blobUrl || res.url)) || "";
      if (!url && res && res.blob && typeof URL !== "undefined") {
        currentAudioBlobUrl = URL.createObjectURL(res.blob);
        url = currentAudioBlobUrl;
      }
      if (!url) throw new Error("克隆音色未返回有效音频");

      return new Promise(function (resolve, reject) {
        var audio = new Audio(url);
        audio.playbackRate = Math.max(0.6, Math.min(2.0, Number(speed) || 1.0));
        currentAudio = audio;
        audio.onended = function () {
          cleanupAudioElement();
          resolve();
        };
        audio.onerror = function () {
          cleanupAudioElement();
          if (runId !== activeRunId) resolve();
          else reject(new Error("克隆音频播放失败"));
        };
        var p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(function (err) {
            cleanupAudioElement();
            reject(err || new Error("浏览器拦截了音频自动播放，请再次点击播放"));
          });
        }
      });
    });
  }

  function startReading(opts) {
    var o = opts || {};
    var pages = Array.isArray(o.pages) ? o.pages : [];
    var pageIdx = Math.max(0, Math.min(pages.length - 1, Number(o.pageIndex) || 0));
    var voiceItem = o.voiceItem;
    var speed = Number(o.speed) || 1.0;
    var autoTurnPage = o.autoTurnPage !== false;
    var onTurnPage = typeof o.onTurnPage === "function" ? o.onTurnPage : null;

    if (!pages.length || !voiceItem) {
      setPlayState({ status: "error", errorMsg: "请先选择可用音色" });
      return Promise.resolve();
    }

    stopReading();
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.primeVoiceAudio === "function") {
        global.VoiceStudioEngine.primeVoiceAudio();
      }
    } catch (e) {}

    var runId = ++activeRunId;
    activeSession = { runId: runId, opts: o };

    function runPage(curIdx) {
      if (runId !== activeRunId) return Promise.resolve();
      if (curIdx >= pages.length) {
        setPlayState({ status: "idle", errorMsg: "" });
        return Promise.resolve();
      }
      var segs = prepareSpeechSegments(pages[curIdx], { bookId: o.bookId });
      if (!segs.length) {
        if (autoTurnPage && curIdx + 1 < pages.length) {
          if (onTurnPage) onTurnPage(curIdx + 1);
          return new Promise(function (r) { setTimeout(r, 350); }).then(function () { return runPage(curIdx + 1); });
        }
        setPlayState({ status: "idle", errorMsg: "" });
        return Promise.resolve();
      }

      var sIdx = 0;
      function runSeg() {
        if (runId !== activeRunId) return Promise.resolve();
        if (sIdx >= segs.length) {
          if (autoTurnPage && curIdx + 1 < pages.length) {
            if (onTurnPage) onTurnPage(curIdx + 1);
            return new Promise(function (r) { setTimeout(r, 420); }).then(function () { return runPage(curIdx + 1); });
          }
          setPlayState({ status: "idle", errorMsg: "" });
          return Promise.resolve();
        }
        var segText = segs[sIdx];
        setPlayState({
          status: voiceItem.group === "cloned" ? "loading" : "playing",
          pageNum: curIdx + 1,
          segIndex: sIdx + 1,
          segTotal: segs.length,
          voiceLabel: voiceItem.name || voiceItem.label,
          errorMsg: ""
        });
        var speakP = voiceItem.group === "cloned"
          ? speakSegmentWithClone(segText, voiceItem, speed, runId)
          : speakSegmentWithBuiltin(segText, voiceItem, speed, runId);

        if (voiceItem.group === "cloned") {
          setPlayState({ status: "playing" });
        }

        return speakP.then(function () {
          if (runId !== activeRunId) return;
          sIdx += 1;
          return runSeg();
        }).catch(function (err) {
          if (runId !== activeRunId) return;
          setPlayState({
            status: "error",
            errorMsg: err && err.message ? err.message : "朗读播放失败"
          });
        });
      }

      return runSeg();
    }

    return runPage(pageIdx);
  }

  // ---------------------------------------------------------------------------
  // 4. Hand-Drawn SVGs & React UI Components (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgWave(R, s) {
    return R.createElement("svg", { width: s || 15, height: s || 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("path", { d: "M11 5L6 9H3v6h3l5 4V5Z" }),
      R.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }),
      R.createElement("path", { d: "M18.5 5.5a9 9 0 0 1 0 13" })
    );
  }
  function svgPlay(R, s) {
    return R.createElement("svg", { width: s || 13, height: s || 13, viewBox: "0 0 24 24", fill: "currentColor" },
      R.createElement("path", { d: "M7 5v14l11-7Z" })
    );
  }
  function svgPause(R, s) {
    return R.createElement("svg", { width: s || 13, height: s || 13, viewBox: "0 0 24 24", fill: "currentColor" },
      R.createElement("rect", { x: 6, y: 5, width: 4, height: 14, rx: 1 }),
      R.createElement("rect", { x: 14, y: 5, width: 4, height: 14, rx: 1 })
    );
  }
  function svgStop(R, s) {
    return R.createElement("svg", { width: s || 12, height: s || 12, viewBox: "0 0 24 24", fill: "currentColor" },
      R.createElement("rect", { x: 6, y: 6, width: 12, height: 12, rx: 2 })
    );
  }

  function ReaderTtsSettingsSection(props) {
    var R = global.React;
    if (!R || !props) return null;

    var bookId = props.bookId;
    var pages = Array.isArray(props.pages) ? props.pages : [];
    var currentPage = Number(props.currentPage) || 0;
    var onTurnPage = typeof props.onTurnPage === "function" ? props.onTurnPage : null;
    var isNight = Boolean(props.isNight);
    var cardText = props.cardText || (isNight ? "#E5E2DC" : "#4A463D");
    var subtleText = props.subtleText || (isNight ? "rgba(229,226,220,0.65)" : "rgba(74,70,61,0.62)");
    var btnBg = props.btnBg || (isNight ? "rgba(255,255,255,0.08)" : "#F1EBDF");
    var borderCol = props.borderCol || (isNight ? "rgba(255,255,255,0.12)" : "rgba(92,82,66,0.15)");

    var prefsState = R.useState(readPrefs);
    var prefs = prefsState[0];
    var setPrefs = prefsState[1];

    var voicesState = R.useState({ cloned: [], builtin: [], all: [] });
    var voices = voicesState[0];
    var setVoices = voicesState[1];

    var psState = R.useState(function () { return Object.assign({}, playState); });
    var ps = psState[0];
    var setPs = psState[1];

    R.useEffect(function () {
      var alive = true;
      function loadVoices() {
        listAllAvailableVoices().then(function (v) {
          if (!alive) return;
          setVoices(v);
        });
      }
      loadVoices();
      var onState = function (ev) {
        if (!alive) return;
        setPs(ev && ev.detail ? ev.detail : Object.assign({}, playState));
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerTtsStateChanged", onState);
        global.addEventListener("milvus-voice-char-changed", loadVoices);
      }
      if (typeof global.speechSynthesis !== "undefined") {
        global.speechSynthesis.onvoiceschanged = loadVoices;
      }
      return function () {
        alive = false;
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerTtsStateChanged", onState);
          global.removeEventListener("milvus-voice-char-changed", loadVoices);
        }
      };
    }, []);

    function updatePrefs(patch) {
      var merged = writePrefs(Object.assign({}, prefs, patch));
      setPrefs(merged);
      if (patch.enabled === false) stopReading();
    }

    var selectedVoice = null;
    for (var i = 0; i < voices.all.length; i++) {
      if (voices.all[i].key === prefs.voiceKey) {
        selectedVoice = voices.all[i];
        break;
      }
    }
    if (!selectedVoice && voices.all.length > 0) {
      selectedVoice = voices.all[0];
    }

    var isActive = ps.status === "playing" || ps.status === "loading" || ps.status === "paused";

    function handleStart() {
      if (!selectedVoice) return;
      startReading({
        bookId: bookId,
        pages: pages,
        pageIndex: currentPage,
        voiceItem: selectedVoice,
        speed: prefs.speed,
        autoTurnPage: prefs.autoTurnPage,
        onTurnPage: onTurnPage
      });
    }

    return R.createElement(
      "div",
      {
        style: {
          marginTop: "6px",
          paddingTop: "12px",
          borderTop: "1px dashed " + borderCol,
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" } },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: cardText } },
          svgWave(R, 15),
          R.createElement("span", null, "文本朗读")
        ),
        R.createElement(
          "button",
          {
            type: "button",
            onClick: function () { updatePrefs({ enabled: !prefs.enabled }); },
            style: {
              width: "42px",
              height: "24px",
              borderRadius: "999px",
              border: "none",
              padding: "2px",
              backgroundColor: prefs.enabled ? "#5E6756" : (isNight ? "rgba(255,255,255,0.2)" : "#D8D2C5"),
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: prefs.enabled ? "flex-end" : "flex-start"
            }
          },
          R.createElement("span", { style: { width: "20px", height: "20px", borderRadius: "50%", backgroundColor: "#FFFFFF", boxShadow: "0 1px 3px rgba(0,0,0,0.22)" } })
        )
      ),
      prefs.enabled
        ? R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "9px" } },
            R.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px" } },
              R.createElement("span", { style: { fontSize: "12px", color: subtleText, flexShrink: 0 } }, "朗读音色"),
              R.createElement(
                "select",
                {
                  value: selectedVoice ? selectedVoice.key : "",
                  onChange: function (e) { updatePrefs({ voiceKey: e.target.value }); },
                  style: {
                    flex: 1,
                    padding: "6px 8px",
                    borderRadius: "9px",
                    border: "1px solid " + borderCol,
                    backgroundColor: isNight ? "#2F3238" : "#FFFFFF",
                    color: cardText,
                    fontSize: "12px",
                    outline: "none",
                    minWidth: 0
                  }
                },
                voices.cloned.length > 0
                  ? R.createElement(
                      "optgroup",
                      { label: "用户克隆音色（" + voices.cloned.length + "）" },
                      voices.cloned.map(function (v) {
                        return R.createElement("option", { key: v.key, value: v.key }, v.label);
                      })
                    )
                  : null,
                R.createElement(
                  "optgroup",
                  { label: "网页内置音色（" + voices.builtin.length + "）" },
                  voices.builtin.map(function (v) {
                    return R.createElement("option", { key: v.key, value: v.key }, v.label);
                  })
                )
              )
            ),
            R.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
              R.createElement("span", { style: { fontSize: "12px", color: subtleText } }, "朗读语速"),
              R.createElement(
                "div",
                { style: { display: "flex", gap: "6px" } },
                SPEEDS.map(function (sp) {
                  var act = Math.abs(prefs.speed - sp) < 0.05;
                  return R.createElement(
                    "button",
                    {
                      key: sp,
                      type: "button",
                      onClick: function () { updatePrefs({ speed: sp }); },
                      style: {
                        padding: "4px 8px",
                        borderRadius: "8px",
                        fontSize: "11px",
                        fontWeight: 700,
                        cursor: "pointer",
                        border: act ? "1.5px solid #5E6756" : "1px solid " + borderCol,
                        backgroundColor: act ? "#5E6756" : btnBg,
                        color: act ? "#FFFCF7" : cardText
                      }
                    },
                    sp + "x"
                  );
                })
              )
            ),
            R.createElement(
              "label",
              { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: subtleText, cursor: "pointer" } },
              R.createElement("input", {
                type: "checkbox",
                checked: prefs.autoTurnPage,
                onChange: function (e) { updatePrefs({ autoTurnPage: e.target.checked }); }
              }),
              R.createElement("span", null, "本页读完自动翻下一页连播")
            ),
            R.createElement(
              "div",
              { style: { display: "flex", gap: "8px" } },
              !isActive
                ? R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: handleStart,
                      style: {
                        flex: 1,
                        padding: "8px 12px",
                        borderRadius: "10px",
                        border: "none",
                        backgroundColor: "#5E6756",
                        color: "#FFFCF7",
                        fontSize: "12px",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        cursor: "pointer"
                      }
                    },
                    svgPlay(R, 12),
                    R.createElement("span", null, "从当前页开始朗读")
                  )
                : R.createElement(
                    R.Fragment,
                    null,
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () {
                          if (ps.status === "paused") resumeReading();
                          else pauseReading();
                        },
                        style: {
                          flex: 1,
                          padding: "8px 12px",
                          borderRadius: "10px",
                          border: "1px solid " + borderCol,
                          backgroundColor: btnBg,
                          color: cardText,
                          fontSize: "12px",
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "5px",
                          cursor: "pointer"
                        }
                      },
                      ps.status === "paused" ? svgPlay(R, 12) : svgPause(R, 12),
                      R.createElement("span", null, ps.status === "paused" ? "继续朗读" : "暂停")
                    ),
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: stopReading,
                        style: {
                          padding: "8px 14px",
                          borderRadius: "10px",
                          border: "none",
                          backgroundColor: "#C85A44",
                          color: "#FFFFFF",
                          fontSize: "12px",
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          cursor: "pointer"
                        }
                      },
                      svgStop(R, 11),
                      R.createElement("span", null, "停止")
                    )
                  )
            ),
            ps.status === "error" && ps.errorMsg
              ? R.createElement("div", { style: { fontSize: "11px", color: "#B84434" } }, ps.errorMsg)
              : (isActive
                ? R.createElement("div", { style: { fontSize: "11px", color: subtleText } }, (ps.status === "loading" ? "正在合成音频：" : "正在朗读：") + "第 " + ps.pageNum + " 页 · 第 " + ps.segIndex + "/" + ps.segTotal + " 段")
                : null)
          )
        : null
    );
  }

  function ReaderTtsMiniBar(props) {
    var R = global.React;
    if (!R) return null;
    var isOpen = props ? props.isOpen !== false : true;

    var psState = R.useState(function () { return Object.assign({}, playState); });
    var ps = psState[0];
    var setPs = psState[1];

    R.useEffect(function () {
      var onState = function (ev) {
        setPs(ev && ev.detail ? ev.detail : Object.assign({}, playState));
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerTtsStateChanged", onState);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerTtsStateChanged", onState);
        }
        stopReading();
      };
    }, []);

    R.useEffect(function () {
      if (!isOpen) stopReading();
    }, [isOpen]);

    if (!isOpen || (ps.status !== "playing" && ps.status !== "loading" && ps.status !== "paused")) {
      return null;
    }

    var barNode = R.createElement(
      "div",
      {
        onClick: function (e) { e.stopPropagation(); },
        style: {
          position: "fixed",
          bottom: "18px",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 100220,
          backgroundColor: "rgba(44, 41, 37, 0.92)",
          color: "#F7F3EA",
          borderRadius: "999px",
          padding: "6px 12px",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          fontSize: "12px",
          boxShadow: "0 8px 24px rgba(18, 15, 11, 0.28)",
          maxWidth: "92vw"
        }
      },
      svgWave(R, 14),
      R.createElement(
        "span",
        { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "170px", fontWeight: 600 } },
        "第" + ps.pageNum + "页 · " + (ps.voiceLabel || "朗读") + " (" + ps.segIndex + "/" + ps.segTotal + ")"
      ),
      R.createElement(
        "button",
        {
          type: "button",
          onClick: function (e) {
            e.stopPropagation();
            if (ps.status === "paused") resumeReading();
            else pauseReading();
          },
          style: { border: "none", background: "rgba(255,255,255,0.16)", color: "#FFF", width: "26px", height: "26px", borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }
        },
        ps.status === "paused" ? svgPlay(R, 12) : svgPause(R, 12)
      ),
      R.createElement(
        "button",
        {
          type: "button",
          onClick: function (e) {
            e.stopPropagation();
            stopReading();
          },
          style: { border: "none", background: "rgba(200, 90, 68, 0.85)", color: "#FFF", width: "26px", height: "26px", borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }
        },
        svgStop(R, 10)
      )
    );

    var RDOM = global.ReactDOM;
    if (RDOM && typeof RDOM.createPortal === "function" && typeof document !== "undefined" && document.body) {
      return RDOM.createPortal(barNode, document.body);
    }
    return barNode;
  }

  global.ReaderTtsEngine = {
    version: VERSION,
    readPrefs: readPrefs,
    writePrefs: writePrefs,
    listAllAvailableVoices: listAllAvailableVoices,
    cleanLineForSpeech: cleanLineForSpeech,
    prepareSpeechSegments: prepareSpeechSegments,
    startReading: startReading,
    pauseReading: pauseReading,
    resumeReading: resumeReading,
    stopReading: stopReading,
    getPlayState: function () { return Object.assign({}, playState); },
    ReaderTtsSettingsSection: ReaderTtsSettingsSection,
    ReaderTtsMiniBar: ReaderTtsMiniBar
  };
})(typeof window !== "undefined" ? window : globalThis);

