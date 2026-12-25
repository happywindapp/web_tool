// Run: node --test src/diagram-editor/tests/new-features.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vendor = path.join(root, "../../tools/vendor");

const ctx = vm.createContext({
  T: s => s,
  TextEncoder, TextDecoder, Uint8Array, Uint32Array, DataView, ArrayBuffer, btoa, atob,
  VendorScripts: {},
  Graphviz: { ready: async () => {}, svg: (dot, eng) => `<svg data-eng="${eng}">${dot}</svg>` },
  DiagramError: class extends Error { constructor(m, o = {}) { super(m); Object.assign(this, o); } },
});

const load = (...files) => vm.runInContext(
  files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") +
  "\n;Object.assign(globalThis, { DbmlSql, DiagramMeta, MdBlocks, DbmlToDot, StructurizrParser, StructurizrViews, PlantumlEngine, GraphvizDotEngine, GRAPHVIZ_SAMPLES });",
  ctx
);
vm.runInContext(fs.readFileSync(path.join(vendor, "dbml-parse-11.0.0.min.js"), "utf8"), ctx);
load(
  "../one-editor/js/core/sql-ddl-tokenizer-pure.js",
  "../one-editor/js/core/sql-ddl-column-parser-pure.js",
  "../one-editor/js/core/sql-ddl-script-parser-pure.js",
  "../one-editor/js/core/sql-ddl-to-dbml-pure.js",
  "js/core/dbml-sql-converter.js",
  "js/core/diagram-image-meta.js",
  "js/core/markdown-fence-extractor.js",
  "js/engines/dbml-schema-to-dot.js",
  "js/engines/structurizr-dsl-parser.js",
  "js/engines/structurizr-view-to-dot.js",
  "js/engines/plantuml-engine.js",
  "js/samples/graphviz-samples.js",
  "js/engines/graphviz-dot-engine.js"
);
const { DbmlSql, DiagramMeta, MdBlocks, DbmlToDot, StructurizrParser, StructurizrViews, PlantumlEngine, GraphvizDotEngine, DbmlParse } = ctx;

function parseDbml(code) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return report.getValue();
}

const SAMPLE_DBML = `
Enum order_status {
  pending
  paid
}
Table users [note: 'Registered accounts'] {
  id bigint [pk, increment]
  email varchar(120) [unique, not null, note: 'Login email']
  status order_status [not null, default: 'pending']
}
Table orders {
  id bigint [pk, increment]
  user_id bigint [not null]
  total decimal(12,2) [not null, default: 0]
  indexes {
    (user_id) [name: 'idx_orders_user']
  }
}
Table logs {
  id bigint [pk]
  msg text
}
Ref: orders.user_id > users.id [delete: cascade]
TableGroup core {
  users
}
TableGroup ops {
  logs
}
`;

