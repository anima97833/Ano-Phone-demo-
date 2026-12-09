(function (global) {
  "use strict";

  function buildCandidateIds(chatId) {
    var ids = [];
    if (chatId === undefined || chatId === null || chatId === "") return ids;
    ids.push(chatId);
    var strId = String(chatId);
    if (ids.indexOf(strId) === -1) ids.push(strId);
    if (/^\d+$/.test(strId)) {
      var numId = Number(strId);
      if (!isNaN(numId) && ids.indexOf(numId) === -1) ids.push(numId);
    }
    return ids;
  }

  function idbGet(store, key) {
    return new Promise(function (resolve) {
      try {
        var req = store.get(key);
        req.onsuccess = function () {
          resolve(req.result ? req.result.value : undefined);
        };
        req.onerror = function () {
          resolve(undefined);
        };
      } catch (e) {
        resolve(undefined);
      }
    });
  }

  function idbPut(store, record) {
    return new Promise(function (resolve, reject) {
      try {
        var req = store.put(record);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function (err) {
          reject(err);
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  function idbDelete(store, key) {
    return new Promise(function (resolve) {
      try {
        var req = store.delete(key);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function () {
          resolve(false);
        };
      } catch (e) {
        resolve(false);
      }
    });
  }

  function isValidArchive(rec) {
    return Boolean(rec && typeof rec === "object" && Array.isArray(rec.scriptData) && rec.scriptData.length > 0);
  }

  function normalizeArchive(rec, source, storageKey) {
    var total = Array.isArray(rec.scriptData) ? rec.scriptData.length : 0;
    var idx = typeof rec.currentIndex === "number" && rec.currentIndex >= 0 ? rec.currentIndex : 0;
    if (total > 0 && idx >= total) idx = total - 1;
    var fallbackLine = "";
    if (total > 0 && rec.scriptData[idx] && rec.scriptData[idx].text) {
      fallbackLine = String(rec.scriptData[idx].text).slice(0, 26);
    }
    return Object.assign({}, rec, {
      id: rec.id !== undefined && rec.id !== null ? rec.id : (source === "autosave" ? "autosave" : Date.now()),
      title: (rec.title && String(rec.title).trim()) || (rec.universeParams && rec.universeParams.storyTrend) || "未命名宇宙",
      time: rec.time || "",
      lineText: (rec.lineText && String(rec.lineText).trim()) || (fallbackLine ? fallbackLine + "..." : "点击进入继续演绎"),
      currentIndex: idx,
      _source: source,
      _storageKey: storageKey
    });
  }

  async function loadUniverseArchives(chatId) {
    var candidates = buildCandidateIds(chatId);
    if (candidates.length === 0 || typeof global.openDB !== "function") return [];

    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readonly");
      var store = tx.objectStore("user_settings");

      var autosaveRecord = null;
      var manualRecords = [];
      var seenManualIds = {};

      for (var i = 0; i < candidates.length; i++) {
        var cid = candidates[i];
        var autoKey = "vn_autosave_" + cid;
        if (!autosaveRecord) {
          var autoVal = await idbGet(store, autoKey);
          if (isValidArchive(autoVal)) {
            autosaveRecord = normalizeArchive(autoVal, "autosave", autoKey);
          }
        }
        var savesKey = "vn_saves_" + cid;
        var savesVal = await idbGet(store, savesKey);
        if (Array.isArray(savesVal)) {
          for (var j = 0; j < savesVal.length; j++) {
            var item = savesVal[j];
            if (!isValidArchive(item)) continue;
            var dedupKey = String(item.id || "") + "|" + String(item.time || "") + "|" + String(item.scriptData.length);
            if (seenManualIds[dedupKey]) continue;
            seenManualIds[dedupKey] = true;
            manualRecords.push(normalizeArchive(item, "manual", savesKey));
          }
        }
      }

      var result = [];
      if (autosaveRecord) result.push(autosaveRecord);
      for (var k = 0; k < manualRecords.length; k++) {
        result.push(manualRecords[k]);
      }
      return result;
    } catch (e) {
      console.error("[SanqianArchiveBellEngine] loadUniverseArchives failed:", e);
      return [];
    }
  }

  async function deleteUniverseArchive(chatId, record) {
    if (!record || typeof global.openDB !== "function") {
      return loadUniverseArchives(chatId);
    }
    var candidates = buildCandidateIds(chatId);
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readwrite");
      var store = tx.objectStore("user_settings");

      if (record._source === "autosave" || record.id === "autosave") {
        var keysToRemove = [];
        if (record._storageKey) keysToRemove.push(record._storageKey);
        for (var i = 0; i < candidates.length; i++) {
          var ak = "vn_autosave_" + candidates[i];
          if (keysToRemove.indexOf(ak) === -1) keysToRemove.push(ak);
        }
        for (var r = 0; r < keysToRemove.length; r++) {
          await idbDelete(store, keysToRemove[r]);
        }
      } else {
        var targetKey = record._storageKey || ("vn_saves_" + (candidates[0] !== undefined ? candidates[0] : chatId));
        var list = await idbGet(store, targetKey);
        if (Array.isArray(list)) {
          var filtered = list.filter(function (item) {
            if (!item) return false;
            if (record.id !== undefined && item.id !== undefined) {
              return String(item.id) !== String(record.id);
            }
            return !(item.time === record.time && item.title === record.title);
          });
          await idbPut(store, { key: targetKey, value: filtered });
        }
      }
    } catch (e) {
      console.error("[SanqianArchiveBellEngine] deleteUniverseArchive failed:", e);
    }
    return loadUniverseArchives(chatId);
  }

  function buildParamTags(params) {
    if (!params || typeof params !== "object") return [];
    var tags = [];
    if (params.storyTrend && String(params.storyTrend).trim()) {
      tags.push(String(params.storyTrend).trim().slice(0, 12));
    }
    if (params.storyBackground && String(params.storyBackground).trim()) {
      tags.push(String(params.storyBackground).trim().slice(0, 12));
    }
    if (params.myIdentity && params.theirIdentity) {
      tags.push(String(params.myIdentity).trim().slice(0, 6) + " / " + String(params.theirIdentity).trim().slice(0, 6));
    }
    return tags.slice(0, 3);
  }

  function renderBellSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "#8C7654",
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      React.createElement("path", { d: "M12 3v2" }),
      React.createElement("path", { d: "M7.5 14.5c0-3.2 1.8-6.5 4.5-6.5s4.5 3.3 4.5 6.5l1.2 2H6.3l1.2-2z" }),
      React.createElement("path", { d: "M10.5 17.5a1.5 1.5 0 0 0 3 0" }),
      React.createElement("path", { d: "M12 19v2.5" })
    );
  }

  function renderEnterSvg(React) {
    return React.createElement(
      "svg",
      {
        width: 13,
        height: 13,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      React.createElement("path", { d: "M5 12h14" }),
      React.createElement("path", { d: "M13 6l6 6-6 6" })
    );
  }

  function renderTrashSvg(React) {
    return React.createElement(
      "svg",
      {
        width: 13,
        height: 13,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      React.createElement("path", { d: "M4 7h16" }),
      React.createElement("path", { d: "M9 7V4h6v3" }),
      React.createElement("path", { d: "M7 7l1 13h8l1-13" })
    );
  }

  function ArchiveDrawerCard(props) {
    var React = global.React;
    if (!React) return null;

    var archives = Array.isArray(props.archives) ? props.archives : [];
    var chatName = props.chatName || "对方";
    var onSelectArchive = props.onSelectArchive;
    var onDeleteArchive = props.onDeleteArchive;

    var confirmState = React.useState(null);
    var confirmKey = confirmState[0];
    var setConfirmKey = confirmState[1];

    var busyState = React.useState(false);
    var isDeleting = busyState[0];
    var setIsDeleting = busyState[1];

    var handleDeleteClick = function (e, rec, uniqueKey) {
      e.stopPropagation();
      if (isDeleting) return;
      if (confirmKey !== uniqueKey) {
        setConfirmKey(uniqueKey);
        return;
      }
      setIsDeleting(true);
      Promise.resolve(onDeleteArchive && onDeleteArchive(rec)).finally(function () {
        setIsDeleting(false);
        setConfirmKey(null);
      });
    };

    return React.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "10px" } },
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "2px 2px 4px 2px"
          }
        },
        React.createElement(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12px",
              color: "#7C7466"
            }
          },
          renderBellSvg(React, 15, "#B08D57"),
          React.createElement("span", null, "与 " + chatName + " 的往世宇宙")
        ),
        React.createElement(
          "span",
          {
            style: {
              fontSize: "11px",
              color: "#5A7D6C",
              background: "rgba(90, 125, 108, 0.1)",
              padding: "2px 8px",
              borderRadius: "999px",
              fontWeight: "bold"
            }
          },
          "共 " + archives.length + " 份"
        )
      ),
      archives.length === 0
        ? React.createElement(
            "div",
            {
              style: {
                padding: "26px 16px",
                textAlign: "center",
                borderRadius: "14px",
                background: "#F9F7F2",
                border: "1px dashed #DDD6C7",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "8px"
              }
            },
            renderBellSvg(React, 28, "#BDB4A3"),
            React.createElement(
              "div",
              { style: { fontSize: "13px", fontWeight: "bold", color: "#5A5F4D" } },
              "暂无可回溯的往世存档"
            ),
            React.createElement(
              "div",
              { style: { fontSize: "11px", color: "#8E877B", lineHeight: "1.6", maxWidth: "240px" } },
              "进入任意宇宙演绎剧情后，系统会自动留存最新进度；在演绎页点击「保存存档」也可留下多条平行宇宙记录。"
            )
          )
        : React.createElement(
            "div",
            {
              className: "no-scrollbar",
              style: {
                maxHeight: "48vh",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "9px",
                paddingRight: "2px"
              }
            },
            archives.map(function (rec, idx) {
              var isAuto = rec._source === "autosave" || rec.id === "autosave";
              var uniqueKey = String(rec._source || "m") + "_" + String(rec.id || idx) + "_" + idx;
              var totalLines = Array.isArray(rec.scriptData) ? rec.scriptData.length : 0;
              var curStep = Math.min((rec.currentIndex || 0) + 1, Math.max(totalLines, 1));
              var tags = buildParamTags(rec.universeParams);
              var isConfirming = confirmKey === uniqueKey;

              return React.createElement(
                "div",
                {
                  key: uniqueKey,
                  onClick: function () {
                    if (onSelectArchive) onSelectArchive(rec);
                  },
                  style: {
                    padding: "12px 13px",
                    borderRadius: "14px",
                    background: isAuto
                      ? "linear-gradient(135deg, #FDF9F0 0%, #F7EFE0 100%)"
                      : "#F9F7F2",
                    border: isAuto ? "1px solid #DFC597" : "1px solid #E8E2D5",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    transition: "transform 0.15s ease"
                  }
                },
                React.createElement(
                  "div",
                  {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px"
                    }
                  },
                  React.createElement(
                    "div",
                    {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        minWidth: 0,
                        flex: 1
                      }
                    },
                    React.createElement(
                      "span",
                      {
                        style: {
                          fontSize: "10px",
                          fontWeight: "bold",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          flexShrink: 0,
                          background: isAuto ? "#D6724B" : "#5A7D6C",
                          color: "#FFFDF8"
                        }
                      },
                      isAuto ? "自动续演" : "手动存档"
                    ),
                    React.createElement(
                      "span",
                      {
                        style: {
                          fontSize: "13px",
                          fontWeight: "bold",
                          color: "#3F4336",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }
                      },
                      rec.title
                    )
                  ),
                  React.createElement(
                    "span",
                    {
                      style: {
                        fontSize: "10px",
                        color: "#8C8477",
                        flexShrink: 0
                      }
                    },
                    "第 " + curStep + " / " + totalLines + " 幕"
                  )
                ),
                React.createElement(
                  "div",
                  {
                    style: {
                      fontSize: "12px",
                      color: "#6A655C",
                      lineHeight: "1.45",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical"
                    }
                  },
                  rec.lineText
                ),
                tags.length > 0 &&
                  React.createElement(
                    "div",
                    { style: { display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "1px" } },
                    tags.map(function (t, ti) {
                      return React.createElement(
                        "span",
                        {
                          key: ti,
                          style: {
                            fontSize: "10px",
                            color: "#736B5E",
                            background: "rgba(90, 95, 77, 0.08)",
                            padding: "1px 7px",
                            borderRadius: "6px"
                          }
                        },
                        t
                      );
                    })
                  ),
                React.createElement(
                  "div",
                  {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginTop: "3px",
                      paddingTop: "6px",
                      borderTop: "1px solid rgba(150, 140, 120, 0.14)"
                    }
                  },
                  React.createElement(
                    "span",
                    { style: { fontSize: "10px", color: "#9C9486" } },
                    rec.time || "往世记录"
                  ),
                  React.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: "8px" } },
                    React.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function (e) {
                          handleDeleteClick(e, rec, uniqueKey);
                        },
                        style: {
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          padding: "3px 8px",
                          borderRadius: "8px",
                          border: isConfirming ? "1px solid #C85A4B" : "1px solid rgba(150, 140, 120, 0.25)",
                          background: isConfirming ? "#C85A4B" : "transparent",
                          color: isConfirming ? "#FFFFFF" : "#8F877A",
                          fontSize: "11px",
                          cursor: "pointer"
                        }
                      },
                      !isConfirming && renderTrashSvg(React),
                      React.createElement("span", null, isConfirming ? "确认删除" : "删除")
                    ),
                    React.createElement(
                      "span",
                      {
                        style: {
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          padding: "4px 10px",
                          borderRadius: "8px",
                          background: isAuto ? "#D6724B" : "#5A5F4D",
                          color: "#FFFDF8",
                          fontSize: "11px",
                          fontWeight: "bold"
                        }
                      },
                      React.createElement("span", null, "进入此宇宙"),
                      renderEnterSvg(React)
                    )
                  )
                )
              );
            })
          )
    );
  }

  global.SanqianArchiveBellEngine = {
    loadUniverseArchives: loadUniverseArchives,
    deleteUniverseArchive: deleteUniverseArchive,
    ArchiveDrawerCard: ArchiveDrawerCard
  };
})(typeof window !== "undefined" ? window : globalThis);
