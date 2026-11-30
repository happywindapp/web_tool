// Run: node --test src/one-editor/tests/keybinding-overrides-pure-modules.test.js — phase 14g: KeyBindings (norm / clean / effective / bind / unbind) + Commands with overrides.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
vm.runInContext(["js/core/keybinding-overrides-pure.js", "js/core/command-registry.js"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;Object.assign(globalThis, { KeyBindings, Commands });", ctx);
const { KeyBindings: K, Commands } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));
const DEFS = { palette: ["Ctrl+Shift+p", "F1"], gotoLine: ["Ctrl+g"], pinTab: ["Ctrl+k Shift+Enter"], zen: ["Ctrl+k z"], save: ["Ctrl+s"], find: [] };

test("norm: canonical 1–2 step keys, junk ⇒ null", () => {
  assert.equal(K.norm("Ctrl+Shift+P"), "Ctrl+Shift+p");
  assert.equal(K.norm("  Ctrl+K   V "), "Ctrl+k v");
  assert.equal(K.norm("F5"), "F5");
  assert.equal(K.norm("Ctrl+="), "Ctrl+=");
  for (const bad of ["", "Ctrl+k v x", "Shift+Ctrl+p", 42, null, "x".repeat(70)]) assert.equal(K.norm(bad), null, String(bad));
});

test("clean: untrusted overrides (profile file / IndexedDB)", () => {
  const o = K.clean({ save: "ctrl+S", find: [], gotoLine: ["bad key here", "Ctrl+G", "Ctrl+g"], ["__proto__"]: ["Ctrl+x"], zen: ["Shift+Ctrl+p"], [""]: ["Ctrl+q"] });
  assert.deepEqual(plain(o), { save: ["Ctrl+s"], find: [], gotoLine: ["Ctrl+g"] });
  assert.deepEqual(plain(K.clean([1, 2])), {});
  assert.deepEqual(plain(K.clean(null)), {});
});

test("effective: overrides replace defaults, user keys leave other defaults, palette keys locked", () => {
  const e = K.effective(DEFS, { gotoLine: ["Ctrl+s"], save: ["F1", "Ctrl+Shift+p"], find: ["Ctrl+k"] });
  assert.deepEqual(plain(e.gotoLine), ["Ctrl+s"]);
  assert.deepEqual(plain(e.save), [], "locked palette keys stripped from another command");
  assert.deepEqual(plain(e.palette), ["Ctrl+Shift+p", "F1"]);
  assert.deepEqual(plain(e.find), ["Ctrl+k"]);
  assert.deepEqual(plain(e.pinTab), [], "a user single key that is a chord prefix takes the chord's default away");
  assert.deepEqual(plain(K.effective(DEFS, { palette: [] }).palette), ["Ctrl+Shift+p", "F1"], "palette can never lose its keys");
  assert.deepEqual(plain(K.effective(DEFS, { zen: ["F1 z"] }).zen), [], "chord after a locked key is dropped");
  const dup = K.effective(DEFS, { save: ["Ctrl+j"], find: ["Ctrl+j", "Ctrl+j x", "F9"] });
  assert.deepEqual(plain([dup.save, dup.find]), [["Ctrl+j"], ["F9"]], "clashing overrides (imported profile): the first keeps the key, chord prefix too");
});

test("bind: replace / add, conflicts removed from the other command, prefix clash, locked refused", () => {
  let r = K.bind(DEFS, {}, "zen", "Ctrl+g");
  assert.deepEqual(plain(r.removed), [{ id: "gotoLine", key: "Ctrl+g" }]);
  assert.deepEqual(plain(r.over), { zen: ["Ctrl+g"], gotoLine: [] });
  r = K.bind(DEFS, {}, "save", "Ctrl+k", "add");
  assert.deepEqual(plain(r.removed.map(x => x.id).sort()), ["pinTab", "zen"], "single key = chord prefix ⇒ the chords go");
  assert.deepEqual(plain(r.over.save), ["Ctrl+s", "Ctrl+k"]);
  r = K.bind(DEFS, {}, "find", "Ctrl+g x");
  assert.deepEqual(plain(r.removed), [{ id: "gotoLine", key: "Ctrl+g" }], "chord whose first step is a bound single key");
  assert.equal(K.bind(DEFS, {}, "save", "F1").error, "locked");
  assert.equal(K.bind(DEFS, {}, "save", "Ctrl+Shift+p x").error, "locked");
  assert.equal(K.bind(DEFS, {}, "nope", "Ctrl+j").error, "bad");
  assert.equal(K.bind(DEFS, {}, "save", "a b c").error, "bad");
  r = K.bind(DEFS, {}, "palette", "Ctrl+Alt+p", "add");
  assert.deepEqual(plain(K.effective(DEFS, r.over).palette), ["Ctrl+Shift+p", "F1", "Ctrl+Alt+p"]);
  r = K.bind(DEFS, { save: ["F9"] }, "save", "Ctrl+s");
  assert.deepEqual(plain(r.over), {}, "back to the default ⇒ no override entry");
});

test("unbind / reset: palette locked keys stay", () => {
  assert.deepEqual(plain(K.unbind(DEFS, {}, "gotoLine", "Ctrl+g")), { gotoLine: [] });
  assert.deepEqual(plain(K.unbind(DEFS, {}, "palette", "F1")), {});
  assert.deepEqual(plain(K.reset({ a: [], gotoLine: ["F9"] }, "gotoLine")), { a: [] });
});

test("Commands: overrides re-index keys, chords, later adds, change listeners", () => {
  let ran = "", changes = 0;
  const ev = (key, code, mods = {}) => ({ key, code, ctrlKey: !!mods.ctrl, metaKey: false, altKey: !!mods.alt, shiftKey: !!mods.shift, target: { closest: () => null }, preventDefault() {}, stopPropagation() {} });
  Commands.onKeysChange(() => changes++);
  Commands.add("palette", "P", ["Ctrl+Shift+p", "F1"], () => { ran = "palette"; });
  Commands.add("gotoLine", "G", "Ctrl+g", () => { ran = "gotoLine"; });
  Commands.add("zen", "Z", "Ctrl+k z", () => { ran = "zen"; });
  const r = K.bind(Commands.defaults(), Commands.overrides(), "zen", "Ctrl+g");
  Commands.setOverrides(r.over);
  assert.equal(changes, 1);
  Commands.onKey(ev("g", "KeyG", { ctrl: true }));
  assert.equal(ran, "zen");
  assert.deepEqual(plain(Commands.keysOf("gotoLine")), []);
  Commands.add("late", "L", "Ctrl+g", () => { ran = "late"; });
  assert.deepEqual(plain(Commands.keysOf("late")), [], "a command added after the overrides loses a key the user took");
  Commands.setOverrides(K.clean({ palette: [] }));
  Commands.onKey(ev("F1", "F1"));
  assert.equal(ran, "palette");
  Commands.onKey(ev("k", "KeyK", { ctrl: true }));
  Commands.onKey(ev("z", "KeyZ"));
  assert.equal(ran, "zen", "chord after reset");
  assert.equal(Commands.keyOf(ev(" ", "Space", { ctrl: true })), "Ctrl+Space");
  assert.equal(Commands.pretty("Ctrl+k Shift+Enter"), "Ctrl+K Shift+Enter");
});
