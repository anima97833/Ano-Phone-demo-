/**
 * Milvus/han_workshop_resilience_guard.js
 * 「东汉工坊 · 通信与 AI 韧性守卫模块」（独立模块化引擎，零改动 app.min.js）
 *
 * 解决跨全部 25+ 东汉工坊子应用的移动端/桌面端「调用一次 AI 后按钮点不动」隐患：
 * 1. 全局工坊 AI 65 秒硬超时熔断 + settled 单次回调锁（仅针对 disableMCP: true 的工坊调用，不影响传讯主链路）
 * 2. AI 返回/异常/页面切回前台时自动清理残留全屏氛围粒子层（.ambient-effect-layer/.ambient-overlay）
 * 3. 自动为所有挂载的东汉工坊全屏容器（含旧版 perfume/stall 等桥接）补齐 touchAction: "manipulation"
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_RESILIENCE_GUARD__) return;
  global.__MILVUS_HAN_WORKSHOP_RESILIENCE_GUARD__ = true;

  var VERSION = "1.0.0";
  var WORKSHOP_AI_TIMEOUT_MS = 65000;

  function findActiveWorkshopOverlays() {
    if (typeof document === "undefined" || !document.querySelectorAll) return [];
    return Array.prototype.slice.call(
      document.querySelectorAll('[id^="milvus-han-workshop-"][id$="-overlay"], [id*="workshop"][id*="overlay"]')
    );
  }

  function healIframeHitTest() {
    try {
      var overlays = findActiveWorkshopOverlays();
      if (!overlays.length) return false;

      // 1. 为所有活跃工坊全屏容器补齐 touchAction: "manipulation"，杜绝移动端点击吞噬
      for (var i = 0; i < overlays.length; i++) {
        var ov = overlays[i];
        if (ov && ov.style && ov.style.touchAction !== "manipulation") {
          ov.style.touchAction = "manipulation";
        }
      }

      // 2. 清理任何误盖在工坊全屏 iframe 上方的 z-index:999999 氛围粒子层
      if (typeof document !== "undefined" && document.querySelectorAll) {
        var ambients = document.querySelectorAll(".ambient-effect-layer, .ambient-overlay");
        for (var j = 0; j < ambients.length; j++) {
          if (ambients[j] && ambients[j].parentNode) {
            ambients[j].parentNode.removeChild(ambients[j]);
          }
        }
      }
      if (global.liveReactionEngine && typeof global.liveReactionEngine.clearActiveEffect === "function") {
        try { global.liveReactionEngine.clearActiveEffect(); } catch (_) {}
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function wrapWorkshopSendToLLM() {
    if (typeof global.sendToLLM !== "function") return false;
    if (global.sendToLLM.__han_workshop_resilience_hooked) return true;

    var prevSendToLLM = global.sendToLLM;
    var guardedSendToLLM = function (messages, customConfigOrChunk, onFinish, onError) {
      var isWorkshopCall = Boolean(
        customConfigOrChunk &&
        typeof customConfigOrChunk === "object" &&
        customConfigOrChunk.disableMCP === true
      );

      if (!isWorkshopCall) {
        return prevSendToLLM.apply(this, arguments);
      }

      var timeoutMs = (typeof customConfigOrChunk.timeoutMs === "number" && customConfigOrChunk.timeoutMs >= 5000)
        ? customConfigOrChunk.timeoutMs
        : WORKSHOP_AI_TIMEOUT_MS;

      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        healIframeHitTest();
        if (typeof onError === "function") {
          try { onError(new Error("AI 响应超时，已自动解锁界面")); } catch (_) {}
        }
      }, timeoutMs);

      var safeOnFinish = function (reply) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        healIframeHitTest();
        if (typeof onFinish === "function") {
          return onFinish(reply);
        }
      };

      var safeOnError = function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        healIframeHitTest();
        if (typeof onError === "function") {
          return onError(err);
        }
      };

      try {
        var ret = prevSendToLLM.call(this, messages, customConfigOrChunk, safeOnFinish, safeOnError);
        if (ret && typeof ret.catch === "function") {
          ret.catch(function (asyncErr) {
            safeOnError(asyncErr || new Error("AI 请求异常中断"));
          });
        }
        return ret;
      } catch (syncErr) {
        safeOnError(syncErr || new Error("AI 调用初始化失败"));
        return undefined;
      }
    };

    guardedSendToLLM.__han_workshop_resilience_hooked = true;
    guardedSendToLLM.__mcp_intercepted = Boolean(prevSendToLLM.__mcp_intercepted);
    guardedSendToLLM.__ambient_hooked = Boolean(prevSendToLLM.__ambient_hooked);
    global.sendToLLM = guardedSendToLLM;
    return true;
  }

  function installObservers() {
    wrapWorkshopSendToLLM();
    if (typeof global.addEventListener === "function") {
      global.addEventListener("DOMContentLoaded", wrapWorkshopSendToLLM);
      global.addEventListener("load", wrapWorkshopSendToLLM);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) healIframeHitTest();
      });
      if (typeof MutationObserver === "function" && document.body) {
        var obs = new MutationObserver(function (muts) {
          for (var i = 0; i < muts.length; i++) {
            var added = muts[i].addedNodes;
            if (!added || !added.length) continue;
            for (var j = 0; j < added.length; j++) {
              var node = added[j];
              if (node && node.nodeType === 1) {
                var id = node.id || "";
                var cls = typeof node.className === "string" ? node.className : "";
                if (id.indexOf("milvus-han-workshop-") === 0 || cls.indexOf("ambient-") >= 0) {
                  healIframeHitTest();
                  return;
                }
              }
            }
          }
        });
        obs.observe(document.body, { childList: true });
      }
    }
    // 短周期重检，确保在其他插件二次封装 sendToLLM 后仍维持最外层熔断保护
    var tries = 0;
    var iv = setInterval(function () {
      tries += 1;
      wrapWorkshopSendToLLM();
      if (tries >= 12) clearInterval(iv);
    }, 1500);
  }

  installObservers();

  global.HanWorkshopResilienceGuard = {
    version: VERSION,
    WORKSHOP_AI_TIMEOUT_MS: WORKSHOP_AI_TIMEOUT_MS,
    wrapWorkshopSendToLLM: wrapWorkshopSendToLLM,
    healIframeHitTest: healIframeHitTest
  };
})(typeof window !== "undefined" ? window : globalThis);

