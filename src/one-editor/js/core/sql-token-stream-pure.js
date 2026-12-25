// SQL text (T-SQL, PostgreSQL) → tokens { t: w(ord) q(uoted name) s(tring) n(umber) p(unctuation) go label, v, u (upper-case word), a, b (offsets), d (bracket depth) } and the statements among them.
const SqlTokens = (() => {
  const WORD = /[@#]{0,2}[\p{L}_][\p{L}\p{N}_$#@]*/uy, NUM = /\d[\w.]*/y, TAG = /\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/uy, GO = /GO[ \t]*(?:\d+[ \t]*)?(?=\r?\n|--|$)/iy, SUB = /\[\s*[\w:]*\s*\]/y;
  const OP = /->>|<=>|<>|!=|<=|>=|::|:=|\+=|-=|\*=|\/=|%=|\^=|&=|\|=|\|\||->|=>/y;
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s)?.[0] || ""; };

  // → tokens; .open = offset of a string / comment / quoted name / COPY data that never ends (-1 = none): what follows it was not read.
  function tokenize(sql, { mysql = false } = {}) {
    const s = String(sql ?? ""), n = s.length, k = [];
    let d = 0, i = 0, first = 0;
    k.open = -1;
    const push = (t, v, b, more) => { k.push({ t, v, u: t === "w" ? v.toUpperCase() : "", a: i, b, d, ...more }); i = b; };
    const closing = (from, end, slash) => {
      for (let j = from; j < n; j++) {
        if (slash && s[j] === "\\") { j++; continue; }
        if (s[j] === end) { if (s[j + 1] !== end) return j + 1; j++; }
      }
      k.open = i;
      return n;
    };
    const quoted = (t, from, end, slash) => { const b = closing(from, end, slash); push(t, s.slice(from, k.open === i ? n : b - 1).split(end + end).join(end), b); };
    // T-SQL and PostgreSQL nest block comments.
    const comment = () => {
      const re = /\/\*|\*\//g;
      let deep = 0;
      re.lastIndex = i;
      for (let m; (m = re.exec(s));) { deep += m[0] === "/*" ? 1 : -1; if (!deep) return re.lastIndex; }
      k.open = i;
      return n;
    };
    const lineStart = (from = i) => { let j = from - 1; while (j >= 0 && (s[j] === " " || s[j] === "\t")) j--; return j < 0 || s[j] === "\n"; };
    while (i < n) {
      const c = s[i];
      if (c <= " " || c === "\u00a0" || c === "\ufeff") { i++; continue; }
      if ((c === "-" && s[i + 1] === "-") || (mysql && c === "#")) { const e = s.indexOf("\n", i); i = e < 0 ? n : e; continue; }
      if (c === "/" && s[i + 1] === "*") { i = comment(); continue; }
      const pre = /[NEBX]/i.test(c) && s[i + 1] === "'" ? 1 : 0;
      if (c === "'" || pre) { quoted("s", i + pre + 1, "'", mysql || /e/i.test(c)); continue; }
      if (c === '"' || c === "`") { quoted("q", i + 1, c, false); continue; }
      if (c === "$") {
        const tag = at(TAG, s, i);
        if (tag) { const e = s.indexOf(tag, i + tag.length), from = i + tag.length; if (e < 0) k.open = i; push("s", s.slice(from, e < 0 ? n : e), e < 0 ? n : e + tag.length, { from }); continue; }
      }
      if (c === "[") {
        const p = k.at(-1), sub = p && p.b === i && (p.t === "w" || p.t === "q" || p.v === "]" || p.v === ")") ? at(SUB, s, i) : "";
        if (sub || p?.u === "ARRAY") { push("p", "[", i + 1); continue; }
        quoted("q", i + 1, "]", false); continue;
      }
      if ((c === "G" || c === "g") && lineStart()) { const go = at(GO, s, i); if (go) { d = 0; push("go", go.trim(), i + go.length); first = k.length; continue; } }
      const word = at(WORD, s, i);
      if (word) { push("w", word, i + word.length); continue; }
      const num = at(NUM, s, i);
      if (num) { push("n", num, i + num.length); continue; }
      if (c === ")") d = Math.max(0, d - 1);
      const l = k.at(-1);
      if (c === ":" && !d && l?.t === "w" && l.b === i && (i + 1 === n || s[i + 1] <= " ") && lineStart(l.a)) { l.t = "label"; l.u = ""; l.b = ++i; continue; }
      push("p", at(OP, s, i) || c, i + (at(OP, s, i).length || 1));
      if (c === "(") d++;
      if (c === ";") {
        // The rows after COPY … FROM stdin; are data up to a line holding only \.
        if (k[first]?.u === "COPY" && k.slice(first).some(x => x.u === "STDIN")) { const e = /^\\\.[ \t]*$/m.exec(s.slice(i)); if (!e && s.slice(i).trim()) k.open = i; i = e ? i + e.index + e[0].length : n; }
        first = k.length;
      }
    }
    return k;
  }

  const set = s => new Set(s.split(" "));
  const VERBS = set("SELECT INSERT UPDATE DELETE MERGE WITH TRUNCATE DROP ALTER CREATE BEGIN START COMMIT ROLLBACK ABORT SAVE SAVEPOINT END IF ELSE WHILE SET DECLARE EXEC EXECUTE CALL PRINT RETURN RAISERROR THROW USE GRANT REVOKE DENY DO COPY OPEN CLOSE FETCH DEALLOCATE WAITFOR GOTO BREAK CONTINUE EXPLAIN ANALYZE VACUUM LOOP PREPARE DBCC CHECKPOINT RECONFIGURE KILL BACKUP RESTORE ENABLE DISABLE");
  // A verb right after one of these belongs to the clause before it (FOR UPDATE, ON DELETE CASCADE, GRANT SELECT, WHERE open = …).
  const JOINS = set("FOR ON OF OR AND NOT AFTER BEFORE KEY GRANT REVOKE DENY ALL UNION EXCEPT INTERSECT WHERE SET BY LIKE BETWEEN IN IS FROM JOIN INTO USING RETURNING HAVING DISTINCT TOP TABLE COLUMN CASE WHEN EXPLAIN INSTEAD DEFAULT NULLS");
  const AFTER = { UPDATE: set("SET ON OF OR AND STATISTICS CASCADE NO NOWAIT SKIP AS"), DELETE: set("SET ON OF OR AND CASCADE AS WHEN OUTPUT OPTION NO"), MERGE: set("JOIN"), INSERT: set("ON OR AND AS") };
  const NEST = 40, PROC = set("PROC PROCEDURE FUNCTION TRIGGER");

  // Verb at token i: does a statement start here? cur = the statement being read.
  function starts(k, i, cur) {
    const t = k[i], p = k[i - 1], x = k[i + 1], v = cur?.verb;
    if (t.t !== "w" || !VERBS.has(t.u)) return false;
    // SET NOCOUNT ON / SET a = DEFAULT end a statement; every other ON / DEFAULT goes on.
    const over = p && ((p.u === "ON" && (v === "SET" || (v === "ALTER" && k[cur.main + 1]?.u === "DATABASE"))) || (p.u === "DEFAULT" && k[i - 2]?.v === "="));
    if (p && ((p.t === "p" && p.v !== ")" && p.v !== ";" && !(p.v === "(" && p.d < t.d)) || (p.t === "w" && JOINS.has(p.u) && !over))) return false;
    if (x && (x.v === "." || x.v === "," || (x.t === "p" && /^[<>=!:+*/|-]/.test(x.v) && t.u !== "SELECT"))) return false;
    if (AFTER[t.u] && (!x || AFTER[t.u].has(x.u) || x.v === "(" || x.v === ";" || x.v === ")")) return false;
    switch (t.u) {
      case "WITH": { if (x?.u === "RECURSIVE") return true; let j = i + 2; if (!x || (x.t !== "w" && x.t !== "q")) return false; if (k[j]?.v === "(") j = close(k, j); return k[j]?.u === "AS" && (k[j + 1]?.v === "(" || /^(?:NOT|MATERIALIZED)$/.test(k[j + 1]?.u || "")); }
      case "SELECT": return !cur || !((v === "INSERT" && !cur.body) || (v === "CREATE" && p?.u === "AS" && !cur.proc));
      case "SET": return !cur || !((v === "UPDATE" && !cur.set) || v === "MERGE" || (v === "ALTER" && !cur.proc) || (v === "INSERT" && p?.u === "UPDATE") || (v === "CREATE" && !cur.proc));
      case "EXEC": case "EXECUTE": return v !== "INSERT" || !!cur.body;
      case "DROP": case "ALTER": return v !== "ALTER" || !!cur.proc || (t.u === "ALTER" ? /^(?:TABLE|DATABASE|SCHEMA|INDEX|VIEW|PROC|PROCEDURE|FUNCTION|TRIGGER|SEQUENCE|TYPE|ROLE|USER)$/ : /^(?:TABLE|DATABASE|SCHEMA|VIEW|PROC|PROCEDURE|FUNCTION|TRIGGER|SEQUENCE|TYPE|ROLE|USER)$/).test(x?.u || "");
      case "TRUNCATE": case "OPEN": case "CLOSE": case "LOOP": return x?.v !== "(";
      case "START": case "PREPARE": return x?.u === "TRANSACTION";
      case "ENABLE": case "DISABLE": return x?.u === "TRIGGER";
      case "BACKUP": case "RESTORE": return /^(?:DATABASE|LOG|TABLE|HEADERONLY|FILELISTONLY|VERIFYONLY)$/.test(x?.u || "");
      case "KILL": return x?.t === "n";
      case "DBCC": return x?.t === "w";
      case "CHECKPOINT": case "RECONFIGURE": return p?.u !== "SELECT" && (!x || x.v === ";" || x.t === "go" || VERBS.has(x.u));
      case "IF": return !/^(?:TABLE|VIEW|DATABASE|INDEX|SCHEMA|COLUMN|CONSTRAINT|PROC|PROCEDURE|FUNCTION|TRIGGER|SEQUENCE|TYPE|END|EXTENSION|ROLE|USER)$/.test(p?.u || "");
      case "DO": return x?.t === "s" || x?.u === "LANGUAGE";
      default: return true;
    }
  }

  // Index just after the bracket closing the one at i.
  function close(k, i) { for (let j = i + 1; j < k.length; j++) if (k[j].v === ")" && k[j].t === "p" && k[j].d === k[i].d) return j + 1; return k.length; }

  // → [{ verb, a, b (token range, b excluded), main (its verb after a WITH list), d, with, proc }] in order; a statement inside brackets (data-modifying CTE) is listed too, with inner: true.
  function statements(k) {
    const out = [];
    function read(from, to, d, inner) {
      let cur = null, kase = 0;
      const end = i => { if (cur) { cur.b = i; cur = null; } kase = 0; };
      const open = (i, proc, known) => { end(i); cur = { verb: VERBS.has(k[i].u) && !known ? "" : k[i].u, a: i, b: to, main: i, d, with: k[i].u === "WITH", proc: !!proc, inner, set: false, body: false }; out.push(cur); };
      for (let i = from; i < to; i++) {
        const t = k[i];
        if (t.t === "go" || t.t === "label") { end(i); continue; }
        if (t.d > d) { if (t.d <= NEST && /^(?:INSERT|UPDATE|DELETE|MERGE|WITH)$/.test(t.u) && k[i - 1].v === "(" && starts(k, i, null)) { const e = Math.min(to, close(k, i - 1) - 1); read(i, e, t.d, true); i = e - 1; } continue; }
        if (t.v === ";" && t.t === "p") { end(i); continue; }
        if (t.t !== "w") { if (!cur && t.v !== ")") open(i); continue; }
        if (t.u === "CASE" && cur) { kase++; continue; }
        if (t.u === "END" && kase) { kase--; continue; }
        if (kase) continue;
        if (cur?.verb === "WITH" && k[i - 1].v === ")" && /^(?:SELECT|INSERT|UPDATE|DELETE|MERGE)$/.test(t.u)) { cur.verb = t.u; cur.main = i; continue; }
        if (starts(k, i, cur)) { const proc = (t.u === "CREATE" || t.u === "ALTER") && k.slice(i + 1, i + 4).some(x => PROC.has(x.u)); open(i, proc, true); continue; }
        if (!cur) { open(i); continue; }
        if (t.u === "SET") cur.set = true;
        if (cur.verb === "INSERT" && /^(?:SELECT|VALUES|EXEC|EXECUTE)$/.test(t.u)) cur.body = true;
        // SELECT … UNION SELECT and INSERT … SELECT stay one statement.
      }
      end(to);
    }
    read(0, k.length, 0, false);
    return out.sort((x, y) => x.a - y.a);
  }

  // LIMIT, OPTION, OUTPUT… are also column names: does token i really open its clause? (DISTINCT FROM is a comparison.)
  function clause(k, i) {
    const t = k[i], p = k[i - 1], x = k[i + 1];
    if (t.u === "FROM") return p?.u !== "DISTINCT";
    if (!/^(?:LIMIT|OPTION|OUTPUT|RETURNING|ORDER)$/.test(t.u)) return true;
    if (p && (/^(?:AND|OR|NOT|WHERE|SET|BY|LIKE|IN|IS|BETWEEN|AS|ON|WHEN|THEN|ELSE)$/.test(p.u) || (p.t === "p" && !/^[)\]*]$/.test(p.v)))) return false;
    if (t.u === "LIMIT") return !!x && (x.t === "n" || /^(?:ALL|NULL)$/.test(x.u) || /^[$(?:@]/.test(x.v));
    if (t.u === "OPTION") return x?.v === "(";
    if (t.u === "ORDER") return x?.u === "BY";
    return !!x && !(x.t === "p" && !/^[*(]$/.test(x.v)) && !/^(?:IS|IN|LIKE|BETWEEN|AND|OR|NOT)$/.test(x.u);
  }

  // Index of the first of these words at the statement's own level, or -1.
  function find(k, st, words, from = st.main + 1, to = st.b) {
    const w = new Set([].concat(words));
    let kase = 0;
    for (let i = from; i < to; i++) {
      const t = k[i];
      if (t.d !== st.d || t.t !== "w") continue;
      if (t.u === "CASE") kase++; else if (t.u === "END" && kase) kase--; else if (!kase && w.has(t.u) && k[i - 1]?.v !== "." && clause(k, i)) return i;
    }
    return -1;
  }
  const same = (x, y) => x.t === "w" || x.t === "q" ? (y.t === "w" || y.t === "q") && x.v.toLowerCase() === y.v.toLowerCase() : x.t === y.t && x.v === y.v;

  return { tokenize, statements, find, clause, close, same };
})();
if (typeof module !== "undefined") module.exports = { SqlTokens };
