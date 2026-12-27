// Trade input / CSV import parsing, T+2 availability, realised results and the VNINDEX comparison.
// Run: node --test src/vn-stock-price-board/tests/trade-input-and-performance.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = f => fs.readFileSync(path.join(__dirname, "../..", f), "utf8"), own = f => src("vn-stock-price-board/js/model/" + f), cal = f => src("vietnamese-lunar-calendar/js/calendar/" + f);
const ctx = vm.createContext({});
vm.runInContext([cal("lunar-solar-conversion-ho-ngoc-duc.js"), cal("vietnam-solar-lunar-holidays.js"), cal("trading-days-vn.js"), own("watchlist-symbol-parser.js"),
  own("trade-ledger-replay.js"), own("trade-input-parser.js"), own("trade-csv-import.js"), own("portfolio-performance-math.js")].join("\n;\n")
  + "\n;globalThis.M = { Ledger, TradeInput, TradeCsv, PerfMath };", ctx);
const { Ledger, TradeInput, TradeCsv, PerfMath } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));
const opt = { today: "2026-12-25", feePct: 0.15 };
const HEAD = "Ngày,Loại,Mã,Số lượng,Giá,Phí,Thuế\n";
const parse = (t, o = {}) => TradeCsv.parse(t, { ...opt, ...o });
let n = 0;
const E = (date, type, sym, qty, price, x = {}) => ({ id: "e" + String(++n).padStart(4, "0"), sym, date, type, qty, price, fee: 0, tax: 0, ...x });

test("number: VN and EN separators, ambiguous three-digit groups follow the caller", () => {
  const cases = [["1.234.567", 1234567], ["1,234,567", 1234567], ["1.234,5", 1234.5], ["1,234.5", 1234.5], ["70,5", 70.5], ["70.5", 70.5], ["1000", 1000], ["7 012 500 đ", 7012500], ["0.125", 0.125]];
  for (const [s, v] of cases) assert.equal(TradeInput.number(s), v, s);
  assert.equal(TradeInput.number("70,125"), 70125);
  assert.equal(TradeInput.number("70,125", false), 70.125);
  for (const s of ["", "abc", "1,23,4", "12.34.56", "-5", "1,2.3,4", "1e5"]) assert.ok(Number.isNaN(TradeInput.number(s)), s);
});

test("date: accepted forms, impossible dates refused", () => {
  for (const s of ["05/01/2026", "5-1-2026", "05.01.2026", "05012026", "2026-01-05", "05/01/2026 09:15:00", "2026-01-05T09:15:00"]) assert.equal(TradeInput.date(s), "2026-01-05", s);
  for (const s of ["31/02/2026", "13/13/2026", "05/01/26", "", "x"]) assert.equal(TradeInput.date(s), "", s);
});

test("build: default fee and tax, typed % or đồng, clear errors", () => {
  const r = { sym: "fpt", date: "2026-12-01", type: "SELL", qty: 1000, price: 70 };
  assert.deepEqual([TradeInput.build(r, opt).entry.fee, TradeInput.build(r, opt).entry.tax], [105000, 70000]);
  assert.equal(TradeInput.build({ ...r, fee: "0,1%" }, opt).entry.fee, 70000);
  assert.equal(TradeInput.build({ ...r, fee: "12,345" }, opt).entry.fee, 12345);
  assert.equal(TradeInput.build({ ...r, type: "DIV_CASH", price: 0.8 }, opt).entry.tax, 40000);
  assert.match(TradeInput.build({ ...r, date: "2026-12-26" }, opt).err, /tương lai/);
  assert.match(TradeInput.build({ ...r, qty: 1.5 }, opt).err, /nguyên/);
  assert.match(TradeInput.build({ ...r, fee: "abc" }, opt).err, /Phí/);
  assert.match(TradeInput.build({ ...r, date: "" }, opt).err, /Ngày/);
});

test("csv: header mapping, matched columns win, title rows skipped, CRLF + BOM, newest-first order reversed", () => {
  const t = "\uFEFFLịch sử lệnh;;;;;;;\r\nNgày GD;Mã CK;Loại lệnh;KL đặt;KL khớp;Giá đặt;Giá khớp;Giá trị;Phí\r\n06/01/2026;AAA;Bán;500;100;12.000;11.500;1.150.000;1.725\r\n05/01/2026;AAA;Mua;500;200;10.000;10.050;2.010.000;3.015\r\n";
  const r = parse(t);
  assert.equal(r.unit, "d");
  assert.deepEqual(plain(r.rows.map(x => [x.line, x.entry.type, x.entry.qty, x.entry.price, x.entry.fee])), [[4, "BUY", 200, 10.05, 3015], [3, "SELL", 100, 11.5, 1725]]);
});

