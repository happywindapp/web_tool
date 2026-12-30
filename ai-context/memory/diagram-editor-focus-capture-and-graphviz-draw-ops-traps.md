---
applies-to: all
date: 2026-12-30
service: workspace
tags: [diagram-editor, execcommand, pointer-capture, graphviz, sql-server, file-system-access]
---
# Diagram Editor: chèn nhầm ô, click sau pointer capture, đọc JSON của Graphviz

- **Triệu chứng:** tự nạp lại file chèn text vào ô Cấu hình, rồi Ctrl+S ghi bản cũ đè bản mới. **Nguyên nhân:** `execCommand("insertText")` ghi vào phần tử đang focus; `focus()` không tác dụng khi textarea bị ẩn hoặc bị `<dialog>` chặn. **Cách xử lý đúng:** chỉ gọi khi `document.activeElement` là ô đích, sau đó so `value` và gán thẳng nếu lệch (`replaceSourceKeepUndo`).
- **Triệu chứng:** bấm node trong HTML xuất ra không có tác dụng, nhưng `dispatchEvent` trong test thì chạy. **Nguyên nhân:** `setPointerCapture` làm `e.target` của click là vùng xem. **Cách xử lý đúng:** dò bằng `document.elementsFromPoint`, test bằng chuột thật.
- **Triệu chứng:** `.drawio` hiện thẻ HTML, mất màu X11. **Nguyên nhân:** `renderJSON` bỏ dấu `<…>` ngoài của nhãn HTML nên `label` không phân biệt được với chữ thường. **Cách xử lý đúng:** đọc chữ từ `_ldraw_` (op `T`), màu từ `_draw_` (op `c`, `C`); Graphviz đã giải sẵn.
- **Triệu chứng:** script SQL Server có `BEGIN TRAN` vẫn giữ lại một phần thay đổi. **Nguyên nhân:** `GO` mở batch mới kể cả khi batch trước lỗi và đã rollback. **Cách xử lý đúng:** `SET XACT_ABORT ON`, sau mỗi batch kiểm `@@ERROR` / `@@TRANCOUNT` rồi `SET NOEXEC ON`.
- **Triệu chứng:** Ctrl+S thỉnh thoảng không lưu, không báo gì. **Nguyên nhân:** cờ `busy` của vòng thăm dò làm `save()` thoát sớm. **Cách xử lý đúng:** xếp hàng chờ, không bỏ qua.
