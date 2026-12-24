// Reconciliation, part 2, pure (also runs in the Worker): two tables → groups by key; every source row is in exactly one group, a group is match / within / diff / left / right / check. 1:1 pairs unique keys only; "group" adds up each side of a key (no search for combinations).
function reconFactory(N) {
  const MAX_COLS = 40, ST = ["match", "within", "diff", "left", "right", "check"], SHOW = ["all", ...ST], MODES = ["one", "group"], AGG = ["same", "sum", "count"], SEP = "\u0001", ZERO = { n: 0n, s: 0 };
  const has = (l, v, d) => l.includes(v) ? v : d, name = v => typeof v === "string" ? v.slice(0, 200) : "";
  const tolOf = v => { const t = String(v ?? "").trim().replace(",", "."); return /^\d{1,20}(?:\.\d{1,12})?$/.test(t) ? t : null; };
  const isNum = c => c.kind === "number" || c.kind === "money";

  const side = s => ({ num: s?.num === "," ? "," : ".", date: s?.date === "mdy" ? "mdy" : "dmy" });
  const unit = u => [0, 3, 6, 9].includes(+u) ? +u : 0;
  function clean(o) {
    const pairs = (l, max) => (Array.isArray(l) ? l : []).filter(x => x && typeof x === "object" && name(x.l) && name(x.r)).slice(0, max);
    return { v: 1, right: typeof o?.right === "string" ? o.right.slice(0, 300) : "", mode: has(MODES, o?.mode, "one"), L: side(o?.L), R: side(o?.R), show: has(SHOW, o?.show, "all"), set: o?.set === true,
      keys: pairs(o?.keys, 10).map(k => ({ l: name(k.l), r: name(k.r), kind: has(["text", "number", "date"], k.kind, "text"), ci: k.ci === true })),
      cols: pairs(o?.cols, MAX_COLS).map(c => ({ l: name(c.l), r: name(c.r), kind: has(N.KINDS, c.kind, "text"), agg: has(AGG, c.agg, "same"), tol: tolOf(c.tol) ?? "0", ul: unit(c.ul), ur: unit(c.ur), ci: c.ci === true, map: typeof c.map === "string" ? c.map.slice(0, 2000) : "" })) };
  }
  // What is kept under a name / checked when used again: no right-hand tab, no data.
  const config = o => { const { right, show, ...c } = clean(o); return c; };

  const at = (t, n) => t.cols.indexOf(n);
  function missing(L, R, o) {
    const out = [];
    for (const x of [...o.keys, ...o.cols]) { if (at(L, x.l) < 0) out.push({ side: "L", col: x.l }); if (at(R, x.r) < 0) out.push({ side: "R", col: x.r }); }
    return out.filter((x, i) => out.findIndex(y => y.side === x.side && y.col === x.col) === i);
  }

  // First guess: an id-like shared column as the key, numbers and dates by their first 200 values.
  function guess(L, R) {
    const o = clean({}), low = s => String(s).toLowerCase(), both = L.cols.map(l => ({ l, r: R.cols.find(r => r === l) ?? R.cols.find(r => low(r) === low(l)) })).filter(x => x.r !== undefined);
    const key = both.find(x => /(^|[_ ])(id|key|code|no|ref)$|id$/i.test(x.l)) || both[0];
    const vals = (t, c) => { const i = at(t, c); return t.rows.slice(0, 200).map(r => r[i]).filter(v => v != null && String(v).trim() !== "").map(String); };
    for (const [s, t] of [["L", L], ["R", R]]) {
      const all = t.cols.flatMap(c => vals(t, c));
      if (all.some(v => /^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$|^-?\d{1,3}(\.\d{3})+,\d+$|^-?\d+,\d{1,2}$/.test(v.trim())) && !all.some(v => /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v.trim()))) o[s].num = ",";
      if (all.some(v => /^\d{1,2}\/(1[3-9]|2\d|3[01])\/\d{4}/.test(v)) && !all.some(v => /^(1[3-9]|2\d|3[01])\/\d{1,2}\/\d{4}/.test(v))) o[s].date = "mdy";
    }
    if (key) o.keys = [{ ...key, kind: "text", ci: false }];
    o.cols = both.filter(x => x !== key).slice(0, MAX_COLS).map(x => {
      const a = vals(L, x.l), b = vals(R, x.r), all = kind => a.length + b.length > 0 && a.every(v => N.cell(v, { kind }, o.L).k === "ok") && b.every(v => N.cell(v, { kind }, o.R).k === "ok");
      const zeros = (t, c) => { const i = at(t, c); return t.rows.some(r => /^\s*0\d/.test(r[i] ?? "")); }, code = zeros(L, x.l) || zeros(R, x.r), kind = !code && all("number") ? "number" : !code && all("money") ? "money" : all("date") ? "date" : /status|state|trạng thái/i.test(x.l) ? "status" : "text";
      return { ...x, kind, agg: kind === "number" || kind === "money" ? "sum" : "same", tol: "0", ul: 0, ur: 0, ci: false, map: "" };
    });
    return clean(o);
  }

  // Columns of each side that no key and no compared column uses.
  const unused = (L, R, o) => { const left = (t, k) => { const s = new Set([...o.keys, ...o.cols].map(x => x[k])); return t.cols.filter(c => !s.has(c)); }; return { L: left(L, "l"), R: left(R, "r") }; };
  // Number columns where "1,234" / "1.234" can be read both ways and no other value settles it.
  function doubtful(L, R, o) {
    const out = [];
    for (const c of o.cols.filter(isNum)) for (const [s, t, n] of [["L", L, c.l], ["R", R, c.r]]) {
      const i = at(t, n);
      let both = 0, sure = false;
      for (const r of t.rows) { const v = String(r[i] ?? "").replace(/[^\d.,]/g, ""); if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(v)) both++; else if (/[.,]\d/.test(v)) { sure = true; break; } }
      if (both && !sure) out.push({ side: s, col: n });
    }
    return out;
  }

  function plan(L, R, o) {
    const cols = o.cols.map(c => ({ ...c, li: at(L, c.l), ri: at(R, c.r), T: N.decimal(c.tol, ".").d, L: { kind: c.kind, ci: c.ci, unit: c.ul, map: c.kind === "status" ? N.statusMap(c.map) : null }, R: { kind: c.kind, ci: c.ci, unit: c.ur, map: c.kind === "status" ? N.statusMap(c.map) : null } }));
    return { o, cols, keys: o.keys.map(k => ({ ...k, li: at(L, k.l), ri: at(R, k.r) })) };
  }

  // One side of one group: the values of a column → { k: ok | empty | bad | mixed | partial, … }.
  function gather(cells, c, mode) {
    const agg = mode === "group" ? c.agg : "same";
    if (agg === "count") { const n = cells.filter(x => x.k !== "empty").length; return { k: "ok", s: String(n), sums: new Map([["", { n: BigInt(n), s: 0 }]]) }; }
    if (cells.some(x => x.k === "bad")) return { k: "bad", s: cells.find(x => x.k === "bad").s };
    const full = cells.filter(x => x.k === "ok");
    if (!full.length) return { k: "empty", s: "" };
    if (agg === "sum" && isNum(c)) {
      if (full.length < cells.length) return { k: "partial", s: "" };
      const sums = new Map();
      for (const x of full) sums.set(x.cur, N.add(sums.get(x.cur) || ZERO, x.d));
      return { k: "ok", s: money(sums), sums };
    }
    if (full.length < cells.length || full.some(x => x.s !== full[0].s)) return { k: "mixed", s: [...new Set(cells.map(x => x.s || "∅"))].slice(0, 3).join(" | ") };
    return { k: "ok", s: full[0].s, t: full[0].t, sums: isNum(c) ? new Map([[full[0].cur, full[0].d]]) : null };
  }
  const money = m => [...m].map(([c, d]) => N.str(d) + (c ? " " + c : "")).join("; ");

  // → { f: 0 same | 1 within | 2 different | 3 to check, why, diff }
  function versus(a, b, c, mode) {
    for (const [x, s] of [[a, "L"], [b, "R"]]) if (x.k === "bad" || x.k === "mixed" || x.k === "partial") return { f: 3, why: x.k + s, diff: "" };
    if (a.k === "empty" || b.k === "empty") return a.k === b.k ? { f: 0, why: "", diff: "" } : { f: 2, why: "empty" + (a.k === "empty" ? "L" : "R"), diff: "" };
    if (a.sums && b.sums) {
      const cur = [...new Set([...a.sums.keys(), ...b.sums.keys()])];
      if (cur.length > 1 && cur.includes("")) return { f: 3, why: "currency", diff: "" };
      let f = 0;
      const out = [];
      for (const k of cur) {
        const x = a.sums.get(k), y = b.sums.get(k), d = N.sub(y || ZERO, x || ZERO);
        if (d.n === 0n && x && y) continue;
        out.push((d.n > 0n ? "+" : "") + N.str(d) + (k ? " " + k : ""));
        f = Math.max(f, x && y && N.within(d, c.T) ? 1 : 2);
      }
      return { f, why: f === 2 && cur.length > 1 ? "cur2" : "", diff: out.join("; ") };
    }
    if (a.t !== undefined && b.t !== undefined) {
      const u = c.kind === "date" ? N.DAY : 1000, d = (b.t - a.t) / u;
      return { f: d === 0 ? 0 : N.within({ n: BigInt(d), s: 0 }, c.T) ? 1 : 2, why: "", diff: d === 0 ? "" : (d > 0 ? "+" : "") + d + (u === 1000 ? "s" : "d") };
    }
    return { f: a.s === b.s ? 0 : 2, why: "", diff: "" };
  }

  function keyOf(row, keys, s, sd) {
    let out = "";
    for (const k of keys) {
      const x = N.cell(row[s === "L" ? k.li : k.ri], k, sd);
      if (x.k !== "ok") return { why: x.k === "bad" ? "keybad" : "keyempty" };
      out += (out ? SEP : "") + x.s;
    }
    return { k: out };
  }

  // Cells of a group: per column [left cells], [right cells], what they come to, the verdict.
  function evaluate(L, R, p, g) {
    const { o } = p;
    let worst = 0, why = g.why || "";
    const cols = p.cols.map(c => {
      const l = g.l.map(i => N.cell(L.rows[i][c.li], c.L, o.L)), r = g.r.map(i => N.cell(R.rows[i][c.ri], c.R, o.R)), x = { l, r, a: gather(l, c, o.mode), b: gather(r, c, o.mode), v: null };
      if (!g.why && l.length && r.length) { x.v = versus(x.a, x.b, c, o.mode); if (x.v.f > worst) { worst = x.v.f; if (worst === 3) why = x.v.why; } }
      return x;
    });
    return { st: why ? "check" : !g.r.length ? "left" : !g.l.length ? "right" : ["match", "within", "diff", "check"][worst], why, cols };
  }

  function run(L, R, o, progress) {
    const p = plan(L, R, o), groups = [], byKey = new Map();
    for (const [s, t] of [["l", L], ["r", R]]) t.rows.forEach((row, i) => {
      const S = s.toUpperCase(), x = keyOf(row, p.keys, S, o[S]);
      if (x.why) { groups.push({ l: [], r: [], [s]: [i], why: x.why }); return; }
      let g = byKey.get(x.k);
      if (!g) { byKey.set(x.k, g = { l: [], r: [], why: "" }); groups.push(g); }
      g[s].push(i);
    });
    const zero = () => Object.fromEntries(ST.map(s => [s, 0])), stats = { groups: zero(), L: zero(), R: zero(), rowsL: L.rows.length, rowsR: R.rows.length };
    const totals = p.cols.map((c, i) => isNum(c) ? { i, name: c.l === c.r ? c.l : c.l + " / " + c.r, L: {}, R: {} } : null).filter(Boolean), fixes = new Map();
    const step = Math.max(1000, Math.floor(groups.length / 100));
    groups.forEach((g, n) => {
      if (n % step === 0) progress?.(n / groups.length);
      if (o.mode === "one" && !g.why && (g.l.length > 1 || g.r.length > 1)) g.why = "keydup";
      const e = evaluate(L, R, p, g);
      g.st = e.st; g.why = e.why;
      stats.groups[e.st]++; stats.L[e.st] += g.l.length; stats.R[e.st] += g.r.length;
      e.cols.forEach((x, i) => { for (const [S, cells, idx] of [["L", x.l, g.l], ["R", x.r, g.r]]) cells.forEach((y, j) => { if (y.fix) note(S, i, y.fix, idx[j]); }); });
      for (const t of totals) for (const S of ["L", "R"]) {
        const b = t[S][e.st] ||= { sum: {}, bad: 0, empty: 0 };
        for (const y of e.cols[t.i][S.toLowerCase()]) if (y.k === "ok") b.sum[y.cur] = N.add(b.sum[y.cur] || ZERO, y.d); else b[y.k]++;
      }
    });
    function note(S, i, code, row) { const k = S + i + code, f = fixes.get(k); if (!f) fixes.set(k, { side: S, col: S === "L" ? p.cols[i].l : p.cols[i].r, code, n: 1, row: row + 1 }); else { f.n++; if (row + 1 < f.row) f.row = row + 1; } }
    p.keys.forEach(k => { for (const [S, t, i] of [["L", L, k.li], ["R", R, k.ri]]) { let n = 0, first = 0, code = ""; t.rows.forEach((r, j) => { const f = N.cell(r[i], k, o[S]).fix; if (f) { if (!n++) { first = j + 1; code = f; } } }); if (n) fixes.set(S + "k" + i, { side: S, col: S === "L" ? k.l : k.r, code, n, row: first }); } });
    for (const t of totals) for (const S of ["L", "R"]) {
      const all = { sum: {}, bad: 0, empty: 0 };
      for (const b of Object.values(t[S])) { for (const [c, d] of Object.entries(b.sum)) all.sum[c] = N.add(all.sum[c] || ZERO, d); all.bad += b.bad; all.empty += b.empty; }
      t[S].all = all;
      for (const b of Object.values(t[S])) b.sum = Object.entries(b.sum).map(([c, d]) => N.str(d) + (c ? " " + c : "")).join("; ");
    }
    return { p, groups, stats, totals, fixes: [...fixes.values()] };
  }

  const order = (res, show) => { const out = []; res.groups.forEach((g, i) => { if (show === "all" || g.st === show) out.push(i); }); return out; };
  // Problems first in "all": to check, different, one side only, within, match.
  const RANK = { check: 0, diff: 1, left: 2, right: 3, within: 4, match: 5 };
  const sorted = (res, show) => { const l = order(res, show); return show === "all" ? l.sort((a, b) => RANK[res.groups[a].st] - RANK[res.groups[b].st] || a - b) : l; };

  const keyCells = (L, R, p, g) => p.keys.map(k => g.l.length ? L.rows[g.l[0]][k.li] : R.rows[g.r[0]][k.ri]);
  function groupAt(L, R, res, i) {
    const g = res.groups[i], e = evaluate(L, R, res.p, g.why && g.st === "check" ? { ...g, why: g.why.startsWith("key") ? g.why : "" } : g);
    return { i, st: g.st, why: g.why, nl: g.l.length, nr: g.r.length, key: keyCells(L, R, res.p, g), cols: e.cols.map(x => ({ a: g.l.length ? x.a.s : "", b: g.r.length ? x.b.s : "", ak: g.l.length ? x.a.k : "none", bk: g.r.length ? x.b.k : "none", f: x.v ? x.v.f : -1, why: x.v?.why || "", diff: x.v?.diff || "" })) };
  }
  // The source rows of a group, written value next to the normalised one.
  function rowsAt(L, R, res, i, max = Infinity) {
    const g = res.groups[i], { p } = res, out = [];
    for (const [S, idx, t] of [["L", g.l, L], ["R", g.r, R]]) for (const j of idx) {
      if (out.length >= max) break;
      const f = S === "L" ? "li" : "ri", one = (raw, x) => [raw, x.k === "bad" ? null : x.s, x.k];
      out.push({ side: S, row: j + 1, key: p.keys.map(k => one(t.rows[j][k[f]], N.cell(t.rows[j][k[f]], k, p.o[S]))), cols: p.cols.map(c => one(t.rows[j][c[f]], N.cell(t.rows[j][c[f]], c[S], p.o[S]))) });
    }
    return out;
  }

  // CSV texts of one filter; put = CsvSafe.row (formula guard).
  function csv(L, R, res, show, kind, put, max = Infinity) {
    const { p } = res, ids = order(res, show).slice(0, max), nm = c => c.l === c.r ? c.l : c.l + "/" + c.r, out = [];
    if (kind === "detail") {
      out.push(put(["_group", "_status", "_reason", "_side", "_row", ...[...p.keys, ...p.cols].flatMap(c => [nm(c), nm(c) + " (normalized)"])]));
      for (const i of ids) { const g = res.groups[i]; for (const r of rowsAt(L, R, res, i)) out.push(put([i + 1, g.st, g.why, r.side === "L" ? "left" : "right", r.row, ...[...r.key, ...r.cols].flatMap(([raw, s]) => [raw, s])])); }
    } else {
      out.push(put(["_group", "_status", "_reason", "_rows_left", "_rows_right", ...p.keys.map(nm), ...p.cols.flatMap(c => [nm(c) + " (L)", nm(c) + " (R)", nm(c) + " (R-L)"])]));
      for (const i of ids) { const g = groupAt(L, R, res, i); out.push(put([i + 1, g.st, g.why, g.nl, g.nr, ...g.key, ...g.cols.flatMap(c => [c.a, c.b, c.diff])])); }
    }
    return out;
  }

  return { MAX_COLS, unused, doubtful, ST, SHOW, MODES, AGG, clean, config, missing, guess, run, order, sorted, groupAt, rowsAt, csv, tolOf, isNum };
}
const Recon = reconFactory(ReconNorm);
