// Tests for Phase 02: cross-message value reconciliation (FinValueCheck, FinFlow mismatch status, normalization, mask invariance).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS = path.join(__dirname, "..", "js");
const { ORDER } = require("./load-fin-workbench-modules.js");
const extra = [
  "samples/bond-samples.js",
  "samples/carbon-samples.js",
  "samples/ccp-samples.js",
  "samples/demo-sample-registry.js",
  "ui/message-row-model.js",
];
const ctx = vm.createContext({
  T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, x) => p[x]),
  TextDecoder,
});
vm.runInContext(
  ORDER.concat(extra).map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { FinRows, FinFlow, FinDemos, FinCatalog, FinBlocks, FinValidate, FinMask, FinFlowMermaid, FinValueCheck: typeof FinValueCheck !== 'undefined' ? FinValueCheck : null };",
  ctx
);
const { FinRows, FinFlow, FinDemos, FinCatalog, FinMask, FinFlowMermaid, FinValueCheck } = ctx.M;

const sub = (t, re, to, nth) => {
  let n = 0;
  const out = t.replace(re, m => (++n === nth ? to : m));
  if (out === t) throw new Error("mutation missed " + re);
  return out;
};

const runChain = (text, tab) => {
  const a = FinRows.analyse(text, tab);
  const groups = FinFlow.build(a.msgs, { profile: tab, chks: a.chks, chains: a.chains });
  const issues = a.chks.flatMap(c => c.issues).filter(i => i.ruleId && i.ruleId.startsWith("fin.x-flow-"));
  return { a, groups, issues };
};

const b = FinDemos.text("bond-chain");
const c = FinDemos.text("carbon-chain");

// 6 mutation tests (must be red before FinValueCheck is implemented)
test("mutation 1: Bond 544 quantity changed 10000 -> 5000 flags fin.x-flow-value and mismatch", () => {
  const mutated = sub(b, /:36B::ESTT\/\/UNIT\/10000/g, ":36B::ESTT//UNIT/5000", 1);
  const { groups, issues } = runChain(mutated, "bond");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-value"), "expected fin.x-flow-value");
  assert.equal(groups[0].status, "mismatch");
});

test("mutation 2: Bond 544 security changed DEMB2601 -> DEMB2699 flags fin.x-flow-value and mismatch", () => {
  const mutated = sub(b, /:98A::ESET\/\/20260105(\r?\n):35B:\/VN\/DEMB2601/g, ":98A::ESET//20260105\n:35B:/VN/DEMB2699", 1);
  const { groups, issues } = runChain(mutated, "bond");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-value"), "expected fin.x-flow-value");
  assert.equal(groups[0].status, "mismatch");
});

test("mutation 3: Bond 544 settlement date changed 0105 -> 0109 flags fin.x-flow-value and mismatch", () => {
  const mutated = sub(b, /:98A::ESET\/\/20260105/g, ":98A::ESET//20260109", 1);
  const { groups, issues } = runChain(mutated, "bond");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-value"), "expected fin.x-flow-value");
  assert.equal(groups[0].status, "mismatch");
});

test("mutation 4: Bond 544 safekeeping account changed DEM0000001 -> DEM0000777 flags fin.x-flow-value and mismatch", () => {
  const mutated = sub(b, /:97A::SAFE\/\/DEM0000001/g, ":97A::SAFE//DEM0000777", 1);
  const { groups, issues } = runChain(mutated, "bond");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-value"), "expected fin.x-flow-value");
  assert.equal(groups[0].status, "mismatch");
});

test("mutation 5: Bond 598.222 REJT with MT544 still present flags fin.x-flow-rejected and mismatch", () => {
  const mutated = b.replace(/:25D::STAT\/\/CONF/g, ":25D::STAT//REJT");
  const { groups, issues } = runChain(mutated, "bond");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-rejected"), "expected fin.x-flow-rejected");
  assert.equal(groups[0].status, "mismatch");
});

test("mutation 6: Carbon 544 quantity changed 10 -> 7 flags fin.x-flow-value and mismatch", () => {
  const cq = /:36B::SETT\/\/[^\r\n]+/g;
  const hits = c.match(cq);
  const mutated = sub(c, cq, ":36B::SETT//UNIT/7", hits.length);
  const { groups, issues } = runChain(mutated, "carbon");
  assert.ok(issues.some(i => i.ruleId === "fin.x-flow-value"), "expected fin.x-flow-value");
  const g518 = groups.find(g => g.steps.some(s => s.mt === "O544"));
  assert.ok(g518 && g518.status === "mismatch");
});

test("all 3 *-chain samples remain ok with 0 fin.x-flow-* issues; ccp-chain MT198 carries rejected flag", () => {
  for (const [key, tab] of [["bond-chain", "bond"], ["carbon-chain", "carbon"], ["ccp-chain", "ccp"]]) {
    const { groups, issues } = runChain(FinDemos.text(key), tab);
    assert.equal(issues.length, 0, `${key} should have 0 fin.x-flow-* issues`);
    const sum = FinFlow.summary(groups);
    assert.equal(sum.mismatch, 0, `${key} should have 0 mismatch groups`);
    if (key === "ccp-chain") {
      assert.ok(groups.some(g => g.rejected && g.steps.some(s => s.role === "reject")), "ccp-chain MT198 should set rejected=true");
    }
  }
});

