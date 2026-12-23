// Phase 18 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/pdf/pdf-demos.js).
(() => {
  const LIST = { pdf: "Tab PDF: lưới trang, xoay / xoá / kéo đổi thứ tự, lưu", "pdf-broken": "Tab PDF: file hỏng (bị cắt dở)", "pdf-locked": "Tab PDF: file có mật khẩu (demo)" };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
