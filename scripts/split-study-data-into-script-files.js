// Tách dữ liệu inline (BANK, DATA, MODELS, TOPIC_LINKS, RECOGNIZE) khỏi 22 trang study/*.html sang study/data/*.js.
// Chạy: node scripts/split-study-data-into-script-files.js [--check]
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const STUDY_DIR = path.join(ROOT, "study");
const DATA_DIR = path.join(STUDY_DIR, "data");
const REC_BEGIN = "  // RECOGNIZE:BEGIN (sinh bởi scripts/build-study-flowchart-recognize-data.js — không sửa tay)";
const REC_END = "  // RECOGNIZE:END";

const check = process.argv.includes("--check");
const toLF = s => s.replace(/\r\n/g, "\n");
const writeLF = (p, s) => fs.writeFileSync(p, toLF(s), "utf8");
const evalExpr = (expr, label) => {
  try {
    return vm.runInNewContext("(" + expr + ")", Object.create(null));
  } catch (err) {
    throw new Error(`Lỗi parse ${label}: ${err.message}`);
  }
};

function splitExam(code) {
  const htmlPath = path.join(STUDY_DIR, `${code}.html`);
  const dataPath = path.join(DATA_DIR, `${code}-bank.js`);
  const src = toLF(fs.readFileSync(htmlPath, "utf8"));
  const scriptTag = `<script src="data/${code}-bank.js"></script>`;
  const bankRe = /<script>\n(?:\/\/[^\n]*\n)?const BANK = (\[[\s\S]*?\n\]);/;
  const m = src.match(bankRe);

  if (!m) {
    if (src.includes(scriptTag) && fs.existsSync(dataPath)) return { status: "ok" };
    throw new Error(`${code}.html: không thấy khối const BANK inline hay ${scriptTag}`);
  }
  if (check) return { status: "stale" };

  const bank = evalExpr(m[1], `${code} BANK`);
  if (!Array.isArray(bank) || !bank.length) throw new Error(`${code}: BANK rỗng`);

  const dataOut = `(window.STUDY_DATA = window.STUDY_DATA || {})[${JSON.stringify(code)}] = Object.assign(window.STUDY_DATA[${JSON.stringify(code)}] || {}, { bank: ${m[1]} });\n`;
  writeLF(dataPath, dataOut);

  const replacement = `${scriptTag}\n<script>\nconst BANK = STUDY_DATA[${JSON.stringify(code)}].bank;`;
  writeLF(htmlPath, src.replace(bankRe, () => replacement));
  return { status: "split", count: bank.length };
}

function extractInlineFlowchartData(code, src) {
  const dataLineRe = /^  const DATA = (\{[^\n]+\});\n/m;
  const dm = src.match(dataLineRe);
  if (dm) {
    evalExpr(dm[1], `${code} DATA`);
    return { kind: "data", expr: dm[1], match: dm[0] };
  }
  // CBTTCK-flowchart.html khai báo 8 hằng rời MINDMAP..CORNELL thay vì 1 biến DATA.
  const startIdx = src.indexOf("  // =========================================================================\n  // 1. MIND MAP DATA");
  const endAnchor = "\n\n  // =========================================================================\n  // STATE & PERSISTENCE";
  const endIdx = src.indexOf(endAnchor);
  if (startIdx < 0 || endIdx < 0) throw new Error(`${code}-flowchart.html: không thấy khối DATA hoặc MINDMAP..CORNELL`);
  const block = src.slice(startIdx, endIdx);
  const sandbox = Object.create(null);
  vm.runInNewContext(
    block + "\n__OUT = { mindmap: MINDMAP, concept: CONCEPT, flowcharts: FLOWCHARTS, trees: TREES, venns: VENNS, fishbones: FISHBONES, cheatsheets: CHEATSHEETS, cornell: CORNELL };",
    sandbox
  );
  return { kind: "separate", expr: JSON.stringify(sandbox.__OUT), startIdx, endIdx };
}

