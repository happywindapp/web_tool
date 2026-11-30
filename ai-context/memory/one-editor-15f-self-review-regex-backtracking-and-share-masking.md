---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, self-review, regex, share-link, masking]
---
# One Editor phase 15f: self-review — regex quay lui hàm mũ, che giá trị khi chia sẻ, đổi kiểu trả về

Phase 15f (2026-11-27), self-review 1 lần cho cả phase 15 (4 agent: `code-reviewer` + `silent-failure-hunter`, mỗi loại 2 nửa diff).

| Triệu chứng | Nguyên nhân | Cách xử lý đúng |
|---|---|---|
| Mở file CRLF ~25 dòng `key: value` (hoặc file đầu nhiều dòng trống) treo tab | Regex nhận ▶ mặc định (`run-op-picker.js` `BY_HEAD`) có nhóm lặp mà mỗi dòng khớp được 2 cách: `[^\n]*\r?\n` trong `(?:…)*` (CRLF), `(?:\s*#…\n\|\s*\n)*\s*` (dòng trống) ⇒ catastrophic backtracking 2^n | `[^\r\n]*\r?\n`; gom khoảng trắng vào `^\s*(?:#[^\n]*\n\s*)*`. Kiểm bằng script đo mọi regex literal trên input 300 dòng trống / CRLF / `k: v` (test `phase15-review-fixes-pure-modules.test.js` ca 1) |
| 🔗 Chia sẻ link / QR của app lộ giá trị `.env` thật dù có tab So sánh .env | `maskViews` lọc theo `x.lang` (= `d.lang` đã lưu, rỗng khi tự nhận) + tên `.env*`, còn phép so dùng `Docs.effectiveLang` + luôn gồm tab nguồn | View mang `doc: d` (`ShareState.tab` chỉ lấy n/l/t/p ⇒ an toàn); che mọi tab mà phép so thật sự dùng (`tabs(src)`) |
| Link chia sẻ sau F5 không che `.env` / HAR | Hot exit khôi phục tab kết quả nhưng chưa nạp extras ⇒ `typeof EnvCmpOp === "undefined"` ⇒ bỏ qua che | Có tab op cần che ⇒ `await PowerTools.load()` trước; nạp lỗi ⇒ không tạo link, báo đỏ (`link()` trả `false`) |
| HAR hỏng (cắt cụt) đi nguyên văn vào link / QR | `maskViews` `catch {}` giữ text gốc | Không parse được ⇒ thay bằng ghi chú, không bao giờ giữ text gốc |
| 2 HAR > 20 MB: bấm dòng ở pane A ra chi tiết của B | 1 Blob Worker chung chỉ giữ HAR nạp sau cùng | Nhớ `owner`; khác tab hoặc worker báo `not loaded` ⇒ nạp lại text của tab rồi gọi |
| Sửa `EmlMime.b64` (trả `{ bytes, broken }`) làm ⬇ đính kèm hỏng — test node xanh, chỉ headless bắt | Hàm pure được export và pane gọi trực tiếp | Đổi kiểu trả về ⇒ `grep -rn "<Module>.<fn>"` ở cả `js/` và `tests/` trước khi build |
| OpenAPI diff báo "không có thay đổi" cho schema sâu | `OpenApiDoc.build` cắt ở độ sâu 8 (`cut: true`), diff `return` âm thầm | Đếm `a.cut \|\| b.cut \|\| 1 bên circular` ⇒ `r.cut` + ghi chú vàng + dòng trong Markdown; 2 bên cùng circular là bình thường |
| Heredoc Bash ghi `\t` `\n` thật vào regex ⇒ lỗi cú pháp; `\\/` thành `\/` | Bash decode escape trong heredoc | Sửa code có backslash bằng Edit hoặc Write file script `.py` / `.mjs` rồi chạy |
| Boot trace CPU 4× nhiễu min–max ~2,4 s | Đo trong lúc 4 agent review chạy | Đo lại khi máy rảnh (sau review + hồi quy) |

Liên quan: `one-editor-har-schema-openapi-eml-traps.md`, `one-editor-table-compare-jsonl-env-traps.md`, `one-editor-qr-share-and-image-convert-traps.md`.
