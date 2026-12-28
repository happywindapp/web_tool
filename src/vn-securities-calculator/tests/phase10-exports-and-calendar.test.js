// Tests for Phase 10: Excel formula export (B-01..B-05, F-05), dev test-case JSON round-trip (all 33 calcs), RFC 5545 .ics export, reverse T+n (2025-2027), and T-bill sample.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const M = loadModules({ lang: "en", tabs: true });
const VI = loadModules({ lang: "vi", tabs: true });

const findCalc = (mod, id) => mod.SecApp.tabs().flatMap(t => t.calcs).find(c => c.id === id);

test("Excel formulas match benchmark cases B-01..B-05 and F-05, and non-Excel calcs return empty", () => {
  // B-01: PRICE (basis 0)
  const priceSpec = findCalc(M, "bond-price-from-yield");
  const b01 = {
    par: 100, redemption: "", rate: 0.0575, frequency: "2",
    issue: "", firstCoupon: "", maturity: "15/11/2017",
    settleMode: "direct", settlement: "15/02/2008", basis: "0", recordDate: "", yieldRate: 0.065,
  };
  const b01Res = M.CalcRunner.run(priceSpec, b01, { profile: M.SecProfile.get() });
  const b01En = M.SecExport.excelItems(priceSpec, b01, b01Res, {}, ",");
  assert.equal(b01En[0].formula, "=PRICE(DATE(2008,2,15),DATE(2017,11,15),0.0575,0.065,100,2,0)");
  const b01Vi = VI.SecExport.excelItems(findCalc(VI, "bond-price-from-yield"), b01, b01Res, {}, ";");
  assert.equal(b01Vi[0].formula, "=PRICE(DATE(2008;2;15);DATE(2017;11;15);0,0575;0,065;100;2;0)");

  // Odd-first coupon uses ODDFPRICE
  const odd = {
    par: 100000, redemption: "", rate: 0.06, frequency: "2",
    issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028",
    settleMode: "direct", settlement: "15/05/2026", basis: "1", recordDate: "", yieldRate: 0.058,
  };
  const oddItems = M.SecExport.excelItems(priceSpec, odd, M.CalcRunner.run(priceSpec, odd, {}), {}, ",");
  assert.equal(oddItems[0].formula, "=ODDFPRICE(DATE(2026,5,15),DATE(2028,6,15),DATE(2026,4,1),DATE(2026,6,15),0.06,0.058,100,2,1)");

  // B-02: YIELD (basis 0)
  const yieldSpec = findCalc(M, "bond-yield-from-price");
  const b02 = {
    par: 100, redemption: "", rate: 0.0575, frequency: "2",
    issue: "", firstCoupon: "", maturity: "15/11/2016",
    settleMode: "direct", settlement: "15/02/2008", basis: "0", recordDate: "",
    priceType: "clean", price: 95.04287, couponTaxRate: "0", callDate: "", callPrice: "",
  };
  const b02Items = M.SecExport.excelItems(yieldSpec, b02, M.CalcRunner.run(yieldSpec, b02, {}), {}, ",");
  assert.equal(b02Items[0].formula, "=YIELD(DATE(2008,2,15),DATE(2016,11,15),0.0575,95.04287,100,2,0)");

  // B-03: ACCRINT (basis 0) via bond-price-from-yield
  const b03 = {
    par: 1000, redemption: "", rate: 0.1, frequency: "2",
    issue: "01/03/2008", firstCoupon: "31/08/2008", maturity: "28/02/2010",
    settleMode: "direct", settlement: "01/05/2008", basis: "0", recordDate: "", yieldRate: 0.08,
  };
  const b03Items = M.SecExport.excelItems(priceSpec, b03, M.CalcRunner.run(priceSpec, b03, {}), {}, ",");
  const acc = b03Items.find(x => x.formula.startsWith("=ACCRINT("));
  assert.ok(acc, "ACCRINT formula should be present");
  assert.equal(acc.formula, "=ACCRINT(DATE(2008,3,1),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0)");

  // B-04: COUPPCD / COUPNCD / COUPDAYS / COUPDAYBS / COUPDAYSNC / COUPNUM
  const cfSpec = findCalc(M, "bond-cashflow");
  const b04 = {
    par: 100, redemption: "", rate: 0.06, frequency: "2",
    issue: "", firstCoupon: "", maturity: "15/11/2008",
    settleMode: "direct", settlement: "25/01/2007", basis: "1", recordDate: "",
    adjustRule: "unadjusted", adjusted: "no", recordDaysBefore: 0, yieldRate: "", amortPcts: "",
  };
  const b04Items = M.SecExport.excelItems(cfSpec, b04, M.CalcRunner.run(cfSpec, b04, {}), {}, ",");
  assert.ok(b04Items.some(x => x.formula === "=COUPPCD(DATE(2007,1,25),DATE(2008,11,15),2,1)"));
  assert.ok(b04Items.some(x => x.formula === "=COUPNCD(DATE(2007,1,25),DATE(2008,11,15),2,1)"));
  assert.ok(b04Items.some(x => x.formula === "=COUPDAYS(DATE(2007,1,25),DATE(2008,11,15),2,1)"));
  assert.ok(b04Items.some(x => x.formula === "=COUPNUM(DATE(2007,1,25),DATE(2008,11,15),2,1)"));

  // B-05: DURATION & MDURATION (basis 1)
  const durSpec = findCalc(M, "bond-duration");
  const b05 = {
    par: 100, redemption: "", rate: 0.08, frequency: "2",
    issue: "", firstCoupon: "", maturity: "01/01/2016",
    settleMode: "direct", settlement: "01/01/2008", basis: "1", recordDate: "",
    yieldRate: 0.09, shockBps: 50,
  };
  const b05Items = M.SecExport.excelItems(durSpec, b05, M.CalcRunner.run(durSpec, b05, {}), {}, ",");
  assert.equal(b05Items[0].formula, "=DURATION(DATE(2008,1,1),DATE(2016,1,1),0.08,0.09,2,1)");
  assert.equal(b05Items[1].formula, "=MDURATION(DATE(2008,1,1),DATE(2016,1,1),0.08,0.09,2,1)");

  // F-05: XIRR table + formula
  const perfSpec = findCalc(M, "fn-performance");
  const f05 = {
    perfMode: "xirr",
    cashflowsText: "01/01/2008, -10000\n01/03/2008, 2750\n30/10/2008, 4250\n15/02/2009, 3250\n01/04/2009, 2750",
    subReturnsText: "", totalDays: "", navSeriesText: "",
  };
  const f05Items = M.SecExport.excelItems(perfSpec, f05, M.CalcRunner.run(perfSpec, f05, {}), {}, ",");
  assert.equal(f05Items[0].formula, "=XIRR(B2:B6,A2:A6)");
  assert.equal(f05Items[0].sheetRows.length, 7);
  assert.equal(f05Items[0].sheetRows[1][0], "=DATE(2008,1,1)");
  assert.equal(f05Items[0].sheetRows[1][1], "-10000");

  // Non-Excel calcs (including BSM which has no Microsoft Excel benchmark in docs) do not emit formulas
  assert.equal(M.SecExport.excelItems(findCalc(M, "dv-cw-bsm"), {}, { results: [], errors: [] }).length, 0);
  assert.equal(M.SecExport.excelItems(findCalc(M, "eq-trade-fee"), {}, { results: [], errors: [] }).length, 0);

  // formatExcelCopy guards labels while preserving leading '=' on formula
  const copied = M.SecExport.formatExcelCopy([{ label: "=EVIL()", formula: "=PRICE(1,2)", note: "+NOTE" }]);
  assert.ok(copied.startsWith("'=EVIL(): =PRICE(1,2)"));
  assert.ok(copied.includes("\n'+NOTE"));
});

