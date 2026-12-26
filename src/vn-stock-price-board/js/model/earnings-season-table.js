// Pure: quarterly net profit of the whole market vs the same quarter a year earlier, per ticker and per sector (VND).
const Earnings = (() => {
  const ENDS = ["03-31", "06-30", "09-30", "12-31"], ISO = /^\d{4}-\d{2}-\d{2}/;
  const yearBefore = q => `${+q.slice(0, 4) - 1}${q.slice(4)}`;
  const label = q => `Q${ENDS.indexOf(q.slice(5)) + 1}/${q.slice(0, 4)}`;

  // Last n quarters that ended before today, newest first.
  function quarters(today, n = 8) {
    const out = [];
    for (let y = +today.slice(0, 4); out.length < n; y--) for (let i = 3; i >= 0 && out.length < n; i--) if (`${y}-${ENDS[i]}` < today) out.push(`${y}-${ENDS[i]}`);
    return out;
  }
  // The first reports arrive ~2 weeks after the quarter ends → until then start with the quarter before.
  const current = (today, list) => list.find(q => Date.parse(today) - Date.parse(q) >= 14 * 864e5) || list[0];

  // A growth % only makes sense on a profit; losses and turnarounds get a named state instead.
  function change(now, before) {
    if (before === null || before === 0) return { growth: null, state: "" };
    if (before > 0) return now < 0 ? { growth: null, state: "toLoss" } : { growth: (now / before - 1) * 100, state: "" };
    return { growth: null, state: now > 0 ? "toProfit" : now > before ? "lessLoss" : now < before ? "moreLoss" : "" };
  }

  // raw finfo rows of quarter q and of a year earlier → one row per ticker that has reported q; a restated figure replaces the older one.
  function build(raw, q) {
    const cur = new Map(), prev = new Map(), stamp = r => String(r.modifiedDate || r.createdDate || "");
    for (const r of raw) {
      const m = r.fiscalDate === q ? cur : r.fiscalDate === yearBefore(q) ? prev : null, had = m?.get(r.code);
      if (!m || !WatchParse.isSymbol(r.code) || typeof r.numericValue !== "number" || !Number.isFinite(r.numericValue) || (had && stamp(had) >= stamp(r))) continue;
      m.set(r.code, r);
    }
    const rows = [...cur].map(([sym, r]) => {
      const before = prev.get(sym)?.numericValue ?? null;
      return { sym, profit: r.numericValue, before, updated: ISO.test(r.createdDate || "") ? r.createdDate.slice(0, 10) : "", ...change(r.numericValue, before) };
    });
    return { rows, beforeSyms: [...prev.keys()] };
  }

  // Growth and the share of improving tickers use only those with both quarters.
  function summary(rows) {
    const both = rows.filter(r => r.before !== null), sum = k => both.reduce((s, r) => s + r[k], 0), now = sum("profit"), before = sum("before");
    return { n: rows.length, both: both.length, profit: rows.reduce((s, r) => s + r.profit, 0), ...change(now, both.length ? before : null), better: both.length ? both.filter(r => r.profit > r.before).length / both.length * 100 : null };
  }
  // sectorOf: sym → sector code or "" (left out); largest profit first.
  function sectors(rows, sectorOf) {
    const m = new Map();
    for (const r of rows) { const s = sectorOf(r.sym); if (s) (m.get(s) || m.set(s, []).get(s)).push(r); }
    return [...m].map(([code, list]) => ({ code, ...summary(list) })).sort((a, b) => b.profit - a.profit);
  }

  // Missing values stay last in both directions.
  function sort(rows, val, dir) {
    return rows.map(r => [val(r) ?? null, r]).sort(([a, x], [b, y]) => a === null || b === null ? (a === b ? (x.sym < y.sym ? -1 : 1) : a === null ? 1 : -1) : a < b ? -dir : a > b ? dir : x.sym < y.sym ? -1 : 1).map(x => x[1]);
  }

  return { quarters, current, yearBefore, label, build, summary, sectors, sort };
})();
