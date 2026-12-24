// Run: node --test src/one-editor/tests/log-pattern-cluster-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const { LogPattern: L, LogMerge: P } = new Function(read("js/log/log-merge-timeline-pure.js") + "\n" + read("js/log/log-pattern-cluster-pure.js") + "\nreturn { LogPattern, LogMerge };")();
const run = (texts, o) => L.analyse(P, [].concat(texts), o);
const tpl = s => L.show(L.mask(L.core(s)).tok);
const sum = (st, k = 0) => st.list.reduce((a, r) => a + r.n[k], 0);

test("masks uuid, ip, time, hex, number, email, quoted text; keeps words and JSON keys", () => {
  assert.equal(tpl("2026-11-20 09:30:01.105 INFO user bob@x.example.com from 10.0.0.1:8080 id=3f2504e0-4f89-11d3-9a0c-0305e82c3301"), "INFO user <*> from <*> id=<*>");
  assert.equal(tpl("took 12.5ms ptr 0xFF hash deadbeef01 name 'a b' at 2026-11-20T09:30:01Z n=-5 don't can't"), "took <*>ms ptr <*> hash <*> name <*> at <*> n=<*> don't can't");
  assert.equal(tpl('x {"a b":"v v","n":1}'), 'x {"a_b":<*>,"n":<*>}');
  assert.equal(tpl('{"ts":1,"level":"error","msg":"order 5 failed"}'), "ERROR order <*> failed");
});

test("groups lines that differ in words, not across levels or token counts", () => {
  const st = run(["2026-11-20 09:30:01 INFO user alice logged in", "2026-11-20 09:30:02 INFO user bob logged in", "2026-11-20 09:30:03 ERROR user bob logged in", "2026-11-20 09:30:04 INFO user bob logged in twice"].join("\n"));
  assert.deepEqual(st.list.map(r => [r.tpl, r.n[0], r.lvl]), [["INFO user <*> logged in", 2, 0], ["ERROR user bob logged in", 1, 2], ["INFO user bob logged in twice", 1, 0]]);
  assert.equal(st.list[0].line[0], 1);
  assert.ok(run("aa bb cc dd\naa bb xx yy", { th: 0.9 }).list.length === 2 && run("aa bb cc dd\naa bb xx yy", { th: 0.5 }).list.length === 1);
});

test("stack trace belongs to its line; rows give source lines", () => {
  const st = run("2026-11-20 09:30:01 ERROR failed id=1\n  at a.b(C.java:1)\n  at d\n2026-11-20 09:30:02 ERROR failed id=2\n");
  assert.equal(st.list.length, 1);
  assert.deepEqual(L.rowsOf(st, st.list[0].id, 0, 0, 10).rows.map(r => [r.line, r.more]), [[1, 2], [4, 0]]);
  assert.deepEqual(L.rowsOf(st, st.list[0].id, 0, 1, 10), { total: 2, rows: [{ line: 4, more: 0, lvl: 2, text: "2026-11-20 09:30:02 ERROR failed id=2" }] });
});

test("no times: each line is an entry, indented and blank lines are not", () => {
  const st = run("start 1\n\nboom ERROR x\n   at y\nCaused by: z\nstart 2");
  assert.deepEqual([sum(st), st.srcs[0].timed, st.list.find(r => r.lvl === 2).n[0]], [3, false, 1]);
  assert.equal(sum(run("  a 1\n  b 2")), 2);
  assert.equal(run("").list.length, 0);
});

test("top values per <*>, for merged words and masked parts of a token", () => {
  const st = run("job alice took 5ms ok\njob bob took 7ms ok\njob bob took 5ms ok");
  assert.equal(st.list[0].tpl, "job <*> took <*>ms ok");
  assert.deepEqual(L.valuesOf(st, st.list[0].id).map(s => s.top), [[["bob", 2], ["alice", 1]], [["5", 2], ["7", 1]]]);
  const lit = run("a <*> 5\na <*> 6");
  assert.deepEqual(L.valuesOf(lit, lit.list[0].id).map(s => s.top.length), [2]);
});

test("a varying word keeps its key= or /path/ prefix", () => {
  const st = run("GET /api/quotes/ACME sym=ACME ok\nGET /api/quotes/GLOBX sym=GLOBX ok\nGET /api/quotes/INIT sym=INIT ok");
  assert.equal(st.list[0].tpl, "GET /api/quotes/<*> sym=<*> ok");
  assert.deepEqual(L.valuesOf(st, st.list[0].id)[1].top.map(x => x[0]).sort(), ["ACME", "GLOBX", "INIT"]);
  assert.equal(run("GET /api/a/1 x\nGET /api/b/2 x\nGET /web/c x").list[0].tpl, "GET /<*> x");
});

