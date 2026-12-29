---
applies-to: all
date: 2026-12-30
service: workspace
tags: [crypto-market-board, headless, cors, deribit, coinmetrics]
---
# Bảng giá Crypto: CORS `file://`, API trả phí, `ensureOi` lặp vô hạn và tab ẩn

- **Triệu chứng:**
  1. `etfs.llama.fi/flows` và `/snapshot` đều trả HTTP 404; `pro-api.llama.fi/etfs/*` trả 401 thiếu API key.
  2. Deribit public API trả `Access-Control-Allow-Origin: null` khi gọi với `Origin: null` (dễ tưởng nhầm là chặn CORS).
  3. Khi mock `fapi.binance.com` ít hơn 15 hợp đồng, tab Phái sinh bị treo main thread (`Runtime.callFunctionOn timed out`).
  4. Cửa sổ giá nổi (Document PiP) bị ngưng cập nhật khi tab chính ẩn quá 30 s nếu `Live` vẫn ngủ sang REST 60 s hoặc phụ thuộc `setTimeout`.
  5. CSS `.opt-strikes { display:flex }` viết sau `.opt-chart-mob { display:none }` làm cả hai biểu đồ cùng hiện trên desktop.
- **Nguyên nhân:**
  1. DefiLlama đã chuyển endpoint ETF sang Pro API có API key.
  2. Deribit phản chiếu (echo) lại đúng giá trị header `Origin` gửi lên — với `file://`, chuỗi `"null"` chính là header CORS hợp lệ.
  3. `FuturesPanel.ensureOi` kiểm `oiMap.size < 15`; khi nguồn trả ít hơn 15 mã thì `.then()` gọi `Board.draw(true)` lặp microtask vô hạn.
  4. `Live` mặc định đưa WebSocket đi ngủ sau 30 s khi `document.hidden` và gom tick bằng `setTimeout(700)`.
- **Cách xử lý đúng:**
  - Luôn thử API thật trước khi thiết kế; bỏ qua tính năng ETF khi nguồn free chết (phase 05).
  - Kiểm CORS với cả `Origin: null` và `Origin: https://...` trước khi kết luận; chạy smoke check live từ `file://` trong Chrome headless.
  - Khi cần cập nhật realtime từ tab ẩn (như Document PiP), dùng `Live.keepAwake(true)` và đăng ký `Live.onRawTick` trực tiếp trong `ws.onmessage` kèm throttle bằng `Date.now()` thay vì `setTimeout`.
  - Khi test headless cho `futures-analytics-panel.js`, mock ít nhất 20 hợp đồng (nên sửa tận gốc điều kiện `ensureOi` ở lượt riêng).
  - Trong `options-panel.css`, đặt `.opt-chart-mob { display:none }` sau `.opt-strikes` để đúng độ ưu tiên cascade.
