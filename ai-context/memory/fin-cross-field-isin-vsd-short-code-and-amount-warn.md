---
applies-to: all
date: 2026-12-23
service: workspace
tags: [fin-message-workbench, swift-mt, validator, isin, cross-field]
---
# Luật chéo field & ISIN .fin: MT546 Carbon đặt mã ngắn sau "ISIN " và 90B Bond bỏ ACTU/

- **Triệu chứng:** khi bật `fin.isin-check` mức `error` cho mọi `:35B:` bắt đầu bằng `"ISIN "`, smoke check kho thật báo 14 lỗi `error` ở điện `carbon.mt546.withdraw`; ngoài ra `fin.x-amount` bỏ lọt MT518 Bond nếu chỉ parse `90B::DEAL` có tiền tố `ACTU/`.
- **Nguyên nhân:**
  - VSD đặt mã hạn ngạch/tín chỉ nội địa 6 hoặc 9 ký tự ngay sau `"ISIN "` trong `:35B:` của 14 điện Carbon MT546 (những dòng này vốn đã bị `fin.format` cảnh báo vì khác `12!c`).
  - Điện MT518 Bond thật bỏ tiền tố `ACTU/` (`:90B::DEAL//VND100000` thay vì `ACTU/VND100000,`, đã ghi ở `bond.dev.90b-deal-no-actu`).
  - Có 6 file MT518 Bond UAT trong kho mà `19A::SETT` giữ bằng đơn giá trong khi `36B` là `UNIT/2` hoặc `UNIT/3` ⇒ `fin.x-amount` cảnh báo đúng.
- **Cách xử lý đúng:**
  - Thu hẹp `fin.isin-check` chỉ áp cho ứng viên đúng 12 ký tự (`/^ISIN ([A-Z0-9]{12})$/`), để mã ngắn nội địa cho `fin.format` (warn) ⇒ 0 báo nhầm mức `error` trên cả 3 kho thật.
  - Parser `90B::DEAL` cho `fin.x-amount` và `fin.x-currency` chấp nhận cả có `ACTU/` lẫn bỏ `ACTU/`, bỏ qua `PRCT/` và các mã ngoài `ACTU`; giữ `fin.x-amount` mức `warn`.
  - Code: `src/fin-message-workbench/js/model/cross-field-business-rules.js` và `src/fin-message-workbench/js/model/swift-value-format-check.js`.
