#!/usr/bin/env node
// Kiểm tra, gợi ý, áp dụng và duyệt bảng ghép câu hỏi study ↔ Bài tập chứng khoán (study/data/calc-links.js).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "study", "data");
const LINKS_FILE = path.join(DATA_DIR, "calc-links.js");
const SKIP_FILE = path.join(DATA_DIR, "calc-links-skip.json");
const AUTO_FILE = path.join(ROOT, "tmp", "exam-calculator", "auto.json");

const fold = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const isNumOpt = o => /^[^\d]{0,14}\d[\d.,]*[^\d]{0,22}$/.test(String(o || ""));
const isCalcLike = q => (q.options || []).filter(isNumOpt).length >= Math.max(3, (q.options || []).length - 1) && (String(q.q || "").match(/\d[\d.,]*/g) || []).length >= 2;

const STOP = new Set("la cua cho mot co the voi va theo trong duoc bao nhieu nao sau day neu biet khi thi ngay nam gia so o tai den tu ra bang hay tinh cac nhung nay do vao cong ty hien moi".split(" "));
const toks = s => [...new Set(fold(s).replace(/[^a-z0-9]+/g, " ").split(" ").filter(w => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)))];

function loadContext() {
  const ctx = { window: {}, localStorage: { getItem: () => null, setItem() {}, length: 0, key: () => null }, console };
  ctx.window.localStorage = ctx.localStorage;
  vm.createContext(ctx);
  for (const f of fs.readdirSync(DATA_DIR).filter(f => /-bank\.js$/.test(f)).sort()) {
    vm.runInContext(fs.readFileSync(path.join(DATA_DIR, f), "utf8"), ctx);
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, "study", "lib", "study-progress-store.js"), "utf8") + "\n;globalThis.SP = StudyProgress;", ctx);
  const { qHash } = ctx.SP;
  const banks = ctx.window.STUDY_DATA;
  const byKey = new Map();
  for (const [exam, entry] of Object.entries(banks)) {
    for (let i = 0; i < entry.bank.length; i++) {
      const q = entry.bank[i];
      const k = qHash(q);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push({ exam, i, q });
    }
  }
  const calc = require(path.join(ROOT, "src", "securities-exam-calculator", "tests", "load-calculator-modules.js")).loadCalculatorModules();
  return { banks, byKey, qHash, ...calc };
}

function loadLinks() {
  if (!fs.existsSync(LINKS_FILE)) return {};
  const win = {};
  vm.runInNewContext(fs.readFileSync(LINKS_FILE, "utf8"), { window: win });
  return win.STUDY_CALC_LINKS && typeof win.STUDY_CALC_LINKS === "object" ? win.STUDY_CALC_LINKS : {};
}

function saveLinks(links) {
  const keys = Object.keys(links).sort();
  const lines = keys.map(k => JSON.stringify(k) + ": " + JSON.stringify(links[k]));
  const body = lines.length ? "\n" + lines.join(",\n") + "\n" : "\n";
  const content = "// Bảng ghép câu hỏi trắc nghiệm ↔ dạng bài Bài tập chứng khoán (sinh bởi scripts/study-calc-links.js).\nwindow.STUDY_CALC_LINKS = {" + body + "};\n";
  fs.writeFileSync(LINKS_FILE, content, "utf8");
}

function loadSkip() {
  if (!fs.existsSync(SKIP_FILE)) return {};
  return JSON.parse(fs.readFileSync(SKIP_FILE, "utf8"));
}

function buildRanker(Calc) {
  const idx = Calc.all.map(s => {
    const lab = s.fields.map(f => f.label).join(" ");
    let ask = "";
    try { ask = (Calc.run(s, Calc.defaults(s)).results || []).map(r => r.label).join(" "); } catch { /* ignore */ }
    return { s, title: new Set(toks(s.title + " " + s.kw)), lab: new Set(toks(lab)), ask: new Set(toks(ask)) };
  });
  const df = {};
  for (const x of idx) for (const w of new Set([...x.title, ...x.lab, ...x.ask])) df[w] = (df[w] || 0) + 1;
  const idf = w => Math.log(1 + idx.length / (df[w] || idx.length));
  return qText => {
    const qt = toks(qText);
    return idx.map(x => {
      let a = 0;
      for (const w of qt) a += (x.title.has(w) ? 2.2 : 0) * idf(w) + (x.lab.has(w) ? 1 : 0) * idf(w) + (x.ask.has(w) ? 1 : 0) * idf(w);
      return [a / Math.sqrt(8 + x.title.size + x.lab.size), x.s];
    }).sort((a, b) => b[0] - a[0]);
  };
}

