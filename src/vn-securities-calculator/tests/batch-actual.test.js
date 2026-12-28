const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules");

const trade = "AAA;SELL;HOSE;1000;38000";
const bond = "tprl;SELL;10;100000000;9,5;2;15/09/2028;19/06/2026;100500000;3";
for (const lang of ["vi", "en"]) {
  const { SecBatch, BatchActual, BatchCauses, BatchResults, SecTable } = loadModules({ lang, tabs: true });
  const { batchEquity: eq, batchBond: bd } = SecBatch;
  const prefix = lang === "vi" ? /^Có thể do / : /^Possibly due to /;
  const unknown = lang === "vi" ? "Chưa rõ nguyên nhân" : "Unknown cause";
  const check = (result, status = "different") => {
    assert.equal(result.errors.length, 0, result.errors.join());
    const x = result.rows[0];
    assert.equal(x.status, status);
    return x;
  };

  test(lang + " equity reference cases, exact amounts and verified causes", () => {
    const x = check(eq(trade + ";;;57000;38000;37905000"), "match");
    assert.deepEqual([x.totalFee, x.tax, x.net], [57000, 38000, 37905000]);
    assert.equal(BatchCauses.explain(x), "");
    for (const [input, delta, expected] of [
      ["57000", 0, null], ["38000", -19000, /0[.,]10%/], ["67260", 10260, /phí Sở|exchange fee/],
      [";88000", 50000, /100 (cổ phiếu|dividend shares)/], ["61234", 4234, null],
    ]) {
      const row = check(eq(trade + ";;;" + input), delta ? "different" : "match");
      assert.equal(row.diffs[0].delta, delta);
      const hint = BatchCauses.explain(row);
      if (expected) { assert.match(hint, prefix); assert.match(hint, expected); }
      else assert.equal(hint, delta ? unknown : "");
    }
  });

  test(lang + " all matching basis and settlement combinations, no extras", () => {
    for (const [actual, expected] of [[2480556, ["0:19", "4:19"]], [2524658, ["3:20"]], [2506944, ["2:18", "0:20", "4:20"]]]) {
      const x = check(bd(bond + ";" + actual));
      assert.equal(x.ai, 2498630);
      assert.equal(x.diffs[0].delta, actual - x.ai);
      const hint = BatchCauses.explain(x);
      assert.match(hint, prefix);
      assert.deepEqual(Array.from(hint.matchAll(/basis (\d) \S+ (\d+)\/06\/2026/g), m => m[1] + ":" + m[2]), expected);
    }
    for (const price of [20, 100, 300]) assert.match(bd(bond.replace("100500000", price)).errors[0], /% mệnh giá|percentage of par/);
    const header = "Actual AI/bond;Basis;Clean price;Settlement;Maturity;Frequency;Coupon%;Par;Qty;Side;Type";
    check(bd(header + "\n2498630;" + bond.split(";").reverse().join(";")), "match");
  });

  test(lang + " dividends, optional columns, tolerance and cash signs", () => {
    const input = "Thuế TT;CP cổ tức;Phí TT;Tiền TT;Mã;Chiều;Sàn;KL;Giá\n88.000;100;57001;37855000;" + trade;
    const x = check(eq(input), "match");
    assert.equal(x.tax, 88000);
    assert.equal(x.net, 37855000);
    check(eq(input, {}, 0));
    check(eq(trade), "missing");
    check(eq(trade.replace("SELL", "BUY") + ";;;;0;-38057000"), "match");
    check(eq(trade.replace("38000", "8000") + ";;100;;48000"), "match");
    for (const suffix of ["1001", "0.5", ";oops", ";-100"]) assert.equal(eq(trade + ";;" + suffix).errors.length, 1);
    assert.equal(eq(trade.replace("SELL", "BUY") + ";;1").errors.length, 1);
    assert.equal(BatchActual.compare(x, { net: null }).status, "missing");
    assert.equal(BatchCauses.explain(check(eq(trade + ";;;;88002"))), unknown);
    assert.equal(BatchCauses.explain(check(eq(trade + ";;;;538500"))), unknown);
    assert.match(BatchCauses.explain(check(eq(trade + ";;;;0"))), prefix);
    for (const cash of [-38057000, 37962000, 37943000, 38019000, 38057000])
      assert.match(BatchCauses.explain(check(eq(trade + ";;;;;" + cash))), prefix);
  });

  test(lang + " fee floor, extra amounts and ambiguous unquoted thousands", () => {
    const hint = BatchCauses.explain(check(eq(trade + ";;;10260")));
    assert.equal((hint.match(/%/g) || []).length, 6);
    assert.equal(eq(trade + ";;;38000;38000;37905000;7777").errors.length, 1);
    assert.equal(eq("AAA,SELL,HOSE,1000,38000,,,57,123,38000").errors.length, 1);
    assert.equal(bd("tprl,SELL,10,100000000,9.5,2,15/09/2028,19/06/2026,100500000,3,2,480,556,250000").errors.length, 1);
    check(eq('AAA,SELL,HOSE,1000,38000,,,"57,000",38000'), "match");
  });

  test(lang + " alternate exchange, per-fill rounding and whole-lot interest must recalculate", () => {
    const floor = check(eq(trade + ";;;6840", { brokerFeeRate: 0 }));
    assert.match(BatchCauses.explain(floor), /0[.,]018%/);
    const rounded = check(eq(trade.replace("38000", "38002") + ";;;57000"));
    assert.match(BatchCauses.explain(rounded), /từng lần khớp|per fill/);
    const lot = check(bd(bond + ";2498630.1", {}, 0));
    assert.match(BatchCauses.explain(lot, 0), /cả lô|whole lot/);
    const multi = check(eq(trade + ";;;38000;88000;37962000"));
    const hint = BatchCauses.explain(multi);
    assert.equal((hint.match(/Có thể do|Possibly due to/g) || []).length, 3);
    assert.match(hint, /0[.,]10%/);
    assert.match(hint, /100 (cổ phiếu|dividend shares)/);
  });

  test(lang + " exports keep signed amounts and omit unused comparison columns", () => {
    const rows = eq("Actual fee;Symbol;Side;Market;Qty;Price\n38000;" + trade + "\n;" + trade).rows;
    const cols = BatchResults.layout(rows, false);
    assert.equal(cols.filter(c => c.delta).length, 1);
    assert.equal(rows[1].status, "missing");
    for (const fn of [SecTable.csv, SecTable.tsv]) {
      const text = fn(cols.map(c => c.title), rows.map(x => cols.map(c => c.get(x))));
      assert.match(text, /-19000/);
      assert.match(text, /Actual|Thực tế/);
    }
  });
}
