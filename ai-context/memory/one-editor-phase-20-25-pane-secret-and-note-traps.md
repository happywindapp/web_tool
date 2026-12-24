---
applies-to: all
date: 2026-12-24
service: workspace
tags: [one-editor, pane, secrets, i18n, notes, headless]
---
# One Editor · Bẫy gặp ở phase 20–25

- **Dọn pane:** hook được gọi là `v.destroy`, không phải `dispose`. Đặt sai tên thì listener `window` và Worker rò mà không báo lỗi.
- **Pane cũ vẫn nằm trong DOM, chỉ bị ẩn.** Headless phải lấy phần tử có `offsetParent`, không lấy `querySelector` đầu tiên.
- **Ô nhập ghi khi `change`, pane vẽ lại ngay ⇒ mất cú bấm kế tiếp:** nút bị thay giữa `pointerdown` và `click`. Hoãn vẽ tới sau `pointerup`.
- **Giá trị bí mật:** đổi thành `{{biến}}` trước khi ghi vào tab, không che lúc xuất. Khi đã vào tab, nó có mặt ở undo, hot exit, lịch sử, link. Khi thay cùng giá trị ở chỗ khác phải khớp nguyên từ và bỏ qua giá trị toàn số, nếu không sẽ sửa nhầm mã khác.
- **Lỗi nhập liệu trong ô văn bản lớn:** báo lỗi nhưng không vẽ lại, nếu không mất chữ người dùng vừa gõ.
- **Khoá I18n là chính câu tiếng Việt, dùng chung toàn app.** Từ ngắn đã có nghĩa khác ("Loại" = Exclude, "Cột" = Columns, "khác" = is not). Tra trước khi dùng, thêm từ cho rõ nghĩa. Test chỉ bắt chuỗi có dấu; chuỗi không dấu phải tự rà.
- **Liên kết ghi chú theo tên:** chỉ lưu ánh xạ tên → ID khi tên đổi chủ (đổi tên, trùng tên, xoá). Nhập profile phải ánh xạ lại ID.
- **Công cụ Bash có thể bị từ chối ở máy này** ("set-up … takes up nearly all"): chạy build / test / headless bằng PowerShell.
- **Ghi chú có mật khẩu còn lộ qua tab kết quả:** `link.src` có thể nối nhiều tầng (kết quả của kết quả) và `link.opts` chứa giá trị bộ lọc. Dùng `HotExit.fromSecret(doc)`; đặt mật khẩu phải đánh dấu `pending` cho các tab đó để bản ghi cũ bị ghi đè.
- **Vòng lặp trục số:** không `v++` trên giá trị lớn hơn 2^53 (đứng yên, treo trang). Lặp theo chỉ số.
- **`I18n.num` cắt ở 3 số lẻ:** 0,0004 hiện thành 0. Hiển thị dữ liệu dùng `DashExport.num` (15 chữ số có nghĩa).
- **Ngôn ngữ đoán từ nội dung không phải ý người dùng:** ghi chú có front matter bị đoán là YAML. Chỉ dựa vào `doc.lang` hoặc đuôi file.
- **`connect-src` cũng chi phối `<a ping>`** (25c, ADR #38): nới CSP thì soát cả HTML / SVG người dùng, không chỉ `fetch`. `SvgSanitizer` phải bỏ `ping`.
- **Pane có kết quả bất đồng bộ** (response về lúc người dùng đang gõ dở): hoãn vẽ lại tới `change` / `focusout`, nếu không ô đang gõ bị thay và mất chữ.
