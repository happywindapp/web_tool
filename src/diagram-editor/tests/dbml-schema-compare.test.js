// Run: node --test src/diagram-editor/tests/dbml-schema-compare.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vendor = path.join(root, "../../tools/vendor");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ""),
});
vm.runInContext([
  fs.readFileSync(path.join(vendor, "dbml-parse-11.0.0.min.js"), "utf8"),
  read("../one-editor/js/core/sql-token-stream-pure.js"),
  read("../one-editor/js/core/sql-ddl-tokenizer-pure.js"),
  read("../one-editor/js/core/sql-ddl-column-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-script-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-to-dbml-pure.js"),
  read("../one-editor/js/core/schema-type-normalize-pure.js"),
  read("../one-editor/js/core/sql-schema-read-pure.js"),
  read("../one-editor/js/core/schema-diff-pure.js"),
  read("js/core/dbml-sql-converter.js"),
  read("js/core/alter-type-map-pure.js"),
  read("js/core/dbml-ast-to-schema-pure.js"),
  read("js/engines/dbml-schema-to-dot.js"),
  read("js/samples/dbml-samples.js"),
  read("js/samples/dbml/dbml-schema-core-banking.js"),
  read("js/samples/dbml/dbml-schema-securities-brokerage.js"),
  read("js/samples/dbml/dbml-schema-online-shopping-marketplace.js"),
  read("js/samples/dbml/dbml-schema-crypto-exchange.js"),
  read("js/samples/dbml/dbml-schema-online-game-mmorpg.js"),
  read("js/samples/dbml/dbml-schema-logistics-delivery.js"),
].join("\n;\n") + "\n;Object.assign(globalThis, { DbmlParse, DbmlSql, DbmlAstToSchema, DbmlToDot, SchemaRead, SchemaDiff, DBML_SAMPLES });", ctx);
const { DbmlParse, DbmlSql, DbmlAstToSchema, DbmlToDot, SchemaDiff, DBML_SAMPLES } = ctx;

function parseDbml(code) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return report.getValue();
}

test("schema-compare: all 6 full db-* samples diff against themselves with 0 differences", () => {
  const keys = Object.keys(DBML_SAMPLES).filter(k => k.startsWith("db-"));
  assert.equal(keys.length, 6);
  for (const k of keys) {
    const db = parseDbml(DBML_SAMPLES[k][1]);
    const again = parseDbml(DBML_SAMPLES[k][1].replace(/[ \t]+$/gm, "") + "\n// parsed a second time\n");
    const diff = SchemaDiff.compare(DbmlAstToSchema.toModel(db, "pg"), DbmlAstToSchema.toModel(again, "pg"));
    assert.equal(diff.stats.add, 0, `${k} add`);
    assert.equal(diff.stats.drop, 0, `${k} drop`);
    assert.equal(diff.stats.change, 0, `${k} change`);
    assert.equal(diff.tables.length, 0, `${k} tables`);
  }
});

test("schema-compare: DBML -> SQL -> DBML roundtrip on shop schema preserves tables and columns", () => {
  const db = parseDbml(DBML_SAMPLES.shop[1]);
  for (const dialect of ["postgres", "mysql", "mssql"]) {
    const sql = DbmlSql.toSql(db, dialect);
    const db2 = parseDbml(DbmlSql.fromSql(sql));
    const normD = dialect === "mssql" ? "tsql" : "pg";
    const diff = SchemaDiff.compare(
      DbmlAstToSchema.toModel(db, normD, true),
      DbmlAstToSchema.toModel(db2, normD, true)
    );
    assert.equal(diff.stats.add, 0, `${dialect} add`);
    assert.equal(diff.stats.drop, 0, `${dialect} drop`);
  }
});

