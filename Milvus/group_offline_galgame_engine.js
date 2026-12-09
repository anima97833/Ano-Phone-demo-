(function (global) {
  "use strict";

  var GROUP_VOICE_MODE_KEY = "group_galgame_voice_mode_";

  var SKIP_TYPES = {
    system: true,
    divider: true,
    time: true,
    image: true,
    sticker: true,
    emoji: true,
    transfer: true,
    redpacket: true,
    voice_card: true,
    call_record: true
  };

  function normalizeStr(s) {
    return String(s || "").replace(/[\s（()）【】\[\]「」]/g, "").trim();
  }

  function detectLongestEmotion(text) {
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

  function resolveMemberByName(members, speakerName) {
    if (!Array.isArray(members) || members.length === 0 || !speakerName) return null;
    var raw = String(speakerName).trim();
    var norm = normalizeStr(raw);
    for (var i = 0; i < members.length; i++) {
      if (members[i] && members[i].name === raw) return members[i];
    }
    for (var j = 0; j < members.length; j++) {
      var mn = normalizeStr(members[j] && members[j].name);
      if (mn && (mn === norm || norm.indexOf(mn) !== -1 || mn.indexOf(norm) !== -1)) {
        return members[j];
      }
    }
    return null;
  }

  function splitParensSegments(rawText) {
    var text = String(rawText || "")
      .replace(/\[发表情\s*[:：][^\]]+\]/g, "")
      .replace(/\[表情\s*[:：][^\]]+\]/g, "")
      .replace(/\[撤回\]/g, "")
      .trim();
    if (!text) return [];
    var out = [];
    var re = /（([^）]{2,220})）|\(([^)]{2,220})\)/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      var pre = text.slice(last, m.index).trim();
      if (pre) out.push({ kind: "dialogue", text: pre });
      var inner = (m[1] || m[2] || "").trim();
      if (inner) out.push({ kind: "narration", text: inner });
      last = re.lastIndex;
    }
    var tail = text.slice(last).trim();
    if (tail) out.push({ kind: "dialogue", text: tail });
    if (out.length === 0) out.push({ kind: "dialogue", text: text });
    return out;
  }

  function extractLeadingSpeaker(text) {
    var s = String(text || "").trim();
    var m = s.match(/^(?:\[([^\]：:]{1,20})\]|【([^】：:]{1,20})】)\s*[:：]\s*([\s\S]*)$/);
    if (m) {
      return {
        speaker: (m[1] || m[2] || "").trim(),
        body: (m[3] || "").trim()
      };
    }
    return { speaker: "", body: s };
  }

  function compileGroupOfflineMessages(messages, opts) {
    var list = Array.isArray(messages) ? messages : [];
    var members = (opts && Array.isArray(opts.members)) ? opts.members : [];
    var userName = (opts && opts.userName) || "我";

    var lines = [];
    var seq = 0;

    for (var i = 0; i < list.length; i++) {
      var msg = list[i];
      if (!msg || typeof msg !== "object" || msg.recalled || msg.tap || msg.isSystem) continue;
      if (msg.type && SKIP_TYPES[msg.type]) continue;
      var rawText = typeof msg.text === "string" ? msg.text.trim() : "";
      if (!rawText) continue;

      var msgId = msg.id !== undefined ? msg.id : ("gm_" + i);
      var msgTime = msg.time || "";
      var thought = msg.thought || msg.innerThought || "";

      if (msg.type === "narration") {
        var cleanNar = rawText.replace(/^[（(]|[）)]$/g, "").trim();
        if (!cleanNar) continue;
        lines.push({
          id: "gln_" + msgId + "_" + (seq++),
          msgId: msgId,
          type: "narration",
          name: "",
          memberId: null,
          isUser: false,
          isMember: false,
          text: cleanNar,
          emotion: detectLongestEmotion(cleanNar),
          thought: "",
          time: msgTime
        });
        continue;
      }

      if (msg.isMe) {
        var userParts = splitParensSegments(rawText);
        for (var u = 0; u < userParts.length; u++) {
          var up = userParts[u];
          if (up.kind === "narration") {
            lines.push({
              id: "gln_" + msgId + "_" + (seq++),
              msgId: msgId,
              type: "narration",
              name: "",
              memberId: null,
              isUser: false,
              isMember: false,
              text: up.text,
              emotion: "",
              thought: "",
              time: msgTime
            });
          } else {
            lines.push({
              id: "gln_" + msgId + "_" + (seq++),
              msgId: msgId,
              type: "dialogue",
              name: userName,
              memberId: null,
              isUser: true,
              isMember: false,
              text: up.text,
              emotion: "",
              thought: "",
              time: msgTime
            });
          }
        }
        continue;
      }

      // 群成员发言
      var extracted = extractLeadingSpeaker(rawText);
      var speaker = (msg.sender && String(msg.sender).trim()) || extracted.speaker || "名士";
      var bodyText = extracted.speaker ? extracted.body : rawText;
      var memberObj = resolveMemberByName(members, speaker);
      var memberId = memberObj ? memberObj.id : (msg.senderId || null);
      var displaySpeaker = memberObj ? memberObj.name : speaker;

      var parts = splitParensSegments(bodyText);
      var pendingEmo = "";
      for (var p = 0; p < parts.length; p++) {
        var pt = parts[p];
        if (pt.kind === "narration") {
          var emo = detectLongestEmotion(pt.text);
          if (emo) pendingEmo = emo;
          lines.push({
            id: "gln_" + msgId + "_" + (seq++),
            msgId: msgId,
            type: "narration",
            name: "",
            actorMemberId: memberId,
            actorName: displaySpeaker,
            memberId: null,
            isUser: false,
            isMember: false,
            text: pt.text,
            emotion: emo,
            thought: "",
            time: msgTime
          });
        } else {
          var finalEmo = pendingEmo || detectLongestEmotion(pt.text);
          pendingEmo = "";
          lines.push({
            id: "gln_" + msgId + "_" + (seq++),
            msgId: msgId,
            type: "dialogue",
            name: displaySpeaker,
            memberId: memberId,
            isUser: false,
            isMember: true,
            text: pt.text,
            emotion: finalEmo,
            thought: p === parts.length - 1 ? thought : "",
            time: msgTime
          });
        }
      }
    }

    return lines;
  }

  // ==================== 多人群像站位调度（最多 3 人同屏，说话人聚焦/旁听退暗） ====================
  function pickMemberSprite(sceneCfg, emotionText, lineText) {
    var list = (sceneCfg && Array.isArray(sceneCfg.mainSprites)) ? sceneCfg.mainSprites : [];
    if (list.length === 0) return null;
    var vse = global.SanqianVoiceSpriteEngine;
    if (vse && typeof vse.matchMainSprite === "function") {
      var hit = vse.matchMainSprite(list, "", emotionText, lineText);
      if (hit) return hit;
    }
    if (sceneCfg.activeMainId) {
      var act = list.find(function (s) { return s && s.id === sceneCfg.activeMainId; });
      if (act) return act;
    }
    return list[0] || null;
  }

  function computeGroupStageSlots(ctx) {
    var scriptData = (ctx && ctx.scriptData) || [];
    var currentLineIndex = (ctx && ctx.currentLineIndex) || 0;
    var members = (ctx && ctx.members) || [];
    var memberScenes = (ctx && ctx.memberScenes) || {};

    var currentLine = scriptData[currentLineIndex] || null;
    var activeIds = [];
    var latestEmotionByMember = {};
    var latestTextByMember = {};

    // 从当前幕往前扫描，找出最多 3 位最近活跃且有立绘的名士
    for (var i = Math.min(currentLineIndex, scriptData.length - 1); i >= 0; i--) {
      var ln = scriptData[i];
      if (!ln) continue;
      var mid = ln.memberId || ln.actorMemberId;
      if (!mid) continue;
      var key = String(mid);
      if (!latestEmotionByMember[key] && ln.emotion) {
        latestEmotionByMember[key] = ln.emotion;
      }
      if (!latestTextByMember[key] && ln.text) {
        latestTextByMember[key] = ln.text;
      }
      var sc = memberScenes[key];
      if (sc && Array.isArray(sc.mainSprites) && sc.mainSprites.length > 0) {
        if (activeIds.indexOf(key) === -1 && activeIds.length < 3) {
          activeIds.push(key);
        }
      }
      if (activeIds.length >= 3) break;
    }

    // 若尚未有带立绘的名士发言，从群成员列表中补足最多 3 位已传立绘的名士作为开场在场人物
    if (activeIds.length === 0) {
      for (var m = 0; m < members.length && activeIds.length < 3; m++) {
        var mem = members[m];
        if (!mem || !mem.id) continue;
        var mk = String(mem.id);
        var msc = memberScenes[mk];
        if (msc && Array.isArray(msc.mainSprites) && msc.mainSprites.length > 0) {
          activeIds.push(mk);
        }
      }
    }

    // 固定席位分布，保持视觉稳定不乱跳（按群成员原始顺序排左中右）
    var memberOrderMap = {};
    for (var idx = 0; idx < members.length; idx++) {
      if (members[idx] && members[idx].id !== undefined) {
        memberOrderMap[String(members[idx].id)] = idx;
      }
    }
    activeIds.sort(function (a, b) {
      var oa = memberOrderMap[a] !== undefined ? memberOrderMap[a] : 999;
      var ob = memberOrderMap[b] !== undefined ? memberOrderMap[b] : 999;
      return oa - ob;
    });

    var positions = activeIds.length === 1
      ? [50]
      : activeIds.length === 2
        ? [30, 70]
        : [22, 50, 78];

    var curMemberKey = currentLine && currentLine.memberId ? String(currentLine.memberId) : "";
    var curActorKey = currentLine && currentLine.actorMemberId ? String(currentLine.actorMemberId) : "";
    var isUserSpeaking = Boolean(currentLine && currentLine.isUser);
    var isNarration = Boolean(currentLine && currentLine.type === "narration");

    return activeIds.map(function (key, posIdx) {
      var memObj = members.find(function (x) { return x && String(x.id) === key; });
      var sc = memberScenes[key];
      var sp = pickMemberSprite(sc, latestEmotionByMember[key] || "", latestTextByMember[key] || "");
      var isSpeaking = Boolean(curMemberKey && curMemberKey === key);
      var isActing = Boolean(isNarration && curActorKey && curActorKey === key);

      var brightness = 1;
      var scaleMult = 1;
      var zIndex = 4;

      if (curMemberKey) {
        brightness = isSpeaking ? 1.0 : 0.60;
        scaleMult = isSpeaking ? 1.03 : 0.91;
        zIndex = isSpeaking ? 6 : 3;
      } else if (isUserSpeaking) {
        brightness = 0.66;
        scaleMult = 0.95;
        zIndex = 4;
      } else if (isNarration && curActorKey) {
        brightness = isActing ? 0.96 : 0.68;
        scaleMult = isActing ? 1.0 : 0.93;
        zIndex = isActing ? 5 : 3;
      } else {
        brightness = 0.88;
        scaleMult = 0.96;
        zIndex = 4;
      }

      return {
        memberId: key,
        name: (memObj && memObj.name) || "",
        url: sp ? sp.url : "",
        matchedName: sp ? sp.name : "",
        leftPct: positions[posIdx] || 50,
        isSpeaking: isSpeaking,
        brightness: brightness,
        scaleMult: scaleMult,
        zIndex: zIndex
      };
    });
  }

  function loadGroupVoiceMode(groupId) {
    try {
      var v = global.localStorage && global.localStorage.getItem(GROUP_VOICE_MODE_KEY + (groupId || "default"));
      if (v === "auto" || v === "manual" || v === "off") return v;
    } catch (e) {}
    return "auto";
  }

  function saveGroupVoiceMode(groupId, mode) {
    try {
      if (global.localStorage && (mode === "auto" || mode === "manual" || mode === "off")) {
        global.localStorage.setItem(GROUP_VOICE_MODE_KEY + (groupId || "default"), mode);
      }
    } catch (e) {}
  }

  // ==================== 群聊多人 Galgame 群像剧场主组件 ====================
  function GroupOfflineGalgameTheater(props) {
    var React = global.React;
    if (!React || !props.isOpen) return null;

    var chatData = props.chatData || {};
    var messages = Array.isArray(props.messages) ? props.messages : [];
    var isTypingAI = Boolean(props.isTyping);
    var settings = props.settings || {};
    var myPersona = props.myPersona || null;
    var onSendMessage = props.onSendMessage;
    var onTriggerAI = props.onTriggerAI;
    var onClose = props.onClose;
    var chatBgUrl = props.chatBgUrl || "";

    var members = (chatData.profile && Array.isArray(chatData.profile.members)) ? chatData.profile.members : [];
    var userName = (chatData.profile && chatData.profile.userNickname) || (myPersona && myPersona.name) || "我";

    var scriptData = React.useMemo(function () {
      return compileGroupOfflineMessages(messages, { members: members, userName: userName });
    }, [messages, members, userName]);

    var idxState = React.useState(function () { return Math.max(0, scriptData.length - 1); });
    var currentLineIndex = idxState[0];
    var setCurrentLineIndex = idxState[1];

    var prevLenRef = React.useRef(scriptData.length);
    var prevLastIdRef = React.useRef(scriptData.length > 0 ? scriptData[scriptData.length - 1].id : "");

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
      } else if (curLen === 0) {
        setCurrentLineIndex(0);
      }
      prevLenRef.current = curLen;
      prevLastIdRef.current = curLastId;
    }, [scriptData.length, scriptData[scriptData.length - 1] && scriptData[scriptData.length - 1].id]);

    var typedState = React.useState("");
    var displayedText = typedState[0];
    var setDisplayedText = typedState[1];

    var typingState = React.useState(false);
    var isTypingText = typingState[0];
    var setIsTypingText = typingState[1];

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

    var selectedMemberTabState = React.useState(function () {
      return members[0] && members[0].id !== undefined ? String(members[0].id) : "";
    });
    var selectedMemberTab = selectedMemberTabState[0];
    var setSelectedMemberTab = selectedMemberTabState[1];

    var logOpenState = React.useState(false);
    var showLogModal = logOpenState[0];
    var setShowLogModal = logOpenState[1];

    var thoughtOpenState = React.useState(false);
    var showThought = thoughtOpenState[0];
    var setShowThought = thoughtOpenState[1];

    var groupSceneState = React.useState({ backgrounds: [], activeBgId: null });
    var groupScene = groupSceneState[0];
    var setGroupScene = groupSceneState[1];

    var memberScenesState = React.useState({});
    var memberScenes = memberScenesState[0];
    var setMemberScenes = memberScenesState[1];

    var camState = React.useState(function () {
      return (global.SanqianVnStageUIEngine && global.SanqianVnStageUIEngine.loadSpriteCamera)
        ? global.SanqianVnStageUIEngine.loadSpriteCamera(chatData.id)
        : { scale: 1, offsetY: 0 };
    });
    var spriteCamera = camState[0];
    var setSpriteCamera = camState[1];

    var voiceModeState = React.useState(function () { return loadGroupVoiceMode(chatData.id); });
    var voiceMode = voiceModeState[0];
    var setVoiceMode = voiceModeState[1];

    var voicePlayingState = React.useState(false);
    var isVoicePlaying = voicePlayingState[0];
    var setIsVoicePlaying = voicePlayingState[1];

    var typingTimerRef = React.useRef(null);
    var autoTimerRef = React.useRef(null);
    var voiceSeqRef = React.useRef(0);

    // 并发加载群背景 + 群内每位名士的独立立绘库（与私聊/三千宇宙互通）
    React.useEffect(function () {
      if (!chatData.id || typeof global.openDB !== "function") return;
      var cancelled = false;
      var idbGetKey = function (store, k) {
        return new Promise(function (resolve) {
          try {
            var req = store.get(k);
            req.onsuccess = function () { resolve(req.result ? req.result.value : null); };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      };
      global.openDB().then(function (db) {
        var tx = db.transaction("user_settings", "readonly");
        var store = tx.objectStore("user_settings");
        var tasks = [idbGetKey(store, "vn_scene_" + chatData.id)];
        for (var i = 0; i < members.length; i++) {
          var mid = members[i] && members[i].id;
          tasks.push(mid !== undefined ? idbGetKey(store, "vn_scene_" + mid) : Promise.resolve(null));
        }
        return Promise.all(tasks);
      }).then(function (results) {
        if (cancelled || !Array.isArray(results)) return;
        if (results[0]) setGroupScene(results[0]);
        var map = {};
        for (var i = 0; i < members.length; i++) {
          var mid = members[i] && members[i].id;
          if (mid !== undefined && results[i + 1]) {
            map[String(mid)] = results[i + 1];
          }
        }
        setMemberScenes(map);
      }).catch(function () {});
      return function () { cancelled = true; };
    }, [chatData.id, members.length]);

    var saveDbScene = function (key, value) {
      if (typeof global.openDB !== "function") return;
      global.openDB().then(function (db) {
        var tx = db.transaction("user_settings", "readwrite");
        tx.objectStore("user_settings").put({ key: key, value: value });
      }).catch(function () {});
    };

    var handleUploadGroupBg = function (e) {
      var file = e && e.target && e.target.files && e.target.files[0];
      if (!file) return;
      var label = typeof global.prompt === "function" ? global.prompt("请为群像背景命名（如：雅集正厅、竹林茶席）：", "雅集正厅") : "雅集正厅";
      if (!label || !label.trim()) { e.target.value = ""; return; }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          var MAX_DIM = 1200;
          var w = img.width, h = img.height;
          if (w > h && w > MAX_DIM) { h = Math.round(h * MAX_DIM / w); w = MAX_DIM; }
          else if (h > MAX_DIM) { w = Math.round(w * MAX_DIM / h); h = MAX_DIM; }
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          var item = { id: Date.now(), name: label.trim(), url: canvas.toDataURL("image/webp", 0.82) };
          var next = Object.assign({}, groupScene, {
            backgrounds: [item].concat(groupScene.backgrounds || []),
            activeBgId: item.id
          });
          setGroupScene(next);
          saveDbScene("vn_scene_" + chatData.id, next);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    };

    var handleUploadMemberSprite = function (e, memberIdKey) {
      var file = e && e.target && e.target.files && e.target.files[0];
      if (!file || !memberIdKey) return;
      var label = typeof global.prompt === "function" ? global.prompt("请为该表情立绘命名（如：微笑、冷笑、常态）：", "常态") : "常态";
      if (!label || !label.trim()) { e.target.value = ""; return; }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement("canvas");
          var MAX_DIM = 1200;
          var w = img.width, h = img.height;
          if (w > h && w > MAX_DIM) { h = Math.round(h * MAX_DIM / w); w = MAX_DIM; }
          else if (h > MAX_DIM) { w = Math.round(w * MAX_DIM / h); h = MAX_DIM; }
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          var item = { id: Date.now(), name: label.trim(), url: canvas.toDataURL("image/webp", 0.82) };
          var prevCfg = memberScenes[memberIdKey] || { mainSprites: [], activeMainId: null, enableOtherSprites: false, otherSprites: [], activeOtherId: null, backgrounds: [], activeBgId: null };
          var nextCfg = Object.assign({}, prevCfg, {
            mainSprites: [item].concat(prevCfg.mainSprites || []),
            activeMainId: item.id
          });
          setMemberScenes(function (prev) {
            var copy = Object.assign({}, prev);
            copy[memberIdKey] = nextCfg;
            return copy;
          });
          saveDbScene("vn_scene_" + memberIdKey, nextCfg);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    };

    var currentLine = scriptData[currentLineIndex] || null;
    var displayName = currentLine ? (currentLine.name || "") : "";

    var activeBgObj = (groupScene.backgrounds || []).find(function (b) { return b && b.id === groupScene.activeBgId; });
    var bgUrl = (activeBgObj && activeBgObj.url) ||
      ((groupScene.backgrounds || [])[0] && groupScene.backgrounds[0].url) ||
      chatBgUrl ||
      "graph/线下模式布景.jfif";

    var stageSlots = computeGroupStageSlots({
      scriptData: scriptData,
      currentLineIndex: currentLineIndex,
      members: members,
      memberScenes: memberScenes
    });

    // 打字机逐字显示
    React.useEffect(function () {
      setShowThought(false);
      if (!currentLine) {
        setDisplayedText("堂前雅集已开席。输入一句开场白，或点击「替我决定」请诸位名士先开场。");
        setIsTypingText(false);
        return;
      }
      var full = currentLine.text || "";
      setDisplayedText("");
      setIsTypingText(true);
      var pos = 0;
      if (typingTimerRef.current) clearInterval(typingTimerRef.current);
      typingTimerRef.current = setInterval(function () {
        if (pos < full.length) {
          pos++;
          setDisplayedText(full.slice(0, pos));
        } else {
          clearInterval(typingTimerRef.current);
          setIsTypingText(false);
        }
      }, 36);
      return function () { clearInterval(typingTimerRef.current); };
    }, [currentLineIndex, currentLine && currentLine.id]);

    // 多角色各自真声朗读（按 currentLine.memberId 匹配各自私聊音色）
    React.useEffect(function () {
      var vse = global.SanqianVoiceSpriteEngine;
      if (!vse) return;
      var seq = ++voiceSeqRef.current;
      vse.stopStageVoice();
      setIsVoicePlaying(false);
      if (voiceMode !== "auto" || !currentLine || !currentLine.isMember || !currentLine.memberId) {
        return;
      }
      if (!vse.hasCharacterVoice(currentLine.memberId)) return;
      vse.playLineVoice({
        text: currentLine.text,
        chatId: currentLine.memberId,
        msgKey: "grp_gal_" + currentLine.memberId + "_" + (currentLine.id || currentLineIndex),
        onStart: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(true); },
        onEnd: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); },
        onError: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); }
      });
      return function () {
        voiceSeqRef.current += 1;
        vse.stopStageVoice();
        setIsVoicePlaying(false);
      };
    }, [currentLineIndex, currentLine && currentLine.id, voiceMode]);

    // 自动播放（等待当前名士语音念完再切句）
    React.useEffect(function () {
      if (isAutoPlay && !isTypingText && !isVoicePlaying && currentLineIndex < scriptData.length - 1) {
        var delay = (voiceMode === "auto" && currentLine && currentLine.isMember) ? 800 : 1450;
        autoTimerRef.current = setTimeout(function () {
          setCurrentLineIndex(function (prev) { return Math.min(prev + 1, scriptData.length - 1); });
        }, delay);
      }
      return function () { clearTimeout(autoTimerRef.current); };
    }, [isAutoPlay, isTypingText, isVoicePlaying, currentLineIndex, scriptData.length]);

    React.useEffect(function () {
      return function () {
        if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.stopStageVoice();
      };
    }, []);

    var handleNextLine = function () {
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      if (isTypingText && currentLine) {
        clearInterval(typingTimerRef.current);
        setDisplayedText(currentLine.text || "");
        setIsTypingText(false);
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
      if (!vse || !currentLine || !currentLine.isMember || !currentLine.memberId) return;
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
        chatId: currentLine.memberId,
        msgKey: "grp_gal_" + currentLine.memberId + "_" + (currentLine.id || currentLineIndex),
        onStart: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(true); },
        onEnd: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); },
        onError: function () { if (voiceSeqRef.current === seq) setIsVoicePlaying(false); }
      });
    };

    var handleSendAction = function () {
      var text = userActionText.trim();
      if (!text || isTypingAI) return;
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      setUserActionText("");
      if (onSendMessage) onSendMessage(text);
      if (onTriggerAI) {
        setTimeout(function () { onTriggerAI(); }, 90);
      }
    };

    var handleContinue = function () {
      if (isTypingAI) return;
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.primeAudio();
      if (onTriggerAI) onTriggerAI();
    };

    var handleCloseTheater = function () {
      if (global.SanqianVoiceSpriteEngine) global.SanqianVoiceSpriteEngine.stopStageVoice();
      if (onClose) onClose();
    };

    var voicedMemberCount = 0;
    if (global.SanqianVoiceSpriteEngine) {
      for (var vi = 0; vi < members.length; vi++) {
        if (members[vi] && global.SanqianVoiceSpriteEngine.hasCharacterVoice(members[vi].id)) {
          voicedMemberCount++;
        }
      }
    }

    var canPlayCurrentVoice = Boolean(
      currentLine &&
      currentLine.isMember &&
      currentLine.memberId &&
      voiceMode !== "off" &&
      global.SanqianVoiceSpriteEngine &&
      global.SanqianVoiceSpriteEngine.hasCharacterVoice(currentLine.memberId)
    );

    var atEnd = scriptData.length === 0 || (!isTypingText && currentLineIndex >= scriptData.length - 1);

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
      // 顶部左侧极简返回按钮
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
        React.createElement("span", null, "← 散席回群")
      ),
      isTypingAI && React.createElement(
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
        "诸位名士正在商议..."
      ),
      // 读心术心声提示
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
        showThought ? ((currentLine.name || "TA") + "心声：" + currentLine.thought) : "查看此刻心声"
      ),
      // 多人群像立绘舞台（最多 3 人同屏错落站位，当前发言者聚焦高亮，其余柔和退暗）
      React.createElement(
        "div",
        {
          style: {
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            overflow: "hidden"
          }
        },
        stageSlots.map(function (slot) {
          var finalScale = (spriteCamera.scale || 1) * slot.scaleMult;
          var maxW = stageSlots.length >= 3 ? "56vw" : stageSlots.length === 2 ? "68vw" : "96vw";
          return React.createElement(
            "div",
            {
              key: slot.memberId,
              style: {
                position: "absolute",
                bottom: 0,
                left: slot.leftPct + "%",
                height: "84vh",
                zIndex: slot.zIndex,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                transform: "translateX(-50%) translateY(" + (spriteCamera.offsetY || 0) + "%) scale(" + finalScale + ")",
                transformOrigin: "bottom center",
                filter: "brightness(" + slot.brightness + ")",
                transition: "left 0.35s ease, transform 0.25s ease-out, filter 0.28s ease"
              }
            },
            slot.url && React.createElement("img", {
              src: slot.url,
              alt: slot.name,
              style: {
                maxHeight: "100%",
                maxWidth: maxW,
                objectFit: "contain",
                pointerEvents: "none"
              }
            })
          );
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
          canPlayVoice: canPlayCurrentVoice,
          isVoicePlaying: isVoicePlaying,
          onReplayVoice: handleReplayVoice,
          isTyping: isTypingText,
          hasNextLine: currentLineIndex < scriptData.length - 1,
          isGeneratingScript: isTypingAI,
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
      // 群像回顾弹窗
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
              React.createElement("div", { style: { fontSize: "15px", fontWeight: "bold", color: "#4A453D" } }, (chatData.name || "堂前雅集") + " · 剧场回顾"),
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
      // 群像剧场菜单弹窗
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
              maxHeight: "74vh",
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
              React.createElement("h3", { style: { margin: 0, fontSize: "16px", fontWeight: "bold", color: "#5A5F4D" } }, menuView === "main" ? "群像剧场菜单" : "群像布景与成员立绘")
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
                  "群像布景与成员立绘（与私聊/三千宇宙互通）"
                ),
                // 群像语音设置卡
                React.createElement(
                  "div",
                  {
                    style: {
                      background: "#F9F7F2",
                      border: "1px solid #EAE4D8",
                      borderRadius: "14px",
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "9px"
                    }
                  },
                  React.createElement(
                    "div",
                    { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                    React.createElement("span", { style: { fontSize: "13px", fontWeight: "bold", color: "#4A4E3F" } }, "全员私聊语音演绎"),
                    React.createElement(
                      "span",
                      {
                        style: {
                          fontSize: "10px",
                          padding: "2px 8px",
                          borderRadius: "999px",
                          fontWeight: "bold",
                          background: voicedMemberCount > 0 ? "rgba(90, 125, 108, 0.12)" : "rgba(180, 140, 90, 0.14)",
                          color: voicedMemberCount > 0 ? "#4B6F5E" : "#9A7442"
                        }
                      },
                      "已同步 " + voicedMemberCount + "/" + members.length + " 位名士音色"
                    )
                  ),
                  React.createElement(
                    "div",
                    { style: { display: "flex", gap: "6px", padding: "3px", borderRadius: "10px", background: "#EFEBE0" } },
                    [
                      { key: "auto", label: "自动配音" },
                      { key: "manual", label: "仅点播" },
                      { key: "off", label: "静音" }
                    ].map(function (m) {
                      var active = voiceMode === m.key;
                      return React.createElement(
                        "button",
                        {
                          key: m.key,
                          type: "button",
                          onClick: function () {
                            if (global.SanqianVoiceSpriteEngine) {
                              global.SanqianVoiceSpriteEngine.primeAudio();
                              if (m.key === "off") global.SanqianVoiceSpriteEngine.stopStageVoice();
                            }
                            setVoiceMode(m.key);
                            saveGroupVoiceMode(chatData.id, m.key);
                            if (m.key === "off") setIsVoicePlaying(false);
                          },
                          style: {
                            flex: 1,
                            padding: "6px",
                            borderRadius: "8px",
                            border: "none",
                            background: active ? "#5A7D6C" : "transparent",
                            color: active ? "#FFFDF8" : "#6F6A5E",
                            fontSize: "12px",
                            fontWeight: "bold",
                            cursor: "pointer"
                          }
                        },
                        m.label
                      );
                    })
                  )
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
                  "散席退出（自动打包本场雅集纪要）"
                )
              )
            : React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "12px" } },
                // 成员立绘分标签上传
                React.createElement(
                  "div",
                  { style: { background: "#fff", padding: "12px", borderRadius: "14px", border: "1px solid #EAE6DC" } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#5A5F4D", marginBottom: "8px" } }, "按名士管理立绘（与私聊/三千宇宙同步共享）"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "6px", overflowX: "auto", marginBottom: "10px" } },
                    members.map(function (mem) {
                      var mk = String(mem.id);
                      var active = selectedMemberTab === mk;
                      return React.createElement(
                        "button",
                        {
                          key: mk,
                          type: "button",
                          onClick: function () { setSelectedMemberTab(mk); },
                          style: {
                            flexShrink: 0,
                            padding: "5px 10px",
                            borderRadius: "999px",
                            border: active ? "1px solid #5A7D6C" : "1px solid #E0D9CA",
                            background: active ? "#5A7D6C" : "#F8F5EE",
                            color: active ? "#FFFDF8" : "#6D675B",
                            fontSize: "11px",
                            fontWeight: "bold",
                            cursor: "pointer"
                          }
                        },
                        mem.name
                      );
                    })
                  ),
                  selectedMemberTab && React.createElement(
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
                      React.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: function (e) { handleUploadMemberSprite(e, selectedMemberTab); } })
                    ),
                    ((memberScenes[selectedMemberTab] && memberScenes[selectedMemberTab].mainSprites) || []).map(function (sp) {
                      var isAct = memberScenes[selectedMemberTab] && memberScenes[selectedMemberTab].activeMainId === sp.id;
                      return React.createElement(
                        "div",
                        {
                          key: sp.id,
                          onClick: function () {
                            var nextCfg = Object.assign({}, memberScenes[selectedMemberTab], { activeMainId: sp.id });
                            setMemberScenes(function (prev) {
                              var c = Object.assign({}, prev);
                              c[selectedMemberTab] = nextCfg;
                              return c;
                            });
                            saveDbScene("vn_scene_" + selectedMemberTab, nextCfg);
                          },
                          style: { flexShrink: 0, width: "56px", cursor: "pointer", textAlign: "center" }
                        },
                        React.createElement("img", {
                          src: sp.url,
                          alt: sp.name,
                          style: {
                            width: "56px",
                            height: "74px",
                            objectFit: "cover",
                            borderRadius: "8px",
                            border: isAct ? "2px solid #5A7D6C" : "1px solid #DDD"
                          }
                        }),
                        React.createElement("div", { style: { fontSize: "10px", color: "#666", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, sp.name)
                      );
                    })
                  )
                ),
                // 群背景管理
                React.createElement(
                  "div",
                  { style: { background: "#fff", padding: "12px", borderRadius: "14px", border: "1px solid #EAE6DC" } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: "bold", color: "#5A5F4D", marginBottom: "8px" } }, "雅集剧场背景"),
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
                      React.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: handleUploadGroupBg })
                    ),
                    (groupScene.backgrounds || []).map(function (bg) {
                      var active = groupScene.activeBgId === bg.id;
                      return React.createElement(
                        "div",
                        {
                          key: bg.id,
                          onClick: function () {
                            var next = Object.assign({}, groupScene, { activeBgId: bg.id });
                            setGroupScene(next);
                            saveDbScene("vn_scene_" + chatData.id, next);
                          },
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

  global.GroupOfflineGalgameEngine = {
    resolveMemberByName: resolveMemberByName,
    compileGroupOfflineMessages: compileGroupOfflineMessages,
    computeGroupStageSlots: computeGroupStageSlots,
    loadGroupVoiceMode: loadGroupVoiceMode,
    saveGroupVoiceMode: saveGroupVoiceMode,
    GroupOfflineGalgameTheater: GroupOfflineGalgameTheater
  };
})(typeof window !== "undefined" ? window : globalThis);

