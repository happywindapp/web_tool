// Pure: price-alert rules (price ≥ / ≤, day change ≥ +x % / ≤ −x %), technical-signal rules (MA / RSI / MACD crosses, trade-plan zones), volume / trailing / position / ex-date rules and own-target upside.
const AlertRule = (() => {
  const PRICE = ["above", "below", "pctUp", "pctDown"], SIGNAL = ["maUp", "maDown", "rsiUp", "rsiDown", "macdUp", "macdDown", "planBuy", "planStop"];
  const SMART = ["ceilHit", "floorHit", "volSpike", "trail", "posLoss", "posGain", "exDate"];
  const TYPES = [...PRICE, ...SIGNAL, ...SMART];
  // Pseudo ticker "every holding"; a fixed price makes no sense across tickers.
  const HELD = "*POS", isWide = a => a.sym === HELD;
  const cents = x => Math.round(x * 100), EPS = 1e-9;
  const isSignal = t => SIGNAL.includes(t);
  // Bonds have no daily candles and no price band.
  const fits = (type, sym) => !WatchParse.isBond(sym) || !(isSignal(type) || ["volSpike", "trail", "ceilHit", "floorHit"].includes(type));
  const range = { maUp: [2, 250], maDown: [2, 250], rsiUp: [1, 99], rsiDown: [1, 99], volSpike: [0.5, 100], trail: [0.5, 90], posLoss: [0.5, 100], posGain: [0.5, 10000], exDate: [1, 30] };
  function valid(a) {
    if (!a || !TYPES.includes(a.type) || !Number.isFinite(+a.value) || typeof a.sym !== "string") return false;
    if (isWide(a) && (a.type === "above" || a.type === "below")) return false;
    const r = range[a.type];
    return !r || (+a.value >= r[0] && +a.value <= r[1] && (!(a.type.startsWith("ma") || a.type === "exDate") || Number.isInteger(+a.value)));
  }

  // Signals compare yesterday's close with the live price: s = SignalState.of(…) for the ticker (null until its daily bars are loaded).
  function signalHit(a, q, s) {
    if (!s) return false;
    const v = +a.value, p = q.last, [x0, x1] = a.type.startsWith("ma") ? s.ma(v) : a.type.startsWith("rsi") ? s.rsi : a.type.startsWith("macd") ? s.macd : [];
    if (a.type === "maUp") return s.prev <= x0 && p > x1;
    if (a.type === "maDown") return s.prev >= x0 && p < x1;
    if (a.type === "rsiUp") return x0 <= v && x1 > v;
    if (a.type === "rsiDown") return x0 >= v && x1 < v;
    if (a.type === "macdUp") return x0 <= 0 && x1 > 0;
    if (a.type === "macdDown") return x0 >= 0 && x1 < 0;
    if (a.type === "planBuy") return !!s.plan && p >= s.plan.lo && p <= s.plan.hi;
    return !!s.plan && p < s.plan.stop;
  }

  // x: what AlertCtx knows about the ticker — { avgVol (shares), peak, pnlPct, exDays } — null while unknown or paused.
  function smartHit(a, q, x) {
    const v = +a.value, known = k => Number.isFinite(x?.[k]);
    if (a.type === "ceilHit") return q.ceil > 0 && cents(q.last) >= cents(q.ceil);
    if (a.type === "floorHit") return q.floor > 0 && cents(q.last) <= cents(q.floor);
    if (a.type === "volSpike") return known("avgVol") && x.avgVol > 0 && q.totVol * QuoteModel.lotOf(q) >= v * x.avgVol;
    if (a.type === "trail") return known("peak") && q.last <= x.peak * (1 - v / 100) + EPS;
    if (a.type === "posLoss") return known("pnlPct") && x.pnlPct <= -v + EPS;
    return known("pnlPct") && x.pnlPct >= v - EPS;
  }

  // q: board quote (last / pct). No trade yet → never fires, except the ex-date reminder.
  function hit(a, q, sig) {
    if (!valid(a) || !q) return false;
    if (a.type === "exDate") return Number.isFinite(sig?.exDays) && sig.exDays >= 0 && sig.exDays <= +a.value;
    if (!q.last) return false;
    if (isSignal(a.type)) return signalHit(a, q, sig);
    if (SMART.includes(a.type)) return smartHit(a, q, sig);
    const v = +a.value;
    if (a.type === "above") return q.last >= v;
    if (a.type === "below") return q.last <= v;
    if (a.type === "pctUp") return q.pct >= Math.abs(v);
    return q.pct <= -Math.abs(v);
  }

  // fired: "yyyymmdd", or { ticker: "yyyymmdd" } for an alert on every holding.
  const firedOn = (a, sym) => (typeof a.fired === "object" ? a.fired?.[sym] : a.fired) || "";

  // Alerts that fire now and have not fired on this Vietnam date yet → marks them fired (returns new objects, input untouched). ctxOf(alert, sym, quote) → signal state or smartHit's x.
  function check(list, quotes, day, ctxOf = () => null, held = []) {
    const hits = [], next = list.map(a => {
      const now = (isWide(a) ? held : [a.sym]).filter(s => {
        const q = quotes.get(s);
        if (!q || firedOn(a, s) === day) return false;
        const x = PRICE.includes(a.type) ? null : ctxOf(a, s, q);
        if (!hit(a, q, x)) return false;
        hits.push({ ...a, sym: s, fired: day, ...(x?.exDate ? { exDate: x.exDate, exDays: x.exDays } : {}) });
        return true;
      });
      if (!now.length) return a;
      if (!isWide(a)) return { ...a, fired: day };
      const kept = typeof a.fired === "object" ? Object.entries(a.fired).filter(([, d]) => d === day) : [];
      return { ...a, fired: Object.fromEntries([...kept, ...now.map(s => [s, day])]) };
    });
    return { list: next, hits };
  }

  const upside = (target, price) => target > 0 && price > 0 ? (target / price - 1) * 100 : null;

  return { TYPES, PRICE, SIGNAL, SMART, HELD, isSignal, fits, isWide, firedOn, valid, hit, check, upside };
})();
