// Pure portfolio math: transaction-log WAC replay (realized / unrealized P&L), equity curve vs BTC (max drawdown, beta, vol), rebalance planner.
const PortfolioMath = (() => {
  const DAY = 86400, DAY_MS = 86400e3, EPS = 1e-12;
  const isDateOnly = t => typeof t.dateOnly === "boolean" ? t.dateOnly : (t.time >= DAY_MS && t.time % DAY_MS === 0);
  const canPullBuy = (sell, buy) => {
    const ts = sell.time || 0, tb = buy.time || 0;
    if (tb === ts) return true;
    return (isDateOnly(sell) || isDateOnly(buy)) && Math.floor(ts / DAY_MS) === Math.floor(tb / DAY_MS);
  };

  // WAC replay per coin; txs = newest entry first, so equal times run from the end; sells beyond what was bought go to `oversold`, not realized P&L.
  function replayTxs(txs) {
    const list = (Array.isArray(txs) ? txs : []).filter(t => t && t.sym && (t.side === "buy" || t.side === "sell") && Number.isFinite(t.qty) && t.qty > 0 && Number.isFinite(t.price) && t.price >= 0)
      .map((t, i) => ({ t, i })).sort((a, b) => (a.t.time || 0) - (b.t.time || 0) || b.i - a.i).map(x => x.t);
    const map = new Map();
    for (let i = 0; i < list.length; i++) {
      let tx = list[i];
      const s = tx.sym, st = map.get(s) || { sym: s, qty: 0, cost: 0, realized: 0, fees: 0, buys: 0, sells: 0, totalBought: 0, totalSold: 0, oversold: 0, closes: [] };
      if (tx.side === "sell" && tx.qty > st.qty * (1 + 1e-9)) {
        // Pull a same-day buy forward when times match or either entry is date-only (00:00 UTC).
        const j = list.findIndex((x, k) => k > i && x.sym === s && x.side === "buy" && canPullBuy(tx, x));
        if (j > i) { [tx] = list.splice(j, 1); list.splice(i, 0, tx); }
      }
      const fee = tx.fee > 0 ? tx.fee : 0;
      st.fees += fee;
      if (tx.side === "buy") {
        const nextQty = st.qty + tx.qty, nextCost = (st.qty * st.cost + tx.qty * tx.price + fee) / nextQty;
        st.qty = nextQty; st.cost = nextCost; st.buys++; st.totalBought += tx.qty * tx.price;
      } else {
        const sold = Math.min(tx.qty, st.qty), dust = tx.qty * 1e-9;
        if (tx.qty - sold > dust) st.oversold += tx.qty - sold;
        const feePart = fee * sold / tx.qty, pnl = sold * (tx.price - st.cost) - feePart;
        if (sold > Math.max(EPS, dust)) st.closes.push({ sym: s, time: tx.time || 0, qty: sold, price: tx.price, cost: st.cost, fee: feePart, pnl });
        st.realized += pnl;
        st.qty -= sold;
        if (st.qty <= Math.max(EPS, dust)) { st.qty = 0; st.cost = 0; }
        st.sells++; st.totalSold += tx.qty * tx.price;
      }
      map.set(s, st);
    }
    return map;
  }

  // Backcast current holdings over common daily closes and compare normalized (base 100) vs BTC.
  // holdings: [{ sym, qty }], barsBySym: Map<sym, [{ time (s), close }]>, btcBars: [{ time (s), close }]
  function equityCurve(holdings, barsBySym, btcBars, days = 90) {
    const held = (holdings || []).filter(h => h && h.qty > 0 && barsBySym.get(h.sym)?.length);
    if (!held.length || !btcBars || btcBars.length < 3) return null;
    const dayKey = t => Math.floor(t / DAY) * DAY;
    const toMap = bars => new Map(bars.filter(b => b.close > 0).map(b => [dayKey(b.time), b.close]));
    const maps = held.map(h => ({ sym: h.sym, qty: h.qty, m: toMap(barsBySym.get(h.sym)) }));
    const btcMap = toMap(btcBars);
    let common = [...btcMap.keys()].filter(d => maps.every(x => x.m.has(d))).sort((a, b) => a - b);
    if (days > 0 && common.length > days + 1) common = common.slice(-(days + 1));
    if (common.length < 3) return null;

    const vals = common.map(d => maps.reduce((t, x) => t + x.qty * x.m.get(d), 0));
    const btcs = common.map(d => btcMap.get(d));
    const v0 = vals[0], b0 = btcs[0];
    if (!(v0 > 0) || !(b0 > 0)) return null;

    let peak = vals[0], maxDd = 0;
    const curve = common.map((d, i) => {
      if (vals[i] > peak) peak = vals[i];
      const dd = peak > 0 ? (vals[i] / peak - 1) * 100 : 0;
      if (dd < maxDd) maxDd = dd;
      return { time: d, value: vals[i], idx: vals[i] / v0 * 100, btcIdx: btcs[i] / b0 * 100, dd };
    });

    const rp = [], rb = [];
    for (let i = 1; i < common.length; i++) {
      if (common[i] - common[i - 1] !== DAY) continue;
      rp.push(Math.log(vals[i] / vals[i - 1]));
      rb.push(Math.log(btcs[i] / btcs[i - 1]));
    }
    let beta = null, annualVol = null;
    if (rp.length >= 3) {
      const mp = rp.reduce((a, b) => a + b, 0) / rp.length, mb = rb.reduce((a, b) => a + b, 0) / rb.length;
      let cov = 0, vb = 0, vp = 0;
      for (let i = 0; i < rp.length; i++) { const dp = rp[i] - mp, db = rb[i] - mb; cov += dp * db; vb += db * db; vp += dp * dp; }
      if (vb > 0) beta = cov / vb;
      annualVol = Math.sqrt(vp / (rp.length - 1)) * Math.sqrt(365) * 100;
    }

    const totalReturnPct = (vals.at(-1) / v0 - 1) * 100, btcReturnPct = (btcs.at(-1) / b0 - 1) * 100;
    return { curve, days: common.length - 1, startVal: v0, endVal: vals.at(-1), totalReturnPct, btcReturnPct,
      alphaPct: totalReturnPct - btcReturnPct, maxDdPct: maxDd, beta, annualVol, covered: held.map(h => h.sym) };
  }

  // Rebalance planner: rows = [{ sym, qty, price }], targets = { SYM: weightPct }, extraUsd >= 0.
  function rebalance(rows, targets, extraUsd = 0) {
    const clean = (rows || []).filter(r => r && r.sym && r.price > 0);
    const totalNow = clean.reduce((t, r) => t + (r.qty > 0 ? r.qty * r.price : 0), 0);
    const add = Number.isFinite(+extraUsd) ? +extraUsd : 0;
    const totalTarget = totalNow + add;
    const wSum = clean.reduce((t, r) => t + (targets && targets[r.sym] > 0 ? +targets[r.sym] : 0), 0);
    if (!(totalTarget > 0) || !(wSum > 0)) return null;
    const items = clean.map(r => {
      const curVal = r.qty > 0 ? r.qty * r.price : 0;
      const curPct = totalNow > 0 ? curVal / totalNow * 100 : 0;
      const rawW = targets && targets[r.sym] > 0 ? +targets[r.sym] : 0;
      const targetPct = rawW / wSum * 100;
      const targetVal = totalTarget * targetPct / 100;
      const diffUsd = targetVal - curVal;
      const diffQty = diffUsd / r.price;
      const action = Math.abs(diffUsd) < 1 ? "hold" : diffUsd > 0 ? "buy" : "sell";
      return { sym: r.sym, price: r.price, curVal, curPct, targetPct, targetVal, diffUsd, diffQty, action };
    });
    return { totalNow, extraUsd: add, totalTarget, weightSum: wSum, items };
  }

  return { replayTxs, equityCurve, rebalance };
})();
