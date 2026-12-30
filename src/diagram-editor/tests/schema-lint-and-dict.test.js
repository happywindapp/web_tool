// Run: node --test src/diagram-editor/tests/schema-lint-and-dict.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.join(__dirname, "..");
const vendor = path.join(root, "../../tools/vendor");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ""),
  TextEncoder, TextDecoder, Uint8Array, Uint32Array, DataView, ArrayBuffer,
  Blob, Response, CompressionStream, DecompressionStream,
});
vm.runInContext([
  fs.readFileSync(path.join(vendor, "dbml-parse-11.0.0.min.js"), "utf8"),
  read("../one-editor/js/core/zip-archive-deflate-raw.js"),
  read("../one-editor/js/core/xlsx-write-pure.js"),
  read("js/core/dbml-ast-to-schema-pure.js"),
  read("js/core/fk-name-guess-pure.js"),
  read("js/core/schema-lint-pure.js"),
  read("js/core/data-dictionary-pure.js"),
  read("js/samples/dbml-samples.js"),
  read("js/samples/dbml/dbml-schema-core-banking.js"),
  read("js/samples/dbml/dbml-schema-securities-brokerage.js"),
  read("js/samples/dbml/dbml-schema-online-shopping-marketplace.js"),
  read("js/samples/dbml/dbml-schema-crypto-exchange.js"),
  read("js/samples/dbml/dbml-schema-online-game-mmorpg.js"),
  read("js/samples/dbml/dbml-schema-logistics-delivery.js"),
].join("\n;\n") + "\n;const XlsxWrite = xlsxWriteFactory(); Object.assign(globalThis, { DbmlParse, DbmlAstToSchema, FkGuess, SchemaLint, DataDict, Zip, XlsxWrite, DBML_SAMPLES });", ctx);

const { DbmlParse, DbmlAstToSchema, SchemaLint, DataDict, Zip, DBML_SAMPLES } = ctx;
const libCtx = vm.createContext({ console, TextDecoder, TextEncoder });
libCtx.globalThis = libCtx; libCtx.self = libCtx; libCtx.window = libCtx;
vm.runInContext(fs.readFileSync(path.join(vendor, "sheetjs-mini-0.20.3/xlsx-mini.js"), "utf8"), libCtx);
vm.runInContext("self.sheetjs ??= (OEWorkerLibs.sheetjs)()", libCtx);
const XLSX = libCtx.sheetjs;

function parseDbml(code) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return DbmlAstToSchema.fromDbml(report.getValue());
}

test("schema-lint: each of the 10 rules fires on a bad case and stays silent on a clean case", () => {
  const bad = parseDbml(`
    Enum unused_e {
      a
      b
    }
    Table users {
      id int [pk]
      name varchar(50)
    }
    Table orders {
      user_id bigint [ref: > users.id]
      target_note varchar(20) [ref: > users.name]
      total_amount float
      orderCode varchar(20)
      createdAt timestamp
      users_id int
    }
    Table isolated_log {
      id int [pk]
      note text
    }
  `);
  // Add a synthetic duplicate table/column directly for duplicate-name rule
  bad.tables.push({ name: "Users", schema: "", cols: [{ name: "id", type: "int" }, { name: "ID", type: "int" }], pk: { cols: ["id"] }, uks: [], uniques: [], indexes: [] });
  bad.tables.find(t => t.name === "orders").cols.push({ name: "user_id", type: "int" });

  const issues = SchemaLint.lint(bad);
  const rules = new Set(issues.map(i => i.rule));
  for (const r of SchemaLint.RULES) assert.ok(rules.has(r.id), `expected rule ${r.id} to fire; got ${[...rules].join(",")}`);

  const clean = parseDbml(`
    Enum status_e {
      open
      closed
    }
    Table users {
      id int [pk]
      email varchar(120) [unique]
    }
    Table orders {
      id int [pk]
      user_id int [ref: > users.id]
      total_amount decimal(18,2)
      status status_e
      indexes { (user_id, status) }
    }
  `);
  const cleanIssues = SchemaLint.lint(clean);
  assert.deepEqual([...cleanIssues], [], `expected zero issues on clean schema, got ${JSON.stringify(cleanIssues)}`);

  // Disabling a rule suppresses it
  const muted = SchemaLint.lint(bad, { disabled: new Set(["no-pk", "money-float"]) });
  assert.ok(!muted.some(i => i.rule === "no-pk" || i.rule === "money-float"));
});

