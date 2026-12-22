---
applies-to: all
date: 2026-12-22
service: workspace
tags: [fin-message-workbench, fix-message-parser, share-link, headless]
---
# Link qua lại 2 tool: payload của tool đích + href chờ encode

- **Triệu chứng:** banner "Mở tool kia" mở được trang nhưng trống dữ liệu, sai tab, hoặc tool đích báo "Link không chứa dữ liệu của …"; headless báo banner tiếng Anh dù đã `I18n.set("vi")`; FIX Parser mở link nhưng bảng 0 hàng.
- **Nguyên nhân:** mỗi tool có hợp đồng `#pako:` riêng (FIX Parser `{text, opts, sel, chain…}`, Điện MT `{tab, mode, text, opts, sel, …extra}`) và `openLink` từ chối payload sai dạng. `ShareCodec.encode` là async ⇒ `href` gán muộn; nếu để sẵn `href` trơn thì bấm sớm mở tool không dữ liệu. Headless: module khai báo `const` nên `window.I18n` là `undefined` (phải dùng `typeof I18n`); `textarea` đổi CRLF → LF nên so text phải chuẩn hoá EOL; FIX Parser mặc định "Ẩn session" nên mẫu `35=0` không hiện hàng.
- **Cách xử lý đúng:** đọc `openLink` của tool đích rồi gửi payload tối thiểu đúng hợp đồng đó, chỉ mang phần dữ liệu đúng loại (sang FIX Parser chỉ dòng `8=FIX`, sang Điện MT bỏ dòng `8=FIX`); tab đích suy từ dữ liệu (BIC VSD xuất hiện đầu tiên), đoán sai thì tool đích tự gợi ý chuyển tab. `<a>` render **không có `href`** (không bấm được) tới khi encode xong; chặn kết quả cũ bằng bộ đếm + `isConnected`; URL > 2 MB hoặc encode lỗi ⇒ link trơn tới tool + lý do hiện cạnh link. Test chéo bằng `node --test`: nạp module của cả 2 tool vào 1 `vm`, so tab đoán với `FinIdentify.profileByBic` trên mọi mẫu. Code: `src/fix-message-parser/js/ui/fin-message-handoff-banner.js`, `src/fin-message-workbench/js/ui/fix-parser-handoff-link.js`.
