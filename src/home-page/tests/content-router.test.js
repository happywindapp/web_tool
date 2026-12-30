// Run: node --test src/home-page/tests/content-router.test.js — what a pasted text is and which tool, tab and payload it goes to.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, included, load, plain } = require("./load-home-modules.js");

const upTo = included.slice(0, included.indexOf("js/model/content-router.js") + 1).filter(f => !/feature-list|home-state|feature-search|data-masking-switch|ui-size-picker/.test(f));
const { ContentRouter: R, I18n, FileHandoff } = load([...upTo, "js/model/one-editor-file-handoff.js"], ["ContentRouter", "I18n", "FileHandoff"], { document: undefined });
const S = "\x01", FIX = `8=FIX.4.4${S}9=5${S}35=D${S}55=ABC${S}10=001${S}`, FIN = "{1:F01DEMOVNVXXXXX0000000000}{2:I598VSDSVN03XXXXN}{4:\r\n:20:DEMO1\r\n-}";
const go = (text, name) => { const t = R.route(text, name).targets[0]; return t.tool + " " + (t.payload.tab || t.payload.run || ""); };

const RIGHT = [
  ["FIX with SOH", FIX, "fix-message-parser "],
  ["FIX log with a time in front", `2026-12-25 09:00:01 IN : 8=FIX.4.4|9=5|35=8|10=001|`, "fix-message-parser "],
  ["MT carbon", FIN, "fin-message-workbench carbon"],
  ["MT CCP", FIN.replace("VSDSVN03", "VSDCCP68"), "fin-message-workbench ccp"],
  ["JSON", '{\n "a": 1\n}', "data-workbench format"],
  ["broken JSON", '{ "a": [1, 2,], }', "data-workbench format"],
  ["JSON holding a FIX string", JSON.stringify({ time: "09:00", raw: "x|" + FIX.replaceAll(S, "|") }), "data-workbench format"],
  ["JSON holding an MT", JSON.stringify([{ raw: FIN }]), "data-workbench format"],
  ["XML", "<a><b>1</b></a>", "data-workbench format"],
  ["YAML", "name: demo\nitems:\n  - a\n  - b\nport: 80", "data-workbench convert"],
  ["TOML", '[server]\nhost = "local"\nport = 80', "data-workbench convert"],
  ["CSV", "a,b\n1,2\n3,4\n5,6", "data-workbench csv"],
  ["JSONL", '{"a":1}\n{"a":2}', "data-workbench convert"],
  ["Mermaid", "sequenceDiagram\n  A->>B: hi", "diagram-editor mermaid"],
  ["PlantUML", "@startuml\nA -> B\n@enduml", "diagram-editor plantuml"],
  ["DBML", "Table users {\n  id int [pk]\n  name varchar\n}\nTable b {\n id int\n}", "diagram-editor dbml"],
  ["draw.io", '<mxfile host="x"><diagram/></mxfile>', "diagram-editor drawio"],
  ["Markdown with a Mermaid block", "# Title\n\ntext\n\n```mermaid\nflowchart LR\nA-->B\n```\n", "one-editor "],
  ["one-column CSV", "ten\nA\nB\nC", "one-editor "],
  ["log with bracketed times", "[2026-12-25 09:00:00] INFO start\n[2026-12-25 09:00:01] ERROR fail\n[2026-12-25 09:00:02] INFO x", "one-editor "],
  ["log with bracketed clock times", "[10:15:30] INFO start\n[10:15:31] ERROR fail\n[10:15:32] INFO x", "one-editor "],
  ["SQL", "SELECT id FROM t WHERE a = 1 ORDER BY id", "one-editor "],
  ["cURL", "curl -H 'a: b' https://example.com/x", "one-editor curl-convert"],
  ["JWT", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc", "one-editor jwt"],
  ["cron", "*/5 * * * *", "one-editor cron"],
  ["OpenAPI", "openapi: 3.0.0\ninfo:\n  title: x", "one-editor openapi-doc"],
  ["plain words", "xin chào", "one-editor "],
];
for (const [name, text, want] of RIGHT) test("route: " + name, () => assert.equal(go(text), want));

test("the name decides when the content does not; code that quotes FIX stays code", () => {
  assert.equal(go("a", "x.csv"), "data-workbench csv");
  assert.equal(go("graph LR; A-->B", "x.mmd"), "diagram-editor mermaid");
  assert.equal(go(`const s = "8=FIX.4.4|9=5|35=D|";`, "x.js"), "one-editor ");
  assert.equal(go('{"a":1}', "x.txt"), "data-workbench format");
  assert.equal(go(FIX, "app.log"), "fix-message-parser ");
});

test("the text is never changed: SOH, CRLF, BOM, accents, emoji", () => {
  for (const text of [FIX, FIN, "\ufeff{\r\n\"a\": \"tiếng Việt 🙂\"\r\n}", "a\tb\r\nc\r"]) {
    const { targets } = R.route(text);
    for (const t of targets) assert.equal(t.payload.text ?? t.payload.code ?? t.payload.views[0][0].t, text);
  }
});

test("a log with both kinds offers both tools, the more frequent first", () => {
  const tools = t => plain(R.route(t).targets.map(x => x.tool));
  assert.deepEqual(tools(`${FIN}\n${FIX}\n${FIX}`), ["fix-message-parser", "fin-message-workbench", "one-editor"]);
  assert.deepEqual(tools(`${FIN}\n${FIN}\n${FIX}`), ["fin-message-workbench", "fix-message-parser", "one-editor"]);
});

test("private keys, .env and HAR never go into a link; One Editor is always offered", () => {
  assert.equal(R.route("-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----").secret, true);
  assert.equal(R.route("DB_USER=a\nDB_PASS=b").secret, true);
  assert.equal(R.route("a=1", ".env.local").secret, true);
  assert.equal(R.route('{"log":{"version":"1.2","entries":[]}}').secret, true);
  const cases = [['{"private_key":"-----BEGIN PRIVATE KEY-----\\nAA"}'], ["Bag Attributes\n-----BEGIN RSA PRIVATE KEY-----\nAA"], ["db.password=x\nport=1", "prod.env"], ["DB_PASSWORD=x"], ["{}", "a.har"]];
  for (const [text, name] of cases) { const r = R.route(text, name); assert.ok(r.secret, text); assert.deepEqual(plain(r.targets.map(t => t.tool)), ["one-editor"]); }
  for (const text of ["const token = read();", "the password is needed"]) assert.ok(!R.route(text).secret, text);
  assert.ok(!R.route("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----").secret);
  for (const [, text] of RIGHT) assert.equal(R.route(text).targets.at(-1).tool, "one-editor");
});

test("every label has English", () => {
  const labels = [...RIGHT.map(r => r[1]), `${FIN}\n${FIX}`, "A=1\nB=2", "-----BEGIN PRIVATE KEY-----\nA", "-----BEGIN CERTIFICATE-----\nA", '{"log":{"entries":[]}}', "SGVsbG8gd29ybGQgSGVsbG8gd29ybGQh"].map(t => R.route(t).label);
  assert.deepEqual([...new Set(labels)].filter(l => /[^\x00-\x7f]/.test(l) && !I18n.has(l)), []);
});

test("preview shows control characters and cuts long lines; decode refuses binary and other encodings", () => {
  assert.equal(R.preview("a\x01b\n\nc\x02\nd\ne"), "a␁b\nc·\nd");
  assert.equal(R.preview("x".repeat(500)).length, 161);
  assert.equal(R.decode(new Uint8Array([0x25, 0x50, 0, 1])), null);
  assert.equal(R.decode(new Uint8Array([0xff, 0xfe, 0x41, 0])), null);
  assert.equal(R.decode(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])), "\ufeffA");
});

