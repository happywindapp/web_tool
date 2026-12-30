// Run: node --test src/diagram-editor/tests/alter-script-roundtrip.test.js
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
  read("../one-editor/js/core/sql-token-stream-pure.js"),
  read("../one-editor/js/core/sql-ddl-tokenizer-pure.js"),
  read("../one-editor/js/core/sql-ddl-column-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-script-parser-pure.js"),
  read("../one-editor/js/core/schema-type-normalize-pure.js"),
  read("../one-editor/js/core/sql-schema-read-pure.js"),
  read("../one-editor/js/core/schema-diff-pure.js"),
  read("../one-editor/js/core/schema-alter-script-pure.js"),
  read("js/core/alter-type-map-pure.js"),
  read("js/core/alter-script-wrap-pure.js"),
  fs.readFileSync(path.join(root, "../../tools/vendor/dbml-parse-11.0.0.min.js"), "utf8"),
  read("js/core/dbml-ast-to-schema-pure.js"),
].join("\n;\n") + "\n;Object.assign(globalThis, { SqlDdlScript, SchemaRead, SchemaDiff, SchemaAlter, AlterScriptWrap, AlterTypeMap, DbmlParse, DbmlAstToSchema });", ctx);
const { SqlDdlScript, SchemaRead, SchemaDiff, AlterScriptWrap, AlterTypeMap, DbmlParse, DbmlAstToSchema } = ctx;

function dbml(code, against) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return DbmlAstToSchema.toModel(report.getValue(), "pg", against === "tsql", against);
}
const script = (from, to, d) => AlterScriptWrap.format(SchemaDiff.compare(from, to), d).text;

const parseModel = (sql, dialect) => SchemaRead.model({ source: "raw", raw: SqlDdlScript.parse(sql) }, dialect, false);

// Deterministic PRNG (mulberry32) for repeatable seeded schema pairs.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function genSchema(seed, dialect) {
  const r = rng(seed), types = dialect === "pg"
    ? ["integer", "bigint", "varchar(40)", "varchar(120)", "numeric(12,2)", "boolean", "text"]
    : dialect === "mysql"
      ? ["int", "bigint", "varchar(40)", "varchar(120)", "decimal(12,2)", "text"]
      : ["int", "bigint", "nvarchar(40)", "nvarchar(120)", "decimal(12,2)", "bit"];
  const tables = [];
  const count = 3 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const tName = `tbl_${i}`, cols = [`id ${dialect === "pg" ? "integer" : "int"} NOT NULL PRIMARY KEY`];
    const nCols = 2 + Math.floor(r() * 4);
    for (let j = 1; j <= nCols; j++) {
      if (r() < 0.15) continue;
      const typ = types[Math.floor(r() * types.length)];
      const nn = r() < 0.5 ? " NOT NULL" : " NULL";
      const def = r() < 0.3 && /^(?:int|integer|bigint)$/.test(typ) ? " DEFAULT 0" : "";
      cols.push(`col_${j} ${typ}${nn}${def}`);
    }
    tables.push(`CREATE TABLE ${tName} (\n  ${cols.join(",\n  ")}\n);`);
  }
  return tables.join("\n\n");
}

// Strip SQL comments/transaction wrappers and rewrite T-SQL dynamic default drop/add for the static DDL parser in tests only.
function liveBody(script) {
  return script
    .replace(/DECLARE @df\d+[\s\S]*?OBJECT_ID\(N'([^']+)'\)\s+AND\s+c\.name\s*=\s*N'([^']+)'\);\s*\nIF @df\d+ IS NOT NULL EXEC\([^)]+\);/g, "ALTER TABLE $1 ALTER COLUMN $2 DROP DEFAULT;")
    .replace(/ALTER TABLE ([^\n]+?) ADD DEFAULT ([^\n]+?) FOR ([^\n;]+);/g, "ALTER TABLE $1 ALTER COLUMN $3 SET DEFAULT $2;")
    .split("\n")
    .filter(l => !/^\s*--/.test(l) && !/^\s*(?:BEGIN(?:\s+TRAN)?|ROLLBACK(?:\s+TRAN)?|GO|IF @@.*|SET (?:XACT_ABORT|NOEXEC) \w+)\s*;?\s*$/i.test(l))
    .join("\n")
    .trim();
}

