// Unit & invariant tests for Phase 01: TxCsv (exchange CSV parser), TxLog (5,000 limit, multiplicity dedupe, quota-safe), replayTxs date-only rule, WatchFile 5,000 round-trip.
// Run: node --test src/crypto-market-board/tests/exchange-csv-parser.test.js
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

const { TxCsv, PortfolioMath, WatchFile } = load(
  ["model/coin-symbol-parser.js", "model/portfolio-analytics-and-journal.js", "model/exchange-csv-parser.js", "model/watchlist-export-file-format.js"],
  "TxCsv, PortfolioMath, WatchFile"
);

function makeTxLog(initial = [], setImpl = null) {
  const store = { txLog: initial };
  let calls = 0;
  const Prefs = {
    P: "web_tool.crypto-market-board.",
    get: (k, d) => (k in store ? JSON.parse(JSON.stringify(store[k])) : d),
    set: (k, v) => {
      calls++;
      if (setImpl) return setImpl(k, v, store, calls);
      store[k] = JSON.parse(JSON.stringify(v));
      return true;
    },
  };
  const { TxLog } = load(["model/coin-symbol-parser.js", "model/exchange-csv-import-helpers.js", "ui/transaction-log-store.js"], "TxLog", { Prefs });
  return { TxLog, store, getCalls: () => calls };
}

test("TxCsv.parse: handles BOM, semicolon/tab/comma, quoted commas, blank lines and preamble", () => {
  const csv = [
    "\uFEFFSpot Trade History",
    "",
    "Date(UTC);Pair;Side;Price;Executed;Amount;Fee",
    '"2026-05-01 10:00:00";"BTCUSDT";"BUY";"60,000.50";"0.5BTC";"30,000.25USDT";"0.0005BNB"',
    "",
    '2026-05-01 10:05:00;ETH/USDT;Sell;"3,000";2;"6,000";6 USDT',
  ].join("\r\n");
  const p = TxCsv.parse(csv);
  assert.equal(p.delim, ";");
  assert.equal(p.headerLine, 3);
  assert.deepEqual(plain(p.header), ["Date(UTC)", "Pair", "Side", "Price", "Executed", "Amount", "Fee"]);
  assert.equal(p.rows.length, 2);
  assert.deepEqual(plain(p.lines), [4, 6]);

  const tsv = "Time\tMarket\tDirection\tQty\tPrice\tFee\tFee Coin\n2026-05-01 10:00:00\tSOL-USDT\tBuy\t10\t150\t0.15\tUSDT";
  const pt = TxCsv.parse(tsv);
  assert.equal(pt.delim, "\t");
  assert.equal(pt.rows.length, 1);

  const quoted = 'Time,Pair,Side,Qty,Price,Note\n2026-05-01 10:00:00,"BTC,USDT",BUY,1,"60,000","a, ""b"""';
  const pq = TxCsv.parse(quoted);
  assert.equal(pq.delim, ",");
  assert.equal(pq.rows[0][4], "60,000");
  assert.equal(pq.rows[0][5], 'a, "b"');
});

test("TxCsv.guess: recognizes assumed Binance/OKX/Bybit/generic VI+EN headers (not verified on real exports)", () => {
  // Assumed Binance-style header
  const g1 = TxCsv.guess(["Date(UTC)", "Pair", "Side", "Price", "Executed", "Amount", "Fee"]);
  assert.equal(g1.time, 0); assert.equal(g1.pair, 1); assert.equal(g1.side, 2);
  assert.equal(g1.price, 3); assert.equal(g1.qty, 4); assert.equal(g1.total, 5);
  assert.equal(g1.fee, 6); assert.equal(g1.feeCoin, null); assert.equal(g1.utc, true);

  // Assumed Bybit/generic header with separate Fee Coin + Order Type vs Side + Status
  const g2 = TxCsv.guess(["Timestamp", "Symbol", "Order Type", "Side", "Filled Qty", "Avg Price", "Total (USD)", "Fee", "Fee Asset", "Order Status"]);
  assert.equal(g2.time, 0); assert.equal(g2.pair, 1); assert.equal(g2.side, 3);
  assert.equal(g2.qty, 4); assert.equal(g2.price, 5); assert.equal(g2.total, 6);
  assert.equal(g2.fee, 7); assert.equal(g2.feeCoin, 8); assert.equal(g2.status, 9); assert.equal(g2.utc, false);

  // Vietnamese header
  const g3 = TxCsv.guess(["Ngày giờ", "Cặp giao dịch", "Mua/Bán", "Số lượng", "Giá khớp", "Thành tiền", "Phí", "Đơn vị phí", "Trạng thái"]);
  assert.equal(g3.time, 0); assert.equal(g3.pair, 1); assert.equal(g3.side, 2);
  assert.equal(g3.qty, 3); assert.equal(g3.price, 4); assert.equal(g3.total, 5);
  assert.equal(g3.fee, 6); assert.equal(g3.feeCoin, 7); assert.equal(g3.status, 8);
});

