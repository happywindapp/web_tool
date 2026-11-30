// Run: node --test src/one-editor/tests/har-schema-openapi-diff-eml-pure-modules.test.js — phase 15d: HAR rows / detail / cURL / masking, JSON Schema (real @cfworker/json-schema) → line:col, OpenAPI breaking diff, .eml MIME.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const libs = path.join(root, "../../tools/" + "vendor");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ atob, btoa, TextDecoder, TextEncoder, URL, URLSearchParams, T: (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m) });
ctx.globalThis = ctx;
vm.runInContext(["../data-workbench/js/core/text-utils.js", "../data-workbench/js/parsers/json-tolerant-parser.js", "js/devtools/curl-parse-and-codegen-pure.js", "js/devtools/curl-request-codegen-pure.js", "js/extras/openapi-doc-model-pure.js",
  "js/extras/har-model-pure.js", "js/extras/json-schema-validate-pure.js", "js/extras/openapi-breaking-diff-pure.js", "js/extras/eml-mime-parse-pure.js"].map(read).join("\n;\n")
  + "\n;Object.assign(globalThis, { JsonTool, CurlConv, CurlGen, OpenApiDoc, SchemaCheck, ApiDiff, EmlMime, Har: harModelFactory(CurlConv.SECRET), HarH: harWorkerHandlers });", ctx);
vm.runInContext(fs.readFileSync(path.join(libs, "cfworker-json-schema-4.1.6/cfworker-json-schema.js"), "utf8"), ctx);
const { JsonTool, CurlGen, OpenApiDoc, SchemaCheck: S, ApiDiff: D, EmlMime: E, Har: H } = ctx;
const lib = ctx.OEWorkerLibs.cfworkerJsonSchema();
const plain = v => JSON.parse(JSON.stringify(v));

const HAR = JSON.stringify({ log: { version: "1.2", creator: { name: "Demo", version: "1" }, entries: [
  { startedDateTime: "2026-11-20T09:15:00.000Z", time: 120, _resourceType: "xhr",
    request: { method: "POST", url: "https://api.demo.example/v1/orders?api_key=SECRET-Q&page=2", httpVersion: "HTTP/2", headers: [{ name: ":authority", value: "api.demo.example" }, { name: "Authorization", value: "Bearer SECRET-TOKEN" }, { name: "Content-Type", value: "application/json" }, { name: "Cookie", value: "sid=SECRET-SID" }],
      queryString: [{ name: "api_key", value: "SECRET-Q" }, { name: "page", value: "2" }], cookies: [{ name: "sid", value: "SECRET-SID" }], postData: { mimeType: "application/json", text: "{\"symbol\":\"ACME\",\"password\":\"SECRET-PW\"}" } },
    response: { status: 201, statusText: "Created", headers: [{ name: "Set-Cookie", value: "sid=SECRET-SET" }], cookies: [{ name: "sid", value: "SECRET-SET" }], content: { size: 26, mimeType: "application/json; charset=utf-8", text: "eyJpZCI6Ik9SRC0xIiwidG9rZW4iOiJTRUNSRVQtUkVTIn0=", encoding: "base64" } }, timings: { wait: 80, receive: 5 } },
  { startedDateTime: "2026-11-20T09:15:00.300Z", time: 40, request: { method: "GET", url: "https://cdn.demo.example/logo.png", headers: [] }, response: { status: 404, content: { size: 0, mimeType: "image/png" } } },
  { startedDateTime: "2026-11-20T09:15:00.500Z", time: 10, request: { method: "GET", url: "https://cdn.demo.example/app.js", headers: [] }, response: { status: 200, content: { size: 1200, mimeType: "application/javascript" } } },
] } });

test("HAR: rows (type, status, waterfall offset), filter, detail with base64 JSON body, cURL masked / real", () => {
  const h = ctx.HarH(H), r = h.load({ text: HAR });
  assert.equal(r.rows.length, 3);
  assert.deepEqual(plain(r.rows.map(x => [x.method, x.status, x.type, x.start])), [["POST", 201, "xhr", 0], ["GET", 404, "img", 300], ["GET", 200, "js", 500]]);
  assert.equal(r.total, 510);
  assert.deepEqual(plain(H.filter(r.rows, { status: "4" }).map(x => x.i)), [1]);
  assert.deepEqual(plain(H.filter(r.rows, { type: "js" }).map(x => x.i)), [2]);
  assert.deepEqual(plain(H.filter(r.rows, { q: "orders" }).map(x => x.i)), [0]);
  const d = h.detail({ i: 0 });
  assert.equal(d.body.json, true);
  assert.match(d.body.text, /"id": "ORD-1"/);
  const masked = CurlGen.gen(H.request(d, true), "curl"), real = CurlGen.gen(H.request(d, false), "curl");
  for (const s of ["SECRET-TOKEN", "SECRET-SID", "SECRET-Q", "SECRET-PW"]) { assert.ok(!masked.includes(s), s + " leaked into masked cURL"); assert.ok(real.includes(s), s + " missing from real cURL"); }
  assert.ok(!/:authority/.test(real));
  assert.match(real, /-X POST|--data-raw/);
  assert.ok(!H.table(r.rows).includes("SECRET-Q"));
});

