// Closing prices of the whole market on five sessions (now, 1, 3, 6, 12 months ago) → RelStrength table, kept 30 minutes.
const PriceMarks = (() => {
  const TTL = 30 * 60e3, RETRY = 60e3, MIN_ROWS = 500, listeners = [], changed = () => listeners.forEach(f => f());
  let data = null, day = "", at = 0, failedAt = 0, busy = false;

  async function fetchAll(cut) {
    const now = Math.floor(Date.now() / 1000);
    const [dates, bars] = await Promise.all([Finfo.tradingDates(270), History.load("VNINDEX", "D", now - 400 * 86400, now)]);
    const done = dates.filter(d => d <= cut), index = new Map(bars.map(b => [new Date(b.time * 1000).toISOString().slice(0, 10), b.close]));
    // The newest session may not be published yet → fall back to the one before.
    for (const base of done.slice(0, 2)) {
      const marks = RelStrength.marks(done, base);
      const rows = await Finfo.closesOn([base, ...Object.values(marks).filter(Boolean)]);
      if (rows.filter(r => r.date === base).length < MIN_ROWS) continue;
      const near = done.slice(done.indexOf(base), done.indexOf(base) + 3);
      const values = await Finfo.averageValues(near).catch(err => { console.warn("PriceMarks.fetchAll - get average traded values fail", err); return new Map(); });
      return RelStrength.build(rows, base, marks, index, values);
    }
    throw new Error("no session with enough prices");
  }

  // Called on every redraw: starts a request only when the data is old or a failure is a minute behind.
  function load() {
    const cut = RelStrength.lastDay(Date.now());
    if (busy || Date.now() - failedAt < RETRY || (data && day === cut && Date.now() - at < TTL)) return;
    busy = true;
    fetchAll(cut).then(r => { data = r; day = cut; failedAt = 0; at = Date.now();
      // Without traded values the liquidity filter is off → ask again in a minute.
      if (r.list.every(x => x.value === null)) { at -= TTL - RETRY; setTimeout(changed, RETRY + 100); }
    }, err => { console.warn("PriceMarks.load - get market prices fail", err); failedAt = Date.now(); setTimeout(changed, RETRY + 100); })
      .finally(() => { busy = false; changed(); });
  }

  return { load, data: () => data, failed: () => failedAt > 0, onChange: f => listeners.push(f) };
})();
