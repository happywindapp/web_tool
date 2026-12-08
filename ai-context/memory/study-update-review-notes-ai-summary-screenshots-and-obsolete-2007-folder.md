---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, quiz-bank, prompt-6, review-notes, legal-basis]
---
# Cập nhật đề study (prompt 6): ảnh tóm tắt AI trong ghi chú review, thư mục đề 2007, phiên song song

- **Triệu chứng 1:** file "REVIEW THI CCHN …" chèn ảnh chụp câu trả lời Google AI ("theo Thư viện Pháp luật"), vd "thông báo trong 24 giờ khi tài khoản ủy thác giảm dưới 25%". Subagent dựng câu và ghi căn cứ TT 121/2020, nhưng Điều 19 TT 121 không có mốc đó.
- **Cách xử lý 1:** ảnh tóm tắt AI/blog không phải căn cứ. Chỉ giữ khi có ảnh trích nguyên văn điều khoản hoặc khi đối chiếu được văn bản (bài giảng `Luat 2022 (PDF)/` trích được bằng `pdftotext`). Không đối chiếu được ⇒ bỏ câu.
- **Triệu chứng 2:** sau đợt sắp `Documents/`, thư mục môn có `thi sat hach 2007/` (~260 file): phần lớn là văn bản luật 2003–2008, quy chế và mẫu biểu TTGDCK/VSD; đề `.doc` thời NĐ 144 đã có gần hết trong BANK (62/77 và 25/36 câu trùng).
- **Cách xử lý 2:** chỉ lấy file đề/ôn tập (đề scan có khoanh đáp án); văn bản hết hiệu lực không dùng để tự soạn câu. File môn khác lẫn vào (200 câu PT-ĐT, font TCVN3) ⇒ ghi lại để chuyển môn. Vở viết tay có thể kẹp ảnh chụp "Câu hỏi ôn tập" giáo trình ⇒ xử lý như file đề.
- **Triệu chứng 3:** 2 phiên chạy prompt 6 cho 2 môn cùng sửa `src/securities-exam-calculator/` (cùng file calc luật, i18n, docs, `tools/*.html` build); harness báo "file changed on disk".
- **Cách xử lý 3:** sửa bằng Edit sau khi Read lại (không ghi đè cả file); chạy test + build `-Check` sau cùng để bản build gồm cả thay đổi của phiên kia; ghi rõ trong bàn giao phần nào không phải của mình.
