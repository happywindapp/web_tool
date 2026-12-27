// Volume, ceiling / floor, trailing, position and ex-date alerts: rules, their inputs, stored data. Run: node --test src/vn-stock-price-board/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), saved = {};
const ctx = vm.createContext({ console, addEventListener() {}, Prefs: { get: (k, d) => k in saved ? JSON.parse(JSON.stringify(saved[k])) : d, set: (k, v) => { saved[k] = JSON.parse(JSON.stringify(v)); return true; } }, held: [] });
vm.runInContext(["../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js", "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js", "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
  ...["watchlist-symbol-parser", "quote-price-model", "trade-ledger-replay", "trade-input-parser", "event-calendar-rows", "alert-rules-and-target-math", "alert-volume-peak-and-ex-date-math", "watchlist-file-format"].map(f => `js/model/${f}.js`)].map(read).join("\n;\n")
  + `\n;const Portfolio = { symbols: () => held }, Universe = { ready: () => true, has: s => s !== "NOPE" }, AlertCtx = { refresh() {}, of: (a, s) => globalThis.live?.(a, s) ?? null };\n`
  + read("js/ui/alert-log-store.js") + "\n;\n" + read("js/ui/personal-alerts-and-notes-store.js") + "\n;globalThis.M = { AlertRule, AlertMath, Alerts, AlertLog, WatchFile, CalRows, QuoteModel, Ledger };", ctx);
const { AlertRule: A, AlertMath: K, Alerts, AlertLog, WatchFile, CalRows, QuoteModel, Ledger } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));
const hit = (type, value, q, x, sym = "FPT") => A.hit({ sym, type, value }, { last: 50, ref: 50, ceil: 53.5, floor: 46.5, totVol: 0, ...q }, x);
const bar = (d, close, high = close, volume = 1000) => ({ time: Date.parse(d + "T00:00:00Z") / 1000, open: close, high, low: close, close, volume });
const reset = list => { saved.alerts = list; saved.alertLog = []; ctx.live = null; };

test("ceiling / floor compare in cents and need a trade", () => {
  assert.equal(hit("ceilHit", 0, { last: 53.5 }), true);
  assert.equal(hit("ceilHit", 0, { last: 53.4 }), false);
  assert.equal(hit("ceilHit", 0, { last: 53.499999999 }), true);
  assert.equal(hit("floorHit", 0, { last: 46.5 }), true);
  assert.equal(hit("floorHit", 0, { last: 46.6 }), false);
  assert.equal(hit("floorHit", 0, { last: 0 }), false);
  assert.equal(hit("ceilHit", 0, { last: 50, ceil: 0 }), false);
});

test("volume: board lots of 10 against shares; at, above, below, unknown average", () => {
  const x = { avgVol: 1000000 };
  assert.equal(hit("volSpike", 2, { totVol: 200000 }, x), true);
  assert.equal(hit("volSpike", 2, { totVol: 199999 }, x), false);
  assert.equal(hit("volSpike", 2, { totVol: 300000 }, x), true);
  assert.equal(hit("volSpike", 2, { totVol: 300000 }, null), false);
  assert.equal(hit("volSpike", 2, { totVol: 0 }, { avgVol: 0 }), false);
  assert.equal(hit("volSpike", 2, { totVol: 300000, fut: { oi: 1 } }, x), false);
  assert.equal(hit("volSpike", 2, { totVol: 2000000, fut: { oi: 1 } }, x), true);
  const days = Array.from({ length: 25 }, (_, i) => bar(`2026-11-${String(i + 1).padStart(2, "0")}`, 10, 10, i < 5 ? 9e9 : 500));
  assert.equal(K.avgVolume(days), 500);
  assert.equal(K.avgVolume(days.slice(0, 19)), null);
});

