// Pure derivatives math: market-wide OI/volume-weighted funding, Spot–Perp Cash & Carry arbitrage scanner, Price vs OI divergence.
const DerivMath = (() => {
  const FEE_ROUNDTRIP = 0.28; // ~0.1% spot ×2 + ~0.04% futures ×2 (taker rough estimate, %)

  // Binance pays funding every 1, 4 or 8 h; every view compares and annualises the 8 h equivalent.
  const per8h = (rate, hours) => rate * 8 / (hours || 8);
  // list: [{ t (ms), rate (% per period) }] oldest first → %/8h, each point scaled by its own gap (the period changes over time).
  function history8h(list, hours = 8) {
    return list.map((x, i) => {
      const near = list[i - 1] || list[i + 1], gap = near ? Math.round(Math.abs(x.t - near.t) / 36e5) : 0;
      return { t: x.t, rate: per8h(x.rate, [1, 2, 4, 8].includes(gap) ? gap : hours) };
    });
  }

  // futRows: from Futures.board; oiMap: optional Map<pair, { oiv, oiPct24h }>
  function marketOverview(futRows, oiMap = null) {
    const list = Array.isArray(futRows) ? futRows : [];
    if (!list.length) return null;
    let totalVol = 0, totalOi = 0, wSum = 0, wDen = 0, oiUsed = false, hotLong = 0, negShort = 0;
    for (const f of list) {
      totalVol += f.qvol || 0;
      if (f.funding > 0.03) hotLong++;
      else if (f.funding < 0) negShort++;
      const oi = oiMap && oiMap.get(f.pair);
      if (oi && oi.oiv > 0) {
        totalOi += oi.oiv;
        if (Number.isFinite(f.funding)) { wSum += f.funding * oi.oiv; wDen += oi.oiv; oiUsed = true; }
      }
    }
    if (!oiUsed) {
      for (const f of list) if (Number.isFinite(f.funding) && f.qvol > 0) { wSum += f.funding * f.qvol; wDen += f.qvol; }
    }
    const weightedFunding = wDen > 0 ? wSum / wDen : 0;
    return { count: list.length, totalVol, totalOi, weightedFunding, weightedBy: oiUsed ? "oi" : "vol", hotLong, negShort };
  }

  // Cash & Carry: Long Spot + Short Perpetual when funding > 0 (or display negative funding pairs when posOnly=false).
  function cashAndCarry(futRows, spotPriceOf, { posOnly = false, minVol = 1e6 } = {}) {
    const out = [];
    for (const f of (futRows || [])) {
      if (!(f.qvol >= minVol) || !Number.isFinite(f.funding)) continue;
      if (posOnly && !(f.funding > 0)) continue;
      const spot = spotPriceOf ? spotPriceOf(f.sym) : null;
      if (!(spot > 0)) continue;
      const perpUnit = f.mark / (f.mult || 1);
      const basisPct = (perpUnit / spot - 1) * 100;
      const apr = f.funding * 3 * 365;
      const hours = f.hours || 8, breakEvenPeriods = f.funding > 0 ? Math.ceil(FEE_ROUNDTRIP / (f.funding * hours / 8) - 1e-9) : null;
      out.push({ pair: f.pair, sym: f.sym, mult: f.mult || 1, spot, mark: f.mark, qvol: f.qvol, funding: f.funding, hours, apr, basisPct,
        breakEvenPeriods, breakEvenDays: breakEvenPeriods != null ? +(breakEvenPeriods * hours / 24).toFixed(1) : null,
        strategy: f.funding > 0 ? "cashCarry" : "negFunding" });
    }
    return out.sort((a, b) => posOnly ? b.funding - a.funding : Math.abs(b.funding) - Math.abs(a.funding));
  }

  function oiDivergence(pricePct, oiPct) {
    if (!Number.isFinite(pricePct) || !Number.isFinite(oiPct)) return { code: "flat", tone: "muted", label: "Đi ngang / cân bằng" };
    if (pricePct > 1 && oiPct > 2) return { code: "longBuild", tone: "up", label: "Tiền mới vào Long" };
    if (pricePct > 1 && oiPct < -2) return { code: "shortSqueeze", tone: "ref", label: "Short squeeze (đóng Short)" };
    if (pricePct < -1 && oiPct > 2) return { code: "shortBuild", tone: "down", label: "Bán khống mở mạnh" };
    if (pricePct < -1 && oiPct < -2) return { code: "longFlush", tone: "down", label: "Long bị chốt / thanh lý" };
    return { code: "flat", tone: "muted", label: "Đi ngang / cân bằng" };
  }

  return { per8h, history8h, marketOverview, cashAndCarry, oiDivergence, FEE_ROUNDTRIP };
})();
