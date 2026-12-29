---
applies-to: all
date: 2026-12-29
service: workspace
tags: [one-editor, data-workbench, regex, anonymizer, redaction]
---
# SmartAnonPure: regex SĐT ăn timestamp, FIX `1=` ăn `11=`, khóa JSON/XML bị lọt

- **Triệu chứng:** Khi che log chứa JSON/XML/FIX bằng `SmartAnonPure` (`src/one-editor/js/extras/smart-anonymizer-pure.js`): (1) `"accountNo":"DEMO001001"` / `"password":"..."` / `<accountNo>...</accountNo>` không bị che; (2) `2026-12-25 10:00:01` bị đổi thành `2PHONE_01:00:01`; (3) FIX `11=ORD987654` có thể khớp `1=`.
- **Nguyên nhân:** Luật khóa cũ chỉ khớp `key[:=]val` không có dấu nháy đóng/escape `\"` và không có mẫu thẻ XML `<tag>val</tag>`; regex SĐT `/(?:\+84|0)(?:[\s.-]?\d){8,10}\b/g` thiếu ranh giới đầu nên khớp `026-12-25 10` giữa năm `2026`; `1=` trong alternation không có ranh giới trái.
- **Cách xử lý đúng:**
  - Dùng helper `keyRules` sinh 2 mẫu cho mỗi loại: key-value chấp nhận `\\?["']?` quanh dấu `[:=]` (phủ cả JSON, JSON thoát `\"`, XML attr) và thẻ XML `<(?:ns:)?key(?:\s+[^<>]*)?>\s*(val)(?=\s*<\/)`.
  - Thêm `(?<![A-Za-z0-9_])` ở đầu regex SĐT và đầu `1=` của FIX.
  - Quét lần 2 bằng 1 regex gộp dài→ngắn `(?<![A-Za-z0-9_])(?:...)(?![A-Za-z0-9_])` (tối thiểu 6 ký tự) để không đè token vừa thay.
