// Tests for Group 1–4 enhancements: FinLogExtract, FinBatchCheck, FinReply.buildEdit, FinTotals, FinZip, FinFlow latency, FinQuery security/NAK stats, and FinComposeQa.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const { FinBlocks, FinCatalog, FinValidate, FinCompose, FinComposeQa, FinReply, FinLogExtract, FinBatchCheck, FinTotals, FinZip, FinFlow, FinQuery } = require("./load-fin-workbench-modules.js");

const sampleCtx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "..", "js", "samples", "bond-samples.js"), "utf8") + ";\n"
  + fs.readFileSync(path.join(__dirname, "..", "js", "samples", "ccp-samples.js"), "utf8") + ";\n"
  + "globalThis.S = { BondSamples, CcpSamples };",
  sampleCtx
);
const { BondSamples, CcpSamples } = sampleCtx.S;

function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const rawBuf = Buffer.from(e.data, "utf8");
    const compBuf = e.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = e.deflate ? 8 : 0;

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034B50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, compBuf);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014B50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + compBuf.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

test("FinLogExtract: unescapes JSON-wrapped \\r\\n messages and ignores clean .fin", () => {
  const m1 = FinCompose.compose("bond.mt598.222");
  const m2 = FinCompose.compose("bond.mt544.link518");
  assert.equal(FinLogExtract.detect(m1), null);

  const jsonLog = `{"ts":"2026-12-23T09:00:00Z","payload":${JSON.stringify(m1)}}\n{"payload":${JSON.stringify(m2)}}`;
  const hit = FinLogExtract.detect(jsonLog);
  assert.ok(hit);
  assert.equal(hit.kind, "escaped");
  assert.equal(hit.count, 2);
  assert.equal(FinBlocks.parse(hit.text).messages.length, 2);

  // Escaped quote inside a JSON-wrapped message must not truncate extraction.
  const quoted = m1.replace("DEMO", 'DE"MO');
  const hitQ = FinLogExtract.detect(JSON.stringify({ msg: quoted }));
  assert.ok(hitQ && hitQ.count === 1);
  assert.equal(FinBlocks.parse(hitQ.text).messages.length, 1);
});

test("FinLogExtract: strips timestamp log prefixes around a raw .fin block", () => {
  const raw = FinCompose.compose("ccp.mt103.margwith");
  const wrapped = raw.split(/\r?\n/).map(l => `2026-12-23 09:30:01 INFO stp: ${l}`).join("\n");
  const hit = FinLogExtract.detect(wrapped);
  assert.ok(hit);
  assert.equal(hit.kind, "log-prefixed");
  assert.equal(hit.count, 1);
  assert.equal(FinBlocks.parse(hit.text).messages.length, 1);
});

test("FinBatchCheck: flags duplicate outbound refs (fin.dup-ref) and exact duplicate messages (fin.dup-msg) while ignoring ACK echoes", () => {
  const m1 = FinCompose.compose("bond.mt598.222");
  const m2 = FinCompose.compose("bond.mt598.222", { values: { 5: "REJT" } }); // same :20:, different body
  const ackWithEcho = FinCompose.compose("bond.ack", { echo: m1 });

  const parsed = FinBlocks.parse([m1, m2, m1, ackWithEcho].join("\n"));
  const chks = parsed.messages.map(m => FinValidate.check(m, "bond"));
  FinBatchCheck.apply(parsed.messages, chks);

  assert.equal(chks[0].issues.some(x => x.ruleId.startsWith("fin.dup")), false);
  assert.equal(chks[1].issues.some(x => x.ruleId === "fin.dup-ref"), true);
  assert.equal(chks[2].issues.some(x => x.ruleId === "fin.dup-msg"), true);
  // ACK + its echo (#3, #4) must not be flagged as duplicates
  assert.equal(chks[3].issues.some(x => x.ruleId.startsWith("fin.dup")), false);
  assert.equal(chks[4].issues.some(x => x.ruleId.startsWith("fin.dup")), false);
});

test("FinReply.buildEdit: opens any non-ACK message in Compose and protects foreign member BIC", () => {
  const raw = FinCompose.compose("ccp.mt103.margwith", { memberBic: "OTHERVNX" });
  const msg = FinBlocks.parse(raw).messages[0];
  const built = FinReply.buildEdit(msg, { profileId: "ccp", memberBic: "MYMEMVNX" });
  assert.ok(built);
  assert.equal(built.type, "ccp.mt103.margwith");
  assert.equal(JSON.stringify(built.state).includes("OTHERVNX"), false);
  assert.equal(FinReply.buildEdit(FinBlocks.parse(FinCompose.compose("ccp.ack")).messages[0], { profileId: "ccp" }), null);
});

