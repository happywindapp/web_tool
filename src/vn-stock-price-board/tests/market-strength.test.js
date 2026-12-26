// Relative strength ranking, sector groups, breadth history and their charts.
// Run: node --test src/vn-stock-price-board/tests/market-strength.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const own = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8"), ctx = vm.createContext({});
vm.runInContext(["model/watchlist-symbol-parser.js", "model/relative-strength-ranking.js", "model/market-breadth-history.js", "model/market-strength-charts-svg.js"].map(own).join("\n;\n") + "\n;globalThis.M = { R: RelStrength, B: BreadthHistory, S: StrengthSvg };", ctx);
const { R, B, S } = ctx.M, plain = v => JSON.parse(JSON.stringify(v));
const BASE = "2026-12-25", AT = { "1M": "2026-11-25", "3M": "2026-09-25", "6M": "2026-06-26", "1Y": "2025-12-25" };
const INDEX = new Map([[BASE, 110], [AT["1M"], 100], [AT["3M"], 100], [AT["6M"], 100], [AT["1Y"], 100]]);
// p: closes at [base, 1M, 3M, 6M, 1Y]; null = no row that day.
const rowsOf = o => Object.entries(o).flatMap(([code, p]) => [BASE, ...Object.values(AT)].map((date, i) => ({ code, date, adClose: p[i] })).filter(r => r.adClose !== null));

test("last final session: today only from 15:30 Vietnam time", () => {
  assert.equal(R.lastDay(Date.parse("2026-12-25T08:29:00Z")), "2026-12-24");
  assert.equal(R.lastDay(Date.parse("2026-12-25T08:30:00Z")), "2026-12-25");
  assert.equal(R.lastDay(Date.parse("2026-12-24T18:00:00Z")), "2026-12-24");
});

test("marks step back to the last session before a holiday or weekend; short history → undefined", () => {
  const dates = ["2026-12-25", "2026-11-26", "2026-11-24", "2026-09-25", "2026-06-25"], m = R.marks(dates, BASE);
  assert.deepEqual([m["1M"], m["3M"], m["6M"], m["1Y"]], ["2026-11-24", "2026-09-25", "2026-06-25", undefined]);
});

test("percentiles: 1 to 99, equal values share a rank, one value has no rank to speak of", () => {
  assert.deepEqual(plain(R.percentiles([3, 1, 2])), [99, 1, 50]);
  assert.deepEqual(plain(R.percentiles([5, 5, 5])), [50, 50, 50]);
  const t = R.percentiles([1, 2, 2, 3]); assert.equal(t[1], t[2]);
  assert.deepEqual(plain(R.percentiles([7])), [50]);
  assert.deepEqual(plain(R.percentiles([])), []);
});

test("performance minus VNINDEX; a ticker missing a mark is not ranked and not zero", () => {
  const d = R.build(rowsOf({ AAA: [120, 100, 100, 100, 100], BBB: [90, 100, 100, 100, 100], NEW: [50, 40, null, null, null] }), BASE, AT, INDEX, new Map([["AAA", 6e9]]));
  const by = Object.fromEntries(d.list.map(r => [r.sym, r]));
  assert.ok(Math.abs(by.AAA.perf["3M"] - 20) < 1e-9 && Math.abs(by.AAA.rel["3M"] - 10) < 1e-9);
  assert.deepEqual([by.AAA.rs, by.BBB.rs, by.NEW.rs, by.NEW.rel["3M"], by.AAA.value, by.BBB.value, d.rated], [99, 1, null, null, 6e9, null, 2]);
  assert.ok(by.NEW.rel["1M"] > 0);
});

test("a mark with no prices, or without index, drops that period only", () => {
  const o = { AAA: [120, 100, 100, null, 100], BBB: [90, 100, 100, null, 100] };
  const a = R.build(rowsOf(o), BASE, AT, INDEX, new Map());
  assert.deepEqual([plain(a.failed), plain(a.periods), a.rated], [["6M"], ["1M", "3M", "1Y"], 2]);
  const noIndex = new Map(INDEX); noIndex.delete(AT["1Y"]);
  assert.deepEqual(plain(R.build(rowsOf(o), BASE, AT, noIndex, new Map()).failed), ["6M", "1Y"]);
  const none = R.build(rowsOf(o), BASE, AT, new Map(), new Map());
  assert.deepEqual([none.rated, none.list[0].rs, none.failed.length], [0, null, 4]);
});

