// Sinh study/data/question-index.js (môn → chủ đề → qHash) và study/data/question-diff-answer.js (danh sách qHash trùng lời dẫn khác đáp án).
// Chạy: node scripts/build-study-question-index.js [--check]
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, ".."), DATA = path.join(ROOT, "study", "data");
const OUT = path.join(DATA, "question-index.js"), DIFF_OUT = path.join(DATA, "question-diff-answer.js");
const { qHash } = new Function(fs.readFileSync(path.join(ROOT, "study", "lib", "study-progress-store.js"), "utf8") + "\nreturn StudyProgress;")();
const answerKey = q => String(q.options?.[q.answer] ?? "").toLowerCase().normalize("NFC").replace(/[−–]/g, "-").replace(/[^\p{L}\p{N}<>≤≥=+\-%/]+/gu, "");

const win = {};
for (const f of fs.readdirSync(DATA).filter(f => f.endsWith("-bank.js")).sort()) vm.runInNewContext(fs.readFileSync(path.join(DATA, f), "utf8"), { window: win });

const ansByHash = new Map();
const lines = Object.keys(win.STUDY_DATA).sort().map(code => {
  const topics = new Map(), seen = new Set();
  for (const q of win.STUDY_DATA[code].bank) {
    const k = qHash(q);
    if (!ansByHash.has(k)) ansByHash.set(k, new Set());
    ansByHash.get(k).add(answerKey(q));
    if (seen.has(k)) continue;
    seen.add(k);
    if (!topics.has(q.topic)) topics.set(q.topic, []);
    topics.get(q.topic).push(k);
  }
  return `  ${JSON.stringify(code)}: ${JSON.stringify(Object.fromEntries([...topics].map(([t, ks]) => [t, ks.join(" ")])))}`;
});
const diffHashes = [...ansByHash.entries()].filter(([, set]) => set.size > 1).map(([k]) => k).sort();

const text = `// Sinh bởi scripts/build-study-question-index.js, không sửa tay.\nwindow.STUDY_QUESTION_INDEX = {\n${lines.join(",\n")}\n};\n`;
const diffText = `// Sinh bởi scripts/build-study-question-index.js — qHash trùng lời dẫn nhưng khác đáp án đúng giữa các môn.\nwindow.STUDY_QUESTION_DIFF_ANSWER = ${JSON.stringify(diffHashes)};\n`;

if (process.argv.includes("--check")) {
  const ok1 = fs.existsSync(OUT) && fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") === text;
  const ok2 = fs.existsSync(DIFF_OUT) && fs.readFileSync(DIFF_OUT, "utf8").replace(/\r\n/g, "\n") === diffText;
  console.log(ok1 && ok2 ? "OK: study/data/question-index.js & question-diff-answer.js" : "STALE: chạy node scripts/build-study-question-index.js");
  process.exit(ok1 && ok2 ? 0 : 1);
}
fs.writeFileSync(OUT, text);
fs.writeFileSync(DIFF_OUT, diffText);
console.log(`Đã ghi question-index.js (${Math.round(text.length / 1024)} KB) & question-diff-answer.js (${diffHashes.length} câu, ${Math.round(diffText.length / 1024)} KB)`);
