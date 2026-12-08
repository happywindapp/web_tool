---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, quiz-bank, cchn, dedupe, subagent, word-com]
---
# Thư mục CCHN: nhiều file là cùng một đề, subagent chép lệch chỉ số đáp án

- **Đề trùng giữa file:** trong `Documents/Chung chi hanh nghe Môi giới chứng khoán/`, đề sát hạch 2007 phần Môi giới ≡ Đề cương 80 câu câu 1–60; `thicchnck moi gioi.pdf` là bản scan của nó. Hai khoá `dap an de thi sat hach.xls` (81 câu) và `Dap an de thi mg.doc` (60 câu) là khoá của bộ này; câu 61–80 trong `.xls` là phần Tự doanh. `On thi chuyên môn sat hach 1.pdf` chép lại phần lớn đề cương bài tập QLQ 28. Kết quả: lọc 1300 câu thô còn 1122. Gặp đề mới thì gộp trước rồi mới kiểm đáp án.
- **Subagent chép lệch chỉ số đáp án:** có câu `explain` giải đúng nhưng `answer` lại trỏ vào phương án khác (GBT#2 lệnh 005, 006). Validator không bắt được lỗi này. Cách tìm: cho agent khác tự giải lại toàn bộ câu tính toán rồi so với chỉ số `answer`.
- **Một `src` có thể chứa nhiều câu:** bài tập nhiều ý tách thành nhiều câu nhưng giữ chung `src` (GBT#2 có 5 câu, CCHN1#5 có 4 câu). Vì vậy patch theo `src` sẽ ghi đè lên tất cả các câu đó. Khoá patch phải là `src@@<đoạn câu hỏi>`.
- **Lọc trùng sót:** hai câu giống y hệt nhưng một bên ghi phương án "1200 triệu VND", bên kia ghi "1.200", nên Jaccard phương án < 0,6. Nếu đáp án hai bên lại khác nhau (750 / 1.200) thì cặp này lọt cả luật đáp án tương đương. Sau khi gộp, cần dò thêm các cặp câu hỏi giống ≥ 0,9, kể cả khi khác đáp án.
- **Word COM với đường dẫn tiếng Việt:** Word COM không mở được file nằm trong thư mục có dấu (lệch NFC/NFD). Cách xử lý: dùng Python copy sang scratchpad với tên ASCII rồi mới convert `.doc` → `.docx`. File docx có ảnh chụp 2 trang trên 1 ảnh (BAO DAU) thì cắt đôi trước khi đọc. Ảnh scan bị xoay thì xoay lại bằng PIL. Gạch chân dạng nét vẽ không có trong text, phải đọc bằng ảnh.
