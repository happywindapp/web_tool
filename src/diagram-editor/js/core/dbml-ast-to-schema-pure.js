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

  const typeText = raw => String(raw || "text").replace(/^((?:big|small|medium)?int(?:eger)?)\s*\(\d+\)/i, "$1");

  // Many-to-many has no foreign key of its own: the same junction table as the SQL export (DbmlSql).
  function junction(r, tables, fks) {
    const [a, b] = r.endpoints, base = `${a.tableName}_${b.tableName}`, used = new Set(tables.map(t => t.name.toLowerCase()));
    let name = base; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base}_${i}`;
    const schema = a.schemaName || "", cols = [];
    [a, b].forEach((e, i) => {
      const t = tables.find(x => x.name === e.tableName && (x.schema || "public") === (e.schemaName || "public"));
      const own = e.fieldNames.map(n => `${e.tableName}_${n}${i && a.tableName === b.tableName ? "_2" : ""}`);
      e.fieldNames.forEach((n, k) => { const src = t?.cols.find(c => c.name === n); cols.push({ name: own[k], exact: true, type: (src?.type || "int").replace(/^(big|small)?serial\d?$/i, (m, size) => (size || "") + "int"), ...(src?.typeExact && { typeExact: true }), notNull: true, pk: true, uk: false, fk: true, auto: false }); });
      fks.push({ name: "", fromTable: name, fromSchema: schema, fromCol: own[0], fromCols: own, toTable: e.tableName, toSchema: e.schemaName || "", toCol: e.fieldNames[0], toCols: [...e.fieldNames], onDelete: normAction(r.onDelete), onUpdate: normAction(r.onUpdate) });
    });
    tables.push({ name, schema, exact: true, at: 0, cols, pk: { name: "", cols: cols.map(c => c.name) }, uks: [], uniques: [], indexes: [] });
  }

  function fromDbml(db, { junctions = false } = {}) {
    const tables = [], fks = [], enums = [], skipped = [];
    const byKey = new Map();
    const keyOf = (s, n) => `${String(s || "").toLowerCase()}\0${String(n || "").toLowerCase()}`;

    for (const e of db.enums || []) {
      enums.push({
        name: e.name,
        exact: true,
        schema: e.schemaName || "",
        values: (e.values || []).map(v => v.name),
      });
    }

    const enumNames = new Set(enums.map(e => e.name));
    for (const t of db.tables || []) {
      const cols = (t.fields || []).map(f => {
        const def = convertDefault(f.dbdefault);
        const note = noteOf(f);
        const col = {
          name: f.name,
          exact: true,
          type: typeText(f.type?.type_name),
          ...(enumNames.has(f.type?.type_name) ? { typeExact: true } : {}),
          ...(f.type?.schemaName ? { typeSchema: f.type.schemaName } : {}),
          notNull: !!(f.not_null || f.pk),
          pk: !!f.pk,
          uk: !!f.unique && !f.pk,
          fk: false,
          auto: !!f.increment || /^(?:big|small)?serial\d?$/i.test(f.type?.type_name || ""),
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
      const tbl = { name: t.name, schema: t.schemaName || "", exact: true, at: 0, cols, pk, uks, uniques, indexes, ...(note ? { note } : {}) };
      tables.push(tbl);
      byKey.set(keyOf(tbl.schema, tbl.name), tbl);
    }

    const many = [];
    for (const r of db.refs || []) {
      if (junctions && r.endpoints.every(e => e.relation === "*")) { many.push(r); continue; }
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

    many.forEach(r => junction(r, tables, fks));
    return { tables, fks, enums, skipped };
  }

  const lineAt = (text, at) => text.slice(0, at).split("\n").length;
  const readError = (e, text) => {
    if (!e?.code) return e;
    const msg = e.code === "paren" ? T("CREATE TABLE {name} thiếu dấu ngoặc đóng", { name: e.detail || "" }) : e.code === "open" ? T("chuỗi, tên hoặc chú thích mở ra mà chưa đóng")
      : e.code === "nocols" ? T("bảng dán vào thiếu cột {cols}", { cols: e.detail }) : T("không tìm thấy câu CREATE TABLE nào");
    return Object.assign(new Error(msg), { line: e.line || (e.code === "empty" ? 0 : lineAt(text, e.at || 0)) });
  };

  // SchemaRead.scan() does not know the \\' and # of MySQL; the offsets stay the same.
  const scannable = (sql, dialect) => dialect === "mysql" || /`|\bAUTO_INCREMENT\b|\bENGINE\s*=/i.test(sql) ? sql.replace(/\\[\\']/g, m => m === "\\'" ? "''" : "  ").replace(/^[ \t]*#.*$/gm, m => " ".repeat(m.length)) : sql;
  // IDENTITY of standard SQL and array brackets say PostgreSQL, not SQL Server.
  const dialectOf = sql => SchemaRead.scan(scannable(sql).replace(/\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/gi, m => "GENERATED".padEnd(m.length)).replace(/\[\s*\d*\s*\]/g, m => " ".repeat(m.length))).dialect || "pg";
  function detectDialect(sql) { try { return dialectOf(sql); } catch (e) { if (e.code) return "pg"; throw e; } }

  // The columns remember who wrote their types, so that a script for another database can translate them.
  function sign(model, from) {
    const enums = new Map(model.enums.map(e => [e.name.toLowerCase(), e.values]));
    for (const t of model.tables) for (const c of t.cols) { c.from = from; const v = enums.get(c.norm.base); if (v) c.enumValues = v; }
    return model;
  }

  // MySQL writes an enum on the column, so against MySQL enums compare by their values and not by name.
  function inlineEnums(model) {
    for (const t of model.tables) for (const c of t.cols) if (c.enumValues) c.norm = { ...c.norm, base: "enum", args: [], key: "enum:" + c.enumValues.join("\n") };
    model.enums = [];
    return model;
  }

  function toModel(db, dialect = "pg", cross = false, against = "") {
    const model = sign(SchemaRead.model({ source: "raw", raw: fromDbml(db, { junctions: true }) }, dialect, cross), "dbml");
    model.dialect = "dbml";
    if (/^(?:pg|tsql|mysql)$/.test(against)) AlterTypeMap.compareAs(model, against, cross);
    return against === "mysql" ? inlineEnums(model) : model;
  }

  function sqlToModel(sql, dialect = "auto", cross = false) {
    try {
      const d = dialect === "auto" ? dialectOf(sql) : dialect, scan = SchemaRead.scan(scannable(sql, d));
      if (scan.source === "csv") return sign(SchemaRead.model(scan, d === "mysql" ? "pg" : d, cross), d);
      const raw = SqlDdlScript.parse(sql);
      for (const t of raw.tables) for (const c of t.cols) c.type = typeText(c.type);
      // MySQL keeps the case of a name that has no quotes.
      if (d === "mysql") for (const x of [...raw.tables, ...raw.tables.flatMap(t => t.cols), ...raw.enums]) x.exact = true;
      raw.skipped.push(...(scan.lost || []));
      const model = sign(SchemaRead.model({ source: "raw", raw }, d === "mysql" ? "pg" : d, cross), d);
      model.dialect = d;
      if (d !== "mysql") return model;
      raw.tables.forEach((t, i) => t.cols.forEach((c, k) => { if (c.enum) model.tables[i].cols[k].enumValues = c.enum; }));
      return inlineEnums(AlterTypeMap.compareAs(model, d, cross));
    } catch (e) { throw readError(e, sql); }
  }

  return { fromDbml, toModel, sqlToModel, detectDialect };
})();
if (typeof module !== "undefined") module.exports = { DbmlAstToSchema };
