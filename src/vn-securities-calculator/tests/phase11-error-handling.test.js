const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadModules, read } = require("./load-vn-securities-calculator-modules.js");

function makeMiniEl(tag) {
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    className: "",
    textContent: "",
    value: "",
    type: "",
    title: "",
    placeholder: "",
    autocomplete: "",
    inputMode: "",
    spellcheck: false,
    hidden: false,
    disabled: false,
    checked: false,
    rows: 0,
    max: 1,
    tabIndex: 0,
    dataset: {},
    attrs: {},
    children: [],
    parentNode: null,
    isConnected: false,
    style: {},
    listeners: {},
    options: [],
    classList: {
      _s: new Set(),
      add(...cs) { cs.forEach(c => this._s.add(c)); },
      remove(...cs) { cs.forEach(c => this._s.delete(c)); },
      toggle(c, force) {
        const has = this._s.has(c);
        const on = force === undefined ? !has : Boolean(force);
        if (on) this._s.add(c); else this._s.delete(c);
        return on;
      },
      contains(c) { return this._s.has(c); },
    },
    append(...nodes) {
      for (const n of nodes) {
        if (n == null) continue;
        const node = typeof n === "string" ? { nodeType: 3, textContent: n, parentNode: el, isConnected: el.isConnected } : n;
        node.parentNode = el;
        setConnected(node, el.isConnected);
        el.children.push(node);
        if (el.tagName === "SELECT" && node.tagName === "OPTION") el.options.push(node);
      }
    },
    prepend(...nodes) {
      for (const n of nodes.reverse()) {
        const node = typeof n === "string" ? { nodeType: 3, textContent: n, parentNode: el, isConnected: el.isConnected } : n;
        node.parentNode = el;
        setConnected(node, el.isConnected);
        el.children.unshift(node);
      }
    },
    add(opt) { el.append(opt); },
    setAttribute(k, v) { el.attrs[k] = String(v); },
    addEventListener(ev, fn) { (el.listeners[ev] ||= []).push(fn); },
    contains(target) {
      if (target === el) return true;
      return el.children.some(c => typeof c.contains === "function" ? c.contains(target) : c === target);
    },
    querySelector(sel) { return findAll(el, sel)[0] || null; },
    querySelectorAll(sel) { return findAll(el, sel); },
    showModal() { el.open = true; },
    close() { el.open = false; },
    get tHead() { return el.children.find(c => c.tagName === "THEAD") || null; },
    get tBodies() { return el.children.filter(c => c.tagName === "TBODY"); },
    get rows() { return el.children.filter(c => c.tagName === "TR"); },
    get cells() { return el.children.filter(c => c.tagName === "TD" || c.tagName === "TH"); },
  };
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get() { return html; },
    set(v) {
      html = String(v || "");
      el.children.forEach(c => setConnected(c, false));
      el.children = [];
      el.options = [];
      if (html === "<thead><tr></tr></thead><tbody></tbody>") {
        const th = makeMiniEl("thead");
        th.append(makeMiniEl("tr"));
        const tb = makeMiniEl("tbody");
        el.append(th, tb);
      }
    },
  });
  return el;
}

function setConnected(node, flag) {
  if (!node || typeof node !== "object") return;
  node.isConnected = flag;
  if (Array.isArray(node.children)) node.children.forEach(c => setConnected(c, flag));
}

function matches(el, sel) {
  if (!el || !el.tagName) return false;
  if (sel.startsWith(".")) {
    const cls = sel.slice(1);
    return (el.className || "").split(/\s+/).includes(cls) || el.classList.contains(cls);
  }
  return el.tagName.toLowerCase() === sel.toLowerCase();
}

function findAll(root, sel) {
  const out = [];
  for (const c of root.children || []) {
    if (matches(c, sel)) out.push(c);
    out.push(...findAll(c, sel));
  }
  return out;
}

