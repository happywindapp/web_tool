---
applies-to: all
date: 2026-11-02
service: workspace
tags: [headless, puppeteer, diagram-editor, mermaid, drawio, mobile]
---
# Headless: render thật Diagram Editor và kiểm layout mobile

- **Triệu chứng:** mẫu Mermaid C4 chỉ ra 2 cột (tưởng lỗi sample); draw.io không kết nối; trang điện thoại tưởng không tràn; `node --test <thư mục>` fail giả.
- **Nguyên nhân:** Mermaid C4 ngắt hàng theo `screen.availWidth`; `embed.diagrams.net` kén User-Agent headless; layout tràn làm Chrome mobile tự nới `innerWidth` (390 → 802) nên `scrollWidth` vẫn bằng nó; `node --test` với thư mục lỗi trên máy này.
- **Cách xử lý đúng:** puppeteer dùng Chrome hệ thống `C:/Program Files/Google/Chrome/Application/chrome.exe` (script mẫu ở skill global `chrome-devtools`). CDP `Emulation.setDeviceMetricsOverride` với `screenWidth: 1920` cho C4; đặt User-Agent Chrome thường cho draw.io (`/notifications` 404 vô hại). Mobile: `setViewport({ isMobile, hasTouch })`, đo `innerWidth` chứ không chỉ `scrollWidth`; pinch thật bằng `Input.dispatchTouchEvent` 2 touchPoints. `node --test` truyền danh sách file `*.test.js`.
