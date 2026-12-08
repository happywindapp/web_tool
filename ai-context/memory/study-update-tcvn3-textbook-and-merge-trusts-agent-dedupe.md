---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, quiz-bank, tcvn3, dedupe, prompt-6]
---
# Cập nhật đề study (prompt 6): giáo trình font TCVN3, bộ đề chỉ có đáp án, gộp không lọc lại với BANK

- **Triệu chứng 1:** text giáo trình NEU 2007 (`Giao trinh co ban/Chuong *.pdf`) ra `Ch−¬ng`, `Tr−êng §¹i häc` — không phải VNI (`ñ`/`ö`) nên bộ đổi VNI không chữa được.
- **Cách xử lý 1:** font TCVN3 (ABC) — map từng ký tự `¸µ¶·¹¨¾»¼½Æ©ÊÇÈÉË®ÐÌÎÏÑªÕÒÓÔÖÝ×ØÜÞãßáâä«èåæçé¬íêëìîóïñòô­−øõö÷ùýúûüþ¡¢§£¤¥¦` → `áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưưứừửữựýỳỷỹỵĂÂĐÊÔƠƯ` cho cả file (`−` U+2212 = ư do PDF đổi soft hyphen). Slide cùng bộ vẫn là VNI ⇒ đổi theo dòng như cũ.
- **Triệu chứng 2:** file `.doc` dạng "Mã câu hỏi CB…" chỉ có câu hỏi + đáp án, không có phương án; đáp án `0.49`, `0.01` là phần trăm bị Excel đổi số. Mã CB đánh lại từ đầu ở mỗi phần ⇒ trùng `src`, map theo `src` ghi đè nhau.
- **Cách xử lý 2:** thêm hậu tố thứ tự vào `src`; câu mới tự tạo 3 phương án nhiễu, `explain` ghi "Đáp án theo file".
- **Triệu chứng 3:** script gộp chạy lại Jaccard với BANK sau khi subagent đã phán từng câu ⇒ bỏ nhầm câu khác nghĩa ("nhận định đúng" vs "sai", giá trái phiếu vs giá cổ phiếu).
- **Cách xử lý 3:** subagent đã đối chiếu BANK thì script gộp chỉ lọc trùng giữa các câu mới (ưu tiên file đề > `.doc` > bộ lớn > tự soạn). Lời dẫn trùng câu cũ mà nội dung khác ⇒ thêm ngữ cảnh vào lời dẫn. Ghi lại câu cũ chỉ đổi đúng dòng có conflict, giữ nguyên byte các dòng khác.
- Script headless study cũ ghi cứng `KEY` của đề khác (`study.pt-dt-ck.exam`) và chủ đề lọc ⇒ sửa theo đề đang kiểm. Bộ "500 câu … 2022" gần như trùng hết bộ 800 câu (8/526 câu mới). Chi tiết: `docs/study/cbttck.md`.
- **Bổ sung 2026-12-08 (PS):** `extract-pdf-text-bold-or-images-for-quiz.py` cắt PDF Word-export thành từng ký tự (`Đ`/`ề` mỗi dòng) ⇒ trích bằng `pymupdf` gom span theo dòng (`bbox.y1`), đánh dấu `flags & 16`/tên font Bold. File `.docx` "đề thi tháng X" có thể chỉ là ảnh chụp câu của file khác + ghi chú dạng câu ("Thay đổi số", "Bài tập tính OI") ⇒ không chép lại ảnh, soạn biến thể/dạng mới theo ghi chú. Bộ ảnh scan nhúng trong `.docx` có thể trùng nguyên bộ `.jpg` đã dùng — xem 1 ảnh trước khi giao agent.
