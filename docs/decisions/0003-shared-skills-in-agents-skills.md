# 0003 — Skills dùng chung ở `.agents/skills/`

- **Status:** accepted (template 1.1.0; 1.2.0 đổi junction sang bản sinh có commit)

## Context

Workflow (feature, debug, review, refactor, PR, quality gates) cần chạy giống nhau ở mọi tool. Skill đặt ở thư mục global của một người thì checkout sạch, cloud agent và đồng nghiệp đều không thấy. Junction không đi theo Git checkout.

## Decision

- Nguồn thật: `.agents/skills/<skill>/SKILL.md` theo chuẩn mở Agent Skills, có commit. Codex, Antigravity, Copilot đọc native.
- Claude Code chỉ đọc `.claude/skills/` → bản sinh có commit bằng `scripts/sync-claude-skills.ps1` (hoặc `.py`), kèm manifest SHA-256; CI kiểm drift.
- Skill cá nhân xuyên-project để ở thư mục global của tool, không đặt trong repo.

## Consequences

- Sửa skill ở `.agents/skills/` rồi chạy sync; không sửa tay `.claude/skills/`.
- Repo service nhận skills qua `sync-service-context.ps1`.
