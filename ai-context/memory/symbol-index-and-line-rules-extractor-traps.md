---
applies-to: all
date: 2026-12-24
service: workspace
tags: [one-editor, symbol, worker, redos, css, opfs]
---
# Chỉ mục symbol cả folder: quy tắc theo dòng, cache theo cỡ + ngày

- **Syntax tree của CodeMirror không đủ:** outline Lezer bỏ qua `const X = (() => {…})()` (module IIFE của repo này) ⇒ tab đang mở cũng phải đi qua cùng bộ quy tắc với file trên đĩa, nếu không symbol "biến mất" khi mở file.
- **Tuyến tính:** cắt mỗi dòng còn 400 ký tự trước khi chạy regex; với file CSS 1 dòng, `indexOf("\n", …)` gọi lại từ đầu mỗi rule là O(n²) khi file không có xuống dòng ⇒ giữ con trỏ xuống dòng chỉ đi tới. Test ReDoS phải có ca "cả file 1 dòng", không chỉ dòng dài.
- **`/*` không phải lúc nào cũng mở comment:** glob `"src/*"` trong chuỗi ⇒ bỏ qua khi trước nó có nháy hoặc `//`.
- **Đo (Chrome headless, OPFS):** 2.000 file lần đầu ~2,1 s, quét lại ~0,6 s (chỉ `getFile()` để lấy cỡ + ngày), tìm mờ trên chỉ mục đó ~6 ms.
- **Test ngưỡng long task (200 ms) chạy một mình:** chạy song song 4 bộ headless đẩy 100 ms lên 214 ms, trông như hồi quy.
