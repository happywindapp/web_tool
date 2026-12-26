---
applies-to: all
date: 2026-12-25
service: workspace
tags: [home-page, drag-drop, indexeddb, file-handle, secrets, puppeteer]
---
# Trang chủ: dán / thả, chuyển file, chạy module bằng Node

- Đuôi `.txt` không nói gì về nội dung. Tin đuôi file trước thì FIX, JSON lưu thành `.txt` đều thành "văn bản".
- `getAsFileSystemHandle()`, `getAsFile()` và `webkitGetAsEntry()` phải gọi trước `await` đầu tiên, sau đó `DataTransfer` rỗng.
- Handle chuyển sang One Editor chỉ nhận một lần và hết hạn sau 120 giây. Tạo lúc vẽ bảng thì người dùng bấm muộn sẽ gặp thông báo sai ngữ cảnh ⇒ phải làm mới khi bảng còn mở.
- Dò bí mật phải tách khỏi việc nhận loại nội dung: khoá riêng nằm trong JSON service account hay sau dòng `Bag Attributes` không bị nhận là PEM.
- `<dialog>` có `padding`: bấm vào phần padding cũng cho `e.target === dialog`, nên "bấm ra ngoài để đóng" đóng nhầm. Đặt padding ở phần tử con.
- `scripts/load-tool-modules-for-node.js` chạy script của tool trong `vm` với mọi biến lạ là stub. Dùng để đọc danh sách (`Calc.all`, `TaskGuide.LIST`). Script sinh danh mục phải bật `strict`, nếu không một file lỗi sẽ âm thầm làm mất mục.
- Check headless chạy song song không được dùng chung tên file tạm.
