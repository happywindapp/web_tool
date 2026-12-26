#!/usr/bin/env node
// Smoke check of a real .fin folder (read-only): messages by MT and by catalog type, unknown types, issues by ruleId; never prints field values, never writes files.
// Usage: node scripts/fin-corpus-smoke-check.js <dir> [--where] [--profile=bond|carbon|ccp]
//   --where: up to 3 "file:line:col" per ruleId · tab per message = VSD BIC in block 1/2, else the file's / folder's majority, else --profile.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS = path.join(__dirname, "..", "src", "fin-message-workbench", "js");
const CATALOG = fs.readdirSync(path.join(JS, "catalog")).filter(f => f.endsWith("-catalog-data.js")).sort();
const CALENDAR = [
  "lunar-solar-conversion-ho-ngoc-duc.js",
  "vietnam-solar-lunar-holidays.js",
  "trading-days-vn.js",
].map(f => "../../vietnamese-lunar-calendar/js/calendar/" + f);
const FILES = [
  ...["vietnamese-telex-codec.js", "fin-file-splitter.js", "fin-field-tokenizer.js", "fin-sequence-tree.js", "fin-user-header-trailer-check.js", "fin-block-parser.js"].map(f => "parser/" + f),
  ...["swift-field-formats-data.js", "profile-registry.js", "profile-dialects-data.js", ...CATALOG].map(f => "catalog/" + f),
  ...CALENDAR,
  ...["message-type-identifier.js", "swift-value-format-check.js", "spec-deviation-detectors.js", "cross-field-business-rules.js", "fin-message-validator.js", "reply-field-mapping.js", "cross-message-value-check.js"].map(f => "model/" + f),
].map(f => path.join(JS, f));
const ctx = vm.createContext({});
vm.runInContext(FILES.map(f => fs.readFileSync(f, "utf8")).join("\n;\n") + "\n;Object.assign(globalThis, { FinBlocks, FinCatalog, FinIdentify, FinValidate, FinValueCheck });", ctx);

const CATEGORY = [[/^fin\.(b\d|block|stray|ack|nak|double-brace|subfield)/, "block"], [/^fin\.(text-before-tag|bad-tag-line|blank-line|qual|empty-field)/, "field"],
  [/^fin\.seq/, "tree"], [/^(telex\.|fin\.(raw-unicode|nfd|mojibake))/, "telex"], [/^fin\./, "text"]];
const categoryOf = id => (CATEGORY.find(([re]) => re.test(id)) || [null, "other"])[1];

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.fin(\.|$)/i.test(e.name)) out.push(p);
  }
  return out;
}

function bump(map, key, by = 1) { map.set(key, (map.get(key) || 0) + by); }

