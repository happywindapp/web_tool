const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixOrders, FixOrderExport, FixSession, FixChain, FixLog, FixCheck, FixDict, DEMOS } =
  run("({ FixOrders, FixOrderExport, FixSession, FixChain, FixLog, FixCheck, FixDict, DEMOS })");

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
