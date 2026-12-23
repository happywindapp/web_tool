// Unit tests for TradingDays (VN exchange holidays 2025–2027, estimated years, T+n, countTradingDays, adjust).
// Run: node --test src/vietnamese-lunar-calendar/tests/trading-days-vn.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = ["lunar-solar-conversion-ho-ngoc-duc.js", "vietnam-solar-lunar-holidays.js", "trading-days-vn.js"];
const code = FILES.map(f => fs.readFileSync(path.join(root, "js/calendar", f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { LunarCal, Holidays, TradingDays };";
const ctx = vm.createContext({});
vm.runInContext(code, ctx);
const { LunarCal, TradingDays } = ctx.M;

const jd = iso => TradingDays.fromIso(iso);
const iso = j => TradingDays.toIso(j);

test("CLOSED table counts and weekday integrity for 2025–2027", () => {
  assert.equal(TradingDays.CLOSED[2025].length, 12);
  assert.equal(TradingDays.CLOSED[2026].length, 14);
  assert.equal(TradingDays.CLOSED[2027].length, 13);
  assert.deepEqual([...TradingDays.OFFICIAL_YEARS], [2025, 2026, 2027]);
  assert.equal(TradingDays.LAST_OFFICIAL_YEAR, 2027);
  for (const y of [2025, 2026, 2027]) {
    for (const s of TradingDays.CLOSED[y]) {
      const wd = LunarCal.weekday(jd(s));
      assert.ok(wd >= 1 && wd <= 5, `${s} must be Mon–Fri`);
      const info = TradingDays.isTradingDay(jd(s));
      assert.equal(info.ok, false);
      assert.equal(info.reason, "exchange");
      assert.equal(info.estimated, false);
    }
  }
});

test("C-01: T+1 / T+2 across Tet At Ty 2025", () => {
  const t = jd("2025-01-24");
  assert.equal(TradingDays.isTradingDay(t).ok, true);
  assert.equal(iso(TradingDays.addTradingDays(t, 1)), "2025-02-03");
  assert.equal(iso(TradingDays.addTradingDays(t, 2)), "2025-02-04");
});

test("C-02: 30/4–1/5/2025 swap & makeup Saturday 2025-04-26 not trading", () => {
  const sat = TradingDays.isTradingDay("2025-04-26");
  assert.equal(sat.ok, false);
  assert.equal(sat.reason, "weekend");
  const swap = TradingDays.isTradingDay("2025-05-02");
  assert.equal(swap.ok, false);
  assert.equal(swap.reason, "exchange");
  assert.equal(swap.swap, true);
  assert.equal(iso(TradingDays.addTradingDays("2025-04-29", 1)), "2025-05-05");
  assert.equal(iso(TradingDays.addTradingDays("2025-04-29", 2)), "2025-05-06");
});

test("C-03: New Year 2026 swap (02/01 closed) across year boundary & makeup Saturday 2026-01-10", () => {
  assert.equal(TradingDays.isTradingDay("2026-01-10").ok, false);
  assert.equal(TradingDays.isTradingDay("2026-01-10").reason, "weekend");
  assert.equal(iso(TradingDays.addTradingDays("2025-12-31", 1)), "2026-01-05");
  assert.equal(iso(TradingDays.addTradingDays("2025-12-31", 2)), "2026-01-06");
});

test("C-04: Tet Binh Ngo 2026 & Vietnamese Culture Day 24/11/2026", () => {
  assert.equal(iso(TradingDays.addTradingDays("2026-02-13", 1)), "2026-02-23");
  assert.equal(iso(TradingDays.addTradingDays("2026-02-13", 2)), "2026-02-24");
  assert.equal(iso(TradingDays.addTradingDays("2026-11-23", 1)), "2026-11-25");
  assert.equal(iso(TradingDays.addTradingDays("2026-11-23", 2)), "2026-11-26");
});

test("C-05: National Day 2026 swap (31/08–02/09) & countTradingDays", () => {
  assert.equal(iso(TradingDays.addTradingDays("2026-08-28", 1)), "2026-09-03");
  assert.equal(iso(TradingDays.addTradingDays("2026-08-28", 2)), "2026-09-04");
  assert.equal(TradingDays.countTradingDays("2026-08-28", "2026-09-04"), 2);
  assert.equal(TradingDays.countTradingDays("2026-09-04", "2026-08-28"), -2);
  assert.equal(TradingDays.countTradingDays("2026-08-28", "2026-08-28"), 0);
  assert.equal(TradingDays.isTradingDay("2026-08-22").ok, false);
});

test("C-06: Tet Dinh Mui 2027, 27/07/2027 & adjust() conventions", () => {
  assert.equal(iso(TradingDays.addTradingDays("2027-02-03", 1)), "2027-02-11");
  assert.equal(iso(TradingDays.addTradingDays("2027-02-03", 2)), "2027-02-12");
  assert.equal(iso(TradingDays.adjust("2027-07-27", "following")), "2027-07-28");
  assert.equal(iso(TradingDays.adjust("2027-01-01", "preceding")), "2026-12-31");
  assert.equal(iso(TradingDays.adjust("2026-01-31", "modified-following")), "2026-01-30");
  // D-03 VN30F 2026-02 expiry (Thu 2026-02-19 falls in Tet -> preceding Fri 2026-02-13)
  assert.equal(iso(TradingDays.adjust("2026-02-19", "preceding")), "2026-02-13");
  // Already a trading day stays unchanged under all rules
  assert.equal(iso(TradingDays.adjust("2026-03-10", "following")), "2026-03-10");
  assert.equal(iso(TradingDays.adjust("2026-03-10", "preceding")), "2026-03-10");
  assert.equal(iso(TradingDays.adjust("2026-03-10", "modified-following")), "2026-03-10");
});

test("n = 0 and negative n (T-n) across Tet and weekends", () => {
  assert.equal(iso(TradingDays.addTradingDays("2026-02-13", 0)), "2026-02-13");
  assert.equal(iso(TradingDays.addTradingDays("2026-02-14", 0)), "2026-02-14");
  assert.equal(iso(TradingDays.addTradingDays("2026-02-23", -1)), "2026-02-13");
  assert.equal(iso(TradingDays.addTradingDays("2026-02-24", -2)), "2026-02-13");
  assert.equal(iso(TradingDays.addTradingDays("2026-02-21", -1)), "2026-02-13");
  assert.equal(iso(TradingDays.addTradingDays("2026-01-05", -1)), "2025-12-31");
  // Round-trip: addTradingDays(a, countTradingDays(a, b)) === b for trading days
  const a = jd("2025-12-29"), b = jd("2026-01-08");
  const n = TradingDays.countTradingDays(a, b);
  assert.equal(TradingDays.addTradingDays(a, n), b);
  assert.equal(TradingDays.addTradingDays(b, -n), a);
});

test("estimated years (2028+ and pre-2025): statutory holidays + weekend compensation + estimated flag", () => {
  // 2028: New Year 01/01 (Sat) -> comp Mon 03/01
  const ny28 = TradingDays.isTradingDay("2028-01-03");
  assert.equal(ny28.ok, false);
  assert.equal(ny28.reason, "holiday-estimated");
  assert.equal(ny28.comp, true);
  assert.equal(ny28.estimated, true);

  // 2028: Tet Mùng 1 = 2028-01-26 (Wed), Giao thừa = 2028-01-25 (Tue) -> 5 weekdays: 25,26,27,28,31/01
  for (const d of ["2028-01-25", "2028-01-26", "2028-01-27", "2028-01-28", "2028-01-31"]) {
    const r = TradingDays.isTradingDay(d);
    assert.equal(r.ok, false, d);
    assert.equal(r.reason, "holiday-estimated", d);
    assert.equal(r.estimated, true, d);
  }
  assert.equal(iso(TradingDays.addTradingDays("2028-01-24", 1)), "2028-02-01");

  // 2028: 30/04 (Sun) + 01/05 (Mon) -> 01/05 kept, 30/04 compensated on Tue 02/05
  assert.equal(TradingDays.isTradingDay("2028-05-01").ok, false);
  assert.equal(TradingDays.isTradingDay("2028-05-01").comp, false);
  assert.equal(TradingDays.isTradingDay("2028-05-02").ok, false);
  assert.equal(TradingDays.isTradingDay("2028-05-02").comp, true);
  assert.equal(TradingDays.isTradingDay("2028-05-03").ok, true);
  assert.equal(TradingDays.isTradingDay("2028-05-03").estimated, true);

  // 2028: National Day 02/09 (Sat) & 03/09 (Sun) -> comp Mon 04/09 & Tue 05/09
  assert.equal(TradingDays.isTradingDay("2028-09-04").ok, false);
  assert.equal(TradingDays.isTradingDay("2028-09-05").ok, false);
  assert.equal(TradingDays.isTradingDay("2028-09-06").ok, true);

  // 2028: 27/07 & 24/11 active
  assert.equal(TradingDays.isTradingDay("2028-07-27").ok, false);
  assert.equal(TradingDays.isTradingDay("2028-11-24").ok, false);

  // 2024 (pre-2025): 24/11/2024 (Sun) and 27/07/2024 (Sat) are not statutory holidays; 24/11/2023 (Fri) is trading
  assert.equal(TradingDays.isTradingDay("2023-11-24").ok, true);
  assert.equal(TradingDays.isTradingDay("2023-07-27").ok, true);
  assert.equal(TradingDays.isTradingDay("2023-11-24").estimated, true);
});

test("invalid inputs and year bounds return null safely", () => {
  assert.equal(TradingDays.isTradingDay("not-a-date"), null);
  assert.equal(TradingDays.isTradingDay("2026-02-30"), null);
  assert.equal(TradingDays.addTradingDays("2026-03-01", NaN), null);
  assert.equal(TradingDays.countTradingDays("bad", "2026-03-01"), null);
  assert.equal(TradingDays.adjust("bad", "following"), null);
  assert.equal(TradingDays.addTradingDays(LunarCal.jdFromDate(31, 12, 2199), 5), null);
  assert.equal(TradingDays.addTradingDays(LunarCal.jdFromDate(1, 1, 1800), -5), null);
});
