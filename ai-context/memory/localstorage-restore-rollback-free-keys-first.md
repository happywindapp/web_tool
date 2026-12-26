---
applies-to: all
date: 2026-12-25
service: all
tags: [localstorage, quota, backup, undo]
---
# Trả lại `localStorage` khi đầy bộ nhớ: xoá hết trước, ghi sau

- **Triệu chứng:** nhập file sao lưu gặp lỗi đầy bộ nhớ, trang báo "không có gì thay đổi" nhưng dữ liệu cũ đã mất.
- **Nguyên nhân:** rollback ghi lại từng giá trị cũ trong lúc khoá khác còn giữ giá trị mới lớn hơn, nên `setItem` lại lỗi ngay trong rollback. Undo sau khi nhập thành công cũng dính.
- **Cách làm:** `removeItem` mọi khoá đã đổi, rồi mới `setItem` giá trị cũ. Khoá nào vẫn lỗi (tab khác vừa chiếm chỗ) thì gom lại, báo mã lỗi riêng và cho tải về.
- **Test:** phải có ca một khoá nhỏ đi và một khoá lớn lên. Ca chỉ thêm khoá mới không bắt được lỗi này.
