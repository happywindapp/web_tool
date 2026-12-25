// Run: node --test src/one-editor/tests/sql-token-safety-preview-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => { const p = path.join(__dirname, "..", f); return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; };
const T = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
const { Tok, Safe, Prev } = new Function("T", ["js/core/sql-token-stream-pure.js", "js/editor/sql-safety-pure.js", "js/extras/sql-dml-preview-pure.js"].map(read).join("\n")
  + "\nreturn { Tok: SqlTokens, Safe: SqlSafety, Prev: typeof SqlDmlPreview === 'undefined' ? null : SqlDmlPreview };")(T);
// Findings as "id" (error) / "id~" (warning); the script-wide transaction rules only when asked for.
const ids = (sql, all = false) => Safe.check(sql).items.filter(x => all || !/-tran$/.test(x.id)).map(x => x.id + (x.sev === "warning" ? "~" : ""));
const verbs = sql => { const k = Tok.tokenize(sql); return Tok.statements(k).map(s => s.verb).join(" "); };
const is = (sql, want, all) => assert.deepEqual(ids(sql, all), want, sql);

test("tokens: strings, names, dollar quotes, nested comments, GO, depth, offsets", () => {
  const sql = "SELECT N'it''s', [a ]] b], \"Đơn hàng\", $x$ it's $x$, E'a\\'b' /* a /* b */ UPDATE t */ -- DELETE\nGO 5\nWHERE (a<>1)";
  const k = Tok.tokenize(sql);
  assert.deepEqual(k.map(t => t.t + ":" + t.v), ["w:SELECT", "s:it's", "p:,", "q:a ] b", "p:,", "q:Đơn hàng", "p:,", "s: it's ", "p:,", "s:a\\'b", "go:GO 5", "w:WHERE", "p:(", "w:a", "p:<>", "n:1", "p:)"]);
  assert.deepEqual(k.slice(-5).map(t => t.d), [0, 1, 1, 1, 0]);
  assert.ok(k.every((t, i) => !i || t.a >= k[i - 1].b) && sql.slice(k[3].a, k[3].b) === "[a ]] b]");
  assert.equal(k.open, -1);
  assert.deepEqual(["SELECT 'abc", "SELECT /* x", "SELECT [a", "SELECT $$ a"].map(s => Tok.tokenize(s).open), [7, 7, 7, 7]);
  assert.deepEqual(Tok.tokenize("a[1] ARRAY[2] $1 FROM[dbo]").map(t => t.t + t.v), ["wa", "p[", "n1", "p]", "wARRAY", "p[", "n2", "p]", "p$", "n1", "wFROM", "p[", "wdbo", "p]"]);
  assert.equal(Tok.tokenize("COPY t FROM stdin;\n1\tit's\n\\.\nSELECT 1").at(-2).u, "SELECT");
});

test("statements: without semicolons, IF / BEGIN blocks, CTE, cursors, triggers, grants", () => {
  assert.equal(verbs("UPDATE a SET x=1 WHERE i=1 DELETE FROM b SELECT 1"), "UPDATE DELETE SELECT");
  assert.equal(verbs("IF EXISTS (SELECT 1) DELETE FROM b ELSE UPDATE a SET x=1"), "IF DELETE ELSE UPDATE");
  assert.equal(verbs("BEGIN TRY UPDATE a SET x = CASE WHEN 1=1 THEN 2 END WHERE i=1 END TRY"), "BEGIN UPDATE END");
  assert.equal(verbs("WITH a AS (SELECT 1), b (x) AS (SELECT 2) DELETE FROM t WHERE 1=2; INSERT INTO t SELECT 1 UNION ALL SELECT 2"), "DELETE INSERT");
  assert.equal(verbs("CREATE VIEW v WITH SCHEMABINDING AS SELECT 1 AS a\nGO\nDROP VIEW v"), "CREATE DROP");
  assert.equal(verbs("MERGE t USING s ON t.i=s.i WHEN MATCHED THEN UPDATE SET a=1 WHEN NOT MATCHED BY SOURCE THEN DELETE;"), "MERGE");
  assert.equal(verbs("DELETE FROM a WHERE x=1 SET @n = 1 UPDATE a SET b=1 SET NOCOUNT ON"), "DELETE SET UPDATE SET");
});

