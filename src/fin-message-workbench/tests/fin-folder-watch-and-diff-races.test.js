// Regression tests with a fake folder: what happens on the NEXT scan, and when the user types or changes tab WHILE a folder is being read.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const M = require("./load-fin-workbench-modules.js");

const UI = path.join(__dirname, "..", "js", "ui");
const FILES = ["folder-file-reader.js", "folder-open-and-rescan.js", "folder-watch.js", "folder-diff-panel.js"];
const plain = x => JSON.parse(JSON.stringify(x));
const OK = "{1:F01AAAABBBBAXXX0000000001}{2:I518CCCCDDDDXXXXN}{4:\n:16R:GENL\n:20C::SEME//REF1\n:16S:GENL\n-}";
const parse = text => text.split("\n").map((raw, i) => ({ raw, kind: raw.includes("NAK") ? "ack" : "mt", ack: { status: raw.includes("NAK") ? "NAK" : "" }, pos: { line: i + 1 } })).filter(m => m.raw.startsWith("M:"));

// Files: { name: text | Error }; mtime 1 ⇒ settled long ago.
function folder(files, name = "d") {
  const d = {
    name, files, mtime: {}, onRead: null, hold: null,
    entries: async function* () {
      for (const n of Object.keys(d.files).sort()) yield [n, { kind: "file", name: n, getFile: async () => {
        if (d.onRead) { const f = d.onRead; d.onRead = null; f(); }
        await d.hold;
        const t = d.files[n];
        if (t instanceof Error) throw t;
        return { size: t.length, lastModified: d.mtime[n] || 1, arrayBuffer: async () => Buffer.from(t) };
      } }];
    },
  };
  return d;
}

function setup() {
  const els = {}, S = { els, tab: "bond", text: "", loads: 0, notes: [], confirms: 0, answer: true, masked: false, csv: null };
  const ctx = vm.createContext({
    Buffer, performance, clearTimeout, S, Date: { now: () => Date.now() },
    setTimeout: (f, ms) => (ms ? setTimeout(f, ms).unref() : setImmediate(f)),
    window: { showDirectoryPicker() {} },
    document: { title: "Tool", createElement: () => ({}), addEventListener() {} },
    $: id => (id === "maskShare" ? { checked: S.masked } : els[id] || null),
    Dom: { debounce: fn => { S.debounced = (S.debounced || 0) + 1; return fn; }, esc: String, download: t => { S.csv = t; } },
    I18n: { num: String, onChange() {}, lang: "vi" },
    T: (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k]),
    FinTabs: { label: t => t },
    FinStore: { get: (_, d) => d, set: () => true },
    FinInput: { decodeUtf8: b => Buffer.from(b).toString("utf8"), join: fs => fs.map(f => `// ${f.name}\n${f.text}\n`).join("") },
    FinRows: { csv: (h, b) => [h, ...b].map(r => r.join(";")).join("\n") },
    FinLink: { scrub: v => String(v).replaceAll("MYBICXXX", "VSDDEMXX"), maskPair: (a, b) => ({ a, b }) },
    FinApp: { note: (m, c) => S.notes.push([m, c]) },
    FinZip: M.FinZip, FinSetDiff: M.FinSetDiff, FinDiff: M.FinDiff,
    confirm: () => { S.confirms++; return S.answer; },
  });
  vm.runInContext(FILES.map(f => fs.readFileSync(path.join(UI, f), "utf8")).join("\n;\n") + "\n;globalThis.X = { FinFolder, FinFolderWatch, FinFolderDiffPanel };", ctx);
  const { FinFolder, FinFolderWatch, FinFolderDiffPanel } = ctx.X;
  const note = (m, c) => S.notes.push([m, c]);
  const state = () => { const messages = parse(S.text); return { text: S.text, result: { messages }, rows: messages.map(m => ({ e: m.raw.includes("ERR") ? 1 : 0 })) }; };
  FinFolder.init({ tab: () => S.tab, note, tooBig: "", onFolder: (text, o) => { S.tab = o.tab; S.text = text; S.keep = o.keep; S.loads++; return true; } });
  FinFolderWatch.init({ tab: () => S.tab, state, note, relist() {} });
  const newRaws = () => [...(FinFolderWatch.getNewSet() || [])].map(i => state().result.messages[i].raw);
  return { S, W: FinFolderWatch, F: FinFolder, P: FinFolderDiffPanel, newRaws, title: () => ctx.document.title };
}

