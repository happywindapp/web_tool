// Run: node --test src/one-editor/tests/phase16-cleanup-pure-modules.test.js — phase 16 cleanup (WT-12 / WT-13): table extra cells, X.509 broken extension, profile prefs plan,
// SWIFT stray text + linear block 4 end, repeated query keys in axios / Python, D2 + numbered-line regexes, Base32 / Ascii85 damage, unknown charsets, OpenAPI resFieldOptional.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ atob, btoa, unescape, encodeURIComponent, decodeURIComponent, TextDecoder, TextEncoder, DataView, URL, URLSearchParams, console, T: (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m) });
ctx.globalThis = ctx;
vm.runInContext("var PowerDemos = {};\n" + ["../data-workbench/third-party/js-yaml.min.js", "js/extras/sql-on-tabs-pure.js", "js/devtools/x509-der-decode-pure.js", "js/core/my-ops-pure.js", "js/core/my-library-import-export-pure.js",
  "js/core/note-link-refs-pure.js", "js/core/profile-backup-pure.js", "js/log/swift-mt-parse-pure.js", "js/devtools/curl-parse-and-codegen-pure.js", "js/devtools/curl-request-codegen-pure.js", "js/devtools/base-n-hmac-uuid7-cidr-chmod-pure.js",
  "js/extras/eml-mime-parse-pure.js", "js/extras/har-model-pure.js", "js/extras/openapi-doc-model-pure.js", "js/extras/openapi-breaking-diff-pure.js", "js/devtools/curl-x509-protobuf-openapi-demos.js"].map(read).join("\n;\n")
  + "\n;Object.assign(globalThis, { SqlTabsPure: sqlTabsPureFactory(), X509, ProfileFile, SwiftMt, CurlConv, CurlGen, EncPlus, EmlMime, OpenApiDoc, ApiDiff, Har: harModelFactory(CurlConv.SECRET) });", ctx);
const { SqlTabsPure, X509, ProfileFile, SwiftMt, CurlConv, CurlGen, EncPlus, EmlMime, OpenApiDoc, ApiDiff, Har, PowerDemos } = ctx;
const timed = (fn, ms, what) => { const s = performance.now(); fn(); const d = performance.now() - s; assert.ok(d < ms, what + " took " + d.toFixed(0) + " ms"); };

test("readTable counts rows with non-empty cells past the header", () => {
  const t = SqlTabsPure.readTable("a,b\n1,2\n3,4,5\n6,7,\n8,9,,x\n", "CSV");
  assert.deepEqual([t.cols.length, t.rows.length, t.extra], [2, 4, 2]);
  assert.equal(SqlTabsPure.readTable("a,b\n1,2\n", "CSV", true).extra, 0);
});

test("X.509: a damaged extension is marked bad, the certificate still decodes", () => {
  const pem = PowerDemos["x509-pem"].payload().views[0][0].t, der = X509.blocks(pem)[0].der.slice();
  // subjectAltName: OID 2.5.29.17 then OCTET STRING { SEQUENCE … } — make the inner SEQUENCE claim more bytes than the OCTET STRING holds.
  const at = der.findIndex((b, i) => b === 0x06 && der[i + 1] === 3 && der[i + 2] === 0x55 && der[i + 3] === 0x1d && der[i + 4] === 0x11);
  assert.ok(at > 0, "demo cert has a SAN");
  let k = at + 5;
  if (der[k] === 0x01) k += 3;
  assert.equal(der[k], 0x04);
  const inner = k + 2 + (der[k + 1] & 0x80 ? der[k + 1] & 0x7f : 0);
  assert.equal(der[inner], 0x30);
  der[inner + 1] = 0x7f;
  const f = X509.decode(der, Date.UTC(2026, 10, 27));
  assert.ok(f.extensions.some(x => x.bad), JSON.stringify(f.extensions));
  assert.ok(f.subject.length > 0);
});

test("profile prefsPlan: wrong types kept, replace-all writes first and drops the rest (never gdriveKey)", () => {
  const now = { theme: "dark", size: 14, list: [1], gdriveKey: "k", old: true };
  const merge = ProfileFile.prefsPlan(now, { theme: "light", size: "big", fresh: 1 }, false);
  assert.deepEqual(JSON.parse(JSON.stringify(merge)), { set: { theme: "light", fresh: 1 }, drop: [], wrong: ["size"] });
  const all = ProfileFile.prefsPlan(now, { theme: "light", size: "big" }, true);
  assert.deepEqual([...all.drop].sort(), ["list", "old"]);
  assert.deepEqual(Object.keys(all.set), ["theme"]);
});

