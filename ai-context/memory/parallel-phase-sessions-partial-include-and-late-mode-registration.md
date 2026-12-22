---
applies-to: all
date: 2026-12-22
service: workspace
tags: [fin-message-workbench, workflow, parallel-sessions, headless, mobile]
---
# 2 session song song 1 tool: partial include + đăng ký mode muộn

- **Triệu chứng:** 2 AI cùng sửa 1 working tree (không commit giữa chừng) đụng nhau ở template/app; mode của session B không có khi mở `?mode=compose` hoặc link mang `mode`; lỗi layout của mode B (phone ngang: form bị `.mode-pane { overflow:hidden }` cắt, phần dưới không cuộn tới được) chỉ lộ khi chạy ma trận đủ dải ở phase tích hợp.
- **Nguyên nhân:** template + app chỉ nên có 1 chủ; script của mode B nạp sau `FinApp.start()` nên lúc đọc URL mode B chưa đăng ký; CSS phone dùng chung cho chế độ Đọc dài ra và cuộn trang (`body { height:auto }` khi cao ≤ 500 px) còn pane của mode B vẫn `flex:1 1 0` + `min-height:0` + `overflow:hidden`.
- **Cách xử lý đúng:** chủ template tạo sẵn `partials/<mode>-includes.html` (include **sau** script chính) và giao cho session kia sở hữu cùng `js/ui/<mode>-*.js` + CSS + file EN riêng. App nhận đăng ký muộn: `?mode=` / link mode chưa có ⇒ giữ `pending`, mở khi `registerMode(id)`; tới `window.load` vẫn chưa có ⇒ note đỏ + về mode mặc định. Phase tích hợp chạy 1 mình: kiểm nối 2 phía (khứ hồi link mode B, `?mode=` muộn, chuyển dữ liệu giữa mode) và chạy ma trận đủ 4 dải **cho từng mode**, kiểm cả "đáy pane cuộn tới được" (đáy ≤ `scrollHeight` của trang), không chỉ "không tràn ngang". Phone ngang: pane mode B `flex:none; overflow:visible` để trang cuộn như chế độ Đọc. Code: `src/fin-message-workbench/js/ui/fin-workbench-app.js` (`registerMode`), `src/fin-message-workbench/styles/fin-compose-mode.css`.
