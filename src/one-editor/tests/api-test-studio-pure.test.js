// Run: node --test src/one-editor/tests/api-test-studio-pure.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = vm.createContext({ T: (s, a) => s.replace(/\{(\w+)\}/g, (m, k) => a?.[k] ?? m), URL, URLSearchParams, TextDecoder, TextEncoder, atob, btoa, structuredClone, console });
vm.runInContext(["../data-workbench/js/core/text-utils.js", "../data-workbench/js/parsers/json-tolerant-parser.js", "../data-workbench/js/converters/value-model.js", "../data-workbench/js/diff/json-structural-diff.js", "js/data/jsonpath-filter-expression.js", "js/data/jsonpath-subset-query.js", "js/devtools/curl-parse-and-codegen-pure.js", "js/devtools/curl-request-codegen-pure.js", "js/extras/har-model-pure.js", "js/extras/openapi-doc-model-pure.js"].filter(f => fs.existsSync(path.join(__dirname, "..", f)) || assert.fail(f)).map(read).join("\n;\n")
  + "\n;const HarModel = harModelFactory(CurlConv.SECRET);\n" + ["js/extras/secret-text-scan-pure.js", "js/extras/api-test-evaluate-pure.js", "js/extras/api-test-model-pure.js", "js/extras/api-test-import-pure.js", "js/extras/api-test-send-pure.js"].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { ApiModel, ApiEval, ApiImport, CurlGen, ApiSendPlan });", ctx);
const { ApiModel: M, ApiEval: E, ApiImport: I, CurlGen } = ctx, plain = v => JSON.parse(JSON.stringify(v));
const code = f => { try { f(); } catch (e) { return e.code; } return "no error"; };
const MARK = "MARKERsecret0123456789", JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJtYXJrZXIifQ.MARKERsig0123";
const one = (o, known) => M.strip(M.clean({ requests: [o] }).coll, known);

test("cURL: repeated query / headers kept in order, credentials become variables", () => {
  const r = I.read(`curl -X POST 'https://user:${MARK}u@api.example.test/v1/orders?tag=a&tag=b&api_key=${MARK}q' -H 'Accept: a' -H 'Accept: b' -H 'Authorization: Bearer ${MARK}h' -H 'Cookie: sid=${MARK}c' -H 'Content-Type: application/json' -d '{"id":12345678901234567890,"password":"${MARK}b","secrets":["${MARK}p1"],"access_token":123456789}'\n\ncurl https://api.example.test/v1/ping\n`);
  const q = r.coll.requests[0], out = M.text(r.coll);
  assert.equal(r.coll.requests.length, 2);
  assert.deepEqual(plain(q.query), [["tag", "a"], ["tag", "b"], ["api_key", "{{apiKey}}"]]);
  assert.deepEqual(plain(q.headers.slice(0, 4)), [["Accept", "a"], ["Accept", "b"], ["Authorization", "Bearer {{token}}"], ["Cookie", "{{cookie}}"]]);
  assert.match(q.body.text, /"id":12345678901234567890,"password":"\{\{password2?\}\}"/);
  assert.ok(!/MARKER|123456789[,}]/.test(out.replace("12345678901234567890", "")), out);
  assert.ok(Object.values(plain(r.env.Default)).includes(MARK + "h"), "typed value stays for this session");
  assert.equal(r.coll.requests[1].url, "{{baseUrl}}/v1/ping");
  assert.equal(r.coll.environments[0].vars.baseUrl, "https://api.example.test");
});

test(".http: several requests, @variables, response scripts and body files dropped with a note", () => {
  const r = I.read(`@host = https://api.example.test\n@token = ${MARK}\n\n### List\nGET {{host}}/orders?page=1\nX-Api-Key: ${MARK}k\n\n> {% client.global.set("a", 1) %}\n\n### Upload\nPOST {{host}}/files\n\n< ./secret.bin\n`);
  assert.deepEqual(plain(r.coll.requests.map(x => [x.name, x.url, x.body.kind])), [["List", "{{host}}/orders", ""], ["Upload", "{{host}}/files", ""]]);
  assert.deepEqual(plain(r.notes.map(n => n.code).sort()), ["file", "script"]);
  assert.ok(!M.text(r.coll).includes("MARKER") && r.env.Default.token === MARK);
});

