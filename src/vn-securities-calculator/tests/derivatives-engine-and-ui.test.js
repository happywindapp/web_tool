// Unit tests for Phase 06 Derivatives & CW tab: benchmarks D-01..D-07, 2026–2027 expiry schedule, VN100F/VGB5/VGB10, SecProfile share privacy, error demos, CSV, EN i18n, and global const safety.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { root, read } = require("./load-vn-securities-calculator-modules.js");

const DERIV_FILES = [
  "js/i18n/en-derivatives-strings.js",
  "js/i18n/en-enhancements-strings.js",
  "js/i18n/en-cw-adjustment-strings.js",
  "js/derivatives/covered-warrant-corporate-action.js",
  "js/derivatives/futures-contracts-mtm-and-margin.js",
  "js/derivatives/futures-basis-expiry-and-fsp.js",
  "js/derivatives/covered-warrant-pricing-and-bsm.js",
  "js/derivatives/futures-cf-and-beta-hedge.js",
  "js/ui/derivatives-form-and-csv.js",
  "js/ui/derivatives-calc-specs-futures.js",
  "js/ui/derivatives-calc-specs-cw.js",
  "js/ui/derivatives-calc-specs-advanced.js",
  "js/ui/derivatives-tab-register.js",
];

function loadWithDerivTab(opts = {}) {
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
    "js/app/pasted-table-cells-and-numbers.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
    ...DERIV_FILES,
  ];
  vm.runInContext(
    baseFiles.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, T, ShareCodec, Num, Calc, PriceRule, LunarCal, TradingDays, SecApp, SecProfile, DerivFutures, DerivBasis, DerivCw, DerivAdvanced, DerivForm, DerivCalcsFutures, DerivCalcsCw, DerivCalcsAdvanced };",
    ctx
  );
  return { ...ctx.__M, store };
}

