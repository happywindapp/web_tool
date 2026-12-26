// Pure: daily P/E or P/B of an index → the chosen period, its band and where the latest value stands in it.
const IndexRange = (() => {
  const MIN_DAYS = 20;
  // Missing or non-positive values are left out, so "current" is the last usable day (asOf).
  const clean = points => points.filter(p => Number.isFinite(p.value) && p.value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.date)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  // years: 0 = everything. → { points, st, above: % of days higher than now, days, from, asOf } or null when there is too little data.
  function range(points, years) {
    const all = clean(points), last = all.at(-1);
    if (!last) return null;
    const from = years ? `${+last.date.slice(0, 4) - years}${last.date.slice(4)}` : "", v = all.filter(p => p.date >= from);
    if (v.length < MIN_DAYS) return null;
    return { points: v, st: Valuation.band(v), above: v.filter(p => p.value > last.value).length / v.length * 100, days: v.length, from: v[0].date, asOf: last.date };
  }
  return { range };
})();
