// DataMasking: off by default, shared key, works without storage; every tool with masking has the switch.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SRC = path.join(__dirname, "../..");
const read = f => fs.readFileSync(path.join(SRC, f), "utf8");

function page(store) {
  const handlers = {}, pick = { checked: true, addEventListener: (_, fn) => { pick.change = fn; } };
  const ctx = vm.createContext({
    localStorage: store, addEventListener: (k, fn) => { handlers[k] = fn; },
    document: { documentElement: { dataset: {} }, querySelectorAll: () => [pick] },
  });
  vm.runInContext(read("data-workbench/js/core/data-masking-switch.js") + "\nglobalThis.M = DataMasking;", ctx);
  return { M: ctx.M, pick, handlers, html: ctx.document.documentElement.dataset };
}
const memory = (m = new Map()) => ({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });

test("off until switched on; the choice is kept for the next page", () => {
  const store = memory(), a = page(store);
  assert.deepEqual([a.M.on(), a.pick.checked, a.html.masking], [false, false, "off"]);
  a.pick.checked = true; a.pick.change();
  assert.deepEqual([a.M.on(), a.html.masking], [true, "on"]);
  const b = page(store);
  assert.deepEqual([b.M.on(), b.pick.checked], [true, true]);
});

test("another tab's change is followed, listeners only hear real changes", () => {
  const store = memory(), a = page(store), seen = [];
  a.M.onChange(v => seen.push(v));
  store.setItem("web-tool.data-masking", "on");
  a.handlers.storage({ key: "other" });
  assert.equal(a.M.on(), false);
  a.handlers.storage({ key: "web-tool.data-masking" });
  a.handlers.storage({ key: null });
  assert.deepEqual([a.M.on(), a.pick.checked, seen], [true, true, [true]]);
});

test("blocked storage: the switch still works on this page", () => {
  const no = () => { throw new Error("SecurityError"); }, a = page({ getItem: no, setItem: no });
  assert.equal(a.M.on(), false);
  a.M.set(true);
  a.M.sync();
  assert.equal(a.M.on(), true);
});

test("the tools that mask have the switch", () => {
  const t = ["data-workbench/data-workbench", "fix-message-parser/fix-message-parser", "fin-message-workbench/fin-message-workbench", "home-page/home-page"].map(f => read(f + ".template.html"));
  for (const html of t) { assert.match(html, /class="masking-pick"/); assert.match(html, /@include \S*data-masking-switch\.js/); }
  assert.match(read("one-editor/one-editor.template.html"), /@include \S*data-masking-switch\.js/);
  assert.match(read("one-editor/js/workbench/settings-entries-built-in.js"), /id: "dataMasking"/);
});
