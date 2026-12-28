// Tests for BatchRun (Phase 06): all 32 calculators VI/EN sample round-trip, regional parsing, rate coefficients, duplicate labels, strict row errors, chunked cancel, and privacy.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const runChunkedAsync = (M, opts) => new Promise(resolve => {
  M.BatchRun.runChunked({ ...opts, onDone: resolve });
});

function allCalcsWithCtx(M) {
  return M.SecApp.tabs().flatMap(tab =>
    tab.calcs.map(spec => ({ tab, spec, ctx: { tab, profile: M.SecProfile.get(), app: M.SecApp } }))
  );
}

test("BatchRun sample header round-trip matches Results mode for all 32 calculators in VI and EN", async () => {
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    const items = allCalcsWithCtx(M);
    assert.equal(items.length, 32, `${lang}: expected 32 calculators`);
    for (const { spec, ctx } of items) {
      const vals = M.CalcRunner.defaults(spec, ctx);
      const base = M.CalcRunner.run(spec, vals, ctx);
      assert.equal(base.errors.length, 0, `${lang} ${spec.id}: base defaults had errors: ${base.errors.join("; ")}`);
      const sample = M.BatchRun.sampleRow(spec, vals);
      const parsed = M.BatchRun.parse(sample.tsv, spec, vals);
      assert.equal(parsed.ok, true, `${lang} ${spec.id}: sample parse failed: ${parsed.error}`);
      assert.equal(parsed.rows.length, 1, `${lang} ${spec.id}: expected 1 sample row`);
      assert.equal(parsed.rows[0].error, "", `${lang} ${spec.id}: sample row error: ${parsed.rows[0].error}`);
      const batch = await runChunkedAsync(M, { parsed, spec, ctx });
      assert.equal(batch.okCount, 1, `${lang} ${spec.id}: batch error: ${batch.rows[0]?.error}`);
      for (const r of base.results) {
        const got = batch.rows[0].valuesByLabel[r.label];
        assert.ok(got, `${lang} ${spec.id}: missing output "${r.label}"`);
        if (r.text != null) {
          assert.equal(String(got.text), String(r.text), `${lang} ${spec.id} "${r.label}" text mismatch`);
        } else {
          assert.ok(Math.abs(got.v - r.v) <= Math.max(1e-9, Math.abs(r.v) * 1e-9), `${lang} ${spec.id} "${r.label}": got ${got.v}, want ${r.v}`);
        }
      }
    }
  }
});

test("BatchRun parses bond-price-from-yield with Mã, Lợi suất, Ngày đáo hạn identically in VI and EN", async () => {
  const table = "Mã, Lợi suất, Ngày đáo hạn\nTP1, 9,5, 15/09/2028\nTP2, 9.5, 15/09/2028";
  const runs = {};
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    const { spec, ctx } = allCalcsWithCtx(M).find(x => x.spec.id === "bond-price-from-yield");
    const vals = M.CalcRunner.defaults(spec, ctx);
    const parsed = M.BatchRun.parse(table, spec, vals);
    assert.equal(parsed.ok, true, `${lang}: ${parsed.error}`);
    assert.equal(parsed.nameCol.header, "Mã");
    assert.deepEqual(Array.from(parsed.mapped, m => m.field.k), ["yieldRate", "maturity"]);
    const batch = await runChunkedAsync(M, { parsed, spec, ctx });
    assert.equal(batch.okCount, 2, `${lang}: ${batch.rows.map(r => r.error).join(" | ")}`);
    const row0 = Array.from(batch.rows[0].res.results, r => r.v);
    const row1 = Array.from(batch.rows[1].res.results, r => r.v);
    assert.deepEqual(row0, row1, `${lang}: 9,5 and 9.5 must give identical results`);
    runs[lang] = Array.from(batch.rows, r => Array.from(r.res.results).filter(x => x.text == null).map(x => x.v));
  }
  assert.deepEqual(runs.vi, runs.en, "VI and EN results must be identical");
});

