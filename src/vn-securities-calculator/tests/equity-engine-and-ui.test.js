// Unit tests for Phase 05 Equities tab: benchmarks E-01..E-06, VN number parsing, T+2 holiday calendar, SecProfile shareIncludeCfg privacy, error demos, CSV, EN i18n, and global const safety.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { root, read } = require("./load-vn-securities-calculator-modules.js");

const EQUITY_FILES = [
  "js/i18n/en-equity-strings.js",
  "js/i18n/en-enhancements-strings.js",
  "js/equity/equity-fees-and-wac.js",
  "js/equity/equity-rights-limits-margin-dividend.js",
  "js/equity/equity-margin-cost-portfolio-dca.js",
  "js/ui/equity-form-and-csv.js",
  "js/ui/equity-calc-specs-trading.js",
  "js/ui/equity-calc-specs-market.js",
  "js/ui/equity-calc-specs-advanced.js",
  "js/ui/equity-tab-register.js",
];

function loadWithEquityTab(opts = {}) {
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
  const baseFiles = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "../data-workbench/js/core/share-link-codec.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
    "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js",
    "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
    ...EQUITY_FILES,
  ];
  vm.runInContext(
    baseFiles.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, T, ShareCodec, Num, Calc, PriceRule, TradingDays, SecApp, SecProfile, EquityFeesWac, EquityActions, EquityAdvanced, EquityForm, EquityCalcsTrading, EquityCalcsMarket, EquityCalcsAdvanced };",
    ctx
  );
  return { ...ctx.__M, store };
}

