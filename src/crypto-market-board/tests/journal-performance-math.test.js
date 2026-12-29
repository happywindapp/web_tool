// Hand-calculated and Excel-COM-verified tests for Phase 03: PortfolioMath.replayTxs closes + JournalPerf (tradeStats, UTC day key, dailyValue, XIRR, proportional BTC benchmark, TWR).
// Run: node --test src/crypto-market-board/tests/journal-performance-math.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
const plain = v => JSON.parse(JSON.stringify(v));

function load(files, names, stubs = {}) {
  const ctx = vm.createContext({ console: { warn() {} }, ...stubs });
  vm.runInContext(files.map(js).join("\n;\n") + `\n;globalThis.M = { ${names} };`, ctx);
  return ctx.M;
}

const { PortfolioMath, JournalPerf } = load(
  ["model/portfolio-analytics-and-journal.js", "model/journal-performance-math.js"],
  "PortfolioMath, JournalPerf"
);

const DAY_MS = 86400e3;
const utc = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h, 0, 0);
const mkBar = (y, m, d, close, tzSec = 0) => ({ time: Math.floor(utc(y, m, d) / 1000) + tzSec, close });
const mkBarsFrom = (startMs, closes, tzSec = 0) => closes.map((close, i) => ({
  time: Math.floor((startMs + i * DAY_MS) / 1000) + tzSec,
  close,
}));
const approx = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || "mismatch"}: got ${a}, expected ${b} (diff ${Math.abs(a - b)} > ${tol})`);

test("replayTxs closes: only covered portion with cost basis, fee pro-rated, oversold excluded", () => {
  const txs = [
    // Newest first
    { sym: "ETH", side: "sell", qty: 3, price: 2500, fee: 15, time: utc(2025, 1, 10) }, // 2 covered, 1 oversold
    { sym: "ETH", side: "buy", qty: 1, price: 2000, fee: 0, time: utc(2025, 1, 5) },
    { sym: "ETH", side: "buy", qty: 1, price: 1000, fee: 0, time: utc(2025, 1, 1) },
    { sym: "SOL", side: "sell", qty: 5, price: 100, fee: 2, time: utc(2025, 1, 2) },   // fully oversold
  ];
  const map = PortfolioMath.replayTxs(txs);
  const eth = map.get("ETH");
  const sol = map.get("SOL");
  assert.equal(eth.oversold, 1);
  assert.equal(eth.closes.length, 1);
  // WAC before sell = (1000 + 2000) / 2 = 1500; sold = 2; fee share = 15 * 2/3 = 10; pnl = 2*(2500-1500) - 10 = 1990
  assert.equal(eth.closes[0].qty, 2);
  assert.equal(eth.closes[0].cost, 1500);
  assert.equal(eth.closes[0].price, 2500);
  assert.equal(eth.closes[0].fee, 10);
  assert.equal(eth.closes[0].pnl, 1990);
  assert.equal(eth.closes[0].pnl, eth.realized);
  assert.equal(sol.closes.length, 0);
  assert.equal(sol.oversold, 5);
});

test("JournalPerf.tradeStats: win rate, avg win/loss, profit factor, best/worst, lowSample", () => {
  const closes = [
    { sym: "BTC", time: 1, pnl: 500 },
    { sym: "ETH", time: 2, pnl: -200 },
    { sym: "SOL", time: 3, pnl: 300 },
    { sym: "BNB", time: 4, pnl: -50 },
    { sym: "BTC", time: 5, pnl: 0 },
  ];
  const st = JournalPerf.tradeStats(closes);
  assert.equal(st.count, 5);
  assert.equal(st.wins, 2);
  assert.equal(st.losses, 2);
  assert.equal(st.breakeven, 1);
  approx(st.winRatePct, 40, 1e-9, "winRatePct");
  approx(st.avgWin, 400, 1e-9, "avgWin");
  approx(st.avgLoss, -125, 1e-9, "avgLoss");
  approx(st.profitFactor, 800 / 250, 1e-9, "profitFactor = 3.2");
  assert.equal(st.best.pnl, 500);
  assert.equal(st.worst.pnl, -200);
  assert.equal(st.lowSample, true);

  // No losses -> profitFactor must be null (UI displays "—")
  const allWins = JournalPerf.tradeStats([{ sym: "BTC", time: 1, pnl: 100 }, { sym: "BTC", time: 2, pnl: 200 }]);
  assert.equal(allWins.profitFactor, null);
  assert.equal(allWins.avgLoss, null);

  // 10 closes -> lowSample false
  const ten = Array.from({ length: 10 }, (_, i) => ({ sym: "BTC", time: i, pnl: i % 2 ? 10 : -5 }));
  assert.equal(JournalPerf.tradeStats(ten).lowSample, false);

  // Empty
  const empty = JournalPerf.tradeStats([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.winRatePct, null);
  assert.equal(empty.profitFactor, null);
  assert.equal(empty.lowSample, false);
});

test("JournalPerf.utcDay: normalizes TxLog UTC ms and Spot.klines bar.time in negative/zero/positive TZ", () => {
  const txTime = utc(2026, 5, 1, 23, 30);
  const dTx = JournalPerf.utcDay(txTime, 0);
  assert.equal(JournalPerf.dayStr(dTx), "2026-05-01");

  for (const tz of [-7 * 3600, -5 * 3600, 0, 7 * 3600, 9 * 3600]) {
    const bar = mkBar(2026, 5, 1, 60000, tz);
    const dBar = JournalPerf.utcDay(bar.time * 1000, tz);
    assert.equal(dBar, dTx, `TZ=${tz} must map to same UTC day`);
    assert.equal(JournalPerf.dayStr(dBar), "2026-05-01");
  }
});

test("JournalPerf.xirr: matches Microsoft Excel XIRR (COM-verified, diff < 0.01 percentage point)", () => {
  // Expected values evaluated directly in Microsoft Excel 16 via COM (=XIRR) on 2026-12-29
  // and independently verified with Python Decimal(50) bisection:
  const cases = [
    {
      name: "1 buy hold 1 year (+25% exact)",
      flows: [{ time: utc(2025, 1, 1), amount: -10000 }, { time: utc(2026, 1, 1), amount: 12500 }],
      excel: 0.249999994039536,
    },
    {
      name: "2 buys across leap year 2024",
      flows: [{ time: utc(2024, 1, 1), amount: -10000 }, { time: utc(2024, 7, 1), amount: -5000 }, { time: utc(2025, 1, 1), amount: 20000 }],
      excel: 0.405162936449051,
    },
    {
      name: "buy, sell, rebuy, ending value",
      flows: [
        { time: utc(2025, 1, 15), amount: -10000 },
        { time: utc(2025, 4, 20), amount: 6000 },
        { time: utc(2025, 7, 10), amount: -8000 },
        { time: utc(2026, 2, 1), amount: 15000 },
      ],
      excel: 0.293907791376114,
    },
    {
      name: "loss case",
      flows: [{ time: utc(2025, 1, 1), amount: -20000 }, { time: utc(2025, 3, 15), amount: -5000 }, { time: utc(2025, 12, 31), amount: 11000 }],
      excel: -0.576920171827078,
    },
    {
      name: "high gain 180 days",
      flows: [{ time: utc(2025, 1, 1), amount: -1000 }, { time: utc(2025, 6, 30), amount: 3000 }],
      excel: 8.27888684272766,
    },
  ];
  for (const c of cases) {
    const got = JournalPerf.xirr(c.flows);
    assert.ok(Number.isFinite(got), c.name);
    // 0.01 percentage point = 0.0001 in decimal
    approx(got, c.excel, 1e-5, c.name);
  }
  // No sign change -> null
  assert.equal(JournalPerf.xirr([{ time: utc(2025, 1, 1), amount: -100 }, { time: utc(2026, 1, 1), amount: -50 }]), null);
  assert.equal(JournalPerf.xirr([{ time: utc(2025, 1, 1), amount: 100 }]), null);
  // Same day -> null
  assert.equal(JournalPerf.xirr([{ time: utc(2025, 1, 1), amount: -100 }, { time: utc(2025, 1, 1), amount: 120 }]), null);
  // Beyond +100,000% bracket -> null
  assert.equal(JournalPerf.xirr([{ time: utc(2025, 1, 1), amount: -1 }, { time: utc(2025, 1, 2), amount: 1000 }]), null);
});

test("JournalPerf.dailyValue: forward-fills up to 3 missing days, drops coin with > 3 missing days", () => {
  const start = utc(2025, 1, 1);
  // BTC has all 7 days
  const btcBars = mkBarsFrom(start, [100, 100, 100, 100, 100, 100, 100]);
  // OKC misses 3 consecutive days (days 2,3,4) -> kept, uses day 1 price 10
  const okBars = [mkBar(2025, 1, 1, 10), mkBar(2025, 1, 2, 10), mkBar(2025, 1, 6, 12), mkBar(2025, 1, 7, 14)];
  // BADC misses 4 consecutive days (days 2,3,4,5) -> dropped!
  const badBars = [mkBar(2025, 1, 1, 5), mkBar(2025, 1, 2, 5), mkBar(2025, 1, 7, 8)];
  const txs = [
    { sym: "BADC", side: "buy", qty: 10, price: 5, fee: 0, time: start },
    { sym: "OKC", side: "buy", qty: 2, price: 10, fee: 0, time: start },
  ];
  const map = new Map([["BTC", btcBars], ["OKC", okBars], ["BADC", badBars]]);
  const dv = JournalPerf.dailyValue(txs, map, { tzOffsetSec: 0 });
  assert.deepEqual(plain(dv.included), ["OKC"]);
  assert.deepEqual(plain(dv.droppedGap), ["BADC"]);
  assert.equal(dv.days.length, 7);
  // Day index 2,3,4 use forward-filled price 10 * 2 = 20; day 5 uses 12*2=24; day 6 uses 14*2=28
  assert.deepEqual(plain(dv.days.map(d => d.value)), [20, 20, 20, 20, 20, 24, 28]);
});

test("JournalPerf.analyze: buy 1 BTC and hold 1 year -> diff vs BTC benchmark = 0 (no fee) and ≈ 0 (with fee)", () => {
  const start = utc(2025, 1, 1);
  // 366 bars covering 2025-01-01 to 2026-01-01 (365 day span)
  const closes = Array.from({ length: 366 }, (_, i) => i === 365 ? 125000 : 100000);
  const btcBars = mkBarsFrom(start, closes, -7 * 3600); // negative TZ test!
  const txsNoFee = [{ sym: "BTC", side: "buy", qty: 0.1, price: 100000, fee: 0, time: start }];
  const r0 = JournalPerf.analyze(txsNoFee, new Map([["BTC", btcBars]]), { tzOffsetSec: -7 * 3600 });
  assert.equal(r0.shortPeriod, false);
  approx(r0.totalProfit, 2500, 1e-6, "BTC no-fee profit");
  approx(r0.benchmark.btcProfit, 2500, 1e-6, "BTC benchmark profit");
  approx(r0.diffProfit, 0, 1e-9, "diffProfit must be 0");
  approx(r0.xirr, 0.25, 1e-6, "XIRR must be 25%");
  approx(r0.benchmark.btcXirr, 0.25, 1e-6, "BTC XIRR must be 25%");
  approx(r0.twr.totalReturnPct, 25, 1e-6, "TWR must be +25%");
  approx(r0.benchmark.twr.totalReturnPct, 25, 1e-6, "BTC TWR must be +25%");

  // With 0.1% fee ($10) on buy: difference is solely the fee growing with BTC ($12.50)
  const txsFee = [{ sym: "BTC", side: "buy", qty: 0.1, price: 100000, fee: 10, time: start }];
  const rf = JournalPerf.analyze(txsFee, new Map([["BTC", btcBars]]), { tzOffsetSec: -7 * 3600 });
  approx(rf.totalProfit, 2490, 1e-6, "BTC with $10 fee profit");
  approx(rf.benchmark.btcProfit, 2502.5, 1e-6, "BTC benchmark profit (no fee)");
  approx(rf.diffProfit, -12.5, 1e-6, "diffProfit = -$10 fee * 1.25");
});

test("JournalPerf.analyze: 2 buys and sell-all then rebuy", () => {
  const start = utc(2025, 1, 1);
  // 101 days (spanDays = 100 >= 90)
  const btcCloses = Array.from({ length: 101 }, () => 100);
  const altCloses = Array.from({ length: 101 }, (_, i) => i < 20 ? 10 : i < 50 ? 20 : 15);
  // Day 0: buy 100 ALT @ $10 ($1000)
  // Day 20: sell 100 ALT @ $20 ($2000) -> full exit!
  // Day 50: buy 100 ALT @ $15 ($1500)
  // Day 100: still holding 100 ALT @ $15 ($1500)
  const txs = [
    { sym: "ALT", side: "buy", qty: 100, price: 15, fee: 0, time: start + 50 * DAY_MS },
    { sym: "ALT", side: "sell", qty: 100, price: 20, fee: 0, time: start + 20 * DAY_MS },
    { sym: "ALT", side: "buy", qty: 100, price: 10, fee: 0, time: start },
  ];
  const r = JournalPerf.analyze(txs, new Map([["BTC", mkBarsFrom(start, btcCloses)], ["ALT", mkBarsFrom(start, altCloses)]]));
  // Deposited = 1000 + 1500 = 2500; Withdrawn = 2000; Ending = 1500; Profit = 1000
  assert.equal(r.totalDeposited, 2500);
  assert.equal(r.totalWithdrawn, 2000);
  assert.equal(r.endingValue, 1500);
  assert.equal(r.totalProfit, 1000);
  // BTC flat at 100: buy 10 BTC, sell 100% (10 BTC -> $1000), buy 15 BTC, end $1500 -> profit = 0
  assert.equal(r.benchmark.btcProfit, 0);
  assert.equal(r.diffProfit, 1000);
  assert.equal(r.stats.count, 1);
  assert.equal(r.stats.wins, 1);
  assert.equal(r.stats.profitFactor, null);
  // TWR: day 20 doubled (+100%), flat from day 20..50 and 50..100 -> +100%
  approx(r.twr.totalReturnPct, 100, 1e-6, "TWR should be +100%");
});

test("JournalPerf.benchmark D3: portfolio beats BTC then sells 90% -> simulated BTC stays positive", () => {
  const start = utc(2025, 1, 1);
  // 10 days: BTC stays 50,000; ALT goes 10x on day 5
  const btcBars = mkBarsFrom(start, Array.from({ length: 10 }, () => 50000));
  const altBars = mkBarsFrom(start, [100, 100, 100, 100, 100, 1000, 1000, 1000, 1000, 1000]);
  const txs = [
    // Day 5: sell 90 ALT @ $1000 = $90,000 (90% of $100k portfolio)
    { sym: "ALT", side: "sell", qty: 90, price: 1000, fee: 0, time: start + 5 * DAY_MS },
    // Day 0: buy 100 ALT @ $100 = $10,000
    { sym: "ALT", side: "buy", qty: 100, price: 100, fee: 0, time: start },
  ];
  const r = JournalPerf.analyze(txs, new Map([["BTC", btcBars], ["ALT", altBars]]));
  // D4: spanDays = 9 < 90 -> shortPeriod = true, xirr = null
  assert.equal(r.shortPeriod, true);
  assert.equal(r.xirr, null);
  assert.equal(r.benchmark.btcXirr, null);
  // Benchmark started with 0.2 BTC ($10,000). Selling 90% sells 0.18 BTC ($9,000), leaves 0.02 BTC ($1,000) > 0!
  approx(r.benchmark.btcQtyEnd, 0.02, 1e-12, "BTC qty must be 0.02, never negative");
  approx(r.benchmark.btcEnding, 1000, 1e-9, "BTC ending value = $1,000");
  approx(r.benchmark.btcWithdrawn, 9000, 1e-9, "BTC withdrawn = $9,000");
  approx(r.benchmark.btcProfit, 0, 1e-9, "BTC profit = $0");
  approx(r.totalProfit, 90000, 1e-9, "Portfolio profit = $90,000");
  assert.ok(r.benchmark.days.every(d => d.value >= 0), "BTC value never negative");
});

test("JournalPerf.twr: cash inflow at start of day cancels deposit jump and tracks max drawdown", () => {
  const rows = [
    { day: 0, time: 0, value: 10000, buyUsd: 10000, sellUsd: 0 },     // idx = 1.00
    { day: 1, time: 86400, value: 11000, buyUsd: 0, sellUsd: 0 },     // +10% -> idx = 1.10
    { day: 2, time: 172800, value: 111000, buyUsd: 100000, sellUsd: 0 }, // deposit $100k -> 0% -> idx = 1.10
    { day: 3, time: 259200, value: 99900, buyUsd: 0, sellUsd: 0 },    // -10% -> idx = 0.99, dd = -10%
    { day: 4, time: 345600, value: 88800, buyUsd: 0, sellUsd: 0 },    // -11.11% -> idx = 0.88, dd = -20%
  ];
  const res = JournalPerf.twr(rows);
  approx(res.curve[1].idx, 1.1, 1e-12, "day 1 idx");
  approx(res.curve[2].idx, 1.1, 1e-12, "day 2 deposit must not change idx");
  approx(res.curve[3].idx, 0.99, 1e-12, "day 3 idx");
  approx(res.curve[4].idx, 0.88, 1e-12, "day 4 idx");
  approx(res.totalReturnPct, -12, 1e-9, "total TWR = -12%");
  approx(res.maxDdPct, -20, 1e-9, "max drawdown = -20%");
});

test("JournalPerf.analyze: excludes oversold coins and coins without USDT pair from BOTH sides", () => {
  const start = utc(2025, 1, 1);
  const btcBars = mkBarsFrom(start, Array.from({ length: 10 }, () => 100));
  const okBars = mkBarsFrom(start, Array.from({ length: 10 }, () => 10));
  const txs = [
    { sym: "OVER", side: "sell", qty: 5, price: 50, fee: 0, time: start },
    { sym: "NOPAIR", side: "buy", qty: 10, price: 2, fee: 0, time: start },
    { sym: "OK", side: "buy", qty: 3, price: 10, fee: 0, time: start },
  ];
  const r = JournalPerf.analyze(txs, new Map([["BTC", btcBars], ["OK", okBars]]));
  assert.deepEqual(plain(r.included), ["OK"]);
  assert.deepEqual(plain(r.excludedOversold), ["OVER"]);
  assert.deepEqual(plain(r.excludedNoPair), ["NOPAIR"]);
  assert.equal(r.totalDeposited, 30);
  assert.equal(r.benchmark.btcDeposited, 30);
});
