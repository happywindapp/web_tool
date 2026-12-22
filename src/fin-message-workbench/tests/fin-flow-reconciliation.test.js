// Flow reconciliation model tests: 3 demo chains (all ok), truncated flows (exact missing steps), NAK + ACK without echo, CCP flows.
// Run: node --test src/fin-message-workbench/tests/fin-flow-reconciliation.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FinBlocks, FinValidate, FinChain, FinFlow, FinCompose } = require("./load-fin-workbench-modules.js");
const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);

const SAMP = path.join(__dirname, "..", "js", "samples");
const sctx = vm.createContext({});
vm.runInContext(
  ["bond-samples.js", "carbon-samples.js", "ccp-samples.js", "demo-sample-registry.js"]
    .map(f => fs.readFileSync(path.join(SAMP, f), "utf8")).join("\n;\n")
    + "\n;globalThis.FinDemos = FinDemos;",
  sctx
);
const FinDemos = sctx.FinDemos;

const parseAndBuild = (text, profile) => {
  const msgs = FinBlocks.parse(text).messages;
  const chks = msgs.map(m => FinValidate.check(m, profile));
  return FinFlow.build(msgs, { profile, chks });
};

test("all 3 demo chains reconcile as complete (ok)", () => {
  for (const [key, tab] of [["bond-chain", "bond"], ["carbon-chain", "carbon"], ["ccp-chain", "ccp"]]) {
    const groups = parseAndBuild(FinDemos.text(key), tab);
    assert.ok(groups.length >= 1, `${key}: has groups`);
    for (const g of groups) {
      assert.equal(g.status, "ok", `${key} group ${g.key}: expected ok, got ${g.status} missing=${JSON.stringify(g.missing)} issues=${JSON.stringify(g.issues)}`);
      assert.equal(g.missing.length, 0);
      assert.equal(g.issues.length, 0);
    }
  }
});

test("FinFlow.build(messages) works with 1 argument (auto-detects profile)", () => {
  const msgs = FinBlocks.parse(FinDemos.text("bond-chain")).messages;
  const groups = FinFlow.build(msgs);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].status, "ok");
  assert.equal(groups[0].key, "DEMB2601-000001");
  assert.equal(groups[0].steps.length, 6);
});

test("bond-chain truncated: missing MT544 (buyer) or missing MT598.222 or missing ACK", () => {
  const rawMsgs = FinBlocks.parse(FinDemos.text("bond-chain")).messages.map(m => m.raw);
  // [0]=O518 (BUYI), [1]=I598.222, [2]=ACK, [3]=echo I598.222, [4]=O544, [5]=O546
  // Drop O544 and O546 → missing bond.mt544.link518 (not 546 because BUSE=BUYI)
  const noSettle = parseAndBuild(rawMsgs.slice(0, 4).join("\n"), "bond");
  assert.equal(noSettle.length, 1);
  assert.equal(noSettle[0].status, "missing");
  same(noSettle[0].missing.map(x => x.id), ["bond.mt544.link518"]);

  // Only O518 → missing both 598.222 and 544
  const only518 = parseAndBuild(rawMsgs[0], "bond");
  assert.equal(only518[0].status, "missing");
  same(only518[0].missing.map(x => x.id).sort(), ["bond.mt544.link518", "bond.mt598.222"]);

  // Drop ACK + echo (keep 518, 598.222, 544, 546) → outbound 598.222 missing ACK
  const noAck = parseAndBuild([rawMsgs[0], rawMsgs[1], rawMsgs[4], rawMsgs[5]].join("\n"), "bond");
  assert.equal(noAck[0].status, "missing");
  same(noAck[0].missing.map(x => x.id), ["ack"]);
  assert.equal(noAck[0].missing[0].forIndex, 1);
});

test("bond SELL 518 expects MT546 (not MT544); REJT 598.222 or 518 CANC closes settlement expectation", () => {
  const sell518 = FinCompose.compose("bond.mt518.newm").replace(":22H::BUSE//BUYI", ":22H::BUSE//SELL");
  const gSell = parseAndBuild(sell518, "bond");
  same(gSell[0].missing.map(x => x.id).sort(), ["bond.mt546.link518", "bond.mt598.222"]);

  // 518 + 598.222 REJT + ACK → closed, no missing 544/546
  const rejt222 = FinCompose.compose("bond.mt598.222").replace(":25D::STAT//CONF", ":25D::STAT//REJT");
  const ackRejt = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}" + rejt222;
  const gRejt = parseAndBuild([FinCompose.compose("bond.mt518.newm"), rejt222, ackRejt].join("\n"), "bond");
  assert.equal(gRejt[0].status, "ok");

  // 518 NEWM + 518 CANC → closed, ok
  const gCanc = parseAndBuild([FinCompose.compose("bond.mt518.newm"), FinCompose.compose("bond.mt518.canc")].join("\n"), "bond");
  assert.equal(gCanc[0].status, "ok");

  // Same TRRF with both BUYI and SELL 518: having only MT544 closes BUYI but still reports missing MT546 for SELL
  const buy518 = FinCompose.compose("bond.mt518.newm");
  const sell518Same = buy518.replace("VSD0000000010", "VSD0000000090").replace(":22H::BUSE//BUYI", ":22H::BUSE//SELL");
  const m544 = FinCompose.compose("bond.mt544.link518");
  const gBoth = parseAndBuild([buy518, sell518Same, m544].join("\n"), "bond");
  assert.equal(gBoth.length, 1);
  assert.equal(gBoth[0].status, "missing");
  assert.ok(gBoth[0].missing.some(x => x.id === "bond.mt546.link518"));
  assert.ok(!gBoth[0].missing.some(x => x.id === "bond.mt544.link518"));
});