test("TxCsv.parseNum & parsePair: coin-attached numbers, thousands commas, European semicolon decimals, pair formats", () => {
  assert.deepEqual(plain(TxCsv.parseNum("0.5BTC")), { value: 0.5, coin: "BTC" });
  assert.deepEqual(plain(TxCsv.parseNum("0.0005 BNB")), { value: 0.0005, coin: "BNB" });
  assert.deepEqual(plain(TxCsv.parseNum("1,234.56USDT")), { value: 1234.56, coin: "USDT" });
  assert.deepEqual(plain(TxCsv.parseNum("1,234")), { value: 1234, coin: "" });
  assert.deepEqual(plain(TxCsv.parseNum("1.234,56")), { value: 1234.56, coin: "" });
  assert.deepEqual(plain(TxCsv.parseNum("1e-5BTC")), { value: 1e-5, coin: "BTC" });
  assert.equal(TxCsv.parseNum("15/06/2026"), null);
  assert.equal(TxCsv.parseNum("10:1"), null);
  assert.equal(TxCsv.parseNum("10 20"), null);
  assert.equal(TxCsv.parseNum("1,23,456"), null);

  assert.deepEqual(plain(TxCsv.parsePair("BTCUSDT")), { base: "BTC", quote: "USDT" });
  assert.deepEqual(plain(TxCsv.parsePair("BTC/FDUSD")), { base: "BTC", quote: "FDUSD" });
  assert.deepEqual(plain(TxCsv.parsePair("ETH-BTC")), { base: "ETH", quote: "BTC" });
  assert.deepEqual(plain(TxCsv.parsePair("SOL_USDC")), { base: "SOL", quote: "USDC" });
  assert.deepEqual(plain(TxCsv.parsePair("BTCVND")), { base: "BTC", quote: "VND" });

  // Semicolon CSV with European decimal comma evidence
  const eu = "Time;Pair;Side;Qty;Price;Fee\n2026-05-01 10:00:00;ETHUSDT;Buy;1,5;3.000,25;1,250";
  const p = TxCsv.parse(eu);
  const r = TxCsv.toTxs(p.rows, TxCsv.guess(p.header), { utc: true, delim: p.delim, lines: p.lines });
  assert.equal(r.txs.length, 1);
  assert.equal(r.txs[0].qty, 1.5);
  assert.equal(r.txs[0].price, 3000.25);
  assert.equal(r.txs[0].fee, 1.25);
});

test("TxCsv.parseTime: UTC vs local, epoch s/ms, ambiguous slash dates rejected, bad dates rejected", () => {
  const utc = TxCsv.parseTime("2026-05-01 10:20:30", { utc: true });
  assert.equal(utc.time, Date.UTC(2026, 4, 1, 10, 20, 30));
  assert.equal(utc.dateOnly, false);

  const local = TxCsv.parseTime("2026-05-01 10:20:30", { utc: false });
  assert.equal(local.time, new Date(2026, 4, 1, 10, 20, 30).getTime());

  assert.equal(TxCsv.parseTime("1714557600").time, 1714557600000);
  assert.equal(TxCsv.parseTime("1714557600123").time, 1714557600123);

  const amb = TxCsv.parseTime("03/04/2026");
  assert.equal(amb.ambiguousDate, true);
  assert.equal(TxCsv.parseTime("03/04/2026", { dateFormat: "DMY" }).time, Date.UTC(2026, 3, 3));
  assert.equal(TxCsv.parseTime("03/04/2026", { dateFormat: "MDY" }).time, Date.UTC(2026, 2, 4));
  assert.equal(TxCsv.parseTime("25/04/2026").time, Date.UTC(2026, 3, 25));
  assert.equal(TxCsv.parseTime("25/04/2026").dateOnly, true);
  assert.ok(TxCsv.parseTime("2026-02-30").error);
});

