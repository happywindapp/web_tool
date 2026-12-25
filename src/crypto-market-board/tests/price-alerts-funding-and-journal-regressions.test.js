// Regressions of the 2026-12-25 review: frozen CoinGecko price muting alerts, futures prices in spot alerts, 1h / 4h funding, stock perpetuals, same-day trades, full backup.
// Run: node --test src/crypto-market-board/tests/price-alerts-funding-and-journal-regressions.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
function load(files, names, stubs = {}) {
  const ctx = vm.createContext({ console: { warn() {} }, ...stubs });
  vm.runInContext(files.map(js).join("\n;\n") + `\n;globalThis.M = { ${names} };`, ctx);
  return ctx.M;
}
const plain = v => JSON.parse(JSON.stringify(v));
const { PortfolioMath, DerivMath, WatchFile, AlertRule } = load(["model/coin-symbol-parser.js", "model/crypto-alert-rules.js", "model/portfolio-analytics-and-journal.js",
  "model/derivatives-arbitrage-and-oi-math.js", "model/watchlist-export-file-format.js"], "PortfolioMath, DerivMath, WatchFile, AlertRule");

function coins(geckoRows, ticks) {
  const src = { rows: geckoRows };
  const { Coins } = load(["model/coin-symbol-parser.js", "data/coin-directory-and-row-merge.js"], "Coins", {
    Gecko: { markets: async () => src.rows }, Spot: { pairs: async () => new Map([["SOL", "SOLUSDT"], ["ABC", "ABCUSDT"]]) }, Live: { tick: p => ticks[p] || null } });
  return { Coins, src };
}

test("Coins.row: keeps the live price through a > 15 % move while CoinGecko is frozen", async () => {
  const ticks = { SOLUSDT: { last: 100, pct: 0 } }, { Coins } = coins([{ sym: "SOL", price: 101, mcap: 1010 }], ticks);
  await Coins.loadPairs(); await Coins.loadGecko();
  assert.equal(Coins.row("SOL").last, 100);
  ticks.SOLUSDT = { last: 60, pct: -40 };
  assert.equal(Coins.row("SOL").last, 60);
  assert.equal(Coins.row("SOL").pct, -40);
  await Coins.loadGecko(); // stale copy, same price
  assert.equal(Coins.row("SOL").last, 60);
});

test("Coins.row: a different coin behind the same ticker is still rejected, and dropped again only after 3 new CoinGecko prices off", async () => {
  const ticks = { ABCUSDT: { last: 5, pct: 0 } }, { Coins, src } = coins([{ sym: "ABC", price: 1 }], ticks);
  await Coins.loadPairs(); await Coins.loadGecko();
  assert.equal(Coins.row("ABC").last, 1);
  src.rows = [{ sym: "ABC", price: 5 }]; await Coins.loadGecko();
  assert.equal(Coins.row("ABC").last, 5);
  assert.equal(Coins.row("ABC").src, "binance");
  for (const [price, last] of [[1, 5], [1.01, 5], [1.02, 1.02]]) {
    src.rows = [{ sym: "ABC", price }]; await Coins.loadGecko();
    assert.equal(Coins.row("ABC").last, last);
  }
});

test("Coins.row: a crash is kept while CoinGecko lags behind, but another coin id behind the ticker is refused at once", async () => {
  const ticks = { SOLUSDT: { last: 100, pct: 0 } }, { Coins, src } = coins([{ sym: "SOL", id: "solana", price: 100 }], ticks);
  await Coins.loadPairs(); await Coins.loadGecko(); Coins.row("SOL");
  ticks.SOLUSDT = { last: 60, pct: -40 };
  for (const price of [95, 80, 62]) { src.rows = [{ sym: "SOL", id: "solana", price }]; await Coins.loadGecko(); assert.equal(Coins.row("SOL").last, 60); }
  src.rows = [{ sym: "SOL", id: "other", price: 2 }]; await Coins.loadGecko();
  assert.equal(Coins.row("SOL").last, 2);
});

