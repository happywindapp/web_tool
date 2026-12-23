// Fund performance (TWR & MWR/XIRR matching Excel XIRR) and Bond Repo (forward V2 & implied repo rate) engine.
const FundPerfRepo = (() => {
  const { toJd, toVn, toIso, yearFrac, makeSteps } = DayCount;
  const { roundVnd, parseNumberToken } = FundNav;
  const fail = (badField, msg) => ({ value: null, error: msg, badField, steps: [], formula: [], warnings: [] });

  // Parses sub-period return percentages separated by comma, semicolon, newline, or space.
  function parseReturnSeries(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { values: [], error: T("Chưa nhập chuỗi lợi suất các tiểu kỳ."), badField: "subReturnsText" };
    const tokens = raw.split(/[\r\n;]+/).flatMap(seg => {
      const t = seg.trim();
      if (!t) return [];
      const commaParts = t.split(",");
      if (commaParts.length > 1) {
        const singleVn = commaParts.length === 2 && /^[+-]?\d{1,3}(?:\.\d{3})*$/.test(commaParts[0].trim()) && /^\d+%?$/.test(commaParts[1].trim());
        if (!singleVn) return commaParts;
      }
      return [t];
    }).flatMap(t => t.trim().split(/\s+/)).filter(Boolean);
    const values = [];
    for (let i = 0; i < tokens.length; i++) {
      const v = parseNumberToken(tokens[i]);
      if (!Number.isFinite(v)) {
        return { values: [], error: T("Không đọc được lợi suất tại mục thứ {n}: \"{tok}\".", { n: i + 1, tok: tokens[i] }), badField: "subReturnsText" };
      }
      if (v <= -100) {
        return { values: [], error: T("Lợi suất tiểu kỳ thứ {n} phải lớn hơn −100%.", { n: i + 1 }), badField: "subReturnsText" };
      }
      values.push(v / 100);
    }
    if (!values.length) return { values: [], error: T("Chưa nhập chuỗi lợi suất các tiểu kỳ."), badField: "subReturnsText" };
    return { values, error: null, badField: null };
  }

  // Parses dated cash flows for XIRR: "date, amount" (negative = outflow/deposit, positive = inflow/ending value).
  function parseCashflowsText(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { items: [], error: T("Chưa nhập danh sách dòng tiền theo ngày."), badField: "cashflowsText" };
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (i === 0 && /ngày|date/i.test(line) && !/\d/.test(line)) continue;
      const parts = line.includes("\t") ? line.split("\t") : line.includes(";") ? line.split(";") : line.split(",");
      if (parts.length < 2) {
        return { items: [], error: T("Dòng {n}: cần đủ 2 cột Ngày (dd/mm/yyyy) và Dòng tiền.", { n: i + 1 }), badField: "cashflowsText" };
      }
      const jd = toJd(parts[0].trim());
      if (!Number.isInteger(jd)) {
        return { items: [], error: T("Dòng {n}: ngày \"{d}\" không hợp lệ (dd/mm/yyyy hoặc YYYY-MM-DD).", { n: i + 1, d: parts[0].trim() }), badField: "cashflowsText" };
      }
      const amount = parseNumberToken(parts[1]);
      if (!Number.isFinite(amount)) {
        return { items: [], error: T("Dòng {n}: dòng tiền không phải số hợp lệ.", { n: i + 1 }), badField: "cashflowsText" };
      }
      items.push({ idx: items.length + 1, jd, date: toVn(jd), amount, note: parts[2] ? parts[2].trim() : "" });
    }
    if (items.length < 2) return { items: [], error: T("XIRR cần tối thiểu 2 dòng tiền theo ngày."), badField: "cashflowsText" };
    return { items, error: null, badField: null };
  }

  // Parses NAV valuation series for TWR: "date, valueBeforeCF[, cashflow]".
  function parseNavSeriesText(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { items: [], error: T("Chưa nhập chuỗi định giá NAV theo ngày."), badField: "navSeriesText" };
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (i === 0 && /ngày|date/i.test(line) && !/\d/.test(line)) continue;
      const parts = line.includes("\t") ? line.split("\t") : line.includes(";") ? line.split(";") : line.split(",");
      if (parts.length < 2) {
        return { items: [], error: T("Dòng {n}: cần tối thiểu 2 cột Ngày và Giá trị NAV.", { n: i + 1 }), badField: "navSeriesText" };
      }
      const jd = toJd(parts[0].trim());
      if (!Number.isInteger(jd)) {
        return { items: [], error: T("Dòng {n}: ngày \"{d}\" không hợp lệ (dd/mm/yyyy).", { n: i + 1, d: parts[0].trim() }), badField: "navSeriesText" };
      }
      const navVal = parseNumberToken(parts[1]);
      if (!Number.isFinite(navVal) || navVal <= 0) {
        return { items: [], error: T("Dòng {n}: giá trị NAV phải > 0.", { n: i + 1 }), badField: "navSeriesText" };
      }
      const cf = parts.length >= 3 && parts[2].trim() !== "" ? parseNumberToken(parts[2]) : 0;
      if (!Number.isFinite(cf)) return { items: [], error: T("Dòng {n}: dòng tiền nạp/rút không hợp lệ.", { n: i + 1 }), badField: "navSeriesText" };
      items.push({ idx: items.length + 1, jd, date: toVn(jd), navVal, cf });
    }
    if (items.length < 2) return { items: [], error: T("Cần tối thiểu 2 mốc ngày định giá để tính TWR."), badField: "navSeriesText" };
    items.sort((a, b) => a.jd - b.jd);
    return { items, error: null, badField: null };
  }

  // Excel-exact XIRR solver: sum(CF_i / (1 + r)^((d_i - d_0)/365)) = 0 using Newton-Raphson + Fin.solve fallback.
  function solveXirrRate(items) {
    const sorted = [...items].sort((a, b) => a.jd - b.jd);
    const d0 = sorted[0].jd;
    const yrs = sorted.map(x => (x.jd - d0) / 365);
    const xnpv = r => sorted.reduce((acc, x, i) => acc + x.amount / Math.pow(1 + r, yrs[i]), 0);
    const dxnpv = r => sorted.reduce((acc, x, i) => acc - (yrs[i] * x.amount) / Math.pow(1 + r, yrs[i] + 1), 0);

    for (const guess of [0.1, 0.0, 0.3, -0.3, 0.8]) {
      let r = guess;
      for (let iter = 0; iter < 100; iter++) {
        if (r <= -0.999999 || !Number.isFinite(r)) break;
        const f = xnpv(r), df = dxnpv(r);
        if (!Number.isFinite(f)) break;
        if (Math.abs(f) < 1e-11) return { r, sorted, d0, yrs };
        if (!Number.isFinite(df) || Math.abs(df) < 1e-14) break;
        const next = r - f / df;
        if (!Number.isFinite(next) || next <= -0.999999) break;
        if (Math.abs(next - r) < 1e-12 && Math.abs(xnpv(next)) < 1e-7) return { r: next, sorted, d0, yrs };
        r = next;
      }
    }
    const bracket = Fin.solve(xnpv, -0.9999, 2);
    if (bracket != null && Number.isFinite(bracket) && Math.abs(xnpv(bracket)) < 1e-5) {
      return { r: bracket, sorted, d0, yrs };
    }
    return { r: null, sorted, d0, yrs };
  }

  function calcXirr(p) {
    const s = makeSteps(), warnings = [];
    const parsed = parseCashflowsText(p.cashflowsText);
    if (parsed.error) return fail(parsed.badField, parsed.error);
    const hasNeg = parsed.items.some(x => x.amount < 0);
    const hasPos = parsed.items.some(x => x.amount > 0);
    if (!hasNeg || !hasPos) {
      return fail("cashflowsText", T("XIRR yêu cầu ít nhất 1 dòng tiền âm (nạp/chi) và 1 dòng tiền dương (rút/giá trị cuối)."));
    }
    const minJd = Math.min(...parsed.items.map(x => x.jd));
    const maxJd = Math.max(...parsed.items.map(x => x.jd));
    if (maxJd - minJd <= 0) return fail("cashflowsText", T("Các dòng tiền phải trải trên ít nhất 2 ngày khác nhau."));
    const solved = solveXirrRate(parsed.items);
    if (solved.r == null) {
      return fail("cashflowsText", T("Không tìm được nghiệm XIRR hội tụ cho chuỗi dòng tiền này."));
    }
    const { r, sorted, d0, yrs } = solved;
    const totalDays = sorted[sorted.length - 1].jd - d0;

    const totalOutflow = sorted.filter(x => x.amount < 0).reduce((a, x) => a + Math.abs(x.amount), 0);
    const totalInflow = sorted.filter(x => x.amount > 0).reduce((a, x) => a + x.amount, 0);
    const netProfit = totalInflow - totalOutflow;
    const simpleReturn = totalOutflow > 0 ? netProfit / totalOutflow : 0;

    const rows = sorted.map((x, i) => ({
      idx: i + 1, date: x.date, daysFromStart: x.jd - d0, years: yrs[i],
      amount: x.amount, pv: x.amount / Math.pow(1 + r, yrs[i]), note: x.note,
    }));
    const residual = rows.reduce((a, x) => a + x.pv, 0);

    s.step("Giải phương trình XIRR (khớp chuẩn Excel XIRR, cơ sở 365 ngày) trên {n} dòng tiền ({a} → {b}, {d} ngày):", {
      n: rows.length, a: toVn(d0), b: toVn(sorted[sorted.length - 1].jd), d: Num.fmt(totalDays, 0),
    });
    s.raw(`Σ [CF_i / (1 + XIRR)^((d_i − d_0) / 365)] = 0`);
    s.raw(`XIRR = ${Num.pct(r, 6)}  (ΣPV = ${Num.fmt(residual, 6)})`);
    s.step("Tổng tiền nạp: {o} · Tổng tiền thu/cuối kỳ: {i} · Lãi/lỗ ròng: {p}.", {
      o: Num.fmt(totalOutflow, 2), i: Num.fmt(totalInflow, 2), p: Num.fmt(netProfit, 2),
    });

    return {
      value: { xirr: r, totalDays, totalOutflow, totalInflow, netProfit, simpleReturn, residual, rows },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  function calcTwrReturns(p) {
    const s = makeSteps(), warnings = [];
    const parsed = parseReturnSeries(p.subReturnsText);
    if (parsed.error) return fail(parsed.badField, parsed.error);
    let growth = 1;
    const rows = parsed.values.map((r, i) => {
      growth *= 1 + r;
      return { idx: i + 1, subReturn: r, cumFactor: growth, cumReturn: growth - 1 };
    });
    const twr = growth - 1;
    let annualized = null, totalDays = null;
    if (p.totalDays !== "" && p.totalDays != null) {
      if (!Number.isFinite(p.totalDays) || p.totalDays <= 0) return fail("totalDays", T("Tổng số ngày đầu tư phải > 0."));
      totalDays = p.totalDays;
      annualized = Math.pow(growth, 365 / totalDays) - 1;
    }

    s.step("Ghép lãi kép lợi suất {n} tiểu kỳ theo chuẩn TWR (GIPS / CFA):", { n: rows.length });
    s.raw(`TWR = ${parsed.values.map(r => `(1 ${r >= 0 ? "+" : "−"} ${Num.fmt(Math.abs(r), 4)})`).join(" × ")} − 1 = ${Num.pct(twr, 4)}`);
    if (annualized != null) {
      s.step("Quy năm hoá TWR trên {d} ngày lịch (cơ sở 365 ngày):", { d: Num.fmt(totalDays, 0) });
      s.raw(`TWR_ann = (1 + ${Num.fmt(twr, 6)})^(365 / ${Num.fmt(totalDays, 0)}) − 1 = ${Num.pct(annualized, 4)}`);
    }

    return {
      value: { twr, growth, annualized, totalDays, rows },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  function calcTwrNavSeries(p) {
    const s = makeSteps(), warnings = [];
    const parsed = parseNavSeriesText(p.navSeriesText);
    if (parsed.error) return fail(parsed.badField, parsed.error);
    const items = parsed.items;
    let growth = 1;
    const rows = [];
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1], cur = items[i];
      const startBase = prev.navVal + prev.cf;
      if (startBase <= 0) {
        return fail("navSeriesText", T("Kỳ {k} ({d}): giá trị đầu kỳ sau nạp/rút phải > 0.", { k: i, d: prev.date }));
      }
      const subR = cur.navVal / startBase - 1;
      growth *= 1 + subR;
      rows.push({
        idx: i, fromDate: prev.date, toDate: cur.date, days: cur.jd - prev.jd,
        startBase, endVal: cur.navVal, cfAtStart: prev.cf, subReturn: subR, cumReturn: growth - 1,
      });
    }
    const twr = growth - 1;
    const totalDays = items[items.length - 1].jd - items[0].jd;
    const annualized = totalDays > 0 ? Math.pow(growth, 365 / totalDays) - 1 : null;

    s.step("Tính TWR từ {n} mốc định giá NAV ({a} → {b}, {d} ngày):", {
      n: items.length, a: items[0].date, b: items[items.length - 1].date, d: Num.fmt(totalDays, 0),
    });
    s.raw(`TWR = ∏(V_end / (V_start + CF_start)) − 1 = ${Num.pct(twr, 4)}`);
    if (annualized != null) {
      s.raw(`TWR_ann = (${Num.fmt(growth, 6)})^(365 / ${Num.fmt(totalDays, 0)}) − 1 = ${Num.pct(annualized, 4)}`);
    }

    return {
      value: { twr, growth, totalDays, annualized, rows },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  // Calc 5: Bond Repo (forward V2 from repo rate OR implied repo rate from V1 & V2) per TT 30/2019 & TT 107/2020.
  function repoCalc(p) {
    const s = makeSteps(), warnings = [];
    const solveMode = p.solveMode === "implied" ? "implied" : "forward";
    const v1Mode = p.v1Mode === "direct" ? "direct" : "bond";
    const termMode = p.termMode === "dates" ? "dates" : "days";
    const basis = [1, 2, 3].includes(Number(p.dayBasis)) ? Number(p.dayBasis) : 3;

    let v1 = null, grossBondValue = null, haircutAmount = null, unitPrice1 = null;
    if (v1Mode === "bond") {
      if (!Number.isFinite(p.dirtyPrice) || p.dirtyPrice <= 0) return fail("dirtyPrice", T("Giá gộp trái phiếu (GG) phải > 0."));
      if (!Number.isFinite(p.quantity) || p.quantity <= 0) return fail("quantity", T("Khối lượng trái phiếu phải > 0."));
      const haircut = p.haircut === "" || p.haircut == null ? 0 : p.haircut;
      if (!Number.isFinite(haircut) || haircut < 0 || haircut >= 1) return fail("haircut", T("Tỷ lệ phòng vệ rủi ro (haircut) phải từ 0% đến dưới 100%."));
      grossBondValue = p.dirtyPrice * p.quantity;
      unitPrice1 = p.dirtyPrice * (1 - haircut);
      v1 = roundVnd(unitPrice1 * p.quantity);
      haircutAmount = roundVnd(grossBondValue) - v1;
      s.step("Giá trị giao dịch lần 1 (V1) có tỷ lệ phòng vệ rủi ro (TT 107/2020/TT-BTC Điều 12):");
      s.raw(`V1 = ${Num.fmt(p.dirtyPrice, 0)} × (1 − ${Num.pct(haircut, 2)}) × ${Num.fmt(p.quantity, 0)} = ${Num.fmt(v1, 0)} ${T("đ")}`);
    } else {
      if (!Number.isFinite(p.v1Direct) || p.v1Direct <= 0) return fail("v1Direct", T("Giá trị giao dịch lần 1 (V1) phải > 0."));
      v1 = p.v1Direct;
      s.step("Giá trị giao dịch lần 1 (V1) nhập trực tiếp: {v} đ.", { v: Num.fmt(v1, 0) });
    }

    let days = null, startJd = null, endJd = null, yf = null, denom = 365;
    if (termMode === "dates") {
      startJd = toJd(p.startDate);
      endJd = toJd(p.endDate);
      if (!Number.isInteger(startJd)) return fail("startDate", T("Ngày thanh toán lần 1 không hợp lệ (dd/mm/yyyy)."));
      if (!Number.isInteger(endJd)) return fail("endDate", T("Ngày thanh toán lần 2 không hợp lệ (dd/mm/yyyy)."));
      if (endJd <= startJd) return fail("endDate", T("Ngày thanh toán lần 2 phải sau ngày thanh toán lần 1."));
      days = endJd - startJd;
      const yfRes = yearFrac(startJd, endJd, basis);
      if (yfRes.error) return fail("endDate", yfRes.error);
      yf = yfRes.value;
      denom = yfRes.denom;
      for (const [jd, label] of [[startJd, T("Ngày thanh toán lần 1")], [endJd, T("Ngày thanh toán lần 2")]]) {
        const td = TradingDays.isTradingDay(jd);
        if (td && !td.ok) {
          const nextJd = TradingDays.adjust(jd, "following");
          warnings.push(T("{lbl} ({d}) rơi vào ngày nghỉ ({r}); phiên kế tiếp: {n}.", {
            lbl: label, d: toVn(jd), r: td.label ? T(td.label) : T("Ngày nghỉ"), n: nextJd ? toVn(nextJd) : "—",
          }));
        }
      }
      s.step("Kỳ hạn repo từ {a} đến {b}: {d} ngày ({name}, mẫu {den}).", {
        a: toVn(startJd), b: toVn(endJd), d: Num.fmt(days, 0), name: DayCount.NAMES[basis], den: Num.fmt(denom, 2),
      });
    } else {
      if (!Number.isFinite(p.days) || p.days <= 0) return fail("days", T("Số ngày kỳ hạn repo phải > 0."));
      days = p.days;
      denom = basis === 2 ? 360 : 365;
      yf = days / denom;
      if (basis === 1) warnings.push(T("Nhập số ngày trực tiếp với Act/Act: dùng mẫu quy ước 365 ngày; chọn chế độ nhập 2 ngày để tính đúng năm nhuận."));
      s.step("Kỳ hạn repo: {d} ngày ({name}, cơ sở {den} ngày/năm).", {
        d: Num.fmt(days, 0), name: DayCount.NAMES[basis], den: Num.fmt(denom, 0),
      });
    }

    const couponInTerm = p.couponInTerm === "" || p.couponInTerm == null ? 0 : p.couponInTerm;
    if (!Number.isFinite(couponInTerm) || couponInTerm < 0) return fail("couponInTerm", T("Coupon phát sinh trong kỳ phải ≥ 0."));
    const deductCoupon = p.deductCoupon === "yes" && couponInTerm > 0;
    if (couponInTerm > 0 && !deductCoupon) {
      warnings.push(T("Theo TT 107/2020/TT-BTC, coupon phát sinh trong kỳ repo thuộc bên bán (không trừ vào V2 trừ khi hai bên thoả thuận)."));
    }

    let repoRate = null, interest = null, v2 = null, effectiveAnnualRate = null, unitPrice2 = null;
    if (solveMode === "forward") {
      if (!Number.isFinite(p.repoRate) || p.repoRate < 0) return fail("repoRate", T("Lãi suất repo phải ≥ 0%."));
      repoRate = p.repoRate;
      const rawInterest = v1 * repoRate * yf;
      interest = roundVnd(rawInterest);
      v2 = roundVnd(v1) + interest - (deductCoupon ? roundVnd(couponInTerm) : 0);
      effectiveAnnualRate = v1 > 0 && yf > 0 ? Math.pow((v1 + rawInterest) / v1, 1 / yf) - 1 : 0;
      s.step("Tính tiền lãi repo và giá trị mua lại lần 2 (V2):");
      s.raw(`L = ${Num.fmt(v1, 0)} × ${Num.pct(repoRate, 4)} × ${Num.fmt(days, 0)} / ${Num.fmt(denom, 2)} = ${Num.fmt(rawInterest, 2)} ${T("đ")} → ${Num.fmt(interest, 0)} ${T("đ")}`);
      s.raw(deductCoupon
        ? `V2 = ${Num.fmt(roundVnd(v1), 0)} + ${Num.fmt(interest, 0)} − ${Num.fmt(roundVnd(couponInTerm), 0)} = ${Num.fmt(v2, 0)} ${T("đ")}`
        : `V2 = ${Num.fmt(roundVnd(v1), 0)} + ${Num.fmt(interest, 0)} = ${Num.fmt(v2, 0)} ${T("đ")}`);
    } else {
      if (!Number.isFinite(p.v2Direct) || p.v2Direct <= 0) return fail("v2Direct", T("Giá trị mua lại lần 2 (V2) phải > 0."));
      v2 = p.v2Direct;
      const effectiveV2 = v2 + (deductCoupon ? couponInTerm : 0);
      interest = roundVnd(effectiveV2 - v1);
      repoRate = ((effectiveV2 - v1) / v1) / yf;
      effectiveAnnualRate = effectiveV2 > 0 ? Math.pow(effectiveV2 / v1, 1 / yf) - 1 : null;
      s.step("Tính ngược lãi suất repo ngầm định từ V1 và V2:");
      s.raw(`L = ${Num.fmt(effectiveV2, 0)} − ${Num.fmt(v1, 0)} = ${Num.fmt(interest, 0)} ${T("đ")}`);
      s.raw(`r_repo = (${Num.fmt(effectiveV2 - v1, 0)} / ${Num.fmt(v1, 0)}) × (${Num.fmt(denom, 2)} / ${Num.fmt(days, 0)}) = ${Num.pct(repoRate, 4)}`);
    }

    if (v1Mode === "bond" && p.quantity > 0) unitPrice2 = v2 / p.quantity;

    return {
      value: {
        solveMode, v1Mode, v1: roundVnd(v1), v2: roundVnd(v2), interest, repoRate, effectiveAnnualRate,
        days, denom, yf, startJd, endJd, grossBondValue, haircutAmount, unitPrice1, unitPrice2,
        couponInTerm, deductCoupon,
      },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  return {
    parseReturnSeries, parseCashflowsText, parseNavSeriesText,
    calcXirr, calcTwrReturns, calcTwrNavSeries, repoCalc,
  };
})();
