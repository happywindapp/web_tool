# 0002 — `AGENTS.md` là nguồn rule duy nhất

- **Status:** accepted (template 1.1.0; 1.3.0 bỏ `GEMINI.md`)

## Context

Rule chép vào nhiều file theo từng tool (`CLAUDE.md`, `GEMINI.md`, `.agent/rules`, Copilot) lệch nhau theo thời gian. Lời dặn "hãy đọc file X" không đảm bảo tool nạp file đó.

## Decision

- Rule dùng chung chỉ viết trong `AGENTS.md`. Codex, Antigravity, Copilot đọc file này native; Claude Code nạp qua dòng `@AGENTS.md` trong `CLAUDE.md`.
- `.github/copilot-instructions.md` nhúng bản sinh của block `service-rules` cho các bề mặt Copilot chỉ đọc file này (PR Code Review).
- Bỏ `GEMINI.md` từ 1.3.0: Gemini CLI free tier đã ngừng, Antigravity đọc `AGENTS.md` native.

## Consequences

- Adapter tool chỉ chứa phần đặc thù tool; validator kiểm `CLAUDE.md` import `AGENTS.md` và block Copilot không lệch.
- `AGENTS.md` giữ dưới 24 KB; checklist dài chuyển thành skill.
- Rule cá nhân xuyên-project của từng người nằm ở cấu hình global của tool, không đưa vào repo.
