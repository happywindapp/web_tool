// Unit tests for tab title formatting, Date.now()-based 1/s throttle, staleness detection, and Live.keepAwake / onRawTick.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

function loadTitleFmt() {
  const ctx = vm.createContext({ Date, Math, Number, String, Object, Array });
  vm.runInContext(read("js/model/tab-title-and-throttle.js") + "\n;globalThis.TitleFmt = TitleFmt;", ctx);
  return ctx.TitleFmt;
}

test("formatTitle: BTC >= 1000, small coins, positive / negative / flat / missing pct, fallback", () => {
  const TitleFmt = loadTitleFmt();
  const base = "Bảng giá Crypto & On-chain";
  assert.equal(TitleFmt.formatTitle({ sym: "BTC", last: 48432.4, pct: 3.04, baseTitle: base }), "48,432 ▲3.0% BTC");
  assert.equal(TitleFmt.formatTitle({ sym: "ETH", last: 1540.25, pct: -1.26, baseTitle: base }), "1,540 ▼1.3% ETH");
  assert.equal(TitleFmt.formatTitle({ sym: "SOL", last: 123.45, pct: 0, baseTitle: base }), "123.45 •0.0% SOL");
  assert.equal(TitleFmt.formatTitle({ sym: "DOGE", last: 0.123456, pct: 5.5, baseTitle: base }), "0.1235 ▲5.5% DOGE");
  assert.equal(TitleFmt.formatTitle({ sym: "BTC", last: 48432, pct: null, baseTitle: base }), "48,432 BTC");
  assert.equal(TitleFmt.formatTitle({ sym: "BTC", last: 48432, pct: 2.1, priceText: "1.2B₫", baseTitle: base }), "1.2B₫ ▲2.1% BTC");
  assert.equal(TitleFmt.formatTitle({ sym: "BTC", last: null, pct: 2, baseTitle: base }), base);
  assert.equal(TitleFmt.formatTitle({ sym: "", last: 48432, pct: 2, baseTitle: base }), base);
  assert.equal(TitleFmt.formatTitle(null, base), base);
});

test("createThrottle: enforces 1 update/sec using clock only (no setTimeout)", () => {
  const TitleFmt = loadTitleFmt();
  let now = 10000;
  const th = TitleFmt.createThrottle(1000, () => now);
  assert.equal(th.shouldRun(), true);
  now = 10500;
  assert.equal(th.shouldRun(), false);
  now = 10999;
  assert.equal(th.shouldRun(), false);
  now = 11000;
  assert.equal(th.shouldRun(), true);
  now = 11200;
  assert.equal(th.shouldRun(true), true);
  now = 11500;
  assert.equal(th.shouldRun(), false);
  th.reset();
  assert.equal(th.shouldRun(), true);
});

test("isStale: flags prices older than 90s only", () => {
  const TitleFmt = loadTitleFmt();
  assert.equal(TitleFmt.isStale(0, 100000, 90000), false);
  assert.equal(TitleFmt.isStale(10000, 100000, 90000), false); // exactly 90s
  assert.equal(TitleFmt.isStale(10000, 100001, 90000), true);
  assert.equal(TitleFmt.isStale(10000, 200000, 90000), true);
});

test("Live: keepAwake prevents hidden sleep and onRawTick fires synchronously inside ws.onmessage", () => {
  const visListeners = [];
  const doc = { hidden: false, addEventListener: (ev, fn) => { if (ev === "visibilitychange") visListeners.push(fn); } };
  const sockets = [];
  const timers = [];
  let nextTid = 1;
  class FakeWS {
    constructor(url) { this.url = url; this.sent = []; sockets.push(this); }
    send(s) { this.sent.push(JSON.parse(s)); }
    close() { this.closed = true; }
  }
  const ctx = vm.createContext({
    document: doc,
    WebSocket: FakeWS,
    console: { warn: () => {} },
    Date, Map, Set, Array, Object, JSON, Number, String,
    setTimeout: (fn, ms) => { const id = nextTid++; timers.push({ id, fn, ms, cleared: false }); return id; },
    clearTimeout: id => { const t = timers.find(x => x.id === id); if (t) t.cleared = true; },
    Spot: {
      tick: d => ({ pair: d.s, last: Number(d.c), open: Number(d.o), high: Number(d.h), low: Number(d.l), qvol: Number(d.q) }),
      tickers: async () => [],
    },
  });
  vm.runInContext(read("js/data/binance-live-stream.js") + "\n;globalThis.Live = Live;", ctx);
  const { Live } = ctx;

  let rawCalls = 0, delayedCalls = 0;
  const unsub = Live.onRawTick(() => { rawCalls++; });
  Live.onTicks(() => { delayedCalls++; });
  Live.want(false, ["BTCUSDT"]);
  const ws = sockets[0];
  ws.onopen();

  // ws.onmessage fires onRawTick IMMEDIATELY before any setTimeout runs
  ws.onmessage({ data: JSON.stringify({ stream: "btcusdt@miniTicker", data: { s: "BTCUSDT", c: "50000", o: "49000", h: "50500", l: "48500", q: "1000" } }) });
  assert.equal(rawCalls, 1);
  assert.equal(delayedCalls, 0);
  assert.equal(Live.tick("BTCUSDT").last, 50000);

  // keepAwake(true): hiding document does NOT schedule sleep timer
  Live.keepAwake(true);
  assert.equal(Live.isAwake(), true);
  doc.hidden = true;
  visListeners.forEach(fn => fn());
  const pendingSleep = timers.filter(t => t.ms === 30000 && !t.cleared);
  assert.equal(pendingSleep.length, 0);
  assert.equal(ws.closed, undefined);

  // Unsubscribe stops raw callbacks
  unsub();
  ws.onmessage({ data: JSON.stringify({ stream: "btcusdt@miniTicker", data: { s: "BTCUSDT", c: "50100", o: "49000", h: "50500", l: "48500", q: "1000" } }) });
  assert.equal(rawCalls, 1);

  // keepAwake(false) while still hidden schedules 30s sleep timer and puts WS to sleep when fired
  Live.keepAwake(false);
  const sleepTimer = timers.find(t => t.ms === 30000 && !t.cleared);
  assert.ok(sleepTimer, "expected 30s hidden sleep timer after keepAwake(false)");
  sleepTimer.fn();
  assert.equal(ws.closed, true);
  assert.equal(Live.status().mode, "poll");
});
