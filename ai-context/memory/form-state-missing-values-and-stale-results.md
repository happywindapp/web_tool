---
applies-to: all
date: 2026-12-29
service: workspace
tags: [vn-securities-calculator, form, batch, paste-table, goal-seek, testing]
---
# Form nối tiếp: giá trị thiếu và kết quả cũ gây sai số mà test không thấy

- **Triệu chứng:** Máy tính chứng khoán chuyên nghiệp có 197 test đạt nhưng vẫn còn 17 lỗi, phần lớn ra số sai mà không báo gì.
- **Nguyên nhân:** test nào cũng bắt đầu từ form mặc định với dữ liệu đủ. Lỗi nằm ở thao tác nối tiếp và dữ liệu thiếu:
  1. Nạp hồ sơ B sau hồ sơ A bằng `if (!(k in terms)) continue` ⇒ trường B không có vẫn giữ giá trị của A.
  2. Thiếu coupon được thay bằng `0`, thiếu tần suất thay bằng `2`.
  3. Tiêu đề gõ sai ("Coupn") thành cột tên dòng, phép tính lấy giá trị ở form.
  4. Bảng hàng loạt, dải độ nhạy không đổi theo form sau lần chạy trước.
  5. Đơn vị "nghìn đồng" suy từ giá khớp lệnh rồi áp cho cả cổ tức ghi bằng đồng.
- **Cách xử lý đúng:**
  - Nạp hồ sơ: trường tuỳ chọn thiếu ⇒ xoá trống; trường lõi thiếu ⇒ giữ giá trị form và nêu tên ô.
  - Giá trị thiếu ảnh hưởng tới tiền ⇒ lỗi dòng, không thay số mặc định trong im lặng.
  - Kết quả chạy bằng nút bấm phải giữ dấu của đầu vào (JSON các ô đã dùng) để nhắc khi đầu vào đổi.
  - Viết test theo cặp thao tác: nạp A rồi B phải bằng nạp thẳng B; chạy, đổi form, chạy lại.
  - Phép tính nặng gọi lặp (giải ngược, độ nhạy): đo xem thời gian nằm ở đâu trước. Ở danh mục 5.000 lệnh, gần hết là đọc lại cùng một bảng dán; nhớ một lần đọc gần nhất giảm từ ~130 ms xuống ~5 ms mỗi lượt.
