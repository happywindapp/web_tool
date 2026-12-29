// Unit tests for phase 02: RowExplode (1-level & 2-level nested arrays, empty/missing arrays, 19-digit IDs, dotted keys, column collisions, 200k cap).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "third-party/js-yaml.min.js",
  "js/core/i18n-ui-language-vi-en.js",
  "js/core/text-utils.js",
  "js/parsers/format-detect.js",
  "js/parsers/json-tolerant-parser.js",
  "js/parsers/markup-tolerant-parser.js",
  "js/parsers/csv-parser.js",
  "js/parsers/log-payload-extract.js",
  "js/converters/value-model.js",
  "js/converters/row-explode.js",
  "js/converters/table-shape.js",
  "js/converters/xml-value-mapper.js",
  "js/converters/output-writers.js",
  "js/converters/extra-formats.js",
  "js/converters/sql-ddl-writer.js",
  "js/converters/json-to-type-definitions.js",
  "../one-editor/js/extras/json-to-json-schema.js",
  "js/converters/convert-engine.js",
];

const ctx = vm.createContext({ console });
vm.runInContext(FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { RowExplode, TableShape, Convert, JsonTool, Val };", ctx);
const { RowExplode, Convert, JsonTool, Val } = ctx.M;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test("RowExplode: object array, scalar array, empty/missing array, index column", () => {
  const input = `[
    {"orderId":1234567890123456789,"items":[{"sku":"A","qty":2},{"sku":"B","qty":1}],"tags":["vip","fast"]},
    {"orderId":1234567890123456790,"items":[]},
    {"orderId":1234567890123456791}
  ]`;
  const r = Convert.run(input, "json", "csv", { explode: JSON.stringify(["items"]), explodeIndex: true });
  assert.equal(r.exploded, true);
  assert.equal(r.out, [
    "orderId,items.sku,items.qty,tags,items.#",
    '1234567890123456789,A,2,"[""vip"",""fast""]",1',
    '1234567890123456789,B,1,"[""vip"",""fast""]",2',
    "1234567890123456790,,,,",
    "1234567890123456791,,,,",
  ].join("\n"));
  assert.ok(r.notes.some(n => n.includes("3") && n.includes("4")));
  assert.ok(r.notes.some(n => /nhân lên|multiplied/i.test(n)));

  // Scalar array stays single column named "tags"
  const s = Convert.run(input, "json", "csv", { explode: JSON.stringify(["tags"]), explodeIndex: true });
  assert.ok(s.out.startsWith("orderId,items,tags,tags.#\n"));
  assert.ok(s.out.includes(",vip,1\n"));
  assert.ok(s.out.includes(",fast,2\n"));
});

test("RowExplode: 2-level nested array without cross-joining sibling arrays", () => {
  const data = [
    { id: 1, groups: [{ name: "G1", items: [{ sku: "X" }, { sku: "Y" }] }, { name: "G2", items: [] }], notes: ["n1", "n2"] },
    { id: 2, groups: [] },
  ];
  const paths = RowExplode.paths(data);
  eq(paths, [["groups"], ["groups", "items"], ["notes"]]);

  const r = Convert.run(JSON.stringify(data), "json", "csv", { explode: JSON.stringify(["groups", "items"]) });
  assert.equal(r.out, [
    "id,groups.name,groups.items.sku,notes",
    '1,G1,X,"[""n1"",""n2""]"',
    '1,G1,Y,"[""n1"",""n2""]"',
    '1,G2,,"[""n1"",""n2""]"',
    "2,,,",
  ].join("\n"));
});

test("RowExplode: dotted keys stay intact (never split('.')) and column collisions never overwrite", () => {
  const raw = JSON.stringify([
    {
      "a.b": [{ sku: "S1" }, { sku: "S2" }],
      "a.b.sku": "PARENT_COL",
      "meta.tag": "T1",
    },
  ]);
  const r = Convert.run(raw, "json", "csv", { explode: JSON.stringify(["a.b"]) });
  eq(r.arrayPaths, [["a.b"]]);
  const lines = r.out.split("\n");
  assert.equal(lines[0], "a.b.sku,a.b.sku_2,meta.tag");
  assert.equal(lines[1], "S1,PARENT_COL,T1");
  assert.equal(lines[2], "S2,PARENT_COL,T1");
  assert.ok(r.notes.some(n => n.includes("a.b.sku_2")));
});

test("RowExplode: pickCols runs AFTER exploding", () => {
  const raw = '[{"id":1,"items":[{"sku":"A","qty":2},{"sku":"B","qty":3}]}]';
  const r = Convert.run(raw, "json", "csv", { explode: JSON.stringify(["items"]), pickCols: ["id", "items.sku"] });
  assert.equal(r.out, "id,items.sku\n1,A\n1,B");
});

test("RowExplode: exceeding 200,000 rows throws error instead of silently truncating", () => {
  const items = Array.from({ length: 201 }, (_, i) => ({
    id: i,
    arr: Array.from({ length: 1000 }, (_, j) => j),
  }));
  assert.throws(() => RowExplode.run(items, ["arr"]), /200[.,]000/);

  // Single row with 200,001 elements also throws immediately
  assert.throws(() => RowExplode.run([{ arr: new Array(200001).fill(1) }], ["arr"]), /200[.,]000/);
});
