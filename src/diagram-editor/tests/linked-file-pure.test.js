// Run: node --test src/diagram-editor/tests/linked-file-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ TextEncoder, TextDecoder, Uint8Array });
const load = (...files) => vm.runInContext(
  files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") +
  "\n;Object.assign(globalThis, { MdBlocks, LinkedFilePure });",
  ctx
);
load("../data-workbench/js/diff/myers-sequence-diff.js", "js/core/markdown-fence-extractor.js", "js/core/linked-file-pure.js");
const { MdBlocks, LinkedFilePure } = ctx;

const enc = s => new TextEncoder().encode(s);
const withBom = s => {
  const b = enc(s), out = new Uint8Array(b.length + 3);
  out[0] = 0xef; out[1] = 0xbb; out[2] = 0xbf;
  out.set(b, 3);
  return out;
};
const asArray = u8 => Array.from(u8);

test("round-trip byte-exact: UTF-8 BOM + CRLF + no trailing newline", () => {
  const bytes = withBom("Table users {\r\n  id int [pk]\r\n}");
  const st = LinkedFilePure.createState({ name: "schema.dbml", mtime: 100, bytes });
  assert.equal(st.bom, true);
  assert.equal(st.eol, "\r\n");
  assert.equal(st.base, "Table users {\n  id int [pk]\n}");
  assert.equal(LinkedFilePure.isDirty(st, st.base), false);

  const plan = LinkedFilePure.planSave(st, st.base, bytes, MdBlocks);
  assert.equal(plan.action, "write");
  assert.deepEqual(asArray(plan.nextBytes), asArray(bytes));
});

test("round-trip byte-exact: LF, mixed EOL, and trailing newlines", () => {
  const cases = [
    enc("flowchart LR\n  A --> B"),
    enc("flowchart LR\n  A --> B\n\n"),
    enc("flowchart LR\r\n  A --> B\n  B --> C\r\n"),
    withBom("Table a {\n  id int\n}\n"),
    enc(""),
  ];
  for (const bytes of cases) {
    const st = LinkedFilePure.createState({ name: "x.mmd", mtime: 1, bytes });
    const plan = LinkedFilePure.planSave(st, st.base, bytes, MdBlocks);
    assert.equal(plan.action, "write");
    assert.deepEqual(asArray(plan.nextBytes), asArray(bytes));
  }
});

test("decodeBytes rejects invalid UTF-8 rather than silently corrupting", () => {
  assert.throws(() => LinkedFilePure.decodeBytes(new Uint8Array([0xff, 0xfe, 0x00, 0x41])));
});

test("editing a CRLF+BOM file preserves BOM and CRLF", () => {
  const bytes = withBom("Table users {\r\n  id int [pk]\r\n}");
  const st = LinkedFilePure.createState({ name: "schema.dbml", mtime: 100, bytes });
  const edited = "Table users {\n  id bigint [pk]\n}";
  assert.equal(LinkedFilePure.isDirty(st, edited), true);
  const plan = LinkedFilePure.planSave(st, edited, bytes, MdBlocks);
  assert.equal(plan.action, "write");
  assert.deepEqual(asArray(plan.nextBytes), asArray(withBom("Table users {\r\n  id bigint [pk]\r\n}")));
});

test("save detects external conflict and allows explicit overwrite", () => {
  const orig = enc("flowchart LR\n  A --> B\n");
  const disk = enc("flowchart LR\n  A --> C\n");
  const st = LinkedFilePure.createState({ name: "a.mmd", mtime: 1, bytes: orig });
  const edited = "flowchart LR\n  A --> D\n";

  const c = LinkedFilePure.planSave(st, edited, disk, MdBlocks);
  assert.equal(c.action, "conflict");
  assert.equal(c.diskEditorText, "flowchart LR\n  A --> C\n");

  const f = LinkedFilePure.planSave(st, edited, disk, MdBlocks, { forceOverwrite: true });
  assert.equal(f.action, "write");
  assert.equal(new TextDecoder().decode(f.nextBytes), "flowchart LR\n  A --> D\n");
});

