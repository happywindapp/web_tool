// Run: node --test src/diagram-editor/tests/mermaid-autofix.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({
  T: (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ""),
});
const sampleFiles = [
  "js/samples/mermaid-samples.js",
  "js/samples/plantuml-samples.js",
  "js/samples/drawio-samples.js",
  "js/samples/d2-samples.js",
  "js/samples/structurizr-samples.js",
  "js/samples/c4/c4-model-digital-banking.js",
  "js/samples/c4/c4-model-securities-trading.js",
  "js/samples/c4/c4-model-online-shopping.js",
  "js/samples/c4/c4-model-crypto-exchange.js",
  "js/samples/c4/c4-model-online-game.js",
  "js/samples/c4/c4-model-logistics.js",
  "js/samples/c4/c4-level-views.js",
  "js/samples/c4/c4-to-mermaid-plantuml.js",
  "js/samples/c4/c4-to-d2.js",
  "js/samples/c4/c4-to-drawio.js",
  "js/samples/c4/c4-to-structurizr.js",
  "js/samples/c4/c4-sample-registry.js",
  "js/samples/ddd/ddd-model-digital-banking.js",
  "js/samples/ddd/ddd-model-securities-trading.js",
  "js/samples/ddd/ddd-model-online-shopping.js",
  "js/samples/ddd/ddd-model-crypto-exchange.js",
  "js/samples/ddd/ddd-model-online-game.js",
  "js/samples/ddd/ddd-model-logistics.js",
  "js/samples/ddd/ddd-diagram-views.js",
  "js/samples/ddd/ddd-to-mermaid-plantuml.js",
  "js/samples/ddd/ddd-to-d2.js",
  "js/samples/ddd/ddd-to-drawio.js",
  "js/samples/ddd/ddd-to-structurizr.js",
  "js/samples/ddd/ddd-sample-registry.js",
  "js/core/mermaid-autofix-pure.js",
];
vm.runInContext(sampleFiles.map(read).join("\n;\n") + "\n;Object.assign(globalThis, { MermaidFix, MERMAID_SAMPLES });", ctx);
const { MermaidFix, MERMAID_SAMPLES } = ctx;

const BROKEN_17 = [
  ["1 bracket parens", "flowchart LR\n  A[Submit (fast)] --> B[Item [1]]", 'A["Submit (fast)"] --> B["Item [1]"]'],
  ["2 edge pipe parens", "flowchart LR\n  A -->|Yes (ok)| B", 'A -->|"Yes (ok)"| B'],
  ["3 subgraph parens", "flowchart LR\n  subgraph API (v2)\n    A --> B\n  end", 'subgraph "API (v2)"'],
  ["4 leading slash label", "flowchart LR\n  A[/api/users] --> B", 'A["/api/users"]'],
  ["5 braces in label", "flowchart LR\n  A[Payload {id}] --> B", 'A["Payload {id}"]'],
  ["6 at sign in label", "flowchart LR\n  A[@home] --> B", 'A["@home"]'],
  ["7 br with quote", 'flowchart LR\n  A[Click<br>"OK" button] --> B', 'A["Click<br>&quot;OK&quot; button"]'],
  ["8 id end", "flowchart LR\n  A --> end\n  end[Done]\n  style end fill:#f00", "end_[Done]"],
  ["9 id with space", "flowchart LR\n  Order Service --> Payment API", 'Order_Service["Order Service"] --> Payment_API["Payment API"]'],
  ["10 unicode dash arrow", "flowchart LR\n  A –> B", "A --> B"],
  ["11 inline comment", "flowchart LR\n  A --> B %% send request", "%% send request\n  A --> B"],
  ["12 sequence semicolon", "sequenceDiagram\n  Alice->>Bob: a; b;", "Alice->>Bob: a, b"],
  ["13 sequence end participant", "sequenceDiagram\n  participant end\n  Alice->>end: Done", "Alice->>end_: Done"],
  ["14 ER missing label", "erDiagram\n  CUSTOMER ||--o{ ORDER", 'CUSTOMER ||--o{ ORDER : ""'],
  ["15 pie unquoted label", "pie showData\n  title Mix\n  Stocks : 45", '"Stocks" : 45'],
  ["16 mindmap parens", "mindmap\n  root((App))\n    A(b)c\n      Sub [a]", '["A(b)c"]'],
  ["17 timeline colon", "timeline\n  title Day\n  09:00 : Start", "09.00 : Start"],
];

test("mermaid-autofix: fixes all 17 broken patterns and is idempotent", () => {
  for (const [name, input, expected] of BROKEN_17) {
    const r1 = MermaidFix.run(input);
    assert.ok(r1.fixes.length > 0, `${name}: expected fixes`);
    assert.ok(r1.code.includes(expected), `${name}: expected ${expected} in:\n${r1.code}`);
    const r2 = MermaidFix.run(r1.code);
    assert.equal(r2.fixes.length, 0, `${name}: not idempotent — 2nd run returned ${JSON.stringify(r2.fixes)} on:\n${r1.code}`);
    assert.equal(r2.code, r1.code, `${name}: 2nd run changed code`);
  }
});

test("mermaid-autofix: 8 valid patterns produce zero fixes", () => {
  const valid = [
    "flowchart LR\n  A[/Input/] --> B[\\Output\\]",
    'flowchart LR\n  A["Submit (fast)"] -->|"Yes (ok)"| B',
    "flowchart LR\n  subgraph GroupA\n    A --> B\n  end",
    "flowchart LR\n  %%{init: {'theme': 'neutral'}}%%\n  A --> B\n  classDef ok fill:#dcfce7\n  style A fill:#fff",
    "sequenceDiagram\n  loop Retry\n    Alice->>Bob: Ping\n  end",
    'erDiagram\n  CUSTOMER ||--o{ ORDER : "places"',
    'pie showData\n  title Mix\n  "Stocks" : 45',
    "timeline\n  title Roadmap\n  Q1 : Plan",
  ];
  for (const code of valid) {
    const r = MermaidFix.run(code);
    assert.deepEqual([...r.fixes], [], `unexpected fixes on valid code:\n${code}\n→ ${JSON.stringify(r.fixes)}`);
  }
});

