// Pure trade ledger: validated entries → holdings at weighted average cost (prices in thousand VND per share; cost, fees, taxes and P&L in VND).
const Ledger = (() => {
  const TYPES = ["OPEN", "BUY", "SELL", "DIV_CASH", "DIV_STOCK", "RIGHTS"], MAX = 5000, NOTE_MAX = 200;
  const ID = /^[a-z0-9]{4,24}$/;
  // An ex-date takes effect before that day's trades; a dated opening balance counts as bought on its date.
  const RANK = { DIV_CASH: 0, DIV_STOCK: 0, RIGHTS: 0, OPEN: 1, BUY: 2, SELL: 2 };
  const round6 = x => Math.round(x * 1e6) / 1e6;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }

  // Untrusted row (storage, imported file) → whitelisted entry, or null.
  function entry(r) {
    if (!r || typeof r !== "object" || !WatchParse.isSymbol(r.sym) || !TYPES.includes(r.type)) return null;
    const date = r.date ?? "";
    if (date === "" ? r.type !== "OPEN" : typeof date !== "string" || !isDate(date)) return null;
    const qty = r.qty, price = r.type === "DIV_STOCK" ? 0 : r.price, fee = r.fee ?? 0, tax = r.tax ?? 0;
    if (!Number.isSafeInteger(qty) || qty <= 0) return null;
    if (![price, fee, tax].every(x => typeof x === "number" && Number.isFinite(x) && x >= 0) || (r.type !== "DIV_STOCK" && !(price > 0))) return null;
    const out = { id: typeof r.id === "string" && ID.test(r.id) ? r.id : newId(), sym: r.sym, date, type: r.type, qty, price: round6(price), fee, tax };
    if (typeof r.note === "string" && r.note) out.note = r.note.slice(0, NOTE_MAX);
    if (typeof r.eventId === "string" && /^[\w.-]{1,40}$/.test(r.eventId)) out.eventId = r.eventId;
    // eventSig: what the event said when it was applied; wait: shares not in the account yet; since: earlier events are already inside this balance.
    if (out.eventId && typeof r.eventSig === "string" && /^[\w.|-]{1,80}$/.test(r.eventSig)) out.eventSig = r.eventSig;
    if (r.wait === true && (r.type === "DIV_STOCK" || r.type === "RIGHTS")) out.wait = true;
    if (r.type === "OPEN" && !date && typeof r.since === "string" && isDate(r.since)) out.since = r.since;
    return out;
  }

  // → { entries, rejected }: rejected keeps the raw rows so the caller can report them and never drop them silently.
  function clean(raw) {
    const entries = [], rejected = [], ids = new Set();
    for (const r of Array.isArray(raw) ? raw : []) {
      const e = entries.length < MAX ? entry(r) : null;
      if (!e || ids.has(e.id)) { rejected.push(r); continue; }
      ids.add(e.id); entries.push(e);
    }
    return { entries, rejected };
  }

  const ordered = entries => entries.map((e, i) => [e, i])
    .sort(([a, i], [b, j]) => (a.date < b.date ? -1 : a.date > b.date ? 1 : RANK[a.type] - RANK[b.type] || i - j)).map(([e]) => e);

  // → { SYM: { qty, cost, avgCost, realized, dividends, fees, taxes, rows, errors } }; a sale larger than the holding is reported and skipped.
  function replay(entries) {
    const out = {};
    for (const e of ordered(entries)) {
      const s = out[e.sym] ||= { qty: 0, cost: 0, avgCost: 0, realized: 0, dividends: 0, fees: 0, taxes: 0, rows: [], errors: [] };
      const gross = e.qty * e.price * 1000;
      let pnl = 0;
      if (e.type === "SELL") {
        if (e.qty > s.qty) { s.errors.push({ id: e.id, have: s.qty, need: e.qty }); continue; }
        const sold = e.qty === s.qty ? s.cost : s.cost * e.qty / s.qty;
        pnl = gross - e.fee - e.tax - sold;
        s.qty -= e.qty; s.cost = s.qty ? s.cost - sold : 0; s.realized += pnl;
      } else if (e.type === "DIV_CASH") {
        pnl = gross - e.fee - e.tax;
        s.dividends += pnl;
      } else {
        s.qty += e.qty; s.cost += gross + e.fee;
      }
      s.fees += e.fee; s.taxes += e.tax;
      s.avgCost = s.qty ? s.cost / s.qty / 1000 : 0;
      s.rows.push({ id: e.id, qty: s.qty, cost: s.cost, avgCost: s.avgCost, pnl });
    }
    return out;
  }

  // Dividend / bonus shares already received and unsold at the end of a day, or just before row `id` of that day; they count as sold before the bought ones.
  function bonusLeft(entries, sym, day, id = "") {
    let left = 0;
    for (const e of ordered(entries.filter(x => x.sym === sym && x.date <= day && !x.wait && (x.id !== id || x.date === day)))) if (e.id === id) break; else left = e.type === "DIV_STOCK" ? left + e.qty : e.type === "SELL" ? Math.max(0, left - e.qty) : left;
    return left;
  }

  // Shares bought on one day → { SYM: { qty, value (thousand đồng) } }; T+2 keeps them all in the holding that day. An opening balance is shares held before.
  function boughtOn(entries, day) {
    const out = {};
    for (const e of entries) if (day && e.date === day && e.type === "BUY") { const s = out[e.sym] ||= { qty: 0, value: 0 }; s.qty += e.qty; s.value += e.qty * e.price; }
    return out;
  }

  // Oversold entries that an edit would introduce ([] = the edit is safe).
  function newErrors(before, after) {
    const list = es => Object.entries(replay(es)).flatMap(([sym, s]) => s.errors.map(x => ({ sym, ...x })));
    const old = new Set(list(before).map(x => x.id));
    return list(after).filter(x => !old.has(x.id));
  }

  return { TYPES, MAX, newId, clean, replay, bonusLeft, boughtOn, newErrors };
})();
