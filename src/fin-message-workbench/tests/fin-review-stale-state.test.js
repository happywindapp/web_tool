// Regression tests for stale-state bugs found during the Phase 01-10 final review:
// 1. FinFolderWatch.onFolderOpened on another tab overwrites watched tab's lastFolderText / title alerts.
// 2. FinDiffMode.openPair after switching tab writes pair into the previous curTab.
// 3. FinDiffMode.mount on a different tab keeps stale fromFolders, and FinFolderDiffPanel shares lastScroll across tabs.
// 4. FinDiffMode.restore (share link) while in view="folders" does not switch back to view="pair".
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const JS = path.join(__dirname, "..", "js");
const read = f => fs.readFileSync(path.join(JS, f), "utf8");

function makeEl() {
  return {
    hidden: false, innerHTML: "", textContent: "", value: "", checked: false, scrollTop: 0, className: "",
    dataset: {}, style: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, v) { v ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    setAttribute() {}, getAttribute() { return ""; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    closest() { return null; }, focus() {}, setSelectionRange() {},
  };
}

function loadWatchHarness() {
  const els = new Map();
  const $ = id => { if (!els.has(id)) els.set(id, makeEl()); return els.get(id); };
  let curTab = "bond", curText = "BOND_FOLDER_TEXT", curMsgs = [{ raw: "M1", kind: "msg", pos: { line: 1 } }];
  let curRows = [{ e: 0 }];
  const handles = { bond: { name: "bond-dir" }, carbon: { name: "carbon-dir" } };
  const doc = { title: "Điện MT (.fin)", hidden: false, addEventListener() {}, getElementById: $ };
  const ctx = vm.createContext({
    $, document: doc,
    window: { showDirectoryPicker: async () => ({}) },
    performance: { now: () => 0 },
    setTimeout: () => 1, clearTimeout() {},
    Dom: { esc: s => String(s ?? "") },
    T: (k, p) => (p ? k.replace(/\{(\w+)\}/g, (_, n) => p[n]) : k),
    I18n: { num: n => String(n), onChange() {} },
    FinTabs: { label: t => t },
    FinStore: { get: (_, d) => d, set() {} },
    FinFolderReader: { ensureReadPerm: async () => true },
    FinFolder: {
      getTabState: t => ({ handle: handles[t], name: handles[t].name, lastText: t === "bond" ? "BOND_FOLDER_TEXT" : "CARBON_FOLDER_TEXT", fileTimes: new Map() }),
      openHandle: async () => ({ added: 0, changed: 0, removed: 0, joinedText: curText, fileTimes: new Map() }),
    },
    FinApp: { setMode() {}, select() {} },
    PhoneLayout: { show() {} },
    console,
  });
  vm.runInContext(read("ui/folder-watch.js") + "\n;globalThis.W = FinFolderWatch;", ctx);
  ctx.W.init({
    tab: () => curTab,
    state: () => ({ text: curText, result: { messages: curMsgs }, rows: curRows }),
    note() {}, relist() {},
  });
  return {
    W: ctx.W,
    setTab: (t, text) => { curTab = t; curText = text; ctx.W.onTabChange(t); },
  };
}

function loadDiffHarness() {
  const els = new Map();
  const modeWrap = makeEl();
  const $ = id => {
    if (!els.has(id)) {
      const e = makeEl();
      if (id === "dfFoldersWrap") e.closest = sel => (sel === ".mode-pane" ? modeWrap : null);
      els.set(id, e);
    }
    return els.get(id);
  };
  let curTab = "bond", curMode = "read", reg = null;
  const ctx = vm.createContext({
    $, URL, URLSearchParams,
    location: { href: "file:///tools/fin-message-workbench.html", search: "" },
    history: { replaceState() {} },
    document: { createElement: () => makeEl(), addEventListener() {}, getElementById: $ },
    Dom: { esc: s => String(s ?? ""), debounce: fn => fn, download() {}, copy: async () => true },
    T: (k, p) => (p ? k.replace(/\{(\w+)\}/g, (_, n) => p[n]) : k),
    I18n: { lang: "vi", num: n => String(n), onChange() {} },
    FinBlocks: { parse: t => ({ messages: t ? [{ raw: t, kind: "msg", b1: {}, b2: { mt: "518" }, fields: [] }] : [] }) },
    FinIdentify: { identify: () => ({ head: "O518", sub: "", type: null }) },
    FinDiff: { compare: () => ({ rows: [], summary: { changed: 0, same: 0, onlyA: 0, onlyB: 0, total: 0 } }), label: () => "" },
    FinSetDiff: { compare: () => ({ pairs: [], onlyA: [], onlyB: [], summary: { pairs: 0, same: 0, diff: 0, onlyA: 0, onlyB: 0, totalA: 0, totalB: 0 } }) },
    FinDiffTable: { render() {}, openPicker() {} },
    FinDemos: { pair: () => null, isDiffSample: () => false, name: () => "" },
    FinLink: { SAMPLE: Symbol("sample"), masked: () => false, scrub: s => s, maskPair: (a, b) => ({ a, b }) },
    FinFolderReader: { makeGuard: () => ({}), walkHandle: async () => {}, readBatched: async () => ({ files: [] }), matchFile: () => true },
    FinApp: {
      note() {},
      state: () => ({ tab: curTab, mode: curMode, sel: 0, rows: [] }),
      setMode: m => {
        curMode = m;
        if (m === "diff" && reg && reg.mount) reg.mount({ el: $("diffEl"), tools: $("diffTools"), tab: curTab });
      },
      registerMode: (_, def) => { reg = def; },
    },
    console,
  });
  vm.runInContext(read("ui/folder-diff-panel.js") + "\n;" + read("ui/diff-mode-entry.js") + "\n;globalThis.D = FinDiffMode; globalThis.FD = FinFolderDiffPanel;", ctx);
  return {
    D: ctx.D, FD: ctx.FD, $, modeWrap,
    setTab: t => { curTab = t; },
    mountDiff: () => { curMode = "diff"; reg.mount({ el: $("diffEl"), tools: $("diffTools"), tab: curTab }); },
    unmountDiff: () => { curMode = "read"; reg.unmount(); },
    restoreDiff: extra => reg.restore(extra),
  };
}

test("review bug #1: opening a folder on another tab must not overwrite the watched tab baseline", async () => {
  const h = loadWatchHarness();
  h.W.start();
  assert.equal(h.W.state().watchTab, "bond");
  // Switch to Carbon (Bond watch pauses), open a Carbon folder, then switch back to Bond.
  h.setTab("carbon", "CARBON_FOLDER_TEXT");
  h.W.onFolderOpened("carbon", "CARBON_FOLDER_TEXT", new Map(), false);
  h.setTab("bond", "BOND_FOLDER_TEXT");
  const res = await h.W.scanOnce();
  assert.notEqual(res && res.paused, "edit", "Bond watch must NOT falsely pause as edited after opening a folder in Carbon");
});

test("review bug #2: openPair called after switching tab in Read mode must target the active tab", () => {
  const h = loadDiffHarness();
  h.mountDiff();
  h.D.openPair("BOND_A", "BOND_B");
  h.unmountDiff();
  // User switches to Carbon in Read mode, then triggers openPair from detail/reconcile.
  h.setTab("carbon");
  h.D.openPair("CARBON_A", "CARBON_B");
  const st = h.D.state();
  assert.equal(st.tab, "carbon");
  assert.equal(st.a, "CARBON_A");
  assert.equal(st.b, "CARBON_B");
  // Bond's previous pair must remain untouched.
  h.setTab("bond");
  h.mountDiff();
  assert.equal(h.D.state().a, "BOND_A");
});

test("review bug #3: switching tab resets fromFolders and keeps folder-diff scroll per tab", () => {
  const h = loadDiffHarness();
  h.mountDiff();
  h.D.setView("folders");
  h.modeWrap.scrollTop = 420;
  // Simulate opening a pair from folders in Bond, then switching to Carbon.
  h.D.openPair("A", "B", { keepFromFolders: true });
  h.FD.mount(h.$("dfFoldersWrap"), "bond", () => {});
  h.FD.loadSides("bond", [{ rel: "a.fin", text: "X" }], [{ rel: "b.fin", text: "X" }]);
  h.modeWrap.scrollTop = 333;
  h.$("dfFoldersWrap").onclick({ target: { closest: sel => (sel === "[data-fd-pair]" ? { dataset: { fdPair: "0" } } : null) } });
  h.setTab("carbon");
  h.mountDiff();
  assert.equal(h.D.state().fromFolders, false, "fromFolders from Bond must not leak to Carbon");
  // Scroll position in folder diff must be isolated per tab.
  h.D.setView("folders");
  h.modeWrap.scrollTop = 0;
  h.FD.render();
  assert.equal(h.modeWrap.scrollTop, 0, "Carbon folder diff must not inherit Bond's lastScroll");
});

test("review bug #4: opening a diff share link while in view='folders' switches back to view='pair'", () => {
  const h = loadDiffHarness();
  h.mountDiff();
  h.D.setView("folders");
  assert.equal(h.D.state().view, "folders");
  h.restoreDiff({ a: "LINK_A", b: "LINK_B" });
  assert.equal(h.D.state().view, "pair", "share link restore must show the 2-message pair view");
  assert.equal(h.D.state().a, "LINK_A");
  assert.equal(h.D.state().b, "LINK_B");
});
