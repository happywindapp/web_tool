// Unit tests for unit suffixes, Goal Seek, 1D/2D Sensitivity, ProblemFinder, mistake diagnosis, order-book generator, dynamic labels, Casio tips, and new SVG charts.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Calc, Num, I18n, Fin, Bond, Book, PriceRule } = loadCalculatorModules();

function loadAdvanced() {
  const mkEl = () => ({
    className: "", innerHTML: "", textContent: "", children: [], style: {},
    append(...xs) { this.children.push(...xs); },
    querySelector: () => null,
  });
  const ctx = vm.createContext({
    Calc, Num, I18n, Fin, Bond, Book, PriceRule,
    T: I18n.t,
    Dom: { esc: s => String(s ?? "") },
    document: { createElement: mkEl },
    console, Math, Date, URL, Set, Map,
  });
  vm.runInContext([
    read("js/features/exam-practice-and-order-book-parser.js"),
    read("js/features/goal-seek-and-sensitivity.js"),
    read("js/features/casio-exam-tips.js"),
    read("js/ui/solution-svg-charts.js"),
    "globalThis.A = { ExamHelper, GoalSeek, Sensitivity, ProblemFinder, CasioTips, SolChart };",
  ].join("\n;\n"), ctx);
  return ctx.A;
}

const { ExamHelper, GoalSeek, Sensitivity, ProblemFinder, CasioTips, SolChart } = loadAdvanced();

test("Num.read handles unit suffixes (k, tr, trieu, ty, bn, bp, bps) in numbers and expressions", () => {
  I18n.set("vi");
  assert.equal(Num.read("100k").value, 100000);
  assert.equal(Num.read("2,5tr").value, 2500000);
  assert.equal(Num.read("1,2ty").value, 1200000000);
  assert.equal(Num.read("1,5bn").value, 1500000000);
  assert.equal(Num.read("50bps").value, 0.5);
  assert.equal(Num.read("50bps").pct, true);
  assert.equal(Num.read("2,5tr + 500k").value, 3000000);
  assert.equal(Num.read("100k * 12").value, 1200000);
  assert.ok(Number.isNaN(Num.read("2,5tr foo").value));
  assert.ok(Number.isNaN(Num.read("abc").value));
});

test("GoalSeek solves reverse targets for Gordon, Bond YTM/Price, Margin, and TVM", () => {
  I18n.set("vi");
  const gordon = Calc.get("eq-gordon");
  const gsG = GoalSeek.solve(gordon, Calc.defaults(gordon), "g", 0, 42000);
  assert.ok(gsG.ok, "Gordon goal seek for g");
  assert.ok(Math.abs(gsG.y - 42000) < 1, `Expected P0≈42000, got ${gsG.y}`);

  const bond = Calc.get("bond-price");
  const gsY = GoalSeek.solve(bond, Calc.defaults(bond), "y", 0, 100000);
  assert.ok(gsY.ok, "Bond goal seek for par yield");
  assert.ok(Math.abs(gsY.x - 0.1) < 1e-4, `Expected yield≈10%, got ${gsY.x}`);

  const mg = Calc.get("mg-ratio");
  const gsP = GoalSeek.solve(mg, Calc.defaults(mg), "p1", 0, 0.35);
  assert.ok(gsP.ok, "Margin goal seek for call price");
  assert.ok(Math.abs(gsP.y - 0.35) < 1e-4);

  const bad = GoalSeek.solve(gordon, Calc.defaults(gordon), "g", 0, NaN);
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "invalid");
});

test("Sensitivity 1D and 2D compute valid grids centered on current values", () => {
  I18n.set("vi");
  const bond = Calc.get("bond-price");
  const s1 = Sensitivity.oneVar(bond, Calc.defaults(bond), "y", 0, 9);
  assert.equal(s1.rows.length, 9);
  assert.ok(s1.rows[4].isBase);
  assert.ok(s1.rows[0].y > s1.rows[8].y, "Higher yield lowers bond price");

  const s2 = Sensitivity.twoVar(bond, Calc.defaults(bond), "y", "cr", 0);
  assert.equal(s2.grid.length, 5);
  assert.equal(s2.grid[0].length, 5);
  assert.ok(s2.grid[2][2].isBase);
  assert.ok(Number.isFinite(s2.grid[0][0].v));
});

test("ProblemFinder matches by title, field label, and output label", () => {
  I18n.set("vi");
  const hits = ProblemFinder.findByClues("beta cổ tức", "giá trị nội tại", "all");
  assert.ok(hits.length > 0);
  assert.equal(hits[0].spec.id, "eq-gordon-capm");

  const search = ProblemFinder.searchAll("giá trị chịu rủi ro", "all");
  assert.ok(search.some(s => s.id === "risk-var"));

  const scoped = ProblemFinder.findByClues("coupon", "YTM", "CBTTCK");
  assert.ok(scoped.every(h => Calc.inSubject(h.spec, "CBTTCK")));
});

test("ExamHelper diagnoses classic mistakes and grades non-primary results", () => {
  I18n.set("vi");
  const bond = Calc.get("bond-duration");
  const bVals = Calc.defaults(bond);
  const bRes = Calc.run(bond, bVals);
  const md = bRes.results[1].v;
  assert.ok(ExamHelper.gradeAnswer(Num.fmt(md, 4), bRes, 1, bond, bVals).ok, "non-primary metric MD");

  const gordon = Calc.get("eq-gordon");
  const gVals = Calc.defaults(gordon);
  const gRes = Calc.run(gordon, gVals);
  const wrongNo1PlusG = gRes.results[0].v / (1 + gVals.g);
  const diagG = ExamHelper.gradeAnswer(Num.fmt(wrongNo1PlusG, 2), gRes, 0, gordon, gVals);
  assert.equal(diagG.ok, false);
  assert.match(diagG.hint, /\(1 \+ g\)/);

  const diagSign = ExamHelper.gradeAnswer(Num.fmt(-gRes.results[0].v, 2), gRes, 0, gordon, gVals);
  assert.match(diagSign.hint, /ngược dấu/);

  const diag100 = ExamHelper.gradeAnswer(Num.fmt(gRes.results[0].v * 100, 2), gRes, 0, gordon, gVals);
  assert.match(diag100.hint, /100/);
});

