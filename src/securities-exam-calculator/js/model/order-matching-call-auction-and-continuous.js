// Order matching (prices in VND). Orders: { id, side "B"|"S", type LO|ATO|ATC|MP|MTL|MOK|MAK, price, qty }, array order = time priority.
const Book = (() => {
  const MKT_CALL = new Set(["ATO", "ATC"]);

  // Periodic call auction: max volume → (optional) min imbalance → closest to anchor (last price, else reference) → higher price.
  function callAuction(orders, { anchor, minImbalance = false } = {}) {
    const buys = orders.filter(o => o.side === "B"), sells = orders.filter(o => o.side === "S");
    const mB = buys.filter(o => MKT_CALL.has(o.type)).reduce((s, o) => s + o.qty, 0), mS = sells.filter(o => MKT_CALL.has(o.type)).reduce((s, o) => s + o.qty, 0);
    const prices = [...new Set(orders.filter(o => o.type === "LO").map(o => o.price))].sort((a, b) => b - a);
    if (!prices.length && mB && mS && Number.isFinite(anchor)) prices.push(anchor);
    const table = prices.map(p => {
      const cb = mB + buys.filter(o => o.type === "LO" && o.price >= p).reduce((s, o) => s + o.qty, 0);
      const cs = mS + sells.filter(o => o.type === "LO" && o.price <= p).reduce((s, o) => s + o.qty, 0);
      return { p, cb, cs, match: Math.min(cb, cs), imb: Math.abs(cb - cs) };
    });
    const max = Math.max(0, ...table.map(r => r.match));
    if (!max) return { table, price: null, volume: 0, fills: [], reason: "none" };
    let cand = table.filter(r => r.match === max), reason = "max";
    if (cand.length > 1 && minImbalance) { const mi = Math.min(...cand.map(r => r.imb)); if (cand.some(r => r.imb !== mi)) reason = "imb"; cand = cand.filter(r => r.imb === mi); }
    if (cand.length > 1 && Number.isFinite(anchor)) {
      const d = Math.min(...cand.map(r => Math.abs(r.p - anchor)));
      if (cand.some(r => Math.abs(r.p - anchor) !== d)) reason = "anchor";
      cand = cand.filter(r => Math.abs(r.p - anchor) === d);
    }
    if (cand.length > 1) reason = "higher";
    const price = Math.max(...cand.map(r => r.p));
    const seq = new Map(orders.map((o, i) => [o, i]));
    const pri = (o, sign) => [MKT_CALL.has(o.type) ? 0 : 1, sign * o.price];
    const cmp = sign => (a, b) => { const x = pri(a, sign), y = pri(b, sign); return x[0] - y[0] || x[1] - y[1] || seq.get(a) - seq.get(b); };
    const eB = buys.filter(o => MKT_CALL.has(o.type) || o.price >= price).sort(cmp(-1));
    const eS = sells.filter(o => MKT_CALL.has(o.type) || o.price <= price).sort(cmp(1));
    return { table, price, volume: max, reason, fills: pair(eB, eS, max, () => price) };
  }

  function pair(eB, eS, volume, priceOf) {
    const fills = [], lb = eB.map(o => ({ o, left: o.qty })), ls = eS.map(o => ({ o, left: o.qty }));
    let i = 0, j = 0, v = volume;
    while (v > 0 && i < lb.length && j < ls.length) {
      const q = Math.min(lb[i].left, ls[j].left, v);
      fills.push({ buy: lb[i].o.id, sell: ls[j].o.id, qty: q, price: priceOf(lb[i].o, ls[j].o) });
      lb[i].left -= q; ls[j].left -= q; v -= q;
      if (!lb[i].left) i++;
      if (!ls[j].left) j++;
    }
    return fills;
  }

  // Continuous matching: incoming order trades at the resting order's price; MP/MTL remainder → LO, MOK all-or-cancel, MAK cancel rest.
  function continuous(orders, { exch = "HOSE", ceil = Infinity, floor = 0, tickOf = p => PriceRule.tick(p, exch), rule = "old" } = {}) {
    const book = { B: [], S: [] }, trades = [], events = [];
    let last = null;
    for (const o of orders) {
      const opp = book[o.side === "B" ? "S" : "B"], buy = o.side === "B", ev = { id: o.id, type: o.type, filled: 0, rest: 0, cancel: 0, conv: null };
      events.push(ev);
      if (MKT_CALL.has(o.type)) { ev.cancel = o.qty; ev.note = "call-only"; continue; }
      const market = o.type !== "LO", crosses = r => market || (buy ? r.price <= o.price : r.price >= o.price);
      if (o.type === "MOK" && opp.filter(crosses).reduce((s, r) => s + r.left, 0) < o.qty) { ev.cancel = o.qty; continue; }
      let left = o.qty;
      while (left > 0 && opp.length && crosses(opp[0])) {
        const r = opp[0], q = Math.min(left, r.left);
        trades.push({ buy: buy ? o.id : r.id, sell: buy ? r.id : o.id, qty: q, price: r.price, by: o.id });
        last = r.price; left -= q; r.left -= q; ev.filled += q;
        if (!r.left) opp.shift();
      }
      if (!left) continue;
      if (o.type === "LO") { rest(book, o, o.price, left); ev.rest = left; continue; }
      if (o.type === "MOK" || o.type === "MAK" || !ev.filled) { ev.cancel = left; continue; }
      // MP (HOSE) and KRX MTL: last price ± 1 tick, capped at ceiling/floor; old HNX MTL: last matched price.
      let p = last;
      if (o.type === "MP" || (o.type === "MTL" && rule === "krx")) p = buy ? Math.min(last + tickOf(last), ceil) : Math.max(last - tickOf(last - 1), floor);
      ev.conv = p; ev.rest = left;
      rest(book, o, p, left);
    }
    return { trades, events, book, last };
  }

  function rest(book, o, price, left) {
    const side = book[o.side], better = o.side === "B" ? (a, b) => a > b : (a, b) => a < b;
    const k = side.findIndex(r => better(price, r.price));
    side.splice(k < 0 ? side.length : k, 0, { id: o.id, price, left });
  }

  return { callAuction, continuous };
})();
