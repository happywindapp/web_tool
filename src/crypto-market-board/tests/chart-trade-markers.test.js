const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "../js/model/chart-trade-markers.js"), "utf8");
const ctx = vm.createContext({});
vm.runInContext(`${src}\n;globalThis.TM = TradeMarkers;`, ctx);
const TM = ctx.TM;

const DAY = 86400;
const TZ_VN = 7 * 3600;
const TZ_NY = -5 * 3600;
const mkBars = (startsUtcSec, tz) => startsUtcSec.map(t => ({ time: t + tz, open: 100, high: 105, low: 95, close: 102, volume: 10 }));
const utc = (y, m, d, hh = 0, mm = 0) => Date.UTC(y, m - 1, d, hh, mm);

test("1h bars: maps trades accurately across two timezones (UTC+7 and UTC-5)", () => {
  const starts = [0, 1, 2, 3, 4].map(h => utc(2026, 12, 20, h) / 1000);
  const txs = [
    { sym: "SOL", side: "buy", qty: 2, price: 150, fee: 0.3, time: utc(2026, 12, 20, 1, 59) },
    { sym: "SOL", side: "sell", qty: 1, price: 160, fee: 0.1, time: utc(2026, 12, 20, 3, 0) },
    { sym: "BTC", side: "buy", qty: 1, price: 90000, fee: 0, time: utc(2026, 12, 20, 2, 0) },
  ];
  const vn = TM.mapTrades(txs, mkBars(starts, TZ_VN), { sym: "SOL", interval: "1h", tzOffsetSec: TZ_VN });
  const ny = TM.mapTrades(txs, mkBars(starts, TZ_NY), { sym: "SOL", interval: "1h", tzOffsetSec: TZ_NY });

  assert.equal(vn.dropped, 0);
  assert.equal(vn.mapped, 2);
  assert.equal(vn.markers.length, 2);
  assert.equal(vn.markers[0].time, starts[1] + TZ_VN);
  assert.equal(vn.markers[0].side, "buy");
  assert.equal(vn.markers[1].time, starts[3] + TZ_VN);
  assert.equal(vn.markers[1].side, "sell");

  assert.equal(ny.dropped, 0);
  assert.equal(ny.mapped, 2);
  assert.equal(ny.markers[0].time, starts[1] + TZ_NY);
  assert.equal(ny.markers[1].time, starts[3] + TZ_NY);
});

test("1d bars: midnight boundary and UTC+7 shift do not jump to previous day", () => {
  const d19 = utc(2026, 12, 19) / 1000, d20 = utc(2026, 12, 20) / 1000, d21 = utc(2026, 12, 21) / 1000;
  const bars = mkBars([d19, d20, d21], TZ_VN);
  const txs = [
    { sym: "ETH", side: "buy", qty: 1, price: 3000, time: utc(2026, 12, 20, 0, 5) },
    { sym: "ETH", side: "buy", qty: 2, price: 3100, time: utc(2026, 12, 20, 23, 55) },
    { sym: "ETH", side: "sell", qty: 0.5, price: 3200, time: utc(2026, 12, 21, 0, 0) },
  ];
  const r = TM.mapTrades(txs, bars, { sym: "ETH", interval: "1d", tzOffsetSec: TZ_VN });
  assert.equal(r.dropped, 0);
  assert.equal(r.mapped, 3);
  assert.equal(r.markers.length, 2);
  assert.equal(r.markers[0].time, d20 + TZ_VN);
  assert.equal(r.markers[0].side, "buy");
  assert.equal(r.markers[0].qty, 3);
  assert.equal(r.markers[0].count, 2);
  assert.equal(r.markers[0].avgPrice, (3000 + 6200) / 3);
  assert.equal(r.markers[1].time, d21 + TZ_VN);
  assert.equal(r.markers[1].qty, 0.5);
});

test("1w bars: maps mid-week and Sunday trades to the Monday open candle", () => {
  const w1 = utc(2026, 12, 14) / 1000, w2 = utc(2026, 12, 21) / 1000;
  const bars = mkBars([w1, w2], TZ_VN);
  const txs = [
    { sym: "BTC", side: "buy", qty: 0.1, price: 80000, time: utc(2026, 12, 20, 23, 59) },
    { sym: "BTC", side: "sell", qty: 0.05, price: 82000, time: utc(2026, 12, 21, 0, 1) },
    { sym: "BTC", side: "buy", qty: 0.2, price: 83000, time: utc(2026, 12, 27, 12, 0) },
  ];
  const r = TM.mapTrades(txs, bars, { sym: "BTC", interval: "1w", tzOffsetSec: TZ_VN });
  assert.equal(r.dropped, 0);
  assert.equal(r.markers.length, 3);
  assert.equal(r.markers[0].time, w1 + TZ_VN);
  assert.equal(r.markers[1].time, w2 + TZ_VN);
  assert.equal(r.markers[2].time, w2 + TZ_VN);
});

test("1M bars: exact calendar month end handles Feb leap/non-leap and 31-day months", () => {
  const m1 = utc(2026, 1, 1) / 1000, m2 = utc(2026, 2, 1) / 1000;
  const bars = mkBars([m1, m2], TZ_NY);
  const txs = [
    { sym: "BTC", side: "buy", qty: 1, price: 50000, time: utc(2026, 1, 31, 22, 0) },
    { sym: "BTC", side: "sell", qty: 0.4, price: 52000, time: utc(2026, 2, 28, 23, 59) },
    { sym: "BTC", side: "buy", qty: 0.1, price: 53000, time: utc(2026, 3, 1, 0, 0) },
  ];
  const r = TM.mapTrades(txs, bars, { sym: "BTC", interval: "1M", tzOffsetSec: TZ_NY });
  assert.equal(r.mapped, 2);
  assert.equal(r.dropped, 1);
  assert.equal(r.markers[0].time, m1 + TZ_NY);
  assert.equal(r.markers[1].time, m2 + TZ_NY);
});

