const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixOrders, FixOrderRules, FixOrderExport, FixSession, FixChain, FixLog, FixCheck, FixDict, DEMOS } =
  run("({ FixOrders, FixOrderRules, FixOrderExport, FixSession, FixChain, FixLog, FixCheck, FixDict, DEMOS })");

function input(text, venue) {
  const dict = FixDict.get(venue ? "venue" : "fix44");
  const msgs = FixLog.extract(text).items.map(it => FixCheck.analyse(it, dict));
  const chain = FixChain.link(msgs), { copyOf, repeats } = FixSession.diagnose(msgs);
  return { msgs, chain, dict, copyOf: repeats, latency: FixSession.latencies(msgs, chain, dict, copyOf) };
}
const rows = (key, n = 1) => FixOrders.build(input((DEMOS.text(key) + "\n").repeat(n), !["order", "algo"].includes(key)));
const one = (lines, venue = false) => FixOrders.build(input(lines.join("\n"), venue))[0];

const cases = {
  bcgd: [6, { filled: 3, rejected: 1, cancelled: 1, missing: 1 }],
  ttdt: [3, { filled: 2, cancelled: 1 }],
  "bcgd-day": [14, { filled: 10, peer: 2, rejected: 1, cancelled: 1 }],
  order: [2, { filled: 1, rejected: 1 }],
  algo: [5, { partial: 2, filled: 1, cancelled: 1, working: 1 }],
};
for (const [key, [total, counts]] of Object.entries(cases)) {
  test("Order states and repeated log: " + key, () => {
    const list = rows(key);
    assert.equal(list.length, total);
    assert.deepEqual(list.reduce((out, r) => { out[r.status] = (out[r.status] || 0) + 1; return out; }, {}), counts);
    assert.deepEqual(rows(key, 2), list);
    if (key === "bcgd-day") assert.equal(list.filter(r => r.request === "approval").length, 1);
  });
}

test("Venue sides, exchange IDs, peer wait and pending amendment", () => {
  const byId = id => orders.find(r => r.id === "BOND-20261028-" + id);
  const orders = rows("bcgd"), a = byId("0003"), b = byId("0004"), c = byId("0002");
  assert.deepEqual([a.cumQty, a.avgPx, a.peerMs, a.account, a.peer, a.venueId], [2000, 101200, 81908, "001C000103", "046", "XYZ12502-2610280000004"]);
  assert.deepEqual([b.side, b.cumQty, b.account, b.peer, b.venueId], ["2", 3000, "001C000104", "046", "DEF12303-2610280000008"]);
  assert.deepEqual([c.status, c.action, c.request, c.price, c.cumQty], ["filled", "amend", "approval", 98500, 5000]);
  assert.equal(orders.find(r => r.status === "missing").request, "rejected");
  assert.equal(rows("ttdt")[2].peer, "009");
});

test("Weighted fill price, accepted price, rejected cancel and child totals", () => {
  const r = rows("order").find(r => r.id === "ORD-1001");
  assert.deepEqual([r.status, r.cumQty, r.avgPx, r.price, r.action, r.request, r.reason],
    ["filled", 1000, 25.46, 25.5, "cancel", "rejected", "Too late to cancel"]);
  const kids = rows("algo").filter(r => r.parent === "PARENT-7001");
  assert.deepEqual([kids.length, kids.reduce((s, k) => s + k.cumQty, 0)], [3, 4000]);
});

