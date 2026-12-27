// Unit tests for DrillOptions: 184 specs × 20 seeds, answer distribution, variant/target selection, and real-mistake explanations.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Calc, Num, I18n, Fin, Bond, Book, PriceRule } = loadCalculatorModules();

function loadDrillModules() {
  const ctx = vm.createContext({
    Calc, Num, I18n, Fin, Bond, Book, PriceRule,
    T: I18n.t,
    console, Math, Date, Set, Map,
  });
  vm.runInContext([
    read("js/features/exam-practice-and-order-book-parser.js"),
    read("js/features/exam-drill-options.js"),
    "globalThis.D = { ExamHelper, DrillOptions };",
  ].join("\n;\n"), ctx);
  return ctx.D;
}

const { ExamHelper, DrillOptions } = loadDrillModules();

function makeRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

test("DrillOptions.build: all 184 specs × 20 seeds yield 4 unique options, 1 valid answer, no NaN", () => {
  I18n.set("vi");
  assert.equal(Calc.all.length, 184, "expected 184 calculator specs");

  const ansDist = [0, 0, 0, 0];
  const rankDist = [0, 0, 0, 0];
  let total = 0, withWhy = 0;

  for (let si = 0; si < Calc.all.length; si++) {
    const spec = Calc.all[si];
    for (let seed = 1; seed <= 20; seed++) {
      const rng = makeRng(si * 1009 + seed * 97 + 13);
      const gen = DrillOptions.pickVariant(spec, rng);
      assert.equal(gen.res.errors.length, 0, `${spec.id} seed=${seed} had errors: ${gen.res.errors.join("; ")}`);
      const picked = DrillOptions.pickTarget(spec, gen.vals, gen.res, rng);
      assert.ok(picked, `${spec.id} seed=${seed} must have numeric target`);

      const mc = DrillOptions.build(spec, gen.vals, gen.res, picked.idx, rng);
      assert.ok(mc, `${spec.id} seed=${seed} build() returned null`);
      assert.equal(mc.options.length, 4, `${spec.id} seed=${seed} must have 4 options`);
      assert.ok(Number.isInteger(mc.answer) && mc.answer >= 0 && mc.answer <= 3, `${spec.id} seed=${seed} invalid answer index`);

      const texts = new Set();
      for (const opt of mc.options) {
        assert.ok(Number.isFinite(opt.value), `${spec.id} seed=${seed} non-finite value: ${opt.value}`);
        assert.ok(typeof opt.text === "string" && opt.text.length > 0, `${spec.id} seed=${seed} empty option text`);
        assert.ok(!/NaN|Infinity|undefined/.test(opt.text), `${spec.id} seed=${seed} bad option text: ${opt.text}`);
        assert.ok(!texts.has(opt.text), `${spec.id} seed=${seed} duplicate option text: ${opt.text}`);
        texts.add(opt.text);
        if (opt.why) withWhy++;
      }

      const correct = mc.options[mc.answer];
      assert.equal(correct.text, DrillOptions.fmtValue(picked.r), `${spec.id} seed=${seed} answer text mismatch`);
      assert.equal(correct.value, picked.r.v, `${spec.id} seed=${seed} answer value mismatch`);

      ansDist[mc.answer]++;
      const sortedVals = mc.options.map((o, i) => ({ v: o.value, i })).sort((a, b) => a.v - b.v);
      rankDist[sortedVals.findIndex(x => x.i === mc.answer)]++;
      total++;
    }
  }

  assert.equal(total, 184 * 20);
  // Each slot A–D should stay well within balanced bounds around 25% (920/3680).
  for (let i = 0; i < 4; i++) {
    const share = ansDist[i] / total;
    assert.ok(share > 0.21 && share < 0.29, `Answer slot ${i} imbalanced: ${share.toFixed(3)} (${ansDist.join(",")})`);
  }
  // Correct answer must frequently appear at min (0) and max (3), not always in the middle.
  assert.ok(rankDist[0] / total > 0.14, `Answer rarely smallest: ${rankDist.join(",")}`);
  assert.ok(rankDist[3] / total > 0.14, `Answer rarely largest: ${rankDist.join(",")}`);
  assert.ok(withWhy > total, `Expected many real-mistake explanations, got ${withWhy} across ${total} questions`);
});

