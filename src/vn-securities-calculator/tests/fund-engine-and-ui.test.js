// Unit tests for Phase 07 Fund / ETF / Repo tab: benchmarks F-01..F-06, ND 253 2-year PIT threshold, XIRR solver, Repo forward/implied, SecProfile share privacy, CSV, EN i18n, and global const safety.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { root, read } = require("./load-vn-securities-calculator-modules.js");

const FUND_FILES = [
  "js/i18n/en-fund-strings.js",
  "js/i18n/en-enhancements-strings.js",
  "js/fund/fund-nav-redemption-and-inav.js",
  "js/fund/fund-performance-and-repo.js",
  "js/fund/fund-fifo-and-sip.js",
  "js/ui/fund-form-and-csv.js",
  "js/ui/fund-calc-specs-nav-inav.js",
  "js/ui/fund-calc-specs-perf-repo.js",
  "js/ui/fund-calc-specs-advanced.js",
  "js/ui/fund-tab-register.js",
];

function loadWithFundTab(opts = {}) {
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
    "js/bond/day-count-conventions.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
    ...FUND_FILES,
  ];
  vm.runInContext(
    baseFiles.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, T, ShareCodec, Num, Calc, Fin, LunarCal, TradingDays, DayCount, SecApp, SecProfile, FundNav, FundPerfRepo, FundAdvanced, FundForm, FundCalcsCore, FundCalcsPerfRepo, FundCalcsAdvanced };",
    ctx
  );
  return { ...ctx.__M, store };
}

