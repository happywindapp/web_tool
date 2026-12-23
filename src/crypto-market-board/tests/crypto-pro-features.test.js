// Unit tests for all pro features pure modules (PortfolioMath, Smart DCA / MarketCapOf / AvgDown / IL, SeasonRrg, DerivMath, DefiMetrics v2, MultiWallet.detect, AlertRule funding, WatchFile v2).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const modelDir = path.join(__dirname, "../js/model");
const dataDir = path.join(__dirname, "../js/data");
const files = [
  path.join(modelDir, "crypto-number-format.js"),
  path.join(modelDir, "coin-symbol-parser.js"),
  path.join(modelDir, "crypto-alert-rules.js"),
  path.join(modelDir, "portfolio-and-trade-calculators.js"),
  path.join(modelDir, "portfolio-analytics-and-journal.js"),
  path.join(modelDir, "seasonality-and-rotation-math.js"),
  path.join(modelDir, "derivatives-arbitrage-and-oi-math.js"),
  path.join(modelDir, "defi-revenue-metrics.js"),
  path.join(modelDir, "btc-address-flow-math.js"),
  path.join(modelDir, "watchlist-export-file-format.js"),
  path.join(dataDir, "multichain-wallet-client.js"),
];
const ctx = vm.createContext({ URL, BigInt });
vm.runInContext(files.map(f => fs.readFileSync(f, "utf8")).join("\n;\n")
  + "\n;globalThis.M = { Calc, PortfolioMath, SeasonRrg, DerivMath, DefiMetrics, AlertRule, WatchFile, MultiWallet };", ctx);
const { Calc, PortfolioMath, SeasonRrg, DerivMath, DefiMetrics, AlertRule, WatchFile, MultiWallet } = ctx.M;

test("PortfolioMath: WAC replay realized/unrealized P&L and fees", () => {
  const map = PortfolioMath.replayTxs([
    { sym: "BTC", side: "buy", qty: 1, price: 40000, fee: 40, time: 1000 },
    { sym: "BTC", side: "buy", qty: 1, price: 60000, fee: 60, time: 2000 },
    { sym: "BTC", side: "sell", qty: 1, price: 70000, fee: 70, time: 3000 },
  ]);
  const btc = map.get("BTC");
  assert.equal(btc.qty, 1);
  assert.ok(Math.abs(btc.cost - 50050) < 0.01);
  // Realized = (70000 - 70) - 50050 = 19880
  assert.ok(Math.abs(btc.realized - 19880) < 0.01);
  assert.equal(btc.fees, 170);
});

test("PortfolioMath: equityCurve vs BTC and rebalance planner", () => {
  const day = 86400, t0 = 1700000000 - (1700000000 % day);
  const btc = Array.from({ length: 10 }, (_, i) => ({ time: t0 + i * day, close: 100 * (1 + i * 0.02) }));
  const eth = Array.from({ length: 10 }, (_, i) => ({ time: t0 + i * day, close: 10 * (1 + (i === 5 ? -0.1 : i * 0.04)) }));
  const res = PortfolioMath.equityCurve([{ sym: "ETH", qty: 10 }], new Map([["ETH", eth]]), btc, 30);
  assert.ok(res && res.curve.length === 10);
  assert.ok(res.maxDdPct < 0);
  assert.ok(res.totalReturnPct > res.btcReturnPct);

  const plan = PortfolioMath.rebalance([{ sym: "BTC", qty: 1, price: 60000 }, { sym: "ETH", qty: 10, price: 4000 }], { BTC: 50, ETH: 50 }, 0);
  assert.equal(plan.totalNow, 100000);
  assert.equal(plan.items[0].action, "sell");
  assert.equal(plan.items[0].diffUsd, -10000);
  assert.equal(plan.items[1].action, "buy");
  assert.equal(plan.items[1].diffUsd, 10000);
});

test("Calc: smartDca, marketCapTarget, avgDown, impermanentLoss", () => {
  const day = 86400, t0 = Date.UTC(2025, 0, 1) / 1000;
  const bars = Array.from({ length: 21 }, (_, i) => ({ time: t0 + i * day, close: i < 5 ? 100 : i < 12 ? 50 : 120 }));
  const fgMap = new Map(Array.from({ length: 7 }, (_, j) => [new Date((t0 + (5 + j) * day) * 1000).toISOString().slice(0, 10), 20]));
  const reg = Calc.dca(bars, { amount: 100, every: "week", from: t0 });
  const sm = Calc.smartDca(bars, { amount: 100, every: "week", from: t0, fgMap });
  assert.ok(sm.fearBuys >= 1);
  assert.ok(sm.roi > reg.roi);

  const mc = Calc.marketCapTarget({ priceA: 100, mcapA: 1e10, fdvA: 2e10, mcapB: 1e11, fdvB: 1e11, mode: "mcap" });
  assert.equal(mc.mult, 10);
  assert.equal(mc.targetPrice, 1000);

  const avg = Calc.avgDown({ curQty: 10, curCost: 100, addQty: 10, addPrice: 50, targetCost: 60, priceNow: 50 });
  assert.equal(avg.add.newAvg, 75);
  assert.equal(avg.target.needQty, 40);

  const il = Calc.impermanentLoss({ entryA: 100, curA: 400, entryB: 1, curB: 1, deposit: 1000 });
  // 4x price move => IL = 2*2/5 - 1 = -20%
  assert.ok(Math.abs(il.ilPct - (-20)) < 0.01);
});

