// Format tab sub-tools: JSONPath / XPath query, PII redaction, Unescape, JSON Schema validation, and Tree toolbar (search / expand / collapse / copy path & subtree).
const FmtTools = (() => {
  function toggleBar(id) {
    ["fmt-query-bar", "fmt-redact-bar", "fmt-schema-bar"].forEach(x => { $(x).hidden = x === id ? !$(x).hidden : true; });
    if (id === "fmt-query-bar" && !$(id).hidden) $("fmt-q-expr").focus();
    if (id === "fmt-redact-bar" && !$(id).hidden) { if (!$("fmt-red-keys").value.trim()) $("fmt-red-keys").value = FormatExtras.DEFAULT_REDACT; $("fmt-red-keys").focus(); }
    if (id === "fmt-schema-bar" && !$(id).hidden) $("fmt-sc-text").focus();
  }

  function filterTree(treeEl, q) {
    const s = q.trim().toLowerCase();
    const nodes = treeEl.querySelectorAll(".leaf, details");
    if (!s) { nodes.forEach(el => { el.hidden = false; el.classList.remove("tv-hit"); }); return; }
    treeEl.querySelectorAll(".leaf, details").forEach(el => { el.hidden = true; el.classList.remove("tv-hit"); });
    treeEl.querySelectorAll(".leaf, summary").forEach(el => {
      if (!el.textContent.toLowerCase().includes(s)) return;
      const host = el.tagName === "SUMMARY" ? el.parentElement : el;
      host.hidden = false;
      host.classList.add("tv-hit");
      let p = host.parentElement;
      while (p && p !== treeEl) { if (p.tagName === "DETAILS") { p.hidden = false; p.open = true; } p = p.parentElement; }
      if (host.tagName === "DETAILS") host.querySelectorAll(".leaf, details").forEach(c => { c.hidden = false; });
    });
  }

  function bind(ctx) {
    $("fmt-query-toggle").onclick = () => toggleBar("fmt-query-bar");
    $("fmt-redact-toggle").onclick = () => toggleBar("fmt-redact-bar");
    $("fmt-schema-toggle").onclick = () => toggleBar("fmt-schema-bar");
    $("fmt-q-close").onclick = () => { $("fmt-query-bar").hidden = true; };
    $("fmt-red-close").onclick = () => { $("fmt-redact-bar").hidden = true; };
    $("fmt-sc-close").onclick = () => { $("fmt-schema-bar").hidden = true; };

    $("fmt-unescape").onclick = () => {
      try {
        const res = FormatExtras.unescapeJson(ctx.raw());
        ctx.showResult(res, Detect.markup(res), T("✔ Đã giải thoát chuỗi JSON."), "good");
      } catch (e) { ctx.report.show(T("✖ Không giải thoát được: {msg}", { msg: e.message }), "bad"); }
    };

    const runQuery = () => {
      const expr = $("fmt-q-expr").value.trim(), text = ctx.src(), k = ctx.kind();
      if (!text.trim()) return ctx.report.show(T("Chưa có nội dung."), "muted");
      if (!expr) return ctx.report.show(T("Hãy nhập biểu thức JSONPath hoặc XPath."), "warn");
      try {
        if (k === "json") {
          const r = JsonTool.parse(text), hits = JsonPath.query(r.ast, expr);
          const arr = { t: "arr", items: hits.map(h => h.node) };
          const res = JsonTool.stringify(hits.length === 1 ? hits[0].node : arr, ctx.indent());
          ctx.showResult(res, "json", T("✔ Truy vấn JSONPath: khớp {n} kết quả.", { n: hits.length }), hits.length ? "good" : "warn",
            hits.slice(0, 200).map(h => ({ line: 0, msg: JsonPath.pathText(h.path) })));
        } else {
          const r = XPathQuery.run(text, expr, k === "html");
          const res = r.results.map(x => x.value).join("\n");
          ctx.showResult(res, k, T("✔ Truy vấn XPath: khớp {n} kết quả.", { n: r.total }), r.total ? "good" : "warn",
            r.results.slice(0, 200).map(x => ({ line: x.at ? text.slice(0, x.at).split("\n").length : 0, msg: `${x.path} = ${x.value.slice(0, 120)}` })));
        }
      } catch (e) { ctx.report.show(`✖ ${e.message}`, "bad", e.line ? [{ line: e.line, col: e.col || 1, msg: e.message }] : []); }
    };
    $("fmt-q-run").onclick = runQuery;
    $("fmt-q-expr").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runQuery(); } });

    const runRedact = () => {
      const text = ctx.src(), k = ctx.kind(), keys = $("fmt-red-keys").value || FormatExtras.DEFAULT_REDACT;
      if (!text.trim()) return ctx.report.show(T("Chưa có nội dung."), "muted");
      try {
        if (k === "json") {
          const p = JsonTool.parse(text), r = FormatExtras.redactJson(p.ast, keys);
          const res = JsonTool.stringify(r.ast, ctx.indent());
          ctx.showResult(res, "json", r.count ? T("✔ Đã che {n} giá trị nhạy cảm.", { n: r.count }) : T("Không tìm thấy khóa nhạy cảm nào khớp danh sách."), r.count ? "good" : "warn", p.fixes);
        } else {
          const p = MarkupTool.build(text, k === "html"), r = FormatExtras.redactMarkup(p.root, keys);
          const res = MarkupTool.serialize(r.root, ctx.indent(), k === "html");
          ctx.showResult(res, k, r.count ? T("✔ Đã che {n} giá trị nhạy cảm.", { n: r.count }) : T("Không tìm thấy khóa nhạy cảm nào khớp danh sách."), r.count ? "good" : "warn", p.fixes);
        }
      } catch (e) { ctx.report.show(T("✖ Không che được dữ liệu: {msg}", { msg: e.message }), "bad"); }
    };
    $("fmt-red-run").onclick = runRedact;
    $("fmt-red-keys").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runRedact(); } });

    $("fmt-sc-gen").onclick = () => {
      try { $("fmt-sc-text").value = JsonSchemaGen.generate(ctx.src()).text.trimEnd(); }
      catch (e) { ctx.report.show(`✖ ${e.message}`, "bad"); }
    };
    $("fmt-sc-run").onclick = () => {
      const text = ctx.src(), sc = $("fmt-sc-text").value;
      if (!text.trim()) return ctx.report.show(T("Chưa có nội dung."), "muted");
      if (!sc.trim()) return ctx.report.show(T("Hãy dán JSON Schema hoặc bấm “Sinh từ nguồn”."), "warn");
      try {
        const p = JsonTool.parse(text), val = JSON.parse(JsonTool.stringify(p.ast, ""));
        const r = FormatExtras.validateSchema(val, sc);
        const items = r.errors.map(e => ({ line: 0, msg: `${e.path}: ${e.msg}` }));
        if (r.unchecked.length) items.push({ line: 0, msg: T("Chưa kiểm được từ khóa: {k} — kết quả chưa xét các ràng buộc này", { k: r.unchecked.join(", ") }) });
        ctx.report.show(r.valid ? T("✔ JSON hợp lệ theo Schema.") : T("✖ Không khớp Schema: {n} lỗi.", { n: r.errors.length }), !r.valid ? "bad" : r.unchecked.length ? "warn" : "good", items);
      } catch (e) { ctx.report.show(`✖ ${e.message}`, "bad"); }
    };

    $("fmt-tree-exp").onclick = () => $("fmt-tree").querySelectorAll("details").forEach(d => { d.open = true; });
    $("fmt-tree-col").onclick = () => $("fmt-tree").querySelectorAll("details").forEach((d, i) => { d.open = i === 0; });
    $("fmt-tree-q").oninput = Dom.debounce(() => filterTree($("fmt-tree"), $("fmt-tree-q").value), 150);

    $("fmt-tree").addEventListener("click", e => {
      const btn = e.target.closest("button[data-cp]");
      if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      const entry = ctx.paths()[+btn.dataset.cp];
      if (!entry) return;
      const payload = e.shiftKey
        ? (ctx.lastKind() === "json" ? JsonTool.stringify(entry.node, ctx.indent()) : MarkupTool.serialize(entry.node, ctx.indent(), ctx.lastKind() === "html"))
        : entry.path;
      Dom.copy(payload).then(ok => {
        $("fmt-info").textContent = ok
          ? (e.shiftKey ? T("Đã chép nhánh tại {p}.", { p: entry.path }) : T("Đã chép đường dẫn: {p}", { p: entry.path }))
          : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C.");
      });
    });
  }

  return { bind, filterTree };
})();
