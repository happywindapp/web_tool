// Unit tests for Groups 1–3 features: cross-field validation, batch 9/10, JSON log unwrap, QuickFIX XML dict,
// ZIP & time-merge, session health/latency/lifecycle/totals, Mermaid flow, enhanced query filter, and semantic diff.
// Run: node --test src/fix-message-parser/tests/fix-advanced-features.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/dictionary/fix44-standard-dictionary-data.js", "js/dictionary/venue-fix44-dialect-overlay-data.js", "js/dictionary/fix50sp2-extra-field-names-data.js",
  "js/dictionary/fix44-orchestra-descriptions-data.js", "js/dictionary/venue-fix-spec-notes-data.js",
  "js/dictionary/fix-dictionary.js", "js/dictionary/tag-explanation-lookup.js",
  "js/parser/fix-wire-codec.js", "js/parser/fix-log-extractor.js", "js/parser/fix-cross-field-validator.js", "js/parser/fix-message-validator.js",
  "js/model/order-chain-linker.js", "js/model/fix-timestamp-time-zone-format.js", "js/model/custom-dictionary-csv.js",
  "../one-editor/js/log/log-merge-timeline-pure.js", "js/model/log-source-labels.js", "js/model/log-source-merge.js",
  "js/model/fix-quickfix-xml-dict.js", "js/model/fix-archive-and-merge.js",
  "js/model/venue-dialect-detection.js", "js/model/fix-status-text.js", "js/model/message-copies.js",
  "js/model/request-response-latency.js", "js/model/fix-session-and-lifecycle.js",
  "../data-workbench/js/core/i18n-ui-language-vi-en.js", "js/model/order-rows.js", "js/model/order-rows-export.js",
  "js/model/fix-flow-to-mermaid.js", "js/model/fix-query-filter.js", "js/model/fix-message-diff.js",
  "js/samples/venue-trade-report-and-quote-samples.js", "js/samples/fix44-order-and-broken-message-samples.js",
];
const code = FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;globalThis.M = { LogSources, FixKnow, FixDict, FixCodec, FixLog, FixCrossCheck, FixCheck, FixChain, FixTime, FixCustom, FixXmlDict, FixArchive, FixSession, FixOrders, FixMermaid, FixQuery, FixDiff, VenueSamples, StdSamples };";
const ctx = vm.createContext({ TextEncoder, TextDecoder, DataView, Uint8Array, console });
vm.runInContext(code, ctx);
const M = ctx.M;
const pipe = s => s.split("\x01").join("|");
const parse = (text, dialect = "fix44") => M.FixLog.extract(text).items.map(it => M.FixCheck.analyse(it, M.FixDict.get(dialect)));

test("cross-field validator: catches ER qty mismatch, limit missing price, GTD missing expire, SettlDate < TradeDate, venue SettlValue mismatch", () => {
  const erBad = pipe(M.FixCodec.build([["35", "8"], ["34", 1], ["49", "EX"], ["52", "20261028-02:00:00"], ["56", "F1"],
    ["11", "O1"], ["17", "E1"], ["37", "X1"], ["55", "ABC"], ["54", "1"], ["150", "F"], ["39", "1"], ["38", 1000], ["14", 400], ["151", 500], ["32", 0], ["6", 100]]));
  const m1 = parse(erBad)[0];
  const ks = m1.issues.map(x => x.key);
  assert.ok(ks.some(k => k.includes("CumQty(14)")));
  assert.ok(ks.some(k => k.includes("LastQty(32)")));

  const limBad = pipe(M.FixCodec.build([["35", "D"], ["34", 2], ["49", "F1"], ["52", "20261028-02:00:01"], ["56", "EX"],
    ["11", "O2"], ["55", "ABC"], ["54", "1"], ["38", 100], ["40", "2"], ["59", "6"], ["60", "20261028-02:00:01"], ["64", "20261027"], ["75", "20261028"]]));
  const ks2 = parse(limBad)[0].issues.map(x => x.key);
  assert.ok(ks2.some(k => k.includes("40=2")));
  assert.ok(ks2.some(k => k.includes("59)=6")));
  assert.ok(ks2.some(k => k.includes("SettlDate(64)")));

  const venueBad = pipe(M.FixCodec.build([["35", "S"], ["34", 3], ["49", "F1"], ["52", "20261028-02:00:02"], ["56", "EX"], ["369", 1],
    ["1", "001C1"], ["11", "Q1"], ["38", 100], ["40", "S"], ["54", "1"], ["55", "ABC"], ["64", "20261028"], ["640", 100000], ["6363", 1], ["6464", 999999]]));
  assert.ok(parse(venueBad, "venue")[0].issues.some(x => x.key.includes("SettlValue(6464)")));
});

