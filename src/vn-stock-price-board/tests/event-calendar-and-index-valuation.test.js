// Event calendar rows (yield, last day to buy, filter, sort, CSV) and the VNINDEX valuation range.
// Run: node --test src/vn-stock-price-board/tests/event-calendar-and-index-valuation.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8"), own = f => src("vn-stock-price-board/js/model/" + f), cal = f => src("vietnamese-lunar-calendar/js/calendar/" + f);
const ctx = vm.createContext({ T: s => s, Dom: { esc: s => String(s) } });
vm.runInContext([cal("lunar-solar-conversion-ho-ngoc-duc.js"), cal("vietnam-solar-lunar-holidays.js"), cal("trading-days-vn.js"), own("watchlist-symbol-parser.js"), own("event-calendar-rows.js"),
  own("valuation-fair-price-and-ratio-band.js"), own("index-valuation-range.js"), own("valuation-charts-svg.js")].join("\n;\n") + "\n;globalThis.M = { CalRows, IndexRange, VSvg };", ctx);
const { CalRows, IndexRange, VSvg } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));
const raw = (id, code, type, effectiveDate, x = {}) => ({ id: id + ".VN", code, type, typeDesc: type, effectiveDate, note: "", ...x });
const ids = rows => plain(rows.map(r => r.id));

test("build: invalid rows and duplicates dropped, unknown types are status notices", () => {
  const rows = CalRows.build([raw("1", "FPT", "DIVIDEND", "2027-01-05", { dividend: 1000 }), raw("1", "FPT", "DIVIDEND", "2027-01-05"), raw("2", "<b>", "DIVIDEND", "2027-01-05"), raw("3", "FPT", "DIVIDEND", "2027-02-30"),
    raw("4", "FPT", "DIVIDEND"), raw("5", "FPT", "lastTradeHnx", "2027-01-05"), raw("6", "FPT", "toString", "2027-01-05"), raw("7", "FPT", "LISTED", "2027-01-05"), {}]);
  assert.deepEqual(plain(rows.map(r => [r.id, r.group])), [["1", "cash"], ["5", "status"], ["6", "status"], ["7", "listed"]]);
});

test("last day to buy is the session before the ex-date, across weekends and Tết; only for ex-dates", () => {
  const buyBy = (type, d) => CalRows.build([raw("1", "FPT", type, d)])[0].buyBy;
  assert.equal(buyBy("DIVIDEND", "2027-01-05"), "2027-01-04");
  assert.equal(buyBy("KINDDIV", "2026-12-28"), "2026-12-25");
  assert.equal(buyBy("STOCKDIV", "2026-02-23"), "2026-02-13");
  for (const t of ["MEETING", "ADPAYDATE", "LISTED", "suspend", "POLL"]) assert.equal(buyBy(t, "2027-01-05"), "", t);
});

test("yield needs a dividend and a price; the payment-date notice does not count twice", () => {
  const [d, a, none] = CalRows.build([raw("1", "FPT", "DIVIDEND", "2027-01-05", { dividend: 1000 }), raw("2", "FPT", "ADPAYDATE", "2027-01-15", { dividend: 1000 }), raw("3", "FPT", "DIVIDEND", "2027-01-05", { dividend: "x" })]);
  assert.equal(CalRows.yieldPct(d, 80), 1.25);
  for (const p of [0, undefined, null, NaN, -1]) assert.equal(CalRows.yieldPct(d, p), null);
  assert.equal(CalRows.yieldPct(a, 80), null);
  assert.equal(CalRows.yieldPct(none, 80), null);
});

test("English text is matched by id and falls back to Vietnamese", () => {
  const rows = CalRows.build([raw("1", "FPT", "DIVIDEND", "2027-01-05", { note: "Cổ tức" }), raw("2", "FPT", "MEETING", "2027-01-05", { typeDesc: "Họp" })], [{ id: "1.EN_GB", typeDesc: "Cash dividend", note: "Dividend" }]);
  assert.deepEqual(plain(rows.map(r => [r.name, r.note])), [["Cash dividend", "Dividend"], ["Họp", ""]]);
});

