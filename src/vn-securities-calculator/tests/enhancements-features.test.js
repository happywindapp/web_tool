// Unit tests for the enhancements: multi-profile, compare/saved/draft, calendar T+n, batch CSV,
// Bond (after-tax YTM, YTC, target net, amortizing), Equity (FIFO/rights, margin loan/UTTB, portfolio Rtt, DCA/sizing),
// Deriv (IV, CF/CTD, Beta hedge, SVG payoff), Fund (multi-lot FIFO, SIP), and FIN/FIX handoff payloads.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { read } = require("./load-vn-securities-calculator-modules.js");

function loadAll(opts = {}) {
  const store = new Map();
  if (opts.lang) store.set("web_tool.lang", opts.lang);
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const body = { querySelectorAll: () => [], matches: () => true, childNodes: [], hasAttribute: () => false };
  const ctx = vm.createContext({
    localStorage, console, structuredClone, TextEncoder, TextDecoder,
    CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URLSearchParams,
    document: { documentElement: {}, title: "", body, readyState: "complete", getElementById: () => null, querySelectorAll: () => [] },
    $: () => null,
    PhoneLayout: { show: () => {}, showLast: () => {} },
    history: { replaceState: () => {} },
    location: { href: "https://example.test/tools/vn-securities-calculator.html", pathname: "/tools/vn-securities-calculator.html", search: "", hash: "", protocol: "https:" },
  });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "js/i18n/en-bond-engine-strings.js",
    "js/i18n/en-enhancements-strings.js",
    "../data-workbench/js/core/share-link-codec.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
    "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js",
    "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    "js/app/pasted-table-cells-and-numbers.js",
    "js/bond/day-count-conventions.js",
    "js/bond/coupon-schedule.js",
    "js/bond/accrued-interest-and-price-yield.js",
    "js/bond/duration-convexity-and-floating.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/scenario-compare-and-saved-presets.js",
    "js/app/trading-calendar-and-export-tools.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
    "js/i18n/en-equity-strings.js",
    "js/equity/equity-fees-and-wac.js",
    "js/equity/equity-rights-limits-margin-dividend.js",
    "js/equity/equity-margin-cost-portfolio-dca.js",
    "js/i18n/en-derivatives-strings.js",
    "js/derivatives/futures-contracts-mtm-and-margin.js",
    "js/derivatives/futures-basis-expiry-and-fsp.js",
    "js/derivatives/covered-warrant-pricing-and-bsm.js",
    "js/derivatives/futures-cf-and-beta-hedge.js",
    "js/i18n/en-fund-strings.js",
    "js/fund/fund-nav-redemption-and-inav.js",
    "js/fund/fund-performance-and-repo.js",
    "js/fund/fund-fifo-and-sip.js",
    "../fin-message-workbench/js/ui/bond-calc-handoff-link.js",
    "../fix-message-parser/js/ui/bond-calc-handoff-link.js",
  ];
  vm.runInContext(
    files.map(read).join("\n;\n") +
      "\n;globalThis.__M = { SecProfile, SecTools, SecUtil, BondPricing, CouponSchedule, EquityFeesWac, EquityAdvanced, DerivCw, DerivAdvanced, FundAdvanced, FinBondCalcLink, FixBondCalcLink, DayCount };",
    ctx
  );
  return ctx.__M;
}

