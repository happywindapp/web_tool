// Pure JS equity engine (part 2): ex-rights price adjustment, exchange limits/tick validation, margin call/force sell, cash & stock dividends.
const EquityActions = (() => {
  const { roundHalfUp, toJd, toVn } = EquityFeesWac;

  function makeStepBuf() {
    const steps = [], formula = [];
    return {
      steps, formula,
      step: (vi, params) => { steps.push(T(vi, params)); formula.push(false); },
      raw: s => { steps.push(s); formula.push(true); },
    };
  }

  function exRights(p) {
    const mode = p.mode === "split" ? "split" : "rights";
    const exch = p.exch === "HNX" || p.exch === "UPCOM" ? p.exch : "HOSE";
    const kind = p.kind === "etf" ? "etf" : "stock";
    const prevClose = p.prevClose;
    const roundToTick = p.roundToTick !== false;
    if (!Number.isFinite(prevClose) || prevClose <= 0) return { error: T("Giá đóng cửa phiên trước phải lớn hơn 0."), badField: "prevClose" };

    const S = makeStepBuf();
    const warnings = [];
    let rawAdj, rightPerNew = null, rightPerOld = null, rightsPerNewShare = null;

    if (mode === "split") {
      const oldN = p.splitOld, newN = p.splitNew;
      if (!Number.isFinite(oldN) || oldN <= 0) return { error: T("Số CP cũ phải lớn hơn 0."), badField: "splitOld" };
      if (!Number.isFinite(newN) || newN <= 0) return { error: T("Số CP mới phải lớn hơn 0."), badField: "splitNew" };
      rawAdj = prevClose * (oldN / newN);
      S.raw(`P_adj = P × (old / new) = ${Num.fmt(prevClose, 2)} × (${Num.fmt(oldN, 4)} / ${Num.fmt(newN, 4)}) = ${Num.fmt(rawAdj, 2)}`);
    } else {
      const cashDiv = p.cashDiv ?? 0;
      const stockDiv = p.stockDiv ?? 0;
      const bonusRatio = p.bonusRatio ?? 0;
      const rightsRatio = p.rightsRatio ?? 0;
      const issuePrice = p.issuePrice ?? 0;
      if (!Number.isFinite(cashDiv) || cashDiv < 0) return { error: T("Cổ tức tiền / CP phải lớn hơn hoặc bằng 0."), badField: "cashDiv" };
      if (!Number.isFinite(stockDiv) || stockDiv < 0) return { error: T("Tỷ lệ cổ tức cổ phiếu phải lớn hơn hoặc bằng 0."), badField: "stockDiv" };
      if (!Number.isFinite(bonusRatio) || bonusRatio < 0) return { error: T("Tỷ lệ cổ phiếu thưởng phải lớn hơn hoặc bằng 0."), badField: "bonusRatio" };
      if (!Number.isFinite(rightsRatio) || rightsRatio < 0) return { error: T("Tỷ lệ quyền mua phải lớn hơn hoặc bằng 0."), badField: "rightsRatio" };
      if (rightsRatio > 0 && (!Number.isFinite(issuePrice) || issuePrice < 0)) return { error: T("Giá phát hành quyền mua phải lớn hơn hoặc bằng 0."), badField: "issuePrice" };

      const baseAdj = (prevClose - cashDiv) / (1 + stockDiv + bonusRatio);
      const r = issuePrice < baseAdj ? rightsRatio : 0;
      const numer = prevClose - cashDiv + issuePrice * r;
      const denom = 1 + stockDiv + bonusRatio + r;
      rawAdj = numer / denom;
      if (rawAdj <= 0) return { error: T("Giá điều chỉnh ra ≤ 0 — kiểm tra lại cổ tức tiền và giá đóng cửa."), badField: "cashDiv" };
      S.raw(T("P_adj = (P − D_tiền + P_R × r) / (1 + s + t + r)"));
      if (rightsRatio > 0 && r === 0) {
        const p = { pr: Num.fmt(issuePrice, 0), pb: Num.fmt(baseAdj, 2) };
        S.step("P_R = {pr} đ không thấp hơn giá đã điều chỉnh các quyền khác ({pb} đ) ⇒ Sở không điều chỉnh theo quyền mua, lấy r = 0.", p);
        warnings.push(T("Giá phát hành quyền mua ({pr} đ) không thấp hơn giá đã điều chỉnh các quyền khác ({pb} đ): Sở không điều chỉnh giá tham chiếu theo quyền mua này và quyền mua không có giá trị nội tại.", p));
      }
      S.raw(`P_adj = (${Num.fmt(prevClose, 2)} − ${Num.fmt(cashDiv, 2)} + ${Num.fmt(issuePrice, 2)} × ${Num.fmt(r, 4)}) / (1 + ${Num.fmt(stockDiv, 4)} + ${Num.fmt(bonusRatio, 4)} + ${Num.fmt(r, 4)}) = ${Num.fmt(rawAdj, 2)}`);
      if (rightsRatio > 0) {
        rightPerNew = r > 0 ? rawAdj - issuePrice : 0;
        rightPerOld = rightPerNew * rightsRatio;
        rightsPerNewShare = 1 / rightsRatio;
        if (r > 0) S.step("Giá trị quyền trên 1 CP mới = P_adj − P_R = {a} đ; trên 1 CP cũ = × r = {b} đ; cần {k} quyền để mua 1 CP mới.", {
          a: Num.fmt(rightPerNew, 2), b: Num.fmt(rightPerOld, 2), k: Num.fmt(rightsPerNewShare, 4),
        });
      }
    }

    const tick = PriceRule.tick(rawAdj, exch, kind);
    const roundedAdj = Math.max(tick, roundHalfUp(rawAdj / tick) * tick);
    const refForLimits = roundToTick ? roundedAdj : rawAdj;
    const lim = PriceRule.limits(refForLimits, exch, false, kind);
    S.step(
      roundToTick
        ? "Bước giá vùng điều chỉnh trên {ex}: {t} đ ⇒ giá làm tròn về bước gần nhất = {r} đ; biên độ ±{b} ⇒ Trần {c} đ / Sàn {fl} đ."
        : "Tắt làm tròn bước giá trên {ex} (bước {t} đ): dùng giá thô {r} đ với biên độ ±{b} ⇒ Trần {c} đ / Sàn {fl} đ.",
      { ex: exch, t: Num.fmt(tick, 0), r: Num.fmt(refForLimits, roundToTick ? 0 : 2), b: Num.pct(lim.b, 0), c: Num.fmt(lim.ceil, 0), fl: Num.fmt(lim.floor, 0) }
    );

    let dates = null;
    if (p.recordDate != null && String(p.recordDate).trim() !== "") {
      const recJd = toJd(p.recordDate);
      if (!Number.isInteger(recJd)) return { error: T("Ngày ĐKCC chưa đúng định dạng dd/mm/yyyy."), badField: "recordDate" };
      const recInfo = TradingDays.isTradingDay(recJd);
      if (recInfo && !recInfo.ok) warnings.push(T("Ngày ĐKCC {d} rơi vào ngày nghỉ ({reason}).", { d: toVn(recJd), reason: T(recInfo.label || "Ngày nghỉ") }));
      const lastCumJd = TradingDays.addTradingDays(recJd, -2);
      const exDateJd = lastCumJd ? TradingDays.addTradingDays(lastCumJd, 1) : null;
      dates = { recordJd: recJd, lastCumJd, exDateJd };
      if (exDateJd) {
        S.step("Từ ngày ĐKCC {rc} (chu kỳ T+2): ngày GD cuối cùng hưởng quyền = {lc}; ngày GDKHQ = {ex}.", {
          rc: toVn(recJd), lc: toVn(lastCumJd), ex: toVn(exDateJd),
        });
      }
    }

    let entitlement = null;
    if (mode === "rights" && p.heldQty != null && p.heldQty !== "") {
      if (!Number.isFinite(p.heldQty) || p.heldQty <= 0 || !Number.isInteger(p.heldQty)) {
        return { error: T("Số CP nắm giữ tại ngày ĐKCC phải là số nguyên dương."), badField: "heldQty" };
      }
      const q = p.heldQty, cashGross = q * (p.cashDiv ?? 0), cashTax = roundHalfUp(cashGross * 0.05), cashNet = cashGross - cashTax;
      const newStockExact = q * ((p.stockDiv ?? 0) + (p.bonusRatio ?? 0));
      const newStockInt = Math.floor(newStockExact + 1e-9);
      const newStockFrac = Math.max(0, newStockExact - newStockInt);
      const buyRightsExact = q * (p.rightsRatio ?? 0);
      const buyRightsInt = Math.floor(buyRightsExact + 1e-9);
      const buyPay = buyRightsInt * (p.issuePrice ?? 0);
      entitlement = { heldQty: q, cashGross, cashTax, cashNet, newStockInt, newStockFrac, buyRightsInt, buyPay };
      S.step("Với {q} CP tại ngày ĐKCC: cổ tức tiền sau thuế 5% = {cn} đ; nhận {ns} CP mới (lẻ {fr}); quyền mua {br} CP cần nộp {bp} đ.", {
        q: Num.fmt(q, 0), cn: Num.fmt(cashNet, 0), ns: Num.fmt(newStockInt, 0), fr: Num.fmt(newStockFrac, 4), br: Num.fmt(buyRightsInt, 0), bp: Num.fmt(buyPay, 0),
      });
    }

    return {
      value: { rawAdj, roundedAdj, refForLimits, tick, limits: lim, rightPerNew, rightPerOld, rightsPerNewShare, dates, entitlement },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  function priceLimits(p) {
    const exch = p.exch === "HNX" || p.exch === "UPCOM" ? p.exch : "HOSE";
    const kind = p.kind === "etf" ? "etf" : "stock";
    const firstDay = Boolean(p.firstDay);
    const putthrough = p.orderMethod === "putthrough";
    const ref = p.ref;
    if (!Number.isFinite(ref) || ref <= 0) return { error: T("Giá tham chiếu phải lớn hơn 0."), badField: "ref" };

    const S = makeStepBuf();
    const l = PriceRule.limits(ref, exch, firstDay, kind);
    const refTick = PriceRule.tick(ref, exch, kind);
    const ceilTick = PriceRule.tick(l.rawC, exch, kind);
    const floorTick = PriceRule.tick(l.rawF, exch, kind);
    S.step("Sàn {ex} ({k}, {ses}): biên độ ±{b}; bước giá tại giá tham chiếu = {t} đ.", {
      ex: exch,
      k: kind === "etf" ? T("ETF / CW") : T("Cổ phiếu / CCQ đóng"),
      ses: firstDay ? T("ngày GD đầu tiên / nghỉ > 25 phiên") : T("phiên thường"),
      b: Num.pct(l.b, 0), t: Num.fmt(refTick, 0),
    });
    S.raw(`${Num.fmt(ref, 2)} × (1 + ${Num.pct(l.b, 0)}) = ${Num.fmt(l.rawC, 2)} → ${T("làm tròn xuống bước")} ${Num.fmt(ceilTick, 0)} = ${Num.fmt(l.ceil, 0)}`);
    S.raw(`${Num.fmt(ref, 2)} × (1 − ${Num.pct(l.b, 0)}) = ${Num.fmt(l.rawF, 2)} → ${T("làm tròn lên bước")} ${Num.fmt(floorTick, 0)} = ${Num.fmt(l.floor, 0)}`);

    let check = null;
    if (p.orderPrice != null && p.orderPrice !== "") {
      const op = p.orderPrice;
      if (!Number.isFinite(op) || op <= 0) return { error: T("Giá đặt kiểm tra phải lớn hơn 0."), badField: "orderPrice" };
      const inBand = op >= l.floor - 1e-9 && op <= l.ceil + 1e-9;
      const opTick = putthrough ? 1 : PriceRule.tick(op, exch, kind);
      const tickOk = putthrough ? Math.abs(op - Math.round(op)) < 1e-6 : PriceRule.onTick(op, exch, kind);
      const nearDown = Math.max(l.floor, PriceRule.down(op, opTick));
      const nearUp = Math.min(l.ceil, PriceRule.up(op, opTick));
      check = { orderPrice: op, inBand, tickOk, opTick, nearDown, nearUp };
      if (!inBand) {
        return {
          error: T("Giá đặt {p} đ nằm ngoài biên độ trần/sàn [{fl} – {ce}] đ.", { p: Num.fmt(op, 0), fl: Num.fmt(l.floor, 0), ce: Num.fmt(l.ceil, 0) }),
          badField: "orderPrice",
        };
      }
      if (!tickOk) {
        return {
          error: T("Giá đặt {p} đ sai bước giá {t} đ (gợi ý gần nhất: {dn} đ hoặc {up} đ).", {
            p: Num.fmt(op, 0), t: Num.fmt(opTick, 0), dn: Num.fmt(nearDown, 0), up: Num.fmt(nearUp, 0),
          }),
          badField: "orderPrice",
        };
      }
      S.step("Kiểm tra giá đặt {p} đ ({m}, bước {t} đ): hợp lệ trong biên độ [{fl} – {ce}] đ.", {
        p: Num.fmt(op, 0), m: putthrough ? T("thỏa thuận") : T("khớp lệnh"), t: Num.fmt(opTick, 0),
        fl: Num.fmt(l.floor, 0), ce: Num.fmt(l.ceil, 0),
      });
    }

    return {
      value: { ...l, ref, exch, kind, refTick, ceilTick, floorTick, check },
      steps: S.steps, formula: S.formula, warnings: [], error: null,
    };
  }

  function marginAnalysis(p) {
    const qty = p.quantity, buyPrice = p.buyPrice, curPrice = p.currentPrice;
    const imr = p.imr, mmr = p.mmr, forceSell = p.forceSell;
    const debtMode = p.debtMode === "manual" ? "manual" : "auto";
    const cashBalance = p.cashBalance ?? 0;
    const ceilingPrice = p.ceilingPrice;
    const loanRatio = p.loanRatio;

    if (!Number.isFinite(qty) || qty <= 0) return { error: T("Số cổ phiếu phải lớn hơn 0."), badField: "quantity" };
    if (debtMode === "auto" && (!Number.isFinite(buyPrice) || buyPrice <= 0)) return { error: T("Giá mua phải lớn hơn 0."), badField: "buyPrice" };
    if (!Number.isFinite(curPrice) || curPrice <= 0) return { error: T("Giá hiện tại phải lớn hơn 0."), badField: "currentPrice" };
    if (!Number.isFinite(imr) || imr <= 0 || imr >= 1) return { error: T("Tỷ lệ ký quỹ ban đầu (IMR) phải trong khoảng (0%, 100%)."), badField: "imr" };
    if (!Number.isFinite(mmr) || mmr <= 0 || mmr >= 1) return { error: T("Tỷ lệ ký quỹ duy trì (MMR) phải trong khoảng (0%, 100%)."), badField: "mmr" };
    if (!Number.isFinite(forceSell) || forceSell <= 0 || forceSell >= 1) return { error: T("Ngưỡng xử lý (Force sell) phải trong khoảng (0%, 100%)."), badField: "forceSell" };
    if (mmr > imr) return { error: T("Tỷ lệ ký quỹ duy trì (MMR) không được lớn hơn ký quỹ ban đầu (IMR)."), badField: "mmr" };
    if (forceSell >= mmr) return { error: T("Ngưỡng Force sell phải nhỏ hơn tỷ lệ ký quỹ duy trì (MMR)."), badField: "forceSell" };
    if (!Number.isFinite(cashBalance) || cashBalance < 0) return { error: T("Tiền mặt hiện có phải lớn hơn hoặc bằng 0."), badField: "cashBalance" };
    if (ceilingPrice != null && ceilingPrice !== "" && (!Number.isFinite(ceilingPrice) || ceilingPrice <= 0)) {
      return { error: T("Giá chặn định giá phải lớn hơn 0."), badField: "ceilingPrice" };
    }
    if (loanRatio != null && loanRatio !== "" && (!Number.isFinite(loanRatio) || loanRatio < 0 || loanRatio > 1)) {
      return { error: T("Tỷ lệ cho vay tối đa phải từ 0% đến 100%."), badField: "loanRatio" };
    }

    const debt = debtMode === "manual" ? p.debt : qty * buyPrice * (1 - imr);
    if (!Number.isFinite(debt) || debt < 0) return { error: T("Dư nợ ký quỹ phải lớn hơn hoặc bằng 0."), badField: "debt" };

    const warnings = [];
    if (imr < 0.5) warnings.push(T("IMR ({x}) thấp hơn mức sàn pháp lý 50% theo QĐ 87/QĐ-UBCK.", { x: Num.pct(imr, 2) }));
    if (mmr < 0.3) warnings.push(T("MMR ({x}) thấp hơn mức sàn pháp lý 30% theo QĐ 87/QĐ-UBCK.", { x: Num.pct(mmr, 2) }));

    const S = makeStepBuf();
    const mv = qty * curPrice;
    const netDebt = Math.max(0, debt - cashBalance);
    const equity = mv + cashBalance - debt;
    const ratio = mv > 0 ? equity / mv : 0;
    const excessMargin = equity - mv * imr;
    const buyingPower = excessMargin > 0 ? excessMargin / imr : 0;

    const callPrice = netDebt > 0 ? netDebt / (qty * (1 - mmr)) : 0;
    const forcePrice = netDebt > 0 ? netDebt / (qty * (1 - forceSell)) : 0;

    // Variant 1: cash top-up reduces debt (V unchanged); Variant 2: cash adds to total asset V + ΔC.
    const topUpPayDebt = ratio < mmr ? Math.max(0, mmr * mv - equity) : 0;
    const topUpAddAsset = ratio < mmr ? Math.max(0, (mmr * mv - equity) / (1 - mmr)) : 0;
    const sellValueRestore = ratio < mmr ? Math.max(0, mv - equity / mmr) : 0;
    const sellSharesRestore = sellValueRestore > 0 ? Math.ceil(sellValueRestore / curPrice - 1e-9) : 0;

    const status = ratio < forceSell ? "force" : ratio < mmr ? "call" : "safe";

    const effLoanRatio = Number.isFinite(loanRatio) ? loanRatio : 1 - imr;
    const valPrice = Number.isFinite(ceilingPrice) && ceilingPrice > 0 ? Math.min(curPrice, ceilingPrice) : curPrice;
    const convertedAssets = cashBalance + qty * valPrice * effLoanRatio;
    const rtt = debt > 0 ? convertedAssets / debt : Infinity;

    if (debtMode === "auto") {
      S.step("Dư nợ vay ban đầu = {q} × {p0} × (1 − {im}) = {d} đ.", {
        q: Num.fmt(qty, 0), p0: Num.fmt(buyPrice, 0), im: Num.pct(imr, 2), d: Num.fmt(debt, 0),
      });
    }
    S.step("Tại giá hiện tại {p} đ: Thị giá V = {mv} đ; Tài sản thực có E = {eq} đ; Tỷ lệ thực tế m = E / V = {r}.", {
      p: Num.fmt(curPrice, 0), mv: Num.fmt(mv, 0), eq: Num.fmt(equity, 0), r: Num.pct(ratio, 4),
    });
    S.step("Ngưỡng giá Call (m = {mm}): P_call = {pc} đ; Ngưỡng giá Force sell (m = {fs}): P_force = {pf} đ.", {
      mm: Num.pct(mmr, 2), pc: Num.fmt(callPrice, 2), fs: Num.pct(forceSell, 2), pf: Num.fmt(forcePrice, 2),
    });
    if (ratio < mmr) {
      S.step("Tài khoản dưới ngưỡng duy trì {mm}: nộp tiền trả nợ = {c1} đ (hoặc nộp cộng tổng tài sản = {c2} đ), hoặc bán tối thiểu {sh} CP ({sv} đ).", {
        mm: Num.pct(mmr, 2), c1: Num.fmt(topUpPayDebt, 0), c2: Num.fmt(topUpAddAsset, 0),
        sh: Num.fmt(sellSharesRestore, 0), sv: Num.fmt(sellValueRestore, 0),
      });
    } else {
      S.step("Tài khoản an toàn (m ≥ {mm}); Dư ký quỹ = {ex} đ ⇒ Sức mua bổ sung tối đa = {bp} đ.", {
        mm: Num.pct(mmr, 2), ex: Num.fmt(excessMargin, 0), bp: Num.fmt(buyingPower, 0),
      });
    }
    if (debt > 0) {
      S.step("Tỷ lệ tài khoản quy đổi Rtt = (Tiền mặt + KL × min(Giá, Giá chặn) × Tỷ lệ vay) / Dư nợ = {ca} / {d} = {rtt}.", {
        ca: Num.fmt(convertedAssets, 0), d: Num.fmt(debt, 0), rtt: Num.pct(rtt, 2),
      });
    }

    const scenarios = [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2].map(chg => {
      const sp = Math.max(100, roundHalfUp(curPrice * (1 + chg)));
      const smv = qty * sp, seq = smv + cashBalance - debt, sr = smv > 0 ? seq / smv : 0;
      const st = sr < forceSell ? "force" : sr < mmr ? "call" : "safe";
      return { chg, price: sp, mv: smv, equity: seq, ratio: sr, status: st };
    });

    return {
      value: {
        mv, debt, cashBalance, equity, ratio, excessMargin, buyingPower,
        callPrice, forcePrice, topUpPayDebt, topUpAddAsset, sellValueRestore, sellSharesRestore,
        status, convertedAssets, rtt, valPrice, effLoanRatio, scenarios,
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  function dividendCalc(p) {
    const qty = p.quantity;
    const par = p.par ?? 10000;
    const cashMode = p.cashMode === "vnd" ? "vnd" : "pct";
    const cashRate = p.cashRate ?? 0;
    const cashPerShareIn = p.cashPerShare ?? 0;
    const taxRate = p.taxRate ?? 0.05;
    const stockRatio = p.stockRatio ?? 0;
    const marketPrice = p.marketPrice;

    if (!Number.isFinite(qty) || qty <= 0) return { error: T("Số cổ phiếu nắm giữ phải lớn hơn 0."), badField: "quantity" };
    if (!Number.isFinite(par) || par <= 0) return { error: T("Mệnh giá phải lớn hơn 0."), badField: "par" };
    if (cashMode === "pct" && (!Number.isFinite(cashRate) || cashRate < 0)) return { error: T("Tỷ lệ cổ tức tiền phải lớn hơn hoặc bằng 0."), badField: "cashRate" };
    if (cashMode === "vnd" && (!Number.isFinite(cashPerShareIn) || cashPerShareIn < 0)) return { error: T("Cổ tức tiền / CP phải lớn hơn hoặc bằng 0."), badField: "cashPerShare" };
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 0.5) return { error: T("Thuế suất cổ tức phải từ 0% đến 50%."), badField: "taxRate" };
    if (!Number.isFinite(stockRatio) || stockRatio < 0) return { error: T("Tỷ lệ cổ tức bằng cổ phiếu phải lớn hơn hoặc bằng 0."), badField: "stockRatio" };
    if (marketPrice != null && marketPrice !== "" && (!Number.isFinite(marketPrice) || marketPrice <= 0)) {
      return { error: T("Giá thị trường phải lớn hơn 0."), badField: "marketPrice" };
    }

    const S = makeStepBuf();
    const warnings = [];
    const cashPerShare = cashMode === "pct" ? par * cashRate : cashPerShareIn;
    const grossCash = qty * cashPerShare;
    const taxCash = roundHalfUp(grossCash * taxRate);
    const netCash = grossCash - taxCash;
    const grossYield = Number.isFinite(marketPrice) && marketPrice > 0 ? cashPerShare / marketPrice : null;
    const netYield = Number.isFinite(marketPrice) && marketPrice > 0 ? (cashPerShare * (1 - taxRate)) / marketPrice : null;

    S.step("Cổ tức tiền / CP = {cps} đ ⇒ Trước thuế = {q} × {cps} = {g} đ.", {
      cps: Num.fmt(cashPerShare, 2), q: Num.fmt(qty, 0), g: Num.fmt(grossCash, 0),
    });
    S.step("Thuế TNCN khấu trừ tại nguồn ({r}) = {tx} đ ⇒ Tiền thực nhận = {n} đ.", {
      r: Num.pct(taxRate, 2), tx: Num.fmt(taxCash, 0), n: Num.fmt(netCash, 0),
    });
    if (grossYield != null) {
      S.step("Tỷ suất cổ tức tại thị giá {mp} đ: trước thuế = {gy}, sau thuế = {ny}.", {
        mp: Num.fmt(marketPrice, 0), gy: Num.pct(grossYield, 2), ny: Num.pct(netYield, 2),
      });
    }

    const stockExact = qty * stockRatio;
    const stockNewInt = Math.floor(stockExact + 1e-9);
    const stockFrac = Math.max(0, stockExact - stockNewInt);
    if (stockRatio > 0) {
      S.step("Cổ tức bằng cổ phiếu ({sr}): {q} × {sr} = {ex} ⇒ nhận {ni} CP mới, phần lẻ {fr} CP.", {
        sr: Num.pct(stockRatio, 2), q: Num.fmt(qty, 0), ex: Num.fmt(stockExact, 4), ni: Num.fmt(stockNewInt, 0), fr: Num.fmt(stockFrac, 4),
      });
      if (stockNewInt > 0) warnings.push(T("Cổ tức bằng cổ phiếu chưa nộp thuế khi nhận. Khi bán {q} CP này, ngoài 0,1% thuế chuyển nhượng phải nộp thêm {r} thuế đầu tư vốn tính trên mệnh giá, khoảng {x} đ (NĐ 253/2026/NĐ-CP Điều 52 khoản 4).", {
        q: Num.fmt(stockNewInt, 0), r: Num.pct(taxRate, 2), x: Num.fmt(roundHalfUp(stockNewInt * Math.min(par, marketPrice || par) * taxRate), 0),
      }));
    }

    return {
      value: { cashPerShare, grossCash, taxCash, netCash, grossYield, netYield, stockNewInt, stockFrac },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  return { exRights, priceLimits, marginAnalysis, dividendCalc };
})();
