---
applies-to: all
date: 2026-11-25
service: workspace
tags: [codemirror, cm6, one-editor, panel]
---
# CM6 `showPanel` dùng lại panel cũ ⇒ phải vẽ lại trong `update()`

- **Triệu chứng:** thanh dán thông minh (One Editor 14a) vẫn hiện "JWT" và chạy `jwt` sau khi dán lại một cURL. Test headless chỉ dán 1 lần nên không bắt được.
- **Nguyên nhân:** `showPanel.from(field, v => v ? panel : null)` giữ nguyên instance panel khi hàm constructor trả về vẫn là cùng 1 hàm, chỉ gọi `panel.update(u)`. Panel vẽ 1 lần từ `view.state.field(F)` + nút bind closure ⇒ dữ liệu cũ.
- **Cách xử lý đúng:** trả `{ dom, update(u) { vẽ lại khi u.state.field(F) đổi } }` và đọc field lúc bấm nút. Xoá panel (`null`) phải dispatch rõ ràng (vd sau lần dán không nhận ra gì).
