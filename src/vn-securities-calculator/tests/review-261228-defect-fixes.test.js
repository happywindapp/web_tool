// Regression tests for the 17 defects found in the 2026-12-28 review.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const setup = (lang = "vi") => {
  const M = loadModules({ tabs: true, lang });
  const calcs = M.SecApp.tabs().flatMap(t => t.calcs);
  const ctx = { profile: M.SecProfile.get(), app: M.SecApp };
  const by = id => calcs.find(c => c.id === id);
  const def = id => M.CalcRunner.defaults(by(id), ctx);
  const run = (id, over = {}) => M.CalcRunner.run(by(id), { ...def(id), ...over }, ctx);
  return { M, ctx, by, def, run };
};
const plain = x => JSON.parse(JSON.stringify(x));
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test("#1 CW: ex-date after maturity leaves all closing prices untouched, ex-date on maturity adjusts them", () => {
  const { M, run, def } = setup();
  const base = run("dv-cw-settlement"), mat = M.DayCount.toJd(def("dv-cw-settlement").maturityDate);
  const at = shift => run("dv-cw-settlement", { exDate: M.DayCount.toVn(mat + shift), refBefore: 30000, refAfter: 24000 });
  for (const shift of [1, 5, 30]) {
    const r = at(shift);
    assert.deepEqual(r.results.map(x => x.v), base.results.map(x => x.v), `shift ${shift}`);
    assert.ok(r.steps.some(s => s.includes("nằm sau ngày đáo hạn")));
    assert.ok(!r.steps.some(s => s.includes("Không có phiên nào")));
  }
  assert.notDeepEqual(at(0).results.map(x => x.v), base.results.map(x => x.v));
});

const TERMS_A = { par: 100000, redemption: 110000, rate: 0.1, frequency: "2", issue: "15/03/2025", firstCoupon: "15/12/2025", maturity: "15/03/2030", basis: "1" };
const TERMS_B = { par: 100000, rate: 0.08, frequency: "2", issue: "15/03/2025", maturity: "15/03/2030", basis: "1" };

test("#2 bond book: loading a profile clears optional terms left by the previous bond", () => {
  const { M, by, def } = setup();
  const spec = by("bond-price-from-yield"), { applyTerms, diffTerms } = M.BondBook;
  const afterA = applyTerms(spec, def(spec.id), TERMS_A).vals;
  assert.ok(diffTerms(spec, afterA, TERMS_B).some(d => d.k === "redemption"));
  const afterB = applyTerms(spec, afterA, TERMS_B).vals;
  assert.deepEqual(plain(afterB), plain(applyTerms(spec, def(spec.id), TERMS_B).vals));
  assert.equal(afterB.redemption, "");
  assert.equal(afterB.firstCoupon, "");
  assert.equal(diffTerms(spec, afterB, TERMS_B).length, 0);
});

test("#2 bond book: rule terms fall back to the calculator default, missing core terms are kept and reported", () => {
  const { M, by, def } = setup();
  const spec = by("bond-cashflow"), { applyTerms, missingTerms } = M.BondBook;
  const r = applyTerms(spec, { ...def(spec.id), adjustRule: "preceding", recordDaysBefore: 9, basis: "0" }, { par: 100000, maturity: "15/03/2030" });
  assert.equal(r.vals.adjustRule, "following");
  assert.equal(r.vals.recordDaysBefore, 5);
  assert.equal(r.vals.basis, "0");
  assert.deepEqual(plain(missingTerms(spec, { par: 100000, maturity: "15/03/2030" })).map(x => x.k).sort(), ["basis", "frequency", "rate"]);
  assert.deepEqual(plain(missingTerms(spec, TERMS_B)), []);
});

const BOND_HDR = "Mã TP;Chiều;KL;Thanh toán;Giá sạch";

