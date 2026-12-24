// Phase 22 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-22-demos.js).
(() => {
  const LIST = {
    "trace-latency": "Trace 3 service: lỗi, retry, timeout, SQL, waterfall",
    "trace-latency-errors": "Trace có vấn đề: lệch đồng hồ, thiếu response, dòng không ID",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
