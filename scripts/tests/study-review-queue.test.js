const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const src = f => fs.readFileSync(path.join(LIB, f), "utf8");

function setup(diffAnswer = []) {
  const m = new Map();
  const st = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i] };
  const q = i => ({ q: "Câu số " + i, options: ["a", "b", "c", "d"], answer: 1, topic: "T" });
  const window = { STUDY_DATA: { PS: { bank: [q(1), q(2), q(3)] }, QLQ: { bank: [q(2), q(3), q(4)] }, MGCK: { bank: [] } }, STUDY_QUESTION_DIFF_ANSWER: diffAnswer };
  const code = ["study-progress-store.js", "study-seen-store.js", "study-cross-sync.js", "study-bookmarks.js", "study-activity-log.js", "study-option-order.js", "study-review.js", "study-review-wrong.js", "study-review-custom.js", "study-review-sprint.js"].map(src).join("\n");
  return { st, q, window, bank: c => window.STUDY_DATA[c].bank, ...new Function("localStorage", "window", code + "\nreturn { SP: StudyProgress, CS: StudyCrossSync, A: StudyActivity, Seen: StudySeen, BM: StudyBookmarks, C: ReviewCommon, R: ReviewWrong, RC: ReviewCustom, RS: ReviewSprint };")(st, window) };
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
    const same = o => ({ q: "Phát biểu nào sau đây là đúng?", options: o, answer: 0, topic: "T" });
    const tmp = setup();
    const k = tmp.SP.qHash(same([]));
    const { st, SP, R, bank } = setup([k]);
    bank("PS").push(same(["Biên độ ≤ 10%", "x"])); bank("QLQ").push(same(["Biên độ ≥ 10%", "x"])); bank("MGCK").push(same(["biên độ  ≤ 10%.", "y"]));
    const key = s => `study.${s}.wrong`;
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

  it("M5: lọc theo 1 môn vẫn lan truyền sang môn kia (chưa đến hạn), không lan câu khác đáp án, và markGuess hoàn tác đủ", async () => {
    const day1 = new Date(2026, 11, 20, 10).getTime(), day2 = new Date(2026, 11, 21, 10).getTime();
    const { st, q, SP, R, bank } = setup();
    const k = SP.qHash(q(2));
    st.setItem("study.ps.wrong", JSON.stringify({ [k]: wrong(1, { streak: 1, lastAt: day1, dueAt: 0 }) }));
    st.setItem("study.qlq.wrong", JSON.stringify({ [k]: wrong(2, { streak: 1, lastAt: day1, dueAt: 0 }) }));
    const { queue } = await R.buildQueue({ code: "PS", all: false, n: 30 });
    assert.equal(queue.length, 1);
    assert.deepEqual(queue[0].codes, ["PS"]);
    // Đúng ở PS -> lan sang QLQ (không ghi trùng PS)
    R.apply(queue[0], true);
    assert.equal(SP.readWrongMap("study.ps.wrong")[k], undefined);
    assert.equal(SP.readWrongMap("study.qlq.wrong")[k], undefined);
    assert.ok(SP.readSrs("study.qlq.wrong")[k], "QLQ phải được lan truyền sang vòng củng cố");
    // Mình đoán thôi -> hoàn tác cả PS lẫn QLQ rồi ghi lại với unsure
    R.markGuess(queue[0]);
    const psW = SP.readWrongMap("study.ps.wrong")[k];
    const qlqW = SP.readWrongMap("study.qlq.wrong")[k];
    assert.ok(psW && psW.dueAt > Date.now(), "PS phải quay về wrong hẹn hôm sau");
    assert.ok(qlqW && qlqW.dueAt > Date.now(), "QLQ phải được hoàn tác về wrong hẹn hôm sau");
    assert.equal(SP.readSrs("study.qlq.wrong")[k], undefined);

    // Không lan truyền câu thuộc diff-answer
    const ambigQ = { q: "Câu khác đáp án?", options: ["x", "y"], answer: 0, topic: "T" };
    bank("PS").push(ambigQ);
    bank("QLQ").push({ ...ambigQ, answer: 1 });
    const env2 = setup([SP.qHash(ambigQ)]);
    env2.bank("PS").push(ambigQ);
    env2.bank("QLQ").push({ ...ambigQ, answer: 1 });
    const ka = env2.SP.qHash(ambigQ);
    env2.st.setItem("study.ps.wrong", JSON.stringify({ [ka]: wrong(1, { streak: 1, dueAt: 0 }) }));
    env2.st.setItem("study.qlq.wrong", JSON.stringify({ [ka]: wrong(1, { streak: 1, dueAt: 0 }) }));
    const q2 = (await env2.R.buildQueue({ code: "PS", all: false, n: 30 })).queue[0];
    env2.R.apply(q2, true);
    assert.equal(env2.SP.readWrongMap("study.ps.wrong")[ka], undefined);
    assert.ok(env2.SP.readWrongMap("study.qlq.wrong")[ka], "câu khác đáp án KHÔNG được lan truyền");
  });

  it("M1: review.html nạp question-diff-answer.js & study-cross-sync.js", () => {
    const html = fs.readFileSync(path.join(LIB, "..", "review.html"), "utf8");
    assert.match(html, /data\/question-diff-answer\.js/);
    assert.match(html, /lib\/study-cross-sync\.js/);
    assert.ok(html.indexOf("question-diff-answer.js") < html.indexOf("study-cross-sync.js"));
  });

  it("M1: ReviewBookmarks lấy đúng đáp án từ môn đã lưu v.slug với câu khác đáp án", async () => {
    const m = new Map();
    const st = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i] };
    const mkEl = (tag, cls, text) => {
      const node = {
        tagName: tag.toUpperCase(), className: cls || "", textContent: text ?? "", children: [], options: [], dataset: {}, style: {}, hidden: false, disabled: false, value: "",
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        setAttribute() {}, append(...xs) { this.children.push(...xs); }, replaceChildren(...xs) { this.children = xs; },
        querySelectorAll() { return []; }, querySelector() { return null; }
      };
      return node;
    };
    const doc = { createElement: mkEl, createTextNode: t => ({ textContent: t }) };
    const win = { STUDY_DATA: {}, STUDY_QUESTION_INDEX: {}, STUDY_QUESTION_DIFF_ANSWER: [] };
    vm.runInNewContext(fs.readFileSync(path.join(LIB, "..", "data", "question-index.js"), "utf8"), { window: win });
    vm.runInNewContext(fs.readFileSync(path.join(LIB, "..", "data", "question-diff-answer.js"), "utf8"), { window: win });
    vm.runInNewContext(fs.readFileSync(path.join(LIB, "..", "data", "PL-CK-TTCK-bank.js"), "utf8"), { window: win });
    vm.runInNewContext(fs.readFileSync(path.join(LIB, "..", "data", "CCHN-PTTC-bank.js"), "utf8"), { window: win });
    const code = ["study-progress-store.js", "study-bookmarks.js", "study-option-order.js", "study-review.js", "study-review-bookmarks.js"].map(src).join("\n");
    const env = new Function("localStorage", "window", "document", "Option", code + "\nreturn { SP: StudyProgress, BM: StudyBookmarks, RB: ReviewBookmarks };")(
      st, win, doc, function Opt(t, v) { this.text = t; this.value = v; }
    );
    const plQ = win.STUDY_DATA["PL-CK-TTCK"].bank.find(x => x.q.includes("Biên độ dao động giá ±15% trên thị trường UPCoM"));
    const h = env.SP.qHash(plQ);
    st.setItem("study.hub.bookmarks", JSON.stringify({ [h]: { at: 100, note: "", slug: "pl-ck-ttck" } }));
    const root = mkEl("main");
    await env.RB.start(root, { code: "" });
    const textOf = n => typeof n === "string" ? n : (n?.textContent || "") + " " + (n?.children || []).map(textOf).join(" ");
    const rendered = textOf(root);
    assert.match(rendered, /UBCKNN chấp thuận theo đề xuất của Sở GDCK/);
    assert.ok(!rendered.includes("CCHN-PTTC"), "chip môn không được gắn CCHN-PTTC cho câu diff-answer đã lưu ở PL-CK-TTCK");
  });
});

