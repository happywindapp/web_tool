---
applies-to: all
date: 2026-12-28
service: workspace
tags: [vn-securities-calculator, batch, localStorage, refactor]
---
# Vẽ lại khi chạy theo mẻ, nuốt lỗi `localStorage`, và test chéo thiếu module sau khi tách file

- **Triệu chứng:**
  1. `BatchRunView`: nếu người dùng đổi ngôn ngữ `VI/EN`, sửa ô đầu vào, hoặc đổi chế độ trong lúc mẻ chạy `setTimeout` đang chạy, sau khi mẻ xong nút `▶ Chạy hàng loạt` bị khoá vĩnh viễn và bảng kết quả không hiện.
  2. `SensView`: chuyển sang chế độ khác giữa lúc chạy bảng độ nhạy 2D khiến lượt tính nền vẫn chạy tiếp dù bảng đã rời DOM.
  3. `SecProfile`: khi `localStorage.setItem` ném `QuotaExceededError`, vẫn báo lưu thành công và cập nhật `customProfiles` trong RAM.
  4. Sau khi tách `equity-fees-and-wac.js` ở phase 01, 2 test của `vn-stock-price-board` (`trade-ledger-replay.test.js`, `corporate-action-proposals.test.js`) fail `ReferenceError: EquityTrades is not defined`.
- **Nguyên nhân:**
  1. Callback `onProgress`/`onDone` giữ tham chiếu DOM cũ (`box.contains(resBox)` trả `false` sau lần render mới).
  2. Hàm `isCancelled()` của `Sensitivity.runChunked` chỉ so token, không kiểm `outArea.isConnected`.
  3. Bỏ qua giá trị `boolean` trả về từ `persist()`/`persistCustom()` và mutate state trong RAM trước khi ghi xong.
  4. Chỉ cập nhật danh sách phụ thuộc trong `tests/load-vn-securities-calculator-modules.js` mà quên `git grep` các tool khác nạp trực tiếp file JS vừa tách.
- **Cách xử lý đúng:**
  - Giữ handle UI hiện hành trên state (`st.ui = { box, syncProgress, syncButtons, renderResult }`) để callback mẻ trỏ đúng DOM mới nếu `st.ui.box.isConnected`.
  - Trong `isCancelled()` của mọi tác vụ chạy theo mẻ gắn với DOM, kiểm cả `!outArea.isConnected`.
  - Ghi `localStorage` thành công rồi mới đổi state trong RAM; trả `null`/`false` hoặc giữ dialog mở và hiện lỗi khi thất bại. Ngoại lệ: tham số hiện hành (`SecProfile.set`) vẫn áp dụng trong phiên và báo "chỉ áp dụng trong phiên này", nếu không người dùng bị chặn bộ nhớ sẽ không đổi được phí.
  - Khi tách 1 file JS sang nhiều file phụ, luôn `git grep -n "<tên-file>" -- src/` để cập nhật mọi test/include chéo và chạy test của các tool liên quan.
