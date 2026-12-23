// Pure tests for TradeAnalysis (Volume-by-Price & whales) and PortfolioMath (P&L, weights, addLot, dividend estimate).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const load = (...files) => {
  const ctx = vm.createContext({});
  vm.runInContext(files.map(f => fs.readFileSync(path.join(__dirname, "../js/model", f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { WatchParse, TradeAnalysis, PortfolioMath, WatchFile };", ctx);
  return ctx.M;
};
const { TradeAnalysis, PortfolioMath, WatchFile } = load(
  "watchlist-symbol-parser.js", "trade-volume-profile-and-whales.js", "portfolio-positions-math.js", "watchlist-file-format.js"
);
const plain = v => JSON.parse(JSON.stringify(v));

test("TradeAnalysis.profile: groups by price descending and finds POC", () => {
  const trades = [
    { time: "09:15:00", price: 50.0, vol: 100, side: "B" },
    { time: "09:16:00", price: 50.5, vol: 250, side: "B" },
    { time: "09:17:00", price: 50.5, vol: 150, side: "S" },
    { time: "14:45:00", price: 50.2, vol: 80, side: "" },
  ];
  const p = TradeAnalysis.profile(trades);
  assert.equal(p.poc, 50.5);
  assert.equal(p.totVol, 580);
  assert.deepEqual(plain(p.levels.map(x => x.price)), [50.5, 50.2, 50.0]);
  assert.equal(p.levels[0].buy, 250);
  assert.equal(p.levels[0].sell, 150);
  assert.equal(p.levels[1].other, 80);
});

test("TradeAnalysis.whales: splits large vs small orders by VND threshold", () => {
  // price 100k VND * vol 1000 lots (10,000 shares) = 1.0 billion VND.
  const trades = [
    { time: "09:20:00", price: 100, vol: 1200, side: "B" }, // 1.2B
    { time: "09:21:00", price: 100, vol: 300, side: "S" },  // 0.3B
    { time: "09:22:00", price: 100, vol: 2000, side: "S" }, // 2.0B
  ];
  const w = TradeAnalysis.whales(trades, 1);
  assert.equal(w.list.length, 2);
  assert.equal(w.big.count, 2);
  assert.equal(w.big.B, 1200);
  assert.equal(w.big.S, 2000);
  assert.ok(Math.abs(w.big.valBn - 3.2) < 1e-6);
  assert.equal(w.small.count, 1);
  assert.equal(w.small.S, 300);
});

test("PortfolioMath: clean, evalOne (gross & netFee), summary, addLot, dividendCash", () => {
  const cleaned = PortfolioMath.clean({ FPT: { qty: 1000, avgCost: 120 }, BAD_1: { qty: 100, avgCost: 10 }, VNM: { qty: -5, avgCost: 60 } });
  assert.deepEqual(Object.keys(cleaned), ["FPT"]);

  const qMap = new Map([
    ["FPT", { sym: "FPT", last: 130, ref: 128 }],
    ["HPG", { sym: "HPG", last: 25, ref: 26 }],
  ]);
  const pos = { FPT: { qty: 1000, avgCost: 120 }, HPG: { qty: 2000, avgCost: 26 } };
  const gross = PortfolioMath.evalOne(pos.FPT, qMap.get("FPT"), { netFee: false });
  assert.equal(gross.costVnd, 120e6);
  assert.equal(gross.marketVnd, 130e6);
  assert.equal(gross.pnlVnd, 10e6);
  assert.equal(gross.dayPnlVnd, 2e6);

  const net = PortfolioMath.evalOne(pos.FPT, qMap.get("FPT"), { netFee: true });
  assert.ok(Math.abs(net.sellCostVnd - 130e6 * 0.0025) < 1);
  assert.ok(net.pnlVnd < gross.pnlVnd);

  const sum = PortfolioMath.summary(pos, qMap, s => (s === "FPT" ? "9500" : "1700"), { netFee: false });
  assert.equal(sum.totalMarket, 180e6);
  assert.equal(sum.totalCost, 172e6);
  assert.equal(sum.totalPnl, 8e6);
  assert.equal(sum.totalDayPnl, 0);
  assert.ok(Math.abs(sum.bySector.reduce((a, b) => a + b.weight, 0) - 100) < 1e-6);

  const merged = PortfolioMath.addLot({ qty: 1000, avgCost: 100 }, 1000, 120);
  assert.deepEqual(plain(merged), { qty: 2000, avgCost: 110 });

  const div = PortfolioMath.dividendCash(1000, { type: "DIVIDEND", dividend: 1500 });
  assert.equal(div.grossVnd, 1500000);
  assert.equal(div.netVnd, 1425000);
});

test("WatchFile: round-trips positions and drawings scoped to exported watchlist", () => {
  const json = WatchFile.build({
    watch: ["FPT"],
    positions: { FPT: { qty: 500, avgCost: 120 }, VNM: { qty: 100, avgCost: 65 } },
    drawings: { FPT: [{ type: "h", price: 125 }], VNM: [{ type: "h", price: 60 }] },
  });
  const parsed = WatchFile.parse(json);
  assert.deepEqual(Object.keys(parsed.positions), ["FPT"]);
  assert.deepEqual(Object.keys(parsed.drawings), ["FPT"]);
  assert.equal(parsed.positions.FPT.qty, 500);
});
