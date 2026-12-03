// Run: node --test src/one-editor/tests/text-format-and-markmap.test.js — TextFmt, safe Markdown color/mark/underline, MarkmapTree, TextExport, i18n coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s,
  OutputOps: { baseName: n => (n || "").replace(/\.[^.]*$/, "") || "doc" },
});
vm.runInContext([
  "js/editor/text-format-pure.js",
  "js/editor/markdown-table-ops-pure.js",
  "js/editor/text-advanced-ops-pure.js",
  "js/preview/markdown-inline-parser.js",
  "js/preview/markdown-safe-renderer.js",
  "js/preview/markmap-tree-pure.js",
  "js/workbench/text-export-actions.js",
].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { TextFmt, MdTableOps, TextAdv, MdInline, MdRender, MarkmapTree, TextExport });", ctx);

const { TextFmt, MdTableOps, TextAdv, MdInline, MdRender, MarkmapTree, TextExport } = ctx;
const apply = (doc, edit) => doc.slice(0, edit.from) + edit.insert + doc.slice(edit.to);
const md = t => MdRender.toHtml(MdRender.parse(t));

test("TextFmt.wrap: wrap, unwrap inside, unwrap around, placeholder on empty selection", () => {
  const e1 = TextFmt.wrap("hello world", 6, 11, "**");
  assert.equal(apply("hello world", e1), "hello **world**");
  assert.equal(apply("hello **world**", TextFmt.wrap("hello **world**", 6, 15, "**")), "hello world");
  assert.equal(apply("hello **world**", TextFmt.wrap("hello **world**", 8, 13, "**")), "hello world");
  const eEmpty = TextFmt.wrap("a ", 2, 2, "*", "*", "italic");
  assert.equal(apply("a ", eEmpty), "a *italic*");
  assert.equal(eEmpty.selFrom, 3);
  assert.equal(eEmpty.selTo, 9);
});

test("TextFmt.applyColor: font color, background highlight, update, clear, reject unsafe CSS", () => {
  const c1 = TextFmt.applyColor("hi there", 3, 8, "color", "#dc2626");
  assert.equal(apply("hi there", c1), 'hi <span style="color:#dc2626">there</span>');
  const doc1 = apply("hi there", c1);
  assert.equal(apply(doc1, TextFmt.applyColor(doc1, 3, doc1.length, "color", "#2563eb")), 'hi <span style="color:#2563eb">there</span>');
  assert.equal(apply(doc1, TextFmt.applyColor(doc1, c1.selFrom, c1.selTo, "color", "#16a34a")), 'hi <span style="color:#16a34a">there</span>');
  assert.equal(apply(doc1, TextFmt.applyColor(doc1, c1.selFrom, c1.selTo, "color", "")), "hi there");
  assert.equal(apply(doc1, TextFmt.applyColor(doc1, 3, doc1.length, "color", "")), "hi there");
  const bg = TextFmt.applyColor("mark me", 0, 7, "bg", "#fef08a");
  assert.equal(apply("mark me", bg), '<mark style="background-color:#fef08a">mark me</mark>');
  assert.equal(TextFmt.safeColor("url(javascript:alert(1))"), "");
  assert.equal(TextFmt.safeColor("red;position:fixed"), "");
  assert.equal(TextFmt.safeColor("#0e7490"), "#0e7490");
});

test("TextFmt: headings, lists, task toggle, quote, indent", () => {
  assert.equal(apply("Title", TextFmt.setHeading("Title", 0, 5, 2)), "## Title");
  assert.equal(apply("## Title", TextFmt.setHeading("## Title", 0, 8, 2)), "Title");
  assert.equal(apply("## Title", TextFmt.setHeading("## Title", 0, 8, 3)), "### Title");
  assert.equal(apply("a\nb", TextFmt.toggleLinePrefix("a\nb", 0, 3, "ul")), "- a\n- b");
  assert.equal(apply("- a\n- b", TextFmt.toggleLinePrefix("- a\n- b", 0, 7, "ul")), "a\nb");
  assert.equal(apply("- a\n- b", TextFmt.toggleLinePrefix("- a\n- b", 0, 7, "ol")), "1. a\n2. b");
  assert.equal(apply("a\nb", TextFmt.toggleLinePrefix("a\nb", 0, 3, "task")), "- [ ] a\n- [ ] b");
  assert.equal(apply("- [ ] a\n- [x] b", TextFmt.toggleLinePrefix("- [ ] a\n- [x] b", 0, 15, "taskToggle")), "- [x] a\n- [ ] b");
  assert.equal(apply("note", TextFmt.toggleLinePrefix("note", 0, 4, "quote")), "> note");
  assert.equal(apply("a\nb", TextFmt.indentLines("a\nb", 0, 3, false)), "  a\n  b");
  assert.equal(apply("  a\n  b", TextFmt.indentLines("  a\n  b", 0, 7, true)), "a\nb");
});

