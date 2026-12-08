---
applies-to: all
date: 2026-12-08
service: workspace
tags: [study, documents, dedupe, sát-hạch, CCHN]
---
# Documents/: thư mục theo môn, quy ước sát hạch, cách dò trùng

- **Triệu chứng:** đổ thêm tài liệu ôn thi vào `Documents/` không biết xếp môn nào (đề sát hạch QLQ gồm cả phần Luật lẫn Chuyên môn); bản sao khác byte (scan lại, đổi định dạng doc↔pdf) lọt qua so hash; prompt 6 cập nhật đề thấy rất nhiều "file mới".
- **Nguyên nhân:** 2026-12-08 đã move toàn bộ `D:\0.Tài liệu on thi` (927 file, ~520 trùng → Recycle Bin) vào `Documents/<môn>/<thư mục gốc>/…`; log CSV từng bước (file giữ, % trùng) ở `Documents/_sort-logs/` (Documents/ không nằm trong git). Các file này chưa vào bảng Nguồn của `docs/study/<ma-de>.md`.
- **Vị trí hiện tại:** 2026-12-08 (sau đó) user move cả bộ sang `D:\Document\Chung chi Chung Khoan\<môn>\` (kèm `_sort-logs\`); `C:\_web_tool\Documents\` giờ chỉ dành cho tài liệu cho người đọc. Đường dẫn `Documents/<môn>/` trong docs cũ = thư mục mới. Bản duy nhất (không có trong git) ⇒ chỉ đọc.
- **Cách xử lý đúng:**
  - Môn theo TT 197/2015: 8 môn chuyên môn (Cơ bản, Pháp luật, Phân tích & đầu tư, Môi giới & tư vấn, TVTC & BLPH, Phân tích BCTC, Quan ly quy, Phai sinh) + 3 CCHN (Môi giới = 4 môn; PTTC = +TVBL +BCTC; QLQ = +Quản lý quỹ & tài sản) + `Other`.
  - Đề/ôn **sát hạch** gắn 1 CCHN → `Chung chi hanh nghe <…>` (kể cả phần Luật của sát hạch QLQ); đề Luật sát hạch không rõ CCHN → Pháp luật; bài giảng/đề khoá chuyên môn → folder môn; tự doanh (môn cũ), hồ sơ cá nhân → `Other`.
  - Dò trùng: SHA-256 trước → giải nén `.rar/.zip` (7z) rồi hash lại → chứa nhau ≥ 90% theo cụm 5 từ (ưu tiên giữ bản đã ở Documents, rồi tên có "đáp án/giải") → PDF scan so ảnh từng trang ≥ 64 px (16 px báo nhầm trang chữ dày là giống). Bản "ĐÁP ÁN" bị coi là trùng ⇒ kiểm bản giữ còn đánh dấu đáp án (bold/màu) trước khi xoá.
  - Text `.doc/.ppt/.xls` cũ: COM Office qua PowerShell (`Documents.Open` ReadOnly + PasswordDocument giả để không treo hộp thoại); `python -I` làm mất `fitz`/`bs4` ở user-site.
