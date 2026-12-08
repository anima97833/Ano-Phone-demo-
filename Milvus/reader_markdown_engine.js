(function (global) {
  "use strict";

  var VERSION = "1.0.0";

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function isMarkdownTocLine(line) {
    return /^\s*[-*+]\s*\[[^\]]+\]\(#[^)]+\)\s*$/.test(line);
  }

  function isTocHeadingTitle(title) {
    var t = safeStr(title).replace(/^#+\s*/, "").replace(/\s+/g, "").toLowerCase();
    return (
      t === "目录" ||
      t === "章节目录" ||
      t === "目次" ||
      t === "总目" ||
      t === "toc" ||
      t === "contents" ||
      t === "tableofcontents"
    );
  }

  function findLeadingTocEndOffset(text) {
    if (!text) return 0;
    var lines = text.split("\n");
    var tocCount = 0;
    var lastTocEnd = 0;
    var offset = 0;
    var limit = Math.min(lines.length, 300);
    for (var i = 0; i < limit; i++) {
      var raw = lines[i];
      var ln = raw.trim();
      var nextOffset = offset + raw.length + 1;
      if (ln) {
        if (isMarkdownTocLine(ln)) {
          tocCount += 1;
          lastTocEnd = nextOffset;
        } else if (tocCount >= 3) {
          break;
        }
      }
      offset = nextOffset;
    }
    return tocCount >= 3 ? lastTocEnd : 0;
  }

  function extractChapters(fullText) {
    if (!fullText || typeof fullText !== "string") return [];
    var text = fullText.replace(/\r\n/g, "\n");
    var tocEndOffset = findLeadingTocEndOffset(text);
    var lines = text.split("\n");

    var mdByLevel = { 1: [], 2: [], 3: [], 4: [] };
    var plainChapters = [];
    var offset = 0;

    var mdRe = /^(#{1,4})\s+(.+)$/;
    var plainRe = /^(?:第\s*[一二三四五六七八九十百千万零〇两0-9]+\s*[章回节卷部篇幕][^\n]{0,40}|(?:Chapter|CHAPTER|Part|PART|Section)\s+\d+[^\n]{0,40}|卷\s*[一二三四五六七八九十百0-9]+[^\n]{0,30}|序章[^\n]{0,20}|尾声[^\n]{0,20}|番外[^\n]{0,30}|【第.{1,10}[章节回节]】[^\n]{0,30})$/;

    for (var i = 0; i < lines.length; i++) {
      var rawLine = lines[i];
      var trimmed = rawLine.trim();
      if (offset >= tocEndOffset && trimmed && !isMarkdownTocLine(trimmed) && trimmed.length <= 60) {
        var mdMatch = trimmed.match(mdRe);
        if (mdMatch) {
          var lvl = mdMatch[1].length;
          var cleanTitle = safeStr(mdMatch[2]).replace(/\s*#+\s*$/, "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/\*(.*?)\*/g, "$1");
          if (cleanTitle && !isTocHeadingTitle(cleanTitle)) {
            mdByLevel[lvl].push({ title: cleanTitle, charOffset: offset });
          }
        } else if (plainRe.test(trimmed)) {
          plainChapters.push({ title: trimmed, charOffset: offset });
        }
      }
      offset += rawLine.length + 1;
    }

    var chosen = [];
    // Prefer H2 (standard chapter level in Markdown books like "## 第 01 节")
    if (mdByLevel[2].length >= 2) {
      chosen = mdByLevel[2];
    } else if (mdByLevel[1].length >= 2) {
      chosen = mdByLevel[1];
    } else if (mdByLevel[3].length >= 2) {
      chosen = mdByLevel[3];
    } else if (mdByLevel[4].length >= 2) {
      chosen = mdByLevel[4];
    } else if (plainChapters.length >= 1) {
      chosen = plainChapters;
    } else {
      chosen = mdByLevel[1].concat(mdByLevel[2], mdByLevel[3], mdByLevel[4]);
      chosen.sort(function (a, b) { return a.charOffset - b.charOffset; });
    }

    // Filter out tightly clustered non-chapter lines (< 20 chars gap)
    var filtered = [];
    for (var j = 0; j < chosen.length; j++) {
      var cur = chosen[j];
      var nextOffset = j + 1 < chosen.length ? chosen[j + 1].charOffset : text.length;
      if (nextOffset - cur.charOffset >= 20 || chosen.length === 1) {
        filtered.push(cur);
      }
    }
    return filtered;
  }

  function stripInlineMarkdown(str) {
    return String(str || "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/`([^`]+)`/g, "$1");
  }

  function renderInlineMarkdown(R, text, keyPrefix, onJumpChapter) {
    if (!text) return null;
    var tokens = [];
    var pattern = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|`[^`\n]+?`|\[[^\]\n]+?\]\([^)\n]+?\))/g;
    var lastIndex = 0;
    var match;
    var idx = 0;

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(text.slice(lastIndex, match.index));
      }
      var token = match[0];
      var k = keyPrefix + "-in-" + (idx++);

      if ((token.slice(0, 2) === "**" && token.slice(-2) === "**") || (token.slice(0, 2) === "__" && token.slice(-2) === "__")) {
        tokens.push(
          R.createElement("strong", { key: k, style: { fontWeight: 700 } }, token.slice(2, -2))
        );
      } else if (token[0] === "*" && token[token.length - 1] === "*" && token.length > 2) {
        tokens.push(
          R.createElement("em", { key: k, style: { fontStyle: "italic", opacity: 0.88 } }, token.slice(1, -1))
        );
      } else if (token[0] === "`" && token[token.length - 1] === "`" && token.length > 2) {
        tokens.push(
          R.createElement(
            "code",
            {
              key: k,
              style: {
                padding: "1px 4px",
                borderRadius: "4px",
                backgroundColor: "rgba(128, 128, 128, 0.14)",
                fontSize: "0.92em"
              }
            },
            token.slice(1, -1)
          )
        );
      } else if (token[0] === "[") {
        var linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (linkMatch) {
          var label = linkMatch[1];
          var href = linkMatch[2];
          if (href && href[0] === "#" && typeof onJumpChapter === "function") {
            tokens.push(
              R.createElement(
                "span",
                {
                  key: k,
                  onClick: (function (targetLabel) {
                    return function (e) {
                      e.preventDefault();
                      e.stopPropagation();
                      onJumpChapter(targetLabel);
                    };
                  })(label),
                  style: {
                    textDecoration: "underline",
                    textUnderlineOffset: "3px",
                    cursor: "pointer",
                    opacity: 0.92
                  }
                },
                label
              )
            );
          } else {
            tokens.push(label);
          }
        } else {
          tokens.push(token);
        }
      } else {
        tokens.push(token);
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
      tokens.push(text.slice(lastIndex));
    }
    return tokens.length === 1 ? tokens[0] : tokens;
  }

  function renderTextWithNotes(R, lineText, pageNotes, onNoteClick, onJumpChapter, keyPrefix, userHighlights, onHighlightClick) {
    var hasNotes = Array.isArray(pageNotes) && pageNotes.length > 0;
    var hasUserHl = Array.isArray(userHighlights) && userHighlights.length > 0;
    if (!hasNotes && !hasUserHl) {
      return renderInlineMarkdown(R, lineText, keyPrefix, onJumpChapter);
    }

    var hits = [];
    if (hasNotes) {
      for (var i = 0; i < pageNotes.length; i++) {
        var note = pageNotes[i];
        if (!note || !note.quote) continue;
        var q = String(note.quote);
        var pos = lineText.indexOf(q);
        var matchLen = q.length;
        if (pos === -1) {
          var cleanLine = stripInlineMarkdown(lineText);
          var cleanQuote = stripInlineMarkdown(q);
          if (cleanQuote && cleanLine.indexOf(cleanQuote) !== -1) {
            pos = 0;
            matchLen = lineText.length;
          }
        }
        if (pos !== -1) {
          hits.push({ kind: "ai", note: note, start: pos, end: pos + matchLen });
        }
      }
    }

    if (hasUserHl) {
      var cleanLineForHl = stripInlineMarkdown(lineText);
      for (var u = 0; u < userHighlights.length; u++) {
        var hl = userHighlights[u];
        if (!hl || !hl.quote) continue;
        var uq = String(hl.quote);
        var uPos = lineText.indexOf(uq);
        var uLen = uq.length;
        if (uPos === -1) {
          var cleanUq = stripInlineMarkdown(uq);
          if (cleanUq && cleanUq.length >= 2 && cleanLineForHl.indexOf(cleanUq) !== -1) {
            uPos = 0;
            uLen = lineText.length;
          }
        }
        if (uPos !== -1) {
          hits.push({ kind: "user", hl: hl, start: uPos, end: uPos + uLen });
        }
      }
    }

    if (!hits.length) {
      return renderInlineMarkdown(R, lineText, keyPrefix, onJumpChapter);
    }

    hits.sort(function (a, b) { return a.start - b.start; });
    var parts = [];
    var cursor = 0;
    var hlEngine = global.ReaderHighlightForwardEngine;

    for (var j = 0; j < hits.length; j++) {
      var h = hits[j];
      if (h.start < cursor) continue;
      if (h.start > cursor) {
        parts.push(renderInlineMarkdown(R, lineText.slice(cursor, h.start), keyPrefix + "-pre-" + j, onJumpChapter));
      }
      var segText = lineText.slice(h.start, h.end);
      if (h.kind === "user") {
        var colObj = hlEngine && typeof hlEngine.getColorObj === "function"
          ? hlEngine.getColorObj(h.hl.color)
          : { bg: "rgba(247, 224, 150, 0.52)", border: "#D4A43A" };
        parts.push(
          R.createElement(
            "span",
            {
              key: keyPrefix + "-uhl-" + (h.hl.id || j),
              className: "reader-user-highlight",
              style: {
                backgroundColor: colObj.bg,
                borderBottom: h.hl.note ? "2px dashed " + colObj.border : "1.5px solid " + colObj.border,
                borderRadius: "3px",
                padding: "0 2px",
                cursor: "pointer"
              },
              onClick: (function (hlItem) {
                return function (e) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (typeof onHighlightClick === "function") {
                    onHighlightClick(hlItem, e.clientY || 180);
                  }
                };
              })(h.hl)
            },
            renderInlineMarkdown(R, segText, keyPrefix + "-uhq-" + j, onJumpChapter)
          )
        );
      } else {
        parts.push(
          R.createElement(
            "span",
            {
              key: keyPrefix + "-note-" + (h.note.id || j),
              className: "ai-annotation-mark",
              style: {
                position: "relative",
                zIndex: 12,
                pointerEvents: "auto",
                cursor: "pointer"
              },
              onClick: (function (n) {
                return function (e) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (typeof onNoteClick === "function") onNoteClick(n);
                };
              })(h.note),
              onMouseDown: function (e) { e.stopPropagation(); },
              onTouchStart: function (e) { e.stopPropagation(); }
            },
            renderInlineMarkdown(R, segText, keyPrefix + "-nq-" + j, onJumpChapter)
          )
        );
      }
      cursor = h.end;
    }

    if (cursor < lineText.length) {
      parts.push(renderInlineMarkdown(R, lineText.slice(cursor), keyPrefix + "-tail", onJumpChapter));
    }
    return parts;
  }

  function renderMarkdownPage(rawText, pageNotes, onNoteClick, onJumpChapter, translationOpts) {
    var R = global.React;
    if (!rawText) return "";
    if (!R) return rawText;

    var transEngine = global.ReaderTranslationEngine;
    var hlEngine = global.ReaderHighlightForwardEngine;
    var bookId = translationOpts && translationOpts.bookId != null ? translationOpts.bookId : null;
    var onHighlightClick = translationOpts && typeof translationOpts.onHighlightClick === "function" ? translationOpts.onHighlightClick : null;
    var userHighlights = bookId != null && hlEngine && typeof hlEngine.getBookHighlights === "function"
      ? hlEngine.getBookHighlights(bookId)
      : [];

    var transCfg = bookId != null && transEngine && typeof transEngine.getActiveTranslationConfig === "function"
      ? transEngine.getActiveTranslationConfig(bookId)
      : null;
    var translatedHitCount = 0;

    function renderTranslatable(contentText, keyPrefix) {
      if (!transCfg) {
        return renderTextWithNotes(R, contentText, pageNotes, onNoteClick, onJumpChapter, keyPrefix, userHighlights, onHighlightClick);
      }
      if (transCfg.mode === "cloze") {
        var clzEngine = global.ReaderClozeQuickTransEngine;
        var slots = clzEngine && typeof clzEngine.getClozeSlots === "function"
          ? clzEngine.getClozeSlots(transCfg.bookId, transCfg.targetLang, contentText)
          : null;
        if (slots && slots.length > 0) {
          var clzNodes = clzEngine.renderClozeLine(R, contentText, slots, {
            bookId: transCfg.bookId,
            targetLang: transCfg.targetLang,
            keyPrefix: keyPrefix,
            renderFallbackInline: function (seg, kp) {
              return renderTextWithNotes(R, seg, pageNotes, onNoteClick, onJumpChapter, kp, userHighlights, onHighlightClick);
            }
          });
          if (clzNodes) {
            translatedHitCount += 1;
            return clzNodes;
          }
        }
        return renderTextWithNotes(R, contentText, pageNotes, onNoteClick, onJumpChapter, keyPrefix, userHighlights, onHighlightClick);
      }
      var translated = transEngine.getTranslatedText(transCfg.bookId, transCfg.targetLang, contentText);
      if (!translated) {
        return renderTextWithNotes(R, contentText, pageNotes, onNoteClick, onJumpChapter, keyPrefix, userHighlights, onHighlightClick);
      }
      translatedHitCount += 1;
      if (transCfg.mode === "target_only") {
        return renderInlineMarkdown(R, translated, keyPrefix + "-tr", onJumpChapter);
      }
      return R.createElement(
        R.Fragment,
        null,
        R.createElement("div", null, renderTextWithNotes(R, contentText, pageNotes, onNoteClick, onJumpChapter, keyPrefix, userHighlights, onHighlightClick)),
        R.createElement(
          "div",
          {
            style: {
              fontSize: "0.88em",
              opacity: 0.78,
              lineHeight: 1.55,
              marginTop: "3px",
              marginBottom: "6px",
              paddingLeft: "8px",
              borderLeft: "2px solid rgba(214, 114, 75, 0.38)"
            }
          },
          renderInlineMarkdown(R, translated, keyPrefix + "-bi", onJumpChapter)
        )
      );
    }

    var lines = String(rawText).replace(/\r\n/g, "\n").split("\n");
    var nodes = [];

    for (var i = 0; i < lines.length; i++) {
      var rawLine = lines[i];
      var trimmed = rawLine.trim();
      var k = "md-ln-" + i;

      if (!trimmed) {
        nodes.push(R.createElement("div", { key: k, style: { height: "0.55em" } }));
        continue;
      }

      // Horizontal rule
      if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
        nodes.push(
          R.createElement("hr", {
            key: k,
            style: {
              border: "none",
              borderTop: "1px solid currentColor",
              opacity: 0.2,
              margin: "12px 0"
            }
          })
        );
        continue;
      }

      // Headings (# .. ####)
      var hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        var hLvl = hMatch[1].length;
        var hText = hMatch[2].replace(/\s*#+\s*$/, "");
        var hStyle = hLvl === 1
          ? { fontSize: "1.32em", fontWeight: 700, margin: "0.35em 0 0.65em", lineHeight: 1.4 }
          : hLvl === 2
            ? { fontSize: "1.18em", fontWeight: 700, margin: "0.65em 0 0.5em", paddingBottom: "0.22em", borderBottom: "1px solid rgba(128,128,128,0.22)", lineHeight: 1.45 }
            : hLvl === 3
              ? { fontSize: "1.08em", fontWeight: 700, margin: "0.55em 0 0.35em", lineHeight: 1.45 }
              : { fontSize: "1.0em", fontWeight: 700, margin: "0.55em 0 0.35em", opacity: 0.9, lineHeight: 1.45 };

        nodes.push(
          R.createElement(
            "div",
            { key: k, style: hStyle, "data-reader-para": stripInlineMarkdown(hText) },
            renderTranslatable(hText, k)
          )
        );
        continue;
      }

      // Blockquote (> ...)
      var bqMatch = trimmed.match(/^>\s?(.*)$/);
      if (bqMatch) {
        nodes.push(
          R.createElement(
            "div",
            {
              key: k,
              "data-reader-para": stripInlineMarkdown(bqMatch[1]),
              style: {
                borderLeft: "3px solid rgba(180, 120, 80, 0.55)",
                backgroundColor: "rgba(180, 120, 80, 0.06)",
                padding: "4px 10px",
                margin: "4px 0",
                borderRadius: "0 6px 6px 0"
              }
            },
            renderTranslatable(bqMatch[1], k)
          )
        );
        continue;
      }

      // Markdown TOC anchor item (- [第 01 节](#第-01-节))
      var tocMatch = trimmed.match(/^[-*+]\s*\[([^\]]+)\]\(#([^)]+)\)$/);
      if (tocMatch) {
        var tocLabel = tocMatch[1];
        nodes.push(
          R.createElement(
            "div",
            {
              key: k,
              onClick: function (lbl) {
                return function (e) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (typeof onJumpChapter === "function") onJumpChapter(lbl);
                };
              }(tocLabel),
              style: {
                padding: "4px 6px",
                margin: "2px 0",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                cursor: typeof onJumpChapter === "function" ? "pointer" : "default",
                borderBottom: "1px dashed rgba(128,128,128,0.18)"
              }
            },
            R.createElement("span", { style: { width: "5px", height: "5px", borderRadius: "50%", backgroundColor: "currentColor", opacity: 0.45, flexShrink: 0 } }),
            R.createElement("span", { style: { fontWeight: 500 } }, tocLabel)
          )
        );
        continue;
      }

      // Generic unordered list item (- ...)
      var liMatch = trimmed.match(/^[-*+]\s+(.+)$/);
      if (liMatch) {
        nodes.push(
          R.createElement(
            "div",
            { key: k, style: { paddingLeft: "0.9em", marginBottom: "0.28em" } },
            "\u00B7 ",
            renderTranslatable(liMatch[1], k)
          )
        );
        continue;
      }

      // Standard paragraph line
      var cleanParaLine = rawLine.replace(/\s+$/, "");
      nodes.push(
        R.createElement(
          "div",
          { key: k, "data-reader-para": stripInlineMarkdown(cleanParaLine), style: { marginBottom: "0.22em" } },
          renderTranslatable(cleanParaLine, k)
        )
      );
    }

    if (transCfg && translatedHitCount === 0) {
      nodes.unshift(
        R.createElement(
          "div",
          {
            key: "md-trans-hint",
            style: {
              fontSize: "11px",
              opacity: 0.65,
              padding: "5px 9px",
              marginBottom: "10px",
              borderRadius: "8px",
              border: "1px dashed rgba(214, 114, 75, 0.35)",
              backgroundColor: "rgba(214, 114, 75, 0.06)"
            }
          },
          "AI 翻译已开启（" + transCfg.targetLang + " · " + (transCfg.mode === "target_only" ? "全外文" : (transCfg.mode === "cloze" ? "挖空阅读" : "双语对照")) + "）· 本页尚未生成，可在底部「阅读设置」点击生成"
        )
      );
    }

    return nodes;
  }

  function renderSettingsSlidersSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 15,
        height: 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.85,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("line", { x1: 4, y1: 7, x2: 20, y2: 7 }),
      R.createElement("circle", { cx: 9, cy: 7, r: 2.2, fill: "currentColor" }),
      R.createElement("line", { x1: 4, y1: 17, x2: 20, y2: 17 }),
      R.createElement("circle", { cx: 15, cy: 17, r: 2.2, fill: "currentColor" })
    );
  }

  function renderSheetCloseSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 15,
        height: 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round"
      },
      R.createElement("line", { x1: 6, y1: 6, x2: 18, y2: 18 }),
      R.createElement("line", { x1: 18, y1: 6, x2: 6, y2: 18 })
    );
  }

  function ReaderSettingsDrawerBar(props) {
    var R = global.React;
    if (!R || !props) return null;

    var fontSize = props.fontSize || 18;
    var setFontSize = props.setFontSize || function () {};
    var lineHeight = props.lineHeight || 1.8;
    var setLineHeight = props.setLineHeight || function () {};
    var readerTheme = props.readerTheme || "paper";
    var setReaderTheme = props.setReaderTheme || function () {};
    var themes = props.themes || {};
    var menuVisible = props.menuVisible !== false;

    var openState = R.useState(false);
    var sheetOpen = openState[0];
    var setSheetOpen = openState[1];

    R.useEffect(function () {
      if (!menuVisible && sheetOpen) {
        setSheetOpen(false);
      }
    }, [menuVisible, sheetOpen]);

    var curTheme = themes[readerTheme] || {};
    var isNight = readerTheme === "night" || (curTheme.label && curTheme.label.indexOf("夜") !== -1);
    var cardBg = isNight ? "#24262A" : "#FCF9F2";
    var cardText = isNight ? "#E5E2DC" : "#4A463D";
    var subtleText = isNight ? "rgba(229,226,220,0.65)" : "rgba(74,70,61,0.62)";
    var btnBg = isNight ? "rgba(255,255,255,0.08)" : "#F1EBDF";
    var borderCol = isNight ? "rgba(255,255,255,0.12)" : "rgba(92,82,66,0.15)";

    var stepBtnStyle = {
      minWidth: "44px",
      height: "34px",
      borderRadius: "10px",
      border: "1px solid " + borderCol,
      backgroundColor: btnBg,
      color: cardText,
      fontSize: "13px",
      fontWeight: 700,
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "0 10px"
    };

    return R.createElement(
      R.Fragment,
      null,
      R.createElement(
        "div",
        {
          "data-xx-detail-guide": "step3",
          style: {
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "4px",
            gap: "10px"
          }
        },
        R.createElement(
          "span",
          {
            style: {
              fontSize: "12px",
              opacity: 0.72,
              letterSpacing: "0.02em"
            }
          },
          (curTheme.label || "宣纸") + " · " + fontSize + "px · 行距 " + Number(lineHeight).toFixed(1)
        ),
        R.createElement(
          "button",
          {
            type: "button",
            "data-xx-detail-guide": "step4",
            onClick: function (e) {
              e.stopPropagation();
              setSheetOpen(true);
            },
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 14px",
              borderRadius: "999px",
              border: "1px solid " + borderCol,
              backgroundColor: btnBg,
              color: cardText,
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer"
            }
          },
          renderSettingsSlidersSvg(R),
          R.createElement("span", null, "阅读设置")
        )
      ),
      sheetOpen
        ? R.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
                setSheetOpen(false);
              },
              style: {
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(24, 22, 18, 0.34)",
                zIndex: 100250,
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center"
              }
            },
            R.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: {
                  width: "100%",
                  maxWidth: "460px",
                  backgroundColor: cardBg,
                  color: cardText,
                  borderTopLeftRadius: "22px",
                  borderTopRightRadius: "22px",
                  borderTop: "1px solid " + borderCol,
                  boxShadow: "0 -12px 32px rgba(20, 18, 14, 0.22)",
                  padding: "10px 18px 22px",
                  maxHeight: "78vh",
                  overflowY: "auto",
                  animation: "slideUp 0.22s ease-out"
                }
              },
              R.createElement("div", {
                style: {
                  width: "36px",
                  height: "4px",
                  borderRadius: "999px",
                  backgroundColor: borderCol,
                  margin: "0 auto 12px"
                }
              }),
              R.createElement(
                "div",
                {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "14px"
                  }
                },
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", fontWeight: 700 } },
                  renderSettingsSlidersSvg(R),
                  R.createElement("span", null, "阅读设置")
                ),
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () { setSheetOpen(false); },
                    style: {
                      width: "26px",
                      height: "26px",
                      borderRadius: "50%",
                      border: "none",
                      backgroundColor: btnBg,
                      color: cardText,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer"
                    }
                  },
                  renderSheetCloseSvg(R)
                )
              ),
              R.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "12px" } },
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" } },
                  R.createElement("span", { style: { fontSize: "13px", fontWeight: 600, color: subtleText, minWidth: "42px" } }, "字号"),
                  R.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: "10px", flex: 1, justifyContent: "flex-end" } },
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setFontSize(function (s) { return Math.max(14, s - 2); }); },
                        style: stepBtnStyle
                      },
                      "A-"
                    ),
                    R.createElement("span", { style: { minWidth: "44px", textAlign: "center", fontSize: "13px", fontWeight: 700, fontVariantNumeric: "tabular-nums" } }, fontSize + "px"),
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setFontSize(function (s) { return Math.min(26, s + 2); }); },
                        style: stepBtnStyle
                      },
                      "A+"
                    )
                  )
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" } },
                  R.createElement("span", { style: { fontSize: "13px", fontWeight: 600, color: subtleText, minWidth: "42px" } }, "行距"),
                  R.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: "10px", flex: 1, justifyContent: "flex-end" } },
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setLineHeight(function (lh) { return Math.max(1.4, Number((lh - 0.2).toFixed(1))); }); },
                        style: stepBtnStyle
                      },
                      "-"
                    ),
                    R.createElement("span", { style: { minWidth: "44px", textAlign: "center", fontSize: "13px", fontWeight: 700, fontVariantNumeric: "tabular-nums" } }, Number(lineHeight).toFixed(1)),
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setLineHeight(function (lh) { return Math.min(2.6, Number((lh + 0.2).toFixed(1))); }); },
                        style: stepBtnStyle
                      },
                      "+"
                    )
                  )
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: "8px", paddingTop: "2px" } },
                  R.createElement("span", { style: { fontSize: "13px", fontWeight: 600, color: subtleText } }, "纸张主题"),
                  R.createElement(
                    "div",
                    { style: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "8px" } },
                    Object.keys(themes).map(function (tKey) {
                      var tObj = themes[tKey];
                      var active = readerTheme === tKey;
                      return R.createElement(
                        "button",
                        {
                          key: tKey,
                          type: "button",
                          onClick: function () { setReaderTheme(tKey); },
                          style: {
                            padding: "8px 0",
                            borderRadius: "10px",
                            backgroundColor: tObj.chipBg,
                            color: tObj.chipText,
                            border: active ? "2px solid #D6724B" : "1px solid rgba(0,0,0,0.12)",
                            fontSize: "12px",
                            fontWeight: active ? 700 : 500,
                            cursor: "pointer"
                          }
                        },
                        tObj.label
                      );
                    })
                  ),
                  global.ReaderBookmarkWallpaperEngine && R.createElement(global.ReaderBookmarkWallpaperEngine.ReaderWallpaperControls, {
                    isNight: isNight,
                    cardText: cardText,
                    subtleText: subtleText,
                    btnBg: btnBg,
                    borderCol: borderCol
                  })
                ),
                global.ReaderBookmarkWallpaperEngine && R.createElement(global.ReaderBookmarkWallpaperEngine.ReaderQuickJumpSection, {
                  bookId: props.bookId,
                  pages: props.pages,
                  currentPage: props.currentPage,
                  annotations: props.annotations,
                  onJumpPage: props.onJumpPage || props.onTurnPage,
                  onCloseSheet: function () { setSheetOpen(false); },
                  isNight: isNight,
                  cardText: cardText,
                  subtleText: subtleText,
                  btnBg: btnBg,
                  borderCol: borderCol
                }),
                global.ReaderTranslationEngine && R.createElement(global.ReaderTranslationEngine.ReaderTranslationSettingsSection, {
                  bookId: props.bookId,
                  pages: props.pages,
                  currentPage: props.currentPage,
                  isNight: isNight,
                  cardText: cardText,
                  subtleText: subtleText,
                  btnBg: btnBg,
                  borderCol: borderCol
                }),
                global.ReaderTtsEngine && R.createElement(global.ReaderTtsEngine.ReaderTtsSettingsSection, {
                  bookId: props.bookId,
                  pages: props.pages,
                  currentPage: props.currentPage,
                  onTurnPage: props.onTurnPage,
                  isNight: isNight,
                  cardText: cardText,
                  subtleText: subtleText,
                  btnBg: btnBg,
                  borderCol: borderCol
                }),
                global.ReaderCheckinWidgetEngine && R.createElement(global.ReaderCheckinWidgetEngine.ReaderCheckinSettingsSection, null)
              )
            )
          )
        : null,
      global.ReaderClozeQuickTransEngine && R.createElement(global.ReaderClozeQuickTransEngine.ClozeInputModal, null),
      global.ReaderTtsEngine && R.createElement(global.ReaderTtsEngine.ReaderTtsMiniBar, { isOpen: props.isOpen })
    );
  }

  global.ReaderMarkdownEngine = {
    version: VERSION,
    extractChapters: extractChapters,
    renderMarkdownPage: renderMarkdownPage,
    stripInlineMarkdown: stripInlineMarkdown,
    ReaderSettingsDrawerBar: ReaderSettingsDrawerBar
  };
})(typeof window !== "undefined" ? window : globalThis);