function verifyLink(key, link, env) {
  const { byKey, QuestionLink, Num } = env;
  const occ = byKey.get(key);
  if (!occ) return { ok: false, reason: "mồ côi (không còn trong ngân hàng đề)" };
  const solved = QuestionLink.solve(link);
  if (solved.res.errors.length) return { ok: false, reason: solved.res.errors.join("; ") };
  if (!Number.isFinite(solved.value)) return { ok: false, reason: "tool không ra số hợp lệ" };
  const wantNone = link[3] === "none";
  const fmtVal = solved.pct ? Num.pct(solved.value, 4) : Num.fmt(solved.value, 4);
  for (const { exam, q } of occ) {
    const pick = QuestionLink.matchOption(solved.value, solved.pct, q.options);
    if (wantNone) {
      if (pick !== -1) return { ok: false, reason: `${exam}: tool ra ${fmtVal} khớp phương án #${pick} thay vì "none"` };
      if (!QuestionLink.isNoneOption(q.options[q.answer])) return { ok: false, reason: `${exam}: đáp án đúng "${q.options[q.answer]}" không phải "Không phương án nào"` };
    } else if (pick !== q.answer) {
      return { ok: false, reason: `${exam}: tool ra ${fmtVal} (${pick >= 0 ? "khớp #" + pick + " «" + q.options[pick] + "»" : "không khớp"}), đề đáp án #${q.answer} «${q.options[q.answer]}»` };
    }
  }
  return { ok: true, solved, fmtVal };
}

function printSummary(env, links, skip) {
  const rows = [];
  const seenLinked = new Set(), seenSkip = new Set(), seenTodo = new Set();
  for (const [exam, entry] of Object.entries(env.banks).sort((a, b) => a[0].localeCompare(b[0]))) {
    let linked = 0, skipped = 0, todo = 0;
    const examSeen = new Set();
    for (const q of entry.bank) {
      const k = env.qHash(q);
      if (examSeen.has(k)) continue;
      examSeen.add(k);
      if (links[k]) { linked++; seenLinked.add(k); }
      else if (skip[k]) { skipped++; seenSkip.add(k); }
      else if (isCalcLike(q)) { todo++; seenTodo.add(k); }
    }
    rows.push({ "Đề": exam, "Đã ghép": linked, "Bỏ qua": skipped, "Chưa xét": todo });
  }
  rows.push({ "Đề": "TỔNG (không trùng)", "Đã ghép": seenLinked.size, "Bỏ qua": seenSkip.size, "Chưa xét": seenTodo.size });
  console.table(rows);
}

function cmdCheck(env) {
  const t0 = Date.now(), links = loadLinks(), skip = loadSkip(), errs = [];
  for (const k of Object.keys(skip)) {
    if (!env.byKey.has(k)) errs.push(`skip mồ côi: ${k}`);
    if (links[k]) errs.push(`trùng cả ghép và bỏ qua: ${k}`);
  }
  for (const [k, link] of Object.entries(links)) {
    const r = verifyLink(k, link, env);
    if (!r.ok) errs.push(`link sai ${k} [${link[0]}]: ${r.reason}`);
  }
  printSummary(env, links, skip);
  console.log(`Kiểm ${Object.keys(links).length} câu ghép + ${Object.keys(skip).length} câu bỏ qua trong ${Date.now() - t0} ms.`);
  if (errs.length) {
    console.error(`\n${errs.length} LỖI:\n` + errs.join("\n"));
    process.exit(1);
  }
  console.log("OK");
}

