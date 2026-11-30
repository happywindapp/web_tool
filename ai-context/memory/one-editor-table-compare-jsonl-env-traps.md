---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, table-compare, jsonl, toml, env]
---
# One Editor: so sánh bảng · JSONL · TOML · .env — bẫy đã gặp

Phase 15c (2026-11-27). Module: `js/extras/table-compare-by-key-pure.js`, `table-transpose-pivot-pure.js`, `jsonl-toml-env-tools-pure.js`, `table-compare-op-and-worker.js`, `env-compare-op-and-pane.js`.

| Triệu chứng | Nguyên nhân | Cách xử lý đúng |
|---|---|---|
| Thêm `"khác": "different"` làm bộ lọc cũ hiện chữ sai | Khoá i18n là chuỗi tiếng Việt **toàn cục**; `"khác"` đã là `"is not"` (toán tử lọc, data-workbench) | Chuỗi ngắn mới ⇒ quét trùng khoá trong mọi `js/i18n/` của one-editor + data-workbench + fix-message-parser; trùng nghĩa khác thì đổi chuỗi (`"khác nhau"`) |
| Match & Fill ghi `42.10` thành `42.1` | `SqlTabsPure.readTable` đổi ô CSV dạng số thành number | Output dạng bảng dùng `readTable(text, lang, true)` (ô giữ chuỗi gốc); so số qua regex trong `TableCmp.same` |
| Kết quả so sánh khác SQL khi khoá rỗng | SQL: `NULL = NULL` không đúng ⇒ không JOIN | `TableCmp.keyOf` trả `null` khi 1 phần khoá rỗng ⇒ dòng đó "chỉ trái / chỉ phải"; test so với sql.js thật trong node `vm` |
| Lỗi JSON không có dòng:cột | V8 có lúc chỉ báo `Unexpected token ','…` (không `position`) | `JsonlTomlEnv` tự dò offset lỗi (`badAt`) rồi quy ra dòng:cột |
| Giá trị `.env` lọt vào link chung | 🔗 Chia sẻ link của app gói text mọi tab | Khi có tab kết quả `env-compare`, `ShareLoader.share` gọi `EnvCmpOp.maskViews` (giá trị → `<value-N>`, giữ được so sánh). Kết quả + `link.opts` không bao giờ chứa giá trị; 👁 chỉ ở RAM của pane |
| Headless: nhãn Markdown ra tiếng Anh | Demo chạy lúc boot trước `I18n.set("vi")` | Chạy lại op sau khi đặt ngôn ngữ, hoặc regex nhận cả 2 thứ tiếng |
| 100k × 2 dòng làm đơ trang | Parse + so trên main thread | > 50k dòng ⇒ Blob Worker giữ bảng + kết quả, trang chỉ xin trang 1.000 dòng (`page`), xuất CSV trong worker; đo: long task lớn nhất 58 ms |