test("shell: multi-profile presets, compare A/B, saved JSON import/export, calendar lookup, batch CSV", () => {
  const M = loadAll({ lang: "vi" });
  const saved = M.SecProfile.saveNamedProfile("VIP Test", { brokerFeeRate: 0.0005 });
  assert.ok(saved && saved.id);
  assert.equal(M.SecProfile.applyProfile(saved.id).brokerFeeRate, 0.0005);
  assert.equal(M.SecProfile.deleteNamedProfile(saved.id), true);

  const rows = M.SecTools.buildCompareRows(
    [{ label: "Net", v: 100, d: 0, unit: "đ" }],
    [{ label: "Net", v: 120, d: 0, unit: "đ" }]
  );
  assert.equal(rows[0].delta, "+20 đ");
  assert.equal(rows[0].pct, "+20,00%");

  const { item: sc, error } = M.SecTools.saveScenario("Case 1", { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: {} }, "Bond");
  assert.equal(error, null);
  assert.ok(sc);
  const exported = M.SecTools.exportSavedJson();
  assert.equal(M.SecTools.deleteScenario(sc.id), true);
  assert.equal(M.SecTools.importSavedJson(exported).added, 1);

  const lk = M.SecUtil.lookupCalendar("13/02/2026", "13/02/2026", "27/02/2026", "24/06/2026");
  assert.equal(lk.tInfo.t1, "23/02/2026");
  assert.equal(lk.tInfo.t2, "24/02/2026");
  assert.equal(lk.recInfo.exDate, "23/06/2026");
  assert.equal(M.SecUtil.yearExpirySchedule(2026).length, 12);

  const eqBatch = M.SecUtil.batchEquity("AAA, BUY, HOSE, 1000, 35000, 15/06/2026\nAAA, SELL, HOSE, 1000, 38000, 22/06/2026", { brokerFeeRate: 0.0015 });
  assert.equal(eqBatch.errors.length, 0);
  assert.equal(eqBatch.rows.length, 2);
  assert.equal(eqBatch.totals.netFlow, 2852500);

  const bdBatch = M.SecUtil.batchBond("tprl, SELL, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3", { bondBrokerFeeRate: 0 });
  assert.equal(bdBatch.errors.length, 0);
  assert.equal(bdBatch.rows[0].exchFee, 55619);
  assert.equal(bdBatch.rows[0].tax, 1029986);
});

test("batch CSV: Excel tables, quoted cells and decimal commas give the same amounts in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadAll({ lang });
    for (const [line, qty, price] of [
      ["AAA\tBUY\tHOSE\t1,500\t35,000\t15/06/2026", 1500, 35000],
      ['AAA,BUY,HOSE,"1,500","35,000",15/06/2026', 1500, 35000],
      ["AAA, MUA, HSX, 1,500, 35,000, 15/06/2026", 1500, 35000],
      ["AAA;BUY;HOSE;1.500;35.250,5;2026-06-15", 1500, 35250.5],
      ["AAA\tMua\tHOSE\t1500\t35000\t15/06/2026 09:15:00", 1500, 35000],
    ]) {
      const r = M.SecUtil.batchEquity(line, { brokerFeeRate: 0.0015 });
      assert.deepEqual([...r.errors], [], `${lang} ${line}`);
      assert.deepEqual([r.rows[0].side, r.rows[0].qty, r.rows[0].price, r.rows[0].t2], ["BUY", qty, price, "17/06/2026"], `${lang} ${line}`);
    }
    const bond = M.SecUtil.batchBond("tprl\tSELL\t10\t100,000,000\t9.5\t2\t15/09/2028\t19/06/2026\t100,500,000\t3", { bondBrokerFeeRate: 0 });
    assert.deepEqual([...bond.errors], []);
    assert.deepEqual([bond.rows[0].exchFee, bond.rows[0].tax], [55619, 1029986]);
    const coupon = M.SecUtil.batchBond("tpcp;BUY;1000;100.000;6,5;1;15/06/2029;15/09/2026;101.250;1", { bondBrokerFeeRate: 0 });
    assert.equal(coupon.rows[0].dirty, 101250 + Math.round(100000 * 0.065 * 92 / 365), lang);
  }
});

