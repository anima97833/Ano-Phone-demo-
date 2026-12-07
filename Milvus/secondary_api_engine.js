/**
 * Milvus/secondary_api_engine.js
 * 「设置 · 进阶配置 · 隐私与安全：副 API 分流配置」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 仅做极薄埋点，绝不膨胀主包）；100% 零 Emoji（手绘极简矢量 SVG）
 * 2. 独立存储键 milvus_secondary_api_config_v1，严禁污染主 api_configs / minimax_api_config / image_generation_api_config
 * 3. 双层精准分流：
 *    - 轨道 A：tryRouteSendToLLM 拦截 window.sendToLLM（显式 routeScope > 调用栈/安全指纹，严格白名单保护传讯主聊永走主 API）
 *    - 轨道 B：resolveConfigForScope / fetchWithSecondaryFallback 供直连 fetch 模块（东汉十三州、记忆胶囊、翻译等）调用
 * 4. 副 API 自动关闭 MCP 工具注入，支持一键拉取模型、连通性探测、多方案预设、失败自动降级回主 API 与实时分流监控日志
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.SecondaryApiEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var STORAGE_KEY = "milvus_secondary_api_config_v1";
  var CHANGE_EVENT = "milvus-secondary-api-changed";

  // 8 大白名单分流模块（严格排除核心传讯私聊/群聊主对话）
  var ROUTE_CATALOG = [
    {
      id: "memory_capsule",
      name: "传讯 · 记忆胶囊与分段总结",
      desc: "对话偏好设置中的记忆胶囊提炼、每日分段总结与回忆整理",
      recommended: true
    },
    {
      id: "thirteen_provinces",
      name: "东汉十三州 · 密卷推演与州郡演进",
      desc: "东汉十三州势力推演、密卷生成与周期事件演进",
      recommended: true
    },
    {
      id: "yilutong",
      name: "东汉驿路通 · 路线规划与名士行程",
      desc: "驿路通导航播报、郡县地图测绘与名士跨日期行程问询",
      recommended: false
    },
    {
      id: "workshop_sommelier",
      name: "东汉工坊 · 自尝/自闻 AI 评鉴官",
      desc: "饮品、蛋糕、香囊、烤串、糖葫芦等工坊的定量打分与感官点评",
      recommended: false
    },
    {
      id: "guangling_news",
      name: "广陵日报与电台播报",
      desc: "广陵日报每日采编、热点整编与电台文稿生成",
      recommended: false
    },
    {
      id: "auto_background",
      name: "后台自动化（定时朋友圈 / 主动消息）",
      desc: "定时触发的自动动态、主动问候与后台静默任务",
      recommended: true
    },
    {
      id: "translation_helper",
      name: "传讯翻译与思考链辅助",
      desc: "聊天外语翻译与辅助推理整理",
      recommended: false
    },
    {
      id: "minigame_tools",
      name: "修武扬文小窗与奇物小工具",
      desc: "修武扬文局内小窗对话、谶纬小摊、列星与蝴蝶效应",
      recommended: false
    }
  ];

  var VALID_SCOPE_MAP = {};
  ROUTE_CATALOG.forEach(function (r) { VALID_SCOPE_MAP[r.id] = r; });

  var _runtimeStats = {
    hitCount: 0,
    fallbackCount: 0,
    logs: [] // { time, scopeId, scopeName, channel, model, ok, ms, note }
  };

  var _styleInjected = false;
  var _modalEl = null;

  // ==================== 1. 工具与配置存储 ====================

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function nowClock() {
    var d = new Date();
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
  }

  function createDefaultPreset(idx) {
    return {
      id: "sub_preset_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: idx ? ("副 API 方案 " + idx) : "默认轻量副 API",
      type: "official",
      url: "",
      apiKey: "",
      model: "",
      models: []
    };
  }

  function createDefaultState() {
    var routes = {};
    ROUTE_CATALOG.forEach(function (r) { routes[r.id] = Boolean(r.recommended); });
    return {
      enabled: false,
      fallbackToPrimary: true,
      selectedIndex: 0,
      presets: [createDefaultPreset(0)],
      routes: routes
    };
  }

  function loadState() {
    var def = createDefaultState();
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return def;
      var presets = Array.isArray(parsed.presets) && parsed.presets.length
        ? parsed.presets.map(function (p, i) {
            return {
              id: String((p && p.id) || ("sub_preset_" + i)),
              name: String((p && p.name) || ("副 API 方案 " + (i + 1))).trim(),
              type: (p && p.type === "proxy") ? "proxy" : "official",
              url: String((p && p.url) || "").trim(),
              apiKey: String((p && p.apiKey) || "").trim(),
              model: String((p && p.model) || "").trim(),
              models: Array.isArray(p && p.models) ? p.models.filter(Boolean) : []
            };
          })
        : def.presets;
      var sel = Number(parsed.selectedIndex);
      if (!isFinite(sel) || sel < 0 || sel >= presets.length) sel = 0;
      var routes = {};
      ROUTE_CATALOG.forEach(function (r) {
        routes[r.id] = (parsed.routes && typeof parsed.routes[r.id] === "boolean")
          ? parsed.routes[r.id]
          : Boolean(r.recommended);
      });
      return {
        enabled: Boolean(parsed.enabled),
        fallbackToPrimary: parsed.fallbackToPrimary !== false,
        selectedIndex: sel,
        presets: presets,
        routes: routes
      };
    } catch (_) {
      return def;
    }
  }

  function saveState(nextState) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      }
    } catch (_) {}
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: getStatusSummary() }));
      }
    } catch (_) {}
    return nextState;
  }

  function getActivePreset(state) {
    var st = state || loadState();
    return st.presets[st.selectedIndex] || st.presets[0] || createDefaultPreset(0);
  }

  function isPresetComplete(p) {
    return Boolean(p && String(p.url || "").trim() && String(p.apiKey || "").trim() && String(p.model || "").trim());
  }

  function isSecondaryReady(state) {
    var st = state || loadState();
    if (!st.enabled) return false;
    return isPresetComplete(getActivePreset(st));
  }

  function shouldUseSecondary(scopeId, state) {
    if (!scopeId || !VALID_SCOPE_MAP[scopeId]) return false;
    var st = state || loadState();
    if (!isSecondaryReady(st)) return false;
    return Boolean(st.routes && st.routes[scopeId]);
  }

  function getStatusSummary() {
    var st = loadState();
    var p = getActivePreset(st);
    var ready = isSecondaryReady(st);
    var enabledRouteCount = ROUTE_CATALOG.filter(function (r) { return Boolean(st.routes[r.id]); }).length;
    return {
      enabled: st.enabled,
      ready: ready,
      fallbackToPrimary: st.fallbackToPrimary,
      enabledRouteCount: enabledRouteCount,
      totalRoutes: ROUTE_CATALOG.length,
      activePresetName: p ? p.name : "",
      activeModel: p ? p.model : "",
      hitCount: _runtimeStats.hitCount,
      fallbackCount: _runtimeStats.fallbackCount
    };
  }

  function pushLog(entry) {
    _runtimeStats.logs.unshift({
      time: nowClock(),
      scopeId: entry.scopeId || "",
      scopeName: (VALID_SCOPE_MAP[entry.scopeId] && VALID_SCOPE_MAP[entry.scopeId].name) || entry.scopeId || "未知模块",
      channel: entry.channel || "副API",
      model: entry.model || "",
      ok: Boolean(entry.ok),
      ms: entry.ms || 0,
      note: entry.note || ""
    });
    if (_runtimeStats.logs.length > 20) _runtimeStats.logs.length = 20;
  }

  // ==================== 2. 智能 Endpoint 拼接器 ====================

  function buildChatEndpoint(rawUrl, type) {
    var base = String(rawUrl || "").trim().replace(/\/+$/, "");
    if (!base) return "";
    if (/\/chat\/completions$/i.test(base)) return base;
    if (type === "proxy") {
      if (/\/api$/i.test(base)) return base + "/chat/completions";
      if (/\/v1$/i.test(base)) return base + "/chat/completions";
      return base + "/api/chat/completions";
    }
    if (/\/v1$/i.test(base)) return base + "/chat/completions";
    return base + "/v1/chat/completions";
  }

  function buildModelsEndpoint(rawUrl, type) {
    var base = String(rawUrl || "").trim().replace(/\/+$/, "");
    if (!base) return "";
    base = base.replace(/\/chat\/completions$/i, "");
    if (/\/models$/i.test(base)) return base;
    if (type === "proxy") {
      if (/\/api$/i.test(base) || /\/v1$/i.test(base)) return base + "/models";
      return base + "/api/models";
    }
    if (/\/v1$/i.test(base)) return base + "/models";
    return base + "/v1/models";
  }

  // ==================== 3. 双层路由判定（严格保护传讯主聊永走主 API） ====================

  function detectScopeFromContext(messages, customConfig, stackOverride) {
    // 1. 显式 routeScope 最高优先级（显式传 "primary" 或 "main_chat" 强制走主 API）
    if (customConfig && typeof customConfig === "object") {
      if (customConfig.forcePrimary || customConfig.routeScope === "primary" || customConfig.routeScope === "main_chat") {
        return "";
      }
      if (customConfig.routeScope && VALID_SCOPE_MAP[customConfig.routeScope]) {
        return customConfig.routeScope;
      }
    }

    // 2. 调用栈文件名精准识别（零侵入拦截独立引擎调用）
    var stack = typeof stackOverride === "string" ? stackOverride : "";
    if (!stack) {
      try { stack = String((new Error()).stack || ""); } catch (_) { stack = ""; }
    }
    if (stack) {
      if (/companion_memory_engine\.js/i.test(stack)) return "memory_capsule";
      if (/thirteen_provinces_engine\.js/i.test(stack)) return "thirteen_provinces";
      if (/han_yilutong_char_inquiry_engine\.js/i.test(stack)) return "yilutong";
      if (/han_(?:drink|cake|sachet|skewer|tanghulu)_sommelier_engine\.js|han_workshop_.*_bridge\.js/i.test(stack)) return "workshop_sommelier";
      if (/guangling_news_engine\.js|radio_app\.js/i.test(stack)) return "guangling_news";
      if (/auto_moment_scheduler_engine\.js|proactive_msg_engine\.js/i.test(stack)) return "auto_background";
      if (/chat_translation_engine\.js|thinking_chain_engine\.js/i.test(stack)) return "translation_helper";
      if (/chenwei_ai_oracle\.js/i.test(stack)) return "minigame_tools";
    }

    // 3. 安全 System Prompt 指纹识别（仅匹配明确的非主聊工具系统提示词）
    var sysText = "";
    if (Array.isArray(messages)) {
      for (var i = 0; i < messages.length; i++) {
        if (messages[i] && messages[i].role === "system" && typeof messages[i].content === "string") {
          sysText += messages[i].content + "\n";
        }
      }
    }
    if (sysText) {
      if (/记忆胶囊|分段日总结|长期记忆摘要提炼/.test(sysText)) return "memory_capsule";
      if (/东汉十三州|州郡演进|十三州密卷/.test(sysText)) return "thirteen_provinces";
      if (/高德驿路通|东汉驿路通|市井风貌的地图节点数据/.test(sysText)) return "yilutong";
      if (/首席.*评鉴官|司香令|品鉴笺/.test(sysText)) return "workshop_sommelier";
      if (/广陵日报|广陵电台/.test(sysText)) return "guangling_news";
      if (/木桩训练|蹴鞠训练|射箭训练|敏捷训练|二零四八|东汉尼拔|谶纬小摊/.test(sysText)) return "minigame_tools";
    }

    // 4. 默认返回空串 → 传讯主聊与未知场景 100% 走主 API
    return "";
  }

  function resolveConfigForScope(scopeId) {
    var st = loadState();
    if (!shouldUseSecondary(scopeId, st)) {
      return {
        useSecondary: false,
        scopeId: scopeId || "",
        config: null,
        endpoint: "",
        fallbackToPrimary: st.fallbackToPrimary
      };
    }
    var preset = getActivePreset(st);
    return {
      useSecondary: true,
      scopeId: scopeId,
      config: preset,
      endpoint: buildChatEndpoint(preset.url, preset.type),
      fallbackToPrimary: st.fallbackToPrimary
    };
  }

  async function callSecondaryChat(messages, customConfig, scopeId) {
    var resolved = resolveConfigForScope(scopeId);
    if (!resolved.useSecondary || !resolved.config || !resolved.endpoint) {
      throw new Error("副 API 未启用或配置不完整");
    }
    var cfg = resolved.config;
    var temp = (customConfig && typeof customConfig.temperature === "number") ? customConfig.temperature : 0.75;
    var topP = (customConfig && typeof customConfig.top_p === "number") ? customConfig.top_p : 0.92;
    var bodyObj = {
      model: cfg.model,
      messages: messages,
      stream: false,
      temperature: temp,
      top_p: topP
    };
    if (customConfig && typeof customConfig.max_tokens === "number" && customConfig.max_tokens > 0) {
      bodyObj.max_tokens = customConfig.max_tokens;
    }

    var t0 = Date.now();
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { try { controller.abort(); } catch (_) {} }, 45000) : null;

    try {
      var fetchFn = global.fetch;
      if (typeof fetchFn !== "function") throw new Error("当前环境不支持 fetch");
      var resp = await fetchFn(resolved.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + cfg.apiKey
        },
        body: JSON.stringify(bodyObj),
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!resp.ok) {
        var errTxt = "";
        try { errTxt = (await resp.text()).slice(0, 180); } catch (_) {}
        throw new Error("副 API HTTP " + resp.status + (errTxt ? (": " + errTxt) : ""));
      }
      var data = await resp.json();
      var reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("副 API 返回内容为空");
      }
      var elapsed = Date.now() - t0;
      _runtimeStats.hitCount += 1;
      pushLog({ scopeId: scopeId, channel: "副API", model: cfg.model, ok: true, ms: elapsed, note: "命中分流" });

      if (global.apiQuotaTracker && typeof global.apiQuotaTracker.recordCall === "function") {
        try {
          global.apiQuotaTracker.recordCall({
            siteUrl: cfg.url,
            siteName: "[副API] " + (cfg.name || cfg.url),
            model: cfg.model,
            success: true,
            usage: data && data.usage
          });
        } catch (_) {}
      }
      return reply;
    } catch (err) {
      if (timer) clearTimeout(timer);
      var elapsedErr = Date.now() - t0;
      if (global.apiQuotaTracker && typeof global.apiQuotaTracker.recordCall === "function") {
        try {
          global.apiQuotaTracker.recordCall({
            siteUrl: cfg.url,
            siteName: "[副API] " + (cfg.name || cfg.url),
            model: cfg.model,
            success: false
          });
        } catch (_) {}
      }
      pushLog({
        scopeId: scopeId,
        channel: resolved.fallbackToPrimary ? "降级→主API" : "副API失败",
        model: cfg.model,
        ok: false,
        ms: elapsedErr,
        note: String((err && err.message) || err).slice(0, 60)
      });
      throw err;
    }
  }

  /**
   * 供 window.sendToLLM 顶部调用的 5 行拦截钩子：
   * 返回 true 表示已由副 API 完整处理（含成功回调或非降级错误回调）；
   * 返回 false 表示未命中分流或触发了失败自动降级，交由主 API 继续执行。
   */
  async function tryRouteSendToLLM(messages, customConfig, onFinish, onError, stackOverride) {
    var scopeId = detectScopeFromContext(messages, customConfig, stackOverride);
    if (!scopeId || !shouldUseSecondary(scopeId)) return false;

    var st = loadState();
    try {
      var reply = await callSecondaryChat(messages, customConfig, scopeId);
      if (typeof onFinish === "function") onFinish(reply);
      return true;
    } catch (err) {
      if (st.fallbackToPrimary) {
        _runtimeStats.fallbackCount += 1;
        return false; // 无缝回落主 API
      }
      if (typeof onError === "function") onError((err && err.message) || "副 API 调用失败");
      return true;
    }
  }

  /**
   * 供直连 fetch 的外部引擎（如 东汉十三州 / 记忆胶囊）使用的辅助方法：
   * 命中分流时优先调副 API；若失败且开启自动降级，则返回 null 让调用方回退主 API。
   */
  async function tryDirectCompletion(scopeId, messages, opts) {
    if (!shouldUseSecondary(scopeId)) return null;
    var st = loadState();
    try {
      var reply = await callSecondaryChat(messages, opts || {}, scopeId);
      return { ok: true, content: reply, viaSecondary: true };
    } catch (err) {
      if (st.fallbackToPrimary) {
        _runtimeStats.fallbackCount += 1;
        return null;
      }
      throw err;
    }
  }

  // ==================== 4. 拉取模型与连通性测试 ====================

  async function fetchAvailableModels(url, apiKey, type) {
    var endpoint = buildModelsEndpoint(url, type);
    if (!endpoint) throw new Error("请先填写副 API 地址");
    if (!apiKey) throw new Error("请先填写 API Key");
    var resp = await global.fetch(endpoint, {
      method: "GET",
      headers: { "Authorization": "Bearer " + apiKey }
    });
    if (!resp.ok) throw new Error("拉取失败 (HTTP " + resp.status + ")");
    var data = await resp.json();
    var arr = Array.isArray(data && data.data) ? data.data : (Array.isArray(data) ? data : []);
    var ids = arr.map(function (m) { return typeof m === "string" ? m : (m && m.id); }).filter(Boolean);
    ids.sort();
    return ids;
  }

  async function testConnection(preset) {
    if (!isPresetComplete(preset)) throw new Error("请先填写完整的 API 地址、Key 与模型名");
    var endpoint = buildChatEndpoint(preset.url, preset.type);
    var t0 = Date.now();
    var resp = await global.fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + preset.apiKey
      },
      body: JSON.stringify({
        model: preset.model,
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 8,
        temperature: 0.1
      })
    });
    var ms = Date.now() - t0;
    if (!resp.ok) {
      var txt = "";
      try { txt = (await resp.text()).slice(0, 120); } catch (_) {}
      throw new Error("HTTP " + resp.status + (txt ? (" - " + txt) : ""));
    }
    var data = await resp.json();
    var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    return { ok: true, ms: ms, preview: String(content || "OK").trim().slice(0, 30) };
  }

  // ==================== 5. 零 Emoji 手绘矢量 SVG 配置页 UI ====================

  var SVG = {
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    route: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 6h7M6 8.5v4.5a5 5 0 0 0 5 5h4.5"/></svg>',
    eye: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    bolt: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    plus: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20L5 6"/></svg>',
    check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
  };

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".han-sapi-overlay{position:fixed;inset:0;z-index:100150;background:#F7F5F0;display:none;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#3B352E;}",
      ".han-sapi-overlay.open{display:flex;}",
      ".han-sapi-head{display:flex;align-items:center;justify-content:space-between;padding:max(12px,env(safe-area-inset-top)) 16px 12px;background:#FCFBF8;border-bottom:1px solid #E9E2D6;}",
      ".han-sapi-head-l{display:flex;align-items:center;gap:10px;}",
      ".han-sapi-back{width:32px;height:32px;border-radius:50%;border:1px solid #E2D9C9;background:#FFF;color:#4A4237;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;}",
      ".han-sapi-title{font-size:15.5px;font-weight:700;color:#3B352E;margin:0;}",
      ".han-sapi-body{flex:1;overflow-y:auto;padding:14px 16px 34px;display:flex;flex-direction:column;gap:12px;}",
      ".han-sapi-card{background:#FFF;border:1px solid #EAE3D7;border-radius:16px;padding:14px;box-shadow:0 2px 8px rgba(40,32,24,0.04);}",
      ".han-sapi-sec-title{font-size:13px;font-weight:700;color:#4A4237;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;}",
      ".han-sapi-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;}",
      ".han-sapi-row + .han-sapi-row{border-top:1px solid #F3EEE6;}",
      ".han-sapi-switch{position:relative;display:inline-block;width:44px;height:24px;flex-shrink:0;cursor:pointer;}",
      ".han-sapi-switch input{opacity:0;width:0;height:0;}",
      ".han-sapi-slider{position:absolute;inset:0;background:#D6CFC4;border-radius:999px;transition:.22s;}",
      ".han-sapi-slider:before{content:'';position:absolute;width:18px;height:18px;left:3px;bottom:3px;background:#FFF;border-radius:50%;transition:.22s;box-shadow:0 1px 3px rgba(0,0,0,0.2);}",
      ".han-sapi-switch input:checked + .han-sapi-slider{background:#4E7E6E;}",
      ".han-sapi-switch input:checked + .han-sapi-slider:before{transform:translateX(20px);}",
      ".han-sapi-presets{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:10px;}",
      ".han-sapi-chip{padding:5px 11px;border-radius:999px;font-size:11.5px;font-weight:600;border:1px solid #DFD5C5;background:#FAF7F1;color:#62584B;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;}",
      ".han-sapi-chip.active{background:#4E7E6E;border-color:#4E7E6E;color:#FFF;}",
      ".han-sapi-field{margin-bottom:10px;}",
      ".han-sapi-label{display:block;font-size:11.5px;font-weight:600;color:#73685A;margin-bottom:4px;}",
      ".han-sapi-input,.han-sapi-select{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:10px;border:1px solid #E0D7C7;background:#FDFBF7;font-size:13px;color:#3B352E;outline:none;}",
      ".han-sapi-input:focus,.han-sapi-select:focus{border-color:#4E7E6E;background:#FFF;}",
      ".han-sapi-key-wrap{display:flex;gap:6px;align-items:center;}",
      ".han-sapi-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:7px 12px;border-radius:10px;border:1px solid #D8CEBD;background:#FFF;color:#4A4237;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}",
      ".han-sapi-btn.primary{background:#4E7E6E;border-color:#4E7E6E;color:#FFF;}",
      ".han-sapi-btn.danger{background:#FEF2F2;border-color:#FECACA;color:#C53030;}",
      ".han-sapi-btn:disabled{opacity:0.55;cursor:not-allowed;}",
      ".han-sapi-pill{font-size:10.5px;padding:2px 8px;border-radius:999px;font-weight:700;}",
      ".han-sapi-pill.on{background:#E3F1EC;color:#2E6B59;}",
      ".han-sapi-pill.off{background:#F1ECE3;color:#877C6E;}",
      ".han-sapi-msg{font-size:12px;padding:8px 10px;border-radius:10px;margin-top:8px;line-height:1.5;}",
      ".han-sapi-msg.ok{background:#EAF6F0;color:#26634F;border:1px solid #C5E5D6;}",
      ".han-sapi-msg.err{background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;}",
      ".han-sapi-log-item{font-size:11px;color:#6E6458;padding:5px 0;border-top:1px dashed #ECE5D8;display:flex;justify-content:space-between;gap:8px;}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "han-secondary-api-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  function closeSettingsModal() {
    if (_modalEl) {
      _modalEl.classList.remove("open");
      _modalEl.innerHTML = "";
    }
  }

  function openSettingsModal() {
    if (typeof document === "undefined" || !document.body) return;
    injectStyles();
    if (!_modalEl || !document.body.contains(_modalEl)) {
      _modalEl = document.createElement("div");
      _modalEl.className = "han-sapi-overlay";
      document.body.appendChild(_modalEl);
    }

    var state = loadState();
    var showKey = false;
    var notice = null; // { ok, text }

    function render() {
      var preset = getActivePreset(state);
      var ready = isSecondaryReady(state);
      var enabledCount = ROUTE_CATALOG.filter(function (r) { return Boolean(state.routes[r.id]); }).length;

      var presetsHtml = state.presets.map(function (p, i) {
        return '<button type="button" class="han-sapi-chip ' + (i === state.selectedIndex ? "active" : "") + '" data-pidx="' + i + '">' + escHtml(p.name || ("方案 " + (i + 1))) + "</button>";
      }).join("") + '<button type="button" class="han-sapi-chip" id="sapiAddPreset">' + SVG.plus + "<span>新增方案</span></button>";

      var modelOptionsHtml = (preset.models && preset.models.length)
        ? ('<select class="han-sapi-select" id="sapiModelSelect" style="margin-top:6px;"><option value="">-- 从已拉取模型中快捷选用 (' + preset.models.length + ') --</option>' +
            preset.models.map(function (m) { return '<option value="' + escHtml(m) + '"' + (m === preset.model ? " selected" : "") + ">" + escHtml(m) + "</option>"; }).join("") +
          "</select>")
        : "";

      var routesHtml = ROUTE_CATALOG.map(function (r) {
        var checked = Boolean(state.routes[r.id]);
        var willUseSub = ready && checked;
        return (
          '<div class="han-sapi-row">' +
            '<div style="flex:1;min-width:0;padding-right:8px;">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<span style="font-size:13px;font-weight:700;color:#3B352E;">' + escHtml(r.name) + "</span>" +
                '<span class="han-sapi-pill ' + (willUseSub ? "on" : "off") + '">' + (willUseSub ? "走副API" : "走主API") + "</span>" +
              "</div>" +
              '<div style="font-size:11px;color:#877C6E;margin-top:2px;line-height:1.45;">' + escHtml(r.desc) + "</div>" +
            "</div>" +
            '<label class="han-sapi-switch">' +
              '<input type="checkbox" data-route-id="' + escHtml(r.id) + '" ' + (checked ? "checked" : "") + " />" +
              '<span class="han-sapi-slider"></span>' +
            "</label>" +
          "</div>"
        );
      }).join("");

      var logsHtml = _runtimeStats.logs.length
        ? _runtimeStats.logs.slice(0, 8).map(function (l) {
            return '<div class="han-sapi-log-item"><span>' + escHtml(l.time + " [" + l.scopeName.split("·")[0].trim() + "]") + '</span><span style="color:' + (l.ok ? "#2E6B59" : "#B91C1C") + ';font-weight:600;">' + escHtml(l.channel + (l.ms ? (" " + l.ms + "ms") : "")) + "</span></div>";
          }).join("")
        : '<div style="font-size:11.5px;color:#9A8F82;">本次会话尚未触发副 API 分流调用。</div>';

      _modalEl.innerHTML =
        '<div class="han-sapi-head">' +
          '<div class="han-sapi-head-l">' +
            '<button type="button" class="han-sapi-back" id="sapiCloseBtn" aria-label="返回">' + SVG.back + "</button>" +
            '<div>' +
              '<h3 class="han-sapi-title">副 API 分流配置</h3>' +
              '<div style="font-size:11px;color:#857A6C;">低成本模型专司记忆整理与后台推演 · 主聊永走主 API</div>' +
            "</div>" +
          "</div>" +
          '<span class="han-sapi-pill ' + (ready ? "on" : "off") + '">' + (ready ? ("生效中 · " + enabledCount + "项") : (state.enabled ? "待补全配置" : "未启用")) + "</span>" +
        "</div>" +
        '<div class="han-sapi-body">' +
          '<div class="han-sapi-card">' +
            '<div class="han-sapi-row" style="padding-top:0;">' +
              '<div>' +
                '<div style="font-size:13.5px;font-weight:700;color:#2E5E50;">启用副 API 分流</div>' +
                '<div style="font-size:11.5px;color:#857A6C;margin-top:2px;">未配置或关闭时，所有项目自动沿用主 API</div>' +
              "</div>" +
              '<label class="han-sapi-switch"><input type="checkbox" id="sapiMasterToggle" ' + (state.enabled ? "checked" : "") + ' /><span class="han-sapi-slider"></span></label>' +
            "</div>" +
            '<div class="han-sapi-row" style="padding-bottom:0;">' +
              '<div>' +
                '<div style="font-size:13px;font-weight:600;color:#4A4237;">副 API 失败时自动降级回主 API</div>' +
                '<div style="font-size:11px;color:#857A6C;margin-top:2px;">遇到额度耗尽、限流或超时时自动无缝切回主 API</div>' +
              "</div>" +
              '<label class="han-sapi-switch"><input type="checkbox" id="sapiFallbackToggle" ' + (state.fallbackToPrimary ? "checked" : "") + ' /><span class="han-sapi-slider"></span></label>' +
            "</div>" +
          "</div>" +

          '<div class="han-sapi-card">' +
            '<div class="han-sapi-sec-title"><span>副 API 连接参数</span>' +
              (state.presets.length > 1 ? '<button type="button" class="han-sapi-btn danger" id="sapiDelPreset" style="padding:4px 8px;font-size:11px;">' + SVG.trash + "<span>删除方案</span></button>" : "") +
            "</div>" +
            '<div class="han-sapi-presets">' + presetsHtml + "</div>" +
            '<div class="han-sapi-field"><label class="han-sapi-label">方案名称</label><input class="han-sapi-input" id="sapiName" value="' + escHtml(preset.name) + '" placeholder="如：DeepSeek-Chat / GPT-4o-mini" /></div>' +
            '<div class="han-sapi-field"><label class="han-sapi-label">接口协议类型</label>' +
              '<select class="han-sapi-select" id="sapiType">' +
                '<option value="official"' + (preset.type !== "proxy" ? " selected" : "") + ">官方 / OpenAI 兼容标准（/v1/chat/completions）</option>" +
                '<option value="proxy"' + (preset.type === "proxy" ? " selected" : "") + ">反代兼容路径（/api/chat/completions）</option>" +
              "</select>" +
            "</div>" +
            '<div class="han-sapi-field"><label class="han-sapi-label">API 地址（Base URL）</label><input class="han-sapi-input" id="sapiUrl" value="' + escHtml(preset.url) + '" placeholder="https://api.openai.com" /></div>' +
            '<div class="han-sapi-field"><label class="han-sapi-label">API Key</label>' +
              '<div class="han-sapi-key-wrap">' +
                '<input class="han-sapi-input" id="sapiKey" type="' + (showKey ? "text" : "password") + '" value="' + escHtml(preset.apiKey) + '" placeholder="sk-..." />' +
                '<button type="button" class="han-sapi-btn" id="sapiToggleKey" title="显示/隐藏 Key">' + SVG.eye + "</button>" +
              "</div>" +
            "</div>" +
            '<div class="han-sapi-field"><label class="han-sapi-label">副 API 模型名称</label>' +
              '<div class="han-sapi-key-wrap">' +
                '<input class="han-sapi-input" id="sapiModel" value="' + escHtml(preset.model) + '" placeholder="如：gpt-4o-mini / gemini-2.0-flash" />' +
                '<button type="button" class="han-sapi-btn" id="sapiFetchModels">' + SVG.refresh + "<span>拉取</span></button>" +
              "</div>" +
              modelOptionsHtml +
            "</div>" +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">' +
              '<button type="button" class="han-sapi-btn primary" id="sapiSaveBtn" style="flex:1;">' + SVG.check + "<span>保存副 API 配置</span></button>" +
              '<button type="button" class="han-sapi-btn" id="sapiTestBtn">' + SVG.bolt + "<span>测试连通性</span></button>" +
            "</div>" +
            (notice ? '<div class="han-sapi-msg ' + (notice.ok ? "ok" : "err") + '">' + escHtml(notice.text) + "</div>" : "") +
          "</div>" +

          '<div class="han-sapi-card">' +
            '<div class="han-sapi-sec-title">' +
              '<span style="display:inline-flex;align-items:center;gap:5px;">' + SVG.route + "<span>勾选优先走副 API 的模块</span></span>" +
              '<div style="display:flex;gap:4px;">' +
                '<button type="button" class="han-sapi-chip" id="sapiPickRec" style="padding:3px 8px;font-size:10.5px;">推荐</button>' +
                '<button type="button" class="han-sapi-chip" id="sapiPickAll" style="padding:3px 8px;font-size:10.5px;">全选</button>' +
                '<button type="button" class="han-sapi-chip" id="sapiPickNone" style="padding:3px 8px;font-size:10.5px;">清空</button>' +
              "</div>" +
            "</div>" +
            routesHtml +
          "</div>" +

          '<div class="han-sapi-card">' +
            '<div class="han-sapi-sec-title"><span>本次会话分流监控</span><span style="font-size:11px;color:#857A6C;">命中 ' + _runtimeStats.hitCount + " 次 · 降级 " + _runtimeStats.fallbackCount + " 次</span></div>" +
            logsHtml +
          "</div>" +
        "</div>";

      // 绑定事件
      _modalEl.querySelector("#sapiCloseBtn").onclick = closeSettingsModal;

      var syncInputsToPreset = function () {
        var cur = getActivePreset(state);
        cur.name = String(_modalEl.querySelector("#sapiName").value || "").trim() || cur.name;
        cur.type = _modalEl.querySelector("#sapiType").value === "proxy" ? "proxy" : "official";
        cur.url = String(_modalEl.querySelector("#sapiUrl").value || "").trim();
        cur.apiKey = String(_modalEl.querySelector("#sapiKey").value || "").trim();
        cur.model = String(_modalEl.querySelector("#sapiModel").value || "").trim();
      };

      _modalEl.querySelector("#sapiMasterToggle").onchange = function (e) {
        syncInputsToPreset();
        state.enabled = Boolean(e.target.checked);
        saveState(state);
        render();
      };
      _modalEl.querySelector("#sapiFallbackToggle").onchange = function (e) {
        syncInputsToPreset();
        state.fallbackToPrimary = Boolean(e.target.checked);
        saveState(state);
        render();
      };

      _modalEl.querySelectorAll("[data-pidx]").forEach(function (btn) {
        btn.onclick = function () {
          syncInputsToPreset();
          state.selectedIndex = Number(btn.getAttribute("data-pidx")) || 0;
          saveState(state);
          notice = null;
          render();
        };
      });

      _modalEl.querySelector("#sapiAddPreset").onclick = function () {
        syncInputsToPreset();
        state.presets.push(createDefaultPreset(state.presets.length + 1));
        state.selectedIndex = state.presets.length - 1;
        saveState(state);
        notice = null;
        render();
      };

      var delBtn = _modalEl.querySelector("#sapiDelPreset");
      if (delBtn) {
        delBtn.onclick = function () {
          if (state.presets.length <= 1) return;
          state.presets.splice(state.selectedIndex, 1);
          state.selectedIndex = Math.max(0, state.selectedIndex - 1);
          saveState(state);
          notice = { ok: true, text: "已删除该副 API 方案" };
          render();
        };
      }

      _modalEl.querySelector("#sapiToggleKey").onclick = function () {
        syncInputsToPreset();
        showKey = !showKey;
        render();
      };

      var modelSel = _modalEl.querySelector("#sapiModelSelect");
      if (modelSel) {
        modelSel.onchange = function (e) {
          if (e.target.value) {
            _modalEl.querySelector("#sapiModel").value = e.target.value;
            syncInputsToPreset();
            saveState(state);
          }
        };
      }

      _modalEl.querySelector("#sapiFetchModels").onclick = async function () {
        syncInputsToPreset();
        var cur = getActivePreset(state);
        var btn = _modalEl.querySelector("#sapiFetchModels");
        btn.disabled = true;
        try {
          var models = await fetchAvailableModels(cur.url, cur.apiKey, cur.type);
          cur.models = models;
          if (!cur.model && models.length) cur.model = models[0];
          saveState(state);
          notice = { ok: true, text: "成功拉取 " + models.length + " 个可用模型" };
        } catch (err) {
          notice = { ok: false, text: "拉取模型失败：" + ((err && err.message) || err) };
        }
        render();
      };

      _modalEl.querySelector("#sapiSaveBtn").onclick = function () {
        syncInputsToPreset();
        saveState(state);
        notice = { ok: true, text: isSecondaryReady(state) ? "副 API 配置已保存并生效" : "配置已保存（开启总开关且填全地址/Key/模型后生效）" };
        render();
      };

      _modalEl.querySelector("#sapiTestBtn").onclick = async function () {
        syncInputsToPreset();
        saveState(state);
        var btn = _modalEl.querySelector("#sapiTestBtn");
        btn.disabled = true;
        btn.textContent = "测试中...";
        try {
          var res = await testConnection(getActivePreset(state));
          notice = { ok: true, text: "连通成功（" + res.ms + "ms）· 返回：" + res.preview };
        } catch (err) {
          notice = { ok: false, text: "连通失败：" + ((err && err.message) || err) };
        }
        render();
      };

      _modalEl.querySelectorAll("input[data-route-id]").forEach(function (chk) {
        chk.onchange = function () {
          syncInputsToPreset();
          state.routes[chk.getAttribute("data-route-id")] = Boolean(chk.checked);
          saveState(state);
          render();
        };
      });

      _modalEl.querySelector("#sapiPickRec").onclick = function () {
        ROUTE_CATALOG.forEach(function (r) { state.routes[r.id] = Boolean(r.recommended); });
        saveState(state);
        render();
      };
      _modalEl.querySelector("#sapiPickAll").onclick = function () {
        ROUTE_CATALOG.forEach(function (r) { state.routes[r.id] = true; });
        saveState(state);
        render();
      };
      _modalEl.querySelector("#sapiPickNone").onclick = function () {
        ROUTE_CATALOG.forEach(function (r) { state.routes[r.id] = false; });
        saveState(state);
        render();
      };
    }

    render();
    _modalEl.classList.add("open");
  }

  return {
    version: VERSION,
    STORAGE_KEY: STORAGE_KEY,
    CHANGE_EVENT: CHANGE_EVENT,
    ROUTE_CATALOG: ROUTE_CATALOG,
    loadState: loadState,
    saveState: saveState,
    getActivePreset: getActivePreset,
    isSecondaryReady: isSecondaryReady,
    shouldUseSecondary: shouldUseSecondary,
    getStatusSummary: getStatusSummary,
    buildChatEndpoint: buildChatEndpoint,
    buildModelsEndpoint: buildModelsEndpoint,
    detectScopeFromContext: detectScopeFromContext,
    resolveConfigForScope: resolveConfigForScope,
    callSecondaryChat: callSecondaryChat,
    tryRouteSendToLLM: tryRouteSendToLLM,
    tryDirectCompletion: tryDirectCompletion,
    fetchAvailableModels: fetchAvailableModels,
    testConnection: testConnection,
    openSettingsModal: openSettingsModal,
    closeSettingsModal: closeSettingsModal,
    getRuntimeStats: function () { return _runtimeStats; }
  };
});
