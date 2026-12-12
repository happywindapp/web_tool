#!/usr/bin/env node
// Kiểm schema, topic, qHash, value, meaning, trùng lặp và kw cho diagram.numbers của 11 môn study.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "study", "data");
const LIB_FILE = path.join(ROOT, "study", "lib", "study-progress-store.js");
const VALID_KINDS = new Set(["pct", "time", "money", "count"]);

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
const normVal = s => String(s || "").toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").replace(/\s*%/g, "%").replace(/\s*-\s*/g, "-").trim();

function loadQHash() {
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(LIB_FILE, "utf8") + "\nthis.StudyProgress = StudyProgress;", ctx);
  return ctx.StudyProgress.qHash;
}

function loadStudyFile(filePath) {
  const ctx = { window: {} };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(filePath, "utf8"), ctx, { filename: filePath });
  return ctx.STUDY_DATA || {};
}

function validateSubject(code, numbers, bank, qHash) {
  const errors = [];
  const topics = new Set(bank.map(q => q.topic));
  const byHash = new Map();
  const hays = bank.map(q => norm([q.topic, q.q, ...(q.options || []), q.explain || ""].join(" ")));
  const hashes = bank.map(qHash);
  hashes.forEach((h, i) => { if (!byHash.has(h)) byHash.set(h, i); });

  if (numbers == null) return { errors, count: 0 };
  if (!Array.isArray(numbers)) {
    errors.push(`${code}: diagram.numbers phải là mảng`);
    return { errors, count: 0 };
  }

  const seenMeaning = new Set();
  const seenQVal = new Set();

  numbers.forEach((it, idx) => {
    const pfx = `${code}[${idx}]`;
    if (!it || typeof it !== "object") { errors.push(`${pfx}: không phải object`); return; }

    for (const k of ["topic", "value", "meaning", "kind", "q", "kw"]) {
      if (typeof it[k] !== "string" || !it[k].trim()) errors.push(`${pfx}: thiếu hoặc rỗng "${k}"`);
    }
    if (it.kind && !VALID_KINDS.has(it.kind)) {
      errors.push(`${pfx}: kind "${it.kind}" không hợp lệ (chỉ nhận pct|time|money|count)`);
    }
    if (it.topic && !topics.has(it.topic)) {
      errors.push(`${pfx}: topic "${it.topic}" không khớp 100% topic nào trong BANK`);
    }
    if (it.meaning) {
      const words = it.meaning.trim().split(/\s+/).length;
      if (words > 15) errors.push(`${pfx}: meaning dài ${words} từ (> 15): "${it.meaning}"`);
    }

    const nv = normVal(it.value);
    const dupMeaningKey = `${nv}@@${norm(it.meaning)}`;
    if (seenMeaning.has(dupMeaningKey)) errors.push(`${pfx}: trùng value + meaning ("${it.value}" / "${it.meaning}")`);
    else seenMeaning.add(dupMeaningKey);

    const dupQValKey = `${it.q}@@${nv}`;
    if (seenQVal.has(dupQValKey)) errors.push(`${pfx}: trùng q + value ("${it.q}" / "${it.value}")`);
    else seenQVal.add(dupQValKey);

    if (!byHash.has(it.q)) {
      errors.push(`${pfx}: qHash "${it.q}" không tồn tại trong BANK ${code}`);
      return;
    }

    const qi = byHash.get(it.q);
    const qObj = bank[qi];
    const qTextN = normVal(qObj.q);
    const ansTextN = normVal((qObj.options || [])[qObj.answer]);
    const inQOrAns = nv && (qTextN.includes(nv) || ansTextN.includes(nv));
    if (!inQOrAns) {
      const inWrong = (qObj.options || []).some((opt, oi) => oi !== qObj.answer && normVal(opt).includes(nv));
      errors.push(
        inWrong
          ? `${pfx}: value "${it.value}" CHỈ xuất hiện trong phương án sai của câu ${it.q}`
          : `${pfx}: value "${it.value}" không xuất hiện trong câu hỏi hay đáp án đúng của câu ${it.q}`
      );
    }

    if (typeof it.kw === "string" && it.kw.trim()) {
      const words = norm(it.kw).split(/\s+/).filter(Boolean);
      const matchedIdx = [];
      for (let i = 0; i < hays.length; i++) {
        if (words.every(w => hays[i].includes(w))) matchedIdx.push(i);
      }
      if (!matchedIdx.includes(qi)) {
        errors.push(`${pfx}: kw "${it.kw}" không tìm ra câu căn cứ ${it.q} (khớp ${matchedIdx.length} câu khác)`);
      } else if (matchedIdx.length > 5) {
        errors.push(`${pfx}: kw "${it.kw}" khớp quá rộng (${matchedIdx.length} câu > 5)`);
      }
    }
  });

  return { errors, count: numbers.length };
}

function main() {
  const args = process.argv.slice(2);
  const qHash = loadQHash();

  if (args[0] === "--draft") {
    const draftPath = args[1], code = args[2];
    if (!draftPath || !code) { console.error("Usage: --draft <json> <MA_DE>"); process.exit(2); }
    const numbers = JSON.parse(fs.readFileSync(draftPath, "utf8"));
    const bankData = loadStudyFile(path.join(DATA_DIR, `${code}-bank.js`));
    const res = validateSubject(code, numbers, bankData[code].bank, qHash);
    res.errors.forEach(e => console.error("ERR:", e));
    console.log(`${code} (draft): ${res.count} numbers -> ${res.errors.length ? "FAIL" : "OK"}`);
    process.exit(res.errors.length ? 1 : 0);
  }

  const codes = args.length
    ? args
    : fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-diagram.js")).map(f => f.replace("-diagram.js", "")).sort();

  let totalErrors = 0;
  let totalCount = 0;
  for (const code of codes) {
    const diagData = loadStudyFile(path.join(DATA_DIR, `${code}-diagram.js`));
    const bankData = loadStudyFile(path.join(DATA_DIR, `${code}-bank.js`));
    if (!diagData[code] || !bankData[code]) {
      console.error(`ERR: thiếu file data cho ${code}`);
      totalErrors++;
      continue;
    }
    const res = validateSubject(code, diagData[code].diagram.numbers, bankData[code].bank, qHash);
    res.errors.forEach(e => console.error("ERR:", e));
    totalErrors += res.errors.length;
    totalCount += res.count;
    console.log(`${code.padEnd(14)}: ${String(res.count).padStart(3)} numbers -> ${res.errors.length ? "FAIL" : "OK"}`);
  }
  console.log(`Total: ${totalCount} numbers across ${codes.length} subjects -> ${totalErrors ? "FAIL (" + totalErrors + " errors)" : "OK"}`);
  process.exit(totalErrors ? 1 : 0);
}

main();