test("TxCsv.toTxs: rejects cancelled/unfilled status, fiat quotes, bad sides; resolves 3 fee types", () => {
  const csv = [
    "Date(UTC),Pair,Side,Qty,Price,Fee,Fee Coin,Status",
    "2026-05-01 10:00:00,BTCUSDT,Buy,1,60000,60,USDT,Filled",
    "2026-05-01 10:05:00,BTCUSDT,Buy,1,60000,0.001,BTC,Filled",
    "2026-05-01 10:10:00,BTCUSDT,Buy,1,60000,0.1,BNB,Filled",
    "2026-05-01 10:15:00,BTCUSDT,Buy,1,60000,0.1,BNB,Canceled",
    "2026-05-01 10:20:00,BTCEUR,Buy,1,55000,10,EUR,Filled",
    "2026-05-01 10:25:00,BTCUSDT,Buy,1,60000,0.05,SOL,Filled",
    "2026-05-01 10:30:00,BTCUSDT,Transfer,1,60000,0,USDT,Filled",
    "03/04/2026,BTCUSDT,Buy,1,60000,0,USDT,Filled",
  ].join("\n");
  const p = TxCsv.parse(csv), map = TxCsv.guess(p.header);
  const r = TxCsv.toTxs(p.rows, map, {
    utc: true, lines: p.lines, mergeFills: false,
    prices: new Map([["BNB|2026-05-01", 600]]),
  });
  // Rejected: Canceled (5), BTCEUR (6), Transfer (8), ambiguous date (9)
  assert.equal(r.rejected.length, 4);
  assert.deepEqual(plain(r.rejected.map(x => x.line)), [5, 6, 8, 9]);
  // Kept (newest first): SOL-fee row (line 7), BNB-fee row (4), BTC-fee row (3), USDT-fee row (2)
  assert.equal(r.txs.length, 4);
  assert.equal(r.txs[0].fee, 0); // missing SOL price → 0 with warning + needPrice
  assert.equal(r.txs[1].fee, 60); // 0.1 BNB * 600 = 60
  assert.equal(r.txs[2].fee, 60); // 0.001 BTC * 60000 = 60
  assert.equal(r.txs[3].fee, 60); // 60 USDT
  assert.deepEqual(plain(r.needPrice), [{ coin: "SOL", day: "2026-05-01" }]);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].line, 7);
});

test("TxCsv.toTxs: coin-quoted pair (ETH/BTC) splits into 2 equal-USD legs sharing group, fee on leg 1 only", () => {
  const csv = "Date(UTC),Pair,Side,Qty,Price,Fee,Fee Coin\n2026-05-01 12:00:00,ETH/BTC,Buy,2,0.05,0.002,ETH";
  const p = TxCsv.parse(csv), map = TxCsv.guess(p.header);

  const missing = TxCsv.toTxs(p.rows, map, { utc: true, lines: p.lines });
  assert.equal(missing.txs.length, 0);
  assert.equal(missing.rejected.length, 1);
  assert.deepEqual(plain(missing.needPrice), [{ coin: "BTC", day: "2026-05-01" }]);

  const ok = TxCsv.toTxs(p.rows, map, { utc: true, lines: p.lines, prices: { "BTC|2026-05-01": 60000 } });
  assert.equal(ok.rejected.length, 0);
  assert.equal(ok.txs.length, 2);
  const [eth, btc] = ok.txs;
  assert.equal(eth.sym, "ETH"); assert.equal(eth.side, "buy"); assert.equal(eth.qty, 2); assert.equal(eth.price, 3000); assert.equal(eth.fee, 6);
  assert.equal(btc.sym, "BTC"); assert.equal(btc.side, "sell"); assert.equal(btc.qty, 0.1); assert.equal(btc.price, 60000); assert.equal(btc.fee, 0);
  assert.equal(eth.qty * eth.price, btc.qty * btc.price);
  assert.ok(eth.group && eth.group === btc.group);
});

test("TxCsv.toTxs: ascending and descending files give identical newest-first output & tie order", () => {
  const header = "Date(UTC),Pair,Side,Qty,Price,Fee,Fee Coin";
  const r1 = "2026-05-01 10:00:00,BTCUSDT,Buy,1,50000,10,USDT";
  const r2 = "2026-05-01 10:00:00,BTCUSDT,Sell,1,51000,10,USDT";
  const r3 = "2026-05-01 10:02:00,BTCUSDT,Buy,0.5,52000,5,USDT";
  const asc = TxCsv.parse([header, r1, r2, r3].join("\n"));
  const desc = TxCsv.parse([header, r3, r2, r1].join("\n"));
  const outA = TxCsv.toTxs(asc.rows, TxCsv.guess(asc.header), { utc: true, mergeFills: false });
  const outD = TxCsv.toTxs(desc.rows, TxCsv.guess(desc.header), { utc: true, mergeFills: false });
  assert.deepEqual(plain(outA.txs), plain(outD.txs));
  // Replay must run r1 (buy 1) before r2 (sell 1) → 0 oversold, realized = 51000 - 50000 - 10(buy fee in WAC) - 10(sell fee) = 980
  const st = PortfolioMath.replayTxs(outA.txs).get("BTC");
  assert.equal(st.oversold, 0);
  assert.equal(st.qty, 0.5);
  assert.ok(Math.abs(st.realized - 980) < 1e-9);
});