test("TextFmt: links, tables, code blocks, callouts, clearFormat, plainForSpeech", () => {
  const l1 = TextFmt.insertLink("visit docs", 6, 10);
  assert.equal(apply("visit docs", l1), "visit [docs](https://)");
  const l2 = TextFmt.insertLink("https://example.com", 0, 19, "site");
  assert.equal(apply("https://example.com", l2), "[site](https://example.com)");
  assert.match(TextFmt.insertTable(2, 2), /^\| Column 1 \| Column 2 \|\n\| --- \| --- \|\n\| Cell 1\.1 \| Cell 1\.2 \|\n\| Cell 2\.1 \| Cell 2\.2 \|$/);
  assert.equal(apply("x = 1", TextFmt.insertCodeBlock("x = 1", 0, 5, "python")), "```python\nx = 1\n```");
  assert.equal(apply("watch out", TextFmt.insertCallout("watch out", 0, 9, "WARNING")), "> [!WARNING]\n> watch out");
  assert.equal(TextFmt.clearFormat("# **Bold** <span style=\"color:#dc2626\">red</span> [link](https://x)"), "Bold red link");
  const speech = TextFmt.plainForSpeech("# Title\n\n![pic](data:image/png;base64,AAAAABBBBB)\n\n**Hello** `code`.\n```js\nconst a = 1;\n```\n");
  assert.ok(!speech.includes("base64") && !speech.includes("const a") && speech.includes("Title") && speech.includes("Hello"));
});

test("MdInline / MdRender: safe span color, mark, underline, XSS blocked, linear time", () => {
  assert.equal(md('<span style="color:#dc2626">**red bold**</span>'), '<p><span style="color:#dc2626"><strong>red bold</strong></span></p>');
  assert.equal(md('<mark style="background-color:#fef08a">hi</mark> <u>under</u>'), '<p><mark style="background-color:#fef08a">hi</mark> <u>under</u></p>');
  assert.equal(md('<span style="color:red;background:url(javascript:alert(1))">x</span>'), '<p><span style="color:red">x</span></p>');
  assert.equal(md('<span onclick="alert(1)">x</span>'), '<p>&lt;span onclick=&quot;alert(1)&quot;&gt;x&lt;/span&gt;</p>');
  assert.equal(md('<span>plain</span>'), '<p>&lt;span&gt;plain&lt;/span&gt;</p>');
  assert.equal(md('[a <mark>b](https://ok.example)</mark>'), '<p><a href="https://ok.example">a &lt;mark&gt;b</a>&lt;/mark&gt;</p>');
  const t0 = Date.now();
  md("<mark>".repeat(20000));
  assert.ok(Date.now() - t0 < 400, "pathological unclosed <mark> stays linear");
});

