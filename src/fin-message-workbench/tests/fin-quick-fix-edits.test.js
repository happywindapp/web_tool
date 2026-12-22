// Unit tests for FinQuickFix: every whitelisted rule (before/after, issue disappears, no new errors), non-whitelist rejection, CRLF offsets, overlaps, fixAll multi-round.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const M = require("./load-fin-workbench-modules");

const { FinBlocks, FinValidate, FinQuickFix } = M;

// Load BondSamples to verify bond-broken + {451:0}}} end-to-end.
const bondCtx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "samples", "bond-samples.js"), "utf8") + ";globalThis.BondSamples = BondSamples;", bondCtx);

const BASE_MSG = [
  "{1:F01VSDDEMXXASTP0001000205}{2:I598VSDSVN01XXXN}{4:",
  ":20:DEM0000000005",
  ":12:222",
  ":77E:TRADE",
  ":16R:GENL",
  ":23G:NEWM",
  ":16R:LINK",
  ":20C::PREV//VSD0000000010",
  ":16S:LINK",
  ":16R:STAT",
  ":20C::RELA//DEMB2601-000001",
  ":25D::STAT//CONF",
  ":16S:STAT",
  ":16S:GENL",
  "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}",
].join("\n");

const allIssues = (text, profile = "bond") => {
  const res = FinBlocks.parse(text);
  return res.issues.concat(res.messages.flatMap(m => FinValidate.check(m, profile).issues));
};

const errorsOf = (text, profile = "bond") => allIssues(text, profile).filter(x => x.level === "error");

function assertRuleFixed(ruleId, brokenText, profile = "bond") {
  const before = allIssues(brokenText, profile);
  const hit = before.find(x => x.ruleId === ruleId);
  assert.ok(hit, `expected ${ruleId} before fix; got: ${before.map(x => x.ruleId).join(", ")}`);
  const e = FinQuickFix.edit(brokenText, hit);
  assert.ok(e, `expected an edit for ${ruleId}`);
  const { text: afterText, fixes } = FinQuickFix.apply(brokenText, [e]);
  assert.equal(fixes.length, 1);
  assert.equal(fixes[0].ruleId, ruleId);
  const after = allIssues(afterText, profile);
  assert.ok(!after.some(x => x.ruleId === ruleId), `${ruleId} still present after fix`);
  const beforeErrs = before.filter(x => x.level === "error" && x.ruleId !== ruleId).map(x => x.ruleId);
  const afterErrs = after.filter(x => x.level === "error").map(x => x.ruleId);
  assert.deepEqual(afterErrs, beforeErrs, `fixing ${ruleId} should not introduce new errors`);
  return afterText;
}

test("quick-fix: fin.brace-extra removes extra }", () => {
  const ack = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}}" + BASE_MSG;
  const fixed = assertRuleFixed("fin.brace-extra", ack);
  assert.ok(fixed.startsWith("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}{1:F01"));
  assert.equal(errorsOf(fixed).length, 0);
});

test("quick-fix: fin.trailing-space trims trailing spaces", () => {
  const txt = BASE_MSG.replace(":20:DEM0000000005", ":20:DEM0000000005   ");
  const fixed = assertRuleFixed("fin.trailing-space", txt);
  assert.equal(fixed, BASE_MSG);
});

test("quick-fix: fin.trailing-tab trims trailing tab (and preceding spaces)", () => {
  const txt = BASE_MSG.replace(":20:DEM0000000005", ":20:DEM0000000005 \t");
  const fixed = assertRuleFixed("fin.trailing-tab", txt);
  assert.equal(fixed, BASE_MSG);
});

test("quick-fix: fin.tab-inside replaces tab with one space", () => {
  const txt = BASE_MSG.replace(":16S:GENL", ":70D::REAS//DEMO\tNOTE\n:16S:GENL");
  const fixed = assertRuleFixed("fin.tab-inside", txt);
  assert.ok(fixed.includes(":70D::REAS//DEMO NOTE\n"));
});

test("quick-fix: fin.tag-indent removes leading indentation before tag", () => {
  const txt = BASE_MSG.replace(":12:222", "   :12:222");
  const fixed = assertRuleFixed("fin.tag-indent", txt);
  assert.equal(fixed, BASE_MSG);
});

test("quick-fix: fin.zero-width removes zero-width / BOM characters", () => {
  const txt = "\uFEFF" + BASE_MSG.replace(":12:222", ":12:2\u200B22");
  const res = FinQuickFix.fixAll(txt, t => allIssues(t));
  assert.equal(res.text, BASE_MSG);
  assert.equal(res.fixes.length, 2);
  assert.ok(!allIssues(res.text).some(x => x.ruleId === "fin.zero-width"));
});

test("quick-fix: fin.b5-no-tng appends {TNG:} before closing } of block 5", () => {
  const txt = BASE_MSG.replace("{TNG:}}", "}");
  const fixed = assertRuleFixed("fin.b5-no-tng", txt);
  assert.equal(fixed, BASE_MSG);
});

