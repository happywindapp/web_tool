// Pure: VNDirect corporate events + trade ledger → ledger rows to propose (cash dividend, stock dividend / bonus, rights issue). Nothing is applied here without being asked.
const CorpAction = (() => {
  const KIND = { DIVIDEND: "DIV_CASH", STOCKDIV: "DIV_STOCK", KINDDIV: "DIV_STOCK", ISSUE: "RIGHTS" };
  // Bonus / rights shares reach the account weeks after the ex-date and the API has no arrival date.
  const WAIT_DAYS = 120, STOCK_TWIN_DAYS = 180, CASH_TWIN_DAYS = 30;
  const isIso = s => typeof s === "string" && TradeInput.date(s) === s;
  const pos = v => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  const plus = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const round6 = x => Math.round(x * 1e6) / 1e6;

  // Untrusted API row → { id, sym, type, kind, date, value (đ/share or % of shares), price (đ), pay, due, year, period } or null.
  function event(r) {
    if (!r || typeof r !== "object" || !Object.hasOwn(KIND, r.type) || typeof r.id !== "string" || !/^[\w.-]{1,40}$/.test(r.id)) return null;
    if (!WatchParse.isSymbol(r.code) || !isIso(r.effectiveDate)) return null;
    const kind = KIND[r.type], day = s => isIso(s) ? s : "";
    // The note often keeps more decimals of the ratio than the numeric field does (100:6.063 vs 6.06).
    const noted = +(/100\s*:\s*(\d+(?:\.\d+)?)/.exec(typeof r.note === "string" ? r.note : "")?.[1] ?? NaN), ratio = pos(r.ratio);
    const value = kind === "DIV_CASH" ? pos(r.dividend) : ratio && Math.abs(noted - ratio) < 0.011 ? noted : ratio;
    return { id: r.id, sym: r.code, type: r.type, kind, date: r.effectiveDate, value, price: kind === "RIGHTS" ? pos(r.price) : 0, pay: kind === "DIV_CASH" ? day(r.actualDate) : "",
      due: kind === "RIGHTS" ? day(r.registerEndDate) : "", year: Number.isInteger(r.divYear) ? r.divYear : 0, period: Number.isInteger(r.divPeriod) ? r.divPeriod : 0 };
  }

  const qtyOf = (entries, sym) => Ledger.replay(entries)[sym]?.qty || 0;
  // Subscribed shares do not exist before the payment deadline, which their row keeps inside eventSig.
  const exists = e => e.type === "RIGHTS" && e.eventSig?.split("|")[4] || e.date;
  // Shares held at the end of the day before the ex-date.
  const base = (entries, ev) => qtyOf(entries.filter(e => e.sym === ev.sym && e.eventId !== ev.id && exists(e) < ev.date), ev.sym);
  const sig = (ev, held) => [ev.date, ev.type, ev.value, ev.price, ev.due, held].join("|");
  const waits = (ev, today) => ev.kind !== "DIV_CASH" && plus(ev.date, WAIT_DAYS) >= today;
  // Same event → same row id in every tab and on every machine, so merging two ledgers never doubles it.
  const entryId = ev => ("ev" + ev.id.toLowerCase().replace(/[^a-z0-9]/g, "")).slice(0, 20).padEnd(4, "0");
  const link = (ev, held) => ({ eventId: ev.id, eventSig: sig(ev, held) });

  // What the event gives to `held` shares; qty is the most that can be bought for a rights issue.
  function due(ev, held) {
    if (ev.kind === "DIV_CASH") return { qty: held, frac: 0 };
    const x = round6(held * ev.value / 100), qty = Math.floor(x);
    return { qty, frac: round6(x - qty) };
  }

  // own: { qty, price (thousand đ) } typed by the user for a rights issue. → ledger entry or null.
  function toEntry(ev, held, today, own = {}) {
    const d = due(ev, held), rights = ev.kind === "RIGHTS";
    const r = TradeInput.build({ id: entryId(ev), sym: ev.sym, date: ev.date, type: ev.kind, qty: rights ? own.qty : d.qty, price: rights ? own.price ?? ev.price / 1000 : ev.value / 1000,
      ...link(ev, held), wait: waits(ev, today) }, { today });
    return r.entry || null;
  }

  const undated = e => e.type === "OPEN" && !e.date;
  // Events before this day are already inside an undated opening balance; null = the user has not said yet.
  function sinceOf(mine) {
    const open = mine.filter(undated);
    return open.some(e => !e.since) ? null : open.reduce((a, e) => e.since > a ? e.since : a, "");
  }

  // → { items: proposals (oldest first), ask: tickers whose opening balance has no date, changed: applied rows that no longer match }.
  function pending(entries, events, { today, skip = new Set() }) {
    const by = new Map(), items = [], ask = [], changed = [], stop = new Map(), seen = new Set();
    for (const e of entries) (by.get(e.sym) || by.set(e.sym, []).get(e.sym)).push(e);
    const since = new Map([...by].map(([s, es]) => [s, sinceOf(es)]));
    for (const [s, v] of since) if (v === null && qtyOf(by.get(s), s) > 0) ask.push(s);
    const list = events.filter(ev => by.has(ev.sym) && ev.date <= today).sort((a, b) => a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.id < b.id ? -1 : 1);
    for (const ev of list) {
      const mine = by.get(ev.sym), done = mine.find(e => e.eventId === ev.id), key = [ev.sym, ev.type, ev.date, ev.value, ev.price, ev.year, ev.period].join("|"), dup = seen.has(key);
      seen.add(key);
      if (done) {
        const held = base(mine, ev), cut = done.eventSig ? done.eventSig.lastIndexOf("|") : -1, now = sig(ev, held);
        const api = cut > 0 && done.eventSig.slice(0, cut) !== now.slice(0, now.lastIndexOf("|")), was = cut > 0 ? +done.eventSig.slice(cut + 1) : held;
        if (api || (was !== held && ev.kind !== "RIGHTS")) changed.push({ ev, entry: done, api, was, held });
        continue;
      }
      if (skip.has(ev.id) || since.get(ev.sym) === null || ev.date < since.get(ev.sym)) continue;
      const held = base(mine, ev), d = due(ev, held);
      if (!held || (ev.value && !d.qty)) continue;
      const until = ev.kind === "DIV_CASH" ? plus(ev.pay || ev.date, CASH_TWIN_DAYS) : plus(ev.date, STOCK_TWIN_DAYS);
      const twin = mine.find(e => e.type === ev.kind && !e.eventId && e.date >= ev.date && e.date <= until) || null;
      const manual = !ev.value, wait = stop.get(ev.sym) || [], stock = ev.kind === "DIV_STOCK";
      // A later event counts the shares an earlier stock dividend added, so that one has to be settled first.
      const blocked = wait.some(w => w.date < ev.date), auto = !manual && !twin && !dup && ev.kind !== "RIGHTS";
      items.push({ ev, held, ...d, manual, twin, dup, blocked, bulk: auto && !wait.some(w => w.date < ev.date && !w.auto) });
      if (stock) stop.set(ev.sym, [...wait, { date: ev.date, auto: items.at(-1).bulk }]);
    }
    return { items, ask, changed };
  }

  // Adds the chosen events oldest first, each on the ledger the previous one left; an event already recorded is never added twice.
  function apply(entries, events, today, own = {}) {
    let out = entries;
    for (const ev of [...events].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) {
      if (out.some(e => e.sym === ev.sym && e.eventId === ev.id)) continue;
      const held = base(out, ev), x = held ? toEntry(ev, held, today, own[ev.id]) : null;
      if (!x) continue;
      let id = x.id;
      while (out.some(e => e.id === id)) id += "x";
      out = [...out, { ...x, id }];
    }
    return out;
  }

  // Recalculates an applied row in place; no longer entitled → the row goes away.
  function redo(entries, ev, today) {
    return entries.flatMap(e => {
      if (e.sym !== ev.sym || e.eventId !== ev.id) return [e];
      const x = toEntry(ev, base(entries, ev), today);
      if (!x) return [];
      const { wait, ...rest } = x;
      return [{ ...rest, id: e.id, ...(wait && e.wait ? { wait } : {}) }];
    });
  }
  const accept = (entries, ev, id) => entries.map(e => e.id === id ? { ...e, ...link(ev, base(entries, ev)) } : e);

  return { event, base, pending, apply, redo, accept, toEntry, entryId, link, waits };
})();