test("TxCsv.mergeFills: 200 random non-oversold sequences preserve WAC, qty, fees and realized P&L", () => {
  let seed = 123456789;
  const rand = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 2 ** 32; };
  const baseT = Date.UTC(2026, 4, 1, 10, 0, 0);
  for (let trial = 0; trial < 200; trial++) {
    const seq = [];
    let held = 0, tMs = baseT;
    const len = 5 + Math.floor(rand() * 25);
    for (let i = 0; i < len; i++) {
      const sym = rand() < 0.7 ? "BTC" : "ETH";
      const canSell = sym === "BTC" && held > 0.2;
      const side = canSell && rand() < 0.45 ? "sell" : "buy";
      const qty = side === "sell" ? +(Math.min(held, 0.05 + rand() * 0.5)).toFixed(6) : +(0.05 + rand() * 0.5).toFixed(6);
      if (sym === "BTC") held += side === "buy" ? qty : -qty;
      tMs += rand() < 0.35 ? 60000 : (rand() < 0.3 ? 0 : 1000 * (1 + Math.floor(rand() * 8)));
      seq.push({ sym, side, qty, price: +(1000 + rand() * 50000).toFixed(2), fee: +(rand() * 5).toFixed(4), time: tMs, dateOnly: false, note: "" });
    }
    const newestFirst = seq.slice().reverse();
    const merged = TxCsv.mergeFills(newestFirst);
    const a = PortfolioMath.replayTxs(newestFirst);
    const b = PortfolioMath.replayTxs(merged);
    assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort());
    for (const sym of a.keys()) {
      const sa = a.get(sym), sb = b.get(sym);
      assert.ok(Math.abs(sa.qty - sb.qty) < 1e-9, `trial ${trial} ${sym} qty`);
      assert.ok(Math.abs(sa.cost - sb.cost) < 1e-6, `trial ${trial} ${sym} cost`);
      assert.ok(Math.abs(sa.realized - sb.realized) < 1e-6, `trial ${trial} ${sym} realized`);
      assert.ok(Math.abs(sa.fees - sb.fees) < 1e-9, `trial ${trial} ${sym} fees`);
    }
  }
});

test("replayTxs: mixing date-only manual trade and timestamped import on same day vs two timestamped trades", () => {
  const day = Date.UTC(2026, 4, 1);
  // Old manual sell (no dateOnly field, midnight UTC) + imported buy at 10:00 UTC → pull buy forward
  const mixed = PortfolioMath.replayTxs([
    { sym: "BTC", side: "buy", qty: 1, price: 50000, fee: 0, time: day + 10 * 3600e3, dateOnly: false },
    { sym: "BTC", side: "sell", qty: 1, price: 51000, fee: 0, time: day },
  ]).get("BTC");
  assert.equal(mixed.oversold, 0);
  assert.equal(mixed.realized, 1000);
  assert.equal(mixed.qty, 0);

  // Two real timestamped trades on same day (sell 00:00 UTC, buy 10:00 UTC) → keep strict order
  const timed = PortfolioMath.replayTxs([
    { sym: "BTC", side: "buy", qty: 1, price: 50000, fee: 0, time: day + 10 * 3600e3, dateOnly: false },
    { sym: "BTC", side: "sell", qty: 1, price: 51000, fee: 0, time: day, dateOnly: false },
  ]).get("BTC");
  assert.equal(timed.oversold, 1);
  assert.equal(timed.realized, 0);
  assert.equal(timed.qty, 1);
});

test("TxLog: multiplicity dedupe keeps 2 identical fills in 1 file and adds 0 on re-import", () => {
  const { TxLog } = makeTxLog([]);
  const t = Date.UTC(2026, 4, 1, 10, 0, 0);
  const batch = [
    { sym: "BTC", side: "buy", qty: 0.1, price: 60000, fee: 6, time: t, dateOnly: false },
    { sym: "BTC", side: "buy", qty: 0.1, price: 60000, fee: 6, time: t, dateOnly: false },
  ];
  const r1 = TxLog.merge(batch);
  assert.equal(r1.added, 2); assert.equal(r1.duplicate, 0); assert.equal(r1.overflow, 0); assert.equal(r1.saved, true);
  assert.equal(TxLog.all().length, 2);

  const r2 = TxLog.merge(batch);
  assert.equal(r2.added, 0); assert.equal(r2.duplicate, 2); assert.equal(r2.overflow, 0); assert.equal(r2.saved, true);
  assert.equal(TxLog.all().length, 2);

  // 3 identical rows when 2 exist → adds only 1
  const r3 = TxLog.merge([...batch, batch[0]]);
  assert.equal(r3.added, 1); assert.equal(r3.duplicate, 2); assert.equal(r3.saved, true);
  assert.equal(TxLog.all().length, 3);
});

