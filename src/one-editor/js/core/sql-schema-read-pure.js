// DDL script or INFORMATION_SCHEMA.COLUMNS table → one schema model for SchemaDiff. scan() finds the dialect and refuses text that does not close; model() reads the names the way that dialect does.
const SchemaRead = (() => {
  const fail = (code, at, detail = "") => Object.assign(new Error(code), { code, at, detail });
  const plain = s => /^(?:dbo|public)?$/i.test(s || "") ? "" : s;

  const MS = /^(?:GO|IDENTITY|NVARCHAR|NCHAR|DATETIME2?|DATETIMEOFFSET|SMALLDATETIME|UNIQUEIDENTIFIER|DBO|CLUSTERED|NONCLUSTERED|GETDATE|SYSDATETIME|NEWID|SP_ADDEXTENDEDPROPERTY|ROWVERSION|TINYINT|MONEY)$/;
  const PG = /^(?:SERIAL|BIGSERIAL|SMALLSERIAL|TIMESTAMPTZ|JSONB|BYTEA|BOOLEAN|UUID|NEXTVAL|NOW|PUBLIC|ONLY|INT[248]|GENERATED|VARYING|PG_CATALOG|BTREE|ILIKE)$/;
  function dialectOf(k, src) {
    let ms = 0, pg = 0, my = 0;
    for (const t of k) {
      if (t.t === "go" || (t.t === "q" && src[t.a] === "[") || MS.test(t.u)) ms++;
      else if (t.v === "::" || PG.test(t.u) || (t.t === "q" && src[t.a] === '"')) pg++;
      else if ((t.t === "q" && src[t.a] === "`") || /^(?:AUTO_INCREMENT|ENGINE)$/.test(t.u)) my++;
    }
    return my > ms && my > pg ? "mysql" : ms > pg ? "tsql" : pg > ms ? "pg" : "";
  }

  const HEADS = { schema: "table_schema", table: "table_name", name: "column_name", def: "column_default", nullable: "is_nullable", type: "data_type", len: "character_maximum_length", prec: "numeric_precision", scale: "numeric_scale", date: "datetime_precision", identity: "is_identity", udt: "udt_name", computed: "is_computed", formula: "computed_definition", order: "ordinal_position" };
  function scanCsv(text, lang) {
    const t = SqlTabsPure.readTable(text, lang, true), at = {};
    for (const [k, h] of Object.entries(HEADS)) at[k] = t.cols.findIndex(c => c.toLowerCase() === h);
    const lost = ["table", "name", "type", "nullable"].filter(k => at[k] < 0).map(k => HEADS[k].toUpperCase());
    if (lost.length) throw fail("nocols", 0, lost.join(", "));
    if (t.open) throw Object.assign(fail("open", 0), { line: t.open });
    const get = (r, k) => { const v = at[k] < 0 ? null : r[at[k]]; return v === null || v === undefined || /^NULL$/i.test(v) ? "" : String(v); };
    const types = t.rows.map(r => get(r, "type").toLowerCase()), ms = types.some(x => /^(?:n?varchar|nchar|datetime2?|bit|uniqueidentifier|tinyint|money)$/.test(x)), pg = types.some(x => /^(?:character|timestamp with|boolean|array|user-defined|jsonb|uuid)/.test(x)) || at.udt >= 0;
    if (!t.rows.length) throw fail("empty", 0);
    return { source: "csv", dialect: ms === pg ? "" : ms ? "tsql" : "pg", rows: t.rows.map(r => Object.fromEntries(Object.keys(HEADS).map(k => [k, get(r, k)]))), extra: t.extra || 0 };
  }

  // A CREATE TABLE whose bracket never closes swallows the tables after it.
  function brackets(k) {
    for (let i = 1; i < k.length; i++) {
      if (k[i].u !== "TABLE" || k[i - 1].u === "ALTER" || !/^(?:CREATE|TEMP|TEMPORARY|UNLOGGED|GLOBAL|LOCAL)$/.test(k[i - 1].u)) continue;
      let o = i + 1;
      while (o < k.length && o < i + 12 && k[o].v !== "(" && k[o].v !== ";") o++;
      if (k[o]?.v !== "(") continue;
      const e = SqlTokens.close(k, o), last = k[e - 1];
      if (last?.v !== ")" || last.d !== k[o].d || e - 1 === o || k.slice(o, e).some((t, j, l) => t.t === "go" || (t.u === "CREATE" && l[j + 1]?.u === "TABLE"))) throw fail("paren", k[i - 1].a, k.slice(i + 1, o).filter(t => !/^(?:IF|NOT|EXISTS)$/.test(t.u)).map(t => t.v).join(""));
    }
  }
  function scan(text, lang = "") {
    const head = text.slice(0, 4000).split(/\r?\n/, 1)[0];
    if (/^(?:CSV|TSV)$/.test(lang) || (/\btable_name\b/i.test(head) && /\bcolumn_name\b/i.test(head) && !/\bselect\b/i.test(head))) return scanCsv(text, lang === "CSV" || lang === "TSV" ? lang : /\t/.test(head) ? "TSV" : "CSV");
    const k = SqlTokens.tokenize(text);
    if (k.open >= 0) throw fail("open", k.open);
    brackets(k);
    // Statements the DDL reader passes over without a word, though they would change the model.
    const lost = [];
    for (const s of SqlTokens.statements(k)) {
      const what = k[s.main + 1]?.u;
      if ((s.verb === "DROP" && /^(?:INDEX|TYPE|SCHEMA)$/.test(what)) || (s.verb === "ALTER" && /^(?:INDEX|TYPE)$/.test(what))) lost.push(text.slice(k[s.main].a, k[Math.min(s.b, s.main + 6) - 1].b).replace(/\s+/g, " "));
      if (s.verb === "EXEC" && /sp_rename/i.test(text.slice(k[s.main].a, k[s.main].a + 60))) lost.push("sp_rename");
    }
    return { source: "ddl", dialect: dialectOf(k, text), text, lost };
  }

  function csvType(r, dialect) {
    const t = r.type.toLowerCase();
    if (t === "array") return r.udt.replace(/^_/, "") + "[]";
    if (t === "user-defined") return r.udt || t;
    if (/char|binary/.test(t) && r.len) return `${r.type}(${+r.len < 0 ? "max" : r.len})`;
    if (/^(?:numeric|decimal)$/.test(t) && r.prec) return `${r.type}(${r.prec},${r.scale || 0})`;
    if (dialect !== "pg" && /^(?:datetime2|datetimeoffset|time)$/.test(t) && r.date) return `${r.type}(${r.date})`;
    if (dialect === "pg" && /^time/.test(t) && r.date && r.date !== "6") return r.type.replace(/^(\w+)/, `$1(${r.date})`);
    return r.type;
  }
  function fromCsv(s, dialect) {
    const by = new Map();
    s.rows.map((r, i) => ({ ...r, row: i + 2 })).sort((a, b) => (+a.order || 0) - (+b.order || 0)).forEach(r => {
      const id = plain(r.schema).toLowerCase() + "\n" + r.table;
      if (!by.has(id)) by.set(id, { name: r.table, schema: r.schema, exact: true, line: r.row, cols: [], pk: null, uniques: [], indexes: [] });
      const c = { name: r.name, exact: true, line: r.row, type: csvType(r, dialect), notNull: /^(?:no|0|false)$/i.test(r.nullable), auto: /^(?:yes|1|true)$/i.test(r.identity) };
      if (r.def) { const d = SqlDdlScript.parse(`CREATE TABLE t (c int DEFAULT ${r.def})`).tables[0]?.cols[0]; if (d?.auto) { c.auto = true; c.seq = d.seq; } else if (d?.def) c.def = d.def; }
      if (/^(?:yes|1|true)$/i.test(r.computed)) { c.calc = true; c.expr = r.formula; delete c.def; if (dialect !== "pg") c.type = "computed"; }
      by.get(id).cols.push(c);
    });
    return { tables: [...by.values()], fks: [], enums: [], skipped: s.extra ? [`CSV ×${s.extra}`] : [] };
  }

  function model(s, dialect, cross = false) {
    const raw = s.source === "raw" ? s.raw : s.source === "csv" ? fromCsv(s, dialect) : SqlDdlScript.parse(s.text), pg = dialect === "pg";
    if (!raw.tables.length) throw fail("empty", 0);
    // PostgreSQL folds a name without quotes to lower case; SQL Server keeps it and ignores case.
    const own = (name, exact) => pg && !exact ? name.toLowerCase() : name, X = t => SchemaNorm.expr(t, dialect, cross);
    // A sequence of its own column is an identity; a shared one is a default like any other.
    const shared = c => c.seq && !new RegExp(`_${c.name.replace(/[^\w]/g, "\\$&")}_seq\\d*\\b`, "i").test(c.seq) ? { ...c, auto: false, def: { kind: "expr", v: c.seq } } : c;
    const quoted = c => pg && c.typeExact && /[^a-z\d_$]/.test(/^[^([]*/.exec(c.type)[0]) ? c.type.replace(/^[^([]+/, x => '"' + x.replace(/"/g, '""') + '"') : c.type;
    const mode = (x, on) => cross || (x?.clustered ?? !on) !== on ? "" : on ? "CLUSTERED" : "NONCLUSTERED";
    const tables = raw.tables.map(t => {
      const named = new Map(t.cols.map(c => [c.name, own(c.name, c.exact)])), n = c => named.get(c) ?? c, N = SchemaNorm;
      const cols = t.cols.map(shared).map(c => { const norm = N.type(c.calc && !pg ? "computed" : c.type, dialect, { schema: c.typeSchema, cross }); return { name: n(c.name), type: (c.typeSchema && plain(c.typeSchema) ? c.typeSchema + "." : "") + quoted(c), norm, seed: c.seed || "", always: !!c.always, collate: c.collate || "", notNull: !!c.notNull, auto: !!c.auto, calc: !!c.calc, expr: c.expr || "", exprKey: c.calc ? X(c.expr) : "", def: c.def || null, defKey: c.auto || c.calc ? "" : N.def(c.def, norm, dialect, cross), at: c.at ?? null, line: c.line ?? null }; });
      const list = x => x.cols.map((c, i) => (typeof c === "string" ? { name: n(c) } : { expr: c.expr, key: X(c.expr) })).map((c, i) => ({ ...c, ...(x.desc?.[i] && { desc: true }), ...(x.ops?.[i] && !cross && { ops: x.ops[i] }), ...(x.nulls?.[i] && !cross && { nulls: x.nulls[i] }) }));
      const indexes = [...t.uniques.map(u => ({ kind: "unique", name: u.name, cols: list(u), unique: true, mode: mode(u, true) })), ...t.indexes.map(x => ({ kind: "index", name: x.name || "", cols: list(x), unique: x.unique || !!x.partialUnique, mode: mode(x, true), using: cross ? "" : x.using || "", where: x.where || "", whereKey: x.where ? X(x.where) : "", include: (x.include || []).map(c => typeof c === "string" ? n(c) : c.expr) }))];
      return { name: own(t.name, t.exact), schema: t.schema || "", at: t.at ?? null, line: t.line ?? null, cols, pk: t.pk && { name: t.pk.name, cols: t.pk.cols.map(n), mode: mode(t.pk, false) }, indexes, fks: [], raw: t };
    });
    const at = (schema, name) => tables.find(t => t.raw.name === name && plain(t.schema).toLowerCase() === plain(schema).toLowerCase());
    const act = a => !a || a === "no action" ? "" : a;
    for (const f of raw.fks) {
      const from = at(f.fromSchema, f.fromTable), to = at(f.toSchema, f.toTable), n = (t, c) => { const i = t ? t.raw.cols.findIndex(x => x.name === c) : -1; return i < 0 ? own(c, false) : t.cols[i].name; };
      from?.fks.push({ name: f.name, cols: f.fromCols.map(c => n(from, c)), toSchema: f.toSchema, toTable: to ? to.name : own(f.toTable, false), toCols: f.toCols.map(c => n(to, c)), onDelete: act(f.onDelete), onUpdate: act(f.onUpdate), defer: f.defer || "" });
    }
    tables.forEach(t => delete t.raw);
    return { source: s.source, dialect, tables, enums: raw.enums.map(e => ({ name: own(e.name, e.exact), schema: e.schema, values: e.values })), skipped: [...raw.skipped.filter(x => !/^INDEX .* WHERE …/.test(x)), ...(s.lost || [])] };
  }

  // Read-only queries for the second way in, one per database.
  const QUERY = {
    tsql: `SELECT c.TABLE_SCHEMA, c.TABLE_NAME, c.COLUMN_NAME, c.ORDINAL_POSITION, c.COLUMN_DEFAULT, c.IS_NULLABLE, c.DATA_TYPE,
       c.CHARACTER_MAXIMUM_LENGTH, c.NUMERIC_PRECISION, c.NUMERIC_SCALE, c.DATETIME_PRECISION,
       COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, 'IsIdentity') AS IS_IDENTITY,
       COLUMNPROPERTY(OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)), c.COLUMN_NAME, 'IsComputed') AS IS_COMPUTED,
       (SELECT cc.definition FROM sys.computed_columns cc WHERE cc.object_id = OBJECT_ID(QUOTENAME(c.TABLE_SCHEMA) + '.' + QUOTENAME(c.TABLE_NAME)) AND cc.name = c.COLUMN_NAME) AS COMPUTED_DEFINITION
FROM INFORMATION_SCHEMA.COLUMNS c
JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION;
`,
    pg: `SELECT c.table_schema, c.table_name, c.column_name, c.ordinal_position, c.column_default, c.is_nullable, c.data_type,
       c.character_maximum_length, c.numeric_precision, c.numeric_scale, c.datetime_precision, c.udt_name, c.is_identity,
       CASE WHEN c.is_generated = 'ALWAYS' THEN 'YES' ELSE 'NO' END AS is_computed, c.generation_expression AS computed_definition
FROM information_schema.columns c
JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY c.table_schema, c.table_name, c.ordinal_position;
`,
  };
  return { scan, model, plain, QUERY };
})();
if (typeof module !== "undefined") module.exports = { SchemaRead };