function* assign(fields, nums, cap) {
  let n = 0;
  const used = Array(nums.length).fill(false), cur = [];
  function* rec(i) {
    if (n >= cap) return;
    if (i === fields.length) { n++; yield cur.slice(); return; }
    for (let j = 0; j < nums.length; j++) {
      if (used[j] || nums[j].pct !== fields[i].pct) continue;
      used[j] = true; cur.push(j); yield* rec(i + 1); cur.pop(); used[j] = false;
    }
  }
  yield* rec(0);
}

function cmdAuto(env) {
  const t0 = Date.now(), links = loadLinks(), skip = loadSkip(), rank = buildRanker(env.Calc);
  const { byKey, QuestionLink, Calc, Num } = env;
  const out = [];
  let tested = 0;
  for (const [key, occ] of byKey) {
    if (links[key] || skip[key]) continue;
    const { exam, q } = occ[0];
    if (!isCalcLike(q)) continue;
    tested++;
    const top1 = rank(q.q)[0]?.[1];
    if (!top1 || top1.id.startsWith("law-")) continue;
    const nums = QuestionLink.extractNumbers(q.q);
    if (!nums.length || nums.length > 14 || top1.fields.some(f => f.type === "date")) continue;
    const ansOpt = QuestionLink.parseOption(q.options[q.answer]);
    if (!ansOpt) continue;
    const sels = top1.fields.filter(f => f.type === "sel");
    const fl = top1.fields.filter(f => !f.type || f.type === "pct" || f.type === "num");
    const li = top1.fields.filter(f => f.type === "list");
    const req = fl.filter(f => !f.opt);
    if (req.length > nums.length || req.length > 6 || li.length > 1) continue;
    let combos = [{}];
    for (const f of sels) combos = combos.flatMap(c => f.options.map(o => ({ ...c, [f.k]: o[0] }))).slice(0, 12);
    let runs = 0, hit = null;
    const qt0 = Date.now();
    outer: for (const a of assign(req.map(f => ({ pct: f.type === "pct" })), nums, 60)) {
      const vals = {};
      req.forEach((f, i) => { vals[f.k] = nums[a[i]].v; });
      if (li.length === 1) {
        const rest = nums.filter((_, j) => !a.includes(j));
        const g = rest.filter(n => n.pct === Boolean(li[0].pct));
        if (!rest.length) continue;
        vals[li[0].k] = (g.length ? g : rest).map(n => n.pct ? n.v * 100 : n.v);
      }
      for (const c of combos) {
        if (++runs > 400 || Date.now() - qt0 > 300) break outer;
        const link = [top1.id, { ...vals, ...c }, 0];
        const filled = QuestionLink.fill(top1, link[1]);
        let r;
        try { r = Calc.run(top1, filled); } catch { continue; }
        if (!r.results || r.errors.length) continue;
        for (let ri = 0; ri < r.results.length; ri++) {
          const x = r.results[ri];
          if (x.text != null || !Number.isFinite(x.v) || x.v === 0 || Boolean(x.pct) !== ansOpt.pct) continue;
          const pick = QuestionLink.matchOption(x.v, x.pct, q.options);
          if (pick !== q.answer) continue;
          const candVal = x.pct ? x.v : x.v;
          if (nums.some(n => n.pct === Boolean(x.pct) && Math.abs(n.v - candVal) < 1e-9)) continue;
          const finalLink = ri === 0 ? [top1.id, { ...vals, ...c }] : [top1.id, { ...vals, ...c }, ri];
          if (!verifyLink(key, finalLink, env).ok) continue;
          hit = { link: finalLink, label: x.label, value: x.v, pct: Boolean(x.pct), fmtVal: x.pct ? Num.pct(x.v, 4) : Num.fmt(x.v, 4) };
          break outer;
        }
      }
    }
    if (hit) {
      out.push({ key, exam, exams: [...new Set(occ.map(o => o.exam))], topic: q.topic, q: q.q, options: q.options, answer: q.answer, answerText: q.options[q.answer], explain: q.explain, ...hit });
    }
  }
  fs.mkdirSync(path.dirname(AUTO_FILE), { recursive: true });
  fs.writeFileSync(AUTO_FILE, JSON.stringify(out, null, 2), "utf8");
  console.log(`Đã quét ${tested} câu chưa xét → gợi ý ${out.length} câu (top1, không law-*) tại ${path.relative(ROOT, AUTO_FILE)} (${((Date.now() - t0) / 1000).toFixed(1)}s).`);
}

