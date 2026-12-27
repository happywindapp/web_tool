// KRX order matching rules (HOSE/HNX since 05/2025) vs textbook Book.callAuction / Book.continuous.
// Run: node --test src/securities-exam-calculator/tests/order-matching-krx.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Book, BookKrx, PriceRule, I18n, Num } = loadCalculatorModules();
const L = (id, side, type, price, qty) => ({ id, side, type, price: type === "LO" ? price : NaN, qty });
const fillQty = (fills, id) => fills.filter(f => f.buy === id || f.sell === id).reduce((s, f) => s + f.qty, 0);
const recOf = (res, id) => res.recorded.find(r => r.id === id)?.price;
const plain = x => JSON.parse(JSON.stringify(x));

test("KRX Example 1 (HOSE): price gap 125.100, KL 500, ATO recorded 124.800", () => {
  const orders = [
    L("1", "B", "LO", 125400, 500),
    L("2", "S", "LO", 125300, 300),
    L("3", "B", "LO", 125000, 400),
    L("4", "S", "LO", 124900, 400),
    L("5", "S", "ATO", NaN, 100),
  ];
  const lim = PriceRule.limits(125000, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 125000, last: NaN, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 125100);
  assert.equal(krx.volume, 500);
  assert.equal(recOf(krx, "5"), 124800);
  assert.deepEqual(plain(krx.table.filter(r => r.a).map(r => r.p).sort((a, b) => a - b)), [125000, 125100, 125200, 125300]);
  assert.deepEqual(plain(krx.table.filter(r => r.b).map(r => r.p).sort((a, b) => a - b)), [125100, 125200]);

  const old = Book.callAuction(orders, { anchor: 125000 });
  assert.equal(old.price, 125000);
  assert.equal(old.volume, 500);
});

test("KRX Example 2 (HOSE): empty set (b), fallback (d) chooses 85.700, KL 200", () => {
  const orders = [
    L("1", "S", "LO", 85200, 100),
    L("2", "S", "LO", 85300, 100),
    L("3", "S", "LO", 85700, 100),
    L("4", "B", "LO", 85700, 200),
    L("5", "B", "LO", 85600, 500),
  ];
  const lim = PriceRule.limits(85900, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 85900, last: 85900, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 85700);
  assert.equal(krx.volume, 200);
  assert.deepEqual(plain(krx.table.filter(r => r.a).map(r => r.p).sort((a, b) => a - b)), [85600, 85700]);
  assert.equal(krx.table.filter(r => r.b).length, 0);

  const old = Book.callAuction(orders, { anchor: 85900 });
  assert.equal(old.price, 85700);
  assert.equal(old.volume, 200);
});

test("KRX: LO buy at ceiling entered before ATO buy has time priority", () => {
  const orders = [
    L("LO", "B", "LO", 21400, 1000),
    L("ATO", "B", "ATO", NaN, 1000),
    L("S", "S", "LO", 20000, 1000),
  ];
  const lim = PriceRule.limits(20000, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 20000, last: NaN, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 21400);
  assert.equal(krx.volume, 1000);
  assert.equal(fillQty(krx.fills, "LO"), 1000);
  assert.equal(fillQty(krx.fills, "ATO"), 0);

  const old = Book.callAuction(orders, { anchor: 20000 });
  assert.equal(old.price, 20000);
  assert.equal(fillQty(old.fills, "ATO"), 1000);
  assert.equal(fillQty(old.fills, "LO"), 0);
});

test("KRX: ATO buy entered before LO buy at ceiling keeps time priority", () => {
  const orders = [
    L("ATO", "B", "ATO", NaN, 1000),
    L("LO", "B", "LO", 21400, 1000),
    L("S", "S", "LO", 20000, 1000),
  ];
  const lim = PriceRule.limits(20000, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 20000, last: NaN, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 21400);
  assert.equal(krx.volume, 1000);
  assert.equal(fillQty(krx.fills, "ATO"), 1000);
  assert.equal(fillQty(krx.fills, "LO"), 0);

  const old = Book.callAuction(orders, { anchor: 20000 });
  assert.equal(old.price, 20000);
  assert.equal(fillQty(old.fills, "ATO"), 1000);
});

test("KRX: ATO-only book (buy 500 vs sell 300, ref 20.000) → 20.050, KL 300", () => {
  const orders = [L("B", "B", "ATO", NaN, 500), L("S", "S", "ATO", NaN, 300)];
  const lim = PriceRule.limits(20000, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 20000, last: NaN, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 20050);
  assert.equal(krx.volume, 300);

  const old = Book.callAuction(orders, { anchor: 20000 });
  assert.equal(old.price, 20000);
  assert.equal(old.volume, 300);
});

test("KRX: ATC-only book (buy 300 vs sell 500, last 20.500) → 20.450, KL 300", () => {
  const orders = [L("B", "B", "ATC", NaN, 300), L("S", "S", "ATC", NaN, 500)];
  const lim = PriceRule.limits(20000, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 20000, last: 20500, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 20450);
  assert.equal(krx.volume, 300);

  const old = Book.callAuction(orders, { anchor: 20500 });
  assert.equal(old.price, 20500);
  assert.equal(old.volume, 300);
});

