// Regressions from the 2026-12-30 review of the eight features: every case below failed before the fix.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = ["third-party/js-yaml.min.js", "js/core/i18n-ui-language-vi-en.js", "js/core/text-utils.js", "js/core/number-style.js", "js/parsers/format-detect.js",
  "js/parsers/json-tolerant-parser.js", "../one-editor/js/extras/smart-anonymizer-pure.js", "../one-editor/js/extras/fake-data-from-json-schema-pure.js",
  "js/parsers/markup-tolerant-parser.js", "js/parsers/format-extras.js", "js/parsers/consistent-redact.js", "js/parsers/log-payload-extract.js", "js/parsers/csv-parser.js",
  "js/parsers/xlsx-open.js", "js/converters/value-model.js", "js/converters/row-explode.js", "js/converters/table-shape.js", "js/converters/xml-value-mapper.js",
  "js/converters/output-writers.js", "js/converters/extra-formats.js", "js/converters/sql-ddl-writer.js", "js/converters/sql-insert-reader.js",
  "js/converters/markdown-table-reader.js", "../one-editor/js/extras/json-to-json-schema.js", "js/converters/convert-engine.js",
  "../one-editor/js/extras/table-compare-by-key-pure.js", "js/parsers/fake-data-helper.js", "js/tabs/diff-table-view.js", "js/tabs/csv-pivot-bar.js"];
