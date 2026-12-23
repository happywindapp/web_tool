// Unit tests for Data Workbench batch 1 + 2 features (Format extras, JSONPath, TypeGen, Schema, TOML/ENV/JSONL/Query, SQL DDL/UPDATE/Formatter, CSV extras, Diff extras & TableCmp).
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
  "js/parsers/json-ast-transforms.js",
  "js/parsers/format-extras.js",
  "../one-editor/js/data/jsonpath-filter-expression.js",
  "../one-editor/js/data/jsonpath-subset-query.js",
  "js/parsers/markup-tolerant-parser.js",
  "js/parsers/csv-parser.js",
  "js/parsers/sql-formatter.js",
  "js/converters/value-model.js",
  "js/converters/table-shape.js",
  "js/converters/xml-value-mapper.js",
  "js/converters/output-writers.js",
  "js/converters/extra-formats.js",
  "js/converters/sql-ddl-writer.js",
  "js/converters/json-to-type-definitions.js",
  "../one-editor/js/extras/json-to-json-schema.js",
  "js/converters/convert-engine.js",
  "js/diff/myers-sequence-diff.js",
  "js/diff/json-structural-diff.js",
  "js/diff/diff-extras.js",
  "../one-editor/js/extras/table-compare-by-key-pure.js",
  "js/tabs/csv-grid-extras.js",
];

const code = FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { Detect, JsonTool, JsonAst, FormatExtras, JsonPath, MarkupTool, SqlFormat, Val, Convert, ExtraFormats, SqlExtra, TypeGen, JsonSchemaGen, SeqDiff, JsonDiff, DiffExtras, TableCmp, CsvExtras };";
const ctx = vm.createContext({ console });
vm.runInContext(code, ctx);
const { Detect, JsonTool, JsonAst, FormatExtras, JsonPath, MarkupTool, SqlFormat, Val, Convert, DiffExtras, SeqDiff, JsonDiff, TableCmp, CsvExtras } = ctx.M;
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("format extras: stripEmpty, redact JSON/XML, unescape JSON string", () => {
  const ast = JsonTool.parse('{"a":1,"b":null,"c":"","d":{"x":"","y":2}}').ast;
  const s = JsonAst.stripEmpty(ast);
  assert.equal(s.removed, 3);
  assert.equal(JsonTool.stringify(s.ast, ""), '{"a":1,"d":{"y":2}}');

  const pii = JsonTool.parse('{"user":"alice","email":"alice@demo.io","token":"abc123456","nested":{"phone":"0901234567"}}').ast;
  const r = FormatExtras.redactJson(pii);
  assert.equal(r.count, 3);
  const out = JSON.parse(JsonTool.stringify(r.ast, ""));
  assert.equal(out.user, "alice");
  assert.equal(out.email, "al***@demo.io");
  assert.equal(out.token, "ab***56");
  assert.equal(out.nested.phone, "09***67");

  const x = MarkupTool.build('<req token="secret123"><email>bob@test.com</email><id>1</id></req>', false);
  const rx = FormatExtras.redactMarkup(x.root);
  assert.equal(rx.count, 2);
  assert.match(MarkupTool.serialize(rx.root, "", false), /token="se\*\*\*23".*bo\*\*\*@test\.com/s);

  assert.equal(FormatExtras.unescapeJson('"{\\"a\\":1,\\"b\\":\\"hi\\"}"'), '{"a":1,"b":"hi"}');
  assert.equal(FormatExtras.unescapeJson('{\\"k\\":\\"v\\"}'), '{"k":"v"}');
});

test("format extras: JSONPath query & JSON Schema validation", () => {
  const ast = JsonTool.parse('{"orders":[{"id":1,"qty":5,"sku":"A"},{"id":2,"qty":1,"sku":"B"}]}').ast;
  const hits = JsonPath.query(ast, "$.orders[?(@.qty>2)].sku");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].node.v, "A");

  const schema = JSON.stringify({
    type: "object",
    required: ["id", "email"],
    additionalProperties: false,
    properties: { id: { type: "integer", minimum: 1 }, email: { type: "string", format: "email" } },
  });
  assert.equal(FormatExtras.validateSchema({ id: 10, email: "a@b.co" }, schema).valid, true);
  const bad = FormatExtras.validateSchema({ id: 0, email: "bad", extra: 1 }, schema);
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 3);
});

