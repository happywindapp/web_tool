// Tests for Phase 05: FinCcpCsv parser, FinCcpMargin reconciliation (N2 neutral match, 903<->911 hint, 913 unverified, masking), FinZip includeCsv, sample ccp-margin-csv, and non-leakage.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");
const M = require("./load-fin-workbench-modules.js");
const { FinCcpCsv, FinCcpMargin, FinBlocks, FinFlow, FinZip } = M;
const rowCtx = vm.createContext({ ...M, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "ui", "message-row-model.js"), "utf8") + ";\nglobalThis.FinRows = FinRows;", rowCtx);
const FinRows = rowCtx.FinRows;
const plain = x => JSON.parse(JSON.stringify(x));

const sampleCtx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "..", "js", "samples", "ccp-samples.js"), "utf8") + ";\n"
  + "globalThis.S = { CcpSamples };",
  sampleCtx
);
const { CcpSamples } = sampleCtx.S;

const HEAD_903 = "MA_TVBT,MA_NHLKTT,SO_TK,NVKQ_T1,NVKQ_T,TONG_NVKQ";
const HEAD_913 = "MA_TVBT,LOAI_TK,SO_DU_DAU_NGAY,PS_TANG,PS_GIAM,SO_DU_CUOI_NGAY";

function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const rawBuf = Buffer.from(e.data, "utf8");
    const compBuf = e.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = e.deflate ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034B50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(compBuf.length, 18); lh.writeUInt32LE(rawBuf.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, compBuf);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014B50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(compBuf.length, 20); ch.writeUInt32LE(rawBuf.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

function make903(ref, date, acct, amount) {
  return [
    "{1:F01VSDCCP68AXXX0000000001}{2:O598VSDDEMXXAXXXN}{4:",
    `:20:${ref}`, ":12:903", ":77E:OBLINOTICE", ":16R:GENL", ":23G:MREE",
    `:98A::PREP//${date}`, `:32A:${date.slice(2)}VND${amount},`,
    ":52A:VSDCCP68", `:59:${acct}`, ":16S:GENL",
    "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}",
  ].join("\n");
}

function make913(ref, date, acct, amount) {
  return [
    "{1:F01VSDCCP68AXXX0000000001}{2:O598VSDDEMXXAXXXN}{4:",
    `:20:${ref}`, ":12:913", ":77E:MARGBAL", ":16R:GENL", ":23G:NEWM",
    `:98A::PREP//${date}`, `:32A:${date.slice(2)}VND${amount},`,
    ":52A:VSDCCP68", `:59:${acct}`, ":16S:GENL",
    "-}{5:{MAC:00000000}{CHK:000000000000}{TNG:}}",
  ].join("\n");
}

test("FinCcpCsv: handles BOM, CRLF, quoted cells, exact decimals, and detects kind by header only", () => {
  const csv = "\uFEFF" + [
    HEAD_903,
    "DEM01,\"BANK,01\",VSDDEMXX.CM.DEM,0.1,0.2,0.3",
    "DEM01,BANK01,VSDDEMXX.PM.DEM,\"100,5\",200.25,300.75",
    "",
  ].join("\r\n");
  const r = FinCcpCsv.parse("arbitrary-2026010500001-name.csv", csv);
  assert.equal(r.kind, "903");
  assert.equal(r.ref, "2026010500001");
  assert.equal(r.unverified, false);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].values.MA_NHLKTT, "BANK,01");
  assert.equal(r.issues.length, 0);

  // Unknown header (including semicolon 000201 format) is ignored.
  const trade = "1;20260105;;;;;;B;;;DEM01;C;;;;;STCK;;;800;120000000";
  assert.equal(FinCcpCsv.parse("000201_DEM.csv", trade).kind, null);
  assert.equal(FinCcpCsv.parse("other.csv", "COL_A,COL_B\n1,2").kind, null);
});

