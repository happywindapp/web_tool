// Run: node --test src/one-editor/tests/two-way-span-splice.test.js — BlockSplice / JsonSpan / CsvSpan: View 2 edits rewrite only what changed in View 1.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s,
  TextUtil: { stripBom: s => String(s || "").replace(/^﻿/, "") },
});
vm.runInContext([
  "../data-workbench/js/parsers/csv-parser.js",
  "js/preview/markdown-inline-parser.js",
  "js/preview/markdown-safe-renderer.js",
  "js/core/block-splice-pure.js",
  "js/core/json-span-edit-pure.js",
  "js/core/csv-span-edit-pure.js",
  "js/core/two-way-edit-pure.js",
  "js/preview/table-edit-pure.js",
].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { MdRender, BlockSplice, JsonSpan, CsvSpan, TwoWayEdit, TableEditPure });", ctx);
const { MdRender, BlockSplice, JsonSpan, CsvSpan, TwoWayEdit, TableEditPure } = ctx;

const MD = "---\ntitle: Demo\n---\n\n# Title\n\nPara one\nsoft two with snake_case\n\n<!-- note -->\n\n* star\n* two\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n\n[r]: https://example.com\n\nLast.\n";
const spansOf = text => BlockSplice.lineSpans(text, MdRender.parse(text));

test("MdRender: top-level blocks carry their last source line (non-enumerable end)", () => {
  const nodes = MdRender.parse(MD), slices = spansOf(MD).map(s => s && MD.slice(s[0], s[1]));
  assert.ok(!Object.keys(nodes[0]).includes("end"));
  assert.ok(slices.includes("Para one\nsoft two with snake_case"));
  assert.ok(slices.includes("* star\n* two"));
  assert.ok(slices.includes("| a | b |\n|:--|--:|\n| 1 | 2 |"));
  assert.ok(slices.includes("Last."));
});

test("MdRender: an unclosed fence (top level, in a quote, in a list) still parses", () => {
  for (const s of ["```", "a\n```", "> ```\n> x", "- item\n  ```\n  code"]) assert.ok(Array.isArray(MdRender.parse(s)), s);
  assert.equal(spansOf("a\n\n```js\nx\n").filter(Boolean).length, 2);
});

test("BlockSplice.patch: only the edited block changes, gaps (frontmatter, comments, refs) stay", () => {
  const spans = spansOf(MD), last = spans.length - 1;
  const entries = spans.map((_, k) => ({ k, same: k !== last, get: () => "Last.X" }));
  const r = BlockSplice.patch(MD, spans, entries, "\n\n");
  assert.equal(r.text, MD.replace("Last.", "Last.X"));
  assert.equal(r.text.slice(r.spans[last][0], r.spans[last][1]), "Last.X");
});

test("BlockSplice.patch: insert after a block, delete a block, insert into an empty doc", () => {
  const src = "A\n\nB\n\nC\n", spans = [[0, 1], [3, 4], [6, 7]];
  const ins = BlockSplice.patch(src, spans, [{ k: 0, same: true }, { k: -1, get: () => "N" }, { k: 1, same: true }, { k: 2, same: true }], "\n\n");
  assert.equal(ins.text, "A\n\nN\n\nB\n\nC\n");
  const del = BlockSplice.patch(src, spans, [{ k: 0, same: true }, { k: 2, same: true }], "\n\n");
  assert.equal(del.text, "A\n\nC\n");
  const delLast = BlockSplice.patch(src, spans, [{ k: 0, same: true }, { k: 1, same: true }], "\n\n");
  assert.equal(delLast.text, "A\n\nB\n");
  assert.equal(BlockSplice.patch("", [], [{ k: -1, get: () => "Hi" }], "\n\n").text, "Hi\n");
});

test("BlockSplice.htmlSpans: top-level elements incl. void, raw text and comments; top-level text runs are items; loose on unclosed tags", () => {
  const body = '\n<p>a <b>b</b></p>\n<!-- c -->\n<img src="x">\n<script>if (a < b) {}</' + 'script>\n<div><p>x</p></div>\n';
  const r = BlockSplice.htmlSpans(body);
  assert.equal(r.loose, false);
  assert.deepEqual([...r.items].map(x => body.slice(x.from, x.to)).join("|"), ['<p>a <b>b</b></p>', '<img src="x">', '<script>if (a < b) {}</' + 'script>', '<div><p>x</p></div>'].join("|"));
  const tb = ["", "Hello <b>w</b> &copy; x", "<p>a</p> tail "].join(String.fromCharCode(10)), t = BlockSplice.htmlSpans(tb);
  assert.equal(t.loose, false);
  assert.equal(JSON.stringify([...t.items].map(x => [x.text || false, tb.slice(x.from, x.to)])), JSON.stringify([[true, "Hello"], [false, "<b>w</b>"], [true, "&copy; x"], [false, "<p>a</p>"], [true, "tail"]]));
  assert.equal(BlockSplice.htmlSpans("<p>a<p>b").loose, true);
});

