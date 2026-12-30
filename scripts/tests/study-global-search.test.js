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

  it("M8: tách thẻ cho câu trùng lời dẫn khác đáp án đúng, item.key vẫn là qHash", () => {
    const pairKey = (q) => StudyProgress.qHash(q) + "\n" + StudyProgress.answerKey(q);
    const pairToCodes = new Map();
    for (const [code, bank] of Object.entries(banks)) {
      for (const q of bank) {
        const pk = pairKey(q);
        if (!pairToCodes.has(pk)) pairToCodes.set(pk, new Set());
        pairToCodes.get(pk).add(code);
      }
    }
    const diffHashes = new Set();
    const byH = new Map();
    for (const pk of pairToCodes.keys()) {
      const [h, ak] = pk.split("\n");
      if (!byH.has(h)) byH.set(h, new Set());
      byH.get(h).add(ak);
    }
    for (const [h, s] of byH) if (s.size > 1) diffHashes.add(h);
    assert.ok(diffHashes.size > 0);
    assert.equal(index.length, pairToCodes.size);
    for (const h of diffHashes) {
      const cards = index.filter(it => it.key === h);
      assert.equal(cards.length, byH.get(h).size, `phải tách đủ thẻ cho ${h}`);
      const allCodes = cards.flatMap(c => c.codes);
      assert.equal(new Set(allCodes).size, allCodes.length, `không được lặp mã môn giữa các thẻ ${h}`);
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

  it("L5: GlobalSearchView chỉ gọi StudySeen.record ở lần chọn đầu và khi đáp án chưa hiện", () => {
    const recorded = [];
    const mkEl = (tag, cls, text) => ({
      tagName: tag.toUpperCase(), className: cls || "", textContent: text ?? "", children: [], hidden: false,
      listeners: {},
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute() {},
      append(...xs) { this.children.push(...xs); },
      addEventListener(ev, fn) { this.listeners[ev] = fn; }
    });
    const ctx = vm.createContext({
      document: { createElement: mkEl, createTextNode: t => ({ textContent: t }) },
      StudySeen: { record: items => recorded.push(...items) },
      encodeURIComponent
    });
    vm.runInContext(fs.readFileSync(path.join(ROOT, "study", "lib", "study-global-search-view.js"), "utf8") + "\nthis.GlobalSearchView = GlobalSearchView;", ctx);
    const item = { key: "k1", q: "Hỏi?", options: ["A1", "B1"], answer: 1, explain: "", topic: "T", codes: ["PS"] };

    // Ca 1: bấm chọn 2 lần -> chỉ ghi 1 lần đầu
    const card1 = ctx.GlobalSearchView.renderItem(item, "Hỏi");
    const opts1 = card1.children.find(c => c.className === "gs-opts").children;
    opts1[0].onclick();
    opts1[1].onclick();
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].ok, false);

    // Ca 2: mở đáp án trước rồi mới bấm chọn -> không ghi
    recorded.length = 0;
    const card2 = ctx.GlobalSearchView.renderItem(item, "Hỏi");
    const toggle2 = card2.children.find(c => c.className === "gs-act").children[0];
    const opts2 = card2.children.find(c => c.className === "gs-opts").children;
    toggle2.listeners.click();
    opts2[1].onclick();
    assert.equal(recorded.length, 0);
  });

  it("H3 & L4: setActive(false) bỏ qua input/keydown, tải xong không bật panel; lỗi sessionStorage không chuyển trang", async () => {
    const mkEl = tag => {
      const listeners = {};
      const node = {
        tagName: tag.toUpperCase(), value: "", hidden: true, textContent: "", className: "", children: [],
        listeners, parentElement: null,
        setAttribute() {}, append(...xs) { this.children.push(...xs); xs.forEach(x => { if (x && typeof x === "object") x.parentElement = this; }); },
        replaceChildren(...xs) { this.children = [...xs]; },
        addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        emit(ev, e = {}) { (listeners[ev] || []).forEach(fn => fn(e)); },
        querySelector() { return null; }
      };
      return node;
    };
    const pending = [];
    const loc = { href: "study.html" };
    const doc = {
      createElement: mkEl,
      createDocumentFragment: () => mkEl("frag"),
      createTextNode: t => ({ textContent: t }),
      head: { append(s) { pending.push(s); } }
    };
    const win = { STUDY_DATA: {} };
    const sb = {
      window: win, document: doc, location: loc, setTimeout, clearTimeout,
      Option: function Option(text, value) { this.text = text; this.value = value; },
      sessionStorage: { setItem() { throw new Error("QuotaExceeded"); } },
      GlobalSearchView: { renderItem: it => mkEl("article") },
      StudyProgress: { qHash: q => q.q }
    };
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(PROGRESS_LIB, "utf8"), sb);
    vm.runInContext(fs.readFileSync(path.join(ROOT, "study", "lib", "study-global-search-mount.js"), "utf8"), sb);
    vm.runInContext(fs.readFileSync(SEARCH_LIB, "utf8") + "\nthis.GlobalSearch = GlobalSearch;", sb);
    const input = mkEl("input"), status = mkEl("span"), errorBox = mkEl("div"), panel = mkEl("section");
    const summaryWrap = mkEl("div"), summary = mkEl("p"), list = mkEl("div"), moreBtn = mkEl("button");
    summaryWrap.append(summary);
    const ctrl = sb.GlobalSearch.mount({ input, status, errorBox, panel, summary, list, moreBtn, codes: ["PS"], debounceMs: 0 });
    assert.equal(typeof ctrl.setActive, "function");

    // Khi không active, gõ không tải bank
    ctrl.setActive(false);
    input.value = "von";
    input.emit("input");
    assert.equal(pending.length, 0);

    // Đang ở tab Câu hỏi bắt đầu tải, sau đó chuyển tab trước khi xong -> tải xong không hiện panel/status
    ctrl.setActive(true);
    assert.equal(pending.length, 1);
    ctrl.setActive(false);
    win.STUDY_DATA.PS = { bank: [{ q: "Von dieu le toi thieu", options: ["1", "2"], answer: 0 }] };
    pending[0].onload();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(panel.hidden, true);
    assert.equal(status.hidden, true);

    // Quay lại tab Câu hỏi với ô tìm có chữ -> hiện kết quả
    ctrl.setActive(true);
    assert.equal(panel.hidden, false);

    // L4: sessionStorage.setItem lỗi -> báo lỗi và không đổi location.href
    const quickBtn = summaryWrap.children[1].children.find(c => c.className && c.className.includes("gs-quick-btn"));
    assert.ok(quickBtn);
    quickBtn.onclick();
    assert.equal(loc.href, "study.html");
    assert.equal(errorBox.hidden, false);
  });
});
