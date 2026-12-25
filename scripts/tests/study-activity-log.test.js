const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const S = require(path.join(LIB, "study-hub-stats.js"));
const makeStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i] };
};
const load = st => new Function("localStorage", fs.readFileSync(path.join(LIB, "study-activity-log.js"), "utf8") + "\nreturn StudyActivity;")(st);
const D = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const practice = ts => ({ mode: "practice", endedAt: ts, answers: Array(20).fill(0), qs: Array.from({ length: 20 }, (_, i) => ({ q: "q" + i, answer: 0 })) });

describe("StudyActivity (study.hub.daily)", () => {
  it("chuỗi ngày và tổng câu không hụt khi history đã bị cắt còn 20 lượt luyện tập", () => {
    const A = load(makeStorage()), now = D(2026, 12, 25);
    let hist = [];
    for (let day = 9; day >= 0; day--) for (let t = 0; t < 5; t++) {
      const ts = D(2026, 12, 25 - day, 10 + t);
      A.record({ ts, answered: 20 });
      hist = [practice(ts), ...hist].slice(0, 20);
    }
    assert.equal(S.streak(S.activity([hist]).byDay, now).days, 4, "chỉ dựa vào history thì hụt");
    const act = A.toActivity(A.sync(S.activity([hist]).byDay, {}));
    assert.equal(S.streak(act.byDay, now).days, 10);
    assert.deepEqual(act.total, { attempts: 50, answered: 1000 });
  });

  it("sync bù dữ liệu cũ, gọi lại nhiều lần không đếm trùng, không ghi khi không đổi", () => {
    const st = makeStorage(), A = load(st), byDay = S.activity([[practice(D(2026, 12, 20)), practice(D(2026, 12, 21))]], { "2026-12-21": { attempts: 1, answered: 7 } }).byDay;
    A.sync(byDay, { "2026-12-22": 2 });
    const first = st.getItem(A.KEY);
    let writes = 0; const set = st.setItem; st.setItem = (k, v) => { writes++; set(k, v); };
    for (let i = 0; i < 3; i++) A.sync(byDay, { "2026-12-22": 2 });
    assert.equal(st.getItem(A.KEY), first);
    assert.equal(writes, 0);
    assert.deepEqual(A.toActivity(A.read()).total, { attempts: 5, answered: 47 });
  });

  it("nhật ký nhiều hơn history thì giữ nhật ký; điểm TB ngày lấy từ các lần thi", () => {
    const A = load(makeStorage()), ts = D(2026, 12, 25);
    A.record({ ts, answered: 50, score: 7.4 }); A.record({ ts, answered: 50, score: 6.1 }); A.record({ ts, attempts: 0, answered: 1 });
    const days = A.sync({ "2026-12-25": { attempts: 1, answered: 50, scoreSum: 7.4, scoreCount: 1 } }, {});
    assert.deepEqual(days["2026-12-25"], { a: 2, n: 101, s: 13.5, c: 2, g: 0 });
    assert.equal(S.lastDays(A.toActivity(days).byDay, 1, ts)[0].avgScore, 6.8);
  });

  it("ngày chơi game tính vào chuỗi: playLog + chuỗi hiện tại, qua cả mốc đổi tháng", () => {
    const A = load(makeStorage());
    const g = A.gameDays({ playLog: { "2026-12-01|PS|a": 2, "2026-12-01|QLQ|b": 1 }, streak: { last: "2026-12-02", cur: 4 } });
    assert.deepEqual(g, { "2026-12-01": 3, "2026-12-02": 1, "2026-11-30": 1, "2026-11-29": 1 });
    const act = A.toActivity(A.sync({}, g));
    assert.equal(S.streak(act.byDay, D(2026, 12, 2)).days, 4);
    assert.deepEqual(A.gameDays({ playLog: {}, streak: { last: "", cur: 0 } }), {});
  });

  it("xóa kết quả thì trừ lượt, câu, điểm của ngày đó; ngày không còn gì thì mất khỏi chuỗi", () => {
    const A = load(makeStorage()), ts = D(2026, 12, 25), blank = { mode: "exam", endedAt: ts, answers: [null, null] };
    const exam = { endedAt: ts, answers: [0, 1, null] }, drill = { mode: "drill", endedAt: ts, answers: [0, 1] };
    A.recordExam(blank, 0);
    A.recordExam(blank, 0, true);
    assert.deepEqual(A.read(), {});
    A.recordExam(exam, 6.7); A.recordExam(drill, 10); A.recordExam(blank, 0);
    A.recordExam(blank, 0, true);
    assert.deepEqual(A.read()["2026-12-25"], { a: 2, n: 4, s: 6.7, c: 1, g: 0 });
    A.recordExam({ ...exam, endedAt: D(2026, 12, 20) }, 6.7, true);
    assert.deepEqual(Object.keys(A.read()), ["2026-12-25"], "ngày chưa có trong nhật ký thì bỏ qua");
  });

  it("dữ liệu hỏng hoặc bộ nhớ bị chặn không làm vỡ trang", () => {
    const st = makeStorage(), A = load(st);
    st.setItem(A.KEY, "{hỏng"); assert.deepEqual(A.read(), {});
    st.setItem(A.KEY, JSON.stringify({ "2026-12-25": { a: "x", n: -3 }, bậy: { a: 1 } }));
    assert.deepEqual(A.read(), { "2026-12-25": { a: 0, n: 0, s: 0, c: 0, g: 0 } });
    st.setItem = () => { throw new Error("QuotaExceededError"); };
    assert.equal(A.record({ answered: 1 }), false);
  });
});
