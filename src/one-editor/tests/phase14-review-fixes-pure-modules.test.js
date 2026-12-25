// Run: node --test src/one-editor/tests/phase14-review-fixes-pure-modules.test.js — phase 14h self-review: cURL parsing / ReDoS, X.509 private key without END, fake data budgets, patch last line, split parts gap, profile clashes speed, imported keys.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ atob, btoa, unescape, encodeURIComponent, TextDecoder, Intl });
vm.runInContext(["js/devtools/curl-parse-and-codegen-pure.js", "js/devtools/x509-der-decode-pure.js", "js/extras/fake-data-from-json-schema-pure.js", "js/extras/unified-patch-pure.js",
  "js/extras/file-split-join-pure.js", "js/core/my-ops-pure.js", "js/core/my-library-import-export-pure.js", "js/core/note-link-refs-pure.js", "js/core/profile-backup-pure.js", "js/core/keybinding-overrides-pure.js", "js/extras/openapi-doc-model-pure.js", "js/devtools/protobuf-wire-decode-pure.js"]
  .map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;Object.assign(globalThis, { CurlConv, X509, FakeData, UnifiedPatch, FileSplit, ProfileFile, KeyBindings, OpenApiDoc, Protobuf: ProtoWire });", ctx);
const { CurlConv: C, X509, FakeData: F, UnifiedPatch: U, FileSplit, ProfileFile, KeyBindings: K, OpenApiDoc, Protobuf } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));

test("cURL: option values never become the URL, bundled short options, -G encodes once, lost options noted", () => {
  assert.equal(C.parse("curl --max-redirs 5 https://api.example.com/x").url, "https://api.example.com/x");
  assert.equal(C.parse("curl -G --data-urlencode \"q=a b\" https://e.com/s").url, "https://e.com/s?q=a+b");
  const r = C.parse("curl -sX POST https://a.com/x -sH \"Authorization: Bearer t\" -H \"X-E;\" -H \"Accept:\"");
  assert.deepEqual(plain([r.method, r.url, r.headers]), ["POST", "https://a.com/x", [["Authorization", "Bearer t"], ["X-E", ""]]]);
  const n = C.parse("curl --aws-sigv4 aws:amz:us-east-1:s3 https://e.com -H @h.txt --frobnicate").notes.map(x => x.code);
  assert.deepEqual(plain(n), ["lostOpt", "headerFile", "unknownOpt"]);
  assert.deepEqual(plain(C.parse("curl -sSL --compressed https://e.com").notes), [], "known flags: no note");
});

test("cURL .http sniffer: blank / comment lines cannot backtrack exponentially", () => {
  const t0 = Date.now();
  assert.equal(C.isHttp(" \n".repeat(60) + "x"), false);
  assert.ok(Date.now() - t0 < 200, "linear");
  assert.equal(C.isHttp("# c\n\n@host = x\n\nGET https://x/y"), true);
});

test("X.509: a private key without its END line is still private (never decoded / shared)", () => {
  assert.equal(X509.blocks("-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n")[0].private, true);
  assert.equal(X509.blocks("-----BEGIN EC PRIVATE KEY-----\nMHcCAQEE\n-----END PRIVATE KEY-----")[0].private, true);
});

test("fake data: self-referencing allOf, minItems, total size are bounded and noted", () => {
  let t0 = Date.now(), r = F.fromSchema({ definitions: { a: { allOf: Array(8).fill({ $ref: "#/definitions/a" }) } }, $ref: "#/definitions/a" }, 5, "x");
  assert.ok(Date.now() - t0 < 3000 && r.notes.some(x => x.kind === "budget"));
  r = F.fromSchema({ type: "object", properties: { l: { type: "array", minItems: 1e9, items: { type: "integer" } } }, required: ["l"] }, 2, "x");
  assert.equal(r.rows[0].l.length, 50);
  assert.ok(r.notes.some(x => x.kind === "clamp"));
  t0 = Date.now();
  r = F.fromSchema({ type: "object", properties: { a: { type: "string", minLength: 10000 } }, required: ["a"] }, 10000, "x");
  assert.ok(Date.now() - t0 < 3000 && r.notes.some(x => x.kind === "budget"));
});

test("patch: last line without a line break round-trips (incl. as trailing context)", () => {
  for (const [a, b] of [["a\nb\nc", "a\nb"], ["a\nb", "a\nb\nc"], ["x\ny", "z\ny"], ["a\nb", "a\nb\n"], ["a\nb\n", "a\nb"]]) {
    const p = U.create(a, b, "f");
    assert.equal(U.apply(a, U.parse(p).files[0]).text, b, JSON.stringify([a, b, p]));
  }
  assert.match(U.create("a\nb\nc", "a\nb", "f"), /-b\n-c\n\\ No newline at end of file\n\+b\n\\ No newline at end of file\n$/);
});

test("split parts: a missing number is reported, not silently cut", () => {
  const s = FileSplit.partSet("log.txt.001", ["log.txt.001", "log.txt.002", "log.txt.004", "log.txt.005", "other.001"]);
  assert.deepEqual(plain([s.parts, s.after]), [["log.txt.001", "log.txt.002"], ["log.txt.004", "log.txt.005"]]);
});

test("profile: clashes with many notes is linear; long chord keys survive the backup", () => {
  const notes = Array.from({ length: 2000 }, (x, i) => ({ id: "n" + i, kind: "note", name: "n" + i + ".md", text: "x".repeat(5000) }));
  const p = { meta: { snippets: [], macros: {}, replaceSets: [], recipes: [] }, notes };
  const t0 = Date.now();
  ProfileFile.clashes(p, p);
  assert.ok(Date.now() - t0 < 2000);
  const key = "Ctrl+Alt+Shift+PageDown Ctrl+Alt+ArrowDown";
  assert.deepEqual(plain(ProfileFile.build({ meta: { keybindings: { x: [key] } } }).profile.meta.keybindings), { x: [key] });
});

test("keys from a file: a bare typing key is dropped (it would fire on every keystroke)", () => {
  assert.deepEqual(plain(K.clean({ save: ["s"], find: ["Shift+a", "F3", "Ctrl+k f"] })), { find: ["F3", "Ctrl+k f"] });
  assert.equal(K.bind({ save: [] }, {}, "save", "q").error, "bad");
});

test("OpenAPI: unquoted YAML versions (numbers) are recognised; protobuf refuses a huge tab before decoding", () => {
  assert.equal(OpenApiDoc.version({ openapi: 3.1 }), "openapi3");
  assert.equal(OpenApiDoc.version({ swagger: 2 }), "swagger2");
  assert.throws(() => Protobuf.decode("ab".repeat(Protobuf.MAX_BYTES * 3)), e => e.code === "tooBig");
});