test("the file handoff still matches One Editor's own code", () => {
  const read = f => fs.readFileSync(path.join(ROOT, "../one-editor/js", f), "utf8");
  const db = read("providers/notes-indexeddb-provider.js"), dir = path.join(ROOT, "../one-editor/js");
  const file = fs.readdirSync(dir, { recursive: true }).find(f => String(f).endsWith("explorer-open-in-new-one-editor-window.js")), win = read(file);
  assert.ok(db.includes(`NAME = "${FileHandoff.DB}"`) && /getMeta = .*"meta"|"meta"/.test(db));
  assert.ok(db.includes(`d.createObjectStore("${FileHandoff.STORE}")`));
  assert.ok(win.includes(`KEY = "${FileHandoff.KEY}"`) && win.includes(`MAX_AGE = ${FileHandoff.MAX_AGE}`));
  assert.ok(win.includes("{ id: key, handle: node.handle, dir: !!node.dir, at: Date.now() }") && win.includes('get("open")') && win.includes("/^[\\w-]{8,64}$/"));
  assert.ok(win.includes("Array.isArray(e.handles)"), "One Editor supports multi-handle handoff");
  const dw = fs.readFileSync(path.join(ROOT, "../data-workbench/js/core/file-handoff-receiver.js"), "utf8");
  assert.ok(dw.includes(`DB = "${FileHandoff.DW_DB}"`) && dw.includes(`KEY = "${FileHandoff.KEY}"`) && dw.includes(`MAX_AGE = ${FileHandoff.MAX_AGE}`));
  const de = fs.readFileSync(path.join(ROOT, "../diagram-editor/js/ui/share-links.js"), "utf8");
  assert.ok(de.includes("p.fromSql === true") && de.includes("DbmlSql.importSql"));
});

