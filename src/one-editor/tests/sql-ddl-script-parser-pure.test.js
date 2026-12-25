// Run: node --test src/one-editor/tests/sql-ddl-script-parser-pure.test.js   (every result is compiled with the real @dbml/parse)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = path.join(__dirname, "../..");
const ctx = vm.createContext({ TextEncoder, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(src, "../tools/vendor/dbml-parse-11.0.0.min.js"), "utf8"), ctx);
vm.runInContext(["tokenizer", "column-parser", "script-parser", "to-dbml"].map(n => fs.readFileSync(path.join(src, `one-editor/js/core/sql-ddl-${n}-pure.js`), "utf8")).join("\n") + "\nObject.assign(globalThis, { SqlDdlScript, SqlDdlToDbml });", ctx);
const { SqlDdlScript, SqlDdlToDbml, DbmlParse } = ctx;

function convert(sql) {
  const schema = SqlDdlScript.parse(sql), { text, dropped } = SqlDdlToDbml.write(schema);
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, text);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()].map(e => e.diagnostic), [], text);
  return { text, skipped: [...schema.skipped], dropped: [...dropped], db: report.getValue() };
}

test("pg_dump: keys, foreign keys, comments and types come from ALTER / COMMENT statements; COPY rows are ignored", () => {
  const r = convert(`
CREATE TYPE public.order_status AS ENUM ('new', 'on hold');
CREATE TABLE public.customers (
    id bigint NOT NULL,
    full_name character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
COPY public.customers (id, full_name) FROM stdin;
1	O'Brien
\\.
CREATE TABLE public.orders (
    id integer NOT NULL,
    customer_id bigint NOT NULL,
    st public.order_status DEFAULT 'new'::public.order_status NOT NULL,
    tags text[]
);
ALTER TABLE public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);
ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);
CREATE UNIQUE INDEX u1 ON public.orders USING btree (customer_id, lower(st));
ALTER TABLE ONLY public.orders
    ADD CONSTRAINT fk FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;
COMMENT ON COLUMN public.orders.st IS 'It''s the state';`);
  assert.match(r.text, /id bigint \[pk\]/);
  assert.match(r.text, /full_name varchar\(255\) \[not null\]/);
  assert.match(r.text, /created_at timestamptz \[not null, default: `now\(\)`\]/);
  assert.match(r.text, /id integer \[increment, not null\]/);
  assert.match(r.text, /Ref: orders\.customer_id > customers\.id \[delete: cascade\]/);
  assert.match(r.text, /\(customer_id, `lower\(st\)`\) \[unique, name: 'u1'\]/);
  assert.equal(r.db.tables[1].fields[2].note.value, "It's the state");
  assert.deepEqual(r.skipped, []);
});

test("SSMS script: bracketed names and types, WITH CHECK ADD, defaults and descriptions", () => {
  const r = convert(`
CREATE TABLE [dbo].[Customers](
	[CustomerID] [int] IDENTITY(1,1) NOT NULL,
	[FullName] [nvarchar](max) NOT NULL,
 CONSTRAINT [PK_Customers] PRIMARY KEY CLUSTERED ([CustomerID] ASC)WITH (PAD_INDEX = OFF) ON [PRIMARY]
) ON [PRIMARY]
GO
CREATE TABLE [dbo].[Order Details](
	[CustomerID] [int] NOT NULL,
	[Price] [decimal](18, 2) NULL
) ON [PRIMARY]
GO
ALTER TABLE [dbo].[Order Details] ADD  CONSTRAINT [DF]  DEFAULT ((0)) FOR [Price]
GO
ALTER TABLE [dbo].[Order Details]  WITH CHECK ADD  CONSTRAINT [FK] FOREIGN KEY([CustomerID])
REFERENCES [dbo].[Customers] ([CustomerID])
GO
ALTER TABLE [dbo].[Order Details] CHECK CONSTRAINT [FK]
GO
EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'Khách' , @level0type=N'SCHEMA',@level0name=N'dbo', @level1type=N'TABLE',@level1name=N'Customers'
GO`);
  assert.match(r.text, /CustomerID int \[pk, increment\]/);
  assert.match(r.text, /FullName nvarchar\(max\) \[not null\]/);
  assert.match(r.text, /Price decimal\(18,2\) \[default: 0\]/);
  assert.match(r.text, /Ref: "Order Details"\.CustomerID > Customers\.CustomerID/);
  assert.equal(r.db.tables[0].note.value, "Khách");
});

test("mysqldump / phpMyAdmin: inline enum, comments, keys added later, a column called key", () => {
  const r = convert("CREATE TABLE `a` (`id` bigint unsigned NOT NULL, `key` varchar(20) DEFAULT NULL, `st` enum('NEW','ACTIVE') NOT NULL DEFAULT 'NEW' COMMENT 'State, now') ENGINE=InnoDB COMMENT='Accounts';\nALTER TABLE `a` ADD PRIMARY KEY (`id`), ADD KEY `k` (`key`);\nALTER TABLE `a` MODIFY `id` bigint unsigned NOT NULL AUTO_INCREMENT;");
  assert.match(r.text, /id "bigint unsigned" \[pk, increment\]/);
  assert.match(r.text, /Enum a_st \{\n  NEW\n  ACTIVE\n\}/);
  assert.match(r.text, /key varchar\(20\) \[default: null\]/);
  assert.match(r.text, /key \[name: 'k'\]/);
  assert.equal(r.db.tables[0].note.value, "Accounts");
});

