---
name: code-review-workflow
description: Quy trình review code / PR trong workspace — lấy đúng phiên bản, đối chiếu spec + contract + security, áp checklist code-quality-gates, báo cáo theo mức độ kèm file:line. Dùng khi user nói "review", "review PR", "xem giúp diff", "check code trước khi merge".
---

# Code review workflow

## Context
- PR / nhánh: lấy đúng head commit + threads; review `git diff <merge-base> <head>` + file untracked liên quan.
- Đọc README của repo, spec và ADR liên quan theo `AGENTS.md`. Dùng link trong block `shared:hub` khi mở trực tiếp repo service.

## Phạm vi
- **Correctness:** đúng business rules? edge cases?
- **Security:** theo `docs/security/` (validation, authz, rate limit, lộ secret / lỗi nội bộ).
- **Contract:** phá `docs/api-contracts/`? backward compatible? bên gọi bị ảnh hưởng?
- **Quality:** checklist B + D của skill `code-quality-gates`; YAGNI/KISS/DRY, naming, file < ~200 dòng.
- **Tests:** đủ luồng chính + lỗi.

## Output
Blocker trước → bảng theo mức độ (blocker / major / minor / nit) với `file:line` + kịch bản lỗi cụ thể → "đã ổn" → câu hỏi cần chốt.
Tách lỗi do PR tạo vs pattern có sẵn (pre-existing). Review ≠ sửa: chỉ sửa sau khi user chốt.
