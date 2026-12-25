---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, guide, whats-new, samples, node-test, vm, headless]
---
# Trang hướng dẫn và danh sách viết tay: giữ cho khớp với code

One Editor phase 32. File: `src/one-editor/js/extras/task-guide-data.js`, `js/core/demo-samples-groups.js`, `js/workbench/guide-tab-entry.js`, `tests/task-guide-data.test.js`.

**Danh sách viết tay phải có test đối chiếu danh sách thật**
- Đọc khoá mẫu / phép bằng regex trên source thì sót (đếm được 146 trên 167 mẫu). Chạy thật các file đó trong `vm` với global là `Proxy` trả về stub cho mọi tên lạ thì lấy đủ, không cần dựng cả trang.
- Biến gán vào `globalThis` trong `vm` kiểu này rơi vào stub; lấy kết quả qua giá trị biểu thức cuối của script.
- `deepStrictEqual` so mảng tạo trong `vm` với `[]` ở ngoài thì đỏ dù nội dung giống ("same structure but are not reference-equal"): trải ra `[...x]` trước khi `filter` / `map`.

**Chấm "có gì mới"**
- Nhận người mở lần đầu bằng `localStorage` đọc lúc nạp script, trước khi trang tự ghi `Prefs`. Đọc muộn hơn thì ai cũng thành người cũ.
- Ngày của mục mới nhất để ở file chính, dữ liệu để ở file nạp lười, test giữ hai bên bằng nhau.

**Giao diện**
- Dải nhóm cuộn ngang khi tab hẹp và cuộn dọc khi tab thấp: đưa nhóm đang chọn vào tầm nhìn theo cả hai chiều, bằng `scrollTo` trên chính dải đó. `scrollIntoView` kéo luôn carousel trên điện thoại.
