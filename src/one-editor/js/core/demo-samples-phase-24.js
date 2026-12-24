// Phase 24 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-24-demos.js).
(() => {
  const LIST = {
    "knowledge-base": "Kho ghi chú: 5 ghi chú liên kết, tag, checklist, Backlinks, đồ thị",
    "knowledge-base-broken": "Kho ghi chú: tên trùng, liên kết thiếu / đã xoá, [[…]] trong code",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
