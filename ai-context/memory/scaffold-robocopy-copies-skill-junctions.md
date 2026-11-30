---
applies-to: all
date: 2026-10-19
service: workspace
tags: [git, scaffold, robocopy, junction, windows]
---
# Scaffold template bằng robocopy chép junction `.claude/skills` thành thư mục rỗng

- **Triệu chứng:** sau khi copy template sang project mới, `scripts/link-shared-skills.ps1` báo
  `SKIP .claude\skills - la thu muc that`.
- **Nguyên nhân:** robocopy mặc định đi theo junction và tạo thư mục thật thay cho link.
- **Cách xử lý đúng:** robocopy thêm `/XJ`. Nếu đã lỡ: kiểm tra thư mục rỗng rồi xoá bằng
  `[System.IO.Directory]::Delete('<path>')` (không đệ quy, an toàn), chạy lại `link-shared-skills.ps1`.
- Gặp khi apply cho `C:\_market` (2026-10-19). Từ template v1.1.0 chỉ còn 1 junction (`.claude/skills` → `.agents/skills`).
- Từ v1.2.0, `.claude/skills` được sinh thành file thật để checkout mang theo skills. Với project cũ, xem hướng dẫn nâng cấp tại `README.md` (mục *Nâng cấp project đã apply bản cũ*) ở hub.
