// Run: node --test src/one-editor/tests/big-log-scan-cut-pure.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const { Scan, Cut, LineFilter, LogMerge } = new Function("T", ["js/log/big-log-chunk-pure.js", "js/log/big-log-scan-pure.js", "js/log/log-merge-timeline-pure.js", "js/log/log-cut-pure.js", "js/log/line-filter-to-output.js"].map(read).join("\n")
  + "\nreturn { Scan: BigLogScan, Cut: LogCut, LineFilter, LogMerge };")(s => s);
const S = o => ({ q: "", regex: false, cs: false, invert: false, ctx: 0, ...o });
const LIMIT = { rows: 1e9, maxLines: 200000, maxChars: 20 << 20 };
async function scan(file, sink, o) { const job = Scan.create(file, sink, o); for (let n = 0; ; n++) { const r = await Scan.step(job, 0); assert.ok(!r.changed && n < 1e5, r.msg); if (r.done) return { ...sink.done(), total: job.lines, job }; } }
const filter = (file, s, o) => scan(file, Scan.filterSink(LineFilter.matcher(s), { ...LIMIT, ...s, ...o }), o);
const joined = r => r.rows.map(x => x.gap ? "--" : x.t).join("\n") + (r.rows.length ? "\n" : "");
const same = async (text, s, o) => {
  const old = LineFilter.filter(text.replace(/\r\n?/g, "\n"), s), now = await filter(new Blob([text]), s, o);
  assert.deepEqual([now.hits, now.total], [old.hits, old.total]);
  assert.deepEqual(now.rows, old.rows);
  assert.equal(now.text, joined(old));
};

test("same rows, count and text as the filter of a normal tab", async () => {
  const text = Array.from({ length: 5000 }, (_, i) => (i % 37 ? "INFO " : "ERROR ") + "dòng " + i + (i % 900 ? "" : " " + "x".repeat(3000))).join("\r\n");
  for (const block of [64, 1000, 4096, 1 << 22]) for (const tail of ["", "\r\n", "\n\n"])
    for (const s of [S({ q: "ERROR" }), S({ q: "error|dòng 1\\d\\b", regex: true, ctx: 2 }), S({ q: "ERROR", cs: true, ctx: 50 }), S({ q: "info", invert: true, ctx: 3 }), S({}), S({ q: "nothing" })]) await same(text + tail, s, { block });
  await same("one\rtwo\rERROR three\r\nfour\n\nERROR", S({ q: "ERROR", ctx: 1 }), { block: 5 });
  await same("\n", S({}), {});
});

test("740,000 lines, one ERROR every 997: 743, also over block ends, first line and an unfinished last line", async () => {
  const parts = [];
  for (let i = 0; i < 740000;) { const l = []; for (let k = 0; k < 20000 && i < 740000; k++, i++) l.push((i % 997 ? "INFO " : "ERROR") + " " + i + " order accepted qty=100 price=25.40 account=DEMO-001 trace=" + (i * 7919 % 1e6)); parts.push(l.join("\n") + (i < 740000 ? "\n" : "")); }
  const file = new Blob([parts.join("")]), r = await filter(file, S({ q: "ERROR", cs: true }), { rows: 5000 });
  assert.deepEqual([r.hits, r.total, r.rows.length, r.rows[0].n, r.rows[742].n], [743, 740000, 743, 1, 742 * 997 + 1]);
  const { marks } = r.job;
  for (let k = 0; k < marks.length; k += 2) if (k) { const b = Buffer.from(await file.slice(marks[k] - 1, marks[k] + 40).arrayBuffer()).toString(); assert.match(b, new RegExp("^\\n\\S+ +" + (marks[k + 1] - 1) + " ")); }
  assert.ok(marks.length / 2 > 40);
  const edge = "a".repeat((4 << 20) - 3) + "\nERROR over the edge\nERROR last";
  assert.deepEqual((await filter(new Blob(["ERROR first\n", edge]), S({ q: "ERROR" }))).rows.map(x => [x.n, x.t]), [[1, "ERROR first"], [3, "ERROR over the edge"], [4, "ERROR last"]]);
});

