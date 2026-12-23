// Lightweight offline SQL formatter & minifier: preserves strings/comments, breaks major clauses, indents subqueries.
const SqlFormat = (() => {
  const MULTI = ["LEFT OUTER JOIN", "RIGHT OUTER JOIN", "FULL OUTER JOIN", "LEFT JOIN", "RIGHT JOIN", "INNER JOIN", "FULL JOIN", "CROSS JOIN",
    "GROUP BY", "ORDER BY", "INSERT INTO", "DELETE FROM", "UNION ALL", "ON DUPLICATE KEY UPDATE", "CREATE TABLE", "ALTER TABLE", "DROP TABLE"];
  const CLAUSE = new Set(["SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "OFFSET", "VALUES", "SET", "UPDATE", "UNION", "INTERSECT", "EXCEPT", "WITH", "RETURNING", ...MULTI]);
  const SUB = new Set(["AND", "OR", "ON", "WHEN", "ELSE", "END"]);
  const KW = new Set(["AS", "IN", "IS", "NOT", "NULL", "TRUE", "FALSE", "ASC", "DESC", "DISTINCT", "CASE", "THEN", "BETWEEN", "LIKE", "ILIKE", "EXISTS", "INTO", "JOIN", "BY", "ALL", "ANY", "TOP", "OVER", "PARTITION", "PRIMARY", "KEY", "FOREIGN", "REFERENCES", "DEFAULT", "CONSTRAINT", "UNIQUE", "INDEX", "CREATE", "TABLE", "ALTER", "DROP", "ADD", "COLUMN", "IF", "VARCHAR", "NVARCHAR", "INT", "BIGINT", "DECIMAL", "NUMERIC", "BOOLEAN", "DATE", "TIMESTAMP", "TEXT", ...CLAUSE, ...SUB]);

  function tokenize(sql) {
    const out = [];
    for (let i = 0; i < sql.length;) {
      const c = sql[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "-" && sql[i + 1] === "-") { const e = sql.indexOf("\n", i); const j = e < 0 ? sql.length : e; out.push({ t: "com", v: sql.slice(i, j) }); i = j; continue; }
      if (c === "/" && sql[i + 1] === "*") { const e = sql.indexOf("*/", i + 2); const j = e < 0 ? sql.length : e + 2; out.push({ t: "com", v: sql.slice(i, j) }); i = j; continue; }
      if (c === "'" || c === '"' || c === "`") {
        let j = i + 1;
        while (j < sql.length) {
          if (sql[j] === "\\" && c !== "'") { j += 2; continue; }
          if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } j++; break; }
          j++;
        }
        out.push({ t: "str", v: sql.slice(i, j) }); i = j; continue;
      }
      if (c === "[" ) { const e = sql.indexOf("]", i + 1); if (e > i) { out.push({ t: "id", v: sql.slice(i, e + 1) }); i = e + 1; continue; } }
      const op = /^(<>|!=|<=|>=|\|\||::|[(),;.=+\-*/<>])/.exec(sql.slice(i));
      if (op) { out.push({ t: "p", v: op[1] }); i += op[1].length; continue; }
      const w = /^[A-Za-z0-9_@$#]+/.exec(sql.slice(i));
      if (w) { out.push({ t: "w", v: w[0], u: w[0].toUpperCase() }); i += w[0].length; continue; }
      out.push({ t: "p", v: c }); i++;
    }
    // Combine multi-word clauses like LEFT OUTER JOIN or GROUP BY.
    const merged = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i].t === "w") {
        const tri = out[i + 2]?.t === "w" && out[i + 1]?.t === "w" ? `${out[i].u} ${out[i + 1].u} ${out[i + 2].u}` : "";
        const bi = out[i + 1]?.t === "w" ? `${out[i].u} ${out[i + 1].u}` : "";
        if (MULTI.includes(tri)) { merged.push({ t: "w", v: tri, u: tri }); i += 2; continue; }
        if (MULTI.includes(bi)) { merged.push({ t: "w", v: bi, u: bi }); i += 1; continue; }
      }
      merged.push(out[i]);
    }
    return merged;
  }

  function format(sql, indent = "  ", upper = true) {
    const toks = tokenize(TextUtil.stripBom(sql));
    const pad = d => indent.repeat(Math.max(0, d));
    let out = "", depth = 0, inSelect = false, prev = null;
    const nl = (d = depth) => { out = out.replace(/[ \t]+$/, "") + "\n" + pad(d); };
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i], next = toks[i + 1];
      if (tk.t === "com") { if (out) nl(); out += tk.v; nl(); prev = tk; continue; }
      const val = tk.t === "w" && upper && KW.has(tk.u) ? tk.u : tk.v;
      if (tk.t === "p" && tk.v === ";") { out = out.replace(/[ \t]+$/, "") + ";"; inSelect = false; if (next) out += "\n\n"; prev = tk; continue; }
      if (tk.t === "p" && tk.v === "(") {
        const sub = next && next.t === "w" && (next.u === "SELECT" || next.u === "WITH");
        if (prev && prev.t === "w" && KW.has(prev.u)) out += " ";
        out += "(";
        if (sub) { depth++; nl(); }
        prev = tk; continue;
      }
      if (tk.t === "p" && tk.v === ")") {
        const closeSub = out.includes("\n") && depth > 0;
        if (closeSub) { depth--; nl(); }
        out += ")"; prev = tk; continue;
      }
      if (tk.t === "p" && tk.v === ",") {
        out = out.replace(/[ \t]+$/, "") + ",";
        if (inSelect && depth === 0) nl(depth + 1); else out += " ";
        prev = tk; continue;
      }
      if (tk.t === "p" && tk.v === ".") { out = out.replace(/[ \t]+$/, "") + "."; prev = tk; continue; }
      if (tk.t === "w" && CLAUSE.has(tk.u)) {
        if (out && !out.endsWith("\n") && !out.endsWith("(")) nl();
        out += val;
        inSelect = tk.u === "SELECT";
        if (inSelect) nl(depth + 1); else out += " ";
        prev = tk; continue;
      }
      if (tk.t === "w" && SUB.has(tk.u)) {
        if (tk.u === "END") nl(); else nl(depth + 1);
        out += val + " ";
        prev = tk; continue;
      }
      const noSpace = !out || /[\s(.]$/.test(out) || (prev && prev.t === "p" && prev.v === ".");
      out += (noSpace ? "" : " ") + val;
      prev = tk;
    }
    return out.replace(/[ \t]+\n/g, "\n").trim();
  }

  function minify(sql) {
    const toks = tokenize(TextUtil.stripBom(sql)).filter(t => t.t !== "com");
    let out = "", prev = null;
    for (const tk of toks) {
      const tight = tk.t === "p" && "(),.;".includes(tk.v) || (prev && prev.t === "p" && "(.".includes(prev.v));
      out += (!out || tight ? "" : " ") + tk.v;
      prev = tk;
    }
    return out.trim();
  }

  return { format, minify, KW };
})();
