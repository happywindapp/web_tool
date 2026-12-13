const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadBatch2() {
  const sandbox = { window: {}, Date, Math, Object, Array, Map, Set, Number, String, JSON, Promise, Error, RegExp };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/lib/study-progress-store.js");
  load("study/game/game-swimlane-actors.js");
  load("study/game/game-registry.js");
  load("study/game/game-engine.js");
  load("study/game/game-venn-three-baskets.js");
  load("study/game/game-knowledge-tower.js");
  load("study/game/game-problem-type-recognize.js");
  return vm.runInNewContext(
    "({ StudyProgress, GameSwimlaneActors, GameRegistry, GameEngine, GameVennThreeBaskets, GameKnowledgeTower, GameProblemTypeRecognize })",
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

describe("Study Game Batch 2 (#3 #4 #7 #8)", () => {
  const libs = loadBatch2();
  const { StudyProgress, GameSwimlaneActors, GameRegistry, GameEngine, GameVennThreeBaskets, GameKnowledgeTower, GameProblemTypeRecognize } = libs;
  const allData = loadAllExams(GameRegistry.EXAMS);

  it("#3 Phân làn: lọc đúng 1 chủ thể, so theo từ, đáp án ≤ 40 ký tự, bỏ stem chung chung/fixed, số làn ≤ 5", () => {
    // Không so chuỗi con ("Sở" không khớp "sở hữu")
    assert.deepEqual([...GameSwimlaneActors.matchActors("Quyền sở hữu cổ phiếu", true)], []);
    // Khớp theo từ nguyên vẹn, ưu tiên bí danh dài
    assert.deepEqual([...GameSwimlaneActors.matchActors("Ủy ban Chứng khoán Nhà nước", true)], ["ubck"]);
    assert.deepEqual([...GameSwimlaneActors.matchActors("Sở Giao dịch chứng khoán", true)], ["sgdc"]);
    // 2 chủ thể khác nhau ⇒ bị loại khi lọc câu bank
    const multi = { q: "Cơ quan nào phối hợp ban hành quy chế bù trừ giao dịch?", options: ["UBCKNN và VSDC", "CTCK"], answer: 0 };
    assert.equal(GameSwimlaneActors.matchBankQuestion(multi), null);
    // Đáp án > 40 ký tự ⇒ bị loại
    const longAns = { q: "Tổ chức nào thực hiện đăng ký, lưu ký và bù trừ chứng khoán?", options: ["Tổng công ty Lưu ký và Bù trừ chứng khoán Việt Nam (VSDC)", "CTCK"], answer: 0 };
    assert.ok(longAns.options[0].length > 40);
    assert.equal(GameSwimlaneActors.matchBankQuestion(longAns), null);
    // Câu fixed ⇒ bị loại
    const fixedQ = { q: "Tổ chức nào quản lý trực tiếp TTCK Việt Nam?", options: ["UBCKNN", "CTCK"], answer: 0, fixed: true };
    assert.equal(GameSwimlaneActors.matchBankQuestion(fixedQ), null);
    // Câu hỏi chung chung ⇒ bị loại
    for (const stem of [
      "Câu nào sau đây là đúng nhất về thị trường?",
      "Phát biểu nào dưới đây mô tả đúng chức năng?",
      "Điều nào sau đây là chính xác theo luật định?",
      "Nhận định nào sau đây là đúng với cơ quan này?",
      "Chọn câu đúng về chủ thể tham gia thị trường:"
    ]) {
      assert.equal(GameSwimlaneActors.matchBankQuestion({ q: stem, options: ["UBCKNN", "CTCK"], answer: 0 }), null);
    }
    // Câu hợp lệ ⇒ khớp đúng 1 chủ thể
    const validQ = { q: "Cơ quan nào cấp giấy phép thành lập và hoạt động công ty chứng khoán?", options: ["UBCKNN", "Bộ Tài chính"], answer: 0 };
    const matched = GameSwimlaneActors.matchBankQuestion(validQ);
    assert.ok(matched && matched.actorKey === "ubck");

    for (const exam of GameRegistry.EXAMS) {
      const pool = GameSwimlaneActors.buildPool(allData[exam.code], StudyProgress.qHash);
      assert.ok(pool.lanes.length <= 5, exam.code + " số làn phải ≤ 5");
      const round = GameSwimlaneActors.buildRound(pool, GameEngine.createRng("sw-seed"), 12);
      assert.ok(round.length <= 12);
    }
  });

  it("#3 Phân làn: luật sau duyệt mẫu thẻ (phủ định, chủ thể tách, làn ghép, ưu tiên làn sơ đồ)", () => {
    const G = GameSwimlaneActors;
    assert.equal(G.matchBankQuestion({ q: "Tổ chức nào KHÔNG được làm thành viên lưu ký của VSDC?", options: ["Công ty quản lý quỹ", "CTCK"], answer: 0 }), null);
    assert.equal(G.matchBankQuestion({ q: "Các tổ chức tự quản trên thị trường chứng khoán gồm:", options: ["Sở giao dịch chứng khoán và hiệp hội", "UBCKNN"], answer: 0 }), null);
    assert.deepEqual([...G.matchActors("Chính phủ", true)], ["cp"]);
    assert.deepEqual([...G.matchActors("Thủ tướng Chính phủ", true)], ["ttcp"]);
    assert.deepEqual([...G.matchActors("Ngân hàng lưu ký", true)], ["nhlk"]);
    assert.deepEqual([...G.matchActors("Kế toán trưởng", true)], ["ktdn"]);
    assert.deepEqual([...G.matchActors("Đại hội đồng cổ đông", true)], []);
    assert.deepEqual([...G.matchActors("Ban kiểm soát", true)], []);
    const excluded = allData["CCHN-QLQ"].bank.find(q => StudyProgress.qHash(q) === "1i6xy7b-1gsd9wh-3u");
    assert.ok(excluded, "câu loại trừ phải còn trong ngân hàng đề");
    assert.equal(G.matchBankQuestion(excluded, StudyProgress.qHash), null);

    const sw = { type: "swimlane", lanes: [{ name: "Nhà đầu tư" }, { name: "VSDC & UBCKNN" }], steps: [{ lane: 0, title: "Đặt lệnh" }, { lane: 1, title: "Bù trừ & Thanh tra" }] };
    const bank = Array.from({ length: 5 }, (_, i) => ({ q: "Cơ quan nào ban hành thông tư số " + i + " về chứng khoán?", options: ["Bộ Tài chính", "Quốc hội"], answer: 0 }));
    const pool = G.buildPool({ models: [sw], bank }, StudyProgress.qHash);
    assert.ok(pool.cards.every(c => c.text !== "Bù trừ & Thanh tra"), "bước của làn ghép phải bị bỏ");
    assert.equal(pool.lanes[0].key, "ndt", "làn có trong sơ đồ được chọn trước làn nhiều thẻ hơn");
  });

  it("#4 Ba giỏ phân loại: Venn mode 2 có 3 giỏ, mode 3 chỉ lấy các vùng có mục", () => {
    const venns = GameVennThreeBaskets.extractVenns(allData["CBTTCK"]);
    assert.equal(venns.length, 5);
    const m2 = venns.find(v => v.mode === 2);
    const m3 = venns.find(v => v.mode === 3);
    assert.ok(m2 && m2.zones.length === 3);
    assert.deepEqual([...m2.zones.map(z => z.key)], ["left", "both", "right"]);
    assert.ok(m3 && m3.zones.length >= 2 && m3.zones.every(z => z.items.length > 0));

    const round = GameVennThreeBaskets.buildVennRound(m2, GameEngine.createRng("venn-seed"));
    const expectedTotal = m2.zones.reduce((s, z) => s + z.items.length, 0);
    assert.equal(round.cards.length, expectedTotal);
  });

  it("#7 Leo tháp: chia tầng đúng nhóm, mốc an toàn 5 & 10, 3 mạng", () => {
    assert.equal(GameKnowledgeTower.TOTAL_FLOORS, 15);
    assert.equal(GameKnowledgeTower.MAX_LIVES, 3);
    assert.deepEqual([...GameKnowledgeTower.SAFE_FLOORS], [5, 10]);
    assert.equal(GameKnowledgeTower.fallbackFloor(0), 0);
    assert.equal(GameKnowledgeTower.fallbackFloor(4), 0);
    assert.equal(GameKnowledgeTower.fallbackFloor(5), 5);
    assert.equal(GameKnowledgeTower.fallbackFloor(9), 5);
    assert.equal(GameKnowledgeTower.fallbackFloor(10), 10);
    assert.equal(GameKnowledgeTower.fallbackFloor(14), 10);
    assert.equal(GameKnowledgeTower.tierForFloor(1), 0);
    assert.equal(GameKnowledgeTower.tierForFloor(5), 0);
    assert.equal(GameKnowledgeTower.tierForFloor(6), 1);
    assert.equal(GameKnowledgeTower.tierForFloor(10), 1);
    assert.equal(GameKnowledgeTower.tierForFloor(11), 2);
    assert.equal(GameKnowledgeTower.tierForFloor(15), 2);

    const bank = allData["CBTTCK"].bank;
    const wmap = {};
    wmap[StudyProgress.qHash(bank[0])] = { miss: 5, streak: 0, dueAt: 0 };
    wmap[StudyProgress.qHash(bank[1])] = { miss: 2, streak: 0, dueAt: 0 };
    const pools = GameKnowledgeTower.buildPools(bank, wmap, StudyProgress.qHash, GameEngine.createRng("tw-seed"), "");
    // Tầng 11–15 (tier 2) ưu tiên câu sai nhiều lần nhất lên đầu
    assert.equal(StudyProgress.qHash(pools[2][0]), StudyProgress.qHash(bank[0]));
    assert.equal(StudyProgress.qHash(pools[2][1]), StudyProgress.qHash(bank[1]));
    // Tầng 1–5 (tier 0) câu đầu là câu chưa từng sai
    assert.equal(wmap[StudyProgress.qHash(pools[0][0])], undefined);
  });

  it("#8 Nhận dạng dạng bài: 10 lượt, nhiễu không trùng đáp án, ưu tiên cùng tab, link calculator", () => {
    const items = allData["CBTTCK"].recognize.items;
    const rounds = GameProblemTypeRecognize.buildRounds(items, GameEngine.createRng("rec-seed"), 10);
    assert.equal(rounds.length, 10);
    for (const r of rounds) {
      assert.equal(r.choices.length, 4);
      const titles = r.choices.map(c => c.t);
      assert.equal(new Set(titles).size, 4, "4 lựa chọn không được trùng tên dạng bài");
      assert.ok(titles.includes(r.target.t), "phải chứa đáp án đúng");
    }
    // Ưu tiên cùng tab khi cùng tab có ≥ 3 dạng khác
    const byTab = new Map();
    for (const it of items) byTab.set(it.tab, (byTab.get(it.tab) || []).concat(it));
    const bigTab = [...byTab.values()].find(arr => new Set(arr.map(x => x.t)).size >= 4);
    assert.ok(bigTab);
    const dist = GameProblemTypeRecognize.pickDistractors(items, bigTab[0], GameEngine.createRng("tab-seed"), 3);
    assert.equal(dist.length, 3);
    assert.ok(dist.every(d => d.tab === bigTab[0].tab), "phương án nhiễu phải ưu tiên cùng tab");

    assert.equal(GameProblemTypeRecognize.calcLink("CBTTCK", "bond-ytm"), "../tools/securities-exam-calculator.html?subject=CBTTCK&calc=bond-ytm");
    assert.equal(GameProblemTypeRecognize.calcLink("CBTTCK", ""), "");
  });

  it("Cùng seed ⇒ cùng ván cho cả 4 game đợt 2", () => {
    const d = allData["CBTTCK"];
    const pool = GameSwimlaneActors.buildPool(d, StudyProgress.qHash);
    assert.deepEqual(
      GameSwimlaneActors.buildRound(pool, GameEngine.createRng("s2"), 12).map(c => c.text),
      GameSwimlaneActors.buildRound(pool, GameEngine.createRng("s2"), 12).map(c => c.text)
    );
    const v0 = GameVennThreeBaskets.extractVenns(d)[0];
    assert.deepEqual(
      GameVennThreeBaskets.buildVennRound(v0, GameEngine.createRng("s2")).cards.map(c => c.text),
      GameVennThreeBaskets.buildVennRound(v0, GameEngine.createRng("s2")).cards.map(c => c.text)
    );
    assert.deepEqual(
      GameKnowledgeTower.buildPools(d.bank, {}, StudyProgress.qHash, GameEngine.createRng("s2"), "")[0].slice(0, 15).map(q => q.q),
      GameKnowledgeTower.buildPools(d.bank, {}, StudyProgress.qHash, GameEngine.createRng("s2"), "")[0].slice(0, 15).map(q => q.q)
    );
    assert.deepEqual(
      GameProblemTypeRecognize.buildRounds(d.recognize.items, GameEngine.createRng("s2"), 10).map(r => r.target.t + "|" + r.choices.map(c => c.t).join(",")),
      GameProblemTypeRecognize.buildRounds(d.recognize.items, GameEngine.createRng("s2"), 10).map(r => r.target.t + "|" + r.choices.map(c => c.t).join(","))
    );
  });

  it("Bảng 11 môn × 4 game đợt 2 khớp GameRegistry.needs()", () => {
    const batchIds = ["swimlane-sort", "venn-three-baskets", "knowledge-tower", "problem-type-recognize"];
    for (const id of batchIds) {
      const g = GameRegistry.gameById(id);
      assert.ok(g && g.file, id + " phải đã gắn trường file trong GameRegistry");
    }

    const lines = ["EXAM        | #3 thẻ (làn) | #4 Venn | #7 câu | #8 dạng bài"];
    lines.push("-".repeat(lines[0].length));
    for (const exam of GameRegistry.EXAMS) {
      const d = allData[exam.code];
      const swPool = GameSwimlaneActors.buildPool(d, StudyProgress.qHash);
      const venns = GameVennThreeBaskets.extractVenns(d);
      const recItems = d.recognize?.items || [];

      const c3 = GameRegistry.checkGame(GameRegistry.gameById("swimlane-sort"), d);
      const c4 = GameRegistry.checkGame(GameRegistry.gameById("venn-three-baskets"), d);
      const c7 = GameRegistry.checkGame(GameRegistry.gameById("knowledge-tower"), d);
      const c8 = GameRegistry.checkGame(GameRegistry.gameById("problem-type-recognize"), d);

      assert.equal(c3.ok, swPool.cards.length >= 8 && swPool.lanes.length >= 2);
      if (!c3.ok) assert.equal(c3.reason, "Môn chưa đủ thẻ chủ thể (cần ≥ 8)");
      assert.equal(c4.ok, venns.length > 0);
      assert.equal(c7.ok, d.bank.length >= 15);
      assert.equal(c8.ok, recItems.length >= 4);

      lines.push(
        exam.code.padEnd(11) + " | " +
        (swPool.cards.length + " (" + swPool.lanes.length + ")").padStart(12) + " | " +
        String(venns.length).padStart(7) + " | " +
        String(d.bank.length).padStart(6) + " | " +
        String(recItems.length).padStart(11)
      );
    }
    console.log("\n" + lines.join("\n"));
  });
});
