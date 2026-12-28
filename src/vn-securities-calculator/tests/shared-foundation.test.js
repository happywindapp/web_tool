const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules");
const cols = { sym: /^(ma|symbol)$/, price: /^(gia|price)$/, qty: /^(kl|qty)$/, date: /^(ngay|date)$/ };
const order = Object.keys(cols), need = order.slice(0, 3);
for (const lang of ["vi", "en"]) {
  const { PasteTable: P, DayCount: D, SecView, SecTools, SecUtil, T } = loadModules({ lang });
  test(lang + " mapped columns, physical line numbers and date evidence", () => {
    const t = P.table("report\n\nGiá;KL;Mã;Other;Ngày\n35,000 VND;2;KLB;x;6/15/2026\n35.000đ;3;SSI;y;6/1/2026", { cols, order, need });
    assert.equal(t.rows.length, 2);
    assert.equal(t.rows[0].n, 4);
    assert.equal(t.ignored.join(), "Other");
    assert.ok(t.has("price"));
    assert.equal(t.text(t.rows[0], "sym"), "KLB");
    assert.equal(t.num(t.rows[1], "price").value, 35000);
    assert.equal(D.toVn(t.date(t.rows[1], "date")), "01/06/2026");
    assert.ok(t.notes().length);
  });
  test(lang + " conflicting dates and short keywords", () => {
    assert.ok(P.dates(["6/15/2026", "15/6/2026"]).values.every(Number.isNaN));
    assert.equal(SecView.search("iv", [{ title: "dividend" }, { kw: "IV" }]).length, 1);
    assert.equal(T("GTGD"), lang === "en" ? "Trade value" : "GTGD");
  });
  test(lang + " storage, comparison and expiry year", () => {
    assert.equal(SecUtil.expiryYear(2030), 2027);
    assert.equal(SecUtil.expiryYear(2024), 2025);
    const d = SecTools.diffInputs({ x: .05 }, { x: .06 }, [{ k: "x", label: "Yield", type: "pct" }])[0];
    assert.deepEqual([d.k, d.a, d.b], ["Yield", "5%", "6%"]);
    assert.ok(SecTools.saveScenario("A", { v: 1, tab: "bond" }).item);
  });
}

