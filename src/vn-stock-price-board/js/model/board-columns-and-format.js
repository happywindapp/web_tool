// Board number formats + column definitions; rowCells() is shared by the table view and the CSV export.
const Fmt = (() => {
  const en = (n, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const price = p => typeof p === "string" ? p : p ? en(p, 2) : "";
  const priceOf = (q, p) => q.bond && typeof p === "number" ? p ? en(p, 3) : "" : price(p);
  const priceFor = (sym, p) => priceOf({ bond: WatchParse.isBond(sym) }, p);
  // unit "x10" keeps the feed's 10-share lots (like most boards); "share" shows real share counts.
  const vol = (v, unit) => v ? en(unit === "share" ? v * 10 : v) : "";
  const signed = (n, d = 2) => n > 0 ? "+" + en(n, d) : n < 0 ? "-" + en(-n, d) : en(0, d);
  const chg = (q, n) => q.last ? signed(n, q.bond ? 3 : 2) : "";
  const pct = (q, n) => q.last ? signed(n) + "%" : "";
  const big = n => n >= 1e9 ? en(n / 1e9, 2) + "B" : n >= 1e6 ? en(n / 1e6, 2) + "M" : n >= 1e3 ? en(n / 1e3, 1) + "K" : n ? en(n) : "";
  return { en, price, priceOf, priceFor, vol, signed, chg, pct, big };
})();

const BoardCols = (() => {
  const tone = QuoteModel.tone;
  const P = (q, p) => ({ t: Fmt.priceOf(q, p), c: tone(p, q) });
  // Futures and bond volumes are single contracts / bonds, never shown ×10.
  const un = (q, o) => QuoteModel.lotOf(q) === 1 ? "" : o.unit;
  const V = (q, v, p, o) => ({ t: Fmt.vol(v, un(q, o)), c: tone(p, q) });
  const bn = (q, v) => v > 0 ? Fmt.en(v, v >= 100 ? 0 : q.bond && v < 1 ? 3 : 1) : "";
  const book = (side, i, g) => [
    { k: `${side}${i + 1}p`, g, h: "Giá {n}", n: i + 1, cls: i ? "lv23" : "", f: q => P(q, q[side === "b" ? "bids" : "asks"][i].p) },
    { k: `${side}${i + 1}v`, g, h: "KL {n}", n: i + 1, cls: i ? "lv23" : "", f: (q, o) => { const l = q[side === "b" ? "bids" : "asks"][i]; return V(q, l.v, l.p, o); } },
  ];
  // g = header group; opt = toolbar option that shows the column; sort = sortable by this quote field.
  const COLS = [
    { k: "sym", h: "Mã", sort: "sym", f: q => ({ t: q.sym, c: tone(q.last || q.ref, q) }) },
    { k: "ceil", h: "Trần", cls: "cf", f: q => ({ t: Fmt.price(q.ceil), c: "ceil" }) },
    { k: "floor", h: "Sàn", cls: "cf", f: q => ({ t: Fmt.price(q.floor), c: "floor" }) },
    { k: "ref", h: "TC", f: q => ({ t: Fmt.priceOf(q, q.ref), c: "ref" }) },
    ...book("b", 2, "Bên mua"), ...book("b", 1, "Bên mua"), ...book("b", 0, "Bên mua"),
    { k: "last", g: "Khớp lệnh", h: "Giá", sort: "last", cls: "mt", f: q => P(q, q.last) },
    { k: "lastVol", g: "Khớp lệnh", h: "KL", cls: "mt", f: (q, o) => V(q, q.lastVol, q.last, o) },
    { k: "chg", g: "Khớp lệnh", h: "+/-", sort: "chg", cls: "mt", f: q => ({ t: Fmt.chg(q, q.chg), c: tone(q.last, q) }) },
    { k: "pct", g: "Khớp lệnh", h: "%", sort: "pct", cls: "mt", f: q => ({ t: Fmt.pct(q, q.pct), c: tone(q.last, q) }) },
    ...book("a", 0, "Bên bán"), ...book("a", 1, "Bên bán"), ...book("a", 2, "Bên bán"),
    { k: "totVol", h: "Tổng KL", sort: "totVol", f: (q, o) => ({ t: Fmt.vol(q.totVol, un(q, o)), c: "" }) },
    { k: "val", h: "GTGD (tỷ)", sort: "val", f: q => ({ t: bn(q, q.val), c: "" }) },
    // Bond tab only (opt "bond"): put-through value (PtView.decorateBonds), coupon, rate type, current yield, maturity, years left, issuer (BondInfo.decorate).
    { k: "bdPt", h: "Thoả thuận (tỷ)", sort: "ptVal", cls: "bd-pt", opt: "bond", f: q => ({ t: bn(q, q.ptVal), c: "" }) },
    { k: "bdRate", g: "Trái phiếu", h: "Lãi suất", sort: "bdRate", opt: "bond", f: q => ({ t: q.bond?.terms?.coupon ? Fmt.en(q.bond.terms.coupon, 2) + "%" : "", c: "" }) },
    { k: "bdKind", g: "Trái phiếu", h: "Loại lãi", opt: "bond", f: q => { const t = q.bond?.terms; return { t: t?.convert ? T("Chuyển đổi") : t?.kind === "fixed" ? T("Cố định") : t?.kind === "float" ? T("Thả nổi") : "", c: "" }; } },
    { k: "bdYield", g: "Trái phiếu", h: "LS/giá", sort: "bdYield", opt: "bond", f: q => ({ t: q.bondCalc?.curYield ? Fmt.en(q.bondCalc.curYield, 2) + "%" : "", c: "" }) },
    { k: "bdMature", g: "Trái phiếu", h: "Đáo hạn", sort: "bdLeft", opt: "bond", f: q => ({ t: BondMath.dmy(q.bond?.terms?.mature), c: "" }) },
    { k: "bdLeft", g: "Trái phiếu", h: "Còn (năm)", sort: "bdLeft", opt: "bond", f: q => { const y = q.bondCalc?.years; return { t: Number.isFinite(y) ? Fmt.en(Math.max(0, y), 1) : "", c: y < 0.25 && Number.isFinite(y) ? "down" : "" }; } },
    { k: "bdIssuer", g: "Trái phiếu", h: "TCPH", cls: "bd-is", opt: "bond", f: q => ({ t: BondMath.shortIssuer(q.bond?.terms?.issuer || ""), c: "" }) },
    { k: "high", g: "Giá", h: "Cao", opt: "hl", f: q => P(q, q.high) },
    { k: "low", g: "Giá", h: "Thấp", opt: "hl", f: q => P(q, q.low) },
    // The feed rounds the average to 2 decimals, bonds included.
    { k: "avg", g: "Giá", h: "TB", opt: "hl", f: q => ({ t: Fmt.price(q.avg), c: tone(q.avg, q) }) },
    { k: "fBuy", g: "ĐTNN", h: "Mua", sort: "fBuy", opt: "fr", f: (q, o) => ({ t: Fmt.vol(q.fBuy, un(q, o)), c: "" }) },
    { k: "fSell", g: "ĐTNN", h: "Bán", sort: "fSell", opt: "fr", f: (q, o) => ({ t: Fmt.vol(q.fSell, un(q, o)), c: "" }) },
    { k: "fNet", g: "ĐTNN", h: "Ròng", sort: "fNet", opt: "fr", f: (q, o) => {
      const n = q.fNet || 0;
      if (!n) return { t: "", c: "" };
      const v = un(q, o) === "share" ? n * 10 : n;
      return { t: (v > 0 ? "+" : "-") + Fmt.en(Math.abs(v)), c: v > 0 ? "up" : "down" };
    } },
    { k: "room", g: "ĐTNN", h: "Room", opt: "fr", f: q => ({ t: Fmt.big(q.room), c: "" }) },
    // Futures tab only (opt "fut"): open interest, basis vs VN30 (set by the poll), maturity, trading days left.
    { k: "oi", g: "Phái sinh", h: "OI", opt: "fut", f: q => ({ t: q.fut ? Fmt.en(q.fut.oi) : "", c: "" }) },
    { k: "basis", g: "Phái sinh", h: "Basis", opt: "fut", f: q => { const b = q.fut ? q.fut.basis : NaN; return { t: Number.isFinite(b) ? Fmt.signed(b, 1) : "", c: b > 0 ? "up" : b < 0 ? "down" : "" }; } },
    { k: "mature", g: "Phái sinh", h: "Đáo hạn", opt: "fut", f: q => ({ t: q.fut ? q.fut.mature : "", c: "" }) },
    { k: "futDays", g: "Phái sinh", h: "Còn (phiên)", opt: "fut", f: q => ({ t: q.fut && Number.isFinite(q.fut.tradeDays) ? String(q.fut.tradeDays) : "", c: "" }) },
    // Covered Warrant tab only (opt "cw"): underlying, break-even, premium/discount %, moneyness, gearing, calendar days left.
    { k: "cwUnd", g: "Chứng quyền", h: "CK CS", sort: "cwUnd", opt: "cw", f: q => ({ t: q.cwCalc ? `${q.cwCalc.underlying}${q.cwCalc.uPct != null ? ` ${Fmt.signed(q.cwCalc.uPct, 1)}%` : ""}` : (q.cw?.underlying || ""), c: q.cwCalc?.uPct > 0 ? "up" : q.cwCalc?.uPct < 0 ? "down" : "" }) },
    { k: "cwBe", g: "Chứng quyền", h: "Hoà vốn", sort: "cwBe", opt: "cw", f: q => ({ t: q.cwCalc?.breakEven ? Fmt.price(q.cwCalc.breakEven) : "", c: "" }) },
    { k: "cwPrem", g: "Chứng quyền", h: "Độ lệch", sort: "cwPrem", opt: "cw", f: q => { const v = q.cwCalc?.premiumPct; return { t: Number.isFinite(v) ? Fmt.signed(v, 1) + "%" : "", c: v <= 0 ? "up" : v > 15 ? "down" : "" }; } },
    { k: "cwState", g: "Chứng quyền", h: "Trạng thái", opt: "cw", f: q => { const m = q.cwCalc?.moneyness || ""; return { t: m, c: m === "ITM" ? "up" : m === "OTM" ? "down" : m === "ATM" ? "ref" : "" }; } },
    { k: "cwGear", g: "Chứng quyền", h: "Đòn bẩy", sort: "cwGear", opt: "cw", f: q => ({ t: Number.isFinite(q.cwCalc?.gearing) ? Fmt.en(q.cwCalc.gearing, 1) + "×" : "", c: "" }) },
    { k: "cwDays", g: "Chứng quyền", h: "Còn (ng)", sort: "cwDays", opt: "cw", f: q => ({ t: Number.isFinite(q.cwCalc?.calDays) ? String(q.cwCalc.calDays) : "", c: q.cwCalc?.calDays <= 14 ? "down" : "" }) },
    // Own target price (Notes.decorate sets q.target) and the distance to it from the current price.
    { k: "target", g: "Của bạn", h: "Mục tiêu", opt: "tg", f: q => ({ t: q.target ? Fmt.priceOf(q, q.target) : "", c: "" }) },
    { k: "toTarget", g: "Của bạn", h: "Còn", opt: "tg", f: q => { const p = q.last || q.ref, u = q.target > 0 && p > 0 ? (q.target / p - 1) * 100 : null;
      return { t: u == null ? "" : Fmt.signed(u, 1) + "%", c: u > 0 ? "up" : u < 0 ? "down" : "" }; } },
    // Held position (Portfolio.decorate sets q.pos): share quantity and unrealized P&L %.
    { k: "posQty", g: "Vị thế", h: "SL", opt: "pos", f: q => ({ t: q.pos ? Fmt.en(q.pos.qty) : "", c: "" }) },
    { k: "posPnl", g: "Vị thế", h: "Lãi/Lỗ", opt: "pos", f: q => ({ t: q.pos ? q.pos.pnlPct == null ? "–" : Fmt.signed(q.pos.pnlPct, 1) + "%" : "", c: q.pos ? (q.pos.pnlVnd > 0 ? "up" : q.pos.pnlVnd < 0 ? "down" : "ref") : "" }) },
  ];

  // compact and the bond tab (thin books, no price band) drop price levels 2–3 and ceiling/floor (filtered here, not CSS, so group colspans stay right).
  const visible = o => COLS.filter(c => (!c.opt || o[c.opt]) && !((o.compact || o.bond) && (c.cls === "lv23" || c.cls === "cf")));
  const rowCells = (q, o) => visible(o).map(c => c.f(q, o));

  // dir 1 = ascending, -1 = descending; symbols tie-break so the order is stable between polls.
  const sortVal = (q, key) => {
    if (key === "cwUnd") return q.cw?.underlying || "";
    if (key === "cwBe") return q.cwCalc?.breakEven ?? null;
    if (key === "cwPrem") return q.cwCalc?.premiumPct ?? null;
    if (key === "cwGear") return q.cwCalc?.gearing ?? null;
    if (key === "cwDays") return q.cwCalc?.calDays ?? null;
    if (key === "bdRate") return q.bond?.terms?.coupon || null;
    if (key === "bdYield") return q.bondCalc?.curYield ?? null;
    if (key === "bdLeft") return q.bondCalc?.days ?? null;
    return q[key];
  };
  function sortQuotes(list, key, dir) {
    if (!key) return list;
    return [...list].sort((a, b) => {
      if (key === "sym" || key === "cwUnd") return String(sortVal(a, key)).localeCompare(String(sortVal(b, key))) * dir || a.sym.localeCompare(b.sym);
      const va = sortVal(a, key), vb = sortVal(b, key);
      const na = va == null || !Number.isFinite(va), nb = vb == null || !Number.isFinite(vb);
      if (na && nb) return a.sym.localeCompare(b.sym);
      if (na) return 1;
      if (nb) return -1;
      return (va - vb) * dir || a.sym.localeCompare(b.sym);
    });
  }

  // A sort left over from another tab, or whose column is switched off, does not apply here.
  const activeSort = (s, o) => s.key && visible(o).some(c => c.sort === s.key) ? s : { key: "", dir: 0 };

  return { COLS, visible, rowCells, sortQuotes, activeSort };
})();
