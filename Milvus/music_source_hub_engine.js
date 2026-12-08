(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var CFG_KEY = "milvus_music_source_hub_cfg_v1";
  var GD_BASE = "https://music-api.gdstudio.xyz/api.php";
  var BREAKER_COOLDOWN_MS = 15 * 60 * 1000;
  var FETCH_TIMEOUT_MS = 5500;

  var PLATFORMS = [
    { id: "netease", label: "网易云", lxCode: "wy" },
    { id: "kuwo", label: "酷我", lxCode: "kw" },
    { id: "tencent", label: "QQ音乐", lxCode: "tx" },
    { id: "kugou", label: "酷狗", lxCode: "kg" },
    { id: "migu", label: "咪咕", lxCode: "mg" },
    { id: "joox", label: "JOOX", lxCode: "" }
  ];

  var QUALITIES = [
    { id: "128", label: "标准 128k", lxQ: "128k" },
    { id: "320", label: "高品 320k", lxQ: "320k" },
    { id: "999", label: "无损 FLAC", lxQ: "flac" }
  ];

  var FALLBACK_ORDER = ["kuwo", "migu", "joox", "netease", "tencent"];
  var NOISE_KEYWORDS = ["dj", "翻唱", "伴奏", "纯音乐", "live", "现场", "加速", "降调", "remix", "cover", "消音", "铃声"];

  // In-memory 429/5xx circuit breaker map: { providerId: expireTimestampMs }
  var _breakerUntil = {};

  function safeStr(v) {
    if (v == null) return "";
    return String(v).trim();
  }

  function defaultConfig() {
    return {
      platform: "netease",
      quality: "320",
      enableCrossPlatformFallback: true,
      enableBackupProviders: false,
      workerUrl: "",
      customApiUrl: "",
      customApiKey: ""
    };
  }

  function readConfig() {
    var def = defaultConfig();
    try {
      if (typeof localStorage === "undefined") return def;
      var raw = localStorage.getItem(CFG_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      return {
        platform: PLATFORMS.some(function (x) { return x.id === p.platform; }) ? p.platform : def.platform,
        quality: QUALITIES.some(function (x) { return x.id === p.quality; }) ? p.quality : def.quality,
        enableCrossPlatformFallback: p.enableCrossPlatformFallback !== false,
        enableBackupProviders: Boolean(p.enableBackupProviders),
        workerUrl: safeStr(p.workerUrl),
        customApiUrl: safeStr(p.customApiUrl),
        customApiKey: safeStr(p.customApiKey)
      };
    } catch (e) {
      return def;
    }
  }

  function saveConfig(next) {
    var merged = Object.assign({}, readConfig(), next || {});
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(CFG_KEY, JSON.stringify(merged));
      }
    } catch (e) {}
    return merged;
  }

  // ---------------------------------------------------------------------------
  // 1. Circuit Breaker (429 / 403 / 5xx Protection)
  // ---------------------------------------------------------------------------
  function isProviderCoolingDown(providerId, nowMs) {
    var until = Number(_breakerUntil[providerId] || 0);
    var now = Number(nowMs) || Date.now();
    return until > now;
  }

  function tripProviderBreaker(providerId, cooldownMs, nowMs) {
    var now = Number(nowMs) || Date.now();
    _breakerUntil[providerId] = now + (Number(cooldownMs) || BREAKER_COOLDOWN_MS);
  }

  function resetBreakers() {
    _breakerUntil = {};
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    var ms = Number(timeoutMs) || FETCH_TIMEOUT_MS;
    if (typeof AbortController !== "function") {
      return fetch(url, options);
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      try { ctrl.abort(); } catch (e) {}
    }, ms);
    var init = Object.assign({}, options || {}, { signal: ctrl.signal });
    return fetch(url, init).then(
      function (res) { clearTimeout(timer); return res; },
      function (err) { clearTimeout(timer); throw err; }
    );
  }

  function normalizeArtist(artist) {
    if (Array.isArray(artist)) return artist.filter(Boolean).join("/");
    return safeStr(artist);
  }

  function upgradeAudioUrl(url) {
    var u = safeStr(url);
    if (!u) return "";
    if (u.indexOf("http://") === 0 && typeof location !== "undefined" && location.protocol === "https:") {
      return "https://" + u.slice(7);
    }
    return u;
  }

  // ---------------------------------------------------------------------------
  // 2. Smart Cross-Platform Candidate Scoring (Filters DJ / Cover / Accompaniment)
  // ---------------------------------------------------------------------------
  function cleanTitle(s) {
    return safeStr(s).toLowerCase().replace(/[\s\-_()（）【】\[\]·'"]/g, "");
  }

  function scoreSongCandidate(origTitle, origArtist, cand) {
    if (!cand || !cand.name) return -999;
    var oTitleRaw = safeStr(origTitle).toLowerCase();
    var cTitleRaw = safeStr(cand.name).toLowerCase();
    var oClean = cleanTitle(origTitle);
    var cClean = cleanTitle(cand.name);

    var score = 0;
    if (oClean && cClean === oClean) {
      score += 60;
    } else if (oClean && (cClean.indexOf(oClean) !== -1 || oClean.indexOf(cClean) !== -1)) {
      score += 36;
    } else {
      score -= 25;
    }

    var oArt = safeStr(origArtist).toLowerCase();
    var cArt = normalizeArtist(cand.artist).toLowerCase();
    if (oArt && cArt) {
      var oTokens = oArt.split(/[\/,&、\s]+/).filter(Boolean);
      var matchedArt = oTokens.some(function (t) { return t.length >= 1 && cArt.indexOf(t) !== -1; });
      if (matchedArt) score += 35;
      else score -= 12;
    }

    // Penalize unwanted remix/DJ/cover/accompaniment unless original title asked for it
    for (var i = 0; i < NOISE_KEYWORDS.length; i++) {
      var kw = NOISE_KEYWORDS[i];
      if (cTitleRaw.indexOf(kw) !== -1 && oTitleRaw.indexOf(kw) === -1) {
        score -= 40;
      }
    }
    return score;
  }

  // ---------------------------------------------------------------------------
  // 3. Multi-Platform Search & Direct URL Resolution (GDStudio + Optional LX Backup)
  // ---------------------------------------------------------------------------
  function searchSongs(query, opts) {
    var q = safeStr(query);
    if (!q) return Promise.resolve([]);
    var cfg = readConfig();
    var o = opts || {};
    var source = safeStr(o.source) || cfg.platform || "netease";
    var count = Math.max(1, Math.min(50, Number(o.count) || 30));
    var url = GD_BASE + "?types=search&source=" + encodeURIComponent(source) + "&name=" + encodeURIComponent(q) + "&count=" + count + "&pages=1";

    return fetchWithTimeout(url, { method: "GET" }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error("搜索接口返回 HTTP " + res.status);
        return res.json();
      })
      .then(function (list) {
        if (!Array.isArray(list)) return [];
        return list.map(function (it) {
          return Object.assign({}, it, {
            source: safeStr(it && it.source) || source
          });
        });
      });
  }

  function fetchGdUrl(source, songId, br) {
    var url = GD_BASE + "?types=url&source=" + encodeURIComponent(source) + "&id=" + encodeURIComponent(songId) + "&br=" + encodeURIComponent(br || "320");
    return fetchWithTimeout(url, { method: "GET" }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) return "";
        return res.json();
      })
      .then(function (data) {
        return data && data.url ? upgradeAudioUrl(data.url) : "";
      })
      .catch(function () { return ""; });
  }

  function getLxSourceCode(platformId) {
    var found = PLATFORMS.find(function (p) { return p.id === platformId; });
    return found ? found.lxCode : "";
  }

  function getLxQualityCode(qId) {
    var found = QUALITIES.find(function (q) { return q.id === qId; });
    return found ? found.lxQ : "320k";
  }

  function tryBackupLxProviders(song, cfg) {
    if (!cfg.enableBackupProviders || !cfg.workerUrl) return Promise.resolve("");
    var lxSource = getLxSourceCode(song.source);
    if (!lxSource || !song.id) return Promise.resolve("");

    var workerBase = safeStr(cfg.workerUrl).replace(/\/+$/, "");
    var proxyEndpoint = /\/music-proxy(\/|$)/i.test(workerBase) ? workerBase : (workerBase + "/music-proxy");
    var lxQ = getLxQualityCode(cfg.quality);

    // Provider 1: Huibq transparent protocol (GET /url/{source}/{id}/{quality})
    var p1 = isProviderCoolingDown("huibq")
      ? Promise.resolve("")
      : fetchWithTimeout(proxyEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "huibq",
            targetUrl: "https://lxmusicapi.onrender.com/url/" + encodeURIComponent(lxSource) + "/" + encodeURIComponent(String(song.id)) + "/" + encodeURIComponent(lxQ === "flac" ? "320k" : lxQ),
            method: "GET",
            headers: { "X-Request-Key": "share-v3" }
          })
        }, 4500).then(function (res) {
          if (res.status === 429 || res.status === 403 || res.status >= 500) {
            tripProviderBreaker("huibq");
            return "";
          }
          return res.json().catch(function () { return null; });
        }).then(function (body) {
          if (body && Number(body.code) === 0 && body.url) return upgradeAudioUrl(body.url);
          return "";
        }).catch(function () {
          tripProviderBreaker("huibq", 5 * 60 * 1000);
          return "";
        });

    return p1.then(function (u1) {
      if (u1) return u1;
      if (isProviderCoolingDown("juhe")) return "";
      // Provider 2: JuheApi transparent protocol (POST /{source})
      return fetchWithTimeout(proxyEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "juhe",
          targetUrl: "https://api.music.lerd.dpdns.org/" + encodeURIComponent(lxSource),
          method: "POST",
          body: { type: lxQ, musicInfo: { songmid: String(song.id), hash: String(song.id), name: song.name || "" } }
        })
      }, 4500).then(function (res) {
        if (res.status === 429 || res.status === 403 || res.status >= 500) {
          tripProviderBreaker("juhe");
          return "";
        }
        return res.json().catch(function () { return null; });
      }).then(function (body) {
        if (body && Number(body.code) === 200 && body.data && body.data.url) {
          return upgradeAudioUrl(body.data.url);
        }
        return "";
      }).catch(function () {
        tripProviderBreaker("juhe", 5 * 60 * 1000);
        return "";
      });
    });
  }

  function resolveSongUrl(song, opts) {
    if (!song || !song.id) return Promise.resolve({ url: "", resolvedSource: "", fallbackUsed: false });
    var cfg = Object.assign({}, readConfig(), opts || {});
    var primarySource = safeStr(song.source) || cfg.platform || "netease";
    var br = cfg.quality || "320";

    // Step 1: Primary GDStudio direct URL
    return fetchGdUrl(primarySource, song.id, br).then(function (directUrl) {
      if (directUrl) {
        return { url: directUrl, resolvedSource: primarySource, resolvedId: song.id, fallbackUsed: false };
      }

      // Step 2: Cross-platform same-song smart fallback (Zero-deploy!)
      var artistStr = normalizeArtist(song.artist);
      var query = (safeStr(song.name) + " " + artistStr).trim();
      var fallbackChain = Promise.resolve(null);

      if (cfg.enableCrossPlatformFallback && query) {
        var candidatesPlatforms = FALLBACK_ORDER.filter(function (p) { return p !== primarySource; }).slice(0, 3);
        candidatesPlatforms.forEach(function (altSource) {
          fallbackChain = fallbackChain.then(function (found) {
            if (found && found.url) return found;
            return searchSongs(query, { source: altSource, count: 6 })
              .then(function (list) {
                if (!list || !list.length) return null;
                var scored = list.map(function (c) {
                  return { item: c, score: scoreSongCandidate(song.name, artistStr, c) };
                }).sort(function (a, b) { return b.score - a.score; });
                if (!scored[0] || scored[0].score < 15) return null;
                var best = scored[0].item;
                return fetchGdUrl(altSource, best.id, br).then(function (altUrl) {
                  if (!altUrl) return null;
                  return {
                    url: altUrl,
                    resolvedSource: altSource,
                    resolvedId: best.id,
                    resolvedLyricId: best.lyric_id || best.id,
                    fallbackUsed: true
                  };
                });
              })
              .catch(function () { return null; });
          });
        });
      }

      return fallbackChain.then(function (found) {
        if (found && found.url) return found;
        // Step 3: Optional CF-proxied Huibq / JuheApi backup resolvers
        return tryBackupLxProviders(song, cfg).then(function (backupUrl) {
          if (backupUrl) {
            return { url: backupUrl, resolvedSource: primarySource + "+backup", resolvedId: song.id, fallbackUsed: true };
          }
          return { url: "", resolvedSource: primarySource, fallbackUsed: false };
        });
      });
    });
  }

  function fetchSongLyric(source, lyricId) {
    if (!source || !lyricId) return Promise.resolve({ lyric: "", tlyric: "" });
    var url = GD_BASE + "?types=lyric&source=" + encodeURIComponent(source) + "&id=" + encodeURIComponent(lyricId);
    return fetchWithTimeout(url, { method: "GET" }, FETCH_TIMEOUT_MS)
      .then(function (res) { return res.ok ? res.json() : {}; })
      .then(function (d) {
        return {
          lyric: (d && d.lyric) || "",
          tlyric: (d && d.tlyric && d.tlyric.lyric) || (typeof (d && d.tlyric) === "string" ? d.tlyric : "")
        };
      })
      .catch(function () { return { lyric: "", tlyric: "" }; });
  }

  function refreshExpiredUrl(song) {
    if (!song || !song.onlineMeta) return Promise.resolve("");
    var meta = song.onlineMeta;
    var titleParts = safeStr(song.title).split(" - ");
    return resolveSongUrl({
      id: meta.id,
      source: meta.source,
      name: titleParts[0] || song.title,
      artist: titleParts[1] || ""
    }).then(function (r) { return r && r.url ? r.url : ""; });
  }

  // ---------------------------------------------------------------------------
  // 4. Minimalist Hand-Drawn Vector UI: MusicSourceToolbar (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgSliders(R) {
    return R.createElement(
      "svg",
      { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("line", { x1: 4, y1: 6, x2: 20, y2: 6 }),
      R.createElement("circle", { cx: 9, cy: 6, r: 2 }),
      R.createElement("line", { x1: 4, y1: 12, x2: 20, y2: 12 }),
      R.createElement("circle", { cx: 15, cy: 12, r: 2 }),
      R.createElement("line", { x1: 4, y1: 18, x2: 20, y2: 18 }),
      R.createElement("circle", { cx: 11, cy: 18, r: 2 })
    );
  }

  function MusicSourceToolbar(props) {
    var R = global.React;
    if (!R) return null;

    var cfgState = R.useState(readConfig);
    var cfg = cfgState[0];
    var setCfg = cfgState[1];
    var openAdvState = R.useState(false);
    var openAdv = openAdvState[0];
    var setOpenAdv = openAdvState[1];

    function update(patch) {
      var next = saveConfig(patch);
      setCfg(next);
      if (props && typeof props.onConfigChange === "function") {
        props.onConfigChange(next);
      }
    }

    return R.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "8px", marginBottom: "10px" } },
      // Platform pills + Quality + Settings toggle
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "6px", overflowX: "auto", paddingBottom: "2px" } },
        PLATFORMS.map(function (p) {
          var act = cfg.platform === p.id;
          return R.createElement(
            "button",
            {
              key: p.id,
              type: "button",
              onClick: function () { update({ platform: p.id }); },
              style: {
                flexShrink: 0,
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "11.5px",
                fontWeight: act ? 700 : 500,
                border: act ? "1.5px solid #5E6756" : "1px solid rgba(130,120,102,0.28)",
                backgroundColor: act ? "#5E6756" : "rgba(255,255,255,0.7)",
                color: act ? "#FFFFFF" : "#554F44",
                cursor: "pointer"
              }
            },
            p.label
          );
        }),
        R.createElement(
          "button",
          {
            type: "button",
            title: "音源与音质设置",
            onClick: function () { setOpenAdv(!openAdv); },
            style: {
              marginLeft: "auto",
              flexShrink: 0,
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "4px 9px",
              borderRadius: "999px",
              border: "1px solid rgba(130,120,102,0.3)",
              backgroundColor: openAdv ? "#EFEADF" : "rgba(255,255,255,0.7)",
              color: "#4D483F",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer"
            }
          },
          svgSliders(R),
          R.createElement("span", null, cfg.quality === "999" ? "无损" : (cfg.quality + "k"))
        )
      ),
      // Expandable Advanced Source Panel
      openAdv
        ? R.createElement(
            "div",
            {
              style: {
                padding: "10px 12px",
                borderRadius: "12px",
                backgroundColor: "rgba(250, 247, 240, 0.96)",
                border: "1px solid #E5DDD0",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                fontSize: "11.5px",
                color: "#4A443A"
              }
            },
            R.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } },
              R.createElement("span", { style: { fontWeight: 700 } }, "音质："),
              QUALITIES.map(function (q) {
                var act = cfg.quality === q.id;
                return R.createElement(
                  "button",
                  {
                    key: q.id,
                    type: "button",
                    onClick: function () { update({ quality: q.id }); },
                    style: {
                      padding: "3px 9px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: act ? 700 : 500,
                      border: act ? "1.5px solid #D6724B" : "1px solid #DFD6C5",
                      backgroundColor: act ? "#FBECE5" : "#FFFFFF",
                      color: act ? "#B54C28" : "#5E574B",
                      cursor: "pointer"
                    }
                  },
                  q.label
                );
              })
            ),
            R.createElement(
              "label",
              { style: { display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" } },
              R.createElement("input", {
                type: "checkbox",
                checked: cfg.enableCrossPlatformFallback,
                onChange: function (e) { update({ enableCrossPlatformFallback: e.target.checked }); }
              }),
              R.createElement("span", null, "版权灰歌自动跨平台同名兜底（零部署推荐）")
            ),
            R.createElement(
              "label",
              { style: { display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" } },
              R.createElement("input", {
                type: "checkbox",
                checked: cfg.enableBackupProviders,
                onChange: function (e) { update({ enableBackupProviders: e.target.checked }); }
              }),
              R.createElement("span", null, "启用 Huibq / JuheApi 备用解析（需填 CF Worker，遇 429 自动熔断）")
            ),
            cfg.enableBackupProviders
              ? R.createElement("input", {
                  type: "text",
                  value: cfg.workerUrl,
                  placeholder: "填入你的 CF Worker 网址（如 https://xxx.workers.dev）",
                  onChange: function (e) { update({ workerUrl: e.target.value }); },
                  style: {
                    padding: "6px 9px",
                    borderRadius: "8px",
                    border: "1px solid #DFD6C5",
                    backgroundColor: "#FFFFFF",
                    fontSize: "11.5px",
                    color: "#3A3730"
                  }
                })
              : null
          )
        : null
    );
  }

  global.MusicSourceHubEngine = {
    version: VERSION,
    PLATFORMS: PLATFORMS,
    QUALITIES: QUALITIES,
    readConfig: readConfig,
    saveConfig: saveConfig,
    isProviderCoolingDown: isProviderCoolingDown,
    tripProviderBreaker: tripProviderBreaker,
    resetBreakers: resetBreakers,
    scoreSongCandidate: scoreSongCandidate,
    searchSongs: searchSongs,
    resolveSongUrl: resolveSongUrl,
    fetchSongLyric: fetchSongLyric,
    refreshExpiredUrl: refreshExpiredUrl,
    MusicSourceToolbar: MusicSourceToolbar
  };
})(typeof window !== "undefined" ? window : globalThis);

