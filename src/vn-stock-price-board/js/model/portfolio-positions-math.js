// Pure portfolio position & P&L math (no DOM): market value, cost, unrealized / intraday P&L, sector weights, cash dividend estimate.
const PortfolioMath = (() => {
  const MAX = 200, DEF_SELL_FEE = 0.15, DEF_SELL_TAX = 0.1;

  function clean(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    let n = 0;
    for (const [k, v] of Object.entries(raw)) {
      if (n >= MAX || !WatchParse.isSymbol(k) || !v || typeof v !== "object") continue;
      const qty = Math.floor(+v.qty), avgCost = +v.avgCost;
      if (Number.isFinite(qty) && qty > 0 && Number.isFinite(avgCost) && avgCost > 0) {
        out[k] = { qty, avgCost: Math.round(avgCost * 1000) / 1000 };
        n++;
      }
    }
    return out;
  }

  // Evaluate one holding against its live quote (prices in thousand VND, qty in shares).
  // pos.fresh = { qty, value }: shares bought in the quoted session gain from their buy price, not from the reference.
  function evalOne(pos, q, opt = {}) {
    if (!pos || !pos.qty || !(pos.avgCost >= 0)) return null;
    const price = q && (q.last || q.ref) ? (q.last || q.ref) : pos.avgCost;
    const hasQuote = !!(q && (q.last || q.ref));
    const costVnd = Number.isFinite(pos.cost) ? pos.cost : pos.qty * pos.avgCost * 1000;
    const marketVnd = pos.qty * price * 1000;
    const sellCostVnd = opt.netFee ? marketVnd * ((opt.sellFeePct ?? DEF_SELL_FEE) + (opt.taxPct ?? DEF_SELL_TAX)) / 100 : 0;
    const pnlVnd = marketVnd - costVnd - sellCostVnd;
    const pnlPct = costVnd > 0 ? pnlVnd / costVnd * 100 : null;
    const n = Math.min(pos.fresh?.qty || 0, pos.qty), buy = n ? pos.fresh.value / pos.fresh.qty : 0, old = pos.qty - n;
    const dayPnlVnd = q && q.last && q.ref ? (old * (q.last - q.ref) + n * (q.last - buy)) * 1000 : 0;
    const dayBase = q && q.ref ? (old * q.ref + n * buy) * 1000 : 0;
    const dayPnlPct = dayBase > 0 ? dayPnlVnd / dayBase * 100 : 0;
    return { qty: pos.qty, avgCost: pos.avgCost, price, hasQuote, costVnd, marketVnd, sellCostVnd, pnlVnd, pnlPct, dayPnlVnd, dayPnlPct, dayBase };
  }

  function summary(positions, quotesMap, sectorOf, opt = {}) {
    const items = [];
    let totalCost = 0, totalMarket = 0, totalPnl = 0, totalDayPnl = 0, totalDayBase = 0;
    for (const [sym, pos] of Object.entries(positions || {})) {
      const q = quotesMap && typeof quotesMap.get === "function" ? quotesMap.get(sym) : quotesMap?.[sym];
      const ev = evalOne(pos, q, opt);
      if (!ev) continue;
      items.push({ sym, sector: sectorOf ? (sectorOf(sym) || "other") : "other", ...ev });
      totalCost += ev.costVnd;
      totalMarket += ev.marketVnd;
      totalPnl += ev.pnlVnd;
      totalDayPnl += ev.dayPnlVnd;
      totalDayBase += ev.dayBase;
    }
    items.sort((a, b) => b.marketVnd - a.marketVnd);
    const secMap = new Map();
    for (const it of items) {
      it.weight = totalMarket > 0 ? it.marketVnd / totalMarket * 100 : 0;
      secMap.set(it.sector, (secMap.get(it.sector) || 0) + it.marketVnd);
    }
    const bySector = [...secMap.entries()].map(([code, marketVnd]) => ({ code, marketVnd, weight: totalMarket > 0 ? marketVnd / totalMarket * 100 : 0 }))
      .sort((a, b) => b.marketVnd - a.marketVnd);
    return {
      items, bySector, count: items.length,
      totalCost, totalMarket, totalPnl,
      totalPnlPct: totalCost > 0 ? totalPnl / totalCost * 100 : 0,
      totalDayPnl,
      totalDayPnlPct: totalDayBase > 0 ? totalDayPnl / totalDayBase * 100 : 0,
    };
  }

  // Estimate cash dividend (VND) for a corporate event when the user holds qty shares; 5% personal income tax in VN.
  function dividendCash(qty, ev) {
    if (!qty || qty <= 0 || !ev) return null;
    let perShare = Number.isFinite(+ev.dividend) && +ev.dividend > 0 ? +ev.dividend : 0;
    if (!perShare && /DIVIDEND|CỔ TỨC.*TIỀN/i.test(`${ev.type || ""} ${ev.typeDesc || ""}`)) {
      const mVnd = /([\d.,]+)\s*(?:đồng|đ\/cp|vnd)/i.exec(ev.note || "");
      if (mVnd) perShare = parseFloat(mVnd[1].replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
      else {
        const mPct = /([\d.,]+)\s*%/.exec(ev.ratio || ev.note || "");
        if (mPct) perShare = parseFloat(mPct[1].replace(",", ".")) * 100;
      }
    }
    if (!Number.isFinite(perShare) || perShare <= 0) return null;
    const grossVnd = qty * perShare;
    return { perShare, grossVnd, netVnd: grossVnd * 0.95 };
  }

  return { clean, evalOne, summary, dividendCash, MAX };
})();