test("convert: TypeGen (Go/TS/C#/Java/C++), JSON Schema, SQL DDL & UPDATE, pickCols", () => {
  const sample = '[{"id":1,"name":"Alice","balance":125.5,"active":true,"created":"2026-10-28"}]';
  assert.match(Convert.run(sample, "json", "ts", { typeName: "Customer" }).out, /export interface Customer/);
  assert.match(Convert.run(sample, "json", "go", { typeName: "Customer" }).out, /type Customer struct/);
  assert.match(Convert.run(sample, "json", "cs", { typeName: "Customer" }).out, /public class Customer/);
  assert.match(Convert.run(sample, "json", "java", { typeName: "Customer" }).out, /public class Customer/);
  assert.match(Convert.run(sample, "json", "cpp", { typeName: "Customer" }).out, /struct Customer/);
  assert.match(Convert.run(sample, "json", "jsonschema").out, /"https:\/\/json-schema\.org\/draft\/2020-12\/schema"/);

  const ddl = Convert.run(sample, "json", "sqlddl", { table: "users", sqlDialect: "postgresql" }).out;
  assert.match(ddl, /CREATE TABLE users/);
  assert.match(ddl, /id BIGINT NOT NULL/);
  assert.match(ddl, /balance NUMERIC\(18,4\) NOT NULL/);
  assert.match(ddl, /created DATE NOT NULL/);

  const upd = Convert.run(sample, "json", "sqlupd", { table: "users", sqlDialect: "postgresql", sqlKey: "id" }).out;
  assert.match(upd, /UPDATE users SET name = 'Alice', balance = 125\.5, active = TRUE, created = '2026-10-28' WHERE id = 1;/);

  const picked = Convert.run(sample, "json", "csv", { pickCols: ["id", "name"] }).out;
  assert.equal(picked, "id,name\n1,Alice");
});

test("convert: TOML, .env, JSONL, Query String round-trip & detection", () => {
  const tomlIn = 'title = "Demo"\nport = 8080\n[db]\nhost = "localhost"\nports = [5432, 5433]\n[[workers]]\nname = "a"\n';
  assert.equal(Detect.data(tomlIn), "toml");
  const fromToml = Convert.run(tomlIn, "toml", "json", { indent: "" }).out;
  assert.equal(fromToml, '{"title":"Demo","port":8080,"db":{"host":"localhost","ports":[5432,5433]},"workers":[{"name":"a"}]}');
  const backToml = Convert.run(fromToml, "json", "toml").out;
  assert.match(backToml, /\[db\]/);
  assert.match(backToml, /\[\[workers\]\]/);

  const envIn = '# cfg\nAPP_ENV=prod\nPORT=8080\nDEBUG=false';
  assert.equal(Detect.data(envIn), "env");
  assert.equal(Convert.run(envIn, "env", "json", { indent: "" }).out, '{"APP_ENV":"prod","PORT":8080,"DEBUG":false}');
  assert.match(Convert.run('{"app":{"port":8080}}', "json", "env").out, /app_port=8080/);

  const jsonlIn = '{"a":1}\n{"a":2}';
  assert.equal(Detect.data(jsonlIn), "jsonl");
  assert.equal(Convert.run(jsonlIn, "jsonl", "json", { indent: "" }).out, '[{"a":1},{"a":2}]');
  assert.equal(Convert.run('[{"a":1},{"a":2}]', "json", "jsonl").out, '{"a":1}\n{"a":2}');

  const qsIn = "?symbol=VNM&qty=100&tags[]=a&tags[]=b&note=100%25+ok&raw=50%";
  assert.equal(Detect.data(qsIn), "query");
  assert.equal(Convert.run(qsIn, "query", "json", { indent: "" }).out, '{"symbol":"VNM","qty":100,"tags":["a","b"],"note":"100% ok","raw":"50%"}');
  assert.equal(Convert.run('{"symbol":"VNM","qty":100}', "json", "query").out, "symbol=VNM&qty=100");
});

