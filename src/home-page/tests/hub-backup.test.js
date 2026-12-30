// Run: node --test src/home-page/tests/hub-backup.test.js — one backup file: right owner per key, nothing lost, nothing foreign written, all or nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, load, plain } = require("./load-home-modules.js");

const { HubBackup: H, STORAGE_GROUPS } = load(["../data-workbench/js/core/text-utils.js", "js/data/storage-registry.js", "js/model/hub-backup.js"], ["HubBackup", "STORAGE_GROUPS"]);
function storage(init = {}, room = Infinity) {
  const m = new Map(Object.entries(init)), used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { m, get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k),
    setItem(k, v) { const old = m.get(k); m.set(k, v); if (used() > room) { if (old === undefined) m.delete(k); else m.set(k, old); throw new Error("QuotaExceededError"); } } };
}
const code = fn => { try { fn(); } catch (e) { return e.code; } return "no error"; };
const SAMPLE = { "web_tool.data-workbench.tab": '"csv"', "web_tool.data-workbench.securities-exam-calculator.last": "1", "vn-securities-calculator.saved": "[]", "mermaid-editor:draft": '"a"', "diagram-editor:dbml:draft": '"b\\u0001 🙂"',
  "web_tool.fix-message-parser.x": "1", "web_tool.fin-message-workbench.x": "1", "web_tool.vn-stock-price-board.ledger": "[1]", "web_tool.crypto-market-board.holdings": "{}", "web_tool.vietnamese-lunar-calendar.me": "{}", "study.cmcp.history": "[]", "web_tool.home": "{}", "web-tool.ui-size": '"small"', "web-tool.data-masking": "on", "web_tool.brand-new.x": "1" };

test("every key goes to its own group; caches and foreign keys stay out", () => {
  const id = k => H.groupOf(k)?.id;
  assert.equal(id("web_tool.data-workbench.securities-exam-calculator.last"), "securities-exam-calculator");
  assert.equal(id("web_tool.data-workbench.tab"), "data-workbench");
  assert.equal(id("web_tool.brand-new.x"), "other");
  for (const k of ["web_tool.vn-stock-price-board.universe", "web_tool.vn-stock-price-board.market.flow", "some-other-site", "__proto__"]) assert.equal(id(k), undefined, k);
  const tools = H.collect(storage({ ...SAMPLE, "web_tool.vn-stock-price-board.universe": "x", "web_tool.one-editor.gdriveKey": '"SECRET"', other: "y" }));
  assert.equal(Object.values(plain(tools)).flatMap(Object.keys).length, Object.keys(SAMPLE).length);
  assert.ok(!JSON.stringify(tools).includes("SECRET"));
});

test("export → wipe → import gives back every byte", () => {
  const file = JSON.stringify(H.build({ tools: H.collect(storage(SAMPLE)), origin: "file://" })), to = storage();
  const p = H.parse("\ufeff" + file);
  assert.equal(p.ignored, 0);
  for (const items of Object.values(p.tools)) H.apply(items, false, to);
  assert.deepEqual(Object.fromEntries(to.m), SAMPLE);
});

test("add keeps what is here, overwrite replaces it, undo brings it back unless changed since", () => {
  const s = storage({ "study.a": "old", "study.same": "1" }), items = { "study.a": "new", "study.b": "2", "study.same": "1" };
  assert.deepEqual(plain(H.compare(items, s)), { fresh: 1, same: 1, diff: 1 });
  assert.equal(H.apply(items, false, s).length, 1);
  assert.equal(s.getItem("study.a"), "old");
  const c = H.apply(items, true, s);
  assert.equal(s.getItem("study.a"), "new");
  assert.equal(H.undo(c, s), 0);
  assert.equal(s.getItem("study.a"), "old");
  const d = H.apply({ "study.c": "3" }, true, s);
  s.setItem("study.c", "edited");
  assert.equal(H.undo(d, s), 1);
  assert.equal(s.getItem("study.c"), "edited");
});

test("a full storage changes nothing", () => {
  const start = { "study.a": "old", "study.z": "keep" }, s = storage(start, 80);
  assert.equal(code(() => H.apply({ "study.a": "n", "study.b": "x".repeat(20), "study.c": "y".repeat(60) }, true, s)), "full");
  assert.deepEqual(Object.fromEntries(s.m), start);
});

