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

  const sc = M.SecTools.saveScenario("Case 1", { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: {} }, "Bond");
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
