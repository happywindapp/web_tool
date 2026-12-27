// Pure bond facts (VNDirect "bonds" row → terms) and the figures derived from them at a price.
const BondMath = (() => {
  const FREQ = { ANNUAL: 1, SEMIANNUAL: 2, QUARTERLY: 4, MONTHLY: 12 };
  const iso = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : "";
  const pos = v => Number.isFinite(+v) && +v > 0 ? +v : 0;

  // The source has coupons such as 7375 (missing decimal point) → unknown rather than guessed.
  function terms(r) {
    const c = pos(r.couponRate);
    return { coupon: c < 30 ? c : 0, face: pos(r.faceValue), issue: iso(r.issuedDate), mature: iso(r.matureDate), freq: FREQ[r.frequencyInterestType] || 0,
      kind: r.interestType === "FIXED" ? "fixed" : r.interestType === "UNFIXED" ? "float" : "", convert: r.bondType === "CONVERT", issuer: String(r.issuer || "").trim(), vol: pos(r.issuedVol) };
  }

  // price in thousand VND; the board price includes accrued interest, so curYield is approximate.
  function calc(t, price, today) {
    if (!t) return null;
    const days = t.mature ? Math.round((Date.parse(t.mature) - Date.parse(today)) / 864e5) : null;
    return { days, years: days == null ? null : days / 365.25, curYield: t.coupon && t.face && price > 0 ? t.coupon * t.face / (price * 1000) : null };
  }

  const dmy = s => s ? s.split("-").reverse().join("/") : "";
  // Legal-form prefixes push the actual name out of a narrow column.
  const shortIssuer = s => s.replace(/^(Tổng\s+)?Công ty\s+(Cổ phần|CP|TNHH)(\s+(Một thành viên|MTV))?\s+/i, "").replace(/^Ngân hàng\s+(Thương mại\s+Cổ phần|TMCP)\s+/i, "NH ").replace(/^Ngân hàng\s+/i, "NH ");

  return { terms, calc, dmy, shortIssuer };
})();
