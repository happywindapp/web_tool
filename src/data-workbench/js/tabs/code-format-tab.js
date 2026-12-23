// Tab "Format CSS · JS · SQL": js-beautify for CSS/JS, built-in offline SQL formatter, conservative CSS/SQL minify, browser syntax check for JS; editable result syncs back.
(() => {
  const LABEL = { css: "CSS", js: "JavaScript", sql: "SQL" };
  const AUTO = 200 * 1024;
  let ed, report, out, fileName = "", lastLang = "", redo = null;

  const lang = () => $("cf-lang").value === "auto" ? Detect.code(ed.value, fileName) : $("cf-lang").value;

  function options(l) {
    const ind = $("cf-indent").value, nl = +$("cf-newlines").value, brace = $("cf-brace").value;
    const common = { indent_size: ind === "tab" ? 1 : +ind, indent_char: ind === "tab" ? "\t" : " ", indent_with_tabs: ind === "tab",
      preserve_newlines: nl !== -1, max_preserve_newlines: Math.max(nl, 0), wrap_line_length: +$("cf-wrap").value, end_with_newline: false };
    if (l === "css") return { ...common, brace_style: brace === "expand" ? "expand" : "collapse", newline_between_rules: true, selector_separator_newline: true };
    return { ...common, brace_style: brace, break_chained_methods: $("cf-chain").checked, unescape_strings: $("cf-unescape").checked,
      e4x: $("cf-jsx").checked, space_before_conditional: true };
  }

  function syncLangUi(l) {
    $("cf-lang-now").textContent = ed.value.trim() ? T("Ngôn ngữ: {l}", { l: LABEL[l] }) : "";
    $("cf-min").disabled = l === "js";
    document.querySelectorAll('[data-wb-panel="code"] [data-js]').forEach(el => { el.hidden = l !== "js"; });
    document.querySelectorAll('[data-wb-panel="code"] [data-sql]').forEach(el => { el.hidden = l !== "sql"; });
    document.querySelectorAll('[data-wb-panel="code"] [data-code-opt]').forEach(el => { el.hidden = l === "sql"; });
  }

  function jsSyntax(code) {
    if ($("cf-jsx").checked) return { skip: "JSX" };
    if (/\.tsx?$/i.test(fileName)) return { skip: "TypeScript" };
    if (/^\s*(import|export)\b/m.test(code)) return { skip: "ES module (import/export)" };
    try { new Function(code); return null; } catch (e) { return { error: e.message }; }
  }

  function show(res, l, status, cls, items = [], lossy = false) {
    lastLang = l;
    out.show(res, { key: `${l}|${lossy}`, reversible: true, lossy });
    $("cf-info").textContent = `${LABEL[l]} · ` + T("{lines} dòng · {kb} KB (gốc {src} KB)", { lines: I18n.num(TextUtil.countLines(res)), kb: TextUtil.sizeKb(res), src: TextUtil.sizeKb(ed.value) });
    report.show(status, cls, items);
  }

  function run(explicit = true) {
    const text = ed.value, l = lang();
    syncLangUi(l);
    if (!text.trim()) return report.show(T("Chưa có nội dung."), "muted");
    if (explicit !== "force" && !out.mayReplace(explicit)) return;
    redo = () => run(false);
    let res;
    try {
      if (l === "sql") res = SqlFormat.format(text, TextUtil.indentUnit($("cf-indent").value), $("cf-sql-upper").checked);
      else res = l === "css" ? css_beautify(text, options(l)) : js_beautify(text, options(l));
    } catch (e) { return report.show(T("✖ Không format được: {msg}", { msg: e.message }), "bad"); }
    if (l === "sql") return show(res, l, T("✔ Đã format SQL."), "good");
    if (l === "css") return show(res, l, T("✔ Đã format CSS."), "good");
    const s = jsSyntax(text);
    if (!s) return show(res, l, T("✔ Đã format JavaScript. Trình duyệt không thấy lỗi cú pháp."), "good");
    if (s.skip) return show(res, l, T("✔ Đã format JavaScript (bỏ qua kiểm tra cú pháp vì là {what}).", { what: s.skip }), "good");
    show(res, l, T("⚠ Đã format, nhưng trình duyệt báo lỗi cú pháp — kết quả có thể chưa đúng."), "warn", [{ line: 0, msg: s.error }]);
  }

  function minify(explicit = true) {
    const text = ed.value, l = lang();
    if (!text.trim()) return report.show(T("Chưa có nội dung."), "muted");
    if (l === "js") return;
    if (explicit !== "force" && !out.mayReplace(explicit)) return;
    redo = () => minify(false);
    if (l === "sql") return show(SqlFormat.minify(text), "sql", T("✔ Đã thu gọn SQL."), "good", [], true);
    const r = CssMin.minify(text);
    show(r.text, "css", r.comments ? T("✔ Đã thu gọn CSS, bỏ {n} chú thích.", { n: r.comments }) : T("✔ Đã thu gọn CSS."), "good", [], true);
  }

  const showName = () => { $("cf-fname").textContent = fileName || T("dán mã hoặc kéo thả file vào đây"); };

  function load(name, text) {
    fileName = name; redo = null;
    out.show("", { key: "", reversible: false, lossy: true });
    $("cf-info").textContent = "";
    ed.set(text);
    showName();
    syncLangUi(lang());
  }

  const onFile = f => Dom.readFile(f, (name, text) => text === null ? report.show(T("✖ Không đọc được file {name}", { name }), "bad") : load(name, text));

  function demo(name) { const d = DEMOS.code[name]; if (d) { load(d.name, d.text); run("force"); } }

  function init() {
    ed = LineEditor($("cf-src"), { draftKey: "code", highlight: () => lang(), onChange: () => { syncLangUi(lang()); if (redo && ed.value.length <= AUTO) redo(); } });
    report = ReportPanel($("cf-status"), $("cf-msgs"), ed);
    out = TwoWayOut.attach({ tab: "code", src: ed, out: $("cf-out"), bar: $("cf-out-bar"), kind: () => lastLang || lang(), reverse: text => text, onSynced: () => syncLangUi(lang()) });
    $("cf-file").onchange = e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; };
    $("cf-run").onclick = () => run();
    $("cf-min").onclick = () => minify();
    $("cf-clear").onclick = () => { load("", ""); report.show(T("Chưa có nội dung."), "muted"); };
    $("cf-lang").onchange = () => { syncLangUi(lang()); ed.refresh(); };
    $("cf-sql-upper").onchange = () => { if (redo && lang() === "sql") redo(); };
    $("cf-copy").onclick = () => out.value && Dom.copy(out.value).then(ok => {
      $("cf-info").textContent = ok ? T("Đã sao chép kết quả.") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C.");
    });
    $("cf-use").onclick = () => { if (out.value) ed.set(out.value); };
    $("cf-save").onclick = () => {
      if (!out.value) return;
      const ext = fileName.includes(".") ? fileName.split(".").pop() : lastLang;
      Dom.download(out.value, `${Dom.baseName(fileName)}.formatted.${ext}`);
    };
    $("cf-demo").onchange = e => { Workbench.demo("code", e.target.value); e.target.value = ""; };
    Workbench.bindSendTo($("cf-send"), "code", () => out.value ? { text: out.value, kind: lastLang } : null);
    if (ed.value.trim()) syncLangUi(lang()); else demo("css");
  }

  Workbench.register("code", {
    label: "Format CSS · JS · SQL", init, onFile, demo, primary: run, receive: text => { load("", text); run("force"); },
    relang: () => { showName(); syncLangUi(lang()); out.labels(); if (redo) redo(); },
    snapshot: () => ({ text: ed.value }),
    open: p => { load("", p.text); run("force"); },
  });
})();
