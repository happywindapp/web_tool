// Corporate events of the tickers in the ledger: loaded from VNDirect once per VN day, cached locally; plus the ids the user chose to skip.
const CorpStore = (() => {
  const VERSION = 1, SKIP_MAX = 1000, BATCH = 100, YEAR = 365 * 864e5, listeners = [];
  let cache = null, state = "idle", timer = 0, memo = {}, skipped = null;
  const emit = () => listeners.forEach(f => f());

  // Cached rows are already reduced to CorpAction.event's shape; anything else is dropped.
  const valid = v => v && v.v === VERSION && typeof v.day === "string" && typeof v.from === "string" && Array.isArray(v.syms) && Array.isArray(v.rows) ? v : null;
  const parse = rows => rows.map(CorpAction.event).filter(Boolean);
  function read() { const v = valid(Prefs.get("corpEvents", null)); cache = v ? { ...v, events: parse(v.rows) } : null; state = cache ? "ok" : "idle"; }
  const readSkip = () => { const v = Prefs.get("corpSkip", []); return new Set(Array.isArray(v) ? v.filter(x => typeof x === "string") : []); };

  // Undated opening balances still need a year of events so the user can judge what the question is about.
  function need() {
    const all = LedgerStore.all(), today = QuoteModel.vnIso(), year = new Date(Date.parse(today) - YEAR).toISOString().slice(0, 10);
    const from = all.reduce((a, e) => { const d = e.date || year; return d < a ? d : a; }, today);
    return { today, from, syms: [...new Set(all.map(e => e.sym))].sort() };
  }
  const covers = n => !!cache && cache.day === n.today && cache.from <= n.from && n.syms.every(s => cache.syms.includes(s));

  async function load() {
    const n = need();
    if (state === "loading" || !n.syms.length || covers(n)) return;
    state = "loading"; emit();
    try {
      const parts = [];
      for (let i = 0; i < n.syms.length; i += BATCH) parts.push(n.syms.slice(i, i + BATCH));
      const rows = (await Promise.all(parts.map(p => Finfo.rights(p, n.from)))).flat();
      cache = { v: VERSION, day: n.today, from: n.from, syms: n.syms, rows, events: parse(rows) };
      const { events, ...stored } = cache;
      Prefs.set("corpEvents", stored);
      state = "ok";
    } catch (err) { console.warn("CorpStore.load - get corporate events fail", err); state = "error"; }
    memo = {};
    emit();
    // Trades recorded while the request was running may need more tickers or older dates.
    if (state === "ok" && !covers(need())) ensure();
  }
  // Waits for a burst of ledger changes to end; a failed load is retried on the next change, dialog opening or return to the page.
  function ensure() { clearTimeout(timer); timer = setTimeout(load, 600); }

  function pending() {
    const rep = LedgerStore.replay(), today = QuoteModel.vnIso();
    if (memo.rep !== rep || memo.cache !== cache || memo.skipped !== skipped || memo.today !== today) {
      const events = cache ? cache.events : [], p = CorpAction.pending(LedgerStore.all(), events, { today, skip: skipped });
      memo = { rep, cache, skipped, today, p: { ...p, unadjusted: new Set(p.items.map(x => x.ev.sym)), hidden: events.filter(x => skipped.has(x.id) && rep[x.sym]).length } };
    }
    return memo.p;
  }
  const count = () => { const p = pending(); return p.items.length + p.ask.length + p.changed.length; };

  function setSkip(next) { skipped = next; const ok = Prefs.set("corpSkip", [...next].slice(-SKIP_MAX)); emit(); return ok; }
  const skip = id => setSkip(new Set([...readSkip(), id]));
  function unskip() { const s = readSkip(); for (const x of cache ? cache.events : []) s.delete(x.id); return setSkip(s); }

  function init() {
    LedgerStore.onChange(ensure);
    addEventListener("storage", e => {
      if (!e.key) return;
      if (e.key.endsWith(".vn-stock-price-board.corpSkip")) { skipped = readSkip(); emit(); }
      if (e.key.endsWith(".vn-stock-price-board.corpEvents") && state !== "loading") { read(); emit(); }
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) ensure(); });
    // A page left open overnight still learns about the new day's ex-dates.
    setInterval(() => { if (!document.hidden) load(); }, 30 * 60e3);
    ensure();
  }

  read(); skipped = readSkip();
  const find = id => cache?.events.find(x => x.id === id) || null;
  const inYear = sym => (cache ? cache.events : []).filter(x => x.sym === sym && x.date <= QuoteModel.vnIso() && Date.parse(QuoteModel.vnIso()) - Date.parse(x.date) <= YEAR).length;
  return { init, load, ensure, ready: () => covers(need()), pending, count, skip, unskip, find, inYear, state: () => state, onChange: f => listeners.push(f) };
})();
