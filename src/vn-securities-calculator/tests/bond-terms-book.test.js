// Unit tests for Phase 03 Bond Terms Book: storage, sanitize, auto-fill without overwrite, CSV batch lookup, JSON/XSS/quota errors, 500-row Excel paste VI/EN.
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load-vn-securities-calculator-modules.js");

const byId = M => Object.fromEntries(M.SecApp.tabs().find(t => t.id === "bond").calcs.map(c => [c.id, c]));

test("BondBook saves only fixed terms (no trade-level fields) and syncs across calculators on first open", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  const calcs = byId(M);
  M.BondBookUi.resetSession();

  // Save from Yield from Price calculator
  const ySpec = calcs["bond-yield-from-price"];
  const yVals = {
    ...M.Calc.defaults(ySpec),
    par: 1000000,
    rate: 0.085,
    frequency: "2",
    issue: "15/03/2025",
    firstCoupon: "",
    maturity: "15/03/2030",
    basis: "3",
    settlement: "15/09/2026",
    tradeDate: "14/09/2026",
    tPlus: "1",
    recordDate: "01/09/2026",
    price: 995000,
    priceType: "clean",
    callDate: "15/03/2028",
    callPrice: 1010000,
  };
  const saved = M.BondBook.upsert("tpdn30", M.BondBook.extractFromForm(ySpec, yVals));
  assert.equal(saved.ok, true, saved.error);
  assert.equal(saved.item.sym, "TPDN30");

  const stored = JSON.parse(M.store.get(M.BondBook.KEY));
  assert.equal(stored.v, 1);
  assert.equal(stored.items.length, 1);
  for (const forbidden of ["settlement", "tradeDate", "tPlus", "recordDate", "price", "priceType", "yieldRate", "quantity", "brokerFeeRate", "side"]) {
    assert.ok(!(forbidden in stored.items[0].terms), `trade-level field leaked: ${forbidden}`);
  }

  // First open of Cashflow & Duration auto-fills matching terms and produces exact same output as manual input
  M.BondBookUi.setActiveSym("TPDN30");
  M.BondBookUi.markOpened("bond-yield-from-price");

  const cfSpec = calcs["bond-cashflow"];
  const cfAutoVals = M.Calc.defaults(cfSpec);
  assert.equal(M.BondBookUi.maybeAutoFill(cfSpec, cfAutoVals), true);
  const cfManualVals = {
    ...M.Calc.defaults(cfSpec),
    par: 1000000, rate: 0.085, frequency: "2", issue: "15/03/2025", firstCoupon: "", maturity: "15/03/2030", basis: "3",
  };
  assert.deepEqual(cfAutoVals.par, cfManualVals.par);
  assert.deepEqual(cfAutoVals.rate, cfManualVals.rate);
  assert.deepEqual(cfAutoVals.maturity, cfManualVals.maturity);
  const rCfAuto = cfSpec.run(cfAutoVals);
  const rCfManual = cfSpec.run(cfManualVals);
  assert.equal(rCfAuto.results[0].v, rCfManual.results[0].v);

  const durSpec = calcs["bond-duration"];
  const durAutoVals = M.Calc.defaults(durSpec);
  assert.equal(M.BondBookUi.maybeAutoFill(durSpec, durAutoVals), true);
  const durManualVals = {
    ...M.Calc.defaults(durSpec),
    par: 1000000, rate: 0.085, frequency: "2", issue: "15/03/2025", firstCoupon: "", maturity: "15/03/2030", basis: "3",
  };
  assert.equal(durSpec.run(durAutoVals).results[0].v, durSpec.run(durManualVals).results[0].v);

  // Share link snapshot carries terms in inputs, never book or activeSym
  const snap = M.SecApp.snapshot();
  assert.ok(!("bonds" in snap) && !("activeSym" in snap) && !("bondBook" in snap));
});

test("editing coupon shows diff without overwriting opened calcs or other calculators", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  const calcs = byId(M);
  M.BondBookUi.resetSession();

  const durSpec = calcs["bond-duration"];
  const cfSpec = calcs["bond-cashflow"];
  const baseTerms = { par: 100000, rate: 0.06, frequency: "1", issue: "15/06/2024", maturity: "15/06/2029", basis: "1" };
  assert.equal(M.BondBook.upsert("TPCP29", baseTerms).ok, true);
  M.BondBookUi.setActiveSym("TPCP29");

  const durVals = M.Calc.defaults(durSpec);
  const cfVals = M.Calc.defaults(cfSpec);
  M.BondBookUi.maybeAutoFill(durSpec, durVals);
  M.BondBookUi.maybeAutoFill(cfSpec, cfVals);

  // Edit coupon in Duration only
  durVals.rate = 0.075;
  const diffs = M.BondBook.diffTerms(durSpec, durVals, M.BondBook.get("TPCP29").terms);
  assert.deepEqual([...diffs.map(d => d.k)], ["rate"]);
  assert.deepEqual([...diffs.map(d => d.label)], ["Coupon"]);

  // Re-visiting an already opened calc must NOT overwrite user input
  assert.equal(M.BondBookUi.maybeAutoFill(durSpec, durVals), false);
  assert.equal(durVals.rate, 0.075);
  // Cashflow keeps its own rate untouched
  assert.equal(cfVals.rate, 0.06);

  // Non-default untouched-session calc (e.g., from ?demo= or #pako:) must NOT be overwritten
  const prSpec = calcs["bond-price-from-yield"];
  const demoVals = { ...M.Calc.defaults(prSpec), rate: 0.099 };
  assert.equal(M.BondBookUi.maybeAutoFill(prSpec, demoVals), false);
  assert.equal(demoVals.rate, 0.099);
});

