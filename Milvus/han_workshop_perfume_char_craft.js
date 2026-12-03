/**
 * Milvus/han_workshop_perfume_char_craft.js (v1.0)
 * 「东汉工坊 · 东汉调香台」名士亲手调香独立引擎（零 Emoji，零入侵 app.min.js）
 *
 * 核心职责：
 *  1. 采集传讯名士七维上下文（6维人设 + 身份配置 + 情侣空间 + 世界书 + 严格新版记忆胶囊 CompanionMemoryEngine + 近 15 条传讯）
 *  2. 动态读取 tiaoxiang 真实香料库（mats）与 3D 瓶型枚举（options）
 *  3. 三层容错 JSON 解析器（直接解析 -> 括号栈/裸换行修复 -> 逐字段抢救）
 *  4. 香方与瓶身参数严格归一化，防幻觉香料、防超限滴数、自动避开已有重复配方
 *  5. 调用 TX.bench.handle('seal', ...) 真正落架 3D 香瓶并写入独立 IndexedDB，支持品香二次回应
 * 导出：window.HanWorkshopPerfumeCharCraft
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_PERFUME_CHAR_CRAFT_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_PERFUME_CHAR_CRAFT_LOADED__ = true;

  // ==========================================
  // 1. 三层容错 JSON 解析器
  // ==========================================
  function repairJsonText(str) {
    var out = "";
    var inStr = false;
    var esc = false;
    var stack = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inStr) {
        if (esc) {
          out += ch;
          esc = false;
        } else if (ch === "\\") {
          out += ch;
          esc = true;
        } else if (ch === "\"") {
          out += ch;
          inStr = false;
        } else if (ch === "\n") {
          out += "\\n";
        } else if (ch === "\r") {
          out += "\\r";
        } else if (ch === "\t") {
          out += "\\t";
        } else {
          out += ch;
        }
      } else {
        if (ch === "\"") {
          if (stack.length > 0 && stack[stack.length - 1] === "[") {
            var rest = str.slice(i);
            if (/^"[A-Za-z_][A-Za-z0-9_]*"\s*:/.test(rest)) {
              var trimmed = out.replace(/\s+$/, "");
              if (trimmed.charAt(trimmed.length - 1) === ",") {
                var lastComma = out.lastIndexOf(",");
                out = out.slice(0, lastComma) + "]" + out.slice(lastComma);
              } else {
                out += "],";
              }
              stack.pop();
            }
          }
          out += ch;
          inStr = true;
        } else {
          if (ch === "{" || ch === "[") stack.push(ch);
          else if ((ch === "}" && stack[stack.length - 1] === "{") || (ch === "]" && stack[stack.length - 1] === "[")) {
            stack.pop();
          }
          out += ch;
        }
      }
    }
    if (inStr) out += "\"";
    out = out.replace(/,\s*([}\]])/g, "$1");
    while (stack.length > 0) {
      var top = stack.pop();
      out += (top === "[" ? "]" : "}");
    }
    return out;
  }

  function rescueJsonFields(str) {
    var result = {};
    var found = 0;
    var strKeys = ["introNote", "name", "verdict", "reply", "moodTag", "shape", "capKind", "cap", "labK", "paper", "accent"];
    for (var i = 0; i < strKeys.length; i++) {
      var k = strKeys[i];
      var re = new RegExp('"' + k + '"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"');
      var m = str.match(re);
      if (m && m[1] !== undefined) {
        try { result[k] = JSON.parse('"' + m[1].replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'); }
        catch (_) { result[k] = m[1]; }
        found++;
      }
    }
    var arrKeys = ["smell", "stepLines"];
    for (var j = 0; j < arrKeys.length; j++) {
      var ak = arrKeys[j];
      var are = new RegExp('"' + ak + '"\\s*:\\s*\\[([\\s\\S]*?)(?:\\]|(?=,\\s*"[A-Za-z_][A-Za-z0-9_]*"\\s*:))');
      var am = str.match(are);
      if (am && am[1]) {
        var items = [];
        var ire = /"((?:\\.|[^"\\])*)"/g;
        var im;
        while ((im = ire.exec(am[1])) !== null) {
          try { items.push(JSON.parse('"' + im[1].replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"')); }
          catch (_) { items.push(im[1]); }
        }
        if (items.length > 0) {
          result[ak] = items;
          found++;
        }
      }
    }
    var recMatch = str.match(/"recipe"\s*:\s*\{([^}]*)\}/);
    if (recMatch && recMatch[1]) {
      var recObj = {};
      var kvRe = /"([^"]+)"\s*:\s*(\d+(?:\.\d+)?)/g;
      var km;
      while ((km = kvRe.exec(recMatch[1])) !== null) {
        recObj[km[1]] = Number(km[2]);
      }
      if (Object.keys(recObj).length > 0) {
        result.recipe = recObj;
        found++;
      }
    }
    return found > 0 ? result : null;
  }

  function parseJsonObjectSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    if (!cleaned) return null;
    try {
      var d = JSON.parse(cleaned);
      if (d && typeof d === "object" && !Array.isArray(d)) return d;
    } catch (_) {}
    var firstBrace = cleaned.indexOf("{");
    var lastBrace = cleaned.lastIndexOf("}");
    var slice = firstBrace >= 0 ? (lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned.slice(firstBrace)) : cleaned;
    try {
      var p = JSON.parse(slice);
      if (p && typeof p === "object" && !Array.isArray(p)) return p;
    } catch (_) {}
    try {
      var r = JSON.parse(repairJsonText(slice));
      if (r && typeof r === "object" && !Array.isArray(r)) return r;
    } catch (_) {}
    return rescueJsonFields(slice);
  }

  // ==========================================
  // 2. 七维角色上下文采集（严格新版记忆胶囊）
  // ==========================================
  function getActiveUserPersona() {
    try {
      var activeId = global.localStorage && global.localStorage.getItem("t8_active_user_persona_id");
      var list = JSON.parse((global.localStorage && global.localStorage.getItem("t8_user_personas")) || "[]");
      if (Array.isArray(list) && list.length) {
        var found = activeId ? list.find(function (x) { return String(x.id) === String(activeId); }) : list[0];
        if (found) return { name: found.name || "知音", identity: found.identity || found.bio || "" };
      }
      var fallbackName = (global.localStorage && (global.localStorage.getItem("t8_user_name") || global.localStorage.getItem("user_name"))) || "知音";
      return { name: fallbackName, identity: "" };
    } catch (_) {
      return { name: "知音", identity: "" };
    }
  }

  async function collectFullCharacterContext(charObj) {
    var c = charObj || { id: "local", name: "调香名士", profile: {} };
    var p = c.profile || c;
    var userP = getActiveUserPersona();

    var coupleHint = "";
    try {
      var cp = JSON.parse((global.localStorage && global.localStorage.getItem("t8_couple_space_state")) || "null");
      if (cp && (String(cp.partnerId || cp.charId || "") === String(c.id) || cp.partnerName === c.name)) {
        coupleHint = "你们已缔结亲密伴侣关系" + (cp.days ? "（相伴" + cp.days + "日）" : "") + "。";
      }
    } catch (_) {}

    var worldBookText = "";
    try {
      var books = JSON.parse((global.localStorage && global.localStorage.getItem("t8_world_books")) || "[]");
      if (Array.isArray(books)) {
        var activeBooks = books.filter(function (b) { return b && b.enabled !== false && (b.global || String(b.charId || "") === String(c.id)); });
        worldBookText = activeBooks.map(function (b) {
          return String(b.title || "") + "：" + String(b.content || b.text || "").slice(0, 140);
        }).filter(Boolean).slice(0, 3).join("\n");
      }
    } catch (_) {}

    var memoryCapsuleText = "";
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(c.id));
        if (Array.isArray(caps) && caps.length) {
          var pinned = caps.filter(function (x) { return x && x.pinned; });
          var normal = caps.filter(function (x) { return x && !x.pinned; }).slice(0, 5);
          memoryCapsuleText = pinned.concat(normal).slice(0, 7).map(function (x) {
            return String(x.content || x.summary || x.text || "").trim();
          }).filter(Boolean).join("；").slice(0, 480);
        }
      }
    } catch (_) {}

    var recentChatText = "";
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var histRes = await global.chatHistoryStore.getMessages(c.id);
        var msgs = (histRes && Array.isArray(histRes.messages)) ? histRes.messages : (Array.isArray(histRes) ? histRes : []);
        recentChatText = msgs.slice(-15).map(function (m) {
          var txt = String(m && (m.text || m.content) || "").replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]").trim();
          if (!txt) return "";
          return (m.isMe ? userP.name : c.name) + "：" + txt.slice(0, 70);
        }).filter(Boolean).join("\n").slice(0, 680);
      }
    } catch (_) {}

    return {
      charObj: {
        id: c.id,
        name: c.name || "名士",
        mbti: p.mbti || "",
        zodiac: p.zodiac || "",
        languageStyle: p.languageStyle || p.speechStyle || "",
        personality: p.personality || "",
        background: p.background || ""
      },
      userPersona: userP,
      coupleHint: coupleHint,
      worldBookText: worldBookText,
      memoryCapsuleText: memoryCapsuleText,
      recentChatText: recentChatText
    };
  }

  function buildSystemPrompt(ctx) {
    var c = ctx.charObj;
    var u = ctx.userPersona;
    var six = ["- 角色姓名：" + c.name];
    if (c.mbti) six.push("- MBTI：" + c.mbti);
    if (c.zodiac) six.push("- 星座：" + c.zodiac);
    if (c.languageStyle) six.push("- 语言风格（必须严格遵从）：" + String(c.languageStyle).slice(0, 240));
    if (c.personality) six.push("- 性格特点：" + String(c.personality).slice(0, 200));
    if (c.background) six.push("- 个人背景：" + String(c.background).slice(0, 220));

    return [
      "你现在就是「" + c.name + "」，此刻正与「" + u.name + "」在东汉工坊「东汉调香台」里，由你亲手为对方调制一瓶独一无二的专属香水。",
      "【你的 6 维设定（最高优先级，严禁 OOC 或官腔套话）】\n" + six.join("\n"),
      "【收香之人】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : ""),
      ctx.coupleHint ? "【亲密关系】" + ctx.coupleHint : "",
      ctx.worldBookText ? "【世界书】\n" + ctx.worldBookText : "",
      ctx.memoryCapsuleText ? "【记忆胶囊】\n" + ctx.memoryCapsuleText : "",
      ctx.recentChatText ? "【近期传讯往来】\n" + ctx.recentChatText : "",
      "【调香准则】\n1. 严格结合你对对方的情感温度、记忆与审美挑料：前调轻盈起韵、中调承接心意、尾调留香贴肤，绝不敷衍。\n2. 全程禁止任何 Emoji；严格只输出合法纯 JSON 对象，不要 Markdown 代码块或多余解释。"
    ].filter(Boolean).join("\n\n");
  }

  // ==========================================
  // 3. 真实香料/瓶型归一化与防重配方
  // ==========================================
  function pickMaterialPalette(matsList) {
    var byLayer = { "前": [], "中": [], "尾": [] };
    (matsList || []).forEach(function (m) {
      if (!m || !m.name) return;
      var layer = m.layer || m["层"] || "中";
      if (!byLayer[layer]) byLayer[layer] = [];
      byLayer[layer].push(m.name);
    });
    var sample = function (arr, maxN) {
      if (arr.length <= maxN) return arr.slice();
      var step = arr.length / maxN;
      var out = [];
      for (var i = 0; i < maxN; i++) out.push(arr[Math.floor(i * step)]);
      return out;
    };
    return {
      top: sample(byLayer["前"], 22),
      mid: sample(byLayer["中"], 24),
      base: sample(byLayer["尾"], 22)
    };
  }

  function normalizePerfumeRecipe(rawRec, matsList) {
    var validNames = (matsList || []).map(function (m) { return m && (m.name || m["名"]); }).filter(Boolean);
    var validSet = {};
    validNames.forEach(function (n) { validSet[n] = true; });

    var resolveName = function (rawKey) {
      var k = String(rawKey || "").trim();
      if (!k) return "";
      if (validSet[k]) return k;
      // 模糊子串匹配（防止模型多写了“精油/香精”后缀）
      var stripped = k.replace(/(?:精油|原精|香精|提取物|净油|木|花)?$/, "");
      for (var i = 0; i < validNames.length; i++) {
        if (validNames[i] === stripped || validNames[i].indexOf(k) >= 0 || k.indexOf(validNames[i]) >= 0) {
          return validNames[i];
        }
      }
      return "";
    };

    var out = {};
    var entries = [];
    if (rawRec && typeof rawRec === "object" && !Array.isArray(rawRec)) {
      Object.keys(rawRec).forEach(function (k) {
        entries.push([k, rawRec[k]]);
      });
    } else if (Array.isArray(rawRec)) {
      rawRec.forEach(function (item) {
        if (typeof item === "string") entries.push([item, 3]);
        else if (item && typeof item === "object") entries.push([item.name || item.id, item.drops || item.d || 3]);
      });
    }

    var count = 0;
    for (var idx = 0; idx < entries.length && count < 6; idx++) {
      var resolved = resolveName(entries[idx][0]);
      if (!resolved || out[resolved]) continue;
      var drops = Math.max(1, Math.min(8, Math.round(Number(entries[idx][1]) || 3)));
      out[resolved] = drops;
      count++;
    }

    // 兜底补齐至少 3 味（前/中/尾各取合法料），确保物理引擎稳定
    var defaults = ["佛手柑", "白茶", "雪松", "桂花", "沉香", "白麝香"];
    for (var d = 0; d < defaults.length && Object.keys(out).length < 3; d++) {
      var cand = resolveName(defaults[d]);
      if (cand && !out[cand]) out[cand] = 3;
    }
    for (var v = 0; v < validNames.length && Object.keys(out).length < 3; v++) {
      if (!out[validNames[v]]) out[validNames[v]] = 3;
    }
    return out;
  }

  function normalizeBottleSpec(rawSpec, bottleOptions) {
    var o = bottleOptions || {};
    var rs = (rawSpec && typeof rawSpec === "object") ? rawSpec : {};
    var shapes = Object.keys(o.shapes || {});
    var caps = Object.keys(o.caps || {});
    var tones = Object.keys(o.tones || {});
    var labels = Object.keys(o.labels || {});
    var accents = Array.isArray(o.accents) ? o.accents : [];

    var shape = (rs.shape && o.shapes && o.shapes[rs.shape]) ? rs.shape : (shapes.indexOf("square") >= 0 ? "square" : (shapes[0] || "square"));
    var capKind = (rs.capKind && o.caps && o.caps[rs.capKind]) ? rs.capKind : (caps.indexOf("facet") >= 0 ? "facet" : (caps[0] || "ball"));
    var cap = (rs.cap && o.tones && o.tones[rs.cap]) ? rs.cap : (tones[0] || "gold");
    var labK = (rs.labK && o.labels && o.labels[rs.labK]) ? rs.labK : (labels[0] || "rect");
    var papList = (o.labels && o.labels[labK] && Array.isArray(o.labels[labK].pap)) ? o.labels[labK].pap : ["cream"];
    var paper = (rs.paper && papList.indexOf(rs.paper) >= 0) ? rs.paper : papList[0];
    var accent = (rs.accent && accents.indexOf(rs.accent) >= 0) ? rs.accent : (accents[0] || "#B89368");

    var spec = { shape: shape, capKind: capKind, cap: cap, labK: labK, paper: paper, accent: accent };
    if (rs.deco && o.decos && o.decos[rs.deco]) spec.deco = rs.deco;
    return spec;
  }

  function sanitizePerfumeName(rawName, charName) {
    var s = String(rawName || "")
      .replace(/[《》「」『』"'`]/g, "")
      .replace(/\s+/g, "")
      .trim()
      .slice(0, 8);
    return s || (String(charName || "名士").slice(0, 2) + "私调");
  }

  async function invokeLlm(systemPrompt, userPrompt, customLlmFn) {
    if (typeof customLlmFn === "function") {
      return String((await customLlmFn([
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ])) || "");
    }
    if (typeof global.sendToLLM !== "function") {
      throw new Error("主程序未配置 AI 接口");
    }
    return await new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error("名士调香响应超时"));
      }, 90000);
      try {
        global.sendToLLM(
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          { disableMCP: true, temperature: 0.85, top_p: 0.92, max_tokens: 1600 },
          function (reply) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(String(reply || ""));
          },
          function (err) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            reject(err instanceof Error ? err : new Error(String(err || "模型调用失败")));
          }
        );
      } catch (e) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(e);
        }
      }
    });
  }

  // ==========================================
  // 4. 名士亲手调香主流程 + 真·3D 落架封瓶
  // ==========================================
  async function generateCharacterPerfumePlan(opts) {
    var o = opts || {};
    var bench = o.bench || (global.TiaoXiang && global.TiaoXiang.bench);
    if (!bench || typeof bench.handle !== "function") {
      throw new Error("调香台引擎尚未就绪，请稍候重试");
    }
    var ctx = await collectFullCharacterContext(o.charObj);
    var matsRes = await bench.handle("mats", "GET");
    var optsRes = await bench.handle("options", "GET");
    var matsList = (matsRes && matsRes.body && Array.isArray(matsRes.body.mats)) ? matsRes.body.mats : [];
    var bottleOpts = (optsRes && optsRes.body) ? optsRes.body : {};
    var palette = pickMaterialPalette(matsList);

    var shapeKeys = Object.keys(bottleOpts.shapes || {}).slice(0, 14).join(" / ");
    var capKeys = Object.keys(bottleOpts.caps || {}).slice(0, 14).join(" / ");
    var toneKeys = Object.keys(bottleOpts.tones || {}).slice(0, 10).join(" / ");
    var labelKeys = Object.keys(bottleOpts.labels || {}).slice(0, 8).join(" / ");

    var userPrompt = [
      "【任务：你亲手为「" + ctx.userPersona.name + "」调制一瓶专属香水】",
      o.themeHint ? ("对方给出的灵感要求：「" + String(o.themeHint).trim().slice(0, 80) + "」") : "对方请你自由发挥，按你对 TA 的心意与审美选料定调。",
      "【可用真实香料名（必须严格从下方挑选 3~5 味，每味滴数 1~6）】",
      "- 前调可选：" + palette.top.join("、"),
      "- 中调可选：" + palette.mid.join("、"),
      "- 尾调可选：" + palette.base.join("、"),
      "【3D 瓶身外观合法枚举】",
      "- shape（瓶身）：" + shapeKeys,
      "- capKind（瓶盖）：" + capKeys,
      "- cap（盖色）：" + toneKeys,
      "- labK（标贴）：" + labelKeys,
      '请严格只输出一个合法 JSON 对象：{"introNote":"20~55字开场白","name":"2~8字香水名","recipe":{"香料名1":3,"香料名2":4,"香料名3":4,"香料名4":3},"spec":{"shape":"合法瓶身","capKind":"合法瓶盖","cap":"合法盖色","labK":"合法标贴"},"smell":["前调气味描写(15~40字)","中调气味描写(15~40字)","尾调气味描写(15~40字)"],"verdict":"30~70字名士亲笔香评与赠言","stepLines":["第1步择料定调台词(20~50字)","第2步滴定试香台词(20~50字)","第3步择瓶封存台词(20~50字)"]}'
    ].join("\n");

    var raw = await invokeLlm(buildSystemPrompt(ctx), userPrompt, o.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};

    var rec = normalizePerfumeRecipe(parsed.recipe, matsList);
    var spec = normalizeBottleSpec(parsed.spec || parsed, bottleOpts);
    var name = sanitizePerfumeName(parsed.name, ctx.charObj.name);

    // 通过真实物理引擎试香；若与架上已有配方重复，自动微调 1 滴保证独一无二
    var smellRes = await bench.handle("smell", "POST", { rec: rec });
    var smellBody = (smellRes && smellRes.body) || {};
    if (smellBody && smellBody.dup) {
      var keys = Object.keys(rec);
      for (var kIdx = 0; kIdx < keys.length; kIdx++) {
        var bumpKey = keys[kIdx];
        rec[bumpKey] = rec[bumpKey] < 8 ? rec[bumpKey] + 1 : Math.max(1, rec[bumpKey] - 1);
        smellRes = await bench.handle("smell", "POST", { rec: rec });
        smellBody = (smellRes && smellRes.body) || {};
        if (!smellBody || !smellBody.dup) break;
      }
    }

    var fallbackLines = Array.isArray(smellBody.lines) ? smellBody.lines : ["初闻清冽微亮", "中段温润沉静", "余韵绵长贴肤"];
    var smell = (Array.isArray(parsed.smell) && parsed.smell.length >= 3)
      ? parsed.smell.slice(0, 3).map(function (s, idx) { return String(s || fallbackLines[idx] || "").trim().slice(0, 100); })
      : fallbackLines.slice(0, 3);

    var stepLines = (Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 3)
      ? parsed.stepLines.slice(0, 3).map(function (s) { return String(s || "").trim().slice(0, 90); })
      : [
          "先从香架上挑出这几味合你性子的香料。",
          "逐滴入瓶试过气韵，前中尾三段衔接得刚好。",
          "选了这只瓶子封存，以后喷在腕间便是你的专属余香。"
        ];

    return {
      charId: ctx.charObj.id,
      charName: ctx.charObj.name,
      introNote: String(parsed.introNote || ("既然来了调香台，这瓶香便由我亲手为你调。")).trim().slice(0, 90),
      name: name,
      recipe: rec,
      ingredients: Object.keys(rec),
      spec: spec,
      smell: smell,
      verdict: String(parsed.verdict || smellBody.verdict || "前中尾三调分明，留香温润贴肤。").trim().slice(0, 110),
      stepLines: stepLines,
      lasts: String(smellBody.lasts || "留香约三四个时辰"),
      stages: Array.isArray(smellBody.stages) ? smellBody.stages : [25, 110, 240]
    };
  }

  async function sealCharacterPerfumePlan(plan, benchRef) {
    var bench = benchRef || (global.TiaoXiang && global.TiaoXiang.bench);
    if (!bench || typeof bench.handle !== "function") {
      throw new Error("调香台引擎尚未就绪");
    }
    var p = plan || {};
    var res = await bench.handle("seal", "POST", {
      rec: p.recipe,
      name: p.name,
      spec: p.spec,
      src: String(p.charName || "名士") + "所调",
      craftedBy: {
        charId: String(p.charId || ""),
        charName: String(p.charName || "名士")
      },
      lines: p.smell,
      verdict: p.verdict,
      review: p.verdict
    });
    if (!res || res.status !== 200 || !res.body || res.body.ok === false) {
      throw new Error((res && res.body && res.body.error) || "封瓶落架失败");
    }
    return {
      ok: true,
      id: res.body.id,
      name: res.body.name,
      bottle: res.body.bottle
    };
  }

  async function replyToUserSmellFeedback(opts) {
    var o = opts || {};
    var ctx = await collectFullCharacterContext(o.charObj);
    var userPrompt = [
      "【品香回函】你刚亲手为「" + ctx.userPersona.name + "」调制了香水《" + String(o.bottleName || "私调之香") + "》，对方闻过之后说：「" + String(o.userFeedback || "很好闻") + "」",
      '请用本人真实口吻简短回应（20~65字），严格返回纯 JSON：{"reply":"回应台词","moodTag":"2~5字心境"}'
    ].join("\n");
    var raw = await invokeLlm(buildSystemPrompt(ctx), userPrompt, o.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      reply: String(parsed.reply || "你喜欢这抹味道便好，下回再为你试一味新香。").trim().slice(0, 120),
      moodTag: String(parsed.moodTag || "眉眼微暖").trim().slice(0, 10)
    };
  }

  global.HanWorkshopPerfumeCharCraft = {
    version: "1.0.0",
    parseJsonObjectSafe: parseJsonObjectSafe,
    normalizePerfumeRecipe: normalizePerfumeRecipe,
    normalizeBottleSpec: normalizeBottleSpec,
    collectFullCharacterContext: collectFullCharacterContext,
    generateCharacterPerfumePlan: generateCharacterPerfumePlan,
    sealCharacterPerfumePlan: sealCharacterPerfumePlan,
    replyToUserSmellFeedback: replyToUserSmellFeedback
  };
})(typeof window !== "undefined" ? window : globalThis);

