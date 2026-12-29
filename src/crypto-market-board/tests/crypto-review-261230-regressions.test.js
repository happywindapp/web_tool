// Regression tests for the 10 defects of the 2026-12-30 review (floating window, CSV import, options panel, cycle thermometer).
// Run: node --test src/crypto-market-board/tests/crypto-review-261230-regressions.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
const plain = v => JSON.parse(JSON.stringify(v));
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const T = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));

function load(files, names, stubs = {}) {
  const ctx = vm.createContext({ console: { warn() {} }, addEventListener() {}, T, URL, AbortController, setTimeout, clearTimeout, ...stubs });
  vm.runInContext(files.map(js).join("\n;\n") + `\n;globalThis.M = { ${names} };`, ctx);
  return ctx.M;
}

const CSV_MODELS = ["model/coin-symbol-parser.js", "model/portfolio-analytics-and-journal.js", "model/exchange-csv-parser.js", "model/exchange-csv-import-helpers.js"];
const { TxCsv } = load(CSV_MODELS, "TxCsv");
const DAY = Date.UTC(2026, 0, 5, 10);
const tx = (sym, side, qty, price, time = DAY, more = {}) => ({ id: "seed" + Math.random().toString(36).slice(2, 8), sym, side, qty, price, fee: 0, time, note: "", ...more });

function importer(existing = [], max = 0) {
  const store = { txLog: existing }, on = {}, toasts = [];
  const dlg = { open: false, dataset: {}, innerHTML: "", addEventListener: (t, f) => { on[t] = f; }, querySelectorAll: () => [], showModal() { this.open = true; }, close() { this.open = false; } };
  const parts = { toolDlg: dlg, csvPreview: { innerHTML: "" }, csvImpact: { innerHTML: "" }, csvFoot: { innerHTML: "" } };
  const src = [...CSV_MODELS, "ui/transaction-log-store.js", "ui/exchange-csv-import-dialog.js"].map(js).join("\n;\n");
  const ctx = vm.createContext({
    console: { warn() {} }, addEventListener() {}, T, clearTimeout() {}, setTimeout: f => { f(); return 0; }, $: id => parts[id] || null,
    Prefs: { P: "x.", get: (k, d) => (k in store ? plain(store[k]) : d), set: (k, v) => { store[k] = plain(v); return true; } },
    Dom: { esc: s => String(s) }, Fmt: { qty: String, money: String }, I18n: { onChange() {} }, PersonalUI: { toast: m => toasts.push(m) },
    Coins: { pair: s => s + "USDT" }, Spot: { TZ: 0, klines: async () => [{ time: DAY / 1000 - 36000, close: ctx.btcUsd }] }, btcUsd: 90000,
  });
  vm.runInContext((max ? src.replace("const MAX = 5000;", `const MAX = ${max};`) : src) + "\n;globalThis.M = { TxLog, TxCsvImport };", ctx);
  const { TxLog, TxCsvImport } = ctx.M;
  TxCsvImport.init();
  return {
    TxLog, TxCsvImport, dlg, parts, ctx, toasts,
    paste(text) { TxCsvImport.open(); on.input({ target: { id: "csvPaste", value: text } }); },
    change: t => on.change({ target: { dataset: {}, ...t } }),
    commit: () => on.click({ target: { closest: () => ({ dataset: { csv: "commit" } }) } }),
  };
}
const HEAD = "Date(UTC),Pair,Side,Executed,Price,Total,Fee,Status";
const run = (text, opt = {}) => {
  const p = TxCsv.parse(text), m = TxCsv.guess(p.header);
  return TxCsv.toTxs(p.rows, m, { utc: true, delim: p.delim, lines: p.lines, filledQty: TxCsv.isFilledHeader(p.header[m.qty]), ...opt });
};