test("batchBond resolves Mã TP from BondBook and matches full 10-column calculation in VI and EN", () => {
  for (const lang of ["vi", "en"]) {
    const M = loadModules({ lang, tabs: true });
    assert.equal(M.BondBook.upsert("TPRL28", {
      bondType: "tprl", par: 100000000, rate: 0.095, frequency: "2", maturity: "15/09/2028", basis: "3",
    }).ok, true);

    const profile = { bondBrokerFeeRate: 0.0002 };
    const full = M.SecBatch.batchBond("tprl;SELL;10;100000000;9.5;2;15/09/2028;19/06/2026;100500000;3", profile);
    const hdr = lang === "vi" ? "Mã TP;Chiều;KL;Thanh toán;Giá sạch" : "Bond symbol;Side;Qty;Settlement;Clean price";
    const shortRes = M.SecBatch.batchBond(hdr + "\nTPRL28;SELL;10;19/06/2026;100500000", profile);
    assert.equal(full.errors.length, 0, full.errors.join());
    assert.equal(shortRes.errors.length, 0, shortRes.errors.join());
    const a = full.rows[0], b = shortRes.rows[0];
    assert.equal(b.sym, "TPRL28");
    for (const k of ["bondType", "side", "qty", "ai", "dirty", "gross", "exchFee", "totalFee", "tax", "net"]) {
      assert.equal(b[k], a[k], `${lang} mismatch on ${k}`);
    }

    // Inline column overrides profile
    const ovrHdr = lang === "vi" ? "Mã TP;Chiều;KL;Thanh toán;Giá sạch;Coupon%" : "Symbol;Side;Qty;Settlement;Clean price;Coupon%";
    const ovr = M.SecBatch.batchBond(ovrHdr + "\nTPRL28;SELL;10;19/06/2026;100500000;10", profile);
    const full10 = M.SecBatch.batchBond("tprl;SELL;10;100000000;10;2;15/09/2028;19/06/2026;100500000;3", profile);
    assert.equal(ovr.rows[0].ai, full10.rows[0].ai);

    // Unknown symbol reports line error
    const miss = M.SecBatch.batchBond(hdr + "\nUNKNOWN;SELL;10;19/06/2026;100500000", profile);
    assert.equal(miss.errors.length, 1);
    assert.equal(miss.rows.length, 0);
    assert.match(miss.errors[0], /UNKNOWN/);
    assert.match(miss.errors[0], /2/);

    // Works with actual reconciliation columns
    const actHdr = lang === "vi" ? "Mã TP;Chiều;KL;Thanh toán;Giá sạch;AI/TP TT" : "Bond symbol;Side;Qty;Settlement;Clean price;Actual AI/bond";
    const act = M.SecBatch.batchBond(actHdr + `\nTPRL28;SELL;10;19/06/2026;100500000;${a.ai}`, profile);
    assert.equal(act.errors.length, 0, act.errors.join());
    assert.equal(act.rows[0].status, "match");
  }
});

