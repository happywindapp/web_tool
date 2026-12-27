// Pure inputs of the volume, trailing-stop and ex-date alerts, from completed daily bars, ledger rows and event-calendar rows.
const AlertMath = (() => {
  const SESSIONS = 20;
  const iso = b => new Date(b.time * 1000).toISOString().slice(0, 10);

  // Average shares per session over the last 20 completed sessions; null when there are fewer.
  function avgVolume(done) {
    if (done.length < SESSIONS) return null;
    return done.slice(-SESSIONS).reduce((s, b) => s + b.volume, 0) / SESSIONS;
  }

  // On an ex-date HOSE's reference is the adjusted close → factor for bars loaded before VNDirect adjusted them; 1 when yesterday's bar is missing.
  function exFactor(done, q, today) {
    const b = done[done.length - 1];
    return b && q.ex === "HOSE" && q.ref > 0 && q.ref < b.close * 0.995 && TradingDays.countTradingDays(iso(b), today) === 1 ? q.ref / b.close : 1;
  }

  // Highest price since `since`. The first day counts from its close (seen = highest price watched live): its earlier high came before the alert.
  function peak(done, since, today, q, seen = 0) {
    const live = since >= today ? Math.max(seen, q.last) : Math.max(q.high || 0, q.last);
    if (since >= today) return live;
    if (!done.length) return null;
    const last = done[done.length - 1].close, k = exFactor(done, q, today);
    // Set on a day without a session → the close before it is where the price stood.
    const past = done.filter(b => iso(b) >= since).map(b => iso(b) === since ? b.close : b.high);
    return Math.max(live, k * Math.max(...(past.length ? past : [last])));
  }

  // Date the current holding was opened (last time the quantity left zero); "" when unknown. rows: Ledger.replay(…)[sym].rows.
  function openedOn(rows, entries) {
    let id = "", qty = 0;
    for (const r of rows) { if (!qty && r.qty > 0) id = r.id; qty = r.qty; }
    return entries.find(e => e.id === id)?.date || "";
  }

  // CalRows rows → Map ticker → { date, days } of its nearest ex-date from today on (0 = today).
  function exDates(rows, today) {
    const out = new Map();
    for (const r of rows) if (r.buyBy && r.date >= today && !(out.get(r.sym)?.date <= r.date)) out.set(r.sym, { date: r.date, days: TradingDays.countTradingDays(today, r.date) });
    return out;
  }

  return { avgVolume, exFactor, peak, openedOn, exDates };
})();
