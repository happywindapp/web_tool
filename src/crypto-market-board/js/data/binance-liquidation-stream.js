// Lazy Binance Futures realtime liquidation stream (/market route: the old /ws/ URL still opens but sends nothing). Connects only while subscribed.
const LiqStream = (() => {
  const URL = "wss://fstream.binance.com/market/ws/!forceOrder@arr", KEEP = 200;
  let ws = null, mode = "off", retry = 0, idleTimer = 0, longUsd = 0, shortUsd = 0, count = 0;
  const items = [], subs = new Set();

  function emit() { subs.forEach(fn => { try { fn(); } catch { /* ignore */ } }); }

  function connect() {
    if (ws || !subs.size) return;
    mode = "connecting"; emit();
    try {
      ws = new WebSocket(URL);
      ws.onopen = () => { mode = "live"; emit(); };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data), o = msg && msg.o;
          if (!o || !o.s || !o.s.endsWith("USDT") || Futures.isTradfi(o.s)) return;
          const price = +(o.ap || o.p), qty = +(o.z || o.q), usd = price * qty;
          if (!(usd > 0)) return;
          // SELL forceOrder = Long liquidated; BUY forceOrder = Short liquidated.
          const liqSide = o.S === "SELL" ? "LONG" : "SHORT";
          const b = Futures.base(o.s, Coins.hasSpot);
          const rec = { t: +o.T || Date.now(), pair: o.s, sym: b.sym, side: liqSide, price, qty, usd };
          items.unshift(rec);
          if (items.length > KEEP) items.length = KEEP;
          if (liqSide === "LONG") longUsd += usd; else shortUsd += usd;
          count++;
          emit();
        } catch { /* ignore malformed frame */ }
      };
      ws.onerror = () => { mode = "err"; };
      ws.onclose = () => {
        ws = null;
        if (subs.size) { mode = "reconnecting"; emit(); clearTimeout(retry); retry = setTimeout(connect, 4000); }
        else { mode = "off"; }
      };
    } catch { ws = null; mode = "err"; emit(); }
  }

  function disconnect() {
    clearTimeout(retry); retry = 0;
    if (ws) { const s = ws; ws = null; try { s.close(); } catch { /* ignore */ } }
    mode = "off";
  }

  function sub(fn) {
    clearTimeout(idleTimer);
    subs.add(fn);
    connect();
    return () => {
      subs.delete(fn);
      if (!subs.size) { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (!subs.size) disconnect(); }, 30000); }
    };
  }

  const recent = sym => sym ? items.filter(x => x.sym === sym) : items.slice();
  const totals = sym => {
    if (!sym) return { longUsd, shortUsd, count };
    let l = 0, s = 0, c = 0;
    for (const x of items) if (x.sym === sym) { if (x.side === "LONG") l += x.usd; else s += x.usd; c++; }
    return { longUsd: l, shortUsd: s, count: c };
  };
  const reset = () => { items.length = 0; longUsd = shortUsd = count = 0; emit(); };

  return { sub, recent, totals, reset, status: () => mode };
})();