test("no-where: T-SQL and PostgreSQL", () => {
  is("UPDATE dbo.Orders SET Status = 'X'", ["no-where"]);
  is("DELETE FROM orders;", ["no-where"]);
  is("DELETE dbo.[Đơn hàng cũ]", ["no-where"]);
  assert.equal(Safe.check('DELETE FROM "Đơn hàng"').items.find(x => x.id === "no-where").name, "Đơn hàng");
  is("DELETE FROM orders WHERE id = 1; UPDATE a SET x = 1 WHERE b = 2", []);
  is("UPDATE a SET x = 1 FROM dbo.A a JOIN b ON a.i = b.i", ["no-where~"]);
  is("DELETE TOP (100) FROM logs", ["no-where~"]);
  is("DELETE FROM #tmp; DELETE @rows", ["no-where~", "no-where~"]);
  is("WITH d AS (SELECT TOP 5 * FROM t WHERE a = 1) DELETE FROM d", ["no-where~"]);
  is("WITH d AS (SELECT 1 AS i WHERE 1 = 1) DELETE FROM orders", ["no-where"]);
  is("WITH gone AS (DELETE FROM orders RETURNING *) SELECT * FROM gone", ["no-where"]);
  is("DELETE FROM orders USING old WHERE orders.id = old.id", []);
  is("DELETE FROM ONLY orders", ["no-where"]);
  is("UPDATE a SET x = (SELECT 1 FROM b WHERE b.i = 2)", ["no-where"]);
  is("UPDATE a SET x = 1\nGO\nSELECT 1 WHERE 1 = 1", ["no-where"]);
  is("UPDATE a SET x = 1 SELECT * FROM b WHERE i = 1", ["no-where"]);
  is("IF @x = 1 DELETE FROM b ELSE DELETE FROM c WHERE i = 1", ["no-where"]);
  is("UPDATE quotes SET close = 1 WHERE open = 2", []);
  is("UPDATE quotes SET high = 1,\n  open = 2\nWHERE\n  close = 5", []);
  is("DELETE FROM t WHERE CURRENT OF c", []);
});

test("words in strings, comments, names and other clauses are not statements", () => {
  is("SELECT 'DELETE FROM a', N'UPDATE a SET b = 1' -- DELETE FROM a\n/* UPDATE a SET x = 1 /* DELETE FROM b */ DROP TABLE c */", []);
  is("SELECT [delete], \"update\", t.[drop] FROM [UPDATE] AS t", []);
  is("SELECT * FROM t FOR UPDATE; SELECT * FROM t FOR NO KEY UPDATE OF t", []);
  is("CREATE TABLE a (b INT REFERENCES c (d) ON DELETE CASCADE ON UPDATE SET NULL)", []);
  is("INSERT INTO a (b) VALUES (1) ON CONFLICT (b) DO UPDATE SET c = NULL", []);
  is("INSERT INTO a (b) VALUES (1) ON CONFLICT (b) DO UPDATE SET c = 2 WHERE a.d IS NOT NULL", []);
  is("GRANT SELECT, UPDATE, DELETE ON a TO b; REVOKE DELETE ON a FROM b; GRANT TRUNCATE ON a TO b", []);
  is("CREATE TRIGGER t ON a AFTER INSERT, UPDATE, DELETE AS IF UPDATE(x) PRINT 'x'", []);
  is("CREATE TRIGGER t BEFORE UPDATE OR DELETE ON a FOR EACH ROW EXECUTE FUNCTION f()", []);
  is("UPDATE STATISTICS dbo.a; SELECT TRUNCATE(1.5, 1)", []);
  is("MERGE t USING s ON t.i = s.i WHEN MATCHED THEN UPDATE SET a = NULL WHEN NOT MATCHED BY SOURCE THEN DELETE;", []);
  is("EXPLAIN DELETE FROM a", []);
});

