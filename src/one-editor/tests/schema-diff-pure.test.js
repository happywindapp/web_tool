// Run: node --test src/one-editor/tests/schema-diff-pure.test.js   (scripts are applied to a model by reading old DDL + script again; no database is used)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const files = ["js/core/sql-token-stream-pure.js", "js/core/sql-ddl-tokenizer-pure.js", "js/core/sql-ddl-column-parser-pure.js", "js/core/sql-ddl-script-parser-pure.js", "js/extras/sql-on-tabs-pure.js", "js/editor/sql-safety-pure.js", "js/extras/sql-dml-preview-pure.js", "js/core/schema-type-normalize-pure.js", "js/extras/sql-schema-read-pure.js", "js/core/schema-diff-pure.js", "js/core/schema-alter-script-pure.js"];
const T = (s, a) => s.replace(/\{(\w+)\}/g, (m, k) => a?.[k] ?? m);
const { SchemaNorm: N, SchemaRead: R, SchemaDiff: D, SchemaAlter: A, SqlTokens, SqlSafety } = new Function("T", files.map(read).join("\n") + "\nreturn { SchemaNorm, SchemaRead, SchemaDiff, SchemaAlter, SqlTokens, SqlSafety };")(T);
const model = (sql, d, lang, cross) => R.model(R.scan(sql, lang), d, cross);
const diff = (a, b, d) => D.compare(model(a, d), model(b, d));
const flat = r => [...r.tables.flatMap(t => t.state !== "change" ? [`${t.state} ${t.name}`] : [...t.cols.map(c => `${t.name}.${c.name} ${c.state}${c.changes.map(x => " " + x.what).join("")}`), ...t.keys.map(k => `${t.name} ${k.state} ${k.kind}`)]), ...r.enums.map(e => `${e.state} type ${e.name}`)].sort();
const throws = (sql, code) => { try { R.model(R.scan(sql), "tsql"); } catch (e) { assert.equal(e.code, code, e.stack); return e; } assert.fail("no error: " + sql); };

const SSMS = `USE [Demo]
GO
SET ANSI_NULLS ON
GO
CREATE TABLE [dbo].[customers](
	[id] [int] IDENTITY(1,1) NOT NULL,
	[full_name] [varchar](100) NOT NULL,
	[limit_amt] [decimal](18, 2) NOT NULL,
	[joined] [date] NULL,
 CONSTRAINT [PK_customers] PRIMARY KEY CLUSTERED ([id] ASC) WITH (PAD_INDEX = OFF) ON [PRIMARY]
) ON [PRIMARY]
GO
CREATE TABLE [dbo].[orders](
	[id] [bigint] NOT NULL,
	[customer_id] [int] NOT NULL,
	[side] [char](1) NOT NULL,
	[status] [varchar](10) NOT NULL,
 CONSTRAINT [PK_orders] PRIMARY KEY CLUSTERED ([id] ASC)
)
GO
ALTER TABLE [dbo].[customers] ADD  CONSTRAINT [DF_lim]  DEFAULT ((0)) FOR [limit_amt]
GO
ALTER TABLE [dbo].[orders] ADD  DEFAULT ('NEW') FOR [status]
GO
CREATE NONCLUSTERED INDEX [IX_orders_customer] ON [dbo].[orders] ([customer_id] ASC, [status] DESC)
GO
ALTER TABLE [dbo].[orders]  WITH CHECK ADD  CONSTRAINT [FK_orders_customers] FOREIGN KEY([customer_id])
REFERENCES [dbo].[customers] ([id]) ON DELETE CASCADE
GO
ALTER TABLE [dbo].[orders] CHECK CONSTRAINT [FK_orders_customers]
GO
`;
const DUMP = `SET statement_timeout = 0;
CREATE TABLE public.orders (
    side character(1) NOT NULL,
    id bigint NOT NULL,
    status character varying(10) DEFAULT 'NEW'::character varying NOT NULL,
    customer_id integer NOT NULL
);
CREATE TABLE public.customers (
    id integer NOT NULL,
    full_name character varying(100) NOT NULL,
    limit_amt numeric(18,2) DEFAULT 0 NOT NULL,
    joined date
);
ALTER TABLE public.customers ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (START WITH 1);
COPY public.customers (id, full_name) FROM stdin;
1	O'Brien (
\\.
ALTER TABLE ONLY public.customers ADD CONSTRAINT customers_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.orders ADD CONSTRAINT orders_pkey PRIMARY KEY (id);
CREATE INDEX orders_customer_idx ON public.orders USING btree (customer_id, status DESC);
ALTER TABLE ONLY public.orders ADD CONSTRAINT orders_customer_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
`;

