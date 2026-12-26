// Pure: performance vs VNINDEX over 1/3/6/12 months, a 1–99 strength score for the whole market, and the strength of each sector.
const RelStrength = (() => {
  // Calendar days, the same marks as the "Hiệu suất giá" section, so both show the same number for a ticker.
  const PERIODS = [["1M", 30, 0.2], ["3M", 91, 0.4], ["6M", 182, 0.2], ["1Y", 365, 0.2]], DAY = 864e5, READY = 15 * 60 + 30;
  const iso = ms => new Date(ms).toISOString().slice(0, 10);

  // Last day whose closing prices can be final: today only from 15:30 Vietnam time.
  function lastDay(now) {
    const vn = now + 7 * 3600e3;
    return iso(vn - (Math.floor(vn / 60e3) % 1440 < READY ? DAY : 0));
  }
  // dates newest first → the session each period is measured from (undefined = history too short).
  const marks = (dates, base) => Object.fromEntries(PERIODS.map(([k, d]) => { const t = iso(Date.parse(base) - d * DAY); return [k, dates.find(x => x <= t)]; }));

  // Percentile 1–99; equal values share the middle rank.
  function percentiles(values) {
    const s = values.slice().sort((a, b) => a - b), n = s.length, first = new Map(), count = new Map();
    s.forEach((v, i) => { if (!first.has(v)) first.set(v, i); count.set(v, (count.get(v) || 0) + 1); });
    return values.map(v => n < 2 ? 50 : Math.round(1 + 98 * (first.get(v) + (count.get(v) - 1) / 2) / (n - 1)));
  }

  // rows: finfo { code, date, adClose }; index: date → VNINDEX close; values: sym → average traded value (VND).
  // A period without index or with less than half of the market is dropped as a whole; a ticker missing any remaining mark gets no score.
  function build(rows, base, at, index, values) {
    const by = new Map();
    for (const r of rows) if (r.adClose > 0 && WatchParse.isSymbol(r.code)) (by.get(r.date) || by.set(r.date, new Map()).get(r.date)).set(r.code, r.adClose);
    const now = by.get(base) || new Map(), full = now.size / 2;
    const ok = PERIODS.filter(([k]) => at[k] && index.get(base) > 0 && index.get(at[k]) > 0 && (by.get(at[k])?.size || 0) >= full);
    const idx = Object.fromEntries(ok.map(([k]) => [k, (index.get(base) / index.get(at[k]) - 1) * 100]));
    const list = [...now].map(([sym, close]) => {
      const perf = {}, rel = {};
      for (const [k] of ok) { const was = by.get(at[k]).get(sym); perf[k] = was ? (close / was - 1) * 100 : null; rel[k] = was ? perf[k] - idx[k] : null; }
      return { sym, perf, rel, value: values.get(sym) ?? null, rs: null };
    });
    const rated = ok.length ? list.filter(r => ok.every(([k]) => r.rel[k] !== null)) : [];
    percentiles(rated.map(r => ok.reduce((s, [k, , w]) => s + w * r.rel[k], 0))).forEach((p, i) => { rated[i].rs = p; });
    return { base, at, index: idx, list, rated: rated.length, periods: ok.map(p => p[0]), failed: PERIODS.filter(p => !ok.includes(p)).map(p => p[0]), weights: ok.map(([k, , w]) => [k, w]) };
  }

  function median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  const group = (m1, m3) => m3 >= 0 ? (m1 >= 0 ? "lead" : "fade") : m1 >= 0 ? "rise" : "lag";
  // Sectors with fewer than `min` tickers are left out: their median says little.
  function sectors(list, sectorOf, min = 3) {
    const m = new Map();
    for (const r of list) { const s = sectorOf(r.sym); if (s && Number.isFinite(r.rel["1M"]) && Number.isFinite(r.rel["3M"])) (m.get(s) || m.set(s, []).get(s)).push(r); }
    return [...m].filter(([, a]) => a.length >= min).map(([code, a]) => {
      const m1 = median(a.map(r => r.rel["1M"])), m3 = median(a.map(r => r.rel["3M"]));
      return { code, n: a.length, m1, m3, group: group(m1, m3) };
    }).sort((a, b) => b.m3 - a.m3);
  }

  return { PERIODS, lastDay, marks, percentiles, build, sectors };
})();
