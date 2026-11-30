---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, self-review, web-worker, patch, curl]
---
# One Editor 14h self-review: worker dùng chung, patch dòng cuối, cURL, phím nhập từ profile

> Phase 14h (2026-11-27). Self-review 4 agent (code-reviewer + silent-failure, 2 nửa diff phase 14) — 57 điểm sau gộp trùng.

## Triệu chứng
- 2 tab xlsx / SQL ▶ gần như cùng lúc ⇒ tab A hiện sheet / bảng của tab B.
- Bấm ■ Dừng checksum folder ⇒ ▶ Kiểm tra checksum đang chạy ở tab khác báo "✓ … OK" dù còn dòng chưa kiểm.
- So sánh ▸ Xuất .patch: file có dòng cuối không xuống dòng ⇒ áp lại ra file khác / `git apply` từ chối.
- `curl --max-redirs 5 https://…` ⇒ code sinh ra gọi `http://5`; `-sX POST` ⇒ URL là `POST`.
- Nhập profile có `save: ["s"]` ⇒ gõ chữ "s" ở đâu cũng Lưu; 2 lệnh cùng phím ⇒ 1 lệnh chết, bảng ⚙ không báo.

## Nguyên nhân
- Blob Worker giữ **1 trạng thái** (1 db / 1 workbook) nhưng mỗi lần chạy gồm nhiều `call` rời ⇒ lần chạy sau nạp đè giữa chừng; Dừng = terminate worker chung.
- `create` của patch coi dòng cuối "b" và "b\n" là cùng một dòng ngữ cảnh.
- Parser cURL chỉ biết một tập option nhận giá trị; option lạ bị coi là cờ ⇒ giá trị của nó thành URL.
- `KeyBindings.clean` chỉ chuẩn hoá cú pháp, không áp luật "bước đầu cần Ctrl / Alt / F-key"; `effective()` không khử trùng giữa các override.

## Cách xử lý đúng
- Worker có trạng thái ⇒ xếp hàng mọi lần chạy (`chain = p.catch(() => {})`), gói "nạp + đọc" thành 1 bước, cache key kèm `worker.epoch`; job chỉ dừng khi **chính nó** bị dừng.
- Diff: đánh dấu dòng cuối thiếu `\n` trước khi so, in kèm `\ No newline at end of file`; fuzz create → apply khứ hồi (có / không newline cuối).
- cURL: liệt kê đủ option nhận giá trị, option lạ ⇒ note "kiểm lại URL", option không có tương đương ⇒ note.
- Dữ liệu nhập (profile, link) đi qua **cùng luật** với UI nhập tay; trùng giữa các override ⇒ override trước giữ phím.
- Checksum nội dung tab ⇒ hash bytes như khi lưu (`LocalFs.encode(text, doc)`), không phải text LF của editor.
