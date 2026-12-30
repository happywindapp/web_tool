const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "../..");

function loadCore() {
  const ctx = vm.createContext({ window: {}, Date, Math, Set, Map, RegExp, encodeURIComponent });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study/lib/study-progress-store.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study/lib/study-flashcard-core.js"), "utf8"), ctx);
  return vm.runInContext("StudyFlashcardCore", ctx);
}

describe("Phase 09 — StudyFlashcardCore", () => {
  it("sinh thẻ đầy đủ, không rỗng/undefined từ toàn bộ 11 file *-diagram.js", () => {
    const core = loadCore();
    for (const exam of core.EXAMS) {
      const ctx = vm.createContext({ window: {} });
      vm.runInContext(fs.readFileSync(path.join(ROOT, `study/data/${exam.code}-diagram.js`), "utf8"), ctx);
      const diagram = ctx.window.STUDY_DATA[exam.code].diagram;
      const cards = core.buildCards({ code: exam.code, diagram });
      assert.ok(cards.length >= 20, `${exam.code} quá ít thẻ: ${cards.length}`);
      const bySrc = new Map();
      for (const c of cards) {
        assert.ok(c.id && c.front && c.back, `${exam.code} có thẻ rỗng`);
        assert.ok(!c.front.includes("undefined") && !c.back.includes("undefined"), `${exam.code} chứa undefined`);
        bySrc.set(c.source, (bySrc.get(c.source) || 0) + 1);
      }
      assert.ok((bySrc.get("numbers") || 0) > 0, `${exam.code} thiếu numbers`);
      assert.ok((bySrc.get("cornell") || 0) > 0, `${exam.code} thiếu cornell`);
      assert.ok((bySrc.get("terms") || 0) > 0, `${exam.code} thiếu terms`);
    }
  });

  it("lịch lặp 3 mức (Quên / Nhớ mờ / Thuộc) và tăng giãn cách +10 ngày", () => {
    const core = loadCore();
    const t0 = new Date(2026, 11, 1, 10, 0, 0).getTime();
    let st = {};
    st = core.rate(st, "c1", 1, t0);
    assert.equal(st.c1.lvl, 0);
    assert.equal(st.c1.dueAt, 0);
    assert.equal(st.c1.seen, 1);

    st = core.rate(st, "c1", 2, t0);
    assert.equal(st.c1.lvl, 1);
    assert.equal(st.c1.dueAt, new Date(2026, 11, 2, 0, 0, 0).getTime());

    st = core.rate(st, "c1", 3, t0);
    assert.equal(st.c1.lvl, 2);
    const due4 = new Date(2026, 11, 5, 0, 0, 0).getTime();
    assert.equal(st.c1.dueAt, due4);
    assert.equal(core.isDue(st.c1, t0), false);

    // Khi đến hạn ngày thứ 4 mà bấm Thuộc tiếp -> hẹn +10 ngày
    st = core.rate(st, "c1", 3, due4 + 1000);
    assert.equal(st.c1.dueAt, new Date(2026, 11, 15, 0, 0, 0).getTime());
  });

  it("toAnkiTsv escape &, <, >, \\t và đổi xuống dòng sang <br>, luôn đúng 3 cột", () => {
    const core = loadCore();
    const tsv = core.toAnkiTsv([
      { code: "CBTTCK", source: "numbers", topic: "Tài chính", front: "ROE > 15% & < 30%\t(dòng 1)\ndòng 2", back: "A < B\nC > D", extra: "Ghi chú\tcá nhân" }
    ]);
    const lines = tsv.split("\n");
    assert.equal(lines.length, 1);
    const cols = lines[0].split("\t");
    assert.equal(cols.length, 3);
    assert.ok(cols[0].includes("ROE &gt; 15% &amp; &lt; 30% (dòng 1)<br>dòng 2"));
    assert.ok(cols[1].includes("A &lt; B<br>C &gt; D<br><br>Ghi chú cá nhân"));
    assert.equal(cols[2], "webtool::CBTTCK numbers");
  });

  it("buildCards hỗ trợ nguồn bookmarks kèm ghi chú cá nhân", () => {
    const core = loadCore();
    const q = { q: "Giá cổ phiếu tăng?", topic: "Tổng quan", options: ["Tăng VĐL", "Không đổi VĐL"], answer: 1, explain: "Thứ cấp không đổi VĐL" };
    const qh = core.hashStr(q.q);
    const cards = core.buildCards({ code: "CBTTCK", diagram: {}, bank: [q], bookmarks: { [qh]: { at: 100, note: "Nhớ kỹ!", slug: "cbttck" } } });
    assert.equal(cards.length, 1);
    assert.equal(cards[0].source, "bookmarks");
    assert.ok(cards[0].back.includes("Đáp án B: Không đổi VĐL"));
    assert.ok(cards[0].extra.includes("Nhớ kỹ!"));
  });

  it("M6 & L7: ghi StudyActivity ngay mỗi lần chấm (1 lượt, trần 50) và bảo vệ phím Space/Enter", () => {
    const src = fs.readFileSync(path.join(ROOT, "study/lib/study-flashcard-app.js"), "utf8");
    // Không ghi StudyActivity ở màn hoàn thành nữa
    const doneBlock = src.slice(src.indexOf("if (idx >= deck.length)"), src.indexOf("Hoàn thành phiên Flashcard!"));
    assert.ok(!doneBlock.includes("StudyActivity.record"), "không được chỉ ghi StudyActivity ở màn hoàn thành");
    // Ghi trong rateCurrent với countedSession và trần 50
    const rateBlock = src.slice(src.indexOf("function rateCurrent("), src.indexOf("function render("));
    assert.match(rateBlock, /StudyActivity\.record/);
    assert.match(rateBlock, /stats\.rated\s*<=\s*50/);
    assert.match(rateBlock, /countedSession/);
    // Space bỏ qua khi focus trên button/a; Enter lật khi focus trên thẻ
    assert.match(src, /closest\?\.\(["']button,\s*a["']\)|closest\(["']button,\s*a["']\)/);
    assert.match(src, /face\.onkeydown/);
  });
});
