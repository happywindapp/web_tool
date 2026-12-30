---
applies-to: all
date: 2026-12-30
service: workspace
tags: [data-workbench, one-editor, redact, regex, performance, log, i18n]
---
# Bộ che dữ liệu và "tự nhận diện": test ca thuận không thấy lỗi

- **Triệu chứng:** test đều xanh nhưng `P@ss w0rd!x`, `Authorization: Basic …`, `newPassword`, CDATA vẫn lộ; CSV có một ô JSON bị đọc thành log; che 5.000 dòng mất nhiều giây.
- **Nguyên nhân:**
  - Luật che liệt kê ký tự *được phép* trong mật khẩu, nên gặp ký tự lạ là dừng giữa chừng và để lộ phần đuôi.
  - `maskText` coi mọi chuỗi có `@` là email nên giữ nguyên phần sau `@`.
  - `SmartAnonPure.anonymize` chạy cho từng ô / từng chuỗi JSON: mọi thứ dựng từ cả phiên (regex quét lần 2, danh sách `entries`) thành O(n²).
- **Cách xử lý:**
  - Viết luật theo **cách bọc giá trị** (nháy, nháy thoát, trần, thẻ/CDATA) và lấy đến dấu đóng; mỗi ca kiểm cả "không còn mảnh nào" lẫn "khôi phục ra đúng văn bản gốc".
  - Phần dựng từ cả phiên phải cache theo phiên hoặc tính khi đọc (getter). Test tốc độ dùng 5.000 dòng giá trị khác nhau.
  - Nhận diện định dạng có cấu trúc **trước** khi coi là log.
- **Khi sửa module dùng chung** (`Detect`, `SmartAnonPure`, `TableCmp`): chạy `-Check` không kèm `-Tool`; `index.html` cũng nhúng `Detect` nên bị STALE theo.
- **Đợt rà thứ hai (cùng ngày):**
  - Công cụ so sánh phải nói cả phần **không** được so: hai bảng chỉ chung cột khóa từng báo "giống nhau".
  - V8 từ chối regex chứa một chuỗi rất dài (đã gặp ở 100.000 ký tự): giá trị > 5.000 ký tự thay bằng `replaceAll`.
  - `\b[...]+@` chậm bậc hai trên chuỗi dài có dấu `-`: chặn độ dài phần trước `@` (`{1,64}`).
  - Mẫu regex chứa chữ tiếng Việt trong chuỗi bị test i18n coi là nhãn giao diện: viết bằng `\uXXXX`.
