// Pure JS equity engine (part 3): Margin Loan Interest & Cash Advance (UTTB T+2), Multi-stock Portfolio Margin (Rtt), and Averaging Down (DCA) / Position Sizing.
const EquityAdvanced = (() => {
  const { roundHalfUp, toJd, toVn, lowFeeWarnings } = EquityFeesWac;
  const makeBuf = () => {
    const steps = [], formula = [];
    return { steps, formula, step: (vi, p) => { steps.push(T(vi, p)); formula.push(false); } };
  };

  function marginLoanAndAdvance(p) {
    const mode = p.mode === "advance" ? "advance" : "margin-loan";
    const basis = Number(p.dayBasis) === 360 ? 360 : 365;
    const S = makeBuf(), warnings = [];

    if (mode === "advance") {
      const amount = p.advanceAmount, rate = p.advanceRate, minFee = p.minFee ?? 50000;
      if (!Number.isFinite(amount) || amount <= 0) return { error: T("Số tiền ứng trước phải lớn hơn 0."), badField: "advanceAmount" };
      if (!Number.isFinite(rate) || rate < 0 || rate > 1) return { error: T("Lãi suất ứng trước không hợp lệ."), badField: "advanceRate" };
      if (!Number.isFinite(minFee) || minFee < 0) return { error: T("Phí tối thiểu không hợp lệ."), badField: "minFee" };
      const sellJd = toJd(p.sellDate);
      if (!Number.isInteger(sellJd)) return { error: T("Ngày khớp lệnh bán chưa đúng dd/mm/yyyy."), badField: "sellDate" };
      const advJd = p.advanceDate && String(p.advanceDate).trim() ? toJd(p.advanceDate) : sellJd;
      if (!Number.isInteger(advJd)) return { error: T("Ngày ứng tiền chưa đúng dd/mm/yyyy."), badField: "advanceDate" };
      const settleJd = TradingDays.addTradingDays(sellJd, Number(p.tPlus) || 2);
      const days = Math.max(0, settleJd - advJd);
      if (days > 4) warnings.push(T("Khoảng cách đến ngày T+{n} là {d} ngày lịch do vướng cuối tuần / kỳ nghỉ lễ.", { n: Number(p.tPlus) || 2, d: days }));
      const rawFee = amount * rate * (days / basis);
      const fee = days === 0 ? 0 : Math.max(roundHalfUp(rawFee), roundHalfUp(minFee));
      const net = amount - fee;
      S.step("Ngày bán {s} + T+{n} phiên ⇒ tiền về {e} ({d} ngày lịch tính từ ngày ứng {a}).", {
        s: toVn(sellJd), n: Number(p.tPlus) || 2, e: toVn(settleJd), d: days, a: toVn(advJd),
      });
      S.step("Phí ứng trước = max({amt} × {r} × {d}/{b}; tối thiểu {m}) = {f} đ ⇒ Thực nhận = {net} đ.", {
        amt: Num.fmt(amount, 0), r: Num.pct(rate, 2), d: days, b: basis, m: Num.fmt(minFee, 0), f: Num.fmt(fee, 0), net: Num.fmt(net, 0),
      });
      return { value: { mode, sellJd, advJd, settleJd, days, rawFee, fee, net, effPct: fee / amount }, steps: S.steps, formula: S.formula, warnings, error: null };
    }

    const debt = p.debt, rate = p.loanRate, overdueDays = p.overdueDays ?? 0, overdueMult = p.overdueMult ?? 1.5;
    if (!Number.isFinite(debt) || debt <= 0) return { error: T("Dư nợ vay ký quỹ phải lớn hơn 0."), badField: "debt" };
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) return { error: T("Lãi suất vay ký quỹ không hợp lệ."), badField: "loanRate" };
    if (!Number.isFinite(overdueDays) || overdueDays < 0 || !Number.isInteger(overdueDays)) return { error: T("Số ngày quá hạn phải là số nguyên không âm."), badField: "overdueDays" };
    let days;
    if (p.termMode === "dates") {
      const sJd = toJd(p.startDate), eJd = toJd(p.endDate);
      if (!Number.isInteger(sJd)) return { error: T("Ngày giải ngân chưa đúng dd/mm/yyyy."), badField: "startDate" };
      if (!Number.isInteger(eJd) || eJd < sJd) return { error: T("Ngày tất toán phải lớn hơn hoặc bằng ngày giải ngân."), badField: "endDate" };
      days = eJd - sJd;
    } else {
      days = p.holdDays;
      if (!Number.isFinite(days) || days < 0 || !Number.isInteger(days)) return { error: T("Số ngày vay phải là số nguyên không âm."), badField: "holdDays" };
    }
    const normalDays = Math.max(0, days - overdueDays);
    const normalInt = roundHalfUp(debt * rate * (normalDays / basis));
    const overdueInt = roundHalfUp(debt * rate * overdueMult * (overdueDays / basis));
    const totalInt = normalInt + overdueInt;
    const totalPay = debt + totalInt;
    const dailyInt = debt * rate / basis;
    S.step("Lãi vay trong hạn ({nd} ngày, cơ sở {b}): {d} × {r} × {nd}/{b} = {ni} đ.", {
      nd: normalDays, b: basis, d: Num.fmt(debt, 0), r: Num.pct(rate, 2), ni: Num.fmt(normalInt, 0),
    });
    if (overdueDays > 0) {
      S.step("Lãi vay quá hạn ({od} ngày × {m}× lãi suất): {oi} đ.", { od: overdueDays, m: Num.fmt(overdueMult, 2), oi: Num.fmt(overdueInt, 0) });
    }
    let breakeven = null;
    if (Number.isFinite(p.quantity) && p.quantity > 0 && Number.isFinite(p.buyPrice) && p.buyPrice > 0) {
      const bf = Number.isFinite(p.brokerFeeRate) ? p.brokerFeeRate : 0.0015;
      const buyCost = p.quantity * p.buyPrice * (1 + bf);
      const denom = 1 - bf - 0.001;
      breakeven = denom > 0 ? (buyCost + totalInt) / (p.quantity * denom) : null;
      if (breakeven != null) {
        warnings.push(...lowFeeWarnings(bf));
        S.step("Giá bán hoà vốn đã gộp lãi vay ({i} đ) + phí mua/bán + thuế 0,1%: {be} đ/CP.", { i: Num.fmt(totalInt, 0), be: Num.fmt(breakeven, 2) });
      }
    }
    return { value: { mode, days, normalDays, overdueDays, normalInt, overdueInt, totalInt, totalPay, dailyInt, breakeven }, steps: S.steps, formula: S.formula, warnings, error: null };
  }

  function portfolioMargin(p) {
    const cash = p.cashBalance ?? 0, debt = p.debt ?? 0, callRtt = p.callRtt ?? 0.85, forceRtt = p.forceRtt ?? 0.8;
    if (!Number.isFinite(cash) || cash < 0) return { error: T("Tiền mặt phải lớn hơn hoặc bằng 0."), badField: "cashBalance" };
    if (!Number.isFinite(debt) || debt < 0) return { error: T("Dư nợ ký quỹ phải lớn hơn hoặc bằng 0."), badField: "debt" };
    const tbl = PasteTable.read(p.holdingsText, { min: PasteTable.orZero(4), max: 5 });
    const items = [];
    for (const row of tbl.rows) {
      const i = row.n, cells = row.cells;
      if (PasteTable.heading(row, 1, 2) && /mã|symbol|qty|kl/i.test(cells[0])) continue;
      if (row.problem) return { error: row.problem, badField: "holdingsText" };
      if (cells.length < 4) return { error: T("Dòng {i}: cần ít nhất 4 cột (Mã, KL, Giá TT, Tỷ lệ vay %[, Giá chặn]).", { i }), badField: "holdingsText" };
      const sym = cells[0].toUpperCase();
      const qty = tbl.num(row, 1).value, price = tbl.price(row, 2).value, cap = tbl.num(row, 4).value;
      const lrRaw = tbl.rate(row, 3);
      const loanRatio = lrRaw.pct || lrRaw.value > 1 ? lrRaw.value / 100 : lrRaw.value;
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(loanRatio) || loanRatio < 0 || loanRatio > 1) {
        return { error: T("Dòng {i}: số liệu khối lượng, giá hoặc tỷ lệ vay không hợp lệ.", { i }), badField: "holdingsText" };
      }
      if (cells[4] && !(cap === 0 || cap >= price / 10)) {
        return { error: T("Dòng {i}: giá chặn “{c}” không đọc được hoặc thấp hơn 1/10 giá thị trường. Để trống nếu không có giá chặn; tỷ lệ vay có phần lẻ thì gõ dấu chấm, như 45.5.", { i, c: cells[4] }), badField: "holdingsText" };
      }
      const valPrice = Number.isFinite(cap) && cap > 0 ? Math.min(price, cap) : price;
      const mv = qty * price;
      const loanVal = qty * valPrice * loanRatio;
      items.push({ sym, qty, price, loanRatio, cap: Number.isFinite(cap) && cap > 0 ? cap : null, valPrice, mv, loanVal });
    }
    if (!items.length) return { error: T("Vui lòng nhập ít nhất 1 mã cổ phiếu trong danh mục."), badField: "holdingsText" };

    const totalMv = items.reduce((a, b) => a + b.mv, 0);
    const totalLoanVal = items.reduce((a, b) => a + b.loanVal, 0);
    const totalAsset = totalMv + cash;
    const equity = totalAsset - debt;
    const marginRatio = totalAsset > 0 ? equity / totalAsset : 0;
    const rtt = debt > 0 ? (totalLoanVal + cash) / debt : Infinity;
    const status = rtt <= forceRtt ? "force" : rtt <= callRtt ? "call" : "safe";
    const excessLoan = totalLoanVal + cash - debt;
    const scenarios = [-0.2, -0.14, -0.07, 0, 0.07].map(chg => {
      const mvS = items.reduce((a, x) => a + x.qty * x.price * (1 + chg), 0);
      const lvS = items.reduce((a, x) => {
        const ps = x.price * (1 + chg);
        return a + x.qty * (x.cap ? Math.min(ps, x.cap) : ps) * x.loanRatio;
      }, 0);
      const rttS = debt > 0 ? (lvS + cash) / debt : Infinity;
      const st = rttS <= forceRtt ? "force" : rttS <= callRtt ? "call" : "safe";
      return { chg, mv: mvS, equity: mvS + cash - debt, rtt: rttS, status: st };
    });
    const S = makeBuf();
    S.step("Tổng thị giá {n} mã = {mv} đ; Giá trị cho vay quy đổi (đã áp giá chặn) = {lv} đ.", { n: items.length, mv: Num.fmt(totalMv, 0), lv: Num.fmt(totalLoanVal, 0) });
    S.step("Tài sản thực có = {mv} + {c} − {d} = {e} đ; Tỷ lệ Rtt = ({lv} + {c}) / {d} = {r}.", {
      mv: Num.fmt(totalMv, 0), c: Num.fmt(cash, 0), d: Num.fmt(debt, 0), e: Num.fmt(equity, 0), lv: Num.fmt(totalLoanVal, 0),
      r: Number.isFinite(rtt) ? Num.pct(rtt, 2) : "∞",
    });
    return { value: { items, totalMv, totalLoanVal, totalAsset, equity, marginRatio, rtt, excessLoan, status, scenarios }, steps: S.steps, formula: S.formula, warnings: tbl.notes(), error: null };
  }

  function dcaAndPositionSizing(p) {
    const mode = p.mode === "sizing" ? "sizing" : "dca";
    const fee = Number.isFinite(p.brokerFeeRate) ? p.brokerFeeRate : 0.0015;
    const S = makeBuf(), warnings = lowFeeWarnings(fee);

    if (mode === "dca") {
      const q0 = p.heldQty, p0 = p.avgPrice, pNow = p.currentPrice, pTar = p.targetAvg;
      if (!Number.isFinite(q0) || q0 <= 0) return { error: T("Khối lượng đang nắm giữ phải lớn hơn 0."), badField: "heldQty" };
      if (!Number.isFinite(p0) || p0 <= 0) return { error: T("Giá vốn hiện tại phải lớn hơn 0."), badField: "avgPrice" };
      if (!Number.isFinite(pNow) || pNow <= 0) return { error: T("Giá mua thêm phải lớn hơn 0."), badField: "currentPrice" };
      if (!Number.isFinite(pTar) || pTar <= 0) return { error: T("Giá vốn mục tiêu phải lớn hơn 0."), badField: "targetAvg" };
      const buyEff = pNow * (1 + fee);
      const lo = Math.min(p0, buyEff), hi = Math.max(p0, buyEff);
      if (pTar <= lo || pTar >= hi) {
        return { error: T("Giá vốn mục tiêu phải nằm giữa giá vốn cũ ({a} đ) và giá mua mới gồm phí ({b} đ).", { a: Num.fmt(p0, 0), b: Num.fmt(buyEff, 0) }), badField: "targetAvg" };
      }
      const exactQty = (q0 * (p0 - pTar)) / (pTar - buyEff);
      const lotQty = Math.ceil(exactQty / 100) * 100;
      const addCash = roundHalfUp(lotQty * buyEff);
      const newQty = q0 + lotQty;
      const newAvg = (q0 * p0 + addCash) / newQty;
      S.step("Khối lượng mua thêm lý thuyết = {q} CP ⇒ làm tròn lên lô chẵn 100 CP = {l} CP.", { q: Num.fmt(exactQty, 1), l: Num.fmt(lotQty, 0) });
      S.step("Tổng tiền cần thêm (gồm phí {f}) = {c} đ; Tổng nắm giữ = {nq} CP với giá vốn mới = {na} đ/CP.", {
        f: Num.pct(fee, 2), c: Num.fmt(addCash, 0), nq: Num.fmt(newQty, 0), na: Num.fmt(newAvg, 2),
      });
      return { value: { mode, exactQty, lotQty, addCash, newQty, newAvg }, steps: S.steps, formula: S.formula, warnings, error: null };
    }

    const nav = p.nav, riskPct = p.riskPct, entry = p.entryPrice, stop = p.stopLoss;
    if (!Number.isFinite(nav) || nav <= 0) return { error: T("Tổng NAV tài khoản phải lớn hơn 0."), badField: "nav" };
    if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct >= 1) return { error: T("Rủi ro tối đa (% NAV) phải nằm trong (0%; 100%)."), badField: "riskPct" };
    if (!Number.isFinite(entry) || entry <= 0) return { error: T("Giá dự kiến mua phải lớn hơn 0."), badField: "entryPrice" };
    if (!Number.isFinite(stop) || stop <= 0 || stop >= entry) return { error: T("Giá cắt lỗ (Stop-Loss) phải lớn hơn 0 và nhỏ hơn giá mua."), badField: "stopLoss" };
    const maxRiskMoney = nav * riskPct;
    const riskPerShare = entry * (1 + fee) - stop * (1 - fee - 0.001);
    const maxRawQty = Math.floor(maxRiskMoney / riskPerShare);
    const lotQty = Math.floor(maxRawQty / 100) * 100;
    const orderVal = lotQty * entry;
    const weightNav = orderVal / nav;
    const tp2 = entry + 2 * (entry - stop);
    const tp3 = entry + 3 * (entry - stop);
    if (weightNav > 1) warnings.push(T("Giá trị lệnh ({w} NAV) vượt tiền mặt hiện có — cần dùng ký quỹ hoặc giảm rủi ro.", { w: Num.pct(weightNav, 1) }));
    S.step("Ngân sách rủi ro = {n} × {r} = {m} đ; Rủi ro/CP (đã gồm phí & thuế 0,1%) = {rs} đ.", {
      n: Num.fmt(nav, 0), r: Num.pct(riskPct, 2), m: Num.fmt(maxRiskMoney, 0), rs: Num.fmt(riskPerShare, 2),
    });
    S.step("Khối lượng tối đa làm tròn lô chẵn 100 CP = {q} CP (GTGD = {v} đ, chiếm {w} NAV).", {
      q: Num.fmt(lotQty, 0), v: Num.fmt(orderVal, 0), w: Num.pct(weightNav, 2),
    });
    return { value: { mode, maxRiskMoney, riskPerShare, maxRawQty, lotQty, orderVal, weightNav, tp2, tp3 }, steps: S.steps, formula: S.formula, warnings, error: null };
  }

  return { marginLoanAndAdvance, portfolioMargin, dcaAndPositionSizing };
})();
