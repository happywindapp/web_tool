// Run: node --test src/one-editor/tests/sql-plan-pure.test.js   (times and shares in these tests are worked out by hand)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8"), DW = "../data-workbench/js/";
const files = [DW + "core/text-utils.js", DW + "parsers/json-tolerant-parser.js", DW + "parsers/markup-tolerant-parser.js", "js/core/paste-content-detect-pure.js", "js/core/sql-token-stream-pure.js", "js/extras/sql-plan-mssql-read-pure.js", "js/extras/sql-plan-postgres-read-pure.js", "js/extras/sql-plan-model-pure.js", "js/extras/phase-30-plan-demos.js"];
const { PlanMssql, PlanPg, SqlPlan, PowerDemos } = new Function("T", "const PowerDemos = {};\n" + files.map(read).join("\n") + "\nreturn { PlanMssql, PlanPg, SqlPlan, PowerDemos };")((s, a) => s.replace(/\{(\w+)\}/g, (m, k) => a?.[k] ?? m));
const sample = k => PowerDemos[k].payload().views[0][0].t;
const plan = text => SqlPlan.build((SqlPlan.detect(text.slice(0, 4096)) === "mssql" ? PlanMssql : PlanPg).read(text));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.011, `${msg}: ${a} ≠ ${b}`);
const ids = st => st.flags.map(f => f.id).sort();
const fails = (text, want) => { try { plan(text); } catch (e) { for (const [k, v] of Object.entries(want)) assert.equal(e[k], v, `${k} of ${e.code} ${e.line} ${e.detail}`); return; } assert.fail("no error for " + text.slice(0, 60)); };

// The text sample as EXPLAIN (FORMAT JSON) would print it.
const JSON_PLAN = [{ Plan: { "Node Type": "Limit", "Parallel Aware": false, "Async Capable": false, "Startup Cost": 2000.1, "Total Cost": 2000.15, "Plan Rows": 20, "Plan Width": 48, "Actual Startup Time": 250.1, "Actual Total Time": 250.12, "Actual Rows": 20, "Actual Loops": 1, "Shared Hit Blocks": 1200, "Shared Read Blocks": 800, "Temp Read Blocks": 300, Plans: [
  { "Node Type": "Seq Scan", "Parent Relationship": "InitPlan", "Subplan Name": "CTE recent", "Parallel Aware": false, "Relation Name": "orders", Alias: "o", "Startup Cost": 0, "Total Cost": 1500, "Plan Rows": 500, "Plan Width": 32, "Actual Startup Time": 0.02, "Actual Total Time": 90, "Actual Rows": 60000, "Actual Loops": 1, Filter: "((trade_date >= '2026-11-01'::date) AND ((account_no)::numeric = '1234567'::numeric))", "Rows Removed by Filter": 940000 },
  { "Node Type": "Sort", "Parent Relationship": "Outer", "Total Cost": 501, "Plan Rows": 100, "Plan Width": 48, "Actual Total Time": 250.1, "Actual Rows": 20, "Actual Loops": 1, "Sort Key": ["r.amount DESC"], "Sort Method": "external merge", "Sort Space Used": 5120, "Sort Space Type": "Disk", Plans: [
    { "Node Type": "Nested Loop", "Parent Relationship": "Outer", "Join Type": "Inner", "Total Cost": 480, "Plan Rows": 100, "Plan Width": 48, "Actual Total Time": 200, "Actual Rows": 60000, "Actual Loops": 1, Plans: [
      { "Node Type": "CTE Scan", "Parent Relationship": "Outer", "CTE Name": "recent", Alias: "r", "Total Cost": 10, "Plan Rows": 500, "Plan Width": 32, "Actual Total Time": 100, "Actual Rows": 60000, "Actual Loops": 1 },
      { "Node Type": "Index Scan", "Parent Relationship": "Inner", "Scan Direction": "Forward", "Index Name": "customers_pkey", "Relation Name": "customers", Alias: "c", "Total Cost": 0.5, "Plan Rows": 1, "Plan Width": 20, "Actual Total Time": 0.001, "Actual Rows": 1, "Actual Loops": 60000, "Index Cond": "(id = r.customer_id)" }] }] }] },
  "Planning Time": 0.5, Triggers: [], "Execution Time": 252 }];

