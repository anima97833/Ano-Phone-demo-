(function (global) {
  "use strict";

  function hexToUint8Array(hex) {
    var clean = String(hex || "").trim().replace(/^0x/i, "").replace(/\s+/g, "");
    if (!clean || clean.length % 2 !== 0) return new Uint8Array(0);
    var out = new Uint8Array(clean.length / 2);
    for (var i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    return out;
  }

  function cleanTextForDirectTts(rawText) {
    return String(rawText || "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/\[发表情\s*[:：][^\]]+\]/g, "")
      .replace(/\[表情\s*[:：][^\]]+\]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 600);
  }

  function resolveDirectTtsEndpoint(rawBaseUrl, protocol, groupId) {
    var base = String(rawBaseUrl || "").trim().replace(/\/+$/, "");
    if (!base) return "";
    if (!/^https?:\/\//i.test(base)) {
      base = "https://" + base;
    }

    var proto = protocol === "minimax_native" ? "minimax_native" : "openai_speech";
    var url = "";

    if (proto === "minimax_native") {
      if (/\/t2a_v2(\?.*)?$/i.test(base) || /\/text_to_speech(\?.*)?$/i.test(base)) {
        url = base;
      } else if (/\/v1$/i.test(base)) {
        url = base + "/t2a_v2";
      } else {
        url = base + "/v1/t2a_v2";
      }
      var gid = String(groupId || "").trim();
      if (gid && !/[?&]GroupId=/i.test(url)) {
        url += (url.indexOf("?") >= 0 ? "&" : "?") + "GroupId=" + encodeURIComponent(gid);
      }
      return url;
    }

    if (/\/audio\/speech(\?.*)?$/i.test(base)) {
      return base;
    }
    if (/\/v1$/i.test(base)) {
      return base + "/audio/speech";
    }
    return base + "/v1/audio/speech";
  }

  function diagnoseHttpError(status, errText, protocol) {
    var snippet = String(errText || "").trim().slice(0, 140);
    if (status === 401 || status === 403) {
      return "鉴权失败 (HTTP " + status + ")：请检查 API Key 是否正确或中转站余额是否充足。" + (snippet ? " " + snippet : "");
    }
    if (status === 404) {
      var tip = protocol === "minimax_native"
        ? "请确认反代支持 /v1/t2a_v2，或切换为「OpenAI 标准 (/v1/audio/speech)」协议。"
        : "请确认反代支持 /v1/audio/speech，或切换为「MiniMax 原生反代 (/v1/t2a_v2)」协议。";
      return "接口路径不存在 (HTTP 404)：" + tip;
    }
    return "直连合成失败 (HTTP " + status + ")：" + (snippet || "请检查模型名与音色 ID 是否匹配该中转站");
  }

  function diagnoseNetworkError(err) {
    var msg = (err && err.message) ? String(err.message) : String(err || "");
    if (/failed to fetch|networkerror|load failed|cors/i.test(msg)) {
      return "直连请求被拦截（通常是该反代站未开启浏览器跨域 CORS，或域名无法访问）。请更换支持 CORS 的反代地址，或联系中转站开启跨域头。";
    }
    return msg || "网络请求失败";
  }

  async function synthesizeDirectTts(opts) {
    var cfg = (opts && opts.cfg) || {};
    var charVoice = (opts && opts.charVoice) || {};
    var fetchFn = (opts && opts.fetchImpl) || global.fetch;

    var baseUrl = String(cfg.openaiCompatBaseUrl || "").trim();
    var apiKey = String(cfg.openaiCompatApiKey || "").trim();
    var protocol = cfg.openaiCompatProtocol === "minimax_native" ? "minimax_native" : "openai_speech";
    var model = String(cfg.openaiCompatModel || (protocol === "minimax_native" ? "speech-2.8-hd" : "tts-1")).trim();
    var groupId = String(cfg.openaiCompatGroupId || "").trim();
    var voiceId = String(charVoice.openaiCompatVoiceId || cfg.openaiCompatDefaultVoice || "").trim();

    if (!baseUrl) throw new Error("请先填写反代 API 地址（Base URL）");
    if (!apiKey) throw new Error("请先填写反代 API Key");
    if (!voiceId) throw new Error("请先填写默认音色 ID 或在聊天设置中为该名士填写音色 ID");

    var cleanText = cleanTextForDirectTts(opts && opts.text);
    if (!cleanText) throw new Error("可朗读文本为空");

    var endpoint = resolveDirectTtsEndpoint(baseUrl, protocol, groupId);
    var speed = Number(charVoice.speed || 1.0);
    if (isNaN(speed) || speed < 0.5 || speed > 2.0) speed = 1.0;

    var payload;
    if (protocol === "minimax_native") {
      payload = {
        model: model,
        text: cleanText,
        stream: false,
        output_format: "hex",
        voice_setting: {
          voice_id: voiceId,
          speed: speed,
          vol: 1.0,
          pitch: Math.round(Number(charVoice.pitch || 0))
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: "mp3",
          channel: 1
        }
      };
      if (groupId) payload.group_id = groupId;
    } else {
      payload = {
        model: model,
        input: cleanText,
        voice: voiceId,
        speed: speed,
        response_format: "mp3"
      };
    }

    var res;
    try {
      res = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + apiKey
        },
        body: JSON.stringify(payload)
      });
    } catch (netErr) {
      throw new Error(diagnoseNetworkError(netErr));
    }

    if (!res.ok) {
      var errTxt = "";
      try { errTxt = await res.text(); } catch (e) {}
      throw new Error(diagnoseHttpError(res.status, errTxt, protocol));
    }

    var contentType = (res.headers && typeof res.headers.get === "function")
      ? String(res.headers.get("content-type") || "").toLowerCase()
      : "";

    if (protocol === "minimax_native" || contentType.indexOf("application/json") !== -1) {
      var json = await res.json().catch(function () { return {}; });
      if (json && json.base_resp && json.base_resp.status_code && json.base_resp.status_code !== 0) {
        throw new Error("MiniMax 反代返回错误：" + (json.base_resp.status_msg || json.base_resp.status_code));
      }
      if (json && json.error) {
        var emsg = typeof json.error === "string" ? json.error : (json.error.message || JSON.stringify(json.error));
        throw new Error("反代返回错误：" + emsg);
      }
      var hex = json && json.data && json.data.audio;
      if (hex && typeof hex === "string") {
        var bytes = hexToUint8Array(hex);
        if (!bytes.length) throw new Error("反代返回的音频数据为空");
        return {
          blob: new Blob([bytes], { type: "audio/mpeg" }),
          endpoint: endpoint,
          protocol: protocol
        };
      }
      throw new Error("反代返回了 JSON 但未包含音频流，请检查模型是否为语音模型（TTS）");
    }

    var blob = await res.blob();
    if (!blob || !blob.size) {
      throw new Error("反代返回了空音频文件");
    }
    return {
      blob: blob,
      endpoint: endpoint,
      protocol: protocol
    };
  }

  // ==================== 极简设置面板组件（0 Emoji，手绘 SVG） ====================
  function OpenAiCompatSettingsPanel(props) {
    var React = global.React;
    if (!React) return null;

    var cfg = props.cfg || {};
    var update = props.update;
    var inputStyle = props.inputStyle || {};
    var pillBtn = props.pillBtn || function () { return {}; };

    var testState = React.useState({ busy: false, msg: "" });
    var testInfo = testState[0];
    var setTestInfo = testState[1];

    var proto = cfg.openaiCompatProtocol === "minimax_native" ? "minimax_native" : "openai_speech";
    var resolvedUrl = resolveDirectTtsEndpoint(cfg.openaiCompatBaseUrl, proto, cfg.openaiCompatGroupId);

    var handleDirectTest = async function () {
      if (testInfo.busy) return;
      setTestInfo({ busy: true, msg: "正在直连测试语音合成..." });
      try {
        var out = await synthesizeDirectTts({
          text: "你好，反代直连语音测试成功。",
          cfg: cfg,
          charVoice: { openaiCompatVoiceId: cfg.openaiCompatDefaultVoice || "alloy", speed: 1.0 }
        });
        if (typeof Audio !== "undefined" && out && out.blob) {
          var url = URL.createObjectURL(out.blob);
          var audio = new Audio(url);
          audio.onended = function () { URL.revokeObjectURL(url); };
          audio.play().catch(function () {});
        }
        setTestInfo({ busy: false, msg: "直连合成成功（无需 Cloudflare Worker），已播放试听音频。" });
      } catch (err) {
        setTestInfo({ busy: false, msg: err.message || "直连测试失败" });
      }
    };

    var modelPresets = proto === "minimax_native"
      ? ["speech-2.8-hd", "speech-02-hd", "speech-02-turbo"]
      : ["tts-1", "gpt-4o-mini-tts", "speech-2.8-hd", "speech-02-hd"];

    return React.createElement(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          padding: "10px",
          borderRadius: "10px",
          background: "#F7F5EF",
          border: "1px solid #E3DCCF",
          marginBottom: "10px"
        }
      },
      React.createElement(
        "div",
        { style: { fontSize: "11px", color: "#4D6959", fontWeight: "bold", lineHeight: "1.45" } },
        "直连模式无需配置 Cloudflare Worker：支持 OneAPI / NewAPI / OpenAI 兼容反代与 MiniMax 反代站。"
      ),
      React.createElement(
        "div",
        { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
        [
          { key: "openai_speech", label: "OpenAI 标准 (/v1/audio/speech)" },
          { key: "minimax_native", label: "MiniMax 原生反代 (/v1/t2a_v2)" }
        ].map(function (item) {
          return React.createElement(
            "button",
            {
              key: item.key,
              type: "button",
              onClick: function () { update({ openaiCompatProtocol: item.key }); },
              style: pillBtn(proto === item.key)
            },
            item.label
          );
        })
      ),
      React.createElement("input", {
        type: "text",
        value: cfg.openaiCompatBaseUrl || "",
        placeholder: proto === "minimax_native"
          ? "反代地址，如 https://你的反代域名/v1"
          : "反代地址，如 https://你的反代域名/v1（自动补全 /audio/speech）",
        onChange: function (e) { update({ openaiCompatBaseUrl: e.target.value }); },
        style: inputStyle
      }),
      resolvedUrl && React.createElement(
        "div",
        { style: { fontSize: "10.5px", color: "#7C7466", wordBreak: "break-all" } },
        "实际请求地址：" + resolvedUrl
      ),
      React.createElement("input", {
        type: "password",
        value: cfg.openaiCompatApiKey || "",
        placeholder: "反代 API Key（sk-...）",
        onChange: function (e) { update({ openaiCompatApiKey: e.target.value }); },
        style: inputStyle
      }),
      proto === "minimax_native" && React.createElement("input", {
        type: "text",
        value: cfg.openaiCompatGroupId || "",
        placeholder: "MiniMax Group ID（可选，视反代要求填写）",
        onChange: function (e) { update({ openaiCompatGroupId: e.target.value }); },
        style: inputStyle
      }),
      React.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "4px" } },
        React.createElement("input", {
          type: "text",
          value: cfg.openaiCompatModel || "",
          placeholder: "语音模型名（如 tts-1 / speech-2.8-hd / speech-02-hd）",
          onChange: function (e) { update({ openaiCompatModel: e.target.value }); },
          style: inputStyle
        }),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "5px", flexWrap: "wrap" } },
          modelPresets.map(function (m) {
            return React.createElement(
              "button",
              {
                key: m,
                type: "button",
                onClick: function () { update({ openaiCompatModel: m }); },
                style: Object.assign({}, pillBtn((cfg.openaiCompatModel || "") === m), { fontSize: "10px", padding: "3px 8px" })
              },
              m
            );
          })
        )
      ),
      React.createElement("input", {
        type: "text",
        value: cfg.openaiCompatDefaultVoice || "",
        placeholder: "默认兜底音色 ID（如 alloy / nova 或 MiniMax 音色 ID）",
        onChange: function (e) { update({ openaiCompatDefaultVoice: e.target.value }); },
        style: inputStyle
      }),
      React.createElement(
        "button",
        {
          type: "button",
          disabled: testInfo.busy,
          onClick: handleDirectTest,
          style: {
            padding: "7px 10px",
            borderRadius: "8px",
            border: "none",
            background: "#5E6756",
            color: "#FFFFFF",
            fontSize: "11.5px",
            fontWeight: "bold",
            cursor: testInfo.busy ? "wait" : "pointer",
            opacity: testInfo.busy ? 0.6 : 1
          }
        },
        testInfo.busy ? "直连合成测试中..." : "测试直连语音合成（免 Worker）"
      ),
      testInfo.msg && React.createElement(
        "div",
        { style: { fontSize: "11px", color: "#5C5446", lineHeight: "1.45" } },
        testInfo.msg
      )
    );
  }

  function OpenAiCompatCharVoiceInput(props) {
    var React = global.React;
    if (!React) return null;

    var vp = props.vp || {};
    var update = props.update;
    var cfg = props.cfg || {};
    var inputStyle = props.inputStyle || {};
    var proto = cfg.openaiCompatProtocol === "minimax_native" ? "minimax_native" : "openai_speech";

    return React.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "6px" } },
      React.createElement("input", {
        type: "text",
        value: vp.openaiCompatVoiceId || "",
        placeholder: proto === "minimax_native"
          ? "填入该名士的 MiniMax Voice ID（留空则用默认音色）"
          : "填入音色 ID（如 alloy / nova 或中转站提供的 MiniMax 音色 ID）",
        onChange: function (e) { update({ openaiCompatVoiceId: e.target.value }); },
        style: inputStyle
      }),
      proto === "openai_speech" && React.createElement(
        "div",
        { style: { display: "flex", gap: "5px", flexWrap: "wrap" } },
        ["alloy", "echo", "fable", "onyx", "nova", "shimmer"].map(function (v) {
          var act = (vp.openaiCompatVoiceId || "") === v;
          return React.createElement(
            "button",
            {
              key: v,
              type: "button",
              onClick: function () { update({ openaiCompatVoiceId: v }); },
              style: {
                padding: "2px 8px",
                borderRadius: "999px",
                border: act ? "1px solid #5E6756" : "1px solid #D5CFC2",
                background: act ? "#5E6756" : "#FAF8F3",
                color: act ? "#FFF" : "#5A584F",
                fontSize: "10.5px",
                cursor: "pointer"
              }
            },
            v
          );
        })
      )
    );
  }

  global.VoiceOpenAiCompatAdapter = {
    hexToUint8Array: hexToUint8Array,
    cleanTextForDirectTts: cleanTextForDirectTts,
    resolveDirectTtsEndpoint: resolveDirectTtsEndpoint,
    diagnoseHttpError: diagnoseHttpError,
    diagnoseNetworkError: diagnoseNetworkError,
    synthesizeDirectTts: synthesizeDirectTts,
    OpenAiCompatSettingsPanel: OpenAiCompatSettingsPanel,
    OpenAiCompatCharVoiceInput: OpenAiCompatCharVoiceInput
  };
})(typeof window !== "undefined" ? window : globalThis);

