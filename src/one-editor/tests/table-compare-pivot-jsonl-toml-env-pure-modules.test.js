// Run: node --test src/one-editor/tests/table-compare-pivot-jsonl-toml-env-pure-modules.test.js — phase 15c: TableCmp / TableOps against SQL on the real vendored sql.js, CSV split keeping the header, JSONL, TOML (real smol-toml), .env matrix + masking.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const libs = path.join(root, "../../tools/" + "vendor");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ atob, btoa, WebAssembly, TextDecoder, TextEncoder, setTimeout, clearTimeout, Intl });
ctx.globalThis = ctx;
ctx.self = ctx;
vm.runInContext(["js/extras/sql-on-tabs-pure.js", "js/extras/table-compare-by-key-pure.js", "js/extras/table-transpose-pivot-pure.js", "js/extras/jsonl-toml-env-tools-pure.js", "js/extras/file-split-join-pure.js"].map(read).join("\n;\n")
  + "\n;Object.assign(globalThis, { SqlTabsPure, TableCmp, TableOps, JsonlTomlEnv, FileSplit });", ctx);
vm.runInContext(fs.readFileSync(path.join(libs, "sqljs-1.16.0/sql-wasm-base64.js"), "utf8") + "\n;" + fs.readFileSync(path.join(libs, "smol-toml-1.9.1/smol-toml.js"), "utf8"), ctx);
const { SqlTabsPure: S, TableCmp: C, TableOps: O, JsonlTomlEnv: J, FileSplit: F } = ctx;
const toml = ctx.OEWorkerLibs.smolToml();
const plain = v => JSON.parse(JSON.stringify(v));
let SQL = null;
async function db(tables) {
  if (!SQL) { const lib = ctx.OEWorkerLibs.sqljs(), s = atob(lib.wasm); SQL = await lib.init({ wasmBinary: Uint8Array.from(s, c => c.charCodeAt(0)) }); }
  const d = new SQL.Database();
  for (const [name, t] of Object.entries(tables)) { d.run(S.createSql(name, t.cols)); const st = d.prepare(S.insertSql(name, t.cols)); t.rows.forEach(r => st.run(r)); st.free(); }
  return d;
}
const q = (d, sql) => { const r = d.exec(sql)[0]; return r ? r.values : []; };

// Deterministic pseudo-random tables: duplicate keys both sides, empty keys, case / space noise, amounts with small float noise.
function tables(n, seed) {
  let x = seed;
  const rnd = k => { x = (x * 1103515245 + 12345) % 2147483648; return x % k; };
  const mk = side => ({ cols: ["acct", "order_id", "amount", "status"], rows: Array.from({ length: n }, () => {
    const id = rnd(n) + 1, noise = side === "R" && rnd(4) === 0;
    return [rnd(9) === 0 ? null : "A" + rnd(3), rnd(17) === 0 ? null : (noise && rnd(2) ? " ord-" : "ORD-") + id, 100 + rnd(5) + (side === "R" && rnd(3) === 0 ? 0.004 : 0), ["paid", "PAID", "open", "void"][rnd(4)]];
  }) });
  return { L: mk("L"), R: mk("R") };
}

