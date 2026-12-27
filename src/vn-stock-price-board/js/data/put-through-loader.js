// Today's put-through trades (VPS, ~400 KB for the whole market): one shared copy, refreshed at most once a minute while the market is open.
const PtStore = (() => {
  const EVERY = 60e3, listeners = [];
  let list = null, bondList = null, of = "", at = 0, failed = 0, live = false, busy = null;

  // of: the session the copy belongs to. live: the copy was taken during the session → one more load after the close brings the final list.
  function due() {
    if (failed) return Date.now() - failed >= EVERY;
    return !list || of !== session() || (Date.now() - at >= EVERY && (live || isOpen()));
  }
  const isOpen = () => { const p = QuoteModel.phase(); return QuoteModel.isLive(p) || p === "break"; };

  // force: skip the one-minute wait (a click on reload).
  function load(force = false) {
    if (busy) return busy;
    if (!force && !due()) return Promise.resolve();
    return busy = fetchList().finally(() => { busy = null; listeners.forEach(f => f()); });
  }
  async function fetchList() {
    const open = isOpen(), ses = session();
    try { const rows = await Feed.putThrough(); list = PutThrough.trades(rows); bondList = PutThrough.bonds(rows); of = ses; at = Date.now(); live = open; failed = 0; }
    catch (err) { console.warn("PtStore.load - get put-through trades fail", err); failed = Date.now(); }
  }

  // The feed has no date: it holds the last session that has started.
  function session() {
    const t = QuoteModel.vnIso();
    return TradingDays.isTradingDay(t).ok && QuoteModel.phase() !== "pre" ? t : before(t, 1);
  }
  const before = (d, n) => { const jd = TradingDays.addTradingDays(d, -n); return jd == null ? "" : TradingDays.toIso(jd); };

  return { load, session, before, all: () => of === session() ? list : null, bonds: () => of === session() ? bondList : null, failed: () => failed > 0, onChange: f => listeners.push(f) };
})();
