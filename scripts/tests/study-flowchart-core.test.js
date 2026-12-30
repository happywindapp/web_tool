const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const CODES = ["CBTTCK", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "QLQ", "PS", "PT-BC-TC-DN", "TVTC-BLPHCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"];

function loadFlowchartCore() {
  const sandbox = { window: {}, Map, Set, Array, Object, Math, String, Number, JSON, RegExp, encodeURIComponent };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/lib/flowchart-svg-utils.js");
  load("study/lib/flowchart-models-payoff-formula.js");
  load("study/lib/flowchart-app.js");
  return vm.runInNewContext("({ FlowchartSvg, FlowchartModelsPayoffFormula, StudyMap })", sandbox);
}

describe("Study Flowchart shared modules", () => {
  const { FlowchartSvg, FlowchartModelsPayoffFormula, StudyMap } = loadFlowchartCore();

  it("wrapSvgLines và evalPayoff / computeFormulaShock hoạt động chính xác", () => {
    assert.equal(FlowchartSvg.wrapSvgLines("Một hai ba bốn năm", 8), "Một hai\nba bốn\nnăm");
    assert.equal(FlowchartModelsPayoffFormula.evalPayoff("long-call", 120), 10);
    assert.equal(FlowchartModelsPayoffFormula.evalPayoff("long-call", 90), -10);
    const m = {
      edges: [
        { from: "a", to: "b", dir: 1 },
        { from: "b", to: "c", dir: -1 },
        { from: "a", to: "c", dir: 1 }
      ]
    };
    const imp = FlowchartModelsPayoffFormula.computeFormulaShock(m, "a", 1);
    assert.equal(imp.get("a"), 1);
    assert.equal(imp.get("b"), 1);
    assert.equal(imp.get("c"), 0); // tác động 2 chiều trái dấu
  });

  it("đủ 11 môn có Cheat Sheet dạng dữ liệu chuẩn (table/cards) và không lặp logic StudyMap inline", () => {
    for (const c of CODES) {
      const html = fs.readFileSync(path.join(ROOT, "study", `${c}-flowchart.html`), "utf8");
      assert.ok(html.includes(`StudyMap.start("${c}")`), `${c}-flowchart.html phải gọi StudyMap.start`);
      assert.ok(html.includes('href="lib/flowchart-common.css"'), `${c}-flowchart.html phải nạp CSS chung`);
      assert.ok(!html.includes("const StudyMap ="), `${c}-flowchart.html không còn định nghĩa StudyMap inline`);

      const sb = { window: {} };
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", `${c}-diagram.js`), "utf8"), sb);
      const d = sb.window.STUDY_DATA[c].diagram;
      assert.ok(Array.isArray(d.cheatsheets) && d.cheatsheets.length >= 1, `${c} phải có cheatsheets`);
      for (const cs of d.cheatsheets) {
        assert.ok(cs.type === "table" || cs.type === "cards", `${c} cheatsheet ${cs.id} thiếu type`);
      }
    }
  });

  it("buildQuizUrl sinh đúng deep-link theo topic hoặc q", () => {
    const links = { t1: { topic: "Luật CK" }, t2: { q: "VSDC" } };
    assert.equal(StudyMap.buildQuizUrl("CBTTCK.html", links, "t1"), "CBTTCK.html#browse&topic=Lu%E1%BA%ADt%20CK");
    assert.equal(StudyMap.buildQuizUrl("CBTTCK.html", links, "t2"), "CBTTCK.html#browse&q=VSDC");
    assert.equal(StudyMap.buildQuizUrl("CBTTCK.html", links, "unknown"), "CBTTCK.html#browse");
  });
});
