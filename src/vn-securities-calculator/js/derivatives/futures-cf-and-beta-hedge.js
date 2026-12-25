// Pure JS derivatives engine (part 3): VGB 5Y/10Y Conversion Factor (CF) & CTD comparison, Beta Hedging with index futures, and SVG payoff builder.
const DerivAdvanced = (() => {
  const { specOf, roundHalfUp, toJd, toVn, makeStepBuf } = DerivFutures;

  // Approximate HNX notional-5% Conversion Factor (CF) for a deliverable government bond.
  // Discounts bond cashflows (par = 100, coupon c, frequency f = 1 annual per HNX TPCP) at notional y = 5%.
  function conversionFactor(p) {
    const c = p.couponRate, notionalY = p.notionalYield ?? 0.05, freq = Number(p.frequency) === 2 ? 2 : 1;
    if (!Number.isFinite(c) || c < 0 || c > 0.5) return { error: T("Lãi suất coupon phải từ 0% đến 50%."), badField: "couponRate" };
    if (!Number.isFinite(notionalY) || notionalY <= 0 || notionalY > 0.3) return { error: T("Lãi suất danh nghĩa chuẩn phải trong (0%; 30%]."), badField: "notionalYield" };
    let yearsLeft;
    if (p.timeMode === "years") {
      yearsLeft = p.yearsToMaturity;
      if (!Number.isFinite(yearsLeft) || yearsLeft <= 0 || yearsLeft > 30) return { error: T("Kỳ hạn còn lại phải trong (0; 30] năm."), badField: "yearsToMaturity" };
    } else {
      const delJd = toJd(p.deliveryDate), matJd = toJd(p.maturityDate);
      if (!Number.isInteger(delJd)) return { error: T("Ngày giao nhận không hợp lệ (dd/mm/yyyy)."), badField: "deliveryDate" };
      if (!Number.isInteger(matJd) || matJd <= delJd) return { error: T("Ngày đáo hạn trái phiếu phải sau ngày giao nhận."), badField: "maturityDate" };
      yearsLeft = (matJd - delJd) / 365;
    }

    const totalPeriods = Math.max(1, Math.ceil(yearsLeft * freq - 1e-9));
    const remFrac = yearsLeft * freq - (totalPeriods - 1);
    const rPer = notionalY / freq;
    const coupPer = c / freq;
    let dirty = 0;
    for (let k = 1; k <= totalPeriods; k++) {
      const cf = k === totalPeriods ? coupPer + 1 : coupPer;
      dirty += cf / Math.pow(1 + rPer, k - 1 + remFrac);
    }
    const ai = coupPer * (1 - remFrac);
    const cfExact = dirty - ai;
    const cf = Math.round(cfExact * 10000) / 10000;
    return { value: { cf, cfExact, yearsLeft, dirty100: dirty * 100, ai100: ai * 100, periods: totalPeriods }, error: null };
  }

  function ctdComparison(p) {
    const futuresPrice = p.futuresPrice, notionalY = p.notionalYield ?? 0.05, repoRate = p.repoRate ?? 0.04, daysToDelivery = p.daysToDelivery ?? 45;
    if (!Number.isFinite(futuresPrice) || futuresPrice <= 0) return { error: T("Giá HĐTL TPCP phải lớn hơn 0."), badField: "futuresPrice" };
    if (!Number.isFinite(daysToDelivery) || daysToDelivery < 0 || daysToDelivery > 3650) return { error: T("Số ngày đến giao nhận không hợp lệ."), badField: "daysToDelivery" };
    const tbl = PasteTable.read(p.bondsText, { min: 4, max: 4 });
    const rows = [];
    for (const row of tbl.rows) {
      const i = row.n, parts = row.cells;
      if (PasteTable.heading(row, 1, 2, 3) && /mã|bond|code/i.test(parts[0])) continue;
      if (row.problem) return { error: row.problem, badField: "bondsText" };
      if (parts.length < 4) return { error: T("Dòng {i}: cần ít nhất 4 cột (Mã TP, Coupon%, Kỳ hạn còn lại năm, Giá sạch).", { i }), badField: "bondsText" };
      const code = parts[0].toUpperCase();
      const couponPct = tbl.rate(row, 1).value;
      const yrs = tbl.rate(row, 2).value;
      const clean = (futuresPrice >= 1000 ? tbl.num(row, 3) : tbl.rate(row, 3)).value;
      if (!Number.isFinite(couponPct) || couponPct < 0 || !Number.isFinite(yrs) || yrs <= 0 || !Number.isFinite(clean) || clean <= 0) {
        return { error: T("Dòng {i}: số liệu coupon, kỳ hạn hoặc giá sạch không hợp lệ.", { i }), badField: "bondsText" };
      }
      const cfRes = conversionFactor({ couponRate: couponPct / 100, notionalYield: notionalY, timeMode: "years", yearsToMaturity: yrs, frequency: 1 });
      if (cfRes.error) return { error: T("Dòng {i}: {m}", { i, m: cfRes.error }), badField: "bondsText" };
      const cf = cfRes.value.cf;
      const invoice = futuresPrice * cf;
      const grossBasis = clean - invoice;
      const carry = clean * ((couponPct / 100) - repoRate) * (daysToDelivery / 365);
      const netBasis = grossBasis - carry;
      const impliedRepo = daysToDelivery > 0 ? ((invoice - clean + clean * (couponPct / 100) * (daysToDelivery / 365)) / clean) * (365 / daysToDelivery) : 0;
      rows.push({ code, couponRate: couponPct / 100, yrs, clean, cf, invoice, grossBasis, netBasis, impliedRepo });
    }
    if (!rows.length) return { error: T("Vui lòng nhập ít nhất 1 mã trái phiếu đủ điều kiện giao nhận."), badField: "bondsText" };
    rows.sort((a, b) => a.netBasis - b.netBasis);
    const ctd = rows[0];
    const S = makeStepBuf();
    S.step("Tính hệ số chuyển đổi CF theo lãi suất danh nghĩa chuẩn {y} (HNX TPCP trả lãi hằng năm).", { y: Num.pct(notionalY, 2) });
    S.step("Mã có Net Basis thấp nhất (Implied Repo cao nhất) là Cheapest-to-Deliver (CTD): {c} (CF = {cf}, Net Basis = {nb} đ).", {
      c: ctd.code, cf: Num.fmt(ctd.cf, 4), nb: Num.fmt(ctd.netBasis, 0),
    });
    return { value: { ctd, rows }, steps: S.steps, formula: S.formula, warnings: tbl.notes(), error: null };
  }

  function betaHedge(p) {
    const sp = specOf(p.contract === "VN100F" ? "VN100F" : "VN30F");
    const portVal = p.portfolioValue, betaP = p.portfolioBeta, betaT = p.targetBeta ?? 0;
    const fPrice = p.futuresPrice, imRate = p.imRate ?? 0.17;
    if (!Number.isFinite(portVal) || portVal <= 0) return { error: T("Giá trị danh mục cổ phiếu phải lớn hơn 0."), badField: "portfolioValue" };
    if (!Number.isFinite(betaP) || betaP < -5 || betaP > 5) return { error: T("Beta danh mục phải nằm trong [−5; 5]."), badField: "portfolioBeta" };
    if (!Number.isFinite(betaT) || betaT < -5 || betaT > 5) return { error: T("Beta mục tiêu phải nằm trong [−5; 5]."), badField: "targetBeta" };
    if (!Number.isFinite(fPrice) || fPrice <= 0) return { error: T("Điểm hợp đồng tương lai phải lớn hơn 0."), badField: "futuresPrice" };
    if (!Number.isFinite(imRate) || imRate <= 0 || imRate > 1) return { error: T("Tỷ lệ ký quỹ ban đầu IM phải trong (0%; 100%]."), badField: "imRate" };

    const notionalPerContract = fPrice * sp.mult;
    const exactContracts = (betaT - betaP) * (portVal / notionalPerContract);
    const rounded = Math.round(exactContracts);
    const absContracts = Math.abs(rounded);
    const action = rounded < 0 ? "SHORT" : rounded > 0 ? "LONG" : "NONE";
    const imRequired = roundHalfUp(absContracts * notionalPerContract * imRate);
    const achievedBeta = betaP + (rounded * notionalPerContract) / portVal;
    const S = makeStepBuf();
    S.step("Giá trị danh nghĩa 1 HĐ {c} = {f} × {m} = {n} đ.", { c: sp.code, f: Num.fmt(fPrice, 1), m: Num.fmt(sp.mult, 0), n: Num.fmt(notionalPerContract, 0) });
    S.raw(`N* = (β_target − β_P) × (V / (F × mult)) = (${Num.fmt(betaT, 2)} − ${Num.fmt(betaP, 2)}) × (${Num.fmt(portVal, 0)} / ${Num.fmt(notionalPerContract, 0)}) = ${Num.fmt(exactContracts, 2)}`);
    S.step("Làm tròn {n} HĐ ⇒ {act}; Ký quỹ IM cần chuẩn bị = {im} đ; Beta sau phòng vệ ≈ {b}.", {
      n: absContracts,
      act: action === "SHORT" ? T("BÁN (Short)") : action === "LONG" ? T("MUA (Long)") : T("Không cần mở vị thế"),
      im: Num.fmt(imRequired, 0), b: Num.fmt(achievedBeta, 3),
    });
    return {
      value: { spec: sp, notionalPerContract, exactContracts, rounded, absContracts, action, imRequired, achievedBeta },
      steps: S.steps, formula: S.formula, warnings: [], error: null,
    };
  }

  // Returns clean inline SVG markup for a payoff diagram: points = [{ x, y }].
  function buildPayoffSvg({ points, breakevenX, xLabel, yLabel }) {
    if (!points || points.length < 2) return "";
    const W = 520, H = 190, PL = 56, PR = 18, PT = 16, PB = 30;
    const iw = W - PL - PR, ih = H - PT - PB;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(0, ...ys), maxY = Math.max(0, ...ys);
    const padY = Math.max((maxY - minY) * 0.12, 1);
    const yLo = minY - padY, yHi = maxY + padY;
    const sx = x => PL + ((x - minX) / (maxX - minX || 1)) * iw;
    const sy = y => PT + (1 - (y - yLo) / (yHi - yLo || 1)) * ih;
    const y0 = sy(0);
    const poly = points.map(p => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
    const beMark = Number.isFinite(breakevenX) && breakevenX >= minX && breakevenX <= maxX
      ? `<line x1="${sx(breakevenX).toFixed(1)}" y1="${PT}" x2="${sx(breakevenX).toFixed(1)}" y2="${H - PB}" stroke="var(--warn)" stroke-dasharray="4 3" stroke-width="1.2"/>
         <circle cx="${sx(breakevenX).toFixed(1)}" cy="${y0.toFixed(1)}" r="4" fill="var(--warn)"/>
         <text x="${sx(breakevenX).toFixed(1)}" y="${PT - 4}" text-anchor="middle" font-size="10" fill="var(--warn)">${Num.fmt(breakevenX, 0)}</text>`
      : "";
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${yLabel || "Payoff"}">
      <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${H - PB}" stroke="var(--line)" stroke-width="1"/>
      <line x1="${PL}" y1="${y0.toFixed(1)}" x2="${W - PR}" y2="${y0.toFixed(1)}" stroke="var(--muted)" stroke-dasharray="3 3" stroke-width="1"/>
      <polyline fill="none" stroke="var(--acc)" stroke-width="2.4" points="${poly}"/>
      ${beMark}
      <text x="${PL - 6}" y="${PT + 8}" text-anchor="end" font-size="10" fill="var(--muted)">${Num.fmt(yHi, 0)}</text>
      <text x="${PL - 6}" y="${y0 + 3}" text-anchor="end" font-size="10" fill="var(--muted)">0</text>
      <text x="${PL - 6}" y="${H - PB}" text-anchor="end" font-size="10" fill="var(--muted)">${Num.fmt(yLo, 0)}</text>
      <text x="${PL}" y="${H - 10}" text-anchor="start" font-size="10" fill="var(--muted)">${Num.fmt(minX, 0)}</text>
      <text x="${(PL + W - PR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--muted)">${xLabel || ""}</text>
      <text x="${W - PR}" y="${H - 10}" text-anchor="end" font-size="10" fill="var(--muted)">${Num.fmt(maxX, 0)}</text>
    </svg>`;
  }

  return { conversionFactor, ctdComparison, betaHedge, buildPayoffSvg };
})();
