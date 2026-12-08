---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, quiz-bank, prompt-6, documents, xls]
---
# Cập nhật đề study (prompt 6): đề theo môn nằm trong thư mục CCHN, `.xls` cũ đọc bằng Excel COM

- **Triệu chứng 1:** chạy prompt 6 cho PT-BC-TC-DN, thư mục môn chỉ có 3 file `.xls` mới (số liệu SMES 2008). Ảnh `Đề thi Phân tích báo cáo tài chính (chị Na).png` và các bản review đề CCHN Phân tích tài chính lại nằm ở `Documents/Chung chi hanh nghe Quản lý quỹ/QLQ 2026/`.
- **Nguyên nhân 1:** khi sắp `Documents/` (2026-12-08), đề sát hạch được xếp theo CCHN mà không theo môn (xem [documents-subject-folders-sort-and-dedupe.md](documents-subject-folders-sort-and-dedupe.md)). Prompt 6 chỉ so thư mục môn với bảng Nguồn nên không thấy các file này.
- **Cách xử lý 1:** khi cập nhật đề, thêm bước tìm theo tên môn trong các thư mục `Chung chi hanh nghe */` (vd `grep -i "phân tích báo cáo\|PTTC\|BCTC"` trên log `Documents/_sort-logs/06-move-done.csv`). Chỉ liệt kê các file này trong báo cáo, KHÔNG gộp vào đề môn: user chốt (2026-12-08) sẽ dựng đề riêng cho thư mục CCHN sau. Áp dụng cả khi môn và CCHN trùng tên: prompt 6 cho `study/QLQ.html` KHÔNG lấy `Chung chi hanh nghe Quản lý quỹ/` (user chốt lại 2026-12-08) ⇒ kiểm quyết định này TRƯỚC khi đo/trích tài liệu CCHN (lần đó đã mirror 105 file rồi mới dừng).
- **Triệu chứng 2:** cần đọc `.xls` (Excel 97) nhưng Python không có `xlrd`.
- **Cách xử lý 2:** dùng Excel COM qua PowerShell: `Workbooks.Open(path, 0, $true)`, rồi với từng sheet chạy `$ws.Copy()` và `SaveAs(csv, 62)` (CSV UTF-8) vào scratchpad. Đọc CSV bằng Python thì đặt `PYTHONIOENCODING=utf-8`, nếu không thì in tiếng Việt ra console cp1252 sẽ lỗi `UnicodeEncodeError`.
- Bảng số liệu doanh nghiệp theo thời điểm (KQKD quý, top 20, phân ngành) không dùng để ra câu. Chỉ sheet định nghĩa chỉ số mới ra câu được; ghi "theo SMES (2008)" vì đó là quy ước của nhà cung cấp số liệu.
