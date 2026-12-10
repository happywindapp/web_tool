---
applies-to: all
date: 2026-11-25
service: workspace
tags: [headless, puppeteer, one-editor, codemirror]
---
# Headless One Editor: `Views.add` chưa đủ để gõ phím vào tab

- **Triệu chứng:** script puppeteer thêm tab bằng `Views.add(doc, gi)` rồi `page.keyboard.type(...)` ⇒ doc vẫn trống, popup autocomplete không hiện.
- **Nguyên nhân:** `Views.add` chỉ thêm tab vào view, không hiện và không focus.
- **Cách xử lý đúng:** làm như `ShareLoader.load`: `Views.add(d, gi); Views.activate(gi, d.id, false); Views.focus(gi);` rồi mới gõ. Popup gợi ý là `.cm-tooltip-autocomplete li`; đổi layout 4 view bằng `Actions.setLayout("4g")`.