test("FinTotals: separates quantities and cash by MT (including 598 sub-code), skips ACK echoes, and keeps only latest live MT518", () => {
  const t518 = FinCatalog.type("bond.mt518.newm");
  const buseIdx = FinCatalog.fields(t518).findIndex(f => f.key === "22H::BUSE");
  const buy = FinCompose.compose("bond.mt518.newm");
  const sell = FinCompose.compose("bond.mt518.newm", { values: { [buseIdx]: "SELL" } });
  const ack = FinCompose.compose("bond.ack", { echo: buy });
  const msgs = FinBlocks.parse([buy, sell, ack].join("\n")).messages;

  const totals = FinTotals.compute(msgs);
  assert.equal(totals.counted, 2);
  assert.equal(totals.skippedEcho, 1);
  assert.equal(totals.replaced, 0);
  assert.equal("qty" in totals, false);
  assert.equal("cash" in totals, false);
  assert.equal(totals.byType.length, 1);
  assert.equal(totals.byType[0].mt, "518");
  assert.equal(totals.byType[0].count, 2);
  assert.equal(totals.byType[0].qty.length, 1);
  assert.equal(totals.byType[0].cash.length, 1);
  assert.equal(totals.byType[0].cash[0].ccy, "VND");
  assert.ok(totals.byType[0].cash[0].buy > 0 && totals.byType[0].cash[0].sell > 0);
  assert.equal(totals.byType[0].cash[0].total, totals.byType[0].cash[0].buy + totals.byType[0].cash[0].sell);

  // bond-chain: 518, 544, 546 each 10,000 UNIT — never summed to 30,000.
  const bondMsgs = FinBlocks.parse(BondSamples.chain()).messages;
  const bondTotals = FinTotals.compute(bondMsgs);
  assert.deepEqual(JSON.parse(JSON.stringify(bondTotals.byType.map(x => [x.mt, x.qty[0] && x.qty[0].total]))), [
    ["518", 10000],
    ["544", 10000],
    ["546", 10000],
  ]);

  // ccp-chain: 598.903, 900, 910 separated by MT/sub-code.
  const ccpMsgs = FinBlocks.parse(CcpSamples.chain()).messages;
  const ccpTotals = FinTotals.compute(ccpMsgs);
  assert.deepEqual(JSON.parse(JSON.stringify(ccpTotals.byType.map(x => [x.mt, x.cash[0] && x.cash[0].total]))), [
    ["598.903", 500000000],
    ["900", 200000000],
    ["910", 500000000],
  ]);

  // MT518 orig + corr with same TRRF + BUSE ⇒ only corr counted, replaced = 1; orig + canc ⇒ 0 counted, replaced = 1.
  const corr518 = FinCompose.compose("carbon.mt518.newm");
  const tCorr518 = FinCatalog.type("carbon.mt518.corr");
  const cQtyIdx = FinCatalog.fields(tCorr518).findIndex(f => f.key === "36B::CONF");
  const cCashIdx = FinCatalog.fields(tCorr518).findIndex(f => f.key === "19A::SETT");
  const corr2 = FinCompose.compose("carbon.mt518.corr", { values: { [cQtyIdx]: "UNIT/20000", [cCashIdx]: "VND2000000000" } });
  const corrMsgs = FinBlocks.parse([corr518, corr2].join("\n")).messages;
  const corrTotals = FinTotals.compute(corrMsgs);
  assert.equal(corrTotals.replaced, 1);
  assert.equal(corrTotals.counted, 1);
  assert.equal(corrTotals.byType[0].qty[0].total, 20000);

  const canc518 = FinCompose.compose("carbon.mt518.canc");
  const cancMsgs = FinBlocks.parse([corr518, canc518].join("\n")).messages;
  const cancTotals = FinTotals.compute(cancMsgs);
  assert.equal(cancTotals.replaced, 1);
  assert.equal(cancTotals.counted, 0);
  assert.equal(cancTotals.byType.length, 0);
});