test("csv: price unit is detected per file, doubtful files are flagged, explicit unit wins", () => {
  const one = (p, o) => { const r = parse(HEAD + p.map(x => `05/01/2026,Mua,AAA,100,"${x}",0,0`).join("\n"), o); return [r.unit, r.unsure, ...r.rows.map(x => x.entry.price)]; };
  assert.deepEqual(one(["70.5", "70.125"]), ["k", false, 70.5, 70.125]);
  assert.deepEqual(one(["70,500", "9500"]), ["d", false, 70.5, 9.5]);
  assert.deepEqual(one(["70,125"]), ["d", false, 70.125]);
  assert.deepEqual(one(["900"]), ["k", true, 900]);
  assert.deepEqual(one(["900"], { unit: "d" }), ["d", false, 0.9]);
});

test("csv: no header uses the default order; bad rows keep their line number and reason; missing columns are named", () => {
  const r = parse("05/01/2026\tMua\tAAA\t1.000\t10,5\n05/01/2026\tXYZ\tAAA\t100\t10,5\n40/01/2026\tMua\tAAA\t100\t10,5\n05/01/2026\tMua\tA\t100\t10,5");
  assert.equal(r.rows[0].entry.qty, 1000);
  assert.deepEqual(plain(r.rows.slice(1).map(x => [x.line, !!x.entry, !!x.err])), [[2, false, true], [3, false, true], [4, false, true]]);
  assert.deepEqual(plain(parse("Mã,Số lượng\nAAA,100").missing), ["date", "type", "price"]);
  assert.equal(parse("").rows.length, 0);
});

test("csv check: duplicates are counted, overselling rows excluded, trades that break later ones reported", () => {
  const cur = [E("2026-01-05", "BUY", "AAA", 100, 10)], line = "05/01/2026,Mua,AAA,100,10.0,0,0";
  const r = parse(HEAD + [line, line, "07/01/2026,Bán,AAA,500,11.5,0,0"].join("\n")), c = TradeCsv.check(cur, r.rows);
  assert.deepEqual(plain(c.rows.map(x => [!!x.dup, !!x.err])), [[true, false], [false, false], [false, true]]);
  assert.equal(c.entries.length, 1);
  const later = [...cur, E("2026-01-10", "SELL", "AAA", 100, 12)];
  assert.equal(TradeCsv.check(later, parse(HEAD + "06/01/2026,Bán,AAA,50,11.5,0,0").rows).breaks, true);
});

test("csv: export reads back to the same entries", () => {
  const es = [E("", "OPEN", "AAA", 100, 10.125), E("2026-01-05", "BUY", "AAA", 100, 9.99, { fee: 1499 }), E("2026-01-06", "DIV_CASH", "AAA", 200, 0.8, { tax: 8000 }), E("2026-01-07", "DIV_STOCK", "AAA", 20, 0), E("2026-01-08", "RIGHTS", "AAA", 10, 10), E("2026-01-09", "SELL", "AAA", 330, 11, { fee: 5445, tax: 3630 })];
  const vi = { OPEN: "Số dư đầu", BUY: "Mua", SELL: "Bán", DIV_CASH: "Cổ tức tiền / coupon", DIV_STOCK: "Cổ tức / thưởng CP", RIGHTS: "Quyền mua" }, en = { OPEN: "Opening balance", BUY: "Buy", SELL: "Sell", DIV_CASH: "Cash dividend / coupon", DIV_STOCK: "Stock dividend / bonus", RIGHTS: "Rights issue" };
  const strip = a => plain(a).map(({ id, ...x }) => x);
  for (const [names, l] of [[["Ngày GD", "Loại", "Mã", "Số lượng", "Giá (nghìn đ)", "Phí (đ)", "Thuế (đ)"], vi], [["Trade date", "Type", "Ticker", "Quantity", "Price (k VND)", "Fee (VND)", "Tax (VND)"], en]]) {
    const r = parse(TradeCsv.build(es, names, t => l[t]));
    assert.deepEqual(strip(r.rows.map(x => x.entry)), strip(es));
    assert.equal(TradeCsv.check(es, r.rows).entries.length, 0);
  }
});