test("DrillOptions.build handles default zero targets, negative P/L, and tiny integers", () => {
  I18n.set("vi");
  const rng = makeRng(2026);
  const waterfall = Calc.get("ps-default-waterfall");
  const wVals = Calc.defaults(waterfall);
  const wRes = Calc.run(waterfall, wVals);
  const zeroIdx = wRes.results.findIndex(r => r.text == null && r.v === 0);
  assert.ok(zeroIdx >= 0, "expected a zero metric on ps-default-waterfall");
  const wMc = DrillOptions.build(waterfall, wVals, wRes, zeroIdx, rng);
  assert.equal(new Set(wMc.options.map(o => o.text)).size, 4);
  assert.ok(wMc.options.every(o => Number.isFinite(o.value)));

  // Tiny integer d=0, v=1 fallback.
  const fakeSpec = { id: "tiny-int", fields: [] };
  const fakeRes = { results: [{ label: "Số lượng", v: 1, d: 0 }], errors: [] };
  const tinyMc = DrillOptions.build(fakeSpec, {}, fakeRes, 0, rng);
  assert.equal(new Set(tinyMc.options.map(o => o.text)).size, 4);
  assert.ok(tinyMc.options.every(o => Number.isFinite(o.value) && !/NaN/.test(o.text)));
});

test("DrillOptions produces meaningful mistake reasons and respects sign rules", () => {
  I18n.set("vi");
  // eq-gordon with basis=d0 should be able to produce the forgot (1+g) distractor.
  const gordon = Calc.get("eq-gordon");
  const gVals = { ...Calc.defaults(gordon), basis: "d0" };
  const gRes = Calc.run(gordon, gVals);
  let sawForgotG = false;
  for (let s = 1; s <= 40; s++) {
    const mc = DrillOptions.build(gordon, gVals, gRes, 0, makeRng(s));
    if (mc.options.some(o => /\(1 \+ g\)/.test(o.why))) { sawForgotG = true; break; }
  }
  assert.ok(sawForgotG, "eq-gordon should include forgot (1+g) explanation");

  // capm should be able to produce wrong mk variant explanation.
  const capm = Calc.get("capm");
  const cVals = Calc.defaults(capm);
  const cRes = Calc.run(capm, cVals);
  let sawMk = false;
  for (let s = 1; s <= 40; s++) {
    const mc = DrillOptions.build(capm, cVals, cRes, 0, makeRng(s));
    if (mc.options.some(o => o.why.includes("Rm"))) { sawMk = true; break; }
  }
  assert.ok(sawMk, "capm should include Rm / Rm − Rf explanation");

  // bond-price (positive non-P/L) should never include negative distractors across 40 seeds.
  const bond = Calc.get("bond-price");
  const bVals = Calc.defaults(bond);
  const bRes = Calc.run(bond, bVals);
  for (let s = 1; s <= 40; s++) {
    const mc = DrillOptions.build(bond, bVals, bRes, 0, makeRng(s));
    assert.ok(mc.options.every(o => o.value > 0), "bond-price options must all be positive");
  }

  // bond-reinvest (m=2 differs > 3% from m=1) should include the m=1 explanation.
  const reinvest = Calc.get("bond-reinvest");
  const rVals = Calc.defaults(reinvest);
  const rRes = Calc.run(reinvest, rVals);
  let sawM1 = false;
  for (let s = 1; s <= 40; s++) {
    const mc = DrillOptions.build(reinvest, rVals, rRes, 0, makeRng(s));
    if (mc.options.some(o => /m = 1/.test(o.why))) { sawM1 = true; break; }
  }
  assert.ok(sawM1, "bond-reinvest with m=2 should include m=1 explanation");

  // dv-option (P/L) is allowed to produce opposite-sign distractor.
  const dvOpt = Calc.get("dv-option");
  const dVals = Calc.defaults(dvOpt);
  const dRes = Calc.run(dvOpt, dVals);
  let sawFlip = false;
  for (let s = 1; s <= 60; s++) {
    const mc = DrillOptions.build(dvOpt, dVals, dRes, 0, makeRng(s));
    if (mc.options.some(o => /ngược dấu/.test(o.why))) { sawFlip = true; break; }
  }
  assert.ok(sawFlip, "dv-option P/L should allow opposite-sign explanation");
});

