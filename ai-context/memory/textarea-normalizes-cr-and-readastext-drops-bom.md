---
applies-to: all
date: 2026-12-22
service: workspace
tags: [browser, textarea, file-reader, bom, eol, fin-message-workbench]
---
# Ô nhập textarea đổi CR, readAsText bỏ BOM — tool báo lỗi EOL/BOM mất dữ liệu gốc

- **Triệu chứng:** tool kiểm file (Điện MT .fin, phase 03a) không bao giờ báo `fin.mixed-eol`/`fin.lone-cr` sau khi dán hoặc sửa, không báo BOM với file mở bằng 📂 hay kéo-thả; có CR đứng riêng giữa dòng thì vùng tô màu và việc chọn điện theo caret lệch xuống 1 dòng; lớp tô màu dưới textarea lệch caret trên máy có font monospace không có bản đậm thật.
- **Nguyên nhân:** `<textarea>.value` đổi cả CRLF lẫn CR đứng riêng thành LF. `FileReader.readAsText(f, "utf-8")` tự bỏ BOM. Parser đếm dòng theo `\n` trên văn bản gốc nên dòng/cột của parser khác dòng/cột trên ô khi có CR đứng riêng. Lớp `<pre>` phủ dưới ô có `font-weight`/`font-style` khác ô ⇒ chữ rộng khác ⇒ lệch caret.
- **Cách xử lý đúng:** giữ văn bản gốc trong state (vd `S.raw`) và parse trên bản đó; chỉ lấy lại từ `.value` khi người dùng gõ sửa. Quy đổi vị trí bằng offset: offset trên ô = offset gốc − số cặp `\r\n` đứng trước (tìm nhị phân), dùng chung một hàm cho tô màu, cuộn và chọn theo caret (`src/fin-message-workbench/js/ui/fin-input-and-file-drop.js`, `FinInput.viewOffset`). Đọc file bằng `readAsArrayBuffer` + `new TextDecoder("utf-8", { ignoreBOM: true })`. Lớp phủ chỉ đổi màu. Kiểm headless: đặt `ta.value` chứa `\r` riêng rồi xem vùng tô điện kế tiếp còn bắt đầu bằng `{1:` không; upload file có `﻿` rồi xem parser còn báo BOM không.
