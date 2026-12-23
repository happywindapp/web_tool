// Unit tests for expression input, practice mode, order-book paste, sub-groups, showWhen, ProHandoff (equity/fund), and table copy.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Calc, Num, I18n } = loadCalculatorModules();

function loadExtra() {
  const ctx = vm.createContext({ Calc, Num, I18n, T: I18n.t, Dom: { esc: s => String(s) }, console, Math, Date, URL, ShareCodec: { encode: async () => "pako:x" }, location: { href: "https://example.test/tools/securities-exam-calculator.html" } });
  vm.runInContext(
    read("js/features/exam-practice-and-order-book-parser.js") + "\n;\n" +
    read("js/ui/pro-calculator-handoff-link.js") + "\n;\n" +
    read("js/ui/calculator-form-and-solution-view.js") + "\n;globalThis.X = { ExamHelper, ProHandoff, CalcView };",
    ctx
  );
  return ctx.X;
}

const { ExamHelper, ProHandoff, CalcView } = loadExtra();

test("Num.read evaluates safe arithmetic expressions and rejects invalid text", () => {
  I18n.set("vi");
  assert.equal(Num.read("2/5").value, 0.4);
  assert.ok(Num.read("2/5").expr);
  assert.equal(Num.read("15.000 * 12").value, 180000);
  assert.equal(Num.read("(10,5 + 9,5) / 4").value, 5);
  assert.equal(Num.read("100000 × (1 + 8%)").value, 108000);
  assert.equal(Num.read("5:2").value, 2.5);
  assert.ok(Number.isNaN(Num.read("10 / 0").value));
  assert.ok(Number.isNaN(Num.read("8 percent").value));
  assert.ok(Number.isNaN(Num.read("alert(1)").value));
  assert.equal(Num.read("1.234.567,5").value, 1234567.5);
});

test("ExamHelper practice generator and answer grader", () => {
  I18n.set("vi");
  let seed = 42;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (const id of ["bond-price", "eq-gordon", "mg-ratio", "ps-bsm", "capm", "adv-payback-bc"]) {
    const spec = Calc.get(id);
    const gen = ExamHelper.generatePractice(spec, rng);
    assert.equal(gen.res.errors.length, 0, `${id} practice should solve cleanly`);
    assert.ok(gen.varied, `${id} should vary inputs`);
    const target = ExamHelper.primaryNumericResult(gen.res);
    const exactStr = target.pct ? Num.fmt(target.v * 100, 4) : Num.fmt(target.v, 4);
    assert.ok(ExamHelper.gradeAnswer(exactStr, gen.res).ok, `${id} exact answer should pass`);
    assert.equal(ExamHelper.gradeAnswer("999999999", gen.res).ok, false, `${id} wrong answer should fail`);
  }
  const rateRes = Calc.run(Calc.get("bond-ytm"), Calc.defaults(Calc.get("bond-ytm")));
  assert.ok(ExamHelper.gradeAnswer("10,12", rateRes).ok, "percent typed without %");
  assert.ok(ExamHelper.gradeAnswer("0,1012", rateRes).ok, "percent typed as decimal");
  assert.equal(ExamHelper.gradeAnswer("abc", rateRes).reason, "invalid");
});

test("ExamHelper.parseOrderBookText handles VI M/B, EN B/S, CSV, and headers", () => {
  I18n.set("vi");
  const vi = ExamHelper.parseOrderBookText("Giờ\tNĐT\tBên\tLoại\tGiá\tKL\nM ATO 3500\n09:05 M2 Mua LO 35 2000\nB LO 33,9 2000\nB ATO 1500\nInvalid line");
  assert.equal(vi.rows.length, 4);
  assert.equal(vi.skipped.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(vi.rows.map(r => [r.side, r.type, r.price, r.qty]))), [
    ["B", "ATO", "", 3500],
    ["B", "LO", 35, 2000],
    ["S", "LO", 33.9, 2000],
    ["S", "ATO", "", 1500],
  ]);
  assert.equal(vi.rows[1].t, "09:05");
  assert.equal(vi.rows[1].name, "M2");

  const en = ExamHelper.parseOrderBookText("B, LO, 20000, 1000\nS, MP, 2000");
  assert.equal(en.rows.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(en.rows[0])), { t: "", name: "", side: "B", type: "LO", price: 20000, qty: 1000 });
  assert.deepEqual(JSON.parse(JSON.stringify(en.rows[1])), { t: "", name: "", side: "S", type: "MP", price: "", qty: 2000 });
});

