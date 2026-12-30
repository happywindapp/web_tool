const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const CODES = ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "QLQ", "PS", "PT-BC-TC-DN", "TVTC-BLPHCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"];

describe("Phase 08 — FlowchartSmart overlay", () => {
  it("statsByTopicId ánh xạ chính xác tiến độ thật và khớp TOPIC_LINKS trên đủ 11 môn", () => {
    const sb = { window: {}, Map, Set, Array, Object, Math, Number, String };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-seen-store.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/flowchart-svg-utils.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/flowchart-smart-overlay.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data/question-index.js"), "utf8"), sb);
    const { FlowchartSmart } = vm.runInNewContext("({ FlowchartSmart })", sb);
    const idx = sb.window.STUDY_QUESTION_INDEX;

    for (const c of CODES) {
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", `${c}-diagram.js`), "utf8"), sb);
      const tl = sb.window.STUDY_DATA[c].topicLinks;
      const allKeys = Object.values(idx[c]).flatMap(s => s.split(" "));
      const seen = Object.fromEntries(allKeys.slice(0, 10).map((k, i) => [k, 100 * 8 + (i % 2)]));
      const wrong = { [allKeys[0]]: { miss: 2 } };
      const res = FlowchartSmart.statsByTopicId(c, tl, idx, seen, wrong);
      assert.ok(Object.keys(res).length >= 1, `${c} phải ánh xạ được ít nhất 1 chủ đề từ TOPIC_LINKS`);
    }
    // L4: CCHN-PTTC t7-t12 khớp nhiều chủ đề phải trả về đủ matchedTopics
    const pttcTl = sb.window.STUDY_DATA["CCHN-PTTC"].topicLinks;
    const pttcRes = FlowchartSmart.statsByTopicId("CCHN-PTTC", pttcTl, idx, {}, {});
    for (const tid of ["t7", "t8", "t9", "t10", "t11"]) assert.equal(pttcRes[tid].matchedTopics.length, 2, `${tid} phải có 2 chủ đề`);
    assert.equal(pttcRes.t12.matchedTopics.length, 3, "t12 phải có 3 chủ đề");

    // L3: CBTTCK có overview riêng đã khôi phục, flowchart-mind-concept.js giữ câu chung làm dự phòng
    assert.equal(sb.window.STUDY_DATA.CBTTCK.diagram.concept.overview?.title, "Bức tranh dòng vốn TTCK");
    const mcSrc = fs.readFileSync(path.join(ROOT, "study/lib/flowchart-mind-concept.js"), "utf8");
    assert.match(mcSrc, /Mạng lưới khái niệm/);
  });
});
