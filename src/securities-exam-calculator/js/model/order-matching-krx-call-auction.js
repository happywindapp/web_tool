// KRX periodic call auction (HOSE/HNX since 05/2025). Prices normalized to integer VND before comparisons.
const BookKrx = (() => {
  const MKT_CALL = new Set(["ATO", "ATC"]);
  const sum = arr => arr.reduce((s, o) => s + o.qty, 0);
  const vnd = p => Math.round(p);

  function pair(eB, eS, volume, price) {
    const fills = [], lb = eB.map(o => ({ o, left: o.qty })), ls = eS.map(o => ({ o, left: o.qty }));
    let i = 0, j = 0, v = volume;
    while (v > 0 && i < lb.length && j < ls.length) {
      const q = Math.min(lb[i].left, ls[j].left, v);
      fills.push({ buy: lb[i].o.id, sell: ls[j].o.id, qty: q, price });
      lb[i].left -= q; ls[j].left -= q; v -= q;
      if (!lb[i].left) i++;
      if (!ls[j].left) j++;
    }
    return fills;
  }

  function priceMarketOrder(o, { lo, lb, ls, mB, mS, ref, last, ceil, floor, up1, dn1 }) {
    const base = o.type === "ATC" && Number.isFinite(last) ? last : (Number.isFinite(ref) ? ref : last);
    if (!Number.isFinite(base)) return NaN;
    if (!lo.length) {
      if (!mB || !mS || mB === mS) return base;
      return mB > mS ? Math.min(up1(base), ceil) : Math.max(dn1(base), floor);
    }
    if (o.side === "B") {
      const cands = [base];
      if (lb.length) cands.push(Math.min(up1(Math.max(...lb)), ceil));
      if (ls.length) cands.push(Math.max(...ls));
      return Math.max(...cands);
    }
    const cands = [base];
    if (ls.length) cands.push(Math.max(dn1(Math.min(...ls)), floor));
    if (lb.length) cands.push(Math.min(...lb));
    return Math.min(...cands);
  }

  function callAuction(orders, { ref, last, ceil = Infinity, floor = 0, exch = "HOSE", tickOf = p => PriceRule.tick(p, exch) } = {}) {
    const rRef = Number.isFinite(ref) ? vnd(ref) : NaN;
    const rLast = Number.isFinite(last) ? vnd(last) : NaN;
    const rCeil = Number.isFinite(ceil) ? vnd(ceil) : Infinity;
    const rFloor = Number.isFinite(floor) ? vnd(floor) : 0;
    const up1 = p => vnd(p + tickOf(p));
    const dn1 = p => vnd(p - tickOf(p - 1));

    const norm = orders.map(o => ({ ...o, price: MKT_CALL.has(o.type) ? NaN : vnd(o.price) }));
    const lo = norm.filter(o => o.type === "LO");
    const lb = lo.filter(o => o.side === "B").map(o => o.price);
    const ls = lo.filter(o => o.side === "S").map(o => o.price);
    const mB = sum(norm.filter(o => MKT_CALL.has(o.type) && o.side === "B"));
    const mS = sum(norm.filter(o => MKT_CALL.has(o.type) && o.side === "S"));
    const ctx = { lo, lb, ls, mB, mS, ref: rRef, last: rLast, ceil: rCeil, floor: rFloor, up1, dn1 };

    const rec = norm.map(o => (MKT_CALL.has(o.type) ? { ...o, price: priceMarketOrder(o, ctx) } : o));
    const recorded = rec.filter(o => MKT_CALL.has(o.type) && Number.isFinite(o.price))
      .map(o => ({ id: o.id, side: o.side, type: o.type, price: o.price, qty: o.qty }));

    if (rec.some(o => !Number.isFinite(o.price))) {
      return { table: [], price: null, volume: 0, fills: [], reason: "none", recorded };
    }
    const buys = rec.filter(o => o.side === "B"), sells = rec.filter(o => o.side === "S");
    if (!buys.length || !sells.length) {
      return { table: [], price: null, volume: 0, fills: [], reason: "none", recorded };
    }

    const allPrices = rec.map(o => o.price);
    const loP = Math.min(...allPrices), hiP = Math.max(...allPrices);
    const grid = [];
    for (let p = loP; p <= hiP; ) {
      grid.push(p);
      const step = tickOf(p);
      if (!(step > 0)) break;
      p = vnd(p + step);
    }
    grid.reverse();

    const rawRows = grid.map(p => {
      const cb = sum(buys.filter(o => o.price >= p));
      const cs = sum(sells.filter(o => o.price <= p));
      const match = Math.min(cb, cs);
      const xb = sum(buys.filter(o => o.price > p));
      const xs = sum(sells.filter(o => o.price < p));
      const bAt = cb - xb, sAt = cs - xs;
      const eb = match - xb, es = match - xs;
      return { p, cb, cs, match, imb: Math.abs(cb - cs), xb, xs, bAt, sAt, eb, es };
    });

    const max = Math.max(0, ...rawRows.map(r => r.match));
    if (!max) {
      return { table: rawRows.map(({ p, cb, cs, match, imb }) => ({ p, cb, cs, match, imb, a: false, b: false })), price: null, volume: 0, fills: [], reason: "none", recorded };
    }

    const table = rawRows.map(r => {
      const a = r.match === max && r.xb <= r.match && r.xs <= r.match;
      const b = a && ((r.eb === r.bAt && (!r.sAt || r.es > 0)) || (r.es === r.sAt && (!r.bAt || r.eb > 0)));
      return { p: r.p, cb: r.cb, cs: r.cs, match: r.match, imb: r.imb, a, b };
    });

    const setA = table.filter(r => r.a);
    const setB = setA.filter(r => r.b);
    let pool = setB.length ? setB : setA;
    let reason = setA.length === 1 ? "a" : (setB.length === 1 ? "b" : (setB.length ? "c" : "d"));

    const anchor = Number.isFinite(rLast) ? rLast : rRef;
    let near = pool;
    if (pool.length > 1 && Number.isFinite(anchor)) {
      const d = Math.min(...pool.map(r => Math.abs(r.p - anchor)));
      near = pool.filter(r => Math.abs(r.p - anchor) === d);
    }
    const tie = near.length > 1;
    if (tie) reason = "higher";
    const price = Math.max(...near.map(r => r.p));

    const seq = new Map(rec.map((o, i) => [o, i]));
    const eB = buys.filter(o => o.price >= price).sort((x, y) => y.price - x.price || seq.get(x) - seq.get(y));
    const eS = sells.filter(o => o.price <= price).sort((x, y) => x.price - y.price || seq.get(x) - seq.get(y));
    return {
      table,
      price,
      volume: max,
      reason,
      fills: pair(eB, eS, max, price),
      recorded,
      aCount: setA.length,
      bCount: setB.length,
      tie,
    };
  }

  return { callAuction };
})();
