// Run: node --test src/one-editor/tests/xlsx-write-pure.test.js — workbooks written by XlsxWrite, zipped by Zip, read back by the vendored SheetJS mini: same value and same type in every cell.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const T = (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s;
const ctx = vm.createContext({ T, Blob, Response, CompressionStream, DecompressionStream, TextEncoder, TextDecoder });
vm.runInContext([read("js/core/zip-archive-deflate-raw.js"), read("js/extras/sql-on-tabs-pure.js"), read("js/core/xlsx-write-pure.js"), read("js/extras/xlsx-source-read-pure.js"),
  "globalThis.X = { Zip, W: xlsxWriteFactory(), S: xlsxSourceFactory(SqlTabsPure) };"].join("\n;\n"), ctx);
const { Zip, W, S } = ctx.X;
const lib = vm.createContext({ console, TextEncoder, TextDecoder });
lib.globalThis = lib; lib.self = lib; lib.window = lib;
vm.runInContext(read("../../tools/vendor/sheetjs-mini-0.20.3/xlsx-mini.js"), lib);
vm.runInContext("self.sheetjs ??= (OEWorkerLibs.sheetjs)()", lib);

async function book(sheets, o) {
  const r = W.build(sheets, o), zip = await Zip.create(r.parts), wb = lib.sheetjs.read(new Uint8Array(await zip.arrayBuffer()), { type: "array", cellNF: true });
  return { r, wb, at: (ref, i = 0) => wb.Sheets[wb.SheetNames[i]][ref], xml: n => new TextDecoder().decode(r.parts.find(p => p.name === n).data) };
}
const one = (values, o = {}) => book([{ name: "T", cols: ["v"], rows: values.map(v => [v]), typed: !!o.typed }], o);
const plain = x => JSON.parse(JSON.stringify(x));

test("strings become numbers only when Excel shows them back unchanged", async () => {
  const text = ["007", "+84901234567", "12345678901234567890", "1234567890123456", "1.000", "1,000", "1.234,56", "-0", "1e5", "=1+1", "@cmd", "+1", "-A1", ".5", "5.", "2026-12-25", " 12", "0x1F", "TRUE"];
  const b = await one(text);
  text.forEach((v, i) => { const c = b.at("A" + (i + 2)); assert.deepEqual([c.t, c.v, c.f], ["s", v, undefined], v); });
  assert.equal(b.r.report.ambiguous, 3);
  const nums = { "12": 12, "-1.5": -1.5, "0": 0, "0.125": 0.125, "42.10": 42.1, "123456789012345": 123456789012345 };
  const n = await one(Object.keys(nums));
  Object.values(nums).forEach((v, i) => { const c = n.at("A" + (i + 2)); assert.deepEqual([c.t, c.v], ["n", v]); });
  assert.equal(n.at("A6").z, "0.00");
  assert.equal(n.at("A7").z, "0");
  assert.equal((await one([123456789012, 0.1], { typed: true })).at("A2").z, "0");
});

test("1.000 is a number when its column proves the dot is a decimal point", async () => {
  const b = await one(["25.5", "1.000"]);
  assert.deepEqual([b.at("A3").t, b.at("A3").v, b.at("A3").z, b.r.report.ambiguous], ["n", 1, "0.000", 0]);
  const c = await one(["25.5", "1.000", "1.234.567"]);
  assert.equal(c.at("A3").t, "s");
  assert.equal(c.r.report.ambiguous, 2);
});

test("typed values keep their type", async () => {
  const b = await one(["12", 12, true, false, null, "", { a: 1 }, 1e15, 12345678901234567000, "1.000"], { typed: true });
  assert.deepEqual([b.at("A2").t, b.at("A2").v], ["s", "12"]);
  assert.deepEqual([b.at("A3").t, b.at("A3").v], ["n", 12]);
  assert.deepEqual([b.at("A4").v, b.at("A5").v, b.at("A4").t], [true, false, "b"]);
  assert.equal(b.at("A6"), undefined);
  assert.equal(b.at("A8").v, '{"a":1}');
  assert.deepEqual([b.at("A9").t, b.at("A10").t], ["s", "s"]);
  assert.equal(b.r.report.ambiguous, 0);
});

test("line breaks, emoji, control characters, lone surrogates and _x0041_ survive", async () => {
  const list = ["a\nb", "😀 ngày", "\u0001x\u000b", "_x0041_ _x41_", "<a & \"b\">", "  spaces  ", "tab\there", "\ud800!"];
  const b = await one([...list, "a\r\nb\rc"]);
  list.forEach((v, i) => assert.equal(b.at("A" + (i + 2)).v, v, JSON.stringify(v)));
  assert.equal(b.at("A10").v, "a\nb\nc");
});

test("a long cell is cut without splitting an emoji, and counted", async () => {
  const b = await one(["x".repeat(32766) + "😀z", "y".repeat(32767)]);
  assert.equal(b.at("A2").v.length, 32766);
  assert.equal(b.at("A3").v.length, 32767);
  assert.equal(b.r.report.cut, 1);
});

