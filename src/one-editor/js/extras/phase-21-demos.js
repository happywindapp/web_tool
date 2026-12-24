// Phase 21 demo content (labels in demo-samples-phase-21.js); all fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const DDL = `CREATE TABLE dbo.customers (
  id INT IDENTITY(1,1) PRIMARY KEY,
  email VARCHAR(60) NOT NULL UNIQUE,
  full_name NVARCHAR(50) NOT NULL,
  phone VARCHAR(20) NULL
);
CREATE TABLE dbo.orders (
  id BIGINT PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES dbo.customers(id),
  side CHAR(4) NOT NULL CHECK (side IN ('BUY','SELL')),
  qty INT NOT NULL,
  price DECIMAL(18,2) NULL,
  created_at DATETIME2 NOT NULL
);
CREATE TABLE dbo.order_tags (
  order_id BIGINT NOT NULL REFERENCES dbo.orders(id),
  tag VARCHAR(20) NOT NULL,
  PRIMARY KEY (order_id, tag)
);
`;
  const CYCLE = DDL + `CREATE TABLE dbo.team_a (id INT PRIMARY KEY REFERENCES dbo.team_b(id));
CREATE TABLE dbo.team_b (id INT PRIMARY KEY REFERENCES dbo.team_a(id));
`;
  const SAMPLE = `[
  { "id": 1, "name": "Demo One", "city": "Riverton", "active": true, "joined": "2026-01-05", "address": { "street": "1 Demo Rd", "zip": "00001" } },
  { "id": 2, "name": "Demo Two", "city": "Lakeside", "active": false, "joined": "2026-02-10", "address": { "street": "2 Demo Rd", "zip": "00002" } }
]
`;
  // Files made up in memory, handed to the real dialog.
  const batch = files => () => {
    const src = Docs.list().find(d => d.name === "order.json"), list = files.map(([path, text]) => ({ path, size: text.length, read: async () => new TextEncoder().encode(text) }));
    RecipeBatchDialog.open(RecipeOp.steps(src.id), src.name).set(list);
  };
  const order = i => JSON.stringify({ id: i, email: "user" + i + "@example.com", qty: i * 10, note: "=1+1" });
  const BATCH = [["2026-11/a.json", order(1)], ["2026-12/a.json", order(2)], ["2026-12/b.json", "[" + order(3) + "," + order(4) + "]"], ["2026-12/broken.json", '{"id": 5, "email": }']];
  const RECIPE = [{ op: "jsonPick", args: { fields: "id, email, qty, note" } }, { op: "jsonMask", args: { fields: "email", keep: "4" } }, { op: "csv", args: { guard: true } }];
  const LEFT = `order_ref,trade_date,amount,currency_note,status
A-001,24/12/2026,60,net,FILLED
A-001,24/12/2026,40,net,FILLED
A-002,24/12/2026,"1,250.50",net,Done
A-003,24/12/2026,500,net,FILLED
007,24/12/2026,9.99,net,FILLED
A-005,24/12/2026,,net,FILLED
`, RIGHT = `order_ref,trade_date,amount,status
A-001,2026-12-24,30,filled
A-001,2026-12-24,71,filled
A-002,2026-12-24,1250.5,filled
A-004,2026-12-24,75,filled
7,2026-12-24,9.99,filled
A-005,2026-12-24,0,filled
`, col = (n, kind, agg, tol = "0", map = "") => ({ l: n, r: n, kind, agg, tol, map });
  const BAD_L = `ref,paid_on,amount
B-1,24/12/2026,100 USD
B-2,24/12/2026,200 USD
B-2,24/12/2026,200 USD
,24/12/2026,5 USD
B-3,31/02/2026,7 USD
B-4,24/12/2026,"1,000 VND"
B-5,24/12/2026,=1+1
`, BAD_R = `ref,paid_on,amount
B-1,24/12/2026,100 USD
B-2,24/12/2026,200 USD
B-3,28/02/2026,7 USD
B-4,24/12/2026,1000 USD
B-5,24/12/2026,2 USD
B-6,25/12/2026,8 USD
`, SIDE = { num: ".", date: "dmy" };
  return {
    "reconcile-group": { payload: () => ({ v: 1, views: [[t("statement.csv", LEFT, "CSV"), t("ledger.csv", RIGHT, "CSV")], []], run: "reconcile", opts: { set: true, right: "ledger.csv", mode: "group", L: SIDE, R: SIDE, keys: [{ l: "order_ref", r: "order_ref" }], cols: [col("amount", "money", "sum", "1"), col("trade_date", "date", "same"), col("status", "status", "same", "0", "Done = FILLED")] } }) },
    "reconcile-errors": { payload: () => ({ v: 1, views: [[t("payments.csv", BAD_L, "CSV"), t("bank.csv", BAD_R, "CSV")], []], run: "reconcile", opts: { set: true, right: "bank.csv", mode: "one", L: SIDE, R: SIDE, keys: [{ l: "ref", r: "ref" }], cols: [col("amount", "money", "sum"), col("paid_on", "date", "same")] } }) },
    "recipe-batch": { payload: () => ({ v: 1, views: [[t("order.json", order(1), "JSON")], []], run: "recipe", opts: RECIPE }), after: batch(BATCH) },
    "data-gen-ddl": { payload: () => ({ v: 1, views: [[t("shop.sql", DDL, "SQL")], []], run: "data-gen", opts: { format: "json", show: "orders", over: { orders: { n: 1000, cols: {} } } } }) },
    "data-gen-errors": { payload: () => ({ v: 1, views: [[t("shop-cycle.sql", CYCLE, "SQL")], []], run: "data-gen", opts: { format: "csv", err: 20, show: "orders" } }) },
    "data-gen-sample": { payload: () => ({ v: 1, views: [[t("members.json", SAMPLE, "JSON")], []], run: "data-gen", opts: { format: "csv", over: { members: { n: 200, cols: { name: { rule: "viname" }, city: { rule: "vicity" } } } } } }) },
  };
})());