test("trailing stop: high recomputed from bars, first day from its close, ex-date never fires", () => {
  const done = [bar("2026-12-21", 50, 60), bar("2026-12-22", 52, 55), bar("2026-12-23", 53, 54)];
  const q = { last: 53, high: 53.5, ref: 53, ex: "HOSE" };
  assert.equal(K.peak(done, "2026-12-21", "2026-12-24", q), 55);
  assert.equal(K.peak(done, "2026-12-22", "2026-12-24", q), 54);
  assert.equal(K.peak(done, "2026-12-22", "2026-12-24", { ...q, high: 58 }), 58);
  assert.equal(K.peak(done, "2026-12-24", "2026-12-24", { ...q, high: 58 }), 53);
  assert.equal(K.peak(done, "2026-12-24", "2026-12-24", { ...q, high: 58 }, 57), 57);
  assert.equal(K.peak([], "2026-12-22", "2026-12-24", q), null);
  // Set on a Saturday: Monday measures from Friday's close.
  assert.equal(K.peak([bar("2026-12-24", 54, 58), bar("2026-12-25", 55, 57)], "2026-12-26", "2026-12-28", { ...q, last: 50, high: 54, ref: 55 }), 55);
  assert.equal(hit("trail", 10, { last: 49.5 }, { peak: 55 }), true);
  assert.equal(hit("trail", 10, { last: 49.55 }, { peak: 55 }), false);
  assert.equal(hit("trail", 10, { last: 49 }, { peak: null }), false);
  // 100 % stock dividend: the reference halves while the bars still show the old prices.
  const exq = { last: 26.4, high: 26.6, ref: 26.5, ex: "HOSE" }, p = K.peak(done, "2026-12-21", "2026-12-24", exq);
  assert.ok(Math.abs(p - 27.5) < 1e-9);
  assert.equal(hit("trail", 10, exq, { peak: p }), false);
  assert.equal(hit("trail", 10, exq, { peak: 55 }), true);
  const adjusted = done.map(b => ({ ...b, close: b.close / 2, high: b.high / 2 }));
  assert.equal(K.peak(adjusted, "2026-12-21", "2026-12-24", exq), 27.5);
  assert.equal(K.peak(done, "2026-12-21", "2026-12-24", { ...exq, ex: "UPCOM", last: 52, high: 52, ref: 52 }), 55);
});

test("holding opened on: the last time the quantity left zero", () => {
  const e = (id, date, type, qty) => ({ id, sym: "FPT", date, type, qty, price: 10, fee: 0, tax: 0 });
  const es = [e("aaaa", "2026-01-05", "BUY", 100), e("bbbb", "2026-02-05", "SELL", 100), e("cccc", "2026-03-05", "BUY", 100), e("dddd", "2026-04-05", "BUY", 100)];
  assert.equal(K.openedOn(Ledger.replay(es).FPT.rows, es), "2026-03-05");
  const old = [e("aaaa", "", "OPEN", 100)];
  assert.equal(K.openedOn(Ledger.replay(old).FPT.rows, old), "");
  assert.equal(K.openedOn([], []), "");
});

test("position loss / gain: at, beyond, short of the level, no position", () => {
  assert.equal(hit("posLoss", 7, {}, { pnlPct: -7 }), true);
  assert.equal(hit("posLoss", 7, {}, { pnlPct: -6.99 }), false);
  assert.equal(hit("posLoss", 7, {}, { pnlPct: 8 }), false);
  assert.equal(hit("posGain", 20, {}, { pnlPct: 20 }), true);
  assert.equal(hit("posGain", 20, {}, { pnlPct: 19.9 }), false);
  for (const t of ["posLoss", "posGain"]) { assert.equal(hit(t, 5, {}, { pnlPct: null }), false); assert.equal(hit(t, 5, {}, null), false); }
});

