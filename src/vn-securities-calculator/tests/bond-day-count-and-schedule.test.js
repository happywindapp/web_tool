// Tests for DayCount (basis 0–4) and CouponSchedule (Excel B-04, odd first coupon ICMA, holiday rolling, ex-interest).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const M = loadModules({ lang: "vi" });
const { DayCount, CouponSchedule } = M;
const near = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""}: ${a} vs ${b} (tol ${tol})`);

test("DayCount: basis 0–4 yearFrac & couponDays match Excel rules", () => {
  // US 30/360 (basis 0): Jan 31 -> Mar 31 = 60 days; Feb 28 2026 -> Feb 28 2027 = 360 days
  assert.equal(DayCount.dayDiff("2026-01-31", "2026-03-31", 0), 60);
  assert.equal(DayCount.dayDiff("2026-02-28", "2027-02-28", 0), 360);
  // European 30E/360 (basis 4): Jan 31 -> Mar 31 = 60, Jan 30 -> Mar 31 = 60 (d2 clamped to 30)
  assert.equal(DayCount.dayDiff("2026-01-30", "2026-03-31", 4), 60);
  assert.equal(DayCount.dayDiff("2026-01-15", "2026-03-31", 4), 75);
  assert.equal(DayCount.dayDiff("2026-01-15", "2026-03-31", 0), 76);

  // Act/360 (basis 2) & Act/365F (basis 3) on leap year 2024
  const y2 = DayCount.yearFrac("2024-01-01", "2025-01-01", 2);
  near(y2.value, 366 / 360, 1e-12, "Act/360 leap year");
  const y3 = DayCount.yearFrac("2024-01-01", "2025-01-01", 3);
  near(y3.value, 366 / 365, 1e-12, "Act/365F leap year");
  const y1 = DayCount.yearFrac("2024-01-01", "2025-01-01", 1);
  near(y1.value, 1, 1e-12, "Act/Act full leap year");
  assert.ok(y1.steps.length >= 2);

  // Accepts dd/mm/yyyy format as well
  assert.equal(DayCount.toIso(DayCount.toJd("15/06/2026")), "2026-06-15");
  assert.equal(DayCount.couponDays("2026-01-01", "2026-07-01", 2, 3).value, 182.5);
  assert.ok(DayCount.yearFrac("bad", "2026-01-01", 1).error);
});

test("B-04: Excel COUPPCD / COUPNCD / COUPDAYS / COUPNUM (basis 1)", () => {
  const res = CouponSchedule.coupInfo({
    settlement: "2007-01-25",
    maturity: "2008-11-15",
    frequency: 2,
    basis: 1,
  });
  assert.equal(res.error, null);
  assert.equal(DayCount.toIso(res.value.pcd), "2006-11-15");
  assert.equal(DayCount.toIso(res.value.ncd), "2007-05-15");
  assert.equal(res.value.coupDays, 181);
  assert.equal(res.value.coupNum, 4);
  assert.equal(res.value.coupDayBs, 71);
  assert.equal(res.value.coupDaysNc, 110);
  assert.ok(res.steps.length >= 2);
});

test("CouponSchedule: short & long odd first coupon (ICMA quasi-coupon periods)", () => {
  // Short odd first: issue 2026-04-01, firstCoupon 2026-06-15, maturity 2028-06-15, f=2
  // Quasi-period: 2025-12-15 -> 2026-06-15 (182 days); issue->first = 75 days
  const shortRes = CouponSchedule.generate({
    issue: "2026-04-01",
    firstCoupon: "2026-06-15",
    maturity: "2028-06-15",
    frequency: 2,
    basis: 1,
  });
  assert.equal(shortRes.error, null);
  assert.equal(shortRes.value.periods.length, 5);
  assert.ok(shortRes.value.oddFirst.isShort);
  near(shortRes.value.periods[0].stubPeriods, 75 / 182, 1e-12, "short stub fraction");

  // Long odd first: issue 2025-10-01, firstCoupon 2026-06-15 (quasi 2025-06-15->2025-12-15 [183d] + 2025-12-15->2026-06-15 [182d])
  const longRes = CouponSchedule.generate({
    issue: "2025-10-01",
    firstCoupon: "2026-06-15",
    maturity: "2028-06-15",
    frequency: 2,
    basis: 1,
  });
  assert.equal(longRes.error, null);
  assert.ok(longRes.value.oddFirst.isLong);
  near(longRes.value.periods[0].stubPeriods, 75 / 183 + 1, 1e-12, "long stub fraction");
});

test("CouponSchedule: holiday rolling via TradingDays (Tet 2026 + weekend) & recordDate ex-interest", () => {
  // Coupon falls on 2026-02-18 (Tet Binh Ngo) -> Following rolls payDate to 2026-02-23
  const tet = CouponSchedule.generate({
    issue: "2025-08-18",
    maturity: "2026-08-18",
    frequency: 2,
    basis: 3,
    adjustRule: "following",
    adjusted: false,
    recordDaysBefore: 5,
  });
  assert.equal(tet.error, null);
  const p1 = tet.value.periods[0];
  assert.equal(DayCount.toIso(p1.accrualEnd), "2026-02-18");
  assert.equal(DayCount.toIso(p1.payDate), "2026-02-23");
  assert.equal(p1.rolled, true);
  assert.equal(p1.days, 184); // Unadjusted: accrual days unchanged

  // Ex-interest check when settlement > recordDate and < NCD
  const ex = CouponSchedule.coupInfo({
    settlement: "2026-06-10",
    maturity: "2028-06-15",
    frequency: 2,
    basis: 1,
    recordDate: "2026-06-05",
  });
  assert.equal(ex.error, null);
  assert.equal(ex.value.exInterest, true);
});
