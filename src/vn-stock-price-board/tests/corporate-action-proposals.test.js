// Corporate events → ledger proposals: entitlement, amounts, order, duplicates, undated balances, later corrections.
// Run: node --test src/vn-stock-price-board/tests/corporate-action-proposals.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8"), own = f => src("vn-stock-price-board/js/model/" + f), cal = f => src("vietnamese-lunar-calendar/js/calendar/" + f);
const ctx = vm.createContext({ T: s => s, Num: { fmt: String, pct: String } });
vm.runInContext([cal("lunar-solar-conversion-ho-ngoc-duc.js"), cal("vietnam-solar-lunar-holidays.js"), cal("trading-days-vn.js"), own("watchlist-symbol-parser.js"), own("trade-ledger-replay.js"), own("portfolio-positions-math.js"),
  own("trade-ledger-merge.js"), own("trade-input-parser.js"), own("portfolio-performance-math.js"), own("corporate-action-proposals.js"),
  src("vn-securities-calculator/js/equity/parse-equity-trades.js"), src("vn-securities-calculator/js/equity/equity-wac-and-pnl.js"), src("vn-securities-calculator/js/equity/equity-fees-and-wac.js")].join("\n;\n")
  + "\n;globalThis.M = { Ledger, LedgerMerge, TradeInput, PerfMath, CorpAction, EquityFeesWac };", ctx);
const { Ledger, LedgerMerge, TradeInput, PerfMath, CorpAction, EquityFeesWac } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v)), today = "2026-12-27";
let n = 0;
const E = (date, type, sym, qty, price, x = {}) => ({ id: "e" + String(++n).padStart(4, "0"), sym, date, type, qty, price, fee: 0, tax: 0, ...x });
const raw = (id, code, type, effectiveDate, x = {}) => ({ id: id + ".VN", code, type, effectiveDate, note: "", ...x });
const ev = (...a) => CorpAction.event(raw(...a));
const run = (entries, events, x = {}) => CorpAction.pending(entries, events, { today, ...x });
const FPT = () => [E("2026-01-05", "BUY", "FPT", 1000, 70)], BONUS = ev("125771", "FPT", "KINDDIV", "2026-09-21", { ratio: 10, note: "Tỷ lệ 100:10" });

test("event: only cash, stock and rights rows with a valid id, ticker and date; precise ratio read from the note", () => {
  for (const r of [null, {}, raw("1", "FPT", "MEETING", "2026-01-05"), raw("1", "FPT", "ADPAYDATE", "2026-01-05", { dividend: 1000 }), raw("1", "FPT", "toString", "2026-01-05"), raw("<b>", "FPT", "DIVIDEND", "2026-01-05"), raw("1", "<b>", "DIVIDEND", "2026-01-05"), raw("1", "FPT", "DIVIDEND", "2026-02-31"), raw("1", "FPT", "DIVIDEND")]) assert.equal(CorpAction.event(r), null);
  assert.equal(ev("1", "EMS", "STOCKDIV", "2022-06-01", { ratio: 6.06, note: "Trả cổ tức năm 2022, Tỷ lệ 100:6.063" }).value, 6.063);
  assert.equal(ev("1", "EMS", "STOCKDIV", "2022-06-01", { ratio: 10, note: "Tỷ lệ 100:50" }).value, 10);
  assert.equal(ev("1", "EMS", "STOCKDIV", "2022-06-01", { ratio: 7.5, note: "tỷ lệ 100:7,5" }).value, 7.5);
  assert.equal(ev("1", "EMS", "DIVIDEND", "2022-06-01", { dividend: "1000" }).value, 0);
});