test("always-true looks at the whole condition", () => {
  for (const w of ["1=1", "(1 = 1)", "a = 1 OR 1=1", "'x' = 'x'", "id = id", "o.[Id] = O.id", "TRUE", "1 <> 0", "1=1 AND id >= id"]) is("DELETE FROM o WHERE " + w, ["always-true"]);
  for (const w of ["1=1 AND a = 2", "1 = 0", "a.id = b.id", "x BETWEEN 1 AND 1", "x BETWEEN 1 AND 2 AND 1 = 1", "a = CASE WHEN 1=1 OR b=2 THEN 1 END", "id <> id", "@a = @a", "EXISTS (SELECT 1 WHERE 1=1)"]) is("UPDATE o SET a = 1 WHERE " + w, []);
  is("DELETE FROM o WHERE 1=1 RETURNING *", ["always-true"]);
  is("DELETE FROM o WHERE 1=1 OPTION (RECOMPILE)", ["always-true"]);
  is("SELECT * FROM o WHERE 1=1", []);
});

test("destroy", () => {
  is("TRUNCATE TABLE dbo.a; TRUNCATE a, b; DROP TABLE IF EXISTS a; DROP DATABASE d; DROP SCHEMA s CASCADE", Array(6).fill("destroy"));
  is("DROP VIEW v; DROP INDEX i ON a; DROP TABLE IF EXISTS #tmp; DROP MATERIALIZED VIEW m", Array(4).fill("destroy~"));
  is("ALTER TABLE a DROP COLUMN b; ALTER TABLE a DROP b, DROP COLUMN IF EXISTS c", Array(3).fill("destroy"));
  is("ALTER TABLE a DROP CONSTRAINT x, COLUMN y", ["destroy"]);
  is("ALTER TABLE a DROP CONSTRAINT b; ALTER TABLE a ALTER COLUMN b DROP NOT NULL; ALTER TABLE a ALTER b DROP DEFAULT; ALTER TABLE a ADD c INT", []);
  assert.deepEqual(Safe.check("BEGIN TRAN; DROP TABLE IF EXISTS dbo.[Khách hàng]; ALTER TABLE a DROP COLUMN b; COMMIT").items.map(x => x.name), ["DROP TABLE dbo.Khách hàng", "DROP COLUMN b"]);
});

test("eq-null: only comparisons, never assignments or parameters", () => {
  is("SELECT * FROM a WHERE b = NULL", ["eq-null~"]);
  is("SELECT * FROM a JOIN c ON a.x <> NULL WHERE (b != NULL) OR c IS NULL", ["eq-null~", "eq-null~"]);
  is("IF @a = NULL SET @a = NULL", ["eq-null~"]);
  is("SELECT CASE WHEN a = NULL THEN 1 END, x = NULL FROM t", ["eq-null~"]);
  is("UPDATE a SET b = NULL, c = CASE WHEN d = 1 THEN 2 END, e = NULL WHERE i = 1", []);
  is("CREATE PROC p @a INT = NULL AS SELECT 1; EXEC p @a = NULL; DECLARE @b INT = NULL", []);
  is("SET ANSI_NULLS ON\nGO\nCREATE PROC p @a INT = NULL, @b INT = NULL AS SELECT 1", []);
  is("SELECT * FROM a WHERE b IN (SELECT x = NULL) AND c = NULL", ["eq-null~"]);
});

