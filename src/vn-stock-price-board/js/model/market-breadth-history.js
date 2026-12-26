// Pure: share of a basket's tickers closing above their own MA20 / MA50 / MA200 on each session, next to VNINDEX.
const BreadthHistory = (() => {
  const MAS = [20, 50, 200], day = t => new Date(t * 1000).toISOString().slice(0, 10);

  // Counts one ticker into acc: date → [above20, of20, above50, of50, above200, of200]. An MA needs its full number of bars.
  function add(acc, bars) {
    const sums = MAS.map(() => 0);
    bars.forEach((b, i) => MAS.forEach((n, k) => {
      sums[k] += b.close - (i >= n ? bars[i - n].close : 0);
      if (i < n - 1) return;
      const d = day(b.time), c = acc.get(d) || acc.set(d, [0, 0, 0, 0, 0, 0]).get(d);
      c[k * 2 + 1]++;
      if (b.close > sums[k] / n) c[k * 2]++;
    }));
  }

  // index: VNINDEX daily bars, which also define the sessions; total: tickers loaded → [[date, index, ma20 %, ma50 %, ma200 %]] in [from, to]; under half of the basket → null.
  function rows(acc, index, total, from, to) {
    return index.map(b => [day(b.time), b.close]).filter(([d]) => d >= from && d <= to).map(([d, v]) => {
      const c = acc.get(d);
      return [d, v, ...MAS.map((_, k) => c && c[k * 2 + 1] > 0 && c[k * 2 + 1] >= total / 2 ? Math.round(c[k * 2] / c[k * 2 + 1] * 1000) / 10 : null)];
    });
  }

  return { MAS, add, rows };
})();
