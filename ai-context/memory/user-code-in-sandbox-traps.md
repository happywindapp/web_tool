---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, sandbox, worker, csp, cors, user-code, import, merge]
---
# Chạy code user tự viết trong sandbox: các bẫy đã gặp

One Editor phase 31 (ADR #40). File: `src/one-editor/js/extras/sandbox-function-call.js`, `my-ops-runner.js`, `my-ops-use.js`, `js/core/my-ops-pure.js`.

**Chứng minh "không có mạng"**
- `fetch` ném `TypeError` chưa nói lên gì: CORS chặn cũng ném lỗi đó **sau khi** request đã đi. Puppeteer còn phát sự kiện `request` cho cả request bị CSP chặn. Phải dựng server thật trong máy, bật CORS, đếm số lượt tới, và gọi thử server một lần để chắc nó đếm được.
- Thử đủ đường: `fetch` (`no-cors`, `keepalive`), XHR, WebSocket, EventSource, `import()`, `importScripts`, Worker lồng nhau, module Worker, `FontFace`. Thử cả `file://`.

**Dừng code treo**
- Heartbeat từ Worker làm `await` không bao giờ xong trông như còn sống. Chế độ trả một kết quả thì không dùng heartbeat, tính theo lần cuối có kết quả hoặc dòng console.
- Chạy lại theo từng lần gõ phải có khoá "bản mới thay bản cũ", và bản cũ phải tự kiểm còn hiện hành trước mỗi bước. Chỉ có khoá thì bước thứ hai của bản cũ lại huỷ bản mới.

**Worker cùng origin**
- Blob Worker tạo từ trang chính đọc được IndexedDB của trang. Recipe nhiều file dùng loại Worker này, nên bước tự viết phải tách ra chạy ở sandbox.

**Nhập và gộp**
- Sự đồng ý gắn với nội dung code, không gắn với id, và không đọc từ file.
- Gộp kiểu "thay" có thể khớp theo id hoặc tên: hai mục của file khớp cùng một mục ở đây thì mục sau xoá mục trước. Đánh dấu mục đã dùng.
- Đổi id khi gộp thì sửa mọi nơi tham chiếu: bước Recipe, phím tắt, và cả macro (`op-<id>`).
- Code chép từ phép cũ còn dòng `@id`, bấm lưu là đè phép gốc. Tên khác mà id trùng thì phải hỏi.
