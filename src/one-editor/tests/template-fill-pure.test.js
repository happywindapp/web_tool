// Template + table (phase 19b): columns, filters, header / footer, errors with a place, file names of the ZIP.
// Run: node --test src/one-editor/tests/template-fill-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const ctx = vm.createContext({ T: s => s, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream });
["js/extras/sql-on-tabs-pure.js", "js/extras/template-fill-pure.js", "js/core/zip-archive-deflate-raw.js"].forEach(f => vm.runInContext(read(f), ctx));
const { SqlTabsPure: S, TemplateFill: F, Zip } = vm.runInContext("({ SqlTabsPure, TemplateFill, Zip })", ctx);
const plain = v => JSON.parse(JSON.stringify(v));
const fill = (tpl, csv, o) => { const t = S.readTable(csv, "CSV", true), c = F.compile(tpl, t.cols, o); assert.deepEqual(plain(c.errors), []); return F.fill(c, t.rows, { today: "2026-12-24", ...o }); };

test("00123 and 42.10 stay as typed, rows joined, names trimmed and case-insensitive", () => {
  assert.equal(fill("{{ ID }}={{Price}}", "id,price\n00123,42.10\n7,1e3\n"), "00123=42.10\n7=1e3");
  assert.equal(fill("({{id}})\n", "id\n1\n2\n", { sep: ",\n" }), "(1),\n(2)");
});

test("filters: sql / sqln escape quotes, empty = NULL, chain and default, json / csv / html", () => {
  const csv = "n,e\n\"O'Brien <a> \"\"x\"\"\",\n";
  assert.equal(fill("{{n|sql}} {{n|sqln}} {{e|sql}} {{e|default:it's|sql}}", csv), `'O''Brien <a> "x"' N'O''Brien <a> "x"' NULL 'it''s'`);
  assert.equal(fill("{{n|json}} {{e|json}} {{n|csv}}", csv), `"O'Brien <a> \\"x\\"" null "O'Brien <a> ""x"""`);
  assert.equal(fill("{{n|html|upper}}|{{e|default: a:b }}|{{e}}", csv), "O&#39;BRIEN &LT;A&GT; &QUOT;X&QUOT;| a:b |");
  assert.equal(fill("{{a|trim|lower}}", "a\n  ĐẶNG \n"), "đặng");
});

test("JSON numbers and booleans keep their digits, no quotes in sql", () => {
  const c = F.compile("{{a|sql}} {{a|json}} {{b|sql}} {{b|json}}", ["a", "b"]);
  assert.equal(F.fill(c, [[{ raw: "12345678901234567890.10" }, { raw: "true" }]]), "12345678901234567890.10 12345678901234567890.10 'true' true");
});

test("header / footer once, {{#}} row number (row count there), {{@today}}, \\{{ stays", () => {
  const out = fill("{{header}}\nBEGIN {{#}} {{@today}}\n{{/header}}\n{{#}}: {{a}} \\{{a}}\n{{footer}}\nEND\n{{/footer}}\n", "a\nx\ny\n");
  assert.equal(out, "BEGIN 2 2026-12-24\n1: x {{a}}\n2: y {{a}}\nEND\n");
  assert.equal(fill("{{header}}\r\nH\r\n{{/header}}\r\n{{a}}\r\n", "a\r\nx\r\n"), "H\r\nx");
});

test("errors carry line:col and a near name; SQL without |sql is a warning", () => {
  const c = F.compile("Dear {{tradr}},\n{{id|sqll}} {{id}\n{{header}}{{id}}{{/header}}{{/footer}}", ["trader", "id"], { sql: true });
  assert.deepEqual(plain(c.errors.map(e => [e.line, e.col, e.code, e.near || ""])).sort(), [[1, 6, "column", "trader"], [2, 1, "filter", "sql"], [2, 13, "open", ""], [3, 11, "once", ""], [3, 28, "block", ""]].sort());
  assert.deepEqual(plain(F.compile("a = {{id}} and b = {{id|upper|sqln}}", ["id"], { sql: true }).warnings), [{ line: 1, col: 5, code: "sql", name: "id" }]);
  assert.equal(F.compile("{{Tên khách}}", ["ten_khach"]).errors[0].near, "ten_khach");
  assert.equal(F.compile("{{zzzz}}", ["trader"]).errors[0].near, "");
});

