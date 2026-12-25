const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const src = f => fs.readFileSync(path.join(LIB, f), "utf8");

function setup() {
  const m = new Map();
  const st = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i] };
  const q = i => ({ q: "Câu số " + i, options: ["a", "b", "c", "d"], answer: 1, topic: "T" });
  const window = { STUDY_DATA: { PS: { bank: [q(1), q(2), q(3)] }, QLQ: { bank: [q(2), q(3), q(4)] }, MGCK: { bank: [] } } };
  const code = ["study-progress-store.js", "study-seen-store.js", "study-activity-log.js", "study-option-order.js", "study-review.js", "study-review-wrong.js"].map(src).join("\n");
  return { st, q, bank: c => window.STUDY_DATA[c].bank, ...new Function("localStorage", "window", code + "\nreturn { SP: StudyProgress, A: StudyActivity, Seen: StudySeen, C: ReviewCommon, R: ReviewWrong };")(st, window) };
}
const wrong = (miss, o = {}) => ({ miss, streak: 0, lastAt: 1, dueAt: 0, ...o });

describe("ReviewWrong", () => {
  it("câu trùng giữa 2 môn chỉ hỏi 1 lần, lấy số lần sai lớn nhất", async () => {
    const { st, q, SP, R } = setup(), k = i => SP.qHash(q(i));
    st.setItem("study.ps.wrong", JSON.stringify({ [k(1)]: wrong(1), [k(2)]: wrong(1), [k(3)]: wrong(2) }));
    st.setItem("study.qlq.wrong", JSON.stringify({ [k(2)]: wrong(5), [k(3)]: wrong(1), [k(4)]: wrong(1) }));
    const r = await R.buildQueue({ code: "", all: false, n: 30 });
    assert.equal(r.total, 4);
    assert.equal(new Set(r.queue.map(i => i.k)).size, r.queue.length);
    assert.deepEqual([r.queue[0].k, r.queue[0].miss, r.queue[0].codes], [k(2), 5, ["QLQ", "PS"]]);
    const one = await R.buildQueue({ code: "PS", all: false, n: 30 });
    assert.deepEqual(one.queue.map(i => i.codes.join()), ["PS", "PS", "PS"]);
  });

  it("1 câu trả lời ghi về mọi môn có câu đó, nhật ký chỉ đếm 1 câu", async () => {
    const { st, q, SP, A, R } = setup(), k = SP.qHash(q(2));
    st.setItem("study.ps.wrong", JSON.stringify({ [k]: wrong(1, { streak: 1 }) }));
    st.setItem("study.qlq.wrong", JSON.stringify({ [k]: wrong(3) }));
    const it1 = (await R.buildQueue({ code: "", all: false, n: 30 })).queue[0];
    assert.match(R.apply(it1, true), /Đúng lần 1\/2/);
    assert.equal(SP.readWrongMap("study.ps.wrong")[k], undefined, "PS đã đúng 2 lần nên gỡ");
    assert.equal(SP.readWrongMap("study.qlq.wrong")[k].streak, 1);
    assert.ok(SP.readSrs("study.ps.wrong")[k], "câu vừa gỡ vào hàng củng cố");
    R.apply(it1, false);
    assert.equal(SP.readWrongMap("study.ps.wrong")[k].miss, 1);
    assert.equal(SP.readWrongMap("study.qlq.wrong")[k].miss, 4);
    const [day] = Object.values(A.read());
    assert.deepEqual([day.a, day.n], [1, 2]);
  });

  it("đổi câu vừa đúng thành đoán thôi: lịch ôn như chưa trả lời, hẹn hôm sau; vòng củng cố không lên bậc", async () => {
    const { st, q, SP, Seen, R } = setup(), k = SP.qHash(q(1)), k2 = SP.qHash(q(4)), key = s => `study.${s}.wrong`;
    st.setItem(key("ps"), JSON.stringify({ [k]: wrong(3, { streak: 1 }) }));
    st.setItem("study.qlq.srs", JSON.stringify({ [k2]: { step: 1, dueAt: 5 } }));
    const { queue } = await R.buildQueue({ code: "", all: false, n: 30 });
    assert.match(R.apply(queue[0], true), /Đã khắc phục/);
    assert.match(R.markGuess(queue[0]), /chưa chắc/);
    const v = SP.readWrongMap(key("ps"))[k];
    assert.deepEqual([v.miss, v.streak, v.dueAt > Date.now()], [3, 1, true]);
    assert.equal(SP.readSrs(key("ps"))[k], undefined);
    assert.equal(Seen.stateOf(Seen.load().seen[k]), "u");
    assert.match(R.apply(queue[1], true), /Hoàn tất/);
    R.markGuess(queue[1]);
    const srs = SP.readSrs(key("qlq"))[k2];
    assert.equal(srs.step, 1);
    assert.ok(srs.dueAt > Date.now() + 5 * 864e5);
    assert.equal(SP.readWrongMap(key("qlq"))[k2], undefined);
  });

  it("trùng lời dẫn nhưng đáp án đúng khác nhau thì hỏi riêng từng môn, trả lời câu này không đụng câu kia", async () => {
    const { st, SP, R, bank } = setup(), same = o => ({ q: "Phát biểu nào sau đây là đúng?", options: o, answer: 0, topic: "T" });
    bank("PS").push(same(["Biên độ ≤ 10%", "x"])); bank("QLQ").push(same(["Biên độ ≥ 10%", "x"])); bank("MGCK").push(same(["biên độ  ≤ 10%.", "y"]));
    const k = SP.qHash(same([])), key = s => `study.${s}.wrong`;
    st.setItem(key("ps"), JSON.stringify({ [k]: wrong(1, { streak: 1 }) }));
    st.setItem(key("qlq"), JSON.stringify({ [k]: wrong(3, { streak: 1 }) }));
    st.setItem(key("mgck"), JSON.stringify({ [k]: wrong(2, { streak: 1 }) }));
    const { queue } = await R.buildQueue({ code: "", all: false, n: 30 });
    assert.deepEqual(queue.map(i => [i.codes.join("+"), i.miss, i.q.options[0]]), [["QLQ", 3, "Biên độ ≥ 10%"], ["MGCK+PS", 2, "biên độ  ≤ 10%."]]);
    R.apply(queue[0], true);
    assert.deepEqual(["qlq", "ps", "mgck"].map(s => Object.keys(SP.readWrongMap(key(s))).length), [0, 1, 1]);
    R.apply(queue[1], true);
    assert.deepEqual(["qlq", "ps", "mgck"].map(s => Object.keys(SP.readWrongMap(key(s))).length), [0, 0, 0]);
  });

  it("chỉ giữ thứ tự gốc khi giải thích nhắc chữ cái của phương án hoặc câu đánh dấu fixed", () => {
    const { C } = setup(), keep = explain => C.keepOrder({ q: "?", options: ["a"], answer: 0, explain });
    for (const t of ["Phương án B là bán hàng truyền thống.", "đáp án C theo file", "Kiểu Mỹ có thể thực hiện sớm nên B sai", "Cả A và B đều đúng"]) assert.equal(keep(t), true, t);
    for (const t of ["Công ty A mua cổ phiếu của công ty B.", "Cả cổ đông lẫn trái chủ", "Hệ số Beta đo rủi ro hệ thống", "", undefined]) assert.equal(keep(t), false, String(t));
    assert.equal(C.keepOrder({ fixed: true }), true);
  });

  it("sai ở môn này, đang củng cố ở môn kia ⇒ 1 câu; trả lời sai đưa cả 2 môn về danh sách sai", async () => {
    const { st, q, SP, R } = setup(), k = SP.qHash(q(3));
    st.setItem("study.ps.wrong", JSON.stringify({ [k]: wrong(1) }));
    st.setItem("study.qlq.wrong", "{}");
    st.setItem("study.qlq.srs", JSON.stringify({ [k]: { step: 0, dueAt: 0 } }));
    const r = await R.buildQueue({ code: "", all: false, n: 30 });
    assert.deepEqual([r.queue.length, r.queue[0].kind, r.queue[0].entries.length], [1, "wrong", 2]);
    R.apply(r.queue[0], false);
    assert.equal(SP.readWrongMap("study.qlq.wrong")[k].miss, 1);
    assert.deepEqual(SP.readSrs("study.qlq.wrong"), {});
  });
});
