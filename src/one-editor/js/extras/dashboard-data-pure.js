// Dashboard data, pure (node test): one table + shared filters → the numbers of each chart. Totals always come from every filtered row; folding ("other") and sampling only change what is drawn and are reported.
const DashData = (() => {
  const TYPES = ["bar", "line", "pie", "scatter", "table"], AGG = ["count", "sum", "avg", "min", "max"], OPS = ["eq", "ne", "has", "gt", "ge", "lt", "le", "empty", "filled"], SORT = ["value", "label", "source"], BARE = ["empty", "filled"];
  const MAX = { charts: 12, filters: 10, series: 7, scatter: 3, slices: 7, bars: 40, line: 500, dots: 2000, table: 500 }, OTHER = "\u0001other", DAY = 86400000;
  const str = (v, n = 200) => typeof v === "string" ? v.slice(0, n) : "", has = (l, v, d) => l.includes(v) ? v : d, text = v => v == null ? "" : String(v);
  const NUM = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  const num = v => { const x = typeof v === "number" ? v : v == null || !NUM.test(String(v).trim()) ? NaN : +String(v).trim(); return isFinite(x) ? x : NaN; };
  const blank = v => v == null || String(v).trim() === "";
  // The clock time as written: an offset must not move a row to another day.
  const date = v => { const r = ReconNorm.date(text(v).trim().replace(/(\d)\s*(?:Z|[+-]\d{2}:?\d{2})$/i, (m, d, at, s) => /:\d/.test(s.slice(0, at + 1)) ? d : m), "dmy"); return r ? r.t : NaN; };
  // Ids longer than a double can hold are names, not amounts.
  const exact = v => { const x = num(v); return !isNaN(x) && (Number.isSafeInteger(x) || !Number.isInteger(x)); };

  function clean(o) {
    const l = (a, max) => (Array.isArray(a) ? a : []).filter(x => x && typeof x === "object").slice(0, max);
    return { v: 1, set: o?.set === true, filters: l(o?.filters, MAX.filters).map(f => ({ col: str(f.col), op: has(OPS, f.op, "eq"), v: str(f.v) })),
      charts: l(o?.charts, MAX.charts).map(c => ({ title: str(c.title, 100), type: has(TYPES, c.type, "bar"), x: str(c.x), y: str(c.y), g: str(c.g), agg: has(AGG, c.agg, "count"), sort: has(SORT, c.sort, "value") })) };
  }

  // Columns a chart or filter names that the table does not have.
  function missing(t, x) { return [x.col, x.x, x.y, x.g].filter((c, i, l) => c && t.cols.indexOf(c) < 0 && l.indexOf(c) === i); }

  const isLive = (t, f) => !!f.col && (BARE.includes(f.op) || f.v !== "") && t.cols.includes(f.col);
  // → row indexes; a filter on a missing column is left out and named, an ordering filter compares numbers, else dates, else nothing matches.
  function filter(t, filters) {
    const gone = [], live = filters.filter(f => f.col && (BARE.includes(f.op) || f.v !== "") && (t.cols.includes(f.col) || (gone.push(f.col), false)));
    const tests = live.map(f => {
      const i = t.cols.indexOf(f.col), n = num(f.v), d = isNaN(n) ? date(f.v) : NaN, low = f.v.trim().toLowerCase(), order = { gt: (a, b) => a > b, ge: (a, b) => a >= b, lt: (a, b) => a < b, le: (a, b) => a <= b }[f.op];
      const same = v => !blank(v) && (text(v).trim().toLowerCase() === low || (!isNaN(n) && num(v) === n));
      switch (f.op) {
        case "empty": return r => blank(r[i]);
        case "filled": return r => !blank(r[i]);
        case "eq": return r => same(r[i]);
        case "ne": return r => !same(r[i]);
        case "has": return r => text(r[i]).toLowerCase().includes(low);
        default: return r => { const a = isNaN(n) ? date(r[i]) : num(r[i]), b = isNaN(n) ? d : n; return !isNaN(a) && !isNaN(b) && order(a, b); };
      }
    });
    const idx = [];
    t.rows.forEach((r, i) => { if (tests.every(f => f(r))) idx.push(i); });
    return { idx, gone };
  }

  // What the values of a column are, blanks aside: number / date when ≥ 80 % are (the rest is reported), else text.
  function kind(t, i, rows = t.rows) {
    let n = 0, a = 0, d = 0;
    for (const r of rows) if (!blank(r[i])) { n++; if (exact(r[i])) a++; else if (!isNaN(date(r[i]))) d++; }
    return !n ? "text" : a >= n * 0.8 ? "number" : d >= n * 0.8 ? "date" : "text";
  }

  // Series / slice names in a fixed order from the whole table, so a filter never recolours what is left.
  function names(t, i, max) {
    const n = new Map();
    for (const r of t.rows) { const k = text(r[i]); n.set(k, (n.get(k) || 0) + 1); }
    const l = [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    return l.length <= max ? { keep: l, other: false } : { keep: l.slice(0, max), other: true };
  }

  // → { type, x: { kind }, series: [{ k, slot }], points: [{ k, v: [value per series] }], total, rows, notes: [{ code, n }], error }.
  function chart(t, idx, c) {
    const gone = missing(t, c), notes = [], note = (code, n, x) => { if (n) notes.push({ code, n, ...x }); };
    if (gone.length) return { type: c.type, error: "missing", gone };
    if (!c.x) return { type: c.type, error: "nox" };
    if (c.type === "scatter" ? !c.y : c.agg !== "count" && !c.y) return { type: c.type, error: "noy" };
    if (!idx.length) return { type: c.type, error: "norows" };
    if (c.type === "scatter") return scatter(t, idx, c, note, notes);
    const xi = t.cols.indexOf(c.x), gi = c.g && c.type !== "pie" ? t.cols.indexOf(c.g) : -1, S = gi < 0 ? { keep: [""], other: false } : c.type === "table" ? { keep: names(t, gi, 50).keep, other: names(t, gi, 50).other } : names(t, gi, MAX.series);
    const series = [...S.keep.map((k, i) => ({ k, slot: i })), ...(S.other ? [{ k: OTHER, slot: -1 }] : [])], known = new Set(S.keep);
    const xk = c.type === "line" ? kind(t, xi, idx.map(i => t.rows[i])) : "text", at = v => xk === "number" ? num(v) : date(v);
    let bad = 0;
    const used = [];
    for (const i of idx) { const r = t.rows[i]; if (xk !== "text" && isNaN(at(r[xi]))) { bad++; continue; } used.push(r); }
    note(xk === "date" ? "baddate" : "badx", bad);
    const group = r => gi < 0 ? "" : known.has(text(r[gi])) ? text(r[gi]) : OTHER, yi = c.y ? t.cols.indexOf(c.y) : -1;
    const pivot = key => { const P = TableOps.pivot({ cols: ["x", "g", "y"], rows: used.map(r => [key(r), group(r), yi < 0 ? 1 : r[yi]]) }, { row: "x", col: "g", val: "y", agg: c.agg }), col = series.map(s => P.keys.indexOf(s.k)); return { P, points: P.rows.map(r => ({ k: r[0], v: col.map(j => j < 0 ? null : r[j + 1]) })) }; };
    let { P, points } = pivot(r => xk === "text" ? text(r[xi]) : String(at(r[xi])));
    note("notnum", P.skipped);
    if (yi >= 0) note("blank", P.blank);
    // The value over everything, by the same rule as the chart.
    const all = TableOps.pivot({ cols: ["x", "y"], rows: used.map(r => ["", yi < 0 ? 1 : r[yi]]) }, { row: "x", one: true, val: "y", agg: c.agg }), total = all.rows[0]?.[1] ?? null, size = p => p.v.reduce((a, v) => a + Math.abs(v ?? 0), 0);
    if (xk !== "text") {
      points = points.map(p => ({ ...p, at: +p.k, k: xk === "date" ? new Date(+p.k).toISOString().replace(/T00:00:00\.000Z$/, "").slice(0, 16).replace("T", " ") : p.k })).sort((a, b) => a.at - b.at);
      if (xk === "date" && points.length > 2) { const days = new Set(points.map(p => Math.floor(p.at / DAY))), span = Math.floor(points[points.length - 1].at / DAY) - Math.floor(points[0].at / DAY) + 1; if (span <= 3660) note("gaps", span - days.size); }
    } else if (c.sort === "label" || (c.type === "line" && c.sort === "value")) points.sort((a, b) => a.k.localeCompare(b.k, undefined, { numeric: true }));
    else if (c.sort === "value") points.sort((a, b) => size(b) - size(a));
    const cap = { bar: MAX.bars, pie: MAX.slices, line: MAX.line, table: MAX.table }[c.type], full = points;
    if (points.length > cap) {
      if (c.type === "table") { points = points.slice(0, cap); note("cut", full.length, { shown: cap }); }
      else if (c.type === "line") { const step = (full.length - 1) / (cap - 1); points = Array.from({ length: cap }, (_, i) => full[Math.round(i * step)]); note("sampled", full.length, { shown: cap }); }
      else { const keep = new Set(points.slice().sort((a, b) => size(b) - size(a)).slice(0, cap - (c.type === "pie" ? 0 : 1)).map(p => p.k)), r2 = pivot(r => keep.has(text(r[xi])) ? text(r[xi]) : OTHER), by = new Map(r2.points.map(p => [p.k, p])); points = [...full.filter(p => keep.has(p.k)), by.get(OTHER)]; note("folded", full.length - keep.size); }
    }
    let error = "";
    if (c.type === "pie") {
      const order = names(t, xi, MAX.slices).keep;
      points = points.map(p => ({ ...p, slot: p.k === OTHER ? -1 : order.indexOf(p.k) }));
      const free = Array.from({ length: MAX.slices }, (_, i) => i).filter(i => !points.some(p => p.slot === i));
      for (const p of points) if (p.slot < 0 && p.k !== OTHER) p.slot = free.shift() ?? -1;
      if (points.some(p => p.v[0] < 0)) error = "negative"; else if (!points.some(p => p.v[0] > 0)) error = "zero";
    }
    return { type: c.type, xk, series, points, total, rows: used.length, notes, error };
  }

  function scatter(t, idx, c, note, notes) {
    const [xi, yi, gi] = [c.x, c.y, c.g].map(n => t.cols.indexOf(n)), S = gi < 0 ? { keep: [""], other: false } : names(t, gi, MAX.scatter), all = [];
    let bad = 0;
    for (const i of idx) { const r = t.rows[i], x = num(r[xi]), y = num(r[yi]); if (isNaN(x) || isNaN(y)) { bad++; continue; } const s = gi < 0 ? 0 : S.keep.indexOf(text(r[gi])); all.push({ x, y, s: s < 0 ? S.keep.length : s, row: i }); }
    note("notnum", bad);
    const step = all.length / MAX.dots, dots = step > 1 ? Array.from({ length: MAX.dots }, (_, i) => all[Math.floor(i * step)]) : all;
    if (step > 1) note("sampled", all.length, { shown: MAX.dots });
    return { type: "scatter", series: [...S.keep.map((k, i) => ({ k, slot: i })), ...(S.other ? [{ k: OTHER, slot: -1 }] : [])], dots, points: [], rows: all.length, notes, error: all.length ? "" : "nonum" };
  }

  // Source rows behind one mark: x key of a point (as shown) + series key.
  function rowsOf(t, idx, c, r, p, s) {
    const xi = t.cols.indexOf(c.x), gi = c.g && c.type !== "pie" ? t.cols.indexOf(c.g) : -1, own = new Set(r.points.map(q => q.k)), known = new Set(r.series.map(q => q.k));
    return idx.filter(i => {
      const row = t.rows[i], k = text(row[xi]), g = gi < 0 ? "" : text(row[gi]);
      if (gi >= 0 && s !== undefined && (s === OTHER ? known.has(g) : g !== s)) return false;
      return p.at !== undefined ? (r.xk === "number" ? num(k) : date(k)) === p.at : p.k === OTHER ? !own.has(k) : k === p.k;
    });
  }

  // First charts of a table: over time when there is a date, by the text column with the fewest values, and its table.
  function guess(t) {
    const ks = t.cols.map((c, i) => kind(t, i, t.rows.slice(0, 500))), uniq = i => new Set(t.rows.slice(0, 5000).map(r => text(r[i]))).size, id = c => /(^|[_ ])(id|key|code|no)$|id$/i.test(c);
    const n = t.cols.findIndex((c, i) => ks[i] === "number" && !id(c)), d = ks.indexOf("date"), cats = t.cols.map((c, i) => i).filter(i => ks[i] === "text" && uniq(i) > 1).sort((a, b) => uniq(a) - uniq(b)), y = n < 0 ? "" : t.cols[n], agg = n < 0 ? "count" : "sum", x = t.cols[cats[0] ?? 0] || "", charts = [];
    if (d >= 0) charts.push({ type: "line", x: t.cols[d], y, agg, g: cats.length && uniq(cats[0]) <= 4 ? t.cols[cats[0]] : "" });
    charts.push({ type: "bar", x: t.cols[cats[cats.length > 1 ? 1 : 0] ?? 0] || "", y, agg }, { type: "table", x, y, agg });
    return clean({ charts });
  }

  // Chart numbers as a table: header + rows; label(k) names empty and "other".
  function rowsTable(r, c, label) {
    if (r.type === "scatter") return [[c.x, c.y, ...(c.g ? [c.g] : [])], ...r.dots.map(p => [p.x, p.y, ...(c.g ? [label(r.series[p.s].k)] : [])])];
    const measure = c.agg === "count" && !c.y ? "count" : c.agg + "(" + c.y + ")";
    return [[c.x, ...r.series.map(s => c.g && c.type !== "pie" ? label(s.k) : measure)], ...r.points.map(p => [label(p.k), ...p.v])];
  }

  return { TYPES, AGG, OPS, SORT, BARE, MAX, OTHER, clean, missing, isLive, filter, chart, rowsOf, guess, rowsTable, kind, num, date };
})();