test("HAR: masked copy keeps structure, hides every secret (headers, cookies, query, post + response JSON fields)", () => {
  const h = ctx.HarH(H);
  h.load({ text: HAR });
  const m = h.masked();
  for (const s of ["SECRET-TOKEN", "SECRET-SID", "SECRET-Q", "SECRET-PW", "SECRET-SET"]) assert.ok(!m.includes(s), s + " leaked");
  const o = JSON.parse(m);
  assert.equal(o.log.entries.length, 3);
  assert.ok(!atob(o.log.entries[0].response.content.text).includes("SECRET-RES"), "base64 JSON body leaked");
  assert.equal(o.log.entries[0].request.headers[2].value, "application/json");
  assert.throws(() => H.parse("{\"a\":1}"), e => e.code === "notHar");
});

test("SchemaCheck: draft from $schema, real causes only, pointer → line:col in the source", () => {
  assert.equal(S.draftOf({ $schema: "http://json-schema.org/draft-04/schema#" }), "4");
  assert.equal(S.draftOf({ $schema: "http://json-schema.org/draft-07/schema#" }), "7");
  assert.equal(S.draftOf({}), "2020-12");
  const schema = { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", required: ["id", "items"], additionalProperties: false,
    properties: { id: { type: "string", pattern: "^ORD-" }, items: { type: "array", items: { $ref: "#/$defs/item" } }, "a/b": { type: "integer" } },
    $defs: { item: { type: "object", required: ["qty"], properties: { qty: { type: "integer", minimum: 1 }, side: { enum: ["BUY", "SELL"] } } } } };
  const text = "{\n  \"id\": \"X-1\",\n  \"items\": [\n    { \"qty\": 0, \"side\": \"HOLD\" },\n    { \"side\": \"BUY\" }\n  ],\n  \"a/b\": \"x\",\n  \"extra\": 1\n}\n";
  const r = S.validate(lib, schema, JSON.parse(text));
  const got = plain(S.place(r.errors, text, JsonTool.parse(text).ast).map(e => [e.ptr, e.keyword, e.line, e.col]));
  assert.deepEqual(got.sort(), [["/a~1b", "type", 7, 10], ["/extra", "notAllowed", 8, 12], ["/id", "pattern", 2, 9], ["/items/0/qty", "minimum", 4, 14], ["/items/0/side", "enum", 4, 25], ["/items/1", "required", 5, 5]].sort());
  assert.equal(S.validate(lib, schema, { id: "ORD-1", items: [] }).valid, true);
  // $ref to another tab's schema by $id
  const other = { $id: "https://schemas.demo.example/money.json", type: "number", minimum: 0 };
  const r2 = S.validate(lib, { type: "object", properties: { amount: { $ref: "https://schemas.demo.example/money.json" } } }, { amount: -5 }, "", [other]);
  assert.deepEqual(plain(r2.errors.map(e => [e.ptr, e.keyword])), [["/amount", "minimum"]]);
});