test("bad JSON, missing fields, HTML in symbol, undo delete, and full storage preserve existing profiles", () => {
  const M = loadModules({ lang: "vi", tabs: true });
  assert.equal(M.BondBook.upsert("SAFE29", { bondType: "tpcp", par: 100000, rate: 0.06, frequency: "1", maturity: "15/06/2029", basis: "1" }).ok, true);

  // Broken JSON file
  const broken = M.BondBook.previewJsonImport("{not-json");
  assert.ok(broken.fatal.startsWith("✖"));
  assert.equal(M.BondBook.list().length, 1);

  // Mixed bad records: HTML in name, missing terms, missing maturity, negative par, duplicate
  const mixed = M.BondBook.previewJsonImport(JSON.stringify({
    v: 1,
    items: [
      { sym: "<script>alert(1)</script>", terms: { par: 100000, maturity: "15/06/2029" } },
      { sym: "NO_TERMS" },
      { sym: "NO_MAT", terms: { par: 100000 } },
      { sym: "NEG_PAR", terms: { par: -100, maturity: "15/06/2029" } },
      { sym: "GOOD30", terms: { bondType: "tpdn", par: 100000, rate: 0.08, frequency: "2", maturity: "15/06/2030", basis: "3" } },
      { sym: "GOOD30", terms: { par: 100000, maturity: "15/06/2030" } },
      { sym: "SAFE29", terms: { rate: 0.07, par: 100000, maturity: "15/06/2029" } },
    ],
  }));
  assert.equal(mixed.fatal, "");
  assert.equal(mixed.rows.filter(r => r.status === "error").length, 5);
  const addRow = mixed.rows.find(r => r.sym === "GOOD30" && r.status === "add");
  const updRow = mixed.rows.find(r => r.sym === "SAFE29" && r.status === "update");
  assert.ok(addRow);
  assert.ok(updRow && updRow.changes.some(c => c.k === "rate"));
  assert.equal(M.BondBook.applyPreview(mixed.rows).ok, true);
  assert.equal(M.BondBook.list().length, 2);
  assert.ok(!M.BondBook.get("<script>alert(1)</script>"));

  // Corrupted storage value is surfaced cleanly
  const rawBackup = M.store.get(M.BondBook.KEY);
  M.store.set(M.BondBook.KEY, "{broken");
  const badRead = M.BondBook.readAll();
  assert.equal(badRead.items.length, 0);
  assert.ok(badRead.error);
  M.store.set(M.BondBook.KEY, rawBackup);

  // Undo delete restores item
  assert.equal(M.BondBook.remove("GOOD30").ok, true);
  assert.equal(M.BondBook.get("GOOD30"), null);
  assert.equal(M.BondBook.canUndoDelete(), true);
  assert.equal(M.BondBook.undoDelete().ok, true);
  assert.ok(M.BondBook.get("GOOD30"));

  // QuotaExceededError leaves old profiles intact
  const before = M.store.get(M.BondBook.KEY);
  const origSet = M.localStorage.setItem;
  M.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  const failUpsert = M.BondBook.upsert("FULL31", { par: 100000, maturity: "15/06/2031" });
  const failDel = M.BondBook.remove("GOOD30");
  M.localStorage.setItem = origSet;
  assert.equal(failUpsert.ok, false);
  assert.ok(failUpsert.error);
  assert.equal(failDel.ok, false);
  assert.equal(M.store.get(M.BondBook.KEY), before);
});

test("pasting 500 bonds from Excel with thousands commas and mixed 9,5 / 9.5 matches in VI and EN", () => {
  const lines = ["Mã TP\tLoại TP\tMệnh giá\tCoupon%\tf\tPhát hành\tĐáo hạn\tBasis"];
  for (let i = 1; i <= 500; i++) {
    const sym = "BOND" + String(i).padStart(3, "0");
    const par = i % 2 === 0 ? "100,000,000" : "100,000";
    const coupon = i % 2 === 0 ? "9,5" : "9.5";
    const type = i % 2 === 0 ? "tprl" : "tpcp";
    const basis = i % 2 === 0 ? "3" : "1";
    lines.push([sym, type, par, coupon, "2", "15/06/2025", "15/06/2030", basis].join("\t"));
  }
  const text = lines.join("\n");

  const VI = loadModules({ lang: "vi", tabs: true });
  const EN = loadModules({ lang: "en", tabs: true });
  const pVi = VI.BondBook.previewPasteImport(text);
  const pEn = EN.BondBook.previewPasteImport(text);
  assert.equal(pVi.fatal, "");
  assert.equal(pEn.fatal, "");
  assert.equal(pVi.rows.length, 500);
  assert.equal(pEn.rows.length, 500);
  assert.equal(pVi.rows.filter(r => r.status === "add").length, 500);
  assert.equal(pEn.rows.filter(r => r.status === "add").length, 500);
  assert.deepEqual(
    JSON.parse(JSON.stringify(pVi.rows.map(r => r.terms))),
    JSON.parse(JSON.stringify(pEn.rows.map(r => r.terms)))
  );
  assert.equal(pVi.rows[0].terms.par, 100000);
  assert.equal(pVi.rows[0].terms.rate, 0.095);
  assert.equal(pVi.rows[1].terms.par, 100000000);
  assert.equal(pVi.rows[1].terms.rate, 0.095);

  // Applying all 500 succeeds; adding 501st is blocked cleanly
  const applied = VI.BondBook.applyPreview(pVi.rows);
  assert.equal(applied.ok, true);
  assert.equal(applied.added, 500);
  assert.equal(VI.BondBook.list().length, 500);
  const over = VI.BondBook.upsert("BOND501", { par: 100000, maturity: "15/06/2031" });
  assert.equal(over.ok, false);
  assert.equal(VI.BondBook.list().length, 500);
});
