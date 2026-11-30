// Run: node --test src/one-editor/tests/phase15-review-fixes-pure-modules.test.js — phase 15f self-review fixes: ▶ sniff regexes stay linear, number words skip IPs / dates, leading-zero codes,
// Base58 limit, CSV cut with a stray quote, OpenAPI path-param rename, HAR URL headers masked, .eml broken base64 / header-less part.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ atob, btoa, TextDecoder, TextEncoder, URL, URLSearchParams, crypto: globalThis.crypto, T: (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m) });
ctx.globalThis = ctx;
vm.runInContext(["../data-workbench/js/core/text-utils.js", "../data-workbench/js/parsers/json-tolerant-parser.js", "js/devtools/curl-parse-and-codegen-pure.js", "js/devtools/curl-request-codegen-pure.js",
  "js/extras/openapi-doc-model-pure.js", "js/extras/har-model-pure.js", "js/extras/openapi-breaking-diff-pure.js", "js/extras/eml-mime-parse-pure.js", "js/extras/number-to-words-vi-en-pure.js",
  "js/extras/wrap-join-lines-pure.js", "js/devtools/base-n-hmac-uuid7-cidr-chmod-pure.js", "js/extras/table-compare-by-key-pure.js", "js/extras/file-split-join-pure.js"].map(read).join("\n;\n")
  + "\n;Object.assign(globalThis, { OpenApiDoc, ApiDiff, EmlMime, NumWords, WrapLines, EncPlus, TableCmp, FileSplit, Har: harModelFactory(CurlConv.SECRET) });", ctx);
const { OpenApiDoc, ApiDiff, EmlMime, NumWords, WrapLines, EncPlus, TableCmp, FileSplit, Har } = ctx;

test("▶ default-op sniff regexes stay linear on CRLF headers and blank lines", () => {
  const src = read("js/workbench/run-op-picker.js");
  const list = [...src.matchAll(/\[(\/\^.*?\/[a-z]*), "([\w-]+)"\]/g)].map(([, lit, op]) => [op, vm.runInNewContext(lit)]);
  assert.ok(list.length >= 6);
  const inputs = [Array.from({ length: 200 }, (_, i) => "k" + i + ": v").join("\r\n") + "\r\nend", "\n".repeat(300) + "x", "\r\n".repeat(300) + "x", "  \n".repeat(300) + "x"];
  for (const [op, re] of list) for (const t of inputs) { const s = performance.now(); re.test(t); assert.ok(performance.now() - s < 50, op + " took " + (performance.now() - s) + " ms"); }
  const eml = list.find(([op]) => op === "eml")[1];
  assert.ok(eml.test("Return-Path: <a@b.c>\r\nReceived: x\r\nSubject: hi\r\n\r\nbody") && eml.test("Subject: x\nFrom: A <a@b.c>\n"));
});

test("number words: IPs, dates, versions, times stay as they are", () => {
  const r = NumWords.replaceAll("Server 10.0.0.1 port 8080, ngày 27.11.2026 lúc 10:30, 27/11/2026, v1.2.3", { lang: "vi", cap: false });
  assert.equal(r.text, "Server 10.0.0.1 port tám nghìn không trăm tám mươi, ngày 27.11.2026 lúc 10:30, 27/11/2026, v1.2.3");
  assert.equal(NumWords.replaceAll("Tổng 1.250.000 đồng", { lang: "vi", cap: false }).text, "Tổng một triệu hai trăm năm mươi nghìn đồng");
  assert.equal(NumWords.parse("27.11.2026"), null);
});

test("leading-zero codes are text: SQL IN quotes them, table compare keeps 00501 ≠ 501", () => {
  assert.equal(WrapLines.run("0042\n0100\n7", { ...WrapLines.DEF, ...WrapLines.PRESETS["sql-in"], quote: "singleAuto" }).text, "id IN ('0042', '0100', '7')");
  assert.equal(WrapLines.run("42\n100\n7", { ...WrapLines.DEF, ...WrapLines.PRESETS["sql-in"], quote: "singleAuto" }).text, "id IN (42, 100, 7)");
  const o = { trim: true, ci: false, tol: 0 };
  assert.equal(TableCmp.same("00501", "501", o), false);
  assert.equal(TableCmp.same("42.10", "42.1", o), true);
});

