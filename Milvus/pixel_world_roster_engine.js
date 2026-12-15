(function (global) {
  "use strict";

  var BINDINGS_STORAGE_KEY = "milvus_pixel_bindings_v1";
  var MAX_ROAMING_NPCS = 16;

  var HAIR_STYLES = ["highBun", "doubleBun", "long", "ponytail"];
  var ROBE_STYLES = ["scholar", "ruqun", "knight"];
  var HATS = ["none", "peach", "scholar", "bamboo"];
  var PROPS = ["none", "fan", "tanghulu"];
  var HAIR_COLORS = ["#2E2220", "#3A2B28", "#261E1D", "#3F302D", "#1F242B"];
  var ROBE_COLORS = ["#8EBBB0", "#DCE8EC", "#F4BEC8", "#E8D49C", "#76997E", "#B6C9D8", "#D9B8A3", "#A7BFA8"];
  var TRIM_COLORS = ["#F2C554", "#6F96A8", "#E07A8E", "#8C5A3C", "#D85A50", "#547C6E", "#C98B6B"];

  function hashSeed(str) {
    var s = String(str || "");
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function cloneJson(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_) {
      return null;
    }
  }

  function buildDefaultOutfitForChar(charId, charName) {
    var h = hashSeed(String(charId || "") + "_" + String(charName || ""));
    return {
      hairStyle: HAIR_STYLES[h % HAIR_STYLES.length],
      hairColor: HAIR_COLORS[(h >>> 3) % HAIR_COLORS.length],
      hat: HATS[(h >>> 6) % HATS.length],
      robeStyle: ROBE_STYLES[(h >>> 9) % ROBE_STYLES.length],
      robeColor: ROBE_COLORS[(h >>> 12) % ROBE_COLORS.length],
      trimColor: TRIM_COLORS[(h >>> 16) % TRIM_COLORS.length],
      prop: PROPS[(h >>> 20) % PROPS.length],
      face: "cute",
      skinColor: "#FDE5CD"
    };
  }

  function loadBindings() {
    var empty = { user: null, chars: {} };
    try {
      var raw = global.localStorage && global.localStorage.getItem(BINDINGS_STORAGE_KEY);
      if (!raw) return empty;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return empty;
      return {
        user: parsed.user && parsed.user.outfit ? parsed.user : null,
        chars: parsed.chars && typeof parsed.chars === "object" ? parsed.chars : {}
      };
    } catch (_) {
      return empty;
    }
  }

  function persistBindings(data) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(data));
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function saveUserBinding(outfit, customSprites) {
    if (!outfit || typeof outfit !== "object") return false;
    var data = loadBindings();
    data.user = {
      outfit: cloneJson(outfit),
      customSprites: Array.isArray(customSprites) ? cloneJson(customSprites) : [],
      updatedAt: Date.now()
    };
    return persistBindings(data);
  }

  function saveCharBinding(charId, charName, outfit, customSprites) {
    var cid = String(charId == null ? "" : charId).trim();
    if (!cid || !outfit || typeof outfit !== "object") return false;
    var data = loadBindings();
    data.chars[cid] = {
      charId: cid,
      charName: String(charName || "").trim(),
      outfit: cloneJson(outfit),
      customSprites: Array.isArray(customSprites) ? cloneJson(customSprites) : [],
      updatedAt: Date.now()
    };
    return persistBindings(data);
  }

  function clearBinding(targetType, charId) {
    var data = loadBindings();
    if (targetType === "user") {
      data.user = null;
    } else {
      var cid = String(charId == null ? "" : charId).trim();
      if (cid && data.chars[cid]) delete data.chars[cid];
    }
    return persistBindings(data);
  }

  function getBindingFor(targetType, charId) {
    var data = loadBindings();
    if (targetType === "user") return data.user;
    var cid = String(charId == null ? "" : charId).trim();
    return (cid && data.chars[cid]) || null;
  }

  function readWorkshopFallbackUser() {
    try {
      if (!global.localStorage) return null;
      var raw = global.localStorage.getItem("celadon_pixel_workshop_v1");
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.outfit || typeof parsed.outfit !== "object") return null;
      var usedIds = {};
      Object.keys(parsed.outfit).forEach(function (k) {
        var v = parsed.outfit[k];
        if (typeof v === "string" && v) usedIds[v] = true;
      });
      var sprites = [];
      if (Array.isArray(parsed.customItems)) {
        parsed.customItems.forEach(function (it) {
          if (!it || !it.id || !usedIds[it.id]) return;
          var px = Array.isArray(it.pixels) ? it.pixels : (Array.isArray(it.frames) && Array.isArray(it.frames[0]) ? it.frames[0] : null);
          if (px) sprites.push({ id: it.id, name: it.name || "", category: it.category || "", pixels: px });
        });
      }
      return { outfit: cloneJson(parsed.outfit), customSprites: sprites };
    } catch (_) {
      return null;
    }
  }

  function buildWorldRosterPayload(characters) {
    var bindings = loadBindings();
    var spriteMap = {};
    var collectSprites = function (arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var sp = arr[i];
        if (!sp || !sp.id) continue;
        var px = Array.isArray(sp.pixels) ? sp.pixels : (Array.isArray(sp.frames) && Array.isArray(sp.frames[0]) ? sp.frames[0] : null);
        if (px) {
          spriteMap[sp.id] = { id: sp.id, name: sp.name || "", category: sp.category || "", pixels: px };
        }
      }
    };

    var userSource = (bindings.user && bindings.user.outfit) ? bindings.user : readWorkshopFallbackUser();
    var userOutfit = userSource && userSource.outfit ? cloneJson(userSource.outfit) : null;
    if (userSource && userSource.customSprites) {
      collectSprites(userSource.customSprites);
    }

    var list = Array.isArray(characters) ? characters.slice() : [];
    // 已捏人绑定的名士优先登场漫游
    list.sort(function (a, b) {
      var aBound = bindings.chars[String(a.idStr || a.id)] ? 1 : 0;
      var bBound = bindings.chars[String(b.idStr || b.id)] ? 1 : 0;
      return bBound - aBound;
    });

    var npcs = [];
    var picked = list.slice(0, MAX_ROAMING_NPCS);
    for (var i = 0; i < picked.length; i++) {
      var ch = picked[i];
      var cid = String(ch.idStr != null ? ch.idStr : ch.id);
      var b = bindings.chars[cid] || null;
      if (b && b.customSprites) collectSprites(b.customSprites);
      npcs.push({
        charId: cid,
        name: String(ch.name || "名士").trim(),
        isBound: !!b,
        outfit: (b && b.outfit) ? cloneJson(b.outfit) : buildDefaultOutfitForChar(cid, ch.name)
      });
    }

    var mergedSprites = Object.keys(spriteMap).map(function (k) { return spriteMap[k]; });
    return {
      userOutfit: userOutfit,
      npcs: npcs,
      customSprites: mergedSprites
    };
  }

  // ===================== 读取「设置-身份配置库」当前激活设定 =====================
  function readActiveUserPersona() {
    try {
      if (!global.localStorage) return null;
      var raw = global.localStorage.getItem("user_personas");
      if (!raw) return null;
      var list = JSON.parse(raw);
      if (!Array.isArray(list) || !list.length) return null;
      var activeId =
        global.localStorage.getItem("active_persona_id") ||
        global.localStorage.getItem("active_user_persona_id") ||
        "";
      var found = null;
      if (activeId) {
        found = list.find(function (p) { return p && String(p.id) === String(activeId); }) || null;
      }
      if (!found) found = list[0];
      if (!found || typeof found !== "object") return null;
      return {
        id: found.id != null ? String(found.id) : "",
        name: String(found.name || "我").trim(),
        gender: String(found.gender || "").trim(),
        age: String(found.age || "").trim(),
        identity: String(found.identity || found.background || found.role || "").trim(),
        personality: String(found.personality || found.desc || found.persona || found.style || "").trim()
      };
    } catch (_) {
      return null;
    }
  }

  function formatUserPersonaForPrompt(persona) {
    if (!persona) return "";
    var lines = ["用户称呼/姓名：" + (persona.name || "我")];
    if (persona.gender) lines.push("性别：" + persona.gender);
    if (persona.age) lines.push("年龄：" + persona.age);
    if (persona.identity) lines.push("身份与背景：" + persona.identity.slice(0, 300));
    if (persona.personality) lines.push("性格与人设：" + persona.personality.slice(0, 360));
    return lines.join("\n");
  }

  function extractCharacterSixDim(raw) {
    if (!raw || typeof raw !== "object") return "";
    var p = raw.profile && typeof raw.profile === "object" ? raw.profile : {};
    var name = raw.name || p.name || "名士";
    var id = raw.id != null ? String(raw.id) : "";
    var mbti = raw.mbti || p.mbti || "";
    var zodiac = raw.zodiac || raw.constellation || p.zodiac || p.constellation || "";
    var speechStyle = raw.speechStyle || raw.languageStyle || p.speechStyle || p.languageStyle || "";
    var personality = raw.personality || raw.traits || p.personality || p.traits || "";
    var background = raw.background || raw.bio || raw.setting || p.background || p.bio || p.setting || "";

    var lines = ["角色姓名与ID：" + name + (id ? "（ID：" + id + "）" : "")];
    if (mbti) lines.push("MBTI 性格类型：" + mbti);
    if (zodiac) lines.push("星座：" + zodiac);
    if (speechStyle) lines.push("语言风格：" + speechStyle);
    if (personality) lines.push("性格特点：" + personality);
    if (background) lines.push("个人背景：" + String(background).slice(0, 500));
    return lines.join("\n");
  }

  function toStorageCharKey(rawCharId) {
    if (typeof rawCharId === "number" && isFinite(rawCharId)) return rawCharId;
    var s = String(rawCharId == null ? "" : rawCharId).trim();
    if (/^\d+$/.test(s)) return Number(s);
    return s;
  }

  async function readRecentChatHistory(rawCharId, limit) {
    var maxItems = limit || 30;
    try {
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.get !== "function") return [];
      var key = toStorageCharKey(rawCharId);
      var rec = await global.chatHistoryStore.get(key);
      if (!rec && typeof key === "number") {
        rec = await global.chatHistoryStore.get(String(key));
      }
      var msgs = Array.isArray(rec) ? rec : (rec && Array.isArray(rec.messages) ? rec.messages : []);
      return msgs.slice(-maxItems);
    } catch (_) {
      return [];
    }
  }

  async function buildWorldBookPrompt(queryText) {
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext(queryText || "江南青瓷街区");
        if (typeof wb === "string" && wb.trim()) return wb.trim().slice(0, 1400);
      }
    } catch (_) {}
    try {
      if (!global.localStorage) return "";
      var rawWb = global.localStorage.getItem("worldBooks") || global.localStorage.getItem("milvus_world_books");
      if (rawWb) {
        var arr = JSON.parse(rawWb);
        if (Array.isArray(arr)) {
          var enabled = arr
            .filter(function (x) { return x && x.enabled !== false && (x.content || x.description); })
            .slice(0, 8)
            .map(function (x) {
              return (x.title || x.name || "世界书") + "：" + String(x.content || x.description).slice(0, 180);
            });
          if (enabled.length) return enabled.join("\n");
        }
      }
    } catch (_) {}
    return "";
  }

  function buildFiveDimNpcPrompt(params) {
    var p = params && typeof params === "object" ? params : {};
    var charName = p.charName || "名士";
    var charProfile = p.charProfile || "";
    var userPersonaText = p.userPersonaText || "";
    var worldBookText = p.worldBookText || "";
    var env = p.env && typeof p.env === "object" ? p.env : {};
    var chatSnippet = p.chatSnippet || "";

    var envLines = [
      "所在街区：" + (env.zone || "青瓷街区"),
      "天时与气象：" + (env.timeLabel || "昼") + " / " + (env.weatherLabel || "晴日")
    ];
    if (env.nearbyLandmarks) envLines.push("附近景致：" + env.nearbyLandmarks);
    if (Array.isArray(env.nearbyChars) && env.nearbyChars.length) {
      envLines.push("附近也在街区漫步的人：" + env.nearbyChars.join("、"));
    }

    var sessionSnippet = p.sessionSnippet || "";
    var userSay = String(p.userSay || "").trim();

    var systemPrompt = [
      "你正在扮演传讯名士「" + charName + "」，此刻正身处《青瓷像素大世界》的江南古风街区中散步，迎面遇见了用户。",
      "请严格结合你的角色配置、用户的身份设定、开启的世界书、当下周围的实景环境，以及你与用户在传讯中的过往聊天上下文，自然地向用户搭话或回应。",
      "要求：仅输出 1~2 句极具活人感的自然口语（20~75 字），不要带引号、不要写动作括号或旁白、不要使用任何 Emoji。",
      "",
      "【一、自身角色配置】",
      charProfile,
      userPersonaText ? ("\n【二、用户当前身份配置库设定】\n" + userPersonaText) : "",
      worldBookText ? ("\n【三、开启的世界书条目】\n" + worldBookText) : "",
      "\n【四、当前周围实景环境】\n" + envLines.join("\n"),
      chatSnippet ? ("\n【五、传讯中与用户的近期聊天上下文】\n" + chatSnippet) : "",
      sessionSnippet ? ("\n【六、刚才在街区面对面的对话】\n" + sessionSnippet) : ""
    ].filter(Boolean).join("\n");

    var userPrompt = userSay
      ? ("用户在「" + (env.zone || "青瓷街区") + "」当面对你说：「" + userSay + "」。请以你的口吻自然回应。")
      : ("用户刚刚在「" + (env.zone || "青瓷街区") + "」走到你身边与你打招呼，请结合眼前环境与你们的关系，用你的口吻说一句此刻想说的话。");
    return { systemPrompt: systemPrompt, userPrompt: userPrompt };
  }

  async function generateNpcDialogue(charItem, envContext, userSay, sessionTurns) {
    var env = envContext && typeof envContext === "object" ? envContext : {};
    var charName = (charItem && charItem.name) || env.charName || "名士";
    var zone = env.zone || "青瓷街区";
    var timeLabel = env.timeLabel || "昼";
    var weatherLabel = env.weatherLabel || "晴日";

    if (typeof global.sendToLLM !== "function" || !charItem || !charItem.raw) {
      return userSay
        ? ("听你这么一说，倒叫我在这「" + zone + "」里更觉有兴致了。")
        : ("这「" + zone + "」" + timeLabel + "时" + weatherLabel + "景正好，倒没想到会在此处遇见你。");
    }

    var charProfile = extractCharacterSixDim(charItem.raw);
    var userPersona = readActiveUserPersona();
    var userPersonaText = formatUserPersonaForPrompt(userPersona);
    var wbText = await buildWorldBookPrompt(zone + " " + charName + " " + (env.nearbyLandmarks || "") + " " + (userSay || ""));
    var recentMsgs = await readRecentChatHistory(charItem.id, 30);
    var chatSnippet = recentMsgs
      .slice(-14)
      .map(function (m) {
        var who = m && m.sender === "user" ? ((userPersona && userPersona.name) || "用户") : charName;
        var txt = (m && (m.text || m.content)) || "";
        if (m && m.type === "pixel_world_card" && typeof global.formatPixelWorldCardForLLM === "function") {
          txt = global.formatPixelWorldCardForLLM(m);
        }
        return who + "：" + String(txt).replace(/\s+/g, " ").slice(0, 90);
      })
      .filter(Boolean)
      .join("\n");

    var sessionSnippet = Array.isArray(sessionTurns) && sessionTurns.length
      ? sessionTurns.slice(-6).map(function (t) {
          var who = t.role === "user" ? ((userPersona && userPersona.name) || "用户") : charName;
          return who + "：" + String(t.text || "").slice(0, 90);
        }).join("\n")
      : "";

    var built = buildFiveDimNpcPrompt({
      charName: charName,
      charProfile: charProfile,
      userPersonaText: userPersonaText,
      worldBookText: wbText,
      env: env,
      chatSnippet: chatSnippet,
      sessionSnippet: sessionSnippet,
      userSay: userSay || ""
    });

    var callHostLLM = function (msgs, cfg) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        var done = function (val) {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        var fail = function (err) {
          if (settled) return;
          settled = true;
          reject(err);
        };
        try {
          var ret = global.sendToLLM(
            msgs,
            cfg,
            function (fullText) { done(fullText); },
            function (err) { fail(err); }
          );
          if (ret && typeof ret.then === "function") {
            ret.then(function (val) {
              if (val !== undefined && val !== null && val !== "") done(val);
            }).catch(fail);
          } else if (ret !== undefined && ret !== null && ret !== "") {
            done(ret);
          }
        } catch (e) {
          fail(e);
        }
      });
    };

    var reply = await callHostLLM(
      [
        { role: "system", content: built.systemPrompt },
        { role: "user", content: built.userPrompt }
      ],
      { temperature: 0.85, max_tokens: 160 }
    );

    var text = "";
    if (typeof reply === "string") {
      text = reply;
    } else if (reply && typeof reply === "object") {
      text =
        reply.content ||
        reply.text ||
        (reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content) ||
        "";
    }
    text = String(text || "").replace(/^["“「『]+|["”」』]+$/g, "").trim();
    if (!text) {
      text = "此刻「" + zone + "」风清景明，既然碰上了，不如一道再走几步。";
    }
    return text.slice(0, 140);
  }

  global.PixelWorldRosterEngine = {
    BINDINGS_STORAGE_KEY: BINDINGS_STORAGE_KEY,
    loadBindings: loadBindings,
    saveUserBinding: saveUserBinding,
    saveCharBinding: saveCharBinding,
    clearBinding: clearBinding,
    getBindingFor: getBindingFor,
    buildDefaultOutfitForChar: buildDefaultOutfitForChar,
    buildWorldRosterPayload: buildWorldRosterPayload,
    readActiveUserPersona: readActiveUserPersona,
    buildFiveDimNpcPrompt: buildFiveDimNpcPrompt,
    generateNpcDialogue: generateNpcDialogue
  };
})(typeof window !== "undefined" ? window : globalThis);