test("route: SQL DDL → DBML, SQL INSERT / Markdown table → Convert, plain URL → One Editor", () => {
  const ddl = R.route("CREATE TABLE users (\n  id INT PRIMARY KEY,\n  name VARCHAR(50)\n);");
  assert.equal(ddl.targets[0].tool, "diagram-editor");
  assert.equal(ddl.targets[0].payload.tab, "dbml");
  assert.equal(ddl.targets[0].payload.fromSql, true);
  assert.equal(ddl.targets[1].tool, "one-editor");

  const ins = R.route("INSERT INTO users (id, name) VALUES (1, 'A'), (2, 'B');");
  assert.equal(ins.targets[0].tool, "data-workbench");
  assert.equal(ins.targets[0].payload.tab, "convert");

  const md = R.route("| id | name |\n|---|---|\n| 1 | A |");
  assert.equal(md.targets[0].tool, "data-workbench");
  assert.equal(md.targets[0].payload.tab, "convert");

  const url = R.route("https://example.com/news/2026");
  assert.equal(url.targets[0].tool, "one-editor");
  assert.ok(!url.plain && !url.targets[0].payload.run && url.hint);
});

test("routeFile classifies binary files accurately", () => {
  assert.equal(R.routeFile("report.PDF").kind, "pdf");
  assert.deepEqual([R.routeFile("book.xlsx").kind, R.routeFile("book.xlsx").dwXlsx], ["xlsx", true]);
  assert.equal(R.routeFile("legacy.xls").unsupported, true);
  assert.equal(R.routeFile("spec.docx").kind, "docx");
  assert.equal(R.routeFile("shot.png").kind, "image");
  assert.equal(R.routeFile("app.sqlite").kind, "sqlite");
  assert.equal(R.routeFile("data.zip").kind, "archive");
  assert.equal(R.routeFile("unknown.bin").kind, "file");
});

test("routeMany chooses diff, merge or multi-tab, and keeps secrets out of links", () => {
  const twoCsv = R.routeMany([{ name: "a.csv", text: "id,v\n1,10\n2,20" }, { name: "b.csv", text: "id,v\n1,10\n2,25" }]);
  assert.equal(twoCsv.targets[0].tool, "data-workbench");
  assert.equal(twoCsv.targets[0].payload.tab, "diff");
  assert.equal(twoCsv.targets[0].payload.opts["df-mode"], "table");

  const twoJson = R.routeMany([{ name: "a.json", text: '{"a":1}' }, { name: "b.json", text: '{"a":2}' }]);
  assert.equal(twoJson.targets[0].tool, "data-workbench");
  assert.equal(twoJson.targets[0].payload.tab, "diff");
  assert.equal(twoJson.targets[1].payload.compare, true);

  const twoFin = R.routeMany([{ name: "a.fin", text: FIN }, { name: "b.fin", text: FIN.replace("DEMO1", "DEMO2") }]);
  assert.equal(twoFin.targets[0].tool, "fin-message-workbench");
  assert.equal(twoFin.targets[0].payload.mode, "diff");
  assert.ok(twoFin.targets[0].payload.a && twoFin.targets[0].payload.b);

  const threeFix = R.routeMany([{ name: "g1.log", text: FIX }, { name: "g2.log", text: FIX }, { name: "g3.log", text: FIX }]);
  assert.equal(threeFix.targets[0].tool, "fix-message-parser");

  const twoCode = R.routeMany([{ name: "a.js", text: "const a = 1;" }, { name: "b.js", text: "const a = 2;" }]);
  assert.equal(twoCode.targets[0].tool, "one-editor");
  assert.equal(twoCode.targets[0].payload.compare, true);

  const withSecret = R.routeMany([{ name: ".env", text: "DB_PASS=abc" }, { name: "a.json", text: '{"a":1}' }]);
  assert.equal(withSecret.secret, true);
  assert.deepEqual(plain(withSecret.targets.map(t => t.tool)), ["one-editor"]);

  assert.match(R.routeManyFiles(["a.pdf", "b.pdf"]).label, /PDF/);
  assert.match(R.routeManyFiles(["a.png", "b.jpg"]).label, /hình ảnh/);
});

