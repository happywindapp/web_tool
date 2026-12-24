// Phase 18 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/pdf/pdf-demos.js).
(() => {
  const LIST = { pdf: "Tab PDF: lưới trang, xoay / xoá / kéo đổi thứ tự, lưu", "pdf-broken": "Tab PDF: file hỏng (bị cắt dở)", "pdf-locked": "Tab PDF: file có mật khẩu (demo)", "pdf-merge": "PDF: gộp 2 file scan mặt trước / mặt sau (xen kẽ)", "pdf-sign": "PDF: ký, đóng dấu, điền form, bookmark", "pdf-photos": "PDF: nén, trích ảnh gốc, xuất trang thành ảnh", "pdf-from-images": "PDF: gộp nhiều ảnh thành 1 PDF", "pdf-scan": "PDF: trang scan → OCR, tìm, PDF tìm kiếm được, thông tin", "pdf-compare": "PDF: so sánh 2 bản (text / trực quan)", "pdf-secure": "PDF: mật khẩu, metadata, làm sạch, che thông tin, trang trắng" };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
