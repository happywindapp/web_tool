// Operations that turn a tab's text into an output tab in the other view (OutputLink). live: re-run while the source is edited. Errors carry the 1-based source line.
// run(text, { lang, name, id, quiet }) → string | { text, fixes, notes } (or a Promise of it); lang: output language, or a function of the source context; live: bool or fn(output tab).
const OutputOps = (() => {
  function parseJson(text) {
    try { return JSON.parse(text); } catch (e) {
      const pos = /position (\d+)/.exec(e.message), lc = /line (\d+) column (\d+)/.exec(e.message);
      const line = pos ? TextUtil.lineCol(text, +pos[1]).line : lc ? +lc[1] : 0;
      throw Object.assign(new Error(T("JSON lỗi: {msg}", { msg: e.message })), { line });
    }
  }

  const FROM = { JSON: "json", YAML: "yaml", XML: "xml", CSV: "csv", TSV: "tsv" };
  function convert(text, c, to) {
    const r = Convert.run(text, FROM[c.lang] || "auto", to, { fileName: c.name });
    return { text: r.out.replace(/\n?$/, "\n"), fixes: r.fixes, notes: r.notes };
  }

  const baseName = name => (name || "").replace(/\s*⇢.*$/, "").replace(/\.[^.]*$/, "") || "Root";
  const types = lang => (t, c) => { const r = JsonTool.parse(t); return { text: TypeGen.generate(r.ast, lang, TypeGen.pascal(baseName(c.name))), fixes: r.fixes }; };
  const same = c => c.lang;
  const power = name => (t, c) => PowerTools.op(name)(t, c);
  const tool = id => async (t, c) => { await PowerTools.load(); return TextTools.op(id, t, c); };

  const OPS = {
    "json-pretty": { label: "JSON đẹp", group: "Format", lang: "JSON", live: true, run: t => (parseJson(t), JsonSpan.reindent(t, "  ").slice(0, -1)) },
    "json-minify": { label: "JSON gọn 1 dòng", group: "Format", lang: "JSON", live: true, run: t => (parseJson(t), JsonSpan.reindent(t, null).slice(0, -1)) },
    "format": { label: "Format theo ngôn ngữ", group: "Format", lang: same, live: true, run: (t, c) => Formatter.format(t, c.lang, PowerTools.state(c.id, "format").link) },
    "minify": { label: "Minify (JSON · XML · HTML · CSS)", group: "Format", lang: same, live: true, run: (t, c) => Formatter.minify(t, c.lang) },
    "to-json": { label: "→ JSON", group: "Chuyển đổi", lang: "JSON", live: true, run: (t, c) => convert(t, c, "json") },
    "to-yaml": { label: "→ YAML", group: "Chuyển đổi", lang: "YAML", live: true, run: (t, c) => convert(t, c, "yaml") },
    "to-xml": { label: "→ XML", group: "Chuyển đổi", lang: "XML", live: true, run: (t, c) => convert(t, c, "xml") },
    "to-csv": { label: "→ CSV", group: "Chuyển đổi", lang: "CSV", live: true, run: (t, c) => convert(t, c, "csv") },
    "html-to-md": { label: "HTML → Markdown", group: "Chuyển đổi", lang: "Markdown", live: true, run: t => HtmlToMd.convert(t) },
    "to-go": { label: "JSON → Go struct", group: "Sinh kiểu từ JSON", lang: "Go", live: true, run: types("go") },
    "to-ts": { label: "JSON → TypeScript interface", group: "Sinh kiểu từ JSON", lang: "TypeScript", live: true, run: types("ts") },
    "to-cs": { label: "JSON → C# class", group: "Sinh kiểu từ JSON", lang: "C#", live: true, run: types("cs") },
    "to-java": { label: "JSON → Java class", group: "Sinh kiểu từ JSON", lang: "Java", live: true, run: types("java") },
    "to-cpp": { label: "JSON → C++ struct", group: "Sinh kiểu từ JSON", lang: "C++", live: true, run: types("cpp") },
    "preview": { label: "Preview", group: "Preview", lang: same, live: true, preview: true, pane: true, run: (t, c) => PreviewRender.run(t, c) },
    "md-preview": { label: "Preview Markdown", group: "Preview", lang: "Markdown", live: true, preview: true, pane: true, run: (t, c) => PreviewRender.markdownOnly(t, c) },
    "markmap": { label: "Markmap (bản đồ tư duy)", group: "Preview", lang: same, live: true, preview: true, pane: true, run: (t, c) => PvMarkmap.run(t, c) },
    // pane + text: the translation shows in a pane and also stays as the tab's text (export, copy, share).
    "translate": { label: "Dịch", group: "Dịch", lang: same, live: d => Translate.liveOn(d), pane: true, restore: d => Translate.restored(d), run: (t, c) => Translate.run(t, c) },
    "filter": { label: "Lọc dòng (log)", group: "Log", lang: same, live: true, pane: true, run: async (t, c) => { await DataOps.load(); return LineFilter.run(t, c); } },
    "fix-detail": { label: "FIX → Chi tiết message", group: "Log", lang: "JSON", live: true, pane: true, run: (t, c) => FixDetailOp.run(t, c) },
    "fix-lifecycle": { label: "FIX → Vòng đời lệnh + sơ đồ", group: "Log", lang: "Markdown", live: true, pane: true, run: power("fixLifecycle") },
    "log-patterns": { label: "Gom mẫu log + so 2 log", group: "Log", lang: "CSV", live: false, pane: true, run: power("logPatterns") },
    "trace-latency": { label: "Trace: lỗi · độ trễ P50/P95/P99 · waterfall", group: "Log", lang: "CSV", live: false, pane: true, run: power("traceLatency") },
    "log-cut": { label: "Cắt log theo khoảng giờ", group: "Log", lang: "Plain Text", live: false, pane: true, run: power("logCut") },
    "log-merge": { label: "Gộp log theo thời gian + histogram", group: "Log", lang: "Log", live: false, pane: true, run: power("logMerge") },
    "swift-detail": { label: "SWIFT MT → Chi tiết + kiểm cấu trúc", group: "Log", lang: "JSON", live: true, pane: true, run: power("swiftDetail") },
    "tree": { label: "Cây JSON / XML", group: "Dữ liệu", lang: "Plain Text", live: true, pane: true, run: (t, c) => DataOps.tree(t, c) },
    "query": { label: "Truy vấn JSONPath / XPath", group: "Dữ liệu", lang: "JSON", live: true, pane: true, run: (t, c) => DataOps.query(t, c) },
    "jwt": { label: "JWT decode (không kiểm chữ ký)", group: "Công cụ dev", lang: "JSON", live: true, pane: true, restore: d => DevReport.restore(d), run: t => DevReport.jwt(t) },
    "url-parts": { label: "URL → thành phần + bảng query", group: "Công cụ dev", lang: "JSON", live: true, pane: true, restore: d => DevReport.restore(d), run: t => DevReport.url(t) },
    "regex": { label: "Regex tester (cú pháp JavaScript)", group: "Công cụ dev", lang: "JSON", live: true, pane: true, run: power("regex") },
    "cron": { label: "Cron → giải thích + 10 lần chạy kế", group: "Công cụ dev", lang: "Markdown", live: true, run: power("cron") },
    "curl-convert": { label: "cURL ⇄ code (fetch · axios · Go · C# · Python · PowerShell · .http)", group: "Công cụ dev", lang: c => PowerTools.state(c.id, "curl-convert").lang || "JavaScript", live: true, pane: true, run: power("curlConvert") },
    "x509": { label: "Chứng chỉ X.509 (PEM / DER) → chi tiết", group: "Công cụ dev", lang: "Markdown", live: true, pane: true, run: power("x509") },
    "protobuf": { label: "Protobuf thô (hex / base64) → cây field", group: "Công cụ dev", lang: "Plain Text", live: true, run: power("protobuf") },
    "openapi-doc": { label: "OpenAPI / Swagger → Tài liệu API", group: "Công cụ dev", lang: "Markdown", live: true, pane: true, run: power("openapiDoc") },
    "checksum-verify": { label: "Kiểm tra checksum (.sha256 / .sha1 / .sha512)", group: "Công cụ dev", lang: "Plain Text", live: false, pane: true, run: power("checksumVerify") },
    "patch-view": { label: "Xem patch (unified / git diff) + áp vào tab", group: "Công cụ dev", lang: "Markdown", live: true, pane: true, run: power("patchView") },
    "ai-summarize": { label: "🧠 Tóm tắt (AI trên máy)", group: "AI trên máy", lang: "Markdown", live: false, when: () => LocalAi.can("ai-summarize"), run: power("aiSummarize") },
    "ai-explain": { label: "🧠 Giải thích code / regex / log (AI trên máy)", group: "AI trên máy", lang: "Markdown", live: false, when: () => LocalAi.can("ai-explain"), run: power("aiExplain") },
    "ai-proofread": { label: "🧠 Sửa câu English (AI trên máy)", group: "AI trên máy", lang: same, live: false, when: () => LocalAi.can("ai-proofread"), run: power("aiProofread") },
    "wrap-lines": { label: "Bọc / nối dòng (SQL IN · VALUES · JSON array…)", group: "Văn bản & danh sách", lang: "Plain Text", live: true, run: tool("wrap-lines") },
    "extract": { label: "Trích URL / email / IPv4 / IPv6", group: "Văn bản & danh sách", lang: "Plain Text", live: true, run: tool("extract") },
    "slug-lines": { label: "Slug từng dòng (bỏ dấu tiếng Việt)", group: "Văn bản & danh sách", lang: "Plain Text", live: true, run: tool("slug-lines") },
    "html-to-text": { label: "HTML → văn bản", group: "Văn bản & danh sách", lang: "Plain Text", live: true, run: tool("html-to-text") },
    "number-words": { label: "Số → chữ (tiếng Việt / English)", group: "Văn bản & danh sách", lang: "Plain Text", live: true, run: tool("number-words") },
    "word-freq": { label: "Tần suất từ", group: "Văn bản & danh sách", lang: "Markdown", live: true, run: tool("word-freq") },
    "invisible": { label: "Tìm ký tự vô hình / chữ giống Latin", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, run: power("invisible") },
    "recipe": { label: "Recipe biến đổi (kiểu CyberChef)", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, run: power("recipe") },
    "sql-insert": { label: "CSV / JSON → SQL INSERT", group: "Chuyển đổi", lang: "SQL", live: true, run: power("sqlInsert") },
    "sql-update": { label: "CSV / JSON → SQL UPDATE … WHERE khoá", group: "Chuyển đổi", lang: "SQL", live: true, run: power("sqlUpdate") },
    "sql-inline-params": { label: "Log SQL → SQL chạy được", group: "Chuyển đổi", lang: "SQL", live: true, run: power("sqlFromLog") },
    "json-schema": { label: "JSON → JSON Schema (2020-12)", group: "Sinh kiểu từ JSON", lang: "JSON", live: true, run: power("schema") },
    "sql-check": { label: "Kiểm SQL trước khi chạy + câu xem trước", group: "Dữ liệu", lang: "SQL", live: true, pane: true, run: power("sqlCheck") },
    "sql-plan": { label: "Xem execution plan (SQL Server · PostgreSQL)", group: "Dữ liệu", lang: "Markdown", live: true, pane: true, run: power("sqlPlan") },
    "schema-diff": { label: "So 2 schema + script ALTER nháp", group: "Dữ liệu", lang: "Markdown", live: true, pane: true, run: power("schemaDiff"), alsoReads: id => typeof SchemaDiffOp === "undefined" ? null : SchemaDiffOp.rightOf(id) },
    "sql-query": { label: "SQL trên các tab CSV / JSON · file SQLite", group: "Dữ liệu", lang: "CSV", live: false, pane: true, run: power("sqlQuery") },
    "fake-data": { label: "Dữ liệu giả (JSON Schema / theo cột)", group: "Dữ liệu", lang: c => PowerTools.state(c.id, "fake-data").v?.format === "csv" ? "CSV" : "JSON", live: true, pane: true, run: power("fakeData") },
    "office": { label: "Xem xlsx / docx (chỉ đọc)", group: "Dữ liệu", lang: "CSV", live: false, pane: true, run: power("office") },
    "data-gen": { label: "Sinh dữ liệu theo quy tắc (DDL · JSON · khoá ngoại)", group: "Dữ liệu", lang: c => ({ csv: "CSV", sql: "SQL", jsonl: "Plain Text" })[PowerTools.state(c.id, "data-gen").v?.format] || "JSON", live: true, pane: true, run: power("dataGen") },
    "table-compare": { label: "So sánh 2 bảng theo khoá + Match & Fill", group: "Dữ liệu", lang: "CSV", live: false, pane: true, run: power("tableCompare") },
    "reconcile": { label: "Đối soát 2 bảng (1:1 · gom nhóm SUM / COUNT · sai số)", group: "Dữ liệu", lang: "CSV", live: false, pane: true, run: power("reconcile") },
    "note-graph": { label: "🕸 Đồ thị liên kết ghi chú", group: "Ghi chú", lang: "Plain Text", live: false, pane: true, run: power("noteGraph") },
    "api-studio": { label: "API Test Studio: soạn request, kiểm response, so 2 môi trường", group: "Công cụ dev", lang: "Markdown", live: true, pane: true, run: power("apiStudio") },
    "dashboard": { label: "📊 Dashboard: biểu đồ + bảng tổng hợp", group: "Dữ liệu", lang: "CSV", live: false, pane: true, run: power("dashboard") },
    "template-fill": { label: "Mẫu + bảng → text", group: "Dữ liệu", lang: same, live: true, pane: true, run: power("templateFill"), alsoReads: id => typeof TemplateOp === "undefined" ? null : TemplateOp.dataOf(id) },
    "table-ops": { label: "Phép bảng: chuyển vị · pivot · unpivot · bỏ trùng", group: "Dữ liệu", lang: c => c.lang === "TSV" ? "TSV" : "CSV", live: true, run: tool("table-ops") },
    "jsonl": { label: "JSONL / NDJSON: từng dòng ⇄ JSON array → bảng", group: "Dữ liệu", lang: c => ({ array: "JSON", csv: "CSV" })[PowerTools.state(c.id, "jsonl").mode] || "Plain Text", live: true, run: tool("jsonl") },
    "toml-json": { label: "TOML ⇄ JSON", group: "Chuyển đổi", lang: c => c.lang === "JSON" ? "TOML" : "JSON", live: true, run: tool("toml-json") },
    "env-compare": { label: "So sánh .env (key × file)", group: "Dữ liệu", lang: "Markdown", live: true, pane: true, run: power("envCompare") },
    "har": { label: "Xem HAR (request · waterfall · cURL)", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, run: power("har") },
    "schema-validate": { label: "Kiểm JSON theo JSON Schema", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, run: power("schemaValidate") },
    "openapi-diff": { label: "OpenAPI diff: breaking / non-breaking", group: "Công cụ dev", lang: "Markdown", live: true, pane: true, run: power("openapiDiff") },
    "eml": { label: "Xem email .eml", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, run: power("eml") },
    "anonymize": { label: "🛡 Ẩn danh dữ liệu nhất quán", group: "Công cụ dev", lang: "Plain Text", live: true, pane: true, when: () => DataMasking.on(), run: power("anonymize") },
    "sql-erd": { label: "SQL DDL → ERD / Struct", group: "Chuyển đổi", lang: c => PowerTools.state(c.id, "sql-erd").target ? ({ mermaid: "Mermaid", dbml: "DBML", ts: "TypeScript", go: "Go", cs: "C#", java: "Java" }[PowerTools.state(c.id, "sql-erd").target] || "Mermaid") : "Mermaid", live: true, pane: true, run: power("sqlErd") },
    "slides": { label: "🎞 Trình chiếu Markdown (Slide Deck)", group: "Preview", lang: "Markdown", live: true, preview: true, pane: true, run: power("slides") },
    "syntax-check": { label: "Kiểm cú pháp (không chạy code)", group: "Chạy code", lang: "Plain Text", live: d => { const s = Docs.get(d.link.src) || d; return (s.state ? s.state.doc.length : s.text.length) <= CodeLint.LIVE_MAX; }, pane: true, run: power("syntaxCheck") },
    "run-code": { label: "Chạy HTML / JS (sandbox)", group: "Chạy code", lang: "Plain Text", live: d => PowerTools.state(d.link.src, "run-code").live === true, pane: true, run: power("run") },
    "my-try": { label: "thử", group: "Phép của tôi", lang: same, live: false, when: () => false, run: () => { throw Object.assign(new Error(T("Kết quả này do ▶ Thử tạo ra: bấm ▶ Thử ở tab code để chạy lại.")), { warn: true }); } },
    "code-image": { label: "Code → ảnh (PNG / SVG)", group: "Xuất", lang: "SVG", live: true, pane: true, run: power("codeImage") },
  };

  // Operations added while the page runs (my operations): they can neither replace nor remove a built-in one.
  const mine = new Set();
  function register(id, op) {
    if (Object.hasOwn(OPS, id) && !mine.has(id)) throw new Error("operation id in use: " + id);
    mine.add(id);
    OPS[id] = op;
  }
  const unregister = id => { if (mine.delete(id)) delete OPS[id]; };

  const get = id => typeof id === "string" && Object.hasOwn(OPS, id) ? OPS[id] : null;
  const langOf = (op, ctx) => typeof op.lang === "function" ? op.lang(ctx) : op.lang;
  const isLive = (op, out) => typeof op.live === "function" ? !!op.live(out) : !!op.live;
  // Normalises any run() result to { text, fixes, notes } (+ view / error of a preview).
  async function exec(op, text, ctx) {
    const r = await op.run(text, ctx);
    return typeof r === "string" ? { text: r, fixes: [], notes: [] } : { fixes: [], notes: [], ...r };
  }

  return { get, get ids() { return Object.keys(OPS); }, register, unregister, parseJson, langOf, isLive, exec, baseName };
})();
