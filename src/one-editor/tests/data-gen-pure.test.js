// Run: node --test src/one-editor/tests/data-gen-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const DW = "../data-workbench/js/";
const files = ["js/extras/json-to-json-schema.js", "js/core/sql-ddl-tokenizer-pure.js", "js/core/sql-ddl-column-parser-pure.js", "js/core/sql-ddl-script-parser-pure.js", "js/core/sql-ddl-to-dbml-pure.js", "js/extras/sql-ddl-to-erd-pure.js", "js/extras/fake-data-from-json-schema-pure.js", "js/extras/data-to-sql-statements.js", "js/extras/data-gen-engine-pure.js", "js/extras/data-gen-write-pure.js", "js/extras/data-gen-spec-pure.js"];
const tool = ["core/text-utils.js", "parsers/csv-parser.js", "parsers/json-tolerant-parser.js"].map(f => DW + f);
const { DataGenSpec: S, DataGen: G, DataGenWrite: W, FakeData, SqlDdlPure, JsonTool, CsvTool } = new Function("T", tool.map(read).join("\n") + "\n" + files.map(read).join("\n") + "\nreturn { DataGenSpec, DataGen, DataGenWrite, FakeData, SqlDdlPure, JsonTool, CsvTool };")((s, a) => s.replace(/\{(\w+)\}/g, (m, k) => a?.[k] ?? m));

const DDL = `CREATE TABLE dbo.customers (id INT IDENTITY(1,1) PRIMARY KEY, email VARCHAR(60) NOT NULL UNIQUE, full_name NVARCHAR(50) NOT NULL, note NVARCHAR(40) NULL);
CREATE TABLE dbo.orders (id BIGINT PRIMARY KEY, customer_id INT NOT NULL REFERENCES dbo.customers, side CHAR(4) NOT NULL CHECK (side IN ('BUY','SELL')), qty INT NOT NULL, price DECIMAL(18,2) NULL, created_at DATETIME2 NOT NULL, geo GEOGRAPHY NULL, total AS (qty * price));`;
const spec = (text, o = {}, name = "t.sql") => S.merge(S.read(text, name), S.clean(o)).spec;
const all = (sp, o) => { const r = W.files(sp, o); return { ...r, text: Object.fromEntries(r.files.map(f => [f.name, f.parts.join("")])) }; };

test("DDL: keys, foreign key without a column, CHECK IN, computed and unknown columns", () => {
  const r = S.read(DDL, "x.sql"), [c, o] = r.tables, by = Object.fromEntries(o.cols.map(x => [x.name, x]));
  assert.deepEqual(c.keys, [["id"], ["email"]]);
  assert.deepEqual([c.cols[0].rule, c.cols[0].auto, c.cols[1].rule, c.cols[2].rule], ["seq", true, "email", "name"]);
  assert.deepEqual([by.customer_id.rule, by.customer_id.p.t, by.customer_id.p.c], ["fk", "customers", "id"]);
  assert.deepEqual([by.side.rule, by.side.p.items, by.total, by.geo.rule], ["list", "BUY|SELL", undefined, "empty"]);
  assert.deepEqual(r.notes.map(n => [n.code, n.col]).sort(), [["calc", "total"], ["noinfer", "geo"]]);
});

test("100 parents, 1000 children: no orphan, unique keys, same data for any batch size", () => {
  const sp = spec(DDL, { over: { orders: { n: 1000, cols: {} } } });
  const a = all(sp, { format: "json", batch: 1 }), b = all(sp, { format: "json", batch: 777 });
  assert.deepEqual(a.text, b.text);
  const cust = JSON.parse(a.text["customers.json"]), ord = JSON.parse(a.text["orders.json"]), ids = new Set(cust.map(c => c.id));
  assert.deepEqual([cust.length, ord.length, ids.size, new Set(cust.map(c => c.email)).size, new Set(ord.map(o => o.id)).size], [100, 1000, 100, 100, 1000]);
  assert.ok(ord.every(o => ids.has(o.customer_id) && ["BUY", "SELL"].includes(o.side) && /^\d{4}-\d\d-\d\dT/.test(o.created_at)));
  assert.ok(ord.some(o => o.price === null) && a.bad === 0);
  assert.notDeepEqual(all({ ...sp, seed: "2" }, { format: "json" }).text, a.text);
  assert.ok(Math.max(...ord.map(o => Date.parse(o.created_at + "Z"))) < Date.parse(sp.base) + 86400000);
});