test("watch reload: OneDrive mtime touch with identical bytes does not reload", () => {
  const bytes = enc("flowchart LR\n  A --> B\n");
  const st = LinkedFilePure.createState({ name: "a.mmd", handle: {}, mtime: 100, bytes });
  assert.equal(LinkedFilePure.shouldReadDisk(st, { mtime: 100, size: bytes.length }), false);
  assert.equal(LinkedFilePure.shouldReadDisk(st, { mtime: 200, size: bytes.length }), true);

  const r = LinkedFilePure.planReload(st, st.base, { mtime: 200, size: bytes.length }, bytes, MdBlocks);
  assert.equal(r.action, "touch");
  assert.equal(r.mtime, 200);
});

test("watch reload: clean editor auto-reloads, dirty editor only warns", () => {
  const orig = enc("flowchart LR\n  A --> B\n");
  const next = enc("flowchart LR\n  A --> Z\n");
  const st = LinkedFilePure.createState({ name: "a.mmd", handle: {}, mtime: 1, bytes: orig });

  const clean = LinkedFilePure.planReload(st, st.base, { mtime: 2, size: next.length }, next, MdBlocks);
  assert.equal(clean.action, "reload");
  assert.equal(clean.editorText, "flowchart LR\n  A --> Z\n");

  const dirty = LinkedFilePure.planReload(st, "flowchart LR\n  A --> MINE\n", { mtime: 2, size: next.length }, next, MdBlocks);
  assert.equal(dirty.action, "warn-dirty");
  assert.equal(dirty.diskEditorText, "flowchart LR\n  A --> Z\n");
});

test("markdown: 3 blocks, edit block 2 while paragraph inserted at top patches only block 2", () => {
  const origMd = withBom([
    "# Spec",
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "",
    "```dbml",
    "Table orders {",
    "  id int [pk]",
    "}",
    "```",
    "",
    "```dot",
    "digraph G { X -> Y }",
    "```",
  ].join("\r\n"));
  const origText = LinkedFilePure.decodeBytes(origMd).raw;
  const blocks = MdBlocks.extract(origText);
  assert.equal(blocks.length, 3);

  const st = LinkedFilePure.createState({ name: "doc.md", handle: {}, mtime: 1, bytes: origMd, block: blocks[1], blockIndex: 1 });
  assert.equal(st.base, "Table orders {\n  id int [pk]\n}");

  // Byte-exact when saving untouched .md block
  const noop = LinkedFilePure.planSave(st, st.base, origMd, MdBlocks);
  assert.equal(noop.action, "write");
  assert.deepEqual(asArray(noop.nextBytes), asArray(origMd));

  // External editor inserts paragraph at top (before block 1)
  const diskMd = withBom("# Spec\r\n\r\nInserted intro paragraph.\r\n" + origText.slice("# Spec\r\n".length));
  const reload = LinkedFilePure.planReload(st, "Table orders {\n  id bigint [pk]\n}", { mtime: 2, size: diskMd.length }, diskMd, MdBlocks);
  assert.equal(reload.action, "rebase-md");
  assert.equal(reload.block.line, 10);

  const saved = LinkedFilePure.planSave(st, "Table orders {\n  id bigint [pk]\n}", diskMd, MdBlocks);
  assert.equal(saved.action, "write");
  const expected = withBom([
    "# Spec",
    "",
    "Inserted intro paragraph.",
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "",
    "```dbml",
    "Table orders {",
    "  id bigint [pk]",
    "}",
    "```",
    "",
    "```dot",
    "digraph G { X -> Y }",
    "```",
  ].join("\r\n"));
  assert.deepEqual(asArray(saved.nextBytes), asArray(expected));
});

