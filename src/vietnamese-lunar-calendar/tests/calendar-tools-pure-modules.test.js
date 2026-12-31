// Unit tests for AuspiciousFinder, AnnualEvents (.ics), DateCalc, CompatCalc, VN30F futuresExpiry, and BackupData validation.
// Run: node --test src/vietnamese-lunar-calendar/tests/calendar-tools-pure-modules.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/calendar/auspicious-days-hours-almanac.js",
  "js/calendar/vietnam-solar-lunar-holidays.js",
  "js/calendar/trading-days-vn.js",
  "js/horoscope/birth-chart-pillars-and-feng-shui.js",
  "js/horoscope/pythagorean-numerology-name-and-birth.js",
  "js/horoscope/western-zodiac-and-element-balance.js",
  "js/sim/bazi-day-master-strength-useful-element.js",
  "js/i18n/personal-day-advice-vi-en.js",
  "js/calendar/personal-day-evaluation.js",
  "js/calendar/auspicious-day-finder.js",
  "js/calendar/annual-recurring-events.js",
  "js/calendar/date-converter-and-calculator.js",
  "js/horoscope/two-person-compatibility.js",
  "js/ui/personal-data-backup-dialog.js",
];

const ctx = vm.createContext({
  I18n: { add() {}, num: n => String(n) },
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "") : s,
  Dom: { esc: s => String(s ?? "") },
});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, CanChi, Almanac, TradingDays, PersonalDay, AuspiciousFinder, AnnualEvents, DateCalc, CompatCalc, BackupData };",
  ctx
);
const { LunarCal, CanChi, Almanac, TradingDays, PersonalDay, AuspiciousFinder, AnnualEvents, DateCalc, CompatCalc, BackupData } = ctx.M;

test("AuspiciousFinder: finds wedding days, filters weekends, avoids taboos and user birth clash", () => {
  const fromJd = LunarCal.jdFromDate(1, 3, 2026);
  const toJd = LunarCal.jdFromDate(31, 5, 2026);
  const pf = PersonalDay.profile({ d: 11, m: 1, y: 1986, hour: 1, minute: 30, male: true });
  const res = AuspiciousFinder.search({ fromJd, toJd, purpose: "wedding", dayFilter: "weekend", avoidTaboo: true, avoidClash: true, profile: pf, limit: 15 });
  assert.ok(res.items.length > 0);
  for (let i = 0; i < res.items.length; i++) {
    const it = res.items[i];
    const wd = LunarCal.weekday(it.jd);
    assert.ok(wd === 0 || wd === 6, "weekend filter respected");
    assert.equal(it.taboo.length, 0, "no taboo days");
    assert.ok(!Almanac.clashes(it.pair).some(q => q.idx === pf.chart.pillars.year.idx), "no age clash");
    if (i > 0) assert.ok(res.items[i - 1].score >= it.score, "sorted descending by score");
  }
});

test("AnnualEvents: resolves lunar memorial across solar years, clamps 30→29 on short months, handles Feb 29 solar, exports valid .ics", () => {
  const events = AnnualEvents.sanitize([
    { id: "e1", title: "Giỗ ông", kind: "memorial", calendar: "lunar", d: 30, m: 12, note: "Cúng trưa" },
    { id: "e2", title: "Sinh nhật nhuận", kind: "birthday", calendar: "solar", d: 29, m: 2, note: "" },
    { id: "bad", title: "   ", calendar: "lunar", d: 1, m: 1 },
  ]);
  assert.equal(events.length, 2, "blank title sanitized out");

  // 2026 solar year contains lunar 29/12/2025 (month 12 of 2025 has 29 days → adjusted!)
  const hits2026 = AnnualEvents.resolveInSolarYear(events[0], 2026);
  assert.equal(hits2026.length, 1);
  assert.equal(hits2026[0].adjusted, true);
  assert.deepEqual({ ...LunarCal.jdToDate(hits2026[0].jd) }, { d: 16, m: 2, y: 2026 });

  // Feb 29 in non-leap 2026 resolves to Feb 28 with adjusted=true
  const feb2026 = AnnualEvents.resolveInSolarYear(events[1], 2026);
  assert.equal(feb2026.length, 1);
  assert.equal(feb2026[0].adjusted, true);
  assert.deepEqual({ ...LunarCal.jdToDate(feb2026[0].jd) }, { d: 28, m: 2, y: 2026 });

  // Upcoming check
  const up = AnnualEvents.upcoming(events, LunarCal.jdFromDate(1, 2, 2026), 30);
  assert.equal(up.length, 2);
  assert.equal(up[0].ev.id, "e1");
  assert.equal(up[0].daysLeft, 15);

  // ICS RFC 5545 check
  const ics = AnnualEvents.toIcs(events, 2026, 2, { includeHolidays: true });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.includes("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260216\r\n"));
  assert.ok(ics.includes("SUMMARY:🕯️ Giỗ ông\r\n"));
  assert.ok(ics.includes("Tết Nguyên Đán"), "includes lunar holidays when requested");
});

