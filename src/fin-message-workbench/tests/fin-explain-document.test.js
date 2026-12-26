// Unit tests for FinExplainDoc (single-message explanation document: Markdown escaping, sequence grouping, telex, VI/EN, ACK/NAK, fileStem).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { VnTelex, FinBlocks, FinValidate, FinExplainDoc } = require("./load-fin-workbench-modules");

const ROOT = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

const sampleCtx = vm.createContext({});
vm.runInContext(["js/samples/bond-samples.js", "js/samples/carbon-samples.js", "js/samples/ccp-samples.js"].map(read).join("\n;\n") + "\n;globalThis.S = { BondSamples, CarbonSamples, CcpSamples };", sampleCtx);
const { BondSamples, CarbonSamples, CcpSamples } = sampleCtx.S;

const checkOne = (raw, tab) => {
  const res = FinBlocks.parse(raw);
  const m = res.messages[0];
  const chk = FinValidate.check(m, tab);
  return { m, chk };
};

test("FinExplainDoc builds valid Markdown for 1 message per tab + ACK + NAK", () => {
  const cases = [
    ["bond", BondSamples.chain()],
    ["carbon", CarbonSamples.chain()],
    ["ccp", CcpSamples.chain()],
  ];
  for (const [tab, text] of cases) {
    const res = FinBlocks.parse(text);
    const first = res.messages.find(x => x.kind !== "ack");
    const chk = FinValidate.check(first, tab);
    const doc = FinExplainDoc.build(first, chk, "vi");
    const md = FinExplainDoc.toMarkdown(doc);
    assert.ok(md.startsWith("# "));
    assert.ok(doc.rows.length > 0);
    assert.ok(!doc.rows.some(r => r.key === ":16R:" || r.key === ":16S:"), `${tab}: 16R/16S must be skipped from rows`);
    assert.ok(!/\| :16[RS]: \|/.test(md), `${tab}: 16R/16S must not appear as table rows`);
  }

  // ACK and NAK
  const ackRaw = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:0}}";
  const nakRaw = "{1:F21VSDDEMXXASTP0001000205}{4:{177:20260102 10:15:00}{451:1}{405:[T98] REQUESTID is duplicated}}";
  const a1 = checkOne(ackRaw, "bond");
  const dAck = FinExplainDoc.build(a1.m, a1.chk, "vi");
  assert.equal(dAck.ack.status, "ACK");
  assert.match(dAck.fileStem, /^ACK_/);
  assert.match(FinExplainDoc.toMarkdown(dAck), /## Trạng thái ACK\/NAK/);

  const n1 = checkOne(nakRaw, "bond");
  const dNak = FinExplainDoc.build(n1.m, n1.chk, "en");
  assert.equal(dNak.ack.status, "NAK");
  assert.equal(dNak.ack.code, "T98");
  assert.match(dNak.fileStem, /^NAK_/);
  assert.match(FinExplainDoc.toMarkdown(dNak), /## ACK\/NAK status/);
  assert.ok(!VI.test(FinExplainDoc.toMarkdown(dNak)), "EN NAK markdown must not leak Vietnamese");
});

test("FinExplainDoc escapes pipes, angle brackets and multiline values without breaking Markdown table", () => {
  const raw = [
    "{1:F01VSDSVN01AXXX0001000001}{2:O5181000260102VSDSVN01AXXX00010000012601021000N}{4:",
    ":16R:GENL",
    ":20C::SEME//VSD|0001<X>",
    ":23G:NEWM",
    ":70E::TPRO//LINE1|PIPE",
    "LINE2 <tag> & MORE",
    ":16S:GENL",
    "-}",
  ].join("\n");
  const { m, chk } = checkOne(raw, "bond");
  const md = FinExplainDoc.toMarkdown(FinExplainDoc.build(m, chk, "vi"));
  const row = md.split("\n").find(l => l.includes(":70E::TPRO"));
  assert.ok(row, "70E row missing");
  assert.ok(row.includes("LINE1\\|PIPE<br>LINE2 &lt;tag&gt; &amp; MORE"), `unexpected escaping: ${row}`);
  const unescapedPipes = row.replace(/\\\|/g, "").match(/\|/g).length;
  assert.equal(unescapedPipes, 5, "GFM 4-column row must keep exactly 5 unescaped pipes");
});

test("FinExplainDoc decodes Vietnamese telex and keeps EN output free of Vietnamese", () => {
  const telexText = VnTelex.encode("NGƯỜI MUA").text;
  const raw = [
    "{1:F01VSDSVN01AXXX0001000001}{2:O5441000260102VSDSVN01AXXX00010000012601021000N}{4:",
    ":16R:GENL",
    ":20C::SEME//VSD0000000042",
    ":23G:NEWM",
    ":16S:GENL",
    ":16R:TRADDET",
    ":35B:ISIN VNDEMB260101",
    ":98A::SETT//20260105",
    `:70E::SPRO//${telexText}`,
    ":16S:TRADDET",
    "-}",
  ].join("\n");
  const { m, chk } = checkOne(raw, "bond");
  const dVi = FinExplainDoc.build(m, chk, "vi");
  assert.equal(dVi.fileStem, "MT544_VSD0000000042");
  const r70 = dVi.rows.find(r => r.key === ":70E::SPRO");
  assert.ok(r70 && /NGƯỜI MUA/.test(r70.value), `expected decoded Vietnamese, got: ${r70 && r70.value}`);

  // Clean EN sample from Carbon chain (no Vietnamese user payload)
  const cRes = FinBlocks.parse(CarbonSamples.chain());
  const cMsg = cRes.messages.find(x => x.kind !== "ack");
  const cChk = FinValidate.check(cMsg, "carbon");
  const enMd = FinExplainDoc.toMarkdown(FinExplainDoc.build(cMsg, cChk, "en", { say: x => x.ruleId }));
  assert.ok(!VI.test(enMd), `EN markdown leaked Vietnamese:\n${enMd.split("\n").filter(l => VI.test(l)).join("\n")}`);
});

test("FinExplainDoc groups fields by nested sequence path", () => {
  const raw = BondSamples.chain();
  const m518 = FinBlocks.parse(raw).messages.find(x => x.b2 && x.b2.mt === "518");
  assert.ok(m518, "BondSamples.chain() should contain MT518");
  const chk = FinValidate.check(m518, "bond");
  const doc = FinExplainDoc.build(m518, chk, "vi");
  assert.ok(doc.groups.some(g => g.seq === "GENL"), "should have GENL group");
  assert.ok(doc.groups.some(g => g.seq.includes("/")), "should include nested sequence path");
  assert.ok(doc.fileStem.startsWith("MT518_"));
});