test("JsonSpan: setValue keeps big ints, 1.10 and minified layout untouched", () => {
  const src = '{"order":{"id":90071992547409931,"qty":100,"px":1.10,"side":"B"}}';
  assert.equal(JsonSpan.setValue(src, ["order", "qty"], "200"), src.replace('"qty":100', '"qty":200'));
  assert.equal(JsonSpan.setValue(src, ["order", "side"], "S", "str"), src.replace('"B"', '"S"'));
  assert.equal(TwoWayEdit.editTreeSource(src, "json", { path: ["order", "px"], type: "num" }, "1.20"), src.replace("1.10", "1.20"));
  assert.throws(() => JsonSpan.parse('{"a":}'), /JSON/);
});

test("JsonSpan.reindent: token-preserving pretty / compact", () => {
  const min = '{"id":12345678901234567890,"a":[1,{}],"s":"x, y: z","e":[]}';
  assert.equal(JsonSpan.reindent(min, "  "), '{\n  "id": 12345678901234567890,\n  "a": [\n    1,\n    {}\n  ],\n  "s": "x, y: z",\n  "e": []\n}\n');
  assert.equal(JsonSpan.reindent(JsonSpan.reindent(min, "\t"), null), min + "\n");
  assert.equal(JsonSpan.indentUnit('{\n    "a": 1\n}'), "    ");
});

test("TableEditPure JSON: cell / header / rows / cols splice in place", () => {
  const J = '[\n  {"id": 12345678901234567890, "px": 1.10, "n": "a"},\n  {"id": 2, "px": 2.5, "n": "b"}\n]\n';
  const c = TableEditPure.apply(J, "JSON", "objects", { type: "cell", row: 1, col: 2, value: "bb" });
  assert.equal(c, J.replace('"n": "b"', '"n": "bb"'));
  assert.equal(TableEditPure.readCell(J, "JSON", "objects", 0, 0), "12345678901234567890");
  const h = TableEditPure.apply(J, "JSON", "objects", { type: "header", col: 2, value: "name" });
  assert.equal(h, J.replace(/"n":/g, '"name":'));
  const add = TableEditPure.apply(J, "JSON", "objects", { type: "addRow", row: 0 });
  assert.equal(add, '[\n  {"id": 12345678901234567890, "px": 1.10, "n": "a"},\n  {"id": "", "px": "", "n": ""},\n  {"id": 2, "px": 2.5, "n": "b"}\n]\n');
  const del = TableEditPure.apply(J, "JSON", "objects", { type: "delRow", row: 1 });
  assert.equal(del, '[\n  {"id": 12345678901234567890, "px": 1.10, "n": "a"}\n]\n');
  const col = TableEditPure.apply(J, "JSON", "objects", { type: "addCol", name: "tag" });
  assert.equal(col, J.replace('"n": "a"', '"n": "a", "tag": ""').replace('"n": "b"', '"n": "b", "tag": ""'));
  const dc = TableEditPure.apply(J, "JSON", "objects", { type: "delCol", col: 1 });
  assert.equal(dc, J.replace(', "px": 1.10', "").replace(', "px": 2.5', ""));
  const obj = '{\n  "host": "localhost",\n  "port": 8080\n}\n';
  assert.equal(TableEditPure.apply(obj, "JSON", "object", { type: "cell", row: 1, col: 1, value: "9090" }), obj.replace("8080", "9090"));
  assert.equal(TableEditPure.apply(obj, "JSON", "object", { type: "addRow" }), obj.replace("8080", '8080,\n  "key": ""'));
});

