const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixLog, FixDict, FixCheck, FixChain, FixSession, FixOrderRules, FixOrders, DEMOS, T } =
  run("({ FixLog, FixDict, FixCheck, FixChain, FixSession, FixOrderRules, FixOrders, DEMOS, T })");

function input(text, venue = false) {
  const dict = FixDict.get(venue ? "venue" : "fix44");
  const msgs = FixLog.extract(text).items.map(it => FixCheck.analyse(it, dict));
  const session = FixSession.diagnose(msgs);
  return { msgs, chain: FixChain.link(msgs), dict, ...session, copyOf: session.repeats };
}
const check = (lines, venue) => Array.from(FixOrderRules.check(input(lines.join("\n"), venue)));
const codes = (...lines) => check(lines).map(x => x.code);
const fill = "35=8|11=A|150=F|39=1|14=40|32=40|17=X|52=20261220-01:00:00";
const ack = "35=8|11=A|150=0|39=0|14=0";
const data = input(DEMOS.text("order-bad"));
const lifecycle = FixOrderRules.check(data);

for (const key of ["bcgd", "bcgd-day", "ttdt", "order", "algo"]) {
  test("No lifecycle warnings: " + key, () => {
    const d = input(DEMOS.text(key), !["order", "algo"].includes(key));
    assert.equal(FixOrderRules.check(d).length, 0);
    if (key === "algo") assert.deepEqual(Array.from(d.msgs.filter(m => m.get("11") === "CH-6999-4"), m => m.get("54")), ["2", "2"]);
  });
}

test("order-bad: six affected messages, seven warnings and a clean replacement chain", () => {
  assert.equal(data.events.length, 0);
  assert.equal(data.msgs.flatMap(m => m.issues).length, 0);
  assert.deepEqual(Array.from(lifecycle, x => [x.i + 1, x.code, x.tag]), [
    [3, "dup-exec", "17"], [6, "cum-jump", "14"], [9, "cum-down", "14"], [11, "overfill", "14"],
    [14, "after-end", "39"], [16, "er-mismatch", "55"], [16, "er-mismatch", "54"],
  ]);
  assert.deepEqual(Array.from(FixOrders.build({ ...data, lifecycle }), r => r.warnings), [1, 1, 1, 1, 1, 2, 0]);
  assert.equal(FixOrderRules.check(input((DEMOS.text("order-bad") + "\n").repeat(2))).length, 7);
});

for (const code of Object.keys(FixOrderRules.labels)) {
  test(code + ": disabling only removes its own warnings", () => {
    const enabled = lifecycle.filter(x => x.code === code);
    assert.equal(enabled.length, code === "er-mismatch" ? 2 : 1);
    assert.ok(enabled.every(x => x.level === "warn"));
    assert.deepEqual(FixOrderRules.check({ ...data, off: [code] }), lifecycle.filter(x => x.code !== code));
  });
}

test("dup-exec: business content, chain and 52 date, no cascading jump or after-end", () => {
  const end = fill.replace("39=1", "39=2");
  assert.deepEqual(codes(end, end.replace("32=40", "32=30")), ["dup-exec"]);
  assert.deepEqual(codes(end + "|34=1", end.replace("01:00", "02:00") + "|34=2"), []);
  assert.deepEqual(codes(fill, fill.replace("14=40", "14=80").replace("1220", "1221")), []);
  assert.deepEqual(codes(fill, fill.replace("11=A", "11=B") + "|31=7"), []);
});

test("cum-jump: truncated log, rounding, missed fill and possible resends", () => {
  const cut = fill.replace("14=40", "14=65");
  assert.deepEqual(codes(cut), []);
  assert.deepEqual(codes(ack, cut), ["cum-jump"]);
  assert.deepEqual(codes(ack.replace("14=0", "14=0.1"), "35=8|11=A|150=F|14=0.3|32=0.2"), []);
  for (const flag of ["43", "97"]) assert.deepEqual(codes(ack, cut + "|" + flag + "=Y", fill), []);
});