test("TableCmp: pairs / left / right / diff = SQL JOIN on the same data (trim + ignore case + tolerance)", async () => {
  for (const [seed, o] of [[7, { trim: true, ci: true, tol: 0.01 }], [99, { trim: false, ci: false, tol: 0 }], [4242, { trim: true, ci: false, tol: 0 }]]) {
    const { L, R } = tables(400, seed), opts = C.clean({ keys: ["acct", "order_id"], cols: ["amount", "status"], ...o });
    const res = C.compare(L, R, opts), d = await db({ L, R });
    const n = c => o.ci ? `lower(${o.trim ? `trim(${c})` : c})` : o.trim ? `trim(${c})` : c, k = (t, c) => `NULLIF(${n(`CAST(${t}.${c} AS TEXT)`)}, '')`;
    const on = ["acct", "order_id"].map(c => `${k("l", c)} = ${k("r", c)}`).join(" AND ");
    const diffSql = `(abs(l.amount - r.amount) > ${opts.tol} + 1e-9 * max(1, abs(l.amount), abs(r.amount)) OR coalesce(${n("l.status")}, '') <> coalesce(${n("r.status")}, ''))`;
    const pairs = q(d, `SELECT l.rowid - 1, r.rowid - 1, ${diffSql} FROM L l JOIN R r ON ${on} ORDER BY 1, 2`);
    const mine = res.kind.map((t, i) => [res.li[i], res.ri[i], t]).filter(r => r[2] <= 1).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    assert.deepEqual(mine, pairs.map(([a, b, df]) => [a, b, df ? 1 : 0]), "seed " + seed);
    const leftOnly = q(d, `SELECT l.rowid - 1 FROM L l LEFT JOIN R r ON ${on} WHERE r.rowid IS NULL ORDER BY 1`).map(r => r[0]);
    const rightOnly = q(d, `SELECT r.rowid - 1 FROM R r LEFT JOIN L l ON ${on} WHERE l.rowid IS NULL ORDER BY 1`).map(r => r[0]);
    assert.deepEqual(res.li.filter((v, i) => res.kind[i] === 2), leftOnly);
    assert.deepEqual(res.ri.filter((v, i) => res.kind[i] === 3), rightOnly);
    const dupL = q(d, `SELECT count(*) FROM (SELECT 1 FROM L l WHERE ${k("l", "acct")} IS NOT NULL AND ${k("l", "order_id")} IS NOT NULL GROUP BY ${k("l", "acct")}, ${k("l", "order_id")} HAVING count(*) > 1)`)[0][0];
    assert.equal(res.stats.dupL, dupL);
    assert.equal(res.stats.same + res.stats.diff, pairs.length);
    d.close();
  }
});

test("TableCmp: cells, filters, CSV, defaults, bad options", () => {
  const L = S.readTable("order_id,amount,status\nORD-1,10,paid\nORD-2,20.5,open\nORD-2,20.5,open\nORD-3,30,paid\n,5,x\n", "CSV");
  const R = S.readTable("Order_ID,amount,status,channel\nord-1,10.00,PAID,web\nORD-2,21,open,app\nORD-4,40,paid,web\n", "CSV");
  assert.deepEqual(plain(C.guessKeys(L, R)), ["order_id"]);
  const o = C.clean({ keys: ["order_id"], ci: true }), r = C.compare(L, R, o);
  assert.deepEqual(plain(r.cmp), ["amount", "status"]);
  assert.deepEqual(plain(r.stats), { same: 1, diff: 2, left: 2, right: 1, pairs: 3, rowsL: 5, rowsR: 3, nullL: 1, nullR: 0, dupL: 1, dupR: 0 });
  assert.deepEqual(plain(r.dups), [{ side: "L", key: "ord-2", n: 2 }]);
  const row = C.rowAt(L, R, r, 1);
  assert.deepEqual(plain(row), { kind: "diff", key: ["ORD-2"], vals: [[20.5, 21], ["open", "open"]], diff: [0], dup: true, line: [3, 3] });
  assert.equal(C.order(r, "dup").length, 2);
  assert.deepEqual(plain(C.order(r, "right").map(i => C.rowAt(L, R, r, i).key)), [["ORD-4"]]);
  const t = C.csvTable(L, R, r, o, C.order(r, "all"));
  assert.equal(S.toCsv(t.cols, t.rows).split("\n")[0], "_status,order_id,amount (L),amount (R),status (L),status (R)");
  assert.equal(C.compare(L, R, C.clean({ keys: ["order_id"], tol: 0.5 })).stats.same, 2, "without ignore case only the ORD-2 keys match (ord-1 ≠ ORD-1)");
  assert.equal(C.compare(L, R, C.clean({ keys: ["order_id"], ci: true, tol: 0.5 })).stats.same, 3, "|20.5 − 21| ≤ 0.5");
  assert.throws(() => C.compare(L, R, C.clean({ keys: ["nope"] })), e => e.code === "missing" && e.missing[0] === "nope");
  assert.throws(() => C.compare(L, R, C.clean({})), e => e.code === "nokey");
  assert.deepEqual(plain(C.clean({ keys: "x", tol: -1, show: "evil", trim: 0, right: 5 })), { right: "", keys: [], cols: [], fill: [], trim: true, ci: false, tol: 0, show: "all" });
  assert.equal(C.clean({ keys: Array(99).fill(0).map((x, i) => "k" + i) }).keys.length, 50);
});

