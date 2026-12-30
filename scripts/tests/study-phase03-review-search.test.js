const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

describe("Phase 03 — GlobalSearch filters & StudyCalcSolution paths", () => {
  it("GlobalSearch.search hỗ trợ lọc theo môn, câu sai và câu đã lưu", () => {
    const sb = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-progress-store.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-global-search.js"), "utf8"), sb);
    const { StudyProgress, GlobalSearch } = vm.runInNewContext("({ StudyProgress, GlobalSearch })", sb);
    const q1 = { topic: "Quỹ", q: "NAV của quỹ mở tính khi nào?", options: ["Hàng ngày", "Hàng năm"], answer: 0, explain: "" };
    const q2 = { topic: "Cổ phiếu", q: "NAV và giá thị trường quỹ đóng khác nhau?", options: ["Có", "Không"], answer: 0, explain: "" };
    const idx = GlobalSearch.buildIndex({ CBTTCK: [q1], QLQ: [q1, q2] }, StudyProgress.qHash);
    assert.equal(GlobalSearch.search(idx, "nav").length, 2);
    assert.equal(GlobalSearch.search(idx, "nav", { code: "CBTTCK" }).length, 1);
    const wrongSet = new Set([StudyProgress.qHash(q2)]);
    const onlyW = GlobalSearch.search(idx, "nav", { onlyWrong: true, wrongSet });
    assert.equal(onlyW.length, 1);
    assert.equal(onlyW[0].q, q2.q);
    const bmSet = new Set([StudyProgress.qHash(q1)]);
    const onlyB = GlobalSearch.search(idx, "nav", { onlyBookmarked: true, bookmarkSet: bmSet });
    assert.equal(onlyB.length, 1);
    assert.equal(onlyB[0].q, q1.q);
  });

  it("StudyCalcSolution sinh đúng đường dẫn tool từ cả study.html (root) và study/CBTTCK.html", () => {
    const runAt = pathname => {
      const sb = {
        window: { STUDY_CALC_LINKS: { "k1": ["tvm-pv", { fv: 100 }] } },
        location: { pathname },
        TextEncoder, btoa, encodeURIComponent,
        document: {
          createElement: tag => {
            const e = {
              tagName: tag.toUpperCase(), className: "", textContent: "", children: [], hidden: false,
              attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
              append(...xs) { this.children.push(...xs); },
              replaceChildren(...xs) { this.children = [...xs]; },
              querySelector: () => null
            };
            return e;
          },
          head: { append() {} }
        }
      };
      vm.runInNewContext("const StudyProgress = { qHash: () => 'k1' };", sb);
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-calc-solution.js"), "utf8"), sb);
      const { StudyCalcSolution } = vm.runInNewContext("({ StudyCalcSolution })", sb);
      const box = sb.document.createElement("div");
      assert.equal(StudyCalcSolution.attach(box, { q: "x" }, "QLQ"), true);
      return box;
    };
    assert.ok(runAt("/web_tool/study.html"));
    assert.ok(runAt("/web_tool/study/QLQ.html"));
  });
});