test("cum-jump: an ER that only arrives resent (43=Y) fills the gap, before or after the next fill", () => {
  const er = (n, more = "") => "35=8|34=" + n + "|" + more + "11=A|150=F|39=1|32=10|17=E" + n + "|14=" + n * 10 + "|52=20261220-01:00:00";
  const resent = er(2, "43=Y|");
  assert.deepEqual(codes(er(1), resent, er(3)), []);
  assert.deepEqual(codes(er(1), er(3), resent, er(3, "43=Y|"), er(4)), []);
  assert.deepEqual(codes(er(1), er(4), resent), ["cum-jump"]);
  assert.deepEqual(codes(er(1), er(4), resent, er(3, "43=Y|")), []);
  assert.deepEqual(codes(er(1), er(3), er(4)), ["cum-jump"]);
  const bust = "35=8|34=2|43=Y|11=A|150=H|39=0|17=E9|19=E1|14=0|52=20261220-01:00:01";
  assert.deepEqual(codes(er(1), bust, er(3).replace("14=30", "14=10")), []);
});

test("a bust that arrives resent explains the decrease it caused and leaves the state alone", () => {
  const er = (n, exec, status, cum, last, more = "") => "35=8|34=" + n + "|" + more + "11=A|150=" + exec + "|39=" + status + "|17=E" + n + "|14=" + cum + "|32=" + last + "|52=20261220-01:00:00";
  const log = [er(1, "F", 2, 100, 100), er(3, "F", 1, 50, 50)], bust = er(2, "H", 0, 0, 0, "43=Y|19=E1|");
  assert.deepEqual(codes(...log), ["cum-down", "after-end"]);
  assert.deepEqual(codes(...log, bust, er(4, "F", 1, 60, 10)), []);
  for (const status of [0, 4]) {
    const cancel = er(1, "4", 4, 0, 0), next = er(3, "F", 1, 50, 50), late = er(2, "H", status, 0, 0, "43=Y|19=E1|");
    assert.deepEqual(codes(cancel, next, late), status ? ["after-end"] : []);
    assert.deepEqual(codes(cancel, late.replace("43=Y|", ""), next), codes(cancel, next, late));
  }
});

test("late corrections and amend accepts withdraw the cum-jump and overfill they explain", () => {
  const er = (n, exec, cum, last, more = "", id = "A") => "35=8|34=" + n + "|" + more + "11=" + id + "|150=" + exec + "|39=1|17=E" + n + "|14=" + cum + "|32=" + last + "|52=20261220-01:00:0" + n;
  const jump = [er(1, "F", 500, 500), er(3, "F", 500, 200)];
  assert.deepEqual(codes(...jump), ["cum-jump"]);
  assert.deepEqual(codes(...jump, er(2, "G", 300, 300, "43=Y|19=E1|")), []);
  const amend = (id, qty) => "35=G|11=" + id + "|41=A|38=" + qty;
  const log = ["35=D|11=A|38=100", er(1, "F", 100, 100), amend("B", 200), er(3, "F", 200, 100, "41=A|", "B"), amend("C", 300), er(4, "5", 200, 0, "41=B|", "C")];
  assert.deepEqual(codes(...log), ["overfill"]);
  const late = er(2, "5", 100, 0, "43=Y|41=A|", "B");
  assert.deepEqual(codes(...log, late), []);
  assert.deepEqual(codes(...log, late, er(5, "F", 400, 200, "41=B|", "C")), ["overfill"]);
});

test("a late bust only explains the ER right after it, never an unrelated defect", () => {
  const er = (n, exec, cum, last, more = "") => "35=8|34=" + n + "|" + more + "11=A|150=" + exec + "|39=1|17=E" + n + "|14=" + cum + "|32=" + last + "|52=20261220-01:00:0" + n;
  const bust = cum => er(4, "H", cum, 0, "43=Y|19=E3|");
  assert.deepEqual(codes(er(1, "F", 500, 500), er(2, "F", 300, 100), er(3, "F", 400, 100), er(5, "F", 400, 100), bust(300)), ["cum-down"]);
  assert.deepEqual(codes(er(1, "F", 500, 500), er(2, "F", 550, 100), er(3, "F", 650, 100), er(5, "F", 650, 100), bust(550)), ["cum-jump"]);
  assert.deepEqual(codes(er(1, "F", 500, 500), er(3, "F", 600, 100), er(5, "F", 600, 100), er(6, "F", 200, 100), bust(500)), ["cum-down"]);
});

test("after-end: Done for day (39=3) only ends the order for that day", () => {
  const done = "35=8|11=A|150=3|39=3|14=0|52=20261220-08:00:00";
  assert.deepEqual(codes(done, fill), ["after-end"]);
  assert.deepEqual(codes(done, fill.replace("1220", "1221")), []);
});

