// Identifier + validator + spec-deviation rules on fake messages built from catalog defaults. Run: node --test src/fin-message-workbench/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { FinBlocks, FinCatalog, FinCompose, FinValidate, FinIdentify, FinDevRules, FinFormatCheck } = require("./load-fin-workbench-modules.js");

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
// Default of a type with LF line ends, then a text edit; returns the validator result of the first message.
const build = (typeId, edit = s => s, extra = {}) => {
  const t = FinCatalog.type(typeId);
  const text = edit(FinCompose.compose(typeId, { eol: "\n", ...extra }));
  const r = FinBlocks.parse(text);
  return { r, m: r.messages[0], ...FinValidate.check(r.messages[0], extra.profile || t.profile) };
};
const ids = c => c.issues.map(x => x.ruleId);
const swap = (from, to) => s => { assert.ok(s.includes(from), `fixture lacks ${from}`); return s.replace(from, to); };

test("every catalog dev/bug entry has a detector or a documented reason", () => {
  const all = FinCatalog.profiles().flatMap(p => p.dev).concat(FinCatalog.types().flatMap(t => t.dev || []));
  for (const d of all) assert.ok(FinDevRules.has(d.id), `no detector for ${d.id}`);
});

test("missing mandatory field ⇒ error; seller qualifiers stand in for buyer ones", () => {
  const c = build("bond.mt518.newm", swap(":36B::CONF//UNIT/10000\n", ""));
  const miss = c.issues.find(x => x.ruleId === "fin.field-missing");
  assert.equal(miss.level, "error");
  same(miss.params, { key: "36B::CONF", seq: "CONFDET" });
  const seller = build("bond.mt518.newm", s => swap(":95R::BUYR//", ":95R::SELL//")(swap(":95P::REAG//", ":95P::DEAG//")(s)));
  assert.ok(!ids(seller).some(r => r.startsWith("fin.field")), ids(seller).join());
  const typo = build("bond.mt518.newm", swap(":95R::BUYR//", ":95R::BUYX//"));
  assert.ok(ids(typo).includes("fin.field-missing") && ids(typo).includes("fin.field-unexpected"), "unknown qualifier never stands in");
});

test("unexpected field, field in another sequence", () => {
  const c = build("bond.mt598.222", swap(":25D::STAT//CONF", ":25D::STAT//CONF\n:94G::ADDR//X\n:98A::PREP//20260102"));
  const un = c.issues.find(x => x.ruleId === "fin.field-unexpected");
  same(un.params, { key: "94G::ADDR", seq: "GENL/STAT" });
  assert.ok(!ids(c).includes("fin.field-seq"), "98A::PREP is listed in opt ⇒ allowed anywhere");
  const moved = build("bond.mt598.201.confirm", swap(":25D::IPRC//PACK\n", ":25D::IPRC//PACK\n:22H::ACCT//AOPN\n"));
  same(moved.issues.find(x => x.ruleId === "fin.field-seq").params, { key: "22H::ACCT", seq: "STAT", want: "GENL" });
});

test("format, date, length, charset, enum", () => {
  assert.equal(build("ccp.mt598.911", swap(":98A::PREP//20260102", ":98A::PREP//20260231")).issues.find(x => x.ruleId === "fin.date").level, "error");
  const long = build("bond.mt598.222", swap(":20:DEM0000000005", ":20:DEM00000000000005"));
  assert.equal(long.issues.find(x => x.ruleId === "fin.length").level, "error", "own reference must fit 16x");
  const at = build("bond.mt598.201", swap("demo(at)example.com", "demo@example.com"));
  same(at.issues.find(x => x.ruleId === "fin.charset").params, { c: "@" });
  const fmt = build("bond.mt544.link518", swap(":36B::ESTT//UNIT/10000", ":36B::ESTT//UNIT/10A00"));
  same(fmt.issues.find(x => x.ruleId === "fin.format").params, { key: "36B::ESTT", fmt: "4!c/15d" });
  const en = build("bond.mt598.222", swap(":25D::STAT//CONF", ":25D::STAT//XXXX"));
  same(en.issues.find(x => x.ruleId === "fin.enum").params, { value: "XXXX", key: "25D::STAT" });
  const narrative = "A".repeat(36);
  const line = build("ccp.mt598.912", swap(":70D::REAS//HUY XAC NHAN KY QUY", ":70D::REAS//" + narrative));
  assert.equal(line.issues.find(x => x.ruleId === "fin.line-length").level, "warn");
  assert.ok(!build("bond.mt518.newm", swap(":98A::SETT//20260105", ":98A::SETT//2026-01-05")).issues.some(x => x.level === "error" && x.ruleId !== "fin.date"));
});

test("layout per sequence instance, time, reference slashes", () => {
  const get = (c, id) => c.issues.filter(x => x.ruleId === id);
  const rep = build("bond.mt518.newm", swap(":23G:NEWM\n", ":23G:NEWM\n:23G:NEWM\n"));
  same(get(rep, "fin.field-repeat").map(x => [x.level, x.params]), [["error", { key: "23G", n: 2, max: 1, seq: "GENL" }]]);
  const ord = build("bond.mt518.newm", s => s.replace(/(:20C::SEME[^\n]*\n)(:23G:NEWM\n)/, "$2$1"));
  same(get(ord, "fin.field-order").map(x => x.params), [{ key: "20C::SEME", prev: "23G" }]);
  same(ids(build("bond.mt518.newm")).filter(x => /field-(repeat|order)|fin\.time|ref-slash/.test(x)), [], "two LINK blocks are separate instances");
  same(get(build("bond.mt518.newm", swap("//20260102093000", "//20260102250000")), "fin.time").map(x => x.params), [{ value: "250000" }]);
  const q = build("bond.mt518.newm", swap(":98A::SETT//", ":98A::sett//"));
  same(q.issues.filter(x => x.line === get(q, "fin.qual-format")[0].line).map(x => x.ruleId), ["fin.qual-format"], "no follow-on noise on the broken line");
  for (const ref of ["/DEM0000000005", "DEM0000000005/", "DEM00//0000005"]) {
    same(get(build("bond.mt598.222", swap(":20:DEM0000000005", ":20:" + ref)), "fin.ref-slash").map(x => x.level), ["error"], ref);
  }
});

