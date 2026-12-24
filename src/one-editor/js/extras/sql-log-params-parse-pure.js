// Reads SQL + parameter values out of a log: sp_executesql, EF Core, PostgreSQL log, TypeORM, MyBatis, or SQL followed by a JSON array / args=[…]. Pure; no regex may backtrack over a whole line.
const SqlLogParse = (() => {
  const ANSI = new RegExp(String.fromCharCode(27) + "\\[[\\d;]*m", "g");
  const RECORD = /^\s{0,8}(?:\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d|\[?\d\d[-/]\d\d[-/]\d{4}[T ]\d\d:\d\d|\[?\d\d:\d\d:\d\d\b|(?:info|warn|fail|dbug|trce|crit|error|debug|LOG|DETAIL|ERROR|STATEMENT|query|query failed|query is slow):\s|\[?(?:TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|INF|DBG|WRN|ERR)\b)/;
  const VERB = "(?:select|insert|update|delete|with|merge|exec|execute|call|declare|set)";
  const HEAD_SQL = new RegExp("^[\\s\"'`(]{0,20}" + VERB + "\\b", "i");
  const START = new RegExp("(?:^|[\\s\"'=:])(?=" + VERB + "\\s)", "i");
  const LABEL = /(?:^|[\s",])(?:args|params|parameters|binds?|bindings|values)["']?\s{0,3}[=:]\s{0,3}(?=\[)/i;
  const EXEC = /\bexec(?:ute)?\s{1,20}(?:\[?(?:sys|dbo|master)\]?\.{1,2}){0,2}\[?sp_executesql\]?\s{1,20}/i;
  const EXEC_HINT = /sp_executesql/i;
  const cut = (s, n = 60) => s.length > n ? s.slice(0, n) + "…" : s;
  const { readExec, readEf, readPg, readMyBatis, readList, forPg } = SqlLogValues;

  const clues = sql => /`\w/.test(sql) ? "mysql" : /::\w|\breturning\b|\bilike\b/i.test(sql) ? "pg" : /(?:^|[\s.,(])\[[A-Za-z_]\w*\]|\bnvarchar\b|\bgetdate\s*\(|\bselect\s+top\b/i.test(sql) ? "tsql" : "";
  // Placeholder style of a statement whose log format does not say it.
  function styleOf(sql, dialect) {
    const k = { num: 0, q: 0, at: 0 };
    for (const t of SqlInline.tokens(sql, dialect)) if (t.t === "ph" && (t.kind !== "at" || /^@\d+$/.test(t.v))) k[t.kind]++;
    return k.num ? "num" : k.at ? "at0" : "q";
  }

  // text → [{ line, source, sql, params, style, dialect, guessed: [names], problems: [text] }], broken: [{ line, msg }].
  function parse(text) {
    const src = text.replace(ANSI, "").replace(/\r\n?/g, "\n"), lines = src.split("\n"), at = [0], items = [], broken = [];
    for (const l of lines) at.push(at[at.length - 1] + l.length + 1);
    const lineAt = (pos, from) => { let i = from; while (i + 1 < lines.length && at[i + 1] <= pos) i++; return i; };
    const add = (i, source, sql, params, style, dialect, more) => { const it = { line: i + 1, source, sql: sql.trim(), params, style, dialect, guessed: [], problems: [], ...more }; items.push(it); return it; };
    // SQL lines from i on, up to the next log record; skips blank lines at the end.
    const body = (i, first, stop = RECORD) => { const out = [first]; let k = i + 1; for (; k < lines.length && !stop.test(lines[k]) && !EXEC_HINT.test(lines[k]) && !lines[k].includes("[Parameters=["); k++) out.push(lines[k]); return { sql: out.join("\n").trim(), next: k }; };
    // PostgreSQL writes a line break inside a message as line break + tab.
    const untab = s => s.replace(/\n\t/g, "\n");
    const pgOpen = new Map(), myOpen = new Map();
    let lastPg = null;

    for (let i = 0; i < lines.length;) {
      const l = lines[i];
      let m, k;
      if (EXEC_HINT.test(l) && (m = EXEC.exec(l))) {
        const r = readExec(src, at[i] + m.index + m[0].length, msg => broken.push({ line: i + 1, msg: "sp_executesql: " + msg }));
        if (r) { add(i, "sp_executesql", r.sql, r.params, "at", "tsql"); i = Math.max(i + 1, lineAt(r.end, i) + 1); continue; }
        i++; continue;
      }
      if ((k = l.indexOf("[Parameters=[")) >= 0) {
        const r = readEf(src, at[i] + k + 13);
        if (!r) { broken.push({ line: i + 1, msg: T("EF Core: không đọc hết danh sách tham số") }); i++; continue; }
        const j = lineAt(r.end, i), rest = src.slice(r.end, at[j + 1] - 1), same = /CommandTimeout='\d*'\]"?\s*(.*)$/.exec(rest), b = body(j, same ? same[1] : "");
        const sql = b.sql.replace(/^"+|"+$/g, "").trim();
        if (!sql) broken.push({ line: i + 1, msg: T("EF Core: không thấy câu SQL sau dòng tham số") });
        else { const d = clues(sql), isPg = d === "pg" || (!d && /[\w"]\."\w+"|\bLIMIT @/i.test(sql)); add(i, "EF Core", sql, r.params, "at", isPg ? "pg" : d || "tsql", { guessed: r.guessed }); }
        i = b.next; continue;
      }
      if ((k = l.indexOf("==>")) >= 0 && (m = /^==>\s{1,4}(Preparing|Parameters):\s?/.exec(l.slice(k, k + 40)))) {
        const key = l.slice(0, k).replace(/\d{4}[-/]\d\d[-/]\d\d|\d\d:\d\d:\d\d(?:[.,]\d{1,9})?|^\s{0,8}\d+(?=\s)/g, "#"), val = l.slice(k + m[0].length);
        if (m[1] === "Preparing") { const next = { sql: val.trim(), line: i, done: false }; if (myOpen.has(key) && !myOpen.get(key).done) flushMy(myOpen.get(key)); myOpen.set(key, next); }
        else {
          // The same thread may send several value lines for one statement (batch); another prefix pairs only when one statement is waiting.
          const waiting = [...myOpen.values()].filter(x => !x.done), p = myOpen.get(key) || (waiting.length === 1 ? waiting[0] : null), r = readMyBatis(val);
          if (p) { p.done = true; const it = add(p.line, "MyBatis", p.sql, r.params, "q", clues(p.sql)); if (!myOpen.has(key)) it.problems.push(T("ghép với câu gần nhất vì đầu dòng khác nhau — kiểm lại")); if (r.rest) it.problems.push(T("không đọc được tham số từ “{v}”", { v: cut(r.rest) })); }
          else broken.push({ line: i + 1, msg: T("MyBatis: có Parameters mà không rõ thuộc câu Preparing nào") });
        }
        i++; continue;
      }
      if ((m = /\b(?:execute|bind) (?:<unnamed>(?:\/\S{1,80})?|fetch from \S{1,80}|[\w./:-]{1,80}): /.exec(l)) && /\bLOG:|\bduration:|^\s*execute /.test(l)) {
        const b = body(i, l.slice(m.index + m[0].length)), pid = (/\[(\d{1,9})\]/.exec(l.slice(0, m.index)) || [])[1] || "";
        lastPg = add(i, "PostgreSQL log", untab(b.sql), [], "num", "pg");
        pgOpen.set(pid, lastPg);
        i = b.next; continue;
      }
      if ((m = /\bDETAIL:\s{0,4}(?:parameters|Parameters): /.exec(l)) || (lastPg && (m = /^\s*parameters: (?=\$1 = )/i.exec(l)))) {
        const b = body(i, l.slice(m.index + m[0].length), /^\S/), pid = (/\[(\d{1,9})\]/.exec(l.slice(0, m.index)) || [])[1] || "", it = pgOpen.get(pid) || (pid ? null : lastPg), r = readPg(untab(b.sql));
        // Used once: a second DETAIL belongs to a statement this log does not show.
        pgOpen.delete(pid);
        if (it === lastPg) lastPg = null;
        if (it) { it.params = r.params; if (r.cuts.length) it.problems.push(T("giá trị có thể bị log cắt ngắn: {list}", { list: r.cuts.join(", ") })); }
        else broken.push({ line: i + 1, msg: T("PostgreSQL: có DETAIL mà không thấy câu execute trước đó") });
        i = b.next; continue;
      }
      if ((m = /\bquery(?: failed| is slow)?: /.exec(l)) && HEAD_SQL.test(l.slice(m.index + m[0].length, m.index + m[0].length + 60))) {
        const b = body(i, l.slice(m.index + m[0].length), /^(?:query|error|execution time)\b[^\n]{0,20}: |^\s{0,8}\[?\d{4}-\d\d-\d\d[T ]\d\d/), p = b.sql.lastIndexOf("-- PARAMETERS: "), sql = p < 0 ? b.sql : b.sql.slice(0, p);
        const list = p < 0 ? { params: [] } : readList(b.sql.slice(p + 15)), hint = clues(sql), style = styleOf(sql, hint);
        const it = add(i, "TypeORM", sql, !list ? [] : hint === "pg" || (!hint && style === "num") ? forPg(list.params) : list.params, style, hint || (style === "num" ? "pg" : style === "at0" ? "tsql" : ""));
        if (!list) it.problems.push(T("không đọc được tham số từ “{v}”", { v: cut(b.sql.slice(p + 15)) }));
        i = b.next; continue;
      }
      i = generic(i);
    }
    for (const p of new Set([...myOpen.values()])) if (!p.done) flushMy(p);

    function flushMy(p) { p.done = true; add(p.line, "MyBatis", p.sql, [], "q", clues(p.sql)); }

    // SQL (after an optional log prefix / sql=") then its values: the end of the same line, or a line that is only a list.
    function generic(i) {
      const l = lines[i], m = START.exec(l.slice(0, 600));
      if (!m || (!HEAD_SQL.test(l) && !RECORD.test(l) && !/\b(?:sql|query|statement)\b["']?\s?[=:]/i.test(l.slice(0, 600)))) return i + 1;
      const start = m.index + m[0].length, wrapped = l[start - 1] === '"';
      const out = [];
      for (let k = i; k < lines.length && k < i + 200; k++) {
        const s = k === i ? l.slice(start) : lines[k];
        if (k > i && RECORD.test(s) && !LABEL.test(s)) break;
        if (k > i && !out.length) break;
        const lab = LABEL.exec(s), listAt = lab ? lab.index + lab[0].length : tail(s), list = listAt < 0 ? null : readList(s.slice(listAt), true);
        if (list || lab) {
          let sql = [...out, s.slice(0, lab ? lab.index : listAt)].join("\n").replace(/\s*--\s*$/, "").trim();
          if (wrapped) sql = sql.replace(/",?$/, "");
          const hint = clues(sql), style = styleOf(sql, hint);
          if (!SqlInline.tokens(sql, hint).some(t => t.t === "ph")) break;
          const it = add(i, T("SQL + danh sách"), sql, !list ? [] : hint === "pg" || (!hint && style === "num") ? forPg(list.params) : list.params, style, hint || (style === "num" ? "pg" : style === "at0" ? "tsql" : ""));
          if (!list) it.problems.push(T("không đọc được tham số từ “{v}”", { v: cut(s.slice(listAt)) }));
          else if (list.names.length) it.problems.push(T("danh sách dạng [tên, giá trị]: {list} — kiểm lại", { list: cut(list.names.join(", ")) }));
          return k + 1;
        }
        if (k > i && HEAD_SQL.test(s) && /;\s*$/.test(out[out.length - 1])) break;
        out.push(s);
      }
      return i + 1;
    }
    // Start of a "[…]" that runs to the end of the line and is a list, not arr[1] or [Column].
    function tail(s) {
      const t = s.trimEnd();
      if (t[t.length - 1] !== "]") return -1;
      for (let k = s.indexOf("["), n = 0; k >= 0 && n < 50; k = s.indexOf("[", k + 1), n++) if (!k || /\s/.test(s[k - 1])) { try { JSON.parse(t.slice(k)); return k; } catch { /* not a list here */ } }
      return -1;
    }

    items.sort((a, b) => a.line - b.line);
    return { items, broken };
  }

  return { parse };
})();
