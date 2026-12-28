// Unit tests for Phase 08 (bond-holding-term): D-Bond 2022 benchmark, 4-term grid, forward/backward round-trip,
// compound mode vs BondRisk.horizonReturn, 4 coupon boundary cases, holiday roll, high-price warning, demo & EN i18n.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const near = (a, b, tol = 1e-4, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b}`);

const DBOND_BASE = {
  par: 100000,
  rate: 0.105,
  frequency: 1,
  basis: 3,
  issue: "30/03/2022",
  maturity: "30/03/2025",
  recordDaysBefore: 0,
  direction: "sell",
  buyDate: "08/06/2022",
  quantity: 5000,
  buyPrice: 102249,
  termMode: "days",
  termDays: 365,
  targetYield: 0.088,
  buyFeeRate: 0,
  sellFeeRate: 0,
  sellTaxRate: 0.001,
  couponTaxRate: 0.05,
  interestMode: "simple",
};

test("D-Bond 2022 matches every step down to the exact VND", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const r = M.BondHoldingTerm.compute(DBOND_BASE);
  assert.equal(r.error, null);
  const v = r.value;
  assert.equal(v.days, 365);
  assert.equal(M.DayCount.toVn(v.sellJd), "08/06/2023");
  assert.equal(v.rolled, false);
  assert.equal(v.cashIn, 511245000);
  assert.equal(v.coupons.length, 1);
  assert.equal(M.DayCount.toVn(v.coupons[0].payDate), "30/03/2023");
  assert.equal(v.couponNetTotal, 49875000);
  near(v.neededSellNet, 506359560, 1e-4, "needed sell proceeds");
  near(v.rawPrice, 101373.285285, 1e-3, "unrounded sell price");
  assert.equal(v.roundedPrice, 101373);
  assert.equal(v.actualSellNet, 506358135);
  near(v.actualYield, 0.0879972127, 1e-6, "actual yield after floor");
  assert.equal(M.Num.pct(v.actualYield, 2), "8,80%");

  // UI spec exposes actual yield right next to target yield
  const spec = M.SecApp.tabs()[0].calcs.find(c => c.id === "bond-holding-term");
  const uiRes = spec.run(M.Calc.defaults(spec));
  assert.equal(uiRes.errors.length, 0);
  assert.equal(uiRes.results[0].v, 101373);
  const actualIdx = uiRes.results.findIndex(x => x.label === "Lợi suất thật (sau làm tròn)");
  const targetIdx = uiRes.results.findIndex(x => x.label === "Lợi suất mong muốn");
  assert.equal(targetIdx, actualIdx + 1, "actual yield must appear adjacent to target yield");
});

test("4-term schedule 90/180/270/365 with 7.20/8.20/8.50/8.80% parses identically in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    const parsed = M.BondHoldingTerm.parseTermGrid("90; 7,20\n180; 8,20\n270; 8,50\n365; 8,80");
    assert.equal(parsed.errors.length, 0, `${lang}: ${parsed.errors.join("; ")}`);
    assert.equal(parsed.rows.length, 4);
    assert.deepEqual([...parsed.rows.map(x => x.days)], [90, 180, 270, 365]);
    const grid = M.BondHoldingTerm.computeScheduleGrid(DBOND_BASE, parsed.rows);
    assert.equal(grid.errors.length, 0);
    assert.equal(grid.rows.length, 4);
    assert.equal(grid.rows[3].roundedPrice, 101373, `${lang}: 365d term must match D-Bond 2022`);
    assert.ok(grid.rows[0].coupons.length === 0 && grid.rows[3].coupons.length === 1);
  }
});

test("forward then backward round-trip (buy -> sell -> buy) stays within 1 VND", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  for (const mode of ["simple", "compound"]) {
    const fwd = M.BondHoldingTerm.compute({ ...DBOND_BASE, interestMode: mode, buyFeeRate: 0.001, sellFeeRate: 0.001 });
    assert.equal(fwd.error, null);
    const bwd = M.BondHoldingTerm.compute({
      ...DBOND_BASE,
      interestMode: mode,
      buyFeeRate: 0.001,
      sellFeeRate: 0.001,
      direction: "buy",
      sellPrice: fwd.value.roundedPrice,
    });
    assert.equal(bwd.error, null);
    assert.ok(Math.abs(bwd.value.roundedPrice - DBOND_BASE.buyPrice) <= 1, `${mode}: diff > 1 VND (${bwd.value.roundedPrice} vs ${DBOND_BASE.buyPrice})`);
  }
});

