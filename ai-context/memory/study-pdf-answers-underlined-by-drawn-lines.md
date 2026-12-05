---
applies-to: all
date: 2026-12-06
service: workspace
tags: [study, pdf, pymupdf, quiz-extraction]
---
# Đề ôn tập PDF: đáp án gạch chân là đường kẻ vẽ, không phải thuộc tính font

- **Triệu chứng:** `pdftotext`/`pypdf`/`scripts/extract-pdf-text-bold-or-images-for-quiz.py` trích đủ câu hỏi nhưng không thấy đáp án (không có `**…**`), dù mở PDF thấy phương án đúng được gạch chân (vd `Documents/Quan ly quy/câu hỏi ôn QLQ _ giải.pdf`).
- **Nguyên nhân:** gạch chân là đường kẻ ngang vẽ riêng (vector drawing) dưới dòng chữ, không gắn vào span chữ ⇒ công cụ trích text bỏ qua.
- **Cách xử lý đúng:**
  - Dùng `pymupdf`: `page.get_drawings()` lấy đường ngang (cao ≤ ~2 pt), khớp với span chữ có `bbox.y1` ngay trên đường và giao theo trục x ⇒ đánh dấu phương án đó; đối chiếu lại ảnh trang (`page.get_pixmap`) cho vài câu.
  - `python -I` bỏ qua user site-packages ⇒ không import được `fitz` cài `--user`; script tự viết đặt ngoài thư mục tài liệu rồi chạy không `-I`.
  - Console Windows cp1252 làm `print` tiếng Việt/ký tự `→` lỗi `UnicodeEncodeError` ⇒ `sys.stdout.reconfigure(encoding="utf-8")` (`-I` bỏ qua `PYTHONIOENCODING`).
  - Nhiều file ôn tập là bản gần trùng của nhau: gộp theo nội dung, giữ 1 câu, so đáp án giữa các bản — chỗ lệch thường là đáp án sai trong một bản.
