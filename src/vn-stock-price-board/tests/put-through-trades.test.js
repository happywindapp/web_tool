// Put-through trades: markets, units, totals, filters, and when the shared list is loaded again.
// Run: node --test src/vn-stock-price-board/tests/put-through-trades.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8"), own = f => src("vn-stock-price-board/js/" + f), cal = f => src("vietnamese-lunar-calendar/js/calendar/" + f);
const plain = v => JSON.parse(JSON.stringify(v));
let seq = 0;
const raw = (marketId, sym, price, volume, x = {}) => ({ marketId, sym, price, volume, value: price * volume, time: "10:00:00", transId: "t" + ++seq, ...x });

function load(at = "2026-12-24T03:00:00Z") {
  const env = { now: Date.parse(at), calls: 0, reply: async () => [] };
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [env.now])); } static now() { return env.now; } }
  const ctx = vm.createContext({ Date: Clock, console: { warn() {} }, Feed: { putThrough: () => { env.calls++; return env.reply(); } } });
  vm.runInContext([cal("lunar-solar-conversion-ho-ngoc-duc.js"), cal("vietnam-solar-lunar-holidays.js"), cal("trading-days-vn.js"), own("model/watchlist-symbol-parser.js"), own("model/quote-price-model.js"),
    own("model/put-through-trades.js"), own("data/put-through-loader.js")].join("\n;\n") + "\n;globalThis.M = { PutThrough, PtStore };", ctx);
  return Object.assign(env, ctx.M);
}
const { PutThrough } = load();

test("bonds, futures and broken rows are left out; the same trade counts once", () => {
  const rows = [raw("STO", "FPT", 70, 1000), raw("HCX", "BAB124026", 101, 12), raw("DVX", "41I1GB000", 1600, 5), raw("STX", "SHS", 20, 100), raw("UPX", "BSR", 20, 100), raw("STO", "<b>", 20, 100), raw("STO", "VNM", 0, 100), raw("STO", "VNM", 60, "x"), raw("toString", "VNM", 60, 1), null, {}];
  assert.deepEqual(plain(PutThrough.trades([...rows, rows[0]]).map(t => [t.sym, t.ex])), [["FPT", "HOSE"], ["SHS", "HNX"], ["BSR", "UPCOM"]]);
});

test("units: MWG 251,712 shares worth 18,173,493.6 thousand VND = 18.17 bn, same as VNDirect's row", () => {
  const [x] = PutThrough.sum(PutThrough.trades([raw("STO", "MWG", 72.2, 200000, { value: 14440000 }), raw("STO", "MWG", 72.1951, 51712, { value: 3733493.6 })]));
  const d = PutThrough.day({ code: "MWG", date: "2026-12-24", floor: "HOSE", ptVolume: 251712, ptValue: 18173493600, nmValue: 319497560000, basicPrice: 65 });
  assert.deepEqual([x.vol, Math.round(x.val), x.n], [251712, 18173493600, 2]);
  assert.deepEqual([d.vol, d.val, d.avg.toFixed(4)], [x.vol, Math.round(x.val), x.avg.toFixed(4)]);
  assert.equal(d.avg.toFixed(1), "72.2");
});

test("a value missing from the feed is price × shares", () => assert.equal(PutThrough.trades([raw("STO", "FPT", 70, 1000, { value: null })])[0].val, 70e6));

test("days without put-through trades and unknown exchanges", () => {
  const d = PutThrough.day({ code: "FPT", date: "2026-12-24", floor: "HOSE", ptVolume: 0, ptValue: 0, nmValue: 1e9, basicPrice: 70 });
  assert.deepEqual([d.val, d.avg], [0, 0]);
  assert.equal(PutThrough.day({ code: "<b>" }), null);
  assert.equal(PutThrough.rank([d, PutThrough.day({ code: "ABC", floor: "OTC", ptVolume: 1, ptValue: 1e9 })]).list.length, 0);
});

