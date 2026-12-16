(function (global) {
  "use strict";

  var STORAGE_KEY = "milvus_pixel_plugins_v1";
  var STYLE_ID = "milvus-pixel-plugin-style";

  var ALLOWED_CMDS = [
    "jump", "spin", "sit", "sleep", "dance", "bow",
    "walkTo", "bubble", "aiTalk", "fx", "sfx"
  ];
  var ALLOWED_FX = ["hearts", "notes", "petals", "sparkle", "steam", "zzz"];
  var ALLOWED_SFX = ["click", "talk", "save"];
  var ALLOWED_LANDMARKS = ["tea_table", "pavilion", "gazebo", "stall", "bamboo", "rockery", "desk"];

  var BUILTIN_PLUGINS = [
    {
      id: "plugin_waterside_tea",
      name: "临水品茗",
      author: "青瓷内置",
      scope: "world",
      enabled: true,
      builtin: true,
      description: "点击露天茶桌时坐下品茶并飘茶烟，漫游名士路过也会小憩品茗",
      actions: [
        {
          id: "act_sip_tea",
          label: "坐下品茶",
          steps: [
            { cmd: "sit", durationMs: 3600 },
            { cmd: "fx", kind: "steam", count: 6 },
            { cmd: "bubble", text: "明前新茶，清香扑鼻~", durationMs: 3600 },
            { cmd: "sfx", name: "talk" }
          ]
        }
      ],
      interactions: [
        { targetType: "landmark", targetId: "tea_table", trigger: "tap", npcAuto: true, offsetX: 0, offsetY: 12, actionId: "act_sip_tea" }
      ]
    },
    {
      id: "plugin_han_dance",
      name: "古风作揖与起舞",
      author: "青瓷内置",
      scope: "both",
      enabled: true,
      builtin: true,
      description: "新增「古风作揖」与「翩然起舞」两个快捷动作，室内外皆可随时施展",
      actions: [
        {
          id: "act_han_bow",
          label: "古风作揖",
          steps: [
            { cmd: "bow", durationMs: 1400 },
            { cmd: "fx", kind: "sparkle", count: 5 },
            { cmd: "bubble", text: "有礼了，今日风光甚好！", durationMs: 2800 },
            { cmd: "sfx", name: "talk" }
          ]
        },
        {
          id: "act_han_dance",
          label: "翩然起舞",
          steps: [
            { cmd: "dance", durationMs: 2800 },
            { cmd: "fx", kind: "notes", count: 7 },
            { cmd: "spin", turns: 1 },
            { cmd: "jump", power: 2.6, times: 1 },
            { cmd: "bubble", text: "清风入袖，不自觉便起舞了~", durationMs: 3200 }
          ]
        }
      ],
      interactions: []
    },
    {
      id: "plugin_pet_cat",
      name: "逗猫撸宠",
      author: "青瓷内置",
      scope: "both",
      enabled: true,
      builtin: true,
      description: "点击街区或室内的小猫摆件时欢快蹦跳冒爱心，名士路过也会驻足逗猫",
      actions: [
        {
          id: "act_pet_cat",
          label: "逗猫撸宠",
          steps: [
            { cmd: "bow", durationMs: 1200 },
            { cmd: "fx", kind: "hearts", count: 6 },
            { cmd: "bubble", text: "小猫真乖，来蹭蹭~", durationMs: 3000 },
            { cmd: "sfx", name: "talk" }
          ]
        }
      ],
      interactions: [
        { targetType: "placed", targetId: "sp_cat", trigger: "tap", npcAuto: true, offsetX: 0, offsetY: 12, actionId: "act_pet_cat" },
        { targetType: "placed", targetId: "tpl_cat", trigger: "tap", npcAuto: false, offsetX: 0, offsetY: 10, actionId: "act_pet_cat" }
      ]
    },
    {
      id: "plugin_calligraphy",
      name: "画案赏墨",
      author: "青瓷内置",
      scope: "world",
      enabled: true,
      builtin: true,
      description: "点击丹青花海的书画长案时驻足挥毫，漫游名士路过也会吟诗点评",
      actions: [
        {
          id: "act_calligraphy",
          label: "挥毫题诗",
          steps: [
            { cmd: "bow", durationMs: 1000 },
            { cmd: "fx", kind: "petals", count: 8 },
            { cmd: "bubble", text: "落花入砚，正宜题诗一首。", durationMs: 3600 },
            { cmd: "sfx", name: "save" }
          ]
        }
      ],
      interactions: [
        { targetType: "landmark", targetId: "desk", trigger: "tap", npcAuto: true, offsetX: 0, offsetY: 12, actionId: "act_calligraphy" }
      ]
    },
    {
      id: "plugin_bamboo_nap",
      name: "竹林打盹",
      author: "青瓷内置",
      scope: "both",
      enabled: true,
      builtin: true,
      description: "随时席地打盹冒 Zzz 气泡，点击水上凉亭也能小憩片刻",
      actions: [
        {
          id: "act_take_nap",
          label: "席地打盹",
          steps: [
            { cmd: "sleep", durationMs: 4800 },
            { cmd: "fx", kind: "zzz", count: 5 },
            { cmd: "bubble", text: "风太舒服了，先眯一小会儿...", durationMs: 3400 }
          ]
        }
      ],
      interactions: [
        { targetType: "landmark", targetId: "gazebo", trigger: "tap", npcAuto: true, offsetX: 0, offsetY: 14, actionId: "act_take_nap" }
      ]
    }
  ];

  function cloneJson(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (_) { return null; }
  }

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  // ===================== 1. 严格安全 Schema 校验与清洗 =====================
  function validateAndNormalizePlugin(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: "插件必须是 JSON 对象格式" };
    }
    var name = String(raw.name || "").trim();
    if (!name) return { ok: false, error: "缺少插件名称（name 字段）" };

    var id = String(raw.id || ("plg_" + Date.now() + "_" + Math.floor(Math.random() * 1000)))
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 48);
    var scope = (raw.scope === "world" || raw.scope === "workshop" || raw.scope === "both") ? raw.scope : "both";
    var author = String(raw.author || "自定义").trim().slice(0, 24);
    var description = String(raw.description || "").trim().slice(0, 120);

    var rawActions = Array.isArray(raw.actions) ? raw.actions : [];
    var actions = [];
    var actionIdSet = {};

    for (var i = 0; i < Math.min(rawActions.length, 10); i++) {
      var a = rawActions[i];
      if (!a || typeof a !== "object") continue;
      var aid = String(a.id || ("act_" + i)).trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 36);
      var alabel = String(a.label || a.name || "自定义动作").trim().slice(0, 16);
      var rawSteps = Array.isArray(a.steps) ? a.steps : [];
      var steps = [];
      for (var j = 0; j < Math.min(rawSteps.length, 20); j++) {
        var st = rawSteps[j];
        if (!st || typeof st !== "object") continue;
        var cmd = String(st.cmd || "").trim();
        if (ALLOWED_CMDS.indexOf(cmd) < 0) continue;
        var cleanStep = { cmd: cmd };
        if (cmd === "jump") {
          cleanStep.power = clampNum(st.power, 1.2, 4.5, 2.6);
          cleanStep.times = Math.round(clampNum(st.times, 1, 3, 1));
        } else if (cmd === "spin") {
          cleanStep.turns = Math.round(clampNum(st.turns, 1, 3, 1));
        } else if (cmd === "sit" || cmd === "sleep" || cmd === "dance" || cmd === "bow") {
          cleanStep.durationMs = Math.round(clampNum(st.durationMs, 400, 12000, 2400));
        } else if (cmd === "walkTo") {
          cleanStep.dx = Math.round(clampNum(st.dx, -80, 80, 0));
          cleanStep.dy = Math.round(clampNum(st.dy, -80, 80, 0));
        } else if (cmd === "bubble") {
          cleanStep.text = String(st.text || "").trim().slice(0, 48);
          cleanStep.durationMs = Math.round(clampNum(st.durationMs, 1000, 10000, 3200));
          if (!cleanStep.text) continue;
        } else if (cmd === "aiTalk") {
          cleanStep.actionHint = String(st.actionHint || alabel).trim().slice(0, 40);
        } else if (cmd === "fx") {
          cleanStep.kind = ALLOWED_FX.indexOf(st.kind) >= 0 ? st.kind : "sparkle";
          cleanStep.count = Math.round(clampNum(st.count, 1, 14, 6));
        } else if (cmd === "sfx") {
          cleanStep.name = ALLOWED_SFX.indexOf(st.name) >= 0 ? st.name : "talk";
        }
        steps.push(cleanStep);
      }
      if (steps.length > 0) {
        actions.push({ id: aid, label: alabel, steps: steps });
        actionIdSet[aid] = true;
      }
    }

    if (!actions.length) {
      return { ok: false, error: "插件至少需要包含 1 个有效的动作（actions[].steps）" };
    }

    var rawInter = Array.isArray(raw.interactions) ? raw.interactions : [];
    var interactions = [];
    for (var k = 0; k < Math.min(rawInter.length, 12); k++) {
      var it = rawInter[k];
      if (!it || typeof it !== "object") continue;
      var tType = it.targetType === "placed" ? "placed" : "landmark";
      var tId = String(it.targetId || "").trim().slice(0, 40);
      if (!tId) continue;
      if (tType === "landmark" && ALLOWED_LANDMARKS.indexOf(tId) < 0) continue;
      var refActionId = String(it.actionId || actions[0].id).trim();
      if (!actionIdSet[refActionId]) refActionId = actions[0].id;
      interactions.push({
        targetType: tType,
        targetId: tId,
        trigger: it.trigger === "proximity" ? "proximity" : "tap",
        npcAuto: Boolean(it.npcAuto),
        offsetX: Math.round(clampNum(it.offsetX, -40, 40, 0)),
        offsetY: Math.round(clampNum(it.offsetY, -40, 40, 12)),
        actionId: refActionId
      });
    }

    return {
      ok: true,
      plugin: {
        id: id,
        name: name.slice(0, 24),
        author: author,
        scope: scope,
        enabled: raw.enabled !== false,
        builtin: Boolean(raw.builtin),
        description: description,
        actions: actions,
        interactions: interactions,
        updatedAt: Date.now()
      }
    };
  }

  // ===================== 2. 插件持久化库 =====================
  function loadPlugins() {
    var saved = null;
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (_) {}

    if (!Array.isArray(saved) || !saved.length) {
      var seeded = cloneJson(BUILTIN_PLUGINS);
      savePlugins(seeded);
      return seeded;
    }

    // 确保内置示范插件不缺失
    var byId = {};
    saved.forEach(function (p) { if (p && p.id) byId[p.id] = p; });
    var merged = saved.slice();
    BUILTIN_PLUGINS.forEach(function (bp) {
      if (!byId[bp.id]) merged.push(cloneJson(bp));
    });
    return merged;
  }

  function savePlugins(list) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(list || []));
      }
    } catch (_) {}
  }

  function upsertPlugin(rawObj) {
    var checked = validateAndNormalizePlugin(rawObj);
    if (!checked.ok) return checked;
    var list = loadPlugins();
    var plg = checked.plugin;
    plg.builtin = false;
    var idx = list.findIndex(function (x) { return x && x.id === plg.id; });
    if (idx >= 0) {
      plg.builtin = Boolean(list[idx].builtin);
      list[idx] = plg;
    } else {
      list.unshift(plg);
    }
    savePlugins(list);
    return { ok: true, plugin: plg, plugins: list };
  }

  function togglePlugin(pluginId) {
    var list = loadPlugins();
    list.forEach(function (p) {
      if (p && p.id === pluginId) p.enabled = !p.enabled;
    });
    savePlugins(list);
    return list;
  }

  function deletePlugin(pluginId) {
    var list = loadPlugins().filter(function (p) {
      return !(p && p.id === pluginId && !p.builtin);
    });
    savePlugins(list);
    return list;
  }

  function getEnabledPluginsPayload(scopeFilter) {
    return loadPlugins().filter(function (p) {
      if (!p || !p.enabled) return false;
      if (!scopeFilter || p.scope === "both") return true;
      return p.scope === scopeFilter;
    });
  }

  // ===================== 3. AI 一句话生成合法 JSON 插件 =====================
  function callHostLLM(messages, cfg) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("当前未配置大模型接口"));
        return;
      }
      var settled = false;
      var done = function (val) { if (!settled) { settled = true; resolve(val); } };
      var fail = function (err) { if (!settled) { settled = true; reject(err); } };
      try {
        var ret = global.sendToLLM(messages, cfg || { temperature: 0.6 }, done, fail);
        if (ret && typeof ret.then === "function") {
          ret.then(function (v) { if (v !== undefined && v !== null && v !== "") done(v); }).catch(fail);
        } else if (ret !== undefined && ret !== null && ret !== "") {
          done(ret);
        }
      } catch (e) {
        fail(e);
      }
    });
  }

  async function generatePluginWithAI(userIdea) {
    var idea = String(userIdea || "").trim();
    if (!idea) throw new Error("请先输入你想制作的插件想法");

    var sysPrompt = [
      "你是《青瓷像素大世界》的插件编译器。请把用户的自然语言想法编译为严格的声明式 JSON 插件对象。",
      "可用原子动作 cmd：jump(power,times), spin(turns), sit(durationMs), sleep(durationMs), dance(durationMs), bow(durationMs), walkTo(dx,dy), bubble(text,durationMs), fx(kind: hearts|notes|petals|sparkle|steam|zzz, count), sfx(name: click|talk|save)。",
      "可用室外地标 targetId（targetType='landmark'）：tea_table(露天茶桌), pavilion(临水茶亭), gazebo(水上凉亭), stall(糖葫芦摊), bamboo(翠竹林), rockery(太湖假山), desk(丹青画案)。",
      "可用摆件 targetId（targetType='placed'）：sp_cat(小猫), sp_pavilion(飞檐小亭), sp_lantern(红灯笼), tpl_stove(茶炉), tpl_cat(室内小猫), tpl_bonsai(盆景)。",
      "要求：严格输出纯 JSON 对象，不要包裹代码块，不要任何多余解释，不要使用任何 Emoji：",
      '{"id":"plg_xxx","name":"插件名(2~8字)","scope":"both","description":"简短介绍","actions":[{"id":"act_1","label":"动作名","steps":[{"cmd":"jump","power":2.6,"times":1},{"cmd":"fx","kind":"hearts","count":6},{"cmd":"bubble","text":"气泡台词","durationMs":3200}]}],"interactions":[{"targetType":"landmark","targetId":"stall","trigger":"tap","npcAuto":true,"offsetX":0,"offsetY":12,"actionId":"act_1"}]}'
    ].join("\n");

    var raw = await callHostLLM([
      { role: "system", content: sysPrompt },
      { role: "user", content: "用户想法：" + idea }
    ], { temperature: 0.5 });

    var txt = typeof raw === "string"
      ? raw
      : String((raw && (raw.content || raw.text || (raw.choices && raw.choices[0] && raw.choices[0].message && raw.choices[0].message.content))) || "");
    var fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) txt = fenced[1];
    var f = txt.indexOf("{");
    var l = txt.lastIndexOf("}");
    if (f < 0 || l <= f) throw new Error("AI 返回内容未包含有效 JSON");
    var parsed = JSON.parse(txt.slice(f, l + 1));
    var checked = validateAndNormalizePlugin(parsed);
    if (!checked.ok) throw new Error(checked.error || "生成的插件未通过安全校验");
    return checked.plugin;
  }

  // ===================== 4. 纯矢量 SVG 图标 & 抽屉 UI (0 Emoji) =====================
  function svgClose() {
    return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  }
  function svgPlay() {
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".mpw-plg-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }",
      ".mpw-plg-tab { padding: 6px 4px; border-radius: 999px; border: 1px solid #c3dad0; background: #ffffff; color: #365c56; font-size: 12px; font-weight: 700; cursor: pointer; }",
      ".mpw-plg-tab.active { background: #3e756d; border-color: #32635c; color: #ffffff; }",
      ".mpw-act-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }",
      ".mpw-act-btn { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 9px 11px; border-radius: 12px; border: 1px solid #c3dad0; background: #ffffff; color: #244542; font-size: 12px; font-weight: 700; cursor: pointer; }",
      ".mpw-act-btn:active { transform: scale(0.97); }",
      ".mpw-plg-card { padding: 10px; border-radius: 12px; border: 1px solid #cfe0d8; background: #ffffff; margin-bottom: 8px; }",
      ".mpw-plg-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
      ".mpw-plg-desc { font-size: 11px; color: #5b7b75; margin-top: 4px; line-height: 1.45; }",
      ".mpw-plg-mini-btn { padding: 3px 8px; border-radius: 999px; border: 1px solid #bdd6cc; background: #f2f9f6; color: #2b544e; font-size: 11px; font-weight: 600; cursor: pointer; }",
      ".mpw-plg-mini-btn.on { background: #3e756d; border-color: #3e756d; color: #ffffff; }",
      ".mpw-plg-mini-btn.danger { border-color: #e6c4bc; background: #fff6f4; color: #a84836; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function openPluginModal(rootEl, opts) {
    if (!rootEl || typeof document === "undefined") return;
    ensureStyles();
    var o = opts || {};
    var onRunAction = typeof o.onRunAction === "function" ? o.onRunAction : function () {};
    var onPluginsChanged = typeof o.onPluginsChanged === "function" ? o.onPluginsChanged : function () {};
    var showToast = typeof o.showToast === "function" ? o.showToast : function () {};
    var scopeFilter = o.isIndoor ? "workshop" : "world";

    var activeTab = "actions"; // "actions" | "manage" | "import"
    var aiIdea = "";
    var importJsonText = "";
    var aiBusy = false;

    var mask = document.createElement("div");
    mask.className = "mpw-modal-mask";

    function render() {
      var allPlugins = loadPlugins();
      var enabledForScope = getEnabledPluginsPayload(scopeFilter);
      var allActions = [];
      enabledForScope.forEach(function (p) {
        (p.actions || []).forEach(function (a) {
          allActions.push({ pluginName: p.name, action: a });
        });
      });

      var bodyHtml = "";
      if (activeTab === "actions") {
        bodyHtml = allActions.length
          ? '<div style="font-size:11.5px;color:#4f726b;margin-bottom:8px;">点击即刻让当前角色施展动作；建筑交互插件点击对应地标/摆件即可触发。</div>' +
            '<div class="mpw-act-grid">' +
            allActions.map(function (it, idx) {
              return (
                '<button type="button" class="mpw-act-btn" data-run-idx="' + idx + '">' +
                  '<span>' + escapeHtml(it.action.label) + '</span>' +
                  '<span style="color:#3e756d;display:inline-flex;">' + svgPlay() + "</span>" +
                "</button>"
              );
            }).join("") +
            "</div>"
          : '<div style="text-align:center;padding:24px 0;font-size:12px;color:#5b7b75;">当前场景暂无已启用的快捷动作</div>';
      } else if (activeTab === "manage") {
        bodyHtml = allPlugins.map(function (p) {
          return (
            '<div class="mpw-plg-card">' +
              '<div class="mpw-plg-row">' +
                '<strong style="font-size:12.5px;">' + escapeHtml(p.name) + '</strong>' +
                '<div style="display:flex;gap:4px;">' +
                  '<button type="button" class="mpw-plg-mini-btn' + (p.enabled ? " on" : "") + '" data-toggle="' + escapeHtml(p.id) + '">' + (p.enabled ? "已启用" : "已停用") + "</button>" +
                  '<button type="button" class="mpw-plg-mini-btn" data-export="' + escapeHtml(p.id) + '">复制</button>' +
                  (!p.builtin ? '<button type="button" class="mpw-plg-mini-btn danger" data-del="' + escapeHtml(p.id) + '">删</button>' : "") +
                "</div>" +
              "</div>" +
              '<div class="mpw-plg-desc">' + escapeHtml(p.description || "自定义动作与交互插件") + "</div>" +
            "</div>"
          );
        }).join("");
      } else {
        bodyHtml = [
          '<div style="font-size:12px;font-weight:700;color:#2c5650;margin-bottom:5px;">方式一：AI 一句话造插件</div>',
          '<textarea class="mpw-textarea" data-ai-idea="1" placeholder="例如：做一个点击糖葫芦摊时，角色蹦两下冒爱心并说“老板来两串山楂的！”的插件...">' + escapeHtml(aiIdea) + "</textarea>",
          '<div style="display:flex;justify-content:flex-end;margin-bottom:12px;">',
          '  <button type="button" class="mpw-btn mpw-btn-primary" data-ai-gen="1"' + (aiBusy ? " disabled" : "") + ">" + (aiBusy ? "正在生成插件..." : "AI 生成并预览") + "</button>",
          "</div>",
          '<div style="font-size:12px;font-weight:700;color:#2c5650;margin-bottom:5px;">方式二：导入 / 粘贴插件 JSON</div>',
          '<input type="file" accept=".json" data-file-in="1" style="font-size:11px;margin-bottom:6px;max-width:100%;" />',
          '<textarea class="mpw-textarea" style="min-height:92px;font-family:monospace;" data-json-in="1" placeholder="粘贴插件 JSON 内容...">' + escapeHtml(importJsonText) + "</textarea>",
          '<div style="display:flex;justify-content:flex-end;">',
          '  <button type="button" class="mpw-btn mpw-btn-primary" data-install-json="1">校验并安装插件</button>',
          "</div>"
        ].join("");
      }

      mask.innerHTML = [
        '<div class="mpw-modal">',
        '  <div class="mpw-modal-hd">',
        '    <span class="mpw-modal-title">青瓷模组 · 动作与交互插件</span>',
        '    <button type="button" class="mpw-btn mpw-btn-icon" data-close="1">' + svgClose() + "</button>",
        "  </div>",
        '  <div class="mpw-modal-bd">',
        '    <div class="mpw-plg-tabs">',
        '      <button type="button" class="mpw-plg-tab' + (activeTab === "actions" ? " active" : "") + '" data-tab="actions">快捷动作</button>',
        '      <button type="button" class="mpw-plg-tab' + (activeTab === "manage" ? " active" : "") + '" data-tab="manage">插件管理</button>',
        '      <button type="button" class="mpw-plg-tab' + (activeTab === "import" ? " active" : "") + '" data-tab="import">导入 / AI造</button>',
        "    </div>",
        bodyHtml,
        "  </div>",
        "</div>"
      ].join("");

      mask._allActions = allActions;
      var fileIn = mask.querySelector("[data-file-in]");
      if (fileIn) {
        fileIn.addEventListener("change", function (ev) {
          var f = ev.target.files && ev.target.files[0];
          if (!f) return;
          var reader = new FileReader();
          reader.onload = function () {
            importJsonText = String(reader.result || "");
            render();
            showToast("已读取文件，点击「校验并安装插件」即可生效");
          };
          reader.readAsText(f);
        });
      }
    }

    mask.addEventListener("input", function (ev) {
      if (ev.target.matches("[data-ai-idea]")) aiIdea = ev.target.value;
      else if (ev.target.matches("[data-json-in]")) importJsonText = ev.target.value;
    });

    mask.addEventListener("click", async function (ev) {
      if (ev.target === mask || ev.target.closest("[data-close]")) {
        mask.remove();
        return;
      }
      var tabBtn = ev.target.closest("[data-tab]");
      if (tabBtn) {
        activeTab = tabBtn.getAttribute("data-tab");
        render();
        return;
      }
      var runBtn = ev.target.closest("[data-run-idx]");
      if (runBtn) {
        var idx = parseInt(runBtn.getAttribute("data-run-idx"), 10);
        var item = mask._allActions && mask._allActions[idx];
        if (item && item.action) {
          onRunAction(item.action);
          showToast("正在施展「" + item.action.label + "」");
          mask.remove();
        }
        return;
      }
      var togBtn = ev.target.closest("[data-toggle]");
      if (togBtn) {
        togglePlugin(togBtn.getAttribute("data-toggle"));
        onPluginsChanged();
        render();
        return;
      }
      var delBtn = ev.target.closest("[data-del]");
      if (delBtn) {
        deletePlugin(delBtn.getAttribute("data-del"));
        onPluginsChanged();
        showToast("已卸载插件");
        render();
        return;
      }
      var expBtn = ev.target.closest("[data-export]");
      if (expBtn) {
        var pid = expBtn.getAttribute("data-export");
        var found = loadPlugins().find(function (x) { return x && x.id === pid; });
        if (found) {
          var str = JSON.stringify(found, null, 2);
          try { await navigator.clipboard.writeText(str); showToast("已复制插件 JSON 到剪贴板"); }
          catch (_) { importJsonText = str; activeTab = "import"; render(); showToast("已填入导入框，可全选复制"); }
        }
        return;
      }
      if (ev.target.closest("[data-ai-gen]")) {
        if (aiBusy) return;
        if (!aiIdea.trim()) { showToast("请先输入你的插件想法"); return; }
        aiBusy = true;
        render();
        try {
          var plg = await generatePluginWithAI(aiIdea);
          importJsonText = JSON.stringify(plg, null, 2);
          showToast("AI 已生成插件「" + plg.name + "」，点下方按钮即可安装");
        } catch (err) {
          showToast("生成失败：" + (err && err.message ? err.message : "请重试"));
        } finally {
          aiBusy = false;
          render();
        }
        return;
      }
      if (ev.target.closest("[data-install-json]")) {
        if (!importJsonText.trim()) { showToast("请先粘贴或导入插件 JSON"); return; }
        try {
          var rawObj = JSON.parse(importJsonText);
          var res = upsertPlugin(rawObj);
          if (!res.ok) { showToast("校验失败：" + res.error); return; }
          onPluginsChanged();
          showToast("已安装插件「" + res.plugin.name + "」");
          activeTab = "actions";
          importJsonText = "";
          render();
        } catch (_) {
          showToast("JSON 格式有误，请检查括号与引号");
        }
      }
    });

    render();
    rootEl.appendChild(mask);
  }

  global.PixelWorldPluginEngine = {
    BUILTIN_PLUGINS: BUILTIN_PLUGINS,
    validateAndNormalizePlugin: validateAndNormalizePlugin,
    loadPlugins: loadPlugins,
    upsertPlugin: upsertPlugin,
    togglePlugin: togglePlugin,
    deletePlugin: deletePlugin,
    getEnabledPluginsPayload: getEnabledPluginsPayload,
    generatePluginWithAI: generatePluginWithAI,
    openPluginModal: openPluginModal
  };
})(typeof window !== "undefined" ? window : globalThis);

