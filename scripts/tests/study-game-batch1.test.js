const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadBatch1() {
  const sandbox = { window: {}, Date, Math, Object, Array, Map, Set, Number, String, JSON, Promise, Error, RegExp };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/lib/study-progress-store.js");
  load("study/game/game-registry.js");
  load("study/game/game-engine.js");
  load("study/game/game-diagram-fill-logic.js");
  load("study/game/game-process-sequence-logic.js");
  load("study/game/game-true-false-sprint.js");
  load("study/game/game-weak-topic-boss.js");
  return vm.runInNewContext(
    "({ StudyProgress, GameRegistry, GameEngine, GameDiagramFillLogic, GameProcessSequenceLogic, GameTrueFalseSprint, GameWeakTopicBoss })",
    sandbox
  );
}

function loadAllExams(exams) {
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

describe("Study Game Batch 1 (#1 #2 #5 #6)", () => {
  const libs = loadBatch1();
  const { StudyProgress, GameRegistry, GameEngine, GameDiagramFillLogic, GameProcessSequenceLogic, GameTrueFalseSprint, GameWeakTopicBoss } = libs;
  const allData = loadAllExams(GameRegistry.EXAMS);

  it("#1 Lấp sơ đồ: chọn ô che đúng tỷ lệ 30/50/70, không trùng, không che gốc, sắp xếp mobile y→x", () => {
    const diags = GameDiagramFillLogic.extractDiagrams(allData["CBTTCK"]);
    assert.ok(diags.length >= 10);
    const fc = diags.find(d => d.kind === "flowchart");
    assert.ok(fc);
    const rootIds = new Set(fc.items.filter(x => x.isRoot).map(x => x.id));
    assert.ok(rootIds.size >= 1);

    for (const [lv, ratio] of [[1, 0.3], [2, 0.5], [3, 0.7]]) {
      const rng = GameEngine.createRng("seed-df-" + lv);
      const blanks = GameDiagramFillLogic.selectBlanks(fc, lv, rng);
      const blankableCount = fc.items.filter(x => x.blankable && !x.isRoot).length;
      const expected = Math.max(1, Math.min(blankableCount, Math.round(blankableCount * ratio)));
      assert.equal(blanks.length, expected);
      assert.equal(new Set(blanks).size, blanks.length);
      for (const id of blanks) assert.equal(rootIds.has(id), false, "không được che ô gốc");
    }

    const ordered = GameDiagramFillLogic.sortFlowchartSteps(fc.items);
    for (let i = 1; i < ordered.length; i++) {
      const a = ordered[i - 1], b = ordered[i];
      assert.ok(a.y < b.y || (a.y === b.y && a.x <= b.x));
    }
  });

  it("#2 Xếp quy trình: đường đơn dài nhất đúng thứ tự cạnh, 4–8 bước, không lặp", () => {
    const procs = GameProcessSequenceLogic.extractProcesses(allData["CBTTCK"]);
    assert.ok(procs.length >= 4);
    for (const p of procs) {
      assert.ok(p.steps.length >= 4 && p.steps.length <= 8, p.id + " số bước ngoài 4–8");
      const ids = p.steps.map(s => s.id);
      assert.equal(new Set(ids).size, ids.length, "không được lặp bước");
    }
    const fc0 = allData["CBTTCK"].diagram.flowcharts[0];
    const edgeSet = new Set(fc0.edges.map(e => e.from + "->" + e.to));
    const p0 = procs[0];
    for (let i = 1; i < p0.steps.length; i++) {
      assert.ok(edgeSet.has(p0.steps[i - 1].id + "->" + p0.steps[i].id), "mỗi cặp bước liên tiếp phải có cạnh");
    }
  });

  it("#5 Đúng/Sai tốc độ: bỏ câu fixed và câu phủ định, tỷ lệ ~50/50", () => {
    const negSamples = [
      { q: "Phát biểu nào sau đây không đúng?", options: ["A", "B"], answer: 0 },
      { q: "Chọn câu sai về trái phiếu:", options: ["A", "B"], answer: 0 },
      { q: "Đặc điểm cổ phiếu, ngoại trừ:", options: ["A", "B"], answer: 0 },
      { q: "Đâu không phải là chứng khoán?", options: ["A", "B"], answer: 0 },
      { q: "CTCK KHÔNG được làm việc nào?", options: ["A", "B"], answer: 0 },
      { q: "Câu fixed bị loại", options: ["A", "B"], answer: 0, fixed: true }
    ];
    for (const q of negSamples) assert.equal(GameTrueFalseSprint.isEligible(q), false, "phải loại: " + q.q);

    const deck = GameTrueFalseSprint.buildDeck(allData["CBTTCK"].bank, GameEngine.createRng("tf-seed"), 40, "");
    assert.equal(deck.length, 40);
    const trueCount = deck.filter(x => x.isTrue).length;
    assert.equal(trueCount, 20);
    for (const item of deck) {
      assert.equal(GameTrueFalseSprint.isEligible(item.q), true);
      if (item.isTrue) assert.equal(item.shownText, item.correctText);
      else assert.notEqual(item.shownText, item.correctText);
    }
  });

  it("#6 Hạ boss: chọn đúng chủ đề sai nhiều nhất, HP trong [5, 12], ưu tiên câu sai đến hạn", () => {
    const bank = allData["CBTTCK"].bank;
    const topics = GameWeakTopicBoss.listTopics(bank);
    assert.ok(topics.length >= 2);
    const tA = topics[0].topic, tB = topics[1].topic;
    const qsA = bank.filter(q => q.topic === tA).slice(0, 7);
    const qsB = bank.filter(q => q.topic === tB).slice(0, 3);
    const now = 10_000_000;
    const wmap = {};
    qsA.forEach((q, i) => { wmap[StudyProgress.qHash(q)] = { miss: 2, streak: 0, dueAt: i < 2 ? now - 1000 : now + 86400_000 }; });
    qsB.forEach(q => { wmap[StudyProgress.qHash(q)] = { miss: 1, streak: 0, dueAt: 0 }; });

    const boss = GameWeakTopicBoss.pickBoss(bank, wmap, StudyProgress.qHash, now);
    assert.equal(boss.autoPicked, true);
    assert.equal(boss.topic, tA);
    assert.equal(boss.hp, 7);
    assert.ok(boss.hp >= 5 && boss.hp <= 12);

    const qList = GameWeakTopicBoss.buildQueue(bank, tA, wmap, StudyProgress.qHash, GameEngine.createRng("boss-seed"), now);
    assert.ok(qList.length <= 30);
    const first2 = new Set(qList.slice(0, 2).map(q => StudyProgress.qHash(q)));
    assert.ok(first2.has(StudyProgress.qHash(qsA[0])) && first2.has(StudyProgress.qHash(qsA[1])), "2 câu sai đến hạn phải lên đầu");

    const noWrong = GameWeakTopicBoss.pickBoss(bank, {}, StudyProgress.qHash, now);
    assert.equal(noWrong.autoPicked, false);
    assert.equal(noWrong.hp, 5);

    const manyWrong = {};
    bank.filter(q => q.topic === tA).slice(0, 20).forEach(q => { manyWrong[StudyProgress.qHash(q)] = { miss: 1, dueAt: 0 }; });
    assert.equal(GameWeakTopicBoss.pickBoss(bank, manyWrong, StudyProgress.qHash, now).hp, 12);
  });

  it("Cùng seed ⇒ cùng kết quả cho cả 4 game", () => {
    const d = allData["PS"];
    const diags = GameDiagramFillLogic.extractDiagrams(d);
    assert.deepEqual(
      GameDiagramFillLogic.selectBlanks(diags[0], 2, GameEngine.createRng("same-seed")),
      GameDiagramFillLogic.selectBlanks(diags[0], 2, GameEngine.createRng("same-seed"))
    );
    const procs = GameProcessSequenceLogic.extractProcesses(d);
    assert.deepEqual(
      GameProcessSequenceLogic.shuffleSteps(procs[0].steps, GameEngine.createRng("same-seed")).map(s => s.id),
      GameProcessSequenceLogic.shuffleSteps(procs[0].steps, GameEngine.createRng("same-seed")).map(s => s.id)
    );
    assert.deepEqual(
      GameTrueFalseSprint.buildDeck(d.bank, GameEngine.createRng("same-seed"), 10, "").map(x => x.q.q + "|" + x.shownText),
      GameTrueFalseSprint.buildDeck(d.bank, GameEngine.createRng("same-seed"), 10, "").map(x => x.q.q + "|" + x.shownText)
    );
    const t0 = GameWeakTopicBoss.listTopics(d.bank)[0].topic;
    assert.deepEqual(
      GameWeakTopicBoss.buildQueue(d.bank, t0, {}, StudyProgress.qHash, GameEngine.createRng("same-seed")).map(q => q.q),
      GameWeakTopicBoss.buildQueue(d.bank, t0, {}, StudyProgress.qHash, GameEngine.createRng("same-seed")).map(q => q.q)
    );
  });

  it("Quét 11 môn × 4 game: dữ liệu đủ, in bảng và khớp GameRegistry.needs()", () => {
    const batchIds = ["diagram-fill", "process-sequence", "true-false-sprint", "weak-topic-boss"];
    for (const id of batchIds) {
      const g = GameRegistry.gameById(id);
      assert.ok(g && g.file, id + " phải đã gắn trường file trong GameRegistry");
    }

    const lines = ["EXAM        | #1 sơ đồ | #2 quy trình | #5 Đúng/Sai | #6 Boss (câu/chủ đề)"];
    lines.push("-".repeat(lines[0].length));
    for (const exam of GameRegistry.EXAMS) {
      const d = allData[exam.code];
      const diags = GameDiagramFillLogic.extractDiagrams(d);
      const procs = GameProcessSequenceLogic.extractProcesses(d);
      const tfEligible = d.bank.filter(GameTrueFalseSprint.isEligible);
      const topics = GameWeakTopicBoss.listTopics(d.bank);

      assert.equal(GameRegistry.checkGame(GameRegistry.gameById("diagram-fill"), d).ok, diags.length > 0);
      assert.equal(GameRegistry.checkGame(GameRegistry.gameById("process-sequence"), d).ok, procs.length > 0);
      assert.equal(GameRegistry.checkGame(GameRegistry.gameById("true-false-sprint"), d).ok, tfEligible.length >= 5);
      assert.equal(GameRegistry.checkGame(GameRegistry.gameById("weak-topic-boss"), d).ok, d.bank.length > 0);

      lines.push(
        exam.code.padEnd(11) + " | " +
        String(diags.length).padStart(8) + " | " +
        String(procs.length).padStart(12) + " | " +
        String(tfEligible.length).padStart(11) + " | " +
        (d.bank.length + " / " + topics.length)
      );
    }
    console.log("\n" + lines.join("\n"));

    const shortData = {
      bank: [{ q: "Câu không đúng?", options: ["A", "B"], answer: 0 }],
      diagram: { flowcharts: [{ id: "f", nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a", to: "b" }] }] },
      models: []
    };
    assert.equal(GameRegistry.checkGame(GameRegistry.gameById("process-sequence"), shortData).ok, false);
    assert.equal(GameRegistry.checkGame(GameRegistry.gameById("true-false-sprint"), shortData).ok, false);
  });
});
