const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..", "..");
const LIB_PATH = path.join(ROOT, "study", "lib", "study-progress-store.js");
const DATA_DIR = path.join(ROOT, "study", "data");
const BASELINE_PATH = path.join(ROOT, "tmp", "study-plan", "qhash-baseline.json");

function loadLib(storage) {
  const code = fs.readFileSync(LIB_PATH, "utf8");
  return new Function("localStorage", code + "\nreturn StudyProgress;")(storage);
}

function makeMemoryStorage(opts = {}) {
  const store = new Map();
  return {
    _store: store,
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (opts.maxBytes && String(v).length > opts.maxBytes) throw new Error("QuotaExceededError");
      store.set(k, String(v));
    },
    removeItem(k) { store.delete(k); }
  };
}

describe("StudyProgress", () => {
  it("qHash khớp 100% baseline 14.268 câu và không va chạm", () => {
    const sp = loadLib(makeMemoryStorage());
    const bankFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-bank.js")).sort();
    assert.equal(bankFiles.length, 11);

    const hasBaseline = fs.existsSync(BASELINE_PATH);
    const baseline = hasBaseline ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) : null;
    let total = 0;

    for (const f of bankFiles) {
      const code = f.replace(/-bank\.js$/, "");
      const win = {};
      vm.runInNewContext(fs.readFileSync(path.join(DATA_DIR, f), "utf8"), { window: win });
      const bank = win.STUDY_DATA[code].bank;
      const hashes = Array.from(bank, sp.qHash);
      assert.equal(new Set(hashes).size, hashes.length, `${code}: phát hiện va chạm qHash`);
      if (baseline) {
        assert.deepEqual(hashes, baseline[code], `${code}: qHash lệch baseline`);
      }
      total += bank.length;
    }
    assert.ok(total >= 14000, `tổng số câu quá ít: ${total}`);
    assert.equal(
      sp.qHash({ q: "  Thị   Trường  CK? " }),
      sp.qHash({ q: "thị trường ck?" })
    );
  });

  it("bump xử lý đúng 3 nhánh: sai, đúng chưa đến hạn, đúng 2 lần khác ngày ⇒ gỡ", () => {
    const sp = loadLib(makeMemoryStorage());
    const map = {};
    const t0 = new Date(2026, 11, 13, 10, 0, 0).getTime();

    // Không có trong map mà trả lời đúng ⇒ bỏ qua
    assert.equal(sp.bump(map, "k1", true, t0), false);
    assert.equal(map.k1, undefined);

    // Nhánh 1: trả lời sai ⇒ tạo entry miss=1, streak=0, dueAt=0
    assert.equal(sp.bump(map, "k1", false, t0), false);
    assert.deepEqual(map.k1, { miss: 1, streak: 0, lastAt: t0, dueAt: 0 });
    assert.equal(sp.isDue(map.k1, t0), true);

    // Đúng lần 1 (đã đến hạn) ⇒ streak=1, dueAt = 0h ngày hôm sau
    assert.equal(sp.bump(map, "k1", true, t0 + 1000), false);
    assert.equal(map.k1.streak, 1);
    assert.equal(map.k1.dueAt, sp.nextDay(t0 + 1000));

    // Nhánh 2: đúng lại cùng ngày (chưa đến hạn) ⇒ không tăng streak, không gỡ
    assert.equal(sp.isDue(map.k1, t0 + 3600_000), false);
    assert.equal(sp.bump(map, "k1", true, t0 + 3600_000), false);
    assert.equal(map.k1.streak, 1);

    // Sai lại trong lúc chờ ⇒ reset streak=0, miss=2, dueAt=0
    assert.equal(sp.bump(map, "k1", false, t0 + 7200_000), false);
    assert.equal(map.k1.miss, 2);
    assert.equal(map.k1.streak, 0);
    assert.equal(map.k1.dueAt, 0);

    // Đúng lần 1 + sang hôm sau đúng lần 2 ⇒ gỡ khỏi map và trả true
    assert.equal(sp.bump(map, "k1", true, t0 + 8000_000), false);
    const tomorrow = sp.nextDay(t0 + 8000_000) + 1000;
    assert.equal(sp.isDue(map.k1, tomorrow), true);
    assert.equal(sp.bump(map, "k1", true, tomorrow), true);
    assert.equal(map.k1, undefined);
  });

  it("saveWrongMap tự cắt giữ top 200 câu khi localStorage vượt quota", () => {
    const map = {};
    for (let i = 0; i < 250; i++) {
      map["k" + i] = { miss: (i % 5) + 1, streak: 0, lastAt: 1000 + i, dueAt: 0 };
    }
    const fullSize = JSON.stringify(map).length;
    const storage = makeMemoryStorage({ maxBytes: Math.floor(fullSize * 0.85) });
    const sp = loadLib(storage);

    assert.equal(sp.saveWrongMap("study.test.wrong", map), true);
    const saved = sp.readWrongMap("study.test.wrong");
    const keys = Object.keys(saved);
    assert.equal(keys.length, 200);
    // Câu có miss=5 phải được giữ lại hết (50 câu)
    const miss5 = keys.filter(k => saved[k].miss === 5);
    assert.equal(miss5.length, 50);
  });

  it("readWrongMap & recordAnswer hoạt động khi key chưa có hoặc JSON hỏng", () => {
    const storage = makeMemoryStorage();
    const sp = loadLib(storage);
    assert.equal(sp.readWrongMap("study.new.wrong"), null);

    const q = { q: "Câu hỏi mẫu?" };
    const t0 = new Date(2026, 11, 13, 9, 0, 0).getTime();
    assert.equal(sp.recordAnswer("study.new.wrong", q, false, t0), false);
    assert.equal(Object.keys(sp.readWrongMap("study.new.wrong")).length, 1);

    assert.equal(sp.recordAnswer("study.new.wrong", q, true, t0 + 1000), false);
    assert.equal(sp.recordAnswer("study.new.wrong", q, true, sp.nextDay(t0) + 1000), true);
    assert.equal(Object.keys(sp.readWrongMap("study.new.wrong")).length, 0);

    storage.setItem("study.bad.wrong", "{invalid");
    assert.deepEqual(sp.readWrongMap("study.bad.wrong"), {});
  });
});