const ctx = vm.createContext({ console, Dom: { esc: s => String(s) } });
vm.runInContext(FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { Detect, JsonTool, MarkupTool, AnonTool, XlsxOpen, Convert, FakeDataTool, DiffTableView, CsvPivotBar };", ctx);
const M = ctx.M, plain = v => JSON.parse(JSON.stringify(v));

const conv = (text, from = "auto", opts = {}, to = "json") => M.Convert.run(text, from, to, { indent: "", ...opts });
const value = (...a) => JSON.parse(conv(...a).out);
const redact = (text, opts = {}) => {
  const r = M.AnonTool.redactText(text, opts);
  assert.equal(M.AnonTool.restore(r.text, r.session).text, text, "restore must return the original text");
  return r.text;
};
const redactAst = obj => M.JsonTool.stringify(M.AnonTool.redactJson(M.JsonTool.parse(JSON.stringify(obj)).ast, {}).ast, "");
const redactXml = xml => M.MarkupTool.serialize(M.AnonTool.redactMarkup(M.MarkupTool.build(xml, false).root, {}).root, "", false);
const diff = (a, b, key = "id", extra = {}) => M.DiffTableView.run(a, b, key, "all", extra);
const norm = (numL, numR, dateL, dateR) => ({ norm: { numL, numR, dateL, dateR } });

test("redact text: secrets with special characters, spaces, short values and prefixed keys", () => {
  const cases = [
    ['x {"password":"P@ss w0rd!x"}', "P@ss", "w0rd"], ['x {"password":"Abc(123)xyz"}', "Abc", "xyz"], ['x {"password":"mật khẩu 9"}', "mật", "khẩu"],
    ["login password=ab1 ok", "ab1"], ['password="a:b;c,d123456"', "a:b", "d123456"], ["Authorization: Basic dXNlcjpwYXNzd29yZA==", "dXNlcjpwYXNzd29yZA"],
    ['{"authorization":"Basic dXNlcjpwYXNzd29yZA=="}', "dXNlcjpwYXNzd29yZA"], ["newPassword=Demo1234", "Demo1234"], ["userToken=Demo1234", "Demo1234"],
    ["pin=123456 cvv=987", "123456", "987"], ["<password>Secret#1$xyz(9)</password>", "Secret#1", "xyz"], ["<password><![CDATA[Secret#1]]></password>", "Secret#1"],
    ['{\\"password\\":\\"P@ss w0rd!x\\",\\"a\\":1}', "P@ss", "w0rd"], ['x {"password":"ab\\"cd99"}', "cd99"], ['x {"password":"never closed', "never", "closed"],
  ];
  for (const [text, ...secrets] of cases) for (const s of secrets) assert.ok(!redact(text).includes(s), `leaked ${s}: ${redact(text)}`);
});

test("redact text: accounts and phones in every wrapping", () => {
  const cases = [["clientAccountNo=DEMO001001", "DEMO001001"], ['{"clientAccountNo":"DEMO001001"}', "DEMO001001"], ["accountNo=12345", "12345"],
    ["accountNo: 0011.2233.4455", "4455"], ['"accountNo" : "DEMO 001 002"', "001 002"], ['{"phone":"84901234567"}', "84901234567"]];
  for (const [text, s] of cases) assert.ok(!redact(text).includes(s), `leaked ${s}: ${redact(text)}`);
});

test("redact text: neighbours of a secret stay readable, no over-masking", () => {
  assert.equal(redact('x {"password":"P@ss w0rd!x","side":"BUY"}'), 'x {"password":"SECRET_01","side":"BUY"}');
  assert.equal(redact("GET /a?token=abc123&page=2"), "GET /a?token=SECRET_01&page=2");
  assert.equal(redact("Authorization: Bearer abc.def host=x"), "Authorization: Bearer SECRET_01 host=x");
  for (const same of ["password:\nusername=demo", '{"password":null,"token":""}', "accountType=MARGIN discount=12345", "compass=north", '{"secret":{"a":1}}']) assert.equal(redact(same), same);
});

test("redact text: a value holding an alias restores fully", () => {
  redact('password="use sk-abcdefghijklmnop1234 now"');
});

test("redact text: long unbroken words do not blow up", () => {
  const started = Date.now();
  M.AnonTool.redactText("A1b2".repeat(250000) + " token=abc123", {});
  assert.ok(Date.now() - started < 3000, `${Date.now() - started} ms`);
});

test("mask with ***: a password holding @ is not cut like an email", () => {
  const mask = text => M.AnonTool.maskPlainText(text, {}).text;
  for (const s of ["w0rd", "P@ss"]) assert.ok(!mask('x {"password":"P@ss w0rd!x"}').includes(s), mask('x {"password":"P@ss w0rd!x"}'));
  assert.equal(mask("password=abc12 ok"), "password=*** ok");
  assert.equal(mask("mail alice@demo.io"), "mail al***@demo.io");
});

test("redact JSON: the same value as a number or a key is replaced too", () => {
  assert.deepEqual(JSON.parse(redactAst({ accountNo: "1234567", ref: 1234567, qty: 100 })), { accountNo: "ACCT_01", ref: "ACCT_01", qty: 100 });
  assert.deepEqual(JSON.parse(redactAst({ accountNo: "DEMO001001", map: { DEMO001001: 5 } })), { accountNo: "ACCT_01", map: { ACCT_01: 5 } });
});

test("redact XML: CDATA, comments and children of a sensitive tag", () => {
  const out = redactXml("<r><password><![CDATA[Secret123]]></password><note><![CDATA[accountNo=DEMO001001]]></note><!-- accountNo=DEMO001001 --><account><no>DEMO002002</no></account></r>");
  for (const s of ["Secret123", "DEMO001001", "DEMO002002"]) assert.ok(!out.includes(s), out);
  assert.ok(out.includes("<![CDATA[SECRET_01]]>"), out);
});

test("redact CSV / JSON: time grows with the data, not with its square", () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ["DEMO" + (100000 + i), "BUY", "AAA", "ref DEMO" + (100000 + i), "n1", "n2"]);
  let t = Date.now();
  const r = M.AnonTool.redactCsvColumns(["accountNo", "side", "sym", "note", "a", "b"], rows, [0], {});
  assert.ok(Date.now() - t < 4000, `csv ${Date.now() - t} ms`);
  assert.equal(r.rows[4999][3], "ref " + r.rows[4999][0]);
  t = Date.now();
  redactAst(rows.map(x => ({ accountNo: x[0], side: x[1], note: x[3] })));
  assert.ok(Date.now() - t < 4000, `json ${Date.now() - t} ms`);
});

test("redact: clearing a session also drops the cached matcher", () => {
  const s = M.AnonTool.redactText("accountNo=DEMO001001", {}).session;
  s.clear();
  assert.equal(M.AnonTool.redactText("accountNo=DEMO002002 again DEMO002002 DEMO001001", {}, s).text, "accountNo=ACCT_01 again ACCT_01 DEMO001001");
});