test("bonus 100:10 on 1,000 shares at 70 → 1,100 shares at 63.636, total cost unchanged, same as the calculator's WAC", () => {
  const es = FPT(), p = run(es, [BONUS]);
  assert.deepEqual([p.items.length, p.items[0].held, p.items[0].qty, p.items[0].bulk], [1, 1000, 100, true]);
  const out = CorpAction.apply(es, [BONUS], today), s = Ledger.replay(out).FPT;
  assert.deepEqual([s.qty, s.cost, Math.round(s.avgCost * 1000)], [1100, 70e6, 63636]);
  const w = EquityFeesWac.wacAndPnl({ trades: [{ side: "BUY", qty: 1000, price: 70000 }, { side: "DIV_STOCK", qty: 100, price: 0 }], brokerFeeRate: 0, sellTaxRate: 0.001 }).value;
  assert.deepEqual([w.holdQty, w.totalCost], [s.qty, s.cost]);
  assert.equal(es.length, 1, "input ledger untouched");
  assert.equal(run(out, [BONUS]).items.length, 0);
  assert.deepEqual(plain(Ledger.clean(plain(out)).entries), plain(out), "survives storage");
});

test("share rounding: whole shares down, fraction shown, no float slip", () => {
  const f = (q, ratio) => { const x = run([E("2026-01-05", "BUY", "VIX", q, 20)], [ev("9", "VIX", "STOCKDIV", "2026-03-02", { ratio })]).items[0]; return x && [x.qty, x.frac]; };
  assert.deepEqual(f(155, 20), [31, 0]);
  assert.deepEqual(f(155, 7.5), [11, 0.625]);
  assert.deepEqual(f(1000, 66.67), [666, 0.7]);
  assert.deepEqual(f(10000, 1.15), [115, 0]);
  assert.equal(f(5, 10), undefined);
});

test("entitlement counts the holding at the end of the day before the ex-date", () => {
  const held = es => run(es, [BONUS]).items[0]?.held;
  assert.equal(held([E("2026-09-21", "BUY", "FPT", 1000, 70)]), undefined, "bought on the ex-date");
  assert.equal(held([...FPT(), E("2026-09-18", "SELL", "FPT", 1000, 80)]), undefined, "sold out before");
  assert.equal(held([...FPT(), E("2026-09-21", "SELL", "FPT", 1000, 80)]), 1000, "sold on the ex-date still counts");
  assert.equal(held([...FPT(), E("2026-09-18", "BUY", "FPT", 500, 70)]), 1500);
  assert.equal(run(FPT(), [ev("8", "FPT", "KINDDIV", "2026-12-30", { ratio: 10 })]).items.length, 0, "not effective yet");
});

test("cash and stock on the same ex-date both use the same holding; cash is income after 5% tax", () => {
  const cash = ev("7", "FPT", "DIVIDEND", "2026-09-21", { dividend: 1000, actualDate: "2026-10-05" }), es = CorpAction.apply(FPT(), [BONUS, cash], today), s = Ledger.replay(es).FPT;
  assert.deepEqual([s.qty, s.cost, s.dividends, s.taxes], [1100, 70e6, 950000, 50000]);
  assert.deepEqual(plain(run(es, [BONUS, cash])), { items: [], ask: [], changed: [] });
});

test("a later event waits for an earlier stock dividend; applying all counts the new shares", () => {
  const cash = ev("7", "FPT", "DIVIDEND", "2026-11-27", { dividend: 1000 }), p = run(FPT(), [cash, BONUS]);
  assert.deepEqual(plain(p.items.map(x => [x.ev.id, x.blocked, x.bulk])), [["125771.VN", false, true], ["7.VN", true, true]]);
  assert.equal(Ledger.replay(CorpAction.apply(FPT(), [cash, BONUS], today)).FPT.dividends, 1100 * 950);
  const twin = run([...FPT(), E("2026-10-20", "DIV_STOCK", "FPT", 100, 0)], [cash, BONUS]);
  assert.deepEqual([!!twin.items[0].twin, twin.items[0].bulk, twin.items[1].bulk], [true, false, false]);
});

test("rights issue: nothing by default, own quantity and price, never in the bulk button", () => {
  const r = ev("6", "FPT", "ISSUE", "2026-09-21", { ratio: 50, price: 10000, registerEndDate: "2026-11-01" }), es = FPT(), it = run(es, [r]).items[0];
  assert.deepEqual([it.qty, it.bulk, it.ev.price, it.ev.due], [500, false, 10000, "2026-11-01"]);
  assert.equal(CorpAction.apply(es, [r], today), es);
  const s = Ledger.replay(CorpAction.apply(es, [r], today, { [r.id]: { qty: 300, price: 10 } })).FPT;
  assert.deepEqual([s.qty, s.cost], [1300, 73e6]);
});

