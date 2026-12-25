// Pure DBML AST ↔ SQL DDL (PostgreSQL / MySQL / SQL Server) and DBML AST → Mermaid erDiagram.
const DbmlSql = (() => {
  const qId = (s, d) => d === "mysql" ? `\`${s}\`` : d === "mssql" ? `[${s}]` : `"${s}"`;
  const fullName = (t, d) => t.schemaName && t.schemaName !== "public" ? `${qId(t.schemaName, d)}.${qId(t.name, d)}` : qId(t.name, d);
  const fullRef = (ep, d) => ep.schemaName && ep.schemaName !== "public" ? `${qId(ep.schemaName, d)}.${qId(ep.tableName, d)}` : qId(ep.tableName, d);

  function mapType(raw, d, inc) {
    const own = String(raw || "varchar").trim();
    // UNSIGNED and int(11) exist only in MySQL.
    const t = d === "mysql" ? own : own.replace(/\s+unsigned$/i, "").replace(/^((?:big|small|tiny)?int)\(\d+\)$/i, "$1"), lo = t.toLowerCase();
    if (inc) {
      // The key keeps its own width, otherwise foreign keys to it no longer match.
      const size = /^big/.test(lo) ? "BIG" : /^small/.test(lo) ? "SMALL" : "";
      if (d === "postgres") return size + "SERIAL";
      if (d === "mssql") return (/^(?:tinyint$|numeric|decimal)/.test(lo) ? t.toUpperCase() : size + "INT") + " IDENTITY(1,1)";
      return (/^(?:tiny|small|medium|big)?int/.test(lo) ? t.toUpperCase() : size + "INT") + " AUTO_INCREMENT";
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

  // MySQL reads a backslash in a string as an escape.
  const quote = (s, d) => `'${(d === "mysql" ? String(s).replace(/\\/g, "\\\\") : String(s)).replace(/'/g, "''")}'`;

  function defVal(v, d) {
    if (!v) return "";
    if (v.type === "string") return quote(v.value, d);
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
    const lit = s => quote(s, d), noteOf = x => String(x?.note?.value ?? "").replace(/\s+/g, " ").trim(), notes = [];
    const typeSql = (f, inc) => {
      const tn = f.type?.type_name || "varchar", ev = enums.get(tn);
      if (!ev && d === "postgres" && enums.has(tn.replace(/\[\]$/, ""))) return qId(tn.slice(0, -2), d) + "[]";
      return ev ? (d === "mysql" ? `ENUM(${ev.map(lit).join(", ")})` : d === "mssql" ? "NVARCHAR(64)" : qId(tn, d)) : mapType(tn, d, inc);
    };
    const property = (t, col, v) => `EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N${lit(v)}, @level0type=N'SCHEMA', @level0name=N${lit(t.schemaName && t.schemaName !== "public" ? t.schemaName : "dbo")}, @level1type=N'TABLE', @level1name=N${lit(t.name)}${col ? `, @level2type=N'COLUMN', @level2name=N${lit(col)}` : ""};`;
    const comment = (t, col, v) => { if (v && d === "postgres") notes.push(`COMMENT ON ${col ? "COLUMN" : "TABLE"} ${fullName(t, d)}${col ? "." + qId(col, d) : ""} IS ${lit(v)};`); else if (v && d === "mssql") notes.push(property(t, col, v)); };

    for (const t of db.tables || []) {
      const pks = t.fields.filter(f => f.pk).map(f => f.name), multiPk = pks.length > 1;
      const lines = t.fields.map(f => {
        const ev = enums.get(f.type?.type_name), note = noteOf(f), parts = [`  ${qId(f.name, d)} ${typeSql(f, f.increment)}`];
        comment(t, f.name, note);
        if (f.pk && !multiPk) parts.push("PRIMARY KEY");
        if (f.not_null && !f.pk) parts.push("NOT NULL");
        if (f.unique && !f.pk) parts.push("UNIQUE");
        if (f.dbdefault) parts.push(`DEFAULT ${defVal(f.dbdefault, d)}`);
        if (ev && d === "mssql") parts.push(`CHECK (${qId(f.name, d)} IN (${ev.map(lit).join(", ")}))`);
        if (note && d === "mysql") parts.push(`COMMENT ${lit(note)}`);
        return parts.join(" ");
      });
      if (multiPk) lines.push(`  PRIMARY KEY (${pks.map(c => qId(c, d)).join(", ")})`);
      comment(t, "", noteOf(t));
      out.push(`CREATE TABLE ${fullName(t, d)} (\n${lines.join(",\n")}\n)${d === "mysql" && noteOf(t) ? ` COMMENT=${lit(noteOf(t))}` : ""};`);
      for (const idx of t.indexes || []) {
        const cols = (idx.columns || []).map(c => c.type === "expression" ? `(${c.value})` : qId(c.value, d)).join(", ");
        if (!cols || idx.pk) continue;
        const name = idx.name || `idx_${t.name}_${(idx.columns || []).map(c => c.value).join("_").replace(/\W+/g, "")}`;
        out.push(`CREATE ${idx.unique ? "UNIQUE " : ""}INDEX ${qId(name, d)} ON ${fullName(t, d)} (${cols});`);
      }
      out.push("");
    }

    const used = new Set((db.tables || []).map(t => t.name.toLowerCase()));
    for (const r of db.refs || []) {
      if (r.endpoints.every(e => e.relation === "*")) { out.push(...junction(r, used)); continue; }
      const fromIdx = r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1;
      const a = r.endpoints[fromIdx], b = r.endpoints[1 - fromIdx];
      const onDel = r.onDelete ? ` ON DELETE ${r.onDelete.toUpperCase()}` : "";
      const onUpd = r.onUpdate ? ` ON UPDATE ${r.onUpdate.toUpperCase()}` : "";
      const fkName = `fk_${a.tableName}_${a.fieldNames.join("_")}`;
      out.push(`ALTER TABLE ${fullRef(a, d)} ADD CONSTRAINT ${qId(fkName, d)} FOREIGN KEY (${a.fieldNames.map(c => qId(c, d)).join(", ")}) REFERENCES ${fullRef(b, d)} (${b.fieldNames.map(c => qId(c, d)).join(", ")})${onDel}${onUpd};`);
    }
    if (notes.length) out.push("", ...notes);
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

    // Many-to-many has no foreign key of its own: a junction table holds one to each side.
    function junction(r, names) {
      const [a, b] = r.endpoints, base = `${a.tableName}_${b.tableName}`;
      let name = base; for (let i = 2; names.has(name.toLowerCase()); i++) name = `${base}_${i}`;
      names.add(name.toLowerCase());
      const sides = [a, b].map((e, i) => {
        const t = db.tables.find(x => x.name === e.tableName && (x.schemaName || "public") === (e.schemaName || "public"));
        return { e, cols: e.fieldNames.map(n => ({ name: `${e.tableName}_${n}${i && a.tableName === b.tableName ? "_2" : ""}`, type: typeSql(t?.fields.find(f => f.name === n) || {}, false).replace(/^(big|small)?serial$/i, (m, size) => (size || "") + "int") })) };
      });
      const onSet = `${r.onDelete ? ` ON DELETE ${r.onDelete.toUpperCase()}` : ""}${r.onUpdate ? ` ON UPDATE ${r.onUpdate.toUpperCase()}` : ""}`;
      const all = sides.flatMap(s => s.cols), q = list => list.map(c => qId(c, d)).join(", ");
      return [`CREATE TABLE ${fullName({ schemaName: a.schemaName, name }, d)} (`,
        [...all.map(c => `  ${qId(c.name, d)} ${c.type} NOT NULL`), `  PRIMARY KEY (${q(all.map(c => c.name))})`,
          ...sides.map(s => `  FOREIGN KEY (${q(s.cols.map(c => c.name))}) REFERENCES ${fullRef(s.e, d)} (${q(s.e.fieldNames)})${onSet}`)].join(",\n"), ");", ""];
    }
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

  // → { dbml, tables, refs, skipped }: skipped names everything of the script that has no DBML counterpart.
  function importSql(sql) {
    const schema = SqlDdlScript.parse(sql);
    if (!schema.tables.length) throw new Error(T("Không tìm thấy câu lệnh CREATE TABLE hợp lệ trong SQL."));
    const { text, dropped } = SqlDdlToDbml.write(schema);
    return { dbml: text, tables: schema.tables.length, refs: schema.fks.length - schema.fks.filter(f => f.outside).length, skipped: [...schema.skipped, ...dropped] };
  }
  const fromSql = sql => importSql(sql).dbml;

  return { toSql, fromSql, importSql, toMermaidEr };
})();
if (typeof module !== "undefined") module.exports = { DbmlSql };