test("dates: text by default, real dates when asked, never a wrong day", async () => {
  const list = ["2026-12-25", "2026-12-25 09:30:00", "2026-12-25T09:30:15.250", "2026-02-30", "1900-02-28", "2026-12-25T09:30:00Z"];
  const off = await one(list);
  list.forEach((v, i) => assert.equal(off.at("A" + (i + 2)).v, v));
  const on = await one(list, { dates: true });
  assert.deepEqual([on.at("A2").t, on.at("A2").v], ["n", 46381]);
  assert.ok(Math.abs(on.at("A3").v - 46381.395833333) < 1e-8);
  assert.match(on.at("A4").z, /000/);
  ["A5", "A6", "A7"].forEach(r => assert.equal(on.at(r).t, "s", r));
  assert.equal(on.r.report.dates, 3);
  assert.equal(new Date(Date.UTC(1899, 11, 30) + 46381 * 864e5).toISOString().slice(0, 10), "2026-12-25");
});

test("sheet names: 31 characters, forbidden characters, unique, History", async () => {
  const names = ["a/b:c*?[x]", "Orders", "ORDERS", "x".repeat(40), "x".repeat(41), "", "History", "'quoted'"];
  const b = await book(names.map(name => ({ name, cols: ["a"], rows: [["1"]] })));
  assert.equal(new Set(b.wb.SheetNames.map(n => n.toLowerCase())).size, names.length);
  for (const n of b.wb.SheetNames) assert.ok(n.length <= 31 && !/[[\]:*?/\\]|^'|'$/.test(n) && n.toLowerCase() !== "history", n);
  assert.equal(b.wb.SheetNames[2], "ORDERS (2)");
});

test("empty table, empty workbook, a table past the row limit", async () => {
  const b = await book([{ name: "empty", cols: [], rows: [] }, { name: "head", cols: ["a", "b"], rows: [] }]);
  assert.deepEqual([...b.wb.SheetNames], ["empty", "head"]);
  assert.equal(b.at("B1", 1).v, "b");
  assert.equal((await book([])).wb.SheetNames.length, 1);
  const s = await book([{ name: "big", cols: ["a"], rows: Array.from({ length: 25 }, (_, i) => [String(i)]) }], { maxRows: 11 });
  assert.deepEqual(plain(s.r.report.sheets), [{ name: "big", rows: 10 }, { name: "big (2)", rows: 10 }, { name: "big (3)", rows: 5 }]);
  assert.deepEqual([s.at("A1", 2).v, s.at("A2", 2).v, s.r.report.split], ["a", 20, 2]);
  assert.throws(() => W.build([{ name: "w", cols: Array(16385).fill("c"), rows: [] }]), /cols/);
});

test("header is bold and frozen, filter covers the table, element order follows the schema", async () => {
  const b = await book([{ name: "T", cols: ["a", "b"], rows: [["1", "x"], ["2", "y"]] }]), x = b.xml("xl/worksheets/sheet1.xml");
  assert.match(x, /<pane ySplit="1"[^>]*state="frozen"/);
  assert.match(x, /<autoFilter ref="A1:B3"\/>/);
  const order = ["<sheetViews>", "<sheetFormatPr", "<cols>", "<sheetData>", "<autoFilter", "<pageMargins", "<ignoredErrors>"].map(t => x.indexOf(t));
  assert.ok(order.every((n, i) => n > 0 && (!i || n > order[i - 1])), order.join());
  assert.equal([W.col(0), W.col(25), W.col(26), W.col(701), W.col(702), W.col(16383)].join(), "A,Z,AA,ZZ,AAA,XFD");
});

test("sources: CSV keeps extra cells, JSON keeps long numbers and types, FIX guards are undone", () => {
  const c = plain(S.read({ name: "c", lang: "CSV", text: '\ufeffa;b\n1;2;3\n\n"x\ny";z\n' }));
  assert.deepEqual([c.cols, c.rows, c.typed], [["a", "b", "col3"], [["1", "2", "3"], ["x\ny", "z"]], false]);
  assert.equal(S.read({ name: "c", lang: "CSV", text: 'a,b\n1,"open\n' }).open, 2);
  const j = plain(S.read({ name: "j", lang: "JSON", text: '[{"id":12345678901234567890,"s":"a \\"1234567890123456789\\" b\\\\","ok":true},{"id":5,"p":0.12345678901234567,"n":null}]' }));
  assert.deepEqual(j, { name: "j", typed: true, cols: ["id", "s", "ok", "p", "n"], rows: [["12345678901234567890", 'a "1234567890123456789" b\\', true], [5, null, null, "0.12345678901234567", null]] });
  assert.throws(() => S.read({ name: "j", lang: "JSON", text: '{"a":1}' }), /json/);
  assert.throws(() => S.read({ name: "j", lang: "JSON", text: "[1]" }), /json/);
  assert.throws(() => S.read({ name: "l", lang: "JSONL", text: '{"a":1}\n\n{"a":2,}\n' }), /^Error: syntax:3:/);
  assert.throws(() => S.read({ name: "j", lang: "JSON", text: '[{"a":1},{"a":2,}]' }), /^Error: syntax:0:/);
  assert.throws(() => S.read({ name: "l", lang: "JSONL", text: '{"a":1}\nnull\n' }), /json/);
  assert.deepEqual(plain(S.read({ name: "l", lang: "JSONL", cols: ["b", "a"], text: '{"a":1}\n{"b":"2"}\n' })).rows, [[null, 1], ["2"]]);
  assert.deepEqual(plain(S.read({ name: "f", lang: "CSV", unguard: true, text: '\ufeffid,t\r\n"=""007""",\'=x;y;z\r\n' })).rows, [["007", "=x;y;z"]]);
});