test("schema-compare: SSMS and pg_dump DDL of the same fake table give 0 differences (cross=true)", () => {
  const ssms = `
    CREATE TABLE dbo.orders (
      id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
      code NVARCHAR(40) NOT NULL,
      amount DECIMAL(18, 2) NOT NULL DEFAULT ((0)),
      created_at DATETIME2 NOT NULL DEFAULT (getdate())
    );
  `;
  const pg = `
    CREATE TABLE public.orders (
      created_at timestamp without time zone DEFAULT now() NOT NULL,
      amount numeric(18,2) DEFAULT '0'::numeric NOT NULL,
      code varchar(40) NOT NULL,
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY
    );
  `;
  const diff = SchemaDiff.compare(
    DbmlAstToSchema.sqlToModel(ssms, "tsql", true),
    DbmlAstToSchema.sqlToModel(pg, "pg", true)
  );
  assert.equal(diff.stats.add, 0);
  assert.equal(diff.stats.drop, 0);
  assert.equal(diff.stats.change, 0, JSON.stringify(diff.tables, null, 2));
});

test("schema-compare: 500 tables x 30 columns compares in under 200 ms", () => {
  const makeModel = bump => {
    const tables = [];
    for (let i = 0; i < 500; i++) {
      const cols = [];
      for (let j = 0; j < 30; j++) {
        const type = i === 12 && j === 5 && bump ? "bigint" : "int";
        cols.push({ name: `col_${j}`, type, notNull: j === 0, pk: j === 0, uk: false, fk: false });
      }
      tables.push({ name: `tbl_${i}`, schema: "public", cols, pk: { name: "", cols: ["col_0"] }, uks: [], uniques: [], indexes: [] });
    }
    return { tables, fks: [], enums: [], skipped: [] };
  };
  const mA = ctx.SchemaRead.model({ source: "raw", raw: makeModel(false) }, "pg");
  const mB = ctx.SchemaRead.model({ source: "raw", raw: makeModel(true) }, "pg");
  const t0 = performance.now();
  const diff = SchemaDiff.compare(mA, mB);
  const ms = performance.now() - t0;
  assert.equal(diff.stats.change, 1);
  assert.ok(ms < 200, `compare took ${ms.toFixed(1)}ms (>= 200ms)`);
});

test("dbml-to-dot: diff mode renders +, -, ~ symbols, colors, legend, and diffOnly filter", () => {
  const dbOld = parseDbml(`
    Table users {
      id int [pk]
      name varchar(50)
      old_col text
    }
    Table legacy_log {
      id int [pk]
    }
    Table unchanged {
      id int [pk]
    }
  `);
  const dbNew = parseDbml(`
    Table users {
      id int [pk]
      name varchar(120)
      email varchar(100) [not null]
    }
    Table invoices {
      id int [pk]
      user_id int [ref: > users.id]
    }
    Table unchanged {
      id int [pk]
    }
  `);
  const diff = SchemaDiff.compare(DbmlAstToSchema.toModel(dbOld, "pg"), DbmlAstToSchema.toModel(dbNew, "pg"));
  const dotAll = DbmlToDot.build(dbNew, { diff });
  assert.ok(dotAll.includes("+ invoices") || dotAll.includes("+ </B>") || dotAll.includes("BGCOLOR=\"#15803d\""));
  assert.ok(dotAll.includes("BGCOLOR=\"#b91c1c\""));
  assert.ok(dotAll.includes("BGCOLOR=\"#b45309\""));
  assert.ok(dotAll.includes("varchar(50) → varchar(120)"));
  assert.ok(dotAll.includes("old_col"));
  assert.ok(dotAll.includes("legacy_log"));
  assert.ok(dotAll.includes("unchanged"));
  assert.ok(dotAll.includes("cluster_diff_legend"));

  const dotOnly = DbmlToDot.build(dbNew, { diff, diffOnly: true });
  assert.ok(dotOnly.includes("invoices"));
  assert.ok(dotOnly.includes("legacy_log"));
  assert.ok(!dotOnly.includes("unchanged"));
});

const M = code => DbmlAstToSchema.toModel(parseDbml(code), "pg");

