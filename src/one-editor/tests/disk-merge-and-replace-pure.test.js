// Phase 20b: 3-way merge (independent edits, conflicts, delete vs edit, last newline), its edits on the tab text, LineDiff on long repeated files, baseline store limits.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const docs = new Map();
const ctx = vm.createContext({ T: (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), I18n: { num: String }, Docs: { root: d => d, get: id => docs.get(id) } });
vm.runInContext(["../data-workbench/js/diff/myers-sequence-diff.js", "js/core/line-diff-anchored-pure.js", "js/core/three-way-merge-pure.js", "js/workbench/disk-baseline-store.js"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
  + "\n;Object.assign(globalThis, { SeqDiff, LineDiff, ThreeWayPure, DiskBase });", ctx);
const { SeqDiff, LineDiff, ThreeWayPure: M, DiskBase } = ctx;
const merge = (b, o, t, d = LineDiff.diff) => M.merge(b, o, t, d);
const applied = (o, hunks) => [...M.changes(hunks, o)].reverse().reduce((s, e) => s.slice(0, e.from) + e.insert + s.slice(e.to), o);
const kinds = r => r.hunks.filter(h => h.kind !== "eq").map(h => h.kind).join(",");

test("independent edits merge, even one unchanged line apart; the tab edits give the same text", () => {
  const b = "a\nb\nc\nd\ne\n", cases = [
    ["A\nb\nc\nd\ne\n", "a\nb\nC\nd\ne\n", "A\nb\nC\nd\ne\n"], ["a\nx\nb\nc\nd\ne\n", "a\nb\nC\nd\ne\n", "a\nx\nb\nC\nd\ne\n"],
    ["b\nc\nd\ne\n", "a\nb\nc\nd\ne\nf\n", "b\nc\nd\ne\nf\n"], ["a\nb\nc\nd\ne", "z\na\nb\nc\nd\ne\n", "z\na\nb\nc\nd\ne"], ["a\nb\nc\nd\ne\n", "", ""],
  ];
  for (const [o, t, want] of cases) { const r = merge(b, o, t); assert.equal(r.conflicts, 0, kinds(r)); assert.equal(M.render(r.hunks), want); assert.equal(applied(o, r.hunks), want); }
});

test("same line edited, delete against edit and rival inserts are conflicts; nothing applies before a pick", () => {
  for (const [o, t] of [["a\nX\nc", "a\nY\nc"], ["a\nc", "a\nB2\nc"], ["a\nb\n1\nc", "a\nb\n2\nc"]]) {
    const r = merge("a\nb\nc", o, t), h = r.hunks.find(x => x.kind === "conflict");
    assert.equal(r.conflicts, 1);
    assert.throws(() => M.changes(r.hunks, o));
    h.pick = "theirs"; assert.equal(applied(o, r.hunks), t);
    h.pick = "ours"; assert.equal(applied(o, r.hunks), o);
    h.pick = "both"; assert.equal(applied(o, r.hunks), M.render(r.hunks));
    h.pick = "base"; assert.equal(applied(o, r.hunks), "a\nb\nc");
  }
  assert.equal(kinds(merge("a\nb", "a\nZ", "a\nZ")), "both-same");
});

test("random edits: render equals the tab edits, and an untouched side always yields the other one", () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  const mutate = lines => { const l = [...lines]; for (let k = rnd(5); k >= 0; k--) { const at = rnd(l.length + 1); if (rnd(3)) l.splice(at, rnd(3), ...Array.from({ length: rnd(3) }, () => "n" + rnd(4))); else l.splice(at, rnd(4)); } return l.join("\n"); };
  for (let i = 0; i < 400; i++) {
    const lines = Array.from({ length: rnd(14) }, () => "l" + rnd(5)), b = lines.join("\n"), o = mutate(lines), t = mutate(lines);
    assert.equal(M.render(merge(b, o, b).hunks), o);
    assert.equal(M.render(merge(b, b, t).hunks), t);
    const r = merge(b, o, t);
    r.hunks.forEach(h => { if (h.kind === "conflict") h.pick = ["ours", "theirs", "both", "base"][rnd(4)]; });
    assert.equal(applied(o, r.hunks), M.render(r.hunks), JSON.stringify([b, o, t]));
  }
});

test("long file with many repeated lines: LineDiff keeps both edits where SeqDiff gives up", () => {
  const block = i => ["{", "  id: " + i + ",", "  ok: true,", "},"], src = Array.from({ length: 15000 }, (_, i) => block(i)).flat(), b = src.join("\n");
  // Ours reformats a long stretch, theirs changes one far line.
  const o = src.map((l, i) => i > 1000 && i < 9000 ? l + " " : l).join("\n"), t = src.map((l, i) => i === 50001 ? "  id: CHANGED," : l).join("\n");
  assert.equal(M.merge(b, o, t, (x, y) => SeqDiff.diff(x, y, 1500)).overflow, true);
  const t0 = Date.now(), r = merge(b, o, t);
  assert.equal(r.conflicts, 0);
  assert.equal(applied(o, r.hunks), o.split("\n").map((l, i) => i === 50001 ? "  id: CHANGED," : l).join("\n"));
  assert.ok(Date.now() - t0 < 15000, "took " + (Date.now() - t0) + " ms");
  // Whatever the size, the diff rebuilds the other text and keeps both orders.
  const x = src.slice(0, 9000), y = x.filter((_, i) => i % 3).concat(x.slice(0, 900)), ops = LineDiff.diff(x, y);
  assert.deepEqual([...ops].filter(p => p.op !== "del").map(p => y[p.b]), y);
  assert.ok(ops.filter(p => p.op === "eq").every((p, i, a) => x[p.a] === y[p.b] && (!i || (a[i - 1].a < p.a && a[i - 1].b < p.b))));
});

test("baseline store: per-file and total limits, clean tabs give way first, reasons", () => {
  const mb = 1024 * 1024, doc = (id, dirty) => { const d = { id, dirty }; docs.set(id, d); return d; };
  const big = doc("big", true);
  DiskBase.set(big, "x".repeat(5 * mb + 1));
  assert.equal(DiskBase.get(big), undefined);
  assert.match(DiskBase.why(big), /5 MB/);
  DiskBase.set(big, "ế".repeat(3 * mb));
  assert.equal(DiskBase.has(big), false, "2 bytes per character once text is not Latin-1");
  const a = doc("a", true), rest = [1, 2, 3, 4].map(i => doc("c" + i, false));
  DiskBase.set(a, "a".repeat(5 * mb));
  rest.forEach(d => DiskBase.set(d, "c".repeat(5 * mb)));
  assert.equal(DiskBase.used, 25 * mb);
  const e = doc("e", true);
  DiskBase.set(e, "e".repeat(mb));
  assert.equal(DiskBase.has(a), true);
  assert.equal(DiskBase.has(rest[0]), false);
  assert.match(DiskBase.why(rest[0]), /25 MB/);
  assert.equal(DiskBase.limited(rest[0]), true);
  DiskBase.drop("a");
  assert.equal(DiskBase.used, 16 * mb);
  assert.match(DiskBase.why(a), /không còn bản gốc/);
  DiskBase.set(e, "");
  assert.equal(DiskBase.get(e), "");
});