function cmdNext(env, args) {
  const code = args[0];
  const nIdx = args.indexOf("--n");
  const limit = nIdx >= 0 ? Number(args[nIdx + 1]) || 50 : 50;
  if (!code || !env.banks[code]) { console.error("Thiếu hoặc sai mã đề. Ví dụ: --next QLQ --n 50"); process.exit(2); }
  const links = loadLinks(), skip = loadSkip(), rank = buildRanker(env.Calc);
  const seen = new Set(), items = [];
  for (const q of env.banks[code].bank) {
    const k = env.qHash(q);
    if (seen.has(k) || links[k] || skip[k] || !isCalcLike(q)) continue;
    seen.add(k);
    items.push({ k, q });
    if (items.length >= limit) break;
  }
  console.log(`=== ${code}: ${items.length} câu chưa xét ===`);
  for (const { k, q } of items) {
    const top5 = rank(q.q).slice(0, 5).map(([, s]) => `${s.id}(${s.fields.map(f => f.k + (f.type ? ":" + f.type : "") + (f.opt ? "?" : "")).join(",")})`);
    console.log(`\n[${k}] ${q.q.replace(/\s+/g, " ").trim()}`);
    console.log(`  PA: ${q.options.map((o, i) => `${i === q.answer ? "*" : ""}${i}:${o}`).join(" | ")}`);
    console.log(`  Gợi ý: ${top5.join(" ; ")}`);
  }
}

function cmdApply(env, file) {
  if (!file || !fs.existsSync(file)) { console.error("Thiếu file JSON hợp lệ cho --apply"); process.exit(2); }
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const entries = Array.isArray(raw) ? raw.map(x => [x.key, x.link]) : Object.entries(raw);
  const links = loadLinks(), skip = loadSkip();
  let okCount = 0, failCount = 0;
  for (const [k, link] of entries) {
    if (skip[k]) { console.log(`TRƯỢT ${k}: đang có trong calc-links-skip.json`); failCount++; continue; }
    const r = verifyLink(k, link, env);
    if (r.ok) { links[k] = link; okCount++; }
    else { console.log(`TRƯỢT ${k} [${link?.[0]}]: ${r.reason}`); failCount++; }
  }
  saveLinks(links);
  console.log(`Đã ghi ${okCount} câu đạt, trượt ${failCount} câu → study/data/calc-links.js (tổng ${Object.keys(links).length}).`);
  if (failCount && !okCount) process.exit(1);
}

function cmdReview(env, code) {
  if (!code || !env.banks[code]) { console.error("Thiếu hoặc sai mã đề. Ví dụ: --review QLQ"); process.exit(2); }
  const links = loadLinks(), seen = new Set();
  let count = 0;
  for (const q of env.banks[code].bank) {
    const k = env.qHash(q);
    if (seen.has(k) || !links[k]) continue;
    seen.add(k);
    const link = links[k], solved = env.QuestionLink.solve(link);
    const lbl = solved.result?.label || link[2] || "0";
    const val = Number.isFinite(solved.value) ? (solved.pct ? env.Num.pct(solved.value, 4) : env.Num.fmt(solved.value, 4)) : "ERR";
    console.log(`${q.q.replace(/\s+/g, " ").trim()}`);
    console.log(`  ${link[0]} → ${lbl} = ${val}   [${k}] (đề: ${q.options[q.answer]})`);
    count++;
  }
  console.log(`Tổng ${code}: ${count} câu đã ghép.`);
}

const args = process.argv.slice(2);
const env = loadContext();
if (!args.length || args[0] === "--check") cmdCheck(env);
else if (args[0] === "--auto") cmdAuto(env);
else if (args[0] === "--next") cmdNext(env, args.slice(1));
else if (args[0] === "--apply") cmdApply(env, args[1]);
else if (args[0] === "--review") cmdReview(env, args[1]);
else { console.error("Cách dùng: node scripts/study-calc-links.js [--check | --auto | --next <MA_DE> [--n 50] | --apply <file.json> | --review <MA_DE>]"); process.exit(2); }
