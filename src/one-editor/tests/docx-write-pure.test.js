// Run: node --test src/one-editor/tests/docx-write-pure.test.js — Word files written by DocxWrite: read back by the vendored mammoth; element order and links between parts checked on the XML.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const T = (s, p) => p ? s.replace(/\{(\w+)\}/g, (m, k) => k in p ? String(p[k]) : m) : s;
const ctx = vm.createContext({ T, Blob, Response, CompressionStream, DecompressionStream, TextEncoder, TextDecoder });
vm.runInContext([...["core/zip-archive-deflate-raw", "preview/markdown-inline-parser", "preview/markdown-safe-renderer", "core/docx-package-parts-pure", "core/docx-write-pure"].map(f => read("js/" + f + ".js")),
  "globalThis.X = { Zip, MdRender, DocxWrite };"].join("\n;\n"), ctx);
const { Zip, MdRender, DocxWrite } = ctx.X;
const lib = vm.createContext({ console, TextEncoder, TextDecoder, setTimeout, clearTimeout, setImmediate, queueMicrotask });
lib.globalThis = lib; lib.self = lib; lib.window = lib;
vm.runInContext(read("../../tools/vendor/mammoth-1.13.0/mammoth-browser.js"), lib);
vm.runInContext("self.mammoth ??= (OEWorkerLibs.mammoth)()", lib);

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const FENCE = f => f === "mermaid" ? "mermaid" : null;
function build(md, o = {}) {
  const tree = MdRender.parse(md, { diagram: FENCE }), pics = new Map(DocxWrite.pictures(tree).map(n => [n, o.pic ? o.pic(n) : { data: PNG, type: "png", w: 100, h: 50 }]));
  const r = DocxWrite.build(tree, { title: "T", date: "2026-12-25T00:00:00Z", font: "Times New Roman", size: 13, paper: "A4", toc: false, pages: true, pics, labels: { toc: "Contents", diagram: (e, w) => `[${e}: ${w}]` }, ...o });
  return { ...r, xml: n => { const p = r.parts.find(x => x.name === n); return p && new TextDecoder().decode(p.data); }, doc: new TextDecoder().decode(r.parts.find(x => x.name === "word/document.xml").data) };
}
async function html(r) {
  lib.raw = Array.from(new Uint8Array(await (await Zip.create(r.parts)).arrayBuffer()));
  const buf = vm.runInContext("Uint8Array.from(raw).buffer", lib);
  const x = await lib.mammoth.convertToHtml({ arrayBuffer: buf });
  return x.value;
}
// Small XML walker: throws on a tag that does not close; → [{ tag, parent, at }].
function walk(xml) {
  const stack = [], out = [];
  for (const m of xml.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>|<\?[^>]*\?>|<[^>]*>/g)) {
    if (m[0].startsWith("<?")) continue;
    assert.ok(m[2], "bad tag " + m[0].slice(0, 80));
    if (m[1]) { assert.equal(stack.pop()?.tag, m[2]); continue; }
    const e = { tag: m[2], kids: [], attrs: m[3] };
    if (stack.length) stack.at(-1).kids.push(e);
    out.push(e);
    if (!m[4]) stack.push(e);
  }
  assert.equal(stack.length, 0);
  return out;
}
const ORDER = {
  "w:pPr": "pStyle keepNext keepLines numPr pBdr shd tabs spacing ind jc outlineLvl", "w:rPr": "rStyle rFonts b bCs i iCs strike noProof color sz szCs highlight u shd vertAlign lang", "w:tblPr": "tblStyle tblW tblInd tblBorders tblLayout tblCellMar",
  "w:tcPr": "tcW shd", "w:sectPr": "footerReference pgSz pgMar", "w:settings": "defaultTabStop updateFields footnotePr compat", "w:style": "name basedOn next uiPriority semiHidden qFormat pPr rPr tblPr", "w:lvl": "start numFmt lvlText lvlJc pPr", "wp:inline": "extent docPr cNvGraphicFramePr a:graphic",
};

const ALL = `# Report

Intro with **bold**, *italic*, ~~strike~~, <u>under</u>, H<sub>2</sub>O, x<sup>2</sup>, <mark>marked</mark>, <span style="color:#dc2626">red</span>, \`code <x>\`, [site](https://example.com/a?b=1&c=2), [mail](mailto:a@example.com), [below](#details-here).

## Details here

1. one
2. two
   - nested
     1. deep
3. three

5. five

- [ ] todo
- [x] done

> quoted **text**
>
> - in quote

\`\`\`sql
SELECT 1;
  -- two
\`\`\`

| Left | Mid | Right |
|:--|:-:|--:|
| 007 | a<br>b | **9** |
| \`x\\|y\` | | end |

---

Note one[^a], again[^a], two[^b].

![pic](data:image/png;base64,AAAA)

\`\`\`mermaid
graph TD; A-->B
\`\`\`

<div align="center">

Centered

</div>

[^a]: First note with [link](https://example.com/n).
[^b]: Second note.
[^c]: Nobody refers to this one.
`;

