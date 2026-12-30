// Run: node --test src/one-editor/tests/log-trace-latency-pure.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const { LogTrace: L, LogPattern: LP, LogMerge: P } = new Function(["js/log/log-merge-timeline-pure.js", "js/log/log-pattern-cluster-pure.js", "js/log/log-trace-latency-pure.js"].map(read).join("\n") + "\nreturn { LogTrace, LogPattern, LogMerge };")();
const at = ms => new Date(Date.UTC(2026, 11, 24, 9, 0) + ms).toISOString().replace("T", " ").replace("Z", "");
const run = (texts, cfg = {}, src = {}) => L.analyse([].concat(texts).map((text, i) => ({ name: "s" + i, text, fmt: "", off: 0, ...src[i] })), { ...L.DEF, ...cfg });
const line = (ms, t) => at(ms) + " " + t, st = s => s.calls.map(c => c.st), all = (s, o) => L.traces(s, { filter: "all", sort: "time", n: 1e6, ...o });

test("percentiles by nearest rank: 1–100 ms, a negative pair and a missing response stay out; n = 0 is no value", () => {
  const l = [];
  for (let i = 1; i <= 100; i++) l.push(line(i * 1000, `INFO traceId=t${i} requestId=r${i} start`), line(i * 1000 + i, `INFO traceId=t${i} requestId=r${i} completed`));
  let a = run(l.join("\n")).stats.all;
  assert.deepEqual([a.n, a.p50, a.p95, a.p99, a.max], [100, 50, 95, 99, 100]);
  l.push(line(200000, "INFO traceId=x requestId=x1 start"), line(199990, "INFO traceId=x requestId=x1 completed"), line(300000, "INFO traceId=y requestId=y1 start"));
  const s = run(l.join("\n"));
  a = s.stats.all;
  assert.deepEqual([a.n, a.p50, a.p95, a.p99, a.excluded, a.out.negative, a.out.noresp, s.stats.skew], [100, 50, 95, 99, 2, 1, 1, -10]);
  const none = run(line(0, "INFO hello")).stats.all;
  assert.deepEqual([none.n, none.p50, none.p99], [0, null, null]);
  assert.deepEqual([L.rank([7], 1), L.rank([1, 2], 50), L.rank([1, 2], 51)], [7, 1, 2]);
});

test("midnight, time zones, simultaneous events, stack trace lines", () => {
  const mid = run(["23:59:59.900 INFO requestId=m1 start", "00:00:00.150 INFO requestId=m1 completed"].join("\n"));
  assert.deepEqual(mid.calls.map(c => [c.st, c.d]), [["ok", 250]]);
  const tz = run(["2026-12-24T09:00:00.000Z INFO requestId=z1 start\n2026-12-24T09:00:01.000Z INFO requestId=z2 start\n2026-12-24T09:00:01.000Z INFO requestId=z2 completed", "2026-12-24T16:00:00.500+07:00 INFO requestId=z1 completed service=s0"]);
  assert.equal(tz.traces.length, 2);
  assert.deepEqual(tz.stats.all.n + "/" + tz.stats.rows.find(r => r.service === "s0").p50, "2/0");
  const err = run([line(0, "ERROR traceId=e boom"), "java.lang.Error: x", "\tat a.b(C.java:1)", line(5, "INFO traceId=e next")].join("\n")), ev = L.trace(err, 0).evs;
  assert.deepEqual([ev.length, ev[0].more, ev[0].line, ev[1].line], [2, 2, 1, 4]);
});

test("retry with one id, timeout only by its sign, repeated and unclear", () => {
  const r = (...t) => run(t.map((x, i) => line(i * 100, x)).join("\n"));
  let s = r("INFO requestId=a start", "ERROR requestId=a timed out", "WARN requestId=a retrying", "INFO requestId=a start", "INFO requestId=a completed");
  assert.deepEqual(s.calls.map(c => [c.st, c.att, c.d]), [["timeout", 1, null], ["ok", 2, 100]]);
  assert.ok(all(s, { filter: "retry" }).total === 1 && all(s, { filter: "timeout" }).total === 1);
  assert.deepEqual(st(r("INFO requestId=a start timeout=30")), ["noresp"]);
  assert.deepEqual(st(r("INFO requestId=a start", "INFO requestId=a completed", "INFO requestId=a completed")), ["ok", "dup"]);
  assert.deepEqual(st(r("INFO traceId=t start", "INFO traceId=t start", "INFO traceId=t completed", "INFO traceId=t completed")), ["unclear", "unclear"]);
  assert.deepEqual(st(r("INFO requestId=a completed")), ["orphan"]);
  assert.equal(r("INFO traceId=null requestId=- start").traces.length, 0);
});

test("fields and signs can be set; ids of a request without a trace id follow the trace it is seen with", () => {
  const s = run([line(0, 'INFO {"corr":"c-1","call":"k1"} ENTER'), line(30, "INFO call=k1 LEAVE"), line(40, "INFO call=k2 ENTER")].join("\n"), { trace: "corr", request: "call", start: "ENTER", end: "LEAVE" });
  assert.deepEqual(s.traces.map(t => [t.kind, t.id, t.ev.length]), [["trace", "c-1", 2], ["request", "k2", 1]]);
  assert.equal(s.stats.all.p50, 30);
});