const near = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b}`);

test("fund tab registers all 5 calcs and 6 demos standalone while preserving 4-tab order", () => {
  const M = loadWithFundTab({ lang: "vi" });
  assert.deepEqual([...M.SecApp.tabs().map(t => t.id)], ["bond", "equity", "deriv", "fund"]);
  const fn = M.SecApp.tabs()[3];
  assert.deepEqual(
    [...fn.calcs.map(c => c.id)],
    ["fn-nav-buy", "fn-redemption", "fn-etf-inav", "fn-fifo-redemption", "fn-sip", "fn-performance", "fn-repo"]
  );
  assert.equal(fn.demos.length, 8);
  for (const k of ["fn-nav-open-fund", "fn-open-fund-2y", "fn-etf-inav", "fn-xirr", "fn-repo-tpcp", "fn-bad-cf", "fn-fifo-lots", "fn-sip-10y"]) {
    assert.ok(fn.demos.some(d => d.key === k), `missing demo ${k}`);
  }
});

test("F-01: NAV/CCQ from fund assets and open-end fund subscription under both fee methods", () => {
  const M = loadWithFundTab({ lang: "vi" });
  // F-01a: Assets 1.5B, Liabilities 500M, 2M units -> NAV = 1B, NAV/unit = 500
  const a = M.FundNav.navAndSubscription({
    mode: "from-assets", totalAssets: 1500000000, totalLiabilities: 500000000, totalUnits: 2000000,
    marketPrice: "", buyAmount: "",
  });
  assert.equal(a.error, null);
  assert.equal(a.value.nav, 1000000000);
  near(a.value.navPerUnit, 500, 1e-6, "F-01a NAV/unit");

  // F-01b: Buy 100M at NAV=25,000, 1% subscription fee — Method 1 (deduct) & Method 2 (add-to-price)
  const b1 = M.FundNav.navAndSubscription({
    mode: "direct-nav", navPerUnit: 25000, buyAmount: 100000000, subFeeRate: 0.01, feeMethod: "deduct",
  });
  assert.equal(b1.error, null);
  near(b1.value.sub.selected.fee, 1000000, 1e-6, "F-01b method 1 fee");
  near(b1.value.sub.selected.units, 3960, 1e-6, "F-01b method 1 units");

  const b2 = M.FundNav.navAndSubscription({
    mode: "direct-nav", navPerUnit: 25000, buyAmount: 100000000, subFeeRate: 0.01, feeMethod: "add-to-price",
  });
  assert.equal(b2.error, null);
  near(b2.value.sub.selected.issuePrice, 25250, 1e-6, "F-01b method 2 issue price");
  near(b2.value.sub.selected.units, 100000000 / 25250, 1e-6, "F-01b method 2 units (~3960.40)");
});

test("F-02: Tiered redemption fee & ND 253/2026 2-year PIT exemption (including pre-01/07/2026 check)", () => {
  const M = loadWithFundTab({ lang: "vi" });
  const tiers = "180, 2.0\n365, 1.5\n730, 0.5\n+, 0";
  // F-02a: 4,000 units @ 28,000, sell 2026-08-03, hold 200 days -> fee 1.5% = 1,680,000; tax 0.1% = 112,000; net = 110,208,000
  const a = M.FundNav.redemption({
    units: 4000, navPerUnit: 28000, holdMode: "days", holdDays: 200, sellDate: "03/08/2026",
    feeTiersText: tiers, taxRule: "auto2y", taxRate: 0.001,
  });
  assert.equal(a.error, null);
  assert.equal(a.value.grossValue, 112000000);
  assert.equal(a.value.redemptionFee, 1680000);
  assert.equal(a.value.tax, 112000);
  assert.equal(a.value.taxExempt, false);
  assert.equal(a.value.netProceeds, 110208000);

  // F-02b: hold 750 days (14/07/2024 -> 03/08/2026) -> fee 0, tax 0 (exempt), net = 112,000,000
  const b = M.FundNav.redemption({
    units: 4000, navPerUnit: 28000, holdMode: "dates", buyDate: "14/07/2024", sellDate: "03/08/2026",
    feeTiersText: tiers, taxRule: "auto2y", taxRate: 0.001,
  });
  assert.equal(b.error, null);
  assert.equal(b.value.holdDays, 750);
  assert.equal(b.value.redemptionFee, 0);
  assert.equal(b.value.tax, 0);
  assert.equal(b.value.taxExempt, true);
  assert.equal(b.value.netProceeds, 112000000);

  // Sale before 01/07/2026 effective date is NOT auto-exempt and emits warning
  const pre = M.FundNav.redemption({
    units: 4000, navPerUnit: 28000, holdMode: "dates", buyDate: "01/06/2024", sellDate: "30/06/2026",
    feeTiersText: tiers, taxRule: "auto2y", taxRate: 0.001,
  });
  assert.equal(pre.error, null);
  assert.equal(pre.value.taxExempt, false);
  assert.equal(pre.value.tax, 112000);
  assert.ok(pre.warnings.length >= 1, "expected pre-01/07/2026 warning");
});

test("F-03: ETF iNAV, lot NAV, premium/discount, and HOSE fee reference", () => {
  const M = loadWithFundTab({ lang: "vi" });
  const r = M.FundNav.etfInav({
    basketText: "AAA, 20000, 30000\nBBB, 30000, 40000\nCCC, 10000, 50000",
    cash: 200000000, liabilities: 50000000, unitsPerLot: 100000, marketPrice: 24800, brokerFeeRate: 0.0015,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.basketValue, 2300000000);
  assert.equal(r.value.lotNav, 2450000000);
  near(r.value.inav, 24500, 1e-6, "F-03 iNAV");
  near(r.value.diffVnd, 300, 1e-6, "F-03 spread");
  near(r.value.premiumPct, 300 / 24500, 1e-6, "F-03 premium +1.2245%");
  assert.equal(r.value.exchangeFeePerLot, Math.round(24800 * 100000 * 0.00018));
});

test("F-04: TWR from sub-period returns and from dated NAV series", () => {
  const M = loadWithFundTab({ lang: "vi" });
  const r = M.FundPerfRepo.calcTwrReturns({ subReturnsText: "5, -2, 8", totalDays: "" });
  assert.equal(r.error, null);
  near(r.value.twr, 0.11132, 1e-9, "F-04 TWR +11.1320%");

  // Dated NAV series reproducing same sub-period returns (+5%, -2%, +8%) with external cash flows
  const nav = M.FundPerfRepo.calcTwrNavSeries({
    navSeriesText: "01/01/2026, 100, 0\n01/04/2026, 105, 95\n01/07/2026, 196, -96\n01/10/2026, 108, 0",
  });
  assert.equal(nav.error, null);
  near(nav.value.twr, 0.11132, 1e-9, "TWR from NAV + external cash flows");
  assert.ok(nav.value.annualized > nav.value.twr);
});

test("F-05: MWR / XIRR matches Microsoft Excel official example within 1e-6", () => {
  const M = loadWithFundTab({ lang: "vi" });
  const cfText = "01/01/2008, -10000\n01/03/2008, 2750\n30/10/2008, 4250\n15/02/2009, 3250\n01/04/2009, 2750";
  const r = M.FundPerfRepo.calcXirr({ cashflowsText: cfText });
  assert.equal(r.error, null);
  near(r.value.xirr, 0.373362535, 1e-6, "F-05 Excel XIRR");
  near(r.value.residual, 0, 1e-6, "F-05 sum PV == 0");

  // Unsorted dates produce identical XIRR
  const shuffled = "15/02/2009, 3250\n01/01/2008, -10000\n01/04/2009, 2750\n01/03/2008, 2750\n30/10/2008, 4250";
  const r2 = M.FundPerfRepo.calcXirr({ cashflowsText: shuffled });
  assert.equal(r2.error, null);
  near(r2.value.xirr, 0.373362535, 1e-6, "F-05 unsorted XIRR");

  // Negative return case solves cleanly
  const neg = M.FundPerfRepo.calcXirr({ cashflowsText: "01/01/2026, -10000\n01/01/2027, 8000" });
  assert.equal(neg.error, null);
  near(neg.value.xirr, -0.2, 1e-6, "Negative XIRR -20%");

  // Same-sign cash flows return clear error and badField
  const bad = M.FundPerfRepo.calcXirr({ cashflowsText: "01/01/2026, -1000\n01/06/2026, -2000" });
  assert.ok(bad.error && bad.badField === "cashflowsText");

  // Same-date cash flows return clear distinct-date error before solver runs
  const sameDate = M.FundPerfRepo.calcXirr({ cashflowsText: "01/01/2026, -1000\n01/01/2026, 1200" });
  assert.ok(sameDate.error && sameDate.error.includes("2 ngày khác nhau") && sameDate.badField === "cashflowsText");
});

test("F-06: Bond Repo forward V2 (with haircut) and reverse implied repo rate", () => {
  const M = loadWithFundTab({ lang: "vi" });
  // F-06a: GG=102,500, H=5%, KL=10,000, r=4.5%, 14d Act/365F -> V1=973,750,000; L=1,680,719; V2=975,430,719
  const a = M.FundPerfRepo.repoCalc({
    solveMode: "forward", v1Mode: "bond", dirtyPrice: 102500, haircut: 0.05,
    quantity: 10000, repoRate: 0.045, termMode: "days", days: 14, dayBasis: "3",
  });
  assert.equal(a.error, null);
  assert.equal(a.value.v1, 973750000);
  assert.equal(a.value.interest, 1680719);
  assert.equal(a.value.v2, 975430719);

  // F-06b: V1=10B, r=5%, 73d Act/365F -> L=100M, V2=10.1B; reverse -> r=5.0000%
  const bFwd = M.FundPerfRepo.repoCalc({
    solveMode: "forward", v1Mode: "direct", v1Direct: 10000000000, repoRate: 0.05,
    termMode: "days", days: 73, dayBasis: "3",
  });
  assert.equal(bFwd.error, null);
  assert.equal(bFwd.value.interest, 100000000);
  assert.equal(bFwd.value.v2, 10100000000);

  const bRev = M.FundPerfRepo.repoCalc({
    solveMode: "implied", v1Mode: "direct", v1Direct: 10000000000, v2Direct: 10100000000,
    termMode: "days", days: 73, dayBasis: "3",
  });
  assert.equal(bRev.error, null);
  near(bRev.value.repoRate, 0.05, 1e-9, "F-06b implied repo rate 5%");

  // Date mode crossing a non-trading day emits holiday warning
  const dMode = M.FundPerfRepo.repoCalc({
    solveMode: "forward", v1Mode: "direct", v1Direct: 1000000000, repoRate: 0.05,
    termMode: "dates", startDate: "29/04/2026", endDate: "01/05/2026", dayBasis: "3",
  });
  assert.equal(dMode.error, null);
  assert.equal(dMode.value.days, 2);
  assert.ok(dMode.warnings.length >= 1, "expected holiday warning for 01/05/2026");
});

test("SecProfile privacy + #pako: share link round-trip for fund tab", async () => {
  const M = loadWithFundTab({ lang: "vi" });
  assert.equal(M.SecApp.applyShare({ v: 1, tab: "fund", calc: "fn-etf-inav", inputs: {} }), true);
  M.SecProfile.set({ brokerFeeRate: 0.0025, shareIncludeCfg: false });
  const snapNoCfg = M.SecApp.snapshot();
  assert.equal(snapNoCfg.cfg, undefined, "cfg omitted when shareIncludeCfg is false");
  assert.equal(snapNoCfg.inputs.brokerFeeRate, "");

  M.SecProfile.set({ shareIncludeCfg: true });
  const encoded = await M.ShareCodec.encode(M.SecApp.snapshot());
  const M2 = loadWithFundTab({ lang: "vi" });
  assert.equal(M2.SecApp.applyShare(await M2.ShareCodec.decode(encoded)), true);
  assert.equal(M2.SecProfile.get().brokerFeeRate, 0.0025);
});

test("FundForm.buildCsv & sanitize handle locale separators, formula injection, and untrusted payloads", () => {
  const VI = loadWithFundTab({ lang: "vi" });
  const csvVi = VI.FundForm.buildCsv(["Mã CK", "Dòng tiền", "Ghi chú"], [["AAA", -10000, "=SUM(A1)"]]);
  assert.ok(csvVi.startsWith("\uFEFF"));
  assert.ok(csvVi.includes(";-10000;"));
  assert.ok(csvVi.includes("'=SUM(A1)"));

  const EN = loadWithFundTab({ lang: "en" });
  const csvEn = EN.FundForm.buildCsv(["Ticker", "Amount", "Note"], [["AAA", -10000, "a, \"b\""]]);
  assert.ok(csvEn.includes("AAA,-10000,\"a, \"\"b\"\"\""));

  const spec = VI.SecApp.tabs()[3].calcs[0];
  const clean = VI.FundForm.sanitize(spec, { mode: "<xss>", feeMethod: "add-to-price", navPerUnit: 30000 });
  assert.equal(clean.mode, "direct-nav");
  assert.equal(clean.feeMethod, "add-to-price");
  assert.equal(clean.navPerUnit, 30000);
});

test("all 5 valid demos run cleanly and fn-bad-cf flags cashflowsText with ✖", () => {
  const M = loadWithFundTab({ lang: "vi" });
  const byId = Object.fromEntries(M.SecApp.tabs()[3].calcs.map(c => [c.id, c]));
  for (const key of ["fn-nav-open-fund", "fn-open-fund-2y", "fn-etf-inav", "fn-xirr", "fn-repo-tpcp"]) {
    const d = M.SecApp.loadDemo(key);
    assert.ok(d, `demo ${key}`);
    const res = byId[d.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
    assert.equal(res.errors.length, 0, `demo ${key} errors: ${res.errors}`);
  }
  const bad = M.SecApp.loadDemo("fn-bad-cf");
  const rBad = byId[bad.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
  assert.ok(rBad.errors.length > 0 && rBad.errors[0].startsWith("✖"));
  assert.deepEqual([...rBad.badFields], ["cashflowsText"]);
});

test("EN mode produces zero Vietnamese text across all 5 calcs, modes, and 6 demos", () => {
  const EN = loadWithFundTab({ lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const fn = EN.SecApp.tabs()[3];
  for (const d of fn.demos) assert.ok(!VI_RE.test(EN.T(d.label)), `Untranslated demo label: ${d.label}`);
  const checkRes = (id, res) => {
    for (const r of res.results) {
      assert.ok(!VI_RE.test(EN.T(r.label)), `Untranslated result label in ${id}: ${r.label}`);
      if (r.text != null) assert.ok(!VI_RE.test(r.text), `Untranslated result text in ${id}: ${r.text}`);
      if (r.unit) assert.ok(!VI_RE.test(EN.T(r.unit)), `Untranslated unit in ${id}: ${r.unit}`);
    }
    for (const s of [...res.steps, ...(res.warnings || []), ...(res.errors || [])]) {
      assert.ok(!VI_RE.test(s), `Untranslated step/warn/err in ${id}: ${s}`);
    }
  };
  for (const spec of fn.calcs) {
    assert.ok(!VI_RE.test(EN.T(spec.title)), `Untranslated title: ${spec.title}`);
    assert.ok(!VI_RE.test(EN.T(spec.source)), `Untranslated source: ${spec.source}`);
    const defs = typeof spec.defaults === "function" ? spec.defaults({ profile: EN.SecProfile.get() }) : EN.Calc.defaults(spec);
    checkRes(spec.id, spec.run(defs, { profile: EN.SecProfile.get() }));
  }
  // Check secondary modes in EN as well
  const byId = Object.fromEntries(fn.calcs.map(c => [c.id, c]));
  checkRes("fn-nav-buy:from-assets", byId["fn-nav-buy"].run({ ...byId["fn-nav-buy"].defaults(), mode: "from-assets", feeMethod: "add-to-price" }));
  checkRes("fn-performance:twr-returns", byId["fn-performance"].run({ ...byId["fn-performance"].defaults(), perfMode: "twr-returns", totalDays: 180 }));
  checkRes("fn-performance:twr-nav", byId["fn-performance"].run({ ...byId["fn-performance"].defaults(), perfMode: "twr-nav" }));
  checkRes("fn-repo:implied", byId["fn-repo"].run({ ...byId["fn-repo"].defaults(), solveMode: "implied", v1Mode: "direct", termMode: "dates" }));
});

test("no duplicate top-level const across template, bond, equity, deriv, and fund partials", () => {
  const sources = [
    read("vn-securities-calculator.template.html"),
    read("partials/tab-bond-includes.html"),
    read("partials/tab-equity-includes.html"),
    read("partials/tab-deriv-includes.html"),
    read("partials/tab-fund-includes.html"),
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
