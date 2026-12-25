// Phase 28 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-28-demos.js).
(() => {
  const LIST = {
    "sql-check": "Kiểm SQL trước khi chạy: đủ 6 cảnh báo",
    "sql-check-clean": "Kiểm SQL: script không có cảnh báo",
    "log-to-code": "Từ log nhảy tới code: stack trace .NET + Go, folder mẫu",
    "log-to-code-missing": "Từ log nhảy tới code: thiếu file, code khác bản đã chạy (báo ⚠)",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
