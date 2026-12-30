---
applies-to: all
date: 2026-12-30
service: workspace
tags: [diagram-editor, html-template, schema-diff, export, headless]
---
# Diagram Editor: trùng ID trong `<head>`, lọc `near:` trên bản hợp diff, và nền D2 khi xuất nhiều view

- **Triệu chứng:** (1) Thêm nút `#btnD2AnimSvg` vào `#exportMenu` ở `<body>` thì nút biến mất/lệch khi chạy; (2) lọc `near:` quanh 1 bảng rồi bật `So schema` làm bộ lọc bị vô hiệu hoá; (3) xuất HTML/PDF nhiều view từ board D2 theme tối bị mất nền tối; (4) script kiểm ma trận ghi `ERR_CONNECTION_RESET` không rõ URL từ `msg.text()`.
- **Nguyên nhân:** (1) `diagram-editor.template.html` từng bị chép nhầm khối `#pdfDlg`, `#htmlDlg`, `#exportBackdrop`, `#exportMenu` vào trong `<head>` (từ phase 08); trình duyệt tự đóng `<head>` và `getElementById` chọn bản đầu, che khuất bug. (2) `DbmlToDot.build` và `DbmlEngine.resolveView` ép `allowed = null` khi `diff` bật, đồng thời không xét FK cũ của bảng bị xoá. (3) `pdf-html-export-dialog.js` gán cứng `bg: "#ffffff"` thay vì `v.bg || "#ffffff"`. (4) Chrome chỉ in URL request lỗi ở `requestfailed`, không luôn kèm trong `console` message text.
- **Cách xử lý đúng:** Luôn quét trùng `id="..."` trên template sau các phase sửa `<dialog>`/menu (không chỉ kiểm bản build bằng DOM `getElementById`). Khi lọc kết hợp diff, xây danh sách cạnh kề trên **bản hợp** (`db.refs` + FK từ `dt.a.fks` của bảng `drop` và FK `state: "drop"` ở bảng `change`). Xuất nhiều view giữ nguyên `v.bg || "#ffffff"` từ `engine.renderAllViews`.