const near = (a, b, tol = 1e-4, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b}`);

test("equity tab registers all 6 calcs and 6 demos standalone while preserving 4-tab order", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  assert.deepEqual([...M.SecApp.tabs().map(t => t.id)], ["bond", "equity", "deriv", "fund"]);
  const eq = M.SecApp.tabs()[1];
  assert.deepEqual(
    [...eq.calcs.map(c => c.id)],
    ["eq-trade-fee", "eq-wac-pnl", "eq-ex-rights", "eq-price-limits", "eq-margin", "eq-margin-cost", "eq-margin-portfolio", "eq-dca-sizing", "eq-dividend"]
  );
  assert.equal(eq.demos.length, 8);
  for (const k of ["eq-trade-fee", "eq-wac-pnl", "eq-ex-rights", "eq-margin-call", "eq-dividend-cash", "eq-bad-tick", "eq-uttb-tet", "eq-portfolio-rtt"]) {
    assert.ok(eq.demos.some(d => d.key === k), `missing demo ${k}`);
  }
});

test("E-01: HOSE buy/sell round-trip fees, exchange fee portion, tax, net P&L, and T+2 across Tet", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const r = M.EquityFeesWac.tradeFee({
    mode: "roundtrip", market: "HOSE", quantity: 1000, buyPrice: 35000, sellPrice: 38000,
    brokerFeeRate: 0.0015, includeExchangeInBroker: true, sellTaxRate: 0.001, otherFee: 0,
    tradeDate: "13/02/2026", tPlus: 2,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.buy.net, 35052500);
  assert.equal(r.value.buy.totalFee, 52500);
  assert.equal(r.value.buy.exchangeFee, 9450);
  assert.equal(r.value.sell.net, 37905000);
  assert.equal(r.value.sell.totalFee, 57000);
  assert.equal(r.value.sell.tax, 38000);
  assert.equal(r.value.roundtrip.netProfit, 2852500);
  near(r.value.roundtrip.returnPct, 0.08137793, 1e-6, "E-01 returnPct");
  // 2026-02-13 (Fri before Tet 16-20/02) + T+2 = 2026-02-24 (Tue)
  assert.equal(M.EquityFeesWac.toIso(r.value.settleJd), "2026-02-24");
});

test("E-02: Weighted Average Cost (WAC) & realized/unrealized P&L + VN number parsing in CSV", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const r = M.EquityFeesWac.wacAndPnl({
    tradesText: "02/03/2026; MUA; 1.000; 20.000; 0,15%\n10/03/2026; BUY; 2.000; 23.000\n25/03/2026; BÁN; 1.500; 25.000",
    brokerFeeRate: 0.0015, sellTaxRate: 0.001, marketPrice: 26000, deductEstSellCost: false,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.rows.length, 3);
  assert.equal(r.value.holdQty, 1500);
  near(r.value.wac, 22033, 1e-6, "E-02 WAC");
  near(r.value.realizedPnl, 4356750, 1e-6, "E-02 realized P&L");
  near(r.value.totalCost, 33049500, 1e-6, "E-02 remaining cost");
  near(r.value.unrealizedPnl, 1500 * (26000 - 22033), 1e-6, "E-02 unrealized P&L");

  // Selling more than held returns an error
  const oversell = M.EquityFeesWac.wacAndPnl({
    tradesText: "02/03/2026, BUY, 500, 20000\n05/03/2026, SELL, 600, 21000",
    brokerFeeRate: 0.0015, sellTaxRate: 0.001,
  });
  assert.ok(oversell.error && oversell.badField === "tradesText");
});

test("E-03: Ex-rights price adjustment (a, b), tick rounding, right values, and ex-date from recordDate", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const a = M.EquityActions.exRights({ mode: "rights", exch: "HOSE", prevClose: 54000, cashDiv: 750, stockDiv: 0, bonusRatio: 0.5, rightsRatio: 0, issuePrice: 0 });
  assert.equal(a.error, null);
  near(a.value.rawAdj, 35500, 1e-6, "E-03a P_adj");
  assert.equal(a.value.roundedAdj, 35500);

  const b = M.EquityActions.exRights({
    mode: "rights", exch: "HOSE", prevClose: 81000, cashDiv: 1000, stockDiv: 0, bonusRatio: 0.2,
    rightsRatio: 0.8, issuePrice: 30000, recordDate: "24/06/2026", heldQty: 1000,
  });
  assert.equal(b.error, null);
  near(b.value.rawAdj, 52000, 1e-6, "E-03b P_adj");
  near(b.value.rightPerNew, 22000, 1e-6, "E-03b right/new");
  near(b.value.rightPerOld, 17600, 1e-6, "E-03b right/old");
  assert.equal(M.EquityFeesWac.toIso(b.value.dates.lastCumJd), "2026-06-22");
  assert.equal(M.EquityFeesWac.toIso(b.value.dates.exDateJd), "2026-06-23");
  assert.equal(b.value.entitlement.cashNet, 950000);
  assert.equal(b.value.entitlement.buyRightsInt, 800);
  assert.equal(b.value.entitlement.buyPay, 24000000);
});

test("E-04: Ceiling/floor/tick across HOSE, HOSE boundary, HNX, UPCoM + order tick validation", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const a = M.EquityActions.priceLimits({ exch: "HOSE", ref: 78800 });
  assert.equal(a.value.ceil, 84300);
  assert.equal(a.value.floor, 73300);

  const b = M.EquityActions.priceLimits({ exch: "HOSE", ref: 9950 });
  assert.equal(b.value.ceil, 10600);
  assert.equal(b.value.floor, 9260);

  const c = M.EquityActions.priceLimits({ exch: "HNX", ref: 12300 });
  assert.equal(c.value.ceil, 13500);
  assert.equal(c.value.floor, 11100);

  const d = M.EquityActions.priceLimits({ exch: "UPCOM", ref: 10000 });
  assert.equal(d.value.ceil, 11500);
  assert.equal(d.value.floor, 8500);

  // Invalid tick error
  const badTick = M.EquityActions.priceLimits({ exch: "HOSE", ref: 35000, orderMethod: "match", orderPrice: 35025 });
  assert.ok(badTick.error && badTick.badField === "orderPrice");

  // Put-through allows 1 VND tick
  const ptOk = M.EquityActions.priceLimits({ exch: "HOSE", ref: 35000, orderMethod: "putthrough", orderPrice: 35025 });
  assert.equal(ptOk.error, null);
});

test("E-05: Margin call, force sell, both top-up variants, forced liquidation, and Rtt", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const r = M.EquityActions.marginAnalysis({
    quantity: 2000, debtMode: "auto", buyPrice: 100000, currentPrice: 70000,
    imr: 0.5, mmr: 0.3, forceSell: 0.25, cashBalance: 0,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.debt, 100000000);
  assert.equal(r.value.equity, 40000000);
  near(r.value.ratio, 40 / 140, 1e-6, "E-05 ratio 28.5714%");
  assert.equal(r.value.status, "call");
  near(r.value.topUpPayDebt, 2000000, 1e-4, "E-05 topUp pay debt");
  near(r.value.topUpAddAsset, 2000000 / 0.7, 1e-2, "E-05 topUp add asset");
  near(r.value.callPrice, 71428.5714, 1e-2, "E-05 call price");
  near(r.value.forcePrice, 66666.6667, 1e-2, "E-05 force price");
  assert.equal(r.value.sellSharesRestore, 96);
  near(r.value.rtt, 0.7, 1e-6, "E-05 Rtt with 50% loan ratio");
});

test("E-06: Cash dividend after 5% PIT + dividend yield + stock dividend", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const r = M.EquityActions.dividendCalc({
    quantity: 5000, par: 10000, cashMode: "pct", cashRate: 0.15, taxRate: 0.05, marketPrice: 30000, stockRatio: 0.1,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.grossCash, 7500000);
  assert.equal(r.value.taxCash, 375000);
  assert.equal(r.value.netCash, 7125000);
  near(r.value.grossYield, 0.05, 1e-6, "E-06 gross yield");
  near(r.value.netYield, 0.0475, 1e-6, "E-06 net yield");
  assert.equal(r.value.stockNewInt, 500);
  assert.equal(r.warnings.length, 1);
});

test("VN number parser handles 27.500 and 1,5% accurately", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  assert.equal(M.Num.read("27.500").value, 27500);
  assert.equal(M.Num.read("1,5%").value, 1.5);
  assert.equal(M.Num.read("1,5%").pct, true);
  assert.equal(M.Num.read("1.250.500,25").value, 1250500.25);
});

test("SecProfile localStorage + shareIncludeCfg: cfg excluded from share link when unchecked", async () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const eq = M.SecApp.tabs()[1];
  const byId = Object.fromEntries(eq.calcs.map(c => [c.id, c]));
  assert.equal(M.SecApp.applyShare({ v: 1, tab: "equity", calc: "eq-trade-fee", inputs: {} }), true);

  // Custom brokerage parameters stored in localStorage, shareIncludeCfg = false
  M.SecProfile.set({ brokerFeeRate: 0.002, marginImr: 0.55, marginMmr: 0.35, marginForceSell: 0.28, shareIncludeCfg: false });
  assert.ok(M.store.has("vn-securities-calculator.profile"));
  const snapNoCfg = M.SecApp.snapshot();
  assert.equal(snapNoCfg.cfg, undefined, "cfg must be omitted when shareIncludeCfg is false");
  assert.equal(snapNoCfg.inputs.brokerFeeRate, "", "blank brokerage fee input must not leak profile rate");

  // Run calc uses custom profile 0.2%
  const resCustom = byId["eq-trade-fee"].run(snapNoCfg.inputs, { profile: M.SecProfile.get() });
  assert.equal(resCustom.errors.length, 0);
  assert.equal(resCustom.results[2].v, 35000000 + 70000); // 1000 * 35000 * 0.2% = 70000

  // Enable shareIncludeCfg = true -> cfg enters share payload and round-trips
  M.SecProfile.set({ shareIncludeCfg: true });
  const snapWithCfg = M.SecApp.snapshot();
  assert.equal(snapWithCfg.cfg.brokerFeeRate, 0.002);
  const encoded = await M.ShareCodec.encode(snapWithCfg);
  const M2 = loadWithEquityTab({ lang: "vi" });
  assert.equal(M2.SecApp.applyShare(await M2.ShareCodec.decode(encoded)), true);
  assert.equal(M2.SecProfile.get().brokerFeeRate, 0.002);

  // Reset restores example defaults and removes localStorage entry
  M.SecProfile.reset();
  assert.equal(M.SecProfile.get().brokerFeeRate, 0.0015);
  assert.equal(M.store.has("vn-securities-calculator.profile"), false);
});

test("EquityForm.buildCsv & sanitize guard formula injection, locale separators, and untrusted payloads", () => {
  const VI = loadWithEquityTab({ lang: "vi" });
  const csvVi = VI.EquityForm.buildCsv(["#", "Lãi/lỗ", "Ghi chú"], [[1, -2500.5, "=SUM(A1)"]]);
  assert.ok(csvVi.startsWith("\uFEFF"));
  assert.ok(csvVi.includes(";-2500,5;"));
  assert.ok(csvVi.includes("'=SUM(A1)"));

  const EN = loadWithEquityTab({ lang: "en" });
  const csvEn = EN.EquityForm.buildCsv(["#", "P&L", "Note"], [[1, -2500.5, "ok, \"q\""]]);
  assert.ok(csvEn.includes("1,-2500.5,\"ok, \"\"q\"\"\""));

  const spec = VI.SecApp.tabs()[1].calcs[0];
  const clean = VI.EquityForm.sanitize(spec, { mode: "<script>", market: "HNX", quantity: 500 });
  assert.equal(clean.mode, "roundtrip");
  assert.equal(clean.market, "HNX");
  assert.equal(clean.quantity, 500);
});

test("all equity demos run cleanly and eq-bad-tick flags orderPrice with ✖", () => {
  const M = loadWithEquityTab({ lang: "vi" });
  const byId = Object.fromEntries(M.SecApp.tabs()[1].calcs.map(c => [c.id, c]));
  for (const key of ["eq-trade-fee", "eq-wac-pnl", "eq-ex-rights", "eq-margin-call", "eq-dividend-cash"]) {
    const d = M.SecApp.loadDemo(key);
    assert.ok(d, `demo ${key}`);
    const res = byId[d.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
    assert.equal(res.errors.length, 0, `demo ${key} errors: ${res.errors}`);
  }
  const bad = M.SecApp.loadDemo("eq-bad-tick");
  const rBad = byId[bad.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
  assert.ok(rBad.errors.length > 0 && rBad.errors[0].startsWith("✖"));
  assert.deepEqual([...rBad.badFields], ["orderPrice"]);
});

test("EN mode produces zero Vietnamese text across all 6 calcs and 6 demos", () => {
  const EN = loadWithEquityTab({ lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const eq = EN.SecApp.tabs()[1];
  for (const d of eq.demos) assert.ok(!VI_RE.test(EN.T(d.label)), `Untranslated demo label: ${d.label}`);
  for (const spec of eq.calcs) {
    assert.ok(!VI_RE.test(EN.T(spec.title)), `Untranslated title: ${spec.title}`);
    assert.ok(!VI_RE.test(EN.T(spec.source)), `Untranslated source: ${spec.source}`);
    const defs = typeof spec.defaults === "function" ? spec.defaults({ profile: EN.SecProfile.get() }) : EN.Calc.defaults(spec);
    const res = spec.run(defs, { profile: EN.SecProfile.get() });
    for (const r of res.results) {
      assert.ok(!VI_RE.test(EN.T(r.label)), `Untranslated result label in ${spec.id}: ${r.label}`);
      if (r.text != null) assert.ok(!VI_RE.test(r.text), `Untranslated result text in ${spec.id}: ${r.text}`);
      if (r.unit) assert.ok(!VI_RE.test(EN.T(r.unit)), `Untranslated unit in ${spec.id}: ${r.unit}`);
    }
    for (const s of [...res.steps, ...(res.warnings || []), ...(res.errors || [])]) {
      assert.ok(!VI_RE.test(s), `Untranslated step/warn/err in ${spec.id}: ${s}`);
    }
  }
});

test("no duplicate top-level const across template, bond partial, and equity partial", () => {
  const sources = [
    read("vn-securities-calculator.template.html"),
    read("partials/tab-bond-includes.html"),
    read("partials/tab-equity-includes.html"),
  ];
  const includes = sources.flatMap(t => [...t.matchAll(/\/\/\s*@include\s+(\S+\.js)/g)].map(m => m[1]));
  const seen = new Map();
  for (const rel of includes) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    for (const m of src.matchAll(/^const\s+([A-Za-z_$]\w*)\s*=/gm)) {
      const name = m[1];
      assert.ok(!seen.has(name), `Duplicate top-level const ${name} in ${rel} and ${seen.get(name)}`);
      seen.set(name, rel);
    }
  }
});