test("Test-case JSON round-trips through CalcRunner with exact unrounded expected values for all 33 calculators", () => {
  const all = M.SecApp.tabs().flatMap(t => t.calcs);
  assert.equal(all.length, 33);
  const profile = M.SecProfile.get();
  for (const spec of all) {
    const vals = M.CalcRunner.defaults(spec, { profile, app: M.SecApp });
    const res = M.CalcRunner.run(spec, vals, { profile, app: M.SecApp });
    assert.equal(res.errors.length, 0, `${spec.id} default run errors: ${res.errors.join("; ")}`);
    const tc = JSON.parse(JSON.stringify(M.SecExport.buildTestCase(spec, vals, res, profile, "2026-12-28")));
    assert.equal(tc.tool, "vn-securities-calculator");
    assert.equal(tc.calc, spec.id);
    assert.equal(tc.date, "2026-12-28");
    assert.ok(tc.expected.length > 0, `${spec.id} should have expected outputs`);

    const rerun = M.CalcRunner.run(spec, tc.inputs, { profile: tc.profile, app: M.SecApp });
    assert.equal(rerun.errors.length, 0, `${spec.id} rerun errors`);
    assert.equal(rerun.results.length, tc.expected.length, `${spec.id} result count mismatch`);
    for (let i = 0; i < tc.expected.length; i++) {
      assert.equal(rerun.results[i].label, tc.expected[i].label);
      const got = rerun.results[i].text != null ? rerun.results[i].text : rerun.results[i].v;
      if (typeof tc.expected[i].value === "number") {
        assert.ok(Math.abs(got - tc.expected[i].value) <= 1e-12, `${spec.id}[${i}] ${tc.expected[i].label}: ${got} vs ${tc.expected[i].value}`);
      } else {
        assert.equal(got, tc.expected[i].value);
      }
    }
  }
});

