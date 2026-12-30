// Read mode pure parts: FinRows.analyse/csv/toJson on the samples, and the share payload (mask, member BIC never written).
// Run: node --test src/fin-message-workbench/tests/read-mode-row-model-and-share-payload.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const MEMBER = "QZXWVNVX";
let masking = true;
const extra = ["samples/bond-samples.js", "samples/carbon-samples.js", "samples/ccp-samples.js", "samples/demo-sample-registry.js",
  "ui/message-row-model.js", "ui/share-link-demo-and-export.js"];
const ctx = vm.createContext({
  T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, x) => p[x]),
  FinFilter: { get: () => ({ types: ["bond.ack"], onlyBad: true, chain: null, memberBic: MEMBER }) },
  FinMember: { all: () => [MEMBER] },
  DataMasking: { on: () => masking },
});
vm.runInContext(ORDER.concat(extra).map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { FinRows, FinLink, FinDemos, FinBlocks };", ctx);
const { FinRows, FinLink, FinDemos } = ctx.M;

test("analyse: every sample gets a catalog type, unknown only in the broken ones", () => {
  for (const key of FinDemos.keys) {
    const a = FinRows.analyse(FinDemos.text(key), FinDemos.tab(key));
    assert.ok(a.rows.length > 0, key);
    assert.equal(a.rows.length, a.chks.length);
    const unknown = a.rows.filter(r => r.unknown).length;
    if (key.endsWith("-broken")) assert.equal(unknown, 1, key);
    else assert.equal(unknown, 0, `${key}: ${a.rows.filter(r => r.unknown).map(r => r.type)}`);
    for (const r of a.rows) assert.ok(r.type && r.typeKey, `${key} #${r.n}`);
  }
});

test("analyse: ACK row is labelled by status and joins its original's chain", () => {
  const a = FinRows.analyse(FinDemos.text("bond-chain"), "bond");
  const ack = a.rows.find(r => r.mt === "F21");
  assert.equal(ack.type, "ACK");
  assert.ok(ack.chain >= 0 && a.rows[3].chain === ack.chain);
});

test("analyse: ★ mine follows the member BIC (ACK through its echo); none without one", () => {
  const text = FinDemos.text("bond-chain");
  assert.ok(FinRows.analyse(text, "bond", { member: "VSDDEMXX" }).rows.every(r => r.mine));
  assert.ok(FinRows.analyse(text, "bond").rows.every(r => !r.mine));
  assert.ok(FinRows.analyse(text, "bond", { member: MEMBER }).rows.every(r => !r.mine));
});

test("analyse: a validator crash becomes an error on that message only", () => {
  const vmGlobal = vm.runInContext("FinValidate", ctx), check = vmGlobal.check;
  vmGlobal.check = () => { throw new Error("boom"); };
  const orig = console.error; console.error = () => {};
  try {
    const a = FinRows.analyse(FinDemos.text("ccp-chain"), "ccp");
    assert.ok(a.chks.every(c => c.issues.some(x => x.ruleId === "ui.check-failed" && x.params.msg === "boom")));
  } finally { vmGlobal.check = check; console.error = orig; }
});

test("csv: BOM, wire values kept as =\"…\", formulas defused, quotes escaped", () => {
  const out = FinRows.csv(["#", "Ref"], [[1, "000123"], [2, "1000000000,"], [3, "2026-01-05"], [4, "=SUM(A1)"], [5, 'say "hi", ok'], [6, "123456789012"]]);
  assert.equal(out.charCodeAt(0), 0xFEFF);
  const lines = out.slice(1).split("\r\n");
  assert.deepEqual(lines, ["#,Ref", '1,"=""000123"""', '2,"=""1000000000,"""', '3,"=""2026-01-05"""', "4,'=SUM(A1)", '5,"say ""hi"", ok"', '6,"=""123456789012"""']);
});

test("csv: values that only start like a date/time stay plain text (no formula, no column shift)", () => {
  const out = FinRows.csv(["a", "b"], [['12:34",=1+1,"x', "40:33 Field :20: is too long"], ["20240101 x\"&HYPERLINK(\"u\")", "2026-01-05 10:15:00"]]);
  const lines = out.slice(1).split("\r\n");
  assert.deepEqual(lines.slice(1), ['"12:34"",=1+1,""x",40:33 Field :20: is too long', '"20240101 x""&HYPERLINK(""u"")","=""2026-01-05 10:15:00"""']);
});

test("toJson: headers, fields with decoded text, tree by field index, type, issues", () => {
  const a = FinRows.analyse(FinDemos.text("bond-chain"), "bond");
  const j = FinRows.toJson(a.msgs[0], a.chks[0], x => x.ruleId);
  assert.equal(j.type.id, "bond.mt518.newm");
  assert.ok(j.b1.startsWith("F01") && j.b2.startsWith("O518"));
  assert.equal(j.tree[0].seq, "GENL");
  assert.ok(j.tree[0].fields.every(k => Number.isInteger(k) && j.fields[k]));
  assert.ok(j.issues.every(x => x.message === x.ruleId));
  const ack = FinRows.toJson(a.msgs[2], a.chks[2]);
  assert.equal(ack.ack.status, "ACK");
  assert.equal(ack.ack.echo, 4);
});

test("share payload: masked text, member BIC never in opts/extras, reserved keys win", () => {
  const text = FinDemos.text("carbon-chain") + `\n// note ${MEMBER}`;
  const s = { tab: "carbon", mode: "compose", text, sel: 2, extra: { type: "carbon.mt598.301", values: [MEMBER, `x ${MEMBER}XXX`], memberBic: MEMBER, text: "evil", tab: "ccp" } };
  const plain = FinLink.payload(s, false), masked = FinLink.payload(s, true);
  assert.equal(plain.text, text);
  assert.notEqual(masked.text, text);
  assert.ok(!masked.text.includes(MEMBER), "a ⚙ BIC left outside the masked fields is replaced too");
  assert.equal(masked.opts.mask, true);
  for (const p of [plain, masked]) {
    assert.equal(p.tab, "carbon");
    assert.ok(!("memberBic" in p) && !("memberBic" in p.opts));
    assert.ok(!JSON.stringify({ ...p, text: "" }).includes(MEMBER), JSON.stringify(p.opts) + JSON.stringify(p.values));
    assert.deepEqual(p.opts.types, ["bond.ack"]);
    assert.equal(p.values[0], "VSDDEMXX");
  }
  assert.equal(FinBlocksCount(masked.text), FinBlocksCount(text));
});

test("masking switched off: the link carries the data as it is, the ⚙ list itself still stays out", () => {
  masking = false;
  try {
    const p = FinLink.payload({ tab: "carbon", mode: "compose", text: MEMBER, sel: 0, extra: { values: [MEMBER], memberBic: MEMBER } }, FinLink.masked());
    assert.equal(FinLink.masked(), false);
    assert.equal(p.text, MEMBER);
    assert.equal(p.values[0], MEMBER);
    assert.ok(!("memberBic" in p));
  } finally { masking = true; }
});

test("mask: text outside the messages (FIX, notes, file dividers) is dropped, messages and their order kept", () => {
  const msgs = splitRaws(FinDemos.text("bond-chain"));
  const text = "// file a.fin\n" + msgs[0] + "\n8=FIX.4.4\x019=5\x0135=D\x01\n" + msgs[1] + "\r\nnote 0123456789\n";
  const out = FinLink.maskText(text);
  assert.equal(FinBlocksCount(out), 2);
  for (const bad of ["// file", "8=FIX", "note 0123456789"]) assert.ok(!out.includes(bad), bad);
  assert.ok(out.startsWith("{1:"));
});

function splitRaws(t) { return ctx.M.FinBlocks.parse(t).messages.map(m => m.raw); }

test("share payload: outside read mode a sample/empty read text is left out", () => {
  const sample = FinDemos.text("carbon-chain"), base = { tab: "carbon", sel: 0, extra: { type: "carbon.mt598.301" } };
  for (const mask of [false, true]) {
    assert.ok(!("text" in FinLink.payload({ ...base, mode: "compose", text: sample }, mask)));
    assert.ok(!("text" in FinLink.payload({ ...base, mode: "compose", text: "  " }, mask)));
    assert.equal(typeof FinLink.payload({ ...base, mode: "compose", text: sample + "\n" + sample }, mask).text, "string");
    assert.equal(typeof FinLink.payload({ ...base, mode: "read", text: sample }, mask).text, "string");
  }
});

function FinBlocksCount(t) { return ctx.M.FinBlocks.parse(t).messages.length; }

test("share payload: the SAMPLE tag of a mode extra never reaches the link", () => {
  const extra = { type: "carbon.mt598.301", values: {}, [FinLink.SAMPLE]: true };
  const p = FinLink.payload({ tab: "carbon", mode: "compose", text: "", sel: 0, extra }, false);
  assert.equal(p.type, "carbon.mt598.301");
  assert.equal(Object.getOwnPropertySymbols(p).length, 0);
  assert.equal(JSON.stringify(p).includes("sample"), false);
});

test("share payload: opts.q keeps search unmasked (with member BIC scrubbed) and masks PII/field terms when masked", () => {
  const prevGet = ctx.FinFilter.get;
  try {
    ctx.FinFilter.get = () => ({ types: [], onlyBad: false, chain: null, q: `MT=544 SEME=${MEMBER}001 97A=001C999999` });
    const plain = FinLink.payload({ tab: "bond", mode: "read", text: FinDemos.text("bond-chain"), sel: 0 }, false);
    const masked = FinLink.payload({ tab: "bond", mode: "read", text: FinDemos.text("bond-chain"), sel: 0 }, true);
    assert.equal(plain.opts.q, "MT=544 SEME=VSDDEMXX001 97A=001C999999");
    assert.equal(masked.opts.q, "MT=544");
    ctx.FinFilter.get = () => ({ types: [], onlyBad: false, chain: null, q: "SEME=VSD0000000010" });
    const maskedAll = FinLink.payload({ tab: "bond", mode: "read", text: FinDemos.text("bond-chain"), sel: 0 }, true);
    assert.equal("q" in maskedAll.opts, false);
  } finally { ctx.FinFilter.get = prevGet; }
});

test("maskPair + diff share payload: consistent tokens across A/B, drops outside lines, scrubs ⚙ member BIC", () => {
  const pair = FinDemos.pair("carbon-diff");
  assert.ok(pair && pair.a && pair.b);
  assert.equal(FinDemos.isDiffSample(pair.a, pair.b), true);
  assert.equal(FinDemos.isDiffSample(pair.a, pair.a), false);

  const rawA = `// file-a.fin\n${pair.a.replaceAll("VSDDEMXX", MEMBER)}\n8=FIX.4.4\x019=5\x0135=D\x01`;
  const rawB = `// file-b.fin\n${pair.b.replaceAll("VSDDEMXX", MEMBER)}\nnote secret`;
  const m = FinLink.maskPair(rawA, rawB);
  assert.equal(m.dropped, 4);
  assert.ok(!m.a.includes(MEMBER) && !m.b.includes(MEMBER));
  assert.ok(!m.a.includes("// file") && !m.a.includes("8=FIX") && !m.b.includes("note secret"));
  // Same account in A and B maps to the exact same masked token (so masked diff stays faithful).
  const accA = m.a.match(/:70D::REGI\/\/(\S+)/)[1];
  const accB = m.b.match(/:70D::REGI\/\/(\S+)/)[1];
  assert.equal(accA, accB);
  assert.notEqual(accA, "DEM0000001");

  // Payload for mode:"diff" omits sample read text and keeps {mode:"diff", a, b} with ⚙ BIC scrubbed.
  const p = FinLink.payload({ tab: "carbon", mode: "diff", text: FinDemos.text("carbon-chain"), sel: 0, extra: { a: rawA, b: rawB, ignoreTech: true } }, false);
  assert.equal(p.mode, "diff");
  assert.equal("text" in p, false);
  assert.equal(p.ignoreTech, true);
  assert.ok(!p.a.includes(MEMBER) && !p.b.includes(MEMBER));
});
