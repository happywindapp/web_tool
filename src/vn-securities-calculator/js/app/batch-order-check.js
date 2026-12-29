const SecBatch = (() => {
  // Batch CSV reconciliation for Equity orders or Bond trades.
  const MARKET_ALIAS = new Map([["HOSE", "HOSE"], ["HSX", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCOM"], ["ETF", "ETF_CW"], ["CW", "ETF_CW"], ["ETF/CW", "ETF_CW"], ["ETF_CW", "ETF_CW"]]);
  const badSide = (n, s) => (/^b$/i.test(s)
    ? T("Dòng {n}: chữ “{s}” có thể là Buy (mua) hoặc Bán. Hãy ghi rõ BUY / MUA hoặc SELL / BÁN.", { n, s })
    : T("Dòng {n}: chiều “{s}” phải là BUY / MUA hoặc SELL / BÁN.", { n, s }));

  const common = { ...BatchActual.columns, side: /^(chieu|mua\s*\/\s*ban|side|buy\s*\/\s*sell)$/, qty: /^(kl|sl|khoi luong|so luong|qty|quantity|volume|shares)$/ };
  const labels = { sym: "Mã", side: "Chiều", market: "Sàn", qty: "KL", price: "Giá", type: "Loại", par: "Mệnh giá", rate: "Coupon%", freq: "f", maturity: "Đáo hạn", settlement: "Thanh toán", clean: "Giá sạch" };
  const equity = {
    ...common, dividends: /^(cp co tuc|dividend shares)$/, sym: /^(ma( ck| cp| chung khoan)?|symbol|ticker|code|stock)$/, market: /^(san( gd| giao dich)?|market|exchange)$/,
    price: /^(don gia|gia( khop)?|price|unit price)$/, date: /^(ngay( gd| giao dich)?|date|trade date)$/,
  };
  const bond = {
    ...common, sym: /^(ma( tp| trai phieu)?|(bond )?sym(bol)?|bond code|code|ticker)$/, ai: /^(ai\/tp (tt|thuc te)|actual ai(\/bond)?)$/, type: /^(loai( tp| trai phieu)?|type|bond type)$/, par: /^(menh gia|par|face value)$/,
    rate: /^(coupon( rate)?|lai suat)\s*%?$/, freq: /^(f|tan suat|freq|frequency)$/,
    maturity: /^(ngay )?dao han$|^maturity( date)?$/, settlement: /^(ngay )?thanh toan$|^settlement( date)?$/,
    clean: /^(gia sach|clean( price)?)$/, basis: /^basis$/,
  };
  const foldHdr = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").trim();
  function hasBondSymHeader(text) {
    const keys = Object.keys(bond);
    let seen = 0;
    for (const raw of String(text ?? "").split(/\r?\n/)) {
      if (!raw.trim()) continue;
      if (++seen > 5) break;
      const cells = raw.split(/\t|;|,/).map(c => c.replace(/^"|"$/g, "").trim());
      if (cells.some(PasteColumns.isDate)) continue;
      const hits = cells.map(c => keys.filter(k => bond[k].test(foldHdr(c))));
      if (hits.filter(m => m.length).length >= 2 && hits.some(m => m.includes("sym"))) return true;
    }
    return false;
  }

  function batchEquity(text, profile, tol = 1) {
    const brokerRate = profile && Number.isFinite(profile.brokerFeeRate) ? profile.brokerFeeRate : 0.0015;
    const order = ["sym", "side", "market", "qty", "price", "date", "dividends", ...BatchActual.keys];
    const tbl = PasteTable.table(text, { cols: equity, optionalFrom: 6, order, need: order.slice(0, 5), labels, min: cells => cells.slice(5).some(PasteColumns.isDate) ? 6 : 5 });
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
      const dividends = parts[6] && !BatchActual.isNote(parts, 6) ? tbl.num(row, "dividends").value : 0;
      if (!Number.isInteger(dividends) || dividends < 0 || dividends > qty || (dividends && (side !== "SELL" || market === "ETF_CW"))) {
        errors.push(T("Dòng {n}: CP cổ tức phải là số nguyên từ 0 đến KL cổ phiếu bán.", { n })); return;
      }
      const actual = BatchActual.read(tbl, row, false);
      if (!actual) { errors.push(T("Dòng {n}: số thực tế không hợp lệ.", { n })); return; }
      const b = EquityFeesWac.sideBreakdown(qty * price, brokerRate, EquityFeesWac.EXCHANGE_FEE_RATE[market], true, 0, 0.001, side === "SELL");
      const { gross, exchangeFee: exchFee, totalFee } = b;
      const tax = b.tax + EquityFeesWac.dividendTax(dividends, price).tax;
      const net = side === "SELL" ? gross - totalFee - tax : gross + totalFee;
      const t2 = dateStr ? DayCount.toVn(TradingDays.addTradingDays(jd, 2)) : "—";
      totGross += gross; totFee += totalFee; totExch += exchFee; totTax += tax; totNet += (side === "SELL" ? net : -net);
      const x = { idx: rows.length + 1, sym, side, mkt, qty, price, gross, exchFee, totalFee, tax, net, t2, dividends, brokerRate, market };
      rows.push(Object.assign(x, BatchActual.compare(x, actual, tol)));
    });
    return { rows, errors, notes: tbl.notes(), totals: { gross: totGross, exchFee: totExch, totalFee: totFee, tax: totTax, netFlow: totNet } };
  }

  function batchBond(text, profile, tol = 1) {
    const brokerRate = profile && Number.isFinite(profile.bondBrokerFeeRate) ? profile.bondBrokerFeeRate : 0.0002;
    let lastTerms, lastInterest;
    const withSym = hasBondSymHeader(text);
    const order = withSym
      ? ["sym", "type", "side", "qty", "par", "rate", "freq", "maturity", "settlement", "clean", "basis", "ai", ...BatchActual.keys]
      : ["type", "side", "qty", "par", "rate", "freq", "maturity", "settlement", "clean", "basis", "ai", ...BatchActual.keys];
    const need = withSym ? ["sym", "side", "qty", "settlement", "clean"] : order.slice(0, 9);
    const tbl = PasteTable.table(text, {
      cols: bond,
      optionalFrom: withSym ? 11 : 10,
      order,
      need,
      labels: withSym ? { ...labels, sym: "Mã TP" } : labels,
      min: withSym ? 5 : cells => /^[0-4]$/.test(cells[cells.length - 1]) ? 10 : 9,
    });
    const letterB = PasteTable.letterB(tbl.rows.map(r => tbl.text(r, "side")));
    const rows = [], errors = [], noBasis = new Set();
    let totGross = 0, totFee = 0, totExch = 0, totTax = 0, totNet = 0;
    tbl.rows.forEach(row => {
      const n = row.n;
      if (row.problem) { errors.push(row.problem); return; }
      if (!withSym && row.cells.length < 9) { errors.push(T("Dòng {n}: cần 9–10 cột (Loại, Chiều, KL, Mệnh giá, Coupon%, f, Đáo hạn, Thanh toán, Giá sạch, [Basis]).", { n })); return; }
      let sym = "", bookTerms = null;
      if (withSym) {
        const rawSym = tbl.text(row, "sym");
        sym = typeof BondBook !== "undefined" ? BondBook.normalizeSym(rawSym) : rawSym.trim().toUpperCase();
        if (!sym) { errors.push(T("Dòng {n}: mã trái phiếu không hợp lệ hoặc chứa ký tự cấm.", { n })); return; }
        const rec = typeof BondBook !== "undefined" ? BondBook.get(sym) : null;
        if (!rec) { errors.push(T("Dòng {n}: chưa có hồ sơ cho mã “{s}”.", { n, s: sym })); return; }
        bookTerms = rec.terms;
      }
      const typeCell = tbl.text(row, "type");
      const bondType = (typeCell || (bookTerms && bookTerms.bondType) || "").toLowerCase();
      const sideCell = tbl.text(row, "side");
      const side = PasteTable.side(sideCell, letterB).toLowerCase();
      if (withSym && !bondType) { errors.push(T("Dòng {n}: thiếu loại trái phiếu (trong bảng hoặc hồ sơ).", { n })); return; }
      if (!Object.keys(BondPricing.EXCH_FEE).includes(bondType)) { errors.push(T("Dòng {n}: loại trái phiếu “{s}” phải là tpcp, tpdn, tprl hoặc tprl-otc.", { n, s: typeCell || bondType })); return; }
      if (!side) { errors.push(badSide(n, sideCell)); return; }
      const qty = tbl.num(row, "qty").value;
      const parCell = tbl.text(row, "par");
      const par = parCell ? tbl.num(row, "par").value : (bookTerms && typeof bookTerms.par === "number" ? bookTerms.par : NaN);
      const rateCell = tbl.text(row, "rate");
      if (sym && !rateCell && typeof bookTerms.rate !== "number") { errors.push(T("Dòng {n}: hồ sơ mã “{s}” chưa có coupon, hãy nhập cột Coupon%.", { n, s: sym })); return; }
      const rate = rateCell ? tbl.rate(row, "rate").value / 100 : (bookTerms ? bookTerms.rate : NaN);
      const freqCell = tbl.text(row, "freq");
      if (sym && rate > 0 && !freqCell && !bookTerms.frequency) { errors.push(T("Dòng {n}: hồ sơ mã “{s}” chưa có tần suất trả lãi, hãy nhập cột f.", { n, s: sym })); return; }
      const freq = rate > 0 ? (freqCell ? Number(freqCell) : (bookTerms && bookTerms.frequency ? Number(bookTerms.frequency) : 2)) : 2;
      const matCell = tbl.text(row, "maturity");
      const matJd = matCell ? tbl.date(row, "maturity") : (bookTerms && bookTerms.maturity ? DayCount.toJd(bookTerms.maturity) : NaN);
      const setJd = tbl.date(row, "settlement");
      const clean = (par < 1000 ? tbl.rate(row, "clean") : tbl.num(row, "clean")).value;
      const basisCell = tbl.text(row, "basis");
      const basis = basisCell !== "" ? Number(basisCell) : (bookTerms && bookTerms.basis != null ? Number(bookTerms.basis) : (bondType === "tpcp" ? 1 : 3));
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(par) || par <= 0 || !Number.isFinite(rate) || rate < 0 || !Number.isFinite(clean) || clean <= 0 || !Number.isInteger(matJd) || !Number.isInteger(setJd)) {
        errors.push(T("Dòng {n}: dữ liệu số hoặc ngày không hợp lệ.", { n })); return;
      }
      if (par >= 10000 && clean >= 20 && clean <= 300) {
        errors.push(T("Dòng {n}: Giá sạch có vẻ là % mệnh giá. Hãy nhập giá bằng đồng.", { n })); return;
      }
      const actual = BatchActual.read(tbl, row, true, withSym ? 15 : 14, withSym ? 11 : 10);
      if (!actual) { errors.push(T("Dòng {n}: số thực tế không hợp lệ.", { n })); return; }
      const terms = { par, rate, frequency: freq, basis, maturity: matJd, settlement: setJd };
      if (sym) {
        if (basisCell === "" && bookTerms.basis == null) noBasis.add(sym);
        for (const k of ["issue", "firstCoupon"]) if (bookTerms[k]) terms[k] = DayCount.toJd(bookTerms[k]);
      }
      const key = Object.values(terms).join("|");
      if (key !== lastTerms) {
        lastTerms = key;
        lastInterest = BondPricing.accruedInterest(terms);
      }
      const aiRes = lastInterest;
      if (aiRes.error) { errors.push(T("Dòng {n}: {m}", { n, m: aiRes.error })); return; }
      const dirty = clean + aiRes.rounded;
      const st = BondPricing.settlementAmount({ dirtyPerBond: dirty, quantity: qty, side, bondType, brokerFeeRate: brokerRate, includeExchangeInBroker: false });
      if (st.error) { errors.push(T("Dòng {n}: {m}", { n, m: st.error })); return; }
      const v = st.value;
      totGross += v.gross; totExch += v.exchangeFee; totFee += v.totalFee; totTax += v.tax; totNet += (side === "sell" ? v.net : -v.net);
      const x = { idx: rows.length + 1, ...(sym ? { sym } : {}), terms, brokerRate, rawAi: aiRes.value, bondType: bondType.toUpperCase(), side: side.toUpperCase(), qty, ai: aiRes.rounded, dirty, gross: v.gross, exchFee: v.exchangeFee, totalFee: v.totalFee, tax: v.tax, net: v.net };
      rows.push(Object.assign(x, BatchActual.compare(x, actual, tol)));
    });
    const notes = [...tbl.notes()];
    if (noBasis.size) notes.push(T("Chưa có basis trong bảng và hồ sơ cho {list}: đang dùng basis 1 với TPCP, basis 3 với loại khác.", { list: [...noBasis].join(", ") }));
    return { rows, errors, notes, totals: { gross: totGross, exchFee: totExch, totalFee: totFee, tax: totTax, netFlow: totNet } };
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
    ta.autocomplete = "off";
    const help = document.createElement("p"); help.className = "dlg-sub";
    const controls = document.createElement("div"); controls.className = "batch-controls";
    const tolerance = document.createElement("input"), only = document.createElement("input");
    tolerance.type = "number"; tolerance.value = "1"; tolerance.min = "0"; tolerance.step = "any";
    only.type = "checkbox";
    for (const [input, title] of [[tolerance, T("Dung sai (đ)")], [only, T("Chỉ dòng lệch")]]) {
      const label = document.createElement("label");
      label.append(input, " " + title);
      controls.append(label);
    }
    let headers, data, skipped;
    const reset = () => {
      headers = data = null;
      csvBtn.disabled = tsvBtn.disabled = true;
      out.replaceChildren();
    };

    const runBatch = () => {
      reset();
      if (!ta.isConnected) return;
      const isBond = modeSel.value === "bond";
      help.textContent = (isBond ? T("Cột thêm sau Basis: AI/TP TT, Phí TT, Thuế TT, Tiền TT.") + " " + T("Có thể thêm cột tiêu đề Mã TP để tự lấy Loại, Mệnh giá, Coupon%, f, Đáo hạn, Basis từ hồ sơ.")
        : T("Cột thêm sau Ngày GD: CP cổ tức, Phí TT, Thuế TT, Tiền TT.")) + " " + T("Lệnh mua so theo trị tuyệt đối của Tiền TT. Số thực tế chỉ dùng trong hộp này.");
      const tol = tolerance.valueAsNumber;
      if (!Number.isFinite(tol) || tol < 0) { out.textContent = T("Dung sai phải là số không âm."); return; }
      const r = (isBond ? batchBond : batchEquity)(ta.value, profile, tol);
      skipped = r.errors.length;
      for (const [cls, msgs] of [["errs", r.errors], ["eq-warn", r.notes]]) {
        if (!msgs.length) continue;
        const e = document.createElement("div"); e.className = cls; e.textContent = msgs.join(" "); out.append(e);
      }
      if (!r.rows.length) return;
      BatchResults.render(out, r, isBond, only.checked, tol, (h, rows) => {
        headers = h; data = rows;
        csvBtn.disabled = tsvBtn.disabled = false;
      });
    };

    modeSel.onchange = () => { ta.value = modeSel.value === "bond" ? DEF_BOND : DEF_EQ; runBatch(); };
    const refresh = Dom.debounce(runBatch, 180);
    for (const el of [ta, tolerance]) el.oninput = () => { reset(); refresh(); };
    only.onchange = runBatch;
    dlg.addEventListener("close", () => { ta.value = ""; reset(); }, { once: true });

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const warnSkipped = () => say("warn", "⚠ Bảng vừa xuất chưa có {k} dòng lỗi.", { k: skipped });
    const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
    csvBtn.onclick = () => {
      if (!data) return;
      Dom.download(SecTable.csv(headers, data), modeSel.value === "bond" ? "batch-bond-check.csv" : "batch-equity-check.csv", "text/csv;charset=utf-8");
      if (skipped) warnSkipped();
    };
    const tsvBtn = document.createElement("button"); tsvBtn.type = "button"; tsvBtn.textContent = T("📊 Chép cho Excel");
    tsvBtn.onclick = async () => {
      if (!data) return;
      const ok = await Dom.copy(SecTable.tsv(headers, data));
      if (ok && skipped) warnSkipped();
      else say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng đối chiếu dạng Excel (TSV)." : "Trình duyệt chặn clipboard — chưa chép được.");
    };
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
    closeBtn.onclick = () => dlg.close();
    acts.append(csvBtn, tsvBtn, closeBtn);
    dlg.append(h3, sub, modeSel, help, ta, controls, out, acts);
    runBatch();
    dlg.showModal();
  }

  return { headers: batchHeaders, batchEquity, batchBond, openBatchDialog };
})();
