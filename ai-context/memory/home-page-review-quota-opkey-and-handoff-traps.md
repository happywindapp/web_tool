---
applies-to: all
date: 2026-12-30
service: workspace
tags: [home-page, localstorage, quota, backup, one-editor, diagram-editor]
---
# Trang chủ: đo quota localStorage, khoá opKey trùng, nhắc sao lưu giả và thông báo bị ghi đè

- **Triệu chứng:**
  1. Đồng hồ dung lượng `localStorage` báo gấp đôi thực tế trên Chrome (99,2% khi mới dùng một nửa).
  2. Ghim tác vụ từ ô tìm kiếm nhưng lối tắt mở sai việc (19 khoá trùng, 58/482 mục trỏ sai).
  3. Mới mở Data Workbench hoặc One Editor một lần, chưa nhập gì, về trang chủ đã bị nhắc sao lưu; đổi theme ở `study.html` cũng bị nhắc.
  4. Thả nhiều mục sang One Editor (hoặc SQL DDL sang Diagram Editor): thông báo xin quyền / folder dư / mục bị bỏ qua biến mất.
- **Nguyên nhân:**
  1. Chrome tính quota `localStorage` theo số ký tự (~5,2 triệu code unit), không phải byte UTF-16 `(k.length + v.length) * 2`.
  2. `opKey = tool|go` trùng khi nhiều việc chung `go` (vd các phép One Editor dùng `""` rồi mở bằng hướng dẫn), và `MAX_OP_KEY = 120` cắt mất các khoá có câu tiếng Việt dài (dài nhất 136 ký tự).
  3. `format-tab.js` tự gọi `demo("json")` qua `ed.set()` nên ghi nháp mẫu vào `localStorage`; One Editor tạo sẵn IndexedDB v3 ngay khi mở dù 0 note; `STORAGE_GROUPS` chưa tách khoá `prefs` khỏi dữ liệu cá nhân và chưa lọc giá trị rỗng.
  4. `FileOpen.openMany` gọi `StatusBar.msg("Đã mở n file...")` sau khi `adoptMany` đã hiện thông báo xin quyền; `ShareLink.applyPayload` gọi `DbmlSql.fromSql` rồi `setState` render đè `#info`.
- **Cách xử lý đúng:**
  - Đếm `k.length + v.length` không nhân 2 khi so với `5 * 1024 * 1024`.
  - Dùng `opKey = tool|go|vi`, nới `MAX_OP_KEY = 240`, và lọc bỏ khoá cũ không còn trong `byKey` trước khi ghim để không chiếm chỗ trong 8 lối tắt.
  - Khai báo `prefs` trong `storage-registry.js` (chỉ bỏ qua khi nhắc sao lưu, vẫn giữ đủ trong file sao lưu); `OneEditorReader` chỉ tính dữ liệu ngoài `prefs` và đọc lúc rảnh; `format-tab.js` nạp mẫu ban đầu với `persist = false`.
  - Đặt thông báo xin quyền / folder dư **sau** `FileOpen.openMany`; `ShareLink` dùng `DbmlSql.importSql()` + `holdFlash` sau `setState`.
