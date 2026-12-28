const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

test("CalcRunner.run clones inputs, catches thrown errors, and exposes visible numeric inputs/outputs", () => {
  const M = loadModules({ tabs: true });
  const bondTab = M.SecApp.tabs().find(t => t.id === "bond");
  const priceSpec = bondTab.calcs.find(c => c.id === "bond-price-from-yield");
  const ctx = { tab: bondTab, profile: M.SecProfile.get(), app: M.SecApp };
  const base = M.CalcRunner.defaults(priceSpec, ctx);
  const snap = JSON.stringify(base);

  const res = M.CalcRunner.run(priceSpec, base, ctx);
  assert.equal(JSON.stringify(base), snap, "input must not be mutated");
  assert.equal(res.errors.length, 0);

  const ins = M.CalcRunner.inputs(priceSpec, base);
  assert.ok(ins.some(f => f.k === "yieldRate" && f.type === "pct"));
  assert.ok(!ins.some(f => f.k === "tradeDate"), "hidden showWhen field must be excluded");

  const outs = M.CalcRunner.outputs(res);
  assert.ok(outs.some(o => o.label === "Giá gộp lãi (Dirty Price)"));
  assert.ok(!outs.some(o => o.label.includes("Kỳ coupon")), "text result must be excluded");

  const badSpec = { id: "boom", run() { throw new Error("kaboom"); } };
  const badRes = M.CalcRunner.run(badSpec, {}, ctx);
  assert.equal(badRes.thrown, true);
  assert.equal(badRes.errors[0], "kaboom");

  const fnTab = M.SecApp.tabs().find(t => t.id === "fund");
  const perfSpec = fnTab.calcs.find(c => c.id === "fn-performance");
  const perfVals = M.CalcRunner.defaults(perfSpec, { tab: fnTab, profile: M.SecProfile.get(), app: M.SecApp });
  assert.equal(M.CalcRunner.inputs(perfSpec, perfVals).length, 0, "fn-performance has 0 numeric inputs");
});

test("GoalSeek benchmark across all 33 calculators meets >= 490/534 pairs and explains every failure", () => {
  const M = loadModules({ tabs: true });
  let nCalc = 0, okCalc = 0, pairs = 0, okPairs = 0;
  const unsolved = [];
  const slow = [];

  for (const t of M.SecApp.tabs()) {
    const ctx = { tab: t, profile: M.SecProfile.get(), app: M.SecApp };
    for (const c of t.calcs) {
      nCalc++;
      const base = M.CalcRunner.defaults(c, ctx);
      const r0 = M.CalcRunner.run(c, base, ctx);
      const nums = Object.keys(base).filter(k => typeof base[k] === "number" && base[k] !== 0);
      const labels = M.CalcRunner.outputs(r0).map(o => o.label);
      let calcOk = false;

      for (const k of nums) {
        const field = (c.fields || []).find(f => f.k === k);
        const integer = M.CalcRunner.isIntegerField(field);
        for (const l of labels) {
          const f = x => M.CalcRunner.outputValue(M.CalcRunner.run(c, { ...base, [k]: x }, ctx), l);
          const y0 = f(base[k]);
          const x1 = base[k] * 1.02;
          const y1 = f(x1);
          if (!Number.isFinite(y0) || !Number.isFinite(y1) || Math.abs(y1 - y0) <= Math.abs(y0) * 1e-6 + 1e-9) continue;
          pairs++;
          const t0 = performance.now();
          const sol = M.GoalSeek.solve({ f, x0: base[k], target: y1, integer });
          const ms = performance.now() - t0;
          if (ms > 100) slow.push(`${c.id}.${k}->${l}: ${ms.toFixed(1)}ms`);

          if (sol.ok) {
            const best = sol.roots[0];
            const verified = f(best.x);
            assert.ok(Number.isFinite(verified), `${c.id}.${k}->${l} returned unverified root`);
            assert.ok(Math.abs(verified - best.y) <= 1e-9, `${c.id}.${k}->${l} root.y does not match real re-evaluation`);
            if (Math.abs(verified - y1) <= Math.max(1, Math.abs(y1)) * 2e-3) {
              okPairs++;
              calcOk = true;
            } else {
              assert.equal(best.approx, true, `${c.id}.${k}->${l} outside tolerance must be marked approx`);
              unsolved.push({ id: `${c.id}.${k}->${l}`, reason: "approx-integer", range: sol.range });
            }
          } else {
            assert.ok(["unreachable", "no_match", "no_valid_eval"].includes(sol.reason), `missing reason for ${c.id}.${k}->${l}`);
            unsolved.push({ id: `${c.id}.${k}->${l}`, reason: sol.reason, range: sol.range });
          }
        }
      }
      if (calcOk) okCalc++;
    }
  }

  console.log(`GoalSeek 33-calc benchmark: ${okCalc}/${nCalc} calcs, ${okPairs}/${pairs} pairs, unsolved=${unsolved.length}`);
  if (unsolved.length) console.log("Unsolved sample:", unsolved.map(u => `${u.id} (${u.reason})`).join("; "));
  assert.ok(okCalc >= 31, `expected >= 31/33 calcs solvable, got ${okCalc}/${nCalc}`);
  assert.ok(okPairs >= 490, `expected >= 490/${pairs} pairs solvable, got ${okPairs}/${pairs}`);
  assert.equal(pairs, 534, `pair count changed from baseline 534: ${pairs}`);
});