test("composite foreign key stays one relationship; same table name in two schemas keeps the schema", () => {
  assert.match(convert("CREATE TABLE a (x int, y int, PRIMARY KEY (x, y)); CREATE TABLE b (ax int, ay int, FOREIGN KEY (ax, ay) REFERENCES a);").text, /Ref: b\.\(ax, ay\) > a\.\(x, y\)\n$/);
  assert.equal(convert("CREATE TABLE sales.orders (id int primary key); CREATE TABLE audit.orders (id int references sales.orders);").db.tables.length, 2);
  assert.match(convert('CREATE TABLE "HR"."EMP" ("ID" NUMBER(10,0) NOT NULL ENABLE, "N" VARCHAR2(50 BYTE), CONSTRAINT "P" PRIMARY KEY ("ID"));').text, /Table EMP \{\n  ID number\(10,0\) \[pk\]/);
});

test("nothing disappears silently: views, checks, temp tables and keys to missing tables are listed", () => {
  const r = convert("CREATE TABLE t (id int PRIMARY KEY, q int CHECK (q > 0), g int REFERENCES ghost(id), s AS (q * 2)); CREATE VIEW v AS SELECT 1; CREATE TABLE #tmp (a int); CREATE TABLE c AS SELECT 1;");
  assert.deepEqual(r.skipped, ["CHECK", "VIEW", "TEMP TABLE #tmp", "CREATE TABLE c AS …"]);
  assert.deepEqual(r.dropped, ["t.s = …", "FK t(g) → ghost"]);
  assert.equal(SqlDdlScript.parse("select 1").tables.length, 0);
  assert.equal(SqlDdlScript.parse("CREATE TABLE a (id int, name varchar(").tables[0].cols.length, 2);
});

const cols = (schema, name) => schema.tables.find(t => t.name === name).cols.map(c => c.name + ":" + c.type).join(" ");

test("T-SQL ADD names its verb once; the statement ends where the next one starts", () => {
  const s = SqlDdlScript.parse("CREATE TABLE [a] ([id] [int], [c] [varchar](10) NOT NULL)\nALTER TABLE a ADD x int NOT NULL, y varchar(20) NULL, z date\nALTER TABLE [a] ADD [b] int NULL\nUPDATE [a] SET [b]=1, [c]='x'\nIF 1=1 DROP TABLE nope");
  assert.equal(cols(s, "a"), "id:int c:varchar(10) x:int y:varchar(20) z:date b:int");
  assert.equal(s.tables[0].cols[1].notNull, true);
  assert.deepEqual([...s.skipped], []);
});

test("backslash quotes: MySQL without backticks keeps every table, T-SQL paths do not swallow the next one", () => {
  const my = SqlDdlScript.parse("CREATE TABLE a (id int, note varchar(50) COMMENT 'customer\\'s note', z int); CREATE TABLE b (n varchar(9) DEFAULT 'q');");
  assert.equal(cols(my, "a"), "id:int note:varchar(50) z:int"); assert.equal(my.tables[0].cols[1].note, "customer's note"); assert.equal(my.tables.length, 2);
  const ms = SqlDdlScript.parse("-- a `tick` here\nCREATE TABLE a (p varchar(9) DEFAULT 'C:\\', q int); CREATE TABLE b (n varchar(9) DEFAULT 'x');");
  assert.equal(cols(ms, "a"), "p:varchar(9) q:int"); assert.equal(ms.tables.length, 2);
});

test("columns called key / index stay columns; real inline indexes stay indexes", () => {
  const r = convert("CREATE TABLE t (key uuid DEFAULT gen_random_uuid() NOT NULL, index integer DEFAULT nextval('s'::regclass), spatial text, id int, b text, KEY k1 (id), INDEX (b(20)), FULLTEXT KEY ft (b));");
  assert.equal(r.db.tables[0].fields.length, 5);
  assert.deepEqual([...r.db.tables[0].indexes].map(x => x.columns[0].value), ["id", "b"]);
  assert.deepEqual(r.skipped, ["INDEX … b(20)", "FULLTEXT INDEX ft"]);
  assert.equal(SqlDdlScript.parse("CREATE TABLE t (key text NOT NULL CHECK (key <> ''))").tables[0].cols[0].name, "key");
});

test("ALTER changes types, drops and renames columns, also in the keys that use them", () => {
  const s = SqlDdlScript.parse("CREATE TABLE p (id int PRIMARY KEY, n text NOT NULL DEFAULT 'a', old int); CREATE TABLE c (id int, p_id int REFERENCES p(id), k int);\nCREATE INDEX i ON c (p_id); CREATE INDEX i2 ON c (k);\nALTER TABLE p ALTER COLUMN id TYPE bigint USING id::bigint, ALTER n DROP NOT NULL, ALTER n DROP DEFAULT, DROP COLUMN old;\nALTER TABLE c RENAME COLUMN p_id TO parent_id; ALTER TABLE p RENAME COLUMN id TO pid; ALTER TABLE c DROP COLUMN IF EXISTS k; ALTER TABLE p RENAME TO parent; ALTER TABLE c DROP CONSTRAINT x;");
  assert.equal(cols(s, "parent"), "pid:bigint n:text"); assert.equal(s.tables[0].cols[1].notNull, false); assert.equal(s.tables[0].cols[1].def, undefined);
  assert.equal(cols(s, "c"), "id:int parent_id:int"); assert.equal(s.tables[1].indexes.length, 1);
  assert.deepEqual([s.fks[0].fromCol, s.fks[0].toTable, s.fks[0].toCol], ["parent_id", "parent", "pid"]);
  assert.deepEqual([...s.skipped], ["ALTER TABLE c DROP CONSTRAINT"]);
  assert.equal(cols(SqlDdlScript.parse("-- +goose Up\nCREATE TABLE a (id int);\n-- +goose Down\nDROP TABLE a;\n-- +goose Up\nCREATE TABLE b (id int);"), "a"), "id:int");
  assert.equal(SqlDdlScript.parse("CREATE TABLE a (id int); DROP TABLE IF EXISTS a; CREATE TABLE a (n int);").tables[0].cols[0].name, "n");
  assert.equal(cols(SqlDdlScript.parse("CREATE TABLE `a` (`x` int, KEY `k` (`x`)); ALTER TABLE `a` CHANGE `x` `y` bigint, ENGINE=InnoDB, COMMENT='n';"), "a"), "y:bigint");
});

test("SSMS description guarded by IF NOT EXISTS … ELSE lands on the column", () => {
  const s = SqlDdlScript.parse("CREATE TABLE [dbo].[A]([Id] [int] NOT NULL)\nGO\nIF NOT EXISTS (SELECT 1)\n EXEC sys.sp_addextendedproperty @name=N'MS_Description', @value=N'Khoá chính' , @level0type=N'SCHEMA',@level0name=N'dbo', @level1type=N'TABLE',@level1name=N'A', @level2type=N'COLUMN',@level2name=N'Id'\nELSE\nBEGIN\n EXEC sys.sp_updateextendedproperty @name=N'MS_Description', @value=N'x'\nEND");
  assert.equal(s.tables[0].note, undefined); assert.equal(s.tables[0].cols[0].note, "Khoá chính");
});

test("what DBML cannot say is listed: partial / foreign indexes, inheritance, domains, DEFINER objects, unknown columns", () => {
  const r = convert("CREATE TABLE t (id int, st varchar(3) CHECK (st IN ('A','B')), PRIMARY KEY (nope)); CREATE UNIQUE INDEX u ON t (id) WHERE st IS NULL; CREATE INDEX g ON ghost (id); CREATE INDEX z ON t (gone); CREATE TABLE k (id int) INHERITS (base); CREATE TABLE pt PARTITION OF t FOR VALUES IN (1); CREATE DOMAIN d AS text; CREATE TABLE t (id int);");
  assert.deepEqual(r.skipped, ["CHECK", "PRIMARY KEY (nope)", "INDEX u WHERE …", "INDEX g", "INHERITS base", "PARTITION pt", "DOMAIN", "CREATE TABLE t ×2"]);
  assert.deepEqual(r.dropped, ["INDEX t(gone)"]);
  assert.ok(!r.db.tables[0].indexes[0].unique);
  assert.deepEqual([...SqlDdlScript.parse("CREATE TABLE a (id int); CREATE DEFINER=`r`@`%` TRIGGER x BEFORE INSERT ON a FOR EACH ROW SET @a = 1; CREATE ALGORITHM=UNDEFINED DEFINER=`r`@`%` SQL SECURITY DEFINER VIEW `v` AS SELECT 1;").skipped], ["TRIGGER", "VIEW"]);
});

test("literals and quoted type names keep their text; SET DEFAULT is not a default; sequences are auto", () => {
  const r = convert("CREATE TYPE a.st AS ENUM ('x'); CREATE TYPE b.st AS ENUM ('y'); CREATE TABLE a.t (s a.st, e ENUM('In progress, late','B'), c SET('Red','Blue'), r \"Role\"[]); CREATE TABLE b.t (s b.st, p int REFERENCES a.t(s) ON DELETE SET DEFAULT NOT NULL, q int DEFAULT (NEXT VALUE FOR dbo.seq));");
  assert.match(r.text, /Enum a_st \{\n  x\n\}/); assert.match(r.text, /Table b\.t \{\n  s b_st/);
  assert.match(r.text, /"In progress, late"/); assert.match(r.text, /"set\('Red','Blue'\)"/); assert.match(r.text, /r "Role\[\]"/);
  assert.match(r.text, /p int \[not null\]\n  q int \[increment\]/);
});
