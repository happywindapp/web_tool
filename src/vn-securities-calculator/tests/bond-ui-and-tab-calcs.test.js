// Unit tests for Phase 04 Bonds tab UI specs (7 calcs, 7 demos, T+n settlement, CSV export, error badFields, share round-trip, EN i18n, global const safety).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { root, read } = require("./load-vn-securities-calculator-modules.js");

const BOND_UI_FILES = [
  "js/i18n/en-bond-ui-strings.js",
  "js/i18n/en-holding-term-strings.js",
  "js/i18n/en-export-and-tbill-strings.js",
  "js/ui/bond-date-input-and-csv.js",
  "js/ui/bond-calc-specs-pricing.js",
  "js/ui/bond-calc-specs-cashflow-and-duration.js",
  "js/ui/bond-calc-specs-floating-and-horizon.js",
  "js/ui/bond-calc-specs-holding-term.js",
  "js/ui/bond-tab-register.js",
];

function loadWithBondTab(opts = {}) {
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
    "js/bond/bond-price-by-holding-term.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
    ...BOND_UI_FILES,
  ];
  vm.runInContext(
    baseFiles.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, T, ShareCodec, Num, Calc, DayCount, BondPricing, BondRisk, SecApp, SecProfile, BondForm, BondCalcsPricing, BondCalcsRiskFlow, BondCalcsFloatHorizon };",
    ctx
  );
  return ctx.__M;
}