test("#3 bond batch: accrued interest uses issue and first coupon dates from the profile", () => {
  const { M, ctx } = setup();
  const t = { bondType: "tprl", par: 100000, rate: 0.09, frequency: "2", issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028", basis: "3" };
  assert.equal(M.BondBook.upsert("ODD28", t).ok, true);
  const r = M.SecBatch.batchBond(BOND_HDR + "\nODD28;SELL;10;15/05/2026;100500", ctx.profile);
  assert.deepEqual(plain(r.errors), []);
  const jd = M.DayCount.toJd, terms = { par: 100000, rate: 0.09, frequency: 2, basis: 3, maturity: jd(t.maturity), settlement: jd("15/05/2026") };
  assert.equal(r.rows[0].ai, M.BondPricing.accruedInterest({ ...terms, issue: jd(t.issue), firstCoupon: jd(t.firstCoupon) }).rounded);
  assert.notEqual(r.rows[0].ai, M.BondPricing.accruedInterest(terms).rounded);
});

test("#4 bond batch: a missing coupon or frequency is a line error, a missing basis is noted", () => {
  const { M, ctx } = setup();
  const base = { bondType: "tprl", par: 100000, maturity: "15/06/2028" };
  M.BondBook.upsert("NOCPN", base);
  M.BondBook.upsert("NOFREQ", { ...base, rate: 0.09 });
  M.BondBook.upsert("NOBASIS", { ...base, rate: 0.09, frequency: "2" });
  M.BondBook.upsert("ZERO", { ...base, rate: 0, basis: "3" });
  const line = s => `\n${s};SELL;10;15/05/2026;100500`;
  const r = M.SecBatch.batchBond(BOND_HDR + line("NOCPN") + line("NOFREQ") + line("NOBASIS") + line("ZERO"), ctx.profile);
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0], /NOCPN.*coupon/);
  assert.match(r.errors[1], /NOFREQ.*tần suất/);
  assert.deepEqual(plain(r.rows.map(x => x.sym)), ["NOBASIS", "ZERO"]);
  assert.ok(r.notes.some(n => n.includes("NOBASIS") && !n.includes("ZERO")));
  const plainTable = M.SecBatch.batchBond("tprl;SELL;10;100000000;;2;15/09/2028;19/06/2026;100500000;3", ctx.profile);
  assert.equal(plainTable.rows.length, 0);
  assert.equal(plainTable.errors.length, 1);
});

test("#5 WAC: broker tax that already contains the dividend-share tax is not topped up", () => {
  const { M } = setup();
  const tax = t => M.EquityFeesWac.wacAndPnl({
    brokerFeeRate: 0.0015,
    trades: [
      { side: "BUY", qty: 9900, price: 90000, fee: 0, tax: 0 },
      { side: "DIV_STOCK", qty: 100, price: 0, fee: 0, tax: 0 },
      { side: "SELL", qty: 10000, price: 100000, fee: 0, tax: t },
    ],
  }).value.totalTaxes;
  assert.equal(tax(1050000), 1050000);
  assert.equal(tax(1000000), 1050000);
});

test("WAC: the dividend-share tax line is shown whether the broker tax includes it or not", () => {
  const { M } = setup();
  const part = t => M.EquityFeesWac.wacAndPnl({
    brokerFeeRate: 0.0015,
    trades: [
      { side: "BUY", qty: 9900, price: 90000, fee: 0, tax: 0 },
      { side: "DIV_STOCK", qty: 100, price: 0, fee: 0, tax: 0 },
      { side: "SELL", qty: 10000, price: 100000, fee: 0, tax: t },
    ],
  }).value.divStockTax;
  for (const t of [1050000, 1000000, undefined]) assert.equal(part(t), 50000, String(t));
});

test("goal seek: a flat stretch is one solution with its range, isolated roots stay separate", () => {
  const { M } = setup();
  const flat = M.GoalSeek.solve({ f: () => 100, x0: 5, target: 100 });
  assert.equal(flat.roots.length, 1);
  assert.equal(flat.roots[0].x, 5);
  assert.ok(flat.roots[0].flat.from < 0 && flat.roots[0].flat.to > 5);
  const capped = M.GoalSeek.solve({ f: x => Math.min(x, 10), x0: 4, target: 10 });
  assert.equal(capped.roots.length, 1);
  assert.ok(capped.roots[0].x >= 10 - 1e-6 && capped.roots[0].flat.to === 44);
  const pair = M.GoalSeek.solve({ f: x => (x - 5) * (x - 6), x0: 5, target: 0, integer: true });
  assert.deepEqual(plain(pair.roots.map(r => r.x)), [5, 6], "two neighbouring integer roots are both kept");
  const two = M.GoalSeek.solve({ f: x => x * x, x0: 1.5, target: 4 });
  assert.equal(two.roots.length, 2);
  assert.ok(two.roots.every(r => !r.flat));
});

