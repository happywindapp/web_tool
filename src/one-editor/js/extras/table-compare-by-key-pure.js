// Compare 2 tables by key, pure (node test; also runs in the compare worker as "(" + tableCompareFactory + ")()"): pairs like SQL INNER JOIN on the key columns, the rest like LEFT / RIGHT JOIN; cells with trim / ignore case / numeric tolerance; Match & Fill = VLOOKUP (first match).
function tableCompareFactory() {
  const SEP = String.fromCharCode(1), SHOW = ["all", "diff", "same", "left", "right", "dup"], KIND = ["same", "diff", "left", "right"];
  const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  const names = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === "string" && x).map(s => s.slice(0, 200)))].slice(0, 50) : [];

  // Options from the pane / a link: known keys, right types, bounded values only.
  function clean(o) {
    const tol = Number(o?.tol);
    return { right: typeof o?.right === "string" ? o.right.slice(0, 300) : "", keys: names(o?.keys), cols: names(o?.cols), fill: names(o?.fill),
      trim: o?.trim !== false, ci: o?.ci === true, tol: Number.isFinite(tol) && tol >= 0 ? Math.min(tol, 1e12) : 0, show: SHOW.includes(o?.show) ? o.show : "all" };
  }

  // Column by name: exact, else ignoring case (orders.Order_ID vs payments.order_id).
  function idx(cols, name) {
    const i = cols.indexOf(name);
    if (i >= 0) return i;
    const low = String(name).toLowerCase();
    return cols.findIndex(c => String(c).toLowerCase() === low);
  }
  const norm = (v, o) => { let s = v == null ? "" : String(v); if (o.trim) s = s.trim(); return o.ci ? s.toLowerCase() : s; };
  // An empty key part never matches (SQL: NULL = NULL is not true).
  function keyOf(row, at, o) {
    let k = "";
    for (let j = 0; j < at.length; j++) { const p = norm(row[at[j]], o); if (p === "") return null; k += (j ? SEP : "") + p; }
    return k;
  }
  const LEAD0 = /^[-+]?0\d/;
  function same(a, b, o) {
    const x = norm(a, o), y = norm(b, o);
    if (x === y) return true;
    // 00501 vs 501 are different codes (a leading zero is not a number), 42.10 vs 42.1 are the same number.
    if (x === "" || y === "" || !NUMBER.test(x) || !NUMBER.test(y) || LEAD0.test(x) || LEAD0.test(y)) return false;
    const p = +x, q = +y;
    return Math.abs(p - q) <= o.tol + 1e-9 * Math.max(1, Math.abs(p), Math.abs(q));
  }

  function keyCols(L, R, o) {
    const kl = o.keys.map(k => idx(L.cols, k)), kr = o.keys.map(k => idx(R.cols, k));
    const missing = o.keys.filter((k, i) => kl[i] < 0 || kr[i] < 0);
    if (!o.keys.length || missing.length) throw Object.assign(new Error(o.keys.length ? "missing key column: " + missing.join(", ") : "no key column"), { code: o.keys.length ? "missing" : "nokey", missing });
    return { kl, kr };
  }
  // Columns compared: the picked ones, else every column in both tables that is not a key.
  function cmpCols(L, R, o) {
    const isKey = n => o.keys.some(k => String(k).toLowerCase() === String(n).toLowerCase());
    return (o.cols.length ? o.cols : L.cols).filter(n => !isKey(n)).map(name => ({ name, l: idx(L.cols, name), r: idx(R.cols, name) })).filter(c => c.l >= 0 && c.r >= 0);
  }

  // → { kind: [0 same | 1 diff | 2 left | 3 right], li, ri (-1 = none), diff: { resultRow: [cmp col index] }, dupRow, stats, dups, cmp }.
  function compare(L, R, o) {
    const { kl, kr } = keyCols(L, R, o), cmp = cmpCols(L, R, o);
    const byKey = new Map(), countL = new Map(), keysL = new Array(L.rows.length);
    let nullL = 0, nullR = 0;
    R.rows.forEach((r, i) => { const k = keyOf(r, kr, o); if (k == null) { nullR++; return; } const a = byKey.get(k); if (a) a.push(i); else byKey.set(k, [i]); });
    L.rows.forEach((r, i) => { const k = keysL[i] = keyOf(r, kl, o); if (k == null) nullL++; else countL.set(k, (countL.get(k) || 0) + 1); });
    const kind = [], li = [], ri = [], dupRow = [], diff = {}, hitR = new Uint8Array(R.rows.length), st = { same: 0, diff: 0, left: 0, right: 0 };
    const dupOf = k => k != null && ((countL.get(k) || 0) > 1 || (byKey.get(k)?.length || 0) > 1);
    const push = (t, l, r, k) => { kind.push(t); li.push(l); ri.push(r); dupRow.push(dupOf(k) ? 1 : 0); st[KIND[t]]++; };
    L.rows.forEach((row, i) => {
      const k = keysL[i], m = k == null ? null : byKey.get(k);
      if (!m) { push(2, i, -1, k); return; }
      for (const j of m) {
        hitR[j] = 1;
        const bad = [];
        cmp.forEach((c, x) => { if (!same(row[c.l], R.rows[j][c.r], o)) bad.push(x); });
        if (bad.length) diff[kind.length] = bad;
        push(bad.length ? 1 : 0, i, j, k);
      }
    });
    R.rows.forEach((row, j) => { if (!hitR[j]) push(3, -1, j, keyOf(row, kr, o)); });
    const dups = [], show = k => k.split(SEP).join(" | ");
    for (const [k, n] of countL) if (n > 1) dups.push({ side: "L", key: show(k), n });
    for (const [k, a] of byKey) if (a.length > 1) dups.push({ side: "R", key: show(k), n: a.length });
    const stats = { ...st, pairs: st.same + st.diff, rowsL: L.rows.length, rowsR: R.rows.length, nullL, nullR, dupL: dups.filter(d => d.side === "L").length, dupR: dups.filter(d => d.side === "R").length };
    return { kind, li, ri, diff, dupRow, stats, dups: dups.slice(0, 500), cmp: cmp.map(c => c.name), cmpAt: cmp, kl, kr };
  }

  // Result rows of one filter (indexes into the result).
  function order(res, show) {
    if (show === "all") return res.kind.map((x, i) => i);
    const out = [], t = KIND.indexOf(show);
    for (let i = 0; i < res.kind.length; i++) if (show === "dup" ? res.dupRow[i] : res.kind[i] === t) out.push(i);
    return out;
  }
  // One result row for the grid / CSV: kind, key values, then [left, right] per compared column.
  function rowAt(L, R, res, i) {
    const l = res.li[i] >= 0 ? L.rows[res.li[i]] : null, r = res.ri[i] >= 0 ? R.rows[res.ri[i]] : null;
    const key = l ? res.kl.map(c => l[c]) : res.kr.map(c => r[c]);
    return { kind: KIND[res.kind[i]], key, vals: res.cmpAt.map(c => [l ? l[c.l] : null, r ? r[c.r] : null]), diff: res.diff[i] || [], dup: !!res.dupRow[i], line: [l ? res.li[i] + 2 : 0, r ? res.ri[i] + 2 : 0] };
  }
  const STATUS = { same: "same", diff: "diff", left: "left_only", right: "right_only" };
  function csvTable(L, R, res, o, ids) {
    const cols = ["_status", ...o.keys, ...res.cmp.flatMap(n => [n + " (L)", n + " (R)"])];
    return { cols, rows: ids.map(i => { const x = rowAt(L, R, res, i); return [STATUS[x.kind], ...x.key, ...x.vals.flat()]; }) };
  }

  // Match & Fill: every left row gets the fill columns of the FIRST right row with its key; a column the left table has is only filled where empty.
  function fill(L, R, o) {
    const { kl, kr } = keyCols(L, R, o), first = new Map();
    let dupR = 0, filled = 0;
    R.rows.forEach((r, i) => { const k = keyOf(r, kr, o); if (k == null) return; if (first.has(k)) dupR++; else first.set(k, i); });
    const isKey = n => o.keys.some(k => String(k).toLowerCase() === String(n).toLowerCase());
    const want = o.fill.length ? o.fill : R.cols.filter(n => idx(L.cols, n) < 0);
    const fc = want.filter(n => !isKey(n)).map(n => ({ n, r: idx(R.cols, n), l: idx(L.cols, n) })).filter(f => f.r >= 0);
    const cols = [...L.cols, ...fc.filter(f => f.l < 0).map(f => R.cols[f.r])], unmatched = [];
    const rows = L.rows.map((row, i) => {
      const k = keyOf(row, kl, o), hit = k == null ? undefined : first.get(k), out = row.slice();
      if (hit === undefined) unmatched.push({ line: i + 2, key: kl.map(c => row[c]).join(" | ") });
      for (const f of fc) {
        const v = hit === undefined ? null : R.rows[hit][f.r];
        if (f.l < 0) { out.push(v); if (v != null && v !== "") filled++; } else if ((out[f.l] ?? "") === "" && v != null && v !== "") { out[f.l] = v; filled++; }
      }
      return out;
    });
    return { cols, rows, filled, unmatched, dupR, added: fc.filter(f => f.l < 0).map(f => R.cols[f.r]), into: fc.filter(f => f.l >= 0).map(f => f.n) };
  }

  // Default key: the first column both tables have, preferring an id-like name.
  function guessKeys(L, R) {
    const both = L.cols.filter(c => idx(R.cols, c) >= 0);
    return [both.find(c => /(^|_)(id|key|code|no)$|id$/i.test(c)) || both[0]].filter(Boolean);
  }

  return { clean, idx, keyOf, same, compare, order, rowAt, csvTable, fill, guessKeys, SHOW, KIND };
}
const TableCmp = tableCompareFactory();
