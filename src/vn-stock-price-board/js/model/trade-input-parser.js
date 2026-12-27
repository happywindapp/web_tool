// Pure: typed / pasted trade fields → ledger entry. Understands dd/mm/yyyy, VN and EN number separators, "0,15%" or đồng amounts.
const TradeInput = (() => {
  const SELL_TAX = 0.1, DIV_TAX = 5, PAR = 10000;
  // Selling dividend / bonus shares also owes 5% of par value, or of the price when that is lower.
  const bonusTax = (qty, price, bonus) => Math.round(Math.min(qty, bonus) * Math.min(PAR, price * 1000) * DIV_TAX / 100);
  const fold = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
  const isAmbiguous = s => /^[1-9]\d{0,2}[.,]\d{3}$/.test(clean(s));
  const clean = s => String(s ?? "").replace(/[\s\u00a0\x22\x27]/g, "").replace(/(đ|vnd|vnđ)$/i, "");

  // "1,234" / "1.234" is one thousand… or 1.234: grouping says which reading wins; anything else is unambiguous.
  function number(raw, grouping = true) {
    let s = clean(raw);
    if (!/^\d[\d.,]*$/.test(s)) return NaN;
    const last = Math.max(s.lastIndexOf(","), s.lastIndexOf(".")), sep = s[last], both = s.includes(",") && s.includes(".");
    if (last < 0) return Number(s);
    const count = s.split(sep).length - 1;
    if (both ? count > 1 : count > 1 || (grouping && isAmbiguous(s))) {
      if (both || !/^\d{1,3}([.,]\d{3})+$/.test(s)) return NaN;
      return Number(s.replace(/[.,]/g, ""));
    }
    const head = s.slice(0, last), tail = s.slice(last + 1);
    if (both && !/^\d{1,3}([.,]\d{3})+$/.test(head)) return NaN;
    return Number(head.replace(/[.,]/g, "") + "." + (tail || "0"));
  }

  // → "yyyy-mm-dd" or "" ; accepts dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, ddmmyyyy, yyyy-mm-dd, each with an optional time after it.
  function date(raw) {
    const s = String(raw ?? "").trim().replace(/[ T]\d{1,2}:.*$/, "");
    let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s) || /^(\d{2})(\d{2})(\d{4})$/.exec(s), y, mo, d;
    if (m) [, d, mo, y] = m; else if ((m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s))) [, y, mo, d] = m; else return "";
    const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`, t = new Date(iso + "T00:00:00Z");
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : "";
  }
  const dmy = iso => iso ? iso.split("-").reverse().join("/") : "";

  // Blank → default %, "0,15%" → % of gross, otherwise an amount in đồng (a small fraction is a % typed without its sign → NaN).
  function charge(raw, gross, defPct, asPct = false) {
    const s = clean(raw);
    if (!s) return Math.round(gross * defPct / 100);
    const pct = asPct || s.endsWith("%"), v = number(s.replace(/%$/, ""), !pct);
    return pct ? (v <= 100 ? Math.round(gross * v / 100) : NaN) : v < 100 && !Number.isInteger(v) ? NaN : Math.round(v);
  }

  // A lone "B" is Buy in B/S files but Bán in M/B files, so the caller says which (b).
  function type(raw, b = "") {
    const s = fold(raw);
    if (s === "b") return b;
    if (/^(mua|buy|m)\b/.test(s)) return "BUY";
    if (/^(ban|sell|s)\b/.test(s)) return "SELL";
    if (/^(so du dau|open)/.test(s)) return "OPEN";
    if (/^(quyen mua|rights)/.test(s)) return "RIGHTS";
    if (/^(div_cash|cash div)/.test(s) || /^co tuc.*\b(tien|tm)\b/.test(s)) return "DIV_CASH";
    if (/^(cp thuong|co phieu thuong|div_stock|stock div|bonus)/.test(s) || /^co tuc.*\b(cp|co phieu|thuong)\b/.test(s)) return "DIV_STOCK";
    return "";
  }

  // bonus: unsold dividend / bonus shares, for the default tax of a sale.
  // r: { id?, sym, date (iso), type, qty, price (thousand đ), fee, tax (text), note?, eventId? } → { entry } or { err: Vietnamese key }.
  function build(r, { today, feePct = 0.15, feeIsPct = false, taxIsPct = false, bonus = 0 }) {
    const sym = String(r.sym ?? "").trim().toUpperCase();
    if (!WatchParse.isSymbol(sym)) return { err: "Mã không hợp lệ" };
    if (!Ledger.TYPES.includes(r.type)) return { err: "Loại lệnh không hợp lệ" };
    if (!r.date && r.type !== "OPEN") return { err: "Ngày không hợp lệ (dd/mm/yyyy)" };
    if (r.date > today) return { err: "Ngày nằm trong tương lai" };
    if (!Number.isSafeInteger(r.qty) || r.qty <= 0) return { err: "Số lượng phải là số nguyên dương" };
    const price = r.type === "DIV_STOCK" ? 0 : r.price;
    if (r.type !== "DIV_STOCK" && !(price > 0 && Number.isFinite(price))) return { err: "Giá phải lớn hơn 0" };
    const gross = r.qty * price * 1000, trade = r.type === "BUY" || r.type === "SELL";
    const extra = r.type === "SELL" && bonus > 0 && !clean(r.tax) ? bonusTax(r.qty, price, bonus) : 0;
    const fee = charge(r.fee, gross, trade ? feePct : 0, feeIsPct), tax = extra + charge(r.tax, gross, r.type === "SELL" ? SELL_TAX : r.type === "DIV_CASH" ? DIV_TAX : 0, taxIsPct);
    if (!(fee >= 0) || !(tax >= 0) || (gross && fee + tax > gross)) return { err: "Phí hoặc thuế không hợp lệ (gõ % thì ghi cả dấu %, vd 0,15%)" };
    const { entries } = Ledger.clean([{ id: r.id || Ledger.newId(), sym, date: r.date || "", type: r.type, qty: r.qty, price, fee, tax, note: r.note, eventId: r.eventId, eventSig: r.eventSig, wait: r.wait, since: r.since }]);
    return entries.length ? { entry: entries[0] } : { err: "Dữ liệu lệnh không hợp lệ" };
  }

  return { fold, number, isAmbiguous, date, dmy, charge, type, build, bonusTax, SELL_TAX, DIV_TAX };
})();
