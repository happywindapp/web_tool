// Fund NAV/CCQ subscription, tiered redemption fee + 2-year PIT exemption (ND 253/2026), and ETF iNAV engine.
const FundNav = (() => {
  const { toJd, toVn, toIso, addMonths, makeSteps } = DayCount;
  const roundVnd = x => Math.sign(x) * Math.floor(Math.abs(x) + 0.5 + 1e-12);
  const ND253_EFFECTIVE_JD = toJd("2026-07-01");
  const ETF_EXCHANGE_FEE_RATE = 0.00018;

  const fail = (badField, msg) => ({ value: null, error: msg, badField, steps: [], formula: [], warnings: [] });

  function parseNumberToken(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return NaN;
    const cleaned = s.replace(/%$/, "").trim();
    const r = Num.read(cleaned);
    return Number.isFinite(r.value) ? r.value : NaN;
  }

  // Parses tiered redemption fees: each line "maxDays, feePct%" (use "+" or blank maxDays for open top tier).
  function parseFeeTiers(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { tiers: [], error: T("Chưa nhập biểu bậc phí mua lại."), badField: "feeTiersText" };
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const tiers = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (i === 0 && /ngày|days|bậc|tier/i.test(line) && !/\d/.test(line)) continue;
      const parts = line.includes("\t") ? line.split("\t") : line.includes(";") ? line.split(";") : line.split(",");
      if (parts.length < 2) {
        return { tiers: [], error: T("Dòng {n} của bậc phí cần đủ 2 cột: số ngày tối đa, phí (%).", { n: i + 1 }), badField: "feeTiersText" };
      }
      const dStr = parts[0].trim();
      const openTop = dStr === "+" || dStr === "*" || /^>=|≥|∞|inf/i.test(dStr) || dStr === "";
      const maxDays = openTop ? Infinity : parseNumberToken(dStr);
      const feePct = parseNumberToken(parts[1]);
      if (!openTop && (!Number.isFinite(maxDays) || maxDays <= 0)) {
        return { tiers: [], error: T("Dòng {n}: ngưỡng ngày phải > 0 hoặc ký hiệu \"+\" cho bậc cao nhất.", { n: i + 1 }), badField: "feeTiersText" };
      }
      if (!Number.isFinite(feePct) || feePct < 0 || feePct > 100) {
        return { tiers: [], error: T("Dòng {n}: tỷ lệ phí mua lại phải từ 0% đến 100%.", { n: i + 1 }), badField: "feeTiersText" };
      }
      tiers.push({ maxDays, feeRate: feePct / 100, rawMax: openTop ? "+" : String(maxDays) });
    }
    if (!tiers.length) return { tiers: [], error: T("Chưa nhập biểu bậc phí mua lại."), badField: "feeTiersText" };
    tiers.sort((a, b) => a.maxDays - b.maxDays);
    for (let i = 1; i < tiers.length; i++) {
      if (tiers[i].maxDays === tiers[i - 1].maxDays) {
        return { tiers: [], error: T("Biểu bậc phí có ngưỡng ngày bị trùng nhau."), badField: "feeTiersText" };
      }
    }
    return { tiers, error: null, badField: null };
  }

  // Parses ETF creation basket lines: "ticker, qty, price" (comma, semicolon, or tab separated).
  function parseBasketText(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return { items: [], error: T("Chưa nhập rổ chứng khoán thành phần."), badField: "basketText" };
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (i === 0 && /mã|ticker|symbol|code/i.test(line) && !/\d/.test(line)) continue;
      const parts = line.includes("\t") ? line.split("\t") : line.includes(";") ? line.split(";") : line.split(",");
      if (parts.length < 3) {
        return { items: [], error: T("Dòng {n} của rổ ETF cần đủ 3 cột: Mã CK, Số lượng, Giá (đ).", { n: i + 1 }), badField: "basketText" };
      }
      const ticker = parts[0].trim().toUpperCase();
      const qty = parseNumberToken(parts[1]);
      const price = parseNumberToken(parts[2]);
      if (!ticker) return { items: [], error: T("Dòng {n}: chưa có mã chứng khoán.", { n: i + 1 }), badField: "basketText" };
      if (!Number.isFinite(qty) || qty <= 0) return { items: [], error: T("Dòng {n} ({tk}): số lượng phải > 0.", { n: i + 1, tk: ticker }), badField: "basketText" };
      if (!Number.isFinite(price) || price < 0) return { items: [], error: T("Dòng {n} ({tk}): giá phải ≥ 0.", { n: i + 1, tk: ticker }), badField: "basketText" };
      items.push({ idx: items.length + 1, ticker, qty, price, value: qty * price });
    }
    if (!items.length) return { items: [], error: T("Chưa nhập rổ chứng khoán thành phần."), badField: "basketText" };
    return { items, error: null, badField: null };
  }

  // Calc 1: NAV/CCQ & open-end fund unit subscription (TT 98/2020/TT-BTC Art. 2 & 20).
  function navAndSubscription(p) {
    const s = makeSteps(), warnings = [];
    const mode = p.mode === "from-assets" ? "from-assets" : "direct-nav";
    let nav = null, navPerUnit = null, discPrem = null;

    if (mode === "from-assets") {
      if (!Number.isFinite(p.totalAssets) || p.totalAssets < 0) return fail("totalAssets", T("Tổng tài sản quỹ phải ≥ 0."));
      if (!Number.isFinite(p.totalLiabilities) || p.totalLiabilities < 0) return fail("totalLiabilities", T("Tổng nợ phải trả phải ≥ 0."));
      if (!Number.isFinite(p.totalUnits) || p.totalUnits <= 0) return fail("totalUnits", T("Tổng số CCQ lưu hành phải > 0."));
      nav = p.totalAssets - p.totalLiabilities;
      if (nav <= 0) return fail("totalLiabilities", T("NAV = Tổng tài sản − Tổng nợ phải > 0."));
      navPerUnit = nav / p.totalUnits;
      s.step("Tính giá trị tài sản ròng (NAV) và NAV/CCQ theo TT 98/2020/TT-BTC Điều 2:");
      s.raw(`NAV = ${Num.fmt(p.totalAssets, 0)} − ${Num.fmt(p.totalLiabilities, 0)} = ${Num.fmt(nav, 0)} ${T("đ")}`);
      s.raw(`NAV/CCQ = ${Num.fmt(nav, 0)} / ${Num.fmt(p.totalUnits, 0)} = ${Num.fmt(navPerUnit, 4)} ${T("đ")}`);
    } else {
      if (!Number.isFinite(p.navPerUnit) || p.navPerUnit <= 0) return fail("navPerUnit", T("NAV/CCQ phải > 0."));
      navPerUnit = p.navPerUnit;
      s.step("Dùng NAV/CCQ nhập trực tiếp: {v} đ/CCQ.", { v: Num.fmt(navPerUnit, 2) });
    }

    if (p.marketPrice !== "" && p.marketPrice != null) {
      if (!Number.isFinite(p.marketPrice) || p.marketPrice <= 0) return fail("marketPrice", T("Giá thị trường CCQ phải > 0."));
      discPrem = (p.marketPrice - navPerUnit) / navPerUnit;
      s.step("Chênh lệch giá thị trường so với NAV/CCQ (quỹ đóng / ETF):");
      s.raw(`(${Num.fmt(p.marketPrice, 2)} − ${Num.fmt(navPerUnit, 2)}) / ${Num.fmt(navPerUnit, 2)} = ${Num.pct(discPrem, 4)}`);
    }

    let sub = null;
    const hasBuy = p.buyAmount !== "" && p.buyAmount != null && p.buyAmount !== 0;
    if (hasBuy) {
      if (!Number.isFinite(p.buyAmount) || p.buyAmount <= 0) return fail("buyAmount", T("Số tiền đăng ký mua phải > 0."));
      const feeRate = p.subFeeRate === "" || p.subFeeRate == null ? 0 : p.subFeeRate;
      if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 1) return fail("subFeeRate", T("Phí phát hành phải từ 0% đến dưới 100%."));
      const method = p.feeMethod === "add-to-price" ? "add-to-price" : "deduct";

      const feeDeduct = p.buyAmount * feeRate;
      const netInvestDeduct = p.buyAmount - feeDeduct;
      const unitsDeduct = netInvestDeduct / navPerUnit;

      const issuePriceAdd = navPerUnit * (1 + feeRate);
      const unitsAdd = p.buyAmount / issuePriceAdd;
      const feeAdd = p.buyAmount - unitsAdd * navPerUnit;

      const selected = method === "add-to-price"
        ? { method, fee: feeAdd, netInvest: p.buyAmount - feeAdd, units: unitsAdd, issuePrice: issuePriceAdd }
        : { method, fee: feeDeduct, netInvest: netInvestDeduct, units: unitsDeduct, issuePrice: navPerUnit };
      const alt = method === "add-to-price"
        ? { method: "deduct", fee: feeDeduct, units: unitsDeduct }
        : { method: "add-to-price", fee: feeAdd, units: unitsAdd };
      sub = { buyAmount: p.buyAmount, feeRate, selected, alt, feeDeduct, unitsDeduct, issuePriceAdd, unitsAdd, feeAdd };

      if (method === "deduct") {
        s.step("Cách 1 — Trừ phí phát hành trực tiếp trên số tiền nộp (phí {f}):", { f: Num.pct(feeRate, 2) });
        s.raw(`${T("Phí")} = ${Num.fmt(p.buyAmount, 0)} × ${Num.pct(feeRate, 4)} = ${Num.fmt(feeDeduct, 0)} ${T("đ")}`);
        s.raw(`N = (${Num.fmt(p.buyAmount, 0)} − ${Num.fmt(feeDeduct, 0)}) / ${Num.fmt(navPerUnit, 2)} = ${Num.fmt(unitsDeduct, 4)} ${T("CCQ")}`);
      } else {
        s.step("Cách 2 — Cộng phí phát hành vào giá phát hành theo TT 98/2020/TT-BTC:");
        s.raw(`${T("Giá PH")} = ${Num.fmt(navPerUnit, 2)} × (1 + ${Num.pct(feeRate, 4)}) = ${Num.fmt(issuePriceAdd, 4)} ${T("đ")}`);
        s.raw(`N = ${Num.fmt(p.buyAmount, 0)} / ${Num.fmt(issuePriceAdd, 4)} = ${Num.fmt(unitsAdd, 4)} ${T("CCQ")}`);
      }
      if (feeRate > 0) {
        s.step("Đối chiếu cách còn lại: {u} CCQ (chênh {d} CCQ).", {
          u: Num.fmt(alt.units, 4),
          d: Num.fmt(Math.abs(unitsAdd - unitsDeduct), 4),
        });
      }
    }

    return { value: { mode, nav, navPerUnit, discPrem, sub }, error: null, badField: null, steps: s.steps, formula: s.formula, warnings };
  }

  // Calc 2: Redemption fee by holding-period tiers + PIT exemption >= 2 years from 01/07/2026 (ND 253/2026 Art. 43).
  function redemption(p) {
    const s = makeSteps(), warnings = [];
    if (!Number.isFinite(p.units) || p.units <= 0) return fail("units", T("Số lượng CCQ bán phải > 0."));
    if (!Number.isFinite(p.navPerUnit) || p.navPerUnit <= 0) return fail("navPerUnit", T("NAV/CCQ tại ngày bán phải > 0."));
    const taxRate = p.taxRate === "" || p.taxRate == null ? 0.001 : p.taxRate;
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.5) return fail("taxRate", T("Thuế suất TNCN phải từ 0% đến 50%."));

    let holdDays = null, buyJd = null, sellJd = null, meetsTwoYears = false, afterEffective = true;
    const holdMode = p.holdMode === "days" ? "days" : "dates";
    if (holdMode === "dates") {
      buyJd = toJd(p.buyDate);
      sellJd = toJd(p.sellDate);
      if (!Number.isInteger(buyJd)) return fail("buyDate", T("Ngày mua CCQ không hợp lệ (dd/mm/yyyy)."));
      if (!Number.isInteger(sellJd)) return fail("sellDate", T("Ngày bán CCQ không hợp lệ (dd/mm/yyyy)."));
      if (sellJd < buyJd) return fail("sellDate", T("Ngày bán phải lớn hơn hoặc bằng ngày mua."));
      holdDays = sellJd - buyJd;
      const twoYearJd = addMonths(buyJd, 24);
      meetsTwoYears = sellJd >= twoYearJd;
      afterEffective = sellJd >= ND253_EFFECTIVE_JD;
      const tdSell = TradingDays.isTradingDay(sellJd);
      if (tdSell && !tdSell.ok) {
        const nextJd = TradingDays.adjust(sellJd, "following");
        warnings.push(T("Ngày bán {d} rơi vào ngày nghỉ ({r}); phiên kế tiếp: {n}.", {
          d: toVn(sellJd), r: tdSell.label ? T(tdSell.label) : T("Ngày nghỉ"), n: nextJd ? toVn(nextJd) : "—",
        }));
      }
      s.step("Thời gian nắm giữ từ {a} đến {b}: {d} ngày lịch (mốc đủ 2 năm: {t}).", {
        a: toVn(buyJd), b: toVn(sellJd), d: Num.fmt(holdDays, 0), t: toVn(twoYearJd),
      });
    } else {
      if (!Number.isFinite(p.holdDays) || p.holdDays < 0) return fail("holdDays", T("Số ngày nắm giữ phải ≥ 0."));
      holdDays = Math.floor(p.holdDays);
      if (p.sellDate && String(p.sellDate).trim()) {
        sellJd = toJd(p.sellDate);
        if (!Number.isInteger(sellJd)) return fail("sellDate", T("Ngày bán CCQ không hợp lệ (dd/mm/yyyy)."));
        afterEffective = sellJd >= ND253_EFFECTIVE_JD;
      }
      meetsTwoYears = holdDays >= 730;
      s.step("Số ngày nắm giữ nhập trực tiếp: {d} ngày (mốc miễn thuế 2 năm = 730 ngày).", { d: Num.fmt(holdDays, 0) });
    }

    const parsedTiers = parseFeeTiers(p.feeTiersText);
    if (parsedTiers.error) return fail(parsedTiers.badField, parsedTiers.error);
    const tiers = parsedTiers.tiers;
    let matchedIdx = tiers.findIndex(t => holdDays < t.maxDays);
    if (matchedIdx < 0) matchedIdx = tiers.length - 1;
    const matchedTier = tiers[matchedIdx];

    const grossValue = p.units * p.navPerUnit;
    const redemptionFee = roundVnd(grossValue * matchedTier.feeRate);

    const taxRule = p.taxRule || "auto2y";
    let taxExempt = false, appliedTaxRate = taxRate;
    if (taxRule === "exempt") { taxExempt = true; appliedTaxRate = 0; }
    else if (taxRule === "auto2y") {
      if (meetsTwoYears && afterEffective) { taxExempt = true; appliedTaxRate = 0; }
      else if (meetsTwoYears && !afterEffective) {
        warnings.push(T("Ngày bán trước 01/07/2026 — miễn thuế TNCN nắm giữ ≥ 2 năm theo NĐ 253/2026/NĐ-CP chỉ áp dụng từ 01/07/2026."));
      }
    }
    const tax = roundVnd(grossValue * appliedTaxRate);
    const netProceeds = roundVnd(grossValue) - redemptionFee - tax;

    s.step("Giá trị bán lại trước phí & thuế:");
    s.raw(`${T("GT bán")} = ${Num.fmt(p.units, 4)} × ${Num.fmt(p.navPerUnit, 2)} = ${Num.fmt(grossValue, 0)} ${T("đ")}`);
    const tierLabel = Number.isFinite(matchedTier.maxDays)
      ? T("< {d} ngày", { d: Num.fmt(matchedTier.maxDays, 0) })
      : T("≥ {d} ngày", { d: matchedIdx > 0 ? Num.fmt(tiers[matchedIdx - 1].maxDays, 0) : "0" });
    s.step("Áp bậc phí mua lại ({tier}): {r} ⇒ Phí = {fee} đ.", {
      tier: tierLabel, r: Num.pct(matchedTier.feeRate, 2), fee: Num.fmt(redemptionFee, 0),
    });
    if (taxExempt) {
      s.step("Thuế TNCN: 0 đ (miễn thuế do nắm giữ ≥ 2 năm theo NĐ 253/2026/NĐ-CP Điều 43; nhiều đợt mua tính theo FIFO).");
    } else {
      s.step("Thuế TNCN chuyển nhượng ({r}): {t} đ.", { r: Num.pct(appliedTaxRate, 2), t: Num.fmt(tax, 0) });
    }
    s.raw(`${T("Thực nhận")} = ${Num.fmt(roundVnd(grossValue), 0)} − ${Num.fmt(redemptionFee, 0)} − ${Num.fmt(tax, 0)} = ${Num.fmt(netProceeds, 0)} ${T("đ")}`);

    let costValue = null, netProfit = null, returnPct = null;
    if (p.buyNav !== "" && p.buyNav != null) {
      if (!Number.isFinite(p.buyNav) || p.buyNav <= 0) return fail("buyNav", T("Giá vốn NAV/CCQ lúc mua phải > 0."));
      costValue = roundVnd(p.units * p.buyNav);
      netProfit = netProceeds - costValue;
      returnPct = netProfit / costValue;
      s.step("Lãi / lỗ ròng so với giá vốn ({c} đ): {p} đ ({pct}).", {
        c: Num.fmt(costValue, 0), p: Num.fmt(netProfit, 0), pct: Num.pct(returnPct, 2),
      });
    }

    const tierRows = tiers.map((t, idx) => {
      const lo = idx === 0 ? 0 : tiers[idx - 1].maxDays;
      const rangeText = Number.isFinite(t.maxDays)
        ? (idx === 0 ? T("< {hi} ngày", { hi: Num.fmt(t.maxDays, 0) }) : T("{lo} – < {hi} ngày", { lo: Num.fmt(lo, 0), hi: Num.fmt(t.maxDays, 0) }))
        : T("≥ {lo} ngày", { lo: Num.fmt(lo, 0) });
      return {
        idx: idx + 1, rangeText, feeRate: t.feeRate,
        estFee: roundVnd(grossValue * t.feeRate), active: idx === matchedIdx,
      };
    });

    return {
      value: {
        holdDays, buyJd, sellJd, meetsTwoYears, afterEffective,
        grossValue: roundVnd(grossValue), feeRate: matchedTier.feeRate, tierLabel,
        redemptionFee, taxExempt, appliedTaxRate, tax, netProceeds,
        costValue, netProfit, returnPct, tierRows,
      },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  // Calc 3: ETF iNAV & market premium/discount (TT 98/2020/TT-BTC Art. 2.5, QD 1541/QD-BTC).
  function etfInav(p) {
    const s = makeSteps(), warnings = [];
    const parsed = parseBasketText(p.basketText);
    if (parsed.error) return fail(parsed.badField, parsed.error);
    const cash = p.cash === "" || p.cash == null ? 0 : p.cash;
    const liabilities = p.liabilities === "" || p.liabilities == null ? 0 : p.liabilities;
    if (!Number.isFinite(cash)) return fail("cash", T("Tiền mặt trong lô phải là số hợp lệ."));
    if (!Number.isFinite(liabilities) || liabilities < 0) return fail("liabilities", T("Nợ phải trả của lô phải ≥ 0."));
    if (!Number.isFinite(p.unitsPerLot) || p.unitsPerLot <= 0) return fail("unitsPerLot", T("Số CCQ trong 1 lô ETF phải > 0."));

    const basketValue = parsed.items.reduce((sum, x) => sum + x.value, 0);
    const lotNav = basketValue + cash - liabilities;
    if (lotNav <= 0) return fail("liabilities", T("NAV 1 lô ETF phải > 0 (kiểm tra lại rổ CK và nợ phải trả)."));
    const inav = lotNav / p.unitsPerLot;
    const netCashShare = (cash - liabilities) / lotNav;

    const rows = parsed.items.map(x => ({
      ...x,
      basketWeight: basketValue > 0 ? x.value / basketValue : 0,
      navWeight: x.value / lotNav,
    }));

    s.step("Tổng giá trị rổ {n} mã chứng khoán thành phần trong 1 lô:", { n: rows.length });
    s.raw(`Σ(q_i × P_i) = ${Num.fmt(basketValue, 0)} ${T("đ")}`);
    s.step("Tính NAV 1 lô ETF và iNAV trên 1 CCQ (TT 98/2020/TT-BTC Khoản 5 Điều 2):");
    s.raw(`NAV = ${Num.fmt(basketValue, 0)} + ${Num.fmt(cash, 0)} − ${Num.fmt(liabilities, 0)} = ${Num.fmt(lotNav, 0)} ${T("đ")}`);
    s.raw(`iNAV = ${Num.fmt(lotNav, 0)} / ${Num.fmt(p.unitsPerLot, 0)} = ${Num.fmt(inav, 2)} ${T("đ/CCQ")}`);

    let diffVnd = null, premiumPct = null, statusLabel = "";
    if (p.marketPrice !== "" && p.marketPrice != null) {
      if (!Number.isFinite(p.marketPrice) || p.marketPrice <= 0) return fail("marketPrice", T("Giá thị trường ETF phải > 0."));
      diffVnd = p.marketPrice - inav;
      premiumPct = diffVnd / inav;
      statusLabel = Math.abs(premiumPct) < 1e-6 ? T("Ngang giá iNAV")
        : premiumPct > 0 ? T("Thặng dư (Premium)") : T("Chiết khấu (Discount)");
      s.step("So sánh giá thị trường ({mp} đ) với iNAV ({inav} đ): {st}.", {
        mp: Num.fmt(p.marketPrice, 2), inav: Num.fmt(inav, 2), st: statusLabel,
      });
      s.raw(`Premium / Discount = (${Num.fmt(p.marketPrice, 2)} − ${Num.fmt(inav, 2)}) / ${Num.fmt(inav, 2)} = ${Num.pct(premiumPct, 4)}`);
    }

    const brokerFeeRate = p.brokerFeeRate === "" || p.brokerFeeRate == null ? 0.0015 : p.brokerFeeRate;
    if (!Number.isFinite(brokerFeeRate) || brokerFeeRate < 0 || brokerFeeRate > 0.1) {
      return fail("brokerFeeRate", T("Phí môi giới ETF phải từ 0% đến 10%."));
    }
    const refTradeVal = (p.marketPrice && p.marketPrice > 0 ? p.marketPrice : inav) * p.unitsPerLot;
    const exchangeFeePerLot = roundVnd(refTradeVal * ETF_EXCHANGE_FEE_RATE);
    const brokerFeePerLot = roundVnd(refTradeVal * brokerFeeRate);

    warnings.push(T("iNAV là giá trị tham khảo trong phiên (tối thiểu 15 giây/lần), không dùng làm giá hoán đổi chính thức cuối ngày."));

    return {
      value: {
        basketValue, cash, liabilities, lotNav, unitsPerLot: p.unitsPerLot, inav, netCashShare,
        diffVnd, premiumPct, statusLabel, exchangeFeePerLot, brokerFeePerLot, brokerFeeRate, rows,
      },
      error: null, badField: null, steps: s.steps, formula: s.formula, warnings,
    };
  }

  return {
    ETF_EXCHANGE_FEE_RATE, toJd, toVn, toIso, roundVnd, parseNumberToken,
    parseFeeTiers, parseBasketText, navAndSubscription, redemption, etfInav,
  };
})();
