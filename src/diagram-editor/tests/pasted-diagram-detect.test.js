// Run: node --test src/diagram-editor/tests/pasted-diagram-detect.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
vm.runInContext(
  [
    fs.readFileSync(path.join(root, "js/core/markdown-fence-extractor.js"), "utf8"),
    fs.readFileSync(path.join(root, "js/core/pasted-diagram-detect-pure.js"), "utf8"),
  ].join("\n;\n") + "\n;Object.assign(globalThis, { MdBlocks, PasteDetect });",
  ctx
);
const { PasteDetect } = ctx;

test("paste-detect: single fenced block inside AI prose strips fence and picks tab", () => {
  const txt = [
    "Here is the flow you requested:",
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "",
    "Let me know if you want changes.",
  ].join("\n");
  const r = PasteDetect.read(txt);
  assert.equal(r.kind, "one");
  assert.equal(r.tab, "mermaid");
  assert.equal(r.code, "flowchart LR\n  A --> B");
});

test("paste-detect: AI reply with Mermaid, DBML and plain SQL returns only 2 diagram blocks", () => {
  const txt = [
    "Below are the diagrams and migration:",
    "```mermaid",
    "flowchart LR",
    "  U --> API",
    "```",
    "```dbml",
    "Table users {",
    "  id int [pk]",
    "}",
    "```",
    "```sql",
    "SELECT * FROM users;",
    "```",
  ].join("\n");
  const r = PasteDetect.read(txt);
  assert.equal(r.kind, "many");
  assert.equal(r.blocks.length, 2);
  assert.deepEqual([...r.blocks.map(b => b.engine)], ["mermaid", "dbml"]);
});

test("paste-detect: detects raw diagram code for every supported engine", () => {
  const cases = [
    ["plantuml", "@startuml\nAlice -> Bob: Hi\n@enduml"],
    ["drawio", '<mxfile host="app.diagrams.net"><diagram/></mxfile>'],
    ["drawio", '<?xml version="1.0"?><mxGraphModel><root/></mxGraphModel>'],
    ["graphviz", "digraph G { A -> B }"],
    ["graphviz", "// comment\ndigraph { A -> B }"],
    ["dbml", "Table users {\n  id int [pk]\n}"],
    ["dbml", "Enum role {\n  admin\n}\nTable users {\n  id int [pk]\n}"],
    ["structurizr", 'workspace "Demo" {\n  model {}\n}'],
    ["mermaid", "flowchart LR\n  A --> B"],
    ["mermaid", "---\ntitle: Flow\n---\n%% comment\nflowchart TB\n  A --> B"],
    ["mermaid", "sequenceDiagram\n  A->>B: ok"],
    ["mermaid", "erDiagram\n  A ||--o{ B : has"],
    ["mermaid", "pie showData\n  \"A\" : 10"],
    ["mermaid", "mindmap\n  root((App))\n    Node"],
    ["mermaid", "timeline\n  title Plan\n  Q1 : Start"],
  ];
  for (const [tab, code] of cases) {
    const r = PasteDetect.read(code);
    assert.equal(r.kind, "one", `expected kind=one for ${tab}: ${code}`);
    assert.equal(r.tab, tab, `expected tab=${tab} for: ${code}`);
  }
});

test("paste-detect: leaves uncertain text and plain snippets untouched", () => {
  const plains = [
    "",
    "   ",
    "Hello world",
    "graph theory is fun to learn",
    "pie chart shows the share of sales",
    "timeline of our release process",
    "Table users { is just a phrase in a sentence }",
    "SELECT id FROM users WHERE active = 1;",
    "```sql\nSELECT 1;\n```",
    "A --> B",
  ];
  for (const txt of plains) {
    const r = PasteDetect.read(txt);
    assert.equal(r.kind, "plain", `expected plain for: ${JSON.stringify(txt)}`);
  }
});