test("ICS export generates valid RFC 5545 CRLF, stable UIDs, escaped text, and UTF-8 safe 75-byte folding", () => {
  const enc = new TextEncoder();
  const longVi = "Ngày đăng ký cuối cùng hưởng lãi trái phiếu doanh nghiệp phát hành riêng lẻ kỳ số 12, tại sở; đường\\nhánh";
  const folded = VI.SecIcs.foldLine("SUMMARY:" + VI.SecIcs.escapeText(longVi));
  const chunks = folded.split("\r\n");
  assert.ok(chunks.length >= 2);
  for (let i = 0; i < chunks.length; i++) {
    assert.ok(enc.encode(chunks[i]).length <= 75, `Line ${i} exceeds 75 bytes: ${enc.encode(chunks[i]).length}`);
    if (i > 0) assert.ok(chunks[i].startsWith(" "), "Continuation line must start with single space");
  }
  const unfolded = chunks.map((c, i) => (i > 0 ? c.slice(1) : c)).join("");
  assert.equal(unfolded, "SUMMARY:" + VI.SecIcs.escapeText(longVi));
  assert.ok(!unfolded.includes("\uFFFD"));
  assert.ok(unfolded.includes("\\,"));
  assert.ok(unfolded.includes("\\;"));
  assert.ok(unfolded.includes("\\\\"));

  // Full calendar from bond cashflow + futures expiry
  const cfSpec = findCalc(VI, "bond-cashflow");
  const cfVals = VI.CalcRunner.defaults(cfSpec, {});
  const cfRes = VI.CalcRunner.run(cfSpec, cfVals, {});
  const cfEvs = cfSpec.icsEvents(cfVals, cfRes);
  assert.ok(cfEvs.length >= 5);
  const ics1 = VI.SecIcs.buildIcs(cfEvs, { dtstamp: "20261228T090000Z" });
  const ics2 = VI.SecIcs.buildIcs(cfEvs, { dtstamp: "20261228T090000Z" });
  assert.equal(ics1, ics2, "UIDs and output must be deterministic");
  assert.ok(ics1.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics1.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics1.includes("DTSTART;VALUE=DATE:"));
  assert.ok(ics1.includes("DTEND;VALUE=DATE:"));
  assert.ok(ics1.includes("UID:bond-rec-"));
  assert.ok(ics1.includes("UID:bond-pay-"));
  assert.ok(!/[^\r]\n/.test(ics1), "All line endings must be CRLF");

  const futEvs = VI.SecIcs.futuresExpiryEvents(2026, VI.SecUtil.yearExpirySchedule(2026));
  assert.equal(futEvs.length, 12 + 4 + 4);
  const futIcs = VI.SecIcs.buildIcs(futEvs, { dtstamp: "20261228T090000Z" });
  for (const line of futIcs.split("\r\n")) assert.ok(enc.encode(line).length <= 75);
});

