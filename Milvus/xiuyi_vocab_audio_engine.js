/**
 * Milvus/xiuyi_vocab_audio_engine.js
 * 「绣衣词场」独立多轨发音、真·录音回放与前端发音准确度评测引擎
 * - 解决手机端 speechSynthesis 静默无声问题：优先走单一复用 <audio> 播放英/日/韩在线清晰词典语音（支持单词与例句、慢速 playbackRate、连读洗脑）
 * - 离线/异常无缝降级至已修复 iOS Safari 吞音 Bug 的 speechSynthesis
 * - 真·跟读工作台：MediaRecorder 录音 + WebAudio 实时声波电平 + 本地 Blob 即时回放（听自己 vs 听原声）
 * - 双轨前端准确度打分：支持 SpeechRecognition 时用 Levenshtein 编辑距离 + 逐词命中高亮；不支持的手机端自动走 RMS 声学清晰度与发声时长兜底
 * - 全程 0 Emoji
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XiuyiVocabAudioEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  // =========================================================================
  // 1. 在线词典 / 神经 TTS 音轨 URL 构造（支持英/日/韩单词与整句）
  // =========================================================================
  function cleanSpeechText(rawText) {
    var s = String(rawText || "")
      .replace(/[\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // 长句截断保护，避免超出 GET URL 长度导致移动端音频加载失败
    if (s.length > 150) {
      var cut = s.slice(0, 150);
      var p = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("。"), cut.lastIndexOf("?"), cut.lastIndexOf("!"), cut.lastIndexOf(" "));
      s = p > 40 ? cut.slice(0, p + 1).trim() : cut.trim();
    }
    return s;
  }

  function buildOnlineAudioUrl(rawText, lang) {
    var text = cleanSpeechText(rawText);
    if (!text) return "";
    var encoded = encodeURIComponent(text);
    if (lang === "ja") {
      return "https://dict.youdao.com/dictvoice?audio=" + encoded + "&le=jap";
    }
    if (lang === "ko") {
      return "https://dict.youdao.com/dictvoice?audio=" + encoded + "&le=ko";
    }
    // 英语默认美式真人/神经发音 (type=2)
    return "https://dict.youdao.com/dictvoice?audio=" + encoded + "&type=2";
  }

  // =========================================================================
  // 2. 单一复用 <audio> + iOS 安全降级 WebSpeech 播放器
  // =========================================================================
  var _singletonAudio = null;
  var _cachedVoices = [];
  var _activeLoopToken = 0;

  function getSingletonAudio() {
    if (typeof Audio === "undefined") return null;
    if (!_singletonAudio) {
      _singletonAudio = new Audio();
      _singletonAudio.preload = "auto";
      try {
        _singletonAudio.setAttribute("playsinline", "true");
        _singletonAudio.setAttribute("webkit-playsinline", "true");
      } catch (_) {}
    }
    return _singletonAudio;
  }

  function refreshVoices() {
    try {
      if (root.speechSynthesis && typeof root.speechSynthesis.getVoices === "function") {
        var v = root.speechSynthesis.getVoices();
        if (v && v.length) _cachedVoices = v;
      }
    } catch (_) {}
  }

  try {
    refreshVoices();
    if (root.speechSynthesis && "onvoiceschanged" in root.speechSynthesis) {
      root.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  } catch (_) {}

  function pickNativeVoice(lang) {
    refreshVoices();
    if (!_cachedVoices.length) return null;
    var prefix = lang === "ja" ? "ja" : lang === "ko" ? "ko" : "en";
    var matches = _cachedVoices.filter(function (v) {
      return v && v.lang && String(v.lang).toLowerCase().indexOf(prefix) === 0;
    });
    if (!matches.length) return null;
    var preferred = matches.find(function (v) {
      var n = String(v.name || "").toLowerCase();
      return n.indexOf("natural") >= 0 || n.indexOf("google") >= 0 || n.indexOf("kyoko") >= 0 || n.indexOf("samantha") >= 0 || n.indexOf("yuna") >= 0;
    });
    return preferred || matches[0];
  }

  function speakWebSpeechFallback(text, lang, rate, onDone, onFail) {
    try {
      var synth = root.speechSynthesis;
      if (!synth || typeof root.SpeechSynthesisUtterance !== "function") {
        if (typeof onFail === "function") onFail("当前设备暂不支持离线语音，请检查网络连接");
        return;
      }
      var doSpeak = function () {
        try {
          if (typeof synth.resume === "function") synth.resume();
          var utter = new root.SpeechSynthesisUtterance(text);
          utter.lang = lang === "ja" ? "ja-JP" : lang === "ko" ? "ko-KR" : "en-US";
          var voice = pickNativeVoice(lang);
          if (voice) utter.voice = voice;
          utter.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 1.0));
          utter.onend = function () {
            if (typeof onDone === "function") onDone();
          };
          utter.onerror = function () {
            if (typeof onFail === "function") onFail("系统语音播报失败，请检查网络或切换名士音色");
          };
          synth.speak(utter);
        } catch (_) {
          if (typeof onFail === "function") onFail("系统语音播报异常");
        }
      };

      // 修复 iOS Safari 吞音 Bug：仅在正在播报时 cancel，并延迟 40ms 再 speak
      if (synth.speaking || synth.pending) {
        synth.cancel();
        setTimeout(doSpeak, 40);
      } else {
        doSpeak();
      }
    } catch (_) {
      if (typeof onFail === "function") onFail("语音播报初始化失败");
    }
  }

  function stopSpeaking() {
    _activeLoopToken++;
    try {
      if (_singletonAudio) {
        _singletonAudio.pause();
        _singletonAudio.onended = null;
        _singletonAudio.onerror = null;
      }
    } catch (_) {}
    try {
      if (root.speechSynthesis && (root.speechSynthesis.speaking || root.speechSynthesis.pending)) {
        root.speechSynthesis.cancel();
      }
    } catch (_) {}
  }

  // 主发音入口：优先在线 <audio>（手机端 100% 响声），失败/超时自动无缝降级 WebSpeech
  function speak(rawText, lang, rate, opts) {
    var options = opts || {};
    var text = cleanSpeechText(rawText);
    if (!text) return;
    var spd = Math.max(0.55, Math.min(1.5, Number(rate) || 1.0));
    var url = buildOnlineAudioUrl(text, lang);
    var audio = getSingletonAudio();

    if (!audio || !url) {
      speakWebSpeechFallback(text, lang, spd, options.onEnd, options.onError);
      return;
    }

    var settled = false;
    var fallbackTimer = null;

    var triggerFallback = function () {
      if (settled) return;
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      speakWebSpeechFallback(text, lang, spd, options.onEnd, options.onError);
    };

    try {
      audio.pause();
      audio.onended = function () {
        if (settled) return;
        settled = true;
        if (fallbackTimer) clearTimeout(fallbackTimer);
        if (typeof options.onEnd === "function") options.onEnd();
      };
      audio.onplaying = function () {
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        try {
          audio.playbackRate = spd;
        } catch (_) {}
      };
      audio.onerror = triggerFallback;
      audio.src = url;
      try {
        audio.playbackRate = spd;
      } catch (_) {}

      fallbackTimer = setTimeout(triggerFallback, 3500);
      var playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {
          triggerFallback();
        });
      }
    } catch (_) {
      triggerFallback();
    }
  }

  // 连读洗脑 N 遍（依次播完再播下一遍，绝不重叠打架）
  function speakLoop(rawText, lang, times, rate, onError) {
    var count = Math.max(1, Math.min(5, Number(times) || 3));
    stopSpeaking();
    var token = ++_activeLoopToken;
    var step = 0;

    var next = function () {
      if (token !== _activeLoopToken || step >= count) return;
      step++;
      speak(rawText, lang, rate || 0.92, {
        onEnd: function () {
          if (token !== _activeLoopToken) return;
          if (step < count) {
            setTimeout(next, 260);
          }
        },
        onError: onError
      });
    };
    next();
  }

  // =========================================================================
  // 3. 前端发音准确度双轨评分器（Levenshtein 相似度 + 逐词高亮 + 声学兜底）
  // =========================================================================
  function normalizeCompareText(str, lang) {
    var s = String(str || "")
      .toLowerCase()
      .replace(/[.,!?;:'"“”‘’()\[\]{}—\-–。，、！？；：「」『』（）·\u3000]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (lang === "ja" || lang === "ko") {
      s = s.replace(/\s+/g, "");
    }
    return s;
  }

  function levenshteinDistance(a, b) {
    var m = a.length;
    var n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    var dp = [];
    for (var i = 0; i <= m; i++) {
      dp[i] = [i];
    }
    for (var j = 0; j <= n; j++) {
      dp[0][j] = j;
    }
    for (var r = 1; r <= m; r++) {
      for (var c = 1; c <= n; c++) {
        var cost = a[r - 1] === b[c - 1] ? 0 : 1;
        dp[r][c] = Math.min(dp[r - 1][c] + 1, dp[r][c - 1] + 1, dp[r - 1][c - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function evaluatePronunciation(targetText, recognizedText, lang, acousticStats) {
    var targetClean = normalizeCompareText(targetText, lang);
    var recClean = normalizeCompareText(recognizedText, lang);

    // A 轨：存在语音识别文本时，计算精确文本相似度 + 逐词/逐字对比
    if (recClean && targetClean) {
      var dist = levenshteinDistance(targetClean, recClean);
      var maxLen = Math.max(targetClean.length, recClean.length, 1);
      var rawSim = Math.max(0, 1 - dist / maxLen);

      var tokenResults = [];
      if (lang === "en") {
        var targetWords = targetClean.split(" ").filter(Boolean);
        var recWords = recClean.split(" ").filter(Boolean);
        var recSet = {};
        recWords.forEach(function (w) {
          recSet[w] = true;
        });
        var matchedCount = 0;
        targetWords.forEach(function (tw) {
          var hit = !!recSet[tw];
          if (!hit && tw.length >= 4) {
            // 允许单字母轻微识别误差（如复数/时态）
            hit = recWords.some(function (rw) {
              return levenshteinDistance(tw, rw) <= 1;
            });
          }
          if (hit) matchedCount++;
          tokenResults.push({ text: tw, ok: hit });
        });
        var wordRatio = targetWords.length ? matchedCount / targetWords.length : rawSim;
        rawSim = rawSim * 0.45 + wordRatio * 0.55;
      } else {
        for (var i = 0; i < targetClean.length; i++) {
          var ch = targetClean[i];
          tokenResults.push({ text: ch, ok: recClean.indexOf(ch) >= 0 });
        }
      }

      var score = Math.max(15, Math.min(100, Math.round(rawSim * 100)));
      var grade = score >= 88 ? "发音地道" : score >= 68 ? "清晰可读" : "建议对照原声再读";
      return {
        mode: "asr",
        score: score,
        grade: grade,
        recognizedText: String(recognizedText || "").trim(),
        tokens: tokenResults,
        tip: score >= 88 ? "咬字与节奏都很稳，点击「听自己」回味一下吧！" : "可交替点击「听自己」与「听原声」，留意红色标出部分的重音。"
      };
    }

    // B 轨：手机浏览器不支持 SpeechRecognition 时的声学能量兜底评测
    var stats = acousticStats || {};
    var durSec = Number(stats.durationSec) || 0;
    var peakRms = Number(stats.peakRms) || 0;
    var activeRatio = Number(stats.activeRatio) || 0;

    if (durSec < 0.25 || peakRms < 0.015) {
      return {
        mode: "acoustic",
        score: 0,
        grade: "未检测到清晰人声",
        recognizedText: "",
        tokens: [],
        tip: "声音偏小或时间过短，请靠近麦克风大声跟读。"
      };
    }

    // 声学清晰度评估（人声饱满度 + 有效发声占比）
    var loudnessScore = Math.min(1, peakRms / 0.12);
    var flowScore = Math.min(1, activeRatio / 0.35);
    var acScore = Math.max(60, Math.min(95, Math.round(60 + loudnessScore * 20 + flowScore * 15)));
    return {
      mode: "acoustic",
      score: acScore,
      grade: "已录得清晰人声 (" + durSec.toFixed(1) + "s)",
      recognizedText: "",
      tokens: [],
      tip: "当前浏览器未开放离线转写，已为你录下本人声音——点击「听自己」与「听原声」直接耳听对比！"
    };
  }

  // =========================================================================
  // 4. 真·跟读录音与实时声波控制器（MediaRecorder + AnalyserNode + 并行非阻塞 ASR）
  // =========================================================================
  function pickSupportedMimeType() {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    var candidates = [
      "audio/mp4",
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/ogg"
    ];
    for (var i = 0; i < candidates.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
      } catch (_) {}
    }
    return "";
  }

  var _activeRec = null;

  function stopShadowingSession() {
    if (_activeRec && typeof _activeRec.stop === "function") {
      _activeRec.stop();
    }
  }

  function startShadowingSession(opts) {
    var options = opts || {};
    var targetText = cleanSpeechText(options.targetText || "");
    var lang = options.lang || "en";
    var maxMs = Math.max(2000, Math.min(12000, Number(options.maxMs) || 8000));
    var onLevel = typeof options.onLevel === "function" ? options.onLevel : null;
    var onComplete = typeof options.onComplete === "function" ? options.onComplete : null;
    var onError = typeof options.onError === "function" ? options.onError : null;

    stopShadowingSession();
    stopSpeaking();

    if (!root.navigator || !root.navigator.mediaDevices || typeof root.navigator.mediaDevices.getUserMedia !== "function") {
      if (onError) onError("当前环境不支持麦克风录音（需在 HTTPS 或本地环境下使用）");
      return;
    }

    var stopped = false;
    var stream = null;
    var recorder = null;
    var audioCtx = null;
    var rafId = null;
    var autoStopTimer = null;
    var sr = null;
    var recognizedTranscript = "";
    var chunks = [];
    var startedAt = Date.now();
    var peakRms = 0;
    var totalSamples = 0;
    var activeSamples = 0;

    var cleanupHardware = function () {
      if (autoStopTimer) {
        clearTimeout(autoStopTimer);
        autoStopTimer = null;
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (sr) {
        try {
          sr.stop();
        } catch (_) {}
        sr = null;
      }
      if (stream) {
        try {
          stream.getTracks().forEach(function (t) {
            t.stop();
          });
        } catch (_) {}
        stream = null;
      }
      if (audioCtx) {
        try {
          audioCtx.close();
        } catch (_) {}
        audioCtx = null;
      }
    };

    var stopNow = function () {
      if (stopped) return;
      stopped = true;
      if (autoStopTimer) {
        clearTimeout(autoStopTimer);
        autoStopTimer = null;
      }
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch (_) {
          cleanupHardware();
        }
      } else {
        cleanupHardware();
      }
    };

    _activeRec = { stop: stopNow };

    root.navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then(function (mediaStream) {
        if (stopped) {
          mediaStream.getTracks().forEach(function (t) {
            t.stop();
          });
          return;
        }
        stream = mediaStream;
        startedAt = Date.now();

        // 1. 实时声波分析（WebAudio AnalyserNode）
        try {
          var AC = root.AudioContext || root.webkitAudioContext;
          if (AC) {
            audioCtx = new AC();
            var srcNode = audioCtx.createMediaStreamSource(stream);
            var analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            srcNode.connect(analyser);
            var buf = new Uint8Array(analyser.fftSize);
            var sampleLoop = function () {
              if (stopped) return;
              analyser.getByteTimeDomainData(buf);
              var sumSq = 0;
              for (var i = 0; i < buf.length; i++) {
                var v = (buf[i] - 128) / 128;
                sumSq += v * v;
              }
              var rms = Math.sqrt(sumSq / buf.length);
              if (rms > peakRms) peakRms = rms;
              totalSamples++;
              if (rms > 0.025) activeSamples++;
              if (onLevel) onLevel(Math.min(1, rms * 4.5));
              rafId = requestAnimationFrame(sampleLoop);
            };
            rafId = requestAnimationFrame(sampleLoop);
          }
        } catch (_) {}

        // 2. 并行非阻塞语音识别（若浏览器支持且不抢占麦克风）
        try {
          var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
          if (SR) {
            sr = new SR();
            sr.lang = lang === "ja" ? "ja-JP" : lang === "ko" ? "ko-KR" : "en-US";
            sr.interimResults = true;
            sr.maxAlternatives = 1;
            sr.onresult = function (e) {
              var acc = "";
              for (var i = 0; i < e.results.length; i++) {
                if (e.results[i][0] && e.results[i][0].transcript) {
                  acc += " " + e.results[i][0].transcript;
                }
              }
              if (acc.trim()) recognizedTranscript = acc.trim();
            };
            sr.onerror = function () {
              // 静默降级为声学兜底，绝不中断 MediaRecorder 录音
            };
            sr.start();
          }
        } catch (_) {}

        // 3. 启动 MediaRecorder 录制本人声音
        try {
          var mime = pickSupportedMimeType();
          recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
          recorder.ondataavailable = function (ev) {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onstop = function () {
            var durSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
            var activeRatio = totalSamples > 0 ? activeSamples / totalSamples : 0;
            cleanupHardware();
            _activeRec = null;

            var blob = chunks.length ? new Blob(chunks, { type: mime || "audio/webm" }) : null;
            var audioUrl = blob && typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(blob) : "";
            // 留 180ms 给并行 ASR 最后一帧结果落袋
            setTimeout(function () {
              var evalResult = evaluatePronunciation(targetText, recognizedTranscript, lang, {
                durationSec: durSec,
                peakRms: peakRms,
                activeRatio: activeRatio
              });
              if (onComplete) {
                onComplete({
                  audioUrl: audioUrl,
                  durationSec: durSec,
                  evaluation: evalResult
                });
              }
            }, 180);
          };
          recorder.start();
          autoStopTimer = setTimeout(stopNow, maxMs);
        } catch (err) {
          cleanupHardware();
          _activeRec = null;
          if (onError) onError("启动录音失败：" + ((err && err.message) || "浏览器不支持 MediaRecorder"));
        }
      })
      .catch(function () {
        cleanupHardware();
        _activeRec = null;
        if (onError) onError("麦克风权限未开启，请在浏览器设置中允许麦克风访问");
      });
  }

  // 回放用户自己的录音（复用单一 <audio> 满足 iOS 策略）
  function playBlobUrl(blobUrl, onEnd) {
    if (!blobUrl) return;
    stopSpeaking();
    var audio = getSingletonAudio();
    if (!audio) return;
    try {
      audio.onended = function () {
        if (typeof onEnd === "function") onEnd();
      };
      audio.onerror = function () {
        if (typeof onEnd === "function") onEnd();
      };
      audio.src = blobUrl;
      audio.playbackRate = 1.0;
      var p = audio.play();
      if (p && typeof p.catch === "function") p.catch(function () {});
    } catch (_) {}
  }

  return {
    VERSION: "1.0.0",
    cleanSpeechText: cleanSpeechText,
    buildOnlineAudioUrl: buildOnlineAudioUrl,
    speak: speak,
    speakLoop: speakLoop,
    stopSpeaking: stopSpeaking,
    evaluatePronunciation: evaluatePronunciation,
    startShadowingSession: startShadowingSession,
    stopShadowingSession: stopShadowingSession,
    playBlobUrl: playBlobUrl
  };
});

