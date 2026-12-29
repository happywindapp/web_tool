---
applies-to: all
date: 2026-12-29
service: workspace
tags: [vn-securities-calculator, bond, day-count, excel, ics, testing]
---
# Kiểm công thức tài chính bằng một bản cài độc lập

- **Triệu chứng:** hàng trăm test đạt nhưng trái phiếu 30/06–30/12 ra lãi dồn tích 4.152 thay vì 4.129; giá trái phiếu có kỳ đầu dài lệch `ODDFPRICE` khi đếm ngày Act/360, Act/365.
- **Nguyên nhân:** test lấy kỳ vọng từ chính cách hiểu của code. Hai chỗ hiểu sai:
  1. Quy tắc cuối tháng xét theo ngày trả lãi đầu. Đúng: theo ngày **đáo hạn**; 30/06 là cuối tháng nhưng trái phiếu đáo hạn 30/12 thì kỳ trước là 30/12, không phải 31/12.
  2. Số mũ chiết khấu của kỳ đầu dài cộng tỷ lệ ngày của từng kỳ. Đúng theo Microsoft: mỗi kỳ giả định trọn vẹn tính là 1, chỉ kỳ đang chạy tính `DSC/E`. Act/Act che lỗi vì tỷ lệ một kỳ trọn luôn bằng 1.
- **Cách làm đúng:**
  - Viết lại công thức từ tài liệu gốc trong file test, không gọi hàm của tool; neo bằng ví dụ số của tài liệu rồi mới quét nhiều bộ ngày.
  - Quét đủ: mọi quy ước đếm ngày, tần suất, đáo hạn ngày 28/30/31, thanh toán đúng biên kỳ (ngày phát hành, đầu kỳ giả định).
  - Định danh sự kiện lịch lấy ngày **trước khi dời** ngày nghỉ; sau Tết hai kỳ có thể dời về cùng một ngày.
