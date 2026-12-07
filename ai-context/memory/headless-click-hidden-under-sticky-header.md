---
applies-to: all
date: 2026-12-07
service: workspace
tags: [headless, puppeteer, study, sticky-header]
---
# Headless: `page.click` trúng header dính thay vì nút

- **Triệu chứng:** puppeteer `click("#home")` ở trang kết quả study không chuyển trang, không lỗi; `elementFromPoint` tại tâm nút trả `H1` của header.
- **Nguyên nhân:** `click` cuộn nút sát mép trên viewport, header `position: sticky` đè lên nút. Người dùng thật không gặp vì họ bấm nút đang thấy.
- **Cách xử lý đúng:** trước khi click, `scrollIntoView({ block: "center" })` rồi mới `page.click(sel)` (helper `clk`). Đừng sửa trang.
- **Kèm:** `page.emulateMediaType("print"/null)` xoá luôn `emulateMediaFeatures` (prefers-color-scheme dark) ⇒ ảnh chụp sau bước in ra nền sáng; giả lập dark lại sau khi đổi media type.