test("T+2: weekend and Lunar New Year are skipped; sold shares come out of settled ones", () => {
  assert.equal(PerfMath.settle("2026-12-24"), "2026-12-28");
  const tet = PerfMath.settle("2026-02-13");
  assert.ok(tet > "2026-02-20", tet);
  const es = [E("2026-12-01", "BUY", "AAA", 100, 10), E("2026-12-24", "BUY", "AAA", 50, 10), E("2026-12-24", "SELL", "AAA", 30, 10)];
  assert.deepEqual(plain(PerfMath.shares(es, "AAA", "2026-12-25")), { qty: 120, sellable: 70, pending: [{ date: "2026-12-28", qty: 50 }], wait: 0 });
  assert.deepEqual(plain(PerfMath.shares(es, "AAA", "2026-12-28")), { qty: 120, sellable: 120, pending: [], wait: 0 });
  assert.equal(PerfMath.shares(es, "ZZZ", "2026-12-28").qty, 0);
});

test("results: hand-computed 20-trade fixture, no NaN without sales", () => {
  // 4 tickers × (buy 100 @10, buy 100 @12, sell 100 @13, sell 50 @9, buy 10 @10); WAC 11 → +200,000 and −100,000 each.
  const rows = [];
  for (const s of ["AAA", "BBB", "CCC", "DDD"]) rows.push(`05/01/2026,Mua,${s},100,10.0,0,0`, `06/01/2026,Mua,${s},100,12.0,0,0`, `15/01/2026,Bán,${s},100,13.0,0,0`, `10/02/2026,Bán,${s},50,9.0,0,0`, `11/02/2026,Mua,${s},10,10.0,0,0`);
  const es = parse(HEAD + rows.join("\n")).rows.map(r => r.entry), rep = Ledger.replay(es), r = PerfMath.results(es, rep);
  assert.equal(es.length, 20);
  assert.equal(rep.AAA.qty, 60); assert.equal(rep.AAA.cost, 50 * 11000 + 100000);
  assert.deepEqual([r.realized, r.sells, r.wins, r.losses, r.winRate, r.avgWin, r.avgLoss], [400000, 8, 4, 4, 50, 200000, -100000]);
  assert.deepEqual(plain(r.months), [{ month: "2026-02", realized: -400000, dividends: 0, sells: 4 }, { month: "2026-01", realized: 800000, dividends: 0, sells: 4 }]);
  const none = PerfMath.results([es[0]], Ledger.replay([es[0]]));
  assert.deepEqual([none.winRate, none.avgWin, none.avgLoss, none.realized], [null, null, null, 0]);
});

test("versusIndex: same cash flows at the last close on or before each day; tickers that cannot be compared are listed", () => {
  const bar = (d, close) => ({ time: Date.parse(d + "T00:00:00Z") / 1000, close }), bars = [bar("2026-01-05", 1000), bar("2026-01-06", 1250), bar("2026-01-09", 2000)];
  const es = [E("2026-01-05", "BUY", "AAA", 100, 10), E("2026-01-08", "SELL", "AAA", 50, 20), E("", "OPEN", "BBB", 10, 10), E("2025-12-31", "BUY", "CCC", 10, 10), E("2026-01-05", "BUY", "DDD", 10, 10)];
  const r = PerfMath.versusIndex(es, Ledger.replay(es), bars, s => s === "DDD" ? 0 : 30);
  assert.deepEqual(plain([r.used, r.skipped]), [["AAA"], ["BBB", "CCC", "DDD"]]);
  // 1,000 units bought at 1,000; 1,000,000 taken out at 1,250 (= 800 units) → 200 units × 2,000 + 1,000,000 − 1,000,000.
  assert.deepEqual([r.paid, r.mine, r.index, r.asOf], [1000000, 1500000, 400000, "2026-01-09"]);
  assert.equal(PerfMath.versusIndex([es[2]], Ledger.replay([es[2]]), bars, () => 1).mine, undefined);
});

test("csv: one stray date does not flip an oldest-first file; newest-first files are flipped", () => {
  const syms = rows => parse(HEAD + rows.join("\n")).rows.map(r => r.entry.type).join();
  const buy = d => `${d},Mua,AAA,100,20,0,0`, sell = d => `${d},Bán,AAA,100,20,0,0`;
  assert.equal(syms([buy("05/03/2026"), sell("05/03/2026"), buy("06/03/2026"), buy("07/03/2026"), sell("01/01/2026")]), "BUY,SELL,BUY,BUY,SELL");
  assert.equal(syms([buy("07/03/2026"), sell("05/03/2026"), buy("05/03/2026")]), "BUY,SELL,BUY");
});

