// Unit tests for phase 05: NumStyle (VN/EN guess & exact BigInt decimal), CSV VN sort/range, and TableCmp tolerance/normalization/colMap.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/core/i18n-ui-language-vi-en.js",
  "js/core/text-utils.js",
  "js/core/number-style.js",
  "js/parsers/csv-parser.js",
  "js/parsers/json-tolerant-parser.js",
  "js/converters/value-model.js",
  "js/converters/table-shape.js",
  "../one-editor/js/extras/table-compare-by-key-pure.js",
  "js/tabs/csv-grid-extras.js",
];

const ctx = vm.createContext({ console });
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { NumStyle, CsvExtras, TableCmp };",
  ctx,
);
const { NumStyle, CsvExtras, TableCmp } = ctx.M;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("NumStyle: guess VN/EN, exact BigInt decimal compare, no floating-point drift", () => {
  eq(NumStyle.guess(["1.234.567", "27.500", "1.234,5"]), { style: "vn", ambiguous: false });
  eq(NumStyle.guess(["1,234.50", "2"]), { style: "en", ambiguous: false });
  eq(NumStyle.guess(["27.500", "10"]), { style: "en", ambiguous: true });

  const a = NumStyle.parseDecimal("1.234,50", "vn");
  const b = NumStyle.parseDecimal("1234.5", "en");
  assert.equal(NumStyle.compareDec(a, b), 0);
  assert.equal(NumStyle.formatDec(a), "1234.5");

  // Exact tolerance boundary: 100.01 vs 100.00 passes tol=0.01; 100.0101 fails.
  const p = NumStyle.parseDecimal("100.01", "en");
  const q = NumStyle.parseDecimal("100.00", "en");
  const r = NumStyle.parseDecimal("100.0101", "en");
  const tol = NumStyle.parseDecimal("0.01", "en");
  assert.equal(NumStyle.withinDec(p, q, tol), true);
  assert.equal(NumStyle.withinDec(r, q, tol), false);

  // 19-digit integers differ by 1 (Number would wrongly say equal!).
  const id1 = NumStyle.parseDecimal("1234567890123456789", "en");
  const id2 = NumStyle.parseDecimal("1234567890123456788", "en");
  assert.equal(NumStyle.compareDec(id1, id2), 1);
  assert.equal(NumStyle.withinDec(id1, id2, NumStyle.parseDecimal("0", "en")), false);
});

test("CsvExtras: range filter understands VN numbers when style='vn'", () => {
  assert.equal(CsvExtras.matchOne({ op: "range", v: "1.000", v2: "2.000,5" }, "1.500,25", "vn"), true);
  assert.equal(CsvExtras.matchOne({ op: "range", v: "1.000", v2: "2.000,5" }, "2.001", "vn"), false);
});

test("TableCmp: VN vs EN numbers, dd/mm/yyyy vs ISO dates, exact tol=0.01 boundary, approx status, colMap", () => {
  const L = {
    cols: ["ma_lenh", "price", "qty", "trade_date"],
    rows: [
      ["001", "1.234,50", "10", "25/12/2026"],
      ["002", "100,01", "5", "20261226"],
      ["003", "100,0101", "5", "2026-12-27"],
      ["004", "50,00", "2", "05/06/2026"],
    ],
  };
  const R = {
    cols: ["orderId", "price", "qty", "trade_date"],
    rows: [
      ["001", "1234.5", "10", "2026-12-25"],
      ["002", "100.00", "5", "2026-12-26"],
      ["003", "100.00", "5", "2026-12-27"],
      ["004", "50.00", "2", "2026-06-05"],
    ],
  };
  const o = TableCmp.clean({
    keys: ["ma_lenh"],
    colMap: [["ma_lenh", "orderId"]],
    tol: "0.01",
    colTol: { qty: "0" },
    norm: { numL: "vn", numR: "en", dateL: "auto", dateR: "iso" },
    show: "all",
  });
  const res = TableCmp.compare(L, R, o);
  // Row 0: exact after norm (1.234,50 = 1234.5, 25/12/2026 = 2026-12-25) → approx
  // Row 1: price diff 0.01 <= tol 0.01 → approx (tolMatched)
  // Row 2: price diff 0.0101 > tol 0.01 → diff
  // Row 3: 05/06/2026 ambiguous in dateL="auto" → warns and stays diff (never guesses!)
  eq(res.kind, [4, 4, 1, 1]);
  assert.equal(res.stats.approx, 2);
  assert.equal(res.stats.tolMatched, 1);
  assert.equal(res.stats.diff, 2);
  assert.ok(res.warnings.some(w => w.kind === "ambiguous-date" && w.sample === "05/06/2026"));

  const approxOnly = TableCmp.order(res, "approx");
  eq(approxOnly, [0, 1]);
  const csv = TableCmp.csvTable(L, R, res, o, TableCmp.order(res, "all"));
  eq(csv.rows.map(r => r[0]), ["approx", "approx", "diff", "diff"]);
});

test("TableCmp: key column normalization + leading-zero codes stay distinct", () => {
  const L = { cols: ["dt", "code", "v"], rows: [["25/12/2026", "00501", "10"], ["26/12/2026", "00502", "20"]] };
  const R = { cols: ["dt", "code", "v"], rows: [["2026-12-25", "00501", "10"], ["2026-12-26", "502", "20"]] };
  const o = TableCmp.clean({ keys: ["dt", "code"], norm: { dateL: "dmy", dateR: "iso", numL: "en", numR: "en" } });
  const res = TableCmp.compare(L, R, o);
  // Row 0 matches via key normalization → approx; Row 1 code 00502 ≠ 502 → left & right
  eq(res.kind, [4, 2, 3]);
  assert.equal(res.stats.approx, 1);
  assert.equal(res.stats.left, 1);
  assert.equal(res.stats.right, 1);
});

test("TableCmp: exact decimal default keeps 19-digit IDs distinct without tol", () => {
  const L = { cols: ["id", "v"], rows: [["1", "1234567890123456789"]] };
  const R = { cols: ["id", "v"], rows: [["1", "1234567890123456788"]] };
  const res = TableCmp.compare(L, R, TableCmp.clean({ keys: ["id"] }));
  eq(res.kind, [1]);
});