test("sql formatter & detect", () => {
  const raw = "select o.id, o.qty from orders o inner join users u on u.id = o.uid where o.qty > 10 and u.active = 1 order by o.id desc;";
  assert.equal(Detect.code(raw), "sql");
  const pretty = SqlFormat.format(raw, "  ", true);
  assert.match(pretty, /^SELECT\n  o\.id,\n  o\.qty\nFROM orders o\nINNER JOIN users u/m);
  assert.match(SqlFormat.minify(pretty), /^select o\.id,\s*o\.qty from orders o/i);
});

test("csv extras: extended filters, stats, dedupe, trim, findReplace, transpose, history", () => {
  const rows = [["1", " Alice ", "100"], ["2", "Bob", ""], ["1", " Alice ", "100"], ["3", "Carol", "250"]];
  assert.equal(CsvExtras.matchOne({ op: "empty" }, ""), true);
  assert.equal(CsvExtras.matchOne({ op: "notempty" }, "x"), true);
  assert.equal(CsvExtras.matchOne({ op: "range", v: "50", v2: "200" }, "100"), true);
  assert.equal(CsvExtras.matchOne({ op: "range", v: "50", v2: "200" }, "250"), false);
  assert.equal(CsvExtras.matchOne({ op: "regex", v: "^a" }, "Alice"), true);

  const st = CsvExtras.colStats(rows, 2);
  same({ nonEmpty: st.nonEmpty, empty: st.empty, sum: st.sum, min: st.min, max: st.max }, { nonEmpty: 3, empty: 1, sum: 450, min: 100, max: 250 });

  assert.equal(CsvExtras.dedupe(rows, 0).dropped, 1);
  assert.equal(CsvExtras.trimAll([" id ", "name"], rows).changed, 3);
  assert.equal(CsvExtras.findReplace(rows, 1, "Alice", "Alicia").count, 2);
  const tr = CsvExtras.transpose(["k", "v"], [["a", "1"], ["b", "2"]]);
  same(tr, { head: ["k", "a", "b"], rows: [["v", "1", "2"]] });

  const h = CsvExtras.History(5);
  h.push({ head: ["a"], rows: [["1"]] });
  const prev = h.undo({ head: ["a"], rows: [["2"]] });
  same(prev.rows, [["1"]]);
  const next = h.redo(prev);
  same(next.rows, [["2"]]);
});

test("diff extras: ignoreKeys, array order/key, JSON Patch, Unified diff, line map & TableCmp", () => {
  const aAst = JsonTool.parse('{"ts":1,"items":[{"id":"B","v":2},{"id":"A","v":1}]}').ast;
  const bAst = JsonTool.parse('{"ts":999,"items":[{"id":"A","v":1},{"id":"B","v":3}]}').ast;
  const nA = DiffExtras.normalizeAst(aAst, { ignoreKeys: "ts", arrayKey: "id" });
  const nB = DiffExtras.normalizeAst(bAst, { ignoreKeys: "ts", arrayKey: "id" });
  const diffs = JsonDiff.compare(Val.fromAst(nA), Val.fromAst(nB));
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].path, "$.items[1].v");

  same(DiffExtras.toJsonPatch(diffs), [{ op: "replace", path: "/items/1/v", value: 3 }]);

  const linesA = JsonTool.stringify(nA, "  ").split("\n"), linesB = JsonTool.stringify(nB, "  ").split("\n");
  const mapB = DiffExtras.indexJsonLines(linesB);
  assert.ok(mapB.get("$.items[1].v") > 1);
  const ops = SeqDiff.diff(linesA, linesB);
  assert.match(DiffExtras.toUnified(linesA, linesB, ops), /^--- left\n\+\+\+ right\n@@/m);

  const cmp = TableCmp.compare({ cols: ["id", "qty"], rows: [["1", "10"], ["2", "20"]] }, { cols: ["id", "qty"], rows: [["1", "15"], ["3", "30"]] }, TableCmp.clean({ keys: ["id"] }));
  same(cmp.stats, { same: 0, diff: 1, left: 1, right: 1, pairs: 1, rowsL: 2, rowsR: 2, nullL: 0, nullR: 0, dupL: 0, dupR: 0 });
});
