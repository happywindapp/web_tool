// Pure unit tests for Phase 05 FinDiff (field-level diff: reordered fields, repeated fields, repeated sequences, different MTs, Block 1/2/3/5, sent vs VSD echo "I + MIR" + ignoreTech).
// Run: node --test src/fin-message-workbench/tests/fin-field-diff.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FinBlocks, FinDiff, ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const sampleCtx = vm.createContext({});
vm.runInContext(
  ORDER.concat(["samples/bond-samples.js", "samples/carbon-samples.js", "samples/ccp-samples.js", "samples/demo-sample-registry.js"])
    .map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n") + "\n;globalThis.S = { FinDemos, FinDiff, FinBlocks };",
  sampleCtx,
);

const B1 = "{1:F01VSDDEMXXASTP0001000205}";
const B2_I = "{2:I598VSDSVN01XXXN}";
const B5 = "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}";

test("reordered fields inside the same sequence are treated as identical (not diff)", () => {
  const a = [B1, B2_I, "{4:\n", ":16R:CONFDET\n", ":98C::TRAD//20260102093000\n", ":98A::SETT//20260105\n", ":90B::DEAL//VND100000\n", ":19A::SETT//VND1000000\n", ":16S:CONFDET\n", B5].join("");
  const b = [B1, B2_I, "{4:\n", ":16R:CONFDET\n", ":19A::SETT//VND1000000\n", ":98A::SETT//20260105\n", ":90B::DEAL//VND100000\n", ":98C::TRAD//20260102093000\n", ":16S:CONFDET\n", B5].join("");
  const res = FinDiff.compare(a, b);
  assert.equal(res.summary.changed, 0);
  assert.equal(res.summary.diff, 0);
  assert.equal(res.summary.onlyA, 0);
  assert.equal(res.summary.onlyB, 0);
  assert.ok(res.rows.filter(r => r.section === "B4").every(r => r.state === "same"));
});

test("repeated fields inside a sequence pair by occurrence order (1st, 2nd, 3rd)", () => {
  const a = [B1, B2_I, "{4:\n", ":16R:REGDET\n", ":70E::ADTX//LINE ONE\n", ":70E::ADTX//LINE TWO\n", ":16S:REGDET\n", B5].join("");
  const b = [B1, B2_I, "{4:\n", ":16R:REGDET\n", ":70E::ADTX//LINE ONE\n", ":70E::ADTX//LINE TWO CHANGED\n", ":70E::ADTX//LINE THREE\n", ":16S:REGDET\n", B5].join("");
  const res = FinDiff.compare(a, b);
  const adtx = res.rows.filter(r => r.tag === "70E" && r.qual === "ADTX");
  assert.equal(adtx.length, 3);
  assert.deepEqual([...adtx].map(r => [r.occ, r.state, r.a, r.b]), [
    [1, "same", "LINE ONE", "LINE ONE"],
    [2, "diff", "LINE TWO", "LINE TWO CHANGED"],
    [3, "onlyB", null, "LINE THREE"],
  ]);
});

test("repeated sequences keep separate sequence paths (no cross-sequence false pairing)", () => {
  const a = [B1, "{2:O5441015260102VSDDEMXXAXXX00010000012601021016N}{4:\n",
    ":16R:SETDET\n",
    ":16R:SETPRTY\n", ":95P::PSET//VSDSVN01\n", ":97A::SAFE//DEM0000001\n", ":16S:SETPRTY\n",
    ":16R:SETPRTY\n", ":95P::DEAG//VSDDEMXX\n", ":97A::SAFE//DEM0000002\n", ":16S:SETPRTY\n",
    ":16S:SETDET\n", B5].join("");
  // Remove 97A::SAFE from SETPRTY #1 while keeping SETPRTY #2 untouched, and add a 3rd SETPRTY.
  const b = [B1, "{2:O5441015260102VSDDEMXXAXXX00010000012601021016N}{4:\n",
    ":16R:SETDET\n",
    ":16R:SETPRTY\n", ":95P::PSET//VSDSVN01\n", ":16S:SETPRTY\n",
    ":16R:SETPRTY\n", ":95P::DEAG//VSDDEMXX\n", ":97A::SAFE//DEM0000002\n", ":16S:SETPRTY\n",
    ":16R:SETPRTY\n", ":95P::BUYR//VSDDEMXX\n", ":16S:SETPRTY\n",
    ":16S:SETDET\n", B5].join("");
  const res = FinDiff.compare(a, b);
  const safe1 = res.rows.find(r => r.path === "SETDET/SETPRTY" && r.tag === "97A" && r.qual === "SAFE");
  const safe2 = res.rows.find(r => r.path === "SETDET/SETPRTY[2]" && r.tag === "97A" && r.qual === "SAFE");
  const buyr3 = res.rows.find(r => r.path === "SETDET/SETPRTY[3]" && r.tag === "95P" && r.qual === "BUYR");
  assert.equal(safe1.state, "onlyA");
  assert.equal(safe1.a, "DEM0000001");
  assert.equal(safe2.state, "same");
  assert.equal(safe2.a, "DEM0000002");
  assert.equal(buyr3.state, "onlyB");
  assert.equal(buyr3.b, "VSDDEMXX");
});

