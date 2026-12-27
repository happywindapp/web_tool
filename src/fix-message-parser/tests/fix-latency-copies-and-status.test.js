const test = require("node:test");
const assert = require("node:assert/strict");
const run = require("./load-fix-parser-modules")();
const { FixSession, FixMermaid, FixChain, FixLog, FixCheck, FixDict, DEMOS } =
  run("({ FixSession, FixMermaid, FixChain, FixLog, FixCheck, FixDict, DEMOS })");
const standard = FixDict.get("fix44"), venue = FixDict.get("venue");
const parse = (text, dict) => FixLog.extract(text).items.map(x => FixCheck.analyse(x, dict));
const demo = key => parse(DEMOS.text(key), ["bcgd", "bcgd-day", "ttdt"].includes(key) ? venue : standard);
const orders = (msgs, dict) => run("FixOrders").build({ msgs, dict, chain: FixChain.link(msgs) });

test("1. Server Sàn status in lifecycle and Mermaid", () => {
  const msgs = demo("bcgd"), ids = [7, 8];
  const label = /Thông báo có lệnh khớp/;
  assert.match(orders(msgs.slice(7, 9), venue)[0].lastStatus, label);
  assert.match(FixMermaid.render(msgs, ids, { dict: venue }).code, label);
});

test("Resent messages (43/97=Y) neither open nor time a round trip", () => {
  const at = s => "52=20261028-02:0" + s + ".000|", order = more => "35=D|34=1|49=B|56=X|" + more + "11=A|", er = (seq, more) => "35=8|34=" + seq + "|49=X|56=B|" + more + "11=A|17=E" + seq + "|";
  const times = (...log) => Array.from(FixSession.latencies(parse(log.join("\n"), standard), FixChain.link(parse(log.join("\n"), standard)), standard).pairs, p => p.ms);
  for (const flag of ["43=Y|", "97=Y|"]) {
    assert.deepEqual(times(order(at("0:00")), er(1, at("0:01")), order(flag + at("1:00")), er(2, at("1:30"))), [1000]);
    assert.deepEqual(times(order(at("0:00")), er(1, flag + at("1:00")), er(2, at("1:30"))), []);
  }
});

const cases = {
  bcgd: [8, 12, 26.5, 35, 35, 7000, 3000],
  "bcgd-day": [16, 14, 21.0, 25, 25, 9500, 26000],
  ttdt: [4, 31, 32.3, 34, 34, 2000, 1000],
  order: [4, 12, 19.3, 25, 25, 1000, 0],
  algo: [7, 9, 13.6, 20, 20, 8000, 0],
  broken: [0, null, null, null, null],
};
for (const [key, expected] of Object.entries(cases)) {
  test("2–4. RTT and totals, single and doubled " + key, () => {
    const dict = ["bcgd", "bcgd-day", "ttdt"].includes(key) ? venue : standard;
    for (const n of [1, 2]) {
      const msgs = parse((DEMOS.text(key) + "\n").repeat(n), dict);
      const s = FixSession.latencies(msgs, FixChain.link(msgs), dict).stats;
      const t = FixSession.totals(msgs, msgs.keys(), dict);
      const actual = [s.count, s.min, s.avg === null ? null : +s.avg.toFixed(1), s.p95, s.max];
      if (key !== "broken") {
        actual.push(t.buyQty, t.sellQty);
        assert.equal(FixSession.diagnose(msgs).events.length, 0);
      }
      assert.deepEqual(actual, expected);
    }
  });
}

test("2. Overlapping requests keep separate RTT and chain delta", () => {
  const msgs = parse([
    "35=D|49=A|56=B|11=X|52=20261201-00:00:00.000|",
    "35=G|49=A|56=B|11=Y|41=X|52=20261201-00:00:00.050|",
    "35=8|49=B|56=A|11=X|52=20261201-00:00:00.500|",
    "35=8|49=B|56=A|11=Y|52=20261201-00:00:00.900|",
  ].join("\n"), standard);
  const { stats, deltas } = FixSession.latencies(msgs, FixChain.link(msgs), standard);
  assert.equal(deltas[2], 450);
  assert.deepEqual([stats.count, stats.min, stats.max], [2, 500, 850]);
});

test("2. Two open echoes await counterparties", () => {
  const msgs = demo("bcgd-day");
  const cards = orders(msgs, venue);
  assert.equal(cards.filter(c => c.pending).length, 0);
  assert.equal(cards.filter(c => c.waitPeer).length, 2);
});

test("2. Pending cancel takes priority over waiting for a counterparty", () => {
  const card = orders(demo("bcgd").slice(17, 20), venue)[0];
  assert.deepEqual([card.pending, card.waitPeer], [true, false]);
});

