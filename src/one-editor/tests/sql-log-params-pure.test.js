// SQL from logs (phase 19a): 6 log formats → statement + values, values put in by token.
// Run: node --test src/one-editor/tests/sql-log-params-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = vm.createContext({ T: (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => p?.[k] ?? m) });
["js/extras/sql-log-params-inline-pure.js", "js/extras/sql-log-params-value-readers-pure.js", "js/extras/sql-log-params-parse-pure.js"].forEach(f => vm.runInContext(read(f), ctx));
const { SqlInline, SqlLogParse } = vm.runInContext("({ SqlInline, SqlLogParse })", ctx);
const plain = v => JSON.parse(JSON.stringify(v));
// Every statement of a log with its values in.
const run = (text, d) => SqlLogParse.parse(text).items.map(it => SqlInline.apply(it.sql, it.params, it.style, it.dialect || d || ""));
const one = (text, d) => { const r = run(text, d); assert.equal(r.length, 1, JSON.stringify(r)); return r[0]; };

test("sp_executesql: values as typed, @p1 is not eaten by @p10, '' and NULL kept, multi-line body", () => {
  const r = one(`2026-11-20 09:30:01 exec sp_executesql N'SELECT * FROM [Order @p1] WHERE a=@p1 AND b=@p10
  AND n=N''it''''s @p1'' AND c=@c -- @p1 here
',N'@p1 int,@p10 nvarchar(50),@c datetime',@p1=5,@p10=N'O''Brien, Jr',@c=NULL
next line`);
  assert.equal(r.sql, "SELECT * FROM [Order @p1] WHERE a=5 AND b=N'O''Brien, Jr'\n  AND n=N'it''s @p1' AND c=NULL -- @p1 here");
  assert.deepEqual(plain([r.missing, r.unused]), [[], 0]);
});

test("sp_executesql: positional values, no parameters, output parameter, cut statement", () => {
  assert.equal(one("EXEC sys.sp_executesql @stmt = N'select @a, @b', @params = N'@a int, @b varchar(9)', 7, 'x'").sql, "select 7, 'x'");
  assert.equal(one("exec sp_executesql N'select 1'").sql, "select 1");
  assert.deepEqual(plain(one("exec sp_executesql N'set @o=@i',N'@i int,@o int output',@i=1,@o=@o output").masked), ["@o"]);
  const cut = SqlLogParse.parse("exec sp_executesql N'select 1 where x = ");
  assert.equal(cut.items.length, 0);
  assert.equal(cut.broken[0].line, 1);
  assert.equal(SqlLogParse.parse("exec sp_executesql @sql, N'@a int', @a=1").broken.length, 1);
});

test("EF Core: DbType, bool, NULL, date cut to 3 digits, masked, guessed number, binary, quote inside a value", () => {
  const r = SqlLogParse.parse(`info: Microsoft.EntityFrameworkCore.Database.Command[20101]
      Executed DbCommand (3ms) [Parameters=[@p0='1' (DbType = Int32), @__name_1='O'Brien, Jr' (Size = 4000), @on='True', @at='2026-11-20T09:30:00.0000000' (DbType = DateTime2), @x=NULL (DbType = Decimal), @g='42', @m='?' (DbType = Int32), @b='0x0AFF' (Size = 8) (DbType = Binary), @a='y' (Size = 5) (DbType = AnsiString)], CommandType='Text', CommandTimeout='30']
      SELECT [o].[Id] FROM [Orders] AS [o]
      WHERE [o].[Id] = @p0 AND n = @__name_1 AND f = @on AND t = @at AND d = @x AND g = @g AND m = @m AND b = @b AND a = @a

info: Demo.Service[0]
      SELECT nothing here`);
  assert.equal(r.items.length, 1);
  const it = r.items[0], a = SqlInline.apply(it.sql, it.params, it.style, it.dialect);
  assert.equal(it.line, 2);
  assert.equal(it.dialect, "tsql");
  assert.match(a.sql, /\[Id\] = 1 AND n = N'O''Brien, Jr' AND f = 1 AND t = '2026-11-20T09:30:00\.000' AND d = NULL AND g = 42 AND m = @m AND b = 0x0AFF AND a = 'y'$/);
  assert.deepEqual(plain([it.guessed, a.masked, a.missing]), [["@g"], ["@m"], []]);
});

