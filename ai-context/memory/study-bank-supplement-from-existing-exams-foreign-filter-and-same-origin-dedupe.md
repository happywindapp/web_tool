---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, quiz-bank, cchn, dedupe, foreign-filter, supplement]
---
# Bổ sung bank từ đề có sẵn: lọc "nước ngoài" quá rộng, lọc trùng trong cùng đề nguồn báo nhầm

- **Bối cảnh:** CCHN-PTTC chỉ có 3 file đề/review (133 câu) ⇒ bổ sung ~3.400 câu từ PL-CK-TTCK, PT-DT-CK, PT-BC-TC-DN, TVTC-BLPHCK, PS theo chủ đề ưu tiên. Script gộp ở `docs/study/cchn-pttc.md` mô tả luật chọn.
- **Triệu chứng 1:** regex "chứng khoán nước ngoài" bắt 150 câu, gồm quyền chọn "kiểu Mỹ/kiểu châu Âu", bài tính đơn vị USD của giáo trình ("bé Minh" — đề thật có), luật về CTCK nước ngoài **tại Việt Nam**. **Cách đúng:** chỉ bỏ câu nhắc thị trường/chỉ số/tài sản nước ngoài cụ thể (Dow Jones, S&P, Nikkei, SMI, GBP, pounds, ounce…), `(?<!kiểu )Mỹ`, không áp cho chủ đề Luật; in danh sách ra xem trước khi chốt.
- **Triệu chứng 2:** lọc trùng báo ~75 cặp trùng ngay trong 1 đề nguồn (các ý khác nhau của cùng bài, đổi số cố ý). **Cách đúng:** đề nguồn đã lọc trùng ⇒ chỉ so giữa các nguồn khác nhau; liệt kê cặp khác đáp án để giữ tay (ý a/b/c của cùng bài, câu cùng lời dẫn khác số liệu).
- **Triệu chứng 3:** file "Cau hoi sat hach … .docx" cắt cụt ô phương án (`ph&aacu`), đề bài thời QĐ 27/2007 có bản đầy đủ trong CCHN-QLQ/CCHN-MGCK/PT-BC-TC-DN — grep đoạn đặc trưng ở `study/*.html` để khôi phục. Hai bank có sẵn từng chốt khác nhau cho cùng câu (SH#20 "III và IV" vs "Chỉ IV") ⇒ giải lại theo văn bản gốc, không chép bank nào.
- **Phân loại Lý thuyết/Bài tập tự động:** đếm số liệu trong đề phải bỏ số hiệu văn bản/năm ("Luật CK 2019", "TT 121/2020"), nếu không câu luật bị xếp Bài tập; đáp án dạng "U = 8% > 7% ⇒ đầu tư" vẫn là câu tính.