test("transactions", () => {
  const tr = sql => ids(sql, true).filter(x => /-tran/.test(x));
  assert.deepEqual(tr("UPDATE a SET b = 1 WHERE i = 1"), ["no-tran~"]);
  assert.deepEqual(tr("SELECT 1; INSERT INTO @t VALUES (1); DELETE #x WHERE a = 1"), []);
  assert.deepEqual(tr("BEGIN TRAN UPDATE a SET b = 1 WHERE i = 1 COMMIT"), []);
  assert.deepEqual(tr("DELETE a WHERE i = 2; BEGIN TRAN UPDATE a SET b = 1 WHERE i = 1"), ["no-tran~", "open-tran~"]);
  assert.deepEqual(tr("BEGIN TRAN UPDATE a SET b = 1 WHERE i = 1 IF @@ERROR <> 0 BEGIN ROLLBACK RETURN END DELETE a WHERE i = 2 COMMIT"), []);
  assert.deepEqual(tr("BEGIN TRANSACTION;\nUPDATE a SET b = 1 WHERE i = 1;"), ["open-tran~"]);
  assert.deepEqual(tr("BEGIN;\nUPDATE a SET b = 1 WHERE i = 1;\nEND;"), []);
  assert.deepEqual(tr("BEGIN;\nDELETE FROM a WHERE i = 1;\n-- COMMIT;"), ["open-tran~"]);
  assert.deepEqual(tr("START TRANSACTION; DELETE FROM a WHERE i = 1; ROLLBACK TO SAVEPOINT x;"), ["open-tran~"]);
  assert.deepEqual(tr("CREATE PROC p AS BEGIN DELETE FROM a WHERE i = 1 END"), []);
  assert.deepEqual(tr("CREATE PROC p AS DELETE FROM a WHERE i = 1\nGO\nDELETE FROM a WHERE i = 2"), ["no-tran~"]);
});

test("bodies in dollar quotes are checked at their place in the script; an open string is reported", () => {
  const sql = "CREATE FUNCTION f() RETURNS void AS $body$\nBEGIN\n  DELETE FROM a;\n  IF x THEN UPDATE a SET b = 1; END IF;\nEND $body$ LANGUAGE plpgsql;\nDO $$ BEGIN TRUNCATE b; END $$;";
  const r = Safe.check(sql).items.filter(x => !/-tran$/.test(x.id));
  assert.deepEqual(r.map(x => sql.slice(x.a, x.b)), ["DELETE FROM a", "UPDATE a", "TRUNCATE b"]);
  is("SELECT $$DELETE FROM a$$", []);
  assert.equal(Safe.check("SELECT 'a\nDELETE FROM b").open, 7);
});

test("5,000 line script in well under a frame budget of the linter", () => {
  const sql = Array.from({ length: 5000 }, (_, i) => i % 5 ? `UPDATE dbo.orders SET qty = ${i} WHERE id = ${i};` : `DELETE FROM dbo.orders`).join("\n");
  Safe.check(sql);
  const t = performance.now(), r = Safe.check(sql);
  assert.ok(performance.now() - t < 400, performance.now() - t + " ms");
  assert.equal(r.items.filter(x => x.id === "no-where").length, 1000);
});

// Preview: every generated statement is split into tokens again and must only read, with the condition of the source.
function preview(sql, dialect, nth = 0) {
  const r = Safe.check(sql), st = r.statements.filter(s => s.verb === "UPDATE" || s.verb === "DELETE")[nth], p = Prev.build(r.tokens, sql, st, dialect || Prev.dialectOf(r.tokens) || "tsql");
  if (p.why) return p;
  const cond = (k, s) => { const w = Tok.find(k, s, "WHERE"); return w < 0 ? "" : k.slice(w + 1, Safe.whereEnd(k, s, w)).map(t => t.t + t.v).join(" "); };
  for (const q of [p.count, p.rows]) {
    const k = Tok.tokenize(q), s = Tok.statements(k);
    assert.deepEqual(s.map(x => x.verb), ["SELECT"], q);
    assert.ok(!k.some(t => /^(?:UPDATE|DELETE|INSERT|MERGE)$/.test(t.u)), q);
    assert.equal(cond(k, s[0]), cond(r.tokens, st), q);
  }
  return p;
}