test("the same tables from SSMS and from pg_dump are one model; order of columns and statements does not count", () => {
  assert.equal(R.scan(SSMS).dialect, "tsql"); assert.equal(R.scan(DUMP).dialect, "pg");
  const a = model(SSMS, "tsql", "", true), b = model(DUMP, "pg", "", true), r = D.compare(a, b);
  assert.deepEqual(flat(r), []); assert.equal(r.stats.same, 2);
  assert.deepEqual(flat(D.compare(b, a)), []);
  assert.equal(DUMP.slice(b.tables.find(t => t.name === "customers").cols[2].at).startsWith("limit_amt"), true);
});

test("types, defaults and expressions that mean the same", () => {
  const pg = [["int4", "integer"], ["character varying(20)", "varchar(20)"], ["decimal(10,2)", "numeric(10,2)"], ["numeric(10)", "decimal(10,0)"], ["timestamp without time zone", "timestamp"], ["timestamp(3) with time zone", "timestamptz(3)"], ["bool", "boolean"], ["float8", "double precision"], ["_".slice(1) + "int4[]", "integer[]"], ["bpchar", "char(1)"], ["serial", "int"]];
  for (const [a, b] of pg) assert.equal(N.type(a, "pg").key, N.type(b, "pg").key, a);
  const ms = [["decimal", "numeric(18,0)"], ["varchar", "varchar(1)"], ["datetime2", "datetime2(7)"], ["float(53)", "float"], ["float(24)", "real"], ["integer", "int"], ["nvarchar(max)", "NVARCHAR (MAX)"], ["sysname", "nvarchar(128)"]];
  for (const [a, b] of ms) assert.equal(N.type(a, "tsql").key, N.type(b, "tsql").key, a);
  for (const [a, b] of [["varchar", "varchar(1)"], ["varchar(10)", "varchar(20)"], ["timestamp", "timestamptz"], ["integer", "integer[]"]]) assert.notEqual(N.type(a, "pg").key, N.type(b, "pg").key, a + " / " + b);
  const same = (a, b, d) => assert.deepEqual(flat(diff(`CREATE TABLE t (c ${a})`, `CREATE TABLE t (c ${b})`, d)), [], a + " / " + b);
  same("int DEFAULT ((0))", "int DEFAULT 0", "tsql"); same("numeric(9,2) DEFAULT 0.00", "numeric(9,2) DEFAULT '0'::numeric", "pg"); same("varchar(3) DEFAULT 'a'::character varying", "varchar(3) DEFAULT 'a'", "pg");
  same("datetime DEFAULT (getdate())", "datetime DEFAULT CURRENT_TIMESTAMP", "tsql"); same("timestamp DEFAULT now()", "timestamp DEFAULT CURRENT_TIMESTAMP", "pg"); same("int DEFAULT NULL", "int", "tsql"); same("nvarchar(9) DEFAULT (N'x')", "nvarchar(9) DEFAULT 'x'", "tsql"); same("boolean DEFAULT 'f'", "boolean DEFAULT false", "pg");
  assert.deepEqual(flat(diff("CREATE TABLE t (c varchar(3) DEFAULT 'A')", "CREATE TABLE t (c varchar(3) DEFAULT 'a')", "pg")), ["t.c change default"]);
  assert.equal(N.expr("((status)::text = 'It''s (A)'::text)", "pg"), N.expr("status = 'It''s (A)'", "pg"));
  assert.notEqual(N.expr("((a + b) * c)", "pg"), N.expr("(a + (b * c))", "pg"));
  assert.equal(N.expr("([qty]*[price])", "tsql"), N.expr("(Qty * Price)", "tsql"));
});

test("what a type change does", () => {
  const c = (a, b, d = "tsql") => N.change(N.type(a, d), N.type(b, d));
  for (const [a, b] of [["varchar(10)", "varchar(20)"], ["varchar(10)", "nvarchar(10)"], ["int", "bigint"], ["int", "decimal(12,2)"], ["decimal(10,2)", "decimal(12,2)"], ["date", "datetime2"], ["varchar(9)", "varchar(max)"]]) assert.equal(c(a, b), "safe", a + " " + b);
  for (const [a, b] of [["varchar(20)", "varchar(10)"], ["nvarchar(10)", "varchar(10)"], ["bigint", "int"], ["decimal(12,2)", "decimal(12,4)"], ["int", "decimal(9,2)"], ["nvarchar(max)", "nvarchar(4000)"]]) assert.equal(c(a, b), "narrow", a + " " + b);
  assert.equal(c("varchar(10)", "int"), "convert"); assert.equal(c("text", "varchar(5)", "pg"), "narrow"); assert.equal(c("varchar", "text", "pg"), "safe");
});