test("GoalSeek reference cases: eq-trade-fee breakeven and bond-price-from-yield round-trip", () => {
  const M = loadModules({ tabs: true });

  // 1. eq-trade-fee: sellPrice for Lãi / lỗ ròng = 0 matches Giá bán hoà vốn ước tính within 1 VND.
  const eqTab = M.SecApp.tabs().find(t => t.id === "equity");
  const feeSpec = eqTab.calcs.find(c => c.id === "eq-trade-fee");
  const eqCtx = { tab: eqTab, profile: M.SecProfile.get(), app: M.SecApp };
  const eqVals = M.CalcRunner.defaults(feeSpec, eqCtx);
  const eqRes = M.CalcRunner.run(feeSpec, eqVals, eqCtx);
  const breakeven = M.CalcRunner.outputValue(eqRes, "Giá bán hoà vốn ước tính");
  assert.ok(Number.isFinite(breakeven));
  const eqSol = M.GoalSeek.solve({
    f: x => M.CalcRunner.outputValue(M.CalcRunner.run(feeSpec, { ...eqVals, sellPrice: x }, eqCtx), "Lãi / lỗ ròng"),
    x0: eqVals.sellPrice,
    target: 0,
  });
  assert.equal(eqSol.ok, true);
  assert.ok(Math.abs(eqSol.roots[0].x - breakeven) <= 1, `breakeven mismatch: ${eqSol.roots[0].x} vs ${breakeven}`);
  assert.ok(Math.abs(eqSol.roots[0].y) <= 1, `net P&L at breakeven should be ~0, got ${eqSol.roots[0].y}`);

  // 2. bond-price-from-yield: yieldRate for dirty price recovers the original yield.
  const bondTab = M.SecApp.tabs().find(t => t.id === "bond");
  const priceSpec = bondTab.calcs.find(c => c.id === "bond-price-from-yield");
  const bCtx = { tab: bondTab, profile: M.SecProfile.get(), app: M.SecApp };
  const bVals = M.CalcRunner.defaults(priceSpec, bCtx);
  const targetYield = 0.0825;
  const targetDirty = M.CalcRunner.outputValue(M.CalcRunner.run(priceSpec, { ...bVals, yieldRate: targetYield }, bCtx), "Giá gộp lãi (Dirty Price)");
  const bSol = M.GoalSeek.solve({
    f: x => M.CalcRunner.outputValue(M.CalcRunner.run(priceSpec, { ...bVals, yieldRate: x }, bCtx), "Giá gộp lãi (Dirty Price)"),
    x0: bVals.yieldRate,
    target: targetDirty,
  });
  assert.equal(bSol.ok, true);
  assert.ok(Math.abs(bSol.roots[0].x - targetYield) < 1e-6, `yield mismatch: ${bSol.roots[0].x} vs ${targetYield}`);
});

test("GoalSeek handles integer snapping (approx), multiple roots (closest first), and unreachable range", () => {
  const M = loadModules();

  // Integer snapping where exact target 10 cannot be hit by y = 3 * x.
  const intSol = M.GoalSeek.solve({ f: x => 3 * x, x0: 2, target: 10, integer: true });
  assert.equal(intSol.ok, true);
  assert.equal(intSol.roots[0].x, 3);
  assert.equal(intSol.roots[0].y, 9);
  assert.equal(intSol.roots[0].approx, true);

  // Multiple roots: x^2 - 4 = 0 starting at x0 = 1.5 -> +2 must come before -2.
  const multi = M.GoalSeek.solve({ f: x => x * x, x0: 1.5, target: 4 });
  assert.equal(multi.ok, true);
  assert.ok(multi.roots.length >= 2);
  assert.ok(Math.abs(multi.roots[0].x - 2) < 1e-6);
  assert.ok(Math.abs(multi.roots[1].x - (-2)) < 1e-6);

  // Unreachable target: x^2 + 10 >= 10, asking for 5 reports exact range.
  const miss = M.GoalSeek.solve({ f: x => x * x + 10, x0: 2, target: 5 });
  assert.equal(miss.ok, false);
  assert.equal(miss.reason, "unreachable");
  assert.ok(miss.range && miss.range.minY >= 10);
});

