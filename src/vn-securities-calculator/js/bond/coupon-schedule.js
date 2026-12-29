// Coupon schedule generator (backward from maturity, odd first coupon ICMA, holiday adjustment via TradingDays, record/ex-interest).
const CouponSchedule = (() => {
  const FREQS = new Set([1, 2, 4, 12]);

  // Quasi-coupon periods before firstCoupon (ICMA Act/Act) for short or long odd first coupon.
  function oddFirstStub(issueJd, firstJd, frequency, basis, backFrom) {
    const qDates = [firstJd];
    for (let i = 1; i <= 40 && qDates[0] > issueJd; i++) qDates.unshift(backFrom(i));
    const periods = [];
    for (let i = 0; i < qDates.length - 1; i++) {
      const qs = qDates[i], qe = qDates[i + 1];
      const e = DayCount.couponDays(qs, qe, frequency, basis).value;
      const effStart = Math.max(qs, issueJd);
      const a = DayCount.dayDiff(effStart, qe, basis);
      periods.push({ start: qs, end: qe, effStart, days: a, denom: e, frac: a / e });
    }
    const stubPeriods = periods.reduce((acc, p) => acc + p.frac, 0);
    return { periods, stubPeriods, isLong: periods.length > 1, isShort: periods.length === 1 && issueJd > qDates[0] };
  }

  // Generate full coupon schedule from issue (optional) or settlement to maturity.
  function generate(params) {
    const s = DayCount.makeSteps();
    const { settlement, maturity, issue, firstCoupon, frequency = 1, basis = 1, adjustRule = "following", adjusted = false, recordDaysBefore = 0, recordDate } = params || {};
    const matJd = DayCount.toJd(maturity);
    const setJd = settlement != null ? DayCount.toJd(settlement) : NaN;
    const issJd = issue != null ? DayCount.toJd(issue) : NaN;
    const fcJd = firstCoupon != null ? DayCount.toJd(firstCoupon) : NaN;

    if (!Number.isInteger(matJd)) return { value: null, error: T("Ngày đáo hạn không hợp lệ."), steps: s.steps, formula: s.formula };
    if (!FREQS.has(frequency)) return { value: null, error: T("Tần suất trả lãi phải là 1, 2, 4 hoặc 12 lần/năm."), steps: s.steps, formula: s.formula };
    if (!(basis in DayCount.NAMES)) return { value: null, error: T("Quy ước đếm ngày không hợp lệ (chỉ nhận basis 0–4)."), steps: s.steps, formula: s.formula };
    if (settlement != null && (!Number.isInteger(setJd) || setJd >= matJd)) {
      return { value: null, error: T("Ngày thanh toán phải nhỏ hơn ngày đáo hạn."), steps: s.steps, formula: s.formula };
    }
    if (issue != null && (!Number.isInteger(issJd) || issJd >= matJd)) {
      return { value: null, error: T("Ngày phát hành phải nhỏ hơn ngày đáo hạn."), steps: s.steps, formula: s.formula };
    }
    if (firstCoupon != null && (!Number.isInteger(fcJd) || fcJd > matJd || (Number.isInteger(issJd) && fcJd <= issJd))) {
      return { value: null, error: T("Ngày trả lãi đầu tiên phải nằm giữa ngày phát hành và ngày đáo hạn."), steps: s.steps, formula: s.formula };
    }

    const stepM = 12 / frequency;
    const eom = DayCount.isEndOfMonth(matJd);
    const anchorMin = Number.isInteger(issJd) ? issJd : setJd;
    if (!Number.isInteger(anchorMin)) return { value: null, error: T("Cần cung cấp ngày phát hành hoặc ngày thanh toán."), steps: s.steps, formula: s.formula };

    // Roll coupon dates backward from maturity.
    const regular = [matJd];
    let k = 1;
    while (k < 1200) {
      const prev = DayCount.addMonths(matJd, -k * stepM, eom);
      if (Number.isInteger(fcJd) && prev < fcJd) break;
      regular.unshift(prev);
      if (!Number.isInteger(fcJd) && prev <= anchorMin) break;
      k++;
    }

    const dates = [];
    let oddFirst = null;
    if (Number.isInteger(issJd)) {
      const firstPay = Number.isInteger(fcJd) ? fcJd : regular.find(d => d > issJd);
      const tail = regular.filter(d => d >= firstPay);
      if (!tail.length || tail[0] !== firstPay) tail.unshift(firstPay);
      // Month-end rolling follows the maturity (like Excel): 30/06 on a 30/12 bond steps back to 30/12, not 31/12.
      const at = regular.indexOf(firstPay), anchor = at >= 0 ? matJd : firstPay, skip = at >= 0 ? regular.length - 1 - at : 0;
      const backFrom = i => DayCount.addMonths(anchor, -(skip + i) * stepM, eom && DayCount.isEndOfMonth(anchor));
      if (issJd !== backFrom(1)) oddFirst = oddFirstStub(issJd, firstPay, frequency, basis, backFrom);
      dates.push(issJd, ...tail);
    } else {
      dates.push(...regular);
    }

    const periods = [];
    for (let i = 0; i < dates.length - 1; i++) {
      const rawStart = dates[i], rawEnd = dates[i + 1];
      const payJd = TradingDays.adjust(rawEnd, adjustRule) ?? rawEnd;
      const effStart = adjusted && i > 0 ? periods[i - 1].accrualEnd : rawStart;
      const effEnd = adjusted ? payJd : rawEnd;
      const recJd = recordDate != null && i === 0 ? DayCount.toJd(recordDate)
        : recordDaysBefore > 0 ? TradingDays.addTradingDays(payJd, -recordDaysBefore) : null;
      const isOdd = i === 0 && oddFirst !== null;
      const periodE = isOdd ? null : DayCount.couponDays(effStart, effEnd, frequency, basis).value;
      const days = DayCount.dayDiff(effStart, effEnd, basis);
      periods.push({
        index: i + 1,
        accrualStart: effStart,
        accrualEnd: effEnd,
        unadjustedEnd: rawEnd,
        payDate: payJd,
        rolled: payJd !== rawEnd,
        recordDate: recJd,
        days,
        couponDays: periodE,
        stubPeriods: isOdd ? oddFirst.stubPeriods : 1,
        oddFirst: isOdd ? oddFirst : null,
      });
    }

    s.step("Sinh lịch coupon lùi từ đáo hạn {m} (f = {f}, quy ước ngày nghỉ: {r}, {adj}): {n} kỳ.", {
      m: DayCount.toVn(matJd), f: frequency, r: adjustRule, adj: adjusted ? "Adjusted" : "Unadjusted", n: periods.length,
    });
    return { value: { periods, oddFirst, eom, frequency, basis }, error: null, steps: s.steps, formula: s.formula };
  }

  // Excel COUPPCD / COUPNCD / COUPDAYS / COUPDAYBS / COUPDAYSNC / COUPNUM + ex-interest check.
  function coupInfo(params) {
    const s = DayCount.makeSteps();
    const { settlement, maturity, frequency = 1, basis = 1, issue, firstCoupon, recordDate, recordDaysBefore = 0, adjustRule = "following", adjusted = false } = params || {};
    const setJd = DayCount.toJd(settlement), matJd = DayCount.toJd(maturity);
    if (!Number.isInteger(setJd) || !Number.isInteger(matJd) || setJd >= matJd) {
      return { value: null, error: T("Ngày thanh toán phải nhỏ hơn ngày đáo hạn."), steps: s.steps, formula: s.formula };
    }
    const sched = generate({ settlement: setJd, maturity: matJd, issue, firstCoupon, frequency, basis, adjustRule, adjusted, recordDaysBefore });
    if (sched.error) return sched;

    const { periods } = sched.value;
    const idx = periods.findIndex(p => setJd >= p.accrualStart && setJd < p.accrualEnd);
    if (idx < 0) return { value: null, error: T("Ngày thanh toán nằm ngoài khoảng phát hành – đáo hạn."), steps: s.steps, formula: s.formula };

    const cur = periods[idx];
    const remaining = periods.slice(idx);
    const pcd = cur.accrualStart, ncd = cur.accrualEnd;
    let e, a, dsc, accruedFrac, dscFrac;
    if (cur.oddFirst) {
      // ICMA quasi-coupon fractions for settlement inside an odd first coupon period.
      const qs = cur.oddFirst.periods;
      accruedFrac = 0; dscFrac = 0;
      for (const q of qs) {
        if (setJd >= q.end) accruedFrac += q.frac;
        else if (setJd >= q.effStart) {
          accruedFrac += DayCount.dayDiff(q.effStart, setJd, basis) / q.denom;
          dscFrac += DayCount.dayDiff(setJd, q.end, basis) / q.denom;
        } else dscFrac += 1;
      }
      e = qs[qs.length - 1].denom;
      a = DayCount.dayDiff(pcd, setJd, basis);
      dsc = DayCount.dayDiff(setJd, ncd, basis);
    } else {
      e = DayCount.couponDays(pcd, ncd, frequency, basis).value;
      a = DayCount.dayDiff(pcd, setJd, basis);
      dsc = basis === 0 || basis === 4 ? e - a : DayCount.dayDiff(setJd, ncd, basis);
      accruedFrac = a / e;
      dscFrac = dsc / e;
    }

    const recJd = recordDate != null ? DayCount.toJd(recordDate) : cur.recordDate;
    const exInterest = Number.isInteger(recJd) && setJd > recJd && setJd < ncd;

    s.step("Kỳ coupon hiện tại: PCD = {pcd}, NCD = {ncd}, còn N = {n} kỳ.", {
      pcd: DayCount.toVn(pcd), ncd: DayCount.toVn(ncd), n: remaining.length,
    });
    s.raw(`A = ${Num.fmt(a, 0)}, E = ${Num.fmt(e, 4)}, DSC = ${Num.fmt(dsc, 4)}, N = ${remaining.length}`);
    if (exInterest) s.step("Cảnh báo: ngày thanh toán sau ngày ĐKCC ({r}) — vùng không hưởng lãi (ex-interest).", { r: DayCount.toVn(recJd) });

    return {
      value: {
        pcd, ncd, coupDays: e, coupDayBs: a, coupDaysNc: dsc, coupNum: remaining.length,
        accruedFrac, dscFrac, exInterest, recordDate: recJd,
        currentPeriod: cur, remaining, allPeriods: periods, oddFirst: cur.oddFirst,
      },
      error: null, steps: s.steps, formula: s.formula,
    };
  }

  return { generate, coupInfo, oddFirstStub };
})();
