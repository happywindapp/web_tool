const EquityTrades = (() => {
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
        jd = tbl.date(row, 0, EquityFeesWac.toJd);
        if (!Number.isInteger(jd)) return { error: T("Dòng {i}: ngày \"{d}\" chưa đúng dd/mm/yyyy hoặc yyyy-mm-dd.", { i, d: dateStr }) };
      }
      const qty = tbl.num(row, 2).value;
      const price = (side.startsWith("DIV_") ? tbl.num : tbl.price)(row, 3).value;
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
      trades.push({ line: i, date: jd ? EquityFeesWac.toVn(jd) : "", jd, side, qty: Number.isFinite(qty) ? qty : 0, price: Number.isFinite(price) ? price : 0, feeRate });
    }
    if (!trades.length) return { error: T("Vui lòng nhập ít nhất 1 giao dịch mua hoặc bán.") };
    return { trades, notes: tbl.notes(), error: null };
  }

  return { parseTradesText };
})();
