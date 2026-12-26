// Daily candles of many tickers with a small worker pool, shared by the buy / sell ideas and the market breadth history.
const DailyBars = (() => {
  const PARALLEL = 6, YEARS2 = 2 * 366 * 86400;

  // onBars(sym, bars) per ticker; onStep(done) after each one; stops when alive() turns false. → how many tickers failed.
  async function each(syms, { onBars, onStep, alive }) {
    const now = Math.floor(Date.now() / 1000);
    let next = 0, done = 0, failed = 0;
    const worker = async () => {
      while (next < syms.length && alive()) {
        const s = syms[next++];
        try { const bars = await History.load(s, "D", now - YEARS2, now); if (alive()) onBars(s, bars); }
        catch (err) { failed++; console.warn("DailyBars.each - candles fail", s, err); }
        if (alive()) onStep(++done);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return failed;
  }

  return { each };
})();
