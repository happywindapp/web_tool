---
applies-to: all
date: 2026-11-22
service: workspace
tags: [headless, puppeteer, screenshot, popup, one-editor]
---
# Headless: `page.screenshot({ clip })` làm đóng menu popup

- **Triệu chứng:** test menu chuột phải (One Editor, menu TortoiseGit) FAIL `Cannot read properties of undefined (reading 'click')` ngay sau bước chụp; ảnh chụp không có menu. Trông như bug app.
- **Nguyên nhân:** `clip` mặc định `captureBeyondViewport: true` ⇒ viewport đổi tạm ⇒ `resize`/`blur` ⇒ `TabMenu` tự đóng.
- **Cách xử lý đúng:** chụp popup với `captureBeyondViewport: false` và để bước chụp là thao tác cuối trên menu đó.