test("BatchRun reads coefficient fields with rate:true as decimals (1,8179 -> 1.8179, not 18179)", async () => {
  const rateFields = [
    ["eq-ex-rights", ["stockDiv", "bonusRatio", "rightsRatio", "splitOld", "splitNew"]],
    ["eq-margin-cost", ["overdueMult"]],
    ["dv-futures-mtm", ["taxImFactor", "cf"]],
    ["dv-futures-margin", ["taxImFactor"]],
    ["dv-futures-basis-expiry", ["cf"]],
    ["dv-beta-hedge", ["portfolioBeta", "targetBeta"]],
    ["dv-cw-metrics", ["ratio"]],
    ["dv-cw-settlement", ["ratio"]],
    ["dv-cw-bsm", ["ratio"]],
  ];
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ tabs: true, lang });
    const items = allCalcsWithCtx(M);
    for (const [id, keys] of rateFields) {
      const { spec } = items.find(x => x.spec.id === id);
      for (const k of keys) {
        const f = spec.fields.find(x => x.k === k);
        assert.equal(f.rate, true, `${id}.${k} must have rate: true`);
      }
    }
    const { spec, ctx } = items.find(x => x.spec.id === "dv-cw-metrics");
    const vals = M.CalcRunner.defaults(spec, ctx);
    const text = "Mã\tTỷ lệ chuyển đổi\tGiá thực hiện (K)\nCW1\t1,8179\t50000\nCW2\t1.8179\t50000";
    const parsed = M.BatchRun.parse(text, spec, vals);
    assert.equal(parsed.ok, true, `${lang}: ${parsed.error}`);
    assert.equal(parsed.rows[0].vals.ratio, 1.8179);
    assert.equal(parsed.rows[1].vals.ratio, 1.8179);
    const batch = await runChunkedAsync(M, { parsed, spec, ctx });
    assert.equal(batch.okCount, 2);
    const want = M.CalcRunner.run(spec, { ...vals, ratio: 1.8179, strike: 50000 }, ctx);
    assert.equal(batch.rows[0].res.results[0].v, want.results[0].v);
    assert.equal(batch.rows[1].res.results[0].v, want.results[0].v);
  }
});

test("BatchRun flags duplicate field labels, unmatched columns, and never silently falls back on bad cells", async () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  // Duplicate label spec
  const dupSpec = {
    id: "dup-test",
    title: "Dup test",
    fields: [
      { k: "buyPx", label: "Giá", type: "num", def: 10 },
      { k: "sellPx", label: "Giá", type: "num", def: 20 },
    ],
    run: v => ({ results: [M.R("Diff", v.sellPx - v.buyPx, 0, "")], errors: [], warnings: [], steps: [], formula: [] }),
  };
  const dupParsed = M.BatchRun.parse("Giá\n15", dupSpec, { buyPx: 10, sellPx: 20 });
  assert.equal(dupParsed.ok, false);
  assert.match(dupParsed.error, /buyPx/);
  assert.match(dupParsed.error, /sellPx/);
  // Using field keys works cleanly
  const keyParsed = M.BatchRun.parse("buyPx\tsellPx\n15\t25", dupSpec, { buyPx: 10, sellPx: 20 });
  assert.equal(keyParsed.ok, true);
  const keyRes = await runChunkedAsync(M, { parsed: keyParsed, spec: dupSpec, ctx: {} });
  assert.equal(keyRes.rows[0].valuesByLabel.Diff.v, 10);

  // Strict row errors on bond-price-from-yield: bad number, bad date, bad select, blank required, blank optional, ignored extra col
  const { spec, ctx } = allCalcsWithCtx(M).find(x => x.spec.id === "bond-price-from-yield");
  const vals = M.CalcRunner.defaults(spec, ctx);
  const text = [
    "Mã\tKhách\tLợi suất\tNgày đáo hạn\tTần suất trả lãi\tNgày ĐKCC (tuỳ chọn)",
    "OK\tAn\t6,5\t15/06/2029\t2\t",
    "BAD_NUM\tBinh\tabc\t15/06/2029\t2\t",
    "BAD_DATE\tChi\t6,5\t32/13/2029\t2\t",
    "BAD_SEL\tDung\t6,5\t15/06/2029\t99\t",
    "BLANK_REQ\tEm\t\t15/06/2029\t2\t",
  ].join("\n");
  const parsed = M.BatchRun.parse(text, spec, vals);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.nameCol.header, "Mã");
  assert.deepEqual(Array.from(parsed.ignored), ["Khách"]);
  assert.equal(parsed.rows[0].error, "");
  assert.equal(parsed.rows[0].vals.recordDate, "");
  assert.match(parsed.rows[1].error, /Dòng 3/);
  assert.match(parsed.rows[2].error, /Dòng 4/);
  assert.match(parsed.rows[3].error, /Dòng 5/);
  assert.match(parsed.rows[4].error, /Dòng 6/);
  const batch = await runChunkedAsync(M, { parsed, spec, ctx });
  assert.equal(batch.okCount, 1);
  assert.equal(batch.errCount, 4);
  assert.equal(batch.rows[0].ok, true);
  assert.equal(batch.rows[1].ok, false);
});