test("mermaid-autofix: every built-in Mermaid sample (except ai-broken) gives empty fixes", () => {
  const entries = Object.entries(MERMAID_SAMPLES);
  assert.ok(entries.length >= 70, `expected all Mermaid samples loaded, got ${entries.length}`);
  for (const [key, [, code]] of entries) {
    const r = MermaidFix.run(code);
    if (key === "ai-broken") {
      assert.ok(r.fixes.length > 0, "ai-broken sample must trigger autofix");
      assert.equal(MermaidFix.run(r.code).fixes.length, 0, "ai-broken autofix must be idempotent");
    } else {
      assert.deepEqual([...r.fixes], [], `sample "${key}" had unexpected fixes: ${JSON.stringify(r.fixes)}`);
    }
  }
});

test("mermaid-autofix: skips front matter, %%{init}%%, classDef/style/click", () => {
  const code = [
    "---",
    "title: Test (v1) [x] %% nope",
    "---",
    "%%{init: {'theme': 'base'}}%%",
    "flowchart LR",
    "  A --> B",
    "  classDef bad fill:#fee2e2 %% note",
    "  style A fill:#fff",
    '  click A "https://example.com" "Open (tab)"',
  ].join("\n");
  const r = MermaidFix.run(code);
  assert.deepEqual([...r.fixes], []);
});

const flow = body => "flowchart LR\n" + body;
const seq = body => "sequenceDiagram\n" + body;

test("mermaid-autofix: valid links, edge ids, slanted shapes, mindmap shapes and entities stay untouched", () => {
  const valid = [
    flow("  A -- sends data --> B"), flow("  A --sends data--> B"), flow("  A == big flow ==> B"), flow("  A -. maybe later .-> B"),
    flow("  A e1@--> B"), flow("  A -- the end --> B"), flow("  front-end --> B[x]"), flow("  subgraph S\n    A --> front-end\n  end;"),
    flow('  A[/"x (y)"/] --> B'), flow('  A(["x ])"]) --> B'), flow('  subgraph API["Core (v2)"]\n    A --> B\n  end'),
    flow("  A -->|a<br>b| B[x]"), flow("  A -- a<br>b --> B[x]"),
    seq("  A->>B: I #9829; you"), seq("  A->>B: Hi; B->>A: Yo"), seq("  A->>B: Hi;"), seq("  front-end->>B: Hi"), seq("  Front end->>B: Hi\n  Note over Front end: x"),
    'mindmap\n  root((App))\n    id))Bang((\n    id)Cloud(\n    id["x [y]"]\n    id("a (b)")',
  ];
  for (const code of valid) assert.deepEqual([...MermaidFix.run(code).fixes].map(f => f.msg), [], code);
});

test("mermaid-autofix: comment behind a subgraph title or an ER / pie line does not hide or break the rule", () => {
  const same = MermaidFix.run(flow('  subgraph API["Core (v2)"] %% c\n    A --> B\n  end'));
  assert.ok(same.code.includes('  %% c\n  subgraph API["Core (v2)"]\n'), same.code);
  for (const [code, want] of [["erDiagram\n  A ||--o{ B %% note", '%% note\n  A ||--o{ B : ""'], ["pie\n  Stocks : 45 %% note", '%% note\n  "Stocks" : 45'], [flow("  A[f(x)] --> B %% g(a[1])"), '%% g(a[1])\n  A["f(x)"] --> B']]) {
    const r = MermaidFix.run(code);
    assert.ok(r.code.includes(want), r.code);
    assert.equal(MermaidFix.run(r.code).fixes.length, 0, r.code);
  }
});

test("mermaid-autofix: id with spaces never merges with an id that is already there", () => {
  const r = MermaidFix.run(flow("  Order_Service[Old] --> X\n  Order Service --> X"));
  assert.ok(r.code.includes("Order_Service[Old] --> X") && r.code.includes('Order_Service_2["Order Service"] --> X'), r.code);
  const edge = MermaidFix.run(flow("  Order Service -- sends data --> Pay API"));
  assert.ok(edge.code.includes('Order_Service["Order Service"] -- sends data --> Pay_API["Pay API"]'), edge.code);
});

test("mermaid-autofix: braces in an edge label are quoted as an edge label", () => {
  const r = MermaidFix.run(flow("  A -->|get{id}| B"));
  assert.ok(r.code.includes('A -->|"get{id}"| B'), r.code);
});

test("mermaid-autofix: columns point at the text that changed, also when it repeats", () => {
  assert.deepEqual([...MermaidFix.run(flow("  A –> B –> C")).fixes].map(f => f.col), [5, 10]);
  assert.deepEqual([...MermaidFix.run(flow("  A[x] --> end")).fixes].map(f => f.col), [12]);
  assert.deepEqual([...MermaidFix.run(flow("  A --> Pay  API")).fixes].map(f => f.col), [9]);
});

test("mermaid-autofix: only a semicolon inside a message is replaced", () => {
  assert.ok(MermaidFix.run(seq("  A->>B: a; b #9829; c")).code.endsWith("A->>B: a, b #9829; c"));
  assert.ok(MermaidFix.run(seq("  A->>B: a; b; B->>A: d")).code.endsWith("A->>B: a, b; B->>A: d"));
});