test("SWIFT: stray text is reported, one-line messages stay linear", () => {
  const msg = "{1:F01AAAABBBBXXXX0000000000}{2:I540CCCCDDDDXXXXN}{4:\n";
  const r = SwiftMt.parse("junk\n" + msg + "garbage\n:20C::SEME//X\n-}\ntrailer\n$\n" + msg + ":20C::SEME//Y\n-}\n");
  const codes = r.messages.map(m => m.errors.filter(e => /stray/.test(e.code)).map(e => e.code + ":" + e.line));
  assert.deepEqual(JSON.parse(JSON.stringify(codes)), [["strayText:1", "stray4:3", "strayText:6"], []]);
  const one = "{1:F01AAAABBBBXXXX0000000000}{2:I540CCCCDDDDXXXXN}{4: :16R:GENL -}".repeat(8000);
  timed(() => SwiftMt.parse(one), 500, "8k one-line messages");
});

test("cURL → axios / Python keep repeated query keys", () => {
  const r = CurlConv.parse("curl 'https://api.example.invalid/items?tag=a&tag=b&page=2'");
  assert.match(CurlGen.gen(r, "axios"), /params: new URLSearchParams\(\[\n\s+\["tag", "a"\],\n\s+\["tag", "b"\],/);
  assert.match(CurlGen.gen(r, "python"), /params=\[\n\s+\("tag", "a"\),\n\s+\("tag", "b"\),/);
  const one = CurlConv.parse("curl 'https://api.example.invalid/items?tag=a&page=2'");
  assert.match(CurlGen.gen(one, "axios"), /params: \{\n\s+"tag": "a",/);
});

test("D2 detect + Plain Text numbered-line regexes: linear, dates / IPs / times not numbered", () => {
  const d2 = vm.runInNewContext(/\[(\/\^\[ \\t\]\*\[\\w\."\]\+.*?\/gm), 1\]/.exec(read("js/editor/language-detect.js"))[1]);
  for (const s of [" ".repeat(20000) + "x", "a".repeat(10) + " ".repeat(20000) + "-", "a ".repeat(10000) + "!"]) timed(() => { d2.lastIndex = 0; d2.test(s); }, 50, "D2 regex");
  for (const s of ["a -> b", "\"my node\" -> \"other one\": label", "x.y <-> z", "a--b"]) { d2.lastIndex = 0; assert.ok(d2.test(s), s); }
  const num = vm.runInNewContext(/NUM = (\/.*?\/);/.exec(read("js/editor/plain-text-symbol-lead-lines.js"))[1]);
  for (const s of ["1. item", "2/ x", "3.1 sub", "4) x", "1.2.3 deep"]) assert.ok(num.test(s), s);
  for (const s of ["192.168.1.1 down", "27.11.2026 họp", "2026-11-27 họp", "27/11/2026 x", "10:30 gọi"]) assert.ok(!num.test(s), s);
});

test("Base32 cut short and Ascii85 'z' inside a group throw", () => {
  const ok = EncPlus.b32enc(new TextEncoder().encode("hello world"));
  assert.equal(new TextDecoder().decode(EncPlus.b32dec(ok)), "hello world");
  assert.throws(() => EncPlus.b32dec(ok.replace(/=+$/, "").slice(0, -1)), /Base32/);
  const a = EncPlus.a85enc(Uint8Array.from([0, 0, 0, 0, 1, 2, 3, 4]));
  assert.ok(a.startsWith("z"));
  assert.deepEqual([...EncPlus.a85dec(a)], [0, 0, 0, 0, 1, 2, 3, 4]);
  assert.throws(() => EncPlus.a85dec("!!z!!"), /Ascii85/);
});

test("unknown charsets are noted (.eml) / flagged (HAR body)", () => {
  const m = EmlMime.parse("From: a@b.invalid\nSubject: x\nContent-Type: text/plain; charset=x-made-up\nContent-Transfer-Encoding: base64\n\naGVsbG8=\n");
  assert.ok(m.notes.includes("badCharset"));
  assert.deepEqual([...m.charsets], ["x-made-up"]);
  const har = { log: { version: "1.2", entries: [{ startedDateTime: "2026-11-27T00:00:00Z", time: 1, request: { method: "GET", url: "https://x.invalid/a", headers: [] },
    response: { status: 200, headers: [], content: { mimeType: "text/plain; charset=x-made-up", encoding: "base64", text: btoa("hi"), size: 2 } }, timings: {} }] } };
  const o = Har.parse(JSON.stringify(har));
  assert.match(JSON.stringify(Har.detail(o, 0)), /"charset":"x-made-up"/);
});

test("OpenAPI diff: a response field that is no longer required is breaking", () => {
  const spec = req => "openapi: 3.0.0\ninfo: { title: t, version: '1' }\npaths:\n  /a:\n    get:\n      responses:\n        '200':\n          description: ok\n          content:\n            application/json:\n              schema:\n                type: object\n" + (req ? "                required: [id]\n" : "") + "                properties:\n                  id: { type: string }\n";
  const doc = t => OpenApiDoc.build(ctx.jsyaml.load(t));
  const r = ApiDiff.diff(doc(spec(true)), doc(spec(false)));
  assert.ok(r.changes.some(c => c.code === "resFieldOptional" && c.level === "breaking"), JSON.stringify(r.changes));
});
