#!/usr/bin/env node
// Quét câu hỏi + đáp án đúng trong 11 bank study tìm ứng viên con số cần nhớ.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "study", "data");
const LIB_FILE = path.join(ROOT, "study", "lib", "study-progress-store.js");
const OUT_DIR = path.join(ROOT, "tmp", "study-plan");

const NUM_RE = new RegExp(
  "(?:" +
    "\\bT\\s*\\+\\s*\\d+\\b" +
    "|\\d+(?:[.,]\\d+)*(?:\\s*[-–~đến]+\\s*\\d+(?:[.,]\\d+)*)?\\s*%" +
    "|\\d+(?:[.,]\\d+)*(?:\\s*[-–~đến]+\\s*\\d+(?:[.,]\\d+)*)?\\s*(?:" +
      "ngày\\s+làm\\s+việc|ngày|tháng|năm|giờ|phút|tuần|quý" +
      "|tỷ\\s+đồng|triệu\\s+đồng|nghìn\\s+đồng|ngàn\\s+đồng|tỷ|triệu|nghìn|ngàn|đồng|VNĐ|VND|USD" +
      "|người|cổ\\s+đông|nhà\\s+đầu\\s+tư|thành\\s+viên|lần|phiên|lô|đơn\\s+vị|cổ\\s+phiếu|trái\\s+phiếu|chứng\\s+chỉ|chứng\\s+khoán|điểm|bước|kỳ|nhóm|tổ\\s+chức|công\\s+ty|quỹ" +
    ")\\b" +
  ")",
  "giu"
);

function loadQHash() {
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(LIB_FILE, "utf8") + "\nthis.StudyProgress = StudyProgress;", ctx);
  return ctx.StudyProgress.qHash;
}

function loadBank(code) {
  const filePath = path.join(DATA_DIR, `${code}-bank.js`);
  const ctx = { window: {} };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return (ctx.STUDY_DATA && ctx.STUDY_DATA[code] && ctx.STUDY_DATA[code].bank) || [];
}

function findMatches(text) {
  if (!text) return [];
  const raw = String(text).match(NUM_RE) || [];
  const uniq = [];
  const seen = new Set();
  for (const m of raw) {
    const clean = m.replace(/\s+/g, " ").trim();
    const key = clean.toLowerCase();
    if (!seen.has(key)) { seen.add(key); uniq.push(clean); }
  }
  return uniq;
}

function isCalcTopic(topic) {
  return /bài\s*tập|tính\s*toán/i.test(String(topic || ""));
}

function main() {
  const args = process.argv.slice(2);
  const qHash = loadQHash();
  const codes = args.length
    ? args
    : fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-bank.js")).map(f => f.replace("-bank.js", "")).sort();

  fs.mkdirSync(OUT_DIR, { recursive: true });
  let grandTotal = 0;

  for (const code of codes) {
    const bank = loadBank(code);
    const candidates = [];
    let ansHits = 0;
    for (const item of bank) {
      if (typeof item.answer !== "number" || !Array.isArray(item.options) || item.options[item.answer] == null) continue;
      const ansText = String(item.options[item.answer]);
      const qText = String(item.q || "");
      const mAns = findMatches(ansText);
      const mQ = findMatches(qText);
      if (!mAns.length && !mQ.length) continue;
      if (mAns.length) ansHits++;
      candidates.push({
        qHash: qHash(item),
        topic: item.topic,
        q: qText,
        answerText: ansText,
        matchesInAnswer: mAns,
        matchesInQuestion: mQ,
        isCalcTopic: isCalcTopic(item.topic)
      });
    }
    const outPath = path.join(OUT_DIR, `numbers-${code}.json`);
    fs.writeFileSync(outPath, JSON.stringify(candidates, null, 2) + "\n", "utf8");
    grandTotal += candidates.length;
    console.log(`${code.padEnd(14)} bank=${String(bank.length).padStart(4)}  candidates=${String(candidates.length).padStart(4)}  inAns=${String(ansHits).padStart(4)}`);
  }
  console.log(`Total candidates: ${grandTotal} -> ${path.relative(ROOT, OUT_DIR)}`);
}

main();
