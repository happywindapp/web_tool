// Regressions from the second 2026-12-30 review: every case below failed before the fix.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = ["third-party/js-yaml.min.js", "js/core/i18n-ui-language-vi-en.js", "js/core/text-utils.js", "js/core/number-style.js", "js/parsers/format-detect.js",
  "js/parsers/json-tolerant-parser.js", "../one-editor/js/extras/smart-anonymizer-pure.js", "js/parsers/markup-tolerant-parser.js", "js/parsers/format-extras.js",
  "js/parsers/consistent-redact.js", "js/parsers/log-payload-extract.js", "js/parsers/csv-parser.js", "js/parsers/xlsx-open.js", "js/converters/value-model.js",
  "js/converters/row-explode.js", "js/converters/table-shape.js", "js/converters/xml-value-mapper.js", "js/converters/output-writers.js", "js/converters/extra-formats.js",
  "js/converters/sql-insert-reader.js", "js/converters/markdown-table-reader.js", "js/converters/convert-engine.js",
  "../one-editor/js/extras/table-compare-by-key-pure.js", "js/tabs/diff-table-view.js"];
const ctx = vm.createContext({ console, Dom: { esc: s => String(s) } });
vm.runInContext(FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { Detect, JsonTool, AnonTool, FormatExtras, XlsxOpen, Convert, DiffTableView };", ctx);
const M = ctx.M, plain = v => JSON.parse(JSON.stringify(v));

const conv = (text, from = "auto") => M.Convert.run(text, from, "json", { indent: "" });
const value = (...a) => JSON.parse(conv(...a).out);
const redact = text => {
  const r = M.AnonTool.redactText(text, {});
  assert.equal(M.AnonTool.restore(r.text, r.session).text, text, "restore must return the original text");
  return r.text;
};
const redactAst = obj => M.JsonTool.stringify(M.AnonTool.redactJson(M.JsonTool.parse(JSON.stringify(obj)).ast, {}).ast, "");
const diff = (a, b, extra = {}) => M.DiffTableView.run(a, b, "id", "all", extra);

test("convert auto: 'Label: {json}' lines are a log when they are not valid YAML / TOML", () => {
  assert.deepEqual(value('Request: {"a":1}\nRequest: {"a":2}'), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(value('Received order: {"a":1}\nplain text here\nSent: {"a":2}'), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(value('level="info" body={"a":1}'), { a: 1 });
  assert.deepEqual(value('Dec 30 10:00:01 host app: {"a":1}\nDec 30 10:00:02 host app: {"a":2}'), [{ a: 1 }, { a: 2 }]);
  assert.ok(conv('Request: {"a":1}\nRequest: {"a":2}').notes.some(n => n.includes("YAML")), "the switch is told");
});

test("convert auto: a YAML file with a mistake still reports the YAML error", () => {
  assert.throws(() => conv('name: x\nport: 80\nfilter: {"a": 1}\nport: 81'), /duplicated/);
  assert.throws(() => conv('app:\n  filter: {"a": 1}\n  filter: {"a": 2}'), /duplicated/);
  assert.deepEqual(value('filter: {"a": 1}\nother: {"b": 2}'), { filter: { a: 1 }, other: { b: 2 } });
});

test("table diff: columns that are not compared are listed", () => {
  assert.deepEqual(plain(diff("id,price\n1,10", "id,gia\n1,999").skipped), { L: ["price"], R: ["gia"] });
  assert.deepEqual(plain(diff("id,price\n1,10", "id,gia\n1,999", { colMap: "price=gia" }).skipped), { L: [], R: [] });
  assert.deepEqual(plain(diff("id,price,qty\n1,10,5", "id,Price\n1,10").skipped), { L: ["qty"], R: [] });
});

test("table diff: repeated column names are compared one by one", () => {
  const r = diff("id,qty,qty\n1,2,3", "id,qty,qty\n1,2,999");
  assert.equal(r.stats.diff, 1);
  assert.match(r.html, /<del>3<\/del> → <ins>999<\/ins>/);
  assert.equal(diff("id,id\n1,5", "id,id\n1,6").stats.diff, 1);
  assert.deepEqual(plain(diff("id,qty,qty\n1,2,3", "id,qty\n1,2").skipped), { L: ["qty"], R: [] });
});

test("redact text: URL credentials, cookies, more key names, arrays", () => {
  for (const [text, ...secrets] of [["postgres://app:Secret1@localhost:5432/db", "Secret1"], ["https://bob:hun@ter2@api.example.com/x", "hun", "ter2"], ['{"pass":"abc123"}', "abc123"], ['{"db_pass":"12345"}', "12345"],
    ["passphrase=abcd1234", "abcd1234"], ["private_key=abcd", "abcd"], ["matkhau=Abc123", "Abc123"], ["Mật khẩu: Abc@123", "Abc@123"], ["Cookie: sid=abcdef123; theme=x", "abcdef123"],
    ['-H "Cookie: sid=abcdef123"', "abcdef123"], ['{"password":["abc123","de]f456"]}', "abc123", "f456"], ['{\\"token\\":[\\"abc123\\"]}', "abc123"], ['{"accountNo": [\n "DEMO001001",\n "DEMO001002"\n]}', "001001", "001002"]])
    for (const s of secrets) assert.ok(!redact(text).includes(s), `leaked ${s}: ${redact(text)}`);
  assert.equal(redact("postgres://app:Secret1@localhost/db"), "postgres://app:SECRET_01@localhost/db");
  assert.equal(redact('{"password":["a1","b2"],"side":"BUY"}'), '{"password":["SECRET_01"],"side":"BUY"}');
  assert.equal(redact("Cookie: sid=abc status=200"), "Cookie: SECRET_01 status=200");
});

test("redact text: look-alikes of the new rules stay readable", () => {
  for (const same of ["http://host:8080/a?x=1", "http://host:8080?to=demo", "pass: 110 fail: 0", "bypass=yes compass=north", "Cookie: enabled", '{"password":[]}', '{"token":[1,2]}']) assert.equal(redact(same), same);
});

test("redact JSON and *** mode: the new key names", () => {
  assert.deepEqual(JSON.parse(redactAst({ pass: "zz1", "mật khẩu": "q1", db: { private_key: "k1" }, Cookie: "sid=9", passenger: "An" })),
    { pass: "SECRET_01", "mật khẩu": "SECRET_02", db: { private_key: "SECRET_03" }, Cookie: "SECRET_04", passenger: "An" });
  const masked = M.JsonTool.stringify(M.FormatExtras.redactJson(M.JsonTool.parse('{"pass":"abc","passphrase":"abc","passenger":"An"}').ast).ast, "");
  assert.deepEqual(JSON.parse(masked), { pass: "***", passphrase: "***", passenger: "An" });
});

test("redact CSV: a picked cell of free text is masked whole", () => {
  const cells = (h, list) => plain(M.AnonTool.redactCsvColumns([h], list.map(x => [x]), [0], {}).rows).map(r => r[0]);
  const out = cells("email", ["Bob <bob@x.co>", "bob@x.co"]);
  assert.ok(!out[0].includes("Bob"), out[0]);
  assert.ok(!cells("note", ["Nguyen Van A, sdt=0912345678"])[0].includes("Nguyen"));
  assert.equal(cells("note", ['{"side":"BUY","password":"x1"}'])[0], '{"side":"BUY","password":"SECRET_01"}');
  assert.equal(cells("note", ["side=BUY password=x1"])[0], "side=BUY password=SECRET_01");
});

test("detect: a SQL script that creates or clears the table first", () => {
  const sql = [
    "CREATE TABLE t (id int, n text);\nINSERT INTO t (id,n) VALUES (1,'a');",
    "USE [db]\nGO\nCREATE TABLE [dbo].[T]([id] [int] NOT NULL)\nGO\nINSERT [dbo].[T] ([id], [n]) VALUES (1, N'a')\nGO",
    "DELETE FROM t;\nINSERT INTO t (id,n) VALUES (1,'a');",
    "--\n-- PostgreSQL database dump\n--\n\nSET statement_timeout = 0;\nSELECT pg_catalog.set_config('search_path', '', false);\n\nINSERT INTO public.t (id,n) VALUES (1, 'a');",
  ];
  for (const s of sql) { assert.equal(M.Detect.data(s), "sql", s); assert.deepEqual(value(s), [{ id: 1, n: "a" }]); }
  assert.equal(M.Detect.data("Update,Note\n1,insert into the box"), "csv");
  assert.equal(M.Detect.data("set: 1\ncreate: 2"), "yaml");
});

test("SQL: unquoted column names with Vietnamese letters", () => {
  assert.deepEqual(value("INSERT INTO khách (tên, số_lượng) VALUES ('a', 1)"), [{ "tên": "a", "số_lượng": 1 }]);
});

test("redact: a huge value does not stop the run", () => {
  const big = "Ab9x".repeat(50000);
  assert.equal(redact(`token=${big}\nagain ${big} end`), "token=SECRET_01\nagain SECRET_01 end");
});

test("redact: long unbroken text with dashes stays fast", () => {
  const t = Date.now();
  redact("a-b_".repeat(100000));
  assert.ok(Date.now() - t < 2000, `${Date.now() - t} ms`);
});

test("xlsx: a time just before midnight does not become 24:00:00", () => {
  const cell = (v, z) => M.XlsxOpen.cellToText({ t: "n", v, z }, false, { longNums: 0 });
  assert.equal(cell(0.999999, "h:mm:ss"), "00:00:00");
  assert.equal(cell(0.999999, "[h]:mm:ss"), "24:00:00");
});