test("Match & Fill = SQL first match per key; unmatched rows listed", async () => {
  const L = S.readTable("order_id,amount,channel\nORD-1,10,\nORD-2,20,app\nORD-9,90,\n,5,\n", "CSV");
  const R = S.readTable("order_id,channel,paid_at\nORD-1,web,2026-11-01\nORD-2,shop,2026-11-02\nORD-1,app,2026-11-03\n", "CSV");
  const f = C.fill(L, R, C.clean({ keys: ["order_id"], fill: ["channel", "paid_at"] }));
  assert.deepEqual(plain(f.cols), ["order_id", "amount", "channel", "paid_at"]);
  const d = await db({ L, R });
  const sql = q(d, "SELECT l.order_id, l.amount, coalesce(nullif(l.channel, ''), (SELECT r.channel FROM R r WHERE r.order_id = l.order_id ORDER BY r.rowid LIMIT 1)), (SELECT r.paid_at FROM R r WHERE r.order_id = l.order_id ORDER BY r.rowid LIMIT 1) FROM L l ORDER BY l.rowid");
  assert.deepEqual(plain(f.rows), plain(sql));
  assert.deepEqual(plain(f.unmatched), [{ line: 4, key: "ORD-9" }, { line: 5, key: "" }]);
  assert.equal(f.dupR, 1);
  assert.equal(f.filled, 3, "ORD-1 channel + 2 paid_at; ORD-2 keeps app");
  assert.deepEqual(plain(C.fill(L, R, C.clean({ keys: ["order_id"] })).added), ["paid_at"], "default: the right columns the left lacks");
  d.close();
});

test("TableOps: transpose, pivot = SQL GROUP BY, unpivot, dedupe first / last", async () => {
  const t = S.readTable("desk,symbol,qty\nEQ,ACME,100\nEQ,BOLT,50\nFI,ACME,7\nEQ,ACME,25\nFI,BOLT,x\n", "CSV");
  assert.deepEqual(plain(O.transpose(t)), { cols: ["desk", "EQ", "EQ", "FI", "EQ", "FI"], rows: [["symbol", "ACME", "BOLT", "ACME", "ACME", "BOLT"], ["qty", 100, 50, 7, 25, "x"]] });
  const d = await db({ t });
  for (const agg of ["sum", "count", "avg", "min", "max"]) {
    const p = O.pivot(t, O.clean({ op: "pivot", row: "desk", col: "symbol", val: "qty", agg }));
    assert.deepEqual(plain(p.cols), ["desk", "ACME", "BOLT"]);
    const fn = agg === "count" ? "count" : agg, sql = q(d, `SELECT desk, symbol, ${fn}(qty) FROM t WHERE ${agg === "count" ? "qty IS NOT NULL" : "typeof(qty) IN ('integer', 'real')"} GROUP BY desk, symbol`);
    for (const [desk, sym, v] of sql) assert.equal(p.rows.find(r => r[0] === desk)[p.cols.indexOf(sym)], v, agg + " " + desk + " " + sym);
    if (agg !== "count") assert.equal(p.skipped, 1, "the non-number x is skipped");
  }
  assert.deepEqual(plain(O.pivot(t, O.clean({ op: "pivot", row: "desk", col: "symbol", agg: "count" })).rows), [["EQ", 2, 1], ["FI", 1, 1]], "count without a value column = rows");
  assert.throws(() => O.pivot(t, O.clean({ op: "pivot", row: "nope", col: "symbol", val: "qty" })), e => e.code === "col" && e.name === "nope");
  const u = O.unpivot(S.readTable("id,q1,q2\nA,1,2\nB,,4\n", "CSV"), O.clean({ ids: ["id"], keyName: "quarter", valName: "sales" }));
  assert.deepEqual(plain(u), { cols: ["id", "quarter", "sales"], rows: [["A", "q1", 1], ["A", "q2", 2], ["B", "q1", null], ["B", "q2", 4]] });
  const dd = S.readTable("k,v\na,1\nA ,2\nb,3\na,4\n", "CSV");
  assert.deepEqual(plain(O.dedupe(dd, O.clean({ by: ["k"], ci: true })).rows), [["a", 1], ["b", 3]]);
  assert.deepEqual(plain(O.dedupe(dd, O.clean({ by: ["k"], keep: "last" })).rows), [["A ", 2], ["b", 3], ["a", 4]], "trim on by default: 'A ' ≠ 'a' without ignore case");
  assert.equal(O.dedupe(dd, O.clean({})).dropped, 0, "whole rows: none repeat");
  assert.equal(O.toText(["a", "b"], [["x\ty", "1,2"]], "\t"), 'a\tb\n"x\ty"\t1,2\n');
  assert.deepEqual(plain(O.clean({ op: "rm -rf", agg: "eval", ids: [1, "id", "id"], keep: "x" })).op, "transpose");
  d.close();
});

