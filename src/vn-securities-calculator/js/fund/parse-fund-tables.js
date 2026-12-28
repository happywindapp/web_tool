const FundTables = (() => {
  const { toVn } = DayCount;
  // Parses ETF creation basket lines: "ticker, qty, price" (comma, semicolon, or tab separated).
  function parseBasketText(text) {
    const tbl = PasteTable.read(text, { min: 3, max: 3 });
    const items = [];
    for (const row of tbl.rows) {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 1, 2) && /mã|ticker|symbol|code/i.test(row.line)) continue;
      if (row.problem) return { items: [], error: row.problem, badField: "basketText" };
      if (parts.length < 3) {
        return { items: [], error: T("Dòng {n} của rổ ETF cần đủ 3 cột: Mã CK, Số lượng, Giá (đ).", { n }), badField: "basketText" };
      }
      const ticker = parts[0].toUpperCase();
      const qty = tbl.num(row, 1).value;
      const price = tbl.price(row, 2).value;
      if (!/\p{L}/u.test(ticker)) return { items: [], error: T("Dòng {n}: chưa có mã chứng khoán.", { n }), badField: "basketText" };
      if (!Number.isFinite(qty) || qty <= 0) return { items: [], error: T("Dòng {n} ({tk}): số lượng phải > 0.", { n, tk: ticker }), badField: "basketText" };
      if (!Number.isFinite(price) || price < 0) return { items: [], error: T("Dòng {n} ({tk}): giá phải ≥ 0.", { n, tk: ticker }), badField: "basketText" };
      items.push({ idx: items.length + 1, ticker, qty, price, value: qty * price });
    }
    if (!items.length) return { items: [], error: T("Chưa nhập rổ chứng khoán thành phần."), badField: "basketText" };
    return { items, notes: tbl.notes(), error: null, badField: null };
  }

  // Calc 1: NAV/CCQ & open-end fund unit subscription (TT 98/2020/TT-BTC Art. 2 & 20).
  // Parses dated cash flows for XIRR: "date, amount" (negative = outflow/deposit, positive = inflow/ending value).
  function parseCashflowsText(text) {
    if (!String(text ?? "").trim()) return { items: [], error: T("Chưa nhập danh sách dòng tiền theo ngày."), badField: "cashflowsText" };
    const tbl = PasteTable.read(text, { min: 2, max: 2 });
    const items = [];
    for (const row of tbl.rows) {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 0, 1) && /ngày|date/i.test(row.line)) continue;
      if (row.problem) return { items: [], error: row.problem, badField: "cashflowsText" };
      if (parts.length < 2) {
        return { items: [], error: T("Dòng {n}: cần đủ 2 cột Ngày (dd/mm/yyyy) và Dòng tiền.", { n }), badField: "cashflowsText" };
      }
      const jd = tbl.date(row, 0);
      if (!Number.isInteger(jd)) {
        return { items: [], error: T("Dòng {n}: ngày \"{d}\" không hợp lệ (dd/mm/yyyy hoặc YYYY-MM-DD).", { n, d: parts[0] }), badField: "cashflowsText" };
      }
      const amount = tbl.num(row, 1).value;
      if (!Number.isFinite(amount)) {
        return { items: [], error: T("Dòng {n}: dòng tiền không phải số hợp lệ.", { n }), badField: "cashflowsText" };
      }
      items.push({ idx: items.length + 1, jd, date: toVn(jd), amount, note: parts[2] || "" });
    }
    if (items.length < 2) return { items: [], error: T("XIRR cần tối thiểu 2 dòng tiền theo ngày."), badField: "cashflowsText" };
    return { items, notes: tbl.notes(), error: null, badField: null };
  }

  // Parses NAV valuation series for TWR: "date, valueBeforeCF[, cashflow]".
  function parseNavSeriesText(text) {
    if (!String(text ?? "").trim()) return { items: [], error: T("Chưa nhập chuỗi định giá NAV theo ngày."), badField: "navSeriesText" };
    const tbl = PasteTable.read(text, { min: PasteTable.orZero(2), max: 3 });
    const items = [];
    for (const row of tbl.rows) {
      const n = row.n, parts = row.cells;
      if (PasteTable.heading(row, 0, 1) && /ngày|date/i.test(row.line)) continue;
      if (row.problem) return { items: [], error: row.problem, badField: "navSeriesText" };
      if (parts.length < 2) {
        return { items: [], error: T("Dòng {n}: cần tối thiểu 2 cột Ngày và Giá trị NAV.", { n }), badField: "navSeriesText" };
      }
      const jd = tbl.date(row, 0);
      if (!Number.isInteger(jd)) {
        return { items: [], error: T("Dòng {n}: ngày \"{d}\" không hợp lệ (dd/mm/yyyy).", { n, d: parts[0] }), badField: "navSeriesText" };
      }
      const navVal = tbl.num(row, 1).value;
      if (!Number.isFinite(navVal) || navVal <= 0) {
        return { items: [], error: T("Dòng {n}: giá trị NAV phải > 0.", { n }), badField: "navSeriesText" };
      }
      const cf = parts[2] ? tbl.num(row, 2).value : 0;
      if (!Number.isFinite(cf)) return { items: [], error: T("Dòng {n}: dòng tiền nạp/rút không hợp lệ.", { n }), badField: "navSeriesText" };
      items.push({ idx: items.length + 1, jd, date: toVn(jd), navVal, cf });
    }
    if (items.length < 2) return { items: [], error: T("Cần tối thiểu 2 mốc ngày định giá để tính TWR."), badField: "navSeriesText" };
    items.sort((a, b) => a.jd - b.jd);
    return { items, notes: tbl.notes(), error: null, badField: null };
  }

  return { parseBasketText, parseCashflowsText, parseNavSeriesText };
})();