test("2. Peer wait is separate, missing headers and clock skew yield no RTT", () => {
  const latency = run("FixLatency");
  assert.equal(latency.pair(demo("bcgd"), { dict: venue }).waitPeer[0].ms, 81908);
  const msgs = parse([
    "35=D|49=A|56=B|11=X|52=20261201-00:00:01|",
    "35=8|49=C|56=A|11=X|52=20261201-00:00:02|",
    "35=8|49=B|11=X|52=20261201-00:00:03|",
    "35=8|49=B|56=A|11=X|",
    "35=8|49=B|56=A|11=X|52=20261201-00:00:00|",
    "35=8|49=B|56=A|11=X|52=20261201-00:00:04|",
  ].join("\n"), standard);
  const { stats, skewed } = latency.pair(msgs, { dict: standard });
  assert.deepEqual([stats.count, skewed], [0, 1]);
});

test("3. Invalid LastQty cannot switch totals into fills mode", () => {
  const msgs = parse("35=8|150=F|32=0x10|54=1|", standard);
  assert.equal(FixSession.totals(msgs, [0], standard).count, 0);
});

test("4. Copies require complete identity and matching ordered fields", () => {
  const m = "35=D|49=A|34=1|52=20261201-00:00:01|11=X|";
  const msgs = parse([m, m.replaceAll("|", "^A"), m + "11=Y|", "35=D|11=X|", "35=D|11=X|"].join("\n"), standard);
  assert.deepEqual([...run("FixCopies").find(msgs)], [-1, 0, -1, -1, -1]);
});

test("3. Amendments with LastQty are not fills", () => {
  const msgs = demo("bcgd");
  assert.equal(FixSession.totals(msgs, msgs.keys(), venue).buyQty, 7000);
});

test("4. Repeated log produces no session warnings", () => {
  const msgs = demo("bcgd");
  assert.equal(FixSession.diagnose(msgs.concat(msgs)).events.length, 0);
});

test("5. Cancel reject preserves the filled order", () => {
  const msgs = demo("order");
  const lc = orders(msgs, standard)[0];
  assert.deepEqual([lc.lastStatus, lc.cumQty, lc.orderQty, lc.rejects.length], ["Trade / Filled", 1000, 1000, 1]);
});

test("6. Logon resets sequence with at most one warning", () => {
  const block = (hour, flag) => Array.from({ length: 51 }, (_, i) =>
    "35=" + (i ? "0" : "A") + "|49=A|56=B|34=" + (i + 1) + "|52=20261201-" + hour + ":00:00|" + (i ? "" : flag));
  for (const flag of ["141=Y|", ""]) {
    const msgs = parse([...block("01", ""), ...block("02", flag)].join("\n"), standard);
    assert.equal(FixSession.diagnose(msgs).events.length, flag ? 0 : 1);
  }
});

run("const Dom = { esc: String, debounce: f => f }", "message-timeline-table");
function mount(view, msgs) {
  const nodes = {};
  const root = { querySelector: id => nodes[id] ??= { addEventListener() {} } };
  view.init(root, { dict: () => standard, msgs: () => msgs });
  view.render();
  return { root, nodes };
}

test("7. Side fault is visible and keeps 9/10 valid with or without Side", () => {
  const view = run("FixComposeView", "compose-mode-view");
  const { nodes } = mount(view);
  for (const type of ["D", "0"]) {
    view.openTemplate(type);
    nodes["#cpFault"].onchange({ target: { value: "bad-enum" } });
    const wire = nodes["#cpWire"].textContent;
    assert.match(wire, /\|10=\d{3}\|$/);
    const [m] = parse(wire, standard);
    assert.equal(m.fields.filter(f => f.tag === "54").length, 1);
    assert.equal(FixDict.field(standard, "54").enums.has(m.get("54")), false);
    assert.ok(!m.issues.some(x => x.level === "error"));
    assert.match(nodes["#cpStatus"].innerHTML, /class="info"/);
  }
});

test("8. Diff can select an order after 300 broadcasts", () => {
  const msgs = demo("bcgd");
  const { root, nodes } = mount(run("FixDiffView", "diff-mode-view"), [...Array(300).fill(msgs.at(-1)), msgs[7]]);
  assert.match(nodes["#dfPickA"].innerHTML || root.innerHTML, /value="300"/);
  nodes["#dfFilterB"].oninput({ target: { value: "35=f" } });
  assert.equal(nodes["#dfPickB"].innerHTML.match(/<option/g).length, 201);
  assert.match(nodes["#dfCountB"].textContent, /200/);
  nodes["#dfFilterB"].oninput({ target: { value: "#299" } });
  assert.match(nodes["#dfPickB"].innerHTML, /value="298"/);
  assert.match(nodes["#dfPickA"].innerHTML, /value="300"/);
});
