---
applies-to: all
date: 2026-12-22
service: workspace
tags: [workspace, adr, docs, recovery, template-backup]
---
# Dòng ADR mất trước khi commit: lấy lại từ `.template-backup/`

- ADR #31 (thư viện dữ liệu phase 14) và #32 (formatter WASM phase 15) của One Editor được viết vào `docs/decisions/README.md` ngày 2026-11-27, nhưng chưa từng vào git (`git log --all -S"| 32 |"` rỗng). Commit sau đó (#33 study) dựng trên bản không có 2 dòng này, trong khi INDEX, AGENTS, docs tool vẫn nhắc #31/#32.
- Bản gốc còn trong `.template-backup/pre-1.3.2-261130-1319/docs/decisions/README.md`, do `apply-template` sao lưu trước khi ghi.

**Cách áp dụng:**
- Thấy docs nhắc 1 ADR/dòng mà bảng không có ⇒ kiểm `git log --all -S"<chuỗi>" -- <file>` trước, rồi grep `.template-backup/*/` trước khi dựng lại từ plan.
- Chép nguyên văn dòng từ backup (so 1 dòng lân cận để chắc cùng phiên bản), bỏ `\r`, rồi đối chiếu số phiên bản vendor với `tools/vendor/`.
- Thêm dòng ADR mới ⇒ đếm đủ dãy số `grep -o '^| [0-9]* |'` để không có số nào bị nhảy.