test("rank: exchange, minimum value, order, totals of what is listed", () => {
  const rows = PutThrough.sum(PutThrough.trades([raw("STO", "FPT", 100, 1e5), raw("STO", "VNM", 50, 1e4), raw("UPX", "BSR", 20, 1e6), raw("UPX", "BSR", 20, 1e6)]));
  const list = r => plain([r.list.map(x => x.sym), r.tot, r.n]);
  assert.deepEqual(list(PutThrough.rank(rows)), [["BSR", "FPT", "VNM"], 50.5e9, 4]);
  assert.deepEqual(list(PutThrough.rank(rows, "HOSE")), [["FPT", "VNM"], 10.5e9, 2]);
  assert.deepEqual(list(PutThrough.rank(rows, "", 10e9)), [["BSR", "FPT"], 50e9, 3]);
  assert.deepEqual(list(PutThrough.rank([])), [[], 0, 0]);
});

test("store: at most once a minute in session, once more after the close, then never", async () => {
  const m = load("2026-12-25T07:58:00Z"); // 14:58 in Vietnam
  await Promise.all([m.PtStore.load(), m.PtStore.load()]); assert.equal(m.calls, 1);
  assert.deepEqual(plain(m.PtStore.all()), [], "an empty morning list is not a failure"); assert.equal(m.PtStore.failed(), false);
  m.now += 59e3; await m.PtStore.load(); assert.equal(m.calls, 1);
  m.now += 2e3; await m.PtStore.load(); assert.equal(m.calls, 2);
  m.now += 10 * 60e3; await m.PtStore.load(); assert.equal(m.calls, 3, "final list after 15:00");
  m.now += 3600e3; await m.PtStore.load(); assert.equal(m.calls, 3);
});

test("store: a failure keeps the old list and is retried after a minute, also when closed", async () => {
  const m = load("2026-12-25T07:00:00Z");
  m.reply = async () => [raw("STO", "FPT", 70, 1000)]; await m.PtStore.load();
  m.now += 61e3; m.reply = async () => { throw new Error("HTTP 503"); }; await m.PtStore.load();
  assert.deepEqual([m.PtStore.failed(), m.PtStore.all().length], [true, 1]);
  await m.PtStore.load(); assert.equal(m.calls, 2);
  m.now += 3 * 3600e3; m.reply = async () => []; await m.PtStore.load(); assert.deepEqual([m.calls, m.PtStore.failed()], [3, false]);
});

test("store: a list from an earlier session is hidden and loaded again, even after the close", async () => {
  const m = load("2026-12-24T13:00:00Z"); // Thursday 20:00
  m.reply = async () => [raw("STO", "FPT", 70, 1000)]; await m.PtStore.load();
  m.now = Date.parse("2026-12-25T01:00:00Z"); await m.PtStore.load(); assert.deepEqual([m.calls, m.PtStore.all().length], [1, 1], "before 9:00 it is still the last session");
  m.now = Date.parse("2026-12-25T10:00:00Z"); assert.equal(m.PtStore.all(), null);
  await m.PtStore.load(); assert.deepEqual([m.calls, m.PtStore.all().length], [2, 1]);
});

test("session date: today once trading has started, otherwise the previous trading day", () => {
  for (const [at, d] of [["2026-12-25T01:00:00Z", "2026-12-24"], ["2026-12-25T03:00:00Z", "2026-12-25"], ["2026-12-25T12:00:00Z", "2026-12-25"], ["2026-12-27T03:00:00Z", "2026-12-25"], ["2026-12-28T01:00:00Z", "2026-12-25"]])
    assert.equal(load(at).PtStore.session(), d, at);
});

test("bonds are kept apart from the share list, counted per bond", async () => {
  const env = load(); env.reply = async () => [raw("STO", "FPT", 70, 1000), raw("HCX", "BAB124026", 101.454, 12), raw("HCX", "BAB124026", 101, 8)];
  await env.PtStore.load();
  assert.deepEqual(plain(env.PtStore.all()).map(x => x.sym), ["FPT"]);
  const [x] = PutThrough.sum(env.PtStore.bonds());
  assert.deepEqual([x.sym, x.ex, x.n, x.vol, Math.round(x.val)], ["BAB124026", "HNX", 2, 20, 2025448]);
});