test("FinZip: extracts Store and Deflate .fin entries, ignores non-fin and __MACOSX", async () => {
  const finA = FinCompose.compose("bond.mt598.222");
  const finB = FinCompose.compose("carbon.mt598.305");
  const buf = makeZip([
    { name: "dir/a.fin", data: finA, deflate: false },
    { name: "dir/b.fin", data: finB, deflate: true },
    { name: "__MACOSX/._a.fin", data: "junk", deflate: false },
    { name: "notes.pdf", data: "%PDF", deflate: false },
  ]);
  assert.equal(FinZip.isZip(buf), true);
  const res = await FinZip.extract(buf, { inflate: d => new Uint8Array(zlib.inflateRawSync(d)) });
  assert.equal(res.files.length, 2);
  assert.equal(res.skipped, 2);
  assert.equal(Buffer.from(res.files[0].bytes).toString("utf8"), finA);
  assert.equal(Buffer.from(res.files[1].bytes).toString("utf8"), finB);
});

test("FinFlow: computes ackLatencySec, spanSec and formats durations", () => {
  assert.equal(FinFlow.formatDuration(5), "5s");
  assert.equal(FinFlow.formatDuration(135), "2m15s");
  assert.equal(FinFlow.formatDuration(3660), "1h1m");

  const m518 = FinCompose.compose("bond.mt518.newm");
  const ack = FinCompose.compose("bond.ack", { values: { 0: "20260102 09:32:05" }, echo: m518 });
  const msgs = FinBlocks.parse(m518 + "\n" + ack).messages;
  const groups = FinFlow.build(msgs, { profile: "bond" });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].spanSec, 125);
});

test("FinQuery.summarize: produces bySecurity and byNak drill-down tables", () => {
  const m1 = FinCompose.compose("bond.mt518.newm");
  const nak = FinCompose.compose("bond.ack", { nak: true, echo: m1 });
  const msgs = FinBlocks.parse(m1 + "\n" + nak).messages;
  const chks = msgs.map(m => FinValidate.check(m, "bond"));
  const rows = msgs.map((m, i) => ({
    n: i + 1, io: m.kind === "ack" ? "" : m.b2.io, mt: m.kind === "ack" ? "F21" : m.b2.mt,
    type: "t", typeKey: m.kind === "ack" ? "NAK" : "bond.mt518.newm", sampled: true, unknown: false,
    ref: "", date: "2026-01-02", sec: m.kind === "ack" ? "" : "DEMB2601", amt: "", e: 0, w: 0,
  }));
  const sum = FinQuery.summarize(rows, chks, msgs, { issues: [] });
  assert.equal(sum.bySecurity.length, 1);
  assert.equal(sum.bySecurity[0].sec, "DEMB2601");
  assert.equal(sum.bySecurity[0].count, 1); // echo skipped
  assert.equal(sum.bySecurity[0].query, "35B=DEMB2601");
  assert.equal(sum.byNak.length, 1);
  assert.equal(sum.byNak[0].count, 1);
  assert.ok(sum.byNak[0].query.startsWith("405="));
});

test("FinComposeQa: Spec dialect conversion and negative fault injection", () => {
  const t222 = FinCatalog.type("bond.mt598.222");
  assert.equal(FinComposeQa.hasSpecMode(t222), true);
  const sysText = FinCompose.compose("bond.mt598.222");
  const specText = FinComposeQa.toSpec(sysText, t222);
  assert.ok(specText.includes("VSDSVN01AXXXN"));
  assert.ok(specText.includes(":12:208"));
  assert.ok(specText.includes(":20C::STAT//"));

  const t518 = FinCatalog.type("bond.mt518.newm");
  const list518 = FinCatalog.fields(t518).map((f, i) => ({ ...f, i, required: f.mo === "M", lines: 1, select: false, free: false, def: f.value }));
  const badIsin = FinComposeQa.applyFault("bad-isin", t518, list518, { values: {}, off: [] }, "");
  const isinMsg = FinBlocks.parse(FinCompose.compose("bond.mt518.newm", { values: badIsin.state.values })).messages[0];
  assert.ok(FinValidate.check(isinMsg, "bond").issues.some(x => x.ruleId === "fin.isin-check"));

  const badDate = FinComposeQa.applyFault("sett-before-trad", t518, list518, { values: {}, off: [] }, "");
  const dateMsg = FinBlocks.parse(FinCompose.compose("bond.mt518.newm", { values: badDate.state.values })).messages[0];
  assert.ok(FinValidate.check(dateMsg, "bond").issues.some(x => x.ruleId === "fin.x-settle-before-trade"));

  const nakRes = FinComposeQa.applyFault("make-nak", t518, list518, { values: {}, off: [] }, FinCompose.compose("bond.mt518.newm"));
  assert.equal(nakRes.switchType, "bond.ack");
  assert.equal(nakRes.state.nak, true);
});
