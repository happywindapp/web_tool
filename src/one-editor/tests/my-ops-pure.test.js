// Run: node --test src/one-editor/tests/my-ops-pure.test.js — my operations: header, stored list, merge, and the Worker side with the samples.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = vm.createContext({ PowerDemos: {}, setTimeout });
vm.runInContext(["js/core/my-ops-pure.js", "js/extras/sandbox-function-call.js", "js/extras/my-ops-samples.js"].map(read).join("\n") + "\nObject.assign(globalThis, { MyOpsPure, SandboxCall, MyOpsSamples });", ctx);
const { MyOpsPure: P, SandboxCall: S, MyOpsSamples: X } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));
const op = (id, name, code = "function run(t) { return t; }", ok = false) => ({ id, name, lang: "", args: "", code, ok });

// Runs the Worker source in a vm the way the child page does; → { result, logs }.
function call(code, text, more = {}) {
  const { message } = S.make({ code, text, ...more }, "42"), logs = [], on = {};
  return new Promise(done => {
    const self = { postMessage: m => m.type === "result" || m.type === "fail" ? done({ result: plain(m), logs }) : logs.push(plain(m)), addEventListener: (k, f) => { on[k] = f; } };
    const w = vm.createContext({ self, console: {} });
    try { vm.runInContext(message.src, w, { filename: "blob:test" }); } catch (e) { done({ syntax: e }); return; }
    on.message?.({ data: message.input });
  });
}

test("header: name, id, lang, args; only at the top; a userscript is not ours", () => {
  assert.deepEqual(plain(P.head("// @name  UTC to +07:00\n// @id my-abc123def4\n// @lang  Log\n// @args ORD-\\d+  \nfunction run() {}\n// @name later")), { name: "UTC to +07:00", id: "my-abc123def4", lang: "Log", args: "ORD-\\d+" });
  assert.equal(P.isCode("const a = 1;\n// @name x"), false);
  assert.equal(P.isCode("// ==UserScript==\n// @name x\n// ==/UserScript=="), false);
  assert.equal(P.isCode("// @namespace x"), false);
  assert.equal(P.head("// @name a\n// @id base64Decode").id, "");
});

test("withHead writes name and id once and keeps the other lines", () => {
  const code = "#!/usr/bin/env node\n// note\n// @name  old\nfunction run() {}\n", once = P.withHead(code, { name: "new", id: "my-abc123def4" });
  assert.equal(once, "#!/usr/bin/env node\n// note\n// @name  new\n// @id    my-abc123def4\nfunction run() {}\n");
  assert.equal(P.withHead(once, { name: "new", id: "my-abc123def4" }), once);
  assert.deepEqual(plain(P.head(P.withHead("function run() {}", { name: "x", id: "my-abc123def4" }))), { name: "x", id: "my-abc123def4", lang: "", args: "" });
});

test("a forged list: built-in id, __proto__, too long, approval claimed by the file", () => {
  const evil = JSON.parse('[{"id":"base64Decode","name":"__proto__","code":"x","ok":true,"__proto__":{"y":1}},{"id":"my-abc123def4","name":"a","code":5},{"id":"my-abc123def4","name":"big","code":"' + "x".repeat(P.MAX_CODE + 1) + '"},null,{"name":" ","code":"x"},{"id":"my-abc123def4","name":"__proto__","code":"y"}]');
  const r = plain(P.clean(evil));
  assert.deepEqual(r.map(o => [o.name, o.ok]), [["__proto__", false], ["__proto__ (2)", false]]);
  assert.ok(P.isId(r[0].id) && r[0].id !== "base64Decode");
  assert.equal(r[1].id, "my-abc123def4");
  assert.equal(P.clean(Array.from({ length: 150 }, (_, i) => op("", "n" + i))).length, P.MAX);
  assert.deepEqual(plain(P.clean("x")), []);
  assert.equal(P.clean([op("my-aaaaaa", "a", "x", true)], true)[0].ok, true);
  assert.equal("ok" in P.pack([op("my-aaaaaa", "a", "x", true)])[0], false);
});

test("merge: same one stays, changed code has to be agreed to again, ids of the file map to ids here", () => {
  const old = [op("my-aaaaaa", "a", "1", true), op("my-bbbbbb", "b", "2", true)];
  const inc = P.clean([op("my-aaaaaa", "a", "1"), op("my-cccccc", "b", "3"), op("my-bbbbbb", "z", "9")]);
  assert.equal(P.clashes(old, inc), 2);
  const keep = plain(P.merge(old, inc, false));
  assert.deepEqual(keep.list.map(o => [o.name, o.code, o.ok]), [["a", "1", true], ["b", "2", true], ["b (2)", "3", false], ["z", "9", false]]);
  assert.equal(new Set(keep.list.map(o => o.id)).size, 4);
  assert.notEqual(keep.ids["my-bbbbbb"], "my-bbbbbb");
  const over = plain(P.merge([old[0], old[1]], P.clean([op("my-cccccc", "b", "3")]), true));
  assert.deepEqual(over.list[1], op("my-bbbbbb", "b", "3", false));
  assert.deepEqual(over.ids, { "my-cccccc": "my-bbbbbb" });
  assert.equal(P.merge(Array.from({ length: P.MAX }, (_, i) => op("my-" + String(i).padStart(6, "0"), "n" + i)), P.clean([op("my-zzzzzz", "zz", "q")]), false).lost, 1);
});

