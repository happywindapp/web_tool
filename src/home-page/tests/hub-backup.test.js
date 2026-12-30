// Run: node --test src/home-page/tests/hub-backup.test.js — one backup file: right owner per key, nothing lost, nothing foreign written, all or nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, load, plain } = require("./load-home-modules.js");

const { HubBackup: H, STORAGE_GROUPS, Crypt } = load([
  "../data-workbench/js/core/text-utils.js",
  "../data-workbench/js/core/i18n-ui-language-vi-en.js",
  "js/i18n/en-home-strings.js",
  "js/data/storage-registry.js",
  "../one-editor/js/core/encrypted-share-codec.js",
  "js/model/hub-backup.js",
], ["HubBackup", "STORAGE_GROUPS", "Crypt"], { crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob });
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

test("storageUsage counts characters (not UTF-16 bytes) separating backup data, caches and foreign keys", () => {
  const s = storage({
    "study.a": "x".repeat(100),
    "web_tool.vn-stock-price-board.universe": "y".repeat(200),
    "foreign": "z".repeat(50),
  });
  const u = plain(H.storageUsage(s));
  assert.equal(u.backupChars, "study.a".length + 100);
  assert.equal(u.cacheChars, "web_tool.vn-stock-price-board.universe".length + 200);
  assert.equal(u.otherChars, "foreign".length + 50);
  assert.equal(u.totalChars, u.backupChars + u.cacheChars + u.otherChars);
  assert.equal(u.quotaChars, 5 * 1024 * 1024);
  assert.ok(u.pct >= 0 && u.pct <= 100);
  const half = storage({ "study.a": "x".repeat(2.5 * 1024 * 1024) });
  const uh = plain(H.storageUsage(half));
  assert.ok(uh.pct > 45 && uh.pct < 55, `expected ~50%, got ${uh.pct}%`);
});

test("reminder fires only when real personal data exists (ignores UI prefs and empty values), respects backupAt and snooze", () => {
  const now = Date.UTC(2026, 11, 30), day = 864e5;
  const tools = { home: { "web_tool.home": "{}" } };
  assert.equal(H.reminder({ tools, now }).due, false);
  const prefsOnly = H.collect(storage({
    "study.hub.theme": "dark",
    "study.hub.sort": "name",
    "study.hub.density": "compact",
    "study.game.theme": "light",
    "study.qlq.flowchart.theme": "dark",
    "web_tool.data-workbench.tab": '"format"',
    "web_tool.fix-message-parser.cols3": "false",
    "web_tool.fix-message-parser.wrap": "true",
    "web_tool.vietnamese-lunar-calendar.tab": '"cal"',
    "web_tool.vn-stock-price-board.tab": '"watch"',
    "web_tool.vn-stock-price-board.opts": '{"rate":"5"}',
    "web_tool.crypto-market-board.tab": '"watch"',
    "web_tool.crypto-market-board.dtab": '"overview"',
    "web_tool.crypto-market-board.sel": '"BTC"',
    "web_tool.crypto-market-board.opts": '{"cur":"USD"}',
    "study.qlq.wrong": "{}",
    "study.qlq.history": "[]",
    "web_tool.vietnamese-lunar-calendar.dayNotes": "[]",
    "web_tool.data-workbench.draft.format": "",
    "web_tool.vn-stock-price-board.notes": "null",
  }));
  // Backup still keeps all preference keys.
  assert.ok(prefsOnly.study["study.hub.theme"] === "dark");
  assert.ok(prefsOnly["data-workbench"]["web_tool.data-workbench.tab"] === '"format"');
  // Reminder does NOT fire for prefs or empty values.
  assert.equal(H.reminder({ tools: prefsOnly, now }).due, false);
  assert.equal(H.hasEditorData({ counts: { prefs: 3, notes: 0, snippets: 0 }, left: 0, unsaved: 0 }), false);
  assert.equal(H.hasEditorData({ counts: { prefs: 0, notes: 1 }, left: 0, unsaved: 0 }), true);
  assert.equal(H.hasEditorData({ counts: { prefs: 0, notes: 0 }, left: 1, unsaved: 0 }), true);
  assert.equal(H.hasEditorData({ counts: { prefs: 0, notes: 0 }, left: 0, unsaved: 2 }), true);

  const personal = { study: { "study.qlq.history": '[{"score":8}]' } };
  assert.equal(H.reminder({ tools: personal, now }).due, true);
  assert.equal(H.reminder({ tools: personal, backupAt: now - 5 * day, now }).due, false);
  assert.equal(H.reminder({ tools: personal, backupAt: now - 15 * day, now }).due, true);
  assert.equal(H.reminder({ tools: personal, backupAt: now - 15 * day, snoozeUntil: now + 3 * day, now }).due, false);
  assert.equal(H.reminder({ tools, hasEditor: true, now }).due, true);
});

test("L6: isCompleteBackup requires every group with real personal data (excluding history)", () => {
  const tools = {
    study: { "study.qlq.history": '[{"score":8}]' },
    "vn-stock-price-board": { "web_tool.vn-stock-price-board.watch": '["AAA"]' },
    "data-workbench": { "web_tool.data-workbench.tab": '"format"' },
  };
  assert.equal(H.isCompleteBackup({ tools, hasEditor: false, selected: new Set(["study"]) }), false);
  assert.equal(H.isCompleteBackup({ tools, hasEditor: false, selected: new Set(["study", "vn-stock-price-board"]) }), true);
  assert.equal(H.isCompleteBackup({ tools, hasEditor: true, selected: new Set(["study", "vn-stock-price-board"]) }), false);
  assert.equal(H.isCompleteBackup({ tools, hasEditor: true, selected: new Set(["study", "vn-stock-price-board", "one-editor"]) }), true);
});

test("encrypted backup round-trips byte-for-byte and rejects wrong password or tampered data", async () => {
  const payload = H.build({ tools: H.collect(storage(SAMPLE)), origin: "https://example.test" });
  const fastCrypt = { ...Crypt, ITER: 100000 };
  const enc = await H.encrypt(payload, "correct-pass-123", fastCrypt);
  const text = JSON.stringify(enc);
  assert.ok(H.isBackup(text.slice(0, 200)));
  let caught = null;
  try { H.parse(text); } catch (e) { caught = e; }
  assert.equal(caught?.code, "encrypted");

  const dec = await H.decrypt(caught.envelope, "correct-pass-123", fastCrypt);
  const to = storage();
  for (const items of Object.values(dec.tools)) H.apply(items, false, to);
  assert.deepEqual(Object.fromEntries(to.m), SAMPLE);

  await assert.rejects(() => H.decrypt(caught.envelope, "wrong-password-1", fastCrypt));
  const tampered = { ...caught.envelope, ct: (caught.envelope.ct[0] === "A" ? "B" : "A") + caught.envelope.ct.slice(1) };
  await assert.rejects(() => H.decrypt(tampered, "correct-pass-123", fastCrypt));

  assert.equal(code(() => H.parse(JSON.stringify({ ...enc, iter: 500 }))), "format");
  assert.equal(code(() => H.parse(JSON.stringify({ ...enc, iter: 99999999 }))), "format");
});