test("UTF-16 LE / BE and a code page", async () => {
  const text = "\uFEFFERROR một\r\nINFO hai Ċ ਊ\r\nERROR ba", le = Buffer.from(text, "utf16le"), be = Buffer.from(le).swap16();
  for (const [b, enc] of [[le, "utf-16le"], [be, "utf-16be"]]) for (const block of [8, 1 << 20]) {
    const r = await filter(new Blob([b]), S({ q: "ERROR" }), { enc, block });
    assert.deepEqual([r.total, r.rows.map(x => x.t), r.job.crlf], [3, ["ERROR một", "ERROR ba"], true]);
  }
  assert.deepEqual((await filter(new Blob([Buffer.from([0x45, 0xe9, 10, 0x46])]), S({ q: "é" }), { enc: "windows-1252" })).rows.map(x => x.t), ["Eé"]);
});

test("limits: keeps the first lines, still counts everything; take() hands over the text of a full save", async () => {
  const file = new Blob(["x\n".repeat(5000)]);
  const r = await filter(file, S({ q: "x" }), { maxLines: 100, rows: 10 });
  assert.deepEqual([r.hits, r.total, r.kept, r.full, r.rows.length, r.text.length], [5000, 5000, 100, true, 10, 200]);
  const sink = Scan.filterSink(() => true, { all: true, rows: 0 }), job = Scan.create(file, sink, { block: 1000 });
  let out = "", n = 0;
  for (let s; !s?.done; n++) { s = await Scan.step(job, 1e6, { max: 1500 }); assert.ok(sink.size <= 2500); out += sink.take(); }
  assert.ok(n > 3 && out === "x\n".repeat(5000));
});

test("a line over 16 MB is cut, its number is not lost", async () => {
  const r = await filter(new Blob(["a\n", "b".repeat(17 << 20), "\nERROR\n"]), S({ q: "ERROR" }));
  assert.deepEqual([r.rows[0].n, r.total, r.job.long], [3, 3, 1]);
});

test("file written to during the scan: goes on when it only grew, refuses another content", async () => {
  const text = Array.from({ length: 3000 }, (_, i) => (i % 10 ? "INFO " : "ERROR ") + i).join("\n") + "\n";
  const broken = at => { const b = new Blob([text]), slice = b.slice.bind(b); b.slice = (a, z) => a >= at ? { arrayBuffer: async () => { throw new Error("NotReadable"); } } : slice(a, z); return b; };
  const go = async next => { const sink = Scan.filterSink(LineFilter.matcher(S({ q: "ERROR" })), LIMIT), job = Scan.create(broken(9000), sink, { block: 1000 }); let r = await Scan.step(job, 1e6); assert.ok(r.changed && r.pos > 5000 && !r.done); const ok = await Scan.resume(job, new Blob([next])); if (ok) r = await Scan.step(job, 1e6); return { ok, r, hits: sink.hits, lines: job.lines }; };
  const grown = await go(text + "ERROR new\n");
  assert.deepEqual([grown.ok, grown.r.done, grown.hits, grown.lines], [true, true, 300, 3000]);
  assert.equal((await go("other" + text)).ok, false);
  assert.equal((await go(text.slice(0, 10000))).ok, false);
});

// ---------- cut by time ----------
const iso = ms => new Date(ms).toISOString().slice(0, 23).replace("T", " "), T0 = Date.UTC(2026, 10, 20, 9, 0, 0);
async function cut(file, from, to, { small = 0, enc = "utf-8", ...o } = {}) {
  const src = { file, enc }, i = await Cut.info(src), a = Cut.parse(from, i, i.first), b = Cut.parse(to, i, i.dateless ? 0 : a, true), p = await Cut.plan(src, i, a, b, small);
  return { i, p, ...await scan(file, Cut.sink(i, a, b, { max: 50 << 20, ...o, from: p.from }), { enc, from: p.from, to: p.to }) };
}