test("CsvSpan: one cell changes, quoting / CRLF / short rows kept; add & delete rows / cols", () => {
  const csv = 'id,name,note\r\n1,"Alice","x"\r\n2,Bob\r\n3,"Carl, Jr",y\r\n';
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "cell", row: 1, col: 1, value: "Bobby" }), csv.replace("2,Bob", "2,Bobby"));
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "cell", row: 0, col: 1, value: "Al" }), csv.replace('"Alice"', '"Al"'));
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "cell", row: 1, col: 2, value: "z" }), csv.replace("2,Bob", "2,Bob,z"));
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "addRow", row: 0 }), csv.replace('"x"\r\n', '"x"\r\n,,\r\n'));
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "delRow", row: 1 }), csv.replace("2,Bob\r\n", ""));
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "addCol", name: "tag" }), 'id,name,note,tag\r\n1,"Alice","x",\r\n2,Bob,,\r\n3,"Carl, Jr",y,\r\n');
  assert.equal(TableEditPure.apply(csv, "CSV", "rows", { type: "delCol", col: 0 }), 'name,note\r\n"Alice","x"\r\nBob\r\n"Carl, Jr",y\r\n');
  assert.equal(CsvSpan.scan("a,b\n\n1,2", ",").length, 2);
});

test("Markmap: sibling of a heading goes after its whole section; delete removes the branch", () => {
  const M = "# Root\n\n## Alpha\n\n- a1\n  - a1x\n- a2\n\n## Beta\n";
  assert.equal(TwoWayEdit.editMarkmapLine(M, 3, "addSibling", "Delta"), "# Root\n\n## Alpha\n\n- a1\n  - a1x\n- a2\n\n## Delta\n\n## Beta\n");
  assert.equal(TwoWayEdit.editMarkmapLine(M, 5, "addSibling", "a1b"), "# Root\n\n## Alpha\n\n- a1\n  - a1x\n- a1b\n- a2\n\n## Beta\n");
  assert.equal(TwoWayEdit.editMarkmapLine(M, 5, "delete"), "# Root\n\n## Alpha\n\n- a2\n\n## Beta\n");
  assert.equal(TwoWayEdit.editMarkmapLine(M, 3, "delete"), "# Root\n\n## Beta\n");
  assert.equal(TwoWayEdit.editMarkmapLine("## A\nText para\n", 1, "addChild", "c"), "## A\n- c\n\nText para\n");
  assert.equal(TwoWayEdit.editMarkmapLine("## A\n```\n# not a heading\n```\n## B\n", 1, "addSibling", "X"), "## A\n```\n# not a heading\n```\n\n## X\n\n## B\n");
});

test("Diagram labels: labels beat node ids, bare-id nodes get a label, SVG attributes never match", () => {
  assert.equal(TwoWayEdit.replaceDiagramLabel("flowchart LR\n  End --> X[End]\n", "Mermaid", "End", "Fin", 0).text, "flowchart LR\n  End --> X[Fin]\n");
  assert.equal(TwoWayEdit.replaceDiagramLabel("flowchart LR\n  A --> B\n  B --> C\n", "Mermaid", "B", "Go", 0).text, "flowchart LR\n  A --> B[Go]\n  B --> C\n");
  assert.equal(TwoWayEdit.replaceDiagramLabel("sequenceDiagram\n  A->>B: Hello\n", "Mermaid", "Hello", "Hi", 0).text, "sequenceDiagram\n  A->>B: Hi\n");
  assert.equal(TwoWayEdit.replaceDiagramLabel("graph TD\n  Endpoint --> E[End]\n", "Mermaid", "End", "Z", 0).text, "graph TD\n  Endpoint --> E[Z]\n");
  const svg = '<svg><rect id="Hello"/><foreignObject><div>Hello</div></foreignObject></svg>';
  assert.equal(TwoWayEdit.replaceDiagramLabel(svg, "SVG", "Hello", "World", 0).text, svg.replace("<div>Hello", "<div>World"));
});

test("Diagram labels: sequence participants get an alias, bare ids elsewhere and an unknown nth are refused", () => {
  const seq = "sequenceDiagram\r\n  participant Alice\r\n  Alice->>Bob: Hi\r\n";
  assert.equal(TwoWayEdit.replaceDiagramLabel(seq, "Mermaid", "Alice", "Ann", 0).text, seq.replace("participant Alice", "participant Alice as Ann"));
  assert.equal(TwoWayEdit.replaceDiagramLabel("sequenceDiagram\n  actor A as Alice\n", "Mermaid", "Alice", "Ann", 0).text, "sequenceDiagram\n  actor A as Ann\n");
  assert.equal(TwoWayEdit.replaceDiagramLabel("@startuml\nclass Foo\nFoo --> Bar\n@enduml\n", "PlantUML", "Foo", "Baz", 0).matched, false);
  assert.equal(TwoWayEdit.replaceDiagramLabel("flowchart LR\n  A[Go] --> B[Go]\n", "Mermaid", "Go", "X", 2).matched, false);
});