test("different MT types (MT544 vs MT546) compare cleanly with sameMt=false", () => {
  const base = (mt, party) => [
    `{1:F01VSDSVN01AXXX0001000001}{2:O${mt}1015260102VSDDEMXXAXXX00010000012601021016N}{4:`,
    ":16R:GENL", ":20C::SEME//VSD0000000011", ":23G:NEWM", ":16S:GENL",
    ":16R:SETDET", ":16R:SETPRTY", `:95P::${party}//VSDDEMXX`, ":97A::SAFE//DEM0000002", ":16S:SETPRTY", ":16S:SETDET",
    B5,
  ].join("\n");
  const res = FinDiff.compare(base("544", "DEAG"), base("546", "REAG"));
  assert.equal(res.meta.sameMt, false);
  assert.equal(res.meta.mtA, "O544");
  assert.equal(res.meta.mtB, "O546");
  const mtRow = res.rows.find(r => r.section === "B2" && r.tag === "mt");
  assert.equal(mtRow.state, "diff");
  assert.equal(mtRow.a, "544");
  assert.equal(mtRow.b, "546");
  assert.equal(res.rows.find(r => r.tag === "95P" && r.qual === "DEAG").state, "onlyA");
  assert.equal(res.rows.find(r => r.tag === "95P" && r.qual === "REAG").state, "onlyB");
  assert.equal(res.rows.find(r => r.tag === "97A" && r.qual === "SAFE").state, "same");
});

test("Block 1, Block 3, Block 5 compare by parsed components (including empty {TNG:} presence)", () => {
  const a = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{3:{108:REF001}{119:STP}}{4:\n:20:DEM0001\n-}{5:{MAC:00000000}{CHK:111111111111}{TNG:}}";
  const b = "{1:F01VSDDEMXXASTP0002000999}{2:I598VSDSVN01XXXN}{3:{108:REF002}{121:11111111-1111-4111-8111-111111111111}}{4:\n:20:DEM0002\n-}{5:{MAC:00000000}{CHK:222222222222}}";
  const res = FinDiff.compare(a, b);
  assert.equal(res.rows.find(r => r.section === "B1" && r.tag === "ltAddress").state, "same");
  assert.equal(res.rows.find(r => r.section === "B1" && r.tag === "session").state, "diff");
  assert.equal(res.rows.find(r => r.section === "B1" && r.tag === "sequence").state, "diff");
  assert.equal(res.rows.find(r => r.section === "B3" && r.tag === "108").state, "diff");
  assert.equal(res.rows.find(r => r.section === "B3" && r.tag === "119").state, "onlyA");
  assert.equal(res.rows.find(r => r.section === "B3" && r.tag === "121").state, "onlyB");
  assert.equal(res.rows.find(r => r.section === "B5" && r.tag === "MAC").state, "same");
  assert.equal(res.rows.find(r => r.section === "B5" && r.tag === "CHK").state, "diff");
  const tng = res.rows.find(r => r.section === "B5" && r.tag === "TNG");
  assert.equal(tng.state, "onlyA");
  assert.equal(tng.a, "");
  assert.equal(tng.b, null);

  // With ignoreTech: B1 session/sequence, B5, and :20: are ignored; B3 still shows diffs.
  const ign = FinDiff.compare(a, b, { ignoreTech: true });
  assert.equal(ign.rows.some(r => r.section === "B5"), false);
  assert.equal(ign.rows.some(r => r.tag === "20"), false);
  assert.equal(ign.rows.some(r => r.section === "B1" && (r.tag === "session" || r.tag === "sequence")), false);
  assert.equal(ign.summary.changed, 3); // B3: 108, 119, 121
});

