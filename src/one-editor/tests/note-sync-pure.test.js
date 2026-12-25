// Phase 26a: two windows saving the same tab record — every row of the plan's table, old records without rev, deletes, profile import.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
vm.runInContext(["../data-workbench/js/diff/myers-sequence-diff.js", "js/core/three-way-merge-pure.js", "js/core/note-sync-pure.js"].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;Object.assign(globalThis, { SeqDiff, NoteSync });", ctx);
const { SeqDiff, NoteSync: S } = ctx;

const note = (text, o = {}) => ({ id: "n1", kind: "note", name: "N", lang: "", text, updated: 10, eol: "\n", bom: false, enc: "utf-8", ...o });
const run = (rec, cur, base, o = {}) => S.resolve(rec, cur, { known: base && S.known(base), changed: true, me: "A", copyName: n => n + " (copy)", diff: SeqDiff.diff, ...o });
const B = note("a\nb\nc", { rev: 5, by: "Z" });

test("same rev, new record or deleted record: plain write, rev grows", () => {
  let r = run(note("a\nb\nX"), B, B);
  assert.deepEqual([r.act, r.put.rev, r.put.by, r.put.text], ["put", 6, "A", "a\nb\nX"]);
  r = run(note("x"), undefined, null); assert.deepEqual([r.act, r.put.rev], ["put", 1]);
  r = run(note("x"), undefined, B); assert.deepEqual([r.act, r.put.rev], ["put", 6]);
});

test("the last writer was this window: overlapping saves do not clash", () => {
  assert.equal(run(note("a\nb\nXY"), note("a\nb\nX", { rev: 6, by: "A" }), B).act, "put");
});

test("newer in the store, not edited here: adopted without a write; a rename made here is added", () => {
  const cur = note("a\nb\nT", { rev: 6, by: "B" });
  let r = run(note("a\nb\nc"), cur, B, { changed: false });
  assert.equal(r.act, "adopt"); assert.equal(r.put, undefined); assert.equal(r.rec, cur);
  r = run(note("a\nb\nc", { name: "New" }), cur, B, { changed: false });
  assert.deepEqual([r.act, r.put.name, r.put.text, r.put.rev, r.put.by], ["adopt", "New", "a\nb\nT", 7, ""]);
});

test("edits in different places merge, names and links of both sides stay", () => {
  const r = run(note("A\nb\nc", { refs: { x: "1" } }), note("a\nb\nC", { rev: 6, by: "B", name: "Theirs", refs: { y: "2" } }), B);
  assert.deepEqual([r.act, r.put.text, r.put.name, r.put.rev, r.put.by], ["merge", "A\nb\nC", "Theirs", 7, ""]);
  assert.deepEqual({ ...r.put.refs }, { x: "1", y: "2" });
});

test("typing after a merge that was already stored merges again from this window's own text", () => {
  const first = run(note("A\nb\nc"), note("a\nb\nC", { rev: 6, by: "B" }), B);
  const r = S.resolve(note("A2\nb\nc"), first.put, { known: { ...S.known(B), text: "A\nb\nc" }, changed: true, me: "A", copyName: n => n, diff: SeqDiff.diff });
  assert.deepEqual([r.act, r.put.text], ["merge", "A2\nb\nC"]);
});

test("edits in the same place: both texts kept, the same clash gives the same copy id", () => {
  const cur = note("a\nb\nT", { rev: 6, by: "B" }), r = run(note("a\nb\nO", { daily: "2026-12-25", handle: {} }), cur, B);
  assert.deepEqual([r.act, r.put, r.rec, r.copy.text, r.copy.name, r.copy.kind, r.copy.handle, r.copy.daily], ["copy", undefined, cur, "a\nb\nO", "N (copy)", "note", null, undefined]);
  assert.equal(run(note("a\nb\nO2"), cur, B).copy.id, r.copy.id);
  assert.equal(run(note("aaa"), note("bbb", { rev: 1, by: "B" }), note("", { rev: 0 })).act, "copy");
});

test("no merge for a password note, text over 1 MB, mixed line ends or an unknown base", () => {
  const cur = note("a\nb\nC", { rev: 6, by: "B" }), seal = { salt: "s", iv: "i", ct: "c" };
  const r = run(note("", { sealed: seal }), note("", { rev: 6, by: "B", sealed: { ...seal, ct: "d" } }), note("", { rev: 5, sealed: seal }));
  assert.equal(r.act, "copy"); assert.equal(r.copy.sealed.ct, "c"); assert.equal(r.copy.text, "");
  assert.equal(run(note("A\nb\nc"), { ...cur, text: "", sealed: seal }, B).act, "copy");
  assert.equal(run(note("A\nb\nc", { eolMixed: true }), cur, B).act, "copy");
  assert.equal(run(note("A\nb\nc"), cur, null).act, "copy");
  const big = "x\n".repeat(600000);
  assert.equal(S.known(note(big)).text, null);
  assert.equal(run(note("A" + big), note(big + "B", { rev: 6, by: "B" }), note(big, { rev: 5 })).act, "copy");
});

test("password note: saving it unchanged keeps the cipher text, so an edit elsewhere is no clash", () => {
  const seal = ct => ({ salt: "s", iv: "i", ct }), base = note("", { rev: 5, by: "Z", sealed: seal("c1") });
  const unlocked = run(note("", { sealed: seal("c2"), marks: [1] }), base, base, { changed: false, me: "B" });
  assert.deepEqual([unlocked.act, unlocked.put.sealed.ct, unlocked.put.rev], ["put", "c1", 6]);
  const edited = run(note("", { sealed: seal("c3") }), unlocked.put, base);
  assert.deepEqual([edited.act, edited.put.sealed.ct], ["put", "c3"]);
});

test("an older One Editor wrote the record without rev: a clash, not an overwrite; untouched old data is no clash", () => {
  assert.equal(run(note("a\nb\nO"), note("a\nb\nT", { updated: 20 }), B).act, "copy");
  const old = note("a\nb\nc");
  assert.equal(run(note("a\nb\nO"), old, old).act, "put");
  assert.equal(run(note("a\nb\nO"), note("a\nb\nT", { updated: 20 }), old).act, "copy");
});

test("files and results: unsaved text is protected, rebuildable text is overwritten", () => {
  const file = o => note("", { kind: "file", handle: {}, ...o }), k = file({ stale: true, rev: 5 });
  assert.equal(run(file({ stale: true }), file({ text: "T", dirty: true, rev: 6, by: "B" }), k, { changed: false }).act, "adopt");
  assert.equal(run(file({ text: "O", dirty: true }), file({ stale: true, rev: 6, by: "B" }), k).act, "put");
  assert.equal(run(note("O", { kind: "output" }), note("T", { kind: "output", rev: 6, by: "B" }), B).act, "put");
  assert.equal(run(note("O", { kind: "output", edited: true }), note("T", { kind: "output", edited: true, rev: 6, by: "B" }), B).act, "copy");
  assert.equal(run(note(""), note("T", { rev: 6, by: "B" }), B, { free: true }).act, "put");
});

test("PDF page edits are never merged or overwritten; a file saved to disk here takes the other window's unsaved text", () => {
  const pdf = (n, o) => note("", { kind: "pdf", handle: {}, dirty: true, pdf: { state: n }, ...o }), base = pdf(0, { rev: 5 });
  const r = run(pdf(1), pdf(2, { rev: 6, by: "B" }), base);
  assert.deepEqual([r.act, r.copy.kind, r.copy.pdf.state, r.copy.dirty, !!r.copy.handle, r.rec.pdf.state], ["copy", "pdf", 1, true, true, 2]);
  const f = run(note("", { kind: "file", handle: {}, stale: true }), note("T", { kind: "file", dirty: true, rev: 6, by: "B" }), note("x", { kind: "file", dirty: true, rev: 5 }));
  assert.deepEqual([f.act, f.copy, f.rec.text], ["adopt", undefined, "T"]);
});

test("delete: only the version this window knows", () => {
  const k = S.known(B);
  assert.equal(S.mayDelete(undefined, k, "A"), true);
  assert.equal(S.mayDelete(B, k, "A"), true);
  assert.equal(S.mayDelete({ ...B, rev: 6, by: "A" }, k, "A"), true);
  assert.equal(S.mayDelete({ ...B, rev: 6, by: "B" }, k, "A"), false);
  assert.equal(S.mayDelete({ ...B, kind: "temp", rev: 6, by: "B" }, k, "A"), true);
});

test("profile import: a note saved by another window after the plan was made stays as a copy", () => {
  const im = S.importer([B], n => n + " (other)", id => id + "-x"), newer = { ...B, text: "late", rev: 6, by: "B" };
  assert.equal(im.put(note("file"), B).copy, undefined);
  const r = im.put(note("file"), newer);
  assert.deepEqual([r.put.text, r.put.rev, r.copy.text, r.copy.id, r.copy.name], ["file", 7, "late", "n1-x", "N (other)"]);
  assert.deepEqual([im.drop("n1", B), im.drop("n1", newer), im.drop("n1", undefined)], [true, false, true]);
});
