// Every calculator spec solved with its default (textbook / exam) inputs must reproduce the documented answer in `expect`.
// Run: node --test src/securities-exam-calculator/tests/calculator-specs-match-textbook-answers.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCalculatorModules } = require("./load-calculator-modules.js");

const { Calc, Num, I18n } = loadCalculatorModules();

test("every spec has a unique id, a known tab, fields and at least one expectation", () => {
  const tabs = new Set(Calc.TABS.map(t => t[0])), subjects = new Set(Calc.SUBJECTS.map(x => x[0])), ids = new Set();
  for (const s of Calc.all) {
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`); ids.add(s.id);
    assert.ok(tabs.has(s.tab), `${s.id}: unknown tab ${s.tab}`);
    assert.ok(Calc.srcOf(s).length && Calc.srcOf(s).every(c => subjects.has(c)), `${s.id}: src must be codes from Calc.SUBJECTS`);
    assert.ok(Array.isArray(s.expect) && s.expect.length, `${s.id}: missing expect`);
    for (const f of s.fields) if (f.type === "sel") assert.ok(f.options.some(o => o[0] === f.def), `${s.id}.${f.k}: default not in options`);
  }
});

test("subject filter: every tab reachable, counts add up, codes match study/ exams", () => {
  const fs = require("node:fs"), path = require("node:path");
  const studyDir = path.join(__dirname, "../../../study");
  const app = fs.readFileSync(path.join(studyDir, "lib/study-exam-app.js"), "utf8");
  assert.ok(app.includes("../tools/securities-exam-calculator.html?subject=${core.code}"), "study-exam-app.js: missing calculator link");
  for (const [code] of Calc.SUBJECTS) {
    const file = path.join(studyDir, code + ".html");
    assert.ok(fs.existsSync(file), `missing study/${code}.html`);
    const html = fs.readFileSync(file, "utf8");
    for (const s of ['id="calc-open"', 'src="lib/study-exam-app.js"', `StudyExam.start("${code}")`]) assert.ok(html.includes(s), `study/${code}.html: calculator button needs ${s}`);
  }
  for (const f of fs.readdirSync(studyDir).filter(f => /^[A-Z0-9-]+\.html$/.test(f))) assert.ok(Calc.SUBJECTS.some(x => x[0] + ".html" === f), `study/${f}: add the subject to Calc.SUBJECTS`);
  for (const t of Object.values(Calc.TAB_SRC).flat()) assert.ok(Calc.SUBJECTS.some(x => x[0] === t), `TAB_SRC: unknown ${t}`);
  for (const [tab] of Calc.TABS) assert.ok(Calc.SUBJECTS.some(([c]) => Calc.tabHas(tab, c)), `tab ${tab} has no subject`);
  assert.equal(Calc.count("all"), Calc.all.length + Object.keys(Calc.TAB_SRC).length);
  assert.equal(Calc.inTab("bond", "MG-DT-CK").length, 0);
  assert.ok(Calc.inTab("bond", "PT-DT-CK").length > 0);
  assert.equal(Calc.resolveSubject("CBTTCK"), "CBTTCK");
  assert.equal(Calc.resolveSubject(" pt-dt-ck "), "PT-DT-CK");
  assert.equal(Calc.resolveSubject("ALL"), "all");
  assert.equal(Calc.resolveSubject("UNKNOWN"), null);
  assert.equal(Calc.resolveSubject(""), null);
});

for (const lang of ["vi", "en"]) {
  test(`textbook answers reproduced (${lang})`, () => {
    I18n.set(lang);
    const bad = [];
    for (const s of Calc.all) {
      const r = Calc.run(s, Calc.defaults(s));
      if (r.errors.length) { bad.push(`${s.id}: ${r.errors.join("; ")}`); continue; }
      if (!r.steps.length) bad.push(`${s.id}: no steps`);
      for (const [i, want, tol = 1e-9] of s.expect) {
        const got = r.results[i] && r.results[i].v;
        if (!(Math.abs(got - want) <= tol)) bad.push(`${s.id} result[${i}] = ${got}, want ${want} ± ${tol}`);
      }
      for (const line of r.steps) if (/NaN|undefined|\{\w+\}/.test(line)) bad.push(`${s.id}: bad step "${line}"`);
    }
    assert.equal(bad.join("\n"), "");
  });
}

test("Num.read understands VI and EN number styles", () => {
  I18n.set("vi");
  assert.equal(Num.read("10,3").value, 10.3);
  assert.equal(Num.read("1.000").value, 1000);
  assert.equal(Num.read("1.234.567,5").value, 1234567.5);
  assert.equal(Num.read("0.5").value, 0.5);
  assert.equal(Num.read("−2,5").value, -2.5);
  assert.ok(Num.read("12%").pct);
  assert.ok(Number.isNaN(Num.read("abc").value));
  I18n.set("en");
  assert.equal(Num.read("1,000").value, 1000);
  assert.equal(Num.read("1.000").value, 1);
  assert.equal(Num.list("1, 2 3;4").join("|"), "1|2|3|4");
});

test("invalid inputs become errors, never silent answers", () => {
  I18n.set("vi");
  const err = (id, v) => Calc.run(Calc.get(id), { ...Calc.defaults(Calc.get(id)), ...v }).errors.length;
  assert.ok(err("eq-preferred", { r: 0 }) > 0, "∞ result");
  assert.ok(err("bond-price", { m: "7x" }) > 0, "unknown select value");
  assert.ok(err("bond-ytm", { years: 2.3 }) > 0, "fractional periods");
  assert.ok(err("bond-price-change", { conv: "0.5x" }) > 0, "typed optional field");
  assert.ok(err("ta-sma", { n: 0 }) > 0, "SMA n = 0");
  assert.equal(err("bond-price-change", { conv: "" }), 0, "blank optional field is fine");
  const a = Calc.run(Calc.get("is-bond-auction"), { total: 60, nc: 0, amt: [50, 50], rate: [8, 8], mode: "uniform" });
  assert.equal(a.results[2].v, 60);
  assert.ok(a.steps.some(s => s.includes("30")), "pro-rata 30/30 shown");
});

test("TVTC-BLPHCK edge cases: payback re-crossing, loss without tax, two min–max readings", () => {
  I18n.set("vi");
  const run = (id, v) => Calc.run(Calc.get(id), { ...Calc.defaults(Calc.get(id)), ...v });
  assert.equal(run("adv-payback-bc", { cfs: [-100, 60, 60, -50, 60] }).results[0].v, 3.5);
  assert.equal(run("adv-leverage-roe", { ebit: 5 }).results[1].v, 1.25);
  const mm = kind => run("adv-commitment-outcome", { kind, n: 100, floor: 60, sold: 50 }).results;
  assert.deepEqual([mm("minmax")[0].v, mm("minmax")[1].v], [10, 60]);
  assert.deepEqual([mm("minmax-cancel")[0].v, mm("minmax-cancel")[1].v], [0, 0]);
  assert.ok(run("adv-syndicate-spread", { own: 2e7 }).errors.length > 0, "own > total shares");
});

test("fields labelled optional accept a blank value", () => {
  const { Calc } = loadCalculatorModules();
  let n = 0;
  for (const s of Calc.all) for (const f of s.fields) {
    if (!/tuỳ chọn/.test(f.label)) continue;
    n++;
    const r = Calc.run(s, { ...Calc.defaults(s), [f.k]: "" });
    assert.ok(!r.errors.some(e => /chưa phải số/.test(e)), s.id + "." + f.k + ": " + r.errors);
  }
  assert.ok(n >= 6);
  const run = (id, v) => Calc.run(Calc.get(id), { ...Calc.defaults(Calc.get(id)), ...v });
  assert.equal(run("eq-fcfe", { ke: 0.1, g: "" }).results[1].v, 1400);
  assert.ok(!run("risk-two-asset", { ea: 0.1, eb: "" }).results.some(r => /Lợi suất kỳ vọng/.test(r.label)), "expected return needs both inputs");
  assert.ok(run("risk-two-asset", { ea: 0.1, eb: 0.05 }).results.some(r => /Lợi suất kỳ vọng/.test(r.label)));
});