test("cuts exactly the range out of a sorted log, reading only a small part", async () => {
  const rows = Array.from({ length: 200000 }, (_, i) => iso(T0 + i * 100) + (i % 5000 === 7 ? " ERROR boom\n    at demo.A(A.java:1)\n    at demo.B(B.java:2)" : " INFO tick " + i));
  [rows[60010], rows[60020]] = [rows[60020], rows[60010]];
  const file = new Blob([rows.join("\n")]), r = await cut(file, "10:40:00", "2026-11-20 10:45:00");
  const want = LineFilter.filter(rows.join("\n"), S({})).rows.map(x => x.t).join("\n").split(/\n(?=2026)/).filter(e => e >= "2026-11-20 10:40:00" && e < "2026-11-20 10:45:01").join("\n") + "\n";
  assert.equal(r.i.order, "sorted");
  assert.equal(r.text, want);
  assert.ok(r.p.to - r.p.from < file.size / 5 && Math.abs(r.p.est - want.length) < 200000, JSON.stringify(r.p));
  assert.match(r.text, /ERROR boom\n {4}at demo\.A/);
  assert.equal((await cut(file, "10:40:00", "10:45:00", { small: 1e9 })).text, want);
  const swap = await cut(file, "10:40:01", "10:40:01.999");
  assert.equal(swap.events, 10);
  assert.deepEqual([(await cut(file, "2026-11-20 08:00", "2026-11-20 08:30")).events, (await cut(file, "2026-11-21 08:00", "2026-11-22 08:30")).events], [0, 0]);
  assert.equal((await cut(file, "09:00:00", "23:00:00", { max: 1000 })).full, true);
});

test("a long untimed body at the end of the range is kept whole; late lines need the whole file", async () => {
  const body = Array.from({ length: 4000 }, (_, k) => "  <row k=\"" + k + "\">" + "v".repeat(60) + "</row>").join("\n"), rows = Array.from({ length: 60 }, (_, i) => iso(T0 + i * 300000) + " dump " + i + "\n" + body);
  const file = new Blob([rows.join("\n") + "\n"]), all = { small: 1e9 };
  for (const [a, b] of [["10:00:00", "10:50:00"], ["09:00:00", "09:00:00"], ["2026-11-20 13:30:00", "2026-11-20 13:55:00"]]) { const r = await cut(file, a, b), w = await cut(file, a, b, all); assert.ok(r.events && r.text === w.text, a); }
  const late = Array.from({ length: 20000 }, (_, i) => iso(T0 + i * 1000 - (i > 15010 && i < 15051 ? 3600000 : 0)) + " L" + i).join("\n"), src = { file: new Blob([late]), enc: "utf-8" }, i = await Cut.info(src);
  const p = await Cut.plan(src, i, T0, T0, 0, true);
  assert.deepEqual([i.order, p.from, p.to, p.est], ["sorted", 0, src.file.size, null]);
});

test("over 2 GB: offsets stay right (virtual file)", async () => {
  const LINE = 100, size = 45e8, at = n => (iso(T0 + n * 10) + " INFO n" + n).padEnd(LINE - 1) + "\n";
  const file = { size, slice: (a, z) => ({ arrayBuffer: async () => { assert.ok(a >= 0 && z - a < 40 << 20, a + "-" + z); z = Math.min(z, size); let s = ""; const f = Math.floor(a / LINE); for (let n = f; n * LINE < z; n++) s += at(n); return new TextEncoder().encode(s).slice(a - f * LINE, z - f * LINE).buffer; } }) };
  const r = await cut(file, "2026-11-25 09:00:00", "2026-11-25 09:00:05");
  assert.deepEqual([r.i.order, r.events, r.text.slice(0, 19)], ["sorted", 600, "2026-11-25 09:00:00"]);
  assert.ok(r.p.from > 2 ** 32);
});

