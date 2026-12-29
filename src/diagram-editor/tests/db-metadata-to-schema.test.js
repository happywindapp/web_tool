// Run: node --test src/diagram-editor/tests/db-metadata-to-schema.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ""),
});
vm.runInContext([
  read("../one-editor/js/core/sql-ddl-tokenizer-pure.js"),
  read("../one-editor/js/core/sql-ddl-column-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-script-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-to-dbml-pure.js"),
  read("js/core/db-metadata-queries.js"),
  read("js/core/db-metadata-to-schema-pure.js"),
  read("js/core/fk-name-guess-pure.js"),
].join("\n;\n") + "\n;Object.assign(globalThis, { SqlDdlScript, SqlDdlToDbml, DbMetaQueries, DbMetaToSchema, FkGuess });", ctx);
const { SqlDdlScript, SqlDdlToDbml, DbMetaQueries, DbMetaToSchema, FkGuess } = ctx;

// Same fake schema represented as DDL and as 13-column catalog metadata rows.
const FAKE_DDL = `
CREATE TABLE core.users (
  id int PRIMARY KEY,
  email varchar(120) NOT NULL UNIQUE
);
CREATE TABLE sales.users (
  id int PRIMARY KEY,
  code varchar(20) NOT NULL
);
CREATE TABLE sales.orders (
  id int PRIMARY KEY,
  tenant_id int NOT NULL,
  user_id int NOT NULL,
  status varchar(20) DEFAULT 'pending',
  FOREIGN KEY (tenant_id, user_id) REFERENCES sales.users (id, id)
);
`;

const row = (total, kind, schema, table, ord, item = "", type = "", nullable = "", def = "", rs = "", rt = "", ri = "", extra = "") =>
  [total, kind, schema, table, ord, item, type, nullable, def, rs, rt, ri, extra];

function buildSampleRows() {
  const r = [
    row(0, "table", "core", "users", 0, "", "", "", "", "", "", "", "Core accounts"),
    row(0, "column", "core", "users", 1, "id", "int", "0"),
    row(0, "column", "core", "users", 2, "email", "varchar(120)", "0", "NULL", "NULL", "<null>", "[NULL]", "note=Login email"),
    row(0, "pk", "core", "users", 1, "pk_core_users", "id"),
    row(0, "unique", "core", "users", 1, "uq_core_users_email", "email"),
    row(0, "table", "sales", "users", 0),
    row(0, "column", "sales", "users", 1, "id", "int", "0"),
    row(0, "column", "sales", "users", 2, "code", "varchar(20)", "0"),
    row(0, "pk", "sales", "users", 1, "pk_sales_users", "id"),
    row(0, "table", "sales", "orders", 0),
    row(0, "column", "sales", "orders", 1, "id", "int", "0"),
    row(0, "column", "sales", "orders", 2, "tenant_id", "int", "0"),
    row(0, "column", "sales", "orders", 3, "user_id", "int", "0"),
    row(0, "column", "sales", "orders", 4, "status", "varchar(20)", "1", "'pending'::character varying"),
    row(0, "pk", "sales", "orders", 1, "pk_orders", "id"),
    // Intentionally out of ordinal order to test multi-column FK sorting!
    row(0, "fk", "sales", "orders", 2, "fk_orders_user", "user_id", "", "", "sales", "users", "id", "onDelete=cascade"),
    row(0, "fk", "sales", "orders", 1, "fk_orders_user", "tenant_id", "", "", "sales", "users", "id", "onDelete=cascade"),
  ];
  return r.map(cells => [r.length, ...cells.slice(1)]);
}

const toTsv = (rows, withHdr = true) =>
  (withHdr ? [DbMetaQueries.COLS.join("\t")] : []).concat(rows.map(r => r.join("\t"))).join("\n");
