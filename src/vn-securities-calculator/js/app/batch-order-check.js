const SecBatch = (() => {
  // Batch CSV reconciliation for Equity orders or Bond trades.
  const MARKET_ALIAS = new Map([["HOSE", "HOSE"], ["HSX", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCOM"], ["ETF", "ETF_CW"], ["CW", "ETF_CW"], ["ETF/CW", "ETF_CW"], ["ETF_CW", "ETF_CW"]]);
  const badSide = (n, s) => (/^b$/i.test(s)
    ? T("Dòng {n}: chữ “{s}” có thể là Buy (mua) hoặc Bán. Hãy ghi rõ BUY / MUA hoặc SELL / BÁN.", { n, s })
    : T("Dòng {n}: chiều “{s}” phải là BUY / MUA hoặc SELL / BÁN.", { n, s }));

  const common = { side: /^(chieu|mua\s*\/\s*ban|side|buy\s*\/\s*sell)$/, qty: /^(kl|sl|khoi luong|so luong|qty|quantity|volume|shares)$/ };
  const labels = { sym: "Mã", side: "Chiều", market: "Sàn", qty: "KL", price: "Giá", type: "Loại", par: "Mệnh giá", rate: "Coupon%", freq: "f", maturity: "Đáo hạn", settlement: "Thanh toán", clean: "Giá sạch" };
  const equity = {
    ...common, sym: /^(ma( ck| cp| chung khoan)?|symbol|ticker|code|stock)$/, market: /^(san( gd| giao dich)?|market|exchange)$/,
    price: /^(don gia|gia( khop)?|price|unit price)$/, date: /^(ngay( gd| giao dich)?|date|trade date)$/,
  };
  const bond = {
    ...common, type: /^(loai( tp| trai phieu)?|type|bond type)$/, par: /^(menh gia|par|face value)$/,
    rate: /^(coupon( rate)?|lai suat)\s*%?$/, freq: /^(f|tan suat|freq|frequency)$/,
    maturity: /^(ngay )?dao han$|^maturity( date)?$/, settlement: /^(ngay )?thanh toan$|^settlement( date)?$/,
    clean: /^(gia sach|clean( price)?)$/, basis: /^basis$/,
  };

  function batchEquity(text, profile) {
    const brokerRate = profile && Number.isFinite(profile.brokerFeeRate) ? profile.brokerFeeRate : 0.0015;
    const order = ["sym", "side", "market", "qty", "price", "date"];
    const tbl = PasteTable.table(text, { cols: equity, order, need: order.slice(0, 5), labels, min: cells => cells.slice(5).some(PasteColumns.isDate) ? 6 : 5 });
    const letterB = PasteTable.letterB(tbl.rows.map(r => tbl.text(r, "side")));
    const rows = [], errors = [];
    let totGross = 0, totFee = 0, totExch = 0, totTax = 0, totNet = 0;
    tbl.rows.forEach(row => {
      const n = row.n, parts = row.cells;
      if (row.problem) { errors.push(row.problem); return; }
      if (parts.length < 5) { errors.push(T("Dòng {n}: cần ít nhất 5 cột (Mã, Chiều, Sàn, KL, Giá).", { n })); return; }
      const sym = parts[0].toUpperCase();
      const side = PasteTable.side(parts[1], letterB);
      const mkt = (parts[2] || "HOSE").toUpperCase(), market = MARKET_ALIAS.get(mkt);
      const qty = tbl.num(row, "qty").value, price = tbl.price(row, "price", mkt === "CW").value;
      const dateStr = parts[5] || "", jd = tbl.date(row, "date");
      if (!side) { errors.push(badSide(n, parts[1])); return; }
      if (!market) { errors.push(T("Dòng {n}: sàn “{s}” phải là HOSE, HNX, UPCOM hoặc ETF/CW (để trống = HOSE).", { n, s: parts[2] })); return; }
      if (!Number.isInteger(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
        errors.push(T("Dòng {n}: khối lượng hoặc giá không hợp lệ.", { n })); return;
      }
      if (dateStr && !Number.isInteger(jd)) { errors.push(T("Dòng {n}: ngày “{d}” phải có dạng dd/mm/yyyy.", { n, d: parts[5] })); return; }
      const b = EquityFeesWac.sideBreakdown(qty * price, brokerRate, EquityFeesWac.EXCHANGE_FEE_RATE[market], true, 0, 0.001, side === "SELL");
      const { gross, exchangeFee: exchFee, totalFee, tax } = b;
      const net = side === "SELL" ? gross - totalFee - tax : gross + totalFee;
      const t2 = dateStr ? DayCount.toVn(TradingDays.addTradingDays(jd, 2)) : "—";
      totGross += gross; totFee += totalFee; totExch += exchFee; totTax += tax; totNet += (side === "SELL" ? net : -net);
      rows.push({ idx: rows.length + 1, sym, side, mkt, qty, price, gross, exchFee, totalFee, tax, net, t2 });
    });
    return { rows, errors, notes: tbl.notes(), totals: { gross: totGross, exchFee: totExch, totalFee: totFee, tax: totTax, netFlow: totNet } };
  }

  function batchBond(text, profile) {
    const brokerRate = profile && Number.isFinite(profile.bondBrokerFeeRate) ? profile.bondBrokerFeeRate : 0.0002;
    const order = ["type", "side", "qty", "par", "rate", "freq", "maturity", "settlement", "clean", "basis"];
    const tbl = PasteTable.table(text, { cols: bond, order, need: order.slice(0, 9), labels, min: cells => /^[0-4]$/.test(cells[cells.length - 1]) ? 10 : 9 });
    const letterB = PasteTable.letterB(tbl.rows.map(r => tbl.text(r, "side")));
    const rows = [], errors = [];
    let totGross = 0, totFee = 0, totExch = 0, totTax = 0, totNet = 0;
    tbl.rows.forEach(row => {
      const n = row.n, parts = row.cells;
      if (row.problem) { errors.push(row.problem); return; }
      if (parts.length < 9) { errors.push(T("Dòng {n}: cần 9–10 cột (Loại, Chiều, KL, Mệnh giá, Coupon%, f, Đáo hạn, Thanh toán, Giá sạch, [Basis]).", { n })); return; }
      const bondType = parts[0].toLowerCase(), side = PasteTable.side(parts[1], letterB).toLowerCase();
      if (!Object.keys(BondPricing.EXCH_FEE).includes(bondType)) { errors.push(T("Dòng {n}: loại trái phiếu “{s}” phải là tpcp, tpdn, tprl hoặc tprl-otc.", { n, s: parts[0] })); return; }
      if (!side) { errors.push(badSide(n, parts[1])); return; }
      const qty = tbl.num(row, "qty").value, par = tbl.num(row, "par").value;
      const rate = tbl.rate(row, "rate").value / 100, freq = rate > 0 && parts[5] ? Number(parts[5]) : 2;
      const matJd = tbl.date(row, "maturity"), setJd = tbl.date(row, "settlement");
      const clean = (par < 1000 ? tbl.rate(row, "clean") : tbl.num(row, "clean")).value, basis = parts[9] != null && parts[9] !== "" ? Number(parts[9]) : (bondType === "tpcp" ? 1 : 3);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(par) || par <= 0 || !Number.isFinite(clean) || clean <= 0 || !Number.isInteger(matJd) || !Number.isInteger(setJd)) {
        errors.push(T("Dòng {n}: dữ liệu số hoặc ngày không hợp lệ.", { n })); return;
      }
      const aiRes = BondPricing.accruedInterest({ par, rate, frequency: freq, basis, maturity: matJd, settlement: setJd });
      if (aiRes.error) { errors.push(T("Dòng {n}: {m}", { n, m: aiRes.error })); return; }
      const dirty = clean + aiRes.rounded;
      const st = BondPricing.settlementAmount({ dirtyPerBond: dirty, quantity: qty, side, bondType, brokerFeeRate: brokerRate, includeExchangeInBroker: false });
      if (st.error) { errors.push(T("Dòng {n}: {m}", { n, m: st.error })); return; }
      const v = st.value;
      totGross += v.gross; totExch += v.exchangeFee; totFee += v.totalFee; totTax += v.tax; totNet += (side === "sell" ? v.net : -v.net);
      rows.push({ idx: rows.length + 1, bondType: bondType.toUpperCase(), side: side.toUpperCase(), qty, ai: aiRes.rounded, dirty, gross: v.gross, exchFee: v.exchangeFee, totalFee: v.totalFee, tax: v.tax, net: v.net });
    });
    return { rows, errors, notes: tbl.notes(), totals: { gross: totGross, exchFee: totExch, totalFee: totFee, tax: totTax, netFlow: totNet } };
  }

  const batchHeaders = {
    bond: ["#", "Loại", "Chiều", "KL", "AI/TP", "Giá gộp", "GTGD", "Phí Sở", "Tổng phí", "Thuế", "Tiền ròng"],
    equity: ["#", "Mã", "Chiều", "Sàn", "KL", "Giá", "GTGD", "Phí Sở", "Tổng phí", "Thuế", "Tiền ròng", "Ngày T+2"],
  };

  function openBatchDialog(profile, say) {
    const dlg = $("toolDlg");
    if (!dlg) return;
    const DEF_EQ = "AAA, BUY, HOSE, 1000, 35000, 15/06/2026\nAAA, SELL, HOSE, 1000, 38000, 22/06/2026\nBBB, BUY, HNX, 2000, 22500, 16/06/2026";
    const DEF_BOND = "tprl, SELL, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3\ntpcp, BUY, 1000, 100000, 6.0, 1, 15/06/2029, 15/09/2026, 101200, 1";
    dlg.innerHTML = "";
    const h3 = document.createElement("h3"); h3.textContent = T("📑 Đối chiếu hàng loạt từ CSV (Cổ phiếu / Trái phiếu)");
    const sub = document.createElement("p"); sub.className = "dlg-sub";
    sub.textContent = T("Dán danh sách lệnh từ Excel/OMS để tính đồng loạt phí Sở QĐ 1541, thuế NĐ 253 và lãi dồn tích.");

    const modeSel = document.createElement("select");
    modeSel.add(new Option(T("Cổ phiếu: Mã, Chiều, Sàn, KL, Giá, Ngày GD"), "equity"));
    modeSel.add(new Option(T("Trái phiếu: Loại, Chiều, KL, Mệnh giá, Coupon%, f, Đáo hạn, Thanh toán, Giá sạch, Basis"), "bond"));
    const ta = document.createElement("textarea"); ta.rows = 6; ta.className = "batch-ta"; ta.value = DEF_EQ;
    const out = document.createElement("div"); out.className = "batch-out";
    let lastCsv = "", lastTsv = "", skipped = 0;

    const runBatch = () => {
      out.innerHTML = "";
      lastCsv = lastTsv = "";
      const isBond = modeSel.value === "bond";
      const r = isBond ? batchBond(ta.value, profile) : batchEquity(ta.value, profile);
      skipped = r.errors.length;
      for (const [cls, msgs] of [["errs", r.errors], ["eq-warn", r.notes]]) {
        if (!msgs.length) continue;
        const e = document.createElement("div"); e.className = cls; e.textContent = msgs.join(" "); out.append(e);
      }
      if (!r.rows.length) return;
      const headers = batchHeaders[modeSel.value];
      const dataRows = r.rows.map(x => isBond
        ? [x.idx, x.bondType, x.side, x.qty, x.ai, x.dirty, x.gross, x.exchFee, x.totalFee, x.tax, x.net]
        : [x.idx, x.sym, x.side, x.mkt, x.qty, x.price, x.gross, x.exchFee, x.totalFee, x.tax, x.net, x.t2]);
      lastCsv = SecTable.csv(headers, dataRows);
      lastTsv = SecTable.tsv(headers, dataRows);

      const totTr = document.createElement("tr"); totTr.className = "tot-row";
      const tdLbl = document.createElement("td"); tdLbl.colSpan = 6; tdLbl.className = "l";
      tdLbl.textContent = T("Tổng ({n} lệnh) · Dòng tiền ròng: {net} đ", { n: r.rows.length, net: Num.fmt(r.totals.netFlow, 0) }) + (skipped ? " · " + T("⚠ chưa tính {k} dòng lỗi", { k: skipped }) : "");
      totTr.append(tdLbl);
      for (const v of [r.totals.gross, r.totals.exchFee, r.totals.totalFee, r.totals.tax, r.totals.netFlow]) {
        const td = document.createElement("td"); td.textContent = Num.fmt(v, 0); totTr.append(td);
      }
      if (!isBond) { const td = document.createElement("td"); td.textContent = "—"; totTr.append(td); }
      out.append(SecTable.render(headers, dataRows, totTr));
    };

    modeSel.onchange = () => { ta.value = modeSel.value === "bond" ? DEF_BOND : DEF_EQ; runBatch(); };
    ta.addEventListener("input", Dom.debounce(runBatch, 180));

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const warnSkipped = () => say("warn", "⚠ Bảng vừa xuất chưa có {k} dòng lỗi.", { k: skipped });
    const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
    csvBtn.onclick = () => {
      if (!lastCsv) return;
      Dom.download(lastCsv, modeSel.value === "bond" ? "batch-bond-check.csv" : "batch-equity-check.csv", "text/csv;charset=utf-8");
      if (skipped) warnSkipped();
    };
    const tsvBtn = document.createElement("button"); tsvBtn.type = "button"; tsvBtn.textContent = T("📊 Chép cho Excel");
    tsvBtn.onclick = async () => {
      if (!lastTsv) return;
      const ok = await Dom.copy(lastTsv);
      if (ok && skipped) warnSkipped();
      else say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng đối chiếu dạng Excel (TSV)." : "Trình duyệt chặn clipboard — chưa chép được.");
    };
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
    closeBtn.onclick = () => dlg.close();
    acts.append(csvBtn, tsvBtn, closeBtn);
    dlg.append(h3, sub, modeSel, ta, out, acts);
    runBatch();
    dlg.showModal();
  }

  return { headers: batchHeaders, batchEquity, batchBond, openBatchDialog };
})();
