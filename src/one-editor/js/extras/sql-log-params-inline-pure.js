// Puts logged parameter values into a SQL text by token (never by plain replace): strings, quoted names, $tag$ bodies, comments and Postgres JSON operators stay as they are. Pure.
const SqlInline = (() => {
  const WORD = /[\w$#@\u0080-\uffff]/;

  // → [{ t: "text" | "ph", v, kind? }]; ph kinds: "num" $1 · "q" ? · "at" @name. dialect: "tsql" | "pg" | "mysql" | "".
  function tokens(sql, dialect = "") {
    const out = [], n = sql.length;
    let i = 0, from = 0;
    const ph = (kind, end) => { if (i > from) out.push({ t: "text", v: sql.slice(from, i) }); out.push({ t: "ph", kind, v: sql.slice(i, end) }); i = from = end; };
    // Past the closing quote; a doubled quote stays inside, esc: backslash escapes too.
    const quoted = (at, q, esc) => { for (let k = at + 1; k < n; k++) { if (esc && sql[k] === "\\") { k++; continue; } if (sql[k] === q) { if (sql[k + 1] === q) k++; else return k + 1; } } return n; };
    while (i < n) {
      const c = sql[i], d = sql[i + 1], prev = i ? sql[i - 1] : "";
      if (c === "'") { const e = /e/i.test(prev) && !WORD.test(sql[i - 2] || " "); i = quoted(i, "'", e || dialect === "mysql"); }
      else if (c === '"' || c === "`") i = quoted(i, c, false);
      // [name] of T-SQL, but arr[$1] / ARRAY[?] is a subscript.
      else if (c === "[" && dialect !== "pg" && !/[\w\])"]/.test(prev)) i = quoted(i, "]", false);
      else if (c === "-" && d === "-") { const e = sql.indexOf("\n", i); i = e < 0 ? n : e; }
      else if (c === "/" && d === "*") { let depth = 1, k = i + 2; while (k < n && depth) { if (sql[k] === "*" && sql[k + 1] === "/") { depth--; k += 2; } else if (sql[k] === "/" && sql[k + 1] === "*") { depth++; k += 2; } else k++; } i = k; }
      else if (c === "$" && !WORD.test(prev)) {
        const m = /^\$(?:(\d+)|([A-Za-z_]\w{0,62})?\$)/.exec(sql.slice(i, i + 66));
        if (m && m[1]) ph("num", i + m[0].length);
        else if (m) { const e = sql.indexOf(m[0], i + m[0].length); i = e < 0 ? n : e + m[0].length; }
        else i++;
      }
      // ?? is JDBC's escaped operator, ?| and ?& are Postgres JSON operators (?|| is concatenation).
      else if (c === "?") { if (d === "?") i += 2; else if (d === "&" || (d === "|" && sql[i + 2] !== "|")) i += 2; else ph("q", i + 1); }
      else if (c === "@" && !WORD.test(prev) && d && /[\w$#\u0080-\uffff]/.test(d)) { let k = i + 1; while (k < n && WORD.test(sql[k])) k++; ph("at", k); }
      else if (c === "@" && d === "@") { i += 2; while (i < n && WORD.test(sql[i])) i++; }
      else i++;
    }
    if (n > from) out.push({ t: "text", v: sql.slice(from) });
    return out;
  }

  // "2026-11-20T09:30:00.0000000" → 3 digits when the rest are zeros: a T-SQL datetime column refuses 7.
  const isoTrim = s => s.replace(/^(\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d\.\d{3})0+(?=$|Z|[+-]\d\d)/, "$1");

  // Value { k: "raw" | "num" | "bool" | "null" | "bin" | "date" | "str", v, uni } → literal; uni: a Unicode string for sure (N'…').
  function lit(p, dialect) {
    if (p.k === "null") return "NULL";
    if (p.k === "raw" || p.k === "num") return p.v;
    if (p.k === "bool") return dialect === "tsql" ? (p.v ? "1" : "0") : p.v ? "true" : "false";
    if (p.k === "bin") return dialect === "pg" ? "'\\x" + p.v.slice(2) + "'" : p.v;
    let s = p.k === "date" ? isoTrim(p.v) : p.v;
    if (dialect === "mysql") s = s.replace(/\\/g, "\\\\");
    s = "'" + s.replace(/'/g, "''") + "'";
    return dialect === "tsql" && p.k === "str" && (p.uni || /[^\x00-\x7f]/.test(p.v)) ? "N" + s : s;
  }

  const FULL = { at: "at", num: "num", q: "q", at0: "at" };
  // style: "at" (params: Map lower-case @name → value) | "num" ($1 = [0]) | "at0" (@0 = [0]) | "q" (in order).
  // → { sql, missing: [placeholder], masked: [placeholder], unused: n, used: n }; a value { k: "masked" } keeps its placeholder.
  function apply(sql, params, style, dialect = "") {
    const missing = new Set(), masked = new Set(), used = new Set();
    // Local variables of the batch itself are not lost parameters.
    const own = new Set(style === "at" ? [...sql.matchAll(/\bdeclare\s+(@[\w$#]+)/gi)].map(m => m[1].toLowerCase()) : []);
    let out = "", q = 0;
    for (const t of tokens(sql, dialect)) {
      if (t.t === "text" || t.kind !== FULL[style]) { out += t.v; continue; }
      const key = style === "at" ? t.v.toLowerCase() : style === "q" ? q++ : +t.v.slice(1) - (style === "num" ? 1 : 0);
      const p = style === "at" ? params.get(key) : params[key], name = style === "q" ? "?" + (key + 1) : t.v;
      if (p) used.add(key);
      if (!p && own.has(key)) { out += t.v; continue; }
      if (!p || p.k === "masked") { (p ? masked : missing).add(name); out += t.v; continue; }
      const v = lit(p, dialect), last = out.slice(-1);
      // x-$1 with -5 must not become a "--" comment, LIKE? must not become LIKEN'…'.
      out += v[0] === "-" && last === "-" ? "(" + v + ")" : /[\w]/.test(last) && /[\w]/.test(v[0]) ? " " + v : v;
    }
    const total = style === "at" ? params.size : Object.keys(params).length;
    return { sql: out, missing: [...missing], masked: [...masked], unused: total - used.size, used: used.size };
  }

  return { tokens, lit, apply, isoTrim };
})();