test("filter: inclusive dates, tickers, groups", () => {
  const rows = CalRows.build([raw("1", "FPT", "DIVIDEND", "2027-01-01"), raw("2", "VNM", "LISTED", "2027-01-05"), raw("3", "VNM", "MEETING", "2027-01-08"), raw("4", "FPT", "ISSUE", "2027-01-09")]), r = { from: "2027-01-01", to: "2027-01-08" };
  assert.deepEqual(ids(CalRows.filter(rows, r)), ["1", "2", "3"]);
  assert.deepEqual(ids(CalRows.filter(rows, { ...r, off: ["listed"] })), ["1", "3"]);
  assert.deepEqual(ids(CalRows.filter(rows, { ...r, syms: new Set(["VNM"]) })), ["2", "3"]);
  assert.deepEqual(ids(CalRows.filter(rows, { ...r, syms: new Set() })), []);
});

test("sort: missing values last in both directions, ties by date then ticker", () => {
  const rows = CalRows.build([raw("1", "VNM", "DIVIDEND", "2027-01-05", { dividend: 500 }), raw("2", "FPT", "DIVIDEND", "2027-01-05", { dividend: 2000 }), raw("3", "ABC", "MEETING", "2027-01-04"), raw("4", "AAA", "MEETING", "2027-01-05")]), price = () => 50;
  assert.deepEqual(ids(CalRows.sort(rows, "yield", -1, price)), ["2", "1", "3", "4"]);
  assert.deepEqual(ids(CalRows.sort(rows, "yield", 1, price)), ["1", "2", "3", "4"]);
  assert.deepEqual(ids(CalRows.sort(rows, "date", 1, price)), ["3", "4", "2", "1"]);
  assert.deepEqual(ids(CalRows.sort(rows, "date", -1, price)), ["4", "2", "1", "3"]);
  assert.deepEqual(ids(rows), ["1", "2", "3", "4"], "input untouched");
});

test("CSV: BOM, quoting, formulas neutralised, numbers kept", () => {
  const s = CalRows.csv(["A", "B"], [["x,y", 'a"b'], ["=1+1", -2], ["", null]]);
  assert.equal(s.charCodeAt(0), 0xfeff);
  assert.equal(s.slice(1), 'A,B\r\n"x,y","a""b"\r\n\'=1+1,-2\r\n,\r\n');
});

const days = (n, f, start = "2020-01-01") => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.parse(start) + i * 864e5).toISOString().slice(0, 10), value: f(i) }));

test("index range: share of days above now at both ends, ≤ 0 and missing values ignored", () => {
  assert.equal(IndexRange.range(days(100, i => 100 - i), 0).above, 99);
  assert.equal(IndexRange.range(days(100, i => 1 + i), 0).above, 0);
  assert.equal(IndexRange.range(days(100, () => 7), 0).above, 0);
  const r = IndexRange.range([...days(100, i => 10 + i % 2), { date: "2020-04-10", value: 0 }, { date: "2020-04-11", value: -3 }, { date: "2020-04-12", value: NaN }, { date: "", value: 5 }], 0);
  assert.deepEqual([r.days, r.asOf, r.st.current, r.st.min, r.st.max], [100, "2020-04-09", 11, 10, 11]);
});

test("index range: years count back from the last day; too little data → null", () => {
  const p = days(1500, i => 10 + i % 5);
  assert.deepEqual([IndexRange.range(p, 1).from, IndexRange.range(p, 1).asOf], ["2023-02-08", "2024-02-08"]);
  assert.equal(IndexRange.range(p, 0).days, 1500);
  assert.equal(IndexRange.range([...p].reverse(), 1).days, 366);
  assert.equal(IndexRange.range([], 0), null);
  assert.equal(IndexRange.range(days(19, () => 5), 0), null);
});

test("band chart: a short first year does not print its label over the next one", () => {
  const p = days(1500, i => 10 + i % 5, "2017-12-15"), labels = (VSvg.band(p, IndexRange.range(p, 0).st, "TB").match(/>20\d\d</g) || []).map(s => s.slice(1, 5));
  assert.deepEqual(labels, ["2018", "2019", "2020", "2021", "2022"]);
});
