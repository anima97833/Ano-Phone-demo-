(function (global) {
  "use strict";

  var SKIP_MSG_TYPES = {
    system: true,
    divider: true,
    time: true,
    image: true,
    sticker: true,
    emoji: true,
    transfer: true,
    redpacket: true,
    voice_card: true,
    call_record: true,
    location: true,
    share_card: true,
    forward_card: true
  };

  function stripOuterParens(text) {
    var s = String(text || "").trim();
    if ((s.charAt(0) === "（" && s.charAt(s.length - 1) === "）") ||
        (s.charAt(0) === "(" && s.charAt(s.length - 1) === ")")) {
      return s.slice(1, -1).trim();
    }
    return s;
  }

  function detectEmotionHint(text) {
    var s = String(text || "");
    var vse = global.SanqianVoiceSpriteEngine;
    var groups = (vse && Array.isArray(vse.EMOTION_GROUPS)) ? vse.EMOTION_GROUPS : [];
    var best = "";
    for (var i = 0; i < groups.length; i++) {
      var group = groups[i];
      for (var j = 0; j < group.length; j++) {
        var kw = group[j];
        if (kw && s.indexOf(kw) !== -1 && kw.length > best.length) {
          best = kw;
        }
      }
    }
    return best;
  }

  function splitMixedNarrationAndDialogue(rawText) {
    var text = String(rawText || "").trim();
    if (!text) return [];
    // 清理常见表情包/系统控制标签，避免出现在台词框中
    text = text
      .replace(/\[发表情\s*[:：][^\]]+\]/g, "")
      .replace(/\[表情\s*[:：][^\]]+\]/g, "")
      .trim();
    if (!text) return [];

    var segments = [];
    var re = /（([^）]{2,220})）|\(([^)]{2,220})\)/g;
    var lastIndex = 0;
    var match;
    while ((match = re.exec(text)) !== null) {
      var before = text.slice(lastIndex, match.index).trim();
      if (before) {
        segments.push({ kind: "dialogue", text: before });
      }
      var inner = (match[1] || match[2] || "").trim();
      if (inner) {
        segments.push({ kind: "narration", text: inner });
      }
      lastIndex = re.lastIndex;
    }
    var tail = text.slice(lastIndex).trim();
    if (tail) {
      segments.push({ kind: "dialogue", text: tail });
    }
    if (segments.length === 0) {
      segments.push({ kind: "dialogue", text: text });
    }
    return segments;
  }

  function isStoryMessage(msg) {
    if (!msg || typeof msg !== "object") return false;
    if (msg.recalled || msg.tap || msg.isSystem) return false;
    if (msg.type && SKIP_MSG_TYPES[msg.type]) return false;
    var t = typeof msg.text === "string" ? msg.text.trim() : "";
    if (!t) return false;
    // 跳过纯标签消息（例如仅包含 [发表情: xxx]）
    var stripped = t.replace(/\[[^\]]+\]/g, "").trim();
    if (!stripped) return false;
    return true;
  }

  function compileChatMessagesToVnScript(messages, opts) {
    var list = Array.isArray(messages) ? messages : [];
    var charName = (opts && opts.charName) || "对方";
    var userName = (opts && opts.userName) || "我";
    var windowLimit = (opts && opts.windowLimit > 0) ? opts.windowLimit : 60;

    var valid = list.filter(isStoryMessage);
    var hasEarlier = valid.length > windowLimit;
    var slice = hasEarlier ? valid.slice(valid.length - windowLimit) : valid;

    var lines = [];
    var pendingEmotion = "";
    var seq = 0;

    for (var i = 0; i < slice.length; i++) {
      var msg = slice[i];
      var msgId = msg.id !== undefined ? msg.id : ("m_" + i);
      var msgTime = msg.time || "";
      var thought = msg.thought || msg.innerThought || "";

      if (msg.type === "narration") {
        var narText = stripOuterParens(msg.text);
        if (!narText) continue;
        var emo = detectEmotionHint(narText);
        if (emo) pendingEmotion = emo;
        lines.push({
          id: "ln_" + msgId + "_" + (seq++),
          msgId: msgId,
          type: "narration",
          name: "",
          isMain: false,
          isUser: false,
          text: narText,
          emotion: emo,
          thought: "",
          time: msgTime
        });
        continue;
      }

      var parts = splitMixedNarrationAndDialogue(msg.text);
      var isMe = Boolean(msg.isMe);
      for (var p = 0; p < parts.length; p++) {
        var part = parts[p];
        if (part.kind === "narration") {
          var pEmo = detectEmotionHint(part.text);
          if (!isMe && pEmo) pendingEmotion = pEmo;
          lines.push({
            id: "ln_" + msgId + "_" + (seq++),
            msgId: msgId,
            type: "narration",
            name: "",
            isMain: false,
            isUser: false,
            text: part.text,
            emotion: pEmo,
            thought: "",
            time: msgTime
          });
        } else {
          if (isMe) {
            lines.push({
              id: "ln_" + msgId + "_" + (seq++),
              msgId: msgId,
              type: "dialogue",
              name: userName,
              isMain: false,
              isUser: true,
              text: part.text,
              emotion: "",
              thought: "",
              time: msgTime
            });
          } else {
            var lineEmo = pendingEmotion || detectEmotionHint(part.text);
            pendingEmotion = "";
            lines.push({
              id: "ln_" + msgId + "_" + (seq++),
              msgId: msgId,
              type: "dialogue",
              name: charName,
              isMain: true,
              isUser: false,
              text: part.text,
              emotion: lineEmo,
              thought: p === parts.length - 1 ? thought : "",
              time: msgTime
            });
          }
        }
      }
    }

    // 智能起播位置：默认定位到最近一轮交互的开端（最多回溯 8 句），让用户一进入就看到完整的一来一回
    var initialIndex = 0;
    if (lines.length > 0) {
      var lastUserIdx = -1;
      for (var k = lines.length - 1; k >= 0; k--) {
        if (lines[k].isUser) {
          lastUserIdx = k;
          break;
        }
      }
      if (lastUserIdx >= 0) {
        // 如果用户发言紧前面有一句用户括号旁白（同 msgId），一起包含
        var startIdx = lastUserIdx;
        if (startIdx > 0 && lines[startIdx - 1].msgId === lines[lastUserIdx].msgId) {
          startIdx = startIdx - 1;
        }
        initialIndex = startIdx;
      } else {
        initialIndex = Math.max(0, lines.length - Math.min(6, lines.length));
      }
    }

    return {
      lines: lines,
      initialIndex: initialIndex,
      hasEarlier: hasEarlier,
      totalValidMsgs: valid.length
    };
  }

  // ==================== 手绘极简 SVG 图标（0 Emoji） ====================
  function renderTheaterMaskSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 15,
        height: size || 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      React.createElement("path", { d: "M4 6.5C4 5.1 5.1 4 6.5 4h11C18.9 4 20 5.1 20 6.5v11c0 1.4-1.1 2.5-2.5 2.5h-11C5.1 20 4 18.9 4 17.5v-11z" }),
      React.createElement("path", { d: "M4 14.5h16" }),
      React.createElement("path", { d: "M8 17.2h8" }),
      React.createElement("circle", { cx: "12", cy: "9.5", r: "2.2" })
    );
  }

  // ==================== 1. 私聊设置内入口组件（紧跟线下剧情模式下方） ====================
  function OfflineGalgamePreferenceBlock(props) {
    var React = global.React;
    if (!React) return null;

    var settings = props.settings || {};
    var onChange = props.onChange;
    var onEnterTheater = props.onEnterTheater;
    var enabled = Boolean(settings.offlineGalgameEnabled);

    return React.createElement(
      "div",
      {
        style: {
          margin: "8px 0 14px 0",
          padding: "12px 13px",
          borderRadius: "14px",
          border: "1px solid #DFCCA8",
          background: "linear-gradient(135deg, #FBF8F0 0%, #F4ECE0 100%)",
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
            { style: { fontSize: "13px", fontWeight: "bold", color: "#6E5232", display: "flex", alignItems: "center", gap: "5px" } },
            renderTheaterMaskSvg(React, 14, "#A07842"),
            React.createElement("span", null, "Galgame 剧场演绎模式")
          ),
          React.createElement(
            "div",
            { style: { fontSize: "11px", color: "#8C7A62", marginTop: "2px" } },
            "将线下旁白与对话以视觉小说舞台演绎，开启后顶栏常驻快捷入口"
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
                onChange(Object.assign({}, settings, { offlineGalgameEnabled: !enabled }));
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
          onClick: function () {
            if (onEnterTheater) onEnterTheater();
          },
          style: {
            width: "100%",
            padding: "9px 12px",
            borderRadius: "10px",
            border: "1px solid #CFA868",
            background: "linear-gradient(135deg, #D5AA66 0%, #B88640 100%)",
            color: "#FFFDF8",
            fontSize: "12px",
            fontWeight: "bold",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            boxShadow: "0 2px 8px rgba(168, 122, 54, 0.24)"
          }
        },
        renderTheaterMaskSvg(React, 14, "#FFFDF8"),
        React.createElement("span", null, "立即进入 Galgame 剧场舞台")
      )
    );
  }

  // ==================== 2. 私聊顶栏快捷入口芯片 ====================
  function OfflineGalgameHeaderChip(props) {
    var React = global.React;
    if (!React) return null;
    return React.createElement(
      "button",
      {
        type: "button",
        title: "进入线下 Galgame 剧场模式",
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
          border: "1px solid rgba(196, 156, 92, 0.65)",
          background: "linear-gradient(135deg, rgba(251, 245, 232, 0.92), rgba(242, 232, 212, 0.92))",
          color: "#7C5A2B",
          fontSize: "11px",
          fontWeight: "bold",
          cursor: "pointer",
          flexShrink: 0,
          boxShadow: "0 1px 4px rgba(124, 90, 43, 0.14)"
        }
      },
      renderTheaterMaskSvg(React, 12, "#9B7238"),
      React.createElement("span", null, "剧场")
    );
  }

  // ==================== 3. 线下 Galgame 全屏剧场舞台 ====================
  function OfflineGalgameTheater(props) {
    var React = global.React;
    if (!React) return null;

    var chatData = props.chatData || {};
    var messages = Array.isArray(props.messages) ? props.messages : [];
    var settings = props.settings || {};
    var myPersona = props.myPersona || null;
    var isGenerating = Boolean(props.isGenerating);
    var onSendAndReply = props.onSendAndReply;
    var onContinueReply = props.onContinueReply;
    var onClose = props.onClose;
    var chatBgUrl = props.chatBgUrl || "";

    var charName = chatData.name || "对方";
    var userName = (chatData.profile && chatData.profile.userNickname) || (myPersona && myPersona.name) || "我";

    var winLimitState = React.useState(60);
    var windowLimit = winLimitState[0];
    var setWindowLimit = winLimitState[1];

    var compiled = React.useMemo(function () {
      return compileChatMessagesToVnScript(messages, {
        charName: charName,
        userName: userName,
        windowLimit: windowLimit
      });
    }, [messages, charName, userName, windowLimit]);

    var scriptData = compiled.lines;

    var idxState = React.useState(function () { return compiled.initialIndex; });
    var currentLineIndex = idxState[0];
    var setCurrentLineIndex = idxState[1];

    var prevLenRef = React.useRef(scriptData.length);
    var prevLastIdRef = React.useRef(scriptData.length > 0 ? scriptData[scriptData.length - 1].id : "");

    // 当私聊收到新消息（用户刚发或 AI 刚回）时，无缝自动推进到新增的第一句
    React.useEffect(function () {
      var prevLen = prevLenRef.current;
      var curLen = scriptData.length;
      var curLastId = curLen > 0 ? scriptData[curLen - 1].id : "";
      if (curLen > prevLen && curLastId !== prevLastIdRef.current) {
        if (currentLineIndex >= prevLen - 2 || prevLen === 0) {
          setCurrentLineIndex(Math.min(prevLen, curLen - 1));
        }
      } else if (curLen > 0 && currentLineIndex >= curLen) {
        setCurrentLineIndex(curLen - 1);
      }
      prevLenRef.current = curLen;
      prevLastIdRef.current = curLastId;
    }, [scriptData.length, scriptData[scriptData.length - 1] && scriptData[scriptData.length - 1].id]);

    var typedState = React.useState("");
    var displayedText = typedState[0];
    var setDisplayedText = typedState[1];

    var typingState = React.useState(false);
    var isTyping = typingState[0];
    var setIsTyping = typingState[1];

    var autoState = React.useState(false);
    var isAutoPlay = autoState[0];
    var setIsAutoPlay = autoState[1];

    var actionState = React.useState("");
    var userActionText = actionState[0];
    var setUserActionText = actionState[1];

    var menuOpenState = React.useState(false);
    var showMenuModal = menuOpenState[0];
    var setShowMenuModal = menuOpenState[1];

    var menuViewState = React.useState("main"); // "main" | "scene"
    var menuView = menuViewState[0];
    var setMenuView = menuViewState[1];

    var logOpenState = React.useState(false);
    var showLogModal = logOpenState[0];
    var setShowLogModal = logOpenState[1];

    var thoughtOpenState = React.useState(false);
    var showThought = thoughtOpenState[0];
    var setShowThought = thoughtOpenState[1];

    var sceneState = React.useState({
      mainSprites: [],
      activeMainId: null,
      enableOtherSprites: false,
      otherSprites: [],
      activeOtherId: null,
      backgrounds: [],
      activeBgId: null
    });
    var sceneConfig = sceneState[0];
    var setSceneConfig = sceneState[1];

    var camState = React.useState(function () {
      return (global.SanqianVnStageUIEngine && global.SanqianVnStageUIEngine.loadSpriteCamera)
        ? global.SanqianVnStageUIEngine.loadSpriteCamera(chatData.id)
        : { scale: 1, offsetY: 0 };
    });
    var spriteCamera = camState[0];
    var setSpriteCamera = camState[1];

    var voiceModeState = React.useState(function () {
      return (global.SanqianVoiceSpriteEngine && global.SanqianVoiceSpriteEngine.loadVoiceMode)
        ? global.SanqianVoiceSpriteEngine.loadVoiceMode(chatData.id)
        : "off";
    });
    var voiceMode = voiceModeState[0];
    var setVoiceMode = voiceModeState[1];

    var voicePlayingState = React.useState(false);
    var isVoicePlaying = voicePlayingState[0];
    var setIsVoicePlaying = voicePlayingState[1];

    var typingTimerRef = React.useRef(null);
    var autoTimerRef = React.useRef(null);
    var voiceSeqRef = React.useRef(0);

    // 共享读取三千宇宙同一角色的布景与立绘库 vn_scene_${chatData.id}
    React.useEffect(function () {
      if (!chatData.id || typeof global.openDB !== "function") return;
      var cancelled = false;
      global.openDB().then(function (db) {
        var tx = db.transaction("user_settings", "readonly");
        var req = tx.objectStore("user_settings").get("vn_scene_" + chatData.id);
        req.onsuccess = function () {
          if (!cancelled && req.result && req.result.value) {
            setSceneConfig(req.result.value);
          }
        };
      }).catch(function () {});
      return function () { cancelled = true; };
    }, [chatData.id]);

    var saveSceneConfig = function (nextConfig) {
      setSceneConfig(nextConfig);
      if (!chatData.id || typeof global.openDB !== "function") return;
      global.openDB().then(function (db) {
        var tx = db.transaction("user_settings", "readwrite");
        tx.objectStore("user_settings").put({ key: "vn_scene_" + chatData.id, value: nextConfig });
      }).catch(function () {});
    };

    var handleUploadAsset = function (e, kind) {
      var file = e && e.target && e.target.files && e.target.files[0];
      if (!file) return;
      var label = typeof global.prompt === "function"
        ? global.prompt("请为该" + (kind === "bg" ? "背景" : "立绘") + "命名（如：微笑、冷笑、庭院）：", "")
        : (kind === "bg" ? "背景" : "常态");
      if (!label || !label.trim()) {
        e.target.value = "";
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          var MAX_DIM = 1200;
          var w = img.width;
          var h = img.height;
          if (w > h && w > MAX_DIM) { h = Math.round(h * MAX_DIM / w); w = MAX_DIM; }
          else if (h > MAX_DIM) { w = Math.round(w * MAX_DIM / h); h = MAX_DIM; }
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          var item = { id: Date.now(), name: label.trim(), url: canvas.toDataURL("image/webp", 0.82) };
          var next = Object.assign({}, sceneConfig);
          if (kind === "main") {
            next.mainSprites = [item].concat(sceneConfig.mainSprites || []);
            next.activeMainId = item.id;
          } else {
            next.backgrounds = [item].concat(sceneConfig.backgrounds || []);
            next.activeBgId = item.id;
          }
          saveSceneConfig(next);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    };

    var currentLine = scriptData[currentLineIndex] || null;
    var displayName = currentLine ? (currentLine.name || "") : "";

    // 优雅背景兜底：已选剧场背景 -> 私聊壁纸 -> 线下模式默认古风背景
    var activeBg = (sceneConfig.backgrounds || []).find(function (b) { return b && b.id === sceneConfig.activeBgId; });
    var bgUrl = (activeBg && activeBg.url) ||
      ((sceneConfig.backgrounds || [])[0] && sceneConfig.backgrounds[0].url) ||
      chatBgUrl ||
      "graph/线下模式布景.jfif";

    var spriteInfo = (global.SanqianVoiceSpriteEngine && global.SanqianVoiceSpriteEngine.resolveStageSprite)
      ? global.SanqianVoiceSpriteEngine.resolveStageSprite({
          currentLine: currentLine,
          scriptData: scriptData,
          currentLineIndex: currentLineIndex,
          sceneConfig: sceneConfig,
          charName: charName,
          theirIdentity: ""
        })
      : {
          url: (sceneConfig.mainSprites && sceneConfig.mainSprites[0] && sceneConfig.mainSprites[0].url) || "",
          isMainSpeaking: Boolean(currentLine && currentLine.isMain),
          isDimmed: Boolean(currentLine && currentLine.isUser)
        };

    // 打字机逐字显示
    React.useEffect(function () {
      setShowThought(false);
      if (!currentLine) {
        setDisplayedText("当前暂无线下剧情记录，在下方输入一句开场白即可开始演绎。");
        setIsTyping(false);
        return;
      }
      var full = currentLine.text || "";
      setDisplayedText("");
      setIsTyping(true);
      var pos = 0;
      if (typingTimerRef.current) clearInterval(typingTimerRef.current);
      typingTimerRef.current = setInterval(function () {
        if (pos < full.length) {
          pos++;
          setDisplayedText(full.slice(0, pos));
        } else {
          clearInterval(typingTimerRef.current);
          setIsTyping(false);
        }
      }, 36);
      return function () { clearInterval(typingTimerRef.current); };
    }, [currentLineIndex, currentLine && currentLine.id]);

    // 语音演出联动（仅主角开口朗读）
    React.useEffect(function () {
      var vse = global.SanqianVoiceSpriteEngine;
      if (!vse) return;
      var seq = ++voiceSeqRef.current;
      vse.stopStageVoice();
      setIsVoicePlaying(false);
      if (voiceMode !== "auto" || !currentLine || !spriteInfo.isMainSpeaking || !vse.hasCharacterVoice(chatData.id)) {
        return;
      }
      vse.playLineVoice({
        text: currentLine.text,
        chatId: chatData.id,
        msgKey: "offline_gal_" + chatData.id + "_" + (currentLine.id || currentLineIndex),
        onStart: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(true); },
        onEnd: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); },
        onError: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); }
      });
      vse.prefetchNextMainLine({
        scriptData: scriptData,
        currentLineIndex: currentLineIndex,
        chatId: chatData.id,
        charName: charName,
        theirIdentity: ""
      });
      return function () {
        voiceSeqRef.current += 1;
        vse.stopStageVoice();
        setIsVoicePlaying(false);
      };
    }, [currentLineIndex, currentLine && currentLine.id, voiceMode, chatData.id]);

    // 自动播放（等待语音念完后再切句）
    React.useEffect(function () {
      if (isAutoPlay && !isTyping && !isVoicePlaying && currentLineIndex < scriptData.length - 1) {
        var delay = (voiceMode === "auto" && spriteInfo.isMainSpeaking) ? 800 : 1450;
        autoTimerRef.current = setTimeout(function () {
          setCurrentLineIndex(function (prev) { return Math.min(prev + 1, scriptData.length - 1); });
        }, delay);
      }
      return function () { clearTimeout(autoTimerRef.current); };
    }, [isAutoPlay, isTyping, isVoicePlaying, currentLineIndex, scriptData.length]);

    // 退出时停止语音
    React.useEffect(function () {
      return function () {
        if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.stopStageVoice();
      };
    }, []);

    var handleNextLine = function () {
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      if (isTyping && currentLine) {
        clearInterval(typingTimerRef.current);
        setDisplayedText(currentLine.text || "");
        setIsTyping(false);
        return;
      }
      if (currentLineIndex < scriptData.length - 1) {
        setCurrentLineIndex(function (prev) { return prev + 1; });
      }
    };

    var handlePrevLine = function () {
      setIsAutoPlay(false);
      if (currentLineIndex > 0) {
        setCurrentLineIndex(function (prev) { return prev - 1; });
      }
    };

    var handleReplayVoice = function () {
      var vse = global.SanqianVoiceSpriteEngine;
      if (!vse || !currentLine || !spriteInfo.isMainSpeaking) return;
      if (isVoicePlaying) {
        voiceSeqRef.current += 1;
        vse.stopStageVoice();
        setIsVoicePlaying(false);
        return;
      }
      vse.primeAudio();
      var seq = ++voiceSeqRef.current;
      vse.playLineVoice({
        text: currentLine.text,
        chatId: chatData.id,
        msgKey: "offline_gal_" + chatData.id + "_" + (currentLine.id || currentLineIndex),
        onStart: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(true); },
        onEnd: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); },
        onError: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); }
      });
    };

    var handleSendAction = function () {
      var text = userActionText.trim();
      if (!text || isGenerating) return;
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      setUserActionText("");
      if (onSendAndReply) onSendAndReply(text);
    };

    var handleContinue = function () {
      if (isGenerating) return;
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      if (onContinueReply) onContinueReply();
    };

    var handleCloseTheater = function () {
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.stopStageVoice();
      if (onClose) onClose();
    };

    var atEnd = scriptData.length === 0 || (!isTyping && currentLineIndex >= scriptData.length - 1);
    var canPlayVoice = Boolean(
      spriteInfo.isMainSpeaking &&
      voiceMode !== "off" &&
      global.SanqianVoiceSpriteEngine &&
      global.SanqianVoiceSpriteEngine.hasCharacterVoice(chatData.id)
    );

    return React.createElement(
      "div",
      {
        className: "vn-overlay open",
        onClick: handleNextLine,
        style: { position: "fixed", inset: 0, zIndex: 9998, overflow: "hidden", backgroundColor: "#14161A" }
      },
      // 背景层
      React.createElement("div", {
        className: "vn-background",
        style: {
          position: "absolute",
          inset: 0,
          backgroundImage: "url('" + bgUrl + "')",
          backgroundSize: "cover",
          backgroundPosition: "center"
        }
      }),
      // 顶部左侧极简返回气泡按钮
      React.createElement(
        "button",
        {
          type: "button",
          onClick: function (e) {
            e.stopPropagation();
            handleCloseTheater();
          },
          style: {
            position: "absolute",
            top: "14px",
            left: "14px",
            zIndex: 35,
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "6px 11px",
            borderRadius: "999px",
            background: "rgba(24, 26, 30, 0.56)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            border: "1px solid rgba(226, 196, 138, 0.5)",
            color: "#F7E8C6",
            fontSize: "11px",
            fontWeight: "600",
            cursor: "pointer"
          }
        },
        React.createElement("span", null, "← 返回私聊")
      ),
      // 若正在生成 AI 回复，顶部居中轻巧状态胶囊
      isGenerating && React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            top: "15px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 36,
            padding: "5px 12px",
            borderRadius: "999px",
            background: "rgba(24, 24, 28, 0.72)",
            border: "1px solid rgba(226, 196, 138, 0.45)",
            color: "#F2DCA8",
            fontSize: "11px",
            fontWeight: "bold",
            pointerEvents: "none"
          }
        },
        charName + " 正在演绎中..."
      ),
      // 可选：读心术心声轻提示（仅私聊开启读心术且当前句有心声）
      settings.showThoughts && currentLine && currentLine.thought && React.createElement(
        "button",
        {
          type: "button",
          onClick: function (e) {
            e.stopPropagation();
            setShowThought(!showThought);
          },
          style: {
            position: "absolute",
            top: "52px",
            left: "14px",
            zIndex: 35,
            maxWidth: "min(280px, calc(100vw - 28px))",
            textAlign: "left",
            padding: "6px 11px",
            borderRadius: "12px",
            background: "rgba(24, 24, 30, 0.68)",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(226, 196, 138, 0.45)",
            color: "#F2E4C6",
            fontSize: "11px",
            lineHeight: "1.5",
            cursor: "pointer"
          }
        },
        showThought ? ("心声：" + currentLine.thought) : "查看此刻心声"
      ),
      // 人物立绘层（支持镜头远近与旁听退暗）
      React.createElement(
        "div",
        {
          className: "vn-sprite-container",
          style: {
            position: "absolute",
            bottom: 0,
            left: "50%",
            transform: "translateX(-50%)",
            height: "88vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            pointerEvents: "none"
          }
        },
        spriteInfo.url && React.createElement("img", {
          src: spriteInfo.url,
          alt: charName,
          style: {
            maxHeight: "100%",
            maxWidth: "100vw",
            objectFit: "contain",
            transform: "translateY(" + (spriteCamera.offsetY || 0) + "%) scale(" + ((spriteCamera.scale || 1) * (spriteInfo.isDimmed ? 0.97 : 1)) + ")",
            transformOrigin: "bottom center",
            filter: spriteInfo.isDimmed ? "brightness(0.68)" : "none",
            transition: "opacity 0.28s ease, transform 0.22s ease-out, filter 0.28s ease"
          }
        })
      ),
      // 复用 1:1 代号鸢/如鸢前景舞台 UI 引擎
      global.SanqianVnStageUIEngine && global.SanqianVnStageUIEngine.VnStageOverlay && React.createElement(
        global.SanqianVnStageUIEngine.VnStageOverlay,
        {
          displayName: displayName,
          displayedText: displayedText,
          speakerAlign: (currentLine && currentLine.isUser) ? "left" : "right",
          spriteCamera: spriteCamera,
          onSpriteCameraChange: function (nextCam) {
            setSpriteCamera(nextCam);
            if (global.SanqianVnStageUIEngine && global.SanqianVnStageUIEngine.saveSpriteCamera) {
              global.SanqianVnStageUIEngine.saveSpriteCamera(chatData.id, nextCam);
            }
          },
          canPlayVoice: canPlayVoice,
          isVoicePlaying: isVoicePlaying,
          onReplayVoice: handleReplayVoice,
          isTyping: isTyping,
          hasNextLine: currentLineIndex < scriptData.length - 1,
          isGeneratingScript: isGenerating,
          showActionPanel: atEnd,
          userActionText: userActionText,
          onUserActionTextChange: setUserActionText,
          onAutoDecide: handleContinue,
          onSubmitAction: handleSendAction,
          isAutoPlay: isAutoPlay,
          onPrevLine: handlePrevLine,
          onNextLine: handleNextLine,
          onToggleAutoPlay: function () { setIsAutoPlay(!isAutoPlay); },
          onOpenLog: function () {
            setIsAutoPlay(false);
            setShowLogModal(true);
          },
          onOpenMenu: function () {
            setIsAutoPlay(false);
            setMenuView("main");
            setShowMenuModal(true);
          }
        }
      ),
      // 剧情回顾弹窗
      showLogModal && React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); setShowLogModal(false); },
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(12, 15, 20, 0.72)",
            backdropFilter: "blur(6px)",
            zIndex: 10005,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: {
              width: "100%",
              height: "74vh",
              background: "#FAF7F2",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden"
            }
          },
          React.createElement(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: "1px solid #EAE4D8",
                background: "#FDFCF8"
              }
            },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "15px", fontWeight: "bold", color: "#4A453D" } }, "线下剧情回顾"),
              React.createElement("div", { style: { fontSize: "11px", color: "#8C8375" } }, "点击任意一句可跳转重演（共 " + scriptData.length + " 幕）")
            ),
            React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { setShowLogModal(false); },
                style: { background: "none", border: "none", fontSize: "22px", color: "#8C8375", cursor: "pointer" }
              },
              "×"
            )
          ),
          React.createElement(
            "div",
            {
              className: "no-scrollbar",
              style: { flex: 1, overflowY: "auto", padding: "12px 16px 26px", display: "flex", flexDirection: "column", gap: "8px" }
            },
            compiled.hasEarlier && React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { setWindowLimit(function (n) { return n + 60; }); },
                style: {
                  width: "100%",
                  padding: "8px",
                  borderRadius: "10px",
                  border: "1px dashed #CBB898",
                  background: "#F7F1E6",
                  color: "#7C623B",
                  fontSize: "12px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              },
              "加载更早 60 条线下记录"
            ),
            scriptData.map(function (item, idx) {
              var isCur = idx === currentLineIndex;
              return React.createElement(
                "div",
                {
                  key: item.id || idx,
                  onClick: function () {
                    setCurrentLineIndex(idx);
                    setShowLogModal(false);
                  },
                  style: {
                    padding: "9px 12px",
                    borderRadius: "12px",
                    background: isCur ? "rgba(214, 114, 75, 0.1)" : "#FFFFFF",
                    border: isCur ? "1px solid rgba(214, 114, 75, 0.45)" : "1px solid #EFECE6",
                    cursor: "pointer"
                  }
                },
                React.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", marginBottom: "3px" } },
                  React.createElement("span", { style: { fontWeight: "bold", color: item.name ? (item.isUser ? "#5A7D6C" : "#B8532E") : "#8C917B" } }, item.name || "旁白"),
                  React.createElement("span", { style: { color: "#B0A89B" } }, "#" + (idx + 1))
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "13px", lineHeight: "1.55", color: item.name ? "#3D3932" : "#6D7262", fontStyle: item.name ? "normal" : "italic" } },
                  item.text
                )
              );
            })
          )
        )
      ),
      // 剧场菜单弹窗（含布景与立绘共享库 + 语音设置）
      showMenuModal && React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); setShowMenuModal(false); },
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            zIndex: 10005,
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
              maxHeight: "70vh",
              overflowY: "auto",
              background: "#FDFCF8",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "12px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px" } },
              menuView !== "main" && React.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { setMenuView("main"); },
                  style: { background: "none", border: "none", fontSize: "16px", color: "#5A5F4D", cursor: "pointer" }
                },
                "←"
              ),
              React.createElement("h3", { style: { margin: 0, fontSize: "16px", fontWeight: "bold", color: "#5A5F4D" } }, menuView === "main" ? "线下剧场菜单" : "布景与立绘（与三千宇宙互通）")
            ),
            React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { setShowMenuModal(false); },
                style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" }
              },
              "×"
            )
          ),
          menuView === "main"
            ? React.createElement(
                React.Fragment,
                null,
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () { setMenuView("scene"); },
                    style: {
                      width: "100%",
                      padding: "13px",
                      borderRadius: "14px",
                      background: "#E8C3A8",
                      color: "#fff",
                      border: "none",
                      fontSize: "14px",
                      fontWeight: "bold",
                      cursor: "pointer"
                    }
                  },
                  "布景与立绘（与三千宇宙共享）"
                ),
                global.SanqianVoiceSpriteEngine && global.SanqianVoiceSpriteEngine.VoiceMenuCard && React.createElement(
                  global.SanqianVoiceSpriteEngine.VoiceMenuCard,
                  {
                    chatId: chatData.id,
                    chatName: charName,
                    voiceMode: voiceMode,
                    onVoiceModeChange: function (m) {
                      setVoiceMode(m);
                      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.saveVoiceMode(chatData.id, m);
                      if (m === "off") setIsVoicePlaying(false);
                    },
                    isVoicePlaying: isVoicePlaying,
                    canReplayCurrent: Boolean(spriteInfo.isMainSpeaking && currentLine && currentLine.text),
                    onReplayCurrent: handleReplayVoice
                  }
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: handleCloseTheater,
                    style: {
                      width: "100%",
                      padding: "13px",
                      borderRadius: "14px",
                      background: "#F5ECE8",
                      color: "#B44B3A",
                      border: "1px solid #E5CFC8",
                      fontSize: "14px",
                      fontWeight: "bold",
                      cursor: "pointer"
                    }
                  },
                  "退出剧场，返回气泡私聊"
                )
              )
            : React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "12px" } },
                // 主角立绘
                React.createElement(
                  "div",
                  { style: { background: "#fff", padding: "12px", borderRadius: "14px", border: "1px solid #EAE6DC" } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#5A5F4D", marginBottom: "8px" } }, charName + " 立绘（点击切换，按命名自动匹配表情）"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
                    React.createElement(
                      "label",
                      {
                        style: {
                          flexShrink: 0,
                          width: "56px",
                          height: "74px",
                          borderRadius: "8px",
                          border: "1.5px dashed #A8C8BA",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#7BA290",
                          fontSize: "20px",
                          cursor: "pointer"
                        }
                      },
                      "+",
                      React.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: function (e) { handleUploadAsset(e, "main"); } })
                    ),
                    (sceneConfig.mainSprites || []).map(function (sp) {
                      var active = sceneConfig.activeMainId === sp.id;
                      return React.createElement(
                        "div",
                        {
                          key: sp.id,
                          onClick: function () { saveSceneConfig(Object.assign({}, sceneConfig, { activeMainId: sp.id })); },
                          style: {
                            flexShrink: 0,
                            width: "56px",
                            cursor: "pointer",
                            textAlign: "center"
                          }
                        },
                        React.createElement("img", {
                          src: sp.url,
                          alt: sp.name,
                          style: {
                            width: "56px",
                            height: "74px",
                            objectFit: "cover",
                            borderRadius: "8px",
                            border: active ? "2px solid #5A7D6C" : "1px solid #DDD"
                          }
                        }),
                        React.createElement("div", { style: { fontSize: "10px", color: "#666", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, sp.name)
                      );
                    })
                  )
                ),
                // 背景图
                React.createElement(
                  "div",
                  { style: { background: "#fff", padding: "12px", borderRadius: "14px", border: "1px solid #EAE6DC" } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#5A5F4D", marginBottom: "8px" } }, "剧场背景（默认沿用私聊壁纸）"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
                    React.createElement(
                      "label",
                      {
                        style: {
                          flexShrink: 0,
                          width: "74px",
                          height: "54px",
                          borderRadius: "8px",
                          border: "1.5px dashed #CBB08A",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#A88B62",
                          fontSize: "20px",
                          cursor: "pointer"
                        }
                      },
                      "+",
                      React.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: function (e) { handleUploadAsset(e, "bg"); } })
                    ),
                    (sceneConfig.backgrounds || []).map(function (bg) {
                      var active = sceneConfig.activeBgId === bg.id;
                      return React.createElement(
                        "div",
                        {
                          key: bg.id,
                          onClick: function () { saveSceneConfig(Object.assign({}, sceneConfig, { activeBgId: bg.id })); },
                          style: { flexShrink: 0, width: "74px", cursor: "pointer", textAlign: "center" }
                        },
                        React.createElement("img", {
                          src: bg.url,
                          alt: bg.name,
                          style: {
                            width: "74px",
                            height: "54px",
                            objectFit: "cover",
                            borderRadius: "8px",
                            border: active ? "2px solid #C89B54" : "1px solid #DDD"
                          }
                        }),
                        React.createElement("div", { style: { fontSize: "10px", color: "#666", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, bg.name)
                      );
                    })
                  )
                )
              )
        )
      )
    );
  }

  global.OfflineGalgameTheaterEngine = {
    splitMixedNarrationAndDialogue: splitMixedNarrationAndDialogue,
    compileChatMessagesToVnScript: compileChatMessagesToVnScript,
    OfflineGalgamePreferenceBlock: OfflineGalgamePreferenceBlock,
    OfflineGalgameHeaderChip: OfflineGalgameHeaderChip,
    OfflineGalgameTheater: OfflineGalgameTheater
  };
})(typeof window !== "undefined" ? window : globalThis);
