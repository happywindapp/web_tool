---
applies-to: all
date: 2026-11-21
service: workspace
tags: [javascript, event-listener, share-link, bug-pattern]
---
# Gắn hàm có tham số tuỳ chọn làm listener ⇒ nhận event vào tham số

- **Triệu chứng:** bấm 🔗 Chia sẻ link sinh link `#enc:`; mở link bị hỏi mật khẩu.
- **Nguyên nhân:** `on("btnShare", "click", ShareLoader.share)` ⇒ `share(pw = "")` nhận PointerEvent làm `pw` (truthy) ⇒ mã hoá bằng mật khẩu "[object PointerEvent]".
- **Cách xử lý đúng:** khi gắn handler (`on(...)`, `addEventListener`, `button(fn)`) cho hàm có tham số, luôn bọc arrow không đối số: `() => ShareLoader.share()`. Review `src/*/js/core/app-boot.js` theo pattern này.