test("EF Core: no parameters, two commands in a row, variables declared in the batch are not missing", () => {
  const r = run(`Executed DbCommand (1ms) [Parameters=[], CommandType='Text', CommandTimeout='30']
SELECT 1
2026-11-20 09:30:02.001 +07:00 [INF] Executed DbCommand (2ms) [Parameters=[@p0='5'], CommandType='Text', CommandTimeout='30']
DECLARE @ins TABLE ([Id] int);
DELETE FROM [T] OUTPUT 1 INTO @ins WHERE [Id] = @p0 AND [K] = @p9;`);
  assert.equal(r.length, 2);
  assert.equal(r[0].sql, "SELECT 1");
  assert.deepEqual(plain(r[1].missing), ["@p9"]);
});

test("PostgreSQL log: $1 is not eaten by $10, casts, JSON ? operator, $tag$, continuation tabs, two sessions mixed", () => {
  const r = run(`2026-11-20 09:30:01.123 UTC [11] LOG:  duration: 0.1 ms  execute <unnamed>: SELECT $1::int, $10, '$1', $q$ $1 $q$, "c$1"
\tFROM t WHERE tags ? 'a' AND arr[$2] = 1 -- $1
2026-11-20 09:30:01.124 UTC [22] LOG:  execute S_1: UPDATE t SET a = $1
2026-11-20 09:30:01.125 UTC [11] DETAIL:  parameters: $1 = '42', $2 = '3', $10 = 'O''Brien'
2026-11-20 09:30:01.126 UTC [22] DETAIL:  Parameters: $1 = NULL`);
  assert.equal(r[0].sql, `SELECT '42'::int, 'O''Brien', '$1', $q$ $1 $q$, "c$1"\nFROM t WHERE tags ? 'a' AND arr['3'] = 1 -- $1`);
  assert.equal(r[1].sql, "UPDATE t SET a = NULL");
});

test("PostgreSQL log: values missing, extra, cut short by the server", () => {
  const r = SqlLogParse.parse("LOG:  execute <unnamed>: select $1, $2\nDETAIL:  parameters: $1 = 'abc...', $3 = '9'"), it = r.items[0], a = SqlInline.apply(it.sql, it.params, it.style, "pg");
  assert.equal(it.problems.length, 1);
  assert.equal(a.sql, "select 'abc...', $2");
  assert.deepEqual(plain([a.missing, a.unused]), [["$2"], 1]);
});

test("TypeORM: pg / mysql / mssql placeholders, ANSI colours, nested value", () => {
  const E = String.fromCharCode(27);
  assert.equal(one(`${E}[90mquery:${E}[39m SELECT * FROM "a" WHERE "id" = $1 AND n = $2 AND ok = $3 -- PARAMETERS: [1,"a'b",true]`).sql, `SELECT * FROM "a" WHERE "id" = 1 AND n = 'a''b' AND ok = true`);
  assert.equal(one("query failed: SELECT * FROM `a` WHERE id = ? AND p = ? -- PARAMETERS: [1,\"C:\\\\x\"]").sql, "SELECT * FROM `a` WHERE id = 1 AND p = 'C:\\\\x'");
  assert.equal(one('query: SELECT * FROM "a" WHERE id = @0 AND b = @1 -- PARAMETERS: [{"value":7,"type":"int","params":[]},{"value":false,"type":"bit"}]').sql, 'SELECT * FROM "a" WHERE id = 7 AND b = 0');
  assert.equal(one("query: SELECT 1").sql, "SELECT 1");
});