test("cum-down and after-end: corrections, busts, restatements and status reports", () => {
  const end = fill.replace("39=1", "39=2");
  assert.deepEqual(codes(fill, ack), ["cum-down"]);
  for (const exec of ["G", "H"]) assert.deepEqual(codes(end, ack.replace("150=0", "150=" + exec), fill.replace("17=X", "17=Y")), []);
  for (const exec of ["D", "I"]) assert.deepEqual(codes(end, "35=8|11=A|150=" + exec + "|39=0|14=40"), []);
});

test("overfill: replacement changes quantity only on acceptance", () => {
  const req = ["35=D|11=A|38=30", "35=G|11=B|41=A|38=40"];
  assert.deepEqual(codes(...req, fill), ["overfill"]);
  assert.deepEqual(codes(...req, "35=9|11=B|39=0", fill), ["overfill"]);
  assert.deepEqual(check([...req, "35=8|11=B|150=5|39=0|38=35"], false).map(x => x.tag), ["38"]);
  assert.deepEqual(codes(...req, "35=8|11=B|150=5|39=0", fill), []);
});

test("after-end: waiting after termination, placement vs cancel reject", () => {
  for (const status of ["2", "3", "4", "8", "C"]) assert.deepEqual(codes("35=8|11=A|39=" + status, ack), ["after-end"]);
  for (const type of ["3", "j"]) {
    const reject = "35=" + type + "|56=BRK|45=1";
    assert.deepEqual(codes("35=D|49=BRK|34=1|11=A", reject, fill), ["after-end"]);
    assert.deepEqual(codes("35=F|49=BRK|34=1|11=B|41=A", reject, fill), []);
  }
  assert.deepEqual(codes(ack, fill), []);
});

test("er-mismatch: same 11, standard account and acknowledgement-only quantity/price", () => {
  const req = "35=D|11=A|1=X|38=80|44=4";
  const diff = "|1=Y|38=90|44=5";
  assert.deepEqual(check([req, ack + diff]).map(x => x.tag), ["1", "38", "44"]);
  assert.deepEqual(check([req, fill + diff]).map(x => x.tag), ["1"]);
  assert.deepEqual(codes(req, ack + "|38=80.00|44=4.0", ack.replace("11=A", "11=B|41=A") + diff), []);
});

test("venue: seller account, s echo, amendment pending approval and 14 from trades only", () => {
  const req = "35=s|49=BRK|56=EX|11=A|1=SELL|38=40|55=X|640=5|54=2";
  const echo = "35=s|49=EX|56=BRK|11=A|1=OTHER|38=42|55=Y|640=6|54=1";
  assert.deepEqual(check([req, echo], true).map(x => x.tag), ["55", "38", "640"]);
  const trade = "35=8|49=EX|11=A|1=OTHER|150=3|39=2|14=40|32=40";
  assert.deepEqual(check([req, "35=8|49=EX|11=A|150=0|14=99", trade, "35=t|11=B|41=A|38=50",
    "35=8|49=EX|11=B|150=5|39=A|14=0|32=50"], true), []);
});

test("venue: AI cancellation, reject and subsequent waiting or fill", () => {
  const cancelled = "35=AI|11=A|537=3";
  const waiting = "35=AI|11=A|537=1";
  const trade = "35=8|11=A|150=3|32=10|14=10";
  for (const end of [cancelled, "35=8|11=A|39=8"]) {
    for (const next of [waiting, trade, "35=s|11=A|49=EX"]) {
      assert.deepEqual(check(["35=S|11=A|56=EX", end, next], true).map(x => x.code), ["after-end"]);
    }
  }
  assert.deepEqual(check([waiting, trade], true), []);
  assert.deepEqual(check(["35=s|11=A|38=10", "35=t|11=B|41=A|38=20", "35=8|11=B|150=5|39=A|14=0",
    trade.replace("14=10", "14=20")], true).map(x => x.code), ["overfill"]);
});

test("Timeline level and CSV include every enabled warning", () => {
  run("TagInfo", "tag-meaning-and-tooltip");
  const timeline = run("Timeline", "message-timeline-table");
  const ctx = { dict: data.dict, cols: [], layout: [], deltas: [], sessionByMsg: new Map() };
  for (const x of lifecycle) ctx.sessionByMsg.set(x.i, [...(ctx.sessionByMsg.get(x.i) || []), x]);
  const vis = Array.from(data.msgs.keys()).filter(i => timeline.msgLevel(data.msgs[i], i, ctx) === "warn");
  assert.deepEqual(vis, [2, 5, 8, 10, 13, 15]);
  const csv = timeline.csv(data.msgs, vis, ctx);
  for (const x of lifecycle) assert.ok(csv.includes(T(x.key, x.params)));
});