describe("ReviewCommon + ReviewCustom (H1, H2, M4) + ReviewSprint (H4)", () => {
  it("H1: môn chưa có khoá .wrong (chỉ có .history) vẫn lưu câu sai suy ra từ lịch sử và không tạo .wrong khi trả lời đúng câu chưa có", () => {
    const { st, q, SP, RC } = setup();
    const q1 = q(1), q2 = q(2), k1 = SP.qHash(q1), k2 = SP.qHash(q2);
    const old = Date.now() - 2 * 864e5;
    st.setItem("study.ps.history", JSON.stringify([{ startAt: old, endedAt: old, qs: [q1], answers: [0] }]));
    // Đúng câu chưa có trong danh sách -> không tạo khoá .wrong
    RC.apply({ key: k2, codes: ["PS"], q: q2 }, true);
    assert.equal(st.getItem("study.ps.wrong"), null);
    // Sai câu q2 -> tạo khoá .wrong và giữ lại cả q1 suy từ .history
    RC.apply({ key: k2, codes: ["PS"], q: q2 }, false);
    const w = SP.readWrongMap("study.ps.wrong");
    assert.ok(w[k1]?.miss === 1, "phải giữ câu sai k1 từ .history");
    assert.ok(w[k2]?.miss === 1, "phải lưu câu sai mới k2");
  });

  it("H2: bấm đoán không cộng StudyActivity lần 2, không đổi miss 2 về 1, và gọi answerReinforce cho câu .srs", () => {
    const { st, q, SP, A, Seen, RC } = setup();
    const q1 = q(1), q2 = q(2), q3 = q(3), k1 = SP.qHash(q1), k2 = SP.qHash(q2), k3 = SP.qHash(q3);
    st.setItem("study.ps.wrong", JSON.stringify({ [k1]: wrong(2, { streak: 1 }) }));
    st.setItem("study.qlq.wrong", "{}");
    st.setItem("study.qlq.srs", JSON.stringify({ [k2]: { step: 0, dueAt: 0 } }));

    const it1 = { key: k1, codes: ["PS"], q: q1 };
    RC.apply(it1, true);
    RC.markGuess(it1);
    const v1 = SP.readWrongMap("study.ps.wrong")[k1];
    assert.deepEqual([v1.miss, v1.streak, v1.dueAt > Date.now()], [2, 1, true]);
    assert.equal(SP.readSrs("study.ps.wrong")[k1], undefined);
    assert.equal(Seen.stateOf(Seen.load().seen[k1]), "u");

    const it2 = { key: k2, codes: ["QLQ"], q: q2 };
    RC.apply(it2, true);
    assert.equal(SP.readSrs("study.qlq.srs")[k2].step, 1);
    RC.markGuess(it2);
    assert.equal(SP.readSrs("study.qlq.srs")[k2].step, 0);

    // Câu chưa có ở cả hai: đoán vẫn vào danh sách chưa chắc
    const it3 = { key: k3, codes: ["PS"], q: q3 };
    RC.apply(it3, true);
    RC.markGuess(it3);
    assert.equal(SP.readWrongMap("study.ps.wrong")[k3].unsure, true);

    const [day] = Object.values(A.read());
    assert.equal(day.n, 3);
  });

  it("M4: resolveItems chỉ giữ môn có cùng đáp án với câu đang hiện", () => {
    const { SP, RC, bank } = setup();
    const same = o => ({ q: "Tỷ lệ tối thiểu?", options: o, answer: 0, topic: "T" });
    bank("PS").push(same(["10%", "20%"]));
    bank("QLQ").push(same(["10%", "30%"]));
    bank("MGCK").push(same(["15%", "20%"]));
    const k = SP.qHash(same([]));
    const resolved = RC.resolveItems([{ key: k, codes: ["PS", "QLQ", "MGCK"] }], {
      PS: new Map(bank("PS").map(x => [SP.qHash(x), x])),
      QLQ: new Map(bank("QLQ").map(x => [SP.qHash(x), x])),
      MGCK: new Map(bank("MGCK").map(x => [SP.qHash(x), x]))
    });
    assert.equal(resolved.length, 1);
    assert.deepEqual(resolved[0].codes, ["PS", "QLQ"]);
  });

  it("H4: ReviewSprint.buildList bao quát 4 trường hợp (a)-(d) và không bao giờ sinh mã HUB", () => {
    const { st, q, window, SP, BM, RS } = setup();
    const q1 = q(1), q2 = q(2), q4 = q(4), k1 = SP.qHash(q1), k2 = SP.qHash(q2), k4 = SP.qHash(q4);
    window.STUDY_QUESTION_INDEX = { PS: { T: k1 + " " + k2 }, QLQ: { T: k2 + " " + k4 } };
    // (a) chỉ có câu ★ ở môn chưa thi (không có wrong/history/srs)
    BM.toggle("ps", q1);
    // (b) câu ★ chung PS & QLQ lưu từ PS, lọc theo QLQ vẫn thấy
    BM.toggle("ps", q2);
    // (c) câu ★ không có slug (không sinh HUB)
    st.setItem("study.hub.bookmarks", JSON.stringify({
      ...BM.readAll(),
      [k4]: { at: 100, note: "ghi chu", slug: "" },
      "orphan-hash": { at: 50, note: "", slug: "hub" }
    }));
    // (d) môn chỉ có .history với câu sai >= 2 lần
    const t = Date.now() - 864e5;
    st.setItem("study.mgck.history", JSON.stringify([
      { startAt: t - 1000, endedAt: t - 1000, qs: [q4], answers: [0] },
      { startAt: t, endedAt: t, qs: [q4], answers: [0] }
    ]));

    const all = RS.buildList([], Date.now());
    assert.equal(all.some(it => it.codes.includes("HUB")), false);
    assert.ok(all.some(it => it.key === k1 && it.codes.includes("PS")));
    const onlyQlq = RS.buildList(["QLQ"], Date.now());
    assert.ok(onlyQlq.some(it => it.key === k2 && it.codes.includes("QLQ")));
    assert.ok(onlyQlq.some(it => it.key === k4 && it.note === "ghi chu"));
    const onlyMgck = RS.buildList(["MGCK"], Date.now());
    assert.ok(onlyMgck.some(it => it.key === k4 && it.miss >= 2 && it.prio === 1));
  });
});
