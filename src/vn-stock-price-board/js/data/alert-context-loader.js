// Live inputs of an alert (daily bars, position P&L, ex-dates): loads what the active alerts need, answers null while something is unknown.
const AlertCtx = (() => {
  const BARS = new Set(["volSpike", "trail"]), POS = new Set(["posLoss", "posGain"]), RETRY = 5 * 60e3, AHEAD = 60;
  // High since the alert was set, for its first day only; lost on reload.
  const seen = new Map();
  let corpAt = 0, ex = { day: "", at: 0, map: null, failed: false }, busy = false;

  async function loadEx(today) {
    busy = true;
    try {
      const to = new Date(Date.parse(today) + AHEAD * 864e5).toISOString().slice(0, 10), r = await Finfo.eventsBetween(today, to, "VN");
      if (r.total > r.data.length) console.warn("AlertCtx.loadEx - events truncated", r.total, r.data.length);
      ex = { day: today, at: Date.now(), map: AlertMath.exDates(CalRows.build(r.data), today), failed: false };
    } catch (err) { console.warn("AlertCtx.loadEx - get events fail", err); ex = { day: today, at: Date.now(), map: null, failed: true }; }
    finally { busy = false; }
  }

  function refresh(list, held) {
    const syms = list.filter(a => AlertRule.isSignal(a.type) || BARS.has(a.type)).flatMap(a => AlertRule.isWide(a) ? held.filter(s => AlertRule.fits(a.type, s)) : [a.sym]);
    SignalBars.refresh([...new Set(syms)]);
    const today = QuoteModel.vnIso();
    if (!busy && list.some(a => a.type === "exDate") && (ex.day !== today || (ex.failed && Date.now() - ex.at > RETRY))) loadEx(today);
    // CorpStore refreshes itself only while the page is visible.
    if (list.some(a => POS.has(a.type)) && !CorpStore.ready() && Date.now() - corpAt > RETRY) { corpAt = Date.now(); CorpStore.load(); }
  }

  // A holding whose ex-date is not in the ledger yet shows a false loss → its P&L alerts wait for the user.
  // An undated opening balance is in the same position until the user says which events it already includes.
  const paused = sym => { const p = CorpStore.pending(); return p.unadjusted.has(sym) || (p.ask.includes(sym) && CorpStore.inYear(sym) > 0); };
  function pnl(sym, q) {
    const p = Portfolio.get(sym);
    // Events that cannot be loaded must not silence a stop-loss all day.
    if (!p || (!CorpStore.ready() && CorpStore.state() !== "error") || paused(sym)) return null;
    return PortfolioMath.evalOne(p, q, { netFee: Portfolio.netFee() }).pnlPct;
  }

  function peakOf(a, sym, q) {
    const today = QuoteModel.vnIso(), opened = AlertRule.isWide(a) ? AlertMath.openedOn(LedgerStore.replay()[sym]?.rows || [], LedgerStore.of(sym)) : "";
    const since = opened > a.since ? opened : a.since, key = `${a.id}|${sym}`;
    if (since >= today) { seen.set(key, Math.max(seen.get(key) || 0, q.last)); return AlertMath.peak([], since, today, q, seen.get(key)); }
    const bars = SignalBars.bars(sym);
    return bars && AlertMath.peak(bars, since, today, q);
  }

  function of(a, sym, q) {
    if (AlertRule.isSignal(a.type)) return SignalBars.state(sym, q);
    if (a.type === "volSpike") { const bars = SignalBars.bars(sym); return bars && { avgVol: AlertMath.avgVolume(bars) }; }
    if (a.type === "trail") return q.last ? { peak: peakOf(a, sym, q) } : null;
    if (POS.has(a.type)) return { pnlPct: pnl(sym, q) };
    const x = a.type === "exDate" && ex.day === QuoteModel.vnIso() ? ex.map?.get(sym) : null;
    return x ? { exDays: x.days, exDate: x.date } : null;
  }

  // Completed sessions an alert needs before it can fire.
  const sessions = a => a.type === "volSpike" ? 20 : !AlertRule.isSignal(a.type) ? 0 : /^plan/.test(a.type) ? 60 : /^ma(Up|Down)$/.test(a.type) ? Math.max(30, a.value) : 30;

  // Why an alert cannot fire now: { key: "none" | "paused" | "failed" | "short", syms }, or null.
  function blocked(a) {
    const held = Portfolio.symbols().filter(s => AlertRule.fits(a.type, s)), syms = AlertRule.isWide(a) ? held : [a.sym];
    if (!syms.length || (POS.has(a.type) && !syms.some(s => held.includes(s)))) return { key: "none", syms: [] };
    const wait = POS.has(a.type) ? syms.filter(paused) : [];
    if (wait.length) return { key: "paused", syms: wait };
    const bad = a.type === "exDate" ? (ex.failed ? syms : []) : AlertRule.isSignal(a.type) || BARS.has(a.type) ? syms.filter(SignalBars.failed) : [];
    if (bad.length) return { key: "failed", syms: bad };
    const short = syms.filter(s => SignalBars.bars(s)?.length < sessions(a));
    return short.length ? { key: "short", syms: short } : null;
  }

  return { refresh, of, blocked };
})();