test("preview: plain UPDATE / DELETE", () => {
  assert.deepEqual(preview("UPDATE dbo.[Đơn hàng] SET Status = 'X', Qty += 2 WHERE Id = 5 AND Note LIKE N'%a;b%'"), {
    name: "dbo.Đơn hàng", notes: [],
    count: "SELECT COUNT(*) AS row_count\nFROM dbo.[Đơn hàng]\nWHERE Id = 5 AND Note LIKE N'%a;b%';",
    rows: "SELECT TOP (100) Status AS [Status (old)],\n  'X' AS [Status (new)],\n  Qty AS [Qty (old)],\n  Qty + (2) AS [Qty (new)],\n  *\nFROM dbo.[Đơn hàng]\nWHERE Id = 5 AND Note LIKE N'%a;b%';",
  });
  assert.equal(preview("DELETE FROM orders AS o WHERE o.id = $1 RETURNING *").rows, "SELECT *\nFROM orders AS o\nWHERE o.id = $1\nLIMIT 100;");
  assert.equal(preview("DELETE orders").count, "SELECT COUNT(*) AS row_count\nFROM orders;");
  assert.match(preview("UPDATE TOP (10) t SET a = @x OUTPUT inserted.a WHERE b = @y OPTION (RECOMPILE)").count, /FROM t\nWHERE b = @y\nOPTION \(RECOMPILE\);$/);
  assert.deepEqual(preview("UPDATE TOP (10) t SET a = @x WHERE b = 1").notes.length, 2);
  assert.match(preview("UPDATE t SET a = CASE WHEN b IS DISTINCT FROM 1 THEN 2 END, c = b IS DISTINCT FROM 3 WHERE d = 1", "pg").rows, /c AS "c \(old\)",\n  b IS DISTINCT FROM 3 AS "c \(new\)"/);
});

test("preview: joins, USING, WITH keep the tables and their aliases", () => {
  assert.equal(preview("UPDATE o SET Status = s.Status, o.Qty = 1 FROM dbo.Orders o JOIN src s ON s.Id = o.Id WHERE s.Day = '2026-11-20'").rows,
    "SELECT TOP (100) o.Status AS [Status (old)],\n  s.Status AS [Status (new)],\n  o.Qty AS [Qty (old)],\n  1 AS [Qty (new)],\n  o.*\nFROM dbo.Orders o JOIN src s ON s.Id = o.Id\nWHERE s.Day = '2026-11-20';");
  assert.match(preview("DELETE a FROM dbo.Orders a LEFT JOIN src s ON s.Id = a.Id WHERE s.Id IS NULL").count, /FROM dbo\.Orders a LEFT JOIN src s ON s\.Id = a\.Id\nWHERE s\.Id IS NULL;$/);
  assert.match(preview("UPDATE dbo.Orders SET Qty = s.Qty FROM dbo.Orders JOIN src s ON s.Id = Orders.Id WHERE s.X = 1").rows, /dbo\.Orders\.Qty AS \[Qty \(old\)\]/);
  assert.match(preview("DELETE FROM orders o USING old x WHERE o.id = x.id", "pg").rows, /^SELECT o\.\*\nFROM orders AS o, old x\nWHERE o\.id = x\.id\nLIMIT 100;$/);
  assert.match(preview("UPDATE orders SET qty = x.qty FROM orders AS x WHERE orders.id = x.parent", "pg").count, /FROM orders, orders AS x\n/);
  assert.match(preview("UPDATE orders SET qty = x.qty FROM orders AS x WHERE x.id = 1", "tsql").count, /FROM orders AS x\n/);
  assert.equal(preview("WITH d AS (SELECT Id, ROW_NUMBER() OVER (PARTITION BY Code ORDER BY Id) AS rn FROM t WHERE x = 1)\nDELETE FROM d WHERE rn > 1").count,
    "WITH d AS (SELECT Id, ROW_NUMBER() OVER (PARTITION BY Code ORDER BY Id) AS rn FROM t WHERE x = 1)\nSELECT COUNT(*) AS row_count\nFROM d\nWHERE rn > 1;");
});

test("preview: comments inside a copied part cannot swallow what follows", () => {
  const p = preview("UPDATE t SET a = 1 -- first\n , b = 2 + -- two\n 3\nWHERE c = 1 -- only c\n AND d = 2 -- end");
  assert.match(p.rows, /2 \+ -- two\n 3 AS \[b \(new\)\]/);
  assert.match(p.count, /WHERE c = 1 -- only c\n AND d = 2;$/);
});

