// Pure JS fund engine (part 3): Multi-lot FIFO Redemption (ND 253/2026 2-year PIT exemption per lot) & SIP simulation.
const FundAdvanced = (() => {
  const { toJd, toVn, addMonths, makeSteps } = DayCount;
  const { roundVnd, parseFeeTiers, noOpenTier } = FundNav;
  const ND253_EFFECTIVE_JD = toJd("2026-07-01");
  const fail = (badField, msg) => ({ value: null, error: msg, badField, steps: [], formula: [], warnings: [] });

  // Multi-lot FIFO redemption: lotsText lines = "dd/mm/yyyy, units, buyNav".
  function fifoRedemption(p) {
    const s = makeSteps(), warnings = [];
    const sellUnits = p.sellUnits, sellNav = p.sellNav;
    const taxRate = p.taxRate === "" || p.taxRate == null ? 0.001 : p.taxRate;
    if (!Number.isFinite(sellUnits) || sellUnits <= 0) return fail("sellUnits", T("Số lượng CCQ cần bán phải > 0."));
    if (!Number.isFinite(sellNav) || sellNav <= 0) return fail("sellNav", T("NAV/CCQ tại ngày bán phải > 0."));
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.5) return fail("taxRate", T("Thuế suất TNCN phải từ 0% đến 50%."));
    const sellJd = toJd(p.sellDate);
    if (!Number.isInteger(sellJd)) return fail("sellDate", T("Ngày bán CCQ không hợp lệ (dd/mm/yyyy)."));
    const parsedTiers = parseFeeTiers(p.feeTiersText);
    if (parsedTiers.error) return fail(parsedTiers.badField, parsedTiers.error);
    const tiers = parsedTiers.tiers;

    const tbl = PasteTable.read(p.lotsText, { min: 3, max: 3 });
    const lots = [];
    for (const row of tbl.rows) {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 1, 2) && /ngày|date|lot|lô/i.test(parts[0])) continue;
      if (row.problem) return fail("lotsText", row.problem);
      if (parts.length < 3) return fail("lotsText", T("Dòng {n} của danh sách lô cần đủ 3 cột: Ngày mua, Số CCQ, NAV mua.", { n }));
      const jd = tbl.date(row, 0);
      const units = tbl.num(row, 1).value;
      const buyNav = tbl.num(row, 2).value;
      if (!Number.isInteger(jd)) return fail("lotsText", T("Dòng {n}: ngày mua không hợp lệ (dd/mm/yyyy).", { n }));
      if (jd > sellJd) return fail("lotsText", T("Dòng {n}: ngày mua nằm sau ngày bán.", { n }));
      if (!Number.isFinite(units) || units <= 0) return fail("lotsText", T("Dòng {n}: số lượng CCQ phải > 0.", { n }));
      if (!Number.isFinite(buyNav) || buyNav <= 0) return fail("lotsText", T("Dòng {n}: NAV mua phải > 0.", { n }));
      lots.push({ jd, date: toVn(jd), units, buyNav });
    }
    if (!lots.length) return fail("lotsText", T("Chưa nhập lô CCQ nào."));
    warnings.push(...parsedTiers.notes, ...tbl.notes());
    lots.sort((a, b) => a.jd - b.jd);

    const totalAvail = lots.reduce((sum, l) => sum + l.units, 0);
    if (sellUnits > totalAvail + 1e-9) {
      return fail("sellUnits", T("Số lượng bán ({s}) vượt tổng số CCQ đang có ({t}).", { s: Num.fmt(sellUnits, 2), t: Num.fmt(totalAvail, 2) }));
    }

    const afterEffective = sellJd >= ND253_EFFECTIVE_JD;
    const taxRule = p.taxRule || "auto2y";
    let rem = sellUnits, totGross = 0, totFee = 0, totTax = 0, totCost = 0, exemptUnits = 0;
    const rows = [], lastTier = tiers[tiers.length - 1];
    for (let i = 0; i < lots.length && rem > 1e-9; i++) {
      const lot = lots[i];
      const take = Math.min(rem, lot.units);
      rem -= take;
      const holdDays = sellJd - lot.jd;
      const meetsTwoYears = sellJd >= addMonths(lot.jd, 24);
      let mIdx = tiers.findIndex(t => holdDays < t.maxDays);
      if (mIdx < 0) mIdx = tiers.length - 1;
      const feeRate = tiers[mIdx].feeRate;
      const gross = roundVnd(take * sellNav);
      const fee = roundVnd(gross * feeRate);
      let exempt = false, appliedTaxRate = taxRate;
      if (taxRule === "exempt" || (taxRule === "auto2y" && meetsTwoYears && afterEffective)) {
        exempt = true; appliedTaxRate = 0; exemptUnits += take;
      }
      const tax = roundVnd(gross * appliedTaxRate);
      const cost = roundVnd(take * lot.buyNav);
      const net = gross - fee - tax;
      totGross += gross; totFee += fee; totTax += tax; totCost += cost;
      rows.push({ idx: rows.length + 1, buyDate: lot.date, take, remain: lot.units - take, holdDays, feeRate, fee, tax, exempt, gross, net, pnl: net - cost });
    }
    if (rows.some(r => r.holdDays >= lastTier.maxDays)) warnings.push(noOpenTier(lastTier));
    const totNet = totGross - totFee - totTax;
    const totPnl = totNet - totCost;
    const remUnits = totalAvail - sellUnits;
    if (!afterEffective && taxRule === "auto2y" && lots.some(l => sellJd >= addMonths(l.jd, 24))) {
      warnings.push(T("Ngày bán trước 01/07/2026 — miễn thuế nắm giữ ≥ 2 năm theo NĐ 253/2026 chỉ áp dụng từ 01/07/2026."));
    }
    s.step("Cắt {n} lô theo FIFO để đủ {q} CCQ (còn lại {r} CCQ trong tài khoản).", { n: rows.length, q: Num.fmt(sellUnits, 2), r: Num.fmt(remUnits, 2) });
    s.step("Tổng giá trị bán = {g} đ; Tổng phí mua lại = {f} đ; Tổng thuế TNCN = {t} đ ({e} CCQ miễn thuế 2 năm).", {
      g: Num.fmt(totGross, 0), f: Num.fmt(totFee, 0), t: Num.fmt(totTax, 0), e: Num.fmt(exemptUnits, 2),
    });
    return {
      value: { rows, sellUnits, remUnits, exemptUnits, totGross, totFee, totTax, totNet, totCost, totPnl, roi: totCost > 0 ? totPnl / totCost : 0 },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  // SIP simulation: monthly contribution M for years Y, subFee, annualMgmtFee, expectedGrossReturn.
  function sipSimulation(p) {
    const s = makeSteps(), warnings = [];
    const monthly = p.monthlyAmount, years = p.years, subFee = p.subFeeRate ?? 0, mgmtFee = p.mgmtFeeRate ?? 0.015, expReturn = p.expectedReturn ?? 0.1;
    const startNav = p.startNav ?? 10000;
    if (!Number.isFinite(monthly) || monthly <= 0) return fail("monthlyAmount", T("Số tiền góp mỗi tháng phải > 0."));
    if (!Number.isInteger(years) || years < 1 || years > 50) return fail("years", T("Số năm đầu tư phải là số nguyên từ 1 đến 50."));
    if (!Number.isFinite(subFee) || subFee < 0 || subFee >= 0.5) return fail("subFeeRate", T("Phí mua phát hành phải trong [0%; 50%)."));
    if (!Number.isFinite(mgmtFee) || mgmtFee < 0 || mgmtFee >= 0.2) return fail("mgmtFeeRate", T("Phí quản lý / năm phải trong [0%; 20%)."));
    if (!Number.isFinite(expReturn) || expReturn <= -0.5 || expReturn > 1) return fail("expectedReturn", T("Lợi suất kỳ vọng không hợp lệ."));
    if (!Number.isFinite(startNav) || startNav <= 0) return fail("startNav", T("NAV/CCQ khởi điểm phải > 0."));

    const netAnnual = (1 + expReturn) / (1 + mgmtFee) - 1;
    const monthlyRate = Math.pow(1 + netAnnual, 1 / 12) - 1;
    const months = years * 12;
    let nav = startNav, units = 0, totalContrib = 0;
    const yearRows = [];
    let exemptUnitsEst = 0;
    const unitLog = [];
    for (let m = 1; m <= months; m++) {
      const bought = (monthly * (1 - subFee)) / nav;
      units += bought;
      totalContrib += monthly;
      unitLog.push({ m, bought });
      nav *= (1 + monthlyRate);
      if (m % 12 === 0) {
        const val = units * nav;
        yearRows.push({ year: m / 12, contrib: totalContrib, nav, units, value: val, profit: val - totalContrib });
      }
    }
    for (const u of unitLog) if (months - u.m >= 24) exemptUnitsEst += u.bought;
    const finalGross = units * nav;
    const taxableVal = Math.max(0, (units - exemptUnitsEst) * nav);
    const estExitTax = p.taxRule === "exempt" ? 0 : roundVnd(taxableVal * 0.001);
    const finalNet = roundVnd(finalGross) - estExitTax;
    const netProfit = finalNet - totalContrib;
    s.step("Lợi suất ròng sau phí quản lý ({m}/năm): {r}/năm ({mr}/tháng).", {
      m: Num.pct(mgmtFee, 2), r: Num.pct(netAnnual, 2), mr: Num.pct(monthlyRate, 3),
    });
    s.step("Sau {y} năm ({mo} kỳ góp {a} đ): tổng vốn {c} đ → giá trị cuối kỳ {v} đ (ước tính thuế rút {tx} đ cho các lô < 2 năm).", {
      y: years, mo: months, a: Num.fmt(monthly, 0), c: Num.fmt(totalContrib, 0), v: Num.fmt(finalGross, 0), tx: Num.fmt(estExitTax, 0),
    });
    return {
      value: { totalContrib, finalGross: roundVnd(finalGross), estExitTax, finalNet, netProfit, roi: netProfit / totalContrib, finalUnits: units, finalNav: nav, exemptUnitsEst, netAnnual, yearRows },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  return { fifoRedemption, sipSimulation };
})();