test("ExamHelper.generateOrderBook produces valid call and continuous books", () => {
  I18n.set("vi");
  let seed = 7;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (const [mode, exch] of [["call", "HOSE"], ["call", "HNX"], ["cont", "HOSE"], ["cont", "HNX"]]) {
    const bk = ExamHelper.generateOrderBook(mode, exch, rng);
    assert.equal(bk.mode, mode);
    assert.equal(bk.exch, exch);
    assert.ok(bk.rows.length >= 6);
    const lim = PriceRule.limits(bk.ref * bk.unit, exch);
    for (const r of bk.rows) {
      assert.equal(r.qty % 100, 0, "lot 100");
      if (r.type === "LO") {
        const p = Math.round(r.price * bk.unit);
        assert.ok(PriceRule.onTick(p, exch), `tick check ${exch} ${p}`);
        assert.ok(p >= lim.floor && p <= lim.ceil, `limit check ${exch} ${p}`);
      }
    }
  }
});

test("ExamHelper SHOW_RULES, DYNAMIC_LABELS, CasioTips, and new SVG charts", () => {
  I18n.set("vi");
  const fcfe = Calc.get("eq-fcfe-value");
  const debtF = fcfe.fields.find(f => f.k === "debt");
  assert.equal(ExamHelper.fieldVisible(fcfe, debtF, { kind: "fcfe" }), false);
  assert.equal(ExamHelper.fieldVisible(fcfe, debtF, { kind: "fcff" }), true);
  assert.match(ExamHelper.fieldLabel(fcfe, fcfe.fields.find(f => f.k === "k"), { kind: "fcff" }), /WACC/);

  const law = Calc.get("law-ctck-capital-staff");
  assert.equal(ExamHelper.fieldVisible(law, law.fields.find(f => f.k === "bl"), { mkt: "dv" }), false);
  assert.equal(ExamHelper.fieldVisible(law, law.fields.find(f => f.k === "bl"), { mkt: "base" }), true);

  assert.ok(CasioTips.get("bond-ytm").length > 0);
  assert.ok(CasioTips.get("ps-bsm").length > 0);
  assert.equal(CasioTips.get("non-existent"), null);

  for (const id of ["dv-cw", "risk-two-asset", "risk-two-asset-weights", "risk-cml-cal", "risk-utility-cal", "capm", "capm-beta", "eq-gordon-capm", "adv-eps-ebit", "risk-var", "risk-normal-interval", "adv-npv-crossover", "mg-ratio", "mg-call", "mg-sell-restore"]) {
    const spec = Calc.get(id);
    const vals = Calc.defaults(spec);
    const res = Calc.run(spec, vals);
    const chart = SolChart.render(spec, vals, res);
    assert.ok(chart && chart.className === "sol-chart", `${id} should render SVG chart`);
    assert.ok(chart.innerHTML.includes("<svg"), `${id} contains <svg>`);
  }
});

test("mg-ratio chart omits threshold when mm is empty/zero and keeps it when mm is set", () => {
  I18n.set("vi");
  const spec = Calc.get("mg-ratio");
  for (const mm of [0, "", NaN]) {
    const vals = { ...Calc.defaults(spec), mm };
    const res = Calc.run(spec, { ...Calc.defaults(spec), mm: 0 });
    const chart = SolChart.render(spec, vals, res);
    assert.ok(chart, `mg-ratio renders chart for mm=${String(mm)}`);
    assert.ok(!chart.innerHTML.includes("Call="), "no Call= label without mm");
    assert.ok(!chart.innerHTML.includes("30%"), "no invented 30% threshold without mm");
    assert.ok(chart.innerHTML.includes("Tỷ lệ ký quỹ theo giá cổ phiếu"), "plain title without mm");
    assert.ok(!chart.innerHTML.includes("Margin Call"), "no Margin Call in title without mm");
  }
  const withMm = { ...Calc.defaults(spec), mm: 0.3 };
  const chartWithMm = SolChart.render(spec, withMm, Calc.run(spec, withMm));
  assert.ok(chartWithMm.innerHTML.includes("Call="), "Call= present when mm is given");
  assert.ok(chartWithMm.innerHTML.includes("30%"), "30% shown when user sets mm=0.3");
});

test("ExamHelper.generatePractice preserves selected variant options across all specs", () => {
  I18n.set("vi");
  let seed = 42;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const dvOpt = Calc.get("dv-option");
  for (let i = 0; i < 50; i++) {
    const gen = ExamHelper.generatePractice(dvOpt, rng, { type: "put" });
    assert.equal(gen.vals.type, "put", `dv-option iteration ${i} must keep put`);
  }
  let selSpecs = 0;
  for (const spec of Calc.all) {
    const selFields = spec.fields.filter(f => f.type === "sel");
    if (!selFields.length) continue;
    selSpecs++;
    for (const f of selFields) {
      for (const [optVal] of f.options) {
        const base = { ...Calc.defaults(spec), [f.k]: optVal };
        const gen = ExamHelper.generatePractice(spec, rng, base);
        assert.equal(gen.vals[f.k], optVal, `${spec.id}.${f.k} must stay ${optVal}`);
      }
    }
  }
  assert.ok(selSpecs >= 45, `Expected ~50 specs with sel fields, got ${selSpecs}`);
});
