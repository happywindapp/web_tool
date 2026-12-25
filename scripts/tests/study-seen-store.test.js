const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", ".."), src = f => fs.readFileSync(path.join(ROOT, "study", "lib", f), "utf8");
const at = (d, h = 9) => new Date(2026, 10, d, h).getTime();

function setup(init = {}, limit = Infinity) {
  const s = { ...init };
  const def = (k, v) => Object.defineProperty(s, k, { value: v, enumerable: false });
  def("getItem", k => (Object.hasOwn(s, k) ? s[k] : null));
  def("setItem", (k, v) => { if (Object.entries({ ...s, [k]: v }).reduce((n, [a, b]) => n + a.length + b.length, 0) > limit) throw new Error("QuotaExceeded"); s[k] = String(v); });
  def("removeItem", k => { delete s[k]; }); def("key", i => Object.keys(s)[i]);
  Object.defineProperty(s, "length", { get: () => Object.keys(s).length, enumerable: false });
  return { s, ...new Function("localStorage", src("study-progress-store.js") + src("study-seen-store.js") + "\nreturn { SP: StudyProgress, Seen: StudySeen };")(s) };
}
const q = i => ({ q: "Câu " + i, options: ["a", "b"], answer: 0, topic: "T" });

describe("StudySeen", () => {
  it("cờ lần đầu, lần gần nhất, chưa chắc; chỉ đếm khi gặp lại vào ngày khác", () => {
    const { Seen } = setup();
    Seen.record([{ k: "a", ok: false }, { k: "b", ok: true, unsure: true }], at(1));
    Seen.record([{ k: "a", ok: true }], at(1, 20));
    let { seen, recall } = Seen.load();
    assert.deepEqual([Seen.stateOf(seen.a), Seen.firstOk(seen.a), Seen.stateOf(seen.b), Seen.firstOk(seen.b)], ["r", false, "u", true]);
    assert.deepEqual(recall, { rr: 0, rw: 0, ur: 0, uw: 0, wr: 0, ww: 0 });
    Seen.record([{ k: "a", ok: true }, { k: "b", ok: false }], at(3));
    ({ seen, recall } = Seen.load());
    assert.deepEqual([recall.rr, recall.uw, Seen.stateOf(seen.b), Seen.firstOk(seen.b)], [1, 1, "w", true]);
    assert.equal(Seen.lastDay(seen.a) - Seen.lastDay(Seen.load().seen.b), 0);
  });

  it("dựng 1 lần từ lịch sử (cả bản rút gọn), bỏ câu trống, gọi lại không đổi", () => {
    const tmp = setup().SP, slim = { k: tmp.qHash(q(2)), topic: "T", answer: 0 };
    const h = [{ endedAt: at(5), answers: [0, null, 1], qs: [q(1), q(3), slim] }, { endedAt: at(2), answers: [1], qs: [q(1)] }];
    const { s, Seen } = setup({ "study.ps.history": JSON.stringify(h), "study.qlq.history": "hỏng" });
    const { seen, recall } = Seen.load();
    assert.deepEqual(Object.keys(seen).sort(), [tmp.qHash(q(1)), slim.k].sort());
    assert.equal(recall.wr, 1);
    const saved = s["study.hub.seen"];
    Seen.load();
    assert.equal(s["study.hub.seen"], saved);
  });

  it("khôi phục file sao lưu: chỉ thêm câu còn thiếu", () => {
    const { s, SP, Seen } = setup(), k = SP.qHash(q(1));
    Seen.record([{ k, ok: true }], at(9));
    const old = Seen.load().seen[k];
    s["study.ps.history"] = JSON.stringify([{ endedAt: at(2), answers: [1, 0], qs: [q(1), q(2)] }]);
    Seen.fillFromHistories();
    assert.equal(Seen.load().seen[k], old);
    assert.ok(SP.qHash(q(2)) in Seen.load().seen);
  });

  it("bài dở nộp muộn mang ngày cũ: không đè kết quả mới hơn, không tính là quên", () => {
    const { Seen } = setup();
    Seen.record([{ k: "x", ok: true }], at(9));
    const before = Seen.load();
    Seen.record([{ k: "x", ok: false }], at(7));
    assert.deepEqual(Seen.load(), before);
  });

  it("bộ nhớ đầy: rút gọn lịch sử rồi ghi lại", () => {
    const big = [1, 2].map(d => ({ endedAt: at(d), answers: [0], order: [[0, 1]], qs: [{ ...q(d), explain: "x".repeat(4000) }] }));
    const { Seen } = setup({ "study.hub.seen": "{}", "study.ps.history": JSON.stringify(big) }, 8500);
    assert.equal(Seen.record(Array.from({ length: 30 }, (_, i) => ({ k: "khoa-" + i, ok: true })), at(3)), true);
    assert.equal(Object.keys(Seen.load().seen).length, 30);
  });
});

it("study/data/question-index.js khớp ngân hàng đề hiện tại", () => {
  assert.match(execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-study-question-index.js"), "--check"], { encoding: "utf8" }), /^OK/);
});
