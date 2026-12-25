// Phase 28 demo content (labels in demo-samples-phase-28.js): two SQL scripts; logs whose stack traces point into a small fake source folder held in memory.
Object.assign(PowerDemos, (() => {
  const t = (n, l, text) => ({ n, l, t: text });
  const BAD = `-- Demo script: every rule finds something here. Nothing is run by One Editor.
UPDATE dbo.Orders SET Status = N'CLOSED';

DELETE FROM dbo.OrderLog WHERE 1 = 1;

UPDATE o SET o.Fee = r.Fee, o.Note = N'UPDATE is only a word here'
FROM dbo.Orders o
JOIN dbo.FeeRate r ON r.Symbol = o.Symbol
WHERE o.TradeDate = '2026-11-20' AND r.Fee <> NULL;

BEGIN TRANSACTION;
WITH dup AS (
  SELECT Id, ROW_NUMBER() OVER (PARTITION BY OrderNo ORDER BY Id) AS rn
  FROM dbo.Orders
)
DELETE FROM dup WHERE rn > 1;
DROP TABLE dbo.Orders_Backup;
`;
  const CLEAN = `BEGIN TRANSACTION;

UPDATE dbo.Orders
SET Status = N'CLOSED', ClosedAt = SYSDATETIME()
WHERE TradeDate = '2026-11-20' AND Status = N'FILLED' AND ClosedAt IS NULL;

DELETE FROM dbo.OrderLog
WHERE CreatedAt < '2025-01-01';

COMMIT TRANSACTION;
`;
  const LOG = `2026-11-20 10:15:42.120 INFO  order ORD-1001 accepted host:8080
2026-11-20 10:15:42.480 ERROR order ORD-1002 failed
System.InvalidOperationException: Price is missing
   at Shop.Orders.OrderService.Place(Order order) in C:\\agent\\work\\src\\Shop\\Orders\\OrderService.cs:line 14
   at Shop.Orders.OrderController.Post(Order order) in C:\\agent\\work\\src\\Shop\\Orders\\OrderController.cs:line 8
2026-11-20 10:15:43.010 ERROR panic: runtime error: index out of range [3] with length 3
goroutine 42 [running]:
demo/gateway/internal/quote.(*Service).Last(0xc000112000, {0x1, 0x2})
\t/app/internal/quote/service.go:12 +0x1d
main.main()
\t/app/cmd/gateway/main.go:9 +0x5a
2026-11-20 10:15:44.000 WARN  {"caller":"service.go:5","msg":"two folders have a file with this name"}
`;
  const MISS = `2026-11-20 10:15:42.480 ERROR order ORD-1002 failed
   at Shop.Orders.OrderService.Cancel(Order order) in C:\\agent\\work\\src\\Shop\\Orders\\OrderService.cs:line 14
   at Shop.Orders.OrderService.Place(Order order) in C:\\agent\\work\\src\\Shop\\Orders\\OrderService.cs:line 940
   at Shop.Payments.PaymentService.Pay(Order order) in C:\\agent\\work\\src\\Shop\\Payments\\PaymentService.cs:line 31
`;
  const FILES = {
    "src/Shop/Orders/OrderService.cs": `namespace Shop.Orders;

public class OrderService
{
    private readonly List<Order> _book = new();

    public void Cancel(string id)
    {
        _book.RemoveAll(o => o.Id == id);
    }

    public decimal Place(Order order)
    {
        if (order.Price is null) throw new InvalidOperationException("Price is missing");
        _book.Add(order);
        return order.Price.Value * order.Qty;
    }
}
`,
    "src/Shop/Orders/OrderController.cs": `namespace Shop.Orders;

public class OrderController
{
    private readonly OrderService _service = new();
    public IResult Post(Order order)
    {
        return Results.Ok(_service.Place(order));
    }
}
`,
    "internal/quote/service.go": `package quote

type Service struct {
	prices []float64
}

func NewService(prices []float64) *Service {
	return &Service{prices: prices}
}

func (s *Service) Last(at int) float64 {
	return s.prices[at]
}
`,
    "internal/order/service.go": `package order

type Service struct{}

func (s *Service) Count() int {
	return 0
}
`,
    "cmd/gateway/main.go": `package main

import "demo/gateway/internal/quote"

func main() {
	prices := []float64{25.5, 25.6, 25.4}
	s := quote.NewService(prices)
	// The index comes from the client and is not checked.
	println(s.Last(3))
}
`,
  };
  function folder() {
    Explorer.setRoot(LocalFs.fromFileList(Object.entries(FILES).map(([path, body]) => {
      const f = new File([body], path.split("/").pop(), { type: "text/plain", lastModified: Date.parse("2026-11-20T03:00:00Z") });
      Object.defineProperty(f, "webkitRelativePath", { value: "sample-gateway/" + path });
      return f;
    })), true);
  }
  const cursorOn = word => { const v = Views.activeView(), at = v.state.doc.toString().indexOf(word); v.dispatch({ selection: { anchor: at } }); };
  const log = (name, text) => ({ payload: () => ({ v: 1, views: [[t(name, "Log", text)], []] }), after: () => { folder(); PhoneLayout.show(1); cursorOn("OrderService.cs"); StatusBar.msg(T("Đã nạp log và folder mẫu: Ctrl+bấm hoặc Alt+F12 vào chỗ gạch chân để mở dòng code."), "good"); } });
  return {
    "sql-check": { payload: () => ({ v: 1, views: [[t("close-orders.sql", "SQL", BAD)], []], run: "sql-check" }) },
    "sql-check-clean": { payload: () => ({ v: 1, views: [[t("close-orders-reviewed.sql", "SQL", CLEAN)], []], run: "sql-check" }) },
    "log-to-code": log("gateway.log", LOG),
    "log-to-code-missing": log("gateway-old.log", MISS),
  };
})());