test("preview: says why instead of guessing", () => {
  const why = (sql, d) => preview(sql, d).why;
  assert.match(why("WITH x AS (DELETE FROM a WHERE i = 1 RETURNING *) DELETE FROM b WHERE i = 2", "pg", 0), /WITH/);
  assert.match(preview("WITH x AS (DELETE FROM a WHERE i = 1 RETURNING *) DELETE FROM b WHERE i = 2", "pg", 1).why, /WITH/);
  assert.match(why("DELETE FROM t WHERE CURRENT OF c"), /cursor/);
  assert.match(why("UPDATE a, b SET a.x = 1 WHERE a.i = b.i"), /nhiều bảng/);
  assert.match(why("DELETE a FROM t a JOIN t b ON 1 = 1 JOIN t a ON 2 = 2 WHERE b.i = 1"), /nhiều lần/);
  assert.match(why("UPDATE t SET a = 'x WHERE b = 1"), /chưa đóng/);
  for (const s of ["(a, b) = (SELECT 1, 2)", "a = DEFAULT", "@v = a = 2", "a = nextval('s')", "a.WRITE('x', 0, 1)"]) { const p = preview("UPDATE t SET " + s + " WHERE i = 1"); assert.match(p.rows, /^SELECT TOP \(100\) \*\n/, s); assert.ok(p.notes.some(n => /giá trị mới/.test(n))); }
});

test("wrap: ROLLBACK is active, COMMIT is a comment, the script itself is unchanged", () => {
  const w = (sql, d) => Prev.wrap(Safe.check(sql), sql, d);
  const one = w("DELETE FROM a WHERE i = 1 -- one", "pg");
  assert.ok(one.startsWith("BEGIN;\n\nDELETE FROM a WHERE i = 1 -- one\n;\n") && /\nROLLBACK;\n-- COMMIT;\n$/.test(one));
  assert.deepEqual(ids(one, true), []);
  assert.match(w("CREATE PROC p AS SELECT 1\nGO\nDELETE a WHERE i = 1", "tsql"), /^BEGIN TRANSACTION;\nGO\n\nCREATE PROC p AS SELECT 1\nGO\nIF @@TRANCOUNT = 0 SET NOEXEC ON;\nGO\nDELETE a WHERE i = 1\n;\n\nGO\n-- [^\n]*\nIF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;\n-- [^\n]*COMMIT TRANSACTION;\nGO\nSET NOEXEC OFF;\nGO\n$/);
  assert.equal(w("BEGIN TRAN DELETE a WHERE i = 1 COMMIT", "tsql"), null);
  assert.equal(w("DELETE FROM a WHERE i = 1; END;", "pg"), null);
  assert.equal(w("SET NOCOUNT ON\nCOMMIT", "tsql"), null);
  assert.match(w("EXEC p DELETE a WHERE i = 1", "tsql"), /-- [^\n]*COMMIT[^\n]*\n-- Script[^\n]*\nROLLBACK/);
  assert.equal(w("DELETE a WHERE i = 'x", "tsql"), null);
});

test("review: statement boundaries that used to hide or cut a write", () => {
  is("UPDATE t SET a = CASE WHEN b = 1 THEN 2 ELSE 3 END WHERE id = 1", []);
  is("DELETE FROM t WHERE CASE WHEN a = 1 THEN 1 ELSE 0 END = 1", []);
  for (const head of ["SET NOCOUNT ON", "SET XACT_ABORT ON", "SET IDENTITY_INSERT x ON", "EXEC p @id OUTPUT", "UPDATE x SET a = DEFAULT WHERE i = 1", "fail:", "Done: PRINT 'x'", "CHECKPOINT", "DBCC CHECKDB"]) is(head + "\nDELETE FROM t", ["no-where"]);
  assert.equal(verbs("UPDATE t SET a = 1 WHERE b = 1\nfin:\nCOMMIT"), "UPDATE COMMIT");
  assert.equal(verbs("SELECT backup, enable, checkpoint FROM t"), "SELECT");
  is("DROP TABLE #a, dbo.b", ["destroy~", "destroy"]); is("TRUNCATE TABLE a, b", ["destroy", "destroy"]);
  is("MERGE t USING s ON t.i = s.i WHEN NOT MATCHED BY SOURCE THEN DELETE OPTION (RECOMPILE);", []);
  assert.deepEqual(Safe.check("# don't\nDELETE FROM a;\n# can't\n", { mysql: true }).items.map(x => x.id), ["no-tran", "no-where"]);
  assert.ok(Tok.tokenize("COPY t FROM STDIN;\nDELETE FROM a;").open > 0); assert.equal(Tok.tokenize("COPY t FROM STDIN;\n").open, -1);
  is("SELECT 1 ALL DELETE FROM t", ["unread~"]); is("EXPLAIN DELETE FROM t WHERE a = 1", []);
});

