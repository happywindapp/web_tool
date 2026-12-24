// Phase 19 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/debug-flow-19-demos.js).
(() => {
  const LIST = {
    "sql-from-log": "Log SQL → SQL chạy được: 6 dạng log",
    "sql-from-log-broken": "Log SQL thiếu tham số / bị che / bị cắt (báo ⚠)",
    "template-fill": "Mẫu SQL + bảng CSV → nhiều câu INSERT",
    "template-fill-broken": "Mẫu lỗi: sai tên cột, sai bộ lọc, thiếu }}",
    "log-patterns": "Gom mẫu log + so 2 log: 1 lỗi mới, 1 mẫu tăng",
    "log-patterns-no-time": "Gom mẫu log không có giờ, thiếu log để so (báo ⚠)",
    "go-to-definition": "Symbol cả folder + Alt+F12: 3 tab JS / SQL / CSS",
    "go-to-definition-missing": "Go to definition: tên trùng, tên không có định nghĩa",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