test("KRX Example 3 (continuous): both rules match 900@40.800 and 100@40.850", () => {
  const orders = [
    L("4", "S", "LO", 40900, 200),
    L("2", "S", "LO", 40850, 200),
    L("6", "S", "LO", 40850, 300),
    L("7", "S", "LO", 40800, 900),
    L("8", "B", "LO", 40850, 1000),
  ];
  for (const rule of ["old", "krx"]) {
    const r = Book.continuous(orders, { exch: "HOSE", ceil: 43650, floor: 37950, rule });
    assert.deepEqual(plain(r.trades.map(t => [t.buy, t.sell, t.qty, t.price])), [
      ["8", "7", 900, 40800],
      ["8", "2", 100, 40850],
    ]);
  }
});

test("KRX continuous: MTL remainder converts to LO at last ± 1 tick (capped at ceil/floor)", () => {
  const base = [L("s1", "S", "LO", 40500, 500), L("s2", "S", "LO", 40600, 400)];
  const old = Book.continuous([...base, L("m1", "B", "MTL", NaN, 1200)], { exch: "HOSE", ceil: 42800, floor: 37200, rule: "old" });
  const krx = Book.continuous([...base, L("m1", "B", "MTL", NaN, 1200)], { exch: "HOSE", ceil: 42800, floor: 37200, rule: "krx" });
  assert.equal(old.events.at(-1).conv, 40600);
  assert.equal(krx.events.at(-1).conv, 40650);
  assert.equal(krx.events.at(-1).rest, 300);

  // Tick band boundary: selling after matching at 10.000 steps down by 10 (not 50).
  const edge = Book.continuous([L("b1", "B", "LO", 10000, 100), L("ms", "S", "MTL", NaN, 300)], { exch: "HOSE", ceil: 10700, floor: 9300, rule: "krx" });
  assert.equal(edge.events.at(-1).conv, 9990);
});

test("KRX handles decimal × 1000 rounding trap (33,35 × 1000)", () => {
  const orders = [
    L("1", "B", "LO", 33.35 * 1000, 500),
    L("2", "S", "LO", 33.35 * 1000, 500),
  ];
  const lim = PriceRule.limits(33350, "HOSE");
  const krx = BookKrx.callAuction(orders, { ref: 33.35 * 1000, last: NaN, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, "HOSE") });
  assert.equal(krx.price, 33350);
  assert.equal(krx.volume, 500);
  assert.ok(krx.table.some(r => r.a));
});

test("KRX properties on seeded random books: (a) non-empty, same volume, fills balanced", () => {
  const ctx = vm.createContext({ PriceRule, Num, I18n, T: I18n.t, Math, Date, Set, Map, console });
  vm.runInContext(read("js/features/exam-practice-and-order-book-parser.js") + "\n;globalThis.E = ExamHelper;", ctx);
  const ExamHelper = ctx.E;
  let seed = 123;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 400; i++) {
    const exch = i % 2 ? "HOSE" : "HNX";
    const bk = ExamHelper.generateOrderBook("call", exch, rng, "krx");
    const ref = Math.round(bk.ref * bk.unit);
    const lim = PriceRule.limits(ref, exch);
    const last = typeof bk.last === "number" ? Math.round(bk.last * bk.unit) : NaN;
    const orders = bk.rows.map((r, k) => L("#" + k, r.side, r.type, r.type === "LO" ? Math.round(r.price * bk.unit) : NaN, r.qty));
    const krx = BookKrx.callAuction(orders, { ref, last, ceil: lim.ceil, floor: lim.floor, tickOf: p => PriceRule.tick(p, exch) });
    const old = Book.callAuction(orders, { anchor: Number.isFinite(last) ? last : ref });
    assert.equal(krx.volume, old.volume, `volume mismatch on seed #${i}`);
    if (krx.volume > 0) {
      assert.ok(krx.table.some(r => r.a), `set (a) empty on seed #${i}`);
      assert.equal(krx.fills.reduce((s, f) => s + f.qty, 0), krx.volume, `fill sum mismatch on seed #${i}`);
      const buySum = orders.filter(o => o.side === "B").reduce((s, o) => s + fillQty(krx.fills, o.id), 0);
      const sellSum = orders.filter(o => o.side === "S").reduce((s, o) => s + fillQty(krx.fills, o.id), 0);
      assert.equal(buySum, krx.volume, `buy allocation mismatch on seed #${i}`);
      assert.equal(sellSum, krx.volume, `sell allocation mismatch on seed #${i}`);
    }
  }
});

test("BookView.set defaults missing rule to old for backward-compatible share links", () => {
  const ctx = vm.createContext({ Num, I18n, T: I18n.t, Math, Date, Set, Map, JSON, console });
  vm.runInContext(read("js/ui/order-book-editor-view.js") + "\n;globalThis.BV = BookView;", ctx);
  const BV = ctx.BV;
  assert.equal(BV.set({ mode: "call", exch: "HOSE", unit: 1000, ref: 125, last: "", minImb: false, rows: [] }), true);
  assert.equal(BV.get().rule, "old");
  assert.equal(BV.set({ mode: "call", exch: "HOSE", rule: "invalid", unit: 1000, ref: 125, last: "", minImb: false, rows: [] }), true);
  assert.equal(BV.get().rule, "old");
  assert.equal(BV.set({ mode: "call", exch: "HOSE", rule: "krx", unit: 1000, ref: 125, last: "", minImb: false, rows: [] }), true);
  assert.equal(BV.get().rule, "krx");
});
