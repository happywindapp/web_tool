// Run: node --test src/data-workbench/tests/theme-picker-home-choice.test.js — a tool without its own choice follows the home page; its own choice wins.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = path.join(__dirname, "../..");
const picker = fs.readFileSync(path.join(SRC, "data-workbench/js/core/theme-picker-auto-light-dark.js"), "utf8");
// The two price boards wrap their store; the wrapper is taken from their own source.
const wrapOf = tool => /ThemePicker\.bind\(\$\("theme"\), (\{.*\})\);/.exec(fs.readFileSync(path.join(SRC, tool, "js/ui/board-controls.js"), "utf8"))[1];

function run({ home = null, own, wrap = "", blocked = false }) {
  const saved = {}, select = { value: "", addEventListener: (_, f) => { select.change = f; } };
  const Prefs = { get: (k, d) => (k in saved ? saved[k] : own ?? d), set: (k, v) => { saved[k] = v; } };
  const ctx = vm.createContext({ document: { documentElement: { dataset: {} } }, localStorage: { getItem: k => { if (blocked) throw new Error("blocked"); return k === "web_tool.theme" ? home : null; } }, select, Prefs });
  vm.runInContext(`${picker}\nThemePicker.bind(select, ${wrap || "Prefs"});`, ctx);
  return { theme: ctx.document.documentElement.dataset.theme || "auto", shown: select.value, saved, select };
}

const CASES = [[null, undefined, "auto", "dark"], ["light", undefined, "light", "light"], ["dark", undefined, "dark", "dark"], [null, "light", "light", "light"], ["dark", "light", "light", "light"], ["light", "auto", "auto", "auto"], ["<b>", undefined, "auto", "dark"]];
for (const [home, own, tool, board] of CASES) test(`home ${home} · tool ${own ?? "not chosen"}`, () => {
  assert.deepEqual([run({ home, own }).theme, run({ home, own }).shown], [tool, tool]);
  for (const t of ["vn-stock-price-board", "crypto-market-board"]) assert.equal(run({ home, own, wrap: wrapOf(t) }).theme, board, t);
});

test("opening a tool saves nothing; blocked storage falls back to auto", () => {
  const r = run({ home: "dark" });
  assert.deepEqual(r.saved, {});
  r.select.value = "light"; r.select.change();
  assert.deepEqual(r.saved, { theme: "light" });
  assert.equal(run({ home: "dark", blocked: true }).theme, "auto");
});