test("FinCcpCsv: flags empty/bad numbers, wrong column count, 903 sum mismatch, and 913 balance mismatch on exact lines", () => {
  const bad903 = [
    HEAD_903,
    "DEM01,BANK01,VSDDEMXX.CM.DEM,100,200,300",
    "DEM01,BANK01,VSDDEMXX.PM.DEM,100,200,999", // line 3: sum mismatch (warn)
    "DEM01,BANK01,VSDDEMXX.CM.X,,200,200", // line 4: empty num (error)
    "DEM01,BANK01,VSDDEMXX.PM.X,abc,200,200", // line 5: bad num (error)
    "DEM01,BANK01,VSDDEMXX.CM.Y,100", // line 6: missing cols (error)
  ].join("\n");
  const r903 = FinCcpCsv.parse("VSDDEMXX-2026010500001-.csv", bad903);
  assert.equal(r903.kind, "903");
  assert.deepEqual(plain(r903.issues.map(x => [x.level, x.ruleId, x.line])), [
    ["warn", "ccp.csv-903-sum", 3],
    ["error", "ccp.csv-empty-num", 4],
    ["error", "ccp.csv-bad-num", 5],
    ["error", "ccp.csv-cols", 6],
  ]);

  const bad913 = [
    HEAD_913,
    "DEM01,CM,1000,500,200,1300", // line 2 ok
    "DEM01,PM,1000,500,200,1400", // line 3 mismatch
  ].join("\n");
  const r913 = FinCcpCsv.parse("VSDDEMXX-2026010500005-.csv", bad913);
  assert.equal(r913.kind, "913");
  assert.equal(r913.unverified, true);
  assert.deepEqual(plain(r913.issues.map(x => [x.level, x.ruleId, x.line])), [
    ["warn", "ccp.csv-913-balance", 3],
  ]);
});

test("FinCcpCsv: enforces 5 MB size cap", () => {
  const big = HEAD_903 + "\n" + "A".repeat(5 * 1024 * 1024 + 10);
  const r = FinCcpCsv.parse("VSDDEMXX-2026010500001-.csv", big);
  assert.equal(r.kind, null);
  assert.equal(r.tooLarge, true);
  assert.equal(r.issues[0].ruleId, "ccp.csv-too-large");
});

test("FinCcpMargin: N2 compares :32A: neutrally (sum, single row, both, none) without error severity", () => {
  const csvSum = [
    HEAD_903,
    "DEM01,BANK01,VSDDEMXX.CM.DEM,100,200,300",
    "DEM01,BANK01,VSDDEMXX.PM.DEM,50,150,200",
  ].join("\n");
  const fname = "VSDDEMXX-2026010500001-.csv";

  // Case 1: matches total (500)
  const bSum = FinCcpMargin.build(FinBlocks.parse(make903("2026010500001", "20260105", "VSDDEMXX.CM.DEM", "500")).messages, [{ name: fname, text: csvSum }]);
  assert.equal(bSum.files[0].checks.matchMode, "sum");
  assert.equal(bSum.files[0].issueCount, 0);

  // Case 2: matches one row (300)
  const bRow = FinCcpMargin.build(FinBlocks.parse(make903("2026010500001", "20260105", "VSDDEMXX.CM.DEM", "300")).messages, [{ name: fname, text: csvSum }]);
  assert.equal(bRow.files[0].checks.matchMode, "row");
  assert.deepEqual(plain(bRow.files[0].checks.matchedAccounts), ["VSDDEMXX.CM.DEM"]);
  assert.equal(bRow.files[0].issueCount, 0);

  // Case 3: matches neither (999) — still 0 CSV issues / no error level
  const bNone = FinCcpMargin.build(FinBlocks.parse(make903("2026010500001", "20260105", "VSDDEMXX.CM.DEM", "999")).messages, [{ name: fname, text: csvSum }]);
  assert.equal(bNone.files[0].checks.matchMode, "none");
  assert.equal(bNone.files[0].issueCount, 0);

  // Case 4: single row CSV matching both total and row
  const csvOne = [HEAD_903, "DEM01,BANK01,VSDDEMXX.CM.DEM,100,200,300"].join("\n");
  const bBoth = FinCcpMargin.build(FinBlocks.parse(make903("2026010500001", "20260105", "VSDDEMXX.CM.DEM", "300")).messages, [{ name: fname, text: csvOne }]);
  assert.equal(bBoth.files[0].checks.matchMode, "both");
});