async function watching(files) {
  const x = setup(), d = folder(files);
  await x.F.openHandle(d, { skipRecent: true });
  x.W.start();
  return { ...x, d };
}
const done = x => x.W.stop();

test("a NAK alert stays through later scans until marked seen", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:NAK1";
  await x.W.scanOnce();
  await x.W.scanOnce();
  assert.equal(x.W.state().alertCount, 1);
  x.d.files["c.fin"] = "M:2";
  await x.W.scanOnce();
  assert.equal(x.W.state().alertCount, 1);
  x.d.files["d.fin"] = "M:NAK2";
  await x.W.scanOnce();
  assert.equal(x.W.state().alertCount, 2);
  assert.match(x.title(), /^\(2\) /);
  x.W.markSeen();
  await x.W.scanOnce();
  assert.equal(x.W.state().alertCount, 0);
  assert.equal(x.title(), "Tool");
  done(x);
});

test("marking seen does not drop an error still waiting for its file to settle", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:ERR";
  x.d.mtime["b.fin"] = Date.now() + 60000;
  await x.W.scanOnce();
  assert.deepEqual([x.W.state().alertCount, x.W.state().deferredCount], [0, 1]);
  x.W.markSeen();
  x.d.mtime["b.fin"] = 2;
  await x.W.scanOnce();
  assert.deepEqual([x.W.state().alertCount, x.W.state().deferredCount, x.W.state().newCount], [1, 0, 0]);
  done(x);
});

test("changing tab while a scan reads leaves the new tab alone, and the change is picked up later", async () => {
  const x = await watching({ "a.fin": "M:1" }), loads = x.S.loads;
  x.d.files["b.fin"] = "M:2";
  x.d.onRead = () => { x.S.tab = "carbon"; x.W.onTabChange("carbon"); };
  await x.W.scanOnce();
  assert.deepEqual([x.S.tab, x.S.loads], ["carbon", loads]);
  x.S.tab = "bond"; x.W.onTabChange("bond");
  await x.W.scanOnce();
  assert.deepEqual(x.newRaws(), ["M:2"]);
  done(x);
});

test("typing while a scan reads keeps the text and pauses the watch", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:2";
  x.d.onRead = () => { x.S.text += "MY EDIT"; };
  await x.W.scanOnce();
  assert.ok(x.S.text.endsWith("MY EDIT"));
  assert.equal(x.W.state().pausedReason, "edit");
  done(x);
});

test("switching the watch off while a scan reads discards that scan", async () => {
  const x = await watching({ "a.fin": "M:1" }), loads = x.S.loads;
  x.d.files["b.fin"] = "M:2";
  x.d.onRead = () => x.W.stop();
  await x.W.scanOnce();
  assert.equal(x.S.loads, loads);
});

test("a manual rescan keeps the right messages marked and still alerts on a NAK", async () => {
  const x = await watching({ "b.fin": "M:1" });
  x.d.files["c.fin"] = "M:2";
  await x.W.scanOnce();
  x.d.files["a.fin"] = "M:NAK";
  await x.F.rescan();
  assert.deepEqual(x.newRaws().sort(), ["M:2", "M:NAK"]);
  assert.equal(x.W.state().alertCount, 1);
  done(x);
});

test("an unreadable file does not force a reload on every scan, and a manual rescan names it", async () => {
  const x = await watching({ "a.fin": "M:1", "z.fin": new Error("locked") }), loads = x.S.loads;
  await x.W.scanOnce();
  await x.W.scanOnce();
  assert.equal(x.S.loads, loads);
  await x.F.rescan();
  assert.match(x.S.notes.at(-1)[0], /z\.fin/);
  assert.equal(x.S.notes.at(-1)[1], "bad");
  done(x);
});

