// Unit tests for phase 07: CsvPivot (multi-col group-by, cross-tab, exact BigInt sum === column Σ, avg-of-raw, empty/non-num, 200-col cap, 100k-row perf).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ console });
vm.runInContext([
  "js/core/i18n-ui-language-vi-en.js",
  "js/core/number-style.js",
  "js/tabs/csv-pivot-pure.js",
].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { CsvPivot, NumStyle };", ctx);
const { CsvPivot, NumStyle } = ctx.M;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("CsvPivot: multi-column group-by, cross-tab, exact VN sum equals total Σ, empty & non-num counts", () => {
  const head = ["Symbol", "Side", "Qty", "Amount"];
  const rows = [
    ["HPG", "BUY", "100", "2.750,50"],
    ["HPG", "BUY", "200", "5.500,25"],
    ["HPG", "SELL", "50", "1.400,00"],
    ["VNM", "BUY", "10", ""],
    ["VNM", "SELL", "5", "N/A"],
  ];
  const r = CsvPivot.run(head, rows, { rowCols: [0], colCol: 1, valCol: 3, op: "sum", style: "auto" });
  assert.equal(r.style, "vn");
  assert.equal(r.emptyCount, 1);
  assert.equal(r.nonNumCount, 1);
  eq(r.head, ["Symbol", "BUY", "SELL", "Tổng"]);
  eq(r.rows, [
    ["HPG", "8250.75", "1400", "9650.75"],
    ["VNM", "", "", ""],
  ]);
  eq(r.grandRow, ["Tổng", "8250.75", "1400", "9650.75"]);

  // Sum of group totals === column Σ computed independently via NumStyle.
  let direct = { n: 0n, s: 0 };
  for (const row of rows) {
    const d = NumStyle.parseDecimal(row[3], "vn");
    if (d) {
      const s = Math.max(direct.s, d.s);
      const pow = k => 10n ** BigInt(k);
      direct = { n: direct.n * pow(s - direct.s) + d.n * pow(s - d.s), s };
    }
  }
  assert.equal(r.grandRow[3], NumStyle.formatDec(direct));
});

test("CsvPivot: grand avg is recomputed from raw values (NOT avg of group avgs)", () => {
  const head = ["Group", "Val"];
  // Group A: [10] → avg 10; Group B: [0, 0, 0] → avg 0. Avg-of-avgs would be 5, TRUE avg is 2.5!
  const rows = [["A", "10"], ["B", "0"], ["B", "0"], ["B", "0"]];
  const r = CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 1, op: "avg" });
  eq(r.rows, [["A", "10"], ["B", "0"]]);
  eq(r.grandRow, ["Tổng", "2.5"]);
});

test("CsvPivot: count, countd, min, max", () => {
  const head = ["Grp", "Item", "Amt"];
  const rows = [["G1", "a", "10"], ["G1", "a", "25.5"], ["G1", "b", "5"], ["G2", "b", "100"]];
  assert.equal(CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 1, op: "count" }).rows[0][1], "3");
  assert.equal(CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 1, op: "countd" }).rows[0][1], "2");
  assert.equal(CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 1, op: "countd" }).grandRow[1], "2");
  assert.equal(CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 2, op: "min" }).grandRow[1], "5");
  assert.equal(CsvPivot.run(head, rows, { rowCols: [0], colCol: -1, valCol: 2, op: "max" }).grandRow[1], "100");
});

test("CsvPivot: caps horizontal pivot columns at 200", () => {
  const head = ["R", "C", "V"];
  const rows = Array.from({ length: 201 }, (_, i) => ["all", `C${i}`, "1"]);
  assert.throws(() => CsvPivot.run(head, rows, { rowCols: [0], colCol: 1, valCol: 2, op: "sum" }), /200/);
});

test("CsvPivot performance: 100,000 rows aggregate in under 1 second", () => {
  const head = ["Symbol", "Side", "Qty", "Amount"];
  const syms = ["HPG", "VNM", "FPT", "VCB", "MWG"];
  const rows = new Array(100000);
  for (let i = 0; i < 100000; i++) {
    rows[i] = [syms[i % 5], i & 1 ? "BUY" : "SELL", String((i % 100) + 1), `${(i % 1000) + 10}.50`];
  }
  const t0 = performance.now();
  const r = CsvPivot.run(head, rows, { rowCols: [0], colCol: 1, valCol: 3, op: "sum", style: "en" });
  const ms = performance.now() - t0;
  assert.equal(r.groupCount, 5);
  assert.equal(r.colCount, 2);
  assert.ok(ms < 1000, `100k pivot took ${ms.toFixed(1)} ms`);
});
