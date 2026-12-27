const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const { Calc, QuestionLink } = require(path.join(ROOT, "src", "securities-exam-calculator", "tests", "load-calculator-modules.js")).loadCalculatorModules();

describe("QuestionLink.matchOption", () => {
  it("đọc số kiểu VN và EN", () => {
    assert.equal(QuestionLink.matchOption(1234.5, false, ["1.234,5 đồng", "1.000 đồng", "2.000 đồng"]), 0);
    assert.equal(QuestionLink.matchOption(1234.5, false, ["1,000 USD", "1,234.5 USD", "2,000 USD"]), 1);
    assert.equal(QuestionLink.matchOption(12000, false, ["12.500 đồng", "12.000 đồng", "10.000 đồng"]), 1);
  });

  it("tách biệt % và số thường, hiểu điểm cơ bản", () => {
    assert.equal(QuestionLink.matchOption(0.08, true, ["8 đồng", "8%", "10%"]), 1);
    assert.equal(QuestionLink.matchOption(8, false, ["8%", "10%", "8"]), 2);
    assert.equal(QuestionLink.matchOption(0.0125, true, ["100 điểm cơ bản", "125 điểm cơ bản", "150 bps"]), 1);
    assert.equal(QuestionLink.matchOption(0.015, true, ["100 bp", "125 bps", "150 bps"]), 2);
  });

  it("hiểu triệu/tỷ/nghìn và cho lệch 10^3, 10^6, 10^9 với số thường", () => {
    assert.equal(QuestionLink.matchOption(18396000, false, ["18 triệu EUR", "18,4 triệu EUR", "18,7 triệu EUR"]), 1);
    assert.equal(QuestionLink.matchOption(18.396, false, ["18 triệu EUR", "18,4 triệu EUR", "18,7 triệu EUR"]), 1);
    assert.equal(QuestionLink.matchOption(2.6e9, false, ["1,4 tỷ đồng", "2,2 tỷ đồng", "2,6 tỷ đồng"]), 2);
    assert.equal(QuestionLink.matchOption(12, false, ["12.500 đồng", "12.000 đồng", "10.000 đồng"]), 1);
  });

  it("nhận diện từ mang nghĩa âm (giảm, lỗ, âm) và không biến 4,025% thành 4025%", () => {
    assert.equal(QuestionLink.matchOption(-0.04025, true, ["Tăng 4,025%", "Giảm 4,025%", "Giảm 2,5%"]), 1);
    assert.equal(QuestionLink.matchOption(0.04025, true, ["Tăng 4,025%", "Giảm 4,025%", "Giảm 2,5%"]), 0);
    assert.equal(QuestionLink.matchOption(-15.2e6, false, ["Lãi 15,2 triệu đồng", "Lỗ 15,2 triệu đồng", "0 đồng"]), 1);
    assert.equal(QuestionLink.matchOption(-0.05, true, ["Âm 5%", "5%", "10%"]), 0);
  });

  it("không khớp bừa giá trị 0 với số khác", () => {
    assert.equal(QuestionLink.matchOption(-2.325, false, ["0 USD", "Lãi 6.250 USD", "Lỗ 3.125 USD"]), -1);
    assert.equal(QuestionLink.matchOption(0, false, ["0 USD", "100 USD", "200 USD"]), 0);
    assert.equal(QuestionLink.matchOption(120, false, ["0 đồng", "10 đồng", "50 đồng"]), -1);
  });

  it("hai phương án cùng lọt sai số: chỉ chọn nếu gần hơn ít nhất 2 lần", () => {
    assert.equal(QuestionLink.matchOption(100.05, false, ["100", "100,2", "110"]), 0);
    assert.equal(QuestionLink.matchOption(100.1, false, ["100", "100,18", "110"]), -1);
  });

  it("nhận diện Không phương án nào chính xác", () => {
    assert.equal(QuestionLink.isNoneOption("Không phương án nào chính xác"), true);
    assert.equal(QuestionLink.isNoneOption("Không có đáp án nào đúng"), true);
    assert.equal(QuestionLink.isNoneOption("100 đồng"), false);
    assert.equal(QuestionLink.matchOption(999, false, ["100", "200", "Không phương án nào chính xác"]), -1);
  });
});

describe("QuestionLink.fill & solve", () => {
  it("thiếu ô bắt buộc phải báo lỗi, không tự lấy số ví dụ mặc định", () => {
    const spec = Calc.get("capm");
    const filled = QuestionLink.fill(spec, { rf: 0.05, beta: 1.2 });
    assert.equal(filled.mv, "");
    assert.equal(filled.mk, "rm");
    assert.equal(filled.er, "");
    const solved = QuestionLink.solve(["capm", { rf: 0.05, beta: 1.2 }]);
    assert.ok(solved.res.errors.length > 0);
    assert.ok(Number.isNaN(solved.value));
  });

  it("payload & encodePayload mã hoá round-trip UTF-8 tiếng Việt", () => {
    const link = ["capm", { rf: 0.05, beta: 1.25, mk: "rm", mv: 0.13 }];
    const p = QuestionLink.payload(link);
    assert.equal(p.v.er, "");
    assert.equal(p.v.mv, 0.13);
    const enc = QuestionLink.encodePayload({ ...p, note: "Thử tiếng Việt" });
    assert.ok(enc.startsWith("base64:"));
    const raw = enc.slice(7).replace(/-/g, "+").replace(/_/g, "/");
    const dec = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    assert.equal(dec.note, "Thử tiếng Việt");
    assert.equal(dec.v.er, "");
  });

  it("giải bài khớp lệnh qua QuestionLink", () => {
    const book = {
      mode: "call", exch: "HOSE", unit: 1000, ref: 10, last: 10, minImb: false,
      rows: [
        { side: "B", type: "LO", price: 10.3, qty: 1000 },
        { side: "B", type: "LO", price: 10.2, qty: 2000 },
        { side: "S", type: "LO", price: 10.1, qty: 1500 },
        { side: "S", type: "LO", price: 10.2, qty: 1500 },
      ]
    };
    const px = QuestionLink.solve(["match", book, "price"]);
    const vol = QuestionLink.solve(["match", book, "volume"]);
    assert.equal(px.res.errors.length, 0);
    assert.equal(px.value, 10.2);
    assert.equal(vol.value, 3000);
  });
});

describe("Tích hợp trang đề & scripts/study-calc-links.js", () => {
  it("đủ 11 trang đề và review.html có 2 thẻ script calc-links & study-calc-solution", () => {
    const studyDir = path.join(ROOT, "study");
    const exams = fs.readdirSync(studyDir).filter(f => /^[A-Z0-9-]+\.html$/.test(f));
    assert.equal(exams.length, 11);
    for (const f of [...exams, "review.html"]) {
      const html = fs.readFileSync(path.join(studyDir, f), "utf8");
      assert.ok(html.includes('<script src="data/calc-links.js"></script>'), `${f} thiếu calc-links.js`);
      assert.ok(html.includes('<script src="lib/study-calc-solution.js"></script>'), `${f} thiếu study-calc-solution.js`);
    }
  });

  it("study-calc-links.js --check xanh", () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, "scripts", "study-calc-links.js"), "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.match(out, /\bOK\b/);
  });
});