test("#6 portfolio: a cash dividend typed in VND inside a thousand-VND table is refused", () => {
  const { M } = setup();
  const go = (div, priceUnit = "auto") => M.PortfolioPnl.compute({
    statementText: `Ngày,Loại,Mã,Số CP,Giá,Phí,Thuế\n15/01/2026,Mua,AAA,1000,24,0,0\n20/02/2026,Cổ tức tiền,AAA,1000,${div},0,0`,
    marketPricesText: "", priceUnit, costMethod: "wac", brokerFeeRate: 0.0015,
  });
  for (const unit of ["auto", "k"]) {
    const bad = go("500", unit);
    assert.match(bad.error, /Dòng 3.*500\.000/);
    assert.equal(bad.badField, "statementText");
  }
  assert.equal(go("0.5").value.totals.dividends, 500000);
  assert.equal(go("500", "d").value.totals.dividends, 500000);
});

test("#7 holding term: selling after maturity or buying before issue is an error on the right field", () => {
  const { run } = setup();
  const bad = o => { const r = run("bond-holding-term", o); assert.equal(r.errors.length, 1); assert.equal(r.results.length, 0); return [...r.badFields]; };
  assert.deepEqual(bad({ termDays: 1500 }), ["termDays"]);
  assert.deepEqual(bad({ termMode: "months", termMonths: 60 }), ["termMonths"]);
  assert.deepEqual(bad({ termMode: "date", sellDate: "31/03/2025" }), ["sellDate"]);
  assert.deepEqual(bad({ buyDate: "08/06/2021" }), ["buyDate"]);
  assert.equal(run("bond-holding-term", { termMode: "date", sellDate: "28/03/2025" }).errors.length, 0);
  // 15/03/2025 is a Saturday: a sale on maturity itself still rolls to Monday.
  assert.equal(run("bond-holding-term", { maturity: "15/03/2025", termMode: "date", sellDate: "15/03/2025" }).errors.length, 0);
});

test("#8 batch run: a misspelled header is an error, a real name column is still accepted", () => {
  for (const lang of ["vi", "en"]) {
    const { M, by, def } = setup(lang);
    const spec = by("bond-price-from-yield"), vals = def(spec.id);
    const parse = hdr => M.BatchRun.parse(hdr + "\n" + hdr.split("\t").map((h, i) => (i ? "5,5" : "12")).join("\t"), spec, vals);
    for (const typo of ["Coupn", "Coupon ratee", "Lãi suất coupn"]) {
      const p = parse(typo + "\tyieldRate");
      assert.equal(p.ok, false, `${lang} ${typo}`);
      assert.match(p.error, /“rate”/);
    }
    const pct = parse("Coupon rate%\tyieldRate");
    assert.equal(pct.ok, true, pct.error);
    near(pct.rows[0].vals.rate, 0.12);
    for (const extra of ["Trader", "Issuer", "Loại", "Tiền", "Date"]) assert.equal(parse(extra + "\tyieldRate").ok, true, extra);
    for (const typo of ["yieldRte\trate", "Bond prise\trate", "Bond prce\trate", "Quy ước đếm ngayf\trate", "Symbol\tBond prise\trate"]) {
      const id = /prise|prce/.test(typo) ? "bond-yield-from-price" : spec.id;
      const r = M.BatchRun.parse(typo + "\n" + typo.split("\t").map(() => "5,5").join("\t"), by(id), def(id));
      assert.equal(r.ok, false, `${lang} ${typo}`);
    }
    for (const extra of ["Coupon date", "Bond name", "Mã trái phiếu", "Khách hàng"]) assert.equal(parse(extra + "\tyieldRate").ok, true, extra);
    const perf = by("fn-performance"), num = perf.fields.find(f => ["num", "pct", "date"].includes(f.type));
    const dated = M.BatchRun.parse(`Date\t${num.k}\nA\t1`, perf, def(perf.id));
    assert.equal(dated.ok, true, dated.error);
    const other = parse("Phiên\tyieldRate");
    assert.equal(other.ok, true, other.error);
    assert.ok(other.notes.some(n => n.includes("Phiên")));
    const named = parse("STT\tKhách hàng\tyieldRate");
    assert.equal(named.nameCol.header, "Khách hàng");
    assert.equal(named.notes.some(n => n.includes("Khách hàng")), false);
  }
});

