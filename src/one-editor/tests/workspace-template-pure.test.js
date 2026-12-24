// Phase 20c: template cleaning (version, unknown fields, secrets), stored list with damaged entries, duplicate names.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/core/workspace-template-pure.js"), "utf8") + "\n;globalThis.W = WsTemplate;", ctx);
const W = ctx.W, env = { layouts: ["1", "2c", "4g"], langs: ["Log", "JSON"] }, plain = x => JSON.parse(JSON.stringify(x));

test("clean keeps only the allowed fields", () => {
  const t = plain(W.clean({ v: 1, id: "abc", name: " My\u0000 set ", layout: "4g", handle: {}, secret: "MARK", tabs: [
    { view: 2, name: "C:\\work\\a.log", lang: "Log", op: "filter", text: "MARK", handle: { MARK: 1 }, path: "MARK", opts: { q: "ERROR", regex: true, ctx: 2, apiKey: "MARK", password: "MARK", list: ["MARK"], obj: { MARK: 1 }, long: "x".repeat(201), nan: NaN } },
    { view: 9, lang: "Nope", op: "Bad Op!", opts: { q: "MARK" } }, null, "x"] }, env));
  assert.deepEqual(t, { v: 1, id: "abc", name: "My set", layout: "4g", tabs: [{ view: 2, name: "C work a.log", lang: "Log", op: "filter", opts: { q: "ERROR", regex: true, ctx: 2 } }, { view: 0, name: "tab-2", lang: "" }] });
  assert.ok(!JSON.stringify(t).includes("MARK"));
  assert.equal(W.clean({ v: 1, name: "a", layout: "zz", tabs: [{}] }, env).layout, "2c");
  for (const [bad, code] of [[null, "format"], [{ v: 2, name: "a", tabs: [{}] }, "version"], [{ v: 1, name: "a", tabs: [] }, "format"], [{ v: 1, name: "  ", tabs: [{}] }, "format"], [{ v: 1, name: "a", tabs: "x" }, "format"]]) assert.throws(() => W.clean(bad, env), e => e.code === code);
  assert.equal(W.clean({ v: 1, name: "a", tabs: Array(99).fill({}) }, env).tabs.length, 30);
});

test("read splits usable entries from the ones to keep untouched", () => {
  const newer = { v: 9, name: "from the future", tabs: [{}], extra: 1 }, r = W.read([{ v: 1, name: "ok", tabs: [{}] }, newer, 5], env);
  assert.deepEqual(plain(r.list.map(t => t.name)), ["ok"]);
  assert.equal(r.other[0].raw, newer);
  assert.deepEqual(plain(r.other.map(o => o.why)), ["version", "format"]);
  assert.deepEqual(plain(W.read("junk", env)), { list: [], other: [] });
});

test("freeName numbers a taken name, whatever its case", () => {
  assert.equal(W.freeName("Log", ["CSV"]), "Log");
  assert.equal(W.freeName("log", ["Log", "LOG (2)"]), "log (3)");
});

test("place: taken names get a number and options follow their tab", () => {
  const out = plain(W.place([{ name: "left.csv", opts: { right: "right.csv", n: 1 } }, { name: "right.csv" }], ["RIGHT.csv", "x"]));
  assert.deepEqual(out, [{ name: "left.csv", opts: { right: "right (2).csv", n: 1 } }, { name: "right (2).csv" }]);
});
