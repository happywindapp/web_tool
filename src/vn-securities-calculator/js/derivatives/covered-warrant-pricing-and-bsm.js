// Pure JS covered warrant (CW) engine: breakeven/leverage/HOSE limits, maturity settlement (5-session average + PIT), and Black-Scholes-Merton + Greeks.
const DerivCw = (() => {
  const { roundHalfUp, toJd, toVn, makeStepBuf, parseNumberSeries } = DerivFutures;
  const CW_TICK = 10;
  const CW_EXCHANGE_FEE = 0.00018;

  // Abramowitz-Stegun normal CDF (accuracy ≤ 7.5e-8) and standard normal PDF.
  const normPdf = x => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  function normCdf(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const p = normPdf(x) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - p : p;
  }

  function metricsAndLimits(p) {
    const type = p.type === "put" ? "put" : "call";
    const s = p.underlyingPrice, k = p.strike, ratio = p.ratio, cw = p.cwPrice;
    const refS = p.refUnderlying === "" || p.refUnderlying == null ? s : p.refUnderlying;
    const refCw = p.refCw === "" || p.refCw == null ? cw : p.refCw;
    const firstDay = Boolean(p.underlyingFirstDay);

    if (!Number.isFinite(s) || s <= 0) return { error: T("Giá cổ phiếu cơ sở (S) phải lớn hơn 0."), badField: "underlyingPrice" };
    if (!Number.isFinite(k) || k <= 0) return { error: T("Giá thực hiện (K) phải lớn hơn 0."), badField: "strike" };
    if (!Number.isFinite(ratio) || ratio <= 0) return { error: T("Tỷ lệ chuyển đổi (k) phải lớn hơn 0."), badField: "ratio" };
    if (!Number.isFinite(cw) || cw <= 0) return { error: T("Giá chứng quyền (P_CW) phải lớn hơn 0."), badField: "cwPrice" };
    if (!Number.isFinite(refS) || refS <= 0) return { error: T("Giá tham chiếu cổ phiếu cơ sở phải lớn hơn 0."), badField: "refUnderlying" };
    if (!Number.isFinite(refCw) || refCw <= 0) return { error: T("Giá tham chiếu chứng quyền phải lớn hơn 0."), badField: "refCw" };

    const S = makeStepBuf(), warnings = [];
    const diff = type === "call" ? s - k : k - s;
    const iv = Math.max(diff, 0) / ratio;
    const tv = cw - iv;
    const breakeven = type === "call" ? k + cw * ratio : k - cw * ratio;
    const perShareCost = cw * ratio;
    const leverage = s / perShareCost;
    const premium = (type === "call" ? breakeven - s : s - breakeven) / s;
    const moneyness = diff > 0 ? "ITM" : diff < 0 ? "OTM" : "ATM";

    const uLim = PriceRule.limits(refS, "HOSE", firstDay, "stock");
    const rawCeilCw = refCw + (uLim.ceil - refS) / ratio;
    const rawFloorCw = refCw - (refS - uLim.floor) / ratio;
    const ceilCw = PriceRule.down(rawCeilCw, CW_TICK);
    const floorCw = Math.max(CW_TICK, PriceRule.up(rawFloorCw, CW_TICK));

    if (tv < 0) warnings.push(T("Giá chứng quyền thấp hơn giá trị nội tại (giá trị thời gian âm)."));
    if (type === "put") warnings.push(T("Trên HOSE hiện chủ yếu niêm yết chứng quyền mua (Call); công thức Put mang tính đối xứng."));

    S.raw(`${T("Giá trị nội tại")} = max(${type === "call" ? "S − K" : "K − S"}, 0) / k = ${Num.fmt(Math.max(diff, 0), 2)} / ${Num.fmt(ratio, 4)} = ${Num.fmt(iv, 2)} ${T("đ")}`);
    S.raw(`${T("Giá trị thời gian")} = ${Num.fmt(cw, 2)} − ${Num.fmt(iv, 2)} = ${Num.fmt(tv, 2)} ${T("đ")}`);
    S.raw(`${T("Hoà vốn")} = K ${type === "call" ? "+" : "−"} P_CW × k = ${Num.fmt(k, 0)} ${type === "call" ? "+" : "−"} ${Num.fmt(cw, 0)} × ${Num.fmt(ratio, 4)} = ${Num.fmt(breakeven, 2)} ${T("đ")}`);
    S.raw(`${T("Đòn bẩy")} = S / (P_CW × k) = ${Num.fmt(s, 0)} / ${Num.fmt(perShareCost, 2)} = ${Num.fmt(leverage, 2)}×`);
    const beLbl = T("Hoà vốn");
    S.raw(`Premium = ${type === "call" ? `(${beLbl} − S)` : `(S − ${beLbl})`} / S = ${Num.pct(premium, 4)}`);
    S.step("CKCS HOSE tham chiếu {rs} đ ⇒ trần {uc} đ, sàn {uf} đ.", { rs: Num.fmt(refS, 0), uc: Num.fmt(uLim.ceil, 0), uf: Num.fmt(uLim.floor, 0) });
    S.raw(`${T("Trần CW")} = ⌊${Num.fmt(refCw, 0)} + (${Num.fmt(uLim.ceil, 0)} − ${Num.fmt(refS, 0)}) / ${Num.fmt(ratio, 4)}⌋₁₀ = ${Num.fmt(ceilCw, 0)} ${T("đ")}`);
    S.raw(`${T("Sàn CW")} = max(10, ⌈${Num.fmt(refCw, 0)} − (${Num.fmt(refS, 0)} − ${Num.fmt(uLim.floor, 0)}) / ${Num.fmt(ratio, 4)}⌉₁₀) = ${Num.fmt(floorCw, 0)} ${T("đ")}`);

    return {
      value: { type, s, k, ratio, cw, iv, tv, breakeven, perShareCost, leverage, premium, moneyness, uLim, ceilCw, floorCw },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  function maturitySettlement(p) {
    const type = p.type === "put" ? "put" : "call";
    const k = p.strike, ratio = p.ratio, qty = p.quantity;
    const taxRate = p.taxRate ?? 0.001, taxBase = p.taxBase === "underlying" ? "underlying" : "payout";
    const otherFee = p.otherFee === "" || p.otherFee == null ? 0 : p.otherFee;
    const buyPrice = p.buyPrice === "" || p.buyPrice == null ? null : p.buyPrice;
    const brokerFeeRate = p.brokerFeeRate ?? 0.0015;

    if (!Number.isFinite(k) || k <= 0) return { error: T("Giá thực hiện (K) phải lớn hơn 0."), badField: "strike" };
    if (!Number.isFinite(ratio) || ratio <= 0) return { error: T("Tỷ lệ chuyển đổi (k) phải lớn hơn 0."), badField: "ratio" };
    if (!Number.isInteger(qty) || qty <= 0) return { error: T("Số lượng chứng quyền phải là số nguyên dương."), badField: "quantity" };
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.1) return { error: T("Thuế suất TNCN phải từ 0% đến 10%."), badField: "taxRate" };
    if (!Number.isFinite(otherFee) || otherFee < 0) return { error: T("Phí khác phải lớn hơn hoặc bằng 0."), badField: "otherFee" };
    if (buyPrice != null && (!Number.isFinite(buyPrice) || buyPrice <= 0)) return { error: T("Giá mua CW phải lớn hơn 0."), badField: "buyPrice" };

    const parsed = parseNumberSeries(p.closePrices);
    if (parsed.error) return { error: parsed.error, badField: "closePrices" };
    const closes = parsed.values;
    if (closes.some(x => x <= 0)) return { error: T("Mọi giá đóng cửa CKCS phải lớn hơn 0."), badField: "closePrices" };

    const S = makeStepBuf(), warnings = [...parsed.notes];
    if (closes.length !== 5) {
      warnings.push(T("Theo TT 107/2016/TT-BTC, giá thanh toán là bình quân 05 phiên liền trước ngày đáo hạn (bạn đang nhập {n} phiên).", { n: closes.length }));
    }

    let windowDates = [], windowJds = [], matJd = NaN;
    if (String(p.maturityDate ?? "").trim()) {
      matJd = toJd(p.maturityDate);
      if (!Number.isInteger(matJd)) return { error: T("Ngày đáo hạn không hợp lệ (dd/mm/yyyy)."), badField: "maturityDate" };
      for (let i = closes.length; i >= 1; i--) {
        const jd = TradingDays.addTradingDays(matJd, -i);
        windowJds.push(jd);
        windowDates.push(toVn(jd));
      }
      S.step("{n} phiên liền trước đáo hạn {m}: {list}.", { n: closes.length, m: toVn(matJd), list: windowDates.join(", ") });
    }

    const adj = typeof CwAdjust !== "undefined"
      ? CwAdjust.adjustSettlementWindow({ closes, windowJds, windowDates, matJd, exDate: p.exDate, refBefore: p.refBefore, refAfter: p.refAfter })
      : { active: false, closes, factor: 1, rows: null, warnings: [], steps: [], formula: [], error: null };
    if (adj.error) return { error: adj.error, badField: adj.badField };
    const effCloses = adj.active ? adj.closes : closes;
    if (adj.active) {
      adj.steps.forEach((txt, idx) => { S.steps.push(txt); S.formula.push(Boolean(adj.formula[idx])); });
      warnings.push(...adj.warnings);
    }

    const settlePrice = effCloses.reduce((a, x) => a + x, 0) / effCloses.length;
    const rawDiff = type === "call" ? settlePrice - k : k - settlePrice;
    const inTheMoney = rawDiff > 0;
    const payoutPerCw = Math.max(rawDiff, 0) / ratio;
    const grossPayout = roundHalfUp(qty * payoutPerCw);
    const taxableAmount = !inTheMoney ? 0 : taxBase === "underlying" ? (qty * settlePrice) / ratio : grossPayout;
    const tax = roundHalfUp(taxableAmount * taxRate);
    const netPayout = Math.max(0, grossPayout - tax - roundHalfUp(otherFee));

    const fmtD = adj.active && adj.adjCount > 0 ? 2 : 0;
    S.raw(`S_tt = (${effCloses.map(x => Num.fmt(x, fmtD)).join(" + ")}) / ${effCloses.length} = ${Num.fmt(settlePrice, 2)} ${T("đ")}`);
    if (inTheMoney) {
      S.raw(`${T("Thanh toán / CW")} = (${type === "call" ? Num.fmt(settlePrice, 2) + " − " + Num.fmt(k, 0) : Num.fmt(k, 0) + " − " + Num.fmt(settlePrice, 2)}) / ${Num.fmt(ratio, 4)} = ${Num.fmt(payoutPerCw, 2)} ${T("đ")}`);
      S.raw(`${T("Tiền trước thuế")} = ${Num.fmt(qty, 0)} × ${Num.fmt(payoutPerCw, 2)} = ${Num.fmt(grossPayout, 0)} ${T("đ")}`);
      S.raw(`${T("Thuế TNCN")} (${Num.pct(taxRate, 2)} × ${Num.fmt(taxableAmount, 0)}) = ${Num.fmt(tax, 0)} ${T("đ")};  ${T("Thực nhận")} = ${Num.fmt(netPayout, 0)} ${T("đ")}`);
    } else {
      S.step("Chứng quyền kiệt giá (OTM) tại đáo hạn ⇒ không thực hiện quyền, tiền nhận = 0 đ, thuế = 0 đ.");
    }

    let costSummary = null;
    if (buyPrice != null) {
      const buyGross = roundHalfUp(buyPrice * qty);
      const exchangeFeePortion = roundHalfUp(buyGross * CW_EXCHANGE_FEE);
      const buyFee = Math.max(roundHalfUp(buyGross * brokerFeeRate), exchangeFeePortion);
      const totalBuyCost = buyGross + buyFee;
      const netPnl = netPayout - totalBuyCost;
      costSummary = { buyPrice, buyGross, buyFee, exchangeFeePortion, totalBuyCost, netPnl, roi: netPnl / totalBuyCost };
      S.step("So với vốn mua {c} đ (gồm phí {f} đ, trong đó phí Sở HOSE 0,018% = {ex} đ): lãi/lỗ ròng = {pl} đ ({roi}).", {
        c: Num.fmt(totalBuyCost, 0), f: Num.fmt(buyFee, 0), ex: Num.fmt(exchangeFeePortion, 0), pl: Num.fmt(netPnl, 0), roi: Num.pct(costSummary.roi, 2),
      });
    }

    return {
      value: {
        type, k, ratio, qty, closes, effectiveCloses: effCloses, windowDates, settlePrice,
        inTheMoney, payoutPerCw, grossPayout, taxableAmount, tax, otherFee: roundHalfUp(otherFee),
        netPayout, costSummary,
        ...(adj.active ? { adjRows: adj.rows, adjFactor: adj.factor, exDate: adj.exDate, adjCount: adj.adjCount } : {}),
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  function bsmCore(type, sStar, k, r, q, sigma, tYears, ratio) {
    const sqrtT = Math.sqrt(tYears);
    const sigSqrtT = sigma * sqrtT;
    const d1 = (Math.log(sStar / k) + (r - q + 0.5 * sigma * sigma) * tYears) / sigSqrtT;
    const d2 = d1 - sigSqrtT;
    const eq = Math.exp(-q * tYears), er = Math.exp(-r * tYears);
    const nd1 = normCdf(d1), nd2 = normCdf(d2), pdf1 = normPdf(d1);
    const callShare = sStar * eq * nd1 - k * er * nd2;
    const putShare = k * er * normCdf(-d2) - sStar * eq * normCdf(-d1);
    const optShare = type === "call" ? callShare : putShare;
    const cwFair = optShare / ratio;
    const deltaShare = type === "call" ? eq * nd1 : eq * (nd1 - 1);
    const deltaCw = deltaShare / ratio;
    const gammaCw = (eq * pdf1) / (sStar * sigSqrtT * ratio);
    const vegaCw1Pct = (sStar * eq * pdf1 * sqrtT * 0.01) / ratio;
    const thetaAnnual = type === "call"
      ? -(sStar * eq * pdf1 * sigma) / (2 * sqrtT) - r * k * er * nd2 + q * sStar * eq * nd1
      : -(sStar * eq * pdf1 * sigma) / (2 * sqrtT) + r * k * er * normCdf(-d2) - q * sStar * eq * normCdf(-d1);
    const thetaCwPerDay = thetaAnnual / (365 * ratio);
    return { d1, d2, nd1, nd2, callShare, putShare, optShare, cwFair, deltaShare, deltaCw, gammaCw, vegaCw1Pct, thetaCwPerDay };
  }

  function bsmValuation(p) {
    const type = p.type === "put" ? "put" : "call";
    const s0 = p.s0, k = p.strike, ratio = p.ratio, r = p.r, sigma = p.sigma, q = p.q ?? 0;
    const divCash = p.divCash === "" || p.divCash == null ? 0 : p.divCash;
    const divDays = p.divDays === "" || p.divDays == null ? 0 : p.divDays;
    const marketCwPrice = p.marketCwPrice === "" || p.marketCwPrice == null ? null : p.marketCwPrice;
    const timeMode = p.timeMode === "dates" ? "dates" : p.timeMode === "days" ? "days" : "months";

    if (!Number.isFinite(s0) || s0 <= 0) return { error: T("Giá cổ phiếu cơ sở (S0) phải lớn hơn 0."), badField: "s0" };
    if (!Number.isFinite(k) || k <= 0) return { error: T("Giá thực hiện (K) phải lớn hơn 0."), badField: "strike" };
    if (!Number.isFinite(ratio) || ratio <= 0) return { error: T("Tỷ lệ chuyển đổi (k) phải lớn hơn 0."), badField: "ratio" };
    if (!Number.isFinite(r) || r < -0.5 || r > 1) return { error: T("Lãi suất phi rủi ro (r) không hợp lệ."), badField: "r" };
    if (!Number.isFinite(sigma) || sigma <= 0 || sigma > 5) return { error: T("Độ biến động σ phải trong (0%; 500%]."), badField: "sigma" };
    if (!Number.isFinite(q) || q < 0 || q > 1) return { error: T("Lợi suất cổ tức (q) phải từ 0% đến 100%."), badField: "q" };
    if (!Number.isFinite(divCash) || divCash < 0) return { error: T("Cổ tức tiền dự kiến phải lớn hơn hoặc bằng 0."), badField: "divCash" };
    if (marketCwPrice != null && (!Number.isFinite(marketCwPrice) || marketCwPrice <= 0)) return { error: T("Giá CW thị trường phải lớn hơn 0."), badField: "marketCwPrice" };

    let tYears, daysCal;
    if (timeMode === "dates") {
      const jd1 = toJd(p.valuationDate), jd2 = toJd(p.maturityDate);
      if (!Number.isInteger(jd1)) return { error: T("Ngày định giá không hợp lệ (dd/mm/yyyy)."), badField: "valuationDate" };
      if (!Number.isInteger(jd2)) return { error: T("Ngày đáo hạn không hợp lệ (dd/mm/yyyy)."), badField: "maturityDate" };
      daysCal = jd2 - jd1;
      if (daysCal <= 0) return { error: T("Ngày đáo hạn phải sau ngày định giá."), badField: "maturityDate" };
      tYears = daysCal / 365;
    } else if (timeMode === "days") {
      daysCal = p.days;
      if (!Number.isFinite(daysCal) || daysCal <= 0 || daysCal > 3650) return { error: T("Số ngày đến đáo hạn phải lớn hơn 0."), badField: "days" };
      tYears = daysCal / 365;
    } else {
      if (!Number.isFinite(p.months) || p.months <= 0 || p.months > 120) return { error: T("Thời hạn (tháng) phải lớn hơn 0."), badField: "months" };
      tYears = p.months / 12;
      daysCal = tYears * 365;
    }

    if (divCash > 0 && (!Number.isFinite(divDays) || divDays < 0 || divDays > daysCal)) {
      return { error: T("Số ngày đến ngày trả cổ tức phải nằm trong thời hạn CW."), badField: "divDays" };
    }

    const S = makeStepBuf(), warnings = [];
    if (divCash > 0 && q > 0) warnings.push(T("Bạn đang nhập cả lợi suất cổ tức q lẫn cổ tức tiền mặt — chú ý tránh tính trùng cổ tức."));
    const pvDiv = divCash > 0 ? divCash * Math.exp(-r * (divDays / 365)) : 0;
    const sStar = s0 - pvDiv;
    if (!(sStar > 0)) return { error: T("Giá trị hiện tại cổ tức phải nhỏ hơn S0."), badField: "divCash" };

    const b = bsmCore(type, sStar, k, r, q, sigma, tYears, ratio);
    const omega = b.cwFair > 0 ? Math.abs(b.deltaCw) * s0 / b.cwFair : 0;
    const marketGap = marketCwPrice != null ? marketCwPrice - b.cwFair : null;
    const marketGapPct = marketCwPrice != null && b.cwFair > 0 ? marketGap / b.cwFair : null;

    // Reverse solve Implied Volatility (IV) when marketCwPrice is provided.
    let impliedVol = null, ivNote = null;
    if (marketCwPrice != null) {
      const ivFn = sig => bsmCore(type, sStar, k, r, q, sig, tYears, ratio).cwFair - marketCwPrice;
      const intrinsicDisc = type === "call"
        ? Math.max(0, sStar * Math.exp(-q * tYears) - k * Math.exp(-r * tYears)) / ratio
        : Math.max(0, k * Math.exp(-r * tYears) - sStar * Math.exp(-q * tYears)) / ratio;
      const upperCap = (type === "call" ? sStar * Math.exp(-q * tYears) : k * Math.exp(-r * tYears)) / ratio;
      if (marketCwPrice <= intrinsicDisc + 1e-8) {
        ivNote = T("Giá CW thị trường ≤ giá trị nội tại chiết khấu — không tồn tại IV dương.");
      } else if (marketCwPrice >= upperCap - 1e-8) {
        ivNote = T("Giá CW thị trường ≥ trần lý thuyết — IV vượt giới hạn.");
      } else {
        const solved = Fin.solve(ivFn, 1e-4, 5.0);
        if (Number.isFinite(solved) && solved > 0) {
          impliedVol = solved;
          S.step("Độ biến động hàm ý (IV) khớp giá thị trường {mp} đ: σ_IV = {iv}.", { mp: Num.fmt(marketCwPrice, 2), iv: Num.pct(impliedVol, 2) });
        } else {
          ivNote = T("Không tìm được IV hội tụ trong khoảng (0,01%; 500%].");
        }
      }
    }

    if (pvDiv > 0) S.raw(`S* = S₀ − PV(D) = ${Num.fmt(s0, 0)} − ${Num.fmt(pvDiv, 2)} = ${Num.fmt(sStar, 2)} ${T("đ")}`);
    S.raw(`T = ${Num.fmt(tYears, 6)} ${T("năm")};  d₁ = ${Num.fmt(b.d1, 4)};  d₂ = ${Num.fmt(b.d2, 4)}`);
    S.raw(`N(d₁) = ${Num.fmt(b.nd1, 4)};  N(d₂) = ${Num.fmt(b.nd2, 4)}`);
    S.raw(`${type === "call" ? "C" : "P"} (1 CP) = ${Num.fmt(b.optShare, 2)} ${T("đ")} ⇒ CW = ${Num.fmt(b.optShare, 2)} / ${Num.fmt(ratio, 4)} = ${Num.fmt(b.cwFair, 2)} ${T("đ")}`);
    S.raw(`Delta_CW = ${Num.fmt(b.deltaCw, 4)};  Gamma_CW = ${Num.fmt(b.gammaCw, 6)};  Vega (1% σ) = ${Num.fmt(b.vegaCw1Pct, 2)} ${T("đ")};  Theta (${T("ngày")}) = ${Num.fmt(b.thetaCwPerDay, 2)} ${T("đ")}`);

    const grid = [-0.1, -0.05, 0, 0.05, 0.1].map(chg => {
      const sNew = sStar * (1 + chg);
      const g = bsmCore(type, sNew, k, r, q, sigma, tYears, ratio);
      return { chg, spot: s0 * (1 + chg), cwFair: g.cwFair, deltaCw: g.deltaCw, iv: Math.max(type === "call" ? s0 * (1 + chg) - k : k - s0 * (1 + chg), 0) / ratio };
    });

    // 2D Theta-decay matrix: Spot shifts x remaining time fractions.
    const dayPoints = [...new Set([Math.max(1, Math.round(daysCal)), Math.max(1, Math.round(daysCal * 0.75)), Math.max(1, Math.round(daysCal * 0.5)), Math.max(1, Math.round(daysCal * 0.25)), 1])].sort((a, b) => b - a);
    const thetaMatrix = {
      days: dayPoints,
      rows: [-0.1, -0.05, 0, 0.05, 0.1].map(chg => ({
        chg,
        spot: s0 * (1 + chg),
        prices: dayPoints.map(d => bsmCore(type, sStar * (1 + chg), k, r, q, sigma, d / 365, ratio).cwFair),
      })),
    };

    const breakeven = type === "call" ? k + b.cwFair * ratio : k - b.cwFair * ratio;
    return {
      value: { type, s0, sStar, pvDiv, k, ratio, r, q, sigma, tYears, daysCal, ...b, omega, breakeven, marketCwPrice, marketGap, marketGapPct, impliedVol, ivNote, grid, thetaMatrix },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  return { CW_TICK, CW_EXCHANGE_FEE, normCdf, normPdf, metricsAndLimits, maturitySettlement, bsmValuation };
})();
