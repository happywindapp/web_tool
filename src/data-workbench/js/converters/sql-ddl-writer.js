// SQL DDL (CREATE TABLE) & UPDATE statement writers with column type inference across PostgreSQL, MySQL, SQL Server and SQLite.
const SqlExtra = (() => {
  const SQL_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const INT = /^-?\d+$/, DEC = /^-?\d+\.\d+$/;
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TS = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;

  const DIALECT = {
    postgresql: { q: n => `"${n.replace(/"/g, '""')}"`, str: s => `'${s.replace(/'/g, "''")}'`, bool: b => b ? "TRUE" : "FALSE",
      t: { int: "BIGINT", dec: "NUMERIC(18,4)", bool: "BOOLEAN", date: "DATE", ts: "TIMESTAMPTZ", str: n => n <= 255 ? `VARCHAR(${n})` : "TEXT" } },
    mysql: { q: n => `\`${n.replace(/`/g, "``")}\``, str: s => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`, bool: b => b ? "TRUE" : "FALSE",
      t: { int: "BIGINT", dec: "DECIMAL(18,4)", bool: "BOOLEAN", date: "DATE", ts: "DATETIME", str: n => n <= 255 ? `VARCHAR(${n})` : "TEXT" } },
    sqlserver: { q: n => `[${n.replace(/]/g, "]]")}]`, str: s => `N'${s.replace(/'/g, "''")}'`, bool: b => b ? "1" : "0",
      t: { int: "BIGINT", dec: "DECIMAL(18,4)", bool: "BIT", date: "DATE", ts: "DATETIME2", str: n => n <= 255 ? `NVARCHAR(${n})` : "NVARCHAR(MAX)" } },
    sqlite: { q: n => `"${n.replace(/"/g, '""')}"`, str: s => `'${s.replace(/'/g, "''")}'`, bool: b => b ? "1" : "0",
      t: { int: "INTEGER", dec: "REAL", bool: "INTEGER", date: "TEXT", ts: "TEXT", str: () => "TEXT" } },
  };

  const headOf = t => t.header || Array.from({ length: t.rows.reduce((w, r) => Math.max(w, r.length), 0) }, (_, i) => `col${i + 1}`);
  const id = (n, d) => SQL_IDENT.test(n) ? n : d.q(n);
  const lit = (v, d) => v === null || v === undefined ? "NULL" : Val.isNum(v) ? v.raw : typeof v === "boolean" ? d.bool(v) : d.str(String(v));

  function inferCol(rows, c, d) {
    let hasNull = false, kind = "", maxLen = 16;
    for (const r of rows) {
      const v = r[c];
      if (v === null || v === undefined || v === "") { hasNull = true; continue; }
      let k;
      if (typeof v === "boolean") k = "bool";
      else if (Val.isNum(v)) k = INT.test(v.raw) ? "int" : "dec";
      else {
        const s = String(v);
        maxLen = Math.max(maxLen, s.length);
        k = DATE.test(s) ? "date" : TS.test(s) ? "ts" : "str";
      }
      if (!kind) kind = k;
      else if (kind !== k) kind = (kind === "int" && k === "dec") || (kind === "dec" && k === "int") ? "dec" : (kind === "date" && k === "ts") || (kind === "ts" && k === "date") ? "ts" : "str";
    }
    const len = maxLen <= 32 ? 50 : maxLen <= 100 ? 150 : maxLen <= 255 ? 255 : maxLen;
    const sqlType = !kind || kind === "str" ? d.t.str(len) : d.t[kind];
    return sqlType + (rows.length && !hasNull ? " NOT NULL" : "");
  }

  function ddl(t, table = "my_table", dialect = "postgresql") {
    const d = DIALECT[dialect] || DIALECT.postgresql;
    const head = headOf(t), tbl = table.split(".").map(p => id(p, d)).join(".");
    const cols = head.map((h, c) => `  ${id(h, d)} ${inferCol(t.rows, c, d)}`);
    return `CREATE TABLE ${tbl} (\n${cols.join(",\n")}\n);`;
  }

  function update(t, table = "my_table", dialect = "postgresql", keySpec = "") {
    const d = DIALECT[dialect] || DIALECT.postgresql;
    const head = headOf(t), tbl = table.split(".").map(p => id(p, d)).join(".");
    const wanted = String(keySpec || "").split(",").map(s => s.trim()).filter(Boolean);
    const keyIdx = (wanted.length ? wanted : [head.find(h => /^id$/i.test(h)) || head[0]]).map(k => head.findIndex(h => h.toLowerCase() === k.toLowerCase()));
    if (!head.length || keyIdx.some(i => i < 0)) throw new Error(T("Không tìm thấy cột khóa “{k}” để tạo SQL UPDATE.", { k: keySpec || "id" }));
    if (keyIdx.length >= head.length) throw new Error(T("Mọi cột đều là khóa — không còn cột để SET."));
    return t.rows.map(r => {
      const sets = head.map((h, c) => keyIdx.includes(c) ? "" : `${id(h, d)} = ${lit(r[c], d)}`).filter(Boolean).join(", ");
      const wh = keyIdx.map(c => `${id(head[c], d)}${r[c] == null ? " IS NULL" : " = " + lit(r[c], d)}`).join(" AND ");
      return `UPDATE ${tbl} SET ${sets} WHERE ${wh};`;
    }).join("\n");
  }

  return { ddl, update };
})();