test("ResultModes disables goal seek on fn-performance, validates share tool payload, and keeps old links working", () => {
  const M = loadModules({ tabs: true });
  const eqTab = M.SecApp.tabs().find(t => t.id === "equity");
  const feeSpec = eqTab.calcs.find(c => c.id === "eq-trade-fee");
  const eqCtx = { tab: eqTab, profile: M.SecProfile.get(), app: M.SecApp };
  const eqVals = M.CalcRunner.defaults(feeSpec, eqCtx);
  const eqRes = M.CalcRunner.run(feeSpec, eqVals, eqCtx);

  // Valid share tool restores goal mode.
  assert.equal(M.ResultModes.applyShare({ mode: "goal", out: "Lãi / lỗ ròng", in: "sellPrice", target: 0 }), true);
  M.ResultModes.refresh({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes });
  assert.equal(M.ResultModes.active(), "goal");
  assert.deepEqual({ ...M.ResultModes.getShare({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes }) }, {
    mode: "goal",
    out: "Lãi / lỗ ròng",
    in: "sellPrice",
    target: 0,
  });

  // Malformed or mismatched tool falls back cleanly to results mode.
  for (const bad of [
    null,
    { mode: "unknown" },
    { mode: "goal", out: "Lãi / lỗ ròng", in: "sellPrice", target: "bad" },
    { mode: "goal", out: "Missing output", in: "sellPrice", target: 0 },
    { mode: "goal", out: "Lãi / lỗ ròng", in: "missingInput", target: 0 },
  ]) {
    M.ResultModes.applyShare(bad);
    M.ResultModes.refresh({ ...eqCtx, spec: feeSpec, vals: eqVals, res: eqRes });
    assert.equal(M.ResultModes.active(), "results", `expected fallback for ${JSON.stringify(bad)}`);
  }

  // fn-performance has no numeric inputs -> goal mode disabled & falls back to results.
  const fnTab = M.SecApp.tabs().find(t => t.id === "fund");
  const perfSpec = fnTab.calcs.find(c => c.id === "fn-performance");
  const perfCtx = { tab: fnTab, profile: M.SecProfile.get(), app: M.SecApp };
  const perfVals = M.CalcRunner.defaults(perfSpec, perfCtx);
  const perfRes = M.CalcRunner.run(perfSpec, perfVals, perfCtx);
  M.ResultModes.applyShare({ mode: "goal", out: "XIRR", in: "x", target: 0.1 });
  M.ResultModes.refresh({ ...perfCtx, spec: perfSpec, vals: perfVals, res: perfRes });
  assert.equal(M.ResultModes.active(), "results");

  // Old share link without tool still opens cleanly in results mode.
  assert.equal(M.SecApp.applyShare({ v: 1, tab: "equity", calc: "eq-trade-fee", inputs: eqVals }), true);
  assert.equal(M.ResultModes.active(), "results");
});

test("SecLink backup/restore reverts Goal Seek apply cleanly", () => {
  const M = loadModules({ tabs: true });
  const eqTab = M.SecApp.tabs().find(t => t.id === "equity");
  const feeSpec = eqTab.calcs.find(c => c.id === "eq-trade-fee");
  const eqVals = M.CalcRunner.defaults(feeSpec, { tab: eqTab, profile: M.SecProfile.get(), app: M.SecApp });
  const origPrice = eqVals.sellPrice;
  assert.equal(M.SecApp.applyShare({ v: 1, tab: "equity", calc: "eq-trade-fee", inputs: eqVals }), true);
  const before = M.SecApp.snapshot();
  M.SecLink.keepBackup(before);
  M.SecApp.applyShare({ v: 1, tab: "equity", calc: "eq-trade-fee", inputs: { ...eqVals, sellPrice: 35140 } });
  assert.equal(M.SecApp.snapshot().inputs.sellPrice, 35140);
  const restored = M.SecLink.popBackup();
  assert.equal(restored.inputs.sellPrice, origPrice);
});
