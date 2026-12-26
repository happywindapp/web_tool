// Unit tests for FinSetDiff pairing rules, FinDiff ignoreKeys, self-diff 100%, duplicate messages, and single-field mutation detection.
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("./load-fin-workbench-modules");

const { FinCompose, FinDiff, FinSetDiff } = M;

const m518 = (seme, trrf, qty = "10000") =>
  FinCompose.compose("bond.mt518.newm")
    .replace(":20C::SEME//VSD0000000010", `:20C::SEME//${seme}`)
    .replace(":20C::TRRF//DEMB2601-000001", `:20C::TRRF//${trrf}`)
    .replace(":36B::CONF//UNIT/10000", `:36B::CONF//UNIT/${qty}`);

test("FinDiff ignoreKeys skips specified tags, qualified fields, and block parts", () => {
  const a = m518("VSD0000000001", "TRRF01", "10000").replace(":98A::SETT//20260105", ":98A::SETT//20260105");
  const b = m518("VSD0000000002", "TRRF01", "10000").replace(":98A::SETT//20260105", ":98A::SETT//20260106");
  const r1 = FinDiff.compare(a, b, { ignoreTech: true });
  assert.equal(r1.summary.changed, 1);
  assert.equal(r1.rows.find(r => r.state !== "same").qual, "SETT");

  const r2 = FinDiff.compare(a, b, { ignoreTech: true, ignoreKeys: "98A::SETT" });
  assert.equal(r2.summary.changed, 0);
  assert.ok(r2.summary.ignoredKeys >= 1);
});

test("FinSetDiff: self-diff of a folder is 100% identical", () => {
  const list = [
    { rel: "in/a.fin", text: m518("VSD0000000001", "TRRF01", "10000") },
    { rel: "in/b.fin", text: m518("VSD0000000002", "TRRF02", "20000") },
    { rel: "out/c.fin", text: FinCompose.compose("bond.mt598.222") },
  ];
  const res = FinSetDiff.compare(list, list);
  assert.equal(res.summary.pairs, 3);
  assert.equal(res.summary.same, 3);
  assert.equal(res.summary.diff, 0);
  assert.equal(res.summary.onlyA, 0);
  assert.equal(res.summary.onlyB, 0);
  assert.ok(res.pairs.every(p => p.by === "path" && p.same));
});

test("FinSetDiff: pairs by type+ref when filenames are completely different (unix ms)", () => {
  const listA = [
    { rel: "1700000000001.fin", text: m518("VSD0000000001", "TRRF01", "10000") },
    { rel: "1700000000002.fin", text: m518("VSD0000000002", "TRRF02", "20000") },
  ];
  const listB = [
    { rel: "1799999999999.fin", text: m518("VSD0000000002", "TRRF02", "20000") },
    { rel: "1799999999998.fin", text: m518("VSD0000000001", "TRRF01", "15000") },
  ];
  const res = FinSetDiff.compare(listA, listB, { ignoreTech: true });
  assert.equal(res.summary.pairs, 2);
  assert.equal(res.summary.same, 1);
  assert.equal(res.summary.diff, 1);
  const diffPair = res.pairs.find(p => !p.same);
  assert.equal(diffPair.by, "type+ref");
  assert.deepEqual([...diffPair.keys], ["36B::CONF"]);
});

test("FinSetDiff: pairs by type+link when both filenames and SEME change", () => {
  const listA = [{ rel: "a1.fin", text: m518("VSD0000000001", "TRRF-ALPHA", "10000") }];
  const listB = [{ rel: "b9.fin", text: m518("VSD0000009999", "TRRF-ALPHA", "10000") }];
  const res = FinSetDiff.compare(listA, listB, { ignoreTech: true });
  assert.equal(res.summary.pairs, 1);
  assert.equal(res.pairs[0].by, "type+link");
  assert.equal(res.pairs[0].same, true);
});

test("FinSetDiff: duplicate identical messages in same folder + missing side handled via order fallback", () => {
  const dup = m518("VSD0000000001", "TRRF01", "10000");
  const extra = FinCompose.compose("bond.mt598.222");
  const listA = [
    { rel: "f1.fin", text: dup },
    { rel: "f2.fin", text: dup },
    { rel: "only-a.fin", text: extra },
  ];
  const listB = [
    { rel: "g1.fin", text: dup },
    { rel: "g2.fin", text: dup },
  ];
  const res = FinSetDiff.compare(listA, listB, { ignoreTech: true });
  assert.equal(res.summary.pairs, 2);
  assert.equal(res.summary.same, 2);
  assert.ok(res.pairs.every(p => p.by === "type+order"));
  assert.equal(res.summary.onlyA, 1);
  assert.equal(res.summary.onlyB, 0);
});

test("FinSetDiff: 700-file pure comparison runs cleanly and quickly", () => {
  const base = FinCompose.compose("bond.mt518.newm");
  const listA = Array.from({ length: 700 }, (_, i) => ({
    rel: `in/m${String(i).padStart(4, "0")}.fin`,
    text: base.replace("VSD0000000010", `V${1000000000 + i}`).replace("DEMB2601-000001", `TRRF${String(i).padStart(6, "0")}`),
  }));
  const listB = listA.map((it, i) => i === 350 ? { ...it, text: it.text.replace(":36B::CONF//UNIT/10000", ":36B::CONF//UNIT/99999") } : it);
  const t0 = performance.now();
  const res = FinSetDiff.compare(listA, listB, { ignoreTech: true });
  const dt = performance.now() - t0;
  assert.equal(res.summary.pairs, 700);
  assert.equal(res.summary.same, 699);
  assert.equal(res.summary.diff, 1);
  assert.deepEqual([...res.pairs.find(p => !p.same).keys], ["36B::CONF"]);
  assert.ok(dt < 5000, `700-file set diff took ${dt.toFixed(1)} ms`);
});
