// Cross-tool #pako: handoff tests: Exam Calculator (bond/deriv/repo) and Stock Price Board (stock/ETF/CW/futures) → VN Securities Calculator.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { read } = require("./load-vn-securities-calculator-modules.js");

function loadFullProCalc() {
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const body = { querySelectorAll: () => [], matches: () => true, childNodes: [], hasAttribute: () => false };
  const noop = () => {};
  const ctx = vm.createContext({
    localStorage, console, structuredClone, TextEncoder, TextDecoder,
    CompressionStream, DecompressionStream, Response, Blob, btoa, atob, URL, URLSearchParams,
    addEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    document: { documentElement: { dataset: {} }, title: "", body, readyState: "complete", getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: noop },
    $: () => null,
    PhoneLayout: { show: noop, showLast: noop },
    history: { replaceState: noop },
    location: { href: "https://example.test/tools/vn-securities-calculator.html", pathname: "/tools/vn-securities-calculator.html", search: "", hash: "", protocol: "https:" },
  });
  const tpl = read("vn-securities-calculator.template.html");
  const scripts = [];
  const SKIP = /\/(dom-and-storage-helpers|theme-picker-auto-light-dark|ui-size-picker-small-medium-large|phone-pane-switcher)\.js$/;
  const collect = text => {
    for (const m of text.matchAll(/^[ \t]*(?:\/\/|<!--)[ \t]*@include[ \t]+(\S+?)[ \t]*(?:-->)?[ \t]*$/gm)) {
      const rel = m[1];
      if (rel.endsWith(".html")) collect(read(rel));
      else if (rel.endsWith(".js") && !SKIP.test(rel)) scripts.push(read(rel));
    }
  };
  collect(tpl);
  // Also load the two cross-tool handoff modules from the sibling tools to verify full round-trip.
  scripts.push(read("../securities-exam-calculator/js/ui/pro-calculator-handoff-link.js"));
  scripts.push(read("../vn-stock-price-board/js/ui/pro-calculator-handoff-link.js"));
  vm.runInContext(scripts.join("\n;\n") + "\n;globalThis.__X = { SecApp, ShareCodec, ProHandoff, ProCalcLink };", ctx);
  return ctx.__X;
}

test("Exam Calculator ProHandoff: every supported bond/deriv/repo exercise encodes and opens cleanly in VN Securities Calculator", async () => {
  const { SecApp, ShareCodec, ProHandoff } = loadFullProCalc();
  const fixedNow = new Date("2026-06-15T03:00:00Z");
  const cases = [
    [{ id: "bond-price", tab: "bond" }, { face: 100000, cr: 0.08, y: 0.06, years: 3, m: "2" }, "bond", "bond-price-from-yield"],
    [{ id: "bond-ytm", tab: "bond" }, { face: 100000, cr: 0.08, p: 98000, years: 4, m: "1" }, "bond", "bond-yield-from-price"],
    [{ id: "bond-floating-coupon", tab: "bond" }, { face: 100000000, ref: 0.065, mg: 0.025, m: "2" }, "bond", "bond-floating"],
    [{ id: "bond-accrued", tab: "bond" }, { face: 100000, cr: 0.06, m: "2", d1: "20/05/2026", d2: "01/09/2026" }, "bond", "bond-price-from-yield"],
    [{ id: "bond-duration", tab: "bond" }, { face: 100000, cr: 0.08, y: 0.09, years: 5, m: "2" }, "bond", "bond-duration"],
    [{ id: "bond-horizon-return", tab: "bond" }, { p: 95000, rr: 0.05 }, "bond", "bond-horizon"],
    [{ id: "bond-zero", tab: "bond" }, { face: 100000, y: 0.068, m: "1" }, "bond", "bond-price-from-yield"],
    [{ id: "dv-futures", tab: "margin" }, { side: "long", f0: 1250, mult: 100000, n: 3, im: 0.17, f1: 1275 }, "deriv", "dv-futures-mtm"],
    [{ id: "ps-mtm-margin", tab: "margin" }, { side: "short", f0: 1300, n: 2, prices: [1295, 1310] }, "deriv", "dv-futures-mtm"],
    [{ id: "ps-margin-usage", tab: "margin" }, { assets: 120e6, target: 0.8 }, "deriv", "dv-futures-margin"],
    [{ id: "ps-futures-carry", tab: "margin" }, { s: 1300, r: 0.05, q: 0.02, t: 0.25 }, "deriv", "dv-futures-basis-expiry"],
    [{ id: "ps-futures-bond", tab: "margin" }, { p0: 102000, r: 0.05, t: 1, cf: 1.04 }, "deriv", "dv-futures-basis-expiry"],
    [{ id: "dv-cw", tab: "margin" }, { type: "call", s: 56000, k: 50000, ratio: 5, cw: 2000 }, "deriv", "dv-cw-metrics"],
    [{ id: "ps-bsm", tab: "margin" }, { s0: 92500, k: 100000, r: 0.12, sigma: 0.523, months: 1 }, "deriv", "dv-cw-bsm"],
    [{ id: "dv-repo", tab: "margin" }, { find: "leg2", a1: 1e10, r: 0.05, days: 73, basis: 365 }, "fund", "fn-repo"],
  ];

  assert.equal(ProHandoff.supports({ id: "capm-er", tab: "risk" }), false);
  for (const [spec, vals, wantTab, wantCalc] of cases) {
    assert.equal(ProHandoff.supports(spec), true, spec.id);
    const p = ProHandoff.payload(spec, vals, fixedNow);
    assert.equal(p.v, 1);
    assert.equal(p.tab, wantTab, spec.id);
    assert.equal(p.calc, wantCalc, spec.id);
    const url = await ProHandoff.buildHref(p);
    assert.ok(url && url.includes("vn-securities-calculator.html?tab=" + wantTab + "#pako:"), spec.id);
    const decoded = await ShareCodec.decode(new URL(url).hash.slice(1));
    assert.equal(SecApp.applyShare(decoded), true, `applyShare failed for ${spec.id}`);
    assert.equal(SecApp.state().tab, wantTab);
    assert.equal(SecApp.state().calc, wantCalc);
  }
});