test("#9 goal seek: the current input is not offered as a solution when an exact one exists", () => {
  const { M } = setup();
  const r = M.GoalSeek.solve({ f: x => 1000 * x, x0: 5000, target: 5005000 });
  assert.equal(r.roots.length, 1);
  near(r.roots[0].x, 5005, 1e-4);
  const exact = M.GoalSeek.solve({ f: x => 1000 * x, x0: 5000, target: 5000000 });
  assert.equal(exact.roots[0].x, 5000);
  const flat = M.GoalSeek.solve({ f: () => 100.1, x0: 5, target: 100 });
  assert.equal(flat.ok, true);
  assert.equal(flat.roots[0].approx, true);
});

test("#10 whole-number inputs are solved and swept in whole numbers", () => {
  const { M, ctx, by, def } = setup();
  for (const [id, k, over] of [["bond-holding-term", "termDays", {}], ["bond-holding-term", "termMonths", { termMode: "months" }], ["fn-sip", "years", {}]]) {
    const spec = by(id), vals = { ...def(id), ...over }, field = spec.fields.find(f => f.k === k);
    assert.equal(M.CalcRunner.isIntegerField(field), true, k);
    const out = M.CalcRunner.outputs(M.CalcRunner.run(spec, vals, ctx))[0];
    const s = M.GoalSeek.solve({
      f: x => M.CalcRunner.outputValue(M.CalcRunner.run(spec, { ...vals, [k]: x }, ctx), out.label),
      x0: vals[k], target: out.v * 1.02, integer: true,
    });
    assert.equal(s.ok, true, k);
    assert.ok(s.roots.every(r => Number.isInteger(r.x)));
    const best = Math.min(...s.roots.map(r => Math.abs(r.diff)));
    assert.ok(s.roots.every(r => Math.abs(r.diff) <= Math.max(out.v * 1.02 * 2e-3, best * 10)), k);
    assert.ok(M.Sensitivity.defaultRange(field, vals[k], 7).values.every(Number.isInteger));
  }
});

test("#11 goal seek: chunked search yields between slices, matches solve() and can be cancelled", async () => {
  const { M } = setup();
  const slow = x => { const t = Date.now(); while (Date.now() - t < 2) { /* busy */ } return x * x; };
  const want = M.GoalSeek.solve({ f: x => x * x, x0: 3, target: 20 });
  let ticks = 0, progress = 0;
  const timer = setInterval(() => ticks++, 1);
  const got = await new Promise(onDone => M.GoalSeek.solveChunked({ f: slow, x0: 3, target: 20, budgetMs: 10, onProgress: () => progress++, onDone }));
  clearInterval(timer);
  assert.deepEqual(plain(got), plain(want));
  assert.ok(progress > 1 && ticks > 1, `progress ${progress}, ticks ${ticks}`);

  let cancelled = false, done = false;
  M.GoalSeek.solveChunked({ f: slow, x0: 3, target: 20, budgetMs: 4, isCancelled: () => cancelled, onDone: () => { done = true; } });
  cancelled = true;
  await new Promise(r => setTimeout(r, 60));
  assert.equal(done, false);

  let sync = null;
  M.GoalSeek.solveChunked({ f: x => x * 2, x0: 3, target: 20, onDone: r => { sync = r; } });
  assert.ok(sync && sync.ok);
});

test("#11 portfolio: the reused statement parse follows text, unit and language, and is never mutated", () => {
  const { M } = setup();
  const text = "Ngày,Loại,Mã,Số CP,Giá\n15/01/2026,Mua,AAA,1000,24\n10/02/2026,Bán,AAA,400,25\n01/02/2026,Mua,AAA,100,23";
  const go = (t, unit) => M.PortfolioPnl.compute({ statementText: t, marketPricesText: "AAA; 25", priceUnit: unit, costMethod: "wac", brokerFeeRate: 0.0015 });
  const first = plain(go(text, "k")), parsed = plain(M.PortfolioPnl.parseStatement(text, "k"));
  assert.deepEqual(plain(go(text, "k")), first);
  assert.deepEqual(plain(M.PortfolioPnl.parseStatement(text, "k")), parsed);
  assert.equal(M.PortfolioPnl.parseStatement(text, "k"), M.PortfolioPnl.parseStatement(text, "k"));
  assert.equal(go(text, "d").value.priceUnit, "d");
  assert.notDeepEqual(plain(go(text.replace("1000", "2000"), "k")), first);
  const vi = go("x", "k").error;
  M.I18n.set("en");
  assert.notEqual(go("x", "k").error, vi);
});