test("DateCalc: solar↔lunar, diff with weekdays/trading days, +49/+100 days and +1 lunar year", () => {
  const s2l = DateCalc.solarToLunar(17, 2, 2026);
  assert.equal(s2l.lunar.d, 1);
  assert.equal(s2l.lunar.m, 1);
  assert.equal(s2l.lunar.y, 2026);

  const badLeap = DateCalc.lunarToSolar(1, 6, 2026, true);
  assert.ok(badLeap.error, "2026 has no leap month");

  const leap2025 = DateCalc.lunarToSolar(1, 6, 2025, true);
  assert.deepEqual({ ...leap2025.solar }, { d: 25, m: 7, y: 2025 });

  const d = DateCalc.diff(LunarCal.jdFromDate(1, 1, 2026), LunarCal.jdFromDate(1, 2, 2026));
  assert.equal(d.days, 31);
  assert.deepEqual({ ...d.span }, { y: 0, m: 1, d: 0 });
  assert.ok(d.weekdays > 0 && d.trading > 0);

  const off49 = DateCalc.offsetDays(LunarCal.jdFromDate(1, 1, 2026), 49);
  assert.deepEqual({ ...off49.solar }, { d: 19, m: 2, y: 2026 });

  const ly1 = DateCalc.offsetLunarYears(LunarCal.jdFromDate(17, 2, 2026), 1);
  assert.equal(ly1.lunar.d, 1);
  assert.equal(ly1.lunar.m, 1);
  assert.equal(ly1.lunar.y, 2027);
  assert.deepEqual({ ...ly1.solar }, { d: 6, m: 2, y: 2027 });
});

test("CompatCalc: tam hợp + generating elements scores higher than lục xung + clashing elements", () => {
  // 1990 Canh Ngọ (Lộ Bàng Thổ) vs 1994 Giáp Tuất (Sơn Đầu Hỏa — Hỏa sinh Thổ, Ngọ-Tuất tam hợp)
  const goodPair = CompatCalc.compare({ name: "A", male: true, d: 15, m: 6, y: 1990 }, { name: "B", male: false, d: 15, m: 6, y: 1994 });
  // 1990 Canh Ngọ (Thổ) vs 1984 Giáp Tý (Hải Trung Kim — Ngọ-Tý lục xung)
  const hardPair = CompatCalc.compare({ name: "A", male: true, d: 15, m: 6, y: 1990 }, { name: "C", male: false, d: 15, m: 6, y: 1984 });
  assert.ok(goodPair.score >= 0 && goodPair.score <= 10);
  assert.ok(hardPair.score >= 0 && hardPair.score <= 10);
  assert.equal(goodPair.criteria.chi.key, "Tam hợp");
  assert.equal(hardPair.criteria.chi.key, "Lục xung (đối xung)");
  assert.ok(goodPair.score > hardPair.score, `expected ${goodPair.score} > ${hardPair.score}`);
});

test("TradingDays.futuresExpiry: 3rd Thursday normally, shifts to preceding trading day across Tet Feb 2026", () => {
  // Jan 2026: 1st Thu = Jan 1 (holiday), 2nd Thu = Jan 8, 3rd Thu = Jan 15 (trading day)
  const jan26 = TradingDays.futuresExpiry(2026, 1);
  assert.equal(TradingDays.toIso(jan26.jd), "2026-01-15");
  assert.equal(jan26.contract, "VN30F2601");
  assert.equal(jan26.shifted, false);

  // Feb 2026: 3rd Thursday is 2026-02-19 (Tet holiday Feb 16–20) → shifts back to Fri 2026-02-13!
  const feb26 = TradingDays.futuresExpiry(2026, 2);
  assert.equal(TradingDays.toIso(feb26.jd), "2026-02-13");
  assert.equal(feb26.contract, "VN30F2602");
  assert.equal(feb26.shifted, true);
  assert.ok(TradingDays.isFuturesExpiry("2026-02-13"));
  assert.equal(TradingDays.isFuturesExpiry("2026-02-19"), null);

  // Next expiry from 2026-02-14 must be VN30F2603 (Mar 19, 2026)
  const nxt = TradingDays.nextFuturesExpiry("2026-02-14");
  assert.equal(nxt.contract, "VN30F2603");
  assert.equal(TradingDays.toIso(nxt.jd), "2026-03-19");
});

test("BackupData.parseBackup: validates schema and strips unknown keys", () => {
  assert.ok(BackupData.parseBackup("{bad json").error);
  assert.ok(BackupData.parseBackup(JSON.stringify({ app: "other", data: {} })).error);
  const ok = BackupData.parseBackup(JSON.stringify({ app: "vietnamese-lunar-calendar", version: 1, data: { notes: [{ id: "1", text: "Hi" }], simCompare: ["0912345678"], evil: "drop" } }));
  assert.equal(ok.error, undefined);
  assert.deepEqual(Object.keys(ok.data), ["notes", "simCompare"]);
});

test("HistoryView.onDay: renders matching events for 2/9 and empty for unmatched day", () => {
  const hctx = vm.createContext({
    I18n: { add() {}, lang: "vi" },
    T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "") : s,
    Dom: { esc: s => String(s ?? "") },
  });
  vm.runInContext([
    fs.readFileSync(path.join(root, "js/i18n/vietnam-history-events-by-month-vi-en.js"), "utf8"),
    fs.readFileSync(path.join(root, "js/i18n/world-history-events-by-month-vi-en.js"), "utf8"),
    fs.readFileSync(path.join(root, "js/ui/history-this-month-view.js"), "utf8"),
  ].join("\n;\n") + "\n;globalThis.HV = HistoryView;", hctx);
  const html = hctx.HV.onDay(2, 9);
  assert.ok(html.includes("hist-day"));
  assert.ok(html.includes("1945"));
  assert.equal(hctx.HV.onDay(31, 2), "");
});
