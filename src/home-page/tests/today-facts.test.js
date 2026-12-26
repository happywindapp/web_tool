// Run: node --test src/home-page/tests/today-facts.test.js — checked against the table in the plan, in three time zones.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { load, plain } = require("./load-home-modules.js");

const CAL = "../vietnamese-lunar-calendar/js/calendar/";
const { TodayFacts } = load([CAL + "lunar-solar-conversion-ho-ngoc-duc.js", CAL + "vietnam-solar-lunar-holidays.js", CAL + "trading-days-vn.js", "../vn-stock-price-board/js/model/quote-price-model.js", "js/model/today-facts.js"], ["TodayFacts"], { Date });
const at = s => plain(TodayFacts.of(new Date(s + ":00+07:00")));
const short = f => [f.phase, f.buy.on, f.buy.arrives, f.closure.from, f.closure.to, f.closure.reopen, f.closure.now, f.expiry.contract, f.expiry.on].join(" ");
const NY = "2027-01-01 2027-01-01 2027-01-04", F01 = "VN30F2701 2027-01-21";
const TABLE = [
  ["2026-12-25T10:00", `open 2026-12-25 2026-12-29 ${NY} false ${F01}`],
  ["2026-12-25T12:00", `break 2026-12-25 2026-12-29 ${NY} false ${F01}`],
  ["2026-12-25T14:35", `atc 2026-12-25 2026-12-29 ${NY} false ${F01}`],
  ["2026-12-25T16:00", `closed 2026-12-25 2026-12-29 ${NY} false ${F01}`],
  ["2026-12-26T10:00", `closed 2026-12-28 2026-12-30 ${NY} false ${F01}`],
  ["2027-01-01T10:00", `holiday 2027-01-04 2027-01-06 ${NY} true ${F01}`],
  ["2027-01-03T10:00", `closed 2027-01-04 2027-01-06 ${NY} true ${F01}`],
  ["2027-02-03T10:00", "open 2027-02-03 2027-02-12 2027-02-04 2027-02-10 2027-02-11 false VN30F2702 2027-02-18"],
  ["2027-12-30T10:00", "open 2027-12-30 2028-01-04 2028-01-03 2028-01-03 2028-01-04 false VN30F2801 2028-01-20"],
];
for (const [t, want] of TABLE) test("today at " + t, () => assert.equal(short(at(t)), want));

test("lunar date, weekday, days left, estimated years", () => {
  const a = at("2026-12-25T10:00"), b = at("2027-02-03T00:01"), c = at("2027-12-30T10:00");
  assert.deepEqual([a.lunar, a.weekday, a.expiry.days], [{ d: 17, m: 11, leap: false }, 5, 27]);
  assert.deepEqual([b.lunar, b.iso], [{ d: 27, m: 12, leap: false }, "2027-02-03"]);
  assert.deepEqual([c.closure.estimated, c.buy.estimated, a.closure.estimated], [true, true, false]);
  assert.equal(at("2027-01-21T10:00").expiry.days, 0);
});

test("every closure name the calendar can give has English", () => {
  const { I18n } = load(["../data-workbench/js/core/i18n-ui-language-vi-en.js", "js/i18n/en-home-strings.js"], ["I18n"], { document: undefined });
  const names = new Set();
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2032, 0, 1); t += 864e5) { const c = TodayFacts.of(new Date(t)).closure; names.add(c.label); }
  assert.ok(names.size >= 7);
  assert.deepEqual([...names].filter(n => !I18n.has(n)), []);
});

test("the computer's time zone changes nothing", { skip: !!process.env.TODAY_TZ }, () => {
  for (const TZ of ["UTC", "America/New_York", "Pacific/Kiritimati"]) execFileSync(process.execPath, ["--test", __filename], { env: { ...process.env, TZ, TODAY_TZ: "1", NODE_TEST_CONTEXT: "" }, stdio: "pipe" });
});
