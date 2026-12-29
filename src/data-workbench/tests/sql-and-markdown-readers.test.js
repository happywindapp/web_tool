// Unit tests for phase 03: SqlInsertReader & MarkdownTableReader (text-only, round-trip 4 dialects, CSV false-positive guard, 1k-row perf).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "third-party/js-yaml.min.js",
  "js/core/i18n-ui-language-vi-en.js",
  "js/core/text-utils.js",
  "js/parsers/format-detect.js",
  "js/parsers/json-tolerant-parser.js",
  "js/parsers/markup-tolerant-parser.js",
  "js/parsers/csv-parser.js",
  "js/parsers/log-payload-extract.js",
  "js/converters/value-model.js",
  "js/converters/row-explode.js",
  "js/converters/table-shape.js",
  "js/converters/xml-value-mapper.js",
  "js/converters/output-writers.js",
  "js/converters/extra-formats.js",
  "js/converters/sql-ddl-writer.js",
  "js/converters/sql-insert-reader.js",
  "js/converters/markdown-table-reader.js",
  "js/converters/json-to-type-definitions.js",
  "../one-editor/js/extras/json-to-json-schema.js",
  "js/converters/convert-engine.js",
];

const ctx = vm.createContext({ console });
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { Detect, Convert, SqlInsertReader, MarkdownTableReader };",
  ctx,
);
const { Detect, Convert, SqlInsertReader, MarkdownTableReader } = ctx.M;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("round-trip JSON → SQL → JSON for all 4 dialects (Unicode, quotes, backslash, 19-digit ID, NULL, bool)", () => {
  assert.ok(SqlInsertReader, "SqlInsertReader must exist");
  const rawJson = `[
    {"id":1234567890123456789,"name":"Nguyễn O'Brien","path":"C:\\\\tmp\\\\file","price":27.50,"active":true,"note":null},
    {"id":2,"name":"Trần Văn B","path":"a\\\\b","price":0,"active":false,"note":"ok"}
  ]`;
  for (const dialect of ["postgresql", "mysql", "sqlserver", "sqlite"]) {
    const sql = Convert.run(rawJson, "json", "sql", { table: "demo.orders", sqlDialect: dialect }).out;
    const back = Convert.run(sql, "sql", "json", { sqlDialect: dialect, indent: "" });
    assert.equal(back.fixes.length, 0, `${dialect} fixes: ${JSON.stringify(back.fixes)}`);
    assert.ok(back.out.includes("1234567890123456789"), `${dialect} lost 19-digit id: ${back.out}`);
    assert.ok(back.out.includes("27.50"), `${dialect} lost trailing zero: ${back.out}`);
    const arr = JSON.parse(back.out);
    assert.equal(arr.length, 2);
    assert.equal(arr[0].name, "Nguyễn O'Brien", dialect);
    assert.equal(arr[0].path, "C:\\tmp\\file", dialect);
    assert.equal(arr[0].note, null, dialect);
    assert.equal(arr[1].path, "a\\b", dialect);
    if (dialect === "postgresql" || dialect === "mysql") {
      assert.equal(arr[0].active, true, dialect);
      assert.equal(arr[1].active, false, dialect);
    } else {
      // SQL Server / SQLite encode booleans as 1/0, indistinguishable from numbers on read.
      assert.equal(arr[0].active, 1, dialect);
      assert.equal(arr[1].active, 0, dialect);
    }
  }
});

test("SqlInsertReader: quoted identifiers, E'...', expressions + note, no column list, multi-table, skip non-INSERT", () => {
  assert.ok(SqlInsertReader, "SqlInsertReader must exist");
  const sql = [
    "-- seed script",
    "CREATE TABLE logs (id INT);",
    `INSERT INTO "public"."my ""orders""" ("id", "msg", "ts") VALUES (1, E'a\\nb\\t\\\\', NOW()), (2, N'Xin chào', CAST('9' AS INT));`,
    "INSERT INTO archive SELECT * FROM logs;",
    "UPDATE logs SET id = 2;",
    "INSERT INTO users VALUES (10, 'Alice');",
  ].join("\n");
  const r = Convert.run(sql, "sql", "json", { sqlDialect: "postgresql", indent: "" });
  const obj = JSON.parse(r.out);
  assert.equal(obj['public."my "orders""'] || obj['public.my "orders"'] ? 1 : 0, 1);
  const ord = obj['public.my "orders"'];
  assert.equal(ord[0].msg, "a\nb\t\\");
  assert.equal(ord[0].ts, "NOW()");
  assert.equal(ord[1].msg, "Xin chào");
  assert.equal(ord[1].ts, "CAST('9' AS INT)");
  eq(obj.users, [{ col1: 10, col2: "Alice" }]);
  assert.ok(r.notes.some(n => /NOW|biểu thức|expression/i.test(n)));
  assert.ok(r.notes.some(n => /bảng|tables/i.test(n)));
  assert.equal(r.fixes.length, 3);
  eq(r.fixes.map(f => f.line), [2, 4, 5]);
});

