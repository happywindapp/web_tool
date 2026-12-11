// Sinh dữ liệu tab "Nhận dạng bài" (const RECOGNIZE) cho study/<CODE>-flowchart.html từ registry Máy tính bài tập CK.
// Chạy lại sau khi thêm/sửa dạng bài: node scripts/build-study-flowchart-recognize-data.js [--check]
const fs = require("node:fs");
const path = require("node:path");
const { loadCalculatorModules } = require("../src/securities-exam-calculator/tests/load-calculator-modules.js");

const ROOT = path.join(__dirname, "..");
const BEGIN = "  // RECOGNIZE:BEGIN (sinh bởi scripts/build-study-flowchart-recognize-data.js — không sửa tay)";
const END = "  // RECOGNIZE:END";
const MATCH_ITEM = {
  t: "Khớp lệnh định kỳ (ATO/ATC) & liên tục từ sổ lệnh",
  ask: ["Giá khớp", "Khối lượng khớp", "Lệnh còn lại trên sổ"],
  give: ["Sổ lệnh mua/bán: giá, khối lượng, thời điểm nhập", "Giá tham chiếu / giá khớp gần nhất"],
};

const { Calc } = loadCalculatorModules();
const check = process.argv.includes("--check");
let stale = 0;

for (const [code] of Calc.SUBJECTS) {
  const file = path.join(ROOT, "study", `${code}-flowchart.html`);
  if (!fs.existsSync(file)) continue;
  const items = [];
  if (Calc.tabHas("match", code)) items.push({ id: "", tab: "match", ...MATCH_ITEM });
  for (const spec of Calc.all.filter(s => Calc.inSubject(s, code))) {
    const res = Calc.run(spec, Calc.defaults(spec));
    items.push({
      id: spec.id, tab: spec.tab, t: spec.title, kw: spec.kw || "",
      ask: [...new Set((res.results || []).map(r => r.label))],
      give: spec.fields.filter(f => !f.opt).map(f => f.label),
    });
  }
  const tabs = Calc.TABS.filter(([id]) => items.some(it => it.tab === id));
  const block = `${BEGIN}\n  const RECOGNIZE = ${JSON.stringify({ code, tabs, items })};\n${END}`;
  const src = fs.readFileSync(file, "utf8");
  const at = src.indexOf(BEGIN), end = src.indexOf(END);
  let out;
  if (at >= 0 && end > at) out = src.slice(0, at) + block + src.slice(end + END.length);
  else {
    const anchor = src.indexOf("  const EXAM_FILE = ");
    if (anchor < 0) throw new Error(`${code}: không thấy "const EXAM_FILE" để chèn RECOGNIZE`);
    out = src.slice(0, anchor) + block + "\n" + src.slice(anchor);
  }
  if (out === src) { console.log(`${code}: up to date (${items.length} dạng bài)`); continue; }
  if (check) { stale++; console.log(`${code}: STALE`); continue; }
  fs.writeFileSync(file, out);
  console.log(`${code}: ${items.length} dạng bài, ${tabs.length} nhóm`);
}
if (check && stale) process.exit(1);
