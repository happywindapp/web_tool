// Pure: what matters today on the Vietnamese exchange and calendar, always in Vietnam time (UTC+7) whatever the computer's time zone.
const TodayFacts = (() => {
  const { isTradingDay, adjust, fromIso, toIso, nextFuturesExpiry } = TradingDays;
  const isHoliday = jd => { const r = isTradingDay(jd); return !!r && !r.ok && r.reason !== "weekend"; };

  // Closed days in a row that hold a holiday → { from, to, reopen, label, now, estimated }; weekends inside are bridged, from / to are holidays.
  function closure(today) {
    let jd = today;
    while (isTradingDay(jd - 1)?.ok === false) jd--;
    if (isTradingDay(today).ok) jd = today;
    for (let i = 0; i < 400; i++, jd++) {
      if (!isHoliday(jd)) continue;
      const reopen = adjust(jd, "following");
      if (reopen === null) return null;
      if (reopen <= today) { jd = reopen; continue; }
      let to = reopen - 1;
      while (!isHoliday(to)) to--;
      const r = isTradingDay(jd);
      return { from: toIso(jd), to: toIso(to), reopen: toIso(reopen), label: r.label, now: jd <= today, estimated: r.estimated };
    }
    return null;
  }

  function of(now = new Date()) {
    const iso = QuoteModel.vnIso(now), jd = fromIso(iso);
    if (!Number.isInteger(jd)) return null;
    const lunar = LunarCal.fromJd(jd), buy = adjust(jd, "following"), settle = QuoteModel.settlementDate(now), exp = nextFuturesExpiry(jd);
    return {
      iso, weekday: LunarCal.weekday(jd), lunar: { d: lunar.d, m: lunar.m, leap: !!lunar.leap },
      phase: QuoteModel.phase(now),
      buy: buy && settle ? { on: toIso(buy), arrives: settle.iso, estimated: isTradingDay(settle.iso).estimated } : null,
      closure: closure(jd),
      expiry: exp ? { contract: exp.contract, on: toIso(exp.jd), days: exp.jd - jd, estimated: isTradingDay(exp.jd).estimated } : null,
    };
  }

  return { of };
})();
