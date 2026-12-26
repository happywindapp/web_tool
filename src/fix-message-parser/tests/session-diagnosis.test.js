const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixLog, FixDict, FixCheck, FixSession, FixDoctor, FixChain, DEMOS } =
  run("({ FixLog, FixDict, FixCheck, FixSession, FixDoctor, FixChain, DEMOS })");
const card = run("FixDoctorCard", "session-diagnosis-card");

function input(text, venue = false) {
  const dict = FixDict.get(venue ? "venue" : "fix44");
  const msgs = FixLog.extract(text).items.map(it => FixCheck.analyse(it, dict));
  const { copyOf, events } = FixSession.diagnose(msgs);
  return { msgs, dict, copyOf, events, latency: FixSession.latencies(msgs, FixChain.link(msgs), dict, copyOf) };
}
const line = (t, type, extra = "", reverse = false, seq = t + 1) =>
  "35=" + type + "|49=" + (reverse ? "EXCH|56=FIRM" : "FIRM|56=EXCH") +
  "|34=" + seq + "|52=20261225-" + new Date(t * 1000).toISOString().slice(11, 23) + "|" + extra;
const check = (...lines) => FixDoctor.check(input(lines.join("\n")));
const codes = (...lines) => Array.from(check(...lines).findings, x => x.code);

