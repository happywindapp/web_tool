// Pure: forward returns 5 / 20 / 60 days after each of the 11 CoinSignals events on closed daily bars, vs all days in the same window.
const CoinSignalTrack = (() => {
  const H = [5, 20, 60], YEARS = 5, MIN_BARS = 260, MIN_INDEP = 5, DAY = 86400;
  const DIR = {
    goldenCross: "up", crossUp200: "up", macdUp: "up", rsiExitOversold: "up", breakout20: "up",
    deathCross: "down", crossDown200: "down", macdDown: "down", rsiExitOverbought: "down", breakdown20: "down",
    volSpike: "none",
  };

  function median(sorted) {
    const m = sorted.length >> 1;
    return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
  }

  function countIndep(indices, h) {
    let n = 0, last = -Infinity;
    for (const i of indices) if (i - last >= h) { n++; last = i; }
    return n;
  }

  function fwd(bars, i, h) {
    if (i + h >= bars.length) return null;
    const c0 = bars[i].close, c1 = bars[i + h].close;
    return Number.isFinite(c0) && c0 > 0 && Number.isFinite(c1) ? (c1 / c0 - 1) * 100 : null;
  }

  function baseStat(vals) {
    if (!vals.length) return null;
    const sorted = vals.slice().sort((a, b) => a - b);
    return {
      n: vals.length,
      avg: vals.reduce((s, r) => s + r, 0) / vals.length,
      median: median(sorted),
      up: vals.filter(r => r > 0).length / vals.length * 100,
    };
  }

  function eventStat(pairs, h, dir, baseAvg) {
    if (!pairs.length) return null;
    const vals = pairs.map(p => p.r), sorted = vals.slice().sort((a, b) => a - b);
    const avg = vals.reduce((s, r) => s + r, 0) / vals.length;
    const up = vals.filter(r => r > 0).length / vals.length * 100;
    const down = vals.filter(r => r < 0).length / vals.length * 100;
    const nIndep = countIndep(pairs.map(p => p.i), h);
    return {
      n: pairs.length,
      nIndep,
      avg,
      median: median(sorted),
      up,
      win: dir === "up" ? up : dir === "down" ? down : null,
      excess: baseAvg == null ? null : avg - baseAvg,
      lowSample: nIndep < MIN_INDEP,
    };
  }

  // bars: ascending daily candles → null when < 260 closed bars.
  function run(bars, opt = {}) {
    if (!Array.isArray(bars) || !bars.length) return null;
    const years = Number.isFinite(opt.years) && opt.years > 0 ? Math.min(YEARS, opt.years) : YEARS;
    const tz = Number.isFinite(opt.tz) ? opt.tz : 0;
    const nowMs = Number.isFinite(opt.nowMs) ? opt.nowMs : Date.now();
    const closed = CoinSignals.closed(bars, "1d", tz, nowMs);
    if (closed.length < MIN_BARS) return null;

    const cutoff = closed[closed.length - 1].time - years * 365.25 * DAY;
    const first = closed.findIndex(b => b.time >= cutoff);
    const start = first < 0 ? 0 : first;
    const allHist = CoinSignals.history(closed);

    const base = {};
    for (const h of H) {
      const vals = [];
      for (let i = start; i + h < closed.length; i++) {
        const r = fwd(closed, i, h);
        if (r !== null) vals.push(r);
      }
      base[h] = baseStat(vals);
    }

    const order = new Map(CoinSignals.KEYS.map((k, idx) => [k, idx]));
    const rows = CoinSignals.KEYS.map(key => {
      const dir = DIR[key] || "none";
      const indices = (allHist[key] || []).filter(i => i >= start);
      const hMap = {};
      for (const h of H) {
        const pairs = [];
        for (const i of indices) {
          const r = fwd(closed, i, h);
          if (r !== null) pairs.push({ i, r });
        }
        hMap[h] = eventStat(pairs, h, dir, base[h] ? base[h].avg : null);
      }
      return { key, dir, n: indices.length, last: indices.length ? closed[indices[indices.length - 1]].time : 0, h: hMap };
    }).sort((a, b) => b.n - a.n || order.get(a.key) - order.get(b.key));

    return {
      from: closed[start].time,
      to: closed[closed.length - 1].time,
      bars: closed.length,
      usedBars: closed.length - start,
      years,
      base,
      rows,
    };
  }

  return { run, H, YEARS, MIN_BARS, MIN_INDEP, DIR };
})();
