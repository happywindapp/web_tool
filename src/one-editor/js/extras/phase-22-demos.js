// Phase 22 demo content (labels in demo-samples-phase-22.js); all fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text) => ({ n, l: "Log", t: text }), at = ms => new Date(Date.UTC(2026, 11, 24, 9, 30) + ms).toISOString().replace("T", " ").replace("Z", "");
  const log = l => l.sort((a, b) => a[0] - b[0]).map(([ms, text]) => at(ms) + " " + text).join("\n") + "\n";
  const GW = [], OMS = [], DB = [];
  for (let i = 1; i <= 20; i++) {
    const s = i * 700, id = "traceId=tr-" + String(i).padStart(4, "0"), r = "requestId=rq-" + i, slow = i === 13 ? 900 : i * 3;
    GW.push([s, "INFO " + id + " " + r + " start POST /orders"]);
    OMS.push([s + 4, "INFO " + id + " " + r + " received place order orderId=ORD-" + (500 + i)]);
    if (i === 7) { OMS.push([s + 60, "ERROR " + id + " " + r + " insert timed out\nSqlException: Execution Timeout Expired.\n   at Demo.Orders.Save()"]); OMS.push([s + 80, "WARN " + id + " " + r + " start retry insert"]); }
    DB.push([s + 90, "INFO " + id + " " + r + " start query"], [s + 91, "DEBUG " + id + " " + r + " exec sp_executesql N'INSERT INTO dbo.orders (id, qty) VALUES (@p0, @p1)',N'@p0 int,@p1 int',@p0=" + (500 + i) + ",@p1=100"], [s + 95 + slow, "INFO " + id + " " + r + " query finished"]);
    OMS.push([s + 100 + slow, "INFO " + id + " " + r + " completed"]);
    if (i !== 17) GW.push([s + 110 + slow, "INFO " + id + " " + r + " response 200"]);
  }
  GW.push([15200, "ERROR health check failed (no id)"]);
  const A = [[0, "INFO traceId=t-1 requestId=a1 start call"], [40, "INFO traceId=t-1 requestId=a1 completed"], [100, "INFO service=pay traceId=t-2 requestId=a2 start call"], [300, "INFO traceId=t-3 requestId=a3 start call"], [400, "INFO traceId=t-4 start job"], [410, "INFO traceId=t-4 start job"], [450, "INFO traceId=t-4 job done"], [500, "ERROR cache unavailable"]];
  const B = [[60, "INFO service=pay traceId=t-2 requestId=a2 completed"], [620, "INFO traceId=t-1 requestId=a1 completed"]];
  return {
    "trace-latency": { payload: () => ({ v: 1, views: [[t("gateway.log", log(GW)), t("oms.log", log(OMS)), t("database.log", log(DB))], []], run: "trace-latency" }) },
    "trace-latency-errors": { payload: () => ({ v: 1, views: [[t("client.log", log(A)), t("server.log", log(B))], []], run: "trace-latency", opts: { service: "service", sources: [{ n: "client.log" }, { n: "server.log" }] } }) },
  };
})());