const OLD = { tsql: `CREATE TABLE dbo.Customers (Id int IDENTITY(1,1) NOT NULL PRIMARY KEY, Name nvarchar(100) NOT NULL, Code varchar(20) NULL DEFAULT 'X', Email varchar(50) NULL, Rate decimal(9,2) NOT NULL DEFAULT 0, Old1 int NULL, Kind int NULL);
CREATE INDEX IX_Code ON dbo.Customers (Code);
CREATE INDEX IX_Kind ON dbo.Customers (Kind);
CREATE TABLE dbo.Gone (Id int NOT NULL PRIMARY KEY, A int, B int);
CREATE TABLE dbo.Orders (Id int NOT NULL, CustomerId int NOT NULL, Qty int NOT NULL, Price decimal(18,2) NOT NULL, Total AS (Qty * Price), CONSTRAINT FK_O FOREIGN KEY (CustomerId) REFERENCES dbo.Customers (Id));`,
pg: `CREATE TYPE state AS ENUM ('new', 'done');
CREATE TABLE customers (id serial PRIMARY KEY, name varchar(100) NOT NULL, code varchar(20) DEFAULT 'X', email varchar(50), rate numeric(9,2) NOT NULL DEFAULT 0, old1 int, kind int, "Mixed" int);
CREATE INDEX ix_code ON customers (code);
CREATE INDEX ix_kind ON customers (kind);
CREATE TABLE gone (id int PRIMARY KEY, a int, b int);
CREATE TABLE orders (id int NOT NULL, customer_id int NOT NULL, qty int NOT NULL, price numeric(18,2) NOT NULL, total numeric(20,2) GENERATED ALWAYS AS (qty * price) STORED, CONSTRAINT fk_o FOREIGN KEY (customer_id) REFERENCES customers (id));` };
const NEW = { tsql: `CREATE TABLE dbo.Customers (Id int IDENTITY(1,1) NOT NULL PRIMARY KEY, Name nvarchar(60) NOT NULL, Code varchar(40) NOT NULL DEFAULT 'Y', Email varchar(50) NOT NULL, Rate decimal(9,2) NOT NULL, Region varchar(10) NOT NULL, Note nvarchar(200) NULL DEFAULT N'đủ', Kind int NULL);
CREATE UNIQUE INDEX IX_Code ON dbo.Customers (Code);
CREATE INDEX IX_New ON dbo.Customers (Region DESC) INCLUDE (Note) WHERE Region IS NOT NULL;
CREATE TABLE dbo.Fresh (Id bigint IDENTITY(1,1) NOT NULL, [Order No] varchar(9) NOT NULL UNIQUE, CustomerId int NULL REFERENCES dbo.Customers (Id) ON DELETE SET NULL, At datetime2(3) NOT NULL DEFAULT sysdatetime(), Twice AS (Id * 2), CONSTRAINT PK_Fresh PRIMARY KEY (Id, [Order No]));
CREATE INDEX IX_At ON dbo.Fresh (At);
CREATE TABLE dbo.Orders (Id int NOT NULL CONSTRAINT PK_Orders PRIMARY KEY, CustomerId int NOT NULL, Qty int NOT NULL, Price decimal(18,2) NOT NULL, Total AS (Qty * Price * 2), Net AS (Price - 1), CONSTRAINT FK_O FOREIGN KEY (CustomerId) REFERENCES dbo.Customers (Id) ON DELETE CASCADE, CONSTRAINT UQ_O UNIQUE (CustomerId, Qty));`,
pg: `CREATE TYPE state AS ENUM ('new', 'held', 'done');
CREATE TYPE side AS ENUM ('buy', 'sell');
CREATE TABLE customers (id serial PRIMARY KEY, name varchar(60) NOT NULL, code varchar(40) NOT NULL DEFAULT 'Y', email varchar(50) NOT NULL, rate numeric(9,2) NOT NULL, region varchar(10) NOT NULL, note text DEFAULT 'it''s', kind text, "Mixed" bigint);
CREATE UNIQUE INDEX ix_code ON customers (code);
CREATE INDEX ix_new ON customers (region DESC, lower(note)) WHERE region IS NOT NULL;
CREATE TABLE fresh (id bigserial, "Order No" varchar(9) NOT NULL UNIQUE, customer_id int REFERENCES customers (id) ON DELETE SET NULL, at timestamptz NOT NULL DEFAULT now(), way side, twice bigint GENERATED ALWAYS AS (id * 2) STORED, CONSTRAINT pk_fresh PRIMARY KEY (id, "Order No"));
CREATE INDEX ix_at ON fresh (at);
CREATE TABLE orders (id int NOT NULL CONSTRAINT pk_orders PRIMARY KEY, customer_id int NOT NULL, qty int NOT NULL, price numeric(18,2) NOT NULL, total numeric(20,2) GENERATED ALWAYS AS (qty * price * 2) STORED, net numeric GENERATED ALWAYS AS (price - 1) STORED, CONSTRAINT fk_o FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE CASCADE, CONSTRAINT uq_o UNIQUE (customer_id, qty));` };