test("MarkmapTree: parses headings, lists, skips fenced code, folds branches, renders SVG", () => {
  const sample = "# Project\n\n## Alpha\n- [x] Done\n- [ ] Next\n  - Detail\n\n```sh\n# not a heading\n```\n\n## Beta\n1. First\n";
  const tree = MarkmapTree.parse(sample, "fallback");
  assert.equal(tree.label, "Project");
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children[0].children[0].task, "done");
  assert.equal(tree.children[0].children[1].children[0].label, "Detail");

  const full = MarkmapTree.toSvg(tree);
  assert.match(full.svg, /^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(full.svg, /data-mm-toggle="/);
  assert.match(full.svg, /data-mm-line="3"/);

  const folded = MarkmapTree.foldIds(tree, 1);
  assert.ok(folded.size >= 2);
  const collapsed = MarkmapTree.toSvg(tree, { folded });
  assert.ok(collapsed.nodeCount < full.nodeCount);

  const plainTree = MarkmapTree.parse("Topic A\n  Sub A1\n  Sub A2\nTopic B\n", "notes");
  assert.equal(plainTree.children.length, 2);
  assert.equal(plainTree.children[0].children.length, 2);

  const huge = MarkmapTree.parse(Array.from({ length: 1200 }, (_, i) => `- item ${i}`).join("\n"), "huge");
  assert.ok(MarkmapTree.layout(huge).nodes.length <= 500, "huge file capped cleanly");
});

test("TextExport: standaloneHtml & wordDocHtml render safe HTML with title", () => {
  const html = TextExport.standaloneHtml("Plan <1>", "# Hi\n\n<span style=\"color:#dc2626\">Alert</span>");
  assert.match(html, /<title>Plan &lt;1&gt;<\/title>/);
  assert.match(html, /<h1>Hi<\/h1>/);
  assert.match(html, /<span style="color:#dc2626">Alert<\/span>/);
  const doc = TextExport.wordDocHtml("Plan", "**Bold**");
  assert.ok(doc.startsWith("\ufeff<html xmlns:o="));
  assert.match(doc, /<strong>Bold<\/strong>/);
});

test("i18n coverage: all T() keys in new modules exist in English dictionaries", () => {
  const dict = {};
  const i18nCtx = vm.createContext({ I18n: { add: o => Object.assign(dict, o) } });
  const i18nDir = path.join(root, "js", "i18n");
  for (const f of fs.readdirSync(i18nDir).filter(x => x.startsWith("en-"))) {
    vm.runInContext(fs.readFileSync(path.join(i18nDir, f), "utf8"), i18nCtx);
  }
  const files = [
    "js/preview/preview-view-markmap.js",
    "js/workbench/text-export-actions.js",
    "js/workbench/text-format-upload.js",
    "js/workbench/text-format-extra-menus.js",
    "js/workbench/text-format-menus.js",
    "js/workbench/text-format-bar.js",
    "js/core/demo-samples-text-format.js",
  ];
  const missing = [];
  for (const f of files) {
    const code = read(f);
    for (const m of code.matchAll(/\bT\(\s*"((?:[^"\\]|\\.)+)"/g)) {
      const key = JSON.parse('"' + m[1] + '"');
      if (!Object.hasOwn(dict, key)) missing.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("MdTableOps: add/move/duplicate/delete rows & cols, align, sort, transpose, CSV/TSV, Tab nav", () => {
  const tbl = "| Name | Score |\n| --- | --- |\n| Bob | 10 |\n| Alice | 2 |";
  const posBob = tbl.indexOf("Bob"), pos10 = tbl.indexOf("10");
  assert.equal(MdTableOps.locate("not a table", 0), null);
  const loc = MdTableOps.locate(tbl, pos10);
  assert.equal(loc.rowIdx, 1);
  assert.equal(loc.colIdx, 1);

  // Numeric sort ascending on Score column: 2 < 10
  const sorted = apply(tbl, MdTableOps.edit(tbl, pos10, "sortCol", "asc"));
  assert.ok(sorted.indexOf("Alice") < sorted.indexOf("Bob"));

  // Align column right
  const aligned = apply(tbl, MdTableOps.edit(tbl, pos10, "alignCol", "right"));
  assert.match(aligned, /----:\s*\|/);

  // Add row below & duplicate & move & delete
  const added = apply(tbl, MdTableOps.edit(tbl, posBob, "addRowBelow"));
  assert.equal(added.split("\n").length, 5);
  const movedDown = apply(tbl, MdTableOps.edit(tbl, posBob, "moveRowDown"));
  assert.ok(movedDown.indexOf("Alice") < movedDown.indexOf("Bob"));
  const deleted = apply(tbl, MdTableOps.edit(tbl, posBob, "delRow"));
  assert.ok(!deleted.includes("Bob") && deleted.includes("Alice"));

  // Add / move / delete column
  const colAdded = apply(tbl, MdTableOps.edit(tbl, posBob, "addColRight"));
  assert.match(colAdded, /\| Name\s+\| Column 2 \| Score \|/);
  const colMoved = apply(tbl, MdTableOps.edit(tbl, pos10, "moveColLeft"));
  assert.match(colMoved, /\| Score \| Name/);
  const colDel = apply(tbl, MdTableOps.edit(tbl, pos10, "delCol"));
  assert.ok(!colDel.includes("Score"));

  // Transpose & CSV/TSV
  const tr = apply(tbl, MdTableOps.edit(tbl, posBob, "transpose"));
  assert.match(tr, /\| Name\s+\| Bob \| Alice \|/);
  assert.equal(MdTableOps.toDelimited(tbl, posBob, ","), "Name,Score\nBob,10\nAlice,2");
  assert.equal(MdTableOps.toDelimited(tbl, posBob, "\t"), "Name\tScore\nBob\t10\nAlice\t2");

  // Tab navigation: jumps next cell, appends new row on last cell, Shift+Tab goes back
  const tab1 = MdTableOps.tabNav(tbl, posBob, false);
  const doc1 = apply(tbl, tab1);
  assert.equal(doc1.slice(tab1.selFrom, tab1.selTo), "10");
  const lastPos = tbl.indexOf("2");
  const tabEnd = MdTableOps.tabNav(tbl, lastPos, false);
  const docEnd = apply(tbl, tabEnd);
  assert.equal(docEnd.split("\n").length, 5, "Tab at last cell appends a new row");
  const shiftTab = MdTableOps.tabNav(tbl, pos10, true);
  assert.equal(apply(tbl, shiftTab).slice(shiftTab.selFrom, shiftTab.selTo), "Bob");
});

test("TextAdv: changeCase, footnote, toggle, align, cleanup, renumber, smartPunctuation, stats", () => {
  assert.equal(TextAdv.changeCase("hello WORLD. second SENTENCE!", "sentence"), "Hello world. Second sentence!");
  assert.equal(TextAdv.changeCase("xin chào thế giới", "title"), "Xin Chào Thế Giới");
  assert.equal(TextAdv.changeCase("AbC", "toggle"), "aBc");
  assert.equal(TextAdv.changeCase("Đánh giá thị trường 2026!", "slug"), "danh-gia-thi-truong-2026");
  assert.equal(TextAdv.changeCase("hello world test", "camel"), "helloWorldTest");

  const fn1 = TextAdv.insertFootnote("Hello world", 0, 11, "Source");
  assert.equal(apply("Hello world", fn1), "Hello world[^1]\n\n[^1]: Source\n");
  const fn2 = TextAdv.insertFootnote("A[^1]\n\n[^1]: One\n", 1, 1, "Two");
  assert.match(apply("A[^1]\n\n[^1]: One\n", fn2), /\[\^2\][\s\S]+\[\^2\]: Two/);

  assert.match(apply("body", TextAdv.insertToggle("body", 0, 4, "More")), /^<details>\n<summary>More<\/summary>\n\nbody\n<\/details>$/);
  const centered = apply("hello", TextAdv.alignBlock("hello", 0, 5, "center"));
  assert.equal(centered, '<div align="center">\nhello\n</div>');
  assert.equal(apply(centered, TextAdv.alignBlock(centered, 0, centered.length, "left")), "hello");

  assert.equal(TextAdv.unwrapLines("Line one\nline two\n\n# Heading\n- item"), "Line one line two\n\n# Heading\n- item");
  assert.equal(TextAdv.cleanSpaces("a   b  \n\n\n\nc"), "a b\n\nc");
  assert.equal(TextAdv.renumberList("5. first\n9. second\n  4. nested\n  8. nested2\n\n3. new"), "1. first\n2. second\n  1. nested\n  2. nested2\n\n1. new");
  assert.equal(TextAdv.sortLines("b\na\nc", "asc"), "a\nb\nc");
  assert.equal(TextAdv.dedupeLines("a\nb\na\nc"), "a\nb\nc");
  assert.equal(TextAdv.smartPunctuation('Say "hi" -- `keep "raw"` ...'), 'Say “hi” — `keep "raw"` …');

  const st = TextAdv.stats("# Title\n\nHello world. Second sentence!\n\n| A |\n| --- |\n| 1 |", "Hello world");
  assert.equal(st.headings, 1);
  assert.equal(st.tables, 1);
  assert.equal(st.sentences >= 2, true);
  assert.equal(st.selWords, 2);
});

test("MdRender: details, aligned div, footnotes, and linear time on unclosed details/div", () => {
  assert.equal(md("<details>\n<summary>Show</summary>\n\n**Hi**\n</details>"), "<details><summary>Show</summary><p><strong>Hi</strong></p></details>");
  assert.equal(md('<div align="center">\nCentered\n</div>'), '<div align="center"><p>Centered</p></div>');
  const fnHtml = md("Text[^1].\n\n[^1]: Note *here*");
  assert.match(fnHtml, /<sup class="fn-ref"><a href="#fn-1">\[1\]<\/a><\/sup>/);
  assert.match(fnHtml, /<section class="footnotes"><hr><ol><li id="fn-1">Note <em>here<\/em><\/li><\/ol><\/section>/);
  const t0 = Date.now();
  md("<details>\n".repeat(15000) + '<div align="center">\n'.repeat(15000));
  assert.ok(Date.now() - t0 < 500, "unclosed details/div stay linear");
});