test("FinValueCheck normalization table and skip rules", () => {
  // 98A / 98C: first 8 valid YYYYMMDD digits; invalid/missing skipped.
  assert.equal(FinValueCheck.compareField("98A::ESET", "20260105", "20260105093000").equal, true);
  assert.equal(FinValueCheck.compareField("98A::ESET", "20260105", "20260109").equal, false);
  assert.equal(FinValueCheck.compareField("98A::ESET", "20260230", "20260105").comparable, false);
  assert.equal(FinValueCheck.compareField("98A::ESET", "", "20260105").comparable, false);

  // 36B: type + decimal comma; UNIT vs FAMT skipped.
  assert.equal(FinValueCheck.compareField("36B::ESTT", "UNIT/10000,", "UNIT/10000").equal, true);
  assert.equal(FinValueCheck.compareField("36B::ESTT", "UNIT/10,5", "UNIT/10,50").equal, true);
  assert.equal(FinValueCheck.compareField("36B::ESTT", "UNIT/10000", "UNIT/5000").equal, false);
  assert.equal(FinValueCheck.compareField("36B::ESTT", "UNIT/10000", "FAMT/10000").comparable, false);

  // 35B: ISIN 12 vs ISIN 12, local vs local after last slash; ISIN 12 vs local skipped.
  assert.equal(FinValueCheck.compareField("35B", "/VN/DEMB2601", "/XX/DEMB2601").equal, true);
  assert.equal(FinValueCheck.compareField("35B", "/VN/DEMB2601", "ISIN DEMB2601").equal, true);
  assert.equal(FinValueCheck.compareField("35B", "ISIN VN000DEMB260", "ISIN VN000DEMB260").equal, true);
  assert.equal(FinValueCheck.compareField("35B", "ISIN VN000DEMB260", "/VN/DEMB2601").comparable, false);

  // 97A / 25 / 50K / 59 / 70D::REGI: trimmed strings; empty skipped.
  assert.equal(FinValueCheck.compareField("FIAC/97A::SAFE", " DEM0000001 ", "DEM0000001").equal, true);
  assert.equal(FinValueCheck.compareField("FIAC/97A::SAFE", "DEM0000001", "").comparable, false);
  assert.equal(FinValueCheck.compareField("25", "VSDDEMXX.CM", "VSDDEMXX.PM").equal, false);

  // 32A: currency + amount, ignoring date; missing skipped.
  assert.equal(FinValueCheck.compareField("32A", "260105VND500000000,", "260109VND500000000,").equal, true);
  assert.equal(FinValueCheck.compareField("32A", "260105VND500000000,", "260105VND400000000,").equal, false);
  assert.equal(FinValueCheck.compareField("32A", "260105USD500000000,", "260105VND500000000,").equal, false);
  assert.equal(FinValueCheck.compareField("32A", "bad", "260105VND500000000,").comparable, false);
});

test("Carbon mt518.newm + mt518.corr + mt544 picks the corrected parent", () => {
  const pair = FinDemos.pair("carbon-diff");
  const mt544 = c.split("// O544-receive-against-payment.fin")[1];
  const combined = [pair.a, pair.b, mt544].join("\n");
  const { groups, issues } = runChain(combined, "carbon");
  assert.equal(issues.length, 0, "matching corr should have 0 mismatches");
  assert.equal(FinFlow.summary(groups).mismatch, 0);

  // Change qty on corr to 20 while 544 still has 10: best-match picks newm (0 diffs), never false-positives.
  const corr20 = pair.b.replace(":36B::SETT//UNIT/10", ":36B::SETT//UNIT/20");
  const r2 = runChain([pair.a, corr20, mt544].join("\n"), "carbon");
  assert.equal(r2.issues.length, 0);
});

test("mask invariance and Mermaid hides mismatched values", () => {
  const mutated = sub(b, /:97A::SAFE\/\/DEM0000001/g, ":97A::SAFE//DEM0000777", 1);
  const rawRes = runChain(mutated, "bond");
  const maskedText = FinMask.mask(mutated).text;
  const maskedRes = runChain(maskedText, "bond");
  assert.equal(FinFlow.summary(rawRes.groups).mismatch, 1);
  assert.equal(FinFlow.summary(maskedRes.groups).mismatch, 1, "masking must keep distinct accounts distinct and mismatch count equal");

  const mmd = FinFlowMermaid.render(rawRes.groups, { messages: rawRes.a.msgs, lang: "vi", mask: true });
  assert.ok(mmd.code.includes("97A#58;#58;SAFE"), "Mermaid note should list mismatched field name");
  assert.ok(!mmd.code.includes("DEM0000777") && !mmd.code.includes("DEM0000001"), "Mermaid note must never include values");
});

test("bond-mismatch sample opens reconcile with 1 mismatch group", () => {
  assert.equal(FinDemos.has("bond-mismatch"), true);
  assert.equal(FinDemos.mode("bond-mismatch"), "reconcile");
  const { groups } = runChain(FinDemos.text("bond-mismatch"), "bond");
  assert.equal(FinFlow.summary(groups).mismatch, 1);
});

test("NAKed outbound 598.222 REJT (even when loaded separately from its NAK echo) does not trigger fin.x-flow-rejected", () => {
  const mutated = b.replace(/:25D::STAT\/\/CONF/g, ":25D::STAT//REJT").replace("{451:0}", "{451:1}{405:[T98] DUPLICATE}");
  const { issues } = runChain(mutated, "bond");
  assert.equal(issues.some(i => i.ruleId === "fin.x-flow-rejected"), false);
});
