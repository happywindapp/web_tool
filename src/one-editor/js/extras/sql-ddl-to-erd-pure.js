// Pure SQL DDL (CREATE TABLE) parser → Mermaid erDiagram, DBML, and Go / TypeScript / C# / Java structs.
// Supports T-SQL ([dbo].[tbl]), PostgreSQL (SERIAL/UUID/JSONB/TIMESTAMPTZ), MySQL (`tbl`), and SQLite.
const SqlDdlPure = (() => {
  const cleanIdent = s => String(s || "").trim().replace(/^[\["`]|[\]"`]$/g, "");
  const cleanTable = s => cleanIdent(String(s || "").split(".").pop());
  const pascal = s => String(s || "").replace(/[^a-zA-Z0-9]+/g, " ").trim().split(/\s+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : "").join("") || "Entity";
  const camel = s => { const p = pascal(s); return p ? p[0].toLowerCase() + p.slice(1) : p; };

  function splitTopLevel(str) {
    const out = [];
    let cur = "", depth = 0, quote = "";
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) { cur += ch; if (ch === quote && str[i - 1] !== "\\") quote = ""; continue; }
      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; cur += ch; continue; }
      if (ch === "(") { depth++; cur += ch; continue; }
      if (ch === ")") { depth = Math.max(0, depth - 1); cur += ch; continue; }
      if (ch === "," && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function stripComments(sql) {
    return String(sql || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");
  }

  // Extract balanced (...) body starting at index of '('
  function readParens(s, start) {
    let depth = 0, quote = "";
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (quote) { if (ch === quote && s[i - 1] !== "\\") quote = ""; continue; }
      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
      if (ch === "(") depth++;
      else if (ch === ")") { depth--; if (depth === 0) return { body: s.slice(start + 1, i), end: i + 1 }; }
    }
    return null;
  }

  function parse(sql) {
    const clean = stripComments(sql);
    const tables = [], fks = [];
    const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:[\["`]?[\w$]+[\]"`]?\.)?[\["`]?[\w$]+[\]"`]?)\s*\(/gi;
    let m;
    while ((m = re.exec(clean))) {
      const name = cleanTable(m[1]);
      const p = readParens(clean, m.index + m[0].length - 1);
      if (!p) continue;
      re.lastIndex = p.end;
      const cols = [], pkCols = new Set(), ukCols = new Set(), uks = [];
      for (const raw of splitTopLevel(p.body)) {
        const line = raw.replace(/\s+/g, " ").trim();
        const pkM = /^(?:CONSTRAINT\s+[\["`]?[\w$]+[\]"`]?\s+)?PRIMARY\s+KEY\s*(?:CLUSTERED\s*|NONCLUSTERED\s*)?\(([^)]+)\)/i.exec(line);
        if (pkM) { pkM[1].split(",").forEach(c => pkCols.add(cleanIdent(c.replace(/\s+(ASC|DESC)$/i, "")))); continue; }
        const ukM = /^(?:CONSTRAINT\s+[\["`]?[\w$]+[\]"`]?\s+)?UNIQUE\s*(?:INDEX\s+[\w$]+\s*|KEY\s+[\w$]+\s*)?\(([^)]+)\)/i.exec(line);
        if (ukM) { const g = ukM[1].split(",").map(c => cleanIdent(c)); g.forEach(c => ukCols.add(c)); uks.push(g); continue; }
        const fkM = /^(?:CONSTRAINT\s+[\["`]?[\w$]+[\]"`]?\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+((?:[\["`]?[\w$]+[\]"`]?\.)?[\["`]?[\w$]+[\]"`]?)\s*(?:\(([^)]+)\))?/i.exec(line);
        if (fkM) {
          const fromCol = cleanIdent(fkM[1].split(",")[0]), toTbl = cleanTable(fkM[2]), toCols = (fkM[3] || "").split(",").map(cleanIdent);
          fks.push({ fromTable: name, fromCol, toTable: toTbl, toCol: toCols[0], fromCols: fkM[1].split(",").map(cleanIdent), toCols });
          continue;
        }
        if (/^(?:CONSTRAINT|INDEX|KEY|CHECK|FULLTEXT|SPATIAL)\b/i.test(line)) continue;
        const cm = /^([\["`]?[\w$]+[\]"`]?)\s+([A-Za-z0-9_]+(?:\s*\([^)]+\))?(?:\s+WITH(?:OUT)?\s+TIME\s+ZONE|\s+VARYING)?)/i.exec(line);
        if (!cm) continue;
        const cname = cleanIdent(cm[1]), type = cm[2].trim().replace(/\s+/g, " ");
        const pk = /\bPRIMARY\s+KEY\b/i.test(line);
        const uk = /\bUNIQUE\b/i.test(line);
        const notNull = /\bNOT\s+NULL\b/i.test(line) || pk;
        if (pk) pkCols.add(cname);
        if (uk) ukCols.add(cname);
        const refM = /\bREFERENCES\s+((?:[\["`]?[\w$]+[\]"`]?\.)?[\["`]?[\w$]+[\]"`]?)\s*(?:\(([^)]+)\))?/i.exec(line);
        if (refM) fks.push({ fromTable: name, fromCol: cname, toTable: cleanTable(refM[1]), toCol: cleanIdent(refM[2]) });
        const inM = /\bCHECK\s*\(+\s*[\["`]?[\w$]+[\]"`]?\s+IN\s*\(([^)]*)\)/i.exec(line);
        cols.push({ name: cname, type, notNull, pk, uk, ...(inM && { in: inM[1] }), ...(/\b(?:IDENTITY|AUTO_INCREMENT|AUTOINCREMENT|GENERATED|(?:BIG|SMALL)?SERIAL)\b/i.test(line) && { auto: true }), ...((/^AS\b/i.test(type) || /\bGENERATED\s+ALWAYS\s+AS\s*\(/i.test(line)) && { calc: true }) });
      }
      for (const c of cols) {
        if (pkCols.has(c.name)) { c.pk = true; c.notNull = true; }
        if (ukCols.has(c.name)) c.uk = true;
      }
      tables.push({ name, cols, uks });
    }
    // REFERENCES parent without a column = its primary key.
    for (const f of fks) if (!f.toCol) { f.toCol = tables.find(t => t.name === f.toTable)?.cols.find(c => c.pk)?.name || "id"; if (f.toCols) f.toCols[0] = f.toCol; }
    const fkSet = new Set(fks.map(f => f.fromTable + "." + f.fromCol));
    for (const t of tables) for (const c of t.cols) c.fk = fkSet.has(t.name + "." + c.name);
    return { tables, fks };
  }

  function toMermaid(schema) {
    const out = ["erDiagram"];
    for (const t of schema.tables) {
      out.push("  " + t.name.replace(/\W+/g, "_") + " {");
      for (const c of t.cols) {
        const typ = c.type.replace(/\s+/g, "_").replace(/[(),]/g, "");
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

  function toDbml(schema) {
    const out = [];
    for (const t of schema.tables) {
      out.push("Table " + t.name + " {");
      for (const c of t.cols) {
        const attrs = [c.pk && "pk", c.notNull && !c.pk && "not null", c.uk && !c.pk && "unique"].filter(Boolean);
        out.push("  " + c.name + " " + c.type.toLowerCase() + (attrs.length ? " [" + attrs.join(", ") + "]" : ""));
      }
      out.push("}", "");
    }
    for (const f of schema.fks) out.push("Ref: " + f.fromTable + "." + f.fromCol + " > " + f.toTable + "." + f.toCol);
    return out.join("\n").trim() + "\n";
  }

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

  return { parse, toMermaid, toDbml, toStructs };
})();