test("#12 batch run: warnings reach the export only when some row has one", () => {
  const { M } = setup();
  const parsed = { nameCol: null, mapped: [] };
  const row = (n, warnings) => ({ n, name: "", inputCells: [], ok: true, error: "", valuesByLabel: {}, res: { warnings } });
  const some = M.BatchRun.buildExport(parsed, { outputLabels: [], rows: [row(2, ["Cẩn thận."]), row(3, [])] });
  assert.deepEqual(plain(some), { headers: ["Dòng", "Cảnh báo", "Lỗi"], rows: [[2, "Cẩn thận.", ""], [3, "", ""]] });
  assert.deepEqual(plain(M.BatchRun.buildExport(parsed, { outputLabels: [], rows: [row(2, [])] }).headers), ["Dòng", "Lỗi"]);
});

test("#13 sensitivity: default percent range never goes below zero for small positive or zero inputs", () => {
  const { M } = setup();
  const range = (x0, n = 7) => M.Sensitivity.defaultRange({ type: "pct", k: "r" }, x0, n);
  for (const n of [5, 7, 9, 11]) for (const x0 of [0.00001, 0.0002, 0.001, 0.0015, 0.0033, 0.0059, 0.006, 0.01, 0.055]) {
    const r = range(x0, n);
    assert.ok(r.from >= 0, `${x0} ${n}: from ${r.from}`);
    assert.equal(r.values[(n - 1) / 2], x0);
    assert.equal(new Set(r.values).size, n);
  }
  assert.deepEqual(plain(range(0.0015).values), [0, 0.0005, 0.001, 0.0015, 0.002, 0.0025, 0.003]);
  assert.deepEqual([range(0).from, range(0).to, range(0).values[0]], [0, 0.012, 0]);
  assert.equal(range(0.055).step, 0.002);
});

test("#13 sensitivity: small positive whole numbers start at 1 or above and keep the current value", () => {
  const { M, by } = setup();
  const field = by("fn-sip").fields.find(f => f.k === "years");
  for (const x0 of [1, 2, 3, 4, 10]) {
    const r = M.Sensitivity.defaultRange(field, x0, 7);
    assert.ok(r.from >= 1 && r.values.includes(x0) && new Set(r.values).size === 7, `${x0}: ${r.values}`);
  }
});

