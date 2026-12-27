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

function run({ home = null, own, wrap = "", blocked = false, osDark = false }) {
  const saved = {}, on = {}, os = { matches: osDark, addEventListener: (_, f) => { os.change = f; } };
  const button = { value: "", setAttribute() {}, addEventListener: (k, f) => { on[k] = f; }, dispatchEvent: e => on[e.type](), click: () => on.click() };
  const Prefs = { get: (k, d) => (k in saved ? saved[k] : own ?? d), set: (k, v) => { saved[k] = v; } };
  const ctx = vm.createContext({ document: { documentElement: { dataset: {} } }, localStorage: { getItem: k => { if (blocked) throw new Error("blocked"); return k === "web_tool.theme" ? home : null; } }, button, Prefs, matchMedia: () => os, Event, T: s => s, I18n: { onChange() {} } });
  vm.runInContext(`${picker}\nThemePicker.bind(button, ${wrap || "Prefs"});`, ctx);
  return { theme: ctx.document.documentElement.dataset.theme || "auto", shown: button.value, saved, button, os };
}

const CASES = [[null, undefined, "auto", "dark"], ["light", undefined, "light", "light"], ["dark", undefined, "dark", "dark"], [null, "light", "light", "light"], ["dark", "light", "light", "light"], ["light", "auto", "auto", "auto"], ["<b>", undefined, "auto", "dark"]];
for (const [home, own, tool, board] of CASES) test(`home ${home} · tool ${own ?? "not chosen"}`, () => {
  assert.deepEqual([run({ home, own }).theme, run({ home, own }).shown], [tool, tool]);
  for (const t of ["vn-stock-price-board", "crypto-market-board"]) assert.equal(run({ home, own, wrap: wrapOf(t) }).theme, board, t);
});

test("opening a tool saves nothing; blocked storage falls back to auto", () => {
  const r = run({ home: "dark" });
  assert.deepEqual(r.saved, {});
  r.button.click();
  assert.deepEqual(r.saved, { theme: "light" });
  assert.equal(run({ home: "dark", blocked: true }).theme, "auto");
});

test("the button shows the look it switches to, flips it, and follows the OS until the first click", () => {
  const r = run({ osDark: true });
  assert.deepEqual([r.button.value, r.button.textContent], ["auto", "☀"]);
  r.os.matches = false; r.os.change();
  assert.equal(r.button.textContent, "☾");
  r.button.click();
  assert.deepEqual([r.saved.theme, r.button.textContent], ["dark", "☀"]);
  r.button.click();
  assert.deepEqual([r.saved.theme, r.button.textContent], ["light", "☾"]);
});

test("setting value + change from code can go back to auto (One Editor settings)", () => {
  const r = run({ own: "light", osDark: true });
  r.button.value = "auto"; r.button.dispatchEvent(new Event("change"));
  assert.deepEqual([r.saved.theme, r.button.textContent], ["auto", "☀"]);
});
