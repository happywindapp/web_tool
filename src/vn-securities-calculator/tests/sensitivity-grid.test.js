// Unit tests for Phase 05 Sensitivity Table engine, shared LineChartSvg, chunked runner, and ResultModes share contract.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadModules, read } = require("./load-vn-securities-calculator-modules.js");

test("Sensitivity center cell matches Results output on all 32 calculators with numeric inputs", () => {
  const M = loadModules({ tabs: true });
  let withInputs = 0, tested1d = 0, tested2d = 0;

  for (const t of M.SecApp.tabs()) {
    const ctx = { tab: t, profile: M.SecProfile.get(), app: M.SecApp };
    for (const c of t.calcs) {
      const base = M.CalcRunner.defaults(c, ctx);
      const ins = M.CalcRunner.inputs(c, base);
      if (!ins.length) {
        assert.equal(c.id, "fn-performance", `unexpected calc without numeric inputs: ${c.id}`);
        continue;
      }
      withInputs++;
      const r0 = M.CalcRunner.run(c, base, ctx);
      const outs = M.CalcRunner.outputs(r0);
      assert.ok(outs.length >= 1, `${c.id} must have >= 1 numeric output`);

      const fx = ins[0];
      const rx = M.Sensitivity.defaultRange(fx, base[fx.k], 7);
      const mid = (r, x0) => (r.isInt && x0 < 4 ? x0 - 1 : 3);
      const s1 = M.Sensitivity.oneWay({
        spec: c, vals: base, ctx,
        input: fx.k, values: rx.values,
        outputs: outs.slice(0, 3).map(o => o.label),
      });
      assert.equal(s1.midIdx, mid(rx, base[fx.k]), `${c.id} 1D midpoint index`);
      assert.equal(s1.values[s1.midIdx], base[fx.k], `${c.id} 1D center input must equal current value`);
      for (let j = 0; j < s1.outputs.length; j++) {
        const expected = M.CalcRunner.outputValue(r0, s1.outputs[j]);
        const cell = s1.rows[s1.midIdx].cells[j];
        assert.equal(cell.ok, true, `${c.id} 1D center cell failed: ${cell.err}`);
        assert.equal(cell.v, expected, `${c.id} 1D center output mismatch for ${s1.outputs[j]}`);
      }
      tested1d++;

      if (ins.length >= 2) {
        const fy = ins[1];
        const ry = M.Sensitivity.defaultRange(fy, base[fy.k], 7);
        const s2 = M.Sensitivity.twoWay({
          spec: c, vals: base, ctx,
          inputX: fx.k, xs: rx.values,
          inputY: fy.k, ys: ry.values,
          output: outs[0].label,
        });
        assert.equal(s2.midRow, mid(ry, base[fy.k]), `${c.id} 2D midRow`);
        assert.equal(s2.midCol, mid(rx, base[fx.k]), `${c.id} 2D midCol`);
        const expected = M.CalcRunner.outputValue(r0, outs[0].label);
        const center = s2.grid[s2.midRow][s2.midCol];
        assert.equal(center.ok, true, `${c.id} 2D center cell failed: ${center.err}`);
        assert.equal(center.v, expected, `${c.id} 2D center output mismatch for ${outs[0].label}`);
        tested2d++;
      }
    }
  }

  assert.equal(withInputs, 32, `expected 32 calculators with numeric inputs, got ${withInputs}`);
  assert.equal(tested1d, 32);
  assert.ok(tested2d >= 25);
});

test("Sensitivity bond price strictly decreases as yield increases on every row", () => {
  const M = loadModules({ tabs: true });
  const bondTab = M.SecApp.tabs().find(t => t.id === "bond");
  const spec = bondTab.calcs.find(c => c.id === "bond-price-from-yield");
  const ctx = { tab: bondTab, profile: M.SecProfile.get(), app: M.SecApp };
  const base = M.CalcRunner.defaults(spec, ctx);
  const fY = spec.fields.find(f => f.k === "yieldRate");
  const rg = M.Sensitivity.defaultRange(fY, base.yieldRate, 11);
  const s = M.Sensitivity.oneWay({
    spec, vals: base, ctx,
    input: "yieldRate", values: rg.values,
    outputs: ["Giá sạch (Clean Price)", "Giá gộp lãi (Dirty Price)"],
  });
  assert.equal(s.rows.length, 11);
  for (let i = 1; i < s.rows.length; i++) {
    assert.ok(s.rows[i - 1].cells[0].ok && s.rows[i].cells[0].ok);
    assert.ok(s.rows[i].cells[0].v < s.rows[i - 1].cells[0].v, `clean price did not drop at row ${i}`);
    assert.ok(s.rows[i].cells[1].v < s.rows[i - 1].cells[1].v, `dirty price did not drop at row ${i}`);
  }
});

