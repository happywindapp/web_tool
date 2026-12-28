// Unit tests for Phase 07: Covered warrant adjustment under corporate actions (QD 34/QD-SGDHCM Art. 9 & Art. 12.1).
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const VI_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const near = (a, b, tol = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}`);

test("CwAdjust.adjust matches single-event and chained two-event benchmarks without intermediate rounding", () => {
  const M = loadModules({ lang: "vi", tabs: true });

  // Case 1: 31,850 -> 28,950 (10% stock dividend, tick-rounded)
  const c1 = M.CwAdjust.adjust({ strike: 29000, ratio: 2, refBefore: 31850, refAfter: 28950 });
  assert.equal(c1.error, undefined);
  assert.equal(c1.strike, 26359);
  assert.equal(c1.ratio, 1.8179);
  near(c1.factor, 28950 / 31850, 1e-12, "single factor");

  // Case 2: event 1 (500 VND cash div: 27,850 -> 27,350), then event 2 (10% stock div: 26,350 -> 23,950)
  const cases = [
    { strike: 29500, wantK: 26332, wrongMidRound: 26331 },
    { strike: 32999, wantK: 29455 },
    { strike: 28000, wantK: 24993 },
  ];
  for (const tc of cases) {
    const e1 = M.CwAdjust.adjust({ strike: tc.strike, ratio: 4, refBefore: 27850, refAfter: 27350 });
    const e2 = M.CwAdjust.adjust({ strike: e1.strikeExact, ratio: e1.ratioExact, refBefore: 26350, refAfter: 23950 });
    assert.equal(e2.strike, tc.wantK, `chained K for ${tc.strike}`);
    assert.equal(e2.ratio, 3.5704, `chained ratio for ${tc.strike}`);
    if (tc.wrongMidRound) {
      const midRounded = M.CwAdjust.adjust({ strike: e1.strike, ratio: e1.ratio, refBefore: 26350, refAfter: 23950 });
      assert.equal(midRounded.strike, tc.wrongMidRound, "intermediate rounding yields 26,331 instead of 26,332");
    }
  }
});

test("eq-ex-rights preserves baseline when cwList is blank and chains exact numbers across 2 events in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ lang, tabs: true });
    const spec = M.SecApp.tabs().find(t => t.id === "equity").calcs.find(c => c.id === "eq-ex-rights");
    const defs = spec.defaults({ profile: M.SecProfile.get() });
    const base = spec.run(defs, { profile: M.SecProfile.get() });
    assert.equal(base.errors.length, 0);
    assert.equal(base.extra, null, "blank cwList must leave extra untouched");
    assert.equal(base.results[0].v, 52000);

    // Single event via demo eq-ex-rights-cw (uses synthetic symbols CAAA2601, CAAA2602)
    const d = M.SecApp.loadDemo("eq-ex-rights-cw");
    assert.ok(d, "eq-ex-rights-cw demo exists");
    const rDemo = spec.run(M.SecApp.snapshot().inputs, { profile: M.SecProfile.get() });
    assert.equal(rDemo.errors.length, 0);
    assert.equal(rDemo.extra.cwAdjust.rows.length, 2);
    assert.equal(rDemo.extra.cwAdjust.rows[0].strike, 26359);
    assert.equal(rDemo.extra.cwAdjust.rows[0].ratio, 1.8179);
    assert.equal(rDemo.extra.cwAdjust.rows[1].strike, 29086);
    assert.equal(rDemo.extra.cwAdjust.rows[1].ratio, 3.6358);

    // Two chained events pasted using exact unrounded values from event 1
    const e1Inputs = {
      ...defs, mode: "rights", exch: "HOSE", prevClose: 27850,
      cashDiv: 500, stockDiv: 0, bonusRatio: 0, rightsRatio: 0, issuePrice: 0,
      roundToTick: "yes", heldQty: "", recordDate: "",
      cwList: "Mã CW; K cũ; Tỷ lệ\nCAAA2601; 29500; 4\nCAAA2602; 32999; 4\nCAAA2603; 28000; 4",
    };
    const r1 = spec.run(e1Inputs, { profile: M.SecProfile.get() });
    assert.equal(r1.errors.length, 0);
    const fmtNum = lang === "vi" ? (x => M.Num.fmt(x, 8)) : (x => x.toFixed(8));
    const sep = lang === "vi" ? "; " : ", ";
    const pasted2 = r1.extra.cwAdjust.rows
      .map(row => [row.symbol, fmtNum(row.strikeExact), fmtNum(row.ratioExact)].join(sep))
      .join("\n");
    const r2 = spec.run({
      ...e1Inputs, prevClose: 26350, cashDiv: 0, stockDiv: 0.1, roundToTick: "no", cwList: pasted2,
    }, { profile: M.SecProfile.get() });
    assert.equal(r2.errors.length, 0);
    assert.deepEqual([...r2.extra.cwAdjust.rows.map(x => x.strike)], [26332, 29455, 24993]);
    assert.deepEqual([...r2.extra.cwAdjust.rows.map(x => x.ratio)], [3.5704, 3.5704, 3.5704]);
    assert.ok(r2.warnings.length >= 2, "must remind about tick rounding and issuer NY.CW-05 publication");

    // Non-HOSE ignores cwList
    const rHnx = spec.run({ ...e1Inputs, exch: "HNX", cwList: "BAD_LINE" }, { profile: M.SecProfile.get() });
    assert.equal(rHnx.errors.length, 0);
    assert.equal(rHnx.extra, null);

    // Split mode warns rule does not specify
    const rSplit = spec.run({ ...e1Inputs, mode: "split", splitOld: 1, splitNew: 2, cwList: "CAAA2601, 29000, 2" }, { profile: M.SecProfile.get() });
    assert.equal(rSplit.errors.length, 0);
    assert.ok(rSplit.warnings.some(w => /separate decision|quyết định riêng/i.test(w)), `missing split warning in ${lang}`);

    if (lang === "en") {
      for (const s of [...r2.steps, ...r2.warnings, ...rSplit.warnings]) {
        assert.ok(!VI_RE.test(s), `Untranslated EN string in eq-ex-rights: ${s}`);
      }
    }
  }
});

test("CwAdjust.parseCwList reports exact line numbers for bad rows", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  const bad1 = M.CwAdjust.parseCwList("CAAA2601, 29000, 2\n\nCAAA2602, -5, 2");
  assert.ok(bad1.error && /Dòng 3/.test(bad1.error), `got: ${bad1.error}`);
  const bad2 = M.CwAdjust.parseCwList("CAAA2601, 29000");
  assert.ok(bad2.error && /Dòng 1/.test(bad2.error), `got: ${bad2.error}`);
  const bad3 = M.CwAdjust.parseCwList("CAAA2601, 29000, 0");
  assert.ok(bad3.error && /Dòng 1/.test(bad3.error), `got: ${bad3.error}`);
});

test("dv-cw-settlement preserves baseline when 3 ex-date inputs are blank and handles all edge cases", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  const spec = M.SecApp.tabs().find(t => t.id === "deriv").calcs.find(c => c.id === "dv-cw-settlement");
  const defs = spec.defaults({ profile: M.SecProfile.get() });

  // Baseline unchanged
  const base = spec.run(defs, { profile: M.SecProfile.get() });
  assert.equal(base.errors.length, 0);
  assert.equal(base.extra, null);
  assert.equal(base.warnings.length, 0);
  assert.equal(base.results[1].v, 60000); // S_tt

  // Partial fill rejected
  const part = spec.run({ ...defs, exDate: "15/07/2026" }, { profile: M.SecProfile.get() });
  assert.ok(part.errors.length > 0 && part.badFields.includes("refBefore"));

  // Missing maturityDate rejected when ex-date active
  const noMat = spec.run({ ...defs, maturityDate: "", exDate: "15/07/2026", refBefore: 31850, refAfter: 28950 }, { profile: M.SecProfile.get() });
  assert.ok(noMat.errors.length > 0 && noMat.badFields.includes("maturityDate"));

  // Maturity 20/07/2026 -> 5 sessions: 13/07, 14/07, 15/07, 16/07, 17/07
  // Mid-window ex-date: 15/07/2026 adjusts sessions 13/07 and 14/07 only
  const factor = 28950 / 31850;
  const mid = spec.run({
    ...defs,
    closePrices: "31850, 31850, 29000, 29100, 29200",
    maturityDate: "20/07/2026",
    exDate: "15/07/2026",
    refBefore: 31850,
    refAfter: 28950,
  }, { profile: M.SecProfile.get() });
  assert.equal(mid.errors.length, 0);
  assert.equal(mid.extra.adjCount, 2);
  near(mid.results[1].v, (31850 * factor * 2 + 29000 + 29100 + 29200) / 5, 1e-6, "mid-window S_tt");
  assert.ok(mid.warnings.some(w => w.includes("[CẦN XÁC NHẬN]")), "must show [CẦN XÁC NHẬN] warning");
  assert.ok(mid.warnings.some(w => /K.*tỷ lệ/i.test(w)), "must remind about adjusted K & ratio");

  // Ex-date equals maturity date -> all 5 sessions adjusted
  const eqMat = spec.run({
    ...defs,
    closePrices: "31850, 31850, 31850, 31850, 31850",
    maturityDate: "20/07/2026",
    exDate: "20/07/2026",
    refBefore: 31850,
    refAfter: 28950,
  }, { profile: M.SecProfile.get() });
  assert.equal(eqMat.errors.length, 0);
  assert.equal(eqMat.extra.adjCount, 5);
  near(eqMat.results[1].v, 28950, 1e-6, "ex-date on maturity adjusts all 5 sessions");
  assert.ok(eqMat.warnings.some(w => /trùng ngày đáo hạn/.test(w)));

  // Ex-date before all 5 sessions (and on first session 13/07) -> 0 sessions adjusted
  for (const ex of ["10/07/2026", "13/07/2026"]) {
    const before = spec.run({
      ...defs, maturityDate: "20/07/2026", exDate: ex, refBefore: 31850, refAfter: 28950,
    }, { profile: M.SecProfile.get() });
    assert.equal(before.errors.length, 0);
    assert.equal(before.extra.adjCount, 0);
    assert.equal(before.results[1].v, 60000);
    assert.ok(before.warnings.some(w => /trước/.test(w)));
  }

  // Ex-date falls on non-trading day (Saturday 18/07/2026) -> warns holiday/weekend
  const wk = spec.run({
    ...defs, maturityDate: "20/07/2026", exDate: "18/07/2026", refBefore: 31850, refAfter: 28950,
  }, { profile: M.SecProfile.get() });
  assert.equal(wk.errors.length, 0);
  assert.ok(wk.warnings.some(w => /ngày nghỉ/.test(w)));

  // EN mode produces no Vietnamese text for adjusted dv-cw-settlement
  const EN = loadModules({ lang: "en", tabs: true });
  const enSpec = EN.SecApp.tabs().find(t => t.id === "deriv").calcs.find(c => c.id === "dv-cw-settlement");
  const enRes = enSpec.run({
    ...enSpec.defaults({ profile: EN.SecProfile.get() }),
    maturityDate: "20/07/2026", exDate: "15/07/2026", refBefore: 31850, refAfter: 28950,
  }, { profile: EN.SecProfile.get() });
  assert.equal(enRes.errors.length, 0);
  assert.ok(enRes.warnings.some(w => w.includes("[NEEDS CONFIRMATION]")));
  for (const s of [...enRes.steps, ...enRes.warnings]) {
    assert.ok(!VI_RE.test(s), `Untranslated EN string in dv-cw-settlement: ${s}`);
  }
});

test("dv-cw-metrics and dv-cw-bsm link strike field to eq-ex-rights via SecApp.openCalc", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  const dv = M.SecApp.tabs().find(t => t.id === "deriv");
  for (const id of ["dv-cw-metrics", "dv-cw-bsm"]) {
    const spec = dv.calcs.find(c => c.id === id);
    const strikeField = spec.fields.find(f => f.k === "strike");
    assert.ok(strikeField && strikeField.link && strikeField.link.calc === "eq-ex-rights", `${id} strike link`);
  }
  assert.equal(typeof M.SecApp.openCalc, "function");
  assert.equal(M.SecApp.openCalc("nonexistent-calc"), false);
  // In headless browser test we also click the real button; here verify routing state before DOM render.
  try { M.SecApp.openCalc("eq-ex-rights"); } catch (e) { if (!/innerHTML/.test(e.message)) throw e; }
  assert.equal(M.SecApp.state().tab, "equity");
  assert.equal(M.SecApp.state().calc, "eq-ex-rights");
});
