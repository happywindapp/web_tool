// Pure JS equity engine (part 1): trading fees/taxes + T+n settlement date + Weighted Average Cost (WAC) & P&L.
const EquityFeesWac = (() => {
  const EXCHANGE_FEE_RATE = Object.freeze({
    HOSE: 0.00027,
    HNX: 0.00027,
    UPCOM: 0.00018,
    ETF_CW: 0.00018,
  });
  const PAR_VALUE = 10000; // par of listed shares, the base of the 5% tax on stock dividends
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
  const pad2 = n => String(n).padStart(2, "0");

  // Standard financial half-up rounding to integer VND.
  const roundHalfUp = x => (x >= 0 ? Math.floor(x + 0.5 + 1e-12) : -Math.floor(-x + 0.5 + 1e-12));

  function toJd(raw) {
    if (Number.isInteger(raw)) return raw >= MIN_JD && raw <= MAX_JD ? raw : NaN;
    const s = String(raw ?? "").trim();
    if (!s) return NaN;
    let d, m, y;
    let hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (hit) { d = +hit[1]; m = +hit[2]; y = +hit[3]; }
    else {
      hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!hit) return NaN;
      y = +hit[1]; m = +hit[2]; d = +hit[3];
    }
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR || !LunarCal.validSolar(d, m, y)) return NaN;
    return LunarCal.jdFromDate(d, m, y);
  }

  function toVn(jd) {
    if (!Number.isInteger(jd)) return "";
    const s = LunarCal.jdToDate(jd);
    return `${pad2(s.d)}/${pad2(s.m)}/${s.y}`;
  }

  function toIso(jd) {
    if (!Number.isInteger(jd)) return "";
    const s = LunarCal.jdToDate(jd);
    return `${s.y}-${pad2(s.m)}-${pad2(s.d)}`;
  }

  function makeStepBuf() {
    const steps = [], formula = [];
    return {
      steps, formula,
      step: (vi, params) => { steps.push(T(vi, params)); formula.push(false); },
      raw: s => { steps.push(s); formula.push(true); },
    };
  }

  function exchangeKind(market) {
    if (market === "ETF_CW") return { exch: "HOSE", kind: "etf" };
    if (market === "HNX" || market === "UPCOM") return { exch: market, kind: "stock" };
    return { exch: "HOSE", kind: "stock" };
  }

  // An all-in broker fee never costs less than the exchange fee inside it.
  function sideBreakdown(gross, brokerFeeRate, exchangeFeeRate, includeExchangeInBroker, otherFee, sellTaxRate, isSell) {
    const exchangeFee = roundHalfUp(gross * exchangeFeeRate);
    const brokerFee = roundHalfUp(gross * brokerFeeRate);
    const tradeFee = includeExchangeInBroker ? Math.max(brokerFee, exchangeFee) : brokerFee + exchangeFee;
    const totalFee = tradeFee + roundHalfUp(otherFee);
    const tax = isSell ? roundHalfUp(gross * sellTaxRate) : 0;
    const effRate = includeExchangeInBroker ? Math.max(brokerFeeRate, exchangeFeeRate) : brokerFeeRate + exchangeFeeRate;
    return { gross, exchangeFee, brokerFee, tradeFee, otherFee: roundHalfUp(otherFee), totalFee, tax, effRate };
  }

  // For calculators without a market field: the fee stays as typed, with a warning when it is below every exchange fee.
  const lowFeeWarnings = rate => (rate < EXCHANGE_FEE_RATE.UPCOM - 1e-9
    ? [T("Phí {b} thấp hơn phí giao dịch Sở mà CTCK vẫn thu hộ (0,027% với HOSE/HNX; 0,018% với UPCoM, ETF, CW). Hãy nhập tổng phí thực trả.", { b: Num.pct(rate, 3) })]
    : []);

  function tradeFee(p) {
    const mode = p.mode === "sell" ? "sell" : p.mode === "roundtrip" ? "roundtrip" : "buy";
    const market = Object.prototype.hasOwnProperty.call(EXCHANGE_FEE_RATE, p.market) ? p.market : "HOSE";
    const qty = p.quantity;
    const buyPrice = p.buyPrice;
    const sellPrice = p.sellPrice;
    const brokerFeeRate = p.brokerFeeRate;
    const sellTaxRate = p.sellTaxRate ?? 0.001;
    const otherFee = p.otherFee ?? 0;
    const includeExchangeInBroker = p.includeExchangeInBroker !== false;
    const tPlus = p.tPlus ?? 2;

    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Khối lượng cổ phiếu phải là số nguyên dương."), badField: "quantity" };
    if ((mode === "buy" || mode === "roundtrip") && (!Number.isFinite(buyPrice) || buyPrice <= 0)) return { error: T("Giá mua phải lớn hơn 0."), badField: "buyPrice" };
    if ((mode === "sell" || mode === "roundtrip") && (!Number.isFinite(sellPrice) || sellPrice <= 0)) return { error: T("Giá bán phải lớn hơn 0."), badField: "sellPrice" };
    if (!Number.isFinite(brokerFeeRate) || brokerFeeRate < 0 || brokerFeeRate > 0.1) return { error: T("Tỷ lệ phí môi giới phải từ 0% đến 10%."), badField: "brokerFeeRate" };
    if (!Number.isFinite(sellTaxRate) || sellTaxRate < 0 || sellTaxRate > 0.1) return { error: T("Thuế suất bán phải từ 0% đến 10%."), badField: "sellTaxRate" };
    if (!Number.isFinite(otherFee) || otherFee < 0) return { error: T("Phí khác phải lớn hơn hoặc bằng 0."), badField: "otherFee" };
    if (!Number.isInteger(tPlus) || tPlus < 0 || tPlus > 10) return { error: T("Chu kỳ thanh toán T+n phải là số nguyên từ 0 đến 10."), badField: "tPlus" };

    const exRate = EXCHANGE_FEE_RATE[market], belowExchange = includeExchangeInBroker && brokerFeeRate < exRate - 1e-9;
    const warnings = [];
    if (qty < 100) warnings.push(T("Khối lượng {q} cổ phiếu thuộc lô lẻ (1–99 CP).", { q: Num.fmt(qty, 0) }));
    else if (qty % 100 !== 0) warnings.push(T("Khối lượng {q} cổ phiếu không chia hết cho lô chẵn 100 CP.", { q: Num.fmt(qty, 0) }));
    if (belowExchange) {
      warnings.push(T("Phí môi giới ({b}) thấp hơn phí giao dịch Sở ({e}): đang tính theo phí Sở, vì CTCK vẫn phải nộp khoản này cho Sở.", { b: Num.pct(brokerFeeRate, 4), e: Num.pct(exRate, 4) }));
    }

    const { exch, kind } = exchangeKind(market);
    if ((mode === "buy" || mode === "roundtrip") && !PriceRule.onTick(buyPrice, exch, kind)) {
      warnings.push(T("Giá mua {p} đ không khớp bước giá khớp lệnh ({t} đ); chỉ áp dụng nếu là giao dịch thỏa thuận.", { p: Num.fmt(buyPrice, 0), t: Num.fmt(PriceRule.tick(buyPrice, exch, kind), 0) }));
    }
    if ((mode === "sell" || mode === "roundtrip") && !PriceRule.onTick(sellPrice, exch, kind)) {
      warnings.push(T("Giá bán {p} đ không khớp bước giá khớp lệnh ({t} đ); chỉ áp dụng nếu là giao dịch thỏa thuận.", { p: Num.fmt(sellPrice, 0), t: Num.fmt(PriceRule.tick(sellPrice, exch, kind), 0) }));
    }

    let tradeJd = null, settleJd = null, tradeInfo = null, settleInfo = null;
    if (p.tradeDate != null && String(p.tradeDate).trim() !== "") {
      tradeJd = toJd(p.tradeDate);
      if (!Number.isInteger(tradeJd)) return { error: T("Ngày giao dịch chưa đúng định dạng dd/mm/yyyy."), badField: "tradeDate" };
      tradeInfo = TradingDays.isTradingDay(tradeJd);
      if (tradeInfo && !tradeInfo.ok) {
        warnings.push(T("Ngày giao dịch {d} rơi vào ngày nghỉ ({reason}).", { d: toVn(tradeJd), reason: T(tradeInfo.label || "Ngày nghỉ") }));
      }
      settleJd = TradingDays.addTradingDays(tradeJd, tPlus);
      settleInfo = settleJd ? TradingDays.isTradingDay(settleJd) : null;
      if (settleInfo && settleInfo.estimated) {
        warnings.push(T("Năm của ngày thanh toán {d} nằm ngoài bảng nghỉ chính thức 2025–2027 (lịch dự kiến*).", { d: toVn(settleJd) }));
      }
    }

    const S = makeStepBuf();
    const out = { mode, market, quantity: qty, exchangeFeeRate: exRate, tradeJd, settleJd, tPlus };
    S.step("Phí Sở quy định cho {m} là {r} (QĐ 1541/QĐ-BTC); {note}", {
      m: market, r: Num.pct(exRate, 4),
      note: !includeExchangeInBroker ? T("tính cộng thêm ngoài phí môi giới.") : belowExchange ? T("cao hơn phí môi giới nên dùng mức này.") : T("đã nằm trong phí môi giới CTCK."),
    });

    if (mode === "buy" || mode === "roundtrip") {
      const gross = qty * buyPrice;
      const b = sideBreakdown(gross, brokerFeeRate, exRate, includeExchangeInBroker, otherFee, 0, false);
      const totalPay = gross + b.totalFee;
      const denom = 1 - b.effRate - sellTaxRate;
      const breakeven = denom > 0 ? (totalPay + roundHalfUp(otherFee)) / (qty * denom) : NaN;
      out.buy = { ...b, price: buyPrice, net: totalPay, breakeven };
      S.step("Chiều mua: Giá trị = {q} × {p} = {g} đ; Phí GD = {f} đ (trong đó phí Sở = {e} đ){o}; Tổng tiền trả = {n} đ.", {
        q: Num.fmt(qty, 0), p: Num.fmt(buyPrice, 0), g: Num.fmt(gross, 0), f: Num.fmt(b.tradeFee, 0),
        e: Num.fmt(b.exchangeFee, 0), o: b.otherFee ? T(" + phí khác {x} đ", { x: Num.fmt(b.otherFee, 0) }) : "",
        n: Num.fmt(totalPay, 0),
      });
      if (Number.isFinite(breakeven)) {
        S.step("Giá bán hoà vốn ước tính (cùng biểu phí + thuế bán {t}) = {be} đ/CP.", { t: Num.pct(sellTaxRate, 2), be: Num.fmt(breakeven, 2) });
      }
    }

    if (mode === "sell" || mode === "roundtrip") {
      const gross = qty * sellPrice;
      const s = sideBreakdown(gross, brokerFeeRate, exRate, includeExchangeInBroker, otherFee, sellTaxRate, true);
      const totalReceive = gross - s.totalFee - s.tax;
      out.sell = { ...s, price: sellPrice, net: totalReceive };
      S.step("Chiều bán: Giá trị = {q} × {p} = {g} đ; Phí GD = {f} đ (phí Sở = {e} đ){o}; Thuế TNCN bán ({t}) = {tx} đ; Tiền thực nhận = {n} đ.", {
        q: Num.fmt(qty, 0), p: Num.fmt(sellPrice, 0), g: Num.fmt(gross, 0), f: Num.fmt(s.tradeFee, 0),
        e: Num.fmt(s.exchangeFee, 0), o: s.otherFee ? T(" + phí khác {x} đ", { x: Num.fmt(s.otherFee, 0) }) : "",
        t: Num.pct(sellTaxRate, 2), tx: Num.fmt(s.tax, 0), n: Num.fmt(totalReceive, 0),
      });
    }

    if (mode === "roundtrip") {
      const netProfit = out.sell.net - out.buy.net;
      const returnPct = out.buy.net > 0 ? netProfit / out.buy.net : NaN;
      const totalCosts = out.buy.totalFee + out.sell.totalFee + out.sell.tax;
      out.roundtrip = { netProfit, returnPct, totalCosts };
      S.step("Lãi / lỗ ròng = {s} − {b} = {pl} đ ({pct}); Tổng phí & thuế cả vòng = {c} đ.", {
        s: Num.fmt(out.sell.net, 0), b: Num.fmt(out.buy.net, 0), pl: Num.fmt(netProfit, 0),
        pct: Num.pct(returnPct, 4), c: Num.fmt(totalCosts, 0),
      });
    }

    if (settleJd) {
      S.step("Ngày thanh toán T+{n}: từ {td} → {sd} (hoàn tất 11h00–11h30, phân bổ trước 13h00 chiều T+{n} theo QĐ 109/QĐ-VSD).", {
        n: tPlus, td: toVn(tradeJd), sd: toVn(settleJd),
      });
    }

    return { value: out, steps: S.steps, formula: S.formula, warnings, error: null };
  }

  function normalizeSide(raw, b = "BUY") {
    const k = String(raw || "").trim().toUpperCase();
    if (k === "B") return b;
    if (k === "BUY" || k === "MUA" || k === "M") return "BUY";
    if (k === "SELL" || k === "S" || k === "BAN" || k === "BÁN") return "SELL";
    if (k === "DIV_CASH" || k === "CASH" || k === "CT_TIEN") return "DIV_CASH";
    if (k === "DIV_STOCK" || k === "STOCK" || k === "BONUS" || k === "CT_CP") return "DIV_STOCK";
    if (k === "RIGHTS" || k === "QUYEN" || k === "PHT") return "RIGHTS";
    return null;
  }

  // The date is optional, a stock dividend has no price, and a last cell in % is the fee.
  function columnsNeeded(cells) {
    const at = normalizeSide(cells[0]) ? 0 : 1;
    return normalizeSide(cells[at]) === "DIV_STOCK" ? at + 2 : at + 3 + (/%$/.test(cells[cells.length - 1]) ? 1 : 0);
  }

  // Parses multi-line trades: "date, BUY|SELL|DIV_CASH|DIV_STOCK|RIGHTS, qty, price[, fee %]". Header lines are skipped.
  function parseTradesText(text) {
    const tbl = PasteTable.read(text, { min: columnsNeeded, max: 5 });
    const trades = [];
    for (const r of tbl.rows) if (normalizeSide(r.cells[0])) r.cells.unshift("");
    const letterB = PasteTable.letterB(tbl.rows.map(r => r.cells[1])) || "BUY"; // a list that only sells is impossible
    for (const row of tbl.rows) {
      const i = row.n, [dateStr, sideRaw, qtyRaw, , feeRaw] = row.cells, side = normalizeSide(sideRaw, letterB);
      if (PasteTable.heading(row, 2, 3) && !side && /[a-zA-Z]/.test(dateStr)) continue;
      if (row.problem) return { error: row.problem };
      if (!side) return { error: T("Dòng {i}: chiều giao dịch phải là BUY/SELL hoặc sự kiện quyền (DIV_CASH/DIV_STOCK/RIGHTS).", { i }) };
      let jd = null;
      if (dateStr) {
        jd = toJd(dateStr);
        if (!Number.isInteger(jd)) return { error: T("Dòng {i}: ngày \"{d}\" chưa đúng dd/mm/yyyy hoặc yyyy-mm-dd.", { i, d: dateStr }) };
      }
      const qty = tbl.num(row, 2).value;
      const price = tbl.num(row, 3).value;
      if (side === "DIV_CASH") {
        if (qtyRaw && !Number.isFinite(qty)) return { error: T("Dòng {i}: khối lượng phải là số nguyên dương.", { i }) };
        if (!Number.isFinite(price) || price <= 0) return { error: T("Dòng {i}: cổ tức tiền/CP phải lớn hơn 0.", { i }) };
      } else if (side === "DIV_STOCK") {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Dòng {i}: khối lượng phải là số nguyên dương.", { i }) };
      } else {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Dòng {i}: khối lượng phải là số nguyên dương.", { i }) };
        if (!Number.isFinite(price) || price <= 0) return { error: T("Dòng {i}: đơn giá phải lớn hơn 0.", { i }) };
      }
      let feeRate = null;
      if (feeRaw) {
        const fr = tbl.rate(row, 4);
        if (!fr.pct && fr.value > 1) {
          return { error: T("Dòng {i}: cột phí riêng tính theo %, nên “{s}” là {r}%, cao bất thường. Nếu đúng, hãy ghi “{r}%”. Nếu đó là số tiền phí hoặc phần lẻ của giá, hãy sửa lại dòng này.", { i, s: feeRaw, r: Num.fmt(fr.value, 4) }) };
        }
        // The column is in percent; a bare number under 0.01 can only be a ratio (0.0015 = 0.15%).
        feeRate = fr.pct || fr.value >= 0.01 ? fr.value / 100 : fr.value;
        if (!(feeRate >= 0 && feeRate <= 0.1)) return { error: T("Dòng {i}: tỷ lệ phí không hợp lệ.", { i }) };
      }
      trades.push({ line: i, date: jd ? toVn(jd) : "", jd, side, qty: Number.isFinite(qty) ? qty : 0, price: Number.isFinite(price) ? price : 0, feeRate });
    }
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán.") };
    return { trades, notes: tbl.notes(), error: null };
  }

  // Broker statements often list the newest trade first; same-day trades keep the order they happened in.
  function inDateOrder(list) {
    const jds = list.map(t => t.jd).filter(Number.isInteger), steps = jds.slice(1).map((jd, i) => jd - jds[i]);
    const down = steps.filter(d => d < 0).length;
    if (!down) return { trades: list, notes: [] };
    if (jds.length < list.length) return { trades: list, notes: [T("Có lệnh thiếu ngày nên tool tính theo đúng thứ tự dòng, trong khi ngày của các lệnh chưa tăng dần. Hãy kiểm tra lại thứ tự.")] };
    const base = down > steps.filter(d => d > 0).length ? [...list].reverse() : [...list];
    return { trades: base.sort((a, b) => a.jd - b.jd), notes: [T("Các lệnh đã được xếp lại theo ngày (cũ trước, mới sau) trước khi tính giá vốn.")] };
  }

  function wacAndPnl(p) {
    const defaultFeeRate = p.brokerFeeRate;
    const sellTaxRate = p.sellTaxRate ?? 0.001;
    const divTaxRate = p.divTaxRate ?? 0.05;
    const marketPrice = p.marketPrice;
    const deductEstSellCost = Boolean(p.deductEstSellCost);
    const costMethod = p.costMethod === "fifo" ? "fifo" : "wac";
    if (!Number.isFinite(defaultFeeRate) || defaultFeeRate < 0 || defaultFeeRate > 0.1) {
      return { error: T("Tỷ lệ phí môi giới phải từ 0% đến 10%."), badField: "brokerFeeRate" };
    }
    if (!Number.isFinite(sellTaxRate) || sellTaxRate < 0 || sellTaxRate > 0.1) {
      return { error: T("Thuế suất bán phải từ 0% đến 10%."), badField: "sellTaxRate" };
    }
    if (!Number.isFinite(divTaxRate) || divTaxRate < 0 || divTaxRate > 0.5) {
      return { error: T("Thuế suất cổ tức phải từ 0% đến 50%."), badField: "divTaxRate" };
    }
    if (marketPrice != null && marketPrice !== "" && (!Number.isFinite(marketPrice) || marketPrice <= 0)) {
      return { error: T("Giá thị trường hiện tại phải lớn hơn 0."), badField: "marketPrice" };
    }
    const parsed = Array.isArray(p.trades) ? { trades: p.trades, notes: [] } : parseTradesText(p.tradesText);
    if (parsed.error) return { error: parsed.error, badField: "tradesText" };
    const { trades, notes: orderNotes } = inDateOrder(parsed.trades);
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán."), badField: "tradesText" };

    const S = makeStepBuf();
    const rows = [];
    const lots = []; // FIFO queue: { qty, unitCost }
    let holdQty = 0, totalCost = 0, wac = 0;
    let divShares = 0, divStockTax = 0; // stock-dividend / bonus shares not sold yet, and the 5% tax paid on the sold ones
    let realizedPnl = 0, totalFees = 0, totalTaxes = 0, totalBoughtCost = 0, totalSoldNet = 0, totalDividends = 0;

    for (let idx = 0; idx < trades.length; idx++) {
      const t = trades[idx];
      const feeRate = t.feeRate != null ? t.feeRate : defaultFeeRate;
      if (t.side === "BUY" || t.side === "RIGHTS") {
        const gross = t.qty * t.price;
        const fee = t.side === "RIGHTS" ? 0 : roundHalfUp(gross * feeRate);
        totalFees += fee;
        const cashOut = gross + fee;
        totalBoughtCost += cashOut;
        holdQty += t.qty;
        totalCost += cashOut;
        lots.push({ qty: t.qty, unitCost: cashOut / t.qty });
        wac = holdQty > 0 ? totalCost / holdQty : 0;
        rows.push({
          idx: idx + 1, date: t.date || "", side: t.side, qty: t.qty, price: t.price,
          gross, fee, tax: 0, netCash: -cashOut, holdQty, totalCost, wac, realized: 0,
        });
        S.step("Lệnh #{i} {s} {q} CP @ {p} đ (phí {f} đ): tồn {hq} CP, tổng giá vốn = {tc} đ ⇒ giá vốn BQ = {w} đ/CP.", {
          i: idx + 1, s: t.side === "RIGHTS" ? T("QUYỀN MUA") : T("MUA"), q: Num.fmt(t.qty, 0), p: Num.fmt(t.price, 0),
          f: Num.fmt(fee, 0), hq: Num.fmt(holdQty, 0), tc: Num.fmt(totalCost, 0), w: Num.fmt(wac, 2),
        });
      } else if (t.side === "DIV_STOCK") {
        holdQty += t.qty;
        divShares += t.qty;
        lots.push({ qty: t.qty, unitCost: 0 });
        wac = holdQty > 0 ? totalCost / holdQty : 0;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "DIV_STOCK", qty: t.qty, price: 0,
          gross: 0, fee: 0, tax: 0, netCash: 0, holdQty, totalCost, wac, realized: 0,
        });
        S.step("Sự kiện #{i} CỔ TỨC CP / THƯỞNG +{q} CP: tồn {hq} CP, giá vốn bình quân giảm còn {w} đ/CP.", {
          i: idx + 1, q: Num.fmt(t.qty, 0), hq: Num.fmt(holdQty, 0), w: Num.fmt(wac, 2),
        });
      } else if (t.side === "DIV_CASH") {
        const effQty = t.qty > 0 ? t.qty : holdQty;
        const gross = effQty * t.price;
        const tax = roundHalfUp(gross * divTaxRate);
        const netDiv = gross - tax;
        totalTaxes += tax;
        totalDividends += netDiv;
        realizedPnl += netDiv;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "DIV_CASH", qty: effQty, price: t.price,
          gross, fee: 0, tax, netCash: netDiv, holdQty, totalCost, wac, realized: netDiv,
        });
        S.step("Sự kiện #{i} CỔ TỨC TIỀN {p} đ/CP × {q} CP = {g} đ (thuế {r} = {tx} đ) ⇒ thực nhận +{n} đ.", {
          i: idx + 1, r: Num.pct(divTaxRate, 2), p: Num.fmt(t.price, 0), q: Num.fmt(effQty, 0), g: Num.fmt(gross, 0), tx: Num.fmt(tax, 0), n: Num.fmt(netDiv, 0),
        });
      } else {
        if (t.qty > holdQty) {
          return {
            error: T("Lệnh #{i}: bán {s} CP vượt số đang nắm giữ ({h} CP).", { i: parsed.trades.indexOf(t) + 1, s: Num.fmt(t.qty, 0), h: Num.fmt(holdQty, 0) }),
            badField: "tradesText",
          };
        }
        const gross = t.qty * t.price;
        const fee = roundHalfUp(gross * feeRate);
        totalFees += fee;
        const divSold = Math.min(t.qty, divShares), divBase = Math.min(PAR_VALUE, t.price);
        const divTax = roundHalfUp(divSold * divBase * divTaxRate);
        divShares -= divSold;
        divStockTax += divTax;
        if (divTax > 0) {
          S.step("Thuế đầu tư vốn khi bán {q} CP cổ tức / thưởng = {q} × {p} đ × {r} = {x} đ (NĐ 253/2026/NĐ-CP Điều 52 khoản 4: tính trên mệnh giá, hoặc giá bán nếu thấp hơn; CP cổ tức được tính là bán trước).", {
            q: Num.fmt(divSold, 0), p: Num.fmt(divBase, 0), r: Num.pct(divTaxRate, 2), x: Num.fmt(divTax, 0),
          });
        }
        const tax = roundHalfUp(gross * sellTaxRate) + divTax;
        totalTaxes += tax;
        const netProceeds = gross - fee - tax;
        totalSoldNet += netProceeds;
        let costOfSold = 0;
        if (costMethod === "fifo") {
          let rem = t.qty;
          while (rem > 0 && lots.length) {
            const head = lots[0];
            const take = Math.min(rem, head.qty);
            costOfSold += take * head.unitCost;
            head.qty -= take;
            rem -= take;
            if (head.qty <= 0) lots.shift();
          }
          totalCost = lots.reduce((a, b) => a + b.qty * b.unitCost, 0);
          holdQty -= t.qty;
          wac = holdQty > 0 ? totalCost / holdQty : 0;
        } else {
          costOfSold = t.qty === holdQty ? totalCost : t.qty * wac;
          holdQty -= t.qty;
          totalCost = holdQty === 0 ? 0 : totalCost - costOfSold;
          if (holdQty === 0) wac = 0;
        }
        const pnl = netProceeds - costOfSold;
        realizedPnl += pnl;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "SELL", qty: t.qty, price: t.price,
          gross, fee, tax, netCash: netProceeds, holdQty, totalCost, wac, realized: pnl,
        });
        S.step("Lệnh #{i} BÁN {q} CP @ {p} đ ({m}, phí {f} đ, thuế {tx} đ): thu ròng {net} đ − giá vốn {c} đ = lãi/lỗ {pl} đ; còn {hq} CP (giá vốn {w} đ).", {
          i: idx + 1, q: Num.fmt(t.qty, 0), p: Num.fmt(t.price, 0), m: costMethod.toUpperCase(), f: Num.fmt(fee, 0), tx: Num.fmt(tax, 0),
          net: Num.fmt(netProceeds, 0), c: Num.fmt(costOfSold, 0), pl: Num.fmt(pnl, 0),
          hq: Num.fmt(holdQty, 0), w: Num.fmt(wac, 2),
        });
      }
    }

    const divTaxDue = roundHalfUp(divShares * Math.min(PAR_VALUE, marketPrice || PAR_VALUE) * divTaxRate);
    let marketValue = null, unrealizedPnl = null, estExitCost = 0;
    if (holdQty > 0 && Number.isFinite(marketPrice) && marketPrice > 0) {
      marketValue = holdQty * marketPrice;
      estExitCost = deductEstSellCost ? roundHalfUp(marketValue * defaultFeeRate) + roundHalfUp(marketValue * sellTaxRate) + divTaxDue : 0;
      unrealizedPnl = marketValue - estExitCost - totalCost;
      S.step("Lãi / lỗ chưa thực hiện tại thị giá {mp} đ: {mv} đ{ec} − giá vốn còn lại {tc} đ = {up} đ.", {
        mp: Num.fmt(marketPrice, 0), mv: Num.fmt(marketValue, 0),
        ec: deductEstSellCost ? T(" − phí & thuế bán dự kiến {c} đ", { c: Num.fmt(estExitCost, 0) }) : "",
        tc: Num.fmt(totalCost, 0), up: Num.fmt(unrealizedPnl, 0),
      });
    }
    const totalPnl = realizedPnl + (unrealizedPnl || 0);

    const usedFees = trades.filter(t => t.side === "BUY" || t.side === "SELL").map(t => t.feeRate ?? defaultFeeRate);
    if (deductEstSellCost) usedFees.push(defaultFeeRate);
    const warnings = [...parsed.notes, ...orderNotes, ...lowFeeWarnings(Math.min(...usedFees))];
    if (divTaxDue > 0 && !(deductEstSellCost && marketValue != null)) {
      warnings.push(T("Còn {q} CP cổ tức / thưởng chưa bán: khi bán sẽ nộp thêm {r} thuế đầu tư vốn, khoảng {x} đ, chưa trừ vào lãi / lỗ ở đây.", {
        q: Num.fmt(divShares, 0), r: Num.pct(divTaxRate, 2), x: Num.fmt(divTaxDue, 0),
      }));
    }

    return {
      value: {
        costMethod, rows, holdQty, totalCost, wac, realizedPnl, unrealizedPnl, totalPnl,
        totalDividends, divStockTax, marketValue, estExitCost, totalFees, totalTaxes, totalBoughtCost, totalSoldNet,
      },
      steps: S.steps, formula: S.formula, warnings, error: null,
    };
  }

  return { EXCHANGE_FEE_RATE, roundHalfUp, toJd, toVn, toIso, sideBreakdown, lowFeeWarnings, tradeFee, parseTradesText, wacAndPnl };
})();
