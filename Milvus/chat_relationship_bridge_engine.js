(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DEFAULT_TIMEOUT_MS = 1500;
  var RELEVANT_MAX_LINKS = 20;
  var FULL_MAX_LINKS = 40;
  var RELEVANT_MAX_CHARS = 650;
  var FULL_MAX_CHARS = 1400;
  var RECENT_MSG_SCAN_COUNT = 8;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function getEndpointId(ep) {
    if (ep == null) return "";
    if (typeof ep === "object") {
      if (ep.id != null) return safeStr(ep.id);
      if (ep.name != null) return safeStr(ep.name);
      return "";
    }
    return safeStr(ep);
  }

  function getEndpointFallbackName(ep) {
    if (ep && typeof ep === "object" && ep.name != null) {
      return safeStr(ep.name);
    }
    return "";
  }

  function getRelationToneLabel(type) {
    var t = safeStr(type).toLowerCase();
    if (t === "pos" || t === "positive" || t === "good" || t === "friendly") return "友好";
    if (t === "neg" || t === "negative" || t === "bad" || t === "hostile") return "敌对";
    return "中立";
  }

  function readLocalFallbackGraph() {
    try {
      if (typeof localStorage === "undefined") return { nodes: [], links: [] };
      var raw = localStorage.getItem("relationship_data");
      if (!raw) return { nodes: [], links: [] };
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
          links: Array.isArray(parsed.links) ? parsed.links : []
        };
      }
    } catch (e) {}
    return { nodes: [], links: [] };
  }

  function loadRawGraph(timeoutMs) {
    var ms = typeof timeoutMs === "number" && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
    try {
      var store = global && global.relationshipStore;
      if (store && typeof store.getData === "function") {
        var dataPromise = Promise.resolve().then(function () {
          return store.getData();
        });
        var timeoutPromise = new Promise(function (resolve) {
          setTimeout(function () {
            resolve(null);
          }, ms);
        });
        return Promise.race([dataPromise, timeoutPromise])
          .then(function (res) {
            if (res && typeof res === "object" && (Array.isArray(res.nodes) || Array.isArray(res.links))) {
              return {
                nodes: Array.isArray(res.nodes) ? res.nodes : [],
                links: Array.isArray(res.links) ? res.links : []
              };
            }
            return readLocalFallbackGraph();
          })
          .catch(function () {
            return readLocalFallbackGraph();
          });
      }
    } catch (e) {}
    return Promise.resolve(readLocalFallbackGraph());
  }

  function resolveActivePersonaName() {
    try {
      if (typeof localStorage === "undefined") return "";
      var activeId = localStorage.getItem("active_persona_id");
      if (!activeId) return "";
      var saved = JSON.parse(localStorage.getItem("user_personas") || "[]");
      if (Array.isArray(saved)) {
        for (var i = 0; i < saved.length; i++) {
          if (saved[i] && String(saved[i].id) === String(activeId) && saved[i].name) {
            return safeStr(saved[i].name);
          }
        }
      }
    } catch (e) {}
    return "";
  }

  function normalizeGraph(rawData, options) {
    var opts = options || {};
    var userName = safeStr(opts.userName) || resolveActivePersonaName();
    var rawNodes = rawData && Array.isArray(rawData.nodes) ? rawData.nodes : [];
    var rawLinks = rawData && Array.isArray(rawData.links) ? rawData.links : [];

    var nodeById = {};
    var nodes = [];
    var centerNodeId = "";

    for (var i = 0; i < rawNodes.length; i++) {
      var n = rawNodes[i];
      if (!n || typeof n !== "object") continue;
      var id = safeStr(n.id);
      if (!id) continue;
      var rawName = safeStr(n.name);
      var isCenter = id === "1" || safeStr(n.group).toLowerCase() === "center";
      if (isCenter && !centerNodeId) {
        centerNodeId = id;
      }
      var displayName = isCenter ? (userName || rawName || "广陵王") : (rawName || id);
      var nodeObj = {
        id: id,
        name: displayName,
        rawName: rawName || displayName,
        role: safeStr(n.role),
        group: safeStr(n.group),
        isCenter: isCenter
      };
      nodeById[id] = nodeObj;
      nodes.push(nodeObj);
    }

    var links = [];
    var seenKeys = {};

    for (var j = 0; j < rawLinks.length; j++) {
      var l = rawLinks[j];
      if (!l || typeof l !== "object") continue;
      var sId = getEndpointId(l.source);
      var tId = getEndpointId(l.target);
      if (!sId || !tId || sId === tId) continue;

      if (!nodeById[sId]) {
        var sFallback = getEndpointFallbackName(l.source);
        if (!sFallback) continue;
        var sIsCenter = sId === "1";
        nodeById[sId] = {
          id: sId,
          name: sIsCenter ? (userName || sFallback) : sFallback,
          rawName: sFallback,
          role: "",
          group: sIsCenter ? "center" : "",
          isCenter: sIsCenter
        };
        if (sIsCenter && !centerNodeId) centerNodeId = sId;
        nodes.push(nodeById[sId]);
      }

      if (!nodeById[tId]) {
        var tFallback = getEndpointFallbackName(l.target);
        if (!tFallback) continue;
        var tIsCenter = tId === "1";
        nodeById[tId] = {
          id: tId,
          name: tIsCenter ? (userName || tFallback) : tFallback,
          rawName: tFallback,
          role: "",
          group: tIsCenter ? "center" : "",
          isCenter: tIsCenter
        };
        if (tIsCenter && !centerNodeId) centerNodeId = tId;
        nodes.push(nodeById[tId]);
      }

      var relation = safeStr(l.relation) || "相识";
      var type = safeStr(l.type).toLowerCase() || "neu";
      var pairKey = (sId < tId ? sId + "|" + tId : tId + "|" + sId) + "|" + relation;
      if (seenKeys[pairKey]) continue;
      seenKeys[pairKey] = true;

      links.push({
        sourceId: sId,
        targetId: tId,
        sourceName: nodeById[sId].name,
        targetName: nodeById[tId].name,
        relation: relation,
        type: type,
        toneLabel: getRelationToneLabel(type)
      });
    }

    return {
      nodes: nodes,
      nodeById: nodeById,
      links: links,
      centerNodeId: centerNodeId
    };
  }

  function findMatchingCharNodeIds(normalized, charName) {
    var target = safeStr(charName).toLowerCase();
    var matched = {};
    if (!target || !normalized || !Array.isArray(normalized.nodes)) return matched;

    var exactFound = false;
    for (var i = 0; i < normalized.nodes.length; i++) {
      var n = normalized.nodes[i];
      if (n.isCenter) continue;
      var nName = safeStr(n.name).toLowerCase();
      var nRaw = safeStr(n.rawName).toLowerCase();
      if (nName === target || nRaw === target) {
        matched[n.id] = true;
        exactFound = true;
      }
    }
    if (exactFound) return matched;

    if (target.length >= 2) {
      for (var j = 0; j < normalized.nodes.length; j++) {
        var m = normalized.nodes[j];
        if (m.isCenter) continue;
        var mName = safeStr(m.name).toLowerCase();
        var mRaw = safeStr(m.rawName).toLowerCase();
        if (
          (mName.length >= 2 && (mName.indexOf(target) !== -1 || target.indexOf(mName) !== -1)) ||
          (mRaw.length >= 2 && (mRaw.indexOf(target) !== -1 || target.indexOf(mRaw) !== -1))
        ) {
          matched[m.id] = true;
        }
      }
    }
    return matched;
  }

  function extractRecentMentionedNodeIds(normalized, recentMessages, charNodeIds) {
    var mentioned = {};
    if (!normalized || !Array.isArray(normalized.nodes) || !Array.isArray(recentMessages) || !recentMessages.length) {
      return mentioned;
    }
    var slice = recentMessages.slice(-RECENT_MSG_SCAN_COUNT);
    var combined = "";
    for (var i = 0; i < slice.length; i++) {
      var msg = slice[i];
      if (!msg) continue;
      var txt = typeof msg === "string" ? msg : safeStr(msg.text || msg.content || "");
      if (txt) combined += "\n" + txt;
    }
    if (!combined) return mentioned;

    for (var j = 0; j < normalized.nodes.length; j++) {
      var n = normalized.nodes[j];
      if (n.isCenter || (charNodeIds && charNodeIds[n.id])) continue;
      var nameA = safeStr(n.name);
      var nameB = safeStr(n.rawName);
      if (nameA.length >= 2 && combined.indexOf(nameA) !== -1) {
        mentioned[n.id] = true;
      } else if (nameB.length >= 2 && combined.indexOf(nameB) !== -1) {
        mentioned[n.id] = true;
      }
    }
    return mentioned;
  }

  function formatLinkLine(link, normalized) {
    var sNode = normalized.nodeById[link.sourceId];
    var tNode = normalized.nodeById[link.targetId];
    var sLabel = link.sourceName + (sNode && sNode.role && !sNode.isCenter ? "（" + sNode.role + "）" : "");
    var tLabel = link.targetName + (tNode && tNode.role && !tNode.isCenter ? "（" + tNode.role + "）" : "");
    return "- " + sLabel + " \u2194 " + tLabel + "\uFF1A" + link.relation + "\uFF08" + link.toneLabel + "\uFF09";
  }

  function selectRankedLinks(normalized, options) {
    var opts = options || {};
    var scope = safeStr(opts.scope) === "full" ? "full" : "relevant";
    var maxLinks = typeof opts.maxLinks === "number" && opts.maxLinks > 0
      ? opts.maxLinks
      : (scope === "full" ? FULL_MAX_LINKS : RELEVANT_MAX_LINKS);
    var maxChars = typeof opts.maxChars === "number" && opts.maxChars > 0
      ? opts.maxChars
      : (scope === "full" ? FULL_MAX_CHARS : RELEVANT_MAX_CHARS);

    var charNodeIds = findMatchingCharNodeIds(normalized, opts.charName);
    var centerId = normalized.centerNodeId || "";
    var mentionedIds = extractRecentMentionedNodeIds(normalized, opts.recentMessages, charNodeIds);

    var buckets = {
      directChar: [],
      userCircle: [],
      recentMentioned: [],
      other: []
    };

    for (var i = 0; i < normalized.links.length; i++) {
      var l = normalized.links[i];
      var touchesChar = Boolean(charNodeIds[l.sourceId] || charNodeIds[l.targetId]);
      var touchesCenter = Boolean(centerId && (l.sourceId === centerId || l.targetId === centerId));
      var touchesMentioned = Boolean(mentionedIds[l.sourceId] || mentionedIds[l.targetId]);

      if (touchesChar) {
        buckets.directChar.push(l);
      } else if (touchesCenter) {
        buckets.userCircle.push(l);
      } else if (touchesMentioned) {
        buckets.recentMentioned.push(l);
      } else if (scope === "full") {
        buckets.other.push(l);
      }
    }

    var selected = {
      directChar: [],
      userCircle: [],
      recentMentioned: [],
      other: []
    };
    var count = 0;
    var charBudget = 0;

    function pushBucket(key) {
      var arr = buckets[key];
      for (var k = 0; k < arr.length; k++) {
        if (count >= maxLinks) return;
        var line = formatLinkLine(arr[k], normalized);
        if (count > 0 && charBudget + line.length + 1 > maxChars) return;
        selected[key].push({ link: arr[k], line: line });
        count += 1;
        charBudget += line.length + 1;
      }
    }

    pushBucket("directChar");
    pushBucket("userCircle");
    pushBucket("recentMentioned");
    if (scope === "full") {
      pushBucket("other");
    }

    return {
      scope: scope,
      charMatched: Object.keys(charNodeIds).length > 0,
      selectedCount: count,
      sections: selected
    };
  }

  function composePromptText(normalized, ranked, options) {
    if (!ranked || ranked.selectedCount === 0) return "";
    var opts = options || {};
    var charName = safeStr(opts.charName) || "你";
    var centerNode = normalized.centerNodeId ? normalized.nodeById[normalized.centerNodeId] : null;
    var userName = safeStr(opts.userName) || (centerNode ? centerNode.name : "对方");

    var lines = [];
    lines.push("【你所知晓的人际脉络（江湖耳目与日常认知）】");
    lines.push(
      "以下为你（" + charName + "）在现实中本就知晓的人际关系（当前与你传讯的对方为「" + userName + "」），请将其自然融入你的态度、称呼、亲疏分寸、吃醋戒备或人情世故中："
    );
    lines.push("- 严禁提及“论坛”“关系网”“关系图谱”“系统设定”等出戏词汇，也不要机械复述关系清单；");
    lines.push("- 仅当话题自然涉及相关人物、或情绪合理触发时才顺势流露。");

    if (ranked.sections.directChar.length > 0) {
      lines.push("[与你的直接关联]");
      for (var i = 0; i < ranked.sections.directChar.length; i++) {
        lines.push(ranked.sections.directChar[i].line);
      }
    }
    if (ranked.sections.userCircle.length > 0) {
      lines.push("[对方身边的人际圈]");
      for (var j = 0; j < ranked.sections.userCircle.length; j++) {
        lines.push(ranked.sections.userCircle[j].line);
      }
    }
    if (ranked.sections.recentMentioned.length > 0) {
      lines.push("[近期聊及的相关人脉]");
      for (var k = 0; k < ranked.sections.recentMentioned.length; k++) {
        lines.push(ranked.sections.recentMentioned[k].line);
      }
    }
    if (ranked.sections.other.length > 0) {
      lines.push("[其余所知人际往来]");
      for (var m = 0; m < ranked.sections.other.length; m++) {
        lines.push(ranked.sections.other[m].line);
      }
    }

    return lines.join("\n");
  }

  function buildRelationshipContextForChat(options) {
    var opts = options || {};
    if (opts.enabled === false) {
      return Promise.resolve("");
    }
    var loader = opts.rawData
      ? Promise.resolve(opts.rawData)
      : loadRawGraph(opts.timeoutMs);

    return loader
      .then(function (rawData) {
        var normalized = normalizeGraph(rawData, { userName: opts.userName });
        if (!normalized.links.length) return "";
        var ranked = selectRankedLinks(normalized, opts);
        return composePromptText(normalized, ranked, opts);
      })
      .catch(function () {
        return "";
      });
  }

  function getGraphSummary(options) {
    var opts = options || {};
    var loader = opts.rawData
      ? Promise.resolve(opts.rawData)
      : loadRawGraph(opts.timeoutMs);

    return loader
      .then(function (rawData) {
        var normalized = normalizeGraph(rawData, { userName: opts.userName });
        var ranked = selectRankedLinks(normalized, opts);
        var previewText = composePromptText(normalized, ranked, opts);
        return {
          nodeCount: normalized.nodes.length,
          linkCount: normalized.links.length,
          selectedCount: ranked.selectedCount,
          charMatched: ranked.charMatched,
          scope: ranked.scope,
          previewText: previewText
        };
      })
      .catch(function () {
        return {
          nodeCount: 0,
          linkCount: 0,
          selectedCount: 0,
          charMatched: false,
          scope: safeStr(opts.scope) === "full" ? "full" : "relevant",
          previewText: ""
        };
      });
  }

  function renderNetworkSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 15,
        height: 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.75,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("circle", { cx: 12, cy: 5, r: 2.6 }),
      R.createElement("circle", { cx: 5.5, cy: 18, r: 2.6 }),
      R.createElement("circle", { cx: 18.5, cy: 18, r: 2.6 }),
      R.createElement("path", { d: "M10.7 7.3L6.8 15.6" }),
      R.createElement("path", { d: "M13.3 7.3L17.2 15.6" }),
      R.createElement("path", { d: "M8.1 18H15.9", strokeDasharray: "2.2 2.2" })
    );
  }

  function renderRefreshSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 12,
        height: 12,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.9,
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      R.createElement("path", { d: "M20 11a8 8 0 0 0-14.5-4.6L4 8" }),
      R.createElement("path", { d: "M4 4v4h4" }),
      R.createElement("path", { d: "M4 13a8 8 0 0 0 14.5 4.6L20 16" }),
      R.createElement("path", { d: "M20 20v-4h-4" })
    );
  }

  function ChatRelationshipSettingsRow(props) {
    var R = global.React;
    if (!R || !props || props.isGroupChat) return null;

    var settings = props.settings || {};
    var onChange = typeof props.onChange === "function" ? props.onChange : function () {};
    var enabled = settings.injectForumRelations === true;
    var scope = settings.forumRelationsScope === "full" ? "full" : "relevant";
    var charName = safeStr(props.charName);
    var userName = safeStr(props.userName);
    var recentMessages = Array.isArray(props.recentMessages) ? props.recentMessages : [];

    var summaryState = R.useState({
      loading: false,
      nodeCount: 0,
      linkCount: 0,
      selectedCount: 0,
      charMatched: false,
      previewText: ""
    });
    var summary = summaryState[0];
    var setSummary = summaryState[1];

    var previewOpenState = R.useState(false);
    var previewOpen = previewOpenState[0];
    var setPreviewOpen = previewOpenState[1];

    var refreshSummary = R.useCallback(function (targetScope) {
      setSummary(function (prev) {
        return Object.assign({}, prev, { loading: true });
      });
      getGraphSummary({
        scope: targetScope || scope,
        charName: charName,
        userName: userName,
        recentMessages: recentMessages
      }).then(function (info) {
        setSummary({
          loading: false,
          nodeCount: info.nodeCount,
          linkCount: info.linkCount,
          selectedCount: info.selectedCount,
          charMatched: info.charMatched,
          previewText: info.previewText
        });
      });
    }, [scope, charName, userName, recentMessages]);

    R.useEffect(function () {
      if (!enabled) return;
      refreshSummary(scope);
    }, [enabled, scope, charName, userName]);

    function handleToggle() {
      var nextEnabled = !enabled;
      var nextSettings = Object.assign({}, settings, {
        injectForumRelations: nextEnabled,
        forumRelationsScope: settings.forumRelationsScope || "relevant"
      });
      onChange(nextSettings);
    }

    function handleScopeSelect(nextScope) {
      if (nextScope === scope) return;
      onChange(Object.assign({}, settings, {
        injectForumRelations: true,
        forumRelationsScope: nextScope
      }));
    }

    var pillBaseStyle = {
      flex: 1,
      padding: "5px 8px",
      borderRadius: "999px",
      fontSize: "11px",
      fontWeight: 600,
      cursor: "pointer",
      transition: "all 0.18s ease",
      textAlign: "center",
      border: "1px solid #d9d3c6",
      backgroundColor: "#ffffff",
      color: "#6b6659"
    };
    var pillActiveStyle = Object.assign({}, pillBaseStyle, {
      border: "1px solid #5e6756",
      backgroundColor: "#5e6756",
      color: "#fffcf7"
    });

    return R.createElement(
      "div",
      {
        className: "cs-row",
        style: {
          backgroundColor: "#faf8f4",
          padding: "12px",
          borderRadius: "12px",
          border: "1px solid #e2dccf",
          marginBottom: "12px"
        }
      },
      R.createElement(
        "div",
        { style: { width: "100%" } },
        R.createElement(
          "div",
          {
            style: {
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              width: "100%"
            }
          },
          R.createElement(
            "div",
            { style: { flex: 1, minWidth: 0 } },
            R.createElement(
              "div",
              {
                className: "cs-label",
                style: {
                  color: "#4a5243",
                  fontWeight: "bold",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }
              },
              renderNetworkSvg(R),
              R.createElement("span", null, "同步论坛人际关系网")
            ),
            R.createElement(
              "div",
              { className: "cs-desc" },
              "开启后，当前角色将自然知晓你在论坛「关系网」中设定的人际往来与立场"
            )
          ),
          R.createElement(
            "label",
            { className: "toggle-switch" },
            R.createElement("input", {
              type: "checkbox",
              className: "toggle-input",
              checked: enabled,
              onChange: handleToggle
            }),
            R.createElement("span", { className: "toggle-slider" })
          )
        ),
        enabled
          ? R.createElement(
              "div",
              {
                style: {
                  marginTop: "10px",
                  paddingTop: "10px",
                  borderTop: "1px dashed #ded7c8",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }
              },
              R.createElement(
                "div",
                { style: { display: "flex", gap: "6px" } },
                R.createElement(
                  "button",
                  {
                    type: "button",
                    style: scope === "relevant" ? pillActiveStyle : pillBaseStyle,
                    onClick: function (e) {
                      e.stopPropagation();
                      handleScopeSelect("relevant");
                    }
                  },
                  "仅相关人际（推荐）"
                ),
                R.createElement(
                  "button",
                  {
                    type: "button",
                    style: scope === "full" ? pillActiveStyle : pillBaseStyle,
                    onClick: function (e) {
                      e.stopPropagation();
                      handleScopeSelect("full");
                    }
                  },
                  "全量关系网"
                )
              ),
              R.createElement(
                "div",
                {
                  style: {
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "11px",
                    color: "#6b6659"
                  }
                },
                R.createElement(
                  "span",
                  null,
                  summary.loading
                    ? "正在读取论坛关系网..."
                    : summary.linkCount > 0
                      ? "已识别 " + summary.nodeCount + " 人 · " + summary.linkCount + " 条连线（将注入 " + summary.selectedCount + " 条）"
                      : "论坛关系网暂无连线"
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
                  R.createElement(
                    "button",
                    {
                      type: "button",
                      title: "刷新关系网数据",
                      onClick: function (e) {
                        e.stopPropagation();
                        refreshSummary(scope);
                      },
                      style: {
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: "22px",
                        height: "22px",
                        borderRadius: "6px",
                        border: "1px solid #d9d3c6",
                        backgroundColor: "#ffffff",
                        color: "#5e6756",
                        cursor: "pointer",
                        padding: 0
                      }
                    },
                    renderRefreshSvg(R)
                  ),
                  R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function (e) {
                        e.stopPropagation();
                        setPreviewOpen(function (v) { return !v; });
                      },
                      style: {
                        padding: "3px 8px",
                        borderRadius: "6px",
                        border: "1px solid #d9d3c6",
                        backgroundColor: previewOpen ? "#ece8de" : "#ffffff",
                        color: "#4a5243",
                        fontSize: "11px",
                        cursor: "pointer"
                      }
                    },
                    previewOpen ? "收起预览" : "预览注入内容"
                  )
                )
              ),
              previewOpen
                ? R.createElement(
                    "div",
                    {
                      style: {
                        marginTop: "2px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        backgroundColor: "#ffffff",
                        border: "1px solid #e6e0d4",
                        fontSize: "11px",
                        lineHeight: 1.55,
                        color: "#4d4a42",
                        whiteSpace: "pre-wrap",
                        maxHeight: "160px",
                        overflowY: "auto"
                      }
                    },
                    summary.previewText
                      ? summary.previewText
                      : "论坛关系网暂无可注入的连线，可前往「论坛 → 个人中心 → 关系网」添加人物与关系后再开启预览。"
                  )
                : null
            )
          : null
      )
    );
  }

  var api = {
    version: VERSION,
    getEndpointId: getEndpointId,
    loadRawGraph: loadRawGraph,
    normalizeGraph: normalizeGraph,
    findMatchingCharNodeIds: findMatchingCharNodeIds,
    extractRecentMentionedNodeIds: extractRecentMentionedNodeIds,
    selectRankedLinks: selectRankedLinks,
    buildRelationshipContextForChat: buildRelationshipContextForChat,
    getGraphSummary: getGraphSummary,
    ChatRelationshipSettingsRow: ChatRelationshipSettingsRow
  };

  global.ChatRelationshipBridgeEngine = api;
})(typeof window !== "undefined" ? window : globalThis);

