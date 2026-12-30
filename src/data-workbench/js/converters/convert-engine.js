// Convert pipeline: parse input (tolerant where possible) → value model → writer. Returns text + fixes (with lines) + notes + table columns.
const Convert = (() => {
  const EXT = { json: "json", js: "js", yaml: "yaml", xml: "xml", csv: "csv", tsv: "tsv", sql: "sql", sqlddl: "sql", sqlupd: "sql", markdown: "md", html: "html",
    toml: "toml", env: "env", jsonl: "jsonl", query: "txt", jsonschema: "schema.json", go: "go", ts: "ts", cs: "cs", java: "java", cpp: "hpp" };
  const TYPE_LANGS = ["go", "ts", "cs", "java", "cpp"];
  const TABULAR = ["csv", "tsv", "sql", "sqlddl", "sqlupd", "markdown", "html"];
  const LOG_MAX_ITEMS = 100000;
  const DEFAULTS = { delimiter: "auto", header: true, infer: true, numStyle: "json", flatten: true, indent: "  ", root: "root", item: "item", attrPrefix: "@",
    table: "my_table", sqlDialect: "postgresql", sqlKey: "", typeName: "Root", pickCols: null, explode: "", explodeIndex: false };

  // js-yaml reads numbers through Number(); these types keep the digits as written. seen.zeros = 0-leading codes kept as text.
  function yamlSchema(seen) {
    const { int, float } = jsyaml.types;
    const keep = (type, construct) => new jsyaml.Type(type.tag, { kind: "scalar", resolve: type.resolve, construct });
    return jsyaml.CORE_SCHEMA.extend({ implicit: [
      keep(int, d => {
        const s = d.replace(/_/g, "").replace(/^\+/, "");
        const base = s.match(/^(-?)(0[xob][0-9a-f]+)$/i);
        if (base) return new Val.Num((base[1] + BigInt(base[2])).replace(/^-0$/, "0"));
        if (/^-?0\d/.test(s)) { seen.zeros++; return s; }
        return new Val.Num(s);
      }),
      keep(float, d => {
        const s = d.replace(/_/g, "").replace(/^\+/, "").replace(/^(-?)\./, "$10.").replace(/\.(?=$|e)/i, "");
        if (/^-?0\d/.test(s)) { seen.zeros++; return s; }
        return Val.isNum(Val.infer(s)) ? new Val.Num(s) : null;
      }),
    ] });
  }

  function read(text, from, o, notes) {
    if (from === "json") { const r = JsonTool.parse(text); return { value: Val.fromAst(r.ast, notes), fixes: r.fixes }; }
    if (from === "xml") { const r = XmlMap.fromXml(text, o); notes.push(...r.notes); return r; }
    if (from === "toml") { const r = ExtraFormats.tomlParse(text); notes.push(...r.notes); return r; }
    if (from === "env") { const r = ExtraFormats.envParse(text, o.infer); notes.push(...r.notes); return r; }
    if (from === "jsonl") { const r = ExtraFormats.jsonlParse(text); notes.push(...r.notes); return r; }
    if (from === "query") { const r = ExtraFormats.queryParse(text, o.infer); notes.push(...r.notes); return r; }
    if (from === "sql" && typeof SqlInsertReader !== "undefined") { const r = SqlInsertReader.parse(text, { dialect: o.sqlDialect }); notes.push(...r.notes); return r; }
    if (from === "markdown" && typeof MarkdownTableReader !== "undefined") { const r = MarkdownTableReader.parse(text, { infer: o.infer, numStyle: o.numStyle }); notes.push(...r.notes); return r; }
    if (from === "yaml") {
      let docs;
      const seen = { zeros: 0 };
      try { docs = jsyaml.loadAll(TextUtil.stripBom(text), null, { schema: yamlSchema(seen) }); }
      catch (e) { const err = new Error(e.reason || e.message); err.line = e.mark ? e.mark.line + 1 : 0; err.col = e.mark ? e.mark.column + 1 : 0; throw err; }
      if (seen.zeros) notes.push(T("{n} giá trị YAML có số 0 ở đầu → giữ là chuỗi để không mất số 0", { n: seen.zeros }));
      if (docs.length > 1) notes.push(T("Có {n} tài liệu YAML (ngăn bởi ---) → gộp thành một mảng", { n: docs.length }));
      return { value: docs.length === 1 ? Val.fromPlain(docs[0]) : docs.map(Val.fromPlain), fixes: [] };
    }
    const p = CsvTool.parse(text, from === "tsv" ? "\t" : o.delimiter === "auto" ? "" : o.delimiter);
    if (from === "csv" && o.delimiter === "auto") notes.push(T("Dấu phân cách tự nhận diện: {d}", { d: T(p.delimiterName) }));
    const t = TableShape.fromTable(p.rows, { header: o.header, infer: o.infer, unflatten: o.flatten, numStyle: o.numStyle });
    notes.push(...t.notes);
    return { value: t.value, fixes: p.fixes };
  }

  function filterCols(t, pickCols) {
    if (!Array.isArray(pickCols) || !pickCols.length || !t.header) return t;
    const idx = t.header.map((h, i) => pickCols.includes(h) ? i : -1).filter(i => i >= 0);
    if (!idx.length) return t;
    return { header: idx.map(i => t.header[i]), rows: t.rows.map(r => idx.map(i => r[i])), notes: t.notes };
  }

  function write(value, to, o, notes) {
    if (to === "json") return { out: Writers.json(value, o.indent) };
    if (to === "js") return { out: Writers.js(value, o.indent) };
    if (to === "yaml") return { out: Writers.yaml(value, o.indent, notes) };
    if (to === "toml") return { out: ExtraFormats.tomlStringify(value, notes) };
    if (to === "env") return { out: ExtraFormats.envStringify(value, notes) };
    if (to === "jsonl") return { out: ExtraFormats.jsonlStringify(value, notes) };
    if (to === "query") return { out: ExtraFormats.queryStringify(value, notes) };
    if (to === "xml") { const r = XmlMap.toXml(value, { ...o, indent: o.indent || "  " }); notes.push(...r.notes); return { out: r.text }; }
    if (to === "jsonschema") return { out: JsonSchemaGen.generate(Writers.json(value, ""), o.typeName === "Root" ? "" : o.typeName).text.trimEnd() };
    if (TYPE_LANGS.includes(to)) return { out: TypeGen.generate(Val.toAst(value), to, o.typeName || "Root").trimEnd() };
    const rawT = TableShape.toTable(value, { flatten: o.flatten, explode: o.explode, explodeIndex: o.explodeIndex });
    notes.push(...rawT.notes);
    const cols = rawT.header ? rawT.header.slice() : null;
    const t = filterCols(rawT, o.pickCols);
    const meta = { cols, arrayPaths: rawT.arrayPaths || [], exploded: !!rawT.exploded };
    if (to === "csv") return { out: Writers.csv(t, o.delimiter === "auto" ? "," : o.delimiter), ...meta };
    if (to === "tsv") return { out: Writers.csv(t, "\t"), ...meta };
    if (to === "markdown") return { out: Writers.markdown(t), ...meta };
    if (to === "html") return { out: Writers.html(t, o.indent), ...meta };
    if (to === "sqlddl") return { out: SqlExtra.ddl(t, o.table || "my_table", o.sqlDialect), ...meta };
    if (to === "sqlupd") return { out: SqlExtra.update(t, o.table || "my_table", o.sqlDialect, o.sqlKey), ...meta };
    return { out: Writers.sql(t, o.table || "my_table", o.sqlDialect), ...meta };
  }

  // A text opening with a plain word may be a table / config whose cells hold JSON: only free text around payloads is a log.
  function isLog(text, kind) {
    if (LogPayload.opensLikeLog(text)) return true;
    if (kind === "yaml") return /^\s*(?:INFO|WARN|WARNING|ERROR|DEBUG|TRACE|FATAL)\s*:/i.test(text);
    if (kind !== "csv") return false;
    const { rows } = CsvTool.parse(text.length > 20000 ? text.slice(0, text.lastIndexOf("\n", 20000) + 1 || 20000) : text), width = rows[0]?.length || 0;
    return !(rows.length > 1 && width > 1 && !/[{<]/.test(rows[0].join("")) && rows.every(r => r.length >= width));
  }

  // "Request: {json}" lines look like YAML: when that fails and payloads make up most of the lines, it was a log.
  function logInstead(text, kind) {
    if (kind !== "yaml" && kind !== "toml") return null;
    const lh = LogPayload.extract(text, { limit: LOG_MAX_ITEMS });
    if (!lh || lh.broken) return null;
    const s = TextUtil.stripBom(text);
    let rest = "", at = 0;
    for (const it of lh.items) { rest += s.slice(at, it.start) + "·"; at = it.end; }
    const lines = (rest + s.slice(at)).split(/\r?\n/).filter(l => l.trim());
    return lh.items.length * 2 >= lines.length && !lines.some(l => /^(?:[ \t]|- |---)/.test(l)) ? lh : null;
  }

  function run(text, from, to, opts = {}) {
    const o = { ...DEFAULTS, ...opts }, notes = [];
    let input = text, fromLog = false, kind = from === "auto" ? Detect.data(text, o.fileName || "") : from;
    const mayBeLog = from === "auto" && typeof LogPayload !== "undefined" && !/\.(?!(?:log|txt|out)$)\w+$/i.test(o.fileName || "");
    const useLog = lh => {
      input = lh.text; kind = lh.kind; fromLog = true;
      notes.push((lh.broken ? T("Log có payload JSON chưa trọn vẹn → đọc từ đây và tự sửa phần thiếu")
        : T("Log có {n} payload {k} → chỉ lấy payload, bỏ phần chữ xung quanh", { n: lh.count, k: lh.kind.toUpperCase() }))
        + (lh.other ? " · " + T("bỏ qua {n} payload khác loại", { n: lh.other }) : "")
        + (lh.truncated ? " · " + T("log quá nhiều payload — chỉ đọc {max} mục đầu", { max: LOG_MAX_ITEMS }) : ""));
    };
    if (mayBeLog) {
      const lh = /\.log$/i.test(o.fileName || "") || isLog(text, kind) ? LogPayload.extract(text, { limit: LOG_MAX_ITEMS }) : null;
      if (lh) useLog(lh);
    }
    let parsed;
    try { parsed = read(input, kind, o, notes); }
    catch (e) {
      const lh = mayBeLog && !fromLog ? logInstead(text, kind) : null;
      if (!lh) throw e;
      notes.push(T("Không đọc được theo {k} ({msg}) → coi là log", { k: kind.toUpperCase(), msg: e.message }));
      useLog(lh);
      parsed = read(input, kind, o, notes);
    }
    const { value, fixes } = parsed;
    const w = write(value, to, o, notes);
    return { out: w.out, cols: w.cols || null, arrayPaths: w.arrayPaths || [], exploded: !!w.exploded, from: kind, fromLog, fixes, notes };
  }

  return { run, EXT, TABULAR, TYPE_LANGS, FROM: ["json", "csv", "tsv", "xml", "yaml", "toml", "env", "jsonl", "query", "sql", "markdown"] };
})();
