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
  read("../one-editor/js/core/sql-ddl-tokenizer-pure.js"),
  read("../one-editor/js/core/sql-ddl-column-parser-pure.js"),
  read("../one-editor/js/core/sql-ddl-script-parser-pure.js"),
  read("../one-editor/js/core/schema-type-normalize-pure.js"),
  read("../one-editor/js/core/sql-schema-read-pure.js"),
  read("../one-editor/js/core/schema-diff-pure.js"),
  read("../one-editor/js/core/schema-alter-script-pure.js"),
  read("js/core/alter-script-wrap-pure.js"),
].join("\n;\n") + "\n;Object.assign(globalThis, { SqlDdlScript, SchemaRead, SchemaDiff, SchemaAlter, AlterScriptWrap });", ctx);
const { SqlDdlScript, SchemaRead, SchemaDiff, AlterScriptWrap } = ctx;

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
    .filter(l => !/^\s*--/.test(l) && !/^\s*(?:BEGIN(?:\s+TRAN)?|ROLLBACK(?:\s+TRAN)?|GO)\s*;?\s*$/i.test(l))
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