function loadDomEnv({ fullStorage = false, initialStorage = {} } = {}) {
  const store = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (fullStorage) throw new Error("QuotaExceededError");
      store.set(k, String(v));
    },
    removeItem: k => {
      if (fullStorage) throw new Error("QuotaExceededError");
      store.delete(k);
    },
  };
  const cfgDlg = makeMiniEl("dialog");
  setConnected(cfgDlg, true);
  const els = { cfgDlg };
  const document = {
    documentElement: {},
    title: "",
    body: makeMiniEl("body"),
    activeElement: null,
    readyState: "complete",
    createElement: tag => makeMiniEl(tag),
    createTextNode: txt => ({ nodeType: 3, textContent: String(txt) }),
    getElementById: id => els[id] || null,
    querySelectorAll: () => [],
  };
  const ctx = vm.createContext({
    localStorage,
    console,
    setTimeout,
    clearTimeout,
    structuredClone,
    performance: { now: () => Date.now() },
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    Response,
    Blob,
    btoa,
    atob,
    URLSearchParams,
    Option: function Option(text, value) { const o = makeMiniEl("option"); o.textContent = text; o.value = value ?? text; return o; },
    prompt: () => "FullStoragePreset",
    document,
    $: id => els[id] || null,
    PhoneLayout: { show: () => {}, showLast: () => {} },
    history: { replaceState: () => {} },
    Dom: { copy: async () => true, download: () => {} },
    location: {
      href: "https://example.test/tools/vn-securities-calculator.html",
      pathname: "/tools/vn-securities-calculator.html",
      search: "",
      hash: "",
      protocol: "https:",
    },
  });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "js/app/en-dict-capture.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "js/i18n/en-bond-engine-strings.js",
    "js/i18n/en-enhancements-strings.js",
    "js/i18n/en-goal-seek-strings.js",
    "js/i18n/en-sensitivity-strings.js",
    "js/i18n/en-batch-run-strings.js",
    "js/i18n/en-cw-adjustment-strings.js",
    "js/i18n/en-holding-term-strings.js",
    "js/i18n/en-portfolio-pnl-strings.js",
    "js/i18n/en-export-and-tbill-strings.js",
    "../data-workbench/js/core/share-link-codec.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
    "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js",
    "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    "js/app/pasted-table-cells-and-numbers.js",
    "js/app/ics-calendar-export.js",
    "js/app/excel-and-test-case-export.js",
    "js/derivatives/covered-warrant-corporate-action.js",
    "js/bond/day-count-conventions.js",
    "js/bond/coupon-schedule.js",
    "js/bond/accrued-interest-and-price-yield.js",
    "js/bond/duration-convexity-and-floating.js",
    "js/bond/bond-price-by-holding-term.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/scenario-compare-and-saved-presets.js",
    "js/app/trading-calendar-and-export-tools.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/calculation-runner.js",
    "js/app/goal-seek-solver.js",
    "js/app/line-chart-svg.js",
    "js/app/sensitivity-grid.js",
    "js/app/batch-run-current-calculator.js",
    "js/app/result-pane-modes.js",
    "js/ui/goal-seek-view.js",
    "js/ui/sensitivity-view.js",
    "js/ui/batch-run-view.js",
  ];
  vm.runInContext(
    files.map(read).join("\n;\n") +
      "\n;globalThis.__M = { I18n, T, Num, SecProfile, BatchRun, BatchRunView, Sensitivity, SensView, CalcRunner };",
    ctx
  );
  return { ...ctx.__M, store, cfgDlg, localStorage, setFull: v => { fullStorage = v; } };
}

test("SecProfile does not swallow QuotaExceededError on save/delete preset or dialog save", () => {
  const existing = JSON.stringify([{ id: "u_old", name: "Old", cfg: { brokerFeeRate: 0.001 } }]);
  const env = loadDomEnv({
    fullStorage: true,
    initialStorage: { "vn-securities-calculator.profiles": existing },
  });
  env.I18n.init();
  assert.equal(env.SecProfile.saveNamedProfile("New VIP", { brokerFeeRate: 0.0005 }), null);
  assert.equal(env.SecProfile.listProfiles().some(p => p.name === "New VIP"), false);
  assert.equal(env.SecProfile.deleteNamedProfile("u_old"), false);
  assert.equal(env.SecProfile.listProfiles().some(p => p.id === "u_old"), true);

  let changed = null;
  env.SecProfile.openDialog(act => { changed = act; });
  const saveBtn = findAll(env.cfgDlg, "button").find(b => b.textContent.includes("Lưu tham số"));
  assert.ok(saveBtn);
  saveBtn.onclick();
  assert.equal(changed, null, "must not report saved when localStorage is full");
  assert.equal(env.cfgDlg.open, true, "dialog stays open so user sees storage error");
  const errEl = findAll(env.cfgDlg, ".errs")[0];
  assert.ok(errEl && !errEl.hidden && errEl.textContent.length > 0);
});