test("MyBatis: typed values with commas and brackets, null, ? in a string, one Preparing with a batch of Parameters", () => {
  const r = run(`2026-11-20 09:30:01.001 DEBUG [http-1] c.d.OrderMapper.find - ==>  Preparing: INSERT INTO t VALUES (?, ?, 'why?', ?, ?)
2026-11-20 09:30:01.003 DEBUG [http-1] c.d.OrderMapper.find - ==> Parameters: 1(Integer), Acme, Inc (US)(String), null, true(Boolean)
2026-11-20 09:30:01.004 DEBUG [http-1] c.d.OrderMapper.find - ==> Parameters: 2(Long), it's(String), 2026-11-20 09:30:00.0(Timestamp), false(Boolean)
2026-11-20 09:30:01.005 DEBUG [http-1] c.d.OrderMapper.find - <==    Updates: 1`, "tsql");
  assert.deepEqual(plain(r.map(x => x.sql)), ["INSERT INTO t VALUES (1, 'Acme, Inc (US)', 'why?', NULL, 1)", "INSERT INTO t VALUES (2, 'it''s', 'why?', '2026-11-20 09:30:00.0', 0)"]);
});

test("MyBatis: two threads mixed, Preparing without Parameters is still shown", () => {
  const r = SqlLogParse.parse(`DEBUG [t-a] A.x - ==>  Preparing: SELECT ? FROM a
DEBUG [t-b] B.y - ==>  Preparing: SELECT ? FROM b
DEBUG [t-a] A.x - ==> Parameters: 1(Integer)
DEBUG [t-c] C.z - ==>  Preparing: SELECT ? FROM c`).items;
  assert.deepEqual(plain(r.map(x => [x.line, x.sql, x.params.length])), [[1, "SELECT ? FROM a", 1], [2, "SELECT ? FROM b", 0], [4, "SELECT ? FROM c", 0]]);
});

test("SQL + list: JSON array on the next line, args=[…], Rails pairs, [Column] and arr[1] are not lists", () => {
  assert.equal(one('SELECT *\nFROM t\nWHERE a = ? AND b = ?\n[1, "x"]').sql, "SELECT *\nFROM t\nWHERE a = 1 AND b = 'x'");
  assert.equal(one('2026/11/20 09:30:01 INFO db sql="SELECT * FROM t WHERE a = $1 AND b = $2" args=[1 "a b"]').sql, "SELECT * FROM t WHERE a = 1 AND b = 'a b'");
  assert.equal(one('2026-11-20 09:30:01 DEBUG SELECT * FROM t WHERE a = $1 LIMIT $2 [["a", null], ["LIMIT", 5]]').sql, "SELECT * FROM t WHERE a = NULL LIMIT 5");
  assert.equal(SqlLogParse.parse("SELECT ? AS [Total]\nSELECT $1, tags[1]").items.length, 0);
  assert.equal(SqlLogParse.parse("INFO select a plan\nplain words [1]").items.length, 0);
});

test("inline: -- never made by a negative number, strings glued to words, @@ROWCOUNT, JDBC ?? / ?| and ?||", () => {
  const n = v => ({ k: "num", v });
  assert.equal(SqlInline.apply("a-$1", [n("-5")], "num", "pg").sql, "a-(-5)");
  assert.equal(SqlInline.apply("a LIKE?", [{ k: "str", v: "é" }], "q", "tsql").sql, "a LIKE N'é'");
  // name@p is one T-SQL identifier.
  assert.equal(SqlInline.apply("name@p", new Map([["@p", n("1")]]), "at", "tsql").sql, "name@p");
  assert.equal(SqlInline.apply("@@ROWCOUNT, @P", new Map([["@p", n("1")]]), "at", "tsql").sql, "@@ROWCOUNT, 1");
  assert.equal(SqlInline.apply("j ?? 'a' AND j ?| x AND n LIKE ?||'%' /* ? /* ? */ ? */ AND [a?] = ?", [n("1"), n("2")], "q", "").sql, "j ?? 'a' AND j ?| x AND n LIKE 1||'%' /* ? /* ? */ ? */ AND [a?] = 2");
  assert.equal(SqlInline.apply("E'it\\'s ?', ?", [n("1")], "q", "pg").sql, "E'it\\'s ?', 1");
});

