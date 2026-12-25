// Quick Trading Calendar (T+n / session count / ex-rights / futures expiry), Excel TSV copy, Print/PDF, and Batch CSV reconciliation (Equity & Bond).
const SecUtil = (() => {
  const guardCell = s => {
    const txt = String(s ?? "");
    return /^[=+@\t\r]/.test(txt) || (/^-/.test(txt) && !/^-\d/.test(txt)) ? "'" + txt : txt;
  };

  function buildTsv(title, res, outBox) {
    const lines = [guardCell(T(title || ""))];
    for (const r of (res && res.results) || []) {
      const val = r.text != null ? r.text : r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
      lines.push(`${guardCell(T(r.label))}\t${guardCell(val)}`);
    }
    const tables = outBox ? [...outBox.querySelectorAll("table.grid")] : [];
    for (const tbl of tables) {
      lines.push("");
      for (const tr of tbl.querySelectorAll("tr")) {
        const cols = [...tr.children].map(td => guardCell(td.textContent.trim().replace(/\s+/g, " ")));
        lines.push(cols.join("\t"));
      }
    }
    return lines.join("\n");
  }

  function printSheet() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  // Standalone expiry helpers (works even before deriv tab scripts load).
  function thirdThursdayJd(y, m) {
    const first = LunarCal.jdFromDate(1, m, y);
    const dow = (first + 1) % 7;
    const offset = (4 - dow + 7) % 7;
    return first + offset + 14;
  }
  function futuresExpiryOfMonth(contract, y, m) {
    const raw = contract === "VGB5" ? LunarCal.jdFromDate(15, m, y)
      : contract === "VGB10" ? LunarCal.jdFromDate(25, m, y)
      : thirdThursdayJd(y, m);
    return TradingDays.adjust(raw, "preceding");
  }
  function yearExpirySchedule(year) {
    const rows = [];
    for (let m = 1; m <= 12; m++) {
      const idx = futuresExpiryOfMonth("VN30F", year, m);
      const isQ = m % 3 === 0;
      const vgb5 = isQ ? futuresExpiryOfMonth("VGB5", year, m) : null;
      const vgb10 = isQ ? futuresExpiryOfMonth("VGB10", year, m) : null;
      rows.push({
        month: `${String(m).padStart(2, "0")}/${year}`,
        idxDate: DayCount.toVn(idx),
        vgb5Date: vgb5 ? DayCount.toVn(vgb5) : "—",
        vgb10Date: vgb10 ? DayCount.toVn(vgb10) : "—",
      });
    }
    return rows;
  }

  function lookupCalendar(tradeStr, fromStr, toStr, recordStr) {
    const tJd = DayCount.toJd(tradeStr);
    let tInfo = null;
    if (Number.isInteger(tJd)) {
      const st = TradingDays.isTradingDay(tJd);
      tInfo = {
        date: DayCount.toVn(tJd), ok: st.ok, reason: st.reason, holiday: st.label || "", estimated: Boolean(st.estimated),
        t0: DayCount.toVn(TradingDays.adjust(tJd, "following")),
        t1: DayCount.toVn(TradingDays.addTradingDays(tJd, 1)),
        t2: DayCount.toVn(TradingDays.addTradingDays(tJd, 2)),
        t3: DayCount.toVn(TradingDays.addTradingDays(tJd, 3)),
      };
    }
    const fJd = DayCount.toJd(fromStr), eJd = DayCount.toJd(toStr);
    let spanInfo = null;
    if (Number.isInteger(fJd) && Number.isInteger(eJd)) {
      spanInfo = { calDays: eJd - fJd, tradingDays: TradingDays.countTradingDays(fJd, eJd) };
    }
    const rJd = DayCount.toJd(recordStr);
    let recInfo = null;
    if (Number.isInteger(rJd)) {
      const exJd = TradingDays.addTradingDays(rJd, -1);
      const lastCumJd = TradingDays.addTradingDays(exJd, -1);
      recInfo = { record: DayCount.toVn(rJd), exDate: DayCount.toVn(exJd), lastCum: DayCount.toVn(lastCumJd) };
    }
    return { tInfo, spanInfo, recInfo };
  }

  function openCalendarDialog() {
    const dlg = $("toolDlg");
    if (!dlg) return;
    const today = new Date();
    const todayStr = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
    const defDate = today.getFullYear() >= 2025 && today.getFullYear() <= 2027 ? todayStr : "13/02/2026";
    dlg.innerHTML = "";
    const h3 = document.createElement("h3"); h3.textContent = T("📅 Tra cứu nhanh lịch giao dịch T+n (2025–2027)");
    const sub = document.createElement("p"); sub.className = "dlg-sub";
    sub.textContent = T("Dùng bảng ngày nghỉ sàn chính thức HOSE / HNX 2025–2027 (Thứ Bảy làm bù không giao dịch).");

    const grid = document.createElement("div"); grid.className = "form";
    const mkInput = (label, val, ph = "dd/mm/yyyy") => {
      const lab = document.createElement("label"); lab.textContent = T(label);
      const fld = document.createElement("div"); fld.className = "fld";
      const inp = document.createElement("input"); inp.type = "text"; inp.value = val; inp.placeholder = ph;
      fld.append(inp); grid.append(lab, fld);
      return inp;
    };
    const inTrade = mkInput("Ngày giao dịch (T)", defDate);
    const inFrom = mkInput("Đếm phiên từ ngày", "13/02/2026");
    const inTo = mkInput("Đếm phiên đến ngày", "27/02/2026");
    const inRec = mkInput("Ngày ĐKCC (suy GDKHQ)", "24/06/2026");
    const yrLab = document.createElement("label"); yrLab.textContent = T("Lịch đáo hạn HĐTL năm");
    const yrFld = document.createElement("div"); yrFld.className = "fld";
    const yrSel = document.createElement("select");
    for (const y of [2025, 2026, 2027]) yrSel.add(new Option(String(y), String(y)));
    yrSel.value = "2026"; yrFld.append(yrSel); grid.append(yrLab, yrFld);

    const out = document.createElement("div"); out.className = "cal-out";
    const render = () => {
      out.innerHTML = "";
      const lk = lookupCalendar(inTrade.value, inFrom.value, inTo.value, inRec.value);
      const cards = document.createElement("div"); cards.className = "results";
      const addCard = (lbl, val, main) => {
        const c = document.createElement("div"); c.className = "res" + (main ? " main" : "");
        c.innerHTML = `<div class="lbl"></div><div class="val"></div>`;
        c.firstChild.textContent = T(lbl); c.lastChild.textContent = val; cards.append(c);
      };
      if (lk.tInfo) {
        const stTxt = lk.tInfo.ok ? T("Phiên giao dịch") : (lk.tInfo.holiday ? T("Nghỉ lễ: {h}", { h: lk.tInfo.holiday }) : T("Cuối tuần (nghỉ)"));
        addCard("Trạng thái ngày T · T+1 · T+2", `${stTxt} · T+1: ${lk.tInfo.t1} · T+2: ${lk.tInfo.t2}`, true);
        addCard("T+0 (điều chỉnh)", lk.tInfo.t0);
        addCard("T+3", lk.tInfo.t3);
      }
      if (lk.spanInfo) addCard("Số phiên GD / Số ngày lịch", `${lk.spanInfo.tradingDays} / ${lk.spanInfo.calDays}`);
      if (lk.recInfo) addCard("Ngày GDKHQ · GD cuối hưởng quyền", `${lk.recInfo.exDate} · ${lk.recInfo.lastCum}`);
      out.append(cards);

      const yr = Number(yrSel.value) || 2026;
      const rows = yearExpirySchedule(yr);
      const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
      const tbl = document.createElement("table"); tbl.className = "grid";
      tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
      for (const h of ["Tháng", "VN30F / VN100F", "VGB 5Y (ngày 15)", "VGB 10Y (ngày 25)"]) {
        const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
      }
      for (const r of rows) {
        const tr = document.createElement("tr");
        for (const txt of [r.month, r.idxDate, r.vgb5Date, r.vgb10Date]) {
          const td = document.createElement("td"); td.className = "l"; td.textContent = txt; tr.append(td);
        }
        tbl.tBodies[0].append(tr);
      }
      wrap.append(tbl); out.append(wrap);
    };
    for (const el of [inTrade, inFrom, inTo, inRec, yrSel]) el.addEventListener("input", render);
    yrSel.addEventListener("change", render);

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "push main"; closeBtn.textContent = T("Đóng");
    closeBtn.onclick = () => dlg.close();
    acts.append(closeBtn);
    dlg.append(h3, sub, grid, out, acts);
    render();
    dlg.showModal();
  }

  // Batch CSV reconciliation for Equity orders or Bond trades.
  const MARKET_ALIAS = new Map([["HOSE", "HOSE"], ["HSX", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCOM"], ["ETF", "ETF_CW"], ["CW", "ETF_CW"], ["ETF/CW", "ETF_CW"], ["ETF_CW", "ETF_CW"]]);
  const badSide = (n, s) => (/^b$/i.test(s)
    ? T("Dòng {n}: chữ “{s}” có thể là Buy (mua) hoặc Bán. Hãy ghi rõ BUY / MUA hoặc SELL / BÁN.", { n, s })
    : T("Dòng {n}: chiều “{s}” phải là BUY / MUA hoặc SELL / BÁN.", { n, s }));

  function batchEquity(text, profile) {
    const brokerRate = profile && Number.isFinite(profile.brokerFeeRate) ? profile.brokerFeeRate : 0.0015;
    const jdOf = s => DayCount.toJd(String(s || "").split(/[ T]/)[0]);
    const tbl = PasteTable.read(text, { min: cells => (cells.slice(5).some(c => Number.isInteger(jdOf(c))) ? 6 : 5), max: 6 }), letterB = PasteTable.letterB(tbl.rows.map(r => r.cells[1]));
    const rows = [], errors = [];
    let totGross = 0, totFee = 0, totExch = 0, totTax = 0, totNet = 0;
    tbl.rows.forEach(row => {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 3, 4) && /mã|symbol|side|chiều/i.test(row.line)) return;
      if (row.problem) { errors.push(row.problem); return; }
      if (parts.length < 5) { errors.push(T("Dòng {n}: cần ít nhất 5 cột (Mã, Chiều, Sàn, KL, Giá).", { n })); return; }
      const sym = parts[0].toUpperCase();
      const side = PasteTable.side(parts[1], letterB);
      const mkt = (parts[2] || "HOSE").toUpperCase(), market = MARKET_ALIAS.get(mkt);
      const qty = tbl.num(row, 3).value, price = tbl.num(row, 4).value;
      const dateStr = parts[5] || "", jd = jdOf(dateStr);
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
    const tbl = PasteTable.read(text, { min: cells => (/^[0-4]$/.test(cells[cells.length - 1]) ? 10 : 9), max: 10 }), letterB = PasteTable.letterB(tbl.rows.map(r => r.cells[1]));
    const rows = [], errors = [];
    let totGross = 0, totFee = 0, totExch = 0, totTax = 0, totNet = 0;
    tbl.rows.forEach(row => {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 2, 3) && /loại|type|par|mệnh/i.test(row.line)) return;
      if (row.problem) { errors.push(row.problem); return; }
      if (parts.length < 9) { errors.push(T("Dòng {n}: cần 9–10 cột (Loại, Chiều, KL, Mệnh giá, Coupon%, f, Đáo hạn, Thanh toán, Giá sạch, [Basis]).", { n })); return; }
      const bondType = parts[0].toLowerCase(), side = PasteTable.side(parts[1], letterB).toLowerCase();
      if (!Object.keys(BondPricing.EXCH_FEE).includes(bondType)) { errors.push(T("Dòng {n}: loại trái phiếu “{s}” phải là tpcp, tpdn, tprl hoặc tprl-otc.", { n, s: parts[0] })); return; }
      if (!side) { errors.push(badSide(n, parts[1])); return; }
      const qty = tbl.num(row, 2).value, par = tbl.num(row, 3).value;
      const rate = tbl.rate(row, 4).value / 100, freq = rate > 0 && parts[5] ? Number(parts[5]) : 2;
      const matJd = DayCount.toJd(parts[6]), setJd = DayCount.toJd(parts[7]);
      const clean = (par < 1000 ? tbl.rate(row, 8) : tbl.num(row, 8)).value, basis = parts[9] != null && parts[9] !== "" ? Number(parts[9]) : (bondType === "tpcp" ? 1 : 3);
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
      const headers = isBond
        ? ["#", "Loại", "Chiều", "KL", "AI/TP", "Giá gộp", "GTGD", "Phí Sở", "Tổng phí", "Thuế", "Tiền ròng"]
        : ["#", "Mã", "Chiều", "Sàn", "KL", "Giá", "GTGD", "Phí Sở", "Tổng phí", "Thuế", "Tiền ròng", "Ngày T+2"];
      const dataRows = r.rows.map(x => isBond
        ? [x.idx, x.bondType, x.side, x.qty, x.ai, x.dirty, x.gross, x.exchFee, x.totalFee, x.tax, x.net]
        : [x.idx, x.sym, x.side, x.mkt, x.qty, x.price, x.gross, x.exchFee, x.totalFee, x.tax, x.net, x.t2]);
      const sep = I18n.lang === "en" ? "," : ";";
      lastCsv = "\uFEFF" + [headers.map(T), ...dataRows].map(row => row.map(c => `"${String(guardCell(c)).replace(/"/g, '""')}"`).join(sep)).join("\r\n");
      lastTsv = [headers.map(T), ...dataRows].map(row => row.map(guardCell).join("\t")).join("\n");

      const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
      const tbl = document.createElement("table"); tbl.className = "grid";
      tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
      for (const h of headers) { const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th); }
      for (const row of dataRows) {
        const tr = document.createElement("tr");
        row.forEach((cell, i) => {
          const td = document.createElement("td");
          if (typeof cell === "number" && i > 0) td.textContent = Num.fmt(cell, 0);
          else { td.className = "l"; td.textContent = String(cell); }
          tr.append(td);
        });
        tbl.tBodies[0].append(tr);
      }
      const totTr = document.createElement("tr"); totTr.className = "tot-row";
      const tdLbl = document.createElement("td"); tdLbl.colSpan = 6; tdLbl.className = "l";
      tdLbl.textContent = T("Tổng ({n} lệnh) · Dòng tiền ròng: {net} đ", { n: r.rows.length, net: Num.fmt(r.totals.netFlow, 0) }) + (skipped ? " · " + T("⚠ chưa tính {k} dòng lỗi", { k: skipped }) : "");
      totTr.append(tdLbl);
      for (const v of [r.totals.gross, r.totals.exchFee, r.totals.totalFee, r.totals.tax, r.totals.netFlow]) {
        const td = document.createElement("td"); td.textContent = Num.fmt(v, 0); totTr.append(td);
      }
      if (!isBond) { const td = document.createElement("td"); td.textContent = "—"; totTr.append(td); }
      tbl.tBodies[0].append(totTr);
      wrap.append(tbl); out.append(wrap);
    };

    modeSel.onchange = () => { ta.value = modeSel.value === "bond" ? DEF_BOND : DEF_EQ; runBatch(); };
    ta.addEventListener("input", Dom.debounce(runBatch, 180));

    const acts = document.createElement("div"); acts.className = "dlg-acts";
    const warnSkipped = () => say("warn", "⚠ Bảng vừa xuất chưa có {k} dòng lỗi.", { k: skipped });
    const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
    csvBtn.onclick = () => {
      if (!lastCsv) return;
      const blob = new Blob([lastCsv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = modeSel.value === "bond" ? "batch-bond-check.csv" : "batch-equity-check.csv";
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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

  return { buildTsv, printSheet, futuresExpiryOfMonth, yearExpirySchedule, lookupCalendar, openCalendarDialog, batchEquity, batchBond, openBatchDialog };
})();
