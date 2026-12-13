const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadBatch3() {
  const baseKeys = new Set(["window", "Intl", "Math", "Number", "String", "Array", "Object", "Map", "Set", "Date", "RegExp", "Error", "RangeError", "JSON", "Promise", "console"]);
  const sandbox = { window: {}, Intl, Math, Number, String, Array, Object, Map, Set, Date, RegExp, Error, RangeError, JSON, Promise, console };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/data/exam-calculator-engine.js");
  const leaked = Object.keys(sandbox).filter(k => !baseKeys.has(k));
  load("study/game/game-registry.js");
  load("study/game/game-engine.js");
  load("study/game/game-quick-calc-logic.js");
  load("study/game/game-matrix-grid-logic.js");
  load("study/game/game-number-flip-match-logic.js");
  load("study/game/game-term-guess-logic.js");
  const api = vm.runInNewContext("({ GameRegistry, GameEngine, GameQuickCalcLogic, GameMatrixGridLogic, GameNumberFlipLogic, GameTermGuessLogic })", sandbox);
  return { ...api, ExamCalcEngine: sandbox.window.ExamCalcEngine, leaked };
}

function loadAllExamData(exams) {
  const sb = { window: {} };
  const out = {};
  for (const e of exams) {
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", e.code + "-bank.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", e.code + "-diagram.js"), "utf8"), sb);
    const raw = sb.window.STUDY_DATA[e.code];
    out[e.code] = { bank: raw.bank || [], diagram: raw.diagram || {}, models: raw.models || [], recognize: raw.recognize || {} };
  }
  return out;
}

