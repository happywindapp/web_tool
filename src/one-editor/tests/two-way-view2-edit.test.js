// Run: node --test src/one-editor/tests/two-way-view2-edit.test.js — TwoWayEdit, TableEditPure, and i18n coverage for View 2 editing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s,
  TextUtil: { stripBom: s => String(s || "").replace(/^\uFEFF/, "") },
});
vm.runInContext([
  "../data-workbench/js/parsers/csv-parser.js",
  "js/preview/markdown-inline-parser.js",
  "js/preview/markdown-safe-renderer.js",
  "js/core/block-splice-pure.js",
  "js/core/json-span-edit-pure.js",
  "js/core/csv-span-edit-pure.js",
  "js/core/two-way-edit-pure.js",
  "js/core/selection-sync-pure.js",
  "js/preview/table-edit-pure.js",
].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { CsvTool, MdRender, BlockSplice, JsonSpan, CsvSpan, TwoWayEdit, SelectionSyncPure, TableEditPure });", ctx);

const { MdRender, BlockSplice, JsonSpan, CsvSpan, TwoWayEdit, SelectionSyncPure, TableEditPure } = ctx;
const plain = v => v == null ? v : JSON.parse(JSON.stringify(v));

test("TwoWayEdit.minimalChange computes exact minimal splice", () => {
  assert.equal(TwoWayEdit.minimalChange("abc", "abc"), null);
  const c1 = plain(TwoWayEdit.minimalChange("hello world!", "hello One Editor!"));
  assert.deepEqual(c1, { from: 6, to: 11, insert: "One Editor" });
  assert.equal("hello world!".slice(0, c1.from) + c1.insert + "hello world!".slice(c1.to), "hello One Editor!");
  const c2 = plain(TwoWayEdit.minimalChange("a\nb\nc", "a\nX\nc"));
  assert.deepEqual(c2, { from: 2, to: 3, insert: "X" });
});

test("TwoWayEdit.reverseSpec maps reversible text ops and rejects one-way ops", () => {
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("format", "JavaScript", "JavaScript")), { mode: "direct" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("json-pretty", "JSON", "JSON")), { mode: "json-direct" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("json-minify", "JSON", "JSON")), { mode: "json-pretty" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("to-yaml", "JSON", "YAML")), { mode: "convert", from: "yaml", to: "json" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("to-json", "CSV", "JSON")), { mode: "convert", from: "json", to: "csv" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("toml-json", "JSON", "TOML")), { mode: "toml-to-json" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("toml-json", "TOML", "JSON")), { mode: "json-to-toml" });
  assert.deepEqual(plain(TwoWayEdit.reverseSpec("html-to-md", "HTML", "Markdown")), { mode: "md-to-html" });
  assert.equal(TwoWayEdit.reverseSpec("to-go", "JSON", "Go"), null);
  assert.deepEqual(["format", "json-pretty", "json-minify", "minify", "to-yaml", "html-to-md"].map(TwoWayEdit.lossyReverse), [false, false, false, true, true, true]);
  assert.equal(TwoWayEdit.reverseSpec("cron", "Plain Text", "Markdown"), null);
});

test("TwoWayEdit.editMarkmapLine renames, adds child/sibling and deletes preserving syntax", () => {
  const md = "# Root\n## Section\n- [ ] Task A\n  - Sub 1\n1. Step one";
  assert.equal(TwoWayEdit.editMarkmapLine(md, 2, "rename", "Renamed"), "# Root\n## Renamed\n- [ ] Task A\n  - Sub 1\n1. Step one");
  assert.equal(TwoWayEdit.editMarkmapLine(md, 3, "rename", "Task B"), "# Root\n## Section\n- [ ] Task B\n  - Sub 1\n1. Step one");
  assert.equal(TwoWayEdit.editMarkmapLine(md, 2, "addChild", "Item"), "# Root\n## Section\n- Item\n- [ ] Task A\n  - Sub 1\n1. Step one");
  assert.equal(TwoWayEdit.editMarkmapLine(md, 3, "addChild", "Nested"), "# Root\n## Section\n- [ ] Task A\n  - Nested\n  - Sub 1\n1. Step one");
  assert.equal(TwoWayEdit.editMarkmapLine(md, 5, "addSibling", "Step two"), "# Root\n## Section\n- [ ] Task A\n  - Sub 1\n1. Step one\n2. Step two");
  assert.equal(TwoWayEdit.editMarkmapLine(md, 4, "delete"), "# Root\n## Section\n- [ ] Task A\n1. Step one");
});