test("Sensitivity 1-var BSM by spot matches built-in dv-cw-bsm grid at -10/-5/0/+5/+10%", () => {
  const M = loadModules({ tabs: true });
  const dTab = M.SecApp.tabs().find(t => t.id === "deriv");
  const spec = dTab.calcs.find(c => c.id === "dv-cw-bsm");
  const ctx = { tab: dTab, profile: M.SecProfile.get(), app: M.SecApp };
  const base = M.CalcRunner.defaults(spec, ctx);
  const r0 = M.CalcRunner.run(spec, base, ctx);
  assert.ok(r0.extra && Array.isArray(r0.extra.grid) && r0.extra.grid.length === 5);

  const spots = r0.extra.grid.map(row => row.spot);
  const s1 = M.Sensitivity.oneWay({
    spec, vals: base, ctx,
    input: "s0", values: spots,
    outputs: ["Giá lý thuyết 1 CW", "Delta (theo 1 CW)"],
  });
  r0.extra.grid.forEach((row, i) => {
    const cwCell = s1.rows[i].cells[0];
    const deltaCell = s1.rows[i].cells[1];
    assert.equal(cwCell.ok, true);
    assert.equal(deltaCell.ok, true);
    assert.ok(Math.abs(cwCell.v - row.cwFair) <= 1e-9, `cwFair mismatch at ${row.chg}`);
    assert.ok(Math.abs(deltaCell.v - row.deltaCw) <= 1e-9, `deltaCw mismatch at ${row.chg}`);
  });
});

