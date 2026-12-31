// Unit tests for MarketSchedule (VN session clock, reverse T-2, Record<->Ex-Date, ETF & BCTC calendar).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/vietnam-solar-lunar-holidays.js",
  "js/calendar/trading-days-vn.js",
  "js/calendar/vn-market-schedule-and-session.js",
];

const ctx = vm.createContext({});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, TradingDays, MarketSchedule };",
  ctx
);
const { TradingDays, MarketSchedule } = ctx.M;

test("MarketSchedule.latestTradeToSettleBy: Tet Binh Ngo 2026 & round-trip check", () => {
  const r = MarketSchedule.latestTradeToSettleBy("2026-02-15", 2); // Sunday before Tet 2026 (closed Feb 16–20)
  assert.equal(TradingDays.toIso(r.settleJd), "2026-02-13");
  assert.equal(TradingDays.toIso(r.tradeJd), "2026-02-11");
  assert.equal(TradingDays.addTradingDays(r.tradeJd, 2), r.settleJd);
});

test("MarketSchedule.exDateFromRecord / recordDateFromEx: jumps cleanly across Tet Binh Ngo 2026", () => {
  const ex = MarketSchedule.exDateFromRecord("2026-02-23"); // Monday right after Tet
  assert.equal(TradingDays.toIso(ex.exJd), "2026-02-13");
  assert.equal(ex.warnHoliday, false);
  const rec = MarketSchedule.recordDateFromEx("2026-02-13");
  assert.equal(TradingDays.toIso(rec.recordJd), "2026-02-23");
});

test("MarketSchedule.sessionStatus: classifies VN trading hours and holidays regardless of host TZ", () => {
  const atVn = (iso, hh, mm) => Date.parse(`${iso}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+07:00`);
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 8, 30)).phase, "pre");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 9, 5)).phase, "ato");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 10, 0)).phase, "cont-am");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 12, 0)).phase, "lunch");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 14, 0)).phase, "cont-pm");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 14, 35)).phase, "atc");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 14, 50)).phase, "plo");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-05-04", 16, 0)).phase, "closed");
  assert.equal(MarketSchedule.sessionStatus(atVn("2026-02-17", 10, 0)).phase, "holiday");
});

test("MarketSchedule.eventsOfYear: 4 quarterly ETF rebalances and 6 BCTC deadlines in 2026", () => {
  const evs = MarketSchedule.eventsOfYear(2026);
  const etf = evs.filter(e => e.kind === "etf").map(e => TradingDays.toIso(e.jd));
  assert.deepEqual([...etf], ["2026-03-20", "2026-06-19", "2026-09-18", "2026-12-18"]);
  assert.equal(evs.filter(e => e.kind === "bctc").length, 6);
});
