// Pure inputs of the volume, trailing-stop and ex-date alerts, from completed daily bars, ledger rows and event-calendar rows.
const AlertMath = (() => {
  const SESSIONS = 20;
  const iso = b => new Date(b.time * 1000).toISOString().slice(0, 10);

  // Average shares per session over the last 20 completed sessions; null when there are fewer.
  function avgVolume(done) {
    if (done.length < SESSIONS) return null;
    return done.slice(-SESSIONS).reduce((s, b) => s + b.volume, 0) / SESSIONS;
  }

  // Highest price since `since`. The first day counts from its close (seen = highest price watched live): its earlier high came before the alert.
  function peak(done, since, today, q, seen = 0) {
    const live = since >= today ? Math.max(seen, q.last) : Math.max(q.high || 0, q.last);
    if (since >= today) return live;
    if (!done.length) return null;
    // On an ex-date HOSE's reference is the adjusted close; bars loaded before VNDirect adjusted them are scaled to it.
    const last = done[done.length - 1].close, k = q.ex === "HOSE" && q.ref > 0 && q.ref < last * 0.995 ? q.ref / last : 1;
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

  return { avgVolume, peak, openedOn, exDates };
})();