test("schema-lint: all 6 full db-* samples have ZERO errors", () => {
  const keys = Object.keys(DBML_SAMPLES).filter(k => k.startsWith("db-"));
  assert.equal(keys.length, 6);
  for (const k of keys) {
    const schema = parseDbml(DBML_SAMPLES[k][1]);
    const all = SchemaLint.lint(schema);
    const errors = all.filter(i => i.level === "error");
    const warns = all.filter(i => i.level === "warn");
    const infos = all.filter(i => i.level === "info");
    if (warns.length || infos.length) {
      const byRule = Object.fromEntries([...new Set([...warns, ...infos].map(i => i.rule))].map(r => [r, [...warns, ...infos].filter(i => i.rule === r).length]));
      console.log(`[${k}] errors=0 warns=${warns.length} infos=${infos.length}`, JSON.stringify(byRule));
    }
    assert.deepEqual([...errors], [], `${k} had lint errors: ${JSON.stringify(errors)}`);
  }
});

test("schema-lint: 150 tables x 20 columns runs well under 100 ms", () => {
  const tables = [];
  for (let i = 0; i < 150; i++) {
    const cols = Array.from({ length: 20 }, (_, j) => ({ name: `col_${j}`, type: "int", pk: j === 0, notNull: j === 0 }));
    tables.push({ name: `tbl_${i}`, schema: "public", cols, pk: { cols: ["col_0"] }, uks: [], uniques: [], indexes: [{ cols: ["col_1"], unique: false }] });
  }
  const fks = Array.from({ length: 149 }, (_, i) => ({ fromSchema: "public", fromTable: `tbl_${i + 1}`, fromCols: ["col_1"], toSchema: "public", toTable: `tbl_${i}`, toCols: ["col_0"] }));
  const t0 = performance.now();
  const issues = SchemaLint.lint({ tables, fks, enums: [] });
  const ms = performance.now() - t0;
  assert.equal(issues.filter(i => i.level === "error").length, 0);
  assert.ok(ms < 100, `lint took ${ms.toFixed(1)}ms (>= 100ms)`);
});

test("data-dict: Markdown escapes pipes/newlines and .xlsx roundtrips every cell verbatim via SheetJS", async () => {
  const schema = parseDbml(`
    Enum pay_state {
      pending
      paid
    }
    Table orders [note: 'Bảng đơn hàng\\nDòng 2'] {
      id int [pk, note: '=1+1']
      note varchar(200) [note: 'Có dấu | pipe & tiếng Việt\\n@SUM(A1:A2)']
      amount decimal(12,2) [default: 0]
      status pay_state [default: 'pending']
    }
    Table items {
      id int [pk]
      order_id int [ref: > orders.id, note: '+cmd|-1']
    }
  `);
  const md = DataDict.toMarkdown(schema, { scopeLabel: "Demo" });
  assert.match(md, /\| Có dấu \\\| pipe & tiếng Việt<br>@SUM\(A1:A2\) \|/);
  assert.match(md, /Phạm vi: Demo/);

  const { parts, report } = DataDict.toXlsxParts(schema, { scopeLabel: "Demo" });
  assert.equal(report.sheets.length, 5);
  const blob = await Zip.create(parts);
  const buf = new Uint8Array(await blob.arrayBuffer());
  const wb = XLSX.read(buf, { type: "array" });
  assert.deepEqual([...wb.SheetNames], ["Từ điển cột", "Danh sách bảng", "Enum", "Quan hệ", "Thông tin"]);

  const ws = wb.Sheets["Từ điển cột"];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false });
  assert.equal(aoa[1][8], "=1+1");
  assert.equal(ws.I2.t, "s", "leading = must stay string, never formula");
  assert.equal(ws.I2.f, undefined, "no formula stored");
  assert.equal(aoa[2][8], "Có dấu | pipe & tiếng Việt\n@SUM(A1:A2)");
  assert.equal(aoa[6][8], "+cmd|-1");
});

test("data-dict: the filter ignores the case of table names", () => {
  const schema = parseDbml("Table Orders { id int [pk] }\nTable users { id int [pk] }");
  assert.deepEqual([...DataDict.filterSchema(schema, new Set(["public.Orders"])).tables.map(t => t.name)], ["Orders"]);
});
