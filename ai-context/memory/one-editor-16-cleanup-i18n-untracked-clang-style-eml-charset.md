---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, i18n, clang-format, eml]
---
# One Editor phase 16 — bẫy khi dọn lỗi tồn (i18n file mới, clang-format style, charset .eml, AltGr)

## Triệu chứng
1. Script quét chuỗi tiếng Việt thiếu bản English (dựa trên `git diff`) báo "đủ", nhưng UI English vẫn còn chữ Việt ở pane mới.
2. Muốn giữ worker clang-format khi style sai mà không biết lỗi là trap WASM hay lỗi thường.
3. Test ".eml charset lạ ⇒ ghi chú" không ra ghi chú.

## Nguyên nhân
1. `git diff` không thấy file **untracked** (module 15c–15e chưa commit lần nào).
2. clang-format 23.1.1 (vendor) ném **`Error` thường** khi style sai; chỉ `WebAssembly.RuntimeError` là trap làm hỏng bộ nhớ WASM.
3. Phần MIME 7bit / 8bit lấy thẳng text của tab (đã giải mã), `charset` chỉ dùng khi giải base64 / quoted-printable.

## Cách xử lý đúng
1. Quét cả `git ls-files --others --exclude-standard src/one-editor/js` (hoặc liệt kê tay chuỗi trong file mới), rồi quét trùng khoá với data-workbench + fix-message-parser.
2. Worker trả `{ fail }` cho lỗi thường, chỉ ném lại khi `e instanceof WebAssembly.RuntimeError`; trang chỉ `stop()` worker khi call bị reject. Kiểm bằng test node chạy WASM thật (`tests/wasm-code-formatters-cli-parity.test.js`).
3. Test charset lạ dùng `Content-Transfer-Encoding: base64`.
4. AltGr = Ctrl+Alt: `Commands.onKey` chỉ bỏ qua phím tắt khi phím chữ / số gõ ra ký tự khác và (`getModifierState("AltGraph")` hoặc ký tự không phải chữ cái) — không chặn layout Kirin.