// The reader understands ALTER TABLE, so old DDL + script is the applied model; only the look-up of a default's name in SQL Server is played by hand.
function apply(ddl, script, d) {
  const plain = script.replace(/DECLARE @df\d+ [^\n]*\nIF @df\d+ IS NOT NULL EXEC\(N'ALTER TABLE ([^']+) DROP CONSTRAINT ' \+ @df\d+\);/g, (m, t) => `ALTER TABLE ${t} ALTER COLUMN ${/c\.name = N'([^']+)'/.exec(m)[1]} DROP DEFAULT;`);
  return model(ddl + "\n" + (d === "tsql" ? "GO\n" : "") + plain, d);
}
function roundTrip(from, to, d, label) {
  const b = model(to, d), r = D.compare(model(from, d), b), s = A.write(r, d), after = D.compare(apply(from, s.body, d), b), held = s.held.join("\n");
  assert.equal(SqlTokens.tokenize(s.body).open, -1, label);
  // Everything still different has its statement in a comment.
  for (const x of flat(after)) {
    const t = /^(?:drop |add |change )?(?:type )?([^\s.]+)(?:\.(.+?))? /.exec(x + " "), words = x.split(" ");
    assert.ok(/ drop$|^drop |change (?:calc|auto)| (?:drop|change) (?:pk|index|unique|fk)$|^change type/.test(x), `${label}: left over “${x}”\n${s.body}`);
    assert.ok(held.toLowerCase().includes((t[2] || t[1] || words[1]).toLowerCase()), `${label}: “${x}” has no comment\n${held}`);
  }
  assert.deepEqual(SqlSafety.check(s.body).items.filter(x => x.sev === "error"), [], label);
  return { r, s, after };
}
for (const d of ["tsql", "pg"]) test(`script applied to the model, both ways (${d})`, () => {
  const { r, s } = roundTrip(OLD[d], NEW[d], d, d + " →");
  assert.ok(flat(r).length > 15); assert.ok(s.held.length >= 6); assert.ok(s.risky >= 1);
  roundTrip(NEW[d], OLD[d], d, d + " ←");
  assert.equal(A.write(diff(OLD[d], OLD[d], d), d).body, "");
});

test("random pairs of schemas: only commented items are left (tsql, pg)", () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, pick = l => l[rnd(l.length)];
  const TYPES = { tsql: ["int", "bigint", "varchar(10)", "varchar(30)", "nvarchar(20)", "decimal(10,2)", "decimal(18,4)", "date", "datetime2(3)", "bit"], pg: ["int", "bigint", "varchar(10)", "varchar(30)", "text", "numeric(10,2)", "numeric(18,4)", "date", "timestamptz", "boolean"] }, DEF = { "int": "1", "varchar(10)": "'a'", "varchar(30)": "'b'", "date": "'2026-01-01'" };
  const schema = d => ["a", "b", "c", "d"].filter(() => rnd(5)).map(t => {
    const cols = ["id", "x", "y", "z", "w"].filter((c, i) => !i || rnd(4)), body = cols.map(c => { const type = c === "id" ? "int" : pick(TYPES[d]); return `${c} ${type}${rnd(2) || c === "id" ? " NOT NULL" : ""}${DEF[type] && rnd(2) ? " DEFAULT " + DEF[type] : ""}`; });
    if (rnd(3)) body.push("PRIMARY KEY (id)"); if (cols[1] && rnd(2)) body.push(`UNIQUE (${cols[1]})`);
    return `CREATE TABLE ${t} (${body.join(", ")});` + (cols[2] && rnd(2) ? `\nCREATE INDEX ix_${t}_${rnd(2)} ON ${t} (${cols[2]}${rnd(2) ? " DESC" : ""});` : "");
  }).join("\n") || "CREATE TABLE only1 (id int);";
  for (let i = 0; i < 400; i++) { const d = i % 2 ? "pg" : "tsql", a = schema(d), b = schema(d); roundTrip(a, b, d, `#${i} ${d}\n${a}\n=>\n${b}`); }
});