test("every part is well formed, children keep the schema's order, relationships resolve", () => {
  const r = build(ALL, { toc: true });
  for (const p of r.parts.filter(p => /\.(xml|rels)$/.test(p.name))) for (const e of walk(new TextDecoder().decode(p.data))) {
    const order = ORDER[e.tag]?.split(" ");
    if (!order) continue;
    const at = e.kids.map(k => order.indexOf(k.tag.replace(/^(w|wp):/, "")));
    assert.ok(at.every((n, i) => n >= 0 && (!i || n >= at[i - 1])), p.name + " " + e.tag + ": " + e.kids.map(k => k.tag).join(" "));
  }
  const names = new Set(r.parts.map(p => p.name));
  for (const [part, rels] of [["word/document.xml", "word/_rels/document.xml.rels"], ["word/footnotes.xml", "word/_rels/footnotes.xml.rels"]]) {
    const have = new Map([...r.xml(rels).matchAll(/Id="(\w+)"[^>]*Target="([^"]+)"( TargetMode)?/g)].map(m => [m[1], m]));
    for (const m of r.xml(part).matchAll(/r:(?:id|embed)="(\w+)"/g)) assert.ok(have.has(m[1]), part + " " + m[1]);
    for (const m of have.values()) if (!m[3]) assert.ok(names.has("word/" + m[2]), m[2]);
  }
  const ids = [...r.doc.matchAll(/<w:bookmarkStart w:id="(\d+)" w:name="([^"]+)"/g)];
  assert.equal(new Set(ids.map(m => m[1])).size, ids.length);
  for (const m of r.doc.matchAll(/w:anchor="([^"]+)"/g)) assert.ok(ids.some(x => x[2] === m[1]), m[1]);
});

test("mammoth reads back headings, marks, lists, table, links, notes, picture count", async () => {
  const h = await html(build(ALL));
  assert.match(h, /<h1>.*Report<\/h1>/);
  assert.match(h, /<h2>.*Details here<\/h2>/);
  for (const s of ["<strong>bold</strong>", "<em>italic</em>", "<s>strike</s>", "H<sub>2</sub>O", "x<sup>2</sup>", "code &lt;x&gt;", 'href="https://example.com/a?b=1&amp;c=2"', 'href="mailto:a@example.com"', "SELECT 1;", "First note with", "Second note.", "[c] Nobody refers to this one.", "☐", "☑", "Centered"]) assert.ok(h.includes(s), s + "\n" + h);
  assert.match(h, /<ol><li>one<\/li><li>two<ul><li>nested<ol><li>deep<\/li><\/ol><\/li><\/ul><\/li><li>three<\/li>/);
  const cells = [...h.matchAll(/<t[dh]>(.*?)<\/t[dh]>/g)].map(m => m[1].replace(/<br \/>/g, "|").replace(/<[^>]+>/g, ""));
  assert.deepEqual(cells, ["Left", "Mid", "Right", "007", "a|b", "9", "x|y", "", "end"]);
  assert.equal((h.match(/<img /g) || []).length, 2);
});

test("ordered lists start at their own number", () => {
  const r = build("3. c\n4. d\n\ntext\n\n1. a\n"), x = r.xml("word/numbering.xml");
  assert.match(x, /<w:num w:numId="2">.*?<w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/>/);
  assert.match(x, /<w:num w:numId="3">.*?<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"\/>/);
  assert.match(r.doc, /<w:numId w:val="2"\/>[\s\S]*<w:numId w:val="3"\/>/);
});

test("tables: fit the page, repeated header, aligned columns, never glued together", () => {
  const wide = "| " + Array.from({ length: 14 }, (_, i) => "column " + i).join(" | ") + " |", r = build(`${wide}\n|${"---|".repeat(14)}\n${wide}\n\n| a |\n|--:|\n| 1 |\n`);
  const [w] = [...r.doc.matchAll(/<w:tblW w:w="(\d+)"/g)].map(m => +m[1]);
  assert.ok(w <= 11906 - 2 * 1134, String(w));
  assert.equal((r.doc.match(/<w:tblHeader\/>/g) || []).length, 2);
  assert.match(r.doc, /<w:jc w:val="right"\/>/);
  assert.ok(!/<\/w:tbl><w:tbl>/.test(r.doc) && !/<\/w:tbl><w:sectPr/.test(r.doc));
});

test("a picture or diagram that fails keeps its text and is reported", async () => {
  const r = build(ALL, { pic: n => ({ error: n.t === "img" ? "broken" : "Parse error" }) }), h = await html(r);
  assert.ok(h.includes("🖼 pic") && h.includes("[mermaid: Parse error]") && h.includes("graph TD; A--&gt;B"));
  assert.deepEqual(JSON.parse(JSON.stringify(r.report.failed)), [{ what: "pic", why: "broken" }, { what: "mermaid", line: ALL.split("\n").indexOf("```mermaid") + 1, why: "Parse error" }]);
  const net = build("![logo](https://example.com/logo.png)");
  assert.equal(net.report.network, 1);
  assert.match(net.xml("word/_rels/document.xml.rels"), /logo\.png" TargetMode="External"/);
});

test("pictures shrink to the page width and keep their shape", () => {
  const r = build("![big](data:image/png;base64,AAAA)", { pic: () => ({ data: PNG, type: "png", w: 4000, h: 1000 }) }), [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(r.doc).map(Number);
  assert.ok(cx <= (11906 - 2268) * 635 && Math.abs(cx / cy - 4) < 0.01, cx + " " + cy);
});

test("a picture in a table cell keeps a readable size", () => {
  const r = build("| a | b |\n|---|---|\n| ![p](data:image/png;base64,AAAA) | note |\n", { pic: () => ({ data: PNG, type: "png", w: 200, h: 100 }) });
  assert.equal(+/<wp:extent cx="(\d+)"/.exec(r.doc)[1], 200 * 9525);
});

test("what the parser drops is named: local pictures, relative links; the tree without the option is unchanged", () => {
  const md = "![net](./chart.png) ![](img/flow.png) [guide](./guide.md) [web](https://example.com)", lost = [];
  const r = DocxWrite.build(MdRender.parse(md, { lost }), { title: "T", date: "2026-12-25T00:00:00Z", font: "Arial", size: 11, paper: "A4", labels: { toc: "" } }), doc = new TextDecoder().decode(r.parts.find(x => x.name === "word/document.xml").data);
  assert.deepEqual([...lost], ["net", "img/flow.png"]);
  for (const s of ["🖼 net (./chart.png)", "(img/flow.png)", "guide (./guide.md)"]) assert.ok(doc.includes(s), s);
  assert.equal(MdRender.toHtml(MdRender.parse(md)), '<p>🖼 net 🖼  guide <a href="https://example.com">web</a></p>');
});

test("a link without a target draws its content once", () => {
  const r = build("[![logo](data:image/png;base64,AAAA)](#nowhere) [see[^1]](#nowhere)\n\n[^1]: note\n");
  assert.equal(r.report.pictures, 1);
  assert.equal((r.doc.match(/<w:footnoteReference /g) || []).length, 1);
  assert.ok(!r.doc.includes("NOTEREF"));
});

test("table of contents, page numbers and paper follow the options", () => {
  const on = build(ALL, { toc: true, paper: "Letter", font: 'A&B "x"', size: 11.5 }), off = build(ALL, { pages: false });
  assert.match(on.doc, /TOC \\o "1-3"/);
  assert.match(on.xml("word/settings.xml"), /<w:updateFields w:val="true"\/>/);
  assert.match(on.doc, /<w:pgSz w:w="12240" w:h="15840"\/>/);
  assert.match(on.xml("word/styles.xml"), /w:ascii="A&amp;B &quot;x&quot;"[\s\S]*?<w:sz w:val="23"\/>/);
  assert.ok(on.xml("word/footer1.xml").includes("NUMPAGES"));
  assert.ok(!off.xml("word/footer1.xml") && !off.doc.includes("footerReference") && !off.doc.includes("TOC \\o") && !off.xml("word/settings.xml").includes("updateFields"));
  assert.ok(!build("no heading", { toc: true }).doc.includes("TOC \\o") && build("#### deep", { toc: true }).report.noToc && !on.report.noToc);
});

test("hostile text: control characters, lone surrogates, markup and script links", async () => {
  const r = build("# a\u0001b\ud800 & <script>\n\n[x](javascript:alert(1)) <w:p/> \"q\"\n\n```\n]]>\u0007\n```\n");
  walk(r.doc);
  assert.ok(!/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(r.doc) && !r.xml("word/_rels/document.xml.rels").includes("javascript"));
  assert.ok((await html(r)).includes("&lt;w:p/&gt;") && r.doc.includes("a␁b"));
});

test("empty document and deep nesting stay valid", () => {
  walk(build("").doc);
  walk(build(Array.from({ length: 12 }, (_, i) => "  ".repeat(i) + "- level " + i).join("\n")).doc);
  walk(build("> > > - 1. x\n\n<details>\n<summary>More</summary>\n\n```js\na\n```\n\n```js\nb\n```\n\n</details>\n").doc);
  assert.equal(DocxWrite.hexColor("rgb(1, 2, 255)"), "0102FF");
  assert.equal(DocxWrite.hexColor("#abc"), "AABBCC");
});