test("codec rebuildAll: fixes wrong 9/10 across multiple messages while leaving valid and non-FIX lines untouched", () => {
  const good = pipe(M.FixCodec.build([["35", "0"], ["34", 1], ["49", "A"], ["52", "20261028-01:00:00"], ["56", "B"]]));
  const bad = good.replace(/\|10=\d{3}\|/, "|10=999|").replace(/\|9=\d+\|/, "|9=1|");
  const text = `INFO header\n${good}\n${bad}`;
  const r = M.FixCodec.rebuildAll(text, M.FixLog.extract(text).items);
  assert.equal(r.count, 1);
  assert.ok(r.text.startsWith("INFO header\n"));
  assert.ok(parse(r.text).every(m => m.level === "ok"));
});

test("log extractor: detects and unwraps JSON-escaped FIX logs cleanly", () => {
  const wire = M.FixCodec.build([["35", "0"], ["34", 5], ["49", "A"], ["52", "20261028-01:00:00"], ["56", "B"]]);
  const jsonLine = JSON.stringify({ "@timestamp": "2026-10-28T01:00:00Z", dir: "OUT", msg: wire });
  assert.equal(M.FixLog.hasJsonWrapped(jsonLine), true);
  const r = M.FixLog.unwrapJsonLogs(jsonLine);
  assert.equal(r.count, 1);
  const ms = parse(r.text);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].level, "ok");
  assert.equal(ms[0].get("34"), "5");
});

test("QuickFIX XML dictionary: converts XML fields + enums into FixCustom CSV", () => {
  const xml = `<?xml version="1.0"?><fix major="4" minor="4"><fields>
    <field number="9901" name="DeskId" type="STRING"/>
    <field number="9902" name="ExecAlgo" type="CHAR"><value enum="T" description="TWAP"/><value enum="V" description="VWAP"/></field>
  </fields></fix>`;
  assert.equal(M.FixXmlDict.isXml(xml), true);
  const r = M.FixXmlDict.toCsv(xml);
  assert.equal(r.fieldCount, 2);
  assert.equal(r.enumCount, 2);
  const parsed = M.FixCustom.parse(r.csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.fields.get("9901").name, "DeskId");
  assert.equal(parsed.fields.get("9902").enums.get("V"), "VWAP");
});

test("archive: sorts interleaved IN/OUT logs chronologically by tag 52 and reads Store ZIP", async () => {
  const m2 = pipe(M.FixCodec.build([["35", "8"], ["34", 1], ["49", "EX"], ["52", "20261028-02:00:01.050"], ["56", "F1"]]));
  const m1 = pipe(M.FixCodec.build([["35", "D"], ["34", 1], ["49", "F1"], ["52", "20261028-02:00:01.010"], ["56", "EX"]]));
  const merged = M.LogSources.merge(M.LogSources.prepare(`IN ${m2}\nOUT ${m1}`));
  assert.notEqual(merged, `IN ${m2}\nOUT ${m1}`);
  assert.equal(JSON.stringify(parse(merged).map(m => m.type)), JSON.stringify(["D", "8"]));

  // Build a minimal valid Store ZIP with 1 .log entry in pure bytes.
  const name = Buffer.from("sample.log"), data = Buffer.from(m1);
  const local = Buffer.alloc(30 + name.length + data.length);
  local.writeUInt32LE(0x04034B50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 8);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  name.copy(local, 30); data.copy(local, 30 + name.length);
  const cd = Buffer.alloc(46 + name.length);
  cd.writeUInt32LE(0x02014B50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6);
  cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28);
  cd.writeUInt32LE(0, 42); name.copy(cd, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(local.length, 16);
  const zip = Buffer.concat([local, cd, eocd]);
  assert.equal(M.FixArchive.isZip(zip), true);
  const out = await M.FixArchive.extractZip(zip);
  assert.equal(out.files.length, 1);
  assert.equal(out.files[0].name, "sample.log");
  assert.equal(new TextDecoder().decode(out.files[0].bytes), m1);
});

