// ?demo=ledger: an invented trade ledger shown in a preview where nothing is read from or written to the user's own data; a reload leaves it.
const SampleLedger = (() => {
  const on = location.hash.length < 2 && new URLSearchParams(location.search).get("demo") === "ledger";
  // [ticker, date, type, shares, price]: past dates with the real closing price of that day, so rights events and the VNINDEX comparison make sense.
  const TRADES = [
    ["FPT", "2026-02-25", "BUY", 500, 89.1], ["HPG", "2026-04-08", "BUY", 2000, 28], ["VCB", "2026-06-08", "BUY", 500, 61.3],
    ["SSI", "2026-08-03", "BUY", 1000, 24.55], ["HPG", "2026-08-03", "SELL", 1000, 22.55], ["FPT", "2026-10-01", "BUY", 500, 62.7],
    ["VNM", "2026-11-27", "BUY", 1000, 52.5], ["VNM", "2026-12-24", "SELL", 500, 53.9],
  ];
  function entries(today) {
    const row = ([sym, date, type, qty, price], i) => ({ id: "demo" + i, sym, date, type, qty, price, fee: Math.round(qty * price * 1.5), tax: type === "SELL" ? Math.round(qty * price) : 0 });
    // The last session before today, so one purchase is still waiting for T+2.
    return [...TRADES, ["VNM", TradingDays.toIso(TradingDays.addTradingDays(today, -1)), "BUY", 200, 53.2]].map(row);
  }
  const prefs = () => new Map([["ledger", { v: 1, entries: entries(QuoteModel.vnIso()) }], ["watch", WatchParse.parse(DEMOS.ledger.text).symbols]]);
  return { on, entries, prefs };
})();