test("alter-script: wraps PG/MSSQL with ROLLBACK, omits transaction on MySQL, keeps drops commented", () => {
  const oldSql = `
    CREATE TABLE users (id int NOT NULL PRIMARY KEY, name varchar(100) NULL, old_col varchar(20) NULL);
    CREATE TABLE dropped_tbl (id int NOT NULL PRIMARY KEY);
  `;
  const newSql = `
    CREATE TABLE users (id int NOT NULL PRIMARY KEY, name varchar(50) NULL, must_fill varchar(20) NOT NULL);
    CREATE TABLE new_tbl (id int NOT NULL PRIMARY KEY, user_id int NOT NULL, FOREIGN KEY (user_id) REFERENCES users (id));
  `;

  for (const d of ["pg", "tsql", "mysql"]) {
    const a = parseModel(oldSql, d === "mysql" ? "tsql" : d);
    const b = parseModel(newSql, d === "mysql" ? "tsql" : d);
    const diff = SchemaDiff.compare(a, b);
    const { text, made } = AlterScriptWrap.format(diff, d, { fromName: "v1", toName: "v2" });

    assert.match(text, /Bản nháp, đọc lại trước khi chạy/);
    assert.ok(!/an toàn/i.test(text), `${d} must never say 'an toàn'`);
    assert.ok(made.held.some(h => /DROP TABLE/i.test(h)), `${d} must hold DROP TABLE`);
    assert.ok(made.held.some(h => /DROP COLUMN/i.test(h)), `${d} must hold DROP COLUMN`);
    // Live body must have zero uncommented DROP statements
    assert.ok(!/\bDROP\s+(?:TABLE|COLUMN|CONSTRAINT|FOREIGN KEY|INDEX)\b/i.test(liveBody(text)), `${d} leaked DROP into live SQL:\n${liveBody(text)}`);
    // 3-step NOT NULL without DEFAULT
    assert.match(text, /TODO: UPDATE/);
    // Narrowing warning
    assert.match(text, /Có thể mất dữ liệu|⚠/);

    if (d === "pg") {
      assert.match(text, /^BEGIN;/m);
      assert.match(text, /^ROLLBACK;/m);
      assert.match(text, /^-- COMMIT;/m);
    } else if (d === "tsql") {
      assert.match(text, /^BEGIN TRAN;/m);
      assert.match(text, /^ROLLBACK TRAN;/m);
      assert.match(text, /^-- COMMIT TRAN;/m);
    } else {
      assert.ok(!/^BEGIN\b/m.test(text), "MySQL must not wrap DDL in BEGIN");
      assert.ok(!/^ROLLBACK\b/m.test(text), "MySQL must not wrap DDL in ROLLBACK");
      assert.match(text, /MySQL tự commit/);
    }
  }
});

test("alter-script: SQL Server default change looks up sys.default_constraints", () => {
  const a = parseModel("CREATE TABLE orders (id int NOT NULL PRIMARY KEY, status varchar(20) DEFAULT 'new');", "tsql");
  const b = parseModel("CREATE TABLE orders (id int NOT NULL PRIMARY KEY, status varchar(20) DEFAULT 'open');", "tsql");
  const { text } = AlterScriptWrap.format(SchemaDiff.compare(a, b), "tsql");
  assert.match(text, /sys\.default_constraints/);
});

test("alter-script: seeded random roundtrip parses cleanly via SqlDdlScript and leaves only held items (3 dialects, both ways)", () => {
  for (const dialect of ["pg", "tsql", "mysql"]) {
    const normD = dialect === "mysql" ? "tsql" : dialect;
    for (let seed = 1; seed <= 8; seed++) {
      const sqlA = genSchema(seed * 101 + 1, dialect);
      const sqlB = genSchema(seed * 101 + 2, dialect);
      for (const [fromSql, toSql] of [[sqlA, sqlB], [sqlB, sqlA]]) {
        const mA = parseModel(fromSql, normD);
        const mB = parseModel(toSql, normD);
        const diff = SchemaDiff.compare(mA, mB);
        const { text } = AlterScriptWrap.format(diff, dialect);
        const body = liveBody(text);
        // Must parse cleanly with zero unrecognized statements (skip MySQL MODIFY COLUMN which SqlDdlScript handles as ALTER MODIFY)
        if (body) {
          // Apply script onto fromSql and re-diff against toSql: zero unrecognized statements & every ADD/CHANGE resolved!
          const afterRaw = SqlDdlScript.parse(fromSql + ";\n" + body);
          assert.deepEqual([...afterRaw.skipped], [], `${dialect} seed=${seed} had skipped statements: ${afterRaw.skipped.join(", ")}\n${body}`);
          const after = SchemaRead.model({ source: "raw", raw: afterRaw }, normD, false);
          const rem = SchemaDiff.compare(after, mB);
          assert.equal(rem.stats.add, 0, `${dialect} seed=${seed} unresolved adds:\n${JSON.stringify(rem.tables)}\n${body}`);
          const nonDropCols = rem.tables.flatMap(t => t.cols.filter(c => c.state !== "drop"));
          assert.equal(nonDropCols.length, 0, `${dialect} seed=${seed} unresolved col changes:\n${JSON.stringify(nonDropCols)}\n${body}`);
        }
      }
    }
  }
});