test("SeasonRrg: monthlyReturns, ratioBars, computeRrg", () => {
  const bars = [
    { time: Date.UTC(2024, 0, 1) / 1000, open: 100, high: 105, low: 95, close: 102 },
    { time: Date.UTC(2024, 0, 31) / 1000, open: 102, high: 112, low: 100, close: 110 },
    { time: Date.UTC(2024, 1, 1) / 1000, open: 110, high: 115, low: 108, close: 112 },
    { time: Date.UTC(2024, 1, 28) / 1000, open: 112, high: 125, low: 110, close: 121 },
  ];
  const m = SeasonRrg.monthlyReturns(bars);
  assert.ok(Math.abs(m.cells.get("2024-0") - 10) < 0.01);
  assert.ok(Math.abs(m.cells.get("2024-1") - 10) < 0.01);
  assert.ok(Math.abs(m.quarters.get("2024-Q1") - 21) < 0.01);

  const rb = SeasonRrg.ratioBars(bars, bars.map(b => ({ ...b, open: b.open / 2, high: b.high / 2, low: b.low / 2, close: b.close / 2 })));
  assert.equal(rb.length, 4);
  assert.equal(rb[0].close, 2);

  const day = 86400, t0 = 1700000000;
  const btc = Array.from({ length: 60 }, (_, i) => ({ time: t0 + i * day, close: 100 + i * 0.5 }));
  const sol = Array.from({ length: 60 }, (_, i) => ({ time: t0 + i * day, close: 10 + i * 0.4 + Math.sin(i / 4) }));
  const rrg = SeasonRrg.computeRrg({ BTC: btc, SOL: sol }, ["BTC", "SOL"], "BTC");
  assert.ok(rrg && rrg.items.length === 1 && rrg.items[0].sym === "SOL");
  assert.ok(rrg.items[0].trail.length >= 3);
});

test("DerivMath: marketOverview, cashAndCarry, oiDivergence", () => {
  const futs = [
    { pair: "BTCUSDT", sym: "BTC", mult: 1, mark: 60100, funding: 0.04, qvol: 5e9 },
    { pair: "ETHUSDT", sym: "ETH", mult: 1, mark: 3000, funding: -0.01, qvol: 2e9 },
  ];
  const ov = DerivMath.marketOverview(futs, new Map([["BTCUSDT", { oiv: 1e10 }], ["ETHUSDT", { oiv: 5e9 }]]));
  assert.equal(ov.weightedBy, "oi");
  assert.equal(ov.hotLong, 1);
  assert.equal(ov.negShort, 1);

  const arb = DerivMath.cashAndCarry(futs, s => s === "BTC" ? 60000 : 3000, { posOnly: true });
  assert.equal(arb.length, 1);
  assert.equal(arb[0].sym, "BTC");
  assert.equal(arb[0].breakEvenPeriods, 7);

  assert.equal(DerivMath.oiDivergence(3, 5).code, "longBuild");
  assert.equal(DerivMath.oiDivergence(3, -5).code, "shortSqueeze");
});

test("DefiMetrics v2: stableChainFlows, indexHacks, filterYields", () => {
  const cf = DefiMetrics.stableChainFlows([
    { chainFlows: [{ chain: "Ethereum", cur: 100e9, d1: 99e9, d7: 95e9, d30: 90e9 }, { chain: "Solana", cur: 5e9, d1: 4.9e9, d7: 4e9, d30: 3e9 }] },
  ]);
  assert.equal(cf[0].name, "Ethereum");
  assert.equal(cf[0].net7, 5e9);

  const findHack = DefiMetrics.indexHacks([{ defillamaId: "123", name: "DemoSwap", amount: 5e6, date: 1700000000, technique: "Reentrancy" }]);
  assert.equal(findHack({ id: "123", name: "DemoSwap" }).count, 1);
  assert.equal(findHack({ id: "999", name: "SafeProto" }), null);

  const pools = [
    { name: "USDC", project: "aave", chain: "Ethereum", tvl: 5e6, apy: 6, stablecoin: true, ilRisk: false, single: true, outlier: false },
    { name: "ETH-USDC", project: "uni", chain: "Ethereum", tvl: 5e6, apy: 50, stablecoin: false, ilRisk: true, single: false, outlier: true },
  ];
  assert.equal(DefiMetrics.filterYields(pools, { stableOnly: true, singleOnly: true, noOutlier: true, minTvl: 1e6 }).length, 1);
});

test("MultiWallet.detect, AlertRule funding & WatchFile v2", () => {
  assert.equal(MultiWallet.detect("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045").chain, "evm");
  assert.equal(MultiWallet.detect("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa").chain, "btc");
  assert.equal(MultiWallet.detect("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg").chain, "sol");
  assert.equal(MultiWallet.detect("not-an-address"), null);

  assert.equal(AlertRule.valid({ sym: "BTC", type: "fundingBelow", value: -0.02 }), true);
  const chk = AlertRule.check([{ id: "1", sym: "BTC", type: "fundingAbove", value: 0.05, fired: 0 }], new Map([["BTC", { last: 60000, pct: 1, funding: 0.06 }]]));
  assert.equal(chk.hits.length, 1);

  const raw = WatchFile.build({ watch: ["BTC"], holdings: { BTC: { qty: 1, cost: 50000 } }, alerts: [], sigAlerts: [{ sym: "BTC", signal: "goldenCross", interval: "1d", horizon: "" }], txLog: [{ sym: "BTC", side: "buy", qty: 1, price: 50000 }] });
  const parsed = WatchFile.parse(raw);
  assert.equal(parsed.sigAlerts.length, 1);
  assert.equal(parsed.txLog.length, 1);
});
