// Bond risk & floating/horizon calculators: Macaulay/Modified duration, convexity, DV01, floating-rate schedule, and horizon return.
const BondRisk = (() => {
  // Macaulay Duration, Modified Duration, Convexity (years²), and DV01/PVBP — matches Excel DURATION / MDURATION.
  function durationAndConvexity(params) {
    const s = DayCount.makeSteps();
    const { settlement, maturity, rate, yieldRate, par = 100, redemption = par, frequency = 1, basis = 1, issue, firstCoupon, recordDate } = params || {};
    const pr = BondPricing.priceFromYield({ settlement, maturity, rate, yieldRate, par, redemption, frequency, basis, issue, firstCoupon, recordDate });
    if (pr.error) return pr;

    const { dirty, clean, accrued, info } = pr.value;
    if (!Number.isFinite(dirty) || dirty <= 0) {
      return { value: null, error: T("Giá gộp lãi phải lớn hơn 0 để tính Duration."), steps: s.steps, formula: s.formula };
    }
    const r = yieldRate / frequency;
    const cfs = BondPricing.cashflows(info, rate, par, redemption, frequency);
    let weighted = 0, convSum = 0;
    const rows = [];
    for (const row of cfs) {
      const tYears = row.exp / frequency;
      const pv = cfs.length === 1 ? row.cf / (1 + r * info.dscFrac) : row.cf / (1 + r) ** row.exp;
      weighted += tYears * pv;
      convSum += tYears * (tYears + 1 / frequency) * pv;
      rows.push({ ...row, tYears, pv, weight: pv / dirty });
    }
    const macaulay = weighted / dirty;
    const modified = macaulay / (1 + r);
    const convexity = convSum / (dirty * (1 + r) ** 2);
    const dv01 = dirty * modified * 0.0001;
    const approxDeltaPct = dy => -modified * dy + 0.5 * convexity * dy * dy;

    s.step("Tính hiện giá từng dòng tiền PV(CF_k) tại y = {y} (f = {f}), tổng P_dirty = {p}.", {
      y: Num.pct(yieldRate, 4), f: frequency, p: Num.fmt(dirty, 6),
    });
    s.raw(`D_Mac = ${Num.fmt(macaulay, 6)};  D_Mod = ${Num.fmt(macaulay, 6)} / (1 + ${Num.fmt(r, 6)}) = ${Num.fmt(modified, 6)}`);
    s.raw(`Convexity = ${Num.fmt(convexity, 6)};  DV01 = ${Num.fmt(dv01, 6)}`);
    return {
      value: { dirty, clean, accrued, macaulay, modified, convexity, dv01, rows, approxDeltaPct },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  // Floating-rate bond schedule: c_k = refRate + spread (or periodRates[k-1] when fixed); future unknown periods use assumed refRate + spread.
  function floatingSchedule(params) {
    const s = DayCount.makeSteps();
    const {
      par = 100000000, issue, maturity, firstCoupon, frequency = 2, basis = 3,
      refRate, spread = 0, periodRates = [], adjustRule = "following", adjusted = false, recordDaysBefore = 0,
    } = params || {};
    if (!Number.isFinite(par) || par <= 0) return { value: null, error: T("Mệnh giá phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(refRate) || !Number.isFinite(spread)) return { value: null, error: T("Lãi suất tham chiếu và biên độ phải là số hợp lệ."), steps: s.steps, formula: s.formula };
    const sched = CouponSchedule.generate({ issue, maturity, firstCoupon, frequency, basis, adjustRule, adjusted, recordDaysBefore });
    if (sched.error) return sched;

    const assumedRate = refRate + spread;
    if (assumedRate < 0) return { value: null, error: T("Lãi suất thả nổi giả định không được âm."), steps: s.steps, formula: s.formula };

    const rows = [];
    let totalInterest = 0, totalInterestRounded = 0;
    const { periods } = sched.value;
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      const known = periodRates[i];
      const hasKnown = typeof known === "number" && Number.isFinite(known) && known >= 0;
      const rate = hasKnown ? known : assumedRate;
      const frac = basis === 1 ? p.stubPeriods / frequency : p.days / (basis === 3 ? 365 : 360);
      const coupon = par * rate * frac;
      const couponRounded = BondPricing.roundHalfUp(coupon);
      const principal = i === periods.length - 1 ? par : 0;
      totalInterest += coupon;
      totalInterestRounded += couponRounded;
      rows.push({
        index: p.index,
        accrualStart: p.accrualStart,
        accrualEnd: p.accrualEnd,
        unadjustedEnd: p.unadjustedEnd,
        payDate: p.payDate,
        rolled: p.rolled,
        recordDate: p.recordDate,
        days: p.days,
        rate,
        assumed: !hasKnown,
        coupon,
        couponRounded,
        principal,
        totalCashflow: couponRounded + principal,
      });
    }

    s.steps.push(...sched.steps); s.formula.push(...sched.formula);
    s.step("Lãi suất kỳ thả nổi mặc định = tham chiếu {r} + biên độ {sp} = {c} (quy ước {b}).", {
      r: Num.pct(refRate, 4), sp: Num.pct(spread, 4), c: Num.pct(assumedRate, 4), b: DayCount.NAMES[basis],
    });
    if (rows.length) {
      s.raw(`Period 1: ${DayCount.toIso(rows[0].accrualStart)} -> ${DayCount.toIso(rows[0].accrualEnd)} (pay ${DayCount.toIso(rows[0].payDate)}, ${rows[0].days}d) = ${Num.fmt(rows[0].couponRounded, 0)}`);
    }
    return {
      value: { rows, firstPeriod: rows[0] || null, totalInterest, totalInterestRounded, totalCashflow: totalInterestRounded + par },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  // Horizon return (annualized) with coupon reinvestment at reinvestRate over exact day-count span.
  function horizonReturn(params) {
    const s = DayCount.makeSteps();
    const { buyDirty, sellDirty, buyDate, sellDate, coupons = [], reinvestRate = 0, basis = 3 } = params || {};
    if (!Number.isFinite(buyDirty) || buyDirty <= 0 || !Number.isFinite(sellDirty) || sellDirty < 0) {
      return { value: null, error: T("Giá mua gộp lãi phải lớn hơn 0 và giá bán không được âm."), steps: s.steps, formula: s.formula };
    }
    if (!Number.isFinite(reinvestRate) || reinvestRate <= -1) {
      return { value: null, error: T("Lãi suất tái đầu tư phải lớn hơn -100%."), steps: s.steps, formula: s.formula };
    }
    const dtRes = DayCount.yearFrac(buyDate, sellDate, basis);
    if (dtRes.error || dtRes.value <= 0) {
      return { value: null, error: T("Ngày bán phải lớn hơn ngày mua."), steps: s.steps, formula: s.formula };
    }
    const buyJd = DayCount.toJd(buyDate), sellJd = DayCount.toJd(sellDate);
    let fvCoupons = 0;
    for (const c of coupons) {
      const cJd = DayCount.toJd(c.date);
      if (!Number.isInteger(cJd) || !Number.isFinite(c.amount)) return { value: null, error: T("Dòng tiền coupon trong kỳ nắm giữ không hợp lệ."), steps: s.steps, formula: s.formula };
      if (cJd <= buyJd || cJd > sellJd) continue;
      const rem = DayCount.yearFrac(cJd, sellJd, basis).value;
      fvCoupons += c.amount * (1 + reinvestRate) ** rem;
    }
    const fvTotal = sellDirty + fvCoupons;
    const totalReturn = fvTotal / buyDirty - 1;
    const annualizedReturn = (fvTotal / buyDirty) ** (1 / dtRes.value) - 1;

    s.step("Tổng giá trị cuối kỳ nắm giữ = giá bán gộp {p} + coupon tái đầu tư {c} = {fv}.", {
      p: Num.fmt(sellDirty, 2), c: Num.fmt(fvCoupons, 2), fv: Num.fmt(fvTotal, 2),
    });
    s.raw(`R_ann = (${Num.fmt(fvTotal, 2)} / ${Num.fmt(buyDirty, 2)})^(1 / ${Num.fmt(dtRes.value, 6)}) − 1 = ${Num.pct(annualizedReturn, 4)}`);
    return {
      value: { fvCoupons, fvTotal, totalReturn, annualizedReturn, holdingYears: dtRes.value },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  return { durationAndConvexity, floatingSchedule, horizonReturn };
})();