const OLD = `
Table Users { Id int [pk, increment]
  name varchar(40) }
Table gone { id int [pk] }`;
const NEW = `
Enum OrderStatus { new
  done }
Table Users { Id int [pk, increment]
  name varchar(80) [not null]
  Email varchar(100) [unique]
  active boolean [default: true]
  ref_id uuid
  meta jsonb
  joined timestamp [default: \`now()\`] }
Table Orders { id serial [pk]
  UserId int [ref: > Users.Id]
  state OrderStatus
  nick varchar }`;

test("alter-script: held DROP statements stay inside the transaction", () => {
  for (const [d, end] of [["pg", /^ROLLBACK;/m], ["tsql", /^ROLLBACK TRAN;/m]]) {
    const text = script(dbml(OLD), dbml(NEW), d);
    assert.ok(text.indexOf("DROP TABLE") > 0 && text.indexOf("DROP TABLE") < text.search(end), text);
    const only = script(dbml(OLD), dbml(OLD.split("Table gone")[0]), d);
    assert.ok(only.search(/^BEGIN/m) < only.indexOf("DROP TABLE") && only.indexOf("DROP TABLE") < only.search(end), only);
  }
});

test("alter-script: SQL Server stops the batches after a failed one", () => {
  const text = script(dbml(OLD), dbml(NEW), "tsql"), batches = text.split(/^GO$/m).map(x => x.trim());
  assert.match(batches[0], /SET XACT_ABORT ON;$/);
  const work = batches.map((b, i) => [b, i]).filter(([b]) => /^(?:CREATE|ALTER)\b/m.test(b));
  assert.ok(work.length >= 3);
  for (const [, i] of work) assert.match(batches[i + 1], /^IF @@ERROR <> 0 AND @@TRANCOUNT > 0 ROLLBACK TRAN;\nIF @@TRANCOUNT = 0 SET NOEXEC ON;$/);
  assert.match(text, /SET NOEXEC OFF;\n$/);
});

test("alter-script: DBML types, defaults and enums become those of the target database", () => {
  const ms = liveBody(script(dbml(OLD), dbml(NEW), "tsql")), pg = liveBody(script(dbml(OLD), dbml(NEW), "pg")), my = liveBody(script(dbml(OLD), dbml(NEW), "mysql"));
  for (const want of ["[active] bit NULL DEFAULT 1", "[ref_id] uniqueidentifier", "[meta] nvarchar(max)", "[joined] datetime2 NULL DEFAULT sysdatetime()", "[state] nvarchar(64)", "[nick] nvarchar(255)", "[id] int IDENTITY(1,1)"]) assert.ok(ms.includes(want), want + "\n" + ms);
  assert.ok(!/CREATE TYPE/.test(ms));
  assert.match(script(dbml(OLD), dbml(NEW), "tsql"), /-- ALTER TABLE \[dbo\]\.\[Orders\] ADD CHECK \(\[state\] IN \(N'new', N'done'\)\);/);
  for (const want of ['CREATE TYPE "OrderStatus" AS ENUM', 'state "OrderStatus"', "active boolean DEFAULT true", "id integer GENERATED BY DEFAULT AS IDENTITY"]) assert.ok(pg.includes(want), want + "\n" + pg);
  for (const want of ["`state` ENUM('new', 'done')", "`ref_id` char(36)", "`meta` json", "`nick` varchar(255)", "`id` int AUTO_INCREMENT"]) assert.ok(my.includes(want), want + "\n" + my);
});

