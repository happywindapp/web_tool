// Unit tests for Phase 02: CSV import helpers (header signature & saved-map cap, duplicate/overflow preview, before/after impact, date dd/mm/yyyy, undo restore).
// Run: node --test src/crypto-market-board/tests/exchange-csv-import.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const js = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
const plain = v => JSON.parse(JSON.stringify(v));

function load(files, names, stubs = {}) {
  const ctx = vm.createContext({ console: { warn() {} }, addEventListener() {}, ...stubs });
  vm.runInContext(files.map(js).join("\n;\n") + `\n;globalThis.M = { ${names} };`, ctx);
  return ctx.M;
}

const { TxCsv, TxCsvHelp, PortfolioMath } = load(
  ["model/coin-symbol-parser.js", "model/portfolio-analytics-and-journal.js", "model/exchange-csv-parser.js", "model/exchange-csv-import-helpers.js"],
  "TxCsv, TxCsvHelp, PortfolioMath"
);

function makeTxLog(initial = []) {
  const store = { txLog: initial };
  const Prefs = {
    P: "web_tool.crypto-market-board.",
    get: (k, d) => (k in store ? JSON.parse(JSON.stringify(store[k])) : d),
    set: (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); return true; },
  };
  return load(["model/coin-symbol-parser.js", "model/exchange-csv-import-helpers.js", "ui/transaction-log-store.js"], "TxLog", { Prefs }).TxLog;
}

test("TxCsvHelp.headerSig & saveHeaderMap: normalizes headers, remembers up to 10 (newest first), restores safely", () => {
  const s1 = TxCsvHelp.headerSig(["\uFEFFDate (UTC)", "Cặp giao dịch", " Side "]);
  const s2 = TxCsvHelp.headerSig(["dateutc", "capgiaodich", "side"]);
  assert.equal(s1, s2);

  let list = [];
  for (let i = 0; i < 12; i++) {
    list = TxCsvHelp.saveHeaderMap(list, [`Time${i}`, "Pair", "Side"], { time: 0, pair: 1, side: 2, qty: null, price: null, total: null, fee: null, feeCoin: null }, { utc: i % 2 === 0, dateFormat: "DMY" });
  }
  assert.equal(list.length, 10);
  assert.equal(TxCsvHelp.findHeaderMap(list, ["Time0", "Pair", "Side"]), null);
  assert.equal(TxCsvHelp.findHeaderMap(list, ["Time1", "Pair", "Side"]), null);
  const hit = TxCsvHelp.findHeaderMap(list, ["Time11", "Pair", "Side"]);
  assert.ok(hit);
  assert.equal(hit.map.time, 0);
  assert.equal(hit.utc, false);
  assert.equal(hit.dateFormat, "DMY");

  // Re-saving an existing signature moves it to front without growing length
  list = TxCsvHelp.saveHeaderMap(list, ["Time2", "Pair", "Side"], { time: 0, pair: 1, side: 2 }, { utc: true, dateFormat: "" });
  assert.equal(list.length, 10);
  assert.equal(list[0].sig, TxCsvHelp.headerSig(["Time2", "Pair", "Side"]));

  // Out-of-bounds indices are dropped cleanly
  const bad = [{ sig: TxCsvHelp.headerSig(["A", "B"]), map: { time: 0, pair: 5, side: -1 }, utc: true, dateFormat: "" }];
  const restored = TxCsvHelp.findHeaderMap(bad, ["A", "B"]);
  assert.equal(restored.map.time, 0);
  assert.equal(restored.map.pair, null);
  assert.equal(restored.map.side, null);
});

test("TxCsvHelp.requiredMissing: requires time, pair, side and at least 2 of qty/price/total", () => {
  const base = { time: 0, pair: 1, side: 2, qty: 3, price: 4, total: null, fee: null, feeCoin: null };
  assert.deepEqual(plain(TxCsvHelp.requiredMissing(base)), []);
  assert.deepEqual(plain(TxCsvHelp.requiredMissing({ ...base, qty: null, total: 5 })), []);
  assert.deepEqual(plain(TxCsvHelp.requiredMissing({ ...base, price: null, total: 5 })), []);
  assert.deepEqual(plain(TxCsvHelp.requiredMissing({ ...base, time: null })), ["time"]);
  assert.deepEqual(plain(TxCsvHelp.requiredMissing({ ...base, qty: null, price: null })), ["qty", "price"]);
  assert.deepEqual(plain(TxCsvHelp.requiredMissing({ ...base, qty: null, price: null, total: 5 })), ["qty", "price"]);
});

test("TxCsvHelp.countDuplicates: multiplicity matches TxLog.merge and computes overflow", () => {
  const t = Date.UTC(2026, 4, 1, 10, 0, 0);
  const a = { sym: "BTC", side: "buy", qty: 0.1, price: 60000, fee: 6, time: t };
  const b = { sym: "ETH", side: "buy", qty: 1, price: 3000, fee: 3, time: t + 60000 };
  const existing = [a];
  const incoming = [a, a, b];
  const res = TxCsvHelp.countDuplicates(existing, incoming, 5000);
  assert.equal(res.duplicate, 1);
  assert.equal(res.fresh.length, 2);
  assert.equal(res.overflow, 0);
  assert.equal(res.toAdd, 2);

  const cap = TxCsvHelp.countDuplicates(existing, incoming, 2);
  assert.equal(cap.fresh.length, 2);
  assert.equal(cap.overflow, 1);
  assert.equal(cap.toAdd, 1);
});

