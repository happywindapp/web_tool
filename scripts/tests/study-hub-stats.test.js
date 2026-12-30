const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const read = f => fs.readFileSync(path.join(LIB, f), "utf8");
const H = require(path.join(LIB, "study-hub-stats.js"));
const makeStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i] };
};
const loadStore = storage => new Function("localStorage", read("study-progress-store.js") + "\nreturn StudyProgress;")(storage);

const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const rec = (ts, ok, n = 4, mode) => ({ mode, endedAt: ts, answers: Array(n).fill(0), qs: Array.from({ length: n }, (_, i) => ({ q: "q" + i, answer: i < ok ? 0 : 1 })) });

describe("StudyHubStats", () => {
  it("scoreOf/summarizeHistory: điểm thang 10, bỏ drill/practice, avg3 = 3 lần gần nhất", () => {
    assert.equal(H.scoreOf(rec(1, 3)), 7.5);
    const hist = [rec(4, 4), rec(3, 2), rec(2, 0), rec(1, 4), rec(5, 0, 4, "drill")];
    const s = H.summarizeHistory(hist);
    assert.deepEqual([s.count, s.best, s.latest, s.avg3], [4, 10, 10, 5]);
    assert.equal(H.summarizeHistory([rec(1, 4, 4, "practice")]), null);
  });

  it("streak: tính liên tiếp, hôm nay chưa học vẫn giữ chuỗi từ hôm qua, đứt ngày thì về 0", () => {
    const now = D(2026, 12, 23);
    const act = H.activity([[rec(D(2026, 12, 22), 1), rec(D(2026, 12, 21), 1), rec(D(2026, 12, 19), 1)]]);
    assert.deepEqual(H.streak(act.byDay, now), { days: 2, activeToday: false });
    const act2 = H.activity([[rec(now, 1), rec(D(2026, 12, 22), 1)]]);
    assert.deepEqual(H.streak(act2.byDay, now), { days: 2, activeToday: true });
    assert.equal(H.streak(H.activity([[rec(D(2026, 12, 10), 1)]]).byDay, now).days, 0);
  });

  it("lastDays trả đủ 14 ngày, cộng gộp reviewLog và tính điểm TB ngày", () => {
    const now = D(2026, 12, 23);
    const act = H.activity([[rec(now, 3), rec(now, 1), rec(now, 4, 4, "drill")]], { "2026-12-22": { attempts: 1, answered: 6 } });
    const days = H.lastDays(act.byDay, 14, now);
    assert.equal(days.length, 14);
    assert.equal(days[0].key, "2026-12-10");
    assert.equal(days[12].answered, 6);
    assert.equal(days[12].avgScore, null);
    assert.equal(days[13].answered, 12);
    assert.equal(days[13].avgScore, 5);
    assert.deepEqual(H.streak(act.byDay, now), { days: 2, activeToday: true });
  });

  it("countWrong: đếm câu cần ôn, câu đến hạn, bỏ câu không còn trong ngân hàng đề", () => {
    const now = D(2026, 12, 23), map = { a: { miss: 1, dueAt: 0 }, b: { miss: 1, dueAt: now + 1 }, c: { miss: 0 } };
    assert.deepEqual(H.countWrong(map, now), { n: 2, due: 1, dueKeys: ["a"] });
    assert.deepEqual(H.countWrong(map, now, k => k !== "a"), { n: 1, due: 0, dueKeys: [] });
    assert.deepEqual(H.countWrong({}, now), { n: 0, due: 0, dueKeys: [] });
    assert.equal(H.scoreOf({ ...rec(now, 2), qs: rec(now, 2).qs.map(q => ({ k: q.q, answer: q.answer })) }), 5);
  });

  it("gợi ý môn yếu trỏ thẳng tới chủ đề yếu nhất nếu đã biết", () => {
    const s = item("PS", { attempts: 1, avg3: 4, lastAt: D(2026, 12, 23), weak: [{ topic: "Hợp đồng & ký quỹ – phần 1" }] });
    const o = H.suggest([s], { target: 7, now: D(2026, 12, 23) })[0];
    assert.equal(new URLSearchParams(o.href.split("#practice&")[1]).get("topic"), "Hợp đồng & ký quỹ – phần 1");
    assert.equal(o.title, "Luyện PS: Hợp đồng & ký quỹ – phần 1");
  });

  it("dueTotal: câu trùng giữa các môn chỉ tính 1 lần", () => {
    assert.equal(H.dueTotal([item("A", { wrong: { n: 2, due: 2, dueKeys: ["x", "y"] } }), item("B", { wrong: { n: 1, due: 1, dueKeys: ["x"] }, reinforce: { n: 1, due: 1, dueKeys: ["y"] } })]), 2);
    assert.equal(H.dueTotal([item("A")]), 0);
  });

  const item = (code, o = {}) => ({ code, name: code, attempts: 0, avg3: 0, lastAt: 0, hasExam: false, answered: 0, total: 0, mastered: 0, wrong: { n: 0, due: 0 }, reinforce: { n: 0, due: 0 }, bookmarks: 0, ...o });

  it("suggest ưu tiên: làm dở > câu đến hạn > môn yếu > môn lâu chưa học > môn mới, không trùng môn", () => {
    const now = D(2026, 12, 23);
    const items = [
      item("A", { hasExam: true, answered: 5, total: 50, attempts: 1, avg3: 3 }),
      item("B", { attempts: 2, avg3: 4, wrong: { n: 2, due: 2, dueKeys: ["x", "y"] }, lastAt: now - 10 * H.DAY }),
      item("C", { attempts: 1, avg3: 9, lastAt: now - 9 * H.DAY }),
      item("D")
    ];
    const kinds = H.suggest(items, { target: 7, now }).map(o => o.kind + ":" + (o.code || ""));
    assert.deepEqual(kinds, ["resume:A", "review:", "weak:B", "stale:C", "new:D"]);
    assert.deepEqual(H.suggest([item("A")], { now }).map(o => o.kind), ["new"]);
  });

  it("roadmapStatus & sortItems", () => {
    assert.equal(H.roadmapStatus(item("A", { attempts: 1, avg3: 7 }), 7), "done");
    assert.equal(H.roadmapStatus(item("A", { attempts: 1, avg3: 6 }), 7), "wip");
    assert.equal(H.roadmapStatus(item("A"), 7), "none");
    const l = [item("A", { ord: 0, attempts: 1, avg3: 8, lastAt: 5 }), item("B", { ord: 1 }), item("C", { ord: 2, attempts: 1, avg3: 3, lastAt: 9, wrong: { n: 3, due: 0 } })];
    assert.deepEqual(H.sortItems(l, "low").map(s => s.code), ["C", "A", "B"]);
    assert.deepEqual(H.sortItems(l, "recent").map(s => s.code), ["C", "A", "B"]);
    assert.deepEqual(H.sortItems(l, "wrong").map(s => s.code), ["C", "A", "B"]);
    assert.deepEqual(H.sortItems(l, "default").map(s => s.code), ["A", "B", "C"]);
    assert.deepEqual(H.sortItems(l, "default", ["C", "B"]).map(s => s.code), ["B", "C", "A"]);
  });

  it("heatmapCells chia mức 0..4 và recentRecords sắp mới nhất trước", () => {
    const now = D(2026, 12, 30);
    const byDay = { [H.dayKey(now)]: { attempts: 1, answered: 40, scoreSum: 8, scoreCount: 1 }, [H.dayKey(now - H.DAY)]: { attempts: 1, answered: 10, scoreSum: 6, scoreCount: 1 } };
    const cells = H.heatmapCells(byDay, 7, now);
    assert.equal(cells.length, 7);
    assert.equal(cells[6].level, 4);
    assert.equal(cells[5].level, 1);
    assert.equal(cells[0].level, 0);
    const items = [
      { code: "A", hist: [{ startAt: 100, endedAt: 200, score: 7, answers: [0] }] },
      { code: "B", hist: [{ startAt: 300, endedAt: 500, mode: "practice", score: 9, answers: [1] }] }
    ];
    const recs = H.recentRecords(items, 5);
    assert.deepEqual(recs.map(r => r.code), ["B", "A"]);
    assert.equal(recs[0].mode, "practice");
  });

  it("validGoal kẹp điểm ≥ ngưỡng đậu, goalInfo đếm ngược và gợi ý câu/ngày", () => {
    const g = H.validGoal({ path: "1", date: "2027-01-02", target: 2, daily: 9999 });
    assert.deepEqual([g.target, g.daily], [5, 500]);
    assert.equal(H.validGoal({ date: "bậy" }).date, "");
    const info = H.goalInfo({ ...g, daily: 0, target: 7 }, [item("A", { attempts: 1, avg3: 4 }), item("B", { attempts: 1, avg3: 8 }), item("C")], 12, D(2026, 12, 23));
    assert.deepEqual([info.daysLeft, info.unmet.length, info.belowPass.length, info.recommended, info.daily], [10, 2, 1, 10, 10]);
  });

  it("backupDue: chỉ nhắc khi có dữ liệu, quá 7 ngày và hết thời gian hoãn", () => {
    const now = D(2026, 12, 23);
    assert.equal(H.backupDue({ last: null, snooze: null, hasData: false, now }), false);
    assert.equal(H.backupDue({ last: null, snooze: null, hasData: true, now }), true);
    assert.equal(H.backupDue({ last: now - 3 * H.DAY, snooze: null, hasData: true, now }), false);
    assert.equal(H.backupDue({ last: now - 8 * H.DAY, snooze: now + H.DAY, hasData: true, now }), false);
  });
});