test("ex-date: nearest real ex-date counted in sessions; works before the first trade", () => {
  const ev = (id, code, type, effectiveDate) => ({ id, code, type, effectiveDate });
  const rows = CalRows.build([ev("1.VN", "FPT", "DIVIDEND", "2026-12-30"), ev("2.VN", "FPT", "STOCKDIV", "2026-12-28"), ev("3.VN", "HPG", "ADPAYDATE", "2026-12-28"), ev("4.VN", "VNM", "DIVIDEND", "2026-12-25")]);
  const m = K.exDates(rows, "2026-12-25");
  assert.deepEqual(plain(m.get("FPT")), { date: "2026-12-28", days: 1 });
  assert.deepEqual(plain(m.get("VNM")), { date: "2026-12-25", days: 0 });
  assert.equal(m.has("HPG"), false);
  assert.equal(K.exDates(rows, "2026-12-26").has("VNM"), false);
  assert.equal(hit("exDate", 3, { last: 0 }, { exDays: 3 }), true);
  assert.equal(hit("exDate", 3, { last: 0 }, { exDays: 4 }), false);
  assert.equal(hit("exDate", 3, {}, null), false);
});

test("valid: ranges, whole numbers, no fixed price for every holding", () => {
  const v = (type, value, sym = "FPT") => A.valid({ sym, type, value });
  assert.ok(v("volSpike", 1.5) && v("trail", 7) && v("exDate", 3) && v("posLoss", 7, "*POS") && v("maDown", 20, "*POS"));
  for (const [t, x] of [["volSpike", 0], ["trail", 0], ["trail", 95], ["exDate", 1.5], ["exDate", 31], ["posLoss", -3], ["posGain", NaN]]) assert.equal(v(t, x), false, t + x);
  assert.equal(v("above", 10, "*POS"), false);
});

test("a whole simulated day: each alert × ticker fires exactly once, again the next day", () => {
  const list = [{ id: "one1", sym: "FPT", type: "below", value: 48, fired: "" }, { id: "wide", sym: "*POS", type: "posLoss", value: 5, fired: {} }];
  const run = (from, day, held = ["FPT", "HPG", "VNM"]) => {
    let l = from; const out = [];
    for (let i = 0; i < 300; i++) {
      const px = 50 - 4 * Math.sin(i / 20), quotes = new Map(["FPT", "HPG", "VNM"].map(s => [s, { sym: s, last: s === "VNM" ? 50 : px, ref: 50 }]));
      const r = A.check(l, quotes, day, (a, s, q) => ({ pnlPct: (q.last / 50 - 1) * 100 }), held);
      out.push(...r.hits.map(h => h.id + h.sym)); l = r.list;
    }
    return { l, out: out.sort().join() };
  };
  const d1 = run(list, "20261221");
  assert.equal(d1.out, "one1FPT,wideFPT,wideHPG");
  assert.deepEqual(plain(d1.l[1].fired), { FPT: "20261221", HPG: "20261221" });
  assert.deepEqual(plain(list[1].fired), {});
  const d2 = run(d1.l, "20261222", ["HPG"]);
  assert.equal(d2.out, "one1FPT,wideHPG");
  assert.deepEqual(plain(d2.l[1].fired), { HPG: "20261222" });
  assert.equal(run(list, "20261221", []).out, "one1FPT");
});

test("store: old data loads, *POS never reaches the quotes URL, each hit is logged once", () => {
  reset([{ id: "old1", sym: "FPT", type: "above", value: 10, fired: "20260101" }, { id: "bad!", sym: "*POS", type: "above", value: 1 }, { sym: "*X", type: "ceilHit", value: 0 }, null]);
  ctx.held = [];
  assert.equal(Alerts.add("*POS", "ceilHit", 0), true);
  assert.equal(Alerts.add("NOPE", "ceilHit", 0), false);
  assert.equal(Alerts.add("FPT", "trail", 7), true);
  assert.equal(Alerts.add("FPT", "trail", 8, "2026-01-05"), true);
  assert.equal(Alerts.add("FPT", "trail", 9, "2999-01-05"), true);
  assert.equal(Alerts.all().map(a => [a.sym, a.type, a.since || "-"].join(":")).join(), `FPT:above:-,*POS:ceilHit:-,FPT:trail:${QuoteModel.vnIso()},FPT:trail:2026-01-05,FPT:trail:${QuoteModel.vnIso()}`);
  assert.equal(Alerts.all()[0].fired, "20260101");
  assert.equal(Alerts.symbols().join(), "FPT");
  ctx.held = ["HPG", "VNM"];
  assert.equal(Alerts.symbols().join(), "FPT,HPG,VNM");
  const q = (last, ceil) => ({ last, ref: 20, ceil, floor: 18, pct: 7 }), quotes = new Map([["FPT", q(9, 22)], ["HPG", q(21.4, 21.4)], ["VNM", q(20, 21.4)]]);
  assert.equal(Alerts.check(quotes).map(h => h.sym).join(), "HPG");
  assert.equal(Alerts.check(quotes).length, 0);
  assert.equal(AlertLog.all().map(r => [r.sym, r.type, r.price].join(":")).join(), "HPG:ceilHit:21.4");
  assert.equal(Alerts.all()[1].fired.HPG, QuoteModel.vnDate());
});