test("alter-script: names of a DBML schema keep their case, and a difference of case alone is no difference", () => {
  const pg = liveBody(script(dbml(OLD), dbml(NEW), "pg"));
  assert.ok(pg.includes('CREATE TABLE "Orders"') && pg.includes('FOREIGN KEY ("UserId") REFERENCES "Users" ("Id")') && pg.includes('ADD COLUMN "Email"'), pg);
  assert.ok(liveBody(script(dbml(OLD), dbml(NEW), "mysql")).includes("ALTER TABLE `Users`"));
  assert.equal(SchemaDiff.compare(dbml("Table Users { Id int [pk] }"), dbml("Table users { id int [pk] }")).tables.length, 0);
});

test("alter-script: applying the DBML script (FK, UNIQUE, index, enum) leaves nothing to add or change, 3 dialects", () => {
  const before = "Table a { id int [pk]\n  x varchar(20) }\nTable b { id int [pk]\n  a_id int }";
  const after = "Enum mood { ok\n  bad }\nTable a { id int [pk]\n  x varchar(50) [not null]\n  code varchar(10) [unique] }\nTable b { id int [pk]\n  a_id int [ref: > a.id]\n  m mood\n  indexes { (a_id, m) [name: 'ix_b'] } }";
  const ddl = { pg: "CREATE TABLE a (id integer NOT NULL PRIMARY KEY, x varchar(20)); CREATE TABLE b (id integer NOT NULL PRIMARY KEY, a_id integer);", tsql: "CREATE TABLE a (id int NOT NULL PRIMARY KEY, x varchar(20)); CREATE TABLE b (id int NOT NULL PRIMARY KEY, a_id int);", mysql: "CREATE TABLE a (id int NOT NULL PRIMARY KEY, x varchar(20)); CREATE TABLE b (id int NOT NULL PRIMARY KEY, a_id int);" };
  for (const d of ["pg", "tsql", "mysql"]) {
    const cross = d === "tsql", old = DbmlAstToSchema.sqlToModel(ddl[d], d, cross), want = dbml(after, old.dialect);
    assert.equal(SchemaDiff.compare(old, dbml(before, old.dialect)).tables.length, 0, d);
    const body = liveBody(script(old, want, d)), applied = DbmlAstToSchema.sqlToModel(ddl[d] + "\n" + body, d, cross);
    assert.deepEqual([...applied.skipped], [], d + body);
    const left = SchemaDiff.compare(applied, want).tables.flatMap(t => [...t.cols, ...t.keys]);
    const real = left.filter(x => !(d === "tsql" && x.changes?.every(c => c.what === "type" && c.to === '"mood"' || c.to === "mood")));
    assert.deepEqual([...real.map(x => x.text || x.name)], [], d + "\n" + body);
  }
});

test("alter-type-map: types written for the target stay, others are translated", () => {
  const cases = [["timestamp", "tsql", "tsql", "timestamp", true], ["timestamp", "pg", "tsql", "datetime2"], ["nvarchar(max)", "tsql", "pg", "text"], ["datetime2(7)", "tsql", "pg", "timestamp(6)"], ["timestamp", "tsql", "pg", "bytea"], ["money", "tsql", "pg", "numeric(19,4)"], ["int(11)", "dbml", "tsql", "int"], ["int unsigned", "dbml", "mysql", "int unsigned"], ["text[]", "dbml", "tsql", "nvarchar(max)"], ["decimal(12,2)", "dbml", "tsql", "decimal(12,2)"]];
  for (const [t, from, to, want, same] of cases) if (!same) assert.equal(AlterTypeMap.type(t, to, from), want, `${t} ${from}→${to}`);
  const a = DbmlAstToSchema.sqlToModel("CREATE TABLE t (id int NOT NULL, v timestamp);", "tsql"), b = DbmlAstToSchema.sqlToModel("CREATE TABLE t (id int NOT NULL, v timestamp, w timestamp);", "tsql");
  assert.match(script(a, b, "tsql"), /ADD \[w\] timestamp/);
  const c = DbmlAstToSchema.sqlToModel("CREATE TABLE u (x varchar(20));", "tsql");
  assert.match(script(c, dbml("Table u { x varchar(20) [not null] }"), "tsql"), /ALTER COLUMN \[x\] varchar\(20\) NOT NULL/);
});

test("alter-script: MySQL warns that MODIFY COLUMN rewrites the whole column", () => {
  const warn = /-- ⚠ MODIFY COLUMN .*ON UPDATE/;
  assert.match(script(dbml(OLD), dbml(NEW), "mysql"), warn);
  assert.doesNotMatch(script(dbml(OLD), dbml(NEW), "pg"), warn);
});

