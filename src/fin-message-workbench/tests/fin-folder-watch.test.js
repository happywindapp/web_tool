// Unit tests for FinFolderWatch pure helpers: interval clamping, adaptive delay, edit detection, selection restore, new-message diff, NAK/error alert settle window, title badge.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "ui", "folder-watch.js"), "utf8");
const ctx = vm.createContext({ Dom: { esc: s => String(s) }, FinStore: { get: (_, d) => d, set: () => true } });
vm.runInContext(src + "\n;globalThis.W = FinFolderWatch;", ctx);
const W = ctx.W;

test("clampInterval & nextDelayMs keep 15/30/60 and enforce >= 10x scanMs", () => {
  assert.equal(W.clampInterval(15), 15);
  assert.equal(W.clampInterval(30), 30);
  assert.equal(W.clampInterval(60), 60);
  assert.equal(W.clampInterval(5), 30);
  assert.equal(W.clampInterval("abc"), 30);
  assert.equal(W.nextDelayMs(30, 500), 30000);
  assert.equal(W.nextDelayMs(15, 2500), 25000);
  assert.equal(W.nextDelayMs(60, 7000), 70000);
});

test("isEdited normalizes CRLF to LF before comparing", () => {
  assert.equal(W.isEdited("a\nb\n", "a\r\nb\r\n"), false);
  assert.equal(W.isEdited("a\nb\n// edit", "a\r\nb\r\n"), true);
  assert.equal(W.isEdited("anything", null), false);
});

test("findSelectedIndex tracks message by raw + occurrence when new messages insert before it", () => {
  const before = [{ raw: "A" }, { raw: "B" }, { raw: "C" }, { raw: "B" }];
  const occ = W.rawOccurrence(before, 3);
  assert.deepEqual({ ...occ }, { raw: "B", occ: 1 });
  const after = [{ raw: "NEW" }, { raw: "A" }, { raw: "B" }, { raw: "C" }, { raw: "B" }];
  assert.equal(W.findSelectedIndex(after, occ.raw, occ.occ), 4);
  const removedDup = [{ raw: "NEW" }, { raw: "B" }];
  assert.equal(W.findSelectedIndex(removedDup, occ.raw, occ.occ), 1);
  assert.equal(W.findSelectedIndex([{ raw: "X" }], occ.raw, occ.occ), -1);
});

test("mapCaret keeps the caret at the same text when messages are added, removed or changed elsewhere", () => {
  const at = (before, after, i) => W.mapCaret(before, after, i);
  assert.equal(at("AAA BBB", "AAA BBB CCC", 5), 5);
  assert.equal(at("AAA BBB", "NEW AAA BBB", 5), 9);
  assert.equal(at("NEW AAA BBB", "AAA BBB", 9), 5);
  assert.equal(at("AAA old BBB", "AAA fresh! BBB", 6), 4);
  assert.equal(at("AAA", "", 2), 0);
});

test("diffNewIndices reports indices whose raw was not in prevSet", () => {
  const prev = new Set(["A", "C"]);
  const msgs = [{ raw: "NEW1" }, { raw: "A" }, { raw: "NEW2" }, { raw: "C" }];
  assert.deepEqual([...W.diffNewIndices(prev, msgs)], [0, 2]);
});

test("classifyAlerts flags NAK and errors, deferring files modified < 2s ago", () => {
  const now = 10000;
  const msgs = [
    { kind: "ack", ack: { status: "ACK" }, pos: { line: 2 } },
    { kind: "ack", ack: { status: "NAK" }, pos: { line: 4 } },
    { kind: "mt", pos: { line: 6 } },
    { kind: "mt", pos: { line: 8 } },
  ];
  const rows = [{ e: 0 }, { e: 0 }, { e: 1 }, { e: 2 }];
  const text = ["// ok.fin", "m0", "// nak.fin", "m1", "// fresh.fin", "m2", "// old.fin", "m3"].join("\n");
  const msgFiles = W.mapMsgFiles(text, msgs);
  assert.deepEqual([...msgFiles], ["ok.fin", "nak.fin", "fresh.fin", "old.fin"]);
  const times = new Map([["ok.fin", 1000], ["nak.fin", 5000], ["fresh.fin", 9000], ["old.fin", 7000]]);
  const res = W.classifyAlerts([0, 1, 2, 3], msgs, rows, msgFiles, times, now, 2000);
  assert.deepEqual([...res.immediate], [1, 3]);
  assert.deepEqual([...res.deferred], [2]);
});

test("formatTitle prepends unread count and clears at zero", () => {
  assert.equal(W.formatTitle("Điện MT (.fin)", 0), "Điện MT (.fin)");
  assert.equal(W.formatTitle("Điện MT (.fin)", 2), "(2) Điện MT (.fin)");
});