test("error cases: every reported row breaks its rule, no other row does, none on referenced keys", () => {
  const sp = spec(DDL, { err: 20, over: { orders: { n: 1000, cols: { price: { nul: 0 } } } } });
  const r = all(sp, { format: "json" }), cust = JSON.parse(r.text["customers.json"]), ord = JSON.parse(r.text["orders.json"]);
  const rep = r.text["errors.csv"].trim().split("\n").slice(1).map(l => l.split(","));
  assert.equal(rep.length, r.bad);
  assert.ok(r.bad > 120 && !rep.some(x => x[0] === "customers" && x[2] === "id"));
  const ids = new Set(cust.map(c => c.id)), seen = new Set(), broken = new Set();
  ord.forEach((o, i) => {
    const bad = typeof o.id !== "number" || seen.has(o.id) || !ids.has(o.customer_id) || !["BUY", "SELL"].includes(o.side) || typeof o.qty !== "number" || o.qty > 5000 || (o.price !== null && (typeof o.price !== "number" || o.price > 1000)) || o.created_at == null || isNaN(Date.parse(o.created_at));
    seen.add(o.id);
    if (bad) broken.add(i + 1);
  });
  assert.deepEqual([...broken, ...rep.filter(x => x[0] === "orders" && !broken.has(+x[1])).map(x => x.join())], rep.filter(x => x[0] === "orders").map(x => +x[1]));
  const kinds = new Set(rep.map(x => x[3]));
  for (const k of ["null", "dup", "orphan", "range", "list", "date", "length", "type"]) assert.ok(kinds.has(k), k);
});

test("cycles: key cycle blocks, table cycle and a self reference are reported, data still valid", () => {
  const codes = sp => G.plan(sp).issues.map(i => i.level + ":" + i.code);
  assert.deepEqual(codes(spec("create table a (id int primary key references b(id)); create table b (id int primary key references a(id));")), ["error:keycycle", "warn:tablecycle"]);
  const two = spec("create table a (id int primary key, b_id int references b(id)); create table b (id int primary key, a_id int not null references a(id)); create table c (id int primary key, a_id int references a(id));");
  assert.deepEqual(G.plan(two).issues.map(i => i.table), ["a ↔ b"]);
  assert.throws(() => W.files(spec("create table a (id int primary key references b(id)); create table b (id int primary key references a(id));"), { format: "json" }), { code: "issues" });
  const self = spec("create table emp (id int primary key, boss_id int references emp(id));"), rows = JSON.parse(all(self, { format: "json" }).text["emp.json"]);
  assert.ok(rows[0].boss_id === null && rows.slice(1).every(r => r.boss_id === null || r.boss_id < r.id));
});

test("keys of foreign keys only: distinct pairs, or a reported limit", () => {
  const ddl = "create table a (id int primary key); create table b (id int primary key); create table ab (a_id int references a(id), b_id int references b(id), primary key (a_id, b_id));";
  const over = n => ({ over: { a: { n: 10, cols: {} }, b: { n: 7, cols: {} }, ab: { n, cols: {} } } });
  const rows = JSON.parse(all(spec(ddl, over(70)), { format: "json" }).text["ab.json"]);
  assert.equal(new Set(rows.map(r => r.a_id + "-" + r.b_id)).size, 70);
  assert.deepEqual(G.plan(spec(ddl, over(71))).issues.map(i => [i.code, i.max]), [["combos", 70]]);
  const comp = spec("create table p (x int, y int, primary key (x, y)); create table q (id int primary key, px int, py int, foreign key (px, py) references p(x, y));", { over: { q: { cols: { px: { nul: 0 }, py: { nul: 0 } } } } });
  const t = all(comp, { format: "json" }).text, P = new Set(JSON.parse(t["p.json"]).map(r => r.x + "," + r.y));
  assert.ok(P.size === 100 && JSON.parse(t["q.json"]).every(r => P.has(r.px + "," + r.py)));
});

