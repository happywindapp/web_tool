const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCustomQuiz() {
  const sb = { Set, Map, Array, Object, Math, Number, String, RegExp };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-seen-store.js"), "utf8"), sb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-custom-quiz.js"), "utf8"), sb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-hub-stats.js"), "utf8"), sb);
  return vm.runInNewContext("({ StudyCustomQuiz, StudyHubStats })", sb);
}

describe("Phase 06 — StudyCustomQuiz & mode custom", () => {
  const { StudyCustomQuiz, StudyHubStats } = loadCustomQuiz();
  const bank = [
    { topic: "A", q: "Lý thuyết A?", options: ["Đúng", "Sai"], answer: 0 },
    { topic: "A", q: "Tính P/E?", options: ["12 lần", "15 lần", "18 lần"], answer: 1 },
    { topic: "B", q: "Lý thuyết B?", options: ["Một", "Hai"], answer: 0 },
    { topic: "C", q: "Tính NAV?", options: ["10.000 đ", "12.000 đ"], answer: 1 }
  ];
  const keys = ["k0", "k1", "k2", "k3"];

  it("filterPool lọc chính xác theo nhiều chủ đề và từng nguồn câu", () => {
    const seen = { k0: 100 * 8 + 1, k2: 100 * 8 }; // k0 right, k2 wrong
    const wrongMap = { k2: { miss: 2 } };
    const bookmarkMap = { k1: { at: 1 }, k3: { at: 2 } };

    assert.deepEqual([...StudyCustomQuiz.filterPool(bank, keys, { topics: new Set(["A", "C"]) })], [0, 1, 3]);
    assert.deepEqual([...StudyCustomQuiz.filterPool(bank, keys, { source: "unseen", seen })], [1, 3]);
    assert.deepEqual([...StudyCustomQuiz.filterPool(bank, keys, { source: "wrong", wrongMap })], [2]);
    assert.deepEqual([...StudyCustomQuiz.filterPool(bank, keys, { source: "bookmarked", bookmarkMap })], [1, 3]);
    assert.deepEqual([...StudyCustomQuiz.filterPool(bank, keys, { source: "calc" })], [1, 3]);
  });

  it("lượt mode: 'custom' không làm lệch điểm thi chuẩn ở StudyHubStats", () => {
    const hist = [
      { mode: "custom", startAt: 2, endedAt: 3, score: 2, qs: [{ answer: 0 }], answers: [1] },
      { mode: "exam", startAt: 1, endedAt: 2, qs: [{ answer: 0 }], answers: [0] }
    ];
    const sum = StudyHubStats.summarizeHistory(hist);
    assert.equal(sum.count, 1);
    assert.equal(sum.latest, 10);
  });
});