test("three steps for a NOT NULL column; batches and comments", () => {
  const s = A.write(diff(OLD.tsql, NEW.tsql, "tsql"), "tsql");
  const add = s.body.indexOf("ADD [Region] varchar(10) NULL"), todo = s.body.indexOf("-- TODO: UPDATE [dbo].[Customers] SET [Region]"), set = s.body.indexOf("ALTER COLUMN [Region] varchar(10) NOT NULL");
  assert.ok(add > 0 && add < todo && todo < set && s.body.slice(add, todo).includes("\nGO\n"));
  assert.ok(/⚠ Có thể mất dữ liệu.*\n-- SELECT COUNT\(\*\) FROM \[dbo\]\.\[Customers\] WHERE LEN\(\[Name\]\) > 60;/.test(s.body));
  assert.ok(s.held.every(x => x.split("\n").every(l => l.startsWith("--"))));
  assert.ok(s.held.some(x => x.includes("DROP TABLE [dbo].[Gone]")) && s.held.some(x => x.includes("DROP COLUMN [Old1]")));
  // A default is taken off before the type changes and put back after.
  const w = A.write(diff("CREATE TABLE t (c varchar(5) DEFAULT 'a')", "CREATE TABLE t (c varchar(9) DEFAULT 'a')", "tsql"), "tsql").body;
  assert.ok(w.indexOf("EXEC(") < w.indexOf("ALTER COLUMN") && w.indexOf("ALTER COLUMN") < w.indexOf("ADD DEFAULT 'a' FOR [c]"));
});

test("names: case, quotes, schemas, reserved words", () => {
  assert.deepEqual(flat(diff("CREATE TABLE Orders (ID int)", 'CREATE TABLE "orders" ("id" int)', "pg")), []);
  assert.ok(A.write(diff("CREATE TABLE a (x int)", 'CREATE TABLE A (x int, "User" int, "order" int, Plain int)', "pg"), "pg").body.includes('ADD COLUMN "User" int;\nALTER TABLE a ADD COLUMN "order" int;\nALTER TABLE a ADD COLUMN plain int;'));
  assert.deepEqual(model('CREATE TABLE a ("X" int, x int)', "pg").skipped, ["a: X / x"]);
  assert.deepEqual(flat(diff("CREATE TABLE dbo.a (x int); CREATE TABLE sales.a (x int)", "CREATE TABLE a (x int); CREATE TABLE sales.a (x bigint)", "tsql")), ["sales.a.x change type"]);
});

test("a line break in a name never leaves a comment", () => {
  for (const [d, q] of [["pg", x => `"${x}"`], ["tsql", x => `[${x}]`]]) {
    const n = q("a\nDROP TABLE z; "), m = q("a\nDROP TABLE y; ");
    const s = A.write(diff(`CREATE TABLE ${n} (${n} varchar(9), k int, u int, gone int)`, `CREATE TABLE ${n} (${m} varchar(9), ${n} varchar(5) NOT NULL, k int NOT NULL, w int NOT NULL, u int, UNIQUE (${n}))`, d), d);
    assert.deepEqual(SqlTokens.statements(SqlTokens.tokenize(s.body)).filter(x => x.verb === "DROP" || x.verb === "SELECT" || x.verb === "UPDATE"), []);
    assert.equal(SqlTokens.tokenize(s.held.join("\n")).length, 0);
  }
});

test("a rename is only suggested", () => {
  const r = diff("CREATE TABLE t (id int, cust_name varchar(50), z int); CREATE TABLE account (id int, code int, owner int)", "CREATE TABLE t (id int, customer_name varchar(50), z int); CREATE TABLE accounts2 (id int, code int, owner int)", "pg");
  assert.deepEqual(r.renames.map(x => [x.kind, x.from, x.to]), [["column", "cust_name", "customer_name"], ["table", "account", "accounts2"]]);
  const s = A.write(r, "pg");
  assert.ok(s.held[0].includes("-- ALTER TABLE t RENAME COLUMN cust_name TO customer_name;") && !/RENAME/.test(s.body));
});

