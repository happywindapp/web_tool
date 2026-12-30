const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..", "..");
const PROGRESS_LIB = path.join(ROOT, "study", "lib", "study-progress-store.js");
const SEARCH_LIB = path.join(ROOT, "study", "lib", "study-global-search.js");
const DATA_DIR = path.join(ROOT, "study", "data");

function loadModules() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(PROGRESS_LIB, "utf8") + "\nthis.StudyProgress = StudyProgress;", ctx);
  vm.runInContext(fs.readFileSync(SEARCH_LIB, "utf8") + "\nthis.GlobalSearch = GlobalSearch;", ctx);
  return { StudyProgress: ctx.StudyProgress, GlobalSearch: ctx.GlobalSearch };
}

function loadAllBanks() {
  const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-bank.js")).sort();
  assert.equal(files.length, 11);
  const banks = {};
  for (const f of files) {
    const code = f.replace(/-bank\.js$/, "");
    const win = {};
    vm.runInNewContext(fs.readFileSync(path.join(DATA_DIR, f), "utf8"), { window: win });
    banks[code] = win.STUDY_DATA[code].bank;
  }
  return banks;
}

describe("GlobalSearch", () => {
  const { StudyProgress, GlobalSearch } = loadModules();
  const banks = loadAllBanks();
  const index = GlobalSearch.buildIndex(banks);

  it("số câu gộp bằng đúng số qHash khác nhau trên toàn bộ 11 bank", () => {
    const hashToCodes = new Map();
    let totalRaw = 0;
    for (const [code, bank] of Object.entries(banks)) {
      totalRaw += bank.length;
      for (const q of bank) {
        const k = StudyProgress.qHash(q);
        if (!hashToCodes.has(k)) hashToCodes.set(k, new Set());
        hashToCodes.get(k).add(code);
      }
    }
    assert.ok(totalRaw >= 14000, `tổng số câu quá ít: ${totalRaw}`);
    assert.equal(index.length, hashToCodes.size);
    for (const item of index) {
      const expected = Array.from(hashToCodes.get(item.key)).sort();
      assert.deepEqual([...item.codes].sort(), expected, `sai danh sách đề cho ${item.key}`);
    }
  });

  it("tìm không dấu ra cùng kết quả với tìm có dấu (kể cả đ/d)", () => {
    const pairs = [
      ["trái phiếu", "trai phieu"],
      ["định giá cổ phiếu", "dinh gia co phieu"],
      ["Ủy ban Chứng khoán", "uy ban chung khoan"],
      ["ký quỹ", "ky quy"]
    ];
    for (const [accented, plain] of pairs) {
      const r1 = GlobalSearch.search(index, accented);
      const r2 = GlobalSearch.search(index, plain);
      assert.ok(r1.length > 0, `không khớp từ khóa: ${accented}`);
      assert.deepEqual(r1.map(x => x.key), r2.map(x => x.key), `lệch kết quả: ${accented} vs ${plain}`);
    }
  });

  it("nhiều từ kết hợp bằng AND", () => {
    const rA = GlobalSearch.search(index, "trai");
    const rB = GlobalSearch.search(index, "phieu");
    const rAB = GlobalSearch.search(index, "trai phieu");
    const rABC = GlobalSearch.search(index, "trai phieu chinh phu");

    assert.ok(rABC.length > 0 && rABC.length <= rAB.length);
    const setA = new Set(rA.map(x => x.key));
    const setB = new Set(rB.map(x => x.key));
    for (const item of rAB) {
      assert.ok(setA.has(item.key) && setB.has(item.key));
    }
    const setAB = new Set(rAB.map(x => x.key));
    for (const item of rABC) {
      assert.ok(setAB.has(item.key));
      assert.ok(item.hay.includes("chinh") && item.hay.includes("phu"));
    }
  });

  it("câu xuất hiện ở nhiều đề giữ đủ chip đề", () => {
    const multi = index.filter(x => x.codes.length >= 2);
    assert.ok(multi.length > 1000, `số câu trùng nhiều đề quá ít: ${multi.length}`);
    const sample = multi[0];
    const found = GlobalSearch.search(index, sample.q.slice(0, 40));
    const hit = found.find(x => x.key === sample.key);
    assert.ok(hit, "phải tìm lại được câu trùng nhiều đề");
    assert.deepEqual(hit.codes, sample.codes);
    assert.ok(hit.codes.length >= 2);
  });

  it("chuỗi < 2 ký tự trả về mảng rỗng", () => {
    assert.equal(GlobalSearch.search(index, "").length, 0);
    assert.equal(GlobalSearch.search(index, "   ").length, 0);
    assert.equal(GlobalSearch.search(index, "a").length, 0);
    assert.equal(GlobalSearch.search(index, " đ ").length, 0);
    assert.ok(GlobalSearch.search(index, "ck").length > 0);
  });

  it("lọc onlyUnseen và lọc theo mảng codes của lộ trình", () => {
    const rAll = GlobalSearch.search(index, "trai phieu");
    const sampleSeen = { [rAll[0].key]: 1 };
    const rUnseen = GlobalSearch.search(index, "trai phieu", { onlyUnseen: true, seenObj: sampleSeen });
    assert.equal(rUnseen.length, rAll.length - 1);
    const rPath = GlobalSearch.search(index, "trai phieu", { codes: ["CBTTCK", "PS"] });
    assert.ok(rPath.length > 0 && rPath.every(it => it.codes.some(c => c === "CBTTCK" || c === "PS")));
  });

  it("highlightParts khớp không dấu và an toàn với ký tự đặc biệt", () => {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, "study", "lib", "study-global-search-view.js"), "utf8") + "\nthis.GlobalSearchView = GlobalSearchView;", ctx);
    const parts = ctx.GlobalSearchView.highlightParts("Định giá trái phiếu riêng lẻ [TP]", ["trai phieu", "rieng"]);
    assert.equal(parts.filter(p => p.hit).map(p => p.text).join("|"), "trái phiếu|riêng");
    assert.equal(parts.map(p => p.text).join(""), "Định giá trái phiếu riêng lẻ [TP]");
    const safe = ctx.GlobalSearchView.highlightParts("Test <script>(a+b)", ["<script>", "(a+b)"]);
    assert.equal(safe.filter(p => p.hit).map(p => p.text).join("|"), "<script>(a+b)");
  });
});
