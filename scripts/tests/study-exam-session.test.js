const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const FILES = ["study-progress-store.js", "study-seen-store.js", "study-activity-log.js", "study-option-order.js", "study-exam-parts.js", "study-question-picker.js", "study-exam-core.js"];
const CODE = FILES.map(f => fs.readFileSync(path.join(LIB, f), "utf8")).join("\n");
const DAY = 864e5;

function setup(code = "PS", bank) {
  const m = new Map();
  const st = new Proxy({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] }, {
    get: (t, k) => (k === "length" ? m.size : t[k]), ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true })
  });
  bank ||= Array.from({ length: 120 }, (_, i) => ({ topic: "Chủ đề " + (i % 3), q: "Câu số " + i, options: ["a", "b", "c", "d"], answer: i % 4, explain: "" }));
  const lib = new Function("localStorage", "alert", CODE + "\nreturn { SP: StudyProgress, Seen: StudySeen, Act: StudyActivity, Opt: StudyOptions, Core: StudyExamCore };")(st, () => {});
  const core = lib.Core.create(code, bank), json = k => JSON.parse(st.getItem(k));
  return { ...lib, st, bank, core, json };
}
const answerAll = (s, bank, n = s.ids.length, right = true) => { for (let i = 0; i < n; i++) s.answers[i] = right ? bank[s.ids[i]].answer : (bank[s.ids[i]].answer + 1) % 4; return s; };

