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
  for (const [code] of Calc.SUBJECTS) assert.ok(fs.existsSync(path.join(studyDir, code + ".html")), `missing study/${code}.html`);
  for (const f of fs.readdirSync(studyDir).filter(f => f.endsWith(".html"))) assert.ok(Calc.SUBJECTS.some(x => x[0] + ".html" === f), `study/${f}: add the subject to Calc.SUBJECTS`);
  for (const t of Object.values(Calc.TAB_SRC).flat()) assert.ok(Calc.SUBJECTS.some(x => x[0] === t), `TAB_SRC: unknown ${t}`);
  for (const [tab] of Calc.TABS) assert.ok(Calc.SUBJECTS.some(([c]) => Calc.tabHas(tab, c)), `tab ${tab} has no subject`);
  assert.equal(Calc.count("all"), Calc.all.length + Object.keys(Calc.TAB_SRC).length);
  assert.equal(Calc.inTab("bond", "MG-DT-CK").length, 0);
  assert.ok(Calc.inTab("bond", "PT-DT-CK").length > 0);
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
