(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XiuyiVocabBookEditor = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var PAGE_SIZE = 40;

  function SvgIcon(React, name, size, color) {
    var s = size || 16;
    var c = color || "currentColor";
    var common = {
      width: s,
      height: s,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: c,
      strokeWidth: 2,
      strokeLinecap: "round",
      strokeLinejoin: "round"
    };
    if (name === "close") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M6 6l12 12M18 6L6 18" })
      );
    }
    if (name === "plus") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M12 5v14M5 12h14" })
      );
    }
    if (name === "trash") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M3 6h18" }),
        React.createElement("path", { d: "M8 6V4h8v2" }),
        React.createElement("path", { d: "M6 6l1 14h10l1-14" })
      );
    }
    if (name === "edit") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M12 20h9" }),
        React.createElement("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" })
      );
    }
    if (name === "check") {
      return React.createElement("svg", common,
        React.createElement("path", { d: "M5 13l4 4L19 7" })
      );
    }
    return null;
  }

  function BookEditorModal(props) {
    var React = root.React;
    var Store = root.XiuyiVocabStoreEngine;
    if (!React || !Store || !props || !props.book) return null;

    var book = props.book;
    var onClose = props.onClose;
    var onChanged = props.onChanged;
    var showToast = props.showToast || function () {};

    var titleState = React.useState(book.name || "");
    var bookTitle = titleState[0];
    var setBookTitle = titleState[1];

    var descState = React.useState(book.desc || "");
    var bookDesc = descState[0];
    var setBookDesc = descState[1];

    var savingMetaState = React.useState(false);
    var savingMeta = savingMetaState[0];
    var setSavingMeta = savingMetaState[1];

    var wordsState = React.useState([]);
    var words = wordsState[0];
    var setWords = wordsState[1];

    var loadingState = React.useState(true);
    var loading = loadingState[0];
    var setLoading = loadingState[1];

    var queryState = React.useState("");
    var query = queryState[0];
    var setQuery = queryState[1];

    var pageState = React.useState(0);
    var page = pageState[0];
    var setPage = pageState[1];

    // 正在编辑的词条表单（null = 未打开；{ _isNew: true } = 新增）
    var editFormState = React.useState(null);
    var editForm = editFormState[0];
    var setEditForm = editFormState[1];

    var savingWordState = React.useState(false);
    var savingWord = savingWordState[0];
    var setSavingWord = savingWordState[1];

    var loadWords = React.useCallback(async function () {
      setLoading(true);
      try {
        var list = await Store.getBookWords(book.id);
        setWords(Array.isArray(list) ? list : []);
      } catch (_) {
        setWords([]);
      } finally {
        setLoading(false);
      }
    }, [Store, book.id]);

    React.useEffect(function () {
      setBookTitle(book.name || "");
      setBookDesc(book.desc || "");
      setQuery("");
      setPage(0);
      setEditForm(null);
      loadWords();
    }, [book.id, loadWords]);

    var filteredWords = React.useMemo(function () {
      var q = String(query || "").trim().toLowerCase();
      if (!q) return words;
      return words.filter(function (w) {
        if (!w) return false;
        return (
          String(w.word || "").toLowerCase().indexOf(q) >= 0 ||
          String(w.meaning || w.meaningCn || "").toLowerCase().indexOf(q) >= 0 ||
          String(w.reading || "").toLowerCase().indexOf(q) >= 0 ||
          String(w.romaji || w.phonetic || "").toLowerCase().indexOf(q) >= 0
        );
      });
    }, [words, query]);

    var totalPages = Math.max(1, Math.ceil(filteredWords.length / PAGE_SIZE));
    var safePage = Math.min(page, totalPages - 1);
    var pageSlice = filteredWords.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

    var handleSaveMeta = async function () {
      var cleanName = String(bookTitle || "").trim();
      if (!cleanName) {
        showToast("词书标题不能为空");
        return;
      }
      setSavingMeta(true);
      try {
        var updated = await Store.updateBookMeta(book.id, {
          name: cleanName,
          desc: String(bookDesc || "").trim()
        });
        if (updated) {
          showToast("已更新词书标题与简介");
          if (typeof onChanged === "function") await onChanged(book.id);
        } else {
          showToast("更新失败，请重试");
        }
      } finally {
        setSavingMeta(false);
      }
    };

    var openEditWord = function (w) {
      var firstEx = (w && Array.isArray(w.examples) && w.examples[0]) || null;
      var rawMeaning = w ? (w.meaningCn || (w.meaning && w.meaning !== "（暂未填写释义）" ? w.meaning : "")) : "";
      setEditForm({
        _isNew: !w,
        raw: w || null,
        id: w ? w.id : "",
        word: w ? (w.word || "") : "",
        reading: w ? (w.reading || "") : "",
        phonetic: w ? (w.romaji || w.phonetic || "") : "",
        pos: w ? (w.pos || "") : "",
        meaningCn: rawMeaning,
        exampleText: firstEx ? (firstEx.text || "") : "",
        exampleCn: firstEx ? (firstEx.translation || "") : ""
      });
    };

    var handleSaveWord = async function () {
      if (!editForm) return;
      var wText = String(editForm.word || "").trim();
      if (!wText) {
        showToast("单词内容不能为空");
        return;
      }
      setSavingWord(true);
      try {
        var base = editForm.raw ? Object.assign({}, editForm.raw) : { bookId: book.id, lang: book.lang || "en" };
        var phClean = String(editForm.phonetic || "").trim();
        var cnClean = String(editForm.meaningCn || "").trim();
        base.bookId = book.id;
        base.word = wText;
        base.reading = String(editForm.reading || "").trim();
        base.romaji = phClean;
        base.phonetic = phClean;
        base.pos = String(editForm.pos || "").trim();
        base.meaning = cnClean || "（暂未填写释义）";
        base.meaningCn = cnClean;

        var exText = String(editForm.exampleText || "").trim();
        var exCn = String(editForm.exampleCn || "").trim();
        var nextExamples = Array.isArray(base.examples) ? base.examples.slice() : [];
        if (exText || exCn) {
          if (nextExamples.length > 0) {
            nextExamples[0] = Object.assign({}, nextExamples[0], { text: exText, translation: exCn });
          } else {
            nextExamples.push({ text: exText, translation: exCn });
          }
        } else if (nextExamples.length > 0) {
          nextExamples.shift();
        }
        base.examples = nextExamples;

        var saved = await Store.saveSingleWord(base);
        if (saved) {
          showToast(editForm._isNew ? "已新增词条" : "已保存词条修改");
          setEditForm(null);
          await loadWords();
          if (typeof onChanged === "function") await onChanged(book.id);
        } else {
          showToast("保存失败，请重试");
        }
      } finally {
        setSavingWord(false);
      }
    };

    var handleDeleteWord = async function (w) {
      if (!w || !w.id) return;
      var ok = await Store.deleteSingleWord(book.id, w.id);
      if (ok) {
        showToast("已删除「" + w.word + "」");
        if (editForm && editForm.id === w.id) setEditForm(null);
        await loadWords();
        if (typeof onChanged === "function") await onChanged(book.id);
      }
    };

    var inputStyle = {
      width: "100%",
      boxSizing: "border-box",
      padding: "7px 10px",
      borderRadius: 10,
      border: "1px solid #E5D4A8",
      background: "#FFFFFF",
      fontSize: "0.8rem",
      color: "#2D2518",
      outline: "none"
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9910,
          background: "rgba(32, 26, 16, 0.52)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 12
        },
        onClick: function () { if (onClose) onClose(); }
      },
      React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: 420,
            maxHeight: "88vh",
            display: "flex",
            flexDirection: "column",
            background: "#FFFDF4",
            borderRadius: 18,
            border: "1.5px solid #E8D7AC",
            boxShadow: "0 18px 42px rgba(24, 20, 12, 0.28)",
            overflow: "hidden",
            color: "#2D2518"
          }
        },
        // 顶栏
        React.createElement(
          "div",
          {
            style: {
              padding: "12px 14px",
              background: "#FFF7DF",
              borderBottom: "1px solid #EFE1BC",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8
            }
          },
          React.createElement("div", { style: { fontWeight: 800, fontSize: "0.94rem", color: "#3A2F1B" } }, "编辑自定义词书"),
          React.createElement(
            "button",
            {
              type: "button",
              onClick: onClose,
              style: {
                width: 30, height: 30, borderRadius: 999, border: "1px solid #E5D4A8",
                background: "#FFFDF6", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer"
              }
            },
            SvgIcon(React, "close", 16, "#5C4D33")
          )
        ),

        // 内容区
        React.createElement(
          "div",
          { style: { flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 12 } },

          // 1. 标题与简介修改
          React.createElement(
            "div",
            { style: { padding: 11, borderRadius: 14, background: "#FFFBF0", border: "1px solid #EFE1BC", display: "flex", flexDirection: "column", gap: 8 } },
            React.createElement("div", { style: { fontSize: "0.78rem", fontWeight: 700, color: "#5C4B2C" } }, "词书标题与简介"),
            React.createElement("input", {
              value: bookTitle,
              onChange: function (e) { setBookTitle(e.target.value); },
              placeholder: "输入词书标题...",
              style: inputStyle
            }),
            React.createElement("input", {
              value: bookDesc,
              onChange: function (e) { setBookDesc(e.target.value); },
              placeholder: "词书简介（选填）...",
              style: inputStyle
            }),
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "flex-end" } },
              React.createElement(
                "button",
                {
                  type: "button",
                  disabled: savingMeta,
                  onClick: handleSaveMeta,
                  style: {
                    padding: "6px 14px", borderRadius: 999, border: "none", background: "#0F6D5C", color: "#FFF",
                    fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4
                  }
                },
                SvgIcon(React, "check", 14, "#FFF"),
                savingMeta ? "保存中..." : "保存标题"
              )
            )
          ),

          // 2. 单词条编辑表单（展开态）
          editForm && React.createElement(
            "div",
            { style: { padding: 12, borderRadius: 14, background: "#EEF8F5", border: "1.5px solid #0F6D5C", display: "flex", flexDirection: "column", gap: 7 } },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("span", { style: { fontSize: "0.8rem", fontWeight: 800, color: "#0F6D5C" } }, editForm._isNew ? "新增词条" : ("编辑词条：" + editForm.word)),
              React.createElement("button", {
                type: "button",
                onClick: function () { setEditForm(null); },
                style: { background: "none", border: "none", fontSize: "0.74rem", color: "#6E5A36", cursor: "pointer" }
              }, "取消")
            ),
            React.createElement("input", {
              value: editForm.word,
              onChange: function (e) { setEditForm(Object.assign({}, editForm, { word: e.target.value })); },
              placeholder: "单词 / 词头（必填）",
              style: inputStyle
            }),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 } },
              React.createElement("input", {
                value: editForm.phonetic,
                onChange: function (e) { setEditForm(Object.assign({}, editForm, { phonetic: e.target.value })); },
                placeholder: "音标 / 罗马音",
                style: inputStyle
              }),
              React.createElement("input", {
                value: editForm.reading,
                onChange: function (e) { setEditForm(Object.assign({}, editForm, { reading: e.target.value })); },
                placeholder: "假名 / 读音（日语选填）",
                style: inputStyle
              })
            ),
            React.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "92px 1fr", gap: 6 } },
              React.createElement("input", {
                value: editForm.pos,
                onChange: function (e) { setEditForm(Object.assign({}, editForm, { pos: e.target.value })); },
                placeholder: "词性",
                style: inputStyle
              }),
              React.createElement("input", {
                value: editForm.meaningCn,
                onChange: function (e) { setEditForm(Object.assign({}, editForm, { meaningCn: e.target.value })); },
                placeholder: "中文释义",
                style: inputStyle
              })
            ),
            React.createElement("input", {
              value: editForm.exampleText,
              onChange: function (e) { setEditForm(Object.assign({}, editForm, { exampleText: e.target.value })); },
              placeholder: "例句原文（选填）",
              style: inputStyle
            }),
            React.createElement("input", {
              value: editForm.exampleCn,
              onChange: function (e) { setEditForm(Object.assign({}, editForm, { exampleCn: e.target.value })); },
              placeholder: "例句中文译文（选填）",
              style: inputStyle
            }),
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 2 } },
              React.createElement("button", {
                type: "button",
                disabled: savingWord,
                onClick: handleSaveWord,
                style: {
                  padding: "6px 14px", borderRadius: 999, border: "none", background: "#0F6D5C", color: "#FFF",
                  fontSize: "0.76rem", fontWeight: 700, cursor: "pointer"
                }
              }, savingWord ? "保存中..." : "保存词条")
            )
          ),

          // 3. 检索栏 + 新增词条按钮
          React.createElement(
            "div",
            { style: { display: "flex", gap: 6, alignItems: "center" } },
            React.createElement("input", {
              value: query,
              onChange: function (e) { setQuery(e.target.value); setPage(0); },
              placeholder: "搜索单词、读音或释义（共 " + words.length + " 词）...",
              style: Object.assign({}, inputStyle, { flex: 1 })
            }),
            React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { openEditWord(null); },
                style: {
                  padding: "7px 11px", borderRadius: 10, border: "none", background: "#0F6D5C", color: "#FFF",
                  fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
                  display: "inline-flex", alignItems: "center", gap: 4
                }
              },
              SvgIcon(React, "plus", 14, "#FFF"),
              "新增"
            )
          ),

          // 4. 分页词条列表
          loading
            ? React.createElement("div", { style: { textAlign: "center", padding: "24px 0", fontSize: "0.8rem", color: "#8C7856" } }, "正在加载词条...")
            : pageSlice.length === 0
              ? React.createElement("div", { style: { textAlign: "center", padding: "24px 0", fontSize: "0.8rem", color: "#8C7856" } }, "未找到匹配词条")
              : React.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: 6 } },
                  pageSlice.map(function (w) {
                    return React.createElement(
                      "div",
                      {
                        key: w.id,
                        style: {
                          padding: "8px 10px",
                          borderRadius: 11,
                          background: "#FFFFFF",
                          border: "1px solid #EFE1BC",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8
                        }
                      },
                      React.createElement(
                        "div",
                        { style: { minWidth: 0, flex: 1 } },
                        React.createElement(
                          "div",
                          { style: { display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" } },
                          React.createElement("span", { style: { fontWeight: 700, fontSize: "0.84rem", color: "#2D2518" } }, w.word),
                          (w.romaji || w.phonetic || w.reading) && React.createElement("span", { style: { fontSize: "0.72rem", color: "#8C7856" } }, w.romaji || w.phonetic || w.reading)
                        ),
                        React.createElement(
                          "div",
                          { style: { fontSize: "0.74rem", color: "#6E5A36", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                          (w.pos ? w.pos + " " : "") + ((w.meaningCn || (w.meaning && w.meaning !== "（暂未填写释义）" ? w.meaning : "")) || "暂无释义")
                        )
                      ),
                      React.createElement(
                        "div",
                        { style: { display: "flex", alignItems: "center", gap: 4, flexShrink: 0 } },
                        React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: function () { openEditWord(w); },
                            title: "编辑词条",
                            style: { padding: 5, borderRadius: 8, border: "1px solid #E5D4A8", background: "#FFFBF0", cursor: "pointer", display: "inline-flex" }
                          },
                          SvgIcon(React, "edit", 14, "#0F6D5C")
                        ),
                        React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: function () { handleDeleteWord(w); },
                            title: "删除词条",
                            style: { padding: 5, borderRadius: 8, border: "1px solid #F1D3CC", background: "#FFF8F6", cursor: "pointer", display: "inline-flex" }
                          },
                          SvgIcon(React, "trash", 14, "#B8533E")
                        )
                      )
                    );
                  })
                ),

          // 分页器
          totalPages > 1 && React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4, fontSize: "0.74rem", color: "#7B6846" } },
            React.createElement("button", {
              type: "button",
              disabled: safePage <= 0,
              onClick: function () { setPage(Math.max(0, safePage - 1)); },
              style: { padding: "5px 10px", borderRadius: 8, border: "1px solid #E5D4A8", background: "#FFFBF0", cursor: "pointer", opacity: safePage <= 0 ? 0.45 : 1 }
            }, "上一页"),
            React.createElement("span", null, "第 " + (safePage + 1) + " / " + totalPages + " 页（共 " + filteredWords.length + " 词）"),
            React.createElement("button", {
              type: "button",
              disabled: safePage >= totalPages - 1,
              onClick: function () { setPage(Math.min(totalPages - 1, safePage + 1)); },
              style: { padding: "5px 10px", borderRadius: 8, border: "1px solid #E5D4A8", background: "#FFFBF0", cursor: "pointer", opacity: safePage >= totalPages - 1 ? 0.45 : 1 }
            }, "下一页")
          )
        )
      )
    );
  }

  return {
    BookEditorModal: BookEditorModal
  };
});

