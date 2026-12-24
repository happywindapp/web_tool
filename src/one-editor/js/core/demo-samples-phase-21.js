// Phase 21 demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/phase-21-demos.js).
(() => {
  const LIST = {
    "reconcile-group": "Đối soát: sao kê vs sổ, gom theo mã lệnh, sai số 1",
    "reconcile-errors": "Đối soát 1:1: khoá trùng / rỗng, ngày hỏng, khác đơn vị tiền (có lỗi)",
    "recipe-batch": "Recipe cho nhiều file: chọn trường → che → CSV (có 1 file hỏng)",
    "data-gen-ddl": "Sinh dữ liệu: 3 bảng có khoá ngoại từ CREATE TABLE",
    "data-gen-errors": "Sinh dữ liệu: ca lỗi cố ý + khoá trỏ vòng (có báo lỗi)",
    "data-gen-sample": "Sinh dữ liệu từ JSON mẫu, có họ tên Việt",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