describe("StudyExamCore", () => {
  it("nộp bài: ghi lịch sử, nhật ký, câu sai; câu bỏ trống không tính là đã gặp", () => {
    const { core, bank, json, Seen, Act } = setup(), s = answerAll(core.newExam("all"), bank, 47);
    core.saveDraft(s);
    const { rec, saved } = core.submit(s);
    assert.ok(saved);
    assert.equal(rec.qs.length, 50);
    assert.equal(core.loadDraft(), null);
    assert.equal(json("study.ps.history").length, 1);
    assert.equal(Object.keys(Seen.load().seen).length, 47);
    assert.equal(core.wrongIds().length, 3);
    assert.equal(Object.values(Act.read())[0].n, 47);
    assert.equal("unsure" in json("study.ps.history")[0], false);
  });

  it("cùng một bài nộp ở 2 tab chỉ ghi 1 lần và không xóa bài khác đang làm dở", () => {
    const { core, bank, json } = setup(), a = answerAll(core.newExam("all"), bank);
    core.submit(a);
    const other = { ...core.newExam("all"), startAt: a.startAt + 5000 };
    core.saveDraft(other);
    const again = core.submit({ ...a, answers: a.answers.map(() => null) });
    assert.equal(again.duplicate, true);
    assert.equal(again.rec.answers.filter(x => x != null).length, 50);
    assert.equal(json("study.ps.history").length, 1);
    assert.equal(core.wrongIds().length, 0);
    assert.equal(core.loadDraft().startAt, other.startAt);
  });

  it("đúng nhưng chưa chắc: hẹn ôn từ hôm sau, lần sau đúng chắc thì vào vòng củng cố", () => {
    const { core, bank, SP, Seen } = setup(), s = answerAll(core.newExam("all"), bank), k = core.keys[s.ids[0]], W = "study.ps.wrong";
    s.unsure[0] = true;
    const { rec } = core.submit(s);
    assert.equal(rec.unsure[0], true);
    const v = SP.readWrongMap(W)[k];
    assert.deepEqual([v.miss, v.streak, v.unsure, SP.isDue(v), SP.isDue(v, Date.now() + DAY)], [1, 1, true, false, true]);
    assert.equal(Seen.stateOf(Seen.load().seen[k]), "u");
    const map = SP.readWrongMap(W);
    assert.equal(SP.bump(map, k, true, Date.now() + DAY), true);
    SP.saveWrongMap(W, map);
    assert.ok(SP.readSrs(W)[k]);
  });

  it("bản nháp của phiên bản cũ (chưa có unsure) vẫn mở và nộp được", () => {
    const { core, bank } = setup(), s = answerAll(core.newExam("all"), bank);
    delete s.unsure;
    core.saveDraft(s);
    assert.ok(core.submit(core.loadDraft()).saved);
  });

  it("câu đang củng cố mà chưa chắc: hẹn lại cùng khoảng cách, không rơi về danh sách sai", () => {
    const { core, bank, SP, st } = setup(), s = answerAll(core.newExam("all"), bank), k = core.keys[s.ids[0]];
    st.setItem("study.ps.srs", JSON.stringify({ [k]: { step: 1, dueAt: 1 } }));
    s.unsure[0] = true;
    core.submit(s);
    const v = SP.readSrs("study.ps.wrong")[k];
    assert.equal(v.step, 1);
    assert.ok(v.dueAt > Date.now() + 5 * DAY);
    assert.equal((SP.readWrongMap("study.ps.wrong") || {})[k], undefined);
  });

  it("đề 2 phần: đúng phần thi, PTTC giữ 30 lý thuyết + 20 bài tập kể cả khi ưu tiên câu chưa gặp", () => {
    const bank = [["Luật CK", 80], ["Định giá", 70], ["Bài tập trái phiếu", 40]].flatMap(([topic, n]) => Array.from({ length: n }, (_, i) => ({ topic, q: `${topic} ${i}`, options: ["a", "b", "c", "d"], answer: 0, explain: "" })));
    const { core } = setup("CCHN-PTTC", bank), count = (s, t) => s.ids.filter(id => bank[id].topic === t).length;
    for (const preferNew of [false, true]) {
      const pro = core.newExam("pro", preferNew);
      assert.deepEqual([count(pro, "Định giá"), count(pro, "Bài tập trái phiếu"), pro.part, pro.endAt - pro.startAt], [30, 20, "pro", 90 * 60000]);
      const law = core.newExam("law", preferNew);
      assert.deepEqual([count(law, "Luật CK"), law.endAt - law.startAt], [50, 60 * 60000]);
    }
  });

  it("bài dở không khớp ngân hàng đề mới: gỡ đi; bài dở còn dùng được thì giữ", () => {
    const { core, st, bank } = setup(), s = core.newExam("all");
    core.saveDraft(s);
    assert.equal(core.dropBrokenDraft(), false);
    assert.ok(st.getItem("study.ps.exam"));
    bank[s.ids[0]].options.push("e");
    assert.equal(core.dropBrokenDraft(), true);
    assert.equal(st.getItem("study.ps.exam"), null);
    assert.equal(core.dropBrokenDraft(), false);
  });

  it("xóa danh sách câu sai: không hẹn củng cố câu vừa xóa, giữ lịch củng cố của câu khác", () => {
    const { core, json, SP } = setup(), W = "study.ps.wrong";
    core.recordWrong(1); core.recordWrong(2);
    SP.enrollReinforce(W, [core.keys[2], core.keys[9]]);
    core.clearWrong();
    assert.deepEqual(json(W), {});
    assert.deepEqual(core.wrongIds(), []);
    assert.deepEqual(Object.keys(SP.readSrs(W)), [core.keys[9]]);
  });

  it("chỉ xáo phương án khi giải thích không nhắc chữ cái", () => {
    const { Opt } = setup(), q = explain => ({ options: ["a", "b", "c", "d"], explain });
    assert.deepEqual(Opt.orderOf(q("Vì phương án B trái luật.")), [0, 1, 2, 3]);
    assert.ok(Array.from({ length: 40 }, () => Opt.orderOf(q("Theo luật.")).join()).some(x => x !== "0,1,2,3"));
  });

  it("M2: newCustom và submit giữ nguyên cấu hình custom trong draft và bản ghi lịch sử", () => {
    const { core, json } = setup();
    const cfg = { topics: ["Chủ đề 0", "Chủ đề 1"], source: "all", count: 10, mode: "practice", minutes: 30 };
    const d = core.newCustom([0, 1, 2], { mode: cfg.mode, minutes: cfg.minutes, label: "2 chủ đề", custom: cfg });
    assert.deepEqual(d.custom, cfg);
    core.saveDraft(d);
    assert.deepEqual(core.loadDraft().custom, cfg);
    const { rec } = core.submit(d);
    assert.deepEqual(rec.custom, cfg);
    assert.deepEqual(json("study.ps.history")[0].custom, cfg);
  });

  it("L6: StudyBlankPrint không dùng setTimeout 300ms để dọn và có cơ chế dọn bản cũ + afterprint", () => {
    const src = fs.readFileSync(path.join(LIB, "study-blank-print.js"), "utf8");
    assert.ok(!/setTimeout\s*\(\s*cleanup\s*,\s*300\s*\)/.test(src), "phải bỏ setTimeout(cleanup, 300)");
    assert.match(src, /afterprint/);
  });
});