test("five valid logs and incomplete heartbeat coverage", () => {
  for (const k of ["bcgd", "bcgd-day", "ttdt", "order", "algo"]) {
    const r = FixDoctor.check(input(DEMOS.text(k), !["order", "algo"].includes(k)));
    assert.equal(r.findings.length, 0, k);
    if (k === "bcgd") assert.match(card.markdown(r).join("\n"), /Không kiểm im lặng.*heartbeat/);
  }
});
test("incident demo, including duplicate log, groups repeated Logout and marks minute 12", () => {
  const data = input((DEMOS.text("session-bad") + "\n").repeat(2));
  const result = FixDoctor.check(data), f = result.findings;
  assert.equal(data.events.length, 0);
  assert.deepEqual(Array.from(f, x => x.code), ["silence", "test-request-open", "resend-open", "logon-loop"]);
  assert.equal(f[0].issues[0].params.seconds, 570);
  assert.match(data.msgs[f[0].i].get("52"), /00:12:00$/);
  const before = data.msgs.slice(0, f[0].i).filter(m => m.get("49") === "EXCH");
  assert.equal(before.at(-1).get("52").slice(-8), "00:02:30");
  assert.equal(f[3].issues.length, 2);
  assert.match(card.markdown(result).join("\n"), /2 lần, lần đầu ở #\d+ · Bên kia chờ 120, ta gửi 2/);
});
test("silence needs three beats, median <= 45s and gap strictly > 72s, excluding logout", () => {
  const start = [line(0, "A", "108=30"), line(1, "A", "108=30", true)];
  const beats = (...times) => times.map(t => line(t, "0"));
  assert.deepEqual(codes(...start, ...beats(30, 150)), []);
  assert.deepEqual(codes(...start, ...beats(60, 120, 240)), []);
  assert.deepEqual(codes(...start, ...beats(30, 60, 132)), []);
  assert.deepEqual(codes(...start, ...beats(45, 90, 163)), ["silence"]);
  assert.deepEqual(codes(...start, ...beats(30, 60, 90), line(91, "5"), line(500, "A", "108=30")), []);
});
test("Logout variants, single vs repeated, unknown reason preserved", () => {
  const one = line(0, "5", "58=MsgSeqNum TOO  LOW, expecting   120, received 2");
  assert.deepEqual(codes(one), ["seq-too-low"]);
  assert.deepEqual(codes(one, line(1, "5", "58=too low expecting 120 but received 2")), ["logon-loop"]);
  const r = check(line(1, "5", "58=custom reason"));
  assert.equal(r.findings.length, 0);
  assert.match(card.markdown(r).join("\n"), /custom reason/);
});
test("only reverse replies close requests, last ten seconds excluded", () => {
  const end = line(20, "0");
  for (const [type, id, reply, tags] of [["1", "112=X", "0", "112=X"], ["2", "7=4", "4", "36=7"],
    ["2", "7=4", "0", "43=Y"], ["A", "", "5", ""], ["A", "", "A", ""]]) {
    const req = line(0, type, id);
    assert.equal(check(req, end).findings.length, 1);
    assert.deepEqual(codes(req, line(3, reply, tags, true), end), []);
    assert.ok(check(req, line(3, reply, tags), end).findings.length);
    assert.deepEqual(codes(line(11, type, id), end), []);
  }
  assert.deepEqual(codes(line(0, "1", "112=X"), line(12, "0", "112=Y", true)), ["test-request-open"]);
  assert.deepEqual(codes(line(0, "2", "7=4"), line(12, "0", "43=Y", true)), ["resend-open"]);
});
test("same-day reset replaces phase 01 event, 141=Y suppresses it", () => {
  for (const flag of ["141=Y", ""]) {
    const data = input([line(0, "0", "", false, 20), line(1, "A", flag, false, 1), line(2, "A", flag, true, 1)].join("\n"));
    const { msgs, dict, latency, copyOf } = data;
    const doctor = FixDoctor.check({ msgs, dict, latency, copyOf });
    assert.deepEqual(Array.from(doctor.findings, f => f.code), flag ? [] : ["seq-reset"]);
    assert.equal(data.events.filter(e => !e.code).length, 0);
  }
});
test("369 needs three observations, 60s and sequence 11 aged at least 5s", () => {
  function probe(sent, last = 60, k = 10) {
    const lines = [line(0, "0", "369=10", true), line(30, "0", "369=10", true),
      line(sent, "D", "", false, 11), line(last, "0", "369=" + k, true)];
    return FixDoctor.check(input(lines.join("\n"), true)).findings;
  }
  assert.deepEqual(Array.from(probe(55), x => x.code), ["peer-not-processing"]);
  assert.equal(probe(56).length + probe(50, 59).length + probe(55, 60, 11).length, 0);
});
test("clock skew excludes sub-second reversals from warnings and both from RTT", () => {
  for (const t of [9, 9.001]) {
    const data = input([line(10, "D", "11=A"), line(t, "8", "11=A", true)].join("\n"));
    assert.equal(data.latency.skewed, 1);
    assert.equal(data.latency.stats.count, 0);
    assert.deepEqual(Array.from(FixDoctor.check(data).findings, f => f.code), t === 9 ? ["clock-skew"] : []);
  }
});
test("unobserved peer and multiple outstanding requests with the same identifier", () => {
  const partial = FixDoctor.check(input(line(0, "0", "369=10", true), true));
  assert.match(card.markdown(partial).join("\n"), /thiếu số thứ tự chiều ngược lại/);
  const requests = [line(0, "1", "112=X"), line(1, "1", "112=X")];
  const result = check(...requests, line(15, "0"));
  assert.deepEqual(Array.from(result.findings[0].issues, x => x.i), [0, 1]);
  assert.deepEqual(codes(...requests, line(15, "0", "112=X", true)), []);
});
test("one pass over 20,000 mixed messages with pending requests", () => {
  const data = input(Array.from({ length: 20000 }, (_, i) => i % 2 ? line(i, "0", "369=10", true, (i + 1) / 2)
    : line(i, i % 4 ? "1" : "2", (i % 4 ? "112=" : "7=") + (i + 1), false, i / 2 + 1)).join("\n"), true);
  assert.equal(data.msgs.length, 20000);
  const start = performance.now();
  const { msgs, copyOf, dict, latency } = data;
  const result = FixDoctor.check({ msgs, copyOf, dict, latency });
  const ms = performance.now() - start;
  console.log("FixDoctor 20,000:", ms.toFixed(2), "ms");
  assert.equal(result.findings.length, 3);
  assert.ok(ms < 150, ms + " ms");
});