test("dbml-to-dot: turned round, tables and columns that are not in the open schema are still drawn, the others once", () => {
  const db = parseDbml("Table users { id int [pk]\n  email text }\nTable fresh { id int [pk]\n  u int [ref: > users.id] }");
  const old = M("Table users { id int [pk]\n  old_col text }\nTable legacy { id int [pk]\n  u int [ref: > users.id] }"), now = DbmlAstToSchema.toModel(db, "pg");
  for (const [diff, legacy, fresh, oldCol, email] of [[SchemaDiff.compare(old, now), "− ", "+ ", "− ", "+ "], [SchemaDiff.compare(now, old), "+ ", "− ", "+ ", "− "]]) {
    const dot = DbmlToDot.build(db, { diff }), count = s => dot.split(s).length - 1;
    for (const s of [`<B>${legacy}legacy</B>`, `<B>${fresh}fresh</B>`, `>${oldCol}old_col<`, `>${email}email<`]) assert.equal(count(s), 1, s);
    assert.ok(DbmlToDot.visibleTables(db, "near:1:public.users", diff).has("public.legacy"));
  }
});

test("schema-compare: dialect is read from the script, not from IDENTITY or [] alone", () => {
  const { detectDialect } = DbmlAstToSchema;
  assert.equal(detectDialect("CREATE TABLE t (id integer GENERATED ALWAYS AS IDENTITY, tags text[], flags bit(3));"), "pg");
  assert.equal(detectDialect("CREATE TABLE [dbo].[t] ([id] int IDENTITY(1,1));"), "tsql");
  assert.equal(detectDialect("CREATE TABLE `t` (`id` int AUTO_INCREMENT) ENGINE=InnoDB;"), "mysql");
});

test("schema-compare: int(11), serial, MySQL enum and case of names make no false difference", () => {
  const my = DbmlAstToSchema.sqlToModel("CREATE TABLE `Users` (`id` int(11) NOT NULL AUTO_INCREMENT, `mood` enum('ok','bad'), PRIMARY KEY (`id`));", "auto");
  const db = parseDbml("Enum mood { ok\n  bad }\nTable Users { id int [pk, increment]\n  mood mood }"), diff = SchemaDiff.compare(my, DbmlAstToSchema.toModel(db, "pg", false, my.dialect));
  assert.equal(my.dialect, "mysql");
  assert.deepEqual([diff.tables.length, diff.enums.length], [0, 0], JSON.stringify(diff.tables.map(t => [t.cols.map(c => c.changes), t.keys.map(k => k.text)])));
  assert.equal(SchemaDiff.compare(M("Table a { id serial [pk] }"), M("Table a { id int [pk, increment] }")).tables.length, 0);
});

test("schema-compare: many-to-many is a junction table, as in the SQL export", () => {
  const code = "Table a { id int [pk] }\nTable b { id int [pk] }\nRef: a.id <> b.id", m = M(code);
  assert.deepEqual([...m.tables.map(t => [t.name, t.fks.length].join(":"))], ["a:0", "b:0", "a_b:2"]);
  const sql = DbmlAstToSchema.sqlToModel(DbmlSql.toSql(parseDbml(code), "postgres"), "pg");
  assert.equal(SchemaDiff.compare(sql, m).tables.length, 0);
});

test("schema-compare: broken SQL is refused with its line, unread statements are listed", () => {
  assert.throws(() => DbmlAstToSchema.sqlToModel("CREATE TABLE a (id int);\n\nCREATE TABLE b (\n  id int,\nCREATE TABLE c (id int);"), e => e.line === 3 && /\bb\b/.test(e.message));
  assert.throws(() => DbmlAstToSchema.sqlToModel("CREATE TABLE a (id int,\n  x text DEFAULT 'abc);"), e => e.line === 2);
  assert.throws(() => DbmlAstToSchema.sqlToModel("ALTER TABLE a ADD x int;"), e => e.message.length > 10 && !/^empty$/.test(e.message));
  assert.ok(DbmlAstToSchema.sqlToModel("CREATE TABLE a (id int);\nDROP INDEX ix_a;").skipped.length > 0);
});
