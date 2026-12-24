// Phase 23 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-23-demos.js).
(() => {
  const LIST = {
    "dashboard-sales": "Dashboard: đường, cột, tròn, bảng từ 1 CSV",
    "dashboard-errors": "Dashboard có vấn đề: ngày thiếu, chữ trong cột số, giá trị âm, cột không có",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
