const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function makeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); },
    _store: store
  };
}

function loadGameLibs(storageInitial = {}) {
  const localStorage = makeStorage(storageInitial);
  const sandbox = { window: {}, localStorage, Date, Math, Object, Array, Map, Set, Number, String, JSON, Promise, Error };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/lib/study-progress-store.js");
  load("study/game/game-swimlane-actors.js");
  load("study/game/game-registry.js");
  load("study/game/game-engine.js");
  const api = vm.runInNewContext("({ StudyProgress, GameRegistry, GameEngine })", sandbox);
  return { ...api, localStorage, sandbox };
}

describe("GameEngine & GameRegistry", () => {
  it("tính sao theo ngưỡng mặc định 90/70/50 và ngưỡng tùy chỉnh", () => {
    const { GameEngine } = loadGameLibs();
    assert.equal(GameEngine.calcStars(100), 3);
    assert.equal(GameEngine.calcStars(90), 3);
    assert.equal(GameEngine.calcStars(89), 2);
    assert.equal(GameEngine.calcStars(70), 2);
    assert.equal(GameEngine.calcStars(69), 1);
    assert.equal(GameEngine.calcStars(50), 1);
    assert.equal(GameEngine.calcStars(49), 0);
    assert.equal(GameEngine.calcStars(80, [80, 60, 40]), 3);
    assert.equal(GameEngine.calcStars(40, [80, 60, 40]), 1);
    assert.equal(GameEngine.calcStars(39, [80, 60, 40]), 0);
  });

  it("ghi và đọc kỷ lục theo localStorage['study.<slug>.game'] an toàn", () => {
    const { GameEngine, localStorage } = loadGameLibs();
    const plain = v => JSON.parse(JSON.stringify(v));
    assert.deepEqual(plain(GameEngine.readRecords("cbttck")), {});

    const r1 = GameEngine.saveRecord("cbttck", "diagram-fill", { score: 80, stars: 2, now: 1000 });
    assert.deepEqual(plain(r1), { best: 80, stars: 2, plays: 1, lastAt: 1000 });

    const r2 = GameEngine.saveRecord("cbttck", "diagram-fill", { score: 60, stars: 3, now: 2000 });
    assert.deepEqual(plain(r2), { best: 80, stars: 3, plays: 2, lastAt: 2000 });

    const stored = JSON.parse(localStorage.getItem("study.cbttck.game"));
    assert.deepEqual(stored["diagram-fill"], plain(r2));

    localStorage.setItem("study.cbttck.game", "{broken");
    assert.deepEqual(plain(GameEngine.readRecords("cbttck")), {});
  });

  it("cùng seed tạo ra cùng dãy ngẫu nhiên, khác seed ra dãy khác", () => {
    const { GameEngine } = loadGameLibs();
    const a = GameEngine.createRng("2026-12-13");
    const b = GameEngine.createRng("2026-12-13");
    const c = GameEngine.createRng("2026-12-14");
    const seqA = Array.from({ length: 10 }, () => a.int(1, 1000));
    const seqB = Array.from({ length: 10 }, () => b.int(1, 1000));
    const seqC = Array.from({ length: 10 }, () => c.int(1, 1000));
    assert.deepEqual(seqA, seqB);
    assert.notDeepEqual(seqA, seqC);
    assert.deepEqual(a.shuffle([1, 2, 3, 4, 5]), b.shuffle([1, 2, 3, 4, 5]));
  });

  it("recordWrong không ghi khi readWrongMap trả null, và ghi khi key đã tồn tại", () => {
    const { GameEngine, StudyProgress, localStorage } = loadGameLibs();
    const q = { q: "Câu hỏi mẫu kiểm tra đồng bộ?" };
    const wkey = "study.cbttck.wrong";

    const resNull = GameEngine.recordWrong(wkey, q, false);
    assert.equal(resNull.synced, false);
    assert.equal(resNull.needsInit, true);
    assert.equal(localStorage.getItem(wkey), null);

    localStorage.setItem(wkey, "{}");
    const resOk = GameEngine.recordWrong(wkey, q, false);
    assert.equal(resOk.synced, true);
    assert.equal(resOk.needsInit, false);
    const map = StudyProgress.readWrongMap(wkey);
    assert.equal(map[StudyProgress.qHash(q)].miss, 1);
  });

  it("needs() phản ánh đúng dữ liệu thật của cả 11 môn và kiểm tra case thiếu dữ liệu", () => {
    const { GameRegistry } = loadGameLibs();
    assert.equal(GameRegistry.EXAMS.length, 11);
    assert.equal(GameRegistry.GAMES.length, 12);
    assert.equal(GameRegistry.GAMES.filter(g => !g.file).length, 0, "cả 12 game đều đã có file (hết Sắp có)");

    const dataSandbox = { window: {} };
    const rows = [];
    for (const exam of GameRegistry.EXAMS) {
      const meta = GameRegistry.examMeta(exam.code);
      assert.equal(meta.wkey, "study." + exam.code.toLowerCase() + ".wrong");
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", exam.code + "-bank.js"), "utf8"), dataSandbox);
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", exam.code + "-diagram.js"), "utf8"), dataSandbox);
      const raw = dataSandbox.window.STUDY_DATA[exam.code];
      const d = { bank: raw.bank || [], diagram: raw.diagram || {}, models: raw.models || [], recognize: raw.recognize || {} };

      const cells = [];
      for (const g of GameRegistry.GAMES) {
        const chk = GameRegistry.checkGame(g, d);
        cells.push(chk.ok ? "OK" : "NO");
        if (!chk.ok) assert.ok(chk.reason.length > 0);
      }
      rows.push(exam.code.padEnd(11) + " | " + cells.join(" "));
    }
    const header = "EXAM        | " + GameRegistry.GAMES.map(g => ("#" + g.no).padEnd(2)).join(" ");
    console.log("\n" + header + "\n" + "-".repeat(header.length) + "\n" + rows.join("\n"));

    // Kiểm tra các điều kiện thiếu dữ liệu cốt lõi
    const empty = { bank: [], diagram: {}, models: [], recognize: {} };
    for (const id of ["problem-type-recognize", "matrix-grid", "number-flip-match", "swimlane-sort", "venn-three-baskets", "term-guess"]) {
      const chk = GameRegistry.checkGame(GameRegistry.gameById(id), empty);
      assert.equal(chk.ok, false, id + " phải báo thiếu dữ liệu khi rỗng");
      assert.ok(chk.reason.length > 5);
    }
  });
});
