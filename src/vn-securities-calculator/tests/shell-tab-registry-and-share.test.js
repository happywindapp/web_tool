// Pure Node unit tests for VN Securities Calculator shell: registerTab contract, SecProfile sanitization, share payload validation, and global symbol safety.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

function loadShell(opts = {}) {
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const ctx = vm.createContext({
    localStorage,
    console,
    structuredClone,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    Response,
    Blob,
    btoa,
    atob,
    URLSearchParams,
    document: { getElementById: () => null, readyState: opts.readyState || "complete" },
    $: () => null,
    PhoneLayout: { show: () => {}, showLast: () => {} },
    history: { replaceState: () => {} },
    location: { href: "https://example.test/tools/vn-securities-calculator.html", pathname: "/tools/vn-securities-calculator.html", search: opts.search || "", hash: opts.hash || "", protocol: "https:" },
  });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "../data-workbench/js/core/share-link-codec.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "js/app/broker-profile-storage-and-dialog.js",
    "js/app/calculator-form-and-solution-view.js",
    "js/app/share-link-and-url-intake.js",
    "js/app/securities-calculator-app-and-tab-registry.js",
    "js/app/placeholder-tabs.js",
  ];
  vm.runInContext(files.map(read).join("\n;\n") + "\n;globalThis.__out = { SecApp, SecProfile, SecView, SecLink, ShareCodec, Calc, Num, Fin, PriceRule, R, RP, RT };", ctx);
  return { ...ctx.__out, store };
}

test("shell registers 4 empty placeholder tabs in canonical order", () => {
  const { SecApp } = loadShell();
  const ids = [...SecApp.tabs().map(t => t.id)];
  assert.deepEqual(ids, ["bond", "equity", "deriv", "fund"]);
  assert.equal(SecApp.state().calcCount, 0);
  assert.equal(SecApp.state().demoCount, 0);
});

test("registerTab upgrades an existing tab in place without changing order", () => {
  const { SecApp, Calc, R } = loadShell();
  SecApp.registerTab({
    id: "equity",
    icon: "📈",
    label: "Cổ phiếu",
    calcs: [{
      id: "eq-test",
      title: "Test fee",
      kw: "fee",
      fields: [{ k: "val", label: "Value", type: "num", def: 1000000 }],
      solve: (v, S) => { S.step("Fee"); return [R("Fee", v.val * 0.0015, 0, "đ")]; },
    }],
    demos: [{ key: "eq-sample", label: "Sample", calc: "eq-test", inputs: { val: 2000000 } }],
  });
  assert.deepEqual([...SecApp.tabs().map(t => t.id)], ["bond", "equity", "deriv", "fund"]);
  assert.equal(SecApp.state().calcCount, 1);
  assert.equal(SecApp.state().demoCount, 1);
  const d = SecApp.loadDemo("eq-sample");
  assert.equal(d.tab, "equity");
  assert.equal(SecApp.state().tab, "equity");
  assert.equal(SecApp.state().calc, "eq-test");
  const spec = SecApp.tabs()[1].calcs[0];
  const res = Calc.run(spec, SecApp.snapshot().inputs);
  assert.equal(res.errors.length, 0);
  assert.equal(res.results[0].v, 3000);
});

test("SecProfile persists under vn-securities-calculator.profile and omits cfg when unchecked", () => {
  const { SecProfile, SecApp, store } = loadShell();
  assert.equal(SecProfile.get().brokerFeeRate, 0.0015);
  assert.ok(SecApp.snapshot().cfg);
  SecProfile.set({ brokerFeeRate: 0.002, shareIncludeCfg: false });
  assert.ok(store.has("vn-securities-calculator.profile"));
  assert.equal(SecProfile.get().brokerFeeRate, 0.002);
  assert.equal(SecApp.snapshot().cfg, undefined);
  assert.equal(SecProfile.sanitize({ brokerFeeRate: -5, bad: 1 }), null);
  SecProfile.reset();
  assert.equal(SecProfile.get().brokerFeeRate, 0.0015);
});

test("applyShare rejects untrusted or malformed payloads and accepts valid v=1 payloads", async () => {
  const { SecApp, ShareCodec } = loadShell();
  assert.equal(SecApp.applyShare(null), false);
  assert.equal(SecApp.applyShare({ v: 2, tab: "bond" }), false);
  assert.equal(SecApp.applyShare({ v: 1, tab: "unknown" }), false);
  assert.equal(SecApp.applyShare({ v: 1, tab: "bond", calc: "missing" }), false);

  const encoded = await ShareCodec.encode({ v: 1, tab: "deriv", calc: null, inputs: {}, cfg: { derivImRate: 0.19 } });
  assert.ok(encoded.startsWith("pako:"));
  const decoded = await ShareCodec.decode(encoded);
  assert.equal(SecApp.applyShare(decoded), true);
  assert.equal(SecApp.state().tab, "deriv");
  assert.equal(SecApp.profile().derivImRate, 0.19);
});

test("template includes trading-days-vn.js + bond engine and has no duplicate top-level const declarations", () => {
  const tpl = read("vn-securities-calculator.template.html");
  assert.ok(tpl.includes("../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js"), "template must include trading-days-vn.js");
  assert.ok(tpl.includes("js/bond/duration-convexity-and-floating.js"), "template must include bond engine");
  const includes = [...tpl.matchAll(/\/\/\s*@include\s+(\S+\.js)/g)].map(m => m[1]);
  const seen = new Map();
  for (const rel of includes) {
    const src = read(rel);
    for (const m of src.matchAll(/^const\s+([A-Za-z_$]\w*)\s*=/gm)) {
      const name = m[1];
      assert.ok(!seen.has(name), `Duplicate top-level const ${name} in ${rel} and ${seen.get(name)}`);
      seen.set(name, rel);
    }
  }
});

test("late registerTab resolves pending ?demo= and marks readIncoming resolved", async () => {
  const { SecApp, SecLink, R } = loadShell({ readyState: "loading", search: "?demo=late-demo" });
  let afterLoads = 0;
  const api = {
    applyShare: SecApp.applyShare,
    loadDemo: SecApp.loadDemo,
    selectTab: SecApp.setTab,
    selectCalc: () => false,
    render: () => {},
    afterLoad: () => { afterLoads++; },
  };
  const p = SecLink.readIncoming(api);
  SecApp.registerTab({
    id: "bond",
    calcs: [{ id: "b1", title: "B1", fields: [{ k: "x", label: "X", type: "num", def: 1 }], solve: v => [R("X", v.x)] }],
    demos: [{ key: "late-demo", label: "Late demo", calc: "b1", inputs: { x: 42 } }],
  });
  assert.equal(SecLink.resolvePending(api), true);
  assert.equal(afterLoads, 1);
  const status = await p;
  assert.equal(status, null);
  assert.equal(SecLink.wasResolved(), true);
  assert.equal(SecApp.state().calc, "b1");
  assert.equal(SecApp.snapshot().inputs.x, 42);
});
