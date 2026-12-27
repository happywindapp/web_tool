const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { LogLabels, LogSources, FixArchive, FixLog, FixDict, FixCheck, FixSession, FixChain, FixDoctor, DEMOS } =
  run("({LogLabels, LogSources, FixArchive, FixLog, FixDict, FixCheck, FixSession, FixChain, FixDoctor, DEMOS})");
const dict = FixDict.get("fix44");
const parse = text => {
  const msgs = FixLog.extract(text).items.map(it => FixCheck.analyse(it, dict));
  LogSources.attach(text, msgs);
  return msgs;
};
const label = (...texts) => LogLabels.label(texts.map((text, i) => ({ name: "dir/" + i + ".log", text })));
const merge = text => LogSources.merge(LogSources.prepare(text));
const demo = DEMOS.text("two-logs");
const lines = text => text.split("\n");
function intact(before, after) {
  assert.equal(lines(before).length, lines(after).length);
  assert.deepEqual(lines(before).sort(), lines(after).sort());
}

test("two-logs: both custom timestamps precede 52, UTC+7 and UTC interleave without loss", () => {
  const { sources } = LogSources.prepare(demo);
  assert.deepEqual(Array.from(sources, s => [s.fmt, s.zone]), [["yyyy/MM/dd HH:mm:ss.SSSSSS", 7], ["yyyyMMdd-HH:mm:ss.SSS", 0]]);
  const text = merge(demo);
  intact(demo, text);
  assert.equal(lines(text).length, 13);
  assert.equal(merge(text), text);
  assert.match(lines(text)[4], /order created/);
  assert.equal(parse(text).map(m => m.source).join(), "S1,S1,S1,S2,S1,S2,S1,S2,S2,S2");
  assert.equal(parse(lines(text).slice(2).join("\n"))[0].sourceName, "S1");
});

test("bcgd + ttdt retain all six non-FIX lines including both filenames", () => {
  const before = label(DEMOS.text("bcgd"), DEMOS.text("ttdt")), after = merge(before);
  intact(before, after);
  assert.equal(FixLog.extract(before).skipped, 6);
  assert.equal(FixLog.extract(after).skipped, 6);
  assert.equal(LogSources.prepare(before).sources[0].zone, 7);
});

test("copies are visible but excluded from totals, sequence and RTT", () => {
  const msgs = parse(merge(demo)), unique = parse(lines(DEMOS.text("order")).slice(0, 7).join("\n"));
  const stats = ms => FixSession.latencies(ms, FixChain.link(ms), dict);
  assert.equal(FixSession.diagnose(msgs).copyOf.filter(i => i >= 0).length, 3);
  assert.equal(FixSession.diagnose(msgs).events.length, 0);
  assert.deepEqual(FixSession.totals(msgs, msgs.keys(), dict), FixSession.totals(unique, unique.keys(), dict));
  assert.deepEqual(stats(msgs).stats, stats(unique).stats);
  assert.ok(stats(msgs).pairs.some(p => p.log));
});

