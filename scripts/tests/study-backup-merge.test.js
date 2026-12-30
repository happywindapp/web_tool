const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "../..");

function loadMerge() {
  const ctx = vm.createContext({ JSON, Math, Set, Map, Array, Object, Number, String, Boolean });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study/lib/study-backup-merge.js"), "utf8"), ctx);
  return vm.runInContext("StudyBackupMerge", ctx);
}

describe("Phase 10 — StudyBackupMerge", () => {
  it("gộp đầy đủ mọi nhóm key study.* và giữ tính lũy đẳng khi gộp lại cùng dữ liệu", () => {
    const M = loadMerge();
    const DAY = 86400000, t1 = 1770000000000, t2 = t1 + 100000;
    const local = {
      "study.cbttck.history": JSON.stringify([{ startAt: 100, endedAt: 150, mode: "exam", answers: [0, 1] }]),
      "study.cbttck.wrong": JSON.stringify({ q1: { miss: 1, streak: 0, lastAt: t1, dueAt: 0 }, q2: { miss: 2, streak: 0, lastAt: t1, dueAt: 0 } }),
      "study.hub.seen": JSON.stringify({ q1: 10 * 8 + 2 + 1, q2: 12 * 8 + 0 }),
      "study.hub.recall": JSON.stringify({ rr: 3, rw: 1, ur: 0, uw: 0, wr: 2, ww: 0 }),
      "study.hub.daily": JSON.stringify({ "2026-12-20": { a: 1, n: 20, s: 7, c: 1, g: 1 } }),
      "study.hub.bookmarks": JSON.stringify({ q1: { at: 100, note: "Ghi chú A", slug: "cbttck" } }),
      "study.hub.flashcards": JSON.stringify({ c1: { lvl: 1, dueAt: t1, seen: 1 } }),
      "study.cbttck.flowchart.mastered": JSON.stringify(["t1", "t2"]),
      "study.cbttck.game": JSON.stringify({ "term-guess": { best: 60, stars: 2, plays: 2, lastAt: t1 } }),
      "study.game.profile": JSON.stringify({ v: 1, xp: 200, streak: { last: "2026-12-20", cur: 2, best: 3 }, stats: { games: 4, right: 30 }, exams: ["CBTTCK"], badges: { "first-game": 1000 }, playLog: { "2026-12-20": 2 }, dailyLog: {} }),
      "study.hub.theme": JSON.stringify("dark")
    };
    const incoming = {
      "study.cbttck.history": JSON.stringify([{ startAt: 100, endedAt: 150, mode: "exam", answers: [0, 1] }, { startAt: 200, endedAt: 260, mode: "exam", answers: [1, 1] }]),
      "study.pl-ck-ttck.history": JSON.stringify([{ startAt: 300, endedAt: 350, mode: "exam", answers: [0] }]),
      "study.cbttck.srs": JSON.stringify({ q2: { step: 0, dueAt: t1 + 4 * DAY } }),
      "study.hub.seen": JSON.stringify({ q1: 15 * 8 + 0, q3: 14 * 8 + 3 }),
      "study.hub.recall": JSON.stringify({ rr: 5, rw: 0, ur: 1, uw: 0, wr: 1, ww: 2 }),
      "study.hub.daily": JSON.stringify({ "2026-12-20": { a: 2, n: 50, s: 16, c: 2, g: 0 }, "2026-12-21": { a: 1, n: 10, s: 0, c: 0, g: 2 } }),
      "study.pl-ck-ttck.bookmarks": JSON.stringify({ q9: { at: 200, note: "Ghi chú B" } }),
      "study.hub.flashcards": JSON.stringify({ c1: { lvl: 2, dueAt: t2, seen: 2 }, c2: { lvl: 0, dueAt: 0, seen: 1 } }),
      "study.cbttck.flowchart.mastered": JSON.stringify(["t2", "t3"]),
      "study.cbttck.game": JSON.stringify({ "term-guess": { best: 90, stars: 3, plays: 5, lastAt: t2 } }),
      "study.game.profile": JSON.stringify({ v: 1, xp: 350, streak: { last: "2026-12-21", cur: 3, best: 3 }, stats: { games: 6, right: 20 }, exams: ["PL-CK-TTCK"], badges: { "first-game": 900, "streak-3": 1500 }, playLog: { "2026-12-20": 1, "2026-12-21": 3 }, dailyLog: {} }),
      "study.hub.theme": JSON.stringify("light"),
      "study.bad.json": "{broken"
    };

    const r1 = M.mergeEntries(local, incoming);
    const m = r1.merged;

    assert.equal(JSON.parse(m["study.cbttck.history"]).length, 2);
    assert.equal(JSON.parse(m["study.pl-ck-ttck.history"]).length, 1);
    // q2 đã chuyển sang srs mới hơn lastAt của wrong -> bỏ khỏi wrong, giữ ở srs
    assert.equal(JSON.parse(m["study.cbttck.wrong"]).q2, undefined);
    assert.ok(JSON.parse(m["study.cbttck.srs"]).q2);
    // seen: q1 lấy ngày mới hơn (15) nhưng vẫn giữ cờ FIRST_OK (2) từ ngày 10
    assert.equal(JSON.parse(m["study.hub.seen"]).q1, 15 * 8 + 2);
    assert.equal(JSON.parse(m["study.hub.recall"]).rr, 5);
    assert.equal(JSON.parse(m["study.hub.daily"])["2026-12-20"].n, 50);
    assert.equal(JSON.parse(m["study.hub.daily"])["2026-12-20"].g, 1);
    // legacy bookmarks từ máy B được gộp vào study.hub.bookmarks
    const bms = JSON.parse(m["study.hub.bookmarks"]);
    assert.equal(bms.q1.note, "Ghi chú A");
    assert.equal(bms.q9.note, "Ghi chú B");
    assert.equal(m["study.pl-ck-ttck.bookmarks"], undefined);
    assert.equal(JSON.parse(m["study.hub.flashcards"]).c1.lvl, 2);
    assert.deepEqual([...JSON.parse(m["study.cbttck.flowchart.mastered"])].sort(), ["t1", "t2", "t3"]);
    assert.equal(JSON.parse(m["study.cbttck.game"])["term-guess"].best, 90);
    const prof = JSON.parse(m["study.game.profile"]);
    assert.equal(prof.xp, 350);
    assert.equal(prof.streak.cur, 3);
    assert.equal(prof.badges["first-game"], 900);
    assert.equal(prof.exams.length, 2);
    // theme giữ lựa chọn của máy hiện tại
    assert.equal(JSON.parse(m["study.hub.theme"]), "dark");
    assert.equal(m["study.bad.json"], undefined);

    // Lũy đẳng (Idempotency): gộp thêm lần nữa với cùng incoming -> kết quả giữ nguyên hoàn toàn (không cộng đôi XP/lượt)
    const r2 = M.mergeEntries(m, incoming);
    assert.deepEqual({ ...r2.merged }, { ...m });
  });

  it("estimateUsage tính đúng byte UTF-16 theo từng nhóm và từng môn", () => {
    const M = loadMerge();
    const map = new Map([
      ["study.cbttck.history", JSON.stringify([{ startAt: 1, qs: [{ q: "abc" }] }])],
      ["study.hub.seen", JSON.stringify({ q1: 11 })],
      ["other.key", "ignored"]
    ]);
    const fakeStorage = {
      get length() { return map.size; },
      key: i => [...map.keys()][i],
      getItem: k => map.get(k)
    };
    const u = M.estimateUsage(fakeStorage);
    assert.ok(u.totalBytes > 0);
    assert.ok(u.categories.history.bytes > 0);
    assert.ok(u.categories.seen.bytes > 0);
    assert.equal(u.bySlug.cbttck.historyCount, 1);
    assert.equal(u.bySlug.cbttck.fullCount, 1);
  });
});
