// Đổi ngày Âm ↔ Dương nhanh, tính khoảng cách giữa 2 mốc ngày và cộng/trừ ngày (kèm mốc 49 ngày, 100 ngày, 1 năm âm).
const DateCalc = (() => {
  const MIN_JD = LunarCal.jdFromDate(1, 1, LunarCal.MIN_YEAR);
  const MAX_JD = LunarCal.jdFromDate(31, 12, LunarCal.MAX_YEAR);
  const inRange = jd => jd >= MIN_JD && jd <= MAX_JD;

  function solarToLunar(d, m, y) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR) return { error: "Chỉ hỗ trợ năm {min}–{max}.", params: { min: LunarCal.MIN_YEAR, max: LunarCal.MAX_YEAR } };
    if (!LunarCal.validSolar(d, m, y)) return { error: "Ngày dương {d}/{m}/{y} không tồn tại.", params: { d, m, y } };
    const jd = LunarCal.jdFromDate(d, m, y);
    return { jd, solar: { d, m, y }, lunar: LunarCal.fromJd(jd), pair: CanChi.day(jd), weekday: LunarCal.weekday(jd) };
  }

  function lunarToSolar(d, m, y, leap = false) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR) return { error: "Chỉ hỗ trợ năm {min}–{max}.", params: { min: LunarCal.MIN_YEAR, max: LunarCal.MAX_YEAR } };
    if (m < 1 || m > 12 || d < 1 || d > 30) return { error: "Ngày/tháng không hợp lệ: {d}/{m}/{y}.", params: { d, m, y } };
    if (leap && LunarCal.leapMonthOf(y) !== m) {
      const lm = LunarCal.leapMonthOf(y);
      return lm
        ? { error: "Năm âm {y} nhuận tháng {lm}, không có tháng {m} nhuận.", params: { y, lm, m } }
        : { error: "Năm âm {y} không có tháng nhuận.", params: { y } };
    }
    const jd = LunarCal.toJd(d, m, y, !!leap);
    if (jd === null) {
      const n = LunarCal.fromJd(LunarCal.toJd(1, m, y, !!leap)).monthLen;
      return { error: "Ngày âm {d}/{m}/{y} không tồn tại (tháng này chỉ có {n} ngày).", params: { d, m, y, n } };
    }
    if (!inRange(jd)) return { error: "Chỉ hỗ trợ năm {min}–{max}.", params: { min: LunarCal.MIN_YEAR, max: LunarCal.MAX_YEAR } };
    return { jd, solar: LunarCal.jdToDate(jd), lunar: LunarCal.fromJd(jd), pair: CanChi.day(jd), weekday: LunarCal.weekday(jd) };
  }

  // Exact Y/M/D difference between two solar dates (lo <= hi).
  function ymdSpan(loJd, hiJd) {
    const a = LunarCal.jdToDate(loJd), b = LunarCal.jdToDate(hiJd);
    let y = b.y - a.y, m = b.m - a.m, d = b.d - a.d;
    if (d < 0) {
      m--;
      const pm = b.m === 1 ? 12 : b.m - 1, py = b.m === 1 ? b.y - 1 : b.y;
      const daysInPrev = LunarCal.jdFromDate(1, b.m, b.y) - LunarCal.jdFromDate(1, pm, py);
      d += daysInPrev;
    }
    if (m < 0) { y--; m += 12; }
    return { y, m, d };
  }

  function diff(jdA, jdB) {
    if (!Number.isInteger(jdA) || !Number.isInteger(jdB) || !inRange(jdA) || !inRange(jdB)) return null;
    const days = jdB - jdA, abs = Math.abs(days), lo = Math.min(jdA, jdB), hi = Math.max(jdA, jdB);
    let weekdays = 0;
    for (let jd = lo + 1; jd <= hi; jd++) { const wd = LunarCal.weekday(jd); if (wd !== 0 && wd !== 6) weekdays++; }
    const trading = typeof TradingDays !== "undefined" ? TradingDays.countTradingDays(jdA, jdB) : null;
    return { days, abs, weeks: Math.floor(abs / 7), remDays: abs % 7, span: ymdSpan(lo, hi), weekdays: days < 0 ? -weekdays : weekdays, trading };
  }

  function offsetDays(jd, delta) {
    if (!Number.isInteger(jd) || !Number.isFinite(delta)) return null;
    const target = jd + Math.trunc(delta);
    if (!inRange(target)) return null;
    return { jd: target, solar: LunarCal.jdToDate(target), lunar: LunarCal.fromJd(target), weekday: LunarCal.weekday(target) };
  }

  // Same lunar day/month after N lunar years (clamps day 30 → 29 if target month is 29 days).
  function offsetLunarYears(jd, years) {
    if (!Number.isInteger(jd) || !Number.isInteger(years)) return null;
    const l = LunarCal.fromJd(jd), ty = l.y + years;
    if (ty < LunarCal.MIN_YEAR || ty > LunarCal.MAX_YEAR) return null;
    let target = LunarCal.toJd(l.d, l.m, ty, false), adjusted = false;
    if (target === null && l.d === 30) { target = LunarCal.toJd(29, l.m, ty, false); adjusted = true; }
    if (target === null || !inRange(target)) return null;
    return { jd: target, solar: LunarCal.jdToDate(target), lunar: LunarCal.fromJd(target), weekday: LunarCal.weekday(target), adjusted };
  }

  return { solarToLunar, lunarToSolar, diff, offsetDays, offsetLunarYears };
})();