test("unique columns that cannot be unique are refused", () => {
  const sp = spec("id:id, side:side", { over: { t: { cols: { side: { rule: "list", p: { items: "A|B" }, uniq: true } } } } }, "t.txt");
  assert.deepEqual(G.plan(sp).issues.map(i => [i.code, i.max]), [["unique", 2]]);
});

test("round trip: null, quotes, comma, line break, Unicode in CSV / JSONL / INSERT", () => {
  const over = { t: { n: 3, cols: { a: { rule: "const", p: { v: `O'Brien, "x"\nĐà Nẵng 🚀` } }, b: { rule: "empty", p: {} }, c: { rule: "const", p: { v: "" } }, d: { rule: "viname", p: {} } } } }, sp = spec("id:id, a, b, c, d", { over }, "t.txt");
  const csv = CsvTool.parse(all(sp, { format: "csv" }).text["t.csv"]).rows, want = JSON.parse(all(sp, { format: "json" }).text["t.json"]);
  assert.deepEqual([csv.length, csv[1][1], csv[1][2], csv[1][3], csv[1][4]], [4, `O'Brien, "x"\nĐà Nẵng 🚀`, "", "", want[0].d]);
  assert.match(all(sp, { format: "csv" }).text["t.csv"], /,,"",/);
  assert.deepEqual(all(sp, { format: "jsonl" }).text["t.jsonl"].trim().split("\n").map(l => JSON.parse(l)), want);
  assert.equal(want[0].b, null);
  assert.match(all(sp, { format: "sql", dialect: "tsql", name: "x" }).text["x.sql"], /\(1, N'O''Brien, "x"\nĐà Nẵng 🚀', NULL, '', N'/);
});

test("INSERT: parents first, IDENTITY_INSERT, statements of 500 rows", () => {
  const sp = spec("create table o (id int primary key, c_id int not null references c(id)); create table c (id int identity primary key);", { over: { c: { n: 501, cols: {} } } }), sql = all(sp, { format: "sql", dialect: "tsql", name: "x" }).text["x.sql"];
  assert.ok(sql.indexOf("INTO [c]") < sql.indexOf("INTO [o]") && /^SET IDENTITY_INSERT \[c\] ON;/.test(sql));
  assert.equal(sql.match(/INSERT INTO \[c\]/g).length, 2);
});

test("JSON Schema, JSON sample, column list; a bad source is refused; rules of a link are cleaned", () => {
  const sc = S.read(JSON.stringify({ type: "object", required: ["id"], properties: { id: { type: "integer" }, tag: { enum: ["x", "y"] }, box: { type: "object", properties: { w: { type: "number" } } }, code: { type: "string", pattern: "^AB\\d{3}$" } } }), "s.json");
  assert.deepEqual([sc.kind, ...sc.tables[0].cols.map(c => c.rule)], ["schema", "seq", "list", "nested", "pattern"]);
  assert.match(JSON.parse(all(S.merge(sc, S.clean({})).spec, { format: "json" }).text["s.json"])[0].code, /^AB\d{3}$/);
  const smp = S.read('[{"type":"A","id":1,"email":"a@example.com","when":"2026-01-02"},{"type":"B","id":2,"email":null}]', "s.json");
  assert.deepEqual([smp.kind, ...smp.tables[0].cols.map(c => c.rule)], ["sample", "word", "seq", "email", "date"]);
  assert.throws(() => S.read("hello world. This is: not a table!", "a.txt"), { code: "none" });
  const o = S.clean({ seed: 5, err: 999, format: "exe", over: { t: { n: 1e9, cols: { a: { rule: "nested", p: { schema: {} }, nul: 200 }, b: { rule: "seq", p: { from: "2", evil: "x" } } } } } });
  assert.deepEqual([o.seed, o.err, o.format, o.over.t.n, o.over.t.cols], ["5", 50, "json", 100000, { a: {}, b: { rule: "seq", p: { from: "2" } } }]);
});

test("byte cap: refused with the place, nothing partial; preview is cut and says so", () => {
  const sp = spec("id:id, name:name", { over: { t: { n: 5000, cols: {} } } }, "t.txt");
  assert.throws(() => W.files(sp, { format: "csv", maxBytes: 1000 }), e => e.code === "bytes" && e.table === "t");
  const p = W.preview(sp, { format: "json", limit: 1000, sample: 100, show: "t" });
  assert.deepEqual([p.cut, p.total, JSON.parse(p.text).length, p.samples[0].length], [true, 5000, 100, 3]);
});

test("100,000 small rows stay quick; the old op gives the same rows for the same seed", () => {
  const t0 = Date.now(), r = W.files(spec("id:id, name:name, email:email, qty:qty, price:price, d:date", { over: { t: { n: 100000, cols: {} } } }, "t.txt"), { format: "csv" });
  assert.ok(r.rows === 100000 && Date.now() - t0 < 8000, Date.now() - t0 + " ms");
  assert.deepEqual(FakeData.fromColumns(FakeData.parseCols("id:uuid,name:name,price:price").cols, 2, "1"), OLD);
});
const OLD = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "fake-data-seed-1.json"), "utf8"));

