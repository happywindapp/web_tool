// Listed bonds: units, price band, decimals, derived figures and the columns / checks that assume 10-share lots. Run: node --test src/vn-stock-price-board/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = vm.createContext({ T: s => s, console });
vm.runInContext([...["lunar-solar-conversion-ho-ngoc-duc", "vietnam-solar-lunar-holidays", "trading-days-vn"].map(f => "../../vietnamese-lunar-calendar/js/calendar/" + f), "model/watchlist-symbol-parser", "model/trade-ledger-replay", "model/portfolio-performance-math", "model/quote-price-model", "model/bond-terms-and-yield", "model/board-columns-and-format", "model/trade-volume-profile-and-whales", "model/market-breadth-sectors-and-screener",
  "model/alert-rules-and-target-math", "data/vps-datafeed-client", "ui/pro-calculator-handoff-link"].map(f => fs.readFileSync(path.join(__dirname, "../js", f + ".js"), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { QuoteModel, BondMath, Fmt, BoardCols, TradeAnalysis, Mkt, AlertRule, Feed, Universe, ProCalcLink, PerfMath };", ctx);
const { QuoteModel, BondMath, Fmt, BoardCols, TradeAnalysis, Mkt, AlertRule, Feed, Universe, ProCalcLink, PerfMath } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));

// Shape of a VPS row of a listed bond (values made up).
const RAW = { sym: "ABC124001", marketId: "HCX", sType: "T", c: 999999.999, f: 0, r: 104.183, lastPrice: 104.187, lastVolume: 100, lot: 100000, g1: "104.183|5|e", g4: "104.287|7|i", avePrice: "104.2", fBVol: "10", fSVolume: "0" };
const TERMS = { couponRate: 9.5, faceValue: 100000, issuedDate: "2024-01-31", matureDate: "2027-01-31", interestType: "UNFIXED", frequencyInterestType: "SEMIANNUAL", issuer: "Công ty Cổ phần Mẫu ABC", issuedVol: 1000 };
const bond = (terms = TERMS) => { const q = QuoteModel.quote(RAW); q.bond.terms = BondMath.terms(terms); q.bondCalc = BondMath.calc(q.bond.terms, q.last, "2026-12-28"); return q; };

test("bond quote: no price band, 3-decimal change, volume in bonds", () => {
  const q = QuoteModel.quote(RAW);
  assert.equal(q.ex, "HNX"); assert.equal(q.ceil, 0); assert.equal(q.floor, 0);
  assert.equal(q.chg, 0.004); assert.equal(QuoteModel.tone(q.last, q), "up"); assert.equal(QuoteModel.tone(104.183, q), "ref");
  assert.ok(Math.abs(q.val - 10.42) < 1e-9);
  assert.equal(Mkt.value(q), 100000 * 104.2 * 1000); assert.equal(Mkt.foreignNet(q), 10 * 104.2 * 1000);
  assert.equal(QuoteModel.quote({ ...RAW, sType: "S" }).ceil, 999999.999);
});

test("bond board cells: 3 decimals, never ×10, no ceiling / floor columns", () => {
  const cols = BoardCols.visible({ bond: true, unit: "share" }), cell = k => cols.find(c => c.k === k).f(bond(), { unit: "share" }).t;
  assert.ok(!cols.some(c => c.k === "ceil" || c.k === "floor" || c.cls === "lv23"));
  assert.equal(cell("last"), "104.187"); assert.equal(cell("totVol"), "100,000"); assert.equal(cell("chg"), "+0.004");
  assert.deepEqual(["bdRate", "bdKind", "bdYield", "bdMature", "bdLeft", "bdIssuer"].map(cell), ["9.50%", "Thả nổi", "9.12%", "31/01/2027", "0.1", "Mẫu ABC"]);
  assert.ok(BoardCols.visible({}).every(c => !c.k.startsWith("bd")));
  assert.equal(Fmt.priceOf({}, 54.2), "54.20");
});

test("bond sort keys: missing terms go last", () => {
  const a = bond(), b = { ...QuoteModel.quote({ ...RAW, sym: "XYZ124001" }) };
  for (const k of ["bdRate", "bdYield", "bdLeft"]) for (const d of [1, -1]) assert.equal(BoardCols.sortQuotes([b, a], k, d)[0].sym, "ABC124001");
});

test("BondMath: unusable coupons and faces stay unknown", () => {
  assert.equal(BondMath.terms({ ...TERMS, couponRate: 7375 }).coupon, 0);
  assert.equal(BondMath.calc(BondMath.terms({ ...TERMS, faceValue: 0 }), 104, "2026-12-28").curYield, null);
  assert.equal(BondMath.calc(null, 104, "2026-12-28"), null);
  assert.equal(BondMath.calc(BondMath.terms({}), 104, "2026-12-28").days, null);
  assert.equal(BondMath.shortIssuer("Ngân hàng Thương mại Cổ phần Mẫu"), "NH Mẫu"); assert.equal(BondMath.shortIssuer("Tổng công ty Mẫu - Công ty cổ phần"), "Tổng công ty Mẫu - Công ty cổ phần");
});

test("large orders of a bond are valued per bond", () => {
  const t = [{ price: 104.187, vol: 5000, side: "B" }, { price: 104.183, vol: 1, side: "S" }];
  assert.ok(Math.abs(TradeAnalysis.whales(t, 0.5, false, 1).big.valBn - 0.520935) < 1e-9);
  assert.deepEqual(plain(TradeAnalysis.profile(t, 1000).levels.map(l => l.price)), [104.187, 104.183]);
});

test("bond codes are told apart from shares, ETFs, warrants and futures", () => {
  for (const s of ["VBAC12601", "CII425021", "F88126002", "BAB122030"]) assert.ok(Feed.isBond(s), s);
  for (const s of ["FPT", "A32", "CFPT2501", "FUEVFVND", "E1VFVN30", "41I1H1000"]) assert.ok(!Feed.isBond(s), s);
  assert.deepEqual(plain(Universe.floors()), ["HOSE", "UPCOM"]);
});

test("alerts: a bond only takes rules that need no candles or price band", () => {
  for (const t of ["above", "below", "pctUp", "pctDown", "posLoss"]) assert.ok(AlertRule.fits(t, "CII425021"), t);
  for (const t of ["trail", "volSpike", "ceilHit", "floorHit", "maUp", "planBuy"]) { assert.ok(!AlertRule.fits(t, "CII425021"), t); assert.ok(AlertRule.fits(t, "FPT") && AlertRule.fits(t, AlertRule.HELD), t); }
  assert.equal(Fmt.priceFor("CII425021", 104.187), "104.187"); assert.equal(Fmt.priceFor("FPT", 54.2), "54.20");
});

test("bought bonds can be sold from T+1, shares from T+2", () => {
  const day = sym => PerfMath.shares([{ id: "a0000001", sym, date: "2026-12-28", type: "BUY", qty: 100, price: 100, fee: 0, tax: 0 }], sym, "2026-12-28").pending[0].date;
  assert.equal(day("CII425021"), "2026-12-29"); assert.equal(day("FPT"), "2026-12-30");
});

test("calculator link: yield from price with every term, none when one is missing", () => {
  const p = ProCalcLink.payload(bond());
  assert.equal(p.calc, "bond-yield-from-price");
  assert.deepEqual([p.inputs.price, p.inputs.par, p.inputs.rate, p.inputs.frequency, p.inputs.maturity, p.inputs.priceType], [104187, 100000, 0.095, "2", "31/01/2027", "dirty"]);
  assert.equal(ProCalcLink.payload(bond({ ...TERMS, couponRate: 7375 })), null);
  assert.equal(ProCalcLink.payload(QuoteModel.quote(RAW)), null);
  const cw = { sym: "CFPT2529", last: 0.04, ref: 0.02, cw: {}, cwCalc: { uPx: 47.1, uRef: 45.5, strikeK: 92.768, ratio: 6.9424 } };
  assert.deepEqual({ ...ProCalcLink.payload(cw).inputs }, { underlyingPrice: 47100, strike: 92768, ratio: 6.9424, cwPrice: 40, refUnderlying: 45500, refCw: 20 });
  assert.equal(ProCalcLink.payload({ ...cw, cwCalc: { ...cw.cwCalc, uPx: 0 } }), null);
});

test("put-through column and 2-decimal average", () => {
  const cols = BoardCols.visible({ bond: true, hl: true }), cell = (q, k) => cols.find(c => c.k === k).f(q, {}).t, a = { ...bond(), ptVal: 0.0012 }, b = { ...bond(), sym: "XYZ124001", ptVal: 180.5 };
  assert.deepEqual([cell(a, "bdPt"), cell(b, "bdPt"), cell({ ...a, ptVal: null }, "bdPt"), cell(a, "avg")], ["0.001", "181", "", "104.20"]);
  assert.equal(BoardCols.sortQuotes([a, b], "ptVal", -1)[0].sym, "XYZ124001");
  assert.ok(!BoardCols.visible({}).some(c => c.k === "bdPt"));
});

test("a sort only applies where its column is shown", () => {
  const s = { key: "ptVal", dir: -1 }, none = { key: "", dir: 0 };
  assert.deepEqual(plain(BoardCols.activeSort(s, { bond: true })), s);
  assert.deepEqual(plain(BoardCols.activeSort(s, {})), none);
  assert.deepEqual(plain(BoardCols.activeSort({ key: "cwPrem", dir: 1 }, {})), none);
  assert.deepEqual(plain(BoardCols.activeSort({ key: "pct", dir: 1 }, {})), { key: "pct", dir: 1 });
});