const against = (ddl, d, code) => { const old = DbmlAstToSchema.sqlToModel(ddl, d, d === "tsql"), diff = SchemaDiff.compare(old, dbml(code, old.dialect)); return { diff, text: AlterScriptWrap.format(diff, d).text, items: diff.tables.flatMap(t => [t.state + " " + t.name, ...t.cols.map(c => c.name)]) }; };

test("compare: a DBML type and its form in the old database are one type, 3 dialects", () => {
  const code = "Table users { id int [pk, increment]\n  active boolean [default: true]\n  f double [default: 1.5]\n  uid uuid [default: `gen_random_uuid()`]\n  name varchar(255)\n  made timestamptz [default: `now()`] }";
  const ddl = {
    mysql: "CREATE TABLE `users` (`id` int(11) NOT NULL AUTO_INCREMENT, `active` tinyint(1) DEFAULT '1', `f` double DEFAULT '1.5', `uid` char(36) DEFAULT (uuid()), `name` varchar(255) DEFAULT NULL, `made` timestamp NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (`id`)) ENGINE=InnoDB;",
    pg: "CREATE TABLE users (id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, active boolean DEFAULT true, f double precision DEFAULT 1.5, uid uuid DEFAULT gen_random_uuid(), name character varying(255), made timestamp with time zone DEFAULT now());",
    tsql: "CREATE TABLE [dbo].[users] ([id] int IDENTITY(1,1) NOT NULL PRIMARY KEY, [active] bit NULL DEFAULT ((1)), [f] float NULL DEFAULT ((1.5)), [uid] uniqueidentifier NULL DEFAULT (newid()), [name] nvarchar(255) NULL, [made] datetimeoffset NULL DEFAULT (sysdatetime()));",
  };
  for (const d of Object.keys(ddl)) assert.deepEqual([...against(ddl[d], d, code).items], [], d);
  const real = against(ddl.mysql, "mysql", code.replace("active boolean [default: true]", "active boolean [default: false]").replace("varchar(255)", "varchar(80)"));
  assert.deepEqual([...real.items], ["change users", "active", "name"]);
  assert.match(real.text, /MODIFY COLUMN `active` tinyint\(1\) NULL DEFAULT 0;/);
});

test("compare: own functions of the old database stay different ones", () => {
  assert.equal(against("CREATE TABLE [t] ([id] int NOT NULL PRIMARY KEY, [a] datetime2 NULL DEFAULT (getdate()));", "tsql", "Table t { id int [pk]\n  a datetime2 [default: `getutcdate()`] }").diff.tables.length, 1);
  assert.equal(against("CREATE TABLE t (id integer PRIMARY KEY, a uuid DEFAULT uuid_generate_v4());", "pg", "Table t { id int [pk]\n  a uuid [default: `uuid_generate_v4()`] }").diff.tables.length, 0);
});

test("alter-script: MySQL gets brackets round expression defaults and round any default of TEXT and JSON", () => {
  const { text } = against("CREATE TABLE `t` (`id` int NOT NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB;", "mysql", "Table t { id int [pk]\n  u uuid [default: `gen_random_uuid()`]\n  c timestamp [default: `now()`]\n  j json [default: '{}']\n  x text [default: 'it is']\n  v varchar(9) [default: 'a'] }");
  for (const want of ["`u` char(36) NULL DEFAULT (uuid());", "`c` timestamp NULL DEFAULT CURRENT_TIMESTAMP;", "`j` json NULL DEFAULT ('{}');", "`x` text NULL DEFAULT ('it is');", "`v` varchar(9) NULL DEFAULT 'a';"]) assert.ok(text.includes(want), want + "\n" + text);
});

test("alter-script: two new indexes on one column get two names", () => {
  for (const d of ["pg", "tsql", "mysql"]) {
    const { text } = against("CREATE TABLE t (id int NOT NULL PRIMARY KEY, c int);", d, "Table t { id int [pk]\n  c int\n  indexes { c [unique]\n  c } }");
    const names = [...text.matchAll(/^CREATE (?:UNIQUE )?INDEX (\S+)/gm)].map(m => m[1].replace(/[\[\]`]/g, ""));
    assert.deepEqual(names, ["ix_t_c", "ix_t_c_2"], d + text);
  }
});
