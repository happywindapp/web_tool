// Every Vietnamese UI string (markup text/title/placeholder, "…" literals and T() keys in js/ui + sample names) and every parser/model issue msg must have English with the same {placeholders}.
// Run: node --test src/fin-message-workbench/tests/i18n-coverage.test.js   (LIST=1 prints the missing keys as JSON)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const list = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith(".js")).map(f => `${dir}/${f}`);

const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const KEEP = new Set(["Phan Ngọc Minh Quân"]);

const ctx = vm.createContext({ localStorage: { getItem: () => "en" } });
vm.runInContext([read("../data-workbench/js/core/i18n-ui-language-vi-en.js"), read("../data-workbench/js/i18n/en-shared-theme-sessions-filters.js"), ...list("js/i18n").map(read)].join("\n;\n") + "\n;globalThis.I = I18n;", ctx);

function jsKeys() {
  const keys = new Map();
  for (const f of [...list("js/ui"), "js/samples/demo-sample-registry.js"]) read(f).split("\n").forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    for (const m of line.matchAll(/(\bT\(\s*)?"((?:[^"\\]|\\.)*)"/g)) if (m[1] || VI.test(m[2])) keys.set(JSON.parse(`"${m[2]}"`), `${f}:${i + 1}`);
    const code = line.replace(/\bT\(\s*"(?:[^"\\]|\\.)*"/g, "T(");
    for (const tpl of code.matchAll(/`[^`]*`/g)) assert.ok(!VI.test(tpl[0]), `${f}:${i + 1} Vietnamese inside a template literal cannot be translated — use T("… {x} …", { x })`);
  });
  return keys;
}

function markupKeys() {
  const keys = new Map(), html = read("fin-message-workbench.template.html");
  const decode = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  for (const m of html.matchAll(/>([^<>]+)</g)) if (VI.test(m[1])) keys.set(decode(m[1].trim()), "template");
  for (const m of html.matchAll(/\b(?:title|placeholder)="([^"]*)"/g)) if (VI.test(m[1])) keys.set(decode(m[1]), "template");
  return keys;
}

// msg argument right after a ruleId ("fin.*", "telex.*", "ccp.*"…) in js/parser/* and js/model/*, plus the spec-deviation message keys (msgKey) of the validator.
function parserKeys() {
  const keys = new Map();
  for (const f of [...list("js/parser"), ...list("js/model")]) {
    const src = read(f);
    for (const m of src.matchAll(/"([a-z]+\.[a-z0-9-]+)",\s*"((?:[^"\\]|\\.)*)"/g)) keys.set(JSON.parse(`"${m[2]}"`), `${f} ${m[1]}`);
    for (const line of src.split("\n").filter(l => /\bmsgKey\s*=/.test(l))) for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) if (VI.test(m[1])) keys.set(JSON.parse(`"${m[1]}"`), `${f} msgKey`);
  }
  return keys;
}

const allKeys = () => [...jsKeys(), ...markupKeys(), ...parserKeys()].filter(([k]) => !KEEP.has(k));
const names = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort().join(",");

test("i18n: every Vietnamese UI string and parser issue has an English translation", () => {
  const missing = allKeys().filter(([k]) => VI.test(k) && ctx.I.t(k) === k);
  if (process.env.LIST) console.log(JSON.stringify(Object.fromEntries(missing), null, 1));
  assert.equal(missing.length, 0, "Missing English for:\n" + missing.map(([k, at]) => `  ${at}  ${k}`).join("\n"));
});

test("i18n: parser issue keys are found (guards the extraction regex)", () => {
  assert.ok(parserKeys().size >= 40, `only ${parserKeys().size} parser messages found`);
});

test("i18n: placeholders match between Vietnamese and English", () => {
  for (const [k] of allKeys()) {
    const en = ctx.I.t(k);
    if (en !== k) assert.equal(names(en), names(k), `placeholders differ: ${k} → ${en}`);
  }
});