test("funding poll: contract prices (1000PEPE) never reach the spot price rules", async () => {
  const list = [{ id: "a", sym: "PEPE", type: "above", value: 1e-9 }, { id: "b", sym: "PEPE", type: "pctUp", value: 1 }, { id: "c", sym: "PEPE", type: "fundingAbove", value: 0.01 }];
  const el = { addEventListener() {}, open: false, dataset: {} }, polls = [];
  let hits = null;
  const { PersonalUI } = load(["model/crypto-alert-rules.js", "ui/alerts-dialog-and-toasts.js"], "PersonalUI", { window: {}, $: () => el, setTimeout() {}, setInterval: f => polls.push(f),
    Coins: { hasSpot: () => true }, SignalPoll: { start() {} }, SignalAlerts: { onChange() {} }, Futures: { board: async () => [{ sym: "PEPE", last: 0.0045, pct: 9, funding: 0.02 }] },
    Alerts: { all: () => list, check: rows => { hits = AlertRule.check(list, rows).hits.map(h => h.id); return []; } } });
  PersonalUI.init();
  await polls[0]();
  assert.deepEqual(plain(hits), ["c"]);
});

async function futures(prem, info, symbols) {
  const now = Date.now(), body = { premiumIndex: prem, fundingInfo: info, exchangeInfo: { symbols }, "ticker/24hr": prem.map(p => ({ symbol: p.symbol, closeTime: now, lastPrice: 1, priceChangePercent: 0, quoteVolume: 5e6, highPrice: 1, lowPrice: 1 })) };
  const { Futures } = load(["model/derivatives-arbitrage-and-oi-math.js", "data/binance-futures-client.js"], "Futures", { Http: { json: async u => body[Object.keys(body).find(k => u.includes("/" + k))] } });
  return { Futures, rows: await Futures.board() };
}

test("Futures.board: funding is an 8h rate whatever the contract period; stock / metal perpetuals are left out", async () => {
  const p = (symbol, r) => ({ symbol, markPrice: 1, indexPrice: 1, lastFundingRate: r, nextFundingTime: 0 });
  const { Futures, rows } = await futures([p("AAAUSDT", 0.0001), p("BBBUSDT", 0.0001), p("CCCUSDT", 0.0001), p("NVDAUSDT", 0.0001)],
    [{ symbol: "BBBUSDT", fundingIntervalHours: 4 }, { symbol: "CCCUSDT", fundingIntervalHours: 1 }], [{ symbol: "AAAUSDT", contractType: "PERPETUAL" }, { symbol: "NVDAUSDT", contractType: "TRADIFI_PERPETUAL" }]);
  assert.deepEqual(plain(rows.map(r => [r.sym, r.hours, +r.rate.toFixed(4), +r.funding.toFixed(4)])), [["AAA", 8, 0.01, 0.01], ["BBB", 4, 0.01, 0.02], ["CCC", 1, 0.01, 0.08]]);
  assert.equal(Futures.isTradfi("NVDAUSDT"), true);
  assert.equal(Futures.tradfiCount(), 1);
});

test("Futures.board: fails loudly without the stock list, then keeps the last good list when a refresh fails", async () => {
  const p = s => ({ symbol: s, markPrice: 1, indexPrice: 1, lastFundingRate: 0, nextFundingTime: 0 }), real = Date.now;
  let down = true, shift = 0;
  const { Futures } = load(["model/derivatives-arbitrage-and-oi-math.js", "data/binance-futures-client.js"], "Futures", { Date: Object.assign(function () {}, { now: () => real() + shift }), Http: { json: async u => {
    if (u.includes("exchangeInfo")) { if (down) throw new Error("blocked"); return { symbols: [{ symbol: "NVDAUSDT", contractType: "TRADIFI_PERPETUAL" }] }; }
    return u.includes("premiumIndex") ? [p("AAAUSDT"), p("NVDAUSDT")] : u.includes("ticker") ? ["AAAUSDT", "NVDAUSDT"].map(symbol => ({ symbol, closeTime: real() + shift, lastPrice: 1, quoteVolume: 1 })) : [];
  } } });
  await assert.rejects(Futures.board(), /blocked/);
  down = false; assert.deepEqual(plain((await Futures.board()).map(r => r.sym)), ["AAA"]);
  down = true; shift = 2 * 3600e3; assert.deepEqual(plain((await Futures.board()).map(r => r.sym)), ["AAA"]);
});