for (const lang of ["vi", "en"]) {
  const M = loadModules({ lang, tabs: true });
  const { SecBatch, SecTable, SecView, SecApp, PasteTable: P, DayCount } = M;
  const eq = SecBatch.batchEquity;
  test(lang + " mapped trades and bonds match positional input", () => {
    const base = eq("KLB;BUY;HOSE;1000;35000");
    for (const header of ["Giá, KL, Mã, Chiều, Sàn", "Price, Qty, Symbol, Side, Market"]) {
      const r = eq(header + "\n35000, 1000, KLB, BUY, HOSE");
      assert.deepEqual(r, base);
    }
    const extra = eq("Symbol;Qty;Side;Market;Price;Note\nAAA;1;BUY;HOSE;35000;1,250tr");
    assert.equal(extra.rows.length, 1);
    assert.match(extra.notes[0], /Note/);
    const bd = "tprl;SELL;10;100000000;9.5;2;15/09/2028;19/06/2026;100500000;3";
    const head = "Basis;Clean price;Settlement;Maturity;Frequency;Coupon%;Par;Qty;Side;Type";
    assert.deepEqual(SecBatch.batchBond(head + "\n" + bd.split(";").reverse().join(";")), SecBatch.batchBond(bd));
    for (const ticker of ["MBB", "SSI", "KLB"]) assert.equal(eq(ticker + ";BUY;HOSE;1000;35000").rows[0].sym, ticker);
    assert.match(eq("Symbol;Side;Market;Qty\nAAA;BUY;HOSE;1").errors[0], /[Gg]iá|[Pp]rice/);
    assert.match(eq("Symbol;Side;Market;Qty;Price;Price\nAAA;BUY;HOSE;1;40;50000").errors[0], /1/);
    assert.match(eq("Symbol;Side;Market;Qty;Price\nAAA;BUY;HOSE;1;35;000").errors[0], /2/);
    const row = "ma;price;15/6/2026";
    assert.equal(P.table(row, { cols, order, need }).rows[0].problem, "");
    const one = P.table("ma;1;2", { cols, order, need });
    assert.equal(one.rows[0].problem, "");
    assert.equal(P.table("a\nb\nc\nd\nPrice;Qty;Symbol\n1;2;SSI", { cols, order, need }).rows.length, 1);
    assert.equal(P.table("a\nb\nc\nd\ne\nPrice;Qty;Symbol\n1;2;SSI", { cols, order, need }).rows.length, 7);
  });
  test(lang + " dates use whole columns, note US order and ambiguity", () => {
    const line = "AAA;BUY;HOSE;1;35000;";
    const us = eq(line + "6/15/2026");
    assert.equal(us.rows[0].t2, "17/06/2026");
    assert.equal(us.notes.length, 1);
    assert.equal(DayCount.toVn(P.dates(["6/15/2026"]).values[0]), "15/06/2026");
    const mixed = eq(line + "6/15/2026\n" + line + "15/6/2026");
    assert.equal(mixed.rows.length, 0);
    assert.match(mixed.errors[1], /2/);
    assert.ok(eq("AAA;BUY;HOSE;1;35,000;6/7/2026").notes.some(n => /ngày|day/i.test(n)));
    assert.ok(eq("AAA;BUY;HOSE;1;35,000.00 VND;6/7/2026").notes.some(n => /ngày|day/i.test(n)));
    assert.equal(eq(line + "6/7/2026").notes.length, 0);
  });
  test(lang + " currency, units and low price warnings", () => {
    const price = (s, market = "HOSE") => eq(["AAA", "BUY", market, 1, s].join(";"));
    for (const v of ["35.000đ", "35,000 VND", "35000₫", "35000 VNĐ"]) assert.equal(price(v).rows[0].price, 35000);
    for (const v of ["1,250tr", "1.250k", "1,250tỷ"]) assert.match(price(v).errors[0], /1250tr/);
    assert.equal(price("1,25tr").rows[0].price, 1250000);
    assert.equal(eq("AAA, BUY, HOSE, 1000, 1,25tr").rows[0].price, 1250000);
    assert.equal(eq("AAA, BUY, HOSE, 1000, 35,000 VND").rows[0].price, 35000);
    assert.equal(price("1250tr").rows[0].price, 1250000000);
    assert.match(P.series("1,250tr", "big").problem, /1250tr/);
    assert.deepEqual([...P.series("1,25tr; 35,000 VND; 35,500đ", "big").values], [1250000, 35000, 35500]);
    const conflict = eq("AAA;BUY;HOSE;1;35.000đ\nBBB;BUY;HOSE;1;35.5");
    assert.match(conflict.errors[0], /1/);
    assert.equal(price("35.5").rows[0].price, 35.5);
    assert.equal(price("35.5").notes.length, 1);
    assert.equal(price("60", "CW").notes.length, 0);
    assert.equal(price("60", "ETF").notes.length, 1);
    assert.equal(price("60.5", "CW").notes.length, 1);
    assert.equal(price("100").notes.length, 0);
    assert.equal(price("999.5").notes.length, 1);
    assert.equal(price("1000.5").notes.length, 0);
  });
  test(lang + " WAC, margin and ETF show low price notes without rescaling", () => {
    const run = (id, data) => {
      const tab = M.SecApp.tabs().find(t => t.calcs.some(c => c.id === id));
      const spec = tab.calcs.find(c => c.id === id);
      const ctx = { tab, profile: M.SecProfile.get(), app: M.SecApp };
      const defaults = spec.defaults ? spec.defaults(ctx) : M.Calc.defaults(spec);
      return spec.run({ ...defaults, ...data }, ctx);
    };
    for (const [id, data] of [
      ["eq-wac-pnl", { tradesText: "6/15/2026;BUY;1000;35.5" }],
      ["eq-margin-portfolio", { holdingsText: "AAA;5000;35.5;50" }],
      ["fn-etf-inav", { basketText: "AAA;1000;35.5" }],
    ]) {
      const r = run(id, data);
      assert.ok(JSON.stringify(r).includes(lang === "en" ? "No scaling" : "chưa được nhân"), id);
    }
  });
  test(lang + " search target and all batch header translations", () => {
    const specs = SecApp.tabs().flatMap(t => t.calcs);
    const targets = { YTC: "bond-yield-from-price", WAL: "bond-cashflow", amortizing: "bond-cashflow",
      "implied volatility": "dv-cw-bsm", IV: "dv-cw-bsm", vn30f: "dv-futures-margin" };
    for (const [q, id] of Object.entries(targets)) {
      const ids = SecView.search(q, specs).map(x => x.id);
      assert.ok(ids.includes(id), q);
      if (q === "IV") assert.equal(ids.length, 1);
    }
    if (lang === "en") for (const header of Object.values(SecBatch.headers).flat())
      if (header !== "#") assert.notEqual(M.T(header), header, header);
    assert.equal(SecTable.guard("-1"), "-1");
    assert.equal(SecTable.tsv(["GTGD"], [["=cmd"]]), M.T("GTGD") + "\n'=cmd");
    assert.ok(SecTable.csv(["GTGD"], [["+cmd"]]).endsWith("\"'+cmd\""));
  });
}

test("save and import failures never report success or evict silently", () => {
  const { SecTools: S, localStorage } = loadModules();
  const snap = { v: 1, tab: "bond" };
  for (let i = 0; i < 40; i++) assert.ok(S.saveScenario("Case " + i, snap).item);
  const data = JSON.stringify([{ name: "New", snap }]);
  const cancel = msg => { assert.match(msg, /Case 0/); return false; };
  const before = S.listSaved();
  assert.ok(S.saveScenario("New", snap, "", cancel).error);
  assert.ok(S.importSavedJson(data, cancel).error);
  assert.deepEqual(S.listSaved(), before);
  assert.equal(S.importSavedJson(data, () => true).added, 1);
  const after = S.listSaved();
  assert.equal(after.length, 40);
  assert.equal(after[0].name, "New");
  assert.equal(after[39].name, "Case 1");
  localStorage.setItem = () => { throw new Error("full"); };
  const saved = S.saveScenario("New", snap);
  assert.ok(saved.error);
  assert.equal(saved.item, null);
  const imported = S.importSavedJson(data);
  assert.ok(imported.error);
  assert.equal(imported.added, 0);
  assert.deepEqual(S.listSaved(), after);
});
