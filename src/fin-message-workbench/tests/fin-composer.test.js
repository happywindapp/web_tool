// Composer round trip for every catalog type of the 3 tabs: compose(defaults) ⇒ parse ⇒ same type, 0 errors. Run: node --test src/fin-message-workbench/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { FinBlocks, FinCatalog, FinCompose, FinValidate, FinIdentify, VnTelex } = require("./load-fin-workbench-modules.js");

const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const parseOne = (text, profile) => {
  const r = FinBlocks.parse(text);
  return { r, m: r.messages[0], c: FinValidate.check(r.messages[0], profile) };
};
// Warnings a default may carry: parser dialect of the tab, catalog dev/bug entries, and catalog gaps listed in phase-02 Bàn giao.
const DIALECT = new Set(["fin.b2-receiver-11", "fin.b2-output-short"]);
const CATALOG_GAPS = new Set([]);

test("every type of the 3 tabs: default ⇒ parse ⇒ own type, 0 errors, only expected warnings", () => {
  const types = FinCatalog.types();
  assert.equal(types.length, 78);
  for (const t of types) for (const nak of t.ack ? [false, true] : [false]) {
    const { r, c } = parseOne(FinCompose.compose(t.id, { nak }), t.profile);
    assert.equal(r.messages.length, 1, t.id);
    assert.equal(c.identity.type && c.identity.type.id, t.id, t.id);
    same(c.issues.filter(x => x.level === "error").map(x => x.ruleId), [], t.id);
    for (const x of c.issues) {
      const ok = DIALECT.has(x.ruleId) || /^[a-z]+\.(dev|bug)\./.test(x.ruleId) || CATALOG_GAPS.has(`${t.id} ${x.ruleId} ${x.params.key}`);
      assert.ok(ok, `${t.id}: unexpected ${x.ruleId} ${JSON.stringify(x.params)}`);
    }
  }
});

test("values by field index replace the default; multi-line values follow the tab EOL", () => {
  const t = FinCatalog.type("carbon.mt598.301"), list = FinCatalog.fields(t);
  const i20 = list.findIndex(f => f.key === "20"), iName = list.findIndex(f => f.key === "95Q::INVE");
  const name = FinCompose.encodeText("Công ty Demo & Co", false).text;
  const text = FinCompose.compose(t.id, { values: { [i20]: "DEM0000000999", [iName]: name + "\nLINE 2" } });
  const { m, c } = parseOne(text, "carbon");
  const v = FinIdentify.view(m);
  assert.equal(v.get("20"), "DEM0000000999");
  assert.equal(v.get("95Q::INVE"), "C?oo?ng ty Demo ?_38? Co\nLINE 2");
  assert.equal(VnTelex.decode(v.get("95Q::INVE")), "Công ty Demo & Co\nLINE 2");
  assert.equal(c.identity.type.id, t.id);
  assert.ok(!text.includes("\r"), "out messages use LF");
  assert.ok(!text.endsWith("\n"), "no trailing newline");
});

test("EOL per tab and direction, member BIC substitution", () => {
  assert.ok(FinCompose.compose("bond.mt544.link518").includes("\r\n"), "VSD returns CRLF");
  assert.ok(!FinCompose.compose("ccp.mt910.margdepo").includes("\r"), "CCP uses LF");
  const text = FinCompose.compose("bond.mt598.201", { memberBic: "VSDDEMAB" });
  assert.ok(!text.includes("VSDDEMXX") && text.includes("{1:F01VSDDEMABASTP"));
  assert.equal(parseOne(text, "bond").c.identity.type.id, "bond.mt598.201");
});

test("ACK / NAK wraps the echoed original", () => {
  const echo = FinCompose.compose("bond.mt598.222");
  const r = FinBlocks.parse(FinCompose.compose("bond.ack", { nak: true, echo }));
  assert.equal(r.messages.length, 2);
  assert.equal(r.messages[0].ack.status, "NAK");
  assert.equal(r.messages[0].ack.code, "T32");
  assert.equal(r.messages[1].ackIndex, 0);
  assert.equal(FinValidate.check(r.messages[1], "bond").identity.type.id, "bond.mt598.222");
});

test("encodeText keeps '/' as separator unless free text; reports characters VSD rejects", () => {
  assert.equal(FinCompose.encodeText("UNIT/10000").text, "UNIT/10000");
  assert.equal(FinCompose.encodeText("12/3 Lê Lợi", true).text, "12?_?3 L?ee? L?owj?i");
  assert.equal(FinCompose.encodeText("a@b.vn").text, "a(at)b.vn");
  const r = FinCompose.encodeText("A/B_C");
  assert.equal(r.text, "A/B_C");
  same(r.bad, [{ index: 3, char: "_" }]);
});

test("nextRef and file names follow the tab conventions", () => {
  assert.equal(FinCompose.nextRef("DEM0000000009"), "DEM0000000010");
  assert.equal(FinCompose.nextRef("2026010200099"), "2026010200100");
  assert.equal(FinCompose.nextRef("99"), "100");
  assert.equal(FinCompose.nextRef("ABC"), "ABC1");
  const ms = 1767225600000;
  assert.equal(FinCompose.fileName("bond.mt598.222", FinCompose.compose("bond.mt598.222"), ms), `${ms}.fin`);
  assert.equal(FinCompose.fileName("ccp.mt103.margwith", FinCompose.compose("ccp.mt103.margwith"), ms), "I103_2026010200007.fin");
  assert.equal(FinCompose.fileName("ccp.mt910.margdepo", FinCompose.compose("ccp.mt910.margdepo"), ms), "O910_2026010200003.fin");
  assert.equal(FinCompose.fileName("bond.mt544.link518", FinCompose.compose("bond.mt544.link518"), ms), "O544_VSD0000000011.fin");
});

test("ACK/NAK values replace body fields by index; null drops the field", () => {
  const nak = FinCompose.compose("bond.ack", { nak: true, values: { 1: "0", 2: null } });
  assert.ok(nak.includes("{451:0}"));
  assert.equal(nak.includes("{405:"), false);
});
