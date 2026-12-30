const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const sb = { Math, Number, String, RegExp, Error };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-quick-math.js"), "utf8"), sb);
const M = vm.runInNewContext("StudyQuickMath", sb);

describe("Phase 05 — StudyQuickMath (parser thuần, không eval)", () => {
  it("tính đúng thứ tự toán tử, lũy thừa, ngoặc, số âm, % và số thập phân kiểu VN", () => {
    assert.equal(M.evaluate("2 + 3 * 4").value, 14);
    assert.equal(M.evaluate("(2 + 3) * 4").value, 20);
    assert.equal(M.evaluate("2^3^2").value, 512);
    assert.equal(M.evaluate("-5^2").value, -25);
    assert.equal(M.evaluate("(-5)^2").value, 25);
    assert.equal(M.evaluate("100 * 8%").value, 8);
    assert.ok(Math.abs(M.evaluate("1000/(1+0,08)^5").value - 680.583197) < 1e-4);
    assert.equal(M.evaluate("1.200,5 + 0,5").value, 1201);
    assert.equal(M.evaluate("1.234,5 + 1").value, 1235.5);
    assert.equal(M.evaluate("0,08").value, 0.08);
    assert.equal(M.evaluate("1.000.000 + 2").value, 1000002);
    assert.equal(M.evaluate("1,000,000 + 2").value, 1000002);
    assert.equal(M.evaluate("1.000.000").warning, undefined);
    assert.equal(M.evaluate("0.125").warning, undefined);
  });

  it("M3: cảnh báo khi có một nhóm 3 chữ số mơ hồ nhưng giữ cách hiểu thập phân", () => {
    const r1 = M.evaluate("100.000*5");
    assert.equal(r1.ok, true);
    assert.equal(r1.value, 500);
    assert.match(r1.warning || "", /100\.000/);
    assert.match(r1.warning || "", /100000/);
    const r2 = M.evaluate("1,000*5");
    assert.equal(r2.ok, true);
    assert.equal(r2.value, 5);
    assert.match(r2.warning || "", /1,000/);
    assert.equal(M.evaluate("1.125").value, 1.125);
    assert.ok(M.evaluate("1.125").warning);
  });

  it("hỗ trợ sqrt, ln, log, e, pi và Ans", () => {
    assert.equal(M.evaluate("sqrt(144)").value, 12);
    assert.ok(Math.abs(M.evaluate("ln(e)").value - 1) < 1e-9);
    assert.ok(Math.abs(M.evaluate("log(1000)").value - 3) < 1e-9);
    assert.equal(M.evaluate("Ans * 2 + 5", 10).value, 25);
  });

  it("từ chối chia 0, cú pháp hỏng, ngoặc lồng sâu và ký tự lạ (chống inject)", () => {
    assert.equal(M.evaluate("10 / 0").ok, false);
    assert.equal(M.evaluate("2 + (3").ok, false);
    assert.equal(M.evaluate("alert(1)").ok, false);
    assert.equal(M.evaluate("(".repeat(25) + "1" + ")".repeat(25)).ok, false);
    assert.equal(M.evaluate("1+".repeat(120)).ok, false);
  });
});