test("BatchRunView updates the newly rendered DOM when rerendered mid-run", async () => {
  const env = loadDomEnv();
  env.I18n.init();
  const spec = {
    id: "mini-double",
    fields: [{ k: "x", label: "Giá trị", type: "num", def: 10 }],
    run: vals => ({ results: [{ label: "Gấp đôi", v: vals.x * 2, d: 0 }], errors: [], warnings: [], steps: [] }),
  };
  const rows = Array.from({ length: 80 }, (_, i) => String(i + 1)).join("\n");
  const ctx = { spec, vals: { x: 10 }, say: () => {} };
  const box = makeMiniEl("div");
  setConnected(box, true);
  env.BatchRunView.render(box, ctx);
  const ta = findAll(box, ".br-ta")[0];
  ta.value = "Giá trị\n" + rows;
  ta.oninput();
  const runBtn1 = findAll(box, "button").find(b => b.textContent.includes("Chạy hàng loạt"));
  runBtn1.onclick();
  assert.equal(env.BatchRunView.getState("mini-double").running, true);

  // Simulate language change / form input triggering a full rerender before the async chunk finishes.
  env.BatchRunView.render(box, ctx);
  const runBtn2 = findAll(box, "button").find(b => b.textContent.includes("Chạy hàng loạt"));
  const stopBtn2 = findAll(box, "button").find(b => b.textContent.includes("Dừng"));
  assert.equal(runBtn2.disabled, true);
  assert.equal(stopBtn2.disabled, false);

  await new Promise(r => setTimeout(r, 120));
  assert.equal(env.BatchRunView.getState("mini-double").running, false);
  assert.equal(runBtn2.disabled, false, "new Run button must re-enable after async completion");
  assert.equal(stopBtn2.disabled, true, "new Stop button must disable after async completion");
  assert.ok(findAll(box, ".br-grid").length === 1, "new DOM must show completed batch table");
});

test("SensView cancels background chunked calculation when table leaves DOM", async () => {
  const env = loadDomEnv();
  env.I18n.init();
  let calls = 0;
  const spec = {
    id: "slow-sens",
    fields: [
      { k: "x", label: "X", type: "num", def: 10 },
      { k: "y", label: "Y", type: "num", def: 20 },
    ],
    run: vals => {
      calls++;
      const t0 = Date.now();
      while (Date.now() - t0 < 5) { /* force chunking across ticks */ }
      return { results: [{ label: "Z", v: vals.x + vals.y, d: 2 }], errors: [], warnings: [], steps: [] };
    },
  };
  const st = env.SensView.getState("slow-sens");
  st.kind = "2d";
  st.size = 7; // 49 cells
  const box = makeMiniEl("div");
  setConnected(box, true);
  const vals = { x: 10, y: 20 };
  env.SensView.render(box, { spec, vals, res: spec.run(vals), say: () => {} });
  const afterFirstChunk = calls;
  assert.ok(afterFirstChunk < 49, `expected chunked execution, ran ${afterFirstChunk}`);

  // Detach box as if user switched away from Sensitivity mode.
  setConnected(box, false);
  await new Promise(r => setTimeout(r, 150));
  assert.equal(calls, afterFirstChunk, "background chunked sensitivity run should stop after detach");
});

test("legacy localStorage keys and legacy #pako: share link without tool field still open cleanly", async () => {
  const M = loadModules({ tabs: true });
  M.I18n.init();
  // Legacy profile (no profiles/bonds keys yet) and legacy saved scenario
  M.store.set("vn-securities-calculator.profile", JSON.stringify({ brokerFeeRate: 0.002, marginImr: 0.55 }));
  M.store.set("vn-securities-calculator.saved", JSON.stringify([{
    id: "legacy_1", name: "Old Case", title: "Bond", savedAt: "2026-12-23",
    snap: { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: { par: 100000, rate: 0.06 } },
  }]));
  assert.equal(M.SecTools.listSaved().length, 1);
  assert.equal(M.SecTools.listSaved()[0].name, "Old Case");
  assert.equal(M.BondBook.list().length, 0);

  // Legacy #pako: payload without `tool` field
  const legacyPayload = { v: 1, tab: "equity", calc: "eq-trade-fee", inputs: { buyPrice: 35000, sellPrice: 38000, quantity: 1000 } };
  const hash = await M.ShareCodec.encode(legacyPayload);
  const decoded = await M.ShareCodec.decode(hash);
  assert.equal(M.SecApp.applyShare(decoded), true);
  assert.equal(M.SecApp.state().tab, "equity");
  assert.equal(M.SecApp.state().calc, "eq-trade-fee");
  assert.equal(M.ResultModes.active(), "results");
});
