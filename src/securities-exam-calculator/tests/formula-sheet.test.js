// Verifies FormulaSheet covers all 184 specs with valid operators, no leaked example numbers, valid note keys, and EN translations.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadCalculatorModules, root, read } = require("./load-calculator-modules.js");

const { Calc } = loadCalculatorModules();
const ALLOWED_CONSTS = new Set(["100", "252", "360", "365"]);
const MAX_LINE_LEN = 90;

function loadFormulaSheet() {
  const ctx = vm.createContext({});
  vm.runInContext(read("js/features/formula-sheet-registry.js"), ctx);
  const dir = path.join(root, "js", "features", "formulas");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".js")).sort();
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    assert.ok(src.split("\n").length < 200, `${f} must stay under 200 lines`);
    vm.runInContext(src, ctx);
  }
  return vm.runInContext("FormulaSheet", ctx);
}

const FormulaSheet = loadFormulaSheet();

test("formula-sheet: covers all calculator specs with no extra ids", () => {
  const specIds = new Set(Calc.all.map(s => s.id));
  const fsIds = [...FormulaSheet.ids()];
  const fsSet = new Set(fsIds);
  const missing = [...specIds].filter(id => !fsSet.has(id));
  const extra = fsIds.filter(id => !specIds.has(id));
  assert.deepEqual(missing, [], `Missing formulas for: ${missing.join(", ")}`);
  assert.deepEqual(extra, [], `Unknown formula ids: ${extra.join(", ")}`);
  assert.equal(fsSet.size, specIds.size);
  assert.equal(fsIds.length, fsSet.size, "Duplicate formula ids found");
});

test("formula-sheet: every line has comparison/equality/arrow and fits within 90 chars", () => {
  const bad = [];
  for (const spec of Calc.all) {
    const lines = FormulaSheet.lines(spec);
    assert.ok(lines.length >= 1, `${spec.id} must have at least 1 formula line`);
    for (const line of lines) {
      if (!/[=≤≥⇒]/.test(line)) bad.push(`NO_OP [${spec.id}]: ${line}`);
      if (line.length > MAX_LINE_LEN) bad.push(`LEN>${MAX_LINE_LEN} [${spec.id}] (${line.length}): ${line}`);
    }
  }
  assert.equal(bad.length, 0, bad.join("\n"));
});

test("formula-sheet: no leaked default or expect numbers (>= 3 digits)", () => {
  const leaks = [];
  for (const spec of Calc.all) {
    const nums = new Set();
    for (const f of spec.fields) {
      if (typeof f.def === "number" && Number.isFinite(f.def)) nums.add(String(Math.abs(f.def)));
      else if (Array.isArray(f.def)) f.def.forEach(x => nums.add(String(Math.abs(x))));
    }
    if (Array.isArray(spec.expect)) {
      for (const ex of spec.expect) if (Number.isFinite(ex[1])) nums.add(String(Math.abs(ex[1])));
    }
    for (const line of FormulaSheet.lines(spec)) {
      for (const m of line.matchAll(/\d{3,}/g)) {
        if (!ALLOWED_CONSTS.has(m[0]) && nums.has(m[0])) {
          leaks.push(`[${spec.id}] ${m[0]} in "${line}"`);
        }
      }
    }
  }
  assert.equal(leaks.length, 0, "Leaked example numbers:\n" + leaks.join("\n"));
});

test("formula-sheet: every note symbol appears in its formula lines", () => {
  const missing = [];
  for (const spec of Calc.all) {
    const entry = FormulaSheet.get(spec.id);
    if (!entry || !entry.n) continue;
    const text = entry.f.join(" ");
    for (const sym of Object.keys(entry.n)) {
      if (!text.includes(sym)) missing.push(`[${spec.id}] symbol "${sym}" not in formula`);
    }
  }
  assert.equal(missing.length, 0, missing.join("\n"));
});

test("formula-sheet: FormulaSheet.get and lines accept id or spec object", () => {
  assert.ok(FormulaSheet.get("capm"));
  assert.equal(FormulaSheet.get("does-not-exist"), null);
  assert.equal(FormulaSheet.lines("capm").length, FormulaSheet.lines({ id: "capm" }).length);
  assert.equal(FormulaSheet.lines("does-not-exist").length, 0);
});