test("INFORMATION_SCHEMA: columns compare with DDL, keys are left out", () => {
  const csv = `TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME,ORDINAL_POSITION,COLUMN_DEFAULT,IS_NULLABLE,DATA_TYPE,CHARACTER_MAXIMUM_LENGTH,NUMERIC_PRECISION,NUMERIC_SCALE,DATETIME_PRECISION,IS_IDENTITY
dbo,customers,id,1,NULL,NO,int,NULL,10,0,NULL,1
dbo,customers,full_name,2,NULL,NO,varchar,100,NULL,NULL,NULL,0
dbo,customers,limit_amt,3,((0)),NO,decimal,NULL,18,2,NULL,0
dbo,customers,joined,4,NULL,YES,date,NULL,NULL,NULL,0,0
dbo,orders,id,1,NULL,NO,bigint,NULL,19,0,NULL,0
dbo,orders,customer_id,2,NULL,NO,int,NULL,10,0,NULL,0
dbo,orders,side,3,NULL,NO,char,1,NULL,NULL,NULL,0
dbo,orders,status,4,('NEW'),NO,varchar,10,NULL,NULL,NULL,0
`;
  const s = R.scan(csv, "CSV"), r = D.compare(R.model(s, "tsql"), model(SSMS, "tsql"));
  assert.equal(s.dialect, "tsql"); assert.equal(r.noKeys, true); assert.deepEqual(flat(r), []);
  assert.equal(R.scan(csv.replace(/,/g, "\t")).source, "csv");
  const pg = `table_schema,table_name,column_name,ordinal_position,column_default,is_nullable,data_type,character_maximum_length,numeric_precision,numeric_scale,datetime_precision,udt_name,is_identity
public,t,id,1,nextval('t_id_seq'::regclass),NO,integer,,32,0,,int4,NO
public,t,tags,2,,YES,ARRAY,,,,,_text,NO
public,t,st,3,'new'::state,NO,USER-DEFINED,,,,,state,NO
public,t,at,4,now(),NO,timestamp with time zone,,,,6,timestamptz,NO
public,t,big,5,,YES,numeric,,,,,numeric,NO
`;
  assert.deepEqual(flat(D.compare(model(pg, "pg", "CSV"), model("CREATE TABLE t (id serial, tags text[], st state NOT NULL DEFAULT 'new', at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, big numeric)", "pg"))), []);
  assert.equal(throws("table_name,column_name\na,b\n", "nocols").detail, "DATA_TYPE, IS_NULLABLE");
});

test("text that does not close is refused with its place; what is not compared is listed", () => {
  const cut = "CREATE TABLE a (id int);\nCREATE TABLE b (id int,\n  x varchar(10)\n;\nCREATE TABLE c (id int);";
  assert.equal(throws(cut, "paren").at, cut.indexOf("CREATE TABLE b")); assert.equal(throws(cut, "paren").detail, "b");
  throws("CREATE TABLE b (id int", "paren"); throws("CREATE TABLE b (id int,\nGO\nCREATE TABLE c (id int)", "paren");
  assert.equal(throws("CREATE TABLE a (x varchar(5) DEFAULT 'oops);", "open").at, 37);
  throws("SELECT 1", "empty");
  assert.deepEqual(model("CREATE TABLE a (x int CHECK (x > 0)); CREATE VIEW v AS SELECT 1; DROP INDEX ix_a ON a; ALTER TABLE a DROP CONSTRAINT c1;", "tsql").skipped, ["CHECK", "VIEW", "ALTER TABLE a DROP CONSTRAINT", "DROP INDEX ix_a ON a"]);
  assert.equal(R.scan("CREATE TABLE `a` (`id` int AUTO_INCREMENT) ENGINE=InnoDB;").dialect, "mysql");
});

test("500 tables × 30 columns", () => {
  const make = k => Array.from({ length: 500 }, (_, i) => `CREATE TABLE [dbo].[t${i}](\n${Array.from({ length: 30 }, (_, j) => `\t[c${j}] [${j % 3 ? "varchar" : "int"}]${j % 3 ? `(${20 + (i % 50 === 0 && j === 5 ? k : 0)})` : ""} ${j % 2 ? "NOT NULL" : "NULL"}`).join(",\n")},\n CONSTRAINT [PK_${i}] PRIMARY KEY CLUSTERED ([c0] ASC)\n)\nGO\nALTER TABLE [dbo].[t${i}] ADD DEFAULT ((0)) FOR [c3]\nGO\n`).join("");
  const a = make(0), b = make(5), t = [performance.now()], mark = () => t.push(performance.now());
  const sa = R.scan(a); mark(); const ma = R.model(sa, "tsql"); mark(); const mb = model(b, "tsql"); mark(); const r = D.compare(ma, mb); mark(); A.write(r, "tsql"); mark();
  assert.equal(r.stats.change, 10); assert.equal(r.stats.same, 490);
  console.log(`# ${Math.round(a.length / 1024)} KB: scan ${Math.round(t[1] - t[0])} · model ${Math.round(t[2] - t[1])} · other side ${Math.round(t[3] - t[2])} · compare ${Math.round(t[4] - t[3])} · script ${Math.round(t[5] - t[4])} ms`);
  assert.ok(t[5] - t[0] < 4000);
});