const toCsv = rows =>
  [DbMetaQueries.COLS.join(","), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\n");
const toMd = rows =>
  [
    "| " + DbMetaQueries.COLS.join(" | ") + " |",
    "| " + DbMetaQueries.COLS.map(() => "---").join(" | ") + " |",
    ...rows.map(r => "| " + r.join(" | ") + " |"),
  ].join("\n");

test("db-meta: DDL and metadata produce equivalent DBML model with multi-schema and ordered composite FK", () => {
  const fromDdl = SqlDdlScript.parse(FAKE_DDL);
  const fromMeta = DbMetaToSchema.parse(toTsv(buildSampleRows(), true));

  assert.equal(fromMeta.tables.length, fromDdl.tables.length);
  assert.deepEqual(
    fromMeta.tables.map(t => `${t.schema}.${t.name}:${t.cols.map(c => c.name).join(",")}`).sort(),
    fromDdl.tables.map(t => `${t.schema}.${t.name}:${t.cols.map(c => c.name).join(",")}`).sort()
  );
  // Multi-column FK keeps ordinal order (tenant_id, user_id)
  assert.deepEqual([...fromMeta.fks[0].fromCols], ["tenant_id", "user_id"]);
  assert.equal(fromMeta.fks[0].toSchema, "sales");
  assert.equal(fromMeta.fks[0].onDelete, "cascade");

  const dbmlMeta = SqlDdlToDbml.write(fromMeta).text;
  assert.match(dbmlMeta, /Table core\.users \{/);
  assert.match(dbmlMeta, /Table sales\.users \{/);
  assert.match(dbmlMeta, /Ref: sales\.orders\.\(tenant_id, user_id\) > sales\.users\.\(id, id\) \[delete: cascade\]/);
});

test("db-meta: parses TSV (no header), CSV, Markdown table, and JSON array identically", () => {
  const rows = buildSampleRows();
  const sTsv = DbMetaToSchema.parse(toTsv(rows, false));
  const sCsv = DbMetaToSchema.parse(toCsv(rows));
  const sMd = DbMetaToSchema.parse(toMd(rows));
  const sJson = DbMetaToSchema.parse(JSON.stringify(rows.map(r => Object.fromEntries(DbMetaQueries.COLS.map((c, i) => [c, r[i]])))));
  for (const s of [sTsv, sCsv, sMd, sJson]) {
    assert.equal(s.tables.length, 3);
    assert.equal(s.fks.length, 1);
    assert.equal(s.tables.find(t => t.schema === "core").cols[1].note, "Login email");
  }
});

test("db-meta: rejects truncated rows, missing columns, and wrong pasted table", () => {
  const rows = buildSampleRows();
  assert.throws(() => DbMetaToSchema.parse(toTsv(rows.slice(0, 5), true)), /5\/17/);
  assert.throws(() => DbMetaToSchema.parse("total\tkind\n1\ttable"), /Thiếu cột/);
  assert.throws(() => DbMetaToSchema.parse(toTsv([row(1, "customer_row", "s", "t", 1)], false)), /kind không hợp lệ/);
});

test("db-meta: SQL Server byte-length helper converts nvarchar and -1 max properly", () => {
  assert.equal(DbMetaToSchema.normalizeMssqlType("nvarchar", 100, 0, 0), "nvarchar(50)");
  assert.equal(DbMetaToSchema.normalizeMssqlType("nvarchar", -1, 0, 0), "nvarchar(max)");
  assert.equal(DbMetaToSchema.normalizeMssqlType("varchar", 40, 0, 0), "varchar(40)");
  assert.equal(DbMetaToSchema.normalizeMssqlType("decimal", 9, 18, 2), "decimal(18,2)");
});

test("db-meta: handles 500 tables x 30 columns (15,500 rows) swiftly", () => {
  const rows = [], total = 500 * 31;
  for (let i = 0; i < 500; i++) {
    rows.push(row(total, "table", "public", `tbl_${i}`, 0));
    for (let j = 1; j <= 30; j++) rows.push(row(total, "column", "public", `tbl_${i}`, j, `col_${j}`, "int", "1"));
  }
  const t0 = performance.now();
  const s = DbMetaToSchema.parse(toTsv(rows, true));
  const ms = performance.now() - t0;
  assert.equal(s.tables.length, 500);
  assert.equal(s.tables[0].cols.length, 30);
  assert.ok(ms < 1500, `too slow: ${ms.toFixed(0)}ms`);
});

test("db-meta-queries: escapes schema filter quotes safely across all 3 dialects", () => {
  for (const d of DbMetaQueries.DIALECTS) {
    const sql = DbMetaQueries.build(d, "public, app's");
    assert.match(sql, /COUNT\(\*\) OVER \(\)/);
    assert.match(sql, /'app''s'/);
  }
  assert.match(DbMetaQueries.build("mysql", "db\\name"), /'db\\\\name'/);
});

test("fk-guess: suggests unambiguous singular/PascalCase FK and skips ambiguous matches", () => {
  const schema = SqlDdlScript.parse(`
    CREATE TABLE customers (id int PRIMARY KEY);
    CREATE TABLE categories (id int PRIMARY KEY);
    CREATE TABLE core.users (id int PRIMARY KEY);
    CREATE TABLE sales.users (id int PRIMARY KEY);
    CREATE TABLE invoices (
      id int PRIMARY KEY,
      customer_id int,
      categoryId int,
      user_id int,
      bad_type_customer_id varchar(20)
    );
  `);
  const list = FkGuess.suggest(schema);
  assert.deepEqual(
    [...list.map(x => `${x.fromCol}->${x.toTable}.${x.toCol}`)].sort(),
    ["categoryId->categories.id", "customer_id->customers.id"]
  );
  const appended = FkGuess.appendToDbml("Table a { id int }", list, schema.tables);
  assert.match(appended, /\/\/ đoán theo tên cột/);
});