// The op with the real sql-formatter: demos give valid SQL, gaps are reported.
async function runOp(text) {
  const c = vm.createContext({ T: ctx.T, performance, console, I18n: { num: String }, Formatter: { opts: { sql: "transactsql" } }, VendorPaths: { load: async () => {} }, PowerDemos: {} });
  c.self = c.globalThis = c;
  ["../../tools/vendor/sql-formatter-15.9.0.min.js", "js/extras/sql-log-params-inline-pure.js", "js/extras/sql-log-params-value-readers-pure.js", "js/extras/sql-log-params-parse-pure.js", "js/extras/sql-log-params-op.js", "js/extras/debug-flow-19-demos.js"].forEach(f => vm.runInContext(read(f), c));
  return vm.runInContext("(async () => { const d = PowerDemos[" + JSON.stringify(text) + "]; return SqlLogOp.run(d ? d.payload().views[0][0].t : " + JSON.stringify(text) + "); })()", c);
}

test("op: demo with 6 formats → 6 statements, all formatted, nothing left open", async () => {
  const r = await runOp("sql-from-log");
  assert.equal(r.text.match(/^-- dòng \d+ · /gm).length, 6, r.text);
  assert.equal(r.tone, "");
  assert.equal(r.notes.length, 1, r.notes.join("|"));
  assert.match(r.text, /@p1 stays/);
  for (const s of ["N'O''Brien'", "'1001'::bigint", "tags ? 'vip'", "61200.5", "'INITECH, Inc'", "'why?'", "250"]) assert.ok(r.text.includes(s), s + "\n" + r.text);
});

test("op: broken demo keeps placeholders, says why, reports the cut statement; plain text is refused", async () => {
  const r = await runOp("sql-from-log-broken");
  assert.equal(r.tone, "warn");
  assert.match(r.text, /⚠ thiếu giá trị của \?3/);
  assert.match(r.text, /⚠ log che hoặc không ghi giá trị của @__id_0/);
  assert.match(r.notes.join(" "), /dòng 5: sp_executesql/);
  assert.equal(r.fixes[0].line, 3);
  await assert.rejects(runOp("hello world"), /Không thấy câu SQL/);
});

test("no regex or scan blows up on long hostile lines", () => {
  const big = 60000, t0 = Date.now();
  for (const s of ["exec sp_executesql N'" + "''".repeat(big), "[Parameters=[@p0='" + "', @x".repeat(big / 5), "==> Parameters: " + "(a".repeat(big), "query: select " + "[".repeat(big) + "]", "DETAIL:  parameters: $1 = '" + "''".repeat(big),
    "SELECT ? args=[" + "\\\"".repeat(big), "select ".repeat(big / 6), " ".repeat(big) + "x", "2026-11-20 09:30:01 ".repeat(big / 20), "$a".repeat(big), "/*".repeat(big)]) { SqlLogParse.parse(s); SqlInline.tokens(s); }
  assert.ok(Date.now() - t0 < 3000, "took " + (Date.now() - t0) + " ms");
});

// Cases found by the phase 19 self-review: each one used to give SQL that looked right.
const parse = t => plain(SqlLogParse.parse(t));
test("review: ids of 16+ digits and trailing zeros keep their digits", () => {
  assert.equal(one('query: SELECT * FROM t WHERE id = $1 AND p = $2 -- PARAMETERS: [1234567890123456789,1.10]').sql, "SELECT * FROM t WHERE id = 1234567890123456789 AND p = 1.10");
  assert.equal(one('query: SELECT $1::jsonb -- PARAMETERS: [{"id":1234567890123456789,"s":"x 12"}]').sql, `SELECT '{"id":1234567890123456789,"s":"x 12"}'::jsonb`);
});

