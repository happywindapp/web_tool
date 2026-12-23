// Unit tests for FinQuery: parse, field/qualifier/MT/rule/date/free matching (case-insensitive substring, no regex), mask, summarize stats, and 1,000-message speed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ORDER } = require("./load-fin-workbench-modules.js");

const JS = path.join(__dirname, "..", "js");
const ctx = vm.createContext({ T: (k, p = {}) => k.replace(/\{(\w+)\}/g, (_, x) => p[x]) });
vm.runInContext(
  ORDER.concat(["samples/bond-samples.js", "samples/carbon-samples.js", "samples/ccp-samples.js", "samples/demo-sample-registry.js", "ui/message-row-model.js"])
    .map(f => fs.readFileSync(path.join(JS, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { FinQuery, FinRows, FinDemos, FinBlocks };",
  ctx
);
const { FinQuery, FinRows, FinDemos, FinBlocks } = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));

test("parse: free terms, KEY=value, quoted values, incomplete key=, empty input", () => {
  assert.equal(FinQuery.parse("").empty, true);
  assert.equal(FinQuery.parse("   ").empty, true);
  assert.equal(FinQuery.parse(null).empty, true);
  const p = FinQuery.parse('SEME=VSD0001 35B=DEMB2601 MT=544 rule=fin.b5-value 70E="DEMO NOTE" freeword SEME=');
  assert.equal(p.empty, false);
  assert.deepEqual(plain(p.terms.map(t => [t.key, t.value])), [
    ["seme", "vsd0001"], ["35b", "demb2601"], ["mt", "544"], ["rule", "fin.b5-value"], ["70e", "demo note"],
  ]);
  assert.deepEqual(plain(p.free), ["freeword"]);
});

test("match: SEME=, 35B=, MT=, rule=, date=, io=, telex decoded text, and no-regex safety", () => {
  const a = FinRows.analyse(FinDemos.text("bond-chain"), "bond");
  const find = q => {
    const p = FinQuery.parse(q);
    return plain(a.rows.flatMap((r, i) => FinQuery.match(a.msgs[i], a.chks[i], r, p) ? [i] : []));
  };
  assert.deepEqual(find(""), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(find("MT=544"), [4]);
  assert.deepEqual(find("mt=546"), [5]);
  assert.deepEqual(find("MT=598.222"), [1, 3]);
  assert.deepEqual(find("MT=F21"), [2]);
  assert.deepEqual(find("35B=demb2601"), [0, 4, 5]);
  assert.deepEqual(find("SEME=vsd0000000010"), [0]);
  assert.deepEqual(find("20C::SEME=VSD0000000010"), [0]);
  assert.deepEqual(find("MT=544 35B=DEMB2601"), [4]);
  assert.deepEqual(find("MT=544 35B=NOPE"), []);
  // Special regex characters must be matched literally (no ReDoS, no regex throw).
  assert.deepEqual(find("(a+)+$"), []);
  assert.deepEqual(find("rule=[a-z]+"), []);
});

test("match: rule= matches parser and validator issues on broken sample", () => {
  const a = FinRows.analyse(FinDemos.text("bond-broken"), "bond");
  const allRules = new Set(a.chks.flatMap(c => c.issues.map(x => x.ruleId)));
  assert.ok(allRules.size > 0);
  for (const r of allRules) {
    const p = FinQuery.parse("rule=" + r);
    const hits = a.rows.flatMap((row, i) => FinQuery.match(a.msgs[i], a.chks[i], row, p) ? [i] : []);
    const want = a.chks.flatMap((c, i) => c.issues.some(x => x.ruleId === r) ? [i] : []);
    assert.deepEqual(hits, want, `rule=${r}`);
  }
});

test("match: rule==id is exact (Stats drill-down), rule=part stays a substring", () => {
  const a = FinRows.analyse(FinDemos.text("bond-broken"), "bond");
  const id = a.chks.flatMap(c => c.issues.map(x => x.ruleId)).find(r => r.includes("-"));
  assert.ok(id, "bond-broken should have a hyphenated ruleId");
  const prefix = id.slice(0, id.lastIndexOf("-"));
  const run = q => { const p = FinQuery.parse(q); return a.rows.flatMap((row, i) => FinQuery.match(a.msgs[i], a.chks[i], row, p) ? [i] : []); };
  const exact = p => a.chks.flatMap((c, i) => c.issues.some(x => x.ruleId === p) ? [i] : []);
  assert.deepEqual(run("rule==" + id), exact(id));
  assert.deepEqual(run("rule==" + prefix), exact(prefix), "prefix of a ruleId is not an exact hit");
  assert.ok(run("rule=" + prefix).length >= exact(id).length, "substring form still finds the longer id");
  assert.equal(FinQuery.mask("rule==" + id + " 35B=X"), "rule==" + id);
});

test("match: date= reads ACK 177 in SWIFT YYMMDDHHMM and gateway YYYYMMDD forms", () => {
  const ack = t => FinBlocks.parse(`{1:F21VSDDEMXXASTP0001000205}{4:{177:${t}}{451:0}}`).messages[0];
  const p = FinQuery.parse("date=2026-01-02");
  for (const t of ["2601021015", "20260102 10:15:00"]) assert.ok(FinQuery.match(ack(t), { issues: [] }, {}, p), t);
  assert.equal(FinQuery.match(ack("2601021015"), { issues: [] }, {}, FinQuery.parse("date=2601-02-10")), false, "not misread as YYYYMMDD");
});

test("match: decoded Vietnamese telex text is searchable in free and field terms", () => {
  const a = FinRows.analyse(FinDemos.text("carbon-chain"), "carbon");
  const hasTelex = a.msgs.findIndex(m => m.fields.some(f => f.text !== f.value));
  assert.ok(hasTelex >= 0, "carbon-chain should have at least one telex-encoded field");
  const f = a.msgs[hasTelex].fields.find(x => x.text !== x.value);
  const snippet = f.text.trim().split(/\s+/)[0];
  assert.ok(FinQuery.match(a.msgs[hasTelex], a.chks[hasTelex], a.rows[hasTelex], FinQuery.parse(snippet)));
  assert.ok(FinQuery.match(a.msgs[hasTelex], a.chks[hasTelex], a.rows[hasTelex], FinQuery.parse(`${f.tag}=${snippet}`)));
});

test("mask: keeps safe metadata/rule filters and drops free text and PII/field terms", () => {
  assert.equal(FinQuery.mask("MT=544 rule=fin.b5-value"), "MT=544 rule=fin.b5-value");
  assert.equal(FinQuery.mask("SEME=VSD0000000010 97A=001C123456"), "");
  assert.equal(FinQuery.mask("MT=544 97A=001C123456 NGUYEN_VAN_A"), "MT=544");
  assert.equal(FinQuery.mask("type=bond.mt544.link518 io=O"), "type=bond.mt544.link518 io=O");
  assert.equal(FinQuery.mask("rule=fin.b5-value 35B=DEMB2601"), "rule=fin.b5-value");
});

test("summarize: counts by MT/type, ruleId, and date — every row's click query matches its exact count", () => {
  for (const key of ["bond-chain", "bond-broken", "carbon-chain", "ccp-chain"]) {
    const a = FinRows.analyse(FinDemos.text(key), FinDemos.tab(key));
    const st = FinQuery.summarize(a.rows, a.chks, a.msgs, a.result);
    assert.equal(st.summary.total, a.rows.length, key);
    assert.equal(st.byType.reduce((s, t) => s + t.count, 0), a.rows.length, `${key} byType sum`);
    assert.equal(st.byDate.reduce((s, d) => s + d.count, 0), a.rows.length, `${key} byDate sum`);
    for (const t of st.byType) {
      const hits = a.rows.filter((r, i) => FinQuery.match(a.msgs[i], a.chks[i], r, t.query));
      assert.equal(hits.length, t.count, `${key} type ${t.key} query "${t.query}"`);
    }
    for (const r of st.byRule) if (!r.fileOnly) {
      const hits = a.rows.filter((row, i) => FinQuery.match(a.msgs[i], a.chks[i], row, r.query));
      assert.equal(hits.length, r.msgCount, `${key} rule ${r.ruleId} query "${r.query}"`);
    }
    for (const d of st.byDate) {
      const hits = a.rows.filter((row, i) => FinQuery.match(a.msgs[i], a.chks[i], row, d.query));
      assert.equal(hits.length, d.count, `${key} date ${d.date} query "${d.query}"`);
    }
  }
});

test("performance: filtering 1,000 messages takes well under 100 ms", () => {
  const base = FinDemos.text("bond-chain");
  const big = Array.from({ length: 170 }, () => base).join("\n"); // 1,020 messages
  const a = FinRows.analyse(big, "bond");
  assert.ok(a.rows.length >= 1000);
  const p1 = FinQuery.parse("SEME=VSD0000000010 MT=518");
  const t0 = performance.now();
  const hits = a.rows.filter((r, i) => FinQuery.match(a.msgs[i], a.chks[i], r, p1));
  const dt1 = performance.now() - t0;
  assert.equal(hits.length, 170);
  assert.ok(dt1 < 100, `cold search took ${dt1.toFixed(1)} ms`);
  const p2 = FinQuery.parse("35B=DEMB2601");
  const t1 = performance.now();
  const hits2 = a.rows.filter((r, i) => FinQuery.match(a.msgs[i], a.chks[i], r, p2));
  const dt2 = performance.now() - t1;
  assert.equal(hits2.length, 510);
  assert.ok(dt2 < 50, `warm search took ${dt2.toFixed(1)} ms`);
});
