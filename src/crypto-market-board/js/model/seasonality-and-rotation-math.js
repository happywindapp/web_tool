// Pure seasonality, pair-ratio OHLC, and Relative Rotation Graph (RRG vs BTC) calculations.
const SeasonRrg = (() => {
  const mean = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  const median = arr => {
    if (!arr.length) return null;
    const s = arr.slice().sort((a, b) => a - b), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const std = (arr, m) => {
    if (arr.length < 2) return 0;
    const v = arr.reduce((t, x) => t + (x - m) * (x - m), 0) / arr.length;
    return Math.sqrt(v);
  };

  // Daily bars [{ time (s), open, close }] oldest first → monthly & quarterly % returns table.
  function monthlyReturns(bars) {
    const list = (bars || []).filter(b => b && b.time > 0 && b.close > 0).slice().sort((a, b) => a.time - b.time);
    if (list.length < 2) return null;
    const buckets = new Map();
    for (const b of list) {
      const d = new Date(b.time * 1000), y = d.getUTCFullYear(), m = d.getUTCMonth(), k = `${y}-${m}`;
      const cur = buckets.get(k);
      if (!cur) buckets.set(k, { y, m, open: b.open > 0 ? b.open : b.close, close: b.close });
      else cur.close = b.close;
    }
    const years = [...new Set([...buckets.values()].map(x => x.y))].sort((a, b) => b - a);
    const cells = new Map(), quarters = new Map(), yearTotal = new Map();
    const byMonth = Array.from({ length: 12 }, () => []);
    for (const [k, b] of buckets) {
      const pct = (b.close / b.open - 1) * 100;
      cells.set(k, pct);
      byMonth[b.m].push(pct);
    }
    for (const y of years) {
      let yProd = 1, yHas = false;
      for (let q = 0; q < 4; q++) {
        let qProd = 1, qHas = false;
        for (let m = q * 3; m < q * 3 + 3; m++) {
          const v = cells.get(`${y}-${m}`);
          if (v != null) { qProd *= 1 + v / 100; qHas = true; yProd *= 1 + v / 100; yHas = true; }
        }
        if (qHas) quarters.set(`${y}-Q${q + 1}`, (qProd - 1) * 100);
      }
      if (yHas) yearTotal.set(y, (yProd - 1) * 100);
    }
    return { years, cells, quarters, yearTotal, monthAvg: byMonth.map(mean), monthMed: byMonth.map(median) };
  }

  // Build synthetic OHLC bars for pair A / B on matching timestamps (no look-ahead distortion on high/low).
  function ratioBars(barsA, barsB) {
    if (!Array.isArray(barsA) || !Array.isArray(barsB)) return [];
    const mapB = new Map(barsB.filter(b => b && b.close > 0).map(b => [b.time, b]));
    const out = [];
    for (const a of barsA) {
      const b = mapB.get(a.time);
      if (!b || !(a.close > 0) || !(b.open > 0) || !(b.high > 0) || !(b.low > 0)) continue;
      const o = a.open / b.open, c = a.close / b.close, h = Math.max(o, c, a.high / b.high), l = Math.min(o, c, a.low / b.low);
      out.push({ time: a.time, open: o, high: h, low: l, close: c, volume: a.volume || 0 });
    }
    return out;
  }

  // Relative Rotation Graph (JdK-style normalized RS-Ratio & RS-Momentum) vs benchmark (default BTC).
  // seriesMap: { SYM: [{ time, close }] }, syms: list to plot.
  function computeRrg(seriesMap, syms, bench = "BTC", tail = 5, step = 5) {
    const bBars = seriesMap && seriesMap[bench];
    if (!bBars || bBars.length < 30) return null;
    const bMap = new Map(bBars.filter(b => b.close > 0).map(b => [b.time, b.close]));
    const win = 14, momWin = 10, items = [];

    for (const sym of syms) {
      if (sym === bench || !seriesMap[sym]) continue;
      const rs = [];
      for (const bar of seriesMap[sym]) {
        const bc = bMap.get(bar.time);
        if (bc > 0 && bar.close > 0) rs.push({ time: bar.time, v: bar.close / bc });
      }
      if (rs.length < win + momWin + step) continue;
      const rawRatio = [];
      for (let i = win - 1; i < rs.length; i++) {
        const slice = rs.slice(i - win + 1, i + 1).map(x => x.v), m = mean(slice), sd = std(slice, m);
        rawRatio.push({ time: rs[i].time, v: sd > 0 ? 100 + (rs[i].v - m) / sd * 2.5 : 100 });
      }
      const pts = [];
      for (let i = momWin - 1; i < rawRatio.length; i++) {
        const cur = rawRatio[i].v, prev = rawRatio[i - momWin + 1].v;
        const slice = rawRatio.slice(i - momWin + 1, i + 1).map(x => x.v), m = mean(slice), sd = std(slice, m);
        const mom = sd > 0 ? 100 + ((cur - prev) / (sd || 1)) * 1.5 : 100;
        pts.push({ time: rawRatio[i].time, x: Math.max(92, Math.min(108, cur)), y: Math.max(92, Math.min(108, mom)) });
      }
      if (!pts.length) continue;
      const trail = [];
      for (let k = tail - 1; k >= 0; k--) {
        const idx = pts.length - 1 - k * step;
        if (idx >= 0) trail.push(pts[idx]);
      }
      const head = trail.at(-1);
      const quad = head.x >= 100 ? (head.y >= 100 ? "leading" : "weakening") : (head.y >= 100 ? "improving" : "lagging");
      items.push({ sym, x: head.x, y: head.y, quad, trail });
    }
    return items.length ? { bench, items } : null;
  }

  return { monthlyReturns, ratioBars, computeRrg };
})();
