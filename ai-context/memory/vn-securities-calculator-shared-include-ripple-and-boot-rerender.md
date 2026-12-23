---
applies-to: all
date: 2026-12-23
service: workspace
tags: [vn-securities-calculator, vn-stock-price-board, crypto-market-board, build, boot, headless]
---
# `@include ../` liên tool gây STALE chéo & `registerTab` vẽ lại thừa khi boot

- **Triệu chứng:** Sửa chuỗi EN hoặc CSS trong `src/vn-stock-price-board/` rồi chỉ build `vn-stock-price-board` khiến `tools/crypto-market-board.html` bị báo `STALE`; mở `tools/vn-securities-calculator.html` ở CPU chậm 4× tốn thêm vài trăm ms do các tab chưa kích hoạt vẫn gọi full `render()` lúc boot; test chéo bằng `node:vm` nạp toàn bộ `@include` của template vấp lỗi `Cannot set properties of undefined (setting 'uiSize')` / `more.onclick`.
- **Nguyên nhân:** `crypto-market-board` dùng `@include ../vn-stock-price-board/…` nên mọi thay đổi ở file nguồn được chia sẻ ảnh hưởng cả tool anh em. Trong kiến trúc partial include sau `SecApp.start()`, mỗi tab (`bond`, `equity`, `deriv`, `fund`) gọi `SecApp.registerTab(def)` lúc nạp trang — nếu `registerTab` luôn gọi `render()` kể cả khi `id !== state.tab`, trang sẽ phá và dựng lại `#inBody` + chạy lại solver thêm N−1 lần vô ích. Ngoài ra các module chrome thuần DOM (`ui-size-picker-small-medium-large.js`, `phone-pane-switcher.js`, `theme-picker-auto-light-dark.js`, `dom-and-storage-helpers.js`) chạy side effect ngay khi eval.
- **Cách xử lý đúng:** Luôn chạy `pwsh scripts/build-single-file-tool.ps1 -Check` (không `-Tool`) sau khi sửa bất kỳ tool nào có module dùng chung, và build lại mọi tool báo `STALE`. Trong `registerTab(def)`, chỉ gọi `render()` khi `id === state.tab` (sau khi đã kiểm `SecLink.resolvePending`), còn tab khác chỉ cập nhật thanh tab bằng `renderNavAndDemos()`. Khi viết test `node:vm` nạp từ `.template.html`, bỏ qua 4 module DOM chrome hoặc stub đủ `documentElement.dataset` và phần tử DOM cần thiết.
