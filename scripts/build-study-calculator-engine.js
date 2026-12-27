#!/usr/bin/env node
// Đóng gói engine Bài tập chứng khoán (core + model + calcs, stub I18n cố định vi) thành study/data/exam-calculator-engine.js.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CALC_ROOT = path.join(ROOT, "src", "securities-exam-calculator");
const OUT_FILE = path.join(ROOT, "study", "data", "exam-calculator-engine.js");
const CHECK = process.argv.includes("--check");

const listJs = dir => fs.readdirSync(path.join(CALC_ROOT, dir))
  .filter(f => f.endsWith(".js"))
  .sort()
  .map(f => path.join(dir, f));

function buildBundle() {
  const files = [
    ...listJs("js/core"),
    ...listJs("js/model"),
    path.join("js", "calcs", "shared-field-presets.js"),
    ...listJs("js/calcs").filter(f => !f.endsWith("shared-field-presets.js"))
  ];

  const stub = [
    "const I18n = {",
    '  lang: "vi",',
    "  t: (vi, params) => params ? String(vi).replace(/\\{(\\w+)\\}/g, (m, k) => Object.hasOwn(params, k) ? String(params[k]) : m) : String(vi),",
    '  num: n => new Intl.NumberFormat("vi").format(n),',
    "  add() {}, has: () => false, onChange() {}, set() {}, init() {}",
    "};",
    "const T = I18n.t;"
  ].join("\n");

  const chunks = files.map(rel => {
    const src = fs.readFileSync(path.join(CALC_ROOT, rel), "utf8").replace(/\r\n/g, "\n").trimEnd();
    return "// --- " + rel.replace(/\\/g, "/") + " ---\n" + src;
  });

  return [
    "// File sinh tự động bởi scripts/build-study-calculator-engine.js — đừng sửa tay, chạy lại script khi sửa spec calculator.",
    "(function () {",
    stub,
    chunks.join("\n;\n"),
    "(typeof window !== \"undefined\" ? window : globalThis).ExamCalcEngine = { Calc, Num, BookKrx, QuestionLink };",
    "})();",
    ""
  ].join("\n");
}

const content = buildBundle();
if (CHECK) {
  const cur = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, "utf8") : "";
  if (cur !== content) {
    console.error("STALE: study/data/exam-calculator-engine.js (chạy: node scripts/build-study-calculator-engine.js)");
    process.exit(1);
  }
  console.log("OK: study/data/exam-calculator-engine.js (" + Math.round(Buffer.byteLength(content, "utf8") / 1024) + " KB)");
} else {
  fs.writeFileSync(OUT_FILE, content, "utf8");
  console.log("WROTE: study/data/exam-calculator-engine.js (" + Math.round(Buffer.byteLength(content, "utf8") / 1024) + " KB)");
}
