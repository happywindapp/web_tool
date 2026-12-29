// Format tab sub-tools: JSONPath / XPath query, PII redaction, Unescape, JSON Schema validation, and Tree toolbar (search / expand / collapse / copy path & subtree).
const FmtTools = (() => {
  let redUi = null, inferredSchema = "";

  function toggleBar(id) {
    ["fmt-query-bar", "fmt-redact-bar", "fmt-schema-bar"].forEach(x => { $(x).hidden = x === id ? !$(x).hidden : true; });
    if (id === "fmt-query-bar" && !$(id).hidden) $("fmt-q-expr").focus();
    if (id === "fmt-redact-bar" && !$(id).hidden) $("fmt-red-keys").focus();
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

    redUi = RedactUi.mount({
      kindsEl: $("fmt-red-kinds"),
      mapToggle: $("fmt-red-map-toggle"),
      mapWrap: $("fmt-red-map-wrap"),
      mapBox: $("fmt-red-map-box"),
      showBtn: $("fmt-red-show"),
      restoreToggle: $("fmt-red-restore-toggle"),
      restoreWrap: $("fmt-red-restore-wrap"),
      restoreIn: $("fmt-red-restore-in"),
      restoreRun: $("fmt-red-restore-run"),
      clearBtn: $("fmt-red-clear"),
      onStatus: (msg, cls) => ctx.report.show(msg, cls),
      onRestored: r => ctx.showResult(r.text, "text", T("✔ Đã khôi phục {n} bí danh về giá trị gốc.", { n: r.restored }), r.restored ? "good" : "warn"),
    });

    const syncRedMode = () => {
      const isMask = $("fmt-red-mode").value === "mask";
      $("fmt-red-keys").placeholder = isMask ? T("Danh sách khóa cần che (để trống dùng mặc định)…") : T("Khóa tự thêm (vd: customerCode, taxId)…");
      $("fmt-red-map-toggle").hidden = isMask;
      $("fmt-red-restore-toggle").hidden = isMask;
      $("fmt-red-clear").hidden = isMask;
      if (isMask) { $("fmt-red-map-wrap").hidden = true; $("fmt-red-restore-wrap").hidden = true; }
    };
    $("fmt-red-mode").onchange = syncRedMode;
    syncRedMode();

    const runRedact = () => {
      const raw = ctx.raw(), isLog = ctx.isLog(), k = ctx.kind();
      const mode = $("fmt-red-mode").value, extraRaw = $("fmt-red-keys").value;
      const kinds = redUi.readKinds();
      if (!raw.trim()) return ctx.report.show(T("Chưa có nội dung."), "muted");
      try {
        if (mode === "mask") {
          if (isLog) {
            const r = AnonTool.maskPlainText(raw, { ...kinds, extraKeys: extraRaw });
            return ctx.showResult(r.text, "text", r.count ? T("✔ Đã che {n} giá trị nhạy cảm trong toàn bộ đoạn log.", { n: r.count }) : T("Không tìm thấy dữ liệu nhạy cảm khớp tuỳ chọn."), r.count ? "good" : "warn");
          }
          const keys = extraRaw.trim() || FormatExtras.DEFAULT_REDACT;
          if (k === "json") {
            const p = JsonTool.parse(raw), r = FormatExtras.redactJson(p.ast, keys);
            const res = JsonTool.stringify(r.ast, ctx.indent());
            return ctx.showResult(res, "json", r.count ? T("✔ Đã che {n} giá trị nhạy cảm.", { n: r.count }) : T("Không tìm thấy khóa nhạy cảm nào khớp danh sách."), r.count ? "good" : "warn", p.fixes);
          }
          const p = MarkupTool.build(raw, k === "html"), r = FormatExtras.redactMarkup(p.root, keys);
          const res = MarkupTool.serialize(r.root, ctx.indent(), k === "html");
          return ctx.showResult(res, k, r.count ? T("✔ Đã che {n} giá trị nhạy cảm.", { n: r.count }) : T("Không tìm thấy khóa nhạy cảm nào khớp danh sách."), r.count ? "good" : "warn", p.fixes);
        }
        const opts = { ...kinds, extraKeys: extraRaw };
        const notes = [{ line: 0, msg: T("Tự động che có thể sót — hãy đọc lại trước khi gửi.") }];
        if (isLog) {
          const r = AnonTool.redactText(raw, opts, redUi.session);
          redUi.refresh();
          return ctx.showResult(r.text, "text", r.count ? T("✔ Đã che {n} vị trí ({k} bí danh duy nhất) trong toàn bộ đoạn log.", { n: r.count, k: r.entries.length }) : T("Không tìm thấy dữ liệu nhạy cảm khớp tuỳ chọn."), r.count ? "good" : "warn", notes);
        }
        if (k === "json") {
          const p = JsonTool.parse(raw), r = AnonTool.redactJson(p.ast, opts, redUi.session);
          const res = JsonTool.stringify(r.ast, ctx.indent());
          if (r.numToStr) notes.push({ line: 0, msg: T("Đã chuyển {n} giá trị số thành chuỗi để giữ JSON hợp lệ.", { n: r.numToStr }) });
          redUi.refresh();
          return ctx.showResult(res, "json", r.count ? T("✔ Đã che {n} vị trí ({k} bí danh duy nhất).", { n: r.count, k: r.entries.length }) : T("Không tìm thấy dữ liệu nhạy cảm khớp tuỳ chọn."), r.count ? "good" : "warn", [...p.fixes, ...notes]);
        }
        const p = MarkupTool.build(raw, k === "html"), r = AnonTool.redactMarkup(p.root, opts, redUi.session);
        const res = MarkupTool.serialize(r.root, ctx.indent(), k === "html");
        redUi.refresh();
        ctx.showResult(res, k, r.count ? T("✔ Đã che {n} vị trí ({k} bí danh duy nhất).", { n: r.count, k: r.entries.length }) : T("Không tìm thấy dữ liệu nhạy cảm khớp tuỳ chọn."), r.count ? "good" : "warn", [...p.fixes, ...notes]);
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
    $("fmt-fake-run").onclick = () => {
      try {
        const scEl = $("fmt-sc-text");
        const r = FakeDataTool.run(FakeDataTool.specOf(scEl.value, inferredSchema, ctx.src()), ctx.src(), { count: $("fmt-fake-n").value, seed: $("fmt-fake-seed").value, indent: ctx.indent() });
        if (r.kind === "inferred") { scEl.value = r.schemaText; inferredSchema = scEl.value; }
        const ok = !r.validation || r.validation.valid;
        const status = !ok
          ? T("⚠ Đã sinh {n} bản ghi giả (seed {seed}), nhưng {e} lỗi không khớp schema.", { n: r.count, seed: r.seed, e: r.validation.errors.length })
          : r.notes.length
            ? T("✔ Đã sinh {n} bản ghi giả (seed {seed}) — có {m} lưu ý.", { n: r.count, seed: r.seed, m: r.notes.length })
            : T("✔ Đã sinh {n} bản ghi giả (seed {seed}), khớp Schema.", { n: r.count, seed: r.seed });
        ctx.showResult(r.text, "json", status, !ok || r.hasWarn ? "warn" : "good", r.notes);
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

  return { bind, filterTree, relang: () => { if (redUi) redUi.relang(); const isMask = $("fmt-red-mode").value === "mask"; $("fmt-red-keys").placeholder = isMask ? T("Danh sách khóa cần che (để trống dùng mặc định)…") : T("Khóa tự thêm (vd: customerCode, taxId)…"); } };
})();
