// Six checks on a SQL script before it is run elsewhere (nothing is run here): UPDATE / DELETE without WHERE or with one that is always true, TRUNCATE / DROP, = NULL, writes outside a transaction, a transaction left open.
const SqlSafety = (() => {
  const WRITES = new Set(["INSERT", "UPDATE", "DELETE", "MERGE", "TRUNCATE", "DROP", "ALTER"]);
  // Objects that hold no rows: dropping one is a warning, not an error.
  const NO_DATA = new Set("VIEW PROC PROCEDURE FUNCTION TRIGGER INDEX SYNONYM STATISTICS RULE POLICY AGGREGATE OPERATOR CAST CONSTRAINT".split(" "));
  const ALTER_KEEPS = new Set("CONSTRAINT DEFAULT NOT IDENTITY EXPRESSION INDEX PRIMARY FOREIGN CHECK PARTITION KEY PERIOD".split(" "));
  const TAIL = ["RETURNING", "OPTION", "ORDER", "LIMIT"], DEEP = 50;
  const isTemp = t => !!t && (t.v[0] === "#" || t.v[0] === "@");
  const isName = t => !!t && (t.t === "w" || t.t === "q");

  // Splits [a, b) at words of the same level, outside CASE … END; the AND of BETWEEN … AND does not count.
  function cut(k, a, b, d, word) {
    const out = [];
    let from = a, kase = 0, between = 0;
    for (let i = a; i < b; i++) {
      const t = k[i];
      if (t.d !== d || t.t !== "w") continue;
      if (t.u === "CASE") kase++;
      else if (t.u === "END" && kase) kase--;
      else if (t.u === "BETWEEN") between++;
      else if (t.u === "AND" && between) between--;
      else if (!kase && t.u === word) { out.push([from, i]); from = i + 1; }
    }
    return [...out, [from, b]];
  }
  // a.b.c → its parts when [a, b) is nothing but a name.
  function chain(k, a, b) {
    if (a >= b || (b - a) % 2 === 0) return null;
    for (let i = a; i < b; i++) if ((i - a) % 2 ? k[i].v !== "." : !isName(k[i])) return null;
    return k.slice(a, b).filter((_, i) => i % 2 === 0);
  }
  function always(k, a, b, deep = 0) {
    while (deep < DEEP && b - a > 2 && k[a].v === "(" && k[a].t === "p" && SqlTokens.close(k, a) === b) { a++; b--; deep++; }
    if (a >= b || deep >= DEEP) return false;
    const d = k[a].d, or = cut(k, a, b, d, "OR");
    if (or.length > 1) return or.some(([x, y]) => always(k, x, y, deep + 1));
    const and = cut(k, a, b, d, "AND");
    if (and.length > 1) return and.every(([x, y]) => always(k, x, y, deep + 1));
    if (b - a === 1) return k[a].u === "TRUE";
    let op = a + 1;
    while (op < b && !(k[op].d === d && k[op].t === "p" && /^(?:=|>=|<=|<>|!=)$/.test(k[op].v))) op++;
    if (op >= b) return false;
    const one = (x, y) => y - x === 1 && (k[x].t === "n" || k[x].t === "s") ? k[x] : null, l = one(a, op), r = one(op + 1, b);
    if (l && r) return l.t === r.t && (l.v === r.v) === /^(?:=|>=|<=)$/.test(k[op].v);
    if (/^(?:<>|!=)$/.test(k[op].v)) return false;
    const x = chain(k, a, op), y = chain(k, op + 1, b);
    return !!x && !!y && x.length === y.length && x.every((t, i) => SqlTokens.same(t, y[i])) && x[0].v[0] !== "@";
  }

  // End of the WHERE condition that starts after token w.
  const whereEnd = (k, st, w) => { const e = SqlTokens.find(k, st, TAIL, w + 1); return e < 0 ? st.b : e; };

  // Table of an UPDATE / DELETE: index of its first name token.
  function target(k, st) {
    let i = st.main + 1;
    if (k[i]?.u === "TOP") { i++; i = k[i]?.v === "(" ? SqlTokens.close(k, i) : i + 1; if (k[i]?.u === "PERCENT") i++; }
    if (k[i]?.u === "FROM") i++;
    if (k[i]?.u === "ONLY") i++;
    return i;
  }

  function nullTests(k, from, to, add) {
    const PRED = new Set("WHERE ON HAVING WHEN IF ELSIF ELSEIF WHILE".split(" ")), stack = [];
    let pred = false;
    const RESET = new Set("SELECT SET VALUES THEN ELSE EXEC EXECUTE DECLARE FROM CREATE ALTER BEGIN INSERT UPDATE DELETE MERGE PRINT RETURN GROUP ORDER CALL".split(" "));
    for (let i = from; i < to; i++) {
      const t = k[i];
      if (t.t === "go" || (t.t === "p" && t.v === ";")) { pred = false; stack.length = 0; }
      else if (t.t === "p" && t.v === "(") stack.push(pred);
      else if (t.t === "p" && t.v === ")") pred = stack.pop() ?? pred;
      else if (t.t === "w" && PRED.has(t.u)) pred = true;
      else if (t.t === "w" && RESET.has(t.u)) pred = false;
      else if (pred && t.t === "p" && /^(?:=|<>|!=)$/.test(t.v) && k[i + 1]?.u === "NULL") add("eq-null", "warning", t.a, k[i + 1].b);
    }
  }

  // text → { items: [{ id, sev, a, b, name }], open, tokens, statements, tran: has the script a transaction of its own, calls: does it run procedures or dynamic SQL, bodies: UPDATE / DELETE inside function and DO bodies }.
  function check(text, { mysql = false } = {}) {
    const k = SqlTokens.tokenize(text, { mysql }), sts = SqlTokens.statements(k), items = [];
    const add = (id, sev, a, b, name = "") => items.push({ id, sev, a, b, name });
    const nameAt = i => { let j = i, s = ""; while (isName(k[j])) { s += k[j].v; if (k[j + 1]?.v !== ".") break; s += "."; j += 2; while (k[j]?.v === ".") { s += "."; j++; } } return { name: s, last: k[j], end: j + 1 }; };
    // a, b, dbo.c → every name of the list.
    const namesAt = i => { const out = []; for (;;) { if (k[i]?.u === "ONLY") i++; const n = nameAt(i); if (!n.last) break; out.push({ ...n, from: i }); let j = n.end; if (k[j]?.v === "*") j++; if (k[j]?.v === "(") j = SqlTokens.close(k, j); if (k[j]?.v !== ",") break; i = j + 1; } return out.length ? out : [{ name: "", from: i }]; };
    const destroy = (m, what, list, soft) => { list.forEach((n, i) => add("destroy", soft || isTemp(n.last) ? "warning" : "error", i ? k[n.from].a : m.a, n.last?.b ?? m.b, (what + " " + n.name).trim())); return list.every(n => isTemp(n.last)); };
    const calls = k.some(t => /^(?:EXEC|EXECUTE|CALL)$/.test(t.u)) || sts.some(s => s.verb === "DO");
    // inside: a transaction is open at this point; caught: in BEGIN CATCH, where logging after ROLLBACK is normal.
    let firstWrite = null, proc = false, begin = null, tran = false, ended = false, inside = false, implicit = false, caught = false, blocks = 0, bodies = 0;

    for (const st of sts) {
      const m = k[st.main], x = k[st.main + 1];
      if (st.a && k[st.a - 1].t === "go") { proc = false; blocks = 0; }
      if (st.proc) proc = true;
      let temp = false;
      if (st.verb === "UPDATE" || st.verb === "DELETE") {
        const i = target(k, st), n = nameAt(i), w = SqlTokens.find(k, st, "WHERE");
        temp = isTemp(n.last);
        if (w < 0) {
          const cte = st.with && k.slice(st.a, st.main).some((t, j, l) => isName(t) && n.last && SqlTokens.same(t, n.last) && (l[j + 1]?.u === "AS" || l[j + 1]?.v === "("));
          const soft = temp || cte || SqlTokens.find(k, st, ["JOIN", "LIMIT"]) >= 0 || x?.u === "TOP";
          add("no-where", soft ? "warning" : "error", m.a, k[Math.min(st.b, n.end) - 1]?.b ?? m.b, n.name);
        } else if (always(k, w + 1, whereEnd(k, st, w))) add("always-true", temp ? "warning" : "error", k[w].a, k[whereEnd(k, st, w) - 1].b, n.name);
      } else if (st.verb === "TRUNCATE") {
        temp = destroy(m, "TRUNCATE", namesAt(st.main + (x?.u === "TABLE" ? 2 : 1)));
      } else if (st.verb === "DROP") {
        let i = st.main + 2;
        const kind = x?.u === "MATERIALIZED" ? k[i++]?.u || "" : x?.u || "";
        if (k[i]?.u === "IF") i += 2;
        temp = destroy(m, ("DROP " + kind).trim(), namesAt(i), NO_DATA.has(kind));
      } else if (st.verb === "ALTER" && x?.u === "TABLE") {
        for (let i = st.main + 2, drop = -1; i < st.b; i++) {
          const t = k[i], y = k[i + 1], p = k[i - 1];
          if (t.d !== st.d || t.t !== "w") continue;
          if (t.u === "DROP") {
            drop = i;
            const col = y?.u === "COLUMN" || (isName(y) && !ALTER_KEEPS.has(y.u) && !/^(?:COLUMN|SET|TYPE)$/.test(k[i - 2]?.u || ""));
            if (col) { let j = i + (y.u === "COLUMN" ? 2 : 1); if (k[j]?.u === "IF") j += 2; add("destroy", "error", t.a, k[Math.min(j, st.b - 1)].b, "DROP COLUMN " + (k[j]?.v || "")); while (k[j + 1]?.v === "," && j + 2 < st.b && isName(k[j + 2]) && (j + 3 >= st.b || k[j + 3].v === ",")) { j += 2; add("destroy", "error", k[j].a, k[j].b, "DROP COLUMN " + k[j].v); } }
          } else if (drop >= 0 && t.u === "COLUMN" && p.v === "," && y) add("destroy", "error", t.a, y.b, "DROP COLUMN " + y.v);
        }
      } else if (st.verb === "INSERT") { temp = isTemp(k[st.main + (x?.u === "INTO" ? 2 : 1)]); }
      else if (st.verb === "START" || (st.verb === "BEGIN" && (/^(?:TRAN|TRANSACTION|WORK|DISTRIBUTED|ISOLATION|READ|DEFERRABLE)$/.test(x?.u || "") || !x || x.v === ";"))) { begin = m; tran = inside = true; ended = false; }
      else if (st.verb === "BEGIN") { blocks++; if (x.u === "CATCH") caught = true; }
      else if (st.verb === "SET" && x?.u === "IMPLICIT_TRANSACTIONS" && k[st.main + 2]?.u === "ON") { begin = m; tran = inside = implicit = true; ended = false; }
      else if (st.verb === "COMMIT" || st.verb === "PREPARE") { ended = tran = true; inside = implicit; }
      // A ROLLBACK usually sits in an error branch: the main path is still inside.
      else if (st.verb === "ABORT" || (st.verb === "ROLLBACK" && SqlTokens.find(k, st, "TO") < 0)) ended = tran = true;
      else if (st.verb === "END" && !/^(?:IF|LOOP|CASE|WHILE|REPEAT|FOR)$/.test(x?.u || "")) {
        if (x?.u === "CATCH") caught = false;
        // An END without its BEGIN block is PostgreSQL for COMMIT.
        if (blocks) blocks--; else { ended = tran = true; inside = false; }
      }
      if (!firstWrite && !inside && !caught && WRITES.has(st.verb) && !temp && !proc && !st.proc) firstWrite = m;
      // The body of a function or DO block is a string to the outer script.
      if (st.verb === "CREATE" || st.verb === "DO" || (st.verb === "ALTER" && st.proc)) for (const t of k.slice(st.a, st.b)) if (t.from !== undefined) {
        const r = check(t.v, { mysql });
        r.items.filter(y => !/-tran$/.test(y.id)).forEach(y => items.push({ ...y, a: y.a + t.from, b: y.b + t.from }));
        bodies += r.bodies + r.statements.filter(y => y.verb === "UPDATE" || y.verb === "DELETE").length;
        if (r.open >= 0 && k.open < 0) k.open = t.from + r.open;
      }
    }
    nullTests(k, 0, k.length, add);
    // Safety net: a write that belongs to no statement read above is said, never dropped.
    const mains = new Set(sts.map(s => s.main));
    k.forEach((t, i) => { const x = k[i + 1]; if (((t.u === "DELETE" && x?.u === "FROM") || (/^(?:TRUNCATE|DROP)$/.test(t.u) && x?.u === "TABLE")) && !mains.has(i) && k[i - 1]?.u !== "EXPLAIN") add("unread", "warning", t.a, x.b, t.u + " " + x.u); });
    if (calls && k.some(t => t.t === "s" && /\b(?:COMMIT|ROLLBACK)\b/i.test(t.v))) tran = true;
    if (firstWrite) add("no-tran", "warning", firstWrite.a, firstWrite.b);
    if (begin && !ended) add("open-tran", "warning", begin.a, begin.b);
    return { items: items.sort((p, q) => p.a - q.a || p.b - q.b), open: k.open, tokens: k, statements: sts, tran, calls, bodies };
  }

  // Texts of a finding, translated by T().
  const MSG = {
    "no-where": "{name}: không có WHERE, mọi dòng đều bị đổi", "no-where-soft": "{name}: không có WHERE — kiểm lại phạm vi (JOIN, TOP, LIMIT, WITH hoặc bảng tạm)",
    "always-true": "{name}: WHERE luôn đúng, như không có WHERE", destroy: "{name}: xoá hẳn, chỉ lấy lại được nếu còn trong transaction hoặc có bản sao lưu", "destroy-soft": "{name}: kiểm lại trước khi xoá",
    "eq-null": "So sánh với NULL bằng = hoặc <> không bao giờ đúng — dùng IS NULL / IS NOT NULL",
    unread: "{name}: không đọc được câu này — tự kiểm lại",
    "no-tran": "Lệnh ghi nằm ngoài transaction", "open-tran": "Mở transaction mà không thấy COMMIT hoặc ROLLBACK",
  };
  const message = x => T(MSG[x.sev === "warning" && MSG[x.id + "-soft"] ? x.id + "-soft" : x.id], { name: x.name || "?" });

  return { check, always, target, whereEnd, chain, message, MSG };
})();
if (typeof module !== "undefined") module.exports = { SqlSafety };
