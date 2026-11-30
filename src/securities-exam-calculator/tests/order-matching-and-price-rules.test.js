// Order matching + tick / ceiling-floor rules against the exam & course examples.
// Run: node --test src/securities-exam-calculator/tests/order-matching-and-price-rules.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCalculatorModules } = require("./load-calculator-modules.js");

const { Book, PriceRule } = loadCalculatorModules();
let n = 0;
const o = (side, type, price, qty, id = "o" + ++n) => ({ id, side, type, price: type === "LO" ? price : NaN, qty });
const L = (side, price, qty, id) => o(side, "LO", price, qty, id);
const sum = (fills, id, key) => fills.filter(f => f[key] === id).reduce((s, f) => s + f.qty, 0);

test("ATO: max volume, tie → closest to last price (CBTTCK)", () => {
  const r = Book.callAuction([L("B", 10300, 1000), L("B", 10200, 2000), L("B", 10100, 3000), L("S", 10000, 1500), L("S", 10100, 1500), L("S", 10200, 2000), L("S", 10300, 1000)], { anchor: 10000 });
  assert.equal(r.price, 10100); assert.equal(r.volume, 3000); assert.equal(r.reason, "anchor");
});

test("ATO: single max volume (MG-DT-CK, OT01 C44)", () => {
  const r = Book.callAuction([L("B", 10200, 1000), L("B", 10100, 3000), L("B", 10000, 3000), L("B", 9900, 2000), L("S", 9900, 1000), L("S", 10000, 2000), L("S", 10100, 2000), L("S", 10200, 3000)], { anchor: 10000 });
  assert.equal(r.price, 10100); assert.equal(r.volume, 4000);
  const q = Book.callAuction([L("B", 30900, 400), L("B", 30600, 1100), L("B", 30500, 800), L("B", 30400, 500), L("S", 30900, 200), L("S", 30800, 300), L("S", 30600, 500), L("S", 30400, 500), L("S", 30300, 500)], { anchor: 30500 });
  assert.equal(q.price, 30600); assert.equal(q.volume, 1500);
});

test("ATO with ATO orders + time priority inside a price (DACB BT01)", () => {
  const A = L("S", 33900, 2000, "A"), C = L("S", 33900, 1500, "C"), B = L("S", 33900, 1500, "B");
  const r = Book.callAuction([o("B", "ATO", 0, 3500, "M1"), L("B", 35000, 2000), L("B", 34900, 2500), L("B", 34000, 3000), L("B", 33600, 2300), L("B", 33500, 5000), L("B", 32000, 4000),
    o("S", "ATO", 0, 2000, "B7"), L("S", 35000, 2500), L("S", 34900, 2000), L("S", 34500, 5000), A, C, B, L("S", 33500, 5000, "B2"), L("S", 32000, 3500, "B1")], { anchor: 33000 });
  assert.equal(r.price, 33900); assert.equal(r.volume, 11000);
  assert.equal(sum(r.fills, "B7", "sell"), 2000); assert.equal(sum(r.fills, "A", "sell"), 500); assert.equal(sum(r.fills, "C", "sell"), 0);
});

test("optional min-imbalance step changes the tie-break (synthetic)", () => {
  const book = [L("B", 10200, 1000), L("B", 10000, 1000), L("S", 10000, 1000), L("S", 10200, 300)];
  assert.equal(Book.callAuction(book, { anchor: 10200 }).price, 10200);
});

test("continuous: MP buy/sell, remainder → LO last ± tick (CĐ4 VHM)", () => {
  const base = () => [L("B", 75000, 5200, "b75"), L("B", 79000, 8000, "b79"), L("S", 80000, 6000), L("S", 83000, 3300), L("S", 84300, 2800)];
  const r = Book.continuous([...base(), o("B", "MP", 0, 8000, "mp")], { ceil: 84300, floor: 73300 });
  assert.equal(JSON.stringify(r.trades.map(t => [t.qty, t.price])), JSON.stringify([[6000, 80000], [2000, 83000]]));
  const s = Book.continuous([...base(), o("S", "MP", 0, 15000, "mps")], { ceil: 84300, floor: 73300 });
  assert.equal(JSON.stringify(s.trades.map(t => [t.qty, t.price])), JSON.stringify([[8000, 79000], [5200, 75000]]));
  assert.equal(s.events.at(-1).conv, 74900); assert.equal(s.events.at(-1).rest, 1800);
});

test("continuous: price-time sequence (DACB C16, OT01 C46)", () => {
  const r = Book.continuous([L("B", 20000, 2000), L("B", 20500, 1000), L("S", 20500, 2000), L("B", 21000, 3000), L("S", 20000, 2000)]);
  assert.equal(JSON.stringify(r.trades.map(t => [t.qty, t.price])), JSON.stringify([[1000, 20500], [1000, 20500], [2000, 21000]]));
  const q = Book.continuous([L("S", 101000, 1000), L("B", 102000, 300), L("B", 103000, 200)]);
  assert.ok(q.trades.every(t => t.price === 101000));
});

test("continuous: MOK / MAK", () => {
  const ok = Book.continuous([L("S", 10000, 500), o("B", "MOK", 0, 1000)], { exch: "HNX" });
  assert.equal(ok.trades.length, 0); assert.equal(ok.events[1].cancel, 1000);
  const ak = Book.continuous([L("S", 10000, 500), o("B", "MAK", 0, 1000)], { exch: "HNX" });
  assert.equal(ak.events[1].filled, 500); assert.equal(ak.events[1].cancel, 500);
});

test("tick size + ceiling/floor rounding toward reference", () => {
  assert.equal(PriceRule.tick(9990), 10); assert.equal(PriceRule.tick(49950), 50); assert.equal(PriceRule.tick(50000), 100); assert.equal(PriceRule.tick(9990, "HNX"), 100);
  let l = PriceRule.limits(78800, "HOSE"); assert.equal(l.ceil, 84300); assert.equal(l.floor, 73300);
  l = PriceRule.limits(33000, "HOSE"); assert.equal(l.ceil, 35300); assert.equal(l.floor, 30700);
  l = PriceRule.limits(12000, "HNX"); assert.equal(l.ceil, 13200); assert.equal(l.floor, 10800);
});

test("review regressions: MP sell tick at band edge, no anchor, multi-root IRR", () => {
  const s = Book.continuous([L("B", 10000, 100), o("S", "MP", 0, 300)]);
  assert.equal(s.events[1].conv, 9990);
  const r = Book.callAuction([o("B", "ATO", 0, 1000), o("S", "ATO", 0, 1000)], { anchor: NaN });
  assert.equal(r.price, null);
  const t = Book.callAuction([L("B", 10200, 1000), L("B", 10100, 1000), L("S", 10100, 1000), L("S", 10200, 1000)], { anchor: NaN });
  assert.equal(t.price, 10200);
});

test("Fin.irr finds a root when cash flows change sign twice", () => {
  const { Fin } = loadCalculatorModules();
  const irr = Fin.irr([-100, 230, -132]);
  assert.ok(Math.abs(irr - 0.1) < 1e-6 || Math.abs(irr - 0.2) < 1e-6, String(irr));
});