test("#13 sensitivity: an input at zero sweeps upwards only", () => {
  const { M, by } = setup();
  for (const [id, k] of [["eq-trade-fee", "otherFee"], ["dv-cw-bsm", "divCash"]]) {
    const r = M.Sensitivity.defaultRange(by(id).fields.find(f => f.k === k), 0, 7);
    assert.deepEqual(plain(r.values), [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual([r.from, r.to], [0, 6]);
  }
});

test("#14 batch summary: paying more on a buy and receiving less on a sell both count as a loss", () => {
  const { M } = setup();
  const x = (side, delta) => ({ status: "different", side, diffs: [{ k: "net", delta }] });
  assert.match(M.BatchResults.summary([x("BUY", 1000), x("SELL", -500)]), /\(âm = thiệt\) [-−]1\.500 đ/);
  assert.match(M.BatchResults.summary([x("BUY", -1000), x("SELL", 500)]), /\(âm = thiệt\) 1\.500 đ/);
});

test("#15 .ics: two bonds with the same maturity get different UIDs, the profile symbol is in the title", () => {
  const { M, by, def, run } = setup();
  const spec = by("bond-cashflow"), vals = def(spec.id);
  const events = v => spec.icsEvents(v, M.CalcRunner.run(spec, v, {}));
  const uids = v => new Set(events(v).map(e => e.uid));
  const a = uids(vals);
  assert.equal(a.size, events(vals).length);
  for (const u of uids({ ...vals, rate: vals.rate + 0.03 })) assert.equal(a.has(u), false, u);
  assert.deepEqual([...uids(vals)], [...a]);
  assert.deepEqual([...events(run(spec.id).extra.vals)].map(e => e.uid), [...a]);

  M.BondBook.upsert("TPA28", M.BondBook.extractFromForm(spec, vals));
  M.BondBookUi.setActiveSym("TPA28");
  assert.ok(events(vals).every(e => e.summary.includes("TPA28")));
  assert.deepEqual([...uids(vals)], [...a], "saving a profile keeps the UIDs");
  M.BondBook.upsert("TPB28", M.BondBook.extractFromForm(spec, vals));
  assert.deepEqual([...uids(vals)], [...a], "a newer twin does not change the older one");
  M.BondBookUi.setActiveSym("TPB28");
  for (const u of uids(vals)) assert.ok(u.includes("TPB28") && !a.has(u), u);
  M.BondBookUi.setActiveSym("TPA28");
  assert.ok(events({ ...vals, rate: 0.01 }).every(e => !e.summary.includes("TPA28")));
});

test(".ics: UIDs survive a later settlement date and another way of typing the maturity", () => {
  const { M, by, def } = setup();
  const spec = by("bond-cashflow"), base = { ...def(spec.id), settleMode: "direct", settlement: "15/05/2026", maturity: "05/06/2028", firstCoupon: "05/06/2026" };
  const uids = over => { const v = { ...base, ...over }; return spec.icsEvents(v, M.CalcRunner.run(spec, v, {})).map(e => e.uid); };
  const all = uids({});
  assert.equal(new Set(all).size, 10);
  const later = uids({ settlement: "15/05/2027" });
  assert.equal(later.length, 6);
  assert.deepEqual(later, all.slice(-6));
  assert.deepEqual(uids({ maturity: "5/6/2028" }), all);

  const terms = M.BondBook.extractFromForm(spec, base);
  M.BondBook.upsert("OLD29", { ...terms, maturity: "05/06/2029" });
  M.BondBook.upsert("NEW28", terms);
  M.BondBookUi.setActiveSym("NEW28");
  assert.deepEqual(uids({}), all, "an older profile with another maturity is not a twin");
  assert.equal(M.BondBook.diffTerms(spec, { ...base, maturity: "5/6/2028" }, M.BondBook.get("NEW28").terms).length, 0);
  assert.ok(M.BondBook.diffTerms(spec, { ...base, maturity: "6/6/2028" }, M.BondBook.get("NEW28").terms).some(d => d.k === "maturity"));
});

test(".ics: two coupons rolled to the same payment day keep separate events", () => {
  const { M, by, def } = setup();
  const spec = by("bond-cashflow");
  const v = { ...def(spec.id), rate: 0.07, frequency: "4", issue: "06/07/2022", firstCoupon: "21/01/2023", maturity: "24/07/2027", settleMode: "direct", settlement: "17/01/2023" };
  const events = spec.icsEvents(v, M.CalcRunner.run(spec, v, {})).filter(e => e.uid.startsWith("bond-pay"));
  assert.equal(events[0].jd, events[1].jd);
  assert.equal(new Set(events.map(e => e.uid)).size, events.length);
});

test("bond schedule: a month-end first coupon is regular when the maturity is not on a month end", () => {
  const { M } = setup(), jd = M.DayCount.toJd;
  for (const [issue, first, maturity] of [["30/12/2024", "30/06/2025", "30/12/2027"], ["28/08/2024", "28/02/2025", "28/08/2027"], ["30/08/2024", "28/02/2025", "30/08/2027"], ["31/12/2024", "30/06/2025", "31/12/2027"]]) {
    for (const basis of [0, 1, 2, 3, 4]) for (const firstCoupon of [jd(first), undefined]) {
      const terms = { par: 100000, rate: 0.09, frequency: 2, basis, maturity: jd(maturity), settlement: jd(first) - 15 };
      const own = M.BondPricing.accruedInterest({ ...terms, issue: jd(issue), firstCoupon });
      assert.equal(own.info.oddFirst, null, `${issue} ${basis}`);
      assert.equal(own.rounded, M.BondPricing.accruedInterest(terms).rounded, `${issue} ${basis}`);
    }
  }
  const odd = M.BondPricing.accruedInterest({ par: 100000, rate: 0.09, frequency: 2, basis: 1, issue: jd("31/12/2024"), maturity: jd("30/12/2027"), settlement: jd("15/06/2025") });
  assert.ok(odd.info.oddFirst, "issued one day late is still odd");
});

// Independent ODDFPRICE from the Microsoft definition: whole quasi-coupon periods count as 1, the current one as DSC / E.
function oddfPrice(D, { set, mat, iss, fc, rate, y, f, basis }) {
  const step = 12 / f, eom = D.isEndOfMonth(mat), E = (a, b) => (basis === 1 ? b - a : (basis === 2 ? 360 : 365) / f);
  let n = 0;
  while (D.addMonths(mat, -n * step, eom) > fc) n++;
  const per = [];
  for (let i = 0, end = fc; end > iss; i++) { const a = D.addMonths(mat, -(n + i + 1) * step, eom); per.unshift([a, end]); end = a; }
  const share = to => per.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(to, b) - Math.max(iss, a)) / E(a, b), 0);
  const cur = per.findIndex(([a, b]) => set >= a && set < b), exp = per.length - 1 - cur + (per[cur][1] - set) / E(...per[cur]);
  const c = 100 * rate / f, q = 1 + y / f;
  let price = c * share(fc) / q ** exp + 100 / q ** (exp + n) - c * share(set);
  for (let k = 1; k <= n; k++) price += c / q ** (exp + k);
  return price;
}