test("FinCcpMargin: sample ccp-margin-csv populates all 5 columns for one day, marks 903<->911 as hint only, and flags 913 unverified", () => {
  const sample = CcpSamples.marginCsv();
  const msgs = FinBlocks.parse(sample.text).messages;
  const built = FinCcpMargin.build(msgs, sample.files);

  assert.equal(built.days.length, 1);
  const d = built.days[0];
  assert.equal(d.date, "2026-01-05");
  assert.equal(d.account, "VSDDEMXX.CM");
  assert.equal(d.obligation.length, 1);
  assert.equal(d.confirmed.length, 1);
  assert.equal(d.deposited.length, 1);
  assert.equal(d.withdrawn.length, 1);
  assert.equal(d.closing.length, 1);
  assert.equal(d.confirmed[0].hint, true);
  assert.equal(d.confirmed[0].suggestedFrom903, 0);
  assert.equal(d.closing[0].unverified, true);
  assert.equal(built.files[0].checks.matchMode, "sum");

  // FinFlow must NOT include 903<->911 hint in group status.
  const groups = FinFlow.build(msgs, { profile: "ccp" });
  assert.ok(groups.some(g => g.steps.some(s => s.index === 0) && !g.steps.some(s => s.index === 1)));

  // Unlinked CSV or 913 CSV reports unverified flag and no error.
  const csv913 = [HEAD_913, "DEM01,CM,100,50,10,140"].join("\n");
  const m913 = FinBlocks.parse(make913("2026010500005", "20260105", "VSDDEMXX", "140")).messages;
  const b913 = FinCcpMargin.build(m913, [{ name: "VSDDEMXX-2026010500005-.csv", text: csv913 }]);
  assert.equal(b913.files[0].isUnverified, true);
  assert.equal(b913.files[0].msgIndex, 0);
  assert.equal(b913.files[0].issueCount, 0);

  const orphan = FinCcpMargin.build([], [{ name: "VSDDEMXX-2026010599999-.csv", text: sample.files[0].text }]);
  assert.equal(orphan.files[0].msgIndex, -1);
  assert.equal(orphan.files[0].checks.matchMode, "unlinked");
});

test("FinCcpMargin: masked mode hides real member codes, bank codes, accounts, refs, and CSV filename", () => {
  const realCsv = [
    HEAD_903,
    "SECRETCO,SECRETBK,REALVNVX.CM.ACCT999,100,200,300",
  ].join("\n");
  const msgs = FinBlocks.parse([
    make903("2026010500777", "20260105", "REALVNVX.CM.ACCT999", "300"),
    make913("2026010500778", "20260105", "REALVNVX", "300"),
  ].join("\n")).messages;
  const masked = FinCcpMargin.build(msgs, [{ name: "REALVNVX-2026010500777-.csv", text: realCsv }], { masked: true });
  const dump = JSON.stringify(masked);
  for (const secret of ["SECRETCO", "SECRETBK", "REALVNVX", "ACCT999", "2026010500777", "2026010500778"]) {
    assert.equal(dump.includes(secret), false, `masked output leaked ${secret}`);
  }
  assert.ok(masked.days[0].account.startsWith("VSDDEM"));
  assert.ok(masked.files[0].name.startsWith("CCP-CSV-"));
});

test("FinZip: ignores .csv by default (Bond/Carbon) and extracts .csv only when includeCsv is true (CCP)", async () => {
  const fin = make903("2026010500001", "20260105", "VSDDEMXX.CM.DEM", "300");
  const csv = [HEAD_903, "DEM01,BANK01,VSDDEMXX.CM.DEM,100,200,300"].join("\n");
  const zip = makeZip([
    { name: "O598_2026010500001.fin", data: fin, deflate: true },
    { name: "VSDDEMXX-2026010500001-.csv", data: csv, deflate: false },
  ]);
  const inflate = d => new Uint8Array(zlib.inflateRawSync(d));
  const defaultRes = await FinZip.extract(zip, { inflate });
  assert.equal(defaultRes.files.length, 1);
  assert.equal(defaultRes.skipped, 1);
  const ccpRes = await FinZip.extract(zip, { inflate, includeCsv: true });
  assert.equal(ccpRes.files.length, 2);
  assert.equal(ccpRes.skipped, 0);
});

test("FinRows.toJson never embeds CSV attachment content", () => {
  const sample = CcpSamples.marginCsv();
  const a = FinRows.analyse(sample.text, "ccp");
  const json = JSON.stringify(a.msgs.map((m, i) => FinRows.toJson(m, a.chks[i])));
  assert.equal(json.includes("MA_TVBT"), false);
  assert.equal(json.includes("TONG_NVKQ"), false);
});
