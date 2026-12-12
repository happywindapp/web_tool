// Kiểm ngân hàng đề trong study/<MA_DE>.html (hoặc study/data/<MA_DE>-bank.js): schema, trùng câu, phương án tham chiếu chéo ở câu không `fixed`.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/validate-study-quiz-bank.js study/CBTTCK.html"); process.exit(2); }

function loadBank(target) {
  const src = fs.readFileSync(target, "utf8");
  if (target.endsWith(".js")) {
    const win = {};
    vm.runInNewContext(src, { window: win });
    const entry = win.STUDY_DATA && Object.values(win.STUDY_DATA).find(v => v && Array.isArray(v.bank));
    if (!entry) { console.error(`Không tìm thấy STUDY_DATA[...].bank trong ${target}`); process.exit(2); }
    return entry.bank;
  }
  const inline = src.match(/const BANK = (\[[\s\S]*?\n\]);/);
  if (inline) return vm.runInNewContext("(" + inline[1] + ")", Object.create(null));
  const scriptRef = src.match(/<script\s+src="([^"]+-bank\.js)"><\/script>/);
  if (scriptRef) return loadBank(path.resolve(path.dirname(target), scriptRef[1]));
  console.error(`Không tìm thấy "const BANK = [...]" hoặc <script src="...-bank.js"> trong ${target}`);
  process.exit(2);
}

const bank = loadBank(file);

// Phương án bị xáo khi thi ⇒ câu nhắc tới phương án khác phải đánh dấu `fixed: true`.
const crossRef = /tất cả (các )?(phương án|đáp án|câu)|cả [abcdef] và [abcdef]|không (có )?(phương án|đáp án) nào|(?<!\p{L})câu [abcdef](?!\p{L})|(?<!\p{L})[abcdef] và [abcdef](?!\p{L})|(phương án|đáp án) [abcdef](?!\p{L})|cả (2|hai) (câu|phát biểu)/iu;
const errs = [], seen = new Map(), byTopic = {}, byAnswer = {};
let giveaway = 0;

bank.forEach((q, i) => {
  const at = `#${i} [${q.topic}] ${String(q.q).slice(0, 50)}`;
  if (!q.topic || !q.q || !q.explain) errs.push(`${at}: thiếu topic/q/explain`);
  const opts = Array.isArray(q.options) ? q.options : [];
  if (opts.length < 2 || opts.length > 6) errs.push(`${at}: cần 2–6 phương án`);
  if (opts.some(o => !String(o).trim())) errs.push(`${at}: có phương án rỗng`);
  if (new Set(opts.map(o => String(o).trim().toLowerCase())).size !== opts.length) errs.push(`${at}: phương án trùng nhau`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= opts.length) errs.push(`${at}: answer ngoài khoảng`);
  if (!q.fixed && opts.some(o => crossRef.test(o))) errs.push(`${at}: phương án tham chiếu chéo nhưng thiếu fixed:true → "${opts.find(o => crossRef.test(o))}"`);
  const key = String(q.q).toLowerCase().replace(/\s+/g, " ").trim();
  if (seen.has(key)) errs.push(`${at}: trùng câu hỏi với #${seen.get(key)}`); else seen.set(key, i);
  byTopic[q.topic] = (byTopic[q.topic] || 0) + 1;
  byAnswer[q.answer] = (byAnswer[q.answer] || 0) + 1;
  const len = opts.map(o => String(o).length), others = len.filter((_, k) => k !== q.answer);
  if (others.length && len[q.answer] > 1.3 * Math.max(...others)) giveaway++;
});

console.log(`${file}: ${bank.length} câu, ${Object.keys(byTopic).length} chủ đề, ${bank.filter(q => q.fixed).length} câu fixed`);
console.table(byTopic);
console.log("Phân bố vị trí đáp án:", byAnswer);
console.log(`Đáp án dài vượt trội (>30% phương án dài nhì, dễ đoán): ${giveaway}`);
if (errs.length) { console.error(`\n${errs.length} lỗi:\n` + errs.join("\n")); process.exit(1); }
console.log("OK");