test("FileSplit.csvCutter: N records per part, header copied, quoted line breaks never cut", () => {
  const rows = Array.from({ length: 23 }, (x, i) => i % 5 === 0 ? `${i},"multi\nline ""${i}"""\r` : `${i},plain ${i}\r`);
  const text = "id,note\r\n" + rows.join("\n") + "\n", u8 = new TextEncoder().encode(text);
  for (const chunk of [1, 7, 64, u8.length]) {
    const cut = F.csvCutter(10), cuts = [];
    for (let s = 0; s < u8.length; s += chunk) cuts.push(...cut.feed(u8.subarray(s, s + chunk)));
    const edges = [0, ...cuts.filter(c => c < u8.length), u8.length], dec = new TextDecoder(), head = dec.decode(u8.subarray(0, cut.header));
    assert.equal(head, "id,note\r\n");
    const parts = edges.slice(0, -1).map((a, i) => (i ? head : "") + dec.decode(u8.subarray(a, edges[i + 1])));
    assert.equal(parts.length, 3, "23 records / 10 = 3 parts (chunk " + chunk + ")");
    const back = parts.flatMap(p => S.readTable(p, "CSV").rows);
    assert.deepEqual(plain(back), plain(S.readTable(text, "CSV").rows));
    parts.forEach(p => assert.ok(S.readTable(p, "CSV").rows.length <= 10));
  }
  assert.equal(F.csvPartName("orders.csv", 1, 12), "orders-002.csv");
  assert.equal(F.csvPartName("data", 0, 1000), "data-0001");
});