test("batch CSV: a line it cannot read for sure becomes an error, never a guessed order", () => {
  const M = loadAll({ lang: "vi" });
  const eq = line => M.SecUtil.batchEquity(line, { brokerFeeRate: 0.0015 });
  const usDate = eq("AAA, BUY, HOSE, 1000, 35000, 06/15/2026");
  assert.equal(usDate.errors.length, 0);
  assert.equal(usDate.rows[0].t2, "17/06/2026");
  assert.match(usDate.notes.join(" "), /tháng\/ngày/);
  for (const [line, why] of [
    ["AAA,BUY,HOSE,1,500,35,000,15/06/2026", /không rõ/],
    ["AAA, HOLD, HOSE, 1000, 35000", /chiều/],
    ["SELL, MBB, HOSE, 1000, 35000", /chiều/],
    ["AAA, B, HOSE, 1000, 35000", /có thể là Buy/],
    ["AAA, BUY, NYSE, 1000, 35000", /sàn/],
    ["AAA, BUY, HOSE, 1000, 35000, 06/31/2026", /ngày/],
    ["AAA, BUY, HOSE, 1000.5, 35000", /không hợp lệ/],
  ]) {
    const r = eq(line);
    assert.equal(r.rows.length, 0, line);
    assert.match(r.errors[0], why, line);
  }
  assert.equal(eq("AAA, BA\u0301N, HOSE, 1000, 35000").rows[0].side, "SELL", "decomposed accents (macOS) still mean sell");
  assert.equal(eq("AAA, SELL, ETF, 1000, 38000").rows[0].exchFee, 6840);
  assert.equal(eq("AAA, BUY, , 1000, 35000").rows[0].exchFee, 9450);
  const bd = line => M.SecUtil.batchBond(line, { bondBrokerFeeRate: 0 });
  assert.match(bd("abc, SELL, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3").errors[0], /loại/);
  assert.match(bd("toString, SELL, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3").errors[0], /loại/);
  assert.match(bd("tprl, X, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3").errors[0], /chiều/);
  assert.equal(bd("tprl, SELL, 10, 100000000, 9.5, 5, 15/09/2028, 19/06/2026, 100500000, 3").rows.length, 0, "coupon frequency 5 is not silently read as 2");
});

test("batch CSV: a lone B is Buy in a B/S column and Bán in an M/B column", () => {
  const M = loadAll({ lang: "vi" });
  const sides = r => [...r.rows].map(x => x.side);
  const eq = (a, b) => M.SecUtil.batchEquity(`AAA;${a};HOSE;1000;35000\nAAA;${b};HOSE;1000;38000`, { brokerFeeRate: 0.0015 });
  const bond = (a, b) => M.SecUtil.batchBond([a, b].map(s => `tprl;${s};10;100000000;9,5;2;15/09/2028;19/06/2026;100500000;3`).join("\n"), { bondBrokerFeeRate: 0 });
  for (const [buy, sell] of [["B", "S"], ["M", "B"], ["MUA", "B"], ["Mua", "Bán"]]) {
    assert.deepEqual(sides(eq(buy, sell)), ["BUY", "SELL"], `${buy}/${sell}`);
    assert.deepEqual(sides(bond(buy, sell)), ["BUY", "SELL"], `${buy}/${sell}`);
  }
  assert.equal(eq("M", "B").totals.tax, 38000);
});

test("one stock order costs the same in the single-trade calculator and in the batch, whatever the broker package", () => {
  const M = loadAll({ lang: "vi" });
  for (const brokerFeeRate of [0, 0.0001, 0.00018, 0.00027, 0.0015])
    for (const market of ["HOSE", "HNX", "UPCOM", "ETF_CW"])
      for (const mode of ["buy", "sell"]) {
        const one = M.EquityFeesWac.tradeFee({ mode, market, quantity: 1000, buyPrice: 38000, sellPrice: 38000, brokerFeeRate });
        const many = M.SecUtil.batchEquity(`AAA, ${mode}, ${market}, 1000, 38000`, { brokerFeeRate });
        assert.equal(one.value[mode].net, many.rows[0].net, `${brokerFeeRate} ${market} ${mode}`);
      }
});