test("a file locked for one scan keeps its messages: no repeat badge or alert, and the lock is announced once", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:NAK";
  await x.W.scanOnce();
  x.W.markSeen();
  x.d.files["b.fin"] = new Error("locked");
  await x.W.scanOnce();
  assert.ok(x.S.text.includes("M:NAK"));
  assert.match(x.S.notes.at(-1)[0], /b\.fin/);
  const n = x.S.notes.length;
  await x.W.scanOnce();
  assert.equal(x.S.notes.length, n);
  x.d.files["b.fin"] = "M:NAK";
  await x.W.scanOnce();
  assert.deepEqual([x.W.state().alertCount, x.W.state().newCount], [0, 0]);
  done(x);
});

test("the title count goes away with the last alerted message", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:NAK";
  await x.W.scanOnce();
  assert.match(x.title(), /^\(1\) /);
  delete x.d.files["b.fin"];
  await x.W.scanOnce();
  assert.equal(x.title(), "Tool");
  done(x);
});

test("a manual rescan that replaces the edited text resumes the watch", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.S.text += "EDIT";
  await x.W.scanOnce();
  assert.equal(x.W.state().pausedReason, "edit");
  x.d.files["b.fin"] = "M:2";
  await x.F.rescan();
  assert.equal(x.W.state().pausedReason, "");
  done(x);
});

test("only a reload that replaces user text asks to keep it for undo", async () => {
  const x = await watching({ "a.fin": "M:1" });
  x.d.files["b.fin"] = "M:2";
  await x.W.scanOnce();
  assert.equal(x.S.keep, false);
  x.S.text += "EDIT";
  await x.W.scanOnce({ force: true });
  assert.equal(x.S.keep, true);
  done(x);
});

test("folder diff: a folder cut at the size question is marked incomplete", async () => {
  const x = setup();
  x.S.answer = false;
  x.P.loadSides("bond", [], []);
  await x.P.openHandle("a", folder(Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`${10000 + i}.fin`, "x"])), "Big"));
  assert.match(x.P.state().failedA[0], /^Big/);
});

test("the size question is asked once per folder; after Huỷ only a manual rescan asks again", async () => {
  for (const answer of [true, false]) {
    const x = setup(), big = Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`${10000 + i}.fin`, `M:${i}`]));
    const d = folder(big);
    x.S.answer = answer;
    await x.F.openHandle(d, { skipRecent: true });
    x.W.start();
    await x.W.scanOnce();
    await x.W.scanOnce();
    assert.equal(x.S.confirms, 1);
    await x.F.rescan();
    assert.equal(x.S.confirms, answer ? 1 : 2);
    x.W.stop();
  }
});

test("folder diff: files land on the tab they were picked for", async () => {
  const x = setup(), d = folder({ "1.fin": OK });
  x.P.loadSides("bond", [], []);
  d.onRead = () => x.P.loadSides("carbon", [], []);
  const res = await x.P.openHandle("a", d);
  assert.equal(res.summary.totalA, 1);
  assert.equal(x.P.state().filesA.length, 0);
});

test("folder diff: the latest pick of a side wins over a slower earlier one, per side", async () => {
  const x = setup(), held = [];
  const zip = name => ({ name, arrayBuffer: () => new Promise(r => held.push(() => r(new ArrayBuffer(0)))) });
  x.P.loadSides("bond", [], []);
  const slow = x.P.openZip("a", zip("slow.zip")), quick = x.P.openZip("a", zip("quick.zip")), other = x.P.openZip("b", zip("other.zip"));
  held[1](); held[2]();
  await Promise.all([quick, other]);
  held[0]();
  await slow;
  assert.deepEqual([x.P.state().nameA, x.P.state().nameB], ["quick.zip", "other.zip"]);
});

test("a slow manual rescan is waited for, not counted as a failed scan", async () => {
  const x = await watching({ "a.fin": "M:1" });
  let release;
  x.d.hold = new Promise(r => { release = r; });
  const manual = x.F.rescan();
  await new Promise(r => setTimeout(r, 5));
  for (let i = 0; i < 4; i++) await x.W.scanOnce();
  assert.deepEqual([x.W.state().enabled, x.W.state().fails], [true, 0]);
  release();
  await manual;
  done(x);
});