const script = (a, b, d) => A.write(diff(a, b, d), d);
const live = r => r.body.split("\n").filter(x => !/^\s*--/.test(x)).join("\n");
const held = r => r.held.join("\n");

test("defaults: an expression around a cast stays an expression, a cast literal stays a literal", () => {
  const r = script("CREATE TABLE t (code text);", "CREATE TABLE t (code text DEFAULT 'ORD-'::text || to_char(now(), 'YYYY'::text));", "pg");
  assert.match(live(r), /SET DEFAULT \('ORD-'::text \|\| to_char\(now\(\), 'YYYY'::text\)\);/);
  assert.deepEqual(flat(diff("CREATE TABLE t (a varchar(9) DEFAULT 'x');", "CREATE TABLE t (a varchar(9) DEFAULT 'x'::character varying(9)::text);", "pg")), []);
  assert.match(live(script("CREATE TABLE t (a int);", "CREATE TABLE t (a int, c timestamp NOT NULL DEFAULT (now() AT TIME ZONE 'utc'::text));", "pg")), /DEFAULT \(now\(\) AT TIME ZONE 'utc'::text\)/);
});

test("index: the whole WHERE, the method, the operator class and the order of NULLs count and are written", () => {
  const t = "CREATE TABLE t (code int, name text, data jsonb, d date);\n";
  const one = (x, y) => script(t + x, t + y, "pg");
  assert.match(held(one("CREATE UNIQUE INDEX ux ON t (code) WHERE (d IS NULL);", "CREATE UNIQUE INDEX ux ON t (code) WHERE (d IS NULL) AND (code = 1);")), /WHERE \(d IS NULL\) AND \(code = 1\)/);
  assert.match(live(one("", "CREATE INDEX i ON t USING gin (data jsonb_path_ops);")), /ON t USING gin \(data jsonb_path_ops\)/);
  assert.match(live(one("", "CREATE INDEX i ON t (d DESC NULLS LAST);")), /\(d DESC NULLS LAST\)/);
  assert.match(live(one("", "CREATE INDEX i ON t (lower(name) text_pattern_ops DESC);")), /\(\(lower\(name\)\) text_pattern_ops DESC\)/);
  assert.deepEqual(flat(diff(t + "CREATE INDEX i ON t USING btree (d ASC NULLS LAST);", t + "CREATE INDEX i ON t (d);", "pg")), []);
  assert.deepEqual(model(t + "CREATE INDEX i ON t (d) WHERE d IS NOT NULL;", "pg").skipped, []);
});

test("T-SQL: clustering, inline index and rowversion", () => {
  const r = script("CREATE TABLE t (a int NOT NULL);", "CREATE TABLE t (a int NOT NULL, CONSTRAINT pk PRIMARY KEY NONCLUSTERED (a));\nCREATE CLUSTERED INDEX ci ON t (a);\nCREATE CLUSTERED COLUMNSTORE INDEX cci ON t;", "tsql");
  assert.match(live(r), /PRIMARY KEY NONCLUSTERED \(\[a\]\)/); assert.match(live(r), /CREATE CLUSTERED INDEX \[ci\]/);
  assert.ok(model("CREATE TABLE t (a int);\nCREATE CLUSTERED COLUMNSTORE INDEX cci ON t;", "tsql").skipped.some(x => /COLUMNSTORE/.test(x)));
  assert.match(live(script("CREATE TABLE t (a int, b int);", "CREATE TABLE t (a int, b int, INDEX ix UNIQUE (a) INCLUDE (b) WHERE b > 1);", "tsql")), /CREATE UNIQUE INDEX \[ix\].*INCLUDE \(\[b\]\) WHERE b > 1/);
  assert.equal((live(script("CREATE TABLE t (a int);", "CREATE TABLE t (a int, v rowversion NOT NULL);", "tsql")).match(/\[v\]/g) || []).length, 1);
  const x = script("CREATE TABLE t (v binary(8));", "CREATE TABLE t (v rowversion);", "tsql");
  assert.equal(live(x).trim(), ""); assert.match(held(x), /DROP COLUMN \[v\]/);
});

