// Run: node --test src/home-page/tests/home-cards-and-i18n.test.js — every card has data, every file and sample exists, every shown string has English.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROOT, read, template, included, load } = require("./load-home-modules.js");
const { demoKeys } = require("./tool-link-targets.js");

const I18N = "../data-workbench/js/core/i18n-ui-language-vi-en.js";
const { TOOL_CARDS, NET_LABELS } = load(["js/data/tool-cards.js"], ["TOOL_CARDS", "NET_LABELS"]);
const { I18n, HOME_EN } = load([I18N, ...included.filter(f => /\/i18n\/en-/.test(f))], ["I18n", "HOME_EN"]);
const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const KEEP = new Set(["Phan Ngọc Minh Quân"]);

test("cards, their data and the tool files are the same set", () => {
  const cards = [...template.matchAll(/class="card" href="tools\/([\w-]+)\.html"/g)].map(m => m[1]);
  assert.deepEqual([...cards].sort(), Object.keys(TOOL_CARDS).sort());
  for (const [id, c] of Object.entries(TOOL_CARDS)) {
    assert.ok(fs.existsSync(path.join(ROOT, "../../tools", id + ".html")), id);
    assert.ok(["fin", "dev", "util"].includes(c.cat) && NET_LABELS[c.net], id);
    assert.ok(!c.since || /^\d{4}-\d\d-\d\d$/.test(c.since), id);
    assert.ok(demoKeys(id).includes(c.demo), `${id}?demo=${c.demo}`);
  }
});

test("every Vietnamese string of the markup has an English entry", () => {
  const html = template.replace(/<(script|style)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const texts = [...template.replace(/<(script|style)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, "").matchAll(/>([^<>]+)</g)].map(m => m[1].trim().replace(/&amp;/g, "&"));
  const attrs = [...html.matchAll(/\b(?:title|placeholder)="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set([...texts, ...attrs])].filter(s => VI.test(s) && !KEEP.has(s) && !I18n.has(s)), []);
});

test("every Vietnamese string of the page's scripts has an English entry with the same {names}", () => {
  const own = included.filter(f => f.startsWith("js/") && !f.includes("/i18n/") && !/feature-list/.test(f)), missing = [];
  for (const f of own) read(f).split("\n").forEach((line, i) => {
    if (/^\s*\/\//.test(line)) return;
    for (const m of line.matchAll(/(\bT\(\s*)?"((?:[^"\\]|\\.)*)"/g)) {
      const vi = Function(`return "${m[2]}"`)();
      if ((m[1] || VI.test(vi)) && !I18n.has(vi)) missing.push(`${f}:${i + 1} ${vi}`);
    }
  });
  assert.deepEqual(missing, []);
  const names = s => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.entries(HOME_EN).filter(([vi, en]) => names(vi) !== names(en)), []);
});

test("the page keeps its closed content security policy", () => {
  assert.match(template, /default-src 'none'.*connect-src https:\/\/quan111\.goatcounter\.com;/);
  assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)=/.test(template));
});
