---
applies-to: all
date: 2026-11-23
service: workspace
tags: [python, windows, crlf, line-endings]
---
# Vá file bằng Python trên Windows biến cả file LF thành CRLF

- **Triệu chứng:** sau khi vá vài dòng bằng script Python, `git diff` báo đổi toàn bộ file (phase 11e One Editor: 7 file).
- **Nguyên nhân:** `open(p, 'w', encoding='utf-8')` trên Windows dịch `\n` → `\r\n`. Repo web_tool toàn file LF.
- **Cách xử lý đúng:** đọc và ghi bằng `open(p, encoding='utf-8', newline='')`; sau khi vá kiểm `tr -cd '\r' < f | wc -c` = 0. Lỡ rồi thì `sed -i 's/\r$//' f`.