const har = entries => JSON.stringify({ log: { version: "1.2", entries } });
const entry = (method, url, status, body, extra = {}) => ({ startedDateTime: "2026-01-05T02:00:00Z", time: 120.5, request: { method, url, headers: [{ name: "Authorization", value: "Bearer " + JWT }], queryString: [] }, response: { status, statusText: "", headers: [{ name: "Content-Type", value: "application/json" }], content: { mimeType: "application/json", text: body } }, ...extra });
test("HAR: assets left out and counted, responses attached, no token in the collection", () => {
  const text = har([entry("GET", "https://api.example.test/orders/7", 200, '{"id":7}'), { ...entry("GET", "https://api.example.test/app.js", 200, ""), _resourceType: "script" }]), r = I.read(text);
  assert.deepEqual(plain([r.coll.requests.length, r.attach, r.notes]), [1, [["r1", 0]], [{ code: "harSkipped", n: 1, v: "" }]]);
  assert.ok(!/eyJ|MARKER/.test(M.text(r.coll)));
  const o = JSON.parse(text);
  assert.deepEqual(plain(E.fromHar(o, 0)), { status: 200, statusText: "", headers: [["Content-Type", "application/json"]], body: '{"id":7}', time: 120.5 });
  delete o.log.entries[0].time; delete o.log.entries[0].response.content.text; o.log.entries[0].response.status = 0;
  const x = E.fromHar(o, 0);
  assert.deepEqual([x.time, x.body, x.status], [null, null, null]);
});