test("ExamHelper.subGroups covers every spec in dense tabs without drops", () => {
  for (const tab of ["margin", "bond", "equity", "risk"]) {
    const specs = Calc.inTab(tab, "all");
    const groups = ExamHelper.subGroups(tab, specs);
    assert.ok(groups && groups.length >= 2, `${tab} should split into sub-groups`);
    const flat = groups.flatMap(g => g.specs.map(s => s.id));
    assert.equal(flat.length, specs.length, `${tab} sub-groups must match total spec count`);
    assert.equal(new Set(flat).size, specs.length, `${tab} no duplicate specs across sub-groups`);
  }
});

test("ExamHelper.fieldVisible hides irrelevant mode fields", () => {
  const bz = Calc.get("bond-zero");
  const fp = bz.fields.find(f => f.k === "p"), fy = bz.fields.find(f => f.k === "y");
  assert.equal(ExamHelper.fieldVisible(bz, fp, { mode: "y" }), true);
  assert.equal(ExamHelper.fieldVisible(bz, fy, { mode: "y" }), false);
  assert.equal(ExamHelper.fieldVisible(bz, fp, { mode: "p" }), false);
  assert.equal(ExamHelper.fieldVisible(bz, fy, { mode: "p" }), true);

  const opt = Calc.get("ps-option-strategy");
  const fs0 = opt.fields.find(f => f.k === "s0"), fk2 = opt.fields.find(f => f.k === "k2");
  assert.equal(ExamHelper.fieldVisible(opt, fs0, { kind: "bull" }), false);
  assert.equal(ExamHelper.fieldVisible(opt, fk2, { kind: "bull" }), true);
  assert.equal(ExamHelper.fieldVisible(opt, fs0, { kind: "covered" }), true);
  assert.equal(ExamHelper.fieldVisible(opt, fk2, { kind: "covered" }), false);
});

test("ProHandoff covers equity and fund calculators in addition to bond and derivatives", () => {
  const cases = [
    ["px-limits", "equity", "eq-price-limits"],
    ["px-ex-rights", "equity", "eq-ex-rights"],
    ["px-entitlements", "equity", "eq-dividend"],
    ["mg-ratio", "equity", "eq-margin"],
    ["mg-call", "equity", "eq-margin"],
    ["mg-sell-restore", "equity", "eq-margin"],
    ["is-nav", "fund", "fn-nav-buy"],
    ["perf-twr-dietz", "fund", "fn-performance"],
  ];
  for (const [id, tab, calc] of cases) {
    const spec = Calc.get(id);
    assert.ok(ProHandoff.supports(spec), `${id} should support ProHandoff`);
    const p = ProHandoff.payload(spec, Calc.defaults(spec));
    assert.equal(p.tab, tab, `${id} target tab`);
    assert.equal(p.calc, calc, `${id} target calc`);
    assert.ok(p.inputs && Object.keys(p.inputs).length > 0, `${id} inputs mapped`);
  }
});

test("CalcView.asText includes Markdown tables for order-book solutions", () => {
  I18n.set("vi");
  const txt = CalcView.asText("Khớp lệnh định kỳ", {
    results: [{ label: "Giá khớp", text: "33,9" }],
    steps: ["Bước 1"],
    tables: [{ title: "Bảng cộng dồn theo mức giá", head: ["Giá", "KL khớp"], rows: [["33,9", "10.000"]] }],
    errors: [],
  });
  assert.ok(txt.includes("| Giá | KL khớp |"));
  assert.ok(txt.includes("| 33,9 | 10.000 |"));
});