test("a NAK in a file whose clock runs ahead is alerted once the message has stayed unchanged for 2s", async t => {
  const x = await watching({ "a.fin": "M:1" }), at = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now: at });
  x.d.files["b.fin"] = "M:NAK";
  x.d.mtime["b.fin"] = at + 300000;
  await x.W.scanOnce();
  await x.W.scanOnce();
  assert.deepEqual([x.W.state().alertCount, x.W.state().deferredCount], [0, 1]);
  t.mock.timers.setTime(at + 15000);
  await x.W.scanOnce();
  assert.deepEqual([x.W.state().alertCount, x.W.state().deferredCount], [1, 0]);
  done(x);
});

test("the title count follows alerts whose file left the folder", async () => {
  const x = await watching({ "a.fin": "M:1" });
  Object.assign(x.d.files, { "b.fin": "M:NAK1", "c.fin": "M:NAK2" });
  await x.W.scanOnce();
  delete x.d.files["b.fin"];
  await x.W.scanOnce();
  assert.equal(x.title(), "(1) Tool");
  done(x);
});

// Minimal mounted panel: only the buttons these tests press.
function mountPanel(x) {
  for (const id of ["fdSwap", "fdClear", "fdIgnoreKeys"]) x.S.els[id] = { value: "", focus() {}, setSelectionRange() {} };
  x.P.mount({ querySelectorAll: () => [], closest: () => null }, "bond", null);
  return x.S.els;
}
const slowFolder = name => { let go; const d = folder({ "1.fin": OK }, name); d.hold = new Promise(r => { go = r; }); return { d, go }; };

test("folder diff: both sides can read at the same time", async () => {
  const x = setup(), { d, go } = slowFolder("A");
  const a = x.P.openHandle("a", d);
  await x.P.openHandle("b", folder({ "1.fin": OK }, "B"));
  assert.equal(x.P.state().nameB, "B");
  go();
  await a;
  assert.deepEqual([x.P.state().nameA, x.P.state().nameB], ["A", "B"]);
});

test("folder diff: swapping mid-read moves the pending read with its side", async () => {
  const x = setup(), els = mountPanel(x), { d, go } = slowFolder("NEW");
  await x.P.openHandle("b", folder({ "1.fin": OK }, "OLD"));
  const a = x.P.openHandle("a", d);
  els.fdSwap.onclick();
  go();
  await a;
  assert.deepEqual([x.P.state().nameA, x.P.state().nameB], ["OLD", "NEW"]);
});

test("folder diff: clearing mid-read drops the read and its progress note", async () => {
  const x = setup(), els = mountPanel(x), { d, go } = slowFolder("A");
  const a = x.P.openHandle("a", d);
  els.fdClear.onclick();
  go();
  await a;
  assert.equal(x.P.state().nameA, "");
  assert.equal(x.S.notes.at(-1)[0], "");
});

test("folder diff: typing ignored fields is debounced", () => {
  const x = setup();
  assert.equal(x.S.debounced, 1);
});

test("folder diff: unreadable files and zips are reported, kept and exported", async () => {
  const x = setup();
  x.P.loadSides("bond", [], []);
  await x.P.openHandle("a", folder({ "1.fin": OK }));
  await x.P.openHandle("b", folder({ "1.fin": OK, "2.fin": new Error("locked"), "c.zip": "not a zip" }));
  assert.deepEqual(plain(x.P.state().failedB), ["2.fin", "c.zip"]);
  assert.equal(x.S.notes.at(-1)[1], "bad");
  assert.match(x.S.notes.at(-1)[0], /2\.fin, c\.zip/);
  x.P.exportCsv();
  assert.match(x.S.csv, /Không đọc được;;;;c\.zip;/);
});

test("folder diff CSV: masked export has no file names; plain export still hides the member BIC", async () => {
  const x = setup(), rel = "Send/MYBICXXX_DEM0001234.fin";
  x.P.loadSides("bond", [{ rel, text: OK }], [{ rel, text: OK }]);
  x.P.exportCsv();
  assert.ok(x.S.csv.includes("Send/VSDDEMXX_DEM0001234.fin") && !x.S.csv.includes("MYBICXXX"));
  x.S.masked = true;
  x.P.exportCsv();
  assert.ok(!x.S.csv.includes("DEM0001234") && x.S.csv.includes("A #1;B #1"), x.S.csv);
});
