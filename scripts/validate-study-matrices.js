#!/usr/bin/env node
// Kiểm schema, topic BANK, qHash căn cứ và số ô cho diagram.matrices của 11 môn study.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "study", "data");
const LIB_FILE = path.join(ROOT, "study", "lib", "study-progress-store.js");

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

function validateSubject(code, matrices, bank, qHash) {
  const errors = [];
  const warnings = [];
  const topics = new Set(bank.map(q => q.topic));
  const hashes = new Set(bank.map(qHash));

  if (matrices == null) return { errors, warnings, count: 0, cells: 0, qCells: 0, docCells: 0 };
  if (!Array.isArray(matrices)) {
    errors.push(`${code}: diagram.matrices phải là mảng`);
    return { errors, warnings, count: 0, cells: 0, qCells: 0, docCells: 0 };
  }

  const ids = new Set();
  let totalCells = 0, qCells = 0, docCells = 0;

  matrices.forEach((m, mi) => {
    const pfx = `${code}[${mi}:${m && m.id || "?"}]`;
    if (!m || typeof m !== "object") { errors.push(`${pfx}: không phải object`); return; }
    if (typeof m.id !== "string" || !m.id.trim()) errors.push(`${pfx}: thiếu id`);
    else if (ids.has(m.id)) errors.push(`${pfx}: trùng id "${m.id}"`);
    else ids.add(m.id);

    if (typeof m.label !== "string" || !m.label.trim()) errors.push(`${pfx}: thiếu label`);
    if (typeof m.topic !== "string" || !topics.has(m.topic)) {
      errors.push(`${pfx}: topic "${m.topic}" không khớp 100% topic nào trong BANK`);
    }
    if (m.rowHead != null && (typeof m.rowHead !== "string" || !m.rowHead.trim())) {
      errors.push(`${pfx}: rowHead rỗng`);
    }
    if (!Array.isArray(m.cols) || m.cols.length < 2 || m.cols.length > 8) {
      errors.push(`${pfx}: cols phải có 2–8 phần tử`);
      return;
    }
    m.cols.forEach((c, ci) => {
      if (typeof c !== "string" || !c.trim()) errors.push(`${pfx}.cols[${ci}]: rỗng`);
    });
    if (!Array.isArray(m.rows) || !m.rows.length) {
      errors.push(`${pfx}: rows rỗng`);
      return;
    }

    m.rows.forEach((r, ri) => {
      const rp = `${pfx}.rows[${ri}]`;
      if (!r || typeof r.h !== "string" || !r.h.trim()) errors.push(`${rp}: thiếu tiêu đề hàng h`);
      if (!Array.isArray(r.cells) || r.cells.length !== m.cols.length) {
        errors.push(`${rp}: số ô (${r && r.cells ? r.cells.length : 0}) != số cột (${m.cols.length})`);
        return;
      }
      r.cells.forEach((cell, ci) => {
        totalCells++;
        const cp = `${rp}.cells[${ci}]`;
        if (!cell || typeof cell.t !== "string" || !cell.t.trim()) {
          errors.push(`${cp}: thiếu nội dung t`);
          return;
        }
        const words = cell.t.trim().split(/\s+/).length;
        if (words > 12) warnings.push(`${cp}: dài ${words} từ (> 12): "${cell.t}"`);

        const hasQ = Array.isArray(cell.q) && cell.q.length > 0;
        const hasDoc = typeof cell.doc === "string" && cell.doc.trim().length > 0;
        if (!hasQ && !hasDoc) {
          errors.push(`${cp}: thiếu căn cứ (phải có q hoặc doc)`);
        }
        if (hasQ) {
          qCells++;
          cell.q.forEach((qh, qi) => {
            if (typeof qh !== "string" || !hashes.has(qh)) {
              errors.push(`${cp}.q[${qi}]: qHash "${qh}" không tồn tại trong BANK ${code}`);
            }
          });
        } else if (hasDoc) {
          docCells++;
        }
      });
    });
  });

  return { errors, warnings, count: matrices.length, cells: totalCells, qCells, docCells };
}

function main() {
  const args = process.argv.slice(2);
  const qHash = loadQHash();

  if (args[0] === "--draft") {
    const draftPath = args[1], code = args[2];
    if (!draftPath || !code) { console.error("Usage: --draft <json> <MA_DE>"); process.exit(2); }
    const matrices = JSON.parse(fs.readFileSync(draftPath, "utf8"));
    const bankData = loadStudyFile(path.join(DATA_DIR, `${code}-bank.js`));
    const res = validateSubject(code, matrices, bankData[code].bank, qHash);
    res.warnings.forEach(w => console.warn("WARN:", w));
    res.errors.forEach(e => console.error("ERR:", e));
    console.log(`${code} (draft): ${res.count} matrices, ${res.cells} cells (q=${res.qCells}, doc=${res.docCells}) -> ${res.errors.length ? "FAIL" : "OK"}`);
    process.exit(res.errors.length ? 1 : 0);
  }

  const codes = args.length
    ? args
    : fs.readdirSync(DATA_DIR).filter(f => f.endsWith("-diagram.js")).map(f => f.replace("-diagram.js", "")).sort();

  let totalErrors = 0;
  for (const code of codes) {
    const diagData = loadStudyFile(path.join(DATA_DIR, `${code}-diagram.js`));
    const bankData = loadStudyFile(path.join(DATA_DIR, `${code}-bank.js`));
    if (!diagData[code] || !bankData[code]) {
      console.error(`ERR: thiếu file data cho ${code}`);
      totalErrors++;
      continue;
    }
    const res = validateSubject(code, diagData[code].diagram.matrices, bankData[code].bank, qHash);
    res.warnings.forEach(w => console.warn("WARN:", w));
    res.errors.forEach(e => console.error("ERR:", e));
    totalErrors += res.errors.length;
    console.log(`${code}: ${res.count} matrices, ${res.cells} cells (q=${res.qCells}, doc=${res.docCells}) -> ${res.errors.length ? "FAIL" : "OK"}`);
  }
  process.exit(totalErrors ? 1 : 0);
}

main();