test("convert auto: structured data holding JSON / XML is not a log", () => {
  assert.equal(conv('id;meta\n1;{"a":1}\n2;{"a":2}').from, "csv");
  assert.equal(value('id;meta\n1;{"a":1}\n2;{"a":2}').length, 2);
  assert.equal(value('id;meta\n1;{"a":1}\n2;{"a":2}')[1].id, 2);
  assert.equal(value('id\tmeta\n1\t{"a":1}')[0].id, 1);
  assert.equal(value("id,html\n1,<b>x</b>\n2,<i>y</i>").length, 2);
  assert.deepEqual(value('name: x\nfilter: {"a": 1}\nport: 80'), { name: "x", filter: { a: 1 }, port: 80 });
  assert.equal(conv('CONFIG={"a":1}\nPORT=80').from, "env");
  assert.deepEqual(value('title = "x"\nq = ["a","b"]\nn = 3'), { title: "x", q: ["a", "b"], n: 3 });
  assert.deepEqual(value(`INSERT INTO t (id,meta) VALUES (1,'{"a":1}'),(2,'{"a":2}');`).map(r => r.id), [1, 2]);
  assert.equal(value('name | meta\n---|---\nx | {"a":1}')[0].name, "x");
});

test("convert auto: real logs are still read as logs", () => {
  for (const text of ['2026-12-30 10:00:01 INFO got {"a":1}', '[INFO] got {"a":1}', 'INFO: got {"a":1}\nWARN: got {"a":2}', 'Received order, processing\nbody {"a":1}', 'got {"a":1}',
    '2026-12-30 10:00:01,123 INFO got {"a":1}\n2026-12-30 10:00:02,456 INFO got {"a":2}']) assert.equal(conv(text).fromLog, true, text);
});

test("convert auto: a log with more than 500 payloads keeps all of them", () => {
  const text = Array.from({ length: 800 }, (_, i) => `2026-12-30 10:00:01 INFO {"i":${i}}`).join("\n");
  assert.equal(value(text).length, 800);
});

test("SQL: statements without ; (SSMS script, GO) are all read", () => {
  const ssms = "SET IDENTITY_INSERT [dbo].[T] ON\nGO\nINSERT [dbo].[T] ([id], [n]) VALUES (1, N'a')\nGO\nINSERT [dbo].[T] ([id], [n]) VALUES (2, N'GO')\nGO\n";
  assert.equal(M.Detect.data(ssms), "sql");
  assert.deepEqual(value(ssms, "auto", { sqlDialect: "sqlserver" }), [{ id: 1, n: "a" }, { id: 2, n: "GO" }]);
  assert.equal(value("INSERT INTO t (a) VALUES (1)\nINSERT INTO t (a) VALUES (2) INSERT INTO t (a) VALUES (3)", "sql").length, 3);
  assert.notEqual(M.Detect.data("Insert coin, please\nthen play, again"), "sql");
});

test("SQL: skipped or missing parts are reported", () => {
  assert.equal(conv("INSERT INTO t (a,b) VALUES (1)", "sql").fixes.length, 1);
  assert.equal(conv("INSERT INTO t (a) VALUES (1)\n(2)", "sql").fixes.length, 1);
  assert.equal(conv("INSERT INTO t (a) VALUES (1) ON CONFLICT DO NOTHING; INSERT INTO t (a) VALUES (2) RETURNING a;", "sql").fixes.length, 0);
});

test("SQL: MySQL double-quoted strings, signed and bare-dot numbers", () => {
  assert.deepEqual(value('INSERT INTO t (a) VALUES ("x")', "sql", { sqlDialect: "mysql" }), [{ a: "x" }]);
  assert.deepEqual(value("INSERT INTO \"t\" (\"a\") VALUES (1)", "sql", { sqlDialect: "mysql" }), [{ a: 1 }]);
  assert.deepEqual(value("INSERT INTO t (a,b,c) VALUES (.5,+5,-.25)", "sql"), [{ a: 0.5, b: 5, c: -0.25 }]);
});

test("Markdown: a one-column table round-trips", () => {
  const md = conv('[{"a":1},{"a":2}]', "json", {}, "markdown").out;
  assert.equal(M.Detect.data(md), "markdown");
  assert.deepEqual(value(md, "markdown"), [{ a: 1 }, { a: 2 }]);
});

