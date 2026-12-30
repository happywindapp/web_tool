// Run: node --test src/diagram-editor/tests/editor-session-ui.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

// A page with just enough DOM: elements appear when asked for, focus and insertText work on the focused one.
function page(files, names, extra = {}) {
  const els = new Map(), log = [];
  const doc = { hidden: false, activeElement: null, addEventListener() {}, querySelectorAll: () => [], createElement: () => make(""),
    execCommand(_, __, text) { const e = doc.activeElement; if (!e) return false; e.value = e.value.slice(0, e.selectionStart) + text + e.value.slice(e.selectionEnd); return true; } };
  function make(id) {
    const on = {}, cls = new Set();
    return { id, value: "", textContent: "", innerHTML: "", hidden: false, readOnly: false, open: false, dataset: {}, style: {}, selectionStart: 0, selectionEnd: 0, kids: [], focusable: true,
      classList: { toggle: (c, v) => v ? cls.add(c) : cls.delete(c), add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) },
      focus() { if (this.focusable) doc.activeElement = this; }, setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
      setAttribute() {}, addEventListener: (t, f) => { on[t] = f; }, fire: (t, e) => on[t]?.(e), querySelectorAll: () => [],
      replaceChildren(...k) { this.kids = k; }, append() {}, appendChild(k) { this.kids.push(k); return k; }, showModal() { this.open = true; }, close() { this.open = false; }, click() { log.push("click " + id); } };
  }
  const $ = id => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  const T = (s, a) => String(s).replace(/\{(\w+)\}/g, (_, k) => a?.[k] ?? "");
  const timers = [];
  const ctx = vm.createContext({ $, T, document: doc, log, console, TextEncoder, TextDecoder, Uint8Array, performance, setInterval: () => 0, clearInterval() {}, setTimeout: f => timers.push(f), clearTimeout() {}, renderSeq: 0, heldUntil: 0, fitNext: false, fileName: "",
    flash: (m, k) => log.push("flash " + m), holdFlash: (m, k) => log.push("hold " + m), report: (m, k) => log.push("report " + m), paint() {}, syncScroll() {}, currentSvg: () => null,
    I18n: { lang: "vi", onChange() {} }, PanZoom: { getState: () => ({ x: 0, y: 0, s: 1 }), setPos() {}, center() {} }, ...extra });
  vm.runInContext(files.map(read).join("\n;\n") + "\n;Object.assign(globalThis, { " + names + " });", ctx);
  return { ctx, $, log, doc, timers };
}
const LINK = ["../data-workbench/js/diff/myers-sequence-diff.js", "js/core/markdown-fence-extractor.js", "js/core/linked-file-pure.js", "js/ui/linked-file-session.js"];
const tick = () => new Promise(r => setImmediate(r));

test("replacing the source writes #src even when it cannot take the focus, and never another box", () => {
  const { ctx, $, doc } = page(["js/ui/engine-session.js"], "replaceSourceKeepUndo");
  $("src").value = "old"; $("cfg").value = "{}";
  ctx.replaceSourceKeepUndo("new");
  assert.equal($("src").value, "new");
  $("cfg").focus(); $("src").focusable = false;
  ctx.replaceSourceKeepUndo("third");
  assert.deepEqual([$("src").value, $("cfg").value, doc.activeElement.id], ["third", "{}", "cfg"]);
});

test("the fix button does not overwrite a source that changed after the error", async () => {
  const drawn = [], engine = { id: "mermaid", lib: "x", ready: async () => {}, render: async code => { drawn.push(code); if (code === "bad") throw new Error("boom"); return { svg: "", type: "t" }; } };
  const { ctx, $, log } = page(["js/ui/engine-session.js", "js/ui/render-pipeline.js"], "applyAutoFix, render", {
    engine, store: {}, readConfig: () => ({}), DraftStore: { save: () => "" }, VersionHistory: { add() {} }, mermaid: { parse: async () => true },
    MermaidFix: { run: code => ({ code: "good", fixes: code === "bad" ? [{ line: 1, col: 1, msg: "m" }] : [] }) },
    SvgSanitizer: { clean: () => ({ viewBox: { baseVal: null }, style: {} }) } });
  $("src").value = "bad";
  await ctx.render();
  assert.equal($("btnAutoFix").hidden, false);
  $("src").value = "typed since";
  ctx.applyAutoFix(); await tick();
  assert.equal($("src").value, "typed since");
  assert.equal(drawn.at(-1), "typed since");
  assert.ok(log.some(l => /Mã đã đổi/.test(l)));
  $("src").value = "bad"; await ctx.render(); ctx.applyAutoFix();
  assert.equal($("src").value, "good");
});