test("review: PostgreSQL DETAIL goes to its own statement or is reported", () => {
  const log = (pid, s) => `2026-11-20 09:30:02.001 UTC [${pid}] ${s}\n`;
  const r = run(log(1, "LOG:  execute <unnamed>: DELETE FROM a WHERE id = $1") + log(1, "DETAIL:  parameters: $1 = '1'") + log(1, "LOG:  execute <unnamed>/C_1: SELECT * FROM b WHERE id = $1") + log(1, "DETAIL:  parameters: $1 = '999'"));
  assert.deepEqual(plain(r.map(x => x.sql)), ["DELETE FROM a WHERE id = '1'", "SELECT * FROM b WHERE id = '999'"]);
  const p = parse(log(100, "LOG:  execute <unnamed>: SELECT $1") + log(100, "DETAIL:  parameters: $1 = '1'") + log(200, "DETAIL:  parameters: $1 = '999'"));
  assert.equal(p.items[0].params[0].v, "1");
  assert.equal(p.broken.length, 1);
  assert.equal(one(log(1, "LOG:  execute <unnamed>: SELECT $1") + log(1, "DETAIL:  parameters: $1 = 'a\n\tb'")).sql, "SELECT 'a\nb'");
});

test("review: MyBatis threads that differ only by a number do not swap values", () => {
  const l = (th, s) => `2026-11-20 09:30:03.010 DEBUG [exec-${th}] d.o.M - ==>  ${s}\n`;
  const r = run(l(1, "Preparing: SELECT * FROM a WHERE id = ?") + l(2, "Preparing: DELETE FROM b WHERE id = ?") + l(1, "Parameters: 111(Integer)") + l(2, "Parameters: 222(Integer)"));
  assert.deepEqual(plain(r.map(x => x.sql)).sort(), ["DELETE FROM b WHERE id = 222", "SELECT * FROM a WHERE id = 111"]);
  const p = parse(l(1, "Preparing: SELECT 1 WHERE 1 = ?") + l(2, "Preparing: SELECT 2 WHERE 2 = ?") + l(3, "Parameters: 9(Integer)"));
  assert.equal(p.broken.length, 1);
  assert.ok(p.items.every(i => !i.params.length));
});

test("review: a cut value is reported and the next statement survives", () => {
  const next = "2026-11-20 09:00:01 exec sp_executesql N'DELETE FROM u WHERE id=@p0',N'@p0 int',@p0=7";
  const p = parse("exec sp_executesql N'SELECT * FROM t WHERE n=@n',N'@n nvarchar(50)',@n=N'Nguyen V\n" + next);
  assert.deepEqual([p.items.length, p.items[1].params, p.broken.length], [2, parse(next).items[0].params, 1]);
  assert.equal(parse("exec sp_executesql N'SELECT @n',N'@n nvarchar(50)',@n=N'Nguyen").broken.length, 1);
  assert.equal(parse("exec sp_executesql N'SELECT 1 WHERE\n" + next).items.length, 1);
  const g = parse('INFO sql="SELECT * FROM t WHERE a = $1" args=[1,"abc').items;
  assert.equal(g.length, 1);
  assert.equal(g[0].problems.length, 1);
});

test("review: long binary, arrays, EF Core text that looks like a bool / number, Npgsql is PostgreSQL", () => {
  assert.equal(one("exec sp_executesql N'SELECT @p0',N'@p0 varbinary(max)',@p0=0x" + "ab".repeat(6000)).sql.length, 7 + 2 + 12000);
  assert.equal(one('query: SELECT * FROM t WHERE s = ANY($1) -- PARAMETERS: [["ACME","GLO\\"BX"]]').sql, `SELECT * FROM t WHERE s = ANY('{"ACME","GLO\\"BX"}')`);
  const ef = (list, sql) => one(`Executed DbCommand (1ms) [Parameters=[${list}], CommandType='Text', CommandTimeout='30']\n${sql}`).sql;
  assert.equal(ef("@a='True' (Size = 4000), @c='00123'", "SELECT [t].[x] FROM t WHERE a=@a AND c=@c").replace(/N'/g, "'"), "SELECT [t].[x] FROM t WHERE a='True' AND c='00123'");
  assert.match(ef("@__a_0='True'", 'SELECT o."Id" FROM "Orders" AS o WHERE o."Active" = @__a_0'), /o\."Active" = true$/i);
});