test("batch CSV: bond fees add the exchange fee on top, prices per 100 keep decimals, and a note says how a number was read", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadAll({ lang }), bond = (line, bondBrokerFeeRate) => M.SecUtil.batchBond(line, { bondBrokerFeeRate }).rows[0];
    const line = "tprl, SELL, 10, 100000000, 9.5, 2, 15/09/2028, 19/06/2026, 100500000, 3";
    assert.equal(bond(line, 0).gross, 1029986300, lang);
    assert.equal(bond(line, 0.0002).totalFee, 205997 + 55619, "0.02% broker fee plus 0.0054% exchange fee");
    const per100 = bond("tpcp;BUY;1000;100;6,5;1;15/06/2029;15/09/2026;101,250;1", 0);
    assert.equal(Math.round((per100.dirty - per100.ai) * 1000) / 1000, 101.25, lang);
    assert.equal(bond(line + ", khớp 1 phần", 0).gross, 1029986300, "a note after the last column is ignored");
  }
  const notes = lang => [...loadAll({ lang }).SecUtil.batchEquity("AAA\tBUY\tHOSE\t1,500\t35,000\t15/06/2026", { brokerFeeRate: 0.0015 }).notes];
  assert.match(notes("vi").join(" "), /“1,500” là 1\.500/);
  assert.equal(notes("en").length, 0);
});

test("pasted Excel tables: portfolio margin, CTD list and fund lots read 35,000 as thousands in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadAll({ lang });
    const port = M.EquityAdvanced.portfolioMargin({ holdingsText: "Mã\tKL\tGiá\tTỷ lệ\tGiá chặn\nAAA\t5,000\t32,000\t50\t30,000\nBBB\t3,000\t54,000\t40%", cashBalance: 0, debt: 100000000 });
    assert.equal(port.error, null);
    assert.equal(port.value.totalMv, 322000000);
    assert.equal(port.value.totalLoanVal, 5000 * 30000 * 0.5 + 3000 * 54000 * 0.4);
    assert.equal(M.EquityAdvanced.portfolioMargin({ holdingsText: "KLB, 1000, 20000, 30", cashBalance: 0, debt: 1e6 }).value.totalMv, 20000000, "a ticker is not mistaken for the header");
    const held = holdingsText => { const r = M.EquityAdvanced.portfolioMargin({ holdingsText, cashBalance: 0, debt: 1e8 }); return r.error ? "?" : [...r.value.items].map(x => [x.qty, x.price, x.loanRatio, x.cap]); };
    assert.deepEqual(held("AAA\t5000\t32000\t50\t30000đ"), [[5000, 32000, 0.5, 30000]], lang);
    for (const cap of ["30000xyz", "#N/A", "-30000", "17/06/2026"]) assert.equal(held(`AAA\t5000\t32000\t50\t${cap}`), "?", `${lang} ${cap}: an unreadable cap price is not dropped`);
    assert.equal(held("AAA,5000,32000,45,5"), "?", "45,5 may be the ratio, so 5 is not taken as the cap price");
    assert.deepEqual(held("AAA, 5000, 32000, 45,0\nBBB,1.000,132.000,50,120.000"), [[5000, 32000, 0.45, null], [1000, 132000, 0.5, 120000]], lang);

    const ctd = bondsText => M.DerivAdvanced.ctdComparison({ futuresPrice: 105500, notionalYield: 0.05, repoRate: 0.04, daysToDelivery: 45, bondsText });
    const plain = ctd("GB05A, 5.5, 4.8, 109800\nGB05B, 4.5, 5.2, 103200"), excel = ctd("GB05A\t5.5\t4.8\t109,800\nGB05B\t4.5\t5.2\t103,200");
    assert.deepEqual([excel.value.ctd.code, excel.value.ctd.netBasis], [plain.value.ctd.code, plain.value.ctd.netBasis]);
    assert.deepEqual([...ctd("GB05A, 5,125, 4,875, 109 800,5").value.rows].map(r => [r.yrs, r.clean]), [[4.875, 109800.5]], lang);
    assert.ok(ctd("GB05A\t5.5\t15/06/2031\t109800").error, "a maturity date is not a number of years");

    const lots = lotsText => M.FundAdvanced.fifoRedemption({ sellDate: "03/08/2026", sellNav: 29500, sellUnits: 5000, lotsText, feeTiersText: "180, 2\n365, 1,5\n+, 0", taxRule: "auto2y", taxRate: 0.001 });
    assert.equal(lots("10/01/2024\t6,000\t21,000").value.totPnl, lots("10/01/2024, 6000, 21000").value.totPnl);
    assert.equal(lots("10/01/2024, 6 000,55, 21 123,45").value.remUnits.toFixed(2), "1000.55", lang);
  }
});

