// Unit tests for Groups A, B, C pure modules (MultiRenamePure, ArchiveTreePure, SmartAnonPure, MathScratchpadPure, SqlDdlPure, ThreeWayPure, PvSlides.splitSlides).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  Date, Math, Set, Map, RegExp, Number, String, Array, Object, Error, parseFloat, isNaN,
  T: s => s,
});
[
  "../data-workbench/js/diff/myers-sequence-diff.js",
  "js/core/multi-rename-pure.js",
  "js/core/archive-browse-pure.js",
  "js/extras/smart-anonymizer-pure.js",
  "js/core/math-scratchpad-pure.js",
  "js/core/sql-ddl-tokenizer-pure.js",
  "js/core/sql-ddl-column-parser-pure.js",
  "js/core/sql-ddl-script-parser-pure.js",
  "js/core/sql-ddl-to-dbml-pure.js",
  "js/extras/sql-ddl-to-erd-pure.js",
  "js/core/three-way-merge-pure.js",
  "js/preview/preview-view-slides.js",
].forEach(f => vm.runInContext(read(f), ctx));

const { MultiRenamePure, ArchiveTreePure, SmartAnonPure, MathScratchpadPure, SqlDdlPure, ThreeWayPure, PvSlides, SeqDiff } = vm.runInContext(
  "({ MultiRenamePure, ArchiveTreePure, SmartAnonPure, MathScratchpadPure, SqlDdlPure, ThreeWayPure, PvSlides, SeqDiff })", ctx
);

test("MultiRenamePure: mask, counter, date, slug, and swap two-phase steps", () => {
  const items = [
    { name: "Báo cáo.txt", dir: false, modified: Date.UTC(2026, 11, 24), parentName: "docs" },
    { name: "Ảnh đẹp.png", dir: false, modified: Date.UTC(2026, 11, 24), parentName: "docs" },
  ];
  const p = MultiRenamePure.plan(items, { mask: "[C:2]_[P]_[N]", nameCase: "slug", start: 1, step: 1 });
  assert.equal(p.hasError, false);
  assert.equal(p.rows[0].to, "01-docs-bao-cao.txt");
  assert.equal(p.rows[1].to, "02-docs-anh-dep.png");

  // Swap a.txt ↔ b.txt uses temp staging step
  const swap = MultiRenamePure.plan([{ name: "a.txt" }, { name: "b.txt" }], { find: "a", replace: "X" });
  assert.equal(swap.hasError, false);
  const dup = MultiRenamePure.plan([{ name: "a.txt" }, { name: "b.txt" }], { mask: "same" });
  assert.equal(dup.hasError, true);
  assert.equal(dup.rows[0].error, "duplicate");
  const cycle = MultiRenamePure.plan([{ name: "a.txt" }, { name: "b.txt" }], { find: "^(.)$", replace: "$1", regex: true });
  assert.equal(cycle.changedCount, 0);
  const shift = MultiRenamePure.plan([{ name: "1.txt" }, { name: "2.txt" }], { mask: "[C:1]", start: 2, step: 1 }, new Set(["1.txt", "2.txt"]));
  assert.equal(shift.hasError, false);
  assert.ok(shift.steps.some(s => s.phase === "temp"));
});

test("ArchiveTreePure: builds nested tree, sanitizes traversal, filters, skips links", () => {
  const tree = ArchiveTreePure.build([
    { name: "src/app.js", size: 120 },
    { name: "src/lib/util.js", size: 80 },
    { name: "../evil.txt", size: 50 },
    { name: "bad-link", skip: true },
  ]);
  assert.equal(tree.totalFiles, 3);
  assert.equal(tree.totalSize, 250);
  assert.equal(tree.skipped, 1);
  assert.deepEqual([...ArchiveTreePure.list(tree, "").map(x => x.name)], ["src", "evil.txt"]);
  assert.equal(ArchiveTreePure.list(tree, "", "util").length, 1);
});