test("BatchRun runs 2000 rows in chunks, stops cleanly on cancel, and keeps completed rows", async () => {
  const M = loadModules({ tabs: true, lang: "vi" });
  const { spec, ctx } = allCalcsWithCtx(M).find(x => x.spec.id === "bond-price-from-yield");
  const vals = M.CalcRunner.defaults(spec, ctx);
  const lines = ["Mã\tLợi suất"];
  for (let i = 1; i <= 2005; i++) lines.push(`B${i}\t${(5 + (i % 50) * 0.1).toFixed(2)}`);
  const parsed = M.BatchRun.parse(lines.join("\n"), spec, vals);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.rows.length, 2000);

  let cancel = false, progressCalls = 0;
  const result = await runChunkedAsync(M, {
    parsed, spec, ctx, chunkMs: 2,
    isCancelled: () => cancel,
    onProgress: () => { progressCalls++; if (progressCalls === 1) cancel = true; },
  });
  assert.equal(result.stopped, true);
  assert.ok(result.done > 0 && result.done < 2000, `expected partial completion, got ${result.done}`);
  assert.equal(result.rows.length, result.done);
  assert.equal(result.okCount, result.done);

  // Privacy & formula guard in export
  const batchMode = M.ResultModes.list().find(m => m.id === "batch");
  assert.ok(batchMode, "batch mode registered");
  assert.equal(batchMode.getShare(), null);
  const exp = M.BatchRun.buildExport(parsed, result);
  exp.rows[0][1] = "=SUM(A1:A2)";
  const csv = M.SecTable.csv(exp.headers, exp.rows);
  assert.match(csv, /'=SUM\(A1:A2\)/);
});

test("no duplicate top-level const with BatchRun modules", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const tpl = fs.readFileSync(path.join(root, "vn-securities-calculator.template.html"), "utf8");
  const files = [...tpl.matchAll(/@include (\S+\.js)/g)].map(m => m[1]);
  for (const tab of ["bond", "equity", "deriv", "fund"]) {
    const p = fs.readFileSync(path.join(root, `partials/tab-${tab}-includes.html`), "utf8");
    for (const m of p.matchAll(/@include (\S+\.js)/g)) files.push(m[1]);
  }
  const seen = new Map();
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    for (const m of src.matchAll(/^const ([A-Za-z_$][\w$]*)\s*=/gm)) {
      assert.equal(seen.has(m[1]), false, `duplicate const ${m[1]} in ${f} and ${seen.get(m[1])}`);
      seen.set(m[1], f);
    }
  }
});