function floatingWindow(watch) {
  const calls = [], events = {}, watchFns = [];
  let html = "", builds = 0, buttons = [], pr = [], pct = [];
  const node = () => ({ className: "", textContent: "", innerHTML: "" });
  const single = { ".ts": node(), ".pnl-box": node() };
  const root = {
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; builds++; const n = (v.match(/data-pip-coin/g) || []).length; buttons = Array.from({ length: n }, node); pr = buttons.map(node); pct = buttons.map(node); },
    querySelector: s => single[s], querySelectorAll: s => (s === ".pr" ? pr : pct),
  };
  const doc = { head: { appendChild() {} }, body: { appendChild() {} }, createElement: t => (t === "div" ? root : {}), getElementById: id => (id === "pipRoot" ? root : null), addEventListener() {}, removeEventListener() {} };
  const win = { closed: false, document: doc, addEventListener: (t, f) => { events[t] = f; }, removeEventListener() {}, focus() {}, close() { this.closed = true; } };
  const state = { price: 1, watch };
  const ctx = {
    getComputedStyle: () => ({ getPropertyValue: () => "" }), document: { documentElement: { dataset: {} }, title: "" },
    MutationObserver: class { observe() {} disconnect() {} }, setInterval: () => 1, clearInterval() {}, $: () => null,
    documentPictureInPicture: { requestWindow: async () => win }, Dom: { esc: String },
    Watch: { all: () => state.watch.slice(), onChange: f => watchFns.push(f) }, Holdings: { any: () => false, entries: () => ({}), onChange() {} }, I18n: { lang: "vi", onChange() {} },
    Live: { status: () => ({ at: Date.now() }), keepAwake() {}, onRawTick: () => () => {}, rawSubCount: () => 0 },
    Coins: { row: () => ({ last: state.price, pct: 1 }) }, Fmt: { tone: () => "up", money: String, pct: String },
    Board: { getOpts: () => ({}), select() {}, syncLive: () => calls.push(plain(M.FloatingWin.syms())) }, Controls: { say() {} },
  };
  const M = load(["model/coin-symbol-parser.js", "model/tab-title-and-throttle.js", "ui/floating-price-window.js"], "FloatingWin", ctx);
  M.FloatingWin.init();
  return { W: M.FloatingWin, calls, state, win, pagehide: () => events.pagehide(), fireWatch: () => watchFns.forEach(f => f()), builds: () => builds, buttons: () => buttons, prices: () => pr.map(x => x.textContent) };
}

test("#1 floating window: its coins are followed by the socket while open, released on close", async () => {
  const f = floatingWindow(["XRP", "ADA"]);
  assert.deepEqual(plain(f.W.syms()), []);
  await f.W.open();
  assert.deepEqual(f.calls.at(-1), ["XRP", "ADA"]);
  f.state.watch = ["XRP", "ADA", "SUI"];
  f.fireWatch();
  assert.deepEqual(f.calls.at(-1), ["XRP", "ADA", "SUI"]);
  f.pagehide();
  assert.deepEqual(f.calls.at(-1), []);
});

test("#1 Board.syncLive asks the socket for the floating window's coins on every tab", () => {
  const src = js("ui/board-app.js"), body = src.slice(src.indexOf("  function syncLive() {"), src.indexOf("  function rows() {"));
  const wanted = [];
  const ctx = vm.createContext({
    S: { tab: "onchain", sel: "BTC" }, Strip: { COINS: ["BTC"] }, heldRows: () => [], Alerts: { symbols: () => [] }, FloatingWin: { syms: () => ["XRP"] },
    TabSources: { has: () => false }, Coins: { pair: s => s + "USDT" }, Live: { want: (all, list) => wanted.push(...list) }, Watch: { all: () => [] },
  });
  vm.runInContext(body + "\nsyncLive();", ctx);
  assert.deepEqual(wanted, ["BTCUSDT", "XRPUSDT"]);
});