test("Small round-trip guards: closing # kept, raw <style> text not escaped, surrogate pairs never split", () => {
  assert.equal(TwoWayEdit.editMarkmapLine("## Old ##\n", 1, "rename", "New"), "## New ##\n");
  const css = "<style>a>b{color:red}</style>";
  assert.equal(TwoWayEdit.editTreeSource(css, "html", { at: 0, oldText: "a>b{color:red}", inTag: true, raw: true }, "a>b{color:blue}"), "<style>a>b{color:blue}</style>");
  assert.equal(TwoWayEdit.editTreeSource(css, "html", { at: 0, oldText: "a>b{color:red}", inTag: true, raw: true }, "x</style><b>"), null);
  assert.equal(TwoWayEdit.editTreeSource("<p>Tom &amp; Jerry</p>", "xml", { at: 3, oldText: "Tom &amp; Jerry" }, "Tom & Jerry 2"), "<p>Tom &amp; Jerry 2</p>");
  const ch = TwoWayEdit.minimalChange("a😀b", "a😃b");
  assert.deepEqual([ch.from, ch.to, ch.insert], [1, 3, "😃"]);
});

test("Table edits refused instead of corrupting: rename onto an existing column; blank row in a one-column CSV", () => {
  assert.equal(TableEditPure.apply('[{"a":1,"b":2}]', "JSON", "objects", { type: "header", col: 0, value: "b" }), null);
  assert.equal(TableEditPure.apply("name\nA\n", "CSV", "rows", { type: "addRow", row: 0 }), null);
});

test("Tree XML: a text node edit lands at its own offset, not the first equal text", () => {
  const X = "<root>\n  <a>same</a>\n  <b>same</b>\n</root>\n", at = X.indexOf("<b>") + 3;
  assert.equal(TwoWayEdit.editTreeSource(X, "xml", { at, oldText: "same" }, "BBB"), X.replace("<b>same", "<b>BBB"));
  assert.equal(TwoWayEdit.editTreeSource(X, "xml", { at: X.indexOf("<b>"), oldText: "same", inTag: true }, "C"), X.replace("<b>same", "<b>C"));
  assert.equal(TwoWayEdit.editTreeSource(X, "xml", { at: 0, oldText: "same" }, "Q"), null);
});

test("JsonSpan.valueText: a string cell keeps typed quotes; number / object cells refuse a typo; \"…\" forces a string", () => {
  assert.equal(JsonSpan.valueText('"r"', "str"), JSON.stringify('"r"'));
  assert.equal(JsonSpan.valueText("12345678901234567890", "num"), "12345678901234567890");
  assert.equal(JsonSpan.valueText('"1,5"', "num"), '"1,5"');
  assert.throws(() => JsonSpan.valueText("1,5", "num"), /không phải số/);
  assert.throws(() => JsonSpan.valueText('{"a":1,}', "json"));
  assert.throws(() => JsonSpan.valueText("abc", "json"), /object \/ mảng/);
  assert.equal(JsonSpan.valueText("abc", "lit"), '"abc"');
  const src = '{"n": 1, "o": {"a": 1}}';
  assert.throws(() => TwoWayEdit.editTreeSource(src, "json", { path: ["n"], type: "num" }, "x1"));
  assert.equal(TwoWayEdit.editTreeSource(src, "json", { path: ["n"], type: "num" }, "2"), '{"n": 2, "o": {"a": 1}}');
});

test("BlockSplice.patch with text runs: editing one top-level element keeps the text around it byte-for-byte", () => {
  const body = "\nHello &copy; <b>w</b>\n<p>a</p>\n";
  const { items } = BlockSplice.htmlSpans(body), spans = items.map(x => [x.from, x.to]);
  const entries = items.map((x, k) => ({ k, same: k !== 2, get: () => (k === 2 ? "<p>a2</p>" : body.slice(x.from, x.to)) }));
  assert.equal(BlockSplice.patch(body, spans, entries, "\n").text, body.replace("<p>a</p>", "<p>a2</p>"));
});