test("a swap of large and small values is put back whole, by a failed import and by undo", () => {
  const start = { "study.a": "x".repeat(600), "study.b": "y".repeat(50), "study.c": "z".repeat(200) }, items = { "study.a": "A".repeat(100), "study.b": "B".repeat(550), "study.c": "C".repeat(400) };
  const s = storage(start, 900);
  assert.equal(code(() => H.apply(items, true, s)), "full");
  assert.deepEqual(Object.fromEntries(s.m), start);
  delete items["study.c"];
  assert.equal(H.undo(H.apply(items, true, s), s), 0);
  assert.deepEqual(Object.fromEntries(s.m), start);
});

test("old values that no longer fit are handed over, not lost", () => {
  const s = storage({ "study.a": "x".repeat(600), "study.b": "old" }, 700), done = H.apply({ "study.a": "A", "study.b": "new" }, true, s);
  s.setItem("other-tab", "o".repeat(500));
  let err;
  try { H.undo(done, s); } catch (e) { err = e; }
  assert.equal(err.code, "partial");
  assert.equal(s.getItem("study.b"), "old");
  const again = H.parse(JSON.stringify(H.rescue(err.lost, "")));
  assert.deepEqual(plain(again.tools), { study: { "study.a": "x".repeat(600) } });
});

test("our own backup files are recognised from their first characters", () => {
  assert.ok(H.isBackup(JSON.stringify(H.build({ tools: {} })).slice(0, 200)));
  assert.ok(H.isBackup('\ufeff{\n  "app": "web_tool.study",'));
  assert.ok(!H.isBackup('{"app":"shop"}'));
});

test("bad files are refused by name; unknown keys are counted, never written", () => {
  assert.equal(code(() => H.parse("{oops")), "json");
  assert.equal(code(() => H.parse('{"app":"x"}')), "format");
  assert.equal(code(() => H.parse("null")), "format");
  assert.equal(code(() => H.parse('{"app":"web_tool.hub","version":2,"tools":{}}')), "newer");
  assert.equal(code(() => H.parse('{"app":"web_tool.hub","version":1,"tools":{}}')), "empty");
  assert.equal(code(() => H.parse('{"app":"one-editor-profile","version":1}')), "profile");
  const p = H.parse('{"app":"web_tool.hub","version":1,"tools":{"study":{"study.a":"1","evil":"2","study.n":5,"web_tool.one-editor.gdriveKey":"k"},"__proto__":{"polluted":"1"},"x":[1]}}');
  assert.deepEqual(plain(p.tools), { study: { "study.a": "1" } });
  assert.equal(p.ignored, 4);
  assert.equal({}.polluted, undefined);
});

test("the study page's own backup is accepted, only its keys", () => {
  const p = H.parse(JSON.stringify({ app: "web_tool.study", version: 1, data: { "study.a": "1", "web_tool.theme": "dark" } }));
  assert.deepEqual([plain(p.tools), p.ignored], [{ study: { "study.a": "1" } }, 1]);
});

test("every storage prefix in the sources is registered", () => {
  const src = path.join(ROOT, ".."), found = new Set();
  for (const f of fs.readdirSync(src, { recursive: true }).map(String)) {
    if (!/\.(js|html)$/.test(f) || /tests[\\/]|[\\/]lib[\\/]|storage-registry/.test(f)) continue;
    const s = fs.readFileSync(path.join(src, f), "utf8");
    if (!/localStorage/.test(s)) continue;
    for (const m of s.matchAll(/["'`]((?:web[_-]tool|vn-securities-calculator|mermaid-editor|diagram-editor)[.:][\w.:-]*)/g)) found.add(m[1]);
    for (const m of s.matchAll(/localStorage\.(?:get|set)Item\(\s*"([^"]+)"/g)) found.add(m[1]);
  }
  assert.ok(found.size >= 10, [...found].join());
  // File type names, a database name, a sessionStorage key and two downloaded caches: not kept settings.
  const NOT_KEPT = new Set(["web_tool.hub", "web_tool.study", "web_tool.one-editor", "web_tool.one-editor:profileImported", "web_tool.vn-stock-price-board.market.", "web_tool.vn-stock-price-board.universe"]);
  assert.deepEqual([...found].filter(k => !NOT_KEPT.has(k) && (H.groupOf(k + "x")?.id ?? "other") === "other"), []);
  assert.ok(STORAGE_GROUPS.every(g => g.name || fs.existsSync(path.join(ROOT, "../../tools", g.id + ".html"))));
});