test("Stock Price Board ProCalcLink: stock, ETF, CW, and futures quotes round-trip via #pako: into VN Securities Calculator", async () => {
  const { SecApp, ShareCodec, ProCalcLink } = loadFullProCalc();
  const stockQ = { sym: "ABC", ex: "HOSE", type: "S", last: 35.5, ref: 35.0, cw: null, fut: null };
  const etfQ = { sym: "E1VFVN30", ex: "HOSE", type: "E", last: 24.8, ref: 24.5, cw: null, fut: null };
  const cwQ = { sym: "CABC2601", ex: "HOSE", type: "W", last: 2.1, ref: 2.0, cw: { underlying: "ABC" }, cwCalc: { uPx: 55, uRef: 54, strikeK: 50, ratio: 5 }, fut: null };
  const futQ = { sym: "41I1G6000", ex: "PS", type: "D", last: 1312.5, ref: 1308.0, cw: null, fut: { oi: 50000 } };

  for (const [q, wantTab, wantCalc, check] of [
    [stockQ, "equity", "eq-trade-fee", snap => { assert.equal(snap.inputs.symbol, "ABC"); assert.equal(snap.inputs.market, "HOSE"); assert.equal(snap.inputs.buyPrice, 35500); assert.equal(snap.inputs.sellPrice, 35500); }],
    [etfQ, "equity", "eq-trade-fee", snap => { assert.equal(snap.inputs.symbol, "E1VFVN30"); assert.equal(snap.inputs.market, "ETF_CW"); assert.equal(snap.inputs.buyPrice, 24800); }],
    [cwQ, "deriv", "dv-cw-metrics", snap => { assert.equal(snap.inputs.underlyingPrice, 55000); assert.equal(snap.inputs.cwPrice, 2100); assert.equal(snap.inputs.strike, 50000); assert.equal(snap.inputs.ratio, 5); }],
    [futQ, "deriv", "dv-futures-mtm", snap => { assert.equal(snap.inputs.contract, "VN30F"); assert.equal(snap.inputs.entryPrice, 1312.5); assert.equal(snap.inputs.settlePrices, "1312.5"); }],
  ]) {
    const url = await ProCalcLink.buildHref(q);
    assert.ok(url && url.includes(`vn-securities-calculator.html?tab=${wantTab}#pako:`));
    const decoded = await ShareCodec.decode(new URL(url).hash.slice(1));
    assert.equal(SecApp.applyShare(decoded), true);
    assert.equal(SecApp.state().tab, wantTab);
    assert.equal(SecApp.state().calc, wantCalc);
    check(SecApp.snapshot());
  }
});