test("a date inside a SQL or JSON text under an event does not end the event", async () => {
  const sql = "2026-11-20 10:00:00 DEBUG SELECT *\n  FROM t\n  WHERE created_at >= '2026-01-01 00:00:00'\nAND closed_at < '2026-01-01 00:00:00'\n  ORDER BY id\n", r = await cut(new Blob([sql + "2026-11-20 10:00:05 INFO done\n[pod-with-a-long-name] 2026-11-20 10:00:06 INFO x\n"]), "10:00:00", "10:00:01");
  assert.deepEqual([r.i.order, r.text], ["sorted", sql]);
  const pod = await cut(new Blob([sql + "[pod-with-a-long-name] 2026-11-20 10:00:06 INFO x\n"]), "10:00:06", "10:00:06");
  assert.equal(pod.events, 1);
  const json = '{"time":"2026-11-20 10:00:00","at":"2020-01-01 00:00:00"}\n{"time":"2026-11-20 10:00:09"}\n';
  assert.equal((await cut(new Blob([json]), "10:00:09", "10:00:09")).events, 1);
});

test("out of order file and a time-only log over midnight are read from start to end", async () => {
  const a = Array.from({ length: 4000 }, (_, i) => iso(T0 + i * 1000) + " A" + i), b = Array.from({ length: 4000 }, (_, i) => iso(T0 + i * 1000) + " B" + i);
  const r = await cut(new Blob([a.concat(b).join("\n")]), "09:10:00", "09:10:01");
  assert.deepEqual([r.i.order, r.p.est, r.events, r.text.match(/[AB]\d+/g)], ["unsorted", null, 4, ["A600", "A601", "B600", "B601"]]);
  const night = Array.from({ length: 6000 }, (_, i) => iso(Date.UTC(2026, 10, 20, 23, 30) + i * 1000).slice(11, 19) + " n" + i);
  const n = await cut(new Blob([night.join("\n")]), "23:59:59", "00:00:01");
  assert.deepEqual([n.i.order, n.i.dateless, n.text.match(/n\d+/g)], ["midnight", true, ["n1799", "n1800", "n1801"]]);
});

test("zones, other formats, UTF-16, header lines, no time", async () => {
  const z = "2026-11-20T09:00:00+07:00 a\n2026-11-20T02:00:05Z b\n2026-11-20T09:00:10+07:00 c\n", r = await cut(new Blob([z]), "09:00:04", "09:00:06");
  assert.deepEqual([r.text, Cut.show(r.i.first, r.i)], ["2026-11-20T02:00:05Z b\n", "2026-11-20 09:00:00"]);
  assert.equal((await cut(new Blob([z]), "2026-11-20 02:00:10Z", "2026-11-20 02:00:10Z")).text.slice(-2), "c\n");
  const d = await cut(new Blob(["build 1\n20/11/2026 09:00:00 x\n21/11/2026 09:00:00 y\n"]), "20/11/2026 00:00", "20/11/2026 23:59:59");
  assert.deepEqual([d.text, Cut.show(d.i.last, d.i)], ["build 1\n20/11/2026 09:00:00 x\n", "21/11/2026 09:00:00"]);
  const f = await cut(new Blob(["8=FIX.4.4|52=20261120-02:30:01.220|x\n8=FIX.4.4|52=20261120-02:31:01|y"]), "20261120-02:31:00", "02:32");
  assert.deepEqual([f.events, Cut.show(f.i.first, f.i)], [1, "20261120-02:30:01"]);
  const e = await cut(new Blob([T0 + " a\n" + (T0 + 5000) + " b\n"]), String(T0 + 5000), "09:00:06");
  assert.equal(e.text, T0 + 5000 + " b\n");
  const w = await cut(new Blob([Buffer.from("\uFEFF" + Array.from({ length: 9000 }, (_, i) => iso(T0 + i * 1000) + " đ" + i).join("\r\n"), "utf16le")]), "10:00:00", "10:00:01", { enc: "utf-16le" });
  assert.deepEqual([w.i.order, w.text], ["sorted", "2026-11-20 10:00:00.000 đ3600\n2026-11-20 10:00:01.000 đ3601\n"]);
  assert.equal(await Cut.info({ file: new Blob(["no time here\nat all\n"]), enc: "utf-8" }), null);
  for (const bad of ["", "abc", "25:00", "2026-02-31 10:00", "10"]) assert.ok(isNaN(Cut.parse(bad, r.i, T0)), bad);
});