test("JSONL: detect, per-line errors with line:col, ⇄ array, → CSV", () => {
  const text = '{"id":1,"sym":"ACME"}\n{"id":2, "sym":"BOLT" }\n\n{"id":3,"sym":}\n[1,2]\n{"id":4,"tags":["x"]}\n';
  assert.equal(J.isJsonl(text), true);
  assert.equal(J.isJsonl('{\n  "a": 1\n}\n'), false);
  assert.equal(J.isJsonl('[{"a":1},\n{"b":2}]'), false);
  const r = J.jsonl(text, J.cleanJsonl({}), S.readTable, S.toCsv);
  assert.equal(r.mode, "lines");
  assert.equal(r.text, '{"id":1,"sym":"ACME"}\n{"id":2,"sym":"BOLT"}\n{"id":3,"sym":}\n[1,2]\n{"id":4,"tags":["x"]}\n');
  assert.deepEqual(plain(r.errors.map(e => [e.line, e.col])), [[4, 15]]);
  const a = J.jsonl(text, { mode: "array" }, S.readTable, S.toCsv);
  assert.equal(JSON.parse(a.text).length, 4);
  const c = J.jsonl(text, { mode: "csv" }, S.readTable, S.toCsv);
  assert.equal(c.text, 'id,sym,tags\n1,ACME,\n2,BOLT,\n4,,"[""x""]"\n');
  assert.deepEqual(plain(c.errors.map(e => [e.line, e.msg === "not an object"])), [[4, false], [5, true]]);
  const back = J.jsonl(a.text, J.cleanJsonl({}), S.readTable, S.toCsv);
  assert.equal(back.mode, "from-array");
  assert.equal(back.text.split("\n").length - 1, 4);
  assert.match(J.jsonl(text, { mode: "pretty" }, S.readTable, S.toCsv).text, /^\{\n {2}"id": 1,/);
  assert.throws(() => J.jsonl('[1,\n2,]', { mode: "from-array" }), e => e.code === "json" && e.line === 2);
  assert.equal(J.cleanJsonl({ mode: "x" }).mode, "auto");
});

test("TOML ⇄ JSON on the real smol-toml: dates, round trip, errors with line:col, null", () => {
  const src = 'title = "Gateway (fake)"\n[server]\nport = 9443\nhosts = ["a", "b"]\nstarted = 2026-11-20T09:15:02Z\nday = 2026-11-20\n\n[[limits]]\nname = "orders"\nrate = 200.5\n';
  const json = JSON.parse(J.tomlToJson(src, toml));
  assert.deepEqual(json, { title: "Gateway (fake)", server: { port: 9443, hosts: ["a", "b"], started: "2026-11-20T09:15:02.000Z", day: "2026-11-20" }, limits: [{ name: "orders", rate: 200.5 }] });
  const back = J.jsonToToml(JSON.stringify(json), toml);
  assert.deepEqual(plain(toml.parse(back)), json, "dates come back as strings — JSON has no date type");
  assert.throws(() => J.tomlToJson('a = 1\nb = "x\nc = 2\n', toml), e => e.code === "toml" && e.line === 2 && e.col > 0);
  assert.throws(() => J.jsonToToml('{"a":{"b":[1,null]}}', toml), e => e.code === "null" && e.message === "a.b[1]");
  assert.throws(() => J.jsonToToml("[1]", toml), e => e.code === "object");
  assert.throws(() => J.jsonToToml('{"a":\n}', toml), e => e.code === "json" && e.line === 2);
});

test(".env: parse, matrix, masked Markdown and link texts never hold a value", () => {
  const dev = '# dev\nexport DB_HOST=localhost\nDB_PASS="s3cr3t # not a comment"\nAPI_KEY=dev-key-123 # inline\nDEBUG=true\nEMPTY=\nDB_HOST=127.0.0.1\nbad line\n';
  const prod = "DB_HOST=db.internal\nDB_PASS='s3cr3t # not a comment'\nAPI_KEY=prod-key-999\nEMPTY=\nTIMEOUT=30\n";
  const p = J.parseEnv(dev);
  assert.equal(p.vars.get("DB_PASS").value, "s3cr3t # not a comment");
  assert.equal(p.vars.get("API_KEY").value, "dev-key-123");
  assert.equal(p.vars.get("DB_HOST").value, "127.0.0.1");
  assert.deepEqual(plain(p.dup), [{ key: "DB_HOST", line: 7 }]);
  assert.deepEqual(plain(p.bad), [8]);
  assert.equal(J.parseEnv('A="x\\ny"\nB = v\nC: w\n').vars.get("A").value, "x\ny");
  const files = [{ name: ".env", text: dev }, { name: ".env.production", text: prod }], m = J.envMatrix(files);
  assert.deepEqual(plain(m.keys.map(k => [k.key, k.status])), [["DB_HOST", "diff"], ["DB_PASS", "same"], ["API_KEY", "diff"], ["DEBUG", "missing"], ["EMPTY", "same"], ["TIMEOUT", "missing"]]);
  assert.deepEqual(plain(m.stats), { same: 2, diff: 2, missing: 2 });
  const L = { key: "Key", status: "Status", absent: "—", empty: "(empty)", same: "same", diff: "diff", missing: "missing" };
  const md = J.envMarkdown(m, false, L);
  for (const secret of ["s3cr3t", "dev-key", "prod-key", "localhost", "127.0.0.1", "db.internal", "true", "30"]) assert.ok(!md.includes(secret), "masked markdown leaks " + secret);
  assert.match(md, /\| API_KEY \| •••• A \| •••• B \| diff \|/);
  assert.match(J.envMarkdown(m, true, L), /`prod-key-999`/);
  assert.equal(J.envMarkdown(m, false, L, "changed").split("\n").length, 2 + 4 + 1);
  const masked = J.maskEnvTexts(files), all = JSON.stringify(masked);
  for (const secret of ["s3cr3t", "dev-key", "prod-key", "localhost", "127.0.0.1", "db.internal", "true", "30", "# dev"]) assert.ok(!all.includes(secret), "masked link text leaks " + secret);
  assert.deepEqual(plain(J.envMatrix(masked).keys.map(k => k.status)), plain(m.keys.map(k => k.status)), "same comparison on the masked texts");
  assert.ok(J.isEnvName(".env.local") && J.isEnvName("config/prod.env") && J.isEnvName(".env ⇢ So sánh") && !J.isEnvName("env.json"));
});
