#!/usr/bin/env node
// Writes src/home-page/js/data/feature-list-generated.js: the calculations of both calculators and the One Editor jobs, for the home page search. --check: exit 1 when stale.
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, readTool } = require("./load-tool-modules-for-node.js");

const OUT = path.join(ROOT, "src/home-page/js/data/feature-list-generated.js");
const ONE = path.join(ROOT, "src/one-editor");
const BOTH = list => `JSON.stringify((list => { I18n.set("en"); return list.map(c => ({ ...c, en: T(c.vi) })); })(${list}))`;

// Operations that show their panel on an empty tab; the others only report "no data", so their link opens the sample instead.
const READY = new Set("filter anonymize code-image env-compare extract fake-data format html-to-text invisible jsonl markmap md-preview number-words recipe slides slug-lines table-ops to-json toml-json word-freq wrap-lines".split(" "));
// Samples that replace the open folder, add notes to the user's own, or go online by themselves.
const SIDE_EFFECTS = /^(explorer-|log-to-code|image-convert$|knowledge-base|translate-|dictionary-|workspace-templates|keybindings|profile-backup)/;
// Words people type that the guide does not have.
const MORE_WORDS = {
  "Phí & thuế 1 lệnh": "thue ban trai phieu co phieu",
  "Ký tên, đóng dấu, điền form trên PDF": "chu ky watermark",
  "Dịch một đoạn văn Anh sang Việt, Việt sang Anh": "tra tu",
  "Xem file Excel, Word mà không cần mở Office": "doc xls",
  "Gửi mọi tab đang mở cho người khác bằng một link": "ma qr code",
};

function oneEditorJobs() {
  const files = ["../data-workbench/js/core/i18n-ui-language-vi-en.js", "js/i18n/en-one-editor-phase-32-main-strings.js", "js/i18n/en-one-editor-phase-32-strings.js"];
  const inTree = name => fs.readdirSync(ONE, { recursive: true }).find(f => path.basename(f) === name);
  for (const n of ["explorer-name-match-pure.js", "demo-samples-groups.js", "task-guide-data.js"]) files.push(inTree(n));
  const { jobs } = readTool("one-editor", { jobs: BOTH("TaskGuide.LIST.map(t => ({ vi: t.vi, kw: t.words, ops: [...t.ops], also: t.also, demo: t.demo, hint: t.hint }))") }, { strict: true, files: files.map(f => path.join(ONE, f)) });
  return JSON.parse(jobs).map(j => {
    const op = j.ops.find(id => READY.has(id)), demo = j.demo && !SIDE_EFFECTS.test(j.demo) ? j.demo : "";
    const go = op ? "run:" + op : demo ? "?demo=" + demo : "";
    return [go, j.vi, j.en, [j.kw, ...j.ops, MORE_WORDS[j.vi]].filter(Boolean).join(" "), demo, j.ops.includes("translate") ? "net" : ""];
  });
}

const calcs = (tool, list) => JSON.parse(readTool(tool, { x: BOTH(list) }, { strict: true }).x).map(c => ["?calc=" + c.id, c.vi, c.en, [c.kw, MORE_WORDS[c.vi]].filter(Boolean).join(" "), ""]);

const STUDY_EN = {
  CBTTCK: "Fundamentals of Securities and the Securities Market",
  "PL-CK-TTCK": "Securities and Securities Market Law",
  "MG-DT-CK": "Securities Brokerage and Investment Advisory",
  "PT-DT-CK": "Securities Analysis and Investment",
  QLQ: "Fund and Asset Management",
  PS: "Derivatives and the Derivatives Market",
  "PT-BC-TC-DN": "Corporate Financial Statement Analysis",
  "TVTC-BLPHCK": "Financial Advisory and Securities Underwriting",
  "CCHN-MGCK": "Securities Brokerage Practising Certificate",
  "CCHN-QLQ": "Fund Management Practising Certificate",
  "CCHN-PTTC": "Financial Analysis Practising Certificate",
};
const fold = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function studyJobs() {
  const html = fs.readFileSync(path.join(ROOT, "study.html"), "utf8");
  const rows = [
    ["study.html", "Ôn thi chứng chỉ hành nghề chứng khoán (11 môn, tìm câu hỏi)", "Securities certificate exam study (11 subjects, question search)", "on thi chung chi hanh nghe trac nghiem tim cau hoi study"],
    ["study/review.html?mode=wrong", "Ôn câu sai và lặp lại ngắt quãng xuyên 11 môn", "Review wrong questions and spaced repetition across all 11 exams", "cau sai lap lai ngat quang srs review bookmark on tap"],
    ["study/game.html", "12 trò chơi ôn tập chứng khoán (XP, chuỗi ngày, thử thách)", "12 securities study games (XP, streak, daily challenge)", "tro choi game on tap xp huy hieu thu thach hang ngay"],
  ];
  const re = /<article[^>]*data-code="([A-Z0-9-]+)"[^>]*data-slug="([a-z0-9-]+)"[^>]*>[\s\S]*?<h2><a href="(study\/[^"]+)">([^<]+)<\/a><\/h2>/g;
  for (const [, code, slug, href, title] of html.matchAll(re)) {
    const en = STUDY_EN[code] || title, kwBase = `${code.toLowerCase()} ${slug} ${fold(title)}`;
    rows.push([href, `Ôn thi ${code}: ${title}`, `Exam practice ${code}: ${en}`, `${kwBase} thi thu trac nghiem de thi on tap chung chi`]);
    rows.push([`study/${code}-flowchart.html`, `Sơ đồ, ma trận & con số cần nhớ: ${code} (${title})`, `Flowchart, matrix & key numbers: ${code} (${en})`, `${kwBase} so do flowchart ma tran con so can nho timeline`]);
  }
  return rows;
}

const lists = {
  "one-editor": oneEditorJobs(),
  "vn-securities-calculator": calcs("vn-securities-calculator", "SecApp.tabs().flatMap(t => t.calcs.map(c => ({ id: c.id, vi: c.title, kw: c.kw })))"),
  "securities-exam-calculator": calcs("securities-exam-calculator", "Calc.all.map(c => ({ id: c.id, vi: c.title, kw: c.kw }))"),
  "study": studyJobs(),
};
const row = r => { const a = [...r]; while (!a.at(-1)) a.pop(); return "    " + JSON.stringify(a) + ","; };
const text = [
  "// GENERATED by scripts/build-home-feature-catalog.js from the One Editor guide and both calculators - do not edit. Same row format as feature-list-other-tools.js.",
  "const FEATURES_GENERATED = {",
  ...Object.entries(lists).flatMap(([tool, rows]) => [`  "${tool}": [`, ...rows.map(row), "  ],"]),
  "};", "",
].join("\n");

const rel = path.relative(ROOT, OUT).replace(/\\/g, "/"), sizes = Object.values(lists).map(l => l.length).join(" + ");
if (process.argv.includes("--check")) {
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") !== text) { console.error(`STALE: ${rel} (run: node scripts/build-home-feature-catalog.js)`); process.exit(1); }
  console.log(`OK: ${rel} (${sizes})`);
} else { fs.writeFileSync(OUT, text); console.log(`WROTE: ${rel} (${sizes}, ${Math.round(text.length / 1024)} KB)`); }