test("PostgreSQL: text and JSON of one plan give the same nodes, rows, times, flags", () => {
  const slim = p => p.statements.map(s => ({ total: s.totalMs, plan: s.planMs, flags: ids(s), nodes: s.nodes.map(n => [n.op, n.object, n.depth, n.estRows, n.actRows, n.loops, n.total, n.self, n.pct, n.read]) }));
  const a = plan(sample("sql-plan-pg")), b = plan(JSON.stringify(JSON_PLAN, null, 2));
  assert.deepEqual(slim(a), slim(b));
  // psql prints the JSON cell with + at line ends, pgAdmin quotes each line of the text.
  assert.deepEqual(slim(plan(" QUERY PLAN \n----\n " + JSON.stringify(JSON_PLAN, null, 2).split("\n").join("+\n ") + "\n(1 row)\n")), slim(b));
  assert.deepEqual(slim(plan('"QUERY PLAN"\n' + sample("sql-plan-pg").split("\n").slice(2, -2).map(l => '"' + l.slice(1).replace(/"/g, '""') + '"').join("\n"))), slim(a));
});

test("PostgreSQL: own times by hand — CTE time belongs to its scan, loops multiply", () => {
  const s = plan(sample("sql-plan-pg")).statements[0], self = Object.fromEntries(s.nodes.map(n => [n.op, n.self]));
  near(self.Limit, 0.02, "Limit"); near(self.Sort, 50.1, "Sort"); near(self["Nested Loop"], 40, "Nested Loop"); near(self["CTE Scan"], 10, "CTE Scan"); near(self["Index Scan"], 60, "Index Scan"); near(self["Seq Scan"], 90, "Seq Scan");
  near(s.nodes.reduce((x, n) => x + n.pct, 0), 100, "sum");
  assert.deepEqual(s.top.map(n => n.op), ["Seq Scan", "Index Scan", "Sort", "Nested Loop", "CTE Scan"]);
  assert.deepEqual(ids(s), ["convert", "estimate", "estimate", "estimate", "loops", "spill", "waste"]);
  assert.equal(s.nodes.find(n => n.op === "Seq Scan").read, 1000000);
});

test("PostgreSQL parallel: loops of the workers do not count as elapsed time", () => {
  const s = plan(`Gather  (cost=1000.00..9000.00 rows=3000 width=8) (actual time=1.000..100.000 rows=3000 loops=1)
  Workers Planned: 2
  Workers Launched: 2
  ->  Nested Loop  (cost=0.00..8000.00 rows=1250 width=8) (actual time=0.500..95.000 rows=1000 loops=3)
        ->  Parallel Seq Scan on a  (cost=0.00..5000.00 rows=1250 width=8) (actual time=0.010..50.000 rows=1000 loops=3)
              Filter: ((code)::text = 'x'::text)
              Rows Removed by Filter: 10
        ->  Index Only Scan using b_pk on b  (cost=0.10..0.20 rows=1 width=4) (actual time=0.010..0.012 rows=1 loops=3000)
Execution Time: 101.000 ms`).statements[0], [g, nl, scan, ix] = s.nodes;
  near(g.self, 5, "Gather"); near(nl.self, 33, "Nested Loop"); near(scan.self, 50, "scan"); near(ix.total, 12, "index: 0.012 × 3000 / 3");
  assert.equal(scan.actRows, 3000);
  // varchar shown as ::text can still use an index; 3,000 loops on the inner side are flagged.
  assert.deepEqual(ids(s), ["loops"]);
});

test("PostgreSQL: estimate only, never executed, subplans, several plans, trigger and settings lines", () => {
  const est = plan("Seq Scan on t  (cost=0.00..10.00 rows=1000 width=4)\n  Filter: (a > 5)").statements[0];
  assert.equal(est.actual, false); assert.deepEqual(ids(est), []); assert.equal(est.by, "cost"); assert.equal(est.nodes[0].pct, 100);
  const s = plan(`Result  (cost=0.00..5.00 rows=1 width=4) (actual time=5.000..5.000 rows=1 loops=1)
  InitPlan 1 (returns $0)
    ->  Aggregate  (cost=0.00..1.00 rows=1 width=4) (actual time=2.000..2.000 rows=1 loops=1)
          ->  Seq Scan on a  (cost=0.00..1.00 rows=1 width=4) (actual time=1.000..1.000 rows=1 loops=1)
  ->  Seq Scan on b  (cost=0.00..1.00 rows=500 width=4) (never executed)
        Filter: (SubPlan 2)
        SubPlan 2
          ->  Seq Scan on c  (cost=0.00..1.00 rows=1 width=4) (never executed)
Settings: work_mem = '64MB'
Planning Time: 1 ms
Trigger audit_trg: time=3.000 calls=1
Execution Time: 9.000 ms
Seq Scan on second  (cost=0.00..1.00 rows=1 width=4) (actual rows=1 loops=1)
Execution Time: 1.000 ms`);
  assert.equal(s.statements.length, 2);
  assert.deepEqual(s.statements[0].nodes.map(n => [n.object, n.depth, n.loops]), [["", 0, 1], ["", 1, 1], ["a", 2, 1], ["b", 1, 0], ["c", 2, 0]]);
  assert.deepEqual(ids(s.statements[0]), []);
  assert.deepEqual(s.statements[0].info, [["Settings", "work_mem = '64MB'"], ["Trigger audit_trg", "time=3.000 calls=1"]]);
});

test("PostgreSQL: a cut or broken plan names the line, never a partial tree", () => {
  fails(sample("sql-plan-broken"), { code: "cut", line: 12, detail: "Nested Loop" });
  const t = sample("sql-plan-pg");
  fails(t.slice(0, t.indexOf("(actual time=0.030") + 10), { code: "broken", line: 13 });
  fails(JSON.stringify(JSON_PLAN, null, 2).slice(0, 900), { code: "broken" });
  fails('[{"Plan": {"Node Type": "Limit", "Plans": [{"x": 1}]}}]', { code: "badnode", detail: "Plan.Plans[0]" });
  fails("hello", { code: "empty" });
  const noEnd = plan(t.slice(0, t.indexOf(" Planning Time"))).statements[0];
  assert.equal(noEnd.cut, true);
});

test("SQL Server: threads, cumulative time, key lookup, missing index, conversion, spill, parameters", () => {
  const p = plan(sample("sql-plan-mssql")), [s, second] = p.statements;
  assert.equal(p.statements.length, 2);
  assert.deepEqual(s.nodes.map(n => [n.op, n.actRows, n.loops, n.self]), [["Sort", 5000, 1, 300], ["Nested Loops", 5000, 1, 50], ["Index Scan", 5000, 2, 200], ["Key Lookup", 5000, 5000, 250]]);
  near(s.nodes.reduce((x, n) => x + n.pct, 0), 100, "sum"); near(s.nodes[0].pct, 37.5, "Sort");
  assert.equal(s.nodes[2].read, 100000); assert.equal(s.nodes[2].object, "dbo.Orders.IX_Orders_Customer o"); assert.equal(s.nodes[3].estRows, 50);
  assert.deepEqual(ids(s), ["convert", "estimate", "estimate", "estimate", "estimate", "index", "loops", "spill", "waste"]);
  assert.equal(s.flags.find(f => f.id === "convert").node, 2);
  assert.equal(SqlPlan.indexSql(s.missing[0]), "CREATE NONCLUSTERED INDEX [IX_Orders_Status]\nON [dbo].[Orders] ([Status])\nINCLUDE ([OrderNo], [Price], [CustomerId]);");
  assert.deepEqual([s.params[0].compiled, s.params[0].runtime, s.dop, s.totalMs], ["N'ORD-0001'", "N'ORD-7781'", 2, 820]);
  assert.ok(s.sql.includes("\r\nFROM dbo.Orders o") && s.nodes[3].props.some(x => x.k === "FutureAttribute" && x.v === "kept"));
  assert.deepEqual(second.nodes.map(n => n.self), [3, 6]);
});

test("SQL Server: batch mode times are own times; estimated plan; broken file", () => {
  const op = (id, name, ms, mode, inner = "") => `<RelOp NodeId="${id}" PhysicalOp="${name}" EstimateRows="10" EstimatedTotalSubtreeCost="${3 - id}"><RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="10" ActualExecutions="1" ActualElapsedms="${ms}" ActualExecutionMode="${mode}" /></RunTimeInformation><X>${inner}</X></RelOp>`;
  const doc = body => `<ShowPlanXML xmlns="x"><BatchSequence><Batch><Statements><StmtSimple StatementText="SELECT 1"><QueryPlan>${body}</QueryPlan></StmtSimple></Statements></Batch></BatchSequence></ShowPlanXML>`;
  const s = plan(doc(op(0, "Top", 100, "Row", op(1, "Hash Match", 30, "Batch", op(2, "Scan", 50, "Batch"))))).statements[0];
  assert.deepEqual(s.nodes.map(n => n.self), [20, 30, 50]);
  const est = plan(doc('<RelOp NodeId="0" PhysicalOp="Nested Loops" EstimateRows="1" EstimatedTotalSubtreeCost="10"><NestedLoops><RelOp NodeId="1" PhysicalOp="A" EstimateRows="1" EstimatedTotalSubtreeCost="2"/><RelOp NodeId="2" PhysicalOp="B" EstimateRows="1" EstimateRebinds="1999" EstimatedTotalSubtreeCost="5"/></NestedLoops></RelOp>')).statements[0];
  assert.deepEqual([est.actual, est.by, est.nodes.map(n => n.pct), ids(est)], [false, "cost", [30, 20, 50], ["loops"]]);
  const x = sample("sql-plan-mssql");
  fails(x.slice(0, x.indexOf("<NestedLoops")), { code: "broken" });
  fails(x.slice(0, 700), { code: "broken" });
  fails("<ShowPlanXML><BatchSequence/></ShowPlanXML>", { code: "empty" });
});

test("detect and mask", () => {
  assert.equal(SqlPlan.detect('<?xml version="1.0"?>\n<ShowPlanXML xmlns="x">'), "mssql");
  assert.equal(SqlPlan.detect(JSON.stringify(JSON_PLAN)), "pg");
  assert.equal(SqlPlan.detect('{"Plan": {"name": "Gold"}}'), "");
  assert.equal(SqlPlan.detect("-> Table scan on t  (cost=0.35 rows=1)"), "");
  assert.equal(SqlPlan.mask("SELECT 'a''b', 12.5 /* secret */ FROM t1 -- x\nWHERE a = N'z' AND b = @p"), "SELECT '?', ? FROM t1\nWHERE a = '?' AND b = @p");
  assert.equal(SqlPlan.mask("SELECT 'cut off here"), "SELECT '?'");
});

test("mask: server and database names, double quoted strings, nested comments, COPY rows", () => {
  const m = SqlPlan.mask;
  assert.equal(m("SELECT 1 FROM [SRV-01].[ProdDb].dbo.t JOIN ProdDb..u ON u.a = dbo.t.a"), "SELECT ? FROM dbo.t JOIN .u ON u.a = t.a".replace(" JOIN .u", " JOIN ProdDb..u"));
  assert.equal(m("CONVERT_IMPLICIT(nvarchar(20),[SecretDb].[dbo].[Orders].[OrderNo],0)=[@no]", { keep: 3 }), "CONVERT_IMPLICIT(nvarchar(?),[dbo].[Orders].[OrderNo],?)=[@no]");
  assert.equal(m('WHERE a = "john secret"', { dq: true }), "WHERE a = '?'"); assert.equal(m('WHERE "a" = 1'), 'WHERE "a" = ?');
  assert.ok(!/secret/.test(m("/* x /* y */ secret */ select 1"))); assert.ok(!/ProdDb/.test(m("USE [ProdDb]")));
});

test("sharing finds a plan anywhere, in every EXPLAIN format", () => {
  const has = new Function(read("js/core/paste-content-detect-pure.js") + "\nreturn PasteDetect.hasPlan;")();
  const long = "NOTICE: x\n".repeat(900);
  for (const t of [long + "Seq Scan on t  (cost=0.00..1.00 rows=1 width=4)", long + sample("sql-plan-mssql"), 'EXPLAIN SELECT 1;\n[{"Plan": {"Node Type": "Seq Scan"}}]', "Seq Scan on t (actual time=0.01..0.02 rows=5 loops=1)", "Seq Scan on t (actual rows=5 loops=1)", "- Plan:\n    Node Type: \"Seq Scan\"\n", '<explain xmlns="http://www.postgresql.org/2009/explain"><Query><Plan><Node-Type>Seq Scan</Node-Type>']) assert.ok(has(t), t.slice(-80));
  for (const t of ["", "SELECT 1", "the cost=5 rows=3 note", '{"node":"type"}']) assert.ok(!has(t), t);
  assert.equal(SqlPlan.detect('{"Query Text": "' + "x".repeat(900) + '", "Plan": {"Node Type": "Seq Scan"}}'), "pg");
  assert.equal(SqlPlan.detect("Seq Scan on t (actual time=0.01..0.02 rows=5 loops=1)"), "pg");
});

test("SQL Server: an operator without counters hides nothing from its parent", () => {
  const op = (i, name, ms, kid = "") => `<RelOp NodeId="${i}" PhysicalOp="${name}" LogicalOp="${name}" EstimateRows="1" EstimatedTotalSubtreeCost="1">${ms === null ? "" : `<RunTimeInformation><RunTimeCountersPerThread Thread="0" ActualRows="1" ActualExecutions="1" ActualElapsedms="${ms}" ActualCPUms="1"/></RunTimeInformation>`}<X>${kid}</X></RelOp>`;
  const st = s => `<StmtSimple StatementText="s">${s}</StmtSimple>`, p = plan(`<ShowPlanXML xmlns="x"><BatchSequence><Batch><Statements>${st(`<QueryPlan>${op(0, "Sort", 100, op(1, "Compute Scalar", null, op(2, "Clustered Index Scan", 95)))}</QueryPlan>`)}${st("")}</Statements></Batch></BatchSequence></ShowPlanXML>`);
  assert.deepEqual(p.statements[0].nodes.map(n => n.self), [5, null, 95]); assert.equal(p.left, 1);
});

test("PostgreSQL: an InitPlan is paid where its value is read; inner loops of an estimate; rounded rows; spill", () => {
  let s = plan("Aggregate  (cost=1.00..2.00 rows=1 width=8) (actual time=100.0..100.0 rows=1 loops=1)\n  InitPlan 1 (returns $0)\n    ->  Seq Scan on big  (cost=1.00..2.00 rows=1 width=8) (actual time=90.0..90.0 rows=1 loops=1)\n  ->  Seq Scan on small  (cost=1.00..2.00 rows=1 width=8) (actual time=91.0..98.0 rows=1 loops=1)\n        Filter: (v > $0)\nExecution Time: 100 ms\n").statements[0];
  assert.deepEqual(s.nodes.map(n => Math.round(n.self)), [2, 90, 8]);
  s = plan("Nested Loop  (cost=0.29..8470.00 rows=1000 width=8)\n  ->  Seq Scan on a  (cost=0.00..18.00 rows=1000 width=4)\n  ->  Index Scan using i on b  (cost=0.29..8.44 rows=1 width=4)\n(3 rows)\n").statements[0];
  assert.equal(s.top[0].op, "Index Scan"); assert.ok(s.top[0].pct > 99 && s.nodes.reduce((x, n) => x + n.pct, 0) <= 100.0001); assert.deepEqual(ids(s), ["loops"]); assert.equal(s.noEnd, false);
  s = plan("Nested Loop  (cost=0.29..8470.00 rows=2400 width=8) (actual time=1.0..9.0 rows=2400 loops=1)\n  ->  Seq Scan on a  (cost=0.00..18.00 rows=6000 width=4) (actual time=1.0..2.0 rows=6000 loops=1)\n  ->  Index Scan using i on b  (cost=0.29..8.44 rows=1 width=4) (actual time=0.001..0.001 rows=0 loops=6000)\nExecution Time: 9 ms\n").statements[0];
  assert.deepEqual(ids(s), ["loops"]);
  s = plan("HashAggregate  (cost=1.00..2.00 rows=9 width=8) (actual time=1.0..2.0 rows=9 loops=1)\n  Group Key: a\n  Planned Partitions: 32  Batches: 129  Memory Usage: 4241kB  Disk Usage: 23000kB\n  ->  Seq Scan on t  (cost=1.00..2.00 rows=9 width=8) (actual time=1.0..1.5 rows=9 loops=1)\nExecution Time: 2 ms\n").statements[0];
  assert.deepEqual(ids(s), ["spill"]);
});

test("PostgreSQL: an estimate cut in its last line is refused, an end nobody can see is said", () => {
  const head = "Append  (cost=0.00..2.00 rows=1 width=8)\n  ->  Seq Scan on t  (cost=0.00..1.00 rows=1 width=8)\n";
  assert.equal(plan(head).statements[0].noEnd, true);
  fails(head + "        Filter: ((a = 5) AND (b = 'x", { code: "cut", line: 3 }); fails(head + "  ->", { code: "broken" });
  for (const op of ["Append", "Insert on t", "Subquery Scan on q"]) fails(op + "  (cost=0.00..2.00 rows=1 width=8)\n", { code: "cut" });
  fails("Bitmap Heap Scan on t  (cost=0.00..2.00 rows=1 width=8)\n  ->  BitmapAnd  (cost=0.00..2.00 rows=1 width=0)\n        ->  Bitmap Index Scan on i  (cost=0.00..2.00 rows=1 width=0)\n", { code: "cut" });
  assert.equal(plan("Append  (cost=0.00..2.00 rows=1 width=8)\n  Subplans Removed: 4\n").statements.length, 1);
  const p = '{"Plan":{"Node Type":"Seq Scan"}}', two = plan(`[{"QUERY PLAN":[${p},${p}]},{"Utility":1}]`.replace('"QUERY PLAN"', '"QUERY PLAN"'));
  assert.equal(two.statements.length, 2); assert.equal(two.left, 1);
});

test("5,000 nodes and odd input stay fast", () => {
  let t = "Append  (cost=0.00..1.00 rows=1 width=4) (actual time=0.000..100.000 rows=1 loops=1)\n";
  for (let i = 0; i < 5000; i++) t += `  ->  Seq Scan on part_${i}  (cost=0.00..1.00 rows=1 width=4) (actual time=0.000..0.010 rows=1 loops=1)\n        Filter: (a = 'v${i}'::text)\n`;
  let at = Date.now();
  assert.equal(plan(t + "Execution Time: 1 ms").statements[0].nodes.length, 5001);
  assert.ok(Date.now() - at < 1500, "5,000 nodes " + (Date.now() - at));
  at = Date.now();
  try { plan("Seq Scan on t  (cost=0.00..1.00 rows=1 width=4)\n  Filter: (" + "( (a = 1) ".repeat(20000) + ")"); } catch { /* the time matters */ }
  assert.ok(Date.now() - at < 1500, "long filter " + (Date.now() - at));
});
