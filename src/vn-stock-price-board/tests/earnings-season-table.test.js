// Earnings season: quarters, growth vs turnaround labels, restated figures, sector totals, sorting.
// Run: node --test src/vn-stock-price-board/tests/earnings-season-table.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const own = f => fs.readFileSync(path.join(__dirname, "../js/model", f), "utf8"), ctx = vm.createContext({});
vm.runInContext([own("watchlist-symbol-parser.js"), own("earnings-season-table.js")].join("\n;\n") + "\n;globalThis.M = Earnings;", ctx);
const E = ctx.M, plain = v => JSON.parse(JSON.stringify(v)), Q = "2026-09-30", P = "2025-09-30";
const raw = (code, fiscalDate, numericValue, x = {}) => ({ code, fiscalDate, numericValue, createdDate: "2026-10-20 00:00:00", modifiedDate: "2026-10-20 00:00:00", ...x });
const one = (now, before) => { const r = E.build([raw("FPT", Q, now), ...(before === undefined ? [] : [raw("FPT", P, before)])], Q).rows[0]; return [r.growth === null ? null : Math.round(r.growth * 10) / 10, r.state]; };

test("quarters: only ended ones, newest first; the default waits two weeks", () => {
  assert.deepEqual(plain(E.quarters("2026-12-27", 3)), ["2026-09-30", "2026-06-30", "2026-03-31"]);
  assert.equal(E.quarters("2026-12-31")[0], "2026-09-30");
  const jan = E.quarters("2027-01-01"); assert.deepEqual([jan[0], jan.length], ["2026-12-31", 8]);
  assert.equal(E.current("2027-01-05", jan), "2026-09-30");
  assert.equal(E.current("2027-01-14", jan), "2026-12-31");
  assert.deepEqual([E.yearBefore("2026-03-31"), E.label("2026-03-31"), E.label("2025-12-31")], ["2025-03-31", "Q1/2026", "Q4/2025"]);
});

test("every sign combination", () => {
  assert.deepEqual(one(120, 100), [20, ""]);
  assert.deepEqual(one(50, 100), [-50, ""]);
  assert.deepEqual(one(0, 100), [-100, ""]);
  assert.deepEqual(one(-1, 100), [null, "toLoss"]);
  assert.deepEqual(one(1, -100), [null, "toProfit"]);
  assert.deepEqual(one(-50, -100), [null, "lessLoss"]);
  assert.deepEqual(one(0, -100), [null, "lessLoss"]);
  assert.deepEqual(one(-150, -100), [null, "moreLoss"]);
  assert.deepEqual(one(-100, -100), [null, ""]);
  assert.deepEqual(one(100, 0), [null, ""]);
  assert.deepEqual(one(100), [null, ""]);
});

test("build: restated figure wins, other quarters and broken rows ignored", () => {
  const d = E.build([raw("FPT", Q, 1, { modifiedDate: "2026-10-20" }), raw("FPT", Q, 3, { modifiedDate: "2026-11-02", createdDate: "2026-10-19 00:00:00" }), raw("FPT", Q, 2, { modifiedDate: "2026-10-25" }), raw("VNM", "2026-06-30", 5),
    raw("<b>", Q, 5), raw("HPG", Q, null), raw("HPG", Q, "7"), raw("SSI", P, 9), raw("VCB", Q, 4, { createdDate: null })], Q);
  assert.deepEqual(plain(d.rows.map(r => [r.sym, r.profit, r.before, r.updated])), [["FPT", 3, null, "2026-10-19"], ["VCB", 4, null, ""]]);
  assert.deepEqual(plain(d.beforeSyms), ["SSI"]);
});

test("sector totals: growth from tickers with both quarters only, unknown sector left out", () => {
  const { rows } = E.build([raw("AAA", Q, 150), raw("AAA", P, 100), raw("BBB", Q, 1000), raw("CCC", Q, -10), raw("CCC", P, 20), raw("DDD", Q, 5), raw("EEE", Q, 7)], Q), of = { AAA: "1", BBB: "1", CCC: "2", DDD: "3" };
  const s = E.sectors(rows, x => of[x] || "");
  assert.deepEqual(plain(s.map(x => [x.code, x.n, x.both, x.profit, x.growth, x.state, x.better])), [["1", 2, 1, 1150, 50, "", 100], ["3", 1, 0, 5, null, "", null], ["2", 1, 1, -10, null, "toLoss", 0]]);
  assert.deepEqual(plain(E.summary([])), { n: 0, both: 0, profit: 0, growth: null, state: "", better: null });
});

test("sort: missing values last in both directions", () => {
  const rows = [{ sym: "B", v: 1 }, { sym: "A", v: null }, { sym: "C", v: 5 }, { sym: "D", v: 1 }], ids = d => E.sort(rows, r => r.v, d).map(r => r.sym).join("");
  assert.deepEqual([ids(1), ids(-1)], ["BDCA", "CBDA"]);
});