test("replace: two operations of the file never take over the same one here", () => {
  const r = plain(P.merge([op("my-aaaaaa", "X", "0", true)], P.clean([op("my-bbbbbb", "X", "2"), op("my-aaaaaa", "Y", "1")]), true));
  assert.deepEqual(r.list.map(o => [o.name, o.code, o.ok]), [["X", "2", false], ["Y", "1", false]]);
  assert.equal(r.ids["my-bbbbbb"], "my-aaaaaa");
  assert.equal(r.ids["my-aaaaaa"], r.list[1].id);
  assert.notEqual(r.list[1].id, "my-aaaaaa");
});

test("carry, remapSteps, remapKeys, remapMacro", () => {
  assert.deepEqual(plain(P.remapMacro([{ c: "op-my-aaaaaa" }, { t: "op-my-aaaaaa" }, { c: "find" }], { "my-aaaaaa": "my-bbbbbb" })), [{ c: "op-my-bbbbbb" }, { t: "op-my-aaaaaa" }, { c: "find" }]);
  assert.deepEqual(plain(P.carry([op("my-aaaaaa", "a", "1"), op("my-bbbbbb", "b", "2")], [op("my-cccccc", "c", "1", true)])).map(o => o.ok), [true, false]);
  const steps = [{ op: "trim" }, { op: "my-op", args: { id: "my-aaaaaa", name: "a" } }, { op: "my-op" }, null];
  assert.deepEqual(plain(P.remapSteps(steps, { "my-aaaaaa": "my-bbbbbb" })), [{ op: "trim" }, { op: "my-op", args: { id: "my-bbbbbb", name: "a" } }, { op: "my-op" }, null]);
  assert.deepEqual(plain(P.remapKeys({ "op-my-aaaaaa": ["Alt-1"], "op-hex": ["Alt-2"] }, { "my-aaaaaa": "my-bbbbbb" })), { "op-my-bbbbbb": ["Alt-1"], "op-hex": ["Alt-2"] });
});

const LOG = X.demos["my-op-utc"].payload().views[1][0].t;
test("sample: UTC to +07:00 crosses midnight and keeps separator and fraction", async () => {
  const { result } = await call(X.code("utc"), LOG + "2026-12-31 20:00:00,5Z end\n2026-13-41T00:00:00Z bad\n");
  const lines = result.text.split("\n");
  assert.ok(lines[0].startsWith("2026-12-25T09:15:03.120+07:00 INFO"));
  assert.ok(lines[4].startsWith("2026-12-26T06:59:59.999+07:00 ERROR"));
  assert.equal(lines[5], "2027-01-01 03:00:00,5+07:00 end");
  assert.equal(lines[6], "2026-13-41T00:00:00Z bad");
});
test("sample: JSON inside log lines, braces inside a string", async () => {
  const { result } = await call(X.code("json"), LOG + 'x [not json] {"a":"\\"}"} tail [1,2]\n');
  const v = JSON.parse(result.text);
  assert.equal(v.length, 6);
  assert.deepEqual(v.slice(3), [{ orderId: "ORD-1002", reason: "limit {daily}" }, { a: '"}' }, [1, 2]]);
});
test("sample: group by order id uses ctx.args", async () => {
  const { result } = await call(X.code("order"), LOG, { args: "ORD-\\d+" });
  assert.match(result.text, /^== ORD-1001 \(2\) ==\n/);
  assert.match(result.text, /\n== ORD-1002 \(3\) ==\n/);
  assert.deepEqual(result.notes, ["2 orders"]);
});

test("failures: line of the user's code, wrong type, no run", async () => {
  const bad = await call(X.demos["my-op-throws"].payload().views[0][0].t, "a\nb");
  assert.equal(bad.result.type, "fail");
  assert.equal(bad.result.line, 5);
  assert.deepEqual(bad.logs.map(l => [l.text, l.line]), [["first line: a", 4]]);
  assert.equal((await call("const a = 1;", "")).result.kind, "norun");
  for (const [v, type] of [["{}", "object"], ["[1]", "Array"], ["null", "null"], ["undefined", "undefined"], ["5", "number"], ["{ text: 5 }", "object"]]) assert.deepEqual((({ kind, text }) => [kind, text])((await call(`const run = () => (${v});`, "")).result), ["type", type]);
  assert.ok((await call(X.demos["my-op-syntax"].payload().views[0][0].t, "")).syntax);
  assert.equal((await call("async function run(t, c) { return { text: c.lines.join('|'), lang: 'Log', notes: 'n' }; }", "a\r\nb")).result.text, "a|b");
});

test("ctx.csv: quotes, separators, headers, round trip", async () => {
  const js = async (body, text = "") => JSON.parse((await call("function run(text, ctx) { return JSON.stringify(" + body + "); }", text)).result.text);
  assert.deepEqual(await js("ctx.csv.parse(text)", '\ufeffa;b\r\n"x;1";"say ""hi"""\r\n;\n'), [["a", "b"], ["x;1", 'say "hi"'], ["", ""]]);
  assert.deepEqual(await js("ctx.csv.parse(text, { header: true })", 'id,note\n1,"two\nlines"\n2'), [{ id: "1", note: "two\nlines" }, { id: "2", note: "" }]);
  assert.deepEqual(await js("ctx.csv.stringify([{ a: 1, b: 'x,y' }, { a: null, c: 'q\"' }])"), 'a,b,c\n1,"x,y",\n,,"q"""\n');
  assert.deepEqual(await js("ctx.csv.parse(ctx.csv.stringify([['a', 'b\\r\\n'], ['', 'ạ😀']]))"), [["a", "b\r\n"], ["", "ạ😀"]]);
});

test("the child page holds no user text, so code cannot close its script tag", () => {
  const { html } = S.make({ code: "x</scr" + "ipt><b>", text: "SECRET" }, "42");
  assert.ok(!html.includes("SECRET") && !html.includes("<b>"));
});
