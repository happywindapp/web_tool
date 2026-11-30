---
name: refactor-workflow
description: Quy trình refactor module không đổi behavior — giữ contract và test xanh, bước nhỏ, gom trùng lặp, tách theo concern, ghi ADR nếu đổi pattern. Dùng khi user nói "refactor", "tách module", "dọn nợ kỹ thuật", "giảm coupling", "đặt lại tên".
---

# Refactor workflow

## Ràng buộc
- **KHÔNG đổi behavior**: giữ contract (`docs/api-contracts/`) và test xanh.
- Đọc `<repo>/readme.md` trước; nêu rõ lý do refactor (nợ kỹ thuật / khó test / trùng lặp).

## Nguyên tắc
- DRY gom trùng lặp · KISS đơn giản hoá · YAGNI bỏ code thừa.
- File < ~200 dòng, tách theo concern.
- Diff từng bước nhỏ, chạy test sau mỗi bước.

## Output
Code đã refactor + test pass. Đổi pattern kiến trúc → thêm ADR vào `docs/decisions/` ở hub hoặc đưa yêu cầu cập nhật vào bàn giao nếu phiên chỉ có repo service. Không tự commit/push.
