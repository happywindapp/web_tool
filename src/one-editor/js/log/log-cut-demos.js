// Phase 27 demo content (labels in demo-samples-phase-27.js): 40 minutes of a fake order log with one minute of errors + a stack trace; a console log without any time.
Object.assign(PowerDemos, (() => {
  const t = (n, text) => ({ n, l: "Log", t: text }), two = n => String(n).padStart(2, "0");
  const LOG = Array.from({ length: 240 }, (_, i) => {
    const at = "2026-11-20 " + two(10 + Math.floor(i / 360)) + ":" + two(Math.floor(i / 6) % 60) + ":" + two(i % 6 * 10) + ".000 ", id = "ORD-" + (1000 + i);
    return at + (i < 105 || i > 110 ? "INFO  order " + id + " accepted traceId=demo-" + i + " in " + (4 + i % 9) + "ms"
      : i % 2 ? "ERROR order " + id + " failed: upstream 10.0.9.2:9000 timeout after 3000 ms traceId=demo-" + i + "\n    at demo.gateway.Upstream.call(Upstream.java:88)\n    at demo.oms.OrderService.place(OrderService.java:118)"
      : "WARN  order " + id + " retry 1/3 traceId=demo-" + i);
  }).join("\n") + "\n";
  const PLAIN = "Starting build\nCompiling 42 files\nERROR cannot find module demo-lib\nBuild finished with 1 error\n";
  return {
    "log-cut": { payload: () => ({ v: 1, views: [[t("order-service.log", LOG)], []], run: "log-cut", opts: { from: "2026-11-20 10:17:00", to: "2026-11-20 10:19:00" } }) },
    "log-cut-no-time": { payload: () => ({ v: 1, views: [[t("build-console.log", PLAIN)], []], run: "log-cut" }) },
  };
})());
