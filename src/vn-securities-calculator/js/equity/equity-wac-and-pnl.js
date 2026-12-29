const createEquityWac = ({ roundHalfUp, dividendTax, makeStepBuf, lowFeeWarnings, parseTradesText }) => {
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
    const { trades, notes: orderNotes } = p.preserveOrder ? { trades: parsed.trades, notes: [] } : inDateOrder(parsed.trades);
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán."), badField: "tradesText" };

    const skipSteps = Boolean(p.skipSteps);
    const S = skipSteps ? { steps: [], formula: [], step: () => {}, raw: () => {} } : makeStepBuf();
    const divTaxNotes = [];
    const rows = [];
    const lots = []; // FIFO queue: { qty, unitCost }
    let holdQty = 0, totalCost = 0, wac = 0;
    let divShares = 0, divStockTax = 0; // stock-dividend / bonus shares not sold yet, and the 5% tax paid on the sold ones
    let realizedPnl = 0, totalFees = 0, totalTaxes = 0, totalBoughtCost = 0, totalSoldNet = 0, totalDividends = 0;

    for (let idx = 0; idx < trades.length; idx++) {
      const t = trades[idx];
      const feeRate = t.feeRate != null ? t.feeRate : defaultFeeRate;
      const hasFee = typeof t.fee === "number" && Number.isFinite(t.fee);
      const hasTax = typeof t.tax === "number" && Number.isFinite(t.tax);
      const rowSide = t.rawSide === "OPEN" ? "OPEN" : t.side;
      if (t.side === "BUY" || t.side === "RIGHTS") {
        const gross = t.qty * t.price;
        const fee = hasFee ? t.fee : t.side === "RIGHTS" ? 0 : roundHalfUp(gross * feeRate);
        const tax = hasTax ? t.tax : 0;
        totalFees += fee;
        totalTaxes += tax;
        const cashOut = gross + fee;
        totalBoughtCost += cashOut;
        holdQty += t.qty;
        totalCost += cashOut;
        lots.push({ qty: t.qty, unitCost: cashOut / t.qty });
        wac = holdQty > 0 ? totalCost / holdQty : 0;
        rows.push({
          idx: idx + 1, date: t.date || "", side: rowSide, qty: t.qty, price: t.price,
          gross, fee, tax, netCash: -cashOut, holdQty, totalCost, wac, realized: 0,
        });
        if (!skipSteps) {
          S.step("Lệnh #{i} {s} {q} CP @ {p} đ (phí {f} đ): tồn {hq} CP, tổng giá vốn = {tc} đ ⇒ giá vốn BQ = {w} đ/CP.", {
            i: idx + 1, s: rowSide === "OPEN" ? T("SỐ DƯ ĐẦU") : t.side === "RIGHTS" ? T("QUYỀN MUA") : T("MUA"), q: Num.fmt(t.qty, 0), p: Num.fmt(t.price, 0),
            f: Num.fmt(fee, 0), hq: Num.fmt(holdQty, 0), tc: Num.fmt(totalCost, 0), w: Num.fmt(wac, 2),
          });
        }
      } else if (t.side === "DIV_STOCK") {
        const fee = hasFee ? t.fee : 0;
        const tax = hasTax ? t.tax : 0;
        totalFees += fee;
        totalTaxes += tax;
        holdQty += t.qty;
        divShares += t.qty;
        lots.push({ qty: t.qty, unitCost: 0 });
        wac = holdQty > 0 ? totalCost / holdQty : 0;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "DIV_STOCK", qty: t.qty, price: 0,
          gross: 0, fee, tax, netCash: 0, holdQty, totalCost, wac, realized: 0,
        });
        if (!skipSteps) {
          S.step("Sự kiện #{i} CỔ TỨC CP / THƯỞNG +{q} CP: tồn {hq} CP, giá vốn bình quân giảm còn {w} đ/CP.", {
            i: idx + 1, q: Num.fmt(t.qty, 0), hq: Num.fmt(holdQty, 0), w: Num.fmt(wac, 2),
          });
        }
      } else if (t.side === "DIV_CASH") {
        const effQty = t.qty > 0 ? t.qty : holdQty;
        const gross = effQty * t.price;
        const fee = hasFee ? t.fee : 0;
        const tax = hasTax ? t.tax : roundHalfUp(gross * divTaxRate);
        const netDiv = gross - fee - tax;
        totalFees += fee;
        totalTaxes += tax;
        totalDividends += netDiv;
        realizedPnl += netDiv;
        rows.push({
          idx: idx + 1, date: t.date || "", side: "DIV_CASH", qty: effQty, price: t.price,
          gross, fee, tax, netCash: netDiv, holdQty, totalCost, wac, realized: netDiv,
        });
        if (!skipSteps) {
          S.step("Sự kiện #{i} CỔ TỨC TIỀN {p} đ/CP × {q} CP = {g} đ (thuế {r} = {tx} đ) ⇒ thực nhận +{n} đ.", {
            i: idx + 1, r: Num.pct(divTaxRate, 2), p: Num.fmt(t.price, 0), q: Num.fmt(effQty, 0), g: Num.fmt(gross, 0), tx: Num.fmt(tax, 0), n: Num.fmt(netDiv, 0),
          });
        }
      } else {
        if (t.qty > holdQty) {
          return {
            error: T("Lệnh #{i}: bán {s} CP vượt số đang nắm giữ ({h} CP).", { i: t.line || parsed.trades.indexOf(t) + 1, s: Num.fmt(t.qty, 0), h: Num.fmt(holdQty, 0) }),
            badField: "tradesText",
          };
        }
        const gross = t.qty * t.price;
        const fee = hasFee ? t.fee : roundHalfUp(gross * feeRate);
        totalFees += fee;
        const divSold = Math.min(t.qty, divShares);
        const { base: divBase, tax: divTax } = dividendTax(divSold, t.price, divTaxRate);
        divShares -= divSold;
        const baseTax = roundHalfUp(gross * sellTaxRate);
        let tax, addedDivTax = 0;
        if (hasTax) {
          const gap = Math.abs(t.tax - baseTax);
          const missingDivTax = divTax > 0 && (t.tax < divTax
            || (baseTax > 0 && gap <= Math.max(5, Math.round(baseTax * 0.05)) && gap < Math.abs(t.tax - baseTax - divTax)));
          if (missingDivTax) {
            tax = t.tax + divTax;
            addedDivTax = divTax;
            divTaxNotes.push(T("Dòng {i}: thuế thực tế ({a} đ) chưa gồm thuế {r} khi bán {q} CP cổ tức / thưởng ({d} đ) — đã cộng thêm.", {
              i: t.line || idx + 1, a: Num.fmt(t.tax, 0), r: Num.pct(divTaxRate, 2), q: Num.fmt(divSold, 0), d: Num.fmt(divTax, 0),
            }));
          } else {
            tax = t.tax;
            if (Math.abs(t.tax - baseTax - divTax) <= gap) addedDivTax = divTax;
          }
        } else {
          tax = baseTax + divTax;
          addedDivTax = divTax;
        }
        divStockTax += addedDivTax;
        if (!skipSteps && addedDivTax > 0) {
          S.step("Thuế đầu tư vốn khi bán {q} CP cổ tức / thưởng = {q} × {p} đ × {r} = {x} đ (NĐ 253/2026/NĐ-CP Điều 52 khoản 4: tính trên mệnh giá, hoặc giá bán nếu thấp hơn; CP cổ tức được tính là bán trước).", {
            q: Num.fmt(divSold, 0), p: Num.fmt(divBase, 0), r: Num.pct(divTaxRate, 2), x: Num.fmt(addedDivTax, 0),
          });
        }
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
        if (!skipSteps) {
          S.step("Lệnh #{i} BÁN {q} CP @ {p} đ ({m}, phí {f} đ, thuế {tx} đ): thu ròng {net} đ − giá vốn {c} đ = lãi/lỗ {pl} đ; còn {hq} CP (giá vốn {w} đ).", {
            i: idx + 1, q: Num.fmt(t.qty, 0), p: Num.fmt(t.price, 0), m: costMethod.toUpperCase(), f: Num.fmt(fee, 0), tx: Num.fmt(tax, 0),
            net: Num.fmt(netProceeds, 0), c: Num.fmt(costOfSold, 0), pl: Num.fmt(pnl, 0),
            hq: Num.fmt(holdQty, 0), w: Num.fmt(wac, 2),
          });
        }
      }
    }

    const divTaxDue = dividendTax(divShares, marketPrice || undefined, divTaxRate).tax;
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

    const usedFees = trades.filter(t => !(typeof t.fee === "number" && Number.isFinite(t.fee)) && (t.side === "BUY" || t.side === "SELL")).map(t => t.feeRate ?? defaultFeeRate);
    if (deductEstSellCost) usedFees.push(defaultFeeRate);
    const feeWarns = usedFees.length ? lowFeeWarnings(Math.min(...usedFees)) : [];
    const warnings = [...parsed.notes, ...orderNotes, ...divTaxNotes, ...feeWarns];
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

  return wacAndPnl;
};
