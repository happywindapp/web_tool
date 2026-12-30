const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function makeEnv(initial = {}, diffAnswer = []) {
  const store = new Map(Object.entries(initial));
  const sandbox = {
    window: { STUDY_QUESTION_DIFF_ANSWER: diffAnswer },
    Date, Math, Object, Array, Set, Map, Number, String, JSON, RegExp,
    localStorage: {
      get length() { return store.size; },
      key: i => [...store.keys()][i] ?? null,
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: k => { store.delete(k); }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-progress-store.js"), "utf8"), sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-cross-sync.js"), "utf8"), sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-bookmarks.js"), "utf8"), sandbox);
  const { StudyProgress, StudyCrossSync, StudyBookmarks } = vm.runInNewContext("({ StudyProgress, StudyCrossSync, StudyBookmarks })", sandbox);
  return { store, StudyProgress, StudyCrossSync, StudyBookmarks };
}

describe("Phase 04 — StudyCrossSync & Unified StudyBookmarks", () => {
  it("lan truyền kết quả đúng sang môn khác đang theo dõi cùng qHash và bỏ qua câu _diffAnswer", () => {
    const day1 = new Date(2026, 11, 20, 10).getTime(), day2 = new Date(2026, 11, 21, 10).getTime();
    const env = makeEnv({
      "study.cchn-pttc.wrong": JSON.stringify({
        "k-shared": { miss: 2, streak: 1, lastAt: day1, dueAt: day2 },
        "k-ambig": { miss: 2, streak: 1, lastAt: day1, dueAt: day2 }
      }),
      "study.ps.wrong": JSON.stringify({})
    }, ["k-ambig"]);

    env.StudyCrossSync.propagate("study.pl-ck-ttck.wrong", [
      { k: "k-shared", ok: true, unsure: false },
      { k: "k-ambig", ok: true, unsure: false },
      { k: "k-untracked", ok: false }
    ], day2);

    const pttcWrong = env.StudyProgress.readWrongMap("study.cchn-pttc.wrong");
    const pttcSrs = env.StudyProgress.readSrs("study.cchn-pttc.wrong");
    assert.equal(pttcWrong["k-shared"], undefined, "câu trùng đã khắc phục phải rời danh sách sai ở môn kia");
    assert.ok(pttcSrs["k-shared"], "câu vừa khắc phục phải vào vòng củng cố 3 ngày ở môn kia");
    assert.equal(pttcWrong["k-ambig"].miss, 2, "câu thuộc _diffAnswer KHÔNG được lan truyền");
    assert.deepEqual({ ...env.StudyProgress.readWrongMap("study.ps.wrong") }, {}, "không tự thêm câu sai vào môn chưa theo dõi");
  });

  it("M5: propagate hỗ trợ tham số excludeSlugs để tránh ghi đúp", () => {
    const day1 = new Date(2026, 11, 20, 10).getTime();
    const env = makeEnv({
      "study.ps.wrong": JSON.stringify({ k1: { miss: 1, streak: 0, lastAt: day1, dueAt: 0 } }),
      "study.qlq.wrong": JSON.stringify({ k1: { miss: 1, streak: 0, lastAt: day1, dueAt: 0 } }),
      "study.mgck.wrong": JSON.stringify({ k1: { miss: 1, streak: 0, lastAt: day1, dueAt: 0 } })
    });
    env.StudyCrossSync.propagate("", [{ k: "k1", ok: false }], day1 + 1000, ["ps", "qlq"]);
    assert.equal(env.StudyProgress.readWrongMap("study.ps.wrong").k1.miss, 1);
    assert.equal(env.StudyProgress.readWrongMap("study.qlq.wrong").k1.miss, 1);
    assert.equal(env.StudyProgress.readWrongMap("study.mgck.wrong").k1.miss, 2);
  });

  it("StudyBookmarks tự gộp key cũ study.<slug>.bookmarks sang study.hub.bookmarks không mất ghi chú", () => {
    const env = makeEnv({
      "study.pl-ck-ttck.bookmarks": JSON.stringify({ "k1": { at: 100, note: "ghi chú cũ" } }),
      "study.cchn-pttc.bookmarks": JSON.stringify({ "k1": { at: 200, note: "ghi chú mới hơn" }, "k2": { at: 150, note: "câu 2" } })
    });
    const all = env.StudyBookmarks.readAll();
    assert.equal(Object.keys(all).length, 2);
    assert.equal(all.k1.note, "ghi chú mới hơn");
    assert.equal(all.k2.note, "câu 2");
    assert.equal(env.store.has("study.pl-ck-ttck.bookmarks"), false);
    assert.equal(env.store.has("study.cchn-pttc.bookmarks"), false);
    assert.equal(env.StudyBookmarks.countAll(), 2);
    assert.equal(env.StudyBookmarks.count("pl-ck-ttck", k => k === "k1"), 1);
  });
});