const SPEC_OLD = { openapi: "3.0.3", info: { title: "Orders", version: "1" }, paths: {
  "/orders": { get: { parameters: [{ name: "limit", in: "query", schema: { type: "integer" } }], responses: { 200: { description: "ok", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Order" } } } } } } },
    post: { requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/NewOrder" } } } }, responses: { 201: { description: "created" }, 400: { description: "bad" } } } },
  "/orders/{id}": { delete: { parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 204: { description: "gone" } } } } },
  components: { schemas: { Order: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["open", "filled"] }, note: { type: "string" } } },
    NewOrder: { type: "object", required: ["symbol"], properties: { symbol: { type: "string" }, side: { type: "string", enum: ["BUY", "SELL", "SHORT"] }, qty: { type: "integer" } } } } } };
const SPEC_NEW = { openapi: "3.0.3", info: { title: "Orders", version: "2" }, paths: {
  "/orders": { get: { parameters: [{ name: "limit", in: "query", schema: { type: "string" } }, { name: "account", in: "query", required: true, schema: { type: "string" } }], responses: { 200: { description: "ok", content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/Order" } } } } } } },
    post: { requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/NewOrder" } } } }, responses: { 201: { description: "created" } } } },
  "/orders/{orderId}/fills": { get: { responses: { 200: { description: "ok" } } } } },
  components: { schemas: { Order: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["open", "filled", "cancelled"] }, venue: { type: "string" } } },
    NewOrder: { type: "object", required: ["symbol", "account"], properties: { symbol: { type: "string" }, side: { type: "string", enum: ["BUY", "SELL"] }, qty: { type: "number" }, account: { type: "string" } } } } } };

test("ApiDiff: breaking (removed op / response, new required param + field, type change, enum value removed, response field removed) vs non-breaking", () => {
  const r = D.diff(OpenApiDoc.build(SPEC_OLD), OpenApiDoc.build(SPEC_NEW));
  const pick = lev => r.changes.filter(c => c.level === lev).map(c => c.code + " " + c.at + (c.path ? " " + c.path : "") + (c.name ? " " + c.name : "") + (c.status ? " " + c.status : "")).sort();
  assert.deepEqual(plain(pick("breaking")), ["bodyRequired POST /orders", "enumRemoved POST /orders side", "opRemoved DELETE /orders/{id}", "paramAddedRequired GET /orders account", "reqFieldAddedRequired POST /orders account",
    "resFieldRemoved GET /orders → 200 [].note", "respRemoved POST /orders 400", "type GET /orders limit (query)", "type POST /orders qty"].sort());
  assert.deepEqual(plain(pick("safe")), ["enumAdded GET /orders → 200 [].status", "opAdded GET /orders/{orderId}/fills", "resFieldAdded GET /orders → 200 [].venue"].sort());
  const md = D.markdown(r, c => c.code, { title: "API diff", breaking: "Breaking", safe: "Non-breaking", none: "-" });
  assert.match(md, /\*\*Breaking: 9 · Non-breaking: 3\*\*/);
  assert.equal(D.diff(OpenApiDoc.build(SPEC_OLD), OpenApiDoc.build(SPEC_OLD)).changes.length, 0);
});

const EML = [
  "From: =?UTF-8?B?TmfGsOG7nWkgZ+G7rWk=?= <sender@demo.example>",
  "To: ops@demo.example",
  "Subject: =?windows-1258?Q?B=E1o_c=E1o?= =?UTF-8?Q?_th=C3=A1ng_11?=",
  "Date: Fri, 20 Nov 2026 09:15:00 +0700",
  "MIME-Version: 1.0",
  "Content-Type: multipart/mixed; boundary=\"MIX\"",
  "",
  "preamble",
  "--MIX",
  "Content-Type: multipart/related; boundary=REL",
  "",
  "--REL",
  "Content-Type: multipart/alternative; boundary=ALT",
  "",
  "--ALT",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "Xin ch=C3=A0o, b=C3=A1o c=C3=A1o =",
  "=C4=91=C3=ADnh k=C3=A8m.",
  "--ALT",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Hello <img src=\"cid:logo@demo\"> <img src=\"https://tracker.example/p.gif\"></p>",
  "--ALT--",
  "--REL",
  "Content-Type: image/png",
  "Content-ID: <logo@demo>",
  "Content-Transfer-Encoding: base64",
  "",
  "iVBORw0KGgo=",
  "--REL--",
  "--MIX",
  "Content-Type: text/csv; name=\"orders.csv\"",
  "Content-Disposition: attachment; filename*=utf-8''b%C3%A1o%20c%C3%A1o.csv",
  "Content-Transfer-Encoding: base64",
  "",
  "aWQsYW10CjEsMTAK",
  "--MIX--",
  ""].join("\r\n");

test("EmlMime: RFC 2047 (UTF-8 + windows-1258), nested multipart, quoted-printable, cid image, RFC 2231 file name", () => {
  const m = E.parse(EML);
  assert.equal(m.from, "Người gửi <sender@demo.example>");
  assert.equal(m.subject, "Báo cáo tháng 11");
  assert.equal(m.text, "Xin chào, báo cáo đính kèm.");
  assert.match(m.html, /cid:logo@demo/);
  assert.deepEqual(plain(m.attachments.map(a => [a.name, a.mime, a.size, a.cid, a.inline])), [["logo.png", "image/png", 8, "logo@demo", true], ["báo cáo.csv", "text/csv", 12, "", false]]);
  assert.equal(m.attachments[1].text, "id,amt\n1,10\n");
  assert.ok(E.looks(EML));
  assert.ok(!E.looks("name: x\nvalue: y\n"));
  assert.throws(() => E.parse("just text\n"), e => e.code === "notEml");
  assert.equal(E.params("attachment; filename*0*=utf-8''a%C3%A1; filename*1=\"-b.txt\"").params.filename, "aá-b.txt");
});
