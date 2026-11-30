// Phase 15c demo content (labels in core/demo-samples-text-utils-15a.js). All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const ORDERS = `order_id,customer,amount,currency,status
ORD-1001,Alex Carter,120.00,USD,paid
ORD-1002,Blair Novak,75.50,USD,paid
ORD-1003,Casey Lin,310.00,EUR,open
ORD-1003,Casey Lin,310.00,EUR,open
ORD-1004,Drew Patel,42.10,USD,paid
ORD-1005,Emery Stone,99.50,USD,void
ORD-1006,Finley Hart,18.00,GBP,paid
ORD-1007,Gray Moreno,250.00,USD,paid
ORD-1008,Harper Quinn,64.25,EUR,open
ORD-1009,Indigo Shaw,12.00,USD,paid
`;
  const PAYMENTS = `order_id,amount,currency,status,paid_at,channel
ORD-1001,120,USD,PAID,2026-11-20 09:15,web
ORD-1002,75.5,USD,paid,2026-11-20 09:40,app
ORD-1003,310.00,EUR,open,,web
ORD-1004,42.1,USD,paid,2026-11-21 10:02,web
ORD-1004,42.1,USD,paid,2026-11-21 10:03,web
ORD-1005,95.50,USD,void,2026-11-21 11:30,shop
ORD-1006,18.00,USD,paid,2026-11-22 08:05,app
ORD-1007,250.004,USD,paid,2026-11-22 14:45,web
ORD-1008,64.25,EUR,refunded,2026-11-23 16:20,app
ORD-1012,500.00,USD,paid,2026-11-24 09:00,web
`;
  const TRADES = "desk,symbol,side,qty,price\n" + [["EQ", "ACME", "BUY", 100, 20.5], ["EQ", "BOLT", "SELL", 50, 31.2], ["FI", "ACME", "BUY", 70, 20.6], ["EQ", "ACME", "SELL", 25, 20.7], ["FX", "CRUX", "BUY", 300, 4.1],
    ["FI", "BOLT", "BUY", 40, 31.0], ["EQ", "CRUX", "BUY", 120, 4.05], ["FX", "ACME", "SELL", 15, 20.9], ["FI", "CRUX", "SELL", 60, 4.2], ["EQ", "BOLT", "BUY", 80, 31.4], ["FX", "BOLT", "BUY", 35, 31.1], ["FI", "ACME", "SELL", 20, 20.4]]
    .map(r => r.join(",")).join("\n") + "\n";
  const EVENTS = `{"ts":"2026-11-20T09:15:02Z","type":"order.new","id":"ORD-1001","qty":100}
{"ts":"2026-11-20T09:15:03Z", "type":"order.fill",  "id":"ORD-1001", "qty":40, "price":20.5}
{"ts":"2026-11-20T09:15:04Z","type":"order.fill","id":"ORD-1001","qty":60,"price":20.55}
{"ts":"2026-11-20T09:15:05Z","type":"order.new","id":"ORD-1002","qty":,"note":"broken line"}
{"ts":"2026-11-20T09:15:06Z","type":"order.cancel","id":"ORD-1002","reason":"user"}
{"ts":"2026-11-20T09:15:07Z","type":"heartbeat","tags":["gw-1","az-a"]}
`;
  const TOML = `# Gateway settings (fake)
title = "Demo order gateway"
owner = { name = "Ops Team", email = "ops@demo-broker.example" }

[server]
host = "0.0.0.0"
port = 9443
tls = true
started = 2026-11-20T09:15:02Z

[limits]
orders_per_second = 200
burst = 50
symbols = ["ACME", "BOLT", "CRUX"]

[[routes]]
path = "/orders"
methods = ["GET", "POST"]

[[routes]]
path = "/health"
methods = ["GET"]
`;
  const ENV_DEV = "# local development (fake values)\nAPP_ENV=development\nDB_HOST=localhost\nDB_USER=app\nDB_PASSWORD=dev-only-password\nAPI_KEY=dev-key-0000\nCACHE_TTL=60\nDEBUG=true\nFEATURE_BULK_CANCEL=on\n";
  const ENV_STAGING = "APP_ENV=staging\nDB_HOST=db.staging.internal\nDB_USER=app\nDB_PASSWORD=staging-password-1\nAPI_KEY=stg-key-4242\nCACHE_TTL=300\nFEATURE_BULK_CANCEL=on\nSENTRY_DSN=https://key@sentry.example/1\n";
  const ENV_PROD = "APP_ENV=production\nDB_HOST=db.prod.internal\nDB_USER=app\nDB_PASSWORD=\"prod # not a comment\"\nAPI_KEY=prd-key-9999\nCACHE_TTL=300\nSENTRY_DSN=https://key@sentry.example/1\n";

  return {
    "table-compare-key": { payload: () => ({ v: 1, views: [[t("orders.csv", ORDERS, "CSV"), t("payments.csv", PAYMENTS, "CSV")], []], run: "table-compare",
      opts: { right: "payments.csv", keys: ["order_id"], cols: ["amount", "currency", "status"], trim: true, ci: true, tol: 0.01, fill: ["paid_at", "channel"] } }) },
    "table-pivot": { payload: () => ({ v: 1, views: [[t("trades.csv", TRADES, "CSV")], []], run: "table-ops", opts: { op: "pivot", row: "desk", col: "symbol", val: "qty", agg: "sum" } }) },
    "jsonl-lines": { payload: () => ({ v: 1, views: [[t("events.jsonl", EVENTS, "Plain Text")], []], run: "jsonl", opts: { mode: "lines" } }) },
    "toml-json": { payload: () => ({ v: 1, views: [[t("gateway.toml", TOML, "TOML")], []], run: "toml-json" }) },
    "env-compare": { payload: () => ({ v: 1, views: [[t(".env", ENV_DEV, "Properties files"), t(".env.staging", ENV_STAGING, "Properties files"), t(".env.production", ENV_PROD, "Properties files")], []], run: "env-compare" }) },
  };
})());
