const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..", "..");
const LIB = path.join(ROOT, "study", "lib", "study-diagram-search.js");
const DATA_DIR = path.join(ROOT, "study", "data");

function loadMod() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(LIB, "utf8") + "\nthis.StudyDiagramSearch = StudyDiagramSearch;", ctx);
  return ctx.StudyDiagramSearch;
}

describe("StudyDiagramSearch (Con số cần nhớ & Ma trận so sánh xuyên 11 đề)", () => {
  const S = loadMod();
  const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-diagram.js")).sort();
  const diagrams = {};
  for (const f of files) {
    const code = f.replace(/-diagram\.js$/, "");
    const win = {};
    vm.runInNewContext(fs.readFileSync(path.join(DATA_DIR, f), "utf8"), { window: win });
    diagrams[code] = win.STUDY_DATA[code];
  }

  it("nạp và gộp trùng 11 file *-diagram.js (con số & ma trận)", () => {
    const nums = S.buildNumbersIndex(diagrams);
    const mats = S.buildMatricesIndex(diagrams);
    assert.ok(nums.length > 500, `quá ít con số sau gộp: ${nums.length}`);
    assert.equal(mats.length, 41, "phải đủ 41 ma trận trên 11 đề");
    const duped = nums.find(n => n.codes.length >= 2);
    assert.ok(duped, "phải có con số xuất hiện ở nhiều môn được gộp trùng");
  });

  it("filterNumbers lọc đúng theo kind, không dấu, và lộ trình codes", () => {
    const nums = S.buildNumbersIndex(diagrams);
    const pct = S.filterNumbers(nums, "", { kind: "pct" });
    assert.ok(pct.length > 0 && pct.every(x => x.kind === "pct"));
    const cbtt = S.filterNumbers(nums, "cong bo thong tin", { kind: "time" });
    assert.ok(cbtt.length > 0 && cbtt.every(x => x.kind === "time"));
    const scoped = S.filterNumbers(nums, "", { codes: ["CBTTCK", "PS"] });
    assert.ok(scoped.length > 0 && scoped.every(x => x.codes.some(c => c === "CBTTCK" || c === "PS")));
  });

  it("filterMatrices lọc không dấu và theo mã môn", () => {
    const mats = S.buildMatricesIndex(diagrams);
    const byCode = S.filterMatrices(mats, "", { code: "PS" });
    assert.equal(byCode.length, 4);
    const hit = S.filterMatrices(mats, "quyen chon", { code: "PS" });
    assert.ok(hit.length >= 1);
  });
});
