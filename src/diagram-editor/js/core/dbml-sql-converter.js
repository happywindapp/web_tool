// Pure DBML AST ↔ SQL DDL (PostgreSQL / MySQL / SQL Server) and DBML AST → Mermaid erDiagram.
const DbmlSql = (() => {
  const qId = (s, d) => d === "mysql" ? `\`${s}\`` : d === "mssql" ? `[${s}]` : `"${s}"`;
  const fullName = (t, d) => t.schemaName && t.schemaName !== "public" ? `${qId(t.schemaName, d)}.${qId(t.name, d)}` : qId(t.name, d);
  const fullRef = (ep, d) => ep.schemaName && ep.schemaName !== "public" ? `${qId(ep.schemaName, d)}.${qId(ep.tableName, d)}` : qId(ep.tableName, d);

  function mapType(raw, d, inc) {
    const t = String(raw || "varchar").trim(), lo = t.toLowerCase();
    if (inc) {
      if (d === "postgres") return /bigint/i.test(lo) ? "BIGSERIAL" : "SERIAL";
      if (d === "mssql") return (/bigint/i.test(lo) ? "BIGINT" : "INT") + " IDENTITY(1,1)";
      return (/bigint/i.test(lo) ? "BIGINT" : "INT") + " AUTO_INCREMENT";
    }
    if (d === "mssql") {
      if (lo === "boolean" || lo === "bool") return "BIT";
      if (lo === "text") return "NVARCHAR(MAX)";
      if (/^varchar(\(\d+\))?$/i.test(lo)) return t.replace(/^varchar/i, "NVARCHAR");
      if (lo === "timestamp" || lo === "timestamptz") return "DATETIME2";
      if (lo === "uuid") return "UNIQUEIDENTIFIER";
      if (lo === "json" || lo === "jsonb") return "NVARCHAR(MAX)";
    } else if (d === "mysql") {
      if (lo === "timestamptz") return "TIMESTAMP";
      if (lo === "uuid") return "CHAR(36)";
      if (lo === "jsonb") return "JSON";
    } else if (d === "postgres") {
      if (lo === "datetime") return "TIMESTAMP";
    }
    return t;
  }

  function defVal(v) {
    if (!v) return "";
    if (v.type === "string") return `'${String(v.value).replace(/'/g, "''")}'`;
    if (v.type === "expression") return `(${v.value})`;
    return String(v.value);
  }

  function toSql(db, dialect = "postgres") {
    const d = ["postgres", "mysql", "mssql"].includes(dialect) ? dialect : "postgres";
    const out = [], enums = new Map();
    for (const e of db.enums || []) {
      enums.set(e.name, e.values.map(v => v.name));
      if (d === "postgres") out.push(`CREATE TYPE ${qId(e.name, d)} AS ENUM (${e.values.map(v => `'${v.name.replace(/'/g, "''")}'`).join(", ")});`);
    }
    if (out.length) out.push("");

    for (const t of db.tables || []) {
      const pks = t.fields.filter(f => f.pk).map(f => f.name), multiPk = pks.length > 1;
      const lines = t.fields.map(f => {
        const tn = f.type?.type_name || "varchar", ev = enums.get(tn);
        let typeSql = ev ? (d === "mysql" ? `ENUM(${ev.map(v => `'${v.replace(/'/g, "''")}'`).join(", ")})` : d === "mssql" ? "NVARCHAR(64)" : qId(tn, d))
          : mapType(tn, d, f.increment);
        const parts = [`  ${qId(f.name, d)} ${typeSql}`];
        if (f.pk && !multiPk) parts.push("PRIMARY KEY");
        if (f.not_null && !f.pk) parts.push("NOT NULL");
        if (f.unique && !f.pk) parts.push("UNIQUE");
        if (f.dbdefault) parts.push(`DEFAULT ${defVal(f.dbdefault)}`);
        if (ev && d === "mssql") parts.push(`CHECK (${qId(f.name, d)} IN (${ev.map(v => `'${v.replace(/'/g, "''")}'`).join(", ")}))`);
        return parts.join(" ");
      });
      if (multiPk) lines.push(`  PRIMARY KEY (${pks.map(c => qId(c, d)).join(", ")})`);
      out.push(`CREATE TABLE ${fullName(t, d)} (\n${lines.join(",\n")}\n);`);
      for (const idx of t.indexes || []) {
        const cols = (idx.columns || []).map(c => c.type === "expression" ? `(${c.value})` : qId(c.value, d)).join(", ");
        if (!cols || idx.pk) continue;
        const name = idx.name || `idx_${t.name}_${(idx.columns || []).map(c => c.value).join("_").replace(/\W+/g, "")}`;
        out.push(`CREATE ${idx.unique ? "UNIQUE " : ""}INDEX ${qId(name, d)} ON ${fullName(t, d)} (${cols});`);
      }
      out.push("");
    }

    for (const r of db.refs || []) {
      const fromIdx = r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1;
      const a = r.endpoints[fromIdx], b = r.endpoints[1 - fromIdx];
      const onDel = r.onDelete ? ` ON DELETE ${r.onDelete.toUpperCase()}` : "";
      const onUpd = r.onUpdate ? ` ON UPDATE ${r.onUpdate.toUpperCase()}` : "";
      const fkName = `fk_${a.tableName}_${a.fieldNames.join("_")}`;
      out.push(`ALTER TABLE ${fullRef(a, d)} ADD CONSTRAINT ${qId(fkName, d)} FOREIGN KEY (${a.fieldNames.map(c => qId(c, d)).join(", ")}) REFERENCES ${fullRef(b, d)} (${b.fieldNames.map(c => qId(c, d)).join(", ")})${onDel}${onUpd};`);
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  function toMermaidEr(db) {
    const safe = s => String(s || "").replace(/[^A-Za-z0-9_]/g, "_");
    const fks = new Map();
    for (const r of db.refs || []) {
      const fi = r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1, ep = r.endpoints[fi];
      const k = ep.tableName; if (!fks.has(k)) fks.set(k, new Set());
      ep.fieldNames.forEach(c => fks.get(k).add(c));
    }
    const out = ["erDiagram"];
    for (const t of db.tables || []) {
      const tf = fks.get(t.name) || new Set();
      out.push(`    ${safe(t.name)} {`);
      for (const f of t.fields || []) {
        const typ = String(f.type?.type_name || "string").replace(/\s+/g, "_").replace(/[()]/g, "");
        const keys = [f.pk && "PK", tf.has(f.name) && "FK", f.unique && !f.pk && "UK"].filter(Boolean).join(",");
        const note = f.note?.value ? ` "${String(f.note.value).replace(/"/g, "'")}"` : "";
        out.push(`        ${typ} ${safe(f.name)}${keys ? " " + keys : ""}${note}`);
      }
      out.push("    }");
    }
    const card = (rel, left) => rel === "*" ? (left ? "}o" : "o{") : (left ? "||" : "||");
    for (const r of db.refs || []) {
      const a = r.endpoints[0], b = r.endpoints[1];
      const label = `${a.fieldNames[0] || "id"} -> ${b.fieldNames[0] || "id"}`;
      out.push(`    ${safe(a.tableName)} ${card(a.relation, true)}--${card(b.relation, false)} ${safe(b.tableName)} : "${label}"`);
    }
    return out.join("\n") + "\n";
  }

  const unq = s => s.trim().replace(/^[`"\[]|[`"\]]$/g, "").replace(/^.*\./, "").replace(/^[`"\[]|[`"\]]$/g, "");
  function splitTop(body) {
    const out = []; let cur = "", depth = 0, q = "";
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (q) { cur += c; if (c === q && body[i - 1] !== "\\") q = ""; continue; }
      if (c === "'" || c === '"' || c === "`") { q = c; cur += c; }
      else if (c === "(") { depth++; cur += c; }
      else if (c === ")") { depth = Math.max(0, depth - 1); cur += c; }
      else if (c === "," && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function fromSql(sql) {
    const clean = String(sql || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");
    const tables = [], refs = [], idx = new Map();
    const ctRe = /CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"[\w.\]]+)\s*\(/gi;
    let m;
    while ((m = ctRe.exec(clean))) {
      const tName = unq(m[1]);
      let pos = ctRe.lastIndex, depth = 1, q = "";
      while (pos < clean.length && depth > 0) {
        const c = clean[pos++];
        if (q) { if (c === q && clean[pos - 2] !== "\\") q = ""; continue; }
        if (c === "'" || c === '"' || c === "`") q = c;
        else if (c === "(") depth++;
        else if (c === ")") depth--;
      }
      const body = clean.slice(ctRe.lastIndex, pos - 1);
      const cols = [], pkCols = new Set();
      for (const item of splitTop(body)) {
        const pkM = /^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i.exec(item);
        if (pkM) { pkM[1].split(",").forEach(c => pkCols.add(unq(c))); continue; }
        const fkM = /^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([`"[\w.\]]+)\s*\(([^)]+)\)/i.exec(item);
        if (fkM) {
          const fc = fkM[1].split(",").map(unq), tc = fkM[3].split(",").map(unq), rt = unq(fkM[2]);
          fc.forEach((c, i) => refs.push(`Ref: ${tName}.${c} > ${rt}.${tc[i] || tc[0]}`));
          continue;
        }
        if (/^(?:CONSTRAINT|UNIQUE|CHECK|INDEX|KEY|FULLTEXT|SPATIAL)\b/i.test(item)) continue;
        const colM = /^([`"[\w\]]+)\s+([A-Za-z_]\w*(?:\s*\([^)]*\))?)(.*)$/is.exec(item);
        if (!colM) continue;
        const name = unq(colM[1]), type = colM[2].replace(/\s+/g, ""), rest = colM[3] || "";
        const attrs = [];
        if (/\bPRIMARY\s+KEY\b/i.test(rest)) attrs.push("pk");
        if (/\b(?:AUTO_INCREMENT|IDENTITY|SERIAL|BIGSERIAL)\b/i.test(rest) || /^(?:BIG)?SERIAL$/i.test(type)) attrs.push("increment");
        if (/\bNOT\s+NULL\b/i.test(rest) && !attrs.includes("pk")) attrs.push("not null");
        if (/\bUNIQUE\b/i.test(rest) && !attrs.includes("pk")) attrs.push("unique");
        const defM = /\bDEFAULT\s+('(?:''|[^'])*'|\([^)]+\)|[^\s,]+)/i.exec(rest);
        if (defM) attrs.push(`default: ${/^'/.test(defM[1]) ? defM[1] : /^\(/.test(defM[1]) ? "`" + defM[1].slice(1, -1) + "`" : defM[1]}`);
        const refM = /\bREFERENCES\s+([`"[\w.\]]+)\s*\(([^)]+)\)/i.exec(rest);
        if (refM) refs.push(`Ref: ${tName}.${name} > ${unq(refM[1])}.${unq(refM[2])}`);
        cols.push({ name, type: /^(?:BIG)?SERIAL$/i.test(type) ? (/^BIG/i.test(type) ? "bigint" : "int") : type.toLowerCase(), attrs });
      }
      for (const col of cols) if (pkCols.has(col.name) && !col.attrs.includes("pk")) col.attrs.unshift("pk");
      if (cols.length) { tables.push({ name: tName, cols }); idx.set(tName, true); }
      ctRe.lastIndex = pos;
    }
    const altRe = /ALTER\s+TABLE\s+([`"[\w.\]]+)\s+ADD\s+(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([`"[\w.\]]+)\s*\(([^)]+)\)/gi;
    while ((m = altRe.exec(clean))) {
      const at = unq(m[1]), fc = m[2].split(",").map(unq), rt = unq(m[3]), tc = m[4].split(",").map(unq);
      fc.forEach((c, i) => refs.push(`Ref: ${at}.${c} > ${rt}.${tc[i] || tc[0]}`));
    }
    if (!tables.length) throw new Error(T("Không tìm thấy câu lệnh CREATE TABLE hợp lệ trong SQL."));
    const out = tables.map(t => `Table ${t.name} {\n` + t.cols.map(c => `  ${c.name} ${c.type}${c.attrs.length ? ` [${c.attrs.join(", ")}]` : ""}`).join("\n") + "\n}");
    const uniqRefs = [...new Set(refs)];
    if (uniqRefs.length) out.push(uniqRefs.join("\n"));
    return out.join("\n\n") + "\n";
  }

  return { toSql, fromSql, toMermaidEr };
})();
if (typeof module !== "undefined") module.exports = { DbmlSql };