const near = (a, b, tol = 1e-4, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b}`);

test("bond tab registers all 8 calcs and 9 demos while preserving 4-tab order", () => {
  const M = loadWithBondTab({ lang: "vi" });
  assert.deepEqual([...M.SecApp.tabs().map(t => t.id)], ["bond", "equity", "deriv", "fund"]);
  const bond = M.SecApp.tabs()[0];
  assert.deepEqual(
    [...bond.calcs.map(c => c.id)],
    ["bond-price-from-yield", "bond-yield-from-price", "bond-settlement", "bond-cashflow", "bond-duration", "bond-floating", "bond-horizon", "bond-holding-term"]
  );
  assert.equal(bond.demos.length, 9);
  assert.ok(bond.demos.some(d => d.key === "bond-tpcp-price"));
  assert.ok(bond.demos.some(d => d.key === "bond-tbill"));
  assert.ok(bond.demos.some(d => d.key === "bond-holding-term"));
  assert.ok(bond.demos.some(d => d.key === "bond-bad-dates"));
  assert.ok(bond.demos.some(d => d.key === "bond-bad-price"));
});

test("BondForm.resolveSettlement computes T+n across Tet holiday and warns on non-trading days", () => {
  const M = loadWithBondTab({ lang: "vi" });
  // 2026-02-13 (Fri before Tet Binh Ngo 16-20/02) + T+1 -> 2026-02-23 (Mon)
  const tet = M.BondForm.resolveSettlement({ settleMode: "trade", tradeDate: "13/02/2026", tPlus: "1" });
  assert.equal(tet.error, null);
  assert.equal(M.DayCount.toIso(tet.jd), "2026-02-23");
  assert.equal(tet.warnings.length, 0);

  // Direct Saturday warns
  const sat = M.BondForm.resolveSettlement({ settleMode: "direct", settlement: "15/08/2026" });
  assert.equal(sat.error, null);
  assert.equal(sat.warnings.length, 1);

  // Invalid date fails with badFields
  const bad = M.BondForm.resolveSettlement({ settleMode: "direct", settlement: "31/02/2026" });
  assert.ok(bad.error && bad.error.startsWith("✖"));
  assert.deepEqual([...bad.badFields], ["settlement"]);
});

test("all 5 valid demos and 7 calcs match engine benchmarks (B-05, B-06, B-07, B-08)", () => {
  const M = loadWithBondTab({ lang: "vi" });
  const bond = M.SecApp.tabs()[0];
  const byId = Object.fromEntries(bond.calcs.map(c => [c.id, c]));
  const runDemo = key => {
    const d = M.SecApp.loadDemo(key);
    assert.ok(d, `demo ${key} missing`);
    return byId[d.calc].run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
  };

  // B-06 TPCP
  const rTpcp = runDemo("bond-tpcp-price");
  assert.equal(rTpcp.errors.length, 0);
  near(rTpcp.results[0].v, 102725.96, 0.02, "B-06 Dirty");
  near(rTpcp.results[1].v, 101213.63, 0.02, "B-06 Clean");
  assert.equal(rTpcp.results[2].v, 102725);

  // TPDN YTM via tradeDate + T+1
  const rYield = runDemo("bond-tpdn-yield");
  assert.equal(rYield.errors.length, 0);
  const checkP = M.BondPricing.priceFromYield({
    par: 100000, rate: 0.08, frequency: 2, issue: "15/03/2025", maturity: "15/03/2028", settlement: "15/09/2026", basis: 1, yieldRate: rYield.results[0].v,
  });
  near(checkP.value.clean, 101500, 1e-4, "TPDN YTM round-trip");
  assert.ok(rYield.steps[0].includes("T+1"));

  // B-07 TPRL settlement
  const rSettle = runDemo("bond-tprl-settle");
  assert.equal(rSettle.errors.length, 0);
  assert.equal(rSettle.results[1].v, 1029986300); // Gross
  assert.equal(rSettle.results[4].v, 55619); // Exchange fee
  assert.equal(rSettle.results[7].v, 1029986); // Sell PIT 0.1%
  assert.equal(rSettle.results[0].v, 1029986300 - 55619 - 1029986); // Net seller proceeds

  // B-08 Floating + weekend roll
  const rFloat = runDemo("bond-tprl-float");
  assert.equal(rFloat.errors.length, 0);
  assert.equal(rFloat.results[0].v, 4463014);
  assert.equal(M.DayCount.toIso(rFloat.extra.rows[0].payDate), "2026-08-17");
  assert.equal(rFloat.extra.rows[0].rolled, true);

  // Odd first cashflow schedule + PV cross-check
  const rCf = runDemo("bond-odd-first");
  assert.equal(rCf.errors.length, 0);
  assert.equal(rCf.extra.rows.length, 5);
  assert.equal(rCf.extra.rows[0].oddFirst, true);
  const directP = M.BondPricing.priceFromYield({
    par: 100000, rate: 0.06, frequency: 2, issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028", settlement: "15/05/2026", basis: 1, yieldRate: 0.058,
  });
  near(rCf.extra.totals.pv, directP.value.dirty, 1e-4, "Cashflow PV matches Dirty Price");

  // B-05 Duration & shock table
  const rDur = byId["bond-duration"].run({
    par: 100, redemption: "", rate: 0.08, frequency: "2", issue: "", firstCoupon: "",
    maturity: "01/01/2016", settleMode: "direct", settlement: "01/01/2008", tradeDate: "01/01/2008", tPlus: "1",
    basis: "1", recordDate: "", yieldRate: 0.09, shockBps: 50,
  });
  assert.equal(rDur.errors.length, 0);
  near(rDur.results[0].v, 5.73567, 1e-5, "B-05 Modified");
  near(rDur.results[1].v, 5.993775, 1e-5, "B-05 Macaulay");
  assert.equal(rDur.extra.shocks.length, 5);

  // Horizon return
  const rHor = byId["bond-horizon"].run(M.Calc.defaults(byId["bond-horizon"]));
  assert.equal(rHor.errors.length, 0);
  const expFv = 102000 + 3000 * 1.05 ** (184 / 365);
  near(rHor.results[2].v, expFv, 1e-2, "Horizon FV");
  near(rHor.results[0].v, expFv / 100000 - 1, 1e-5, "Horizon R_ann");
});

test("error demos flag exact badFields with ✖ messages", () => {
  const M = loadWithBondTab({ lang: "vi" });
  const byId = Object.fromEntries(M.SecApp.tabs()[0].calcs.map(c => [c.id, c]));

  M.SecApp.loadDemo("bond-bad-dates");
  const r1 = byId["bond-price-from-yield"].run(M.SecApp.snapshot().inputs);
  assert.ok(r1.errors.length > 0 && r1.errors[0].startsWith("✖"));
  assert.ok(r1.badFields.includes("settlement") && r1.badFields.includes("maturity"));

  M.SecApp.loadDemo("bond-bad-price");
  const r2 = byId["bond-yield-from-price"].run(M.SecApp.snapshot().inputs);
  assert.ok(r2.errors.length > 0 && r2.errors[0].startsWith("✖"));
  assert.ok(r2.badFields.includes("price"));

  // Bad coupon line in horizon calc
  const r3 = byId["bond-horizon"].run({ ...M.Calc.defaults(byId["bond-horizon"]), couponsText: "99/99/2026  3000" });
  assert.ok(r3.errors.length > 0 && r3.badFields.includes("couponsText"));
});

test("coupon lines and amortizing percents read 3,000 and 12,5 alike in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadWithBondTab({ lang });
    const amounts = (text, dirty) => [...M.BondCalcsFloatHorizon.parseCouponLines(text, dirty).coupons].map(c => c.amount);
    assert.deepEqual(amounts("01/07/2026\t3,000\n01/01/2027\t3.000", 100000), [3000, 3000], lang);
    assert.deepEqual(amounts("01/07/2026  3000", 100000), [3000], lang);
    assert.deepEqual(amounts("01/07/2026  3,125", 101.5), [3.125], `${lang}: prices per 100 use decimals`);
    for (const bad of ["01/07/2026\t3000\t150", "01/07/2026 3000 5%", "01/07/2026\t3,000 - 5%", "01/07/2026\t01/01/2027\t3000"])
      assert.equal(M.BondCalcsFloatHorizon.parseCouponLines(bad, 100000).errors.length, 1, `${lang} ${bad}: two values are not glued into one amount`);
    const run = amortPcts => { const c = M.SecApp.tabs()[0].calcs.find(x => x.id === "bond-cashflow"); return c.run({ ...M.Calc.defaults(c), amortPcts }); };
    const good = run("0, 25, 25, 25, 25");
    assert.equal(good.errors.length, 0, good.errors.join());
    assert.deepEqual([...run("0; 12,5; 37,5; 25; 25").extra.rows].map(r => r.principal), [0, 12500, 37500, 25000, 25000], lang);
    assert.deepEqual([...run("0, 12,5, 37,5, 25, 25").extra.rows].map(r => r.principal), [0, 12500, 37500, 25000, 25000], lang);
  }
});

test("fixed period rates of a floater read 9,2 and 9.2 alike in VI and EN, with 4 decimals kept", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadWithBondTab({ lang });
    const field = M.SecApp.tabs()[0].calcs.find(x => x.id === "bond-floating").fields.find(x => x.k === "periodRates");
    for (const text of ["9,2  8,8", "9.2, 8.8", "9,2, 8,8", "9.2; 8.8", "9.200 8,800"]) {
      assert.deepEqual([...M.BondForm.storedVal(field, text)], [9.2, 8.8], `${lang} ${text}`);
    }
    assert.deepEqual([...M.BondForm.storedVal(field, "5,7375 5.6250")], [5.7375, 5.625], lang);
    assert.equal(M.BondForm.storedVal(field, " "), "");
    assert.equal(M.BondForm.storedVal(field, "9,2 abc"), "9,2 abc", "unreadable text stays as typed and is flagged");
  }
});

test("BondForm.buildCsv respects locale separator, UTF-8 BOM, negative numbers, and formula guard", () => {
  const VI = loadWithBondTab({ lang: "vi" });
  const csvVi = VI.BondForm.buildCsv(["Kỳ", "Số tiền", "Ghi chú"], [[1, -1250.5, "=SUM(A1)"]]);
  assert.ok(csvVi.startsWith("\uFEFF"));
  assert.ok(csvVi.includes(";"));
  assert.ok(csvVi.includes(";-1250,5;"));
  assert.ok(csvVi.includes("'=SUM(A1)"));

  const EN = loadWithBondTab({ lang: "en" });
  const csvEn = EN.BondForm.buildCsv(["Period", "Amount", "Note"], [[1, -1250.5, "ok, \"quoted\""]]);
  assert.ok(csvEn.startsWith("\uFEFF"));
  assert.ok(csvEn.includes("1,-1250.5,\"ok, \"\"quoted\"\"\""));
});

test("share link round-trip restores bond calc + inputs and sanitizes untrusted values", async () => {
  const M = loadWithBondTab({ lang: "vi" });
  M.SecApp.loadDemo("bond-odd-first");
  const snap = M.SecApp.snapshot();
  const encoded = await M.ShareCodec.encode(snap);
  const M2 = loadWithBondTab({ lang: "vi" });
  const decoded = await M2.ShareCodec.decode(encoded);
  assert.equal(M2.SecApp.applyShare(decoded), true);
  assert.equal(M2.SecApp.state().tab, "bond");
  assert.equal(M2.SecApp.state().calc, "bond-cashflow");
  assert.equal(M2.SecApp.snapshot().inputs.firstCoupon, "15/06/2026");
  assert.equal(M2.SecApp.snapshot().inputs.recordDaysBefore, 5);

  // Untrusted enum value falls back to default
  const badPayload = { v: 1, tab: "bond", calc: "bond-cashflow", inputs: { adjustRule: "<script>", par: 200000 } };
  assert.equal(M2.SecApp.applyShare(badPayload), true);
  assert.equal(M2.SecApp.snapshot().inputs.adjustRule, "following");
  assert.equal(M2.SecApp.snapshot().inputs.par, 200000);
});

test("EN mode produces zero Vietnamese text across all 8 calcs and 8 demos", () => {
  const EN = loadWithBondTab({ lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const bond = EN.SecApp.tabs()[0];
  for (const d of bond.demos) {
    assert.ok(!VI_RE.test(EN.T(d.label)), `Untranslated demo label: ${d.label}`);
  }
  for (const spec of bond.calcs) {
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

test("no duplicate top-level const across template and bond partial", () => {
  const tpl = read("vn-securities-calculator.template.html");
  const partial = read("partials/tab-bond-includes.html");
  const includes = [...tpl.matchAll(/\/\/\s*@include\s+(\S+\.js)/g), ...partial.matchAll(/\/\/\s*@include\s+(\S+\.js)/g)].map(m => m[1]);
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