describe("Study Game Batch 3 (#10 #11 #12 #13)", () => {
  const env = loadBatch3();
  const examData = loadAllExamData(env.GameRegistry.EXAMS);

  it("engine #10 nạp đủ spec và không lộ biến global", () => {
    assert.ok(env.ExamCalcEngine && env.ExamCalcEngine.Calc && env.ExamCalcEngine.Num);
    assert.equal(env.ExamCalcEngine.Calc.all.length, 184);
    assert.deepEqual(env.leaked, []);
  });

  it("#10 Tính nhanh: mọi spec mọi môn sinh ≥ 1 bài hợp lệ, chấm số chuẩn và deterministic theo seed", () => {
    const { ExamCalcEngine, GameEngine, GameQuickCalcLogic } = env;
    for (const e of env.GameRegistry.EXAMS) {
      const specs = GameQuickCalcLogic.selectSpecs(ExamCalcEngine, e.code, "");
      assert.ok(specs.length >= 20, e.code + " phải có spec calculator");
      const rng = GameEngine.createRng("qc-" + e.code);
      for (const spec of specs) {
        const prob = GameQuickCalcLogic.generateProblem(spec, ExamCalcEngine, rng);
        assert.ok(prob, e.code + "/" + spec.id + " không sinh được bài");
        assert.ok(Number.isFinite(prob.expected), spec.id + " expected phải hữu hạn");
        assert.ok(prob.displayAnswer.length > 0);
      }
    }

    // Chấm đáp số chính xác, làm tròn theo d, dạng 1.234,5, pct và sai vượt ngưỡng
    const item = { expected: 1234.56, d: 2, pct: false };
    assert.equal(GameQuickCalcLogic.checkAnswer("1234.56", item, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("1.234,56", item, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("1.234,6", item, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("1300", item, ExamCalcEngine.Num).ok, false);

    const smallItem = { expected: 0.04, d: 2, pct: false };
    assert.equal(GameQuickCalcLogic.checkAnswer("0,044", smallItem, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("0,05", smallItem, ExamCalcEngine.Num).ok, false);

    const pctItem = { expected: 10.12, d: 2, pct: true };
    assert.equal(GameQuickCalcLogic.checkAnswer("10,12%", pctItem, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("10.12", pctItem, ExamCalcEngine.Num).ok, true);
    assert.equal(GameQuickCalcLogic.checkAnswer("12%", pctItem, ExamCalcEngine.Num).ok, false);

    // Cùng seed ⇒ cùng ván
    const r1 = GameQuickCalcLogic.buildRound(ExamCalcEngine, "CBTTCK", "", GameEngine.createRng("seed-10"));
    const r2 = GameQuickCalcLogic.buildRound(ExamCalcEngine, "CBTTCK", "", GameEngine.createRng("seed-10"));
    assert.equal(r1.length, 5);
    assert.deepEqual(r1.map(x => [x.id, x.expected]), r2.map(x => [x.id, x.expected]));
  });

  it("#11 Ô ma trận: số thẻ = số ô che (≤ 12 khi ≥ 16 ô) và ô trùng t cho phép hoán đổi", () => {
    const { GameEngine, GameMatrixGridLogic } = env;
    for (const e of env.GameRegistry.EXAMS) {
      const mats = GameMatrixGridLogic.selectMatrices(examData[e.code], "");
      assert.ok(mats.length >= 1, e.code + " phải có ma trận");
      for (const m of mats) {
        const round = GameMatrixGridLogic.buildRound(m, GameEngine.createRng("mx-" + e.code));
        assert.equal(round.cards.length, round.hiddenKeys.size);
        if (round.cellsByKey.size >= 16) assert.equal(round.hiddenKeys.size, 12);
        else assert.equal(round.hiddenKeys.size, round.cellsByKey.size);
      }
    }

    // Kiểm tra hoán đổi 2 ô trùng t
    const dupMatrix = {
      id: "m-dup", label: "Test", topic: "T", rowHead: "H", cols: ["C1", "C2"],
      rows: [
        { h: "R1", cells: [{ t: "Giống nhau" }, { t: "Khác 1" }] },
        { h: "R2", cells: [{ t: "Khác 2" }, { t: "Giống nhau" }] }
      ]
    };
    const round = GameMatrixGridLogic.buildRound(dupMatrix, GameEngine.createRng("dup"));
    const filled = new Map();
    assert.equal(GameMatrixGridLogic.canPlace(round, "Giống nhau", "0:0", filled), true);
    assert.equal(GameMatrixGridLogic.canPlace(round, "Giống nhau", "1:1", filled), true);
    assert.equal(GameMatrixGridLogic.canPlace(round, "Giống nhau", "0:1", filled), false);
    filled.set("1:1", "Giống nhau");
    assert.equal(GameMatrixGridLogic.canPlace(round, "Giống nhau", "1:1", filled), false);
    assert.equal(GameMatrixGridLogic.canPlace(round, "Giống nhau", "0:0", filled), true);
  });

  it("#12 Lật thẻ con số: không trùng value/meaning trong 1 lượt và PT-DT-CK chơi được", () => {
    const { GameEngine, GameNumberFlipLogic } = env;
    assert.equal(GameNumberFlipLogic.normValue("T + 2"), GameNumberFlipLogic.normValue("T+2"));

    for (const e of env.GameRegistry.EXAMS) {
      const nums = examData[e.code].diagram.numbers || [];
      const deck = GameNumberFlipLogic.buildDeck(nums, { targetPairs: 8 }, GameEngine.createRng("nf-" + e.code));
      assert.ok(deck.pairs.length >= 4, e.code + " phải có ≥ 4 cặp");
      assert.equal(deck.cards.length, deck.pairs.length * 2);
      const vals = new Set(), means = new Set();
      for (const p of deck.pairs) {
        const nv = GameNumberFlipLogic.normValue(p.value);
        const nm = String(p.meaning).trim().replace(/\s+/g, " ").toLowerCase();
        assert.ok(!vals.has(nv), e.code + " trùng value: " + p.value);
        assert.ok(!means.has(nm), e.code + " trùng meaning: " + p.meaning);
        vals.add(nv);
        means.add(nm);
      }
    }

    const ptdt = GameNumberFlipLogic.buildDeck(examData["PT-DT-CK"].diagram.numbers, { targetPairs: 8 }, GameEngine.createRng("ptdt"));
    assert.ok(ptdt.pairs.length >= 4 && ptdt.pairs.length <= 5);
  });

  it("#13 Đoán thuật ngữ: đủ thuật ngữ, không lộ đáp án trong note sau che và so khớp bỏ dấu", () => {
    const { GameRegistry, GameTermGuessLogic } = env;
    for (const e of env.GameRegistry.EXAMS) {
      const terms = GameRegistry.extractTerms(examData[e.code]);
      assert.ok(terms.length >= 5, e.code + " phải có ≥ 5 thuật ngữ (hiện có " + terms.length + ")");
      for (const t of terms) {
        const masked = GameTermGuessLogic.maskNote(t.note, t.answer);
        assert.equal(masked.toLowerCase().includes(t.answer.toLowerCase()), false, e.code + " lộ đáp án gốc: " + t.answer);
        assert.equal(GameTermGuessLogic.norm(masked).includes(GameTermGuessLogic.norm(t.answer)), false, e.code + " lộ đáp án bỏ dấu: " + t.answer);
      }
    }

    const sample = { answer: "Định giá cổ phiếu", fullName: "Định giá cổ phiếu (DCF)" };
    assert.equal(GameTermGuessLogic.checkGuess("dinh gia co phieu", sample), true);
    assert.equal(GameTermGuessLogic.checkGuess("  ĐỊNH   giá cổ phiếu ", sample), true);
    assert.equal(GameTermGuessLogic.checkGuess("dinh gia co phieu (dcf)", sample), true);
    assert.equal(GameTermGuessLogic.checkGuess("trai phieu", sample), false);
    assert.deepEqual([0, 1, 2, 3].map(GameTermGuessLogic.scoreForHints), [3, 2, 1, 0]);
  });

  it("bảng 11 môn × 4 game đợt 3 khớp needs() và báo thiếu dữ liệu đúng", () => {
    const { GameRegistry } = env;
    const ids = ["quick-calc", "matrix-grid", "number-flip-match", "term-guess"];
    for (const e of GameRegistry.EXAMS) {
      for (const id of ids) {
        const chk = GameRegistry.checkGame(GameRegistry.gameById(id), examData[e.code]);
        assert.equal(chk.ok, true, e.code + " × " + id + " phải OK: " + chk.reason);
      }
    }
    // Kiểm tra trùng value trong #12 bị từ chối khi < 4 giá trị khác nhau
    const dupNums = { diagram: { numbers: [
      { value: "T+2", meaning: "A" }, { value: "T + 2", meaning: "B" },
      { value: "5%", meaning: "C" }, { value: "10%", meaning: "D" }
    ] } };
    assert.equal(GameRegistry.checkGame(GameRegistry.gameById("number-flip-match"), dupNums).ok, false);
    // Kiểm tra #13 cần ≥ 5 thuật ngữ
    const fewTerms = { diagram: { trees: [{ branches: [{ items: [
      { name: "A", note: "n1" }, { name: "B", note: "n2" }, { name: "C", note: "n3" }, { name: "D", note: "n4" }
    ] }] }] } };
    assert.equal(GameRegistry.checkGame(GameRegistry.gameById("term-guess"), fewTerms).ok, false);
  });
});