describe("StudyProgress củng cố (3 → 7 ngày)", () => {
  it("gỡ khỏi danh sách sai ⇒ tự vào hàng củng cố; đúng 2 lần đến hạn ⇒ xong; sai ⇒ bị loại", () => {
    const st = makeStorage(), SP = loadStore(st), w = "study.x.wrong", now = Date.now();
    SP.saveWrongMap(w, { k1: { miss: 1, streak: 1, dueAt: 0 }, k2: { miss: 2, streak: 1, dueAt: 0 } });
    const m = SP.readWrongMap(w); delete m.k1; delete m.k2;
    SP.saveWrongMap(w, m);
    assert.deepEqual(Object.keys(SP.readSrs(w)).sort(), ["k1", "k2"]);
    const d3 = new Date(); d3.setHours(0, 0, 0, 0); d3.setDate(d3.getDate() + 3);
    assert.equal(SP.readSrs(w).k1.dueAt, d3.getTime());
    assert.equal(SP.answerReinforce(w, "k1", true, now), null, "chưa đến hạn");
    const later = now + 4 * 86400000;
    assert.equal(SP.answerReinforce(w, "k1", true, later), "next");
    assert.equal(SP.answerReinforce(w, "k1", true, later), null);
    assert.equal(SP.answerReinforce(w, "k1", true, later + 8 * 86400000), "done");
    assert.equal(SP.answerReinforce(w, "k2", false, later), "dropped");
    assert.deepEqual(SP.readSrs(w), {});
  });

  it("countReinforce bỏ qua câu đang nằm trong danh sách sai", () => {
    const st = makeStorage(), SP = loadStore(st), w = "study.x.wrong";
    SP.enrollReinforce(w, ["a", "b"], 0);
    SP.saveWrongMap(w, { b: { miss: 1, streak: 0, dueAt: 0 } });
    assert.deepEqual(SP.countReinforce(w, Date.now()), { n: 1, due: 1, keys: ["a"], dueKeys: ["a"] });
  });

  it("deriveWrongMap suy đúng danh sách sai từ history", () => {
    const st = makeStorage(), SP = loadStore(st), now = D(2026, 12, 23);
    const m = SP.deriveWrongMap([rec(now, 2)], now);
    assert.equal(Object.keys(m).length, 2);
    assert.equal(SP.deriveWrongMap(null, now) && Object.keys(SP.deriveWrongMap(null, now)).length, 0);
  });

  it("StudyBookmarks lưu, ghi chú và xóa không cần DOM", () => {
    const st = makeStorage(), SP = loadStore(st);
    const BM = new Function("localStorage", "StudyProgress", read("study-bookmarks.js") + "\nreturn StudyBookmarks;")(st, SP);
    const q = { q: "Câu hỏi mẫu" };
    assert.equal(BM.toggle("ps", q), true);
    assert.equal(BM.count("ps"), 1);
    const k = SP.qHash(q);
    assert.equal(BM.setNote("ps", k, "nhớ kỹ"), true);
    assert.equal(BM.read("ps")[k].note, "nhớ kỹ");
    assert.equal(BM.toggle("ps", q), false);
    assert.equal(BM.count("ps"), 0);
    assert.equal(st.getItem("study.ps.bookmarks"), null);
  });

  it("không đụng key khác *.wrong", () => {
    const st = makeStorage(), SP = loadStore(st);
    SP.saveWrongMap("other", { a: { miss: 1 } }); SP.saveWrongMap("other", {});
    assert.equal(st.length, 1);
  });
});