test("SqlInsertReader: MySQL backtick identifiers and SQL Server bracket identifiers", () => {
  assert.ok(SqlInsertReader, "SqlInsertReader must exist");
  const my = Convert.run("INSERT INTO `my``tbl` (`full name`, `val`) VALUES (1, 'a\\\\''b');", "sql", "json", { sqlDialect: "mysql", indent: "" });
  eq(JSON.parse(my.out), [{ "full name": 1, val: "a\\'b" }]);

  const ms = Convert.run("INSERT INTO [dbo].[my]]tbl] ([full name], [val]) VALUES (1, N'Việt');", "sql", "json", { sqlDialect: "sqlserver", indent: "" });
  eq(JSON.parse(ms.out), [{ "full name": 1, val: "Việt" }]);
});

test("SqlInsertReader performance: 1,000-row INSERT parses in under 200 ms", () => {
  assert.ok(SqlInsertReader, "SqlInsertReader must exist");
  const rows = Array.from({ length: 1000 }, (_, i) => `(${i + 1}, 'User ${i}', 1234567890123456789, TRUE, NULL)`).join(",\n");
  const sql = `INSERT INTO users (id, name, ref_id, active, note) VALUES\n${rows};`;
  const t0 = performance.now();
  const r = SqlInsertReader.parse(sql, { dialect: "postgresql" });
  const ms = performance.now() - t0;
  assert.equal(r.value.length, 1000);
  assert.ok(ms < 200, `1000-row INSERT took ${ms.toFixed(1)} ms`);
});

test("MarkdownTableReader: separator variants, escaped pipe, <br>, missing outer pipes, multiple tables, round-trip", () => {
  assert.ok(MarkdownTableReader, "MarkdownTableReader must exist");
  const md = [
    "# Report",
    "id | name | note",
    "--- | :---: | ---",
    "1 | Alice \\| A | line1<br>line2",
    "2 | Bob | ok",
    "",
    "| extra | col |",
    "| --- | --- |",
    "| 9 | ignored |",
  ].join("\n");
  const r = Convert.run(md, "markdown", "json", { indent: "" });
  eq(JSON.parse(r.out), [
    { id: 1, name: "Alice | A", note: "line1\nline2" },
    { id: 2, name: "Bob", note: "ok" },
  ]);
  assert.ok(r.notes.some(n => /2 bảng|bảng đầu|first table/i.test(n)));

  const json = '[{"id":1234567890123456789,"name":"A|B","note":"x\\ny"}]';
  const toMd = Convert.run(json, "json", "markdown").out;
  const back = Convert.run(toMd, "markdown", "json", { indent: "" }).out;
  assert.ok(back.includes("1234567890123456789"));
  eq(JSON.parse(back), [{ id: 1234567890123456789, name: "A|B", note: "x\ny" }]);
});

test("Detect.data: detects SQL INSERT and Markdown tables, NEVER misclassifies plain CSV", () => {
  assert.equal(Detect.data("INSERT INTO users (id, name) VALUES (1, 'a');"), "sql");
  assert.equal(Detect.data("-- comment\nINSERT INTO users VALUES (1);"), "sql");
  assert.equal(Detect.data("id,name", "seed.sql"), "sql");
  assert.equal(Detect.data("| id | name |\n| --- | --- |\n| 1 | Alice |"), "markdown");
  assert.equal(Detect.data("id | name\n--- | ---\n1 | Alice"), "markdown");
  assert.equal(Detect.data("# Table\n\n| a | b |\n| - | - |\n| 1 | 2 |", "doc.md"), "markdown");

  // Regular CSV & pipe-delimited CSV must remain CSV.
  assert.equal(Detect.data("id,name,note\n1,Alice,INSERT INTO log\n2,Bob,a|b"), "csv");
  assert.equal(Detect.data("id|name|city\n1|Alice|HCM\n2|Bob|HN"), "csv");
  assert.equal(Detect.data("symbol,price,qty\nHPG,27500,1000\nVNM,61200,200"), "csv");
});
