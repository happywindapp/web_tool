// Tab "Format JSON · XML · HTML": check, tolerant repair, pretty / minify / escape-to-string, sort keys, decode nested JSON, tree; the result and tree are editable and sync back (FmtTwoWay, TwoWayOut).
(() => {
  const KIND_LABEL = { json: "JSON", xml: "XML", html: "HTML", text: "TEXT" };
  const HINT = "Bấm “Format & sửa lỗi” để tự sửa.";
  const AUTO = 500 * 1024;
  let ed, report, out, fileName = "", lastKind = "", last = null, model = null, leaves = [], paths = [], treeText = "", redo = () => check();

  // The payloads of a pasted log (kind on auto, no data file extension); kept until the text or name changes.
  let logSeen = { text: null, name: "", scan: null };
  function logScan(resetSel = false) {
    if ($("fmt-kind").value !== "auto") { FmtLogBar.update(null, true); return null; }
    const text = ed.value;
    if (logSeen.text !== text || logSeen.name !== fileName) {
      const scan = /\.(?!(?:log|txt|out)$)\w+$/i.test(fileName) ? null : LogPayload.scanRanges(text);
      logSeen = { text, name: fileName, scan };
      FmtLogBar.update(scan && scan.items.length ? scan : null, true);
    } else if (resetSel) FmtLogBar.update(logSeen.scan && logSeen.scan.items.length ? logSeen.scan : null, true);
    return logSeen.scan && logSeen.scan.items.length ? logSeen.scan : null;
  }
  function log() {
    const scan = logScan();
    if (!scan) return null;
    const sel = FmtLogBar.selectedItems();
    const built = LogPayload.buildText(ed.value, sel, { withLog: FmtLogBar.withLog() });
    const other = FmtLogBar.isSingle() ? 0 : scan.items.length - sel.length;
    return { kind: built.kind, text: built.text, count: sel.length, other, broken: !!sel[0]?.broken, line: sel[0].line, col: sel[0].col, truncated: scan.truncated, renamed: built.renamed, single: FmtLogBar.isSingle() };
  }
  const logItem = h => {
    const base = h.broken ? T("Log có payload JSON chưa trọn vẹn → đọc từ đây và tự sửa phần thiếu")
      : h.single ? T("Đang chọn 1 payload {k} ở dòng {line} (giữ nguyên dòng/cột nguồn)", { k: KIND_LABEL[h.kind], line: h.line })
      : T("Log có {n} payload {k} → chỉ lấy payload, bỏ phần chữ xung quanh", { n: h.count, k: KIND_LABEL[h.kind] });
    const extra = [
      h.other ? T("bỏ qua {n} payload khác loại", { n: h.other }) : "",
      h.truncated ? T("vượt giới hạn {max} mục — chỉ hiện {max} mục đầu", { max: LogPayload.MAX_ITEMS }) : "",
      h.renamed ? T("đã đổi tên khoá _log để tránh trùng khoá có sẵn") : "",
    ].filter(Boolean);
    return { line: h.line, col: h.col, msg: [base, ...extra].join(" · ") };
  };
  const source = () => log()?.text ?? ed.value;
  const kind = () => $("fmt-kind").value === "auto" ? log()?.kind || Detect.markup(ed.value, fileName) : $("fmt-kind").value;
  const showKind = () => { $("fmt-kind-now").textContent = ed.value.trim() ? T("Định dạng: {k}", { k: KIND_LABEL[kind()] }) : ""; };
  const indent = () => TextUtil.indentUnit($("fmt-indent").value);

  function check(own = true) {
    const text = ed.value, k = kind();
    if (own) redo = check;
    showKind();
    if (!text.trim()) return report.show(T("Chưa có nội dung."), "muted");
    if (log()) return report.show(T("Đã nhận ra dòng log chứa {k}. Bấm “Format & sửa lỗi” để lấy payload.", { k: KIND_LABEL[k] }), log().broken ? "warn" : "good", [logItem(log())]);
    if (k === "json") {
      const e = JsonTool.check(text);
      return report.show(e ? `${T("✖ JSON bị lỗi cú pháp (dòng {line}, cột {col}).", e)} ${T(HINT)}` : T("✔ JSON hợp lệ."), e ? "bad" : "good", e ? [e] : []);
    }
    if (k === "xml") {
      const e = MarkupTool.checkXml(text);
      return report.show(e ? `${T("✖ XML bị lỗi cú pháp (dòng {line}, cột {col}).", e)} ${T(HINT)}` : T("✔ XML hợp lệ (well-formed)."), e ? "bad" : "good", e ? [e] : []);
    }
    const { fixes } = MarkupTool.build(text, true);
    report.show(fixes.length ? T("⚠ HTML có {n} lỗi cấu trúc (trình duyệt vẫn hiển thị được nhưng nên sửa).", { n: fixes.length }) : T("✔ HTML có cấu trúc thẻ hợp lệ."), fixes.length ? "warn" : "good", fixes);
  }

  // treeText = the result text the tree was drawn from.
  const paintTree = (text = treeText) => {
    treeText = text; leaves = []; paths = [];
    $("fmt-tree").innerHTML = model && last ? ViewRender.tree(model, last.k, 4000, leaves, paths) : "";
    if ($("fmt-tree-q").value) FmtTools.filterTree($("fmt-tree"), $("fmt-tree-q").value);
  };
  // A hand edit not yet in the tree (⇄ off) ⇒ redraw the tree from the result; false while the result does not parse.
  function treeFollow() {
    if (!last || out.value === treeText) return true;
    try { model = FmtTwoWay.reparse(out.value, last); paintTree(out.value); return true; } catch { return false; }
  }

  // mode: "pretty" | "min" | "escape" (minified output wrapped as one JSON string literal); explicit = a button press (asks before replacing a hand-edited result), "force" = new content was loaded.
  function run(mode, explicit = true) {
    const text = source(), k = kind(), hit = log();
    if (!text.trim()) return check();
    if (explicit !== "force" && !out.mayReplace(explicit)) return explicit ? undefined : check(false);
    redo = () => run(mode, false);
    let res, m, stat, fixes = [];
    const notes = [];
    try {
      if (k === "json") {
        const r = JsonTool.parse(text);
        fixes = r.fixes; m = r.ast;
        if ($("fmt-nested").checked) {
          const d = JsonAst.decodeNested(m);
          m = d.ast;
          if (d.count) notes.push({ line: 0, msg: T("Đã giải {n} chuỗi JSON lồng thành object/mảng (theo tuỳ chọn)", { n: d.count }) });
        }
        if ($("fmt-strip").checked) {
          const d = JsonAst.stripEmpty(m);
          m = d.ast;
          if (d.removed) notes.push({ line: 0, msg: T("Đã bỏ {n} khóa null/rỗng", { n: d.removed }) });
        }
        if ($("fmt-sort").checked) m = JsonAst.sortKeys(m);
        const s = JsonAst.stats(m);
        stat = T("{nodes} nút · sâu {depth}", { nodes: I18n.num(s.nodes), depth: s.depth });
      } else {
        const r = MarkupTool.build(text, k === "html");
        fixes = r.fixes; m = r.root;
        const s = MarkupTool.stats(m);
        stat = T("{n} thẻ · sâu {depth}", { n: I18n.num(s.elements), depth: s.depth });
      }
      res = FmtTwoWay.serialize(m, k, mode, indent());
      if (hit) notes.unshift(logItem(hit));
    } catch (e) { return report.show(T("✖ Không xử lý được: {msg}", { msg: e.message }), "bad"); }
    const sort = $("fmt-sort").checked, nested = $("fmt-nested").checked, strip = $("fmt-strip").checked;
    lastKind = mode === "escape" ? "json" : k; last = { mode, k }; model = m;
    // Auto-repairs are guesses: writing them into the source waits for "⇄" / "←" instead of the first keystroke.
    out.show(res, { key: `${k}|${mode}|${sort}|${nested}|${strip}|${fixes.length > 0}|${!!hit}`, reversible: !hit, lossy: sort || nested || strip || fixes.length > 0 || (k !== "json" && mode !== "pretty") });
    paintTree(res);
    $("fmt-info").textContent = `${KIND_LABEL[k]} · ${stat} · ` + T("kết quả {lines} dòng, {kb} KB (gốc {src} KB)", { lines: I18n.num(TextUtil.countLines(res)), kb: TextUtil.sizeKb(res), src: TextUtil.sizeKb(ed.value) });
    report.show(fixes.length ? T("✔ Đã xử lý. Tự sửa {n} lỗi cú pháp, xem danh sách bên dưới và kiểm tra lại kết quả.", { n: fixes.length })
                             : T("✔ Đã xử lý. Nội dung gốc không có lỗi cú pháp."), fixes.length ? "warn" : "good", [...fixes, ...notes]);
  }

  // After a hand edit reached the source: the tree follows the result, the report follows the source.
  function synced(text) {
    try { model = FmtTwoWay.reparse(text, last); paintTree(text); } catch { /* keep the last tree until the text parses */ }
    check(false);
  }

  const showName = () => { $("fmt-fname").textContent = fileName || T("dán nội dung hoặc kéo thả file vào đây"); };

  // New content drops the old result, so a write-back can never put the previous file over it.
  function load(name, text, persist = true) {
    fileName = name; logSeen.text = null;
    last = null; model = null; lastKind = "";
    out.show("", { key: "", reversible: false, lossy: true });
    paintTree(""); $("fmt-info").textContent = "";
    ed.set(text, persist);
    showName();
    check();
  }

  const onFile = f => Dom.readFile(f, (name, text) => text === null ? report.show(T("✖ Không đọc được file {name}", { name }), "bad") : load(name, text));

  function demo(name, persist = true) {
    const d = DEMOS.format[name];
    if (!d) return;
    if (name === "nested") $("fmt-nested").checked = true;
    load(d.name, d.text, persist);
    if (name === "schema") {
      $("fmt-schema-bar").hidden = false;
      $("fmt-sc-text").value = d.text;
    }
    run("pretty", "force");
    if (name === "pii" && !DataMasking.on()) report.show(T("Tính năng che dữ liệu đang tắt — bật ô “Tính năng che” ở đầu trang để dùng."), "warn");
  }

  const clear = () => load("", "");

  function init() {
    ed = LineEditor($("fmt-src"), { draftKey: "format", highlight: () => kind(), onChange: () => {
      const n = ed.value.length;
      if (last && n <= AUTO) run(last.mode, false); else if (n < 3e6) check();
    } });
    report = ReportPanel($("fmt-status"), $("fmt-msgs"), ed);
    out = TwoWayOut.attach({
      tab: "format", src: ed, out: $("fmt-out"), bar: $("fmt-out-bar"), kind: () => lastKind || kind(),
      reverse: text => last ? FmtTwoWay.reverse(text, { ...last, src: ed.value }) : null, onSynced: synced,
    });
    FmtTwoWay.bindTree($("fmt-tree"), {
      leaves: () => leaves, kind: () => last?.k,
      commit: (n, val) => {
        if (out.value !== treeText) {
          return treeFollow() ? report.show(T("Ô Kết quả vừa sửa tay — cây đã vẽ lại theo nó, hãy sửa lại giá trị."), "warn")
                              : report.show(T("Ô Kết quả đang lỗi cú pháp — sửa ô Kết quả trước khi sửa trên cây."), "bad");
        }
        try { FmtTwoWay.setLeaf(n, last.k, val); }
        catch (e) { paintTree(); return report.show(T("✖ Không cập nhật được giá trị: {msg}", { msg: e.message }), "bad"); }
        const text = FmtTwoWay.serialize(model, last.k, last.mode, indent());
        paintTree(text);
        out.edit(text);
      },
    });
    $("fmt-file").onchange = e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; };
    $("fmt-check").onclick = () => check();
    $("fmt-run").onclick = () => run("pretty");
    $("fmt-min").onclick = () => run("min");
    $("fmt-escape").onclick = () => run("escape");
    $("fmt-clear").onclick = clear;
    $("fmt-kind").onchange = () => check();
    $("fmt-copy").onclick = () => out.value && Dom.copy(out.value).then(ok => {
      $("fmt-info").textContent = ok ? T("Đã sao chép kết quả.") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C.");
    });
    $("fmt-use").onclick = () => { if (out.value) { ed.set(out.value); check(); } };
    $("fmt-save").onclick = () => {
      if (!out.value) return;
      const ext = fileName.includes(".") ? fileName.split(".").pop() : lastKind;
      Dom.download(out.value, `${Dom.baseName(fileName)}.formatted.${ext}`);
    };
    document.querySelectorAll("#fmt-view [data-view]").forEach(b => {
      b.onclick = () => {
        document.querySelectorAll("#fmt-view [data-view]").forEach(x => x.classList.toggle("on", x === b));
        $("fmt-out-ed").hidden = b.dataset.view !== "out"; $("fmt-tree-wrap").hidden = b.dataset.view !== "tree";
        if (b.dataset.view === "tree") treeFollow();
      };
    });
    FmtTools.bind({
      src: source, raw: () => ed.value, isLog: () => !!log(), kind, indent, report, paths: () => paths, lastKind: () => last?.k || kind(),
      showResult(res, k, status, cls, items = []) {
        lastKind = k; last = k === "text" ? null : { mode: "pretty", k };
        if (k === "text") model = null;
        else try { model = FmtTwoWay.reparse(res, last); } catch { model = null; }
        out.show(res, { key: `${k}|tool`, reversible: false, lossy: true });
        paintTree(k === "text" ? "" : res);
        $("fmt-info").textContent = `${KIND_LABEL[k] || k.toUpperCase()} · ` + T("kết quả {lines} dòng, {kb} KB (gốc {src} KB)", { lines: I18n.num(TextUtil.countLines(res)), kb: TextUtil.sizeKb(res), src: TextUtil.sizeKb(ed.value) });
        report.show(status, cls, items);
      },
    });
    FmtLogBar.bind(({ jumpLine }) => {
      run(last?.mode || "pretty", "force");
      if (jumpLine && innerWidth > 640) ed.jump(jumpLine);
    });
    $("fmt-demo").onchange = e => { Workbench.demo("format", e.target.value); e.target.value = ""; };
    Workbench.bindSendTo($("fmt-send"), "format", () => out.value ? { text: out.value, kind: lastKind } : null);
    if (ed.value.trim()) check(); else demo("json", false);
  }

  Workbench.register("format", {
    label: "Format JSON · XML · HTML", init, onFile, demo,
    primary: () => run("pretty"),
    receive: (text, meta) => { load("", text); if (KIND_LABEL[meta.kind]) run("pretty", "force"); },
    relang: () => { showName(); showKind(); out.labels(); FmtTools.relang(); FmtLogBar.relang(); redo(); },
    snapshot: () => ({ text: ed.value }),
    open: p => { load("", p.text); run("pretty", "force"); },
  });
})();
