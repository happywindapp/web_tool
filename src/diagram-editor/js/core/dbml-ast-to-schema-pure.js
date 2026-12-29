// Adapter: @dbml/parse AST -> SqlDdlScript.parse shape ({ tables, fks, enums, skipped }) for SchemaRead / SchemaDiff.
const DbmlAstToSchema = (() => {
  const fkEnd = r => r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1;
  const normAction = v => { const s = String(v || "").trim().toLowerCase(); return !s || s === "no action" ? "" : s; };

  function convertDefault(d) {
    if (!d || d.value === undefined || d.value === null) return null;
    if (d.type === "string") return { kind: "string", v: String(d.value) };
    if (d.type === "number") return { kind: "number", v: String(d.value) };
    if (d.type === "boolean") return { kind: "word", v: String(d.value).toLowerCase() };
    return { kind: "expr", v: String(d.value) };
  }

  function noteOf(x) {
    const v = x?.note?.value ?? (typeof x?.note === "string" ? x.note : "");
    return String(v || "").trim();
  }

  function fromDbml(db) {
    const tables = [], fks = [], enums = [], skipped = [];
    const byKey = new Map();
    const keyOf = (s, n) => `${String(s || "").toLowerCase()}\0${String(n || "").toLowerCase()}`;

    for (const e of db.enums || []) {
      enums.push({
        name: e.name,
        schema: e.schemaName || "",
        values: (e.values || []).map(v => v.name),
      });
    }

    for (const t of db.tables || []) {
      const cols = (t.fields || []).map(f => {
        const def = convertDefault(f.dbdefault);
        const note = noteOf(f);
        const col = {
          name: f.name,
          type: f.type?.type_name || "text",
          ...(f.type?.schemaName ? { typeSchema: f.type.schemaName } : {}),
          notNull: !!(f.not_null || f.pk),
          pk: !!f.pk,
          uk: !!f.unique && !f.pk,
          fk: false,
          auto: !!f.increment,
          ...(def ? { def } : {}),
          ...(note ? { note } : {}),
        };
        return col;
      });
      const findCol = n => cols.find(c => c.name.toLowerCase() === String(n).toLowerCase());
      const pkCols = cols.filter(c => c.pk).map(c => c.name);
      let pk = pkCols.length ? { name: "", cols: pkCols } : null;
      const uks = [], uniques = [], indexes = [];
      for (const c of cols) if (c.uk) { uks.push([c.name]); uniques.push({ name: "", cols: [c.name] }); }

      for (const idx of t.indexes || []) {
        const idxCols = (idx.columns || []).map(c => c.type === "expression" ? { expr: c.value } : c.value);
        if (!idxCols.length) continue;
        if (idx.pk) {
          const names = idxCols.filter(x => typeof x === "string");
          pk = { name: idx.name || "", cols: names };
          names.forEach(n => { const c = findCol(n); if (c) c.pk = c.notNull = true; });
        } else {
          indexes.push({ name: idx.name || "", cols: idxCols, unique: !!idx.unique });
        }
      }

      const note = noteOf(t);
      const tbl = { name: t.name, schema: t.schemaName || "", exact: false, at: 0, cols, pk, uks, uniques, indexes, ...(note ? { note } : {}) };
      tables.push(tbl);
      byKey.set(keyOf(tbl.schema, tbl.name), tbl);
    }

    for (const r of db.refs || []) {
      const fi = fkEnd(r), a = r.endpoints[fi], b = r.endpoints[1 - fi];
      const fromT = byKey.get(keyOf(a.schemaName, a.tableName)) || byKey.get(keyOf("", a.tableName));
      const toT = byKey.get(keyOf(b.schemaName, b.tableName)) || byKey.get(keyOf("", b.tableName));
      if (fromT) for (const cn of a.fieldNames || []) { const c = fromT.cols.find(x => x.name.toLowerCase() === cn.toLowerCase()); if (c) c.fk = true; }
      fks.push({
        name: r.name || "",
        fromTable: fromT?.name || a.tableName,
        fromSchema: fromT?.schema ?? (a.schemaName || ""),
        fromCol: a.fieldNames?.[0] || "",
        fromCols: [...(a.fieldNames || [])],
        toTable: toT?.name || b.tableName,
        toSchema: toT?.schema ?? (b.schemaName || ""),
        toCol: b.fieldNames?.[0] || "",
        toCols: [...(b.fieldNames || [])],
        ...(toT ? {} : { outside: true }),
        ...(normAction(r.onDelete) ? { onDelete: normAction(r.onDelete) } : {}),
        ...(normAction(r.onUpdate) ? { onUpdate: normAction(r.onUpdate) } : {}),
      });
    }

    return { tables, fks, enums, skipped };
  }

  function detectDialect(sql) {
    if (/(?:^|\n)\s*GO\s*(?:\n|$)|\[[^\]]+\]|\b(?:NVARCHAR|IDENTITY|DATETIME2|UNIQUEIDENTIFIER|BIT|GETDATE)\b/i.test(sql)) return "tsql";
    if (/::|\b(?:SERIAL|BIGSERIAL|JSONB|TIMESTAMPTZ|BYTEA|BOOLEAN|UUID|NEXTVAL)\b/i.test(sql)) return "pg";
    return "pg";
  }

  function toModel(db, dialect = "pg", cross = false) {
    return SchemaRead.model({ source: "raw", raw: fromDbml(db) }, dialect, cross);
  }

  function sqlToModel(sql, dialect = "auto", cross = false) {
    const d = dialect === "auto" ? detectDialect(sql) : dialect;
    return SchemaRead.model({ source: "raw", raw: SqlDdlScript.parse(sql) }, d, cross);
  }

  return { fromDbml, toModel, sqlToModel, detectDialect };
})();
if (typeof module !== "undefined") module.exports = { DbmlAstToSchema };