test("the editor unlocks once the library that failed loads", async () => {
  let ok = false;
  const engine = { id: "d2", lib: "x", ready: async () => { if (!ok) throw new Error("d2.js"); }, render: async () => ({ svg: "", type: "t" }) };
  const { ctx, $ } = page(["js/ui/engine-session.js", "js/ui/render-pipeline.js"], "render", { engine, store: {}, readConfig: () => ({}), DraftStore: { save: () => "" }, VersionHistory: { add() {} }, SvgSanitizer: { clean: () => ({ viewBox: {}, style: {} }) } });
  $("src").value = "a -> b";
  await ctx.render();
  assert.deepEqual([$("src").readOnly, $("cfg").readOnly], [true, true]);
  ok = true; await ctx.render();
  assert.deepEqual([$("src").readOnly, $("cfg").readOnly], [false, false]);
});

function disk(text) {
  const f = { text, mtime: 1, gate: null, writes: 0 };
  f.handle = { name: "a.mmd", async getFile() { if (f.gate) await f.gate; const b = new TextEncoder().encode(f.text); return { name: "a.mmd", type: "", size: b.length, lastModified: f.mtime, arrayBuffer: async () => b.buffer }; },
    async createWritable() { let d; return { async write(x) { d = x; }, async close() { f.text = new TextDecoder().decode(d); f.mtime++; f.writes++; } }; } };
  return f;
}
async function linked(text) {
  const keep = {}, E = { mermaid: { id: "mermaid", accept: ".mmd", ext: ".mmd" } };
  const p = page([...LINK], "LinkedFile", { engine: E.mermaid, ENGINES: E, store: {}, EngineStore: { of: () => ({ set: (k, v) => { keep[k] = v; }, get: () => null }) }, VersionHistory: { add() {} }, saveDraft() {}, render: async () => {}, switchEngine() {} });
  p.ctx.setState = s => { p.$("src").value = s.code; };
  p.ctx.replaceSourceKeepUndo = t => { p.$("src").value = t; };
  p.file = disk(text);
  await p.ctx.LinkedFile.openHandle(p.file.handle);
  return p;
}

test("linked file: a save during a poll waits and is written, not dropped", async () => {
  const p = await linked("graph LR\n  A --> B\n");
  let open; p.file.gate = new Promise(r => { open = r; });
  p.file.mtime = 5;
  const poll = p.ctx.LinkedFile.pollOnce();
  p.$("src").value = "graph LR\n  A --> C\n";
  const save = p.ctx.LinkedFile.save();
  open(); p.file.gate = null;
  await poll;
  assert.equal(await save, true);
  assert.equal(p.file.text, "graph LR\n  A --> C\n");
  assert.equal(p.ctx.LinkedFile.isDirty(), false);
});

test("linked file: one change on disk warns once, the next change warns again", async () => {
  const p = await linked("graph LR\n  A --> B\n"), held = () => p.log.filter(l => l.startsWith("hold ")).length;
  p.$("src").value = "mine";
  p.file.text = "theirs"; p.file.mtime = 9;
  for (let i = 0; i < 4; i++) await p.ctx.LinkedFile.pollOnce();
  assert.equal(held(), 1);
  assert.equal(p.$("src").value, "mine");
  p.file.text = "theirs again"; p.file.mtime = 10;
  for (let i = 0; i < 3; i++) await p.ctx.LinkedFile.pollOnce();
  assert.equal(held(), 2);
});

function comparePage() {
  const vendor = fs.readFileSync(path.join(root, "../../tools/vendor/dbml-parse-11.0.0.min.js"), "utf8"), diffs = [], saved = [];
  const p = page([], "log", {});
  vm.runInContext(vendor + "\n;" + ["sql-token-stream-pure", "sql-ddl-tokenizer-pure", "sql-ddl-column-parser-pure", "sql-ddl-script-parser-pure", "sql-ddl-to-dbml-pure", "schema-type-normalize-pure", "sql-schema-read-pure", "schema-diff-pure", "schema-alter-script-pure"].map(f => read("../one-editor/js/core/" + f + ".js")).join("\n;\n") + "\n;" +
    ["js/core/source-highlighter.js", "js/core/dbml-ast-to-schema-pure.js", "js/core/alter-type-map-pure.js", "js/core/alter-script-wrap-pure.js", "js/ui/schema-compare-view.js"].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { SchemaCompareView, DbmlParse });", p.ctx);
  const parse = code => { const file = p.ctx.DbmlParse.DEFAULT_ENTRY, l = new p.ctx.DbmlParse.MemoryProjectLayout(); l.setSource(file, code); const r = new p.ctx.DbmlParse.Compiler(l).interpretFile(file); if (r.getErrors().length) throw new Error("syntax"); return r.getValue(); };
  Object.assign(p.ctx, { engine: { id: "dbml" }, store: { get: () => saved }, VersionHistory: { list: () => [] }, render: async () => {}, DbmlEngine: { ready: async () => {}, parse, setDiff: d => diffs.push(d) } });
  p.ctx.SchemaCompareView.bind();
  p.$("diffBar").hidden = p.$("diffAlterBox").hidden = p.$("diffPanel").hidden = true;
  return { ...p, saved, diffs };
}