test("csv: a lone B follows the other letters of the file; alone it is refused, not guessed", () => {
  const types = ls => parse(HEAD + ls.map((l, i) => `0${i + 5}/01/2026,${l},FPT,100,70.5,0,0`).join("\n")).rows.map(r => r.err ? "err" : r.entry.type).join();
  assert.equal(types(["M", "B"]), "BUY,SELL");
  assert.equal(types(["B", "S"]), "BUY,SELL");
  assert.equal(types(["B", "B"]), "err,err");
  assert.equal(types(["M", "B", "S"]), "BUY,err,SELL");
});

test("type: dividends say cash or shares; a bare one is refused", () => {
  const cases = { "Cổ tức tiền": "DIV_CASH", "Cổ tức (tiền)": "DIV_CASH", "Cổ tức TM": "DIV_CASH", "Cổ tức bằng tiền mặt cho cổ phiếu": "DIV_CASH", "Cổ tức / thưởng CP": "DIV_STOCK", "Cổ tức bằng cổ phiếu": "DIV_STOCK", "Cổ phiếu thưởng": "DIV_STOCK", "Cổ tức": "", "Bán": "SELL" };
  for (const [s, v] of Object.entries(cases)) assert.equal(TradeInput.type(s), v, s);
});

test("csv: the right column wins when several headers look alike", () => {
  const first = t => { const r = parse(t).rows[0]; return r.err || [r.entry.date, r.entry.type, r.entry.price].join(); };
  assert.equal(first("Ngày,Giao dịch,Mã,SL,Giá\n05/01/2026,Mua,FPT,100,70.5"), "2026-01-05,BUY,70.5");
  assert.equal(first("Ngày,Loại,Mã,SL,Giá vốn,Giá bán\n05/01/2026,Bán,FPT,100,60,70.5"), "2026-01-05,SELL,70.5");
  assert.equal(first("Ngày thanh toán,Ngày giao dịch,Loại,Mã,SL,Giá\n07/01/2026,05/01/2026,Mua,FPT,100,70.5"), "2026-01-05,BUY,70.5");
  assert.equal(first("Ngày,Loại lệnh,Mua/Bán,Mã,SL,Giá\n05/01/2026,LO,Bán,FPT,100,70.5"), "2026-01-05,SELL,70.5");
});

test("charges: a rate typed without % is refused instead of becoming 0 đ", () => {
  assert.ok(Number.isNaN(TradeInput.charge("0,15", 1e6, 0.15)));
  assert.equal(TradeInput.charge("10522.5", 1e7, 0.15), 10523);
  assert.equal(TradeInput.charge("0", 1e7, 0.15), 0);
});

test("csv check: buys that an opening balance already covers are listed and can replace it", () => {
  const cur = [E("", "OPEN", "FPT", 1000, 60), E("2026-02-01", "SELL", "FPT", 200, 70), E("2026-01-01", "OPEN", "VNM", 10, 60)];
  const r = parse(HEAD + "05/01/2026,Mua,FPT,1000,60,0,0\n05/01/2026,Mua,VNM,10,60,0,0"), over = TradeCsv.overlaps(cur, r.rows);
  assert.deepEqual(plain(over.map(x => x.sym)), ["FPT"]);
  const c = TradeCsv.check(cur, r.rows, true, new Set(over.map(x => x.id)));
  assert.equal(c.breaks, false); assert.equal(c.entries.length, 2);
  const small = TradeCsv.check(cur, parse(HEAD + "05/01/2026,Mua,FPT,100,60,0,0").rows, true, new Set(over.map(x => x.id)));
  assert.equal(small.breaks, true);
});

test("CSV price unit: bond prices never decide it for the shares in the file", () => {
  const go = (...rows) => { const r = parse(HEAD + rows.map(([s, p]) => `05/01/2026,Mua,${s},100,"${p}",0,0`).join("\n")); return [r.unit, r.unsure, ...r.rows.map(x => x.entry.price)]; };
  assert.deepEqual(go(["ABC126003", "104657.534"], ["AAA", "95.5"]), ["k", false, 104657.534, 95.5]);
  assert.deepEqual(go(["ABC126003", "104657534"], ["AAA", "95500"]), ["d", false, 104657.534, 95.5]);
  assert.deepEqual(go(["ABC124001", "104.18"], ["ABC126003", "104657.534"]), ["k", false, 104.18, 104657.534]);
  assert.deepEqual(go(["ABC126003", "104657.534"]).slice(0, 2), ["d", true]);
  assert.deepEqual(go(["ABC124001", "104.187"]), ["d", false, 104.187]);
});
