(function (global) {
  "use strict";

  var VOICE_MODE_KEY_PREFIX = "sanqian_voice_mode_";

  // 14 大高频中文情绪语义族（覆盖古风/现代/权谋/日常/嘴欠等常见表情立绘）
  var EMOTION_GROUPS = [
    ["微笑", "浅笑", "轻笑", "笑", "温柔", "温和", "宠溺", "柔和", "含笑", "舒展", "暖笑"],
    ["开心", "大笑", "喜悦", "得意", "雀跃", "兴奋", "爽朗", "灿烂", "得意洋洋", "高兴"],
    ["冷笑", "嘲讽", "嗤笑", "嘴欠", "挑衅", "讥讽", "坏笑", "邪笑", "玩味", "戏谑", "阴阳怪气", "不屑"],
    ["挑眉", "打量", "审视", "好奇", "兴味", "意味深长", "探究", "疑惑", "狐疑"],
    ["生气", "愤怒", "怒", "恼怒", "斥责", "烦躁", "不悦", "不满", "火大", "发怒", "暴怒", "咬牙"],
    ["冷漠", "冷脸", "面无表情", "冰冷", "疏离", "严肃", "阴沉", "沉脸", "皱眉", "凛冽", "冷峻"],
    ["危险", "黑化", "阴鸷", "杀意", "压迫", "狠厉", "病娇", "暗沉", "森冷", "眸色一沉"],
    ["惊讶", "震惊", "错愕", "吃惊", "惊愕", "愣住", "意外", "惊诧", "睁大眼"],
    ["悲伤", "难过", "伤心", "落泪", "哭", "哭泣", "哀伤", "凄然", "忧郁", "黯然", "低落"],
    ["委屈", "无奈", "叹气", "苦笑", "心累", "窘迫", "无语", "撇嘴"],
    ["害羞", "脸红", "羞涩", "局促", "别扭", "心动", "耳红", "红晕", "不好意思", "娇羞"],
    ["沉思", "思考", "思索", "谋划", "沉默", "凝神", "深思", "若有所思"],
    ["疲惫", "受伤", "虚弱", "倦怠", "昏沉", "醉", "微醺", "痛楚"],
    ["常态", "默认", "平静", "站立", "日常", "淡然", "安稳", "普通", "常规"]
  ];

  // ==================== 1. 主角 / NPC 精准判定与立绘调度 ====================
  function normalizeName(str) {
    return String(str || "").replace(/[\s（()）【】\[\]「」]/g, "").trim();
  }

  function isMainCharacterLine(line, charName, theirIdentity) {
    if (!line || typeof line !== "object") return false;
    var rawName = String(line.name || line.speaker || "").trim();
    if (!rawName) return false; // 旁白
    if (line.isMain === true) return true;
    if (line.isMain === false) return false;

    var cleanLine = normalizeName(rawName);
    var cleanChar = normalizeName(charName);
    if (!cleanLine) return false;
    if (rawName === "神秘人") return true;
    if (cleanChar && (cleanLine === cleanChar || cleanLine.indexOf(cleanChar) !== -1)) {
      return true;
    }

    var cleanId = normalizeName(theirIdentity);
    if (cleanId && cleanId.length >= 2) {
      if (cleanLine === cleanId || cleanLine.indexOf(cleanId) !== -1 || cleanId.indexOf(cleanLine) !== -1) {
        return true;
      }
    }
    return false;
  }

  function matchMainSprite(spriteList, spriteName, emotionText, lineText) {
    if (!Array.isArray(spriteList) || spriteList.length === 0) return null;

    var sn = String(spriteName || "").trim();
    if (sn) {
      var exact = spriteList.find(function (s) { return s && s.name === sn; });
      if (exact) return exact;
      var fuzzySn = spriteList.find(function (s) {
        return s && s.name && (s.name.indexOf(sn) !== -1 || sn.indexOf(s.name) !== -1);
      });
      if (fuzzySn) return fuzzySn;
    }

    var em = String(emotionText || "").trim();
    if (em) {
      var directEm = spriteList.find(function (s) {
        return s && s.name && (s.name === em || s.name.indexOf(em) !== -1 || em.indexOf(s.name) !== -1);
      });
      if (directEm) return directEm;
    }

    var probe = em || String(lineText || "");
    if (probe) {
      for (var i = 0; i < EMOTION_GROUPS.length; i++) {
        var group = EMOTION_GROUPS[i];
        var probeHit = group.some(function (kw) { return probe.indexOf(kw) !== -1; });
        if (probeHit) {
          var spriteHit = spriteList.find(function (s) {
            return s && s.name && group.some(function (kw) { return s.name.indexOf(kw) !== -1; });
          });
          if (spriteHit) return spriteHit;
        }
      }
      var textHit = spriteList.find(function (s) {
        return s && s.name && s.name.length >= 2 && probe.indexOf(s.name) !== -1;
      });
      if (textHit) return textHit;
    }

    return null;
  }

  function matchNpcSprite(otherSprites, speakerName, spriteName, emotionText) {
    if (!Array.isArray(otherSprites) || otherSprites.length === 0) return null;

    var sn = String(spriteName || "").trim();
    if (sn) {
      var exactSn = otherSprites.find(function (s) {
        return s && s.name && (s.name === sn || s.name.indexOf(sn) !== -1 || sn.indexOf(s.name) !== -1);
      });
      if (exactSn) return exactSn;
    }

    var sp = normalizeName(speakerName);
    if (sp) {
      var bySpeaker = otherSprites.find(function (s) {
        var nm = normalizeName(s && s.name);
        return nm && (nm === sp || nm.indexOf(sp) !== -1 || sp.indexOf(nm) !== -1);
      });
      if (bySpeaker) return bySpeaker;
    }

    var em = String(emotionText || "").trim();
    if (em) {
      var byEm = otherSprites.find(function (s) {
        return s && s.name && (s.name === em || s.name.indexOf(em) !== -1 || em.indexOf(s.name) !== -1);
      });
      if (byEm) return byEm;
    }

    // 仅当用户只上传了 1 张通用 NPC 剪影图时才兜底，避免多 NPC 张冠李戴
    if (otherSprites.length === 1 && otherSprites[0] && otherSprites[0].url) {
      return otherSprites[0];
    }
    return null;
  }

  function getFallbackMainSprite(sceneConfig) {
    var list = (sceneConfig && sceneConfig.mainSprites) || [];
    if (list.length === 0) return null;
    if (sceneConfig.activeMainId) {
      var active = list.find(function (s) { return s && s.id === sceneConfig.activeMainId; });
      if (active) return active;
    }
    return list[0] || null;
  }

  function resolveStageSprite(ctx) {
    var currentLine = ctx && ctx.currentLine;
    var scriptData = (ctx && ctx.scriptData) || [];
    var currentLineIndex = (ctx && ctx.currentLineIndex) || 0;
    var sceneConfig = (ctx && ctx.sceneConfig) || {};
    var charName = (ctx && ctx.charName) || "";
    var theirIdentity = (ctx && ctx.theirIdentity) || "";
    var forcedSpriteUrl = ctx && ctx.forcedSpriteUrl;

    var mainSprites = sceneConfig.mainSprites || [];
    var otherSprites = sceneConfig.enableOtherSprites ? (sceneConfig.otherSprites || []) : [];

    var isMainSpeaking = isMainCharacterLine(currentLine, charName, theirIdentity);
    var hasSpeaker = Boolean(currentLine && String(currentLine.name || currentLine.speaker || "").trim());

    if (forcedSpriteUrl) {
      return {
        url: forcedSpriteUrl,
        isMainSpeaking: isMainSpeaking,
        isNpcSprite: false,
        isDimmed: false,
        matchedName: "手动指定"
      };
    }

    // 情况 1：主角发言 -> 精确表情立绘，全亮聚焦
    if (hasSpeaker && isMainSpeaking) {
      var hitMain = matchMainSprite(mainSprites, currentLine.spriteName, currentLine.emotion, currentLine.text) || getFallbackMainSprite(sceneConfig);
      return {
        url: hitMain ? hitMain.url : "",
        isMainSpeaking: true,
        isNpcSprite: false,
        isDimmed: false,
        matchedName: hitMain ? hitMain.name : ""
      };
    }

    // 情况 2：NPC 发言 -> 优先匹配专属 NPC 立绘；若无专属 NPC 立绘，则保留主角立绘并柔和压暗（Speaker Dimming）
    if (hasSpeaker && !isMainSpeaking) {
      var hitNpc = matchNpcSprite(otherSprites, currentLine.name || currentLine.speaker, currentLine.spriteName, currentLine.emotion);
      if (hitNpc && hitNpc.url) {
        return {
          url: hitNpc.url,
          isMainSpeaking: false,
          isNpcSprite: true,
          isDimmed: false,
          matchedName: hitNpc.name
        };
      }
      // 寻找最近一次主角立绘作为旁听退暗背景，防止立绘突兀消失
      var lastMain = null;
      for (var i = currentLineIndex - 1; i >= 0; i--) {
        if (isMainCharacterLine(scriptData[i], charName, theirIdentity)) {
          lastMain = matchMainSprite(mainSprites, scriptData[i].spriteName, scriptData[i].emotion, scriptData[i].text);
          if (lastMain) break;
        }
      }
      var keepMain = lastMain || getFallbackMainSprite(sceneConfig);
      return {
        url: keepMain ? keepMain.url : "",
        isMainSpeaking: false,
        isNpcSprite: false,
        isDimmed: Boolean(keepMain && keepMain.url),
        matchedName: keepMain ? keepMain.name : ""
      };
    }

    // 情况 3：旁白 -> 沿用上一位主角立绘（正常亮度，不突兀消失）
    var prevMain = null;
    for (var j = currentLineIndex - 1; j >= 0; j--) {
      if (isMainCharacterLine(scriptData[j], charName, theirIdentity)) {
        prevMain = matchMainSprite(mainSprites, scriptData[j].spriteName, scriptData[j].emotion, scriptData[j].text);
        if (prevMain) break;
      }
    }
    var fallback = prevMain || getFallbackMainSprite(sceneConfig);
    return {
      url: fallback ? fallback.url : "",
      isMainSpeaking: false,
      isNpcSprite: false,
      isDimmed: false,
      matchedName: fallback ? fallback.name : ""
    };
  }

  // ==================== 2. 语音演出桥接（复用 VoiceStudioEngine） ====================
  function cleanDialogueForTts(text) {
    var s = String(text || "");
    // 剔除动作括号与星号舞台指示（保留纯口语台词）
    s = s
      .replace(/（[^）]{1,40}）/g, "")
      .replace(/\([^)]{1,40}\)/g, "")
      .replace(/\*[^*]{1,40}\*/g, "")
      .replace(/【[^】]{1,30}】/g, "")
      .replace(/^["“「『]+|["”」』]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return s;
  }

  function hasCharacterVoice(chatId) {
    var vse = global.VoiceStudioEngine;
    if (!vse || typeof vse.hasVoiceForCharacter !== "function") return false;
    try {
      return Boolean(vse.hasVoiceForCharacter(chatId));
    } catch (e) {
      return false;
    }
  }

  function loadVoiceMode(chatId) {
    try {
      var saved = global.localStorage && global.localStorage.getItem(VOICE_MODE_KEY_PREFIX + (chatId || "default"));
      if (saved === "auto" || saved === "manual" || saved === "off") return saved;
    } catch (e) {}
    return hasCharacterVoice(chatId) ? "auto" : "off";
  }

  function saveVoiceMode(chatId, mode) {
    try {
      if (global.localStorage && (mode === "auto" || mode === "manual" || mode === "off")) {
        global.localStorage.setItem(VOICE_MODE_KEY_PREFIX + (chatId || "default"), mode);
      }
    } catch (e) {}
  }

  function primeAudio() {
    var vse = global.VoiceStudioEngine;
    if (vse && typeof vse.primeVoiceAudio === "function") {
      try { vse.primeVoiceAudio(); } catch (e) {}
    }
  }

  function stopStageVoice() {
    var vse = global.VoiceStudioEngine;
    if (vse && typeof vse.stopPlayback === "function") {
      try { vse.stopPlayback(); } catch (e) {}
    }
  }

  function playLineVoice(opts) {
    var vse = global.VoiceStudioEngine;
    if (!vse || typeof vse.playTextForCharacter !== "function") {
      if (opts && opts.onEnd) opts.onEnd();
      return Promise.resolve(false);
    }
    var chatId = opts && opts.chatId;
    if (!hasCharacterVoice(chatId)) {
      if (opts && opts.onEnd) opts.onEnd();
      return Promise.resolve(false);
    }
    var spoken = cleanDialogueForTts(opts && opts.text);
    if (!spoken) {
      if (opts && opts.onEnd) opts.onEnd();
      return Promise.resolve(false);
    }
    var msgKey = (opts && opts.msgKey) || ("sq_vn_" + chatId + "_" + Date.now());
    try {
      if (opts && opts.onStart) opts.onStart();
      return Promise.resolve(
        vse.playTextForCharacter(spoken, chatId, {
          msgKey: msgKey,
          onEnd: function () {
            if (opts && opts.onEnd) opts.onEnd();
          },
          onError: function (err) {
            if (opts && opts.onError) opts.onError(err);
            if (opts && opts.onEnd) opts.onEnd();
          }
        })
      ).then(function (res) {
        // 兼容未触发 onEnd 回调的 Promise 完成路径
        return res !== false;
      }).catch(function (err) {
        if (opts && opts.onError) opts.onError(err);
        if (opts && opts.onEnd) opts.onEnd();
        return false;
      });
    } catch (e) {
      if (opts && opts.onEnd) opts.onEnd();
      return Promise.resolve(false);
    }
  }

  function prefetchNextMainLine(ctx) {
    var vse = global.VoiceStudioEngine;
    if (!vse || typeof vse.synthesizeForCharacter !== "function") return;
    var chatId = ctx && ctx.chatId;
    if (!hasCharacterVoice(chatId)) return;
    var scriptData = (ctx && ctx.scriptData) || [];
    var idx = (ctx && ctx.currentLineIndex) || 0;
    var charName = (ctx && ctx.charName) || "";
    var theirIdentity = (ctx && ctx.theirIdentity) || "";

    for (var step = 1; step <= 2; step++) {
      var nextLine = scriptData[idx + step];
      if (!nextLine) break;
      if (isMainCharacterLine(nextLine, charName, theirIdentity)) {
        var spoken = cleanDialogueForTts(nextLine.text);
        if (spoken) {
          try {
            vse.synthesizeForCharacter(spoken, chatId).catch(function () {});
          } catch (e) {}
        }
        break;
      }
    }
  }

  // ==================== 3. 菜单内极简语音控制卡片（0 Emoji） ====================
  function VoiceMenuCard(props) {
    var React = global.React;
    if (!React) return null;

    var chatId = props.chatId;
    var chatName = props.chatName || "主角";
    var voiceMode = props.voiceMode || "off";
    var onVoiceModeChange = props.onVoiceModeChange;
    var isVoicePlaying = Boolean(props.isVoicePlaying);
    var canReplayCurrent = Boolean(props.canReplayCurrent);
    var onReplayCurrent = props.onReplayCurrent;
    var configured = hasCharacterVoice(chatId);

    var modes = [
      { key: "auto", label: "自动配音" },
      { key: "manual", label: "仅点播" },
      { key: "off", label: "静音" }
    ];

    return React.createElement(
      "div",
      {
        style: {
          background: "#F9F7F2",
          border: "1px solid #EAE4D8",
          borderRadius: "14px",
          padding: "12px 14px",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px" } },
          React.createElement(
            "svg",
            {
              width: 15,
              height: 15,
              viewBox: "0 0 24 24",
              fill: "none",
              stroke: configured ? "#5A7D6C" : "#9C9486",
              strokeWidth: "1.9",
              strokeLinecap: "round",
              strokeLinejoin: "round"
            },
            React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
            React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" }),
            React.createElement("path", { d: "M18.5 5.5a9 9 0 0 1 0 13" })
          ),
          React.createElement(
            "span",
            { style: { fontSize: "13px", fontWeight: "bold", color: "#4A4E3F" } },
            chatName + " 角色语音"
          )
        ),
        React.createElement(
          "span",
          {
            style: {
              fontSize: "10px",
              padding: "2px 8px",
              borderRadius: "999px",
              fontWeight: "bold",
              background: configured ? "rgba(90, 125, 108, 0.12)" : "rgba(180, 140, 90, 0.14)",
              color: configured ? "#4B6F5E" : "#9A7442"
            }
          },
          configured ? "已同步私聊音色" : "未在私聊配置音色"
        )
      ),
      !configured
        ? React.createElement(
            "div",
            { style: { fontSize: "11px", color: "#8A8275", lineHeight: "1.5" } },
            "请先前往「私聊右上角设置 → 语音工坊」为 " + chatName + " 配置音色，配置完成后三千宇宙会自动同步并支持缓存复用。"
          )
        : React.createElement(
            React.Fragment,
            null,
            React.createElement(
              "div",
              {
                style: {
                  display: "flex",
                  gap: "6px",
                  padding: "3px",
                  borderRadius: "10px",
                  background: "#EFEBE0"
                }
              },
              modes.map(function (m) {
                var active = voiceMode === m.key;
                return React.createElement(
                  "button",
                  {
                    key: m.key,
                    type: "button",
                    onClick: function () {
                      primeAudio();
                      if (m.key === "off") stopStageVoice();
                      if (onVoiceModeChange) onVoiceModeChange(m.key);
                    },
                    style: {
                      flex: 1,
                      padding: "6px 6px",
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
            ),
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
              React.createElement(
                "span",
                { style: { fontSize: "11px", color: "#8A8275" } },
                "仅朗读主角台词，自动跳过旁白与 NPC"
              ),
              canReplayCurrent && React.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () {
                    primeAudio();
                    if (onReplayCurrent) onReplayCurrent();
                  },
                  style: {
                    padding: "4px 10px",
                    borderRadius: "8px",
                    border: "1px solid #C8D8CE",
                    background: "#FFFFFF",
                    color: "#4B6F5E",
                    fontSize: "11px",
                    fontWeight: "bold",
                    cursor: "pointer",
                    flexShrink: 0
                  }
                },
                isVoicePlaying ? "停止朗读" : "重听本句"
              )
            )
          )
    );
  }

  global.SanqianVoiceSpriteEngine = {
    EMOTION_GROUPS: EMOTION_GROUPS,
    isMainCharacterLine: isMainCharacterLine,
    matchMainSprite: matchMainSprite,
    matchNpcSprite: matchNpcSprite,
    resolveStageSprite: resolveStageSprite,
    cleanDialogueForTts: cleanDialogueForTts,
    hasCharacterVoice: hasCharacterVoice,
    loadVoiceMode: loadVoiceMode,
    saveVoiceMode: saveVoiceMode,
    primeAudio: primeAudio,
    stopStageVoice: stopStageVoice,
    playLineVoice: playLineVoice,
    prefetchNextMainLine: prefetchNextMainLine,
    VoiceMenuCard: VoiceMenuCard
  };
})(typeof window !== "undefined" ? window : globalThis);