test("sector groups use the median and skip tiny sectors", () => {
  const r = (sym, m1, m3) => ({ sym, rel: { "1M": m1, "3M": m3 } }), of = s => ({ A: "1000", B: "2000", C: "3000", D: "4000", E: "5000" }[s[0]] || "");
  const three = (k, m1, m3) => [r(k + "1", m1, m3), r(k + "2", m1, m3), r(k + "3", 500, 500)];
  const g = R.sectors([...three("A", 1, 2), ...three("B", 1, -2), ...three("C", -1, 2), ...three("D", -1, -2), r("E1", 1, 1), r("X1", 1, 1), r("A4", null, 9)], of);
  assert.deepEqual(plain(g.map(s => [s.code, s.group, s.n])).sort(), [["1000", "lead", 3], ["2000", "rise", 3], ["3000", "fade", 3], ["4000", "lag", 3]]);
  assert.equal(g[0].m3, 2);
});

const bars = (n, f, from = Date.UTC(2026, 0, 1)) => Array.from({ length: n }, (_, i) => ({ time: from / 1000 + i * 86400, close: f(i) }));
test("breadth: an MA counts only with its full number of bars", () => {
  const acc = new Map(), index = bars(210, () => 1000);
  B.add(acc, bars(210, i => 10 + i)); B.add(acc, bars(210, i => 500 - i));
  const rows = plain(B.rows(acc, index, 2, "2026-01-01", "2026-12-31"));
  assert.equal(rows.length, 210);
  assert.deepEqual(rows[18].slice(2), [null, null, null]);
  assert.deepEqual(rows[19].slice(2), [50, null, null]);
  assert.deepEqual(rows[198].slice(2), [50, 50, null]);
  assert.deepEqual(rows[199].slice(2), [50, 50, 50]);
});

test("breadth: sessions come from VNINDEX, range is inclusive, few tickers → no figure, equal to the MA is not above", () => {
  const acc = new Map(), index = bars(30, () => 1000).filter((_, i) => i !== 25);
  B.add(acc, bars(30, () => 10));
  const rows = plain(B.rows(acc, index, 1, "2026-01-20", "2026-01-30"));
  assert.deepEqual([rows[0][0], rows.at(-1)[0], rows.some(r => r[0] === "2026-01-26"), rows[0][2]], ["2026-01-20", "2026-01-30", false, 0]);
  assert.equal(B.rows(acc, index, 3, "2026-01-20", "2026-01-30")[0][2], null);
});

test("charts: no NaN, names escaped, broken lines at missing values", () => {
  const t = { xLabel: "x", yLabel: "y", quads: ["a", "b", "c", "d"], name: "n" };
  for (const w of [320, 640, 900]) {
    const s = S.scatter([{ name: "<b>&", x: 0, y: 0, tip: 'a"\nb' }, { name: "Two", x: 5, y: -3, tip: "t" }], t, w);
    assert.ok(!/NaN|Infinity|<b>/.test(s) && s.includes("&lt;b&gt;&amp;"));
  }
  assert.ok(!/NaN|Infinity/.test(S.scatter([{ name: "One", x: 0, y: 0, tip: "" }], t)));
  const o = { names: ["MA20", "MA50", "MA200"], indexName: "VNINDEX", name: "n", dateText: d => d };
  const b = S.breadth([["2026-01-01", 5, 50, null, null], ["2026-01-02", 5, null, 40, null], ["2026-02-03", 5, 60, 40, null]], o);
  assert.ok(!/NaN|Infinity|null/.test(b) && (b.match(/class="pl s1" d="([^"]*)"/)[1].match(/M/g) || []).length === 2);
  assert.equal(S.breadth([["2026-01-01", 5, 50, null, null]], o), "");
});
