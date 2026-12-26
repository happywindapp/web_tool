// Pure: legacy { SYM: { qty, avgCost } } positions → opening balances, and the merge plan for an imported ledger / positions file.
const LedgerMerge = (() => {
  // Stable id: importing the same old positions twice never doubles a holding.
  const opening = (sym, qty, avgCost, date = "") => ({ id: "open" + sym.toLowerCase(), sym, date, type: "OPEN", qty, price: avgCost, fee: 0, tax: 0 });
  const fromPositions = raw => Object.entries(PortfolioMath.clean(raw)).map(([sym, p]) => opening(sym, p.qty, p.avgCost));

  const key = e => JSON.stringify([e.sym, e.date, e.type, e.qty, e.price, e.fee, e.tax, e.note || "", e.eventId || ""]);
  const group = es => { const m = new Map(); for (const e of es) (m.get(e.sym) || m.set(e.sym, []).get(e.sym)).push(e); return m; };
  const holding = es => { const s = Object.values(Ledger.replay(es))[0]; return s ? `${s.qty}|${Math.round(s.avgCost * 1000)}` : ""; };

  // → { add: entries safe to append, conflicts: { SYM: incoming entries } } — conflicts change an existing ticker, so the user decides.
  function plan(current, incoming, { positionsOnly = false } = {}) {
    const cur = group(current), byId = new Map(current.map(e => [e.id, e])), add = [], conflicts = {};
    for (const [sym, inc] of group(incoming)) {
      const mine = cur.get(sym) || [], seen = new Set(mine.map(e => e.eventId).filter(Boolean));
      // The same corporate event may sit under another row id: linked by hand here, applied with one click there.
      const fresh = inc.filter(e => !byId.has(e.id) && !seen.has(e.eventId)), shared = inc.filter(e => byId.has(e.id));
      if (!mine.length && !shared.length) { add.push(...inc); continue; }
      const same = shared.every(e => key(byId.get(e.id)) === key(e));
      if (same && !fresh.length) continue;
      if (positionsOnly && holding(mine) === holding(inc)) continue;
      if (same && shared.length && !Ledger.newErrors(mine, [...mine, ...fresh]).length) { add.push(...fresh); continue; }
      conflicts[sym] = inc;
    }
    return { add, conflicts };
  }

  // Replaces every entry of the conflicting tickers with the file's version; ids already used by other tickers are renewed.
  function resolve(current, conflicts) {
    const kept = current.filter(e => !Object.hasOwn(conflicts, e.sym)), ids = new Set(kept.map(e => e.id));
    return [...kept, ...Object.values(conflicts).flat().map(e => ids.has(e.id) ? { ...e, id: Ledger.newId() } : e)];
  }

  return { opening, fromPositions, plan, resolve };
})();