test("DerivMath: APR and break-even days follow the real funding period; history scaled by its own gaps", () => {
  const row = { pair: "BBBUSDT", sym: "BBB", mark: 1, qvol: 5e6, rate: 0.07, hours: 4, funding: 0.14 };
  const [a] = DerivMath.cashAndCarry([row], () => 1, { posOnly: true });
  assert.ok(Math.abs(a.apr - 0.07 * 6 * 365) < 1e-9);
  assert.equal(a.breakEvenPeriods, 4);
  assert.equal(a.breakEvenDays, 0.7);
  const h = 36e5, out = DerivMath.history8h([{ t: 0, rate: 0.01 }, { t: 8 * h, rate: 0.01 }, { t: 12 * h, rate: 0.01 }, { t: 13 * h, rate: 0.01 }], 1);
  assert.deepEqual(plain(out.map(x => +x.rate.toFixed(4))), [0.01, 0.01, 0.02, 0.08]);
  assert.equal(DerivMath.history8h([{ t: 0, rate: 0.01 }], 4)[0].rate, 0.02);
});

const tx = (side, qty, price, time = 1, fee = 0) => ({ sym: "BTC", side, qty, price, fee, time });
const replay = list => PortfolioMath.replayTxs(list).get("BTC");

test("replayTxs: same-day buy then sell, in either logging order (log is newest first)", () => {
  for (const list of [[tx("sell", 1, 101), tx("buy", 1, 100)], [tx("buy", 1, 100), tx("sell", 1, 101)]]) {
    const st = replay(list);
    assert.equal(st.realized, 1); assert.equal(st.qty, 0); assert.equal(st.oversold, 0);
  }
});

test("replayTxs: same-day sell then buy back keeps the logging order", () => {
  const st = replay([tx("buy", 1, 105, 2), tx("sell", 1, 110, 2), tx("buy", 1, 100, 1)]);
  assert.equal(st.realized, 10); assert.equal(st.cost, 105); assert.equal(st.qty, 1);
});

test("replayTxs: coins sold without a logged buy are flagged, never counted as profit", () => {
  const st = replay([tx("sell", 2, 150, 2, 4), tx("buy", 1, 100, 1)]);
  assert.equal(st.oversold, 1); assert.equal(st.realized, 48); assert.equal(st.qty, 0);
  const none = replay([tx("sell", 1, 150)]);
  assert.equal(none.realized, 0); assert.equal(none.oversold, 1);
});

test("replayTxs: float dust is not an oversell", () => {
  const st = replay([tx("sell", 0.3, 100, 3), tx("buy", 0.2, 100, 2), tx("buy", 0.1, 100, 1)]);
  assert.equal(st.oversold, 0); assert.equal(st.qty, 0);
});

test("WatchFile: backup keeps holdings and alerts of coins outside ★", () => {
  const r = WatchFile.parse(WatchFile.build({ watch: ["BTC"], holdings: { BTC: { qty: 1 }, PEPE: { qty: 5 } }, alerts: [{ sym: "PEPE", type: "above", value: 1 }] }));
  assert.deepEqual(plain(r.symbols), ["BTC"]);
  assert.deepEqual(Object.keys(r.holdings), ["BTC", "PEPE"]);
  assert.equal(r.alerts[0].sym, "PEPE");
});

test("WatchIO.importText: a backup with an empty ★ still restores holdings and leaves the current ★ alone", () => {
  const got = { hold: null, replaced: 0, said: [] };
  const { WatchIO } = load(["model/coin-symbol-parser.js", "model/watchlist-export-file-format.js", "ui/watchlist-save-import-export.js"], "WatchIO", {
    Holdings: { merge: h => { got.hold = h; } }, Alerts: { all: () => [], merge() {} }, TxLog: { merge() {} }, Prefs: { set() {} }, Watch: { replace: () => { got.replaced++; } },
    Board: { setBad() {}, setTab() {} }, Controls: { say: (cls, m) => got.said.push(cls) } });
  WatchIO.importText("x.json", JSON.stringify({ watch: [], holdings: { PEPE: { qty: 5 } } }));
  assert.deepEqual(plain(got), { hold: { PEPE: { qty: 5 } }, replaced: 0, said: ["good"] });
  WatchIO.importText("x.json", "{}");
  assert.deepEqual(got.said, ["good", "bad"]);
});
