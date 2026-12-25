// Sinh study/data/question-index.js: mỗi môn, mỗi chủ đề gồm những câu nào (qHash), để trang Ôn tập không phải tải 11 ngân hàng đề.
// Chạy: node scripts/build-study-question-index.js [--check]
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, ".."), DATA = path.join(ROOT, "study", "data"), OUT = path.join(DATA, "question-index.js");
const { qHash } = new Function(fs.readFileSync(path.join(ROOT, "study", "lib", "study-progress-store.js"), "utf8") + "\nreturn StudyProgress;")();

const win = {};
for (const f of fs.readdirSync(DATA).filter(f => f.endsWith("-bank.js")).sort()) vm.runInNewContext(fs.readFileSync(path.join(DATA, f), "utf8"), { window: win });

const lines = Object.keys(win.STUDY_DATA).sort().map(code => {
  const topics = new Map(), seen = new Set();
  for (const q of win.STUDY_DATA[code].bank) {
    const k = qHash(q);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!topics.has(q.topic)) topics.set(q.topic, []);
    topics.get(q.topic).push(k);
  }
  return `  ${JSON.stringify(code)}: ${JSON.stringify(Object.fromEntries([...topics].map(([t, ks]) => [t, ks.join(" ")])))}`;
});
const text = `// Sinh bởi scripts/build-study-question-index.js, không sửa tay.\nwindow.STUDY_QUESTION_INDEX = {\n${lines.join(",\n")}\n};\n`;

if (process.argv.includes("--check")) {
  const ok = fs.existsSync(OUT) && fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") === text;
  console.log(ok ? "OK: study/data/question-index.js" : "STALE: chạy node scripts/build-study-question-index.js");
  process.exit(ok ? 0 : 1);
}
fs.writeFileSync(OUT, text);
console.log(`Đã ghi study/data/question-index.js (${Math.round(text.length / 1024)} KB)`);
