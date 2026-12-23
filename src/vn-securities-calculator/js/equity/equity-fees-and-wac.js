// Pure JS equity engine (part 1): trading fees/taxes + T+n settlement date + Weighted Average Cost (WAC) & P&L.
const EquityFeesWac = (() => {
  const EXCHANGE_FEE_RATE = Object.freeze({
    HOSE: 0.00027,
    HNX: 0.00027,
    UPCOM: 0.00018,
    ETF_CW: 0.00018,
  });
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

  function sideBreakdown(gross, brokerFeeRate, exchangeFeeRate, includeExchangeInBroker, otherFee, sellTaxRate, isSell) {
    const exchangeFee = roundHalfUp(gross * exchangeFeeRate);
    const brokerFee = roundHalfUp(gross * brokerFeeRate);
    const tradeFee = includeExchangeInBroker ? brokerFee : brokerFee + exchangeFee;
    const totalFee = tradeFee + roundHalfUp(otherFee);
    const tax = isSell ? roundHalfUp(gross * sellTaxRate) : 0;
    const effRate = includeExchangeInBroker ? brokerFeeRate : brokerFeeRate + exchangeFeeRate;
    return { gross, exchangeFee, brokerFee, tradeFee, otherFee: roundHalfUp(otherFee), totalFee, tax, effRate };
  }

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

    const exRate = EXCHANGE_FEE_RATE[market];
    const warnings = [];
    if (qty < 100) warnings.push(T("Khối lượng {q} cổ phiếu thuộc lô lẻ (1–99 CP).", { q: Num.fmt(qty, 0) }));
    else if (qty % 100 !== 0) warnings.push(T("Khối lượng {q} cổ phiếu không chia hết cho lô chẵn 100 CP.", { q: Num.fmt(qty, 0) }));
    if (includeExchangeInBroker && brokerFeeRate > 0 && brokerFeeRate < exRate) {
      warnings.push(T("Phí môi giới ({b}) nhỏ hơn phí giao dịch Sở ({e}).", { b: Num.pct(brokerFeeRate, 4), e: Num.pct(exRate, 4) }));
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
      note: includeExchangeInBroker ? T("đã nằm trong phí môi giới CTCK.") : T("tính cộng thêm ngoài phí môi giới."),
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

  function parseCsvCells(line) {
    if (line.includes(";")) return line.split(";").map(s => s.trim());
    if (line.includes("\t")) return line.split("\t").map(s => s.trim());
    if (line.includes(",")) return line.split(",").map(s => s.trim());
    return line.trim().split(/\s+/);
  }

  function normalizeSide(raw) {
    const k = String(raw || "").trim().toUpperCase();
    if (k === "BUY" || k === "B" || k === "MUA" || k === "M") return "BUY";
    if (k === "SELL" || k === "S" || k === "BAN" || k === "BÁN") return "SELL";
    if (k === "DIV_CASH" || k === "CASH" || k === "CT_TIEN") return "DIV_CASH";
    if (k === "DIV_STOCK" || k === "STOCK" || k === "BONUS" || k === "CT_CP") return "DIV_STOCK";
    if (k === "RIGHTS" || k === "QUYEN" || k === "PHT") return "RIGHTS";
    return null;
  }

  // Parses multi-line trades: "date, BUY|SELL|DIV_CASH|DIV_STOCK|RIGHTS, qty, price[, feeRate%]". Header lines are skipped.
  function parseTradesText(text) {
    const lines = String(text ?? "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const trades = [];
    for (let i = 0; i < lines.length; i++) {
      const cells = parseCsvCells(lines[i]);
      if (i === 0 && !normalizeSide(cells[1]) && !normalizeSide(cells[0]) && /[a-zA-Z]/.test(cells[0])) continue;
      let dateStr = "", sideRaw, qtyRaw, priceRaw, feeRaw;
      if (normalizeSide(cells[0])) {
        [sideRaw, qtyRaw, priceRaw, feeRaw] = cells;
      } else {
        [dateStr, sideRaw, qtyRaw, priceRaw, feeRaw] = cells;
      }
      const side = normalizeSide(sideRaw);
      if (!side) return { error: T("Dòng {i}: chiều giao dịch phải là BUY/SELL hoặc sự kiện quyền (DIV_CASH/DIV_STOCK/RIGHTS).", { i: i + 1 }) };
      let jd = null;
      if (dateStr) {
        jd = toJd(dateStr);
        if (!Number.isInteger(jd)) return { error: T("Dòng {i}: ngày \"{d}\" chưa đúng dd/mm/yyyy hoặc yyyy-mm-dd.", { i: i + 1, d: dateStr }) };
      }
      const qty = Num.read(qtyRaw).value;
      const price = Num.read(priceRaw).value;
      if (side === "DIV_CASH") {
        if (!Number.isFinite(price) || price <= 0) return { error: T("Dòng {i}: cổ tức tiền/CP phải lớn hơn 0.", { i: i + 1 }) };
      } else if (side === "DIV_STOCK") {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Dòng {i}: khối lượng phải là số nguyên dương.", { i: i + 1 }) };
      } else {
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { error: T("Dòng {i}: khối lượng phải là số nguyên dương.", { i: i + 1 }) };
        if (!Number.isFinite(price) || price <= 0) return { error: T("Dòng {i}: đơn giá phải lớn hơn 0.", { i: i + 1 }) };
      }
      let feeRate = null;
      if (feeRaw != null && String(feeRaw).trim() !== "") {
        const fr = Num.read(feeRaw);
        if (!Number.isFinite(fr.value) || fr.value < 0) return { error: T("Dòng {i}: tỷ lệ phí không hợp lệ.", { i: i + 1 }) };
        feeRate = fr.pct || fr.value > 0.1 ? fr.value / 100 : fr.value;
      }
      trades.push({ line: i + 1, date: jd ? toVn(jd) : "", jd, side, qty: Number.isFinite(qty) ? qty : 0, price: Number.isFinite(price) ? price : 0, feeRate });
    }
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán.") };
    return { trades, error: null };
  }

  function wacAndPnl(p) {
    const defaultFeeRate = p.brokerFeeRate;
    const sellTaxRate = p.sellTaxRate ?? 0.001;
    const marketPrice = p.marketPrice;
    const deductEstSellCost = Boolean(p.deductEstSellCost);
    const costMethod = p.costMethod === "fifo" ? "fifo" : "wac";
    if (!Number.isFinite(defaultFeeRate) || defaultFeeRate < 0 || defaultFeeRate > 0.1) {
      return { error: T("Tỷ lệ phí môi giới phải từ 0% đến 10%."), badField: "brokerFeeRate" };
    }
    if (!Number.isFinite(sellTaxRate) || sellTaxRate < 0 || sellTaxRate > 0.1) {
      return { error: T("Thuế suất bán phải từ 0% đến 10%."), badField: "sellTaxRate" };
    }
    if (marketPrice != null && marketPrice !== "" && (!Number.isFinite(marketPrice) || marketPrice <= 0)) {
      return { error: T("Giá thị trường hiện tại phải lớn hơn 0."), badField: "marketPrice" };
    }
    const trades = Array.isArray(p.trades) ? p.trades : parseTradesText(p.tradesText).trades;
    if (!Array.isArray(trades)) {
      const parsed = parseTradesText(p.tradesText);
      return { error: parsed.error, badField: "tradesText" };
    }
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán."), badField: "tradesText" };

    const S = makeStepBuf();
    const rows = [];
    const lots = []; // FIFO queue: { qty, unitCost }
    let holdQty = 0, totalCost = 0, wac = 0;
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
        const tax = roundHalfUp(gross * 0.05);
        const netDiv = gross - tax;
        totalTaxes += tax;
        totalDividends += netDiv;
        realizedPnl += netDiv;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "DIV_CASH", qty: effQty, price: t.price,
          gross, fee: 0, tax, netCash: netDiv, holdQty, totalCost, wac, realized: netDiv,
        });
        S.step("Sự kiện #{i} CỔ TỨC TIỀN {p} đ/CP × {q} CP = {g} đ (thuế 5% = {tx} đ) ⇒ thực nhận +{n} đ.", {
          i: idx + 1, p: Num.fmt(t.price, 0), q: Num.fmt(effQty, 0), g: Num.fmt(gross, 0), tx: Num.fmt(tax, 0), n: Num.fmt(netDiv, 0),
        });
      } else {
        if (t.qty > holdQty) {
          return {
            error: T("Lệnh #{i}: bán {s} CP vượt số đang nắm giữ ({h} CP).", { i: idx + 1, s: Num.fmt(t.qty, 0), h: Num.fmt(holdQty, 0) }),
            badField: "tradesText",
          };
        }
        const gross = t.qty * t.price;
        const fee = roundHalfUp(gross * feeRate);
        totalFees += fee;
        const tax = roundHalfUp(gross * sellTaxRate);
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

    let marketValue = null, unrealizedPnl = null, estExitCost = 0;
    if (holdQty > 0 && Number.isFinite(marketPrice) && marketPrice > 0) {
      marketValue = holdQty * marketPrice;
      estExitCost = deductEstSellCost ? roundHalfUp(marketValue * defaultFeeRate) + roundHalfUp(marketValue * sellTaxRate) : 0;
      unrealizedPnl = marketValue - estExitCost - totalCost;
      S.step("Lãi / lỗ chưa thực hiện tại thị giá {mp} đ: {mv} đ{ec} − giá vốn còn lại {tc} đ = {up} đ.", {
        mp: Num.fmt(marketPrice, 0), mv: Num.fmt(marketValue, 0),
        ec: deductEstSellCost ? T(" − phí & thuế bán dự kiến {c} đ", { c: Num.fmt(estExitCost, 0) }) : "",
        tc: Num.fmt(totalCost, 0), up: Num.fmt(unrealizedPnl, 0),
      });
    }
    const totalPnl = realizedPnl + (unrealizedPnl || 0);

    return {
      value: {
        costMethod, rows, holdQty, totalCost, wac, realizedPnl, unrealizedPnl, totalPnl,
        totalDividends, marketValue, estExitCost, totalFees, totalTaxes, totalBoughtCost, totalSoldNet,
      },
      steps: S.steps, formula: S.formula, warnings: [], error: null,
    };
  }

  return { EXCHANGE_FEE_RATE, roundHalfUp, toJd, toVn, toIso, tradeFee, parseTradesText, wacAndPnl };
})();
