---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, indexeddb, hot-exit, headless]
---
# Nhiều cửa sổ chung IndexedDB: so `rev` khi ghi, và ghi lúc đóng trang

- **Triệu chứng:** hai tab trình duyệt cùng mở một ghi chú, tab lưu sau xoá mất chữ của tab kia mà không cảnh báo.
- **Nguyên nhân:** ghi theo `id`, không so phiên bản. Khi thêm bước đọc trước khi ghi thì nảy sinh bẫy mới: ở `pagehide` callback của `get` có thể không bao giờ chạy, nên chữ gõ trong ~700 ms cuối bị mất.
- **Cách xử lý đúng:**
  - Đọc, so `rev`, gộp và ghi trong **cùng một** transaction `readwrite`; hàm quyết định phải đồng bộ.
  - Lúc đóng trang chỉ `put` mù một mục `unload:*` rồi `commit()`, lần mở sau mới xử lý. Tính cả các lần lưu đang chạy dở.
  - Bản ghi có mã cửa sổ (`by`) để hai lần lưu chồng nhau của cùng cửa sổ không tự báo xung đột.
  - Mã hoá lại cùng một nội dung cho ra bản mã khác: chữ không đổi thì giữ bản mã đang lưu, nếu không chỉ mở khoá cũng thành xung đột.
  - Bản gốc để gộp là chữ thường: ghi chú vừa đặt mật khẩu thì không được ghi bản gốc đó xuống DB.
- **Headless:** `waitForFunction` mặc định chờ bằng `requestAnimationFrame`, tab nền không có khung hình nên treo tới timeout ⇒ đặt `polling: 100`. Không `grep -r` trong `plans/**/headless/` vì `scratch/` chứa nhiều Chrome profile.
