const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "../js/workbench/split-resizer.js"), "utf8");

function load(layout) {
  const work = { classList: { remove() {}, toggle() {} }, style: { setProperty() {} } };
  const ctx = { $: () => work, Prefs: { get: (k, d) => d, set() {} }, Views: { layout }, Layouts: { get: L => ({ bar: ["2c", "12", "21"].includes(L) }) } };
  return vm.runInNewContext(SRC + "\nSplit;", ctx);
}
const click = s => { const p = s.nextPreset(); s.preset(p); return p; };

for (const layout of ["2c", "12", "21", "3c", "2r", "4g"]) {
  test(`${layout}: 50:50 → 75:25 → 25:75 → 50:50`, () => {
    const s = load(layout);
    assert.deepStrictEqual([click(s), click(s), click(s), click(s)], ["75:25", "25:75", "50:50", "75:25"]);
  });
}

test("any other ratio goes to 50:50; a drag within half a percent counts as the preset", () => {
  const s = load("2c");
  for (const r of [0.4, 0.6, 0.72, 0.85, 0.25]) { s.set(r); assert.strictEqual(s.nextPreset(), "50:50", String(r)); }
  s.set(0.503); assert.strictEqual(s.nextPreset(), "75:25");
  s.set(0.748); assert.strictEqual(s.nextPreset(), "25:75");
});

test("maximized side goes to 50:50; one view too", () => {
  const s = load("2c");
  s.maximize(0);
  assert.strictEqual(click(s), "50:50");
  assert.strictEqual(s.maxed, null);
  assert.strictEqual(load("1").nextPreset(), "50:50");
});
