---
applies-to: all
date: 2026-12-07
service: workspace
tags: [study, quiz-bank, pdf, font-encoding, localstorage]
---
# Cập nhật đề study: PDF đề cũ lệch font, xóa câu cũ phải giữ chỉ số BANK

- **Triệu chứng 1:** `pdftotext` đề cũ của diendan.vse.vn (vd `De thi moi gioi 2007.pdf`) ra chữ kiểu `Chӭng khoán`, `ÿҥo ÿӭc`, `phѭѫng`; vài chữ đầu dòng thành `7ư`, `Wư`, `/ợi`, `Fủa`, `6ử`.
- **Nguyên nhân 1:** font nhúng ánh xạ lệch cố định: chữ có dấu U+1EA0–U+1EF9 bị ghi thành U+04A4–U+04FD (cộng 0x19FC để trả lại), `ÿ`=đ, `Ĉ`=Đ, `ѭ`=ư, `ѫ`=ơ, `Ѭ`=Ư, `Ǥ`=ỳ, `Ǌ`=ũ; ký tự đầu dòng bị lùi 29 mã ASCII (`7`→T, `W`→t, `/`→L, `F`→c, `O`→l, `6`→S).
- **Cách xử lý 1:** đổi bằng bảng trên (script nhỏ, chạy trong scratchpad), phần lùi 29 mã sửa tay khi chép câu. Đề vse.vn thường trùng bộ "DE THI … SD.doc" (bản có đáp án in đậm) ⇒ lọc trùng giữa 2 file, chỉ tự giải câu không có trong bản .doc.
- **Triệu chứng 2:** cần xóa câu cũ (vd câu TTCK nước ngoài) nhưng `localStorage[KEY]` của bài đang làm lưu **chỉ số** `BANK` (`s.ids`); xóa bằng splice làm mọi câu sau dịch chỉ số ⇒ bài đang làm hiện sai câu.
- **Cách xử lý 2:** đặt câu mới cùng chủ đề vào đúng vị trí câu bị xóa, câu còn lại thêm vào cuối. Lịch sử (`HKEY`) lưu bản chụp nội dung nên không bị ảnh hưởng.
- File đề `.doc` có câu chỉ **tô sáng** (không in đậm) ⇒ không tin tô sáng như đáp án (đề MG có 3 câu tô sáng sai), tự giải và ghi rõ trong `explain`. Chi tiết: `docs/study/mg-dt-ck.md`.