test("LineChartSvg preserves exact payoff SVG output for CW, futures, and direct calls", () => {
  const store = new Map();
  const ctx = vm.createContext({
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    console, structuredClone, TextEncoder, TextDecoder,
    document: { documentElement: {}, title: "", body: { querySelectorAll: () => [], matches: () => true, childNodes: [], hasAttribute: () => false }, readyState: "complete", getElementById: () => null, querySelectorAll: () => [] },
    $: () => null,
  });
  const files = [
    "../data-workbench/js/core/i18n-ui-language-vi-en.js",
    "../data-workbench/js/i18n/en-shared-theme-sessions-filters.js",
    "js/i18n/en-vn-securities-calculator-shell-strings.js",
    "js/i18n/en-enhancements-strings.js",
    "js/i18n/en-derivatives-strings.js",
    "../data-workbench/js/core/text-utils.js",
    "../securities-exam-calculator/js/core/number-input-parse-and-format.js",
    "../securities-exam-calculator/js/core/calculator-registry-and-steps.js",
    "../securities-exam-calculator/js/model/time-value-and-rate-solver.js",
    "../securities-exam-calculator/js/model/exchange-price-rules-tick-and-limits.js",
    "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
    "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js",
    "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    "js/app/pasted-table-headers-and-dates.js",
    "js/app/pasted-table-cells-and-numbers.js",
    "js/app/line-chart-svg.js",
    "js/derivatives/futures-contracts-mtm-and-margin.js",
    "js/derivatives/futures-basis-expiry-and-fsp.js",
    "js/derivatives/covered-warrant-pricing-and-bsm.js",
    "js/derivatives/futures-cf-and-beta-hedge.js",
  ];
  vm.runInContext(files.map(read).join("\n;\n") + "\n;globalThis.__D = { DerivFutures, DerivCw, DerivAdvanced, LineChartSvg };", ctx);
  const { DerivFutures, DerivCw, DerivAdvanced, LineChartSvg } = ctx.__D;

  const cw = DerivCw.metricsAndLimits({ type: "call", underlyingPrice: 56000, strike: 50000, ratio: 5, cwPrice: 2000, refUnderlying: "", refCw: "", underlyingFirstDay: false }).value;
  const cwLo = Math.max(0, Math.min(cw.k, cw.s) * 0.7), cwHi = Math.max(cw.k, cw.s, cw.breakeven) * 1.3;
  const cwPts = [];
  for (let i = 0; i <= 24; i++) {
    const sx = cwLo + ((cwHi - cwLo) * i) / 24;
    cwPts.push({ x: sx, y: Math.max(cw.type === "call" ? sx - cw.k : cw.k - sx, 0) / cw.ratio - cw.cw });
  }
  const cwSvg = DerivAdvanced.buildPayoffSvg({ points: cwPts, breakevenX: cw.breakeven, xLabel: "Giá CKCS lúc đáo hạn (đ)", yLabel: "Lãi / lỗ CW" });

  const fut = DerivFutures.dailyMtm({ contract: "VN30F", side: "long", contracts: 2, entryPrice: 1200, settlePrices: "1215.5, 1190", openDate: "04/05/2026", imRate: 0.17, brokerFee: 1000, taxRate: 0.001, taxImFactor: 0.5 }).value;
  const sign = fut.side === "short" ? -1 : 1, mult = fut.spec ? fut.spec.mult : 100000;
  const span = Math.max(fut.entryPrice * 0.05, 10);
  const futPts = [];
  for (let i = 0; i <= 20; i++) {
    const px = fut.entryPrice - span + (2 * span * i) / 20;
    futPts.push({ x: px, y: (px - fut.entryPrice) * mult * fut.contracts * sign });
  }
  const futSvg = DerivAdvanced.buildPayoffSvg({ points: futPts, breakevenX: fut.entryPrice, xLabel: fut.spec ? fut.spec.priceUnit : "", yLabel: "VM" });

  const directSvg = DerivAdvanced.buildPayoffSvg({ points: [{ x: 40000, y: -2000 }, { x: 60000, y: 0 }, { x: 70000, y: 2000 }], breakevenX: 60000, xLabel: "S", yLabel: "P/L" });

  const snapPath = path.join(__dirname, "../../../tmp/vn-securities-calculator/plan-261225/phase05-payoff-before.json");
  if (fs.existsSync(snapPath)) {
    const before = JSON.parse(fs.readFileSync(snapPath, "utf8"));
    assert.equal(cwSvg, before.cwSvg, "CW payoff SVG changed after extraction");
    assert.equal(futSvg, before.futSvg, "Futures payoff SVG changed after extraction");
    assert.equal(directSvg, before.directSvg, "Direct payoff SVG changed after extraction");
  } else {
    assert.ok(cwSvg.startsWith("<svg") && cwSvg.includes("<polyline"));
    assert.ok(futSvg.startsWith("<svg") && futSvg.includes("<polyline"));
    assert.ok(directSvg.startsWith("<svg") && directSvg.includes("<polyline"));
  }

  // Sensitivity curve mode (includeZero: false, markX, escaped labels).
  const curveSvg = LineChartSvg.build({
    points: [{ x: 0.04, y: 105000 }, { x: 0.05, y: 100000 }, { x: 0.06, y: 95000 }],
    includeZero: false, markX: 0.05, xLabel: "r < 1", yLabel: "P & V",
    xFmt: v => `${(v * 100).toFixed(1)}%`, yFmt: v => String(Math.round(v)),
  });
  assert.ok(curveSvg.includes("r &lt; 1") && curveSvg.includes("P &amp; V"));
  assert.ok(curveSvg.includes("5.0%"));
});