test("review: composite keys, cut unique values, nulls under a foreign key, wide preview", () => {
  const codes = sp => G.plan(sp).issues.filter(i => i.level === "error").map(i => [i.code, i.col]);
  const ddl = "create table cal (yr int not null check (yr in (2025,2026)), mth int not null check (mth in (1,2,3,4,5,6)), on_off bit not null, primary key (yr, mth, on_off));";
  const full = n => spec(ddl, { over: { cal: { n, cols: {} } } }), rows = JSON.parse(all(full(24), { format: "json" }).text["cal.json"]);
  assert.equal(new Set(rows.map(r => [r.yr, r.mth, r.on_off].join())).size, 24);
  assert.deepEqual(codes(full(25)), [["combos", "yr + mth + on_off"]]);
  const dups = ["1", "2", "3", "4", "5"].flatMap(seed => {
    const bad = all(spec(ddl, { seed, err: 50, over: { cal: { n: 24, cols: {} } } }), { format: "json" }), out = JSON.parse(bad.text["cal.json"]);
    return bad.text["errors.csv"].split("\n").filter(l => /,dup,/.test(l)).map(l => l.split(",")).map(d => d[2] === "yr + mth + on_off" && JSON.stringify(out[d[1] - 1]) === JSON.stringify(out[d[4] - 1]));
  });
  assert.ok(dups.length && dups.every(Boolean));
  assert.deepEqual(codes(spec("create table a (id varchar(3) primary key);", { over: { a: { n: 2000, cols: { id: { rule: "seq", p: { from: 1, pre: "A" } } } } } })), [["short", "id"]]);
  const mail = JSON.parse(all(spec("create table m (email varchar(16) not null unique);", { over: { m: { n: 5000, cols: {} } } }), { format: "json" }).text["m.json"]);
  assert.ok(new Set(mail.map(x => x.email)).size === 5000 && mail.every(x => x.email.length <= 16));
  const uk = JSON.parse(all(spec("create table p (code varchar(20) null, id int primary key); create table c (id int primary key, code varchar(20) not null references p(code));", {}), { format: "json" }).text["c.json"]);
  assert.ok(uk.every(x => x.code !== null));
  assert.deepEqual(["decimal(4,4)", "varchar(9) check (v in ('a,b'))"].map(x => { const c = S.read("create table t (v " + x + ");", "t.sql").tables[0].cols[0]; return c.p.max ?? G.items(c.p).join("/"); }), [0.9999, "a,b"]);
  const wide = W.preview(spec("id:id, v:word", { over: { t: { n: 9000, cols: { v: { rule: "const", p: { v: "x".repeat(2000) } } } } } }, "t.txt"), { format: "csv", limit: 10000, sample: 100, show: "t" });
  assert.ok(wide.cut && wide.text.length < 1e6);
});