function majority(list) {
  const n = new Map();
  for (const x of list) if (x) bump(n, x);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

function main() {
  const dir = process.argv[2];
  const where = process.argv.includes("--where");
  if (!dir || !fs.existsSync(dir)) {
    console.error("Usage: node scripts/fin-corpus-smoke-check.js <dir> [--where] [--profile=bond|carbon|ccp]");
    process.exit(2);
  }
  const files = walk(dir, []);
  const forced = (process.argv.find(a => a.startsWith("--profile=")) || "").slice(10);
  if (forced && !ctx.FinCatalog.profile(forced)) { console.error("Unknown --profile=" + forced + " (bond|carbon|ccp)"); process.exit(2); }
  const peek = f => { try { return ctx.FinBlocks.parse(fs.readFileSync(f, "utf8")).messages.map(m => ctx.FinIdentify.profileByBic(m)); } catch { return []; } };
  const folderProfile = forced || majority(files.flatMap(peek)) || "bond";
  const byType = new Map(), byProfile = new Map(), unknownHeads = new Map(), unsampled = new Map();
  let unknown = 0;
  const byMt = new Map(), byRule = new Map(), filesByRule = new Map(), samples = new Map(), byCat = new Map(), eol = new Map();
  let messages = 0, acks = 0, naks = 0, badUtf8 = 0, cleanFiles = 0, crashes = 0;
  for (const file of files) {
    const buf = fs.readFileSync(file);
    const text = buf.toString("utf8");
    if (text.includes(String.fromCharCode(0xFFFD))) badUtf8++;
    let res, checked;
    try {
      res = ctx.FinBlocks.parse(text);
      const fileProfile = majority(res.messages.map(m => ctx.FinIdentify.profileByBic(m))) || folderProfile;
      checked = res.messages.map(m => {
        const echo = m.kind === "ack" && m.ack.echoIndex >= 0 ? res.messages[m.ack.echoIndex] : null;
        return ctx.FinValidate.check(m, ctx.FinIdentify.profileByBic(echo || m) || fileProfile);
      });
      ctx.FinValueCheck.apply(res.messages, checked);
    } catch (e) { crashes++; console.error("CRASH", path.relative(dir, file), e.message); continue; }
    bump(eol, res.eol);
    const all = checked.reduce((acc, c) => acc.concat(c.issues), res.issues);
    if (!all.length) cleanFiles++;
    const seen = new Set();
    for (const x of all) {
      const key = `${x.level} ${x.ruleId}`;
      bump(byRule, key);
      bump(byCat, `${x.level} ${categoryOf(x.ruleId)}`);
      if (!seen.has(key)) { seen.add(key); bump(filesByRule, key); }
      const list = samples.get(key) || [];
      if (list.length < 3) list.push(`${path.relative(dir, file)}:${x.line}:${x.col}`);
      samples.set(key, list);
    }
    res.messages.forEach((m, k) => {
      const id = checked[k].identity;
      bump(byProfile, id.profile);
      if (id.type) { bump(byType, id.type.id); if (!id.type.sampled) bump(unsampled, id.type.id); } else { unknown++; bump(unknownHeads, id.head + (id.sub ? "." + id.sub : "")); }
    });
    for (const m of res.messages) {
      messages++;
      if (m.kind === "ack") { if (m.ack.status === "NAK") naks++; else acks++; continue; }
      const sub = m.b2 && m.b2.mt === "598" ? (m.fields.find(f => f.tag === "12") || { value: "" }).value.trim() : "";
      bump(byMt, (m.b2 ? m.b2.io + m.b2.mt : "?") + (sub ? "." + (/^\d{3}$/.test(sub) ? sub : "?") : ""));
    }
  }
  const sorted = map => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  console.log(`Folder: ${dir}`);
  console.log(`Files: ${files.length} · messages: ${messages} (ACK ${acks}, NAK ${naks}) · files without issue: ${cleanFiles} · invalid UTF-8 files: ${badUtf8} · crashes: ${crashes}`);
  console.log(`EOL: ${sorted(eol).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  console.log(`By MT (block 2 I/O + MT [+ 598 sub-code]): ${sorted(byMt).map(([k, n]) => `${k}=${n}`).join(", ")}`);
  console.log(`Tab per message: ${sorted(byProfile).map(([k, n]) => `${k} ${n}`).join(", ")} (folder default ${folderProfile})`);
  console.log(`Unknown type (Không rõ loại): ${unknown}${unknown ? " — " + sorted(unknownHeads).map(([k, n]) => `${k}=${n}`).join(", ") : ""}`);
  console.log(`By type: ${sorted(byType).map(([k, n]) => `${k}=${n}`).join(", ")}`);
  if (unsampled.size) console.log(`Types flagged "chưa đối chiếu mẫu thật" but present here: ${sorted(unsampled).map(([k, n]) => `${k}=${n}`).join(", ")}`);
  console.log("Issues by category:", sorted(byCat).map(([k, n]) => `${k}=${n}`).join(", ") || "none");
  console.log("Issues by ruleId (count · files):");
  for (const [k, n] of sorted(byRule)) {
    console.log(`  ${k.padEnd(32)} ${String(n).padStart(6)} · ${filesByRule.get(k)}`);
    if (where) console.log(`      ${samples.get(k).join("  ")}`);
  }
  if (crashes) process.exitCode = 1;
}

main();
