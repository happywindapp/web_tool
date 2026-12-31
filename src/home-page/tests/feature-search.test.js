// Run: node --test src/home-page/tests/feature-search.test.js — every link of the catalogue is real, both languages find the same tool, ranking rules.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, load, plain } = require("./load-home-modules.js");
const { ask, demoKeys } = require("./tool-link-targets.js");

const { TOOL_CARDS, FEATURES_OTHER, FEATURES_GENERATED, FeatureSearch: F } = load(["js/data/tool-cards.js", "js/data/feature-list-other-tools.js", "js/data/feature-list-generated.js", "js/model/feature-search.js"], ["TOOL_CARDS", "FEATURES_OTHER", "FEATURES_GENERATED", "FeatureSearch"]);
const tools = { ...Object.fromEntries(Object.entries(TOOL_CARDS).map(([id, c]) => [id, { vi: id, en: id, words: c.kw, net: c.net }])), study: { vi: "Ôn thi chứng chỉ", en: "Exam study", words: "", net: "off", virtual: true } };
const entries = F.build([FEATURES_OTHER, FEATURES_GENERATED], tools);
const find = (q, prefer) => F.search(entries, q, prefer);

test("safe FIX sharing is searchable in both languages", () => {
  for (const q of ["chia sẻ an toàn FIX", "password protect FIX link"]) {
    const hit = find(q)[0];
    assert.deepEqual([hit.tool, hit.demo], ["fix-message-parser", "bcgd"]);
    assert.match(hit.vi, /mật khẩu/);
  }
});

test("the stock board's newer screens are found first, in both languages", () => {
  const top = { "sổ giao dịch cổ phiếu": "ledger", "stock trade ledger": "ledger", "giao dịch thoả thuận cổ phiếu": "?tab=flows", "put-through trades": "?tab=flows", "mùa báo cáo tài chính": "?tab=earnings", "earnings season": "?tab=earnings",
    "sức mạnh giá cổ phiếu": "?tab=strength", "relative strength stocks": "?tab=strength", "tóm tắt phiên giao dịch": "Tóm tắt phiên", "session recap": "Tóm tắt phiên", "P/E VNINDEX": "?tab=market", "lịch cổ tức": "Xem lịch cổ tức", "adjust holdings dividends": "Điều chỉnh vị thế" };
  for (const [q, want] of Object.entries(top)) {
    const hit = find(q)[0];
    assert.equal(hit?.tool, "vn-stock-price-board", q);
    assert.ok([hit.go, hit.demo].includes(want) || hit.vi.startsWith(want), `${q} → ${hit.vi}`);
  }
});

// What ?tab= / ?mode= / ?panel= accept, from each tool's source.
const TABS = {
  "data-workbench": () => ["format", "convert", "csv", "diff", "code"],
  "diagram-editor": () => ask("diagram-editor", "Object.keys(ENGINES)"),
  "fin-message-workbench": () => ["bond", "carbon", "ccp"],
  "vn-stock-price-board": () => ask("vn-stock-price-board", "[...Board.TAB_IDS]"),
  "crypto-market-board": () => ask("crypto-market-board", "[...Board.TAB_IDS]"),
  "vietnamese-lunar-calendar": () => ["cal", "horo", "sim"],
  "securities-exam-calculator": () => ask("securities-exam-calculator", "Calc.TABS.map(t => t[0])"),
};
const MODES = { "fix-message-parser": ["orders", "diff", "compose", "stats", "ref"], "fin-message-workbench": ["compose", "stats", "reconcile", "diff", "ref"] };
const VIEWS = { "fin-message-workbench": { compose: ["scenario"], diff: ["folders"] } };
const PANELS = ["conv", "calc", "find", "annual", "year", "alarm", "search", "terms", "holidays", "ritual", "profiles", "folk"];