test("#2 decimal comma: 0,125 is a fraction, 50.000 is fifty thousand, ambiguous or 1,000× off rows are rejected", () => {
  assert.equal(TxCsv.parseNum("0,125").value, 0.125);
  assert.equal(TxCsv.parseNum("50.000", { decimal: "," }).value, 50000);
  assert.equal(TxCsv.parseNum("50.000").value, 50);
  assert.equal(TxCsv.parseNum("0.125", { decimal: "," }).value, 0.125);

  const eu = run("Date(UTC);Pair;Side;Executed;Price;Total\n2026-01-05 10:00:00;BTCUSDT;BUY;0,125;50.000;6.250\n");
  assert.equal(eu.rejected.length, 0);
  assert.deepEqual([eu.txs[0].qty, eu.txs[0].price], [0.125, 50000]);

  const us = run('Date(UTC),Pair,Side,Executed,Price,Total\n2026-01-05 10:00:00,BTCUSDT,BUY,0.125,"50,000","6,250"\n');
  assert.deepEqual([us.txs[0].qty, us.txs[0].price], [0.125, 50000]);

  const vague = "Date(UTC);Pair;Side;Executed;Price\n2026-01-05 10:00:00;ADAUSDT;BUY;1,500;2\n";
  assert.match(run(vague).rejected[0].reason, /^Số mơ hồ/);
  assert.equal(run(vague, { decimal: "," }).txs[0].qty, 1.5);
  assert.equal(run(vague, { decimal: "." }).txs[0].qty, 1500);

  const off = run("Date(UTC),Pair,Side,Executed,Price,Total\n2026-01-05 10:00:00,BTCUSDT,BUY,1,50.000,50000\n");
  assert.equal(off.txs.length, 0);
  assert.match(off.rejected[0].reason, /lệch tổng 1\.000 lần/);
});

test("#2 import dialog: the chosen decimal mark is applied and remembered for the same header", () => {
  const text = "Date(UTC);Pair;Side;Executed;Price\n2026-01-05 10:00:00;ADAUSDT;BUY;1,500;2\n";
  const d = importer();
  d.paste(text);
  d.commit();
  assert.equal(d.TxLog.all().length, 0);
  d.change({ id: "csvDec", value: "," });
  d.commit();
  assert.equal(d.TxLog.all()[0].qty, 1.5);
  d.paste(text.replace("1,500", "2,500"));
  d.commit();
  assert.deepEqual(plain(d.TxLog.all().map(x => x.qty)).sort(), [1.5, 2.5]);
});

test("#3 fee sign: a column of negative fees counts as paid, a lone rebate does not", () => {
  const row = (fee, i) => `2026-01-05 1${i}:00:00,BTCUSDT,BUY,1,100,100,${fee},Filled`;
  const fees = list => run([HEAD, ...list.map(row)].join("\n")).txs.map(x => x.fee).reverse();
  assert.deepEqual(plain(fees(["-30", "-20", "5"])), [30, 20, 0]);
  assert.deepEqual(plain(fees(["30", "20", "-5"])), [30, 20, 0]);
});

test("#4 dedupe: re-importing a coin-quoted pair with another daily BTC price adds nothing", async () => {
  const text = "Date(UTC),Pair,Side,Executed,Price,Total\n2026-01-05 10:00:00,ETHBTC,BUY,1,0.04,0.04\n2026-01-05 10:00:00,ETHBTC,BUY,1,0.05,0.05\n";
  const d = importer();
  d.paste(text); await flush(); d.commit();
  assert.equal(d.TxLog.all().length, 4, "two fills with the same key both stay");
  d.ctx.btcUsd = 91234;
  d.paste(text); await flush(); d.commit();
  assert.equal(d.TxLog.all().length, 4);
  assert.match(d.dlg.innerHTML + d.parts.csvFoot.innerHTML, /Chưa có lệnh mới/);
});

const OPT_STUBS = net => {
  const box = { innerHTML: "", querySelector: () => null };
  const ctx = {
    fetch: async url => { if (net.down) throw new TypeError("offline"); net.hits++; return { ok: true, status: 200, json: async () => ({ result: url.includes("volatility") ? { data: [] } : [] }) }; },
    sessionStorage: { getItem: () => null, setItem() {} }, document: { hidden: false, addEventListener() {} }, setInterval: () => 1, clearInterval() {}, $: () => null,
    Dom: { esc: String }, I18n: { lang: "vi" }, Currency: { active: () => "USD", rate: () => 1 }, Fmt: { en: String, big: String, money: String, moneyBig: String, pct: String, tone: () => "" },
    OptionsMath: { analyzeBook: () => ({ expiries: [], skipped: 0, pcOi: 1, pcVol: 1, totalOiUsd: 1, totalOI: 1 }), analyzeDvol: () => ({ current: 50, percentile: 1, min: 1, max: 2 }) },
  };
  const { OptionsPanel } = load(["data/http-json-fetch-with-cache.js", "data/deribit-options-client.js", "ui/options-panel.js"], "OptionsPanel", ctx);
  return { box, OptionsPanel, retry: () => OptionsPanel.act({ closest: s => (s === "[data-opt-act]" ? { dataset: { optAct: "retry" } } : null) }) };
};