test("sent message vs VSD echo dialect 'I + MIR': only Block 2 + tech fields differ; ignoreTech=true gives 0 diff", () => {
  const sent = [
    "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{4:",
    ":20:DEM0000000005", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM",
    ":16R:LINK", ":20C::PREV//VSD0000000010", ":16S:LINK",
    ":16R:STAT", ":20C::RELA//DEMB2601-000001", ":25D::STAT//CONF", ":16S:STAT", ":16S:GENL",
    "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}",
  ].join("\n");
  const echo = [
    "{1:F01VSDDEMXXASTP0002000999}{2:I5981015260102VSDDEMXXASTP00010002052601021016N}{4:",
    ":20:DEM0000000099", ":12:222", ":77E:TRADE", ":16R:GENL", ":23G:NEWM",
    ":16R:LINK", ":20C::PREV//VSD0000000010", ":16S:LINK",
    ":16R:STAT", ":20C::RELA//DEMB2601-000001", ":25D::STAT//CONF", ":16S:STAT", ":16S:GENL",
    "-}{5:{MAC:11111111}{CHK:ABCDEF123456}{TNG:}}",
  ].join("\n");

  const full = FinDiff.compare(sent, echo);
  const changed = full.rows.filter(r => r.state !== "same");
  assert.ok(changed.length > 0);
  // Every non-same row is either in Block 2 or a technical field (B1 session/seq, B5, :20:).
  assert.ok(changed.every(r => r.section === "B2" || r.tech), JSON.stringify(changed));
  assert.ok(changed.some(r => r.section === "B2" && r.tag === "mir"));

  const clean = FinDiff.compare(sent, echo, { ignoreTech: true });
  assert.equal(clean.summary.changed, 0, JSON.stringify(clean.rows.filter(r => r.state !== "same")));
  assert.equal(clean.summary.diff, 0);
  assert.equal(clean.summary.onlyA, 0);
  assert.equal(clean.summary.onlyB, 0);
  assert.ok(clean.summary.ignoredTech >= 10);
});

test("ignoreTech still catches receiver/sender BIC differences on same-layout messages", () => {
  const iBond = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{4:\n:20:DEM1\n:12:222\n-}";
  const iCarbon = "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN03XXXN}{4:\n:20:DEM2\n:12:222\n-}";
  const res = FinDiff.compare(iBond, iCarbon, { ignoreTech: true });
  assert.equal(res.summary.changed, 1);
  assert.equal(res.rows.find(r => r.state === "diff").tag, "receiver");

  const o1 = "{1:F01VSDSVN01AXXX0001000001}{2:O5181015260102VSDSVN01AXXX00010000012601021016N}{4:\n:20C::SEME//A\n:23G:NEWM\n-}";
  const o2 = "{1:F01VSDSVN03AXXX0001000002}{2:O5181020260102VSDSVN03AXXX00010000022601021021N}{4:\n:20C::SEME//B\n:23G:NEWM\n-}";
  const resO = FinDiff.compare(o1, o2, { ignoreTech: true });
  assert.deepEqual([...resO.rows].filter(r => r.state !== "same").map(r => `${r.section}.${r.tag}`), ["B1.ltAddress", "B2.sender"]);
});

test("ACK/NAK system block 4, FinMessage object input, onlyDiff option, and empty inputs", () => {
  const ack1 = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}";
  const nak2 = "{1:F21VSDDEMXXASTP0001000206}{4:{177:20260102 10:16:00}{451:1}{405:[T32] FORMAT ERROR}}";
  const parsedA = FinBlocks.parse(ack1).messages[0], parsedB = FinBlocks.parse(nak2).messages[0];
  const res = FinDiff.compare(parsedA, parsedB, { ignoreTech: true, onlyDiff: true });
  assert.equal(res.meta.sameMt, true);
  assert.deepEqual([...res.rows].map(r => [r.tag, r.state]), [["451", "diff"], ["405", "onlyB"]]);

  const empty = FinDiff.compare("", "");
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.summary.total, 0);
  assert.equal(empty.meta.hasA, false);
});

test("all 3 diff demos (bond-diff, carbon-diff, ccp-diff) use fake data and behave as expected", () => {
  const { FinDemos, FinDiff: D } = sampleCtx.S;
  const bond = FinDemos.pair("bond-diff");
  assert.ok(D.compare(bond.a, bond.b).summary.changed > 0);
  assert.equal(D.compare(bond.a, bond.b, { ignoreTech: true }).summary.changed, 0);

  const carbon = FinDemos.pair("carbon-diff");
  const cRes = D.compare(carbon.a, carbon.b, { ignoreTech: true });
  assert.ok(cRes.summary.diff >= 2 && cRes.summary.same > 5);

  const ccp = FinDemos.pair("ccp-diff");
  const pRes = D.compare(ccp.a, ccp.b, { ignoreTech: true });
  assert.equal(pRes.meta.sameMt, false);
  assert.ok(pRes.summary.diff >= 3);

  for (const k of ["bond-diff", "carbon-diff", "ccp-diff"]) {
    const p = FinDemos.pair(k);
    assert.ok(p.a.includes("VSDDEMXX") && p.b.includes("VSDDEMXX"), k);
  }
});