test("single file unchanged, multiple messages use original line even without prefix", async () => {
  const m = lines(DEMOS.text("order"))[0], text = m + m + "\n\n";
  const file = { name: "dir/a.log", arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  assert.equal((await FixArchive.readFiles([file])).text, text);
  assert.equal(parse(text)[0].source, undefined);
  const multi = (await FixArchive.readFiles([file, file])).text;
  assert.ok(!multi.includes("dir/"));
  assert.equal(parse(multi).map(m => m.source).join(), "S1,S1,S2,S2");
  intact(multi, merge(multi));
});

test("untimed last, blank lines and continuations kept, stable ties across 257 sources", () => {
  const text = label("unknown\n  \n", ...Array.from({length: 256}, (_, i) => "09:00:00 " + i + "\ntrace\n09:00:00 end"));
  const result = merge(text);
  intact(text, result);
  assert.ok(result.endsWith("[S257] 09:00:00 end\n[S1] unknown\n[S1]   \n[S1] "));
  assert.ok(LogSources.prepare(text).sources[1].assumed);
});

test("manual zones survive text roundtrip, nearest date and incoming skew at 1s", () => {
  const [out, reply] = lines(DEMOS.text("order"));
  const data = LogSources.prepare(label("09:15:00.900 OUT " + out + "\n09:15:00.950 IN " + reply, "trace"));
  assert.equal(data.sources[0].zone, null);
  data.sources[0].zone = 7;
  const text = LogSources.merge(data);
  assert.match(text, /\/\/ TZ S1 = \+7/);
  assert.equal(merge(text), text);
  const msgs = parse(text);
  assert.equal(msgs[1].logUtc, Date.UTC(2026, 9, 28, 2, 15, 0, 950));
  const skew = FixDoctor.check({ msgs, dict }).findings.find(f => f.code === "clock-skew");
  assert.equal(skew.issues.length, 1);
  assert.equal(skew.issues[0].i, 1);
});

test("RTT uses a single log clock, otherwise tag 52", () => {
  const [a,b] = lines(DEMOS.text("order")).slice(2,4);
  const stats = text => { const ms = parse(text); return FixSession.latencies(ms, FixChain.link(ms), dict).stats; };
  const x = "10:00:00.000 " + a, y = "10:00:00.211 " + b;
  assert.equal(stats(label(x + "\n" + y, "trace")).avg, 211);
  assert.equal(stats(label(x,y)).avg, stats(a + "\n" + b).avg);
});

test("a FIX time quoted in a log text does not replace the log's own clock", () => {
  const [a, b] = lines(DEMOS.text("order")).slice(2, 4);
  for (const [day, fmt] of [["2026-10-28 ", "iso"], ["", "time"], ["2026/10/28 ", "yyyy/MM/dd HH:mm:ss.SSSSSS"]]) {
    const log = [day + "09:15:00.120 OUT " + a, day + "09:15:00.130 ERROR SendingTime problem 20261028-01:00:00.123",
      day + "09:15:00.140 IN " + b, day + "09:15:00.150 INFO saved", "  at 09:15:00 (trace)"].join("\n");
    const s = LogSources.prepare(label(log, "trace")).sources[0];
    assert.equal(s.fmt, fmt);
    assert.ok(s.times.slice(0, 4).every((t, i) => !i || t > s.times[i - 1]));
  }
});

test("dates inside multi-line JSON bodies and traces are not the log clock and stay with their record", () => {
  const [a, b] = lines(DEMOS.text("order")).slice(2, 4);
  const clocks = [["2026/10/28 09:15:0", "yyyy/MM/dd HH:mm:ss.SSSSSS"], ["2026-10-28 09:15:0", "iso"], ["09:15:0", "time"], ["INFO 2026/10/28 09:15:0", "yyyy/MM/dd HH:mm:ss.SSSSSS"]];
  const body = ' {\n  "createdAt": "2026-10-28T01:00:00Z",\n"updatedAt": "2026-10-28T01:00:05Z"\n}\n  at 08:00:00 (trace)';
  for (const [at, fmt] of clocks) {
    const log = [at + "0.120000 OUT " + a, at + "1.000000 INFO A" + body, at + "2.140000 IN " + b, at + "3.000000 INFO B" + body].join("\n");
    const data = LogSources.prepare(label(log, "2026-10-28 09:15:02.500 other"));
    assert.equal(data.sources[0].fmt, fmt);
    for (const s of data.sources) s.zone = 7;
    const merged = lines(LogSources.merge(data)).filter(l => /^\[S/.test(l));
    assert.deepEqual(merged.filter(l => l.startsWith("[S1]")).map(l => l.slice(5)), lines(log), at);
    assert.equal(merged.findIndex(l => l.startsWith("[S2]")), 7, at);
  }
  const indented = LogSources.prepare(label('  INFO 2026-10-28 09:15:00 a\n  INFO 2026-10-28 09:15:01 b', "x")).sources[0];
  assert.equal(indented.times.filter(Number.isFinite).length, 2);
});

test("right-aligned log levels keep their timestamps", () => {
  const log = [" INFO 2026-10-28 09:15:00 a", "ERROR 2026-10-28 09:15:01 b", " WARN 2026-10-28 09:15:02 c", "  at trace 2026-10-28 01:00:00"].join("\n");
  const source = LogSources.prepare(label(log, "x")).sources[0];
  assert.deepEqual(Array.from(source.times, Number.isFinite), [true, true, true, false]);
});

test("quoted CSV rows and any indented log level keep their timestamps", () => {
  const rows = [1, 2, 3].map(n => '"2026-10-28 09:15:0' + n + '","OUT","text"');
  const timed = text => Array.from(LogSources.prepare(label(text, "x")).sources[0].times, Number.isFinite);
  assert.deepEqual(timed(["# exported 2026-10-28 10:00:00", ...rows].join("\n")), [true, true, true, true]);
  assert.deepEqual(timed([...rows, '"2026-10-28 09:15:04","ERR","body', '2026-10-28 09:00:00 inner"'].join("\n")).slice(0, 4), [true, true, true, true]);
  const levels = ["info", "INFORMATION", "Warning", "err", "CRITICAL", "severe", "verbose"];
  assert.ok(timed(["error 2026-10-28 09:15:00 a", ...levels.map(l => " " + l + " 2026-10-28 09:15:01 b")].join("\n")).every(Boolean));
});

test("unwrapping JSON logs keeps the source label and the log time", () => {
  const json = k => JSON.stringify({ timestamp: "2026-10-28T02:15:0" + k + "Z", direction: "OUT", msg: lines(DEMOS.text("order"))[k] });
  const { text, count } = FixLog.unwrapJsonLogs(label(json(1), json(2)));
  assert.equal(count, 2);
  assert.match(lines(text)[2], /^\[S1\] 2026-10-28T02:15:01Z OUT 8=FIX/);
  assert.equal(parse(text).map(m => m.source).join(), "S1,S2");
  assert.match(FixLog.unwrapJsonLogs(json(1)).text, /^2026-10-28T02:15:01Z OUT 8=FIX/);
});

test("epoch, duplicate basenames and date rollover at UTC+7", () => {
  const message = lines(DEMOS.text("order"))[0].replace("02:14:59.900", "17:00:00.000");
  const input = LogLabels.label([
    { name: "a/day.log", text: Array(5).fill("00:00:00 OUT " + message).join("\n") },
    { name: "b/day.log", text: "1793206800000 IN " + message },
  ]);
  const data = LogSources.prepare(input);
  assert.equal(data.sources[0].zone, 7);
  assert.equal(data.sources[1].fmt, "epoch");
  const ms = parse(input);
  assert.notEqual(ms[0].sourceName, ms[5].sourceName);
  assert.equal(ms[0].logUtc, Date.UTC(2026,9,28,17));
});

test("a clock 130 seconds fast still detects UTC+7", () => {
  const fast = DEMOS.text("bcgd").replace(/^2026-10-28 [\d:.]+/gm, t =>
    new Date(Date.parse(t.replace(" ", "T") + "Z") + 130000).toISOString().slice(0, 23).replace("T", " "));
  const s = LogSources.prepare(fast).sources[0];
  assert.deepEqual([s.zone, s.skew], [7, 130000]);
});

test("timestamps past the first sample, stable continuations and fallback to 52", () => {
  const text = label("intro\n".repeat(401) + "20261028-02:15:00.000 start\ntrace", lines(DEMOS.text("order"))[0]);
  const result = merge(text);
  intact(text, result);
  assert.match(lines(result)[2], /^\[S2\]/);
  assert.match(result, /start\n\[S1\] trace$/);
});