test("#5 options panel: refresh really refetches; a failure keeps old rows and time but says so", async () => {
  const net = { hits: 0, down: false }, p = OPT_STUBS(net);
  p.OptionsPanel.render(p.box); await flush();
  const meta = p.box.innerHTML.match(/opt-meta">([^<]*)/)[1], before = net.hits;
  assert.match(meta, /Cập nhật/);
  await new Promise(r => setTimeout(r, 1100));
  net.down = true;
  p.retry(); await flush();
  assert.match(p.box.innerHTML, /đang hiện số cũ/);
  assert.match(p.box.innerHTML, /opt-tbl/);
  assert.equal(p.box.innerHTML.match(/opt-meta">([^<]*)/)[1], meta);
  net.down = false;
  p.retry(); await flush();
  assert.ok(net.hits > before);
  assert.doesNotMatch(p.box.innerHTML, /đang hiện số cũ/);
});

test("#6 cancelled order: keeps the executed part only when the quantity column is the executed one", () => {
  const rows = "\n2026-01-05 10:00:00,BTCUSDT,BUY,0.4,100,100,0,Canceled\n2026-01-05 11:00:00,BTCUSDT,BUY,0,100,0,0,Canceled\n2026-01-05 12:00:00,BTCUSDT,BUY,1,100,100,0,Rejected\n";
  const kept = run(HEAD + rows);
  assert.deepEqual(plain(kept.txs.map(x => [x.qty, x.price])), [[0.4, 100]]);
  assert.equal(kept.rejected.length, 2);
  assert.equal(run(HEAD.replace("Executed", "Amount") + rows).txs.length, 0);

  const d = importer();
  d.paste(HEAD + rows);
  d.commit();
  assert.deepEqual(plain(d.TxLog.all().map(x => x.qty)), [0.4]);
});

test("#7 import: the previewed number of new trades is what gets written, duplicates are reported", () => {
  const d = importer([tx("BTC", "buy", 1, 100)]);
  d.paste(HEAD + "\n2026-01-05 10:00:00,BTCUSDT,BUY,1,100,100,0,Filled\n2026-01-05 10:00:00,BTCUSDT,BUY,1,100,100,0,Filled\n");
  d.change({ id: "csvMerge", checked: false });
  assert.match(d.parts.csvFoot.innerHTML, /Nhập 1 lệnh/);
  d.commit();
  assert.equal(d.TxLog.all().length, 2);
  const last = d.TxCsvImport.getLastImport();
  assert.deepEqual([last.added, last.duplicate], [1, 1]);
});

test("#8 import over the cap: the impact table only counts trades that fit", () => {
  const d = importer([tx("ADA", "buy", 1, 1)], 2);
  d.paste(HEAD + "\n2026-01-06 10:00:00,BTCUSDT,SELL,5,100,500,0,Filled\n2026-01-05 10:00:00,BTCUSDT,BUY,5,100,500,0,Filled\n");
  assert.match(d.dlg.innerHTML, /vượt trần 2 lệnh, sẽ bỏ qua 1 lệnh/);
  assert.match(d.dlg.innerHTML, /⚠ Bán vượt 5/);
  d.commit();
  assert.deepEqual(plain(d.TxLog.all().map(x => `${x.sym} ${x.side}`)), ["BTC sell", "ADA buy"]);
});

test("#9 on-chain section saved on ETH also loads BTC valuation for the thermometer", async () => {
  const asked = [], updates = [];
  const { OnchainValSection } = load(["ui/onchain-valuation-section.js"], "OnchainValSection", {
    Prefs: { get: () => "eth", set() {} }, Dom: { esc: String }, Fmt: { en: String, money: String, moneyBig: String, date: String },
    CoinMetrics: { SOURCE_URL: "", valuation: async a => { asked.push(a); return a; }, flows: async () => [] },
    OnchainVal: { analyzeValuation: a => ({ now: { mvrv: a === "btc" ? 2 : 1, t: 1 } }), analyzeFlows: () => ({ now: { net7d: 1 } }) },
  });
  OnchainValSection.mount({}, (a, k) => updates.push(a + ":" + k));
  await flush();
  assert.deepEqual(asked.sort(), ["btc", "eth"]);
  assert.equal(OnchainValSection.btcVal().now.mvrv, 2);
  assert.equal(OnchainValSection.state().asset, "eth");
  assert.ok(updates.includes("btc:val"));
});

test("#10 floating window: a price tick updates text in place and keeps the same buttons", async () => {
  const f = floatingWindow(["XRP", "ADA"]);
  await f.W.open();
  const btn = f.buttons()[0], n = f.builds();
  f.state.price = 2;
  f.W.refresh(true);
  assert.deepEqual(f.prices(), ["2", "2"]);
  assert.equal(f.builds(), n);
  assert.equal(f.buttons()[0], btn);
  f.state.watch = ["XRP"];
  f.fireWatch();
  assert.equal(f.builds(), n + 1);
  assert.equal(f.buttons().length, 1);
});

test("#11 semicolon / tab file whose numbers are all like 50.000 asks for the decimal mark instead of reading 50", () => {
  for (const sep of [";", "\t"]) {
    const text = ["Date(UTC),Pair,Side,Executed,Price,Total", "2026-01-05 10:00:00,BTCUSDT,BUY,2,50.000,100.000"].join("\n").replaceAll(",", sep);
    const r = run(text);
    assert.equal(r.txs.length, 0);
    assert.match(r.rejected[0].reason, /^Số mơ hồ/);
    assert.equal(run(text, { decimal: "," }).txs[0].price, 50000);
    assert.equal(run(text, { decimal: "." }).txs[0].price, 50);
    assert.equal(run(text.replace("100.000", "1.100.000").replace("50.000", "550.000")).txs[0].price, 550000);
  }
  assert.equal(run("Date(UTC),Pair,Side,Executed,Price\n2026-01-05 10:00:00,ADAUSDT,BUY,2,1.500\n").txs[0].price, 1.5);
});

function portfolio(txs) {
  const on = {}, calls = { load: 0, destroy: 0 };
  const dlg = { open: false, dataset: {}, innerHTML: "", addEventListener: (t, f) => { on[t] = f; }, showModal() { this.open = true; }, close() { this.open = false; } };
  const TxLog = { MAX: 5000, all: () => txs.slice(), remove: id => { txs.splice(txs.findIndex(x => x.id === id), 1); return { saved: true }; } };
  const { PortfolioDlg } = load([...CSV_MODELS, "ui/portfolio-journal-and-analytics-dialog.js"], "PortfolioDlg", {
    $: id => (id === "toolDlg" ? dlg : null), Dom: { esc: s => String(s) }, Fmt: { qty: String, money: String, moneyBig: String, tone: () => "" }, I18n: { onChange() {} },
    Holdings: { entries: () => ({}) }, Coins: { row: () => ({ last: 1 }) }, PersonalUI: { toast() {} }, TxLog,
    JournalPerfView: { load: () => { calls.load++; }, destroy: () => { calls.destroy++; }, handleClick: () => false },
  });
  PortfolioDlg.init();
  return { PortfolioDlg, dlg, on, calls };
}

test("#12 late close event from the quick search does not cancel the portfolio tab it just opened", () => {
  const p = portfolio([]);
  p.dlg.dataset.kind = "cmd";
  p.PortfolioDlg.open("perf");
  const before = p.calls.destroy;
  p.on.close();
  assert.equal(p.calls.destroy, before, "reopened as portfolio: keep loading");
  p.dlg.close(); p.on.close();
  assert.equal(p.calls.destroy, before + 1, "really closed: clean up");
  p.dlg.open = true; p.dlg.dataset.kind = "calc"; p.on.close();
  assert.equal(p.calls.destroy, before + 2, "another tool took over: clean up");
});

test("#13 journal filter falls back to all coins once the filtered coin has no trades left", () => {
  const p = portfolio([tx("ETH", "buy", 1, 10, DAY, { id: "eth1" }), tx("BTC", "buy", 1, 10, DAY, { id: "btc1" })]);
  p.PortfolioDlg.open("journal");
  p.on.change({ target: { id: "txFilter", value: "ETH" } });
  assert.doesNotMatch(p.dlg.innerHTML, /data-id="btc1"/);
  p.on.click({ target: { closest: () => ({ dataset: { pf: "delTx", id: "eth1" } }) } });
  assert.match(p.dlg.innerHTML, /data-id="btc1"/);
});

test("#14 liquidation stream uses the /market route and counts long / short", () => {
  const sockets = [];
  const { LiqStream } = load(["data/binance-liquidation-stream.js"], "LiqStream", {
    WebSocket: class { constructor(url) { this.url = url; sockets.push(this); } close() {} },
    Futures: { isTradfi: () => false, base: p => ({ sym: p.replace("USDT", "") }) }, Coins: { hasSpot: () => true },
  });
  let hits = 0;
  const off = LiqStream.sub(() => hits++);
  assert.equal(sockets[0].url, "wss://fstream.binance.com/market/ws/!forceOrder@arr");
  sockets[0].onopen();
  const before = hits;
  for (const S of ["SELL", "BUY"]) sockets[0].onmessage({ data: JSON.stringify({ e: "forceOrder", o: { s: "BTCUSDT", S, q: "2", p: "99", ap: "100", z: "2", T: 1 } }) });
  assert.equal(hits, before + 2);
  assert.deepEqual(plain(LiqStream.totals()), { longUsd: 200, shortUsd: 200, count: 2 });
  off();
});

function futuresPanel() {
  const on = {}, timers = [], box = { hidden: true, writes: 0, set innerHTML(v) { this.writes++; } };
  let now = 1e6, tick = null, draws = 0;
  const { FuturesPanel } = load(["ui/futures-analytics-panel.js"], "FuturesPanel", {
    Date: class extends Date { static now() { return now; } }, setTimeout: f => timers.push(f), clearTimeout() {},
    document: { addEventListener: (t, f) => { on[t] = f; } }, $: id => (id === "futExtra" ? box : { hidden: false }),
    Dom: { esc: String }, I18n: { lang: "vi" }, OptionsPanel: { onLeave() {} }, Futures: { oiBatch: async () => new Map(), tradfiCount: () => 0 },
    Fmt: new Proxy({}, { get: () => () => "" }), Coins: { row: () => ({}) }, BoardCols: { C: { funding: { f: () => ({ c: "" }) } } },
    DerivMath: { marketOverview: () => null, cashAndCarry: () => [] },
    LiqStream: { sub: f => { tick = f; return () => {}; }, totals: () => ({ longUsd: 0, shortUsd: 0, count: 0 }), recent: () => [], status: () => "live" },
    Board: { state: () => ({ tab: "futures", fut: [{ pair: "BTCUSDT", sym: "BTC", qvol: 1 }] }), draw: () => { draws++; } },
  });
  FuturesPanel.barHtml();
  const run = () => { while (timers.length) timers.shift()(); };
  return { P: FuturesPanel, box, run, liquidation: () => { tick(); run(); }, press: () => on.pointerdown({ target: { closest: () => ({}) } }), up: () => on.pointerup({}), pass: ms => { now += ms; }, draws: () => draws };
}

test("#15 liquidations do not redraw the futures panel while a button is held, and catch up on release", () => {
  const f = futuresPanel();
  f.P.setMode("liq");
  let n = f.box.writes;
  f.liquidation();
  assert.equal(f.box.writes, ++n, "idle: redraws");
  f.press(); f.liquidation(); f.liquidation();
  assert.equal(f.box.writes, n, "held: waits");
  f.up(); f.run();
  assert.equal(f.draws(), 1, "released: one catch-up draw");
  f.liquidation();
  assert.equal(f.box.writes, ++n);
  f.press(); f.pass(2000); f.liquidation();
  assert.equal(f.box.writes, ++n, "a release that never arrives does not freeze the panel");
});

test("#15 funding arbitrage tab ignores liquidation ticks", () => {
  const f = futuresPanel();
  f.P.setMode("arb");
  const n = f.box.writes;
  f.liquidation();
  assert.equal(f.box.writes, n);
});