test("M1: blocks URL params, JSON keys, YAML keys and connection strings with real secrets without false positives", () => {
  const blocked = [
    "https://example.com/login?password=myRealPass",
    "https://example.com/api?page=1&passwd=abc",
    "https://example.com/api?page=1&pwd=abc",
    "https://example.com/auth?token=tok_12345",
    "https://example.com/cb#access_token=xyz987",
    "https://example.com/cb#/login?refresh_token=ref123",
    "https://example.com/api?api_key=k123",
    "https://example.com/api?apikey=k456",
    "https://example.com/api?client_secret=sec789",
    "https://example.com/api?secret=s1",
    '{"user": "demo", "password": "realPassword"}',
    '{"auth": {"api_key": "sk-demo-12345"}}',
    '{"access_token": "abc", "refresh_token": "def"}',
    '{"client_secret": "s999"}',
    "host: db.local\nport: 5432\npassword: myYamlPassword",
    "service:\n  api_key: myKey123\n  enabled: true",
    "Server=localhost;Database=app;User Id=sa;Password=MyPass123;",
    "Data Source=host;Initial Catalog=db;Pwd=secret99",
  ];
  for (const text of blocked) {
    const r = R.route(text);
    assert.equal(r.secret, true, "expected secret: " + text);
    assert.deepEqual(plain(r.targets.map(t => t.tool)), ["one-editor"], text);
  }

  const allowed = [
    "https://example.com/login?password=",
    "https://example.com/api?token=${API_TOKEN}",
    "https://example.com/api?api_key={{API_KEY}}",
    "https://example.com/api?password=****",
    "https://example.com/api?token=null",
    '{"password": "", "token": null, "api_key": "${KEY}", "secret": "{{SEC}}", "passwd": "****"}',
    "host: db.local\npassword:\ntoken: null\napi_key: ${API_KEY}\nsecret: {{SECRET}}\npasswd: ******",
    "Server=localhost;Database=app;Password=;\n",
    "Server=localhost;Database=app;Password=${DB_PWD};",
    "Server=localhost;Database=app;Pwd=****;",
    "interface Login {\n  username: string;\n  password: string;\n  token: string;\n}",
    "id,password,token,api_key\n1,demo,abc,xyz",
    '<input type="password" name="pw">',
    "openapi: 3.0.3\ninfo:\n  title: Demo\ncomponents:\n  schemas:\n    Login:\n      properties:\n        password:\n          type: string\n          example: sample-pass",
    '{"openapi":"3.0.0","info":{"title":"Demo"},"components":{"schemas":{"Login":{"properties":{"password":{"type":"string","example":"sample"}}}}}}',
    "curl -H 'Authorization: Bearer tok_demo' 'https://example.com/api?api_key=demo123'",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc",
  ];
  for (const text of allowed) {
    assert.ok(!R.route(text).secret, "unexpected secret: " + text);
  }

  const manyUrl = R.routeMany([{ name: "a.txt", text: "hello" }, { name: "b.txt", text: "https://example.com/cb#access_token=abc123" }]);
  assert.equal(manyUrl.secret, true);
  assert.deepEqual(plain(manyUrl.targets.map(t => t.tool)), ["one-editor"]);

  const manyJson = R.routeMany([{ name: "a.json", text: '{"a":1}' }, { name: "b.json", text: '{"password":"real"}' }]);
  assert.equal(manyJson.secret, true);
  assert.deepEqual(plain(manyJson.targets.map(t => t.tool)), ["one-editor"]);

  // Performance check: 1.5 MB adversarial text finishes quickly (linear regex).
  const big = '{"password":"' + "a".repeat(1.5 * 1024 * 1024) + "\n" + ';password='.repeat(1000);
  const t0 = performance.now();
  R.route(big);
  assert.ok(performance.now() - t0 < 500, "route took too long on 1.5 MB text");
});

test("N2: Markdown/Python containing CREATE TABLE is not routed as SQL DDL, while real SQL scripts are", () => {
  const md = "# Database guide\n\nExample:\n\n```sql\nCREATE TABLE users (\n  id INT PRIMARY KEY\n);\n```";
  assert.notEqual(R.route(md).label, "SQL DDL (CREATE TABLE)");
  assert.equal(R.route(md).targets[0].tool, "one-editor");

  const py = "import sqlite3\nconn = sqlite3.connect(':memory:')\nconn.execute('CREATE TABLE users (id INT)')\n";
  assert.notEqual(R.route(py).label, "SQL DDL (CREATE TABLE)");
  assert.equal(R.route(py).targets[0].tool, "one-editor");

  const mdNoFence = "Notes on schema design:\n\nCreate a table below:\nCREATE TABLE users (\n  id INT\n);";
  assert.notEqual(R.route(mdNoFence).label, "SQL DDL (CREATE TABLE)");

  const sqlWithComments = "-- migration 01\n/* create tables */\nCREATE TABLE users (\n  id INT PRIMARY KEY\n);";
  assert.equal(R.route(sqlWithComments).label, "SQL DDL (CREATE TABLE)");
  assert.equal(R.route(sqlWithComments).targets[0].tool, "diagram-editor");

  const sqlInsertFirst = "-- seed then ddl\nINSERT INTO log (msg) VALUES ('start');\nCREATE TABLE users (\n  id INT PRIMARY KEY\n);";
  assert.equal(R.route(sqlInsertFirst).label, "SQL DDL (CREATE TABLE)");
  assert.equal(R.route(sqlInsertFirst).targets[0].tool, "diagram-editor");
});
