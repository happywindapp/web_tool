// Run: node --test src/diagram-editor/tests/dbml-schema-to-dot.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vendor = path.join(root, "../../tools/vendor");
const ctx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(vendor, "dbml-parse-11.0.0.min.js"), "utf8") + "\n;\n" +
  fs.readFileSync(path.join(root, "js/engines/dbml-schema-to-dot.js"), "utf8") +
  "\n;Object.assign(globalThis, { DbmlParse, DbmlToDot });",
  ctx
);
const { DbmlParse, DbmlToDot } = ctx;

function parseDbml(code) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return report.getValue();
}

const SCHEMA = `
Table core.users {
  id int [pk]
  manager_id int
}
Table core.profiles {
  user_id int [pk]
}
Table orders {
  id int [pk]
  user_id int
}
Table items {
  id int [pk]
  order_id int
}
Table tags {
  id int [pk]
}
Table shipments {
  id int [pk]
  item_id int
}
Table orphan_log {
  id int [pk]
}
Ref: core.users.manager_id > core.users.id
Ref: core.profiles.user_id - core.users.id
Ref: orders.user_id > core.users.id
Ref: items.order_id > orders.id
Ref: items.id <> tags.id
Ref: shipments.item_id > items.id
TableGroup g_core {
  core.users
  core.profiles
}
`;

test("dbml-near: BFS follows undirected refs across 1, 2, 3 hops including schema names and many-to-many", () => {
  const db = parseDbml(SCHEMA);
  const h1 = [...DbmlToDot.visibleTables(db, "near:1:orders")].sort();
  assert.deepEqual(h1, ["core.users", "public.items", "public.orders"]);

  const h2 = [...DbmlToDot.visibleTables(db, "near:2:orders")].sort();
  assert.deepEqual(h2, ["core.profiles", "core.users", "public.items", "public.orders", "public.shipments", "public.tags"]);

  const h1Schema = [...DbmlToDot.visibleTables(db, "near:1:core.users")].sort();
  assert.deepEqual(h1Schema, ["core.profiles", "core.users", "public.orders"]);
});

test("dbml-near: self-reference does not crash and orphan table returns only itself", () => {
  const db = parseDbml(SCHEMA);
  const orphan = [...DbmlToDot.visibleTables(db, "near:3:orphan_log")];
  assert.deepEqual(orphan, ["public.orphan_log"]);

  const selfDot = DbmlToDot.build(db, { group: "near:1:orphan_log" });
  assert.ok(selfDot.includes(">orphan_log<"));
  assert.ok(!selfDot.includes("+#"));
  assert.ok(!selfDot.includes("+1"));
});

test("dbml-near: missing table returns null so engine falls back with warning", () => {
  const db = parseDbml(SCHEMA);
  assert.equal(DbmlToDot.visibleTables(db, "near:1:does_not_exist"), null);
  assert.equal(DbmlToDot.visibleTables(db, "near:2:core.missing"), null);
});

test("dbml-near: boundary tables show +n hidden link counts while self-refs do not count as hidden", () => {
  const db = parseDbml(SCHEMA);
  const allowed = DbmlToDot.visibleTables(db, "near:1:orders");
  const hidden = DbmlToDot.hiddenCounts(db, allowed);
  assert.equal(hidden.get("public.orders") || 0, 0);
  // core.users links to hidden core.profiles (self-ref to manager_id is NOT hidden)
  assert.equal(hidden.get("core.users"), 1);
  // public.items links to hidden tags (<>) and shipments
  assert.equal(hidden.get("public.items"), 2);

  const dot = DbmlToDot.build(db, { group: "near:1:orders" });
  assert.ok(dot.includes(">core.users</B> <FONT COLOR=\"#fef08a\">+1</FONT>"));
  assert.ok(dot.includes(">items</B> <FONT COLOR=\"#fef08a\">+2</FONT>"));
  assert.ok(dot.includes(">orders</B></FONT>"));
});

test("dbml-near: legacy rel: and only: filters keep exact previous behavior", () => {
  const db = parseDbml(SCHEMA);
  const only = [...DbmlToDot.visibleTables(db, "only:g_core")].sort();
  assert.deepEqual(only, ["core.profiles", "core.users"]);

  const rel = [...DbmlToDot.visibleTables(db, "rel:g_core")].sort();
  assert.deepEqual(rel, ["core.profiles", "core.users", "public.orders"]);
});

test("dbml-near: preserves original table node indices (t{i}) when filtered", () => {
  const db = parseDbml(SCHEMA);
  const dot = DbmlToDot.build(db, { group: "near:1:orphan_log" });
  assert.match(dot, /\bt6 \[label=/);
});

test("dbml-near + diff: filters union graph so connected dropped tables stay visible while distant dropped tables are hidden", () => {
  const db = parseDbml(SCHEMA);
  const diff = {
    tables: [
      {
        name: "old_order_notes",
        state: "drop",
        a: {
          schema: "",
          name: "old_order_notes",
          cols: [{ name: "id", type: "int", notNull: true }, { name: "order_id", type: "int", notNull: true }],
          fks: [{ cols: ["order_id"], toSchema: "", toTable: "orders", toCols: ["id"] }],
        },
      },
      {
        name: "far_deleted",
        state: "drop",
        a: {
          schema: "",
          name: "far_deleted",
          cols: [{ name: "id", type: "int", notNull: true }],
          fks: [],
        },
      },
    ],
  };
  const vis = [...DbmlToDot.visibleTables(db, "near:1:orders", diff)].sort();
  assert.deepEqual(vis, ["core.users", "public.items", "public.old_order_notes", "public.orders"]);

  const dot = DbmlToDot.build(db, { group: "near:1:orders", diff });
  assert.ok(dot.includes("− old_order_notes"), "connected dropped table should remain visible");
  assert.ok(!dot.includes("far_deleted"), "distant dropped table should be filtered out");

  // Filtering centered on a dropped table itself also works on the union graph.
  const visDropped = [...DbmlToDot.visibleTables(db, "near:1:old_order_notes", diff)].sort();
  assert.deepEqual(visDropped, ["public.old_order_notes", "public.orders"]);
});