test("TwoWayEdit.replaceDiagramLabel edits SVG text with XML escaping and nth DSL labels", () => {
  const svg = '<svg><text x="10">Alpha</text><text x="20">Alpha</text></svg>';
  const r1 = TwoWayEdit.replaceDiagramLabel(svg, "XML", "Alpha", "A & B <1>", 1);
  assert.equal(r1.matched, true);
  assert.equal(r1.text, '<svg><text x="10">Alpha</text><text x="20">A &amp; B &lt;1&gt;</text></svg>');

  const mmd = "flowchart TD\n  A[Start] --> B[Start]\n  B --> C[Done]";
  const r2 = TwoWayEdit.replaceDiagramLabel(mmd, "Mermaid", "Start", "Begin", 1);
  assert.equal(r2.matched, true);
  assert.equal(r2.text, "flowchart TD\n  A[Start] --> B[Begin]\n  B --> C[Done]");

  assert.equal(TwoWayEdit.replaceDiagramLabel(mmd, "Mermaid", "Missing", "X", 0).matched, false);
});

test("TwoWayEdit.editTreeSource updates JSON by path preserving types & indent, and XML text safely", () => {
  const json = '{\n    "user": {\n        "name": "An",\n        "age": 25,\n        "active": true\n    }\n}\n';
  const j1 = TwoWayEdit.editTreeSource(json, "json", { path: ["user", "age"], type: "num" }, "30");
  assert.equal(JSON.parse(j1).user.age, 30);
  assert.ok(j1.includes('    "user":'));
  const j2 = TwoWayEdit.editTreeSource(json, "json", { path: ["user", "active"], type: "bool" }, "false");
  assert.equal(JSON.parse(j2).user.active, false);
  const j3 = TwoWayEdit.editTreeSource(json, "json", { path: ["user", "name"], type: "str" }, "Binh");
  assert.equal(JSON.parse(j3).user.name, "Binh");

  const xml = "<root><title>Hello</title></root>";
  const x1 = TwoWayEdit.editTreeSource(xml, "xml", { at: xml.indexOf("Hello"), oldText: "Hello" }, "Hi & <All>");
  assert.equal(x1, "<root><title>Hi &amp; &lt;All&gt;</title></root>");
});

test("TableEditPure edits CSV/TSV cells, headers, rows, cols without losing delimiter or long values", () => {
  const csv = "name;score\nAlice;10\nBob;20\n";
  assert.equal(TableEditPure.readCell(csv, "CSV", "rows", 0, 1), "10");
  assert.equal(TableEditPure.readCell(csv, "CSV", "rows", -1, 0), "name");
  const c1 = TableEditPure.apply(csv, "CSV", "rows", { type: "cell", row: 1, col: 1, value: "99" });
  assert.equal(c1, "name;score\nAlice;10\nBob;99\n");
  const c2 = TableEditPure.apply(c1, "CSV", "rows", { type: "header", col: 0, value: "student" });
  assert.equal(c2, "student;score\nAlice;10\nBob;99\n");
  const c3 = TableEditPure.apply(c2, "CSV", "rows", { type: "addCol", name: "note" });
  assert.equal(c3, "student;score;note\nAlice;10;\nBob;99;\n");
  const c4 = TableEditPure.apply(c3, "CSV", "rows", { type: "addRow", row: 0 });
  assert.equal(c4, "student;score;note\nAlice;10;\n;;\nBob;99;\n");
  const c5 = TableEditPure.apply(c4, "CSV", "rows", { type: "delRow", row: 1 });
  assert.equal(c5, "student;score;note\nAlice;10;\nBob;99;\n");
  const c6 = TableEditPure.apply(c5, "CSV", "rows", { type: "delCol", col: 2 });
  assert.equal(c6, "student;score\nAlice;10\nBob;99\n");
});