test("FIX 39 vs venue 150, and outstanding changes", () => {
  const order = "35=D|11=X|38=100|44=1|55=A|";
  assert.equal(one([order]).status, "pending");
  assert.equal(one(["IN 8=FIX.4.4|35=s|49=EX|56=ME|11=Q|"], true).status, "confirm");
  assert.equal(one(["35=AI|49=EX|56=ME|11=Q|537=1|"], true).status, "confirm");
  assert.equal(one(["35=S|49=ME|56=EX|11=Q|", "35=AI|49=EX|56=ME|11=Q|537=1|"], true).status, "peer");
  for (const [code, status] of [["C", "expired"], ["3", "done"]]) assert.equal(one([order, "35=8|11=X|39=" + code + "|"]).status, status);
  for (const code of ["9", "10", "C", "4"]) {
    const r = one([order, "35=8|11=X|150=0|", "35=F|11=Y|41=X|", "35=8|11=Y|150=4|39=" + code + "|"], true);
    assert.deepEqual([r.status, r.request], ["working", "rejected"]);
  }
  const missing = one(["35=t|11=Y|38=5|", "35=8|11=Y|150=5|39=A|"], true);
  assert.deepEqual([missing.status, missing.request, missing.orderQty], ["missing", "approval", null]);
  const r = one([order, "35=G|11=Y|41=X|38=200|44=2|", "35=G|11=Z|41=Y|38=300|44=3|",
    "35=8|11=Y|150=5|39=0|", "35=9|11=Z|55=B|"]);
  assert.deepEqual([r.orderQty, r.price, r.request, r.conflict], [200, 2, "rejected", true]);
});

test("Repeated ExecID and incomplete logs keep cumulative quantity independent of priced fills", () => {
  const fill = "35=8|11=X|17=E1|150=F|39=1|32=5|31=20|14=15|";
  const r = one([fill, "35=8|11=X|17=E2|150=F|39=2|32=5|31=30|14=20|", fill + "34=9|"]);
  assert.deepEqual([r.status, r.cumQty, r.avgPx], ["filled", 20, 25]);
  assert.equal(one(["35=8|11=X|39=2|14=100|"]).cumQty, 100);
});

test("Trade bust and correction (150=H/G) change filled quantity and average, with or without the original fill", () => {
  const order = "35=D|34=1|11=X|38=1000|54=1|", fill = "35=8|11=X|37=O|17=E1|150=F|39=2|32=1000|31=10|14=1000|151=0|54=1|";
  const bust = "35=8|11=X|37=O|17=E2|19=E1|150=H|39=0|14=0|151=1000|54=1|";
  const fix = "35=8|11=X|37=O|17=E3|19=E1|150=G|39=1|32=900|31=9|14=900|151=100|54=1|";
  const pick = r => [r.status, r.cumQty, r.avgPx, r.leavesQty];
  assert.deepEqual(pick(one([order, fill, bust])), ["working", 0, null, 1000]);
  assert.deepEqual(pick(one([order, fill, fix])), ["partial", 900, 9, 100]);
  assert.equal(one([order, fill, bust.replace("19=E1|", "")]).cumQty, 0);
  assert.equal(one([order, fill, bust.replace("37=O", "43=Y|37=O")]).cumQty, 0);
  const total = (...lines) => { const d = input(lines.join("\n")), t = FixSession.totals(d.msgs, d.msgs.keys(), d.dict); return [t.mode, t.buyQty, t.buyVal]; };
  assert.deepEqual(total(order, fill, fix), ["fills", 900, 8100]);
  assert.deepEqual(total(order, fill, bust, fill.replace("E1", "E4").replaceAll("1000", "50")), ["fills", 50, 500]);
});

test("Two corrections of one fill, and a bust that arrives resent after a newer fill", () => {
  const er = (seq, id, exec, status, cum, last, px, more = "") => "35=8|34=" + seq + "|49=X|56=B|" + more + "11=X|37=O|17=" + id + "|150=" + exec +
    "|39=" + status + "|14=" + cum + "|151=" + (1000 - cum) + "|" + (last ? "32=" + last + "|31=" + px + "|" : "") + "54=1|";
  const order = "35=D|34=1|49=B|56=X|11=X|38=1000|54=1|", first = er(1, "E1", "F", 2, 1000, 1000, 10);
  const check = (log, expected) => {
    const d = input(log.join("\n")), r = FixOrders.build(d)[0], t = FixSession.totals(d.msgs, d.msgs.keys(), d.dict);
    assert.deepEqual([r.status, r.cumQty, r.avgPx, r.leavesQty, t.buyQty, t.buyVal], expected);
  };
  const g2 = er(2, "E2", "G", 1, 900, 900, 9, "19=E1|"), g3 = ref => er(3, "E3", "G", 1, 800, 800, 8, "19=" + ref + "|");
  for (const ref of ["E1", "E2"]) check([order, first, g2, g3(ref)], ["partial", 800, 8, 200, 800, 6400]);
  check([order, first, g3("E1"), g2.replace("49=X", "43=Y|49=X")], ["partial", 800, 8, 200, 800, 6400]);
  const bust = er(2, "E2", "H", 0, 0, 0, 0, "43=Y|19=E1|"), newer = er(3, "E3", "F", 1, 500, 500, 11);
  check([order, first, newer, bust], ["partial", 500, 11, 500, 500, 5500]);
  check([order, first, newer, bust, er(4, "E4", "F", 1, 600, 100, 11)], ["partial", 600, 11, 400, 600, 6600]);
});