test("Base58 refuses large input instead of freezing the page", () => {
  assert.throws(() => EncPlus.b58enc(new Uint8Array(9000).fill(7)), /Base58/);
  assert.throws(() => EncPlus.b58dec("2".repeat(13000)), /Base58/);
  const u = Uint8Array.from([0, 0, 1, 2, 3, 255]);
  assert.deepEqual([...EncPlus.b58dec(EncPlus.b58enc(u))], [...u]);
});

test("CSV cut: a stray quote inside a cell is data, quoted cells with newlines still hold, unbalanced quotes are reported", () => {
  const cut = (text, n) => { const c = FileSplit.csvCutter(n), cuts = c.feed(new TextEncoder().encode(text)); return { cuts: cuts.length, open: c.open }; };
  assert.deepEqual(cut("id,item\n1,5\" pipe\n2,bolt\n3,nut\n4,cap\n", 1), { cuts: 4, open: false });
  assert.deepEqual(cut("id,note\n1,\"line a\nline b\"\n2,\"say \"\"hi\"\"\"\n3,x\n", 1), { cuts: 3, open: false });
  assert.deepEqual(cut("id,note\n1,\"never closed\n2,x\n", 1), { cuts: 0, open: true });
});

test("OpenAPI diff: renamed path param is not breaking; deep schemas are counted as not compared", () => {
  const spec = name => ({ openapi: "3.0.3", info: { title: "T", version: "1" }, paths: { ["/users/{" + name + "}"]: { get: { parameters: [{ name, in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "ok" } } } } } });
  const r = ApiDiff.diff(OpenApiDoc.build(spec("id")), OpenApiDoc.build(spec("userId")));
  assert.equal(r.breaking, 0, JSON.stringify(r.changes));
  let deep = { type: "string" };
  for (let i = 0; i < 16; i++) deep = { type: "object", properties: { n: deep } };
  const body = s => ({ openapi: "3.0.3", info: { title: "T", version: "1" }, paths: { "/x": { get: { responses: { 200: { description: "ok", content: { "application/json": { schema: s } } } } } } } });
  const d = ApiDiff.diff(OpenApiDoc.build(body(deep)), OpenApiDoc.build(body(deep)));
  assert.ok(d.cut > 0, JSON.stringify(d));
});

test("HAR: Location / Referer URLs lose their secret query in the masked copy and the masked cURL", () => {
  const har = JSON.stringify({ log: { version: "1.2", entries: [{ startedDateTime: "2026-11-20T09:15:00.000Z", time: 5,
    request: { method: "GET", url: "https://a.example/x", headers: [{ name: "Referer", value: "https://a.example/cb?api_key=SECRET-REF&p=1" }], queryString: [], cookies: [] },
    response: { status: 302, headers: [{ name: "Location", value: "https://a.example/next?access_token=SECRET-LOC" }], cookies: [], content: { size: 0, mimeType: "text/plain" } }, timings: {} }] } });
  const o = Har.parse(har), m = Har.masked(o);
  assert.ok(!m.includes("SECRET-REF") && !m.includes("SECRET-LOC") && m.includes("p=1"), m);
  const req = Har.request(Har.detail(o, 0), true);
  assert.ok(!JSON.stringify(req.headers).includes("SECRET-REF"));
});

test(".eml: damaged base64 keeps the readable bytes + a note; a part with no header lines keeps its body", () => {
  const eml = ["From: A <a@b.c>", "Subject: t", "MIME-Version: 1.0", "Content-Type: multipart/mixed; boundary=b", "", "--b", "", "Hello plain", "--b",
    "Content-Type: application/octet-stream; name=x.bin", "Content-Transfer-Encoding: base64", "", "SGVsbG8gd29ybGQhX", "--b--", ""].join("\r\n");
  const m = EmlMime.parse(eml);
  assert.equal(m.text.trim(), "Hello plain");
  const att = m.attachments.find(a => a.name === "x.bin");
  assert.ok(att && att.size >= 9, JSON.stringify(att));
  assert.ok(m.notes.includes("badBase64"));
});
