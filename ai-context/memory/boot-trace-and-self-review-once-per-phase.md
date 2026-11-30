---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, performance, boot-trace, self-review, process]
---
# Đo boot CPU 4× chỉ khi cần; self-review 1 lần mỗi phase

- **Triệu chứng:** phase chia nhiều đợt (vd One Editor 14a…14h), đo `cpu4-boot-trace.mjs` (~15–25 phút máy rảnh, N = 9) ở mỗi đợt hoặc mỗi cuối phase dù thay đổi không chạm đường khởi động; số đo lại nhiễu (14h: 2 lượt so baseline ra +39 ms và −370 ms vì máy bận). 2 agent review chạy từng đợt tốn token gần bằng phần code.
- **Nguyên nhân:** coi đo boot là bước định kỳ thay vì kiểm tra theo rủi ro; luật "self-review trước khi báo xong" áp ở mức đợt con thay vì mức phase.
- **Cách đúng (user chốt 2026-11-27, thay luật 2026-11-25):**
  - **Chỉ đo boot khi** thay đổi thêm / đổi việc chạy trước class `typeable` (code top-level, `app-boot.js` trước `typeable`, init đồng bộ, đọc IndexedDB trước khi gõ được), file chính tăng lớn (≳ 50 KB code chạy lúc nạp) hoặc thêm CSS / font / emoji vẽ lúc mở trang, hoặc user nghi chậm / yêu cầu. Code ở bundle nạp lười, lệnh Palette / menu / nhãn / i18n, init ở `idle`, sửa lỗi review, docs ⇒ không đo, ghi 1 dòng "không đụng đường khởi động".
  - Khi đo: máy rảnh, không chạy song song agent / headless / script khác.
  - Self-review: 1 lần ở đợt cuối phase trên toàn bộ diff → sửa → chạy lại test / headless mọi đợt. Mỗi đợt con: build `-Check` + node test + headless của đợt + hồi quy các đợt trước.