test("compound mode with zero fees and taxes matches BondRisk.horizonReturn", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const params = {
    ...DBOND_BASE,
    interestMode: "compound",
    buyFeeRate: 0,
    sellFeeRate: 0,
    sellTaxRate: 0,
    couponTaxRate: 0,
  };
  const r = M.BondHoldingTerm.compute(params);
  assert.equal(r.error, null);
  const v = r.value;
  const hr = M.BondRisk.horizonReturn({
    buyDirty: v.buyPrice,
    sellDirty: v.roundedPrice,
    buyDate: v.buyJd,
    sellDate: v.sellJd,
    coupons: v.coupons.map(c => ({ date: M.DayCount.toIso(c.payDate), amount: c.grossPerBond })),
    reinvestRate: v.actualYield,
    basis: 3,
  });
  assert.equal(hr.error, null);
  near(v.actualYield, hr.value.annualizedReturn, 1e-9, "compound actual yield vs BondRisk.horizonReturn");
});

test("coupon case 1: holding term with no coupon", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const r = M.BondHoldingTerm.compute({ ...DBOND_BASE, termMode: "days", termDays: 180 });
  assert.equal(r.error, null);
  assert.equal(r.value.coupons.length, 0);
  assert.equal(r.value.couponNetTotal, 0);
});

test("coupon case 2: holding term covering 2 coupons", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const r = M.BondHoldingTerm.compute({ ...DBOND_BASE, termMode: "date", sellDate: "08/06/2024" });
  assert.equal(r.error, null);
  assert.equal(r.value.coupons.length, 2);
  assert.equal(r.value.couponNetTotal, 49875000 * 2);
});

test("coupon case 3: selling on exact coupon payment date receives that coupon", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const r = M.BondHoldingTerm.compute({ ...DBOND_BASE, termMode: "date", sellDate: "30/03/2023", adjustSell: false });
  assert.equal(r.error, null);
  assert.equal(r.value.coupons.length, 1);
  assert.equal(M.DayCount.toVn(r.value.coupons[0].payDate), "30/03/2023");
  assert.equal(r.value.coupons[0].paidAfterSell, false);
});

test("coupon case 4: selling after record date but before payment date still receives coupon", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  // Payment date 30/03/2023 (Thu); 10 trading days before is 16/03/2023 (Thu). Sell on 22/03/2023.
  const r = M.BondHoldingTerm.compute({
    ...DBOND_BASE,
    recordDaysBefore: 10,
    termMode: "date",
    sellDate: "22/03/2023",
    adjustSell: false,
  });
  assert.equal(r.error, null);
  assert.equal(r.value.coupons.length, 1);
  assert.ok(r.value.coupons[0].recordDate < r.value.sellJd);
  assert.ok(r.value.coupons[0].payDate > r.value.sellJd);
  assert.equal(r.value.coupons[0].paidAfterSell, true);
  assert.ok(r.warnings.some(w => w.includes("ngày trả sau ngày bán")));
});

test("weekend sell date rolls forward to next trading day and warns", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  // 10/06/2023 is Saturday -> rolls to Monday 12/06/2023
  const r = M.BondHoldingTerm.compute({ ...DBOND_BASE, termMode: "date", sellDate: "10/06/2023" });
  assert.equal(r.error, null);
  assert.equal(r.value.rolled, true);
  assert.equal(M.DayCount.toVn(r.value.sellJd), "12/06/2023");
  assert.equal(r.value.days, 369);
  assert.ok(r.warnings.some(w => w.includes("dời sang phiên kế tiếp")));
});

test("excessively high target yield warns without blocking", () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const r = M.BondHoldingTerm.compute({ ...DBOND_BASE, targetYield: 0.45 });
  assert.equal(r.error, null);
  assert.ok(r.value.roundedPrice > DBOND_BASE.par * 1.25);
  assert.ok(r.warnings.some(w => w.includes("vượt xa mệnh giá")));
});

test("demo bond-holding-term loads cleanly and translates fully to EN", () => {
  const EN = loadModules({ tabs: true, lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const d = EN.SecApp.loadDemo("bond-holding-term");
  assert.ok(d, "demo bond-holding-term must exist");
  assert.equal(d.calc, "bond-holding-term");
  assert.ok(!VI_RE.test(EN.T(d.label)), `untranslated demo label: ${d.label}`);
  const spec = EN.SecApp.tabs()[0].calcs.find(c => c.id === "bond-holding-term");
  const res = spec.run(EN.SecApp.snapshot().inputs);
  assert.equal(res.errors.length, 0);
  assert.equal(res.results[0].v, 101373);
  for (const r of res.results) {
    assert.ok(!VI_RE.test(EN.T(r.label)), `untranslated result label: ${r.label}`);
    if (r.unit) assert.ok(!VI_RE.test(EN.T(r.unit)), `untranslated unit: ${r.unit}`);
  }
  for (const s of [...res.steps, ...res.warnings]) {
    assert.ok(!VI_RE.test(s), `untranslated step/warn: ${s}`);
  }
});
