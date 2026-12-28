// Pure JS equity engine (part 1): trading fees/taxes + T+n settlement date + Weighted Average Cost (WAC) & P&L.
const EquityFeesWac = (() => {
  const EXCHANGE_FEE_RATE = Object.freeze({
    HOSE: 0.00027,
    HNX: 0.00027,
    UPCOM: 0.00018,
    ETF_CW: 0.00018,
  });
  const PAR_VALUE = 10000; // par of listed shares, the base of the 5% tax on stock dividends
  function dividendTax(qty, price = PAR_VALUE, rate = 0.05) {
    const base = Math.min(PAR_VALUE, price);
    return { base, tax: roundHalfUp(qty * base * rate) };
  }
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
  const pad2 = n => String(n).padStart(2, "0");

  // Standard financial half-up rounding to integer VND.
  const roundHalfUp = x => (x >= 0 ? Math.floor(x + 0.5 + 1e-12) : -Math.floor(-x + 0.5 + 1e-12));

  function toJd(raw) {
    if (Number.isInteger(raw)) return raw >= MIN_JD && raw <= MAX_JD ? raw : NaN;
    const s = String(raw ?? "").trim();
    if (!s) return NaN;
    let d, m, y;
    let hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (hit) { d = +hit[1]; m = +hit[2]; y = +hit[3]; }
    else {
      hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!hit) return NaN;
      y = +hit[1]; m = +hit[2]; d = +hit[3];
    }
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || !LunarCal.validSolar(d, m, y)) return NaN;
    return LunarCal.jdFromDate(d, m, y);
  }

  function toVn(jd) {
    if (!Number.isInteger(jd)) return "";
    const s = LunarCal.jdToDate(jd);
    return `${pad2(s.d)}/${pad2(s.m)}/${s.y}`;
  }

  function toIso(jd) {
    if (!Number.isInteger(jd)) return "";
    const s = LunarCal.jdToDate(jd);
    return `${s.y}-${pad2(s.m)}-${pad2(s.d)}`;
  }

  function makeStepBuf() {
    const steps = [], formula = [];
    return {
      steps, formula,
      step: (vi, params) => { steps.push(T(vi, params)); formula.push(false); },
      raw: s => { steps.push(s); formula.push(true); },
    };
  }

  function exchangeKind(market) {
    if (market === "ETF_CW") return { exch: "HOSE", kind: "etf" };
    if (market === "HNX" || market === "UPCOM") return { exch: market, kind: "stock" };
    return { exch: "HOSE", kind: "stock" };
  }

  // An all-in broker fee never costs less than the exchange fee inside it.
  function sideBreakdown(gross, brokerFeeRate, exchangeFeeRate, includeExchangeInBroker, otherFee, sellTaxRate, isSell) {
    const exchangeFee = roundHalfUp(gross * exchangeFeeRate);
    const brokerFee = roundHalfUp(gross * brokerFeeRate);
    const tradeFee = includeExchangeInBroker ? Math.max(brokerFee, exchangeFee) : brokerFee + exchangeFee;
    const totalFee = tradeFee + roundHalfUp(otherFee);
    const tax = isSell ? roundHalfUp(gross * sellTaxRate) : 0;
    const effRate = includeExchangeInBroker ? Math.max(brokerFeeRate, exchangeFeeRate) : brokerFeeRate + exchangeFeeRate;
    return { gross, exchangeFee, brokerFee, tradeFee, otherFee: roundHalfUp(otherFee), totalFee, tax, effRate };
  }

  // For calculators without a market field: the fee stays as typed, with a warning when it is below every exchange fee.
  const lowFeeWarnings = rate => (rate < EXCHANGE_FEE_RATE.UPCOM - 1e-9
    ? [T("Phí {b} thấp hơn phí giao dịch Sở mà CTCK vẫn thu hộ (0,027% với HOSE/HNX; 0,018% với UPCoM, ETF, CW). Hãy nhập tổng phí thực trả.", { b: Num.pct(rate, 3) })]
    : []);

  function tradeFee(p) {
    const mode = p.mode === "sell" ? "sell" : p.mode === "roundtrip" ? "roundtrip" : "buy";
    const market = Object.prototype.hasOwnProperty.call(EXCHANGE_FEE_RATE, p.market) ? p.market : "HOSE";
    const qty = p.quantity;
    const buyPrice = p.buyPrice;
    const sellPrice = p.sellPrice;
    const brokerFeeRate = p.brokerFeeRate;
    const sellTaxRate = p.sellTaxRate ?? 0.001;
    const otherFee = p.otherFee ?? 0;
    const includeExchangeInBroker = p.includeExchangeInBroker !== false;
    const tPlus = p.tPlus ?? 2;

    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Khối lượng cổ phiếu phải là số nguyên dương."), badField: "quantity" };
    if ((mode === "buy" || mode === "roundtrip") && (!Number.isFinite(buyPrice) || buyPrice <= 0)) return { error: T("Giá mua phải lớn hơn 0."), badField: "buyPrice" };
    if ((mode === "sell" || mode === "roundtrip") && (!Number.isFinite(sellPrice) || sellPrice <= 0)) return { error: T("Giá bán phải lớn hơn 0."), badField: "sellPrice" };
    if (!Number.isFinite(brokerFeeRate) || brokerFeeRate < 0 || brokerFeeRate > 0.1) return { error: T("Tỷ lệ phí môi giới phải từ 0% đến 10%."), badField: "brokerFeeRate" };
    if (!Number.isFinite(sellTaxRate) || sellTaxRate < 0 || sellTaxRate > 0.1) return { error: T("Thuế suất bán phải từ 0% đến 10%."), badField: "sellTaxRate" };
    if (!Number.isFinite(otherFee) || otherFee < 0) return { error: T("Phí khác phải lớn hơn hoặc bằng 0."), badField: "otherFee" };
    if (!Number.isInteger(tPlus) || tPlus < 0 || tPlus > 10) return { error: T("Chu kỳ thanh toán T+n phải là số nguyên từ 0 đến 10."), badField: "tPlus" };

    const exRate = EXCHANGE_FEE_RATE[market], belowExchange = includeExchangeInBroker && brokerFeeRate < exRate - 1e-9;
    const warnings = [];
    if (qty < 100) warnings.push(T("Khối lượng {q} cổ phiếu thuộc lô lẻ (1–99 CP).", { q: Num.fmt(qty, 0) }));
    else if (qty % 100 !== 0) warnings.push(T("Khối lượng {q} cổ phiếu không chia hết cho lô chẵn 100 CP.", { q: Num.fmt(qty, 0) }));
    if (belowExchange) {
      warnings.push(T("Phí môi giới ({b}) thấp hơn phí giao dịch Sở ({e}): đang tính theo phí Sở, vì CTCK vẫn phải nộp khoản này cho Sở.", { b: Num.pct(brokerFeeRate, 4), e: Num.pct(exRate, 4) }));
    }

    const { exch, kind } = exchangeKind(market);
    if ((mode === "buy" || mode === "roundtrip") && !PriceRule.onTick(buyPrice, exch, kind)) {
      warnings.push(T("Giá mua {p} đ không khớp bước giá khớp lệnh ({t} đ); chỉ áp dụng nếu là giao dịch thỏa thuận.", { p: Num.fmt(buyPrice, 0), t: Num.fmt(PriceRule.tick(buyPrice, exch, kind), 0) }));
    }
    if ((mode === "sell" || mode === "roundtrip") && !PriceRule.onTick(sellPrice, exch, kind)) {
      warnings.push(T("Giá bán {p} đ không khớp bước giá khớp lệnh ({t} đ); chỉ áp dụng nếu là giao dịch thỏa thuận.", { p: Num.fmt(sellPrice, 0), t: Num.fmt(PriceRule.tick(sellPrice, exch, kind), 0) }));
    }

    let tradeJd = null, settleJd = null, tradeInfo = null, settleInfo = null;
    if (p.tradeDate != null && String(p.tradeDate).trim() !== "") {
      tradeJd = toJd(p.tradeDate);
      if (!Number.isInteger(tradeJd)) return { error: T("Ngày giao dịch chưa đúng định dạng dd/mm/yyyy."), badField: "tradeDate" };
      tradeInfo = TradingDays.isTradingDay(tradeJd);
      if (tradeInfo && !tradeInfo.ok) {
        warnings.push(T("Ngày giao dịch {d} rơi vào ngày nghỉ ({reason}).", { d: toVn(tradeJd), reason: T(tradeInfo.label || "Ngày nghỉ") }));
      }
      settleJd = TradingDays.addTradingDays(tradeJd, tPlus);
      settleInfo = settleJd ? TradingDays.isTradingDay(settleJd) : null;
      if (settleInfo && settleInfo.estimated) {
        warnings.push(T("Năm của ngày thanh toán {d} nằm ngoài bảng nghỉ chính thức 2025–2027 (lịch dự kiến*).", { d: toVn(settleJd) }));
      }
    }

    const S = makeStepBuf();
    const out = { mode, market, quantity: qty, exchangeFeeRate: exRate, tradeJd, settleJd, tPlus };
    S.step("Phí Sở quy định cho {m} là {r} (QĐ 1541/QĐ-BTC); {note}", {
      m: market, r: Num.pct(exRate, 4),
      note: !includeExchangeInBroker ? T("tính cộng thêm ngoài phí môi giới.") : belowExchange ? T("cao hơn phí môi giới nên dùng mức này.") : T("đã nằm trong phí môi giới CTCK."),
    });

    if (mode === "buy" || mode === "roundtrip") {
      const gross = qty * buyPrice;
      const b = sideBreakdown(gross, brokerFeeRate, exRate, includeExchangeInBroker, otherFee, 0, false);
      const totalPay = gross + b.totalFee;
      const denom = 1 - b.effRate - sellTaxRate;
      const breakeven = denom > 0 ? (totalPay + roundHalfUp(otherFee)) / (qty * denom) : NaN;
      out.buy = { ...b, price: buyPrice, net: totalPay, breakeven };
      S.step("Chiều mua: Giá trị = {q} × {p} = {g} đ; Phí GD = {f} đ (trong đó phí Sở = {e} đ){o}; Tổng tiền trả = {n} đ.", {
        q: Num.fmt(qty, 0), p: Num.fmt(buyPrice, 0), g: Num.fmt(gross, 0), f: Num.fmt(b.tradeFee, 0),
        e: Num.fmt(b.exchangeFee, 0), o: b.otherFee ? T(" + phí khác {x} đ", { x: Num.fmt(b.otherFee, 0) }) : "",
        n: Num.fmt(totalPay, 0),
      });
      if (Number.isFinite(breakeven)) {
        S.step("Giá bán hoà vốn ước tính (cùng biểu phí + thuế bán {t}) = {be} đ/CP.", { t: Num.pct(sellTaxRate, 2), be: Num.fmt(breakeven, 2) });
      }
    }

    if (mode === "sell" || mode === "roundtrip") {
      const gross = qty * sellPrice;
      const s = sideBreakdown(gross, brokerFeeRate, exRate, includeExchangeInBroker, otherFee, sellTaxRate, true);
      const totalReceive = gross - s.totalFee - s.tax;
      out.sell = { ...s, price: sellPrice, net: totalReceive };
      S.step("Chiều bán: Giá trị = {q} × {p} = {g} đ; Phí GD = {f} đ (phí Sở = {e} đ){o}; Thuế TNCN bán ({t}) = {tx} đ; Tiền thực nhận = {n} đ.", {
        q: Num.fmt(qty, 0), p: Num.fmt(sellPrice, 0), g: Num.fmt(gross, 0), f: Num.fmt(s.tradeFee, 0),
        e: Num.fmt(s.exchangeFee, 0), o: s.otherFee ? T(" + phí khác {x} đ", { x: Num.fmt(s.otherFee, 0) }) : "",
        t: Num.pct(sellTaxRate, 2), tx: Num.fmt(s.tax, 0), n: Num.fmt(totalReceive, 0),
      });
    }

    if (mode === "roundtrip") {
      const netProfit = out.sell.net - out.buy.net;
      const returnPct = out.buy.net > 0 ? netProfit / out.buy.net : NaN;
      const totalCosts = out.buy.totalFee + out.sell.totalFee + out.sell.tax;
      out.roundtrip = { netProfit, returnPct, totalCosts };
      S.step("Lãi / lỗ ròng = {s} − {b} = {pl} đ ({pct}); Tổng phí & thuế cả vòng = {c} đ.", {
        s: Num.fmt(out.sell.net, 0), b: Num.fmt(out.buy.net, 0), pl: Num.fmt(netProfit, 0),
        pct: Num.pct(returnPct, 4), c: Num.fmt(totalCosts, 0),
      });
    }

    if (settleJd) {
      S.step("Ngày thanh toán T+{n}: từ {td} → {sd} (hoàn tất 11h00–11h30, phân bổ trước 13h00 chiều T+{n} theo QĐ 109/QĐ-VSD).", {
        n: tPlus, td: toVn(tradeJd), sd: toVn(settleJd),
      });
    }

    return { value: out, steps: S.steps, formula: S.formula, warnings, error: null };
  }

  const { parseTradesText } = EquityTrades;

  const wacAndPnl = createEquityWac({ roundHalfUp, dividendTax, makeStepBuf, lowFeeWarnings, parseTradesText });
  return { dividendTax, EXCHANGE_FEE_RATE, roundHalfUp, toJd, toVn, toIso, sideBreakdown, lowFeeWarnings, tradeFee, parseTradesText, wacAndPnl };
})();
