// Phase 20 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-20-demos.js).
(() => {
  const LIST = {
    "replace-preview": "Xem trước thay thế trong 2 file (bỏ chọn được từng chỗ)",
    "replace-preview-empty-match": "Xem trước thay thế: regex khớp rỗng, emoji, nhiều dòng",
    "disk-merge": "File đổi trên đĩa: hợp nhất tự động 2 bên sửa khác dòng",
    "disk-merge-conflict": "File đổi trên đĩa: 2 bên sửa cùng dòng, xoá đối đầu sửa",
    "workspace-templates": "Mẫu không gian làm việc: danh sách + lưu từ tab đang mở",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