test("quick-fix: fin.subfield-gap strips whitespace between sub-fields while keeping values", () => {
  const txt = BASE_MSG.replace("{5:{MAC:00000000}{CHK:000000000000}{TNG:}}", "{5: {MAC:00000000}  {CHK:000000000000}\n {TNG:} }");
  const fixed = assertRuleFixed("fin.subfield-gap", txt);
  assert.equal(fixed, BASE_MSG);
  // Gap only in the middle (no trailing space before closing }) must not duplicate following sub-fields.
  const midGap = BASE_MSG.replace("{MAC:00000000}{CHK:", "{MAC:00000000} {CHK:");
  const fixedMid = assertRuleFixed("fin.subfield-gap", midGap);
  assert.equal(fixedMid, BASE_MSG);
  // ACK block 4 keeps space inside {177:YYYYMMDD HH:MM:SS}
  const ack = "{1:F21VSDDEMXXASTP0001000205}{4: {177:20260102 10:15:00} {451:0} }" + BASE_MSG;
  const fixedAck = assertRuleFixed("fin.subfield-gap", ack);
  assert.ok(fixedAck.startsWith("{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}{1:F01"));
});

test("quick-fix: fin.block-gap removes whitespace between blocks of the same message", () => {
  const txt = BASE_MSG.replace("}{2:", "}  \n {2:");
  const fixed = assertRuleFixed("fin.block-gap", txt);
  assert.equal(fixed, BASE_MSG);
});

test("quick-fix: fin.nfd normalizes line to NFC", () => {
  const nfdLine = ":70D::REAS//DEMO E\u0301COLE";
  const txt = BASE_MSG.replace(":16S:GENL", nfdLine + "\n:16S:GENL");
  const fixed = assertRuleFixed("fin.nfd", txt);
  assert.ok(fixed.includes(":70D::REAS//DEMO \u00C9COLE\n"));
});

test("quick-fix: fin.mixed-eol normalizes to majority EOL (CRLF or LF)", () => {
  const crlfMaj = BASE_MSG.replace(/\n/g, "\r\n").replace("\r\n:12:222", "\n:12:222");
  const fixedCrlf = assertRuleFixed("fin.mixed-eol", crlfMaj);
  assert.equal(FinBlocks.parse(fixedCrlf).eol, "CRLF");

  const lfMaj = BASE_MSG.replace("\n:12:222", "\r\n:12:222");
  const fixedLf = assertRuleFixed("fin.mixed-eol", lfMaj);
  assert.equal(FinBlocks.parse(fixedLf).eol, "LF");
});

test("quick-fix: non-whitelisted rules return null and are untouched by fixAll", () => {
  const bad = BASE_MSG.replace("F01VSDDEMXXASTP0001000205", "F01VSDDEMXX");
  const issues = allIssues(bad);
  const b1Err = issues.find(x => x.ruleId === "fin.b1-format");
  assert.ok(b1Err);
  assert.equal(FinQuickFix.canFix(b1Err), false);
  assert.equal(FinQuickFix.edit(bad, b1Err), null);
  const res = FinQuickFix.fixAll(bad, t => allIssues(t));
  assert.equal(res.fixes.length, 0);
  assert.equal(res.text, bad);
});

test("quick-fix: CRLF offsets + overlapping issues + multi-round fixAll apply from end to start cleanly", () => {
  const dirty = [
    "{1:F21VSDDEMXXASTP0001000205}{4: {177:20260102 10:15:00} {451:0}}}}" + "{1:F01VSDDEMXXASTP0001000205} {2:I598VSDSVN01XXXN}{4:",
    ":20:DEM0000000005  ",
    "\t:12:222\t",
    ":77E:TRADE",
    ":16R:GENL",
    ":23G:NEWM",
    ":16R:LINK",
    ":20C::PREV//VSD0000000010",
    ":16S:LINK",
    ":16R:STAT",
    ":20C::RELA//DEMB2601-000001",
    ":25D::STAT//CONF",
    ":16S:STAT",
    ":16S:GENL",
    "-}{5: {MAC:00000000} {CHK:000000000000} }",
  ].join("\r\n").replace("\r\n:16S:GENL", "\n:16S:GENL");

  const res = FinQuickFix.fixAll(dirty, t => allIssues(t));
  assert.ok(res.fixes.length >= 7, `expected >= 7 fixes, got ${res.fixes.length}`);
  const remaining = allIssues(res.text).filter(x => FinQuickFix.canFix(x));
  assert.equal(remaining.length, 0, `fixable issues remained: ${remaining.map(x => x.ruleId).join(", ")}`);
  assert.equal(errorsOf(res.text).length, 0);
  assert.equal(FinBlocks.parse(res.text).eol, "CRLF");
});

test("quick-fix: bond-broken + {451:0}}} fixes only whitelisted issues and preserves other errors", () => {
  const broken = bondCtx.BondSamples.broken()
    .replace("{451:1}{405:[T32] DEMO FORMAT ERROR}}", "{451:1}{405:[T32] DEMO FORMAT ERROR}}}")
    .replace(":12:222", "  :12:222  ");
  const beforeNonFix = allIssues(broken).filter(x => !FinQuickFix.canFix(x)).map(x => x.ruleId).sort();
  const res = FinQuickFix.fixAll(broken, t => allIssues(t));
  assert.ok(res.fixes.length >= 3);
  const afterAll = allIssues(res.text);
  assert.equal(afterAll.filter(x => FinQuickFix.canFix(x)).length, 0);
  const afterNonFix = afterAll.filter(x => !FinQuickFix.canFix(x)).map(x => x.ruleId).sort();
  assert.deepEqual(afterNonFix, beforeNonFix);
});