test("TableEditPure edits JSON objects/values/object preserving types", () => {
  const jObjs = JSON.stringify([{ name: "A", qty: 5, ok: true }, { name: "B", qty: 8, ok: false }], null, 2);
  const o1 = TableEditPure.apply(jObjs, "JSON", "objects", { type: "cell", row: 0, col: 1, value: "42" });
  assert.equal(JSON.parse(o1)[0].qty, 42);
  const o2 = TableEditPure.apply(o1, "JSON", "objects", { type: "header", col: 0, value: "item" });
  assert.equal(JSON.parse(o2)[0].item, "A");
  const o3 = TableEditPure.apply(o2, "JSON", "objects", { type: "addCol", name: "tag" });
  assert.equal(JSON.parse(o3)[1].tag, "");
  const o4 = TableEditPure.apply(o3, "JSON", "objects", { type: "addRow", row: 1 });
  assert.equal(JSON.parse(o4).length, 3);

  const jObj = JSON.stringify({ host: "localhost", port: 8080 }, null, 2);
  const k1 = TableEditPure.apply(jObj, "JSON", "object", { type: "cell", row: 1, col: 1, value: "9090" });
  assert.equal(JSON.parse(k1).port, 9090);
});

test("SelectionSyncPure strips Markdown syntax and disambiguates repeated matches by line & context", () => {
  assert.equal(SelectionSyncPure.stripMdSyntax("## **Hello** [World](https://x.com) `ok`"), "Hello World ok");
  assert.equal(SelectionSyncPure.stripMdSyntax("- [x] <u>Done</u> <mark>now</mark>"), "Done now");

  const doc = "Alpha beta\nGamma item one\nDelta item two\nEpsilon item three";
  const mLine = plain(SelectionSyncPure.findBestMatch(doc, "item", { preferLine: 3 }));
  assert.equal(doc.slice(mLine.from, mLine.to), "item");
  assert.equal(mLine.from, doc.indexOf("item two"));

  const mCtx = plain(SelectionSyncPure.findBestMatch(doc, "item", { prefix: "Epsilon ", suffix: " three" }));
  assert.equal(mCtx.from, doc.indexOf("item three"));

  // Rendered View 2 text → Markdown source with inline markers around words
  const mdSrc = "# Title\n\nSay **hello** `world` today.\n";
  const mFlex = plain(SelectionSyncPure.findBestMatch(mdSrc, "hello world", { preferLine: 3, flexibleMd: true }));
  assert.equal(mdSrc.slice(mFlex.from, mFlex.to), "hello** `world");

  // Quoted JSON key/value ↔ unquoted YAML/table
  const yaml = "host: localhost\nport: 8080\n";
  const mUnq = plain(SelectionSyncPure.findBestMatch(yaml, '"localhost"'));
  assert.equal(yaml.slice(mUnq.from, mUnq.to), "localhost");
});

test("i18n coverage: all T() strings in View 2 editing modules exist in English dictionaries", () => {
  const dict = {};
  const i18nCtx = vm.createContext({ I18n: { add: m => Object.assign(dict, m) } });
  for (const f of fs.readdirSync(path.join(root, "js/i18n")).filter(n => n.startsWith("en-"))) {
    vm.runInContext(read("js/i18n/" + f), i18nCtx);
  }
  const files = [
    "js/workbench/two-way-sync.js",
    "js/core/json-span-edit-pure.js",
    "js/preview/preview-view-markdown.js",
    "js/preview/preview-view-table.js",
    "js/preview/preview-view-html-sandbox.js",
    "js/preview/preview-view-markmap.js",
    "js/preview/preview-view-diagram-svg.js",
    "js/data/tree-pane-view.js",
    "js/translate/translate-output-view.js",
  ];
  const missing = [];
  for (const f of files) {
    const code = read(f);
    for (const m of code.matchAll(/\bT\(\s*(["'])((?:\\.|(?!\1).)+)\1/g)) {
      const key = m[2].replace(/\\"/g, '"').replace(/\\'/g, "'");
      if (!Object.hasOwn(dict, key)) missing.push(f + ": " + key);
    }
  }
  assert.deepEqual(missing, [], "Missing English translations:\n" + missing.join("\n"));
});