test("review: transaction state after COMMIT, END of PostgreSQL, CATCH, strings with COMMIT", () => {
  const tr = sql => ids(sql, true).filter(x => /-tran/.test(x)), tran = sql => Safe.check(sql).tran;
  assert.deepEqual(tr("BEGIN; UPDATE a SET x = 1 WHERE i = 1; COMMIT; DELETE FROM b WHERE i = 2;"), ["no-tran~"]);
  assert.deepEqual(tr("BEGIN TRANSACTION; UPDATE a SET x = 1 WHERE i = 1; END TRANSACTION;"), []);
  assert.deepEqual(tr("BEGIN TRY BEGIN TRAN UPDATE a SET x = 1 WHERE i = 1 COMMIT END TRY BEGIN CATCH ROLLBACK INSERT INTO e VALUES (1) END CATCH"), []);
  assert.deepEqual([tran("DELETE FROM t WHERE a = 1; END;"), tran("EXEC('COMMIT') DELETE t WHERE a = 1"), tran("PREPARE TRANSACTION 'x'"), tran("IF 1 = 1 BEGIN DELETE t WHERE a = 1 END")], [true, true, true, false]);
});

test("review: previews never read another table or a cut condition", () => {
  const p = (sql, d) => { const r = Safe.check(sql); return Prev.build(r.tokens, sql, r.statements.find(s => /UPDATE|DELETE/.test(s.verb)), d); };
  assert.ok(p("UPDATE Orders SET Qty = 0 FROM archive.Orders a WHERE a.Closed = 1", "tsql").why);
  assert.match(p("UPDATE dbo.T SET a = 1 FROM T WHERE T.b = 2", "tsql").count, /FROM T\nWHERE T\.b = 2;/);
  assert.match(p("UPDATE orders SET qty = archive.orders.qty FROM archive.orders WHERE archive.orders.id = orders.id", "pg").count, /FROM orders, archive\.orders\nWHERE/);
  assert.match(p("DELETE FROM t WHERE b IS NOT DISTINCT FROM x AND c = 1", "pg").count, /FROM t\nWHERE b IS NOT DISTINCT FROM x AND c = 1;/);
  for (const c of ["limit > 100", "output IS NULL", "option = 'A'"]) assert.ok(p("DELETE FROM t WHERE id = 1 AND " + c, "tsql").count.endsWith("WHERE id = 1 AND " + c + ";"), c);
  assert.match(p("UPDATE t SET active = 0, limit = 5 WHERE id = 1", "tsql").rows, /5 AS \[limit \(new\)\]/);
  assert.match(p("UPDATE t SET a = 1 WHERE id = 1 LIMIT 5", "pg").notes.join(), /LIMIT/);
  assert.ok(p("DELETE FROM t WHERE a = 1 AND", "tsql").why);
});

test("review: hostile input stays fast", () => {
  const at = Date.now();
  for (const sql of ["BEGIN;" + "END;".repeat(50000), "DELETE FROM t WHERE " + "(".repeat(50000) + "1=1" + ")".repeat(50000), "(DELETE FROM t ".repeat(8000)]) Safe.check(sql);
  assert.ok(Date.now() - at < 3000);
});
