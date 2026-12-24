// Phase 19 demo content (labels in demo-samples-debug-flow-19.js); all fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const SQL_LOG = `2026-11-20 09:30:01.105 INFO  [web-1] request GET /orders?symbol=ACME
2026-11-20 09:30:01.120 DEBUG exec sp_executesql N'SELECT o.id, o.qty FROM dbo.orders o WHERE o.symbol = @p1 AND o.qty > @p10 AND o.note <> ''@p1 stays''',N'@p1 nvarchar(20),@p10 int',@p1=N'ACME',@p10=100
info: Microsoft.EntityFrameworkCore.Database.Command[20101]
      Executed DbCommand (4ms) [Parameters=[@__trader_0='O'Brien' (Size = 4000), @__active_1='True', @__from_2='2026-11-20T09:30:00.0000000' (DbType = DateTime2)], CommandType='Text', CommandTimeout='30']
      SELECT [t].[Id], [t].[Name]
      FROM [Traders] AS [t]
      WHERE [t].[Name] = @__trader_0 AND [t].[Active] = @__active_1 AND [t].[Since] >= @__from_2
2026-11-20 09:30:02.001 UTC [4242] LOG:  execute <unnamed>: SELECT id, status FROM orders WHERE account_id = $1::bigint AND tags ? 'vip' AND status = $2
2026-11-20 09:30:02.001 UTC [4242] DETAIL:  parameters: $1 = '1001', $2 = 'FILLED'
query: SELECT "o"."id" FROM "orders" "o" WHERE "o"."symbol" = $1 AND "o"."price" < $2 -- PARAMETERS: ["GLOBX",61200.5]
2026-11-20 09:30:03.010 DEBUG [http-8080-1] d.o.OrderMapper.insert - ==>  Preparing: INSERT INTO orders (id, symbol, note, price) VALUES (?, ?, 'why?', ?)
2026-11-20 09:30:03.012 DEBUG [http-8080-1] d.o.OrderMapper.insert - ==> Parameters: 1003(Integer), INITECH, Inc(String), null
2026-11-20 09:30:04.000 INFO  sql="UPDATE orders SET qty = $1 WHERE id = $2" args=[250, 1003]
`;
  const SQL_BROKEN = `2026-11-20 09:31:00.001 DEBUG d.o.OrderMapper.find - ==>  Preparing: SELECT * FROM orders WHERE id = ? AND symbol = ? AND qty > ?
2026-11-20 09:31:00.002 DEBUG d.o.OrderMapper.find - ==> Parameters: 1003(Integer), ACME(String)
      Executed DbCommand (2ms) [Parameters=[@__id_0='?' (DbType = Int32), @__limit_1='50'], CommandType='Text', CommandTimeout='30']
      SELECT TOP(@__limit_1) [o].[Id] FROM [Orders] AS [o] WHERE [o].[Id] = @__id_0
2026-11-20 09:31:01.000 DEBUG exec sp_executesql N'SELECT * FROM dbo.fills WHERE order_id = @p0 AND venue =
`;

  const TPL = `{{header}}
-- Generated {{@today}}: {{#}} orders (fake data)
BEGIN TRANSACTION;
{{/header}}
INSERT INTO dbo.orders (row_no, id, trader, price, note) VALUES ({{#}}, {{order_id|sql}}, {{trader|trim|sqln}}, {{price}}, {{note|default:none|sql}});
{{footer}}
COMMIT;
{{/footer}}
`;
  const TPL_CSV = `order_id,trader,price,note
00123,Sean O'Brien,25400,
00124,"Zoë Martin",61200.50,"partial fill, retry"
00125, Ana Silva ,,first order
00126,Li Wei,12.5,
`;
  const TPL_BAD = `Dear {{tradr}},
Order {{order_id|sqll}} was filled at {{price}.
Literal braces: \\{{not a column}}
`;

  // Fake service log: n requests per minute, extra lines by hour.
  const svc = (day, noisy) => Array.from({ length: 600 }, (_, i) => {
    const at = `2026-11-${day} 09:${String(i / 10 | 0).padStart(2, "0")}:${String(i % 10 * 6).padStart(2, "0")}.${String(i * 37 % 1000).padStart(3, "0")}`, w = `[worker-${i % 4}]`, sym = ["ACME", "GLOBX", "INITECH"][i % 3];
    if (noisy && i % 97 === 50) return `${at} ERROR ${w} settlement rejected for order ORD-${4000 + i}: currency mismatch\ndemo.SettlementException: expected VND\n    at demo.Settlement.check(Settlement.java:88)\n    at demo.Worker.run(Worker.java:31)`;
    if (i % (noisy ? 6 : 40) === 3) return `${at} WARN  ${w} slow query took ${800 + i * 13 % 900}ms table=orders`;
    if (!noisy && i % 60 === 7) return `${at} INFO  ${w} nightly cleanup removed ${i} rows`;
    return i % 2 ? `${at} INFO  ${w} order ORD-${1000 + i} accepted symbol=${sym} qty=${100 * (i % 9 + 1)}` : `${at} DEBUG ${w} GET /api/quotes/${sym} 200 in ${5 + i % 40}ms from 10.0.0.${i % 20 + 1}`;
  }).join("\n") + "\n";
  const PLAIN_LOG = `Starting service version 1.4.2
Loaded 12 plugins from C:\\demo\\plugins
Loaded 3 rules from C:\\demo\\rules
Connection to 10.0.0.5:1433 failed, retry 1
Connection to 10.0.0.5:1433 failed, retry 2
Connection to 10.0.0.6:1433 failed, retry 1
ERROR gave up after 3 retries
   at demo.Db.connect(Db.java:12)
Service stopped
`;

  const DEF_JS = `// Put the cursor on a name and press Alt+F12; Alt+Shift+F12 goes back. Ctrl+P then %name searches every file.
import { loadOrder, orderTotal } from "./order-service.js";

export async function showOrder(id) {
  const order = await loadOrder(id);
  const row = document.createElement("div");
  row.className = "order-row";
  row.textContent = order.symbol + " " + orderTotal(order);
  return row;
}
`;
  const DEF_SERVICE = `export class OrderService {
  constructor(db) { this.db = db; }
  async find(id) {
    return this.db.query("EXEC dbo.usp_FindOrder @id", { id });
  }
}

const service = new OrderService(globalThis.db);
export const loadOrder = async id => service.find(id);
export function orderTotal(order) { return order.qty * order.price; }
`;
  const DEF_SQL = `CREATE TABLE dbo.orders (id INT PRIMARY KEY, symbol VARCHAR(20), qty INT, price DECIMAL(18, 2));
GO
CREATE OR ALTER PROCEDURE [dbo].[usp_FindOrder] @id INT AS
SELECT id, symbol, qty, price FROM dbo.orders WHERE id = @id;
GO
`;
  const DEF_CSS = `.order-row { display: flex; gap: 8px; }\n.order-row:hover .price { color: #b91c1c; }\n`;
  const DEF_DUP = `import { parse } from "./csv.js";

parse("a,b");
missingHelper(1);
`;
  const cursorOn = word => { const v = Views.activeView(), at = v.state.doc.toString().lastIndexOf(word); v.dispatch({ selection: { anchor: at } }); };

  return {
    "go-to-definition": { payload: () => ({ v: 1, views: [[t("order-view.js", DEF_JS), t("order-service.js", DEF_SERVICE), t("schema.sql", DEF_SQL), t("orders.css", DEF_CSS)], []] }), after: () => { cursorOn("orderTotal"); QuickPick.open("%order"); } },
    "go-to-definition-missing": { payload: () => ({ v: 1, views: [[t("main.js", DEF_DUP), t("csv.js", "export function parse(text) { return text.split(\",\"); }\n"), t("json.js", "export function parse(text) { return JSON.parse(text); }\n")], []] }), after: () => { cursorOn("parse("); PowerTools.use(() => GoToDef.run()); } },
    "log-patterns": { payload: () => ({ v: 1, views: [[t("service-today.log", svc(20, true)), t("service-yesterday.log", svc(19, false))], []], run: "log-patterns", opts: { base: "service-yesterday.log" } }) },
    "log-patterns-no-time": { payload: () => ({ v: 1, views: [[t("console.log", PLAIN_LOG, "Log")], []], run: "log-patterns", opts: { base: "console-yesterday.log" } }) },
    "template-fill": { payload: () => ({ v: 1, views: [[t("insert-order.sql", TPL), t("orders.csv", TPL_CSV)], []], run: "template-fill" }) },
    "template-fill-broken": { payload: () => ({ v: 1, views: [[t("letter.txt", TPL_BAD), t("orders.csv", TPL_CSV)], []], run: "template-fill" }) },
    "sql-from-log": { payload: () => ({ v: 1, views: [[t("app-sql.log", SQL_LOG)], []], run: "sql-inline-params" }) },
    "sql-from-log-broken": { payload: () => ({ v: 1, views: [[t("app-sql-missing.log", SQL_BROKEN)], []], run: "sql-inline-params" }) },
  };
})());