test("the same event never lands twice: applied again, two tabs, two machines, listed twice by the API", () => {
  const a = CorpAction.apply(FPT(), [BONUS], today);
  assert.equal(CorpAction.apply(a, [BONUS], today), a);
  const base = FPT(), one = CorpAction.apply(base, [BONUS], today), two = CorpAction.apply(base, [BONUS], today);
  assert.deepEqual(plain(LedgerMerge.plan(one, two)), { add: [], conflicts: {} });
  const d = id => ev(id, "VCG", "DIVIDEND", "2025-05-27", { dividend: 800, divYear: 2024 }), p = run([E("2025-01-06", "BUY", "VCG", 100, 20)], [d("119978"), d("119873")]);
  assert.deepEqual(plain(p.items.map(x => [x.dup, x.bulk])), [[false, true], [true, false]]);
  const other = ev("3", "VCG", "DIVIDEND", "2025-05-27", { dividend: 800, divYear: 2023 });
  assert.equal(run([E("2025-01-06", "BUY", "VCG", 100, 20)], [d("1"), other]).items.some(x => x.dup), false);
});

test("a dividend typed by hand is recognised and can be linked", () => {
  const cash = ev("7", "FPT", "DIVIDEND", "2026-09-21", { dividend: 1000, actualDate: "2026-10-05" }), es = [...FPT(), E("2026-10-06", "DIV_CASH", "FPT", 1000, 1)], it = run(es, [cash]).items[0];
  assert.equal(it.twin.id, es[1].id);
  const linked = CorpAction.accept(es, cash, it.twin.id);
  assert.equal(linked.length, 2);
  assert.deepEqual(plain(run(linked, [cash])), { items: [], ask: [], changed: [] });
});

test("undated opening balance: asks first, then honours the date or the day given", () => {
  const open = x => [{ ...LedgerMerge.opening("FPT", 1000, 70), ...x }];
  assert.deepEqual(plain(run(open(), [BONUS])), { items: [], ask: ["FPT"], changed: [] });
  assert.deepEqual(plain(run(open({ since: "2026-10-01" }), [BONUS])), { items: [], ask: [], changed: [] });
  assert.equal(run(open({ since: "2026-09-21" }), [BONUS]).items.length, 1);
  assert.equal(run(open({ date: "2026-01-05" }), [BONUS]).items.length, 1);
  assert.equal(run(open({ date: "2026-09-21" }), [BONUS]).items.length, 0);
  assert.equal(Ledger.clean(open({ since: "2026-10-01" })).entries[0].since, "2026-10-01");
  for (const x of [{ since: "x" }, { since: "2026-10-01", date: "2026-01-05" }]) assert.equal(Ledger.clean(open(x)).entries[0].since, undefined);
});

test("changes after applying are reported, not applied: API correction, older trade added later", () => {
  const es = CorpAction.apply(FPT(), [BONUS], today), fixed = { ...BONUS, value: 15 }, more = [...es, E("2026-02-02", "BUY", "FPT", 500, 60)];
  const c = run(es, [fixed]).changed[0];
  assert.deepEqual([c.api, c.was, c.held], [true, 1000, 1000]);
  assert.equal(CorpAction.redo(es, fixed, today).find(e => e.eventId).qty, 150);
  const d = run(more, [BONUS]).changed[0];
  assert.deepEqual([d.api, d.was, d.held], [false, 1000, 1500]);
  assert.equal(CorpAction.redo(more, BONUS, today).find(e => e.eventId).qty, 150);
  assert.equal(run(CorpAction.accept(more, BONUS, c.entry.id), [BONUS]).changed.length, 0);
  assert.equal(CorpAction.redo(es.slice(1), BONUS, today).length, 0, "no longer entitled → row removed");
  const own = es.map(e => e.eventId ? { ...e, qty: 99 } : e);
  assert.equal(run(own, [BONUS]).changed.length, 0, "a quantity the user typed is respected");
});

