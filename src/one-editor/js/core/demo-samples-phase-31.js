// Phase 31 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/my-ops-samples.js).
(() => {
  const LIST = {
    "my-op-utc": "Phép của tôi: đổi giờ UTC sang +07:00",
    "my-op-json": "Phép của tôi: lấy JSON trong dòng log",
    "my-op-order": "Phép của tôi: gom dòng theo mã lệnh",
    "my-op-syntax": "Phép của tôi: code sai cú pháp (báo lỗi)",
    "my-op-throws": "Phép của tôi: code ném lỗi ở dòng 5",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
