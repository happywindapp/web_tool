// Bond price by holding term engine: simple /365 (no reinvestment, D-Bond 2022) and optional compound /365 matching BondRisk.horizonReturn.
const BondHoldingTerm = (() => {
  const DAYS_PER_YEAR = 365;
  const HIGH_PRICE_RATIO = 1.25;

  function resolveSellDate({ buyJd, termMode = "days", termDays, termMonths, sellDate, adjustSell = true }) {
    if (!Number.isInteger(buyJd)) return { error: T("Ngày mua chưa đúng định dạng dd/mm/yyyy.") };
    let rawSellJd = NaN;
    if (termMode === "months") {
      if (typeof termMonths !== "number" || !Number.isFinite(termMonths) || !Number.isInteger(termMonths) || termMonths <= 0) {
        return { error: T("Số tháng nắm giữ phải là số nguyên lớn hơn 0.") };
      }
      rawSellJd = DayCount.addMonths(buyJd, termMonths, false);
    } else if (termMode === "date") {
      rawSellJd = DayCount.toJd(sellDate);
      if (!Number.isInteger(rawSellJd)) return { error: T("Ngày bán chưa đúng định dạng dd/mm/yyyy.") };
    } else {
      if (typeof termDays !== "number" || !Number.isFinite(termDays) || !Number.isInteger(termDays) || termDays <= 0) {
        return { error: T("Số ngày nắm giữ phải là số nguyên lớn hơn 0.") };
      }
      rawSellJd = buyJd + termDays;
    }
    if (rawSellJd <= buyJd) return { error: T("Ngày bán phải sau ngày mua.") };
    const adjustedJd = adjustSell ? (TradingDays.adjust(rawSellJd, "following") ?? rawSellJd) : rawSellJd;
    const rolled = adjustedJd !== rawSellJd;
    const days = adjustedJd - buyJd;
    return { rawSellJd, sellJd: adjustedJd, rolled, days, error: null };
  }

  // Coupon periods whose record date falls inside the holding period.
  // With recordDaysBefore > 0: holder at end of recordDate receives coupon (buyJd <= recordDate < sellJd).
  // Without recordDaysBefore: recordDate defaults to payDate, matching BondRisk.horizonReturn (buyJd < payDate <= sellJd).
  function collectCoupons({
    par, rate, frequency = 1, basis = 3, issue, firstCoupon, maturity,
    adjustRule = "following", adjusted = false, recordDaysBefore = 0,
    buyJd, sellJd, quantity, couponTaxRate = 0.05,
  }) {
    const sched = CouponSchedule.generate({
      settlement: issue != null ? undefined : buyJd,
      issue: issue != null ? issue : undefined,
      firstCoupon: firstCoupon != null ? firstCoupon : undefined,
      maturity,
      frequency,
      basis,
      adjustRule,
      adjusted,
      recordDaysBefore,
    });
    if (sched.error) return { coupons: [], error: sched.error };
    const basePerBond = (par * rate) / frequency;
    const hasRecordOffset = Number.isInteger(recordDaysBefore) && recordDaysBefore > 0;
    const coupons = [];
    for (const p of sched.value.periods) {
      const recJd = Number.isInteger(p.recordDate) ? p.recordDate : p.payDate;
      const entitled = hasRecordOffset
        ? (buyJd <= recJd && sellJd > recJd)
        : (p.payDate > buyJd && p.payDate <= sellJd);
      if (!entitled) continue;
      const stub = p.oddFirst ? p.stubPeriods : 1;
      const grossPerBond = basePerBond * stub;
      const gross = grossPerBond * quantity;
      const tax = gross * couponTaxRate;
      const net = gross - tax;
      coupons.push({
        index: p.index,
        recordDate: recJd,
        payDate: p.payDate,
        unadjustedEnd: p.unadjustedEnd,
        rolled: p.rolled,
        paidAfterSell: p.payDate > sellJd,
        grossPerBond,
        gross,
        tax,
        net,
      });
    }
    return { coupons, error: null };
  }

  function fvCouponsAt(coupons, y, sellJd) {
    let total = 0;
    for (const c of coupons) {
      const remYears = (sellJd - c.payDate) / DAYS_PER_YEAR;
      total += c.net * (1 + y) ** remYears;
    }
    return total;
  }

  function solveCompoundYield(cashIn, sellNet, coupons, d, sellJd, guess) {
    if (!Number.isFinite(cashIn) || cashIn <= 0 || d <= 0) return NaN;
    if (!coupons.length) {
      const ratio = sellNet / cashIn;
      return ratio > 0 ? ratio ** (DAYS_PER_YEAR / d) - 1 : NaN;
    }
    const g = y => ((sellNet + fvCouponsAt(coupons, y, sellJd)) / cashIn) ** (DAYS_PER_YEAR / d) - 1 - y;
    let y = Number.isFinite(guess) && guess > -0.95 ? guess : 0.08;
    for (let i = 0; i < 60; i++) {
      const next = ((sellNet + fvCouponsAt(coupons, y, sellJd)) / cashIn) ** (DAYS_PER_YEAR / d) - 1;
      if (!Number.isFinite(next) || next <= -0.99) break;
      if (Math.abs(next - y) <= 1e-13) return next;
      y = next;
    }
    let lo = -0.9, hi = 2;
    let flo = g(lo), fhi = g(hi);
    for (let i = 0; i < 10 && Number.isFinite(fhi) && fhi > 0; i++) { hi *= 2; fhi = g(hi); }
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return Number.isFinite(y) ? y : NaN;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      const fm = g(mid);
      if (Math.abs(fm) <= 1e-13 || hi - lo <= 1e-13) return mid;
      if (fm * flo > 0) { lo = mid; flo = fm; } else { hi = mid; fhi = fm; }
    }
    return (lo + hi) / 2;
  }

  function compute(params) {
    const s = DayCount.makeSteps();
    const {
      direction = "sell",
      par, rate, frequency = 1, basis = 3, issue, firstCoupon, maturity,
      adjustRule = "following", adjusted = false, recordDaysBefore = 0,
      buyDate, termMode = "days", termDays, termMonths, sellDate, adjustSell = true,
      quantity, buyPrice, sellPrice, targetYield,
      buyFeeRate = 0, sellFeeRate = 0, sellTaxRate = 0.001, couponTaxRate = 0.05,
      interestMode = "simple",
    } = params || {};

    if (!Number.isFinite(par) || par <= 0) return { value: null, error: T("Mệnh giá phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(rate) || rate < 0) return { value: null, error: T("Lãi suất coupon phải lớn hơn hoặc bằng 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(quantity) || quantity <= 0) return { value: null, error: T("Số lượng trái phiếu phải lớn hơn 0."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(targetYield) || targetYield <= -0.99) return { value: null, error: T("Lợi suất mong muốn phải lớn hơn -99%."), steps: s.steps, formula: s.formula };
    if (!Number.isFinite(buyFeeRate) || buyFeeRate < 0 || !Number.isFinite(sellFeeRate) || sellFeeRate < 0) {
      return { value: null, error: T("Phí mua và phí bán không được âm."), steps: s.steps, formula: s.formula };
    }
    if (!Number.isFinite(sellTaxRate) || sellTaxRate < 0 || sellTaxRate >= 1 || sellFeeRate + sellTaxRate >= 1) {
      return { value: null, error: T("Tổng phí bán và thuế bán phải nhỏ hơn 100%."), steps: s.steps, formula: s.formula };
    }
    if (!Number.isFinite(couponTaxRate) || couponTaxRate < 0 || couponTaxRate >= 1) {
      return { value: null, error: T("Thuế coupon phải từ 0% đến dưới 100%."), steps: s.steps, formula: s.formula };
    }

    const buyJd = DayCount.toJd(buyDate);
    if (!Number.isInteger(buyJd)) return { value: null, error: T("Ngày mua chưa đúng định dạng dd/mm/yyyy."), steps: s.steps, formula: s.formula };
    const matJd = DayCount.toJd(maturity);
    if (!Number.isInteger(matJd)) return { value: null, error: T("Ngày đáo hạn chưa đúng định dạng dd/mm/yyyy."), badField: "maturity", steps: s.steps, formula: s.formula };
    if (buyJd >= matJd) return { value: null, error: T("Ngày mua phải trước ngày đáo hạn."), steps: s.steps, formula: s.formula };

    const issJd = issue != null && issue !== "" ? DayCount.toJd(issue) : undefined;
    if (buyJd < issJd) {
      return { value: null, error: T("Ngày mua {b} trước ngày phát hành {i}.", { b: DayCount.toVn(buyJd), i: DayCount.toVn(issJd) }), badField: "buyDate", steps: s.steps, formula: s.formula };
    }

    const termField = termMode === "months" ? "termMonths" : termMode === "date" ? "sellDate" : "termDays";
    const sd = resolveSellDate({ buyJd, termMode, termDays, termMonths, sellDate, adjustSell });
    if (sd.error) return { value: null, error: sd.error, badField: termField, steps: s.steps, formula: s.formula };
    const { rawSellJd, sellJd, rolled, days } = sd;
    if (rawSellJd > matJd) {
      return { value: null, error: T("Ngày bán {s} sau ngày đáo hạn {m}. Hãy chọn kỳ hạn ngắn hơn.", { s: DayCount.toVn(rawSellJd), m: DayCount.toVn(matJd) }), badField: termField, steps: s.steps, formula: s.formula };
    }

    const warnings = [];
    if (rolled) {
      warnings.push(T("Ngày bán gốc {raw} rơi vào ngày nghỉ — đã dời sang phiên kế tiếp {adj} (d = {d} ngày).", {
        raw: DayCount.toVn(rawSellJd), adj: DayCount.toVn(sellJd), d: Num.fmt(days, 0),
      }));
    }
    if (sellJd > matJd) {
      warnings.push(T("Ngày bán {s} sau ngày đáo hạn {m} — chỉ nhận coupon đến hết đáo hạn.", {
        s: DayCount.toVn(sellJd), m: DayCount.toVn(matJd),
      }));
    }

    const fcJd = firstCoupon != null && firstCoupon !== "" ? DayCount.toJd(firstCoupon) : undefined;
    const col = collectCoupons({
      par, rate, frequency, basis,
      issue: Number.isInteger(issJd) ? issJd : undefined,
      firstCoupon: Number.isInteger(fcJd) ? fcJd : undefined,
      maturity: matJd, adjustRule, adjusted, recordDaysBefore,
      buyJd, sellJd, quantity, couponTaxRate,
    });
    if (col.error) return { value: null, error: col.error, steps: s.steps, formula: s.formula };
    const { coupons } = col;
    if (coupons.some(c => c.paidAfterSell)) {
      warnings.push(T("Có kỳ coupon đã chốt quyền trong kỳ nắm giữ nhưng ngày trả sau ngày bán — vẫn tính cho người nắm giữ."));
    }

    const isCompound = interestMode === "compound";
    const factor = isCompound
      ? (1 + targetYield) ** (days / DAYS_PER_YEAR)
      : 1 + targetYield * (days / DAYS_PER_YEAR);
    const couponGrossTotal = coupons.reduce((a, c) => a + c.gross, 0);
    const couponTaxTotal = coupons.reduce((a, c) => a + c.tax, 0);
    const couponNetTotal = coupons.reduce((a, c) => a + c.net, 0);
    const couponEffTotal = isCompound ? fvCouponsAt(coupons, targetYield, sellJd) : couponNetTotal;

    const netSellMult = 1 - sellFeeRate - sellTaxRate;
    const buyMult = 1 + buyFeeRate;
    let cashIn, neededSellNet, rawPrice, roundedPrice, actualSellNet, actualYield;

    if (direction === "buy") {
      if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
        return { value: null, error: T("Giá bán phải lớn hơn 0."), steps: s.steps, formula: s.formula };
      }
      actualSellNet = quantity * sellPrice * netSellMult;
      neededSellNet = actualSellNet;
      const totalEnd = actualSellNet + couponEffTotal;
      const cashInMax = totalEnd / factor;
      rawPrice = cashInMax / (quantity * buyMult);
      roundedPrice = BondPricing.floorVnd(rawPrice);
      cashIn = roundedPrice > 0 ? quantity * roundedPrice * buyMult : 0;
      actualYield = cashIn > 0
        ? (isCompound
          ? solveCompoundYield(cashIn, actualSellNet, coupons, days, sellJd, targetYield)
          : ((actualSellNet + couponNetTotal) / cashIn - 1) * (DAYS_PER_YEAR / days))
        : NaN;
      if (rawPrice <= 0) warnings.push(T("Giá mua cần thiết ≤ 0 — lợi suất mong muốn quá cao so với giá bán và coupon."));
    } else {
      if (!Number.isFinite(buyPrice) || buyPrice <= 0) {
        return { value: null, error: T("Giá mua phải lớn hơn 0."), steps: s.steps, formula: s.formula };
      }
      cashIn = quantity * buyPrice * buyMult;
      const targetTotal = cashIn * factor;
      neededSellNet = targetTotal - couponEffTotal;
      rawPrice = neededSellNet / (quantity * netSellMult);
      roundedPrice = BondPricing.floorVnd(rawPrice);
      actualSellNet = quantity * roundedPrice * netSellMult;
      actualYield = isCompound
        ? solveCompoundYield(cashIn, actualSellNet, coupons, days, sellJd, targetYield)
        : ((actualSellNet + couponNetTotal) / cashIn - 1) * (DAYS_PER_YEAR / days);
      if (rawPrice < 0) warnings.push(T("Tiền bán cần nhận âm — tổng coupon nhận trong kỳ đã vượt mức lợi suất mong muốn."));
      if (roundedPrice > par * HIGH_PRICE_RATIO) {
        warnings.push(T("Lợi suất mong muốn cao khiến giá bán lại ({p} đ) vượt xa mệnh giá ({par} đ).", {
          p: Num.fmt(roundedPrice, 0), par: Num.fmt(par, 0),
        }));
      }
    }

    const yieldDiffBps = Number.isFinite(actualYield) ? (actualYield - targetYield) * 10000 : NaN;
    const modeLabel = isCompound ? T("lãi kép /365 (tái ĐT coupon)") : T("lãi đơn /365 (không tái ĐT coupon)");

    s.step("Quy ước: {m} · d = {d} ngày thực tế từ {b} đến {s} (mẫu 365).", {
      m: modeLabel, d: Num.fmt(days, 0), b: DayCount.toVn(buyJd), s: DayCount.toVn(sellJd),
    });
    if (direction === "buy") {
      s.step("Tiền bán thực nhận = {q} × {p} × (1 − {f} − {t}) = {net} đ.", {
        q: Num.fmt(quantity, 0), p: Num.fmt(sellPrice, 0), f: Num.pct(sellFeeRate, 4), t: Num.pct(sellTaxRate, 4), net: Num.fmt(actualSellNet, 0),
      });
      s.step("Coupon ròng trong kỳ ({n} đợt, sau thuế {ct}): {c} đ.", {
        n: coupons.length, ct: Num.pct(couponTaxRate, 2), c: Num.fmt(couponNetTotal, 0),
      });
      s.raw(`P_buy = (${Num.fmt(actualSellNet, 0)} + ${Num.fmt(couponEffTotal, 0)}) / (${Num.fmt(factor, 6)} × ${Num.fmt(quantity, 0)} × ${Num.fmt(buyMult, 6)}) = ${Num.fmt(rawPrice, 3)} → floor ${Num.fmt(roundedPrice, 0)}`);
      s.step("Kiểm lại sau làm tròn: tiền vào {cin} đ ⇒ lợi suất thật {ay}/năm (mục tiêu {ty}/năm).", {
        cin: Num.fmt(cashIn, 0), ay: Number.isFinite(actualYield) ? Num.pct(actualYield, 4) : "—", ty: Num.pct(targetYield, 4),
      });
    } else {
      s.step("Tiền vào = {q} × {p} × (1 + {f}) = {cin} đ.", {
        q: Num.fmt(quantity, 0), p: Num.fmt(buyPrice, 0), f: Num.pct(buyFeeRate, 4), cin: Num.fmt(cashIn, 0),
      });
      s.step("Coupon ròng trong kỳ ({n} đợt, sau thuế {ct}): {c} đ.", {
        n: coupons.length, ct: Num.pct(couponTaxRate, 2), c: Num.fmt(couponNetTotal, 0),
      });
      s.raw(`Sell_need = ${Num.fmt(cashIn, 0)} × ${Num.fmt(factor, 6)} − ${Num.fmt(couponEffTotal, 0)} = ${Num.fmt(neededSellNet, 0)}`);
      s.raw(`P_sell = ${Num.fmt(neededSellNet, 0)} / (${Num.fmt(quantity, 0)} × (1 − ${Num.fmt(sellFeeRate, 4)} − ${Num.fmt(sellTaxRate, 4)})) = ${Num.fmt(rawPrice, 3)} → floor ${Num.fmt(roundedPrice, 0)}`);
      s.step("Kiểm lại sau làm tròn: thực nhận {net} đ ⇒ lợi suất thật {ay}/năm (mục tiêu {ty}/năm).", {
        net: Num.fmt(actualSellNet, 0), ay: Number.isFinite(actualYield) ? Num.pct(actualYield, 4) : "—", ty: Num.pct(targetYield, 4),
      });
    }

    return {
      value: {
        direction, interestMode, buyJd, rawSellJd, sellJd, rolled, days,
        quantity, buyPrice: direction === "buy" ? roundedPrice : buyPrice,
        sellPrice: direction === "buy" ? sellPrice : roundedPrice,
        rawPrice, roundedPrice, cashIn, neededSellNet, actualSellNet,
        couponGrossTotal, couponTaxTotal, couponNetTotal, couponEffTotal,
        coupons, targetYield, actualYield, yieldDiffBps, factor,
      },
      warnings, error: null, steps: s.steps, formula: s.formula,
    };
  }

  function parseTermGrid(text) {
    const src = String(text ?? "").trim();
    if (!src) return { rows: [], errors: [], notes: [] };
    const tbl = PasteTable.read(src, { min: 2, max: 2 });
    const rows = [], errors = [];
    for (const r of tbl.rows) {
      if (r.problem) { errors.push(r.problem); continue; }
      if (PasteTable.heading(r, 0, 1)) continue;
      if (r.cells.length < 2) { errors.push(T("Dòng {n}: nhập theo dạng số_ngày; lợi_suất% (vd: 180; 8,20).", { n: r.n })); continue; }
      const d = tbl.num(r, 0).value;
      const yPct = tbl.rate(r, 1).value;
      if (!Number.isInteger(d) || d <= 0) { errors.push(T("Dòng {n}: số ngày “{s}” phải là số nguyên dương.", { n: r.n, s: r.cells[0] })); continue; }
      if (!Number.isFinite(yPct) || yPct <= -99) { errors.push(T("Dòng {n}: lợi suất “{s}” không hợp lệ.", { n: r.n, s: r.cells[1] })); continue; }
      rows.push({ line: r.n, days: d, targetYield: yPct / 100 });
    }
    return { rows, errors, notes: tbl.notes() };
  }

  function computeScheduleGrid(baseParams, termRows) {
    const rows = [], errors = [];
    for (const tr of termRows || []) {
      const r = compute({ ...baseParams, termMode: "days", termDays: tr.days, targetYield: tr.targetYield });
      if (r.error) errors.push(T("Kỳ hạn {d} ngày: {e}", { d: tr.days, e: r.error }));
      else rows.push({ ...r.value, inputDays: tr.days, warnings: r.warnings });
    }
    return { rows, errors };
  }

  return { DAYS_PER_YEAR, resolveSellDate, collectCoupons, compute, parseTermGrid, computeScheduleGrid };
})();