test("missing ratio, skipped events, other tickers", () => {
  const none = ev("5", "FPT", "DIVIDEND", "2026-09-21", {});
  assert.deepEqual([run(FPT(), [none]).items[0].manual, run(FPT(), [none]).items[0].bulk], [true, false]);
  assert.equal(CorpAction.apply(FPT(), [none], today).length, 1);
  assert.equal(run(FPT(), [BONUS], { skip: new Set([BONUS.id]) }).items.length, 0);
  assert.equal(run(FPT(), [ev("4", "VNM", "DIVIDEND", "2026-09-21", { dividend: 1000 })]).items.length, 0);
});

test("bonus shares wait until marked as received; old events count as received", () => {
  const es = CorpAction.apply(FPT(), [BONUS], today), a = PerfMath.shares(es, "FPT", today);
  assert.deepEqual([a.qty, a.sellable, a.wait], [1100, 1000, 100]);
  const got = es.map(({ wait, ...e }) => e);
  assert.equal(PerfMath.shares(got, "FPT", today).sellable, 1100);
  assert.equal(CorpAction.redo(got, { ...BONUS, value: 15 }, today).find(e => e.eventId).wait, undefined);
  assert.equal(CorpAction.apply(FPT(), [ev("2", "FPT", "KINDDIV", "2026-02-02", { ratio: 10 })], today)[1].wait, undefined);
});

test("editing an applied row in the trade form keeps its link to the event", () => {
  const x = CorpAction.apply(FPT(), [BONUS], today)[1], r = TradeInput.build({ ...x, qty: 99, fee: "", tax: "" }, { today });
  assert.deepEqual([r.entry.eventId, r.entry.eventSig, r.entry.wait, r.entry.qty], [x.eventId, x.eventSig, true, 99]);
});

test("selling dividend shares: 5% of par on top of the 0.1%, those shares first, typed tax untouched", () => {
  const late = CorpAction.apply(FPT(), [BONUS], today), es = late.map(({ wait, ...e }) => e), sell = (qty, price, x = {}, day = "2026-12-01") => TradeInput.build({ sym: "FPT", date: day, type: "SELL", qty, price, ...x }, { today, bonus: Ledger.bonusLeft(es, "FPT", day) }).entry.tax;
  assert.equal(sell(500, 80), 40000 + 100 * 500);
  assert.equal(sell(40, 80), 3200 + 40 * 500);
  assert.equal(sell(100, 8), 800 + 100 * 400, "price below par");
  assert.equal(sell(500, 80, { tax: "0,1%" }), 40000);
  assert.equal(sell(500, 80, {}, "2026-09-18"), 40000, "before the ex-date");
  assert.equal(Ledger.bonusLeft([...es, E("2026-10-01", "SELL", "FPT", 70, 80)], "FPT", "2026-12-01"), 30);
  assert.equal(Ledger.bonusLeft(late, "FPT", "2026-12-01"), 0, "not received yet");
  const two = [...es, E("2026-12-01", "SELL", "FPT", 60, 80), E("2026-12-01", "SELL", "FPT", 60, 80)];
  assert.deepEqual([two[2], two[3]].map(e => Ledger.bonusLeft(two, "FPT", "2026-12-01", e.id)), [100, 40]);
});

test("subscribed shares count for later events only after the payment deadline", () => {
  const r = ev("6", "FPT", "ISSUE", "2026-09-21", { ratio: 50, price: 10000, registerEndDate: "2026-11-01" }), es = CorpAction.apply(FPT(), [r], today, { [r.id]: { qty: 500, price: 10 } });
  const held = d => run(es, [r, ev("7", "FPT", "DIVIDEND", d, { dividend: 1000 })]).items[0].held;
  assert.deepEqual([held("2026-10-01"), held("2026-11-27")], [1000, 1500]);
  assert.equal(run(es, [r]).changed.length, 0);
});

test("import: an event linked by hand here and applied there is one row", () => {
  const buy = FPT(), typed = [...buy, E("2026-10-20", "DIV_STOCK", "FPT", 100, 0)], a = CorpAction.accept(typed, BONUS, typed[1].id), b = CorpAction.apply(buy, [BONUS], today);
  for (const [x, y] of [[a, b], [b, a]]) assert.deepEqual(plain(LedgerMerge.plan(x, y)), { add: [], conflicts: {} });
});