test("DrillOptions.pickVariant recovers from the 3 invalid non-default sel options", () => {
  I18n.set("vi");
  const rng = makeRng(99);
  for (const id of ["fsa-leverage-identity", "law-ctck-capital-staff", "ta-pattern"]) {
    const spec = Calc.get(id);
    for (let i = 0; i < 30; i++) {
      const gen = DrillOptions.pickVariant(spec, rng);
      assert.equal(gen.res.errors.length, 0, `${id} iter=${i} failed: ${gen.res.errors.join("; ")}`);
      assert.ok(ExamHelper.numericResults(gen.res).length > 0, `${id} iter=${i} missing numeric results`);
    }
  }
});

test("DrillOptions.pickTarget skips duplicate labels and input echoes when alternatives exist", () => {
  I18n.set("vi");
  const fakeSpec = { id: "echo-test", fields: [{ k: "x", type: "num" }] };
  const fakeRes = {
    errors: [],
    results: [
      { label: "A", v: 100, d: 0 },
      { label: "B", v: 200, d: 0 },
      { label: "B", v: 300, d: 0 },
    ],
  };
  const rng = makeRng(7);
  for (let i = 0; i < 20; i++) {
    const p = DrillOptions.pickTarget(fakeSpec, { x: 100 }, fakeRes, rng);
    assert.equal(p.idx, 1, "should skip input echo (index 0) and keep first unique B (index 1)");
  }
});

test("DrillOptions works cleanly in EN locale", () => {
  I18n.set("en");
  const capm = Calc.get("capm");
  const vals = Calc.defaults(capm);
  const res = Calc.run(capm, vals);
  const mc = DrillOptions.build(capm, vals, res, 0, makeRng(5));
  assert.equal(mc.options.length, 4);
  assert.ok(mc.options.every(o => !/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(o.why)), "EN explanations must not leak Vietnamese");
  I18n.set("vi");
});

test("distractor reasons only blame a period on period fields and only flip metrics that can be negative", () => {
  I18n.set("vi");
  const notPeriod = /"(Giá thực hiện|Số hợp đồng|Số CP|Hệ số nhân|Số lần độ lệch chuẩn)/;
  const signed = new Set(), flipped = new Set();
  let sawPeriod = false;
  Calc.all.forEach((spec, si) => {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = makeRng(si * 733 + seed * 41);
      const gen = DrillOptions.pickVariant(spec, rng);
      const picked = DrillOptions.pickTarget(spec, gen.vals, gen.res, rng);
      for (const o of DrillOptions.build(spec, gen.vals, gen.res, picked.idx, rng).options) {
        if (/tính (dư|thiếu) 1 kỳ/.test(o.why)) { sawPeriod = true; assert.ok(!notPeriod.test(o.why), spec.id + ": " + o.why); }
        if (/ngược dấu/.test(o.why)) flipped.add(picked.r.label);
      }
      if (/lãi suất|^M2$|^phí|^tiền lãi|^lãi tích|^lãi repo|^ROE|bảo lãnh dự kiến/i.test(picked.r.label)) signed.add(picked.r.label);
    }
  });
  assert.ok(sawPeriod, "real period fields must keep the ±1 period distractor");
  assert.ok(signed.size > 5, "sample must cover never-negative metrics");
  for (const l of signed) assert.ok(!flipped.has(l), "sign flip on a never-negative metric: " + l);
  assert.ok(flipped.has("NPV") && [...flipped].some(l => /^(Tổng )?Lãi \/ lỗ/.test(l)), "real P/L metrics keep the sign flip");
});