test("dbml-sql: converts DBML AST to PostgreSQL, MySQL and SQL Server DDL", () => {
  const db = parseDbml(SAMPLE_DBML);
  const pg = DbmlSql.toSql(db, "postgres");
  assert.match(pg, /CREATE TYPE "order_status" AS ENUM \('pending', 'paid'\)/);
  assert.match(pg, /"id" BIGSERIAL PRIMARY KEY/);
  assert.match(pg, /CREATE INDEX "idx_orders_user" ON "orders" \("user_id"\)/);
  assert.match(pg, /ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_user_id" FOREIGN KEY \("user_id"\) REFERENCES "users" \("id"\) ON DELETE CASCADE/);

  const my = DbmlSql.toSql(db, "mysql");
  assert.match(my, /`id` BIGINT AUTO_INCREMENT PRIMARY KEY/);
  assert.match(my, /ENUM\('pending', 'paid'\)/);

  const ms = DbmlSql.toSql(db, "mssql");
  assert.match(ms, /\[id\] BIGINT IDENTITY\(1,1\) PRIMARY KEY/);
  assert.match(ms, /\[email\] NVARCHAR\(120\)/);
  assert.match(ms, /CHECK \(\[status\] IN \('pending', 'paid'\)\)/);
});

test("dbml-sql: imports SQL CREATE TABLE + ALTER TABLE FK back to valid DBML", () => {
  const sql = `
    -- demo schema
    CREATE TABLE dbo.customers (
      id INT IDENTITY(1,1) PRIMARY KEY,
      email VARCHAR(120) NOT NULL UNIQUE
    );
    CREATE TABLE orders (
      id BIGINT AUTO_INCREMENT,
      customer_id INT NOT NULL REFERENCES customers(id),
      created_at TIMESTAMP DEFAULT '2026-01-01',
      PRIMARY KEY (id)
    );
    CREATE TABLE order_items (
      order_id BIGINT NOT NULL,
      sku VARCHAR(40) NOT NULL,
      PRIMARY KEY (order_id, sku)
    );
    ALTER TABLE order_items ADD CONSTRAINT fk_item_order FOREIGN KEY (order_id) REFERENCES orders(id);
  `;
  const dbml = DbmlSql.fromSql(sql);
  assert.match(dbml, /Table customers \{/);
  assert.match(dbml, /id int \[pk, increment\]/);
  assert.match(dbml, /Ref: orders\.customer_id > customers\.id/);
  assert.match(dbml, /Ref: order_items\.order_id > orders\.id/);
  const reparsed = parseDbml(dbml);
  assert.equal(reparsed.tables.length, 3);
  assert.equal(reparsed.refs.length, 2);
});

test("dbml-sql: converts DBML AST to Mermaid erDiagram", () => {
  const db = parseDbml(SAMPLE_DBML);
  const mmd = DbmlSql.toMermaidEr(db);
  assert.match(mmd, /^erDiagram/);
  assert.match(mmd, /users \{/);
  assert.match(mmd, /bigint user_id FK/);
  assert.match(mmd, /orders \}o--\|\| users : "user_id -> id"/);
});

test("diagram-meta: embeds and extracts source from SVG and PNG", () => {
  const meta = { tab: "mermaid", code: "flowchart LR\n  A[Xin chào] --> B", config: '{"theme":"default"}' };
  const svg = DiagramMeta.embedInSvg('<?xml version="1.0"?><svg width="10" height="10"></svg>', meta);
  assert.deepEqual({ ...DiagramMeta.extractFromSvg(svg) }, meta);
  assert.equal(DiagramMeta.extractFromSvg("<svg></svg>"), null);

  // Minimal valid PNG (signature + 13-byte IHDR + 0-byte IEND)
  const png = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83, 222,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const withMeta = DiagramMeta.embedInPng(png, meta);
  assert.ok(withMeta.length > png.length);
  assert.deepEqual({ ...DiagramMeta.extractFromPng(withMeta) }, meta);
  assert.equal(DiagramMeta.extractFromPng(png), null);
  assert.equal(DiagramMeta.extractFromPng(new Uint8Array([1, 2, 3])), null);
});

test("markdown-blocks: extracts all diagram fences across languages and skips plain code", () => {
  const md = [
    "# Architecture",
    "```js",
    "console.log(1);",
    "```",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "~~~dot",
    "digraph G { X -> Y }",
    "~~~",
    "```dbml",
    "Table users { id int [pk] }",
    "```",
  ].join("\n");
  const blocks = MdBlocks.extract(md);
  assert.equal(blocks.length, 3);
  assert.deepEqual([...blocks.map(b => b.engine)], ["mermaid", "graphviz", "dbml"]);
  assert.equal(blocks[0].line, 5);
  assert.equal(blocks[1].preview, "digraph G { X -> Y }");
});

test("dbml-to-dot: supports TableGroup filtering (only vs rel), enum toggle and notes tooltip", () => {
  const db = parseDbml(SAMPLE_DBML);
  const full = DbmlToDot.build(db);
  assert.match(full, /tooltip="Registered accounts"/);
  assert.match(full, /TOOLTIP="Login email"/);

  const noEnum = DbmlToDot.build(db, { enums: "hide" });
  assert.ok(!noEnum.includes("«enum»"));

  const onlyCore = DbmlToDot.build(db, { group: "only:core" });
  assert.ok(onlyCore.includes(">users<"));
  assert.ok(!onlyCore.includes(">orders<"));
  assert.ok(!onlyCore.includes(">logs<"));

  const relCore = DbmlToDot.build(db, { group: "rel:core" });
  assert.ok(relCore.includes(">users<"));
  assert.ok(relCore.includes(">orders<"), "direct FK neighbor is included in rel: mode");
  assert.ok(!relCore.includes(">logs<"), "unrelated table stays excluded");
});

test("structurizr: drillMap links system→container and container→component, legend & rankdir work", () => {
  const ws = StructurizrParser.parse(`workspace {
    model {
      u = person "User"
      s = softwareSystem "Bank" {
        api = container "API" {
          ctrl = component "Ctrl"
        }
      }
      u -> ctrl "Uses"
    }
    views {
      systemContext s "l1" {
        include *
      }
      container s "l2" {
        include *
      }
      component api "l3" {
        include *
      }
    }
  }`);
  const views = StructurizrViews.list(ws);
  const d1 = StructurizrViews.drillMap(ws, views[0], views);
  const bankUid = ws.elements.find(e => e.name === "Bank").uid;
  const apiUid = ws.elements.find(e => e.name === "API").uid;
  assert.equal(d1[bankUid].id, "l2");
  const d2 = StructurizrViews.drillMap(ws, views[1], views);
  assert.equal(d2[apiUid].id, "l3");
  const out = StructurizrViews.dot(ws, views[0], { rankdir: "LR", legend: "show", drillMap: d1 });
  assert.match(out.text, /rankdir=LR/);
  assert.match(out.text, /id="sz_/);
  assert.match(out.text, /cluster_legend/);
});

test("plantuml: applyTheme injects theme after @startuml and skips when already declared", () => {
  const a = PlantumlEngine.applyTheme("@startuml\nA -> B\n@enduml", "cerulean");
  assert.equal(a.offset, 1);
  assert.equal(a.lines[1], "!theme cerulean");
  const b = PlantumlEngine.applyTheme("@startuml\n!theme plain\nA -> B\n@enduml", "cerulean");
  assert.equal(b.offset, 0);
});

test("graphviz-dot: parses error line and renders with selected layout engine", async () => {
  const err = GraphvizDotEngine.errorOf("Error: <stdin>: syntax error in line 3 near '['");
  assert.equal(err.line, 3);
  assert.equal(err.syntax, true);
  const res = await GraphvizDotEngine.render("digraph G { A -> B }", { engine: "neato" });
  assert.match(res.svg, /data-eng="neato"/);
  assert.equal(res.type, "Graphviz (neato)");
});