test("A resent ER after a sequence reset is current, not late", () => {
  const er = (seq, at, status, cum, more = "") => "35=8|34=" + seq + "|49=X|56=B|" + more + "52=" + at + "|11=X|37=O|17=E" + at + "|150=F|39=" + status + "|14=" + cum + "|151=" + (1000 - cum) + "|32=500|31=10|54=1|";
  const log = ["35=D|34=1|49=B|56=X|52=20261027-02:00:00|11=X|38=1000|54=1|", er(5000, "20261027-03:00:00", 1, 500)];
  for (const [at, more] of [["20261028-02:10:00", "43=Y|122=20261028-02:00:00|"], ["20261028-02:10:00", "43=Y|"], ["20261027-04:10:00", "43=Y|122=20261027-04:00:00|"]]) {
    const d = input([...log, er(10, at, 2, 1000, more)].join("\n")), r = FixOrders.build(d)[0];
    assert.deepEqual([r.status, r.cumQty, r.leavesQty], ["filled", 1000, 0], at + more);
  }
  const old = input([...log, er(4000, "20261027-04:10:00", 0, 0, "43=Y|122=20261027-02:30:00|")].join("\n"));
  assert.equal(FixOrders.build(old)[0].status, "partial");
});

test("A correction present twice (two sources, or resent) still counts once in the totals", () => {
  const er = (seq, id, exec, qty, more = "") => "35=8|34=" + seq + "|49=X|56=B|" + more + "52=20261028-02:00:0" + seq + "|11=X|37=O|17=" + id + "|150=" + exec + "|39=1|14=" + qty + "|151=0|32=" + qty + "|31=10|54=1|";
  const order = "35=D|34=1|49=B|56=X|52=20261028-02:00:00|11=X|38=1000|54=1|", fill = er(1, "E1", "F", 1000), fix = er(2, "E2", "G", 900, "19=E1|");
  const resent = fix.replace("56=B|", "56=B|43=Y|122=20261028-02:00:02|");
  const bust = er(3, "E3", "H", 0, "19=E1|");
  const total = (...log) => { const d = input(log.join("\n")), t = FixSession.totals(d.msgs, d.msgs.keys(), d.dict); return [t.mode, t.buyQty, t.buyVal]; };
  for (const log of [[order, fill, fix, fix], [order, fill, fix, resent], [order, fill, fix, order, fill, fix]]) assert.deepEqual(total(...log), ["fills", 900, 9000]);
  for (const log of [[order, fill, fix, bust, fix], [order, fill, fix, bust, resent, bust]]) assert.deepEqual(total(...log), ["orders", 1000, 0]);
});

