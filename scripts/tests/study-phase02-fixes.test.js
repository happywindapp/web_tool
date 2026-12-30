const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

describe("Phase 02 fixes (B1, B2, B3, B4)", () => {
  it("B1: GameMcqCard giữ nguyên thứ tự phương án khi explain nhắc chữ cái (StudyOptions.keepOrder)", () => {
    const btns = [];
    const makeEl = tag => {
      const n = {
        tagName: tag.toUpperCase(), className: "", textContent: "", dataset: {}, hidden: false, disabled: false,
        children: [], classList: { add() {}, toggle() {} },
        append(...xs) { this.children.push(...xs); },
        replaceChildren(...xs) { this.children = [...xs]; },
        querySelectorAll: () => btns
      };
      if (tag === "button") btns.push(n);
      return n;
    };
    const sandbox = {
      document: { createElement: makeEl, addEventListener() {}, removeEventListener() {} }
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-option-order.js"), "utf8"), sandbox);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/game/game-mcq-card.js"), "utf8"), sandbox);
    const { GameMcqCard } = vm.runInNewContext("({ GameMcqCard })", sandbox);
    const host = makeEl("div");
    const mcq = GameMcqCard.mount(host, {});
    const q = { q: "Câu thử?", options: ["Mục 0", "Mục 1", "Mục 2", "Mục 3"], answer: 1, explain: "Phương án B đúng theo luật." };
    const revRng = { shuffle: a => [...a].reverse() };
    mcq.show(q, revRng);
    const optsWrap = host.children[1];
    assert.deepEqual(optsWrap.children.map(b => b.dataset.orig), ["0", "1", "2", "3"]);
    mcq.destroy();
  });

  it("B3: StudyActivity.record cộng số câu và số ván game, sync không đếm trùng", () => {
    const store = new Map();
    const sandbox = {
      Date, Math, Object, Array, Number, String, JSON, RegExp,
      localStorage: {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: k => { store.delete(k); }
      }
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-activity-log.js"), "utf8"), sandbox);
    const StudyActivity = vm.runInNewContext("StudyActivity", sandbox);
    const ts = new Date(2026, 11, 30, 10, 0).getTime();
    StudyActivity.record({ ts, attempts: 0, answered: 15, games: 1 });
    const d1 = StudyActivity.read()["2026-12-30"];
    assert.deepEqual({ ...d1 }, { a: 0, n: 15, s: 0, c: 0, g: 1 });
    const synced = StudyActivity.sync({}, { "2026-12-30": 1 });
    assert.deepEqual({ ...synced["2026-12-30"] }, { a: 0, n: 15, s: 0, c: 0, g: 1 });
  });

  it("B4: đủ 11/11 môn mở khóa cả 12/12 trò chơi (gồm #3 Phân làn)", () => {
    const sb = { window: {}, Date, Math, Object, Array, Map, Set, Number, String, JSON, RegExp };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/lib/study-progress-store.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/game/game-swimlane-actors.js"), "utf8"), sb);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/game/game-registry.js"), "utf8"), sb);
    const { GameRegistry } = vm.runInNewContext("({ GameRegistry })", sb);
    for (const ex of GameRegistry.EXAMS) {
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", `${ex.code}-bank.js`), "utf8"), sb);
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data", `${ex.code}-diagram.js`), "utf8"), sb);
      const d = sb.window.STUDY_DATA[ex.code];
      const disabled = GameRegistry.GAMES.filter(g => !GameRegistry.checkGame(g, d).ok).map(g => g.id);
      assert.deepEqual([...disabled], [], `${ex.code} vẫn còn game bị khóa: ${disabled.join(", ")}`);
    }
  });
});