test("OpenAPI: servers become environments, security and path parameters become variables", () => {
  const r = I.read(JSON.stringify({ openapi: "3.0.3", info: { title: "Orders", version: "1" }, servers: [{ url: "https://uat.example.test/v1" }, { url: "https://prod.example.test/v1" }], security: [{ key: [] }], components: { securitySchemes: { key: { type: "apiKey", in: "header", name: "X-Api-Key" } }, schemas: { O: { type: "object", properties: { qty: { type: "integer" }, side: { enum: ["B", "S"] }, next: { $ref: "#/components/schemas/O" } } } } },
    paths: { "/orders/{id}": { put: { tags: ["Orders"], summary: "Change", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "dry", in: "query", schema: { type: "boolean" } }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/O" } } } }, responses: { 204: { description: "ok" } } } } } }));
  const q = r.coll.requests[0];
  assert.deepEqual(plain(r.coll.environments.map(e => [e.name, e.vars.baseUrl, e.vars.id])), [["uat.example.test", "https://uat.example.test/v1", ""], ["prod.example.test", "https://prod.example.test/v1", ""]]);
  assert.deepEqual(plain([q.url, q.folder, q.query, q.headers[0], q.expect]), ["{{baseUrl}}/orders/{{id}}", "Orders", [["dry", "false", 1]], ["X-Api-Key", "{{apiKey}}"], [{ type: "status", value: "204" }]]);
  assert.deepEqual(JSON.parse(q.body.text), { qty: 0, side: "B", next: null });
});

const PM = { info: { name: "Desk", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" }, auth: { type: "bearer", bearer: [{ key: "token", value: MARK + "pm" }] }, variable: [{ key: "base", value: "https://api.example.test" }, { key: "clientSecret", value: MARK + "v" }], event: [{ listen: "test", script: { exec: ["pm.test()"] } }],
  item: [{ name: "Orders", item: [{ name: "Deep", item: [{ name: "One", event: [{ listen: "prerequest", script: { exec: ["x"] } }], request: { method: "GET", header: [{ key: "X-A", value: "1" }, { key: "X-A", value: "2" }, { key: "X-Off", value: "3", disabled: true }], url: { raw: "{{base}}/orders/:id?x=1", query: [{ key: "x", value: "1" }], variable: [{ key: "id", value: "7" }] } }, response: [{ name: "ok", code: 200 }] }] }] },
    { name: "Login", request: { method: "POST", auth: { type: "digest" }, url: "{{base}}/login", body: { mode: "urlencoded", urlencoded: [{ key: "user", value: "a b" }, { key: "password", value: MARK + "f" }] } } },
    { name: "File", request: { method: "POST", auth: { type: "noauth" }, url: "{{base}}/f", body: { mode: "formdata", formdata: [{ key: "doc", type: "file", src: "/home/me/a.pdf" }, { key: "n", value: "1" }] } } }] };
test("Postman 2.1: folders, inherited auth, disabled rows; scripts, examples and unknown auth are reported", () => {
  const r = I.read(JSON.stringify(PM)), [a, b, c] = r.coll.requests, out = M.text(r.coll);
  assert.deepEqual(plain([a.folder, a.url, a.query, a.headers]), ["Orders / Deep", "{{base}}/orders/{{id}}", [["x", "1"]], [["Authorization", "Bearer {{token}}"], ["X-A", "1"], ["X-A", "2"], ["X-Off", "3", 1]]]);
  assert.equal(b.body.text, "user=a%20b&password={{password}}");
  assert.deepEqual(plain(c.body.form), [["doc", "/home/me/a.pdf", 1], ["n", "1"]]);
  assert.deepEqual(plain(r.notes.map(n => [n.code, n.n]).sort()), [["auth", 1], ["examples", 1], ["file", 1], ["script", 2]]);
  assert.ok(!/MARKER|pm\.test/.test(out), out);
  assert.deepEqual(plain(r.env.Default), { clientSecret: MARK + "v", token: MARK + "pm", password: MARK + "f" });
  assert.equal(code(() => I.read(JSON.stringify({ ...PM, info: { name: "x", schema: "https://schema.getpostman.com/json/collection/v2.0.0/collection.json" } }))), "postmanVersion");
});

test("broken and unknown sources say why", () => {
  assert.deepEqual([code(() => I.read('{"info": {')), code(() => I.read("hello")), code(() => I.read('{"a":1}')), code(() => I.read(JSON.stringify({ ...PM, item: [] }))), code(() => M.parse("{")), code(() => M.parse('{"oneEditorApi":9}'))], ["json", "unknown", "unknown", "empty", "json", "newer"]);
});

test("strip: already variables stay, a second different token gets its own name, a typed one fills the empty variable", () => {
  const h = (...l) => ({ headers: l.map(v => ["Authorization", v]) });
  assert.equal(one(h("Bearer {{token}}")).n, 0);
  assert.deepEqual(plain(one(h("Bearer aaaaaaaa1", "Bearer bbbbbbbb2", "Bearer aaaaaaaa1")).coll.requests[0].headers.map(x => x[1])), ["Bearer {{token}}", "Bearer {{token2}}", "Bearer {{token}}"]);
  const c = M.clean({ secrets: ["token"], requests: [h("Bearer new-value-1")] }).coll;
  assert.deepEqual(plain(M.strip(c).found), { token: "new-value-1" });
  assert.deepEqual(plain(M.strip(c, { token: "other" }).found), { token2: "new-value-1" });
  assert.deepEqual(plain(M.strip(c, { token: "new-value-1" }).coll.requests[0].headers), [["Authorization", "Bearer {{token}}"]]);
  assert.equal(one(h("<hidden>")).coll.requests[0].headers[0][1], "{{token}}");
});

test("strip: the marker is found in names, XML, text, form data, expectations and environments", () => {
  const s = M.strip(M.clean({ name: "n " + MARK, environments: [{ name: "A", vars: { dbPassword: MARK + "e", url: "https://u:" + MARK + "@h/" } }], requests: [{ name: "x " + MARK, headers: [["X-Api-Key", MARK]], body: { kind: "text", text: `<a><Password>${MARK}x</Password></a>\nsecret=${MARK}t` }, expect: [{ type: "json", path: "$.access_token", op: "eq", value: MARK + "z" }, { type: "schema", schema: { const: MARK } }] },
    { body: { kind: "multipart", form: [["token", MARK + "m"], ["token", "a.txt", 1]] } }] }).coll);
  assert.ok(!M.text(s.coll).includes("MARKER"), M.text(s.coll));
  assert.deepEqual(Object.keys(plain(s.env.A)).sort(), ["dbPassword", "url"]);
  assert.equal(M.strip(s.coll).n, 0, "a second pass finds nothing");
});

test("form ⇄ raw text: order, repeats, switched-off rows and variables survive", () => {
  const r = M.clean({ requests: [{ method: "POST", url: "{{baseUrl}}/a b", query: [["q", "x&y=z"], ["q", "{{id}}"], ["flag", ""], ["off", "1", 1]], headers: [["A", "1"], ["A", "2"], ["B", "3", 1]], body: { kind: "json", text: '{\n  "a": 1\n\n}' }, expect: [{ type: "time", max: 5 }] }, { method: "PUT", url: "https://h/f", body: { kind: "multipart", form: [["n", "two\nlines \\n"], ["f", "a.txt", 1]] } }] }).coll.requests;
  for (const x of r) assert.deepEqual(plain(M.fromRaw(M.toRaw(x), x)), plain(x));
  assert.match(M.toRaw(r[0]), /^POST \{\{baseUrl\}\}\/a b\?q=x%26y%3Dz&q=\{\{id\}\}&flag\n# \?off=1\nA: 1\nA: 2\n# B: 3\n\n\{/);
  assert.equal(code(() => M.fromRaw("https://h", r[0])), "raw");
  assert.equal(code(() => M.fromRaw("GET https://h\nno colon here", r[0])), "rawHeader");
});

test("file format: round trip, unknown fields named, bad shapes survive", () => {
  const c = I.read(JSON.stringify(PM)).coll, p = M.parse(M.text(c));
  assert.deepEqual(plain(p.coll), plain(c));
  const odd = M.parse('{"oneEditorApi":1,"x":1,"requests":[{"id":"a","url":5,"headers":"no","expect":[{"type":"script","code":"alert(1)"}],"tests":"y"},null,{"id":"a"}],"environments":[{"name":"E","vars":{"__proto__":"1","ok":2}},{"name":"E"}]}');
  assert.deepEqual(plain([odd.lost, odd.coll.requests.map(r => [r.id, r.method, r.headers, r.expect]), odd.coll.environments]), [["x", "tests"], [["a", "GET", [], []], ["r1", "GET", [], []], ["r2", "GET", [], []]], [{ name: "E", vars: { ok: "2" } }, { name: "E 2", vars: {} }]]);
});

const resp = (body, o = {}) => ({ status: 200, statusText: "", headers: [], body, time: 50, ...o });
const st = (x, r, v = () => []) => { const e = E.evaluate(x, r, v); return e.state + ":" + e.code; };
test("expectations: pass, fail, and skip whenever something is missing", () => {
  const r = resp('{"id":12345678901234567890,"n":1.50,"s":"ab","l":[1,2],"z":null}'), j = (path, op, value = "") => ({ type: "json", path, op, value });
  assert.deepEqual(["200", "2xx", "404, 200", "404", "abc", ""].map(value => st({ type: "status", value }, r)), ["pass:status", "pass:status", "pass:status", "fail:status", "skip:badStatus", "skip:badStatus"]);
  assert.deepEqual([st({ type: "status", value: "200" }, resp("x", { status: null })), st({ type: "time", max: 100 }, r), st({ type: "time", max: 10 }, r), st({ type: "time", max: 10 }, resp("", { time: null })), st({ type: "time", max: 0 }, r), st({ type: "time", max: 1 }, null)], ["skip:noStatus", "pass:time", "fail:time", "skip:noTime", "skip:badTime", "skip:noResponse"]);
  assert.deepEqual([j("$.id", "eq", "12345678901234567890"), j("$.id", "eq", "12345678901234567891"), j("$.n", "eq", "1.5"), j("$.s", "eq", '"ab"'), j("$.s", "has", "b"), j("$.l[*]", "count", "2"), j("$.l[*]", "gt", "1"), j("$.q", "absent"), j("$.q", "eq", "1"), j("$.z", "eq", "null"), j("$.l", "eq", "[1, 2]"), j("$[", "exists"), j("$.n", "gt", "x")].map(x => st(x, r)),
    ["pass:value", "fail:value", "pass:value", "pass:value", "pass:value", "pass:matches", "fail:value", "pass:matches", "fail:matches", "pass:value", "pass:value", "skip:badPath", "skip:badNumber"]);
  assert.deepEqual([st(j("$.a", "exists"), resp("<html>")), st(j("$.a", "exists"), resp(null)), st({ type: "schema", schema: "{oops" }, r), st({ type: "schema", schema: {} }, r, () => { throw new Error("bad $ref"); }), st({ type: "schema", schema: {} }, r, () => ["a", "b"]), st({ type: "schema", schema: { type: "object" } }, r)], ["fail:notJson", "skip:noBody", "skip:badSchema", "skip:badSchema", "fail:schema", "pass:schema"]);
});

test("responses: raw HTTP keeps repeated headers, the last block wins, a bare body has no status", () => {
  const r = E.parseResponse("HTTP/1.1 302 Found\r\nLocation: /b\r\n\r\nHTTP/2 201\r\nSet-Cookie: a=1\r\nSet-Cookie: b=2\r\n\r\n{\"a\":1}\r\n");
  assert.deepEqual(plain(r), { status: 201, statusText: "", headers: [["Set-Cookie", "a=1"], ["Set-Cookie", "b=2"]], body: '{"a":1}\r\n', time: null });
  assert.deepEqual(plain(E.parseResponse('{"a":1}')), { status: null, statusText: "", headers: null, body: '{"a":1}', time: null });
  const t = Date.now(); E.parseResponse("HTTP/1.1 200 OK\n" + "a: b\r\n".repeat(50000)); assert.ok(Date.now() - t < 500);
});

test("two environments: status, headers, JSON and time; an unknown side is null", () => {
  const a = resp('{"id":1,"list":[1,2],"t":"x"}', { headers: [["Date", "1"], ["X-V", "1"], ["Same", "s"]] }), b = resp('{"list":[1,3],"id":1,"u":true}', { status: 500, time: 80, headers: [["date", "2"], ["x-v", "2"], ["same", "s"], ["Extra", "e"]] }), c = E.compare(a, b);
  assert.deepEqual(plain([c.status, c.time, c.headers.map(h => [h.k, h.noisy]), c.body.diffs.map(d => d.type + d.path)]), [{ a: 200, b: 500, same: false }, { a: 50, b: 80, same: false }, [["date", true], ["x-v", false], ["extra", false]], ["chg$.list[1]", "del$.t", "add$.u"]]);
  assert.deepEqual(plain(E.compare(E.parseResponse("text"), a)), { status: null, time: null, headers: null, body: { kind: "text", same: false } });
});

test("HAR rows are matched by method and path, variables stand for one segment", () => {
  const rows = [["GET", "/v1/orders/7"], ["GET", "/v1/orders"], ["POST", "/v1/orders"], ["GET", "/v1/orders?page=2"]].map(([method, p], i) => ({ i, method, path: p, url: "https://other.example.test" + p })), m = (u, q = []) => plain(E.match("GET", u, q, rows).map(r => r.i));
  assert.deepEqual([m("https://a.example.test/v1/orders/{{id}}"), m("{{baseUrl}}/orders"), m("https://a.example.test/v1/orders", [["page", "2"]]), m("https://a.example.test/orders")], [[0], [1, 3], [3], []]);
});

test("masking: session values, token shapes and secret fields never reach text", () => {
  assert.equal(E.hide("a " + MARK + " b " + JWT, [MARK]), "a <hidden> b <hidden>");
  assert.equal(E.hide("plain", [], "$.data.access_token"), "<hidden>");
  assert.ok(!/MARKER/.test(E.hideBody(JSON.stringify({ token: MARK, a: "x " + MARK + "2" }), [MARK + "2"])));
  assert.equal(E.hideHeader("Set-Cookie", "sid=1"), "<hidden>");
  const r = M.clean({ requests: [{ url: "{{baseUrl}}/a", query: [["k", "{{token}}"], ["k", "1 2"]], headers: [["Authorization", "Bearer {{token}}"]] }] }).coll.requests[0], c = CurlGen.gen(M.curlModel(r, { baseUrl: "https://h" }), "curl");
  assert.match(c, /'https:\/\/h\/a\?k=\{\{token\}\}&k=1%202'/);
  assert.deepEqual(plain(M.fill("{{a}}/{{b}}/{{c}}", { a: "x{{c}}", b: "", c: "1" })), { text: "x1/{{b}}/1", missing: ["b"] });
  assert.deepEqual(plain(M.fill("{{a}}", { a: "{{a}}" }).missing), ["a"]);
});

test("a long hostile body does not hang the filter", () => {
  const t = Date.now();
  one({ body: { kind: "json", text: '{"password":[' + '"a",'.repeat(20000) }, url: "https://h/" + "a:".repeat(20000) });
  one({ body: { kind: "text", text: ("<password " + "x ".repeat(200)).repeat(200) + "a".repeat(100000) + ":" } });
  assert.ok(Date.now() - t < 3000, String(Date.now() - t));
});

test("secret names: words are matched, look-alikes are not", () => {
  const yes = ["pwd", "user_pwd", "passwd", "pass", "pin", "otp", "credential", "X-Auth-Key", "X-Authorization", "X-Session-Id", "Ocp-Apim-Subscription-Key", "apiKey", "clientSecret", "access_token", "authKey", "basicAuth", "sig", "Cookie"], no = ["author", "authorId", "max_tokens", "maxTokens", "total_tokens", "token_type", "passenger", "bypass_count", "pinned", "key", "symbol", "signal", "compass"];
  assert.deepEqual(yes.filter(k => !M.isSecret(k)), []);
  assert.deepEqual(no.filter(k => M.isSecret(k)), []);
});

// Every place a credential may stand in; none may survive in the tab or in masked text.
const LEAKS = { "json key": `{"pwd":"${MARK}"}`, "json object": `{"password":{"value":"${MARK}","n":[1,"${MARK}"]}}`, "json in a string": JSON.stringify({ payload: JSON.stringify({ pwd: MARK }) }), graphql: JSON.stringify({ query: `mutation { login(user:"a", password:"${MARK}") { id } }` }), "url in json": `{"callback":"https://h/cb?token=${MARK}&a=1"}`, "broken json": `{"a":1,"password":"${MARK}`, header: `X-A: 1\nAuthorization: Bearer ${MARK}`, "quoted with a space": `password="my ${MARK}"`, cdata: `<a><Password><![CDATA[${MARK}]]></Password></a>`, xml: `<AccessToken>${MARK}</AccessToken>`, "key as user": `https://${MARK}@h/a`, "key and colon": `https://${MARK}:@h/a`, "@ in the password": `https://user:p@${MARK}@h/a`, "long ?key=": `https://h/a?key=${MARK}`, "form text": `a=1&pwd=${MARK}&b=2` };
test("no credential shape survives in a body, in masked text or in a value", () => {
  for (const [name, t] of Object.entries(LEAKS)) {
    const s = one({ body: { kind: /^[{]/.test(t) ? "json" : "text", text: t } });
    assert.ok(!M.text(s.coll).includes("MARKER"), name + ": " + s.coll.requests[0].body.text);
    assert.ok(s.n > 0 && !/MARKER/.test(E.hideBody(t, [])), name + " shown: " + E.hideBody(t, []));
    assert.ok(!/MARKER/.test(E.evaluate({ type: "json", path: "$.d", op: "ne", value: "1" }, resp(JSON.stringify({ d: name === "json key" ? JSON.parse(t) : t })), null).v), name + " in a result");
  }
  const same = '{"author":"Kim","max_tokens":100,"id":12345678901234567890, "note":"password: ask"}';
  assert.equal(one({ body: { kind: "json", text: same } }).coll.requests[0].body.text, same);
  assert.equal(E.hideBody(same, []), same);
});

test("raw multipart becomes rows; the password in it a variable", () => {
  const raw = `------W\r\nContent-Disposition: form-data; name="password"\r\n\r\n${MARK}\r\n------W\r\nContent-Disposition: form-data; name="f"; filename="a.txt"\r\nContent-Type: text/plain\r\n\r\nx\r\n------W--\r\n`, r = one({ method: "POST", url: "https://h/f", headers: [["Content-Type", "multipart/form-data; boundary=----W"]], body: { kind: "text", text: raw } }).coll.requests[0];
  assert.deepEqual(plain([r.headers, r.body.kind, r.body.form]), [[], "multipart", [["password", "{{password}}"], ["f", "a.txt", 1]]]);
  assert.deepEqual(plain(M.fromRaw(M.toRaw(r), r)), plain(r));
});

test("auth blocks: their variables are secret whatever they are called", () => {
  const api = (type, x) => I.read(JSON.stringify({ openapi: "3.0.3", info: { title: "t", version: "1" }, security: [{ k: [] }], components: { securitySchemes: { k: { type, ...x } } }, paths: { "/a": { get: { responses: { 200: { description: "" } } } } } })).coll;
  assert.deepEqual(plain(api("http", { scheme: "basic" }).secrets), ["basicAuth"]);
  assert.deepEqual(plain(api("apiKey", { in: "header", name: "X-Partner" }).secrets), ["partner"]);
  const pm = auth => I.read(JSON.stringify({ info: PM.info, item: [{ name: "a", request: { method: "POST", auth, url: "https://h/a", body: { mode: "urlencoded", urlencoded: [{ key: "a", value: "1" }] } } }] }));
  const k = pm({ type: "apikey", apikey: [{ key: "key", value: "X-Partner" }, { key: "value", value: MARK }] });
  assert.ok(!M.text(k.coll).includes("MARKER") && k.coll.secrets.includes("partner") && k.env.Default.partner === MARK);
  assert.deepEqual(plain(pm({ type: "basic", basic: [{ key: "username", value: "{{user}}" }, { key: "password", value: "{{pass}}" }] }).coll.secrets), ["basicAuth"]);
  const r = k.coll.requests[0];
  assert.deepEqual(plain(M.fromRaw(M.toRaw(r), r)), plain(r), "a form body stays a form body");
  assert.ok(!/Secret1/.test(JSON.stringify(I.read("curl -x http://u:Secret1@proxy:8080 https://a.example.test").notes)));
  try { M.fromRaw("GET https://h\nAuthorization Bearer " + MARK, r); assert.fail(); } catch (e) { assert.equal(e.v, "Authorization …"); }
});

test("big numbers and long lists are judged exactly or not at all; a collection over the limits is marked", () => {
  const j = (path, op, value) => ({ type: "json", path, op, value }), big = resp(`{"n":9007199254740993,"d":-1.05,"l":[${"1,".repeat(11999)}2]}`);
  assert.deepEqual([j("$.n", "gt", "9007199254740992"), j("$.n", "lt", "9007199254740993"), j("$.d", "lt", "-1.0499"), j("$.l[*]", "count", "12000"), j("$.l[*]", "eq", "1")].map(x => st(x, big)), ["pass:value", "fail:value", "pass:value", "pass:matches", "fail:value"]);
  assert.equal(st(j("$[*]", "count", "5"), resp("[" + "1,".repeat(100001) + "1]")), "skip:tooMany");
  const over = o => M.parse(JSON.stringify({ oneEditorApi: 1, requests: [{ id: "a" }], ...o })).cut;
  assert.deepEqual([over({}), over({ requests: Array(501).fill({}) }), over({ environments: Array(21).fill({}) }), over({ requests: [{ headers: Array(201).fill(["a", "b"]) }] })], [false, true, true, true]);
});

test(".http: @names with a dash and a query over several lines", () => {
  const r = I.read("@base-url = https://h.example.test\nGET {{base-url}}/a\n  ?x=1\n  &y=2\nX-A: 1\n");
  assert.deepEqual(plain([r.coll.requests[0].query, r.coll.requests[0].headers]), [[["x", "1"], ["y", "2"]], [["X-A", "1"]]]);
});

test("form-like text with a line break is masked at once", () => {
  const t = Date.now(), body = Array.from({ length: 5000 }, (_, i) => "k" + i + "=v").join("&") + "\n";
  E.hideBody(body, []); ctx.HarModel0 = vm.runInContext("HarModel.maskBody", ctx)(body, ""); one({ body: { kind: "text", text: body } }); vm.runInContext("CurlConv", ctx).parse("curl https://h -d '" + body.trim() + " x'");
  E.hideBody('{"a":"' + '\\"'.repeat(200000), []);
  assert.ok(Date.now() - t < 1500, String(Date.now() - t));
});

test("names like __proto__ or constructor in a file never become object keys", () => {
  const x = JSON.parse('{"secrets":["constructor","tok"],"environments":[{"name":"__proto__","vars":{"polluted":"y","__proto__":"z","api_key":"MARKERabcdef123456"}},{"name":"constructor","vars":{"toString":"q"}}],"requests":[{"id":"__proto__","url":"https://h/{{constructor}}"}]}');
  const s = M.strip(M.clean(x).coll), c = plain(s.coll);
  assert.deepEqual([c.environments.map(e => e.name), c.requests[0].id, c.secrets.includes("constructor"), Object.keys(c.environments[1].vars)], [["Env 1", "Env 2"], "r1", false, []]);
  assert.equal(s.env["Env 1"].api_key, "MARKERabcdef123456");
  assert.equal(vm.runInContext("({}).api_key === undefined && ({}).polluted === undefined", ctx), true);
  assert.deepEqual(plain(M.fill("{{constructor}}", {}).missing), ["constructor"]);
});

test("send plan: variables, encoding, repeats, off rows, credentials in the URL", () => {
  const P = ctx.ApiSendPlan, make = o => M.clean({ requests: [o] }).coll.requests[0], v = { base: "http://localhost:8080/a?z=1", q: "x&y=1", token: "tk é".slice(0, 2), user: "u", pass: "p:é" };
  const p = plain(P.build(make({ method: "GET", url: "{{base}}", query: [["q", "{{q}}"], ["q", "2"], ["off", "{{none}}", 1]], headers: [["X-A", "1"], ["X-A", "2"], ["Cookie", "a=1"], ["Host", "x"], ["Authorization", "Bearer {{token}}"]] }), v));
  assert.equal(p.url, "http://localhost:8080/a?z=1&q=x%26y%3D1&q=2");
  assert.deepEqual(p.headers, [["X-A", "1"], ["X-A", "2"], ["Authorization", "Bearer tk"]]);
  assert.deepEqual([p.write, p.body, p.origin, p.notes], [false, null, "http://localhost:8080", [{ code: "locked", v: "Cookie, Host" }]]);
  const b = plain(P.build(make({ method: "GET", url: "https://{{user}}:{{pass}}@h.test/x" }), v));
  assert.deepEqual([b.url, b.headers], ["https://h.test/x", [["Authorization", "Basic " + Buffer.from("u:p:é").toString("base64")]]]);
  const f = plain(P.build(make({ method: "POST", url: "http://10.0.0.5/x", body: { kind: "form", text: "a={{q}}&b=1+2" } }), v));
  assert.deepEqual([f.body, f.write, f.headers, f.notes], ["a=x%26y%3D1&b=1%202", true, [["Content-Type", "application/x-www-form-urlencoded"]], [{ code: "plain" }]]);
  const m = plain(P.build(make({ method: "PUT", url: "https://h.test", headers: [["Content-Type", "multipart/form-data"]], body: { kind: "multipart", form: [["a", "{{user}}"]] } }), v));
  assert.deepEqual([m.form, m.headers, m.body], [[["a", "u"]], [], null]);
  assert.deepEqual(plain(P.build(make({ method: "PATCH", url: "https://h.test", body: { kind: "json", text: "{" } }), v)).notes, [{ code: "json" }]);
});

test("send plan: what is never sent", () => {
  const P = ctx.ApiSendPlan, why = o => code(() => P.build(M.clean({ requests: [{ method: "GET", url: "https://h.test/", ...o }] }).coll.requests[0], {}));
  assert.equal(why({ url: "https://h.test/{{id}}" }), "missing");
  assert.equal(why({ headers: [["A", "{{t}}"]] }), "missing");
  assert.deepEqual(["file:///etc/passwd", "javascript:alert(1)", "data:,x", "localhost:3000/x"].map(url => why({ url })), ["scheme", "scheme", "scheme", "scheme"]);
  assert.equal(why({ url: "/relative" }), "url");
  assert.equal(why({ method: "TRACE" }), "method");
  assert.equal(why({ headers: [["A", "đ"]] }), "header");
  assert.equal(why({ body: { kind: "json", text: "{}" } }), "getBody");
  assert.equal(why({ method: "POST", body: { kind: "multipart", form: [["f", "a.pdf", 1]] } }), "file");
  assert.equal(ctx.ApiSendPlan.decode(new Uint8Array([0xe9]), "text/plain; charset=iso-8859-1"), "é");
  assert.equal(ctx.ApiSendPlan.decode(new Uint8Array([0xff, 0xfe, 0]), ""), null);
});
