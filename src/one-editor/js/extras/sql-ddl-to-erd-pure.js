// Parsed SQL DDL (SqlDdlScript) → Mermaid erDiagram, DBML, and Go / TypeScript / C# / Java structs.
const SqlDdlPure = (() => {
  const pascal = s => String(s || "").replace(/[^a-zA-Z0-9]+/g, " ").trim().split(/\s+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : "").join("") || "Entity";
  const camel = s => { const p = pascal(s); return p ? p[0].toLowerCase() + p.slice(1) : p; };

  function toMermaid(schema) {
    const out = ["erDiagram"];
    for (const t of schema.tables) {
      out.push("  " + t.name.replace(/\W+/g, "_") + " {");
      for (const c of t.cols) {
        const typ = c.type.replace(/^(enum|set)\(.*$/i, "$1").replace(/\[\]/g, "_array").replace(/\s+/g, "_").replace(/[(),]/g, "");
        const keys = [c.pk && "PK", c.fk && "FK", !c.pk && c.uk && "UK"].filter(Boolean).join(",");
        out.push("    " + typ + " " + c.name.replace(/\W+/g, "_") + (keys ? " " + keys : ""));
      }
      out.push("  }");
    }
    for (const f of schema.fks) {
      out.push("  " + f.toTable.replace(/\W+/g, "_") + " ||--o{ " + f.fromTable.replace(/\W+/g, "_") + ' : "' + f.fromCol + '"');
    }
    return out.join("\n") + "\n";
  }

  const toDbml = schema => SqlDdlToDbml.write(schema).text;

  function mapType(sqlType, lang) {
    const t = String(sqlType || "").toLowerCase();
    const isInt = /\b(int|integer|bigint|smallint|tinyint|serial|bigserial)\b/.test(t);
    const isFloat = /\b(decimal|numeric|float|double|real|money)\b/.test(t);
    const isBool = /\b(bit|bool|boolean)\b/.test(t);
    const isDate = /\b(date|time|timestamp|datetime|timestamptz)\b/.test(t);
    const isBlob = /\b(blob|bytea|binary|varbinary)\b/.test(t);
    if (lang === "ts") return isInt || isFloat ? "number" : isBool ? "boolean" : isBlob ? "Uint8Array" : "string";
    if (lang === "go") return isInt ? (t.includes("big") ? "int64" : "int") : isFloat ? "float64" : isBool ? "bool" : isDate ? "time.Time" : isBlob ? "[]byte" : "string";
    if (lang === "cs") return isInt ? (t.includes("big") ? "long" : "int") : isFloat ? "decimal" : isBool ? "bool" : isDate ? "DateTime" : isBlob ? "byte[]" : "string";
    if (lang === "java") return isInt ? (t.includes("big") ? "Long" : "Integer") : isFloat ? "BigDecimal" : isBool ? "Boolean" : isDate ? "LocalDateTime" : isBlob ? "byte[]" : "String";
    return "any";
  }

  function toStructs(schema, lang) {
    const out = [];
    for (const t of schema.tables) {
      const name = pascal(t.name);
      if (lang === "ts") {
        out.push("export interface " + name + " {");
        for (const c of t.cols) out.push("  " + camel(c.name) + (c.notNull ? "" : "?") + ": " + mapType(c.type, lang) + ";");
        out.push("}", "");
      } else if (lang === "go") {
        out.push("type " + name + " struct {");
        for (const c of t.cols) {
          const typ = mapType(c.type, lang);
          out.push("\t" + pascal(c.name) + " " + (c.notNull || typ.startsWith("[]") ? typ : "*" + typ) + ' `json:"' + c.name + '"`');
        }
        out.push("}", "");
      } else if (lang === "cs") {
        out.push("public class " + name + " {");
        for (const c of t.cols) {
          const typ = mapType(c.type, lang);
          out.push("    public " + typ + (c.notNull ? "" : "?") + " " + pascal(c.name) + " { get; set; }");
        }
        out.push("}", "");
      } else if (lang === "java") {
        out.push("public class " + name + " {");
        for (const c of t.cols) out.push("    private " + mapType(c.type, lang) + " " + camel(c.name) + ";");
        out.push("}", "");
      }
    }
    return out.join("\n").trim() + "\n";
  }

  return { parse: SqlDdlScript.parse, toMermaid, toDbml, toStructs };
})();
