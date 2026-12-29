// Tests for Phase 09 (eq-portfolio-pnl): 3-symbol parity vs single wacAndPnl (WAC/FIFO, VI/EN), cross-tool parity vs Stock Price Board Ledger.replay, price units, totals, oversold isolation, privacy, and 5,000-trade speed.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadModules, read } = require("./load-vn-securities-calculator-modules.js");

function loadStockBoardLedger() {
  const ctx = vm.createContext({ console, Math, Date, Number, String, Array, Object, Set, Map });
  const files = [
    "../vn-stock-price-board/js/model/watchlist-symbol-parser.js",
    "../vn-stock-price-board/js/model/trade-ledger-replay.js",
    "../vn-stock-price-board/js/model/trade-input-parser.js",
    "../vn-stock-price-board/js/model/trade-csv-import.js",
  ];
  vm.runInContext(files.map(read).join("\n;\n") + "\n;globalThis.__L = { Ledger, TradeCsv, TradeInput };", ctx);
  return ctx.__L;
}

const near = (a, b, tol = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}`);

test("3-symbol mixed-order statement matches 3 single eq-wac-pnl runs in WAC and FIFO (VI & EN)", () => {
  const trades = [
    ["AAA", "02/03/2026", "BUY", 1000, 20000],
    ["BBB", "03/03/2026", "BUY", 2000, 30000],
    ["AAA", "10/03/2026", "BUY", 2000, 23000],
    ["CCC", "11/03/2026", "BUY", 1500, 15000],
    ["BBB", "15/03/2026", "DIV_CASH", 2000, 1500],
    ["CCC", "18/03/2026", "DIV_STOCK", 300, 0],
    ["AAA", "25/03/2026", "SELL", 1500, 25000],
    ["BBB", "26/03/2026", "SELL", 1000, 32000],
    ["CCC", "28/03/2026", "SELL", 500, 17000],
  ];
  const mixed = [
    trades[8], trades[4], trades[0], trades[6], trades[2], trades[7], trades[1], trades[5], trades[3],
  ];
  const stmt = [
    "Ngày GD,Loại,Mã,Số CP,Giá",
    ...mixed.map(([s, d, t, q, p]) => `${d},${t},${s},${q},${p}`),
  ].join("\n");
  const prices = { AAA: 26000, BBB: 33500, CCC: 16500 };

  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    for (const method of ["wac", "fifo"]) {
      const port = M.PortfolioPnl.compute({
        statementText: stmt,
        marketPricesText: "AAA; 26000\nBBB; 33500\nCCC; 16500",
        priceUnit: "auto",
        costMethod: method,
        brokerFeeRate: 0.0015,
        sellTaxRate: 0.001,
        divTaxRate: 0.05,
      });
      assert.equal(port.error, null, `${lang}/${method}: ${port.error}`);
      assert.equal(port.value.priceUnit, "d");
      assert.equal(port.value.symbols.length, 3);

      let sumRealized = 0, sumDiv = 0, sumUnreal = 0, sumCost = 0, sumFees = 0, sumTaxes = 0;
      for (const sym of ["AAA", "BBB", "CCC"]) {
        const singleText = trades
          .filter(x => x[0] === sym)
          .map(([, d, t, q, p]) => `${d}, ${t}, ${q}, ${p}`)
          .join("\n");
        const one = M.EquityFeesWac.wacAndPnl({
          tradesText: singleText,
          brokerFeeRate: 0.0015,
          sellTaxRate: 0.001,
          divTaxRate: 0.05,
          marketPrice: prices[sym],
          costMethod: method,
        });
        assert.equal(one.error, null, `${sym}: ${one.error}`);
        const got = port.value.symbols.find(x => x.sym === sym);
        assert.ok(got);
        assert.equal(got.holdQty, one.value.holdQty, `${lang}/${method}/${sym} holdQty`);
        near(got.totalCost, one.value.totalCost, 1e-6, `${lang}/${method}/${sym} totalCost`);
        near(got.wac, one.value.wac, 1e-6, `${lang}/${method}/${sym} wac`);
        near(got.realizedAll, one.value.realizedPnl, 1e-6, `${lang}/${method}/${sym} realizedAll`);
        near(got.dividends, one.value.totalDividends, 1e-6, `${lang}/${method}/${sym} dividends`);
        near(got.unrealized, one.value.unrealizedPnl, 1e-6, `${lang}/${method}/${sym} unrealized`);
        near(got.totalPnl, one.value.totalPnl, 1e-6, `${lang}/${method}/${sym} totalPnl`);
        assert.equal(got.fees, one.value.totalFees, `${lang}/${method}/${sym} fees`);
        assert.equal(got.taxes, one.value.totalTaxes, `${lang}/${method}/${sym} taxes`);
        sumRealized += got.realizedTrades;
        sumDiv += got.dividends;
        sumUnreal += got.unrealized;
        sumCost += got.totalCost;
        sumFees += got.fees;
        sumTaxes += got.taxes;
      }

      const tot = port.value.totals;
      near(tot.realizedTrades, sumRealized, 1e-6, "totals.realizedTrades");
      near(tot.dividends, sumDiv, 1e-6, "totals.dividends");
      near(tot.unrealized, sumUnreal, 1e-6, "totals.unrealized");
      near(tot.cost, sumCost, 1e-6, "totals.cost");
      near(tot.totalPnl, sumRealized + sumDiv + sumUnreal, 1e-6, "totals.totalPnl");
      assert.equal(tot.fees, sumFees, "totals.fees");
      assert.equal(tot.taxes, sumTaxes, "totals.taxes");
      near(port.value.monthly.reduce((a, b) => a + b.total, 0), tot.realizedAll, 1e-6, "monthly sum");
      near(port.value.yearly.reduce((a, b) => a + b.total, 0), tot.realizedAll, 1e-6, "yearly sum");
    }
  }
});

test("Cross-tool parity: Stock Price Board CSV matches Ledger.replay, differing only on 5% stock-dividend tax", () => {
  const { Ledger, TradeCsv } = loadStockBoardLedger();
  // Same-day corporate actions + trades verify RANK ordering; DDD tests selling below par (8,000 < 10,000).
  const entries = [
    { id: "e001", sym: "AAA", date: "", type: "OPEN", qty: 1000, price: 20, fee: 0, tax: 0 },
    { id: "e002", sym: "AAA", date: "2026-01-15", type: "BUY", qty: 1000, price: 24, fee: 36000, tax: 0 },
    { id: "e003", sym: "AAA", date: "2026-02-05", type: "DIV_STOCK", qty: 200, price: 0, fee: 0, tax: 0 },
    { id: "e004", sym: "AAA", date: "2026-02-05", type: "SELL", qty: 500, price: 28, fee: 21000, tax: 14000 },
    { id: "e005", sym: "BBB", date: "2026-01-20", type: "BUY", qty: 2000, price: 30, fee: 90000, tax: 0 },
    { id: "e006", sym: "BBB", date: "2026-02-10", type: "DIV_CASH", qty: 2000, price: 1.5, fee: 0, tax: 150000 },
    { id: "e007", sym: "BBB", date: "2026-02-10", type: "RIGHTS", qty: 1000, price: 12, fee: 0, tax: 0 },
    { id: "e008", sym: "BBB", date: "2026-03-25", type: "SELL", qty: 1000, price: 33, fee: 49500, tax: 33000 },
    { id: "e009", sym: "DDD", date: "2026-01-10", type: "BUY", qty: 1000, price: 9, fee: 13500, tax: 0 },
    { id: "e010", sym: "DDD", date: "2026-02-15", type: "DIV_STOCK", qty: 100, price: 0, fee: 0, tax: 0 },
    { id: "e011", sym: "DDD", date: "2026-03-10", type: "SELL", qty: 300, price: 8, fee: 3600, tax: 2400 },
  ];

  const ledger = Ledger.replay(entries);
  const viLabels = {
    OPEN: "Số dư đầu", BUY: "Mua", SELL: "Bán",
    DIV_CASH: "Cổ tức tiền / coupon", DIV_STOCK: "Cổ tức / thưởng CP", RIGHTS: "Quyền mua",
  };
  const enLabels = {
    OPEN: "Opening balance", BUY: "Buy", SELL: "Sell",
    DIV_CASH: "Cash dividend / coupon", DIV_STOCK: "Stock dividend / bonus", RIGHTS: "Rights issue",
  };

  for (const [lang, headers, mapLabel] of [
    ["vi", ["Ngày GD", "Loại", "Mã", "Số lượng", "Giá (nghìn đ)", "Phí (đ)", "Thuế (đ)"], t => viLabels[t]],
    ["en", ["Trade date", "Type", "Ticker", "Quantity", "Price (thousand VND)", "Fee (VND)", "Tax (VND)"], t => enLabels[t]],
  ]) {
    const csv = TradeCsv.build(entries, headers, mapLabel);
    const M = loadModules({ tabs: true, lang });
    const res = M.PortfolioPnl.compute({
      statementText: csv,
      marketPricesText: "",
      priceUnit: "auto",
      costMethod: "wac",
      brokerFeeRate: 0.0015,
      sellTaxRate: 0.001,
      divTaxRate: 0.05,
    });
    assert.equal(res.error, null, `${lang}: ${res.error}`);
    assert.equal(res.value.priceUnit, "k");

    // AAA: 200 dividend shares sold @ 28,000 (>= par 10,000) -> extra 5% * 10,000 * 200 = 100,000 VND
    const aaa = res.value.symbols.find(s => s.sym === "AAA");
    assert.equal(aaa.holdQty, ledger.AAA.qty);
    near(aaa.totalCost, ledger.AAA.cost, 1e-6);
    near(aaa.wac, ledger.AAA.avgCost * 1000, 1e-6);
    assert.equal(aaa.fees, ledger.AAA.fees);
    assert.equal(aaa.divStockTax, 100000);
    assert.equal(aaa.taxes, ledger.AAA.taxes + 100000);
    near(aaa.realizedTrades, ledger.AAA.realized - 100000, 1e-6);

    // BBB: no stock-dividend sale -> EXACT 0 VND match on every metric
    const bbb = res.value.symbols.find(s => s.sym === "BBB");
    assert.equal(bbb.holdQty, ledger.BBB.qty);
    near(bbb.totalCost, ledger.BBB.cost, 1e-6);
    near(bbb.wac, ledger.BBB.avgCost * 1000, 1e-6);
    assert.equal(bbb.fees, ledger.BBB.fees);
    assert.equal(bbb.taxes, ledger.BBB.taxes);
    assert.equal(bbb.divStockTax, 0);
    near(bbb.dividends, ledger.BBB.dividends, 1e-6);
    near(bbb.realizedTrades, ledger.BBB.realized, 1e-6);

    // DDD: 100 dividend shares sold @ 8,000 (< par 10,000) -> extra 5% * 8,000 * 100 = 40,000 VND
    const ddd = res.value.symbols.find(s => s.sym === "DDD");
    assert.equal(ddd.holdQty, ledger.DDD.qty);
    near(ddd.totalCost, ledger.DDD.cost, 1e-6);
    near(ddd.wac, ledger.DDD.avgCost * 1000, 1e-6);
    assert.equal(ddd.fees, ledger.DDD.fees);
    assert.equal(ddd.divStockTax, 40000);
    assert.equal(ddd.taxes, ledger.DDD.taxes + 40000);
    near(ddd.realizedTrades, ledger.DDD.realized - 40000, 1e-6);

    assert.ok(res.warnings.some(w => /5%|100[.,]000/.test(w)), `${lang}: missing 5% dividend tax note`);
  }
});

test("Stock-dividend sale with 5% already included in Tax does not double-count", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const csv = [
    "Ngày GD,Loại,Mã,Số CP,Giá,Phí,Thuế",
    "01/02/2026,Mua,AAA,1000,20000,30000,0",
    "05/02/2026,Cổ tức CP,AAA,100,0,0,0",
    "10/02/2026,Bán,AAA,1000,38000,57000,88000", // 38,000 (0.1%) + 50,000 (5% * 10,000 * 100)
  ].join("\n");
  const res = M.PortfolioPnl.compute({ statementText: csv, priceUnit: "d", brokerFeeRate: 0.0015 });
  assert.equal(res.error, null);
  const aaa = res.value.symbols[0];
  assert.equal(aaa.taxes, 88000);
  assert.equal(aaa.divStockTax, 50000);
  assert.ok(!res.warnings.some(w => w.includes("chưa gồm thuế")));
});

test("Price unit auto-detection, oversold isolation, missing prices, and header unit override", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  // No unit in header, all prices < 1000 -> auto thousand VND with note
  const autoK = M.PortfolioPnl.compute({
    statementText: "Ngày,Loại,Mã,KL,Giá\n02/03/2026,MUA,AAA,1000,25.5\n10/03/2026,BÁN,AAA,500,28",
    priceUnit: "auto",
    brokerFeeRate: 0.0015,
  });
  assert.equal(autoK.error, null);
  assert.equal(autoK.value.priceUnit, "k");
  assert.ok(autoK.warnings.some(w => w.includes("nghìn đồng")));
  assert.equal(autoK.value.symbols[0].holdQty, 500);
  near(autoK.value.symbols[0].totalCost, 12769125, 1e-6);

  // Oversold symbol is isolated; other symbol still computes; missing price noted
  const iso = M.PortfolioPnl.compute({
    statementText: "Ngày,Loại,Mã,KL,Giá\n02/03/2026,BUY,AAA,1000,20000\n03/03/2026,SELL,BAD,500,15000",
    marketPricesText: "",
    priceUnit: "d",
    brokerFeeRate: 0.0015,
  });
  assert.equal(iso.error, null);
  assert.equal(iso.value.symbols.length, 1);
  assert.equal(iso.value.symbols[0].sym, "AAA");
  assert.equal(iso.value.symbolErrors.length, 1);
  assert.equal(iso.value.symbolErrors[0].sym, "BAD");
  assert.deepEqual([...iso.value.missingPrices], ["AAA"]);
  assert.equal(iso.value.totals.unrealized, null);

  // Header unit overrides 3-decimal bond-like price
  const bondK = M.PortfolioPnl.compute({
    statementText: "Ngày GD,Loại,Mã,Số CP,Giá (nghìn đ),Phí (đ),Thuế (đ)\n02/03/2026,Mua,AAA,10,104.657,0,0",
    priceUnit: "auto",
    brokerFeeRate: 0.0015,
  });
  assert.equal(bondK.error, null);
  assert.equal(bondK.value.priceUnit, "k");
  near(bondK.value.symbols[0].totalCost, 1046570, 1e-6);
});

test("5,000 trades compute under 1 second and >5,000 trades fail clearly", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const lines = ["Ngày GD,Loại,Mã,Số lượng,Giá (nghìn đ),Phí (đ),Thuế (đ)"];
  for (let i = 0; i < 5000; i++) {
    const sym = "S" + String(i % 20).padStart(2, "0");
    const day = String((i % 28) + 1).padStart(2, "0");
    const mon = String(((Math.floor(i / 28)) % 12) + 1).padStart(2, "0");
    const isBuy = Math.floor(i / 20) % 2 === 0;
    lines.push(`${day}/${mon}/2026,${isBuy ? "Mua" : "Bán"},${sym},100,${20 + (i % 15)},3000,${isBuy ? 0 : 2000}`);
  }
  const t0 = performance.now();
  const res = M.PortfolioPnl.compute({
    statementText: lines.join("\n"),
    priceUnit: "auto",
    brokerFeeRate: 0.0015,
  }, { skipSteps: true });
  const elapsed = performance.now() - t0;
  console.log(`PortfolioPnl 5,000 trades: ${elapsed.toFixed(1)} ms`);
  assert.equal(res.error, null, res.error);
  assert.equal(res.value.totals.tradeCount, 5000);
  assert.ok(elapsed < 1000, `Expected < 1000 ms, took ${elapsed.toFixed(1)} ms`);

  lines.push("01/01/2027,Mua,S00,100,25,3750,0");
  const over = M.PortfolioPnl.compute({ statementText: lines.join("\n") });
  assert.ok(over.error && over.error.includes("5.000"));
});

test("eq-portfolio-pnl spec enforces noDraft, shareWarn, and demo loads cleanly in VI/EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    const tab = M.SecApp.tabs().find(t => t.id === "equity");
    const spec = tab.calcs.find(c => c.id === "eq-portfolio-pnl");
    assert.ok(spec, "eq-portfolio-pnl spec registered");
    assert.equal(spec.noDraft, true);
    assert.ok(spec.shareWarn && spec.shareWarn.length > 10);
    const d = M.SecApp.loadDemo("eq-portfolio-pnl");
    assert.ok(d && d.calc === "eq-portfolio-pnl");
    const res = M.CalcRunner.run(spec, M.SecApp.snapshot().inputs, { tab, profile: M.SecProfile.get(), app: M.SecApp });
    assert.equal(res.errors.length, 0, `${lang}: ${res.errors.join("; ")}`);
    assert.equal(res.extra.symbols.length, 3);
  }
});
