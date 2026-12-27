// Pure: T+2 (bonds T+1) availability, realised results by month / ticker, and "same cash flows into VNINDEX" comparison (all amounts in VND).
const PerfMath = (() => {
  const iso = jd => jd == null ? "" : TradingDays.toIso(jd);
  const settle = (date, sym) => iso(TradingDays.addTradingDays(TradingDays.adjust(date, "following"), WatchParse.isBond(sym) ? 1 : 2));

  // Shares of one ticker on a date: bought shares can be sold from their settlement date, bonus / rights shares once marked as arrived. → { qty, sellable, pending: [{ date, qty }], wait }.
  function shares(entries, sym, day) {
    const mine = entries.filter(e => e.sym === sym && e.date <= day), s = Ledger.replay(mine)[sym], wait = new Map();
    if (!s) return { qty: 0, sellable: 0, pending: [], wait: 0 };
    for (const e of mine) if (e.type === "BUY") { const d = settle(e.date, sym); if (d > day) wait.set(d, (wait.get(d) || 0) + e.qty); }
    const pending = [...wait].sort().map(([date, qty]) => ({ date, qty }));
    const late = Math.min(s.qty, mine.reduce((a, e) => a + (e.wait ? e.qty : 0), 0));
    return { qty: s.qty, sellable: Math.max(0, s.qty - late - pending.reduce((a, p) => a + p.qty, 0)), pending, wait: late };
  }

  function results(entries, replay) {
    const byId = new Map(entries.map(e => [e.id, e])), months = new Map(), syms = [];
    const t = { realized: 0, dividends: 0, fees: 0, taxes: 0, sells: 0, wins: 0, losses: 0, winSum: 0, lossSum: 0 };
    for (const [sym, s] of Object.entries(replay)) {
      const r = { sym, realized: s.realized, dividends: s.dividends, sells: 0, wins: 0, qty: s.qty };
      t.realized += s.realized; t.dividends += s.dividends; t.fees += s.fees; t.taxes += s.taxes;
      for (const row of s.rows) {
        const e = byId.get(row.id);
        if (!e || (e.type !== "SELL" && e.type !== "DIV_CASH")) continue;
        const k = e.date.slice(0, 7), m = months.get(k) || months.set(k, { month: k, realized: 0, dividends: 0, sells: 0 }).get(k);
        if (e.type === "DIV_CASH") { m.dividends += row.pnl; continue; }
        m.realized += row.pnl; m.sells++; r.sells++; t.sells++;
        if (row.pnl > 0) { t.wins++; r.wins++; t.winSum += row.pnl; } else if (row.pnl < 0) { t.losses++; t.lossSum += row.pnl; }
      }
      if (r.sells || r.dividends) syms.push(r);
    }
    return { ...t, winRate: t.sells ? t.wins / t.sells * 100 : null, avgWin: t.wins ? t.winSum / t.wins : null, avgLoss: t.losses ? t.lossSum / t.losses : null,
      months: [...months.values()].sort((a, b) => b.month < a.month ? -1 : 1), syms: syms.sort((a, b) => b.realized + b.dividends - a.realized - a.dividends) };
  }

  // Every đồng paid / received is put into / taken out of VNINDEX at that day's close. price(sym) → thousand đ or 0 when unknown.
  // Tickers with an undated opening balance, no price, bad rows or older than the index data are left out and listed.
  function versusIndex(entries, replay, bars, price) {
    const days = bars.map(b => new Date(b.time * 1000).toISOString().slice(0, 10)), skipped = [], used = [];
    const at = d => { let lo = 0, hi = days.length; while (lo < hi) { const m = (lo + hi) >> 1; if (days[m] <= d) lo = m + 1; else hi = m; } return lo ? bars[lo - 1].close : 0; };
    let paid = 0, got = 0, units = 0, value = 0;
    for (const [sym, s] of Object.entries(replay)) {
      const mine = entries.filter(e => e.sym === sym), p = s.qty ? price(sym) : 0;
      if (s.errors.length || (s.qty && !(p > 0)) || mine.some(e => !e.date || !at(e.date))) { skipped.push(sym); continue; }
      used.push(sym); value += s.qty * p * 1000;
      for (const e of mine) {
        const gross = e.qty * e.price * 1000;
        if (e.type === "SELL" || e.type === "DIV_CASH") { const x = gross - e.fee - e.tax; got += x; units -= x / at(e.date); }
        else if (e.type !== "DIV_STOCK") { const x = gross + e.fee; paid += x; units += x / at(e.date); }
      }
    }
    if (!used.length || !bars.length) return { used, skipped };
    const mine = value + got - paid, index = units * bars.at(-1).close + got - paid;
    return { used, skipped, paid, mine, index, diff: mine - index, asOf: days.at(-1) };
  }

  return { settle, shares, results, versusIndex };
})();