test("Sensitivity handles caps, integer dedupe, invalid cells, cancellation, and share validation", async () => {
  const M = loadModules({ tabs: true });

  // Caps and integer deduplication.
  const dedup = M.Sensitivity.buildValues({ from: 1, to: 3, step: 0.4, integer: true, max: 11 });
  assert.equal(dedup.error, null);
  assert.deepEqual([...dedup.values], [1, 2, 3]);

  const capped = M.Sensitivity.buildValues({ from: 1, to: 100, step: 1, max: 11 });
  assert.equal(capped.truncated, true);
  assert.equal(capped.values.length, 11);

  assert.ok(M.Sensitivity.buildValues({ from: 5, to: 1, step: 1 }).error);
  assert.ok(M.Sensitivity.buildValues({ from: 1, to: 5, step: 0 }).error);

  // Invalid domain values produce per-cell errors instead of throwing or killing the table.
  const dTab = M.SecApp.tabs().find(t => t.id === "deriv");
  const bsm = dTab.calcs.find(c => c.id === "dv-cw-bsm");
  const dCtx = { tab: dTab, profile: M.SecProfile.get(), app: M.SecApp };
  const bsmVals = M.CalcRunner.defaults(bsm, dCtx);
  const sErr = M.Sensitivity.oneWay({
    spec: bsm, vals: bsmVals, ctx: dCtx,
    input: "s0", values: [-100, 0, bsmVals.s0],
    outputs: ["Giá lý thuyết 1 CW"],
  });
  assert.equal(sErr.rows[0].cells[0].ok, false);
  assert.equal(sErr.rows[1].cells[0].ok, false);
  assert.equal(sErr.rows[2].cells[0].ok, true);

  // Chunked execution cancels immediately when isCancelled flips true.
  let count = 0;
  let cancelled = false;
  let doneCalled = false;
  await new Promise(resolve => {
    M.Sensitivity.runChunked({
      total: 10000, budgetMs: 0,
      isCancelled: () => cancelled,
      runAt: () => { count++; if (count === 3) cancelled = true; },
      onDone: () => { doneCalled = true; },
    });
    setTimeout(resolve, 40);
  });
  assert.equal(count, 3);
  assert.equal(doneCalled, false);

  // ResultModes share validation for mode: "sens".
  const eqTab = M.SecApp.tabs().find(t => t.id === "equity");
  const feeSpec = eqTab.calcs.find(c => c.id === "eq-trade-fee");
  const eqCtx = { tab: eqTab, profile: M.SecProfile.get(), app: M.SecApp };
  const eqVals = M.CalcRunner.defaults(feeSpec, eqCtx);
  const eqRes = M.CalcRunner.run(feeSpec, eqVals, eqCtx);

  const validTool = { mode: "sens", x: "sellPrice", y: "buyPrice", out: "Lãi / lỗ ròng", range: { size: 7, x: [34000, 42000, 1000], y: [30000, 40000, 1000] } };
  assert.equal(M.ResultModes.applyShare(validTool), true);
  M.ResultModes.refresh({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes });
  assert.equal(M.ResultModes.active(), "sens");
  assert.deepEqual(JSON.parse(JSON.stringify(M.ResultModes.getShare({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes }))), validTool);

  for (const bad of [
    { mode: "sens", x: "missing", y: null, out: "Lãi / lỗ ròng", range: { size: 7, x: [1, 2, 1] } },
    { mode: "sens", x: "sellPrice", y: "sellPrice", out: "Lãi / lỗ ròng", range: { size: 7, x: [1, 2, 1], y: [1, 2, 1] } },
    { mode: "sens", x: "sellPrice", y: null, out: "No such output", range: { size: 7, x: [1, 2, 1] } },
    { mode: "sens", x: "sellPrice", y: null, out: "Lãi / lỗ ròng", range: { size: 7, x: [5, 1, 1] } },
    { mode: "sens", x: "sellPrice", y: "buyPrice", out: "Lãi / lỗ ròng", range: { size: 7, x: [1, 2, 1] } },
  ]) {
    M.ResultModes.applyShare(bad);
    M.ResultModes.refresh({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes });
    assert.equal(M.ResultModes.active(), "results", `expected fallback for ${JSON.stringify(bad)}`);
  }

  // Disabled on fn-performance (0 numeric inputs).
  const fnTab = M.SecApp.tabs().find(t => t.id === "fund");
  const perfSpec = fnTab.calcs.find(c => c.id === "fn-performance");
  const perfCtx = { tab: fnTab, profile: M.SecProfile.get(), app: M.SecApp };
  const perfVals = M.CalcRunner.defaults(perfSpec, perfCtx);
  const perfRes = M.CalcRunner.run(perfSpec, perfVals, perfCtx);
  M.ResultModes.applyShare({ mode: "sens", x: "x", y: null, out: "XIRR", range: { size: 7, x: [1, 2, 1] } });
  M.ResultModes.refresh({ ...perfCtx, spec: perfSpec, vals: perfVals, res: perfRes });
  assert.equal(M.ResultModes.active(), "results");
});
