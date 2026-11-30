---
applies-to: all
date: 2026-11-30
service: workspace
tags: [headless, puppeteer, one-editor, mobile, i18n, flaky]
---
# Headless chập chờn: tap lúc carousel còn trượt · đổi EN khi tooltip đang cất title

- **Triệu chứng:** One Editor ≤ 640 px: `page.tap` vào icon dải hoạt động trúng icon khác / ra ngoài (FAIL ổn định ở 640, chập chờn ở 390); `.activity` có `getBoundingClientRect().left` âm. Kiểm EN báo còn `aria-label` tiếng Việt ("Cài đặt") trên thanh hoạt động, lúc có lúc không.
- **Nguyên nhân:** (1) Carousel điện thoại `#work` cuộn `scroll-behavior: smooth` giữa 3 trang; vài trăm ms sau khi mở demo / `SidePanels.show` nó vẫn đang trượt, nút di chuyển dưới điểm tap. (2) `HoverTips` chuyển `title` sang `data-tip-title` khi chuột headless còn đậu trên nút; `I18n.set("en")` gọi thẳng chỉ dịch thuộc tính `title` ⇒ bản cất giữ tiếng Việt quay lại khi tooltip đóng. Người dùng thật luôn có `pointerdown` / `keydown` (HoverTips đóng trước) nên không gặp.
- **Cách xử lý đúng:** Chờ `#work.scrollLeft` đứng yên ≥ 3 lần đo cách 50 ms trước khi tap (helper `settled(page)` ở `plans/261118-0209-one-editor/headless/phase12-headless-common.mjs`; reset trạng thái đầu mỗi lần gọi) — không tăng `sleep`. Bước đổi ngôn ngữ trước khi quét tiếng Việt trên thanh có HoverTips: `page.click("[data-lang=en]")`, không `I18n.set`. Demo chọn sẵn mục bất đồng bộ (vd `explorer-display` chọn `banner.svg`) ⇒ chờ `.fi-row.on` trước khi tap ô chọn. Script cũ kỳ vọng danh sách cố định (số nhóm tab ⚙, kết quả tìm cài đặt) ⇒ chọn theo tên, không theo chỉ số.
