/**
 * Milvus/chat_singing_ui.js (v1.0)
 * 传讯角色唱歌系统独立 UI 模块（零 Emoji，纯细线矢量 SVG，宣纸朱砂墨韵风格）
 * - 导出 window.ChatSingingUI：
 *   1. renderSongBubble(msg, chatData)             传讯黑胶唱条气泡
 *   2. renderActionButton(chatData, onPushMessage) 传讯工具栏「请TA唱歌」按钮与点歌弹窗
 *   3. CharacterSingingCard                        名士设置页唱歌音色配置卡
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_CHAT_SINGING_UI_LOADED__) return;
  global.__MILVUS_CHAT_SINGING_UI_LOADED__ = true;

  function injectStylesOnce() {
    if (typeof document === "undefined") return;
    if (document.getElementById("milvus-chat-singing-styles")) return;
    const style = document.createElement("style");
    style.id = "milvus-chat-singing-styles";
    style.textContent = [
      "@keyframes mvVinylSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }",
      "@keyframes mvSingPulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }",
      ".mv-vinyl-spinning { animation: mvVinylSpin 4.2s linear infinite; transform-origin: center; }",
      ".mv-sing-pulse { animation: mvSingPulse 1.4s ease-in-out infinite; }",
      ".mv-sing-modal-mask { position: fixed; inset: 0; z-index: 99990; background: rgba(24, 18, 16, 0.56); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 14px; }",
      ".mv-sing-modal-card { width: 100%; max-width: 430px; max-height: 88vh; overflow-y: auto; background: #fcf9f3; border: 1px solid rgba(139, 98, 72, 0.28); border-radius: 18px; box-shadow: 0 20px 50px rgba(24, 16, 12, 0.32); color: #362c27; font-family: 'Noto Sans SC', sans-serif; }",
      ".mv-sing-btn { border: 1px solid rgba(139, 98, 72, 0.28); background: #fffdf9; color: #4a3b34; border-radius: 10px; padding: 6px 11px; font-size: 12px; cursor: pointer; transition: all 0.15s ease; touch-action: manipulation; }",
      ".mv-sing-btn:hover { background: #f4ece1; }",
      ".mv-sing-btn-primary { border: 1px solid #9e3b2e; background: linear-gradient(135deg, #b24637, #8e2f24); color: #fffaf4; font-weight: 600; }",
      ".mv-sing-btn-primary:hover { filter: brightness(1.06); }",
      ".mv-sing-btn-primary:disabled { opacity: 0.48; cursor: not-allowed; }",
      ".mv-sing-input { width: 100%; box-sizing: border-box; border: 1px solid rgba(139, 98, 72, 0.3); background: #fffdf9; border-radius: 10px; padding: 8px 10px; font-size: 12px; color: #362c27; outline: none; }",
      ".mv-sing-input:focus { border-color: #a64032; }"
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  function getReact() {
    return global.React;
  }

  function getEngine() {
    return global.ChatSingingEngine;
  }

  // ==========================================
  // 矢量 SVG 图标（零 Emoji）
  // ==========================================
  function SvgMusicNote(size = 20, color = "currentColor") {
    const React = getReact();
    return React.createElement(
      "svg",
      { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: color, strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round" },
      React.createElement("path", { d: "M9 18V5l12-2v13" }),
      React.createElement("circle", { cx: "6", cy: "18", r: "3" }),
      React.createElement("circle", { cx: "18", cy: "16", r: "3" })
    );
  }

  function SvgVinyl(size = 34, spinning = false) {
    const React = getReact();
    return React.createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 36 36",
        fill: "none",
        className: spinning ? "mv-vinyl-spinning" : ""
      },
      React.createElement("circle", { cx: "18", cy: "18", r: "16.5", fill: "#282220", stroke: "#c49a6c", strokeWidth: "1.2" }),
      React.createElement("circle", { cx: "18", cy: "18", r: "12.5", stroke: "rgba(255,244,230,0.18)", strokeWidth: "0.9" }),
      React.createElement("circle", { cx: "18", cy: "18", r: "9.2", stroke: "rgba(255,244,230,0.16)", strokeWidth: "0.8" }),
      React.createElement("circle", { cx: "18", cy: "18", r: "5.8", fill: "#a63d30" }),
      React.createElement("circle", { cx: "18", cy: "18", r: "1.8", fill: "#fcf9f3" })
    );
  }

  function SvgPlayPause(playing, size = 14) {
    const React = getReact();
    if (playing) {
      return React.createElement(
        "svg",
        { width: size, height: size, viewBox: "0 0 16 16", fill: "currentColor" },
        React.createElement("rect", { x: "3.5", y: "2.5", width: "3", height: "11", rx: "1" }),
        React.createElement("rect", { x: "9.5", y: "2.5", width: "3", height: "11", rx: "1" })
      );
    }
    return React.createElement(
      "svg",
      { width: size, height: size, viewBox: "0 0 16 16", fill: "currentColor" },
      React.createElement("path", { d: "M4 2.5L13.5 8L4 13.5V2.5Z" })
    );
  }

  function SvgStar(filled, size = 13) {
    const React = getReact();
    return React.createElement(
      "svg",
      { width: size, height: size, viewBox: "0 0 24 24", fill: filled ? "#c27829" : "none", stroke: filled ? "#c27829" : "#8a7a70", strokeWidth: "1.8", strokeLinejoin: "round" },
      React.createElement("polygon", { points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" })
    );
  }

  function SvgDownload(size = 13) {
    const React = getReact();
    return React.createElement(
      "svg",
      { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "#7a6a60", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" },
      React.createElement("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
      React.createElement("polyline", { points: "7 10 12 15 17 10" }),
      React.createElement("line", { x1: "12", y1: "15", x2: "12", y2: "3" })
    );
  }

  // ==========================================
  // 1. 传讯黑胶唱条气泡组件
  // ==========================================
  function SongBubbleView({ msg, chatData }) {
    const React = getReact();
    const eng = getEngine();
    const songId = (msg && (msg.songId || (msg.songMeta && msg.songMeta.songId))) || "";
    const [rec, setRec] = React.useState(() => (msg && msg.songMeta ? { ...msg.songMeta } : null));
    const [pb, setPb] = React.useState(() => (eng ? eng.getPlaybackState() : { songId: "", playing: false, currentTime: 0, duration: 0 }));
    const [playErr, setPlayErr] = React.useState("");

    React.useEffect(() => {
      injectStylesOnce();
      if (!eng || !songId) return;
      let alive = true;
      eng.getSongRecord(songId).then((r) => {
        if (alive && r) setRec(r);
      }).catch(() => {});

      const onUpdated = (e) => {
        if (e && e.detail && e.detail.songId === songId && e.detail.record) {
          setRec(e.detail.record);
        }
      };
      const onPlayback = (e) => {
        if (e && e.detail) setPb({ ...e.detail });
      };
      global.addEventListener("milvus-singing-updated", onUpdated);
      global.addEventListener("milvus-singing-playback", onPlayback);
      return () => {
        alive = false;
        global.removeEventListener("milvus-singing-updated", onUpdated);
        global.removeEventListener("milvus-singing-playback", onPlayback);
      };
    }, [songId]);

    const status = (rec && rec.status) || "ready";
    const isBusy = status === "queued" || status === "slicing" || status === "uploading" || status === "synthesizing" || status === "downloading";
    const isPlaying = !!(pb && pb.playing && pb.songId === songId);
    const totalDur = (isPlaying && pb.duration > 0) ? pb.duration : ((rec && rec.duration) || 0);
    const curTime = isPlaying ? (pb.currentTime || 0) : 0;
    const pct = totalDur > 0 ? Math.min(100, (curTime / totalDur) * 100) : 0;
    const engineLabel = rec && rec.engine === "replicate_rvc" ? "RVC 翻唱" : "Seed-VC 清唱";

    const handleTogglePlay = async (e) => {
      e.stopPropagation();
      if (!eng || !songId || isBusy || status === "failed") return;
      setPlayErr("");
      try {
        await eng.togglePlaySong(songId);
      } catch (err) {
        setPlayErr((err && err.message) || "播放失败");
      }
    };

    const handleStar = async (e) => {
      e.stopPropagation();
      if (!eng || !songId) return;
      const next = await eng.toggleStarSong(songId).catch(() => null);
      if (next) setRec(next);
    };

    const handleDownload = (e) => {
      e.stopPropagation();
      if (!eng || !songId) return;
      eng.downloadSong(songId).catch(() => {});
    };

    return React.createElement(
      "div",
      {
        style: {
          minWidth: "228px",
          maxWidth: "276px",
          background: "linear-gradient(155deg, #fffdf8 0%, #f5eee3 100%)",
          border: "1px solid rgba(158, 59, 46, 0.24)",
          borderRadius: "14px",
          padding: "10px 12px",
          color: "#362c27",
          boxShadow: "0 4px 14px rgba(54, 40, 32, 0.08)"
        }
      },
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "10px" } },
        React.createElement(
          "button",
          {
            type: "button",
            onClick: handleTogglePlay,
            disabled: isBusy || status === "failed",
            style: {
              position: "relative",
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              border: "none",
              padding: 0,
              background: "transparent",
              cursor: isBusy || status === "failed" ? "default" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            },
            title: isPlaying ? "暂停" : "播放"
          },
          SvgVinyl(40, isPlaying || isBusy),
          !isBusy && status !== "failed" && React.createElement(
            "span",
            {
              style: {
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fffaf4"
              }
            },
            SvgPlayPause(isPlaying, 12)
          )
        ),
        React.createElement(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          React.createElement(
            "div",
            {
              style: {
                fontSize: "13px",
                fontWeight: 600,
                color: "#2d231f",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }
            },
            (rec && rec.title) || (msg && msg.text) || "翻唱曲目"
          ),
          React.createElement(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: "6px",
                marginTop: "3px",
                fontSize: "11px",
                color: "#7e6d63"
              }
            },
            React.createElement(
              "span",
              {
                style: {
                  padding: "1px 6px",
                  borderRadius: "999px",
                  background: "rgba(158, 59, 46, 0.1)",
                  color: "#9e3b2e",
                  fontSize: "10px",
                  fontWeight: 500
                }
              },
              engineLabel
            ),
            React.createElement("span", null, eng ? eng.formatDuration(totalDur) : "")
          )
        )
      ),
      isBusy && React.createElement(
        "div",
        {
          className: "mv-sing-pulse",
          style: {
            marginTop: "8px",
            fontSize: "11px",
            color: "#8e4838",
            background: "rgba(158, 59, 46, 0.06)",
            borderRadius: "8px",
            padding: "5px 8px"
          }
        },
        (rec && rec.stageText) || "正在开嗓翻唱中..."
      ),
      status === "failed" && React.createElement(
        "div",
        {
          style: {
            marginTop: "8px",
            fontSize: "11px",
            color: "#a22e22",
            background: "rgba(174, 48, 34, 0.08)",
            borderRadius: "8px",
            padding: "6px 8px",
            lineHeight: 1.45,
            wordBreak: "break-word"
          }
        },
        (rec && rec.error) || "翻唱未完成，请检查网络或音色配置"
      ),
      status === "ready" && React.createElement(
        "div",
        { style: { marginTop: "8px" } },
        React.createElement(
          "div",
          {
            style: {
              height: "4px",
              borderRadius: "999px",
              background: "rgba(139, 98, 72, 0.18)",
              overflow: "hidden"
            }
          },
          React.createElement("div", {
            style: {
              width: `${pct}%`,
              height: "100%",
              background: "linear-gradient(90deg, #b24637, #d08c55)",
              transition: "width 0.15s linear"
            }
          })
        ),
        React.createElement(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: "6px",
              fontSize: "10px",
              color: "#8a7a70"
            }
          },
          React.createElement("span", null, isPlaying ? `${eng.formatDuration(curTime)} / ${eng.formatDuration(totalDur)}` : `${(rec && rec.charName) || (chatData && chatData.name) || "名士"} 演唱`),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "8px" } },
            React.createElement(
              "button",
              {
                type: "button",
                onClick: handleStar,
                title: rec && rec.starred ? "取消收藏" : "收藏防清理",
                style: { border: "none", background: "transparent", padding: "2px", cursor: "pointer", display: "flex" }
              },
              SvgStar(!!(rec && rec.starred), 13)
            ),
            React.createElement(
              "button",
              {
                type: "button",
                onClick: handleDownload,
                title: "下载音频到本地",
                style: { border: "none", background: "transparent", padding: "2px", cursor: "pointer", display: "flex" }
              },
              SvgDownload(13)
            )
          )
        )
      ),
      playErr && React.createElement("div", { style: { marginTop: "4px", fontSize: "11px", color: "#a22e22" } }, playErr)
    );
  }

  // ==========================================
  // 2. 角色唱歌音色配置卡（传讯设置页 & 弹窗共用）
  // ==========================================
  function CharacterSingingCard({ charId, charName, compact = false }) {
    const React = getReact();
    const eng = getEngine();
    const autoEng = global.ChatSingingAutonomyEngine;
    const [profile, setProfile] = React.useState(null);
    const [cfg, setCfg] = React.useState(null);
    const [autoCfg, setAutoCfg] = React.useState(() => (autoEng ? autoEng.getAutonomyConfig(charId) : null));
    const [resolvedWorker, setResolvedWorker] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const [testing, setTesting] = React.useState(false);

    React.useEffect(() => {
      injectStylesOnce();
      if (!eng) return;
      let alive = true;
      if (autoEng) setAutoCfg(autoEng.getAutonomyConfig(charId));
      Promise.all([
        eng.getCharProfile(charId),
        eng.getConfig(),
        eng.resolveWorkerBaseUrl()
      ]).then(([p, c, wb]) => {
        if (!alive) return;
        setProfile(p);
        setCfg(c);
        setResolvedWorker(wb || "");
      }).catch(() => {});
      return () => { alive = false; };
    }, [charId]);

    if (!eng || !profile || !cfg) return null;

    const handleRefUpload = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      setNotice("正在保存干声素材...");
      try {
        const next = await eng.setCharReferenceVoice(charId, f);
        setProfile(next);
        setNotice(`已绑定角色干声：${next.refFileName}（${next.refDuration || "?"}秒）`);
      } catch (err) {
        setNotice(`保存失败：${err.message || err}`);
      }
    };

    const handleSaveProfile = async (patch) => {
      const next = await eng.saveCharProfile(charId, patch);
      setProfile(next);
    };

    const handleSaveCfg = async (patch) => {
      const next = await eng.saveConfig(patch);
      setCfg(next);
      const wb = await eng.resolveWorkerBaseUrl();
      setResolvedWorker(wb || "");
    };

    const handleTest = async () => {
      setTesting(true);
      setNotice("正在探测 Seed-VC 云端接口...");
      try {
        const r = await eng.testSeedVcConnection();
        setNotice(`连接成功（${r.viaWorker ? "已走 Worker 代理" : "直连模式"}，歌声接口${r.hasSvc ? "在线" : "未就绪"}）`);
      } catch (err) {
        setNotice(`连接失败：${err.message || err}（请确认已填 Cloudflare Worker 地址并部署最新版 cf_worker.js）`);
      } finally {
        setTesting(false);
      }
    };

    return React.createElement(
      "div",
      {
        style: {
          marginTop: compact ? "0" : "12px",
          padding: compact ? "0" : "12px",
          borderRadius: compact ? "0" : "14px",
          background: compact ? "transparent" : "rgba(252, 249, 243, 0.92)",
          border: compact ? "none" : "1px solid rgba(158, 59, 46, 0.22)"
        }
      },
      !compact && React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } },
        React.createElement("div", { style: { fontSize: "13px", fontWeight: 600, color: "#362c27" } }, `${charName || "名士"} · 唱歌翻唱音色`),
        React.createElement("span", { style: { fontSize: "11px", color: "#9e3b2e" } }, profile.engine === "replicate_rvc" ? "RVC 整曲" : "Seed-VC 零样本")
      ),
      React.createElement(
        "div",
        { style: { display: "flex", gap: "6px", marginBottom: "10px" } },
        React.createElement(
          "button",
          {
            type: "button",
            className: `mv-sing-btn ${profile.engine === "seed_vc" ? "mv-sing-btn-primary" : ""}`,
            style: { flex: 1 },
            onClick: () => handleSaveProfile({ engine: "seed_vc" })
          },
          "Seed-VC 零样本（免费）"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            className: `mv-sing-btn ${profile.engine === "replicate_rvc" ? "mv-sing-btn-primary" : ""}`,
            style: { flex: 1 },
            onClick: () => handleSaveProfile({ engine: "replicate_rvc" })
          },
          "Replicate RVC（整曲）"
        )
      ),
      profile.engine === "seed_vc"
        ? React.createElement(
            "div",
            { style: { padding: "10px", borderRadius: "10px", background: "#f7f1e6", marginBottom: "10px" } },
            React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "4px" } }, "角色 10~30 秒参考干声（无伴奏）"),
            React.createElement(
              "div",
              { style: { fontSize: "11px", color: "#6f5f55", marginBottom: "8px" } },
              profile.refFileName
                ? `已绑定：${profile.refFileName}（${profile.refDuration || "?"}秒）`
                : "尚未绑定干声，请上传角色 10~30 秒清晰说话音频（如 张飞-语音（13s）.mp3）"
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
              React.createElement(
                "label",
                { className: "mv-sing-btn mv-sing-btn-primary", style: { display: "inline-block" } },
                profile.refFileName ? "更换干声文件" : "上传角色干声",
                React.createElement("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: handleRefUpload })
              ),
              profile.refFileName && React.createElement(
                "button",
                {
                  type: "button",
                  className: "mv-sing-btn",
                  onClick: async () => {
                    const next = await eng.clearCharReferenceVoice(charId);
                    setProfile(next);
                    setNotice("已清除该角色干声");
                  }
                },
                "清除"
              )
            )
          )
        : React.createElement(
            "div",
            { style: { padding: "10px", borderRadius: "10px", background: "#f7f1e6", marginBottom: "10px" } },
            React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "4px" } }, "RVC v2 模型 .zip 直链（Hugging Face）"),
            React.createElement("input", {
              className: "mv-sing-input",
              placeholder: "https://huggingface.co/.../resolve/main/model.zip",
              value: profile.rvcModelUrl || "",
              onChange: (e) => handleSaveProfile({ rvcModelUrl: e.target.value })
            })
          ),
      React.createElement(
        "div",
        { style: { display: "grid", gap: "8px", paddingTop: "8px", borderTop: "1px dashed rgba(139, 98, 72, 0.24)" } },
        React.createElement(
          "div",
          null,
          React.createElement("div", { style: { fontSize: "11px", color: "#6f5f55", marginBottom: "3px" } }, "Hugging Face Token（hf_...，提升 Seed-VC 额度，仅存本机）"),
          React.createElement("input", {
            type: "password",
            className: "mv-sing-input",
            placeholder: "hf_xxxxxxxxxxxxxxxx",
            value: cfg.hfToken || "",
            onChange: (e) => handleSaveCfg({ hfToken: e.target.value })
          })
        ),
        profile.engine === "replicate_rvc" && React.createElement(
          "div",
          null,
          React.createElement("div", { style: { fontSize: "11px", color: "#6f5f55", marginBottom: "3px" } }, "Replicate API Token（r8_...，仅存本机）"),
          React.createElement("input", {
            type: "password",
            className: "mv-sing-input",
            placeholder: "r8_xxxxxxxxxxxxxxxx",
            value: cfg.replicateToken || "",
            onChange: (e) => handleSaveCfg({ replicateToken: e.target.value })
          })
        ),
        React.createElement(
          "div",
          null,
          React.createElement(
            "div",
            { style: { fontSize: "11px", color: "#6f5f55", marginBottom: "3px" } },
            resolvedWorker && !cfg.workerBaseUrl
              ? `Cloudflare Worker 转发地址（已自动继承语音设置：${resolvedWorker}）`
              : "Cloudflare Worker 转发地址（推荐填写，避免跨域拦截）"
          ),
          React.createElement("input", {
            className: "mv-sing-input",
            placeholder: "https://your-worker.workers.dev",
            value: cfg.workerBaseUrl || "",
            onChange: (e) => handleSaveCfg({ workerBaseUrl: e.target.value })
          })
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "8px", alignItems: "center" } },
          React.createElement(
            "button",
            { type: "button", className: "mv-sing-btn", disabled: testing, onClick: handleTest },
            testing ? "探测中..." : "测试 Seed-VC 连接"
          )
        )
      ),
      notice && React.createElement(
        "div",
        { style: { marginTop: "8px", fontSize: "11px", color: "#8e4838", lineHeight: 1.45 } },
        notice
      ),
      autoEng && autoCfg && React.createElement(
        "div",
        { style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px dashed rgba(139, 98, 72, 0.24)" } },
        React.createElement(
          "div",
          { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } },
          React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, color: "#362c27" } }, "自主决定开嗓频率"),
          React.createElement("span", { style: { fontSize: "10px", color: "#7e6d63" } }, `今日新唱 ${autoCfg.todayNewCount || 0}/${autoCfg.dailyLimit || 3}`)
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "6px", marginBottom: "6px" } },
          (autoEng.TIER_META || []).map((t) =>
            React.createElement(
              "button",
              {
                key: t.id,
                type: "button",
                className: `mv-sing-btn ${autoCfg.tier === t.id ? "mv-sing-btn-primary" : ""}`,
                style: { flex: 1, padding: "5px 6px", fontSize: "11px" },
                onClick: () => setAutoCfg(autoEng.saveAutonomyConfig(charId, { tier: t.id }))
              },
              t.label
            )
          )
        ),
        React.createElement(
          "div",
          { style: { fontSize: "11px", color: "#7e6d63", marginBottom: "6px", lineHeight: 1.4 } },
          ((autoEng.TIER_META || []).find((x) => x.id === autoCfg.tier) || {}).desc || ""
        ),
        autoCfg.tier !== "off" && React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", fontSize: "11px", color: "#5e4e44" } },
          React.createElement("span", null, "每日自主新唱上限（防烧免费额度）"),
          React.createElement(
            "select",
            {
              className: "mv-sing-input",
              style: { width: "84px", padding: "4px 6px" },
              value: autoCfg.dailyLimit || 3,
              onChange: (e) => setAutoCfg(autoEng.saveAutonomyConfig(charId, { dailyLimit: Number(e.target.value) }))
            },
            [1, 2, 3, 5, 8, 10].map((n) => React.createElement("option", { key: n, value: n }, `${n} 首/天`))
          )
        )
      )
    );
  }

  // ==========================================
  // 2.5 备唱曲库管理页签（供名士自主挑歌）
  // ==========================================
  function RepertoireManagerTab({ charId, charName }) {
    const React = getReact();
    const eng = getEngine();
    const autoEng = global.ChatSingingAutonomyEngine;
    const [items, setItems] = React.useState([]);
    const [file, setFile] = React.useState(null);
    const [title, setTitle] = React.useState("");
    const [scope, setScope] = React.useState("global"); // "global" | charId
    const [selectedTags, setSelectedTags] = React.useState(["深夜思念"]);
    const [customTag, setCustomTag] = React.useState("");
    const [pitchHint, setPitchHint] = React.useState(0);
    const [wave, setWave] = React.useState(null);
    const [clipStart, setClipStart] = React.useState(0);
    const [clipEnd, setClipEnd] = React.useState(22);
    const [saving, setSaving] = React.useState(false);
    const [msg, setMsg] = React.useState("");

    const reload = () => {
      if (!eng) return;
      eng.listRepertoireItems(charId).then(setItems).catch(() => {});
    };

    React.useEffect(() => {
      reload();
      return () => { if (autoEng) autoEng.stopRepertoirePreview(); };
    }, [charId]);

    if (!eng || !autoEng) {
      return React.createElement("div", { style: { fontSize: "12px", color: "#8a7a70", padding: "16px 0", textAlign: "center" } }, "备唱曲库引擎未加载");
    }

    const handlePick = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      setMsg("");
      setFile(f);
      setTitle(f.name.replace(/\.(mp3|wav|m4a|ogg|flac)$/i, ""));
      try {
        const info = await eng.analyzeAudioFile(f, 48);
        setWave(info);
        const dur = info.duration || 25;
        if (dur <= 28) {
          setClipStart(0);
          setClipEnd(Math.round(dur));
        } else {
          const s = Math.round(Math.min(dur - 22, dur * 0.35));
          setClipStart(Math.max(0, s));
          setClipEnd(Math.min(Math.round(dur), s + 22));
        }
      } catch (err) {
        setWave(null);
        setMsg(`音频解析失败：${err.message || err}`);
      }
    };

    const toggleTag = (t) => {
      setSelectedTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t].slice(0, 5)));
    };

    const handleAdd = async () => {
      if (!file || saving) return;
      setSaving(true);
      setMsg("正在裁剪高潮并存入本地曲库...");
      try {
        const extra = customTag.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
        const allTags = Array.from(new Set([...selectedTags, ...extra])).slice(0, 6);
        await autoEng.addRepertoireFromFile({
          file,
          title,
          scope,
          moodTags: allTags,
          startSec: clipStart,
          endSec: clipEnd,
          pitchHint
        });
        setFile(null);
        setTitle("");
        setWave(null);
        setCustomTag("");
        setMsg("已加入备唱曲库！现在在传讯里对名士说「给我唱首歌」即可触发");
        reload();
      } catch (err) {
        setMsg(`入库失败：${err.message || err}`);
      } finally {
        setSaving(false);
      }
    };

    const durMax = wave ? Math.max(1, Math.round(wave.duration)) : 60;

    return React.createElement(
      "div",
      { style: { display: "grid", gap: "10px" } },
      React.createElement(
        "div",
        { style: { padding: "10px", borderRadius: "12px", background: "#f7f1e6", display: "grid", gap: "8px" } },
        React.createElement("div", { style: { fontSize: "12px", fontWeight: 600 } }, "添加歌曲到备唱曲库（供名士自主挑选）"),
        React.createElement(
          "label",
          { className: "mv-sing-btn", style: { display: "block", textAlign: "center", borderStyle: "dashed", padding: "10px" } },
          file ? `已选：${file.name}` : "选择歌曲文件（建议清唱或轻伴奏 MP3）",
          React.createElement("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: handlePick })
        ),
        file && React.createElement("input", {
          className: "mv-sing-input",
          value: title,
          onChange: (e) => setTitle(e.target.value),
          placeholder: "曲名（名士点唱时显示的名称）"
        }),
        wave && React.createElement(
          "div",
          { style: { display: "grid", gap: "5px", fontSize: "11px", color: "#6a5a50" } },
          React.createElement("div", null, `裁剪高潮片段：${eng.formatDuration(clipStart)} ~ ${eng.formatDuration(clipEnd)}（共 ${eng.formatDuration(clipEnd - clipStart)}）`),
          React.createElement(
            "label",
            { style: { display: "flex", alignItems: "center", gap: "8px" } },
            React.createElement("span", { style: { width: "44px" } }, "起点"),
            React.createElement("input", {
              type: "range",
              min: 0,
              max: Math.max(0, durMax - 5),
              value: clipStart,
              style: { flex: 1, accentColor: "#a63d30" },
              onChange: (e) => {
                const s = Number(e.target.value);
                setClipStart(s);
                if (clipEnd - s < 5) setClipEnd(Math.min(durMax, s + 15));
                if (clipEnd - s > 35) setClipEnd(Math.min(durMax, s + 35));
              }
            })
          ),
          React.createElement(
            "label",
            { style: { display: "flex", alignItems: "center", gap: "8px" } },
            React.createElement("span", { style: { width: "44px" } }, "终点"),
            React.createElement("input", {
              type: "range",
              min: Math.min(durMax, clipStart + 5),
              max: Math.min(durMax, clipStart + 35),
              value: Math.min(clipEnd, Math.min(durMax, clipStart + 35)),
              style: { flex: 1, accentColor: "#a63d30" },
              onChange: (e) => setClipEnd(Number(e.target.value))
            })
          )
        ),
        file && React.createElement(
          "div",
          { style: { display: "flex", gap: "6px" } },
          React.createElement(
            "button",
            {
              type: "button",
              className: `mv-sing-btn ${scope === "global" ? "mv-sing-btn-primary" : ""}`,
              style: { flex: 1, fontSize: "11px" },
              onClick: () => setScope("global")
            },
            "所有名士共用"
          ),
          React.createElement(
            "button",
            {
              type: "button",
              className: `mv-sing-btn ${scope === String(charId) ? "mv-sing-btn-primary" : ""}`,
              style: { flex: 1, fontSize: "11px" },
              onClick: () => setScope(String(charId))
            },
            `仅 ${charName} 专属`
          )
        ),
        file && React.createElement(
          "div",
          null,
          React.createElement("div", { style: { fontSize: "11px", color: "#6f5f55", marginBottom: "4px" } }, "氛围标签（帮助名士看气氛挑歌）"),
          React.createElement(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: "5px", marginBottom: "6px" } },
            (autoEng.PRESET_MOOD_TAGS || []).map((t) =>
              React.createElement(
                "button",
                {
                  key: t,
                  type: "button",
                  className: `mv-sing-btn ${selectedTags.includes(t) ? "mv-sing-btn-primary" : ""}`,
                  style: { padding: "3px 8px", fontSize: "11px" },
                  onClick: () => toggleTag(t)
                },
                t
              )
            )
          ),
          React.createElement("input", {
            className: "mv-sing-input",
            value: customTag,
            onChange: (e) => setCustomTag(e.target.value),
            placeholder: "可选：自定义标签，用空格隔开"
          })
        ),
        file && React.createElement(
          "div",
          { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          [
            { v: -12, label: "男唱女 -12" },
            { v: 0, label: "原调 0" },
            { v: 12, label: "女唱男 +12" }
          ].map((o) =>
            React.createElement(
              "button",
              {
                key: o.v,
                type: "button",
                className: `mv-sing-btn ${pitchHint === o.v ? "mv-sing-btn-primary" : ""}`,
                style: { fontSize: "11px", padding: "4px 8px" },
                onClick: () => setPitchHint(o.v)
              },
              o.label
            )
          )
        ),
        file && React.createElement(
          "button",
          {
            type: "button",
            className: "mv-sing-btn mv-sing-btn-primary",
            disabled: saving,
            onClick: handleAdd
          },
          saving ? "正在入库..." : "存入备唱曲库"
        ),
        msg && React.createElement("div", { style: { fontSize: "11px", color: "#8e4838", lineHeight: 1.4 } }, msg)
      ),
      React.createElement(
        "div",
        { style: { display: "grid", gap: "6px" } },
        React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, color: "#4a3b34" } }, `${charName} 可选曲库（${items.length} 首）`),
        items.length === 0
          ? React.createElement("div", { style: { fontSize: "12px", color: "#8a7a70", textAlign: "center", padding: "14px 0" } }, "曲库还是空的，先添 1~3 首歌让名士挑着唱吧")
          : items.map((it) =>
              React.createElement(
                "div",
                {
                  key: it.repId,
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "8px 10px",
                    borderRadius: "10px",
                    background: "#faf5ec",
                    border: "1px solid rgba(139, 98, 72, 0.14)"
                  }
                },
                React.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  React.createElement("div", { style: { fontSize: "13px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, it.title),
                  React.createElement(
                    "div",
                    { style: { fontSize: "10px", color: "#7e6d63", marginTop: "2px" } },
                    `${eng.formatDuration(it.duration)} · ${it.scope === "global" ? "共用" : "专属"}${it.moodTags && it.moodTags.length ? " · " + it.moodTags.join("/") : ""}`
                  )
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "mv-sing-btn",
                    style: { padding: "4px 8px", fontSize: "11px" },
                    onClick: () => autoEng.previewRepertoireItem(it.repId).catch(() => {})
                  },
                  "试听"
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "mv-sing-btn",
                    style: { padding: "4px 8px", fontSize: "11px", color: "#a22e22" },
                    onClick: async () => {
                      await autoEng.deleteRepertoireSong(it.repId);
                      reload();
                    }
                  },
                  "删除"
                )
              )
            )
      )
    );
  }

  // ==========================================
  // 3. 点歌与高潮裁剪弹窗（Portal）
  // ==========================================
  function SingComposerModal({ chatData, onClose, onPushSongMessage }) {
    const React = getReact();
    const ReactDOM = global.ReactDOM;
    const eng = getEngine();
    const charId = chatData && chatData.id;
    const charName = (chatData && (chatData.name || (chatData.profile && chatData.profile.name))) || "名士";

    const [tab, setTab] = React.useState("sing"); // "sing" | "config" | "archive"
    const [profile, setProfile] = React.useState(null);
    const [songFile, setSongFile] = React.useState(null);
    const [songTitle, setSongTitle] = React.useState("");
    const [wave, setWave] = React.useState(null); // { duration, peaks }
    const [clipStart, setClipStart] = React.useState(0);
    const [clipEnd, setClipEnd] = React.useState(25);
    const [fullSong, setFullSong] = React.useState(false);
    const [pitchShift, setPitchShift] = React.useState(0);
    const [busy, setBusy] = React.useState(false);
    const [errMsg, setErrMsg] = React.useState("");
    const [archiveList, setArchiveList] = React.useState([]);
    const [previewing, setPreviewing] = React.useState(false);
    const previewAudioRef = React.useRef(null);
    const previewTimerRef = React.useRef(null);

    const stopPreview = () => {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      if (previewAudioRef.current) {
        try {
          previewAudioRef.current.pause();
          URL.revokeObjectURL(previewAudioRef.current.src);
        } catch (_) {}
        previewAudioRef.current = null;
      }
      setPreviewing(false);
    };

    React.useEffect(() => {
      injectStylesOnce();
      if (!eng || !charId) return;
      eng.getCharProfile(charId).then((p) => {
        setProfile(p);
        setPitchShift(p.pitchShift || 0);
      }).catch(() => {});
      return () => stopPreview();
    }, [charId]);

    React.useEffect(() => {
      if (tab === "archive" && eng && charId) {
        eng.listSongsByChar(charId).then(setArchiveList).catch(() => {});
      }
      if (tab === "sing" && eng && charId) {
        eng.getCharProfile(charId).then(setProfile).catch(() => {});
      }
    }, [tab, charId]);

    const handlePickSong = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f || !eng) return;
      stopPreview();
      setErrMsg("");
      setSongFile(f);
      setSongTitle(f.name.replace(/\.(mp3|wav|m4a|ogg|flac)$/i, ""));
      try {
        const info = await eng.analyzeAudioFile(f, 64);
        setWave(info);
        const dur = info.duration || 30;
        if (dur <= 30) {
          setClipStart(0);
          setClipEnd(Math.round(dur));
        } else {
          // 默认预选副歌常出现的 35% 位置起 25 秒
          const s = Math.round(Math.min(dur - 25, dur * 0.35));
          setClipStart(Math.max(0, s));
          setClipEnd(Math.min(Math.round(dur), s + 25));
        }
      } catch (err) {
        setWave(null);
        setErrMsg(`音频解析失败：${err.message || err}`);
      }
    };

    const handlePreviewClip = () => {
      if (previewing) {
        stopPreview();
        return;
      }
      if (!songFile) return;
      const url = URL.createObjectURL(songFile);
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.currentTime = Math.max(0, clipStart);
      setPreviewing(true);
      audio.play().catch(() => stopPreview());
      const spanMs = Math.max(1000, ((fullSong && wave ? wave.duration : (clipEnd - clipStart)) || 20) * 1000);
      previewTimerRef.current = setTimeout(() => stopPreview(), spanMs);
      audio.onended = () => stopPreview();
    };

    const handleSubmit = async () => {
      if (!eng || !songFile || busy) return;
      stopPreview();
      setErrMsg("");
      setBusy(true);
      try {
        await eng.startSingingTask({
          charId,
          charName,
          file: songFile,
          title: songTitle,
          startSec: clipStart,
          endSec: clipEnd,
          fullSong,
          pitchShift,
          autoF0Adjust: profile ? profile.autoF0Adjust !== false : true,
          diffusionSteps: (profile && profile.diffusionSteps) || 20,
          onRecordCreated: (rec) => {
            if (typeof onPushSongMessage === "function") {
              onPushSongMessage({
                id: `msg_${rec.songId}`,
                type: "song",
                isMe: false,
                text: `为你唱了一首《${rec.title}》`,
                songId: rec.songId,
                songMeta: rec,
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                timestamp: Date.now()
              });
            }
          }
        });
        onClose();
      } catch (err) {
        setErrMsg((err && err.message) || "发起翻唱失败");
      } finally {
        setBusy(false);
      }
    };

    const durMax = wave ? Math.max(1, Math.round(wave.duration)) : 60;
    const voiceReady = profile && (profile.engine === "replicate_rvc" ? !!profile.rvcModelUrl : !!profile.refBlobKey);

    const modalEl = React.createElement(
      "div",
      {
        className: "mv-sing-modal-mask",
        onClick: (e) => { if (e.target === e.currentTarget) { stopPreview(); onClose(); } }
      },
      React.createElement(
        "div",
        { className: "mv-sing-modal-card", onClick: (e) => e.stopPropagation() },
        React.createElement(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 16px 10px",
              borderBottom: "1px solid rgba(139, 98, 72, 0.16)"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "15px" } },
            SvgMusicNote(18, "#9e3b2e"),
            React.createElement("span", null, `请 ${charName} 唱歌`)
          ),
          React.createElement(
            "button",
            {
              type: "button",
              onClick: () => { stopPreview(); onClose(); },
              style: { border: "none", background: "transparent", fontSize: "18px", color: "#8a7a70", cursor: "pointer", lineHeight: 1 }
            },
            "×"
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", gap: "6px", padding: "10px 16px 0" } },
          [
            { id: "sing", label: "点歌" },
            { id: "repertoire", label: "备唱曲库" },
            { id: "config", label: "音色设置" },
            { id: "archive", label: "已唱歌单" }
          ].map((t) =>
            React.createElement(
              "button",
              {
                key: t.id,
                type: "button",
                className: `mv-sing-btn ${tab === t.id ? "mv-sing-btn-primary" : ""}`,
                style: { flex: 1 },
                onClick: () => setTab(t.id)
              },
              t.label
            )
          )
        ),
        React.createElement(
          "div",
          { style: { padding: "14px 16px 16px" } },
          tab === "sing" && React.createElement(
            "div",
            { style: { display: "grid", gap: "12px" } },
            React.createElement(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 10px",
                  borderRadius: "10px",
                  background: voiceReady ? "rgba(94, 103, 86, 0.1)" : "rgba(174, 64, 37, 0.08)",
                  fontSize: "12px"
                }
              },
              React.createElement(
                "span",
                { style: { color: voiceReady ? "#3f4a37" : "#9e3b2e" } },
                voiceReady
                  ? (profile.engine === "replicate_rvc"
                      ? "已就绪：Replicate RVC 整曲模型"
                      : `已绑定干声：${profile.refFileName}`)
                  : `尚未给 ${charName} 绑定唱歌音色`
              ),
              React.createElement(
                "button",
                { type: "button", className: "mv-sing-btn", onClick: () => setTab("config") },
                voiceReady ? "修改" : "去绑定"
              )
            ),
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "6px" } }, "1. 选择一首歌曲（MP3 / WAV / M4A）"),
              React.createElement(
                "label",
                {
                  className: "mv-sing-btn",
                  style: {
                    display: "block",
                    textAlign: "center",
                    padding: "12px",
                    borderStyle: "dashed",
                    background: "#faf5ec"
                  }
                },
                songFile ? `已选：${songFile.name}` : "点击选择手机/电脑里的歌曲文件",
                React.createElement("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: handlePickSong })
              )
            ),
            songFile && React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "4px" } }, "歌名"),
              React.createElement("input", {
                className: "mv-sing-input",
                value: songTitle,
                onChange: (e) => setSongTitle(e.target.value),
                placeholder: "输入显示在唱条上的歌名"
              })
            ),
            wave && React.createElement(
              "div",
              { style: { padding: "10px", borderRadius: "12px", background: "#f5efe5" } },
              React.createElement(
                "div",
                { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", fontSize: "12px" } },
                React.createElement("span", { style: { fontWeight: 600 } }, `2. 框选高潮片段（${eng.formatDuration(clipEnd - clipStart)}）`),
                React.createElement(
                  "button",
                  { type: "button", className: "mv-sing-btn", onClick: handlePreviewClip },
                  previewing ? "停止试听" : "试听原曲片段"
                )
              ),
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", height: "42px", gap: "2px", marginBottom: "8px" } },
                wave.peaks.map((pk, idx) => {
                  const posSec = (idx / wave.peaks.length) * wave.duration;
                  const active = fullSong || (posSec >= clipStart && posSec <= clipEnd);
                  return React.createElement("div", {
                    key: idx,
                    style: {
                      flex: 1,
                      height: `${Math.round(pk * 100)}%`,
                      borderRadius: "2px",
                      background: active ? "#a63d30" : "rgba(139, 98, 72, 0.25)"
                    }
                  });
                })
              ),
              !fullSong && React.createElement(
                "div",
                { style: { display: "grid", gap: "6px", fontSize: "11px", color: "#6a5a50" } },
                React.createElement(
                  "label",
                  { style: { display: "flex", alignItems: "center", gap: "8px" } },
                  React.createElement("span", { style: { width: "68px" } }, `起点 ${eng.formatDuration(clipStart)}`),
                  React.createElement("input", {
                    type: "range",
                    min: 0,
                    max: Math.max(0, durMax - 5),
                    value: clipStart,
                    style: { flex: 1, accentColor: "#a63d30" },
                    onChange: (e) => {
                      const s = Number(e.target.value);
                      setClipStart(s);
                      if (clipEnd - s < 5) setClipEnd(Math.min(durMax, s + 15));
                      if (clipEnd - s > 45) setClipEnd(Math.min(durMax, s + 45));
                    }
                  })
                ),
                React.createElement(
                  "label",
                  { style: { display: "flex", alignItems: "center", gap: "8px" } },
                  React.createElement("span", { style: { width: "68px" } }, `终点 ${eng.formatDuration(clipEnd)}`),
                  React.createElement("input", {
                    type: "range",
                    min: Math.min(durMax, clipStart + 5),
                    max: Math.min(durMax, clipStart + 45),
                    value: Math.min(clipEnd, Math.min(durMax, clipStart + 45)),
                    style: { flex: 1, accentColor: "#a63d30" },
                    onChange: (e) => setClipEnd(Number(e.target.value))
                  })
                )
              ),
              profile && profile.engine === "replicate_rvc" && React.createElement(
                "label",
                { style: { display: "flex", alignItems: "center", gap: "6px", marginTop: "6px", fontSize: "11px", color: "#5e4e44" } },
                React.createElement("input", { type: "checkbox", checked: fullSong, onChange: (e) => setFullSong(e.target.checked) }),
                "不裁剪，直接翻唱整首（耗时略长）"
              )
            ),
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "6px" } }, `3. 升降调（当前：${pitchShift > 0 ? `+${pitchShift}` : pitchShift} 半音）`),
              React.createElement(
                "div",
                { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
                [
                  { v: -12, label: "男唱女 -12" },
                  { v: -4, label: "微降 -4" },
                  { v: 0, label: "原调 0" },
                  { v: 4, label: "微升 +4" },
                  { v: 12, label: "女唱男 +12" }
                ].map((opt) =>
                  React.createElement(
                    "button",
                    {
                      key: opt.v,
                      type: "button",
                      className: `mv-sing-btn ${pitchShift === opt.v ? "mv-sing-btn-primary" : ""}`,
                      onClick: () => setPitchShift(opt.v)
                    },
                    opt.label
                  )
                )
              )
            ),
            errMsg && React.createElement("div", { style: { fontSize: "12px", color: "#a22e22", lineHeight: 1.45 } }, errMsg),
            React.createElement(
              "button",
              {
                type: "button",
                className: "mv-sing-btn mv-sing-btn-primary",
                disabled: !songFile || !voiceReady || busy,
                style: { padding: "11px", fontSize: "14px", borderRadius: "12px" },
                onClick: handleSubmit
              },
              busy ? "正在提交任务..." : `请 ${charName} 开嗓演唱`
            )
          ),
          tab === "repertoire" && React.createElement(RepertoireManagerTab, { charId, charName }),
          tab === "config" && React.createElement(CharacterSingingCard, { charId, charName, compact: true }),
          tab === "archive" && React.createElement(
            "div",
            { style: { display: "grid", gap: "8px" } },
            archiveList.length === 0
              ? React.createElement("div", { style: { textAlign: "center", padding: "24px 0", fontSize: "12px", color: "#8a7a70" } }, `${charName} 还没有唱过歌，快去点一首吧`)
              : archiveList.map((s) =>
                  React.createElement(
                    "div",
                    {
                      key: s.songId,
                      style: {
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "9px 10px",
                        borderRadius: "10px",
                        background: "#f7f1e6",
                        gap: "8px"
                      }
                    },
                    React.createElement(
                      "div",
                      { style: { flex: 1, minWidth: 0 } },
                      React.createElement("div", { style: { fontSize: "13px", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, s.title),
                      React.createElement("div", { style: { fontSize: "11px", color: "#7e6d63" } }, `${s.status === "ready" ? eng.formatDuration(s.duration) : s.stageText}`)
                    ),
                    s.status === "ready" && React.createElement(
                      "button",
                      {
                        type: "button",
                        className: "mv-sing-btn",
                        onClick: () => eng.togglePlaySong(s.songId).catch(() => {})
                      },
                      "试听"
                    ),
                    s.status === "ready" && React.createElement(
                      "button",
                      {
                        type: "button",
                        className: "mv-sing-btn",
                        onClick: () => eng.downloadSong(s.songId).catch(() => {})
                      },
                      "下载"
                    )
                  )
                )
          )
        )
      )
    );

    if (ReactDOM && typeof ReactDOM.createPortal === "function" && typeof document !== "undefined" && document.body) {
      return ReactDOM.createPortal(modalEl, document.body);
    }
    return modalEl;
  }

  // ==========================================
  // 4. 传讯工具栏入口按钮（带内置弹窗状态）
  // ==========================================
  function ChatSingActionButton({ chatData, onPushSongMessage }) {
    const React = getReact();
    const [open, setOpen] = React.useState(false);

    return React.createElement(
      React.Fragment,
      null,
      React.createElement(
        "div",
        {
          title: "请TA唱歌",
          className: "chat-action-btn chat-btn-sing",
          style: {
            cursor: "pointer",
            padding: "4px",
            borderRadius: "8px",
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          },
          onMouseEnter: (e) => { e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.9)"; },
          onMouseLeave: (e) => { e.currentTarget.style.backgroundColor = "transparent"; },
          onClick: () => setOpen(true)
        },
        SvgMusicNote(22, "#666")
      ),
      open && React.createElement(SingComposerModal, {
        chatData,
        onClose: () => setOpen(false),
        onPushSongMessage
      })
    );
  }

  global.ChatSingingUI = {
    version: "1.0.0",
    renderSongBubble: function (msg, chatData) {
      const React = getReact();
      return React.createElement(SongBubbleView, { msg, chatData });
    },
    renderActionButton: function (chatData, onPushSongMessage) {
      const React = getReact();
      return React.createElement(ChatSingActionButton, { chatData, onPushSongMessage });
    },
    CharacterSingingCard
  };
})(typeof window !== "undefined" ? window : globalThis);
