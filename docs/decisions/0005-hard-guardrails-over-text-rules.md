# 0005 — Guardrail quan trọng được chặn bằng cấu hình

- **Status:** accepted (template 1.3.1)

## Context

Rule "không tự commit/push", "DB read-only" trong `AGENTS.md` chỉ là chữ: model có thể bỏ sót khi context dài hoặc bị yêu cầu trực tiếp. Không tool nào có cơ chế chặn chung cho mọi tool.

## Decision

- Claude Code: `.claude/settings.json` (có commit) `permissions.deny` cho `git commit`, `git push`, `gh pr create` (Bash và PowerShell, cả dạng `git -C <dir>`). Deny ở project thắng allow ở cấp user. `sync-service-context.ps1` gộp cùng danh sách deny vào repo service.
- DB: `*_USER` trong `server-config.md` là tài khoản chỉ có quyền đọc; tài khoản ghi không đưa cho agent. Đây là lớp chặn duy nhất đúng với mọi tool.
- Tool khác (Codex, Copilot, Antigravity): rule chữ trong `AGENTS.md`; chặn cứng theo cấu hình cá nhân từng máy nếu cần.

## Consequences

- Muốn commit/push vẫn chạy được bằng tay; agent bị từ chối và đưa lệnh cho user.
- Chặn theo tiền tố lệnh không bắt được mọi biến thể (ví dụ lệnh bọc trong script) — rule chữ vẫn giữ.
