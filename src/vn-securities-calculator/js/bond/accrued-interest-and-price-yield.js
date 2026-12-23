// Bond accrued interest, clean/dirty price from yield (Excel PRICE + VN TT 107/2020 GG), yield from price (Newton + bisection), and VN settlement fees/tax.
const BondPricing = (() => {
  const EXCH_FEE = { tpcp: 0.000042, tpdn: 0.000054, tprl: 0.000054, "tprl-otc": 0.00005 };
  const PIT_SELL = 0.001;

  const roundHalfUp = x => { const r = Math.sign(x) * Math.floor(Math.abs(x) + 0.5 + 1e-12); return r === 0 ? 0 : r; };
  const floorVnd = x => Math.floor(x + 1e-9);

  // Build cash-flow list from CouponSchedule.coupInfo: [{ k, exp, cf, coupon, principal, payDate }].
  function cashflows(info, rate, par, redemption, frequency) {
    const c = (par * rate) / frequency;
    const out = [];
    for (let i = 0; i < info.remaining.length; i++) {
      const k = i + 1, p = info.remaining[i];
      const coupon = k === 1 ? (info.exInterest ? 0 : c * p.stubPeriods) : c;
      const principal = k === info.remaining.length ? redemption : 0;
      out.push({ k, exp: i + info.dscFrac, cf: coupon + principal, coupon, principal, payDate: p.payDate, accrualEnd: p.accrualEnd });
    }
    return out;
  }

  function dirtyFromInfo(info, rate, y, par, redemption, frequency) {
    const r = y / frequency;
    if (!Number.isFinite(r) || 1 + r <= 0) return NaN;
    const cfs = cashflows(info, rate, par, redemption, frequency);
    if (cfs.length === 1) {
      const denom = 1 + r * info.dscFrac;
      return denom > 0 ? cfs[0].cf / denom : NaN;
    }
    let pv = 0;
    for (const row of cfs) pv += row.cf / (1 + r) ** row.exp;
    return pv;
  }

  function dDirtyDy(info, rate, y, par, redemption, frequency) {
    const r = y / frequency;
    if (1 + r <= 0) return NaN;
    const cfs = cashflows(info, rate, par, redemption, frequency);
    if (cfs.length === 1) {
      const d = 1 + r * info.dscFrac;
      return (-cfs[0].cf * (info.dscFrac / frequency)) / (d * d);
    }
    let dp = 0;
    for (const row of cfs) dp -= (row.exp / frequency) * row.cf / (1 + r) ** (row.exp + 1);
    return dp;
  }

  // Accrued interest: supports maturity-based schedule OR issue/pcd + settlement (Excel ACCRINT / VSDC Act/365F).
  function accruedInterest(params) {
    const s = DayCount.makeSteps();
    const { par = 100, rate, settlement, maturity, issue, firstCoupon, pcd, ncd, frequency = 1, basis = 1, recordDate } = params || {};
    if (!Number.isFinite(par) || par <= 0) return { value: null, error: T("Mệnh giá phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(rate) || rate < 0) return { value: null, error: T("Lãi suất coupon phải lớn hơn hoặc bằng 0."), steps: s.steps, formula: s.formula };

    if (maturity != null) {
      const ci = CouponSchedule.coupInfo({ settlement, maturity, issue, firstCoupon, frequency, basis, recordDate });
      if (ci.error) return ci;
      const info = ci.value;
      const c = (par * rate) / frequency;
      const ai = info.exInterest ? -c * info.dscFrac : c * info.accruedFrac;
      s.steps.push(...ci.steps); s.formula.push(...ci.formula);
      if (info.exInterest) {
        s.step("Giao dịch vùng không hưởng lãi (ex-interest) ⇒ lãi dồn tích âm theo phần kỳ còn lại DSC/E.");
        s.raw(`AI = -${Num.fmt(c, 4)} × ${Num.fmt(info.dscFrac, 6)} = ${Num.fmt(ai, 6)}`);
      } else {
        s.step("Lãi dồn tích = (Mệnh giá × c / f) × (A / E).");
        s.raw(`AI = ${Num.fmt(c, 4)} × ${Num.fmt(info.accruedFrac, 6)} = ${Num.fmt(ai, 6)}`);
      }
      return { value: ai, rounded: roundHalfUp(ai), exInterest: info.exInterest, info, error: null, steps: s.steps, formula: s.formula };
    }

    const startJd = DayCount.toJd(pcd ?? issue), setJd = DayCount.toJd(settlement), endJd = ncd != null || firstCoupon != null ? DayCount.toJd(ncd ?? firstCoupon) : NaN;
    if (![1, 2, 4, 12].includes(frequency)) return { value: null, error: T("Tần suất trả lãi phải là 1, 2, 4 hoặc 12 lần/năm."), steps: s.steps, formula: s.formula };
    if (!(basis in DayCount.NAMES)) return { value: null, error: T("Quy ước đếm ngày không hợp lệ (chỉ nhận basis 0–4)."), steps: s.steps, formula: s.formula };
    if (!Number.isInteger(startJd) || !Number.isInteger(setJd) || setJd < startJd) {
      return { value: null, error: T("Ngày bắt đầu tính lãi và ngày thanh toán không hợp lệ."), steps: s.steps, formula: s.formula };
    }
    let e;
    if (basis === 0 || basis === 2 || basis === 4) e = 360 / frequency;
    else if (basis === 3) e = 365 / frequency;
    else if (Number.isInteger(endJd) && endJd > startJd) e = endJd - startJd;
    else return { value: null, error: T("Quy ước Act/Act cần ngày kết thúc kỳ coupon (NCD / ngày trả lãi đầu)."), steps: s.steps, formula: s.formula };

    const a = DayCount.dayDiff(startJd, setJd, basis);
    const ai = ((par * rate) / frequency) * (a / e);
    s.step("Tính lãi dồn tích ({name}) từ {a} đến {b}: A = {days}, E = {e}.", {
      name: DayCount.NAMES[basis], a: DayCount.toVn(startJd), b: DayCount.toVn(setJd), days: Num.fmt(a, 0), e: Num.fmt(e, 4),
    });
    s.raw(`AI = (${Num.fmt(par, 2)} × ${Num.pct(rate, 4)} / ${frequency}) × (${Num.fmt(a, 0)} / ${Num.fmt(e, 4)}) = ${Num.fmt(ai, 6)}`);
    return { value: ai, rounded: roundHalfUp(ai), days: a, couponDays: e, exInterest: false, error: null, steps: s.steps, formula: s.formula };
  }

  // Clean price, dirty price, accrued interest, and TPCP GG (floored to 1 VND per TT 107/2020).
  function priceFromYield(params) {
    const s = DayCount.makeSteps();
    const { settlement, maturity, rate, yieldRate, par = 100, redemption = par, frequency = 1, basis = 1, issue, firstCoupon, recordDate } = params || {};
    if (!Number.isFinite(par) || par <= 0 || !Number.isFinite(redemption) || redemption <= 0) {
      return { value: null, error: T("Mệnh giá và giá trị hoàn trả phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    }
    if (!Number.isFinite(rate) || rate < 0) return { value: null, error: T("Lãi suất coupon phải lớn hơn hoặc bằng 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(yieldRate) || yieldRate <= -frequency) {
      return { value: null, error: T("Lợi suất không hợp lệ (phải lớn hơn -f)."), steps: s.steps, formula: s.formula };
    }
    const aiRes = accruedInterest({ par, rate, settlement, maturity, issue, firstCoupon, frequency, basis, recordDate });
    if (aiRes.error) return aiRes;
    const info = aiRes.info, ai = aiRes.value;
    const dirty = dirtyFromInfo(info, rate, yieldRate, par, redemption, frequency);
    if (!Number.isFinite(dirty)) return { value: null, error: T("Không tính được giá trái phiếu với lợi suất đã nhập."), steps: s.steps, formula: s.formula };
    const clean = dirty - ai;
    const ggFloor = floorVnd(dirty);

    s.steps.push(...aiRes.steps); s.formula.push(...aiRes.formula);
    s.step("Chiết khấu {n} dòng tiền theo lợi suất y = {y} (f = {f}) để ra giá gộp lãi (Dirty Price).", { n: info.coupNum, y: Num.pct(yieldRate, 4), f: frequency });
    s.raw(`P_dirty = ${Num.fmt(dirty, 6)};  P_clean = ${Num.fmt(dirty, 6)} − ${Num.fmt(ai, 6)} = ${Num.fmt(clean, 6)}`);
    return {
      value: { clean, dirty, accrued: ai, accruedRounded: roundHalfUp(ai), ggFloor, exInterest: info.exInterest, info },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  // Solve YTM from clean or dirty price via Newton-Raphson with Fin.solve bisection fallback; never returns NaN.
  function yieldFromPrice(params) {
    const s = DayCount.makeSteps();
    const { settlement, maturity, rate, price, priceType = "clean", par = 100, redemption = par, frequency = 1, basis = 1, issue, firstCoupon, recordDate } = params || {};
    if (!Number.isFinite(price) || price <= 0) return { value: null, error: T("Giá trái phiếu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(par) || par <= 0 || !Number.isFinite(redemption) || redemption <= 0) {
      return { value: null, error: T("Mệnh giá và giá trị hoàn trả phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    }
    if (!Number.isFinite(rate) || rate < 0) return { value: null, error: T("Lãi suất coupon phải lớn hơn hoặc bằng 0."), steps: s.steps, formula: s.formula };
    const aiRes = accruedInterest({ par, rate, settlement, maturity, issue, firstCoupon, frequency, basis, recordDate });
    if (aiRes.error) return aiRes;
    const info = aiRes.info, ai = aiRes.value;
    const targetDirty = priceType === "dirty" ? price : price + ai;
    if (!Number.isFinite(targetDirty) || targetDirty <= 0) {
      return { value: null, error: T("Giá gộp lãi mục tiêu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    }

    s.steps.push(...aiRes.steps); s.formula.push(...aiRes.formula);
    let y = null;
    if (info.coupNum === 1) {
      const cfs = cashflows(info, rate, par, redemption, frequency);
      y = ((cfs[0].cf / targetDirty) - 1) * (frequency / info.dscFrac);
      s.step("Kỳ coupon cuối (N = 1): áp dụng công thức nghiệm đóng lãi đơn.");
    } else {
      const years = Math.max((info.coupNum - 1 + info.dscFrac) / frequency, 0.05);
      const cleanEst = targetDirty - ai;
      let guess = ((par * rate + (redemption - cleanEst) / years) / ((redemption + cleanEst) / 2));
      if (!Number.isFinite(guess) || guess <= -frequency * 0.9 || guess > 5) guess = Math.max(rate, 0.05);
      for (let i = 0; i < 60; i++) {
        const fx = dirtyFromInfo(info, rate, guess, par, redemption, frequency) - targetDirty;
        if (!Number.isFinite(fx)) { y = null; break; }
        if (Math.abs(fx) < 1e-11 * Math.max(1, targetDirty)) { y = guess; break; }
        const df = dDirtyDy(info, rate, guess, par, redemption, frequency);
        if (!Number.isFinite(df) || Math.abs(df) < 1e-15) { y = null; break; }
        const next = guess - fx / df;
        if (!Number.isFinite(next) || next <= -frequency * 0.99 || next > 50) { y = null; break; }
        guess = next;
      }
      if (y === null) {
        y = Fin.solve(x => dirtyFromInfo(info, rate, x, par, redemption, frequency) - targetDirty, -frequency * 0.95, 2);
      }
      s.step("Tìm nghiệm lợi suất YTM sao cho P_dirty(y) = {p} (Newton-Raphson / chia đôi).", { p: Num.fmt(targetDirty, 6) });
    }

    if (y === null || !Number.isFinite(y) || y <= -frequency) {
      return { value: null, error: T("Lợi suất không hội tụ — kiểm tra lại giá hoặc kỳ hạn."), steps: s.steps, formula: s.formula };
    }
    const checkP = dirtyFromInfo(info, rate, y, par, redemption, frequency);
    if (!Number.isFinite(checkP) || Math.abs(checkP - targetDirty) > 1e-5 * Math.max(1, targetDirty)) {
      return { value: null, error: T("Lợi suất không hội tụ — kiểm tra lại giá hoặc kỳ hạn."), steps: s.steps, formula: s.formula };
    }
    s.raw(`YTM = ${Num.pct(y, 6)}`);
    return { value: y, dirty: targetDirty, clean: targetDirty - ai, accrued: ai, info, error: null, steps: s.steps, formula: s.formula };
  }

  // VN bond trade settlement: gross value, exchange fee (QD 1541/QD-BTC), broker fee, and 0.1% sell PIT (ND 253/2026).
  function settlementAmount(params) {
    const s = DayCount.makeSteps();
    const { dirtyPerBond, quantity, side = "buy", bondType = "tpcp", brokerFeeRate = 0, includeExchangeInBroker = false } = params || {};
    if (!Number.isFinite(dirtyPerBond) || dirtyPerBond <= 0) return { value: null, error: T("Đơn giá thanh toán phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(quantity) || quantity <= 0) return { value: null, error: T("Khối lượng trái phiếu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!(bondType in EXCH_FEE)) return { value: null, error: T("Loại trái phiếu không hợp lệ (chỉ nhận tpcp, tpdn, tprl, tprl-otc)."), steps: s.steps, formula: s.formula };

    const gross = dirtyPerBond * quantity;
    const exRate = EXCH_FEE[bondType];
    const exchangeFee = roundHalfUp(gross * exRate);
    const brokerFee = roundHalfUp(gross * Math.max(0, brokerFeeRate));
    const totalFee = includeExchangeInBroker ? Math.max(brokerFee, exchangeFee) : exchangeFee + brokerFee;
    const tax = side === "sell" ? roundHalfUp(gross * PIT_SELL) : 0;
    const net = side === "sell" ? gross - totalFee - tax : gross + totalFee;

    s.step("Tổng giá trị giao dịch = {p} × {q} = {g} đ.", { p: Num.fmt(dirtyPerBond, 0), q: Num.fmt(quantity, 0), g: Num.fmt(gross, 0) });
    s.step("Phí Sở ({r}): {f} đ; thuế TNCN bán (0,1%): {t} đ.", { r: Num.pct(exRate, 4), f: Num.fmt(exchangeFee, 0), t: Num.fmt(tax, 0) });
    s.raw(`Net = ${Num.fmt(net, 0)} VND`);
    return {
      value: { gross, exchangeFee, brokerFee, totalFee, tax, net, exchangeFeeRate: exRate },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  // Solve after-tax YTM (coupon taxed at couponTaxRate, e.g. 5% for TPDN/TPRL, 0% for TPCP).
  function afterTaxYield(params) {
    const { rate = 0, couponTaxRate = 0.05 } = params || {};
    if (!Number.isFinite(couponTaxRate) || couponTaxRate < 0 || couponTaxRate >= 1) {
      return { value: null, error: T("Thuế suất lãi coupon phải nằm trong [0%; 100%)."), steps: [], formula: [] };
    }
    const netRate = rate * (1 - couponTaxRate);
    const base = yieldFromPrice({ ...params, rate: netRate });
    if (base.error) return base;
    return { ...base, netRate, couponTaxRate };
  }

  // Reverse solve: from target net settlement amount -> gross -> dirty/clean per bond -> YTM.
  function solveFromTargetNet(params) {
    const s = DayCount.makeSteps();
    const { targetNet, quantity, side = "buy", bondType = "tpcp", brokerFeeRate = 0, includeExchangeInBroker = false, ...bondParams } = params || {};
    if (!Number.isFinite(targetNet) || targetNet <= 0) return { value: null, error: T("Tổng tiền thanh toán mục tiêu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(quantity) || quantity <= 0) return { value: null, error: T("Khối lượng trái phiếu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!(bondType in EXCH_FEE)) return { value: null, error: T("Loại trái phiếu không hợp lệ (chỉ nhận tpcp, tpdn, tprl, tprl-otc)."), steps: s.steps, formula: s.formula };
    const exRate = EXCH_FEE[bondType];
    const effFeeRate = includeExchangeInBroker ? Math.max(Math.max(0, brokerFeeRate), exRate) : exRate + Math.max(0, brokerFeeRate);
    const effTaxRate = side === "sell" ? PIT_SELL : 0;
    const mult = side === "sell" ? (1 - effFeeRate - effTaxRate) : (1 + effFeeRate);
    if (mult <= 0) return { value: null, error: T("Tổng tỷ lệ phí và thuế không hợp lệ."), steps: s.steps, formula: s.formula };
    const grossEst = targetNet / mult;
    const dirtyPerBond = roundHalfUp(grossEst / quantity);
    if (dirtyPerBond <= 0) return { value: null, error: T("Đơn giá suy ngược phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    const aiRes = accruedInterest(bondParams);
    if (aiRes.error) return aiRes;
    const cleanPerBond = dirtyPerBond - aiRes.rounded;
    const st = settlementAmount({ dirtyPerBond, quantity, side, bondType, brokerFeeRate, includeExchangeInBroker });
    if (st.error) return st;
    const yr = cleanPerBond > 0 ? yieldFromPrice({ ...bondParams, price: dirtyPerBond, priceType: "dirty" }) : { value: null };
    s.step("Từ tổng tiền mục tiêu {t} đ (hệ số phí/thuế {m}) ⇒ GTGD gộp ≈ {g} đ ⇒ Giá gộp/TP = {d} đ.", {
      t: Num.fmt(targetNet, 0), m: Num.fmt(mult, 6), g: Num.fmt(grossEst, 0), d: Num.fmt(dirtyPerBond, 0),
    });
    s.steps.push(...aiRes.steps, ...st.steps);
    s.formula.push(...aiRes.formula, ...st.formula);
    return {
      value: { dirtyPerBond, cleanPerBond, accruedRounded: aiRes.rounded, exInterest: aiRes.exInterest, ytm: yr.value, settlement: st.value },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  // Amortizing bond cashflows: principalPcts = array of % principal repaid per remaining period (must sum to 100).
  function amortizingCashflows(info, rate, par, principalPcts, frequency) {
    const n = info.remaining.length;
    if (!Array.isArray(principalPcts) || principalPcts.length !== n) {
      return { value: null, error: T("Số kỳ trong lịch hoàn gốc ({a}) phải bằng số kỳ còn lại ({b}).", { a: Array.isArray(principalPcts) ? principalPcts.length : 0, b: n }) };
    }
    let sumPct = 0;
    for (const p of principalPcts) {
      if (!Number.isFinite(p) || p < 0) return { value: null, error: T("Tỷ lệ hoàn gốc từng kỳ phải là số không âm.") };
      sumPct += p;
    }
    if (Math.abs(sumPct - 100) > 1e-4) {
      return { value: null, error: T("Tổng tỷ lệ hoàn gốc các kỳ phải bằng 100% (hiện tại: {s}%).", { s: Num.fmt(sumPct, 2) }) };
    }
    let remPar = par, weightedYears = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const k = i + 1, p = info.remaining[i];
      const baseC = (remPar * rate) / frequency;
      const coupon = k === 1 ? (info.exInterest ? 0 : baseC * p.stubPeriods) : baseC;
      const principal = par * (principalPcts[i] / 100);
      const exp = i + info.dscFrac;
      weightedYears += (exp / frequency) * principal;
      rows.push({ k, exp, remParBefore: remPar, principalPct: principalPcts[i], coupon, principal, cf: coupon + principal, payDate: p.payDate, accrualEnd: p.accrualEnd });
      remPar = Math.max(0, remPar - principal);
    }
    return { value: { rows, wal: weightedYears / par }, error: null };
  }

  return { EXCH_FEE, PIT_SELL, roundHalfUp, floorVnd, cashflows, accruedInterest, priceFromYield, yieldFromPrice, afterTaxYield, solveFromTargetNet, amortizingCashflows, settlementAmount };
})();