test("markdown: indented block keeps fence indentation, CRLF, trailing blank lines, and BOM", () => {
  const origMd = withBom("- Step 1:\r\n  ```mermaid\r\n  flowchart LR\r\n    A --> B\r\n\r\n  ```");
  const blocks = MdBlocks.extract(LinkedFilePure.decodeBytes(origMd).raw);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].indent, "  ");
  assert.equal(blocks[0].trailingEols, "\r\n\r\n");

  const st = LinkedFilePure.createState({ name: "list.md", mtime: 1, bytes: origMd, block: blocks[0], blockIndex: 0 });
  assert.equal(st.base, "flowchart LR\n  A --> B");

  // Untouched round-trip is byte-exact
  const noop = LinkedFilePure.planSave(st, st.base, origMd, MdBlocks);
  assert.deepEqual(asArray(noop.nextBytes), asArray(origMd));

  // Edited block keeps indentation, CRLF, trailing blank line, BOM and no trailing EOF newline
  const edited = "flowchart LR\n  A --> B\n\n  B --> C";
  const saved = LinkedFilePure.planSave(st, edited, origMd, MdBlocks);
  assert.equal(saved.action, "write");
  const expected = withBom("- Step 1:\r\n  ```mermaid\r\n  flowchart LR\r\n    A --> B\r\n\r\n    B --> C\r\n\r\n  ```");
  assert.deepEqual(asArray(saved.nextBytes), asArray(expected));
});

test("markdown: ambiguous duplicate blocks and missing block stop and ask", () => {
  const dupMd = enc("```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nflowchart LR\n  A --> B\n```\n");
  const dupBlocks = MdBlocks.extract(new TextDecoder().decode(dupMd));
  const stDup = LinkedFilePure.createState({ name: "dup.md", mtime: 1, bytes: dupMd, block: dupBlocks[1], blockIndex: 1 });
  const amb = LinkedFilePure.planSave(stDup, "flowchart LR\n  A --> Z", dupMd, MdBlocks);
  assert.equal(amb.action, "ambiguous");
  assert.equal(amb.matches.length, 2);

  // Explicit choice lets user pick one of the identical blocks
  const chosen = LinkedFilePure.planSave(stDup, "flowchart LR\n  A --> Z", dupMd, MdBlocks, {
    explicitIndex: amb.matches[1].index,
    pickedFrom: amb.disk.raw,
  });
  assert.equal(chosen.action, "write");
  assert.equal(
    new TextDecoder().decode(chosen.nextBytes),
    "```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nflowchart LR\n  A --> Z\n```\n"
  );

  // Missing block (edited externally)
  const changedMd = enc("```mermaid\nflowchart LR\n  A --> OTHER\n```\n\n```mermaid\nflowchart LR\n  A --> ELSE\n```\n");
  const miss = LinkedFilePure.planSave(stDup, "flowchart LR\n  A --> Z", changedMd, MdBlocks);
  assert.equal(miss.action, "missing");
});

test("applySaveResult resets dirty and updates block rawBody for subsequent saves", () => {
  const md1 = enc("# Doc\n```dbml\nTable t {\n  id int\n}\n```\n");
  const b = MdBlocks.extract(new TextDecoder().decode(md1));
  let st = LinkedFilePure.createState({ name: "d.md", handle: {}, mtime: 1, bytes: md1, block: b[0], blockIndex: 0 });

  const edit1 = "Table t {\n  id bigint\n}";
  const p1 = LinkedFilePure.planSave(st, edit1, md1, MdBlocks);
  st = LinkedFilePure.applySaveResult(st, p1, { mtime: 2, size: p1.nextBytes.length });
  assert.equal(LinkedFilePure.isDirty(st, edit1), false);

  const edit2 = "Table t {\n  id uuid\n}";
  const p2 = LinkedFilePure.planSave(st, edit2, p1.nextBytes, MdBlocks);
  assert.equal(p2.action, "write");
  assert.equal(new TextDecoder().decode(p2.nextBytes), "# Doc\n```dbml\nTable t {\n  id uuid\n}\n```\n");
});