test("SmartAnonPure: consistent aliases and exact reverse restore", () => {
  const input = "alice@corp.vn sent from 192.168.1.10 to 127.0.0.1; repeat alice@corp.vn & 192.168.1.10; phone 0912345678; acct=1029384756";
  const r = SmartAnonPure.anonymize(input);
  assert.ok(!r.text.includes("alice@corp.vn"));
  assert.ok(!r.text.includes("192.168.1.10"));
  assert.ok(r.text.includes("127.0.0.1"));
  assert.equal((r.text.match(/user_01@example\.test/g) || []).length, 2);
  assert.equal((r.text.match(/IP_01/g) || []).length, 2);
  const back = SmartAnonPure.restore(r.text, r.session);
  assert.equal(back.text, input);
});

test("SmartAnonPure: masks JSON, escaped JSON, XML tag/attr, FIX 1= (not 11=), and second-pass refs", () => {
  const json = '{"accountNo":"DEMO001001","password":"abcdef12","other":"DEMO001001"}';
  const rJson = SmartAnonPure.anonymize(json);
  assert.ok(!rJson.text.includes("DEMO001001"), `accountNo leaked: ${rJson.text}`);
  assert.ok(!rJson.text.includes("abcdef12"), `password leaked: ${rJson.text}`);
  assert.equal((rJson.text.match(/ACCT_01/g) || []).length, 2, `second-pass missed: ${rJson.text}`);
  assert.equal(SmartAnonPure.restore(rJson.text, rJson.session).text, json);

  const escaped = 'payload="{\\"accountNo\\":\\"DEMO001001\\",\\"password\\":\\"abcdef12\\"}"';
  const rEsc = SmartAnonPure.anonymize(escaped);
  assert.ok(!rEsc.text.includes("DEMO001001"), `escaped accountNo leaked: ${rEsc.text}`);
  assert.ok(!rEsc.text.includes("abcdef12"), `escaped password leaked: ${rEsc.text}`);
  assert.equal(SmartAnonPure.restore(rEsc.text, rEsc.session).text, escaped);

  const xml = '<req accountNo="DEMO001001"><accountNo>DEMO001001</accountNo><ns:password>abcdef12</ns:password><note>ref DEMO001001 and XDEMO001001Y</note></req>';
  const rXml = SmartAnonPure.anonymize(xml);
  assert.ok(!rXml.text.includes('"DEMO001001"'), `xml attr leaked: ${rXml.text}`);
  assert.ok(!rXml.text.includes(">DEMO001001<"), `xml tag leaked: ${rXml.text}`);
  assert.ok(!rXml.text.includes(">abcdef12<"), `xml ns tag leaked: ${rXml.text}`);
  assert.ok(rXml.text.includes("ref ACCT_01"), `second-pass word match missed: ${rXml.text}`);
  assert.ok(rXml.text.includes("XDEMO001001Y"), `second-pass broke word boundary: ${rXml.text}`);
  assert.equal(SmartAnonPure.restore(rXml.text, rXml.session).text, xml);

  const fix = "8=FIX.4.4|35=D|1=DEMO001001|11=ORD987654|55=HPG|";
  const rFix = SmartAnonPure.anonymize(fix);
  assert.ok(!rFix.text.includes("1=DEMO001001"), `FIX 1= leaked: ${rFix.text}`);
  assert.ok(rFix.text.includes("11=ORD987654"), `FIX 11= wrongly masked: ${rFix.text}`);

  const shortVal = '{"password":"12345","note":"12345"}';
  const rShort = SmartAnonPure.anonymize(shortVal, { extraKeys: ["password"] });
  assert.ok(!rShort.text.includes('"password":"12345"'), `extraKey missed: ${rShort.text}`);
  assert.ok(rShort.text.includes('"note":"12345"'), `short value (<6) wrongly replaced on 2nd pass: ${rShort.text}`);

  const ts = "2026-12-25 10:00:01 INFO phone=0912345678 intl=+84912345679";
  const rTs = SmartAnonPure.anonymize(ts);
  assert.ok(rTs.text.startsWith("2026-12-25 10:00:01 INFO"), `timestamp eaten by phone rule: ${rTs.text}`);
  assert.ok(!rTs.text.includes("0912345678") && !rTs.text.includes("+84912345679"));
  assert.equal(SmartAnonPure.restore(rTs.text, rTs.session).text, ts);
});