test("compare: the ALTER script follows the open source, and is empty while the source has an error", async () => {
  const p = comparePage(), view = p.ctx.SchemaCompareView, out = () => p.$("diffAlterOut").value;
  p.$("src").value = "Table a { id int [pk]\n  x int }";
  assert.equal(await view.runCompare("Table a { id int [pk] }", "dbml"), true);
  p.$("diffAlterBtn").onclick();
  assert.match(out(), /ADD COLUMN x/);
  p.$("src").value = "Table a { id int [pk]\n  y int }";
  p.$("src").fire("input");
  assert.equal(out(), "");
  p.timers.at(-1)();
  assert.match(out(), /ADD COLUMN y/);
  assert.doesNotMatch(out(), /ADD COLUMN x/);
  view.refresh("Table a { id int [");
  assert.equal(out(), "");
  assert.match(p.$("diffSummary").textContent, /đang lỗi/);
  view.refresh("Table a { id int [pk]\n  z int }");
  assert.match(out(), /ADD COLUMN z/);
});

test("compare: swapping the sides swaps the script", async () => {
  const p = comparePage();
  p.$("src").value = "Table a { id int [pk]\n  x int }";
  await p.ctx.SchemaCompareView.runCompare("Table a { id int [pk] }", "dbml");
  p.$("diffAlterBtn").onclick(); p.$("diffFlipBtn").onclick();
  assert.match(p.$("diffAlterOut").value, /-- .*DROP COLUMN x/);
});

test("compare: a saved copy opens by its text and its name is escaped", () => {
  const p = comparePage();
  p.saved.push({ name: '<img src=x onerror="a()">', t: 1, payload: { text: "Table old { id int }" } });
  const tabs = [{ dataset: { diffsrc: "saved" }, classList: { toggle() {} } }];
  p.$("diffDlg").querySelectorAll = () => tabs;
  p.ctx.SchemaCompareView.bind();
  tabs[0].onclick();
  const list = p.$("diffPickList");
  assert.ok(!/<img|onerror="/.test(list.innerHTML), list.innerHTML);
  list.onclick({ target: { closest: () => ({ dataset: { savedIdx: "0" } }) } });
  assert.equal(p.$("diffPaste").value, "Table old { id int }");
});

test("interactive HTML viewer: clicks look under the pointer, not at the event target", () => {
  const src = read("js/core/interactive-html-viewer.js"), click = src.slice(src.indexOf('viewEl.addEventListener("click"'), src.indexOf('viewEl.addEventListener("click"') + 900);
  assert.match(src, /elementsFromPoint/);
  assert.match(click, /under\(e, "g\.node"\)/);
  assert.ok(!/e\.target\.closest\("g\./.test(src));
});

test("linked file: a conflict found after leaving the tab brings the tab and its text back", async () => {
  const p = await linked("graph LR\n  A --> B\n"), mermaid = p.ctx.engine;
  let open; p.file.gate = new Promise(r => { open = r; });
  p.$("src").value = "mine";
  p.file.text = "theirs"; p.file.mtime = 9;
  p.ctx.switchEngine = id => { p.ctx.engine = id === "mermaid" ? mermaid : { id, ext: ".d2" }; p.$("src").value = "text of " + id; };
  p.ctx.LinkedFile.bind();
  const save = p.ctx.LinkedFile.save();
  p.ctx.switchEngine("d2");
  open(); p.file.gate = null;
  assert.equal(await save, false);
  assert.deepEqual([p.ctx.engine.id, p.$("src").value, p.$("fileConflictDlg").open], ["mermaid", "mine", true]);
  p.$("fcBtnOverwrite").onclick();
  for (let i = 0; i < 20 && !p.file.writes; i++) await tick();
  assert.equal(p.file.text, "mine");
});