test("storage full: an alert that fired stays fired", () => {
  reset([{ id: "old1", sym: "FPT", type: "above", value: 10, fired: "" }]);
  const set = ctx.Prefs.set, quotes = new Map([["FPT", { last: 11, ref: 10, pct: 1 }]]);
  ctx.Prefs.set = () => false;
  assert.equal(Alerts.check(quotes).length, 1);
  assert.equal(Alerts.check(quotes).length, 0);
  ctx.Prefs.set = set;
  assert.equal(Alerts.add("FPT", "ceilHit", 0), true);
  assert.equal(saved.alerts.length, 2);
});

test("log: newest first, capped at 100, junk rows dropped, clearable", () => {
  reset([]);
  const quotes = new Map([["FPT", { last: 0, ref: 50, pct: 0 }]]);
  for (let i = 0; i < 120; i++) AlertLog.add([{ sym: "FPT", type: "exDate", value: i, exDate: "2026-12-30", exDays: 2 }], quotes);
  assert.equal(AlertLog.all().length, 100);
  assert.deepEqual([AlertLog.all()[0].value, AlertLog.all()[0].price, AlertLog.all()[0].exDate], [119, 50, "2026-12-30"]);
  saved.alertLog = [null, { sym: "<b>", type: "above" }, { at: 1, sym: "FPT", type: "above", value: 1, price: 1, pct: 0, x: 1 }];
  assert.equal(JSON.stringify(AlertLog.all()), JSON.stringify([{ at: 1, sym: "FPT", type: "above", value: 1, price: 1, pct: 0 }]));
  AlertLog.clear();
  assert.equal(AlertLog.all().length, 0);
});

test("export keeps the start date and the every-holding alerts, never what already fired", () => {
  const out = JSON.parse(WatchFile.build({ watch: ["FPT"], alerts: [{ id: "a", sym: "*POS", type: "posLoss", value: 7, fired: { HPG: "20261221" } }, { id: "b", sym: "FPT", type: "trail", value: 5, since: "2026-12-01", fired: "" }, { id: "c", sym: "HPG", type: "above", value: 5 }] }));
  assert.deepEqual(out.alerts, [{ sym: "*POS", type: "posLoss", value: 7 }, { sym: "FPT", type: "trail", value: 5, since: "2026-12-01" }]);
});

test("ex-date factor: HOSE only, reference below the last close, and that close is the previous session's", () => {
  const f = (q, day = "2026-12-24", today = "2026-12-25") => K.exFactor([bar(day, 100)], { ex: "HOSE", ref: 50, ...q }, today);
  assert.equal(f({}), 0.5);
  assert.equal(f({ ex: "HNX" }), 1);
  assert.equal(f({ ref: 100 }), 1);
  assert.equal(f({ ref: 0 }), 1);
  assert.equal(f({}, "2026-12-22"), 1);
  assert.equal(f({}, "2026-12-25", "2026-12-28"), 0.5);
  assert.equal(K.exFactor([], { ex: "HOSE", ref: 50 }, "2026-12-25"), 1);
});
