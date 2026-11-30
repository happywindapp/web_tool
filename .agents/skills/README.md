# `.agents/skills/` — Skills dùng chung cho MỌI AI tool

> Nguồn **duy nhất** (canonical, có commit) của Agent Skills theo chuẩn mở SKILL.md.

## Tool nào đọc từ đâu

| Tool | Đọc skill project | Cách |
|------|-------------------|------|
| GPT Codex (CLI + cloud) | `.agents/skills/` | native |
| GitHub Copilot (VS Code + CLI + Cloud) | `.agents/skills/` | native, ưu tiên bản nguồn khi thấy cả bản sinh |
| Google Antigravity | `.agents/skills/` | native (đường cũ `.agent/skills/` không còn dùng) |
| Claude Code | `.claude/skills/` | Bản sinh từ `.agents/skills/` qua `sync-claude-skills.ps1` (hoặc `.py`), có commit |

Dùng đường dẫn nguồn `.agents/skills/` khi chỉnh skill. Chạy sync Claude (`pwsh scripts/sync-claude-skills.ps1` hoặc `python3 scripts/sync-claude-skills.py`) sau mỗi thay đổi và kiểm tra cùng với source trong CI.

## Quy ước viết skill (chạy được mọi tool)

- Mỗi skill = 1 thư mục kebab-case + `SKILL.md`; tuỳ chọn `references/`, `scripts/`.
- Dùng `name` và `description` theo [Agent Skills specification](https://agentskills.io/specification). `name` trùng tên thư mục. Chỉ thêm metadata mà môi trường hỗ trợ.
- `description` viết trên **1 dòng** (≤ 1024 ký tự, không dùng YAML block scalar `|`/`>`), nói rõ **khi nào** kích hoạt (trigger keywords) — tool nạp skill theo description.
- Không dùng feature riêng từng tool (context forking của Claude, `openai.yaml` của Codex, `argument-hint`...).
- Tránh trùng tên skill global phổ biến (`review`, `debug`, `fix`) — dùng hậu tố `-workflow`.
- Skill cá nhân xuyên-project → global của từng tool (`~/.claude/skills/`, `~/.agents/skills/`), không đặt ở đây.

## Skills có sẵn

| Skill | Khi nào |
|-------|---------|
| `feature-workflow` | Implement feature mới |
| `debug-workflow` | Debug bug phức tạp, root cause trước |
| `code-review-workflow` | Review code / PR |
| `refactor-workflow` | Refactor không đổi behavior |
| `pr-description` | Viết PR description (fix bug vs feature) |
| `code-quality-gates` | Self-review trước khi báo xong, checklist backend/API, ngã rẽ thiết kế, review PR |