test("table diff: same text read with different styles is a difference", () => {
  assert.equal(diff("id,d\n1,1.234", "id,d\n1,1.234", "id", norm("vn", "en", "auto", "auto")).stats.diff, 1);
  assert.equal(diff("id,d\n1,05/06/2026", "id,d\n1,05/06/2026", "id", norm("auto", "auto", "dmy", "mdy")).stats.diff, 1);
  assert.equal(diff("id,d,e\n1,05/05/2026,abc", "id,d,e\n1,05/05/2026,abc", "id", norm("vn", "en", "dmy", "mdy")).stats.same, 1);
  assert.equal(diff("id,d\n1,1.234", "id,d\n1,1.234", "id", norm("auto", "vn", "auto", "auto")).stats.diff, 0, "an ambiguous guess must not invent a difference");
});

test("table diff tolerance: decimal comma, bad number, unknown column", () => {
  const T = s => plain(M.DiffTableView.parseTolSpec(s));
  assert.deepEqual(T("price:0,01"), { tolRaw: "0", colTol: { price: "0.01" } });
  assert.deepEqual(T("price:0,01, qty:0"), { tolRaw: "0", colTol: { price: "0.01", qty: "0" } });
  assert.deepEqual(T("0.5, price:1"), { tolRaw: "0.5", colTol: { price: "1" } });
  assert.deepEqual(T("0,01"), { tolRaw: "0.01", colTol: {} });
  for (const bad of ["abc", "price:x", "-1", "price:0.01,5"]) assert.throws(() => T(bad), undefined, bad);
  const r = diff("id,p\n1,1", "id,p\n1,2", "id", { tol: "pricee:5" });
  assert.deepEqual(plain(r.unknownCols), ["pricee"]);
  assert.deepEqual(plain(diff("id,price\n1,10", "id,gia\n1,99", "id", { colMap: "prce=gia" }).unknownCols), ["prce"]);
  const mapped = diff("id,price\n1,10", "id,gia\n1,12", "id", { colMap: "price=gia", tol: "gia:5" });
  assert.equal(mapped.stats.tolMatched, 1, "a right-side column name works too");
  assert.equal(mapped.unknownCols.length, 0);
});

test("table diff: a mapped value column is not taken as the key", () => {
  assert.deepEqual(plain(diff("id,price\n1,10\n2,20", "id,gia\n1,10\n2,25", "", { colMap: "price=gia" }).keys), ["id"]);
  assert.deepEqual(plain(diff("ma_lenh,price\nA,10", "orderId,price\nA,10", "", { colMap: "ma_lenh=orderId" }).keys), ["ma_lenh"]);
});

test("xlsx: time-only and elapsed cells carry no fake date", () => {
  const cell = (v, z) => M.XlsxOpen.cellToText({ t: "n", v, z }, false, { longNums: 0 });
  assert.equal(cell(0.385416666666667, "h:mm:ss"), "09:15:00");
  assert.equal(cell(0.875, "h:mm AM/PM"), "21:00:00");
  assert.equal(cell(1.5, "[h]:mm"), "36:00:00");
  assert.equal(cell(46000.5, "dd/mm/yyyy hh:mm"), "2025-12-09 12:00:00");
  assert.equal(cell(46000, "mmm"), "2025-12-09");
  assert.equal(cell(7, "_-* #,##0 _d_-"), "7");
  assert.equal(cell(1500, "[Red]#,##0"), "1500");
  assert.equal(cell(1500, "#,##0.00\\ [$USD]"), "1500");
});

test("pivot bar: the picked value column survives a redraw and resets when columns change", () => {
  const pick = M.CsvPivotBar.pickCol;
  assert.equal(pick("1", 5, false, 4), 1);
  assert.equal(pick("1", 5, true, 4), 4);
  assert.equal(pick("", 5, false, 4), 4);
  assert.equal(pick("9", 5, false, 4), 4);
});

test("fake data: an inferred schema follows the source, a typed one stays", () => {
  const F = M.FakeDataTool;
  assert.equal(F.specOf("S1", "S1", '[{"a":1}]'), "");
  assert.equal(F.specOf("edited", "S1", '[{"a":1}]'), "edited");
  assert.equal(F.specOf("S1", "S1", "  "), "S1");
});