test("bond: after-tax YTM, target net reverse solve, and amortizing cashflows WAL", () => {
  const M = loadAll({ lang: "vi" });
  const base = {
    par: 100000, redemption: 100000, rate: 0.08, frequency: 2, basis: 1,
    settlement: M.DayCount.toJd("15/09/2026"), maturity: M.DayCount.toJd("15/03/2028"),
  };
  const pre = M.BondPricing.yieldFromPrice({ ...base, price: 100000, priceType: "clean" });
  const post = M.BondPricing.afterTaxYield({ ...base, price: 100000, priceType: "clean", couponTaxRate: 0.05 });
  assert.ok(post.value < pre.value);

  const rev = M.BondPricing.solveFromTargetNet({
    par: 100000000, rate: 0.095, frequency: 2, basis: 3,
    maturity: M.DayCount.toJd("15/09/2028"), settlement: M.DayCount.toJd("19/06/2026"),
    targetNet: 1028900695, quantity: 10, side: "sell", bondType: "tprl", brokerFeeRate: 0,
  });
  assert.equal(rev.error, null);
  assert.ok(Math.abs(rev.value.cleanPerBond - 100500000) <= 2);

  const ci = M.CouponSchedule.coupInfo({
    settlement: M.DayCount.toJd("01/01/2026"), maturity: M.DayCount.toJd("01/01/2028"), frequency: 2, basis: 1,
  });
  const am = M.BondPricing.amortizingCashflows(ci.value, 0.08, 100000, [25, 25, 25, 25], 2);
  assert.equal(am.error, null);
  assert.ok(Math.abs(am.value.wal - 1.25) < 0.01);
});

test("equity: FIFO/rights WAC, UTTB across Tet, margin loan, portfolio Rtt, DCA & position sizing", () => {
  const M = loadAll({ lang: "vi" });
  const fifo = M.EquityFeesWac.wacAndPnl({
    costMethod: "fifo", brokerFeeRate: 0.0015, sellTaxRate: 0.001,
    tradesText: "01/03/2026, BUY, 1000, 20000\n10/03/2026, BUY, 1000, 30000\n15/03/2026, DIV_CASH, 0, 1000\n20/03/2026, SELL, 1000, 25000",
  });
  assert.equal(fifo.error, null);
  assert.equal(fifo.value.totalDividends, 1900000);
  assert.ok(fifo.value.realizedPnl > 1900000);

  const adv = M.EquityAdvanced.marginLoanAndAdvance({
    mode: "advance", advanceAmount: 100000000, sellDate: "13/02/2026", tPlus: 2, advanceRate: 0.12, minFee: 50000, dayBasis: 365,
  });
  assert.equal(adv.value.days, 11);

  const port = M.EquityAdvanced.portfolioMargin({
    holdingsText: "AAA, 5000, 32000, 50, 35000\nBBB, 3000, 54000, 40, 50000",
    cashBalance: 20000000, debt: 100000000, callRtt: 0.85, forceRtt: 0.8,
  });
  assert.equal(port.error, null);
  assert.equal(port.value.status, "safe");

  const dca = M.EquityAdvanced.dcaAndPositionSizing({
    mode: "dca", heldQty: 2000, avgPrice: 36000, currentPrice: 28000, targetAvg: 31000, brokerFeeRate: 0.0015,
  });
  assert.equal(dca.error, null);
  assert.equal(dca.value.lotQty % 100, 0);

  const sz = M.EquityAdvanced.dcaAndPositionSizing({
    mode: "sizing", nav: 500000000, riskPct: 0.02, entryPrice: 35000, stopLoss: 32500, brokerFeeRate: 0.0015,
  });
  assert.equal(sz.error, null);
  assert.equal(sz.value.lotQty % 100, 0);
});