const near = (a, b, tol = 1e-4, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b}`);

test("deriv tab registers all 6 calcs and 7 demos standalone while preserving 4-tab order", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  assert.deepEqual([...M.SecApp.tabs().map(t => t.id)], ["bond", "equity", "deriv", "fund"]);
  const dv = M.SecApp.tabs()[2];
  assert.deepEqual(
    [...dv.calcs.map(c => c.id)],
    ["dv-futures-mtm", "dv-futures-margin", "dv-futures-basis-expiry", "dv-vgb-cf-ctd", "dv-beta-hedge", "dv-cw-metrics", "dv-cw-settlement", "dv-cw-bsm"]
  );
  assert.equal(dv.demos.length, 9);
  for (const k of ["dv-vn30f-mtm", "dv-vn30f-margin", "dv-vn30f-basis", "dv-vgb-invoice", "dv-cw-settle", "dv-cw-bsm", "dv-bad-ratio", "dv-vgb-ctd", "dv-beta-hedge"]) {
    assert.ok(dv.demos.some(d => d.key === k), `missing demo ${k}`);
  }
});

test("D-01: VN30F initial margin and multi-day cumulative variation margin (Long & Short)", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivFutures.dailyMtm({
    contract: "VN30F", side: "long", contracts: 2, entryPrice: 1200,
    settlePrices: "1.215,5; 1.190,0", imRate: 0.17, brokerFee: 1000,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.initialMargin, 40800000);
  assert.equal(r.value.rows[0].vm, 3100000);
  assert.equal(r.value.rows[1].vm, -5100000);
  assert.equal(r.value.cumVm, -2000000);

  // Short side flips VM sign exactly + comma without space between EN decimals parses cleanly
  const sh = M.DerivFutures.dailyMtm({
    contract: "VN100F", side: "short", contracts: 2, entryPrice: 1200,
    settlePrices: "1215.5,1190", imRate: 0.17,
  });
  assert.equal(sh.error, null);
  assert.equal(sh.value.rows[0].vm, -3100000);
  assert.equal(sh.value.rows[1].vm, 5100000);
  assert.equal(sh.value.cumVm, 2000000);
});

test("D-02: VN30F collateral usage ratio, VSDC alert level 1, PIT tax, and QĐ 1541 fees", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivFutures.marginUsage({
    contract: "VN30F", price: 1300, contracts: 5, imRate: 0.17, collateral: 125000000,
    warn1: 0.8, warn2: 0.9, stopLevel: 1.0, targetUsage: 0.8, brokerFee: 1000,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.requiredIm, 110500000);
  near(r.value.usage, 0.884, 1e-6, "D-02 collateral usage 88.40%");
  assert.equal(r.value.level, "warn1");
  assert.equal(r.value.taxOneSide, 55250);
  assert.equal(r.value.hnxFee, 13500);
  assert.equal(r.value.vsdcFeePerDay, 12750);
  assert.equal(r.value.maxAtTarget, 4);
  assert.equal(r.value.maxAtStop, 5);
  assert.equal(r.value.topUpToTarget, 13125000);

  // Invalid taxRate / brokerFee returns explicit badField instead of NaN
  const badTax = M.DerivFutures.marginUsage({ contract: "VN30F", price: 1300, contracts: 5, imRate: 0.17, collateral: 125000000, taxRate: -0.01 });
  assert.ok(badTax.error && badTax.badField === "taxRate");
});

test("D-03: VN30F 2026–2027 expiry schedule (including Tet 02/2026 shift) + VGB5/10 + index FSP", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  // D-03a: 2026-02 third Thursday is 2026-02-19 (Tet) -> shifts to 2026-02-13 (Fri)
  const feb26 = M.DerivBasis.contractExpiry("VN30F", 2026, 2);
  assert.equal(M.DerivFutures.toIso(feb26.rawJd), "2026-02-19");
  assert.equal(M.DerivFutures.toIso(feb26.expiryJd), "2026-02-13");
  assert.equal(M.DerivFutures.toIso(feb26.finalSettleJd), "2026-02-23");
  assert.equal(feb26.shifted, true);

  // Verify every VN30F month in 2026–2027 is a valid trading day and matches official exchange calendar
  const expected2026 = [
    "2026-01-15", "2026-02-13", "2026-03-19", "2026-04-16", "2026-05-21", "2026-06-18",
    "2026-07-16", "2026-08-20", "2026-09-17", "2026-10-15", "2026-11-19", "2026-12-17",
  ];
  const expected2027 = [
    "2027-01-21", "2027-02-18", "2027-03-18", "2027-04-15", "2027-05-20", "2027-06-17",
    "2027-07-15", "2027-08-19", "2027-09-16", "2027-10-21", "2027-11-18", "2027-12-16",
  ];
  const got2026 = M.DerivBasis.yearlyExpirySchedule("VN30F", 2026).map(x => M.DerivFutures.toIso(x.expiryJd));
  const got2027 = M.DerivBasis.yearlyExpirySchedule("VN30F", 2027).map(x => M.DerivFutures.toIso(x.expiryJd));
  assert.deepEqual([...got2026], expected2026);
  assert.deepEqual([...got2027], expected2027);
  for (const iso of [...got2026, ...got2027]) assert.equal(M.TradingDays.isTradingDay(iso).ok, true, `${iso} must be trading day`);

  // VGB 5Y (15th) and VGB 10Y (25th) weekend shifts
  const vgb5Mar26 = M.DerivBasis.contractExpiry("VGB5", 2026, 3);
  assert.equal(M.DerivFutures.toIso(vgb5Mar26.expiryJd), "2026-03-13"); // 15/03/2026 is Sun
  const vgb10Sep27 = M.DerivBasis.contractExpiry("VGB10", 2027, 9);
  assert.equal(M.DerivFutures.toIso(vgb10Sep27.expiryJd), "2027-09-24"); // 25/09/2027 is Sat

  // D-03b: Index FSP drops 3 highest & 3 lowest continuous quotes + includes ATC
  const fsp = M.DerivBasis.calcIndexFsp("1298, 1299, 1300, 1301, 1302, 1303, 1304, 1305, 1306, 1320", 1304);
  assert.equal(fsp.error, null);
  near(fsp.value.fsp, 1302.8, 1e-6, "D-03b FSP");
  assert.deepEqual([...fsp.value.droppedLow], [1298, 1299, 1300]);
  assert.deepEqual([...fsp.value.droppedHigh], [1305, 1306, 1320]);
});

test("D-04: VGB 5Y IM, VM, and physical delivery Invoice Price with CF", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivFutures.dailyMtm({
    contract: "VGB5", side: "long", contracts: 3, entryPrice: 105000,
    settlePrices: "105450", imRate: 0.025, fsp: 105500, cf: 1.0425, aiPerContract: 25000000,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.initialMargin, 78750000);
  assert.equal(r.value.rows[0].vm, 13500000);
  assert.equal(r.value.invoice.perContract, 1124837500);
  assert.equal(r.value.invoice.total, 3374512500);
});

test("D-05: Basis & Cost-of-carry theoretical price (continuous and simple)", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivBasis.basisAndFairValue({
    contract: "VN30F", timeMode: "days", days: 45, spot: 1300, marketFutures: 1308, rate: 0.05, divYield: 0.02,
  });
  assert.equal(r.error, null);
  near(r.value.basisFMinusS, 8.0, 1e-6, "D-05 basis");
  near(r.value.fairCont, 1304.8171, 1e-3, "D-05 fair continuous");
  near(r.value.fairSimple, 1304.8082, 1e-3, "D-05 fair simple");
});

test("D-06: CW breakeven, gearing, premium, HOSE limits, and 5-session maturity settlement", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const m = M.DerivCw.metricsAndLimits({
    type: "call", underlyingPrice: 56000, strike: 50000, ratio: 5, cwPrice: 2000,
  });
  assert.equal(m.error, null);
  near(m.value.iv, 1200, 1e-6, "D-06 IV");
  near(m.value.breakeven, 60000, 1e-6, "D-06 breakeven");
  near(m.value.leverage, 5.6, 1e-6, "D-06 leverage");
  near(m.value.premium, 4000 / 56000, 1e-6, "D-06 premium");
  assert.equal(m.value.ceilCw, 2780);
  assert.equal(m.value.floorCw, 1220);

  const st = M.DerivCw.maturitySettlement({
    type: "call", strike: 50000, ratio: 5, quantity: 1000,
    closePrices: "58000, 59000, 60000, 61000, 62000", taxBase: "payout", taxRate: 0.001,
  });
  assert.equal(st.error, null);
  near(st.value.settlePrice, 60000, 1e-6, "D-06 S_tt");
  assert.equal(st.value.grossPayout, 2000000);
  assert.equal(st.value.tax, 2000);
  assert.equal(st.value.netPayout, 1998000);

  // Optional alternate PIT base on underlying equivalent Q*S_tt/k
  const stAlt = M.DerivCw.maturitySettlement({
    type: "call", strike: 50000, ratio: 5, quantity: 1000,
    closePrices: "58000, 59000, 60000, 61000, 62000", taxBase: "underlying", taxRate: 0.001,
  });
  assert.equal(stAlt.value.tax, 12000);
  assert.equal(stAlt.value.netPayout, 1988000);

  // OTM warrant pays 0 and incurs 0 tax
  const otm = M.DerivCw.maturitySettlement({
    type: "call", strike: 65000, ratio: 5, quantity: 1000, closePrices: "58000, 59000, 60000, 61000, 62000",
  });
  assert.equal(otm.value.inTheMoney, false);
  assert.equal(otm.value.netPayout, 0);
  assert.equal(otm.value.tax, 0);
});

test("price series: thousands commas, decimal commas and one-per-line Excel columns read alike in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadWithDerivTab({ lang });
    const s = raw => [...M.DerivFutures.parseNumberSeries(raw).values];
    assert.deepEqual(s("1,215.5, 1,190.0"), [1215.5, 1190], lang);
    assert.deepEqual(s("1.215,5; 1.190,0"), [1215.5, 1190], lang);
    assert.deepEqual(s("58,000\n59,000\n60,000"), [58000, 59000, 60000], lang);
    assert.deepEqual(s("58000,59000"), [58000, 59000], lang);
    assert.ok(M.DerivFutures.parseNumberSeries("58,000,59,000").error, lang);
    assert.match(M.DerivFutures.parseNumberSeries("1200, abc").error, /abc/);
    for (const cell of ["15/06/2026", "2026-06-15", "14:16"]) assert.ok(M.DerivFutures.parseNumberSeries(`${cell}\t1215.5`).error.includes(cell), `${lang}: ${cell} is not a price`);
    assert.deepEqual(s("1 215,5\n1 190,0"), [1215.5, 1190], lang);
    assert.equal(M.DerivFutures.parseNumberSeries("1.215\n1190.5").notes.length, 1, lang);
    const cw = M.DerivCw.maturitySettlement({ type: "call", strike: 55000, ratio: 2, quantity: 1000, closePrices: "58,000\n59,000\n60,000\n61,000\n62,000" });
    assert.equal(cw.value.settlePrice, 60000, lang);
  }
});

test("CW bought with a 0% package still pays the 0.018% exchange fee", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivCw.maturitySettlement({ type: "call", strike: 55000, ratio: 2, quantity: 10000, closePrices: [60000, 60000, 60000, 60000, 60000], buyPrice: 2000, brokerFeeRate: 0 });
  assert.equal(r.value.costSummary.buyFee, 3600);
});

test("D-07: CW Black-Scholes-Merton fair value, d1/d2, and Greeks (Delta, Gamma, Vega, Theta)", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const r = M.DerivCw.bsmValuation({
    type: "call", s0: 92500, strike: 100000, ratio: 4, r: 0.12, sigma: 0.523,
    timeMode: "months", months: 1, q: 0,
  });
  assert.equal(r.error, null);
  near(r.value.callShare, 3082.0576, 0.01, "D-07 Call 1 share");
  near(r.value.cwFair, 770.5144, 0.01, "D-07 CW fair");
  near(r.value.deltaCw, 0.08849, 0.001, "D-07 Delta_CW");
  assert.ok(r.value.gammaCw > 0 && r.value.vegaCw1Pct > 0 && r.value.thetaCwPerDay < 0);
});

test("SecProfile privacy + share link round-trip for derivatives tab", async () => {
  const M = loadWithDerivTab({ lang: "vi" });
  assert.equal(M.SecApp.applyShare({ v: 1, tab: "deriv", calc: "dv-futures-mtm", inputs: {} }), true);
  M.SecProfile.set({ derivImRate: 0.2, derivBrokerFee: 2500, shareIncludeCfg: false });
  const snapNoCfg = M.SecApp.snapshot();
  assert.equal(snapNoCfg.cfg, undefined, "cfg omitted when shareIncludeCfg is false");
  assert.equal(snapNoCfg.inputs.imRate, "");
  assert.equal(snapNoCfg.inputs.brokerFee, "");

  // When shareIncludeCfg is true, cfg round-trips cleanly
  M.SecProfile.set({ shareIncludeCfg: true });
  const encoded = await M.ShareCodec.encode(M.SecApp.snapshot());
  const M2 = loadWithDerivTab({ lang: "vi" });
  assert.equal(M2.SecApp.applyShare(await M2.ShareCodec.decode(encoded)), true);
  assert.equal(M2.SecProfile.get().derivImRate, 0.2);
  assert.equal(M2.SecProfile.get().derivBrokerFee, 2500);
});

test("DerivForm.buildCsv & sanitize handle locale separators, formula injection, and untrusted payloads", () => {
  const VI = loadWithDerivTab({ lang: "vi" });
  const csvVi = VI.DerivForm.buildCsv(["Phiên", "VM", "Ghi chú"], [[1, -5100000, "=CMD()"]]);
  assert.ok(csvVi.startsWith("\uFEFF"));
  assert.ok(csvVi.includes(";-5100000;"));
  assert.ok(csvVi.includes("'=CMD()"));

  const EN = loadWithDerivTab({ lang: "en" });
  const csvEn = EN.DerivForm.buildCsv(["Session", "VM", "Note"], [[1, -5100000, "a, \"b\""]]);
  assert.ok(csvEn.includes("1,-5100000,\"a, \"\"b\"\"\""));

  const spec = VI.SecApp.tabs()[2].calcs[0];
  const clean = VI.DerivForm.sanitize(spec, { contract: "<xss>", side: "short", contracts: 4 });
  assert.equal(clean.contract, "VN30F");
  assert.equal(clean.side, "short");
  assert.equal(clean.contracts, 4);
});

test("all 6 valid demos run cleanly and dv-bad-ratio flags ratio with ✖", () => {
  const M = loadWithDerivTab({ lang: "vi" });
  const byId = Object.fromEntries(M.SecApp.tabs()[2].calcs.map(c => [c.id, c]));
  for (const key of ["dv-vn30f-mtm", "dv-vn30f-margin", "dv-vn30f-basis", "dv-vgb-invoice", "dv-cw-settle", "dv-cw-bsm"]) {
    const d = M.SecApp.loadDemo(key);
    assert.ok(d, `demo ${key}`);
    const res = byId[d.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
    assert.equal(res.errors.length, 0, `demo ${key} errors: ${res.errors}`);
  }
  const bad = M.SecApp.loadDemo("dv-bad-ratio");
  const rBad = byId[bad.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
  assert.ok(rBad.errors.length > 0 && rBad.errors[0].startsWith("✖"));
  assert.deepEqual([...rBad.badFields], ["ratio"]);
});

test("EN mode produces zero Vietnamese text across all 6 calcs and 7 demos", () => {
  const EN = loadWithDerivTab({ lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const dv = EN.SecApp.tabs()[2];
  for (const d of dv.demos) assert.ok(!VI_RE.test(EN.T(d.label)), `Untranslated demo label: ${d.label}`);
  for (const spec of dv.calcs) {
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

test("no duplicate top-level const across template, bond, equity, and deriv partials", () => {
  const sources = [
    read("vn-securities-calculator.template.html"),
    read("partials/tab-bond-includes.html"),
    read("partials/tab-equity-includes.html"),
    read("partials/tab-deriv-includes.html"),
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