test("empty cells counted per used column; limits throw", () => {
  const c = F.compile("{{b}}", ["a", "b"]);
  assert.deepEqual(plain(F.empties(c, [["1", null], [null, "x"], ["1", ""]])), [{ col: 1, n: 2 }]);
  assert.throws(() => F.fill(c, Array(F.MAX_ROWS + 1).fill(["", ""])), { code: "rows" });
  assert.throws(() => F.fill(F.compile("{{a}}", ["a"]), Array(60).fill(["đ".repeat(500000)])), { code: "bytes" });
});

test("ZIP: Vietnamese names, forbidden characters, reserved and repeated names; readable again", async () => {
  const rows = [["Đặng Văn A", "1"], ["đặng văn a", "2"], ["a/b:c?", "3"], ["CON", "4"], [null, "5"], ["x. ", "6"]], cols = ["n", "v"];
  const files = F.files(F.compile("{{header}}\nh\n{{/header}}\n{{#}} {{v}}\n", cols), F.compile("{{n}}.txt", cols), rows);
  assert.deepEqual(plain(files.map(f => f.name)), ["Đặng Văn A.txt", "đặng văn a (2).txt", "a_b_c_.txt", "_CON.txt", "row-5.txt", "x. .txt"]);
  assert.equal(files[2].text, "h\n3 3\n");
  const back = await Zip.read(await Zip.create(files.map(f => ({ name: f.name, data: new TextEncoder().encode(f.text) }))));
  assert.equal(back[0].name, "Đặng Văn A.txt");
  assert.equal(new TextDecoder().decode(await back[1].bytes()), "h\n2 2\n");
  assert.ok(F.safeName("x".repeat(500) + ".json", 1).length <= 120);
});

test("50,000 rows: fill and same-name files stay fast", () => {
  const rows = Array.from({ length: 50000 }, (_, i) => ["name", String(i)]), c = F.compile("INSERT INTO t VALUES ({{n|sql}}, {{v|sql}});", ["n", "v"]), t0 = Date.now();
  assert.equal(F.fill(c, rows).split("\n").length, 50000);
  assert.equal(F.files(c, F.compile("{{n}}.sql", ["n", "v"]), rows).at(-1).name, "name (50000).sql");
  assert.ok(Date.now() - t0 < 4000, "took " + (Date.now() - t0) + " ms");
});

test("batches: 50,001 and 100,000 rows, byte limit first, one row too big, order and numbers kept", () => {
  const tpl = F.compile("{{header}}\n-- {{#}}\n{{/header}}\n{{#}}:{{v}}", ["v"]), rows = n => Array.from({ length: n }, (_, i) => ["x" + i]);
  const run = (r, o) => [...F.batches(tpl, r, { today: "2026-12-24", ...o })].map(plain), nums = l => l.flatMap(p => p.text.split("\n").slice(1).map(x => +x.split(":")[0]));
  const a = run(rows(50001)), b = run(rows(100000));
  assert.deepEqual([a.map(p => [p.first, p.rows]), b.map(p => [p.first, p.rows])], [[[1, 50000], [50001, 1]], [[1, 50000], [50001, 50000]]]);
  assert.ok(a[1].text === "-- 1\n50001:x50000" && nums(b).every((x, i) => x === i + 1));
  const wide = Array.from({ length: 100 }, () => ["é".repeat(50)]), c = run(wide, { maxBytes: 1000 });
  assert.ok(c.length > 10 && c.every(p => Buffer.byteLength(p.text) <= 1000) && nums(c).length === 100);
  const d = run([["a"], ["b".repeat(500)], ["c"]], { maxBytes: 200 });
  assert.deepEqual([d.map(p => p.rows), d.flatMap(p => p.bad), nums(d)], [[2], [2], [1, 3]]);
  assert.deepEqual(run([["b".repeat(500)]], { maxBytes: 100 }).map(p => [p.rows, p.bad]), [[0, [1]]]);
});

test("file batches: a name used in an earlier part is numbered, nothing lost or doubled", () => {
  const tpl = F.compile("{{v}}", ["v"]), name = F.compile("same.txt", ["v"]), parts = [...F.fileBatches(tpl, name, [["1"], ["2"], ["3"], ["4"], ["5"]], { maxRows: 2 })].map(plain);
  assert.deepEqual(parts.map(p => p.files.map(f => [f.name, f.text])), [[["same.txt", "1\n"], ["same (2).txt", "2\n"]], [["same (3).txt", "3\n"], ["same (4).txt", "4\n"]], [["same (5).txt", "5\n"]]]);
});
