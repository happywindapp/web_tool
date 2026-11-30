---
applies-to: all
date: 2026-11-30
service: workspace
tags: [one-editor, indexeddb, boot, cache, race]
---
# Cache lười đọc IndexedDB lúc boot bắt nhầm "chưa mở" (thùng rác rỗng sau F5)

- **Triệu chứng:** Sau F5, icon 🗑 / mục Thùng rác / tab 🗑 trống dù IndexedDB còn bản ghi (`NotesDb.trashList()` đọc thẳng vẫn thấy); headless `phase10 · bin survives F5` FAIL.
- **Nguyên nhân:** Từ phase 13 boot vẽ Explorer + rail (`Explorer.render`, `SidePanels` badge) **trước** `await NotesDb.open()`. `TrashStore.summary()` → `list()` → `NotesDb.trashList()` trả `[]` khi `ok` còn false, và `list()` cache `[]` tới lần đổi thùng rác kế tiếp.
- **Cách xử lý đúng:** Cache lười nào đọc `NotesDb` mà có thể bị gọi từ đường render lúc boot ⇒ chụp `NotesDb.ok` trước khi đọc, chỉ cache khi DB đã mở (`src/one-editor/js/providers/explorer-trash-indexeddb-store.js`). Không móc `NotesDb.open` gọi ngược module khác — render sau boot (`HotExit.restore` → `Views.onChange` → `Explorer.render`) tự đọc lại. Khi thêm cache mới: grep xem nó có chạy trước dòng `await NotesDb.open()` trong `js/core/app-boot.js` không.