test("mixed EOL: only the edited line changes on disk", () => {
  const bytes = enc("flowchart LR\r\n  A --> B\n  B --> C\r\n  C --> D\r\n");
  const st = LinkedFilePure.createState({ name: "x.mmd", mtime: 1, bytes });
  const plan = LinkedFilePure.planSave(st, st.base.replace("C --> D", "C --> E"), bytes, MdBlocks);
  assert.equal(new TextDecoder().decode(plan.nextBytes), "flowchart LR\r\n  A --> B\n  B --> C\r\n  C --> E\r\n");
});

test("markdown: a line that looks like the closing fence makes both fences longer", () => {
  const F = "`".repeat(3), raw = ["# T", "", F + "mermaid", "flowchart LR", "  A --> B", F, "", "tail", F + "js", "x", F, ""].join("\n"), bytes = enc(raw);
  const block = MdBlocks.extract(raw)[0], st = LinkedFilePure.createState({ name: "a.md", mtime: 1, bytes, block });
  const edited = st.base + "\n%% note\n" + F + "\n  B --> C";
  const plan = LinkedFilePure.planSave(st, edited, bytes, MdBlocks), out = new TextDecoder().decode(plan.nextBytes);
  const again = MdBlocks.extract(out);
  assert.equal(again[0].code, edited);
  assert.ok(out.includes("\n" + F + "`mermaid\n") && out.endsWith("tail\n" + F + "js\nx\n" + F + "\n"), out);
  assert.equal(out.slice(plan.nextBlock.bodyStart, plan.nextBlock.bodyEnd), plan.nextBlock.rawBody);
  const next = LinkedFilePure.applySaveResult(st, plan, { mtime: 2, size: plan.nextBytes.length });
  assert.equal(LinkedFilePure.planSave(next, edited + "\n  C --> D", plan.nextBytes, MdBlocks).action, "write");
});

test("the tab follows the file extension", () => {
  const E = { mermaid: { accept: ".mmd,.md,.txt" }, plantuml: { accept: ".puml,.txt" }, dbml: { accept: ".dbml,.sql,.txt" } };
  const tab = (n, cur = "mermaid") => LinkedFilePure.tabForName(n, E, cur);
  assert.deepEqual([tab("a.DBML"), tab("b.puml"), tab("c.mmd"), tab("d.txt", "dbml"), tab("e.md"), tab("noext"), tab("f.zip")], ["dbml", "plantuml", "mermaid", "", "", "", ""]);
});

test("markdown: a block picked from an older text of the file is asked for again", () => {
  const block = "```mermaid\nflowchart LR\n  A --> B\n```\n", md = "# T\n\n" + block + "\n" + block, blocks = MdBlocks.extract(md);
  const st = LinkedFilePure.createState({ name: "dup.md", mtime: 1, bytes: enc(md), block: blocks[1], blockIndex: 1 });
  const first = LinkedFilePure.planSave(st, "flowchart LR\n  A --> Z", enc(md), MdBlocks), moved = md.replace("# T", "# A longer title\n\nMore text");
  const late = LinkedFilePure.planSave(st, "flowchart LR\n  A --> Z", enc(moved), MdBlocks, { explicitIndex: 1, pickedFrom: first.disk.raw });
  assert.deepEqual([late.action, late.again, late.nextRaw], ["ambiguous", true, undefined]);
  const again = LinkedFilePure.planSave(st, "flowchart LR\n  A --> Z", enc(moved), MdBlocks, { explicitIndex: 1, pickedFrom: late.disk.raw });
  assert.equal(again.nextRaw, moved.slice(0, moved.lastIndexOf("A --> B")) + "A --> Z\n```\n");
});
