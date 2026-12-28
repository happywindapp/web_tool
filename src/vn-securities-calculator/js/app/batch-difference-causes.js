const BatchCauses = (() => {
  function fees(x, amount, add, tol) {
    const { gross, brokerRate, exchFee, qty, market } = x;
    const rates = EquityFeesWac.EXCHANGE_FEE_RATE;
    const fee = (g, rate = brokerRate, ex = rates[market], included = true) => market
      ? EquityFeesWac.sideBreakdown(g, rate, ex, included, 0, 0, false).totalFee
      : BondPricing.settlementAmount({ dirtyPerBond: g, quantity: 1, bondType: x.bondType.toLowerCase(), brokerFeeRate: rate }).value.totalFee;
    const target = amount - (market ? 0 : exchFee);
    const first = market && Math.abs(amount - exchFee) <= tol ? 0 : Math.max(0, Math.ceil((target - tol - 0.5) * 20000 / gross));
    const last = Math.min(2000, Math.floor((target + tol + 0.5) * 20000 / gross));
    for (let step = first; step <= last; step++) {
      const rate = step / 20000;
      if (rate !== brokerRate) add(fee(gross, rate), T("mức phí {r}", { r: Num.pct(rate, 3) }));
    }
    if (market) {
      add(fee(gross, brokerRate, rates[market], false), T("phí Sở thu ngoài phí môi giới"));
      const other = rates[market] === rates.HOSE ? rates.UPCOM : rates.HOSE;
      add(fee(gross, brokerRate, other), T("khác sàn, phí Sở {r}", { r: Num.pct(other, 3) }));
    } else add(Math.max(exchFee, x.totalFee - exchFee), T("phí môi giới đã gồm phí Sở"));
    if (Math.abs(amount - x.totalFee) <= 5 && Number.isInteger(qty)) {
      for (let n = 2; n <= Math.min(12, qty); n++) {
        const part = Math.floor(qty / n), rest = qty % n, unit = x.price ?? x.dirty;
        const sum = fee(unit * part) * (n - rest) + (rest ? fee(unit * (part + 1)) * rest : 0);
        if (add(sum, T("làm tròn phí riêng từng lần khớp"))) break;
      }
    }
  }

  function interest(x, add) {
    for (let offset = -1; offset <= 2; offset++) {
      const settlement = x.terms.settlement + offset;
      for (let basis = 0; basis <= 4; basis++) {
        if (!offset && basis === x.terms.basis) continue;
        const ai = BondPricing.accruedInterest({ ...x.terms, basis, settlement });
        if (!ai.error) add(ai.rounded, T("basis {b} đến {d}", { b: basis, d: DayCount.toVn(settlement) }));
      }
    }
    add(BondPricing.roundHalfUp(x.rawAi * x.qty) / x.qty, T("làm tròn lãi trên cả lô"));
  }

  function taxes(x, amount, add) {
    if (x.side !== "SELL") return;
    add(0, T("chưa trừ thuế"));
    if (!x.market || x.market === "ETF_CW") return;
    const tax = n => EquityFeesWac.dividendTax(n, x.price).tax;
    const base = x.tax - tax(x.dividends);
    const n = Math.round((amount - base) * x.qty / tax(x.qty));
    if (n >= 1 && n <= x.qty) add(base + tax(n), T("{n} cổ phiếu cổ tức trong lệnh bán", { n }));
    if (x.dividends) add(base, T("chưa trừ thuế cổ phiếu cổ tức"));
  }

  function cash(x, add, actual) {
    const sign = x.side === "SELL" ? 1 : -1;
    add(x.net + sign * x.totalFee, T("chưa tính phí"));
    add(x.net + x.tax, T("chưa tính thuế"));
    add(x.net + sign * 2 * x.totalFee, T("ngược dấu phí"));
    const sellTax = x.market
      ? EquityFeesWac.sideBreakdown(x.gross, x.brokerRate, EquityFeesWac.EXCHANGE_FEE_RATE[x.market], true, 0, 0.001, true).tax
      : BondPricing.roundHalfUp(x.gross * BondPricing.PIT_SELL);
    add(sign === 1 ? (actual < 0 ? -1 : 1) * (x.gross + x.totalFee) : x.gross - x.totalFee - sellTax, T("ngược chiều mua/bán"));
  }

  function explain(x, tol = 1) {
    const messages = [];
    for (const d of x.diffs) {
      if (Math.abs(d.delta) <= tol) continue;
      const options = [];
      const amount = d.k === "net" && x.side === "BUY" ? Math.abs(d.actual) : d.actual;
      const add = (value, label) => {
        if (!(Math.abs(value - amount) <= tol)) return false;
        options.push(label);
        return true;
      };
      if (d.k === "ai") interest(x, add);
      if (d.k === "totalFee") fees(x, amount, add, tol);
      if (d.k === "tax") taxes(x, amount, add);
      if (d.k === "net") cash(x, add, d.actual);
      if (options.length) messages.push(T("Có thể do {why}.", { why: options.join(T(" hoặc ")) }));
    }
    return messages.join(" ") || (x.status === "different" ? T("Chưa rõ nguyên nhân") : "");
  }
  return { explain };
})();
