---
applies-to: all
date: 2026-12-22
service: workspace
tags: [fin-message-workbench, swift-mt, vsdc, validator]
---
# Validator .fin: VSD vẫn ACK field dài/lạ hơn spec

- **Triệu chứng:** smoke check kho điện thật báo hàng trăm `fin.length`/`fin.charset` mức error (TRRF/PROC/RELA > 16 ký tự, `94G::ADDR`/`95Q` > 35 ký tự/dòng, `_`/`@` thô) — trông như lỗi điện nhưng hệ thống thật vẫn chạy.
- **Nguyên nhân:** VSD chấp nhận (ACK rồi echo) điện gửi đi có field vượt độ dài spec; điện VSD gửi về cũng vượt. Chỉ khoá đối soát (`:20:`, `:20C::SEME`) mới gây NAK/T98 thật. Ngoài ra catalog tách qualifier khác tokenizer ở dạng 1 dấu `:` (`:98A:FRDT//`), nên lấy khoá field theo `field.qual` sẽ báo thiếu field oan.
- **Cách xử lý đúng:** độ dài/charset chỉ kiểm điện gửi đi (`b2.io === "I"`), mức warn; error chỉ cho `:20:`/SEME, ngày sai và field bắt buộc thiếu. Trước khi nâng 1 luật lên error, tìm bằng chứng ACK/NAK trong kho (điện gửi đi có ACK + echo ⇒ VSD chấp nhận). Model lấy khoá field bằng `FinCatalog.parseLine` trên dòng gốc, không dùng `field.qual`. Code: `src/fin-message-workbench/js/model/fin-message-validator.js`.