test("every link of the catalogue points at something the tool accepts", () => {
  const calcs = { "securities-exam-calculator": ask("securities-exam-calculator", "Calc.all.map(c => c.id)"), "vn-securities-calculator": ask("vn-securities-calculator", "SecApp.tabs().flatMap(t => t.calcs.map(c => c.id))") };
  const ops = ask("one-editor", "OutputOps.ids"), bad = [];
  assert.ok(entries.length > 400 && ops.length > 70);
  for (const e of entries) {
    const say = why => bad.push(`${e.tool} ${e.go} ${why} · ${e.vi}`);
    if (e.tool === "study") {
      const file = e.go.split(/[?#]/)[0];
      if (!file || !fs.existsSync(path.join(ROOT, "../..", file))) say("missing study file");
      continue;
    }
    if (e.demo && !demoKeys(e.tool).includes(e.demo)) say("demo " + e.demo);
    if (e.go.startsWith("run:")) { if (e.tool !== "one-editor" || !ops.includes(e.go.slice(4))) say("run"); continue; }
    if (e.go && !e.go.startsWith("?")) say("link");
    const sp = new URLSearchParams(e.go);
    for (const [k, v] of sp) {
      const ok = { demo: () => demoKeys(e.tool).includes(v), tab: () => TABS[e.tool]().includes(v), mode: () => MODES[e.tool]?.includes(v), view: () => VIEWS[e.tool]?.[sp.get("mode")]?.includes(v), calc: () => calcs[e.tool]?.includes(v), panel: () => e.tool === "vietnamese-lunar-calendar" && PANELS.includes(v), review: () => e.tool === "securities-exam-calculator" && v === "1" }[k];
      if (!ok || !ok()) say(k);
    }
  }
  assert.deepEqual(bad, []);
});

test("both languages, plain search words, no sentence twice in a tool", () => {
  const twice = new Set();
  for (const e of entries) {
    assert.ok(e.vi && e.en, e.go);
    assert.ok(!twice.has(e.tool + e.vi), "twice: " + e.vi);
    twice.add(e.tool + e.vi);
  }
  for (const rows of Object.values(FEATURES_OTHER)) for (const r of rows) {
    assert.ok(!/[^\x00-\x7f]/.test(r[3]), "search words have accents: " + r[3]);
    assert.notEqual(r[1], r[2]);
  }
});

test("the generated list is up to date", () => {
  execFileSync(process.execPath, [path.join(ROOT, "../../scripts/build-home-feature-catalog.js"), "--check"], { stdio: "pipe" });
});

test("accents, case and filler words do not matter; Vietnamese and English reach the same tool", () => {
  for (const query of ["bảng lệnh fix", "fix order table"]) assert.equal(find(query)[0]?.go, "?mode=orders");
  for (const query of ["khám phiên fix", "fix session diagnosis", "resendrequest"]) {
    const hit = find(query)[0];
    assert.deepEqual([hit.tool, hit.go, hit.demo], ["fix-message-parser", "?mode=stats", "session-bad"]);
  }
  for (const query of ["vòng đời lệnh fix", "fix order lifecycle", "execid"]) {
    const hit = find(query)[0];
    assert.deepEqual([hit.tool, hit.go, hit.demo], ["fix-message-parser", "?mode=stats", "order-bad"]);
  }
  const go = q => find(q).slice(0, 3).map(e => e.tool + e.go);
  for (const [a, b] of [["đáo hạn", "DAO HAN"], ["Đối soát", "doi soat"], ["tôi muốn vẽ mindmap", "ve mindmap"]]) assert.deepEqual(go(a), go(b), a);
  for (const [vi, en, tool] of [["đổi ngày âm", "convert lunar date", "vietnamese-lunar-calendar"], ["gộp pdf", "merge pdf", "one-editor"], ["tạo điện mt", "compose mt messages", "fin-message-workbench"], ["sơ đồ lớp", "class diagram", "diagram-editor"], ["khối ngoại", "foreign trading flows", "vn-stock-price-board"], ["độ trễ fix", "fix latency", "fix-message-parser"]]) {
    assert.equal(find(vi)[0]?.tool, tool, vi);
    assert.equal(find(en)[0]?.tool, tool, en);
  }
});

test("short words match whole words or the start of a sentence word only", () => {
  for (const q of ["qr", "c4"]) for (const e of find(q)) assert.ok((e.title + e.more).includes(" " + q), `${q} → ${e.vi}`);
  assert.equal(find("zzzqqq").length, 0);
  assert.equal(find("   ").length, 0);
});

test("at most 8 results, at most 4 of one tool while others fit; pins break ties", () => {
  const many = F.build([{ a: Array.from({ length: 9 }, (_, i) => ["?" + i, "Lãi suất " + i, "Rate"]), b: [["", "Tính lãi suất", "Rate"], ["", "Lãi suất vay", "Loan rate"]] }], { a: { vi: "A", en: "A" }, b: { vi: "B", en: "B" } });
  assert.equal(F.search(many, "lai suat").map(e => e.tool).join(""), "aaaabbaa");
  assert.equal(find("trai phieu").length, 8);
  const two = F.build([{ a: [["?1", "Vẽ hình", "Draw"]], b: [["?2", "Vẽ hình", "Draw"]] }], { a: { vi: "A", en: "A" }, b: { vi: "B", en: "B" } });
  assert.equal(F.search(two, "ve hinh")[0].tool, "a");
  assert.equal(F.search(two, "ve hinh", { pins: ["b"], seen: {} })[0].tool, "b");
  assert.equal(F.search(two, "ve hinh", { pins: [], seen: { b: 5 } })[0].tool, "b");
});

test("study exams, flowcharts, review and games are searchable directly", () => {
  assert.equal(find("QLQ")[0]?.tool, "study");
  assert.match(find("QLQ")[0]?.go || "", /study\/(CCHN-)?QLQ\.html/);
  assert.equal(find("trò chơi ôn tập")[0]?.go, "study/game.html");
  assert.equal(find("ôn câu sai lặp lại ngắt quãng")[0]?.go, "study/review.html?mode=wrong");
  assert.equal(find("sơ đồ phái sinh")[0]?.go, "study/PS-flowchart.html");
});

test("H1: every feature entry has a unique opKey that survives HomeState.clean", () => {
  const { HomeState } = load(["js/model/home-state.js"], ["HomeState"]);
  const ops = entries.filter(e => !e.isTool);
  const keys = ops.map(e => F.opKey(e));
  assert.equal(new Set(keys).size, ops.length, "duplicate opKeys found");
  const ids = Object.keys(TOOL_CARDS);
  for (const k of keys) {
    const cleaned = plain(HomeState.clean({ pinOps: [k], recentOps: [[k, 123]] }, ids));
    assert.deepEqual(cleaned.pinOps || [], [k], `pinOp dropped: ${k} (${k.length})`);
    assert.deepEqual((cleaned.recentOps || []).map(x => x[0]), [k], `recentOp dropped: ${k}`);
  }
});