test("computed columns: a missing formula is never live SQL, a changed type is dropped and added", () => {
  const csv = "TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME,DATA_TYPE,IS_NULLABLE,IS_COMPUTED\ndbo,t,a,int,YES,0\ndbo,t,total,int,YES,1";
  const cmp = (a, b) => D.compare(model(a, "tsql"), model(b, "tsql")), r = A.write(cmp("CREATE TABLE t (a int);", csv), "tsql");
  assert.equal(live(r).trim(), ""); assert.match(held(r), /total/);
  assert.deepEqual(flat(cmp("CREATE TABLE t (a int, total AS (a * 2));", csv)), []);
  const g = script("CREATE TABLE t (a int, b int GENERATED ALWAYS AS (a*2) STORED);", "CREATE TABLE t (a int, b numeric(10,2) GENERATED ALWAYS AS (a*2) STORED NOT NULL);", "pg");
  assert.equal(live(g).trim(), ""); assert.match(held(g), /numeric\(10,2\) GENERATED ALWAYS AS \(a\*2\) STORED NOT NULL/);
});

test("identity keeps seed and ALWAYS, a shared sequence is a default", () => {
  const r = live(script("CREATE TABLE z (a int);", "CREATE TABLE z (a int);\nCREATE TABLE t (a int IDENTITY(1000,5), b int DEFAULT (NEXT VALUE FOR dbo.S));", "tsql"));
  assert.match(r, /\[a\] int IDENTITY\(1000,5\) NOT NULL/); assert.match(r, /DEFAULT \(NEXT VALUE FOR dbo\.S\)/);
  const p = live(script("CREATE TABLE z (a int);", "CREATE TABLE z (a int);\nCREATE TABLE t (a int GENERATED ALWAYS AS IDENTITY, b int DEFAULT nextval('shared_seq'::regclass));", "pg"));
  assert.match(p, /a int GENERATED ALWAYS AS IDENTITY/); assert.match(p, /nextval\('shared_seq'/);
  assert.deepEqual(flat(diff("CREATE TABLE t (id serial);", "CREATE TABLE t (id int NOT NULL DEFAULT nextval('t_id_seq'::regclass));", "pg")), []);
});

test("NULL on a key column waits for the key, digits that do not fit are a warning", () => {
  for (const d of ["pg", "tsql"]) { const r = script("CREATE TABLE t (id int NOT NULL PRIMARY KEY);", "CREATE TABLE t (id int);", d); assert.equal(live(r).trim(), "", d); assert.match(held(r), /ALTER COLUMN/); }
  assert.match(script("CREATE TABLE t (id numeric(10,0));", "CREATE TABLE t (id int);", "pg").body, /⚠/);
  assert.doesNotMatch(script("CREATE TABLE t (id numeric(9,0));", "CREATE TABLE t (id int);", "pg").body, /⚠/);
});

test("new schema, quoted type, DEFERRABLE, PARTITION BY, COLLATE and given key names survive", () => {
  assert.match(script("CREATE TABLE dbo.t (a int);", "CREATE TABLE dbo.t (a int);\nCREATE TABLE sales.o (id int);", "tsql").body, /-- CREATE SCHEMA \[sales\];/);
  const e = script("CREATE TABLE t (a int);", "CREATE TYPE public.\"OrderStatus\" AS ENUM ('A');\nCREATE TABLE t (a int, status public.\"OrderStatus\");", "pg");
  assert.match(live(e), /CREATE TYPE public\."OrderStatus"/); assert.match(live(e), /ADD COLUMN status (?:public\.)?"OrderStatus"/);
  const fk = "CREATE TABLE p (a int PRIMARY KEY);\nCREATE TABLE t (a int);\nALTER TABLE t ADD CONSTRAINT f FOREIGN KEY (a) REFERENCES p (a)";
  assert.deepEqual(flat(diff(fk + ";", fk + " DEFERRABLE INITIALLY DEFERRED;", "pg")), ["t change fk"]);
  assert.ok(model("CREATE TABLE t (a int) PARTITION BY RANGE (a);", "pg").skipped.some(x => /PARTITION BY/.test(x)));
  assert.match(live(script("CREATE TABLE t (a varchar(9) COLLATE Latin1_General_BIN);", "CREATE TABLE t (a varchar(19) COLLATE Latin1_General_BIN);", "tsql")), /varchar\(19\) COLLATE Latin1_General_BIN NULL/);
  assert.match(live(script("CREATE TABLE z (a int);", "CREATE TABLE z (a int);\nCREATE TABLE t (a int CONSTRAINT pk_mine PRIMARY KEY);", "pg")), /CONSTRAINT pk_mine PRIMARY KEY/);
});
