// Run: node --test src/one-editor/tests/transform-recipe-pure-modules.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.join(__dirname, "..");
const T = (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s;
const ctx = vm.createContext({ T, I18n: { lang: "en", num: String }, Intl, TextEncoder, TextDecoder, URL, atob, btoa, crypto: globalThis.crypto, Blob, CompressionStream, DecompressionStream, performance, Docs: { text: d => d.text } });
const src = f => fs.readFileSync(path.join(root, f), "utf8");
vm.runInContext([
  "../data-workbench/js/core/text-utils.js", "../data-workbench/js/parsers/json-tolerant-parser.js", "js/notepadpp/line-and-text-operations.js",
  "js/devtools/uuid-epoch-base-tools.js", "js/devtools/string-escape-url-tools.js", "js/devtools/jwt-decode.js", "js/devtools/devtools-report-ops.js",
  "js/extras/smart-anonymizer-pure.js", "js/core/csv-write-safe-pure.js", "js/extras/template-fill-pure.js", "js/extras/transform-recipe-ops.js", "js/extras/transform-recipe-runner.js", "js/extras/recipe-batch-pure.js",
].map(src).join("\n;\n") + "\n;Object.assign(globalThis, { RecipeOps, RecipeRun, RecipeBatch });", ctx);
const { RecipeOps, RecipeRun, RecipeBatch: B } = ctx;
const steps = list => RecipeRun.clean(list);

test("recipe: Base64 → gunzip → JSON format, per-step states", async () => {
  const b64 = zlib.gzipSync(Buffer.from('{"id":12345678901234567890,"ok":true}')).toString("base64");
  const r = await RecipeRun.run(b64 + "\n", steps([{ op: "b64dec" }, { op: "gunzip" }, { op: "json" }]));
  assert.equal(r.error, null);
  assert.equal(r.text, '{\n  "id": 12345678901234567890,\n  "ok": true\n}\n', "big number kept");
  assert.equal(r.states.map(s => s.state + ":" + s.kind).join(), "ok:bytes,ok:bytes,ok:text");
});

test("recipe: first failing step stops the rest, output = last good value; off steps skipped", async () => {
  const r = await RecipeRun.run("aGVsbG8=", steps([{ op: "b64dec" }, { op: "upper", on: false }, { op: "gunzip" }, { op: "lower" }]));
  assert.equal(r.error.i, 2);
  assert.match(r.error.message, /gzip/);
  assert.equal(r.states.map(s => s.state).join(), "ok,off,error,skip");
  assert.equal(r.text, "hello");
  const bin = await RecipeRun.run("AAEC/w==", steps([{ op: "b64dec" }]));
  assert.equal(bin.binary, true);
  assert.equal(bin.text, "00000000  00 01 02 ff\n");
});

test("recipe ops: hex, Base64URL, URL / HTML, regex replace + filter, hash, epoch, compress round trip", async () => {
  const run = async (t, list) => (await RecipeRun.run(t, steps(list))).text;
  assert.equal(await run("Hi!", [{ op: "hexenc", args: { sep: ":" } }]), "48:69:21");
  assert.equal(await run("0x48 0x69", [{ op: "hexdec" }]), "Hi");
  assert.equal(await run("ü?", [{ op: "b64url" }]), "w7w_");
  assert.equal(await run("a%20b&amp;", [{ op: "urldec" }, { op: "htmldec" }]), "a b&");
  assert.equal(await run("2026-11-20", [{ op: "replace", args: { find: "(\\d+)-(\\d+)-(\\d+)", repl: "$3/$2/$1\\n", flags: "g" } }]), "20/11/2026\n");
  assert.equal(await run("INFO a\nERROR b\nWARN c\n", [{ op: "filter", args: { find: "error|warn" } }]), "ERROR b\nWARN c\n");
  assert.equal(await run("INFO a\nERROR b\n", [{ op: "filter", args: { find: "error", invert: true } }]), "INFO a\n");
  assert.equal(await run("abc", [{ op: "hash", args: { alg: "SHA-256" } }]), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(await run("t=1763630400", [{ op: "epoch" }]), "t=2025-11-20T09:20:00Z");
  assert.equal(await run("round trip ✓", [{ op: "gzip" }, { op: "b64enc" }, { op: "b64dec" }, { op: "gunzip" }]), "round trip ✓");
  assert.equal(await run("x", [{ op: "deflate" }, { op: "inflate" }]), "x");
  assert.match((await RecipeRun.run("([", steps([{ op: "replace", args: { find: "([" } }]))).error.message, /Regex/);
});

test("recipe: untrusted steps cleaned, input limit, zip bomb cap", async () => {
  const c = RecipeRun.clean([{ op: "nope" }, { op: "hash", args: { alg: "MD5" } }, { op: "replace", args: { find: 5, repl: "x" } }, null, { op: "json", on: false }]);
  assert.deepEqual(JSON.parse(JSON.stringify(c)), [{ op: "hash", on: true, args: { alg: "SHA-256" } }, { op: "replace", on: true, args: { find: "", repl: "x", flags: "g" } }, { op: "json", on: false, args: {} }]);
  await assert.rejects(RecipeRun.run("x".repeat(10 * 1024 * 1024 + 1), []), /10 MB/);
  const bomb = zlib.gzipSync(Buffer.alloc(51 * 1024 * 1024)).toString("base64");
  const r = await RecipeRun.run(bomb, steps([{ op: "b64dec" }, { op: "gunzip" }]));
  assert.match(r.error.message, /50 MB/);
});

test("recipe: base64 → pick → mask → CSV; big numbers, nested keys, formula guard", async () => {
  const src = Buffer.from('[{"id":12345678901234567890,"user":{"email":"ab@example.com"},"note":"=1+1","x":1},{"id":2,"user":{"email":"cd@example.com"},"note":"-5"}]').toString("base64");
  const r = await RecipeRun.run(src, steps([{ op: "b64dec" }, { op: "json" }, { op: "jsonPick", args: { fields: "id, user.email, note" } }, { op: "jsonMask", args: { fields: "user.email", keep: "4" } }, { op: "csv" }]));
  assert.equal(r.text, "id,user.email,note\n12345678901234567890,***.com,'=1+1\n2,***.com,-5\n");
});

test("recipe: a field to mask that is missing, broken JSON in strict mode and unknown picks are errors", async () => {
  const go = async (t, list, strict) => (await RecipeRun.run(t, steps(list), undefined, strict)).error?.message || "";
  assert.match(await go('{"a":1}', [{ op: "jsonMask", args: { fields: "a, email" } }]), /email/);
  assert.match(await go('{"a":1}', [{ op: "jsonPick", args: { fields: "zz" } }]), /zz/);
  assert.match(await go('{"a": }', [{ op: "json" }], true), /dòng 1/);
  const soft = await RecipeRun.run('{"a": }', steps([{ op: "json" }]));
  assert.ok(soft.error === null && soft.states[0].fixes > 0, "outside a batch the repair is counted");
});

test("batch: safe names, duplicates, ZIP parts, report without data", () => {
  assert.deepEqual([...["../../etc/passwd", "C:\\x\\a.json", "/abs/b.json", "a/./b/../c?.txt", "con"].map(B.safePath)], ["etc/passwd", "x/a.json", "abs/b.json", "a/b/c_.txt", "_con"]);
  const items = [{ path: "p/a.json", size: 1 }, { path: "q/a.json", size: 1 }, { path: "p/A.log", size: 1 }, { path: "../p/a.json", size: 1 }, { path: "bad.json", size: 9 }, { path: "later.json", size: 1 }];
  const big = 60 * 1048576, r = B.pack(items, [{ ok: true, bytes: big }, { ok: true, bytes: big }, { ok: true, bytes: 1 }, { ok: true, bytes: 1 }, { ok: false, step: "1. JSON", error: 'near "secret value" me@example.com' }], "csv");
  assert.deepEqual(JSON.parse(JSON.stringify(r.parts.map(p => p.map(f => f.name)))), [["p/a.csv"], ["q/a.csv", "p/A (2).csv", "p/a (3).csv"]]);
  assert.deepEqual([r.ok, r.failed], [4, 1]);
  assert.match(r.report, /bad\.json,error,,1\. JSON,near “…” user_01@example\.test,9,\n/);
  assert.match(r.report, /later\.json,not run/);
  assert.equal(B.samples([1, 2, 3, 4, 5].map(size => ({ size }))).length, 3);
});
