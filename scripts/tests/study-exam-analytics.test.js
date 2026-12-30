const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const sb = { Map, Array, Object, Math, Number, String };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-seen-store.js"), "utf8"), sb);
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-exam-analytics.js"), "utf8"), sb);
const A = vm.runInNewContext("StudyExamAnalytics", sb);

describe("Phase 07 — StudyExamAnalytics", () => {
  it("buildTrend tách đề chuẩn, tính avg3/delta và tách Luật/Chuyên môn ở đề 2 phần", () => {
    const mk = (ok, total, part = "all", mode = "exam", ts = 1) => ({
      mode, part, startAt: ts,
      qs: Array.from({ length: total }, () => ({ answer: 0 })),
      answers: Array.from({ length: total }, (_, i) => (i < ok ? 0 : 1))
    });
    const hist = [
      mk(9, 10, "all", "exam", 6),
      mk(8, 10, "all", "exam", 5),
      mk(7, 10, "all", "exam", 4),
      mk(2, 10, "all", "custom", 3.5), // bỏ qua
      mk(6, 10, "all", "exam", 3),
      mk(5, 10, "all", "exam", 2),
      mk(4, 10, "all", "exam", 1)
    ];
    const t = A.buildTrend(hist, false);
    assert.equal(t.count, 6);
    assert.equal(t.best, 9);
    assert.equal(t.avg3, 8);
    assert.equal(t.delta, 3);

    const t2 = A.buildTrend([mk(8, 10, "law", "exam", 2), mk(6, 10, "pro", "exam", 1)], true);
    assert.equal(t2.series.length, 2);
  });

  it("buildTopicBoard liệt kê đủ chủ đề và xếp chủ đề yếu nhất lên trước", () => {
    const bank = [{ topic: "Tốt" }, { topic: "Yếu" }, { topic: "Chưa gặp" }];
    const keys = ["k1", "k2", "k3"];
    const seen = { k1: 100 * 8 + 1, k2: 100 * 8 }; // k1 đúng, k2 sai
    const rows = A.buildTopicBoard(bank, keys, seen, { k2: { miss: 2 } });
    assert.equal(rows.length, 3);
    assert.equal(rows[0].topic, "Yếu");
    assert.equal(rows[0].accPct, 0);
    assert.equal(rows[0].wrongCount, 1);
    assert.equal(rows[1].topic, "Tốt");
    assert.equal(rows[2].topic, "Chưa gặp");
  });

  it("paceStats tính tốc độ TB, câu chậm nhất và đếm câu > 2 phút", () => {
    assert.equal(A.paceStats(null), null);
    assert.equal(A.paceStats([0, 0]), null);
    const p = A.paceStats([30, 150, 90, 200]);
    assert.equal(p.avgSec, 118);
    assert.equal(p.maxSec, 200);
    assert.equal(p.maxIdx, 3);
    assert.equal(p.slowCount, 2);
  });
});
