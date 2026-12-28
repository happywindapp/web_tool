// Trade ledger: replay (cross-checked with the WAC engine of vn-securities-calculator), migration from old positions, storage failures, import merge.
// Run: node --test src/vn-stock-price-board/tests/trade-ledger-replay.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
const PURE = ["model/watchlist-symbol-parser.js", "model/portfolio-positions-math.js", "model/trade-ledger-replay.js", "model/trade-ledger-merge.js", "model/trade-input-parser.js", "model/watchlist-file-format.js"];
const P = "web_tool.vn-stock-price-board.";

// store: backing Map shared by several "tabs"; opt.full makes every write fail.
function boot(store = new Map(), opt = {}) {
  const events = [];
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { if (opt.full) throw new Error("quota"); store.set(k, String(v)); } };
  const ctx = vm.createContext({ SampleLedger: { on: false }, localStorage, addEventListener: (n, f) => events.push(f) });
  vm.runInContext([...PURE, "ui/watchlist-store.js", "ui/trade-ledger-store.js"].map(read).join("\n;\n")
    + "\n;globalThis.M = { Ledger, TradeInput, LedgerMerge, LedgerStore, WatchFile, PortfolioMath, Watch };", ctx);
  return { ...ctx.M, opt, store, storageEvent: () => events.forEach(f => f({ key: P + "ledger" })) };
}
const { Ledger, TradeInput, LedgerMerge, WatchFile, PortfolioMath } = boot();
const plain = v => JSON.parse(JSON.stringify(v));
let n = 0;
const row = (type, date, qty, price, x = {}) => ({ id: "t" + String(++n).padStart(5, "0"), sym: "AAA", date, type, qty, price, fee: 0, tax: 0, ...x });
const near = (a, b, msg, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} ≠ ${b}`);

test("replay: buys average with fees, sells realise P&L, closing and reopening starts from zero cost", () => {
  const es = [row("BUY", "2026-01-05", 100, 10, { fee: 1500 }), row("BUY", "2026-01-06", 100, 20, { fee: 3000 }), row("SELL", "2026-01-07", 50, 30, { fee: 2250, tax: 1500 })];
  let s = Ledger.replay(es).AAA;
  assert.equal(s.qty, 150);
  near(s.avgCost, 15.0225, "avgCost");
  near(s.realized, 1500000 - 3750 - 751125, "realized");
  es.push(row("SELL", "2026-01-08", 150, 10)); s = Ledger.replay(es).AAA;
  assert.deepEqual([s.qty, s.cost, s.avgCost], [0, 0, 0]);
  es.push(row("BUY", "2026-01-09", 10, 7)); s = Ledger.replay(es).AAA;
  assert.deepEqual([s.qty, s.cost], [10, 70000]);
});

test("replay: order is by date; ex-date events apply before trades of the same day; undated opening first", () => {
  const s = Ledger.replay([row("SELL", "2026-02-02", 110, 12), row("DIV_STOCK", "2026-02-02", 10, 0), row("BUY", "2026-02-02", 5, 11), row("OPEN", "", 100, 10)]).AAA;
  assert.equal(s.errors.length, 0);
  assert.equal(s.qty, 5);
  const late = Ledger.replay([row("OPEN", "2026-02-02", 100, 10), row("DIV_STOCK", "2026-02-02", 10, 0)]).AAA;
  assert.equal(late.rows[0].qty, 10, "an opening balance dated on the ex-date comes after the event");
});

test("replay: overselling is reported and never gives a negative holding; newErrors finds what an edit breaks", () => {
  const buy = row("BUY", "2026-01-05", 100, 10), sell = row("SELL", "2026-01-06", 80, 11);
  const s = Ledger.replay([sell, { ...buy, qty: 50 }]).AAA;
  assert.equal(s.qty, 50);
  assert.deepEqual(plain(s.errors), [{ id: sell.id, have: 50, need: 80 }]);
  assert.equal(Ledger.newErrors([buy, sell], [sell])[0].id, sell.id);
  assert.equal(Ledger.newErrors([sell], [sell]).length, 0, "an error that was already there does not block other edits");
});

test("clean: whitelist fields, reject bad rows but hand them back", () => {
  const ok = row("BUY", "2026-01-05", 100, 10, { evil: 1, note: "x".repeat(500) });
  const bad = [null, row("BUY", "", 1, 1), row("BUY", "2026-02-30", 1, 1), row("BUY", "2026-01-05", 1.5, 1), row("BUY", "2026-01-05", 1, "10"), row("SELL", "2026-01-05", 1, NaN),
    row("BUY", "2026-01-05", 1, 1, { fee: -1 }), row("BUY", "2026-01-05", 1, 1, { sym: "<b>" }), row("HACK", "2026-01-05", 1, 1), { ...ok }];
  const r = Ledger.clean([ok, ...bad]);
  assert.equal(r.entries.length, 1);
  assert.equal(r.rejected.length, bad.length);
  assert.equal(r.entries[0].evil, undefined);
  assert.equal(r.entries[0].note.length, 200);
  assert.equal(Ledger.clean("nope").entries.length, 0);
});

test("replay matches EquityFeesWac.wacAndPnl on random trade sequences", () => {
  const files = [
    "../../vn-securities-calculator/js/equity/parse-equity-trades.js",
    "../../vn-securities-calculator/js/equity/equity-wac-and-pnl.js",
    "../../vn-securities-calculator/js/equity/equity-fees-and-wac.js",
  ].map(f => fs.readFileSync(path.join(__dirname, f), "utf8"));
  const src = f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8");
  const ctx = vm.createContext({ T: s => s, Num: { fmt: String, pct: String } });
  vm.runInContext(["vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js"].map(src).concat(files).join("\n;\n") + "\n;globalThis.W = EquityFeesWac;", ctx);
  let seed = 7; const rnd = k => (seed = (seed * 48271) % 2147483647) % k;
  for (let run = 0; run < 60; run++) {
    const mine = [], theirs = []; let hold = 0;
    for (let i = 0; i < 25; i++) {
      const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), price = (500 + rnd(9500)) / 100, vnd = Math.round(price * 1000);
      const type = !hold ? "BUY" : ["BUY", "BUY", "SELL", "SELL", "DIV_CASH", "DIV_STOCK", "RIGHTS"][rnd(7)];
      const qty = type === "SELL" ? 1 + rnd(hold) : type === "DIV_CASH" ? hold : 1 + rnd(5000);
      // The default charges of the trade form must equal the calculator's, including the 5% on sold dividend shares.
      const { fee, tax } = TradeInput.build({ sym: "AAA", date, type, qty, price: vnd / 1000 }, { today: "2026-12-31", feePct: 0.15, bonus: Ledger.bonusLeft(mine, "AAA", date) }).entry;
      hold += type === "SELL" ? -qty : type === "DIV_CASH" ? 0 : qty;
      mine.push(row(type, date, qty, type === "DIV_STOCK" ? 0 : price, { fee, tax }));
      theirs.push({ side: type, qty, price: type === "DIV_STOCK" ? 0 : vnd, feeRate: null });
    }
    const s = Ledger.replay(Ledger.clean(mine).entries).AAA, r = ctx.W.wacAndPnl({ trades: theirs, brokerFeeRate: 0.0015, sellTaxRate: 0.001 });
    assert.equal(r.error, null);
    assert.equal(s.qty, r.value.holdQty);
    // Half-đồng charges may round the other way, at most 1 đ per trade.
    near(s.cost, r.value.totalCost, "cost", 5);
    // The calculator books net cash dividends inside realizedPnl.
    near(s.realized + s.dividends, r.value.realizedPnl, "realized + dividends", 5);
  }
});

const legacy = { FPT: { qty: 1000, avgCost: 70.125 }, HPG: { qty: 333, avgCost: 21.7 } };
const withLegacy = () => new Map([[P + "positions", JSON.stringify(legacy)]]);
const held = m => Object.fromEntries(Object.entries(m.LedgerStore.replay()).filter(([, s]) => s.qty).map(([k, s]) => [k, [s.qty, Math.round(s.cost)]]));

test("migration: same holdings and P&L, positions key untouched, second start does not double", () => {
  const store = withLegacy(), a = boot(store), first = store.get(P + "ledger");
  assert.deepEqual(held(a), { FPT: [1000, 70125000], HPG: [333, 7226100] });
  assert.equal(store.get(P + "positions"), JSON.stringify(legacy));
  assert.deepEqual(held(boot(store)), held(a));
  assert.equal(store.get(P + "ledger"), first);
  const q = { last: 66.4, ref: 65.2 }, s = a.LedgerStore.replay().FPT;
  const before = PortfolioMath.evalOne(legacy.FPT, q, { netFee: true }), after = PortfolioMath.evalOne({ qty: s.qty, avgCost: s.avgCost, cost: s.cost }, q, { netFee: true });
  near(after.pnlVnd, before.pnlVnd, "pnl");
});

test("migration: a deleted portfolio stays deleted after a restart", () => {
  const store = withLegacy();
  assert.equal(boot(store).LedgerStore.update(() => []), "");
  assert.deepEqual(held(boot(store)), {});
});

test("store: blocked storage keeps data in memory, says so, and saves once storage works again", () => {
  const store = withLegacy(), a = boot(store, { full: true });
  assert.equal(a.LedgerStore.status().unsaved, true);
  assert.equal(a.LedgerStore.update(es => [...es, row("BUY", "2026-01-05", 5, 9)]), "storage");
  assert.equal(held(a).AAA[0], 5);
  assert.equal(store.has(P + "ledger"), false);
  a.opt.full = false;
  assert.equal(a.LedgerStore.update(es => [...es, row("BUY", "2026-01-06", 5, 9)]), "");
  assert.equal(held(boot(store)).AAA[0], 10);
});

test("store: damaged or newer ledger is read-only and never overwritten", () => {
  for (const raw of ["{oops", '{"v":2,"entries":[]}', '{"v":1}']) {
    const store = withLegacy(); store.set(P + "ledger", raw);
    const a = boot(store);
    assert.equal(a.LedgerStore.status().locked, true, raw);
    assert.equal(a.LedgerStore.update(() => []), "locked");
    assert.equal(store.get(P + "ledger"), raw);
  }
});

test("store: invalid rows survive later writes; overselling edits are refused", () => {
  const good = row("BUY", "2026-01-05", 10, 9), junk = { sym: "AAA", type: "BUY", qty: "?" };
  const store = new Map([[P + "ledger", JSON.stringify({ v: 1, entries: [good, junk] })]]), a = boot(store);
  assert.equal(a.LedgerStore.status().rejected, 1);
  assert.equal(a.LedgerStore.update(es => [...es, row("SELL", "2026-01-06", 10, 9)]), "");
  assert.deepEqual(JSON.parse(store.get(P + "ledger")).entries.at(-1), junk);
  assert.equal(a.LedgerStore.update(es => es.filter(e => e.type !== "BUY")), "oversell");
  assert.equal(a.LedgerStore.all().length, 2);
});

test("store: two tabs both keep their rows", () => {
  const store = withLegacy(), a = boot(store), b = boot(store);
  a.LedgerStore.update(es => [...es, row("BUY", "2026-01-05", 1, 9)]);
  b.LedgerStore.update(es => [...es, row("BUY", "2026-01-05", 2, 9)]);
  a.storageEvent();
  assert.equal(held(a).AAA[0], 3);
});

test("file: the ledger is exported whole (sold tickers too) and importing it back changes nothing", () => {
  const ledger = [row("OPEN", "", 100, 10, { sym: "FPT" }), row("BUY", "2026-01-05", 10, 9), row("SELL", "2026-01-06", 10, 11)];
  const r = WatchFile.parse(WatchFile.build({ watch: ["FPT"], positions: { FPT: { qty: 100, avgCost: 10 } }, ledger }));
  assert.equal(r.ledger.length, 3);
  assert.equal(r.positions.FPT.qty, 100, "older versions still read positions");
  const inc = Ledger.clean(r.ledger).entries;
  assert.deepEqual(plain(LedgerMerge.plan(ledger, inc)), { add: [], conflicts: {} });
  assert.equal(LedgerMerge.plan([], inc).add.length, 3);
});

test("merge: missing rows are added, edited or unrelated tickers are conflicts, resolve replaces only those", () => {
  const a = row("BUY", "2026-01-05", 10, 9), b = row("BUY", "2026-01-06", 10, 9), other = row("BUY", "2026-01-05", 7, 5, { sym: "BBB" });
  assert.deepEqual(plain(LedgerMerge.plan([a], [a, b]).add), [b]);
  assert.deepEqual(Object.keys(LedgerMerge.plan([a, other], [{ ...a, qty: 99 }]).conflicts), ["AAA"]);
  assert.deepEqual(Object.keys(LedgerMerge.plan([a], [b]).conflicts), ["AAA"], "no row in common: adding could count the same shares twice");
  const next = LedgerMerge.resolve([a, other], { AAA: [{ ...b, id: other.id }] });
  assert.equal(next.length, 2);
  assert.equal(new Set(next.map(e => e.id)).size, 2);
  assert.deepEqual(plain(LedgerMerge.resolve([a], {})), [a]);
});

test("merge: old positions file — new ticker added, same holding ignored, different holding asks", () => {
  const cur = [row("BUY", "2026-01-05", 1000, 70.125, { sym: "FPT" })];
  const inc = LedgerMerge.fromPositions({ ...legacy, "BAD!": { qty: 1, avgCost: 1 }, MWG: { qty: -1, avgCost: 2 } }), p = LedgerMerge.plan(cur, inc, { positionsOnly: true });
  assert.deepEqual(plain(p.add.map(e => e.sym)), ["HPG"]);
  assert.deepEqual(plain(p.conflicts), {});
  assert.deepEqual(Object.keys(LedgerMerge.plan([{ ...cur[0], qty: 900 }], inc, { positionsOnly: true }).conflicts), ["FPT"]);
});

test("store: a tab with unsaved changes takes in rows stored by another tab, keeps its own deletions", () => {
  const store = new Map(), a = boot(store), [x, y, z, w] = ["AAA", "BBB", "CCC", "DDD"].map(sym => row("BUY", "2026-01-05", 100, 10, { sym }));
  a.LedgerStore.update(es => [...es, x, y]);
  a.opt.full = true;
  assert.equal(a.LedgerStore.update(es => es.filter(e => e.id !== x.id)), "storage");
  const b = boot(store); b.LedgerStore.update(es => [...es, z]);
  a.opt.full = false;
  assert.equal(a.LedgerStore.update(es => [...es, w]), "");
  assert.deepEqual(plain(boot(store).LedgerStore.all().map(e => e.sym)), ["BBB", "CCC", "DDD"]);
});

test("holding with zero cost (dividend shares after selling out) is still valued", () => {
  const s = Ledger.replay([row("BUY", "2026-01-05", 100, 10), row("SELL", "2026-01-06", 100, 12), row("DIV_STOCK", "2026-01-07", 10, 0)]).AAA;
  const ev = PortfolioMath.evalOne({ qty: s.qty, avgCost: s.avgCost, cost: s.cost }, { last: 20, ref: 20 });
  assert.equal(ev.pnlVnd, 200000); assert.equal(ev.pnlPct, null);
});

test("day P&L: shares bought in the session gain from their buy price, older ones from the reference", () => {
  const es = [row("BUY", "2026-01-05", 100, 10), row("BUY", "2026-01-06", 200, 53), row("BUY", "2026-01-06", 100, 50), row("SELL", "2026-01-06", 100, 53)];
  assert.deepEqual(plain(Ledger.boughtOn(es, "2026-01-06")), { AAA: { qty: 300, value: 15600 } });
  assert.deepEqual(plain(Ledger.boughtOn(es, "2026-01-07")), {});
  assert.deepEqual(plain(Ledger.boughtOn([row("OPEN", "2026-01-06", 100, 10)], "2026-01-06")), {}, "an opening balance was held before");
  const q = { ref: 50, last: 52 }, ev = x => PortfolioMath.evalOne({ qty: 1000, avgCost: 53, ...x }, q, {});
  assert.equal(ev({ fresh: { qty: 1000, value: 53000 } }).dayPnlVnd, -1000000);
  assert.equal(ev({}).dayPnlVnd, 2000000);
  const mix = ev({ fresh: { qty: 400, value: 21200 } });
  assert.deepEqual([mix.dayPnlVnd, mix.dayBase], [600 * 2000 - 400 * 1000, 600 * 50000 + 400 * 53000]);
  assert.equal(ev({ qty: 100, fresh: { qty: 400, value: 21200 } }).dayPnlVnd, -100000);
});

test("watchlist: two tabs both keep what they added; a failed save keeps the copy in memory", () => {
  const store = new Map(), a = boot(store), b = boot(store);
  a.Watch.replace(["FPT"]); b.Watch.add(["SHS"]); a.Watch.add(["DGC"]);
  assert.deepEqual(JSON.parse(store.get(P + "watch")), ["FPT", "SHS", "DGC"]);
  b.Watch.remove(["FPT"]);
  assert.deepEqual(JSON.parse(store.get(P + "watch")), ["SHS", "DGC"]);
  a.Watch.toggle("SHS");
  assert.deepEqual(JSON.parse(store.get(P + "watch")), ["DGC"]);
  a.opt.full = true; a.Watch.add(["VNM"]); a.Watch.add(["MWG"]);
  assert.deepEqual(plain(a.Watch.all()), ["DGC", "VNM", "MWG"]);
});