test("the only error after line 21,000 and trace 201+ are counted, found and exported; not tied to pattern groups", () => {
  const l = [];
  for (let i = 0; i < 25000; i++) l.push(line(i, `INFO traceId=tr-${i % 6000} step ${i}`));
  l.push(line(25001, "ERROR traceId=tr-4321 failed"));
  const s = run(l.join("\n")), sum = L.summary(s), e = L.errors(s, { n: 200 });
  assert.deepEqual([sum.events, sum.flags.all, sum.flags.err, sum.errors], [25001, 6000, 1, 1]);
  assert.deepEqual([e.rows[0].line, e.rows[0].trace], [25001, "tr-4321"]);
  assert.equal(all(s, { sort: "problem", n: 1 }).rows[0].id, "tr-4321");
  assert.equal(all(s, { q: "tr-4321" }).total, 1);
  assert.equal(all(s, { from: 200, n: 1 }).rows[0].id, "tr-200");
  assert.equal(L.csv(s, 1e6).length, 6001);
  assert.ok(LP.analyse(P, [l.join("\n")]).list.length < 10);
});

test("SQL is tied to a trace only through an id; the report has aliases, no raw text, no parameters", () => {
  const s = run([line(0, "INFO traceId=SECRET-1 requestId=SECRET-2 start"), line(1, "DEBUG traceId=SECRET-1 exec sp_executesql N'SELECT a FROM t WHERE x=@p',N'@p int',@p=42"), line(2, "DEBUG SELECT b FROM u WHERE y=1"), line(3, "ERROR traceId=SECRET-1 requestId=SECRET-2 failed for SECRET-2"), line(9, "INFO traceId=SECRET-1 requestId=SECRET-2 completed")].join("\n"));
  const sum = L.summary(s), r = L.report(s, { top: 5 }), raw = JSON.stringify(L.report(s, { top: 5, raw: true }));
  assert.deepEqual([sum.sql, sum.looseSql], [2, 1]);
  assert.match(L.sqlText(s, 1), /sp_executesql/);
  assert.ok(!/SECRET|42|failed/.test(JSON.stringify(r)) && r.list[0].id === "TRACE_001" && r.list[0].calls[0].req === "REQUEST_001");
  assert.ok(!/SECRET/.test(raw) && /failed for REQUEST_001/.test(raw));
});

test("offset of a source moves its times; 200,000 lines stay quick", () => {
  const two = off => run([line(0, "INFO svc=pay requestId=q start"), line(-3600000 + 20, "INFO svc=pay requestId=q completed")], {}, { 1: { off } });
  assert.deepEqual([two(0), two(3600000)].map(x => x.calls.map(c => [c.st, c.d])), [[["negative", -3599980]], [["ok", 20]]]);
  const t0 = Date.now(), l = [];
  for (let i = 0; i < 100000; i++) l.push(line(i * 2, `INFO traceId=t${i >> 2} requestId=r${i} start`), line(i * 2 + 1, `INFO traceId=t${i >> 2} requestId=r${i} completed`));
  assert.equal(run(l.join("\n")).stats.all.n, 100000);
  assert.ok(Date.now() - t0 < 15000, Date.now() - t0 + " ms");
});

test("a request id used again after an answer is no retry; after a timeout it is; equal stamps in two files are 0 ms", () => {
  const r = (...t) => run(t.map((x, i) => line(i * 100, x)).join("\n")).calls.map(c => [c.st, c.att]);
  assert.deepEqual(r("INFO requestId=a start", "INFO requestId=a completed", "INFO requestId=a start", "INFO requestId=a completed"), [["ok", 1], ["ok", 1]]);
  assert.deepEqual(r("INFO requestId=a start", "ERROR requestId=a timed out", "INFO requestId=a start", "INFO requestId=a completed"), [["timeout", 1], ["ok", 2]]);
  const two = run([line(5, "INFO svc=pay requestId=q completed"), line(5, "INFO svc=pay requestId=q start")]);
  assert.deepEqual(two.calls.map(c => [c.st, c.d]), [["ok", 0]]);
});

test("report with error lines: values of an SQL line stay out; an error after event 1,000 is still listed", () => {
  const s = run([line(0, "ERROR traceId=tr-77 failed SELECT a FROM t WHERE n=@p AND b='Ann O''Neil' AND c = 4711,@p=9988"), line(1, "ERROR traceId=tr-77 duplicate Key (email)=(ann@x.test) $1 = 'zed'"), line(2, "ERROR traceId=tr-77 plain 500")].join("\n"));
  const bare = L.report(s, { top: 5, raw: true, bare: true }).list[0], ev = L.trace(s, L.traces(s, { filter: "all", sort: "problem", n: 5 }).rows[0].i, 60);
  assert.equal(bare.id, ev.id);
  assert.equal(bare.lines[0].text, ev.evs.find(e => e.lvl === 2).text);
  const l = L.report(s, { top: 5, raw: true }).list[0].lines.map(x => x.text).join("\n");
  assert.ok(!/Ann|Neil|4711|9988|x\.test|zed/.test(l) && /plain 500/.test(l) && /SELECT a FROM t/.test(l), l);
  const many = run([...Array.from({ length: 1500 }, (_, i) => line(i, "INFO traceId=t step")), line(2000, "ERROR traceId=t late")].join("\n"));
  assert.deepEqual([L.trace(many, 0).evs.length, L.trace(many, 0).evs.at(-1).line], [1001, 1501]);
});