test("bond price: short and long odd first periods match the Microsoft ODDFPRICE definition", () => {
  const { M } = setup(), D = M.DayCount, jd = D.toJd;
  near(oddfPrice(D, { set: jd("11/11/2008"), mat: jd("01/03/2021"), iss: jd("15/10/2008"), fc: jd("01/03/2009"), rate: 0.0785, y: 0.0625, f: 2, basis: 1 }), 113.597717474079, 1e-9);
  let checked = 0;
  for (const maturity of ["15/06/2030", "30/12/2030", "31/12/2030", "28/08/2030"]) for (const f of [1, 2, 4]) for (const basis of [1, 2, 3]) {
    const mat = jd(maturity), fc = D.addMonths(mat, -36, D.isEndOfMonth(mat));
    for (const stub of [40, 0.7, 1.3, 2.4]) {
      const iss = fc - (stub > 10 ? stub : Math.round(stub * 365 / f));
      const boundary = D.addMonths(fc, -12 / f, false);
      for (const set of [iss + 1, Math.round((iss + fc) / 2), boundary, fc - 1]) {
        if (set <= iss || set >= fc) continue;
        const terms = { set, mat, iss, fc, rate: 0.09, y: 0.075, f, basis };
        const r = M.BondPricing.priceFromYield({ settlement: set, maturity: mat, issue: iss, firstCoupon: fc, rate: 0.09, yieldRate: 0.075, par: 100, redemption: 100, frequency: f, basis });
        near(r.value.clean, oddfPrice(D, terms), 1e-9);
        checked++;
      }
    }
  }
  assert.ok(checked > 400, String(checked));
});

test("Excel: a regular first period uses PRICE / YIELD even when the first coupon date is filled in", () => {
  const { M, by, def } = setup();
  const dates = { rate: 0.09, frequency: "2", issue: "15/06/2025", firstCoupon: "15/12/2025", maturity: "15/06/2028", basis: "3", settleMode: "direct", settlement: "15/09/2025" };
  for (const [id, fn] of [["bond-price-from-yield", "PRICE"], ["bond-yield-from-price", "YIELD"]]) {
    const spec = by(id), v = { ...def(id), ...dates };
    const formula = over => M.SecExport.excelItems(spec, { ...v, ...over }, M.CalcRunner.run(spec, { ...v, ...over }, {}), {}, ",")[0].formula;
    assert.ok(formula({}).startsWith(`=${fn}(`), id);
    assert.ok(formula({ issue: "16/06/2025" }).startsWith(`=ODDF${fn}(`), id);
  }
});