test("Reverse T+n holds for every single day in 2025-2027 (including Saturday 20/06/2026 -> 17/06/2026)", () => {
  // Exact spec example: target Saturday 20/06/2026, T+2 -> Wednesday 17/06/2026
  const ex = VI.SecUtil.reverseTPlus("20/06/2026", 2);
  assert.equal(VI.DayCount.toVn(ex), "17/06/2026");
  const lk = VI.SecUtil.reverseLookup("20/06/2026");
  assert.equal(lk.t2, "17/06/2026");
  assert.equal(lk.ok, false);
  assert.equal(lk.anchor, "19/06/2026");

  // Exhaustive property check over all 1,095 days of 2025–2027 for T+1, T+2, T+3
  const start = VI.DayCount.toJd("2025-01-01");
  const end = VI.DayCount.toJd("2027-12-31");
  for (let x = start; x <= end; x++) {
    for (const n of [1, 2, 3]) {
      const t = VI.SecUtil.reverseTPlus(x, n);
      assert.ok(Number.isInteger(t), `null for ${VI.DayCount.toIso(x)} T+${n}`);
      assert.ok(VI.TradingDays.isTradingDay(t).ok, `trade date must be trading day: ${VI.DayCount.toIso(t)}`);
      const settle = VI.TradingDays.addTradingDays(t, n);
      assert.ok(settle <= x, `T+${n} of ${VI.DayCount.toIso(t)} (${VI.DayCount.toIso(settle)}) must be <= ${VI.DayCount.toIso(x)}`);
      const nextT = VI.TradingDays.addTradingDays(t, 1);
      const nextSettle = VI.TradingDays.addTradingDays(nextT, n);
      assert.ok(nextSettle > x, `T+${n} of next session ${VI.DayCount.toIso(nextT)} (${VI.DayCount.toIso(nextSettle)}) must be > ${VI.DayCount.toIso(x)}`);
    }
  }
});

test("bond-tbill sample computes 98,044.48 and T-bill keywords resolve bond-price-from-yield", () => {
  const bond = VI.SecApp.tabs().find(t => t.id === "bond");
  const demo = bond.demos.find(d => d.key === "bond-tbill");
  assert.ok(demo, "bond-tbill demo must exist");
  const spec = findCalc(VI, demo.calc);
  const res = VI.CalcRunner.run(spec, demo.inputs, {});
  assert.equal(res.errors.length, 0);
  const clean = res.results.find(r => r.label === "Giá sạch (Clean Price)").v;
  assert.ok(Math.abs(clean - 98044.482647) <= 0.01, `T-bill clean price: ${clean}`);

  const all = VI.SecApp.tabs().flatMap(t => t.calcs);
  for (const q of ["tín phiếu", "T-bill", "zero coupon"]) {
    const hits = VI.SecView.search(q, all);
    assert.ok(hits.some(c => c.id === "bond-price-from-yield"), `Query "${q}" must match bond-price-from-yield`);
  }
});

test("no duplicate top-level const with Phase 10 modules", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const tpl = fs.readFileSync(path.join(__dirname, "..", "vn-securities-calculator.template.html"), "utf8");
  const includes = [...tpl.matchAll(/@include (\S+\.js)/g)].map(m => m[1]);
  const seen = new Set();
  for (const inc of includes) {
    const src = fs.readFileSync(path.join(__dirname, "..", inc), "utf8");
    for (const m of src.matchAll(/^const\s+([A-Za-z_$][\w$]*)\s*=/gm)) {
      assert.ok(!seen.has(m[1]), `Duplicate global const ${m[1]} in ${inc}`);
      seen.add(m[1]);
    }
  }
});