test("TxCsvHelp.computeImpact: exact before/after qty, WAC and oversold flag match replayTxs", () => {
  const d1 = Date.UTC(2026, 4, 1, 10, 0, 0);
  const d2 = Date.UTC(2026, 4, 2, 10, 0, 0);
  const d3 = Date.UTC(2026, 4, 3, 10, 0, 0);
  const existing = [
    { id: "old1", sym: "BTC", side: "buy", qty: 1, price: 50000, fee: 0, time: d1, dateOnly: false },
  ];
  const fresh = [
    { sym: "SOL", side: "sell", qty: 5, price: 150, fee: 0, time: d3, dateOnly: false },
    { sym: "BTC", side: "buy", qty: 1, price: 70000, fee: 100, time: d2, dateOnly: false },
  ];
  const rows = TxCsvHelp.computeImpact(existing, fresh);
  const btc = rows.find(r => r.sym === "BTC");
  const sol = rows.find(r => r.sym === "SOL");
  assert.equal(btc.beforeQty, 1);
  assert.equal(btc.beforeCost, 50000);
  assert.equal(btc.afterQty, 2);
  assert.equal(btc.afterCost, 60050);
  assert.equal(btc.afterOver, 0);

  assert.equal(sol.beforeQty, 0);
  assert.equal(sol.afterQty, 0);
  assert.equal(sol.afterOver, 5);
});

test("TxCsvHelp.groupNeedPrices & extractDailyPrices: UTC day key ignores local TZ shift", () => {
  const groups = TxCsvHelp.groupNeedPrices([
    { coin: "BNB", day: "2026-05-03" },
    { coin: "BNB", day: "2026-05-01" },
    { coin: "ETH", day: "2026-04-20" },
    { coin: "BAD!$", day: "2026-04-20" },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].coin, "BNB");
  assert.equal(groups[0].minDay, "2026-05-01");
  assert.equal(groups[0].maxDay, "2026-05-03");

  const tzSec = 7 * 3600;
  const barTime = Date.UTC(2026, 4, 1) / 1000 + tzSec;
  const prices = TxCsvHelp.extractDailyPrices("BNB", [{ time: barTime, close: 612.5 }], tzSec);
  assert.equal(prices["BNB|2026-05-01"], 612.5);

  const tzNeg = -7 * 3600;
  const barNeg = Date.UTC(2026, 4, 1) / 1000 + tzNeg;
  const pricesNeg = TxCsvHelp.extractDailyPrices("BNB", [{ time: barNeg, close: 612.5 }], tzNeg);
  assert.equal(pricesNeg["BNB|2026-05-01"], 612.5);
});

test("TxCsvHelp date helpers: dd/mm/yyyy parse/format never swaps day and month", () => {
  const p = TxCsvHelp.parseDmy("03/04/2026");
  assert.equal(p.time, Date.UTC(2026, 3, 3));
  assert.equal(p.dateOnly, true);
  assert.equal(TxCsvHelp.fmtDmy(p.time, true), "03/04/2026");
  assert.equal(TxCsvHelp.isoToDmy("2026-05-09"), "09/05/2026");

  const p2 = TxCsvHelp.parseDmy("11/01/2026");
  assert.equal(p2.time, Date.UTC(2026, 0, 11));
  assert.equal(TxCsvHelp.fmtDmy(p2.time, true), "11/01/2026");
  assert.ok(TxCsvHelp.parseDmy("31/02/2026").error);
  assert.ok(TxCsvHelp.parseDmy("11/01/1986").error);
  assert.ok(TxCsvHelp.parseDmy("abc").error);
});

test("Import + re-import + undo restores the exact previous TxLog", () => {
  const old = [
    { id: "orig1", sym: "BTC", side: "buy", qty: 0.5, price: 40000, fee: 0, time: Date.UTC(2026, 0, 1), dateOnly: true, note: "seed" },
  ];
  const TxLog = makeTxLog(old);
  const csv = [
    "Date(UTC),Pair,Side,Qty,Price,Fee,Fee Coin",
    "2026-05-01 10:00:00,BTCUSDT,Buy,0.5,60000,30,USDT",
    "2026-05-02 10:00:00,ETHUSDT,Buy,2,3000,6,USDT",
    "2026-05-02 10:00:00,ETHUSDT,Buy,2,3000,6,USDT",
  ].join("\n");
  const parsed = TxCsv.parse(csv);
  const out = TxCsv.toTxs(parsed.rows, TxCsv.guess(parsed.header), { utc: true, lines: parsed.lines, mergeFills: false });
  const r1 = TxLog.merge(out.txs);
  assert.equal(r1.added, 3);
  assert.equal(r1.duplicate, 0);
  assert.equal(TxLog.all().length, 4);

  const r2 = TxLog.merge(out.txs);
  assert.equal(r2.added, 0);
  assert.equal(r2.duplicate, 3);
  assert.equal(TxLog.all().length, 4);

  const undo = TxLog.removeMany(r1.ids);
  assert.equal(undo.saved, true);
  assert.equal(undo.removed, 3);
  assert.deepEqual(plain(TxLog.all()), plain(old));
});

test("TxCsvHelp handles untrusted XSS note/pair strings without running or corrupting data", () => {
  const csv = 'Date(UTC),Pair,Side,Qty,Price,Fee,Fee Coin\n2026-05-01 10:00:00,"<img src=x onerror=alert(1)>USDT",Buy,1,100,0,USDT';
  const p = TxCsv.parse(csv);
  const r = TxCsv.toTxs(p.rows, TxCsv.guess(p.header), { utc: true, lines: p.lines });
  assert.equal(r.txs.length, 0);
  assert.equal(r.rejected.length, 1);
  assert.ok(String(r.rejected[0].params.v).includes("<img"));
});
