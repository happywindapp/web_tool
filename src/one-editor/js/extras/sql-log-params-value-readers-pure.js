// Reads the parameter lists of one log format at a position: sp_executesql, EF Core, PostgreSQL DETAIL, MyBatis, JSON array / args=[…]. Values: { k: "raw" | "num" | "bool" | "null" | "bin" | "date" | "str" | "masked", v } (SqlInline.lit). Pure.
const SqlLogValues = (() => {
  const NUM = /^-?\d{1,40}(?:\.\d{1,40})?(?:e[+-]?\d{1,3})?$/i;
  const STAMP = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?(?:Z|[+-]\d\d:?\d\d)?)?$/;
  const DB_NUM = /^(?:Int16|Int32|Int64|UInt16|UInt32|UInt64|Byte|SByte|Decimal|Double|Single|Currency|VarNumeric)$/;
  const JAVA_NUM = /^(?:Integer|Long|Short|Byte|BigDecimal|BigInteger|Double|Float|AtomicInteger|AtomicLong)$/;
  // JSON numbers travel as RAW + their digits: a parsed 19-digit id would be rounded.
  const RAW = String.fromCharCode(1), RAW_IN_JSON = /"\\u0001([^"]*)"/g;
  const parseRaw = s => { JSON.parse(s); return JSON.parse(s.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi, t => t[0] === '"' ? t : '"\\u0001' + t + '"')); };
  // node-pg sends a JS array as a PostgreSQL array literal.
  const pgArray = list => "{" + list.map(x => Array.isArray(x) ? pgArray(x) : x === null ? "NULL" : typeof x === "boolean" ? String(x) : typeof x === "string" && x[0] === RAW ? x.slice(1) : '"' + (typeof x === "string" ? x : JSON.stringify(x).replace(RAW_IN_JSON, "$1")).replace(/["\\]/g, "\\$&") + '"').join(",") + "}";
  const forPg = params => params.map(p => p?.list ? { k: "str", v: pgArray(p.list) } : p);
  // A quoted value that swallowed the start of another log record was cut in the log.
  const crossed = raw => /\n\s{0,8}\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d|sp_executesql\]?\s+N?'$/i.test(raw) || raw.includes("[Parameters=[");
  const plain = v => v === null || v === undefined ? { k: "null" } : typeof v === "boolean" ? { k: "bool", v } : typeof v === "number" ? { k: "num", v: String(v) } : typeof v === "object" ? { k: "str", v: JSON.stringify(v).replace(RAW_IN_JSON, "$1"), ...(Array.isArray(v) && { list: v }) } : v[0] === RAW ? { k: "num", v: v.slice(1) } : { k: STAMP.test(v) ? "date" : "str", v: String(v) };

  // ---- readers working at a position of the whole text ----
  // T-SQL literal at i ([N]'…' with '') → { v (unescaped), raw, end } or null when not a string / unterminated.
  function sqlString(s, i) {
    const q = /[nN]/.test(s[i] || "") && s[i + 1] === "'" ? i + 1 : i;
    if (s[q] !== "'") return null;
    for (let k = q + 1; k < s.length; k++) if (s[k] === "'") { if (s[k + 1] === "'") k++; else return { v: s.slice(q + 1, k).replace(/''/g, "'"), raw: s.slice(i, k + 1), end: k + 1 }; }
    return null;
  }
  const skipWs = (s, i) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };

  function readExec(text, at, bad) {
    let i = at, m;
    const sticky = re => { re.lastIndex = i; const r = re.exec(text); if (r) i = re.lastIndex; return r; };
    sticky(/@(?:statement|stmt)\s*=\s*/iy);
    const sql = sqlString(text, i);
    if (sql && crossed(sql.raw)) { bad(T("chuỗi SQL bị cắt giữa chừng")); return null; }
    if (!sql) { bad(/^[nN]?'/.test(text.slice(i, i + 2)) ? T("chuỗi SQL bị cắt giữa chừng") : T("câu SQL là biến, không có nội dung trong log")); return null; }
    i = skipWs(text, sql.end);
    const params = new Map(), order = [];
    let defs = null;
    while (text[i] === ",") {
      i = skipWs(text, i + 1);
      m = sticky(/(@[\w$#]{1,128})\s*=\s*/y);
      let p;
      const str = sqlString(text, i);
      if (str ? crossed(str.raw) : /^[nN]?'/.test(text.slice(i, i + 2))) {
        const name = m ? m[1] : order[params.size] || "?", nl = text.indexOf("\n", i);
        bad(T("giá trị của {name} bị cắt giữa chừng", { name }));
        params.set(name.toLowerCase(), { k: "masked" });
        i = nl < 0 ? text.length : nl;
        break;
      }
      if (str) { p = { k: "raw", v: str.raw }; i = str.end; }
      else {
        const w = sticky(/[^\s,;]+/y);
        if (!w) break;
        p = /^(?:null|default)$/i.test(w[0]) ? (/^null$/i.test(w[0]) ? { k: "null" } : { k: "masked" }) : w[0][0] === "@" ? { k: "masked" } : { k: "raw", v: w[0] };
      }
      const out = sticky(/\s+out(?:put)?\b/iy);
      if (out && p.k === "raw") p = { ...p, out: true };
      if (defs === null && str && (!m || /^@(?:params|parameters)$/i.test(m[1]))) { defs = str.v; for (const d of defs.matchAll(/(?:^|,)\s*(@[\w$#]{1,128})\s/g)) order.push(d[1].toLowerCase()); }
      else params.set(m ? m[1].toLowerCase() : order[params.size] || "@?" + params.size, p);
      const j = skipWs(text, i);
      if (text[j] === ",") i = j; else break;
    }
    return { sql: sql.v, params, style: "at", dialect: "tsql", end: i };
  }

  // EF Core "@p0='1' (DbType = Int32), @p1=NULL" from i up to the "]" that closes the list. Values are not escaped by EF: a value ends at a quote followed by " (Facet =", ", @next=" or "]".
  function readEf(text, at) {
    const params = new Map(), guessed = [];
    let i = at;
    const END = /'(?=\s?\((?:DbType|Size|Precision|Scale|Direction|Nullable)\b|"?, ?"?[@:$?]?\w{1,128}=|"?\], ?Command|"?\]\s*(?:$|\n))/g;
    while (i < text.length) {
      while (/[\s,"]/.test(text[i] || "")) i++;
      if (text[i] === "]") return { params, guessed, end: i + 1 };
      const name = /([@:$?]?[\w$#]{1,128})=/y;
      name.lastIndex = i;
      const m = name.exec(text);
      if (!m) return null;
      i = name.lastIndex;
      let v = null, quoted = false;
      if (text[i] === "'") { END.lastIndex = i + 1; const e = END.exec(text); if (!e) return null; v = text.slice(i + 1, e.index); if (crossed(v)) return null; quoted = true; i = e.index + 1; }
      else { const e = /[^\s,\]]{1,4000}/y; e.lastIndex = i; const w = e.exec(text); if (!w) return null; v = w[0]; i = e.lastIndex; }
      const facets = {}, F = /\s?\((\w{1,20})(?: = (\w{1,40}))?\)/y;
      for (F.lastIndex = i; ;) { const f = F.exec(text); if (!f) break; facets[f[1]] = f[2] || ""; i = F.lastIndex; }
      const key = (/^[@:$?]/.test(m[1]) ? "" : "@") + m[1].toLowerCase(), t = facets.DbType || "", uni = !/^AnsiString/.test(t);
      let p;
      if (!quoted && /^null$/i.test(v)) p = { k: "null" };
      else if (v === "?") p = { k: "masked" };
      else if (/^0x[\da-f]*(?:\.\.\.|…)?$/i.test(v) && (t === "Binary" || (!t && v.length > 3 && facets.Size !== "4000"))) { p = /[.…]$/.test(v) ? { k: "masked" } : { k: "bin", v }; if (!t) guessed.push(m[1]); }
      else if (DB_NUM.test(t)) p = NUM.test(v) ? { k: "num", v } : { k: "str", v, uni };
      else if (t === "Boolean" || (!t && !("Size" in facets) && /^(?:True|False)$/.test(v))) p = { k: "bool", v: /^true$/i.test(v) };
      else if (/^(?:Date|Time)/.test(t)) p = { k: "date", v };
      // EF leaves DbType out for int and for string; a string has its Size.
      else if (!t && !("Size" in facets) && NUM.test(v) && !/^-?0\d/.test(v)) { p = { k: "num", v }; guessed.push(m[1]); }
      else p = { k: STAMP.test(v) || t === "Guid" ? "date" : "str", v, uni };
      if (/output/i.test(facets.Direction || "")) p = { k: "masked" };
      params.set(key, p);
    }
    return null;
  }

  // PostgreSQL "$1 = '42', $2 = NULL": values stay quoted, exactly what the server got (untyped literals).
  function readPg(s) {
    const params = [], cuts = [], RE = /\$(\d{1,5}) = (?:(NULL)\b|')/y;
    let i = 0;
    for (;;) {
      RE.lastIndex = i;
      const m = RE.exec(s);
      if (!m) break;
      i = RE.lastIndex;
      const k = +m[1] - 1;
      if (m[2]) params[k] = { k: "null" };
      else { const v = sqlString(s, i - 1); if (!v) { params[k] = { k: "masked" }; cuts.push("$" + m[1]); break; } params[k] = { k: "str", v: v.v }; if (v.v.endsWith("...")) cuts.push("$" + m[1]); i = v.end; }
      if (s.startsWith(", ", i)) i += 2; else break;
    }
    return { params, cuts };
  }

  // MyBatis "1(Integer), O'Brien, Jr(String), null": a value ends at "(Type)" followed by ", " or the end.
  function readMyBatis(s) {
    const params = [], TYPE = /\(([A-Za-z][\w$]{0,60}(?:\[\])?)\)(?=, |\s*$)/g;
    let i = 0;
    while (i < s.length) {
      const nul = /null(?=, |\s*$)/y;
      nul.lastIndex = i;
      if (nul.exec(s)) { params.push({ k: "null" }); i += 4; }
      else {
        TYPE.lastIndex = i;
        const m = TYPE.exec(s);
        if (!m) { if (s.slice(i).trim()) return { params, rest: s.slice(i) }; break; }
        const v = s.slice(i, m.index), t = m[1];
        params.push(JAVA_NUM.test(t) && NUM.test(v) ? { k: "num", v } : t === "Boolean" ? { k: "bool", v: v === "true" } : /\[\]$|^(?:Blob|Clob|ByteArrayInputStream)/.test(t) ? { k: "masked" } : { k: /Date|Time/.test(t) ? "date" : "str", v });
        i = TYPE.lastIndex;
      }
      if (s.startsWith(", ", i)) i += 2; else break;
    }
    return { params, rest: "" };
  }

  // JSON array, Rails [["id", 1]], mssql [{ "value": 1 }], or a loose args=[1 "a"] / [1, 'a'] list → { params, loose } or null.
  function readList(s, rails = false) {
    s = s.trim().replace(/[;,"]$/, "");
    if (s[0] !== "[" || s[s.length - 1] !== "]") return null;
    let list, loose = false;
    try { list = parseRaw(s); } catch { loose = true; }
    if (!loose) {
      const pairs = rails && list.length > 0 && list.every(x => Array.isArray(x) && x.length === 2 && typeof x[0] === "string" && x[0][0] !== RAW), names = pairs ? list.map(x => x[0]) : [];
      if (pairs) list = list.map(x => x[1]);
      return { names, params: list.map(x => x && typeof x === "object" && !Array.isArray(x) && "value" in x ? plain(x.value) : plain(x)), loose };
    }
    const params = [], body = s.slice(1, -1), TOK = /\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.|'')*)'|([^\s,"']+))\s*,?/y;
    while (TOK.lastIndex < body.length) {
      const at = TOK.lastIndex, m = TOK.exec(body);
      if (!m) { if (body.slice(at).trim()) return null; break; }
      const w = m[3];
      params.push(w === undefined ? plain((m[1] ?? m[2].replace(/''/g, "'")).replace(/\\(.)/g, "$1")) : /^(?:null|nil|none|undefined|<nil>)$/i.test(w) ? { k: "null" } : /^(?:true|false)$/i.test(w) ? { k: "bool", v: /^t/i.test(w) } : NUM.test(w) ? { k: "num", v: w } : w === "?" || /^\*+$/.test(w) ? { k: "masked" } : plain(w));
    }
    return { params, loose, names: [] };
  }

  return { readExec, readEf, readPg, readMyBatis, readList, forPg };
})();