test("dateOnly trade on intraday (< 1d) lands on first bar of that UTC day; missing day is dropped", () => {
  const starts = [
    utc(2026, 12, 19, 23) / 1000,
    utc(2026, 12, 20, 0) / 1000,
    utc(2026, 12, 20, 1) / 1000,
    utc(2026, 12, 20, 4) / 1000,
    utc(2026, 12, 22, 0) / 1000,
  ];
  const txs = [
    { sym: "SOL", side: "buy", qty: 5, price: 140, time: utc(2026, 12, 20), dateOnly: true },
    { sym: "SOL", side: "sell", qty: 2, price: 145, time: utc(2026, 12, 21), dateOnly: true },
    { sym: "SOL", side: "buy", qty: 1, price: 150, time: utc(2026, 12, 22) },
  ];
  const r = TM.mapTrades(txs, mkBars(starts, TZ_VN), { sym: "SOL", interval: "1h", tzOffsetSec: TZ_VN });
  assert.equal(r.mapped, 2);
  assert.equal(r.dropped, 1);
  assert.equal(r.markers[0].time, starts[1] + TZ_VN);
  assert.equal(r.markers[1].time, starts[4] + TZ_VN);
});

test("dateOnly trade on intraday when day starts mid-way picks the first visible bar of that day", () => {
  const starts = [utc(2026, 12, 20, 6) / 1000, utc(2026, 12, 20, 7) / 1000, utc(2026, 12, 20, 8) / 1000];
  const r = TM.mapTrades(
    [{ sym: "SOL", side: "buy", qty: 3, price: 100, time: utc(2026, 12, 20), dateOnly: true }],
    mkBars(starts, TZ_VN),
    { sym: "SOL", interval: "1h", tzOffsetSec: TZ_VN }
  );
  assert.equal(r.mapped, 1);
  assert.equal(r.dropped, 0);
  assert.equal(r.markers[0].time, starts[0] + TZ_VN);
});

test("grouping by (bar, side) keeps buy and sell separate on same bar and sums qty/notional/fee", () => {
  const d20 = utc(2026, 12, 20) / 1000;
  const bars = mkBars([d20], TZ_VN);
  const txs = [
    { sym: "SOL", side: "sell", qty: 2, price: 150, fee: 0.3, time: utc(2026, 12, 20, 12) },
    { sym: "SOL", side: "buy", qty: 1, price: 140, fee: 0.1, time: utc(2026, 12, 20, 2) },
    { sym: "SOL", side: "buy", qty: 3, price: 144, fee: 0.2, time: utc(2026, 12, 20, 5) },
    { sym: "SOL", side: "sell", qty: 0.5, price: 160, fee: 0.1, time: utc(2026, 12, 20, 18) },
  ];
  const r = TM.mapTrades(txs, bars, { sym: "SOL", interval: "1d", tzOffsetSec: TZ_VN });
  assert.equal(r.markers.length, 2);
  assert.equal(r.markers[0].side, "buy");
  assert.equal(r.markers[0].qty, 4);
  assert.equal(r.markers[0].count, 2);
  assert.equal(r.markers[0].notional, 572);
  assert.equal(r.markers[0].avgPrice, 143);
  assert.equal(Math.round(r.markers[0].fee * 100), 30);
  assert.equal(r.markers[1].side, "sell");
  assert.equal(r.markers[1].qty, 2.5);
  assert.equal(r.markers[1].count, 2);
  assert.equal(r.markers[1].notional, 380);
  assert.equal(r.markers[1].avgPrice, 152);
});

test("out-of-range trades before first bar and after last bar are dropped and counted", () => {
  const d10 = utc(2026, 12, 10) / 1000, d11 = d10 + DAY;
  const bars = mkBars([d10, d11], 0);
  const txs = [
    { sym: "BTC", side: "buy", qty: 1, price: 100, time: (d10 - 1) * 1000 },
    { sym: "BTC", side: "buy", qty: 1, price: 100, time: d10 * 1000 },
    { sym: "BTC", side: "sell", qty: 1, price: 100, time: (d11 + DAY - 1) * 1000 },
    { sym: "BTC", side: "sell", qty: 1, price: 100, time: (d11 + DAY) * 1000 },
    { sym: "BTC", side: "buy", qty: 1, price: 100, time: (d11 + 5 * DAY) * 1000 },
    { sym: "BTC", side: "buy", qty: NaN, price: 100, time: d10 * 1000 },
  ];
  const r = TM.mapTrades(txs, bars, { sym: "BTC", interval: "1d", tzOffsetSec: 0 });
  assert.equal(r.mapped, 2);
  assert.equal(r.dropped, 3);
  assert.equal(r.markers.length, 2);
});

test("shortQty formats large and tiny crypto quantities compactly", () => {
  assert.equal(TM.shortQty(1_500_000_000), "1.5B");
  assert.equal(TM.shortQty(2_400_000), "2.4M");
  assert.equal(TM.shortQty(1_000_000), "1M");
  assert.equal(TM.shortQty(1250), "1.3K");
  assert.equal(TM.shortQty(12), "12");
  assert.equal(TM.shortQty(2.5), "2.5");
  assert.equal(TM.shortQty(0.1234), "0.123");
  assert.equal(TM.shortQty(0.0042), "0.0042");
  assert.equal(TM.shortQty(0.00001234), "0.000012");
});