test("An amend accept that arrives resent settles the request and quantities", () => {
  const at = s => "52=20261028-02:00:0" + s + "|", late = s => "43=Y|122=20261028-02:00:0" + s + "|";
  const order = "35=D|34=1|49=B|56=X|" + at(0) + "11=A|38=1000|44=10|54=1|";
  const amend = (seq, id, qty) => "35=G|34=" + seq + "|49=B|56=X|" + at(seq) + "11=" + id + "|41=A|38=" + qty + "|44=" + qty / 100 + "|54=1|";
  const accept = (seq, id, more = "") => "35=8|34=" + seq + "|49=X|56=B|" + more + at(more ? 9 : seq) + "11=" + id + "|41=A|37=O|17=E" + seq + "|150=5|39=0|14=0|151=2000|54=1|";
  const er = (exec, cum) => "35=8|34=8|49=X|56=B|" + at(8) + "11=B|37=O|17=E8|150=" + exec + "|39=" + (cum ? 1 : 0) + "|14=" + cum + "|151=9|" + (cum ? "32=" + cum + "|31=10|" : "") + "54=1|";
  const check = (log, expected) => {
    const d = input(log.join("\n")), r = FixOrders.build(d)[0];
    assert.deepEqual([r.request, r.orderQty, r.price, r.cumQty], expected);
    assert.equal(FixOrderRules.check(d).length, 0);
  };
  const first = [order, amend(2, "B", 2000)];
  for (const [exec, cum] of [["F", 100], ["I", 0], ["F", 1500]]) check([...first, er(exec, cum), accept(3, "B", late(3))], ["", 2000, 20, cum]);
  const both = [...first, amend(4, "C", 3000)];
  check([...both, accept(5, "C"), accept(3, "B", late(3))], ["", 3000, 30, 0]);
  check([...both, accept(5, "C"), accept(3, "B", late(3)), "35=8|34=6|49=X|56=B|" + at(6) + "11=C|37=O|17=E6|150=F|39=1|14=2500|151=500|32=2500|31=10|54=1|"], ["", 3000, 30, 2500]);
  check([...both, er("I", 0), accept(3, "B", late(3))], ["pending", 2000, 20, 0]);
});

test("Server Sàn: a fill resent after the amend approval still fills the order, a resent approval still shows", () => {
  const at = s => "52=20261028-02:00:0" + s + "|", late = s => "43=Y|122=20261028-02:00:0" + s + "|" + at(9);
  const place = "35=s|34=1|49=BRK|56=EX|" + at(0) + "11=A|1=X|2=Y|38=40|55=X|640=5|54=1|549=1|";
  const fill = when => "35=8|34=1|49=EX|56=BRK|" + when + "11=A|150=3|39=2|14=40|32=40|31=5|17=T1|37=T1|41=S1|526=B1|54=1|55=X|";
  const amend = "35=t|34=2|49=BRK|56=EX|" + at(2) + "11=B|551=T1|38=50|640=6|54=1|55=X|549=2|";
  const wait = when => "35=8|34=2|49=EX|56=BRK|" + when + "11=B|150=5|39=A|14=0|32=50|17=T2|37=T2|41=T1|54=1|55=X|";
  const view = (...log) => { const r = FixOrders.build(input(log.join("\n"), true)); return Array.from(r, x => [x.status, x.request, x.venueId, x.orderQty, x.cumQty]); };
  const intact = view(place, fill(at(1)), amend, wait(at(3)));
  assert.deepEqual(intact, [["filled", "approval", "B1", 40, 40]]);
  assert.deepEqual(view(place, amend, wait(at(3)), fill(late(1))), intact);
  assert.deepEqual(view(place, fill(at(1)), amend, wait(late(3))), intact);
});

