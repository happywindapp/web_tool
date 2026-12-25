// SQL text → tokens { t: w(ord) q(uoted name) s(tring) n(umber) p(unctuation), v, u (upper-case word), a, b (offsets) } for PostgreSQL, SQL Server, MySQL, Oracle and SQLite scripts.
const SqlDdlTokens = (() => {
  const WORD = /[\p{L}_#@][\p{L}\p{N}_$#@]*/uy, NUM = /\d[\w.]*/y, DOLLAR = /\$\w*\$/y, ARRAY = /\[\s*\d*\s*\]/y;
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s)?.[0] || ""; };

  // Judged outside comments and strings: a backtick in a T-SQL remark must not switch the escape rules.
  const isMysql = s => /`|\bENGINE\s*=|\bAUTO_INCREMENT\b|\bCOMMENT\s*=?\s*''/i.test(s.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, m => m[0] === "'" ? "''" : " "));

  function tokenize(sql) {
    const s = String(sql ?? ""), n = s.length, out = [], mysql = isMysql(s);
    const push = (t, v, a, b, x) => out.push({ t, v, u: t === "w" ? v.toUpperCase() : "", a, b, ...x });
    // Reads up to the closing quote; a doubled quote is a literal one, backslash escapes only where the dialect has them, or where \' is clearly not the end of the string.
    const quoted = (i, end, slash) => {
      let v = "";
      for (; i < n; i++) {
        if (!slash && end === "'" && s[i] === "\\" && s[i + 1] === "'" && /[\p{L}\p{N}]/u.test(s[i + 2] || "")) { v += "'"; i++; continue; }
        if (slash && s[i] === "\\" && i + 1 < n) { const c = s[++i]; v += c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "" : c; continue; }
        if (s[i] === end) { if (s[i + 1] !== end) return [v, i + 1]; i++; }
        v += s[i];
      }
      return [v, n];
    };
    for (let i = 0; i < n;) {
      const c = s[i], a = i;
      if (/\s/.test(c)) { i++; continue; }
      if (s.startsWith("--", i) || (c === "#" && mysql)) { const e = s.indexOf("\n", i); i = e < 0 ? n : e; continue; }
      if (s.startsWith("/*", i)) { const e = s.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
      const prefix = /[NEB]/i.test(c) && s[i + 1] === "'" ? 1 : 0;
      if (c === "'" || prefix) { const [v, e] = quoted(i + prefix + 1, "'", mysql || /e/i.test(c)); push("s", v, a, i = e); continue; }
      if (c === '"' || c === "`") { const [v, e] = quoted(i + 1, c, false); push("q", v, a, i = e, { dq: c === '"' }); continue; }
      if (c === "$") { const tag = at(DOLLAR, s, i), e = tag ? s.indexOf(tag, i + tag.length) : -1; if (e >= 0) { push("s", s.slice(i + tag.length, e), a, i = e + tag.length); continue; } }
      if (c === "[") {
        const arr = out.length && out.at(-1).b === i ? at(ARRAY, s, i) : "";
        if (arr) { push("p", "[]", a, i += arr.length); continue; }
        const [v, e] = quoted(i + 1, "]", false); push("q", v, a, i = e); continue;
      }
      const num = at(NUM, s, i); if (num) { push("n", num, a, i += num.length); continue; }
      const word = at(WORD, s, i); if (word) { push("w", word, a, i += word.length); continue; }
      const p = s.startsWith("::", i) ? "::" : c; push("p", p, a, i += p.length);
    }
    return out;
  }
  return { tokenize };
})();
if (typeof module !== "undefined") module.exports = { SqlDdlTokens };
