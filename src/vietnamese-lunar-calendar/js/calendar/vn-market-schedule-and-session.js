// Lịch phiên giao dịch VN (UTC+7), tính ngược thanh toán T−2 / GDKHQ↔ĐKCC và mốc định kỳ ETF quý + hạn nộp BCTC (TT 96/2020).
// Chỉ đọc API công khai của TradingDays — KHÔNG sửa trading-days-vn.js.
const MarketSchedule = (() => {
  const pad = n => String(n).padStart(2, "0");
  const hms = secs => {
    const t = Math.max(0, Math.floor(secs));
    return `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
  };
  const SESSIONS = [
    [0, 9 * 3600, "pre", "Trước giờ giao dịch", "Mở cửa / ATO", false],
    [9 * 3600, 9 * 3600 + 900, "ato", "Phiên ATO (HOSE) · Liên tục (HNX/UPCoM)", "Liên tục sáng", true],
    [9 * 3600 + 900, 11 * 3600 + 1800, "cont-am", "Khớp lệnh liên tục sáng", "Nghỉ trưa", true],
    [11 * 3600 + 1800, 13 * 3600, "lunch", "Nghỉ trưa", "Mở cửa chiều", false],
    [13 * 3600, 14 * 3600 + 1800, "cont-pm", "Khớp lệnh liên tục chiều", "Phiên ATC", true],
    [14 * 3600 + 1800, 14 * 3600 + 2700, "atc", "Phiên ATC (HOSE/HNX)", "Sau giờ", true],
    [14 * 3600 + 2700, 15 * 3600, "plo", "Sau giờ (PLO HNX) / Thỏa thuận", "Đóng cửa", true],
    [15 * 3600, 86400, "closed", "Đã đóng cửa", "Mở cửa phiên tới", false],
  ];

  // Current VN (UTC+7) wall-clock components regardless of host timezone.
  function vnNowParts(nowMs = Date.now()) {
    const d = new Date(nowMs + 7 * 3600e3);
    const jd = LunarCal.jdFromDate(d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear());
    const secOfDay = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
    return { jd, secOfDay };
  }

  function sessionStatus(nowMs = Date.now()) {
    const { jd, secOfDay } = vnNowParts(nowMs);
    const tr = TradingDays.isTradingDay(jd);
    if (!tr || !tr.ok) {
      const nextJd = TradingDays.adjust(jd, "following");
      return { phase: "holiday", open: false, label: "Nghỉ giao dịch", nextLabel: "Mở cửa phiên tới", nextJd, countdown: null };
    }
    for (const [a, b, phase, label, nextLabel, open] of SESSIONS) {
      if (secOfDay >= a && secOfDay < b) {
        const nextJd = phase === "closed" ? TradingDays.addTradingDays(jd, 1) : jd;
        const leftSec = phase === "closed" ? null : (b - secOfDay);
        return { phase, open, label, nextLabel, nextJd, countdown: leftSec !== null ? hms(leftSec) : null };
      }
    }
    return { phase: "closed", open: false, label: "Đã đóng cửa", nextLabel: "Mở cửa phiên tới", nextJd: TradingDays.addTradingDays(jd, 1), countdown: null };
  }

  // Latest trade date `t` such that addTradingDays(t, cycle) <= targetJd.
  function latestTradeToSettleBy(targetInput, cycle = 2) {
    const targetJd = Number.isInteger(targetInput) ? targetInput : TradingDays.fromIso(targetInput);
    if (!Number.isInteger(targetJd)) return null;
    const settleJd = TradingDays.adjust(targetJd, "preceding");
    if (settleJd === null) return null;
    const tradeJd = TradingDays.addTradingDays(settleJd, -cycle);
    return tradeJd === null ? null : { tradeJd, settleJd, shifted: settleJd !== targetJd };
  }

  function exDateFromRecord(recordInput) {
    const jd = Number.isInteger(recordInput) ? recordInput : TradingDays.fromIso(recordInput);
    if (!Number.isInteger(jd)) return null;
    const tr = TradingDays.isTradingDay(jd);
    const recordJd = tr && tr.ok ? jd : TradingDays.adjust(jd, "preceding");
    const exJd = recordJd !== null ? TradingDays.addTradingDays(recordJd, -1) : null;
    return exJd === null ? null : { exJd, recordJd, warnHoliday: !(tr && tr.ok) };
  }

  function recordDateFromEx(exInput) {
    const jd = Number.isInteger(exInput) ? exInput : TradingDays.fromIso(exInput);
    if (!Number.isInteger(jd)) return null;
    const tr = TradingDays.isTradingDay(jd);
    const exJd = tr && tr.ok ? jd : TradingDays.adjust(jd, "following");
    const recordJd = exJd !== null ? TradingDays.addTradingDays(exJd, 1) : null;
    return recordJd === null ? null : { recordJd, exJd, warnHoliday: !(tr && tr.ok) };
  }

  const eventsCache = new Map();
  // Quarterly ETF rebalance (3rd Friday of Mar/Jun/Sep/Dec) & TT 96/2020 financial reporting deadlines.
  function eventsOfYear(y) {
    if (y < LunarCal.MIN_YEAR || y > LunarCal.MAX_YEAR) return [];
    if (eventsCache.has(y)) return eventsCache.get(y);
    const out = [];
    for (const m of [3, 6, 9, 12]) {
      const first = LunarCal.jdFromDate(1, m, y);
      const wd1 = LunarCal.weekday(first);
      const firstFri = first + ((5 - wd1 + 7) % 7);
      const thirdFri = firstFri + 14;
      const jd = TradingDays.adjust(thirdFri, "preceding");
      if (jd !== null) out.push({ jd, kind: "etf", code: "E", q: m / 3, y, label: "ETF Q" + (m / 3) + "/" + y, shifted: jd !== thirdFri });
    }
    const bctc = [
      [20, 1, "Hạn BCTC Q4 (công ty mẹ)"],
      [31, 3, "Hạn BCTC năm kiểm toán"],
      [20, 4, "Hạn BCTC Q1 (công ty mẹ)"],
      [20, 7, "Hạn BCTC Q2 (công ty mẹ)"],
      [14, 8, "Hạn BCTC bán niên soát xét"],
      [20, 10, "Hạn BCTC Q3 (công ty mẹ)"],
    ];
    for (const [d, m, label] of bctc) {
      const raw = LunarCal.jdFromDate(d, m, y);
      const jd = TradingDays.adjust(raw, "following");
      if (jd !== null) out.push({ jd, kind: "bctc", code: "B", label, shifted: jd !== raw });
    }
    out.sort((a, b) => a.jd - b.jd);
    eventsCache.set(y, out);
    return out;
  }

  function eventsOnJd(jd) {
    const y = LunarCal.jdToDate(jd).y;
    return eventsOfYear(y).filter(e => e.jd === jd);
  }

  function nextEtfEvent(jd) {
    const y = LunarCal.jdToDate(jd).y;
    const hit = eventsOfYear(y).find(e => e.kind === "etf" && e.jd >= jd)
      || eventsOfYear(y + 1).find(e => e.kind === "etf");
    return hit || null;
  }

  return { vnNowParts, sessionStatus, latestTradeToSettleBy, exDateFromRecord, recordDateFromEx, eventsOfYear, eventsOnJd, nextEtfEvent };
})();