test("MathScratchpadPure: variables, percent, aggregates, units, dates", () => {
  const out = MathScratchpadPure.evaluate([
    "qty = 100",
    "price = 2k",
    "gross = qty * price",
    "gross + 10%",
    "20% of 500",
    "",
    "10",
    "20",
    "sum",
    "avg",
    "512 MB in GB",
    "100 C to F",
    "2026-12-31 - 2026-12-24",
    "2026-12-24 + 7 days",
  ].join("\n"));
  assert.equal(out[2].value, 200000);
  assert.equal(out[3].value, 220000);
  assert.equal(out[4].value, 100);
  assert.equal(out[8].value, 30);
  assert.equal(out[9].value, 15);
  assert.equal(out[10].display, "0.5 GB");
  assert.equal(out[11].display, "212 F");
  assert.equal(out[12].display, "7 d");
  assert.equal(out[13].display, "2026-12-31");
});

test("SqlDdlPure: parses CREATE TABLE and generates Mermaid, DBML, TS, Go", () => {
  const ddl = `
    CREATE TABLE [dbo].[Users] (
      [id] BIGINT PRIMARY KEY NOT NULL,
      [email] NVARCHAR(255) UNIQUE NOT NULL
    );
    CREATE TABLE Orders (
      id INT PRIMARY KEY,
      user_id BIGINT REFERENCES Users(id),
      amount DECIMAL(18,2)
    );
  `;
  const schema = SqlDdlPure.parse(ddl);
  assert.equal(schema.tables.length, 2);
  assert.equal(schema.fks.length, 1);
  assert.ok(SqlDdlPure.toMermaid(schema).includes("Users ||--o{ Orders"));
  assert.ok(SqlDdlPure.toDbml(schema).includes("Ref: Orders.user_id > Users.id"));
  assert.ok(SqlDdlPure.toStructs(schema, "ts").includes("export interface Orders"));
  assert.ok(SqlDdlPure.toStructs(schema, "go").includes("type Orders struct"));
});

test("ThreeWayPure: auto-merges non-overlapping and flags conflicts", () => {
  const base = "a\nb\nc\nd";
  const ours = "A\nb\nc\nd";
  const theirs = "a\nb\nc\nD";
  const clean = ThreeWayPure.merge(base, ours, theirs, (a, b) => SeqDiff.diff(a, b, 100));
  assert.equal(clean.conflicts, 0);
  assert.equal(ThreeWayPure.render(clean.hunks), "A\nb\nc\nD");

  const clash = ThreeWayPure.merge("a\nb\nc", "a\nX\nc", "a\nY\nc", (a, b) => SeqDiff.diff(a, b, 100));
  assert.equal(clash.conflicts, 1);
  const rendered = ThreeWayPure.render(clash.hunks);
  assert.ok(rendered.includes("<<<<<<< OURS") && rendered.includes("X") && rendered.includes("Y"));
});

test("PvSlides.splitSlides: skips YAML front matter and fenced ---", () => {
  const md = "---\ntitle: Demo\n---\n# Slide 1\n```yaml\n---\na: 1\n```\n---\n# Slide 2\n---\n# Slide 3";
  const slides = PvSlides.splitSlides(md);
  assert.equal(slides.length, 3);
  assert.ok(slides[0].includes("# Slide 1"));
  assert.ok(slides[1].includes("# Slide 2"));
  assert.ok(slides[2].includes("# Slide 3"));
});