test("SWIFT format notation", () => {
  const ok = (fmt, v) => FinFormatCheck.check(fmt, v);
  assert.equal(ok(":4!c//4!c/3!a15d", "ACTU/VND100000,"), null);
  assert.equal(ok("[ISIN1!e12!c][/2!a/32x]", "ISIN VN0DEMB26001"), null);
  assert.equal(ok("[ISIN1!e12!c][/2!a/32x]", "/VN/DEMB2601"), null);
  assert.equal(ok("6!n3!a15d", "260102VND500000000,"), null);
  assert.equal(ok("[N]3!a15d", "NVND1000"), null);
  assert.equal(ok("4*35x", "\nLINE"), null, "blank first line of VSD narratives");
  same(ok("16x", "A".repeat(17)), { rule: "length", fmt: "16x" });
  same(ok("2*35x", "A".repeat(40)), { rule: "line", fmt: "2*35x" });
  same(ok("2*35x", "A\nB\nC"), { rule: "length", fmt: "2*35x" });
  same(ok("8!n", "2026010"), { rule: "format", fmt: "8!n" });
  assert.equal(ok("73*35x", "BALANCE\nRPTID:1"), null, "77E is 73 lines");
  same(ok("6!n3!a15d", "260102VND123456789012345,"), { rule: "length", fmt: "6!n3!a15d" }, "15d counts the comma");
  assert.equal(ok(":4!c/[8c]/4!c/2!a/30x", "IDNO/VN/0123"), null, "95S without issuer");
  assert.equal(ok(":4!c/[8c]/4!c/2!a/30x", "VISD/IDNO/VN/0123"), null);
  assert.ok(FinFormatCheck.validDate("20240229") && !FinFormatCheck.validDate("20230229") && FinFormatCheck.validDate("260102"));
});

test("spec deviation: system variant ⇒ warn with the entry id, spec variant ⇒ silent, covered parser warning dropped", () => {
  const code = build("bond.mt598.001.open");
  const dev = code.issues.find(x => x.ruleId === "bond.dev.22h-single-colon");
  assert.equal(dev.level, "warn");
  assert.equal(dev.params.dev, "bond.dev.22h-single-colon");
  assert.ok(!ids(code).includes("fin.qual-single-colon"), "parser warning explained by the dev entry");
  const spec = build("bond.mt598.001.open", swap(":22H:ACCT//AOPE", ":22H::ACCT//AOPE"));
  assert.ok(!ids(spec).includes("bond.dev.22h-single-colon"));
  assert.equal(spec.identity.type.id, "bond.mt598.001.open");
  const tpro = build("bond.mt518.newm", swap(":70E::TPRO//", ":70E::SPRO//"));
  assert.ok(!ids(tpro).includes("bond.dev.518-tpro") && !ids(tpro).some(r => r.startsWith("fin.field")), ids(tpro).join());
  const bug = build("carbon.mt598.309", swap(":70D::REAS//DEMO REASON", ":70D::REAS//"));
  assert.ok(ids(bug).includes("carbon.bug.309-empty-reas") && !ids(bug).includes("fin.empty-field"));
  assert.ok(!ids(build("bond.mt518.newm")).includes("fin.empty-field"), "20C::PREV / 70E::TPRO may be empty");
});

test("identity: unknown type keeps fields, unsampled flag, other-tab hint, tab padding", () => {
  const unk = build("bond.mt598.222", swap(":12:222", ":12:999"));
  assert.equal(unk.identity.type, null);
  same(unk.issues.find(x => x.ruleId === "fin.type-unknown").params, { head: "I598", sub: ".999", profile: "bond" });
  assert.ok(unk.m.fields.length > 5);
  assert.equal(build("bond.mt542").identity.sampled, false);
  assert.equal(build("bond.mt544.link518").identity.sampled, true);
  const carbonInBond = build("carbon.mt518.newm", s => s, { profile: "bond" });
  assert.equal(carbonInBond.identity.other, "carbon");
  assert.ok(ids(carbonInBond).includes("fin.profile-other"));
  assert.equal(build("carbon.mt542").identity.other, null, "Carbon 542 goes to VSDSVN01 by design");
  const padded = build("carbon.mt518.newm", swap(":23G:NEWM", ":23G:NEWM\t\t\t"));
  assert.equal(padded.identity.type.id, "carbon.mt518.newm");
  assert.ok(ids(padded).includes("fin.trailing-tab"));
  const ack = FinBlocks.parse(FinCompose.compose("ccp.ack", { nak: true })).messages[0];
  assert.equal(FinIdentify.identify(ack, "ccp").type.id, "ccp.ack");
});

test("receiver that is no VSD BIC of the tab ⇒ warn", () => {
  const c = build("bond.mt598.222", swap("{2:I598VSDSVN01XXXN}", "{2:I598VSDDEMXXXXXXN}"));
  assert.ok(ids(c).includes("fin.vsd-bic"));
});
