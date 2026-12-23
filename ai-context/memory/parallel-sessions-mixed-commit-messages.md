---
applies-to: all
date: 2026-12-23
service: workspace
tags: [git, commit, parallel-sessions, review]
---
# Session song song chung working tree ⇒ commit lệch message ↔ nội dung

- **Triệu chứng:** dải `d502798..e00ec2a` (đã push) có commit message không khớp file: `671e7eb "chore(be): bump Go toolchain…"` chứa tab Cổ phiếu/Phái sinh của `vn-securities-calculator` (repo không có Go); `1529f40`, `6b9e0cf` mang message "shell and bond date engine" nhưng chứa Điện MT; `e00ec2a` message `fin-workbench` nhưng chủ yếu là One Editor PDF. Revert/blame theo message sẽ trúng nhầm code.
- **Nguyên nhân:** nhiều session AI chạy song song trên cùng 1 working tree; commit bằng công cụ gom mọi thay đổi (`git add -A` / GitHub Desktop chọn tất cả) ⇒ file của session khác lọt vào.
- **Cách xử lý đúng:** lệnh commit đưa cho user phải `git add <đúng file của phase>` (lấy từ mục Bàn giao) rồi `git diff --cached --stat` trước `git commit`, không `git add -A`. Khi review dải commit: `git show --stat <sha>` từng commit, đối chiếu message. Commit đã push thì không rewrite — ghi chú ở PR/issue.