test("session health, latency, lifecycle & totals: detects seq gaps/dups, dup ClOrdID, RTT stats, pending order, Buy/Sell sums", () => {
  const mk = (seq, time, type, body) => pipe(M.FixCodec.build([["35", type], ["34", seq], ["49", "F1"], ["52", `20261028-${time}`], ["56", "EX"], ...body]));
  const log = [
    mk(1, "02:00:00.000", "D", [["11", "C1"], ["55", "ABC"], ["54", "1"], ["38", 100], ["40", "2"], ["44", 50]]),
    pipe(M.FixCodec.build([["35", "8"], ["34", 1], ["49", "EX"], ["52", "20261028-02:00:00.045"], ["56", "F1"], ["11", "C1"], ["17", "E1"], ["37", "O1"], ["55", "ABC"], ["54", "1"], ["150", "2"], ["39", "2"], ["38", 100], ["14", 100], ["151", 0], ["32", 100], ["31", 50], ["6", 50]])),
    mk(3, "02:00:01.000", "D", [["11", "C1"], ["55", "XYZ"], ["54", "2"], ["38", 200], ["40", "2"], ["44", 60]]), // gap (missing 2) + dup ClOrdID C1
    mk(3, "02:00:02.000", "0", [["43", "Y"]]), // PossDupFlag=Y should NOT count as non-43=Y dup
    mk(3, "02:00:03.000", "0", []),            // true duplicate seq 3
  ].join("\n");
  const msgs = parse(log), chain = M.FixChain.link(msgs);
  const diag = M.FixSession.diagnose(msgs);
  assert.ok(diag.events.some(e => e.key.includes("Nhảy cóc SeqNum")));
  assert.ok(diag.events.some(e => e.key.includes("Trùng ClOrdID")));
  assert.ok(diag.events.some(e => e.key.includes("Trùng SeqNum")));

  const lat = M.FixSession.latencies(msgs, chain);
  assert.equal(lat.deltas[1], 45);
  assert.equal(lat.stats.min, 45);

  const order = msgs => M.FixOrders.build({ msgs, chain: M.FixChain.link(msgs), dict: M.FixDict.get("fix44") })[0];
  const lc = order(msgs.slice(0, 2));
  assert.equal(lc.cumQty, 100);
  assert.equal(lc.pending, false);
  const lcPending = order(msgs.slice(2, 3));
  assert.equal(lcPending.pending, true);

  const tot = M.FixSession.totals(msgs, [0, 1, 2]);
  assert.equal(tot.mode, "fills");
  assert.equal(tot.buyQty, 100);
  assert.equal(tot.buyVal, 5000);
});

test("mermaid flow: generates sequenceDiagram with escaped labels and red rect for rejects", () => {
  const msgs = parse(M.VenueSamples.lifecycle(), "venue");
  const res = M.FixMermaid.render(msgs, [0, 1, 2, 3], { dict: M.FixDict.get("venue"), deltas: [null, 42, null, 18], order: M.FixOrders.build({ msgs, chain: M.FixChain.link(msgs), dict: M.FixDict.get("venue") })[0] });
  assert.ok(res.code.startsWith("sequenceDiagram\n"));
  assert.ok(res.code.includes("rect rgb(254, 226, 226)"));
  assert.ok(res.code.includes("Note over"));
  assert.equal(res.stepCount, 4);
});

test("enhanced query filter: negation, numeric comparisons, tag presence and quoted strings", () => {
  const msgs = parse(M.VenueSamples.lifecycle(), "venue");
  const run = q => { const t = M.FixQuery.parse(q); return msgs.filter(m => M.FixQuery.match(m, t)); };
  assert.ok(run("35=s 38>=3000").every(m => m.type === "s" && Number(m.get("38")) >= 3000));
  assert.ok(run("!35=0 !35=h !35=f").every(m => !["0", "h", "f"].includes(m.type)));
  assert.equal(run("has:373").length, msgs.filter(m => m.all("373").length > 0).length);
  assert.ok(run('58="not accepting"').length >= 1);
});

test("semantic FIX diff: ignores tag ordering, tracks repeating groups, honors ignoreTech and exports CSV/MD", () => {
  const d = M.FixDict.get("fix44");
  const a = parse(pipe(M.FixCodec.build([["35", "D"], ["34", 1], ["49", "F1"], ["52", "20261028-01:00:00"], ["56", "EX"], ["11", "A1"], ["55", "ABC"], ["54", "1"], ["38", 100], ["44", 50]])))[0];
  const b = parse(pipe(M.FixCodec.build([["35", "D"], ["34", 2], ["49", "F1"], ["52", "20261028-01:00:05"], ["56", "EX"], ["11", "A2"], ["44", 52], ["38", 100], ["54", "1"], ["55", "ABC"]])))[0];
  const res = M.FixDiff.compare(a, b, d, { ignoreTech: true });
  assert.equal(res.counts.diff, 1);
  assert.equal(res.counts.onlyA, 0);
  assert.equal(res.counts.onlyB, 0);
  assert.equal(res.rows.find(r => r.status === "diff").tag, "44");
  assert.ok(M.FixDiff.toCsv(res).includes("diff"));
  assert.ok(M.FixDiff.toMarkdown(res, true).includes("| diff | 44 |"));
});
