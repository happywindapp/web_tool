// Pure on-chain valuation & exchange flow maths (no DOM / network): realized price, NUPL, MVRV percentile since 2013, 7-day net flow average.
const OnchainVal = (() => {
  const DAY = 86400;
  const FROM_2013 = Date.UTC(2013, 0, 1) / 1000;
  const isPos = v => Number.isFinite(v) && v > 0;
  const dayKey = t => Math.floor(t / DAY) * DAY;

  const realizedPrice = (price, mvrv) => isPos(price) && isPos(mvrv) ? price / mvrv : null;
  const nupl = mvrv => isPos(mvrv) ? 1 - 1 / mvrv : null;

  function nuplZone(x) {
    if (!Number.isFinite(x)) return null;
    if (x < 0) return { key: "capitulation", label: "Đầu hàng", zone: 0 };
    if (x < 0.25) return { key: "hope", label: "Hy vọng", zone: 1 };
    if (x < 0.5) return { key: "optimism", label: "Lạc quan", zone: 2 };
    if (x < 0.75) return { key: "belief", label: "Tin tưởng", zone: 3 };
    return { key: "euphoria", label: "Hưng phấn", zone: 4 };
  }

  function mvrvZone(x) {
    if (!isPos(x)) return null;
    if (x < 1) return { key: "undervalued", label: "Dưới giá vốn", zone: 0 };
    if (x <= 3.5) return { key: "neutral", label: "Bình thường", zone: 2 };
    return { key: "hot", label: "Nóng", zone: 4 };
  }

  function mvrvPercentile(rows, current) {
    if (!isPos(current) || !Array.isArray(rows) || !rows.length) return null;
    let total = 0, le = 0;
    for (const r of rows) {
      if (!r || !Number.isFinite(r.t) || r.t < FROM_2013 || !isPos(r.mvrv)) continue;
      total++;
      if (r.mvrv <= current) le++;
    }
    return total ? le / total * 100 : null;
  }

  function dedupeDays(rows) {
    const m = new Map();
    for (const r of rows || []) {
      if (r && Number.isFinite(r.t)) m.set(dayKey(r.t), { ...r, t: dayKey(r.t) });
    }
    return [...m.values()].sort((a, b) => a.t - b.t);
  }

  function analyzeValuation(rows) {
    const sorted = dedupeDays(rows);
    if (!sorted.length) return { series: [], now: null };
    const series = sorted.map(r => {
      const price = isPos(r.price) ? r.price : null;
      const mvrv = isPos(r.mvrv) ? r.mvrv : null;
      return {
        t: r.t, price, mvrv,
        realizedPrice: realizedPrice(price, mvrv),
        nupl: nupl(mvrv),
        flash: !!r.flash,
      };
    });
    const last = series[series.length - 1];
    const now = {
      ...last,
      mvrvPct: mvrvPercentile(series, last.mvrv),
      mvrvZone: mvrvZone(last.mvrv),
      nuplZone: nuplZone(last.nupl),
    };
    return { series, now };
  }

  // Consecutive UTC daily grid so missing days stay null (never 0); trailing 7-day avg averages finite values only.
  function analyzeFlows(rows) {
    const sorted = dedupeDays(rows);
    if (!sorted.length) return { series: [], now: null };
    const byDay = new Map(sorted.map(r => [r.t, r]));
    const t0 = sorted[0].t, t1 = sorted[sorted.length - 1].t;
    const series = [];
    for (let t = t0; t <= t1; t += DAY) {
      const r = byDay.get(t);
      const inUsd = r && Number.isFinite(r.inUsd) ? r.inUsd : null;
      const outUsd = r && Number.isFinite(r.outUsd) ? r.outUsd : null;
      const net = inUsd != null && outUsd != null ? inUsd - outUsd : null;
      const i = series.length;
      let net7d = null, net7dCount = 0;
      if (i >= 6) {
        let sum = 0;
        for (let k = i - 6; k <= i; k++) {
          const v = k === i ? net : series[k].net;
          if (v != null) { sum += v; net7dCount++; }
        }
        if (net7dCount > 0) net7d = sum / net7dCount;
      }
      series.push({ t, inUsd, outUsd, net, net7d, net7dCount, flash: !!(r && r.flash) });
    }
    return { series, now: series[series.length - 1] };
  }

  return { DAY, FROM_2013, realizedPrice, nupl, nuplZone, mvrvZone, mvrvPercentile, analyzeValuation, analyzeFlows };
})();
