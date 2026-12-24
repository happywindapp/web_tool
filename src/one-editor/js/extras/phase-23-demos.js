// Phase 23 demo content (labels in demo-samples-phase-23.js); all fake.
Object.assign(PowerDemos, (() => {
  const t = (n, l, text) => ({ n, l, t: text }), day = i => new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10);
  const SALES = "trade_id,trade_date,channel,symbol,qty,value\n" + Array.from({ length: 240 }, (_, i) => [1000 + i, day(Math.floor(i / 12)), ["Web", "App", "Broker"][i * 7 % 3], ["ACME", "BOLT", "CRUX", "DYNA", "EVOX", "FLUX"][i * 5 % 6], (i * 37 % 20 + 1) * 100, (i * 37 % 20 + 1) * (2000 + i * 13 % 700)].join(",")).join("\n") + "\n";
  const BAD = "day,desk,pnl,note\n2026-12-01,Alpha,120,\n2026-12-02,Beta,-80,<b>bold</b>\n2026-12-03,Alpha,n/a,\n,Beta,40,no date\n2026-12-07,<img src=x>,0,zero is a value\n2026-12-08,,,blank\n31/02/2026,Alpha,15,bad date\n2026-12-09,Alpha,60,\n";
  return {
    "dashboard-sales": { payload: () => ({ v: 1, views: [[t("trades.csv", "CSV", SALES)], []], run: "dashboard", opts: { set: true, filters: [], charts: [{ type: "line", x: "trade_date", y: "value", g: "channel", agg: "sum" }, { type: "bar", x: "symbol", y: "value", agg: "sum" }, { type: "pie", x: "channel", agg: "count" }, { type: "scatter", x: "qty", y: "value", g: "channel" }, { type: "table", x: "symbol", g: "channel", y: "qty", agg: "sum" }] } }) },
    "dashboard-errors": { payload: () => ({ v: 1, views: [[t("pnl.csv", "CSV", BAD)], []], run: "dashboard", opts: { set: true, filters: [], charts: [{ type: "line", x: "day", y: "pnl", agg: "sum" }, { type: "bar", x: "desk", y: "pnl", agg: "sum" }, { type: "pie", x: "desk", y: "pnl", agg: "sum" }, { type: "bar", x: "region", y: "pnl", agg: "sum" }] } }) },
  };
})());
