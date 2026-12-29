// Run: node --test src/data-workbench/tests/fake-data.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const FILES = [
  "js/core/text-utils.js",
  "js/parsers/json-tolerant-parser.js",
  "../one-editor/js/extras/json-to-json-schema.js",
  "../one-editor/js/extras/fake-data-from-json-schema-pure.js",
  "js/parsers/format-extras.js",
  "js/parsers/fake-data-helper.js",
];

function load() {
  const ctx = vm.createContext({
    T: (s, args) => String(s).replace(/\{(\w+)\}/g, (m, k) => (args && Object.hasOwn(args, k) ? args[k] : m)),
  });
  const code = FILES.map(read).join("\n;\n") + "\n;globalThis.FakeDataTool = FakeDataTool; globalThis.FormatExtras = FormatExtras; globalThis.FakeData = FakeData;";
  vm.runInContext(code, ctx);
  return ctx;
}

const { FakeDataTool, FormatExtras } = load();

const ORDER_SCHEMA = JSON.stringify({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  required: ["orderId", "email", "symbol", "side", "qty", "price", "tradeDate", "code"],
  properties: {
    orderId: { type: "string", format: "uuid" },
    email: { type: "string", format: "email" },
    symbol: { type: "string", enum: ["HPG", "VNM", "FPT", "VCB"] },
    side: { type: "string", enum: ["BUY", "SELL"] },
    qty: { type: "integer", minimum: 100, maximum: 5000, multipleOf: 100 },
    price: { type: "number", minimum: 10, maximum: 200 },
    tradeDate: { type: "string", format: "date" },
    code: { type: "string", pattern: "^ORD-[0-9]{4}$" },
  },
});

test("same seed produces identical output; different seed differs", () => {
  const a = FakeDataTool.run(ORDER_SCHEMA, "", { count: 8, seed: "demo-42" });
  const b = FakeDataTool.run(ORDER_SCHEMA, "", { count: 8, seed: "demo-42" });
  const c = FakeDataTool.run(ORDER_SCHEMA, "", { count: 8, seed: "demo-43" });
  assert.equal(a.text, b.text);
  assert.notEqual(a.text, c.text);
  assert.equal(a.rows.length, 8);
  assert.equal(a.validation.valid, true);
  assert.equal(a.validation.errors.length, 0);
  assert.equal(a.notes.length, 0);
  for (const row of a.rows) assert.match(row.code, /^ORD-[0-9]{4}$/);
});

test("inferring schema from real JSON never leaks source values", () => {
  const secretSrc = JSON.stringify({
    email: "private.ceo@secret-corp.example",
    accountNo: "9988776655",
    name: "Nguyen Real Secret",
    token: "TOK_SUPER_SECRET_123456",
    amount: 987654321,
    active: true,
    createdAt: "2024-02-29",
  });
  const r = FakeDataTool.run("", secretSrc, { count: 20, seed: "7" });
  assert.equal(r.kind, "inferred");
  assert.equal(r.validation.valid, true);
  for (const needle of ["private.ceo@secret-corp.example", "9988776655", "Nguyen Real Secret", "TOK_SUPER_SECRET_123456", "987654321", "2024-02-29"]) {
    assert.equal(r.text.includes(needle), false, `leaked source value: ${needle}`);
    assert.equal(r.schemaText.includes(needle), false, `leaked into inferred schema: ${needle}`);
  }
  assert.ok(r.notes.some(n => n.msg.includes("không lấy lại giá trị thật")));
});

test("complex regex pattern and unsupported keywords are reported clearly", () => {
  const complexSchema = JSON.stringify({
    type: "object",
    required: ["secret"],
    propertyNames: { minLength: 2 },
    properties: {
      secret: { type: "string", pattern: "^(?=.*[A-Z])[a-z]{5}$" },
    },
  });
  const r = FakeDataTool.run(complexSchema, "", { count: 3, seed: "9" });
  assert.ok(r.notes.some(n => n.msg.includes("pattern phức tạp")), "should warn about complex pattern");
  assert.ok(r.notes.some(n => n.msg.includes("propertyNames")), "should warn about unchecked keyword");
  assert.equal(r.hasWarn, true);
  assert.equal(r.validation.valid, false, "validator must catch fallback not matching pattern");
});

test("invalid regex pattern warns clearly instead of failing silently", () => {
  const bad = JSON.stringify({ type: "object", properties: { a: { type: "string", pattern: "[unclosed" } } });
  const r = FakeDataTool.run(bad, "", { count: 2, seed: "1" });
  assert.ok(r.notes.some(n => n.msg.includes("pattern không hợp lệ")));
});

test("column list spec generates deterministic rows and rejects unknown kinds", () => {
  const a = FakeDataTool.run("id:uuid, name:name, price:price", "", { count: 5, seed: "abc" });
  const b = FakeDataTool.run("id:uuid, name:name, price:price", "", { count: 5, seed: "abc" });
  assert.equal(a.kind, "cols");
  assert.equal(a.text, b.text);
  assert.equal(a.rows.length, 5);
  assert.ok(a.rows.every(x => typeof x.id === "string" && typeof x.name === "string" && typeof x.price === "number"));
  assert.throws(() => FakeDataTool.run("id:notakind", "", { count: 2, seed: "1" }), /Không hiểu kiểu cột/);
});

test("count is clamped and empty input throws clear error", () => {
  assert.equal(FakeDataTool.clampCount(0), 10);
  assert.equal(FakeDataTool.clampCount(999999), 10000);
  assert.equal(FakeDataTool.clampCount("3"), 3);
  assert.throws(() => FakeDataTool.run("", "", { count: 5, seed: "1" }), /Chưa có JSON Schema/);
  const res = FakeDataTool.run(ORDER_SCHEMA, "", { count: 2, seed: "1" });
  assert.equal(FormatExtras.validateSchema(res.rows, JSON.stringify({ type: "array", items: JSON.parse(ORDER_SCHEMA) })).valid, true);
});
