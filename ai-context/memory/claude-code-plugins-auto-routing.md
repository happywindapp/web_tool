---
applies-to: claude
date: 2026-11-17
service: workspace
tags: [claude, plugins, lsp, hooks]
---
# Claude Code plugins: định tuyến tự động theo ý định

**Áp dụng:** chỉ Claude Code. Codex / Gemini / Copilot / Antigravity bỏ qua, nhưng biết để không đề xuất trùng.

**Cách hoạt động:** user nói ý định tự nhiên ("review giúp", "đọc log này", "quét bảo mật") — Claude tự chọn plugin
theo bảng `~/.claude/rules/plugin-routing.md` (rule global của máy, nếu có). Gợi ý riêng theo stack của project nằm ở
`CLAUDE.md` mục "Plugin ưu tiên" — block `gen:plugin-hints` sinh từ `template.config.json` khi chạy `apply-template.ps1`.

**Bài học durable:**
- Plugin cộng đồng (không phải Anthropic/partner) ⇒ đọc toàn bộ source trước khi cài: hook/MCP chạy với toàn quyền máy.
- `hookify` chỉ đọc `.claude/hookify.*.local.md` của thư mục đang làm việc ⇒ không có rule global; guardrail cho mọi project ⇒ hook trong `~/.claude/settings.json`.
- LSP plugin (`gopls-lsp`, `typescript-lsp`, `csharp-lsp`, `pyright-lsp`) cần binary tương ứng trên PATH, nếu không sẽ im lặng không chạy.
- `humanizer` (nếu dùng) xoá phần giải thích trong ngoặc ⇒ dặn giữ chú thích song ngữ `EN (VI)`, heading, bảng.
- `commit-commands` chỉ chạy khi user tự gõ lệnh — không để AI tự commit/push.