test("deriv: BSM implied volatility, Theta matrix, CF/CTD, Beta hedge, SVG payoff", () => {
  const M = loadAll({ lang: "vi" });
  const bsm = M.DerivCw.bsmValuation({
    type: "call", s0: 92500, strike: 100000, ratio: 4, r: 0.12, sigma: 0.523,
    timeMode: "months", months: 1, q: 0, marketCwPrice: 770.52,
  });
  assert.equal(bsm.error, null);
  assert.ok(Math.abs(bsm.value.impliedVol - 0.523) < 0.005, `got IV=${bsm.value.impliedVol}`);
  assert.ok(bsm.value.thetaMatrix.days.length >= 2);

  const ctd = M.DerivAdvanced.ctdComparison({
    futuresPrice: 105500, notionalYield: 0.05, repoRate: 0.04, daysToDelivery: 45,
    bondsText: "GB05A, 5.5, 4.8, 109800\nGB05B, 4.5, 5.2, 103200",
  });
  assert.equal(ctd.error, null);
  assert.equal(ctd.value.rows.length, 2);

  const bh = M.DerivAdvanced.betaHedge({
    contract: "VN30F", portfolioValue: 2000000000, portfolioBeta: 1.3, targetBeta: 0, futuresPrice: 1300, imRate: 0.17,
  });
  assert.equal(bh.value.action, "SHORT");
  assert.equal(bh.value.absContracts, 20);

  const svg = M.DerivAdvanced.buildPayoffSvg({ points: [{ x: 40000, y: -2000 }, { x: 60000, y: 0 }, { x: 70000, y: 2000 }], breakevenX: 60000, xLabel: "S", yLabel: "P/L" });
  assert.ok(svg.startsWith("<svg") && svg.includes("<polyline"));
});

test("fund: multi-lot FIFO redemption with 2-year ND 253 exemption and SIP simulation", () => {
  const M = loadAll({ lang: "vi" });
  const fifo = M.FundAdvanced.fifoRedemption({
    sellDate: "03/08/2026", sellNav: 29500, sellUnits: 4000,
    lotsText: "10/01/2024, 3000, 21000\n10/03/2026, 2000, 27000",
    feeTiersText: "180, 2.0\n365, 1.5\n730, 0.5\n+, 0",
    taxRule: "auto2y", taxRate: 0.001,
  });
  assert.equal(fifo.error, null);
  assert.equal(fifo.value.exemptUnits, 3000);
  assert.equal(fifo.value.rows.length, 2);
  assert.equal(fifo.value.rows[0].tax, 0);
  assert.ok(fifo.value.rows[1].tax > 0);

  const sip = M.FundAdvanced.sipSimulation({
    monthlyAmount: 5000000, years: 10, expectedReturn: 0.11, mgmtFeeRate: 0.015, subFeeRate: 0.005, startNav: 10000, taxRule: "auto2y",
  });
  assert.equal(sip.error, null);
  assert.equal(sip.value.yearRows.length, 10);
  assert.ok(sip.value.finalNet > sip.value.totalContrib);
});

test("cross-tool handoff: FIN MT543 and FIX 35=8 build valid bond-settlement payloads", () => {
  const M = loadAll({ lang: "vi" });
  const finP = M.FinBondCalcLink.payload(
    {
      kind: "mt",
      fields: [
        { tag: "35B", qual: "", value: "VN0TD2500010" },
        { tag: "36B", qual: "SETT", value: ":SETT//UNIT/10" },
        { tag: "90B", qual: "DEAL", value: ":DEAL//ACTU/VND100500000" },
        { tag: "98A", qual: "SETT", value: ":SETT//20260619" },
      ],
    },
    { head: "543" }
  );
  assert.equal(finP.tab, "bond");
  assert.equal(finP.calc, "bond-settlement");
  assert.equal(finP.inputs.side, "sell");
  assert.equal(finP.inputs.quantity, 10);
  assert.equal(finP.inputs.settlement, "19/06/2026");

  const map = new Map([["54", "2"], ["32", "10"], ["31", "100500000"], ["64", "20260619"], ["55", "TD2530001"]]);
  const fixP = M.FixBondCalcLink.payload({ type: "8", get: k => map.get(k) || "" });
  assert.equal(fixP.tab, "bond");
  assert.equal(fixP.calc, "bond-settlement");
  assert.equal(fixP.inputs.side, "sell");
  assert.equal(fixP.inputs.bondType, "tpcp");
  assert.equal(fixP.inputs.quantity, 10);
});
