// Benchmark & edge-case tests for BondPricing & BondRisk: Excel B-01..B-05 (tol <= 1e-6), VN B-06..B-08 (tol <= 1 VND), N=1, ex-interest, non-convergence, EN i18n.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const M = loadModules({ lang: "vi" });
const { DayCount, BondPricing, BondRisk } = M;
const near = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: got ${a}, want ${b} (diff ${Math.abs(a - b)} > ${tol})`);

test("B-01: Excel PRICE (Clean, AI, Dirty — basis 0)", () => {
  const res = BondPricing.priceFromYield({
    settlement: "2008-02-15",
    maturity: "2017-11-15",
    rate: 0.0575,
    yieldRate: 0.065,
    par: 100,
    redemption: 100,
    frequency: 2,
    basis: 0,
  });
  assert.equal(res.error, null);
  assert.equal(res.value.info.coupNum, 20);
  assert.equal(res.value.info.coupDayBs, 90);
  assert.equal(res.value.info.coupDays, 180);
  near(res.value.clean, 94.634362, 1e-6, "B-01 Clean");
  near(res.value.accrued, 1.4375, 1e-6, "B-01 AI");
  near(res.value.dirty, 96.071862, 1e-6, "B-01 Dirty");
  assert.ok(res.steps.length > 0 && res.steps.length === res.formula.length);
});

test("B-02: Excel YIELD (solve YTM from Clean price — basis 0)", () => {
  const res = BondPricing.yieldFromPrice({
    settlement: "2008-02-15",
    maturity: "2016-11-15",
    rate: 0.0575,
    price: 95.04287,
    par: 100,
    redemption: 100,
    frequency: 2,
    basis: 0,
  });
  assert.equal(res.error, null);
  near(res.value, 0.065, 1e-5, "B-02 YTM");

  // Exact round-trip with B-01 price (tol <= 1e-10)
  const p = BondPricing.priceFromYield({
    settlement: "2008-02-15", maturity: "2017-11-15", rate: 0.0575, yieldRate: 0.065, par: 100, frequency: 2, basis: 0,
  });
  const rt = BondPricing.yieldFromPrice({
    settlement: "2008-02-15", maturity: "2017-11-15", rate: 0.0575, price: p.value.clean, par: 100, frequency: 2, basis: 0,
  });
  near(rt.value, 0.065, 1e-10, "B-01/B-02 exact round-trip");
});

test("B-03: Excel ACCRINT (basis 0)", () => {
  const res = BondPricing.accruedInterest({
    issue: "2008-03-01",
    firstCoupon: "2008-08-31",
    settlement: "2008-05-01",
    rate: 0.1,
    par: 1000,
    frequency: 2,
    basis: 0,
  });
  assert.equal(res.error, null);
  near(res.value, 16.666667, 1e-6, "B-03 ACCRINT");
});

test("B-05: Excel DURATION & MDURATION (basis 1) + Convexity & DV01", () => {
  const res = BondRisk.durationAndConvexity({
    settlement: "2008-01-01",
    maturity: "2016-01-01",
    rate: 0.08,
    yieldRate: 0.09,
    par: 100,
    frequency: 2,
    basis: 1,
  });
  assert.equal(res.error, null);
  near(res.value.macaulay, 5.993775, 1e-6, "B-05 Macaulay");
  near(res.value.modified, 5.735669813, 1e-6, "B-05 Modified");

  // Finite-difference check on DV01 and Convexity
  const dy = 0.0001;
  const up = BondPricing.priceFromYield({ settlement: "2008-01-01", maturity: "2016-01-01", rate: 0.08, yieldRate: 0.09 + dy, par: 100, frequency: 2, basis: 1 }).value.dirty;
  const dn = BondPricing.priceFromYield({ settlement: "2008-01-01", maturity: "2016-01-01", rate: 0.08, yieldRate: 0.09 - dy, par: 100, frequency: 2, basis: 1 }).value.dirty;
  const fdDv01 = (dn - up) / 2;
  const fdConv = (up + dn - 2 * res.value.dirty) / (res.value.dirty * dy * dy);
  near(res.value.dv01, fdDv01, 1e-5, "DV01 finite diff");
  near(res.value.convexity, fdConv, 1e-3, "Convexity finite diff");
});

test("B-06: TPCP annual GG per TT 107/2020 (Act/Act, floor to 1 VND)", () => {
  const res = BondPricing.priceFromYield({
    par: 100000,
    rate: 0.06,
    frequency: 1,
    issue: "2024-06-15",
    maturity: "2029-06-15",
    settlement: "2026-09-15",
    yieldRate: 0.055,
    basis: 1,
  });
  assert.equal(res.error, null);
  assert.equal(res.value.info.coupDayBs, 92);
  assert.equal(res.value.info.coupDays, 365);
  assert.equal(res.value.info.coupDaysNc, 273);
  assert.equal(res.value.info.coupNum, 3);
  near(res.value.accrued, 1512.33, 0.01, "B-06 AI");
  near(res.value.clean, 101213.63, 0.02, "B-06 Clean");
  near(res.value.dirty, 102725.96, 0.02, "B-06 Dirty");
  assert.equal(res.value.ggFloor, 102725);
});

test("B-07: TPRL Act/365F accrued interest + QD 1541 fee + ND 253 sell tax", () => {
  const ai = BondPricing.accruedInterest({
    par: 100000000,
    rate: 0.095,
    frequency: 2,
    pcd: "2026-03-15",
    settlement: "2026-06-19",
    basis: 3,
  });
  assert.equal(ai.error, null);
  assert.equal(ai.days, 96);
  near(ai.value, 2498630.14, 0.01, "B-07 AI raw");
  assert.equal(ai.rounded, 2498630);

  const dirtyPerBond = 100500000 + ai.rounded;
  assert.equal(dirtyPerBond, 102998630);
  const settle = BondPricing.settlementAmount({
    dirtyPerBond,
    quantity: 10,
    side: "sell",
    bondType: "tprl",
  });
  assert.equal(settle.error, null);
  assert.equal(settle.value.gross, 1029986300);
  assert.equal(settle.value.exchangeFee, 55619);
  assert.equal(settle.value.tax, 1029986);
});

test("B-08: Floating rate note + Saturday coupon rolls Following Unadjusted", () => {
  const res = BondRisk.floatingSchedule({
    par: 100000000,
    issue: "2026-02-15",
    maturity: "2027-02-15",
    frequency: 2,
    basis: 3,
    refRate: 0.065,
    spread: 0.025,
    adjustRule: "following",
    adjusted: false,
  });
  assert.equal(res.error, null);
  const p1 = res.value.firstPeriod;
  assert.equal(p1.days, 181);
  assert.equal(DayCount.toIso(p1.unadjustedEnd), "2026-08-15");
  assert.equal(DayCount.toIso(p1.payDate), "2026-08-17");
  assert.equal(p1.rolled, true);
  near(p1.coupon, 4463013.7, 0.01, "B-08 coupon raw");
  assert.equal(p1.couponRounded, 4463014);
});

test("Edge cases: N=1 closed-form, ex-interest negative AI, non-convergent yield never returns NaN, horizon return", () => {
  // N = 1 simple interest PRICE <-> YIELD round-trip
  const p1 = BondPricing.priceFromYield({
    settlement: "2026-03-01", maturity: "2026-06-15", rate: 0.06, yieldRate: 0.052, par: 100000, frequency: 2, basis: 1,
  });
  assert.equal(p1.error, null);
  assert.equal(p1.value.info.coupNum, 1);
  const y1 = BondPricing.yieldFromPrice({
    settlement: "2026-03-01", maturity: "2026-06-15", rate: 0.06, price: p1.value.clean, par: 100000, frequency: 2, basis: 1,
  });
  assert.equal(y1.error, null);
  near(y1.value, 0.052, 1e-10, "N=1 round-trip");

  // Ex-interest produces negative accrued interest
  const ex = BondPricing.accruedInterest({
    settlement: "2026-06-10", maturity: "2028-06-15", rate: 0.08, par: 100000, frequency: 2, basis: 1, recordDate: "2026-06-05",
  });
  assert.equal(ex.error, null);
  assert.equal(ex.exInterest, true);
  assert.ok(ex.value < 0);

  // Invalid / absurd inputs return explicit error, never NaN
  for (const bad of [
    BondPricing.yieldFromPrice({ settlement: "2026-06-15", maturity: "2026-06-15", rate: 0.06, price: 100 }),
    BondPricing.yieldFromPrice({ settlement: "2026-01-01", maturity: "2028-01-01", rate: 0.06, price: -10 }),
    BondPricing.yieldFromPrice({ settlement: "2026-01-01", maturity: "2028-01-01", rate: 0.06, price: 1e12 }),
    BondPricing.accruedInterest({ par: 100, rate: 0.05, pcd: "2026-01-01", settlement: "2026-03-01", frequency: 0, basis: 3 }),
    BondPricing.accruedInterest({ par: 100, rate: 0.05, pcd: "2026-01-01", settlement: "2026-03-01", frequency: 2, basis: 9 }),
  ]) {
    assert.ok(bad.error, "Expected explicit error");
    assert.equal(bad.value, null);
  }

  // Horizon return with 1 coupon reinvested
  const hr = BondRisk.horizonReturn({
    buyDirty: 100000,
    sellDirty: 102000,
    buyDate: "2026-01-01",
    sellDate: "2027-01-01",
    coupons: [{ date: "2026-07-01", amount: 3000 }],
    reinvestRate: 0.05,
    basis: 3,
  });
  assert.equal(hr.error, null);
  const expectedFv = 102000 + 3000 * 1.05 ** (184 / 365);
  near(hr.value.fvTotal, expectedFv, 1e-4, "Horizon FV");
  near(hr.value.annualizedReturn, expectedFv / 100000 - 1, 1e-6, "Horizon R_ann");
});

test("Bond engine step outputs translate cleanly in EN mode", () => {
  const EN = loadModules({ lang: "en" });
  const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const r = EN.BondRisk.durationAndConvexity({
    settlement: "2008-01-01", maturity: "2016-01-01", rate: 0.08, yieldRate: 0.09, par: 100, frequency: 2, basis: 1,
  });
  assert.equal(r.error, null);
  assert.ok(r.steps.length > 0);
  for (const line of r.steps) assert.ok(!VI_RE.test(line), `Untranslated VI step in EN: ${line}`);
});
