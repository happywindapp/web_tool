---
applies-to: all
date: 2026-12-30
service: workspace
tags: [study, localstorage, backup, cross-sync, diff-answer]
---
# Study: bẫy gộp `.wrong` rỗng, trần ký tự `localStorage`, và 75 câu trùng lời dẫn khác đáp án

- **Triệu chứng:** (1) Gộp sao lưu làm sống lại câu sai đã xóa hoặc đã xong vòng củng cố, mất dữ liệu `study.calc.*`, và rollback khi `freeSpace()` chạy vẫn để lại history bị rút gọn; (2) dung lượng `study.*` báo gấp đôi vì nhân `× 2` (byte UTF-16) rồi so với trần 5 MB của trình duyệt tính theo ký tự; (3) `ReviewBookmarks`, `GlobalSearch` và `ReviewWrong` lấy sai đáp án hoặc không lan truyền đúng với 75 câu trong `question-diff-answer.js`.
- **Nguyên nhân:** `mergeEntries` bỏ ghi `{}` cho `.wrong` rỗng (khiến `loadWrong()` dựng lại từ history), mặc định ghi đè khóa lạ bằng bản file, không xét `study.hub.seen` riêng của từng bên, và `commitSafe` chỉ rollback danh sách `written`/`removed` mà bỏ sót history bị `freeSpace()` sửa; `ReviewBookmarks`/`GlobalSearch` chưa dùng `v.slug` và `StudyProgress.answerKey`; `review.html` thiếu nạp `question-diff-answer.js` và `study-cross-sync.js`.
- **Cách xử lý đúng:** Giữ `"{}"` cho `.wrong` khi khóa có ở local hoặc chỉ có trong file và local chưa có history; dùng `StudyProgress.answerKey` làm nguồn chuẩn duy nhất cho mọi chỗ tách câu khác đáp án; luôn so sánh `prevMap` với `localStorage` hiện tại khi rollback sau `freeSpace()`; đo dung lượng `localStorage` theo `k.length + v.length` (ký tự), giữ trần `5 * 1024 * 1024`.
