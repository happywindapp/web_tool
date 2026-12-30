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

function loadStorageDialog(fakeStorage, progress) {
  const ctx = vm.createContext({
    localStorage: fakeStorage,
    StudyProgress: progress,
    StudyBackupMerge: loadMerge(),
    JSON, Math, Set, Map, Array, Object, Number, String, Boolean,
    document: { createElement: () => ({}), body: { append() {} } }
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study/lib/study-storage-dialog.js"), "utf8"), ctx);
  return vm.runInContext("StudyStorageDialog", ctx);
}

function loadProgress(fakeStorage) {
  const ctx = vm.createContext({
    localStorage: fakeStorage,
    Date, Math, Set, Map, Array, Object, Number, String, Boolean, JSON, RegExp,
    alert: () => {}
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study/lib/study-progress-store.js"), "utf8"), ctx);
  return vm.runInContext("StudyProgress", ctx);
}

function makeQuotaStorage(initial, maxChars) {
  const map = new Map(Object.entries(initial));
  const used = () => [...map.entries()].reduce((s, [k, v]) => s + k.length + v.length, 0);
  return {
    map,
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    removeItem: k => { map.delete(k); },
    setItem: (k, v) => {
      const s = String(v);
      const cur = map.has(k) ? k.length + map.get(k).length : 0;
      if (used() - cur + k.length + s.length > maxChars) {
        const e = new Error("QuotaExceededError");
        e.name = "QuotaExceededError";
        throw e;
      }
      map.set(k, s);
    }
  };
}

describe("Phase 10 — StudyBackupMerge", () => {
  it("H1: giữ khóa .wrong rỗng khi có ở local hoặc khi máy mới nhập file có history + .wrong={}", () => {
    const M = loadMerge();
    const localWithEmpty = {
      "study.ps.wrong": "{}",
      "study.ps.history": JSON.stringify([{ startAt: 1, endedAt: 2, answers: [1], qs: [{ q: "Câu 1", answer: 0 }] }])
    };
    const r1 = M.mergeEntries(localWithEmpty, { "study.hub.goal": JSON.stringify({ targetScore: 8 }) });
    assert.equal(r1.merged["study.ps.wrong"], "{}");

    const r2 = M.mergeEntries({}, {
      "study.ps.wrong": "{}",
      "study.ps.history": JSON.stringify([{ startAt: 1, endedAt: 2, answers: [1], qs: [{ q: "Câu 1", answer: 0 }] }])
    });
    assert.equal(r2.merged["study.ps.wrong"], "{}");

    // Local có history nhưng CHƯA có khóa .wrong thì không ghi {} để loadWrong dựng từ history còn chạy
    const r3 = M.mergeEntries({
      "study.ps.history": JSON.stringify([{ startAt: 1, endedAt: 2, answers: [1], qs: [{ q: "Câu 1", answer: 0 }] }])
    }, { "study.ps.wrong": "{}" });
    assert.equal(r3.merged["study.ps.wrong"], undefined);
  });

  it("H2: gộp study.calc.mastery, study.calc.favs, study.calc.sessions và giữ bản local với khóa lạ", () => {
    const M = loadMerge();
    const local = {
      "study.calc.mastery": JSON.stringify({
        a: { ok: 2, fail: 0, ts: 200, streak: 0, step: 0, dueAt: null },
        b: { ok: 1, fail: 1, ts: 100, streak: 0, step: 0, dueAt: 0 }
      }),
      "study.calc.favs": JSON.stringify(["f1", "f2"]),
      "study.calc.sessions": JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ ts: 1000 + i, subject: "PS", n: 10, ok: 5, sec: 60, mode: "mcq" }))),
      "study.unknown.custom": JSON.stringify({ from: "local" })
    };
    const incoming = {
      "study.calc.mastery": JSON.stringify({
        a: { ok: 1, fail: 0, ts: 150, streak: 0, step: 0, dueAt: null },
        b: { ok: 2, fail: 1, ts: 300, streak: 1, step: 0, dueAt: 999 },
        c: { ok: 1, fail: 0, ts: 50, streak: 0, step: 0, dueAt: null }
      }),
      "study.calc.favs": JSON.stringify(["f2", "f3"]),
      "study.calc.sessions": JSON.stringify([
        { ts: 1000, subject: "PS", n: 10, ok: 5, sec: 60, mode: "mcq" },
        ...Array.from({ length: 15 }, (_, i) => ({ ts: 2000 + i, subject: "QLQ", n: 10, ok: 8, sec: 40, mode: "type" }))
      ]),
      "study.unknown.custom": JSON.stringify({ from: "incoming" })
    };
    const r1 = M.mergeEntries(local, incoming);
    const mast = JSON.parse(r1.merged["study.calc.mastery"]);
    assert.equal(mast.a.ts, 200);
    assert.equal(mast.b.ts, 300);
    assert.equal(mast.c.ts, 50);
    assert.deepEqual(JSON.parse(r1.merged["study.calc.favs"]), ["f1", "f2", "f3"]);
    const sess = JSON.parse(r1.merged["study.calc.sessions"]);
    assert.equal(sess.length, 30);
    assert.equal(sess[0].ts, 2014);
    assert.deepEqual(JSON.parse(r1.merged["study.unknown.custom"]), { from: "local" });
    const r2 = M.mergeEntries(r1.merged, incoming);
    assert.deepEqual({ ...r2.merged }, { ...r1.merged });
  });

  it("M4: bỏ câu đã xong cả vòng củng cố khi đủ mọi điều kiện, không làm mất câu đang sai thật", () => {
    const M = loadMerge();
    const EPOCH = Date.UTC(2026, 0, 1), DAY = 86400000;
    const d10 = EPOCH + 10 * DAY + 3600000;
    const seenDay12Ok = 12 * 8 + 1;
    const seenDay12FirstOk = 12 * 8 + 2 + 1;
    const seenDay12Unsure = 12 * 8 + 4 + 1;
    const seenDay10Ok = 10 * 8 + 1;
    const local = {
      "study.ps.wrong": "{}",
      "study.hub.seen": JSON.stringify({ qDone: seenDay12Ok, qFirst: seenDay12FirstOk, qUnsure: seenDay12Unsure, qSameDay: seenDay10Ok })
    };
    const incoming = {
      "study.ps.wrong": JSON.stringify({
        qDone: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 },
        qFirst: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 },
        qUnsure: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 },
        qSameDay: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 }
      })
    };
    const w = JSON.parse(M.mergeEntries(local, incoming).merged["study.ps.wrong"]);
    assert.equal(w.qDone, undefined, "đủ điều kiện phải bỏ khỏi wrong");
    assert.ok(w.qFirst, "có FIRST_OK phải giữ");
    assert.ok(w.qUnsure, "trạng thái unsure phải giữ");
    assert.ok(w.qSameDay, "cùng ngày phải giữ");

    // Bên kia không có khóa .wrong => giữ câu sai
    const rNoKey = M.mergeEntries({ "study.hub.seen": JSON.stringify({ qDone: seenDay12Ok }) }, {
      "study.ps.wrong": JSON.stringify({ qDone: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 } })
    });
    assert.ok(JSON.parse(rNoKey.merged["study.ps.wrong"]).qDone);

    // Câu có trong wrong của CẢ HAI bên => giữ câu sai
    const rBoth = M.mergeEntries({
      "study.ps.wrong": JSON.stringify({ qDone: { miss: 2, streak: 0, lastAt: d10, dueAt: 0 } }),
      "study.hub.seen": JSON.stringify({ qDone: seenDay12Ok })
    }, {
      "study.ps.wrong": JSON.stringify({ qDone: { miss: 1, streak: 0, lastAt: d10, dueAt: 0 } })
    });
    assert.ok(JSON.parse(rBoth.merged["study.ps.wrong"]).qDone);
  });

  it("L1: không thêm .exam từ file nếu startAt đã có trong history sau gộp", () => {
    const M = loadMerge();
    const hist = JSON.stringify([{ startAt: 500, endedAt: 600, mode: "exam", answers: [0] }]);
    const draftOld = JSON.stringify({ startAt: 500, ids: [0], answers: [0] });
    const draftLocal = JSON.stringify({ startAt: 400, ids: [0], answers: [0] });
    const r1 = M.mergeEntries({ "study.ps.history": hist }, { "study.ps.exam": draftOld });
    assert.equal(r1.merged["study.ps.exam"], undefined);
    const r2 = M.mergeEntries({ "study.ps.history": hist, "study.ps.exam": draftLocal }, { "study.ps.exam": draftOld });
    assert.equal(JSON.parse(r2.merged["study.ps.exam"]).startAt, 400);
  });

  it("L2: rollback commitSafe khôi phục cả history bị freeSpace() rút gọn khi ghi thất bại", () => {
    const makeRec = (startAt, pad) => ({ startAt, endedAt: startAt + 10, order: [[0]], answers: [0], qs: [{ q: "Q" + pad, options: ["a"], answer: 0, explain: "" }] });
    const bigHist = JSON.stringify([makeRec(1, "a".repeat(80)), makeRec(2, "b".repeat(80)), makeRec(3, "c".repeat(80))]);
    const prev = { "study.ps.history": bigHist, "study.hub.note": JSON.stringify("ok") };
    const maxChars = [...Object.entries(prev)].reduce((s, [k, v]) => s + k.length + v.length, 0) + 120;
    const fakeStorage = makeQuotaStorage(prev, maxChars);
    const SP = loadProgress(fakeStorage);
    const Dlg = loadStorageDialog(fakeStorage, SP);
    const target = { "study.ps.history": bigHist, "study.hub.note": JSON.stringify("x".repeat(400)) };
    const res = Dlg.commitSafe(target, prev);
    assert.equal(res.ok, false);
    assert.deepEqual([...res.lost], []);
    assert.equal(fakeStorage.getItem("study.ps.history"), bigHist);
    assert.equal(fakeStorage.getItem("study.hub.note"), prev["study.hub.note"]);
  });

  it("M7: estimateUsage tính theo số ký tự (không nhân đôi UTF-16) theo từng nhóm và từng môn", () => {
    const M = loadMerge();
    const hVal = JSON.stringify([{ startAt: 1, qs: [{ q: "abc" }] }]);
    const sVal = JSON.stringify({ q1: 11 });
    const map = new Map([
      ["study.cbttck.history", hVal],
      ["study.hub.seen", sVal],
      ["other.key", "ignored"]
    ]);
    const fakeStorage = {
      get length() { return map.size; },
      key: i => [...map.keys()][i],
      getItem: k => map.get(k)
    };
    const u = M.estimateUsage(fakeStorage);
    const expH = "study.cbttck.history".length + hVal.length;
    const expS = "study.hub.seen".length + sVal.length;
    assert.equal(u.totalBytes, expH + expS);
    assert.equal(u.categories.history.bytes, expH);
    assert.equal(u.categories.seen.bytes, expS);
    assert.equal(u.limitBytes, 5 * 1024 * 1024);
    assert.equal(u.bySlug.cbttck.historyCount, 1);
    assert.equal(u.bySlug.cbttck.fullCount, 1);
  });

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

  it("M5: gộp chartRange, density, pins đúng khi máy này đã có hoặc chưa có", () => {
    const M = loadMerge();
    const rKeep = M.mergeEntries(
      { "study.hub.chartRange": "30", "study.hub.density": "full", "study.hub.pins": JSON.stringify(["PS"]) },
      { "study.hub.chartRange": "90", "study.hub.density": "compact", "study.hub.pins": JSON.stringify(["QLQ"]) }
    );
    assert.equal(rKeep.merged["study.hub.chartRange"], "30");
    assert.equal(rKeep.merged["study.hub.density"], "full");
    assert.equal(rKeep.merged["study.hub.pins"], JSON.stringify(["PS"]));
    assert.equal(rKeep.stats.invalid, 0);

    const rTake = M.mergeEntries(
      {},
      { "study.hub.chartRange": "90", "study.hub.density": "compact", "study.hub.pins": JSON.stringify(["CBTTCK"]) }
    );
    assert.equal(rTake.merged["study.hub.chartRange"], "90");
    assert.equal(rTake.merged["study.hub.density"], "compact");
    assert.equal(rTake.merged["study.hub.pins"], JSON.stringify(["CBTTCK"]));
    assert.equal(rTake.stats.invalid, 0);
  });
});