test("carbon-chain truncated: drop ACK on 301 → missing ack; drop 544 → missing 305 and 544", () => {
  const rawMsgs = FinBlocks.parse(FinDemos.text("carbon-chain")).messages.map(m => m.raw);
  // [0]=I598.301, [1]=ACK, [2]=echo 301, [3]=O518 BUYI, [4]=O544
  const noAck301 = parseAndBuild(rawMsgs[0], "carbon");
  assert.equal(noAck301[0].status, "missing");
  same(noAck301[0].missing.map(x => x.id), ["ack"]);

  const no544 = parseAndBuild(rawMsgs[3], "carbon");
  assert.equal(no544[0].status, "missing");
  same(no544[0].missing.map(x => x.id).sort(), ["carbon.mt544.link518", "carbon.mt598.305"]);
});

test("CCP MT103 withdrawal / transfer flows: missing result, completed, rejected, 1-leg partial", () => {
  const ack = raw => "{1:F21VSDDEMXXAXXX0000000000}{4:{177:20260102 10:15:00}{451:0}}" + raw;
  const m103w = FinCompose.compose("ccp.mt103.margwith");
  const m900w = FinCompose.compose("ccp.mt900.margwith");
  const m198 = FinCompose.compose("ccp.mt198.rejt");

  // MT103 + ACK only → missing 900.margwith
  const gWait = parseAndBuild([m103w, ack(m103w)].join("\n"), "ccp");
  assert.equal(gWait[0].status, "missing");
  same(gWait[0].missing.map(x => x.id), ["ccp.mt900.margwith"]);

  // MT103 + ACK + 900.margwith → ok
  assert.equal(parseAndBuild([m103w, ack(m103w), m900w].join("\n"), "ccp")[0].status, "ok");

  // MT103 + ACK + 198.rejt → ok (closed by rejection)
  assert.equal(parseAndBuild([m103w, ack(m103w), m198].join("\n"), "ccp")[0].status, "ok");

  // MT103 SETLTRNF + ACK + 900 only → missing 910.setltrnf
  const m103t = FinCompose.compose("ccp.mt103.setltrnf");
  const m900t = FinCompose.compose("ccp.mt900.setltrnf");
  const m910t = FinCompose.compose("ccp.mt910.setltrnf");
  const gPart = parseAndBuild([m103t, ack(m103t), m900t].join("\n"), "ccp");
  assert.equal(gPart[0].status, "missing");
  same(gPart[0].missing.map(x => x.id), ["ccp.mt910.setltrnf"]);
  assert.equal(parseAndBuild([m103t, ack(m103t), m900t, m910t].join("\n"), "ccp")[0].status, "ok");
});

test("NAK (with code + meaning), ACK without echo, and broken demos", () => {
  // NAK with code T32
  const nakRaw = FinCompose.compose("bond.ack", { nak: true });
  const gNak = parseAndBuild(nakRaw, "bond");
  assert.equal(gNak[0].status, "error");
  assert.equal(gNak[0].issues[0].kind, "nak");
  assert.equal(gNak[0].issues[0].code, "T32");
  assert.ok(Array.isArray(gNak[0].issues[0].meaning) && gNak[0].issues[0].meaning[0].length > 0);

  // Standalone ACK without echo
  const ackOnly = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}";
  const gNoEcho = parseAndBuild(ackOnly, "bond");
  assert.equal(gNoEcho[0].status, "missing");
  same(gNoEcho[0].missing.map(x => x.id), ["ack-no-echo"]);

  // Broken demos surface NAK / errors / missing
  const bBroken = parseAndBuild(FinDemos.text("bond-broken"), "bond");
  assert.ok(bBroken.some(g => g.issues.some(x => x.kind === "nak" && x.code === "T32")));
  assert.ok(bBroken.some(g => g.missing.some(x => x.id === "ack")));
  const ccpBroken = parseAndBuild(FinDemos.text("ccp-broken"), "ccp");
  assert.ok(ccpBroken.some(g => g.issues.some(x => x.kind === "nak" && x.code === "T98")));
});

test("FinChain.link preserves chains/chainOf/links and exposes groups", () => {
  const msgs = FinBlocks.parse(FinDemos.text("carbon-chain")).messages;
  const r = FinChain.link(msgs);
  assert.equal(r.chains.length, 2);
  assert.equal(r.groups.length, 2);
  const single = FinBlocks.parse(FinCompose.compose("ccp.mt598.903")).messages;
  const r1 = FinChain.link(single);
  assert.equal(r1.chains.length, 0);
  assert.equal(r1.groups.length, 1);
  same(r1.groups[0], [0]);
});
