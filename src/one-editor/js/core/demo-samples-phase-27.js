// Phase 27 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/log/log-cut-demos.js).
(() => {
  const LIST = { "log-cut": "Cắt log theo khoảng giờ quanh 1 phút có lỗi", "log-cut-no-time": "Cắt log không có giờ (báo ⚠)" };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