test("compare: planted error is new, missing is gone, share changes scale with log size", () => {
  const line = (i, m) => `2026-11-20 09:${String(i % 60).padStart(2, "0")}:01 ${m}`, rep = (n, m) => Array.from({ length: n }, (_, i) => line(i, m.replace("#", i)));
  const base = [...rep(100, "INFO tick #"), ...rep(100, "INFO cache miss key #"), ...rep(5, "WARN old thing #")].join("\n");
  const now = [...rep(200, "INFO tick #"), ...rep(800, "INFO cache miss key #"), line(1, "ERROR brand new failure 7")].join("\n");
  const st = run([now, base]), kind = Object.fromEntries(st.list.map(r => [r.tpl, r.kind]));
  assert.deepEqual(kind, { "INFO tick <*>": "down", "INFO cache miss key <*>": "up", "ERROR brand new failure <*>": "new", "WARN old thing <*>": "gone" });
  assert.deepEqual([sum(st, 0), sum(st, 1)], [1001, 205]);
  assert.equal(run([base + "\n" + base, base]).list.every(r => r.kind === "same"), true);
  assert.equal(L.change(1, 3, 1000, 1000).kind, "same");
});

test("over the cap: the smallest go to other, errors survive, the sum holds", () => {
  const word = i => String.fromCharCode(97 + i % 26) + String.fromCharCode(97 + (i / 26 | 0) % 26) + "x";
  const text = [...Array.from({ length: 300 }, (_, i) => `${word(i)} only${word(i)}`), "zz ERROR once", "tick 1", "tick 2"].join("\n");
  const st = run(text, { keep: 50 });
  assert.equal(st.list.length, 51);
  assert.equal(sum(st), 303);
  assert.ok(st.list.some(r => r.lvl === 2) && st.list.at(-1).id === -1 && st.other === st.list.at(-1).merged);
  assert.equal(L.rowsOf(st, -1, 0, 0, 5).total, st.list.at(-1).n[0]);
});

test("200,000 varied lines under 5 s, sum of counts = entries", () => {
  const W = ["alpha", "beta", "gamma", "delta", "eps", "zeta", "eta", "theta"], M = ["INFO order ORD-# accepted acct=# qty=#", "DEBUG GET /api/orders/# took #ms by @", "WARN retry # for @ after #ms", "ERROR timeout calling @ (id=#)", "INFO cache @ refreshed with # rows in # ms"];
  const lines = Array.from({ length: 200000 }, (_, i) => `2026-11-20 ${String(i / 10000 | 0).padStart(2, "0")}:${String((i / 170 | 0) % 60).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.${String(i % 1000).padStart(3, "0")} [w-${i % 16}] ` + M[i % 5].replace(/#/g, () => (i * 7919) % 100003).replace(/@/g, W[i * 31 % 8]));
  const t = performance.now(), st = run(lines.join("\n")), ms = performance.now() - t;
  assert.equal(sum(st), 200000);
  assert.ok(st.list.length <= 10 && ms < 5000, st.list.length + " patterns, " + ms + " ms");
  console.log("200k varied: " + Math.round(ms) + " ms, " + st.list.length + " patterns");
});

test("worst case (200,000 lines of random words) and hostile lines stay fast", () => {
  let x = 1;
  const r = () => (x = x * 48271 % 2147483647), w = () => (r() + 1e9).toString(36).replace(/\d/g, "q");
  const lines = Array.from({ length: 200000 }, () => "INFO " + w() + " " + w() + " " + w() + " " + w() + " " + w());
  const t = performance.now(), st = run(lines.join("\n")), ms = performance.now() - t;
  assert.equal(sum(st), 200000);
  console.log("200k random: " + Math.round(ms) + " ms, " + st.list.length + " rows");
  assert.ok(ms < 15000, ms + " ms");
  for (const bad of ['"\\'.repeat(1000), '"' + "\\\"".repeat(1000), "'".repeat(2000), "a@".repeat(1000), "a.".repeat(1000) + "@", "1.".repeat(1000), "0".repeat(2000) + "g", "a".repeat(2000), "{" + '"a":'.repeat(500)]) {
    const t1 = performance.now();
    run(Array.from({ length: 200 }, () => bad).join("\n"));
    assert.ok(performance.now() - t1 < 1500, bad.slice(0, 10) + " " + (performance.now() - t1));
  }
});

test("review: level of JSON log lines (lowercase, pino numbers); a late ERROR is not lost in a log of random words", () => {
  const st = run('{"level":"error","msg":"order 1 failed"}\n{"level":50,"msg":"boom"}\n{"level":"warning","msg":"slow"}\n{"level":"info","msg":"ok"}\n');
  assert.deepEqual(st.srcs[0].lvl.map(Number), [2, 2, 1, 0]);
  const word = i => (i * 7919 % 1e6).toString(36).replace(/\d/g, "x") + "q" + String.fromCharCode(97 + i % 26, 97 + (i / 26 | 0) % 26, 97 + (i / 676 | 0) % 26, 97 + (i / 17576 | 0));
  const big = run(Array.from({ length: 40000 }, (_, i) => [word(i), word(i + 3), word(i + 9), word(i + 11)].join(" ")).join("\n") + "\n" + "ERROR payment gateway refused connection\n".repeat(50));
  assert.ok(big.refused > 0);
  assert.equal(big.list.find(r => r.lvl === 2)?.n[0], 50);
});