test("Excel: monthly coupons carry the #NUM! note, zero accrued interest is exported as 0", () => {
  const { M, by, def } = setup();
  const items = (id, over) => { const spec = by(id), v = { ...def(id), ...over }; return M.SecExport.excelItems(spec, v, M.CalcRunner.run(spec, v, {}), {}, ","); };
  for (const id of ["bond-price-from-yield", "bond-yield-from-price", "bond-cashflow", "bond-duration"]) {
    const monthly = items(id, { frequency: "12", issue: "", firstCoupon: "" });
    assert.ok(monthly.length, id);
    for (const x of monthly) assert.equal(/chỉ nhận 1, 2 hoặc 4/.test(x.note), x.formula !== "=0", `${id} ${x.formula}`);
    assert.ok(items(id, { frequency: "2", issue: "", firstCoupon: "" }).every(x => !/chỉ nhận/.test(x.note)), id);
  }
  const dates = { frequency: "2", issue: "", firstCoupon: "", maturity: "15/06/2029", settleMode: "direct", priceMode: "clean" };
  for (const id of ["bond-price-from-yield", "bond-settlement"]) {
    const ai = over => items(id, { ...dates, ...over }).find(x => x.label.includes("ACCRINT")).formula;
    assert.equal(ai({ settlement: "15/06/2026" }), "=0", id);
    assert.match(ai({ settlement: "16/06/2026" }), /^=ACCRINT\(DATE\(2026,6,15\),DATE\(2026,12,15\),DATE\(2026,6,16\)/, id);
    assert.equal(ai({ settlement: "16/06/2026", rate: 0 }), "=0", id);
  }
});

test("batch run: only inputs that can change a result make the old table stale", () => {
  const { M } = setup();
  const parsed = { mapped: [{ field: { k: "rate" } }] };
  const sig = (vals, profile) => M.BatchRun.formSig(vals, profile, parsed);
  const base = sig({ rate: 1, par: 2 }, { brokerFeeRate: 0.001, shareIncludeCfg: true });
  assert.equal(sig({ rate: 9, par: 2 }, { brokerFeeRate: 0.001, shareIncludeCfg: false }), base);
  assert.notEqual(sig({ rate: 1, par: 3 }, { brokerFeeRate: 0.001, shareIncludeCfg: true }), base);
  assert.notEqual(sig({ rate: 1, par: 2 }, { brokerFeeRate: 0.002, shareIncludeCfg: true }), base);
});

test("#16 Excel: odd first coupon uses ODDFYIELD / ODDFPRICE, otherwise the difference is stated", () => {
  const { M, by } = setup();
  const odd = {
    par: 100000, redemption: "", rate: 0.06, frequency: "2", issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028",
    settleMode: "direct", settlement: "15/05/2026", basis: "1", recordDate: "", yieldRate: 0.058, shockBps: 50,
    priceType: "clean", price: 100000, couponTaxRate: "0", callDate: "", callPrice: "",
  };
  const items = (id, over = {}) => { const s = by(id), v = { ...odd, ...over }; return M.SecExport.excelItems(s, v, M.CalcRunner.run(s, v, {}), {}, ","); };
  const oddDates = "DATE(2026,5,15),DATE(2028,6,15),DATE(2026,4,1),DATE(2026,6,15)";
  assert.equal(items("bond-yield-from-price")[0].formula, `=ODDFYIELD(${oddDates},0.06,100,100,2,1)`);
  for (const firstCoupon of ["15/06/2026", ""]) {
    assert.equal(items("bond-price-from-yield", { firstCoupon })[0].formula, `=ODDFPRICE(${oddDates},0.06,0.058,100,2,1)`);
  }
  const offCycle = items("bond-price-from-yield", { firstCoupon: "20/06/2026" })[0];
  assert.match(offCycle.formula, /^=PRICE\(/);
  assert.match(offCycle.note, /kỳ lẻ/);
  const onIssue = items("bond-yield-from-price", { settlement: "01/04/2026" })[0];
  assert.match(onIssue.formula, /^=YIELD\(/);
  assert.match(onIssue.note, /kỳ lẻ/);
  assert.match(items("bond-duration")[0].note, /có thể khác/);
  assert.match(items("bond-duration", { settlement: "15/09/2026", redemption: 105000 })[0].note, /có thể khác/);
  assert.doesNotMatch(items("bond-duration", { settlement: "15/09/2026" })[0].note, /có thể khác/);
});

test("#16 odd first coupon price matches the ODDFPRICE example published by Microsoft", () => {
  const { M } = setup();
  const jd = M.DayCount.toJd;
  const r = M.BondPricing.priceFromYield({
    settlement: jd("11/11/2008"), maturity: jd("01/03/2021"), issue: jd("15/10/2008"), firstCoupon: jd("01/03/2009"),
    rate: 0.0785, yieldRate: 0.0625, par: 100, redemption: 100, frequency: 2, basis: 1,
  });
  near(r.value.clean, 113.597717474079, 1e-9);
});

test("#17 profile: parameters still apply to this session when storage is blocked", () => {
  const { M } = setup();
  M.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.equal(M.SecProfile.set({ brokerFeeRate: 0.0005 }).brokerFeeRate, 0.0005);
  assert.equal(M.SecProfile.get().brokerFeeRate, 0.0005);
  assert.equal(M.SecProfile.lastSaveOk(), false);
});
