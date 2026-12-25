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

  const fullQ = i => ({ topic: "Chủ đề", q: "Câu hỏi số " + i + " " + "x".repeat(300), options: ["a" + i, "b" + i, "c" + i], answer: 1, explain: "vì " + i });
  const fullRec = (n, mode = "exam") => ({ mode, startAt: n, endedAt: n, order: [[2, 0, 1], [0, 1, 2]], answers: [1, 0], qs: [fullQ(n), fullQ(n + 1000)] });
  const quotaStorage = max => {
    const m = new Map(), size = () => [...m].reduce((a, [k, v]) => a + k.length + v.length, 0);
    return { getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k), get length() { return m.size; }, key: i => [...m.keys()][i],
      setItem(k, v) { if (size() - (m.get(k)?.length || 0) + String(v).length > max) throw new Error("QuotaExceededError"); m.set(k, String(v)); } };
  };

  it("saveHistory giữ nguyên văn 10 lần gần nhất, lần cũ chỉ còn mã câu; hydrateRecord dựng lại đủ nội dung, điểm không đổi", () => {
    const st = quotaStorage(1e9), sp = loadLib(st), list = Array.from({ length: 15 }, (_, i) => fullRec(i));
    assert.equal(sp.saveHistory("study.ps.history", list), true);
    const saved = JSON.parse(st.getItem("study.ps.history"));
    assert.deepEqual(saved.slice(0, 10), list.slice(0, 10));
    assert.deepEqual(Object.keys(saved[10].qs[0]), ["k", "topic", "answer"]);
    assert.equal(list[14].qs[0].q, fullQ(14).q, "không sửa mảng gốc");
    const bank = new Map([fullQ(14), fullQ(1014)].map(q => [sp.qHash(q), q]));
    const back = sp.hydrateRecord(saved[14], k => bank.get(k));
    back.qs.forEach((q, i) => assert.deepEqual([q.q, q.options, q.answer, q.explain], [list[14].qs[i].q, list[14].qs[i].options, 1, list[14].qs[i].explain]));
    assert.deepEqual(sp.hydrateRecord(list[0], () => { throw new Error("không được tra"); }).qs, list[0].qs);
    assert.deepEqual(sp.deriveWrongMap([saved[14]], 1), sp.deriveWrongMap([list[14]], 1));
  });

  it("hydrateRecord: đáp án đã sửa thì ghi rõ nhưng giữ đáp án lúc thi; câu đã gỡ thì báo", () => {
    const sp = loadLib(quotaStorage(1e9)), rec = sp.compactHistory([fullRec(1)], 0)[0];
    const changed = { ...fullQ(1), answer: 2 }, out = sp.hydrateRecord(rec, k => k === sp.qHash(changed) ? changed : undefined);
    assert.equal(out.qs[0].answer, 1);
    assert.match(out.qs[0].explain, /đã được sửa sau lần thi này, hiện nay là: c1\. vì 1/);
    assert.match(out.qs[1].q, /gỡ khỏi ngân hàng đề/);
    assert.equal(out.qs[1].options.length, 3);
  });

  it("đầy bộ nhớ: tự rút gọn lịch sử các môn khác để lưu được kết quả và danh sách câu sai, không mất câu nào", () => {
    const old = JSON.stringify(Array.from({ length: 50 }, (_, i) => fullRec(i))), st = quotaStorage(old.length + 1500), sp = loadLib(st);
    st.setItem("study.qlq.history", old);
    const wrong = Object.fromEntries(Array.from({ length: 230 }, (_, i) => ["k" + i, { miss: 1, streak: 0, lastAt: i, dueAt: 0 }]));
    assert.equal(sp.saveWrongMap("study.ps.wrong", wrong), true);
    assert.equal(Object.keys(sp.readWrongMap("study.ps.wrong")).length, 230, "trước đây bị cắt còn 200 câu");
    assert.equal(sp.saveHistory("study.ps.history", [fullRec(1)]), true);
    const qlq = JSON.parse(st.getItem("study.qlq.history"));
    assert.deepEqual([qlq.length, Boolean(qlq[0].qs[0].q), Boolean(qlq[1].qs[0].q)], [50, true, false]);
  });

  it("restoreItem: file sao lưu cũ nặng hơn bộ nhớ vẫn khôi phục đủ mục, lịch sử hỏng thì giữ nguyên văn", () => {
    const old = JSON.stringify(Array.from({ length: 50 }, (_, i) => fullRec(i))), st = quotaStorage(old.length * 2), sp = loadLib(st);
    const items = [["study.ps.history", old], ["study.qlq.history", old], ["study.tvtc-blphck.history", old], ["study.ps.wrong", '{"k":{"miss":2}}'], ["study.x.history", "{hỏng"]];
    assert.deepEqual(items.map(([k, v]) => sp.restoreItem(k, v)), [true, true, true, true, true]);
    assert.deepEqual(items.slice(0, 3).map(([k]) => JSON.parse(st.getItem(k)).length), [50, 50, 50]);
    assert.equal(st.getItem("study.ps.wrong"), '{"k":{"miss":2}}');
    assert.equal(st.getItem("study.x.history"), "{hỏng");
  });

  it("StudyBookmarks: đầy bộ nhớ thì rút gọn lịch sử rồi lưu; vẫn hết chỗ thì báo không lưu được", () => {
    const src = fs.readFileSync(path.join(ROOT, "study", "lib", "study-bookmarks.js"), "utf8");
    const load = st => new Function("localStorage", "StudyProgress", src + "\nreturn StudyBookmarks;")(st, loadLib(st));
    const old = JSON.stringify(Array.from({ length: 50 }, (_, i) => fullRec(i))), st = quotaStorage(old.length + 40), B = load(st);
    st.setItem("study.ps.history", old);
    assert.equal(B.toggle("ps", fullQ(1)), true);
    assert.equal(B.count("ps"), 1);
    assert.equal(B.toggle("ps", fullQ(1)), false);
    assert.equal(load(quotaStorage(10)).toggle("ps", fullQ(1)), null);
  });

  it("saveDraft: hết chỗ thật thì cảnh báo đúng 1 lần", () => {
    const st = quotaStorage(20), sp = loadLib(st), warns = [];
    for (let i = 0; i < 3; i++) assert.equal(sp.saveDraft("study.ps.exam", { ids: [1, 2, 3], cur: i }, m => warns.push(m)), false);
    assert.equal(warns.length, 1);
    assert.equal(loadLib(quotaStorage(1e6)).saveDraft("study.ps.exam", { cur: 1 }, () => assert.fail()), true);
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