function splitFlowchart(code) {
  const htmlPath = path.join(STUDY_DIR, `${code}-flowchart.html`);
  const dataPath = path.join(DATA_DIR, `${code}-diagram.js`);
  const src = toLF(fs.readFileSync(htmlPath, "utf8"));
  const scriptTag = `<script src="data/${code}-diagram.js"></script>`;
  const hasInline = /^  const (DATA|MINDMAP|RECOGNIZE|TOPIC_LINKS|MODELS) = /m.test(src);

  if (!hasInline) {
    if (src.includes(scriptTag) && fs.existsSync(dataPath)) return { status: "ok" };
    throw new Error(`${code}-flowchart.html: thiếu data inline lẫn ${scriptTag}`);
  }
  if (check) return { status: "stale" };

  const dataInfo = extractInlineFlowchartData(code, src);
  const recRe = new RegExp(
    REC_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "\\n  const RECOGNIZE = (\\{[^\\n]+\\});\\n" +
      REC_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\n"
  );
  const tlRe = /^  const TOPIC_LINKS = (\{[^\n]+\});\n/m;
  const modRe = /^  const MODELS = (\[[^\n]+\]);\n/m;

  const rm = src.match(recRe);
  const tm = src.match(tlRe);
  const mm = src.match(modRe);
  if (!rm || !tm || !mm) throw new Error(`${code}-flowchart.html: thiếu RECOGNIZE/TOPIC_LINKS/MODELS`);

  evalExpr(rm[1], `${code} RECOGNIZE`);
  evalExpr(tm[1], `${code} TOPIC_LINKS`);
  evalExpr(mm[1], `${code} MODELS`);

  const dataOut =
    `(window.STUDY_DATA = window.STUDY_DATA || {})[${JSON.stringify(code)}] = Object.assign(window.STUDY_DATA[${JSON.stringify(code)}] || {}, {\n` +
    `  diagram: ${dataInfo.expr},\n` +
    `  models: ${mm[1]},\n` +
    `  topicLinks: ${tm[1]},\n` +
    `${REC_BEGIN}\n` +
    `  recognize: ${rm[1]}\n` +
    `${REC_END}\n` +
    `});\n`;
  writeLF(dataPath, dataOut);

  const unpack = `  const { diagram: DATA, models: MODELS, topicLinks: TOPIC_LINKS, recognize: RECOGNIZE } = STUDY_DATA[${JSON.stringify(code)}];\n`;
  let out = src;
  if (dataInfo.kind === "data") {
    out = out.replace(dataInfo.match, () => unpack);
  } else {
    const extra = "  const { mindmap: MINDMAP, concept: CONCEPT, flowcharts: FLOWCHARTS, trees: TREES, venns: VENNS, fishbones: FISHBONES, cheatsheets: CHEATSHEETS, cornell: CORNELL } = DATA;";
    out = out.slice(0, dataInfo.startIdx) + unpack + extra + out.slice(dataInfo.endIdx);
  }
  out = out.replace(recRe, "").replace(tlRe, "").replace(modRe, "");

  const scriptAnchor = "<script>\nconst StudyMap = (() => {";
  if (!out.includes(scriptAnchor)) throw new Error(`${code}-flowchart.html: không thấy ${scriptAnchor}`);
  if (!out.includes(scriptTag)) out = out.replace(scriptAnchor, () => `${scriptTag}\n${scriptAnchor}`);

  writeLF(htmlPath, out);
  return { status: "split" };
}

fs.mkdirSync(DATA_DIR, { recursive: true });
const codes = fs.readdirSync(STUDY_DIR)
  .filter(f => f.endsWith(".html") && !f.endsWith("-flowchart.html") && fs.existsSync(path.join(STUDY_DIR, f.replace(/\.html$/, "-flowchart.html"))))
  .map(f => f.replace(/\.html$/, ""))
  .sort();

let stale = 0;
for (const code of codes) {
  const r1 = splitExam(code);
  const r2 = splitFlowchart(code);
  if (r1.status === "stale" || r2.status === "stale") {
    stale++;
    console.log(`${code}: STALE (exam=${r1.status}, flowchart=${r2.status})`);
  } else {
    console.log(`${code}: exam=${r1.status}${r1.count ? ` (${r1.count})` : ""}, flowchart=${r2.status}`);
  }
}
if (check && stale) process.exit(1);
