// Unit tests for phase 01: LogPayload.list, escaped/multi-line JSON, mixed JSON+XML, _log collision guard, Convert integration, and 2 MB performance.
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
vm.runInContext(FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { LogPayload, JsonTool, Convert };", ctx);
const { LogPayload, JsonTool, Convert } = ctx.M;

test("LogPayload.list: mixed JSON, XML, escaped JSON, multi-line JSON; skips [INFO]/[42]/<init>", () => {
  const log = [
    "2026-12-25 10:00:01 [INFO] [42] startup ok at java.<init>(App.java)",
    '2026-12-25 10:00:02 INFO [svc] req={"orderId":1234567890123456789,"price":27.50}',
    '2026-12-25 10:00:03 INFO [xml] res=<Order id="1"><Qty>5</Qty></Order> done',
    '2026-12-25 10:00:04 DEBUG [esc] raw="{\\"event\\":\\"ACK\\",\\"ref\\":9}"',
    "2026-12-25 10:00:05 WARN [ml] body={",
    '  "a": 1,',
    '  "b": 2',
    "}",
  ].join("\n");

  const items = LogPayload.list(log);
  assert.equal(items.length, 4);
  assert.equal(JSON.stringify(items.map(x => [x.kind, x.line, x.escaped, x.broken])), JSON.stringify([
    ["json", 2, false, false],
    ["xml", 3, false, false],
    ["json", 4, true, false],
    ["json", 5, false, false],
  ]));
  for (const it of items) {
    assert.ok(it.preview.length > 0 && it.preview.length <= 80);
    assert.ok(it.prefix.includes("2026-12-25"));
    assert.equal(typeof it.start, "number");
    assert.equal(typeof it.end, "number");
    assert.equal(typeof it.col, "number");
  }
  const ex = LogPayload.extract(log);
  assert.equal(ex.kind, "json");
  assert.equal(ex.count, 3);
  assert.equal(ex.other, 1);
});

test("LogPayload.buildText: single selection keeps line:col; withLog adds _log without colliding or rounding big numbers", () => {
  const log = [
    '2026-12-25 10:00:01 INFO [a] {"_log":"orig","id":1234567890123456789,"p":27.50}',
    '2026-12-25 10:00:02 INFO [b] [1,2]',
    '2026-12-25 10:00:03 INFO [c] raw="{\\"ok\\":true}"',
  ].join("\n");
  const items = LogPayload.list(log);
  assert.equal(items.length, 3);

  const single = LogPayload.buildText(log, items[2]);
  assert.equal(single.text.split("\n")[2].trim(), '{"ok":true}');

  const merged = LogPayload.buildText(log, items, { withLog: true });
  assert.equal(merged.renamed, true);
  assert.ok(merged.text.includes("1234567890123456789"), "big integer digits preserved");
  assert.ok(merged.text.includes("27.50"), "trailing decimal preserved");
  const parsed = JSON.parse(merged.text);
  assert.equal(parsed[0]._log, "orig");
  assert.ok(parsed[0]._log_2.includes("[a]"));
  assert.equal(JSON.stringify(parsed[1].payload), JSON.stringify([1, 2]));
  assert.ok(parsed[1]._log.includes("[b]"));
  assert.equal(parsed[2].ok, true);
});

test("LogPayload.scanRanges: caps at 500 items and flags truncated", () => {
  const lines = Array.from({ length: 520 }, (_, i) => `2026-12-25 10:00:00 INFO {"i":${i}}`).join("\n");
  const scan = LogPayload.scanRanges(lines);
  assert.equal(scan.items.length, 500);
  assert.equal(scan.truncated, true);
  assert.equal(LogPayload.list(lines).length, 500);
});

test("Convert.run: extracts log payloads in auto mode with note and flags fromLog", () => {
  const log = '2026-12-25 10:00:01 INFO [svc] {"id":1,"name":"Alice"}\n2026-12-25 10:00:02 INFO [svc] {"id":2,"name":"Bob"}';
  const r = Convert.run(log, "auto", "csv");
  assert.equal(r.from, "json");
  assert.equal(r.fromLog, true);
  assert.equal(r.out, "id,name\n1,Alice\n2,Bob");
  assert.ok(r.notes.some(n => /payload|JSON/i.test(n)));
});

test("LogPayload performance: 2 MB valid log and 2 MB unclosed brackets both finish under 1s", () => {
  const unit = '2026-12-25 10:00:01 INFO [svc] payload={"id":1,"msg":"hello world"}\n';
  const bigValid = unit.repeat(Math.floor(1950000 / unit.length));
  const t0 = Date.now();
  const r1 = LogPayload.scanRanges(bigValid);
  const d1 = Date.now() - t0;
  assert.ok(r1.items.length === 500 && r1.truncated);
  assert.ok(d1 < 1000, `2MB valid log took ${d1}ms`);

  const badJsonUnit = "2026-12-25 10:00:01 WARN [svc] unclosed {a: [b: ";
  const badJson = badJsonUnit.repeat(Math.floor(1950000 / badJsonUnit.length));
  const t1 = Date.now();
  LogPayload.scanRanges(badJson);
  const d2 = Date.now() - t1;
  assert.ok(d2 < 1000, `2MB unclosed JSON brackets took ${d2}ms`);

  const badXmlUnit = "2026-12-25 10:00:01 WARN [svc] <init> <open> ";
  const badXml = badXmlUnit.repeat(Math.floor(1950000 / badXmlUnit.length));
  const t2 = Date.now();
  LogPayload.scanRanges(badXml);
  const d3 = Date.now() - t2;
  assert.ok(d3 < 1000, `2MB unclosed XML tags took ${d3}ms`);
});
