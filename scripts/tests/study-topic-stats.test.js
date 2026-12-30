const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const LIB = path.join(__dirname, "..", "..", "study", "lib");
const code = ["study-option-order.js", "study-exam-parts.js", "study-progress-store.js", "study-seen-store.js", "study-question-picker.js", "study-topic-stats.js"].map(f => fs.readFileSync(path.join(LIB, f), "utf8")).join("\n");
const { P, T, Parts } = new Function("localStorage", code + "\nreturn { P: StudyPicker, T: StudyTopicStats, Parts: StudyExamParts };")({ getItem: () => null });
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const keys = (p, n) => Array.from({ length: n }, (_, i) => p + i);
const zero = { rr: 0, rw: 0, ur: 0, uw: 0, wr: 0, ww: 0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < .005, `${a} khác ${b}`);

describe("StudyPicker", () => {
  const pool = keys("", 200).map(Number), topicOf = id => id % 5 === 0 ? "nhỏ" : "lớn";
  it("ưu tiên câu chưa gặp: số câu mỗi chủ đề như bốc ngẫu nhiên, không trùng, hết câu mới thì lấy câu cũ nhất", () => {
    const seenDay = id => id < 150 ? id : undefined;
    for (let seed = 1; seed < 20; seed++) {
      const tally = ids => ids.filter(id => topicOf(id) === "nhỏ").length;
      const plain = P.exam(pool, 50, { topicOf, rnd: rng(seed) }), pref = P.exam(pool, 50, { topicOf, seenDay, preferNew: true, rnd: rng(seed) });
      assert.equal(tally(pref), tally(plain));
      assert.equal(new Set(pref).size, 50);
      const small = pref.filter(id => topicOf(id) === "nhỏ"), fresh = small.filter(id => id >= 150);
      assert.equal(fresh.length, Math.min(10, small.length));
      const old = small.filter(id => id < 150).sort((a, b) => a - b);
      assert.deepEqual(old, old.map((_, i) => i * 5));
    }
  });
  it("luyện tập: câu đến hạn, rồi câu chưa gặp, rồi câu khác", () => {
    const ids = P.practice(pool.slice(0, 40), 20, { isDue: id => id < 5, seenDay: id => id < 30 ? 1 : undefined, rnd: rng(3) });
    assert.deepEqual([ids.filter(i => i < 5).length, ids.filter(i => i >= 30).length, ids.length], [5, 10, 20]);
  });
});

describe("StudyTopicStats", () => {
  const OK = 8 + 3, BAD = 8, UNSURE = 8 + 7;
  it("độ phủ và điểm còn tăng được khớp số tính tay", () => {
    const index = { A: keys("a", 20).join(" "), B: keys("b", 60).join(" "), C: keys("c", 20).join(" ") };
    const seen = Object.fromEntries([...keys("a", 10).map((k, i) => [k, i < 2 ? OK : i < 4 ? UNSURE : BAD]), ...keys("b", 20).map(k => [k, OK]), ...keys("c", 3).map(k => [k, BAD])]);
    assert.deepEqual(T.coverage(index, seen), { n: 100, seen: 33 });
    const list = T.topics(index, seen, zero, Parts.list("PS")), by = Object.fromEntries(list.map(t => [t.topic, t]));
    // base = (4 + 20 + 0 + 2) / (33 + 5) = 0,6842; A: (2×0,9 + 2×0,5 + 6×0,6 + 10×(4 + 5,474)/18) / 20 = 0,5832
    near(by.A.rate, .5832); near(by.A.gain, 10 * .2 * (.9 - .5832));
    assert.deepEqual([by.A.enough, by.C.enough], [true, false]);
    assert.deepEqual(T.weakest(list, 5).map(t => t.topic).includes("C"), false);
    assert.equal(T.weakest(list, 5)[0].topic, "A");
  });
  it("câu sai được ôn nhớ tốt hơn câu đúng: chủ đề sai hết vẫn đứng đầu", () => {
    const index = { A: keys("a", 20).join(" "), C: keys("c", 20).join(" ") }, seen = {};
    keys("a", 20).forEach(k => { seen[k] = BAD; });
    keys("c", 20).forEach((k, i) => { seen[k] = i < 15 ? OK : BAD; });
    const recall = { ...zero, rr: 80, rw: 20, wr: 85, ww: 15 };
    assert.equal(T.weakest(T.topics(index, seen, recall, Parts.list("PS")), 5)[0].topic, "A");
  });
  it("môn 2 phần: mỗi phần tính riêng, Bài tập của PTTC chiếm 20/50", () => {
    const index = { "Luật CK": keys("l", 50).join(" "), "Định giá": keys("d", 90).join(" "), "Bài tập A": keys("t", 10).join(" ") };
    const seen = Object.fromEntries([...keys("l", 10), ...keys("d", 10), ...keys("t", 10)].map(k => [k, BAD]));
    const by = Object.fromEntries(T.topics(index, seen, zero, Parts.list("CCHN-PTTC")).map(t => [t.topic, t]));
    near(by["Bài tập A"].gain, 10 * 20 / 50 * (.9 - .6));
    near(by["Định giá"].gain, 10 * 30 / 50 * (.9 - by["Định giá"].rate));
    near(by["Luật CK"].gain, 10 * (.9 - by["Luật CK"].rate));
    assert.deepEqual([by["Luật CK"].part, by["Bài tập A"].part], ["law", "pro"]);
  });
  it("uniqueCoverage loại trùng câu giữa các môn trong lộ trình", () => {
    const indexMap = {
      A: { T1: "k1 k2 k3" },
      B: { T2: "k2 k3 k4 k5" }
    };
    const seen = { k1: 1, k2: 1 };
    assert.deepEqual(T.uniqueCoverage(indexMap, ["A", "B"], seen), { n: 5, seen: 2, rawTotal: 7 });
  });
});
