// Run: node --test src/one-editor/tests/task-guide-data.test.js — 📖 guide: every ▶ operation has a job, everything named exists, demos are grouped, search finds jobs in both languages.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const main = read("one-editor.template.html"), included = [...main.matchAll(/^\s*\/\/ @include (js\/\S+\.js)/gm)].map(m => m[1]);
const src = included.map(f => read(f)).join("\n");

const ctx = vm.createContext({ localStorage: { getItem: () => "vi" } });
const demoFiles = included.filter(f => /demo-samples(?!-groups)/.test(f));
const run = (files, tail = "") => vm.runInContext(files.map(read).join("\n;\n") + tail, ctx);
run(["../data-workbench/js/core/i18n-ui-language-vi-en.js", ...included.filter(f => /(?:english-text-lookup-any-ui-language|explorer-name-match-pure)\.js$/.test(f))]);
run(["js/i18n/en-one-editor-phase-32-main-strings.js", "js/i18n/en-one-editor-phase-32-strings.js", "js/core/demo-samples-groups.js", "js/extras/task-guide-data.js", "js/extras/whats-new-data.js"], "\nObject.assign(globalThis, { DemoGroups, TaskGuide, WhatsNew, EnglishText });");
const { DemoGroups: G, TaskGuide: Q, WhatsNew: N, EnglishText: tr } = ctx;

// The demo files and the operations table run against a page where every unknown name is a harmless stub.
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : stub), apply: () => stub, construct: () => stub });
const page = vm.createContext(new Proxy({ I18n: { add() {} } }, { has: () => true, get: (t, k) => (k in t ? t[k] : k in globalThis ? globalThis[k] : stub) }));
const demos = new Set(vm.runInContext(included.filter(f => /demo-samples(?!-groups)/.test(f)).map(read).join("\n;\n") + "\n;Object.keys(DEMOS)", page));
const ops = new Set(vm.runInContext(read("js/core/output-operations.js") + "\n;OutputOps.ids", page));
const hasCmd = id => src.includes(`C("${id}"`) || src.includes(`add("${id}"`) || new RegExp(`C\\((?:"${id.split("-")[0]}-" \\+|\`${id.split("-")[0]}-)`).test(src);

// my-try is the hidden try-out of the "Phép của tôi" editor.
test("every ▶ operation is in a job; every operation, command and demo named exists", () => {
  const used = new Set(Q.LIST.flatMap(t => [...t.ops, t.also].filter(Boolean)));
  assert.ok(ops.size > 70 && demos.size > 150, ops.size + " ops, " + demos.size + " demos");
  assert.deepEqual([...ops].filter(id => id !== "my-try" && !used.has(id)), [], "add a job for a new operation in task-guide-data.js");
  assert.deepEqual([...used].filter(id => !ops.has(id)), []);
  assert.deepEqual([...new Set(Q.LIST.flatMap(t => [...t.cmds]))].filter(id => !hasCmd(id)), []);
  assert.deepEqual([...Q.LIST, ...N].filter(t => t.demo && !demos.has(t.demo)).map(t => t.demo), []);
});

test("Samples: every demo in exactly one of the 9 groups", () => {
  const listed = Object.values(G.KEYS).flatMap(s => s.split(" "));
  assert.deepEqual([...demos].filter(k => !listed.includes(k)), [], "add the new demo to demo-samples-groups.js");
  assert.deepEqual(listed.filter((k, i) => !demos.has(k) || listed.indexOf(k) !== i), []);
  assert.deepEqual(Object.keys(G.KEYS), [...G.LIST.map(x => x[0])]);
});
test("jobs: 9 known groups, unique sentences, each translated and doing something", () => {
  const groups = G.LIST.map(x => x[0]);
  assert.equal(groups.length, 9);
  for (const g of groups) assert.ok(Q.LIST.filter(t => t.group === g).length >= 5, g);
  assert.equal(new Set(Q.LIST.map(t => t.vi)).size, Q.LIST.length);
  for (const t of Q.LIST) {
    assert.ok(groups.includes(t.group) && (t.ops.length || t.cmds.length), t.vi);
    assert.notEqual(tr(t.vi), t.vi, "no English: " + t.vi);
    assert.ok(!/[^\x00-\x7f]/.test(t.words), "search words are written without accents: " + t.words);
  }
  for (const n of N) assert.ok(tr(n.vi) !== n.vi && /^\d{4}-\d\d-\d\d$/.test(n.date), n.vi);
});

test("search: with accents, without, and in English give the same first job", () => {
  const first = q => Q.search(q, tr)[0]?.vi;
  for (const q of ["đối soát", "doi soat", "reconcile", "ĐỐI SOÁT"]) assert.match(first(q), /^Đối soát hai danh sách/, q);
  const want = {
    "so 2 file csv": /So hai file CSV/, "so hai file csv": /So hai file CSV/, "request chậm": /request chậm nhất/, "slow request": /request/, "tôi muốn so 2 file csv": /So hai file CSV/, "i want to merge pdf": /Gộp nhiều file PDF/, "tìm lỗi trong log": /lỗi/, "jwt": /JWT/, "gộp pdf": /Gộp nhiều file PDF/, "merge pdf": /Gộp nhiều file PDF/,
    "ocr": /Lấy chữ từ/, "curl": /cURL/, "biểu đồ": /biểu đồ/, "chart": /biểu đồ/, "bieu do": /biểu đồ/, "sql chậm": /SQL chạy chậm/, "đổi tên file": /Đổi tên nhiều file/, "rename": /Đổi tên nhiều file/, "xuất word": /file Word/, "docx": /Word/,
    "regex": /regex/, "cron": /cron/, "mật khẩu": /mật khẩu/, "lỗi font": /lỗi font/, "conflict": /conflict/, "dịch": /^Dịch/, "epoch": /epoch/, "backup": /Sao lưu/, "bỏ dấu": /Bỏ dấu/, "fix message": /FIX/, "checksum": /nguyên vẹn/, "alter": /ALTER/, "go": /struct/, "java": /struct/, "diff": /^So |^Xem file patch|khác nhau/, "share": /một link/, "zip": /file nén/,
  };
  const bad = Object.entries(want).filter(([q, re]) => !re.test(first(q) || "")).map(([q]) => q + " → " + first(q));
  assert.deepEqual(bad, []);
  assert.equal(Q.search("zzzqqq", tr).length, 0);
  assert.equal(Q.search("   ", tr).length, 0);
});

test("fits: by language, any text tab, tab kinds", () => {
  const job = re => Q.LIST.find(t => re.test(t.vi));
  assert.ok(Q.fits(job(/^So hai file CSV/), "CSV") && !Q.fits(job(/^So hai file CSV/), "Go"));
  assert.ok(Q.fits(job(/^Thử regex/), "Go") && !Q.fits(job(/^Thử regex/), "@pdf") && !Q.fits(job(/^Thử regex/), ""));
  assert.ok(Q.fits(job(/ảnh chụp màn hình/), "@image") && !Q.fits(job(/^Gộp nhiều file PDF/), "@pdf"));
});

test("the dot's date is the newest entry; entries are newest first", () => {
  const dates = N.map(n => n.date);
  assert.deepEqual([...dates], [...dates].sort().reverse());
  assert.equal(/NEWS = "([\d-]+)"/.exec(read("js/workbench/guide-tab-entry.js"))[1], dates[0]);
});