test("A wrong or missing 122 never rolls an order back, and 34 restarting keeps resends in their own run", () => {
  const er = (seq, time, id, status, cum, more = "") => "35=8|34=" + seq + "|49=X|56=B|" + more + "52=20261028-" + time + "|11=X|37=O|17=" + id + "|150=" + (cum ? "F" : "0") + "|39=" + status + "|14=" + cum + "|151=" + (1000 - cum) + "|" + (cum ? "32=" + (cum === 1000 ? 600 : 200) + "|31=10|" : "") + "54=1|";
  const order = "35=D|34=1|49=B|56=X|52=20261028-02:00:00|11=X|38=1000|54=1|";
  const view = (...log) => { const d = input([order, ...log].join("\n")), r = FixOrders.build(d)[0]; return [r.status, r.cumQty, r.leavesQty, FixOrderRules.check(d).length]; };
  const day = "20261028-", ack = more => er(1, "02:00:09", "E1", 0, 0, "43=Y|" + more);
  const done = [er(2, "02:00:02", "E2", 1, 200), er(3, "02:00:03", "E3", 1, 400), er(4, "02:00:04", "E4", 2, 1000)];
  for (const more of ["122=" + day + "02:00:09|", "122=" + day + "02:00:10|", "", "122=" + day + "02:00:01|"]) assert.deepEqual(view(...done, ack(more)), ["filled", 1000, 0, 0], more);
  const nextDay = ack("").replace(day, "20261029-");
  assert.deepEqual(view(...done, nextDay), ["filled", 1000, 0, 0]);
  const before = [er(7, "02:00:01", "E1", 0, 0), er(8, "02:00:02", "E2", 1, 200)], after = [er(1, "02:01:01", "E3", 1, 400), er(3, "02:01:03", "E4", 2, 1000)];
  const lost = more => "35=8|34=2|49=X|56=B|43=Y|" + more + "52=20261028-02:01:04|11=X|37=O|17=E5|150=I|39=1|14=400|151=600|54=1|";
  for (const more of ["", "122=" + day + "02:01:04|", "122=" + day + "02:01:02|"]) {
    assert.deepEqual(view(...before, ...after, lost(more)), ["filled", 1000, 0, 0], more);
    const { msgs } = input([...before, ...after, lost(more)].join("\n"));
    assert.deepEqual(Array.from(run("FixCopies").order(msgs).list, i => msgs[i].get("17")), ["E1", "E2", "E3", "E5", "E4"], more);
  }
});

test("Resent messages (43/97=Y) never count twice or roll an order back", () => {
  const order = "35=D|34=1|11=X|38=300|54=1|", amend = "35=G|34=2|11=Y|41=X|38=300|54=1|";
  const er = (seq, id, cum, more = "") => "35=8|34=" + seq + "|" + more + "11=X|17=" + id + "|150=F|39=1|32=100|31=10|14=" + cum + "|54=1|";
  const totals = lines => { const d = input(lines.join("\n")); return FixSession.totals(d.msgs, d.msgs.keys(), d.dict).buyQty; };
  for (const more of ["43=Y|52=20261028-03:00:00|", "97=Y|"]) {
    const log = [order, er(1, "E1", 100), er(1, "E1", 100, more)];
    assert.equal(one(log).cumQty, 100);
    assert.equal(totals(log), 100);
  }
  const recovered = [order, er(1, "E1", 100), er(3, "E3", 300), er(2, "E2", 200, "43=Y|")];
  assert.equal(one(recovered).cumQty, 300);
  assert.equal(totals(recovered), 300);
  const r = one([order, amend, "35=8|34=1|11=Y|41=X|17=R|150=5|39=0|14=0|", amend.replace("11=Y", "43=Y|11=Y")]);
  assert.deepEqual([r.amends, r.request], [1, ""]);
  const end = "35=8|34=2|11=X|17=C|150=4|39=4|14=0|";
  assert.equal(one([order, end, "35=8|34=1|43=Y|11=X|17=N|150=0|39=0|14=0|"]).status, "cancelled");
});

test("Cancelled, rejected and expired orders have nothing left", () => {
  for (const code of ["4", "8", "C"]) assert.equal(one(["35=D|11=X|38=100|", "35=8|11=X|39=" + code + "|"]).leavesQty, 0);
  assert.equal(rows("bcgd-day").find(r => r.status === "cancelled").leavesQty, 0);
});

test("Filtered CSV and Markdown escape formulas, pipes and preserve leading zeros", () => {
  const list = [one(["35=D|11=0003|1==CMD()|55=A^B|"])];
  const cols = FixOrderExport.keys(list);
  assert.ok(!cols.includes("parent"));
  assert.ok(FixOrderExport.keys(rows("algo")).includes("parent"));
  const csv = FixOrderExport.serialize(list, cols, "utc", false);
  assert.ok(csv.includes('"=""0003"""') && csv.includes("'=CMD()"));
  list[0].symbol = "A|B";
  assert.ok(FixOrderExport.serialize(list, cols, "utc", true).includes("A\\|B"));
});