test("TxLog: enforces MAX = 5000 with explicit overflow, WatchFile round-trips all 5000", () => {
  const { TxLog } = makeTxLog([]);
  assert.equal(TxLog.MAX, 5000);
  const t0 = Date.UTC(2025, 0, 1);
  const items = Array.from({ length: 5050 }, (_, i) => ({ sym: "BTC", side: "buy", qty: 0.001, price: 50000 + i, fee: 0, time: t0 + i * 60000, dateOnly: false }));
  const r = TxLog.merge(items);
  assert.equal(r.added, 5000); assert.equal(r.overflow, 50); assert.equal(r.saved, true);
  assert.equal(TxLog.all().length, 5000);
  assert.equal(new Set(TxLog.all().map(x => x.id)).size, 5000);

  const addOverflow = TxLog.add({ sym: "ETH", side: "buy", qty: 1, price: 3000, fee: 0, time: t0 + 1e9 });
  assert.equal(addOverflow.saved, false); assert.equal(addOverflow.overflow, 1);

  const parsed = WatchFile.parse(WatchFile.build({ watch: ["BTC"], txLog: TxLog.all() }));
  assert.equal(parsed.txLog.length, 5000);
});

test("TxLog: storage full (Prefs.set returns false) never mutates or drops existing log", () => {
  const old = [{ id: "old1", sym: "BTC", side: "buy", qty: 1, price: 40000, fee: 0, time: Date.UTC(2025, 0, 1) }];
  let full = true;
  const { TxLog, store } = makeTxLog(old, (k, v, s) => {
    if (full) return false;
    s[k] = JSON.parse(JSON.stringify(v));
    return true;
  });

  const ra = TxLog.add({ sym: "ETH", side: "buy", qty: 1, price: 3000, fee: 0, time: Date.UTC(2025, 0, 2) });
  assert.equal(ra.saved, false); assert.equal(ra.added, 0);
  assert.equal(TxLog.all().length, 1); assert.equal(TxLog.all()[0].id, "old1"); assert.equal(store.txLog.length, 1);

  const rm = TxLog.merge([{ sym: "SOL", side: "buy", qty: 10, price: 150, fee: 0, time: Date.UTC(2025, 0, 3) }]);
  assert.equal(rm.saved, false); assert.equal(rm.added, 0);
  assert.equal(TxLog.all().length, 1);

  const rd = TxLog.removeMany(["old1"]);
  assert.equal(rd.saved, false); assert.equal(rd.removed, 0);
  assert.equal(TxLog.all().length, 1);

  full = false;
  const ok = TxLog.add({ sym: "ETH", side: "buy", qty: 1, price: 3000, fee: 0, time: Date.UTC(2025, 0, 2) });
  assert.equal(ok.saved, true); assert.equal(ok.added, 1);
  assert.equal(TxLog.all().length, 2);
  const undo = TxLog.removeMany(ok.ids);
  assert.equal(undo.saved, true); assert.equal(undo.removed, 1);
  assert.equal(TxLog.all().length, 1); assert.equal(TxLog.all()[0].id, "old1");
});

test("TxLog: old entries without dateOnly/group replay identically after upgrade", () => {
  const old = [
    { id: "t002", sym: "BTC", side: "sell", qty: 1, price: 70000, fee: 70, time: Date.UTC(2026, 0, 10), note: "tp" },
    { id: "t001", sym: "BTC", side: "buy", qty: 2, price: 50000, fee: 100, time: Date.UTC(2026, 0, 1), note: "dca" },
  ];
  const { TxLog } = makeTxLog(old);
  const loaded = TxLog.all();
  assert.deepEqual(plain(loaded), plain(old));
  const st = PortfolioMath.replayTxs(loaded).get("BTC");
  assert.equal(st.qty, 1);
  assert.equal(st.cost, 50050);
  assert.ok(Math.abs(st.realized - 19880) < 1e-9);
  assert.equal(st.fees, 170);
});
