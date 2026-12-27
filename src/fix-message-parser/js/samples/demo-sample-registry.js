// Sample picker + ?demo=<key>: names are translated, contents are fixed fake data in English; text is built once on first use.
const DEMOS = (() => {
  function twoLogs() {
    const messages = StdSamples.orderLifecycle().split("\n").slice(0, 7);
    const rows = (start, local) => messages.slice(start, start + 5).map(m => {
      const utc = FixTime.ms(/52=([^\x01]+)/.exec(m)[1]);
      const stamp = new Date(utc + (local ? 25200000 : 5)).toISOString();
      const time = local ? stamp.slice(0, 23).replace(/-/g, "/").replace("T", " ") + "000"
        : stamp.slice(0, 23).replace(/-/g, "").replace("T", "-");
      return time + (m.includes("49=BROKER01") ? " OUT " : " IN ") + m;
    });
    return LogLabels.label([
      { name: "gateway.log", text: rows(0, true).join("\n") },
      { name: "oms.log", text: ["20261028-02:15:00.110 INFO order created", ...rows(2, false)].join("\n") },
    ]);
  }
  const list = {
    "two-logs": { name: "Gộp log gateway và OMS", make: twoLogs },
    bcgd: { name: "Server Sàn BCGD — vòng đời báo cáo giao dịch (log)", make: () => VenueSamples.lifecycle() },
    "bcgd-day": { name: "Server Sàn BCGD — 14 báo cáo giao dịch trong ngày", make: () => VenueSamples.tradingDay() },
    ttdt: { name: "Server Sàn ĐTTTT — chào giá, huỷ, chấp nhận", make: () => VenueSamples.quotes() },
    order: { name: "FIX 4.4 — vòng đời lệnh cổ phiếu (SOH)", make: () => StdSamples.orderLifecycle() },
    algo: { name: "FIX 4.4 — lệnh algo cha + lệnh con (583)", make: () => StdSamples.algoParentChild() },
    "order-bad": { name: "FIX 4.4 — lỗi vòng đời lệnh", make: orderLifecycleErrors },
    "session-bad": { name: "FIX 4.4 — sự cố phiên", make: sessionIncidents },
    broken: { name: "Message lỗi — checksum, độ dài, thiếu tag…", make: () => StdSamples.broken() },
  };
  const cache = {};
  const text = key => Object.hasOwn(list, key) ? cache[key] ??= list[key].make() : null;
  const isSample = s => Object.keys(list).some(k => text(k) === s);
  return { keys: Object.keys(list), name: k => list[k].name, text, isSample };
})();
